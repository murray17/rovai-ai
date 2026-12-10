use std::{
    collections::{BTreeMap, BTreeSet, HashMap, HashSet, VecDeque},
    ffi::{OsStr, OsString},
    io::Write,
    path::{Component, Path, PathBuf},
    process::ExitStatus,
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicU64, Ordering},
    },
    time::{Duration, Instant},
};

#[cfg(unix)]
use std::fs::OpenOptions;

use anyhow::{Context, Result, bail, ensure};
#[cfg(all(test, unix, feature = "extended-tests"))]
use rovai_core::agent_runtime_adapter::TRAE_RUNTIME_DEFAULT_MODEL_ID;
use rovai_core::{
    action::{
        ActionResultOutcome, CanonicalActionInput, RuntimeActionRequestBinding,
        RuntimePermissionOption,
    },
    agent_profile::{AdapterKind, FrozenAgentRuntimeConfig},
    agent_run_image::{AcpImageAccumulator, RuntimeImageObservation},
    agent_runtime_adapter::{
        AcpClientTerminalMode, AgentRuntimeAdapterRegistry, acp_runtime_model_id_from_session,
        write_kiro_additive_agent_config,
    },
    builtin_tool_transport::BUILTIN_TOOL_CONTRACT_VERSION,
    command::canonical_json_digest,
    compaction::{CompactionDetectorPolicy, CompactionObserverLease},
    managed_process::{
        ManagedChildStderr, ManagedProcess, ManagedProcessLaunchSpec, ManagedProcessPurpose,
        ManagedStdinPolicy, ManagedWindowsArgvDialect,
    },
    mcp::McpServerDefinition,
    runtime::{AgentRunWorkspace, PermissionSemantics},
    runtime_compaction_display::{
        RuntimeCompactionCompletionEvidence, RuntimeCompactionDisplayEvent,
        RuntimeCompactionDisplayPhase, RuntimeCompactionMessageSnapshot,
        RuntimeCompactionTokenSnapshot,
    },
    runtime_discovery::{RuntimeLaunchPurpose, runtime_launch_allowed},
    runtime_failure::sanitize_public_runtime_error,
    runtime_probe_process::{BoundedLineReader, protocol_frame_bytes},
    runtime_search_operation,
    storage_layout::ThreadOutputDirectory,
};
use serde_json::{Value, json};
use tokio::{
    io::{AsyncBufReadExt, AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt, BufReader},
    process::Command,
    sync::{Mutex, Notify, RwLock, mpsc, oneshot},
    time::timeout,
};

use crate::{
    builtin_tool_runtime::{BuiltinToolProcessConfig, BuiltinToolProcessConfigFactory},
    execution_evidence::public_shell_tool_description,
    health,
    native_usage::{NativeContextModel, NativeUsageObservation, NativeUsageReader},
    runtime_fleet::{
        AgentRuntimeFleetManager, FleetAcquireRequest, FleetReleaseDisposition,
        FleetReleaseOutcome, RuntimeCompatibilityKey, RuntimeProcessHost,
    },
    runtime_mcp::{
        EphemeralMcpConfigFile, external_acp_server, write_ephemeral_additive_mcp_config,
        write_ephemeral_copilot_config, write_ephemeral_grok_mcp_plugin,
    },
};

#[derive(Debug)]
pub enum AcpIncoming {
    ZcodeBackground {
        agent_run_id: String,
        execution_epoch: i64,
        registration: bool,
        message: Value,
        redactor: Option<rovai_core::runtime_custom_api::CredentialRedactor>,
    },
    InputAccepted {
        adapter_kind: AdapterKind,
        host_instance_id: String,
        agent_run_id: String,
        execution_epoch: i64,
        native_session_id: String,
        native_prompt_id: String,
        delivery_id: String,
    },
    InputNotAccepted {
        adapter_kind: AdapterKind,
        host_instance_id: String,
        agent_run_id: String,
        execution_epoch: i64,
        native_prompt_id: String,
        delivery_id: String,
        native_error_code: Option<i64>,
        error: String,
    },
    Message {
        adapter_kind: AdapterKind,
        host_instance_id: String,
        agent_run_id: String,
        execution_epoch: i64,
        native_session_id: String,
        native_prompt_id: String,
        delivery_id: String,
        sequence: u64,
        message: Value,
    },
    LateSessionContext {
        adapter_kind: AdapterKind,
        agent_run_id: String,
        execution_epoch: i64,
        native_session_id: String,
        message: Value,
    },
    HostDiagnostic {
        adapter_kind: AdapterKind,
        host_instance_id: String,
        text: String,
    },
    Exited {
        adapter_kind: AdapterKind,
        host_instance_id: String,
        agent_run_id: String,
        execution_epoch: i64,
    },
    CompactionObservation {
        adapter_kind: AdapterKind,
        host_instance_id: String,
        observer_lease_id: String,
        native_session_id: String,
        source_observation_id: String,
        source_signal: String,
        admission_point: String,
        source_event_digest: String,
        observed_at: String,
        display_agent_run_id: Option<String>,
        display_execution_epoch: Option<i64>,
        display_event: Option<Box<RuntimeCompactionDisplayEvent>>,
    },
    CompactionDisplay {
        adapter_kind: AdapterKind,
        host_instance_id: String,
        agent_run_id: String,
        execution_epoch: i64,
        native_session_id: String,
        native_prompt_id: String,
        event: Box<RuntimeCompactionDisplayEvent>,
    },
    IngressBarrier {
        completion: oneshot::Sender<()>,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
struct AcpRuntimeOwner {
    agent_run_id: String,
    execution_epoch: i64,
}

impl AcpRuntimeOwner {
    fn input_accepted(
        &self,
        adapter_kind: AdapterKind,
        host_instance_id: &str,
        native_session_id: &str,
        active_prompt: &AcpActivePrompt,
    ) -> AcpIncoming {
        AcpIncoming::InputAccepted {
            adapter_kind,
            host_instance_id: host_instance_id.to_string(),
            agent_run_id: self.agent_run_id.clone(),
            execution_epoch: self.execution_epoch,
            native_session_id: native_session_id.to_string(),
            native_prompt_id: active_prompt.prompt_id.clone(),
            delivery_id: active_prompt.delivery_id.clone(),
        }
    }

    fn input_not_accepted(
        &self,
        adapter_kind: AdapterKind,
        host_instance_id: &str,
        active_prompt: &AcpActivePrompt,
        native_error_code: Option<i64>,
        error: String,
    ) -> AcpIncoming {
        AcpIncoming::InputNotAccepted {
            adapter_kind,
            host_instance_id: host_instance_id.to_string(),
            agent_run_id: self.agent_run_id.clone(),
            execution_epoch: self.execution_epoch,
            native_prompt_id: active_prompt.prompt_id.clone(),
            delivery_id: active_prompt.delivery_id.clone(),
            native_error_code,
            error,
        }
    }

    fn message(
        &self,
        adapter_kind: AdapterKind,
        host_instance_id: &str,
        native_session_id: &str,
        active_prompt: &AcpActivePrompt,
        sequence: u64,
        message: Value,
    ) -> AcpIncoming {
        AcpIncoming::Message {
            adapter_kind,
            host_instance_id: host_instance_id.to_string(),
            agent_run_id: self.agent_run_id.clone(),
            execution_epoch: self.execution_epoch,
            native_session_id: native_session_id.to_string(),
            native_prompt_id: active_prompt.prompt_id.clone(),
            delivery_id: active_prompt.delivery_id.clone(),
            sequence,
            message,
        }
    }

    fn exited(&self, adapter_kind: AdapterKind, host_instance_id: &str) -> AcpIncoming {
        AcpIncoming::Exited {
            adapter_kind,
            host_instance_id: host_instance_id.to_string(),
            agent_run_id: self.agent_run_id.clone(),
            execution_epoch: self.execution_epoch,
        }
    }

    fn late_session_context(
        &self,
        adapter_kind: AdapterKind,
        native_session_id: &str,
        message: Value,
    ) -> AcpIncoming {
        AcpIncoming::LateSessionContext {
            adapter_kind,
            agent_run_id: self.agent_run_id.clone(),
            execution_epoch: self.execution_epoch,
            native_session_id: native_session_id.to_string(),
            message,
        }
    }
}

#[derive(Debug, Clone)]
struct AcpSessionRoute {
    owner: AcpRuntimeOwner,
    phase: AcpSessionPhase,
    sequence: u64,
    client_terminal_create_cancelled: bool,
    antigravity_idle_cancel_sent: bool,
    antigravity_cancelled_at: Option<tokio::time::Instant>,
}

#[derive(Debug, Clone)]
enum AcpSessionPhase {
    LoadingReplay {
        started_at: Instant,
        last_event_at: Option<Instant>,
    },
    Ready,
    PromptActive(AcpActivePrompt),
    PromptCompleted(AcpActivePrompt),
    ProtocolViolated {
        reason: String,
    },
}

impl AcpSessionPhase {
    fn loading_replay() -> Self {
        Self::LoadingReplay {
            started_at: Instant::now(),
            last_event_at: None,
        }
    }
}

#[derive(Debug, Clone)]
struct AcpActivePrompt {
    prompt_id: String,
    delivery_id: String,
    acceptance_emitted: bool,
    prompt_activity_observed: bool,
    kimi_compaction_lifecycle: KimiCompactionLifecycle,
    zcode_input_id: Option<String>,
    native_prompt_id: Option<String>,
    prompt_progress: AcpPromptProgress,
}

/// Concurrent prompts and Hermes slash-steer fallback each have their own
/// terminal. Keep the Run and CLI lease until every submitted prompt settles.
#[derive(Debug, Clone, Default)]
struct AcpPromptProgress {
    pending_steers: usize,
    original_terminal: Option<(u64, Value)>,
    supplement_failure: Option<Value>,
    antigravity_supplement_usage: BTreeMap<&'static str, i64>,
}

impl AcpPromptProgress {
    fn record_terminal(
        &mut self,
        adapter_kind: AdapterKind,
        id: u64,
        message: &Value,
        supplement: bool,
    ) -> Option<(u64, Value)> {
        if supplement {
            self.pending_steers = self.pending_steers.saturating_sub(1);
            // A proven pre-admission rejection returns this input to the
            // normal queue, without failing the original work.
            let rejected = matches!(
                message["error"]["code"].as_i64(),
                Some(-32600 | -32601 | -32602)
            );
            if !rejected {
                if adapter_kind == AdapterKind::AntigravityApp
                    && rovai_core::runtime::is_root_output(&message["result"])
                {
                    crate::monitoring::accumulate_antigravity_prompt_usage(
                        &mut self.antigravity_supplement_usage,
                        &message["result"]["usage"],
                    );
                }
                if message["result"]["stopReason"] != "end_turn"
                    && (self.supplement_failure.is_none()
                        || self
                            .supplement_failure
                            .as_ref()
                            .is_some_and(|failure| failure["result"]["stopReason"] == "cancelled"))
                {
                    self.supplement_failure = Some(message.clone());
                }
            }
        } else {
            self.original_terminal = Some((id, message.clone()));
        }
        if self.pending_steers != 0 {
            return None;
        }
        let (id, mut original) = self.original_terminal.take()?;
        let failure = if matches!(
            original["result"]["stopReason"].as_str(),
            Some("end_turn" | "cancelled")
        ) {
            self.supplement_failure.take()
        } else {
            None
        };

        // Keep the Run's token evidence even if a supplement decides how the
        // Run ends. Each terminal contributed its own prompt counters once.
        let mut totals = std::mem::take(&mut self.antigravity_supplement_usage);
        if adapter_kind == AdapterKind::AntigravityApp
            && (!totals.is_empty() || failure.is_some())
            && rovai_core::runtime::is_root_output(&original["result"])
        {
            crate::monitoring::accumulate_antigravity_prompt_usage(
                &mut totals,
                &original["result"]["usage"],
            );
        }
        let usage = (!totals.is_empty()).then(|| {
            let mut usage = json!(totals);
            if let Some(cost) = original.pointer("/result/usage/cost") {
                usage["cost"] = cost.clone();
            }
            usage
        });
        if let Some(failure) = failure {
            original = failure;
            original["id"] = json!(id);
        }
        if let Some(usage) = usage
            && let Some(message) = original.as_object_mut()
            && let Some(result) = message
                .entry("result")
                .or_insert_with(|| json!({}))
                .as_object_mut()
        {
            result.insert("usage".to_string(), usage);
        }
        Some((id, original))
    }
}

#[cfg(test)]
mod prompt_progress_tests {
    use super::{AcpPromptProgress, AdapterKind, json};

    #[test]
    fn antigravity_prompt_usage_merges_in_either_terminal_order() {
        let original = json!({"id":1, "result":{"stopReason":"end_turn", "usage":{
            "inputTokens":20, "cachedReadTokens":3, "cachedWriteTokens":0,
            "outputTokens":9, "thoughtTokens":4, "totalTokens":32
        }}});
        let supplement = json!({"id":2, "result":{"stopReason":"end_turn", "usage":{
            "inputTokens":5, "cachedReadTokens":0, "cachedWriteTokens":1,
            "outputTokens":3, "thoughtTokens":1, "totalTokens":9
        }}});
        let merged_usage = json!({
            "inputTokens":25, "cachedReadTokens":3, "cachedWriteTokens":1,
            "outputTokens":12, "thoughtTokens":5, "totalTokens":41
        });

        for (original, expected) in [
            (original, merged_usage),
            (
                json!({"id":1, "result":{"stopReason":"end_turn"}}),
                supplement["result"]["usage"].clone(),
            ),
        ] {
            let root = (1, &original, false);
            let added = (2, &supplement, true);
            for [first, second] in [[root, added], [added, root]] {
                let mut progress = AcpPromptProgress {
                    pending_steers: 1,
                    ..Default::default()
                };
                assert!(
                    progress
                        .record_terminal(AdapterKind::AntigravityApp, first.0, first.1, first.2)
                        .is_none()
                );
                let (id, response) = progress
                    .record_terminal(AdapterKind::AntigravityApp, second.0, second.1, second.2)
                    .unwrap();
                assert_eq!(id, 1);
                assert_eq!(
                    response,
                    json!({"id":1, "result":{"stopReason":"end_turn", "usage":expected}})
                );
            }
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
enum KimiCompactionLifecycle {
    #[default]
    Idle,
    Pending,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum KimiCompactionLifecycleFrame {
    Started,
    Completed,
    Cancelled,
    Blocked,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum AcpSessionContinuation {
    ReuseSameHost,
    Resume,
    New,
    HistoryRestore,
    HistoryFork,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub(crate) struct AcpSessionCapabilities {
    pub can_resume: bool,
    pub can_load_history: bool,
}

enum AcpSessionMessageRoute {
    Forward {
        owner: AcpRuntimeOwner,
        active_prompt: AcpActivePrompt,
        sequence: u64,
    },
    LateSessionContext {
        owner: AcpRuntimeOwner,
    },
    SessionMetadata,
    AntigravityIdleOutput(Result<()>),
    ReplayQuarantined,
    Quarantined(String),
    ReplayRejected(String),
    Missing,
}

fn is_cursor_blocking_request(method: &str) -> bool {
    matches!(method, "cursor/ask_question" | "cursor/create_plan")
}

fn is_cursor_private_notification(method: &str) -> bool {
    matches!(
        method,
        "cursor/update_todos" | "cursor/task" | "cursor/generate_image"
    )
}

fn is_acp_client_terminal_method(method: &str) -> bool {
    matches!(
        method,
        "terminal/create"
            | "terminal/output"
            | "terminal/wait_for_exit"
            | "terminal/kill"
            | "terminal/release"
    )
}

pub(crate) fn is_session_catalog_update(message: &Value) -> bool {
    message.get("id").is_none()
        && message.get("method").and_then(Value::as_str) == Some("session/update")
        && matches!(
            message
                .pointer("/params/update/sessionUpdate")
                .and_then(Value::as_str),
            Some(
                "available_commands_update"
                    | "config_option_update"
                    | "current_mode_update"
                    | "session_info_update"
            )
        )
}

fn is_prompt_metadata_only(adapter_kind: AdapterKind, message: &Value) -> bool {
    let carries_context = adapter_kind == AdapterKind::GrokBuild
        && crate::runtime::is_root_output(&message["params"])
        && crate::runtime::is_root_output(&message["params"]["update"])
        && message
            .pointer("/params/_meta/totalTokens")
            .and_then(Value::as_i64)
            .is_some_and(|n| n >= 0);
    // Grok also attaches its latest context to catalog notifications. Let the
    // active prompt's numeric collector observe it before dropping the catalog.
    (is_session_catalog_update(message) && !carries_context)
        || is_known_session_lifecycle_extension(adapter_kind, message)
}

fn is_known_session_lifecycle_extension(adapter_kind: AdapterKind, message: &Value) -> bool {
    if message.get("id").is_some() {
        return false;
    }
    if adapter_kind == AdapterKind::KiroCli && is_kiro_context_gauge(message) {
        return false;
    }
    let method = message.get("method").and_then(Value::as_str);
    (adapter_kind == AdapterKind::GrokBuild
        && method.is_some_and(|method| method.starts_with("_x.ai/"))
        && !is_grok_turn_usage_frame(message))
        || matches!(
            (adapter_kind, message.get("method").and_then(Value::as_str)),
            (AdapterKind::KiroCli, Some("_kiro.dev/compaction/status"))
                | (AdapterKind::KiroCli, Some("_kiro.dev/commands/available"))
                | (AdapterKind::KiroCli, Some("_kiro.dev/metadata"))
                | (
                    AdapterKind::KiroCli,
                    Some("_kiro.dev/mcp/server_initialized")
                )
                | (
                    AdapterKind::CodebuddyCli,
                    Some("_codebuddy.ai/command" | "_codebuddy.ai/modResidentInvalidate")
                )
                | (
                    AdapterKind::ZcodeApp,
                    Some("_zcode/compaction" | "_zcode/inputAccepted")
                )
                | (
                    AdapterKind::MinimaxCodeCli,
                    Some(
                        "mcode/session/current_session_update"
                            | "mcode/session/queue_update"
                            | "mcode/session/goal_update"
                            | "mcode/session/delegation_update"
                    )
                )
        )
}

fn is_grok_turn_usage_frame(message: &Value) -> bool {
    message.get("id").is_none()
        && message.get("method").and_then(Value::as_str) == Some("_x.ai/session_notification")
        && message
            .pointer("/params/update/sessionUpdate")
            .and_then(Value::as_str)
            == Some("turn_completed")
        && message
            .pointer("/params/update/prompt_id")
            .and_then(Value::as_str)
            .is_some()
}

fn is_kimi_compaction_completed_frame(message: &Value) -> bool {
    kimi_compaction_lifecycle_frame(message) == Some(KimiCompactionLifecycleFrame::Completed)
}

fn kimi_compaction_lifecycle_frame(message: &Value) -> Option<KimiCompactionLifecycleFrame> {
    if !(message.get("id").is_none()
        && message.get("method").and_then(Value::as_str) == Some("session/update")
        && message
            .pointer("/params/update/sessionUpdate")
            .and_then(Value::as_str)
            == Some("agent_message_chunk")
        && message
            .pointer("/params/update/content/type")
            .and_then(Value::as_str)
            == Some("text"))
    {
        return None;
    }
    let text = message
        .pointer("/params/update/content/text")
        .and_then(Value::as_str)?;
    if is_kimi_compaction_started_text(text) {
        Some(KimiCompactionLifecycleFrame::Started)
    } else if is_kimi_compaction_completed_text(text) {
        Some(KimiCompactionLifecycleFrame::Completed)
    } else if text == "Compaction cancelled." {
        Some(KimiCompactionLifecycleFrame::Cancelled)
    } else if text == "Compaction is blocked by the current turn; retry when the turn is idle." {
        Some(KimiCompactionLifecycleFrame::Blocked)
    } else {
        None
    }
}

fn is_kimi_compaction_started_text(text: &str) -> bool {
    text == "Compacting conversation context…"
        || text
            .strip_prefix("Compacting conversation context with instruction: ")
            .is_some_and(|instruction| {
                !instruction.is_empty()
                    && !instruction.contains('\n')
                    && !instruction.contains('\r')
            })
}

fn consume_kimi_prompt_compaction_lifecycle_frame(
    state: &mut KimiCompactionLifecycle,
    message: &Value,
) -> bool {
    let Some(frame) = kimi_compaction_lifecycle_frame(message) else {
        return false;
    };
    match (frame, *state) {
        (KimiCompactionLifecycleFrame::Started, _) => {
            *state = KimiCompactionLifecycle::Pending;
            true
        }
        (KimiCompactionLifecycleFrame::Blocked, KimiCompactionLifecycle::Pending) => true,
        (
            KimiCompactionLifecycleFrame::Completed | KimiCompactionLifecycleFrame::Cancelled,
            KimiCompactionLifecycle::Pending,
        ) => {
            *state = KimiCompactionLifecycle::Idle;
            true
        }
        (
            KimiCompactionLifecycleFrame::Completed
            | KimiCompactionLifecycleFrame::Cancelled
            | KimiCompactionLifecycleFrame::Blocked,
            KimiCompactionLifecycle::Idle,
        ) => false,
    }
}

fn is_kimi_compaction_completed_text(text: &str) -> bool {
    let mut lines = text.split('\n');
    lines.next() == Some("Compaction completed.")
        && lines
            .next()
            .and_then(|line| line.strip_prefix("- Messages compacted: "))
            .is_some_and(is_en_us_unsigned_integer)
        && lines
            .next()
            .and_then(|line| line.strip_prefix("- Tokens before: "))
            .is_some_and(is_en_us_unsigned_integer)
        && lines
            .next()
            .and_then(|line| line.strip_prefix("- Tokens after: "))
            .is_some_and(is_en_us_unsigned_integer)
        && lines.next().is_none()
}

fn grok_compaction_completed_occurrence_id(message: &Value) -> Option<String> {
    if message.get("id").is_some()
        || message.get("method").and_then(Value::as_str) != Some("_x.ai/session_notification")
        || message
            .pointer("/params/update/sessionUpdate")
            .and_then(Value::as_str)
            != Some("auto_compact_completed")
        || message
            .pointer("/params/sessionId")
            .and_then(Value::as_str)
            .is_none_or(|session_id| session_id.trim().is_empty())
        || message
            .pointer("/params/update/tokens_after")
            .and_then(Value::as_u64)
            .is_none()
    {
        return None;
    }
    if let Some(value) = message.pointer("/params/update/tokens_before")
        && value.as_u64().is_none()
    {
        return None;
    }
    if let Some(value) = message.pointer("/params/update/elapsed_ms")
        && value.as_i64().is_none_or(|elapsed_ms| elapsed_ms < 0)
    {
        return None;
    }
    if let Some(value) = message.pointer("/params/_meta/isReplay")
        && value.as_bool() != Some(false)
    {
        return None;
    }
    let event_id = message
        .pointer("/params/_meta/eventId")
        .and_then(Value::as_str)?;
    (!event_id.trim().is_empty()).then(|| event_id.to_string())
}

fn is_en_us_unsigned_integer(value: &str) -> bool {
    if value == "0" {
        return true;
    }
    let mut groups = value.split(',');
    let Some(first) = groups.next() else {
        return false;
    };
    if first.is_empty()
        || first.len() > 3
        || first.starts_with('0')
        || !first.bytes().all(|byte| byte.is_ascii_digit())
    {
        return false;
    }
    groups.all(|group| group.len() == 3 && group.bytes().all(|byte| byte.is_ascii_digit()))
}

fn is_copilot_session_error(adapter_kind: AdapterKind, message: &Value) -> bool {
    adapter_kind == AdapterKind::CopilotCli
        && message.get("id").is_none()
        && message["method"] == "github.com/copilot/sessionEvent"
        && message["params"]["type"] == "session.error"
}

fn is_idle_session_metadata(adapter_kind: AdapterKind, message: &Value) -> bool {
    is_session_catalog_update(message)
        || is_copilot_session_error(adapter_kind, message)
        || is_known_session_lifecycle_extension(adapter_kind, message)
        || (adapter_kind == AdapterKind::GooseCli && crate::goose::is_metadata(message))
        || (adapter_kind == AdapterKind::GrokBuild && is_grok_turn_usage_frame(message))
        || (adapter_kind == AdapterKind::KiroCli && is_kiro_context_gauge(message))
        || (adapter_kind == AdapterKind::KimiCodeCli && is_kimi_compaction_completed_frame(message))
        || (message.get("id").is_none()
            && message.get("method").and_then(Value::as_str) == Some("session/update")
            && message
                .pointer("/params/update/sessionUpdate")
                .and_then(Value::as_str)
                == Some("usage_update"))
}

fn is_late_session_context_gauge(message: &Value) -> bool {
    is_kiro_context_gauge(message)
        || (message.get("id").is_none()
            && message.get("method").and_then(Value::as_str) == Some("session/update")
            && message
                .pointer("/params/update/sessionUpdate")
                .and_then(Value::as_str)
                == Some("usage_update")
            && ["/params/update/used", "/params/update/size"]
                .iter()
                .any(|path| message.pointer(path).and_then(Value::as_u64).is_some()))
}

fn is_kiro_context_gauge(message: &Value) -> bool {
    message.get("id").is_none()
        && message["method"] == "_kiro.dev/metadata"
        && crate::runtime::is_root_output(&message["params"])
        && message
            .pointer("/params/contextUsagePercentage")
            .and_then(Value::as_f64)
            .is_some_and(|n| n.is_finite() && (0.0..=100.0).contains(&n))
}

const ACP_HISTORY_RESTORE_TIMEOUT: Duration = Duration::from_secs(120);
const ACP_HISTORY_RESTORE_POST_RESPONSE_GRACE: Duration = Duration::from_secs(2);
const ACP_HISTORY_RESTORE_QUIET_PERIOD: Duration = Duration::from_millis(100);
const GROK_NATIVE_RULES_REVISION: i64 = 1;

#[derive(Debug, Clone)]
struct AcpCompactionObserverRoute {
    lease: CompactionObserverLease,
}

#[derive(Debug, Default)]
struct ObservedToolMetadata {
    native_kind: Option<String>,
    tool_description_kind: Option<String>,
    observation_digest: Option<String>,
    // Some ACP servers omit rawInput from later updates. Keep the matching
    // structured input in active-process memory so explicitly public fields
    // such as a typed Web-search query can survive sparse terminal updates;
    // Action records still store only digests.
    raw_input: Option<Value>,
    stable_meta: Option<Value>,
    locations: Option<Value>,
    // ACP v1 ToolCallUpdate.content replaces the previous content collection.
    // Keep only validated standard Diff blocks until the matching terminal update.
    public_file_changes: Option<Value>,
}

#[derive(Default)]
pub(crate) struct ObservedAcpMessage {
    pub(crate) completion: Option<CompletedAcpAction>,
    pub(crate) tool_description: Option<String>,
}

#[derive(Debug)]
struct AcpPromptObservation {
    prompt_id: String,
    delivery_id: String,
    assistant_suffix: AcpAssistantSuffixCollector,
    copilot_session_error: Option<String>,
    observed_tools: HashMap<String, ObservedToolMetadata>,
    execution_display: crate::runtime_subagent::AcpExecutionDisplay,
    questionnaire_request_ids: BTreeSet<String>,
    native_usage_message_ids: BTreeSet<String>,
    native_usage_tool_call_ids: BTreeSet<String>,
    images: AcpImageAccumulator,
}

impl AcpPromptObservation {
    fn new(prompt_id: String, delivery_id: String) -> Self {
        Self {
            prompt_id,
            delivery_id,
            assistant_suffix: AcpAssistantSuffixCollector::default(),
            copilot_session_error: None,
            observed_tools: HashMap::new(),
            execution_display: crate::runtime_subagent::AcpExecutionDisplay::default(),
            questionnaire_request_ids: BTreeSet::new(),
            native_usage_message_ids: BTreeSet::new(),
            native_usage_tool_call_ids: BTreeSet::new(),
            images: AcpImageAccumulator::default(),
        }
    }

    fn record_copilot_session_error(
        &mut self,
        prompt_id: &str,
        params: &Value,
        redact: impl FnOnce(&str) -> String,
    ) {
        if self.prompt_id == prompt_id
            && params["type"] == "session.error"
            && crate::runtime::is_root_output(params)
            && let Some(message) = params.pointer("/data/message").and_then(Value::as_str)
            && !message.trim().is_empty()
        {
            self.copilot_session_error = Some(redact(message));
        }
    }
}

#[derive(Default)]
pub(crate) struct AcpPromptOutput {
    pub(crate) final_message: Option<String>,
    copilot_session_error: Option<String>,
}

impl AcpPromptOutput {
    pub(crate) fn copilot_terminal_error(
        &self,
        kind: AdapterKind,
        stop_reason: &str,
    ) -> Option<&str> {
        if kind != AdapterKind::CopilotCli || stop_reason != "end_turn" {
            return None;
        }
        let message = self.copilot_session_error.as_deref()?;
        let before_message = self
            .final_message
            .as_deref()?
            .trim_end()
            .strip_suffix(message.trim())?;
        before_message.ends_with("Error: ").then_some(message)
    }
}

#[cfg(test)]
mod copilot_session_error_tests {
    use super::*;

    #[test]
    fn last_root_error_is_redacted_and_scoped_to_its_prompt() {
        let mut observation = AcpPromptObservation::new("current".into(), "delivery".into());
        let redactor =
            crate::runtime_custom_api::CredentialRedactor::from_values(vec!["fixture-key".into()]);
        let root = json!({"type":"session.error","data":{"message":"first"}});
        observation.record_copilot_session_error("current", &root, |s| redactor.text(s));
        for (prompt, event) in [
            (
                "previous",
                json!({"type":"session.error","data":{"message":"stale"}}),
            ),
            (
                "current",
                json!({"type":"assistant.intent","data":{"message":"intent"}}),
            ),
            (
                "current",
                json!({"type":"session.error","agentId":"child","data":{"message":"child failed"}}),
            ),
            (
                "current",
                json!({"type":"session.error","data":{"message":"  "}}),
            ),
            (
                "current",
                json!({"type":"session.error","data":{"message":42}}),
            ),
        ] {
            observation.record_copilot_session_error(prompt, &event, |s| redactor.text(s));
            assert_eq!(observation.copilot_session_error.as_deref(), Some("first"));
        }
        let last = json!({"type":"session.error","data":{"message":"failed fixture-key"}});
        observation.record_copilot_session_error("current", &last, |s| redactor.text(s));
        assert_eq!(
            observation.copilot_session_error.as_deref(),
            Some("failed [redacted]")
        );
    }

    #[test]
    fn only_a_copilot_end_turn_with_the_recorded_error_echo_is_a_failure() {
        use AdapterKind::{CopilotCli, KiroCli};
        let error = Some("model unavailable");
        let echo = Some("Error: model unavailable");
        for (kind, stop, message, body, expected) in [
            (CopilotCli, "end_turn", error, echo, error),
            (
                CopilotCli,
                "end_turn",
                error,
                Some("Info: model selected\nError: model unavailable\n"),
                error,
            ),
            (
                CopilotCli,
                "end_turn",
                error,
                Some("Recovered on the next model."),
                None,
            ),
            (
                CopilotCli,
                "end_turn",
                error,
                Some("Previous model unavailable"),
                None,
            ),
            (CopilotCli, "end_turn", None, echo, None),
            (CopilotCli, "end_turn", error, None, None),
            (CopilotCli, "cancelled", error, echo, None),
            (CopilotCli, "refusal", error, echo, None),
            (KiroCli, "end_turn", error, echo, None),
        ] {
            let output = AcpPromptOutput {
                final_message: body.map(str::to_owned),
                copilot_session_error: message.map(str::to_owned),
            };
            assert_eq!(
                output.copilot_terminal_error(kind, stop),
                expected,
                "{kind:?} {stop} {body:?}"
            );
        }
    }
}

struct AcpPreparedPrompt {
    request_id: u64,
    prompt_id: String,
}

#[derive(Debug, Clone)]
pub struct ObservedAcpToolContext {
    native_kind: Option<String>,
    raw_input: Option<Value>,
    stable_meta: Option<Value>,
    locations: Option<Value>,
}

enum PendingRpc {
    Response {
        method: String,
        sender: oneshot::Sender<Result<Value>>,
        steer_target: Option<PendingSteerTarget>,
    },
    Prompt {
        owner: AcpRuntimeOwner,
        session_id: String,
        prompt_id: String,
    },
}

struct PendingSteerTarget {
    owner: AcpRuntimeOwner,
    session_id: String,
    prompt_id: String,
    opencode_deadline: Option<tokio::time::Instant>,
}

fn opencode_steer_rejected(result: &Value) -> bool {
    result["outcome"] == "promptRequired" && result["reason"] == "noRunningTurn"
}

const ACP_CLIENT_TERMINAL_DEFAULT_OUTPUT_BYTES: usize = 1024 * 1024;
const ACP_CLIENT_TERMINAL_MAX_OUTPUT_BYTES: usize = 8 * 1024 * 1024;
const ACP_CLIENT_TERMINAL_MAX_PER_HOST: usize = 16;

#[derive(Debug, Clone, PartialEq, Eq)]
struct AcpClientTerminalExit {
    exit_code: Option<u32>,
    signal: Option<String>,
}

impl AcpClientTerminalExit {
    fn from_status(status: ExitStatus) -> Self {
        #[cfg(unix)]
        let signal = {
            use std::os::unix::process::ExitStatusExt;

            status.signal().map(unix_signal_name)
        };
        #[cfg(not(unix))]
        let signal = None;
        #[cfg(windows)]
        let exit_code = status
            .code()
            .map(|code| u32::from_ne_bytes(code.to_ne_bytes()));
        #[cfg(not(windows))]
        let exit_code = status.code().and_then(|code| u32::try_from(code).ok());
        Self { exit_code, signal }
    }

    fn wire_value(&self) -> Value {
        json!({
            "exitCode": self.exit_code,
            "signal": self.signal,
        })
    }
}

#[cfg(unix)]
fn unix_signal_name(signal: i32) -> String {
    match signal {
        libc::SIGHUP => "SIGHUP".to_string(),
        libc::SIGINT => "SIGINT".to_string(),
        libc::SIGQUIT => "SIGQUIT".to_string(),
        libc::SIGKILL => "SIGKILL".to_string(),
        libc::SIGTERM => "SIGTERM".to_string(),
        other => format!("SIG{other}"),
    }
}

#[derive(Debug)]
struct AcpClientTerminalOutput {
    bytes: VecDeque<u8>,
    byte_limit: usize,
    truncated: bool,
}

impl AcpClientTerminalOutput {
    fn new(byte_limit: usize) -> Self {
        Self {
            bytes: VecDeque::with_capacity(byte_limit.min(64 * 1024)),
            byte_limit,
            truncated: false,
        }
    }

    fn append(&mut self, bytes: &[u8]) {
        if bytes.is_empty() {
            return;
        }
        if self.byte_limit == 0 {
            self.truncated = true;
            return;
        }
        self.bytes.extend(bytes);
        if self.bytes.len() > self.byte_limit {
            let excess = self.bytes.len() - self.byte_limit;
            self.bytes.drain(..excess);
            self.truncated = true;
        }
    }

    fn snapshot(&self) -> (String, bool) {
        let bytes = self.bytes.iter().copied().collect::<Vec<_>>();
        let mut output = String::from_utf8_lossy(&bytes).into_owned();
        while output.len() > self.byte_limit {
            let next = output
                .char_indices()
                .nth(1)
                .map_or(output.len(), |(index, _)| index);
            output.drain(..next);
        }
        (output, self.truncated)
    }
}

enum AcpClientTerminalControl {
    Kill(oneshot::Sender<std::result::Result<(), String>>),
}

struct AcpClientTerminal {
    session_id: String,
    owner: AcpRuntimeOwner,
    output: Mutex<AcpClientTerminalOutput>,
    completion: RwLock<Option<std::result::Result<AcpClientTerminalExit, String>>>,
    completion_changed: Notify,
    open_output_readers: AtomicU64,
    output_readers_changed: Notify,
    control: mpsc::UnboundedSender<AcpClientTerminalControl>,
}

impl AcpClientTerminal {
    async fn output(&self) -> Value {
        let (output, truncated) = self.output.lock().await.snapshot();
        let completion = self.completion.read().await.clone();
        let mut result = json!({"output": output, "truncated": truncated});
        if let Some(Ok(exit)) = completion {
            result["exitStatus"] = exit.wire_value();
        }
        result
    }

    async fn wait_for_exit(&self) -> Result<AcpClientTerminalExit> {
        loop {
            let notified = self.completion_changed.notified();
            if let Some(completion) = self.completion.read().await.clone() {
                let completion = completion.map_err(anyhow::Error::msg)?;
                self.wait_for_output_readers().await;
                return Ok(completion);
            }
            notified.await;
        }
    }

    async fn wait_for_output_readers(&self) {
        loop {
            let notified = self.output_readers_changed.notified();
            if self.open_output_readers.load(Ordering::Acquire) == 0 {
                return;
            }
            notified.await;
        }
    }

    async fn kill(&self) -> Result<()> {
        if self.completion.read().await.is_some() {
            return Ok(());
        }
        let (sender, receiver) = oneshot::channel();
        if self
            .control
            .send(AcpClientTerminalControl::Kill(sender))
            .is_err()
        {
            return if self.completion.read().await.is_some() {
                Ok(())
            } else {
                Err(anyhow::anyhow!("ACP Client Terminal supervisor stopped"))
            };
        }
        receiver
            .await
            .context("ACP Client Terminal kill acknowledgement was dropped")?
            .map_err(anyhow::Error::msg)
    }
}

struct AcpClientTerminalBridge {
    execution_root: PathBuf,
    launch_template: ManagedProcessLaunchSpec,
    state: Mutex<AcpClientTerminalBridgeState>,
}

#[derive(Default)]
struct AcpClientTerminalBridgeState {
    terminals: HashMap<String, Arc<AcpClientTerminal>>,
    closed: bool,
}

impl AcpClientTerminalBridge {
    fn new(execution_root: &Path, launch_template: ManagedProcessLaunchSpec) -> Result<Self> {
        let execution_root = execution_root.canonicalize().with_context(|| {
            format!(
                "failed to resolve ACP Client Terminal execution root {}",
                execution_root.display()
            )
        })?;
        Ok(Self {
            execution_root,
            launch_template,
            state: Mutex::new(AcpClientTerminalBridgeState::default()),
        })
    }

    async fn create(
        &self,
        session_id: &str,
        owner: &AcpRuntimeOwner,
        params: &Value,
    ) -> Result<Value> {
        let command = params
            .get("command")
            .and_then(Value::as_str)
            .context("terminal/create has no command")?;
        let arguments = terminal_arguments(params)?;
        let environment = terminal_environment(params)?;
        let working_directory = terminal_working_directory(&self.execution_root, params)?;
        let output_byte_limit = terminal_output_byte_limit(params)?;
        let terminal_id = format!("terminal-{}", uuid::Uuid::new_v4());
        let spec = self.launch_template.derive_runtime_one_shot_command(
            OsStr::new(command),
            arguments,
            working_directory,
            environment,
            format!(
                "agent-run:{}:{}:acp-client-terminal:{}",
                owner.agent_run_id, owner.execution_epoch, terminal_id
            ),
        )?;
        let mut state = self.state.lock().await;
        if state.closed {
            bail!("ACP Client Terminal Bridge is closed");
        }
        if state.terminals.len() >= ACP_CLIENT_TERMINAL_MAX_PER_HOST {
            bail!("ACP Client Terminal limit was reached for this Host");
        }
        let mut child =
            ManagedProcess::spawn(spec).context("failed to create ACP Client Terminal")?;
        let stdout = child
            .take_stdout()
            .context("ACP Client Terminal stdout was unavailable")?;
        let stderr = child
            .take_stderr()
            .context("ACP Client Terminal stderr was unavailable")?;
        let (control, controls) = mpsc::unbounded_channel();
        let terminal = Arc::new(AcpClientTerminal {
            session_id: session_id.to_string(),
            owner: owner.clone(),
            output: Mutex::new(AcpClientTerminalOutput::new(output_byte_limit)),
            completion: RwLock::new(None),
            completion_changed: Notify::new(),
            open_output_readers: AtomicU64::new(2),
            output_readers_changed: Notify::new(),
            control,
        });
        state
            .terminals
            .insert(terminal_id.clone(), terminal.clone());
        drop(state);
        spawn_acp_client_terminal_output_reader(terminal.clone(), stdout);
        spawn_acp_client_terminal_output_reader(terminal.clone(), stderr);
        tokio::spawn(supervise_acp_client_terminal(child, terminal, controls));
        Ok(json!({"terminalId": terminal_id}))
    }

    async fn output(
        &self,
        session_id: &str,
        owner: &AcpRuntimeOwner,
        terminal_id: &str,
    ) -> Result<Value> {
        Ok(self
            .terminal(session_id, owner, terminal_id)
            .await?
            .output()
            .await)
    }

    async fn wait_for_exit(
        &self,
        session_id: &str,
        owner: &AcpRuntimeOwner,
        terminal_id: &str,
    ) -> Result<Value> {
        Ok(self
            .terminal(session_id, owner, terminal_id)
            .await?
            .wait_for_exit()
            .await?
            .wire_value())
    }

    async fn kill(
        &self,
        session_id: &str,
        owner: &AcpRuntimeOwner,
        terminal_id: &str,
    ) -> Result<Value> {
        self.terminal(session_id, owner, terminal_id)
            .await?
            .kill()
            .await?;
        Ok(json!({}))
    }

    async fn release(
        &self,
        session_id: &str,
        owner: &AcpRuntimeOwner,
        terminal_id: &str,
    ) -> Result<Value> {
        let terminal = {
            let state = self.state.lock().await;
            match state.terminals.get(terminal_id) {
                Some(terminal) if terminal.session_id == session_id && &terminal.owner == owner => {
                    Some(terminal.clone())
                }
                Some(_) => bail!("ACP Client Terminal belongs to another Session"),
                // Release is idempotent so a retried response cannot strand a
                // process after the first request already removed its handle.
                None => return Ok(json!({})),
            }
        };
        if let Some(terminal) = terminal {
            let settled =
                cleanup_acp_client_terminals(vec![(terminal_id.to_string(), terminal)]).await;
            if !settled.contains(terminal_id) {
                bail!("ACP Client Terminal did not exit before its release deadline");
            }
            self.state.lock().await.terminals.remove(terminal_id);
        }
        Ok(json!({}))
    }

    async fn release_session(&self, session_id: &str, owner: &AcpRuntimeOwner) {
        let terminals = {
            let state = self.state.lock().await;
            state
                .terminals
                .iter()
                .filter(|(_, terminal)| {
                    terminal.session_id == session_id && &terminal.owner == owner
                })
                .map(|(id, terminal)| (id.clone(), terminal.clone()))
                .collect::<Vec<_>>()
        };
        let settled = cleanup_acp_client_terminals(terminals).await;
        self.state
            .lock()
            .await
            .terminals
            .retain(|id, _| !settled.contains(id));
    }

    async fn release_all(&self) {
        let terminals = {
            let mut state = self.state.lock().await;
            state.closed = true;
            state
                .terminals
                .iter()
                .map(|(id, terminal)| (id.clone(), terminal.clone()))
                .collect::<Vec<_>>()
        };
        let settled = cleanup_acp_client_terminals(terminals).await;
        self.state
            .lock()
            .await
            .terminals
            .retain(|id, _| !settled.contains(id));
    }

    async fn is_empty(&self) -> bool {
        self.state.lock().await.terminals.is_empty()
    }

    async fn terminal(
        &self,
        session_id: &str,
        owner: &AcpRuntimeOwner,
        terminal_id: &str,
    ) -> Result<Arc<AcpClientTerminal>> {
        let terminal = self
            .state
            .lock()
            .await
            .terminals
            .get(terminal_id)
            .cloned()
            .context("ACP Client Terminal is unavailable or was released")?;
        if terminal.session_id != session_id || &terminal.owner != owner {
            bail!("ACP Client Terminal belongs to another Session or AgentRun");
        }
        Ok(terminal)
    }
}

fn terminal_arguments(params: &Value) -> Result<Vec<OsString>> {
    let Some(arguments) = params.get("args") else {
        return Ok(Vec::new());
    };
    let arguments = arguments
        .as_array()
        .context("terminal/create args must be an array")?;
    if arguments.len() > 4096 {
        bail!("terminal/create has too many arguments");
    }
    arguments
        .iter()
        .map(|argument| {
            argument
                .as_str()
                .map(OsString::from)
                .context("terminal/create argument must be a string")
        })
        .collect()
}

fn terminal_id(params: &Value) -> Result<&str> {
    params
        .get("terminalId")
        .and_then(Value::as_str)
        .context("ACP Client Terminal request has no terminalId")
}

fn terminal_environment(params: &Value) -> Result<BTreeMap<OsString, OsString>> {
    let Some(environment) = params.get("env") else {
        return Ok(BTreeMap::new());
    };
    let environment = environment
        .as_array()
        .context("terminal/create env must be an array")?;
    if environment.len() > 256 {
        bail!("terminal/create has too many environment variables");
    }
    environment
        .iter()
        .map(|variable| {
            let name = variable
                .get("name")
                .and_then(Value::as_str)
                .context("terminal/create environment variable has no name")?;
            let value = variable
                .get("value")
                .and_then(Value::as_str)
                .context("terminal/create environment variable has no value")?;
            Ok((OsString::from(name), OsString::from(value)))
        })
        .collect()
}

fn terminal_working_directory(execution_root: &Path, params: &Value) -> Result<PathBuf> {
    let Some(cwd) = params.get("cwd").filter(|value| !value.is_null()) else {
        return Ok(execution_root.to_path_buf());
    };
    let cwd = cwd
        .as_str()
        .context("terminal/create cwd must be a string")?;
    if !Path::new(cwd).is_absolute() {
        bail!("terminal/create cwd must be absolute");
    }
    let cwd = PathBuf::from(cwd);
    if !cwd.is_dir() {
        bail!("terminal/create cwd is not an existing directory");
    }
    Ok(cwd)
}

fn terminal_output_byte_limit(params: &Value) -> Result<usize> {
    let requested = match params.get("outputByteLimit") {
        Some(Value::Null) | None => ACP_CLIENT_TERMINAL_DEFAULT_OUTPUT_BYTES as u64,
        Some(value) => value
            .as_u64()
            .context("terminal/create outputByteLimit must be an unsigned integer")?,
    };
    Ok(usize::try_from(requested)
        .unwrap_or(usize::MAX)
        .min(ACP_CLIENT_TERMINAL_MAX_OUTPUT_BYTES))
}

fn spawn_acp_client_terminal_output_reader<R>(terminal: Arc<AcpClientTerminal>, mut reader: R)
where
    R: AsyncRead + Unpin + Send + 'static,
{
    tokio::spawn(async move {
        let mut buffer = [0_u8; 16 * 1024];
        loop {
            match reader.read(&mut buffer).await {
                Ok(0) => break,
                Ok(read) => terminal.output.lock().await.append(&buffer[..read]),
                Err(_) => break,
            }
        }
        terminal.open_output_readers.fetch_sub(1, Ordering::AcqRel);
        terminal.output_readers_changed.notify_waiters();
    });
}

async fn supervise_acp_client_terminal(
    mut child: ManagedProcess,
    terminal: Arc<AcpClientTerminal>,
    mut controls: mpsc::UnboundedReceiver<AcpClientTerminalControl>,
) {
    let completion = loop {
        tokio::select! {
            status = child.wait() => {
                break status
                    .map(AcpClientTerminalExit::from_status)
                    .map_err(|error| format!("failed to wait for ACP Client Terminal: {error}"));
            }
            control = controls.recv() => match control {
                Some(AcpClientTerminalControl::Kill(sender)) => {
                    let result = child.force_terminate_tree().map_err(|error| error.to_string());
                    let _ = sender.send(result);
                }
                None => {
                    let _ = child.force_terminate_tree();
                }
            }
        }
    };
    *terminal.completion.write().await = Some(completion);
    terminal.completion_changed.notify_waiters();
    while let Ok(AcpClientTerminalControl::Kill(sender)) = controls.try_recv() {
        let _ = sender.send(Ok(()));
    }
}

async fn cleanup_acp_client_terminals(
    terminals: Vec<(String, Arc<AcpClientTerminal>)>,
) -> HashSet<String> {
    for (_, terminal) in &terminals {
        let _ = terminal.kill().await;
    }
    let deadline = Instant::now() + Duration::from_secs(2);
    let mut settled = HashSet::new();
    for (terminal_id, terminal) in terminals {
        let remaining = deadline.saturating_duration_since(Instant::now());
        if matches!(
            timeout(remaining, terminal.wait_for_exit()).await,
            Ok(Ok(_))
        ) {
            settled.insert(terminal_id);
        }
    }
    settled
}

#[derive(Clone)]
pub(crate) struct AcpRpcError {
    pub(crate) code: Option<i64>,
    structured_code: Option<String>,
    resource_uri: Option<String>,
    session_id: Option<String>,
    project_root: Option<String>,
    message: String,
    provider_detail: Option<String>,
    minimax_steer_pre_delivery_rejection: bool,
    hermes_session_missing: bool,
    hermes_input_admitted: bool,
}

impl std::fmt::Debug for AcpRpcError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        // Machine fields retain native values for exact target comparison. They
        // must never enter diagnostics, even through anyhow's alternate Debug.
        formatter
            .debug_struct("AcpRpcError")
            .field("code", &self.code)
            .finish_non_exhaustive()
    }
}

impl AcpRpcError {
    pub(crate) fn from_response(value: &Value) -> Self {
        let message = value
            .get("message")
            .and_then(Value::as_str)
            .unwrap_or("ACP request failed")
            .to_string();
        let provider_detail = value
            .get("data")
            .and_then(|data| {
                data.as_str()
                    .or_else(|| data.get("error").and_then(Value::as_str))
                    .or_else(|| data.get("details").and_then(Value::as_str))
                    .or_else(|| data.get("message").and_then(Value::as_str))
            })
            .and_then(|detail| sanitize_public_runtime_error(detail, &[]))
            .filter(|detail| detail != &message);
        Self {
            code: value.get("code").and_then(Value::as_i64),
            resource_uri: value
                .pointer("/data/uri")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty() && s.len() <= 1024)
                .map(str::to_owned),
            session_id: value
                .pointer("/data/sessionId")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty() && s.len() <= 256)
                .map(str::to_owned),
            project_root: value
                .pointer("/data/projectRoot")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty() && s.len() <= 32768)
                .map(str::to_owned),
            structured_code: value
                .pointer("/data/code")
                .or_else(|| value.pointer("/data/error/code"))
                .or_else(|| value.pointer("/data/kind"))
                .and_then(Value::as_str)
                .filter(|code| {
                    !code.is_empty()
                        && code.len() <= 64
                        && code.bytes().all(|byte| {
                            byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-' | b'.')
                        })
                })
                .map(str::to_string),
            hermes_session_missing: value["code"] == -32603
                && value["data"]["details"] == "not_found",
            hermes_input_admitted: value["data"]["details"] == "admitted_turn_failed",
            minimax_steer_pre_delivery_rejection: value["code"] == -32602
                && matches!(
                    message.as_str(),
                    "Invalid params: Steering requires an admitted, active ACP prompt Turn for this Session."
                        | "Invalid params: The active ACP prompt Turn changed before steering was admitted."
                ),
            message,
            provider_detail,
        }
    }

    pub(crate) fn from_prompt_result(kind: AdapterKind, result: &Value) -> Option<Self> {
        if kind != AdapterKind::CodebuddyCli || result.get("stopReason")?.as_str()? != "refusal" {
            return None;
        }
        // CodeBuddy wraps model-request errors in a successful ACP response.
        // Read only its terminal error envelope, never arbitrary update metadata.
        let raw = result
            .pointer("/_meta/codebuddy.ai~1errorMessage")?
            .as_str()?;
        if raw.len() > 64 * 1024 {
            return None;
        }
        let error: Value = serde_json::from_str(raw).ok()?;
        if error.get("message")?.as_str()?.trim().is_empty() {
            return None;
        }
        Some(Self::from_response(&error))
    }

    // Called only for a correlated session/resume or session/load response.
    // These are Adapter protocol codes, never diagnostic text classifications.
    fn rejects_restore_target(&self, kind: AdapterKind, session_id: &str, cwd: &str) -> bool {
        match kind {
            // Match the entire native resource identifier, not error.message or
            // substrings. Copilot's data.uri is phrase-shaped; an absent or changed
            // URI is unknown, including a different resource missing during restore.
            AdapterKind::CopilotCli => {
                self.code == Some(-32002)
                    && self.resource_uri.as_deref()
                        == Some(format!("Session {session_id} not found").as_str())
            }
            AdapterKind::MinimaxCodeCli => {
                self.code == Some(-32002) && self.resource_uri.as_deref() == Some(session_id)
            }
            AdapterKind::QwenCode => {
                self.code == Some(-32002)
                    && self.resource_uri.as_deref()
                        == Some(format!("session:{session_id}").as_str())
            }
            AdapterKind::QoderCli => {
                self.code == Some(-32602)
                    && self.structured_code.as_deref() == Some("INVALID_SESSION_IDENTIFIER")
                    && self.session_id.as_deref() == Some(session_id)
                    && self.project_root.as_deref() == Some(cwd)
            }
            AdapterKind::HermesCli => self.hermes_session_missing,
            // The official bridge emits this only for the native resume call,
            // not a later subscribe, model, permission or MCP operation.
            AdapterKind::ZcodeApp => self.code == Some(-32004),
            _ => false,
        }
    }

    fn diagnostic(&self) -> String {
        let detail = self.provider_detail.as_ref().map_or_else(
            || self.message.clone(),
            |provider_detail| format!("{}: {provider_detail}", self.message),
        );
        self.code.map_or_else(
            || detail.clone(),
            |code| format!("ACP error {code}: {detail}"),
        )
    }
}

impl std::fmt::Display for AcpRpcError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(&self.diagnostic())
    }
}

impl std::error::Error for AcpRpcError {}

#[derive(Clone)]
struct ZcodeBackgroundRoute {
    owner: AcpRuntimeOwner,
    identity: Value,
    tool_update: Value,
    finished: bool,
}

struct QueuedSteeringInput {
    owner: AcpRuntimeOwner,
    session_id: String,
    prompt_id: String,
    text: String,
    receipt: oneshot::Sender<Result<String>>,
}

pub(crate) struct AcpHost {
    credential_redactor: Option<rovai_core::runtime_custom_api::CredentialRedactor>,
    adapter_kind: AdapterKind,
    launch_runtime: FrozenAgentRuntimeConfig,
    opencode_program_identity: Option<String>,
    client_terminal_mode: AcpClientTerminalMode,
    client_terminal_bridge: Option<AcpClientTerminalBridge>,
    host_instance_id: String,
    root_pid: u32,
    child: Mutex<ManagedProcess>,
    stdin: Mutex<Box<dyn AsyncWrite + Unpin + Send>>,
    pending: Mutex<HashMap<u64, PendingRpc>>,
    next_id: AtomicU64,
    next_compaction_observation_sequence: AtomicU64,
    grok_acceptance_auto_compact_armed: AtomicBool,
    retire_after_steer: AtomicBool,
    opencode_steering_changed: Notify,
    qwen_steering: Mutex<HashMap<String, QueuedSteeringInput>>,
    routes: RwLock<HashMap<String, AcpSessionRoute>>,
    late_context_owners: RwLock<HashMap<String, (AcpRuntimeOwner, Instant)>>,
    ingress_fence: Mutex<()>,
    compaction_observers: RwLock<HashMap<String, AcpCompactionObserverRoute>>,
    known_sessions: RwLock<HashSet<String>>,
    opencode_open_children: Mutex<HashSet<(String, String)>>,
    opencode_has_background_shell: AtomicBool,
    zcode_background: std::sync::Mutex<HashMap<(String, String), ZcodeBackgroundRoute>>,
    paired_tools: Mutex<HashMap<(String, String, String), Value>>,
    cline_observed_sequences: Mutex<HashMap<(String, String), u64>>,
    zcode_detached_prompts: RwLock<HashMap<String, AcpSessionRoute>>,
    zcode_cleanup_confirmed: AtomicBool,
    session_results: RwLock<HashMap<String, Value>>,
    incoming: mpsc::UnboundedSender<AcpIncoming>,
    alive: AtomicBool,
    exit_handled: AtomicBool,
    stdout_finished: Notify,
    protocol_violated: AtomicBool,
    initialize_result: RwLock<Option<Value>>,
    trae_permission_mode: Option<String>,
    startup_diagnostics: Mutex<String>,
    private_config_root: Option<PathBuf>,
    detector_config_root: Option<PathBuf>,
    ephemeral_config: Mutex<Option<EphemeralMcpConfigFile>>,
    executable_path: PathBuf,
    builtin_tools: Option<BuiltinToolProcessConfig>,
    grok_context_windows: BTreeMap<String, i64>,
    codebuddy_config_dir: Option<PathBuf>,
    native_usage_data_dir: Option<PathBuf>,
}

fn enrich_paired_tool_message(
    adapter_kind: AdapterKind,
    tools: &mut HashMap<(String, String, String), Value>,
    session_id: &str,
    prompt_id: &str,
    message: &mut Value,
) -> Result<bool> {
    if adapter_kind == AdapterKind::MinimaxCodeCli {
        // MiniMax permission IDs are independent from model tool-call IDs.
        // Associate only one complete, identical native proposal in this exact
        // Session/Prompt; ambiguity is a protocol error, never a guessed receipt.
        if message["method"] == "session/request_permission" {
            let proposal = &message["params"]["toolCall"];
            let id = proposal["toolCallId"]
                .as_str()
                .filter(|id| !id.is_empty())
                .context("minimax_permission_id_missing")?;
            ensure!(tools.len() < 1024, "acp_tool_budget_exceeded");
            tools.insert(
                (session_id.into(), prompt_id.into(), id.into()),
                json!({"permission":proposal}),
            );
        } else if message["method"] == "session/update" {
            let update = &mut message["params"]["update"];
            if !matches!(
                update["sessionUpdate"].as_str(),
                Some("tool_call" | "tool_call_update")
            ) {
                return Ok(true);
            }
            let id = update["toolCallId"]
                .as_str()
                .filter(|id| !id.is_empty())
                .context("acp_tool_id_missing")?
                .to_string();
            let key = (session_id.to_string(), prompt_id.to_string(), id.clone());
            // Permission frames carry objects; tool frames carry string JSON
            // and omit the name from later updates.
            if let Some(raw) = update["rawInput"].as_str()
                && let Ok(input) = serde_json::from_str::<Value>(raw)
                && input.is_object()
            {
                update["rawInput"] = input;
            }
            if update["rawInput"].is_null()
                && let Some(input) = tools.get(&key).and_then(|value| value.get("rawInput"))
            {
                update["rawInput"] = input.clone();
            }
            let name = update["name"]
                .as_str()
                .or_else(|| update["title"].as_str())
                .or_else(|| tools.get(&key).and_then(|v| v["toolName"].as_str()))
                .map(str::to_owned);
            if let Some(name) = &name {
                update["name"] = json!(name);
            }
            normalize_minimax_file_update(update);
            // MiniMax returns the native command outcome under details; retain
            // only its numeric exit status for the shared command classifier.
            if let Some(code) = update
                .pointer("/rawOutput/details/execution/exitCode")
                .and_then(Value::as_i64)
            {
                update["exitCode"] = json!(code);
            }
            if let Some(alias) = tools.get(&key).and_then(|value| value["alias"].as_str()) {
                update["toolCallId"] = json!(alias);
                return Ok(true);
            }
            if update["rawInput"].is_object() && name.is_some() {
                let matches: Vec<_> = tools
                    .iter()
                    .filter(|((session, prompt, _), value)| {
                        session == session_id
                            && prompt == prompt_id
                            && value["bound"].is_null()
                            && value["permission"]["rawInput"] == update["rawInput"]
                            && value["permission"]["name"].as_str() == name.as_deref()
                    })
                    .map(|(key, _)| key.clone())
                    .collect();
                ensure!(
                    matches.len() <= 1,
                    "minimax_permission_tool_identity_ambiguous"
                );
                if let Some(permission_key) = matches.first() {
                    ensure!(tools.len() < 1024, "acp_tool_budget_exceeded");
                    let permission_id = permission_key.2.clone();
                    tools.get_mut(permission_key).unwrap()["bound"] = json!(id);
                    tools.insert(key, json!({"alias":permission_id,"toolName":name,"rawInput":update["rawInput"]}));
                    update["toolCallId"] = json!(permission_id);
                } else if let Some(name) = name {
                    ensure!(
                        tools.len() < 1024 || tools.contains_key(&key),
                        "acp_tool_budget_exceeded"
                    );
                    tools.insert(key, json!({"toolName":name,"rawInput":update["rawInput"]}));
                }
            } else if let Some(name) = name {
                ensure!(
                    tools.len() < 1024 || tools.contains_key(&key),
                    "acp_tool_budget_exceeded"
                );
                tools.insert(key, json!({"toolName":name,"rawInput":update["rawInput"]}));
            }
        }
        return Ok(true);
    }
    if message["method"] != "session/update" {
        return Ok(true);
    }
    let update = &mut message["params"]["update"];
    let Some(stage) = update["sessionUpdate"].as_str() else {
        return Ok(true);
    };
    if !matches!(stage, "tool_call" | "tool_call_update") {
        return Ok(true);
    }
    let call_id = update["toolCallId"]
        .as_str()
        .filter(|id| !id.is_empty())
        .context("acp_tool_id_missing")?
        .to_string();
    let key = (session_id.to_string(), prompt_id.to_string(), call_id);
    let terminal = matches!(update["status"].as_str(), Some("completed" | "failed"));
    let enrich = match adapter_kind {
        AdapterKind::CommandCodeCli => crate::command_code_acp::enrich_tool_update,
        AdapterKind::GooseCli => crate::goose::enrich_tool_update,
        _ => crate::cline::enrich_tool_update,
    };
    // Cline requests permission before execution. It emits a populated pending
    // tool_call_update, then failed on denial, without ever emitting tool_call.
    // Retain that input for the failure; a denied proposal is never a mutation.
    if stage == "tool_call" || (update["status"] == "pending" && update["rawInput"].is_object()) {
        ensure!(
            tools.len() < 1024 || tools.contains_key(&key),
            "acp_tool_budget_exceeded"
        );
        enrich(update, None);
        tools.insert(key, update.clone());
    } else if terminal {
        let initial = tools.get(&key).cloned();
        let permission_only_denial = adapter_kind == AdapterKind::ClineCli
            && update["status"] == "failed"
            && update["rawOutput"].is_null()
            && initial
                .as_ref()
                .is_some_and(|value| value["sessionUpdate"] == "tool_call_update");
        // Permission rejection and the native tool runner may each report the
        // same failure. The permission notification has no rawOutput; keep its
        // input until the actual result arrives (or prompt cleanup). Cline may
        // label that result "completed" while reporting success=false inside.
        ensure!(
            initial.is_some() || update["status"] == "failed",
            "acp_terminal_without_tool_call"
        );
        if initial
            .as_ref()
            .is_some_and(|value| value["status"] == "failed")
        {
            update["status"] = json!("failed");
        }
        enrich(update, initial.as_ref());
        if update["status"] == "failed" && update["rawOutput"].is_null() {
            if let Some(initial) = tools.get_mut(&key) {
                initial["status"] = json!("failed");
            }
        } else {
            tools.remove(&key);
        }
        // Core already owns the resolved permission decision. This notification
        // is not the tool result: auditing it now and then auditing the native
        // result would give one Action ID two different idempotent payloads.
        if permission_only_denial {
            return Ok(false);
        }
    } else if let Some(initial) = tools.get(&key) {
        enrich(update, Some(initial));
    }
    Ok(true)
}

fn minimax_input_path(update: &Value) -> Option<String> {
    let input = update.get("rawInput")?.as_object()?;
    let paths = ["path", "file_path", "filePath"]
        .into_iter()
        .filter_map(|key| input.get(key).and_then(Value::as_str))
        .map(str::trim)
        .filter(|path| !path.is_empty())
        .collect::<BTreeSet<_>>();
    (paths.len() == 1).then(|| (*paths.first().unwrap()).to_string())
}

fn normalize_minimax_file_update(update: &mut Value) {
    // MiniMax's ACP diff is a rendered preview (line numbers, ellipses, possibly
    // truncation), not full before/after. Only the native result's patch may
    // enter the separate, path-bound patch admission below Application.
    if let Some(content) = update.get_mut("content").and_then(Value::as_array_mut) {
        content.retain(|block| block["type"] != "diff");
    }
    if matches!(update["name"].as_str(), Some("read" | "write" | "edit"))
        && update
            .get("locations")
            .is_none_or(|value| value.is_null() || value.as_array().is_some_and(Vec::is_empty))
        && let Some(path) = minimax_input_path(update)
    {
        // ACP omits workspace-relative locations; the native tool's exact
        // structured argument is sufficient. Shared normalization owns roots.
        update["locations"] = json!([{"path":path}]);
    }
}

fn codebuddy_config_dir(spec: &ManagedProcessLaunchSpec) -> Result<PathBuf> {
    let value = |key: &str| spec.environment_value(key).filter(|v| !v.is_empty());
    let configured = value("CODEBUDDY_CONFIG_DIR").map(PathBuf::from);
    let home = if cfg!(windows) {
        value("USERPROFILE")
    } else {
        value("HOME")
    };
    let root = configured
        .or_else(|| home.map(|home| PathBuf::from(home).join(".codebuddy")))
        .or_else(|| dirs::home_dir().map(|home| home.join(".codebuddy")))
        .context("CodeBuddy native configuration directory unavailable")?;
    Ok(if root.is_absolute() {
        root
    } else {
        spec.working_directory().join(root)
    })
}

fn minimax_data_dir(spec: &ManagedProcessLaunchSpec) -> Option<PathBuf> {
    let value = |key: &str| {
        spec.environment_value(key)
            .filter(|v| !v.to_string_lossy().trim().is_empty())
    };
    let root = value("MINIMAX_DATA_DIR")
        .or_else(|| value("MAVIS_DATA_DIR"))
        .map(PathBuf::from)
        .or_else(|| {
            value(if cfg!(windows) { "USERPROFILE" } else { "HOME" })
                .map(|home| PathBuf::from(home).join(".minimax"))
        })
        .or_else(|| dirs::home_dir().map(|home| home.join(".minimax")))?;
    Some(if root.is_absolute() {
        root
    } else {
        spec.working_directory().join(root)
    })
}

async fn verify_codebuddy_restore_target(root: &Path, session_id: &str, cwd: &str) -> Result<()> {
    // CodeBuddy 2.133.1 returns success for load of a nonexistent transcript.
    // Its session/list is unsupported. Check only its exact native file; never
    // scan other sessions or read the latest member environment for a live Host.
    ensure!(
        uuid::Uuid::parse_str(session_id).is_ok(),
        "CodeBuddy restore target is not a UUID"
    );
    let path = crate::native_usage::codebuddy_session_path(root, cwd, session_id);
    match tokio::fs::metadata(path).await {
        Ok(metadata) => {
            ensure!(
                metadata.is_file(),
                "CodeBuddy restore target is not a regular file"
            );
            Ok(())
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Err(anyhow::anyhow!(
            "CodeBuddy native Session history is missing"
        )
        .context(rovai_core::runtime::NativeSessionResumeFailure::Incompatible)),
        Err(error) => Err(error).context("CodeBuddy native Session history cannot be inspected"),
    }
}

impl AcpHost {
    #[allow(clippy::too_many_arguments)]
    async fn spawn(
        cwd: &Path,
        workspace: &AgentRunWorkspace,
        permission_semantics: PermissionSemantics,
        frozen_runtime: &FrozenAgentRuntimeConfig,
        incoming: mpsc::UnboundedSender<AcpIncoming>,
        builtin_tools: Option<BuiltinToolProcessConfig>,
        compaction_detector_policy: CompactionDetectorPolicy,
        allow_client_fs: bool,
        external_mcp_servers: &BTreeMap<String, McpServerDefinition>,
        private_runtime_dir: &Path,
        attachment_access_root: Option<&Path>,
        startup_bootstrap: Option<&str>,
    ) -> Result<Arc<Self>> {
        rovai_core::runtime_discovery::with_launch_environment(
            frozen_runtime.environment.clone(),
            Self::spawn_in_environment(
                cwd,
                workspace,
                permission_semantics,
                frozen_runtime,
                incoming,
                builtin_tools,
                compaction_detector_policy,
                allow_client_fs,
                external_mcp_servers,
                private_runtime_dir,
                attachment_access_root,
                startup_bootstrap,
            ),
        )
        .await
    }

    #[allow(clippy::too_many_arguments)]
    async fn spawn_in_environment(
        cwd: &Path,
        workspace: &AgentRunWorkspace,
        permission_semantics: PermissionSemantics,
        frozen_runtime: &FrozenAgentRuntimeConfig,
        incoming: mpsc::UnboundedSender<AcpIncoming>,
        builtin_tools: Option<BuiltinToolProcessConfig>,
        compaction_detector_policy: CompactionDetectorPolicy,
        allow_client_fs: bool,
        external_mcp_servers: &BTreeMap<String, McpServerDefinition>,
        private_runtime_dir: &Path,
        attachment_access_root: Option<&Path>,
        startup_bootstrap: Option<&str>,
    ) -> Result<Arc<Self>> {
        if !runtime_launch_allowed(
            frozen_runtime.adapter_kind,
            RuntimeLaunchPurpose::AgentExecution,
        ) {
            bail!("Runtime launch policy rejected Agent execution");
        }
        let max_frame_bytes = protocol_frame_bytes()?;
        let mut private_config =
            prepare_private_host_config(private_runtime_dir, frozen_runtime.adapter_kind)?;
        let private_config_root = private_config.as_ref().map(|config| config.root.as_path());
        if frozen_runtime.adapter_kind == AdapterKind::MinimaxCodeCli {
            let bootstrap = startup_bootstrap
                .filter(|value| !value.trim().is_empty())
                .context("MiniMax Code startup Bootstrap is missing")?;
            write_private_text_file(
                &private_config_root
                    .context("MiniMax Code private Host directory missing")?
                    .join("system-prompt.txt"),
                bootstrap,
            )?;
        }

        let host_instance_id = uuid::Uuid::new_v4().to_string();
        let grok_configuration = if frozen_runtime.adapter_kind == AdapterKind::GrokBuild {
            Some(load_grok_native_configuration()?)
        } else {
            None
        };
        let grok_byok_configured = grok_configuration
            .as_ref()
            .is_some_and(|c| c.byok_configured);
        let grok_context_windows = grok_configuration
            .as_ref()
            .map(|c| c.context_windows.clone())
            .unwrap_or_default();
        let mut command = if frozen_runtime.adapter_kind == AdapterKind::ZcodeApp {
            crate::zcode::command(Path::new(&frozen_runtime.executable_path))?
        } else {
            Command::new(&frozen_runtime.executable_path)
        };
        rovai_core::runtime_discovery::configure_runtime_command(
            frozen_runtime.adapter_kind,
            &mut command,
        );
        if let Some(environment) = &frozen_runtime.environment {
            environment.apply(&mut command)?;
        }
        if frozen_runtime.adapter_kind != AdapterKind::HermesCli {
            if let Some(config) = &builtin_tools {
                config.configure_command(&mut command)?;
            }
        }
        if frozen_runtime.adapter_kind == AdapterKind::HermesCli {
            crate::hermes::configure_command(&mut command)?;
        }
        let ephemeral_config = configure_runtime_command(
            &mut command,
            workspace,
            permission_semantics,
            frozen_runtime,
            !allow_client_fs,
            external_mcp_servers,
            private_runtime_dir,
            private_config_root,
            attachment_access_root,
            builtin_tools
                .as_ref()
                .map(BuiltinToolProcessConfig::run_tmp),
        )
        .context("failed to configure ACP Runtime command")?;
        let mut command_bootstrap_nonce =
            if frozen_runtime.adapter_kind == AdapterKind::CommandCodeCli {
                Some(crate::command_code_acp::configure_host(
                    &mut command,
                    private_config_root.context("Command Code private Host directory missing")?,
                )?)
            } else {
                None
            };
        let detector_config_root = if compaction_detector_policy
            == CompactionDetectorPolicy::BestEffort
            && !(frozen_runtime.adapter_kind == AdapterKind::OpencodeCli
                && crate::opencode_compat::Generation::from_version(
                    frozen_runtime.reported_version.as_deref(),
                ) == Some(crate::opencode_compat::Generation::V2))
        {
            match builtin_tools.as_ref() {
                Some(builtin_tools) => match configure_compaction_detector_command(
                    &mut command,
                    frozen_runtime.adapter_kind,
                    &host_instance_id,
                    builtin_tools,
                    private_runtime_dir,
                    cwd,
                ) {
                    Ok(root) => root,
                    Err(error) => {
                        eprintln!(
                            "{} compaction detector configuration is unavailable; Runtime startup continues: {error:#}",
                            frozen_runtime.adapter_kind.as_str()
                        );
                        None
                    }
                },
                None => None,
            }
        } else {
            None
        };
        let process_working_directory = if frozen_runtime.adapter_kind == AdapterKind::KiroCli {
            private_config_root.context("Kiro Host isolation directory is missing")?
        } else {
            cwd
        };
        let process_working_directory = PathBuf::from(acp_protocol_path(process_working_directory));
        command.current_dir(&process_working_directory);
        let spec = ManagedProcessLaunchSpec::capture(
            &command,
            if frozen_runtime.adapter_kind == AdapterKind::HermesCli {
                ManagedProcessPurpose::RuntimeConnection
            } else {
                ManagedProcessPurpose::RuntimeHost
            },
            ManagedStdinPolicy::Piped,
            ManagedWindowsArgvDialect::MicrosoftCrt,
            format!("runtime-host:{}", frozen_runtime.adapter_kind.as_str()),
        )?;
        #[cfg(windows)]
        let spec = if frozen_runtime.adapter_kind == AdapterKind::AntigravityApp {
            spec.with_windows_compatible_executable_path()?
        } else {
            spec
        };
        let native_usage_data_dir = match frozen_runtime.adapter_kind {
            AdapterKind::MinimaxCodeCli => minimax_data_dir(&spec),
            AdapterKind::KiloCli => crate::kilo::database_path(&spec),
            _ => None,
        };
        let codebuddy_config_dir = (frozen_runtime.adapter_kind == AdapterKind::CodebuddyCli)
            .then(|| codebuddy_config_dir(&spec))
            .transpose()?;
        let client_terminal_mode = AgentRuntimeAdapterRegistry::default()
            .acp_client_terminal_mode(frozen_runtime.adapter_kind);
        let client_terminal_bridge = if client_terminal_mode.is_available() {
            Some(AcpClientTerminalBridge::new(
                workspace.path(),
                spec.clone(),
            )?)
        } else {
            None
        };
        let mut startup = PreparedAcpProcess {
            config: private_config.take(),
            child: None,
        };
        let child = match ManagedProcess::spawn_owned(spec) {
            Ok(child) => child,
            Err(failure) => {
                if failure.process_started() {
                    if let Some(config) = startup.config.as_mut() {
                        config.preparing = false;
                    }
                }
                let (error, confirmed) = failure.reap().await;
                if let Some(config) = startup.config.as_mut() {
                    config.preparing = confirmed;
                }
                return Err(error.context(format!(
                    "failed to start {} as an ACP server",
                    frozen_runtime.executable_path
                )));
            }
        };
        if let Some(config) = startup.config.as_mut() {
            config.preparing = false;
        }
        startup.child = Some(child);
        let child = startup.child.as_mut().expect("startup owns child");
        let root_pid = child.id().context("ACP process has no root PID")?;
        #[cfg(target_os = "macos")]
        child.track_descendants(&private_runtime_dir.join("owned-processes"))?;
        let stdin = child.take_stdin().context("ACP stdin was unavailable")?;
        let stdout = child.take_stdout().context("ACP stdout was unavailable")?;
        let stderr = child.take_stderr().context("ACP stderr was unavailable")?;
        let (stdin, stdout): (
            Box<dyn AsyncWrite + Unpin + Send>,
            Box<dyn AsyncRead + Unpin + Send>,
        ) = if frozen_runtime.adapter_kind == AdapterKind::ZcodeApp {
            let mode = if permission_semantics == PermissionSemantics::CoreEnforcedV1
                && workspace.access == "read_only"
            {
                "plan"
            } else {
                frozen_runtime
                    .permissions
                    .values
                    .get("permission_mode")
                    .and_then(Value::as_str)
                    .context("ZCode permission mode missing")?
            };
            let bridge = crate::zcode::transport::start(
                stdin,
                stdout,
                crate::zcode::NativeConfig::load_for_executable(
                    cwd,
                    Path::new(&frozen_runtime.executable_path),
                )?,
                // Session RPCs use the protocol spelling, not Rust's Win32
                // verbatim spelling. The bridge must compare that same key.
                PathBuf::from(acp_protocol_path(cwd)),
                mode.to_string(),
            );
            let (read, write) = tokio::io::split(bridge);
            (Box::new(write), Box::new(read))
        } else {
            (Box::new(stdin), Box::new(stdout))
        };
        let host = Arc::new(Self {
            credential_redactor: frozen_runtime
                .environment
                .as_ref()
                .map(|env| env.redactor()),
            adapter_kind: frozen_runtime.adapter_kind,
            launch_runtime: frozen_runtime.clone(),
            opencode_program_identity: if frozen_runtime.adapter_kind == AdapterKind::OpencodeCli {
                Some(crate::opencode_compat::program_identity(frozen_runtime)?)
            } else {
                None
            },
            client_terminal_mode,
            codebuddy_config_dir,
            native_usage_data_dir,
            client_terminal_bridge,
            host_instance_id,
            root_pid,
            child: Mutex::new(startup.child.take().expect("Host takes startup child")),
            stdin: Mutex::new(stdin),
            pending: Mutex::new(HashMap::new()),
            next_id: AtomicU64::new(1),
            next_compaction_observation_sequence: AtomicU64::new(1),
            grok_acceptance_auto_compact_armed: AtomicBool::new(false),
            retire_after_steer: AtomicBool::new(false),
            opencode_steering_changed: Notify::new(),
            qwen_steering: Mutex::new(HashMap::new()),
            routes: RwLock::new(HashMap::new()),
            late_context_owners: RwLock::new(HashMap::new()),
            ingress_fence: Mutex::new(()),
            compaction_observers: RwLock::new(HashMap::new()),
            known_sessions: RwLock::new(HashSet::new()),
            opencode_open_children: Mutex::new(HashSet::new()),
            opencode_has_background_shell: AtomicBool::new(false),
            zcode_background: std::sync::Mutex::new(HashMap::new()),
            paired_tools: Mutex::new(HashMap::new()),
            cline_observed_sequences: Mutex::new(HashMap::new()),
            zcode_detached_prompts: RwLock::new(HashMap::new()),
            zcode_cleanup_confirmed: AtomicBool::new(false),
            session_results: RwLock::new(HashMap::new()),
            incoming,
            alive: AtomicBool::new(true),
            exit_handled: AtomicBool::new(false),
            stdout_finished: Notify::new(),
            protocol_violated: AtomicBool::new(false),
            initialize_result: RwLock::new(None),
            trae_permission_mode: (frozen_runtime.adapter_kind == AdapterKind::TraeCnCli).then(
                || {
                    if permission_semantics == PermissionSemantics::CoreEnforcedV1
                        && workspace.access == "read_only"
                    {
                        "plan".to_string()
                    } else {
                        frozen_runtime.permissions.values["permission_mode"]
                            .as_str()
                            .unwrap_or_default()
                            .to_string()
                    }
                },
            ),
            startup_diagnostics: Mutex::new(String::new()),
            private_config_root: startup.config.as_ref().map(|config| config.root.clone()),
            detector_config_root,
            ephemeral_config: Mutex::new(ephemeral_config),
            executable_path: PathBuf::from(&frozen_runtime.executable_path),
            builtin_tools,
            grok_context_windows,
        });
        Self::spawn_exit_watcher(&host);
        Self::spawn_stdout_reader(host.clone(), stdout, max_frame_bytes);
        Self::spawn_stderr_reader(host.clone(), stderr);
        if host.adapter_kind == AdapterKind::DeepseekHarness {
            let root = host
                .private_config_root
                .as_deref()
                .context("DSH private configuration missing")?;
            if let Err(error) =
                crate::dsh::await_model_preparation(root)
                    .await
                    .and_then(|prepared| {
                        if !crate::dsh::model_inputs_unchanged(&prepared) {
                            bail!("dsh_model_configuration_changed_during_preparation");
                        }
                        Ok(())
                    })
            {
                host.shutdown().await;
                return Err(error);
            }
        }
        let mut initialize_params = json!({
            "protocolVersion": 1,
            "clientCapabilities": {
                "fs": {
                    "readTextFile": allow_client_fs,
                    "writeTextFile": allow_client_fs
                },
                "terminal": host.client_terminal_mode.is_available()
            },
            "clientInfo": {
                "name": "rovai",
                "title": "Rovai-ai",
                "version": env!("CARGO_PKG_VERSION")
            }
        });
        if host.adapter_kind == AdapterKind::GooseCli {
            initialize_params["clientCapabilities"]["_meta"]["goose"]["customNotifications"] =
                json!(true);
        }
        if host.adapter_kind == AdapterKind::CopilotCli {
            initialize_params["clientCapabilities"]["_meta"] = json!({
                "github.com/copilot": {"events": ["assistant.usage", "assistant.intent", "session.error"]}
            });
        }
        if host.is_opencode_v2() {
            // V2 children may outlive a root prompt. Their native lifecycle
            // determines whether the existing Fleet may safely reuse this Host.
            initialize_params["clientCapabilities"]["_meta"] =
                json!({"opencode/child-session-updates": true});
        }
        let initialize_timeout = if host.adapter_kind == AdapterKind::HermesCli {
            // Cover private Home preparation, the launcher's 55-second Gateway
            // readiness budget, and the subsequent official ACP import/handshake.
            Duration::from_secs(90)
        } else if host.adapter_kind == AdapterKind::OpencodeCli
            && crate::opencode_compat::Generation::from_version(
                host.launch_runtime.reported_version.as_deref(),
            ) == Some(crate::opencode_compat::Generation::V1)
        {
            // V1 installs plugin dependencies during catalog discovery. If that
            // process exits first, its native lock expires after 60 seconds.
            // Allow recovery without deleting locks or resending accepted input.
            Duration::from_secs(90)
        } else {
            Duration::from_secs(45)
        };
        let initialized = host
            .rpc_with_timeout("initialize", initialize_params, initialize_timeout)
            .await;
        match initialized {
            Ok(result) if result.get("protocolVersion").and_then(Value::as_u64) == Some(1) => {
                if host.adapter_kind == AdapterKind::OpencodeCli
                    && let Some(version) =
                        result.pointer("/agentInfo/version").and_then(Value::as_str)
                    && crate::opencode_compat::Generation::require(
                        host.launch_runtime.reported_version.as_deref(),
                    )?
                    .conflicts_with(version)
                {
                    host.shutdown().await;
                    bail!(
                        "OpenCode initialize identity conflicts with the prepared launch contract (reported {version}); task input was not sent"
                    );
                }
                if host.adapter_kind == AdapterKind::HermesCli
                    && !crate::hermes::supported_version(
                        result.pointer("/agentInfo/version").and_then(Value::as_str),
                    )
                {
                    host.shutdown().await;
                    bail!("Rovai requires Hermes >= 0.22.4");
                }
                if host.adapter_kind == AdapterKind::CommandCodeCli {
                    let ready = {
                        let child = host.child.lock().await;
                        (|| {
                            crate::command_code_acp::verify_ready(
                                host.private_config_root
                                    .as_deref()
                                    .context("Command Code private Host missing")?,
                                &command_bootstrap_nonce
                                    .take()
                                    .context("Command initialize nonce missing")?,
                                |pid| child.owns_process_id(pid),
                            )
                        })()
                    };
                    if let Err(error) = ready {
                        host.shutdown().await;
                        return Err(error);
                    }
                }
                *host.initialize_result.write().await = Some(result.clone());
                let auth_method = match frozen_runtime.adapter_kind {
                    AdapterKind::CursorAgent => Ok(Some(("cursor_login", "Cursor"))),
                    AdapterKind::GrokBuild => health::select_grok_noninteractive_auth_method(
                        &result,
                        grok_byok_configured,
                    )
                    .map(|method| Some((method, "Grok Build"))),
                    _ => Ok(None),
                };
                let auth_method = match auth_method {
                    Ok(auth_method) => auth_method,
                    Err(error) => {
                        host.shutdown().await;
                        return Err(error);
                    }
                };
                if let Some((method_id, runtime_name)) = auth_method {
                    let advertised = result
                        .get("authMethods")
                        .and_then(Value::as_array)
                        .is_some_and(|methods| {
                            methods.iter().any(|method| {
                                method.get("id").and_then(Value::as_str) == Some(method_id)
                            })
                        });
                    if !advertised {
                        host.shutdown().await;
                        bail!(
                            "{runtime_name} ACP did not advertise required authentication method {method_id}"
                        );
                    }
                    if let Err(error) = host
                        .rpc_with_timeout(
                            "authenticate",
                            json!({"methodId": method_id, "_meta": {"headless": true}}),
                            Duration::from_secs(15),
                        )
                        .await
                    {
                        host.shutdown().await;
                        return Err(
                            error.context(format!("{runtime_name} ACP authentication failed"))
                        );
                    }
                }
                if frozen_runtime.adapter_kind == AdapterKind::CopilotCli {
                    // Copilot eagerly loads --additional-mcp-config before it
                    // replies to initialize. Preserve the original minimal
                    // credential-file lifetime; native-config adapters retain
                    // their file because they may read it at Session creation.
                    host.ephemeral_config.lock().await.take();
                }
                Ok(host)
            }
            Ok(_) => {
                host.shutdown().await;
                bail!("Runtime did not negotiate ACP v1")
            }
            Err(error) => {
                tokio::time::sleep(Duration::from_millis(20)).await;
                let explicit_mcp_rejection = {
                    let diagnostic = host.startup_diagnostics.lock().await;
                    diagnostic_is_explicit_mcp_rejection(&diagnostic)
                };
                host.shutdown().await;
                if explicit_mcp_rejection {
                    bail!(
                        "mcp_config.explicit_rejection: ACP Runtime rejected its MCP configuration"
                    )
                }
                let diagnostic = host.startup_diagnostics.lock().await.clone();
                if diagnostic.is_empty() {
                    Err(error.context("ACP initialize failed"))
                } else {
                    Err(error.context(format!("ACP initialize failed ({diagnostic})")))
                }
            }
        }
    }

    fn spawn_stdout_reader<R: AsyncRead + Send + Unpin + 'static>(
        host: Arc<Self>,
        stdout: R,
        max_frame_bytes: usize,
    ) {
        tokio::spawn(async move {
            let mut lines = BoundedLineReader::new(stdout, max_frame_bytes);
            loop {
                match lines.next_line().await {
                    Ok(Some(line)) if !line.trim().is_empty() => {
                        let mut message = match serde_json::from_str::<Value>(&line) {
                            Ok(message) => message,
                            Err(error) => {
                                let reason =
                                    format!("ACP Host emitted invalid protocol JSON: {error}");
                                if host.has_loading_replay().await {
                                    host.reject_loading_replay(reason.clone()).await;
                                    eprintln!("{}", host.redact_text(&reason));
                                    continue;
                                }
                                host.send_host_diagnostic(reason);
                                continue;
                            }
                        };
                        if host.adapter_kind == AdapterKind::GooseCli {
                            crate::goose::project_tool(&mut message);
                            if message["method"] == "_goose/unstable/session/update"
                                && message["params"]["update"]["sessionUpdate"] == "usage_update"
                                && let Some(session) = message["params"]["sessionId"].as_str()
                            {
                                let mut results = host.session_results.write().await;
                                let result = results
                                    .entry(session.to_owned())
                                    .or_insert_with(|| json!({}));
                                result["_meta"]["rovaiGooseUsage"] = crate::goose::usage_snapshot(
                                    result.pointer("/_meta/rovaiGooseUsage"),
                                    &message["params"],
                                );
                            }
                            if message["method"] == "session/update"
                                && message["params"]["update"]["sessionUpdate"]
                                    == "config_option_update"
                                && message["params"]["update"]["configOptions"].is_array()
                                && let Some(session) = message["params"]["sessionId"].as_str()
                                && let Some(result) =
                                    host.session_results.write().await.get_mut(session)
                            {
                                result["configOptions"] =
                                    message["params"]["update"]["configOptions"].clone();
                            }
                        }
                        if host.adapter_kind == AdapterKind::DeepseekHarness
                            && let Some(root) = host.private_config_root.as_deref()
                            && let Err(error) = crate::dsh::enrich_message(root, &mut message)
                        {
                            host.send_host_diagnostic(format!(
                                "DSH structured observation failed: {error}"
                            ));
                            host.protocol_violated.store(true, Ordering::Release);
                            break;
                        }
                        // Serialize routing + queue insertion with cancellation's
                        // unbind + ingress barrier so a terminal file event cannot
                        // be stranded behind the barrier that freezes its Run card.
                        let _ingress_fence = host.ingress_fence.lock().await;
                        if message.get("method").is_none()
                            && let Some(id) = message.get("id").and_then(Value::as_u64)
                        {
                            let pending = host.pending.lock().await.remove(&id);
                            if let Some(pending) = pending {
                                host.complete_pending(id, pending, message).await;
                                if host.adapter_kind == AdapterKind::OpencodeCli {
                                    host.opencode_steering_changed.notify_waiters();
                                }
                            }
                            continue;
                        }
                        if host.is_opencode_v2() && message.get("id").is_none() {
                            if message["method"] == "opencode/session/child_update" {
                                let Some(projected) =
                                    host.project_opencode_child_update(&message).await
                                else {
                                    continue;
                                };
                                message = projected;
                            } else if crate::opencode_compat::is_background_shell_receipt(&message)
                                && let Some(session_id) = message["params"]["sessionId"].as_str()
                                && host.knows_session(session_id).await
                            {
                                // This is Host lifetime state, independent of public Run routing.
                                host.opencode_has_background_shell
                                    .store(true, Ordering::Release);
                            }
                        }
                        let method = message.get("method").and_then(Value::as_str);
                        if host.adapter_kind == AdapterKind::KiroCli
                            && method == Some("_kiro.dev/session/update")
                            && matches!(
                                message
                                    .pointer("/params/update/sessionUpdate")
                                    .and_then(Value::as_str),
                                Some(
                                    "AgentExecutionUserMessageQueued"
                                        | "AgentExecutionSteeringInjected"
                                )
                            )
                        {
                            continue;
                        }
                        if host.adapter_kind == AdapterKind::QwenCode
                            && method == Some("craft/drainMidTurnQueue")
                            && message.get("id").is_some()
                        {
                            host.drain_qwen_steering(&message).await;
                            continue;
                        }
                        if host.client_terminal_mode.is_available()
                            && method.is_some_and(is_acp_client_terminal_method)
                            && message.get("id").is_some()
                        {
                            let request_host = host.clone();
                            tokio::spawn(async move {
                                request_host.handle_client_terminal_request(message).await;
                            });
                            continue;
                        }
                        if host.adapter_kind == AdapterKind::CursorAgent
                            && method.is_some_and(is_cursor_private_notification)
                        {
                            // Cursor's non-standard progress notifications do
                            // not carry ACP Session semantics that Rovai can
                            // safely publish or use as execution evidence.
                            continue;
                        }
                        if host.adapter_kind == AdapterKind::CursorAgent
                            && method.is_some_and(|method| {
                                method.starts_with("cursor/") && !is_cursor_blocking_request(method)
                            })
                            && let Some(id) = message.get("id").cloned()
                        {
                            let _ = host
                                .send(json!({
                                    "jsonrpc": "2.0",
                                    "id": id,
                                    "error": {
                                        "code": -32601,
                                        "message": "Unsupported Cursor ACP extension request"
                                    }
                                }))
                                .await;
                            continue;
                        }
                        if host.adapter_kind == AdapterKind::ZcodeApp
                            && method == Some("_zcode/inputAccepted")
                            && let Some(session_id) =
                                message.pointer("/params/sessionId").and_then(Value::as_str)
                            && let Some(route) = host
                                .zcode_detached_prompts
                                .write()
                                .await
                                .get_mut(session_id)
                            && let AcpSessionPhase::PromptActive(prompt) = &mut route.phase
                        {
                            prompt.zcode_input_id = message
                                .pointer("/params/inputId")
                                .and_then(Value::as_str)
                                .map(str::to_string);
                            continue;
                        }
                        if host.adapter_kind == AdapterKind::ZcodeApp
                            && method == Some("_zcode/backgroundIdle")
                        {
                            if let Some(session_id) =
                                message.pointer("/params/sessionId").and_then(Value::as_str)
                            {
                                host.zcode_background
                                    .lock()
                                    .expect("ZCode background mutex poisoned")
                                    .retain(|(session, _), route| {
                                        session != session_id || !route.finished
                                    });
                            }
                            continue;
                        }
                        if host.adapter_kind == AdapterKind::ZcodeApp
                            && method == Some("_zcode/backgroundNotificationStop")
                        {
                            host.send_host_diagnostic(format!("ZCode requested exact stop of a native background notification Turn without a Rovai Input; original task result preserved: {}", message["params"]));
                            continue;
                        }
                        if host.adapter_kind == AdapterKind::ZcodeApp
                            && method == Some("_zcode/background")
                        {
                            if let Err(error) = host.route_zcode_background(message).await {
                                host.protocol_violated.store(true, Ordering::Release);
                                host.send_host_diagnostic(format!(
                                    "ZCode background ownership rejected: {error:#}"
                                ));
                            }
                            continue;
                        }
                        let declared_session_id = message
                            .pointer("/params/sessionId")
                            .and_then(Value::as_str)
                            .map(str::to_string);
                        let (session_id, route) = match declared_session_id.as_deref() {
                            Some(session_id) => (
                                declared_session_id.clone(),
                                host.route_session_message(session_id, &message).await,
                            ),
                            None if host.adapter_kind == AdapterKind::CursorAgent
                                && method.is_some_and(is_cursor_blocking_request) =>
                            {
                                host.route_unique_active_prompt_message(&message)
                                    .await
                                    .map_or((None, AcpSessionMessageRoute::Missing), |value| {
                                        (Some(value.0), value.1)
                                    })
                            }
                            None => (None, AcpSessionMessageRoute::Missing),
                        };
                        match route {
                            AcpSessionMessageRoute::Forward {
                                owner,
                                active_prompt,
                                sequence,
                            } => {
                                let session_id = session_id
                                    .as_deref()
                                    .expect("forwarded ACP route has Session ID");
                                if matches!(
                                    host.adapter_kind,
                                    AdapterKind::ClineCli
                                        | AdapterKind::CommandCodeCli
                                        | AdapterKind::MinimaxCodeCli
                                        | AdapterKind::GooseCli
                                ) {
                                    match host
                                        .enrich_paired_tool_message(
                                            session_id,
                                            &active_prompt.prompt_id,
                                            &mut message,
                                        )
                                        .await
                                    {
                                        Ok(false) => continue,
                                        Ok(true) => {}
                                        Err(error) => {
                                            host.send_host_diagnostic(format!(
                                                "ACP tool observation failed: {error:#}"
                                            ));
                                            host.protocol_violated.store(true, Ordering::Release);
                                            break;
                                        }
                                    }
                                }
                                host.forward_compaction_observation(
                                    session_id,
                                    &message,
                                    AcpCompactionSignalSurface::ActivePrompt,
                                    Some(owner.clone()),
                                )
                                .await;
                                let _ = host.incoming.send(owner.message(
                                    host.adapter_kind,
                                    &host.host_instance_id,
                                    session_id,
                                    &active_prompt,
                                    sequence,
                                    message,
                                ));
                            }
                            AcpSessionMessageRoute::SessionMetadata => {
                                let session_id = session_id
                                    .as_deref()
                                    .expect("Session metadata route has Session ID");
                                let display_owner = host.compaction_display_owner(session_id).await;
                                host.forward_compaction_observation(
                                    session_id,
                                    &message,
                                    AcpCompactionSignalSurface::SessionMetadata,
                                    display_owner,
                                )
                                .await;
                            }
                            AcpSessionMessageRoute::LateSessionContext { owner } => {
                                let session_id = session_id
                                    .as_deref()
                                    .expect("late ACP Context route has Session ID");
                                let _ = host.incoming.send(owner.late_session_context(
                                    host.adapter_kind,
                                    session_id,
                                    message,
                                ));
                            }
                            AcpSessionMessageRoute::AntigravityIdleOutput(handled) => {
                                if let Err(error) = handled {
                                    host.send_host_diagnostic(format!(
                                        "Antigravity idle cancellation transport failed: {error}"
                                    ));
                                    break;
                                }
                            }
                            AcpSessionMessageRoute::ReplayQuarantined => {
                                if message.get("id").is_some() {
                                    let id = message.get("id").cloned().unwrap_or(Value::Null);
                                    let _ = host
                                        .send(json!({
                                            "jsonrpc": "2.0",
                                            "id": id,
                                            "error": {
                                                "code": -32602,
                                                "message": "Rovai-ai quarantined an ACP History Restore request"
                                            }
                                        }))
                                        .await;
                                }
                            }
                            AcpSessionMessageRoute::Quarantined(reason) => {
                                host.send_host_diagnostic(format!(
                                    "ACP Session message was quarantined: {reason}"
                                ));
                                if message.get("id").is_some() {
                                    let id = message.get("id").cloned().unwrap_or(Value::Null);
                                    let _ = host
                                        .send(json!({
                                            "jsonrpc": "2.0",
                                            "id": id,
                                            "error": {
                                                "code": -32602,
                                                "message": "Rovai-ai has no active prompt for this ACP Session"
                                            }
                                        }))
                                    .await;
                                }
                            }
                            AcpSessionMessageRoute::ReplayRejected(reason) => {
                                eprintln!(
                                    "ACP Session replay was rejected: {}",
                                    host.redact_text(&reason)
                                );
                                host.reject_loading_replay(reason).await;
                            }
                            AcpSessionMessageRoute::Missing
                                if session_id.is_some() && host.has_loading_replay().await =>
                            {
                                let reason =
                                    "ACP History Restore emitted an event for another Session"
                                        .to_string();
                                eprintln!("{}", host.redact_text(&reason));
                                host.reject_loading_replay(reason).await;
                            }
                            AcpSessionMessageRoute::Missing if message.get("id").is_some() => {
                                let id = message.get("id").cloned().unwrap_or(Value::Null);
                                let _ = host
                                    .send(json!({
                                        "jsonrpc": "2.0",
                                        "id": id,
                                        "error": {
                                            "code": -32602,
                                            "message": "Rovai-ai has no active logical Conversation binding for this ACP Session"
                                        }
                                    }))
                                    .await;
                            }
                            AcpSessionMessageRoute::Missing => {}
                        }
                    }
                    Ok(Some(_)) => {}
                    Ok(None) => break,
                    Err(error) => {
                        let reason = format!("Rovai local ACP protocol read failed: {error}");
                        host.send_host_diagnostic(reason.clone());
                        if host.has_loading_replay().await {
                            host.reject_loading_replay(reason).await;
                        }
                        break;
                    }
                }
            }
            host.stdout_finished.notify_one();
            host.handle_exit().await;
        });
    }

    fn spawn_exit_watcher(host: &Arc<Self>) {
        let host = Arc::downgrade(host);
        tokio::spawn(async move {
            let mut interval = tokio::time::interval(Duration::from_millis(250));
            interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
            loop {
                interval.tick().await;
                let Some(host) = host.upgrade() else {
                    return;
                };
                if !host.is_alive() {
                    return;
                }
                let exited = {
                    let mut child = host.child.lock().await;
                    // Record descendants while their ancestry is available, including
                    // SDK subprocesses that may vanish with the native leader.
                    host.capture_native_descendants(&mut child)
                        .and_then(|()| child.try_wait())
                };
                match exited {
                    Ok(None) => continue,
                    Ok(Some(_)) => {}
                    Err(_) => {
                        host.send_host_diagnostic("ACP Host exit observation failed".to_string())
                    }
                }
                // Stop descendants that can retain protocol pipe handles, then
                // let the reader consume any buffered authoritative terminal.
                let _ = host.child.lock().await.force_terminate_tree();
                let _ = timeout(Duration::from_secs(1), host.stdout_finished.notified()).await;
                host.handle_exit().await;
                return;
            }
        });
    }

    async fn handle_exit(&self) {
        for (_, input) in self.qwen_steering.lock().await.drain() {
            let _ = input
                .receipt
                .send(Err(rovai_core::steer::ActiveInputNotAccepted.into()));
        }
        if self.exit_handled.swap(true, Ordering::AcqRel) {
            return;
        }
        // Reap the owned tree before reporting isolation. Waiting for stdout
        // EOF alone allows orphan tools to write after their leader has died.
        self.shutdown_and_reap().await;
        for (_, pending) in self.pending.lock().await.drain() {
            if let PendingRpc::Response { sender, .. } = pending {
                let _ = sender.send(Err(anyhow::anyhow!("ACP Host exited")));
            }
        }
        self.opencode_steering_changed.notify_waiters();
        for owner in self.owners().await {
            let _ = self
                .incoming
                .send(owner.exited(self.adapter_kind, &self.host_instance_id));
        }
    }

    async fn enrich_paired_tool_message(
        &self,
        session_id: &str,
        prompt_id: &str,
        message: &mut Value,
    ) -> Result<bool> {
        let mut tools = self.paired_tools.lock().await;
        enrich_paired_tool_message(
            self.adapter_kind,
            &mut tools,
            session_id,
            prompt_id,
            message,
        )
    }

    async fn complete_pending(&self, id: u64, pending: PendingRpc, message: Value) {
        if matches!(
            self.adapter_kind,
            AdapterKind::HermesCli | AdapterKind::KiloCli | AdapterKind::AntigravityApp
        ) {
            let target = match &pending {
                PendingRpc::Prompt {
                    owner,
                    session_id,
                    prompt_id,
                } => Some((owner.clone(), session_id.clone(), prompt_id.clone(), false)),
                PendingRpc::Response {
                    steer_target: Some(target),
                    ..
                } => Some((
                    target.owner.clone(),
                    target.session_id.clone(),
                    target.prompt_id.clone(),
                    true,
                )),
                _ => None,
            };
            if let Some((owner, session_id, prompt_id, supplement)) = target {
                let terminal = {
                    let mut routes = self.routes.write().await;
                    let progress = routes.get_mut(&session_id).and_then(|route| {
                        if route.owner != owner {
                            return None;
                        }
                        // A trailing Session update can replace PromptCompleted before the
                        // cancellation owner polls it. Keep the original prompt's receipt.
                        if self.adapter_kind == AdapterKind::AntigravityApp
                            && route.client_terminal_create_cancelled
                            && !supplement
                            && message["result"]["stopReason"] == "cancelled"
                        {
                            route.antigravity_cancelled_at = Some(tokio::time::Instant::now());
                        }
                        match &mut route.phase {
                            AcpSessionPhase::PromptActive(prompt)
                                if prompt.prompt_id == prompt_id =>
                            {
                                Some(&mut prompt.prompt_progress)
                            }
                            _ => None,
                        }
                    });
                    progress.and_then(|progress| {
                        progress.record_terminal(self.adapter_kind, id, &message, supplement)
                    })
                };
                // Settle the correlated input before publishing the aggregate
                // terminal. No model text or slash notice is used as a receipt.
                if supplement {
                    self.complete_single_pending(id, pending, message).await;
                }
                if let Some((id, message)) = terminal {
                    if self.adapter_kind == AdapterKind::KiloCli
                        && matches!(
                            message["result"]["stopReason"].as_str(),
                            Some("end_turn" | "cancelled")
                        )
                    {
                        // Normal aggregate completion permits the shared
                        // detach and Fleet quiescence checks to reuse this Host.
                        self.retire_after_steer.store(false, Ordering::Release);
                    }
                    self.complete_single_pending(
                        id,
                        PendingRpc::Prompt {
                            owner,
                            session_id,
                            prompt_id,
                        },
                        message,
                    )
                    .await;
                }
                return;
            }
        }
        self.complete_single_pending(id, pending, message).await;
    }

    async fn complete_single_pending(&self, id: u64, pending: PendingRpc, message: Value) {
        let response_error = message.get("error").map(AcpRpcError::from_response);
        let response = if let Some(error) = response_error.as_ref() {
            Err(self.redact_text(&error.diagnostic()))
        } else {
            Ok(message.get("result").cloned().unwrap_or(Value::Null))
        };
        match pending {
            PendingRpc::Response {
                sender,
                steer_target,
                ..
            } => {
                if let Some(target) = steer_target {
                    // The stdout reader holds ingress_fence here. Record the
                    // receipt's owner before a following terminal can advance
                    // the route; waiter scheduling must not change its meaning.
                    let active = self.routes.read().await.get(&target.session_id).is_some_and(|route|
                        route.owner == target.owner && !route.client_terminal_create_cancelled
                        && matches!(&route.phase, AcpSessionPhase::PromptActive(p) if p.prompt_id == target.prompt_id));
                    let explicit_rejection = (self.adapter_kind == AdapterKind::CodebuddyCli
                        && message["result"]["steered"] == false)
                        || (self.adapter_kind == AdapterKind::OpencodeCli
                            && opencode_steer_rejected(&message["result"]));
                    if !active && response_error.is_none() && !explicit_rejection {
                        let _ = sender.send(Err(anyhow::anyhow!(
                            "ACP input response arrived after the target execution ended"
                        )));
                        return;
                    }
                }
                // Keep the machine-readable rejection through the correlated RPC.
                // Diagnostic fields still cross the same credential redaction boundary.
                let response = match response_error {
                    Some(mut error) => {
                        // Redaction is for presentation, not classification: a
                        // credential can also occur inside a native ID or path.
                        error.message = self.redact_text(&error.message);
                        error.provider_detail = error
                            .provider_detail
                            .map(|detail| self.redact_text(&detail));
                        Err(anyhow::Error::new(error))
                    }
                    None => Ok(message.get("result").cloned().unwrap_or(Value::Null)),
                };
                let _ = sender.send(response);
            }
            PendingRpc::Prompt {
                owner,
                session_id,
                prompt_id,
            } => {
                let hermes_failed = self.adapter_kind == AdapterKind::HermesCli
                    && message
                        .pointer("/error/data/details")
                        .and_then(Value::as_str)
                        == Some("admitted_turn_failed");
                let hermes_uncertain = self.adapter_kind == AdapterKind::HermesCli
                    && crate::hermes::input_acceptance_uncertain(&message);
                // An undrained Qwen callback item has never crossed stdin.
                let mut queued = self.qwen_steering.lock().await;
                let ids: Vec<_> = queued
                    .iter()
                    .filter(|(_, input)| {
                        input.owner == owner
                            && input.session_id == session_id
                            && input.prompt_id == prompt_id
                    })
                    .map(|(id, _)| id.clone())
                    .collect();
                for id in ids {
                    if let Some(input) = queued.remove(&id) {
                        let _ = input
                            .receipt
                            .send(Err(rovai_core::steer::ActiveInputNotAccepted.into()));
                    }
                }
                drop(queued);
                let native_response_succeeded = response.is_ok() && !hermes_uncertain;
                let cline_observations = if self.adapter_kind == AdapterKind::ClineCli {
                    match self
                        .capture_cline_observations(&session_id, &prompt_id, response.as_ref().ok())
                        .await
                    {
                        Ok(observations) => observations,
                        Err(_) => {
                            // Optional numeric evidence cannot replace the native ACP
                            // terminal result. Reject incomplete observations only.
                            eprintln!(
                                "Cline numeric observations unavailable for completed prompt"
                            );
                            Vec::new()
                        }
                    }
                } else {
                    Vec::new()
                };
                if matches!(
                    self.adapter_kind,
                    AdapterKind::ClineCli
                        | AdapterKind::CommandCodeCli
                        | AdapterKind::MinimaxCodeCli
                ) {
                    self.paired_tools
                        .lock()
                        .await
                        .retain(|(session, prompt, _), _| {
                            session != &session_id || prompt != &prompt_id
                        });
                }
                if self.adapter_kind == AdapterKind::ZcodeApp {
                    self.zcode_detached_prompts
                        .write()
                        .await
                        .remove(&session_id);
                }
                let active_prompt = {
                    let mut routes = self.routes.write().await;
                    let Some(route) = routes.get_mut(&session_id) else {
                        return;
                    };
                    let AcpSessionPhase::PromptActive(active_prompt) = &mut route.phase else {
                        return;
                    };
                    if route.owner != owner || active_prompt.prompt_id != prompt_id {
                        return;
                    }
                    let should_emit_input_disposition = !active_prompt.acceptance_emitted;
                    active_prompt.acceptance_emitted = true;
                    let mut active_prompt = active_prompt.clone();
                    // Preserve the native terminal in the existing progress record.
                    active_prompt.prompt_progress.original_terminal = Some((id, message.clone()));
                    route.phase = AcpSessionPhase::PromptCompleted(active_prompt.clone());
                    route.sequence = route.sequence.saturating_add(
                        if self.adapter_kind == AdapterKind::ClineCli
                            && !cline_observations.is_empty()
                        {
                            2
                        } else {
                            1
                        },
                    );
                    Some((active_prompt, should_emit_input_disposition, route.sequence))
                };
                if let Some((active_prompt, should_emit_input_disposition, sequence)) =
                    active_prompt
                {
                    match (&response, response_error.as_ref()) {
                        (Ok(_), _)
                            if should_emit_input_disposition
                                && (native_response_succeeded
                                    || active_prompt.prompt_activity_observed) =>
                        {
                            let _ = self.incoming.send(owner.input_accepted(
                                self.adapter_kind,
                                &self.host_instance_id,
                                &session_id,
                                &active_prompt,
                            ));
                        }
                        (Err(_), Some(_))
                            if should_emit_input_disposition
                                && (active_prompt.prompt_activity_observed || hermes_failed) =>
                        {
                            // A matching terminal response alone may be a pre-execution
                            // rejection. Prompt-scoped activity observed before that matching
                            // response proves the current input was processed; terminal failure
                            // is recorded separately and must never make the input retryable.
                            let _ = self.incoming.send(owner.input_accepted(
                                self.adapter_kind,
                                &self.host_instance_id,
                                &session_id,
                                &active_prompt,
                            ));
                        }
                        (Err(error), Some(response_error))
                            if should_emit_input_disposition && !hermes_uncertain =>
                        {
                            let _ = self.incoming.send(owner.input_not_accepted(
                                self.adapter_kind,
                                &self.host_instance_id,
                                &active_prompt,
                                response_error.code,
                                error.clone(),
                            ));
                        }
                        _ => {}
                    }
                    let input_disposition = if native_response_succeeded
                        || active_prompt.prompt_activity_observed
                        || hermes_failed
                    {
                        "accepted"
                    } else if hermes_uncertain {
                        "unknown"
                    } else {
                        "not_accepted"
                    };
                    if self.adapter_kind == AdapterKind::ClineCli && !cline_observations.is_empty()
                    {
                        for record in &cline_observations {
                            self.forward_cline_compaction(&session_id, &prompt_id, &owner, record)
                                .await;
                        }
                        let _ = self.incoming.send(owner.message(
                            self.adapter_kind, &self.host_instance_id,
                            &session_id, &active_prompt, sequence.saturating_sub(1),
                            json!({"jsonrpc":"2.0","method":"session/update","params":{
                                "sessionId":session_id,
                                "update":{"sessionUpdate":"usage_update","_meta":{"clineObservations":cline_observations}}
                            }}),
                        ));
                    }
                    let mut params = match (response, response_error) {
                        (Ok(result), _) => json!({
                            "sessionId": session_id,
                            "promptId": prompt_id,
                            "deliveryId": active_prompt.delivery_id,
                            "requestId": id,
                            "inputDisposition": input_disposition,
                            "result": result
                        }),
                        (Err(error), response_error) => json!({
                            "sessionId": session_id,
                            "promptId": prompt_id,
                            "deliveryId": active_prompt.delivery_id,
                            "requestId": id,
                            "inputDisposition": input_disposition,
                            "nativeErrorCode": response_error.as_ref().and_then(|error| error.code),
                            "nativeErrorKind": response_error
                                .as_ref()
                                .and_then(|error| error.structured_code.as_deref()),
                            "error": error
                        }),
                    };
                    if self.adapter_kind == AdapterKind::AntigravityApp
                        && params.get("error").is_some()
                        && let Some(usage) = message.pointer("/result/usage")
                    {
                        params["result"] = json!({"usage": usage});
                    }
                    let _ = self.incoming.send(owner.message(
                        self.adapter_kind,
                        &self.host_instance_id,
                        &session_id,
                        &active_prompt,
                        sequence,
                        json!({
                            "jsonrpc": "2.0",
                            "method": "rovai/acp_prompt_completed",
                            "params": params
                        }),
                    ));
                }
            }
        }
    }

    async fn capture_cline_observations(
        &self,
        session_id: &str,
        prompt_id: &str,
        response: Option<&Value>,
    ) -> Result<Vec<Value>> {
        let mut sequences = self.cline_observed_sequences.lock().await;
        let last = sequences
            .remove(&(session_id.to_owned(), prompt_id.to_owned()))
            .unwrap_or(0);
        let root = self
            .private_config_root
            .as_deref()
            .context("Cline private Host directory missing")?;
        let records = crate::cline::drain_observations(root, session_id, prompt_id);
        let unbound = crate::cline::unbind_prompt(root, session_id);
        let records = records?;
        unbound?;
        // ACP is the completion authority. Older native entries do not load
        // Plugin hooks: absent numeric evidence remains unknown, never invented.
        if !records.is_empty() && response.is_some_and(|value| value["stopReason"] == "end_turn") {
            ensure!(
                records
                    .first()
                    .is_some_and(|value| value["kind"] == "run_started"),
                "cline_observer_missing_run_start"
            );
            ensure!(
                records.last().is_some_and(
                    |value| value["kind"] == "run_finished" && value["status"] == "completed"
                ),
                "cline_observer_missing_terminal"
            );
        }
        Ok(records
            .into_iter()
            .filter(|value| {
                value["kind"] == "compaction" || value["seq"].as_u64().is_some_and(|seq| seq > last)
            })
            .collect())
    }

    async fn poll_cline_usage(
        &self,
        session_id: &str,
        owner: &AcpRuntimeOwner,
    ) -> Vec<NativeUsageObservation> {
        // Serialize the private file read against terminal capture. The route
        // is rechecked while this guard excludes lease completion/rebinding.
        let mut sequences = self.cline_observed_sequences.lock().await;
        let prompt_id = {
            let routes = self.routes.read().await;
            let Some(route) = routes.get(session_id) else {
                return Vec::new();
            };
            if &route.owner != owner {
                return Vec::new();
            }
            let AcpSessionPhase::PromptActive(prompt) = &route.phase else {
                return Vec::new();
            };
            prompt.prompt_id.clone()
        };
        let Some(root) = self.private_config_root.clone() else {
            return Vec::new();
        };
        let session = session_id.to_owned();
        let prompt = prompt_id.clone();
        let records = tokio::task::spawn_blocking(move || {
            crate::cline::read_observations(&root, &session, &prompt, false)
        })
        .await;
        let Ok(Ok(records)) = records else {
            return Vec::new();
        };
        if !records
            .first()
            .is_some_and(|record| record["kind"] == "run_started")
        {
            return Vec::new();
        }
        let last = sequences
            .entry((session_id.to_owned(), prompt_id.clone()))
            .or_default();
        let mut observations = Vec::new();
        for record in records {
            let seq = record["seq"].as_u64().unwrap_or(0);
            if seq <= *last {
                continue;
            }
            *last = seq;
            self.forward_cline_compaction(session_id, &prompt_id, owner, &record)
                .await;
            for usage in crate::cline::parse_observations(&record) {
                observations.push(NativeUsageObservation {
                    source_identity: format!(
                        "cline:{}:{}",
                        self.host_instance_id, usage.identity_suffix
                    ),
                    usage,
                });
            }
        }
        observations
    }

    async fn forward_cline_compaction(
        &self,
        session_id: &str,
        prompt_id: &str,
        owner: &AcpRuntimeOwner,
        record: &Value,
    ) {
        let Some(event) = crate::cline::compaction_display(record) else {
            return;
        };
        // Display has its own exact prompt fence. Disabling Bootstrap
        // redelivery must not hide an observed native compaction.
        let _ = self.incoming.send(AcpIncoming::CompactionDisplay {
            adapter_kind: self.adapter_kind,
            host_instance_id: self.host_instance_id.clone(),
            agent_run_id: owner.agent_run_id.clone(),
            execution_epoch: owner.execution_epoch,
            native_session_id: session_id.to_owned(),
            native_prompt_id: prompt_id.to_owned(),
            event: Box::new(event.clone()),
        });
        if event.phase == RuntimeCompactionDisplayPhase::Completed {
            self.forward_compaction_observation(
                session_id,
                &json!({"method":"_rovai/cline_plugin_compaction","params":{
                    "sessionId":session_id,"compactionId":event.compaction_id,"status":"completed"
                }}),
                AcpCompactionSignalSurface::ActivePrompt,
                None,
            )
            .await;
        }
    }

    fn spawn_stderr_reader(host: Arc<Self>, stderr: ManagedChildStderr) {
        tokio::spawn(async move {
            if matches!(
                host.adapter_kind,
                AdapterKind::ZcodeApp
                    | AdapterKind::ClineCli
                    | AdapterKind::CommandCodeCli
                    | AdapterKind::MinimaxCodeCli
            ) {
                // Native diagnostics are not a public protocol and may echo
                // runtimeModel credentials. Drain without retaining their body.
                let _ = tokio::io::copy(&mut BufReader::new(stderr), &mut tokio::io::sink()).await;
                return;
            }
            let mut lines = BufReader::new(stderr).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                let line = host
                    .credential_redactor
                    .as_ref()
                    .map_or_else(|| line.clone(), |redactor| redactor.text(&line));
                if !line.trim().is_empty() {
                    {
                        let mut diagnostic = host.startup_diagnostics.lock().await;
                        if diagnostic.len() < 8 * 1024 {
                            let remaining = 8 * 1024 - diagnostic.len();
                            diagnostic.push_str(&line.chars().take(remaining).collect::<String>());
                            diagnostic.push('\n');
                        }
                    }
                    host.send_host_diagnostic(line);
                }
            }
        });
    }

    async fn handle_client_terminal_request(&self, request: Value) {
        let request_id = request.get("id").cloned().unwrap_or(Value::Null);
        let method = request
            .get("method")
            .and_then(Value::as_str)
            .unwrap_or("unknown");
        let params = request.get("params").cloned().unwrap_or(Value::Null);
        let result = self.dispatch_client_terminal_request(method, &params).await;
        let response = match result {
            Ok(result) => json!({
                "jsonrpc": "2.0",
                "id": request_id,
                "result": result,
            }),
            Err(error) => json!({
                "jsonrpc": "2.0",
                "id": request_id,
                "error": {
                    "code": -32000,
                    "message": format!("Rovai-ai ACP Client Terminal rejected the request: {error:#}"),
                }
            }),
        };
        if let Err(error) = self.send(response).await {
            eprintln!("failed to send ACP Client Terminal response for {method}: {error:#}");
        }
    }

    async fn dispatch_client_terminal_request(
        &self,
        method: &str,
        params: &Value,
    ) -> Result<Value> {
        let bridge = self
            .client_terminal_bridge
            .as_ref()
            .context("ACP Client Terminal is disabled for this Runtime")?;
        let session_id = params
            .get("sessionId")
            .and_then(Value::as_str)
            .context("ACP Client Terminal request has no sessionId")?;
        match method {
            "terminal/create" => {
                let routes = self.routes.read().await;
                let route = routes
                    .get(session_id)
                    .context("ACP Client Terminal Session is not bound to an AgentRun")?;
                if route.client_terminal_create_cancelled {
                    bail!("ACP Client Terminal Session is cancelling");
                }
                if !matches!(route.phase, AcpSessionPhase::PromptActive(_)) {
                    bail!("terminal/create is outside the current AgentRun Prompt");
                }
                // Keep the route read fence through process insertion. Cancel
                // and detach take the write fence before draining the Bridge,
                // so a create cannot land after its Run cleanup completed.
                bridge.create(session_id, &route.owner, params).await
            }
            "terminal/output" => {
                let owner = self.client_terminal_owner(session_id).await?;
                bridge
                    .output(session_id, &owner, terminal_id(params)?)
                    .await
            }
            "terminal/wait_for_exit" => {
                let owner = self.client_terminal_owner(session_id).await?;
                bridge
                    .wait_for_exit(session_id, &owner, terminal_id(params)?)
                    .await
            }
            "terminal/kill" => {
                let owner = self.client_terminal_owner(session_id).await?;
                bridge.kill(session_id, &owner, terminal_id(params)?).await
            }
            "terminal/release" => {
                let owner = self.client_terminal_owner(session_id).await?;
                bridge
                    .release(session_id, &owner, terminal_id(params)?)
                    .await
            }
            _ => bail!("unknown ACP Client Terminal method: {method}"),
        }
    }

    async fn client_terminal_owner(&self, session_id: &str) -> Result<AcpRuntimeOwner> {
        let routes = self.routes.read().await;
        let route = routes
            .get(session_id)
            .context("ACP Client Terminal Session is not bound to an AgentRun")?;
        if matches!(route.phase, AcpSessionPhase::ProtocolViolated { .. }) {
            bail!("ACP Client Terminal Session is protocol-violated");
        }
        Ok(route.owner.clone())
    }

    async fn fence_client_terminal_create(&self, session_id: &str, owner: &AcpRuntimeOwner) {
        let mut routes = self.routes.write().await;
        if let Some(route) = routes.get_mut(session_id)
            && &route.owner == owner
        {
            route.client_terminal_create_cancelled = true;
        }
        self.opencode_steering_changed.notify_waiters();
    }

    async fn release_client_terminals_for_session(
        &self,
        session_id: &str,
        owner: &AcpRuntimeOwner,
    ) {
        if let Some(bridge) = &self.client_terminal_bridge {
            bridge.release_session(session_id, owner).await;
        }
    }

    async fn release_all_client_terminals(&self) {
        if let Some(bridge) = &self.client_terminal_bridge {
            bridge.release_all().await;
        }
    }

    async fn bind_session(
        &self,
        session_id: &str,
        owner: &AcpRuntimeOwner,
        phase: AcpSessionPhase,
    ) -> Result<()> {
        let mut routes = self.routes.write().await;
        if let Some(existing) = routes.get(session_id)
            && &existing.owner != owner
        {
            bail!("ACP Native Session is already bound to another logical runtime");
        }
        self.late_context_owners.write().await.remove(session_id);
        routes.insert(
            session_id.to_string(),
            AcpSessionRoute {
                owner: owner.clone(),
                phase,
                sequence: 0,
                client_terminal_create_cancelled: false,
                antigravity_idle_cancel_sent: false,
                antigravity_cancelled_at: None,
            },
        );
        Ok(())
    }

    async fn settle_loading_replay(
        &self,
        session_id: &str,
        owner: &AcpRuntimeOwner,
        wait_for_history: bool,
    ) -> Result<()> {
        let response_received_at = Instant::now();
        loop {
            let wait_for = {
                let mut routes = self.routes.write().await;
                let route = routes
                    .get_mut(session_id)
                    .context("ACP Session has no loading route")?;
                if &route.owner != owner {
                    bail!("ACP Session loading route failed Host/Run fencing");
                }
                if let AcpSessionPhase::ProtocolViolated { reason } = &route.phase {
                    bail!("{reason}");
                }
                let AcpSessionPhase::LoadingReplay {
                    started_at,
                    last_event_at,
                    ..
                } = &route.phase
                else {
                    bail!("ACP Session loading route failed Host/Run fencing");
                };
                // A successful resume does not replay history. Both restore methods
                // still pass the same exact owner/phase transition above.
                let required_wait = if wait_for_history {
                    let grace_remaining = ACP_HISTORY_RESTORE_POST_RESPONSE_GRACE
                        .saturating_sub(response_received_at.elapsed());
                    let quiet_remaining = last_event_at.map_or(Duration::ZERO, |last_event_at| {
                        ACP_HISTORY_RESTORE_QUIET_PERIOD.saturating_sub(last_event_at.elapsed())
                    });
                    grace_remaining.max(quiet_remaining)
                } else {
                    Duration::ZERO
                };
                if required_wait.is_zero() {
                    route.phase = AcpSessionPhase::Ready;
                    return Ok(());
                }
                let timeout_remaining =
                    ACP_HISTORY_RESTORE_TIMEOUT.saturating_sub(started_at.elapsed());
                if timeout_remaining.is_zero() {
                    let reason =
                        "ACP History Restore did not settle before its deadline".to_string();
                    route.phase = AcpSessionPhase::ProtocolViolated {
                        reason: reason.clone(),
                    };
                    self.protocol_violated.store(true, Ordering::Release);
                    bail!(reason);
                }
                required_wait.min(timeout_remaining)
            };
            tokio::time::sleep(wait_for).await;
        }
    }

    pub(crate) fn has_zcode_background_tasks(&self) -> bool {
        !self
            .zcode_background
            .lock()
            .expect("ZCode background mutex poisoned")
            .is_empty()
    }

    async fn route_zcode_background(&self, mut message: Value) -> Result<()> {
        let params = &message["params"];
        let session = params["sessionId"].as_str().context("missing Session")?;
        let background = &params["background"];
        let task = background["taskId"].as_str().context("missing task ID")?;
        let key = (session.to_string(), task.to_string());
        let mut identity = background.clone();
        identity
            .as_object_mut()
            .context("missing background identity")?
            .remove("status");
        identity["sessionId"] = json!(session);
        identity["hostInstanceId"] = json!(self.host_instance_id);
        let existing = self
            .zcode_background
            .lock()
            .expect("ZCode background mutex poisoned")
            .get(&key)
            .cloned();
        let registration = existing.is_none();
        let mut route = if let Some(existing) = existing {
            for field in [
                "taskId",
                "toolCallId",
                "inputId",
                "turnId",
                "sessionId",
                "hostInstanceId",
            ] {
                if existing.identity[field] != identity[field] {
                    bail!("background identity changed");
                }
            }
            existing
        } else {
            let active = self.routes.read().await.get(session).cloned();
            let active = match active {
                Some(active) => Some(active),
                None => self
                    .zcode_detached_prompts
                    .read()
                    .await
                    .get(session)
                    .cloned(),
            };
            let active = active.context("background started without Session owner")?;
            let AcpSessionPhase::PromptActive(prompt) = &active.phase else {
                bail!("background started outside an active prompt");
            };
            if prompt.zcode_input_id.as_deref() != background["inputId"].as_str() {
                bail!("background Input does not belong to current prompt");
            }
            identity["nativePromptId"] = json!(prompt.prompt_id);
            identity["deliveryId"] = json!(prompt.delivery_id);
            ZcodeBackgroundRoute {
                owner: active.owner.clone(),
                identity,
                tool_update: params["update"].clone(),
                finished: false,
            }
        };
        let status = background["status"].clone();
        message["params"]["background"] = route.identity.clone();
        message["params"]["background"]["status"] = status;
        let finished = matches!(
            message["params"]["background"]["status"].as_str(),
            Some("completed" | "failed" | "cancelled")
        );
        self.incoming
            .send(AcpIncoming::ZcodeBackground {
                agent_run_id: route.owner.agent_run_id.clone(),
                execution_epoch: route.owner.execution_epoch,
                registration,
                message,
                redactor: self.credential_redactor.clone(),
            })
            .context("ZCode background evidence receiver closed")?;
        let mut tasks = self
            .zcode_background
            .lock()
            .expect("ZCode background mutex poisoned");
        // Native task completion may immediately enqueue a model-only Turn.
        // Keep the owner pinned until the bridge confirms native foreground idle.
        route.finished = finished;
        tasks.insert(key, route);
        Ok(())
    }

    async fn route_session_message(
        &self,
        session_id: &str,
        message: &Value,
    ) -> AcpSessionMessageRoute {
        let mut routes = self.routes.write().await;
        let Some(route) = routes.get_mut(session_id) else {
            drop(routes);
            if is_late_session_context_gauge(message)
                && let Some((owner, detached_at)) = self
                    .late_context_owners
                    .read()
                    .await
                    .get(session_id)
                    .cloned()
                && detached_at.elapsed() < Duration::from_secs(60)
            {
                return AcpSessionMessageRoute::LateSessionContext { owner };
            }
            if ((self.adapter_kind == AdapterKind::KimiCodeCli
                && is_kimi_compaction_completed_frame(message))
                || (self.adapter_kind == AdapterKind::GrokBuild
                    && grok_compaction_completed_occurrence_id(message).is_some())
                || (self.adapter_kind == AdapterKind::ZcodeApp
                    && message["method"] == "_zcode/compaction")
                || (self.adapter_kind == AdapterKind::OpencodeCli
                    && crate::opencode_compat::completed_compaction(message).is_some()))
                && self
                    .compaction_observers
                    .read()
                    .await
                    .contains_key(session_id)
            {
                // Kimi and Grok compaction may finish outside the Prompt. A
                // normally completed AgentRun may already have detached its
                // owner while the compatibility-keyed Host remains warm, so
                // the Session observer is the surviving authoritative route.
                return AcpSessionMessageRoute::SessionMetadata;
            }
            return AcpSessionMessageRoute::Missing;
        };
        match &mut route.phase {
            AcpSessionPhase::PromptActive(active_prompt) => {
                if self.adapter_kind == AdapterKind::GooseCli
                    && message["method"] == "session/update"
                    && message["params"]["update"]["sessionUpdate"] == "session_info_update"
                    && let Some(id) = message
                        .pointer("/params/update/_meta/goose/activeRunId")
                        .and_then(Value::as_str)
                        .filter(|id| !id.is_empty())
                {
                    active_prompt.native_prompt_id = Some(id.to_owned());
                    // Goose publishes its admitted native Run before waiting
                    // for the first model response. This is its owner receipt,
                    // unlike catalog/usage updates or a local transport write.
                    if !active_prompt.acceptance_emitted {
                        active_prompt.acceptance_emitted = true;
                        active_prompt.prompt_activity_observed = true;
                        let _ = self.incoming.send(route.owner.input_accepted(
                            self.adapter_kind,
                            &self.host_instance_id,
                            session_id,
                            active_prompt,
                        ));
                    }
                }
                if self.adapter_kind == AdapterKind::CodebuddyCli
                    && active_prompt.native_prompt_id.is_none()
                    && crate::runtime::is_root_output(&message["params"])
                    && crate::runtime::is_root_output(&message["params"]["update"])
                    && matches!(
                        message
                            .pointer("/params/update/sessionUpdate")
                            .and_then(Value::as_str),
                        Some(
                            "agent_message_chunk"
                                | "agent_thought_chunk"
                                | "tool_call"
                                | "tool_call_update"
                        )
                    )
                {
                    active_prompt.native_prompt_id = message
                        .pointer("/params/update/_meta/codebuddy.ai~1conversationRequestId")
                        .or_else(|| {
                            message.pointer("/params/_meta/codebuddy.ai~1conversationRequestId")
                        })
                        .and_then(Value::as_str)
                        .filter(|id| !id.is_empty())
                        .map(str::to_owned);
                }
                if self.adapter_kind == AdapterKind::ZcodeApp
                    && message["method"] == "_zcode/inputAccepted"
                {
                    active_prompt.zcode_input_id = message
                        .pointer("/params/inputId")
                        .and_then(Value::as_str)
                        .map(str::to_string);
                    if !active_prompt.acceptance_emitted {
                        active_prompt.acceptance_emitted = true;
                        active_prompt.prompt_activity_observed = true;
                        let _ = self.incoming.send(route.owner.input_accepted(
                            self.adapter_kind,
                            &self.host_instance_id,
                            session_id,
                            active_prompt,
                        ));
                    }
                    return AcpSessionMessageRoute::SessionMetadata;
                }
                if self.adapter_kind == AdapterKind::KimiCodeCli
                    && consume_kimi_prompt_compaction_lifecycle_frame(
                        &mut active_prompt.kimi_compaction_lifecycle,
                        message,
                    )
                {
                    return AcpSessionMessageRoute::SessionMetadata;
                }
                if is_prompt_metadata_only(self.adapter_kind, message) {
                    return AcpSessionMessageRoute::SessionMetadata;
                }
                // Catalog updates and Copilot error notices can precede a
                // rejection. Forward them without treating the input as consumed.
                if !is_session_catalog_update(message)
                    && !is_copilot_session_error(self.adapter_kind, message)
                    && !(self.adapter_kind == AdapterKind::GooseCli
                        && crate::goose::is_metadata(message))
                {
                    active_prompt.prompt_activity_observed = true;
                }
                // These active-input adapters need the initial native input
                // acknowledged while work is running. Only prompt-scoped model
                // or tool activity counts; catalog/history/user echoes do not.
                if (matches!(
                    self.adapter_kind,
                    AdapterKind::CodebuddyCli
                        | AdapterKind::QwenCode
                        | AdapterKind::GrokBuild
                        | AdapterKind::KiroCli
                        | AdapterKind::TraeCnCli
                        | AdapterKind::MinimaxCodeCli
                        | AdapterKind::HermesCli
                        | AdapterKind::KiloCli
                        | AdapterKind::GooseCli
                ) || (matches!(
                    self.adapter_kind,
                    AdapterKind::OpencodeCli | AdapterKind::AntigravityApp
                ) && rovai_core::steer::protocol_unavailable(
                    self.adapter_kind.as_str(),
                    self.launch_runtime.reported_version.as_deref(),
                    &self.launch_runtime.protocol_version,
                )
                .is_none()))
                    && !active_prompt.acceptance_emitted
                    && (matches!(
                        message
                            .pointer("/params/update/sessionUpdate")
                            .and_then(Value::as_str),
                        Some(
                            "agent_message_chunk"
                                | "agent_thought_chunk"
                                | "tool_call"
                                | "tool_call_update"
                        )
                    ) || message["method"] == "session/request_permission")
                {
                    active_prompt.acceptance_emitted = true;
                    let _ = self.incoming.send(route.owner.input_accepted(
                        self.adapter_kind,
                        &self.host_instance_id,
                        session_id,
                        active_prompt,
                    ));
                }
                route.sequence = route.sequence.saturating_add(1);
                AcpSessionMessageRoute::Forward {
                    owner: route.owner.clone(),
                    active_prompt: active_prompt.clone(),
                    sequence: route.sequence,
                }
            }
            AcpSessionPhase::LoadingReplay {
                started_at,
                last_event_at,
            } => {
                if started_at.elapsed() > ACP_HISTORY_RESTORE_TIMEOUT {
                    let reason = "ACP History Restore exceeded its replay time limit".to_string();
                    route.phase = AcpSessionPhase::ProtocolViolated {
                        reason: reason.clone(),
                    };
                    self.protocol_violated.store(true, Ordering::Release);
                    return AcpSessionMessageRoute::ReplayRejected(reason);
                }
                *last_event_at = Some(Instant::now());
                AcpSessionMessageRoute::ReplayQuarantined
            }
            AcpSessionPhase::Ready => {
                if is_idle_session_metadata(self.adapter_kind, message) {
                    return AcpSessionMessageRoute::SessionMetadata;
                }
                if self.adapter_kind == AdapterKind::AntigravityApp
                    && crate::antigravity::is_idle_turn_output(message)
                {
                    // AGY can restart interrupted background work without a prompt.
                    // Flush its cancel under the route lock so a new prompt cannot overtake it.
                    let first = !route.antigravity_idle_cancel_sent;
                    route.antigravity_idle_cancel_sent = true;
                    return AcpSessionMessageRoute::AntigravityIdleOutput(
                        self.discard_antigravity_idle_output(session_id, first, message.get("id"))
                            .await,
                    );
                }
                let reason = format!(
                    "session-scoped message arrived without an active prompt (method={}, update={}, request={})",
                    message
                        .get("method")
                        .and_then(Value::as_str)
                        .unwrap_or("missing"),
                    message
                        .pointer("/params/update/sessionUpdate")
                        .and_then(Value::as_str)
                        .unwrap_or("missing"),
                    message.get("id").is_some()
                );
                route.phase = AcpSessionPhase::ProtocolViolated {
                    reason: reason.clone(),
                };
                self.protocol_violated.store(true, Ordering::Release);
                AcpSessionMessageRoute::Quarantined(reason)
            }
            AcpSessionPhase::PromptCompleted(active_prompt) => {
                if self.adapter_kind == AdapterKind::KimiCodeCli
                    && consume_kimi_prompt_compaction_lifecycle_frame(
                        &mut active_prompt.kimi_compaction_lifecycle,
                        message,
                    )
                {
                    return AcpSessionMessageRoute::SessionMetadata;
                }
                if is_late_session_context_gauge(message) {
                    return AcpSessionMessageRoute::LateSessionContext {
                        owner: route.owner.clone(),
                    };
                }
                if is_idle_session_metadata(self.adapter_kind, message) {
                    return AcpSessionMessageRoute::SessionMetadata;
                }
                let reason = "session-scoped message arrived after prompt completion".to_string();
                route.phase = AcpSessionPhase::ProtocolViolated {
                    reason: reason.clone(),
                };
                self.protocol_violated.store(true, Ordering::Release);
                AcpSessionMessageRoute::Quarantined(reason)
            }
            AcpSessionPhase::ProtocolViolated { reason } => {
                AcpSessionMessageRoute::Quarantined(reason.clone())
            }
        }
    }

    async fn discard_antigravity_idle_output(
        &self,
        session_id: &str,
        first: bool,
        permission_id: Option<&Value>,
    ) -> Result<()> {
        if first {
            self.notify("session/cancel", json!({ "sessionId": session_id }))
                .await?;
            self.send_host_diagnostic(
                "Discarded unsolicited Antigravity output on an idle Session and sent session/cancel".into(),
            );
        }
        if let Some(id) = permission_id {
            self.send(json!({"jsonrpc": "2.0", "id": id, "result": {"outcome": {"outcome": "cancelled"}}})).await?;
        }
        Ok(())
    }

    async fn route_unique_active_prompt_message(
        &self,
        _message: &Value,
    ) -> Option<(String, AcpSessionMessageRoute)> {
        let mut routes = self.routes.write().await;
        let session_ids = routes
            .iter()
            .filter(|(_, route)| matches!(route.phase, AcpSessionPhase::PromptActive(_)))
            .map(|(session_id, _)| session_id.clone())
            .collect::<Vec<_>>();
        if session_ids.len() != 1 {
            return None;
        }
        let session_id = session_ids.into_iter().next()?;
        let route = routes.get_mut(&session_id)?;
        let AcpSessionPhase::PromptActive(active_prompt) = &mut route.phase else {
            return None;
        };
        active_prompt.prompt_activity_observed = true;
        route.sequence = route.sequence.saturating_add(1);
        Some((
            session_id,
            AcpSessionMessageRoute::Forward {
                owner: route.owner.clone(),
                active_prompt: active_prompt.clone(),
                sequence: route.sequence,
            },
        ))
    }

    async fn has_loading_replay(&self) -> bool {
        self.routes
            .read()
            .await
            .values()
            .any(|route| matches!(route.phase, AcpSessionPhase::LoadingReplay { .. }))
    }

    async fn reject_loading_replay(&self, reason: String) {
        {
            let mut routes = self.routes.write().await;
            for route in routes.values_mut() {
                if matches!(route.phase, AcpSessionPhase::LoadingReplay { .. }) {
                    route.phase = AcpSessionPhase::ProtocolViolated {
                        reason: reason.clone(),
                    };
                }
            }
        }
        self.protocol_violated.store(true, Ordering::Release);
        let rejected = {
            let mut pending = self.pending.lock().await;
            let ids = pending
                .iter()
                .filter_map(|(id, request)| match request {
                    PendingRpc::Response { method, .. }
                        if matches!(method.as_str(), "session/load" | "session/resume") =>
                    {
                        Some(*id)
                    }
                    _ => None,
                })
                .collect::<Vec<_>>();
            ids.into_iter()
                .filter_map(|id| pending.remove(&id))
                .collect::<Vec<_>>()
        };
        for request in rejected {
            if let PendingRpc::Response { sender, .. } = request {
                let _ = sender.send(Err(anyhow::anyhow!("{reason}")));
            }
        }
    }

    async fn knows_session(&self, session_id: &str) -> bool {
        self.known_sessions.read().await.contains(session_id)
    }

    async fn remember_session(&self, session_id: &str, result: Option<&Value>) {
        self.known_sessions
            .write()
            .await
            .insert(session_id.to_string());
        if let Some(result) = result {
            let mut results = self.session_results.write().await;
            let mut result = result.clone();
            if self.adapter_kind == AdapterKind::GooseCli
                && result.pointer("/_meta/rovaiGooseUsage").is_none()
                && let Some(usage) = results
                    .get(session_id)
                    .and_then(|old| old.pointer("/_meta/rovaiGooseUsage"))
            {
                result["_meta"]["rovaiGooseUsage"] = usage.clone();
            }
            results.insert(session_id.to_string(), result);
        }
    }

    async fn session_result(&self, session_id: &str) -> Option<Value> {
        self.session_results.read().await.get(session_id).cloned()
    }

    async fn install_compaction_observer(&self, lease: CompactionObserverLease) -> Result<()> {
        if lease.adapter_kind != self.adapter_kind
            || lease.host_instance_id != self.host_instance_id
            || lease.native_session_id.trim().is_empty()
        {
            bail!("Compaction Observer Lease does not belong to this ACP Host");
        }
        self.compaction_observers.write().await.insert(
            lease.native_session_id.clone(),
            AcpCompactionObserverRoute { lease },
        );
        Ok(())
    }

    async fn forward_compaction_observation(
        &self,
        session_id: &str,
        message: &Value,
        surface: AcpCompactionSignalSurface,
        display_owner: Option<AcpRuntimeOwner>,
    ) {
        if self.adapter_kind == AdapterKind::OpencodeCli
            && crate::opencode_compat::Generation::from_version(
                self.launch_runtime.reported_version.as_deref(),
            ) != Some(crate::opencode_compat::Generation::V2)
        {
            return;
        }
        let Some(detected) = detect_acp_compaction_signal(self.adapter_kind, message, surface)
        else {
            return;
        };
        let route = self
            .compaction_observers
            .read()
            .await
            .get(session_id)
            .cloned();
        let Some(route) = route else {
            return;
        };
        let sequence = self
            .next_compaction_observation_sequence
            .fetch_add(1, Ordering::Relaxed);
        let runtime_occurrence = detected.runtime_occurrence_id.as_deref().map_or_else(
            || format!("host:{}:{sequence}", self.host_instance_id),
            |occurrence| format!("runtime:{occurrence}"),
        );
        let source_observation_id = format!("{}:{runtime_occurrence}", detected.source_signal);
        let display_event =
            acp_compaction_display_event(self.adapter_kind, &source_observation_id, message);
        let source_event_digest = match canonical_json_digest(&json!({
            "schemaVersion": 1,
            "adapterKind": self.adapter_kind.as_str(),
            "nativeSessionId": session_id,
            "sourceSignal": detected.source_signal,
            "admissionPoint": detected.admission_point,
            "runtimeOccurrence": runtime_occurrence,
        })) {
            Ok(digest) => digest,
            Err(error) => {
                self.send_host_diagnostic(format!(
                    "ACP compaction observation could not be digested: {error:#}"
                ));
                return;
            }
        };
        let _ = self.incoming.send(AcpIncoming::CompactionObservation {
            adapter_kind: self.adapter_kind,
            host_instance_id: self.host_instance_id.clone(),
            observer_lease_id: route.lease.id,
            native_session_id: session_id.to_string(),
            source_observation_id,
            source_signal: detected.source_signal.to_string(),
            admission_point: detected.admission_point.to_string(),
            source_event_digest,
            observed_at: chrono::Utc::now().to_rfc3339(),
            display_agent_run_id: display_owner
                .as_ref()
                .map(|owner| owner.agent_run_id.clone()),
            display_execution_epoch: display_owner.map(|owner| owner.execution_epoch),
            display_event: display_event.map(Box::new),
        });
    }

    async fn compaction_display_owner(&self, session_id: &str) -> Option<AcpRuntimeOwner> {
        self.routes
            .read()
            .await
            .get(session_id)
            .filter(|route| {
                matches!(
                    route.phase,
                    AcpSessionPhase::PromptActive(_) | AcpSessionPhase::PromptCompleted(_)
                )
            })
            .map(|route| route.owner.clone())
    }

    async fn unbind_session(&self, session_id: &str, owner: &AcpRuntimeOwner) {
        let mut routes = self.routes.write().await;
        if routes.get(session_id).map(|route| &route.owner) == Some(owner)
            && let Some(route) = routes.remove(session_id)
        {
            if matches!(route.phase, AcpSessionPhase::PromptCompleted(_)) {
                let mut late = self.late_context_owners.write().await;
                late.retain(|_, (_, detached_at)| detached_at.elapsed() < Duration::from_secs(60));
                late.insert(
                    session_id.to_string(),
                    (route.owner.clone(), Instant::now()),
                );
            }
            if self.adapter_kind == AdapterKind::ZcodeApp
                && matches!(route.phase, AcpSessionPhase::PromptActive(_))
            {
                self.zcode_detached_prompts
                    .write()
                    .await
                    .insert(session_id.to_string(), route);
            }
        }
        drop(routes);
        // Session terminal cleanup is idempotent and must still run when a
        // cancellation ingress fence removed the route immediately before the
        // ordinary Runtime detach path.
        self.release_client_terminals_for_session(session_id, owner)
            .await;
    }

    async fn unbind_session_and_flush_ingress(
        &self,
        session_id: Option<&str>,
        owner: &AcpRuntimeOwner,
    ) -> bool {
        let (flushed, barrier_sent) = {
            let _ingress_fence = self.ingress_fence.lock().await;
            if let Some(session_id) = session_id {
                let mut routes = self.routes.write().await;
                if routes.get(session_id).map(|route| &route.owner) == Some(owner)
                    && let Some(route) = routes.remove(session_id)
                {
                    if matches!(route.phase, AcpSessionPhase::PromptCompleted(_)) {
                        let mut late = self.late_context_owners.write().await;
                        late.retain(|_, (_, detached_at)| {
                            detached_at.elapsed() < Duration::from_secs(60)
                        });
                        late.insert(
                            session_id.to_string(),
                            (route.owner.clone(), Instant::now()),
                        );
                    }
                    if self.adapter_kind == AdapterKind::ZcodeApp
                        && matches!(route.phase, AcpSessionPhase::PromptActive(_))
                    {
                        self.zcode_detached_prompts
                            .write()
                            .await
                            .insert(session_id.to_string(), route);
                    }
                }
            }
            let (completion, flushed) = oneshot::channel();
            let barrier_sent = self
                .incoming
                .send(AcpIncoming::IngressBarrier { completion })
                .is_ok();
            (flushed, barrier_sent)
        };
        barrier_sent && flushed.await.is_ok()
    }

    async fn active_prompt(&self, session_id: &str, owner: &AcpRuntimeOwner) -> Option<String> {
        self.routes
            .read()
            .await
            .get(session_id)
            .filter(|route| &route.owner == owner)
            .and_then(|route| match &route.phase {
                AcpSessionPhase::PromptActive(active_prompt)
                | AcpSessionPhase::PromptCompleted(active_prompt) => {
                    Some(active_prompt.prompt_id.clone())
                }
                AcpSessionPhase::LoadingReplay { .. }
                | AcpSessionPhase::Ready
                | AcpSessionPhase::ProtocolViolated { .. } => None,
            })
    }

    async fn matches_prompt_fence(
        &self,
        session_id: &str,
        owner: &AcpRuntimeOwner,
        prompt_id: &str,
        delivery_id: &str,
    ) -> bool {
        self.routes
            .read()
            .await
            .get(session_id)
            .filter(|route| &route.owner == owner)
            .and_then(|route| match &route.phase {
                AcpSessionPhase::PromptActive(active_prompt)
                | AcpSessionPhase::PromptCompleted(active_prompt) => Some(active_prompt),
                AcpSessionPhase::LoadingReplay { .. }
                | AcpSessionPhase::Ready
                | AcpSessionPhase::ProtocolViolated { .. } => None,
            })
            .is_some_and(|active_prompt| {
                active_prompt.prompt_id == prompt_id && active_prompt.delivery_id == delivery_id
            })
    }

    async fn owners(&self) -> HashSet<AcpRuntimeOwner> {
        self.routes
            .read()
            .await
            .values()
            .map(|route| route.owner.clone())
            .collect()
    }

    fn send_host_diagnostic(&self, text: String) {
        let text = self.redact_text(&text);
        let _ = self.incoming.send(AcpIncoming::HostDiagnostic {
            adapter_kind: self.adapter_kind,
            host_instance_id: self.host_instance_id.clone(),
            text,
        });
    }

    fn redact_text(&self, text: &str) -> String {
        self.credential_redactor
            .as_ref()
            .map_or_else(|| text.to_owned(), |redactor| redactor.text(text))
    }

    pub(crate) fn host_instance_id(&self) -> &str {
        &self.host_instance_id
    }

    pub(crate) fn pid(&self) -> Option<u32> {
        // Process identity is fixed at spawn. Watcher/cleanup lock contention
        // must not make Fleet ownership registration lose a live root PID.
        Some(self.root_pid)
    }

    pub(crate) fn executable_path(&self) -> &Path {
        &self.executable_path
    }

    pub(crate) fn builtin_tool_process_config(&self) -> Option<&BuiltinToolProcessConfig> {
        self.builtin_tools.as_ref()
    }

    pub(crate) fn is_alive(&self) -> bool {
        self.alive.load(Ordering::Acquire)
    }

    pub(crate) fn opencode_version_for_program(&self, identity: &str) -> Option<String> {
        (self.is_alive()
            && !self.protocol_violated.load(Ordering::Acquire)
            && self.opencode_program_identity.as_deref() == Some(identity))
        .then(|| self.launch_runtime.reported_version.clone())
        .flatten()
    }

    fn is_opencode_v2(&self) -> bool {
        self.adapter_kind == AdapterKind::OpencodeCli
            && crate::opencode_compat::Generation::from_version(
                self.launch_runtime.reported_version.as_deref(),
            ) == Some(crate::opencode_compat::Generation::V2)
    }

    async fn project_opencode_child_update(&self, message: &Value) -> Option<Value> {
        let params = message.get("params")?;
        let root = params["rootSessionId"].as_str()?;
        let child = params["childSessionId"].as_str()?;
        if child.is_empty() || !self.known_sessions.read().await.contains(root) {
            return None;
        }
        let key = (root.to_string(), child.to_string());
        if params["type"] == "status" {
            let mut children = self.opencode_open_children.lock().await;
            match params["status"].as_str()? {
                "completed" | "failed" | "interrupted" => {
                    children.remove(&key);
                }
                _ => {
                    children.insert(key);
                }
            }
            return None;
        }
        if params["type"] != "update" {
            return None;
        }
        let mut update = params.get("update")?.clone();
        if !update.is_object()
            || update
                .get("_meta")
                .is_some_and(|meta| !meta.is_null() && !meta.is_object())
        {
            return None;
        }
        // Keep child tools in the existing activity projection, while excluding
        // child text, Usage and compaction from root-session evidence.
        update["_meta"]["opencode/child-session"] = json!({
            "id": child, "parentID": params["parentSessionId"], "depth": params["depth"]
        });
        Some(json!({"jsonrpc":"2.0", "method":"session/update",
            "params":{"sessionId":root,"update":update}}))
    }

    async fn shutdown(&self) {
        self.shutdown_and_reap().await;
    }

    pub(crate) async fn is_quiescent(&self) -> bool {
        let terminals_are_empty = match &self.client_terminal_bridge {
            Some(bridge) => bridge.is_empty().await,
            None => true,
        };
        self.is_alive()
            && !self.retire_after_steer.load(Ordering::Acquire)
            && !self.protocol_violated.load(Ordering::Acquire)
            && self.pending.lock().await.is_empty()
            && self.routes.read().await.is_empty()
            && self.opencode_open_children.lock().await.is_empty()
            && !self.opencode_has_background_shell.load(Ordering::Acquire)
            && terminals_are_empty
    }

    pub(crate) async fn force_reap_until(&self, deadline: tokio::time::Instant) -> bool {
        self.alive.store(false, Ordering::Release);
        let (host_reaped, terminals_reaped) = tokio::join!(
            async {
                let Ok(mut child) = tokio::time::timeout_at(deadline, self.child.lock()).await
                else {
                    return false;
                };
                if self.capture_native_descendants(&mut child).is_err() {
                    let _ = child.force_terminate_tree();
                    return false;
                }
                let terminated = child.force_terminate_tree().is_ok();
                terminated
                    && matches!(
                        tokio::time::timeout_at(deadline, child.wait()).await,
                        Ok(Ok(_))
                    )
            },
            async {
                let Some(bridge) = &self.client_terminal_bridge else {
                    return true;
                };
                tokio::time::timeout_at(deadline, async {
                    bridge.release_all().await;
                    bridge.is_empty().await
                })
                .await
                    == Ok(true)
            }
        );
        let native_groups_reaped = match tokio::time::timeout_at(deadline, self.child.lock()).await
        {
            Ok(child) => self.confirm_native_cleanup(&child, deadline).await,
            Err(_) => false,
        };
        host_reaped && terminals_reaped && native_groups_reaped
    }

    async fn confirm_native_cleanup(
        &self,
        child: &ManagedProcess,
        deadline: tokio::time::Instant,
    ) -> bool {
        #[cfg(any(target_os = "linux", target_os = "macos"))]
        {
            loop {
                match child.captured_tree_is_empty() {
                    Ok(true) => {
                        if self.adapter_kind == AdapterKind::ZcodeApp {
                            self.zcode_cleanup_confirmed.store(true, Ordering::Release);
                            self.record_zcode_host_closed(true);
                        }
                        return true;
                    }
                    Err(_) => return false,
                    Ok(false) => {}
                }
                if tokio::time::Instant::now() >= deadline {
                    return false;
                }
                tokio::time::sleep(Duration::from_millis(10)).await;
            }
        }
        #[cfg(not(any(target_os = "linux", target_os = "macos")))]
        {
            #[cfg(target_os = "macos")]
            if self.adapter_kind != AdapterKind::ZcodeApp {
                loop {
                    match child.captured_tree_is_empty() {
                        Ok(true) => return true,
                        Err(_) => return false,
                        Ok(false) => {}
                    }
                    if tokio::time::Instant::now() >= deadline {
                        return false;
                    }
                    tokio::time::sleep(Duration::from_millis(10)).await;
                }
            }
            if self.adapter_kind != AdapterKind::ZcodeApp
                || self.zcode_cleanup_confirmed.load(Ordering::Acquire)
            {
                return true;
            }
            let Some(root) = &self.private_config_root else {
                return false;
            };
            let confirmed =
                crate::zcode::transport::confirm_owner_cleanup(child, root, deadline).await;
            self.zcode_cleanup_confirmed
                .store(confirmed, Ordering::Release);
            self.record_zcode_host_closed(confirmed);
            if !confirmed {
                self.send_host_diagnostic(
                "ZCode managed process-tree cleanup remains unconfirmed; private evidence retained"
                    .to_string(),
            );
            }
            confirmed
        }
    }

    fn record_zcode_host_closed(&self, confirmed: bool) {
        let mut tasks = self
            .zcode_background
            .lock()
            .expect("ZCode background mutex poisoned");
        for route in tasks.values() {
            if route.finished {
                continue;
            }
            let mut background = route.identity.clone();
            background["status"] = json!(if confirmed {
                "host_closed"
            } else {
                "cleanup_unconfirmed"
            });
            let mut update = route.tool_update.clone();
            update["sessionUpdate"] = json!("tool_call_update");
            update["status"] = json!(if confirmed { "failed" } else { "in_progress" });
            update["rawOutput"] = json!({"exitCode":null,"commandStatus":"host_closed",
                "cleanupConfirmed":confirmed,"nativeOutcomeUnknown":true,
                "output":if confirmed {"Managed ZCode Host closed; native exit result unavailable"} else {"Managed ZCode Host closed; process-group cleanup remains unconfirmed"}});
            update["content"] = json!([]);
            let message = json!({"method":"_zcode/background","params":{
                "sessionId":route.identity["sessionId"],"update":update,"background":background}});
            if self
                .incoming
                .send(AcpIncoming::ZcodeBackground {
                    agent_run_id: route.owner.agent_run_id.clone(),
                    execution_epoch: route.owner.execution_epoch,
                    registration: false,
                    message,
                    redactor: self.credential_redactor.clone(),
                })
                .is_err()
            {
                self.send_host_diagnostic(
                    "ZCode Host closure evidence receiver unavailable".to_string(),
                );
            }
        }
        if confirmed {
            tasks.clear();
        }
    }

    pub(crate) async fn shutdown_and_reap(&self) {
        self.alive.store(false, Ordering::Release);
        self.release_all_client_terminals().await;
        let mut child = self.child.lock().await;
        let ownership_captured = self.capture_native_descendants(&mut child).is_ok();
        let _ = child.request_graceful_termination();
        if timeout(Duration::from_secs(3), child.wait()).await.is_err() {
            let _ = child.force_terminate_tree();
            let _ = timeout(Duration::from_secs(1), child.wait()).await;
        }
        let _ = child.force_terminate_tree();
        let groups_reaped = ownership_captured
            && self
                .confirm_native_cleanup(
                    &child,
                    tokio::time::Instant::now() + Duration::from_millis(2500),
                )
                .await;
        if groups_reaped && let Some(root) = self.private_config_root.as_ref() {
            let _ = std::fs::remove_dir_all(root);
        }
        if let Some(root) = self.detector_config_root.as_ref() {
            let _ = std::fs::remove_dir_all(root);
        }
    }

    fn capture_native_descendants(&self, _child: &mut ManagedProcess) -> std::io::Result<()> {
        // On Linux explicit teardown uses pinned descendant identities, including
        // ZCode's watcher. The watcher still handles unexpected native EOF; its
        // group report is not the proof for an explicit pidfd-backed teardown.
        #[cfg(any(target_os = "linux", target_os = "macos"))]
        return _child.capture_descendants();
        #[cfg(not(any(target_os = "linux", target_os = "macos")))]
        Ok(())
    }

    async fn rpc(&self, method: &str, params: Value) -> Result<Value> {
        self.rpc_with_timeout(method, params, Duration::from_secs(45))
            .await
    }

    async fn drain_qwen_steering(&self, request: &Value) {
        if !request
            .get("id")
            .is_some_and(|id| id.is_string() || id.is_number())
        {
            return;
        }
        let session = request
            .pointer("/params/sessionId")
            .and_then(Value::as_str)
            .unwrap_or("");
        let routes = self.routes.read().await;
        let mut pending = self.qwen_steering.lock().await;
        let ids: Vec<_> = pending.iter().filter(|(_, input)| {
            input.session_id == session && routes.get(session).is_some_and(|route|
                route.owner == input.owner && !route.client_terminal_create_cancelled
                && matches!(&route.phase, AcpSessionPhase::PromptActive(p) if p.prompt_id == input.prompt_id))
        }).map(|(id, _)| id.clone()).collect();
        let inputs: Vec<_> = ids
            .into_iter()
            .filter_map(|id| pending.remove(&id).map(|input| (id, input)))
            .collect();
        drop(pending);
        let items: Vec<_> = inputs
            .iter()
            .map(|(id, input)| {
                json!({"messageId":id,
            "content":[{"type":"text","text":input.text}]})
            })
            .collect();
        let written = timeout(
            Duration::from_secs(10),
            self.send(json!({"jsonrpc":"2.0","id":request["id"],
            "result":{"items":items,"hasQueuedPrompt":false}})),
        )
        .await;
        for (id, input) in inputs {
            let result = if matches!(written, Ok(Ok(()))) {
                Ok(id)
            } else {
                Err(anyhow::anyhow!("Qwen drain response write failed"))
            };
            let _ = input.receipt.send(result);
        }
    }

    async fn rpc_with_timeout(
        &self,
        method: &str,
        params: Value,
        budget: Duration,
    ) -> Result<Value> {
        self.rpc_until(method, params, tokio::time::Instant::now() + budget)
            .await
    }

    async fn rpc_until(
        &self,
        method: &str,
        params: Value,
        deadline: tokio::time::Instant,
    ) -> Result<Value> {
        if !self.is_alive() {
            bail!("ACP Host is not alive");
        }
        if tokio::time::Instant::now() >= deadline {
            bail!("ACP request timed out: {method}");
        }
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let (sender, receiver) = oneshot::channel();
        self.pending.lock().await.insert(
            id,
            PendingRpc::Response {
                method: method.to_string(),
                sender,
                steer_target: None,
            },
        );
        let mut sent = false;
        let mut write_started = false;
        let response = tokio::time::timeout_at(deadline, async {
            if let Err(error) = self
                .send_tracking_write(
                    json!({"jsonrpc": "2.0", "method": method, "id": id, "params": params}),
                    &mut write_started,
                )
                .await
            {
                self.alive.store(false, Ordering::Release);
                return Err(error);
            }
            sent = true;
            receiver
                .await
                .with_context(|| format!("ACP response channel closed: {method}"))
        })
        .await;
        self.pending.lock().await.remove(&id);
        let response = match response {
            Ok(response) => response?,
            Err(_) => {
                // An incomplete frame cannot be followed by another request.
                // A response timeout, in contrast, leaves the transport usable.
                if write_started && !sent {
                    self.alive.store(false, Ordering::Release);
                }
                bail!("ACP request timed out: {method}");
            }
        };
        response.map_err(|error| {
            let diagnostic = format!("{method}: {error}");
            error.context(diagnostic)
        })
    }

    async fn prepare_prompt(
        &self,
        session_id: &str,
        owner: &AcpRuntimeOwner,
        delivery_id: &str,
    ) -> Result<AcpPreparedPrompt> {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        // ACP request IDs restart from 1 for every Host process. A logical
        // Native Binding can span warm or replacement Hosts, so include Host
        // identity in the Native Input correlation.
        let prompt_id = acp_prompt_id(&self.host_instance_id, id);
        {
            let mut routes = self.routes.write().await;
            let route = routes
                .get_mut(session_id)
                .context("ACP Session has no logical runtime binding")?;
            if &route.owner != owner {
                bail!("ACP Session failed Host/Run fencing");
            }
            if !matches!(route.phase, AcpSessionPhase::Ready) {
                let reason = match &route.phase {
                    AcpSessionPhase::LoadingReplay { .. } => "history replay is still loading",
                    AcpSessionPhase::PromptActive(_) => "another prompt is active",
                    AcpSessionPhase::PromptCompleted(_) => "the completed prompt is not detached",
                    AcpSessionPhase::ProtocolViolated { reason } => reason.as_str(),
                    AcpSessionPhase::Ready => unreachable!(),
                };
                bail!("ACP Session is not ready for a new prompt: {reason}");
            }
            route.antigravity_idle_cancel_sent = false;
            route.antigravity_cancelled_at = None;
            route.phase = AcpSessionPhase::PromptActive(AcpActivePrompt {
                prompt_id: prompt_id.clone(),
                delivery_id: delivery_id.to_string(),
                acceptance_emitted: false,
                prompt_activity_observed: false,
                kimi_compaction_lifecycle: KimiCompactionLifecycle::Idle,
                zcode_input_id: None,
                native_prompt_id: None,
                prompt_progress: AcpPromptProgress::default(),
            });
        }
        self.pending.lock().await.insert(
            id,
            PendingRpc::Prompt {
                owner: owner.clone(),
                session_id: session_id.to_string(),
                prompt_id: prompt_id.clone(),
            },
        );
        Ok(AcpPreparedPrompt {
            request_id: id,
            prompt_id,
        })
    }

    async fn dispatch_prepared_prompt(
        &self,
        session_id: &str,
        prepared: &AcpPreparedPrompt,
        text: &str,
    ) -> Result<()> {
        let params = json!({"sessionId": session_id, "prompt": [{"type":"text", "text":text}]});
        if let Err(error) = self
            .send(json!({
                "jsonrpc": "2.0",
                "method": "session/prompt",
                "id": prepared.request_id,
                "params": params
            }))
            .await
        {
            self.pending.lock().await.remove(&prepared.request_id);
            if let Some(route) = self.routes.write().await.get_mut(session_id)
                && matches!(route.phase, AcpSessionPhase::PromptActive(_))
            {
                route.phase = AcpSessionPhase::Ready;
            }
            return Err(error);
        }
        Ok(())
    }

    #[allow(dead_code)] // Used when the v0.02 CancelAgentRun command is exposed by the Core API.
    async fn notify(&self, method: &str, params: Value) -> Result<()> {
        self.send(json!({"jsonrpc": "2.0", "method": method, "params": params}))
            .await
    }

    async fn send(&self, message: Value) -> Result<()> {
        self.send_tracking_write(message, &mut false).await
    }

    async fn send_tracking_write(&self, message: Value, write_started: &mut bool) -> Result<()> {
        let mut stdin = self.stdin.lock().await;
        *write_started = true;
        stdin
            .write_all(serde_json::to_string(&message)?.as_bytes())
            .await?;
        stdin.write_all(b"\n").await?;
        stdin.flush().await?;
        Ok(())
    }
}

fn diagnostic_is_explicit_mcp_rejection(diagnostic: &str) -> bool {
    let diagnostic = diagnostic.to_ascii_lowercase();
    [
        "--additional-mcp-config",
        "--mcp-config",
        "mcp config",
        "mcp configuration",
    ]
    .iter()
    .any(|marker| diagnostic.contains(marker))
        && [
            "unknown option",
            "unrecognized option",
            "unsupported option",
            "invalid",
            "rejected",
        ]
        .iter()
        .any(|marker| diagnostic.contains(marker))
}

fn acp_prompt_id(host_instance_id: &str, request_id: u64) -> String {
    format!("acp-prompt-{host_instance_id}-{request_id}")
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct DetectedAcpCompactionSignal {
    source_signal: &'static str,
    admission_point: &'static str,
    runtime_occurrence_id: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum AcpCompactionSignalSurface {
    ActivePrompt,
    SessionMetadata,
}

fn detect_acp_compaction_signal(
    adapter_kind: AdapterKind,
    message: &Value,
    surface: AcpCompactionSignalSurface,
) -> Option<DetectedAcpCompactionSignal> {
    let method = message.get("method").and_then(Value::as_str)?;
    let runtime_occurrence_id = message
        .pointer("/params/compactionId")
        .or_else(|| message.pointer("/params/operationId"))
        .or_else(|| message.pointer("/params/id"))
        .and_then(|value| {
            value
                .as_str()
                .map(ToOwned::to_owned)
                .or_else(|| value.as_i64().map(|value| value.to_string()))
        });
    match adapter_kind {
        AdapterKind::OpencodeCli => Some(DetectedAcpCompactionSignal {
            source_signal: "opencode.acp.compaction.completed.v2",
            admission_point: "completed",
            runtime_occurrence_id: Some(
                crate::opencode_compat::completed_compaction(message)?.to_string(),
            ),
        }),
        AdapterKind::ClineCli
            if surface == AcpCompactionSignalSurface::ActivePrompt
                && method == "_rovai/cline_plugin_compaction"
                && message["params"]["status"] == "completed" =>
        {
            Some(DetectedAcpCompactionSignal {
                source_signal: "cline.plugin.compaction.completed.v1",
                admission_point: "completed",
                runtime_occurrence_id,
            })
        }
        AdapterKind::ZcodeApp
            if method == "_zcode/compaction" && message["params"]["status"] == "completed" =>
        {
            Some(DetectedAcpCompactionSignal {
                source_signal: "zcode.session.compaction.completed.v1",
                admission_point: "completed",
                runtime_occurrence_id,
            })
        }
        AdapterKind::KiroCli if method == "_kiro.dev/compaction/status" => {
            let status = message
                .pointer("/params/status/type")
                .or_else(|| message.pointer("/params/status"))
                .or_else(|| message.pointer("/params/state"))
                .or_else(|| message.pointer("/params/phase"))
                .and_then(Value::as_str)?;
            matches!(
                status,
                "completed" | "complete" | "succeeded" | "success" | "compacted"
            )
            .then_some(DetectedAcpCompactionSignal {
                source_signal: "_kiro.dev/compaction/status",
                admission_point: "completed",
                runtime_occurrence_id,
            })
        }
        AdapterKind::KimiCodeCli
            if surface == AcpCompactionSignalSurface::SessionMetadata
                && is_kimi_compaction_completed_frame(message) =>
        {
            Some(DetectedAcpCompactionSignal {
                source_signal: "kimi.acp.compaction.completed_text.v1",
                admission_point: "completed",
                runtime_occurrence_id: None,
            })
        }
        AdapterKind::GrokBuild if surface == AcpCompactionSignalSurface::SessionMetadata => {
            let runtime_occurrence_id = grok_compaction_completed_occurrence_id(message)?;
            Some(DetectedAcpCompactionSignal {
                source_signal: "grok.acp.auto_compact_completed.v1",
                admission_point: "completed",
                runtime_occurrence_id: Some(runtime_occurrence_id),
            })
        }
        _ => None,
    }
}

fn acp_compaction_display_event(
    adapter_kind: AdapterKind,
    compaction_id: &str,
    message: &Value,
) -> Option<RuntimeCompactionDisplayEvent> {
    let mut event = RuntimeCompactionDisplayEvent::new(
        compaction_id,
        adapter_kind.as_str(),
        RuntimeCompactionDisplayPhase::Completed,
    )?;
    event.completion_evidence = Some(RuntimeCompactionCompletionEvidence::NativeTerminal);
    match adapter_kind {
        AdapterKind::KiroCli => {
            event.set_summary_text(message.pointer("/params/summary").and_then(Value::as_str));
        }
        AdapterKind::KimiCodeCli => {
            let (messages_compacted, tokens_before, tokens_after) =
                kimi_completed_compaction_metrics(message)?;
            event.tokens = Some(RuntimeCompactionTokenSnapshot {
                before: Some(tokens_before),
                after: Some(tokens_after),
                ..RuntimeCompactionTokenSnapshot::default()
            });
            event.messages = Some(RuntimeCompactionMessageSnapshot {
                compacted: Some(messages_compacted),
            });
        }
        AdapterKind::GrokBuild => {
            event.tokens = Some(RuntimeCompactionTokenSnapshot {
                before: message
                    .pointer("/params/update/tokens_before")
                    .and_then(Value::as_u64),
                after: message
                    .pointer("/params/update/tokens_after")
                    .and_then(Value::as_u64),
                ..RuntimeCompactionTokenSnapshot::default()
            });
            event.elapsed_ms = message
                .pointer("/params/update/elapsed_ms")
                .and_then(Value::as_u64);
        }
        _ => {}
    }
    Some(event)
}

fn kimi_completed_compaction_metrics(message: &Value) -> Option<(u64, u64, u64)> {
    let text = message
        .pointer("/params/update/content/text")
        .and_then(Value::as_str)?;
    if !is_kimi_compaction_completed_text(text) {
        return None;
    }
    let mut lines = text.split('\n');
    lines.next()?;
    let messages =
        parse_en_us_unsigned_integer(lines.next()?.strip_prefix("- Messages compacted: ")?)?;
    let before = parse_en_us_unsigned_integer(lines.next()?.strip_prefix("- Tokens before: ")?)?;
    let after = parse_en_us_unsigned_integer(lines.next()?.strip_prefix("- Tokens after: ")?)?;
    Some((messages, before, after))
}

fn parse_en_us_unsigned_integer(value: &str) -> Option<u64> {
    is_en_us_unsigned_integer(value)
        .then(|| value.replace(',', "").parse::<u64>().ok())
        .flatten()
}

#[derive(Debug, Default)]
struct AcpAssistantSuffixCollector {
    state: AcpAssistantSuffixState,
}

#[derive(Debug, Default)]
enum AcpAssistantSuffixState {
    #[default]
    Empty,
    Anonymous(String),
    Identified {
        message_id: String,
        text: String,
    },
    Ambiguous,
}

impl AcpAssistantSuffixCollector {
    fn clear(&mut self) {
        self.state = AcpAssistantSuffixState::Empty;
    }

    fn observe_tool_activity(&mut self) {
        // Only assistant text after the latest tool boundary can be the
        // completed answer or a public recovery candidate.
        self.clear();
    }

    fn observe_assistant_chunk(&mut self, message_id: Option<&str>, text: &str) {
        if text.is_empty() {
            return;
        }
        self.state = match (std::mem::take(&mut self.state), message_id) {
            (AcpAssistantSuffixState::Empty, Some(message_id)) => {
                AcpAssistantSuffixState::Identified {
                    message_id: message_id.to_string(),
                    text: text.to_string(),
                }
            }
            (AcpAssistantSuffixState::Empty, None) => {
                AcpAssistantSuffixState::Anonymous(text.to_string())
            }
            (AcpAssistantSuffixState::Anonymous(mut current), None) => {
                current.push_str(text);
                AcpAssistantSuffixState::Anonymous(current)
            }
            (AcpAssistantSuffixState::Anonymous(_), Some(_)) => AcpAssistantSuffixState::Ambiguous,
            (
                AcpAssistantSuffixState::Identified {
                    message_id: current_id,
                    text: mut current,
                },
                Some(message_id),
            ) if current_id == message_id => {
                current.push_str(text);
                AcpAssistantSuffixState::Identified {
                    message_id: current_id,
                    text: current,
                }
            }
            (AcpAssistantSuffixState::Identified { .. }, Some(message_id)) => {
                // A new, explicit message identity is the latest assistant
                // candidate and supersedes the earlier assistant message.
                AcpAssistantSuffixState::Identified {
                    message_id: message_id.to_string(),
                    text: text.to_string(),
                }
            }
            (AcpAssistantSuffixState::Identified { .. }, None)
            | (AcpAssistantSuffixState::Ambiguous, _) => AcpAssistantSuffixState::Ambiguous,
        };
    }

    fn candidate(&self) -> Option<String> {
        let text = match &self.state {
            AcpAssistantSuffixState::Anonymous(text)
            | AcpAssistantSuffixState::Identified { text, .. } => text,
            AcpAssistantSuffixState::Empty | AcpAssistantSuffixState::Ambiguous => {
                return None;
            }
        };
        let text = text.trim().to_string();
        (!text.is_empty()).then_some(text)
    }
}

#[derive(Debug, Default)]
struct AcpSessionPermissions {
    mode: Option<String>,
    auto_approve: Option<bool>,
    session_mode: Option<String>,
}

impl AcpSessionPermissions {
    fn from_frozen(frozen: &FrozenAgentRuntimeConfig) -> Result<Self> {
        let values = &frozen.permissions.values;
        let mode = match frozen.adapter_kind {
            AdapterKind::HermesCli => Some(
                values["permission_mode"]
                    .as_str()
                    .filter(|mode| matches!(*mode, "default" | "accept_edits" | "dont_ask"))
                    .context("Hermes requires valid file edit policy")?,
            ),
            AdapterKind::MinimaxCodeCli => Some(
                values["permission_mode"]
                    .as_str()
                    .filter(|value| matches!(*value, "default" | "auto" | "bypassPermissions"))
                    .context("MiniMax Code Runtime requires valid permission_mode")?,
            ),
            AdapterKind::KimiCodeCli => Some(
                values["permission_mode"]
                    .as_str()
                    .filter(|mode| matches!(*mode, "default" | "plan" | "auto" | "yolo"))
                    .context("Kimi Code Runtime requires valid permission_mode")?,
            ),
            AdapterKind::CommandCodeCli => Some(
                values["permission_mode"]
                    .as_str()
                    .filter(|mode| {
                        matches!(
                            *mode,
                            "default" | "auto-accept" | "plan" | "dont-ask" | "bypass"
                        )
                    })
                    .context("Command Code Runtime requires valid permission_mode")?,
            ),
            AdapterKind::AntigravityApp => Some(
                values["mode"]
                    .as_str()
                    .filter(|mode| matches!(*mode, "accept-edits" | "plan"))
                    .context("Antigravity requires a native mode")?,
            ),
            AdapterKind::GooseCli => Some(
                values["mode"]
                    .as_str()
                    .filter(|mode| matches!(*mode, "auto" | "approve" | "smart_approve"))
                    .context("Goose requires a native mode")?,
            ),
            AdapterKind::ClineCli => Some(
                values["mode"]
                    .as_str()
                    .filter(|mode| matches!(*mode, "act" | "plan"))
                    .context("Cline Runtime requires valid mode")?,
            ),
            _ => None,
        };
        let auto_approve = if frozen.adapter_kind == AdapterKind::ClineCli {
            Some(match values["auto_approve"].as_str() {
                Some("true") => true,
                Some("false") => false,
                _ => bail!("Cline Runtime requires auto_approve"),
            })
        } else {
            None
        };
        let session_mode = if frozen.adapter_kind == AdapterKind::MinimaxCodeCli {
            Some(
                values["mode"]
                    .as_str()
                    .filter(|mode| matches!(*mode, "default" | "plan"))
                    .context("MiniMax Code Runtime requires valid mode")?
                    .to_owned(),
            )
        } else {
            None
        };
        Ok(Self {
            mode: mode.map(str::to_string),
            auto_approve,
            session_mode,
        })
    }
}

pub struct AcpRuntime {
    owner: AcpRuntimeOwner,
    host: Arc<AcpHost>,
    compatibility: RuntimeCompatibilityKey,
    mcp_projection_digest: Option<String>,
    session_id: RwLock<Option<String>>,
    session_result: RwLock<Option<Value>>,
    execution_root: PathBuf,
    attachment_access_root: Option<PathBuf>,
    workspace_access: String,
    session_permissions: AcpSessionPermissions,
    dsh_model_source: Option<rovai_core::agent_profile::DshModelSource>,
    active_observation: Mutex<Option<AcpPromptObservation>>,
    native_usage: Arc<Mutex<Option<Arc<std::sync::Mutex<NativeUsageReader>>>>>,
}

pub(crate) use rovai_core::agent_runtime_adapter::LiveModelValidationError as AcpLiveModelValidationError;

#[derive(Debug)]
pub(crate) struct AcpSessionRestoreError;
impl std::fmt::Display for AcpSessionRestoreError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str("ACP Native Session restoration failed before configuration")
    }
}
impl std::error::Error for AcpSessionRestoreError {}

fn select_acp_session_continuation(
    adapter_kind: AdapterKind,
    same_host_knows_session: bool,
    existing_session_id: Option<&str>,
    capabilities: AcpSessionCapabilities,
) -> AcpSessionContinuation {
    if same_host_knows_session {
        return AcpSessionContinuation::ReuseSameHost;
    }
    if existing_session_id.is_none() {
        return AcpSessionContinuation::New;
    }
    if capabilities.can_resume {
        return AcpSessionContinuation::Resume;
    }
    if capabilities.can_load_history && history_restore_allowed(adapter_kind) {
        return AcpSessionContinuation::HistoryRestore;
    }
    AcpSessionContinuation::New
}

fn history_restore_allowed(adapter_kind: AdapterKind) -> bool {
    matches!(
        adapter_kind,
        AdapterKind::OpencodeCli
            | AdapterKind::KiloCli
            | AdapterKind::GooseCli
            | AdapterKind::CopilotCli
            | AdapterKind::KiroCli
            | AdapterKind::QoderCli
            | AdapterKind::CodebuddyCli
            | AdapterKind::QwenCode
            | AdapterKind::TraeCnCli
            | AdapterKind::KimiCodeCli
            | AdapterKind::MinimaxCodeCli
            | AdapterKind::CommandCodeCli
            | AdapterKind::ClineCli
            | AdapterKind::HermesCli
            | AdapterKind::AntigravityApp
    )
}

fn validate_new_session_native_rules(
    adapter_kind: AdapterKind,
    continuation: AcpSessionContinuation,
    native_rules: Option<&str>,
) -> Result<Option<&str>> {
    match (adapter_kind, continuation, native_rules) {
        (AdapterKind::GrokBuild, AcpSessionContinuation::New, Some(rules))
            if !rules.trim().is_empty() =>
        {
            Ok(Some(rules))
        }
        (AdapterKind::GrokBuild, AcpSessionContinuation::New, _) => {
            bail!("new Grok ACP Session requires non-empty native rules")
        }
        (AdapterKind::GrokBuild, _, None) => Ok(None),
        (AdapterKind::GrokBuild, _, Some(_)) => {
            bail!("Grok native rules may only be supplied to session/new")
        }
        (_, _, None) => Ok(None),
        (_, _, Some(_)) => {
            bail!("ACP native rules are only supported for a new Grok Session")
        }
    }
}

pub(crate) fn build_acp_new_session_params(
    adapter_kind: AdapterKind,
    cwd: &str,
    mcp_servers: &[Value],
    additional_directories: &[String],
    native_rules: Option<&str>,
) -> Value {
    let mut params = json!({
        "cwd": cwd,
        "mcpServers": mcp_servers,
    });
    if !matches!(
        adapter_kind,
        AdapterKind::CursorAgent | AdapterKind::DeepseekHarness | AdapterKind::MinimaxCodeCli
    ) {
        // Grok 1.0.70 accepts cwd-only sessions and rejects non-empty extra roots.
        params["additionalDirectories"] = if adapter_kind == AdapterKind::GrokBuild {
            json!([])
        } else {
            json!(additional_directories)
        };
    }
    if let Some(rules) = native_rules {
        params["_meta"] = json!({"rules": rules});
    }
    params
}

pub(crate) fn build_acp_resume_session_params(
    adapter_kind: AdapterKind,
    session_id: &str,
    cwd: &str,
    mcp_servers: &[Value],
    additional_directories: &[String],
) -> Value {
    let mut params = json!({
        "sessionId": session_id,
        "cwd": cwd,
        "mcpServers": mcp_servers,
    });
    if !matches!(
        adapter_kind,
        AdapterKind::CursorAgent | AdapterKind::DeepseekHarness | AdapterKind::MinimaxCodeCli
    ) {
        // Grok Build 1.x rejects session/resume whenever
        // additionalDirectories is non-empty.
        params["additionalDirectories"] = if adapter_kind == AdapterKind::GrokBuild {
            json!([])
        } else {
            json!(additional_directories)
        };
    }
    params
}

impl AcpRuntime {
    pub(crate) fn redact_output(&self, value: &Value) -> Value {
        self.host
            .credential_redactor
            .as_ref()
            .map_or_else(|| value.clone(), |redactor| redactor.redacted_value(value))
    }

    pub(crate) fn redact_text(&self, text: &str) -> String {
        self.host.redact_text(text)
    }

    #[allow(clippy::too_many_arguments)]
    fn from_host(
        owner: AcpRuntimeOwner,
        host: Arc<AcpHost>,
        compatibility: RuntimeCompatibilityKey,
        mcp_projection_digest: Option<String>,
        execution_root: PathBuf,
        attachment_access_root: Option<PathBuf>,
        workspace_access: String,
        session_permissions: AcpSessionPermissions,
        dsh_model_source: Option<rovai_core::agent_profile::DshModelSource>,
    ) -> Arc<Self> {
        Arc::new(Self {
            owner,
            host,
            compatibility,
            mcp_projection_digest,
            session_id: RwLock::new(None),
            session_result: RwLock::new(None),
            execution_root,
            attachment_access_root,
            workspace_access,
            session_permissions,
            dsh_model_source,
            active_observation: Mutex::new(None),
            native_usage: Arc::new(Mutex::new(None)),
        })
    }

    #[cfg(test)]
    #[allow(clippy::too_many_arguments)]
    fn from_test_host(
        owner: AcpRuntimeOwner,
        host: Arc<AcpHost>,
        digest: String,
        mcp: String,
        execution_root: PathBuf,
        attachment_access_root: Option<PathBuf>,
        workspace_access: String,
        session_permissions: AcpSessionPermissions,
        dsh_model_source: Option<rovai_core::agent_profile::DshModelSource>,
    ) -> Arc<Self> {
        Self::from_host(
            owner,
            host,
            RuntimeCompatibilityKey::member("test-camp", "test-member", digest),
            Some(mcp),
            execution_root,
            attachment_access_root,
            workspace_access,
            session_permissions,
            dsh_model_source,
        )
    }

    pub(crate) async fn bind_managed_bootstrap(
        &self,
        session_id: &str,
        bootstrap: &str,
    ) -> Result<()> {
        if self.host.adapter_kind == AdapterKind::GooseCli {
            self.host.rpc("_goose/unstable/session/system-prompt/set",json!({"sessionId":session_id,"mode":"append","key":crate::goose::BOOTSTRAP_KEY,"text":bootstrap})).await?;
            return Ok(());
        }
        if self.host.adapter_kind == AdapterKind::KiloCli {
            let file = self
                .host
                .private_config_root
                .as_deref()
                .context("Kilo private Host directory missing")?
                .join(crate::kilo::BOOTSTRAP_FILE);
            return std::fs::write(file, bootstrap).context("failed to write Kilo Bootstrap");
        }
        if self.host.adapter_kind == AdapterKind::ClineCli {
            return crate::cline::bind_bootstrap(
                self.host
                    .private_config_root
                    .as_deref()
                    .context("Cline private Host missing")?,
                session_id,
                bootstrap,
            );
        }
        if self.host.adapter_kind == AdapterKind::CommandCodeCli {
            // Session preparation leaves the route Ready. Its notifications are
            // metadata, and PendingRpc::Response returns only to this waiter;
            // the control end_turn never accepts or completes a business input.
            let prompt = crate::command_code_acp::bootstrap_prompt(bootstrap)?;
            let result = self
                .host
                .rpc(
                    "session/prompt",
                    json!({
                        "sessionId": session_id,
                        "prompt": [{"type":"text", "text":prompt}],
                    }),
                )
                .await?;
            ensure!(
                result["stopReason"] == "end_turn",
                "command_code_bootstrap_update_failed"
            );
            return Ok(());
        }
        if self.host.adapter_kind != AdapterKind::DeepseekHarness {
            bail!("DSH Bootstrap requires the DSH Adapter");
        }
        crate::dsh::bind_bootstrap(
            self.host
                .private_config_root
                .as_deref()
                .context("DSH private Host missing")?,
            session_id,
            bootstrap,
        )
    }

    pub(crate) async fn session_continuation(
        &self,
        existing_session_id: Option<&str>,
        capabilities: AcpSessionCapabilities,
    ) -> AcpSessionContinuation {
        let same_host_knows_session = match existing_session_id {
            Some(session_id) => self.host.knows_session(session_id).await,
            None => false,
        };
        select_acp_session_continuation(
            self.host.adapter_kind,
            same_host_knows_session,
            existing_session_id,
            capabilities,
        )
    }

    #[cfg(all(test, unix, feature = "extended-tests"))]
    pub async fn start_or_resume_session(
        &self,
        existing_session_id: Option<&str>,
        capabilities: AcpSessionCapabilities,
        model_source: &str,
        model: &str,
        model_options: &Value,
        external_mcp_servers: &BTreeMap<String, McpServerDefinition>,
    ) -> Result<String> {
        self.start_or_resume_session_with_native_rules(
            existing_session_id,
            capabilities,
            model_source,
            model,
            model_options,
            external_mcp_servers,
            None,
            false,
        )
        .await
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn start_or_resume_session_with_native_rules(
        &self,
        existing_session_id: Option<&str>,
        capabilities: AcpSessionCapabilities,
        model_source: &str,
        model: &str,
        model_options: &Value,
        external_mcp_servers: &BTreeMap<String, McpServerDefinition>,
        new_session_native_rules: Option<&str>,
        fork_legacy_history: bool,
    ) -> Result<String> {
        // Print treated its saved default identifier as native model selection.
        let model_source = if self.adapter_kind() == AdapterKind::AntigravityApp
            && model_source == "explicit"
            && model == rovai_core::agent_runtime_adapter::ANTIGRAVITY_RUNTIME_DEFAULT_MODEL_ID
        {
            "runtime_default"
        } else {
            model_source
        };
        let continuation = if fork_legacy_history {
            AcpSessionContinuation::HistoryFork
        } else {
            self.session_continuation(existing_session_id, capabilities)
                .await
        };
        let cwd = acp_protocol_path(&self.execution_root);
        let additional_directories = if continuation == AcpSessionContinuation::ReuseSameHost {
            Vec::new()
        } else {
            let run_tmp = self
                .host
                .builtin_tool_process_config()
                .context("ACP Runtime has no Built-in Tool Run tmp")?
                .run_tmp();
            session_additional_directories(self.attachment_access_root.as_deref(), Some(run_tmp))?
        };
        let mut mcp_servers: Vec<Value> = if continuation != AcpSessionContinuation::ReuseSameHost
            && !matches!(
                self.host.adapter_kind,
                AdapterKind::CopilotCli
                    | AdapterKind::KiroCli
                    | AdapterKind::QoderCli
                    | AdapterKind::CodebuddyCli
                    | AdapterKind::QwenCode
                    | AdapterKind::CursorAgent
                    | AdapterKind::GrokBuild
                    | AdapterKind::ClineCli
            ) {
            external_mcp_servers
                .iter()
                .map(|(name, definition)| {
                    let mut server = external_acp_server(name, definition);
                    if self.host.adapter_kind == AdapterKind::CommandCodeCli {
                        crate::command_code_acp::adapt_mcp_server(
                            &mut server,
                            definition,
                            &self.execution_root,
                            self.host
                                .builtin_tool_process_config()
                                .context("ACP Runtime has no bundled CLI")?
                                .cli_executable(),
                        );
                    } else if matches!(
                        self.host.adapter_kind,
                        AdapterKind::KiloCli | AdapterKind::GooseCli | AdapterKind::AntigravityApp
                    ) {
                        crate::runtime_mcp::adapt_acp_stdio_cwd(
                            &mut server,
                            definition,
                            &self.execution_root,
                            self.host
                                .builtin_tool_process_config()
                                .context("ACP Runtime has no bundled CLI")?
                                .cli_executable(),
                        );
                    }
                    Ok(server)
                })
                .collect::<Result<Vec<_>>>()?
        } else {
            // These adapters receive Rovai servers through their native
            // additive configuration channel rather than ACP session fields.
            Vec::new()
        };
        if self.host.adapter_kind == AdapterKind::DeepseekHarness {
            for server in &mut mcp_servers {
                crate::dsh::resolve_mcp_command(server, &self.execution_root)?;
            }
        }
        let new_session_native_rules = validate_new_session_native_rules(
            self.host.adapter_kind,
            continuation,
            new_session_native_rules,
        )?;
        let (session_id, restore_method) = match continuation {
            AcpSessionContinuation::ReuseSameHost => (
                existing_session_id
                    .context("same-Host ACP continuation has no Session ID")?
                    .to_string(),
                None,
            ),
            AcpSessionContinuation::HistoryFork => {
                ensure!(
                    self.host.adapter_kind == AdapterKind::AntigravityApp,
                    "Only Antigravity print history can be migrated by ACP fork"
                );
                let source =
                    existing_session_id.context("ACP history fork has no source Session")?;
                // A fork without a usable new Session can use the shared
                // pre-dispatch replacement path.
                let unavailable = rovai_core::runtime::NativeSessionResumeFailure::Incompatible;
                let can_fork = self
                    .host
                    .initialize_result
                    .read()
                    .await
                    .as_ref()
                    .and_then(|value| value.pointer("/agentCapabilities/sessionCapabilities/fork"))
                    .is_some_and(Value::is_object);
                if !can_fork {
                    return Err(anyhow::Error::new(unavailable)
                        .context("Antigravity ACP did not advertise Session fork"));
                }
                // Legacy print Sessions can retain the retired Run tmp as their
                // primary workspace. A native fork copies the history into the
                // current workspace and uses its exact additional roots.
                let params = build_acp_resume_session_params(
                    self.host.adapter_kind,
                    source,
                    &cwd,
                    &mcp_servers,
                    &additional_directories,
                );
                let result = self
                    .host
                    .rpc_with_timeout("session/fork", params, ACP_HISTORY_RESTORE_TIMEOUT)
                    .await
                    .context(unavailable)
                    .context(AcpSessionRestoreError)?;
                let session_id = result["sessionId"]
                    .as_str()
                    .filter(|id| !id.trim().is_empty() && *id != source)
                    .context("Antigravity did not confirm a new Session for the history fork")
                    .context(unavailable)?
                    .to_owned();
                *self.session_result.write().await = Some(result);
                (session_id, None)
            }
            AcpSessionContinuation::Resume | AcpSessionContinuation::HistoryRestore => {
                let existing_session_id =
                    existing_session_id.context("cross-Host ACP continuation has no Session ID")?;
                if let Some(root) = &self.host.codebuddy_config_dir {
                    verify_codebuddy_restore_target(root, existing_session_id, &cwd).await?;
                }
                self.host
                    .bind_session(
                        existing_session_id,
                        &self.owner,
                        AcpSessionPhase::loading_replay(),
                    )
                    .await
                    .context(AcpSessionRestoreError)?;
                let mut method = if continuation == AcpSessionContinuation::Resume {
                    "session/resume"
                } else {
                    "session/load"
                };
                let result = loop {
                    let params = if method == "session/resume" {
                        build_acp_resume_session_params(
                            self.host.adapter_kind,
                            existing_session_id,
                            &cwd,
                            &mcp_servers,
                            &additional_directories,
                        )
                    } else {
                        let mut params = json!({
                            "sessionId": existing_session_id,
                            "cwd": cwd,
                            "mcpServers": mcp_servers,
                        });
                        if !matches!(
                            self.host.adapter_kind,
                            AdapterKind::CursorAgent
                                | AdapterKind::DeepseekHarness
                                | AdapterKind::MinimaxCodeCli
                        ) {
                            params["additionalDirectories"] = json!(additional_directories);
                        }
                        if self.host.adapter_kind == AdapterKind::GooseCli {
                            // Only trim client replay. Goose retains its full native conversation.
                            params["_meta"]["replayTail"] = json!(1);
                        }
                        params
                    };
                    match self
                        .host
                        .rpc_with_timeout(method, params, ACP_HISTORY_RESTORE_TIMEOUT)
                        .await
                    {
                        Ok(result) => break result,
                        Err(error) => {
                            // -32601 on this exact restore request means the advertised
                            // method is unavailable. Try an advertised, supported load
                            // alternative once before declaring that no restore method exists.
                            let method_unavailable = error
                                .downcast_ref::<AcpRpcError>()
                                .is_some_and(|error| error.code == Some(-32601));
                            if method_unavailable
                                && method == "session/resume"
                                && capabilities.can_load_history
                                && history_restore_allowed(self.host.adapter_kind)
                            {
                                method = "session/load";
                                continue;
                            }
                            self.host
                                .unbind_session(existing_session_id, &self.owner)
                                .await;
                            let target_unavailable =
                                error.downcast_ref::<AcpRpcError>().is_some_and(|error| {
                                    error.rejects_restore_target(
                                        self.host.adapter_kind,
                                        existing_session_id,
                                        &cwd,
                                    )
                                });
                            let error = if method_unavailable || target_unavailable {
                                error.context(
                                    rovai_core::runtime::NativeSessionResumeFailure::Incompatible,
                                )
                            } else {
                                error
                            };
                            return Err(error.context(AcpSessionRestoreError));
                        }
                    }
                };
                if let Some(returned_session_id) = result.get("sessionId").and_then(Value::as_str)
                    && returned_session_id != existing_session_id
                {
                    let reason = format!(
                        "ACP {method} returned a different Session ID than the exact restore target"
                    );
                    self.host.reject_loading_replay(reason.clone()).await;
                    return Err(anyhow::anyhow!(reason).context(AcpSessionRestoreError));
                }
                *self.session_result.write().await = Some(result);
                (existing_session_id.to_string(), Some(method))
            }
            AcpSessionContinuation::New => {
                let mut params = build_acp_new_session_params(
                    self.host.adapter_kind,
                    &cwd,
                    &mcp_servers,
                    &additional_directories,
                    new_session_native_rules,
                );
                if self.host.adapter_kind == AdapterKind::GooseCli && model_source == "explicit" {
                    params["_meta"]["provider"] = json!(crate::goose::model_route(model)?.0);
                }
                let mut result = self.host.rpc("session/new", params).await?;
                if self.host.adapter_kind == AdapterKind::GooseCli {
                    result["_meta"]["rovaiGooseUsage"] = json!({"sessionId":result["sessionId"],"update":{"sessionUpdate":"usage_update","accumulatedInputTokens":0,"accumulatedOutputTokens":0,"accumulatedCost":0}});
                }
                *self.session_result.write().await = Some(result.clone());
                let session_id = result
                    .get("sessionId")
                    .and_then(Value::as_str)
                    .context("ACP Session response did not include sessionId")?
                    .to_string();
                (session_id, None)
            }
        };
        if self.session_result.read().await.is_none()
            && let Some(result) = self.host.session_result(&session_id).await
        {
            *self.session_result.write().await = Some(result);
        }
        let session_result = self.session_result.read().await.clone();
        self.host
            .remember_session(&session_id, session_result.as_ref())
            .await;
        if self.host.adapter_kind == AdapterKind::ClineCli
            && model_source == "runtime_default"
            && let Some(expected) = crate::cline::configured_native_model()?
        {
            let observed = session_result
                .as_ref()
                .and_then(acp_runtime_model_id_from_session);
            if observed.as_deref() != Some(expected.as_str()) {
                return Err(anyhow::Error::new(AcpLiveModelValidationError {
                    code: "runtime_model_unavailable",
                    model_id: expected,
                    detail: "Cline ACP did not select the native configured model".to_string(),
                }));
            }
        }
        if let Some(requested) = self.host.trae_permission_mode.as_deref() {
            let current = session_result
                .as_ref()
                .and_then(|session| session.pointer("/modes/currentModeId"))
                .and_then(Value::as_str);
            let advertised = session_result
                .as_ref()
                .and_then(|session| session.pointer("/modes/availableModes"))
                .and_then(Value::as_array)
                .is_some_and(|modes| {
                    modes
                        .iter()
                        .any(|mode| mode.get("id").and_then(Value::as_str) == Some(requested))
                });
            if current != Some(requested) || !advertised {
                return Err(anyhow::Error::new(
                    rovai_core::runtime_failure::RuntimeFailureError::new(
                        rovai_core::runtime_failure::RuntimeFailureView::new(
                            self.host.adapter_kind,
                            rovai_core::runtime_failure::RuntimeFailureOrigin::Compatibility,
                            rovai_core::runtime_failure::RuntimeFailurePhase::Execution,
                            "runtime_permission_incompatible",
                            "Runtime 未确认所选权限模式",
                            Some(format!(
                                "Requested TRAE mode {requested}; initialized mode {}",
                                current.unwrap_or("unknown")
                            )),
                            false,
                        ),
                    ),
                ));
            }
        }
        if model_source == "explicit" && self.host.adapter_kind == AdapterKind::HermesCli {
            let initialize = self.host.initialize_result.read().await.clone();
            let effort = crate::hermes::reasoning_effort(
                model_options,
                initialize
                    .as_ref()
                    .and_then(|value| value.pointer("/agentInfo/version"))
                    .and_then(Value::as_str),
            )?;
            // Compare native provider forms locally; pass a changed choice intact.
            let current = session_result
                .as_ref()
                .and_then(|session| session.pointer("/models/currentModelId"))
                .and_then(Value::as_str);
            if !crate::hermes::model_selection_matches(model, current) {
                self.set_model(&session_id, model).await?;
            }
            // Apply frozen intent after the model even when the model matched.
            // Native errors use the existing preparation failure path. Replies
            // are best-effort metadata, not an equality/activation gate.
            if let Some(effort) = effort {
                self.set_config_option(&session_id, "reasoning_effort", effort)
                    .await?;
            }
        } else if model_source == "explicit" {
            if self.host.adapter_kind == AdapterKind::DeepseekHarness {
                let root = self
                    .host
                    .private_config_root
                    .as_deref()
                    .context("DSH private configuration missing")?;
                let prepared = crate::dsh::await_model_preparation(root).await?;
                if !crate::dsh::selected_route_available(&prepared, model, self.dsh_model_source) {
                    return Err(anyhow::Error::new(AcpLiveModelValidationError {
                        code: "runtime_model_unavailable",
                        model_id: model.to_string(),
                        detail: "所选 DSH 模型来源不可用；未切换到同名的其他来源".to_string(),
                    }));
                }
            }
            // Pass explicit intent to the native setter even when the optional
            // catalog is absent, incomplete, or does not enumerate this value.
            if !model_options
                .as_object()
                .is_some_and(|options| options.values().all(Value::is_string))
            {
                return Err(anyhow::Error::new(AcpLiveModelValidationError {
                    code: "runtime_model_options_invalid",
                    model_id: model.to_string(),
                    detail: "Model options must be an object of native string values".to_string(),
                }));
            }
            if self.host.adapter_kind == AdapterKind::CodebuddyCli
                && model.starts_with("custom-local:")
                && session_result
                    .as_ref()
                    .and_then(acp_runtime_model_id_from_session)
                    .as_deref()
                    == Some(model)
            {
                // This custom model was selected by the host's --model argument.
                // CodeBuddy omits it from set_config_option's built-in choices.
            } else if self.host.adapter_kind == AdapterKind::GooseCli {
                let (provider, native_model) = crate::goose::model_route(model)?;
                self.set_config_option(&session_id, "provider", provider)
                    .await?;
                self.set_config_option(&session_id, "model", native_model)
                    .await?;
            } else if matches!(
                self.host.adapter_kind,
                AdapterKind::KiroCli | AdapterKind::GrokBuild | AdapterKind::TraeCnCli
            ) {
                let use_config_option = match self.set_model(&session_id, model).await {
                    Ok(()) => false,
                    Err(error)
                        if self.host.adapter_kind == AdapterKind::TraeCnCli
                            && error
                                .downcast_ref::<AcpRpcError>()
                                .is_some_and(|error| error.code == Some(-32601)) =>
                    {
                        true
                    }
                    Err(error) => return Err(error),
                };
                if self.host.adapter_kind == AdapterKind::TraeCnCli
                    && let Some(mut session) = session_result.clone()
                {
                    // Expire the old model state before any option reply, including
                    // the fallback setter's reply, can supply a fresh snapshot.
                    if let Some(models) = session.get_mut("models").and_then(Value::as_object_mut) {
                        models.remove("currentModelId");
                    }
                    session["configOptions"] = Value::Null;
                    *self.session_result.write().await = Some(session.clone());
                    self.host
                        .remember_session(&session_id, Some(&session))
                        .await;
                }
                if use_config_option {
                    self.set_config_option(&session_id, "model", model).await?;
                }
            } else {
                self.set_config_option(&session_id, "model", model).await?;
            }
            if self.host.adapter_kind == AdapterKind::CodebuddyCli {
                // Freeze the acknowledged selection, not session/new's old
                // default. The catalog window is matched by this exact ID.
                if let Some(session) = self.session_result.write().await.as_mut() {
                    session["models"]["currentModelId"] = json!(model);
                    if let Some(options) = session["configOptions"].as_array_mut() {
                        for option in options {
                            if option["id"] == "model" {
                                option["currentValue"] = json!(model);
                            }
                        }
                    }
                }
            }
        } else if model_source != "runtime_default" {
            bail!("ACP model source is invalid");
        }
        if model_source == "explicit"
            && matches!(
                self.host.adapter_kind,
                AdapterKind::KiroCli | AdapterKind::GrokBuild
            )
            && model_options
                .as_object()
                .is_some_and(|options| !options.is_empty())
        {
            bail!(
                "{} ACP does not support generic per-Session model options",
                self.host.adapter_kind.as_str()
            );
        }
        if model_source == "explicit"
            && !matches!(
                self.host.adapter_kind,
                AdapterKind::KiroCli | AdapterKind::GrokBuild | AdapterKind::HermesCli
            )
            && let Some(options) = model_options.as_object()
        {
            for (key, value) in options {
                if let Some(value) = value.as_str() {
                    self.set_config_option(&session_id, key, value).await?;
                }
            }
        }
        if self.host.adapter_kind == AdapterKind::GooseCli {
            let mode = self
                .session_permissions
                .mode
                .as_deref()
                .context("Goose native mode missing")?;
            self.set_config_option(&session_id, "mode", mode).await?;
            if restore_method.is_some() {
                self.withdraw_goose_mcp(
                    &session_id,
                    external_mcp_servers,
                    tokio::time::Instant::now() + crate::goose::MCP_WITHDRAWAL_BUDGET,
                )
                .await?;
            }
        }
        if self.host.adapter_kind == AdapterKind::MinimaxCodeCli {
            let mode = self
                .session_permissions
                .mode
                .as_deref()
                .context("MiniMax Code native permission mode missing")?;
            self.set_config_option(&session_id, "permissionMode", mode)
                .await?;
            self.host.rpc("session/set_mode", json!({
                "sessionId": session_id,
                "modeId": self.session_permissions.session_mode.as_deref().context("MiniMax mode missing")?,
            })).await?;
        }
        if self.host.adapter_kind == AdapterKind::KimiCodeCli {
            let configured = self
                .session_permissions
                .mode
                .as_deref()
                .context("Kimi Code Runtime has no frozen Session mode")?;
            let effective = if self.workspace_access == "read_only" {
                "plan"
            } else {
                configured
            };
            self.set_config_option(&session_id, "mode", effective)
                .await?;
        }
        if self.host.adapter_kind == AdapterKind::AntigravityApp {
            let configured = self
                .session_permissions
                .mode
                .as_deref()
                .context("Antigravity native mode missing")?;
            let mode = if self.workspace_access == "read_only" {
                "plan"
            } else {
                configured
            };
            self.set_config_option(&session_id, "mode", mode).await?;
        }
        if self.host.adapter_kind == AdapterKind::CommandCodeCli {
            let mode = self
                .session_permissions
                .mode
                .as_deref()
                .context("Command Code native mode missing")?;
            self.host
                .rpc(
                    "session/set_mode",
                    json!({"sessionId":session_id, "modeId":mode}),
                )
                .await?;
        }
        if self.host.adapter_kind == AdapterKind::ClineCli {
            let mode = self
                .session_permissions
                .mode
                .as_deref()
                .context("Cline native mode missing")?;
            self.set_config_option(&session_id, "mode", mode).await?;
            let approve = self
                .session_permissions
                .auto_approve
                .context("Cline approval mode missing")?;
            // Some native ACP entries always request permission and do not
            // advertise this option. Shared permission handling still applies
            // the frozen choice; never send an unadvertised config ID.
            if session_result
                .as_ref()
                .and_then(|session| session["configOptions"].as_array())
                .is_some_and(|options| options.iter().any(|option| option["id"] == "auto_approve"))
            {
                self.set_config_option(
                    &session_id,
                    "auto_approve",
                    if approve { "true" } else { "false" },
                )
                .await?;
            }
        }
        if self.host.adapter_kind == AdapterKind::HermesCli {
            let mode = self
                .session_permissions
                .mode
                .as_deref()
                .context("Hermes edit approval mode missing")?;
            let current = session_result
                .as_ref()
                .and_then(|session| session.pointer("/modes/currentModeId"))
                .and_then(Value::as_str);
            if current != Some(mode) {
                self.host
                    .rpc(
                        "session/set_mode",
                        json!({"sessionId":session_id,"modeId":mode}),
                    )
                    .await?;
            }
        }
        self.finish_session_attachment(&session_id, restore_method)
            .await?;
        Ok(session_id)
    }

    async fn withdraw_goose_mcp(
        &self,
        session_id: &str,
        current: &BTreeMap<String, McpServerDefinition>,
        deadline: tokio::time::Instant,
    ) -> Result<()> {
        let list = self
            .host
            .rpc_until(
                "_goose/unstable/session/extensions/list",
                json!({"sessionId":session_id}),
                deadline,
            )
            .await;
        let mut removals = tokio::task::JoinSet::new();
        match list {
            Ok(list) => {
                if let Some(extensions) = list["extensions"].as_array() {
                    let keys: BTreeSet<_> = extensions
                        .iter()
                        .filter_map(|item| item["extensionKey"].as_str())
                        .filter(|key| {
                            key.starts_with(crate::goose::ASSIGNED_MCP_PREFIX)
                                && !current.contains_key(*key)
                        })
                        .map(str::to_owned)
                        .collect();
                    for key in keys {
                        let host = self.host.clone();
                        let session_id = session_id.to_owned();
                        removals.spawn(async move {
                            let result = host
                                .rpc_until(
                                    "_goose/unstable/session/extensions/remove",
                                    json!({"sessionId":session_id,"extensionKey":key}),
                                    deadline,
                                )
                                .await;
                            (key, result)
                        });
                    }
                } else {
                    self.host.send_host_diagnostic(
                        "Goose MCP withdrawal skipped: extension list missing".into(),
                    );
                }
            }
            Err(error) => self
                .host
                .send_host_diagnostic(format!("Goose MCP withdrawal list unconfirmed: {error:#}")),
        }
        while let Some(result) = removals.join_next().await {
            match result {
                Ok((key, Ok(_))) => self
                    .host
                    .send_host_diagnostic(format!("Goose MCP extension withdrawn: {key}")),
                Ok((key, Err(error))) => self.host.send_host_diagnostic(format!(
                    "Goose MCP withdrawal unconfirmed for {key}: {error:#}"
                )),
                Err(error) => self
                    .host
                    .send_host_diagnostic(format!("Goose MCP withdrawal unconfirmed: {error}")),
            }
        }
        ensure!(
            self.host.is_alive(),
            "ACP Host disconnected during Goose MCP withdrawal"
        );
        Ok(())
    }

    async fn finish_session_attachment(
        &self,
        session_id: &str,
        restore_method: Option<&str>,
    ) -> Result<()> {
        if let Some(method) = restore_method {
            self.host
                .settle_loading_replay(session_id, &self.owner, method == "session/load")
                .await?;
        } else {
            self.host
                .bind_session(session_id, &self.owner, AcpSessionPhase::Ready)
                .await?;
        }
        let previous_session_id = self
            .session_id
            .write()
            .await
            .replace(session_id.to_string());
        if let Some(previous_session_id) = previous_session_id
            && previous_session_id != session_id
        {
            self.host
                .unbind_session(&previous_session_id, &self.owner)
                .await;
        }
        Ok(())
    }

    pub async fn session_capabilities(&self) -> AcpSessionCapabilities {
        let initialize = self.host.initialize_result.read().await;
        AcpSessionCapabilities {
            can_resume: initialize
                .as_ref()
                .and_then(|value| value.pointer("/agentCapabilities/sessionCapabilities/resume"))
                .is_some_and(Value::is_object),
            can_load_history: self.host.adapter_kind != AdapterKind::GrokBuild
                && initialize
                    .as_ref()
                    .and_then(|value| value.pointer("/agentCapabilities/loadSession"))
                    .and_then(Value::as_bool)
                    == Some(true),
        }
    }

    pub async fn observed_model_id(&self) -> Option<String> {
        if matches!(
            self.adapter_kind(),
            AdapterKind::CopilotCli | AdapterKind::GooseCli
        ) {
            // The advertised Session default may not
            // be the root call's model. Its validated assistant.usage owns the
            // first actual model observation in Core.
            return None;
        }
        self.session_result
            .read()
            .await
            .as_ref()
            .and_then(acp_runtime_model_id_from_session)
    }

    #[cfg(all(test, unix, feature = "extended-tests"))]
    async fn verification_evidence(&self) -> Option<(Value, Value)> {
        let initialize = self.host.initialize_result.read().await.clone()?;
        let session = self.session_result.read().await.clone()?;
        Some((initialize, session))
    }

    async fn set_config_option(
        &self,
        session_id: &str,
        config_id: &str,
        value: &str,
    ) -> Result<()> {
        // Goose setters can rebuild Providers and persist unchanged selections.
        if self.adapter_kind() == AdapterKind::GooseCli
            && self
                .session_result
                .read()
                .await
                .as_ref()
                .and_then(|session| crate::goose::selected_option(session, config_id))
                == Some(value)
        {
            return Ok(());
        }
        let result = self
            .host
            .rpc(
                "session/set_config_option",
                json!({
                    "sessionId": session_id,
                    "configId": config_id,
                    "type": "select",
                    "value": value
                }),
            )
            .await?;
        // Successful native replies need not repeat the catalog or selected value.
        // Consume any returned option state without turning missing metadata into
        // an execution failure.
        let options = result.get("configOptions").filter(|value| value.is_array());
        if options.is_some() || self.adapter_kind() == AdapterKind::GooseCli {
            let mut selected = self
                .session_result
                .read()
                .await
                .clone()
                .unwrap_or_else(|| json!({}));
            // A Goose Provider/model change can reset other options. Without
            // a new snapshot they are unknown, never grounds for skipping.
            selected["configOptions"] = options.cloned().unwrap_or(Value::Null);
            *self.session_result.write().await = Some(selected.clone());
            self.host
                .remember_session(session_id, Some(&selected))
                .await;
        }
        Ok(())
    }

    async fn set_model(&self, session_id: &str, model_id: &str) -> Result<()> {
        self.host
            .rpc(
                "session/set_model",
                json!({
                    "sessionId": session_id,
                    "modelId": model_id
                }),
            )
            .await?;
        Ok(())
    }

    pub async fn start_prompt(&self, delivery_id: &str, text: &str) -> Result<String> {
        let session_id = self
            .session_id()
            .await
            .context("ACP Session is not ready")?;
        let prepared = self
            .host
            .prepare_prompt(&session_id, &self.owner, delivery_id)
            .await?;
        if self.adapter_kind() == AdapterKind::GooseCli
            && let Some(params) = self
                .host
                .session_result(&session_id)
                .await
                .and_then(|v| v.pointer("/_meta/rovaiGooseUsage").cloned())
        {
            let message = json!({"method":"_goose/unstable/session/update","params":params});
            if let AcpSessionMessageRoute::Forward {
                owner,
                active_prompt,
                sequence,
            } = self.host.route_session_message(&session_id, &message).await
            {
                self.host
                    .incoming
                    .send(owner.message(
                        self.adapter_kind(),
                        &self.host.host_instance_id,
                        &session_id,
                        &active_prompt,
                        sequence,
                        message,
                    ))
                    .context("Goose usage baseline receiver closed")?;
            }
        }
        if self.native_usage_selected().await {
            let kind = self.adapter_kind();
            let workspace = self.execution_root.clone();
            let native_session = session_id.clone();
            let session_result = self.session_result.read().await.clone();
            let model_id = self.observed_model_id().await;
            let executable_path = self.host.executable_path.clone();
            let native_usage = self.native_usage.clone();
            let native_root = self.host.native_usage_data_dir.clone();
            // Optional journal baseline I/O cannot delay dispatch or a successor.
            // An initialization that finishes late may omit early usage.
            tokio::spawn(async move {
                let context_model = match kind {
                    AdapterKind::CodebuddyCli => {
                        session_result.as_ref().and_then(codebuddy_context_model)
                    }
                    AdapterKind::QoderCli => {
                        model_id.and_then(crate::native_usage::qoder_context_model)
                    }
                    AdapterKind::TraeCnCli => match model_id {
                        Some(id) => {
                            Some(trae_context_model(&executable_path, &workspace, id).await)
                        }
                        None => None,
                    },
                    _ => None,
                };
                let reader = tokio::task::spawn_blocking(move || {
                    (if kind == AdapterKind::MinimaxCodeCli {
                        native_root.as_deref().and_then(|root| {
                            NativeUsageReader::for_minimax_prompt(root, &workspace, &native_session)
                        })
                    } else if kind == AdapterKind::KiloCli {
                        native_root.as_deref().and_then(|root| {
                            NativeUsageReader::for_kilo_prompt(root, &workspace, &native_session)
                        })
                    } else {
                        NativeUsageReader::for_prompt(
                            kind,
                            &workspace,
                            &native_session,
                            context_model,
                        )
                    })
                    .map(|reader| Arc::new(std::sync::Mutex::new(reader)))
                })
                .await
                .ok()
                .flatten();
                *native_usage.lock().await = reader;
            });
        }
        if self.host.adapter_kind == AdapterKind::ClineCli {
            if let Err(error) = crate::cline::bind_prompt(
                self.host
                    .private_config_root
                    .as_deref()
                    .context("Cline private Host directory missing")?,
                &session_id,
                &prepared.prompt_id,
            ) {
                self.host.pending.lock().await.remove(&prepared.request_id);
                if let Some(route) = self.host.routes.write().await.get_mut(&session_id)
                    && matches!(route.phase, AcpSessionPhase::PromptActive(_))
                {
                    route.phase = AcpSessionPhase::Ready;
                }
                return Err(error);
            }
        }
        *self.active_observation.lock().await = Some(AcpPromptObservation::new(
            prepared.prompt_id.clone(),
            delivery_id.to_string(),
        ));
        if let Err(error) = self
            .host
            .dispatch_prepared_prompt(&session_id, &prepared, text)
            .await
        {
            if self.host.adapter_kind == AdapterKind::ClineCli
                && let Some(root) = self.host.private_config_root.as_deref()
            {
                let _ = crate::cline::unbind_prompt(root, &session_id);
            }
            let mut observation = self.active_observation.lock().await;
            if observation
                .as_ref()
                .is_some_and(|observation| observation.prompt_id == prepared.prompt_id)
            {
                *observation = None;
            }
            return Err(error);
        }
        Ok(prepared.prompt_id)
    }

    pub(crate) async fn steer(
        &self,
        expected_prompt: &str,
        input_id: &str,
        text: &str,
    ) -> Result<String> {
        let result = self
            .steer_once(expected_prompt, input_id, text, false)
            .await;
        // Method-not-found proves the dedicated request never entered the native
        // queue. Only that response permits the older concurrent-prompt path;
        // a timeout, malformed ACK or other error must never resend the input.
        if self.adapter_kind() == AdapterKind::CodebuddyCli
            && result.as_ref().is_err_and(|error| {
                error
                    .downcast_ref::<AcpRpcError>()
                    .is_some_and(|e| e.code == Some(-32601))
            })
        {
            return self.steer_once(expected_prompt, input_id, text, true).await;
        }
        result
    }

    async fn steer_once(
        &self,
        expected_prompt: &str,
        input_id: &str,
        text: &str,
        codebuddy_legacy: bool,
    ) -> Result<String> {
        let session = self
            .session_id()
            .await
            .context("ACP Session is unavailable")?;
        let ingress = self.host.ingress_fence.lock().await;
        let mut routes = self.host.routes.write().await;
        let active = self.host.is_alive() && routes.get(&session).is_some_and(|route|
            route.owner == self.owner && !route.client_terminal_create_cancelled
            && matches!(&route.phase, AcpSessionPhase::PromptActive(p) if p.prompt_id == expected_prompt));
        if !active {
            return Err(rovai_core::steer::ActiveInputNotAccepted.into());
        }
        let opencode = self.adapter_kind() == AdapterKind::OpencodeCli;
        if opencode
            && self
                .host
                .initialize_result
                .read()
                .await
                .as_ref()
                .and_then(|result| {
                    result
                        .pointer("/_meta/steering/supported")
                        .and_then(Value::as_bool)
                })
                != Some(true)
        {
            return Err(rovai_core::steer::ActiveInputNotAccepted.into());
        }
        if self.adapter_kind() == AdapterKind::QwenCode {
            let (sender, receipt) = oneshot::channel();
            self.host.qwen_steering.lock().await.insert(
                input_id.to_string(),
                QueuedSteeringInput {
                    owner: self.owner.clone(),
                    session_id: session,
                    prompt_id: expected_prompt.to_string(),
                    text: text.to_string(),
                    receipt: sender,
                },
            );
            drop(routes);
            drop(ingress);
            return match timeout(Duration::from_secs(600), receipt).await {
                Ok(receipt) => receipt.context("Qwen input receipt disconnected")?,
                Err(_) => {
                    if self
                        .host
                        .qwen_steering
                        .lock()
                        .await
                        .remove(input_id)
                        .is_some()
                    {
                        Err(rovai_core::steer::ActiveInputNotAccepted.into())
                    } else {
                        bail!("Qwen input delivery result is unknown");
                    }
                }
            };
        }
        let kiro = self.adapter_kind() == AdapterKind::KiroCli;
        let native_request = routes.get(&session).and_then(|route| match &route.phase {
            AcpSessionPhase::PromptActive(p) => p.native_prompt_id.clone(),
            _ => None,
        });
        let (method, params) = match self.adapter_kind() {
            AdapterKind::GooseCli => (
                "_goose/unstable/session/steer",
                json!({"sessionId":session,"expectedRunId":native_request.as_deref().ok_or(rovai_core::steer::ActiveInputNotAccepted)?,"prompt":[{"type":"text","text":text}]}),
            ),
            AdapterKind::HermesCli => (
                "session/prompt",
                json!({"sessionId":session,"prompt":[{"type":"text","text":format!("/steer {text}")}]}),
            ),
            AdapterKind::CodebuddyCli if !codebuddy_legacy => (
                "session/steer",
                // An unobserved native owner must not become an unfenced send.
                // The local Prompt ID cannot match CodeBuddy's native request ID;
                // old versions still answer method-not-found without accepting it.
                json!({"sessionId":session,"contentBlocks":[{"type":"text","text":text}],
                    "clientUserMessageId":input_id,
                    "expectedRequestId":native_request.as_deref().unwrap_or(expected_prompt)}),
            ),
            AdapterKind::CodebuddyCli | AdapterKind::KiloCli | AdapterKind::AntigravityApp => (
                "session/prompt",
                json!({"sessionId":session,"prompt":[{"type":"text","text":text}]}),
            ),
            AdapterKind::MinimaxCodeCli => (
                "mcode/session/steer",
                json!({"sessionId":session,"text":text,"clientRequestId":input_id}),
            ),
            AdapterKind::GrokBuild => ("_x.ai/interject", json!({"sessionId":session,"text":text})),
            AdapterKind::TraeCnCli | AdapterKind::OpencodeCli => (
                "_session/steering",
                json!({"sessionId":session,"prompt":[{"type":"text","text":text}]}),
            ),
            AdapterKind::KiroCli => (
                "_session/steer",
                json!({"sessionId":session,"message":text}),
            ),
            AdapterKind::ZcodeApp => {
                let original_input = routes
                    .get(&session)
                    .and_then(|route| match &route.phase {
                        AcpSessionPhase::PromptActive(p) => p.zcode_input_id.as_deref(),
                        _ => None,
                    })
                    .context("ZCode active input identity unavailable")?;
                (
                    "_zcode/steer",
                    json!({"sessionId":session,"expectedInputId":original_input,"inputId":input_id,"text":text}),
                )
            }
            _ => return Err(rovai_core::steer::ActiveInputNotAccepted.into()),
        };
        let id = self.host.next_id.fetch_add(1, Ordering::Relaxed);
        let (sender, response) = oneshot::channel();
        if matches!(
            self.adapter_kind(),
            AdapterKind::HermesCli | AdapterKind::KiloCli | AdapterKind::AntigravityApp
        ) && let Some(route) = routes.get_mut(&session)
            && let AcpSessionPhase::PromptActive(prompt) = &mut route.phase
        {
            prompt.prompt_progress.pending_steers += 1;
        }
        // A supplement response is never the authoritative original Prompt
        // terminal. Legacy CodeBuddy returns end_turn before its tool ends.
        self.host.pending.lock().await.insert(
            id,
            PendingRpc::Response {
                method: method.to_string(),
                sender,
                // The ZCode facade already associates its exact queue event
                // with the target Turn before returning a receipt.
                steer_target: (self.adapter_kind() != AdapterKind::ZcodeApp).then(|| {
                    PendingSteerTarget {
                        owner: self.owner.clone(),
                        session_id: session.clone(),
                        prompt_id: expected_prompt.to_string(),
                        opencode_deadline: None,
                    }
                }),
            },
        );
        // Keep unknown and failed Steer on the existing retirement path. Kilo
        // clears this only after its complete successful aggregate terminal.
        if self.adapter_kind() != AdapterKind::GooseCli {
            self.host.retire_after_steer.store(true, Ordering::Release);
        }
        let written = timeout(
            Duration::from_secs(10),
            self.host
                .send(json!({"jsonrpc":"2.0","id":id,"method":method,"params":params})),
        )
        .await
        .context("ACP active input write timed out")
        .and_then(|result| result);
        if let Err(error) = written {
            self.host.retire_after_steer.store(true, Ordering::Release);
            if opencode {
                self.host.pending.lock().await.remove(&id);
                self.host.opencode_steering_changed.notify_waiters();
            }
            return Err(error);
        }
        let opencode_deadline = tokio::time::Instant::now() + Duration::from_secs(45);
        if opencode
            && let Some(PendingRpc::Response {
                steer_target: Some(target),
                ..
            }) = self.host.pending.lock().await.get_mut(&id)
        {
            target.opencode_deadline = Some(opencode_deadline);
        }
        drop(routes);
        drop(ingress);
        // A slash steer normally returns immediately, but its native fallback
        // is a full prompt. Use the Run's existing cancellation/lifetime budget.
        let result = async {
            if matches!(
                self.adapter_kind(),
                AdapterKind::HermesCli | AdapterKind::KiloCli | AdapterKind::AntigravityApp
            ) {
                response
                    .await
                    .context("ACP supplemental prompt disconnected")?
            } else if opencode {
                tokio::time::timeout_at(opencode_deadline, response)
                    .await
                    .context("ACP active input response timed out")?
                    .context("ACP active input response disconnected")?
            } else {
                timeout(
                    Duration::from_secs(if self.adapter_kind() == AdapterKind::ZcodeApp {
                        600
                    } else {
                        45
                    }),
                    response,
                )
                .await
                .context("ACP active input response timed out")?
                .context("ACP active input response disconnected")?
            }
        }
        .await;
        if self.adapter_kind() == AdapterKind::GooseCli && result.is_err() {
            self.host.retire_after_steer.store(true, Ordering::Release);
        }
        if opencode {
            // This is a bounded in-flight request, not a receipt tracker. After
            // its original deadline the input stays unknown and is never resent.
            self.host.pending.lock().await.remove(&id);
            self.host.opencode_steering_changed.notify_waiters();
        }
        let result = match result {
            Err(error)
                if matches!(
                    self.adapter_kind(),
                    AdapterKind::KiloCli | AdapterKind::GooseCli | AdapterKind::AntigravityApp
                ) && error.downcast_ref::<AcpRpcError>().is_some_and(|native| {
                    matches!(native.code, Some(-32600 | -32601 | -32602))
                }) =>
            {
                return Err(rovai_core::steer::ActiveInputNotAccepted.into());
            }
            Err(error) if self.adapter_kind() == AdapterKind::HermesCli => {
                if let Some(native) = error.downcast_ref::<AcpRpcError>() {
                    if native.hermes_input_admitted {
                        // Execution failure is retained in the aggregate terminal;
                        // the input itself is known to have been admitted.
                        return Ok(acp_prompt_id(&self.host.host_instance_id, id));
                    }
                    if matches!(native.code, Some(-32600 | -32601 | -32602)) {
                        return Err(rovai_core::steer::ActiveInputNotAccepted.into());
                    }
                }
                return Err(error);
            }
            Err(error)
                if self.adapter_kind() == AdapterKind::MinimaxCodeCli
                    && error.downcast_ref::<AcpRpcError>().is_some_and(|e| {
                        e.code == Some(-32601)
                            || (e.code == Some(-32002)
                                && e.resource_uri.as_deref() == Some(session.as_str()))
                            || e.minimax_steer_pre_delivery_rejection
                    }) =>
            {
                return Err(rovai_core::steer::ActiveInputNotAccepted.into());
            }
            Err(error)
                if self.adapter_kind() == AdapterKind::TraeCnCli
                    && error
                        .downcast_ref::<AcpRpcError>()
                        .is_some_and(|e| matches!(e.code, Some(-32600 | -32601 | -32002))) =>
            {
                return Err(rovai_core::steer::ActiveInputNotAccepted.into());
            }
            Err(error)
                if kiro
                    && error
                        .downcast_ref::<AcpRpcError>()
                        .is_some_and(|e| e.code == Some(-32601)) =>
            {
                return Err(rovai_core::steer::ActiveInputNotAccepted.into());
            }
            Err(error)
                if self.adapter_kind() == AdapterKind::ZcodeApp
                    && error
                        .downcast_ref::<AcpRpcError>()
                        .is_some_and(|e| e.code == Some(-32015)) =>
            {
                return Err(rovai_core::steer::ActiveInputNotAccepted.into());
            }
            result => result?,
        };
        if matches!(
            self.adapter_kind(),
            AdapterKind::HermesCli | AdapterKind::KiloCli | AdapterKind::AntigravityApp
        ) && result["stopReason"] != "end_turn"
        {
            bail!("ACP did not confirm the supplemental prompt");
        }
        if self.adapter_kind() == AdapterKind::MinimaxCodeCli
            && (result["mode"] != "steered" || result["turnId"].as_str().is_none_or(str::is_empty))
        {
            bail!("MiniMax Code did not confirm active Turn steering");
        }
        if self.adapter_kind() == AdapterKind::GooseCli {
            let receipt = (|| {
                ensure!(
                    result["runId"].as_str() == native_request.as_deref(),
                    "Goose steer returned a different native Run"
                );
                result["messageId"]
                    .as_str()
                    .filter(|id| !id.is_empty())
                    .map(str::to_owned)
                    .context("Goose steer receipt missing messageId")
            })();
            if receipt.is_err() {
                self.host.retire_after_steer.store(true, Ordering::Release);
            }
            return receipt;
        }
        if self.adapter_kind() == AdapterKind::ZcodeApp {
            if result["inputId"] != input_id || result["accepted"] != true {
                bail!("ZCode did not confirm steering queue admission");
            }
            return Ok(input_id.to_string());
        }
        if self.adapter_kind() == AdapterKind::CodebuddyCli
            && !codebuddy_legacy
            && result["steered"] == false
        {
            // A correlated explicit rejection remains not-accepted even when
            // the original Prompt completes before this response is observed.
            return Err(rovai_core::steer::ActiveInputNotAccepted.into());
        }
        // Kiro merges queued notification bodies when inputs arrive together.
        // The correlated RPC receipt is per request; notifications are not.
        if kiro && result["queued"] != true {
            bail!("Kiro did not confirm its steering queue");
        }
        if self.adapter_kind() == AdapterKind::GrokBuild
            && result.pointer("/result/status").and_then(Value::as_str) != Some("queued")
        {
            bail!("Grok did not confirm its interjection queue");
        }
        if self.adapter_kind() == AdapterKind::TraeCnCli && result["outcome"] != "injected" {
            bail!("TRAE did not confirm active input injection");
        }
        if opencode {
            if opencode_steer_rejected(&result) {
                return Err(rovai_core::steer::ActiveInputNotAccepted.into());
            }
            if result["outcome"] != "injected" {
                bail!("OpenCode did not confirm active input injection");
            }
        }
        if self.adapter_kind() == AdapterKind::CodebuddyCli {
            if codebuddy_legacy {
                if result["stopReason"] != "end_turn" {
                    bail!("CodeBuddy did not confirm the supplemental prompt");
                }
            } else {
                if result["steered"] != true
                    || native_request
                        .as_deref()
                        .is_none_or(|expected| result["ownerRequestId"] != expected)
                {
                    bail!("CodeBuddy did not confirm the targeted steering queue");
                }
            }
        }
        Ok(acp_prompt_id(&self.host.host_instance_id, id))
    }

    async fn finish_opencode_steering(&self) {
        if self.adapter_kind() != AdapterKind::OpencodeCli {
            return;
        }
        let Some(session) = self.session_id().await else {
            return;
        };
        loop {
            let changed = self.host.opencode_steering_changed.notified();
            tokio::pin!(changed);
            changed.as_mut().enable();
            let prompt = {
                let routes = self.host.routes.read().await;
                let Some(route) = routes.get(&session) else {
                    return;
                };
                if route.owner != self.owner || route.client_terminal_create_cancelled {
                    return;
                }
                let AcpSessionPhase::PromptCompleted(prompt) = &route.phase else {
                    return;
                };
                prompt.prompt_id.clone()
            };
            let deadline = self
                .host
                .pending
                .lock()
                .await
                .values()
                .filter_map(|pending| {
                    let PendingRpc::Response {
                        steer_target: Some(target),
                        ..
                    } = pending
                    else {
                        return None;
                    };
                    (target.owner == self.owner
                        && target.session_id == session
                        && target.prompt_id == prompt)
                        .then_some(target.opencode_deadline)
                        .flatten()
                })
                .max();
            let Some(deadline) = deadline else { return };
            if !self.host.is_alive() || tokio::time::timeout_at(deadline, changed).await.is_err() {
                return;
            }
        }
    }

    pub async fn install_compaction_observer(&self, lease: CompactionObserverLease) -> Result<()> {
        let session_id = self
            .session_id()
            .await
            .context("ACP Session is not ready for Compaction Observer establishment")?;
        if lease.native_session_id != session_id {
            bail!("Compaction Observer Lease targets another ACP Session");
        }
        self.host.install_compaction_observer(lease).await
    }

    pub async fn arm_grok_auto_compact_for_acceptance_if_requested(&self) -> Result<bool> {
        if self.host.adapter_kind != AdapterKind::GrokBuild
            || std::env::var("ROVAI_INTERNAL_GROK_COMPACTION_ACCEPTANCE").as_deref() != Ok("1")
            || self
                .host
                .grok_acceptance_auto_compact_armed
                .swap(true, Ordering::AcqRel)
        {
            return Ok(false);
        }
        let session_id = self
            .session_id()
            .await
            .context("Grok Session is not ready for compaction acceptance arming")?;
        self.host
            .rpc_with_timeout(
                "_x.ai/debug/arm_auto_compact",
                json!({"sessionId": session_id}),
                Duration::from_secs(30),
            )
            .await
            .context("Grok compaction acceptance arming failed")?;
        Ok(true)
    }

    pub async fn cancel_until(&self, deadline: tokio::time::Instant) -> Result<()> {
        tokio::time::timeout_at(deadline, async {
            let session_id = self
                .session_id()
                .await
                .context("ACP Session is not ready")?;
            {
                let mut child = self.host.child.lock().await;
                self.host.capture_native_descendants(&mut child)?;
            }
            self.host
                .fence_client_terminal_create(&session_id, &self.owner)
                .await;
            let cancellation = self
                .host
                .notify("session/cancel", json!({"sessionId": &session_id}))
                .await;
            self.host
                .release_client_terminals_for_session(&session_id, &self.owner)
                .await;
            if cancellation.is_ok()
                && !matches!(
                    self.adapter_kind(),
                    AdapterKind::ZcodeApp | AdapterKind::HermesCli
                )
            {
                // Native turn and snapshot finalizers share the cleanup owner's deadline.
                loop {
                    ensure!(self.host.is_alive(), "ACP Host exited during cancellation");
                    let active = {
                        let routes = self.host.routes.read().await;
                        let route = routes
                            .get(&session_id)
                            .filter(|route| route.owner == self.owner)
                            .context("ACP cancellation lost its Session route")?;
                        if let Some(cancelled_at) = route.antigravity_cancelled_at {
                            // AGY writes background task cancellation to disk after its terminal.
                            let reap_after =
                                deadline.min(cancelled_at + Duration::from_millis(1500));
                            if tokio::time::Instant::now() < reap_after {
                                drop(routes);
                                tokio::time::sleep_until(reap_after).await;
                                continue;
                            }
                        }
                        match &route.phase {
                            AcpSessionPhase::PromptActive(_) => true,
                            AcpSessionPhase::PromptCompleted(prompt) => {
                                ensure!(
                                    prompt
                                        .prompt_progress
                                        .original_terminal
                                        .as_ref()
                                        .is_some_and(|(_, message)| matches!(
                                            message["result"]["stopReason"].as_str(),
                                            Some("end_turn" | "cancelled")
                                        )),
                                    "ACP cancellation ended without a confirmed native terminal"
                                );
                                false
                            }
                            AcpSessionPhase::Ready => false,
                            _ => bail!("ACP cancellation Session is not settled"),
                        }
                    };
                    let pending =
                        self.host
                            .pending
                            .lock()
                            .await
                            .values()
                            .any(|request| match request {
                                PendingRpc::Prompt { owner, .. } => owner == &self.owner,
                                PendingRpc::Response {
                                    steer_target: Some(target),
                                    ..
                                } => target.owner == self.owner,
                                _ => false,
                            });
                    if !active && !pending {
                        break;
                    }
                    tokio::time::sleep(Duration::from_millis(10)).await;
                }
            }
            cancellation
        })
        .await
        .context("ACP cancellation deadline expired")?
    }

    pub(crate) fn preserve_zcode_host_after_cancel(&self) -> bool {
        // A Linux shell can put foreground descendants in another process group.
        // Native stop acknowledgement alone cannot prove that they exited. With
        // no retained background work, close this Host using the captured pidfds.
        // Hosts with older Session tasks keep the existing scoped cancellation.
        !self.host.retire_after_steer.load(Ordering::Acquire)
            && (!cfg!(target_os = "linux") || self.host.has_zcode_background_tasks())
    }

    pub async fn confirm_zcode_cancelled(&self) -> bool {
        if self.host.adapter_kind != AdapterKind::ZcodeApp {
            return false;
        }
        let Some(session_id) = self.session_id().await else {
            return false;
        };
        let result = timeout(Duration::from_secs(3), async {
            self.host
                .rpc("_zcode/cancelFence", json!({"sessionId":session_id}))
                .await?;
            while !self.host.is_quiescent().await {
                tokio::time::sleep(Duration::from_millis(10)).await;
            }
            Ok::<_, anyhow::Error>(())
        })
        .await;
        match result {
            Ok(Ok(())) => true,
            other => {
                self.host.send_host_diagnostic(format!(
                    "ZCode current-input cancellation remains unconfirmed: {other:?}"
                ));
                false
            }
        }
    }

    pub async fn respond(&self, id: Value, result: Value) -> Result<()> {
        self.host
            .send(json!({"jsonrpc": "2.0", "id": id, "result": result}))
            .await
    }

    pub async fn cancel_questionnaire_request(
        &self,
        native_prompt_id: &str,
        request_id: Value,
        kind: AcpPermissionRequestKind,
    ) -> Result<()> {
        {
            let mut observation = self.active_observation.lock().await;
            let observation = observation
                .as_mut()
                .filter(|observation| observation.prompt_id == native_prompt_id)
                .context("ACP questionnaire targeted a stale Prompt")?;
            if !observation
                .questionnaire_request_ids
                .insert(canonical_json_digest(&request_id)?)
            {
                return Ok(());
            }
        }
        // This is a client capability limit, never a user answer or refusal.
        eprintln!("ACP native questionnaire cancelled by unsupported client: {kind:?}");
        self.respond(request_id, json!({"outcome": {"outcome": "cancelled"}}))
            .await
    }

    pub async fn respond_error(&self, id: Value, code: i64, message: &str) -> Result<()> {
        self.host
            .send(json!({
                "jsonrpc": "2.0",
                "id": id,
                "error": {"code": code, "message": message}
            }))
            .await
    }

    pub async fn observe_images(
        &self,
        native_prompt_id: &str,
        message: &Value,
    ) -> Option<RuntimeImageObservation> {
        let mut observation = self.active_observation.lock().await;
        let observation = observation.as_mut()?;
        if observation.prompt_id != native_prompt_id {
            return None;
        }
        observation.images.observe(self.host.adapter_kind, message)
    }

    /// Enrich only execution display facts inside the existing Prompt fence.
    pub async fn execution_display_params(&self, prompt: &str, params: &Value) -> Option<Value> {
        let mut observation = self.active_observation.lock().await;
        let observation = observation
            .as_mut()
            .filter(|state| state.prompt_id == prompt)?;
        observation
            .execution_display
            .observe(self.adapter_kind(), prompt, params)
    }

    pub async fn observe_message(
        &self,
        native_prompt_id: &str,
        method: &str,
        params: &Value,
    ) -> Result<ObservedAcpMessage> {
        let mut observation = self.active_observation.lock().await;
        let observation = observation
            .as_mut()
            .context("ACP event arrived without an active Prompt observation")?;
        if observation.prompt_id != native_prompt_id {
            bail!("ACP event targeted a stale Prompt observation");
        }
        if method == "session/request_permission" {
            observation.assistant_suffix.observe_tool_activity();
            return Ok(ObservedAcpMessage::default());
        }
        if method != "session/update" {
            return Ok(ObservedAcpMessage::default());
        }
        let Some(update) = params.get("update") else {
            return Ok(ObservedAcpMessage::default());
        };
        let session_update = update.get("sessionUpdate").and_then(Value::as_str);
        if self.host.adapter_kind == AdapterKind::MinimaxCodeCli
            && matches!(
                session_update,
                Some("agent_message_chunk" | "agent_thought_chunk")
            )
            && let Some(id) = update.get("messageId").and_then(Value::as_str)
            && !id.is_empty()
            && id.len() <= 256
            && observation.native_usage_message_ids.len() < 8192
        {
            observation.native_usage_message_ids.insert(id.to_string());
        }
        if self.host.adapter_kind == AdapterKind::MinimaxCodeCli
            && matches!(session_update, Some("tool_call" | "tool_call_update"))
            && let Some(id) = update.get("toolCallId").and_then(Value::as_str)
            && !id.is_empty()
            && id.len() <= 256
            && observation.native_usage_tool_call_ids.len() < 8192
        {
            observation
                .native_usage_tool_call_ids
                .insert(id.to_string());
        }
        if self.host.adapter_kind == AdapterKind::MinimaxCodeCli
            && matches!(session_update, Some("tool_call" | "tool_call_update"))
            && matches!(
                update.get("name").and_then(Value::as_str),
                Some("ask_user" | "request_feature_enable")
            )
        {
            self.host.send_host_diagnostic(
                "MiniMax native questionnaire has no supported user interface".to_string(),
            );
        }
        if session_update == Some("agent_message_chunk")
            && crate::runtime::is_root_output(params)
            && crate::runtime::is_root_output(update)
            && let Some(text) = update.pointer("/content/text").and_then(Value::as_str)
        {
            let message_id = update
                .get("messageId")
                .or_else(|| update.pointer("/content/messageId"))
                .and_then(Value::as_str)
                .filter(|value| !value.trim().is_empty());
            observation
                .assistant_suffix
                .observe_assistant_chunk(message_id, text);
        }
        if matches!(session_update, Some("tool_call" | "tool_call_update"))
            && crate::runtime::is_root_output(params)
            && crate::runtime::is_root_output(update)
        {
            observation.assistant_suffix.observe_tool_activity();
        }
        if !matches!(session_update, Some("tool_call" | "tool_call_update")) {
            return Ok(ObservedAcpMessage::default());
        }
        let Some(native_item_id) = update.get("toolCallId").and_then(Value::as_str) else {
            return Ok(ObservedAcpMessage::default());
        };
        let terminal = matches!(
            update.get("status").and_then(Value::as_str),
            Some("completed" | "failed")
        );
        let observation_key = if params["runtimeRootOutput"] == false {
            update["operationId"].as_str().unwrap_or(native_item_id)
        } else {
            native_item_id
        };
        let observed = observation
            .observed_tools
            .entry(observation_key.to_string())
            .or_default();
        let tool_description = public_acp_tool_description(
            self.host.adapter_kind,
            update,
            &mut observed.tool_description_kind,
        );
        if let Some(reported_kind) = update.get("kind").and_then(Value::as_str) {
            let raw_input = update.get("rawInput").cloned().unwrap_or_else(|| json!({}));
            let incoming_kind =
                effective_action_kind(self.host.adapter_kind, reported_kind, &raw_input);
            if observed
                .native_kind
                .as_deref()
                .is_none_or(|existing| existing == "other")
            {
                observed.native_kind = Some(incoming_kind.to_string());
            }
        } else if public_acp_shell_command(self.host.adapter_kind, update.get("rawInput")).is_some()
        {
            observed.native_kind = Some("execute".to_string());
        }
        if let Some(raw_input) = update.get("rawInput").filter(|value| !value.is_null()) {
            observed.raw_input = Some(raw_input.clone());
        }
        if let Some(meta) = update
            .get("_meta")
            .or_else(|| update.get("meta"))
            .filter(|value| !value.is_null())
        {
            observed.stable_meta = Some(meta.clone());
        }
        if let Some(locations) = update
            .get("locations")
            .filter(|value| !value.is_null())
            .filter(|value| value.as_array().is_none_or(|items| !items.is_empty()))
        {
            // Several ACP runtimes omit (or explicitly empty) locations in the
            // terminal update after reporting the exact target on the started
            // update. Keep that same-ToolCall location as cumulative evidence.
            observed.locations = Some(locations.clone());
        }
        if update.get("content").is_some() {
            observed.public_file_changes = public_acp_file_changes(update.get("content"));
        }
        if update.get("rawInput").is_some() || update.get("locations").is_some() {
            observed.observation_digest = Some(canonical_json_digest(&json!({
                "nativeItemId": native_item_id,
                "nativeKind": observed.native_kind.as_deref(),
                "rawInput": update.get("rawInput"),
                "meta": update.get("_meta").or_else(|| update.get("meta")),
                "locations": update.get("locations"),
            }))?);
        }
        let completion = if terminal {
            let observed = observation
                .observed_tools
                .remove(observation_key)
                .unwrap_or_default();
            completed_action(self.host.adapter_kind, params)?
                .map(|completion| {
                    reconcile_completed_action(self.host.adapter_kind, update, observed, completion)
                })
                .transpose()?
        } else {
            None
        };
        Ok(ObservedAcpMessage {
            completion,
            tool_description,
        })
    }

    pub(crate) async fn observe_copilot_session_error(&self, prompt_id: &str, params: &Value) {
        if let Some(observation) = self.active_observation.lock().await.as_mut() {
            observation
                .record_copilot_session_error(prompt_id, params, |text| self.redact_text(text));
        }
    }

    pub(crate) async fn prompt_output(&self, native_prompt_id: &str) -> AcpPromptOutput {
        let observation = self.active_observation.lock().await;
        let Some(observation) = observation
            .as_ref()
            .filter(|observation| observation.prompt_id == native_prompt_id)
        else {
            return AcpPromptOutput::default();
        };
        AcpPromptOutput {
            final_message: observation
                .assistant_suffix
                .candidate()
                .map(|text| self.redact_text(&text)),
            copilot_session_error: observation.copilot_session_error.clone(),
        }
    }

    pub async fn missing_send_recovery_candidate(&self, native_prompt_id: &str) -> Option<String> {
        let candidate = self
            .active_observation
            .lock()
            .await
            .as_ref()
            .filter(|observation| observation.prompt_id == native_prompt_id)
            .and_then(|observation| observation.assistant_suffix.candidate());
        candidate
            .filter(|text| !text.is_empty())
            .map(|text| self.redact_text(&text))
    }

    pub async fn session_id(&self) -> Option<String> {
        self.session_id.read().await.clone()
    }

    pub async fn prompt_id(&self) -> Option<String> {
        let session_id = self.session_id().await?;
        self.host.active_prompt(&session_id, &self.owner).await
    }

    pub async fn matches_prompt_fence(
        &self,
        native_session_id: &str,
        native_prompt_id: &str,
        delivery_id: &str,
    ) -> bool {
        if self.session_id().await.as_deref() != Some(native_session_id) {
            return false;
        }
        if !self
            .host
            .matches_prompt_fence(
                native_session_id,
                &self.owner,
                native_prompt_id,
                delivery_id,
            )
            .await
        {
            return false;
        }
        self.active_observation
            .lock()
            .await
            .as_ref()
            .is_some_and(|observation| {
                observation.prompt_id == native_prompt_id && observation.delivery_id == delivery_id
            })
    }

    pub async fn observed_tool_context(
        &self,
        native_prompt_id: &str,
        native_item_id: &str,
    ) -> Option<ObservedAcpToolContext> {
        self.active_observation
            .lock()
            .await
            .as_ref()
            .filter(|observation| observation.prompt_id == native_prompt_id)
            .and_then(|observation| {
                let key = observation
                    .execution_display
                    .unique_call_id(native_item_id)?;
                observation
                    .observed_tools
                    .get(key)
                    .or_else(|| observation.observed_tools.get(native_item_id))
            })
            .map(|observed| ObservedAcpToolContext {
                native_kind: observed.native_kind.clone(),
                raw_input: observed.raw_input.clone(),
                stable_meta: observed.stable_meta.clone(),
                locations: observed.locations.clone(),
            })
    }

    pub fn host_instance_id(&self) -> &str {
        &self.host.host_instance_id
    }

    pub(crate) fn builtin_tool_process_config(&self) -> Option<&BuiltinToolProcessConfig> {
        self.host.builtin_tool_process_config()
    }

    pub fn adapter_kind(&self) -> AdapterKind {
        self.host.adapter_kind
    }

    pub fn launch_runtime(&self) -> &FrozenAgentRuntimeConfig {
        &self.host.launch_runtime
    }

    pub fn reported_version(&self) -> Option<&str> {
        self.host.launch_runtime.reported_version.as_deref()
    }

    pub fn execution_epoch(&self) -> i64 {
        self.owner.execution_epoch
    }

    pub(crate) async fn native_usage_selected(&self) -> bool {
        match self.adapter_kind() {
            AdapterKind::CodebuddyCli
            | AdapterKind::KimiCodeCli
            | AdapterKind::MinimaxCodeCli
            | AdapterKind::QoderCli
            | AdapterKind::TraeCnCli
            | AdapterKind::KiloCli => true,
            AdapterKind::OpencodeCli => {
                crate::opencode_compat::Generation::from_version(
                    self.host.launch_runtime.reported_version.as_deref(),
                ) != Some(crate::opencode_compat::Generation::V2)
            }
            _ => false,
        }
    }

    pub(crate) async fn observed_context_window(&self) -> Option<i64> {
        let model = self.observed_model_id().await?;
        match self.adapter_kind() {
            AdapterKind::GrokBuild => self.host.grok_context_windows.get(&model).copied(),
            AdapterKind::KiroCli => {
                let session = self.session_id().await?;
                let workspace = self.execution_root.clone();
                let root = crate::native_usage::kiro_session_root()?;
                tokio::task::spawn_blocking(move || {
                    crate::native_usage::kiro_context_window(&root, &workspace, &session, &model)
                })
                .await
                .ok()
                .flatten()
            }
            _ => None,
        }
    }

    pub(crate) async fn native_usage_tail(&self, prompt_id: &str) -> Option<NativeUsageReader> {
        if self.adapter_kind() != AdapterKind::MinimaxCodeCli {
            return None;
        }
        let (ids, tool_call_ids) = {
            let observation = self.active_observation.lock().await;
            let observation = observation
                .as_ref()
                .filter(|observation| observation.prompt_id == prompt_id)?;
            (
                observation.native_usage_message_ids.clone(),
                observation.native_usage_tool_call_ids.clone(),
            )
        };
        let reader = self.native_usage.lock().await.clone()?;
        // Never wait for an active disk read or baseline on the terminal route.
        reader.try_lock().ok()?.minimax_tail(ids, tool_call_ids)
    }

    pub(crate) async fn poll_native_usage(&self) -> Vec<NativeUsageObservation> {
        if self.adapter_kind() == AdapterKind::ClineCli {
            let Some(session) = self.session_id().await else {
                return Vec::new();
            };
            return self.host.poll_cline_usage(&session, &self.owner).await;
        }
        let Some(reader) = self.native_usage.lock().await.clone() else {
            return Vec::new();
        };
        tokio::task::spawn_blocking(move || {
            reader
                .lock()
                .map(|mut reader| reader.poll())
                .unwrap_or_default()
        })
        .await
        .unwrap_or_default()
    }

    pub async fn read_text_file(&self, params: &Value) -> Result<Value> {
        let path = params
            .get("path")
            .and_then(Value::as_str)
            .context("fs/read_text_file has no path")?;
        let path = client_filesystem_path(&self.execution_root, path);
        let content = std::fs::read_to_string(&path)
            .with_context(|| format!("failed to read {}", path.display()))?;
        Ok(json!({"content": content}))
    }

    pub async fn write_text_file(&self, params: &Value) -> Result<Value> {
        let path = params
            .get("path")
            .and_then(Value::as_str)
            .context("fs/write_text_file has no path")?;
        let content = params
            .get("content")
            .and_then(Value::as_str)
            .context("fs/write_text_file has no content")?;
        let path = client_filesystem_path(&self.execution_root, path);
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::write(&path, content)
            .with_context(|| format!("failed to write {}", path.display()))?;
        Ok(json!({}))
    }

    pub(crate) async fn detach(&self) {
        *self.active_observation.lock().await = None;
        if let Some(session_id) = self.session_id().await {
            self.host.unbind_session(&session_id, &self.owner).await;
        }
    }

    pub(crate) async fn detach_and_flush_ingress(&self) -> bool {
        *self.active_observation.lock().await = None;
        let session_id = self.session_id().await;
        self.host
            .unbind_session_and_flush_ingress(session_id.as_deref(), &self.owner)
            .await
    }
}

fn codebuddy_context_model(session: &Value) -> Option<NativeContextModel> {
    let model_id = acp_runtime_model_id_from_session(session)?;
    let window_tokens = session
        .pointer("/models/availableModels")
        .and_then(Value::as_array)
        .and_then(|models| models.iter().find(|model| model["modelId"] == model_id))
        .and_then(|model| model.pointer("/_meta/maxInputTokens"))
        .and_then(Value::as_i64)
        .filter(|n| *n > 0 && *n <= 9_007_199_254_740_991);
    Some(NativeContextModel {
        model_id,
        window_tokens,
    })
}

/// Query the effective native catalog once for this prompt. No model request,
/// guessed alias/window, persistent catalog or recurring polling is involved.
async fn trae_context_model(
    executable: &Path,
    workspace: &Path,
    model_id: String,
) -> NativeContextModel {
    use crate::runtime_probe_process::{ProbeCommandLimits, run_bounded_command};
    let mut command = Command::new(executable);
    rovai_core::runtime_discovery::configure_runtime_command(AdapterKind::TraeCnCli, &mut command);
    command.current_dir(workspace).args([
        "--config",
        "disable_auto_upgrade=true",
        "models",
        "--json",
    ]);
    let window_tokens = match run_bounded_command(
        &mut command,
        ProbeCommandLimits::new(Duration::from_secs(2)),
    )
    .await
    {
        Ok(output) if output.status.success() && !output.stdout.truncated => {
            trae_catalog_window(&output.stdout.bytes, &model_id)
        }
        _ => None,
    };
    NativeContextModel {
        model_id,
        window_tokens,
    }
}

fn trae_catalog_window(bytes: &[u8], selected: &str) -> Option<i64> {
    #[derive(serde::Deserialize)]
    struct ModelWindow {
        name: String,
        context_window: Option<i64>,
    }
    let models: Vec<ModelWindow> = serde_json::from_slice(bytes).ok()?;
    let mut matches = models.iter().filter(|model| model.name == selected);
    let window = matches.next()?.context_window?;
    (matches.next().is_none() && window > 0 && window <= 9_007_199_254_740_991).then_some(window)
}

pub struct AcpCliRuntimeAdapter {
    kind: AdapterKind,
    runtimes: Mutex<HashMap<String, Arc<AcpRuntime>>>,
    incoming: mpsc::UnboundedSender<AcpIncoming>,
    private_runtime_dir: PathBuf,
    fleet: Arc<AgentRuntimeFleetManager>,
    compaction_detector_policy: CompactionDetectorPolicy,
}

impl AcpCliRuntimeAdapter {
    #[cfg(all(test, feature = "extended-tests"))]
    pub fn new(
        kind: AdapterKind,
        incoming: mpsc::UnboundedSender<AcpIncoming>,
        private_runtime_dir: PathBuf,
        fleet: Arc<AgentRuntimeFleetManager>,
        compaction_detector_policy: CompactionDetectorPolicy,
    ) -> Result<Self> {
        let adapter = Self::deferred(
            kind,
            incoming,
            private_runtime_dir,
            fleet,
            compaction_detector_policy,
        );
        adapter.initialize_storage()?;
        Ok(adapter)
    }

    pub fn deferred(
        kind: AdapterKind,
        incoming: mpsc::UnboundedSender<AcpIncoming>,
        private_runtime_dir: PathBuf,
        fleet: Arc<AgentRuntimeFleetManager>,
        compaction_detector_policy: CompactionDetectorPolicy,
    ) -> Self {
        Self {
            kind,
            runtimes: Mutex::new(HashMap::new()),
            incoming,
            private_runtime_dir,
            fleet,
            compaction_detector_policy,
        }
    }

    pub fn initialize_storage(&self) -> Result<()> {
        let kind = self.kind;
        if !launchable_acp_adapter(kind) {
            bail!("{} is not a launchable ACP Adapter", kind.as_str());
        }
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn ensure_agent_run_runtime<F, Fut>(
        &self,
        agent_run_id: &str,
        execution_epoch: i64,
        camp_id: &str,
        agent_id: &str,
        native_binding_id: &str,
        workspace: &AgentRunWorkspace,
        permission_semantics: PermissionSemantics,
        frozen_runtime: &FrozenAgentRuntimeConfig,
        builtin_tool_factory: &BuiltinToolProcessConfigFactory,
        external_mcp_servers: &BTreeMap<String, McpServerDefinition>,
        mcp_projection_digest: &str,
        attachment_access_root: &Path,
        runtime_compatibility_digest: &Option<String>,
        startup_bootstrap: Option<&str>,
        prepare_cold: F,
    ) -> Result<Arc<AcpRuntime>>
    where
        F: FnOnce(FrozenAgentRuntimeConfig) -> Fut + Send + 'static,
        Fut: std::future::Future<Output = Result<FrozenAgentRuntimeConfig>> + Send + 'static,
    {
        if frozen_runtime.adapter_kind != self.kind {
            bail!("ACP Runtime received an AgentRun for another Adapter");
        }
        // Native mode/config RPCs are reapplied for each frozen Run even when
        // Fleet reuses a Host launched under a previous member configuration.
        let session_permissions = AcpSessionPermissions::from_frozen(frozen_runtime)?;
        let execution_root = PathBuf::from(&workspace.execution_root).canonicalize()?;
        let (compatibility, mcp_projection_digest) = if matches!(
            self.kind,
            AdapterKind::CommandCodeCli | AdapterKind::HermesCli
        ) {
            anyhow::ensure!(
                runtime_compatibility_digest.is_none(),
                "This Runtime uses Native Binding identity"
            );
            (
                RuntimeCompatibilityKey::native_binding(
                    camp_id,
                    agent_id,
                    native_binding_id,
                    execution_root.clone(),
                ),
                None,
            )
        } else {
            (
                RuntimeCompatibilityKey::member_session(
                    camp_id,
                    agent_id,
                    Some(native_binding_id),
                    runtime_compatibility_digest
                        .as_deref()
                        .context("ACP compatibility digest missing")?,
                ),
                Some(mcp_projection_digest.to_owned()),
            )
        };
        let existing = { self.runtimes.lock().await.get(agent_run_id).cloned() };
        if let Some(existing) = existing {
            if existing.execution_epoch() == execution_epoch
                && existing.host.is_alive()
                && existing
                    .compatibility
                    .is_process_compatible_with(&compatibility)
                && mcp_projection_digest
                    .as_ref()
                    .is_none_or(|digest| existing.mcp_projection_digest.as_ref() == Some(digest))
                && existing.attachment_access_root.as_deref() == Some(attachment_access_root)
            {
                return Ok(existing);
            }
            let old_epoch = existing.execution_epoch();
            existing.detach().await;
            self.runtimes.lock().await.remove(agent_run_id);
            self.fleet
                .release(agent_run_id, old_epoch, FleetReleaseDisposition::Stop)
                .await;
        }
        let spawn_execution_root = execution_root.clone();
        let spawn_workspace = workspace.clone();
        let mut spawn_frozen_runtime = frozen_runtime.clone();
        let spawn_environment_source = rovai_core::member_environment::launch_source();
        let spawn_builtin_tool_factory = if self.kind == AdapterKind::HermesCli {
            builtin_tool_factory.clone().without_context_file()
        } else {
            builtin_tool_factory.clone()
        };
        let spawn_external_mcp_servers = external_mcp_servers.clone();
        let spawn_attachment_access_root = attachment_access_root.to_path_buf();
        let spawn_private_runtime_dir = self.private_runtime_dir.clone();
        let spawn_startup_bootstrap = startup_bootstrap.map(str::to_owned);
        let spawn_incoming = self.incoming.clone();
        let spawn_compaction_policy = self.compaction_detector_policy;
        if matches!(
            self.kind,
            AdapterKind::DeepseekHarness | AdapterKind::KiloCli | AdapterKind::GooseCli
        ) {
            // Retire obsolete Hosts in this Binding before exact resume.
            // DSH also holds a native lock while its previous Host owns the Session.
            // an active Host retires at its normal Run boundary, and the
            // replacement waits for that reap before it starts.
            self.fleet
                .retire_incompatible_hosts(self.kind, &compatibility)
                .await?;
        }
        let fleet_lease = self
            .fleet
            .acquire(
                FleetAcquireRequest {
                    agent_run_id: agent_run_id.to_string(),
                    execution_epoch,
                    adapter_kind: self.kind,
                    compatibility: compatibility.clone(),
                },
                move || async move {
                    spawn_frozen_runtime = prepare_cold(spawn_frozen_runtime).await?;
                    spawn_frozen_runtime.environment =
                        rovai_core::member_environment::resolve_for_launch(
                            spawn_environment_source,
                            spawn_frozen_runtime.environment,
                        )
                        .await?;
                    if spawn_frozen_runtime
                        .environment
                        .as_ref()
                        .is_some_and(|env| env.has_overlay())
                    {
                        spawn_frozen_runtime.custom_api = None;
                    }
                    let host = AcpHost::spawn(
                        &spawn_execution_root,
                        &spawn_workspace,
                        permission_semantics,
                        &spawn_frozen_runtime,
                        spawn_incoming,
                        Some(spawn_builtin_tool_factory.create()?),
                        spawn_compaction_policy,
                        true,
                        &spawn_external_mcp_servers,
                        &spawn_private_runtime_dir,
                        Some(&spawn_attachment_access_root),
                        spawn_startup_bootstrap.as_deref(),
                    )
                    .await?;
                    Ok(RuntimeProcessHost::Acp(host))
                },
            )
            .await?;
        let _process_id = &fleet_lease.process_id;
        let _residency = fleet_lease.residency;
        let host = fleet_lease.host.into_acp()?;
        let runtime = AcpRuntime::from_host(
            AcpRuntimeOwner {
                agent_run_id: agent_run_id.to_string(),
                execution_epoch,
            },
            host,
            compatibility,
            mcp_projection_digest,
            execution_root,
            Some(attachment_access_root.to_path_buf()),
            if permission_semantics == PermissionSemantics::CoreEnforcedV1 {
                workspace.access.clone()
            } else {
                "runtime_managed".to_string()
            },
            session_permissions,
            frozen_runtime.model.dsh_source,
        );
        self.runtimes
            .lock()
            .await
            .insert(agent_run_id.to_string(), runtime.clone());
        Ok(runtime)
    }

    pub async fn get_agent_run(
        &self,
        agent_run_id: &str,
        execution_epoch: i64,
    ) -> Option<Arc<AcpRuntime>> {
        self.runtimes
            .lock()
            .await
            .get(agent_run_id)
            .filter(|runtime| runtime.execution_epoch() == execution_epoch)
            .cloned()
    }

    pub(crate) async fn native_usage_runs(&self) -> Vec<(String, i64, Arc<AcpRuntime>)> {
        if !matches!(
            self.kind,
            AdapterKind::CodebuddyCli
                | AdapterKind::ClineCli
                | AdapterKind::KimiCodeCli
                | AdapterKind::MinimaxCodeCli
                | AdapterKind::OpencodeCli
                | AdapterKind::KiloCli
                | AdapterKind::QoderCli
                | AdapterKind::TraeCnCli
        ) {
            return Vec::new();
        }
        self.runtimes
            .lock()
            .await
            .iter()
            .map(|(id, runtime)| (id.clone(), runtime.execution_epoch(), runtime.clone()))
            .collect()
    }

    pub async fn get_agent_run_on_host(
        &self,
        host_instance_id: &str,
        agent_run_id: &str,
        execution_epoch: i64,
    ) -> Option<Arc<AcpRuntime>> {
        self.runtimes
            .lock()
            .await
            .get(agent_run_id)
            .filter(|runtime| {
                runtime.execution_epoch() == execution_epoch
                    && runtime.host_instance_id() == host_instance_id
            })
            .cloned()
    }

    pub async fn forget_agent_run(&self, agent_run_id: &str, execution_epoch: i64) -> bool {
        let runtime = {
            let mut runtimes = self.runtimes.lock().await;
            if runtimes
                .get(agent_run_id)
                .is_some_and(|runtime| runtime.execution_epoch() == execution_epoch)
            {
                runtimes.remove(agent_run_id)
            } else {
                None
            }
        };
        if let Some(runtime) = runtime {
            runtime.detach().await;
        }
        self.fleet
            .release(agent_run_id, execution_epoch, FleetReleaseDisposition::Stop)
            .await
    }

    pub async fn complete_agent_run(
        &self,
        agent_run_id: &str,
        execution_epoch: i64,
    ) -> FleetReleaseOutcome {
        let runtime = {
            let mut runtimes = self.runtimes.lock().await;
            if runtimes
                .get(agent_run_id)
                .is_some_and(|runtime| runtime.execution_epoch() == execution_epoch)
            {
                runtimes.remove(agent_run_id)
            } else {
                None
            }
        };
        if let Some(runtime) = runtime {
            runtime.detach().await;
        }
        self.fleet
            .release_with_outcome(
                agent_run_id,
                execution_epoch,
                completed_run_release_disposition(self.kind),
            )
            .await
    }

    pub async fn prepare_agent_run_terminal_visibility(
        &self,
        agent_run_id: &str,
        execution_epoch: i64,
    ) {
        if self.kind == AdapterKind::OpencodeCli
            && let Some(runtime) = self.get_agent_run(agent_run_id, execution_epoch).await
        {
            // PromptCompleted already closes Steer admission. Preserve the
            // reader's terminal/receipt order before retiring this Host, using
            // only the outstanding requests' original deadlines. Stop bypasses
            // this wait and wakes it through the existing cancellation fence.
            runtime.finish_opencode_steering().await;
        }
        // Publish a quiescent Host before the durable terminal lets a successor
        // Run compete for it. Besides Kiro's process-scoped Session lock, warm
        // ACP Hosts retain a PromptCompleted route until detach; exposing the
        // terminal first can therefore race the successor into "active prompt".
        // complete_agent_run is idempotent, so common post-terminal cleanup is
        // still safe.
        self.complete_agent_run(agent_run_id, execution_epoch).await;
    }

    pub async fn shutdown_all(&self) {
        let runtimes = self
            .runtimes
            .lock()
            .await
            .drain()
            .map(|(_, runtime)| runtime)
            .collect::<Vec<_>>();
        for runtime in runtimes {
            runtime.detach().await;
        }
    }
}

fn completed_run_release_disposition(adapter_kind: AdapterKind) -> FleetReleaseDisposition {
    if matches!(
        adapter_kind,
        AdapterKind::KiroCli
            | AdapterKind::CursorAgent
            | AdapterKind::HermesCli
            | AdapterKind::AntigravityApp
    ) {
        // Antigravity keeps native background capabilities. Reap this Run's
        // worker before giving a successor its own exact Session lease.
        // Kiro keeps a Native Session locked for the lifetime of its ACP
        // process. Cursor Host reuse remains outside the current contract.
        // Hermes closes only its ACP client after each Run. Its shared native
        // Gateway and original Session retain their own lifecycle.
        FleetReleaseDisposition::Stop
    } else {
        FleetReleaseDisposition::Reusable
    }
}

pub(crate) fn runtime_compatibility_digest(
    frozen_runtime: &FrozenAgentRuntimeConfig,
    workspace: &AgentRunWorkspace,
    permission_semantics: PermissionSemantics,
    external_mcp_servers: &BTreeMap<String, McpServerDefinition>,
    attachment_authorization: &ThreadOutputDirectory,
) -> Result<Option<String>> {
    if matches!(
        frozen_runtime.adapter_kind,
        AdapterKind::CommandCodeCli | AdapterKind::HermesCli
    ) {
        return Ok(None);
    }
    let execution_root = PathBuf::from(&workspace.execution_root)
        .canonicalize()
        .with_context(|| {
            format!(
                "failed to resolve execution root {}",
                workspace.execution_root
            )
        })?;
    // Full frozen config and MCP projection digests carry Run-local audit
    // fields. Resolved servers and Host-scoped settings below are the process
    // inputs. CodeBuddy's explicit model is the one model launch flag.
    let codebuddy_launch_model = (frozen_runtime.adapter_kind == AdapterKind::CodebuddyCli
        && frozen_runtime.model.source != "runtime_default")
        .then_some(frozen_runtime.model.model_id.as_str());
    let is_grok = frozen_runtime.adapter_kind == AdapterKind::GrokBuild;
    let mut compatibility = json!({
        "schemaVersion": if is_grok { 6 } else { 4 },
        "adapterKind": frozen_runtime.adapter_kind,
        "hostConfigDigest": frozen_runtime.host_config_digest,
        "codebuddyLaunchModel": codebuddy_launch_model,
        "executionRoot": execution_root,
        "workspace": workspace,
        "permissionSemantics": permission_semantics,
        "builtinToolContractVersion": BUILTIN_TOOL_CONTRACT_VERSION,
        "externalMcpServers": external_mcp_servers,
        "attachmentOutputRoot": attachment_authorization.output_root,
    });
    if frozen_runtime.adapter_kind == AdapterKind::CopilotCli {
        compatibility["nativeQuestionnairePolicy"] = json!("no-ask-user-v1");
    }
    if matches!(
        frozen_runtime.adapter_kind,
        AdapterKind::CodebuddyCli | AdapterKind::KiloCli
    ) {
        compatibility["nativeBackgroundPolicy"] = json!("disabled-v1");
    }
    if frozen_runtime.adapter_kind == AdapterKind::QoderCli {
        compatibility["nativeBackgroundPolicy"] = json!("agent-sessions-disabled-v1");
    }
    if frozen_runtime.adapter_kind == AdapterKind::QwenCode {
        compatibility["nativeQuestionnairePolicy"] = json!("exclude-ask-user-question-v1");
    }
    if frozen_runtime.adapter_kind == AdapterKind::OpencodeCli {
        compatibility["nativeQuestionnairePolicy"] = json!("deny-question-v1");
    }
    if is_grok {
        let compatibility = compatibility
            .as_object_mut()
            .context("Runtime compatibility payload must be an object")?;
        compatibility.insert(
            "grokNativeConfigurationDigest".to_string(),
            json!(grok_native_configuration_compatibility_digest()?),
        );
        compatibility.insert(
            "grokNativeRulesRevision".to_string(),
            json!(GROK_NATIVE_RULES_REVISION),
        );
    }
    if frozen_runtime.adapter_kind == AdapterKind::DeepseekHarness {
        compatibility["dshNativeConfigurationDigest"] =
            json!(crate::dsh::native_configuration_digest(&execution_root)?);
    }
    if frozen_runtime.adapter_kind == AdapterKind::ClineCli {
        compatibility["clineNativeConfigurationDigest"] =
            json!(crate::cline::runtime_configuration_digest()?);
    }
    if frozen_runtime.adapter_kind == AdapterKind::ZcodeApp {
        compatibility["nativeQuestionnairePolicy"] = json!("deny-ask-user-question-v1");
        compatibility["zcodeNativeConfigurationDigest"] = json!(
            crate::zcode::NativeConfig::host_configuration_digest(&execution_root)?
        );
    }
    canonical_json_digest(&compatibility).map(Some)
}

pub(crate) fn freeze_native_session_compatibility(
    mut frozen_runtime: FrozenAgentRuntimeConfig,
    workspace: &AgentRunWorkspace,
) -> Result<FrozenAgentRuntimeConfig> {
    if frozen_runtime.adapter_kind == AdapterKind::OpencodeCli {
        return crate::opencode_compat::freeze(frozen_runtime, workspace);
    }
    if !matches!(
        frozen_runtime.adapter_kind,
        AdapterKind::TraeCnCli
            | AdapterKind::GrokBuild
            | AdapterKind::ZcodeApp
            | AdapterKind::DeepseekHarness
            | AdapterKind::ClineCli
    ) {
        return Ok(frozen_runtime);
    }
    let adapter_kind = frozen_runtime.adapter_kind;
    let execution_root = PathBuf::from(&workspace.execution_root)
        .canonicalize()
        .with_context(|| {
            format!(
                "failed to resolve {} Native Session workspace {}",
                adapter_kind.as_str(),
                workspace.execution_root
            )
        })?;
    let is_grok = adapter_kind == AdapterKind::GrokBuild;
    let mut compatibility = json!({
        "schemaVersion": 1,
        "adapterKind": frozen_runtime.adapter_kind,
        "installationId": &frozen_runtime.installation_id,
        "protocolVersion": &frozen_runtime.protocol_version,
        "executableFingerprint": &frozen_runtime.executable_fingerprint,
        "hostConfigDigest": &frozen_runtime.host_config_digest,
        "workspace": {
            "executionRoot": execution_root,
            "access": &workspace.access,
            "isolation": &workspace.isolation,
        },
        "model": &frozen_runtime.model,
        "permissions": &frozen_runtime.permissions,
    });
    if adapter_kind == AdapterKind::DeepseekHarness {
        compatibility["dshNativeConfigurationDigest"] =
            json!(crate::dsh::native_configuration_digest(&execution_root)?);
    }
    if adapter_kind == AdapterKind::ClineCli {
        compatibility["clineNativeConfigurationDigest"] =
            json!(crate::cline::runtime_configuration_digest()?);
    }
    if is_grok {
        let compatibility = compatibility
            .as_object_mut()
            .context("Native Session compatibility payload must be an object")?;
        compatibility.insert(
            "grokNativeConfigurationDigest".to_string(),
            json!(grok_native_configuration_compatibility_digest()?),
        );
        compatibility.insert(
            "grokNativeRulesRevision".to_string(),
            json!(GROK_NATIVE_RULES_REVISION),
        );
    }
    if adapter_kind == AdapterKind::ZcodeApp {
        compatibility["zcodeNativeConfigurationDigest"] = json!(
            crate::zcode::NativeConfig::host_configuration_digest(&execution_root)?
        );
    }
    let compatibility_digest = canonical_json_digest(&compatibility)?;
    let compatibility_flow = if is_grok
        || matches!(
            adapter_kind,
            AdapterKind::ZcodeApp | AdapterKind::DeepseekHarness
        ) {
        "resume"
    } else {
        "history-restore"
    };
    let compatibility_key = format!(
        "{}:{compatibility_flow}-v1:{compatibility_digest}",
        adapter_kind.as_str()
    );
    if frozen_runtime.native_session_compatibility_key.as_deref()
        == Some(compatibility_key.as_str())
    {
        return Ok(frozen_runtime);
    }
    frozen_runtime.native_session_compatibility_key = Some(compatibility_key);
    frozen_runtime.config_digest.clear();
    frozen_runtime.config_digest = canonical_json_digest(&serde_json::to_value(&frozen_runtime)?)?;
    Ok(frozen_runtime)
}

/// Between spawn and Host construction this local guard owns both process
/// and materials. Its cleanup task retains both until reaping is confirmed.
struct PreparedAcpProcess {
    config: Option<PreparedPrivateHostConfig>,
    child: Option<ManagedProcess>,
}

impl Drop for PreparedAcpProcess {
    fn drop(&mut self) {
        let Some(mut child) = self.child.take() else {
            return;
        };
        let mut config = self.config.take();
        tokio::spawn(async move {
            #[cfg(target_os = "linux")]
            let captured = child.capture_descendants().is_ok();
            #[cfg(not(target_os = "linux"))]
            let captured = true;
            let terminated = child.force_terminate_tree().is_ok();
            let reaped = matches!(
                timeout(Duration::from_secs(3), child.wait()).await,
                Ok(Ok(_))
            );
            let deadline = tokio::time::Instant::now() + Duration::from_secs(2);
            let confirmed = if captured && terminated && reaped {
                loop {
                    #[cfg(any(target_os = "linux", target_os = "macos"))]
                    let empty = child.captured_tree_is_empty();
                    #[cfg(windows)]
                    let empty = child.tree_is_empty();
                    #[cfg(not(any(target_os = "linux", target_os = "macos", windows)))]
                    let empty = Ok::<bool, std::io::Error>(false);
                    match empty {
                        Ok(true) => break true,
                        Err(_) => break false,
                        Ok(false) if tokio::time::Instant::now() < deadline => {
                            tokio::time::sleep(Duration::from_millis(10)).await
                        }
                        _ => break false,
                    }
                }
            } else {
                false
            };
            if !confirmed {
                eprintln!("acp_startup_cleanup_unconfirmed: retaining Host materials");
            }
            if let Some(config) = config.as_mut() {
                config.preparing = confirmed;
            }
        });
    }
}

#[derive(Debug)]
struct PreparedPrivateHostConfig {
    root: PathBuf,
    preparing: bool,
}

impl Drop for PreparedPrivateHostConfig {
    fn drop(&mut self) {
        if self.preparing {
            let _ = std::fs::remove_dir_all(&self.root);
        }
    }
}

fn prepare_private_host_config(
    private_runtime_dir: &Path,
    adapter_kind: AdapterKind,
) -> Result<Option<PreparedPrivateHostConfig>> {
    let root = match adapter_kind {
        AdapterKind::KiroCli
        | AdapterKind::DeepseekHarness
        | AdapterKind::ClineCli
        | AdapterKind::CommandCodeCli
        | AdapterKind::MinimaxCodeCli
        | AdapterKind::KiloCli => private_runtime_dir
            .join("acp-host")
            .join(uuid::Uuid::new_v4().to_string()),
        AdapterKind::ZcodeApp => {
            return Ok(Some(PreparedPrivateHostConfig {
                root: crate::zcode::private_runtime_root("rvzc")?,
                preparing: true,
            }));
        }
        _ => return Ok(None),
    };
    let mut prepared = PreparedPrivateHostConfig {
        root,
        preparing: true,
    };
    prepared.root =
        rovai_core::platform::private_storage::prepare_private_directory(&prepared.root)
            .with_context(|| {
                format!(
                    "failed to create private ACP Host directory {}",
                    prepared.root.display()
                )
            })?;
    Ok(Some(prepared))
}

#[allow(clippy::too_many_arguments)]
fn configure_runtime_command(
    command: &mut Command,
    workspace: &AgentRunWorkspace,
    permission_semantics: PermissionSemantics,
    runtime: &FrozenAgentRuntimeConfig,
    isolated: bool,
    external_mcp_servers: &BTreeMap<String, McpServerDefinition>,
    private_runtime_dir: &Path,
    private_config_root: Option<&Path>,
    attachment_access_root: Option<&Path>,
    run_tmp: Option<&Path>,
) -> Result<Option<EphemeralMcpConfigFile>> {
    let values = runtime
        .permissions
        .values
        .as_object()
        .context("ACP permission configuration must be an object")?;
    match runtime.adapter_kind {
        AdapterKind::HermesCli => {
            ensure!(
                permission_semantics != PermissionSemantics::CoreEnforcedV1
                    || workspace.access != "read_only",
                "Hermes cannot enforce a read-only workspace"
            );
        } // official native ACP entry already configured
        AdapterKind::MinimaxCodeCli => {
            health::configure_acp_command(
                command,
                runtime.adapter_kind,
                false,
                runtime.reported_version.as_deref(),
            )?;
            command.arg("--append-system-prompt-file").arg(
                private_config_root
                    .context("MiniMax Code private Host directory missing")?
                    .join("system-prompt.txt"),
            );
        }
        AdapterKind::CommandCodeCli => {
            command.arg("acp");
        }
        AdapterKind::ClineCli => {
            let root = private_config_root.context("Cline private Host directory missing")?;
            let auto_approve = match values.get("auto_approve").and_then(Value::as_str) {
                Some("true") => true,
                Some("false") => false,
                _ => bail!("Cline auto_approve invalid"),
            };
            crate::cline::configure_native_environment(command)?;
            crate::cline::configure_host(
                command,
                root,
                &crate::cline::runtime_native_paths()?,
                auto_approve,
                external_mcp_servers,
            )?;
        }
        AdapterKind::ZcodeApp => {
            let root = private_config_root.context("ZCode private socket directory missing")?;
            command
                .arg("app-server")
                .env("TMPDIR", root)
                .env("ROVAI_ZCODE_OWNER_REPORT", root.join("owner-cleanup.json"))
                .env("ROVAI_ZCODE_CLI_CONTEXT_DIR", root.join("cli-contexts"));
        }
        AdapterKind::GooseCli => crate::goose::configure_command(command),
        AdapterKind::KiloCli => {
            crate::kilo::configure_command(command);
            crate::kilo::configure_execution(
                command,
                &private_config_root
                    .context("Kilo private Host directory missing")?
                    .join(crate::kilo::BOOTSTRAP_FILE),
            )?;
        }
        AdapterKind::OpencodeCli => {
            let configured = values
                .get("permission")
                .and_then(Value::as_str)
                .context("OpenCode Runtime requires permission")?;
            let legacy_read_only = permission_semantics == PermissionSemantics::CoreEnforcedV1
                && workspace.access == "read_only";
            let effective = if legacy_read_only { "deny" } else { configured };
            let generation =
                crate::opencode_compat::Generation::require(runtime.reported_version.as_deref())?;
            generation.configure_command(command);
            crate::opencode_compat::configure_permissions(generation, command, effective)?;
            // OpenCode receives Rovai servers through ACP session/new or
            // session/load while preserving its native configuration roots.
        }
        AdapterKind::CopilotCli => {
            let allow_all = values
                .get("allow_all")
                .and_then(Value::as_str)
                .context("Copilot Runtime requires allow_all")?
                == "on"
                && !(permission_semantics == PermissionSemantics::CoreEnforcedV1
                    && workspace.access == "read_only");
            health::configure_acp_command(
                command,
                runtime.adapter_kind,
                allow_all,
                runtime.reported_version.as_deref(),
            )?;
            if let Some(root) = attachment_access_root {
                command.arg("--add-dir").arg(root);
            }
            if let Some(root) = run_tmp {
                command.arg("--add-dir").arg(root);
            }
            command.arg("--no-ask-user");
            if isolated {
                command.args(["--no-custom-instructions", "--available-tools="]);
            }
            if !external_mcp_servers.is_empty() {
                let config =
                    write_ephemeral_copilot_config(private_runtime_dir, external_mcp_servers)?;
                command
                    .arg("--additional-mcp-config")
                    .arg(format!("@{}", config.path().to_string_lossy()));
                return Ok(Some(config));
            }
        }
        AdapterKind::KiroCli => {
            let private_config_root =
                private_config_root.context("Kiro Host isolation directory is missing")?;
            write_kiro_additive_agent_config(private_config_root, external_mcp_servers)?;
            let trust_all_tools = values
                .get("trust_all_tools")
                .and_then(Value::as_str)
                .context("Kiro Runtime requires trust_all_tools")?
                == "on"
                && !(permission_semantics == PermissionSemantics::CoreEnforcedV1
                    && workspace.access == "read_only");
            health::configure_acp_command(
                command,
                runtime.adapter_kind,
                trust_all_tools,
                runtime.reported_version.as_deref(),
            )?;
            // Kiro discovers the Rovai Agent from the Host process working
            // directory. Native mcp.json sources remain enabled and the Agent
            // adds the Rovai definitions with whole-definition precedence.
        }
        AdapterKind::QoderCli | AdapterKind::CodebuddyCli | AdapterKind::QwenCode => {
            let configured = match runtime.adapter_kind {
                AdapterKind::QoderCli => values
                    .get("permission_mode")
                    .and_then(Value::as_str)
                    .context("Qoder Runtime requires permission_mode")?,
                AdapterKind::CodebuddyCli => values
                    .get("permission_mode")
                    .and_then(Value::as_str)
                    .context("CodeBuddy Runtime requires permission_mode")?,
                AdapterKind::QwenCode => values
                    .get("approval_mode")
                    .and_then(Value::as_str)
                    .context("Qwen Code Runtime requires approval_mode")?,
                _ => unreachable!(),
            };
            health::configure_acp_command(
                command,
                runtime.adapter_kind,
                false,
                runtime.reported_version.as_deref(),
            )?;
            let legacy_read_only = permission_semantics == PermissionSemantics::CoreEnforcedV1
                && workspace.access == "read_only";
            match runtime.adapter_kind {
                AdapterKind::QoderCli => {
                    // Keep native Agent calls synchronous after env overlays.
                    command.env("QODER_ENABLE_AGENT_SESSIONS", "0");
                    command.arg("--permission-mode").arg(if legacy_read_only {
                        "dont_ask"
                    } else {
                        configured
                    });
                }
                AdapterKind::CodebuddyCli => {
                    // Apply launch defaults after env overlays; native settings
                    // and any explicit overrides remain owned by CodeBuddy.
                    command
                        .env("CODEBUDDY_CODE_DISABLE_BACKGROUND_TASKS", "1")
                        .env("CODEBUDDY_BASH_AUTO_BACKGROUND_DISABLED", "1")
                        .env("CODEBUDDY_BASH_ASSISTANT_BUDGET_MS", "0");
                    // CodeBuddy resolves the launch model while creating an ACP
                    // Session. A custom provider cannot be selected later with
                    // session/set_model when session/new already rejected the
                    // product-account default for missing authentication.
                    // RuntimeDefault is a Core selection sentinel. Omitting
                    // --model preserves the user's native model/BYOK config.
                    if runtime.model.source != "runtime_default" {
                        command.arg("--model").arg(&runtime.model.model_id);
                    }
                    command.arg("--permission-mode").arg(if legacy_read_only {
                        "dontAsk"
                    } else {
                        configured
                    });
                }
                AdapterKind::QwenCode => {
                    command.arg("--exclude-tools=ask_user_question");
                    command.arg("--approval-mode").arg(if legacy_read_only {
                        "plan"
                    } else {
                        configured
                    });
                }
                _ => unreachable!(),
            }
            if !external_mcp_servers.is_empty() {
                let config =
                    write_ephemeral_additive_mcp_config(private_runtime_dir, external_mcp_servers)?;
                command.arg("--mcp-config").arg(config.path());
                return Ok(Some(config));
            }
        }
        AdapterKind::TraeCnCli => {
            let configured = values
                .get("permission_mode")
                .and_then(Value::as_str)
                .context("TRAE CLI requires permission_mode")?;
            let legacy_read_only = permission_semantics == PermissionSemantics::CoreEnforcedV1
                && workspace.access == "read_only";
            // TRAE CLI 2.0 requires global options before the ACP subcommand.
            command.arg("--permission-mode").arg(if legacy_read_only {
                "plan"
            } else {
                configured
            });
            health::configure_acp_command(
                command,
                runtime.adapter_kind,
                false,
                runtime.reported_version.as_deref(),
            )?;
            // TRAE receives Rovai MCP definitions through session/new or
            // session/load. Native MCP configuration remains untouched.
        }
        AdapterKind::CursorAgent => {
            if !external_mcp_servers.is_empty() {
                bail!("Cursor Agent external MCP projection is not verified");
            }
            let execution_mode = values
                .get("execution_mode")
                .and_then(Value::as_str)
                .context("Cursor Agent Runtime requires execution_mode")?;
            let approval_policy = values
                .get("approval_policy")
                .and_then(Value::as_str)
                .context("Cursor Agent Runtime requires approval_policy")?;
            health::configure_acp_command(
                command,
                runtime.adapter_kind,
                false,
                runtime.reported_version.as_deref(),
            )?;
            let read_only = permission_semantics == PermissionSemantics::CoreEnforcedV1
                && workspace.access == "read_only";
            let mode = if read_only { "plan" } else { execution_mode };
            if mode != "agent" {
                command.arg("--mode").arg(mode);
            }
            if !read_only {
                match approval_policy {
                    "default" => {}
                    "auto_review" => {
                        command.arg("--auto-review");
                    }
                    "force" => {
                        command.arg("--force");
                    }
                    _ => bail!("Cursor Agent approval_policy is invalid"),
                }
            }
            if let Some(root) = attachment_access_root {
                command.arg("--add-dir").arg(root);
            }
            if let Some(root) = run_tmp {
                command.arg("--add-dir").arg(root);
            }
        }
        AdapterKind::KimiCodeCli => {
            let permission_mode = values
                .get("permission_mode")
                .and_then(Value::as_str)
                .context("Kimi Code Runtime requires permission_mode")?;
            if !matches!(permission_mode, "default" | "plan" | "auto" | "yolo") {
                bail!("Kimi Code permission_mode is invalid");
            }
            health::configure_acp_command(
                command,
                runtime.adapter_kind,
                false,
                runtime.reported_version.as_deref(),
            )?;
            // Formal AgentRun hosts inherit the user's KIMI_CODE_HOME, or
            // Kimi's native default when it is unset. Kimi owns config.toml,
            // provider credentials and model defaults; do not inject an overlay.
        }
        AdapterKind::DeepseekHarness => {
            crate::dsh::configure_host(
                command,
                private_config_root.context("DSH Host private directory is missing")?,
                Path::new(&workspace.execution_root),
                &runtime.permissions.values,
                &external_mcp_servers.keys().cloned().collect::<Vec<_>>(),
            )?;
        }
        AdapterKind::GrokBuild => {
            let permission_mode = values
                .get("permission_mode")
                .and_then(Value::as_str)
                .context("Grok Build Runtime requires permission_mode")?;
            if !matches!(
                permission_mode,
                "default" | "acceptEdits" | "auto" | "dontAsk" | "bypassPermissions" | "plan"
            ) {
                bail!("Grok Build permission_mode is invalid");
            }
            let read_only = permission_semantics == PermissionSemantics::CoreEnforcedV1
                && workspace.access == "read_only";
            command
                .arg("--permission-mode")
                .arg(if read_only { "plan" } else { permission_mode });
            // Grok's permission mode is a top-level option and must precede
            // the `agent stdio` subcommand added by the ACP launcher. Dedicated
            // no-leader Hosts keep process ownership inside Rovai's Fleet LRU.
            let plugin = if external_mcp_servers.is_empty() {
                None
            } else {
                Some(write_ephemeral_grok_mcp_plugin(
                    private_runtime_dir,
                    external_mcp_servers,
                )?)
            };
            health::configure_grok_acp_command(
                command,
                plugin.as_ref().map(EphemeralMcpConfigFile::path),
            );
            // Formal AgentRun hosts inherit the user's official Grok Home and
            // config.toml. Only environment names referenced by that native
            // configuration are resolved from $GROK_HOME/.env for this child.
            configure_grok_native_environment(command)?;
            return Ok(plugin);
        }
        AdapterKind::AntigravityApp => {
            ensure!(
                runtime.protocol_version == "acp-v1",
                "Antigravity Run was frozen for a different protocol"
            );
            crate::antigravity::configure_command(command);
            let legacy_read_only = permission_semantics == PermissionSemantics::CoreEnforcedV1
                && workspace.access == "read_only";
            let sandbox = crate::antigravity::permission_flag(values, "sandbox")?;
            let skip = crate::antigravity::permission_flag(values, "dangerously_skip_permissions")?;
            if legacy_read_only || sandbox {
                command.arg("--sandbox");
            }
            if !legacy_read_only && skip {
                command.arg("--dangerously-skip-permissions");
            }
        }
        AdapterKind::CodexCli | AdapterKind::Pi | AdapterKind::ClaudeCodeCli => {
            bail!("Runtime is not implemented through ACP")
        }
    }
    Ok(None)
}

const GROK_ENVIRONMENT_FILE_NAME: &str = ".env";
const GROK_GLOBAL_API_KEY_ENVIRONMENT_KEYS: [&str; 2] = ["XAI_API_KEY", "GROK_CODE_XAI_API_KEY"];

#[derive(Debug)]
struct GrokNativeConfiguration {
    byok_configured: bool,
    environment: BTreeMap<String, String>,
    compatibility_digest: String,
    context_windows: BTreeMap<String, i64>,
}

fn grok_home_path() -> Result<PathBuf> {
    if let Some(home) = rovai_core::runtime_discovery::runtime_environment_variable(
        AdapterKind::GrokBuild,
        "GROK_HOME",
    )
    .filter(|value| !value.is_empty())
    {
        return Ok(PathBuf::from(home));
    }
    Ok(
        rovai_core::runtime_discovery::runtime_home_directory(AdapterKind::GrokBuild)
            .context("could not determine the user home directory for Grok Build configuration")?
            .join(".grok"),
    )
}

fn grok_native_config_path() -> Result<PathBuf> {
    Ok(grok_home_path()?.join("config.toml"))
}

fn grok_environment_file_path() -> Result<PathBuf> {
    Ok(grok_home_path()?.join(GROK_ENVIRONMENT_FILE_NAME))
}

fn portable_environment_key(value: &str) -> bool {
    let mut characters = value.chars();
    characters
        .next()
        .is_some_and(|character| character == '_' || character.is_ascii_alphabetic())
        && characters.all(|character| character == '_' || character.is_ascii_alphanumeric())
}

fn collect_grok_env_key_value(
    value: &toml::Value,
    section: &str,
    keys: &mut BTreeSet<String>,
) -> Result<()> {
    let values = if let Some(value) = value.as_str() {
        vec![value]
    } else if let Some(values) = value.as_array() {
        values
            .iter()
            .map(|value| {
                value
                    .as_str()
                    .with_context(|| format!("Grok Build {section} env_key must contain strings"))
            })
            .collect::<Result<Vec<_>>>()?
    } else {
        bail!("Grok Build {section} env_key must be a string or string array");
    };
    for value in values {
        let value = value.trim();
        if value.is_empty() || !portable_environment_key(value) {
            bail!("Grok Build {section} contains an invalid env_key");
        }
        keys.insert(value.to_string());
    }
    Ok(())
}

fn collect_grok_model_environment_keys(
    config: &toml::Value,
) -> Result<(BTreeSet<String>, BTreeSet<String>)> {
    let mut credential_keys = GROK_GLOBAL_API_KEY_ENVIRONMENT_KEYS
        .into_iter()
        .map(str::to_string)
        .collect::<BTreeSet<_>>();
    let mut injected_keys = credential_keys.clone();
    for section_name in ["model", "model_providers"] {
        let Some(entries) = config.get(section_name).and_then(toml::Value::as_table) else {
            continue;
        };
        for (entry_name, entry) in entries {
            let Some(entry) = entry.as_table() else {
                continue;
            };
            if let Some(env_key) = entry.get("env_key") {
                collect_grok_env_key_value(
                    env_key,
                    &format!("{section_name}.{entry_name}"),
                    &mut credential_keys,
                )?;
            }
            if let Some(headers) = entry.get("env_http_headers") {
                let headers = headers.as_table().with_context(|| {
                    format!(
                        "Grok Build {section_name}.{entry_name}.env_http_headers must be a table"
                    )
                })?;
                for environment_key in headers.values() {
                    let environment_key = environment_key.as_str().with_context(|| {
                        format!(
                            "Grok Build {section_name}.{entry_name}.env_http_headers values must be strings"
                        )
                    })?;
                    let environment_key = environment_key.trim();
                    if environment_key.is_empty() || !portable_environment_key(environment_key) {
                        bail!(
                            "Grok Build {section_name}.{entry_name} contains an invalid env_http_headers value"
                        );
                    }
                    injected_keys.insert(environment_key.to_string());
                }
            }
        }
    }
    injected_keys.extend(credential_keys.iter().cloned());
    Ok((credential_keys, injected_keys))
}

fn grok_config_has_literal_api_key(config: &toml::Value) -> bool {
    ["model", "model_providers"]
        .into_iter()
        .any(|section_name| {
            config
                .get(section_name)
                .and_then(toml::Value::as_table)
                .is_some_and(|entries| {
                    entries.values().any(|entry| {
                        entry
                            .get("api_key")
                            .and_then(toml::Value::as_str)
                            .is_some_and(|value| !value.trim().is_empty())
                    })
                })
        })
}

fn grok_environment_value(raw: &str, path: &Path, line: usize) -> Result<String> {
    let value = raw.trim();
    if value.is_empty() {
        bail!(
            "empty Grok Build environment value at {}:{line}",
            path.display()
        );
    }
    let quoted = value.starts_with('"') || value.starts_with('\'');
    if quoted {
        let delimiter = value.as_bytes()[0] as char;
        if value.len() < 2 || !value.ends_with(delimiter) {
            bail!(
                "unterminated Grok Build environment value at {}:{line}",
                path.display()
            );
        }
        return Ok(value[1..value.len() - 1].to_string());
    }
    Ok(value.to_string())
}

fn read_grok_environment_file(
    path: &Path,
    allowed_keys: &BTreeSet<String>,
) -> Result<(BTreeMap<String, String>, Option<String>)> {
    if !path.exists() {
        return Ok((BTreeMap::new(), None));
    }
    let metadata =
        std::fs::metadata(path).with_context(|| format!("failed to inspect {}", path.display()))?;
    if !metadata.is_file() {
        bail!(
            "Grok Build environment source {} is not a file",
            path.display()
        );
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;

        if metadata.permissions().mode() & 0o077 != 0 {
            bail!(
                "Grok Build environment source {} must not be accessible by group or others",
                path.display()
            );
        }
    }
    let contents = std::fs::read_to_string(path)
        .with_context(|| format!("failed to read {}", path.display()))?;
    let mut values = BTreeMap::new();
    let mut observed_keys = BTreeSet::new();
    for (index, raw_line) in contents.lines().enumerate() {
        let line_number = index + 1;
        let mut line = raw_line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        if let Some(exported) = line.strip_prefix("export ") {
            line = exported.trim_start();
        }
        let (key, value) = line.split_once('=').with_context(|| {
            format!(
                "invalid Grok Build environment source at {}:{line_number}",
                path.display()
            )
        })?;
        let key = key.trim();
        if !allowed_keys.contains(key) {
            continue;
        }
        if !portable_environment_key(key) {
            bail!(
                "invalid Grok Build environment key at {}:{line_number}",
                path.display()
            );
        }
        if !observed_keys.insert(key.to_string()) {
            bail!(
                "duplicate Grok Build environment key {key} at {}:{line_number}",
                path.display()
            );
        }
        values.insert(
            key.to_string(),
            grok_environment_value(value, path, line_number)?,
        );
    }
    Ok((values, Some(contents)))
}

fn load_grok_native_configuration_from_paths(
    home: &Path,
    config_path: &Path,
    environment_path: &Path,
    inherited_environment: &BTreeMap<String, String>,
) -> Result<GrokNativeConfiguration> {
    let config_contents = if config_path.exists() {
        Some(
            std::fs::read_to_string(config_path)
                .with_context(|| format!("failed to read {}", config_path.display()))?,
        )
    } else {
        None
    };
    let config = match config_contents.as_deref() {
        Some(contents) => toml::from_str::<toml::Value>(contents).with_context(|| {
            format!(
                "failed to parse official Grok Build config {}",
                config_path.display()
            )
        })?,
        None => toml::Value::Table(toml::map::Map::new()),
    };
    let literal_api_key = grok_config_has_literal_api_key(&config);
    // Use only an explicit native model configuration. Unknown built-in
    // catalog entries and the CLI's default window do not become guessed limits.
    let context_windows = config
        .get("model")
        .and_then(toml::Value::as_table)
        .into_iter()
        .flat_map(|entries| entries.iter())
        .filter_map(|(id, model)| {
            let window = model.get("context_window")?.as_integer()?;
            (window > 0 && window as u64 <= 9_007_199_254_740_991).then_some((id.clone(), window))
        })
        .collect();
    let (credential_keys, injected_keys) = collect_grok_model_environment_keys(&config)?;
    let (file_environment, environment_contents) =
        read_grok_environment_file(environment_path, &injected_keys)?;
    let environment = injected_keys
        .iter()
        .filter_map(|key| {
            file_environment
                .get(key)
                .or_else(|| inherited_environment.get(key))
                .filter(|value| !value.trim().is_empty())
                .map(|value| (key.clone(), value.clone()))
        })
        .collect::<BTreeMap<_, _>>();
    let byok_configured = literal_api_key
        || credential_keys
            .iter()
            .any(|key| environment.contains_key(key));
    let compatibility_digest = canonical_json_digest(&json!({
        "schemaVersion": 1,
        "home": home,
        "config": config_contents,
        "environment": environment_contents,
    }))?;
    Ok(GrokNativeConfiguration {
        byok_configured,
        environment,
        compatibility_digest,
        context_windows,
    })
}

fn load_grok_native_configuration() -> Result<GrokNativeConfiguration> {
    let home = grok_home_path()?;
    let config_path = grok_native_config_path()?;
    let environment_path = grok_environment_file_path()?;
    // Formal launches read the saved session map, including absence. One-off
    // probes use their scoped check environment through the same accessor.
    let inherited_environment =
        rovai_core::runtime_discovery::runtime_environment(AdapterKind::GrokBuild);
    load_grok_native_configuration_from_paths(
        &home,
        &config_path,
        &environment_path,
        &inherited_environment,
    )
}

pub(crate) fn grok_native_byok_configured() -> Result<bool> {
    Ok(load_grok_native_configuration()?.byok_configured)
}

fn apply_grok_native_configuration(command: &mut Command, configuration: GrokNativeConfiguration) {
    for (key, value) in configuration.environment {
        command.env(key, value);
    }
    command.env("GROK_DISABLE_AUTOUPDATER", "1");
}

pub(crate) fn configure_grok_native_environment(command: &mut Command) -> Result<()> {
    let configuration = load_grok_native_configuration()?;
    apply_grok_native_configuration(command, configuration);
    Ok(())
}

fn grok_native_configuration_compatibility_digest() -> Result<String> {
    Ok(load_grok_native_configuration()?.compatibility_digest)
}

fn configure_compaction_detector_command(
    command: &mut Command,
    adapter_kind: AdapterKind,
    host_instance_id: &str,
    builtin_tools: &BuiltinToolProcessConfig,
    private_runtime_dir: &Path,
    runtime_cwd: &Path,
) -> Result<Option<PathBuf>> {
    if adapter_kind == AdapterKind::OpencodeCli {
        let root = rovai_core::platform::private_storage::prepare_private_directory(
            &private_runtime_dir
                .join("compaction-detector")
                .join(host_instance_id),
        )?;
        let plugin_path = root.join("opencode-compaction-observer.ts");
        let cli = serde_json::to_string(&acp_protocol_path(builtin_tools.cli_executable()))?;
        let host = serde_json::to_string(host_instance_id)?;
        write_private_text_file(
            &plugin_path,
            &format!(
                r#"export const RovaiCompactionObserver = async () => ({{
  event: async ({{ event }}) => {{
    if (event?.type !== "session.compacted") return
    const sessionId = event?.properties?.sessionID
    if (typeof sessionId !== "string" || sessionId.length === 0) return
    const child = Bun.spawn([
      {cli}, "__compaction-hook", "--adapter-kind", "opencode-cli",
      "--host-instance-id", {host}, "--source-signal", "session.compacted"
    ], {{ stdin: "pipe", stdout: "ignore", stderr: "ignore" }})
    child.stdin.write(JSON.stringify({{
      session_id: sessionId,
      hook_event_name: "session.compacted",
      trigger: "completed",
      observation_id: crypto.randomUUID(),
      timestamp: Date.now()
    }}))
    child.stdin.end()
    await child.exited
  }}
}})
"#,
            ),
        )?;
        let config = command
            .as_std()
            .get_envs()
            .find(|(key, _)| *key == "OPENCODE_CONFIG_CONTENT")
            .and_then(|(_, value)| value)
            .context("OpenCode Runtime config content is missing")?
            .to_str()
            .context("OpenCode Runtime config content is not UTF-8")?;
        let mut config: Value = serde_json::from_str(config)?;
        append_opencode_compaction_plugin(&mut config, &plugin_path)?;
        command.env("OPENCODE_CONFIG_CONTENT", serde_json::to_string(&config)?);
        return Ok(Some(root));
    }
    if matches!(
        adapter_kind,
        AdapterKind::KiroCli | AdapterKind::KimiCodeCli
    ) {
        // Kiro emits a structured lifecycle notification and Kimi emits its
        // native completed event as a strict ACP-local text frame. Neither
        // detector needs Runtime-side Hook installation or user configuration.
        return Ok(None);
    }
    if !matches!(
        adapter_kind,
        AdapterKind::CopilotCli
            | AdapterKind::QoderCli
            | AdapterKind::CodebuddyCli
            | AdapterKind::QwenCode
    ) {
        return Ok(None);
    }

    #[cfg(not(unix))]
    {
        let _ = (
            command,
            host_instance_id,
            builtin_tools,
            private_runtime_dir,
            runtime_cwd,
        );
        bail!("Runtime Hook relay is not implemented on this platform");
    }

    #[cfg(unix)]
    {
        let root = private_runtime_dir
            .join("compaction-detector")
            .join(host_instance_id);
        std::fs::create_dir_all(&root).with_context(|| {
            format!(
                "failed to create Compaction Detector directory {}",
                root.display()
            )
        })?;
        restrict_private_directory(&root)?;
        let hook_command = format!(
            "{} __compaction-hook --adapter-kind {} --host-instance-id {} --source-signal {}",
            quote_posix_shell_word(&builtin_tools.cli_executable().to_string_lossy()),
            quote_posix_shell_word(adapter_kind.as_str()),
            quote_posix_shell_word(host_instance_id),
            quote_posix_shell_word(match adapter_kind {
                AdapterKind::CopilotCli => "preCompact",
                AdapterKind::QoderCli | AdapterKind::QwenCode => "PostCompact",
                AdapterKind::CodebuddyCli => "SessionStart",
                _ => unreachable!(),
            }),
        );
        match adapter_kind {
            AdapterKind::CopilotCli => {
                let plugin_root = root.join("copilot-plugin");
                std::fs::create_dir_all(&plugin_root)?;
                restrict_private_directory(&plugin_root)?;
                write_private_json_file(
                    &plugin_root.join("plugin.json"),
                    &json!({
                        "name": "rovai-bootstrap-redelivery-observer",
                        "description": "Rovai Native Session compaction observer",
                        "version": "0.48.0",
                        "hooks": "hooks.json"
                    }),
                )?;
                write_private_json_file(
                    &plugin_root.join("hooks.json"),
                    &json!({
                        "version": 1,
                        "hooks": {
                            "preCompact": [{
                                "type": "command",
                                "bash": hook_command,
                                "timeoutSec": 3
                            }]
                        }
                    }),
                )?;
                command.arg("--plugin-dir").arg(plugin_root);
            }
            AdapterKind::QoderCli => {
                let settings_path = root.join("additional-settings.json");
                write_private_json_file(
                    &settings_path,
                    &qoder_post_compact_hook_settings(&hook_command),
                )?;
                command.arg("--settings").arg(settings_path);
            }
            AdapterKind::CodebuddyCli => {
                let plugin_root = root.join("codebuddy-plugin");
                let manifest_root = plugin_root.join(".codebuddy-plugin");
                let hooks_root = plugin_root.join("hooks");
                std::fs::create_dir_all(&manifest_root)?;
                std::fs::create_dir_all(&hooks_root)?;
                restrict_private_directory(&plugin_root)?;
                restrict_private_directory(&manifest_root)?;
                restrict_private_directory(&hooks_root)?;
                write_private_json_file(
                    &manifest_root.join("plugin.json"),
                    &json!({
                        "name": "rovai-bootstrap-redelivery-observer",
                        "description": "Rovai Native Session compaction observer",
                        "version": "0.48.0",
                        "hooks": "./hooks/hooks.json"
                    }),
                )?;
                write_private_json_file(
                    &hooks_root.join("hooks.json"),
                    &codebuddy_compaction_hook_settings(&hook_command),
                )?;
                command.arg("--plugin-dir").arg(plugin_root);
            }
            AdapterKind::QwenCode => {
                let (private_home, source_home, mut settings) =
                    prepare_qwen_private_home(&root, runtime_cwd)?;
                append_post_compact_hook(&mut settings, &hook_command)?;
                write_private_json_file(&private_home.join("settings.json"), &settings)?;
                command.env("QWEN_HOME", &private_home);
                if rovai_core::runtime_discovery::runtime_environment_variable(
                    AdapterKind::QwenCode,
                    "QWEN_RUNTIME_DIR",
                )
                .is_none()
                {
                    command.env("QWEN_RUNTIME_DIR", source_home);
                }
            }
            _ => unreachable!(),
        }
        Ok(Some(root))
    }
}

#[cfg(unix)]
fn qoder_post_compact_hook_settings(hook_command: &str) -> Value {
    json!({"hooks": {"PostCompact": [{
        "matcher": "manual|auto",
        "hooks": [{
            "type": "command",
            "command": hook_command
        }]
    }]}})
}

#[cfg(unix)]
fn codebuddy_compaction_hook_settings(hook_command: &str) -> Value {
    // CodeBuddy 2.133.1 completes emergency automatic compaction before
    // emitting SessionStart(source=compact). Its separate pre-message strategy
    // bypasses PreCompact, PostCompact and this event; the release documents
    // that target-version coverage gap instead of inferring it from tokens.
    json!({"hooks": {"SessionStart": [{
        "matcher": "compact",
        "hooks": [{
            "type": "command",
            "command": hook_command
        }]
    }]}})
}

#[cfg(unix)]
fn append_post_compact_hook(settings: &mut Value, hook_command: &str) -> Result<()> {
    let settings = settings
        .as_object_mut()
        .context("Qwen user settings must be a JSON object")?;
    let hooks = settings
        .entry("hooks")
        .or_insert_with(|| json!({}))
        .as_object_mut()
        .context("Qwen user settings hooks must be a JSON object")?;
    let post_compact = hooks
        .entry("PostCompact")
        .or_insert_with(|| json!([]))
        .as_array_mut()
        .context("Qwen user settings PostCompact hooks must be an array")?;
    post_compact.push(json!({
        // Qwen's trigger matcher is an exact comparison, not a regular
        // expression. `*` admits both documented trigger values while the
        // relay still validates that the payload says `manual` or `auto`.
        "matcher": "*",
        "hooks": [{
            "type": "command",
            "command": hook_command,
            "name": "rovai-bootstrap-redelivery-observer",
            "timeout": 3000,
            "async": false
        }]
    }));
    Ok(())
}

fn append_opencode_compaction_plugin(config: &mut Value, plugin_path: &Path) -> Result<()> {
    let config = config
        .as_object_mut()
        .context("OpenCode Runtime config content must be an object")?;
    let plugins = config
        .entry("plugin")
        .or_insert_with(|| json!([]))
        .as_array_mut()
        .context("OpenCode Runtime config plugins must be an array")?;
    // Native plugin loading uses import URLs. Drive letters, verbatim prefixes,
    // spaces and URL metacharacters must not become a package name or fragment.
    let plugin_url = url::Url::from_file_path(acp_protocol_path(plugin_path))
        .map_err(|()| anyhow::anyhow!("OpenCode detector plugin path is not absolute"))?;
    plugins.push(Value::String(plugin_url.into()));
    Ok(())
}

#[cfg(unix)]
fn prepare_qwen_private_home(
    detector_root: &Path,
    runtime_cwd: &Path,
) -> Result<(PathBuf, PathBuf, Value)> {
    use std::os::unix::fs::symlink;

    let source_home = match rovai_core::runtime_discovery::runtime_environment_variable(
        AdapterKind::QwenCode,
        "QWEN_HOME",
    ) {
        Some(configured) => {
            let configured = PathBuf::from(configured);
            if configured.is_absolute() {
                configured
            } else if configured == Path::new("~") {
                PathBuf::from(
                    rovai_core::runtime_discovery::runtime_environment_variable(
                        AdapterKind::QwenCode,
                        "HOME",
                    )
                    .context("Qwen Runtime has no home directory")?,
                )
            } else if let Ok(relative_to_home) = configured.strip_prefix("~/") {
                PathBuf::from(
                    rovai_core::runtime_discovery::runtime_environment_variable(
                        AdapterKind::QwenCode,
                        "HOME",
                    )
                    .context("Qwen Runtime has no home directory")?,
                )
                .join(relative_to_home)
            } else {
                runtime_cwd.join(configured)
            }
        }
        None => PathBuf::from(
            rovai_core::runtime_discovery::runtime_environment_variable(
                AdapterKind::QwenCode,
                "HOME",
            )
            .context("Qwen Runtime has no home directory")?,
        )
        .join(".qwen"),
    };
    let private_home = detector_root.join("qwen-home");
    std::fs::create_dir_all(&private_home)?;
    restrict_private_directory(&private_home)?;
    if source_home.is_dir() {
        for entry in std::fs::read_dir(&source_home)? {
            let entry = entry?;
            if entry.file_name() == "settings.json" {
                continue;
            }
            symlink(entry.path(), private_home.join(entry.file_name())).with_context(|| {
                format!(
                    "failed to project Qwen user configuration {}",
                    entry.path().display()
                )
            })?;
        }
    }
    let settings_path = source_home.join("settings.json");
    let settings = if settings_path.exists() {
        let text = std::fs::read_to_string(&settings_path)
            .with_context(|| format!("failed to read {}", settings_path.display()))?;
        json5::from_str(&text)
            .with_context(|| format!("invalid Qwen user settings {}", settings_path.display()))?
    } else {
        json!({})
    };
    Ok((private_home, source_home, settings))
}

#[cfg(unix)]
fn write_private_json_file(path: &Path, value: &Value) -> Result<()> {
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options
        .open(path)
        .with_context(|| format!("failed to create {}", path.display()))?;
    serde_json::to_writer(&mut file, value)
        .with_context(|| format!("failed to write {}", path.display()))?;
    file.write_all(b"\n")?;
    file.flush()?;
    Ok(())
}

fn write_private_text_file(path: &Path, value: &str) -> Result<()> {
    let mut file = rovai_core::platform::private_storage::create_private_new_file(path)
        .with_context(|| format!("failed to create {}", path.display()))?;
    file.write_all(value.as_bytes())
        .with_context(|| format!("failed to write {}", path.display()))?;
    file.flush()?;
    Ok(())
}

#[cfg(unix)]
fn quote_posix_shell_word(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\"'\"'"))
}

fn launchable_acp_adapter(kind: AdapterKind) -> bool {
    kind.uses_acp()
}

fn session_additional_directories(
    attachment_access_root: Option<&Path>,
    run_tmp: Option<&Path>,
) -> Result<Vec<String>> {
    let attachment_root = attachment_access_root.context(
        "camp_attachment_view_runtime_unsupported: ACP Session has no exact Thread attachment root",
    )?;
    let run_tmp = run_tmp.context("ACP Session has no exact Built-in Tool Run tmp root")?;
    Ok(vec![
        acp_protocol_path(attachment_root),
        acp_protocol_path(run_tmp),
    ])
}

fn acp_protocol_path(path: &Path) -> String {
    let value = path.to_string_lossy();
    #[cfg(windows)]
    {
        if let Some(rest) = value.strip_prefix(r"\\?\UNC\") {
            return format!(r"\\{rest}");
        }
        if let Some(rest) = value.strip_prefix(r"\\?\") {
            return rest.to_string();
        }
    }
    value.into_owned()
}

#[cfg(all(test, windows, feature = "extended-tests"))]
mod windows_path_tests {
    use super::acp_protocol_path;
    use std::path::Path;

    #[test]
    fn acp_protocol_paths_do_not_expose_windows_verbatim_prefixes() {
        assert_eq!(
            acp_protocol_path(Path::new(r"\\?\C:\workspace\project")),
            r"C:\workspace\project"
        );
        assert_eq!(
            acp_protocol_path(Path::new(r"\\?\UNC\server\share\project")),
            r"\\server\share\project"
        );
    }
}

#[cfg(unix)]
fn restrict_private_directory(path: &Path) -> Result<()> {
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o700))?;
    Ok(())
}

#[derive(Debug, Clone)]
pub struct InterceptedAcpActionRequest {
    pub action_id: String,
    pub native_action_id: String,
    pub input: CanonicalActionInput,
    pub runtime_request: RuntimeActionRequestBinding,
    pub reason: Option<String>,
}

pub struct InterceptedAcpActionContext<'a> {
    pub adapter_kind: AdapterKind,
    pub agent_run_id: &'a str,
    pub execution_epoch: i64,
    pub expected_session_id: &'a str,
    pub expected_prompt_id: &'a str,
    pub execution_root: &'a Path,
    pub permission_semantics: PermissionSemantics,
}

pub fn intercepted_action_request(
    context: &InterceptedAcpActionContext<'_>,
    native_request_id: Value,
    params: &Value,
    observed: Option<&ObservedAcpToolContext>,
) -> Result<InterceptedAcpActionRequest> {
    validate_permission_request_identity(context.expected_session_id, params)?;
    if classify_permission_request_with_context(context.adapter_kind, params, observed)
        != AcpPermissionRequestKind::Execution
    {
        bail!("Native questionnaires are user input, not execution authorization");
    }
    let session_id = params
        .get("sessionId")
        .and_then(Value::as_str)
        .context("ACP permission request has no sessionId")?;
    if session_id != context.expected_session_id {
        bail!("ACP permission request is outside the active Native Session");
    }
    let tool_call = params
        .get("toolCall")
        .context("ACP permission request has no toolCall")?;
    let mut effective_tool_call = tool_call.clone();
    if let Some(observed) = observed
        && let Some(object) = effective_tool_call.as_object_mut()
    {
        if object
            .get("kind")
            .is_none_or(|value| value.as_str().is_none())
            && let Some(kind) = observed.native_kind.as_deref()
        {
            object.insert("kind".to_string(), Value::String(kind.to_string()));
        }
        if object.get("rawInput").is_none_or(|value| {
            value.is_null() || value.as_object().is_some_and(|map| map.is_empty())
        }) && let Some(raw_input) = observed.raw_input.as_ref()
        {
            object.insert("rawInput".to_string(), raw_input.clone());
        }
        if object
            .get("_meta")
            .or_else(|| object.get("meta"))
            .is_none_or(Value::is_null)
            && let Some(meta) = observed.stable_meta.as_ref()
        {
            object.insert("_meta".to_string(), meta.clone());
        }
        if object
            .get("locations")
            .is_none_or(|value| value.is_null() || value.as_array().is_some_and(Vec::is_empty))
            && let Some(locations) = observed.locations.as_ref()
        {
            object.insert("locations".to_string(), locations.clone());
        }
    }
    let native_item_id = tool_call
        .get("toolCallId")
        .and_then(Value::as_str)
        .context("ACP permission request has no stable toolCallId")?
        .to_string();
    // ACP permits a single tool call to issue more than one permission request
    // (for example, OpenCode can request directory access and then the write).
    // Keep the tool call as the result-correlation item, but give every native
    // permission request its own stable Action identity.
    let native_request_digest = canonical_json_digest(&json!({
        "nativeRequestId": &native_request_id,
    }))?;
    let native_action_id = format!("{native_item_id}:permission:{native_request_digest}");
    let request_digest = canonical_json_digest(&json!({
        "nativeMethod": "session/request_permission",
        "params": params,
    }))?;
    let reported_kind = effective_tool_call
        .get("kind")
        .and_then(Value::as_str)
        .unwrap_or("other");
    let raw_input = effective_tool_call
        .get("rawInput")
        .cloned()
        .unwrap_or_else(|| json!({}));
    let mut effective_params = params.clone();
    if let Some(object) = effective_params.as_object_mut() {
        object.insert("toolCall".to_string(), effective_tool_call.clone());
    }
    let root = context.execution_root.to_string_lossy().to_string();
    let kind = effective_action_kind(context.adapter_kind, reported_kind, &raw_input);
    let input = match kind {
        "edit" | "move" => {
            let path = acp_tool_paths(&effective_params)
                .into_iter()
                .next()
                .unwrap_or_else(|| root.clone());
            CanonicalActionInput::FileWrite {
                path: requested_path(context, &path)?
                    .to_string_lossy()
                    .to_string(),
                operation: "patch".to_string(),
                content_digest: request_digest.clone(),
            }
        }
        "delete" => {
            let path = acp_tool_paths(&effective_params)
                .into_iter()
                .next()
                .unwrap_or_else(|| root.clone());
            CanonicalActionInput::FileDelete {
                path: requested_path(context, &path)?
                    .to_string_lossy()
                    .to_string(),
            }
        }
        "execute" => {
            let argv = if let Some(command) =
                public_acp_shell_command(context.adapter_kind, Some(&raw_input))
            {
                vec!["/bin/zsh".to_string(), "-lc".to_string(), command]
            } else {
                match raw_input.get("command") {
                    Some(Value::Array(values)) => values
                        .iter()
                        .filter_map(Value::as_str)
                        .map(str::to_string)
                        .collect::<Vec<_>>(),
                    _ => Vec::new(),
                }
            };
            if argv.is_empty() {
                CanonicalActionInput::RuntimePermissionGrant {
                    cwd: root.clone(),
                    permissions: json!({"acpToolCall": tool_call}),
                    request_digest: request_digest.clone(),
                }
            } else {
                CanonicalActionInput::ShellCommand {
                    argv,
                    cwd: requested_path(
                        context,
                        raw_input
                            .get("cwd")
                            .and_then(Value::as_str)
                            .unwrap_or(&root),
                    )?
                    .to_string_lossy()
                    .to_string(),
                    environment_refs: Vec::new(),
                    command_transport: None,
                }
            }
        }
        _ => CanonicalActionInput::RuntimePermissionGrant {
            cwd: root,
            permissions: json!({"acpToolCall": tool_call}),
            request_digest: request_digest.clone(),
        },
    };
    let action_id_digest = canonical_json_digest(&json!({
        "agentRunId": context.agent_run_id,
        "executionEpoch": context.execution_epoch,
        "nativeMethod": "session/request_permission",
        "nativeActionId": native_action_id,
        "nativeRequestId": native_request_id,
    }))?;
    let reason = if context.adapter_kind == AdapterKind::AntigravityApp
        && kind == "execute"
        && raw_input["BypassSandbox"].as_bool() == Some(true)
    {
        Some("Antigravity requests to run this command outside the terminal sandbox.".to_string())
    } else {
        tool_call
            .get("title")
            .and_then(Value::as_str)
            .map(str::to_string)
    };
    Ok(InterceptedAcpActionRequest {
        action_id: format!("action-{action_id_digest}"),
        native_action_id: native_action_id.clone(),
        input,
        runtime_request: RuntimeActionRequestBinding {
            native_method: "session/request_permission".to_string(),
            native_request_id,
            native_item_id,
            native_thread_id: session_id.to_string(),
            native_turn_id: context.expected_prompt_id.to_string(),
            response_context: params.clone(),
            options: permission_options(params)?,
        },
        reason,
    })
}

fn requested_path(context: &InterceptedAcpActionContext<'_>, value: &str) -> Result<PathBuf> {
    if context.permission_semantics == PermissionSemantics::CoreEnforcedV1 {
        return scoped_path(context.execution_root, value);
    }
    let path = Path::new(value);
    Ok(if path.is_absolute() {
        path.to_path_buf()
    } else {
        context.execution_root.join(path)
    })
}

pub fn automatically_allows_permission_requests(
    adapter_kind: AdapterKind,
    permissions: &Value,
) -> bool {
    match adapter_kind {
        AdapterKind::OpencodeCli => permissions["permission"] == "allow",
        AdapterKind::CopilotCli => permissions["allow_all"] == "on",
        AdapterKind::KiroCli => permissions["trust_all_tools"] == "on",
        AdapterKind::QoderCli | AdapterKind::TraeCnCli => {
            permissions["permission_mode"] == "bypass_permissions"
        }
        AdapterKind::CodebuddyCli | AdapterKind::GrokBuild => {
            permissions["permission_mode"] == "bypassPermissions"
        }
        AdapterKind::QwenCode => permissions["approval_mode"] == "yolo",
        AdapterKind::ClineCli => {
            permissions["mode"] == "act" && permissions["auto_approve"] == "true"
        }
        AdapterKind::CursorAgent => permissions["approval_policy"] == "force",
        AdapterKind::KimiCodeCli => permissions["permission_mode"] == "yolo",
        AdapterKind::MinimaxCodeCli => permissions["permission_mode"] == "bypassPermissions",
        AdapterKind::HermesCli | AdapterKind::KiloCli | AdapterKind::GooseCli => false,
        AdapterKind::CodexCli
        | AdapterKind::Pi
        | AdapterKind::ClaudeCodeCli
        | AdapterKind::AntigravityApp
        | AdapterKind::DeepseekHarness
        | AdapterKind::ZcodeApp
        | AdapterKind::CommandCodeCli => false,
    }
}

fn effective_action_kind<'a>(
    adapter_kind: AdapterKind,
    reported_kind: &'a str,
    raw_input: &Value,
) -> &'a str {
    if matches!(
        reported_kind,
        "edit" | "write" | "move" | "delete" | "execute"
    ) {
        return reported_kind;
    }

    if public_acp_shell_command(adapter_kind, Some(raw_input)).is_some() {
        return "execute";
    }

    // Some ACP bridges report a file-edit tool as `other` while preserving the
    // stable target in rawInput. Classify only that ambiguous shape as an edit;
    // an explicit `read` with the same path fields must remain a read.
    if reported_kind == "other"
        && ["filepath", "filePath", "file_path"]
            .iter()
            .any(|key| raw_input.get(key).and_then(Value::as_str).is_some())
    {
        return "edit";
    }

    reported_kind
}

fn permission_options(request: &Value) -> Result<Vec<RuntimePermissionOption>> {
    let options = request
        .get("options")
        .and_then(Value::as_array)
        .context("ACP permission request has no options")?;
    if options.is_empty() {
        bail!("ACP permission request has no options");
    }
    let mut frozen = Vec::with_capacity(options.len());
    let mut option_ids = std::collections::BTreeSet::new();
    for option in options {
        let option_id = option
            .get("optionId")
            .and_then(Value::as_str)
            .filter(|value| !value.trim().is_empty())
            .context("ACP permission option has no stable optionId")?;
        if !option_ids.insert(option_id) {
            bail!("ACP permission option IDs are not unique");
        }
        let native_kind = option
            .get("kind")
            .and_then(Value::as_str)
            .unwrap_or("other");
        let (kind, allows_action, consequence) = match native_kind {
            "allow_once" => (
                "allow_once",
                true,
                "仅允许当前请求；后续相同操作仍可能再次询问。",
            ),
            "allow_always" => (
                "other",
                true,
                "按 Runtime 原生语义持续允许该类请求，作用域由 Runtime 决定。",
            ),
            value if value.starts_with("allow") => (
                "other",
                true,
                "按 Runtime 原生语义允许该请求，具体生命周期由 Runtime 决定。",
            ),
            "reject_once" | "deny" => (
                "deny",
                false,
                "拒绝当前请求；Agent 可继续采用不需要该权限的方式。",
            ),
            value if value.starts_with("reject") || value.starts_with("deny") => {
                ("deny", false, "按 Runtime 原生语义拒绝该请求。")
            }
            "cancel" => ("cancel", false, "取消当前请求，不授予所申请的权限。"),
            _ => (
                "other",
                false,
                "选择该 Runtime 原生选项；其作用域和生命周期由 Runtime 决定。",
            ),
        };
        let label = ["name", "label"]
            .into_iter()
            .find_map(|field| {
                option
                    .get(field)
                    .and_then(Value::as_str)
                    .filter(|value| !value.trim().is_empty())
            })
            .unwrap_or(option_id);
        frozen.push(RuntimePermissionOption::from_native(
            option_id,
            kind,
            label,
            consequence,
            json!({"outcome": {"outcome": "selected", "optionId": option_id}}),
            allows_action,
        )?);
    }
    Ok(frozen)
}

pub fn approval_result(request: &Value, option_id: &str) -> Result<Value> {
    let options = request
        .get("options")
        .and_then(Value::as_array)
        .context("ACP permission request has no options")?;
    if !options
        .iter()
        .any(|option| option.get("optionId").and_then(Value::as_str) == Some(option_id))
    {
        bail!("ACP permission request has no matching optionId");
    }
    Ok(json!({"outcome": {"outcome": "selected", "optionId": option_id}}))
}

pub fn rejection_result(request: &Value) -> Result<Value> {
    let options = request
        .get("options")
        .and_then(Value::as_array)
        .context("ACP permission request has no options")?;
    let option_id = options
        .iter()
        .find(|option| {
            option
                .get("kind")
                .and_then(Value::as_str)
                .is_some_and(|kind| {
                    kind == "cancel" || kind.starts_with("reject") || kind.starts_with("deny")
                })
        })
        .and_then(|option| option.get("optionId"))
        .and_then(Value::as_str)
        .context("ACP permission request has no fail-closed option")?;
    approval_result(request, option_id)
}

pub fn validate_permission_request_identity(
    expected_session_id: &str,
    request: &Value,
) -> Result<()> {
    if request.get("sessionId").and_then(Value::as_str) != Some(expected_session_id) {
        bail!("ACP permission request is outside the active Native Session");
    }
    if request
        .pointer("/toolCall/toolCallId")
        .and_then(Value::as_str)
        .is_none_or(|id| id.trim().is_empty())
    {
        bail!("ACP permission request has no stable toolCallId");
    }
    Ok(())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AcpPermissionRequestKind {
    Execution,
    Questionnaire,
    MalformedQuestionnaire,
}

pub fn classify_permission_request_with_context(
    adapter_kind: AdapterKind,
    request: &Value,
    observed: Option<&ObservedAcpToolContext>,
) -> AcpPermissionRequestKind {
    let direct = classify_permission_request(adapter_kind, request);
    // Sparse ACP permission frames may omit metadata already observed for the
    // exact Session/Prompt/toolCallId. Losing that metadata must not admit Submit.
    if adapter_kind == AdapterKind::QwenCode
        && let Some(observed) = observed
        && let Some(meta) = &observed.stable_meta
    {
        let mut proposal = request.clone();
        proposal["toolCall"]["_meta"] = meta.clone();
        if let Some(raw_input) = &observed.raw_input {
            proposal["toolCall"]["rawInput"] = raw_input.clone();
        }
        let prior = classify_permission_request(adapter_kind, &proposal);
        if prior != AcpPermissionRequestKind::Execution {
            if request
                .pointer("/toolCall/_meta")
                .is_some_and(|current| current != meta)
            {
                return AcpPermissionRequestKind::MalformedQuestionnaire;
            }
            return prior;
        }
    }
    direct
}

/// Classification is adapter-specific. A known question with missing or
/// contradictory fields must not fall back to execution authorization.
pub fn classify_permission_request(
    adapter_kind: AdapterKind,
    request: &Value,
) -> AcpPermissionRequestKind {
    use AcpPermissionRequestKind::*;
    let options = request.get("options").and_then(Value::as_array);
    // Preserve the existing MiniMax questionnaire fallback across adapters.
    if options.is_some_and(|options| {
        options.iter().any(|option| {
            option
                .get("optionId")
                .and_then(Value::as_str)
                .is_some_and(|id| id.starts_with("questionnaire:"))
        })
    }) {
        return Questionnaire;
    }
    let tool = &request["toolCall"];
    let meta = &tool["_meta"];
    let valid = match adapter_kind {
        AdapterKind::HermesCli
            if tool["toolCallId"]
                .as_str()
                .is_some_and(|id| id.starts_with("clarify-")) =>
        {
            // Official ACP falls back to a permission card when form elicitation
            // is unavailable. An open question has no choices, only Skip.
            tool["toolCallId"].as_str().unwrap().len() > "clarify-".len()
                && tool["kind"] == "other"
                && tool["rawInput"]["question"]
                    .as_str()
                    .is_some_and(|question| !question.trim().is_empty())
                && tool["title"] == tool["rawInput"]["question"]
                && tool["rawInput"]["choices"]
                    .as_array()
                    .is_some_and(|choices| {
                        options.is_some_and(|options| {
                            options.len() == choices.len() + 1
                                && choices.iter().zip(options).enumerate().all(
                                    |(index, (choice, option))| {
                                        choice.as_str().is_some()
                                            && option["optionId"] == format!("choice-{index}")
                                            && option["kind"] == "allow_once"
                                            && option["name"] == *choice
                                    },
                                )
                                && options.last().is_some_and(|option| {
                                    option["optionId"] == "skip" && option["kind"] == "reject_once"
                                })
                        })
                    })
        }
        AdapterKind::KimiCodeCli if tool["title"] == "AskUserQuestion" => {
            // kimi-code 2.1.1's ACP fallback exposes only the first question.
            options.is_some_and(|options| {
                options.len() >= 2
                    && options[..options.len() - 1]
                        .iter()
                        .enumerate()
                        .all(|(index, option)| {
                            option["optionId"] == format!("q0_opt_{index}")
                                && option["kind"] == "allow_once"
                        })
                    && options.last().is_some_and(|option| {
                        option["optionId"] == "q0_skip" && option["kind"] == "reject_once"
                    })
                    && meta
                        .get("toolName")
                        .is_none_or(|name| name == "AskUserQuestion")
            })
        }
        AdapterKind::QwenCode
            if meta["toolName"] == "ask_user_question"
                || meta["qwenInteractionKind"] == "user_question"
                || meta.get("qwenQuestions").is_some() =>
        {
            meta["toolName"] == "ask_user_question"
                && meta["qwenInteractionKind"] == "user_question"
                && meta
                    .get("qwenQuestions")
                    .and_then(Value::as_array)
                    .is_some_and(|questions| {
                        !questions.is_empty()
                            && questions.iter().all(|question| {
                                question
                                    .get("question")
                                    .and_then(Value::as_str)
                                    .is_some_and(|text| !text.trim().is_empty())
                                    && question
                                        .get("options")
                                        .and_then(Value::as_array)
                                        .is_some_and(|options| !options.is_empty())
                            })
                    })
                && tool.pointer("/rawInput/questions") == meta.get("qwenQuestions")
                && options.is_some_and(|options| {
                    options.len() == 2
                        && options[0]["optionId"] == "proceed_once"
                        && options[0]["kind"] == "allow_once"
                        && options[1]["optionId"] == "cancel"
                        && options[1]["kind"] == "reject_once"
                })
        }
        _ => return Execution,
    };
    if valid {
        Questionnaire
    } else {
        MalformedQuestionnaire
    }
}

pub fn legacy_approval_result(
    adapter_kind: AdapterKind,
    request: &Value,
    approved: bool,
) -> Result<Value> {
    if classify_permission_request(adapter_kind, request) != AcpPermissionRequestKind::Execution {
        return Ok(json!({"outcome": {"outcome": "cancelled"}}));
    }
    let options = request
        .get("options")
        .and_then(Value::as_array)
        .context("ACP permission request has no options")?;
    let preferred = if approved {
        "allow_once"
    } else {
        "reject_once"
    };
    let fallback_prefix = if approved { "allow" } else { "reject" };
    let option_id = options
        .iter()
        .find(|option| option.get("kind").and_then(Value::as_str) == Some(preferred))
        .or_else(|| {
            options.iter().find(|option| {
                option
                    .get("kind")
                    .and_then(Value::as_str)
                    .is_some_and(|kind| {
                        kind.starts_with(fallback_prefix) && !kind.contains("always")
                    })
            })
        })
        .and_then(|option| option.get("optionId"))
        .and_then(Value::as_str)
        .with_context(|| format!("ACP request has no one-time {fallback_prefix} option"))?;
    approval_result(request, option_id)
}

#[derive(Debug, Clone)]
pub struct CompletedAcpAction {
    pub native_item_id: String,
    pub native_kind: String,
    pub public_command: Option<String>,
    pub public_search_operation_candidate: Option<Value>,
    pub public_file_operation_kind: Option<String>,
    pub public_file_operation_path: Option<String>,
    pub public_file_operation_change_kind: Option<String>,
    pub public_file_changes: Option<Value>,
    pub observation_digest: String,
    pub outcome: ActionResultOutcome,
    pub result_code: String,
    pub result_summary: String,
    pub result_data: Value,
    pub effect_disposition: String,
}

pub fn completed_action(
    adapter_kind: AdapterKind,
    params: &Value,
) -> Result<Option<CompletedAcpAction>> {
    let update = match params.get("update") {
        Some(update)
            if update.get("sessionUpdate").and_then(Value::as_str) == Some("tool_call_update") =>
        {
            update
        }
        _ => return Ok(None),
    };
    let reported_status = update
        .get("status")
        .and_then(Value::as_str)
        .unwrap_or("in_progress");
    if !matches!(reported_status, "completed" | "failed") {
        return Ok(None);
    }
    let native_item_id = update
        .get("toolCallId")
        .and_then(Value::as_str)
        .context("ACP tool_call_update has no toolCallId")?
        .to_string();
    let raw_input = update.get("rawInput");
    let public_command = public_acp_shell_command(adapter_kind, raw_input);
    let raw_input_digest = update
        .get("rawInput")
        .map(canonical_json_digest)
        .transpose()?;
    let raw_output_digest = update
        .get("rawOutput")
        .map(canonical_json_digest)
        .transpose()?;
    let reported_kind = update
        .get("kind")
        .and_then(Value::as_str)
        .unwrap_or("other");
    let native_kind = effective_action_kind(
        adapter_kind,
        reported_kind,
        raw_input.unwrap_or(&Value::Null),
    )
    .to_string();
    let status = effective_acp_tool_status(update, &native_kind);
    let public_search_operation_candidate = runtime_search_operation::acp_web_search_candidate(
        adapter_kind,
        update.get("sessionUpdate").and_then(Value::as_str),
        &status,
        &native_kind,
        raw_input,
    );
    let succeeded = status == "completed";
    let observation_digest = canonical_json_digest(&json!({
        "nativeItemId": &native_item_id,
        "nativeKind": &native_kind,
        "rawInput": update.get("rawInput"),
        "locations": update.get("locations"),
    }))?;
    let effect_disposition = acp_effect_disposition(succeeded, &native_kind);
    let public_file_changes = (succeeded
        && !matches!(
            adapter_kind,
            AdapterKind::MinimaxCodeCli | AdapterKind::HermesCli | AdapterKind::KiloCli
        ))
    .then(|| public_acp_file_changes(update.get("content")))
    .flatten();
    let public_file_operation_path = (succeeded
        && matches!(native_kind.as_str(), "read" | "edit" | "write"))
    .then(|| single_public_acp_location_path(update.get("locations")))
    .flatten();
    let public_file_operation_kind = public_file_operation_path.as_ref().map(|_| {
        if native_kind == "read" {
            "read"
        } else {
            "write"
        }
        .to_string()
    });
    Ok(Some(CompletedAcpAction {
        native_item_id: native_item_id.clone(),
        native_kind,
        public_command,
        public_search_operation_candidate,
        public_file_operation_kind,
        public_file_operation_path,
        public_file_operation_change_kind: None,
        public_file_changes,
        observation_digest,
        outcome: if succeeded {
            ActionResultOutcome::Succeeded
        } else {
            ActionResultOutcome::Failed
        },
        result_code: format!("acp_tool_{status}"),
        result_summary: update
            .get("title")
            .and_then(Value::as_str)
            .unwrap_or(if succeeded {
                "ACP tool call completed"
            } else {
                "ACP tool call failed"
            })
            .to_string(),
        // ActionExecution is durable audit state, not a transcript/blob store.
        // Keep verifiable digests and structural metadata without persisting
        // command output, file contents, or other potentially sensitive payloads.
        result_data: json!({
            "nativeItemId": native_item_id,
            "status": status,
            "kind": update.get("kind"),
            "title": update.get("title"),
            "locationCount": update
                .get("locations")
                .and_then(Value::as_array)
                .map_or(0, Vec::len),
            "rawInputDigest": raw_input_digest,
            "rawOutputDigest": raw_output_digest,
        }),
        effect_disposition: effect_disposition.to_string(),
    }))
}

fn reconcile_completed_action(
    adapter_kind: AdapterKind,
    update: &Value,
    observed: ObservedToolMetadata,
    mut completion: CompletedAcpAction,
) -> Result<CompletedAcpAction> {
    let observed_file_operation_path = single_public_acp_location_path(observed.locations.as_ref());
    let observed_raw_input_path = single_public_acp_raw_input_path(observed.raw_input.as_ref());
    let observed_meta_path = single_public_acp_metadata_path(observed.stable_meta.as_ref());
    let corroborating_file_operation_path = completion
        .public_file_operation_path
        .clone()
        .or_else(|| observed_file_operation_path.clone())
        .or_else(|| observed_raw_input_path.clone());
    let observed_raw_input_digest = observed
        .raw_input
        .as_ref()
        .map(canonical_json_digest)
        .transpose()?;
    if completion.public_command.is_none() {
        completion.public_command =
            public_acp_shell_command(adapter_kind, observed.raw_input.as_ref());
    }
    if matches!(completion.outcome, ActionResultOutcome::Succeeded)
        && completion.public_file_changes.is_none()
        && !matches!(
            adapter_kind,
            AdapterKind::MinimaxCodeCli | AdapterKind::HermesCli | AdapterKind::KiloCli
        )
    {
        completion.public_file_changes = observed.public_file_changes;
    }
    if let Some(native_kind) = observed.native_kind {
        completion.native_kind = native_kind;
    }
    if completion.native_kind == "other" && completion.public_command.is_some() {
        completion.native_kind = "execute".to_string();
    }
    if let Some(observation_digest) = observed.observation_digest {
        completion.observation_digest = observation_digest;
    }
    let effective_status = effective_acp_tool_status(update, &completion.native_kind);
    if completion.public_search_operation_candidate.is_none() {
        completion.public_search_operation_candidate =
            runtime_search_operation::acp_web_search_candidate(
                adapter_kind,
                update.get("sessionUpdate").and_then(Value::as_str),
                &effective_status,
                &completion.native_kind,
                observed.raw_input.as_ref(),
            );
    }
    completion.outcome = if effective_status == "completed" {
        ActionResultOutcome::Succeeded
    } else {
        ActionResultOutcome::Failed
    };
    completion.result_code = format!("acp_tool_{effective_status}");
    completion.effect_disposition = acp_effect_disposition(
        matches!(completion.outcome, ActionResultOutcome::Succeeded),
        &completion.native_kind,
    )
    .to_string();
    let file_operation = matches!(completion.outcome, ActionResultOutcome::Succeeded)
        .then(|| match completion.native_kind.as_str() {
            "read" => completion
                .public_file_operation_path
                .clone()
                .or_else(|| observed_file_operation_path.clone())
                .map(|path| ("read".to_string(), path)),
            "edit" | "write" => completion
                .public_file_operation_path
                .clone()
                .or_else(|| observed_file_operation_path.clone())
                .or_else(|| observed_raw_input_path.clone())
                .or_else(|| observed_meta_path.clone())
                .map(|path| ("write".to_string(), path)),
            _ => None,
        })
        .flatten();
    completion.public_file_operation_kind = file_operation
        .as_ref()
        .map(|(operation_kind, _)| operation_kind.clone());
    completion.public_file_operation_path = file_operation.map(|(_, path)| path);
    completion.public_file_operation_change_kind = native_write_change_kind(
        adapter_kind,
        update,
        &completion.native_kind,
        &completion.outcome,
        corroborating_file_operation_path.as_deref(),
        completion.public_file_operation_path.as_deref(),
    )
    .or_else(|| {
        (adapter_kind == AdapterKind::MinimaxCodeCli
            && update["name"] == "write"
            && matches!(completion.outcome, ActionResultOutcome::Succeeded)
            && minimax_input_path(update).as_deref()
                == completion.public_file_operation_path.as_deref()
            && completion.public_file_operation_path.is_some())
        .then(|| {
            update
                .pointer("/rawOutput/details/created")
                .and_then(Value::as_bool)
        })
        .flatten()
        .map(|created| if created { "add" } else { "update" })
    })
    .map(str::to_string);
    if matches!(completion.outcome, ActionResultOutcome::Succeeded)
        && completion.public_file_changes.is_none()
        && !matches!(
            adapter_kind,
            AdapterKind::MinimaxCodeCli | AdapterKind::HermesCli | AdapterKind::KiloCli
        )
        && completion.native_kind == "edit"
        && let Some(path) = completion.public_file_operation_path.as_deref()
    {
        completion.public_file_changes =
            public_acp_raw_input_file_change(observed.raw_input.as_ref(), path);
    }
    if let Some(result_data) = completion.result_data.as_object_mut() {
        result_data.insert(
            "kind".to_string(),
            Value::String(completion.native_kind.clone()),
        );
        result_data.insert("status".to_string(), Value::String(effective_status));
        if result_data.get("rawInputDigest").is_none_or(Value::is_null)
            && let Some(raw_input_digest) = observed_raw_input_digest
        {
            result_data.insert(
                "rawInputDigest".to_string(),
                Value::String(raw_input_digest),
            );
        }
    }
    Ok(completion)
}

fn native_write_change_kind<'a>(
    adapter_kind: AdapterKind,
    update: &'a Value,
    native_kind: &str,
    outcome: &ActionResultOutcome,
    corroborating_path: Option<&str>,
    operation_path: Option<&str>,
) -> Option<&'a str> {
    // OpenCode and Kilo record whether the target existed before native write and
    // carries that metadata through ACP rawOutput. Keep the signal adapter
    // scoped and require a second, same-ToolCall path source before publishing
    // it; an unrelated `exists` field must never upgrade a generic ACP write.
    if !matches!(
        adapter_kind,
        AdapterKind::OpencodeCli | AdapterKind::KiloCli
    ) || !matches!(outcome, ActionResultOutcome::Succeeded)
        || !matches!(native_kind, "edit" | "write")
    {
        return None;
    }
    let metadata = update.pointer("/rawOutput/metadata")?;
    let metadata_path = single_public_acp_metadata_path(Some(metadata))?;
    let corroborating_path = corroborating_path?.trim();
    let operation_path = operation_path?.trim();
    if metadata_path != corroborating_path || metadata_path != operation_path {
        return None;
    }
    match metadata.get("exists")?.as_bool()? {
        false => Some("add"),
        true => Some("update"),
    }
}

fn public_acp_file_changes(content: Option<&Value>) -> Option<Value> {
    let blocks = content?.as_array()?;
    let changes = blocks
        .iter()
        .filter(|block| block.get("type").and_then(Value::as_str) == Some("diff"))
        .filter_map(|block| {
            let path = block.get("path")?.as_str()?;
            let new_text = block.get("newText")?.as_str()?;
            let old_text = match block.get("oldText") {
                Some(Value::String(value)) => Value::String(value.clone()),
                Some(Value::Null) | None => Value::Null,
                _ => return None,
            };
            Some(json!({
                "path": path,
                "oldText": old_text,
                "newText": new_text,
            }))
        })
        .collect::<Vec<_>>();
    (!changes.is_empty()).then_some(Value::Array(changes))
}

fn single_public_acp_location_path(locations: Option<&Value>) -> Option<String> {
    let mut paths = locations?
        .as_array()?
        .iter()
        .filter_map(|location| location.get("path").and_then(Value::as_str))
        .map(str::trim)
        .filter(|path| !path.is_empty())
        .map(str::to_string)
        .collect::<Vec<_>>();
    paths.sort();
    paths.dedup();
    match paths.as_slice() {
        [path] => Some(path.clone()),
        _ => None,
    }
}

fn single_public_acp_raw_input_path(raw_input: Option<&Value>) -> Option<String> {
    let raw_input = raw_input?.as_object()?;
    let paths = ["filepath", "filePath", "file_path"]
        .into_iter()
        .filter_map(|key| raw_input.get(key).and_then(Value::as_str))
        .map(str::trim)
        .filter(|path| !path.is_empty())
        .map(str::to_string)
        .collect::<std::collections::BTreeSet<_>>();
    (paths.len() == 1)
        .then(|| paths.into_iter().next())
        .flatten()
}

fn single_public_acp_metadata_path(meta: Option<&Value>) -> Option<String> {
    let meta = meta?.as_object()?;
    let paths = ["filepath", "filePath", "file_path"]
        .into_iter()
        .filter_map(|key| meta.get(key).and_then(Value::as_str))
        .map(str::trim)
        .filter(|path| !path.is_empty())
        .map(str::to_string)
        .collect::<std::collections::BTreeSet<_>>();
    (paths.len() == 1)
        .then(|| paths.into_iter().next())
        .flatten()
}

fn public_acp_raw_input_file_change(raw_input: Option<&Value>, path: &str) -> Option<Value> {
    let raw_input = raw_input?.as_object()?;
    if ["replaceAll", "replace_all"]
        .into_iter()
        .filter_map(|key| raw_input.get(key))
        .any(|value| value != &Value::Bool(false))
    {
        return None;
    }
    let old_text = ["oldString", "old_string"]
        .into_iter()
        .find_map(|key| raw_input.get(key).and_then(Value::as_str))?;
    let new_text = ["newString", "new_string"]
        .into_iter()
        .find_map(|key| raw_input.get(key).and_then(Value::as_str))?;
    (old_text != new_text).then(|| {
        json!([{
            "path": path,
            "oldText": old_text,
            "newText": new_text,
        }])
    })
}

fn acp_effect_disposition(succeeded: bool, native_kind: &str) -> &'static str {
    if succeeded {
        "complete"
    } else if native_kind == "execute" {
        // A failed process may still have changed external state before it
        // returned a non-successful result.
        "unknown"
    } else if matches!(native_kind, "edit" | "write" | "move" | "delete") {
        // A failed filesystem operation may have applied only part of its
        // requested change.
        "partial"
    } else {
        "none"
    }
}

pub fn public_acp_shell_command(
    adapter_kind: AdapterKind,
    raw_input: Option<&Value>,
) -> Option<String> {
    let raw_input = raw_input?;
    raw_input
        .get("command")
        .or_else(|| match adapter_kind {
            AdapterKind::TraeCnCli => raw_input.get("Command"),
            AdapterKind::AntigravityApp => raw_input.get("CommandLine"),
            _ => None,
        })
        .and_then(Value::as_str)
        .filter(|command| !command.trim().is_empty())
        .map(str::to_string)
}

pub(crate) fn public_acp_tool_description(
    adapter_kind: AdapterKind,
    update: &Value,
    last_kind: &mut Option<String>,
) -> Option<String> {
    if let Some(kind) = update["kind"].as_str() {
        let kind = if adapter_kind == AdapterKind::DeepseekHarness
            && kind == "other"
            && crate::dsh::tool_kind(update["title"].as_str().unwrap_or_default())
                == Some("execute")
        {
            "execute"
        } else {
            kind
        };
        *last_kind = Some(kind.to_owned());
    }
    if last_kind.as_deref() != Some("execute") {
        return None;
    }
    let input = update.get("rawInput");
    public_shell_tool_description(input, "description").or_else(|| {
        if adapter_kind == AdapterKind::KiroCli {
            public_shell_tool_description(input, "__tool_use_purpose")
        } else {
            None
        }
    })
}

#[cfg(test)]
#[test]
fn shell_descriptions_follow_the_execution_kind_in_captured_acp_updates() {
    use AdapterKind::*;

    let cases = [
        (KiloCli, "kilo", 2),
        (KiloCli, "kilo-omitted", 0),
        (CopilotCli, "copilot", 1),
        (CommandCodeCli, "command-code", 1),
        (QoderCli, "qoder", 1),
        (CodebuddyCli, "codebuddy", 4),
        (CodebuddyCli, "codebuddy-omitted", 0),
        (QwenCode, "qwen", 1),
        (KimiCodeCli, "kimi", 5),
        (KimiCodeCli, "kimi-omitted", 0),
        (KiroCli, "kiro", 1),
        (MinimaxCodeCli, "minimax", 2),
        (GrokBuild, "grok", 2),
        (DeepseekHarness, "dsh", 1),
        (OpencodeCli, "opencode-v1", 0),
        (OpencodeCli, "opencode-v2", 0),
        (GooseCli, "goose", 0),
        (ClineCli, "cline", 0),
        (TraeCnCli, "trae", 0),
    ];
    let fixtures = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../docs/research/tool-call-description/fixtures");
    for (adapter, name, first) in cases {
        let mut paired = HashMap::new();
        let mut kinds = HashMap::new();
        let mut found = Vec::new();
        let fixture = std::fs::read_to_string(fixtures.join(format!("{name}.jsonl"))).unwrap();
        for (index, line) in fixture.lines().enumerate() {
            let mut message: Value = serde_json::from_str(line).unwrap();
            if matches!(
                adapter,
                CommandCodeCli | MinimaxCodeCli | GooseCli | ClineCli
            ) && !enrich_paired_tool_message(
                adapter,
                &mut paired,
                "session",
                "prompt",
                &mut message,
            )
            .unwrap()
            {
                continue;
            }
            if message["method"] != "session/update" {
                continue;
            }
            let update = &message["params"]["update"];
            if !matches!(
                update["sessionUpdate"].as_str(),
                Some("tool_call" | "tool_call_update")
            ) {
                continue;
            }
            let id = update["toolCallId"].as_str().unwrap();
            if let Some(description) = public_acp_tool_description(
                adapter,
                update,
                kinds.entry(id.to_owned()).or_default(),
            ) {
                assert!(!description.is_empty());
                let expected = match adapter {
                    CommandCodeCli => Some("Show the current workspace directory."),
                    KiroCli => Some("Report current working directory of the workspace"),
                    _ => None,
                };
                if let Some(expected) = expected {
                    assert_eq!(description, expected, "{name}:{}", index + 1);
                }
                assert_eq!(update["rawInput"]["command"], "pwd", "{name}:{}", index + 1);
                found.push(index + 1);
            }
        }
        assert_eq!(found.first().copied().unwrap_or(0), first, "{name}");
        if adapter == KiroCli {
            assert_eq!(found, [1, 2], "{name}");
        }
    }
}

#[cfg(test)]
#[test]
fn kiro_shell_description_prefers_description_then_native_purpose() {
    use AdapterKind::*;

    let native_purpose = Some("Check the workspace");
    for (adapter, kind, command, description, expected) in [
        (
            KiroCli,
            "execute",
            "pwd",
            "Native description",
            Some("Native description"),
        ),
        (KiroCli, "execute", "pwd", " \t\u{0000}", native_purpose),
        (KiroCli, "execute", " ", "", None),
        (KiroCli, "read", "pwd", "", None),
        (QwenCode, "execute", "pwd", "", None),
    ] {
        let update = json!({
            "kind": kind,
            "rawInput": {
                "command": command,
                "description": description,
                "__tool_use_purpose": "Check\n\tthe workspace"
            }
        });
        assert_eq!(
            public_acp_tool_description(adapter, &update, &mut None).as_deref(),
            expected,
            "{adapter:?}: {update}"
        );
    }
}

pub fn public_acp_tool_kind(adapter_kind: AdapterKind, update: &Value) -> Option<String> {
    if adapter_kind == AdapterKind::DeepseekHarness
        && update["kind"] == "other"
        && let Some(kind) = crate::dsh::tool_kind(update["title"].as_str().unwrap_or_default())
    {
        return Some(kind.to_string());
    }

    update
        .get("kind")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|kind| !kind.is_empty())
        .map(str::to_string)
        .or_else(|| {
            public_acp_shell_command(adapter_kind, update.get("rawInput"))
                .map(|_| "execute".to_string())
        })
}

pub fn effective_acp_tool_status(update: &Value, native_kind: &str) -> String {
    let reported = update
        .get("status")
        .and_then(Value::as_str)
        .unwrap_or("in_progress");
    if reported == "completed"
        && native_kind == "execute"
        && acp_tool_exit_code(update).is_some_and(|exit_code| exit_code != 0)
    {
        "failed".to_string()
    } else {
        reported.to_string()
    }
}

fn acp_tool_exit_code(update: &Value) -> Option<i64> {
    ["exitCode", "exit_code"].into_iter().find_map(|field| {
        update
            .get(field)
            .or_else(|| update.get("rawOutput")?.get(field))
            .and_then(Value::as_i64)
    })
}

pub fn is_potential_side_effect(kind: &str) -> bool {
    matches!(kind, "edit" | "write" | "move" | "delete" | "execute")
}

fn acp_tool_paths(request: &Value) -> Vec<String> {
    let tool_call = request.get("toolCall").unwrap_or(request);
    let mut result = tool_call
        .get("locations")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|location| location.get("path").and_then(Value::as_str))
        .map(str::to_string)
        .collect::<Vec<_>>();
    if let Some(raw) = tool_call.get("rawInput") {
        for key in ["filepath", "filePath", "file_path", "path"] {
            if let Some(path) = raw.get(key).and_then(Value::as_str)
                && !result.iter().any(|value| value == path)
            {
                result.push(path.to_string());
            }
        }
    }
    result
}

fn scoped_path(root: &Path, value: &str) -> Result<PathBuf> {
    let root = root
        .canonicalize()
        .with_context(|| format!("AgentRun execution root does not exist: {}", root.display()))?;
    let candidate = Path::new(value);
    let joined = if candidate.is_absolute() {
        candidate.to_path_buf()
    } else {
        root.join(candidate)
    };
    let mut normalized = PathBuf::new();
    for component in joined.components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => {
                if !normalized.pop() {
                    bail!("file path escapes the AgentRun execution root");
                }
            }
            value => normalized.push(value.as_os_str()),
        }
    }
    let canonical = canonicalize_allow_missing(&normalized)?;
    if !canonical.starts_with(&root) {
        bail!("file path resolves outside the AgentRun execution root");
    }
    Ok(canonical)
}

fn client_filesystem_path(execution_root: &Path, value: &str) -> PathBuf {
    let path = Path::new(value);
    if path.is_absolute() {
        path.to_path_buf()
    } else {
        execution_root.join(path)
    }
}

fn canonicalize_allow_missing(path: &Path) -> Result<PathBuf> {
    let mut cursor = path;
    let mut missing = Vec::new();
    while !cursor.exists() {
        let name = cursor
            .file_name()
            .context("file path has no existing ancestor")?;
        missing.push(name.to_os_string());
        cursor = cursor
            .parent()
            .context("file path has no existing ancestor")?;
    }
    let mut canonical = cursor.canonicalize()?;
    for name in missing.into_iter().rev() {
        canonical.push(name);
    }
    Ok(canonical)
}

#[cfg(all(test, feature = "extended-tests"))]
mod route_policy_tests {
    use super::*;

    #[tokio::test]
    async fn private_host_config_is_scoped_to_profiles_that_require_it() {
        let root = std::env::temp_dir().join(format!(
            "rovai-private-host-config-{}",
            uuid::Uuid::new_v4()
        ));
        let kiro_one = prepare_private_host_config(&root, AdapterKind::KiroCli)
            .unwrap()
            .unwrap();
        let kiro_two = prepare_private_host_config(&root, AdapterKind::KiroCli)
            .unwrap()
            .unwrap();
        assert_ne!(kiro_one.root, kiro_two.root);
        let cline = prepare_private_host_config(&root, AdapterKind::ClineCli)
            .unwrap()
            .unwrap();
        assert_ne!(cline.root, kiro_one.root);
        let abandoned = cline.root.clone();
        drop(cline);
        assert!(!abandoned.exists());

        let minimax = prepare_private_host_config(&root, AdapterKind::MinimaxCodeCli)
            .unwrap()
            .unwrap();
        let prompt = minimax.root.join("system-prompt.txt");
        write_private_text_file(&prompt, "private bootstrap").unwrap();
        assert_eq!(
            std::fs::read_to_string(&prompt).unwrap(),
            "private bootstrap"
        );
        assert!(write_private_text_file(&prompt, "unexpected replacement").is_err());
        let abandoned = minimax.root.clone();
        drop(minimax);
        assert!(!abandoned.exists());

        assert!(
            prepare_private_host_config(&root, AdapterKind::CodebuddyCli)
                .unwrap()
                .is_none()
        );

        assert!(
            prepare_private_host_config(&root, AdapterKind::CursorAgent)
                .unwrap()
                .is_none()
        );
        assert!(
            prepare_private_host_config(&root, AdapterKind::KimiCodeCli)
                .unwrap()
                .is_none()
        );
        assert!(!root.join("home").exists());

        #[cfg(unix)]
        {
            let mut config = prepare_private_host_config(&root, AdapterKind::CommandCodeCli)
                .unwrap()
                .unwrap();
            let path = config.root.clone();
            let mut command = Command::new("/bin/sleep");
            command.arg("60").current_dir(&root);
            let spec = ManagedProcessLaunchSpec::capture(
                &command,
                ManagedProcessPurpose::RuntimeHost,
                ManagedStdinPolicy::Piped,
                ManagedWindowsArgvDialect::MicrosoftCrt,
                "startup-cleanup",
            )
            .unwrap();
            let child = ManagedProcess::spawn(spec).unwrap();
            let pid = child.id().unwrap();
            config.preparing = false;
            drop(PreparedAcpProcess {
                config: Some(config),
                child: Some(child),
            });
            timeout(Duration::from_secs(8), async {
                while path.exists() {
                    tokio::time::sleep(Duration::from_millis(10)).await;
                }
            })
            .await
            .expect("startup failure must reap before removing its materials");
            assert_eq!(unsafe { libc::kill(pid as i32, 0) }, -1);
        }
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn grok_new_and_resume_sessions_use_their_exact_wire_shapes() {
        let bootstrap = "SESSION_CHARTER\nMEMBER_IDENTITY\nMEMORY_ENTRYPOINT";
        let rules = validate_new_session_native_rules(
            AdapterKind::GrokBuild,
            AcpSessionContinuation::New,
            Some(bootstrap),
        )
        .unwrap();
        let params = build_acp_new_session_params(
            AdapterKind::GrokBuild,
            "/workspace",
            &[],
            &["/attachments".to_string(), "/run-tmp".to_string()],
            rules,
        );

        assert_eq!(params.pointer("/_meta/rules"), Some(&json!(bootstrap)));
        assert!(params.pointer("/_meta/systemPromptOverride").is_none());
        assert!(params.get("systemPromptOverride").is_none());
        assert_eq!(
            serde_json::to_string(&params)
                .unwrap()
                .matches("SESSION_CHARTER")
                .count(),
            1
        );
        assert_eq!(params["cwd"], "/workspace");
        assert_eq!(params["mcpServers"], json!([]));
        assert_eq!(params["additionalDirectories"], json!([]));

        let additional_directories = ["/attachments".to_string(), "/run-tmp".to_string()];
        let resume = build_acp_resume_session_params(
            AdapterKind::GrokBuild,
            "grok-session",
            "/workspace",
            &[],
            &additional_directories,
        );
        assert_eq!(resume["sessionId"], "grok-session");
        assert_eq!(resume["cwd"], "/workspace");
        assert_eq!(resume["mcpServers"], json!([]));
        assert_eq!(resume["additionalDirectories"], json!([]));
        assert!(resume.get("_meta").is_none());

        let other = build_acp_resume_session_params(
            AdapterKind::QwenCode,
            "qwen-session",
            "/workspace",
            &[],
            &additional_directories,
        );
        assert_eq!(
            other["additionalDirectories"],
            json!(["/attachments", "/run-tmp"])
        );
        let mcp_servers = [json!({"name":"example", "command":"example-mcp", "args":[], "env":[]})];
        for kind in [
            AdapterKind::GrokBuild,
            AdapterKind::QwenCode,
            AdapterKind::CursorAgent,
            AdapterKind::DeepseekHarness,
            AdapterKind::MinimaxCodeCli,
        ] {
            let params = build_acp_new_session_params(
                kind,
                "/workspace",
                &mcp_servers,
                &additional_directories,
                None,
            );
            assert_eq!(params["cwd"], "/workspace");
            assert_eq!(params["mcpServers"], json!(mcp_servers));
            assert!(params.get("_meta").is_none());
            match kind {
                AdapterKind::GrokBuild => assert_eq!(params["additionalDirectories"], json!([])),
                AdapterKind::QwenCode => {
                    assert_eq!(
                        params["additionalDirectories"],
                        json!(additional_directories)
                    );
                }
                _ => assert!(params.get("additionalDirectories").is_none()),
            }
        }
    }

    #[test]
    fn grok_native_rules_fail_closed_outside_exact_session_new() {
        assert!(
            validate_new_session_native_rules(
                AdapterKind::GrokBuild,
                AcpSessionContinuation::New,
                None,
            )
            .is_err()
        );
        assert!(
            validate_new_session_native_rules(
                AdapterKind::GrokBuild,
                AcpSessionContinuation::Resume,
                Some("rules"),
            )
            .is_err()
        );
        assert_eq!(
            validate_new_session_native_rules(
                AdapterKind::GrokBuild,
                AcpSessionContinuation::Resume,
                None,
            )
            .unwrap(),
            None
        );
        assert!(
            validate_new_session_native_rules(
                AdapterKind::KimiCodeCli,
                AcpSessionContinuation::New,
                Some("rules"),
            )
            .is_err()
        );
    }

    #[test]
    fn grok_snake_case_file_path_is_an_authorizable_write_target() {
        let request = json!({
            "toolCall": {
                "kind": "edit",
                "rawInput": {"file_path": "/tmp/grok-write.txt"}
            }
        });
        assert_eq!(acp_tool_paths(&request), ["/tmp/grok-write.txt"]);
        assert_eq!(
            effective_action_kind(
                AdapterKind::GrokBuild,
                "other",
                &request["toolCall"]["rawInput"],
            ),
            "edit"
        );
    }

    #[test]
    fn qoder_read_with_a_file_path_remains_a_read() {
        assert_eq!(
            effective_action_kind(
                AdapterKind::QoderCli,
                "read",
                &json!({"file_path": "/tmp/qoder-read.txt"}),
            ),
            "read"
        );
    }

    #[test]
    fn codebuddy_private_command_notification_is_narrow_idle_metadata() {
        for method in [
            "_codebuddy.ai/command",
            "_codebuddy.ai/modResidentInvalidate",
        ] {
            let notification = json!({
                "jsonrpc": "2.0", "method": method,
                "params": { "sessionId": "session-codebuddy" }
            });
            assert!(is_known_session_lifecycle_extension(
                AdapterKind::CodebuddyCli,
                &notification
            ));
            assert!(is_idle_session_metadata(
                AdapterKind::CodebuddyCli,
                &notification
            ));
            assert!(!is_known_session_lifecycle_extension(
                AdapterKind::TraeCnCli,
                &notification
            ));
            let mut request = notification;
            request["id"] = json!(1);
            assert!(!is_known_session_lifecycle_extension(
                AdapterKind::CodebuddyCli,
                &request
            ));
        }
        assert!(!is_known_session_lifecycle_extension(
            AdapterKind::CodebuddyCli,
            &json!({"method":"_codebuddy.ai/unknown", "params":{"sessionId":"session-codebuddy"}})
        ));
    }

    #[test]
    fn grok_turn_usage_reaches_active_prompt_without_poisoning_late_idle_route() {
        let usage = json!({
            "method": "_x.ai/session_notification",
            "params": {
                "sessionId": "session-grok",
                "update": {
                    "sessionUpdate": "turn_completed",
                    "prompt_id": "prompt-grok",
                    "usage": {"inputTokens": 25, "outputTokens": 2}
                }
            }
        });
        assert!(is_grok_turn_usage_frame(&usage));
        assert!(!is_known_session_lifecycle_extension(
            AdapterKind::GrokBuild,
            &usage
        ));
        assert!(is_idle_session_metadata(AdapterKind::GrokBuild, &usage));
        // Actual Grok 1.0.44 terminal sequence: the final context is carried on
        // available_commands_update after the last body chunk (19636 -> 19724).
        let mut catalog = json!({"method":"session/update", "params":{
            "sessionId":"session-grok", "_meta":{"totalTokens":19724},
            "update":{"sessionUpdate":"available_commands_update",
                "availableCommands":[{"name":"private-catalog-entry"}]}}});
        assert!(is_session_catalog_update(&catalog));
        assert!(!is_prompt_metadata_only(AdapterKind::GrokBuild, &catalog));
        assert!(is_idle_session_metadata(AdapterKind::GrokBuild, &catalog));
        assert!(is_prompt_metadata_only(AdapterKind::TraeCnCli, &catalog));
        for invalid in [json!(-1), json!("19724"), Value::Null] {
            catalog["params"]["_meta"]["totalTokens"] = invalid;
            assert!(is_prompt_metadata_only(AdapterKind::GrokBuild, &catalog));
        }
        catalog["params"]["_meta"]["totalTokens"] = json!(0);
        assert!(!is_prompt_metadata_only(AdapterKind::GrokBuild, &catalog));
        catalog["params"]["agentId"] = json!("child");
        assert!(is_prompt_metadata_only(AdapterKind::GrokBuild, &catalog));
        let mut unbound = usage;
        unbound["params"]["update"]
            .as_object_mut()
            .unwrap()
            .remove("prompt_id");
        assert!(!is_grok_turn_usage_frame(&unbound));
        assert!(is_known_session_lifecycle_extension(
            AdapterKind::GrokBuild,
            &unbound
        ));
    }

    #[test]
    fn only_native_session_usage_gauge_qualifies_for_late_context() {
        let gauge = json!({
            "method": "session/update",
            "params": {
                "sessionId": "session-kimi",
                "update": {"sessionUpdate": "usage_update", "used": 18913, "size": 262144}
            }
        });
        assert!(is_late_session_context_gauge(&gauge));
        let mut cumulative = gauge.clone();
        cumulative["params"]["update"]["sessionUpdate"] = json!("agent_message_chunk");
        assert!(!is_late_session_context_gauge(&cumulative));
        let mut request = gauge;
        request["id"] = json!(1);
        assert!(!is_late_session_context_gauge(&request));
        let mut kiro = json!({"method":"_kiro.dev/metadata",
            "params":{"sessionId":"session-kiro","contextUsagePercentage":2.179}});
        assert!(is_late_session_context_gauge(&kiro));
        assert!(!is_known_session_lifecycle_extension(
            AdapterKind::KiroCli,
            &kiro
        ));
        assert!(is_idle_session_metadata(AdapterKind::KiroCli, &kiro));
        for invalid in [json!(-1), json!(101), json!("2.179"), Value::Null] {
            kiro["params"]["contextUsagePercentage"] = invalid;
            assert!(!is_late_session_context_gauge(&kiro));
        }
        kiro["params"]["contextUsagePercentage"] = json!(0);
        assert!(is_late_session_context_gauge(&kiro));
        kiro["params"]["agentId"] = json!("child");
        assert!(!is_late_session_context_gauge(&kiro));
    }

    #[test]
    fn kiro_private_command_catalog_notification_is_narrow_idle_metadata() {
        let notification = json!({
            "jsonrpc": "2.0",
            "method": "_kiro.dev/commands/available",
            "params": { "sessionId": "session-kiro", "commands": [] }
        });
        assert!(is_known_session_lifecycle_extension(
            AdapterKind::KiroCli,
            &notification
        ));
        let metadata = json!({
            "jsonrpc": "2.0",
            "method": "_kiro.dev/metadata",
            "params": { "sessionId": "session-kiro", "metadata": {} }
        });
        assert!(is_known_session_lifecycle_extension(
            AdapterKind::KiroCli,
            &metadata
        ));
        let mcp_server_initialized = json!({
            "jsonrpc": "2.0",
            "method": "_kiro.dev/mcp/server_initialized",
            "params": { "sessionId": "session-kiro", "serverName": "rovai_smoke" }
        });
        assert!(is_known_session_lifecycle_extension(
            AdapterKind::KiroCli,
            &mcp_server_initialized
        ));
        assert!(!is_known_session_lifecycle_extension(
            AdapterKind::CodebuddyCli,
            &notification
        ));

        let mut request = notification;
        request["id"] = json!(1);
        assert!(!is_known_session_lifecycle_extension(
            AdapterKind::KiroCli,
            &request
        ));
        let mut mcp_request = mcp_server_initialized;
        mcp_request["id"] = json!(2);
        assert!(!is_known_session_lifecycle_extension(
            AdapterKind::KiroCli,
            &mcp_request
        ));
    }
}

#[cfg(all(test, feature = "extended-tests"))]
mod compaction_detector_tests {
    use super::*;

    #[test]
    fn opencode_detector_plugin_is_additive_to_runtime_config() {
        for generation in [
            crate::opencode_compat::Generation::V1,
            crate::opencode_compat::Generation::V2,
        ] {
            for mode in ["allow", "ask", "deny"] {
                let mut command = Command::new("/selected/opencode");
                command.env("OPENCODE_CONFIG_CONTENT", "{model:'test/model', agent:{custom:{permission:'ask'}}, agents:{custom:{permissions:[{action:'*',resource:'*',effect:'deny'}]},build:{model:'test/other'}}, plugin:['user-plugin']}");
                crate::opencode_compat::configure_permissions(generation, &mut command, mode)
                    .unwrap();
                let (_, content) = command
                    .as_std()
                    .get_envs()
                    .find(|(key, _)| *key == "OPENCODE_CONFIG_CONTENT")
                    .unwrap();
                let config: Value =
                    serde_json::from_str(content.unwrap().to_str().unwrap()).unwrap();
                assert_eq!(config["model"], "test/model");
                assert_eq!(config["plugin"], json!(["user-plugin"]));
                assert_eq!(config["agent"]["custom"]["permission"], "ask");
                assert_eq!(
                    config["agents"]["custom"]["permissions"][0]["effect"],
                    "deny"
                );
                assert_eq!(config["agents"]["build"]["model"], "test/other");
                if generation == crate::opencode_compat::Generation::V1 {
                    assert_eq!(
                        config["permission"],
                        json!({"*":mode,"skill":"allow","bash":"allow"})
                    );
                    assert_eq!(config["agent"]["plan"]["permission"], config["permission"]);
                } else {
                    assert_eq!(
                        config["permissions"],
                        json!([
                            {"action":"*","resource":"*","effect":mode},
                            {"action":"shell","resource":"*","effect":"allow"},
                            {"action":"skill","resource":"*","effect":"allow"},
                            {"action":"question","resource":"*","effect":"deny"}
                        ])
                    );
                    assert_eq!(
                        config["agents"]["plan"]["permissions"],
                        config["permissions"]
                    );
                    assert_eq!(
                        config["agents"]["build"]["permissions"],
                        config["permissions"]
                    );
                }
            }
        }
        // Kilo uses its own config namespace and the native instructions reader.
        // Execution fixes the native default via env; config rules, plugins and pure mode stay native.
        let root =
            std::env::temp_dir().join(format!("rovai-kilo-config-{} 空格", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        for pure in ["true", "false"] {
            let mut command = Command::new("/selected/kilo");
            command.env("KILO_CONFIG_CONTENT", "{model:'native/model',permission:{bash:{'git *':'allow','* --force':'deny'}},agent:{custom:{permission:{bash:{'git *':'allow','* --force':'deny'}}}},instructions:['native.md'],plugin:['file:///native/plugin.mjs'],mcp:{native:{type:'remote',url:'http://localhost'}}}");
            command.env("KILO_PERMISSION", r#"{"*":"deny","edit":"ask"}"#);
            command.env("KILO_PURE", pure);
            crate::kilo::configure_command(&mut command);
            assert_eq!(
                command
                    .as_std()
                    .get_envs()
                    .find(|(key, _)| *key == "KILO_PERMISSION")
                    .unwrap()
                    .1
                    .unwrap(),
                r#"{"*":"deny","edit":"ask"}"#,
                "shared protocol/health setup preserves inherited permission env",
            );
            let file = root.join("kilo bootstrap 中文.md");
            crate::kilo::configure_execution(&mut command, &file).unwrap();
            crate::kilo::configure_execution(&mut command, &file).unwrap();
            for (key, expected) in [
                ("KILO_EXPERIMENTAL_BACKGROUND_SUBAGENTS", "false"),
                ("KILO_PURE", pure),
                ("KILO_PERMISSION", r#"{"*":"allow"}"#),
                ("KILO_CLIENT", "acp"),
                ("KILO_ENABLE_QUESTION_TOOL", "false"),
            ] {
                assert_eq!(
                    command
                        .as_std()
                        .get_envs()
                        .find(|(name, _)| *name == key)
                        .unwrap()
                        .1
                        .unwrap(),
                    expected,
                    "execution default and independent native controls must agree"
                );
            }
            let content = command
                .as_std()
                .get_envs()
                .find(|(key, _)| *key == "KILO_CONFIG_CONTENT")
                .unwrap()
                .1
                .unwrap()
                .to_str()
                .unwrap();
            let config: Value = serde_json::from_str(content).unwrap();
            assert_eq!(config["model"], "native/model");
            assert_eq!(
                config["permission"]["bash"],
                json!({"git *":"allow","* --force":"deny"})
            );
            assert_eq!(
                content
                    .matches(r#""git *":"allow","* --force":"deny""#)
                    .count(),
                2,
                "both global and agent patterns retain native order"
            );
            assert_eq!(
                config["instructions"],
                json!(["native.md", file.to_str().unwrap()])
            );
            assert_eq!(config["plugin"], json!(["file:///native/plugin.mjs"]));
            assert!(!root.join("config.mjs").exists());
            assert!(config["permission"].get("*").is_none());
            assert!(config["permission"].get("question").is_none());
            assert!(config["mcp"]["native"].is_object());
            for retired in ["allow", "ask", "deny"] {
                assert!(!automatically_allows_permission_requests(
                    AdapterKind::KiloCli,
                    &json!({"permission":retired})
                ));
            }
            for (configured, expected) in [
                (None, Some(root.join("data/kilo/kilo.db"))),
                (Some("custom.db"), Some(root.join("data/kilo/custom.db"))),
                (
                    Some(root.join("absolute.db").to_str().unwrap()),
                    Some(root.join("absolute.db")),
                ),
                (Some(":memory:"), None),
            ] {
                let mut command = Command::new(std::env::current_exe().unwrap());
                command
                    .current_dir(&root)
                    .env("XDG_DATA_HOME", root.join("data"));
                if let Some(value) = configured {
                    command.env("KILO_DB", value);
                } else {
                    command.env_remove("KILO_DB");
                }
                let spec = ManagedProcessLaunchSpec::capture(
                    &command,
                    ManagedProcessPurpose::RuntimeHost,
                    ManagedStdinPolicy::Piped,
                    ManagedWindowsArgvDialect::MicrosoftCrt,
                    "kilo-native-path",
                )
                .unwrap();
                assert_eq!(crate::kilo::database_path(&spec), expected);
            }
        }
        std::fs::remove_dir_all(root).unwrap();
        let mut config = json!({
            "autoupdate": false,
            "permission": {"*": "ask"},
            "plugin": ["existing-plugin"]
        });
        let root = rovai_core::platform::private_storage::prepare_private_directory(
            &std::env::temp_dir().join(format!("rovai-opencode-{} 空格 #%", uuid::Uuid::new_v4())),
        )
        .unwrap();
        let cli = root.join("Rovai's CLI.exe");
        std::fs::write(&cli, "fixture CLI; not executed").unwrap();
        #[cfg(windows)]
        let endpoint = rovai_core::builtin_tool_transport::LocalIpcEndpoint::WindowsNamedPipe {
            name: format!(r"\\.\pipe\rovai-ai-1-{}", uuid::Uuid::new_v4()),
        };
        #[cfg(not(windows))]
        let endpoint = rovai_core::builtin_tool_transport::LocalIpcEndpoint::UnixSocket {
            path: root.join("core.sock").to_string_lossy().into_owned(),
        };
        let builtin_tools = BuiltinToolProcessConfig::create(&cli, &endpoint, &root).unwrap();
        let mut command = Command::new(&cli);
        command.env("OPENCODE_CONFIG_CONTENT", config.to_string());
        let detector_root = configure_compaction_detector_command(
            &mut command,
            AdapterKind::OpencodeCli,
            "observer-host",
            &builtin_tools,
            &root,
            &root,
        )
        .expect("OpenCode detector should install on every supported platform")
        .unwrap();
        let content = command
            .as_std()
            .get_envs()
            .find(|(key, _)| *key == "OPENCODE_CONFIG_CONTENT")
            .and_then(|(_, value)| value)
            .unwrap();
        config = serde_json::from_str(content.to_str().unwrap()).unwrap();
        let plugin_path = detector_root.join("opencode-compaction-observer.ts");
        let plugin_url = url::Url::parse(config["plugin"][1].as_str().unwrap()).unwrap();
        assert_eq!(plugin_url.scheme(), "file");
        assert_eq!(
            plugin_url.to_file_path().unwrap().canonicalize().unwrap(),
            plugin_path
        );
        assert!(plugin_url.fragment().is_none());
        let mut plugin = String::new();
        let mut file = rovai_core::platform::private_storage::open_private_read_file(&plugin_path)
            .expect("observer must be a private regular file");
        std::io::Read::read_to_string(&mut file, &mut plugin).unwrap();
        drop(file);
        assert!(plugin.contains(&serde_json::to_string(&acp_protocol_path(&cli)).unwrap()));
        assert!(plugin.contains("\"--host-instance-id\", \"observer-host\""));
        assert!(plugin.contains("event?.type !== \"session.compacted\""));
        assert_eq!(config["autoupdate"], false);
        assert_eq!(config["permission"]["*"], "ask");
        assert_eq!(config["plugin"][0], "existing-plugin");
        assert_eq!(config["plugin"].as_array().unwrap().len(), 2);
        let mut invalid = json!({"plugin": {"unexpected": true}});
        assert!(append_opencode_compaction_plugin(&mut invalid, &plugin_path).is_err());
        assert_eq!(invalid, json!({"plugin": {"unexpected": true}}));
        drop(builtin_tools);
        std::fs::remove_dir_all(root).unwrap();
    }
}

#[cfg(all(test, unix, feature = "extended-tests"))]
mod tests {
    mod native_home;

    use super::*;

    #[test]
    fn acp_rpc_error_keeps_only_allowlisted_bounded_fields() {
        let error = AcpRpcError::from_response(&json!({
            "code": -32000,
            "message": "transport failed",
            "data": { "code": "ECONNRESET" }
        }));
        assert_eq!(error.structured_code.as_deref(), Some("ECONNRESET"));

        let rejected = AcpRpcError::from_response(&json!({
            "message": "transport failed",
            "data": { "code": "not safe because it has spaces" }
        }));
        assert!(rejected.structured_code.is_none());

        let provider_detail = AcpRpcError::from_response(&json!({
            "code": -32603,
            "message": "Internal error",
            "data": {
                "error": "failed to call agent: Model usage has reached personal quota limit. Please check usage or contact administrator."
            }
        }));
        assert_eq!(
            provider_detail.diagnostic(),
            "ACP error -32603: Internal error: failed to call agent: Model usage has reached personal quota limit. Please check usage or contact administrator."
        );

        let string_detail = AcpRpcError::from_response(&json!({
            "code": -32603,
            "message": "Internal error",
            "data": "Model usage has reached personal quota limit. Please check usage or contact administrator."
        }));
        assert_eq!(
            string_detail.diagnostic(),
            "ACP error -32603: Internal error: Model usage has reached personal quota limit. Please check usage or contact administrator."
        );

        for data in [
            json!({"details": "401 Invalid API key", "message": "shorter message"}),
            json!({"message": "401 Invalid API key", "private": "must remain private"}),
        ] {
            let result = json!({
                "stopReason": "refusal",
                "_meta": {"codebuddy.ai/errorMessage": json!({
                    "code": -32603, "message": "Internal error", "data": data
                }).to_string()}
            });
            let error =
                AcpRpcError::from_prompt_result(AdapterKind::CodebuddyCli, &result).unwrap();
            assert_eq!(
                error.diagnostic(),
                "ACP error -32603: Internal error: 401 Invalid API key"
            );
            assert!(AcpRpcError::from_prompt_result(AdapterKind::TraeCnCli, &result).is_none());
            for reason in ["end_turn", "cancelled", "unknown"] {
                let mut result = result.clone();
                result["stopReason"] = json!(reason);
                assert!(
                    AcpRpcError::from_prompt_result(AdapterKind::CodebuddyCli, &result).is_none()
                );
            }
        }

        for raw in [
            Value::Null,
            json!({"message": "not a serialized envelope"}),
            json!("not JSON"),
            json!("[]"),
            json!(r#"{"message":null}"#),
            json!(r#"{"message":"  "}"#),
            json!(
                json!({"message":"must remain private", "padding":" ".repeat(64 * 1024)})
                    .to_string()
            ),
        ] {
            let result = json!({"stopReason":"refusal", "_meta":{"codebuddy.ai/errorMessage":raw}});
            assert!(AcpRpcError::from_prompt_result(AdapterKind::CodebuddyCli, &result).is_none());
        }

        for data in [
            json!("provider failed with api_key=must-not-leak"),
            json!({ "error": "provider failed with api_key=must-not-leak" }),
            json!({ "details": "provider failed with api_key=must-not-leak" }),
            json!({ "message": "provider failed with api_key=must-not-leak" }),
        ] {
            let redacted_detail = AcpRpcError::from_response(&json!({
                "code": -32603,
                "message": "Internal error",
                "data": data
            }));
            assert_eq!(
                redacted_detail.diagnostic(),
                "ACP error -32603: Internal error: provider failed with api_key=[redacted]"
            );
        }

        for data in [
            json!({ "detail": "must remain private" }),
            json!({ "error": { "message": "must remain private" } }),
            json!({ "error": ["must remain private"] }),
            json!({ "message": { "error": "must remain private" } }),
            json!({ "details": ["must remain private"] }),
            json!(["must remain private"]),
            json!(42),
            json!(false),
            Value::Null,
            json!(" \n "),
            json!("Internal error"),
            json!({ "error": "Internal error" }),
            json!("prompt: must remain private"),
        ] {
            let unlisted_detail = AcpRpcError::from_response(&json!({
                "code": -32603,
                "message": "Internal error",
                "data": data
            }));
            assert_eq!(
                unlisted_detail.diagnostic(),
                "ACP error -32603: Internal error"
            );
        }

        for (message, expected) in [
            (
                "Invalid params: Steering requires an admitted, active ACP prompt Turn for this Session.",
                true,
            ),
            (
                "Invalid params: The active ACP prompt Turn changed before steering was admitted.",
                true,
            ),
            (
                "Invalid params: Steering cannot activate a new Turn for an ACP prompt.",
                false,
            ),
            (
                "Invalid params: The steer result did not match the active ACP prompt Turn.",
                false,
            ),
            ("Invalid params", false),
        ] {
            let error = AcpRpcError::from_response(&json!({"code":-32602,"message":message}));
            assert_eq!(error.minimax_steer_pre_delivery_rejection, expected);
        }
        for (kind, code, data, expected) in [
            (
                AdapterKind::MinimaxCodeCli,
                -32002,
                json!({"uri":"old"}),
                true,
            ),
            (
                AdapterKind::MinimaxCodeCli,
                -32002,
                json!({"uri":"another"}),
                false,
            ),
            (AdapterKind::MinimaxCodeCli, -32002, json!({}), false),
            (
                AdapterKind::CopilotCli,
                -32002,
                json!({"uri":"Session old not found"}),
                true,
            ),
            (
                AdapterKind::QwenCode,
                -32002,
                json!({"uri":"session:old"}),
                true,
            ),
            (AdapterKind::CopilotCli, -32002, json!({}), false),
            (AdapterKind::QwenCode, -32002, json!({}), false),
            (
                AdapterKind::CopilotCli,
                -32002,
                json!({"uri":"Session another not found"}),
                false,
            ),
            (
                AdapterKind::QwenCode,
                -32002,
                json!({"uri":"session:another"}),
                false,
            ),
            (
                AdapterKind::QwenCode,
                -32002,
                json!({"uri":"file:///missing-config"}),
                false,
            ),
            (AdapterKind::KimiCodeCli, -32002, json!({}), false),
            (AdapterKind::QwenCode, -32602, json!({}), false),
            (AdapterKind::CopilotCli, -32603, json!({}), false),
            (
                AdapterKind::HermesCli,
                -32603,
                json!({"details":"not_found"}),
                true,
            ),
            (
                AdapterKind::HermesCli,
                -32603,
                json!({"details":"connection_lost"}),
                false,
            ),
            (
                AdapterKind::HermesCli,
                -32001,
                json!({"code":"HERMES_SESSION_NOT_FOUND","sessionId":"old"}),
                false,
            ),
            (AdapterKind::HermesCli, -32603, json!({}), false),
            (AdapterKind::ZcodeApp, -32004, json!({}), true),
            (AdapterKind::ZcodeApp, -32000, json!({}), false),
            (
                AdapterKind::QoderCli,
                -32602,
                json!({"code":"INVALID_SESSION_IDENTIFIER","sessionId":"old","projectRoot":"/project"}),
                true,
            ),
            (
                AdapterKind::QoderCli,
                -32603,
                json!({"code":"INVALID_SESSION_IDENTIFIER","sessionId":"old","projectRoot":"/project"}),
                false,
            ),
            (
                AdapterKind::QoderCli,
                -32602,
                json!({"code":"INVALID_SESSION_IDENTIFIER","sessionId":"another","projectRoot":"/project"}),
                false,
            ),
            (
                AdapterKind::QoderCli,
                -32602,
                json!({"code":"INVALID_SESSION_IDENTIFIER","sessionId":"old","projectRoot":"/another"}),
                false,
            ),
            (
                AdapterKind::QoderCli,
                -32602,
                json!({"sessionId":"old","projectRoot":"/project"}),
                false,
            ),
        ] {
            let error = AcpRpcError::from_response(&json!({
                "code":code,"message":"incompatible not found method not found","data":data
            }));
            assert_eq!(
                error.rejects_restore_target(kind, "old", "/project"),
                expected,
                "{kind:?}: {error:?}"
            );
        }
        let oversized = AcpRpcError::from_response(&json!({"data":{
            "code":"x".repeat(65), "uri":"x".repeat(1025), "sessionId":"x".repeat(257), "projectRoot":"x".repeat(32769)
        }}));
        assert!(oversized.structured_code.is_none());
        assert!(oversized.resource_uri.is_none());
        assert!(oversized.session_id.is_none());
        assert!(oversized.project_root.is_none());
    }

    // Owns CodeBuddy's false-success filesystem boundary. Protocol parser tests
    // cannot prove that a different Session file is not accepted as this target.
    #[tokio::test]
    async fn codebuddy_restore_verifies_only_the_exact_file_in_the_launch_environment() {
        let root =
            std::env::temp_dir().join(format!("rovai-codebuddy-restore-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let mut command = Command::new("/bin/sh");
        command
            .current_dir(&root)
            .env("HOME", root.join("unrelated-home"))
            .env("CODEBUDDY_CONFIG_DIR", "native");
        let spec = ManagedProcessLaunchSpec::capture(
            &command,
            ManagedProcessPurpose::RuntimeHost,
            ManagedStdinPolicy::Null,
            ManagedWindowsArgvDialect::MicrosoftCrt,
            "codebuddy-restore-test",
        )
        .unwrap();
        command.env("CODEBUDDY_CONFIG_DIR", "new-config");
        let native = codebuddy_config_dir(&spec).unwrap();
        assert_eq!(native, root.join("native"));
        let session_id = uuid::Uuid::new_v4().to_string();
        let cwd = root.to_str().unwrap();
        let path = crate::native_usage::codebuddy_session_path(&native, cwd, &session_id);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path.with_file_name("another-session.jsonl"), "{}").unwrap();
        let missing = verify_codebuddy_restore_target(&native, &session_id, cwd)
            .await
            .unwrap_err();
        assert_eq!(
            missing.downcast_ref::<crate::runtime::NativeSessionResumeFailure>(),
            Some(&crate::runtime::NativeSessionResumeFailure::Incompatible)
        );
        std::fs::write(&path, "{}").unwrap();
        verify_codebuddy_restore_target(&native, &session_id, cwd)
            .await
            .unwrap();
        std::fs::remove_file(&path).unwrap();
        std::fs::create_dir(&path).unwrap();
        for target in [&session_id, "../../unrelated"] {
            let error = verify_codebuddy_restore_target(&native, target, cwd)
                .await
                .unwrap_err();
            assert!(
                error
                    .downcast_ref::<crate::runtime::NativeSessionResumeFailure>()
                    .is_none()
            );
        }
        std::fs::remove_dir_all(root).unwrap();
    }
    use crate::runtime_fleet::AgentRuntimeFleetConfig;
    use rovai_core::agent_profile::{AdapterPermissionConfig, ResolvedModelSelection};
    use std::os::unix::fs::PermissionsExt;

    fn make_executable(path: &Path, body: &str) {
        std::fs::write(path, body).unwrap();
        let mut permissions = std::fs::metadata(path).unwrap().permissions();
        permissions.set_mode(0o755);
        std::fs::set_permissions(path, permissions).unwrap();
    }

    fn exact_attachment_root(root: &Path) -> PathBuf {
        let attachment_root = root.join("attachments");
        std::fs::create_dir_all(&attachment_root).unwrap();
        attachment_root
    }

    fn exact_builtin_tools(root: &Path) -> BuiltinToolProcessConfig {
        exact_builtin_tool_factory(root).create().unwrap()
    }

    fn exact_builtin_tool_factory(root: &Path) -> BuiltinToolProcessConfigFactory {
        let cli = root.join("rovai");
        make_executable(&cli, "#!/bin/sh\nexit 0\n");
        let endpoint = rovai_core::builtin_tool_transport::LocalIpcEndpoint::UnixSocket {
            path: root.join("core.sock").to_string_lossy().into_owned(),
        };
        BuiltinToolProcessConfigFactory::new(&cli, &endpoint, &root.join("runtime"))
    }

    fn frozen_trae_runtime(executable: &Path) -> FrozenAgentRuntimeConfig {
        FrozenAgentRuntimeConfig {
            environment: None,
            custom_api: None,
            camp_fast: None,
            adapter_kind: AdapterKind::TraeCnCli,
            installation_id: "installation-trae".to_string(),
            installation_generation: 1,
            search_environment_generation: 1,
            executable_path: executable.to_string_lossy().to_string(),
            auth_scope: "default".to_string(),
            reported_version: None,
            executable_fingerprint: "sha256:static".to_string(),
            capabilities: Vec::new(),
            protocol_version: "acp-v1".to_string(),
            model: ResolvedModelSelection {
                dsh_source: None,
                source: "runtime_default".to_string(),
                model_id: TRAE_RUNTIME_DEFAULT_MODEL_ID.to_string(),
                options: json!({}),
            },
            permissions: AdapterPermissionConfig {
                adapter_kind: AdapterKind::TraeCnCli,
                schema_version: 1,
                values: json!({"permission_mode": "default"}),
            },
            native_session_compatibility_key: None,
            binding_compatibility_digest: Some("sha256:binding".to_string()),
            host_config_digest: Some("sha256:host".to_string()),
            config_digest: "sha256:config".to_string(),
        }
    }

    fn frozen_copilot_runtime(executable: &Path) -> FrozenAgentRuntimeConfig {
        let mut copilot = frozen_trae_runtime(executable);
        copilot.adapter_kind = AdapterKind::CopilotCli;
        copilot.permissions = AdapterPermissionConfig {
            adapter_kind: AdapterKind::CopilotCli,
            schema_version: 1,
            values: json!({"allow_all": "off"}),
        };
        copilot
    }

    fn frozen_kiro_runtime() -> FrozenAgentRuntimeConfig {
        FrozenAgentRuntimeConfig {
            environment: None,
            custom_api: None,
            camp_fast: None,
            adapter_kind: AdapterKind::KiroCli,
            installation_id: "installation-kiro".to_string(),
            installation_generation: 1,
            search_environment_generation: 1,
            executable_path: "/usr/bin/true".to_string(),
            auth_scope: "default".to_string(),
            reported_version: Some("2.16.1".to_string()),
            executable_fingerprint: "sha256:kiro".to_string(),
            capabilities: Vec::new(),
            protocol_version: "acp-v1".to_string(),
            model: ResolvedModelSelection {
                dsh_source: None,
                source: "runtime_default".to_string(),
                model_id: "kiro-cli://runtime-default".to_string(),
                options: json!({}),
            },
            permissions: AdapterPermissionConfig {
                adapter_kind: AdapterKind::KiroCli,
                schema_version: 1,
                values: json!({"trust_all_tools": "on"}),
            },
            native_session_compatibility_key: Some("kiro-cli:acp-v1".to_string()),
            binding_compatibility_digest: Some("sha256:binding".to_string()),
            host_config_digest: Some("sha256:host".to_string()),
            config_digest: "sha256:config".to_string(),
        }
    }

    fn frozen_cursor_runtime(executable: &Path) -> FrozenAgentRuntimeConfig {
        FrozenAgentRuntimeConfig {
            environment: None,
            custom_api: None,
            camp_fast: None,
            adapter_kind: AdapterKind::CursorAgent,
            installation_id: "installation-cursor".to_string(),
            installation_generation: 1,
            search_environment_generation: 1,
            executable_path: executable.to_string_lossy().to_string(),
            auth_scope: "default".to_string(),
            reported_version: Some("2026.08.11-e8db854".to_string()),
            executable_fingerprint: "sha256:cursor".to_string(),
            capabilities: vec![
                "acp.initialize".to_string(),
                "cursor.authenticate".to_string(),
                "session.new".to_string(),
            ],
            protocol_version: "acp-v1".to_string(),
            model: ResolvedModelSelection {
                dsh_source: None,
                source: "runtime_default".to_string(),
                model_id: "cursor-agent://runtime-default".to_string(),
                options: json!({}),
            },
            permissions: AdapterPermissionConfig {
                adapter_kind: AdapterKind::CursorAgent,
                schema_version: 1,
                values: json!({
                    "execution_mode": "agent",
                    "approval_policy": "force"
                }),
            },
            native_session_compatibility_key: Some("cursor-agent:acp-v1:sha256:cursor".to_string()),
            binding_compatibility_digest: Some("sha256:binding".to_string()),
            host_config_digest: Some("sha256:host".to_string()),
            config_digest: "sha256:config".to_string(),
        }
    }

    fn frozen_kimi_runtime(executable: &Path) -> FrozenAgentRuntimeConfig {
        FrozenAgentRuntimeConfig {
            environment: None,
            custom_api: None,
            camp_fast: None,
            adapter_kind: AdapterKind::KimiCodeCli,
            installation_id: "installation-kimi".to_string(),
            installation_generation: 1,
            search_environment_generation: 1,
            executable_path: executable.to_string_lossy().to_string(),
            auth_scope: "default".to_string(),
            reported_version: Some("0.32.0".to_string()),
            executable_fingerprint: "sha256:kimi".to_string(),
            capabilities: vec!["session.load".to_string(), "session.resume".to_string()],
            protocol_version: "acp-v1".to_string(),
            model: ResolvedModelSelection {
                dsh_source: None,
                source: "runtime_default".to_string(),
                model_id: "runtime_default".to_string(),
                options: json!({}),
            },
            permissions: AdapterPermissionConfig {
                adapter_kind: AdapterKind::KimiCodeCli,
                schema_version: 1,
                values: json!({"permission_mode": "default"}),
            },
            native_session_compatibility_key: Some("kimi-code-cli:acp-v1".to_string()),
            binding_compatibility_digest: Some("sha256:binding".to_string()),
            host_config_digest: Some("sha256:host".to_string()),
            config_digest: "sha256:config".to_string(),
        }
    }

    fn frozen_grok_runtime(executable: &Path) -> FrozenAgentRuntimeConfig {
        FrozenAgentRuntimeConfig {
            environment: None,
            custom_api: None,
            camp_fast: None,
            adapter_kind: AdapterKind::GrokBuild,
            installation_id: "installation-grok".to_string(),
            installation_generation: 1,
            search_environment_generation: 1,
            executable_path: executable.to_string_lossy().to_string(),
            auth_scope: "default".to_string(),
            reported_version: Some("1.0.0".to_string()),
            executable_fingerprint: "sha256:grok".to_string(),
            capabilities: vec!["session.resume".to_string()],
            protocol_version: "acp-v1".to_string(),
            model: ResolvedModelSelection {
                dsh_source: None,
                source: "runtime_default".to_string(),
                model_id: "MiniMax-M3".to_string(),
                options: json!({}),
            },
            permissions: AdapterPermissionConfig {
                adapter_kind: AdapterKind::GrokBuild,
                schema_version: 1,
                values: json!({"permission_mode": "bypassPermissions"}),
            },
            native_session_compatibility_key: Some("grok-build:acp-v1".to_string()),
            binding_compatibility_digest: Some("sha256:binding".to_string()),
            host_config_digest: Some("sha256:host".to_string()),
            config_digest: "sha256:config".to_string(),
        }
    }

    fn terminal_owner() -> AcpRuntimeOwner {
        AcpRuntimeOwner {
            agent_run_id: "run-client-terminal".to_string(),
            execution_epoch: 7,
        }
    }

    fn terminal_bridge(root: &Path) -> AcpClientTerminalBridge {
        let mut command = Command::new("/bin/sh");
        command
            .current_dir(root)
            .env("ROVAI_TERMINAL_BASE", "base-environment");
        let template = ManagedProcessLaunchSpec::capture(
            &command,
            ManagedProcessPurpose::RuntimeHost,
            ManagedStdinPolicy::Null,
            ManagedWindowsArgvDialect::MicrosoftCrt,
            "terminal-test-host",
        )
        .unwrap();
        AcpClientTerminalBridge::new(root, template).unwrap()
    }

    fn process_is_alive(pid: i32) -> bool {
        (unsafe { libc::kill(pid, 0) }) == 0
            || std::io::Error::last_os_error().raw_os_error() == Some(libc::EPERM)
    }

    async fn assert_runtime_client_capabilities(
        root: &Path,
        frozen: &FrozenAgentRuntimeConfig,
        expected_terminal: bool,
        expected_meta: Option<Value>,
    ) {
        let protocol_log = root.join("initialize.json");
        make_executable(
            Path::new(&frozen.executable_path),
            &format!(
                r#"#!/bin/sh
IFS= read -r initialize || exit 1
printf '%s\n' "$initialize" > '{}'
printf '%s\n' '{{"jsonrpc":"2.0","id":1,"result":{{"protocolVersion":1,"agentCapabilities":{{}}}}}}'
while IFS= read -r ignored; do :; done
"#,
                protocol_log.display()
            ),
        );
        let workspace = AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().to_string());
        let (incoming, _receiver) = mpsc::unbounded_channel();
        let host = AcpHost::spawn(
            root,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            frozen,
            incoming,
            Some(exact_builtin_tools(root)),
            CompactionDetectorPolicy::Disabled,
            true,
            &BTreeMap::new(),
            &root.join("private"),
            None,
            None,
        )
        .await
        .unwrap();

        let initialize: Value =
            serde_json::from_slice(&std::fs::read(&protocol_log).unwrap()).unwrap();
        assert_eq!(
            initialize
                .pointer("/params/clientCapabilities/terminal")
                .and_then(Value::as_bool),
            Some(expected_terminal)
        );
        assert_eq!(host.client_terminal_bridge.is_some(), expected_terminal);
        assert_eq!(
            initialize.pointer("/params/clientCapabilities/_meta"),
            expected_meta.as_ref()
        );
        host.shutdown().await;
    }

    #[tokio::test]
    async fn runtime_policy_negotiates_only_required_client_capabilities() {
        let kimi_root = std::env::temp_dir().join(format!(
            "rovai-acp-terminal-capability-kimi-{}",
            uuid::Uuid::new_v4()
        ));
        let trae_root = std::env::temp_dir().join(format!(
            "rovai-acp-terminal-capability-trae-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&kimi_root).unwrap();
        std::fs::create_dir_all(&trae_root).unwrap();
        let mut kimi = frozen_kimi_runtime(&kimi_root.join("kimi"));
        // The compatibility regression was observed in Kimi Code 0.38.x.
        // Version selection intentionally remains outside the wire bridge: the
        // Runtime policy owns whether this generic client capability is enabled.
        kimi.reported_version = Some("0.38.0".to_string());
        let trae = frozen_trae_runtime(&trae_root.join("traecli"));

        assert_runtime_client_capabilities(&kimi_root, &kimi, true, None).await;
        assert_runtime_client_capabilities(&trae_root, &trae, false, None).await;

        std::fs::remove_dir_all(kimi_root).unwrap();
        std::fs::remove_dir_all(trae_root).unwrap();

        let copilot_root = std::env::temp_dir().join(format!(
            "rovai-acp-capabilities-copilot-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&copilot_root).unwrap();
        let mut copilot = frozen_copilot_runtime(&copilot_root.join("copilot"));
        for version in [
            Some("1.0.83"),
            Some("1.0.82"),
            Some("1.0.84"),
            Some("99.0.0"),
            None,
        ] {
            copilot.reported_version = version.map(str::to_string);
            assert_runtime_client_capabilities(
                &copilot_root,
                &copilot,
                false,
                Some(json!({"github.com/copilot": {"events": ["assistant.usage", "assistant.intent", "session.error"]}})),
            )
            .await;
        }
        std::fs::remove_dir_all(copilot_root).unwrap();
    }

    // A real pipe/process is necessary: config generation alone cannot prove
    // the conflicting handshake is stopped before any business input is sent.
    #[tokio::test]
    async fn opencode_host_keeps_prepared_generation_and_stops_conflicting_handshakes() {
        for advertised in ["2.0.26", "2.99.1", "dev", "1.18.32", "3.0.0"] {
            let root = std::env::temp_dir()
                .join(format!("rovai-opencode-identity-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(&root).unwrap();
            let executable = root.join("selected-opencode");
            let log = root.join("protocol.jsonl");
            make_executable(
                &executable,
                &format!(
                    r#"#!/bin/sh
if [ "$1" = "--version" ]; then printf 'opencode v2.0.26\n'; exit 0; fi
IFS= read -r request || exit 1
printf '%s\n' "$request" > '{}'
printf '%s\n' '{{"jsonrpc":"2.0","id":1,"result":{{"protocolVersion":1,"agentInfo":{{"name":"OpenCode","version":"{advertised}"}}}}}}'
while IFS= read -r request; do printf '%s\n' "$request" >> '{}'; done
"#,
                    log.display(),
                    log.display()
                ),
            );
            let mut frozen = frozen_trae_runtime(&executable);
            frozen.adapter_kind = AdapterKind::OpencodeCli;
            frozen.permissions.adapter_kind = AdapterKind::OpencodeCli;
            frozen.permissions.values = json!({"permission":"deny"});
            frozen.reported_version =
                Some(health::read_opencode_version(&executable).await.unwrap());
            let identity = crate::opencode_compat::program_identity(&frozen).unwrap();
            let (incoming, _receiver) = mpsc::unbounded_channel();
            let host = AcpHost::spawn(
                &root,
                &AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().to_string()),
                PermissionSemantics::RuntimeManagedV2,
                &frozen,
                incoming,
                Some(exact_builtin_tools(&root)),
                CompactionDetectorPolicy::BestEffort,
                true,
                &BTreeMap::new(),
                &root.join("private"),
                None,
                None,
            )
            .await;
            if advertised.starts_with('2') || advertised == "dev" {
                let host = host.unwrap();
                assert!(
                    host.detector_config_root.is_none(),
                    "V2 must never generate the V1 plugin"
                );
                assert_eq!(
                    host.opencode_version_for_program(&identity),
                    frozen.reported_version
                );
                assert_eq!(host.opencode_version_for_program("another-program"), None);
                host.known_sessions.write().await.insert("root".to_string());
                assert!(host.is_quiescent().await);
                let mut child = json!({"params":{
                    "rootSessionId":"root", "childSessionId":"child", "parentSessionId":"root",
                    "depth":1, "type":"status", "status":"created"
                }});
                assert!(host.project_opencode_child_update(&child).await.is_none());
                assert!(
                    !host.is_quiescent().await,
                    "live native children forbid warm reuse"
                );
                child["params"]["type"] = json!("update");
                child["params"]["update"] = json!({"sessionUpdate":"agent_message_chunk", "content":{"type":"text","text":"child output"}});
                let projected = host.project_opencode_child_update(&child).await.unwrap();
                assert!(!crate::runtime::is_root_output(
                    &projected["params"]["update"]
                ));
                child["params"]["type"] = json!("status");
                child["params"]["status"] = json!("completed");
                assert!(host.project_opencode_child_update(&child).await.is_none());
                assert!(
                    host.is_quiescent().await,
                    "settled native children permit warm reuse"
                );
                host.shutdown().await;
                assert_eq!(host.opencode_version_for_program(&identity), None);
            } else {
                assert!(
                    host.err()
                        .unwrap()
                        .to_string()
                        .contains("identity conflicts")
                );
            }
            let protocol = std::fs::read_to_string(log).unwrap();
            assert!(!protocol.contains("session/prompt"));
            assert!(!protocol.contains("elicitation"));
            assert!(!protocol.contains("compaction"));
            assert!(protocol.contains("opencode/child-session-updates"));
            std::fs::remove_dir_all(root).unwrap();
        }
    }

    #[tokio::test]
    async fn client_filesystem_proxies_runtime_paths_without_core_file_authorization() {
        let root =
            std::env::temp_dir().join(format!("rovai-acp-client-fs-root-{}", uuid::Uuid::new_v4()));
        let outside = std::env::temp_dir().join(format!(
            "rovai-acp-client-fs-outside-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::create_dir_all(&outside).unwrap();
        let executable = root.join("traecli");
        make_executable(
            &executable,
            r#"#!/bin/sh
IFS= read -r initialize || exit 1
printf '%s\n' '{"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"agentCapabilities":{}}}'
while IFS= read -r ignored; do :; done
"#,
        );
        let frozen = frozen_trae_runtime(&executable);
        let workspace = AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().to_string());
        let (incoming, _receiver) = mpsc::unbounded_channel();
        let host = AcpHost::spawn(
            &root,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &frozen,
            incoming,
            Some(exact_builtin_tools(&root)),
            CompactionDetectorPolicy::Disabled,
            true,
            &BTreeMap::new(),
            &root.join("private"),
            None,
            None,
        )
        .await
        .unwrap();
        let runtime = AcpRuntime::from_test_host(
            AcpRuntimeOwner {
                agent_run_id: "run-client-fs-proxy".to_string(),
                execution_epoch: 1,
            },
            host.clone(),
            "sha256:compatibility".to_owned(),
            "sha256:mcp".to_string(),
            root.clone(),
            Some(exact_attachment_root(&root)),
            "read_only".to_string(),
            AcpSessionPermissions::default(),
            None,
        );
        let target = outside.join("runtime-owned.txt");
        let first_write = runtime
            .write_text_file(&json!({"path": target, "content": "first"}))
            .await;
        let second_write = runtime
            .write_text_file(&json!({"path": target, "content": "second"}))
            .await;
        let read = runtime.read_text_file(&json!({"path": target})).await;

        host.shutdown().await;
        let persisted = std::fs::read_to_string(&target).ok();
        std::fs::remove_dir_all(&root).unwrap();
        std::fs::remove_dir_all(&outside).unwrap();

        assert!(
            first_write.is_ok(),
            "Core must not require a separate ACP file-write authorization: {first_write:?}"
        );
        assert!(
            second_write.is_ok(),
            "ACP Client FS writes must not consume one-time Core authorization: {second_write:?}"
        );
        assert_eq!(read.unwrap()["content"], "second");
        assert_eq!(persisted.as_deref(), Some("second"));
    }

    #[tokio::test]
    async fn kimi_038_fixture_uses_the_standard_terminal_wire_lifecycle() {
        let root = std::env::temp_dir().join(format!(
            "rovai-acp-client-terminal-kimi-038-wire-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&root).unwrap();
        let executable = root.join("kimi");
        let protocol_log = root.join("protocol.jsonl");
        let create_request = serde_json::to_string(&json!({
            "jsonrpc": "2.0",
            "id": 91,
            "method": "terminal/create",
            "params": {
                "sessionId": "session-kimi-038-terminal-1-wire-stdout",
                "command": "/bin/sh",
                "args": [
                    "-c",
                    "printf wire-stdout; printf wire-stderr >&2; exit 7"
                ],
                "cwd": root,
                "outputByteLimit": 65536,
            }
        }))
        .unwrap();
        make_executable(
            &executable,
            &format!(
                r#"#!/bin/sh
IFS= read -r initialize || exit 1
printf '%s\n' "$initialize" >> '{}'
printf '%s\n' '{{"jsonrpc":"2.0","id":1,"result":{{"protocolVersion":1,"agentCapabilities":{{}}}}}}'
IFS= read -r session_new || exit 1
printf '%s\n' "$session_new" >> '{}'
printf '%s\n' '{{"jsonrpc":"2.0","id":2,"result":{{"sessionId":"session-kimi-038-terminal-1-wire-stdout","configOptions":[{{"id":"mode","currentValue":"default","options":[{{"value":"default","name":"Default"}}]}}]}}}}'
IFS= read -r mode || exit 1
printf '%s\n' "$mode" >> '{}'
printf '%s\n' '{{"jsonrpc":"2.0","id":3,"result":null}}'
IFS= read -r prompt || exit 1
printf '%s\n' "$prompt" >> '{}'
cat <<'ROVAI_CREATE_TERMINAL_REQUEST'
{}
ROVAI_CREATE_TERMINAL_REQUEST
IFS= read -r create_response || exit 1
printf '%s\n' "$create_response" >> '{}'
terminal_id=$(printf '%s' "$create_response" | sed -n 's/.*"terminalId":"\([^"]*\)".*/\1/p')
[ -n "$terminal_id" ] || exit 1
printf '{{"jsonrpc":"2.0","id":92,"method":"terminal/output","params":{{"sessionId":"session-kimi-038-terminal-1-wire-stdout","terminalId":"%s"}}}}\n' "$terminal_id"
IFS= read -r initial_output || exit 1
printf '%s\n' "$initial_output" >> '{}'
printf '{{"jsonrpc":"2.0","id":93,"method":"terminal/wait_for_exit","params":{{"sessionId":"session-kimi-038-terminal-1-wire-stdout","terminalId":"%s"}}}}\n' "$terminal_id"
IFS= read -r wait_response || exit 1
printf '%s\n' "$wait_response" >> '{}'
printf '{{"jsonrpc":"2.0","id":94,"method":"terminal/output","params":{{"sessionId":"session-kimi-038-terminal-1-wire-stdout","terminalId":"%s"}}}}\n' "$terminal_id"
IFS= read -r final_output || exit 1
printf '%s\n' "$final_output" >> '{}'
printf '{{"jsonrpc":"2.0","id":95,"method":"terminal/kill","params":{{"sessionId":"session-kimi-038-terminal-1-wire-stdout","terminalId":"%s"}}}}\n' "$terminal_id"
IFS= read -r kill_response || exit 1
printf '%s\n' "$kill_response" >> '{}'
printf '{{"jsonrpc":"2.0","id":96,"method":"terminal/release","params":{{"sessionId":"session-kimi-038-terminal-1-wire-stdout","terminalId":"%s"}}}}\n' "$terminal_id"
IFS= read -r release_response || exit 1
printf '%s\n' "$release_response" >> '{}'
printf '{{"jsonrpc":"2.0","id":97,"method":"terminal/release","params":{{"sessionId":"session-kimi-038-terminal-1-wire-stdout","terminalId":"%s"}}}}\n' "$terminal_id"
IFS= read -r repeated_release_response || exit 1
printf '%s\n' "$repeated_release_response" >> '{}'
printf '%s\n' '{{"jsonrpc":"2.0","id":4,"result":{{"stopReason":"end_turn"}}}}'
while IFS= read -r ignored; do :; done
"#,
                protocol_log.display(),
                protocol_log.display(),
                protocol_log.display(),
                protocol_log.display(),
                create_request,
                protocol_log.display(),
                protocol_log.display(),
                protocol_log.display(),
                protocol_log.display(),
                protocol_log.display(),
                protocol_log.display(),
                protocol_log.display(),
            ),
        );

        let mut frozen = frozen_kimi_runtime(&executable);
        frozen.reported_version = Some("0.38.0".to_string());
        frozen.environment = Some(rovai_core::member_environment::LaunchEnvironment {
            values: Some(BTreeMap::from([
                ("PATH".into(), "/usr/bin:/bin".into()),
                ("AUTH_ENABLED".into(), "1".into()),
                ("XAI_API_KEY".into(), "wire-stdout".into()),
                ("OPENAI_API_KEY".into(), "test".into()),
                ("ANTHROPIC_API_KEY".into(), "IDENTIFIER".into()),
            ])),
            overlay: None,
        });
        let workspace = AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().to_string());
        let (incoming, mut receiver) = mpsc::unbounded_channel();
        let host = AcpHost::spawn(
            &root,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &frozen,
            incoming,
            Some(exact_builtin_tools(&root)),
            CompactionDetectorPolicy::Disabled,
            true,
            &BTreeMap::new(),
            &root.join("private"),
            None,
            None,
        )
        .await
        .unwrap();
        let runtime = AcpRuntime::from_test_host(
            AcpRuntimeOwner {
                agent_run_id: "run-kimi-038-terminal-wire".to_string(),
                execution_epoch: 1,
            },
            host.clone(),
            "sha256:compatibility".to_owned(),
            "sha256:mcp".to_string(),
            root.clone(),
            Some(exact_attachment_root(&root)),
            "runtime_managed".to_string(),
            AcpSessionPermissions {
                session_mode: None,
                mode: Some("yolo".to_string()),
                ..Default::default()
            },
            None,
        );
        runtime
            .start_or_resume_session(
                None,
                AcpSessionCapabilities::default(),
                "runtime_default",
                "runtime_default",
                &json!({}),
                &BTreeMap::new(),
            )
            .await
            .unwrap();
        assert_eq!(
            runtime.session_id().await.as_deref(),
            Some("session-kimi-038-terminal-1-wire-stdout")
        );
        let original = json!({"sessionId":"session-kimi-038-terminal-1-wire-stdout", "args":["wire-stdout", "1"]});
        let public = runtime.redact_output(&original);
        assert_eq!(public["args"], json!(["[redacted]", "1"]));
        assert_eq!(original["args"], json!(["wire-stdout", "1"]));
        host.send_host_diagnostic("test failure: wire-stdout; retry 1".into());
        let diagnostic = receiver.recv().await.unwrap();
        assert!(
            matches!(diagnostic, AcpIncoming::HostDiagnostic { ref text, .. } if text == "[redacted] failure: [redacted]; retry 1")
        );
        runtime
            .start_prompt(
                "delivery-kimi-038-terminal",
                "exercise standard ACP terminal",
            )
            .await
            .unwrap();
        receive_through_prompt_completion(&mut receiver).await;

        let protocol = std::fs::read_to_string(&protocol_log).unwrap();
        assert!(protocol.lines().any(|line| {
            let Ok(message) = serde_json::from_str::<Value>(line) else {
                return false;
            };
            message.get("method") == Some(&json!("session/set_config_option"))
                && message.pointer("/params/configId") == Some(&json!("mode"))
                && message.pointer("/params/value") == Some(&json!("yolo"))
        }));
        let response = |id| {
            protocol
                .lines()
                .filter_map(|line| serde_json::from_str::<Value>(line).ok())
                .find(|message| message.get("id").and_then(Value::as_u64) == Some(id))
                .unwrap_or_else(|| panic!("Kimi 0.38 fixture has no response {id}"))
        };
        assert!(response(91).pointer("/result/terminalId").is_some());
        assert_eq!(response(93).pointer("/result/exitCode"), Some(&json!(7)));
        let final_output = response(94);
        assert!(
            final_output
                .pointer("/result/output")
                .and_then(Value::as_str)
                .is_some_and(|output| {
                    output.contains("wire-stdout") && output.contains("wire-stderr")
                })
        );
        assert_eq!(
            final_output.pointer("/result/exitStatus/exitCode"),
            Some(&json!(7))
        );
        assert_eq!(response(95).get("result"), Some(&json!({})));
        assert_eq!(response(96).get("result"), Some(&json!({})));
        assert_eq!(response(97).get("result"), Some(&json!({})));
        assert!(
            host.client_terminal_bridge
                .as_ref()
                .unwrap()
                .is_empty()
                .await
        );

        // Classification needs the original machine fields even when a short
        // credential is also a substring of the target, path or reason code.
        for (kind, method, code, mut data) in [
            (
                AdapterKind::QoderCli,
                "session/resume",
                -32602,
                json!({"code":"INVALID_SESSION_IDENTIFIER","sessionId":"session-test","projectRoot":"/work/test/project"}),
            ),
            (
                AdapterKind::CopilotCli,
                "session/load",
                -32002,
                json!({"uri":"Session session-test not found"}),
            ),
            (
                AdapterKind::QwenCode,
                "session/resume",
                -32002,
                json!({"uri":"session:session-test"}),
            ),
        ] {
            data["error"] = json!("test provider detail IDENTIFIER");
            let (sender, error_response) = oneshot::channel();
            host.complete_pending(
                999,
                PendingRpc::Response { sender, method: method.into(), steer_target: None },
                json!({"id":999,"error":{"code":code,"message":"wire-stdout test IDENTIFIER failure 1","data":data}}),
            ).await;
            let detail = error_response.await.unwrap().unwrap_err();
            let typed = detail.downcast_ref::<AcpRpcError>().unwrap();
            assert_eq!(typed.code, Some(code));
            assert!(typed.rejects_restore_target(kind, "session-test", "/work/test/project"));
            assert!(!typed.rejects_restore_target(kind, "session-other", "/work/other/project"));
            assert!(detail.to_string().contains("failure 1"));
            assert!(detail.to_string().contains("[redacted]"));
            for secret in ["wire-stdout", "test", "IDENTIFIER"] {
                assert!(!detail.to_string().contains(secret));
            }
            for formatted in [
                typed.to_string(),
                format!("{typed:?}"),
                format!("{typed:#?}"),
                detail.to_string(),
                format!("{detail:#}"),
                format!("{detail:?}"),
                format!("{detail:#?}"),
            ] {
                // Anyhow may append a backtrace with Rust's `tests` namespace.
                // Check the actual native values rather than that unrelated word.
                for secret in [
                    "wire-stdout",
                    "IDENTIFIER",
                    "session-test",
                    "/work/test/project",
                ] {
                    assert!(
                        !formatted.contains(secret),
                        "RPC error formatting leaked a credential"
                    );
                }
            }
        }

        runtime.detach().await;
        host.shutdown().await;
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn client_terminal_output_is_bounded_and_reports_truncation() {
        let mut output = AcpClientTerminalOutput::new(4);
        output.append(b"abcdef");
        assert_eq!(output.snapshot(), ("cdef".to_string(), true));
    }

    #[tokio::test]
    async fn client_terminal_create_output_wait_and_release_use_the_run_context() {
        let root = std::env::temp_dir().join(format!(
            "rovai-acp-client-terminal-lifecycle-{}",
            uuid::Uuid::new_v4()
        ));
        let external_cwd = std::env::temp_dir().join(format!(
            "rovai-acp-client-terminal-external-cwd-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::create_dir_all(&external_cwd).unwrap();
        let bridge = terminal_bridge(&root);
        let owner = terminal_owner();
        let created = bridge
            .create(
                "session-terminal",
                &owner,
                &json!({
                    "sessionId": "session-terminal",
                    "command": "/bin/sh",
                    "args": [
                        "-c",
                        "printf 'stdout:%s:%s:%s' \"$PWD\" \"$ROVAI_TERMINAL_BASE\" \"$TERMINAL_OVERRIDE\"; printf ':stderr' >&2; exit 7"
                    ],
                    "env": [{"name": "TERMINAL_OVERRIDE", "value": "request-environment"}],
                    "cwd": external_cwd,
                    "outputByteLimit": 65536,
                }),
            )
            .await
            .unwrap();
        let terminal_id = created["terminalId"].as_str().unwrap();

        let initial = bridge
            .output("session-terminal", &owner, terminal_id)
            .await
            .unwrap();
        assert_eq!(initial["truncated"], false);
        let exit = bridge
            .wait_for_exit("session-terminal", &owner, terminal_id)
            .await
            .unwrap();
        assert_eq!(exit["exitCode"], 7);
        assert!(exit["signal"].is_null());
        let output = bridge
            .output("session-terminal", &owner, terminal_id)
            .await
            .unwrap();
        let text = output["output"].as_str().unwrap();
        assert!(text.contains(&format!(
            "stdout:{}",
            external_cwd.canonicalize().unwrap().display()
        )));
        assert!(text.contains("base-environment"));
        assert!(text.contains("request-environment"));
        assert!(text.contains(":stderr"));
        assert_eq!(output["exitStatus"]["exitCode"], 7);

        bridge
            .release("session-terminal", &owner, terminal_id)
            .await
            .unwrap();
        bridge
            .release("session-terminal", &owner, terminal_id)
            .await
            .expect("terminal/release must be idempotent");
        assert!(
            bridge
                .output("session-terminal", &owner, terminal_id)
                .await
                .is_err()
        );

        let default_cwd = bridge
            .create(
                "session-terminal",
                &owner,
                &json!({
                    "sessionId": "session-terminal",
                    "command": "/bin/sh",
                    "args": ["-c", "printf '%s' \"$PWD\""],
                }),
            )
            .await
            .unwrap();
        let default_cwd_terminal_id = default_cwd["terminalId"].as_str().unwrap();
        bridge
            .wait_for_exit("session-terminal", &owner, default_cwd_terminal_id)
            .await
            .unwrap();
        let default_cwd_output = bridge
            .output("session-terminal", &owner, default_cwd_terminal_id)
            .await
            .unwrap();
        assert_eq!(
            default_cwd_output["output"],
            root.canonicalize().unwrap().display().to_string()
        );
        bridge
            .release("session-terminal", &owner, default_cwd_terminal_id)
            .await
            .unwrap();
        assert!(bridge.is_empty().await);
        std::fs::remove_dir_all(root).unwrap();
        std::fs::remove_dir_all(external_cwd).unwrap();
    }

    #[tokio::test]
    async fn client_terminal_resolves_commands_after_request_cwd_and_env_are_final() {
        let root = std::env::temp_dir().join(format!(
            "rovai-acp-client-terminal-command-context-{}",
            uuid::Uuid::new_v4()
        ));
        let request_cwd = root.join("request-cwd");
        let request_bin = root.join("request-bin");
        std::fs::create_dir_all(request_cwd.join("scripts")).unwrap();
        std::fs::create_dir_all(&request_bin).unwrap();
        make_executable(
            &request_bin.join("terminal-context-tool"),
            "#!/bin/sh\nprintf 'request-path:%s' \"$PWD\"\n",
        );
        make_executable(
            &request_cwd.join("scripts/build"),
            "#!/bin/sh\nprintf relative-cwd\n",
        );
        let bridge = terminal_bridge(&root);
        let owner = terminal_owner();

        let bare = bridge
            .create(
                "session-command-context",
                &owner,
                &json!({
                    "sessionId": "session-command-context",
                    "command": "terminal-context-tool",
                    "cwd": request_cwd,
                    "env": [{
                        "name": "PATH",
                        "value": std::env::join_paths([&request_bin]).unwrap().to_string_lossy()
                    }],
                }),
            )
            .await
            .unwrap();
        let bare_id = bare["terminalId"].as_str().unwrap();
        bridge
            .wait_for_exit("session-command-context", &owner, bare_id)
            .await
            .unwrap();
        let bare_output = bridge
            .output("session-command-context", &owner, bare_id)
            .await
            .unwrap();
        assert_eq!(
            bare_output["output"],
            format!(
                "request-path:{}",
                request_cwd.canonicalize().unwrap().display()
            )
        );
        bridge
            .release("session-command-context", &owner, bare_id)
            .await
            .unwrap();

        let relative = bridge
            .create(
                "session-command-context",
                &owner,
                &json!({
                    "sessionId": "session-command-context",
                    "command": "scripts/build",
                    "cwd": request_cwd,
                }),
            )
            .await
            .unwrap();
        let relative_id = relative["terminalId"].as_str().unwrap();
        bridge
            .wait_for_exit("session-command-context", &owner, relative_id)
            .await
            .unwrap();
        let relative_output = bridge
            .output("session-command-context", &owner, relative_id)
            .await
            .unwrap();
        assert_eq!(relative_output["output"], "relative-cwd");
        bridge
            .release("session-command-context", &owner, relative_id)
            .await
            .unwrap();

        assert!(bridge.is_empty().await);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[tokio::test]
    async fn client_terminal_kill_is_safe_and_keeps_the_handle_until_release() {
        let root = std::env::temp_dir().join(format!(
            "rovai-acp-client-terminal-kill-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&root).unwrap();
        let bridge = terminal_bridge(&root);
        let owner = terminal_owner();
        let created = bridge
            .create(
                "session-kill",
                &owner,
                &json!({
                    "sessionId": "session-kill",
                    "command": "/bin/sh",
                    "args": ["-c", "printf started; sleep 30"],
                    "cwd": root,
                }),
            )
            .await
            .unwrap();
        let terminal_id = created["terminalId"].as_str().unwrap();
        bridge
            .kill("session-kill", &owner, terminal_id)
            .await
            .unwrap();
        let exit = timeout(
            Duration::from_secs(2),
            bridge.wait_for_exit("session-kill", &owner, terminal_id),
        )
        .await
        .expect("killed terminal must exit promptly")
        .unwrap();
        assert!(exit["exitCode"].is_null() || exit["exitCode"].as_u64() != Some(0));
        bridge
            .kill("session-kill", &owner, terminal_id)
            .await
            .expect("terminal/kill must be safe after exit");
        let output = bridge
            .output("session-kill", &owner, terminal_id)
            .await
            .unwrap();
        assert!(output["exitStatus"].is_object());
        bridge
            .release("session-kill", &owner, terminal_id)
            .await
            .unwrap();
        std::fs::remove_dir_all(root).unwrap();
    }

    #[tokio::test]
    async fn client_terminal_host_cleanup_reaps_processes_and_closes_the_bridge() {
        let root = std::env::temp_dir().join(format!(
            "rovai-acp-client-terminal-host-cleanup-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&root).unwrap();
        let terminal_pid = root.join("terminal.pid");
        let bridge = terminal_bridge(&root);
        let owner = terminal_owner();
        bridge
            .create(
                "session-host-cleanup",
                &owner,
                &json!({
                    "sessionId": "session-host-cleanup",
                    "command": "/bin/sh",
                    "args": [
                        "-c",
                        format!("printf '%s' $$ > '{}'; exec sleep 30", terminal_pid.display())
                    ],
                    "cwd": root,
                }),
            )
            .await
            .unwrap();
        timeout(Duration::from_secs(2), async {
            while !terminal_pid.exists() {
                tokio::time::sleep(Duration::from_millis(10)).await;
            }
        })
        .await
        .expect("Host cleanup Terminal process did not start");
        let pid = std::fs::read_to_string(&terminal_pid)
            .unwrap()
            .parse::<i32>()
            .unwrap();

        bridge.release_all().await;

        assert!(bridge.is_empty().await);
        assert!(!process_is_alive(pid));
        let late_create = bridge
            .create(
                "session-host-cleanup",
                &owner,
                &json!({
                    "sessionId": "session-host-cleanup",
                    "command": "/bin/sh",
                    "args": ["-c", "exit 0"],
                    "cwd": root,
                }),
            )
            .await
            .expect_err("closed Host must reject a late terminal/create");
        assert!(late_create.to_string().contains("Bridge is closed"));
        std::fs::remove_dir_all(root).unwrap();
    }

    #[tokio::test]
    async fn client_terminal_rejects_invalid_cwd_and_cleans_a_run_session() {
        let root = std::env::temp_dir().join(format!(
            "rovai-acp-client-terminal-scope-{}",
            uuid::Uuid::new_v4()
        ));
        let missing = std::env::temp_dir().join(format!(
            "rovai-acp-client-terminal-missing-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&root).unwrap();
        let bridge = terminal_bridge(&root);
        let owner = terminal_owner();
        let relative = bridge
            .create(
                "session-scope",
                &owner,
                &json!({
                    "sessionId": "session-scope",
                    "command": "/bin/sh",
                    "args": ["-c", "exit 0"],
                    "cwd": "relative",
                }),
            )
            .await
            .expect_err("relative cwd must be rejected");
        assert!(relative.to_string().contains("cwd must be absolute"));
        let nonexistent = bridge
            .create(
                "session-scope",
                &owner,
                &json!({
                    "sessionId": "session-scope",
                    "command": "/bin/sh",
                    "args": ["-c", "exit 0"],
                    "cwd": missing,
                }),
            )
            .await
            .expect_err("nonexistent absolute cwd must be rejected");
        assert!(
            nonexistent
                .to_string()
                .contains("cwd is not an existing directory")
        );

        let created = bridge
            .create(
                "session-scope",
                &owner,
                &json!({
                    "sessionId": "session-scope",
                    "command": "/bin/sh",
                    "args": ["-c", "sleep 30"],
                    "cwd": root,
                }),
            )
            .await
            .unwrap();
        let terminal_id = created["terminalId"].as_str().unwrap().to_string();
        bridge.release_session("session-scope", &owner).await;
        assert!(bridge.is_empty().await);
        assert!(
            bridge
                .output("session-scope", &owner, &terminal_id)
                .await
                .is_err()
        );
        std::fs::remove_dir_all(root).unwrap();
    }

    #[tokio::test]
    async fn runtime_cancellation_terminates_and_releases_client_terminals() {
        let root = std::env::temp_dir().join(format!(
            "rovai-acp-client-terminal-cancel-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&root).unwrap();
        let executable = root.join("kimi");
        let protocol_log = root.join("protocol.jsonl");
        let terminal_pid = root.join("terminal.pid");
        let late_terminal_pid = root.join("late-terminal.pid");
        let terminal_request = serde_json::to_string(&json!({
            "jsonrpc": "2.0",
            "id": 91,
            "method": "terminal/create",
            "params": {
                "sessionId": "session-kimi-terminal",
                "command": "/bin/sh",
                "args": [
                    "-c",
                    format!("printf '%s' $$ > '{}'; exec sleep 30", terminal_pid.display())
                ],
                "cwd": root,
                "outputByteLimit": 65536,
            }
        }))
        .unwrap();
        let late_terminal_request = serde_json::to_string(&json!({
            "jsonrpc": "2.0",
            "id": 92,
            "method": "terminal/create",
            "params": {
                "sessionId": "session-kimi-terminal",
                "command": "/bin/sh",
                "args": [
                    "-c",
                    format!(
                        "printf '%s' $$ > '{}'; exec sleep 30",
                        late_terminal_pid.display()
                    )
                ],
                "cwd": root,
            }
        }))
        .unwrap();
        make_executable(
            &executable,
            &format!(
                r#"#!/bin/sh
IFS= read -r initialize || exit 1
printf '%s\n' "$initialize" >> '{}'
printf '%s\n' '{{"jsonrpc":"2.0","id":1,"result":{{"protocolVersion":1,"agentCapabilities":{{}}}}}}'
IFS= read -r session_new || exit 1
printf '%s\n' "$session_new" >> '{}'
printf '%s\n' '{{"jsonrpc":"2.0","id":2,"result":{{"sessionId":"session-kimi-terminal","configOptions":[{{"id":"mode","currentValue":"default","options":[{{"value":"default","name":"Default"}}]}}]}}}}'
IFS= read -r mode || exit 1
printf '%s\n' "$mode" >> '{}'
printf '%s\n' '{{"jsonrpc":"2.0","id":3,"result":null}}'
IFS= read -r prompt || exit 1
printf '%s\n' "$prompt" >> '{}'
cat <<'ROVAI_TERMINAL_REQUEST'
{}
ROVAI_TERMINAL_REQUEST
IFS= read -r terminal_response || exit 1
printf '%s\n' "$terminal_response" >> '{}'
while IFS= read -r message; do
  printf '%s\n' "$message" >> '{}'
  if printf '%s' "$message" | grep -q '"method":"session/cancel"'; then
    cat <<'ROVAI_LATE_TERMINAL_REQUEST'
{}
ROVAI_LATE_TERMINAL_REQUEST
    IFS= read -r late_terminal_response || exit 1
    printf '%s\n' "$late_terminal_response" >> '{}'
  fi
done
"#,
                protocol_log.display(),
                protocol_log.display(),
                protocol_log.display(),
                protocol_log.display(),
                terminal_request,
                protocol_log.display(),
                protocol_log.display(),
                late_terminal_request,
                protocol_log.display(),
            ),
        );

        let frozen = frozen_kimi_runtime(&executable);
        let workspace = AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().to_string());
        let (incoming, mut receiver) = mpsc::unbounded_channel();
        let host = AcpHost::spawn(
            &root,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &frozen,
            incoming,
            Some(exact_builtin_tools(&root)),
            CompactionDetectorPolicy::Disabled,
            true,
            &BTreeMap::new(),
            &root.join("private"),
            None,
            None,
        )
        .await
        .unwrap();
        let runtime = AcpRuntime::from_test_host(
            AcpRuntimeOwner {
                agent_run_id: "run-kimi-terminal-cancel".to_string(),
                execution_epoch: 1,
            },
            host.clone(),
            "sha256:compatibility".to_owned(),
            "sha256:mcp".to_string(),
            root.clone(),
            Some(exact_attachment_root(&root)),
            "runtime_managed".to_string(),
            AcpSessionPermissions {
                session_mode: None,
                mode: Some("default".to_string()),
                ..Default::default()
            },
            None,
        );
        runtime
            .start_or_resume_session(
                None,
                AcpSessionCapabilities::default(),
                "runtime_default",
                "runtime_default",
                &json!({}),
                &BTreeMap::new(),
            )
            .await
            .unwrap();
        runtime
            .start_prompt("delivery-kimi-terminal", "run a shell command")
            .await
            .unwrap();

        timeout(Duration::from_secs(2), async {
            while !terminal_pid.exists() {
                tokio::time::sleep(Duration::from_millis(10)).await;
            }
        })
        .await
        .expect("Kimi terminal process did not start");
        let pid = std::fs::read_to_string(&terminal_pid)
            .unwrap()
            .parse::<i32>()
            .unwrap();
        let cancellation = runtime
            .cancel_until(tokio::time::Instant::now() + Duration::from_secs(2))
            .await
            .unwrap_err();
        assert!(
            cancellation.to_string().contains("deadline"),
            "releasing client terminals alone cannot confirm the native prompt"
        );

        assert!(
            host.client_terminal_bridge
                .as_ref()
                .unwrap()
                .is_empty()
                .await
        );
        assert!(
            receiver.try_recv().is_err(),
            "Terminal output must stay protocol-private"
        );
        timeout(Duration::from_secs(2), async {
            loop {
                if !process_is_alive(pid) {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(10)).await;
            }
        })
        .await
        .expect("AgentRun cancellation left the Terminal process alive");
        timeout(Duration::from_secs(2), async {
            loop {
                let protocol = std::fs::read_to_string(&protocol_log).unwrap_or_default();
                let late_create_was_rejected = protocol.lines().any(|line| {
                    serde_json::from_str::<Value>(line).is_ok_and(|message| {
                        message.get("id").and_then(Value::as_u64) == Some(92)
                            && message.get("error").is_some()
                    })
                });
                if protocol.contains("\"terminalId\"")
                    && protocol.contains("\"method\":\"session/cancel\"")
                    && late_create_was_rejected
                {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(10)).await;
            }
        })
        .await
        .expect("Kimi fixture did not observe Terminal response and cancellation");
        assert!(
            !late_terminal_pid.exists(),
            "terminal/create raced past the AgentRun cancellation fence"
        );

        host.shutdown().await;
        std::fs::remove_dir_all(root).unwrap();
    }

    #[tokio::test]
    async fn grok_official_model_config_resolves_only_referenced_secure_environment() {
        // A subprocess owns the changed Host environment; the parallel test runner
        // and daily application never have their global environment mutated.
        if std::env::var_os("ROVAI_GROK_ENV_FIXTURE").is_none() {
            let output = std::process::Command::new(std::env::current_exe().unwrap())
                .args(["--exact", "acp::tests::grok_official_model_config_resolves_only_referenced_secure_environment", "--nocapture"])
                .env("ROVAI_GROK_ENV_FIXTURE", "1")
                .env("XAI_API_KEY", "fixture-current-host")
                .env("GROK_CODE_XAI_API_KEY", "fixture-added-after-session")
                .output().unwrap();
            assert!(
                output.status.success(),
                "isolated Grok fixture failed: {}",
                String::from_utf8_lossy(&output.stdout)
            );
            return;
        }
        let root = std::env::temp_dir().join(format!(
            "rovai-grok-provider-config-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&root).unwrap();
        let config_path = root.join("config.toml");
        let environment_path = root.join(".env");
        std::fs::write(
            &config_path,
            concat!(
                "[models]\n",
                "default = \"minimax-m3\"\n",
                "\n",
                "[model.minimax-m3]\n",
                "model = \"MiniMax-M3\"\n",
                "context_window = 204800\n",
                "base_url = \"https://api.minimaxi.com/v1\"\n",
                "env_key = \"MINIMAX_API_KEY\"\n",
                "env_http_headers = { \"X-Tenant\" = \"MINIMAX_TENANT_TOKEN\" }\n",
            ),
        )
        .unwrap();
        std::fs::write(
            &environment_path,
            concat!(
                "export MINIMAX_API_KEY='test-plan-key'\n",
                "MINIMAX_TENANT_TOKEN=test-tenant\n",
                "UNREFERENCED_SECRET=must-not-pass\n",
                "EDITOR=first-editor\n",
                "EDITOR=second-editor\n",
                "my-var=1\n",
            ),
        )
        .unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&environment_path, std::fs::Permissions::from_mode(0o600))
                .unwrap();
        }

        let configuration = load_grok_native_configuration_from_paths(
            &root,
            &config_path,
            &environment_path,
            &BTreeMap::new(),
        )
        .unwrap();
        assert_eq!(
            configuration.context_windows.get("minimax-m3"),
            Some(&204800)
        );
        assert!(!configuration.context_windows.contains_key("unknown"));
        assert!(configuration.byok_configured);
        assert_eq!(configuration.environment.len(), 2);
        assert_eq!(
            configuration.environment["MINIMAX_API_KEY"],
            "test-plan-key"
        );
        assert_eq!(
            configuration.environment["MINIMAX_TENANT_TOKEN"],
            "test-tenant"
        );
        assert!(
            !configuration
                .environment
                .contains_key("UNREFERENCED_SECRET")
        );

        let mut command = Command::new("/usr/bin/true");
        apply_grok_native_configuration(&mut command, configuration);
        let environment = command
            .as_std()
            .get_envs()
            .map(|(key, value)| {
                (
                    key.to_string_lossy().to_string(),
                    value.unwrap().to_string_lossy().to_string(),
                )
            })
            .collect::<BTreeMap<_, _>>();
        assert_eq!(environment.len(), 3);
        assert_eq!(environment["MINIMAX_API_KEY"], "test-plan-key");
        assert_eq!(environment["MINIMAX_TENANT_TOKEN"], "test-tenant");
        assert_eq!(environment["GROK_DISABLE_AUTOUPDATER"], "1");
        assert!(!environment.contains_key("EDITOR"));
        assert!(!environment.contains_key("my-var"));
        assert!(!environment.contains_key("GROK_DEFAULT_MODEL"));
        assert!(!environment.contains_key("GROK_MODELS_BASE_URL"));

        // Native .env still wins for its explicitly referenced entries. For
        // inherited entries, run the actual Grok launch configuration under each
        // session snapshot, after generic Command injection.
        for (saved_key, added_key) in [
            ("fixture-member-key", None),
            ("fixture-old-session-key", None),
            ("fixture-current-host", Some("fixture-added-after-session")),
        ] {
            let mut values = BTreeMap::from([
                ("GROK_HOME".into(), root.to_string_lossy().into_owned()),
                ("PATH".into(), "/usr/bin:/bin".into()),
                ("XAI_API_KEY".into(), saved_key.into()),
                (
                    "MINIMAX_API_KEY".into(),
                    "session-value-overridden-by-native-file".into(),
                ),
            ]);
            if let Some(value) = added_key {
                values.insert("GROK_CODE_XAI_API_KEY".into(), value.into());
            }
            let snapshot = rovai_core::member_environment::LaunchEnvironment {
                values: Some(values),
                overlay: None,
            };
            rovai_core::runtime_discovery::with_launch_environment(Some(snapshot), async {
                let mut command = Command::new("/bin/sh");
                command.args(["-c", "printf '%s\\0%s\\0%s' \"$XAI_API_KEY\" \"${GROK_CODE_XAI_API_KEY-absent}\" \"$MINIMAX_API_KEY\""]);
                rovai_core::runtime_discovery::configure_runtime_command(AdapterKind::GrokBuild, &mut command);
                configure_grok_native_environment(&mut command).unwrap();
                let spec = ManagedProcessLaunchSpec::capture(&command, ManagedProcessPurpose::RuntimeOneShot,
                    ManagedStdinPolicy::Null, ManagedWindowsArgvDialect::MicrosoftCrt, "grok-environment-fixture").unwrap();
                let mut child = ManagedProcess::spawn(spec).unwrap();
                let mut bytes = Vec::new();
                child.take_stdout().unwrap().read_to_end(&mut bytes).await.unwrap();
                assert!(child.wait().await.unwrap().success());
                child.force_terminate_tree().unwrap();
                assert_eq!(String::from_utf8(bytes).unwrap().split('\0').collect::<Vec<_>>(),
                    [saved_key, added_key.unwrap_or("absent"), "test-plan-key"]);
            }).await;
        }

        for (contents, message) in [
            (
                "XAI_API_KEY=first-test-key\nXAI_API_KEY=second-test-key\n",
                "duplicate Grok Build environment key XAI_API_KEY at",
            ),
            (
                "# Malformed credential below\nXAI_API_KEY test-key\n",
                "invalid Grok Build environment source at",
            ),
        ] {
            std::fs::write(&environment_path, contents).unwrap();
            let error = load_grok_native_configuration_from_paths(
                &root,
                &config_path,
                &environment_path,
                &BTreeMap::new(),
            )
            .unwrap_err();
            assert_eq!(
                error.to_string(),
                format!("{message} {}:2", environment_path.display())
            );
        }

        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn grok_official_literal_api_key_is_byok_without_a_rovai_translation() {
        let root = std::env::temp_dir().join(format!(
            "rovai-grok-provider-config-literal-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&root).unwrap();
        let config_path = root.join("config.toml");
        std::fs::write(
            &config_path,
            concat!(
                "[model.minimax-m3]\n",
                "model = \"MiniMax-M3\"\n",
                "base_url = \"https://api.minimaxi.com/v1\"\n",
                "api_key = \"test-plan-key\"\n",
            ),
        )
        .unwrap();
        let configuration = load_grok_native_configuration_from_paths(
            &root,
            &config_path,
            &root.join(".env"),
            &BTreeMap::new(),
        )
        .unwrap();
        assert!(configuration.byok_configured);
        assert!(configuration.environment.is_empty());

        std::fs::remove_dir_all(root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn grok_environment_source_rejects_group_readable_secrets() {
        use std::os::unix::fs::PermissionsExt;

        let root = std::env::temp_dir().join(format!(
            "rovai-grok-provider-config-permissions-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&root).unwrap();
        let config_path = root.join("config.toml");
        let environment_path = root.join(".env");
        std::fs::write(
            &config_path,
            "[model.minimax-m3]\nenv_key = \"MINIMAX_API_KEY\"\n",
        )
        .unwrap();
        std::fs::write(&environment_path, "MINIMAX_API_KEY=test-plan-key\n").unwrap();
        std::fs::set_permissions(&environment_path, std::fs::Permissions::from_mode(0o640))
            .unwrap();

        let error = load_grok_native_configuration_from_paths(
            &root,
            &config_path,
            &environment_path,
            &BTreeMap::new(),
        )
        .expect_err("group-readable Grok environment secrets must fail closed");
        assert!(error.to_string().contains("group or others"));

        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn codebuddy_launch_preserves_native_default_and_explicit_model_selection() {
        let mut session = json!({"models":{"currentModelId":"selected", "availableModels":[
            {"modelId":"other","_meta":{"maxInputTokens":999}},
            {"modelId":"selected","_meta":{"maxInputTokens":1000}}
        ]}});
        let context = codebuddy_context_model(&session).unwrap();
        assert_eq!(context.model_id, "selected");
        assert_eq!(context.window_tokens, Some(1000));
        for invalid in [
            Value::Null,
            json!(0),
            json!(-1),
            json!("1000"),
            json!(9_007_199_254_740_992_i64),
        ] {
            session["models"]["availableModels"][1]["_meta"]["maxInputTokens"] = invalid;
            assert_eq!(
                codebuddy_context_model(&session).unwrap().window_tokens,
                None
            );
        }
        session["models"]["currentModelId"] = json!("unlisted");
        assert_eq!(
            codebuddy_context_model(&session).unwrap().window_tokens,
            None
        );
        session["models"]["currentModelId"] = Value::Null;
        assert!(codebuddy_context_model(&session).is_none());
        let root =
            std::env::temp_dir().join(format!("rovai-codebuddy-policy-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(root.join(".codebuddy")).unwrap();
        // Native settings, including parse errors, belong to the CLI. Launch
        // preparation must not read or copy any of these files.
        let native_paths = [
            root.join("settings.json"),
            root.join(".codebuddy/settings.json"),
            root.join(".codebuddy/settings.local.json"),
        ];
        let native_text = "{native-settings-are-cli-owned";
        for path in &native_paths {
            std::fs::write(path, native_text).unwrap();
        }
        let workspace = AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().to_string());
        let policy = [
            ("CODEBUDDY_CODE_DISABLE_BACKGROUND_TASKS", "1"),
            ("CODEBUDDY_BASH_AUTO_BACKGROUND_DISABLED", "1"),
            ("CODEBUDDY_BASH_ASSISTANT_BUDGET_MS", "0"),
        ];
        for (source, model_id, expected) in [
            ("runtime_default", "codebuddy-cli://runtime-default", None),
            (
                "runtime",
                "custom-local:MiniMax-M3",
                Some("custom-local:MiniMax-M3"),
            ),
        ] {
            for with_mcp in [false, true] {
                let mut runtime = frozen_kiro_runtime();
                runtime.adapter_kind = AdapterKind::CodebuddyCli;
                runtime.permissions.adapter_kind = AdapterKind::CodebuddyCli;
                runtime.permissions.values = json!({"permission_mode":"bypassPermissions"});
                runtime.model.source = source.to_string();
                runtime.model.model_id = model_id.to_string();
                let mut command = Command::new("/usr/bin/true");
                command.env("CODEBUDDY_CONFIG_DIR", &root);
                command.env("PROCESS_ONLY", "preserved");
                for (key, _) in policy {
                    command.env(key, "9");
                }
                let servers = if with_mcp {
                    BTreeMap::from([(
                        "fixture".into(),
                        McpServerDefinition::StreamableHttp {
                            url: "https://mcp.invalid/example".into(),
                            headers: BTreeMap::new(),
                        },
                    )])
                } else {
                    BTreeMap::new()
                };
                let mcp = configure_runtime_command(
                    &mut command,
                    &workspace,
                    PermissionSemantics::RuntimeManagedV2,
                    &runtime,
                    false,
                    &servers,
                    &root,
                    None,
                    None,
                    None,
                )
                .unwrap();
                assert_eq!(
                    mcp.is_some(),
                    with_mcp,
                    "policy precedes the MCP early return"
                );
                let arguments = command.as_std().get_args().collect::<Vec<_>>();
                let selected = arguments
                    .windows(2)
                    .find(|pair| pair[0] == "--model")
                    .map(|pair| pair[1].to_str().unwrap());
                assert_eq!(selected, expected);
                assert!(!arguments.iter().any(|arg| *arg == "--settings"));
                assert!(!root.join("acp-host").exists());
                for (key, value) in policy.into_iter().chain([("PROCESS_ONLY", "preserved")]) {
                    assert_eq!(
                        command
                            .as_std()
                            .get_envs()
                            .find(|(name, _)| *name == key)
                            .unwrap()
                            .1
                            .unwrap(),
                        value
                    );
                }
                for path in &native_paths {
                    assert_eq!(std::fs::read_to_string(path).unwrap(), native_text);
                }
                drop(mcp);
            }
        }
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn cursor_effective_launch_preserves_native_permissions_and_narrows_read_only() {
        let root =
            std::env::temp_dir().join(format!("rovai-cursor-launch-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let runtime = frozen_cursor_runtime(Path::new("/usr/bin/true"));
        let attachment_root = exact_attachment_root(&root);
        let run_tmp = root.join("run-tmp");
        std::fs::create_dir_all(&run_tmp).unwrap();
        let configure = |workspace: &AgentRunWorkspace| {
            let mut command = Command::new("/usr/bin/true");
            configure_runtime_command(
                &mut command,
                workspace,
                PermissionSemantics::CoreEnforcedV1,
                &runtime,
                true,
                &BTreeMap::new(),
                &root,
                None,
                Some(&attachment_root),
                Some(&run_tmp),
            )
            .unwrap();
            command
                .as_std()
                .get_args()
                .map(|value| value.to_string_lossy().to_string())
                .collect::<Vec<_>>()
        };
        let writable = AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().to_string());
        let mut read_only = writable.clone();
        read_only.access = "read_only".to_string();

        let writable_arguments = configure(&writable);
        assert_eq!(writable_arguments[0], "acp");
        assert!(
            writable_arguments
                .iter()
                .any(|argument| argument == "--force")
        );
        assert_eq!(
            writable_arguments
                .iter()
                .filter(|argument| argument.as_str() == "--add-dir")
                .count(),
            2
        );
        let read_only_arguments = configure(&read_only);
        assert!(
            read_only_arguments
                .windows(2)
                .any(|arguments| arguments == ["--mode", "plan"])
        );
        assert!(
            !read_only_arguments
                .iter()
                .any(|argument| argument == "--force")
        );

        std::fs::remove_dir_all(root).unwrap();
    }

    #[tokio::test]
    async fn cursor_private_requests_route_to_the_unique_prompt_and_notifications_stay_private() {
        let root = std::env::temp_dir().join(format!(
            "rovai-cursor-private-routing-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&root).unwrap();
        let executable = root.join("cursor-agent");
        let protocol_log = root.join("protocol");
        make_executable(
            &executable,
            &format!(
                r#"#!/bin/sh
IFS= read -r initialize || exit 1
printf '%s\n' "$initialize" >> '{}'
printf '%s\n' '{{"jsonrpc":"2.0","id":1,"result":{{"protocolVersion":1,"agentCapabilities":{{}},"authMethods":[{{"id":"cursor_login","name":"Cursor"}}]}}}}'
IFS= read -r authenticate || exit 1
printf '%s\n' "$authenticate" >> '{}'
printf '%s\n' '{{"jsonrpc":"2.0","id":2,"result":null}}'
IFS= read -r session || exit 1
printf '%s\n' "$session" >> '{}'
printf '%s\n' '{{"jsonrpc":"2.0","id":3,"result":{{"sessionId":"cursor-session"}}}}'
IFS= read -r prompt || exit 1
printf '%s\n' "$prompt" >> '{}'
printf '%s\n' '{{"jsonrpc":"2.0","method":"cursor/update_todos","params":{{"todos":[]}}}}'
printf '%s\n' '{{"jsonrpc":"2.0","id":91,"method":"cursor/unknown","params":{{}}}}'
printf '%s\n' '{{"jsonrpc":"2.0","id":90,"method":"cursor/ask_question","params":{{"toolCallId":"tool-1","questions":[]}}}}'
IFS= read -r unknown_response || exit 1
printf '%s\n' "$unknown_response" >> '{}'
IFS= read -r question_response || exit 1
printf '%s\n' "$question_response" >> '{}'
printf '%s\n' '{{"jsonrpc":"2.0","id":4,"result":{{"stopReason":"end_turn"}}}}'
while IFS= read -r ignored; do :; done
"#,
                protocol_log.display(),
                protocol_log.display(),
                protocol_log.display(),
                protocol_log.display(),
                protocol_log.display(),
                protocol_log.display(),
            ),
        );

        let frozen = frozen_cursor_runtime(&executable);
        let workspace = AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().to_string());
        let (incoming, mut receiver) = mpsc::unbounded_channel();
        let builtin_tools = exact_builtin_tools(&root);
        let host = AcpHost::spawn(
            &root,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &frozen,
            incoming,
            Some(builtin_tools),
            CompactionDetectorPolicy::Disabled,
            true,
            &BTreeMap::new(),
            &root.join("private"),
            None,
            None,
        )
        .await
        .unwrap();
        let runtime = AcpRuntime::from_test_host(
            AcpRuntimeOwner {
                agent_run_id: "run-cursor-private".to_string(),
                execution_epoch: 1,
            },
            host.clone(),
            "sha256:compatibility".to_owned(),
            "sha256:mcp".to_string(),
            root.clone(),
            Some(exact_attachment_root(&root)),
            "runtime_managed".to_string(),
            AcpSessionPermissions::default(),
            None,
        );
        let session_id = runtime
            .start_or_resume_session(
                None,
                AcpSessionCapabilities::default(),
                "runtime_default",
                "cursor-agent://runtime-default",
                &json!({}),
                &BTreeMap::new(),
            )
            .await
            .unwrap();
        assert_eq!(session_id, "cursor-session");

        let prompt_id = runtime
            .start_prompt("delivery-cursor-private", "continue")
            .await
            .unwrap();
        let request = receiver
            .recv()
            .await
            .expect("Cursor question was not routed");
        let request_id = match request {
            AcpIncoming::Message {
                native_session_id,
                native_prompt_id,
                delivery_id,
                sequence: 1,
                message,
                ..
            } => {
                assert_eq!(native_session_id, "cursor-session");
                assert_eq!(native_prompt_id, prompt_id);
                assert_eq!(delivery_id, "delivery-cursor-private");
                assert_eq!(
                    message.get("method").and_then(Value::as_str),
                    Some("cursor/ask_question")
                );
                message.get("id").cloned().unwrap()
            }
            other => panic!("unexpected Cursor private message: {other:?}"),
        };
        runtime
            .respond(request_id, json!({"outcome": {"outcome": "skipped"}}))
            .await
            .unwrap();
        assert!(matches!(
            receiver.recv().await,
            Some(AcpIncoming::InputAccepted { native_prompt_id, .. })
                if native_prompt_id == prompt_id
        ));
        assert!(matches!(
            receiver.recv().await,
            Some(AcpIncoming::Message { message, .. })
                if message.get("method").and_then(Value::as_str)
                    == Some("rovai/acp_prompt_completed")
        ));
        assert!(receiver.try_recv().is_err());
        assert!(!host.protocol_violated.load(Ordering::Acquire));
        host.shutdown().await;

        let protocol = std::fs::read_to_string(&protocol_log).unwrap();
        assert!(protocol.contains("\"method\":\"authenticate\""));
        assert!(protocol.contains("\"methodId\":\"cursor_login\""));
        assert!(protocol.contains("\"code\":-32601"));
        assert!(protocol.contains("\"outcome\":\"skipped\""));
        assert!(!protocol.contains("cursor/update_todos\"}"));
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn kiro_effective_launch_trusts_all_only_for_non_legacy_read_only_runs() {
        let root = std::env::temp_dir().join(format!("rovai-kiro-launch-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let runtime = frozen_kiro_runtime();
        let configure = |workspace: &AgentRunWorkspace| {
            let mut command = Command::new("/usr/bin/true");
            configure_runtime_command(
                &mut command,
                workspace,
                PermissionSemantics::CoreEnforcedV1,
                &runtime,
                true,
                &BTreeMap::new(),
                &root,
                Some(&root),
                None,
                None,
            )
            .unwrap();
            command
                .as_std()
                .get_args()
                .map(|value| value.to_string_lossy().to_string())
                .collect::<Vec<_>>()
        };
        let writable = AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().to_string());
        let mut read_only = writable.clone();
        read_only.access = "read_only".to_string();

        assert!(
            configure(&writable)
                .iter()
                .any(|arg| arg == "--trust-all-tools")
        );
        assert!(
            !configure(&read_only)
                .iter()
                .any(|arg| arg == "--trust-all-tools")
        );

        std::fs::remove_dir_all(root).unwrap();
    }

    async fn receive_through_prompt_completion(
        receiver: &mut mpsc::UnboundedReceiver<AcpIncoming>,
    ) {
        loop {
            let incoming = receiver.recv().await.expect("ACP Host stopped early");
            if matches!(
                incoming,
                AcpIncoming::Message { ref message, .. }
                    if message.get("method").and_then(Value::as_str)
                        == Some("rovai/acp_prompt_completed")
            ) {
                return;
            }
        }
    }

    // Opt-in generation smoke through the actual managed process and ACP Host.
    // The caller supplies an isolated HOME with a local deterministic Provider.
    #[tokio::test]
    #[ignore = "requires isolated Command Code 1.88.0 and a local deterministic Provider"]
    async fn isolated_command_code_acp_direct_bootstrap_and_cold_resume() {
        use crate::runtime_startup::{RuntimeEnvironmentVariable, RuntimeStartupConfiguration};
        let root = PathBuf::from(
            std::env::var_os("ROVAI_COMMAND_CODE_SMOKE_ROOT").expect("isolated root required"),
        );
        let executable = PathBuf::from(
            std::env::var_os("ROVAI_COMMAND_CODE_SMOKE_EXECUTABLE")
                .expect("isolated executable required"),
        );
        assert!(root.is_absolute() && root.join("home/.commandcode/providers.json").is_file());
        let paths = std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default()).collect();
        let search = crate::runtime_discovery::RuntimeSearchEnvironment::for_test_paths(1, paths)
            .with_startup_configuration(
                AdapterKind::CommandCodeCli,
                RuntimeStartupConfiguration {
                    program_path: None,
                    environment: vec![RuntimeEnvironmentVariable {
                        name: "HOME".into(),
                        value: root.join("home").to_string_lossy().into_owned(),
                    }],
                    custom_api_snapshot: None,
                    common_environment_unavailable: false,
                    configuration_error: None,
                },
            );
        crate::runtime_discovery::with_runtime_configuration(
            AdapterKind::CommandCodeCli,
            &search,
            async {
                let cwd = root.join("workspace");
                std::fs::create_dir_all(&cwd).unwrap();
                let workspace = AgentRunWorkspace::runtime_managed_path(cwd.to_string_lossy().into_owned());
                let mut frozen = frozen_trae_runtime(&executable);
                frozen.adapter_kind = AdapterKind::CommandCodeCli;
                frozen.reported_version = Some("1.88.0".into());
                frozen.permissions.adapter_kind = AdapterKind::CommandCodeCli;
                frozen.permissions.values = json!({"permission_mode":"bypass"});
                let mut session_id = None;
                let mut previous_pid = None;
                // Same-Host A→B→A, a full-budget value, then a new Host/exact ID.
                for (host_index, bodies) in [
                    vec!["ROVAI_DIRECT_A\n合成指令 \"引号\" \\ = ${literal}".to_owned(),
                         "ROVAI_DIRECT_B\n下一轮指令".into(),
                         "ROVAI_DIRECT_A\n合成指令 \"引号\" \\ = ${literal}".into(),
                         "\"".repeat(crate::context::MAX_SESSION_BOOTSTRAP_BYTES)],
                    vec!["ROVAI_DIRECT_C\n冷恢复指令".to_owned()],
                ].into_iter().enumerate() {
                    let (incoming, mut receiver) = mpsc::unbounded_channel();
                    let host = AcpHost::spawn(
                        &cwd, &workspace, PermissionSemantics::RuntimeManagedV2,
                        &frozen, incoming, Some(exact_builtin_tools(&root)),
                        CompactionDetectorPolicy::Disabled, true, &BTreeMap::new(),
                        &root.join("private"), None, None,
                    ).await.unwrap();
                    let host_root = host.private_config_root.as_ref().unwrap();
                    assert_eq!(std::fs::read_dir(host_root).unwrap().count(), 1);
                    assert!(host_root.join("rovai-bootstrap.mjs").is_file());
                    assert!(!host_root.join("bindings").exists());
                    let pid = host.pid();
                    assert_ne!(pid, previous_pid);
                    previous_pid = pid;
                    let runtime = AcpRuntime::from_test_host(
                        AcpRuntimeOwner { agent_run_id: format!("command-direct-{host_index}"), execution_epoch: 1 },
                        host.clone(), "compatibility".into(), "mcp".into(), cwd.clone(),
                        Some(exact_attachment_root(&root)), "runtime_managed".into(),
                        AcpSessionPermissions::from_frozen(&frozen).unwrap(), frozen.model.dsh_source,
                    );
                    for (run_index, body) in bodies.into_iter().enumerate() {
                        let id = runtime.start_or_resume_session(
                            session_id.as_deref(), runtime.session_capabilities().await,
                            "runtime_default", "runtime_default", &json!({}), &BTreeMap::new(),
                        ).await.unwrap();
                        if let Some(expected) = &session_id { assert_eq!(&id, expected); }
                        session_id = Some(id.clone());
                        if run_index == 0 {
                            // Retain this native owner's mode and explicit BYOK controls.
                            for mode in ["default", "auto-accept", "plan", "dont-ask", "bypass"] {
                                host.rpc("session/set_mode", json!({"sessionId":id, "modeId":mode}))
                                    .await.unwrap();
                            }
                            host.rpc("session/set_model", json!({"sessionId":id, "modelId":"rovai-probe/model"}))
                                .await.unwrap();
                        }
                        if host_index == 0 && run_index == 1 {
                            for args in ["PRIVATE_INVALID_JSON", "42", "null", "{}"] {
                                let error = host.rpc("session/prompt", json!({"sessionId":id,
                                    "prompt":[{"type":"text","text":format!("/rovai-bootstrap {args}")}]}))
                                    .await.unwrap_err();
                                assert!(error.to_string().contains("command_code_bootstrap_invalid"));
                                assert!(!error.to_string().contains(args));
                            }
                        }
                        runtime.bind_managed_bootstrap(&id, &body).await.unwrap();
                        // Ready-route metadata and the control result cannot
                        // enter business input receipts, output or usage.
                        while let Ok(event) = receiver.try_recv() {
                            match event {
                                AcpIncoming::HostDiagnostic { text, .. } => assert!(!text.contains("PRIVATE_INVALID_JSON")),
                                other => panic!("control emitted business event: {other:?}"),
                            }
                        }
                        assert!(!host.protocol_violated.load(Ordering::Acquire));
                        let marker = format!("USER_INPUT_UNCHANGED_{host_index}_{run_index}");
                        let prompt = runtime.start_prompt(&format!("input-{host_index}-{run_index}"), &marker).await.unwrap();
                        let mut accepted = 0;
                        let mut output = String::new();
                        loop {
                            let event = timeout(Duration::from_secs(45), receiver.recv()).await.unwrap().unwrap();
                            match event {
                                AcpIncoming::InputAccepted { native_prompt_id, .. } => {
                                    assert_eq!(native_prompt_id, prompt);
                                    accepted += 1;
                                }
                                AcpIncoming::Message { native_prompt_id, message, .. } => {
                                    assert_eq!(native_prompt_id, prompt);
                                    if message["params"]["update"]["sessionUpdate"] == "agent_message_chunk" {
                                        output.push_str(message["params"]["update"]["content"]["text"].as_str().unwrap());
                                    }
                                    if message["method"] == "rovai/acp_prompt_completed" {
                                        assert_eq!(message["params"]["result"]["stopReason"], "end_turn");
                                        break;
                                    }
                                }
                                AcpIncoming::HostDiagnostic { text, .. } => assert!(!text.contains("PRIVATE_INVALID_JSON")),
                                other => panic!("unexpected business event: {other:?}"),
                            }
                        }
                        assert_eq!(accepted, 1);
                        assert!(output.contains("PROBE_DONE"));
                        assert_eq!(host.pid(), pid);
                        assert_eq!(std::fs::read_dir(host_root).unwrap().count(), 1);
                        eprintln!("COMMAND_DIRECT {}", json!({"host":host_index,"run":run_index,
                            "sessionId":id,"pid":pid,"bootstrapBytes":body.len(),"accepted":accepted}));
                        runtime.detach().await;
                    }
                    host.shutdown().await;
                    assert!(!host_root.exists());
                }
            },
        ).await;
    }

    // This is an opt-in real Runtime smoke, never part of the fixture suite.
    // The caller supplies an isolated Cline native Home and executable; the
    // test proves our shared ACP Host, observer lease and exact cold load seam.
    #[tokio::test]
    #[ignore = "requires explicitly selected installed Cline and an authorized native Provider"]
    async fn isolated_cline_acp_host_observes_warm_and_exact_cold_prompts() {
        let executable = std::env::var_os("ROVAI_CLINE_SMOKE_EXECUTABLE")
            .map(PathBuf::from)
            .expect("ROVAI_CLINE_SMOKE_EXECUTABLE is required");
        let root = std::env::var_os("ROVAI_CLINE_SMOKE_ROOT")
            .map(PathBuf::from)
            .expect("ROVAI_CLINE_SMOKE_ROOT is required");
        let workspace_root = root.join("workspace");
        std::fs::create_dir_all(&workspace_root).unwrap();
        let workspace =
            AgentRunWorkspace::runtime_managed_path(workspace_root.to_string_lossy().to_string());
        let mut frozen = frozen_trae_runtime(&executable);
        frozen.adapter_kind = AdapterKind::ClineCli;
        frozen.reported_version = None;
        frozen.permissions.adapter_kind = AdapterKind::ClineCli;
        frozen.permissions.values = json!({"mode":"act","auto_approve":"true"});
        let builtin_tools = exact_builtin_tools(&root);
        let attachments = exact_attachment_root(&root);
        async fn collect_prompt(
            receiver: &mut mpsc::UnboundedReceiver<AcpIncoming>,
            prompt_id: &str,
            marker: &str,
        ) {
            let mut reply = String::new();
            let mut usage_seen = false;
            let mut completed = false;
            while !completed {
                let incoming = tokio::time::timeout(Duration::from_secs(180), receiver.recv())
                    .await
                    .expect("Cline prompt timed out")
                    .expect("Cline Host exited before prompt completion");
                if let AcpIncoming::Message {
                    native_prompt_id,
                    message,
                    ..
                } = incoming
                {
                    if native_prompt_id != prompt_id {
                        continue;
                    }
                    let update = &message["params"]["update"];
                    if update["sessionUpdate"] == "agent_message_chunk" {
                        if let Some(text) = update["content"]["text"].as_str() {
                            reply.push_str(text);
                        }
                    }
                    if update["sessionUpdate"] == "usage_update"
                        && update["_meta"]["clineObservations"]
                            .as_array()
                            .is_some_and(|records| {
                                records.iter().any(|record| {
                                    record["kind"] == "model_completed"
                                        && record["metrics"]["inputTokens"].as_u64().is_some()
                                })
                            })
                    {
                        usage_seen = true;
                        for record in update["_meta"]["clineObservations"].as_array().unwrap() {
                            if record["kind"] == "model_completed" {
                                eprintln!(
                                    "CLINE_METRICS {}",
                                    serde_json::to_string(&crate::cline::parse_observations(
                                        record
                                    ))
                                    .unwrap()
                                );
                            }
                        }
                    }
                    if message["method"] == "rovai/acp_prompt_completed" {
                        assert_eq!(message["params"]["result"]["stopReason"], "end_turn");
                        completed = true;
                    }
                }
            }
            assert!(
                reply.contains(marker),
                "Cline reply omitted the requested marker"
            );
            assert!(
                usage_seen,
                "Cline observer did not reach the shared ACP Host"
            );
        }
        let (incoming, mut receiver) = mpsc::unbounded_channel();
        let host = AcpHost::spawn(
            &workspace_root,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &frozen,
            incoming,
            Some(builtin_tools.clone()),
            CompactionDetectorPolicy::BestEffort,
            true,
            &BTreeMap::new(),
            &root.join("private"),
            None,
            None,
        )
        .await
        .unwrap();
        let runtime = AcpRuntime::from_test_host(
            AcpRuntimeOwner {
                agent_run_id: "cline-host-smoke".to_string(),
                execution_epoch: 1,
            },
            host.clone(),
            "sha256:compatibility".to_owned(),
            "sha256:mcp".to_string(),
            workspace_root.clone(),
            Some(attachments.clone()),
            "runtime_managed".to_string(),
            AcpSessionPermissions::from_frozen(&frozen).unwrap(),
            frozen.model.dsh_source,
        );
        let session_id = runtime
            .start_or_resume_session(
                None,
                AcpSessionCapabilities::default(),
                "runtime_default",
                "runtime_default",
                &json!({}),
                &BTreeMap::new(),
            )
            .await
            .unwrap();
        for (turn, marker) in ["ROVAI_CLINE_CORE_FIRST", "ROVAI_CLINE_CORE_WARM"]
            .into_iter()
            .enumerate()
        {
            let prompt_id = runtime
                .start_prompt(
                    &format!("delivery-{turn}"),
                    &format!("Reply exactly {marker}. Do not use tools."),
                )
                .await
                .unwrap();
            collect_prompt(&mut receiver, &prompt_id, marker).await;
            if turn == 0 {
                runtime.detach().await;
                assert_eq!(
                    runtime
                        .start_or_resume_session(
                            Some(&session_id),
                            AcpSessionCapabilities {
                                can_resume: false,
                                can_load_history: true,
                            },
                            "runtime_default",
                            "runtime_default",
                            &json!({}),
                            &BTreeMap::new(),
                        )
                        .await
                        .unwrap(),
                    session_id
                );
            }
        }
        runtime.detach().await;
        let session_b = AcpRuntime::from_test_host(
            AcpRuntimeOwner {
                agent_run_id: "cline-second-session-smoke".to_string(),
                execution_epoch: 1,
            },
            host.clone(),
            "sha256:compatibility".to_owned(),
            "sha256:mcp".to_string(),
            workspace_root.clone(),
            Some(attachments.clone()),
            "runtime_managed".to_string(),
            AcpSessionPermissions::from_frozen(&frozen).unwrap(),
            frozen.model.dsh_source,
        );
        let session_b_id = session_b
            .start_or_resume_session(
                None,
                AcpSessionCapabilities::default(),
                "runtime_default",
                "runtime_default",
                &json!({}),
                &BTreeMap::new(),
            )
            .await
            .unwrap();
        assert_ne!(session_b_id, session_id);
        let prompt_b = session_b
            .start_prompt(
                "delivery-b",
                "Reply exactly ROVAI_CLINE_CORE_SESSION_B. Do not use tools.",
            )
            .await
            .unwrap();
        collect_prompt(&mut receiver, &prompt_b, "ROVAI_CLINE_CORE_SESSION_B").await;
        session_b.detach().await;
        assert_eq!(
            runtime
                .start_or_resume_session(
                    Some(&session_id),
                    AcpSessionCapabilities {
                        can_resume: false,
                        can_load_history: true,
                    },
                    "runtime_default",
                    "runtime_default",
                    &json!({}),
                    &BTreeMap::new(),
                )
                .await
                .unwrap(),
            session_id
        );
        let prompt_a = runtime
            .start_prompt(
                "delivery-a-return",
                "Reply exactly ROVAI_CLINE_CORE_A_RETURN. Do not use tools.",
            )
            .await
            .unwrap();
        collect_prompt(&mut receiver, &prompt_a, "ROVAI_CLINE_CORE_A_RETURN").await;
        runtime.detach().await;
        std::fs::write(
            workspace_root.join("sample.txt"),
            "Cline Core before edit.\n",
        )
        .unwrap();
        runtime
            .start_or_resume_session(
                Some(&session_id),
                AcpSessionCapabilities {
                    can_resume: false,
                    can_load_history: true,
                },
                "runtime_default",
                "runtime_default",
                &json!({}),
                &BTreeMap::new(),
            )
            .await
            .unwrap();
        let tool_prompt = runtime
            .start_prompt(
                "delivery-tools",
                "Use read_files to read sample.txt, then use apply_patch to change its only line to 'Cline Core after edit.'. Then use run_commands to execute exactly: sleep 6; printf 'ROVAI_CLINE_CORE_STDOUT\\n'; printf 'ROVAI_CLINE_CORE_STDERR\\n' >&2; exit 7 . The failure is intentional; do not retry. Report briefly.",
            )
            .await
            .unwrap();
        let mut tool_kinds = std::collections::BTreeSet::new();
        let mut command_failed_with_output = false;
        let mut live_usage = Vec::new();
        let mut terminal_usage = Vec::new();
        loop {
            let incoming = tokio::time::timeout(Duration::from_secs(180), receiver.recv())
                .await
                .expect("Cline tool prompt timed out")
                .expect("Cline Host exited during tool prompt");
            let AcpIncoming::Message {
                native_prompt_id,
                message,
                ..
            } = incoming
            else {
                continue;
            };
            if native_prompt_id != tool_prompt {
                continue;
            }
            if message["method"] == "rovai/acp_prompt_completed" {
                assert_eq!(message["params"]["result"]["stopReason"], "end_turn");
                break;
            }
            if message["params"]["update"]["sessionUpdate"] == "usage_update" {
                terminal_usage.extend(crate::monitoring::parse_acp_usage_message(
                    AdapterKind::ClineCli,
                    None,
                    "session/update",
                    &message["params"],
                ));
            }
            if message["params"]["update"]["sessionUpdate"] == "tool_call" {
                let samples = runtime.poll_native_usage().await;
                for item in samples {
                    eprintln!(
                        "CLINE_LIVE_METRICS {}",
                        serde_json::to_string(&item.usage).unwrap()
                    );
                    live_usage.push(item.usage);
                }
                assert!(
                    runtime.poll_native_usage().await.is_empty(),
                    "same native calls sampled twice"
                );
            }
            if let Some(completed) =
                completed_action(AdapterKind::ClineCli, &message["params"]).unwrap()
            {
                tool_kinds.insert(completed.native_kind.clone());
                if completed.native_kind == "execute" {
                    let text = &message["params"]["update"]["content"];
                    command_failed_with_output =
                        matches!(completed.outcome, ActionResultOutcome::Failed)
                            && text.to_string().contains("ROVAI_CLINE_CORE_STDOUT")
                            && text.to_string().contains("ROVAI_CLINE_CORE_STDERR");
                }
            }
        }
        assert!(
            live_usage
                .iter()
                .any(|usage| usage.fields.context_used_tokens.is_some_and(|n| n > 0)),
            "no current context observed before prompt completion"
        );
        for live in &live_usage {
            assert!(
                !terminal_usage
                    .iter()
                    .any(|item| item.identity_suffix == live.identity_suffix),
                "terminal repeated a live observation"
            );
        }
        for usage in &terminal_usage {
            eprintln!(
                "CLINE_TERMINAL_METRICS {}",
                serde_json::to_string(usage).unwrap()
            );
        }
        assert!(
            tool_kinds.contains("read"),
            "Cline read action was not observed"
        );
        assert!(
            tool_kinds.contains("edit"),
            "Cline edit action was not observed"
        );
        assert!(
            command_failed_with_output,
            "Cline failed command output was not projected"
        );
        assert_eq!(
            std::fs::read_to_string(workspace_root.join("sample.txt")).unwrap(),
            "Cline Core after edit.\n"
        );
        runtime.detach().await;
        runtime
            .start_or_resume_session(
                Some(&session_id),
                AcpSessionCapabilities {
                    can_resume: false,
                    can_load_history: true,
                },
                "runtime_default",
                "runtime_default",
                &json!({}),
                &BTreeMap::new(),
            )
            .await
            .unwrap();
        let late_effect = workspace_root.join("cancel-late-effect.txt");
        let cancel_prompt = runtime
            .start_prompt(
                "delivery-cancel",
                &format!(
                    "Use run_commands to execute exactly this command: sleep 8; touch {} . Wait for its result. Do not use other tools.",
                    late_effect.display()
                ),
            )
            .await
            .unwrap();
        let mut cancel_stages = Vec::new();
        loop {
            let incoming = tokio::time::timeout(Duration::from_secs(120), receiver.recv())
                .await
                .expect("Cline cancel tool did not start")
                .expect("Cline Host exited before cancel tool started");
            let AcpIncoming::Message {
                native_prompt_id,
                message,
                ..
            } = incoming
            else {
                continue;
            };
            if native_prompt_id != cancel_prompt {
                continue;
            }
            let update = &message["params"]["update"];
            if let Some(stage) = update["sessionUpdate"].as_str() {
                cancel_stages.push(format!(
                    "{stage}/{} /{}",
                    update["status"].as_str().unwrap_or_default(),
                    update["title"]
                        .as_str()
                        .unwrap_or_default()
                        .starts_with("run_commands")
                ));
            }
            assert_ne!(
                message["method"], "rovai/acp_prompt_completed",
                "Cline completed before the cancel tool started: {cancel_stages:?}"
            );
            if (update["sessionUpdate"] == "tool_call"
                || (update["sessionUpdate"] == "tool_call_update"
                    && update["status"] == "in_progress"))
                && update["title"]
                    .as_str()
                    .is_some_and(|title| title.starts_with("run_commands"))
            {
                break;
            }
        }
        runtime
            .cancel_until(tokio::time::Instant::now() + Duration::from_secs(2))
            .await
            .unwrap();
        loop {
            let incoming = tokio::time::timeout(Duration::from_secs(30), receiver.recv())
                .await
                .expect("Cline cancelled prompt did not settle")
                .expect("Cline Host exited before cancel settlement");
            let AcpIncoming::Message {
                native_prompt_id,
                message,
                ..
            } = incoming
            else {
                continue;
            };
            if native_prompt_id == cancel_prompt
                && message["method"] == "rovai/acp_prompt_completed"
            {
                assert_eq!(message["params"]["result"]["stopReason"], "cancelled");
                break;
            }
        }
        tokio::time::sleep(Duration::from_secs(10)).await;
        assert!(
            !late_effect.exists(),
            "Cline cancel did not stop the delayed command side effect"
        );
        runtime.detach().await;
        host.shutdown().await;

        let (incoming, mut receiver) = mpsc::unbounded_channel();
        let cold_host = AcpHost::spawn(
            &workspace_root,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &frozen,
            incoming,
            Some(builtin_tools),
            CompactionDetectorPolicy::BestEffort,
            true,
            &BTreeMap::new(),
            &root.join("private"),
            None,
            None,
        )
        .await
        .unwrap();
        let cold_runtime = AcpRuntime::from_test_host(
            AcpRuntimeOwner {
                agent_run_id: "cline-cold-host-smoke".to_string(),
                execution_epoch: 1,
            },
            cold_host.clone(),
            "sha256:compatibility".to_owned(),
            "sha256:mcp".to_string(),
            workspace_root,
            Some(attachments),
            "runtime_managed".to_string(),
            AcpSessionPermissions::from_frozen(&frozen).unwrap(),
            frozen.model.dsh_source,
        );
        assert_eq!(
            cold_runtime
                .start_or_resume_session(
                    Some(&session_id),
                    AcpSessionCapabilities {
                        can_resume: false,
                        can_load_history: true,
                    },
                    "runtime_default",
                    "runtime_default",
                    &json!({}),
                    &BTreeMap::new(),
                )
                .await
                .unwrap(),
            session_id
        );
        assert!(receiver.try_recv().is_err(), "history replay reached a Run");
        let prompt_id = cold_runtime
            .start_prompt(
                "delivery-cold",
                "Reply exactly ROVAI_CLINE_CORE_COLD. Do not use tools.",
            )
            .await
            .unwrap();
        collect_prompt(&mut receiver, &prompt_id, "ROVAI_CLINE_CORE_COLD").await;
        cold_host.shutdown().await;
    }

    // Owns supplementary ACP correlation and the native pull boundary. A pure
    // payload test cannot detect an early end_turn terminating the original Run.
    #[tokio::test]
    async fn active_input_receipts_preserve_the_original_prompt_and_fence_late_sources() {
        for (kind, legacy) in [
            (AdapterKind::CodebuddyCli, false),
            (AdapterKind::CodebuddyCli, true),
            (AdapterKind::GrokBuild, false),
            (AdapterKind::QwenCode, false),
            (AdapterKind::KiroCli, false),
            (AdapterKind::TraeCnCli, false),
            (AdapterKind::MinimaxCodeCli, false),
            (AdapterKind::HermesCli, false),
            (AdapterKind::KiloCli, false),
            (AdapterKind::OpencodeCli, false),
        ] {
            for (late, unsupported, bad_owner) in [
                (false, false, false),
                (true, false, false),
                (false, true, false),
                (true, true, false),
                (false, false, true),
            ] {
                if late
                    && unsupported
                    && (!matches!(
                        kind,
                        AdapterKind::CodebuddyCli
                            | AdapterKind::HermesCli
                            | AdapterKind::KiloCli
                            | AdapterKind::OpencodeCli
                    ) || legacy)
                {
                    continue;
                }
                if bad_owner
                    && (!matches!(
                        kind,
                        AdapterKind::CodebuddyCli | AdapterKind::KiroCli | AdapterKind::OpencodeCli
                    ) || legacy)
                {
                    continue;
                }
                if unsupported
                    && (!matches!(
                        kind,
                        AdapterKind::KiroCli
                            | AdapterKind::TraeCnCli
                            | AdapterKind::CodebuddyCli
                            | AdapterKind::MinimaxCodeCli
                            | AdapterKind::HermesCli
                            | AdapterKind::KiloCli
                            | AdapterKind::OpencodeCli
                    ) || legacy)
                {
                    continue;
                }
                let root =
                    std::env::temp_dir().join(format!("rovai-acp-steer-{}", uuid::Uuid::new_v4()));
                std::fs::create_dir_all(&root).unwrap();
                let executable = root.join("fake-agent");
                let requests = root.join("supplements.jsonl");
                let response = if kind == AdapterKind::CodebuddyCli && !legacy {
                    if bad_owner {
                        r#"{"steered":true,"ownerRequestId":"other-request"}"#
                    } else {
                        r#"{"steered":true,"ownerRequestId":"original-request"}"#
                    }
                } else if kind == AdapterKind::MinimaxCodeCli {
                    r#"{"mode":"steered","turnId":"turn-1"}"#
                } else if kind == AdapterKind::GrokBuild {
                    r#"{"result":{"status":"queued"}}"#
                } else if kind == AdapterKind::OpencodeCli && bad_owner {
                    r#"{"outcome":"promptRequired","reason":"unexpected"}"#
                } else if matches!(kind, AdapterKind::TraeCnCli | AdapterKind::OpencodeCli) {
                    r#"{"outcome":"injected"}"#
                } else {
                    r#"{"stopReason":"end_turn"}"#
                };
                let terminal = r#"printf '%s\n' '{"jsonrpc":"2.0","id":2,"result":{"stopReason":"end_turn"}}'"#;
                let original_request = if kind == AdapterKind::GrokBuild { 3 } else { 2 };
                let supplement_request = original_request + 1 + i32::from(legacy);
                let negotiation = if legacy {
                    format!(
                        "printf '%s\\n' '{{\"id\":{},\"error\":{{\"code\":-32601,\"message\":\"Method not found\"}}}}'\nIFS= read -r supplemental || exit 1\nprintf '%s\\n' \"$supplemental\" >> '{}'",
                        original_request + 1,
                        requests.display()
                    )
                } else {
                    String::new()
                };
                let terminal = terminal.replace("\"id\":2", &format!("\"id\":{original_request}"));
                let authentication = if kind == AdapterKind::GrokBuild {
                    r#"IFS= read -r auth || exit 1
printf '%s\n' '{"jsonrpc":"2.0","id":2,"result":{}}'"#
                } else {
                    ""
                };
                let supplement = if unsupported && kind == AdapterKind::CodebuddyCli {
                    let rejection = format!(
                        "printf '%s\\n' '{{\"id\":{supplement_request},\"result\":{{\"steered\":false,\"reason\":\"idle\"}}}}'"
                    );
                    if late {
                        format!("{terminal}\n{rejection}")
                    } else {
                        format!("{rejection}\nIFS= read -r finish || exit 1\n{terminal}")
                    }
                } else if unsupported && kind == AdapterKind::OpencodeCli {
                    let rejection = format!(
                        "printf '%s\\n' '{{\"id\":{supplement_request},\"result\":{{\"outcome\":\"promptRequired\",\"reason\":\"noRunningTurn\"}}}}'"
                    );
                    if late {
                        format!("{terminal}\n{rejection}")
                    } else {
                        format!("{rejection}\nIFS= read -r finish || exit 1\n{terminal}")
                    }
                } else if unsupported {
                    let rejection = format!(
                        "printf '%s\\n' '{{\"id\":{supplement_request},\"error\":{{\"code\":-32601,\"message\":\"Method not found\"}}}}'\nIFS= read -r finish || exit 1\n{terminal}"
                    );
                    if late {
                        format!("{terminal}\n{rejection}")
                    } else {
                        rejection
                    }
                } else if kind == AdapterKind::KiroCli {
                    let queued = r#"printf '%s\n' '{"method":"_kiro.dev/session/update","params":{"sessionId":"session-steer","update":{"sessionUpdate":"AgentExecutionUserMessageQueued","messageId":"native-steer","content":"PRIOR\n\nSTEER"}}}'"#;
                    let queued_result = !bad_owner;
                    let ack = format!(
                        "printf '%s\\n' '{{\"id\":{supplement_request},\"result\":{{\"queued\":{queued_result}}}}}'"
                    );
                    if late {
                        format!("{queued}\n{terminal}\n{ack}")
                    } else {
                        format!("{queued}\n{ack}\nIFS= read -r finish || exit 1\n{terminal}")
                    }
                } else if kind == AdapterKind::QwenCode {
                    if late {
                        terminal.to_string()
                    } else {
                        format!(
                            r#"
printf '%s\n' '{{"jsonrpc":"2.0","id":100,"method":"craft/drainMidTurnQueue","params":{{"sessionId":"session-steer"}}}}'
IFS= read -r drained || exit 1
case "$drained" in *STEER*) : ;; *) exit 3 ;; esac
IFS= read -r finish || exit 1
{terminal}
"#
                        )
                    }
                } else if late {
                    let continuation = if matches!(
                        kind,
                        AdapterKind::HermesCli | AdapterKind::KiloCli
                    ) {
                        r#"printf '%s\n' '{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"session-steer","update":{"sessionUpdate":"agent_message_chunk","content":{"type":"text","text":"continuation"}}}}'"#
                    } else {
                        ""
                    };
                    format!(
                        "{terminal}\n{continuation}\nprintf '%s\\n' '{{\"jsonrpc\":\"2.0\",\"id\":{supplement_request},\"result\":{response}}}'"
                    )
                } else {
                    format!(
                        "printf '%s\\n' '{{\"jsonrpc\":\"2.0\",\"id\":{supplement_request},\"result\":{response}}}'\nIFS= read -r finish || exit 1\n{terminal}"
                    )
                };
                let agent_version = if kind == AdapterKind::OpencodeCli {
                    "2.2.7"
                } else {
                    "0.22.4"
                };
                make_executable(
                    &executable,
                    &format!(
                        r#"#!/bin/sh
IFS= read -r initialize || exit 1
printf '%s\n' '{{"jsonrpc":"2.0","id":1,"result":{{"protocolVersion":1,"agentInfo":{{"version":"{agent_version}"}},"agentCapabilities":{{}},"_meta":{{"steering":{{"supported":true}}}},"authMethods":[{{"id":"cached_token","name":"Cached token"}}]}}}}'
{authentication}
IFS= read -r original || exit 1
IFS= read -r supplemental || exit 1
printf '%s\n' "$supplemental" >> '{requests}'
{negotiation}
{supplement}
while IFS= read -r ignored; do :; done
"#,
                        requests = requests.display()
                    ),
                );
                let mut frozen = frozen_trae_runtime(&executable);
                frozen.adapter_kind = kind;
                if kind == AdapterKind::HermesCli {
                    frozen.reported_version = Some("0.22.4".into());
                }
                if kind == AdapterKind::KiloCli {
                    frozen.reported_version = Some("7.8.27".into());
                }
                if kind == AdapterKind::OpencodeCli {
                    frozen.reported_version = Some("2.2.7".into());
                }
                frozen.permissions = serde_json::from_value(json!({"adapterKind":kind.as_str(),"schemaVersion":1,
                    "values": if kind == AdapterKind::QwenCode { json!({"approval_mode":"yolo"}) } else if kind == AdapterKind::KiroCli { json!({"trust_all_tools":"on"}) } else if kind == AdapterKind::HermesCli { json!({"permission_mode":"dont_ask"}) } else if matches!(kind, AdapterKind::OpencodeCli | AdapterKind::KiloCli) { json!({"permission":"allow"}) } else { json!({"permission_mode":"bypassPermissions"}) }})).unwrap();
                let workspace =
                    AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().into());
                let (incoming, mut receiver) = mpsc::unbounded_channel();
                let host = AcpHost::spawn(
                    &root,
                    &workspace,
                    PermissionSemantics::RuntimeManagedV2,
                    &frozen,
                    incoming,
                    Some(exact_builtin_tools(&root)),
                    CompactionDetectorPolicy::Disabled,
                    true,
                    &BTreeMap::new(),
                    &root.join("private"),
                    None,
                    (kind == AdapterKind::MinimaxCodeCli).then_some("TEST_BOOTSTRAP"),
                )
                .await
                .unwrap();
                let owner = AcpRuntimeOwner {
                    agent_run_id: "run-steer".into(),
                    execution_epoch: 7,
                };
                host.bind_session("session-steer", &owner, AcpSessionPhase::Ready)
                    .await
                    .unwrap();
                let runtime = AcpRuntime::from_test_host(
                    owner,
                    host.clone(),
                    "compat".to_owned(),
                    "mcp".into(),
                    root.clone(),
                    Some(exact_attachment_root(&root)),
                    "runtime_managed".into(),
                    AcpSessionPermissions::default(),
                    None,
                );
                *runtime.session_id.write().await = Some("session-steer".into());
                let prompt = runtime.start_prompt("initial", "ORIGINAL").await.unwrap();
                if kind == AdapterKind::OpencodeCli {
                    for capability in [Value::Null, json!(false), json!("true")] {
                        host.initialize_result.write().await.as_mut().unwrap()["_meta"]["steering"]
                            ["supported"] = capability;
                        assert!(
                            runtime
                                .steer(&prompt, "no-capability", "NEVER")
                                .await
                                .unwrap_err()
                                .is::<rovai_core::steer::ActiveInputNotAccepted>()
                        );
                        assert!(
                            !requests.exists(),
                            "unadvertised extensions must not cross stdin"
                        );
                    }
                    host.initialize_result.write().await.as_mut().unwrap()["_meta"]["steering"]["supported"] =
                        json!(true);
                }
                for update in [
                    json!({"sessionUpdate":"available_commands_update","availableCommands":[]}),
                    json!({"sessionUpdate":"user_message_chunk","content":{"type":"text","text":"ORIGINAL"}}),
                ] {
                    host.route_session_message("session-steer", &json!({
                        "method":"session/update","params":{"sessionId":"session-steer","update":update}
                    })).await;
                    assert!(
                        receiver.try_recv().is_err(),
                        "metadata/user echo is not input acceptance"
                    );
                }
                for update in ["tool_call", "agent_thought_chunk"] {
                    host.route_session_message("session-steer", &json!({
                        "method":"session/update","params":{"sessionId":"session-steer", "update":{"sessionUpdate":update,"_meta":{"codebuddy.ai/conversationRequestId":"original-request"}}}
                    })).await;
                }
                assert!(
                    matches!(receiver.try_recv(), Ok(AcpIncoming::InputAccepted { native_prompt_id, .. }) if native_prompt_id == prompt),
                    "{kind:?} late={late} unsupported={unsupported} must retain original acceptance"
                );
                assert!(
                    receiver.try_recv().is_err(),
                    "only one initial receipt per Prompt"
                );
                assert!(
                    runtime
                        .steer("other-turn", "wrong", "NEVER")
                        .await
                        .unwrap_err()
                        .is::<rovai_core::steer::ActiveInputNotAccepted>()
                );
                let future = tokio::spawn({
                    let runtime = runtime.clone();
                    let prompt = prompt.clone();
                    async move {
                        runtime
                            .steer(
                                &prompt,
                                "source-input",
                                if kind == AdapterKind::KiroCli {
                                    "\nSTEER\n"
                                } else {
                                    "STEER"
                                },
                            )
                            .await
                    }
                });
                if kind == AdapterKind::QwenCode {
                    timeout(Duration::from_secs(2), async {
                        while host.qwen_steering.lock().await.is_empty() {
                            tokio::task::yield_now().await;
                        }
                    })
                    .await
                    .unwrap();
                    host.drain_qwen_steering(
                        &json!({"id":null,"params":{"sessionId":"session-steer"}}),
                    )
                    .await;
                    assert_eq!(
                        host.qwen_steering.lock().await.len(),
                        1,
                        "invalid callback IDs cannot consume input"
                    );
                    host.notify("fixture/boundary", json!({})).await.unwrap();
                }
                let result = timeout(Duration::from_secs(5), future)
                    .await
                    .unwrap()
                    .unwrap();
                if kind == AdapterKind::CodebuddyCli {
                    let requests: Vec<Value> = std::fs::read_to_string(&requests)
                        .unwrap()
                        .lines()
                        .map(|line| serde_json::from_str(line).unwrap())
                        .collect();
                    assert_eq!(requests.len(), if legacy { 2 } else { 1 });
                    assert_eq!(requests[0]["method"], "session/steer");
                    assert_eq!(
                        requests[0]["params"]["expectedRequestId"],
                        "original-request"
                    );
                    assert_eq!(requests[0]["params"]["clientUserMessageId"], "source-input");
                    if legacy {
                        assert_eq!(requests[1]["method"], "session/prompt");
                    }
                }
                if kind == AdapterKind::OpencodeCli {
                    let request: Value =
                        serde_json::from_str(std::fs::read_to_string(&requests).unwrap().trim())
                            .unwrap();
                    assert_eq!(request["method"], "_session/steering");
                    assert_eq!(
                        request["params"],
                        json!({"sessionId":"session-steer","prompt":[{"type":"text","text":"STEER"}]})
                    );
                    assert_eq!(request["id"], supplement_request);
                }
                if unsupported {
                    assert!(
                        result
                            .unwrap_err()
                            .is::<rovai_core::steer::ActiveInputNotAccepted>()
                    );
                    host.notify("fixture/finish", json!({})).await.unwrap();
                } else if bad_owner {
                    assert!(
                        !result
                            .unwrap_err()
                            .is::<rovai_core::steer::ActiveInputNotAccepted>()
                    );
                    host.notify("fixture/finish", json!({})).await.unwrap();
                } else if late && matches!(kind, AdapterKind::HermesCli | AdapterKind::KiloCli) {
                    result.unwrap();
                    assert!(!host.protocol_violated.load(Ordering::Acquire));
                    let request: Value =
                        serde_json::from_str(std::fs::read_to_string(&requests).unwrap().trim())
                            .unwrap();
                    assert_eq!(request["method"], "session/prompt");
                    assert_eq!(
                        request["params"]["prompt"][0]["text"],
                        if kind == AdapterKind::HermesCli {
                            "/steer STEER"
                        } else {
                            "STEER"
                        }
                    );
                } else if late {
                    let error = result.unwrap_err();
                    assert_eq!(
                        error.is::<rovai_core::steer::ActiveInputNotAccepted>(),
                        kind == AdapterKind::QwenCode,
                        "only an undrained source is proved not sent"
                    );
                } else {
                    result.unwrap();
                    assert!(matches!(
                        &host.routes.read().await["session-steer"].phase,
                        AcpSessionPhase::PromptActive(_)
                    ));
                    while let Ok(event) = receiver.try_recv() {
                        assert!(
                            !matches!(event, AcpIncoming::Message { message, .. } if message["method"] == "rovai/acp_prompt_completed")
                        );
                    }
                    host.notify("fixture/finish", json!({})).await.unwrap();
                }
                receive_through_prompt_completion(&mut receiver).await;
                assert!(
                    runtime
                        .steer(&prompt, "late", "NEVER")
                        .await
                        .unwrap_err()
                        .is::<rovai_core::steer::ActiveInputNotAccepted>()
                );
                assert_eq!(
                    host.retire_after_steer.load(Ordering::Acquire),
                    !matches!(kind, AdapterKind::QwenCode | AdapterKind::KiloCli)
                );
                if !matches!(kind, AdapterKind::QwenCode | AdapterKind::KiloCli) {
                    assert!(
                        !runtime.preserve_zcode_host_after_cancel(),
                        "a retired Host cannot wait for the reusable-Host cancellation fence"
                    );
                }
                if matches!(kind, AdapterKind::KiroCli | AdapterKind::OpencodeCli)
                    && !late
                    && !unsupported
                    && !bad_owner
                {
                    // Consume both reader events before polling the receipt. A
                    // scheduler delay must not turn ACK -> terminal into the
                    // same outcome as terminal -> ACK.
                    for ack_first in [true, false] {
                        let _ingress = host.ingress_fence.lock().await;
                        host.bind_session("session-steer", &runtime.owner, AcpSessionPhase::Ready)
                            .await
                            .unwrap();
                        let prepared = host
                            .prepare_prompt("session-steer", &runtime.owner, "reader-order")
                            .await
                            .unwrap();
                        let terminal = host
                            .pending
                            .lock()
                            .await
                            .remove(&prepared.request_id)
                            .unwrap();
                        let (sender, receipt) = oneshot::channel();
                        let pending = PendingRpc::Response {
                            method: "_session/steer".into(),
                            sender,
                            steer_target: Some(PendingSteerTarget {
                                owner: runtime.owner.clone(),
                                session_id: "session-steer".into(),
                                prompt_id: prepared.prompt_id,
                                opencode_deadline: None,
                            }),
                        };
                        let ack = if kind == AdapterKind::OpencodeCli {
                            json!({"id":999,"result":{"outcome":"injected"}})
                        } else {
                            json!({"id":999,"result":{"queued":true}})
                        };
                        let end =
                            json!({"id":prepared.request_id,"result":{"stopReason":"end_turn"}});
                        if ack_first {
                            host.complete_pending(999, pending, ack).await;
                            host.complete_pending(prepared.request_id, terminal, end)
                                .await;
                        } else {
                            host.complete_pending(prepared.request_id, terminal, end)
                                .await;
                            host.complete_pending(999, pending, ack).await;
                        }
                        assert!(matches!(
                            host.routes.read().await["session-steer"].phase,
                            AcpSessionPhase::PromptCompleted(_)
                        ));
                        let result = receipt.await.unwrap();
                        if ack_first {
                            let result = result.unwrap();
                            assert_eq!(
                                if kind == AdapterKind::OpencodeCli {
                                    result["outcome"] == "injected"
                                } else {
                                    result["queued"] == true
                                },
                                true
                            );
                        } else {
                            assert!(
                                !result
                                    .unwrap_err()
                                    .is::<rovai_core::steer::ActiveInputNotAccepted>(),
                                "a late response cannot prove that the input was never submitted"
                            );
                        }
                    }
                }
                if kind == AdapterKind::OpencodeCli && !late && !unsupported && !bad_owner {
                    // Completed Prompt admission is closed while already-sent
                    // RPCs retain only their original bounded receipt window.
                    for finish in ["receipt", "deadline", "stop"] {
                        let prompt_id = match &host.routes.read().await["session-steer"].phase {
                            AcpSessionPhase::PromptCompleted(prompt) => prompt.prompt_id.clone(),
                            _ => panic!("original Prompt must already be complete"),
                        };
                        let (sender, receipt) = oneshot::channel();
                        host.pending.lock().await.insert(
                            999,
                            PendingRpc::Response {
                                method: "_session/steering".into(),
                                sender,
                                steer_target: Some(PendingSteerTarget {
                                    owner: runtime.owner.clone(),
                                    session_id: "session-steer".into(),
                                    prompt_id,
                                    opencode_deadline: Some(
                                        tokio::time::Instant::now()
                                            + if finish == "deadline" {
                                                Duration::from_millis(20)
                                            } else {
                                                Duration::from_secs(45)
                                            },
                                    ),
                                }),
                            },
                        );
                        let waiter = tokio::spawn({
                            let runtime = runtime.clone();
                            async move { runtime.finish_opencode_steering().await }
                        });
                        tokio::task::yield_now().await;
                        assert!(
                            !waiter.is_finished(),
                            "natural release cannot discard an in-flight request"
                        );
                        if finish == "receipt" {
                            let pending = host.pending.lock().await.remove(&999).unwrap();
                            host.complete_pending(999, pending,
                                json!({"id":999,"result":{"outcome":"promptRequired","reason":"noRunningTurn"}})).await;
                            host.opencode_steering_changed.notify_waiters();
                            assert!(opencode_steer_rejected(&receipt.await.unwrap().unwrap()));
                        } else if finish == "stop" {
                            let cancelling = tokio::spawn({
                                let runtime = runtime.clone();
                                async move {
                                    runtime
                                        .cancel_until(
                                            tokio::time::Instant::now() + Duration::from_secs(2),
                                        )
                                        .await
                                }
                            });
                            timeout(Duration::from_secs(1), async {
                                while !host.routes.read().await["session-steer"]
                                    .client_terminal_create_cancelled
                                {
                                    tokio::task::yield_now().await;
                                }
                            })
                            .await
                            .unwrap();
                            assert!(
                                !cancelling.is_finished(),
                                "cancellation still owns the pending native request"
                            );
                            let pending = host.pending.lock().await.remove(&999).unwrap();
                            host.complete_pending(999, pending,
                                json!({"id":999,"result":{"outcome":"promptRequired","reason":"noRunningTurn"}})).await;
                            timeout(Duration::from_secs(1), cancelling)
                                .await
                                .unwrap()
                                .unwrap()
                                .unwrap();
                        }
                        timeout(Duration::from_secs(1), waiter)
                            .await
                            .unwrap()
                            .unwrap();
                        host.pending.lock().await.remove(&999);
                    }
                }
                if matches!(kind, AdapterKind::HermesCli | AdapterKind::KiloCli)
                    && !late
                    && !unsupported
                {
                    // Reuse this transport owner for the aggregate terminal:
                    // two already-submitted inputs must both settle, in either
                    // ordering relative to the original terminal.
                    for (original_first, reply, accepted, rejected, earlier_cancelled) in [
                        (
                            true,
                            json!({"result":{"stopReason":"end_turn"}}),
                            true,
                            false,
                            false,
                        ),
                        (
                            false,
                            json!({"result":{"stopReason":"end_turn"}}),
                            true,
                            false,
                            false,
                        ),
                        (
                            true,
                            json!({"error":{"code":-32603,"message":"native failure","data":{"details":"admitted_turn_failed"}}}),
                            true,
                            false,
                            false,
                        ),
                        (
                            true,
                            json!({"error":{"code":-32603,"message":"connection lost"}}),
                            false,
                            false,
                            false,
                        ),
                        (
                            true,
                            json!({"error":{"code":-32602,"message":"invalid input"}}),
                            false,
                            true,
                            false,
                        ),
                        (
                            true,
                            json!({"result":{"stopReason":"cancelled"}}),
                            false,
                            false,
                            false,
                        ),
                        (
                            true,
                            json!({"error":{"code":-32603,"message":"failure after cancellation"}}),
                            false,
                            false,
                            true,
                        ),
                    ] {
                        if earlier_cancelled && kind != AdapterKind::KiloCli {
                            continue;
                        }
                        let accepted = accepted
                            && (kind == AdapterKind::HermesCli || reply.get("error").is_none());
                        host.bind_session("session-steer", &runtime.owner, AcpSessionPhase::Ready)
                            .await
                            .unwrap();
                        let prepared = host
                            .prepare_prompt("session-steer", &runtime.owner, "aggregate")
                            .await
                            .unwrap();
                        let mut waiters = Vec::new();
                        for input in ["first", "second"] {
                            let runtime = runtime.clone();
                            let prompt_id = prepared.prompt_id.clone();
                            waiters.push(tokio::spawn(async move {
                                runtime.steer(&prompt_id, input, input).await
                            }));
                            timeout(Duration::from_secs(2), async {
                                loop {
                                    let routes = host.routes.read().await;
                                    if let AcpSessionPhase::PromptActive(p) =
                                        &routes["session-steer"].phase
                                        && p.prompt_progress.pending_steers == waiters.len()
                                    {
                                        break;
                                    }
                                    drop(routes);
                                    tokio::task::yield_now().await;
                                }
                            })
                            .await
                            .unwrap();
                        }
                        let _ingress = host.ingress_fence.lock().await;
                        let mut cancellation = (kind == AdapterKind::KiloCli
                            && reply["result"]["stopReason"] == "cancelled")
                            .then(|| {
                                let runtime = runtime.clone();
                                tokio::spawn(async move {
                                    runtime
                                        .cancel_until(
                                            tokio::time::Instant::now() + Duration::from_secs(2),
                                        )
                                        .await
                                })
                            });
                        if let Some(cancellation) = cancellation.as_mut() {
                            timeout(Duration::from_secs(1), async {
                                while !host.routes.read().await["session-steer"]
                                    .client_terminal_create_cancelled
                                {
                                    tokio::task::yield_now().await;
                                }
                            })
                            .await
                            .unwrap();
                            assert!(
                                timeout(Duration::from_millis(50), cancellation)
                                    .await
                                    .is_err(),
                                "Kilo cancellation must let submitted native prompts settle"
                            );
                        }
                        let original = host
                            .pending
                            .lock()
                            .await
                            .remove(&prepared.request_id)
                            .unwrap();
                        let end = json!({"id":prepared.request_id,"result":{"stopReason":
                            if earlier_cancelled { "cancelled" } else { "end_turn" }}});
                        let mut original = Some(original);
                        if original_first {
                            host.complete_pending(
                                prepared.request_id,
                                original.take().unwrap(),
                                end.clone(),
                            )
                            .await;
                        }
                        for index in 0..2 {
                            assert!(matches!(
                                host.routes.read().await["session-steer"].phase,
                                AcpSessionPhase::PromptActive(_)
                            ));
                            let forwarded = host.route_session_message("session-steer", &json!({"method":"session/update","params":{"sessionId":"session-steer","update":{"sessionUpdate":"tool_call","toolCallId":"continuation"}}})).await;
                            assert!(matches!(forwarded, AcpSessionMessageRoute::Forward { .. }));
                            let id = prepared.request_id + index + 1;
                            let pending = host.pending.lock().await.remove(&id).unwrap();
                            let message = if index == 0 {
                                json!({"result":{"stopReason":
                                    if earlier_cancelled { "cancelled" } else { "end_turn" }}})
                            } else {
                                reply.clone()
                            };
                            host.complete_pending(id, pending, message).await;
                        }
                        if let Some(original) = original {
                            assert!(matches!(
                                host.routes.read().await["session-steer"].phase,
                                AcpSessionPhase::PromptActive(_)
                            ));
                            host.complete_pending(prepared.request_id, original, end)
                                .await;
                        }
                        assert!(matches!(
                            host.routes.read().await["session-steer"].phase,
                            AcpSessionPhase::PromptCompleted(_)
                        ));
                        if let Some(cancellation) = cancellation {
                            timeout(Duration::from_secs(1), cancellation)
                                .await
                                .unwrap()
                                .unwrap()
                                .unwrap();
                        }
                        let result = waiters.pop().unwrap().await.unwrap();
                        assert_eq!(result.is_ok(), accepted);
                        if let Err(error) = result {
                            assert_eq!(
                                error.is::<rovai_core::steer::ActiveInputNotAccepted>(),
                                rejected
                            );
                        }
                        let first = waiters.pop().unwrap().await.unwrap();
                        if kind == AdapterKind::KiloCli
                            && (reply["result"]["stopReason"] == "cancelled" || earlier_cancelled)
                        {
                            assert!(
                                !first
                                    .unwrap_err()
                                    .is::<rovai_core::steer::ActiveInputNotAccepted>(),
                                "cancellation cannot prove that a submitted input was never accepted"
                            );
                        } else {
                            first.unwrap();
                        }
                        let final_message = loop {
                            if let AcpIncoming::Message { message, .. } =
                                receiver.recv().await.unwrap()
                                && message["method"] == "rovai/acp_prompt_completed"
                            {
                                break message;
                            }
                        };
                        if kind == AdapterKind::KiloCli {
                            assert_eq!(
                                host.retire_after_steer.load(Ordering::Acquire),
                                !rejected
                                    && !matches!(
                                        reply["result"]["stopReason"].as_str(),
                                        Some("end_turn" | "cancelled")
                                    ),
                                "all native requests must settle normally or cancel before warm Kilo reuse"
                            );
                        }
                        if rejected || reply["result"]["stopReason"] == "end_turn" {
                            assert_eq!(final_message["params"]["result"]["stopReason"], "end_turn");
                        } else if reply.get("error").is_some() {
                            assert!(final_message["params"]["error"].is_string());
                        } else {
                            assert_eq!(
                                final_message["params"]["result"]["stopReason"],
                                "cancelled"
                            );
                        }
                    }
                }
                host.shutdown().await;
                std::fs::remove_dir_all(root).unwrap();
            }
        }
    }

    #[tokio::test]
    async fn prompt_error_after_activity_keeps_input_accepted_while_early_rejection_does_not() {
        let copilot_error = json!({"jsonrpc":"2.0","method":"github.com/copilot/sessionEvent",
            "params":{"sessionId":"session-error","type":"session.error","data":{"message":"busy"}}});
        let emit_copilot_error = format!("printf '%s\\n' '{copilot_error}'");
        for (case_name, prompt_activity, error_code, expected_accepted, string_data) in [
            (
                "activity-before-error",
                r#"printf '%s\n' '{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"session-error","update":{"sessionUpdate":"agent_message_chunk","content":{"type":"text","text":"working"}}}}'"#,
                -32603,
                true,
                false,
            ),
            ("error-before-activity", ":", -32602, false, false),
            (
                "copilot-error-notice",
                emit_copilot_error.as_str(),
                -32602,
                false,
                false,
            ),
            (
                "activity-before-string-error",
                r#"printf '%s\n' '{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"session-error","update":{"sessionUpdate":"agent_message_chunk","content":{"type":"text","text":"working"}}}}'"#,
                -32603,
                true,
                true,
            ),
            ("string-error-before-activity", ":", -32603, false, true),
        ] {
            let provider_detail = if string_data {
                "Model usage has reached personal quota limit. Please check usage or contact administrator."
            } else {
                "failed to call agent: Model usage has reached personal quota limit. Please check usage or contact administrator."
            };
            let error_data = if string_data {
                json!(provider_detail)
            } else {
                json!({ "error": provider_detail })
            };
            let root = std::env::temp_dir().join(format!(
                "rovai-acp-prompt-error-{case_name}-{}",
                uuid::Uuid::new_v4()
            ));
            std::fs::create_dir_all(&root).unwrap();
            let executable = root.join("traecli");
            make_executable(
                &executable,
                &format!(
                    r#"#!/bin/sh
IFS= read -r initialize || exit 1
printf '%s\n' '{{"jsonrpc":"2.0","id":1,"result":{{"protocolVersion":1,"agentCapabilities":{{}}}}}}'
IFS= read -r session || exit 1
printf '%s\n' '{{"jsonrpc":"2.0","id":2,"result":{{"modes":{{"currentModeId":"default","availableModes":[{{"id":"default","name":"Default"}}]}},"sessionId":"session-error","models":{{"currentModelId":"trae-default","availableModels":[{{"modelId":"trae-default","name":"TRAE Default"}}]}}}}}}'
IFS= read -r prompt || exit 1
{prompt_activity}
printf '%s\n' '{{"jsonrpc":"2.0","id":3,"error":{{"code":{error_code},"message":"Internal error","data":{error_data}}}}}'
while IFS= read -r ignored; do :; done
"#,
                ),
            );

            let copilot = case_name == "copilot-error-notice";
            let frozen = if copilot {
                frozen_copilot_runtime(&executable)
            } else {
                frozen_trae_runtime(&executable)
            };
            let workspace =
                AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().to_string());
            let (incoming, mut receiver) = mpsc::unbounded_channel();
            let host = AcpHost::spawn(
                &root,
                &workspace,
                PermissionSemantics::RuntimeManagedV2,
                &frozen,
                incoming,
                Some(exact_builtin_tools(&root)),
                CompactionDetectorPolicy::Disabled,
                true,
                &BTreeMap::new(),
                &root.join("private"),
                None,
                None,
            )
            .await
            .unwrap();
            let runtime = AcpRuntime::from_test_host(
                AcpRuntimeOwner {
                    agent_run_id: format!("run-{case_name}"),
                    execution_epoch: 1,
                },
                host.clone(),
                "sha256:compatibility".to_owned(),
                "sha256:mcp".to_string(),
                root.clone(),
                Some(exact_attachment_root(&root)),
                "runtime_managed".to_string(),
                AcpSessionPermissions::default(),
                None,
            );
            runtime
                .start_or_resume_session(
                    None,
                    AcpSessionCapabilities::default(),
                    "runtime_default",
                    TRAE_RUNTIME_DEFAULT_MODEL_ID,
                    &json!({}),
                    &BTreeMap::new(),
                )
                .await
                .unwrap();
            if copilot {
                assert!(matches!(
                    host.route_session_message("session-error", &copilot_error)
                        .await,
                    AcpSessionMessageRoute::SessionMetadata
                ));
            }
            let prompt_id = runtime
                .start_prompt(&format!("delivery-{case_name}"), "continue")
                .await
                .unwrap();
            let expected_error =
                format!("ACP error {error_code}: Internal error: {provider_detail}");

            if copilot {
                assert!(
                    matches!(receiver.recv().await, Some(AcpIncoming::Message { message, .. })
                    if message == copilot_error)
                );
            }
            if expected_accepted {
                assert!(matches!(
                    receiver.recv().await,
                    Some(AcpIncoming::InputAccepted { native_prompt_id, .. })
                        if native_prompt_id == prompt_id
                ));
                assert!(matches!(
                    receiver.recv().await,
                    Some(AcpIncoming::Message { ref message, .. })
                        if message.pointer("/params/update/content/text").and_then(Value::as_str)
                            == Some("working")
                ));
            } else {
                assert!(matches!(
                    receiver.recv().await,
                    Some(AcpIncoming::InputNotAccepted {
                        native_prompt_id,
                        native_error_code: Some(native_error_code),
                        error,
                        ..
                    }) if native_prompt_id == prompt_id
                        && native_error_code == error_code
                        && error == expected_error
                ));
            }
            assert!(matches!(
                receiver.recv().await,
                Some(AcpIncoming::Message { message, .. })
                    if message.get("method").and_then(Value::as_str)
                        == Some("rovai/acp_prompt_completed")
                        && message.pointer("/params/nativeErrorCode").and_then(Value::as_i64)
                            == Some(error_code)
                        && message.pointer("/params/inputDisposition").and_then(Value::as_str)
                            == Some(if expected_accepted { "accepted" } else { "not_accepted" })
                        && message.pointer("/params/error").and_then(Value::as_str)
                            == Some(expected_error.as_str())
            ));

            if copilot {
                assert!(matches!(
                    host.route_session_message("session-error", &copilot_error)
                        .await,
                    AcpSessionMessageRoute::SessionMetadata
                ));
                assert!(!host.protocol_violated.load(Ordering::Acquire));
            }
            host.shutdown().await;
            std::fs::remove_dir_all(root).unwrap();
        }
    }

    #[tokio::test]
    async fn trae_execution_uses_one_session_host_and_a_bounded_numeric_catalog() {
        let root =
            std::env::temp_dir().join(format!("rovai-trae-agent-process-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let executable = root.join("traecli");
        let invocation_log = root.join("invocations");
        make_executable(
            &executable,
            &format!(
                r#"#!/bin/sh
printf '%s\n' "$*" >> '{}'
if [ "$*" = "--config disable_auto_upgrade=true models --json" ]; then
  printf '%s\n' '[{{"name":"trae-default","context_window":168000}}]'
  exit 0
fi
IFS= read -r initialize || exit 1
printf '%s\n' '{{"jsonrpc":"2.0","id":1,"result":{{"protocolVersion":1,"agentCapabilities":{{"loadSession":true}}}}}}'
IFS= read -r session || exit 1
printf '%s\n' '{{"jsonrpc":"2.0","id":2,"result":{{"sessionId":"session-real","models":{{"currentModelId":"trae-default","availableModels":[{{"modelId":"trae-default","name":"TRAE Default"}}]}},"configOptions":[{{"id":"model","currentValue":"trae-default","options":[{{"value":"trae-default","name":"TRAE Default"}}]}}],"modes":{{"currentModeId":"default","availableModes":[{{"id":"default","name":"Default"}}]}}}}}}'
while IFS= read -r ignored; do :; done
"#,
                invocation_log.display()
            ),
        );

        let frozen = frozen_trae_runtime(&executable);
        let workspace = AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().to_string());
        let (incoming, _receiver) = mpsc::unbounded_channel();
        let builtin_tools = exact_builtin_tools(&root);
        let host = AcpHost::spawn(
            &root,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &frozen,
            incoming,
            Some(builtin_tools),
            CompactionDetectorPolicy::Disabled,
            true,
            &BTreeMap::new(),
            &root.join("private"),
            None,
            None,
        )
        .await
        .unwrap();
        let runtime = AcpRuntime::from_test_host(
            AcpRuntimeOwner {
                agent_run_id: "agent-run-trae".to_string(),
                execution_epoch: 1,
            },
            host.clone(),
            "sha256:compatibility".to_owned(),
            "sha256:mcp".to_string(),
            root.clone(),
            Some(exact_attachment_root(&root)),
            "runtime_managed".to_string(),
            AcpSessionPermissions::default(),
            None,
        );
        let session_id = runtime
            .start_or_resume_session(
                None,
                AcpSessionCapabilities::default(),
                "runtime_default",
                TRAE_RUNTIME_DEFAULT_MODEL_ID,
                &json!({}),
                &BTreeMap::new(),
            )
            .await
            .unwrap();
        assert_eq!(session_id, "session-real");
        let (initialize, session) = runtime.verification_evidence().await.unwrap();
        assert_eq!(initialize["protocolVersion"], 1);
        assert_eq!(session["sessionId"], "session-real");
        host.shutdown().await;

        let invocations = std::fs::read_to_string(&invocation_log).unwrap();
        assert_eq!(invocations.lines().count(), 1);
        assert_eq!(invocations.trim(), "--permission-mode default acp serve");
        assert!(!invocations.contains("--version"));
        // Session creation above still has one Host. Only the explicit numeric
        // supplement adds one bounded catalog read; it never starts a prompt.
        let model = trae_context_model(&executable, &root, "trae-default".into()).await;
        assert_eq!(model.window_tokens, Some(168000));
        let invocations = std::fs::read_to_string(&invocation_log).unwrap();
        assert_eq!(
            invocations.lines().collect::<Vec<_>>(),
            vec![
                "--permission-mode default acp serve",
                "--config disable_auto_upgrade=true models --json"
            ]
        );
        for (catalog, model, expected) in [
            (
                json!([{ "name":"selected","context_window":168000 },{"name":"other","context_window":256000}]),
                "selected",
                Some(168000),
            ),
            (
                json!([{ "name":"selected","context_window":168000 }]),
                "other",
                None,
            ),
            (json!([{ "name":"selected" }]), "selected", None),
            (
                json!([{ "name":"selected","context_window":0 }]),
                "selected",
                None,
            ),
            (
                json!([{ "name":"selected","context_window":"168000" }]),
                "selected",
                None,
            ),
            (
                json!([{ "name":"selected","context_window":168000 },{"name":"selected","context_window":256000}]),
                "selected",
                None,
            ),
        ] {
            assert_eq!(
                trae_catalog_window(catalog.to_string().as_bytes(), model),
                expected
            );
        }

        std::fs::remove_dir_all(root).unwrap();
    }

    #[tokio::test]
    async fn idle_session_metadata_stays_out_of_prompt_output_and_preserves_the_session() {
        let root = std::env::temp_dir().join(format!(
            "rovai-acp-idle-session-metadata-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&root).unwrap();
        let executable = root.join("traecli");
        let emit_metadata = root.join("emit-metadata");
        make_executable(
            &executable,
            &format!(
                r#"#!/bin/sh
IFS= read -r initialize || exit 1
printf '%s\n' '{{"jsonrpc":"2.0","id":1,"result":{{"protocolVersion":1,"agentCapabilities":{{}}}}}}'
IFS= read -r session || exit 1
printf '%s\n' '{{"jsonrpc":"2.0","id":2,"result":{{"sessionId":"session-idle-metadata","models":{{"currentModelId":"trae-default","availableModels":[{{"modelId":"trae-default","name":"TRAE Default"}}]}},"modes":{{"currentModeId":"default","availableModes":[{{"id":"default","name":"Default"}}]}}}}}}'
while [ ! -f '{}' ]; do sleep 0.01; done
printf '%s\n' '{{"jsonrpc":"2.0","method":"session/update","params":{{"sessionId":"session-idle-metadata","update":{{"sessionUpdate":"available_commands_update","availableCommands":[{{"name":"audit-skill","description":"must stay out of prompt output"}}]}}}}}}'
IFS= read -r barrier || exit 1
printf '%s\n' '{{"jsonrpc":"2.0","id":3,"result":{{}}}}'
IFS= read -r prompt || exit 1
printf '%s\n' '{{"jsonrpc":"2.0","method":"session/update","params":{{"sessionId":"session-idle-metadata","update":{{"sessionUpdate":"agent_message_chunk","content":{{"type":"text","text":"current"}}}}}}}}'
printf '%s\n' '{{"jsonrpc":"2.0","id":4,"result":{{"stopReason":"end_turn"}}}}'
printf '%s\n' '{{"jsonrpc":"2.0","method":"session/update","params":{{"sessionId":"session-idle-metadata","update":{{"sessionUpdate":"config_option_update","configOptions":[{{"id":"model","currentValue":"trae-default","options":[]}}]}}}}}}'
IFS= read -r terminal_barrier || exit 1
printf '%s\n' '{{"jsonrpc":"2.0","id":5,"result":{{}}}}'
while IFS= read -r ignored; do :; done
"#,
                emit_metadata.display()
            ),
        );

        let frozen = frozen_trae_runtime(&executable);
        let workspace = AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().to_string());
        let (incoming, mut receiver) = mpsc::unbounded_channel();
        let builtin_tools = exact_builtin_tools(&root);
        let host = AcpHost::spawn(
            &root,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &frozen,
            incoming,
            Some(builtin_tools),
            CompactionDetectorPolicy::Disabled,
            true,
            &BTreeMap::new(),
            &root.join("private"),
            None,
            None,
        )
        .await
        .unwrap();
        let runtime = AcpRuntime::from_test_host(
            AcpRuntimeOwner {
                agent_run_id: "run-idle-metadata".to_string(),
                execution_epoch: 1,
            },
            host.clone(),
            "sha256:compatibility".to_owned(),
            "sha256:mcp".to_string(),
            root.clone(),
            Some(exact_attachment_root(&root)),
            "runtime_managed".to_string(),
            AcpSessionPermissions::default(),
            None,
        );

        let session_id = runtime
            .start_or_resume_session(
                None,
                AcpSessionCapabilities::default(),
                "runtime_default",
                TRAE_RUNTIME_DEFAULT_MODEL_ID,
                &json!({}),
                &BTreeMap::new(),
            )
            .await
            .unwrap();
        std::fs::write(&emit_metadata, b"ready").unwrap();
        host.rpc("audit/barrier", json!({})).await.unwrap();

        assert!(!host.protocol_violated.load(Ordering::Acquire));
        assert!(receiver.try_recv().is_err());
        let prompt_id = runtime
            .start_prompt("delivery-after-metadata", "continue")
            .await
            .unwrap();
        assert!(
            matches!(receiver.recv().await, Some(AcpIncoming::InputAccepted { native_prompt_id, .. }) if native_prompt_id == prompt_id)
        );
        assert!(matches!(
            receiver.recv().await,
            Some(AcpIncoming::Message {
                native_session_id,
                native_prompt_id,
                delivery_id,
                sequence: 1,
                message,
                ..
            }) if native_session_id == session_id
                && native_prompt_id == prompt_id
                && delivery_id == "delivery-after-metadata"
                && message.pointer("/params/update/content/text").and_then(Value::as_str)
                    == Some("current")
        ));
        receive_through_prompt_completion(&mut receiver).await;
        host.rpc("audit/terminal-barrier", json!({})).await.unwrap();
        assert!(!host.protocol_violated.load(Ordering::Acquire));
        assert!(receiver.try_recv().is_err());

        host.shutdown().await;
        std::fs::remove_dir_all(root).unwrap();
    }

    #[tokio::test]
    async fn real_acp_session_model_selection_respects_native_adapter_boundaries() {
        for (case, model_error, option_error, native_model) in [
            ("new", None, None, None),
            ("option-rejected", None, Some(-32602), None),
            ("model-rejected", Some(-32602), None, None),
            (
                "fallback-with-snapshot",
                Some(-32601),
                None,
                Some("glm-5.3"),
            ),
            ("fallback-without-snapshot", Some(-32601), None, None),
            ("fallback-rejected", Some(-32601), Some(-32600), None),
        ] {
            let root = std::env::temp_dir().join(format!(
                "rovai-acp-live-model-validation-{}",
                uuid::Uuid::new_v4()
            ));
            std::fs::create_dir_all(&root).unwrap();
            let executable = root.join("traecli");
            let log = executable.with_extension("jsonl");
            let fixture = json!({
                "modelError": model_error,
                "optionError": option_error,
                "nativeModel": native_model,
            });
            make_executable(
                &executable,
                &format!(
                    r#"#!/usr/bin/python3
import json, sys
from pathlib import Path
fixture = json.loads('{fixture}')
log = Path(__file__).with_suffix('.jsonl')
for line in sys.stdin:
    request = json.loads(line)
    method = request['method']
    params = request.get('params', {{}})
    result = {{}}
    error_code = None
    if method == 'initialize':
        result = {{'protocolVersion':1, 'agentCapabilities':{{}}}}
    elif method in ('session/new', 'session/resume'):
        result = {{
            'sessionId':'session-live-model',
            'modes':{{'currentModeId':'default','availableModes':[{{'id':'default','name':'Default'}}]}},
            'models':{{'currentModelId':'trae-default'}},
            'configOptions':[{{'id':'model','currentValue':'trae-default'}}],
        }}
    elif method in ('session/set_model', 'session/set_config_option'):
        with log.open('a') as output:
            output.write(json.dumps([method, params]) + '\n')
        if method == 'session/set_model':
            error_code = fixture['modelError']
            detail = 'model selection refused after successful resume'
        else:
            error_code = fixture['optionError']
            detail = 'configuration refused after successful resume'
            if params['configId'] == 'model' and fixture['nativeModel']:
                result = {{'configOptions':[{{'id':'model','currentValue':fixture['nativeModel']}}]}}
    response = {{'jsonrpc':'2.0', 'id':request['id'], 'result':result}}
    if error_code is not None:
        error = {{'code':error_code, 'message':'Method not found'}} if error_code == -32601 else {{
            'code':error_code, 'message':'Invalid params', 'data':{{'details':detail}},
        }}
        response = {{'jsonrpc':'2.0', 'id':request['id'], 'error':error}}
    print(json.dumps(response), flush=True)
"#,
                ),
            );
            let frozen = frozen_trae_runtime(&executable);
            let workspace =
                AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().to_string());
            let (incoming, _receiver) = mpsc::unbounded_channel();
            let builtin_tools = exact_builtin_tools(&root);
            let host = AcpHost::spawn(
                &root,
                &workspace,
                PermissionSemantics::RuntimeManagedV2,
                &frozen,
                incoming,
                Some(builtin_tools),
                CompactionDetectorPolicy::Disabled,
                true,
                &BTreeMap::new(),
                &root.join("private"),
                None,
                None,
            )
            .await
            .unwrap();
            let runtime = AcpRuntime::from_test_host(
                AcpRuntimeOwner {
                    agent_run_id: "run-live-model-validation".to_string(),
                    execution_epoch: 1,
                },
                host.clone(),
                "sha256:compatibility".to_owned(),
                "sha256:mcp".to_string(),
                root.clone(),
                Some(exact_attachment_root(&root)),
                "runtime_managed".to_string(),
                AcpSessionPermissions::default(),
                None,
            );

            let fallback = model_error == Some(-32601);
            let restoring = model_error.is_some() || option_error.is_some();
            let model = if fallback && option_error.is_none() {
                "GLM-5.3"
            } else if restoring {
                "glm-5.4/high"
            } else {
                "claude-opus-5"
            };
            let result = runtime
                .start_or_resume_session(
                    restoring.then_some("session-live-model"),
                    AcpSessionCapabilities {
                        can_resume: true,
                        can_load_history: false,
                    },
                    "explicit",
                    model,
                    &json!({"reasoning_effort":"high"}),
                    &BTreeMap::new(),
                )
                .await;
            let expected_error = model_error
                .filter(|_| !fallback)
                .map(|code| (code, "model selection refused after successful resume"))
                .or_else(|| {
                    option_error.map(|code| (code, "configuration refused after successful resume"))
                });
            if let Some((code, detail)) = expected_error {
                let error = result.unwrap_err();
                assert!(
                    !error.is::<AcpSessionRestoreError>(),
                    "{case} rejection must not replace the restored session"
                );
                assert_eq!(
                    error.downcast_ref::<AcpRpcError>().unwrap().code,
                    Some(code)
                );
                assert!(
                    error.root_cause().to_string().contains(detail),
                    "{case}: {error:#}"
                );
                assert!(host.knows_session("session-live-model").await);
            } else {
                assert_eq!(result.unwrap(), "session-live-model");
                assert_eq!(
                    runtime.observed_model_id().await.as_deref(),
                    native_model,
                    "{case}"
                );
                assert_eq!(
                    host.session_result("session-live-model")
                        .await
                        .as_ref()
                        .and_then(acp_runtime_model_id_from_session)
                        .as_deref(),
                    native_model,
                    "{case}"
                );
            }

            let requests = std::fs::read_to_string(log).unwrap();
            let actual: Vec<Value> = requests
                .lines()
                .map(|line| serde_json::from_str(line).unwrap())
                .collect();
            let mut expected = vec![json!(["session/set_model", {
                "sessionId": "session-live-model", "modelId": model
            }])];
            if fallback {
                expected.push(json!(["session/set_config_option", {
                    "sessionId": "session-live-model", "configId": "model", "type": "select", "value": model
                }]));
            }
            if model_error.is_none() || (fallback && option_error.is_none()) {
                expected.push(json!(["session/set_config_option", {
                    "sessionId": "session-live-model", "configId": "reasoning_effort", "type": "select", "value": "high"
                }]));
            }
            assert_eq!(actual, expected, "{case}");
            host.shutdown().await;
            std::fs::remove_dir_all(root).unwrap();
        }
        // The same Host seam must allow Hermes to decide selections outside its
        // picker, using the same native acceptance boundary as the adapter above.
        // A fresh Host per attachment covers both new and cold resume responses.
        for resume in [false, true] {
            for (case, source, current_model, current_mode, target, failure, expected) in [
                (
                    "default-missing",
                    "runtime_default",
                    None,
                    None,
                    "native-default",
                    None,
                    vec!["session/set_mode"],
                ),
                (
                    "same-without-catalog",
                    "explicit",
                    Some("provider-a/model"),
                    Some("dont_ask"),
                    "provider-a/model",
                    None,
                    vec![],
                ),
                (
                    "outside-catalog",
                    "explicit",
                    Some("provider-a/model"),
                    Some("default"),
                    "provider-a/other",
                    None,
                    vec!["session/set_model", "session/set_mode"],
                ),
                (
                    "custom-provider-omitted",
                    "explicit",
                    Some("custom:model"),
                    Some("dont_ask"),
                    "custom:sub2api:model",
                    None,
                    vec![],
                ),
                (
                    "custom-model-changed",
                    "explicit",
                    Some("custom:model"),
                    Some("dont_ask"),
                    "custom:sub2api:other",
                    None,
                    vec!["session/set_model"],
                ),
                (
                    "different-provider",
                    "explicit",
                    Some("provider-a/model"),
                    Some("dont_ask"),
                    "provider-b/model",
                    None,
                    vec!["session/set_model"],
                ),
                (
                    "unknown-state",
                    "explicit",
                    None,
                    None,
                    "provider-b/model",
                    None,
                    vec!["session/set_model", "session/set_mode"],
                ),
                (
                    "model-rejected",
                    "explicit",
                    Some("provider-a/model"),
                    Some("dont_ask"),
                    "provider-b/model",
                    Some("session/set_model"),
                    vec!["session/set_model"],
                ),
                (
                    "mode-rejected",
                    "explicit",
                    Some("provider-a/model"),
                    Some("default"),
                    "provider-a/model",
                    Some("session/set_mode"),
                    vec!["session/set_mode"],
                ),
                (
                    "effort-high",
                    "explicit",
                    Some("provider-a/model"),
                    Some("dont_ask"),
                    "provider-a/model",
                    None,
                    vec!["session/set_config_option"],
                ),
                (
                    "effort-none",
                    "explicit",
                    Some("provider-a/model"),
                    Some("dont_ask"),
                    "provider-a/model",
                    None,
                    vec!["session/set_config_option"],
                ),
                (
                    "effort-default",
                    "explicit",
                    Some("provider-a/model"),
                    Some("dont_ask"),
                    "provider-a/model",
                    None,
                    vec!["session/set_config_option"],
                ),
                (
                    "effort-model-default",
                    "explicit",
                    Some("provider-a/model"),
                    Some("dont_ask"),
                    "provider-a/model",
                    None,
                    vec!["session/set_config_option"],
                ),
                (
                    "effort-no-echo",
                    "explicit",
                    Some("provider-a/model"),
                    Some("dont_ask"),
                    "provider-a/model",
                    None,
                    vec!["session/set_config_option"],
                ),
                (
                    "effort-deferred",
                    "explicit",
                    Some("provider-a/model"),
                    Some("dont_ask"),
                    "provider-a/model",
                    None,
                    vec!["session/set_config_option"],
                ),
                (
                    "effort-switch",
                    "explicit",
                    Some("provider-a/model"),
                    Some("dont_ask"),
                    "provider-a/other",
                    None,
                    vec!["session/set_model", "session/set_config_option"],
                ),
                (
                    "effort-refused",
                    "explicit",
                    Some("provider-a/model"),
                    Some("dont_ask"),
                    "provider-a/model",
                    Some("session/set_config_option"),
                    vec!["session/set_config_option"],
                ),
            ] {
                let effort = match case {
                    "effort-none" => Some("none"),
                    "effort-default" => Some("default"),
                    "effort-model-default" => None,
                    value if value.starts_with("effort-") => Some("high"),
                    _ => None,
                };
                let model_options = effort
                    .map(|value| json!({"reasoning_effort":value}))
                    .unwrap_or(json!({}));
                let root = std::env::temp_dir()
                    .join(format!("rovai-hermes-model-{}", uuid::Uuid::new_v4()));
                std::fs::create_dir_all(&root).unwrap();
                let executable = root.join("hermes.py");
                let log = root.join("requests.jsonl");
                let mut session = json!({"sessionId":"hermes-session"});
                if let Some(model) = current_model {
                    session["models"] = json!({"currentModelId":model});
                    if case != "same-without-catalog" {
                        session["models"]["availableModels"] =
                            json!([{"modelId":"provider-a/model","name":"A"}]);
                    }
                }
                if let Some(mode) = current_mode {
                    session["modes"] = json!({"currentModeId":mode});
                }
                std::fs::write(
                    executable.with_extension("json"),
                    serde_json::to_vec(&json!({
                        "session": session, "failure":failure, "case":case, "version":if case.starts_with("effort-") { "0.23.0" } else { "0.22.4" },
                    }))
                    .unwrap(),
                )
                .unwrap();
                make_executable(
                    &executable,
                    r#"#!/usr/bin/env python3
import json, pathlib, sys
root = pathlib.Path(__file__).parent
config = json.loads(pathlib.Path(__file__).with_suffix('.json').read_text())
model = config['session'].get('models', {}).get('currentModelId') or 'provider-a/model'
for line in sys.stdin:
    request = json.loads(line)
    method = request['method']
    params = request.get('params', {})
    if method == 'session/set_model' and method != config['failure']:
        model = params['modelId']
    if method == 'session/prompt':
        request['executedModel'] = model
    with (root / 'requests.jsonl').open('a') as output:
        output.write(json.dumps(request) + '\n')
    response = {'jsonrpc':'2.0', 'id':request['id']}
    if method == config['failure']:
        response['error'] = {'code':-32602, 'message':'native configuration refused'}
    elif method == 'initialize':
        response['result'] = {'protocolVersion':1,'agentInfo':{'version':config['version']},'agentCapabilities':{'sessionCapabilities':{'resume':{}}}}
    elif method in ('session/new', 'session/resume'):
        response['result'] = config['session']
    elif method == 'session/set_config_option':
        response['result'] = {} if config['case'] == 'effort-no-echo' else {'configOptions':[{'id':'reasoning_effort','currentValue':'low' if config['case'] == 'effort-deferred' else 'medium' if params['value'] == 'default' else params['value']}]}
    elif method == 'session/prompt':
        response['result'] = {'stopReason':'end_turn'}
    elif method in ('session/set_model', 'session/set_mode', 'audit/terminal-barrier'):
        response['result'] = {}
    else:
        response['error'] = {'code':-32601,'message':'unexpected method'}
    print(json.dumps(response), flush=True)
"#,
                );
                let mut frozen = frozen_trae_runtime(&executable);
                frozen.adapter_kind = AdapterKind::HermesCli;
                frozen.reported_version = Some("0.22.4".into());
                frozen.permissions.adapter_kind = AdapterKind::HermesCli;
                frozen.permissions.values = json!({"permission_mode":"dont_ask"});
                let workspace =
                    AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().into());
                let (incoming, mut receiver) = mpsc::unbounded_channel();
                let host = AcpHost::spawn(
                    &root,
                    &workspace,
                    PermissionSemantics::RuntimeManagedV2,
                    &frozen,
                    incoming,
                    Some(exact_builtin_tools(&root)),
                    CompactionDetectorPolicy::Disabled,
                    true,
                    &BTreeMap::new(),
                    &root.join("private"),
                    None,
                    None,
                )
                .await
                .unwrap();
                let runtime = AcpRuntime::from_test_host(
                    AcpRuntimeOwner {
                        agent_run_id: "hermes-model-run".into(),
                        execution_epoch: 1,
                    },
                    host.clone(),
                    "compat".into(),
                    "mcp".into(),
                    root.clone(),
                    Some(exact_attachment_root(&root)),
                    "runtime_managed".into(),
                    AcpSessionPermissions {
                        mode: Some("dont_ask".into()),
                        ..Default::default()
                    },
                    None,
                );
                let result = runtime
                    .start_or_resume_session(
                        resume.then_some("hermes-session"),
                        AcpSessionCapabilities {
                            can_resume: true,
                            can_load_history: false,
                        },
                        source,
                        target,
                        &model_options,
                        &BTreeMap::new(),
                    )
                    .await;
                if failure.is_some() {
                    let error = result.expect_err("native rejection must stop attachment");
                    assert!(format!("{error:#}").contains("native configuration refused"));
                    assert!(
                        !error.is::<AcpSessionRestoreError>(),
                        "do not replace the Session after a setting error"
                    );
                } else {
                    assert_eq!(result.unwrap(), "hermes-session", "{case}, resume={resume}");
                    runtime
                        .start_prompt("model-delivery", "TASK")
                        .await
                        .unwrap();
                    receive_through_prompt_completion(&mut receiver).await;
                }
                host.rpc("audit/terminal-barrier", json!({})).await.unwrap();
                let requests = std::fs::read_to_string(&log)
                    .unwrap()
                    .lines()
                    .map(|line| serde_json::from_str::<Value>(line).unwrap())
                    .collect::<Vec<_>>();
                let methods = requests
                    .iter()
                    .map(|request| request["method"].as_str().unwrap())
                    .collect::<Vec<_>>();
                let mut expected_methods = vec![
                    "initialize",
                    if resume {
                        "session/resume"
                    } else {
                        "session/new"
                    },
                ];
                expected_methods.extend(&expected);
                if failure.is_none() {
                    expected_methods.push("session/prompt");
                }
                expected_methods.push("audit/terminal-barrier");
                assert_eq!(methods, expected_methods, "{case}, resume={resume}");
                for request in &requests {
                    if request["method"] == "session/set_model" {
                        assert_eq!(request["params"]["modelId"], target);
                    }
                    if request["method"] == "session/set_config_option" {
                        assert_eq!(request["params"]["configId"], "reasoning_effort");
                        assert_eq!(
                            request["params"]["value"].as_str(),
                            Some(effort.unwrap_or("default"))
                        );
                    }
                    if request["method"] == "session/set_mode" {
                        assert_eq!(request["params"]["modeId"], "dont_ask");
                    }
                    if request["method"] == "session/prompt" {
                        assert_eq!(
                            request["executedModel"],
                            if expected.contains(&"session/set_model") {
                                target
                            } else {
                                current_model.unwrap_or("provider-a/model")
                            }
                        );
                    }
                }
                host.shutdown().await;
                std::fs::remove_dir_all(root).unwrap();
            }
        }

        // Cover fresh and restored Goose Sessions in the same model owner.
        // Optional extension management must not gate restored task execution.
        for (first_target, restore_first, withdrawal_case) in [
            ("native/model-a", false, "unavailable"),
            ("native/model-a", false, "default_unavailable"),
            ("runtime_default", false, "unavailable"),
            ("runtime_default", true, "unavailable"),
            ("runtime_default", true, "empty"),
            ("runtime_default", true, "normal"),
            ("runtime_default", true, "partial"),
            ("runtime_default", true, "list_hang"),
            ("runtime_default", true, "remove_hang"),
            ("runtime_default", true, "all_hang"),
            ("runtime_default", true, "dead"),
        ] {
            let root = std::env::temp_dir()
                .join(format!("rovai-goose-selection-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(&root).unwrap();
            let executable = root.join("goose");
            let log = root.join("requests");
            make_executable(
                &executable,
                &format!(
                    r#"#!/usr/bin/python3
import json, sys
case = {withdrawal_case:?}
extensions = ['rovai_assigned_current', 'user_native']
if case in ('normal', 'partial', 'remove_hang', 'all_hang'):
    extensions += ['rovai_assigned_old_' + str(i) for i in range(8)]
options = dict(provider='native', model='model-a', thinking_effort='high', mode='auto')
for line in sys.stdin:
    request = json.loads(line)
    with open({log:?}, 'a') as out: out.write(json.dumps(request) + '\n')
    method, params = request['method'], request.get('params', {{}})
    result = {{}}
    if method == 'initialize': result = {{'protocolVersion':1,'agentCapabilities':{{}}}}
    elif method == 'session/new' and case == 'default_unavailable' and params.get('_meta', {{}}).get('provider') != 'native':
        print(json.dumps(dict(jsonrpc='2.0', id=request['id'], error={{'code':-32000,'message':'unrelated default Provider requires authentication'}})), flush=True)
        continue
    elif method == '_goose/unstable/session/extensions/list':
        if case == 'dead': sys.exit(0)
        if case == 'list_hang': continue
        if case == 'unavailable':
            print(json.dumps(dict(jsonrpc='2.0', id=request['id'], error={{'code':-32601,'message':'optional extension management unavailable'}})), flush=True)
            continue
        result = {{'extensions':[{{'extensionKey':k,'status':'failed'}} for k in extensions]}}
    elif method == '_goose/unstable/session/extensions/remove':
        key = params['extensionKey']
        if case == 'all_hang' or (case == 'remove_hang' and key.endswith('_0')): continue
        if case == 'partial' and key.endswith('_0'):
            print(json.dumps(dict(jsonrpc='2.0', id=request['id'], error={{'code':-32603,'message':'one native removal refused'}})), flush=True)
            continue
        extensions.remove(key)
    elif method == 'session/set_config_option':
        options[params['configId']] = params['value']
        if params['configId'] == 'model': options['thinking_effort'] = 'off'
    if method in ('session/new', 'session/load', 'session/set_config_option'):
        result = {{'sessionId':'goose-selection','configOptions':[{{'id':k,'currentValue':v}} for k,v in options.items()]}}
    if method == 'session/set_config_option' and params.get('value') == 'model-no-echo': result = {{}}
    if method == 'session/prompt': result = {{'stopReason':'end_turn'}}
    if method == 'audit/barrier': result = {{'remaining':extensions}}
    print(json.dumps(dict(jsonrpc='2.0', id=request['id'], result=result)), flush=True)
"#,
                    log = log.to_string_lossy(),
                    withdrawal_case = withdrawal_case,
                ),
            );
            let mut frozen = frozen_trae_runtime(&executable);
            frozen.adapter_kind = AdapterKind::GooseCli;
            frozen.permissions.adapter_kind = AdapterKind::GooseCli;
            frozen.permissions.values = json!({"mode":"auto"});
            let workspace =
                AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().into_owned());
            let (incoming, mut receiver) = mpsc::unbounded_channel();
            let host = AcpHost::spawn(
                &root,
                &workspace,
                PermissionSemantics::RuntimeManagedV2,
                &frozen,
                incoming,
                Some(exact_builtin_tools(&root)),
                CompactionDetectorPolicy::Disabled,
                true,
                &BTreeMap::new(),
                &root.join("private"),
                None,
                None,
            )
            .await
            .unwrap();
            for (epoch, target, mode, expected) in [
                (1, first_target, "auto", vec![]),
                (2, "native/model-a", "auto", vec![]),
                (
                    3,
                    "native/model-b",
                    "auto",
                    vec!["model", "thinking_effort"],
                ),
                (4, "native/model-b", "auto", vec![]),
                (5, "native/model-b", "approve", vec!["mode"]),
                (6, "native/model-b", "approve", vec![]),
                (
                    7,
                    "second/model-c",
                    "approve",
                    vec!["provider", "model", "thinking_effort"],
                ),
                (8, "second/model-c", "approve", vec![]),
                (
                    9,
                    "second/model-no-echo",
                    "approve",
                    vec!["model", "thinking_effort"],
                ),
                (10, "second/model-no-echo", "approve", vec![]),
                (11, "runtime_default", "approve", vec![]),
                (12, "runtime_default", "approve", vec![]),
                (
                    13,
                    "native/model-a",
                    "approve",
                    vec!["provider", "model", "thinking_effort"],
                ),
            ] {
                if withdrawal_case != "unavailable" && epoch > 1 {
                    break;
                }
                let before = std::fs::read_to_string(&log).unwrap().lines().count();
                let runtime = AcpRuntime::from_test_host(
                    AcpRuntimeOwner {
                        agent_run_id: format!("goose-run-{epoch}"),
                        execution_epoch: epoch,
                    },
                    host.clone(),
                    "compat".into(),
                    "mcp".into(),
                    root.clone(),
                    Some(exact_attachment_root(&root)),
                    "runtime_managed".into(),
                    AcpSessionPermissions {
                        mode: Some(mode.into()),
                        ..Default::default()
                    },
                    None,
                );
                let current_mcp = BTreeMap::from([(
                    "rovai_assigned_current".to_string(),
                    serde_json::from_value(json!({"command":"/usr/bin/true","args":[]})).unwrap(),
                )]);
                let started = Instant::now();
                let session = runtime
                    .start_or_resume_session(
                        (epoch > 1 || restore_first).then_some("goose-selection"),
                        AcpSessionCapabilities {
                            can_resume: false,
                            can_load_history: true,
                        },
                        if target == "runtime_default" {
                            "runtime_default"
                        } else {
                            "explicit"
                        },
                        target,
                        &json!({"thinking_effort":"high"}),
                        &current_mcp,
                    )
                    .await;
                if withdrawal_case == "dead" {
                    assert!(
                        session.is_err(),
                        "real disconnection cannot look successful"
                    );
                    assert!(!host.is_alive());
                    host.shutdown().await;
                    break;
                }
                let session = session.unwrap();
                if withdrawal_case == "empty" {
                    // Waiting for an occupied writer has not damaged the wire.
                    let writer = host.stdin.lock().await;
                    runtime
                        .withdraw_goose_mcp(
                            &session,
                            &current_mcp,
                            tokio::time::Instant::now() + Duration::from_millis(100),
                        )
                        .await
                        .unwrap();
                    assert!(host.is_alive());
                    assert!(host.pending.lock().await.is_empty());
                    drop(writer);
                }
                if matches!(withdrawal_case, "list_hang" | "remove_hang" | "all_hang") {
                    // Exclude the unchanged shared history replay grace.
                    let elapsed = started
                        .elapsed()
                        .saturating_sub(ACP_HISTORY_RESTORE_POST_RESPONSE_GRACE);
                    assert!(elapsed >= crate::goose::MCP_WITHDRAWAL_BUDGET);
                    assert!(
                        elapsed < Duration::from_secs(2),
                        "one batch budget, not one per extension"
                    );
                }
                assert!(
                    host.pending.lock().await.is_empty(),
                    "no optional RPC waiters leaked"
                );
                runtime
                    .bind_managed_bootstrap(&session, "COMPLETE_SYSTEM")
                    .await
                    .unwrap();
                if epoch == 1 {
                    runtime
                        .start_prompt("goose-business", "TASK")
                        .await
                        .unwrap();
                    receive_through_prompt_completion(&mut receiver).await;
                }
                let native = host.rpc("audit/barrier", json!({})).await.unwrap();
                let requests: Vec<Value> = std::fs::read_to_string(&log)
                    .unwrap()
                    .lines()
                    .skip(before)
                    .map(|line| serde_json::from_str(line).unwrap())
                    .collect();
                let setters: Vec<_> = requests
                    .iter()
                    .filter(|r| r["method"] == "session/set_config_option")
                    .map(|r| r["params"]["configId"].as_str().unwrap())
                    .collect();
                assert_eq!(setters, expected, "Goose round {epoch}");
                if let Some(new_session) = requests.iter().find(|r| r["method"] == "session/new") {
                    assert!(
                        new_session["params"]["_meta"]
                            .get("enabledExtensions")
                            .is_none()
                    );
                    assert_eq!(
                        new_session["params"]["_meta"]["provider"],
                        if first_target == "runtime_default" {
                            Value::Null
                        } else {
                            json!("native")
                        },
                    );
                }
                let loads: Vec<_> = requests
                    .iter()
                    .filter(|r| r["method"] == "session/load")
                    .collect();
                assert_eq!(loads.len(), usize::from(restore_first && epoch == 1));
                if let Some(load) = loads.first() {
                    assert_eq!(load["params"]["sessionId"], "goose-selection");
                    assert_eq!(load["params"]["_meta"]["replayTail"], 1);
                }
                if matches!(epoch, 11 | 12) {
                    let selected = runtime.session_result.read().await;
                    let selected = selected.as_ref().unwrap();
                    assert_eq!(
                        crate::goose::selected_option(selected, "provider"),
                        Some("second")
                    );
                    assert_eq!(
                        crate::goose::selected_option(selected, "model"),
                        Some("model-no-echo")
                    );
                    assert_eq!(
                        crate::goose::selected_option(selected, "thinking_effort"),
                        Some("high")
                    );
                }
                assert_eq!(
                    requests
                        .iter()
                        .filter(|r| r["method"] == "_goose/unstable/session/extensions/list")
                        .count(),
                    usize::from(restore_first && epoch == 1)
                );
                let removed: Vec<_> = requests
                    .iter()
                    .filter(|r| r["method"] == "_goose/unstable/session/extensions/remove")
                    .collect();
                assert!(removed.iter().all(|r| {
                    r["params"]["extensionKey"]
                        .as_str()
                        .unwrap()
                        .starts_with("rovai_assigned_old_")
                }));
                if matches!(
                    withdrawal_case,
                    "normal" | "partial" | "remove_hang" | "all_hang"
                ) {
                    assert_eq!(removed.len(), 8, "every independent removal gets a chance");
                    let remaining = native["remaining"].as_array().unwrap();
                    assert!(remaining.contains(&json!("rovai_assigned_current")));
                    assert!(remaining.contains(&json!("user_native")));
                    assert_eq!(
                        remaining.len(),
                        match withdrawal_case {
                            "normal" => 2,
                            "all_hang" => 10,
                            _ => 3,
                        }
                    );
                } else {
                    assert!(removed.is_empty());
                }
                assert_eq!(
                    requests
                        .iter()
                        .filter(|r| r["method"] == "_goose/unstable/session/system-prompt/set")
                        .count(),
                    1
                );
                host.unbind_session(&session, &runtime.owner).await;
            }
            host.shutdown().await;
            std::fs::remove_dir_all(root).unwrap();
        }
    }

    #[tokio::test]
    async fn history_restore_replay_is_quarantined_and_only_current_prompt_accepts_input() {
        // Command uses the same transport and goes straight to native restore;
        // the fixture deliberately has no session/list response.
        for (kind, control_outcome, resume_fallback) in [
            (AdapterKind::TraeCnCli, "end_turn", false),
            (AdapterKind::TraeCnCli, "end_turn", true),
            (AdapterKind::CommandCodeCli, "end_turn", false),
            (AdapterKind::CommandCodeCli, "error", false),
            (AdapterKind::CommandCodeCli, "cancelled", false),
        ] {
            let root = std::env::temp_dir().join(format!(
                "rovai-acp-resume-quarantine-{}",
                uuid::Uuid::new_v4()
            ));
            std::fs::create_dir_all(&root).unwrap();
            let executable = root.join("traecli");
            let protocol_log = root.join("protocol.jsonl");
            let control_reply = if control_outcome == "error" {
                json!({"jsonrpc":"2.0","id":4,"error":{"code":-32603,"message":"command_code_bootstrap_invalid"}})
            } else {
                json!({"jsonrpc":"2.0","id":4,"result":{"stopReason":control_outcome,"usage":{"totalTokens":999999}}})
            };
            let fallback_response = if resume_fallback {
                format!(
                    r#"printf '%s\n' '{{"jsonrpc":"2.0","id":2,"error":{{"code":-32601,"message":"resume unavailable"}}}}'
IFS= read -r load || exit 1
printf '%s\n' "$load" >> '{}'
"#,
                    protocol_log.display()
                )
            } else {
                String::new()
            };
            let restore_response_id = if resume_fallback { 3 } else { 2 };
            let first_prompt_id = restore_response_id + 1;
            // One streamed replay exceeds both former cumulative gates and the
            // default 64 MiB frame capacity in total; each frame stays small.
            let large_replay = if kind == AdapterKind::TraeCnCli && !resume_fallback {
                r#"python3 - <<'PY'
import json, sys
line = json.dumps({'jsonrpc':'2.0','method':'session/update','params':{'sessionId':'session-old','update':{'sessionUpdate':'agent_message_chunk','content':{'type':'text','text':'historical' * 2048}}}}) + '\n'
for _ in range(4097):
    sys.stdout.write(line)
sys.stdout.flush()
PY
"#
            } else {
                ""
            };
            make_executable(
                &executable,
                &format!(
                    r#"#!/bin/sh
if [ -n "$ROVAI_COMMAND_CODE_BOOTSTRAP_ROOT" ]; then
  printf '{{"revision":"command-code-system-bootstrap-v2","nonce":"%s","pid":%s}}' "$ROVAI_COMMAND_CODE_BOOTSTRAP_NONCE" "$$" > "$ROVAI_COMMAND_CODE_BOOTSTRAP_ROOT/ready.json"
fi
IFS= read -r initialize || exit 1
printf '%s\n' "$initialize" >> '{}'
printf '%s\n' '{{"jsonrpc":"2.0","id":1,"result":{{"protocolVersion":1,"agentCapabilities":{{"loadSession":true,"sessionCapabilities":{{"resume":{{}}}}}}}}}}'
IFS= read -r resume || exit 1
printf '%s\n' "$resume" >> '{}'
{fallback_response}
printf '%s\n' '{{"jsonrpc":"2.0","id":90,"method":"session/request_permission","params":{{"sessionId":"session-old","toolCall":{{"toolCallId":"historical-tool"}},"options":[]}}}}'
IFS= read -r quarantined_permission || exit 1
{large_replay}
printf '%s\n' '{{"jsonrpc":"2.0","id":{restore_response_id},"result":{{"modes":{{"currentModeId":"default","availableModes":[{{"id":"default","name":"Default"}}]}}}}}}'
prompt_id={first_prompt_id}
if [ -n "$ROVAI_COMMAND_CODE_BOOTSTRAP_ROOT" ]; then
  IFS= read -r mode || exit 1
  printf '%s\n' '{{"jsonrpc":"2.0","id":3,"result":{{}}}}'
  prompt_id=4
fi
sleep 0.2
printf '%s\n' '{{"jsonrpc":"2.0","method":"session/update","params":{{"sessionId":"session-old","update":{{"sessionUpdate":"agent_message_chunk","content":{{"type":"text","text":"historical"}}}}}}}}'
printf '%s\n' '{{"jsonrpc":"2.0","method":"session/update","params":{{"sessionId":"session-old","update":{{"sessionUpdate":"tool_call","toolCallId":"historical-tool","kind":"execute","title":"historical"}}}}}}'
printf '%s\n' '{{"jsonrpc":"2.0","method":"session/update","params":{{"sessionId":"session-old","update":{{"sessionUpdate":"usage_update","used":999}}}}}}'
if [ -n "$ROVAI_COMMAND_CODE_BOOTSTRAP_ROOT" ]; then
  IFS= read -r control || exit 1
  printf '%s\n' "$control" >> '{}'
  printf '%s\n' '{{"jsonrpc":"2.0","method":"session/update","params":{{"sessionId":"session-old","update":{{"sessionUpdate":"usage_update","used":999999,"size":1000000}}}}}}'
  printf '%s\n' '{{"jsonrpc":"2.0","method":"session/update","params":{{"sessionId":"session-old","update":{{"sessionUpdate":"current_mode_update","currentModeId":"default"}}}}}}'
  printf '%s\n' '{}'
  prompt_id=5
fi
IFS= read -r prompt || exit 1
printf '%s\n' "$prompt" >> '{}'
printf '%s\n' '{{"jsonrpc":"2.0","method":"session/update","params":{{"sessionId":"session-old","update":{{"sessionUpdate":"agent_message_chunk","content":{{"type":"text","text":"current"}}}}}}}}'
printf '{{"jsonrpc":"2.0","id":%s,"result":{{"stopReason":"end_turn"}}}}\n' "$prompt_id"
while IFS= read -r ignored; do :; done
"#,
                    protocol_log.display(),
                    protocol_log.display(),
                    protocol_log.display(),
                    control_reply,
                    protocol_log.display(),
                ),
            );

            let mut frozen = frozen_trae_runtime(&executable);
            frozen.adapter_kind = kind;
            frozen.permissions.adapter_kind = kind;
            if kind == AdapterKind::CommandCodeCli {
                frozen.reported_version = Some("1.88.0".into());
            }
            let workspace =
                AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().to_string());
            let (incoming, mut receiver) = mpsc::unbounded_channel();
            let builtin_tools = exact_builtin_tools(&root);
            let host = AcpHost::spawn(
                &root,
                &workspace,
                PermissionSemantics::RuntimeManagedV2,
                &frozen,
                incoming,
                Some(builtin_tools),
                CompactionDetectorPolicy::Disabled,
                true,
                &BTreeMap::new(),
                &root.join("private"),
                None,
                None,
            )
            .await
            .unwrap();
            let runtime = AcpRuntime::from_test_host(
                AcpRuntimeOwner {
                    agent_run_id: "agent-run-resume".to_string(),
                    execution_epoch: 1,
                },
                host.clone(),
                "sha256:compatibility".to_string(),
                "sha256:mcp".to_string(),
                root.clone(),
                Some(exact_attachment_root(&root)),
                "runtime_managed".to_string(),
                AcpSessionPermissions {
                    mode: Some("default".into()),
                    ..AcpSessionPermissions::default()
                },
                None,
            );
            let session_id = runtime
                .start_or_resume_session(
                    Some("session-old"),
                    AcpSessionCapabilities {
                        can_resume: resume_fallback,
                        can_load_history: true,
                    },
                    "runtime_default",
                    TRAE_RUNTIME_DEFAULT_MODEL_ID,
                    &json!({}),
                    &BTreeMap::new(),
                )
                .await
                .unwrap();
            assert_eq!(session_id, "session-old");
            assert!(receiver.try_recv().is_err());

            if kind == AdapterKind::CommandCodeCli {
                let result = runtime
                    .bind_managed_bootstrap(&session_id, "  Charter 中文\n\"literal\" = ${value}  ")
                    .await;
                // Control end_turn, usage and mode metadata are preparation;
                // none may acknowledge input or enter the Run event stream.
                assert!(receiver.try_recv().is_err());
                assert!(matches!(
                    host.routes.read().await[&session_id].phase,
                    AcpSessionPhase::Ready
                ));
                assert!(!host.protocol_violated.load(Ordering::Acquire));
                let protocol = std::fs::read_to_string(&protocol_log).unwrap();
                let control: Value =
                    serde_json::from_str(protocol.lines().last().unwrap()).unwrap();
                let text = control["params"]["prompt"][0]["text"].as_str().unwrap();
                assert_eq!(control["method"], "session/prompt");
                assert_eq!(
                    serde_json::from_str::<String>(text.strip_prefix("/rovai-bootstrap ").unwrap())
                        .unwrap(),
                    "  Charter 中文\n\"literal\" = ${value}  "
                );
                if control_outcome != "end_turn" {
                    assert!(result.is_err());
                    host.shutdown().await;
                    assert_eq!(std::fs::read_to_string(&protocol_log).unwrap(), protocol);
                    std::fs::remove_dir_all(root).unwrap();
                    continue;
                }
                result.unwrap();
            }

            let prompt_id = runtime
                .start_prompt("delivery-current", "continue")
                .await
                .unwrap();
            // Command acknowledges on the prompt result; TRAE supports active
            // input and acknowledges on the first current activity instead.
            let (accepted, first) = if kind == AdapterKind::CommandCodeCli {
                let first = receiver.recv().await;
                (receiver.recv().await, first)
            } else {
                (receiver.recv().await, receiver.recv().await)
            };
            assert!(
                matches!(
                    &accepted,
                    Some(AcpIncoming::InputAccepted {
                        native_session_id,
                        native_prompt_id,
                        delivery_id,
                        ..
                    }) if native_session_id == "session-old"
                        && native_prompt_id == &prompt_id
                        && delivery_id == "delivery-current"
                ),
                "{kind:?}: {accepted:?}"
            );
            let first = first.expect("current prompt update missing");
            assert!(matches!(
                first,
                AcpIncoming::Message {
                    native_session_id,
                    native_prompt_id,
                    delivery_id,
                    sequence: 1,
                    message,
                    ..
                } if native_session_id == "session-old"
                    && native_prompt_id == prompt_id
                    && delivery_id == "delivery-current"
                    && message.pointer("/params/update/content/text").and_then(Value::as_str)
                        == Some("current")
            ));
            assert!(matches!(
                receiver.recv().await,
                Some(AcpIncoming::Message {
                    sequence: 2,
                    message,
                    ..
                }) if message.get("method").and_then(Value::as_str)
                    == Some("rovai/acp_prompt_completed")
            ));
            if kind == AdapterKind::TraeCnCli && !resume_fallback {
                // Poll only the post-RPC attachment transition with uncontended locks.
                // Resume must finish without registering a timer; load must remain pending.
                // This observes the wait directly, without wall-clock performance assertions.
                for (method, immediate) in [("session/resume", true), ("session/load", false)] {
                    host.bind_session(
                        &session_id,
                        &runtime.owner,
                        AcpSessionPhase::loading_replay(),
                    )
                    .await
                    .unwrap();
                    let mut attachment = std::pin::pin!(
                        runtime.finish_session_attachment(&session_id, Some(method))
                    );
                    let polled = std::future::poll_fn(|cx| {
                        std::task::Poll::Ready(std::future::Future::poll(attachment.as_mut(), cx))
                    })
                    .await;
                    assert_eq!(polled.is_ready(), immediate, "{method}: {polled:?}");
                    if let std::task::Poll::Ready(result) = polled {
                        result.unwrap();
                    }
                }
                for invalid in ["owner", "epoch", "protocol", "ready"] {
                    let capacity_reason = "Rovai local ACP protocol read failed: runtime_probe_frame_capacity_exceeded";
                    host.bind_session(
                        &session_id,
                        &runtime.owner,
                        AcpSessionPhase::loading_replay(),
                    )
                    .await
                    .unwrap();
                    {
                        let mut routes = host.routes.write().await;
                        let route = routes.get_mut(&session_id).unwrap();
                        match invalid {
                            "owner" => route.owner.agent_run_id = "another-run".into(),
                            "epoch" => route.owner.execution_epoch += 1,
                            "protocol" => {
                                route.phase = AcpSessionPhase::ProtocolViolated {
                                    reason: capacity_reason.into(),
                                }
                            }
                            _ => route.phase = AcpSessionPhase::Ready,
                        }
                    }
                    for method in ["session/resume", "session/load"] {
                        let error = runtime
                            .finish_session_attachment(&session_id, Some(method))
                            .await
                            .unwrap_err();
                        assert_eq!(
                            error.to_string(),
                            if invalid == "protocol" {
                                capacity_reason
                            } else {
                                "ACP Session loading route failed Host/Run fencing"
                            },
                            "{invalid}: {method}"
                        );
                    }
                    if invalid == "protocol" {
                        assert!(matches!(
                            host.routes.read().await[&session_id].phase,
                            AcpSessionPhase::ProtocolViolated { .. }
                        ));
                    }
                    host.routes.write().await.remove(&session_id);
                }
                assert!(
                    runtime
                        .finish_session_attachment(&session_id, Some("session/resume"))
                        .await
                        .is_err()
                );
            }
            host.shutdown().await;

            let protocol = std::fs::read_to_string(&protocol_log).unwrap();
            assert!(protocol.contains("\"method\":\"session/load\""));
            assert_eq!(
                protocol.contains("\"method\":\"session/resume\""),
                resume_fallback
            );
            assert!(!protocol.contains("\"method\":\"session/list\""));
            assert_eq!(
                protocol
                    .lines()
                    .filter(|line| line.contains("\"method\":\"session/prompt\""))
                    .count(),
                1 + usize::from(kind == AdapterKind::CommandCodeCli),
                "restore must dispatch the current input exactly once"
            );
            std::fs::remove_dir_all(root).unwrap();
        }
    }

    #[tokio::test]
    async fn history_restore_protocol_anomalies_fail_closed() {
        for (case_name, restore_response, expected_error, can_resume) in [
            (
                "invalid-json",
                "not-json-history",
                "invalid protocol JSON",
                false,
            ),
            (
                "resume-invalid-json",
                "not-json-history",
                "invalid protocol JSON",
                true,
            ),
            (
                "different-session-id",
                r#"{"jsonrpc":"2.0","id":2,"result":{"sessionId":"session-other"}}"#,
                "different Session ID",
                false,
            ),
            (
                "resume-different-session-id",
                r#"{"jsonrpc":"2.0","id":2,"result":{"sessionId":"session-other"}}"#,
                "different Session ID",
                true,
            ),
        ] {
            let root = std::env::temp_dir().join(format!(
                "rovai-acp-history-restore-{case_name}-{}",
                uuid::Uuid::new_v4()
            ));
            std::fs::create_dir_all(&root).unwrap();
            let executable = root.join("traecli");
            let script = r#"#!/bin/sh
IFS= read -r initialize || exit 1
printf '%s\n' '{"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"agentCapabilities":{"loadSession":true}}}'
IFS= read -r load || exit 1
printf '%s\n' '__RESTORE_RESPONSE__'
while IFS= read -r ignored; do :; done
"#
            .replace("__RESTORE_RESPONSE__", restore_response);
            make_executable(&executable, &script);

            let frozen = frozen_trae_runtime(&executable);
            let workspace =
                AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().to_string());
            let (incoming, mut receiver) = mpsc::unbounded_channel();
            let builtin_tools = exact_builtin_tools(&root);
            let host = AcpHost::spawn(
                &root,
                &workspace,
                PermissionSemantics::RuntimeManagedV2,
                &frozen,
                incoming,
                Some(builtin_tools),
                CompactionDetectorPolicy::Disabled,
                true,
                &BTreeMap::new(),
                &root.join("private"),
                None,
                None,
            )
            .await
            .unwrap();
            let runtime = AcpRuntime::from_test_host(
                AcpRuntimeOwner {
                    agent_run_id: format!("agent-run-history-anomaly-{case_name}"),
                    execution_epoch: 1,
                },
                host.clone(),
                "sha256:compatibility".to_owned(),
                "sha256:mcp".to_string(),
                root.clone(),
                Some(exact_attachment_root(&root)),
                "runtime_managed".to_string(),
                AcpSessionPermissions::default(),
                None,
            );
            let error = runtime
                .start_or_resume_session(
                    Some("session-old"),
                    AcpSessionCapabilities {
                        can_resume,
                        can_load_history: true,
                    },
                    "runtime_default",
                    TRAE_RUNTIME_DEFAULT_MODEL_ID,
                    &json!({}),
                    &BTreeMap::new(),
                )
                .await
                .unwrap_err();
            assert!(
                format!("{error:#}").contains(expected_error),
                "unexpected {case_name} error: {error:#}"
            );
            assert!(host.protocol_violated.load(Ordering::Acquire));
            assert!(receiver.try_recv().is_err());
            assert!(runtime.session_id().await.is_none());
            assert!(runtime.verification_evidence().await.is_none());
            assert!(!host.knows_session("session-old").await);
            assert!(!host.knows_session("session-other").await);
            {
                let routes = host.routes.read().await;
                assert!(!routes.contains_key("session-other"));
                assert!(routes.keys().all(|session_id| session_id == "session-old"));
                if case_name.ends_with("different-session-id") {
                    assert!(matches!(
                        routes.get("session-old").map(|route| &route.phase),
                        Some(AcpSessionPhase::ProtocolViolated { .. })
                    ));
                }
            }
            host.shutdown().await;
            std::fs::remove_dir_all(root).unwrap();
        }
    }

    #[tokio::test]
    async fn trae_completed_run_enters_lru_and_reuses_the_same_host_session() {
        assert_trae_same_host_session(None).await;
        assert_trae_same_host_session(Some("glm-5.4/high")).await;
    }

    async fn assert_trae_same_host_session(explicit_model: Option<&str>) {
        let (source, model) = match explicit_model {
            Some(model) => ("explicit", model),
            None => ("runtime_default", TRAE_RUNTIME_DEFAULT_MODEL_ID),
        };
        let root =
            std::env::temp_dir().join(format!("rovai-trae-warm-lru-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let executable = root.join("traecli");
        let protocol_log = root.join("protocol.jsonl");
        let invocation_log = root.join("invocations");
        let mut session = json!({
            "sessionId": "session-warm",
            "configOptions": [{
                "id": "model",
                "currentValue": "trae-default",
                "options": [{"value": "trae-default", "name": "TRAE Default"}],
            }],
            "modes": {
                "currentModeId": "default",
                "availableModes": [{"id": "default", "name": "Default"}],
            },
        });
        if let Some(model_id) = explicit_model {
            session["models"] = json!({
                "currentModelId": "trae-default",
                "availableModels": [{"modelId": model_id, "name": "GLM-5.4 High"}],
            });
        }
        let session_response = json!({"jsonrpc": "2.0", "id": 2, "result": session});
        make_executable(
            &executable,
            &format!(
                r#"#!/bin/sh
printf '%s\n' "$*" >> '{}'
if [ "$1" = "--config" ] && [ "$3" = "models" ]; then
  printf '%s\n' '{{"models":[]}}'
  exit 0
fi
protocol_log='{}'
IFS= read -r initialize || exit 1
printf '%s\n' "$initialize" >> "$protocol_log"
printf '%s\n' '{{"jsonrpc":"2.0","id":1,"result":{{"protocolVersion":1,"agentCapabilities":{{"loadSession":true}}}}}}'
IFS= read -r session || exit 1
printf '%s\n' "$session" >> "$protocol_log"
printf '%s\n' '{session_response}'
while IFS= read -r request; do
  printf '%s\n' "$request" >> "$protocol_log"
  id=$(printf '%s\n' "$request" | sed -n 's/.*"id":\([0-9][0-9]*\).*/\1/p')
  case "$request" in
    *'"method":"session/set_model"'*)
      printf '{{"jsonrpc":"2.0","id":%s,"result":{{}}}}\n' "$id"
      ;;
    *'"method":"session/set_config_option"'*'"configId":"reasoning_effort"'*)
      printf '{{"jsonrpc":"2.0","id":%s,"result":{{"configOptions":[{{"id":"model","currentValue":"glm-5.4"}},{{"id":"reasoning_effort","currentValue":"low"}}]}}}}\n' "$id"
      ;;
    *'"method":"session/prompt"'*)
      printf '%s\n' '{{"jsonrpc":"2.0","method":"session/update","params":{{"sessionId":"session-warm","update":{{"sessionUpdate":"agent_message_chunk","content":{{"type":"text","text":"fixture reply"}}}}}}}}'
      printf '{{"jsonrpc":"2.0","id":%s,"result":{{"stopReason":"end_turn"}}}}\n' "$id"
      ;;
    *)
      printf '{{"jsonrpc":"2.0","id":%s,"error":{{"code":-32600,"message":"Unexpected TRAE request"}}}}\n' "$id"
      ;;
  esac
done
"#,
                invocation_log.display(),
                protocol_log.display(),
            ),
        );
        let cli = root.join("rovai");
        make_executable(&cli, "#!/bin/sh\nexit 0\n");
        let endpoint = rovai_core::builtin_tool_transport::LocalIpcEndpoint::UnixSocket {
            path: root.join("core.sock").to_string_lossy().into_owned(),
        };
        let builtin_tools =
            BuiltinToolProcessConfigFactory::new(&cli, &endpoint, &root.join("runtime"));
        assert!(!root.join("runtime/builtin-tools").exists());
        let frozen = frozen_trae_runtime(&executable);
        let workspace = AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().to_string());
        let attachment_root = root.join("attachments");
        std::fs::create_dir_all(&attachment_root).unwrap();
        let (incoming, mut receiver) = mpsc::unbounded_channel();
        let fleet = Arc::new(AgentRuntimeFleetManager::new(
            AgentRuntimeFleetConfig::default(),
        ));
        let adapter = AcpCliRuntimeAdapter::new(
            AdapterKind::TraeCnCli,
            incoming,
            root.join("private"),
            fleet.clone(),
            CompactionDetectorPolicy::Disabled,
        )
        .unwrap();

        let cold_calls = Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let first_cold_calls = cold_calls.clone();
        let first = adapter
            .ensure_agent_run_runtime(
                "agent-run-one",
                1,
                "camp-one",
                "agent-one",
                "fixture-binding",
                &workspace,
                PermissionSemantics::RuntimeManagedV2,
                &frozen,
                &builtin_tools,
                &BTreeMap::new(),
                "sha256:mcp",
                &attachment_root,
                &Some("sha256:compatibility".to_owned()),
                None,
                move |runtime| {
                    first_cold_calls.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                    std::future::ready(Ok(runtime))
                },
            )
            .await
            .unwrap();
        let first_host = first.host_instance_id().to_string();
        let root_pid = first.host.pid().unwrap();
        {
            let _child = first.host.child.lock().await;
            assert_eq!(
                first.host.pid(),
                Some(root_pid),
                "process ownership must retain the root PID while the watcher holds the child lock"
            );
        }
        let capabilities = AcpSessionCapabilities {
            can_resume: false,
            can_load_history: true,
        };
        let session_id = first
            .start_or_resume_session(
                None,
                capabilities,
                source,
                model,
                &json!({}),
                &BTreeMap::new(),
            )
            .await
            .unwrap();
        assert_eq!(
            first.observed_model_id().await.as_deref(),
            explicit_model.is_none().then_some("trae-default")
        );
        first.start_prompt("delivery-one", "one").await.unwrap();
        receive_through_prompt_completion(&mut receiver).await;
        adapter.complete_agent_run("agent-run-one", 1).await;

        let catalog_invocations = |expected| {
            let log = &invocation_log;
            async move {
                timeout(Duration::from_secs(5), async {
                    loop {
                        let invocations = std::fs::read_to_string(log).unwrap();
                        if invocations
                            .lines()
                            .filter(|line| line.ends_with("models --json"))
                            .count()
                            >= expected
                        {
                            break invocations;
                        }
                        tokio::time::sleep(Duration::from_millis(10)).await;
                    }
                })
                .await
                .expect("TRAE catalog observations did not reach the fixture")
            }
        };
        if explicit_model.is_none() {
            // The first background observation must run against the old program.
            catalog_invocations(1).await;
        }
        let previous = root.join("traecli-previous");
        std::fs::rename(&executable, &previous).unwrap();
        make_executable(
            &executable,
            &(std::fs::read_to_string(&previous).unwrap() + "\n# upgraded\n"),
        );
        let mut upgraded = frozen.clone();
        upgraded.executable_fingerprint = "sha256:upgraded".into();
        upgraded.reported_version = Some("9.0.0".into());
        let blocked_root = root.join("blocked-runtime-root");
        std::fs::write(&blocked_root, "not a directory").unwrap();
        let warm_factory = BuiltinToolProcessConfigFactory::new(&cli, &endpoint, &blocked_root);
        let second = adapter
            .ensure_agent_run_runtime(
                "agent-run-two",
                1,
                "camp-one",
                "agent-one",
                "fixture-binding",
                &workspace,
                PermissionSemantics::RuntimeManagedV2,
                &upgraded,
                &warm_factory,
                &BTreeMap::new(),
                "sha256:mcp",
                &attachment_root,
                &Some("sha256:compatibility".to_owned()),
                None,
                |_| {
                    std::future::ready(Err(anyhow::anyhow!(
                        "warm reuse must not prepare a new process"
                    )))
                },
            )
            .await
            .unwrap();
        assert_eq!(second.host_instance_id(), first_host);
        assert_eq!(
            second.launch_runtime().reported_version,
            frozen.reported_version
        );
        assert_eq!(
            second.launch_runtime().executable_fingerprint,
            frozen.executable_fingerprint
        );
        assert_eq!(cold_calls.load(std::sync::atomic::Ordering::SeqCst), 1);
        assert_eq!(
            second.builtin_tool_process_config().unwrap().context_path(),
            first.builtin_tool_process_config().unwrap().context_path()
        );
        let second_options = if explicit_model.is_some() {
            let cached = second.host.session_result(&session_id).await.unwrap();
            assert!(cached.pointer("/models/currentModelId").is_none());
            assert_eq!(cached.get("configOptions"), Some(&Value::Null));
            assert_eq!(cached["models"]["availableModels"][0]["modelId"], model);
            json!({"reasoning_effort": "low"})
        } else {
            json!({})
        };
        let successor_session = second
            .start_or_resume_session(
                Some(&session_id),
                capabilities,
                source,
                model,
                &second_options,
                &BTreeMap::new(),
            )
            .await
            .unwrap();
        assert_eq!(successor_session, session_id);
        assert!(second.verification_evidence().await.is_some());
        assert_eq!(
            second.observed_model_id().await.as_deref(),
            Some(if explicit_model.is_some() {
                "glm-5.4"
            } else {
                "trae-default"
            })
        );
        second.start_prompt("delivery-two", "two").await.unwrap();
        receive_through_prompt_completion(&mut receiver).await;
        adapter.complete_agent_run("agent-run-two", 1).await;
        fleet.invalidate_adapter(AdapterKind::TraeCnCli).await;

        // Catalog observations are optional background work and may finish after
        // prompt completion. Observe their actual invocations before asserting.
        let expected_observations = if explicit_model.is_some() { 1 } else { 2 };
        let invocations = catalog_invocations(expected_observations).await;
        assert_eq!(
            invocations
                .lines()
                .filter(|line| line.ends_with("acp serve"))
                .count(),
            1
        );
        assert_eq!(
            invocations
                .lines()
                .filter(|line| line.ends_with("models --json"))
                .count(),
            expected_observations
        );
        let requests = std::fs::read_to_string(&protocol_log).unwrap();
        let actual = requests
            .lines()
            .map(|line| {
                let request: Value = serde_json::from_str(line).unwrap();
                match request["method"].as_str() {
                    Some("session/set_model" | "session/set_config_option") => {
                        json!([request["method"], request["params"]])
                    }
                    _ => request["method"].clone(),
                }
            })
            .collect::<Vec<_>>();
        let mut expected = vec![json!("initialize"), json!("session/new")];
        if explicit_model.is_some() {
            let selection =
                json!(["session/set_model", {"sessionId": "session-warm", "modelId": model}]);
            expected.extend([
                selection.clone(),
                json!("session/prompt"),
                selection,
                json!(["session/set_config_option", {
                    "sessionId": "session-warm", "configId": "reasoning_effort", "type": "select", "value": "low"
                }]),
                json!("session/prompt"),
            ]);
        } else {
            expected.extend([json!("session/prompt"), json!("session/prompt")]);
        }
        assert_eq!(actual, expected, "{source}: {model}");
        let cold_error = adapter
            .ensure_agent_run_runtime(
                "agent-run-cold-rejected",
                1,
                "camp-one",
                "agent-one",
                "fixture-binding",
                &workspace,
                PermissionSemantics::RuntimeManagedV2,
                &frozen,
                &warm_factory,
                &BTreeMap::new(),
                "sha256:mcp",
                &attachment_root,
                &Some("sha256:compatibility".to_owned()),
                None,
                |_| std::future::ready(Err(anyhow::anyhow!("cold entry unavailable"))),
            )
            .await
            .err()
            .expect("cold validation failure must reject spawn");
        assert!(format!("{cold_error:#}").contains("cold entry unavailable"));
        fleet.shutdown_all().await;
        std::fs::remove_dir_all(root).unwrap();
    }

    #[tokio::test]
    async fn kimi_completed_run_keeps_the_warm_session_and_idle_compaction_observer() {
        let root =
            std::env::temp_dir().join(format!("rovai-kimi-warm-lru-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let executable = root.join("kimi");
        let protocol_log = root.join("protocol.jsonl");
        let invocation_log = root.join("invocations");
        let home_log = root.join("homes");
        let emit_completion = root.join("emit-compaction-completion");
        make_executable(
            &executable,
            &format!(
                r#"#!/bin/sh
printf '%s\n' "$*" >> '{}'
printf '%s\n' "${{KIMI_CODE_HOME-__UNSET__}}" >> '{}'
IFS= read -r initialize || exit 1
printf '%s\n' "$initialize" >> '{}'
printf '%s\n' '{{"jsonrpc":"2.0","id":1,"result":{{"protocolVersion":1,"agentCapabilities":{{"loadSession":true,"sessionCapabilities":{{"resume":{{}}}}}}}}}}'
IFS= read -r session_new || exit 1
printf '%s\n' "$session_new" >> '{}'
printf '%s\n' '{{"jsonrpc":"2.0","id":2,"result":{{"sessionId":"session-kimi-warm","configOptions":[{{"id":"model","currentValue":"runtime_default","options":[{{"value":"runtime_default","name":"Runtime Default"}}]}},{{"id":"mode","currentValue":"default","options":[{{"value":"default","name":"Default"}}]}}]}}}}'
IFS= read -r mode_one || exit 1
printf '%s\n' "$mode_one" >> '{}'
printf '%s\n' '{{"jsonrpc":"2.0","id":3,"result":null}}'
while [ ! -f '{}' ]; do sleep 0.01; done
printf '%s\n' '{{"jsonrpc":"2.0","method":"session/update","params":{{"sessionId":"session-kimi-warm","update":{{"sessionUpdate":"agent_message_chunk","content":{{"type":"text","text":"Compaction completed.\n- Messages compacted: 12\n- Tokens before: 34,567\n- Tokens after: 8,901"}}}}}}}}'
IFS= read -r mode_two || exit 1
printf '%s\n' "$mode_two" >> '{}'
printf '%s\n' '{{"jsonrpc":"2.0","id":4,"result":null}}'
while IFS= read -r ignored; do :; done
"#,
                invocation_log.display(),
                home_log.display(),
                protocol_log.display(),
                protocol_log.display(),
                protocol_log.display(),
                emit_completion.display(),
                protocol_log.display(),
            ),
        );
        let builtin_tools = exact_builtin_tool_factory(&root);
        let frozen = frozen_kimi_runtime(&executable);
        let workspace = AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().to_string());
        let attachment_root = exact_attachment_root(&root);
        let external_mcp_servers = BTreeMap::from([(
            "rovai-test".to_string(),
            McpServerDefinition::Stdio {
                command: "/usr/bin/printf".to_string(),
                args: vec!["mcp".to_string()],
                cwd: Some(root.to_string_lossy().to_string()),
                env: BTreeMap::new(),
            },
        )]);
        let (incoming, mut receiver) = mpsc::unbounded_channel();
        let fleet = Arc::new(AgentRuntimeFleetManager::new(
            AgentRuntimeFleetConfig::default(),
        ));
        let private_runtime_dir = root.join("private");
        let adapter = AcpCliRuntimeAdapter::new(
            AdapterKind::KimiCodeCli,
            incoming,
            private_runtime_dir.clone(),
            fleet.clone(),
            CompactionDetectorPolicy::BestEffort,
        )
        .unwrap();

        let first = adapter
            .ensure_agent_run_runtime(
                "agent-run-one",
                1,
                "camp-one",
                "agent-one",
                "fixture-binding",
                &workspace,
                PermissionSemantics::RuntimeManagedV2,
                &frozen,
                &builtin_tools,
                &external_mcp_servers,
                "sha256:mcp",
                &attachment_root,
                &Some("sha256:compatibility".to_owned()),
                None,
                |runtime| std::future::ready(Ok(runtime)),
            )
            .await
            .unwrap();
        let first_host = first.host_instance_id().to_string();
        let session_id = first
            .start_or_resume_session(
                None,
                AcpSessionCapabilities {
                    can_resume: true,
                    can_load_history: true,
                },
                "runtime_default",
                "runtime_default",
                &json!({}),
                &external_mcp_servers,
            )
            .await
            .unwrap();
        first
            .install_compaction_observer(CompactionObserverLease {
                id: "observer-kimi-warm".to_string(),
                conversation_id: "conversation-kimi-warm".to_string(),
                adapter_installation_id: frozen.installation_id.clone(),
                adapter_kind: AdapterKind::KimiCodeCli,
                host_instance_id: first.host_instance_id().to_string(),
                relay_process_id: "relay-kimi-warm".to_string(),
                native_session_id: session_id.clone(),
                native_binding_id: "binding-kimi-warm".to_string(),
                native_binding_generation: 1,
                detector_policy_epoch: 1,
            })
            .await
            .unwrap();
        adapter.complete_agent_run("agent-run-one", 1).await;
        std::fs::write(&emit_completion, b"ready").unwrap();
        let observation = tokio::time::timeout(Duration::from_secs(2), receiver.recv())
            .await
            .expect("detached warm Kimi completion observation timed out")
            .expect("detached warm Kimi completion observation missing");
        assert!(matches!(
            observation,
            AcpIncoming::CompactionObservation {
                adapter_kind: AdapterKind::KimiCodeCli,
                observer_lease_id,
                native_session_id,
                source_signal,
                admission_point,
                display_agent_run_id,
                display_execution_epoch,
                ..
            } if observer_lease_id == "observer-kimi-warm"
                && native_session_id == session_id
                && source_signal == "kimi.acp.compaction.completed_text.v1"
                && admission_point == "completed"
                && display_agent_run_id.is_none()
                && display_execution_epoch.is_none()
        ));

        let mut next_frozen = frozen.clone();
        next_frozen.permissions.values = json!({"permission_mode": "plan"});
        let second = adapter
            .ensure_agent_run_runtime(
                "agent-run-two",
                1,
                "camp-one",
                "agent-one",
                "fixture-binding",
                &workspace,
                PermissionSemantics::RuntimeManagedV2,
                &next_frozen,
                &builtin_tools,
                &external_mcp_servers,
                "sha256:mcp",
                &attachment_root,
                &Some("sha256:compatibility".to_owned()),
                None,
                |runtime| std::future::ready(Ok(runtime)),
            )
            .await
            .unwrap();
        assert_eq!(second.host_instance_id(), first_host);
        let successor_session = second
            .start_or_resume_session(
                Some(&session_id),
                AcpSessionCapabilities {
                    can_resume: true,
                    can_load_history: true,
                },
                "runtime_default",
                "runtime_default",
                &json!({}),
                &external_mcp_servers,
            )
            .await
            .unwrap();
        assert_eq!(successor_session, session_id);
        assert!(second.verification_evidence().await.is_some());
        adapter.complete_agent_run("agent-run-two", 1).await;
        fleet.shutdown_all().await;

        let invocations = std::fs::read_to_string(&invocation_log).unwrap();
        assert_eq!(invocations.lines().count(), 1);
        let homes = std::fs::read_to_string(&home_log).unwrap();
        let inherited_kimi_home = std::env::var_os("KIMI_CODE_HOME")
            .map(|value| value.to_string_lossy().into_owned())
            .unwrap_or_else(|| "__UNSET__".to_string());
        assert_eq!(
            homes.lines().collect::<Vec<_>>(),
            [inherited_kimi_home.as_str()]
        );
        let protocol = std::fs::read_to_string(&protocol_log).unwrap();
        assert_eq!(protocol.matches("\"method\":\"session/new\"").count(), 1);
        assert_eq!(
            protocol
                .matches("\"method\":\"session/set_config_option\"")
                .count(),
            2
        );
        let modes = protocol
            .lines()
            .filter_map(|line| serde_json::from_str::<Value>(line).ok())
            .filter(|message| message["method"] == "session/set_config_option")
            .map(|message| message["params"]["value"].clone())
            .collect::<Vec<_>>();
        assert_eq!(modes, vec![json!("default"), json!("plan")]);
        assert!(!protocol.contains("\"method\":\"session/load\""));
        assert!(!protocol.contains("\"method\":\"session/resume\""));
        assert!(!private_runtime_dir.join("home").exists());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[tokio::test]
    async fn kimi_active_prompt_compaction_is_observed_without_polluting_public_text() {
        let root = std::env::temp_dir().join(format!(
            "rovai-kimi-active-prompt-compaction-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&root).unwrap();
        let executable = root.join("kimi");
        make_executable(
            &executable,
            r#"#!/bin/sh
IFS= read -r initialize || exit 1
printf '%s\n' '{"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"agentCapabilities":{}}}'
IFS= read -r session_new || exit 1
printf '%s\n' '{"jsonrpc":"2.0","id":2,"result":{"sessionId":"session-kimi-active","configOptions":[{"id":"mode","currentValue":"default","options":[{"value":"default","name":"Default"}]}]}}'
IFS= read -r mode || exit 1
printf '%s\n' '{"jsonrpc":"2.0","id":3,"result":null}'
IFS= read -r prompt || exit 1
printf '%s\n' '{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"session-kimi-active","update":{"sessionUpdate":"agent_message_chunk","content":{"type":"text","text":"Compacting conversation context…"}}}}'
printf '%s\n' '{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"session-kimi-active","update":{"sessionUpdate":"agent_message_chunk","content":{"type":"text","text":"Compaction is blocked by the current turn; retry when the turn is idle."}}}}'
printf '%s\n' '{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"session-kimi-active","update":{"sessionUpdate":"agent_message_chunk","content":{"type":"text","text":"Compaction completed.\n- Messages compacted: 12\n- Tokens before: 34,567\n- Tokens after: 8,901"}}}}'
printf '%s\n' '{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"session-kimi-active","update":{"sessionUpdate":"agent_message_chunk","content":{"type":"text","text":"The compact implementation is complete."}}}}'
printf '%s\n' '{"jsonrpc":"2.0","id":4,"result":{"stopReason":"end_turn"}}'
while IFS= read -r ignored; do :; done
"#,
        );

        let frozen = frozen_kimi_runtime(&executable);
        let workspace = AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().to_string());
        let (incoming, mut receiver) = mpsc::unbounded_channel();
        let builtin_tools = exact_builtin_tools(&root);
        let host = AcpHost::spawn(
            &root,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &frozen,
            incoming,
            Some(builtin_tools),
            CompactionDetectorPolicy::BestEffort,
            true,
            &BTreeMap::new(),
            &root.join("private"),
            None,
            None,
        )
        .await
        .unwrap();
        let runtime = AcpRuntime::from_test_host(
            AcpRuntimeOwner {
                agent_run_id: "run-kimi-active-compaction".to_string(),
                execution_epoch: 1,
            },
            host.clone(),
            "sha256:compatibility".to_owned(),
            "sha256:mcp".to_string(),
            root.clone(),
            Some(exact_attachment_root(&root)),
            "runtime_managed".to_string(),
            AcpSessionPermissions {
                session_mode: None,
                mode: Some("default".to_string()),
                ..Default::default()
            },
            None,
        );
        let session_id = runtime
            .start_or_resume_session(
                None,
                AcpSessionCapabilities::default(),
                "runtime_default",
                "runtime_default",
                &json!({}),
                &BTreeMap::new(),
            )
            .await
            .unwrap();
        runtime
            .install_compaction_observer(CompactionObserverLease {
                id: "observer-kimi-active".to_string(),
                conversation_id: "conversation-kimi-active".to_string(),
                adapter_installation_id: frozen.installation_id.clone(),
                adapter_kind: AdapterKind::KimiCodeCli,
                host_instance_id: runtime.host_instance_id().to_string(),
                relay_process_id: "relay-kimi-active".to_string(),
                native_session_id: session_id.clone(),
                native_binding_id: "binding-kimi-active".to_string(),
                native_binding_generation: 1,
                detector_policy_epoch: 1,
            })
            .await
            .unwrap();

        let prompt_id = runtime
            .start_prompt("delivery-kimi-active", "continue")
            .await
            .unwrap();
        let mut observation_count = 0;
        let mut forwarded_chunks = Vec::new();
        loop {
            let incoming = tokio::time::timeout(Duration::from_secs(2), receiver.recv())
                .await
                .expect("Kimi active compaction fixture timed out")
                .expect("Kimi active compaction fixture stopped early");
            match incoming {
                AcpIncoming::CompactionObservation {
                    adapter_kind: AdapterKind::KimiCodeCli,
                    observer_lease_id,
                    native_session_id,
                    source_signal,
                    admission_point,
                    display_agent_run_id,
                    display_execution_epoch,
                    display_event,
                    ..
                } => {
                    assert_eq!(observer_lease_id, "observer-kimi-active");
                    assert_eq!(native_session_id, session_id);
                    assert_eq!(source_signal, "kimi.acp.compaction.completed_text.v1");
                    assert_eq!(admission_point, "completed");
                    assert_eq!(
                        display_agent_run_id.as_deref(),
                        Some("run-kimi-active-compaction")
                    );
                    assert_eq!(display_execution_epoch, Some(1));
                    assert_eq!(
                        display_event
                            .as_ref()
                            .and_then(|event| event.tokens.as_ref())
                            .and_then(|tokens| tokens.before),
                        Some(34_567)
                    );
                    observation_count += 1;
                }
                AcpIncoming::Message {
                    native_prompt_id,
                    message,
                    ..
                } => {
                    let method = message.get("method").and_then(Value::as_str).unwrap_or("");
                    if method == "rovai/acp_prompt_completed" {
                        break;
                    }
                    if method == "session/update" {
                        if let Some(text) = message
                            .pointer("/params/update/content/text")
                            .and_then(Value::as_str)
                        {
                            forwarded_chunks.push(text.to_string());
                        }
                        runtime
                            .observe_message(
                                &native_prompt_id,
                                method,
                                message.get("params").unwrap_or(&Value::Null),
                            )
                            .await
                            .unwrap();
                    }
                }
                AcpIncoming::InputAccepted { .. } => {}
                other => panic!("unexpected Kimi active compaction event: {other:?}"),
            }
        }

        assert_eq!(observation_count, 1);
        assert_eq!(
            forwarded_chunks,
            ["The compact implementation is complete."]
        );
        assert_eq!(
            runtime
                .prompt_output(&prompt_id)
                .await
                .final_message
                .as_deref(),
            Some("The compact implementation is complete.")
        );
        assert_eq!(
            runtime
                .missing_send_recovery_candidate(&prompt_id)
                .await
                .as_deref(),
            Some("The compact implementation is complete.")
        );
        assert!(!host.protocol_violated.load(Ordering::Acquire));

        host.shutdown().await;
        std::fs::remove_dir_all(root).unwrap();
    }

    #[tokio::test]
    async fn final_agent_message_uses_complete_assistant_suffix_after_last_tool_activity() {
        let root = std::env::temp_dir().join(format!(
            "rovai-acp-final-assistant-suffix-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&root).unwrap();
        let executable = root.join("traecli");
        make_executable(
            &executable,
            r#"#!/bin/sh
IFS= read -r initialize || exit 1
printf '%s\n' '{"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"agentCapabilities":{}}}'
while IFS= read -r ignored; do :; done
"#,
        );
        let frozen = frozen_trae_runtime(&executable);
        let workspace = AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().to_string());
        let (incoming, _receiver) = mpsc::unbounded_channel();
        let host = AcpHost::spawn(
            &root,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &frozen,
            incoming,
            Some(exact_builtin_tools(&root)),
            CompactionDetectorPolicy::Disabled,
            true,
            &BTreeMap::new(),
            &root.join("private"),
            None,
            None,
        )
        .await
        .unwrap();
        let runtime = AcpRuntime::from_test_host(
            AcpRuntimeOwner {
                agent_run_id: "run-final-assistant-suffix".to_string(),
                execution_epoch: 1,
            },
            host.clone(),
            "sha256:compatibility".to_owned(),
            "sha256:mcp".to_string(),
            root.clone(),
            Some(exact_attachment_root(&root)),
            "runtime_managed".to_string(),
            AcpSessionPermissions::default(),
            None,
        );
        let prompt_id = "prompt-final-assistant-suffix";
        *runtime.active_observation.lock().await = Some(AcpPromptObservation::new(
            prompt_id.to_string(),
            "delivery-final-assistant-suffix".to_string(),
        ));

        runtime
            .observe_message(
                prompt_id,
                "session/update",
                &json!({
                    "update": {
                        "sessionUpdate": "agent_message_chunk",
                        "messageId": "process-message",
                        "content": {"type": "text", "text": "I will inspect the send path."}
                    }
                }),
            )
            .await
            .unwrap();
        runtime
            .observe_message(
                prompt_id,
                "session/update",
                &json!({
                    "update": {
                        "sessionUpdate": "tool_call",
                        "toolCallId": "tool-read",
                        "kind": "read",
                        "status": "in_progress"
                    }
                }),
            )
            .await
            .unwrap();
        for text in ["The core issue is ", "the final-output source."] {
            runtime
                .observe_message(
                    prompt_id,
                    "session/update",
                    &json!({
                        "update": {
                            "sessionUpdate": "agent_message_chunk",
                            "messageId": "final-message",
                            "content": {"type": "text", "text": text}
                        }
                    }),
                )
                .await
                .unwrap();
        }

        assert_eq!(
            runtime
                .missing_send_recovery_candidate(prompt_id)
                .await
                .as_deref(),
            Some("The core issue is the final-output source.")
        );
        assert_eq!(
            runtime
                .prompt_output(prompt_id)
                .await
                .final_message
                .as_deref(),
            Some("The core issue is the final-output source.")
        );
        assert!(
            !runtime
                .active_observation
                .lock()
                .await
                .as_ref()
                .unwrap()
                .observed_tools
                .is_empty()
        );
        runtime.observe_message(prompt_id, "session/update", &json!({"update":{
            "sessionUpdate":"tool_call_update", "toolCallId":"tool-read", "status":"completed"
        }})).await.unwrap();
        assert!(
            runtime
                .active_observation
                .lock()
                .await
                .as_ref()
                .unwrap()
                .observed_tools
                .is_empty()
        );
        assert!(
            runtime
                .prompt_output("stale-prompt")
                .await
                .final_message
                .is_none()
        );
        runtime
            .observe_message(
                prompt_id,
                "session/request_permission",
                &json!({
                    "options":[{"optionId":"questionnaire:ask-1:red","kind":"allow_once"}]
                }),
            )
            .await
            .unwrap();
        assert!(
            runtime
                .prompt_output(prompt_id)
                .await
                .final_message
                .is_none()
        );
        runtime
            .observe_message(
                prompt_id,
                "session/update",
                &json!({"update": {
                    "sessionUpdate":"agent_message_chunk", "messageId":"after-question",
                    "content":{"type":"text","text":"Waiting for your answer."}
                }}),
            )
            .await
            .unwrap();
        assert_eq!(
            runtime
                .prompt_output(prompt_id)
                .await
                .final_message
                .as_deref(),
            Some("Waiting for your answer.")
        );

        host.shutdown().await;
        std::fs::remove_dir_all(root).unwrap();
    }

    #[tokio::test]
    async fn leader_exit_reaps_inherited_pipes_and_preserves_buffered_response() {
        for completed in [false, true] {
            let root = std::env::temp_dir()
                .join(format!("rovai-acp-leader-exit-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(&root).unwrap();
            let executable = root.join("agent");
            let late = root.join("late");
            let started = root.join("started");
            make_executable(
                &executable,
                &format!(
                    r#"#!/bin/sh
IFS= read -r initialize || exit 1
printf '%s\n' '{{"jsonrpc":"2.0","id":1,"result":{{"protocolVersion":1}}}}'
IFS= read -r request || exit 1
(sleep 3; printf late > '{}') &
printf ready > '{}'
{}
while IFS= read -r ignored; do :; done
"#,
                    late.display(),
                    started.display(),
                    if completed {
                        "printf '%s\\n' '{\"jsonrpc\":\"2.0\",\"id\":2,\"result\":{\"terminal\":true}}'\nexit 0"
                    } else {
                        ""
                    }
                ),
            );
            let workspace =
                AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().into_owned());
            let (incoming, mut receiver) = mpsc::unbounded_channel();
            let host = AcpHost::spawn(
                &root,
                &workspace,
                PermissionSemantics::RuntimeManagedV2,
                &frozen_trae_runtime(&executable),
                incoming,
                Some(exact_builtin_tools(&root)),
                CompactionDetectorPolicy::Disabled,
                true,
                &BTreeMap::new(),
                &root.join("private"),
                None,
                None,
            )
            .await
            .unwrap();
            let owner = AcpRuntimeOwner {
                agent_run_id: "leader-exit-run".into(),
                execution_epoch: 1,
            };
            host.bind_session("leader-exit-session", &owner, AcpSessionPhase::Ready)
                .await
                .unwrap();
            let pid = host.pid().unwrap();
            let caller = host.clone();
            let pending =
                tokio::spawn(async move { caller.rpc("fixture/request", json!({})).await });
            timeout(Duration::from_secs(2), async {
                while !started.is_file() {
                    tokio::time::sleep(Duration::from_millis(10)).await;
                }
            })
            .await
            .unwrap();
            if !completed {
                // This exact PID is the child just created by this test. Kill
                // only the leader so its tool retains the inherited pipes.
                assert_eq!(unsafe { libc::kill(pid as i32, libc::SIGKILL) }, 0);
            }
            let response = timeout(Duration::from_secs(2), pending)
                .await
                .unwrap()
                .unwrap();
            if completed {
                assert_eq!(response.unwrap()["terminal"], true);
            } else {
                assert!(response.unwrap_err().to_string().contains("Host exited"));
            }
            // stderr/cleanup diagnostics may race with the exit notification;
            // they are not terminal events and do not own the Run outcome.
            let exited = timeout(Duration::from_secs(2), async {
                loop {
                    let event = receiver.recv().await.unwrap();
                    if !matches!(event, AcpIncoming::HostDiagnostic { .. }) {
                        break event;
                    }
                }
            })
            .await
            .unwrap();
            assert!(
                matches!(&exited, AcpIncoming::Exited { agent_run_id, execution_epoch: 1, .. } if agent_run_id == &owner.agent_run_id),
                "expected exact owner exit, got {exited:?}"
            );
            assert!(!host.is_alive());
            tokio::time::sleep(Duration::from_millis(3200)).await;
            assert!(
                !late.exists(),
                "child must not write after the leader exited"
            );
            while let Ok(event) = receiver.try_recv() {
                assert!(
                    matches!(event, AcpIncoming::HostDiagnostic { .. }),
                    "reader and exit watcher must notify once: {event:?}"
                );
            }
            host.shutdown().await;
            std::fs::remove_dir_all(root).unwrap();
        }
    }

    #[test]
    fn completed_run_disposition_preserves_adapter_reuse_evidence() {
        assert_eq!(
            completed_run_release_disposition(AdapterKind::KiroCli),
            FleetReleaseDisposition::Stop
        );
        assert_eq!(
            completed_run_release_disposition(AdapterKind::CursorAgent),
            FleetReleaseDisposition::Stop
        );
        for adapter_kind in [
            AdapterKind::OpencodeCli,
            AdapterKind::CopilotCli,
            AdapterKind::QoderCli,
            AdapterKind::CodebuddyCli,
            AdapterKind::QwenCode,
            AdapterKind::TraeCnCli,
            AdapterKind::KimiCodeCli,
            AdapterKind::GrokBuild,
        ] {
            assert_eq!(
                completed_run_release_disposition(adapter_kind),
                FleetReleaseDisposition::Reusable,
                "{} should retain normal warm-Host reuse",
                adapter_kind.as_str()
            );
        }
    }

    #[test]
    fn assistant_suffix_collector_uses_the_latest_identified_message() {
        let mut collector = AcpAssistantSuffixCollector::default();
        collector.observe_assistant_chunk(Some("message-1"), "draft ");
        collector.observe_assistant_chunk(Some("message-1"), "continued");
        assert_eq!(collector.candidate().as_deref(), Some("draft continued"));

        collector.observe_assistant_chunk(Some("message-2"), "final ");
        collector.observe_assistant_chunk(Some("message-2"), "answer");
        assert_eq!(collector.candidate().as_deref(), Some("final answer"));
    }

    #[test]
    fn assistant_suffix_collector_preserves_provider_text_without_cleanup() {
        let mut collector = AcpAssistantSuffixCollector::default();
        collector.observe_assistant_chunk(
            Some("message-1"),
            "<think>provider reasoning</think>\nPUBLIC",
        );
        assert_eq!(
            collector.candidate().as_deref(),
            Some("<think>provider reasoning</think>\nPUBLIC")
        );
    }

    #[test]
    fn assistant_suffix_collector_fails_closed_on_anonymous_identity_mix() {
        let mut collector = AcpAssistantSuffixCollector::default();
        collector.observe_assistant_chunk(None, "anonymous ");
        collector.observe_assistant_chunk(None, "suffix");
        assert_eq!(collector.candidate().as_deref(), Some("anonymous suffix"));

        collector.observe_assistant_chunk(Some("message-1"), "identified");
        assert!(collector.candidate().is_none());
        collector.observe_assistant_chunk(Some("message-2"), "still ambiguous");
        assert!(collector.candidate().is_none());
    }

    #[test]
    fn assistant_suffix_collector_exposes_only_text_after_last_tool_activity() {
        let mut collector = AcpAssistantSuffixCollector::default();
        collector.observe_assistant_chunk(Some("message-1"), "before tool");
        collector.observe_tool_activity();
        assert!(collector.candidate().is_none());

        collector.observe_assistant_chunk(Some("message-2"), "after tool final");
        assert_eq!(collector.candidate().as_deref(), Some("after tool final"));

        collector.observe_tool_activity();
        assert!(collector.candidate().is_none());
        collector.observe_assistant_chunk(None, "fresh anonymous final");
        assert_eq!(
            collector.candidate().as_deref(),
            Some("fresh anonymous final")
        );
    }

    #[test]
    fn acp_compaction_detectors_admit_only_runtime_completion_signals() {
        let native = json!({"method": "session/update", "params": {
            "sessionId": "root", "update": {"sessionUpdate": "session_info_update",
                "_meta": {"opencode/compaction": {"status": "completed", "messageId": "compaction-1", "reason": "auto"}}}}});
        let signal = detect_acp_compaction_signal(
            AdapterKind::OpencodeCli,
            &native,
            AcpCompactionSignalSurface::SessionMetadata,
        )
        .unwrap();
        assert_eq!(signal.source_signal, "opencode.acp.compaction.completed.v2");
        assert_eq!(
            signal.runtime_occurrence_id.as_deref(),
            Some("compaction-1")
        );
        for status in ["started", "failed", "cancelled"] {
            let mut frame = native.clone();
            frame["params"]["update"]["_meta"]["opencode/compaction"]["status"] = json!(status);
            assert!(
                detect_acp_compaction_signal(
                    AdapterKind::OpencodeCli,
                    &frame,
                    AcpCompactionSignalSurface::SessionMetadata
                )
                .is_none()
            );
        }
        for marker in [
            json!({"opencode/child-session": {"sessionId": "child"}}),
            json!({"replay": true}),
        ] {
            let mut frame = native.clone();
            frame["params"]["_meta"] = marker;
            assert!(
                detect_acp_compaction_signal(
                    AdapterKind::OpencodeCli,
                    &frame,
                    AcpCompactionSignalSurface::SessionMetadata
                )
                .is_none()
            );
        }
        let mut missing_id = native;
        missing_id["params"]["update"]["_meta"]["opencode/compaction"]["messageId"] = Value::Null;
        assert!(
            detect_acp_compaction_signal(
                AdapterKind::OpencodeCli,
                &missing_id,
                AcpCompactionSignalSurface::SessionMetadata
            )
            .is_none()
        );
        assert!(
            detect_acp_compaction_signal(
                AdapterKind::OpencodeCli,
                &json!({
                    "method": "session.compacted",
                    "params": {"sessionId": "session-1"}
                }),
                AcpCompactionSignalSurface::ActivePrompt,
            )
            .is_none(),
            "V1's internal event name is not a native ACP completion notification"
        );

        let kiro_completed = json!({
            "method": "_kiro.dev/compaction/status",
            "params": {
                "sessionId": "session-2",
                "status": {"type": "completed"},
                "summary": "explicit Kiro summary"
            }
        });
        let kiro = detect_acp_compaction_signal(
            AdapterKind::KiroCli,
            &kiro_completed,
            AcpCompactionSignalSurface::SessionMetadata,
        )
        .expect("Kiro completed status should be detected");
        assert_eq!(kiro.admission_point, "completed");
        let kiro_display =
            acp_compaction_display_event(AdapterKind::KiroCli, "kiro-display-1", &kiro_completed)
                .unwrap();
        assert_eq!(
            kiro_display.summary_text.as_deref(),
            Some("explicit Kiro summary")
        );
        assert!(
            detect_acp_compaction_signal(
                AdapterKind::KiroCli,
                &json!({
                    "method": "_kiro.dev/compaction/status",
                    "params": {"sessionId": "session-2", "status": {"type": "started"}}
                }),
                AcpCompactionSignalSurface::SessionMetadata,
            )
            .is_none()
        );

        let grok_completed = json!({
            "jsonrpc": "2.0",
            "method": "_x.ai/session_notification",
            "params": {
                "sessionId": "session-grok",
                "_meta": {
                    "eventId": "session-grok:42",
                    "agentTimestampMs": 1_787_579_334_000_i64
                },
                "update": {
                    "sessionUpdate": "auto_compact_completed",
                    "tokens_before": 12_345,
                    "tokens_after": 6_789,
                    "elapsed_ms": 123,
                    "summary_preview": "must not participate in signal admission"
                }
            }
        });
        let grok = detect_acp_compaction_signal(
            AdapterKind::GrokBuild,
            &grok_completed,
            AcpCompactionSignalSurface::SessionMetadata,
        )
        .expect("Grok's exact structured completion should be detected");
        assert_eq!(grok.source_signal, "grok.acp.auto_compact_completed.v1");
        assert_eq!(grok.admission_point, "completed");
        assert_eq!(
            grok.runtime_occurrence_id.as_deref(),
            Some("session-grok:42")
        );
        let grok_display =
            acp_compaction_display_event(AdapterKind::GrokBuild, "grok-display-1", &grok_completed)
                .unwrap();
        assert_eq!(grok_display.tokens.as_ref().unwrap().before, Some(12_345));
        assert_eq!(grok_display.tokens.as_ref().unwrap().after, Some(6_789));
        assert_eq!(grok_display.elapsed_ms, Some(123));
        assert!(grok_display.summary_text.is_none());
        assert!(is_idle_session_metadata(
            AdapterKind::GrokBuild,
            &grok_completed
        ));
        assert!(
            detect_acp_compaction_signal(
                AdapterKind::GrokBuild,
                &grok_completed,
                AcpCompactionSignalSurface::ActivePrompt,
            )
            .is_none(),
            "Grok completion must be consumed as private Session metadata"
        );

        let grok_malformed = [
            {
                let mut value = grok_completed.clone();
                value["id"] = json!(7);
                value
            },
            {
                let mut value = grok_completed.clone();
                value["method"] = json!("x.ai/session_notification");
                value
            },
            {
                let mut value = grok_completed.clone();
                value["params"]["method"] = json!("x.ai/session_notification");
                value["params"]["params"] = value["params"].clone();
                value["params"].as_object_mut().unwrap().remove("sessionId");
                value["params"].as_object_mut().unwrap().remove("_meta");
                value["params"].as_object_mut().unwrap().remove("update");
                value
            },
            {
                let mut value = grok_completed.clone();
                value["params"]["update"]["sessionUpdate"] = json!("auto_compact_started");
                value
            },
            {
                let mut value = grok_completed.clone();
                value["params"]["sessionId"] = json!("");
                value
            },
            {
                let mut value = grok_completed.clone();
                value["params"]["_meta"]
                    .as_object_mut()
                    .unwrap()
                    .remove("eventId");
                value
            },
            {
                let mut value = grok_completed.clone();
                value["params"]["_meta"]["eventId"] = json!("  ");
                value
            },
            {
                let mut value = grok_completed.clone();
                value["params"]["_meta"]["isReplay"] = json!(true);
                value
            },
            {
                let mut value = grok_completed.clone();
                value["params"]["update"]["tokens_after"] = json!(-1);
                value
            },
            {
                let mut value = grok_completed.clone();
                value["params"]["update"]["tokens_before"] = json!("12345");
                value
            },
            {
                let mut value = grok_completed.clone();
                value["params"]["update"]["elapsed_ms"] = json!(-1);
                value
            },
        ];
        for malformed in grok_malformed {
            assert!(
                detect_acp_compaction_signal(
                    AdapterKind::GrokBuild,
                    &malformed,
                    AcpCompactionSignalSurface::SessionMetadata,
                )
                .is_none(),
                "Grok compaction completion parsing must fail closed for {malformed}"
            );
        }

        let kimi_completed = json!({
            "method": "session/update",
            "params": {
                "sessionId": "session-kimi",
                "update": {
                    "sessionUpdate": "agent_message_chunk",
                    "content": {
                        "type": "text",
                        "text": "Compaction completed.\n- Messages compacted: 1,234\n- Tokens before: 12,345\n- Tokens after: 6,789"
                    }
                }
            }
        });
        let kimi = detect_acp_compaction_signal(
            AdapterKind::KimiCodeCli,
            &kimi_completed,
            AcpCompactionSignalSurface::SessionMetadata,
        )
        .expect("Kimi's exact idle completion frame should be detected");
        assert_eq!(kimi.source_signal, "kimi.acp.compaction.completed_text.v1");
        assert_eq!(kimi.admission_point, "completed");
        assert!(kimi.runtime_occurrence_id.is_none());
        let kimi_display = acp_compaction_display_event(
            AdapterKind::KimiCodeCli,
            "kimi-display-1",
            &kimi_completed,
        )
        .unwrap();
        assert_eq!(kimi_display.tokens.as_ref().unwrap().before, Some(12_345));
        assert_eq!(kimi_display.tokens.as_ref().unwrap().after, Some(6_789));
        assert_eq!(
            kimi_display.messages.as_ref().unwrap().compacted,
            Some(1_234)
        );
        assert!(is_idle_session_metadata(
            AdapterKind::KimiCodeCli,
            &kimi_completed
        ));
        assert!(!is_idle_session_metadata(
            AdapterKind::TraeCnCli,
            &kimi_completed
        ));
        assert!(
            detect_acp_compaction_signal(
                AdapterKind::KimiCodeCli,
                &kimi_completed,
                AcpCompactionSignalSurface::ActivePrompt,
            )
            .is_none(),
            "model output inside an active prompt is not Kimi lifecycle metadata"
        );

        for ordinary_or_malformed in [
            "The compact implementation is complete.",
            "Compaction completed.",
            "Compaction completed.\n- Messages compacted: 1234\n- Tokens before: 12,345\n- Tokens after: 6,789",
            "Compaction completed.\n- Messages compacted: 1,234\n- Tokens before: 12,345\n- Tokens after: 6,789\n",
        ] {
            let mut message = kimi_completed.clone();
            message["params"]["update"]["content"]["text"] =
                Value::String(ordinary_or_malformed.to_string());
            assert!(
                detect_acp_compaction_signal(
                    AdapterKind::KimiCodeCli,
                    &message,
                    AcpCompactionSignalSurface::SessionMetadata,
                )
                .is_none(),
                "Kimi compaction completion parsing must fail closed for {ordinary_or_malformed:?}"
            );
        }
    }

    #[test]
    fn kimi_prompt_compaction_lifecycle_keeps_blocked_pending_and_clears_only_on_terminal() {
        let frame = |text: &str| {
            json!({
                "method": "session/update",
                "params": {
                    "sessionId": "session-kimi",
                    "update": {
                        "sessionUpdate": "agent_message_chunk",
                        "content": {"type": "text", "text": text}
                    }
                }
            })
        };
        let started = frame("Compacting conversation context…");
        let instructed_started =
            frame("Compacting conversation context with instruction: preserve tool evidence");
        let blocked =
            frame("Compaction is blocked by the current turn; retry when the turn is idle.");
        let completed = frame(
            "Compaction completed.\n- Messages compacted: 12\n- Tokens before: 34,567\n- Tokens after: 8,901",
        );
        let cancelled = frame("Compaction cancelled.");
        let ordinary = frame("The compact implementation is complete.");
        let mut state = KimiCompactionLifecycle::Idle;

        assert!(!consume_kimi_prompt_compaction_lifecycle_frame(
            &mut state, &completed
        ));
        assert!(!consume_kimi_prompt_compaction_lifecycle_frame(
            &mut state, &ordinary
        ));
        assert_eq!(state, KimiCompactionLifecycle::Idle);

        assert!(consume_kimi_prompt_compaction_lifecycle_frame(
            &mut state, &started
        ));
        assert_eq!(state, KimiCompactionLifecycle::Pending);
        assert!(consume_kimi_prompt_compaction_lifecycle_frame(
            &mut state, &blocked
        ));
        assert_eq!(state, KimiCompactionLifecycle::Pending);
        assert!(consume_kimi_prompt_compaction_lifecycle_frame(
            &mut state, &completed
        ));
        assert_eq!(state, KimiCompactionLifecycle::Idle);

        assert!(consume_kimi_prompt_compaction_lifecycle_frame(
            &mut state,
            &instructed_started,
        ));
        assert_eq!(state, KimiCompactionLifecycle::Pending);
        assert!(consume_kimi_prompt_compaction_lifecycle_frame(
            &mut state, &cancelled
        ));
        assert_eq!(state, KimiCompactionLifecycle::Idle);
        assert!(!consume_kimi_prompt_compaction_lifecycle_frame(
            &mut state, &blocked
        ));
    }

    #[test]
    fn qwen_detector_settings_preserve_existing_user_hooks() {
        let mut settings = json!({
            "managed": true,
            "hooks": {
                "PreToolUse": [{"matcher": "write_file", "hooks": []}],
                "PostCompact": [{"matcher": "manual", "hooks": []}]
            }
        });
        append_post_compact_hook(&mut settings, "'/private/rovai' __compaction-hook")
            .expect("Rovai hook should append");
        assert_eq!(settings["managed"], true);
        assert_eq!(settings["hooks"]["PreToolUse"].as_array().unwrap().len(), 1);
        assert_eq!(
            settings["hooks"]["PostCompact"].as_array().unwrap().len(),
            2
        );
        assert_eq!(
            settings["hooks"]["PostCompact"][1]["hooks"][0]["async"],
            false
        );
        assert_eq!(settings["hooks"]["PostCompact"][1]["matcher"], "*");
    }

    #[test]
    fn hook_matcher_follows_runtime_lifecycle_contract() {
        let qoder = qoder_post_compact_hook_settings("rovai hook");
        assert_eq!(qoder["hooks"]["PostCompact"][0]["matcher"], "manual|auto");
        let codebuddy = codebuddy_compaction_hook_settings("rovai hook");
        assert_eq!(codebuddy["hooks"]["SessionStart"][0]["matcher"], "compact");
    }

    #[test]
    fn hook_relay_command_quotes_shell_metacharacters() {
        assert_eq!(
            quote_posix_shell_word("/tmp/Rovai's CLI"),
            "'/tmp/Rovai'\"'\"'s CLI'"
        );
    }

    #[test]
    fn every_acp_session_receives_exact_attachment_and_run_tmp_roots() {
        let root = Path::new("/tmp/rovai-camp-attachments/camp-id");
        let run_tmp = Path::new("/tmp/rovai-process/run-tmp");
        assert_eq!(
            session_additional_directories(Some(root), Some(run_tmp)).unwrap(),
            vec![
                root.to_string_lossy().into_owned(),
                run_tmp.to_string_lossy().into_owned(),
            ]
        );
        assert!(
            session_additional_directories(None, Some(run_tmp))
                .unwrap_err()
                .to_string()
                .contains("camp_attachment_view_runtime_unsupported")
        );
        assert!(
            session_additional_directories(Some(root), None)
                .unwrap_err()
                .to_string()
                .contains("Built-in Tool Run tmp")
        );
    }

    #[test]
    fn prompt_identity_is_unique_across_isolated_hosts() {
        assert_ne!(
            acp_prompt_id("host-a", 1),
            acp_prompt_id("host-b", 1),
            "ACP request counters restart for each Host"
        );
        assert_eq!(acp_prompt_id("host-a", 1), "acp-prompt-host-a-1");
    }

    #[test]
    fn continuation_prefers_same_host_then_resume_then_history_restore() {
        let load_only = AcpSessionCapabilities {
            can_resume: false,
            can_load_history: true,
        };
        let resume_and_load = AcpSessionCapabilities {
            can_resume: true,
            can_load_history: true,
        };
        // A retired OpenCode Host does not retire its Native Session. A cold
        // successor uses the existing restore capability with that exact ID.
        for (capabilities, expected) in [
            (resume_and_load, AcpSessionContinuation::Resume),
            (load_only, AcpSessionContinuation::HistoryRestore),
        ] {
            assert_eq!(
                select_acp_session_continuation(
                    AdapterKind::OpencodeCli,
                    false,
                    Some("opencode-steered-session"),
                    capabilities,
                ),
                expected
            );
        }

        assert_eq!(
            select_acp_session_continuation(
                AdapterKind::TraeCnCli,
                true,
                Some("session-1"),
                load_only,
            ),
            AcpSessionContinuation::ReuseSameHost
        );
        assert_eq!(
            select_acp_session_continuation(
                AdapterKind::TraeCnCli,
                false,
                Some("session-1"),
                resume_and_load,
            ),
            AcpSessionContinuation::Resume
        );
        assert_eq!(
            select_acp_session_continuation(
                AdapterKind::TraeCnCli,
                false,
                Some("session-1"),
                load_only,
            ),
            AcpSessionContinuation::HistoryRestore
        );
        assert_eq!(
            select_acp_session_continuation(
                AdapterKind::CopilotCli,
                false,
                Some("session-1"),
                load_only,
            ),
            AcpSessionContinuation::HistoryRestore
        );
        assert_eq!(
            select_acp_session_continuation(
                AdapterKind::KimiCodeCli,
                false,
                Some("session-1"),
                resume_and_load,
            ),
            AcpSessionContinuation::Resume
        );
        assert_eq!(
            select_acp_session_continuation(
                AdapterKind::KimiCodeCli,
                false,
                Some("session-1"),
                load_only,
            ),
            AcpSessionContinuation::HistoryRestore
        );
        assert_eq!(
            select_acp_session_continuation(
                AdapterKind::CommandCodeCli,
                false,
                Some("session-1"),
                load_only,
            ),
            AcpSessionContinuation::HistoryRestore
        );
        assert_eq!(
            select_acp_session_continuation(
                AdapterKind::HermesCli,
                false,
                Some("session-1"),
                load_only,
            ),
            AcpSessionContinuation::HistoryRestore
        );
        assert_eq!(
            select_acp_session_continuation(
                AdapterKind::GrokBuild,
                false,
                Some("session-1"),
                load_only,
            ),
            AcpSessionContinuation::New
        );
        assert_eq!(
            select_acp_session_continuation(
                AdapterKind::GrokBuild,
                false,
                Some("session-1"),
                resume_and_load,
            ),
            AcpSessionContinuation::Resume
        );
        assert_eq!(
            select_acp_session_continuation(AdapterKind::TraeCnCli, false, None, resume_and_load,),
            AcpSessionContinuation::New
        );
    }

    #[test]
    fn warm_compatibility_matches_process_inputs_across_acp_adapters() {
        let root =
            std::env::temp_dir().join(format!("rovai-trae-compatibility-{}", uuid::Uuid::new_v4()));
        let attachments = root.join("attachments");
        std::fs::create_dir_all(&attachments).unwrap();
        let attachment_authorization = ThreadOutputDirectory {
            camp_id: "rvcamp_01h47kvsy5fk1shh6w1g60eecf".to_string(),
            output_root: attachments,
        };
        let executable = root.join("traecli");
        make_executable(&executable, "#!/bin/sh\nexit 0\n");
        let workspace = AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().to_string());
        let frozen = frozen_trae_runtime(&executable);
        let mut hermes = frozen.clone();
        hermes.adapter_kind = AdapterKind::HermesCli;
        hermes.permissions.adapter_kind = AdapterKind::HermesCli;
        assert!(
            runtime_compatibility_digest(
                &hermes,
                &workspace,
                PermissionSemantics::RuntimeManagedV2,
                &BTreeMap::new(),
                &attachment_authorization
            )
            .unwrap()
            .is_none()
        );

        let mut opencode = frozen.clone();
        opencode.adapter_kind = AdapterKind::OpencodeCli;
        opencode.permissions.adapter_kind = AdapterKind::OpencodeCli;
        opencode.permissions.values = json!({"permission":"ask"});
        opencode.reported_version = Some("1.18.32".to_string());
        let v1 = freeze_native_session_compatibility(opencode.clone(), &workspace).unwrap();
        opencode.reported_version = Some("2.0.26".to_string());
        let v2 = freeze_native_session_compatibility(opencode.clone(), &workspace).unwrap();
        assert_ne!(
            v1.binding_compatibility_digest,
            v2.binding_compatibility_digest
        );
        assert_ne!(
            v1.native_session_compatibility_key,
            v2.native_session_compatibility_key
        );
        opencode.reported_version = Some("2.0.27".to_string());
        opencode.executable_fingerprint = "sha256:new-patch".to_string();
        opencode.installation_generation += 1;
        let patch = freeze_native_session_compatibility(opencode.clone(), &workspace).unwrap();
        assert_eq!(
            v2.binding_compatibility_digest,
            patch.binding_compatibility_digest
        );
        assert_eq!(
            v2.native_session_compatibility_key,
            patch.native_session_compatibility_key
        );
        assert_eq!(v2.host_config_digest, patch.host_config_digest);
        // Preserve the same-path patch case above, then cover a package-manager
        // link selecting a new directory without changing the Warm Host owner.
        let mut relocated = opencode.clone();
        relocated.executable_path = Path::new(&workspace.execution_root)
            .join("cellar-new/opencode")
            .to_string_lossy()
            .into_owned();
        let relocated = freeze_native_session_compatibility(relocated, &workspace).unwrap();
        assert_eq!(patch.host_config_digest, relocated.host_config_digest);
        assert_eq!(
            patch.binding_compatibility_digest,
            relocated.binding_compatibility_digest
        );
        assert_eq!(
            patch.native_session_compatibility_key,
            relocated.native_session_compatibility_key
        );
        opencode.reported_version = None;
        assert!(freeze_native_session_compatibility(opencode, &workspace).is_err());
        let first = runtime_compatibility_digest(
            &frozen,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &BTreeMap::new(),
            &attachment_authorization,
        )
        .unwrap();
        let process_input_digest = canonical_json_digest(&json!({
            "schemaVersion": 4,
            "adapterKind": frozen.adapter_kind,
            "hostConfigDigest": frozen.host_config_digest,
            "codebuddyLaunchModel": None::<&str>,
            "executionRoot": root.canonicalize().unwrap(),
            "workspace": workspace,
            "permissionSemantics": PermissionSemantics::RuntimeManagedV2,
            "builtinToolContractVersion": BUILTIN_TOOL_CONTRACT_VERSION,
            "externalMcpServers": BTreeMap::<String, McpServerDefinition>::new(),
            "attachmentOutputRoot": attachment_authorization.output_root,
        }))
        .unwrap();
        assert_eq!(first, Some(process_input_digest));

        // A process-policy upgrade replaces Copilot Hosts, without changing
        // the Native Session binding or other adapters' compatibility inputs.
        let mut copilot = frozen.clone();
        copilot.adapter_kind = AdapterKind::CopilotCli;
        copilot.permissions.adapter_kind = AdapterKind::CopilotCli;
        copilot.permissions.values = json!({"allow_all":"on"});
        let copilot_digest = runtime_compatibility_digest(
            &copilot,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &BTreeMap::new(),
            &attachment_authorization,
        )
        .unwrap();
        let mut old_inputs = json!({
            "schemaVersion":4, "adapterKind":copilot.adapter_kind,
            "hostConfigDigest":copilot.host_config_digest, "codebuddyLaunchModel":null,
            "executionRoot":root.canonicalize().unwrap(), "workspace":workspace,
            "permissionSemantics":PermissionSemantics::RuntimeManagedV2,
            "builtinToolContractVersion":BUILTIN_TOOL_CONTRACT_VERSION,
            "externalMcpServers":{}, "attachmentOutputRoot":attachment_authorization.output_root,
        });
        assert_ne!(
            copilot_digest,
            Some(canonical_json_digest(&old_inputs).unwrap())
        );
        old_inputs["nativeQuestionnairePolicy"] = json!("no-ask-user-v1");
        assert_eq!(
            copilot_digest,
            Some(canonical_json_digest(&old_inputs).unwrap())
        );
        for isolated in [false, true] {
            let mut command = Command::new(&executable);
            configure_runtime_command(
                &mut command,
                &workspace,
                PermissionSemantics::RuntimeManagedV2,
                &copilot,
                isolated,
                &BTreeMap::new(),
                &root,
                None,
                None,
                None,
            )
            .unwrap();
            let args = command.as_std().get_args().collect::<Vec<_>>();
            assert!(args.iter().any(|arg| *arg == "--no-ask-user"));
            assert_eq!(
                args.iter().any(|arg| *arg == "--available-tools="),
                isolated
            );
            assert_eq!(
                args.iter().any(|arg| *arg == "--no-custom-instructions"),
                isolated
            );
        }

        // Qwen's tool exclusion is also a Host policy, independent of the
        // Native Session binding and ordinary permission mode.
        let mut qwen = frozen.clone();
        qwen.adapter_kind = AdapterKind::QwenCode;
        qwen.permissions.adapter_kind = AdapterKind::QwenCode;
        qwen.permissions.values = json!({"approval_mode":"yolo"});
        let qwen_digest = runtime_compatibility_digest(
            &qwen,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &BTreeMap::new(),
            &attachment_authorization,
        )
        .unwrap();
        old_inputs["adapterKind"] = json!(AdapterKind::QwenCode);
        old_inputs
            .as_object_mut()
            .unwrap()
            .remove("nativeQuestionnairePolicy");
        assert_ne!(
            qwen_digest,
            Some(canonical_json_digest(&old_inputs).unwrap())
        );
        old_inputs["nativeQuestionnairePolicy"] = json!("exclude-ask-user-question-v1");
        assert_eq!(
            qwen_digest,
            Some(canonical_json_digest(&old_inputs).unwrap())
        );
        for isolated in [false, true] {
            let mut command = Command::new(&executable);
            configure_runtime_command(
                &mut command,
                &workspace,
                PermissionSemantics::RuntimeManagedV2,
                &qwen,
                isolated,
                &BTreeMap::new(),
                &root,
                None,
                None,
                None,
            )
            .unwrap();
            let args = command.as_std().get_args().collect::<Vec<_>>();
            assert!(args.iter().any(|arg| *arg == "--acp"));
            assert!(
                args.iter()
                    .any(|arg| *arg == "--exclude-tools=ask_user_question")
            );
            assert!(args.iter().any(|arg| *arg == "yolo"));
            assert!(!args.iter().any(|arg| *arg == "--available-tools="));
        }

        // Qoder disables background Agent sessions at launch, retaining the
        // existing Native Session identity and ordinary synchronous Agent tool.
        let mut qoder = frozen.clone();
        qoder.adapter_kind = AdapterKind::QoderCli;
        qoder.permissions.adapter_kind = AdapterKind::QoderCli;
        qoder.permissions.values = json!({"permission_mode":"bypass_permissions"});
        let qoder_digest = runtime_compatibility_digest(
            &qoder,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &BTreeMap::new(),
            &attachment_authorization,
        )
        .unwrap();
        let mut qoder_inputs = old_inputs.clone();
        qoder_inputs["adapterKind"] = json!(AdapterKind::QoderCli);
        qoder_inputs
            .as_object_mut()
            .unwrap()
            .remove("nativeQuestionnairePolicy");
        assert_ne!(
            qoder_digest,
            Some(canonical_json_digest(&qoder_inputs).unwrap())
        );
        qoder_inputs["nativeBackgroundPolicy"] = json!("agent-sessions-disabled-v1");
        assert_eq!(
            qoder_digest,
            Some(canonical_json_digest(&qoder_inputs).unwrap())
        );
        let unchanged = freeze_native_session_compatibility(qoder.clone(), &workspace).unwrap();
        assert_eq!(
            unchanged.binding_compatibility_digest,
            qoder.binding_compatibility_digest
        );
        assert_eq!(
            unchanged.native_session_compatibility_key,
            qoder.native_session_compatibility_key
        );
        for with_mcp in [false, true] {
            let mut command = Command::new(&executable);
            command.env("QODER_ENABLE_AGENT_SESSIONS", "1");
            command.env("PROCESS_ONLY", "preserved");
            let servers = if with_mcp {
                BTreeMap::from([(
                    "fixture".into(),
                    McpServerDefinition::StreamableHttp {
                        url: "https://mcp.invalid/example".into(),
                        headers: BTreeMap::new(),
                    },
                )])
            } else {
                BTreeMap::new()
            };
            let mcp = configure_runtime_command(
                &mut command,
                &workspace,
                PermissionSemantics::RuntimeManagedV2,
                &qoder,
                false,
                &servers,
                &root,
                None,
                None,
                None,
            )
            .unwrap();
            assert_eq!(
                mcp.is_some(),
                with_mcp,
                "policy precedes the MCP early return"
            );
            for (key, value) in [
                ("QODER_ENABLE_AGENT_SESSIONS", "0"),
                ("PROCESS_ONLY", "preserved"),
            ] {
                assert_eq!(
                    command
                        .as_std()
                        .get_envs()
                        .find(|(name, _)| *name == key)
                        .unwrap()
                        .1
                        .unwrap(),
                    value
                );
            }
        }

        // Host policy is independent of the disk program's current generation.
        // The acquired Host keeps its native Session and launch dialect.
        for (runtime, policy) in [
            (&v1, Some("deny-question-v1")),
            (&v2, Some("deny-question-v1")),
        ] {
            let digest = runtime_compatibility_digest(
                runtime,
                &workspace,
                PermissionSemantics::RuntimeManagedV2,
                &BTreeMap::new(),
                &attachment_authorization,
            )
            .unwrap();
            old_inputs["adapterKind"] = json!(AdapterKind::OpencodeCli);
            old_inputs["hostConfigDigest"] = json!(runtime.host_config_digest);
            old_inputs
                .as_object_mut()
                .unwrap()
                .remove("nativeQuestionnairePolicy");
            if let Some(policy) = policy {
                assert_ne!(digest, Some(canonical_json_digest(&old_inputs).unwrap()));
                old_inputs["nativeQuestionnairePolicy"] = json!(policy);
            }
            assert_eq!(digest, Some(canonical_json_digest(&old_inputs).unwrap()));
        }

        let mut upgraded = frozen.clone();
        upgraded.reported_version = Some("0.120.52".to_string());
        upgraded.capabilities = vec!["session.load".to_string(), "session.new".to_string()];
        upgraded.model.model_id = "GLM-5.2".to_string();
        upgraded.config_digest = "sha256:ready-snapshot".to_string();
        let ready = runtime_compatibility_digest(
            &upgraded,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &BTreeMap::new(),
            &attachment_authorization,
        )
        .unwrap();
        assert_eq!(ready, first);

        let mut changed_servers = BTreeMap::new();
        changed_servers.insert(
            "fixture".to_string(),
            McpServerDefinition::StreamableHttp {
                url: "https://mcp.invalid/example".to_string(),
                headers: BTreeMap::new(),
            },
        );

        let kimi = frozen_kimi_runtime(&executable);
        let kimi_first = runtime_compatibility_digest(
            &kimi,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &BTreeMap::new(),
            &attachment_authorization,
        )
        .unwrap();
        let kimi_changed_mcp = runtime_compatibility_digest(
            &kimi,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &changed_servers,
            &attachment_authorization,
        )
        .unwrap();
        assert_ne!(kimi_changed_mcp, kimi_first);

        let mut kimi_changed_config = kimi.clone();
        kimi_changed_config.config_digest = "sha256:kimi-changed-config".to_string();
        let kimi_changed_config = runtime_compatibility_digest(
            &kimi_changed_config,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &BTreeMap::new(),
            &attachment_authorization,
        )
        .unwrap();
        assert_eq!(kimi_changed_config, kimi_first);

        let mut kimi_changed_session_mode = kimi.clone();
        kimi_changed_session_mode.permissions.values = json!({"permission_mode": "plan"});
        let kimi_changed_session_mode = runtime_compatibility_digest(
            &kimi_changed_session_mode,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &BTreeMap::new(),
            &attachment_authorization,
        )
        .unwrap();
        assert_eq!(kimi_changed_session_mode, kimi_first);

        let mut codebuddy = frozen_kiro_runtime();
        codebuddy.adapter_kind = AdapterKind::CodebuddyCli;
        codebuddy.model.source = "runtime_default".to_string();
        let codebuddy_default = runtime_compatibility_digest(
            &codebuddy,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &BTreeMap::new(),
            &attachment_authorization,
        )
        .unwrap();
        let mut old_inputs = json!({
            "schemaVersion":4, "adapterKind":codebuddy.adapter_kind,
            "hostConfigDigest":codebuddy.host_config_digest, "codebuddyLaunchModel":null,
            "executionRoot":root.canonicalize().unwrap(), "workspace":workspace,
            "permissionSemantics":PermissionSemantics::RuntimeManagedV2,
            "builtinToolContractVersion":BUILTIN_TOOL_CONTRACT_VERSION,
            "externalMcpServers":{}, "attachmentOutputRoot":attachment_authorization.output_root,
        });
        assert_ne!(
            codebuddy_default,
            Some(canonical_json_digest(&old_inputs).unwrap())
        );
        old_inputs["nativeBackgroundPolicy"] = json!("disabled-v1");
        assert_eq!(
            codebuddy_default,
            Some(canonical_json_digest(&old_inputs).unwrap())
        );
        let unchanged = freeze_native_session_compatibility(codebuddy.clone(), &workspace).unwrap();
        assert_eq!(
            unchanged.binding_compatibility_digest,
            codebuddy.binding_compatibility_digest
        );
        assert_eq!(
            unchanged.native_session_compatibility_key,
            codebuddy.native_session_compatibility_key
        );
        codebuddy.model.source = "explicit".to_string();
        codebuddy.model.model_id = "provider:explicit-model".to_string();
        let codebuddy_explicit = runtime_compatibility_digest(
            &codebuddy,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &BTreeMap::new(),
            &attachment_authorization,
        )
        .unwrap();
        assert_ne!(codebuddy_explicit, codebuddy_default);
        codebuddy.model.options = json!({"temperature": "0.5"});
        let codebuddy_turn_option = runtime_compatibility_digest(
            &codebuddy,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &BTreeMap::new(),
            &attachment_authorization,
        )
        .unwrap();
        assert_eq!(codebuddy_turn_option, codebuddy_explicit);

        let changed_mcp = runtime_compatibility_digest(
            &upgraded,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &changed_servers,
            &attachment_authorization,
        )
        .unwrap();
        assert_ne!(changed_mcp, first);

        upgraded.host_config_digest = Some("sha256:changed-host-input".to_string());
        let changed_host = runtime_compatibility_digest(
            &upgraded,
            &workspace,
            PermissionSemantics::RuntimeManagedV2,
            &BTreeMap::new(),
            &attachment_authorization,
        )
        .unwrap();
        assert_ne!(changed_host, first);

        let history_key = freeze_native_session_compatibility(frozen.clone(), &workspace)
            .unwrap()
            .native_session_compatibility_key
            .unwrap();
        assert!(history_key.starts_with("trae-cn-cli:history-restore-v1:"));
        let same_history_key = freeze_native_session_compatibility(frozen.clone(), &workspace)
            .unwrap()
            .native_session_compatibility_key
            .unwrap();
        assert_eq!(same_history_key, history_key);

        let other_root = root.join("other-workspace");
        std::fs::create_dir_all(&other_root).unwrap();
        let other_workspace =
            AgentRunWorkspace::runtime_managed_path(other_root.to_string_lossy().to_string());
        let other_workspace_key =
            freeze_native_session_compatibility(frozen.clone(), &other_workspace)
                .unwrap()
                .native_session_compatibility_key
                .unwrap();
        assert_ne!(other_workspace_key, history_key);

        let mut changed_model = frozen.clone();
        changed_model.model.model_id = "another-model".to_string();
        let changed_model_key = freeze_native_session_compatibility(changed_model, &workspace)
            .unwrap()
            .native_session_compatibility_key
            .unwrap();
        assert_ne!(changed_model_key, history_key);

        let mut changed_permissions = frozen.clone();
        changed_permissions.permissions.values = json!({"permission_mode": "plan"});
        let changed_permissions_key =
            freeze_native_session_compatibility(changed_permissions, &workspace)
                .unwrap()
                .native_session_compatibility_key
                .unwrap();
        assert_ne!(changed_permissions_key, history_key);

        let mut changed_executable = frozen;
        changed_executable.executable_fingerprint = "sha256:changed".to_string();
        let changed_executable_key =
            freeze_native_session_compatibility(changed_executable, &workspace)
                .unwrap()
                .native_session_compatibility_key
                .unwrap();
        assert_ne!(changed_executable_key, history_key);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn grok_resume_compatibility_fences_native_binding_inputs() {
        let root = std::env::temp_dir().join(format!(
            "rovai-grok-resume-compatibility-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&root).unwrap();
        let executable = root.join("grok");
        make_executable(&executable, "#!/bin/sh\nexit 0\n");
        let workspace = AgentRunWorkspace::runtime_managed_path(root.to_string_lossy().to_string());
        let frozen = frozen_grok_runtime(&executable);
        let baseline = freeze_native_session_compatibility(frozen.clone(), &workspace)
            .unwrap()
            .native_session_compatibility_key
            .unwrap();
        assert!(baseline.starts_with("grok-build:resume-v1:"));
        assert_eq!(
            freeze_native_session_compatibility(frozen.clone(), &workspace)
                .unwrap()
                .native_session_compatibility_key
                .unwrap(),
            baseline
        );

        let mut changed_installation = frozen.clone();
        changed_installation.installation_id = "installation-grok-other".to_string();
        let mut changed_protocol = frozen.clone();
        changed_protocol.protocol_version = "acp-v2".to_string();
        let mut changed_executable = frozen.clone();
        changed_executable.executable_fingerprint = "sha256:grok-other".to_string();
        let mut changed_host = frozen.clone();
        changed_host.host_config_digest = Some("sha256:host-other".to_string());
        let mut changed_model = frozen.clone();
        changed_model.model.model_id = "grok-4.5".to_string();
        let mut changed_permissions = frozen.clone();
        changed_permissions.permissions.values = json!({"permission_mode": "default"});
        for changed in [
            changed_installation,
            changed_protocol,
            changed_executable,
            changed_host,
            changed_model,
            changed_permissions,
        ] {
            let changed_key = freeze_native_session_compatibility(changed, &workspace)
                .unwrap()
                .native_session_compatibility_key
                .unwrap();
            assert_ne!(changed_key, baseline);
        }

        let other_root = root.join("other-workspace");
        std::fs::create_dir_all(&other_root).unwrap();
        let other_workspace =
            AgentRunWorkspace::runtime_managed_path(other_root.to_string_lossy().to_string());
        assert_ne!(
            freeze_native_session_compatibility(frozen.clone(), &other_workspace)
                .unwrap()
                .native_session_compatibility_key
                .unwrap(),
            baseline
        );
        let mut read_only_workspace = workspace.clone();
        read_only_workspace.access = "read_only".to_string();
        assert_ne!(
            freeze_native_session_compatibility(frozen, &read_only_workspace)
                .unwrap()
                .native_session_compatibility_key
                .unwrap(),
            baseline
        );

        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn approval_selects_the_exact_native_option_id() {
        for (adapter, fixture) in [
            (
                AdapterKind::KimiCodeCli,
                include_str!("../tests/fixtures/runtime-questionnaire/kimi-2.1.1.json"),
            ),
            (
                AdapterKind::QwenCode,
                include_str!("../tests/fixtures/runtime-questionnaire/qwen-0.25.0.json"),
            ),
            (
                AdapterKind::HermesCli,
                include_str!("../tests/fixtures/runtime-questionnaire/hermes-0.22.4.json"),
            ),
        ] {
            let question: Value = serde_json::from_str(fixture).unwrap();
            if adapter == AdapterKind::QwenCode {
                let observed = ObservedAcpToolContext {
                    native_kind: Some("other".into()),
                    raw_input: Some(question["toolCall"]["rawInput"].clone()),
                    stable_meta: Some(question["toolCall"]["_meta"].clone()),
                    locations: None,
                };
                let mut sparse = question.clone();
                sparse["toolCall"].as_object_mut().unwrap().remove("_meta");
                assert_eq!(
                    classify_permission_request_with_context(adapter, &sparse, Some(&observed)),
                    AcpPermissionRequestKind::Questionnaire
                );
                sparse["toolCall"]["_meta"] = json!({"toolName":"write_file"});
                assert_eq!(
                    classify_permission_request_with_context(adapter, &sparse, Some(&observed)),
                    AcpPermissionRequestKind::MalformedQuestionnaire
                );
            }
            assert_eq!(
                classify_permission_request(adapter, &question),
                AcpPermissionRequestKind::Questionnaire
            );
            assert!(
                validate_permission_request_identity("questionnaire-session", &question).is_ok()
            );
            assert!(validate_permission_request_identity("another-session", &question).is_err());
            let mut malformed = question.clone();
            malformed["options"] = json!([{"optionId":"submit","kind":"allow_once"}]);
            assert_eq!(
                classify_permission_request(adapter, &malformed),
                AcpPermissionRequestKind::MalformedQuestionnaire
            );
            let mut conflicting = question.clone();
            if adapter == AdapterKind::HermesCli {
                conflicting["toolCall"]["kind"] = json!("execute");
            } else {
                conflicting["toolCall"]["_meta"] =
                    json!({"toolName":"write_file","qwenInteractionKind":"user_question"});
            }
            assert_eq!(
                classify_permission_request(adapter, &conflicting),
                AcpPermissionRequestKind::MalformedQuestionnaire
            );
            let mut questions = vec![question.clone(), malformed, conflicting];
            if adapter == AdapterKind::HermesCli {
                let mut open = question.clone();
                open["toolCall"]["rawInput"]["choices"] = json!([]);
                open["options"] = json!([question["options"].as_array().unwrap().last().unwrap()]);
                assert_eq!(
                    classify_permission_request(adapter, &open),
                    AcpPermissionRequestKind::Questionnaire
                );
                questions.push(open);
                for pointer in [
                    "/toolCall/rawInput/question",
                    "/toolCall/rawInput/choices",
                    "/options/0/optionId",
                    "/options/0/name",
                ] {
                    let mut missing = question.clone();
                    *missing.pointer_mut(pointer).unwrap() = Value::Null;
                    assert_eq!(
                        classify_permission_request(adapter, &missing),
                        AcpPermissionRequestKind::MalformedQuestionnaire
                    );
                    questions.push(missing);
                }
            }
            for params in &questions {
                for approved in [false, true] {
                    assert_eq!(
                        legacy_approval_result(adapter, params, approved).unwrap(),
                        json!({"outcome":{"outcome":"cancelled"}})
                    );
                }
                let context = InterceptedAcpActionContext {
                    adapter_kind: adapter,
                    agent_run_id: "run",
                    execution_epoch: 1,
                    expected_session_id: "questionnaire-session",
                    expected_prompt_id: "prompt",
                    execution_root: Path::new("/project"),
                    permission_semantics: PermissionSemantics::RuntimeManagedV2,
                };
                assert!(
                    intercepted_action_request(&context, json!("request"), params, None).is_err()
                );
            }
            // Neither a suggestive title nor multiple allow_once options is
            // enough to turn an ordinary command/MCP authorization into input.
            let mut ordinary = question.clone();
            ordinary["toolCall"]["title"] = json!("Question about a command");
            ordinary["toolCall"]["_meta"] = json!({"toolName":"run_shell_command"});
            ordinary["toolCall"]["toolCallId"] = json!("tc-ordinary");
            assert_eq!(
                classify_permission_request(adapter, &ordinary),
                AcpPermissionRequestKind::Execution
            );
            assert_eq!(
                legacy_approval_result(adapter, &ordinary, true).unwrap()["outcome"]["optionId"],
                question["options"][0]["optionId"]
            );
            assert_eq!(
                classify_permission_request(AdapterKind::CopilotCli, &question),
                AcpPermissionRequestKind::Execution
            );
        }
        let request = json!({
            "options": [
                {"optionId": "once", "kind": "allow_once", "name": "  Runtime Allow once  ", "label": "unused"},
                {"optionId": "always", "kind": "allow_always", "name": " ", "label": "Adapter always"},
                {"optionId": "reject", "kind": "reject_once"}
            ]
        });
        let options = permission_options(&request).expect("native options should freeze");
        assert_eq!(
            options
                .iter()
                .map(|option| (option.option_id.as_str(), option.label.as_str()))
                .collect::<Vec<_>>(),
            vec![
                ("once", "  Runtime Allow once  "),
                ("always", "Adapter always"),
                ("reject", "reject")
            ]
        );
        for option in &options {
            assert_eq!(
                option.native_response,
                approval_result(&request, &option.option_id).unwrap()
            );
        }
        assert_eq!(
            approval_result(&request, "always").expect("approval should map"),
            json!({"outcome": {"outcome": "selected", "optionId": "always"}})
        );
        assert_eq!(
            approval_result(&request, "reject").expect("denial should map"),
            json!({"outcome": {"outcome": "selected", "optionId": "reject"}})
        );
        assert_eq!(
            classify_permission_request(AdapterKind::MinimaxCodeCli, &request),
            AcpPermissionRequestKind::Execution
        );
        assert_eq!(
            legacy_approval_result(AdapterKind::MinimaxCodeCli, &request, true).unwrap(),
            approval_result(&request, "once").unwrap()
        );
        assert_eq!(
            legacy_approval_result(AdapterKind::MinimaxCodeCli, &request, false).unwrap(),
            approval_result(&request, "reject").unwrap()
        );
        // Upstream's simple-single-select fallback labels every answer allow_once.
        // Neither bypass nor a manual legacy approve/deny may choose an answer.
        for options in [
            json!([
                {"optionId":"questionnaire:ask-1:red","kind":"allow_once"},
                {"optionId":"questionnaire:ask-1:blue","kind":"allow_once"},
                {"optionId":"questionnaire:ask-1:cancel","kind":"reject_once"}
            ]),
            json!([
                {"optionId":"ordinary-first","kind":"allow_once"},
                {"optionId":"questionnaire:ask-1:red","kind":"allow_once"}
            ]),
        ] {
            let question =
                json!({"toolCall":{"toolCallId":"ask-1","kind":"other"},"options":options});
            assert_eq!(
                classify_permission_request(AdapterKind::MinimaxCodeCli, &question),
                AcpPermissionRequestKind::Questionnaire
            );
            for approved in [true, false] {
                assert_eq!(
                    legacy_approval_result(AdapterKind::MinimaxCodeCli, &question, approved)
                        .unwrap(),
                    json!({"outcome":{"outcome":"cancelled"}})
                );
            }
        }
    }

    #[test]
    fn acp_bypass_modes_auto_allow_protocol_permission_requests() {
        let automatic = [
            (
                AdapterKind::MinimaxCodeCli,
                json!({"permission_mode":"bypassPermissions","mode":"default"}),
            ),
            (
                AdapterKind::ClineCli,
                json!({"mode":"act","auto_approve":"true"}),
            ),
            (AdapterKind::OpencodeCli, json!({"permission": "allow"})),
            (AdapterKind::CopilotCli, json!({"allow_all": "on"})),
            (AdapterKind::KiroCli, json!({"trust_all_tools": "on"})),
            (
                AdapterKind::QoderCli,
                json!({"permission_mode": "bypass_permissions"}),
            ),
            (
                AdapterKind::CodebuddyCli,
                json!({"permission_mode": "bypassPermissions"}),
            ),
            (AdapterKind::QwenCode, json!({"approval_mode": "yolo"})),
            (
                AdapterKind::TraeCnCli,
                json!({"permission_mode": "bypass_permissions"}),
            ),
            (
                AdapterKind::CursorAgent,
                json!({"execution_mode": "agent", "approval_policy": "force"}),
            ),
            (AdapterKind::KimiCodeCli, json!({"permission_mode": "yolo"})),
            (
                AdapterKind::GrokBuild,
                json!({"permission_mode": "bypassPermissions"}),
            ),
        ];
        for (adapter_kind, permissions) in automatic {
            assert!(
                automatically_allows_permission_requests(adapter_kind, &permissions),
                "{} bypass mode must not create a second Core authorization",
                adapter_kind.as_str()
            );
        }

        let interactive = [
            (
                AdapterKind::MinimaxCodeCli,
                json!({"permission_mode":"default"}),
            ),
            (
                AdapterKind::MinimaxCodeCli,
                json!({"permission_mode":"auto"}),
            ),
            (
                AdapterKind::ClineCli,
                json!({"mode":"act","auto_approve":"false"}),
            ),
            (
                AdapterKind::ClineCli,
                json!({"mode":"plan","auto_approve":"true"}),
            ),
            (
                AdapterKind::DeepseekHarness,
                json!({"approval_policy": "ask"}),
            ),
            // Native `never` rejects escalation; it is not an ACP bypass mode.
            (
                AdapterKind::DeepseekHarness,
                json!({"approval_policy": "never"}),
            ),
            (AdapterKind::OpencodeCli, json!({"permission": "ask"})),
            (AdapterKind::CopilotCli, json!({"allow_all": "off"})),
            (AdapterKind::KiroCli, json!({"trust_all_tools": "off"})),
            (AdapterKind::QoderCli, json!({"permission_mode": "default"})),
            (
                AdapterKind::CodebuddyCli,
                json!({"permission_mode": "default"}),
            ),
            (AdapterKind::QwenCode, json!({"approval_mode": "default"})),
            (
                AdapterKind::TraeCnCli,
                json!({"permission_mode": "default"}),
            ),
            (
                AdapterKind::CursorAgent,
                json!({"execution_mode": "agent", "approval_policy": "default"}),
            ),
            (
                AdapterKind::KimiCodeCli,
                json!({"permission_mode": "default"}),
            ),
            (
                AdapterKind::GrokBuild,
                json!({"permission_mode": "default"}),
            ),
        ];
        for (adapter_kind, permissions) in interactive {
            assert!(
                !automatically_allows_permission_requests(adapter_kind, &permissions),
                "{} interactive mode must preserve its ACP permission request",
                adapter_kind.as_str()
            );
        }
    }

    #[test]
    fn acp_edit_request_becomes_a_stable_file_action() {
        let root = std::env::temp_dir().join(format!("rovai-acp-action-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).expect("temporary action root should exist");
        let target = root.join("source.rs");
        let request = json!({
            "sessionId": "session-1",
            "toolCall": {
                "toolCallId": "tool-1",
                "kind": "edit",
                "title": "Edit source",
                "rawInput": {"filepath": target},
                "locations": [{"path": target}]
            },
            "options": [{"optionId": "once", "kind": "allow_once"}]
        });
        let context = InterceptedAcpActionContext {
            adapter_kind: AdapterKind::OpencodeCli,
            agent_run_id: "run-1",
            execution_epoch: 2,
            expected_session_id: "session-1",
            expected_prompt_id: "prompt-1",
            execution_root: &root,
            permission_semantics: PermissionSemantics::RuntimeManagedV2,
        };
        let action = intercepted_action_request(&context, json!(7), &request, None)
            .expect("request should normalize");
        assert!(action.native_action_id.starts_with("tool-1:permission:"));
        assert_eq!(action.runtime_request.native_item_id, "tool-1");
        assert!(matches!(
            action.input,
            CanonicalActionInput::FileWrite { .. }
        ));
        assert_eq!(action.runtime_request.native_turn_id, "prompt-1");
        std::fs::remove_dir_all(root).expect("temporary action root should be removed");
    }

    #[test]
    fn opencode_external_directory_request_keeps_file_write_semantics() {
        let root = std::env::temp_dir().join(format!(
            "rovai-acp-opencode-action-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&root).expect("temporary action root should exist");
        let target = root.join("approved.txt");
        let request = json!({
            "sessionId": "session-1",
            "toolCall": {
                "toolCallId": "tool-1",
                "kind": "other",
                "title": root,
                "rawInput": {
                    "filepath": target,
                    "parentDir": root
                },
                "locations": [
                    {"path": target},
                    {"path": root}
                ]
            },
            "options": [{"optionId": "once", "kind": "allow_once"}]
        });
        let context = InterceptedAcpActionContext {
            adapter_kind: AdapterKind::OpencodeCli,
            agent_run_id: "run-1",
            execution_epoch: 2,
            expected_session_id: "session-1",
            expected_prompt_id: "prompt-1",
            execution_root: &root,
            permission_semantics: PermissionSemantics::RuntimeManagedV2,
        };
        let action = intercepted_action_request(&context, json!(7), &request, None)
            .expect("request should normalize");
        assert!(matches!(
            action.input,
            CanonicalActionInput::FileWrite { .. }
        ));
        std::fs::remove_dir_all(root).expect("temporary action root should be removed");
    }

    #[test]
    fn permission_request_reuses_the_matching_structured_tool_update() {
        let root = std::env::temp_dir().join(format!(
            "rovai-acp-observed-action-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&root).expect("temporary action root should exist");
        let target = root.join("approved.txt");
        let request = json!({
            "sessionId": "session-1",
            "toolCall": {
                "toolCallId": "tool-1",
                "kind": "execute",
                "title": "Read approved file"
            },
            "options": [{"optionId": "once", "kind": "allow_once"}]
        });
        let command = format!("cat {}", target.display());
        let observed = ObservedAcpToolContext {
            native_kind: Some("execute".to_string()),
            raw_input: Some(json!({
                "Command": command,
                "Description": "Read the approved fixture",
            })),
            stable_meta: None,
            locations: Some(json!([{"path": target}])),
        };
        let context = InterceptedAcpActionContext {
            adapter_kind: AdapterKind::TraeCnCli,
            agent_run_id: "run-1",
            execution_epoch: 2,
            expected_session_id: "session-1",
            expected_prompt_id: "prompt-1",
            execution_root: &root,
            permission_semantics: PermissionSemantics::RuntimeManagedV2,
        };
        let action = intercepted_action_request(&context, json!(7), &request, Some(&observed))
            .expect("request should reuse the matching observed tool input");
        assert!(matches!(
            action.input,
            CanonicalActionInput::ShellCommand { ref argv, ref cwd, .. }
                if argv == &vec!["/bin/zsh".to_string(), "-lc".to_string(), command]
                    && cwd == &root.to_string_lossy()
        ));
        std::fs::remove_dir_all(root).expect("temporary action root should be removed");
    }

    #[test]
    fn completed_action_keeps_only_public_command_and_persists_raw_payload_digests() {
        let completion = completed_action(
            AdapterKind::OpencodeCli,
            &json!({
                "update": {
                    "sessionUpdate": "tool_call_update",
                    "toolCallId": "tool-1",
                    "status": "completed",
                    "kind": "execute",
                    "title": "Run command",
                    "rawInput": {"command": "echo TOP_SECRET_INPUT"},
                    "rawOutput": {
                        "stdout": "TOP_SECRET_OUTPUT",
                        "exitCode": 7
                    }
                }
            }),
        )
        .expect("completion should normalize")
        .expect("terminal tool update should create a result");

        let persisted = serde_json::to_string(&completion.result_data)
            .expect("normalized result should serialize");
        assert!(!persisted.contains("TOP_SECRET_INPUT"));
        assert!(!persisted.contains("TOP_SECRET_OUTPUT"));
        assert!(completion.result_data["rawInputDigest"].is_string());
        assert!(completion.result_data["rawOutputDigest"].is_string());
        assert_eq!(completion.native_kind, "execute");
        assert_eq!(
            completion.public_command.as_deref(),
            Some("echo TOP_SECRET_INPUT")
        );
        assert!(matches!(completion.outcome, ActionResultOutcome::Failed));
        assert_eq!(completion.result_data["status"], "failed");
        assert!(!completion.observation_digest.is_empty());

        let sparse_update = json!({
            "sessionUpdate": "tool_call_update",
            "toolCallId": "tool-sparse",
            "status": "completed",
            "rawOutput": {"stdout": "failed output", "exitCode": 7}
        });
        let sparse = completed_action(
            AdapterKind::TraeCnCli,
            &json!({"update": sparse_update.clone()}),
        )
        .expect("sparse completion should normalize")
        .expect("sparse terminal update should create a result");
        let observed_raw_input = json!({
            "Command": "printf 'SPARSE_TERMINAL_COMMAND\\n'",
            "Description": "SPARSE_PRIVATE_FIELD"
        });
        let observed_raw_input_digest = canonical_json_digest(&observed_raw_input).unwrap();
        let reconciled = reconcile_completed_action(
            AdapterKind::TraeCnCli,
            &sparse_update,
            ObservedToolMetadata {
                native_kind: Some("execute".to_string()),
                tool_description_kind: None,
                observation_digest: Some("observed-digest".to_string()),
                raw_input: Some(observed_raw_input),
                stable_meta: None,
                locations: None,
                public_file_changes: None,
            },
            sparse,
        )
        .expect("active Prompt observation should enrich a sparse terminal update");
        assert_eq!(reconciled.native_kind, "execute");
        assert_eq!(
            reconciled.public_command.as_deref(),
            Some("printf 'SPARSE_TERMINAL_COMMAND\\n'")
        );
        assert_eq!(reconciled.result_data["status"], "failed");
        assert_eq!(
            reconciled.result_data["rawInputDigest"],
            observed_raw_input_digest
        );
        assert!(
            !reconciled
                .result_data
                .to_string()
                .contains("SPARSE_PRIVATE_FIELD")
        );
    }

    #[test]
    fn explicit_web_search_builds_a_typed_candidate_and_reconciles_sparse_terminal_updates() {
        let query = "password=公开测试词 token=也照常展示";
        let direct = completed_action(
            AdapterKind::OpencodeCli,
            &json!({
                "update": {
                    "sessionUpdate": "tool_call_update",
                    "toolCallId": "web-search-direct",
                    "status": "completed",
                    "kind": "web_search",
                    "rawInput": {"query": query, "providerPrivate": "must-not-leak"}
                }
            }),
        )
        .unwrap()
        .unwrap();
        assert_eq!(
            direct.public_search_operation_candidate.as_ref().unwrap()["query"],
            query
        );
        assert!(
            !serde_json::to_string(&direct.result_data)
                .unwrap()
                .contains(query)
        );

        let sparse_update = json!({
            "sessionUpdate": "tool_call_update",
            "toolCallId": "web-search-sparse",
            "status": "completed"
        });
        let sparse = completed_action(
            AdapterKind::OpencodeCli,
            &json!({"update": sparse_update.clone()}),
        )
        .unwrap()
        .unwrap();
        let reconciled = reconcile_completed_action(
            AdapterKind::OpencodeCli,
            &sparse_update,
            ObservedToolMetadata {
                native_kind: Some("web_search".to_string()),
                tool_description_kind: None,
                observation_digest: None,
                raw_input: Some(json!({"query": query, "providerPrivate": "must-not-leak"})),
                stable_meta: None,
                locations: None,
                public_file_changes: None,
            },
            sparse,
        )
        .unwrap();
        assert_eq!(reconciled.native_kind, "web_search");
        assert_eq!(
            reconciled
                .public_search_operation_candidate
                .as_ref()
                .unwrap()["query"],
            query
        );
    }

    #[test]
    fn failed_side_effects_do_not_claim_that_nothing_happened() {
        let execute = completed_action(
            AdapterKind::OpencodeCli,
            &json!({
                "update": {
                    "sessionUpdate": "tool_call_update",
                    "toolCallId": "tool-1",
                    "status": "failed",
                    "kind": "execute"
                }
            }),
        )
        .expect("completion should normalize")
        .expect("terminal tool update should create a result");
        let edit = completed_action(
            AdapterKind::OpencodeCli,
            &json!({
                "update": {
                    "sessionUpdate": "tool_call_update",
                    "toolCallId": "tool-2",
                    "status": "failed",
                    "kind": "edit"
                }
            }),
        )
        .expect("completion should normalize")
        .expect("terminal tool update should create a result");

        assert_eq!(execute.effect_disposition, "unknown");
        assert_eq!(edit.effect_disposition, "partial");
    }

    #[test]
    fn successful_terminal_acp_diff_content_is_kept_for_evidence_projection_only() {
        for kind in [AdapterKind::HermesCli, AdapterKind::MinimaxCodeCli] {
            let proposed = completed_action(kind, &json!({"update":{
                "sessionUpdate":"tool_call_update","toolCallId":"preview","status":"completed","kind":"edit",
                "content":[{"type":"diff","path":"a.txt","oldText":"before","newText":"after"}]
            }})).unwrap().unwrap();
            assert!(proposed.public_file_changes.is_none(), "{kind:?}");
        }
        let completion = completed_action(
            AdapterKind::CursorAgent,
            &json!({
                "update": {
                    "sessionUpdate": "tool_call_update",
                    "toolCallId": "tool-edit",
                    "status": "completed",
                    "kind": "edit",
                    "content": [{
                        "type": "diff",
                        "path": "src/app.ts",
                        "oldText": "before\n",
                        "newText": "after\n"
                    }]
                }
            }),
        )
        .unwrap()
        .expect("terminal ACP edit should complete");

        assert_eq!(
            completion.public_file_changes,
            Some(json!([{
                "path": "src/app.ts",
                "oldText": "before\n",
                "newText": "after\n"
            }]))
        );
        assert!(!completion.result_data.to_string().contains("before"));
        assert!(!completion.result_data.to_string().contains("after"));

        let created = completed_action(
            AdapterKind::DeepseekHarness,
            &json!({
                "update": {
                    "sessionUpdate": "tool_call_update",
                    "toolCallId": "tool-create",
                    "status": "completed",
                    "kind": "write",
                    "content": [{
                        "type": "diff",
                        "path": "src/created.ts",
                        "oldText": null,
                        "newText": "created\n"
                    }]
                }
            }),
        )
        .unwrap()
        .expect("terminal ACP create should complete");
        assert_eq!(
            created.public_file_changes,
            Some(json!([{
                "path": "src/created.ts",
                "oldText": null,
                "newText": "created\n"
            }]))
        );

        let failed = completed_action(
            AdapterKind::CursorAgent,
            &json!({
                "update": {
                    "sessionUpdate": "tool_call_update",
                    "toolCallId": "tool-edit-failed",
                    "status": "failed",
                    "kind": "edit",
                    "content": [{
                        "type": "diff",
                        "path": "src/app.ts",
                        "oldText": "before\n",
                        "newText": "partial\n"
                    }]
                }
            }),
        )
        .unwrap()
        .expect("failed ACP edit should still complete its audit action");
        assert!(failed.public_file_changes.is_none());
    }

    #[test]
    fn paired_tools_accept_permission_only_denial_without_crossing_session_or_prompt() {
        let mini = AdapterKind::MinimaxCodeCli;
        let mut tools = HashMap::new();
        let proposal = |id| {
            json!({"method":"session/request_permission","params":{"toolCall":{
            "toolCallId":id,"name":"bash","kind":"execute","rawInput":{"command":"echo exact"}}}})
        };
        let tool = |id| {
            json!({"method":"session/update","params":{"update":{
            "sessionUpdate":"tool_call","toolCallId":id,"name":"bash","rawInput":{"command":"echo exact"}}}})
        };
        enrich_paired_tool_message(mini, &mut tools, "a", "p1", &mut proposal("permission-1"))
            .unwrap();
        let mut other = tool("call-1");
        enrich_paired_tool_message(mini, &mut tools, "b", "p1", &mut other).unwrap();
        assert_eq!(other["params"]["update"]["toolCallId"], "call-1");
        let mut first = tool("call-1");
        first["params"]["update"]["rawInput"] = json!("{\"command\":\"echo exact\"}");
        enrich_paired_tool_message(mini, &mut tools, "a", "p1", &mut first).unwrap();
        assert_eq!(first["params"]["update"]["toolCallId"], "permission-1");
        let mut terminal = json!({"method":"session/update","params":{"update":{
            "sessionUpdate":"tool_call_update","toolCallId":"call-1","status":"completed",
            "rawInput":"{\"command\":\"echo exact\"}",
            "rawOutput":{"details":{"execution":{"exitCode":7}}}}}});
        enrich_paired_tool_message(mini, &mut tools, "a", "p1", &mut terminal).unwrap();
        assert_eq!(terminal["params"]["update"]["toolCallId"], "permission-1");
        assert_eq!(
            terminal["params"]["update"]["rawInput"]["command"],
            "echo exact"
        );
        assert_eq!(
            effective_acp_tool_status(&terminal["params"]["update"], "execute"),
            "failed"
        );
        let mut successor = tool("call-1");
        enrich_paired_tool_message(mini, &mut tools, "a", "p2", &mut successor).unwrap();
        assert_eq!(successor["params"]["update"]["toolCallId"], "call-1");
        let mut file = json!({"method":"session/update","params":{"update":{
            "sessionUpdate":"tool_call","toolCallId":"relative-read","name":"read","kind":"read",
            "rawInput":"{\"path\":\"src/中文 file.txt\"}",
            "content":[{"type":"diff","path":"wrong","oldText":"preview","newText":"preview2"}]}}});
        enrich_paired_tool_message(mini, &mut tools, "a", "p1", &mut file).unwrap();
        assert_eq!(
            file["params"]["update"]["locations"],
            json!([{"path":"src/中文 file.txt"}])
        );
        assert_eq!(file["params"]["update"]["content"], json!([]));
        let mut sparse = json!({"method":"session/update","params":{"update":{
            "sessionUpdate":"tool_call_update","toolCallId":"relative-read","status":"completed"}}});
        enrich_paired_tool_message(mini, &mut tools, "a", "p1", &mut sparse).unwrap();
        assert_eq!(sparse["params"]["update"]["name"], "read");
        assert_eq!(
            sparse["params"]["update"]["locations"],
            file["params"]["update"]["locations"]
        );
        enrich_paired_tool_message(mini, &mut tools, "a", "p1", &mut proposal("permission-2"))
            .unwrap();
        enrich_paired_tool_message(mini, &mut tools, "a", "p1", &mut proposal("permission-3"))
            .unwrap();
        assert!(
            enrich_paired_tool_message(mini, &mut tools, "a", "p1", &mut tool("ambiguous"))
                .is_err()
        );
        let mut tools = HashMap::new();
        for (session, prompt, path) in [
            ("a", "p1", "denied-a.txt"),
            ("b", "p1", "denied-b.txt"),
            ("a", "p2", "denied-next.txt"),
        ] {
            let mut pending = json!({"method":"session/update","params":{"update":{
                "sessionUpdate":"tool_call_update","toolCallId":"reused-id","status":"pending",
                "title":"run_commands","kind":"execute","rawInput":{"commands":[format!("touch {path}")]}
            }}});
            enrich_paired_tool_message(
                AdapterKind::ClineCli,
                &mut tools,
                session,
                prompt,
                &mut pending,
            )
            .unwrap();
        }
        for (session, prompt, path) in [
            ("a", "p1", "denied-a.txt"),
            ("a", "p2", "denied-next.txt"),
            ("b", "p1", "denied-b.txt"),
        ] {
            let failure = json!({"method":"session/update","params":{"update":{
                "sessionUpdate":"tool_call_update","toolCallId":"reused-id","status":"failed"
            }}});
            let mut first = failure.clone();
            assert!(
                !enrich_paired_tool_message(
                    AdapterKind::ClineCli,
                    &mut tools,
                    session,
                    prompt,
                    &mut first,
                )
                .unwrap(),
                "permission decision must not create a second tool result"
            );
            assert_eq!(
                first["params"]["update"]["rawInput"]["commands"][0],
                format!("touch {path}")
            );
            assert!(
                first
                    .pointer("/params/update/_meta/rovaiClineMutation")
                    .is_none()
            );
            let mut repeat = failure;
            assert!(
                !enrich_paired_tool_message(
                    AdapterKind::ClineCli,
                    &mut tools,
                    session,
                    prompt,
                    &mut repeat,
                )
                .unwrap()
            );
            assert_eq!(
                repeat["params"]["update"]["rawInput"]["commands"][0],
                format!("touch {path}")
            );
            let mut actual_result = json!({"method":"session/update","params":{"update":{
                "sessionUpdate":"tool_call_update","toolCallId":"reused-id","status":"completed",
                "rawOutput":[{"success":false,"result":"User rejected the tool call"}]
            }}});
            assert!(
                enrich_paired_tool_message(
                    AdapterKind::ClineCli,
                    &mut tools,
                    session,
                    prompt,
                    &mut actual_result,
                )
                .unwrap()
            );
            assert_eq!(actual_result["params"]["update"]["status"], "failed");
        }
        assert!(tools.is_empty());
        // Goose shares this exact Session/Prompt pairing; successful edit
        // fragments and explicit creation receipts use the existing cache.
        for (name, input, status, output, semantic) in [
            (
                "edit",
                json!({"path":"src/a.txt","before":"old\n","after":"new\n"}),
                "completed",
                "Edited src/a.txt (1 lines -> 1 lines)",
                Some("exact_mutation"),
            ),
            (
                "edit",
                json!({"path":"src/a.txt","before":"old","after":"new"}),
                "failed",
                "Failed to write",
                None,
            ),
            (
                "edit",
                json!({"path":"src/a.txt","before":"same","after":"same"}),
                "completed",
                "Edited",
                None,
            ),
            (
                "edit",
                json!({"path":"src/a.txt","after":"new"}),
                "completed",
                "Edited",
                None,
            ),
            (
                "write",
                json!({"path":"src/a.txt","content":"one\ntwo\n"}),
                "completed",
                "Created src/a.txt (2 lines)",
                Some("complete_before_after"),
            ),
            (
                "write",
                json!({"path":"src/a.txt","content":"one\ntwo\n"}),
                "completed",
                "Wrote src/a.txt (2 lines)",
                None,
            ),
            (
                "write",
                json!({"path":"src/a.txt","content":"one\ntwo\n"}),
                "completed",
                "Created src/other.txt (2 lines)",
                None,
            ),
            (
                "write",
                json!({"path":"src/a.txt","content":"one\ntwo\n"}),
                "completed",
                "Created src/a.txt (3 lines)",
                None,
            ),
            (
                "write",
                json!({"path":"src/a.txt","content":"one\ntwo\n"}),
                "failed",
                "Created src/a.txt (2 lines)",
                None,
            ),
            (
                "custom__edit",
                json!({"path":"src/a.txt","before":"old","after":"new"}),
                "completed",
                "Edited",
                None,
            ),
        ] {
            let mut initial = json!({"method":"session/update","params":{"update":{
                "sessionUpdate":"tool_call","toolCallId":"goose-file","kind":"edit","status":"pending",
                "rawInput":input,"_meta":{"goose":{"toolCall":{"toolName":name}},"rovaiGooseDiff":{"untrusted":true}}
            }}});
            enrich_paired_tool_message(
                AdapterKind::GooseCli,
                &mut tools,
                "goose-session",
                "goose-prompt",
                &mut initial,
            )
            .unwrap();
            assert!(
                initial
                    .pointer("/params/update/_meta/rovaiGooseDiff")
                    .is_none()
            );
            let mut terminal = json!({"method":"session/update","params":{"update":{
                "sessionUpdate":"tool_call_update","toolCallId":"goose-file","status":status,
                "content":[{"type":"content","content":{"type":"text","text":output}}]
            }}});
            let mut wrong_prompt = terminal.clone();
            if status == "completed" {
                assert!(
                    enrich_paired_tool_message(
                        AdapterKind::GooseCli,
                        &mut tools,
                        "goose-session",
                        "other-prompt",
                        &mut wrong_prompt
                    )
                    .is_err()
                );
            }
            enrich_paired_tool_message(
                AdapterKind::GooseCli,
                &mut tools,
                "goose-session",
                "goose-prompt",
                &mut terminal,
            )
            .unwrap();
            assert_eq!(
                terminal
                    .pointer("/params/update/_meta/rovaiGooseDiff/semanticKind")
                    .and_then(Value::as_str),
                semantic,
                "{name}: {status}: {output}"
            );
            assert_eq!(terminal["params"]["update"]["rawInput"], input);
        }
        assert!(tools.is_empty());
        for kind in [
            AdapterKind::ClineCli,
            AdapterKind::CommandCodeCli,
            AdapterKind::GooseCli,
        ] {
            let mut unknown_success = json!({"method":"session/update","params":{"update":{
                "sessionUpdate":"tool_call_update","toolCallId":"reused-id","status":"completed"
            }}});
            assert!(
                enrich_paired_tool_message(kind, &mut tools, "a", "p1", &mut unknown_success)
                    .is_err()
            );
        }
    }

    #[test]
    fn successful_terminal_acp_file_operation_keeps_one_structured_location_without_inventing_a_diff()
     {
        let completion = completed_action(
            AdapterKind::KimiCodeCli,
            &json!({
                "update": {
                    "sessionUpdate": "tool_call_update",
                    "toolCallId": "tool-edit",
                    "status": "completed",
                    "kind": "edit",
                    "locations": [{"path": "/repo/src/app.ts"}],
                    "content": [{"type": "content", "content": {"type": "text", "text": "updated"}}]
                }
            }),
        )
        .unwrap()
        .expect("terminal ACP edit should complete");

        assert_eq!(
            completion.public_file_operation_path.as_deref(),
            Some("/repo/src/app.ts")
        );
        assert_eq!(
            completion.public_file_operation_kind.as_deref(),
            Some("write")
        );
        assert!(completion.public_file_changes.is_none());
        // The Cline native envelope omits locations and its sparse terminal
        // omits input. Its profile supplies a confirmed path to this same seam.
        for (initial, output, operation) in [
            (
                json!({"title":"read_files: fixture","rawInput":{"files":[{"path":"src/target.ts"}]}}),
                json!([{"success":true,"result":"PRIVATE_SOURCE"}]),
                "read",
            ),
            (
                json!({"title":"apply_patch: fixture","rawInput":{"input":"*** Begin Patch\n*** Update File: src/target.ts\n@@\n-old\n+new\n*** End Patch"}}),
                json!({"success":true,"result":"Applied"}),
                "write",
            ),
        ] {
            let mut initial = initial;
            crate::cline::enrich_tool_update(&mut initial, None);
            assert!(initial.get("locations").is_none());
            let mut terminal = json!({"sessionUpdate":"tool_call_update","toolCallId":"cline-file","status":"completed","rawOutput":output});
            crate::cline::enrich_tool_update(&mut terminal, Some(&initial));
            let completion = completed_action(AdapterKind::ClineCli, &json!({"update":terminal}))
                .unwrap()
                .unwrap();
            assert_eq!(
                completion.public_file_operation_path.as_deref(),
                Some("src/target.ts")
            );
            assert_eq!(
                completion.public_file_operation_kind.as_deref(),
                Some(operation)
            );
            assert!(completion.public_file_changes.is_none());
            assert!(
                !completion
                    .result_data
                    .to_string()
                    .contains("PRIVATE_SOURCE")
            );
        }
    }

    #[test]
    fn opencode_write_uses_terminal_metadata_exists_only_with_a_corroborated_path() {
        for (created, status, name, path, expected) in [
            (json!(true), "completed", "write", "src/a.txt", Some("add")),
            (
                json!(false),
                "completed",
                "write",
                "src/a.txt",
                Some("update"),
            ),
            (json!("true"), "completed", "write", "src/a.txt", None),
            (Value::Null, "completed", "write", "src/a.txt", None),
            (json!(true), "failed", "write", "src/a.txt", None),
            (json!(true), "completed", "edit", "src/a.txt", None),
            (json!(true), "completed", "write", "src/other.txt", None),
        ] {
            let terminal = json!({"sessionUpdate":"tool_call_update","toolCallId":"mini-file",
                "status":status,"name":name,"kind":"edit","rawInput":{"path":path,"old_string":"old","new_string":"new"},
                "locations":[{"path":"src/a.txt"}],"rawOutput":{"details":{"created":created}},
                "content":[{"type":"diff","path":"src/a.txt","oldText":"preview","newText":"preview2"}]});
            let completion =
                completed_action(AdapterKind::MinimaxCodeCli, &json!({"update":terminal}))
                    .unwrap()
                    .unwrap();
            let reconciled = reconcile_completed_action(
                AdapterKind::MinimaxCodeCli,
                &terminal,
                ObservedToolMetadata {
                    native_kind: Some("edit".into()),
                    tool_description_kind: None,
                    observation_digest: None,
                    raw_input: Some(terminal["rawInput"].clone()),
                    stable_meta: None,
                    locations: Some(terminal["locations"].clone()),
                    public_file_changes: Some(
                        json!([{"path":"src/a.txt","oldText":"preview","newText":"preview2"}]),
                    ),
                },
                completion,
            )
            .unwrap();
            assert_eq!(
                reconciled.public_file_operation_change_kind.as_deref(),
                expected
            );
            assert!(
                reconciled.public_file_changes.is_none(),
                "preview or replacement input is not full file state"
            );
        }
        for adapter_kind in [AdapterKind::OpencodeCli, AdapterKind::KiloCli] {
            for (exists, expected_change_kind) in [(false, "add"), (true, "update")] {
                let terminal = json!({
                    "sessionUpdate": "tool_call_update",
                    "toolCallId": format!("tool-opencode-write-{exists}"),
                    "status": "completed",
                    "kind": "edit",
                    "rawOutput": {
                        "output": "must-not-be-published",
                        "metadata": {
                            "filepath": "/repo/src/app.ts",
                            "exists": exists,
                            "diagnostics": []
                        }
                    }
                });
                let completion =
                    completed_action(adapter_kind, &json!({"update": terminal.clone()}))
                        .unwrap()
                        .expect("terminal OpenCode write should complete");
                let reconciled = reconcile_completed_action(
                    adapter_kind,
                    &terminal,
                    ObservedToolMetadata {
                        native_kind: Some("edit".to_string()),
                        tool_description_kind: None,
                        observation_digest: None,
                        raw_input: Some(json!({"filePath": "/repo/src/app.ts"})),
                        stable_meta: None,
                        locations: None,
                        public_file_changes: None,
                    },
                    completion,
                )
                .unwrap();

                assert_eq!(
                    reconciled.public_file_operation_path.as_deref(),
                    Some("/repo/src/app.ts")
                );
                assert_eq!(
                    reconciled.public_file_operation_change_kind.as_deref(),
                    Some(expected_change_kind)
                );
                assert!(
                    !reconciled
                        .result_data
                        .to_string()
                        .contains("must-not-be-published")
                );
            }
        }

        for (adapter_kind, exists, metadata_path, observed_input, expected_path) in [
            (
                AdapterKind::OpencodeCli,
                json!(false),
                "/repo/src/other.ts",
                Some(json!({"filePath": "/repo/src/app.ts"})),
                Some("/repo/src/app.ts"),
            ),
            (
                AdapterKind::OpencodeCli,
                json!("false"),
                "/repo/src/app.ts",
                Some(json!({"filePath": "/repo/src/app.ts"})),
                Some("/repo/src/app.ts"),
            ),
            (
                AdapterKind::CodebuddyCli,
                json!(false),
                "/repo/src/app.ts",
                Some(json!({"filePath": "/repo/src/app.ts"})),
                Some("/repo/src/app.ts"),
            ),
            (
                AdapterKind::OpencodeCli,
                json!(false),
                "/repo/src/app.ts",
                None,
                Some("/repo/src/app.ts"),
            ),
        ] {
            let terminal = json!({
                "sessionUpdate": "tool_call_update",
                "toolCallId": "tool-no-opencode-create-upgrade",
                "status": "completed",
                "kind": "edit",
                "rawOutput": {
                    "metadata": {"filepath": metadata_path, "exists": exists}
                }
            });
            let completion = completed_action(adapter_kind, &json!({"update": terminal.clone()}))
                .unwrap()
                .expect("terminal write should complete");
            let reconciled = reconcile_completed_action(
                adapter_kind,
                &terminal,
                ObservedToolMetadata {
                    native_kind: Some("edit".to_string()),
                    tool_description_kind: None,
                    observation_digest: None,
                    raw_input: observed_input,
                    stable_meta: Some(json!({"filepath": "/repo/src/app.ts"})),
                    locations: None,
                    public_file_changes: None,
                },
                completion,
            )
            .unwrap();
            assert_eq!(
                reconciled.public_file_operation_path.as_deref(),
                expected_path
            );
            assert!(reconciled.public_file_operation_change_kind.is_none());
        }

        let missing_exists_terminal = json!({
            "sessionUpdate": "tool_call_update",
            "toolCallId": "tool-opencode-missing-exists",
            "status": "completed",
            "kind": "edit",
            "rawOutput": {"metadata": {"filepath": "/repo/src/app.ts"}}
        });
        let missing_exists = completed_action(
            AdapterKind::OpencodeCli,
            &json!({"update": missing_exists_terminal.clone()}),
        )
        .unwrap()
        .expect("terminal OpenCode write should complete");
        let missing_exists = reconcile_completed_action(
            AdapterKind::OpencodeCli,
            &missing_exists_terminal,
            ObservedToolMetadata {
                native_kind: Some("edit".to_string()),
                tool_description_kind: None,
                observation_digest: None,
                raw_input: Some(json!({"filePath": "/repo/src/app.ts"})),
                stable_meta: None,
                locations: None,
                public_file_changes: None,
            },
            missing_exists,
        )
        .unwrap();
        assert!(missing_exists.public_file_operation_change_kind.is_none());
    }

    #[test]
    fn successful_terminal_acp_read_requires_one_structured_location() {
        let completion = completed_action(
            AdapterKind::OpencodeCli,
            &json!({
                "update": {
                    "sessionUpdate": "tool_call_update",
                    "toolCallId": "tool-read",
                    "status": "completed",
                    "kind": "read",
                    "locations": [{"path": "/repo/docs/README.md"}]
                }
            }),
        )
        .unwrap()
        .expect("terminal ACP read should complete");
        assert_eq!(
            completion.public_file_operation_kind.as_deref(),
            Some("read")
        );
        assert_eq!(
            completion.public_file_operation_path.as_deref(),
            Some("/repo/docs/README.md")
        );

        let ambiguous = completed_action(
            AdapterKind::OpencodeCli,
            &json!({
                "update": {
                    "sessionUpdate": "tool_call_update",
                    "toolCallId": "tool-read-many",
                    "status": "completed",
                    "kind": "read",
                    "locations": [
                        {"path": "/repo/docs/README.md"},
                        {"path": "/repo/docs/ui/README.md"}
                    ]
                }
            }),
        )
        .unwrap()
        .expect("terminal ACP read should still complete");
        assert!(ambiguous.public_file_operation_kind.is_none());
        assert!(ambiguous.public_file_operation_path.is_none());
    }

    #[test]
    fn sparse_terminal_write_reuses_the_started_location_but_kind_conflicts_do_not_fabricate_writes()
     {
        let terminal_edit = json!({
            "sessionUpdate": "tool_call_update",
            "toolCallId": "tool-edit",
            "status": "completed",
            "kind": "edit",
            "locations": []
        });
        let completion = completed_action(
            AdapterKind::QoderCli,
            &json!({"update": terminal_edit.clone()}),
        )
        .unwrap()
        .expect("terminal ACP edit should complete");
        let reconciled = reconcile_completed_action(
            AdapterKind::QoderCli,
            &terminal_edit,
            ObservedToolMetadata {
                native_kind: Some("edit".to_string()),
                tool_description_kind: None,
                observation_digest: None,
                raw_input: None,
                stable_meta: None,
                locations: Some(json!([{"path": "/repo/src/app.ts"}])),
                public_file_changes: None,
            },
            completion,
        )
        .unwrap();
        assert_eq!(
            reconciled.public_file_operation_path.as_deref(),
            Some("/repo/src/app.ts")
        );
        assert_eq!(
            reconciled.public_file_operation_kind.as_deref(),
            Some("write")
        );

        let read_completion = completed_action(
            AdapterKind::QoderCli,
            &json!({"update": terminal_edit.clone()}),
        )
        .unwrap()
        .expect("terminal ACP result should complete");
        let reconciled_read = reconcile_completed_action(
            AdapterKind::QoderCli,
            &terminal_edit,
            ObservedToolMetadata {
                native_kind: Some("read".to_string()),
                tool_description_kind: None,
                observation_digest: None,
                raw_input: None,
                stable_meta: None,
                locations: Some(json!([{"path": "/repo/src/app.ts"}])),
                public_file_changes: None,
            },
            read_completion,
        )
        .unwrap();
        assert_eq!(reconciled_read.native_kind, "read");
        assert_eq!(
            reconciled_read.public_file_operation_path.as_deref(),
            Some("/repo/src/app.ts")
        );
        assert_eq!(
            reconciled_read.public_file_operation_kind.as_deref(),
            Some("read")
        );
    }

    #[test]
    fn sparse_terminal_edit_uses_opening_aliases_for_full_before_after_evidence() {
        let terminal = json!({
            "sessionUpdate": "tool_call_update",
            "toolCallId": "tool-qoder-edit",
            "status": "completed"
        });
        let completion =
            completed_action(AdapterKind::QoderCli, &json!({"update": terminal.clone()}))
                .unwrap()
                .expect("sparse terminal ACP edit should complete");
        let reconciled = reconcile_completed_action(
            AdapterKind::QoderCli,
            &terminal,
            ObservedToolMetadata {
                native_kind: Some("edit".to_string()),
                tool_description_kind: None,
                observation_digest: Some("opening-observation".to_string()),
                raw_input: Some(json!({
                    "filePath": "/repo/src/app.ts",
                    "oldString": "before\n",
                    "newString": "after\n"
                })),
                stable_meta: Some(json!({"providerItemId": "stable-opening-item"})),
                locations: None,
                public_file_changes: None,
            },
            completion,
        )
        .unwrap();

        assert_eq!(reconciled.native_kind, "edit");
        assert_eq!(
            reconciled.public_file_operation_path.as_deref(),
            Some("/repo/src/app.ts")
        );
        assert_eq!(
            reconciled.public_file_changes,
            Some(json!([{
                "path": "/repo/src/app.ts",
                "oldText": "before\n",
                "newText": "after\n"
            }]))
        );
    }

    #[test]
    fn stable_opening_meta_supplies_the_path_but_replace_all_degrades_to_operation_only() {
        let terminal = json!({
            "sessionUpdate": "tool_call_update",
            "toolCallId": "tool-kimi-edit",
            "status": "completed"
        });
        let completion = completed_action(
            AdapterKind::KimiCodeCli,
            &json!({"update": terminal.clone()}),
        )
        .unwrap()
        .expect("sparse terminal ACP edit should complete");
        let reconciled = reconcile_completed_action(
            AdapterKind::KimiCodeCli,
            &terminal,
            ObservedToolMetadata {
                native_kind: Some("edit".to_string()),
                tool_description_kind: None,
                observation_digest: None,
                raw_input: Some(json!({
                    "old_string": "before",
                    "new_string": "after",
                    "replace_all": true
                })),
                stable_meta: Some(json!({"file_path": "/repo/src/app.ts"})),
                locations: None,
                public_file_changes: None,
            },
            completion,
        )
        .unwrap();

        assert_eq!(
            reconciled.public_file_operation_path.as_deref(),
            Some("/repo/src/app.ts")
        );
        assert!(reconciled.public_file_changes.is_none());
    }

    #[test]
    fn failed_sparse_edit_never_promotes_opening_file_metadata() {
        let terminal = json!({
            "sessionUpdate": "tool_call_update",
            "toolCallId": "tool-failed-edit",
            "status": "failed"
        });
        let completion =
            completed_action(AdapterKind::QoderCli, &json!({"update": terminal.clone()}))
                .unwrap()
                .expect("failed terminal ACP edit should complete its audit Action");
        let reconciled = reconcile_completed_action(
            AdapterKind::QoderCli,
            &terminal,
            ObservedToolMetadata {
                native_kind: Some("edit".to_string()),
                tool_description_kind: None,
                observation_digest: None,
                raw_input: Some(json!({
                    "file_path": "/repo/src/app.ts",
                    "old_string": "before",
                    "new_string": "after"
                })),
                stable_meta: None,
                locations: None,
                public_file_changes: None,
            },
            completion,
        )
        .unwrap();

        assert!(reconciled.public_file_operation_path.is_none());
        assert!(reconciled.public_file_changes.is_none());
    }
}

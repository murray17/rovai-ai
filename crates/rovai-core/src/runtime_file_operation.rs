use std::path::Path;

use serde_json::Value;

use crate::{
    agent_profile::AdapterKind,
    runtime_diff::{normalize_reported_path_for_display, reported_path_is_within_root},
};

pub const FILE_OPERATION_SCHEMA_VERSION: u32 = 2;
pub(crate) const RUNTIME_FILE_OPERATION_MANAGED_OUTPUT_ROOT: &str =
    "runtime_file_operation_managed_output_root";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AdmittedRuntimeFileOperation {
    pub operation_kind: String,
    pub path: String,
    pub change_kind: Option<String>,
}

pub fn admit_runtime_file_operation(
    payload: &Value,
    execution_root: &Path,
    frozen_adapter_kind: Option<&str>,
) -> Option<Result<AdmittedRuntimeFileOperation, &'static str>> {
    admit_runtime_file_operation_with_managed_output_root(
        payload,
        execution_root,
        frozen_adapter_kind,
        None,
    )
}

pub fn admit_runtime_file_operation_with_managed_output_root(
    payload: &Value,
    execution_root: &Path,
    frozen_adapter_kind: Option<&str>,
    managed_output_root: Option<&Path>,
) -> Option<Result<AdmittedRuntimeFileOperation, &'static str>> {
    let candidate = payload.get("runtimeFileOperation")?;
    Some(admit_candidate(
        candidate,
        execution_root,
        frozen_adapter_kind,
        managed_output_root,
    ))
}

fn admit_candidate(
    candidate: &Value,
    execution_root: &Path,
    frozen_adapter_kind: Option<&str>,
    managed_output_root: Option<&Path>,
) -> Result<AdmittedRuntimeFileOperation, &'static str> {
    let adapter_kind = candidate
        .get("adapterKind")
        .and_then(Value::as_str)
        .ok_or("runtime_file_operation_source_invalid")?;
    if frozen_adapter_kind != Some(adapter_kind) {
        return Err("runtime_file_operation_adapter_mismatch");
    }
    let adapter = adapter_kind
        .parse::<AdapterKind>()
        .map_err(|_| "runtime_file_operation_adapter_invalid")?;
    let operation_kind = candidate
        .get("operationKind")
        .and_then(Value::as_str)
        .ok_or("runtime_file_operation_kind_invalid")?;
    if !matches!(operation_kind, "read" | "write") {
        return Err("runtime_file_operation_kind_invalid");
    }
    let change_kind = match candidate.get("changeKind") {
        None | Some(Value::Null) => None,
        Some(Value::String(change_kind))
            if operation_kind == "write" && matches!(change_kind.as_str(), "add" | "update") =>
        {
            Some(change_kind.clone())
        }
        Some(_) => return Err("runtime_file_operation_change_kind_invalid"),
    };
    let protocol_family = candidate.get("protocolFamily").and_then(Value::as_str);
    let source_event_kind = candidate.get("sourceEventKind").and_then(Value::as_str);
    let source_is_allowlisted = if adapter == AdapterKind::ZcodeApp {
        protocol_family == Some(crate::zcode::PROTOCOL)
            && source_event_kind == Some("tool.updated.result")
    } else if adapter.uses_acp() {
        protocol_family == Some("acp-v1")
            && source_event_kind == Some("session/update.tool_call_update.completed")
    } else {
        match adapter {
            AdapterKind::CodexCli => {
                operation_kind == "read"
                    && protocol_family == Some("codex-app-server")
                    && source_event_kind == Some("activity.commandExecution.read")
            }
            AdapterKind::ClaudeCodeCli => {
                protocol_family == Some("claude-stream-json")
                    && source_event_kind
                        == Some("assistant.tool_use.file+user.tool_result.completed")
            }
            AdapterKind::Pi => {
                protocol_family == Some("pi-jsonl-rpc-v1")
                    && source_event_kind == Some("tool_execution_end.completed")
            }
            _ => false,
        }
    };
    if !source_is_allowlisted {
        return Err("runtime_file_operation_source_not_allowlisted");
    }
    let raw_path = candidate
        .get("path")
        .and_then(Value::as_str)
        .ok_or("runtime_file_operation_path_invalid")?;
    if managed_output_root
        .is_some_and(|root| reported_path_is_within_root(execution_root, raw_path, root))
    {
        return Err(RUNTIME_FILE_OPERATION_MANAGED_OUTPUT_ROOT);
    }
    let path = normalize_reported_path_for_display(execution_root, raw_path)
        .ok_or("runtime_file_operation_path_invalid")?;
    Ok(AdmittedRuntimeFileOperation {
        operation_kind: operation_kind.to_string(),
        path,
        change_kind,
    })
}

pub fn path_from_evidence(payload: &Value) -> Option<&str> {
    operation_from_evidence(payload)
        .filter(|operation| operation.operation_kind == "write")
        .map(|operation| operation.path)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RuntimeFileOperationRef<'a> {
    pub operation_kind: &'a str,
    pub path: &'a str,
    pub change_kind: Option<&'a str>,
}

pub fn operation_from_evidence(payload: &Value) -> Option<RuntimeFileOperationRef<'_>> {
    let projection = payload.get("runtimeFileOperation")?;
    if projection.get("schemaVersion").and_then(Value::as_u64)
        != Some(u64::from(FILE_OPERATION_SCHEMA_VERSION))
        || projection.get("status").and_then(Value::as_str) != Some("available")
    {
        return None;
    }
    let operation_kind = projection.get("operationKind")?.as_str()?;
    if !matches!(operation_kind, "read" | "write") {
        return None;
    }
    Some(RuntimeFileOperationRef {
        operation_kind,
        path: projection.get("path")?.as_str()?,
        change_kind: projection
            .get("changeKind")
            .and_then(Value::as_str)
            .filter(|change_kind| matches!(*change_kind, "add" | "update")),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::absolute_test_path;
    use serde_json::json;

    #[cfg(windows)]
    #[test]
    fn windows_verbatim_execution_root_admits_protocol_visible_path() {
        let admitted = admit_runtime_file_operation(
            &json!({
                "runtimeFileOperation": {
                    "adapterKind": "deepseek-harness",
                    "protocolFamily": "acp-v1",
                    "sourceEventKind": "session/update.tool_call_update.completed",
                    "operationKind": "write",
                    "path": "C:/workspace/project/src/app.ts"
                }
            }),
            Path::new(r"\\?\C:\workspace\project"),
            Some("deepseek-harness"),
        )
        .expect("candidate should exist")
        .expect("protocol-visible path should match the verbatim execution root");

        assert_eq!(admitted.path, "src/app.ts");
    }

    #[test]
    fn every_acp_adapter_uses_the_same_terminal_file_operation_contract() {
        for adapter in [
            AdapterKind::OpencodeCli,
            AdapterKind::CopilotCli,
            AdapterKind::KiroCli,
            AdapterKind::QoderCli,
            AdapterKind::CodebuddyCli,
            AdapterKind::QwenCode,
            AdapterKind::TraeCnCli,
            AdapterKind::CursorAgent,
            AdapterKind::KimiCodeCli,
            AdapterKind::GrokBuild,
            AdapterKind::DeepseekHarness,
            AdapterKind::CommandCodeCli,
        ] {
            let admitted = admit_runtime_file_operation(
                &json!({
                    "runtimeFileOperation": {
                        "adapterKind": adapter.as_str(),
                        "protocolFamily": "acp-v1",
                        "sourceEventKind": "session/update.tool_call_update.completed",
                        "operationKind": "write",
                        "path": absolute_test_path("/repo/src/app.ts")
                    }
                }),
                Path::new(&absolute_test_path("/repo")),
                Some(adapter.as_str()),
            )
            .expect("candidate should exist")
            .unwrap_or_else(|reason| {
                panic!(
                    "{} should use the ACP file-operation contract: {reason}",
                    adapter.as_str()
                )
            });
            assert_eq!(admitted.operation_kind, "write", "{adapter:?}");
            assert_eq!(admitted.path, "src/app.ts", "{adapter:?}");
            assert_eq!(admitted.change_kind, None, "{adapter:?}");
        }
    }
}

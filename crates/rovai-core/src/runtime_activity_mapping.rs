//! Long-lived, Core-owned Runtime Activity Mapping Registry.
//!
//! Keep protocol-to-semantic rules here, not in adapters or Renderer.  Every
//! registry change must update `docs/runtime-activity/registry.md` and add a
//! fixture covering the reported fields and the honest unknown fallback.

use serde_json::Value;

use crate::agent_profile::AdapterKind;

pub const LEGACY_CLASSIFIER_VERSION: &str = "activity-v1";
pub const INTERMEDIATE_CLASSIFIER_VERSION: &str = "activity-v2";
pub const PREVIOUS_CLASSIFIER_VERSION: &str = "activity-v3";
pub const V4_CLASSIFIER_VERSION: &str = "activity-v4";
pub const CLASSIFIER_VERSION: &str = "activity-v5";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RuntimeActivityMappingDescriptor {
    pub adapter_kind: AdapterKind,
    pub protocol_family: &'static str,
    pub baseline_coverage: &'static str,
    pub registry_entry: &'static str,
}

pub const RUNTIME_ACTIVITY_MAPPINGS: [RuntimeActivityMappingDescriptor; 22] = [
    descriptor(
        AdapterKind::CodexCli,
        "codex-app-server",
        "fine_grained",
        "codex",
    ),
    descriptor(AdapterKind::Pi, "pi-jsonl-rpc-v1", "fine_grained", "pi"),
    descriptor(
        AdapterKind::ZcodeApp,
        crate::zcode::PROTOCOL,
        "fine_grained",
        "zcode",
    ),
    descriptor(AdapterKind::KiloCli, "acp-v1", "run_level", "acp"),
    descriptor(AdapterKind::GooseCli, "acp-v1", "run_level", "acp"),
    descriptor(AdapterKind::OpencodeCli, "acp-v1", "fine_grained", "acp"),
    descriptor(AdapterKind::CopilotCli, "acp-v1", "fine_grained", "acp"),
    descriptor(
        AdapterKind::ClaudeCodeCli,
        "claude-stream-json",
        "fine_grained",
        "claude-code",
    ),
    descriptor(AdapterKind::KiroCli, "acp-v1", "fine_grained", "acp"),
    descriptor(AdapterKind::QoderCli, "acp-v1", "fine_grained", "acp"),
    descriptor(AdapterKind::CodebuddyCli, "acp-v1", "fine_grained", "acp"),
    descriptor(AdapterKind::QwenCode, "acp-v1", "fine_grained", "acp"),
    descriptor(AdapterKind::TraeCnCli, "acp-v1", "fine_grained", "acp"),
    descriptor(AdapterKind::CursorAgent, "acp-v1", "run_level", "acp"),
    descriptor(AdapterKind::HermesCli, "acp-v1", "fine_grained", "acp"),
    descriptor(AdapterKind::MinimaxCodeCli, "acp-v1", "fine_grained", "acp"),
    descriptor(AdapterKind::KimiCodeCli, "acp-v1", "run_level", "acp"),
    descriptor(AdapterKind::GrokBuild, "acp-v1", "run_level", "acp"),
    descriptor(AdapterKind::ClineCli, "acp-v1", "run_level", "cline"),
    descriptor(AdapterKind::CommandCodeCli, "acp-v1", "run_level", "acp"),
    descriptor(
        AdapterKind::DeepseekHarness,
        "acp-v1",
        "fine_grained",
        "acp",
    ),
    descriptor(AdapterKind::AntigravityApp, "acp-v1", "fine_grained", "acp"),
];

const fn descriptor(
    adapter_kind: AdapterKind,
    protocol_family: &'static str,
    baseline_coverage: &'static str,
    registry_entry: &'static str,
) -> RuntimeActivityMappingDescriptor {
    RuntimeActivityMappingDescriptor {
        adapter_kind,
        protocol_family,
        baseline_coverage,
        registry_entry,
    }
}

pub fn descriptor_for(adapter_kind: AdapterKind) -> &'static RuntimeActivityMappingDescriptor {
    RUNTIME_ACTIVITY_MAPPINGS
        .iter()
        .find(|descriptor| descriptor.adapter_kind == adapter_kind)
        .expect("every built-in Adapter must have a Runtime Activity mapping descriptor")
}

pub fn classify(item_type: &str, evidence_kind: &str, payload: &Value) -> (String, Option<String>) {
    let (activity_domain, semantic_kind, _) =
        classify_with_structure(item_type, evidence_kind, payload);
    (activity_domain, semantic_kind)
}

pub(crate) fn classify_with_structure(
    item_type: &str,
    evidence_kind: &str,
    payload: &Value,
) -> (String, Option<String>, bool) {
    classify_with_structure_for_version(CLASSIFIER_VERSION, item_type, evidence_kind, payload)
}

pub(crate) fn classify_with_structure_for_version(
    classifier_version: &str,
    item_type: &str,
    evidence_kind: &str,
    payload: &Value,
) -> (String, Option<String>, bool) {
    if classifier_version == CLASSIFIER_VERSION && payload["runtimeToolType"] == "agent" {
        return structured_domain("tool", "tool.agent");
    }
    let runtime_kind = payload
        .get("kind")
        .and_then(Value::as_str)
        .unwrap_or_default();
    match item_type {
        "commandExecution" => return structured_domain("shell", "shell.execute"),
        "fileChange" => return structured_domain("file", "file.write"),
        "webSearch" => return structured_domain("tool", "tool.web.search"),
        "imageGeneration" => return structured_domain("tool", "tool.image.generate"),
        "mcpToolCall" => return structured_domain("tool", "tool.mcp.call"),
        "dynamicToolCall" | "collabToolCall" | "collabAgentToolCall" => {
            return structured_domain("tool", "tool.call");
        }
        "runtime" | "run" => return structured_domain("runtime", "runtime.run"),
        _ => {}
    }
    let runtime_kind = runtime_kind.to_ascii_lowercase();
    if classifier_version == LEGACY_CLASSIFIER_VERSION
        && matches!(
            runtime_kind.as_str(),
            "search" | "web_search" | "file_search"
        )
    {
        return structured_domain("tool", "tool.web.search");
    }
    match runtime_kind.as_str() {
        "read" | "read_file" | "readfile" => structured_domain("file", "file.read"),
        "edit" | "write" | "write_file" | "apply_patch" => structured_domain("file", "file.write"),
        "execute" | "command" | "terminal" | "shell" => structured_domain("shell", "shell.execute"),
        "file_search" => structured_domain("file", "file.search"),
        "web_search" => structured_domain("tool", "tool.web.search"),
        "search" => structured_domain("tool", "tool.search"),
        "mcp_tool_call" | "tool" => structured_domain("tool", "tool.call"),
        "runtime" | "run" => structured_domain("runtime", "runtime.run"),
        _ => {
            let (activity_domain, semantic_kind) = match evidence_kind {
                "command" => domain("shell", "shell.execute"),
                "file_change" => domain("file", "file.write"),
                "tool_call" | "tool_result" => domain("tool", "tool.call"),
                "runtime_activity" => domain("runtime", "runtime.run"),
                _ => ("unknown".to_string(), None),
            };
            (activity_domain, semantic_kind, false)
        }
    }
}

pub(crate) fn legacy_v1_default_presentation_hint(
    activity_domain: &str,
    semantic_kind: Option<&str>,
) -> Option<String> {
    Some(
        match (activity_domain, semantic_kind) {
            ("shell", _) => "执行 Shell 命令",
            ("file", Some("file.read")) => "读取文件",
            ("file", _) => "修改文件",
            ("tool", Some("tool.web.search")) => "Web 搜索",
            ("tool", _) => "Runtime 工具调用",
            ("runtime", _) => "Agent 正在处理",
            _ => return None,
        }
        .to_string(),
    )
}

pub(crate) fn legacy_v1_structured_presentation_hint(
    item_type: &str,
    item: &Value,
) -> Option<String> {
    match item_type {
        "commandExecution" => command_actions_presentation_hint(item),
        "fileChange" => file_changes_presentation_hint(item),
        _ => None,
    }
}

fn command_actions_presentation_hint(item: &Value) -> Option<String> {
    let actions = item.get("commandActions")?.as_array()?;
    if actions.is_empty() {
        return None;
    }
    let kinds = actions
        .iter()
        .map(|action| action.get("type").and_then(Value::as_str))
        .collect::<Option<Vec<_>>>()?;
    if kinds
        .iter()
        .any(|kind| !matches!(*kind, "read" | "listFiles" | "search"))
    {
        return None;
    }
    if kinds.iter().all(|kind| *kind == "read") {
        let mut paths = actions
            .iter()
            .filter_map(|action| action.get("path").and_then(Value::as_str))
            .filter_map(compact_path_label)
            .collect::<Vec<_>>();
        paths.sort();
        paths.dedup();
        return Some(match paths.as_slice() {
            [path] => format!("读取 {path}"),
            [] => "读取文件".to_string(),
            paths => format!("读取 {} 个文件", paths.len()),
        });
    }
    if kinds.iter().all(|kind| *kind == "listFiles") {
        return Some("列出文件".to_string());
    }
    if kinds.iter().all(|kind| *kind == "search") {
        return Some("搜索项目文件".to_string());
    }
    Some("检索项目文件".to_string())
}

fn file_changes_presentation_hint(item: &Value) -> Option<String> {
    let changes = item.get("changes")?.as_array()?;
    match changes.as_slice() {
        [] => None,
        [change] => {
            let path = change
                .get("path")
                .and_then(Value::as_str)
                .and_then(compact_path_label);
            let verb = match change.pointer("/kind/type").and_then(Value::as_str) {
                Some("add") => "新增",
                Some("delete") => "删除",
                _ => "修改",
            };
            Some(path.map_or_else(|| format!("{verb}文件"), |path| format!("{verb} {path}")))
        }
        changes => Some(format!("修改 {} 个文件", changes.len())),
    }
}

pub(crate) fn legacy_v1_file_operation_presentation_hint(path: &str) -> Option<String> {
    compact_path_label(path).map(|path| format!("修改 {path}"))
}

fn compact_path_label(path: &str) -> Option<String> {
    let path = path.trim().trim_end_matches(['/', '\\']);
    let leaf = path.rsplit(['/', '\\']).next()?.trim();
    if leaf.is_empty() || matches!(leaf, "." | "..") {
        return None;
    }
    let flattened = leaf.split_whitespace().collect::<Vec<_>>().join(" ");
    const MAX_CHARS: usize = 56;
    if flattened.chars().count() <= MAX_CHARS {
        return Some(flattened);
    }
    Some(format!(
        "{}…",
        flattened.chars().take(MAX_CHARS).collect::<String>()
    ))
}

fn domain(activity_domain: &str, semantic_kind: &str) -> (String, Option<String>) {
    (activity_domain.to_string(), Some(semantic_kind.to_string()))
}

fn structured_domain(activity_domain: &str, semantic_kind: &str) -> (String, Option<String>, bool) {
    let (activity_domain, semantic_kind) = domain(activity_domain, semantic_kind);
    (activity_domain, semantic_kind, true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn long_lived_registry_document_tracks_the_executable_catalog() {
        let registry = include_str!("../../../docs/runtime-activity/registry.md");
        assert!(registry.contains(&format!("classifier_version: {CLASSIFIER_VERSION}")));
        for adapter_kind in AdapterKind::ALL {
            let row_marker = format!("| `{}` |", adapter_kind.as_str());
            assert_eq!(
                registry.matches(&row_marker).count(),
                1,
                "Runtime Activity Registry must contain exactly one row for {}",
                adapter_kind.as_str()
            );
        }
    }

    #[test]
    fn current_activity_classifies_structured_kinds_and_unknown_events() {
        for (kind, category, semantic) in [
            ("read", "file", "file.read"),
            ("edit", "file", "file.write"),
            ("execute", "shell", "shell.execute"),
            ("file_search", "file", "file.search"),
            ("search", "tool", "tool.search"),
            ("web_search", "tool", "tool.web.search"),
        ] {
            assert_eq!(
                classify("", "tool_call", &json!({"kind": kind})),
                domain(category, semantic),
                "{kind}"
            );
            if matches!(kind, "file_search" | "search" | "web_search") {
                assert_eq!(
                    classify_with_structure_for_version(
                        LEGACY_CLASSIFIER_VERSION,
                        "",
                        "tool_call",
                        &json!({"kind": kind})
                    ),
                    ("tool".into(), Some("tool.web.search".into()), true),
                    "activity-v1 {kind}"
                );
            }
        }
        assert_eq!(
            classify("", "runtime_activity", &json!({"kind": "future"})),
            domain("runtime", "runtime.run")
        );
    }
}

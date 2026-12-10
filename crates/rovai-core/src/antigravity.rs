use anyhow::{Result, bail};
use serde_json::{Map, Value};
use tokio::process::Command;

pub(crate) fn configure_command(command: &mut Command) {
    // A worker isolates one ACP Session, including its projected HTTP MCP servers.
    command.args(["acp", "--process-per-session"]);
    // Workspace Git inspection must work inside the native sandbox.
    #[cfg(unix)]
    command.env("GIT_CONFIG_GLOBAL", "/dev/null");
    #[cfg(windows)]
    command.env("GIT_CONFIG_GLOBAL", "NUL");
}

pub(crate) fn is_idle_turn_output(message: &Value) -> bool {
    match message["method"].as_str() {
        Some("session/request_permission") => message.get("id").is_some(),
        Some("session/update") if message.get("id").is_none() => matches!(
            message
                .pointer("/params/update/sessionUpdate")
                .and_then(Value::as_str),
            Some(
                "agent_message_chunk"
                    | "agent_thought_chunk"
                    | "user_message_chunk"
                    | "tool_call"
                    | "tool_call_update"
                    | "plan"
            )
        ),
        _ => false,
    }
}

pub(crate) fn permission_flag(values: &Map<String, Value>, key: &str) -> Result<bool> {
    match values.get(key).and_then(Value::as_str) {
        Some("on") => Ok(true),
        Some("off") => Ok(false),
        _ => bail!("Antigravity requires {key} to be on or off"),
    }
}

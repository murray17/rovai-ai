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

pub(crate) fn permission_flag(values: &Map<String, Value>, key: &str) -> Result<bool> {
    match values.get(key).and_then(Value::as_str) {
        Some("on") => Ok(true),
        Some("off") => Ok(false),
        _ => bail!("Antigravity requires {key} to be on or off"),
    }
}

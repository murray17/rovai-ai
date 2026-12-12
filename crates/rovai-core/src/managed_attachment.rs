//! Historical v2 locators are projected from the database even if the file is offline.
use std::path::{Component, Path, PathBuf};

use anyhow::{Context, Result};
use rusqlite::{Connection, OptionalExtension, params};
use uuid::Uuid;

use crate::camp_id::ThreadId;

pub(crate) fn resolve_managed_attachment_path(
    connection: &Connection,
    camp_id: &str,
    attachment_id: &str,
) -> Result<String> {
    ThreadId::parse(camp_id)?;
    Uuid::parse_str(attachment_id).context("Managed Attachment ID is invalid")?;
    let relative: String = connection
        .query_row(
            r#"
            SELECT root_relative_payload_path
            FROM managed_attachment
            WHERE camp_id = ?1 AND id = ?2 AND state = 'available'
            "#,
            params![camp_id, attachment_id],
            |row| row.get(0),
        )
        .optional()?
        .context("Managed Attachment is unavailable")?;
    let relative = Path::new(&relative);
    if relative
        .components()
        .any(|part| !matches!(part, Component::Normal(_)))
    {
        anyhow::bail!("Managed Attachment locator is unsafe");
    }
    let root: String =
        connection.query_row("SELECT rovai_runtime_camp_files_root()", [], |row| {
            row.get(0)
        })?;
    Ok(PathBuf::from(root)
        .join(relative)
        .to_string_lossy()
        .into_owned())
}

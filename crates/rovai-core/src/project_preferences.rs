use crate::{db::Database, skill::SkillLibraryService, skill_projection};
use anyhow::{Context, Result, ensure};
use rusqlite::{Connection, TransactionBehavior, params};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{collections::HashSet, path::Path};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Entry {
    project_path: String,
    name: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub revision: i64,
    projects: Vec<Entry>,
    removed_project_paths: Vec<String>,
}

pub(crate) fn revision(connection: &Connection) -> rusqlite::Result<i64> {
    connection.query_row(
        "SELECT revision FROM host_project_preferences WHERE singleton=1",
        [],
        |row| row.get(0),
    )
}

pub(crate) fn schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    connection.query_row(
        "SELECT count(*)=6 FROM sqlite_schema WHERE name IN (
           'host_project_preferences', 'host_project_directory', 'host_project_directory_insert',
           'host_project_directory_update', 'host_project_on_thread_activation',
           'host_project_on_private_message')",
        [],
        |row| row.get(0),
    )
}

pub(crate) fn migrate(database: &mut Database) -> Result<()> {
    let tx = database
        .connection_mut()
        .transaction_with_behavior(TransactionBehavior::Immediate)?;
    tx.execute_batch(include_str!("project_preferences.sql"))?;
    tx.execute_batch(
        "INSERT INTO schema_migration VALUES(243,datetime('now'));
         UPDATE rovai_data_contract SET projection_schema_version=193,updated_at=datetime('now') WHERE singleton=1;",
    )?;
    tx.commit()?;
    Ok(())
}

fn read(connection: &Connection) -> Result<Snapshot> {
    let mut statement = connection.prepare(
        "SELECT project_path, display_name, removed_at IS NOT NULL
         FROM host_project_directory ORDER BY sort_index, project_path",
    )?;
    let mut rows = statement.query([])?;
    let mut projects = Vec::new();
    let mut removed_project_paths = Vec::new();
    while let Some(row) = rows.next()? {
        if row.get::<_, bool>(2)? {
            removed_project_paths.push(row.get(0)?);
        } else {
            projects.push(Entry {
                project_path: row.get(0)?,
                name: row.get(1)?,
            });
        }
    }
    Ok(Snapshot {
        revision: revision(connection)?,
        projects,
        removed_project_paths,
    })
}

pub fn removed_paths(connection: &Connection) -> Result<Vec<String>> {
    let mut statement = connection
        .prepare("SELECT project_path FROM host_project_directory WHERE removed_at IS NOT NULL")?;
    Ok(statement
        .query_map([], |row| row.get(0))?
        .collect::<rusqlite::Result<_>>()?)
}

fn validate_path(path: &str) -> Result<()> {
    ensure!(!path.contains('\0'), "Invalid project directory");
    skill_projection::validate_persisted_execution_root(path)
}

fn legacy_path(value: &Value) -> Option<&str> {
    let path = value.as_str()?.strip_prefix("directory:")?;
    validate_path(path).ok()?;
    Some(path)
}

fn legacy_items(source: &Value) -> impl Iterator<Item = &Value> {
    source.as_array().into_iter().flatten()
}

fn normalized_name(name: &str) -> Option<String> {
    let name = name.split_whitespace().collect::<Vec<_>>().join(" ");
    (!name.is_empty() && name.chars().count() <= 80).then_some(name)
}

fn append(connection: &Connection, path: &str) -> Result<()> {
    connection.execute(
        "INSERT INTO host_project_directory(project_path,sort_index)
         VALUES(?1,(SELECT COALESCE(MAX(sort_index),0) + 1 FROM host_project_directory))
         ON CONFLICT(project_path) DO NOTHING",
        [path],
    )?;
    Ok(())
}

pub fn initialize(
    database: &mut Database,
    desktop_navigation: Option<&Path>,
    legacy_removed_paths: &[String],
) -> Result<()> {
    let tx = database.connection_mut().transaction()?;
    let initialized = tx.query_row(
        "SELECT initialized FROM host_project_preferences WHERE singleton=1",
        [],
        |row| row.get::<_, bool>(0),
    )?;
    if initialized {
        return Ok(());
    }
    let source = match desktop_navigation.map(std::fs::read) {
        Some(Ok(bytes)) => serde_json::from_slice::<Value>(&bytes).unwrap_or_default(),
        Some(Err(error)) if error.kind() != std::io::ErrorKind::NotFound => {
            eprintln!("Previous Desktop project preferences could not be read: {error}");
            Value::Null
        }
        _ => Value::Null,
    };
    let legacy = if matches!(source["schemaVersion"].as_u64(), Some(1..=8)) {
        source
    } else {
        Value::Null
    };
    let now = chrono::Utc::now().to_rfc3339();
    for (path, removed_at) in legacy_items(&legacy["removedProjects"])
        .filter_map(|entry| {
            Some((
                legacy_path(&entry["targetKey"])?,
                entry["removedAt"].as_str()?,
            ))
        })
        .chain(
            legacy_removed_paths
                .iter()
                .map(|path| (path.as_str(), now.as_str())),
        )
    {
        validate_path(path)?;
        append(&tx, path)?;
        tx.execute(
            "UPDATE host_project_directory SET removed_at=?2 WHERE project_path=?1 AND removed_at IS NULL",
            params![path, removed_at],
        )?;
    }
    let registered: Vec<_> = legacy_items(&legacy["registeredProjects"])
        .filter_map(Value::as_str)
        .filter(|path| validate_path(path).is_ok())
        .collect();
    let existing_paths = {
        let mut statement = tx.prepare(
            "SELECT DISTINCT camp.project_path FROM camp
             WHERE camp.project_binding_kind='directory' AND camp.activation_state='active'
               AND (camp.last_message_sequence > 0 OR EXISTS(
                 SELECT 1 FROM conversation JOIN conversation_message
                   ON conversation_message.conversation_id=conversation.id
                 WHERE conversation.camp_id=camp.id
               ))
             ORDER BY camp.project_path",
        )?;
        statement
            .query_map([], |row| row.get::<_, String>(0))?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let known: HashSet<_> = registered
        .iter()
        .copied()
        .chain(existing_paths.iter().map(String::as_str))
        .collect();
    for path in legacy_items(&legacy["projectOrder"])
        .filter_map(legacy_path)
        .filter(|path| known.contains(path))
        .chain(registered.iter().copied())
        .chain(existing_paths.iter().map(String::as_str))
    {
        if validate_path(path).is_ok() {
            append(&tx, path)?;
        }
    }
    if let Some(names) = legacy["projectNames"].as_object() {
        for (key, value) in names {
            if let (Some(path), Some(name)) = (
                key.strip_prefix("directory:"),
                value.as_str().and_then(normalized_name),
            ) {
                tx.execute(
                    "UPDATE host_project_directory SET display_name=?2 WHERE project_path=?1",
                    params![path, name],
                )?;
            }
        }
    }
    tx.execute(
        "UPDATE host_project_preferences SET initialized=1 WHERE singleton=1",
        [],
    )?;
    tx.commit()?;
    Ok(())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct PathRequest {
    project_path: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct RenameRequest {
    project_path: String,
    name: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct MoveRequest {
    project_path: String,
    before_project_path: Option<String>,
}

pub fn execute(
    database: &mut Database,
    library: &SkillLibraryService,
    data_dir: &Path,
    method: &str,
    params: Value,
) -> Result<Snapshot> {
    let tx = database.connection_mut().transaction()?;
    let mut removed = None;
    match method {
        "preferences.projects.get" => {
            #[derive(Deserialize)]
            #[serde(deny_unknown_fields)]
            struct Empty {}
            let _: Empty = serde_json::from_value(params)?;
        }
        "preferences.projects.restore" => {
            let PathRequest { project_path } = serde_json::from_value(params)?;
            validate_path(&project_path)?;
            let workspace =
                crate::git::select_workspace(Path::new(&project_path), data_dir, false)?;
            ensure!(
                workspace.project_path == project_path,
                "Project directory changed"
            );
            append(&tx, &project_path)?;
            if tx.execute(
                "UPDATE host_project_directory SET removed_at=NULL,
                   sort_index=(SELECT COALESCE(MAX(sort_index),0) + 1 FROM host_project_directory)
                 WHERE project_path=?1 AND removed_at IS NOT NULL",
                [&project_path],
            )? != 0
            {
                skill_projection::restore_project_access(&tx, &project_path)?;
            }
        }
        "preferences.projects.remove" => {
            let PathRequest { project_path } = serde_json::from_value(params)?;
            validate_path(&project_path)?;
            let now = chrono::Utc::now().to_rfc3339();
            if tx.execute(
                "UPDATE host_project_directory SET removed_at=?2 WHERE project_path=?1 AND removed_at IS NULL",
                params![project_path, now],
            )? != 0 {
                skill_projection::suspend_project_access(&tx, &project_path)?;
                removed = Some(project_path);
            }
        }
        "preferences.projects.rename" => {
            let RenameRequest { project_path, name } = serde_json::from_value(params)?;
            validate_path(&project_path)?;
            let name = name
                .as_deref()
                .map(|value| normalized_name(value).context("Invalid project display name"))
                .transpose()?;
            tx.execute(
                "UPDATE host_project_directory SET display_name=?2 WHERE project_path=?1
                   AND removed_at IS NULL AND display_name IS NOT ?2",
                params![project_path, name],
            )?;
        }
        "preferences.projects.move" => {
            let MoveRequest {
                project_path,
                before_project_path,
            } = serde_json::from_value(params)?;
            validate_path(&project_path)?;
            if let Some(anchor) = &before_project_path {
                validate_path(anchor)?;
            }
            move_project(&tx, &project_path, before_project_path.as_deref())?;
        }
        _ => anyhow::bail!("Unknown project preferences operation"),
    }
    let snapshot = read(&tx)?;
    tx.commit()?;
    if let Some(path) = removed {
        if let Err(error) = skill_projection::SkillProjectionReconciler
            .cleanup_removed_execution_root(database, library, Path::new(&path))
        {
            eprintln!("Removed project Skill cleanup deferred: {error:#}");
        }
    }
    Ok(snapshot)
}

fn move_project(connection: &Connection, project_path: &str, anchor: Option<&str>) -> Result<()> {
    let mut statement = connection.prepare(
        "SELECT project_path FROM host_project_directory WHERE removed_at IS NULL
         ORDER BY sort_index, project_path",
    )?;
    let mut order = statement
        .query_map([], |row| row.get::<_, String>(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let Some(from) = order.iter().position(|path| path == project_path) else {
        return Ok(());
    };
    if anchor == Some(project_path) || order.get(from + 1).map(String::as_str) == anchor {
        return Ok(());
    }
    let path = order.remove(from);
    let to = match anchor {
        None => order.len(),
        Some(anchor) => {
            let Some(index) = order.iter().position(|path| path == anchor) else {
                return Ok(());
            };
            index
        }
    };
    order.insert(to, path);
    for (position, path) in order.iter().enumerate() {
        connection.execute(
            "UPDATE host_project_directory SET sort_index=?2 WHERE project_path=?1 AND sort_index != ?2",
            params![path, position as i64],
        )?;
    }
    Ok(())
}

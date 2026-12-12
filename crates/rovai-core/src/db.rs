#[cfg(all(test, feature = "slow-tests"))]
#[path = "db_live_directory_probe.rs"]
mod live_directory_probe;
#[cfg(all(test, feature = "slow-tests"))]
pub(crate) use live_directory_probe::verify_large_directory;

#[path = "db_automation_naming.rs"]
mod automation_naming;
#[path = "db_channel_native.rs"]
mod channel_native;
#[path = "db_goose.rs"]
mod goose;
#[path = "db_hermes.rs"]
mod hermes;
#[path = "db_kilo.rs"]
mod kilo;
#[path = "db_memory_capability.rs"]
mod memory_capability;
#[path = "db_message_mutations.rs"]
mod message_mutations;
#[path = "db_one_on_one.rs"]
mod one_on_one;
#[path = "db_quote_text.rs"]
mod quote_text;
#[path = "db_retire_independent_chat.rs"]
mod retire_independent_chat;
#[path = "db_run_continuation.rs"]
mod run_continuation;
#[path = "db_runcard_usage.rs"]
mod runcard_usage;
#[path = "db_steer.rs"]
mod steer;
#[path = "db_subagent.rs"]
mod subagent;
#[path = "db_thread_archive.rs"]
mod thread_archive;
#[path = "db_upgrade_source.rs"]
mod upgrade_source;

use std::{
    collections::{BTreeMap, BTreeSet},
    path::{Path, PathBuf},
    time::{Duration, Instant},
};

use anyhow::{Context, Result};
use rusqlite::{
    Connection, ErrorCode, OpenFlags, OptionalExtension, Transaction, TransactionBehavior, params,
};
use serde::Serialize;
#[cfg(all(test, feature = "extended-tests"))]
use serde_json::json;
use uuid::Uuid;

use crate::agent_identity::{LUOKE_AGENT_ID, MIANZHI_AGENT_ID, MUWA_AGENT_ID, QILU_AGENT_ID};
#[cfg(all(test, feature = "extended-tests"))]
use crate::command::canonical_json_digest;
use crate::database_admission::{
    AuthorityBlock, AuthorityPathError, ExistingAuthorityOpen, MigrationAuthorityOpen,
    MigrationOperation, NewAuthorityTarget,
};
use crate::member_avatar::{
    LUOKE_AVATAR_REF, MIANZHI_AVATAR_REF, MUWA_AVATAR_REF, QILU_AVATAR_REF,
};

#[cfg(all(test, feature = "extended-tests"))]
pub(crate) fn downgrade_to_0_5_22(connection: &Connection) {
    quote_text::downgrade_message_routing_for_test(connection);
}

#[cfg(all(test, feature = "extended-tests"))]
pub(crate) fn downgrade_to_0_5_0(connection: &Connection) {
    automation_naming::downgrade_for_test(connection);
}

#[cfg(test)]
pub(crate) fn assert_subagent_classifier_upgrade(database: &mut Database) {
    subagent::assert_upgrade(database);
}

#[cfg(all(test, feature = "extended-tests"))]
pub(crate) fn assert_native_channel_upgrade(database: &mut Database) {
    channel_native::assert_upgrade(database);
}

#[cfg(all(test, feature = "slow-tests"))]
pub(crate) fn assert_quote_text_upgrade(database: &mut Database) {
    quote_text::assert_upgrade(database);
}

#[cfg(all(test, feature = "slow-tests"))]
pub(crate) use quote_text::assert_edited_message_upgrade;

#[cfg(all(test, feature = "slow-tests"))]
pub(crate) fn migrate_per_run_context_fixture(database: &mut Database) {
    quote_text::downgrade_per_run_context_for_test(database.connection());
    let before = public_history_claim_preserved_evidence_digest(database.connection()).unwrap();
    database.migrate().unwrap();
    assert_eq!(
        before,
        public_history_claim_preserved_evidence_digest(database.connection()).unwrap()
    );
}

#[cfg(all(test, feature = "extended-tests"))]
pub(crate) fn migrate_v48_context_fixture(database: &mut Database) {
    quote_text::downgrade_message_routing_for_test(database.connection());
    let evidence = public_history_claim_preserved_evidence_digest(database.connection()).unwrap();
    database.connection().execute_batch("CREATE TEMP TRIGGER reject_routing_context_receipt BEFORE INSERT ON schema_migration WHEN NEW.version=244 BEGIN SELECT RAISE(ABORT,'message routing context rollback'); END;").unwrap();
    assert!(
        quote_text::migrate_message_routing(database)
            .unwrap_err()
            .to_string()
            .contains("message routing context rollback")
    );
    assert!(quote_text::schema_matches(database.connection(), 193).unwrap());
    assert!(!database.schema_migration_applied(244).unwrap());
    assert_eq!(
        evidence,
        public_history_claim_preserved_evidence_digest(database.connection()).unwrap()
    );
    database
        .connection()
        .execute_batch("DROP TRIGGER reject_routing_context_receipt")
        .unwrap();
    quote_text::migrate_message_routing(database).unwrap();
    assert!(quote_text::schema_matches(database.connection(), 194).unwrap());
    assert_eq!(
        evidence,
        public_history_claim_preserved_evidence_digest(database.connection()).unwrap()
    );
}

fn expand_closed_set(
    transaction: &Transaction<'_>,
    table: &str,
    source: &str,
    expanded: &str,
) -> Result<()> {
    let create_sql: String = transaction.query_row(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?1",
        [table],
        |row| row.get(0),
    )?;
    if create_sql.contains(expanded) && (!source.contains(expanded) || !create_sql.contains(source))
    {
        return Ok(());
    }
    if !create_sql.contains(source) {
        anyhow::bail!("Runtime migration could not prove the admitted {table} closed-set shape");
    }
    let definition = create_sql
        .find('(')
        .map(|offset| &create_sql[offset..])
        .with_context(|| format!("Runtime migration could not read the {table} definition"))?;
    let replacement_table = format!("{table}_expanded");
    let replacement_sql =
        format!("CREATE TABLE \"{replacement_table}\" {definition}").replace(source, expanded);
    if !replacement_sql.contains(expanded) {
        anyhow::bail!("Runtime migration could not expand the {table} closed set");
    }

    let dependent_schema = {
        let mut statement = transaction.prepare(
            "SELECT sql FROM sqlite_master
             WHERE tbl_name = ?1 AND type IN ('index', 'trigger')
               AND sql IS NOT NULL
             ORDER BY CASE type WHEN 'index' THEN 0 ELSE 1 END, name",
        )?;
        statement
            .query_map([table], |row| row.get::<_, String>(0))?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let columns = {
        let mut statement = transaction.prepare(&format!("PRAGMA table_info('{table}')"))?;
        statement
            .query_map([], |row| row.get::<_, String>(1))?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    if columns.is_empty() {
        anyhow::bail!("Runtime migration found no columns for {table}");
    }
    let columns = columns
        .iter()
        .map(|column| format!("\"{}\"", column.replace('"', "\"\"")))
        .collect::<Vec<_>>()
        .join(", ");

    transaction.execute_batch(&replacement_sql)?;
    transaction.execute_batch(&format!(
        "INSERT INTO \"{replacement_table}\" ({columns}) SELECT {columns} FROM \"{table}\";
         DROP TABLE \"{table}\";
         ALTER TABLE \"{replacement_table}\" RENAME TO \"{table}\";"
    ))?;
    for schema in dependent_schema {
        transaction.execute_batch(&schema)?;
    }
    Ok(())
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct V2RecoverySummary {
    pub runs_waiting_for_recovery: i64,
    pub accepted_input_recovery_blockers_created: i64,
    pub actions_returned_to_prepared: i64,
    pub actions_marked_unknown: i64,
    pub intercepted_actions_failed_closed: i64,
    pub action_approvals_cancelled: i64,
    pub deliveries_returned_to_pending: i64,
    pub authorization_deliveries_failed_closed: i64,
    pub input_deliveries_marked_unknown: i64,
}

pub struct Database {
    pub(crate) execution_wake: crate::execution_wake::ExecutionWake,
    pub(crate) message_changes: Option<tokio::sync::mpsc::UnboundedSender<String>>,
    pub(crate) execution_text: crate::execution_text::ExecutionTextBuffer,
    connection: Connection,
    path: PathBuf,
    runtime_camp_files_root: PathBuf,
    runtime_camp_files_root_identity_digest: String,
}

pub(crate) const CURRENT_DATA_CONTRACT_VERSION: &str = "v1.72";
pub(crate) const CURRENT_PROJECTION_SCHEMA_VERSION: i64 = 194;
// The first 0.5.0 release finished migration 214. Earlier layouts need an older upgrader.
const MIN_UPGRADE_SCHEMA: i64 = 164;

#[derive(Debug)]
pub struct DatabaseOpenError {
    code: &'static str,
    message: String,
    authority_block: Option<Box<AuthorityBlock>>,
}

impl DatabaseOpenError {
    pub fn retryable(&self) -> bool {
        matches!(self.authority_block(), Some(AuthorityBlock::Busy { .. }))
            || matches!(
                self.code,
                "authority_sqlite_transient" | "authority_io_transient"
            )
    }
    pub fn code(&self) -> &'static str {
        self.code
    }

    pub fn authority_block(&self) -> Option<&AuthorityBlock> {
        self.authority_block.as_deref()
    }

    fn operation(
        code: &'static str,
        operation: &str,
        path: &Path,
        error: impl std::fmt::Display,
    ) -> Self {
        Self {
            code,
            message: format!("failed to {operation} {}: {error}", path.display()),
            authority_block: None,
        }
    }

    fn contract_changed(path: &Path) -> Self {
        Self {
            code: "authority_contract_changed",
            message: format!(
                "authority data contract changed before opening {}",
                path.display()
            ),
            authority_block: Some(Box::new(AuthorityBlock::IdentityChanged {
                target: path.to_path_buf(),
                stage: crate::database_admission::BusyStage::Revalidation,
            })),
        }
    }
}

impl From<AuthorityPathError> for DatabaseOpenError {
    fn from(error: AuthorityPathError) -> Self {
        match error {
            AuthorityPathError::Blocked(block) => Self {
                code: "authority_ticket_blocked",
                message: format!("authority ticket was blocked: {block:?}"),
                authority_block: Some(block),
            },
            AuthorityPathError::Infrastructure(error) => Self {
                code: if error.retryable {
                    "authority_io_transient"
                } else {
                    "authority_ticket_infrastructure_failed"
                },
                message: error.message,
                authority_block: None,
            },
        }
    }
}

impl std::fmt::Display for DatabaseOpenError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(&self.message)
    }
}

impl std::error::Error for DatabaseOpenError {}

#[derive(Debug)]
pub struct DatabaseInitializeError(DatabaseOpenError);

impl DatabaseInitializeError {
    pub fn code(&self) -> &'static str {
        self.0.code()
    }

    pub fn authority_block(&self) -> Option<&AuthorityBlock> {
        self.0.authority_block()
    }
}

impl From<DatabaseOpenError> for DatabaseInitializeError {
    fn from(error: DatabaseOpenError) -> Self {
        Self(error)
    }
}

impl From<AuthorityPathError> for DatabaseInitializeError {
    fn from(error: AuthorityPathError) -> Self {
        Self(DatabaseOpenError::from(error))
    }
}

impl std::fmt::Display for DatabaseInitializeError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        self.0.fmt(formatter)
    }
}

impl std::error::Error for DatabaseInitializeError {}

#[derive(Debug)]
pub struct DatabaseMigrationError {
    pub(crate) code: String,
    pub(crate) message: String,
    pub(crate) retryable: bool,
    pub(crate) authority_block: Option<Box<AuthorityBlock>>,
}

impl DatabaseMigrationError {
    pub fn code(&self) -> &str {
        &self.code
    }

    pub fn retryable(&self) -> bool {
        self.retryable
    }

    pub fn authority_block(&self) -> Option<&AuthorityBlock> {
        self.authority_block.as_deref()
    }

    pub(crate) fn operation(code: &str, message: &str, retryable: bool) -> Self {
        Self {
            code: code.to_string(),
            message: message.to_string(),
            retryable,
            authority_block: None,
        }
    }

    pub(crate) fn blocked(block: AuthorityBlock, message: &str) -> Self {
        Self {
            code: "authority_migration_blocked".to_string(),
            message: message.to_string(),
            retryable: matches!(block, AuthorityBlock::Busy { .. }),
            authority_block: Some(Box::new(block)),
        }
    }
}

impl std::fmt::Display for DatabaseMigrationError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(&self.message)
    }
}

impl std::error::Error for DatabaseMigrationError {}

#[cfg(test)]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum TestDatabaseOpenMode {
    FastIsolated,
    ProductionLike,
}

const PRE_SUBAGENT_CLASSIFIER_VERSION: &str = "activity-v4";

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct DatabaseContractMarker {
    pub contract_version: String,
    pub projection_schema_version: i64,
    pub classifier_version: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum DatabaseContractClassification {
    Current(DatabaseContractMarker),
    SupportedMigrationSource(DatabaseContractMarker),
    Unknown(Option<DatabaseContractMarker>),
}

fn read_contract_marker(
    connection: &Connection,
) -> rusqlite::Result<Option<DatabaseContractMarker>> {
    let marker_table: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='rovai_data_contract')",
        [], |row| row.get(0))?;
    if !marker_table {
        return Ok(None);
    }
    connection.query_row(
        "SELECT contract_version, projection_schema_version, classifier_version FROM rovai_data_contract WHERE singleton=1",
        [], |row| Ok(DatabaseContractMarker { contract_version: row.get(0)?, projection_schema_version: row.get(1)?, classifier_version: row.get(2)? })
    ).optional()
}

pub(crate) fn classify_startup_contract(
    connection: &Connection,
) -> rusqlite::Result<DatabaseContractClassification> {
    let Some(marker) = read_contract_marker(connection)? else {
        return Ok(DatabaseContractClassification::Unknown(None));
    };
    if marker.projection_schema_version > CURRENT_PROJECTION_SCHEMA_VERSION {
        return Ok(DatabaseContractClassification::Unknown(Some(marker)));
    }
    if marker.contract_version == CURRENT_DATA_CONTRACT_VERSION
        && marker.projection_schema_version == CURRENT_PROJECTION_SCHEMA_VERSION
    {
        let core_tables: i64 = connection.query_row(
            "SELECT count(*) FROM sqlite_master WHERE type='table' AND name IN ('schema_migration','agent_profile','camp','camp_message','agent_run','canonical_runtime_activity','event_log')",
            [], |row| row.get(0))?;
        if core_tables != 7
            || marker.classifier_version != crate::canonical_activity::CLASSIFIER_VERSION
        {
            return Ok(DatabaseContractClassification::Unknown(Some(marker)));
        }
        let complete: bool = connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM schema_migration WHERE version=?1) AND NOT EXISTS(SELECT 1 FROM schema_migration WHERE version>?1)",
            [CURRENT_PROJECTION_SCHEMA_VERSION + 50], |row| row.get(0))?;
        // The marker and final receipt commit together. Historical receipt and
        // feature-shape validation belongs to the corresponding upgrade path.
        return Ok(if complete {
            DatabaseContractClassification::Current(marker)
        } else {
            DatabaseContractClassification::Unknown(Some(marker))
        });
    }
    classify_upgrade_source(connection, marker)
}

pub(crate) fn classify_database_contract(
    connection: &Connection,
) -> rusqlite::Result<DatabaseContractClassification> {
    let Some(marker) = read_contract_marker(connection)? else {
        return Ok(DatabaseContractClassification::Unknown(None));
    };
    classify_upgrade_source(connection, marker)
}

fn classify_upgrade_source(
    connection: &Connection,
    marker: DatabaseContractMarker,
) -> rusqlite::Result<DatabaseContractClassification> {
    let schema = marker.projection_schema_version;
    if marker.contract_version != CURRENT_DATA_CONTRACT_VERSION
        || !(MIN_UPGRADE_SCHEMA..=CURRENT_PROJECTION_SCHEMA_VERSION).contains(&schema)
    {
        return Ok(DatabaseContractClassification::Unknown(Some(marker)));
    }
    let required_tables: i64 = connection.query_row(
        "SELECT count(*) FROM sqlite_master WHERE type='table' AND name IN ('schema_migration','canonical_runtime_activity')",
        [], |row| row.get(0),
    )?;
    if required_tables != 2 {
        return Ok(DatabaseContractClassification::Unknown(Some(marker)));
    }
    if (183..=187).contains(&schema) {
        // Only the short-lived internal layouts can reach migration 238. Their
        // widened constraints deliberately differ from the release fingerprints.
        let recognized = marker.classifier_version == crate::canonical_activity::CLASSIFIER_VERSION
            && retire_independent_chat::recognizes_source(connection, schema)?;
        return Ok(if recognized {
            DatabaseContractClassification::SupportedMigrationSource(marker)
        } else {
            DatabaseContractClassification::Unknown(Some(marker))
        });
    }
    let expected_migration = schema + 50;
    let completed: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM schema_migration WHERE version=?1)",
        [expected_migration],
        |row| row.get(0),
    )?;
    let valid = completed
        && (schema < 193 || crate::project_preferences::schema_matches(connection)?)
        && (schema < 191 || connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE type='index' AND name='automation_notification_pending_at' AND tbl_name='automation_notification_delivery')",
            [], |row| row.get::<_, bool>(0),
        )?)
        && (schema < 190 || steer::agent_steer_schema_matches(connection)?)
        && (schema < 189 || one_on_one::schema_matches(connection)?)
        && (schema < 181
            || run_continuation::retired_schema_matches(connection)?)
        && (!(177..=180).contains(&schema)
            || message_mutations::waiting_continuation_schema_matches(connection)?)
        && (schema < 180
            || thread_archive::schema_matches(connection)?)
        && (schema < 179 || message_fts_retired(connection)?)
        && (schema < 178
            || message_mutations::indexed_inputs_schema_matches(connection)?)
        && (schema < 177
            || message_mutations::schema_matches(connection)?)
        && (schema < 176
            || runcard_usage::schema_matches(connection)?)
        && (schema < 174
            || memory_capability::schema_matches(connection)?
            || goose::schema_matches(connection)?)
        && (schema < 173 || kilo::schema_matches(connection)?)
        && (schema < 175
            || (memory_capability::schema_matches(connection)?
                && goose::schema_matches(connection)?))
        && (schema < 170
            || channel_native::schema_matches(connection)?)
        && (schema < 168
            || quote_text::schema_matches(connection, schema)?)
        && (schema < 167
            || hermes::rules_schema_matches(connection)?)
        && (schema < 166 || hermes::schema_matches(connection)?)
        && (schema < 165
            || automation_naming::schema_matches(connection)?)
        && marker.classifier_version == if schema >= 169 {
            crate::canonical_activity::CLASSIFIER_VERSION
        } else {
            PRE_SUBAGENT_CLASSIFIER_VERSION
        }
        && upgrade_source::matches(connection)?;
    Ok(if !valid {
        DatabaseContractClassification::Unknown(Some(marker))
    } else if schema == CURRENT_PROJECTION_SCHEMA_VERSION {
        DatabaseContractClassification::Current(marker)
    } else {
        DatabaseContractClassification::SupportedMigrationSource(marker)
    })
}

fn message_fts_retired(connection: &Connection) -> rusqlite::Result<bool> {
    connection.query_row(
        "SELECT NOT EXISTS(SELECT 1 FROM sqlite_master WHERE name IN (
            'camp_message_fts', 'camp_message_fts_insert',
            'camp_message_fts_delete', 'camp_message_fts_update'
         ))",
        [],
        |row| row.get(0),
    )
}

#[cfg(all(test, feature = "extended-tests"))]
fn public_history_claim_preserved_evidence_digest(connection: &Connection) -> Result<String> {
    let manifests = {
        let mut statement = connection.prepare(
            "SELECT id, run_fact_digest, rendered_payload_digest, attachment_digest, \
                    context_delivery_profile_digest, current_input_skill_resolution_digest \
             FROM context_manifest ORDER BY id",
        )?;
        statement
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, Option<String>>(1)?,
                    row.get::<_, Option<String>>(2)?,
                    row.get::<_, Option<String>>(3)?,
                    row.get::<_, Option<String>>(4)?,
                    row.get::<_, Option<String>>(5)?,
                ))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let inputs = {
        let mut statement = connection.prepare(
            "SELECT agent_run_id, ordinal, message_id, message_content_digest, context_manifest_version \
             FROM agent_run_input ORDER BY agent_run_id, ordinal",
        )?;
        statement
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, i64>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, i64>(4)?,
                ))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let bootstraps = {
        let mut statement = connection.prepare(
            "SELECT id, session_charter_digest, memory_entrypoint_digest, authorization_basis_digest \
             FROM native_session_bootstrap_evidence ORDER BY id",
        )?;
        statement
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                ))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let skills = {
        let mut statement = connection.prepare(
            "SELECT context_manifest_id, section_digest, omitted_json \
             FROM context_additional_skills_evidence ORDER BY context_manifest_id",
        )?;
        statement
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, Option<String>>(1)?,
                    row.get::<_, String>(2)?,
                ))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    canonical_json_digest(&json!({
        "manifests": manifests,
        "inputs": inputs,
        "bootstraps": bootstraps,
        "skills": skills,
    }))
}

const DSH_RUNTIME_TABLES: [&str; 5] = [
    "adapter_installation",
    "agent_profile",
    "bootstrap_redelivery_requirement",
    "compaction_detector_policy",
    "native_session_compaction_observer_lease",
];
const DSH_SKILL_TABLES: [&str; 2] = ["skill_group_assignment", "skill_projection_observation"];

fn runtime_catalog_schema_contains(
    connection: &Connection,
    runtime: &str,
    skill: &str,
) -> rusqlite::Result<bool> {
    for (tables, token) in [
        (&DSH_RUNTIME_TABLES[..], runtime),
        (&DSH_SKILL_TABLES[..], skill),
    ] {
        for table in tables {
            let sql: String = connection.query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name=?1",
                [table],
                |row| row.get(0),
            )?;
            if !sql.contains(token) {
                return Ok(false);
            }
        }
    }
    Ok(true)
}

fn rewrite_runtime_catalog_closed_sets(
    transaction: &Transaction<'_>,
    runtime: (&str, &str),
    skill: (&str, &str),
    reverse: bool,
) -> Result<()> {
    let triggers = {
        let mut query = transaction.prepare(
            "SELECT name,sql FROM sqlite_master WHERE type='trigger' AND sql IS NOT NULL ORDER BY name"
        )?;
        query
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    for (name, _) in &triggers {
        transaction.execute_batch(&format!("DROP TRIGGER \"{}\"", name.replace('"', "\"\"")))?;
    }
    for (tables, (old, new)) in [
        (&DSH_RUNTIME_TABLES[..], runtime),
        (&DSH_SKILL_TABLES[..], skill),
    ] {
        for table in tables {
            expand_closed_set(
                transaction,
                table,
                if reverse { new } else { old },
                if reverse { old } else { new },
            )?;
        }
    }
    for (_, sql) in triggers {
        transaction.execute_batch(&sql)?;
    }
    Ok(())
}

#[cfg(test)]
fn connection_has_current_data_contract(connection: &Connection) -> rusqlite::Result<bool> {
    Ok(matches!(
        classify_database_contract(connection)?,
        DatabaseContractClassification::Current(_)
    ))
}

fn table_columns(connection: &Connection, table: &str) -> Result<Vec<String>> {
    let mut statement = connection.prepare(&format!("PRAGMA table_info({table})"))?;
    Ok(statement
        .query_map([], |row| row.get::<_, String>(1))?
        .collect::<rusqlite::Result<Vec<_>>>()?)
}

fn register_runtime_camp_files_functions(
    connection: &Connection,
    root: &Path,
    root_identity_digest: &str,
) -> Result<()> {
    let root = root
        .to_str()
        .context("Runtime Camp Files Root is not valid UTF-8")?
        .to_string();
    let identity = root_identity_digest.to_string();
    connection.create_scalar_function(
        "rovai_runtime_camp_files_root",
        0,
        rusqlite::functions::FunctionFlags::SQLITE_DETERMINISTIC,
        move |_| Ok(root.clone()),
    )?;
    connection.create_scalar_function(
        "rovai_runtime_camp_files_root_identity_digest",
        0,
        rusqlite::functions::FunctionFlags::SQLITE_DETERMINISTIC,
        move |_| Ok(identity.clone()),
    )?;
    Ok(())
}

fn open_existing_authority_connection(
    path: &Path,
) -> std::result::Result<Connection, DatabaseOpenError> {
    let connection = Connection::open_with_flags(
        path,
        OpenFlags::SQLITE_OPEN_READ_WRITE
            | OpenFlags::SQLITE_OPEN_NO_MUTEX
            | OpenFlags::SQLITE_OPEN_NOFOLLOW,
    )
    .map_err(|error| {
        database_sqlite_open_error(
            "authority_open_failed",
            "open admitted authority database",
            path,
            crate::database_admission::BusyStage::Open,
            error,
        )
    })?;
    connection
        .busy_timeout(Duration::from_secs(5))
        .map_err(|error| {
            database_sqlite_open_error(
                "authority_busy_timeout_failed",
                "configure authority busy timeout for",
                path,
                crate::database_admission::BusyStage::Open,
                error,
            )
        })?;
    Ok(connection)
}

fn database_sqlite_open_error(
    code: &'static str,
    operation: &str,
    path: &Path,
    stage: crate::database_admission::BusyStage,
    error: rusqlite::Error,
) -> DatabaseOpenError {
    let sqlite_code = match &error {
        rusqlite::Error::SqliteFailure(sqlite, _) => Some(sqlite.code),
        _ => None,
    };
    if matches!(
        sqlite_code,
        Some(ErrorCode::DatabaseBusy | ErrorCode::DatabaseLocked)
    ) {
        return DatabaseOpenError {
            code: "authority_sqlite_busy",
            message: format!(
                "authority database is busy while attempting to {operation} {}",
                path.display()
            ),
            authority_block: Some(Box::new(AuthorityBlock::Busy { stage })),
        };
    }
    if crate::database_admission::sqlite_error_is_transient(&error) {
        return DatabaseOpenError::operation("authority_sqlite_transient", operation, path, error);
    }
    DatabaseOpenError::operation(code, operation, path, error)
}

fn configure_runtime_connection(
    connection: &Connection,
    path: &Path,
) -> std::result::Result<(), DatabaseOpenError> {
    let map_error = |error| {
        database_sqlite_open_error(
            "authority_runtime_configuration_failed",
            "configure runtime SQLite connection for",
            path,
            crate::database_admission::BusyStage::Open,
            error,
        )
    };
    let mode: String = connection
        .query_row("PRAGMA journal_mode = WAL", [], |row| row.get(0))
        .map_err(map_error)?;
    if !mode.eq_ignore_ascii_case("wal") {
        return Err(DatabaseOpenError {
            code: "authority_runtime_journal_mode_unavailable",
            message: format!(
                "authority database {} could not enable WAL (retained {mode})",
                path.display()
            ),
            authority_block: None,
        });
    }
    connection
        .execute_batch(
            "PRAGMA foreign_keys = ON; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;",
        )
        .map_err(map_error)
}

/// Table rebuilds temporarily disable FK enforcement. Validate only their local
/// write set and inbound FK dependents, before the same transaction commits its
/// receipt. Schema metadata discovery does not scan unaffected historical rows.
fn validate_migration_foreign_keys(transaction: &Transaction<'_>, tables: &[&str]) -> Result<()> {
    let mut affected = tables
        .iter()
        .map(|table| (*table).to_string())
        .collect::<BTreeSet<_>>();
    let mut statement = transaction.prepare(
        "SELECT child.name, fk.\"table\" FROM sqlite_schema AS child
         JOIN pragma_foreign_key_list(child.name) AS fk WHERE child.type = 'table'",
    )?;
    for relation in statement.query_map([], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
    })? {
        let (child, parent) = relation?;
        if tables
            .iter()
            .any(|table| parent.eq_ignore_ascii_case(table))
        {
            affected.insert(child);
        }
    }
    for table in &affected {
        if !transaction.query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = ?1)",
            [table],
            |row| row.get::<_, bool>(0),
        )? {
            continue;
        }
        let violation = transaction
            .query_row(
                "SELECT \"table\", rowid FROM pragma_foreign_key_check(?1) LIMIT 1",
                [table],
                |row| Ok((row.get::<_, String>(0)?, row.get::<_, Option<i64>>(1)?)),
            )
            .optional()?;
        if let Some((table, row)) = violation {
            anyhow::bail!("migration would leave a foreign-key violation in {table} row {row:?}");
        }
    }
    Ok(())
}

fn migration_schema_objects(
    transaction: &Transaction<'_>,
    table: &str,
    include_referencing_triggers: bool,
) -> Result<Vec<(String, String, String)>> {
    let mut statement = transaction.prepare(
        r#"
        SELECT type, name, sql
        FROM sqlite_master
        WHERE sql IS NOT NULL
          AND (
              (tbl_name = ?1 AND type IN ('index', 'trigger'))
              OR (?2 AND type = 'trigger' AND instr(lower(sql), lower(?1)) > 0)
          )
        ORDER BY type, name
        "#,
    )?;
    Ok(statement
        .query_map(params![table, include_referencing_triggers], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?)
}

fn drop_rebuild_triggers(
    transaction: &Transaction<'_>,
    objects: &[(String, String, String)],
) -> Result<()> {
    for (object_type, name, _) in objects {
        if object_type == "trigger" {
            transaction
                .execute_batch(&format!("DROP TRIGGER \"{}\";", name.replace('"', "\"\"")))?;
        }
    }
    Ok(())
}

fn restore_rebuild_schema_objects(
    transaction: &Transaction<'_>,
    table: &str,
    objects: Vec<(String, String, String)>,
) -> Result<()> {
    for (_, name, sql) in objects {
        transaction
            .execute_batch(&sql)
            .with_context(|| format!("v140 failed to restore {table} schema object {name}"))?;
    }
    Ok(())
}

fn run_bootstrap_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    connection.query_row(r#"
        SELECT EXISTS(SELECT 1 FROM pragma_index_list('native_session_bootstrap_evidence') idx
            WHERE idx.name='native_session_bootstrap_binding_idx' AND idx."unique"=0 AND idx.partial=0
              AND (SELECT count(*) FROM pragma_index_xinfo(idx.name) WHERE key=1)=2
              AND EXISTS(SELECT 1 FROM pragma_index_xinfo(idx.name) WHERE key=1 AND seqno=0 AND name='native_binding_id' AND "desc"=0 AND coll='BINARY')
              AND EXISTS(SELECT 1 FROM pragma_index_xinfo(idx.name) WHERE key=1 AND seqno=1 AND name='native_binding_generation' AND "desc"=0 AND coll='BINARY'))
        AND NOT EXISTS(SELECT 1 FROM pragma_index_list('native_session_bootstrap_evidence') WHERE "unique"=1 AND origin!='pk')
    "#, [], |row| row.get(0))
}

fn rebuild_table_v171(
    transaction: &Transaction<'_>,
    table: &str,
    target_schema: &str,
    omitted_columns: &[&str],
    retired_objects: &[&str],
) -> Result<()> {
    let destination = format!("{table}_v171");
    anyhow::ensure!(
        target_schema.contains(&format!("CREATE TABLE {destination}")),
        "v171 replacement table name is invalid for {table}"
    );
    let objects = migration_schema_objects(transaction, table, true)?;
    transaction.execute_batch(target_schema)?;
    let columns = table_columns(transaction, table)?
        .into_iter()
        .filter(|column| !omitted_columns.contains(&column.as_str()))
        .map(|column| format!("\"{}\"", column.replace('"', "\"\"")))
        .collect::<Vec<_>>()
        .join(", ");
    drop_rebuild_triggers(transaction, &objects)?;
    transaction.execute_batch(&format!(
        "INSERT INTO {destination}({columns}) SELECT {columns} FROM {table}; \
         DROP TABLE {table}; ALTER TABLE {destination} RENAME TO {table};"
    ))?;
    restore_rebuild_schema_objects(
        transaction,
        table,
        objects
            .into_iter()
            .filter(|(_, name, _)| !retired_objects.contains(&name.as_str()))
            .collect(),
    )
}

fn replacement_table_schema_v171(source: String, table: &str) -> String {
    let quoted = format!("CREATE TABLE \"{table}\"");
    let plain = format!("CREATE TABLE {table}");
    let replacement = format!("CREATE TABLE {table}_v171");
    if source.contains(&quoted) {
        source.replacen(&quoted, &replacement, 1)
    } else {
        source.replacen(&plain, &replacement, 1)
    }
}

fn finalize_staged_authority(
    connection: &Connection,
    path: &Path,
) -> std::result::Result<(), DatabaseOpenError> {
    connection
        .execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")
        .map_err(|error| {
            database_sqlite_open_error(
                "authority_staging_checkpoint_failed",
                "checkpoint staged authority database",
                path,
                crate::database_admission::BusyStage::Revalidation,
                error,
            )
        })?;
    let journal_mode: String = connection
        .query_row("PRAGMA journal_mode = DELETE", [], |row| row.get(0))
        .map_err(|error| {
            database_sqlite_open_error(
                "authority_staging_journal_mode_failed",
                "finalize staged authority journal mode for",
                path,
                crate::database_admission::BusyStage::Revalidation,
                error,
            )
        })?;
    if !journal_mode.eq_ignore_ascii_case("delete") {
        return Err(DatabaseOpenError {
            code: "authority_staging_journal_mode_unexpected",
            message: format!(
                "staged authority database {} retained unexpected journal mode {journal_mode}",
                path.display()
            ),
            authority_block: None,
        });
    }
    Ok(())
}

#[cfg(all(test, feature = "extended-tests"))]
fn validate_staged_authority(
    connection: &Connection,
    path: &Path,
) -> std::result::Result<(), DatabaseOpenError> {
    if !matches!(
        classify_database_contract(connection).map_err(|error| {
            database_sqlite_open_error(
                "authority_migration_contract_validation_failed",
                "validate migrated authority contract for",
                path,
                crate::database_admission::BusyStage::ContractQuery,
                error,
            )
        })?,
        DatabaseContractClassification::Current(_)
    ) {
        return Err(DatabaseOpenError::contract_changed(path));
    }
    let quick_check: String = connection
        .query_row("PRAGMA quick_check", [], |row| row.get(0))
        .map_err(|error| {
            database_sqlite_open_error(
                "authority_migration_quick_check_failed",
                "run quick_check on migrated authority copy",
                path,
                crate::database_admission::BusyStage::ContractQuery,
                error,
            )
        })?;
    if quick_check != "ok" {
        return Err(DatabaseOpenError {
            code: "authority_migration_quick_check_rejected",
            message: format!(
                "migrated authority copy {} failed quick_check: {quick_check}",
                path.display()
            ),
            authority_block: None,
        });
    }
    let mut foreign_key_check =
        connection
            .prepare("PRAGMA foreign_key_check")
            .map_err(|error| {
                database_sqlite_open_error(
                    "authority_migration_foreign_key_check_failed",
                    "prepare foreign_key_check for migrated authority copy",
                    path,
                    crate::database_admission::BusyStage::ContractQuery,
                    error,
                )
            })?;
    let has_violation = foreign_key_check
        .query([])
        .and_then(|mut rows| Ok(rows.next()?.is_some()))
        .map_err(|error| {
            database_sqlite_open_error(
                "authority_migration_foreign_key_check_failed",
                "run foreign_key_check on migrated authority copy",
                path,
                crate::database_admission::BusyStage::ContractQuery,
                error,
            )
        })?;
    if has_violation {
        return Err(DatabaseOpenError {
            code: "authority_migration_foreign_key_check_rejected",
            message: format!(
                "migrated authority copy {} contains foreign-key violations",
                path.display()
            ),
            authority_block: None,
        });
    }
    Ok(())
}

fn remove_generated_sqlite_sidecars(path: &Path) {
    let name = path.as_os_str().to_string_lossy();
    for suffix in ["-wal", "-shm", "-journal"] {
        let _ = std::fs::remove_file(format!("{name}{suffix}"));
    }
}

impl Database {
    /// Offline acceptance only: no admission, migrations, recovery, seeds or workers.
    /// The SQLite connection itself is read-only, including all nested Read Side calls.
    #[cfg(feature = "slow-tests")]
    pub fn open_read_only_measurement(path: &Path) -> Result<Self> {
        anyhow::ensure!(
            path.is_absolute() && path.is_file(),
            "measurement requires an existing absolute database path"
        );
        let connection = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
        crate::monitoring::register_monitoring_sql_functions(&connection)
            .and_then(|()| crate::execution_evidence::register_preview_function(&connection))?;
        let runtime_camp_files_root = path
            .parent()
            .context("database parent")?
            .join("runtime-files");
        register_runtime_camp_files_functions(
            &connection,
            &runtime_camp_files_root,
            "offline-read-only",
        )?;
        connection.execute_batch("PRAGMA query_only = ON")?;
        Ok(Self {
            execution_text: Default::default(),
            execution_wake: Default::default(),
            message_changes: None,
            connection,
            path: path.into(),
            runtime_camp_files_root,
            runtime_camp_files_root_identity_digest: "offline-read-only".into(),
        })
    }

    pub fn open_admitted(
        ticket: ExistingAuthorityOpen<'_>,
    ) -> std::result::Result<Self, DatabaseOpenError> {
        let open = ticket;
        let data_dir = open.path.parent().ok_or_else(|| DatabaseOpenError {
            code: "authority_target_parent_missing",
            message: format!("authority target has no parent: {}", open.path.display()),
            authority_block: None,
        })?;
        let runtime_camp_files_root = data_dir.join("runtime-files");
        let root_identity = crate::camp_attachment_view::runtime_root_identity_digest_for_database(
            &runtime_camp_files_root,
        )
        .map_err(|error| {
            DatabaseOpenError::operation(
                "runtime_root_identity_failed",
                "resolve runtime Camp files root identity for",
                &runtime_camp_files_root,
                error,
            )
        })?;
        Self::open_admitted_parts(open, &runtime_camp_files_root, &root_identity)
    }

    pub fn open_admitted_with_runtime_camp_files_root(
        ticket: ExistingAuthorityOpen<'_>,
        runtime_camp_files_root: &Path,
        runtime_camp_files_root_identity_digest: &str,
    ) -> std::result::Result<Self, DatabaseOpenError> {
        let open = ticket;
        Self::open_admitted_parts(
            open,
            runtime_camp_files_root,
            runtime_camp_files_root_identity_digest,
        )
    }

    fn open_admitted_parts(
        open: crate::database_admission::ExistingAuthorityOpen<'_>,
        runtime_camp_files_root: &Path,
        runtime_camp_files_root_identity_digest: &str,
    ) -> std::result::Result<Self, DatabaseOpenError> {
        let (path, connection) = open.into_parts()?;
        crate::monitoring::register_monitoring_sql_functions(&connection)
            .and_then(|()| crate::execution_evidence::register_preview_function(&connection))
            .map_err(|error| {
                DatabaseOpenError::operation(
                    "authority_sql_function_registration_failed",
                    "register monitoring SQL functions for",
                    &path,
                    error,
                )
            })?;
        register_runtime_camp_files_functions(
            &connection,
            runtime_camp_files_root,
            runtime_camp_files_root_identity_digest,
        )
        .map_err(|error| {
            DatabaseOpenError::operation(
                "authority_runtime_root_registration_failed",
                "register runtime Camp files functions for",
                &path,
                error,
            )
        })?;
        configure_runtime_connection(&connection, &path)?;
        let mut database = Self {
            execution_text: Default::default(),
            execution_wake: Default::default(),
            message_changes: None,
            connection,
            path,
            runtime_camp_files_root: runtime_camp_files_root.to_path_buf(),
            runtime_camp_files_root_identity_digest: runtime_camp_files_root_identity_digest
                .to_string(),
        };
        database
            .seed_agents()
            .map_err(|error| match error.downcast::<rusqlite::Error>() {
                Ok(error) => database_sqlite_open_error(
                    "authority_seed_reconciliation_failed",
                    "reconcile built-in agents in",
                    &database.path,
                    crate::database_admission::BusyStage::Open,
                    error,
                ),
                Err(error) => DatabaseOpenError::operation(
                    "authority_seed_reconciliation_failed",
                    "reconcile built-in agents in",
                    &database.path,
                    error,
                ),
            })?;
        Ok(database)
    }

    pub fn initialize_new(
        ticket: NewAuthorityTarget<'_>,
    ) -> std::result::Result<Self, DatabaseInitializeError> {
        let open = ticket.into_initialization()?;
        let data_dir = open.path.parent().ok_or_else(|| {
            DatabaseInitializeError(DatabaseOpenError {
                code: "authority_target_parent_missing",
                message: format!("authority target has no parent: {}", open.path.display()),
                authority_block: None,
            })
        })?;
        let runtime_camp_files_root = data_dir.join("runtime-files");
        let root_identity = crate::camp_attachment_view::runtime_root_identity_digest_for_database(
            &runtime_camp_files_root,
        )
        .map_err(|error| {
            DatabaseInitializeError(DatabaseOpenError::operation(
                "runtime_root_identity_failed",
                "resolve runtime Camp files root identity for",
                &runtime_camp_files_root,
                error,
            ))
        })?;
        Self::initialize_new_parts(open, &runtime_camp_files_root, &root_identity)
    }

    pub fn initialize_new_with_runtime_camp_files_root(
        ticket: NewAuthorityTarget<'_>,
        runtime_camp_files_root: &Path,
        runtime_camp_files_root_identity_digest: &str,
    ) -> std::result::Result<Self, DatabaseInitializeError> {
        let open = ticket.into_initialization()?;
        Self::initialize_new_parts(
            open,
            runtime_camp_files_root,
            runtime_camp_files_root_identity_digest,
        )
    }

    fn initialize_new_parts(
        open: crate::database_admission::NewAuthorityOpen<'_>,
        runtime_camp_files_root: &Path,
        runtime_camp_files_root_identity_digest: &str,
    ) -> std::result::Result<Self, DatabaseInitializeError> {
        let target = open.path.clone();
        let parent = target.parent().ok_or_else(|| {
            DatabaseInitializeError(DatabaseOpenError {
                code: "authority_target_parent_missing",
                message: format!("authority target has no parent: {}", target.display()),
                authority_block: None,
            })
        })?;
        let temporary = parent.join(format!(
            ".rovai-authority-initialize-{}.sqlite",
            Uuid::new_v4()
        ));
        let result = (|| -> std::result::Result<(), DatabaseInitializeError> {
            drop(
                crate::platform::private_storage::create_data_new_file(&temporary).map_err(
                    |error| {
                        DatabaseInitializeError(DatabaseOpenError::operation(
                            "authority_initialize_staging_create_failed",
                            "create authority initialization staging file",
                            &temporary,
                            error,
                        ))
                    },
                )?,
            );
            let connection = Connection::open_with_flags(
                &temporary,
                OpenFlags::SQLITE_OPEN_READ_WRITE
                    | OpenFlags::SQLITE_OPEN_NO_MUTEX
                    | OpenFlags::SQLITE_OPEN_NOFOLLOW,
            )
            .map_err(|error| {
                DatabaseInitializeError(database_sqlite_open_error(
                    "authority_initialize_staging_open_failed",
                    "open authority initialization staging file",
                    &temporary,
                    crate::database_admission::BusyStage::Open,
                    error,
                ))
            })?;
            crate::monitoring::register_monitoring_sql_functions(&connection)
                .and_then(|()| crate::execution_evidence::register_preview_function(&connection))
                .map_err(|error| {
                    DatabaseInitializeError(DatabaseOpenError::operation(
                        "authority_sql_function_registration_failed",
                        "register monitoring SQL functions for",
                        &temporary,
                        error,
                    ))
                })?;
            register_runtime_camp_files_functions(
                &connection,
                runtime_camp_files_root,
                runtime_camp_files_root_identity_digest,
            )
            .map_err(|error| {
                DatabaseInitializeError(DatabaseOpenError::operation(
                    "authority_runtime_root_registration_failed",
                    "register runtime Camp files functions for",
                    &temporary,
                    error,
                ))
            })?;
            let mut staged = Self {
                execution_text: Default::default(),
                execution_wake: Default::default(),
                message_changes: None,
                connection,
                path: temporary.clone(),
                runtime_camp_files_root: runtime_camp_files_root.to_path_buf(),
                runtime_camp_files_root_identity_digest: runtime_camp_files_root_identity_digest
                    .to_string(),
            };
            staged.initialize_schema().map_err(|error| {
                DatabaseInitializeError(DatabaseOpenError::operation(
                    "authority_initialize_schema_failed",
                    "initialize authority schema in",
                    &temporary,
                    error,
                ))
            })?;
            staged.seed_agents().map_err(|error| {
                DatabaseInitializeError(DatabaseOpenError::operation(
                    "authority_initialize_seed_failed",
                    "initialize built-in agents in",
                    &temporary,
                    error,
                ))
            })?;
            finalize_staged_authority(&staged.connection, &temporary)
                .map_err(DatabaseInitializeError)?;
            drop(staged);
            remove_generated_sqlite_sidecars(&temporary);
            open.revalidate_absence()
                .map_err(DatabaseInitializeError::from)?;
            crate::platform::private_storage::publish_private_new_temporary_file(
                &temporary, &target,
            )
            .map_err(|error| {
                DatabaseInitializeError(DatabaseOpenError::operation(
                    "authority_initialize_publish_failed",
                    "publish initialized authority database to",
                    &target,
                    error,
                ))
            })?;
            Ok(())
        })();
        if let Err(error) = result {
            let _ = std::fs::remove_file(&temporary);
            remove_generated_sqlite_sidecars(&temporary);
            return Err(error);
        }

        let connection =
            open_existing_authority_connection(&target).map_err(DatabaseInitializeError)?;
        configure_runtime_connection(&connection, &target).map_err(DatabaseInitializeError)?;
        crate::monitoring::register_monitoring_sql_functions(&connection)
            .and_then(|()| crate::execution_evidence::register_preview_function(&connection))
            .map_err(|error| {
                DatabaseInitializeError(DatabaseOpenError::operation(
                    "authority_sql_function_registration_failed",
                    "register monitoring SQL functions for",
                    &target,
                    error,
                ))
            })?;
        register_runtime_camp_files_functions(
            &connection,
            runtime_camp_files_root,
            runtime_camp_files_root_identity_digest,
        )
        .map_err(|error| {
            DatabaseInitializeError(DatabaseOpenError::operation(
                "authority_runtime_root_registration_failed",
                "register runtime Camp files functions for",
                &target,
                error,
            ))
        })?;
        Ok(Self {
            execution_text: Default::default(),
            execution_wake: Default::default(),
            message_changes: None,
            connection,
            path: target,
            runtime_camp_files_root: runtime_camp_files_root.to_path_buf(),
            runtime_camp_files_root_identity_digest: runtime_camp_files_root_identity_digest
                .to_string(),
        })
    }

    /// Upgrade the same connection that was opened under the directory lease.
    /// Per-version IMMEDIATE transactions own source validation and atomicity.
    pub(crate) fn migrate_admitted_authority(
        open: MigrationAuthorityOpen<'_>,
        runtime_camp_files_root: &Path,
        runtime_camp_files_root_identity_digest: &str,
        progress: &mut dyn FnMut(u32, Duration),
    ) -> std::result::Result<Self, DatabaseMigrationError> {
        open.revalidate()
            .map_err(DatabaseMigrationError::from_path)?;
        let MigrationOperation::Upgrade {
            source_contract,
            lease,
            path,
            namespace,
            main_identity,
            connection,
            ..
        } = open.state
        else {
            unreachable!("interrupted snapshots use legacy recovery")
        };
        crate::monitoring::register_monitoring_sql_functions(&connection)
            .and_then(|()| crate::execution_evidence::register_preview_function(&connection))
            .map_err(DatabaseMigrationError::from_migration)?;
        register_runtime_camp_files_functions(
            &connection,
            runtime_camp_files_root,
            runtime_camp_files_root_identity_digest,
        )
        .map_err(DatabaseMigrationError::from_migration)?;
        let mut database = Self {
            execution_text: Default::default(),
            execution_wake: Default::default(),
            message_changes: None,
            connection,
            path,
            runtime_camp_files_root: runtime_camp_files_root.to_path_buf(),
            runtime_camp_files_root_identity_digest: runtime_camp_files_root_identity_digest
                .to_string(),
        };
        database
            .upgrade_from(source_contract.projection_schema_version, progress)
            .map_err(DatabaseMigrationError::from_migration)?;
        // Verify the completed marker/ledger in this connection; do not close,
        // re-admit or run historical feature fingerprints again.
        if !matches!(
            classify_startup_contract(database.connection())
                .map_err(|error| DatabaseMigrationError::from_migration(error.into()))?,
            DatabaseContractClassification::Current(_)
        ) {
            return Err(DatabaseMigrationError::from_open(
                DatabaseOpenError::contract_changed(&database.path),
            ));
        }
        crate::database_admission::verify_selected_main(
            lease,
            &database.path,
            namespace,
            &main_identity,
        )
        .map_err(DatabaseMigrationError::from_path)?;
        database
            .seed_agents()
            .map_err(DatabaseMigrationError::from_migration)?;
        Ok(database)
    }

    #[cfg(all(test, feature = "extended-tests"))]
    pub(crate) fn migrate_staged_authority_copy(
        path: &Path,
        runtime_camp_files_root: &Path,
        runtime_camp_files_root_identity_digest: &str,
    ) -> std::result::Result<(), DatabaseOpenError> {
        let connection = open_existing_authority_connection(path)?;
        crate::monitoring::register_monitoring_sql_functions(&connection)
            .and_then(|()| crate::execution_evidence::register_preview_function(&connection))
            .map_err(|error| {
                DatabaseOpenError::operation(
                    "authority_migration_sql_function_registration_failed",
                    "register monitoring SQL functions for migration copy",
                    path,
                    error,
                )
            })?;
        register_runtime_camp_files_functions(
            &connection,
            runtime_camp_files_root,
            runtime_camp_files_root_identity_digest,
        )
        .map_err(|error| {
            DatabaseOpenError::operation(
                "authority_migration_runtime_root_registration_failed",
                "register runtime Camp files functions for migration copy",
                path,
                error,
            )
        })?;
        let initialized_database: i64 = connection
            .query_row(
                r#"
                SELECT COUNT(*)
                FROM sqlite_master
                WHERE type = 'table' AND name = 'schema_migration'
                "#,
                [],
                |row| row.get(0),
            )
            .map_err(|error| {
                database_sqlite_open_error(
                    "authority_migration_source_probe_failed",
                    "inspect migration copy schema in",
                    path,
                    crate::database_admission::BusyStage::ContractQuery,
                    error,
                )
            })?;
        let mut staged = Self {
            execution_text: Default::default(),
            execution_wake: Default::default(),
            message_changes: None,
            connection,
            path: path.to_path_buf(),
            runtime_camp_files_root: runtime_camp_files_root.to_path_buf(),
            runtime_camp_files_root_identity_digest: runtime_camp_files_root_identity_digest
                .to_string(),
        };
        staged
            .open_schema(initialized_database == 0)
            .map_err(|error| {
                DatabaseOpenError::operation(
                    "authority_migration_schema_failed",
                    "migrate staged authority copy",
                    path,
                    error,
                )
            })?;
        staged.seed_agents().map_err(|error| {
            DatabaseOpenError::operation(
                "authority_migration_seed_failed",
                "reconcile built-in agents in staged authority copy",
                path,
                error,
            )
        })?;
        validate_staged_authority(&staged.connection, path)?;
        finalize_staged_authority(&staged.connection, path)?;
        drop(staged);
        remove_generated_sqlite_sidecars(path);
        Ok(())
    }

    #[cfg(any(test, feature = "slow-tests"))]
    pub fn open(data_dir: &Path) -> Result<Self> {
        let runtime_camp_files_root = data_dir.join("runtime-files");
        let root_identity = crate::camp_attachment_view::runtime_root_identity_digest_for_database(
            &runtime_camp_files_root,
        )?;
        Self::open_with_runtime_camp_files_root(data_dir, &runtime_camp_files_root, &root_identity)
    }

    #[cfg(any(test, feature = "slow-tests"))]
    pub fn open_with_runtime_camp_files_root(
        data_dir: &Path,
        runtime_camp_files_root: &Path,
        runtime_camp_files_root_identity_digest: &str,
    ) -> Result<Self> {
        std::fs::create_dir_all(data_dir)
            .with_context(|| format!("failed to create data dir {}", data_dir.display()))?;
        let path = data_dir.join("rovai.sqlite");
        let connection = Connection::open(&path)
            .with_context(|| format!("failed to open SQLite at {}", path.display()))?;
        crate::monitoring::register_monitoring_sql_functions(&connection)
            .and_then(|()| crate::execution_evidence::register_preview_function(&connection))?;
        register_runtime_camp_files_functions(
            &connection,
            runtime_camp_files_root,
            runtime_camp_files_root_identity_digest,
        )?;
        let initialized_database: i64 = connection.query_row(
            r#"
            SELECT COUNT(*)
            FROM sqlite_master
            WHERE type = 'table' AND name = 'schema_migration'
            "#,
            [],
            |row| row.get(0),
        )?;
        let mut database = Self {
            execution_text: Default::default(),
            execution_wake: Default::default(),
            message_changes: None,
            connection,
            path,
            runtime_camp_files_root: runtime_camp_files_root.to_path_buf(),
            runtime_camp_files_root_identity_digest: runtime_camp_files_root_identity_digest
                .to_string(),
        };
        database.open_schema(initialized_database == 0)?;
        database.seed_agents()?;
        Ok(database)
    }

    #[cfg(test)]
    // Test images are initialized and checked before copying. Older migration
    // fixtures must stay at their source version until admission is exercised.
    pub(crate) fn open_test_snapshot(data_dir: &Path, mode: TestDatabaseOpenMode) -> Result<Self> {
        let path = data_dir.join("rovai.sqlite");
        let connection = Connection::open_with_flags(
            &path,
            OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )
        .with_context(|| format!("failed to open verified SQLite clone at {}", path.display()))?;
        crate::monitoring::register_monitoring_sql_functions(&connection)
            .and_then(|()| crate::execution_evidence::register_preview_function(&connection))?;
        let runtime_camp_files_root = data_dir.join("runtime-files");
        let runtime_camp_files_root_identity_digest =
            crate::camp_attachment_view::runtime_root_identity_digest_for_database(
                &runtime_camp_files_root,
            )?;
        register_runtime_camp_files_functions(
            &connection,
            &runtime_camp_files_root,
            &runtime_camp_files_root_identity_digest,
        )?;
        match mode {
            TestDatabaseOpenMode::FastIsolated => connection.execute_batch(
                r#"
                PRAGMA journal_mode = MEMORY;
                PRAGMA synchronous = OFF;
                PRAGMA temp_store = MEMORY;
                PRAGMA foreign_keys = ON;
                "#,
            )?,
            TestDatabaseOpenMode::ProductionLike => connection.execute_batch(
                r#"
                PRAGMA journal_mode = WAL;
                PRAGMA synchronous = NORMAL;
                PRAGMA foreign_keys = ON;
                "#,
            )?,
        }
        Ok(Self {
            execution_text: Default::default(),
            execution_wake: Default::default(),
            message_changes: None,
            connection,
            path,
            runtime_camp_files_root,
            runtime_camp_files_root_identity_digest,
        })
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    pub fn runtime_camp_files_root(&self) -> &Path {
        &self.runtime_camp_files_root
    }

    pub fn runtime_camp_files_root_identity_digest(&self) -> &str {
        &self.runtime_camp_files_root_identity_digest
    }

    pub(crate) fn connection(&self) -> &Connection {
        &self.connection
    }

    pub(crate) fn connection_mut(&mut self) -> &mut Connection {
        &mut self.connection
    }

    pub fn prepare_v2_recovery(&mut self) -> Result<V2RecoverySummary> {
        let now = chrono::Utc::now().to_rfc3339();
        let transaction = self.connection.transaction()?;
        // The live network scheduler is intentionally process-local. If Core
        // restarts, hand its durable waiting marker back to the existing
        // startup recovery path instead of recreating or persisting backoff.
        transaction.execute(
            r#"
            UPDATE agent_run
            SET wait_reason = 'runtime_recovery',
                last_error_code = 'core_restarted_during_network_recovery',
                version = version + 1, updated_at = ?1
            WHERE status = 'waiting'
              AND wait_reason = 'network_recovery'
              AND runtime_recovery_required = 1
            "#,
            [&now],
        )?;
        let actions_returned_to_prepared = transaction.execute(
            r#"
            UPDATE action_execution
            SET status = 'prepared', active_attempt_id = NULL,
                active_attempt_number = NULL,
                execution_lease_owner = NULL,
                execution_lease_expires_at = NULL,
                last_error_code = 'core_restarted_before_dispatch',
                version = version + 1, updated_at = ?1
            WHERE status = 'executing'
              AND dispatch_may_have_started_at IS NULL
            "#,
            [&now],
        )? as i64;
        transaction.execute(
            r#"
            UPDATE action_attempt
            SET outcome = 'not_dispatched', ended_at = ?1
            WHERE outcome IS NULL
              AND action_id IN (
                  SELECT id FROM action_execution
                  WHERE status = 'prepared'
                    AND last_error_code = 'core_restarted_before_dispatch'
              )
            "#,
            [&now],
        )?;
        let intercepted_actions_failed_closed = transaction.execute(
            r#"
            UPDATE action_execution
            SET status = 'not_executed',
                not_executed_reason = 'runtime_request_lost',
                effect_disposition = 'none', ended_at = ?1,
                execution_lease_owner = NULL,
                execution_lease_expires_at = NULL,
                version = version + 1, updated_at = ?1
            WHERE status = 'prepared' AND control_mode = 'intercepted'
              AND (
                  EXISTS (
                      SELECT 1 FROM approval
                      WHERE approval.action_id = action_execution.id
                        AND approval.status = 'pending'
                  )
                  OR EXISTS (
                      SELECT 1 FROM runtime_delivery_checkpoint
                      WHERE runtime_delivery_checkpoint.action_id = action_execution.id
                        AND runtime_delivery_checkpoint.delivery_kind = 'authorization_resolution'
                        AND runtime_delivery_checkpoint.status IN ('pending', 'delivering', 'failed')
                  )
              )
            "#,
            [&now],
        )? as i64;
        let action_approvals_cancelled = transaction.execute(
            r#"
            UPDATE approval
            SET status = 'cancelled',
                decision_json = '{"reason":"runtime_request_lost"}',
                resolved_by_type = 'system',
                resolved_by_id = 'runtime-recovery-coordinator',
                resolution_code = 'runtime_request_lost',
                version = version + 1,
                resolved_at = ?1, updated_at = ?1
            WHERE status = 'pending'
              AND action_id IN (
                  SELECT id FROM action_execution
                  WHERE control_mode = 'intercepted'
              )
            "#,
            [&now],
        )? as i64;
        let actions_marked_unknown = transaction.execute(
            r#"
            UPDATE action_execution
            SET status = 'unknown', unknown_disposition = 'active',
                effect_disposition = 'unknown',
                execution_lease_owner = NULL,
                execution_lease_expires_at = NULL,
                resolution_source = 'reconciler',
                last_error_code = 'core_restarted_after_dispatch_marker',
                next_reconcile_at = ?1,
                version = version + 1, updated_at = ?1
            WHERE status = 'executing'
              AND dispatch_may_have_started_at IS NOT NULL
            "#,
            [&now],
        )? as i64;
        transaction.execute(
            r#"
            UPDATE action_attempt
            SET outcome = 'unknown', ended_at = COALESCE(ended_at, ?1)
            WHERE outcome IS NULL
              AND action_id IN (
                  SELECT id FROM action_execution
                  WHERE status = 'unknown'
                    AND last_error_code = 'core_restarted_after_dispatch_marker'
              )
            "#,
            [&now],
        )?;
        transaction.execute(
            r#"
            UPDATE agent_run
            SET status = 'waiting', wait_reason = 'unknown_action_outcome',
                runtime_recovery_required = 1,
                execution_lease_owner = NULL,
                execution_lease_expires_at = NULL,
                last_error_code = 'core_restarted_with_unknown_action',
                version = version + 1, updated_at = ?1
            WHERE status IN ('running', 'waiting')
              AND EXISTS (
                  SELECT 1 FROM action_execution
                  WHERE action_execution.agent_run_id = agent_run.id
                    AND action_execution.status = 'unknown'
                    AND action_execution.unknown_disposition = 'active'
              )
            "#,
            [&now],
        )?;
        let recovered_inputs = {
            let mut statement = transaction.prepare(
            r#"
            UPDATE runtime_input_delivery
            SET status = 'delivery_unknown',
                last_error = 'core_restarted_after_input_prepared',
                updated_at = ?1
            WHERE status = 'prepared'
            RETURNING (SELECT source_delivery_id FROM context_manifest WHERE id=runtime_input_delivery.context_manifest_id)
            "#,
            )?;
            statement
                .query_map([&now], |row| row.get::<_, Option<String>>(0))?
                .collect::<rusqlite::Result<Vec<_>>>()?
        };
        let input_deliveries_marked_unknown = recovered_inputs.len() as i64;
        for source in recovered_inputs.into_iter().flatten() {
            crate::execution_input::changed(&transaction, &source)?;
        }
        transaction.execute(
            r#"
            UPDATE agent_run
            SET status = 'waiting', wait_reason = 'delivery_unknown',
                runtime_recovery_required = 1,
                execution_lease_owner = NULL,
                execution_lease_expires_at = NULL,
                last_error_code = 'input_delivery_outcome_unknown',
                version = version + 1, updated_at = ?1
            WHERE status IN ('running', 'waiting')
              AND EXISTS (
                  SELECT 1 FROM runtime_input_delivery
                  WHERE runtime_input_delivery.agent_run_id = agent_run.id
                    AND runtime_input_delivery.status = 'delivery_unknown'
              )
            "#,
            [&now],
        )?;
        let runs_waiting_for_recovery = transaction.execute(
            r#"
            UPDATE agent_run
            SET status = 'waiting',
                wait_reason = CASE
                    WHEN status = 'running' THEN 'runtime_recovery'
                    ELSE wait_reason
                END,
                runtime_recovery_required = 1,
                execution_lease_owner = NULL,
                execution_lease_expires_at = NULL,
                last_error_code = CASE
                    WHEN status = 'running' THEN 'core_restarted'
                    ELSE last_error_code
                END,
                version = version + 1, updated_at = ?1
            WHERE status IN ('running', 'waiting')
              AND NOT (
                  status = 'waiting'
                  AND wait_reason IN ('recovery_blocked', 'network_recovery_blocked')
              )
              AND (
                  runtime_recovery_required = 0
                  OR status = 'running'
                  OR execution_lease_owner IS NOT NULL
              )
              AND NOT EXISTS (
                  SELECT 1 FROM action_execution
                  WHERE action_execution.agent_run_id = agent_run.id
                    AND action_execution.status = 'unknown'
                    AND action_execution.unknown_disposition = 'active'
              )
            "#,
            [&now],
        )? as i64;
        let deliveries_returned_to_pending = transaction.execute(
            r#"
            UPDATE runtime_delivery_checkpoint
            SET status = 'pending', lease_owner = NULL, lease_expires_at = NULL,
                available_at = ?1, last_error = 'core_restarted_during_delivery',
                version = version + 1, updated_at = ?1
            WHERE status = 'delivering'
              AND delivery_kind IN ('action_result', 'cancellation')
            "#,
            [&now],
        )? as i64;
        let authorization_deliveries_failed_closed = transaction.execute(
            r#"
            UPDATE runtime_delivery_checkpoint
            SET status = 'safely_closed', safely_closed_at = ?1,
                lease_owner = NULL, lease_expires_at = NULL,
                last_error = 'authorization_delivery_outcome_unknown',
                version = version + 1, updated_at = ?1
            WHERE status IN ('pending', 'delivering', 'failed')
              AND delivery_kind = 'authorization_resolution'
              AND action_id IN (
                  SELECT id FROM action_execution
                  WHERE control_mode = 'intercepted'
              )
            "#,
            [&now],
        )? as i64;
        transaction.execute(
            r#"
            UPDATE agent_run
            SET wait_reason = 'runtime_recovery',
                version = version + 1, updated_at = ?1
            WHERE status = 'waiting'
              AND runtime_recovery_required = 1
              AND wait_reason IN ('approval', 'action_execution', 'runtime_delivery')
              AND NOT EXISTS (
                  SELECT 1 FROM approval
                  JOIN action_execution ON action_execution.id = approval.action_id
                  WHERE action_execution.agent_run_id = agent_run.id
                    AND approval.status = 'pending'
              )
              AND NOT EXISTS (
                  SELECT 1 FROM action_execution
                  WHERE action_execution.agent_run_id = agent_run.id
                    AND (
                        action_execution.status IN ('prepared', 'executing')
                        OR (action_execution.status = 'unknown'
                            AND action_execution.unknown_disposition = 'active')
                    )
              )
              AND NOT EXISTS (
                  SELECT 1 FROM runtime_delivery_checkpoint
                  WHERE runtime_delivery_checkpoint.agent_run_id = agent_run.id
                    AND runtime_delivery_checkpoint.status IN ('pending', 'delivering', 'failed')
              )
            "#,
            [&now],
        )?;
        let lost_batches = {
            let mut query = transaction.prepare(
                "SELECT id FROM agent_run WHERE invocation_kind = 'batch'
                 AND status IN ('running', 'waiting') AND cancel_requested_at IS NULL
                 AND EXISTS (SELECT 1 FROM runtime_input_delivery AS input
                     WHERE input.agent_run_id = agent_run.id
                     AND (input.status IN ('accepted', 'delivery_unknown')
                         OR (input.status = 'prepared' AND input.dispatch_started_at IS NOT NULL)))",
            )?;
            query
                .query_map([], |row| row.get::<_, String>(0))?
                .collect::<rusqlite::Result<Vec<_>>>()?
        };
        for run_id in &lost_batches {
            crate::runtime::settle_lost_agent_run_in_tx(
                &transaction,
                run_id,
                &crate::command::ActorRef::System {
                    component_id: "runtime-recovery-coordinator".into(),
                },
                &now,
            )?;
        }
        let accepted_input_recovery_blockers_created = transaction.execute(
            r#"
            UPDATE agent_run
            SET status = 'failed',
                wait_reason = NULL,
                wait_deadline_at = NULL,
                runtime_recovery_required = 0,
                execution_lease_owner = NULL,
                execution_lease_expires_at = NULL,
                last_error_code = 'accepted_input_outcome_unknown',
                manual_retry_allowed = 0,
                cancel_requested_at = COALESCE(cancel_requested_at, ?1),
                cancel_reason_code = COALESCE(
                    cancel_reason_code,
                    'accepted_input_outcome_unknown'
                ),
                ended_at = COALESCE(ended_at, ?1),
                version = version + 1,
                updated_at = ?1
            WHERE status = 'waiting'
              AND wait_reason = 'runtime_recovery'
              AND runtime_recovery_required = 1
              AND cancel_requested_at IS NULL
              AND EXISTS (
                  SELECT 1 FROM runtime_input_delivery
                  WHERE runtime_input_delivery.agent_run_id = agent_run.id
                    AND runtime_input_delivery.status = 'accepted'
              )
              AND NOT EXISTS (
                  SELECT 1 FROM approval
                  JOIN action_execution ON action_execution.id = approval.action_id
                  WHERE action_execution.agent_run_id = agent_run.id
                    AND approval.status = 'pending'
              )
              AND NOT EXISTS (
                  SELECT 1 FROM action_execution
                  WHERE action_execution.agent_run_id = agent_run.id
                    AND (
                        action_execution.status IN ('prepared', 'executing')
                        OR (
                            action_execution.status = 'unknown'
                            AND action_execution.unknown_disposition = 'active'
                        )
                    )
              )
              AND NOT EXISTS (
                  SELECT 1 FROM runtime_delivery_checkpoint
                  WHERE runtime_delivery_checkpoint.agent_run_id = agent_run.id
                    AND runtime_delivery_checkpoint.status IN ('pending', 'delivering', 'failed')
              )
              AND NOT EXISTS (
                  SELECT 1 FROM runtime_input_delivery
                  WHERE runtime_input_delivery.agent_run_id = agent_run.id
                    AND runtime_input_delivery.status IN ('prepared', 'delivery_unknown')
              )
            "#,
            [&now],
        )? as i64;
        transaction.execute(
            r#"
            UPDATE camp_message_delivery
            SET status = 'failed', failure_code = 'accepted_input_outcome_unknown',
                ended_at = ?1, version = version + 1, updated_at = ?1
            WHERE status = 'claimed'
              AND claimed_agent_run_id IN (
                  SELECT id FROM agent_run
                  WHERE status = 'failed'
                    AND last_error_code = 'accepted_input_outcome_unknown'
                    AND cancel_requested_at = ?1
              )
            "#,
            [&now],
        )?;
        // Recovery settles unknown input and cleanup independently. Retain the
        // current native target; losing a process does not invalidate its history.
        let summary = V2RecoverySummary {
            runs_waiting_for_recovery,
            accepted_input_recovery_blockers_created: accepted_input_recovery_blockers_created
                + lost_batches.len() as i64,
            actions_returned_to_prepared,
            actions_marked_unknown,
            intercepted_actions_failed_closed,
            action_approvals_cancelled,
            deliveries_returned_to_pending,
            authorization_deliveries_failed_closed,
            input_deliveries_marked_unknown,
        };
        if summary.runs_waiting_for_recovery != 0
            || summary.accepted_input_recovery_blockers_created != 0
            || summary.actions_returned_to_prepared != 0
            || summary.actions_marked_unknown != 0
            || summary.intercepted_actions_failed_closed != 0
            || summary.action_approvals_cancelled != 0
            || summary.deliveries_returned_to_pending != 0
            || summary.authorization_deliveries_failed_closed != 0
            || summary.input_deliveries_marked_unknown != 0
        {
            transaction.execute(
                r#"
                INSERT INTO event_log(
                    event_id, event_type, payload_json,
                    actor_type, actor_id, created_at
                ) VALUES (?1, 'runtime.v2_recovery_prepared', ?2,
                          'system', 'runtime-recovery-coordinator', ?3)
                "#,
                params![
                    Uuid::new_v4().to_string(),
                    serde_json::to_string(&summary)?,
                    now,
                ],
            )?;
        }
        transaction.commit()?;
        Ok(summary)
    }

    fn initialize_schema(&mut self) -> Result<()> {
        self.connection.execute_batch("PRAGMA foreign_keys = ON;")?;
        let tx = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute_batch(include_str!("db_schema.sql"))?;
        tx.commit()?;
        Ok(())
    }

    #[cfg(any(test, feature = "slow-tests"))]
    fn open_schema(&mut self, fresh: bool) -> Result<()> {
        if fresh {
            self.initialize_schema()?;
            configure_runtime_connection(&self.connection, &self.path)?;
            Ok(())
        } else {
            self.migrate()
        }
    }

    #[cfg(any(test, feature = "slow-tests"))]
    fn migrate(&mut self) -> Result<()> {
        match classify_startup_contract(&self.connection)? {
            DatabaseContractClassification::Current(_) => {
                configure_runtime_connection(&self.connection, &self.path)?;
                Ok(())
            }
            DatabaseContractClassification::SupportedMigrationSource(source) => {
                self.upgrade_from(source.projection_schema_version, &mut |_, _| {})
            }
            DatabaseContractClassification::Unknown(_) => {
                anyhow::bail!("Unsupported database schema")
            }
        }
    }

    fn upgrade_from(
        &mut self,
        source_schema: i64,
        progress: &mut dyn FnMut(u32, Duration),
    ) -> Result<()> {
        configure_runtime_connection(&self.connection, &self.path)?;
        // Each step commits its marker and receipt together. An interrupted
        // upgrade resumes from that marker, even for a sparse historical ledger.
        type Step = fn(&mut Database) -> Result<()>;
        const STEPS: &[(u32, Step)] = &[
            (215, automation_naming::migrate),
            (216, hermes::migrate),
            (217, hermes::migrate_rules),
            (218, quote_text::migrate),
            (219, subagent::migrate),
            (220, channel_native::migrate),
            (221, Database::migrate_project_file_references),
            (222, Database::migrate_project_directory_references),
            (223, kilo::migrate),
            (224, memory_capability::migrate),
            (225, goose::migrate),
            (226, runcard_usage::migrate),
            (227, message_mutations::migrate),
            (228, message_mutations::migrate_input_storage),
            (229, Database::retire_message_fts),
            (230, thread_archive::migrate),
            (231, run_continuation::retire),
            (232, quote_text::migrate_edited_messages),
            // Migration 238 joins the release and internal chat layouts.
            (238, retire_independent_chat::migrate),
            (239, one_on_one::migrate),
            (240, steer::admit_agent_authors),
            (241, Database::add_pending_notification_index),
            (242, quote_text::migrate_per_run_context),
            (243, crate::project_preferences::migrate),
            (244, quote_text::migrate_message_routing),
        ];
        let through = source_schema + 50;
        for &(version, migrate) in STEPS {
            if i64::from(version) <= through {
                continue;
            }
            let started = Instant::now();
            let result = migrate(self);
            progress(version, started.elapsed());
            result?;
        }
        if let Err(error) =
            crate::notification::maintain_notification_episode_retention(self.connection())
        {
            eprintln!("Notification Episode startup retention failed: {error:#}");
        }
        Ok(())
    }

    fn add_pending_notification_index(&mut self) -> Result<()> {
        let tx = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute_batch(
            "CREATE INDEX automation_notification_pending_at ON automation_notification_delivery(available_at) WHERE status='pending';
             INSERT INTO schema_migration VALUES(241,datetime('now'));
             UPDATE rovai_data_contract SET projection_schema_version=191,updated_at=datetime('now') WHERE singleton=1;",
        )?;
        tx.commit()?;
        Ok(())
    }

    fn retire_message_fts(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        anyhow::ensure!(
            matches!(
                classify_database_contract(&transaction)?,
                DatabaseContractClassification::SupportedMigrationSource(ref marker)
                    if marker.projection_schema_version == 178
            ),
            "Message FTS retirement requires schema 178"
        );
        transaction.execute_batch(
            "DROP TRIGGER IF EXISTS camp_message_fts_insert;
             DROP TRIGGER IF EXISTS camp_message_fts_delete;
             DROP TRIGGER IF EXISTS camp_message_fts_update;
             DROP TABLE IF EXISTS camp_message_fts;
             INSERT INTO schema_migration VALUES (229, datetime('now'));
             UPDATE rovai_data_contract SET projection_schema_version=179,
                updated_at=datetime('now') WHERE singleton=1;",
        )?;
        anyhow::ensure!(
            matches!(
                classify_database_contract(&transaction)?,
                DatabaseContractClassification::Current(ref marker)
                    | DatabaseContractClassification::SupportedMigrationSource(ref marker)
                    if marker.projection_schema_version == 179
            ),
            "Message FTS retirement failed schema admission"
        );
        transaction.commit()?;
        Ok(())
    }

    fn migrate_project_directory_references(&mut self) -> Result<()> {
        let tx = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        anyhow::ensure!(
            matches!(classify_database_contract(&tx)?, DatabaseContractClassification::SupportedMigrationSource(ref marker) if marker.projection_schema_version == 171),
            "Project directory references require schema 171"
        );
        tx.execute_batch("INSERT INTO schema_migration VALUES(222,datetime('now')); UPDATE rovai_data_contract SET projection_schema_version=172, updated_at=datetime('now') WHERE singleton=1;")?;
        tx.commit()?;
        Ok(())
    }

    fn migrate_project_file_references(&mut self) -> Result<()> {
        let tx = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        anyhow::ensure!(
            matches!(classify_database_contract(&tx)?, DatabaseContractClassification::SupportedMigrationSource(ref marker) if marker.projection_schema_version == 170),
            "Project file references require schema 170"
        );
        tx.execute_batch("INSERT INTO schema_migration VALUES(221,datetime('now')); UPDATE rovai_data_contract SET projection_schema_version=171, updated_at=datetime('now') WHERE singleton=1;")?;
        tx.commit()?;
        Ok(())
    }

    pub fn agent_id_aliases(&self) -> Result<BTreeMap<String, String>> {
        let mut statement = self.connection.prepare(
            "SELECT legacy_agent_id, current_agent_id FROM agent_id_alias ORDER BY legacy_agent_id",
        )?;
        Ok(statement
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })?
            .collect::<rusqlite::Result<BTreeMap<_, _>>>()?)
    }

    pub fn record_runtime_search_environment_generation(
        &mut self,
        generation: u64,
        captured_at: &str,
    ) -> Result<()> {
        let generation =
            i64::try_from(generation).context("Runtime Search Environment generation overflow")?;
        // This process-local counter is recorded at startup as well. A numeric
        // difference alone does not establish any change to catalog inputs.
        self.connection.execute(
            r#"
            INSERT INTO runtime_search_environment_state(
                singleton, generation, captured_at
            ) VALUES (1, ?1, ?2)
            ON CONFLICT(singleton) DO UPDATE SET
                generation = excluded.generation,
                captured_at = excluded.captured_at
            "#,
            params![generation, captured_at],
        )?;
        Ok(())
    }

    #[cfg(test)]
    fn schema_migration_applied(&self, version: i64) -> Result<bool> {
        let count: i64 = self.connection.query_row(
            "SELECT COUNT(*) FROM schema_migration WHERE version = ?1",
            [version],
            |row| row.get(0),
        )?;
        Ok(count == 1)
    }

    fn seed_agents(&mut self) -> Result<()> {
        let now = chrono::Utc::now().to_rfc3339();
        let profiles = [
            (
                LUOKE_AGENT_ID,
                "luoke",
                "叮叮",
                "游学者",
                "负责理解需求、调查项目、编写文档，并将明确的方案实现为可运行、可验证的代码变更。",
                "[\"好奇\",\"灵活\",\"勤勉\"]",
                "#4F7F9F",
                "[\"task.create\",\"task.update\",\"agent_run.create\",\"agent_run.retry\",\"agent_run.cancel\",\"member.call\"]",
                LUOKE_AVATAR_REF,
            ),
            (
                MUWA_AGENT_ID,
                "muwa",
                "芝士",
                "鉴定士",
                "负责文档、方案与代码评审，核查事实准确性、结构完整性、边界条件、潜在风险，以及方案与实现是否一致，并给出明确、可执行的评审结论与修改建议。",
                "[\"严谨\",\"沉稳\",\"公正\"]",
                "#B66E3C",
                "[\"task.create\",\"task.update\",\"agent_run.create\",\"agent_run.retry\",\"agent_run.cancel\",\"member.call\",\"workspace.bind\",\"action.request\"]",
                MUWA_AVATAR_REF,
            ),
            (
                MIANZHI_AGENT_ID,
                "mianzhi",
                "咕咕",
                "巡夜人",
                "负责设计和执行测试、复现问题、检查边界与失败路径，并通过可重复的结果确认功能是否真正可靠。",
                "[\"警觉\",\"耐心\",\"求真\"]",
                "#7A6FA8",
                "[\"task.create\",\"task.update\",\"agent_run.create\",\"member.call\"]",
                MIANZHI_AVATAR_REF,
            ),
            (
                QILU_AGENT_ID,
                "qilu",
                "小兔",
                "绘图师",
                "负责 UI、UX、视觉设计和前端实现，把复杂功能组织成清晰、顺手、有一致性的界面体验。",
                "[\"敏锐\",\"细腻\",\"灵动\"]",
                "#4F917C",
                "[\"task.create\",\"task.update\",\"agent_run.create\",\"member.call\"]",
                QILU_AVATAR_REF,
            ),
        ];

        let transaction = self.connection.transaction()?;
        for (member_order, profile) in profiles.into_iter().enumerate() {
            transaction.execute(
                r#"
                INSERT OR IGNORE INTO agent_profile (
                    uuid, id, slug, handle, display_name, avatar_ref,
                    team_role, professional_responsibilities, personality_traits_json,
                    working_principles, growth_topic, default_capabilities_json,
                    accent, runtime_enabled, profile_status,
                    member_order, created_at, updated_at
                ) VALUES (
                    ?12, ?1, ?2, ?2, ?3, ?9,
                    ?4, ?5, ?6,
                    '', '', ?8,
                    ?7, 0, 'present', ?11, ?10, ?10
                )
                "#,
                params![
                    profile.0,
                    profile.1,
                    profile.2,
                    profile.3,
                    profile.4,
                    profile.5,
                    profile.6,
                    profile.7,
                    profile.8,
                    now,
                    member_order as i64,
                    Uuid::new_v4().to_string(),
                ],
            )?;
        }
        transaction.commit()?;
        self.connection
            .execute("UPDATE agent_profile SET runtime_enabled = 0", [])?;
        Ok(())
    }
}

#[cfg(all(test, feature = "extended-tests"))]
mod tests {
    use super::*;

    #[test]
    fn message_fts_retirement_is_atomic_and_keeps_message_data_across_reopens() {
        use crate::database_admission::{AdmissionAssessment, DatabaseAdmission};

        let mut fixture = crate::test_support::fresh_schema_database_fast_owned();
        thread_archive::downgrade_for_test(fixture.connection());
        assert!(message_fts_retired(fixture.connection()).unwrap());
        fixture.connection().execute_batch(
            r#"
            DELETE FROM schema_migration WHERE version IN (215, 229);
            UPDATE rovai_data_contract SET projection_schema_version=178 WHERE singleton=1;
            CREATE VIRTUAL TABLE camp_message_fts USING fts5(
                body, content='camp_message', content_rowid='rowid', tokenize='trigram'
            );
            CREATE TRIGGER camp_message_fts_insert AFTER INSERT ON camp_message BEGIN
                INSERT INTO camp_message_fts(rowid,body) VALUES(NEW.rowid,NEW.body);
            END;
            CREATE TRIGGER camp_message_fts_delete AFTER DELETE ON camp_message BEGIN
                INSERT INTO camp_message_fts(camp_message_fts,rowid,body) VALUES('delete',OLD.rowid,OLD.body);
            END;
            CREATE TRIGGER camp_message_fts_update AFTER UPDATE OF body ON camp_message BEGIN
                INSERT INTO camp_message_fts(camp_message_fts,rowid,body) VALUES('delete',OLD.rowid,OLD.body);
                INSERT INTO camp_message_fts(rowid,body) VALUES(NEW.rowid,NEW.body);
            END;
            INSERT INTO camp(id,title,project_binding_kind,project_path,created_at,updated_at)
            VALUES ('search-source','Kept','quick_chat','','2026-01-01','2026-01-01');
            INSERT INTO camp_message(
                id,camp_id,sequence,author_type,author_id,body,structured_content_json,
                address_mode,addressed_agent_ids_json,created_at,updated_at
            ) VALUES (
                'kept-message','search-source',1,'user','local_user','Kept ADR-49',
                '[{"kind":"text","text":"Kept ADR-49"}]','broadcast','[]','2026-01-01','2026-01-01'
            );
            INSERT INTO camp_message_reference(camp_message_id,kind,value)
            VALUES ('kept-message','adr','ADR-49');
            CREATE TEMP TRIGGER reject_search_upgrade BEFORE INSERT ON schema_migration
            WHEN NEW.version=229 BEGIN SELECT RAISE(ABORT,'search upgrade rejected'); END;
            "#,
        ).unwrap();
        assert!(
            fixture
                .retire_message_fts()
                .unwrap_err()
                .to_string()
                .contains("search upgrade rejected")
        );
        assert!(!fixture.schema_migration_applied(229).unwrap());
        assert!(matches!(
            classify_database_contract(fixture.connection()).unwrap(),
            DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.projection_schema_version == 178
        ));
        assert_eq!(
            fixture
                .connection()
                .query_row(
                    "SELECT count(*) FROM camp_message_fts WHERE camp_message_fts MATCH 'Kept'",
                    [],
                    |row| row.get::<_, i64>(0),
                )
                .unwrap(),
            1
        );
        assert_eq!(fixture.connection().query_row(
            "SELECT count(*) FROM sqlite_master WHERE type='trigger' AND name GLOB 'camp_message_fts_*'",
            [], |row| row.get::<_, i64>(0),
        ).unwrap(), 3);
        fixture.close();

        let lease =
            crate::core_data_dir_lock::CoreDataDirLease::acquire(fixture.directory()).unwrap();
        let AdmissionAssessment::RequiresMigration(ticket) =
            DatabaseAdmission::assess(&lease).unwrap()
        else {
            panic!("schema 178 should receive a migration ticket");
        };
        let runtime_root = fixture.directory().join("runtime-files");
        let root_identity =
            crate::camp_attachment_view::runtime_root_identity_digest_for_database(&runtime_root)
                .unwrap();
        let upgraded = crate::authority_migration::AuthorityMigrationRunner::run(
            *ticket,
            &runtime_root,
            &root_identity,
        )
        .unwrap();
        assert!(!upgraded.schema_migration_applied(215).unwrap());
        drop(upgraded);

        let mut receipt = None;
        for _ in 0..2 {
            let AdmissionAssessment::AdmittedExisting(ticket) =
                DatabaseAdmission::assess(&lease).unwrap()
            else {
                panic!("the current schema should admit without another migration");
            };
            let database = Database::open_admitted(*ticket).unwrap();
            assert!(connection_has_current_data_contract(database.connection()).unwrap());
            assert!(message_fts_retired(database.connection()).unwrap());
            assert!(
                message_mutations::indexed_inputs_schema_matches(database.connection()).unwrap()
            );
            let (applied_at, body, reference, memory_fts, identity_index) = database.connection().query_row(
                "SELECT migration.applied_at, message.body, reference.value,
                    EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='memory_fts'),
                    EXISTS(SELECT 1 FROM sqlite_master WHERE type='index' AND name='camp_message_camp_identity_unique')
                 FROM schema_migration AS migration
                 JOIN camp_message AS message ON message.id='kept-message'
                 JOIN camp_message_reference AS reference ON reference.camp_message_id=message.id
                 WHERE migration.version=229",
                [], |row| Ok((
                    row.get::<_, String>(0)?, row.get::<_, String>(1)?, row.get::<_, String>(2)?,
                    row.get::<_, bool>(3)?, row.get::<_, bool>(4)?,
                )),
            ).unwrap();
            assert_eq!(body, "Kept ADR-49");
            assert_eq!(reference, "ADR-49");
            assert!(memory_fts);
            assert!(identity_index);
            assert_eq!(receipt.get_or_insert(applied_at.clone()), &applied_at);
        }

        let mut complete = crate::test_support::fresh_schema_database_fast_owned();
        message_mutations::downgrade_for_test(complete.connection());
        let mut full_stages = Vec::new();
        complete
            .upgrade_from(176, &mut |stage, _| full_stages.push(stage))
            .unwrap();
        // Later migrations can extend the sequence. Pin the retirement boundary,
        // then check that a resumed upgrade runs the same remaining stages.
        let retirement = full_stages
            .iter()
            .position(|&version| version == 229)
            .unwrap();
        assert_eq!(
            &full_stages[retirement - 2..=retirement + 1],
            [227, 228, 229, 230]
        );
        assert!(connection_has_current_data_contract(complete.connection()).unwrap());

        // A previously admitted RunCard store may also lack old receipts.
        // It must pass the message-edit migration before retiring the index.
        let mut older = crate::test_support::fresh_schema_database_fast_owned();
        message_mutations::downgrade_for_test(older.connection());
        older
            .connection()
            .execute("DELETE FROM schema_migration WHERE version=215", [])
            .unwrap();
        let mut stages = Vec::new();
        older
            .connection()
            .execute_batch(
                "CREATE TEMP TRIGGER fail_successor BEFORE INSERT ON schema_migration
             WHEN NEW.version=228 BEGIN SELECT RAISE(ABORT,'fail successor'); END;",
            )
            .unwrap();
        let failure = older
            .upgrade_from(176, &mut |stage, _| stages.push(stage))
            .unwrap_err();
        assert!(failure.to_string().contains("fail successor"));
        assert_eq!(stages, [227, 228]);
        assert!(older.schema_migration_applied(227).unwrap());
        assert!(!older.schema_migration_applied(228).unwrap());
        assert!(
            matches!(classify_startup_contract(older.connection()).unwrap(),
            DatabaseContractClassification::SupportedMigrationSource(ref marker) if marker.projection_schema_version == 177)
        );
        older
            .connection()
            .execute_batch(
                "DROP TRIGGER fail_successor;
                CREATE TEMP TRIGGER fail_search BEFORE INSERT ON schema_migration
                WHEN NEW.version=229 BEGIN SELECT RAISE(ABORT,'fail search'); END;",
            )
            .unwrap();
        stages.clear();
        let failure = older
            .upgrade_from(177, &mut |stage, _| stages.push(stage))
            .unwrap_err();
        assert!(failure.to_string().contains("fail search"));
        assert_eq!(stages, [228, 229]);
        assert!(older.schema_migration_applied(228).unwrap());
        assert!(!older.schema_migration_applied(229).unwrap());
        assert!(message_mutations::indexed_inputs_schema_matches(older.connection()).unwrap());
        older
            .connection()
            .execute_batch("DROP TRIGGER fail_search")
            .unwrap();
        stages.clear();
        older
            .upgrade_from(178, &mut |stage, _| stages.push(stage))
            .unwrap();
        assert_eq!(&stages, &full_stages[retirement..]);
        assert!(older.schema_migration_applied(227).unwrap());
        assert!(older.schema_migration_applied(228).unwrap());
        assert!(older.schema_migration_applied(229).unwrap());
        assert!(older.schema_migration_applied(230).unwrap());
        assert!(!older.schema_migration_applied(215).unwrap());
        assert!(message_mutations::schema_matches(older.connection()).unwrap());
        assert!(connection_has_current_data_contract(older.connection()).unwrap());
    }

    #[test]
    fn current_schema_uses_delivery_first_multi_input_agent_runs() {
        let directory =
            std::env::temp_dir().join(format!("rovai-v160-delivery-schema-{}", Uuid::new_v4()));
        let database = crate::test_support::fresh_schema_database_fast_at(&directory);
        assert!(upgrade_source::task_settings_match(database.connection()).unwrap());
        let marker = database
            .connection()
            .query_row(
                "SELECT contract_version, projection_schema_version FROM rovai_data_contract WHERE singleton = 1",
                [],
                |row| Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?)),
            )
            .unwrap();
        assert_eq!(
            marker,
            (
                CURRENT_DATA_CONTRACT_VERSION.to_string(),
                CURRENT_PROJECTION_SCHEMA_VERSION
            )
        );
        let batch_contract: (i64, i64) = database
            .connection()
            .query_row(
                r#"
                SELECT
                    (SELECT [notnull] FROM pragma_table_info('agent_run')
                        WHERE name = 'camp_turn_id'),
                    (SELECT COUNT(*) FROM pragma_table_info('agent_run_input'))
                "#,
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(
            batch_contract.0, 0,
            "CampTurn must be optional for new Runs"
        );
        assert!(
            batch_contract.1 >= 6,
            "ordered RunInput relation is missing"
        );
        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn migration_foreign_key_checks_cover_inbound_dependents_not_unrelated_history() {
        let mut connection = Connection::open_in_memory().unwrap();
        connection
            .execute_batch(
                "PRAGMA foreign_keys = OFF;
            CREATE TABLE parent(id INTEGER PRIMARY KEY);
            CREATE TABLE child(parent_id INTEGER REFERENCES parent(id));
            CREATE TABLE unrelated_parent(id INTEGER PRIMARY KEY);
            CREATE TABLE unrelated_history(parent_id INTEGER REFERENCES unrelated_parent(id));
            INSERT INTO parent VALUES (1);
            INSERT INTO child VALUES (1);
            INSERT INTO unrelated_history VALUES (99);",
            )
            .unwrap();
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .unwrap();
        // A pre-existing, unrelated violation belongs to explicit diagnostics.
        validate_migration_foreign_keys(&transaction, &["parent"]).unwrap();
        transaction.execute("DELETE FROM parent", []).unwrap();
        assert!(
            validate_migration_foreign_keys(&transaction, &["parent"])
                .unwrap_err()
                .to_string()
                .contains("child")
        );
        transaction.rollback().unwrap();
        assert_eq!(
            connection
                .query_row("SELECT count(*) FROM parent", [], |row| row
                    .get::<_, i64>(0))
                .unwrap(),
            1
        );
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .unwrap();
        transaction
            .execute_batch("DELETE FROM child; DELETE FROM parent;")
            .unwrap();
        validate_migration_foreign_keys(&transaction, &["parent", "child"]).unwrap();
        transaction.commit().unwrap();
    }

    fn assert_schema_objects(
        connection: &Connection,
        object_type: &str,
        names: &[&str],
        should_exist: bool,
    ) {
        for name in names {
            let exists: bool = connection
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = ?1 AND name = ?2)",
                    params![object_type, name],
                    |row| row.get(0),
                )
                .unwrap();
            assert_eq!(exists, should_exist, "unexpected {object_type} {name}");
        }
    }

    fn assert_table_columns(
        connection: &Connection,
        table: &str,
        required: &[&str],
        forbidden: &[&str],
    ) {
        let columns = table_columns(connection, table).unwrap();
        for column in required {
            assert!(
                columns.iter().any(|candidate| candidate == column),
                "missing {table}.{column}"
            );
        }
        for column in forbidden {
            assert!(
                !columns.iter().any(|candidate| candidate == column),
                "legacy column remains: {table}.{column}"
            );
        }
    }

    #[test]
    fn pending_input_migration_preserves_existing_camp_draft_and_reopens_idempotently() {
        let directory =
            std::env::temp_dir().join(format!("rovai-db-pending-input-{}", Uuid::new_v4()));
        let database = crate::test_support::fresh_schema_database_fast_at(&directory);
        let thread_id = crate::camp_id::ThreadId::new().to_string();
        database.connection().execute(
            "INSERT INTO camp(id, title, project_binding_kind, project_path, default_lead_agent_id,
                last_message_sequence, version, created_at, updated_at)
             VALUES (?1, 'existing Camp', 'directory', ?2, 'agent_1', 0, 1, datetime('now'), datetime('now'))",
            params![thread_id, directory.to_str().unwrap()],
        ).unwrap();
        database.connection().execute(
            "INSERT INTO camp_member(camp_id,agent_id,capability_overrides_json,status,version,joined_at)
             VALUES(?1,'agent_1','{}','active',1,datetime('now'))", [&thread_id],
        ).unwrap();
        database.connection().execute(r#"
            INSERT INTO camp_composer_draft(camp_id, body, structured_content_json, revision, created_at, updated_at, expires_at)
            VALUES (?1, 'keep draft', '[{"kind":"text","text":"keep draft"}]', 7, datetime('now'), datetime('now'), datetime('now', '+1 day'))"#,
            [&thread_id],
        ).unwrap();
        one_on_one::downgrade_for_test(database.connection());
        drop(database);
        let mut reopened = Database::open(&directory).unwrap();
        let draft: (String, i64) = reopened
            .connection()
            .query_row(
                "SELECT body, revision FROM camp_composer_draft WHERE camp_id=?1",
                [&thread_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(draft, ("keep draft".to_string(), 7));
        assert!(connection_has_current_data_contract(reopened.connection()).unwrap());
        assert_eq!(
            reopened
                .connection()
                .query_row("SELECT COUNT(*) FROM pragma_foreign_key_check", [], |row| {
                    row.get::<_, i64>(0)
                })
                .unwrap(),
            0
        );
        assert!(reopened.schema_migration_applied(239).unwrap());
        let result = crate::collaboration::CollaborationService::default()
            .send_user_camp_message(
                &mut reopened,
                &crate::command::CommandEnvelope {
                    command_id: "legacy-thread-public-send".into(),
                    actor: crate::command::ActorRef::User {
                        user_id: "local_user".into(),
                    },
                    camp_id: Some(thread_id.clone()),
                    expected_versions: vec![],
                    execution_epoch: None,
                    payload: crate::collaboration::SendUserThreadMessageCommand {
                        camp_id: thread_id.clone(),
                        content: crate::camp_content::composer_document_from_content(&[
                            crate::camp_content::StructuredThreadMessageSegment::Text {
                                text: "Publish on the legacy Thread".into(),
                            },
                        ])
                        .unwrap(),
                        source_attachments: vec![],
                        quotes: vec![],
                        reply_to_camp_message_id: None,
                        execution: None,
                        delivery_mode: crate::steer::UserDeliveryMode::Start,
                        steer_targets: None,
                    },
                },
            )
            .unwrap();
        assert_eq!(
            result.result.status,
            crate::command::CommandResultStatus::Applied,
            "{:?}",
            result.result
        );
        let projection = crate::read_model::ReadModelService
            .camp_open_projection(&mut reopened, &thread_id)
            .unwrap();
        assert_eq!(projection.camp.conversation_shape, "group");
        assert_eq!(projection.messages[0].body, "Publish on the legacy Thread");
        assert!(projection.pending_inputs.is_empty());
        drop(reopened);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn runtime_catalog_migrations_preserve_rows_and_roll_back_with_their_receipts() {
        type Downgrade = fn(&Connection);
        type Matches = fn(&Connection) -> rusqlite::Result<bool>;
        type Migrate = fn(&mut Database) -> Result<()>;
        for (version, downgrade, matches_schema, migrate) in [
            (
                216,
                hermes::downgrade_for_test as Downgrade,
                hermes::schema_matches as Matches,
                hermes::migrate as Migrate,
            ),
            (
                223,
                kilo::downgrade_for_test,
                kilo::schema_matches,
                kilo::migrate,
            ),
            (
                225,
                goose::downgrade_for_test,
                goose::schema_matches,
                goose::migrate,
            ),
        ] {
            let mut db = crate::test_support::seeded_runtime_database_owned();
            let counts = |db: &Database| {
                db.connection().query_row(
                "SELECT (SELECT COUNT(*) FROM agent_profile), (SELECT COUNT(*) FROM skill_group_assignment)",
                [], |r| Ok((r.get::<_,i64>(0)?, r.get::<_,i64>(1)?)),
            ).unwrap()
            };
            let before = counts(&db);
            downgrade(db.connection());
            db.connection()
                .execute_batch(&format!(
                    "CREATE TEMP TRIGGER fail_catalog BEFORE INSERT ON schema_migration
                 WHEN NEW.version={version} BEGIN SELECT RAISE(ABORT,'catalog rollback'); END;"
                ))
                .unwrap();
            assert!(
                migrate(&mut db)
                    .unwrap_err()
                    .to_string()
                    .contains("catalog rollback")
            );
            assert!(!matches_schema(db.connection()).unwrap());
            assert!(!db.schema_migration_applied(version).unwrap());
            assert!(
                matches!(classify_database_contract(db.connection()).unwrap(),
                DatabaseContractClassification::SupportedMigrationSource(ref m)
                if m.projection_schema_version == version - 51)
            );
            db.connection()
                .execute_batch("DROP TRIGGER fail_catalog")
                .unwrap();
            migrate(&mut db).unwrap();
            assert!(matches_schema(db.connection()).unwrap());
            assert_eq!(counts(&db), before);
            db.close();
            let reopened = Database::open(db.directory()).unwrap();
            assert!(reopened.schema_migration_applied(version).unwrap());
            assert!(connection_has_current_data_contract(reopened.connection()).unwrap());
        }
    }

    #[test]
    fn usage_migration_preserves_totals_and_tolerates_absent_optional_storage() {
        let mut db = crate::test_support::fresh_schema_database_fast_owned();
        runcard_usage::assert_upgrade(&mut db);
        db.migrate().unwrap();
        runcard_usage::assert_optional_upgrade(&mut db);
    }

    #[test]
    fn a_new_database_seeds_durable_companions() {
        let directory = std::env::temp_dir().join(format!("rovai-db-test-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&directory).unwrap();
        let database = Database::open(&directory).expect("database should open");
        assert_eq!(database.path(), directory.join("rovai.sqlite"));
        let (agent_count, runtime_enabled_count): (i64, i64) = database
            .connection()
            .query_row(
                "SELECT COUNT(*), SUM(runtime_enabled) FROM agent_profile",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .expect("AgentProfile count");
        assert_eq!(agent_count, 4);
        assert_eq!(runtime_enabled_count, 0);
        let avatar_refs = database
            .connection()
            .prepare("SELECT id, avatar_ref FROM agent_profile ORDER BY id")
            .expect("built-in avatar statement")
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })
            .expect("built-in avatar rows")
            .collect::<rusqlite::Result<Vec<_>>>()
            .expect("built-in avatar refs");
        assert_eq!(
            avatar_refs,
            vec![
                ("agent_1".to_string(), LUOKE_AVATAR_REF.to_string()),
                ("agent_2".to_string(), MUWA_AVATAR_REF.to_string()),
                ("agent_3".to_string(), MIANZHI_AVATAR_REF.to_string()),
                ("agent_4".to_string(), QILU_AVATAR_REF.to_string()),
            ]
        );
        let memory_write_capability_count: i64 = database
            .connection()
            .query_row(
                r#"
                SELECT COUNT(*)
                FROM agent_profile
                WHERE EXISTS (
                    SELECT 1
                    FROM json_each(agent_profile.default_capabilities_json)
                    WHERE json_each.value IN ('memory.write', 'memory.propose_change')
                )
                "#,
                [],
                |row| row.get(0),
            )
            .expect("Starter Memory Write capability count");
        assert_eq!(memory_write_capability_count, 0);
        let built_in_identity: (String, String, String, String) = database
            .connection()
            .query_row(
                r#"
                SELECT display_name, team_role, professional_responsibilities,
                       personality_traits_json
                FROM agent_profile WHERE id = 'agent_2'
                "#,
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
            )
            .expect("built-in identity");
        assert_eq!(built_in_identity.0, "芝士");
        assert_eq!(built_in_identity.1, "鉴定士");
        assert_eq!(
            built_in_identity.2,
            "负责文档、方案与代码评审，核查事实准确性、结构完整性、边界条件、潜在风险，以及方案与实现是否一致，并给出明确、可执行的评审结论与修改建议。"
        );
        assert_eq!(built_in_identity.3, r#"["严谨","沉稳","公正"]"#);
        let removed_identity_columns = database
            .connection()
            .prepare("PRAGMA table_info(agent_profile)")
            .unwrap()
            .query_map([], |row| row.get::<_, String>(1))
            .unwrap()
            .collect::<rusqlite::Result<Vec<_>>>()
            .unwrap();
        for removed in [
            "species",
            "persona_label",
            "role_title",
            "role_contract",
            "role_description",
            "instructions",
        ] {
            assert!(
                !removed_identity_columns
                    .iter()
                    .any(|column| column == removed)
            );
        }
        let project_count: i64 = database
            .connection()
            .query_row("SELECT COUNT(*) FROM project", [], |row| row.get(0))
            .expect("Project count");
        let camp_count: i64 = database
            .connection()
            .query_row("SELECT COUNT(*) FROM camp", [], |row| row.get(0))
            .expect("Camp count");
        assert_eq!(project_count, 0);
        assert_eq!(camp_count, 0);
        drop(database);
        let reopened = Database::open(&directory).unwrap();
        assert_eq!(reopened.path(), directory.join("rovai.sqlite"));
        let connection = reopened.connection();
        assert!(
            reopened
                .schema_migration_applied(CURRENT_PROJECTION_SCHEMA_VERSION + 50)
                .unwrap()
        );
        for table in ["planned_shutdown_cycle", "pragma_foreign_key_check"] {
            let count: i64 = connection
                .query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |row| {
                    row.get(0)
                })
                .unwrap();
            assert_eq!(count, 0, "{table}");
        }
        drop(reopened);
        std::fs::remove_dir_all(directory).expect("temporary database should be removable");
    }

    #[test]
    fn current_schema_contains_required_contract_objects() {
        let directory =
            std::env::temp_dir().join(format!("rovai-current-schema-test-{}", Uuid::new_v4()));
        let mut database = crate::test_support::fresh_schema_database_fast_at(&directory);
        assert_eq!(
            database
                .connection()
                .query_row("SELECT count(*) FROM schema_migration", [], |row| row
                    .get::<_, i64>(0))
                .unwrap(),
            1
        );
        memory_capability::assert_upgrade(&mut database);
        let connection = database.connection();
        assert!(matches!(
            classify_startup_contract(connection).unwrap(),
            DatabaseContractClassification::Current(_)
        ));
        connection
            .execute_batch("SAVEPOINT current_receipt")
            .unwrap();
        connection
            .execute(
                "DELETE FROM schema_migration WHERE version = ?1",
                [CURRENT_PROJECTION_SCHEMA_VERSION + 50],
            )
            .unwrap();
        assert!(matches!(
            classify_startup_contract(connection).unwrap(),
            DatabaseContractClassification::Unknown(_)
        ));
        connection
            .execute_batch("ROLLBACK TO current_receipt; RELEASE current_receipt")
            .unwrap();

        assert_schema_objects(
            connection,
            "table",
            &[
                "runtime_common_environment",
                "member_environment_inheritance",
                "web_pasted_text_attachment",
                "team",
                "creation_preferences",
                "thread_team_bootstrap",
                "memory_preference",
                "memory",
                "memory_revision",
                "memory_revision_retrieval_key",
                "hearth_review_item",
                "memory_supersession",
                "memory_fts",
                "memory_access_evidence",
            ],
            true,
        );

        for adapter in crate::agent_profile::AdapterKind::ALL {
            let kind = adapter.as_str();
            connection
                .execute(
                    "INSERT INTO adapter_installation(
                    id, adapter_kind, executable_path, command_name, installation_class,
                    source, auth_scope, enabled, version, created_at, updated_at
                 ) VALUES (?1, ?1, ?2, ?1, 'custom', 'custom', 'default', 1, 1, 'now', 'now')",
                    params![kind, format!("/tmp/{kind}")],
                )
                .unwrap_or_else(|error| panic!("{kind}: {error}"));
        }
        assert_schema_objects(
            connection,
            "table",
            &[
                "runtime_executable_identity",
                "agent_run_execution_evidence",
                "skill",
                "skill_revision",
                "skill_group_assignment",
                "skill_projection_observation",
                "message_delivery",
                "message_delivery_attempt",
                "message_delivery_retry",
                "context_manifest",
                "runtime_input_delivery",
                "runtime_usage_collection_state",
                "runtime_usage_run_summary",
                "runtime_usage_hourly",
                "runtime_cost_reconciliation_bucket",
                "runtime_usage_checkpoint",
                "skill_projection_run_registration",
                "camp_attachment_view",
                "camp_attachment_view_entry",
                "camp_attachment_view_operation",
                "camp_attachment_view_operation_entry",
                "camp_attachment_publication_resolution",
                "automation",
                "automation_run",
                "automation_notification_delivery",
                "mission",
                "mission_activity",
                "mission_start",
                "mission_pr",
                "mission_execution_host",
                "mission_workspace",
                "task_preference",
            ],
            true,
        );
        let legacy_objects = [
            "in_app_notification",
            "memory_proposal",
            "hearth_memory_proposal",
            "memory_projection_observation",
            "memory_auto_policy",
            "conversation_input",
            "inbox_message",
            "return_obligation",
            "codex_home_cleanup",
            "camp_run_continuation",
            "camp_run_continuation_input",
            "camp_summary",
            "camp_summary_frontier",
            "context_compaction_attempt",
            "context_compaction_waiter",
            "context_summary_config",
            "camp_summary_fts",
            "message_delivery_context_manifest",
            "monitoring_collection_state",
            "monitoring_run_enrollment",
            "runtime_usage_raw_observation",
        ];
        assert_schema_objects(connection, "table", &legacy_objects, false);
        assert_schema_objects(connection, "view", &legacy_objects, false);
        assert_schema_objects(
            connection,
            "index",
            &[
                "message_delivery_gather_capture_source_idx",
                "message_delivery_projection_gate_idx",
                "camp_attachment_publication_revision_unique",
                "camp_attachment_publication_writer_intent_idx",
                "message_attachment_runtime_projection_idx",
                "automation_due_idx",
                "automation_run_occurrence_unique",
                "automation_run_active_idx",
                "automation_run_history_idx",
                "automation_notification_claim_idx",
                "camp_turn_automation_run_unique",
                "camp_navigation_window_idx",
                "agent_run_navigation_active_idx",
                "agent_run_navigation_legacy_active_idx",
            ],
            true,
        );

        assert_table_columns(
            connection,
            "conversation",
            &[
                "last_input_sequence",
                "last_accepted_public_boundary_sequence",
            ],
            &["native_read_through_camp_message_sequence"],
        );
        assert_table_columns(
            connection,
            "context_manifest",
            &[
                "bootstrap_evidence_id",
                "current_input_source_json",
                "attachment_refs_json",
                "attachment_digest",
                "mcp_exposure_json",
                "mcp_exposure_digest",
                "mcp_projection_digest",
                "skill_exposure_json",
                "skill_exposure_digest",
                "previous_accepted_public_boundary_sequence",
                "context_delivery_profile_version",
                "context_delivery_profile_json",
                "context_delivery_profile_digest",
                "originating_public_user_message_ref_json",
                "recent_message_refs_json",
                "omitted_message_count",
                "omitted_message_sequence_start",
                "omitted_message_sequence_end",
                "shared_message_evidence_json",
                "shared_message_evidence_digest",
                "run_fact_payload_json",
                "run_fact_refs_json",
                "run_fact_digest",
            ],
            &[
                "camp_summary_ids_json",
                "coverage_baseline_sequence",
                "task_context_json",
                "task_context_digest",
                "run_notice_refs_json",
                "memory_guide_json",
            ],
        );
        assert_table_columns(
            connection,
            "camp_message",
            &[
                "presentation_json",
                "structured_content_json",
                "effective_recipient_ids_json",
                "recipient_set_digest",
                "recipient_presentation_json",
                "source_operation_id",
            ],
            &[],
        );
        assert_table_columns(
            connection,
            "camp",
            &[
                "activation_state",
                "archived_at",
                "project_binding_kind",
                "project_path",
            ],
            &["status"],
        );
        assert_table_columns(
            connection,
            "agent_run",
            &[
                "terminal_resolution_source",
                "terminal_reason_code",
                "runtime_observed_model_id",
                "claim_previous_public_boundary_sequence",
                "claim_has_additional_public_messages",
                "starting_git_observation_json",
                "ending_git_observation_json",
            ],
            &["trigger_conversation_input_id"],
        );
        assert_table_columns(
            connection,
            "memory_revision",
            &[
                "actor_kind",
                "actor_id",
                "source_agent_run_id",
                "created_from_hearth_review_item_id",
            ],
            &["authority_status", "confirmed_from_revision_id"],
        );
        assert_table_columns(
            connection,
            "notification_occurrence",
            &["source_message_id", "admitted_episode_version"],
            &[],
        );
        assert_table_columns(
            connection,
            "notification_preference",
            &["user_mention_heads_up_enabled"],
            &[],
        );
        assert_table_columns(
            connection,
            "notification_change_journal",
            &[
                "affected_acknowledgement_id",
                "cleared_through_attention_revision",
            ],
            &[],
        );
        assert_table_columns(connection, "task", &[], &["version"]);
        assert_table_columns(connection, "agent_run", &[], &["task_version_at_admission"]);
        assert_table_columns(
            connection,
            "agent_run_input",
            &["context_manifest_version", "default_recipient_display_name"],
            &[],
        );
        assert_table_columns(
            connection,
            "camp_turn",
            &[
                "automation_run_id",
                "a2a_run_slots_allocated",
                "aggregate_reason_code",
            ],
            &[],
        );
        assert_table_columns(
            connection,
            "skill_projection_observation",
            &["operation_id", "entry_identity"],
            &[],
        );
        assert_table_columns(
            connection,
            "skill_projection_run_registration",
            &[
                "agent_run_id",
                "execution_epoch",
                "execution_root",
                "root_identity",
                "registered_at",
            ],
            &[],
        );
        assert_table_columns(
            connection,
            "camp_attachment_view",
            &[
                "catalog_revision",
                "semantic_catalog_digest",
                "semantic_revision",
                "resolved_revision",
                "resolution_digest",
            ],
            &[],
        );
        assert_table_columns(
            connection,
            "camp_attachment_view_operation",
            &[
                "source_kind",
                "camp_message_id",
                "semantic_revision",
                "resolution_state",
                "resolution_ledger_digest",
                "terminal_failure_code",
            ],
            &[],
        );
        assert_table_columns(
            connection,
            "message_attachment",
            &[
                "runtime_projection_state",
                "publication_operation_id",
                "publication_semantic_revision",
            ],
            &[],
        );
        assert_table_columns(
            connection,
            "message_delivery",
            &[
                "pre_dispatch_gate",
                "projection_operation_id",
                "edge_kind",
                "target_parent_agent_run_id",
                "return_to_agent_run_id",
            ],
            &["task_version_at_admission"],
        );
        assert_table_columns(
            connection,
            "camp_attachment_view_entry",
            &["published_catalog_revision"],
            &[],
        );
        assert_schema_objects(
            connection,
            "index",
            &[
                "skill_projection_operation_unique",
                "skill_projection_run_registration_root_idx",
            ],
            true,
        );
        assert_schema_objects(
            connection,
            "trigger",
            &[
                "context_manifest_v40_only_insert",
                "context_manifest_version_immutable",
                "agent_run_input_v40_only_insert",
                "agent_run_input_context_projection_immutable",
                "runtime_input_delivery_attachment_auth_insert",
                "camp_attachment_view_camp_insert",
                "automation_run_snapshot_immutable",
                "automation_run_terminal_immutable",
                "camp_turn_automation_run_insert_valid",
                "camp_turn_automation_run_immutable",
                "automation_run_dispatch_link_valid",
                "camp_navigation_event_insert",
                "camp_navigation_event_sequence",
            ],
            true,
        );
        assert_schema_objects(
            connection,
            "trigger",
            &[
                "context_manifest_v20_only_insert",
                "context_manifest_v21_only_insert",
                "context_manifest_v29_only_insert",
                "agent_run_input_v29_only_insert",
                "context_manifest_v32_only_insert",
                "agent_run_input_v32_only_insert",
            ],
            false,
        );

        let schema_sql = |name: &str| -> String {
            connection
                .query_row(
                    "SELECT sql FROM sqlite_master WHERE name = ?1",
                    [name],
                    |row| row.get(0),
                )
                .unwrap_or_else(|err| panic!("{name}: {err}"))
        };
        let active_index = schema_sql("agent_run_active_conversation_unique");
        assert!(active_index.contains("'running', 'waiting'"));
        assert!(!active_index.contains("'queued'"));
        for (name, terms) in [
            ("agent_profile", &["'cursor-agent'", "'kimi-code-cli'"][..]),
            ("skill_group_assignment", &["'cursor'", "'kimi'"]),
            ("skill_projection_observation", &["'cursor'", "'kimi'"]),
            (
                "message_delivery",
                &[
                    "edge_kind IN ('forward', 'return')",
                    "a2a_depth BETWEEN 0 AND 5",
                ],
            ),
            ("notification_occurrence", &["user_mention"]),
            (
                "notification_occurrence_disposition_changed",
                &["affected_acknowledgement_id"],
            ),
            (
                "notification_episode_cleared",
                &["cleared_through_attention_revision"],
            ),
            (
                "planned_shutdown_cycle",
                &[
                    "protocol_version IN (2, 3)",
                    "fenced_agent_run_count",
                    "unsettled_effect_agent_run_count",
                ],
            ),
            (
                "agent_run",
                &[
                    "terminal_resolution_source IN ('runtime_terminal', 'migration')",
                    "planned_shutdown_completed",
                    "planned_shutdown_failed",
                    "planned_shutdown_cancelled",
                ],
            ),
            ("camp_turn", &["required_run_incomplete"]),
            (
                "context_manifest",
                &[
                    "formatter_version = 20",
                    "message_projection_audience TEXT NOT NULL",
                    "a2a_guidance_evidence_json TEXT",
                    "a2a_guidance_evidence_digest TEXT",
                    "CHECK(context_delivery_profile_version IN (4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16))",
                    "collaboration_state_included INTEGER NOT NULL",
                ],
            ),
            (
                "runtime_input_delivery",
                &[
                    "CHECK(bootstrap_redelivery_envelope_version = 2)",
                    "CHECK(bootstrap_redelivery_formatter_version = 2)",
                ],
            ),
        ] {
            let sql = schema_sql(name);
            for term in terms {
                assert!(sql.contains(term), "{name} is missing {term}");
            }
        }
        assert!(upgrade_source::frozen_context_matches(connection).unwrap());
        for table in [
            "camp_composer_draft",
            "pending_camp_input",
            "pending_input_edit_session",
            "camp_message",
            "single_chat_composer_draft",
            "single_chat_pending_input",
            "single_chat_pending_input_edit_session",
            "conversation_message",
        ] {
            let default: String = connection
                .query_row(
                    "SELECT dflt_value FROM pragma_table_info(?1) WHERE name='quotes_json'",
                    [table],
                    |row| row.get(0),
                )
                .unwrap();
            assert_eq!(default, "'[]'", "{table}");
        }
        let contract: (String, i64) = connection
            .query_row(
                "SELECT contract_version, projection_schema_version FROM rovai_data_contract WHERE singleton = 1",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(
            contract,
            (
                CURRENT_DATA_CONTRACT_VERSION.to_string(),
                CURRENT_PROJECTION_SCHEMA_VERSION
            )
        );
        let foreign_key_violations: i64 = connection
            .query_row("SELECT COUNT(*) FROM pragma_foreign_key_check", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(foreign_key_violations, 0);

        let structured_content_error = connection
            .execute(
                "INSERT INTO camp_message(id, structured_content_json) VALUES ('null-content', NULL)",
                [],
            )
            .expect_err("CampMessage without Structured Content must be rejected");
        assert!(
            structured_content_error
                .to_string()
                .contains("CampMessage Structured Content is required")
        );
        let runtime_error = connection
            .execute(
                "UPDATE agent_profile SET selected_runtime_adapter_kind = 'codex-cli' WHERE id = 'agent_1'",
                [],
            )
            .expect_err("partial Member Runtime Configuration must be rejected");
        assert!(
            runtime_error
                .to_string()
                .contains("Member Runtime Configuration must be complete or absent")
        );

        connection
            .execute(
                r#"
                INSERT INTO camp(
                    id, title, project_binding_kind, project_path, created_at, updated_at
                ) VALUES (
                    'current-default-active', 'Existing creation', 'quick_chat', '/quick-chat',
                    '2026-08-09T00:00:00Z', '2026-08-09T00:00:00Z'
                )
                "#,
                [],
            )
            .unwrap();
        let activation_state: String = connection
            .query_row(
                "SELECT activation_state FROM camp WHERE id = 'current-default-active'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(activation_state, "active");
        assert!(
            connection
                .execute(
                    "UPDATE camp SET activation_state = 'unknown' WHERE id = 'current-default-active'",
                    [],
                )
                .is_err()
        );

        drop(database);
        std::fs::remove_dir_all(directory).expect("temporary database should be removable");
    }
}

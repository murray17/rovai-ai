//! Private member configuration; retire historical launch environments without decrypting them.
use super::*;

const OBJECTS: &[(&str, &str)] = &[
    (
        "member_runtime_environment",
        "CREATE TABLE member_runtime_environment (
        member_id TEXT NOT NULL REFERENCES agent_profile(id),
        runtime_kind TEXT NOT NULL,
        revision INTEGER NOT NULL CHECK(revision>0),
        ciphertext BLOB NOT NULL,
        PRIMARY KEY(member_id,runtime_kind,revision)
    )",
    ),
    (
        "runtime_environment_plan",
        "CREATE TABLE runtime_environment_plan (
        id TEXT PRIMARY KEY,
        identity TEXT NOT NULL UNIQUE,
        ciphertext BLOB NOT NULL
    )",
    ),
    (
        "runtime_environment_legacy",
        "CREATE TABLE runtime_environment_legacy (
        runtime_kind TEXT PRIMARY KEY,
        identity TEXT NOT NULL,
        ciphertext BLOB NOT NULL,
        variable_count INTEGER NOT NULL CHECK(variable_count>0),
        acknowledged_identity TEXT
    )",
    ),
];

pub(super) fn schema_matches(connection: &Connection, retired: bool) -> rusqlite::Result<bool> {
    for (name, sql) in OBJECTS {
        if retired && *name == "runtime_environment_plan" {
            continue;
        }
        let actual: Option<String> = connection
            .query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name=?1",
                [name],
                |r| r.get(0),
            )
            .optional()?;
        let normalize = |s: &str| s.split_whitespace().collect::<String>();
        if actual.as_deref().map(normalize) != Some(normalize(sql)) {
            return Ok(false);
        }
    }
    Ok(true)
}

pub(super) fn migrate(database: &mut Database) -> Result<()> {
    let tx = database
        .connection
        .transaction_with_behavior(TransactionBehavior::Immediate)?;
    anyhow::ensure!(
        matches!(classify_database_contract(&tx)?,
        DatabaseContractClassification::SupportedMigrationSource(ref marker)
        if marker.contract_version=="v1.72" && marker.projection_schema_version==140),
        "Member environment migration requires v1.72/schema 140"
    );
    for (_, sql) in OBJECTS {
        tx.execute_batch(sql)?;
    }
    crate::member_environment::archive_legacy(&tx)?;
    tx.execute_batch("INSERT INTO schema_migration VALUES(191,datetime('now'));
        UPDATE rovai_data_contract SET projection_schema_version=141,updated_at=datetime('now') WHERE singleton=1;")?;
    anyhow::ensure!(
        matches!(
            classify_database_contract(&tx)?,
            DatabaseContractClassification::SupportedMigrationSource(ref marker) if marker.projection_schema_version == 141
        ),
        "Member environment schema admission failed"
    );
    tx.commit()?;
    Ok(())
}

const SESSION_SQL: &str = "CREATE TABLE conversation_runtime_environment (
    conversation_id TEXT NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
    runtime_kind TEXT NOT NULL,
    plan_id TEXT NOT NULL REFERENCES runtime_environment_plan(id),
    revision INTEGER NOT NULL CHECK(revision>=0),
    PRIMARY KEY(conversation_id,runtime_kind)
)";

pub(super) fn session_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    let sql: Option<String> = connection
        .query_row(
            "SELECT sql FROM sqlite_master WHERE name='conversation_runtime_environment'",
            [],
            |r| r.get(0),
        )
        .optional()?;
    let normalize = |s: &str| s.split_whitespace().collect::<String>();
    Ok(sql.as_deref().map(normalize) == Some(normalize(SESSION_SQL)))
}

pub(super) fn migrate_sessions(database: &mut Database) -> Result<()> {
    let tx = database
        .connection
        .transaction_with_behavior(TransactionBehavior::Immediate)?;
    anyhow::ensure!(
        matches!(classify_database_contract(&tx)?,
        DatabaseContractClassification::SupportedMigrationSource(ref marker) if marker.contract_version == "v1.72" && marker.projection_schema_version == 141),
        "Session environment migration requires v1.72/schema 141"
    );
    tx.execute_batch(SESSION_SQL)?;
    tx.execute_batch("INSERT INTO schema_migration VALUES(192,datetime('now'));
        UPDATE rovai_data_contract SET projection_schema_version=142,updated_at=datetime('now') WHERE singleton=1;")?;
    anyhow::ensure!(
        matches!(
            classify_database_contract(&tx)?,
            DatabaseContractClassification::SupportedMigrationSource(ref marker) if marker.projection_schema_version == 142
        ),
        "Session environment schema admission failed"
    );
    tx.commit()?;
    Ok(())
}

pub(super) fn retired_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    connection.query_row("SELECT NOT EXISTS(SELECT 1 FROM sqlite_master WHERE name IN ('conversation_runtime_environment','runtime_environment_plan'))", [], |r| r.get(0))
}

pub(super) fn retire_snapshots(database: &mut Database) -> Result<()> {
    let tx = database
        .connection
        .transaction_with_behavior(TransactionBehavior::Immediate)?;
    anyhow::ensure!(
        matches!(classify_database_contract(&tx)?,
        DatabaseContractClassification::SupportedMigrationSource(ref marker) if marker.contract_version == "v1.72" && marker.projection_schema_version == 142),
        "Retiring environment snapshots requires v1.72/schema 142"
    );
    // Neither keys nor ciphertext are read. Saved member configuration, native
    // bindings, messages and historical Run identities remain untouched.
    tx.execute_batch("DROP TABLE conversation_runtime_environment;
        DROP TABLE runtime_environment_plan;
        INSERT INTO schema_migration VALUES(193,datetime('now'));
        UPDATE rovai_data_contract SET projection_schema_version=143,updated_at=datetime('now') WHERE singleton=1;")?;
    anyhow::ensure!(
        matches!(
            classify_database_contract(&tx)?,
            DatabaseContractClassification::SupportedMigrationSource(ref marker) if marker.projection_schema_version == 143
        ),
        "Environment snapshot retirement admission failed"
    );
    tx.commit()?;
    Ok(())
}

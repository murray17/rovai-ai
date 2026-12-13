//! Presentation receipts and the last successful helper; never model context.
use super::*;

const OBJECTS: &[(&str, &str)] = &[
    (
        "member_creation",
        "CREATE TABLE member_creation (
        creation_id TEXT PRIMARY KEY NOT NULL,
        camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
        snapshot_json TEXT NOT NULL CHECK(json_valid(snapshot_json)),
        created_at TEXT NOT NULL
    )",
    ),
    (
        "member_creation_camp_idx",
        "CREATE INDEX member_creation_camp_idx ON member_creation(camp_id, created_at, creation_id)",
    ),
    (
        "member_creation_preference",
        "CREATE TABLE member_creation_preference (
        singleton INTEGER PRIMARY KEY CHECK(singleton=1),
        helper_agent_id TEXT NOT NULL
    )",
    ),
];

pub(super) fn schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    for (name, expected) in OBJECTS {
        let actual: Option<String> = connection
            .query_row(
                "SELECT sql FROM sqlite_master WHERE name=?1",
                [name],
                |row| row.get(0),
            )
            .optional()?;
        let normalize = |sql: &str| sql.split_whitespace().collect::<String>();
        if actual.as_deref().map(normalize) != Some(normalize(expected)) {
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
        if marker.contract_version == "v1.72" && marker.projection_schema_version == 131),
        "Member creation receipts require v1.72/schema 131"
    );
    for (_, sql) in OBJECTS {
        tx.execute_batch(sql)?;
    }
    tx.execute_batch("INSERT INTO schema_migration VALUES (182, datetime('now'));
        UPDATE rovai_data_contract SET projection_schema_version=132, updated_at=datetime('now') WHERE singleton=1;")?;
    anyhow::ensure!(
        schema_matches(&tx)?,
        "Member creation receipt schema is incomplete"
    );
    anyhow::ensure!(
        matches!(
            classify_database_contract(&tx)?,
            DatabaseContractClassification::Current(_)
                | DatabaseContractClassification::SupportedMigrationSource(_)
        ),
        "Member creation migration failed schema admission"
    );
    tx.commit()?;
    Ok(())
}

//! Add stable inline member references without changing model context or existing text.
use super::*;

const TABLE: &str = "CREATE TABLE mission_description (
    mission_id TEXT PRIMARY KEY NOT NULL REFERENCES mission(id) ON DELETE CASCADE,
    content_json TEXT NOT NULL CHECK(json_valid(content_json) AND json_type(content_json)='array')
)";

pub(super) fn schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    let actual: Option<String> = connection
        .query_row(
            "SELECT sql FROM sqlite_master WHERE name='mission_description'",
            [],
            |r| r.get(0),
        )
        .optional()?;
    let normalize = |sql: &str| sql.split_whitespace().collect::<String>();
    Ok(actual.as_deref().map(normalize) == Some(normalize(TABLE)))
}

pub(super) fn migrate(database: &mut Database) -> Result<()> {
    let tx = database
        .connection
        .transaction_with_behavior(TransactionBehavior::Immediate)?;
    anyhow::ensure!(
        matches!(classify_database_contract(&tx)?, DatabaseContractClassification::SupportedMigrationSource(ref marker) if marker.contract_version=="v1.72" && marker.projection_schema_version==136),
        "Mission descriptions require v1.72/schema 136"
    );
    // Main's receipt 185 already owns this exact table and its structured atoms.
    // Preserve those rows; only Preview sources need the text-only backfill.
    if !schema_matches(&tx)? {
        tx.execute_batch(TABLE)?;
        tx.execute_batch("INSERT INTO mission_description SELECT id, CASE WHEN description='' THEN '[]' ELSE json_array(json_object('kind','text','text',description)) END FROM mission;")?;
    }
    tx.execute_batch("INSERT INTO schema_migration VALUES(187,datetime('now'));
        UPDATE rovai_data_contract SET projection_schema_version=137,updated_at=datetime('now') WHERE singleton=1;")?;
    validate_migration_foreign_keys(&tx, &["mission_description"])?;
    anyhow::ensure!(
        matches!(
            classify_database_contract(&tx)?,
            DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.projection_schema_version == 137
        ),
        "Mission description schema admission failed"
    );
    tx.commit()?;
    Ok(())
}

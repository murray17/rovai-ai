//! Only generated Web paste files need deletion eligibility; ordinary upload receipts are unchanged.
use super::*;
const SCHEMA: &str = "CREATE TABLE web_pasted_text_attachment (
    attachment_id TEXT PRIMARY KEY,
    camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
    client_id TEXT NOT NULL REFERENCES web_editor_identity(client_id),
    source_path TEXT NOT NULL UNIQUE,
    entered_send_flow INTEGER NOT NULL DEFAULT 0 CHECK(entered_send_flow IN (0,1))
)";
pub(super) fn schema_matches(c: &Connection) -> rusqlite::Result<bool> {
    let sql: Option<String> = c.query_row("SELECT sql FROM sqlite_master WHERE type='table' AND name='web_pasted_text_attachment'", [], |r|r.get(0)).optional()?;
    let compact = |s: &str| s.split_whitespace().collect::<String>();
    Ok(sql.as_deref().map(compact) == Some(compact(SCHEMA)))
}
pub(super) fn migrate(db: &mut Database) -> Result<()> {
    let tx = db
        .connection
        .transaction_with_behavior(TransactionBehavior::Immediate)?;
    anyhow::ensure!(
        matches!(classify_database_contract(&tx)?, DatabaseContractClassification::SupportedMigrationSource(ref m) if m.projection_schema_version==161),
        "Web pasted text requires schema 161"
    );
    tx.execute_batch(SCHEMA)?;
    tx.execute_batch("INSERT INTO schema_migration VALUES(212,datetime('now')); UPDATE rovai_data_contract SET projection_schema_version=162,updated_at=datetime('now') WHERE singleton=1;")?;
    anyhow::ensure!(
        matches!(
            classify_database_contract(&tx)?,
            DatabaseContractClassification::Current(_)
                | DatabaseContractClassification::SupportedMigrationSource(_)
        ),
        "Web pasted text schema admission failed"
    );
    tx.commit()?;
    Ok(())
}

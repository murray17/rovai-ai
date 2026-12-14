//! Extend the audience constraint; retain every frozen row and evidence byte.
use super::*;

const LEGACY_CHECK: &str = "CHECK(message_projection_audience = 'agent_v1')";
const CURRENT_CHECK: &str = "CHECK(message_projection_audience IN ('agent_v1', 'agent_v2'))";

fn manifest_schema(connection: &Connection) -> rusqlite::Result<String> {
    connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='context_manifest'",
        [],
        |row| row.get(0),
    )
}

pub(super) fn schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    Ok(manifest_schema(connection)?.contains(CURRENT_CHECK))
}

pub(super) fn migrate(database: &mut Database) -> Result<()> {
    database
        .connection
        .execute_batch("PRAGMA foreign_keys=OFF;")?;
    let result = (|| -> Result<()> {
        let tx = database
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        anyhow::ensure!(
            matches!(classify_database_contract(&tx)?, DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.contract_version == "v1.72" && marker.projection_schema_version == 130),
            "User projection migration requires v1.72/schema 130"
        );
        let before = public_history_claim_preserved_evidence_digest(&tx)?;
        let source = manifest_schema(&tx)?;
        anyhow::ensure!(
            source.contains(LEGACY_CHECK),
            "User projection audience constraint is missing"
        );
        let target = replacement_table_schema_v171(source, "context_manifest")
            .replace(LEGACY_CHECK, CURRENT_CHECK);
        rebuild_table_v171(&tx, "context_manifest", &target, &[], &[])?;
        tx.execute_batch("INSERT INTO schema_migration VALUES (181, datetime('now'));
            UPDATE rovai_data_contract SET projection_schema_version=131, updated_at=datetime('now') WHERE singleton=1;")?;
        anyhow::ensure!(
            before == public_history_claim_preserved_evidence_digest(&tx)?,
            "User projection migration changed frozen evidence"
        );
        validate_migration_foreign_keys(&tx, &["context_manifest"])?;
        anyhow::ensure!(
            matches!(
                classify_database_contract(&tx)?,
                DatabaseContractClassification::SupportedMigrationSource(ref marker) if marker.projection_schema_version == 131
            ),
            "User projection migration failed schema admission"
        );
        tx.commit()?;
        Ok(())
    })();
    let restored = database.connection.execute_batch("PRAGMA foreign_keys=ON;");
    result?;
    restored?;
    Ok(())
}

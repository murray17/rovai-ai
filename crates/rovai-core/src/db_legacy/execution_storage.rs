//! New lifecycle rows keep independent input/result previews; legacy bodies stay untouched.
use super::*;

pub(super) fn schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('agent_run_execution_evidence')
            WHERE name='storage_version' AND type='INTEGER')
         AND EXISTS(SELECT 1 FROM sqlite_master WHERE type='trigger'
            AND name='execution_evidence_storage_version_immutable')
         AND EXISTS(SELECT 1 FROM sqlite_master WHERE type='trigger'
            AND name='execution_evidence_storage_version_insert')
         AND EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='managed_blob'
            AND instr(sql, '''camp_deletion''') > 0)",
        [],
        |row| row.get(0),
    )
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
            matches!(classify_database_contract(&tx)?,
            DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.projection_schema_version == 149),
            "Execution storage requires schema 149"
        );
        // Only Managed Blob metadata is rebuilt to extend its closed GC-owner set.
        // No evidence rows or Blob files are read or rewritten by this migration.
        expand_closed_set(
            &tx,
            "managed_blob",
            "'execution_lifecycle', 'file_change_projection'",
            "'execution_lifecycle', 'file_change_projection', 'camp_deletion'",
        )?;
        // A column CHECK would force SQLite to scan all old evidence; guard new writes instead.
        tx.execute_batch("ALTER TABLE agent_run_execution_evidence ADD COLUMN storage_version INTEGER NOT NULL DEFAULT 1;
            CREATE TRIGGER execution_evidence_storage_version_insert BEFORE INSERT ON agent_run_execution_evidence
                WHEN NEW.storage_version NOT IN (1, 2) OR (NEW.storage_version = 2 AND
                    (NEW.operation_id IS NULL OR NEW.input_preview_json IS NULL OR NEW.payload_preview_json <> '{}'))
                BEGIN SELECT RAISE(ABORT, 'invalid operation storage format'); END;
            CREATE TRIGGER execution_evidence_storage_version_immutable
                BEFORE UPDATE OF storage_version ON agent_run_execution_evidence
                WHEN NEW.storage_version <> OLD.storage_version
                BEGIN SELECT RAISE(ABORT, 'operation storage format is fixed at creation'); END;
            INSERT INTO schema_migration VALUES(200,datetime('now'));
            UPDATE rovai_data_contract SET projection_schema_version=150,updated_at=datetime('now') WHERE singleton=1;")?;
        anyhow::ensure!(
            matches!(
                classify_database_contract(&tx)?,
                DatabaseContractClassification::Current(_)
                    | DatabaseContractClassification::SupportedMigrationSource(_)
            ),
            "Execution storage admission failed"
        );
        tx.commit()?;
        Ok(())
    })();
    let restored = database.connection.execute_batch("PRAGMA foreign_keys=ON;");
    result?;
    restored?;
    Ok(())
}

//! Directory mode is independent of the frozen message-body publication fence.
use super::*;

pub(super) fn schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    connection.query_row("SELECT EXISTS(SELECT 1 FROM pragma_table_info('context_manifest')
        WHERE name='live_history_directory' AND type='INTEGER')
        AND (SELECT count(*) FROM pragma_table_info('camp') WHERE name IN ('history_activity_at','history_activity_message_id','history_activity_initialized'))=3
        AND (SELECT count(*) FROM sqlite_master WHERE name IN ('camp_history_uninitialized_idx','camp_history_directory_idx','camp_message_history_activity_idx','camp_history_new','camp_history_publication','camp_history_sequence','camp_history_visibility','camp_history_message_delete','camp_history_publication_delete'))=9
        AND (SELECT count(*) FROM sqlite_master WHERE type='trigger' AND name IN (
            'context_directory_mode_insert','context_directory_mode_immutable','context_live_directory_no_snapshot'))=3",
        [], |row| row.get(0))
}

pub(super) fn migrate(database: &mut Database) -> Result<()> {
    let tx = database
        .connection
        .transaction_with_behavior(TransactionBehavior::Immediate)?;
    anyhow::ensure!(
        matches!(classify_database_contract(&tx)?,
        DatabaseContractClassification::SupportedMigrationSource(ref marker) if marker.projection_schema_version==150),
        "Live directory requires schema 150"
    );
    // Widening history_fence_version's old CHECK would rebuild all ContextManifest rows.
    // An independent defaulted flag preserves those rows without any body scan or copy.
    tx.execute_batch("ALTER TABLE context_manifest ADD COLUMN live_history_directory INTEGER NOT NULL DEFAULT 0;
        CREATE TRIGGER context_directory_mode_insert BEFORE INSERT ON context_manifest
            WHEN NEW.live_history_directory NOT IN (0,1)
            BEGIN SELECT RAISE(ABORT, 'invalid history directory mode'); END;
        CREATE TRIGGER context_directory_mode_immutable BEFORE UPDATE OF live_history_directory ON context_manifest
            WHEN NEW.live_history_directory <> OLD.live_history_directory
            BEGIN SELECT RAISE(ABORT, 'history directory mode is fixed at creation'); END;
        CREATE TRIGGER context_live_directory_no_snapshot BEFORE INSERT ON context_manifest_history_camp
            WHEN EXISTS(SELECT 1 FROM context_manifest WHERE id=NEW.context_manifest_id AND live_history_directory=1)
            BEGIN SELECT RAISE(ABORT, 'live history directory cannot persist a snapshot'); END;
        INSERT INTO schema_migration VALUES(201,datetime('now'));
        UPDATE rovai_data_contract SET projection_schema_version=151,updated_at=datetime('now') WHERE singleton=1;")?;
    tx.execute_batch(include_str!("../db_live_history_activity.sql"))?;
    anyhow::ensure!(
        matches!(
            classify_database_contract(&tx)?,
            DatabaseContractClassification::Current(_)
                | DatabaseContractClassification::SupportedMigrationSource(_)
        ),
        "Live directory admission failed"
    );
    tx.commit()?;
    Ok(())
}

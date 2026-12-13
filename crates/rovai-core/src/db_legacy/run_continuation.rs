use super::*;
use crate::db::run_continuation::{OBJECTS, REQUEST_GUARDS};

const MESSAGE_REFERENCE: &str =
    "message_id TEXT NOT NULL REFERENCES camp_message(id) ON DELETE CASCADE,";

const REQUEST_REFERENCE: &str = "message_id TEXT REFERENCES camp_message(id) ON DELETE CASCADE,
                    source_kind TEXT NOT NULL DEFAULT 'message' CHECK(
                        (source_kind = 'message' AND message_id IS NOT NULL)
                        OR (source_kind = 'continuation' AND message_id IS NULL)),";

pub(super) fn request_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    let shape: bool = connection.query_row("SELECT
        EXISTS(SELECT 1 FROM pragma_table_info('camp') WHERE name='last_delivery_sequence'
            AND type='INTEGER' AND [notnull]=1 AND dflt_value='0')
        AND EXISTS(SELECT 1 FROM pragma_table_info('camp_message_delivery') WHERE name='message_id' AND [notnull]=0)
        AND EXISTS(SELECT 1 FROM sqlite_master WHERE name='camp_message_delivery' AND instr(sql,?1)>0)",
        [REQUEST_REFERENCE], |row| row.get(0))?;
    if !shape {
        return Ok(false);
    }
    for (name, sql) in REQUEST_GUARDS {
        let actual: Option<String> = connection
            .query_row(
                "SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?1",
                [name],
                |row| row.get(0),
            )
            .optional()?;
        let normalize = |value: &str| value.split_whitespace().collect::<String>();
        if actual.as_deref().map(normalize) != Some(normalize(sql)) {
            return Ok(false);
        }
    }
    Ok(true)
}

// Main's receipt 188 introduced internal requests; Preview's same receipt owns
// the direct-reply index/catalog. Reject partial request shapes in either lineage.
pub(super) fn request_source_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    if request_schema_matches(connection)? {
        return Ok(true);
    }
    connection.query_row("SELECT
        NOT EXISTS(SELECT 1 FROM pragma_table_info('camp') WHERE name='last_delivery_sequence')
        AND NOT EXISTS(SELECT 1 FROM pragma_table_info('camp_message_delivery') WHERE name='source_kind')
        AND NOT EXISTS(SELECT 1 FROM sqlite_master WHERE name IN ('camp_delivery_source_immutable','camp_continuation_source_kind'))
        AND EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='camp_message_delivery' AND instr(sql,?1)>0)",
        [MESSAGE_REFERENCE], |row| row.get(0))
}

/// Changes only the queue's source model. Published messages and frozen evidence
/// are retained, including the old operation records from development builds.
pub(super) fn migrate_requests(database: &mut Database) -> Result<()> {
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
                if marker.contract_version=="v1.72" && marker.projection_schema_version==139),
            "Continuation requests require v1.72/schema 139"
        );
        let before = public_history_claim_preserved_evidence_digest(&tx)?;
        // Main/138 already has internal requests but lacks both deferred ACP
        // identities. Converge the catalog without replacing its receipt 188.
        if !cline_runtime_v184_schema_matches(&tx)? {
            rewrite_cline_runtime_closed_sets(&tx, false)?;
        }
        if !command_code_runtime_v185_schema_matches(&tx)? {
            rewrite_command_code_runtime_closed_sets(&tx, false)?;
        }
        if !request_schema_matches(&tx)? {
            let source: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='camp_message_delivery'",
                [],
                |r| r.get(0),
            )?;
            anyhow::ensure!(
                source.contains(MESSAGE_REFERENCE),
                "Missing message Delivery source constraint"
            );
            let target = replacement_table_schema_v171(source, "camp_message_delivery")
                .replace(MESSAGE_REFERENCE, REQUEST_REFERENCE);
            rebuild_table_v171(&tx, "camp_message_delivery", &target, &[], &[])?;
            tx.execute_batch("ALTER TABLE camp ADD COLUMN last_delivery_sequence INTEGER NOT NULL DEFAULT 0 CHECK(last_delivery_sequence>=0);
            UPDATE camp SET last_delivery_sequence=COALESCE((SELECT MAX(queue_sequence) FROM camp_message_delivery WHERE camp_id=camp.id),0);
            UPDATE camp_message_delivery SET message_id=NULL,source_kind='continuation'
                WHERE EXISTS(SELECT 1 FROM camp_run_continuation WHERE delivery_id=camp_message_delivery.id);")?;
            for (_, sql) in REQUEST_GUARDS {
                tx.execute_batch(sql)?;
            }
        }
        tx.execute_batch("INSERT INTO schema_migration VALUES(190,datetime('now'));
            UPDATE rovai_data_contract SET projection_schema_version=140,updated_at=datetime('now') WHERE singleton=1;")?;
        anyhow::ensure!(
            public_history_claim_preserved_evidence_digest(&tx)? == before,
            "Continuation request migration changed frozen evidence"
        );
        let tables = DSH_RUNTIME_TABLES
            .iter()
            .chain(DSH_SKILL_TABLES.iter())
            .copied()
            .chain([
                "camp_message_delivery",
                "camp_run_continuation",
                "agent_run_input",
            ])
            .collect::<Vec<_>>();
        validate_migration_foreign_keys(&tx, &tables)?;
        anyhow::ensure!(
            matches!(
                classify_database_contract(&tx)?,
                DatabaseContractClassification::SupportedMigrationSource(_)
            ),
            "Continuation request schema admission failed"
        );
        tx.commit()?;
        Ok(())
    })();
    let restored = database.connection.execute_batch("PRAGMA foreign_keys=ON;");
    result?;
    restored?;
    Ok(())
}

pub(super) fn schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    for (name, expected) in OBJECTS {
        let actual: Option<String> = connection
            .query_row("SELECT sql FROM sqlite_master WHERE name=?1", [name], |r| {
                r.get(0)
            })
            .optional()?;
        let normalize = |sql: &str| sql.split_whitespace().collect::<String>();
        if actual.as_deref().map(normalize) != Some(normalize(expected)) {
            return Ok(false);
        }
    }
    let input: String = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='agent_run_input'",
        [],
        |r| r.get(0),
    )?;
    Ok(!input.contains("delivery_id TEXT NOT NULL UNIQUE"))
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
            matches!(classify_database_contract(&tx)?,DatabaseContractClassification::SupportedMigrationSource(ref marker)
            if marker.contract_version=="v1.72" && marker.projection_schema_version==135),
            "Run continuation requires v1.72/schema 135"
        );
        let before = public_history_claim_preserved_evidence_digest(&tx)?;
        // Main/135 owns structured Mission descriptions instead of the Preview
        // catalog. Converge both catalog entries without touching those rows.
        if !cline_runtime_v184_schema_matches(&tx)? {
            rewrite_cline_runtime_closed_sets(&tx, false)?;
        }
        if !command_code_runtime_v185_schema_matches(&tx)? {
            rewrite_command_code_runtime_closed_sets(&tx, false)?;
        }
        // The main/134 branch already owns this exact schema. Preserve it;
        // Preview/135 adds it here. Both advance with one transactional receipt.
        if !schema_matches(&tx)? {
            let source: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='agent_run_input'",
                [],
                |r| r.get(0),
            )?;
            anyhow::ensure!(
                source.contains("delivery_id TEXT NOT NULL UNIQUE"),
                "Missing original Delivery uniqueness constraint"
            );
            let target = replacement_table_schema_v171(source, "agent_run_input").replace(
                "delivery_id TEXT NOT NULL UNIQUE",
                "delivery_id TEXT NOT NULL",
            );
            rebuild_table_v171(&tx, "agent_run_input", &target, &[], &[])?;
            for (_, sql) in OBJECTS {
                tx.execute_batch(sql)?;
            }
        }
        tx.execute_batch("INSERT INTO schema_migration VALUES(186,datetime('now'));
            UPDATE rovai_data_contract SET projection_schema_version=136,updated_at=datetime('now') WHERE singleton=1;")?;
        anyhow::ensure!(
            before == public_history_claim_preserved_evidence_digest(&tx)?,
            "Continuation migration changed existing model evidence"
        );
        let tables = DSH_RUNTIME_TABLES
            .iter()
            .chain(DSH_SKILL_TABLES.iter())
            .copied()
            .chain(["agent_run_input", "camp_run_continuation"])
            .collect::<Vec<_>>();
        validate_migration_foreign_keys(&tx, &tables)?;
        anyhow::ensure!(
            matches!(
                classify_database_contract(&tx)?,
                DatabaseContractClassification::SupportedMigrationSource(ref marker) if marker.projection_schema_version==136
            ),
            "Continuation schema admission failed"
        );
        tx.commit()?;
        Ok(())
    })();
    let restored = database.connection.execute_batch("PRAGMA foreign_keys=ON;");
    result?;
    restored?;
    Ok(())
}

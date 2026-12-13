//! Extend the existing frozen Run format constraints; historical rows stay byte-for-byte intact.
use super::*;

fn schema(connection: &Connection, kind: &str, name: &str) -> Result<String> {
    Ok(connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type=?1 AND name=?2",
        params![kind, name],
        |row| row.get(0),
    )?)
}

const FACT32: &str = "(context_manifest_version = 32 AND formatter_version = 32 AND run_facts_schema_version = 9 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))";

pub(super) fn schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    connection.query_row("SELECT
        EXISTS(SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='context_manifest_v33_only_insert'
          AND instr(sql, 'input.context_manifest_version IS NOT 33') > 0)
        AND EXISTS(SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='agent_run_input_v33_only_insert'
          AND instr(sql, 'NEW.context_manifest_version IS NOT 33') > 0)
        AND EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='context_manifest'
          AND instr(sql, 'context_manifest_version = 33 AND formatter_version = 33 AND run_facts_schema_version = 9') > 0)",
        [], |row| row.get(0))
}

// Receipt 187 is shared by main's Mention v33 and Preview's descriptions.
// Both complete formats are valid sources; a partially installed v33 is not.
pub(super) fn source_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    if schema_matches(connection)? {
        return Ok(true);
    }
    connection.query_row("SELECT
        NOT EXISTS(SELECT 1 FROM sqlite_master WHERE name IN ('context_manifest_v33_only_insert','agent_run_input_v33_only_insert'))
        AND EXISTS(SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='context_manifest_v32_only_insert'
          AND instr(sql, 'input.context_manifest_version IS NOT 32') > 0)
        AND EXISTS(SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='agent_run_input_v32_only_insert'
          AND instr(sql, 'NEW.context_manifest_version IS NOT 32') > 0)
        AND EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='context_manifest'
          AND instr(sql, 'context_manifest_version = 32 AND formatter_version = 32 AND run_facts_schema_version = 9') > 0
          AND instr(sql, 'context_manifest_version = 33') = 0)",
        [], |row| row.get(0))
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
            if marker.contract_version == "v1.72" && marker.projection_schema_version == 138),
            "Message Mention migration requires v1.72/schema 138"
        );
        let before = public_history_claim_preserved_evidence_digest(&tx)?;
        // Main/137 already installed v33 with receipt 187. Preserve its DDL and
        // frozen rows; Preview/138 needs the format expansion exactly once.
        if !schema_matches(&tx)? {
            let original = schema(&tx, "table", "context_manifest")?;
            anyhow::ensure!(original.contains(FACT32), "Missing frozen v32 constraints");
            let fact33 = FACT32.replace("= 32", "= 33");
            let manifest = replacement_table_schema_v171(original, "context_manifest")
                .replace("29, 30, 31, 32)", "29, 30, 31, 32, 33)")
                .replace(FACT32, &format!("{fact33}\n OR\n {FACT32}"));
            let input = replacement_table_schema_v171(
                schema(&tx, "table", "agent_run_input")?,
                "agent_run_input",
            )
            .replace("29, 30, 31, 32)", "29, 30, 31, 32, 33)");
            let old_guard = schema(&tx, "trigger", "context_manifest_v32_only_insert")?;
            let first = old_guard
                .find("(NEW.context_manifest_version = 32")
                .context("Missing v32 admission")?;
            let end = first
                + old_guard[first..]
                    .find("\n OR\n")
                    .context("Missing v32 admission boundary")?;
            let branch = old_guard[first..end]
                .replace("= 32", "= 33")
                .replace("IS NOT 32", "IS NOT 33");
            let guard = old_guard
                .replace(
                    "context_manifest_v32_only_insert",
                    "context_manifest_v33_only_insert",
                )
                .replacen("WHEN NOT (", &format!("WHEN NOT ({branch}\n OR\n"), 1);
            let profile = schema(&tx, "trigger", "context_manifest_quote_profile_insert")?
                .replacen("WHEN NOT (", "WHEN NOT ((NEW.context_manifest_version = 33 AND NEW.context_delivery_profile_version = 10) OR ", 1);
            let attachment = schema(
                &tx,
                "trigger",
                "runtime_input_delivery_attachment_auth_insert",
            )?
            .replace("29, 30, 31, 32)", "29, 30, 31, 32, 33)");
            rebuild_table_v171(
                &tx,
                "context_manifest",
                &manifest,
                &[],
                &[
                    "context_manifest_v32_only_insert",
                    "context_manifest_quote_profile_insert",
                ],
            )?;
            rebuild_table_v171(
                &tx,
                "agent_run_input",
                &input,
                &[],
                &["agent_run_input_v32_only_insert"],
            )?;
            tx.execute_batch(&guard)?;
            tx.execute_batch(&profile)?;
            tx.execute_batch("DROP TRIGGER runtime_input_delivery_attachment_auth_insert;")?;
            tx.execute_batch(&attachment)?;
            tx.execute_batch("CREATE TRIGGER agent_run_input_v33_only_insert BEFORE INSERT ON agent_run_input
                WHEN NEW.context_manifest_version IS NOT 33
                BEGIN SELECT RAISE(ABORT, 'new public Thread AgentRunInput must use ContextManifest v33'); END;")?;
        }
        tx.execute_batch("INSERT INTO schema_migration VALUES(189,datetime('now'));
            UPDATE rovai_data_contract SET projection_schema_version=139,updated_at=datetime('now') WHERE singleton=1;")?;
        anyhow::ensure!(
            public_history_claim_preserved_evidence_digest(&tx)? == before,
            "Message Mention migration changed frozen evidence"
        );
        validate_migration_foreign_keys(&tx, &["context_manifest", "agent_run_input"])?;
        anyhow::ensure!(
            matches!(
                classify_database_contract(&tx)?,
                DatabaseContractClassification::SupportedMigrationSource(ref marker)
                    if marker.projection_schema_version == 139
            ),
            "Message Mention schema admission failed"
        );
        tx.commit()?;
        Ok(())
    })();
    database
        .connection
        .execute_batch("PRAGMA foreign_keys=ON;")?;
    result
}

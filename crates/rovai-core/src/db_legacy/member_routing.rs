//! Admit routing-only context formats without changing any frozen payload or Native Binding.
use super::*;

fn schema(connection: &Connection, kind: &str, name: &str) -> Result<String> {
    Ok(connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type=?1 AND name=?2",
        params![kind, name],
        |row| row.get(0),
    )?)
}

const FACT33: &str = "(context_manifest_version = 33 AND formatter_version = 33 AND run_facts_schema_version = 9 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))";
const PROFILE_BRANCHES: &str = "(NEW.context_manifest_version = 34 AND NEW.context_delivery_profile_version = 11) OR (NEW.context_manifest_version = 35 AND NEW.context_delivery_profile_version = 12) OR ";

pub(super) fn schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    connection.query_row("SELECT
        EXISTS(SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='agent_run_input_v34_only_insert'
          AND instr(sql, 'NEW.context_manifest_version IS NOT 34') > 0)
        AND EXISTS(SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='context_manifest_v34_only_insert'
          AND instr(sql, 'input.context_manifest_version IS NOT 34') > 0
          AND instr(sql, 'NEW.context_manifest_version = 35') > 0)
        AND EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='context_manifest'
          AND instr(sql, '29, 30, 31, 32, 33, 34, 35)') > 0
          AND instr(sql, 'profile_version IN (4, 5, 6, 7, 8, 9, 10, 11, 12)') > 0)
        AND EXISTS(SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='context_manifest_quote_profile_insert'
          AND instr(sql, 'NEW.context_delivery_profile_version = 11') > 0
          AND instr(sql, 'NEW.context_delivery_profile_version = 12') > 0)", [], |row| row.get(0))
}

fn new_facts() -> String {
    format!(
        "{}\n OR\n {}\n OR\n ",
        FACT33.replace("= 33", "= 34"),
        FACT33
            .replace("= 33", "= 35")
            .replace("schema_version = 9", "schema_version = 6")
    )
}

fn new_admissions(old: &str) -> Result<String> {
    let start = old
        .find("(NEW.context_manifest_version = 33")
        .context("missing v33 admission")?;
    let end = start
        + old[start..]
            .find("\n OR\n")
            .context("missing v33 admission boundary")?;
    let batch = old[start..end]
        .replace("= 33", "= 34")
        .replace("IS NOT 33", "IS NOT 34")
        .replace("profile_version = 10", "profile_version = 11");
    Ok(format!(
        "{batch}\n OR\n (NEW.context_manifest_version = 35 AND NEW.formatter_version = 35 AND NEW.run_facts_schema_version = 6 AND NEW.context_delivery_profile_version = 12 AND EXISTS(SELECT 1 FROM agent_run AS run WHERE run.id=NEW.agent_run_id AND run.invocation_kind <> 'batch'))\n OR\n"
    ))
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
                if marker.projection_schema_version == 146),
            "Member routing requires schema 146"
        );
        let original = schema(&tx, "table", "context_manifest")?;
        anyhow::ensure!(original.contains(FACT33), "missing frozen v33 constraints");
        let manifest = replacement_table_schema_v171(original, "context_manifest")
            .replace("29, 30, 31, 32, 33)", "29, 30, 31, 32, 33, 34, 35)")
            .replace(
                "profile_version IN (4, 5, 6, 7, 8, 9, 10)",
                "profile_version IN (4, 5, 6, 7, 8, 9, 10, 11, 12)",
            )
            .replace(FACT33, &format!("{}{FACT33}", new_facts()));
        let input = replacement_table_schema_v171(
            schema(&tx, "table", "agent_run_input")?,
            "agent_run_input",
        )
        .replace("29, 30, 31, 32, 33)", "29, 30, 31, 32, 33, 34)");
        let old_guard = schema(&tx, "trigger", "context_manifest_v33_only_insert")?;
        let guard = old_guard
            .replace(
                "context_manifest_v33_only_insert",
                "context_manifest_v34_only_insert",
            )
            .replacen(
                "WHEN NOT (",
                &format!("WHEN NOT ({}", new_admissions(&old_guard)?),
                1,
            );
        let profile = schema(&tx, "trigger", "context_manifest_quote_profile_insert")?.replacen(
            "WHEN NOT (",
            &format!("WHEN NOT ({PROFILE_BRANCHES}"),
            1,
        );
        let attachment = schema(
            &tx,
            "trigger",
            "runtime_input_delivery_attachment_auth_insert",
        )?
        .replace("29, 30, 31, 32, 33)", "29, 30, 31, 32, 33, 34, 35)");
        rebuild_table_v171(
            &tx,
            "context_manifest",
            &manifest,
            &[],
            &[
                "context_manifest_v33_only_insert",
                "context_manifest_quote_profile_insert",
            ],
        )?;
        rebuild_table_v171(
            &tx,
            "agent_run_input",
            &input,
            &[],
            &["agent_run_input_v33_only_insert"],
        )?;
        tx.execute_batch(&guard)?;
        tx.execute_batch(&profile)?;
        tx.execute_batch("DROP TRIGGER runtime_input_delivery_attachment_auth_insert;")?;
        tx.execute_batch(&attachment)?;
        tx.execute_batch("CREATE TRIGGER agent_run_input_v34_only_insert BEFORE INSERT ON agent_run_input
            WHEN NEW.context_manifest_version IS NOT 34 BEGIN SELECT RAISE(ABORT, 'new public Thread AgentRunInput must use ContextManifest v34'); END;
            INSERT INTO schema_migration VALUES(197,datetime('now'));
            UPDATE rovai_data_contract SET projection_schema_version=147,updated_at=datetime('now') WHERE singleton=1;")?;
        validate_migration_foreign_keys(&tx, &["context_manifest", "agent_run_input"])?;
        anyhow::ensure!(
            matches!(
                classify_database_contract(&tx)?,
                DatabaseContractClassification::Current(_)
                    | DatabaseContractClassification::SupportedMigrationSource(_)
            ),
            "Member routing admission failed"
        );
        tx.commit()?;
        Ok(())
    })();
    database
        .connection
        .execute_batch("PRAGMA foreign_keys=ON;")?;
    result
}

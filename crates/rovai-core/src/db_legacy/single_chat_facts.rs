//! Admit compact Single Chat facts without rewriting already frozen input.
use super::*;

const FACT41: &str = "(context_manifest_version = 41 AND formatter_version = 41 AND run_facts_schema_version = 12 AND";
const FACT42: &str = "(context_manifest_version = 42 AND formatter_version = 42 AND run_facts_schema_version = 13 AND";
const ADMISSION: &str = "(NEW.source_delivery_id IS NULL AND NEW.context_manifest_version = 42 AND NEW.formatter_version = 42 AND NEW.run_facts_schema_version = 13 AND NEW.context_delivery_profile_version = 16 AND EXISTS(SELECT 1 FROM agent_run r WHERE r.id=NEW.agent_run_id AND r.invocation_kind<>'batch')) OR ";
const PROFILE: &str =
    "(NEW.context_manifest_version=42 AND NEW.context_delivery_profile_version=16) OR ";

fn schema(c: &Connection, kind: &str, name: &str) -> rusqlite::Result<String> {
    c.query_row(
        "SELECT sql FROM sqlite_master WHERE type=?1 AND name=?2",
        params![kind, name],
        |r| r.get(0),
    )
}

pub(super) fn schema_matches(c: &Connection) -> rusqlite::Result<bool> {
    Ok(task_capability::schema_matches(c)?
        && schema(c, "table", "context_manifest").is_ok_and(|sql| sql.contains(FACT42))
        && schema(c, "trigger", "context_manifest_v40_only_insert")
            .is_ok_and(|sql| sql.contains(ADMISSION))
        && schema(c, "trigger", "context_manifest_quote_profile_insert")
            .is_ok_and(|sql| sql.contains(PROFILE)))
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
            matches!(classify_database_contract(&tx)?, DatabaseContractClassification::SupportedMigrationSource(ref m) if m.projection_schema_version == 157),
            "Single Chat facts require schema 157"
        );
        let old = schema(&tx, "table", "context_manifest")?;
        let start = old.find(FACT41).context("Missing non-batch facts clause")?;
        let end = start
            + old[start..]
                .find("\n OR\n")
                .context("Missing facts clause boundary")?;
        let retained = &old[start..end];
        let manifest = replacement_table_schema_v171(old.clone(), "context_manifest")
            .replace("38, 39, 40, 41)", "38, 39, 40, 41, 42)")
            .replace("9, 10, 11, 12)", "9, 10, 11, 12, 13)")
            .replace(
                retained,
                &format!("{}\n OR\n {retained}", retained.replace(FACT41, FACT42)),
            );
        let guard = schema(&tx, "trigger", "context_manifest_v40_only_insert")?.replacen(
            "WHEN NOT (",
            &format!("WHEN NOT ({ADMISSION}"),
            1,
        );
        let profile = schema(&tx, "trigger", "context_manifest_quote_profile_insert")?.replacen(
            "WHEN NOT (",
            &format!("WHEN NOT ({PROFILE}"),
            1,
        );
        let attachment = schema(
            &tx,
            "trigger",
            "runtime_input_delivery_attachment_auth_insert",
        )?
        .replace("38, 39, 40, 41)", "38, 39, 40, 41, 42)");
        rebuild_table_v171(
            &tx,
            "context_manifest",
            &manifest,
            &[],
            &[
                "context_manifest_v40_only_insert",
                "context_manifest_quote_profile_insert",
            ],
        )?;
        tx.execute_batch(&guard)?;
        tx.execute_batch(&profile)?;
        tx.execute_batch("DROP TRIGGER runtime_input_delivery_attachment_auth_insert;")?;
        tx.execute_batch(&attachment)?;
        tx.execute_batch("INSERT INTO schema_migration VALUES(208,datetime('now'));
            UPDATE rovai_data_contract SET projection_schema_version=158,updated_at=datetime('now') WHERE singleton=1;")?;
        validate_migration_foreign_keys(&tx, &["context_manifest", "runtime_input_delivery"])?;
        anyhow::ensure!(
            matches!(
                classify_database_contract(&tx)?,
                DatabaseContractClassification::SupportedMigrationSource(ref marker)
                    if marker.projection_schema_version == 158
            ),
            "Single Chat facts admission failed"
        );
        tx.commit()?;
        Ok(())
    })();
    let restored = database.connection.execute_batch("PRAGMA foreign_keys=ON;");
    result?;
    restored?;
    Ok(())
}

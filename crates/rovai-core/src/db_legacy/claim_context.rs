//! Claim snapshots are Run-owned; historical inputs and Native Sessions remain untouched.
use super::*;

fn schema(connection: &Connection, kind: &str, name: &str) -> Result<String> {
    Ok(connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type=?1 AND name=?2",
        params![kind, name],
        |row| row.get(0),
    )?)
}

const FACT34: &str = "(context_manifest_version = 34 AND formatter_version = 34 AND run_facts_schema_version = 9 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))";
const PROFILE: &str =
    "(NEW.context_manifest_version = 36 AND NEW.context_delivery_profile_version = 13) OR ";

fn admission(old: &str) -> Result<String> {
    let start = old
        .find("(NEW.context_manifest_version = 34")
        .context("missing v34 admission")?;
    let end = start
        + old[start..]
            .find("\n OR\n")
            .context("missing v34 admission boundary")?;
    let branch = require_fragments(
        old[start..end].to_owned(),
        &[
            "NEW.formatter_version = 34",
            "NEW.context_delivery_profile_version = 11",
            "input.context_manifest_version = 34",
            "input.context_manifest_version IS NOT 34",
        ],
    )?;
    Ok(format!(
        "{}\n OR\n",
        branch
            .replace("= 34", "= 36")
            .replace("IS NOT 34", "IS NOT 36")
            .replace("profile_version = 11", "profile_version = 13")
    ))
}

fn require_fragments(sql: String, fragments: &[&str]) -> Result<String> {
    for fragment in fragments {
        anyhow::ensure!(
            sql.contains(fragment),
            "Claim context migration source shape mismatch: {fragment}"
        );
    }
    Ok(sql)
}

pub(super) fn schema_matches(connection: &Connection) -> bool {
    connection
        .prepare("SELECT agent_run_id,context_json FROM agent_run_claim_context LIMIT 0")
        .is_ok()
        && connection.query_row(
            "SELECT count(*)=2 FROM sqlite_master WHERE type='trigger' AND name IN ('agent_run_claim_context_immutable','agent_run_input_v36_only_insert')",
            [], |row| row.get::<_,bool>(0),
        ).unwrap_or(false)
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
            DatabaseContractClassification::SupportedMigrationSource(ref marker) if marker.projection_schema_version == 147),
            "Claim context requires schema 147"
        );
        let manifest = replacement_table_schema_v171(
            require_fragments(
                schema(&tx, "table", "context_manifest")?,
                &[
                    "29, 30, 31, 32, 33, 34, 35)",
                    "profile_version IN (4, 5, 6, 7, 8, 9, 10, 11, 12)",
                    FACT34,
                ],
            )?,
            "context_manifest",
        )
        .replace(
            "29, 30, 31, 32, 33, 34, 35)",
            "29, 30, 31, 32, 33, 34, 35, 36)",
        )
        .replace(
            "profile_version IN (4, 5, 6, 7, 8, 9, 10, 11, 12)",
            "profile_version IN (4, 5, 6, 7, 8, 9, 10, 11, 12, 13)",
        )
        .replace(
            FACT34,
            &format!("{}\n OR\n {FACT34}", FACT34.replace("= 34", "= 36")),
        );
        let input = replacement_table_schema_v171(
            require_fragments(
                schema(&tx, "table", "agent_run_input")?,
                &["29, 30, 31, 32, 33, 34)"],
            )?,
            "agent_run_input",
        )
        .replace("29, 30, 31, 32, 33, 34)", "29, 30, 31, 32, 33, 34, 36)");
        let original_guard = require_fragments(
            schema(&tx, "trigger", "context_manifest_v34_only_insert")?,
            &["WHEN NOT ("],
        )?;
        let guard = original_guard
            .replace(
                "context_manifest_v34_only_insert",
                "context_manifest_v36_only_insert",
            )
            .replacen(
                "WHEN NOT (",
                &format!("WHEN NOT ({}", admission(&original_guard)?),
                1,
            );
        let profile = require_fragments(
            schema(&tx, "trigger", "context_manifest_quote_profile_insert")?,
            &["WHEN NOT ("],
        )?
        .replacen("WHEN NOT (", &format!("WHEN NOT ({PROFILE}"), 1);
        let attachment = require_fragments(
            schema(
                &tx,
                "trigger",
                "runtime_input_delivery_attachment_auth_insert",
            )?,
            &["29, 30, 31, 32, 33, 34, 35)"],
        )?
        .replace(
            "29, 30, 31, 32, 33, 34, 35)",
            "29, 30, 31, 32, 33, 34, 35, 36)",
        );
        rebuild_table_v171(
            &tx,
            "context_manifest",
            &manifest,
            &[],
            &[
                "context_manifest_v34_only_insert",
                "context_manifest_quote_profile_insert",
            ],
        )?;
        rebuild_table_v171(
            &tx,
            "agent_run_input",
            &input,
            &[],
            &["agent_run_input_v34_only_insert"],
        )?;
        tx.execute_batch(&guard)?;
        tx.execute_batch(&profile)?;
        tx.execute_batch("DROP TRIGGER runtime_input_delivery_attachment_auth_insert;")?;
        tx.execute_batch(&attachment)?;
        tx.execute_batch("CREATE TRIGGER agent_run_input_v36_only_insert BEFORE INSERT ON agent_run_input
            WHEN NEW.context_manifest_version IS NOT 36 BEGIN SELECT RAISE(ABORT, 'new public Thread AgentRunInput must use ContextManifest v36'); END;
            CREATE TABLE agent_run_claim_context (
                agent_run_id TEXT PRIMARY KEY REFERENCES agent_run(id) ON DELETE CASCADE,
                context_json TEXT NOT NULL CHECK(json_valid(context_json))
            );
            CREATE TRIGGER agent_run_claim_context_immutable BEFORE UPDATE ON agent_run_claim_context
                BEGIN SELECT RAISE(ABORT, 'claimed context is immutable'); END;
            INSERT INTO schema_migration VALUES(198,datetime('now'));
            UPDATE rovai_data_contract SET projection_schema_version=148,updated_at=datetime('now') WHERE singleton=1;")?;
        validate_migration_foreign_keys(
            &tx,
            &[
                "context_manifest",
                "agent_run_input",
                "agent_run_claim_context",
            ],
        )?;
        anyhow::ensure!(
            matches!(
                classify_database_contract(&tx)?,
                DatabaseContractClassification::Current(_)
                    | DatabaseContractClassification::SupportedMigrationSource(_)
            ),
            "Claim context admission failed"
        );
        tx.commit()?;
        Ok(())
    })();
    database
        .connection
        .execute_batch("PRAGMA foreign_keys=ON;")?;
    result
}

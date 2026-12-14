//! Admit the renamed context formats without rewriting any Run, binding or evidence bytes.
use super::*;

fn schema(tx: &Transaction<'_>, kind: &str, name: &str) -> Result<String> {
    Ok(tx.query_row(
        "SELECT sql FROM sqlite_master WHERE type=?1 AND name=?2",
        params![kind, name],
        |row| row.get(0),
    )?)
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
            if marker.contract_version == "v1.72" && marker.projection_schema_version == 129),
            "Thread naming migration requires v1.72/schema 129"
        );
        let evidence_digest = public_history_claim_preserved_evidence_digest(&tx)?;
        let already_named: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='context_manifest_v32_only_insert')",
            [], |row| row.get(0))?;
        // A main schema-128 source already has the v32 constraints. The ratio
        // migration installed its missing metrics projection; never rebuild or
        // downgrade its frozen context bytes during convergence.
        if !already_named {
            let manifest = schema(&tx, "table", "context_manifest")?;
            let fact31 = "(context_manifest_version = 31 AND formatter_version = 31 AND run_facts_schema_version = 8 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))";
            anyhow::ensure!(
                manifest.contains(fact31),
                "Thread migration cannot identify prior context constraints"
            );
            let fact32 = fact31
                .replace("= 31", "= 32")
                .replace("schema_version = 8", "schema_version = 9");
            let manifest = replacement_table_schema_v171(manifest, "context_manifest")
                .replace("29, 30, 31)", "29, 30, 31, 32)")
                .replace(
                    "run_facts_schema_version IN (1, 2, 3, 4, 5, 6, 7, 8)",
                    "run_facts_schema_version IN (1, 2, 3, 4, 5, 6, 7, 8, 9)",
                )
                .replace(fact31, &format!("{fact32}\n OR\n {fact31}"));
            let input = replacement_table_schema_v171(
                schema(&tx, "table", "agent_run_input")?,
                "agent_run_input",
            )
            .replace(
                "context_manifest_version IN (26, 27, 28, 29, 30, 31)",
                "context_manifest_version IN (26, 27, 28, 29, 30, 31, 32)",
            );
            let old_guard = schema(&tx, "trigger", "context_manifest_v31_only_insert")?;
            let first = old_guard
                .find("(NEW.context_manifest_version = 31")
                .context("missing v31 admission branch")?;
            let next = old_guard[first..]
                .find("\n                OR\n")
                .context("missing v31 admission separator")?
                + first;
            let current_branch = old_guard[first..next]
                .replace("= 31", "= 32")
                .replace("IS NOT 31", "IS NOT 32")
                .replace("schema_version = 8", "schema_version = 9");
            let ordinary = "(NEW.context_manifest_version = 28 AND NEW.formatter_version = 28 AND NEW.run_facts_schema_version = 6 AND NEW.context_delivery_profile_version = 7 AND EXISTS(SELECT 1 FROM agent_run AS run WHERE run.id=NEW.agent_run_id AND run.invocation_kind <> 'batch'))";
            let guard = old_guard
                .replacen(
                    "context_manifest_v31_only_insert",
                    "context_manifest_v32_only_insert",
                    1,
                )
                .replacen(
                    "WHEN NOT (",
                    &format!("WHEN NOT ({current_branch}\n OR\n {ordinary}\n OR\n"),
                    1,
                );
            let profile = schema(&tx, "trigger", "context_manifest_quote_profile_insert")?
                .replacen("WHEN NOT (", "WHEN NOT ((NEW.context_manifest_version = 32 AND NEW.context_delivery_profile_version = 10) OR (NEW.context_manifest_version = 28 AND NEW.context_delivery_profile_version = 7) OR ", 1);
            let attachment = schema(
                &tx,
                "trigger",
                "runtime_input_delivery_attachment_auth_insert",
            )?
            .replace(
                "context_manifest_version IN (26, 27, 29, 30, 31)",
                "context_manifest_version IN (26, 27, 28, 29, 30, 31, 32)",
            );
            rebuild_table_v171(
                &tx,
                "context_manifest",
                &manifest,
                &[],
                &[
                    "context_manifest_v31_only_insert",
                    "context_manifest_quote_profile_insert",
                ],
            )?;
            rebuild_table_v171(
                &tx,
                "agent_run_input",
                &input,
                &[],
                &["agent_run_input_v31_only_insert"],
            )?;
            tx.execute_batch(&guard)?;
            tx.execute_batch(&profile)?;
            tx.execute_batch("DROP TRIGGER runtime_input_delivery_attachment_auth_insert;")?;
            tx.execute_batch(&attachment)?;
            tx.execute_batch("CREATE TRIGGER agent_run_input_v32_only_insert BEFORE INSERT ON agent_run_input WHEN NEW.context_manifest_version IS NOT 32 BEGIN SELECT RAISE(ABORT, 'new public Thread AgentRunInput must use ContextManifest v32'); END;")?;
        }
        tx.execute_batch("INSERT INTO schema_migration VALUES (180, datetime('now'));
            UPDATE rovai_data_contract SET projection_schema_version=130, updated_at=datetime('now') WHERE singleton=1;")?;
        anyhow::ensure!(
            public_history_claim_preserved_evidence_digest(&tx)? == evidence_digest,
            "Thread migration changed frozen context evidence"
        );
        validate_migration_foreign_keys(&tx, &["context_manifest", "agent_run_input"])?;
        anyhow::ensure!(
            public_history_claim_v174_schema_matches(&tx)?,
            "Thread context schema verification failed"
        );
        let state = load_receipts(&tx)?;
        anyhow::ensure!(
            state.admits("v1.72", 130, PRE_SUBAGENT_CLASSIFIER_VERSION),
            "Thread migration chain verification failed"
        );
        anyhow::ensure!(
            matches!(
                classify_database_contract(&tx)?,
                DatabaseContractClassification::SupportedMigrationSource(ref marker) if marker.projection_schema_version == 130
            ),
            "Thread migration failed current schema admission"
        );
        tx.commit()?;
        Ok(())
    })();
    let restored = database.connection.execute_batch("PRAGMA foreign_keys=ON;");
    result?;
    restored?;
    Ok(())
}

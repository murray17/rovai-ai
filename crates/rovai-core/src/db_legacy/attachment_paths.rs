//! v156 admits mutable Agent path references without legacy attachment evidence.
use super::*;

pub(super) fn schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    for (name, fragments) in [
        (
            "context_manifest",
            &[
                "context_manifest_version IN (19, 20, 21, 22, 23, 24)",
                "run_facts_schema_version IN (1, 2, 3)",
                "context_manifest_version = 24 AND formatter_version = 24",
            ][..],
        ),
        (
            "context_manifest_v24_only_insert",
            &[
                "NEW.context_manifest_version <> 24",
                "NEW.rendered_payload_digest",
            ][..],
        ),
        (
            "context_manifest_quote_profile_insert",
            &[
                "NEW.context_manifest_version>=23",
                "NEW.context_delivery_profile_version<>5",
            ][..],
        ),
        (
            "runtime_input_delivery_attachment_auth_insert",
            &[
                "NEW.runtime_request_digest IS NULL",
                "context_manifest_version=24 AND camp_attachment_view_receipt_version IS NULL",
            ][..],
        ),
    ] {
        let sql: Option<String> = connection
            .query_row(
                "SELECT sql FROM sqlite_schema WHERE name=?1",
                [name],
                |row| row.get(0),
            )
            .optional()?;
        if !sql.is_some_and(|sql| fragments.iter().all(|fragment| sql.contains(fragment))) {
            return Ok(false);
        }
    }
    Ok(true)
}

pub(super) const GUARDS: &str = r#"
        DROP TRIGGER IF EXISTS runtime_input_delivery_attachment_auth_insert;
        CREATE TRIGGER context_manifest_v24_only_insert BEFORE INSERT ON context_manifest
        WHEN NEW.context_manifest_version <> 24 AND NOT (
            NEW.context_manifest_version IN (22,23) AND NEW.formatter_version=NEW.context_manifest_version
            AND EXISTS(SELECT 1 FROM agent_run r JOIN message_delivery d ON d.id=r.trigger_message_delivery_id
                WHERE r.id=NEW.agent_run_id
                AND json_extract(d.frozen_snapshot_json,'$.frozenContext.manifestSelection.contextManifestVersion')=NEW.context_manifest_version
                AND json_extract(d.frozen_snapshot_json,'$.frozenContext.renderedPayloadDigest')=NEW.rendered_payload_digest))
        BEGIN SELECT RAISE(ABORT, 'new ContextManifest must use v24 or exact frozen legacy evidence'); END;
        CREATE TRIGGER context_manifest_quote_profile_insert BEFORE INSERT ON context_manifest
        WHEN (NEW.context_manifest_version>=23 AND NEW.context_delivery_profile_version<>5)
          OR (NEW.context_manifest_version<23 AND NEW.context_delivery_profile_version<>4)
        BEGIN SELECT RAISE(ABORT, 'ContextManifest quote profile pairing is invalid'); END;
        CREATE TRIGGER runtime_input_delivery_attachment_auth_insert BEFORE INSERT ON runtime_input_delivery
        WHEN NEW.runtime_request_digest IS NULL OR NOT (
            (NEW.runtime_attachment_auth_receipt_version IS 1 AND NEW.runtime_attachment_auth_receipt_json IS NOT NULL AND NEW.runtime_attachment_auth_receipt_digest IS NOT NULL)
            OR (NEW.runtime_attachment_auth_receipt_version IS NULL AND NEW.runtime_attachment_auth_receipt_json IS NULL AND NEW.runtime_attachment_auth_receipt_digest IS NULL
                AND EXISTS(SELECT 1 FROM context_manifest WHERE id=NEW.context_manifest_id AND context_manifest_version=24 AND camp_attachment_view_receipt_version IS NULL)))
        BEGIN SELECT RAISE(ABORT, 'Runtime Input Delivery attachment evidence does not match its manifest'); END;
    "#;

pub(super) fn apply(tx: &Transaction<'_>) -> Result<()> {
    let schema: String = tx.query_row(
        "SELECT sql FROM sqlite_schema WHERE type='table' AND name='context_manifest'",
        [],
        |row| row.get(0),
    )?;
    let next = schema
        .replace("CREATE TABLE \"context_manifest\"", "CREATE TABLE context_manifest_v156")
        .replace("CREATE TABLE context_manifest (", "CREATE TABLE context_manifest_v156 (")
        .replace("formatter_version IN (20, 21, 22, 23)", "formatter_version IN (20, 21, 22, 23, 24)")
        .replace("context_manifest_version IN (19, 20, 21, 22, 23)", "context_manifest_version IN (19, 20, 21, 22, 23, 24)")
        .replace("run_facts_schema_version IN (1, 2)", "run_facts_schema_version IN (1, 2, 3)")
        .replace("(context_manifest_version = 19", "(context_manifest_version = 24 AND formatter_version = 24 AND run_facts_schema_version = 3 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))\n                        OR\n                        (context_manifest_version = 19");
    anyhow::ensure!(
        next.contains("CREATE TABLE context_manifest_v156")
            && next.contains("context_manifest_version = 24"),
        "Attachment path ContextManifest source schema is invalid"
    );
    let dependent = migration_schema_objects(tx, "context_manifest", true)?;
    tx.execute_batch(&next)?;
    drop_rebuild_triggers(tx, &dependent)?;
    tx.execute_batch("INSERT INTO context_manifest_v156 SELECT * FROM context_manifest; DROP TABLE context_manifest; ALTER TABLE context_manifest_v156 RENAME TO context_manifest;")?;
    restore_rebuild_schema_objects(
        tx,
        "context_manifest",
        dependent
            .into_iter()
            .filter(|(_, name, _)| {
                !matches!(
                    name.as_str(),
                    "context_manifest_v23_only_insert"
                        | "context_manifest_quote_profile_insert"
                        | "runtime_input_delivery_attachment_auth_insert"
                )
            })
            .collect(),
    )?;
    tx.execute_batch(GUARDS)?;
    validate_migration_foreign_keys(tx, &["context_manifest"])?;
    Ok(())
}

impl Database {
    pub(super) fn migrate_attachment_paths_v156(&mut self) -> Result<()> {
        self.connection.execute_batch("PRAGMA foreign_keys=OFF;")?;
        let result = (|| -> Result<()> {
            let tx = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            anyhow::ensure!(
                matches!(classify_database_contract(&tx)?, DatabaseContractClassification::SupportedMigrationSource(ref marker) if marker.contract_version == "v1.59" && marker.projection_schema_version == 105),
                "Attachment path migration requires v1.59/schema 105"
            );
            apply(&tx)?;
            tx.execute(
                "INSERT INTO schema_migration VALUES(156, datetime('now'))",
                [],
            )?;
            tx.execute("UPDATE rovai_data_contract SET projection_schema_version=106,updated_at=datetime('now') WHERE singleton=1", [])?;
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker)
                        if marker.contract_version == "v1.59"
                            && marker.projection_schema_version == 106
                ),
                "Attachment path schema admission failed"
            );
            tx.commit()?;
            Ok(())
        })();
        let foreign_keys = self.connection.execute_batch("PRAGMA foreign_keys=ON;");
        result?;
        foreign_keys?;
        Ok(())
    }
}

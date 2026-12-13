use super::*;

impl Database {
    pub(super) fn migrate_task_versionless_v171(&mut self) -> Result<()> {
        self.connection.execute_batch("PRAGMA foreign_keys=OFF;")?;
        let result = (|| -> Result<()> {
            let tx = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker)
                        if marker.contract_version == "v1.66"
                            && marker.projection_schema_version == 120
                ),
                "Task version removal requires the exact v1.66/schema 120 source"
            );
            let preserved_tables = [
                "task",
                "agent_run",
                "message_delivery",
                "native_session_bootstrap_evidence",
                "context_manifest",
                "agent_run_input",
            ];
            let preserved_counts = preserved_tables
                .iter()
                .map(|table| {
                    tx.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |row| {
                        row.get::<_, i64>(0)
                    })
                })
                .collect::<rusqlite::Result<Vec<_>>>()?;

            let delivery_schema: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='message_delivery'",
                [],
                |row| row.get(0),
            )?;
            anyhow::ensure!(
                delivery_schema.contains("task_version_at_admission INTEGER,")
                    && delivery_schema.contains("AND task_version_at_admission IS NULL"),
                "v171 cannot identify the Task admission version in Delivery schema"
            );
            let delivery_v171 = replacement_table_schema_v171(delivery_schema, "message_delivery")
                .replace("task_version_at_admission INTEGER,", "")
                .replace("AND task_version_at_admission IS NULL", "");
            rebuild_table_v171(
                &tx,
                "message_delivery",
                &delivery_v171,
                &["task_version_at_admission"],
                &[],
            )?;

            tx.execute_batch(
                "ALTER TABLE task DROP COLUMN version; \
                 ALTER TABLE agent_run DROP COLUMN task_version_at_admission;",
            )?;

            let bootstrap_schema: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='native_session_bootstrap_evidence'",
                [],
                |row| row.get(0),
            )?;
            anyhow::ensure!(
                bootstrap_schema.contains("contract_version = 'native_session_bootstrap_v3'")
                    && bootstrap_schema.contains("bootstrap_formatter_version = 3"),
                "v171 cannot identify the Bootstrap evidence contract"
            );
            let bootstrap_v171 = replacement_table_schema_v171(
                bootstrap_schema,
                "native_session_bootstrap_evidence",
            )
            .replace(
                "contract_version = 'native_session_bootstrap_v3'",
                "contract_version IN ('native_session_bootstrap_v3', 'native_session_bootstrap_v4')",
            )
            .replace(
                "bootstrap_formatter_version = 3",
                "bootstrap_formatter_version IN (3, 4)",
            );
            rebuild_table_v171(
                &tx,
                "native_session_bootstrap_evidence",
                &bootstrap_v171,
                &[],
                &[],
            )?;

            let manifest_schema: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='context_manifest'",
                [],
                |row| row.get(0),
            )?;
            let prior_batch_fact_branch = "(context_manifest_version = 27 AND formatter_version = 27 AND run_facts_schema_version = 5 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))";
            let next_batch_fact_branch = "(context_manifest_version = 28 AND formatter_version = 28 AND run_facts_schema_version = 6 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))";
            anyhow::ensure!(
                manifest_schema.contains(prior_batch_fact_branch),
                "v171 cannot identify the public Camp fact branch"
            );
            let manifest_v171 = replacement_table_schema_v171(manifest_schema, "context_manifest")
                .replace(
                    "formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27)",
                    "formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28)",
                )
                .replace(
                    "context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27)",
                    "context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28)",
                )
                .replace(
                    "run_facts_schema_version IN (1, 2, 3, 4, 5)",
                    "run_facts_schema_version IN (1, 2, 3, 4, 5, 6)",
                )
                .replacen(
                    prior_batch_fact_branch,
                    &format!("{next_batch_fact_branch}\n OR\n {prior_batch_fact_branch}"),
                    1,
                );
            rebuild_table_v171(
                &tx,
                "context_manifest",
                &manifest_v171,
                &[],
                &[
                    "context_manifest_v27_only_insert",
                    "context_manifest_quote_profile_insert",
                    "runtime_input_delivery_attachment_auth_insert",
                ],
            )?;

            let input_schema: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='agent_run_input'",
                [],
                |row| row.get(0),
            )?;
            anyhow::ensure!(
                input_schema.contains("context_manifest_version IN (26, 27)"),
                "v171 cannot identify the public Camp input version constraint"
            );
            let input_v171 = replacement_table_schema_v171(input_schema, "agent_run_input")
                .replace(
                    "context_manifest_version IN (26, 27)",
                    "context_manifest_version IN (26, 27, 28)",
                );
            rebuild_table_v171(
                &tx,
                "agent_run_input",
                &input_v171,
                &[],
                &["agent_run_input_v27_only_insert"],
            )?;

            tx.execute_batch(
                r#"
                CREATE TRIGGER agent_run_input_v28_only_insert
                BEFORE INSERT ON agent_run_input
                WHEN NEW.context_manifest_version IS NOT 28
                BEGIN SELECT RAISE(ABORT, 'new public Camp AgentRunInput must use ContextManifest v28'); END;

                CREATE TRIGGER native_session_bootstrap_evidence_v4_only_insert
                BEFORE INSERT ON native_session_bootstrap_evidence
                WHEN NEW.contract_version IS NOT 'native_session_bootstrap_v4'
                  OR NEW.bootstrap_formatter_version IS NOT 4
                BEGIN SELECT RAISE(ABORT, 'new Bootstrap evidence must use v4'); END;

                CREATE TRIGGER context_manifest_v28_only_insert
                BEFORE INSERT ON context_manifest
                WHEN NOT (
                    (NEW.context_manifest_version = 28
                     AND NEW.formatter_version = 28
                     AND NEW.run_facts_schema_version = 6
                     AND NEW.context_delivery_profile_version = 8
                     AND EXISTS(
                         SELECT 1 FROM agent_run AS batch_run
                         WHERE batch_run.id = NEW.agent_run_id
                           AND batch_run.invocation_kind = 'batch'
                           AND EXISTS(
                               SELECT 1 FROM agent_run_input AS batch_input
                               WHERE batch_input.agent_run_id = batch_run.id
                           )
                           AND NOT EXISTS(
                               SELECT 1 FROM agent_run_input AS batch_input
                               WHERE batch_input.agent_run_id = batch_run.id
                                 AND batch_input.context_manifest_version IS NOT 28
                           )
                     ))
                    OR
                    (NEW.context_manifest_version = 26
                     AND NEW.formatter_version = 26
                     AND NEW.run_facts_schema_version = 5
                     AND NEW.context_delivery_profile_version = 6
                     AND EXISTS(
                         SELECT 1 FROM agent_run
                         WHERE id = NEW.agent_run_id AND invocation_kind <> 'batch'
                     ))
                )
                BEGIN SELECT RAISE(ABORT, 'new ContextManifest must use the current projection'); END;

                CREATE TRIGGER context_manifest_quote_profile_insert
                BEFORE INSERT ON context_manifest
                WHEN NOT (
                    (NEW.context_manifest_version = 28
                     AND NEW.context_delivery_profile_version = 8)
                    OR (NEW.context_manifest_version = 26
                        AND NEW.context_delivery_profile_version = 6)
                )
                BEGIN SELECT RAISE(ABORT, 'ContextManifest profile pairing is invalid'); END;

                CREATE TRIGGER runtime_input_delivery_attachment_auth_insert
                BEFORE INSERT ON runtime_input_delivery
                WHEN NEW.runtime_request_digest IS NULL OR NOT (
                    (NEW.runtime_attachment_auth_receipt_version IS 1
                     AND NEW.runtime_attachment_auth_receipt_json IS NOT NULL
                     AND NEW.runtime_attachment_auth_receipt_digest IS NOT NULL)
                    OR
                    (NEW.runtime_attachment_auth_receipt_version IS NULL
                     AND NEW.runtime_attachment_auth_receipt_json IS NULL
                     AND NEW.runtime_attachment_auth_receipt_digest IS NULL
                     AND EXISTS(
                         SELECT 1 FROM context_manifest
                         WHERE id = NEW.context_manifest_id
                           AND context_manifest_version IN (26, 28)
                           AND camp_attachment_view_receipt_version IS NULL
                     ))
                )
                BEGIN SELECT RAISE(ABORT, 'Runtime Input Delivery attachment evidence does not match its manifest'); END;

                INSERT INTO schema_migration(version, applied_at)
                VALUES (171, datetime('now'));
                UPDATE rovai_data_contract
                SET contract_version = 'v1.67', projection_schema_version = 121,
                    reset_reason = NULL, updated_at = datetime('now')
                WHERE singleton = 1;
                "#,
            )?;
            anyhow::ensure!(
                task_versionless_v171_schema_matches(&tx)?,
                "Task version removal did not create the required schema"
            );
            for (table, before) in preserved_tables.into_iter().zip(preserved_counts) {
                let after: i64 =
                    tx.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |row| {
                        row.get(0)
                    })?;
                anyhow::ensure!(
                    before == after,
                    "Task version removal changed the number of {table} rows"
                );
            }
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker)
                        if marker.contract_version == "v1.67"
                            && marker.projection_schema_version == 121
                ),
                "Task version removal failed v1.67/schema 121 source admission"
            );
            validate_migration_foreign_keys(
                &tx,
                &[
                    "task",
                    "agent_run",
                    "message_delivery",
                    "native_session_bootstrap_evidence",
                    "context_manifest",
                    "agent_run_input",
                ],
            )?;
            tx.commit()?;
            Ok(())
        })();
        let foreign_keys_result = self.connection.execute_batch("PRAGMA foreign_keys=ON;");
        result?;
        foreign_keys_result?;
        Ok(())
    }

    pub(super) fn migrate_public_context_v172(&mut self) -> Result<()> {
        self.connection.execute_batch("PRAGMA foreign_keys=OFF;")?;
        let result = (|| -> Result<()> {
            let tx = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker)
                        if marker.contract_version == "v1.67"
                            && marker.projection_schema_version == 121
                ),
                "Public context migration requires the exact v1.67/schema 121 source"
            );
            let manifest_count: i64 =
                tx.query_row("SELECT COUNT(*) FROM context_manifest", [], |row| {
                    row.get(0)
                })?;
            let input_count: i64 =
                tx.query_row("SELECT COUNT(*) FROM agent_run_input", [], |row| row.get(0))?;
            let manifest_schema: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='context_manifest'",
                [],
                |row| row.get(0),
            )?;
            let current_batch_fact_branch = "(context_manifest_version = 28 AND formatter_version = 28 AND run_facts_schema_version = 6 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))";
            let next_batch_fact_branch = "(context_manifest_version = 29 AND formatter_version = 29 AND run_facts_schema_version = 7 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))";
            anyhow::ensure!(
                manifest_schema.contains(current_batch_fact_branch)
                    && manifest_schema
                        .contains("context_delivery_profile_version IN (4, 5, 6, 7, 8)"),
                "v172 cannot identify the public Camp manifest constraints"
            );
            let manifest_v172 = replacement_table_schema_v171(manifest_schema, "context_manifest")
                .replace(
                    "formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28)",
                    "formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28, 29)",
                )
                .replace(
                    "context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28)",
                    "context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29)",
                )
                .replace(
                    "run_facts_schema_version IN (1, 2, 3, 4, 5, 6)",
                    "run_facts_schema_version IN (1, 2, 3, 4, 5, 6, 7)",
                )
                .replace(
                    "context_delivery_profile_version IN (4, 5, 6, 7, 8)",
                    "context_delivery_profile_version IN (4, 5, 6, 7, 8, 9)",
                )
                .replacen(
                    current_batch_fact_branch,
                    &format!("{next_batch_fact_branch}\n OR\n {current_batch_fact_branch}"),
                    1,
                );
            rebuild_table_v171(
                &tx,
                "context_manifest",
                &manifest_v172,
                &[],
                &[
                    "context_manifest_v28_only_insert",
                    "context_manifest_quote_profile_insert",
                ],
            )?;
            let input_schema: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='agent_run_input'",
                [],
                |row| row.get(0),
            )?;
            anyhow::ensure!(
                input_schema.contains("context_manifest_version IN (26, 27, 28)"),
                "v172 cannot identify the public Camp input constraint"
            );
            let input_v172 = replacement_table_schema_v171(input_schema, "agent_run_input")
                .replace(
                    "context_manifest_version IN (26, 27, 28)",
                    "context_manifest_version IN (26, 27, 28, 29)",
                );
            rebuild_table_v171(
                &tx,
                "agent_run_input",
                &input_v172,
                &[],
                &["agent_run_input_v28_only_insert"],
            )?;
            tx.execute_batch(
                r#"
                DROP TRIGGER runtime_input_delivery_attachment_auth_insert;

                CREATE TRIGGER agent_run_input_v29_only_insert
                BEFORE INSERT ON agent_run_input
                WHEN NEW.context_manifest_version IS NOT 29
                BEGIN SELECT RAISE(ABORT, 'new public Camp AgentRunInput must use ContextManifest v29'); END;

                CREATE TRIGGER context_manifest_v29_only_insert
                BEFORE INSERT ON context_manifest
                WHEN NOT (
                    (NEW.context_manifest_version = 29
                     AND NEW.formatter_version = 29
                     AND NEW.run_facts_schema_version = 7
                     AND NEW.context_delivery_profile_version = 9
                     AND EXISTS(
                         SELECT 1 FROM agent_run AS batch_run
                         WHERE batch_run.id = NEW.agent_run_id
                           AND batch_run.invocation_kind = 'batch'
                           AND EXISTS(
                               SELECT 1 FROM agent_run_input AS batch_input
                               WHERE batch_input.agent_run_id = batch_run.id
                           )
                           AND NOT EXISTS(
                               SELECT 1 FROM agent_run_input AS batch_input
                               WHERE batch_input.agent_run_id = batch_run.id
                                 AND batch_input.context_manifest_version IS NOT 29
                           )
                     ))
                    OR
                    (NEW.context_manifest_version = 26
                     AND NEW.formatter_version = 26
                     AND NEW.run_facts_schema_version = 5
                     AND NEW.context_delivery_profile_version = 6
                     AND EXISTS(
                         SELECT 1 FROM agent_run
                         WHERE id = NEW.agent_run_id AND invocation_kind <> 'batch'
                     ))
                )
                BEGIN SELECT RAISE(ABORT, 'new ContextManifest must use the current projection'); END;

                CREATE TRIGGER context_manifest_quote_profile_insert
                BEFORE INSERT ON context_manifest
                WHEN NOT (
                    (NEW.context_manifest_version = 29
                     AND NEW.context_delivery_profile_version = 9)
                    OR (NEW.context_manifest_version = 26
                        AND NEW.context_delivery_profile_version = 6)
                )
                BEGIN SELECT RAISE(ABORT, 'ContextManifest profile pairing is invalid'); END;

                CREATE TRIGGER runtime_input_delivery_attachment_auth_insert
                BEFORE INSERT ON runtime_input_delivery
                WHEN NEW.runtime_request_digest IS NULL OR NOT (
                    (NEW.runtime_attachment_auth_receipt_version IS 1
                     AND NEW.runtime_attachment_auth_receipt_json IS NOT NULL
                     AND NEW.runtime_attachment_auth_receipt_digest IS NOT NULL)
                    OR
                    (NEW.runtime_attachment_auth_receipt_version IS NULL
                     AND NEW.runtime_attachment_auth_receipt_json IS NULL
                     AND NEW.runtime_attachment_auth_receipt_digest IS NULL
                     AND EXISTS(
                         SELECT 1 FROM context_manifest
                         WHERE id = NEW.context_manifest_id
                           AND context_manifest_version IN (26, 29)
                           AND camp_attachment_view_receipt_version IS NULL
                     ))
                )
                BEGIN SELECT RAISE(ABORT, 'Runtime Input Delivery attachment evidence does not match its manifest'); END;

                INSERT INTO schema_migration(version, applied_at)
                VALUES (172, datetime('now'));
                UPDATE rovai_data_contract
                SET contract_version = 'v1.68', projection_schema_version = 122,
                    reset_reason = NULL, updated_at = datetime('now')
                WHERE singleton = 1;
                "#,
            )?;
            anyhow::ensure!(
                public_context_v172_schema_matches(&tx)?,
                "Public context migration did not create the required schema"
            );
            anyhow::ensure!(
                tx.query_row("SELECT COUNT(*) FROM context_manifest", [], |row| row
                    .get::<_, i64>(0))?
                    == manifest_count
                    && tx.query_row("SELECT COUNT(*) FROM agent_run_input", [], |row| row
                        .get::<_, i64>(0))?
                        == input_count,
                "Public context migration changed historical row counts"
            );
            validate_migration_foreign_keys(&tx, &["context_manifest", "agent_run_input"])?;
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker)
                        if marker.contract_version == "v1.68"
                            && marker.projection_schema_version == 122
                ),
                "Public context migration failed v1.68/schema 122 source admission"
            );
            tx.commit()?;
            Ok(())
        })();
        let foreign_keys_result = self.connection.execute_batch("PRAGMA foreign_keys=ON;");
        result?;
        foreign_keys_result?;
        Ok(())
    }

    pub(super) fn migrate_skills_rebuild_v173(&mut self) -> Result<()> {
        self.connection.execute_batch("PRAGMA foreign_keys=OFF;")?;
        let result = (|| -> Result<()> {
            let tx = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            anyhow::ensure!(
                matches!(classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker)
                    if marker.contract_version == "v1.68" && marker.projection_schema_version == 122),
                "Skills rebuild requires the exact v1.68/schema 122 source"
            );
            let preserved_tables = [
                "native_session_bootstrap_evidence",
                "context_manifest",
                "agent_run_input",
                "skill",
                "skill_revision",
                "skill_projection_observation",
            ];
            let preserved_counts = preserved_tables
                .iter()
                .map(|table| {
                    tx.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |row| {
                        row.get::<_, i64>(0)
                    })
                })
                .collect::<rusqlite::Result<Vec<_>>>()?;

            let bootstrap_schema: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='native_session_bootstrap_evidence'",
                [], |row| row.get(0),
            )?;
            anyhow::ensure!(
                bootstrap_schema.contains("native_session_bootstrap_v4")
                    && bootstrap_schema.contains("bootstrap_formatter_version IN (3, 4)"),
                "v173 cannot identify the Bootstrap evidence contract"
            );
            let bootstrap_target = replacement_table_schema_v171(bootstrap_schema, "native_session_bootstrap_evidence")
                .replace("contract_version IN ('native_session_bootstrap_v3', 'native_session_bootstrap_v4')",
                    "contract_version IN ('native_session_bootstrap_v3', 'native_session_bootstrap_v4', 'native_session_bootstrap_v5')")
                .replace("bootstrap_formatter_version IN (3, 4)", "bootstrap_formatter_version IN (3, 4, 5)");
            rebuild_table_v171(
                &tx,
                "native_session_bootstrap_evidence",
                &bootstrap_target,
                &[],
                &["native_session_bootstrap_evidence_v4_only_insert"],
            )?;

            let manifest_schema: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='context_manifest'",
                [],
                |row| row.get(0),
            )?;
            let old_batch = "(context_manifest_version = 29 AND formatter_version = 29 AND run_facts_schema_version = 7 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))";
            let new_batch = "(context_manifest_version = 30 AND formatter_version = 30 AND run_facts_schema_version = 7 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))";
            anyhow::ensure!(
                manifest_schema.contains(old_batch)
                    && manifest_schema
                        .contains("context_delivery_profile_version IN (4, 5, 6, 7, 8, 9)"),
                "v173 cannot identify the public Camp ContextManifest branch"
            );
            let manifest_target = replacement_table_schema_v171(
                manifest_schema,
                "context_manifest",
            )
            .replace(
                "context_delivery_profile_version IN (4, 5, 6, 7, 8, 9)",
                "context_delivery_profile_version IN (4, 5, 6, 7, 8, 9, 10)",
            )
            .replace(
                "formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28, 29)",
                "formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30)",
            )
            .replace(
                "context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29)",
                "context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30)",
            )
            .replacen(old_batch, &format!("{new_batch}\n OR\n {old_batch}"), 1);
            rebuild_table_v171(
                &tx,
                "context_manifest",
                &manifest_target,
                &[],
                &[
                    "context_manifest_v29_only_insert",
                    "context_manifest_quote_profile_insert",
                ],
            )?;

            let input_schema: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='agent_run_input'",
                [],
                |row| row.get(0),
            )?;
            anyhow::ensure!(
                input_schema.contains("context_manifest_version IN (26, 27, 28, 29)"),
                "v173 cannot identify the public Camp Run input constraint"
            );
            let input_target = replacement_table_schema_v171(input_schema, "agent_run_input")
                .replace(
                    "context_manifest_version IN (26, 27, 28, 29)",
                    "context_manifest_version IN (26, 27, 28, 29, 30)",
                );
            rebuild_table_v171(
                &tx,
                "agent_run_input",
                &input_target,
                &[],
                &["agent_run_input_v29_only_insert"],
            )?;

            tx.execute_batch(r#"
                CREATE TABLE member_toolbox_skill (
                    agent_id TEXT NOT NULL REFERENCES agent_profile(id) ON DELETE CASCADE,
                    skill_name TEXT NOT NULL CHECK(skill_name IN (
                        'campfire', 'grill-duo', 'grill-duo-with-docs', 'member-studio', 'review-duo'
                    )),
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY(agent_id, skill_name)
                );
                CREATE INDEX member_toolbox_skill_name_idx ON member_toolbox_skill(skill_name, agent_id);
                INSERT INTO member_toolbox_skill(agent_id, skill_name, updated_at)
                SELECT id, 'member-studio', datetime('now') FROM agent_profile
                WHERE profile_status <> 'removed';
                CREATE TRIGGER member_toolbox_skill_default_insert AFTER INSERT ON agent_profile
                WHEN NEW.profile_status <> 'removed'
                BEGIN
                    INSERT INTO member_toolbox_skill(agent_id, skill_name, updated_at)
                    VALUES (NEW.id, 'member-studio', datetime('now'));
                END;

                CREATE TABLE native_skill_reference (
                    id TEXT PRIMARY KEY, name TEXT NOT NULL,
                    entry_path TEXT NOT NULL, canonical_path TEXT NOT NULL,
                    source_scope TEXT NOT NULL CHECK(source_scope IN ('user', 'project')),
                    adapter_kind TEXT NOT NULL, discovered_at TEXT NOT NULL
                );
                CREATE TABLE native_session_platform_skills_evidence (
                    bootstrap_evidence_id TEXT PRIMARY KEY
                        REFERENCES native_session_bootstrap_evidence(id) ON DELETE CASCADE,
                    section_text TEXT NOT NULL, section_digest TEXT NOT NULL
                );
                CREATE TABLE context_additional_skills_evidence (
                    context_manifest_id TEXT PRIMARY KEY REFERENCES context_manifest(id) ON DELETE CASCADE,
                    section_text TEXT NOT NULL, section_digest TEXT NOT NULL,
                    omitted_json TEXT NOT NULL CHECK(json_valid(omitted_json))
                );

                CREATE TRIGGER native_session_bootstrap_evidence_v5_only_insert
                BEFORE INSERT ON native_session_bootstrap_evidence
                WHEN NEW.contract_version IS NOT 'native_session_bootstrap_v5'
                    OR NEW.bootstrap_formatter_version IS NOT 5
                BEGIN SELECT RAISE(ABORT, 'new Bootstrap evidence must use v5'); END;

                CREATE TRIGGER context_manifest_v30_only_insert
                BEFORE INSERT ON context_manifest
                WHEN NOT (
                    (NEW.context_manifest_version = 30 AND NEW.formatter_version = 30
                     AND NEW.run_facts_schema_version = 7 AND NEW.context_delivery_profile_version = 10
                     AND EXISTS(SELECT 1 FROM agent_run AS run
                                WHERE run.id = NEW.agent_run_id AND run.invocation_kind = 'batch')
                     AND NOT EXISTS(SELECT 1 FROM agent_run_input AS input
                                    WHERE input.agent_run_id = NEW.agent_run_id
                                      AND input.context_manifest_version IS NOT 30))
                    OR
                    (NEW.context_manifest_version = 27 AND NEW.formatter_version = 27
                     AND NEW.run_facts_schema_version = 5 AND NEW.context_delivery_profile_version = 7
                     AND EXISTS(SELECT 1 FROM agent_run AS run
                                WHERE run.id = NEW.agent_run_id AND run.invocation_kind <> 'batch'))
                    OR
                    (NEW.context_manifest_version = 29 AND NEW.formatter_version = 29
                     AND NEW.run_facts_schema_version = 7 AND NEW.context_delivery_profile_version = 9
                     AND EXISTS(SELECT 1 FROM agent_run_input AS input
                                WHERE input.agent_run_id = NEW.agent_run_id
                                  AND input.context_manifest_version = 29)
                     AND NOT EXISTS(SELECT 1 FROM agent_run_input AS input
                                    WHERE input.agent_run_id = NEW.agent_run_id
                                      AND input.context_manifest_version IS NOT 29)
                     AND EXISTS(SELECT 1 FROM agent_run AS run
                                WHERE run.id = NEW.agent_run_id AND run.invocation_kind = 'batch'))
                    OR
                    (NEW.context_manifest_version = 26 AND NEW.formatter_version = 26
                     AND NEW.run_facts_schema_version = 5 AND NEW.context_delivery_profile_version = 6
                     AND EXISTS(SELECT 1 FROM agent_run AS run
                                JOIN message_delivery AS delivery
                                  ON delivery.id = run.trigger_message_delivery_id
                                WHERE run.id = NEW.agent_run_id AND run.invocation_kind <> 'batch'
                                  AND json_extract(delivery.frozen_snapshot_json,
                                      '$.frozenContext.manifestSelection.contextManifestVersion') = 26))
                )
                BEGIN SELECT RAISE(ABORT, 'new ContextManifest must use the current projection'); END;

                CREATE TRIGGER context_manifest_quote_profile_insert
                BEFORE INSERT ON context_manifest
                WHEN NOT ((NEW.context_manifest_version = 30 AND NEW.context_delivery_profile_version = 10)
                       OR (NEW.context_manifest_version = 27 AND NEW.context_delivery_profile_version = 7)
                       OR (NEW.context_manifest_version = 29 AND NEW.context_delivery_profile_version = 9)
                       OR (NEW.context_manifest_version = 26 AND NEW.context_delivery_profile_version = 6))
                BEGIN SELECT RAISE(ABORT, 'ContextManifest profile pairing is invalid'); END;

                CREATE TRIGGER agent_run_input_v30_only_insert
                BEFORE INSERT ON agent_run_input
                WHEN NEW.context_manifest_version IS NOT 30
                BEGIN SELECT RAISE(ABORT, 'new public Camp AgentRunInput must use ContextManifest v30'); END;

                DROP TRIGGER runtime_input_delivery_attachment_auth_insert;
                CREATE TRIGGER runtime_input_delivery_attachment_auth_insert
                BEFORE INSERT ON runtime_input_delivery
                WHEN NEW.runtime_request_digest IS NULL OR NOT (
                    (NEW.runtime_attachment_auth_receipt_version IS 1
                     AND NEW.runtime_attachment_auth_receipt_json IS NOT NULL
                     AND NEW.runtime_attachment_auth_receipt_digest IS NOT NULL)
                    OR
                    (NEW.runtime_attachment_auth_receipt_version IS NULL
                     AND NEW.runtime_attachment_auth_receipt_json IS NULL
                     AND NEW.runtime_attachment_auth_receipt_digest IS NULL
                     AND EXISTS(
                         SELECT 1 FROM context_manifest
                         WHERE id = NEW.context_manifest_id
                           AND context_manifest_version IN (26, 27, 29, 30)
                           AND camp_attachment_view_receipt_version IS NULL
                     ))
                )
                BEGIN SELECT RAISE(ABORT, 'Runtime Input Delivery attachment evidence does not match its manifest'); END;

                INSERT INTO schema_migration(version, applied_at) VALUES (173, datetime('now'));
                UPDATE rovai_data_contract
                SET contract_version = 'v1.69', projection_schema_version = 123,
                    reset_reason = NULL, updated_at = datetime('now') WHERE singleton = 1;
            "#)?;
            anyhow::ensure!(
                skills_rebuild_v173_schema_matches(&tx)?,
                "Skills rebuild did not create the required schema"
            );
            for (table, before) in preserved_tables.into_iter().zip(preserved_counts) {
                let after: i64 =
                    tx.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |row| {
                        row.get(0)
                    })?;
                anyhow::ensure!(
                    before == after,
                    "Skills rebuild changed historical {table} rows"
                );
            }
            validate_migration_foreign_keys(
                &tx,
                &[
                    "native_session_bootstrap_evidence",
                    "context_manifest",
                    "agent_run_input",
                    "member_toolbox_skill",
                ],
            )?;
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker)
                        if marker.contract_version == "v1.69"
                            && marker.projection_schema_version == 123
                ),
                "Skills rebuild failed v1.69/schema 123 source admission"
            );
            tx.commit()?;
            Ok(())
        })();
        let foreign_keys_result = self.connection.execute_batch("PRAGMA foreign_keys=ON;");
        result?;
        foreign_keys_result?;
        Ok(())
    }

    pub(super) fn migrate_public_history_claim_v174(&mut self) -> Result<()> {
        self.connection.execute_batch("PRAGMA foreign_keys=OFF;")?;
        let result = (|| -> Result<()> {
            let tx = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker)
                        if marker.contract_version == "v1.69"
                            && marker.projection_schema_version == 123
                ),
                "Public history claim migration requires the exact Skills v1.69/schema 123 source"
            );
            let historical_rows: i64 =
                tx.query_row("SELECT COUNT(*) FROM agent_run", [], |row| row.get(0))?;
            let historical_manifests: i64 =
                tx.query_row("SELECT COUNT(*) FROM context_manifest", [], |row| {
                    row.get(0)
                })?;
            let historical_inputs: i64 =
                tx.query_row("SELECT COUNT(*) FROM agent_run_input", [], |row| row.get(0))?;
            let historical_evidence_digest = public_history_claim_preserved_evidence_digest(&tx)?;
            let manifest_schema: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='context_manifest'",
                [],
                |row| row.get(0),
            )?;
            let old_batch_fact_branch = "(context_manifest_version = 30 AND formatter_version = 30 AND run_facts_schema_version = 7 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))";
            let new_batch_fact_branch = "(context_manifest_version = 31 AND formatter_version = 31 AND run_facts_schema_version = 8 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))";
            anyhow::ensure!(
                manifest_schema.contains(old_batch_fact_branch)
                    && manifest_schema
                        .contains("context_delivery_profile_version IN (4, 5, 6, 7, 8, 9, 10)"),
                "v174 cannot identify the Skills public Camp manifest constraints"
            );
            let manifest_v174 = replacement_table_schema_v171(manifest_schema, "context_manifest")
                .replace(
                    "formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30)",
                    "formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31)",
                )
                .replace(
                    "context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30)",
                    "context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31)",
                )
                .replace(
                    "run_facts_schema_version IN (1, 2, 3, 4, 5, 6, 7)",
                    "run_facts_schema_version IN (1, 2, 3, 4, 5, 6, 7, 8)",
                )
                .replacen(
                    old_batch_fact_branch,
                    &format!("{new_batch_fact_branch}\n OR\n {old_batch_fact_branch}"),
                    1,
                );
            rebuild_table_v171(
                &tx,
                "context_manifest",
                &manifest_v174,
                &[],
                &[
                    "context_manifest_v30_only_insert",
                    "context_manifest_quote_profile_insert",
                ],
            )?;
            let input_schema: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='agent_run_input'",
                [],
                |row| row.get(0),
            )?;
            anyhow::ensure!(
                input_schema.contains("context_manifest_version IN (26, 27, 28, 29, 30)"),
                "v174 cannot identify the Skills public Camp input constraint"
            );
            let input_v174 = replacement_table_schema_v171(input_schema, "agent_run_input")
                .replace(
                    "context_manifest_version IN (26, 27, 28, 29, 30)",
                    "context_manifest_version IN (26, 27, 28, 29, 30, 31)",
                );
            rebuild_table_v171(
                &tx,
                "agent_run_input",
                &input_v174,
                &[],
                &["agent_run_input_v30_only_insert"],
            )?;
            tx.execute_batch(
            r#"
            ALTER TABLE agent_run ADD COLUMN claim_previous_public_boundary_sequence INTEGER CHECK(claim_previous_public_boundary_sequence >= 0);
            ALTER TABLE agent_run ADD COLUMN claim_has_additional_public_messages INTEGER CHECK(claim_has_additional_public_messages IN (0, 1));

            DROP TRIGGER runtime_input_delivery_attachment_auth_insert;

            CREATE TRIGGER agent_run_input_v31_only_insert
            BEFORE INSERT ON agent_run_input
            WHEN NEW.context_manifest_version IS NOT 31
            BEGIN SELECT RAISE(ABORT, 'new public Camp AgentRunInput must use ContextManifest v31'); END;

            CREATE TRIGGER context_manifest_v31_only_insert
            BEFORE INSERT ON context_manifest
            WHEN NOT (
                (NEW.context_manifest_version = 31 AND NEW.formatter_version = 31
                 AND NEW.run_facts_schema_version = 8 AND NEW.context_delivery_profile_version = 10
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind = 'batch'
                              AND run.claim_previous_public_boundary_sequence IS NOT NULL
                              AND run.claim_has_additional_public_messages IS NOT NULL)
                 AND EXISTS(SELECT 1 FROM agent_run_input AS input
                            WHERE input.agent_run_id = NEW.agent_run_id
                              AND input.context_manifest_version = 31)
                 AND NOT EXISTS(SELECT 1 FROM agent_run_input AS input
                                WHERE input.agent_run_id = NEW.agent_run_id
                                  AND input.context_manifest_version IS NOT 31))
                OR
                (NEW.context_manifest_version = 30 AND NEW.formatter_version = 30
                 AND NEW.run_facts_schema_version = 7 AND NEW.context_delivery_profile_version = 10
                 AND EXISTS(SELECT 1 FROM agent_run_input AS input
                            WHERE input.agent_run_id = NEW.agent_run_id
                              AND input.context_manifest_version = 30)
                 AND NOT EXISTS(SELECT 1 FROM agent_run_input AS input
                                WHERE input.agent_run_id = NEW.agent_run_id
                                  AND input.context_manifest_version IS NOT 30)
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind = 'batch'))
                OR
                (NEW.context_manifest_version = 27 AND NEW.formatter_version = 27
                 AND NEW.run_facts_schema_version = 5 AND NEW.context_delivery_profile_version = 7
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind <> 'batch'))
                OR
                (NEW.context_manifest_version = 29 AND NEW.formatter_version = 29
                 AND NEW.run_facts_schema_version = 7 AND NEW.context_delivery_profile_version = 9
                 AND EXISTS(SELECT 1 FROM agent_run_input AS input
                            WHERE input.agent_run_id = NEW.agent_run_id
                              AND input.context_manifest_version = 29)
                 AND NOT EXISTS(SELECT 1 FROM agent_run_input AS input
                                WHERE input.agent_run_id = NEW.agent_run_id
                                  AND input.context_manifest_version IS NOT 29)
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind = 'batch'))
                OR
                (NEW.context_manifest_version = 26 AND NEW.formatter_version = 26
                 AND NEW.run_facts_schema_version = 5 AND NEW.context_delivery_profile_version = 6
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            JOIN message_delivery AS delivery
                              ON delivery.id = run.trigger_message_delivery_id
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind <> 'batch'
                              AND json_extract(delivery.frozen_snapshot_json,
                                  '$.frozenContext.manifestSelection.contextManifestVersion') = 26))
            )
            BEGIN SELECT RAISE(ABORT, 'new ContextManifest must use the current projection'); END;

            CREATE TRIGGER context_manifest_quote_profile_insert
            BEFORE INSERT ON context_manifest
            WHEN NOT ((NEW.context_manifest_version = 31 AND NEW.context_delivery_profile_version = 10)
                   OR (NEW.context_manifest_version = 30 AND NEW.context_delivery_profile_version = 10)
                   OR (NEW.context_manifest_version = 27 AND NEW.context_delivery_profile_version = 7)
                   OR (NEW.context_manifest_version = 29 AND NEW.context_delivery_profile_version = 9)
                   OR (NEW.context_manifest_version = 26 AND NEW.context_delivery_profile_version = 6))
            BEGIN SELECT RAISE(ABORT, 'ContextManifest profile pairing is invalid'); END;

            CREATE TRIGGER runtime_input_delivery_attachment_auth_insert
            BEFORE INSERT ON runtime_input_delivery
            WHEN NEW.runtime_request_digest IS NULL OR NOT (
                (NEW.runtime_attachment_auth_receipt_version IS 1
                 AND NEW.runtime_attachment_auth_receipt_json IS NOT NULL
                 AND NEW.runtime_attachment_auth_receipt_digest IS NOT NULL)
                OR
                (NEW.runtime_attachment_auth_receipt_version IS NULL
                 AND NEW.runtime_attachment_auth_receipt_json IS NULL
                 AND NEW.runtime_attachment_auth_receipt_digest IS NULL
                 AND EXISTS(
                     SELECT 1 FROM context_manifest
                     WHERE id = NEW.context_manifest_id
                       AND context_manifest_version IN (26, 27, 29, 30, 31)
                       AND camp_attachment_view_receipt_version IS NULL
                 ))
            )
            BEGIN SELECT RAISE(ABORT, 'Runtime Input Delivery attachment evidence does not match its manifest'); END;

            INSERT INTO schema_migration(version, applied_at) VALUES (174, datetime('now'));
            UPDATE rovai_data_contract
            SET contract_version = 'v1.70', projection_schema_version = 124,
                reset_reason = NULL, updated_at = datetime('now')
            WHERE singleton = 1;
            "#,
        )?;
            anyhow::ensure!(
                public_history_claim_v174_schema_matches(&tx)?,
                "Public history claim migration did not create the required schema"
            );
            anyhow::ensure!(
            tx.query_row(
                "SELECT COUNT(*) FROM agent_run WHERE claim_previous_public_boundary_sequence IS NULL AND claim_has_additional_public_messages IS NULL",
                [],
                |row| row.get::<_, i64>(0),
            )? == historical_rows
                && tx.query_row("SELECT COUNT(*) FROM context_manifest", [], |row| row.get::<_, i64>(0))?
                    == historical_manifests
                && tx.query_row("SELECT COUNT(*) FROM agent_run_input", [], |row| row.get::<_, i64>(0))?
                    == historical_inputs,
            "Public history claim migration changed historical context rows"
        );
            anyhow::ensure!(
                public_history_claim_preserved_evidence_digest(&tx)? == historical_evidence_digest,
                "Public history claim migration changed historical context evidence"
            );
            validate_migration_foreign_keys(
                &tx,
                &["agent_run", "context_manifest", "agent_run_input"],
            )?;
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker)
                        if marker.contract_version == "v1.70" && marker.projection_schema_version == 124
                ),
                "Public history claim migration failed v1.70/schema 124 admission"
            );
            tx.commit()?;
            Ok(())
        })();
        let foreign_keys_result = self.connection.execute_batch("PRAGMA foreign_keys=ON;");
        result?;
        foreign_keys_result?;
        Ok(())
    }
}

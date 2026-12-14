use super::*;

impl Database {
    pub(super) fn migrate_grok_runtime_catalog_v107(&mut self) -> Result<()> {
        self.connection
            .execute_batch("PRAGMA foreign_keys = OFF;")?;
        let migration_result = (|| -> Result<()> {
            let transaction = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;

            fn rebuild_closed_set_table(
                transaction: &Transaction<'_>,
                table: &str,
                closed_set: &str,
                expanded_closed_set: &str,
            ) -> Result<()> {
                let create_sql: String = transaction.query_row(
                    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?1",
                    [table],
                    |row| row.get(0),
                )?;
                let replacement_name = format!("{table}_v107");
                if create_sql.contains(expanded_closed_set) {
                    return Ok(());
                }
                let definition = create_sql
                    .find('(')
                    .map(|offset| &create_sql[offset..])
                    .with_context(|| format!("v107 could not read the {table} table definition"))?;
                let mut replacement_sql = format!("CREATE TABLE {replacement_name} {definition}");
                let expanded_sql = replacement_sql.replace(closed_set, expanded_closed_set);
                if expanded_sql == replacement_sql {
                    anyhow::bail!("v107 could not expand the {table} closed set");
                }
                replacement_sql = expanded_sql;

                let dependent_schema = {
                    let mut statement = transaction.prepare(
                        r#"
                        SELECT sql
                        FROM sqlite_master
                        WHERE tbl_name = ?1
                          AND type IN ('index', 'trigger')
                          AND sql IS NOT NULL
                        ORDER BY CASE type WHEN 'index' THEN 0 ELSE 1 END, name
                        "#,
                    )?;
                    statement
                        .query_map([table], |row| row.get::<_, String>(0))?
                        .collect::<rusqlite::Result<Vec<_>>>()?
                };

                transaction.execute_batch(&replacement_sql)?;
                transaction.execute_batch(&format!(
                    "INSERT INTO {replacement_name} SELECT * FROM {table};\n\
                     DROP TABLE {table};\n\
                     ALTER TABLE {replacement_name} RENAME TO {table};"
                ))?;
                for schema in dependent_schema {
                    transaction.execute_batch(&schema)?;
                }
                Ok(())
            }

            rebuild_closed_set_table(
                &transaction,
                "adapter_installation",
                "'cursor-agent', 'kimi-code-cli'",
                "'cursor-agent', 'kimi-code-cli', 'grok-build'",
            )?;
            rebuild_closed_set_table(
                &transaction,
                "agent_profile",
                "'cursor-agent', 'kimi-code-cli'",
                "'cursor-agent', 'kimi-code-cli', 'grok-build'",
            )?;
            rebuild_closed_set_table(
                &transaction,
                "skill_group_assignment",
                "'cursor', 'kimi'",
                "'cursor', 'kimi', 'grok'",
            )?;
            rebuild_closed_set_table(
                &transaction,
                "skill_projection_observation",
                "'cursor', 'kimi'",
                "'cursor', 'kimi', 'grok'",
            )?;

            transaction.execute_batch(
                r#"
                UPDATE skill
                SET version = version + 1, updated_at = datetime('now')
                WHERE current_revision_id IS NOT NULL
                  AND lifecycle_status = 'active'
                  AND (
                        (origin = 'official' AND name IN (
                            'cli-operations', 'memory-stewardship'
                        ))
                        OR 12 = (
                            SELECT COUNT(*)
                            FROM skill_group_assignment AS assignment
                            WHERE assignment.skill_id = skill.id
                              AND assignment.group_key IN (
                                  'codex', 'opencode', 'copilot', 'claude_compatible',
                                  'antigravity', 'kiro', 'qoder', 'codebuddy', 'qwen',
                                  'trae', 'cursor', 'kimi'
                              )
                        )
                  );

                INSERT INTO skill_group_assignment(
                    group_key, skill_id, revision_id, created_at, updated_at
                )
                SELECT 'grok', skill.id, skill.current_revision_id,
                       datetime('now'), datetime('now')
                FROM skill
                WHERE skill.current_revision_id IS NOT NULL
                  AND skill.lifecycle_status = 'active'
                  AND (
                        (skill.origin = 'official' AND skill.name IN (
                            'cli-operations', 'memory-stewardship'
                        ))
                        OR 12 = (
                            SELECT COUNT(*)
                            FROM skill_group_assignment AS assignment
                            WHERE assignment.skill_id = skill.id
                              AND assignment.group_key IN (
                                  'codex', 'opencode', 'copilot', 'claude_compatible',
                                  'antigravity', 'kiro', 'qoder', 'codebuddy', 'qwen',
                                  'trae', 'cursor', 'kimi'
                              )
                        )
                  );

                UPDATE rovai_data_contract
                SET contract_version = 'v1.21', projection_schema_version = 62,
                    reset_reason = NULL, updated_at = datetime('now')
                WHERE singleton = 1;

                INSERT INTO schema_migration(version, applied_at)
                VALUES (107, datetime('now'));
                "#,
            )?;
            validate_migration_foreign_keys(
                &transaction,
                &[
                    "adapter_installation",
                    "agent_profile",
                    "skill",
                    "skill_group_assignment",
                    "skill_projection_observation",
                ],
            )?;
            transaction.commit()?;
            Ok(())
        })();
        let foreign_keys_result = self.connection.execute_batch("PRAGMA foreign_keys = ON;");
        migration_result?;
        foreign_keys_result?;
        Ok(())
    }

    pub(super) fn migrate_grok_compaction_detector_v108(&mut self) -> Result<()> {
        self.connection
            .execute_batch("PRAGMA foreign_keys = OFF;")?;
        let migration_result = (|| -> Result<()> {
            let transaction = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;

            fn rebuild_closed_set_table(
                transaction: &Transaction<'_>,
                table: &str,
                closed_set: &str,
                expanded_closed_set: &str,
            ) -> Result<()> {
                let create_sql: String = transaction.query_row(
                    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?1",
                    [table],
                    |row| row.get(0),
                )?;
                if create_sql.contains(expanded_closed_set) {
                    return Ok(());
                }
                let definition = create_sql
                    .find('(')
                    .map(|offset| &create_sql[offset..])
                    .with_context(|| format!("v108 could not read the {table} table definition"))?;
                let replacement_name = format!("{table}_v108");
                let replacement_sql = format!("CREATE TABLE {replacement_name} {definition}")
                    .replace(closed_set, expanded_closed_set);
                if !replacement_sql.contains(expanded_closed_set) {
                    anyhow::bail!("v108 could not expand the {table} closed set");
                }

                let dependent_schema = {
                    let mut statement = transaction.prepare(
                        r#"
                        SELECT sql
                        FROM sqlite_master
                        WHERE tbl_name = ?1
                          AND type IN ('index', 'trigger')
                          AND sql IS NOT NULL
                        ORDER BY CASE type WHEN 'index' THEN 0 ELSE 1 END, name
                        "#,
                    )?;
                    statement
                        .query_map([table], |row| row.get::<_, String>(0))?
                        .collect::<rusqlite::Result<Vec<_>>>()?
                };

                transaction.execute_batch(&replacement_sql)?;
                transaction.execute_batch(&format!(
                    "INSERT INTO {replacement_name} SELECT * FROM {table};\n\
                     DROP TABLE {table};\n\
                     ALTER TABLE {replacement_name} RENAME TO {table};"
                ))?;
                for schema in dependent_schema {
                    transaction.execute_batch(&schema)?;
                }
                Ok(())
            }

            rebuild_closed_set_table(
                &transaction,
                "bootstrap_redelivery_requirement",
                "'codebuddy-cli', 'qwen-code', 'kimi-code-cli'",
                "'codebuddy-cli', 'qwen-code', 'kimi-code-cli', 'grok-build'",
            )?;
            rebuild_closed_set_table(
                &transaction,
                "compaction_detector_policy",
                "'qwen-code', 'kimi-code-cli',\n                        'antigravity-app'",
                "'qwen-code', 'kimi-code-cli', 'grok-build',\n                        'antigravity-app'",
            )?;
            let observer_binding_fence: String = transaction.query_row(
                "SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name = 'native_session_compaction_observer_binding_fence'",
                [],
                |row| row.get(0),
            )?;
            transaction
                .execute_batch("DROP TRIGGER native_session_compaction_observer_binding_fence;")?;
            rebuild_closed_set_table(
                &transaction,
                "native_session_compaction_observer_lease",
                "'codebuddy-cli', 'qwen-code', 'kimi-code-cli'",
                "'codebuddy-cli', 'qwen-code', 'kimi-code-cli', 'grok-build'",
            )?;
            transaction.execute_batch(&observer_binding_fence)?;

            transaction.execute_batch(
                r#"
                UPDATE rovai_data_contract
                SET contract_version = 'v1.22', projection_schema_version = 63,
                    reset_reason = NULL, updated_at = datetime('now')
                WHERE singleton = 1;

                INSERT INTO schema_migration(version, applied_at)
                VALUES (108, datetime('now'));
                "#,
            )?;
            validate_migration_foreign_keys(
                &transaction,
                &[
                    "bootstrap_redelivery_requirement",
                    "compaction_detector_policy",
                    "native_session_compaction_observation",
                    "native_session_compaction_observer_lease",
                ],
            )?;
            transaction.commit()?;
            Ok(())
        })();
        let foreign_keys_result = self.connection.execute_batch("PRAGMA foreign_keys = ON;");
        migration_result?;
        foreign_keys_result?;
        Ok(())
    }

    pub(super) fn migrate_runtime_entrypoint_locator_identity_v109(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        transaction.execute_batch(
            r#"
            CREATE TABLE runtime_entrypoint_locator_identity (
                installation_id TEXT PRIMARY KEY
                    REFERENCES adapter_installation(id) ON DELETE CASCADE,
                entrypoint_kind TEXT NOT NULL CHECK(entrypoint_kind IN (
                    'npm_cmd_shim', 'pnpm_cmd_shim'
                )),
                canonical_shim_path TEXT NOT NULL,
                shim_content_digest TEXT NOT NULL,
                canonical_interpreter_path TEXT NOT NULL,
                interpreter_fingerprint TEXT NOT NULL,
                resolved_target_path TEXT NOT NULL,
                resolved_target_fingerprint TEXT NOT NULL,
                compatibility_fingerprint TEXT NOT NULL,
                verified_at TEXT NOT NULL
            );

            INSERT INTO schema_migration(version, applied_at)
            VALUES (109, datetime('now'));
            "#,
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_dynamic_camp_membership_v110(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let now = chrono::Utc::now().to_rfc3339();

        // Membership-version fencing cannot safely inherit work admitted by an
        // older binary. Preserve all terminal evidence, but close the previous
        // contract's non-terminal execution graph before adding the new fence.
        transaction.execute(
            r#"
            UPDATE gather_item
            SET status = 'cancelled', terminal_source = 'delivery',
                error_code = 'camp_membership_v1_required',
                terminal_resolution_source = 'migration',
                terminal_reason_code = 'camp_membership_v1_clean_break',
                version = version + 1, ended_at = ?1, updated_at = ?1
            WHERE status IN ('pending', 'running')
            "#,
            [&now],
        )?;
        transaction.execute(
            r#"
            UPDATE gather_record
            SET status = 'cancelled',
                cancellation_reason_code = 'camp_membership_v1_required',
                version = version + 1, cancelled_at = ?1, updated_at = ?1
            WHERE status IN ('collecting', 'ready', 'completing')
            "#,
            [&now],
        )?;
        transaction.execute(
            r#"
            UPDATE message_delivery_attempt
            SET status = 'failed', wait_condition = NULL,
                failure_code = 'camp_membership_v1_required',
                failure_detail_json = '{"reason":"camp_membership_v1_clean_break"}',
                ended_at = ?1
            WHERE status = 'attempting'
            "#,
            [&now],
        )?;
        transaction.execute(
            r#"
            UPDATE message_delivery
            SET status = CASE
                    WHEN status = 'pending' AND dispatch_attempt_count = 0
                    THEN 'interrupted_before_dispatch'
                    ELSE 'failed'
                END,
                dispatch_phase = 'terminal', wait_condition = NULL,
                active_dispatch_attempt_id = NULL,
                manual_intervention_required = CASE
                    WHEN status = 'pending' AND dispatch_attempt_count = 0 THEN 1
                    ELSE 0
                END,
                failure_code = 'camp_membership_v1_required',
                failure_detail_json = '{"reason":"camp_membership_v1_clean_break"}',
                version = version + 1, ended_at = ?1, updated_at = ?1
            WHERE status IN ('pending', 'running')
            "#,
            [&now],
        )?;
        transaction.execute(
            r#"
            UPDATE agent_run
            SET status = 'failed', ended_at = ?1,
                last_error_code = 'camp_membership_v1_required',
                public_runtime_failure_json = NULL,
                wait_reason = NULL, wait_deadline_at = NULL,
                runtime_recovery_required = 0,
                execution_lease_owner = NULL,
                execution_lease_expires_at = NULL,
                manual_retry_allowed = 0,
                version = version + 1, updated_at = ?1
            WHERE status IN ('queued', 'running', 'waiting')
            "#,
            [&now],
        )?;
        transaction.execute(
            r#"
            UPDATE camp_turn
            SET status = 'failed', ended_at = ?1,
                version = version + 1, updated_at = ?1
            WHERE status IN ('running', 'waiting')
            "#,
            [&now],
        )?;

        transaction.execute_batch(
            r#"
            ALTER TABLE camp ADD COLUMN
                membership_generation INTEGER NOT NULL DEFAULT 1
                CHECK(membership_generation >= 1);
            ALTER TABLE message_delivery ADD COLUMN
                recipient_membership_version_at_admission INTEGER
                CHECK(
                    recipient_membership_version_at_admission IS NULL
                    OR recipient_membership_version_at_admission >= 1
                );

            CREATE TABLE camp_membership_source_binding (
                camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
                source_namespace TEXT NOT NULL CHECK(length(trim(source_namespace)) > 0),
                binding_id TEXT NOT NULL CHECK(length(trim(binding_id)) > 0),
                trusted_component_id TEXT NOT NULL CHECK(length(trim(trusted_component_id)) > 0),
                last_reconciliation_generation INTEGER NOT NULL DEFAULT 0
                    CHECK(last_reconciliation_generation >= 0),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY(camp_id, source_namespace, binding_id)
            );

            CREATE TABLE camp_membership_reconciliation (
                id TEXT PRIMARY KEY,
                camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
                agent_id TEXT NOT NULL REFERENCES agent_profile(id),
                membership_version INTEGER NOT NULL CHECK(membership_version >= 1),
                command_id TEXT NOT NULL,
                status TEXT NOT NULL CHECK(status IN ('reconciling', 'completed')),
                reason_code TEXT NOT NULL CHECK(length(trim(reason_code)) > 0),
                target_run_count INTEGER NOT NULL DEFAULT 0 CHECK(target_run_count >= 0),
                settled_run_count INTEGER NOT NULL DEFAULT 0 CHECK(settled_run_count >= 0),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                completed_at TEXT,
                UNIQUE(camp_id, command_id),
                UNIQUE(camp_id, agent_id, membership_version),
                CHECK(settled_run_count <= target_run_count),
                CHECK(
                    (status = 'reconciling' AND completed_at IS NULL)
                    OR (status = 'completed' AND completed_at IS NOT NULL
                        AND settled_run_count = target_run_count)
                )
            );
            CREATE INDEX camp_membership_reconciliation_camp_idx
                ON camp_membership_reconciliation(camp_id, status, created_at, id);

            CREATE TABLE camp_membership_reconciliation_run (
                reconciliation_id TEXT NOT NULL
                    REFERENCES camp_membership_reconciliation(id) ON DELETE CASCADE,
                agent_run_id TEXT NOT NULL REFERENCES agent_run(id) ON DELETE CASCADE,
                settled_at TEXT,
                PRIMARY KEY(reconciliation_id, agent_run_id)
            );
            CREATE INDEX camp_membership_reconciliation_run_agent_idx
                ON camp_membership_reconciliation_run(agent_run_id, settled_at);

            CREATE TRIGGER camp_membership_reconciliation_run_terminal
            AFTER UPDATE OF status ON agent_run
            WHEN OLD.status IN ('queued', 'running', 'waiting')
             AND NEW.status IN ('succeeded', 'failed', 'cancelled')
             AND EXISTS(
                 SELECT 1 FROM camp_membership_reconciliation_run
                 WHERE agent_run_id = NEW.id AND settled_at IS NULL
             )
            BEGIN
                UPDATE camp_membership_reconciliation_run
                SET settled_at = COALESCE(NEW.ended_at, NEW.updated_at)
                WHERE agent_run_id = NEW.id AND settled_at IS NULL;

                UPDATE camp_membership_reconciliation
                SET settled_run_count = (
                        SELECT COUNT(*)
                        FROM camp_membership_reconciliation_run
                        WHERE reconciliation_id = camp_membership_reconciliation.id
                          AND settled_at IS NOT NULL
                    ),
                    status = CASE WHEN NOT EXISTS(
                        SELECT 1
                        FROM camp_membership_reconciliation_run
                        WHERE reconciliation_id = camp_membership_reconciliation.id
                          AND settled_at IS NULL
                    ) THEN 'completed' ELSE 'reconciling' END,
                    completed_at = CASE WHEN NOT EXISTS(
                        SELECT 1
                        FROM camp_membership_reconciliation_run
                        WHERE reconciliation_id = camp_membership_reconciliation.id
                          AND settled_at IS NULL
                    ) THEN COALESCE(NEW.ended_at, NEW.updated_at) ELSE NULL END,
                    updated_at = COALESCE(NEW.ended_at, NEW.updated_at)
                WHERE id IN (
                    SELECT reconciliation_id
                    FROM camp_membership_reconciliation_run
                    WHERE agent_run_id = NEW.id
                );
            END;

            UPDATE rovai_data_contract
            SET contract_version = 'v1.23', projection_schema_version = 64,
                reset_reason = NULL, updated_at = datetime('now')
            WHERE singleton = 1;

            INSERT INTO schema_migration(version, applied_at)
            VALUES (110, datetime('now'));
            "#,
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_message_delivery_zero_attempt_cancellation_v111(&mut self) -> Result<()> {
        self.connection
            .execute_batch("PRAGMA foreign_keys = OFF;")?;
        let migration_result = (|| -> Result<()> {
            let transaction = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            let current_schema: String = transaction.query_row(
                "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'message_delivery'",
                [],
                |row| row.get(0),
            )?;
            let renamed_schema = if current_schema.contains("CREATE TABLE \"message_delivery\"") {
                current_schema.replacen(
                    "CREATE TABLE \"message_delivery\"",
                    "CREATE TABLE message_delivery_v111",
                    1,
                )
            } else {
                current_schema.replacen(
                    "CREATE TABLE message_delivery",
                    "CREATE TABLE message_delivery_v111",
                    1,
                )
            };
            let interrupted_terminal_branch =
                "OR (status = 'interrupted_before_dispatch' AND dispatch_attempt_count = 0)";
            let expanded_terminal_branches = r#"OR (status = 'cancelled' AND dispatch_attempt_count = 0
                        AND dispatch_phase = 'terminal')
                    OR (status = 'interrupted_before_dispatch' AND dispatch_attempt_count = 0)"#;
            let delivery_v111 = renamed_schema
                .replace(
                    "REFERENCES message_delivery(id)",
                    "REFERENCES message_delivery_v111(id)",
                )
                .replacen(interrupted_terminal_branch, expanded_terminal_branches, 1);
            if !delivery_v111.contains("CREATE TABLE message_delivery_v111")
                || !delivery_v111.contains(expanded_terminal_branches)
            {
                anyhow::bail!(
                    "v111 could not admit zero-attempt terminal Message Delivery cancellation"
                );
            }
            let delivery_columns = table_columns(&transaction, "message_delivery")?
                .into_iter()
                .map(|column| format!("\"{}\"", column.replace('"', "\"\"")))
                .collect::<Vec<_>>()
                .join(", ");
            let dependent_schema = {
                let mut statement = transaction.prepare(
                    r#"
                    SELECT sql
                    FROM sqlite_master
                    WHERE tbl_name = 'message_delivery'
                      AND type IN ('index', 'trigger')
                      AND sql IS NOT NULL
                    ORDER BY CASE type WHEN 'index' THEN 0 ELSE 1 END, name
                    "#,
                )?;
                statement
                    .query_map([], |row| row.get::<_, String>(0))?
                    .collect::<rusqlite::Result<Vec<_>>>()?
            };

            transaction.execute_batch(&delivery_v111)?;
            transaction.execute_batch(&format!(
                "INSERT INTO message_delivery_v111({delivery_columns}) \
                 SELECT {delivery_columns} FROM message_delivery;\n\
                 DROP TABLE message_delivery;\n\
                 ALTER TABLE message_delivery_v111 RENAME TO message_delivery;"
            ))?;
            for schema in dependent_schema {
                transaction.execute_batch(&schema)?;
            }
            transaction.execute_batch(
                r#"
                UPDATE rovai_data_contract
                SET contract_version = 'v1.24', projection_schema_version = 65,
                    reset_reason = NULL, updated_at = datetime('now')
                WHERE singleton = 1;

                INSERT INTO schema_migration(version, applied_at)
                VALUES (111, datetime('now'));
                "#,
            )?;
            validate_migration_foreign_keys(&transaction, &["message_delivery"])?;
            transaction.commit()?;
            Ok(())
        })();
        let foreign_keys_result = self.connection.execute_batch("PRAGMA foreign_keys = ON;");
        migration_result?;
        foreign_keys_result?;
        Ok(())
    }

    pub(super) fn migrate_managed_attachment_v2_v112(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        transaction.execute_batch(
            r#"
            ALTER TABLE camp ADD COLUMN attachment_revision INTEGER NOT NULL DEFAULT 0
                CHECK(attachment_revision >= 0);

            CREATE UNIQUE INDEX camp_message_camp_identity_unique
                ON camp_message(camp_id, id);

            CREATE TABLE managed_attachment (
                camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
                id TEXT NOT NULL UNIQUE,
                kind TEXT NOT NULL CHECK(kind IN ('file', 'directory')),
                root_relative_payload_path TEXT NOT NULL UNIQUE,
                media_type TEXT NOT NULL,
                byte_size INTEGER NOT NULL CHECK(byte_size >= 0),
                file_count INTEGER NOT NULL CHECK(file_count >= 0),
                directory_count INTEGER NOT NULL CHECK(directory_count >= 0),
                node_count INTEGER NOT NULL CHECK(node_count >= 1),
                content_digest TEXT NOT NULL,
                preview_kind TEXT NOT NULL CHECK(preview_kind IN ('image', 'none')),
                origin TEXT NOT NULL CHECK(origin IN (
                    'composer', 'agent_workspace', 'legacy_reingest'
                )),
                state TEXT NOT NULL CHECK(state IN (
                    'available', 'missing', 'corrupted', 'pending_delete'
                )),
                safe_reason_code TEXT,
                available_revision INTEGER NOT NULL CHECK(available_revision >= 1),
                created_by_type TEXT NOT NULL CHECK(created_by_type IN (
                    'user', 'agent', 'system'
                )),
                created_by_id TEXT NOT NULL,
                created_at TEXT NOT NULL,
                PRIMARY KEY(camp_id, id),
                CHECK(
                    (state = 'available' AND safe_reason_code IS NULL)
                    OR (state <> 'available' AND safe_reason_code IS NOT NULL)
                )
            );
            CREATE INDEX managed_attachment_camp_revision_idx
                ON managed_attachment(camp_id, available_revision, id);
            CREATE INDEX managed_attachment_gc_idx
                ON managed_attachment(state, camp_id, id)
                WHERE state = 'pending_delete';

            CREATE TABLE camp_message_attachment_ref (
                camp_id TEXT NOT NULL,
                camp_message_id TEXT NOT NULL,
                ordinal INTEGER NOT NULL CHECK(ordinal >= 0),
                attachment_id TEXT NOT NULL,
                display_name_snapshot TEXT NOT NULL,
                created_at TEXT NOT NULL,
                PRIMARY KEY(camp_id, camp_message_id, ordinal),
                UNIQUE(camp_message_id, attachment_id),
                FOREIGN KEY(camp_id, camp_message_id)
                    REFERENCES camp_message(camp_id, id) ON DELETE CASCADE,
                FOREIGN KEY(camp_id, attachment_id)
                    REFERENCES managed_attachment(camp_id, id)
            );
            CREATE INDEX camp_message_attachment_ref_attachment_idx
                ON camp_message_attachment_ref(camp_id, attachment_id, camp_message_id);

            CREATE TABLE managed_attachment_ingest_intent (
                id TEXT PRIMARY KEY,
                camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
                command_id TEXT NOT NULL,
                source_kind TEXT NOT NULL CHECK(source_kind IN ('composer', 'agent_workspace')),
                draft_revision INTEGER CHECK(draft_revision IS NULL OR draft_revision >= 0),
                state TEXT NOT NULL CHECK(state IN ('pending', 'committed', 'abandoned')),
                reserved_bytes INTEGER NOT NULL CHECK(reserved_bytes >= 0),
                plan_json TEXT NOT NULL CHECK(json_valid(plan_json)),
                cleanup_state TEXT NOT NULL CHECK(cleanup_state IN (
                    'none', 'pending', 'completed'
                )),
                committed_camp_message_id TEXT REFERENCES camp_message(id),
                failure_code TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                promoted_at TEXT,
                completed_at TEXT,
                UNIQUE(camp_id, command_id, source_kind),
                CHECK(
                    (state = 'pending' AND committed_camp_message_id IS NULL
                     AND completed_at IS NULL)
                    OR (state = 'committed' AND committed_camp_message_id IS NOT NULL
                        AND completed_at IS NOT NULL)
                    OR (state = 'abandoned' AND committed_camp_message_id IS NULL
                        AND completed_at IS NOT NULL)
                )
            );
            CREATE INDEX managed_attachment_ingest_recovery_idx
                ON managed_attachment_ingest_intent(state, cleanup_state, created_at);

            CREATE TRIGGER managed_attachment_identity_immutable
            BEFORE UPDATE ON managed_attachment
            WHEN OLD.camp_id <> NEW.camp_id
              OR OLD.id <> NEW.id
              OR OLD.kind <> NEW.kind
              OR OLD.root_relative_payload_path <> NEW.root_relative_payload_path
              OR OLD.media_type <> NEW.media_type
              OR OLD.byte_size <> NEW.byte_size
              OR OLD.file_count <> NEW.file_count
              OR OLD.directory_count <> NEW.directory_count
              OR OLD.node_count <> NEW.node_count
              OR OLD.content_digest <> NEW.content_digest
              OR OLD.preview_kind <> NEW.preview_kind
              OR OLD.origin <> NEW.origin
              OR OLD.available_revision <> NEW.available_revision
              OR OLD.created_by_type <> NEW.created_by_type
              OR OLD.created_by_id <> NEW.created_by_id
              OR OLD.created_at <> NEW.created_at
            BEGIN
                SELECT RAISE(ABORT, 'managed_attachment immutable identity changed');
            END;

            UPDATE rovai_data_contract
            SET contract_version = 'v1.25', projection_schema_version = 66,
                reset_reason = NULL, updated_at = datetime('now')
            WHERE singleton = 1;

            INSERT INTO schema_migration(version, applied_at)
            VALUES (112, datetime('now'));
            "#,
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_planned_shutdown_protocol_v3_v113(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        migrate_planned_shutdown_protocol_v3_schema(&transaction)?;
        transaction.execute_batch(
            r#"
            INSERT INTO schema_migration(version, applied_at)
            VALUES (113, datetime('now'));
            "#,
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_command_diff_projection_v114(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        transaction.execute_batch(
            r#"
            ALTER TABLE canonical_runtime_activity
                ADD COLUMN diff_projection_json TEXT;

            UPDATE rovai_data_contract
            SET contract_version = 'v1.26', projection_schema_version = 67,
                reset_reason = NULL, updated_at = datetime('now')
            WHERE singleton = 1;

            INSERT INTO schema_migration(version, applied_at)
            VALUES (114, datetime('now'));
            "#,
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_agent_run_file_changes_v115(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        transaction.execute_batch(
            r#"
            CREATE TABLE agent_run_file_change_projection (
                agent_run_id TEXT NOT NULL REFERENCES agent_run(id) ON DELETE CASCADE,
                execution_epoch INTEGER NOT NULL CHECK(execution_epoch >= 1),
                schema_version INTEGER NOT NULL CHECK(schema_version >= 1),
                status TEXT NOT NULL CHECK(status IN ('complete', 'no_changes')),
                file_count INTEGER NOT NULL CHECK(file_count >= 0),
                operation_count INTEGER NOT NULL CHECK(operation_count >= 0),
                additions INTEGER CHECK(additions IS NULL OR additions >= 0),
                deletions INTEGER CHECK(deletions IS NULL OR deletions >= 0),
                files_summary_json TEXT NOT NULL,
                details_blob_id TEXT REFERENCES managed_blob(id),
                source_evidence_ids_json TEXT NOT NULL,
                completed_at TEXT NOT NULL,
                created_at TEXT NOT NULL,
                PRIMARY KEY(agent_run_id, execution_epoch),
                CHECK (
                    (status = 'complete' AND file_count > 0 AND operation_count > 0
                        AND details_blob_id IS NOT NULL)
                    OR
                    (status = 'no_changes' AND file_count = 0 AND operation_count = 0
                        AND additions IS NULL AND deletions IS NULL
                        AND details_blob_id IS NULL)
                )
            );
            CREATE INDEX agent_run_file_change_projection_completed_idx
                ON agent_run_file_change_projection(completed_at, agent_run_id, execution_epoch);

            UPDATE rovai_data_contract
            SET contract_version = 'v1.28', projection_schema_version = 69,
                reset_reason = NULL, updated_at = datetime('now')
            WHERE singleton = 1;

            INSERT INTO schema_migration(version, applied_at)
            VALUES (115, datetime('now'));
            "#,
        )?;
        transaction.commit()?;
        Ok(())
    }
}

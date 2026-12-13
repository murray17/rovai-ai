use super::*;

impl Database {
    pub(super) fn migrate_runtime_images_v133(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let marker = transaction.query_row(
            "SELECT contract_version, projection_schema_version, classifier_version
             FROM rovai_data_contract WHERE singleton=1",
            [],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, i64>(1)?,
                    row.get::<_, String>(2)?,
                ))
            },
        )?;
        if marker.0 != V133_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            || marker.1 != V133_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
            || !load_receipts(&transaction)?.admits(&marker.0, marker.1, &marker.2)
        {
            anyhow::bail!("Runtime images migration requires the exact preceding data contract");
        }
        transaction.execute_batch(
            "CREATE TABLE agent_run_image (
                id TEXT PRIMARY KEY,
                agent_run_id TEXT NOT NULL REFERENCES agent_run(id) ON DELETE CASCADE,
                execution_epoch INTEGER NOT NULL,
                tool_call_id TEXT NOT NULL,
                source_key TEXT NOT NULL,
                source_path TEXT,
                content_blob_id TEXT REFERENCES managed_blob(id),
                display_name TEXT NOT NULL,
                media_type TEXT NOT NULL,
                byte_size INTEGER NOT NULL CHECK(byte_size > 0 AND byte_size <= 20971530),
                ordinal INTEGER NOT NULL CHECK(ordinal >= 0),
                created_at TEXT NOT NULL,
                CHECK((source_path IS NOT NULL) != (content_blob_id IS NOT NULL)),
                UNIQUE(agent_run_id, execution_epoch, tool_call_id, source_key)
             );
             CREATE INDEX agent_run_image_run_idx ON agent_run_image(agent_run_id, execution_epoch, ordinal);
             CREATE INDEX agent_run_image_blob_idx ON agent_run_image(content_blob_id)
                WHERE content_blob_id IS NOT NULL;",
        )?;
        transaction.execute(
            "UPDATE rovai_data_contract SET contract_version=?1, projection_schema_version=?2,
             updated_at=datetime('now') WHERE singleton=1",
            params![
                V134_MIGRATION_SOURCE_DATA_CONTRACT_VERSION,
                V134_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
            ],
        )?;
        transaction.execute(
            "INSERT INTO schema_migration(version, applied_at) VALUES(133, datetime('now'))",
            [],
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_cancellation_settlement_v134(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let (contract, schema, classifier): (String, i64, String) = transaction.query_row(
            "SELECT contract_version, projection_schema_version, classifier_version FROM rovai_data_contract WHERE singleton = 1",
            [],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )?;
        if contract != V134_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            || schema != V134_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
            || !load_receipts(&transaction)?.admits(&contract, schema, &classifier)
        {
            anyhow::bail!("Cancellation migration requires the exact preceding data contract");
        }
        transaction.execute_batch(
            "ALTER TABLE runtime_input_delivery ADD COLUMN dispatch_started_at TEXT;
             ALTER TABLE channel_delivery ADD COLUMN retry_suppression_json TEXT;
             CREATE INDEX agent_run_pending_cleanup_idx ON agent_run(cancel_requested_at, id)
               WHERE cancel_requested_at IS NOT NULL AND cancel_acknowledged_at IS NULL;
             CREATE INDEX runtime_input_prepared_idx ON runtime_input_delivery(agent_run_id)
               WHERE status = 'prepared';
             UPDATE runtime_input_delivery
             SET status = 'delivery_unknown', last_error = 'legacy_dispatch_boundary_unknown'
             WHERE status = 'prepared' AND EXISTS (
                 SELECT 1 FROM agent_run WHERE id = runtime_input_delivery.agent_run_id
                   AND status IN ('queued','running','waiting'));",
        )?;
        transaction.execute(
            "UPDATE rovai_data_contract SET contract_version = ?1, projection_schema_version = ?2, updated_at = datetime('now') WHERE singleton = 1",
            params![
                V135_MIGRATION_SOURCE_DATA_CONTRACT_VERSION,
                V135_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
            ],
        )?;
        transaction.execute(
            "INSERT INTO schema_migration(version, applied_at) VALUES(134, datetime('now'))",
            [],
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_pi_runtime_v135(&mut self) -> Result<()> {
        self.connection
            .execute_batch("PRAGMA foreign_keys = OFF;")?;
        let migration_result = (|| -> Result<()> {
            let transaction = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            let (contract, schema, classifier): (String, i64, String) = transaction.query_row(
                "SELECT contract_version, projection_schema_version, classifier_version
                 FROM rovai_data_contract WHERE singleton = 1",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )?;
            if contract != V135_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
                || schema != V135_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
                || !load_receipts(&transaction)?.admits(&contract, schema, &classifier)
            {
                anyhow::bail!("Pi Runtime migration requires the exact preceding data contract");
            }

            // Rebuild from the installed v1.44 table definitions rather than copying
            // stale historical DDL. Every replacement is exact and fails closed when
            // the admitted source shape does not contain the expected closed set.

            let adapter_binding_trigger: String = transaction.query_row(
                "SELECT sql FROM sqlite_master WHERE type = 'trigger'
                 AND name = 'adapter_installation_fast_binding_update'",
                [],
                |row| row.get(0),
            )?;
            transaction.execute_batch("DROP TRIGGER adapter_installation_fast_binding_update;")?;
            expand_closed_set(
                &transaction,
                "adapter_installation",
                "'grok-build'",
                "'grok-build', 'pi'",
            )?;
            expand_closed_set(
                &transaction,
                "agent_profile",
                "'grok-build'",
                "'grok-build', 'pi'",
            )?;
            transaction.execute_batch(&adapter_binding_trigger)?;
            expand_closed_set(
                &transaction,
                "skill_group_assignment",
                "'grok'",
                "'grok', 'pi'",
            )?;
            expand_closed_set(
                &transaction,
                "skill_projection_observation",
                "'grok'",
                "'grok', 'pi'",
            )?;
            expand_closed_set(
                &transaction,
                "native_session_bootstrap_evidence",
                "'native_append', 'first_payload'",
                "'native_append', 'first_payload', 'managed_system_prompt'",
            )?;

            transaction.execute_batch(
                r#"
                CREATE UNIQUE INDEX runtime_input_delivery_pi_binding_unique
                    ON runtime_input_delivery(
                        id, agent_run_id, execution_epoch,
                        native_binding_id, native_binding_generation
                    );

                CREATE TABLE pi_managed_input_receipt (
                    id TEXT PRIMARY KEY,
                    runtime_input_delivery_id TEXT NOT NULL UNIQUE,
                    agent_run_id TEXT NOT NULL,
                    execution_epoch INTEGER NOT NULL CHECK(execution_epoch >= 1),
                    native_binding_id TEXT NOT NULL,
                    native_binding_generation INTEGER NOT NULL
                        CHECK(native_binding_generation >= 1),
                    native_session_id TEXT NOT NULL CHECK(length(trim(native_session_id)) > 0),
                    native_prompt_id TEXT NOT NULL CHECK(length(trim(native_prompt_id)) > 0),
                    receipt_version INTEGER NOT NULL CHECK(receipt_version = 1),
                    receipt_json TEXT NOT NULL
                        CHECK(json_valid(receipt_json) AND json_type(receipt_json) = 'object'),
                    receipt_digest TEXT NOT NULL CHECK(
                        length(receipt_digest) = 64
                        AND receipt_digest NOT GLOB '*[^0-9a-f]*'
                    ),
                    commit_nonce TEXT NOT NULL CHECK(
                        length(commit_nonce) = 64
                        AND commit_nonce NOT GLOB '*[^0-9a-f]*'
                    ),
                    committed_at TEXT NOT NULL,
                    FOREIGN KEY(
                        runtime_input_delivery_id, agent_run_id, execution_epoch,
                        native_binding_id, native_binding_generation
                    ) REFERENCES runtime_input_delivery(
                        id, agent_run_id, execution_epoch,
                        native_binding_id, native_binding_generation
                    ) ON DELETE CASCADE
                );
                CREATE INDEX pi_managed_input_receipt_run_idx
                    ON pi_managed_input_receipt(agent_run_id, execution_epoch);

                CREATE TRIGGER pi_managed_input_receipt_insert_guard
                BEFORE INSERT ON pi_managed_input_receipt
                WHEN NOT EXISTS(
                    SELECT 1
                    FROM runtime_input_delivery AS delivery
                    JOIN context_manifest AS manifest
                      ON manifest.id = delivery.context_manifest_id
                    JOIN native_session_bootstrap_evidence AS bootstrap
                      ON bootstrap.id = manifest.bootstrap_evidence_id
                    WHERE delivery.id = NEW.runtime_input_delivery_id
                      AND delivery.agent_run_id = NEW.agent_run_id
                      AND delivery.execution_epoch = NEW.execution_epoch
                      AND delivery.native_binding_id = NEW.native_binding_id
                      AND delivery.native_binding_generation = NEW.native_binding_generation
                      AND delivery.status IN ('prepared', 'delivery_unknown')
                      AND delivery.dispatch_started_at IS NOT NULL
                      AND bootstrap.native_binding_id = delivery.native_binding_id
                      AND bootstrap.native_binding_generation = delivery.native_binding_generation
                      AND bootstrap.delivery_mode = 'managed_system_prompt'
                )
                BEGIN
                    SELECT RAISE(ABORT, 'invalid Pi managed input receipt target');
                END;

                CREATE TRIGGER pi_managed_input_receipt_update_guard
                BEFORE UPDATE ON pi_managed_input_receipt
                BEGIN
                    SELECT RAISE(ABORT, 'Pi managed input receipt is immutable');
                END;

                CREATE TRIGGER pi_managed_input_receipt_delete_guard
                BEFORE DELETE ON pi_managed_input_receipt
                WHEN EXISTS(
                    SELECT 1 FROM runtime_input_delivery AS delivery
                    WHERE delivery.id = OLD.runtime_input_delivery_id
                )
                BEGIN
                    SELECT RAISE(ABORT, 'Pi managed input receipt is immutable');
                END;

                CREATE TRIGGER pi_managed_input_acceptance_update_guard
                BEFORE UPDATE OF status ON runtime_input_delivery
                WHEN NEW.status = 'accepted'
                  AND EXISTS(
                      SELECT 1
                      FROM context_manifest AS manifest
                      JOIN native_session_bootstrap_evidence AS bootstrap
                        ON bootstrap.id = manifest.bootstrap_evidence_id
                      WHERE manifest.id = NEW.context_manifest_id
                        AND bootstrap.delivery_mode = 'managed_system_prompt'
                  )
                  AND NOT EXISTS(
                      SELECT 1 FROM pi_managed_input_receipt AS receipt
                      WHERE receipt.runtime_input_delivery_id = NEW.id
                        AND receipt.agent_run_id = NEW.agent_run_id
                        AND receipt.execution_epoch = NEW.execution_epoch
                        AND receipt.native_binding_id = NEW.native_binding_id
                        AND receipt.native_binding_generation = NEW.native_binding_generation
                        AND receipt.receipt_version = 1
                  )
                BEGIN
                    SELECT RAISE(ABORT, 'Pi managed input receipt is required');
                END;
                "#,
            )?;
            transaction.execute(
                "UPDATE rovai_data_contract
                 SET contract_version = ?1, projection_schema_version = ?2,
                     updated_at = datetime('now') WHERE singleton = 1",
                params![
                    V136_MIGRATION_SOURCE_DATA_CONTRACT_VERSION,
                    V136_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
                ],
            )?;
            transaction.execute(
                "INSERT INTO schema_migration(version, applied_at) VALUES(135, datetime('now'))",
                [],
            )?;
            transaction.commit()?;
            Ok(())
        })();
        let foreign_keys_result = self.connection.execute_batch("PRAGMA foreign_keys = ON;");
        migration_result?;
        foreign_keys_result?;
        if let Some((table, row_id)) = self
            .connection
            .query_row("PRAGMA foreign_key_check", [], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
            })
            .optional()?
        {
            anyhow::bail!("v135 migration left a foreign-key violation in {table} row {row_id}");
        }
        Ok(())
    }

    pub(super) fn migrate_pi_native_capabilities_v136(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let (contract, schema, classifier): (String, i64, String) = transaction.query_row(
            "SELECT contract_version, projection_schema_version, classifier_version
             FROM rovai_data_contract WHERE singleton = 1",
            [],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )?;
        if contract != V136_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            || schema != V136_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
            || !load_receipts(&transaction)?.admits(&contract, schema, &classifier)
            || !pi_runtime_v135_schema_matches(&transaction)?
        {
            anyhow::bail!(
                "Pi native-capabilities migration requires the exact v1.45/schema 86 source"
            );
        }

        transaction.execute_batch(
            r#"
            DROP TRIGGER pi_managed_input_acceptance_update_guard;
            DROP TRIGGER pi_managed_input_receipt_delete_guard;
            DROP TRIGGER pi_managed_input_receipt_update_guard;
            DROP TRIGGER pi_managed_input_receipt_insert_guard;
            DROP INDEX pi_managed_input_receipt_run_idx;

            ALTER TABLE pi_managed_input_receipt RENAME TO pi_managed_input_receipt_v135;

            CREATE TABLE pi_managed_input_receipt (
                id TEXT PRIMARY KEY,
                runtime_input_delivery_id TEXT NOT NULL UNIQUE,
                agent_run_id TEXT NOT NULL,
                execution_epoch INTEGER NOT NULL CHECK(execution_epoch >= 1),
                native_binding_id TEXT NOT NULL,
                native_binding_generation INTEGER NOT NULL
                    CHECK(native_binding_generation >= 1),
                native_session_id TEXT NOT NULL CHECK(length(trim(native_session_id)) > 0),
                native_prompt_id TEXT NOT NULL CHECK(length(trim(native_prompt_id)) > 0),
                receipt_version INTEGER NOT NULL CHECK(receipt_version IN (1, 2)),
                receipt_json TEXT NOT NULL
                    CHECK(json_valid(receipt_json) AND json_type(receipt_json) = 'object'),
                receipt_digest TEXT NOT NULL CHECK(
                    length(receipt_digest) = 64
                    AND receipt_digest NOT GLOB '*[^0-9a-f]*'
                ),
                commit_nonce TEXT NOT NULL CHECK(
                    length(commit_nonce) = 64
                    AND commit_nonce NOT GLOB '*[^0-9a-f]*'
                ),
                committed_at TEXT NOT NULL,
                FOREIGN KEY(
                    runtime_input_delivery_id, agent_run_id, execution_epoch,
                    native_binding_id, native_binding_generation
                ) REFERENCES runtime_input_delivery(
                    id, agent_run_id, execution_epoch,
                    native_binding_id, native_binding_generation
                ) ON DELETE CASCADE
            );

            INSERT INTO pi_managed_input_receipt(
                id, runtime_input_delivery_id, agent_run_id, execution_epoch,
                native_binding_id, native_binding_generation, native_session_id,
                native_prompt_id, receipt_version, receipt_json, receipt_digest,
                commit_nonce, committed_at
            )
            SELECT id, runtime_input_delivery_id, agent_run_id, execution_epoch,
                   native_binding_id, native_binding_generation, native_session_id,
                   native_prompt_id, receipt_version, receipt_json, receipt_digest,
                   commit_nonce, committed_at
            FROM pi_managed_input_receipt_v135;
            DROP TABLE pi_managed_input_receipt_v135;

            CREATE INDEX pi_managed_input_receipt_run_idx
                ON pi_managed_input_receipt(agent_run_id, execution_epoch);

            CREATE TRIGGER pi_managed_input_receipt_insert_guard
            BEFORE INSERT ON pi_managed_input_receipt
            WHEN NOT EXISTS(
                SELECT 1
                FROM runtime_input_delivery AS delivery
                JOIN context_manifest AS manifest
                  ON manifest.id = delivery.context_manifest_id
                JOIN native_session_bootstrap_evidence AS bootstrap
                  ON bootstrap.id = manifest.bootstrap_evidence_id
                WHERE delivery.id = NEW.runtime_input_delivery_id
                  AND delivery.agent_run_id = NEW.agent_run_id
                  AND delivery.execution_epoch = NEW.execution_epoch
                  AND delivery.native_binding_id = NEW.native_binding_id
                  AND delivery.native_binding_generation = NEW.native_binding_generation
                  AND delivery.status IN ('prepared', 'delivery_unknown')
                  AND delivery.dispatch_started_at IS NOT NULL
                  AND bootstrap.native_binding_id = delivery.native_binding_id
                  AND bootstrap.native_binding_generation = delivery.native_binding_generation
                  AND bootstrap.delivery_mode = 'managed_system_prompt'
            )
            BEGIN
                SELECT RAISE(ABORT, 'invalid Pi managed input receipt target');
            END;

            CREATE TRIGGER pi_managed_input_receipt_update_guard
            BEFORE UPDATE ON pi_managed_input_receipt
            BEGIN
                SELECT RAISE(ABORT, 'Pi managed input receipt is immutable');
            END;

            CREATE TRIGGER pi_managed_input_receipt_delete_guard
            BEFORE DELETE ON pi_managed_input_receipt
            WHEN EXISTS(
                SELECT 1 FROM runtime_input_delivery AS delivery
                WHERE delivery.id = OLD.runtime_input_delivery_id
            )
            BEGIN
                SELECT RAISE(ABORT, 'Pi managed input receipt is immutable');
            END;

            CREATE TRIGGER pi_managed_input_acceptance_update_guard
            BEFORE UPDATE OF status ON runtime_input_delivery
            WHEN NEW.status = 'accepted'
              AND EXISTS(
                  SELECT 1
                  FROM context_manifest AS manifest
                  JOIN native_session_bootstrap_evidence AS bootstrap
                    ON bootstrap.id = manifest.bootstrap_evidence_id
                  WHERE manifest.id = NEW.context_manifest_id
                    AND bootstrap.delivery_mode = 'managed_system_prompt'
              )
              AND NOT EXISTS(
                  SELECT 1 FROM pi_managed_input_receipt AS receipt
                  WHERE receipt.runtime_input_delivery_id = NEW.id
                    AND receipt.agent_run_id = NEW.agent_run_id
                    AND receipt.execution_epoch = NEW.execution_epoch
                    AND receipt.native_binding_id = NEW.native_binding_id
                    AND receipt.native_binding_generation = NEW.native_binding_generation
                    AND receipt.receipt_version IN (1, 2)
              )
            BEGIN
                SELECT RAISE(ABORT, 'Pi managed input receipt is required');
            END;

            CREATE TABLE pi_runtime_prompt_transform (
                id TEXT PRIMARY KEY,
                runtime_input_delivery_id TEXT NOT NULL UNIQUE
                    REFERENCES runtime_input_delivery(id) ON DELETE CASCADE,
                transform_version INTEGER NOT NULL CHECK(transform_version = 1),
                transform_json TEXT NOT NULL
                    CHECK(json_valid(transform_json) AND json_type(transform_json) = 'object'),
                original_payload_digest TEXT NOT NULL CHECK(length(original_payload_digest) = 64),
                runtime_payload_digest TEXT NOT NULL CHECK(length(runtime_payload_digest) = 64),
                runtime_payload_blob_id TEXT NOT NULL
                    REFERENCES managed_blob(id),
                source_path TEXT,
                source_content_blob_id TEXT REFERENCES managed_blob(id),
                expanded_content_blob_id TEXT REFERENCES managed_blob(id),
                image_count INTEGER NOT NULL CHECK(image_count >= 0),
                image_set_digest TEXT NOT NULL CHECK(length(image_set_digest) = 64),
                created_at TEXT NOT NULL
            );

            CREATE TABLE pi_prompt_image_evidence (
                id TEXT PRIMARY KEY,
                runtime_input_delivery_id TEXT NOT NULL
                    REFERENCES runtime_input_delivery(id) ON DELETE CASCADE,
                image_index INTEGER NOT NULL CHECK(image_index >= 0),
                mime_type TEXT NOT NULL CHECK(mime_type IN (
                    'image/png', 'image/jpeg', 'image/gif', 'image/webp'
                )),
                content_digest TEXT NOT NULL CHECK(length(content_digest) = 64),
                byte_length INTEGER NOT NULL CHECK(byte_length > 0),
                evidence_version INTEGER NOT NULL CHECK(evidence_version = 1),
                created_at TEXT NOT NULL,
                UNIQUE(runtime_input_delivery_id, image_index)
            );
            "#,
        )?;

        transaction.execute(
            "UPDATE agent_profile
             SET default_permission_config_json =
                 json_set(default_permission_config_json, '$.values.approval_mode', 'partial_managed')
             WHERE selected_runtime_adapter_kind = 'pi'
               AND json_valid(default_permission_config_json)
               AND json_extract(default_permission_config_json, '$.values.approval_mode') = 'managed'",
            [],
        )?;
        transaction.execute(
            "UPDATE agent_run
             SET runtime_permission_config_json =
                     json_set(runtime_permission_config_json, '$.values.approval_mode', 'partial_managed'),
                 effective_config_json =
                     json_set(effective_config_json, '$.runtime.permissions.values.approval_mode', 'partial_managed')
             WHERE runtime_adapter_kind = 'pi'
               AND json_valid(runtime_permission_config_json)
               AND json_valid(effective_config_json)
               AND json_extract(runtime_permission_config_json, '$.values.approval_mode') = 'managed'",
            [],
        )?;
        transaction.execute(
            "UPDATE rovai_data_contract
             SET contract_version = ?1, projection_schema_version = ?2,
                 updated_at = datetime('now') WHERE singleton = 1",
            params![
                V137_MIGRATION_SOURCE_DATA_CONTRACT_VERSION,
                V137_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
            ],
        )?;
        transaction.execute(
            "INSERT INTO schema_migration(version, applied_at) VALUES(136, datetime('now'))",
            [],
        )?;
        transaction.commit()?;
        if let Some((table, row_id)) = self
            .connection
            .query_row("PRAGMA foreign_key_check", [], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
            })
            .optional()?
        {
            anyhow::bail!("v136 migration left a foreign-key violation in {table} row {row_id}");
        }
        Ok(())
    }

    pub(super) fn migrate_source_path_user_attachments_v137(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let (contract, schema, classifier): (String, i64, String) = transaction.query_row(
            "SELECT contract_version, projection_schema_version, classifier_version
             FROM rovai_data_contract WHERE singleton = 1",
            [],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )?;
        if contract != V137_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            || schema != V137_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
            || !load_receipts(&transaction)?.admits(&contract, schema, &classifier)
        {
            anyhow::bail!(
                "Source-path User Attachment migration requires the exact preceding data contract"
            );
        }
        transaction.execute_batch(
            r#"
            ALTER TABLE camp_composer_draft
                ADD COLUMN source_attachments_json TEXT NOT NULL DEFAULT '[]'
                CHECK(json_valid(source_attachments_json)
                    AND json_type(source_attachments_json) = 'array');
            ALTER TABLE pending_camp_input
                ADD COLUMN source_attachments_json TEXT NOT NULL DEFAULT '[]'
                CHECK(json_valid(source_attachments_json)
                    AND json_type(source_attachments_json) = 'array');
            ALTER TABLE pending_input_edit_session
                ADD COLUMN working_source_attachments_json TEXT NOT NULL DEFAULT '[]'
                CHECK(json_valid(working_source_attachments_json)
                    AND json_type(working_source_attachments_json) = 'array');
            ALTER TABLE camp_message
                ADD COLUMN source_attachments_json TEXT NOT NULL DEFAULT '[]'
                CHECK(json_valid(source_attachments_json)
                    AND json_type(source_attachments_json) = 'array');

            UPDATE rovai_data_contract
            SET contract_version = 'v1.47', projection_schema_version = 88,
                updated_at = datetime('now')
            WHERE singleton = 1;

            INSERT INTO schema_migration(version, applied_at)
            VALUES(137, datetime('now'));
            "#,
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_pi_native_input_v138(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let (contract, schema, classifier): (String, i64, String) = transaction.query_row(
            "SELECT contract_version, projection_schema_version, classifier_version
             FROM rovai_data_contract WHERE singleton = 1",
            [],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )?;
        if contract != V138_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            || schema != V138_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
            || !load_receipts(&transaction)?.admits(&contract, schema, &classifier)
            || !pi_runtime_v136_schema_matches(&transaction)?
            || !source_attachment_v137_schema_matches(&transaction)?
        {
            anyhow::bail!("Pi native-input migration requires the exact v1.47/schema 88 source");
        }
        transaction.execute_batch(
            r#"
            ALTER TABLE pi_prompt_image_evidence
                RENAME TO pi_prompt_image_evidence_v137;

            CREATE TABLE pi_prompt_image_evidence (
                id TEXT PRIMARY KEY,
                runtime_input_delivery_id TEXT NOT NULL
                    REFERENCES runtime_input_delivery(id) ON DELETE CASCADE,
                image_index INTEGER NOT NULL CHECK(image_index >= 0),
                mime_type TEXT NOT NULL CHECK(mime_type IN (
                    'image/png', 'image/jpeg', 'image/gif', 'image/webp'
                )),
                content_digest TEXT NOT NULL CHECK(length(content_digest) = 64),
                byte_length INTEGER NOT NULL CHECK(byte_length > 0),
                evidence_version INTEGER NOT NULL CHECK(evidence_version = 2),
                created_at TEXT NOT NULL,
                UNIQUE(runtime_input_delivery_id, image_index)
            );

            INSERT INTO pi_prompt_image_evidence(
                id, runtime_input_delivery_id, image_index, mime_type,
                content_digest, byte_length, evidence_version, created_at
            )
            SELECT id, runtime_input_delivery_id, image_index, mime_type,
                   content_digest, byte_length, 2, created_at
            FROM pi_prompt_image_evidence_v137;

            DROP TABLE pi_prompt_image_evidence_v137;
            DROP TABLE pi_runtime_prompt_transform;

            UPDATE rovai_data_contract
            SET contract_version = 'v1.48', projection_schema_version = 89,
                updated_at = datetime('now')
            WHERE singleton = 1;

            INSERT INTO schema_migration(version, applied_at)
            VALUES(138, datetime('now'));
            "#,
        )?;
        transaction.commit()?;
        if let Some((table, row_id)) = self
            .connection
            .query_row("PRAGMA foreign_key_check", [], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
            })
            .optional()?
        {
            anyhow::bail!("v138 migration left a foreign-key violation in {table} row {row_id}");
        }
        Ok(())
    }

    pub(super) fn migrate_pi_native_execution_v139(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let (contract, schema, classifier): (String, i64, String) = transaction.query_row(
            "SELECT contract_version, projection_schema_version, classifier_version
             FROM rovai_data_contract WHERE singleton = 1",
            [],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )?;
        if contract != V139_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            || schema != V139_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
            || !load_receipts(&transaction)?.admits(&contract, schema, &classifier)
            || !pi_runtime_v135_schema_matches(&transaction)?
            || !pi_native_input_v138_schema_matches(&transaction)?
            || !source_attachment_v137_schema_matches(&transaction)?
        {
            anyhow::bail!(
                "Pi native execution migration requires the exact v1.48/schema 89 source"
            );
        }
        transaction.execute_batch(
            r#"
            DROP TRIGGER pi_managed_input_acceptance_update_guard;

            UPDATE agent_profile
            SET default_permission_config_json =
                    json_set(default_permission_config_json, '$.values', json('{}'))
            WHERE selected_runtime_adapter_kind = 'pi'
              AND json_valid(default_permission_config_json);

            UPDATE adapter_capability_snapshot
            SET permission_schema_version = 1,
                permission_schema_digest =
                    '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945',
                permission_options_json = '[]'
            WHERE installation_id IN (
                SELECT id FROM adapter_installation WHERE adapter_kind = 'pi'
            );

            UPDATE agent_run
            SET runtime_permission_config_json =
                    json_set(runtime_permission_config_json, '$.values', json('{}')),
                effective_config_json =
                    json_set(effective_config_json, '$.runtime.permissions.values', json('{}'))
            WHERE runtime_adapter_kind = 'pi'
              AND status IN ('queued', 'running', 'waiting')
              AND json_valid(runtime_permission_config_json)
              AND json_valid(effective_config_json);

            UPDATE rovai_data_contract
            SET contract_version = 'v1.49', projection_schema_version = 90,
                updated_at = datetime('now')
            WHERE singleton = 1;

            INSERT INTO schema_migration(version, applied_at)
            VALUES(139, datetime('now'));
            "#,
        )?;
        transaction.commit()?;
        if let Some((table, row_id)) = self
            .connection
            .query_row("PRAGMA foreign_key_check", [], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
            })
            .optional()?
        {
            anyhow::bail!("v139 migration left a foreign-key violation in {table} row {row_id}");
        }
        Ok(())
    }

    pub(super) fn migrate_single_chat_v140(&mut self) -> Result<()> {
        self.connection
            .execute_batch("PRAGMA foreign_keys = OFF;")?;
        let migration_result = (|| -> Result<()> {
            let transaction = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            let (contract, schema, classifier): (String, i64, String) = transaction.query_row(
                "SELECT contract_version, projection_schema_version, classifier_version
                 FROM rovai_data_contract WHERE singleton = 1",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )?;
            if contract != V140_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
                || schema != V140_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
                || !load_receipts(&transaction)?.admits(&contract, schema, &classifier)
                || !source_attachment_v137_schema_matches(&transaction)?
            {
                anyhow::bail!("Single Chat migration requires the exact v1.49/schema 90 source");
            }

            rebuild_conversation_for_single_chat_v140(&transaction)?;
            rebuild_camp_turn_for_single_chat_v140(&transaction)?;
            rebuild_agent_run_for_single_chat_v140(&transaction)?;
            transaction.execute_batch(
                r#"
                ALTER TABLE conversation_message
                    ADD COLUMN source_attachments_json TEXT NOT NULL DEFAULT '[]'
                    CHECK(json_valid(source_attachments_json)
                        AND json_type(source_attachments_json) = 'array');

                CREATE TABLE single_chat_composer_draft (
                    conversation_id TEXT PRIMARY KEY
                        REFERENCES conversation(id) ON DELETE CASCADE,
                    revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0),
                    source_attachments_json TEXT NOT NULL DEFAULT '[]'
                        CHECK(json_valid(source_attachments_json)
                            AND json_type(source_attachments_json) = 'array'),
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE single_chat_pending_input (
                    id TEXT PRIMARY KEY,
                    conversation_id TEXT NOT NULL
                        REFERENCES conversation(id) ON DELETE CASCADE,
                    enqueue_sequence INTEGER NOT NULL CHECK(enqueue_sequence > 0),
                    revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0),
                    state TEXT NOT NULL DEFAULT 'queued'
                        CHECK(state IN ('queued', 'needs_repair', 'published', 'cancelled')),
                    body TEXT NOT NULL,
                    source_attachments_json TEXT NOT NULL DEFAULT '[]'
                        CHECK(json_valid(source_attachments_json)
                            AND json_type(source_attachments_json) = 'array'),
                    user_id TEXT NOT NULL,
                    published_conversation_message_id TEXT
                        REFERENCES conversation_message(id),
                    published_camp_turn_id TEXT REFERENCES camp_turn(id),
                    published_agent_run_id TEXT REFERENCES agent_run(id),
                    published_at TEXT,
                    last_attempt_error_code TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    UNIQUE(conversation_id, enqueue_sequence),
                    UNIQUE(conversation_id, id),
                    CHECK((state = 'published') =
                        (published_conversation_message_id IS NOT NULL)),
                    CHECK((state = 'published') = (published_camp_turn_id IS NOT NULL)),
                    CHECK((state = 'published') = (published_agent_run_id IS NOT NULL))
                );
                CREATE INDEX single_chat_pending_input_queue_idx
                    ON single_chat_pending_input(conversation_id, enqueue_sequence)
                    WHERE state IN ('queued', 'needs_repair');

                CREATE TABLE single_chat_pending_input_edit_session (
                    conversation_id TEXT PRIMARY KEY
                        REFERENCES conversation(id) ON DELETE CASCADE,
                    pending_input_id TEXT NOT NULL UNIQUE,
                    edit_token TEXT NOT NULL,
                    base_pending_revision INTEGER NOT NULL CHECK(base_pending_revision > 0),
                    recovery_required INTEGER NOT NULL DEFAULT 0
                        CHECK(recovery_required IN (0, 1)),
                    working_body TEXT NOT NULL,
                    working_source_attachments_json TEXT NOT NULL DEFAULT '[]'
                        CHECK(json_valid(working_source_attachments_json)
                            AND json_type(working_source_attachments_json) = 'array'),
                    FOREIGN KEY(conversation_id, pending_input_id)
                        REFERENCES single_chat_pending_input(conversation_id, id)
                        ON DELETE CASCADE
                );

                CREATE TRIGGER conversation_message_single_chat_attachment_insert_guard
                BEFORE INSERT ON conversation_message
                WHEN NEW.source_attachments_json <> '[]'
                  AND NOT EXISTS(
                      SELECT 1 FROM conversation
                      WHERE conversation.id = NEW.conversation_id
                        AND conversation.kind = 'single_chat'
                        AND NEW.author_type = 'user'
                  )
                BEGIN
                    SELECT RAISE(ABORT,
                        'Conversation Message Source Attachments require a Single Chat user message');
                END;

                CREATE TRIGGER conversation_message_single_chat_attachment_update_guard
                BEFORE UPDATE OF source_attachments_json, conversation_id, author_type
                ON conversation_message
                WHEN NEW.source_attachments_json <> OLD.source_attachments_json
                  OR (
                      NEW.source_attachments_json <> '[]'
                      AND NOT EXISTS(
                          SELECT 1 FROM conversation
                          WHERE conversation.id = NEW.conversation_id
                            AND conversation.kind = 'single_chat'
                            AND NEW.author_type = 'user'
                      )
                  )
                BEGIN
                    SELECT RAISE(ABORT,
                        'Conversation Message Source Attachments are immutable and require a Single Chat user message');
                END;

                CREATE TRIGGER single_chat_composer_draft_scope_insert
                BEFORE INSERT ON single_chat_composer_draft
                WHEN NOT EXISTS(
                    SELECT 1 FROM conversation
                    WHERE conversation.id = NEW.conversation_id
                      AND conversation.kind = 'single_chat'
                      AND conversation.ended_at IS NULL
                )
                BEGIN
                    SELECT RAISE(ABORT,
                        'Single Chat Composer Draft requires an active Single Chat');
                END;

                CREATE TRIGGER single_chat_pending_input_scope_insert
                BEFORE INSERT ON single_chat_pending_input
                WHEN NOT EXISTS(
                    SELECT 1 FROM conversation
                    WHERE conversation.id = NEW.conversation_id
                      AND conversation.kind = 'single_chat'
                      AND conversation.ended_at IS NULL
                )
                BEGIN
                    SELECT RAISE(ABORT,
                        'Single Chat Pending Input requires an active Single Chat');
                END;

                UPDATE rovai_data_contract
                SET contract_version = 'v1.50', projection_schema_version = 91,
                    updated_at = datetime('now')
                WHERE singleton = 1;

                INSERT INTO schema_migration(version, applied_at)
                VALUES(140, datetime('now'));
                "#,
            )?;
            validate_migration_foreign_keys(
                &transaction,
                &[
                    "conversation",
                    "camp_turn",
                    "agent_run",
                    "conversation_message",
                    "single_chat_composer_draft",
                    "single_chat_pending_input",
                    "single_chat_pending_input_edit_session",
                ],
            )?;
            transaction.commit()?;
            Ok(())
        })();
        let foreign_keys_result = self.connection.execute_batch("PRAGMA foreign_keys = ON;");
        migration_result?;
        foreign_keys_result?;
        if let Some((table, row_id)) = self
            .connection
            .query_row("PRAGMA foreign_key_check", [], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
            })
            .optional()?
        {
            anyhow::bail!("v140 migration left a foreign-key violation in {table} row {row_id}");
        }
        Ok(())
    }

    pub(super) fn migrate_runtime_image_public_display_source_v141(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let (contract, schema, classifier): (String, i64, String) = transaction.query_row(
            "SELECT contract_version, projection_schema_version, classifier_version
             FROM rovai_data_contract WHERE singleton = 1",
            [],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )?;
        if contract != V141_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            || schema != V141_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
            || !load_receipts(&transaction)?.admits(&contract, schema, &classifier)
            || !single_chat_v140_schema_matches(&transaction)?
        {
            anyhow::bail!(
                "Runtime image public display source migration requires the exact v1.50/schema 91 source"
            );
        }
        transaction.execute_batch(
            r#"
            ALTER TABLE agent_run_image
                ADD COLUMN public_display_source TEXT
                CHECK(
                    public_display_source IS NULL
                    OR public_display_source IN (
                        'codex_native_image_generation',
                        'antigravity_native_generate_image'
                    )
                );

            UPDATE rovai_data_contract
            SET contract_version = 'v1.53', projection_schema_version = 92,
                updated_at = datetime('now')
            WHERE singleton = 1;

            INSERT INTO schema_migration(version, applied_at)
            VALUES(141, datetime('now'));
            "#,
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn reconcile_deployed_tool_classifier_v141(&mut self) -> Result<bool> {
        if !matches!(classify_database_contract(&self.connection)?,
            DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.contract_version == "v1.52"
                    && marker.projection_schema_version == 92
                    && marker.classifier_version == V142_CLASSIFIER_VERSION)
        {
            return Ok(false);
        }
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        if !matches!(classify_database_contract(&transaction)?,
            DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.contract_version == "v1.52"
                    && marker.projection_schema_version == 92
                    && marker.classifier_version == V142_CLASSIFIER_VERSION)
        {
            anyhow::bail!("deployed tool-classifier source changed before reconciliation");
        }
        // The old 141 is the classifier receipt, not the image migration. Keep
        // its original applied_at at canonical 142, add the missing image step,
        // and publish the joined marker atomically; never downgrade activity-v3.
        transaction.execute_batch(
            "UPDATE schema_migration SET version=142 WHERE version=141;
             ALTER TABLE agent_run_image ADD COLUMN public_display_source TEXT
                CHECK( public_display_source IS NULL OR public_display_source IN (
                    'codex_native_image_generation', 'antigravity_native_generate_image' ) );
             INSERT INTO schema_migration VALUES(141, datetime('now'));",
        )?;
        transaction.execute(
            "UPDATE rovai_data_contract SET contract_version=?1, projection_schema_version=?2,
             updated_at=datetime('now') WHERE singleton=1",
            params![
                V143_MIGRATION_SOURCE_DATA_CONTRACT_VERSION,
                V143_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
            ],
        )?;
        if !matches!(classify_database_contract(&transaction)?,
            DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.contract_version == V143_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
                    && marker.projection_schema_version == V143_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
                    && marker.classifier_version == V142_CLASSIFIER_VERSION)
        {
            anyhow::bail!("reconciled tool/image source failed current-schema admission");
        }
        transaction.commit()?;
        Ok(true)
    }

    pub(super) fn migrate_runtime_activity_classifier_v142(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        if !matches!(classify_database_contract(&transaction)?,
            DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.contract_version == V142_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
                    && marker.projection_schema_version == V142_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
                    && marker.classifier_version == V116_CLASSIFIER_VERSION)
        {
            anyhow::bail!(
                "classifier v3 migration requires the exact image-provenance/schema 92 source"
            );
        }
        transaction.execute(
            "UPDATE rovai_data_contract SET contract_version=?1, projection_schema_version=?2,
             classifier_version=?3, updated_at=datetime('now') WHERE singleton=1",
            params![
                V143_MIGRATION_SOURCE_DATA_CONTRACT_VERSION,
                V143_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION,
                V142_CLASSIFIER_VERSION
            ],
        )?;
        transaction.execute(
            "INSERT INTO schema_migration VALUES(142, datetime('now'))",
            [],
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_execution_evidence_compaction_v143(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        if !matches!(classify_database_contract(&transaction)?,
            DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.contract_version == V143_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
                    && marker.projection_schema_version == V143_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
                    && marker.classifier_version == V142_CLASSIFIER_VERSION)
        {
            anyhow::bail!(
                "Execution Evidence compaction requires the exact v1.53/schema 93 source"
            );
        }
        transaction.execute_batch(
            r#"
            CREATE TEMP TABLE temp_v143_canonical_source (
                agent_run_id TEXT NOT NULL,
                execution_epoch INTEGER NOT NULL,
                operation_id TEXT NOT NULL,
                classifier_version TEXT NOT NULL,
                ordinal INTEGER NOT NULL,
                evidence_id TEXT NOT NULL,
                PRIMARY KEY(
                    agent_run_id, execution_epoch, operation_id,
                    classifier_version, ordinal
                )
            ) WITHOUT ROWID;
            INSERT INTO temp_v143_canonical_source
            SELECT canonical.agent_run_id, canonical.execution_epoch,
                   canonical.operation_id, canonical.classifier_version,
                   CAST(source.key AS INTEGER), CAST(source.value AS TEXT)
            FROM canonical_runtime_activity canonical,
                 json_each(canonical.source_evidence_ids_json) source;
            CREATE INDEX temp_v143_canonical_source_evidence_idx
                ON temp_v143_canonical_source(evidence_id);

            CREATE TEMP TABLE temp_v143_file_projection_source (
                evidence_id TEXT PRIMARY KEY
            ) WITHOUT ROWID;
            INSERT OR IGNORE INTO temp_v143_file_projection_source(evidence_id)
            SELECT CAST(source.value AS TEXT)
            FROM agent_run_file_change_projection projection,
                 json_each(projection.source_evidence_ids_json) source;

            CREATE TEMP TABLE temp_v143_evidence_delete (
                id TEXT PRIMARY KEY
            ) WITHOUT ROWID;

            INSERT INTO temp_v143_evidence_delete(id)
            SELECT delta.id
            FROM agent_run_execution_evidence delta
            JOIN temp_v143_canonical_source source
              ON source.evidence_id = delta.id
            WHERE delta.event_type = 'command.output.delta'
              AND COALESCE(
                    json_extract(delta.payload_preview_json, '$.itemId'),
                    json_extract(delta.payload_preview_json, '$.item.id')
                  ) IS NOT NULL
              AND EXISTS (
                SELECT 1
                FROM temp_v143_canonical_source terminal_source
                JOIN agent_run_execution_evidence terminal
                  ON terminal.id = terminal_source.evidence_id
                WHERE terminal_source.agent_run_id = source.agent_run_id
                  AND terminal_source.execution_epoch = source.execution_epoch
                  AND terminal_source.operation_id = source.operation_id
                  AND terminal_source.classifier_version = source.classifier_version
                  AND terminal.sequence > delta.sequence
                  AND terminal.event_type = 'activity.completed'
                  AND json_extract(
                        terminal.payload_preview_json, '$.item.type'
                      ) = 'commandExecution'
                  AND json_type(
                        terminal.payload_preview_json, '$.item.aggregatedOutput'
                      ) = 'text'
                  AND json_extract(terminal.payload_preview_json, '$.item.id')
                      = COALESCE(
                            json_extract(delta.payload_preview_json, '$.itemId'),
                            json_extract(delta.payload_preview_json, '$.item.id')
                        )
              );

            INSERT OR IGNORE INTO temp_v143_evidence_delete(id)
            SELECT evidence.id
            FROM agent_run_execution_evidence evidence
            WHERE evidence.event_type IN ('activity.started', 'activity.completed')
              AND evidence.kind IN ('narration', 'reasoning_summary')
              AND json_extract(evidence.payload_preview_json, '$.item.type')
                    IN ('userMessage', 'agentMessage', 'reasoning')
              AND (
                    json_type(evidence.payload_preview_json, '$.item.text') IS NULL
                    OR json_type(evidence.payload_preview_json, '$.item.text') = 'null'
                    OR (
                        json_type(evidence.payload_preview_json, '$.item.text') = 'text'
                        AND json_extract(evidence.payload_preview_json, '$.item.text') = ''
                    )
                  )
              AND (
                    json_type(evidence.payload_preview_json, '$.text') IS NULL
                    OR json_type(evidence.payload_preview_json, '$.text') = 'null'
                    OR (
                        json_type(evidence.payload_preview_json, '$.text') = 'text'
                        AND json_extract(evidence.payload_preview_json, '$.text') = ''
                    )
                  )
              AND (
                    json_type(evidence.payload_preview_json, '$.item.summary') IS NULL
                    OR json_type(evidence.payload_preview_json, '$.item.summary') = 'null'
                    OR (
                        json_type(evidence.payload_preview_json, '$.item.summary') = 'array'
                        AND json_array_length(
                            evidence.payload_preview_json, '$.item.summary'
                        ) = 0
                    )
                  )
              AND evidence.content_blob_id IS NULL
              AND NOT EXISTS (
                    SELECT 1 FROM temp_v143_canonical_source source
                    WHERE source.evidence_id = evidence.id
                  )
              AND NOT EXISTS (
                    SELECT 1 FROM temp_v143_file_projection_source source
                    WHERE source.evidence_id = evidence.id
                  );
            "#,
        )?;

        let emptied_canonical: i64 = transaction.query_row(
            r#"
            SELECT COUNT(*)
            FROM canonical_runtime_activity canonical
            WHERE EXISTS (
                SELECT 1
                FROM temp_v143_canonical_source source
                JOIN temp_v143_evidence_delete candidate
                  ON candidate.id = source.evidence_id
                WHERE source.agent_run_id = canonical.agent_run_id
                  AND source.execution_epoch = canonical.execution_epoch
                  AND source.operation_id = canonical.operation_id
                  AND source.classifier_version = canonical.classifier_version
            )
            AND NOT EXISTS (
                SELECT 1
                FROM temp_v143_canonical_source source
                WHERE source.agent_run_id = canonical.agent_run_id
                  AND source.execution_epoch = canonical.execution_epoch
                  AND source.operation_id = canonical.operation_id
                  AND source.classifier_version = canonical.classifier_version
                  AND NOT EXISTS (
                    SELECT 1 FROM temp_v143_evidence_delete candidate
                    WHERE candidate.id = source.evidence_id
                  )
            )
            "#,
            [],
            |row| row.get(0),
        )?;
        anyhow::ensure!(
            emptied_canonical == 0,
            "v143 compaction would remove every source from {emptied_canonical} canonical activities"
        );
        let projected_candidates: i64 = transaction.query_row(
            r#"
            SELECT COUNT(*)
            FROM temp_v143_file_projection_source source
            JOIN temp_v143_evidence_delete candidate
              ON candidate.id = source.evidence_id
            "#,
            [],
            |row| row.get(0),
        )?;
        anyhow::ensure!(
            projected_candidates == 0,
            "v143 compaction found {projected_candidates} file projections that still require candidate Evidence"
        );

        transaction.execute_batch(
            r#"
            UPDATE canonical_runtime_activity AS canonical
            SET source_evidence_ids_json = (
                    SELECT json_group_array(retained.evidence_id)
                    FROM (
                        SELECT source.evidence_id
                        FROM temp_v143_canonical_source source
                        WHERE source.agent_run_id = canonical.agent_run_id
                          AND source.execution_epoch = canonical.execution_epoch
                          AND source.operation_id = canonical.operation_id
                          AND source.classifier_version = canonical.classifier_version
                          AND NOT EXISTS (
                            SELECT 1 FROM temp_v143_evidence_delete candidate
                            WHERE candidate.id = source.evidence_id
                          )
                        ORDER BY source.ordinal
                    ) retained
                ),
                first_evidence_sequence = (
                    SELECT MIN(evidence.sequence)
                    FROM temp_v143_canonical_source source
                    JOIN agent_run_execution_evidence evidence
                      ON evidence.id = source.evidence_id
                    WHERE source.agent_run_id = canonical.agent_run_id
                      AND source.execution_epoch = canonical.execution_epoch
                      AND source.operation_id = canonical.operation_id
                      AND source.classifier_version = canonical.classifier_version
                      AND NOT EXISTS (
                        SELECT 1 FROM temp_v143_evidence_delete candidate
                        WHERE candidate.id = source.evidence_id
                      )
                ),
                last_evidence_sequence = (
                    SELECT MAX(evidence.sequence)
                    FROM temp_v143_canonical_source source
                    JOIN agent_run_execution_evidence evidence
                      ON evidence.id = source.evidence_id
                    WHERE source.agent_run_id = canonical.agent_run_id
                      AND source.execution_epoch = canonical.execution_epoch
                      AND source.operation_id = canonical.operation_id
                      AND source.classifier_version = canonical.classifier_version
                      AND NOT EXISTS (
                        SELECT 1 FROM temp_v143_evidence_delete candidate
                        WHERE candidate.id = source.evidence_id
                      )
                )
            WHERE EXISTS (
                SELECT 1
                FROM temp_v143_canonical_source source
                JOIN temp_v143_evidence_delete candidate
                  ON candidate.id = source.evidence_id
                WHERE source.agent_run_id = canonical.agent_run_id
                  AND source.execution_epoch = canonical.execution_epoch
                  AND source.operation_id = canonical.operation_id
                  AND source.classifier_version = canonical.classifier_version
            );
            "#,
        )?;

        let retained_candidate_references: i64 = transaction.query_row(
            r#"
            SELECT COUNT(*)
            FROM canonical_runtime_activity canonical,
                 json_each(canonical.source_evidence_ids_json) source
            JOIN temp_v143_evidence_delete candidate
              ON candidate.id = CAST(source.value AS TEXT)
            "#,
            [],
            |row| row.get(0),
        )?;
        anyhow::ensure!(
            retained_candidate_references == 0,
            "v143 compaction left {retained_candidate_references} candidate Evidence references"
        );
        transaction.execute(
            "DELETE FROM agent_run_execution_evidence
             WHERE id IN (SELECT id FROM temp_v143_evidence_delete)",
            [],
        )?;
        let dangling_references: i64 = transaction.query_row(
            r#"
            SELECT (
                SELECT COUNT(*)
                FROM canonical_runtime_activity canonical,
                     json_each(canonical.source_evidence_ids_json) source
                LEFT JOIN agent_run_execution_evidence evidence
                  ON evidence.id = CAST(source.value AS TEXT)
                WHERE evidence.id IS NULL
            ) + (
                SELECT COUNT(*)
                FROM agent_run_file_change_projection projection,
                     json_each(projection.source_evidence_ids_json) source
                LEFT JOIN agent_run_execution_evidence evidence
                  ON evidence.id = CAST(source.value AS TEXT)
                WHERE evidence.id IS NULL
            )
            "#,
            [],
            |row| row.get(0),
        )?;
        anyhow::ensure!(
            dangling_references == 0,
            "v143 compaction left {dangling_references} dangling Evidence references"
        );
        transaction.execute_batch(
            "DROP TABLE temp_v143_evidence_delete;
             DROP TABLE temp_v143_file_projection_source;
             DROP TABLE temp_v143_canonical_source;",
        )?;
        transaction.execute(
            "UPDATE rovai_data_contract SET contract_version=?1, projection_schema_version=?2,
             classifier_version=?3, updated_at=datetime('now') WHERE singleton=1",
            params![
                V144_MIGRATION_SOURCE_DATA_CONTRACT_VERSION,
                V144_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION,
                V142_CLASSIFIER_VERSION
            ],
        )?;
        transaction.execute(
            "INSERT INTO schema_migration VALUES(143, datetime('now'))",
            [],
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_command_result_storage_v144(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        if !matches!(classify_database_contract(&transaction)?,
            DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.contract_version == V144_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
                    && marker.projection_schema_version == V144_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
                    && marker.classifier_version == V142_CLASSIFIER_VERSION)
        {
            anyhow::bail!(
                "command result column storage requires the exact v1.53/schema 94 source"
            );
        }
        transaction.execute(
            "UPDATE rovai_data_contract SET contract_version=?1, projection_schema_version=?2,
             classifier_version=?3, updated_at=datetime('now') WHERE singleton=1",
            params![
                V145_MIGRATION_SOURCE_DATA_CONTRACT_VERSION,
                V145_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION,
                V142_CLASSIFIER_VERSION
            ],
        )?;
        transaction.execute(
            "INSERT INTO schema_migration VALUES(144, datetime('now'))",
            [],
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_scheduled_automations_v145(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        if !matches!(
            classify_database_contract(&transaction)?,
            DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.contract_version == V145_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
                    && marker.projection_schema_version
                        == V145_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
                    && marker.classifier_version == V142_CLASSIFIER_VERSION
        ) {
            anyhow::bail!(
                "Scheduled Automation migration requires the exact v1.53/schema 95 source"
            );
        }
        transaction.execute_batch(
            r#"
            CREATE TABLE automation (
                id TEXT PRIMARY KEY CHECK(length(trim(id)) > 0),
                version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                name TEXT NOT NULL CHECK(length(trim(name)) > 0),
                prompt TEXT NOT NULL CHECK(length(trim(prompt)) > 0),
                enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0, 1)),
                member_id TEXT NOT NULL CHECK(length(trim(member_id)) > 0),
                project_ref_json TEXT NOT NULL CHECK(
                    json_valid(project_ref_json)
                    AND json_type(project_ref_json) = 'object'
                ),
                schedule_json TEXT NOT NULL CHECK(
                    json_valid(schedule_json)
                    AND json_type(schedule_json) = 'object'
                ),
                notify_channels_json TEXT NOT NULL DEFAULT '[]' CHECK(
                    json_valid(notify_channels_json)
                    AND json_type(notify_channels_json) = 'array'
                ),
                next_run_at TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX automation_due_idx
                ON automation(enabled, next_run_at, id)
                WHERE enabled = 1 AND next_run_at IS NOT NULL;

            CREATE TABLE automation_run (
                id TEXT PRIMARY KEY CHECK(length(trim(id)) > 0),
                automation_id TEXT NOT NULL CHECK(length(trim(automation_id)) > 0),
                automation_version INTEGER NOT NULL CHECK(automation_version >= 1),
                trigger_kind TEXT NOT NULL CHECK(trigger_kind IN ('scheduled', 'manual')),
                scheduled_for TEXT NOT NULL,
                status TEXT NOT NULL CHECK(status IN (
                    'running', 'cancelling', 'completed', 'failed', 'skipped'
                )),
                reason TEXT CHECK(reason IS NULL OR reason IN (
                    'missed', 'overlap', 'interaction_required', 'timeout',
                    'interrupted', 'no_result', 'execution_failed',
                    'runtime_not_ready', 'dispatch_rejected'
                )),
                prompt TEXT NOT NULL CHECK(length(trim(prompt)) > 0),
                member_id TEXT NOT NULL CHECK(length(trim(member_id)) > 0),
                project_ref_json TEXT NOT NULL CHECK(
                    json_valid(project_ref_json)
                    AND json_type(project_ref_json) = 'object'
                ),
                notify_channels_json TEXT NOT NULL CHECK(
                    json_valid(notify_channels_json)
                    AND json_type(notify_channels_json) = 'array'
                ),
                timeout_at TEXT,
                camp_id TEXT UNIQUE,
                camp_turn_id TEXT UNIQUE,
                root_agent_run_id TEXT UNIQUE,
                result_message_id TEXT,
                created_at TEXT NOT NULL,
                started_at TEXT,
                ended_at TEXT,
                updated_at TEXT NOT NULL,
                CHECK(
                    (status IN ('running', 'cancelling') AND started_at IS NOT NULL AND ended_at IS NULL)
                    OR (status IN ('completed', 'failed') AND started_at IS NOT NULL AND ended_at IS NOT NULL)
                    OR (status = 'skipped' AND started_at IS NULL AND ended_at IS NOT NULL)
                ),
                CHECK(status <> 'completed' OR (reason IS NULL AND result_message_id IS NOT NULL)),
                CHECK(status NOT IN ('failed', 'skipped') OR reason IS NOT NULL),
                CHECK(
                    (camp_id IS NULL AND camp_turn_id IS NULL AND root_agent_run_id IS NULL)
                    OR (camp_id IS NOT NULL AND camp_turn_id IS NOT NULL AND root_agent_run_id IS NOT NULL)
                )
            );
            CREATE UNIQUE INDEX automation_run_occurrence_unique
                ON automation_run(automation_id, scheduled_for);
            CREATE UNIQUE INDEX automation_run_active_idx
                ON automation_run(automation_id)
                WHERE status IN ('running', 'cancelling');
            CREATE INDEX automation_run_history_idx
                ON automation_run(automation_id, created_at DESC, id DESC);
            CREATE TRIGGER automation_run_snapshot_immutable
            BEFORE UPDATE ON automation_run
            FOR EACH ROW
            WHEN OLD.automation_id <> NEW.automation_id
              OR OLD.automation_version <> NEW.automation_version
              OR OLD.trigger_kind <> NEW.trigger_kind
              OR OLD.scheduled_for <> NEW.scheduled_for
              OR OLD.prompt <> NEW.prompt
              OR OLD.member_id <> NEW.member_id
              OR OLD.project_ref_json <> NEW.project_ref_json
              OR OLD.notify_channels_json <> NEW.notify_channels_json
              OR OLD.created_at <> NEW.created_at
            BEGIN
                SELECT RAISE(ABORT, 'AutomationRun execution snapshot is immutable');
            END;
            CREATE TRIGGER automation_run_terminal_immutable
            BEFORE UPDATE ON automation_run
            FOR EACH ROW
            WHEN OLD.status IN ('completed', 'failed', 'skipped')
            BEGIN
                SELECT RAISE(ABORT, 'terminal AutomationRun is immutable');
            END;

            CREATE TABLE automation_notification_delivery (
                id TEXT PRIMARY KEY CHECK(length(trim(id)) > 0),
                automation_run_id TEXT NOT NULL
                    REFERENCES automation_run(id) ON DELETE CASCADE,
                provider TEXT NOT NULL CHECK(provider IN ('feishu', 'dingtalk')),
                member_id TEXT NOT NULL CHECK(length(trim(member_id)) > 0),
                payload_json TEXT NOT NULL CHECK(
                    json_valid(payload_json)
                    AND json_type(payload_json) = 'object'
                ),
                status TEXT NOT NULL CHECK(status IN ('pending', 'attempting', 'sent', 'failed')),
                attempt_count INTEGER NOT NULL DEFAULT 0 CHECK(attempt_count BETWEEN 0 AND 3),
                available_at TEXT NOT NULL,
                lease_owner TEXT,
                lease_expires_at TEXT,
                external_delivery_message_id TEXT,
                failure_code TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                ended_at TEXT,
                UNIQUE(automation_run_id, provider),
                CHECK(
                    (status = 'attempting' AND lease_owner IS NOT NULL AND lease_expires_at IS NOT NULL)
                    OR (status <> 'attempting' AND lease_owner IS NULL AND lease_expires_at IS NULL)
                ),
                CHECK(
                    (status IN ('pending', 'attempting') AND ended_at IS NULL)
                    OR (status IN ('sent', 'failed') AND ended_at IS NOT NULL)
                )
            );
            CREATE INDEX automation_notification_claim_idx
                ON automation_notification_delivery(provider, status, available_at, created_at, id)
                WHERE status IN ('pending', 'attempting');

            ALTER TABLE camp_turn ADD COLUMN automation_run_id TEXT;
            CREATE UNIQUE INDEX camp_turn_automation_run_unique
                ON camp_turn(automation_run_id)
                WHERE automation_run_id IS NOT NULL;
            CREATE TRIGGER camp_turn_automation_run_insert_valid
            BEFORE INSERT ON camp_turn
            FOR EACH ROW
            WHEN NEW.automation_run_id IS NOT NULL
              AND NOT EXISTS (
                SELECT 1 FROM automation_run WHERE id = NEW.automation_run_id
              )
            BEGIN
                SELECT RAISE(ABORT, 'CampTurn AutomationRun association is invalid');
            END;
            CREATE TRIGGER camp_turn_automation_run_immutable
            BEFORE UPDATE OF automation_run_id ON camp_turn
            FOR EACH ROW
            WHEN OLD.automation_run_id IS NOT NEW.automation_run_id
            BEGIN
                SELECT RAISE(ABORT, 'CampTurn AutomationRun association is immutable');
            END;
            CREATE TRIGGER automation_run_dispatch_link_valid
            BEFORE UPDATE OF camp_id, camp_turn_id, root_agent_run_id ON automation_run
            FOR EACH ROW
            WHEN NEW.camp_turn_id IS NOT NULL
              AND NOT EXISTS (
                SELECT 1
                FROM camp_turn
                WHERE id = NEW.camp_turn_id
                  AND camp_id = NEW.camp_id
                  AND automation_run_id = NEW.id
              )
            BEGIN
                SELECT RAISE(ABORT, 'AutomationRun dispatch association is invalid');
            END;

            UPDATE rovai_data_contract
            SET contract_version = 'v1.54', projection_schema_version = 96,
                updated_at = datetime('now')
            WHERE singleton = 1;

            INSERT INTO schema_migration(version, applied_at)
            VALUES(145, datetime('now'));
            "#,
        )?;
        transaction.commit()?;
        if let Some((table, row_id)) = self
            .connection
            .query_row("PRAGMA foreign_key_check", [], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
            })
            .optional()?
        {
            anyhow::bail!("v145 migration left a foreign-key violation in {table} row {row_id}");
        }
        Ok(())
    }

    // No storage shape or historical disposition rewrite: only future source transitions change.
    pub(super) fn migrate_notification_single_chat_v146(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        transaction.execute_batch(r#"
            DROP TRIGGER notification_completion_satisfied_by_user_turn;
            CREATE TRIGGER notification_completion_satisfied_by_user_turn
            AFTER INSERT ON camp_message
            WHEN NEW.author_type = 'user' AND NEW.author_id = 'local_user'
              AND NEW.camp_turn_id IS NOT NULL
            BEGIN
                UPDATE notification_occurrence_disposition
                SET satisfied_at = NEW.created_at, updated_at = NEW.created_at
                WHERE satisfied_at IS NULL AND occurrence_id IN (
                    SELECT occurrence.id FROM notification_occurrence AS occurrence
                    JOIN camp_turn ON camp_turn.id = occurrence.camp_turn_id
                    WHERE occurrence.camp_id = NEW.camp_id AND occurrence.semantic = 'turn_completed'
                      AND camp_turn.kind <> 'single_chat'
                      AND occurrence.camp_turn_id <> NEW.camp_turn_id
                      AND occurrence.occurred_at <= NEW.created_at
                );
            END;
            CREATE TRIGGER notification_single_chat_completion_satisfied
            AFTER INSERT ON conversation_message
            WHEN NEW.author_type = 'user' AND NEW.author_id = 'local_user'
              AND EXISTS(SELECT 1 FROM conversation WHERE id = NEW.conversation_id AND kind = 'single_chat')
            BEGIN
                UPDATE notification_occurrence_disposition
                SET satisfied_at = NEW.created_at, updated_at = NEW.created_at
                WHERE satisfied_at IS NULL AND occurrence_id IN (
                    SELECT occurrence.id FROM notification_occurrence AS occurrence
                    JOIN agent_run ON agent_run.camp_turn_id = occurrence.camp_turn_id
                    WHERE occurrence.semantic = 'turn_completed'
                      AND agent_run.destination_conversation_id = NEW.conversation_id
                      AND occurrence.occurred_at <= NEW.created_at
                );
            END;
            CREATE TRIGGER notification_single_chat_source_ended
            AFTER UPDATE OF ended_at ON conversation
            WHEN NEW.kind = 'single_chat' AND OLD.ended_at IS NULL AND NEW.ended_at IS NOT NULL
            BEGIN
                UPDATE notification_occurrence_disposition
                SET resolved_at = NEW.ended_at, updated_at = NEW.ended_at
                WHERE resolved_at IS NULL AND occurrence_id IN (
                    SELECT occurrence.id FROM notification_occurrence AS occurrence
                    LEFT JOIN approval ON approval.id = occurrence.approval_id
                    LEFT JOIN action_execution ON action_execution.id = approval.action_id
                    JOIN agent_run ON agent_run.camp_turn_id = occurrence.camp_turn_id
                       OR agent_run.id = action_execution.agent_run_id
                    WHERE agent_run.destination_conversation_id = NEW.id
                );
            END;
            INSERT INTO schema_migration(version, applied_at) VALUES(146, datetime('now'));
        "#)?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_pi_edit_diff_classifier_v147(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let notification_migration_applied: bool = transaction.query_row(
            "SELECT EXISTS(SELECT 1 FROM schema_migration WHERE version = 146)",
            [],
            |row| row.get(0),
        )?;
        if !notification_migration_applied {
            anyhow::bail!("Pi edit Diff classifier migration requires notification migration 146");
        }
        if !matches!(
            classify_database_contract(&transaction)?,
            DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.contract_version == V147_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
                    && marker.projection_schema_version
                        == V147_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
                    && marker.classifier_version == V142_CLASSIFIER_VERSION
        ) {
            anyhow::bail!(
                "Pi edit Diff classifier migration requires the exact v1.54/schema 96 source"
            );
        }
        transaction.execute(
            "UPDATE rovai_data_contract SET contract_version=?1, projection_schema_version=?2,
             classifier_version=?3, updated_at=datetime('now') WHERE singleton=1",
            params!["v1.55", 97, PRE_SUBAGENT_CLASSIFIER_VERSION,],
        )?;
        transaction.execute(
            "INSERT INTO schema_migration VALUES(147, datetime('now'))",
            [],
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_message_quotes_v148(&mut self) -> Result<()> {
        self.connection.execute_batch("PRAGMA foreign_keys=OFF;")?;
        let result = (|| -> Result<()> {
            let transaction = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            anyhow::ensure!(
                matches!(classify_database_contract(&transaction)?,
            DatabaseContractClassification::SupportedMigrationSource(ref marker)
            if marker.contract_version == "v1.55" && marker.projection_schema_version == 97),
                "Message quotes migration requires exact v1.55/schema 97 source"
            );
            for table in MESSAGE_QUOTE_OWNER_TABLES {
                transaction.execute_batch(&format!("ALTER TABLE {table} ADD COLUMN quotes_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(quotes_json) AND json_type(quotes_json)='array');"))?;
            }
            for table in MESSAGE_QUOTE_EDITABLE_TABLES {
                transaction.execute_batch(&format!("ALTER TABLE {table} ADD COLUMN quote_trash_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(quote_trash_json) AND json_type(quote_trash_json)='array');"))?;
            }
            let schema: String = transaction.query_row(
                "SELECT sql FROM sqlite_master WHERE name='context_manifest' AND type='table'",
                [],
                |row| row.get(0),
            )?;
            let next = schema.replace("CREATE TABLE \"context_manifest\"", "CREATE TABLE context_manifest_v148")
            .replace("CREATE TABLE context_manifest (", "CREATE TABLE context_manifest_v148 (")
            .replace("CHECK(formatter_version IN (20, 21, 22))", "CHECK(formatter_version IN (20, 21, 22, 23))")
            .replace("CHECK(context_manifest_version IN (19, 20, 21, 22))", "CHECK(context_manifest_version IN (19, 20, 21, 22, 23))")
            .replace("CHECK(context_delivery_profile_version = 4)", "CHECK(context_delivery_profile_version IN (4, 5))")
            .replace("(context_manifest_version = 22\n                         AND formatter_version = 22", "(context_manifest_version IN (22, 23)\n                         AND formatter_version = context_manifest_version");
            anyhow::ensure!(
                next.contains("CREATE TABLE context_manifest_v148")
                    && next.contains("formatter_version = context_manifest_version"),
                "quote.manifest_schema_mismatch"
            );
            let dependent = migration_schema_objects(&transaction, "context_manifest", true)?;
            transaction.execute_batch(&next)?;
            drop_rebuild_triggers(&transaction, &dependent)?;
            transaction.execute_batch("INSERT INTO context_manifest_v148 SELECT * FROM context_manifest; DROP TABLE context_manifest; ALTER TABLE context_manifest_v148 RENAME TO context_manifest;")?;
            restore_rebuild_schema_objects(
                &transaction,
                "context_manifest",
                dependent
                    .into_iter()
                    .filter(|(_, name, _)| name != "context_manifest_v22_only_insert")
                    .collect(),
            )?;
            // Frozen v22 deliveries may materialize their original evidence after upgrade. All fresh inputs use v23.
            transaction.execute_batch(r#"
            CREATE TRIGGER context_manifest_v23_only_insert BEFORE INSERT ON context_manifest
            WHEN NEW.context_manifest_version <> 23 AND NOT (
                NEW.context_manifest_version=22 AND NEW.formatter_version=22
                AND EXISTS(SELECT 1 FROM agent_run r JOIN message_delivery d ON d.id=r.trigger_message_delivery_id
                    WHERE r.id=NEW.agent_run_id
                    AND json_extract(d.frozen_snapshot_json,'$.frozenContext.manifestSelection.contextManifestVersion')=22
                    AND json_extract(d.frozen_snapshot_json,'$.frozenContext.renderedPayloadDigest')=NEW.rendered_payload_digest))
            BEGIN SELECT RAISE(ABORT, 'new ContextManifest must use v23 or an exact frozen v22 delivery'); END;
            CREATE TRIGGER context_manifest_quote_profile_insert BEFORE INSERT ON context_manifest
            WHEN (NEW.context_manifest_version=23 AND NEW.context_delivery_profile_version<>5)
              OR (NEW.context_manifest_version<23 AND NEW.context_delivery_profile_version<>4)
            BEGIN SELECT RAISE(ABORT, 'ContextManifest quote profile pairing is invalid'); END;
        "#)?;
            validate_migration_foreign_keys(&transaction, &["context_manifest"])?;
            transaction.execute("UPDATE rovai_data_contract SET contract_version=?1, projection_schema_version=?2, updated_at=datetime('now') WHERE singleton=1",
            params!["v1.56", 98])?;
            transaction.execute(
                "INSERT INTO schema_migration VALUES(148, datetime('now'))",
                [],
            )?;
            transaction.commit()?;
            Ok(())
        })();
        let foreign_keys = self.connection.execute_batch("PRAGMA foreign_keys=ON;");
        result?;
        foreign_keys?;
        Ok(())
    }

    pub(super) fn migrate_zcode_runtime_v149(&mut self) -> Result<()> {
        self.connection.execute_batch("PRAGMA foreign_keys=OFF;")?;
        let result = (|| -> Result<()> {
            let transaction = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            if !matches!(classify_database_contract(&transaction)?, DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.contract_version == "v1.56" && marker.projection_schema_version == 98 && marker.classifier_version == PRE_SUBAGENT_CLASSIFIER_VERSION)
            {
                anyhow::bail!("ZCode migration requires the exact v1.56/schema 98 source");
            }
            // Cross-table trigger bodies cannot refer to a table during its
            // replacement. Preserve every trigger and reinstall in this same
            // transaction before accepting any new application writes.
            let triggers = {
                let mut statement = transaction.prepare("SELECT name, sql FROM sqlite_master WHERE type='trigger' AND sql IS NOT NULL ORDER BY name")?;
                statement
                    .query_map([], |row| {
                        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
                    })?
                    .collect::<rusqlite::Result<Vec<_>>>()?
            };
            for (name, _) in &triggers {
                transaction
                    .execute_batch(&format!("DROP TRIGGER \"{}\";", name.replace('"', "\"\"")))?;
            }
            for table in [
                "adapter_installation",
                "agent_profile",
                "bootstrap_redelivery_requirement",
                "compaction_detector_policy",
                "native_session_compaction_observer_lease",
            ] {
                expand_closed_set(
                    &transaction,
                    table,
                    "'grok-build'",
                    "'grok-build', 'zcode-app'",
                )?;
            }
            for table in ["skill_group_assignment", "skill_projection_observation"] {
                expand_closed_set(&transaction, table, "'grok'", "'grok', 'zcode'")?;
            }
            for (_, sql) in triggers {
                transaction.execute_batch(&sql)?;
            }
            if transaction
                .query_row("PRAGMA foreign_key_check", [], |_| Ok(()))
                .optional()?
                .is_some()
            {
                anyhow::bail!("ZCode migration found a foreign-key violation");
            }
            transaction.execute("UPDATE rovai_data_contract SET contract_version=?1, projection_schema_version=?2, updated_at=datetime('now') WHERE singleton=1", params!["v1.57", 99])?;
            transaction.execute(
                "INSERT INTO schema_migration VALUES(149, datetime('now'))",
                [],
            )?;
            transaction.commit()?;
            Ok(())
        })();
        self.connection.execute_batch("PRAGMA foreign_keys=ON;")?;
        result
    }

    pub(super) fn migrate_dingtalk_display_names_v150(&mut self) -> Result<()> {
        self.connection.execute_batch("PRAGMA foreign_keys=OFF;")?;
        let result = (|| -> Result<()> {
            let transaction = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            if !matches!(classify_database_contract(&transaction)?, DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.contract_version == "v1.57" && marker.projection_schema_version == 99)
            {
                anyhow::bail!("DingTalk name migration requires the exact v1.57/schema 99 source");
            }
            let triggers = {
                let mut statement = transaction.prepare("SELECT name, sql FROM sqlite_master WHERE type='trigger' AND sql IS NOT NULL ORDER BY name")?;
                statement
                    .query_map([], |row| {
                        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
                    })?
                    .collect::<rusqlite::Result<Vec<_>>>()?
            };
            for (name, _) in &triggers {
                transaction
                    .execute_batch(&format!("DROP TRIGGER \"{}\";", name.replace('"', "\"\"")))?;
            }
            // NULL represents missing presentation data. ID constraints and every existing row remain intact.
            expand_closed_set(
                &transaction,
                "dingtalk_account",
                "user_name TEXT NOT NULL",
                "user_name TEXT",
            )?;
            expand_closed_set(
                &transaction,
                "dingtalk_account",
                "corp_name TEXT NOT NULL",
                "corp_name TEXT",
            )?;
            for (_, sql) in triggers {
                transaction.execute_batch(&sql)?;
            }
            if transaction
                .query_row("PRAGMA foreign_key_check", [], |_| Ok(()))
                .optional()?
                .is_some()
            {
                anyhow::bail!("DingTalk name migration found a foreign-key violation");
            }
            transaction.execute("UPDATE rovai_data_contract SET contract_version=?1, projection_schema_version=?2, updated_at=datetime('now') WHERE singleton=1", params!["v1.58", 100])?;
            transaction.execute(
                "INSERT INTO schema_migration VALUES(150, datetime('now'))",
                [],
            )?;
            transaction.commit()?;
            Ok(())
        })();
        self.connection.execute_batch("PRAGMA foreign_keys=ON;")?;
        result
    }

    pub(super) fn migrate_runtime_startup_v151(&mut self) -> Result<()> {
        let transaction = self.connection.transaction()?;
        anyhow::ensure!(
            matches!(classify_database_contract(&transaction)?,
            DatabaseContractClassification::SupportedMigrationSource(ref marker)
            if marker.contract_version == "v1.58" && marker.projection_schema_version == 100),
            "Runtime startup migration requires exact v1.58/schema 100 source"
        );
        transaction.execute_batch(
            "CREATE TABLE runtime_startup_setting (
            runtime_kind TEXT PRIMARY KEY NOT NULL,
            revision INTEGER NOT NULL CHECK(revision > 0),
            configuration_json TEXT NOT NULL CHECK(json_valid(configuration_json)),
            updated_at TEXT NOT NULL
        ); INSERT INTO schema_migration VALUES(151, datetime('now'));",
        )?;
        transaction.execute(
            "UPDATE rovai_data_contract SET contract_version=?1, projection_schema_version=?2,
            updated_at=datetime('now') WHERE singleton=1",
            params!["v1.58", 101],
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_model_catalog_v152(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        if !matches!(classify_database_contract(&transaction)?, DatabaseContractClassification::SupportedMigrationSource(ref marker)
            if marker.contract_version == "v1.58" && marker.projection_schema_version == 101)
        {
            anyhow::bail!("Model catalog migration requires the exact v1.58/schema 101 source");
        }
        apply_model_catalog_schema_v152(&transaction)?;
        transaction.execute("UPDATE rovai_data_contract SET projection_schema_version=?1, updated_at=datetime('now') WHERE singleton=1",
            [102])?;
        transaction.execute(
            "INSERT INTO schema_migration VALUES(152, datetime('now'))",
            [],
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_client_drafts_v153(&mut self) -> Result<()> {
        self.connection.execute_batch("PRAGMA foreign_keys=OFF;")?;
        let result = (|| -> Result<()> {
            let tx = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            if !matches!(classify_database_contract(&tx)?, DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.contract_version == "v1.58" && marker.projection_schema_version == 102)
            {
                anyhow::bail!("Client Draft migration requires the exact v1.58/schema 102 source");
            }
            let triggers = {
                let mut statement = tx.prepare("SELECT name, sql FROM sqlite_master WHERE type='trigger' AND sql IS NOT NULL ORDER BY name")?;
                statement
                    .query_map([], |row| {
                        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
                    })?
                    .collect::<rusqlite::Result<Vec<_>>>()?
            };
            for (name, _) in &triggers {
                tx.execute_batch(&format!("DROP TRIGGER \"{}\";", name.replace('"', "\"\"")))?;
            }
            for table in ["camp_composer_draft", "prepared_attachment"] {
                let sql: String = tx.query_row(
                    "SELECT sql FROM sqlite_master WHERE type='table' AND name=?1",
                    [table],
                    |r| r.get(0),
                )?;
                let definition =
                    &sql[sql.find('(').context("Draft schema definition missing")?..];
                let mut replacement = if table == "camp_composer_draft" {
                    anyhow::ensure!(
                        definition.contains(
                            "camp_id TEXT PRIMARY KEY REFERENCES camp(id) ON DELETE CASCADE"
                        ),
                        "Unknown Draft identity schema"
                    );
                    definition.replace("camp_id TEXT PRIMARY KEY REFERENCES camp(id) ON DELETE CASCADE", "camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE, client_id TEXT NOT NULL DEFAULT 'desktop'")
                } else {
                    let old = "camp_id TEXT NOT NULL\n                        REFERENCES camp_composer_draft(camp_id) ON DELETE CASCADE";
                    anyhow::ensure!(definition.contains(old), "Unknown Prepared owner schema");
                    definition.replace(
                        old,
                        "camp_id TEXT NOT NULL, client_id TEXT NOT NULL DEFAULT 'desktop'",
                    )
                };
                if table == "camp_composer_draft" {
                    let end = replacement
                        .rfind(')')
                        .context("Draft schema closing delimiter missing")?;
                    replacement.insert_str(end, ", PRIMARY KEY(camp_id, client_id)");
                } else {
                    let end = replacement
                        .rfind(')')
                        .context("Prepared schema closing delimiter missing")?;
                    replacement.insert_str(end, ", FOREIGN KEY(camp_id, client_id) REFERENCES camp_composer_draft(camp_id, client_id) ON DELETE CASCADE");
                }
                let columns = {
                    let mut statement = tx.prepare(&format!("PRAGMA table_info('{table}')"))?;
                    statement
                        .query_map([], |row| row.get::<_, String>(1))?
                        .collect::<rusqlite::Result<Vec<_>>>()?
                        .join(",")
                };
                let indexes = {
                    let mut statement = tx.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND tbl_name=?1 AND sql IS NOT NULL")?;
                    statement
                        .query_map([table], |r| r.get::<_, String>(0))?
                        .collect::<rusqlite::Result<Vec<_>>>()?
                };
                tx.execute_batch(&format!("CREATE TABLE {table}_client {replacement}; INSERT INTO {table}_client({columns}) SELECT {columns} FROM {table}; DROP TABLE {table}; ALTER TABLE {table}_client RENAME TO {table};"))?;
                for index in indexes {
                    tx.execute_batch(&index)?;
                }
            }
            for (_, sql) in triggers {
                tx.execute_batch(&sql)?;
            }
            tx.execute_batch(
                "CREATE TABLE web_editor_identity (
                client_id TEXT PRIMARY KEY NOT NULL,
                owner_id TEXT NOT NULL,
                proof_digest BLOB NOT NULL CHECK(length(proof_digest)=32)
            );",
            )?;
            tx.execute_batch("ALTER TABLE pending_camp_input ADD COLUMN client_id TEXT NOT NULL DEFAULT 'desktop';
                ALTER TABLE pending_input_edit_session ADD COLUMN client_id TEXT NOT NULL DEFAULT 'desktop';")?;
            if tx
                .query_row("PRAGMA foreign_key_check", [], |_| Ok(()))
                .optional()?
                .is_some()
            {
                anyhow::bail!("Client Draft migration found a foreign-key violation");
            }
            tx.execute("UPDATE rovai_data_contract SET contract_version=?1, projection_schema_version=?2, updated_at=datetime('now') WHERE singleton=1", params!["v1.59", 103])?;
            tx.execute(
                "INSERT INTO schema_migration VALUES(153, datetime('now'))",
                [],
            )?;
            tx.commit()?;
            Ok(())
        })();
        self.connection.execute_batch("PRAGMA foreign_keys=ON;")?;
        result
    }

    pub(super) fn reconcile_web_client_migration_collision(&mut self) -> Result<bool> {
        let classification = classify_database_contract(&self.connection)?;
        if !matches!(classification, DatabaseContractClassification::SupportedMigrationSource(ref marker)
            if marker.contract_version == "v1.59" && marker.projection_schema_version == 100)
        {
            return Ok(false);
        }
        self.connection.execute_batch("PRAGMA foreign_keys=OFF;")?;
        let result = (|| -> Result<bool> {
            let tx = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            anyhow::ensure!(
                matches!(classify_database_contract(&tx)?, DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.contract_version == "v1.59" && marker.projection_schema_version == 100),
                "Host preview source changed before reconciliation"
            );
            let triggers = {
                let mut query = tx.prepare(
                    "SELECT name,sql FROM sqlite_master WHERE type='trigger' AND sql IS NOT NULL",
                )?;
                query
                    .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
                    .collect::<rusqlite::Result<Vec<_>>>()?
            };
            for (name, _) in &triggers {
                tx.execute_batch(&format!("DROP TRIGGER \"{}\"", name.replace('"', "\"\"")))?;
            }
            expand_closed_set(
                &tx,
                "dingtalk_account",
                "user_name TEXT NOT NULL",
                "user_name TEXT",
            )?;
            expand_closed_set(
                &tx,
                "dingtalk_account",
                "corp_name TEXT NOT NULL",
                "corp_name TEXT",
            )?;
            for (_, sql) in triggers {
                tx.execute_batch(&sql)?;
            }
            tx.execute_batch(
                "UPDATE schema_migration SET version=153 WHERE version=150;
                CREATE TABLE runtime_startup_setting (
                    runtime_kind TEXT PRIMARY KEY NOT NULL,
                    revision INTEGER NOT NULL CHECK(revision > 0),
                    configuration_json TEXT NOT NULL CHECK(json_valid(configuration_json)),
                    updated_at TEXT NOT NULL);
                INSERT INTO schema_migration VALUES(150, datetime('now')), (151, datetime('now')), (152, datetime('now'));",
            )?;
            apply_model_catalog_schema_v152(&tx)?;
            apply_private_client_draft_schema_v154(&tx)?;
            apply_automation_time_limit_schema_v155(&tx)?;
            tx.execute(
                "INSERT INTO schema_migration VALUES(154, datetime('now')), (155, datetime('now'))",
                [],
            )?;
            tx.execute("UPDATE rovai_data_contract SET contract_version=?1,projection_schema_version=?2,updated_at=datetime('now') WHERE singleton=1", params!["v1.59",105])?;
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker)
                        if marker.contract_version == "v1.59" && marker.projection_schema_version == 105
                ),
                "Reconciled Host preview failed source schema admission"
            );
            anyhow::ensure!(
                tx.query_row("PRAGMA foreign_key_check", [], |_| Ok(()))
                    .optional()?
                    .is_none(),
                "Host preview reconciliation found a foreign-key violation"
            );
            tx.commit()?;
            Ok(true)
        })();
        self.connection.execute_batch("PRAGMA foreign_keys=ON;")?;
        result
    }

    pub(super) fn migrate_private_client_drafts_v154(&mut self) -> Result<()> {
        self.connection.execute_batch("PRAGMA foreign_keys=OFF;")?;
        let result = (|| -> Result<()> {
            let tx = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            anyhow::ensure!(
                matches!(classify_database_contract(&tx)?, DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.contract_version == "v1.59" && marker.projection_schema_version == 103),
                "Private Draft migration requires the exact v1.59/schema 103 source"
            );
            apply_private_client_draft_schema_v154(&tx)?;
            tx.execute(
                "INSERT INTO schema_migration VALUES(154, datetime('now'))",
                [],
            )?;
            tx.execute("UPDATE rovai_data_contract SET projection_schema_version=?1,updated_at=datetime('now') WHERE singleton=1", [104])?;
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker)
                        if marker.contract_version == "v1.59" && marker.projection_schema_version == 104
                ),
                "Private Draft migration failed schema admission"
            );
            anyhow::ensure!(
                tx.query_row("PRAGMA foreign_key_check", [], |_| Ok(()))
                    .optional()?
                    .is_none(),
                "Private Draft migration found a foreign-key violation"
            );
            tx.commit()?;
            Ok(())
        })();
        self.connection.execute_batch("PRAGMA foreign_keys=ON;")?;
        result
    }

    pub(super) fn migrate_automation_time_limit_v155(&mut self) -> Result<()> {
        let tx = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        anyhow::ensure!(
            matches!(classify_database_contract(&tx)?, DatabaseContractClassification::SupportedMigrationSource(ref marker)
            if marker.contract_version == "v1.59" && marker.projection_schema_version == 104),
            "Automation time-limit migration requires the exact v1.59/schema 104 source"
        );
        apply_automation_time_limit_schema_v155(&tx)?;
        tx.execute(
            "INSERT INTO schema_migration VALUES(155, datetime('now'))",
            [],
        )?;
        tx.execute("UPDATE rovai_data_contract SET projection_schema_version=?1,updated_at=datetime('now') WHERE singleton=1", [105])?;
        anyhow::ensure!(
            matches!(
                classify_database_contract(&tx)?,
                DatabaseContractClassification::SupportedMigrationSource(ref marker) if marker.contract_version == "v1.59" && marker.projection_schema_version == 105
            ),
            "Automation time-limit migration failed schema admission"
        );
        tx.commit()?;
        Ok(())
    }
}

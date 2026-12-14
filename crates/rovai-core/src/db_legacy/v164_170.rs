use super::*;

impl Database {
    pub(super) fn migrate_agent_run_notification_v164(&mut self) -> Result<()> {
        self.connection.execute_batch("PRAGMA foreign_keys=OFF;")?;
        let result = (|| -> Result<()> {
            let tx = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker)
                        if marker.contract_version == "v1.60"
                            && marker.projection_schema_version == 113
                ),
                "AgentRun Notification migration requires the exact v1.60/schema 113 source"
            );

            let episode_schema: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='notification_episode'",
                [],
                |row| row.get(0),
            )?;
            let episode_objects = migration_schema_objects(&tx, "notification_episode", true)?;
            let episode_v164 = episode_schema
                .replace(
                    "CREATE TABLE \"notification_episode\"",
                    "CREATE TABLE notification_episode_v164",
                )
                .replace(
                    "CREATE TABLE notification_episode (",
                    "CREATE TABLE notification_episode_v164 (",
                )
                .replacen(
                    "camp_turn_id TEXT,\n                source_message_id TEXT,",
                    "camp_turn_id TEXT,\n                agent_run_id TEXT,\n                source_message_id TEXT,",
                    1,
                )
                .replacen(
                    "(kind = 'collaboration' AND camp_turn_id IS NOT NULL\n                        AND source_message_id IS NULL AND approval_generation IS NULL)",
                    "(kind = 'collaboration'\n                        AND ((camp_turn_id IS NOT NULL) <> (agent_run_id IS NOT NULL))\n                        AND source_message_id IS NULL AND approval_generation IS NULL)",
                    1,
                )
                .replacen(
                    "(kind = 'message' AND camp_turn_id IS NULL\n                        AND source_message_id IS NOT NULL AND approval_generation IS NULL)",
                    "(kind = 'message' AND camp_turn_id IS NULL AND agent_run_id IS NULL\n                        AND source_message_id IS NOT NULL AND approval_generation IS NULL)",
                    1,
                )
                .replacen(
                    "(kind = 'approval' AND camp_turn_id IS NULL\n                        AND source_message_id IS NULL AND approval_generation >= 1)",
                    "(kind = 'approval' AND camp_turn_id IS NULL AND agent_run_id IS NULL\n                        AND source_message_id IS NULL AND approval_generation >= 1)",
                    1,
                );
            anyhow::ensure!(
                episode_v164.contains("CREATE TABLE notification_episode_v164")
                    && episode_v164.contains("agent_run_id TEXT")
                    && episode_v164.contains("(agent_run_id IS NOT NULL)"),
                "v164 could not extend Notification Episode AgentRun identity"
            );
            tx.execute_batch(&episode_v164)?;
            let episode_columns = table_columns(&tx, "notification_episode")?
                .into_iter()
                .map(|column| format!("\"{}\"", column.replace('"', "\"\"")))
                .collect::<Vec<_>>()
                .join(", ");
            drop_rebuild_triggers(&tx, &episode_objects)?;
            tx.execute_batch(&format!(
                "INSERT INTO notification_episode_v164({episode_columns}) \
                 SELECT {episode_columns} FROM notification_episode; \
                 DROP TABLE notification_episode; \
                 ALTER TABLE notification_episode_v164 RENAME TO notification_episode;"
            ))?;
            restore_rebuild_schema_objects(&tx, "notification_episode", episode_objects)?;

            let occurrence_schema: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='notification_occurrence'",
                [],
                |row| row.get(0),
            )?;
            let occurrence_objects =
                migration_schema_objects(&tx, "notification_occurrence", true)?;
            let occurrence_v164 = occurrence_schema
                .replace(
                    "CREATE TABLE \"notification_occurrence\"",
                    "CREATE TABLE notification_occurrence_v164",
                )
                .replace(
                    "CREATE TABLE notification_occurrence (",
                    "CREATE TABLE notification_occurrence_v164 (",
                )
                .replacen(
                    "'approval', 'camp_message', 'camp_turn'",
                    "'approval', 'camp_message', 'camp_turn', 'agent_run'",
                    1,
                )
                .replacen(
                    "camp_turn_id TEXT,\n                source_message_id TEXT,",
                    "camp_turn_id TEXT,\n                agent_run_id TEXT,\n                source_message_id TEXT,",
                    1,
                )
                .replacen(
                    "(semantic = 'user_mention' AND source_type = 'camp_message'\n                        AND source_message_id = source_id AND approval_id IS NULL)",
                    "(semantic = 'user_mention' AND source_type = 'camp_message'\n                        AND source_message_id = source_id AND approval_id IS NULL\n                        AND agent_run_id IS NULL)",
                    1,
                )
                .replacen(
                    "(semantic IN ('turn_completed', 'turn_failed', 'turn_incomplete')\n                        AND source_type = 'camp_turn' AND camp_turn_id = source_id\n                        AND source_message_id IS NULL AND approval_id IS NULL)",
                    "(semantic IN ('turn_completed', 'turn_failed', 'turn_incomplete')\n                        AND source_message_id IS NULL AND approval_id IS NULL\n                        AND ((source_type = 'camp_turn' AND camp_turn_id = source_id\n                              AND agent_run_id IS NULL)\n                          OR (source_type = 'agent_run' AND agent_run_id = source_id\n                              AND camp_turn_id IS NULL)))",
                    1,
                )
                .replacen(
                    "(semantic = 'approval_pending' AND source_type = 'approval'\n                        AND approval_id = source_id AND source_message_id IS NULL)",
                    "(semantic = 'approval_pending' AND source_type = 'approval'\n                        AND approval_id = source_id AND source_message_id IS NULL\n                        AND agent_run_id IS NULL)",
                    1,
                );
            anyhow::ensure!(
                occurrence_v164.contains("CREATE TABLE notification_occurrence_v164")
                    && occurrence_v164.contains("'agent_run'")
                    && occurrence_v164.contains("agent_run_id = source_id"),
                "v164 could not extend Notification Occurrence AgentRun source"
            );
            tx.execute_batch(&occurrence_v164)?;
            let occurrence_columns = table_columns(&tx, "notification_occurrence")?
                .into_iter()
                .map(|column| format!("\"{}\"", column.replace('"', "\"\"")))
                .collect::<Vec<_>>()
                .join(", ");
            drop_rebuild_triggers(&tx, &occurrence_objects)?;
            tx.execute_batch(&format!(
                "INSERT INTO notification_occurrence_v164({occurrence_columns}) \
                 SELECT {occurrence_columns} FROM notification_occurrence; \
                 DROP TABLE notification_occurrence; \
                 ALTER TABLE notification_occurrence_v164 RENAME TO notification_occurrence;"
            ))?;
            restore_rebuild_schema_objects(&tx, "notification_occurrence", occurrence_objects)?;

            tx.execute_batch(
                r#"
                CREATE TRIGGER notification_agent_run_terminal_insert
                AFTER INSERT ON agent_run
                WHEN NEW.invocation_kind = 'batch'
                  AND NEW.camp_id IS NOT NULL
                  AND NEW.camp_turn_id IS NULL
                  AND NEW.status IN ('succeeded', 'failed', 'cancelled')
                  AND NOT (NEW.status = 'cancelled' AND NEW.cancel_requested_at IS NOT NULL)
                BEGIN
                    UPDATE notification_change_clock
                    SET current_sequence = current_sequence + 1 WHERE singleton = 1;

                    INSERT INTO notification_episode(
                        id, aggregation_key, recipient_user_id, kind, camp_id,
                        camp_turn_id, agent_run_id, source_message_id, approval_generation,
                        version, attention_revision, created_change_sequence,
                        last_change_sequence, sort_at, created_at, updated_at
                    ) VALUES (
                        lower(hex(randomblob(16))), 'agent-run:local_user:' || NEW.id,
                        'local_user', 'collaboration', NEW.camp_id, NULL, NEW.id, NULL, NULL,
                        0, 0,
                        (SELECT current_sequence FROM notification_change_clock WHERE singleton = 1),
                        (SELECT current_sequence FROM notification_change_clock WHERE singleton = 1),
                        COALESCE(NEW.ended_at, NEW.updated_at),
                        COALESCE(NEW.ended_at, NEW.updated_at),
                        COALESCE(NEW.ended_at, NEW.updated_at)
                    ) ON CONFLICT(aggregation_key) DO NOTHING;

                    INSERT INTO notification_occurrence(
                        id, episode_id, recipient_user_id, semantic,
                        source_type, source_id, source_revision, camp_id,
                        camp_turn_id, agent_run_id, source_message_id, approval_id,
                        admitted_episode_version, admitted_attention_revision,
                        admitted_change_sequence, occurred_at
                    )
                    SELECT lower(hex(randomblob(16))), episode.id, 'local_user',
                           CASE NEW.status WHEN 'succeeded' THEN 'turn_completed'
                                WHEN 'failed' THEN 'turn_failed' ELSE 'turn_incomplete' END,
                           'agent_run', NEW.id, NEW.version, NEW.camp_id,
                           NULL, NEW.id, NULL, NULL, episode.version + 1,
                           episode.attention_revision + 1,
                           clock.current_sequence, COALESCE(NEW.ended_at, NEW.updated_at)
                    FROM notification_episode AS episode
                    JOIN notification_change_clock AS clock ON clock.singleton = 1
                    WHERE episode.aggregation_key = 'agent-run:local_user:' || NEW.id
                    ON CONFLICT(
                        recipient_user_id, semantic, source_type, source_id, source_revision
                    ) DO NOTHING;
                END;

                CREATE TRIGGER notification_agent_run_terminal_update
                AFTER UPDATE OF status ON agent_run
                WHEN NEW.invocation_kind = 'batch'
                  AND NEW.camp_id IS NOT NULL
                  AND NEW.camp_turn_id IS NULL
                  AND OLD.status NOT IN ('succeeded', 'failed', 'cancelled')
                  AND NEW.status IN ('succeeded', 'failed', 'cancelled')
                  AND NOT (NEW.status = 'cancelled' AND NEW.cancel_requested_at IS NOT NULL)
                BEGIN
                    UPDATE notification_change_clock
                    SET current_sequence = current_sequence + 1 WHERE singleton = 1;

                    INSERT INTO notification_episode(
                        id, aggregation_key, recipient_user_id, kind, camp_id,
                        camp_turn_id, agent_run_id, source_message_id, approval_generation,
                        version, attention_revision, created_change_sequence,
                        last_change_sequence, sort_at, created_at, updated_at
                    ) VALUES (
                        lower(hex(randomblob(16))), 'agent-run:local_user:' || NEW.id,
                        'local_user', 'collaboration', NEW.camp_id, NULL, NEW.id, NULL, NULL,
                        0, 0,
                        (SELECT current_sequence FROM notification_change_clock WHERE singleton = 1),
                        (SELECT current_sequence FROM notification_change_clock WHERE singleton = 1),
                        COALESCE(NEW.ended_at, NEW.updated_at),
                        COALESCE(NEW.ended_at, NEW.updated_at),
                        COALESCE(NEW.ended_at, NEW.updated_at)
                    ) ON CONFLICT(aggregation_key) DO NOTHING;

                    INSERT INTO notification_occurrence(
                        id, episode_id, recipient_user_id, semantic,
                        source_type, source_id, source_revision, camp_id,
                        camp_turn_id, agent_run_id, source_message_id, approval_id,
                        admitted_episode_version, admitted_attention_revision,
                        admitted_change_sequence, occurred_at
                    )
                    SELECT lower(hex(randomblob(16))), episode.id, 'local_user',
                           CASE NEW.status WHEN 'succeeded' THEN 'turn_completed'
                                WHEN 'failed' THEN 'turn_failed' ELSE 'turn_incomplete' END,
                           'agent_run', NEW.id, NEW.version, NEW.camp_id,
                           NULL, NEW.id, NULL, NULL, episode.version + 1,
                           episode.attention_revision + 1,
                           clock.current_sequence, COALESCE(NEW.ended_at, NEW.updated_at)
                    FROM notification_episode AS episode
                    JOIN notification_change_clock AS clock ON clock.singleton = 1
                    WHERE episode.aggregation_key = 'agent-run:local_user:' || NEW.id
                    ON CONFLICT(
                        recipient_user_id, semantic, source_type, source_id, source_revision
                    ) DO NOTHING;
                END;

                DROP TRIGGER notification_completion_satisfied_by_user_turn;
                CREATE TRIGGER notification_completion_satisfied_by_user_turn
                AFTER INSERT ON camp_message
                WHEN NEW.author_type = 'user' AND NEW.author_id = 'local_user'
                BEGIN
                    UPDATE notification_occurrence_disposition
                    SET satisfied_at = NEW.created_at, updated_at = NEW.created_at
                    WHERE satisfied_at IS NULL AND occurrence_id IN (
                        SELECT occurrence.id
                        FROM notification_occurrence AS occurrence
                        LEFT JOIN camp_turn ON camp_turn.id = occurrence.camp_turn_id
                        LEFT JOIN agent_run ON agent_run.id = occurrence.agent_run_id
                        WHERE occurrence.camp_id = NEW.camp_id
                          AND occurrence.semantic = 'turn_completed'
                          AND occurrence.occurred_at <= NEW.created_at
                          AND (
                              (occurrence.source_type = 'camp_turn'
                               AND NEW.camp_turn_id IS NOT NULL
                               AND camp_turn.kind <> 'single_chat'
                               AND occurrence.camp_turn_id <> NEW.camp_turn_id)
                              OR
                              (occurrence.source_type = 'agent_run'
                               AND agent_run.invocation_kind = 'batch'
                               AND agent_run.anchor_message_id <> NEW.id)
                          )
                    );
                END;

                INSERT INTO schema_migration(version, applied_at)
                VALUES (164, datetime('now'));
                UPDATE rovai_data_contract
                SET projection_schema_version = 114,
                    reset_reason = NULL, updated_at = datetime('now')
                WHERE singleton = 1;
                "#,
            )?;

            anyhow::ensure!(
                agent_run_notification_v164_schema_matches(&tx)?,
                "AgentRun Notification migration did not create the required schema"
            );
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker)
                        if marker.contract_version == "v1.60"
                            && marker.projection_schema_version == 114
                ),
                "AgentRun Notification migration failed source schema admission"
            );
            validate_migration_foreign_keys(
                &tx,
                &["notification_episode", "notification_occurrence"],
            )?;
            tx.commit()?;
            Ok(())
        })();
        let foreign_keys_result = self.connection.execute_batch("PRAGMA foreign_keys=ON;");
        result?;
        foreign_keys_result?;
        Ok(())
    }

    pub(super) fn migrate_single_chat_operation_policy_v165(&mut self) -> Result<()> {
        self.connection.execute_batch("PRAGMA foreign_keys=OFF;")?;
        let result = (|| -> Result<()> {
            let tx = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker)
                        if marker.contract_version == "v1.60"
                            && marker.projection_schema_version == 114
                ),
                "Single Chat operation-policy migration requires the exact v1.60/schema 114 source"
            );

            let source_schema: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'agent_run'",
                [],
                |row| row.get(0),
            )?;
            let objects = migration_schema_objects(&tx, "agent_run", true)?;
            let target_schema = if source_schema.contains("CREATE TABLE \"agent_run\"") {
                source_schema.replacen(
                    "CREATE TABLE \"agent_run\"",
                    "CREATE TABLE agent_run_v165",
                    1,
                )
            } else {
                source_schema.replacen("CREATE TABLE agent_run", "CREATE TABLE agent_run_v165", 1)
            };
            let target_schema = target_schema
                .replacen(
                    "CHECK(operation_policy_version = 1)",
                    "CHECK(operation_policy_version IN (1, 2))",
                    1,
                )
                .replacen(
                    "AND operation_policy = 'single_chat_v1'\n                        AND destination_conversation_id = conversation_id",
                    "AND operation_policy = 'single_chat_v1'\n                        AND operation_policy_version IN (1, 2)\n                        AND destination_conversation_id = conversation_id",
                    1,
                )
                .replacen(
                    "AND operation_policy = 'camp_member_v1'\n                        AND destination_conversation_id IS NULL",
                    "AND operation_policy = 'camp_member_v1'\n                        AND operation_policy_version = 1\n                        AND destination_conversation_id IS NULL",
                    1,
                );
            anyhow::ensure!(
                target_schema.contains("CREATE TABLE agent_run_v165")
                    && target_schema.contains("CHECK(operation_policy_version IN (1, 2))")
                    && target_schema.contains(
                        "operation_policy = 'single_chat_v1'\n                        AND operation_policy_version IN (1, 2)"
                    )
                    && target_schema.contains(
                        "operation_policy = 'camp_member_v1'\n                        AND operation_policy_version = 1"
                    ),
                "v165 could not extend the Single Chat operation-policy schema"
            );
            tx.execute_batch(&target_schema)
                .context("v165 failed to create the replacement AgentRun table")?;
            let columns = table_columns(&tx, "agent_run")?
                .into_iter()
                .map(|column| format!("\"{}\"", column.replace('"', "\"\"")))
                .collect::<Vec<_>>()
                .join(", ");
            drop_rebuild_triggers(&tx, &objects)?;
            tx.execute_batch(&format!(
                r#"
                INSERT INTO agent_run_v165({columns}) SELECT {columns} FROM agent_run;
                DROP TABLE agent_run;
                ALTER TABLE agent_run_v165 RENAME TO agent_run;
                "#,
            ))
            .context("v165 failed to replace the AgentRun table")?;
            restore_rebuild_schema_objects(&tx, "agent_run", objects)
                .context("v165 failed to restore AgentRun indexes or triggers")?;

            tx.execute_batch(
                r#"
                INSERT INTO schema_migration(version, applied_at)
                VALUES (165, datetime('now'));
                UPDATE rovai_data_contract
                SET contract_version = 'v1.61', projection_schema_version = 115,
                    reset_reason = NULL, updated_at = datetime('now')
                WHERE singleton = 1;
                "#,
            )?;
            anyhow::ensure!(
                single_chat_operation_policy_v165_schema_matches(&tx)?,
                "Single Chat operation-policy migration did not create the required schema"
            );
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker)
                        if marker.contract_version == "v1.61"
                            && marker.projection_schema_version == 115
                ),
                "Single Chat operation-policy migration failed v1.61/schema 115 source admission"
            );
            validate_migration_foreign_keys(&tx, &["agent_run"])?;
            tx.commit()?;
            Ok(())
        })();
        let foreign_keys_result = self.connection.execute_batch("PRAGMA foreign_keys=ON;");
        result?;
        foreign_keys_result?;
        Ok(())
    }

    pub(super) fn migrate_default_recipient_mention_v166(&mut self) -> Result<()> {
        self.connection.execute_batch("PRAGMA foreign_keys=OFF;")?;
        let result = (|| -> Result<()> {
            let tx = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker)
                        if marker.contract_version == "v1.61"
                            && marker.projection_schema_version == 115
                ),
                "Default Recipient Mention migration requires the exact v1.61/schema 115 source"
            );

            let manifest_schema: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'context_manifest'",
                [],
                |row| row.get(0),
            )?;
            let previous_batch_fact_branch = "(context_manifest_version = 26 AND formatter_version = 26 AND run_facts_schema_version = 5 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))";
            let next_batch_fact_branch = "(context_manifest_version = 27 AND formatter_version = 27 AND run_facts_schema_version = 5 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))";
            let manifest_v166 = manifest_schema
                .replace(
                    "CREATE TABLE \"context_manifest\"",
                    "CREATE TABLE context_manifest_v166",
                )
                .replace(
                    "CREATE TABLE context_manifest (",
                    "CREATE TABLE context_manifest_v166 (",
                )
                .replace(
                    "formatter_version IN (20, 21, 22, 23, 24, 25, 26)",
                    "formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27)",
                )
                .replace(
                    "context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26)",
                    "context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27)",
                )
                .replace(
                    "CHECK(context_delivery_profile_version IN (4, 5, 6, 7))",
                    "CHECK(context_delivery_profile_version IN (4, 5, 6, 7, 8))",
                )
                .replace(
                    previous_batch_fact_branch,
                    &format!("{next_batch_fact_branch}\n OR\n {previous_batch_fact_branch}"),
                );
            anyhow::ensure!(
                manifest_v166.contains("CREATE TABLE context_manifest_v166")
                    && manifest_v166.contains(next_batch_fact_branch)
                    && manifest_v166
                        .contains("formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27)")
                    && manifest_v166
                        .contains("context_delivery_profile_version IN (4, 5, 6, 7, 8)"),
                "v166 could not extend the ContextManifest schema"
            );
            let manifest_objects = migration_schema_objects(&tx, "context_manifest", true)?;
            tx.execute_batch(&manifest_v166)
                .context("v166 failed to create the replacement ContextManifest table")?;
            let manifest_columns = table_columns(&tx, "context_manifest")?
                .into_iter()
                .map(|column| format!("\"{}\"", column.replace('"', "\"\"")))
                .collect::<Vec<_>>()
                .join(", ");
            drop_rebuild_triggers(&tx, &manifest_objects)?;
            tx.execute_batch(&format!(
                "INSERT INTO context_manifest_v166({manifest_columns}) \
                 SELECT {manifest_columns} FROM context_manifest; \
                 DROP TABLE context_manifest; \
                 ALTER TABLE context_manifest_v166 RENAME TO context_manifest;"
            ))?;
            restore_rebuild_schema_objects(
                &tx,
                "context_manifest",
                manifest_objects
                    .into_iter()
                    .filter(|(_, name, _)| {
                        !matches!(
                            name.as_str(),
                            "context_manifest_v26_only_insert"
                                | "context_manifest_quote_profile_insert"
                                | "runtime_input_delivery_attachment_auth_insert"
                        )
                    })
                    .collect(),
            )?;
            tx.execute_batch(
                r#"
                ALTER TABLE agent_run_input
                    ADD COLUMN context_manifest_version INTEGER
                    CHECK(context_manifest_version IN (26, 27));
                ALTER TABLE agent_run_input
                    ADD COLUMN default_recipient_display_name TEXT;
                UPDATE agent_run_input SET context_manifest_version = 26;

                CREATE TRIGGER agent_run_input_v27_only_insert
                BEFORE INSERT ON agent_run_input
                WHEN NEW.context_manifest_version IS NOT 27
                BEGIN
                    SELECT RAISE(
                        ABORT,
                        'new public Camp AgentRunInput must use ContextManifest v27'
                    );
                END;

                CREATE TRIGGER agent_run_input_context_projection_immutable
                BEFORE UPDATE OF context_manifest_version,
                                 default_recipient_display_name
                ON agent_run_input
                WHEN NEW.context_manifest_version IS NOT OLD.context_manifest_version
                  OR NEW.default_recipient_display_name
                     IS NOT OLD.default_recipient_display_name
                BEGIN
                    SELECT RAISE(
                        ABORT,
                        'AgentRunInput context projection snapshot is immutable'
                    );
                END;

                DROP TRIGGER IF EXISTS context_manifest_v26_only_insert;
                DROP TRIGGER IF EXISTS runtime_input_delivery_attachment_auth_insert;

                CREATE TRIGGER context_manifest_v27_only_insert
                BEFORE INSERT ON context_manifest
                WHEN NOT (
                    (NEW.context_manifest_version IN (26, 27)
                     AND EXISTS(
                        SELECT 1
                        FROM agent_run AS batch_run
                        WHERE batch_run.id = NEW.agent_run_id
                          AND batch_run.invocation_kind = 'batch'
                          AND EXISTS(
                              SELECT 1 FROM agent_run_input AS batch_input
                              WHERE batch_input.agent_run_id = batch_run.id
                          )
                          AND NOT EXISTS(
                              SELECT 1 FROM agent_run_input AS batch_input
                              WHERE batch_input.agent_run_id = batch_run.id
                                AND batch_input.context_manifest_version
                                    IS NOT NEW.context_manifest_version
                          )
                     ))
                    OR
                    (NEW.context_manifest_version = 25
                     AND EXISTS(
                        SELECT 1 FROM agent_run
                        WHERE id = NEW.agent_run_id AND invocation_kind = 'single_chat'
                     ))
                    OR
                    (NEW.context_manifest_version IN (22, 23, 24, 25, 26)
                     AND NEW.formatter_version = NEW.context_manifest_version
                     AND EXISTS(
                        SELECT 1
                        FROM agent_run AS run
                        JOIN message_delivery AS delivery
                          ON delivery.id = run.trigger_message_delivery_id
                        WHERE run.id = NEW.agent_run_id
                          AND json_extract(
                              delivery.frozen_snapshot_json,
                              '$.frozenContext.manifestSelection.contextManifestVersion'
                          ) = NEW.context_manifest_version
                          AND json_extract(
                              delivery.frozen_snapshot_json,
                              '$.frozenContext.manifestSelection.contextDeliveryProfileVersion'
                          ) = NEW.context_delivery_profile_version
                          AND json_extract(
                              delivery.frozen_snapshot_json,
                              '$.frozenContext.renderedPayloadDigest'
                          ) = NEW.rendered_payload_digest
                     ))
                )
                BEGIN
                    SELECT RAISE(
                        ABORT,
                        'public Camp ContextManifest must match its frozen RunInput version; Single Chat remains v25'
                    );
                END;

                CREATE TRIGGER context_manifest_quote_profile_insert
                BEFORE INSERT ON context_manifest
                WHEN (NEW.context_manifest_version = 27
                      AND NEW.context_delivery_profile_version <> 8)
                  OR (NEW.context_manifest_version = 26
                      AND NEW.context_delivery_profile_version <> 7)
                  OR (NEW.context_manifest_version = 25
                      AND NEW.context_delivery_profile_version <> 6)
                  OR (NEW.context_manifest_version = 24
                      AND (NEW.context_delivery_profile_version NOT IN (5, 6)
                          OR (NEW.context_delivery_profile_version = 6
                              AND NEW.camp_attachment_view_receipt_version IS NOT 2)))
                  OR (NEW.context_manifest_version = 23
                      AND NEW.context_delivery_profile_version <> 5)
                  OR (NEW.context_manifest_version < 23
                      AND NEW.context_delivery_profile_version <> 4)
                BEGIN
                    SELECT RAISE(ABORT, 'ContextManifest profile pairing is invalid');
                END;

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
                          AND context_manifest_version IN (24, 25, 26, 27)
                          AND camp_attachment_view_receipt_version IS NULL
                     ))
                )
                BEGIN
                    SELECT RAISE(
                        ABORT,
                        'Runtime Input Delivery attachment evidence does not match its manifest'
                    );
                END;

                INSERT INTO schema_migration(version, applied_at)
                VALUES (166, datetime('now'));
                UPDATE rovai_data_contract
                SET projection_schema_version = 116,
                    reset_reason = NULL, updated_at = datetime('now')
                WHERE singleton = 1;
                "#,
            )?;

            anyhow::ensure!(
                default_recipient_mention_v166_schema_matches(&tx)?,
                "Default Recipient Mention migration did not create the required schema"
            );
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker)
                        if marker.contract_version == "v1.61"
                            && marker.projection_schema_version == 116
                ),
                "Default Recipient Mention migration failed v1.61/schema 116 source admission"
            );
            validate_migration_foreign_keys(&tx, &["context_manifest"])?;
            tx.commit()?;
            Ok(())
        })();
        let foreign_keys_result = self.connection.execute_batch("PRAGMA foreign_keys=ON;");
        result?;
        foreign_keys_result?;
        Ok(())
    }

    pub(super) fn migrate_task_description_v167(&mut self) -> Result<()> {
        self.connection.execute_batch("PRAGMA foreign_keys=OFF;")?;
        let result = (|| -> Result<()> {
            let tx = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker)
                        if marker.contract_version == "v1.61"
                            && marker.projection_schema_version == 116
                ),
                "Task description migration requires the exact v1.61/schema 116 source"
            );

            let source_schema: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'task'",
                [],
                |row| row.get(0),
            )?;
            let objects = migration_schema_objects(&tx, "task", true)?;
            let target_schema = if source_schema.contains("CREATE TABLE \"task\"") {
                source_schema.replacen("CREATE TABLE \"task\"", "CREATE TABLE task_v167", 1)
            } else {
                source_schema.replacen("CREATE TABLE task", "CREATE TABLE task_v167", 1)
            }
            .replacen(
                "CHECK(length(description) <= 8000)",
                "CHECK(length(description) <= 16000)",
                1,
            );
            anyhow::ensure!(
                target_schema.contains("CREATE TABLE task_v167")
                    && target_schema.contains("CHECK(length(description) <= 16000)")
                    && !target_schema.contains("CHECK(length(description) <= 8000)"),
                "v167 could not extend the Task description schema"
            );
            tx.execute_batch(&target_schema)
                .context("v167 failed to create the replacement Task table")?;
            let columns = table_columns(&tx, "task")?
                .into_iter()
                .map(|column| format!("\"{}\"", column.replace('"', "\"\"")))
                .collect::<Vec<_>>()
                .join(", ");
            drop_rebuild_triggers(&tx, &objects)?;
            tx.execute_batch(&format!(
                r#"
                INSERT INTO task_v167({columns}) SELECT {columns} FROM task;
                DROP TABLE task;
                ALTER TABLE task_v167 RENAME TO task;
                "#,
            ))
            .context("v167 failed to replace the Task table")?;
            restore_rebuild_schema_objects(&tx, "task", objects)
                .context("v167 failed to restore Task indexes or triggers")?;

            tx.execute_batch(
                r#"
                INSERT INTO schema_migration(version, applied_at)
                VALUES (167, datetime('now'));
                UPDATE rovai_data_contract
                SET contract_version = 'v1.63', projection_schema_version = 117,
                    reset_reason = NULL, updated_at = datetime('now')
                WHERE singleton = 1;
                "#,
            )?;
            anyhow::ensure!(
                task_description_v167_schema_matches(&tx)?,
                "Task description migration did not create the required schema"
            );
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker)
                        if marker.contract_version == "v1.63"
                            && marker.projection_schema_version == 117
                ),
                "Task description migration failed v1.63/schema 117 source admission"
            );
            validate_migration_foreign_keys(&tx, &["task"])?;
            tx.commit()?;
            Ok(())
        })();
        let foreign_keys_result = self.connection.execute_batch("PRAGMA foreign_keys=ON;");
        result?;
        foreign_keys_result?;
        Ok(())
    }

    pub(super) fn migrate_execution_lifecycle_v168(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        anyhow::ensure!(
            matches!(
                classify_database_contract(&transaction)?,
                DatabaseContractClassification::SupportedMigrationSource(ref marker)
                    if marker.contract_version == "v1.63"
                        && marker.projection_schema_version == 117
            ),
            "Execution lifecycle migration requires the exact v1.63/schema 117 source"
        );
        transaction.execute_batch(
            r#"
            ALTER TABLE agent_run ADD COLUMN
                execution_evidence_change_sequence INTEGER NOT NULL DEFAULT 0
                CHECK(execution_evidence_change_sequence >= 0);

            ALTER TABLE agent_run_execution_evidence ADD COLUMN operation_id TEXT;
            ALTER TABLE agent_run_execution_evidence ADD COLUMN revision INTEGER
                CHECK(revision IS NULL OR revision >= 1);
            ALTER TABLE agent_run_execution_evidence ADD COLUMN change_sequence INTEGER
                CHECK(change_sequence IS NULL OR change_sequence >= 1);
            ALTER TABLE agent_run_execution_evidence ADD COLUMN input_preview_json TEXT
                CHECK(input_preview_json IS NULL OR json_valid(input_preview_json));
            ALTER TABLE agent_run_execution_evidence ADD COLUMN input_blob_id TEXT
                REFERENCES managed_blob(id);
            ALTER TABLE agent_run_execution_evidence ADD COLUMN input_byte_count INTEGER
                CHECK(input_byte_count IS NULL OR input_byte_count >= 0);
            ALTER TABLE agent_run_execution_evidence ADD COLUMN input_content_state TEXT
                CHECK(input_content_state IS NULL OR input_content_state IN (
                    'inline', 'blob', 'too_large', 'unavailable'
                ));
            ALTER TABLE agent_run_execution_evidence ADD COLUMN result_preview_json TEXT
                CHECK(result_preview_json IS NULL OR json_valid(result_preview_json));
            ALTER TABLE agent_run_execution_evidence ADD COLUMN result_blob_id TEXT
                REFERENCES managed_blob(id);
            ALTER TABLE agent_run_execution_evidence ADD COLUMN result_byte_count INTEGER
                CHECK(result_byte_count IS NULL OR result_byte_count >= 0);
            ALTER TABLE agent_run_execution_evidence ADD COLUMN result_content_state TEXT
                CHECK(result_content_state IS NULL OR result_content_state IN (
                    'inline', 'blob', 'too_large', 'unavailable'
                ));
            ALTER TABLE agent_run_execution_evidence ADD COLUMN updated_at TEXT;

            CREATE UNIQUE INDEX agent_run_execution_evidence_operation_unique
                ON agent_run_execution_evidence(operation_id)
                WHERE operation_id IS NOT NULL;
            CREATE UNIQUE INDEX agent_run_execution_evidence_change_unique
                ON agent_run_execution_evidence(agent_run_id, change_sequence)
                WHERE change_sequence IS NOT NULL;
            CREATE INDEX agent_run_execution_evidence_change_idx
                ON agent_run_execution_evidence(agent_run_id, change_sequence);
            CREATE INDEX agent_run_execution_evidence_input_blob_idx
                ON agent_run_execution_evidence(input_blob_id)
                WHERE input_blob_id IS NOT NULL;
            CREATE INDEX agent_run_execution_evidence_result_blob_idx
                ON agent_run_execution_evidence(result_blob_id)
                WHERE result_blob_id IS NOT NULL;

            CREATE TABLE agent_run_execution_epoch_state (
                agent_run_id TEXT NOT NULL REFERENCES agent_run(id) ON DELETE CASCADE,
                execution_epoch INTEGER NOT NULL CHECK(execution_epoch >= 0),
                file_facts_change_sequence INTEGER NOT NULL DEFAULT 0
                    CHECK(file_facts_change_sequence >= 0),
                updated_at TEXT NOT NULL,
                PRIMARY KEY(agent_run_id, execution_epoch)
            );

            ALTER TABLE agent_run_file_change_projection ADD COLUMN
                source_change_sequence INTEGER NOT NULL DEFAULT 0
                CHECK(source_change_sequence >= 0);
            ALTER TABLE agent_run_file_change_projection ADD COLUMN
                revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1);
            ALTER TABLE agent_run_file_change_projection ADD COLUMN updated_at TEXT;
            ALTER TABLE agent_run_file_change_projection ADD COLUMN
                last_attempted_source_change_sequence INTEGER
                CHECK(last_attempted_source_change_sequence IS NULL
                      OR last_attempted_source_change_sequence >= 0);
            ALTER TABLE agent_run_file_change_projection ADD COLUMN last_error_code TEXT;
            UPDATE agent_run_file_change_projection SET updated_at = created_at;

            ALTER TABLE managed_blob ADD COLUMN gc_candidate_at TEXT;
            ALTER TABLE managed_blob ADD COLUMN gc_candidate_owner TEXT
                CHECK(gc_candidate_owner IS NULL OR gc_candidate_owner IN (
                    'execution_lifecycle', 'file_change_projection'
                ));
            CREATE INDEX managed_blob_gc_candidate_idx
                ON managed_blob(gc_candidate_at, id)
                WHERE gc_candidate_at IS NOT NULL;

            INSERT INTO schema_migration(version, applied_at)
            VALUES (168, datetime('now'));
            UPDATE rovai_data_contract
            SET contract_version = 'v1.64', projection_schema_version = 118,
                reset_reason = NULL, updated_at = datetime('now')
            WHERE singleton = 1;
            "#,
        )?;
        anyhow::ensure!(
            execution_lifecycle_v168_schema_matches(&transaction)?,
            "Execution lifecycle migration did not create the required schema"
        );
        anyhow::ensure!(
            matches!(
                classify_database_contract(&transaction)?,
                DatabaseContractClassification::SupportedMigrationSource(ref marker)
                    if marker.contract_version == "v1.64"
                        && marker.projection_schema_version == 118
            ),
            "Execution lifecycle migration failed v1.64/schema 118 source admission"
        );
        validate_migration_foreign_keys(
            &transaction,
            &[
                "agent_run_execution_evidence",
                "agent_run_execution_epoch_state",
            ],
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_camp_deletion_v169(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        anyhow::ensure!(
            matches!(
                classify_database_contract(&transaction)?,
                DatabaseContractClassification::SupportedMigrationSource(ref marker)
                    if marker.contract_version == "v1.64"
                        && marker.projection_schema_version == 118
            ),
            "Camp deletion migration requires the exact v1.64/schema 118 source"
        );
        transaction.execute_batch(
            r#"
            ALTER TABLE camp ADD COLUMN deletion_operation_id TEXT;
            ALTER TABLE camp ADD COLUMN deletion_requested_at TEXT;
            ALTER TABLE camp ADD COLUMN deletion_attempt_count INTEGER NOT NULL DEFAULT 0
                CHECK(deletion_attempt_count >= 0);
            ALTER TABLE camp ADD COLUMN deletion_next_attempt_at TEXT;
            ALTER TABLE camp ADD COLUMN deletion_last_error_code TEXT;
            ALTER TABLE camp ADD COLUMN deletion_attention_required INTEGER NOT NULL DEFAULT 0
                CHECK(deletion_attention_required IN (0, 1));
            ALTER TABLE camp ADD COLUMN deletion_attention_revision INTEGER NOT NULL DEFAULT 0
                CHECK(deletion_attention_revision >= 0);

            CREATE UNIQUE INDEX camp_deletion_operation_unique
                ON camp(deletion_operation_id)
                WHERE deletion_operation_id IS NOT NULL;
            CREATE INDEX camp_deletion_due_idx
                ON camp(deletion_attention_required, deletion_next_attempt_at,
                        deletion_requested_at, id)
                WHERE deletion_operation_id IS NOT NULL;

            ALTER TABLE camp_attachment_view_operation
                ADD COLUMN deletion_attempt_count INTEGER NOT NULL DEFAULT 0
                    CHECK(deletion_attempt_count >= 0);
            ALTER TABLE camp_attachment_view_operation
                ADD COLUMN deletion_next_attempt_at TEXT;
            ALTER TABLE camp_attachment_view_operation
                ADD COLUMN deletion_attention_required INTEGER NOT NULL DEFAULT 0
                    CHECK(deletion_attention_required IN (0, 1));
            ALTER TABLE camp_attachment_view_operation
                ADD COLUMN deletion_attention_revision INTEGER NOT NULL DEFAULT 0
                    CHECK(deletion_attention_revision >= 0);
            CREATE INDEX camp_attachment_cleanup_due_idx
                ON camp_attachment_view_operation(
                    deletion_attention_required, deletion_next_attempt_at, created_at, id
                )
                WHERE kind = 'camp_delete_cleanup'
                  AND status NOT IN ('completed', 'rolled_back');

            CREATE INDEX agent_run_camp_delete_idx
                ON agent_run(camp_id, id)
                WHERE camp_id IS NOT NULL;

            INSERT INTO schema_migration(version, applied_at)
            VALUES (169, datetime('now'));
            UPDATE rovai_data_contract
            SET contract_version = 'v1.65', projection_schema_version = 119,
                reset_reason = NULL, updated_at = datetime('now')
            WHERE singleton = 1;
            "#,
        )?;
        anyhow::ensure!(
            camp_deletion_v169_schema_matches(&transaction)?,
            "Camp deletion migration did not create the required schema"
        );
        anyhow::ensure!(
            matches!(
                classify_database_contract(&transaction)?,
                DatabaseContractClassification::SupportedMigrationSource(ref marker)
                    if marker.contract_version == "v1.65"
                        && marker.projection_schema_version == 119
            ),
            "Camp deletion migration failed v1.65/schema 119 source admission"
        );
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_tool_output_v170(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        anyhow::ensure!(
            matches!(
                classify_database_contract(&transaction)?,
                DatabaseContractClassification::SupportedMigrationSource(ref marker)
                    if marker.contract_version == "v1.65"
                        && marker.projection_schema_version == 119
            ),
            "Tool output migration requires the exact v1.65/schema 119 source"
        );
        transaction.execute_batch(
            r#"
            ALTER TABLE agent_run_execution_evidence
                ADD COLUMN output_truncated INTEGER
                    CHECK(output_truncated IS NULL OR output_truncated IN (0, 1));

            INSERT INTO schema_migration(version, applied_at)
            VALUES (170, datetime('now'));
            UPDATE rovai_data_contract
            SET contract_version = 'v1.66', projection_schema_version = 120,
                reset_reason = NULL, updated_at = datetime('now')
            WHERE singleton = 1;
            "#,
        )?;
        anyhow::ensure!(
            tool_output_v170_schema_matches(&transaction)?,
            "Tool output migration did not create the required schema"
        );
        anyhow::ensure!(
            matches!(
                classify_database_contract(&transaction)?,
                DatabaseContractClassification::SupportedMigrationSource(_)
            ),
            "Tool output migration failed v1.66/schema 120 source admission"
        );
        transaction.commit()?;
        Ok(())
    }
}

use super::*;

impl Database {
    pub(super) fn migrate_camp_message_agent_run_v163(&mut self) -> Result<()> {
        self.connection.execute_batch("PRAGMA foreign_keys=OFF;")?;
        let result = (|| -> Result<()> {
            let tx = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            let marker = tx.query_row(
                "SELECT contract_version, projection_schema_version, classifier_version \
                 FROM rovai_data_contract WHERE singleton=1",
                [],
                |row| {
                    Ok(DatabaseContractMarker {
                        contract_version: row.get(0)?,
                        projection_schema_version: row.get(1)?,
                        classifier_version: row.get(2)?,
                    })
                },
            )?;
            let migrations = load_receipts(&tx)?;
            let legacy_delivery_first_v162 = legacy_delivery_first_v162_source(
                &marker,
                migrations,
                camp_message_agent_run_v163_schema_matches(&tx)?,
            );
            if legacy_delivery_first_v162 {
                mission_details::apply_workspace_lifecycle_schema(&tx)?;
                tx.execute_batch(
                    "INSERT INTO schema_migration VALUES(163,datetime('now')); \
                     UPDATE rovai_data_contract \
                     SET projection_schema_version=113,reset_reason=NULL,updated_at=datetime('now') \
                     WHERE singleton=1;",
                )?;
                let classification = classify_database_contract(&tx)?;
                anyhow::ensure!(
                    matches!(
                        &classification,
                        DatabaseContractClassification::SupportedMigrationSource(marker)
                            if marker.contract_version == "v1.60"
                                && marker.projection_schema_version == 113
                    ),
                    "legacy Delivery-first v162 convergence failed schema admission: \
                     classification={classification:?}, mission_workspace={}, delivery_first={}, context={}",
                    mission_details::v162_schema_matches(&tx)?,
                    camp_message_agent_run_v163_schema_matches(&tx)?,
                    mission_context::schema_matches_v163(&tx)?,
                );
                validate_migration_foreign_keys(&tx, &["mission_workspace"])?;
                tx.commit()?;
                return Ok(());
            }
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker)
                        if marker.contract_version == "v1.59"
                            && marker.projection_schema_version == 112
                ),
                "Camp Message / AgentRun migration requires the exact v1.59/schema 112 source"
            );

            tx.execute_batch(
                r#"
                ALTER TABLE camp_message ADD COLUMN origin_kind TEXT NOT NULL DEFAULT 'legacy'
                    CHECK(origin_kind IN (
                        'legacy', 'local_composer', 'agent', 'automation',
                        'channel', 'mission', 'system'
                    ));
                ALTER TABLE camp_message ADD COLUMN recall_state TEXT NOT NULL DEFAULT 'ineligible'
                    CHECK(recall_state IN ('ineligible', 'recallable', 'closed', 'withdrawn'));
                ALTER TABLE camp_message ADD COLUMN withdrawn_by_id TEXT;
                ALTER TABLE camp_message ADD COLUMN withdrawn_at TEXT;
                "#,
            )?;

            let source_schema: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'agent_run'",
                [],
                |row| row.get(0),
            )?;
            let objects = migration_schema_objects(&tx, "agent_run", true)?;
            let target_schema = if source_schema.contains("CREATE TABLE \"agent_run\"") {
                source_schema.replacen(
                    "CREATE TABLE \"agent_run\"",
                    "CREATE TABLE agent_run_v162",
                    1,
                )
            } else {
                source_schema.replacen("CREATE TABLE agent_run", "CREATE TABLE agent_run_v162", 1)
            };
            let target_schema = target_schema
                .replacen(
                    "camp_turn_id TEXT NOT NULL REFERENCES camp_turn(id)",
                    "camp_turn_id TEXT REFERENCES camp_turn(id)",
                    1,
                )
                .replacen(
                    "CHECK(invocation_kind IN ('direct', 'a2a', 'gather_completion', 'single_chat'))",
                    "CHECK(invocation_kind IN ('direct', 'a2a', 'gather_completion', 'single_chat', 'batch'))",
                    1,
                )
                .replacen(
                    "'camp_attachment_view_v1_clean_break'\n                    )",
                    "'camp_attachment_view_v1_clean_break',\n                        'camp_message_agent_run_v1_clean_break',\n                        'migrated_to_delivery_first_queue',\n                        'gather_removed'\n                    )",
                    1,
                )
                .replacen(
                    "destination_conversation_id TEXT REFERENCES conversation(id), workspace_preparing_at TEXT,",
                    r#"destination_conversation_id TEXT REFERENCES conversation(id),
                camp_id TEXT REFERENCES camp(id),
                anchor_message_id TEXT REFERENCES camp_message(id),
                current_public_tail_sequence INTEGER CHECK(current_public_tail_sequence >= 0),
                workspace_preparing_at TEXT,"#,
                    1,
                )
                .replacen(
                    r#"CHECK (
                        input_ready_at IS NULL
                        OR (
                            (trigger_camp_message_id IS NOT NULL)
                          + (trigger_conversation_message_id IS NOT NULL)
                           = 1
                        )
                    )"#,
                    r#"CHECK (
                        input_ready_at IS NULL
                        OR invocation_kind = 'batch'
                        OR (
                            (trigger_camp_message_id IS NOT NULL)
                          + (trigger_conversation_message_id IS NOT NULL)
                           = 1
                        )
                    ),
                    CHECK (
                        (invocation_kind = 'batch'
                            AND camp_id IS NOT NULL
                            AND camp_turn_id IS NULL
                            AND anchor_message_id IS NOT NULL
                            AND current_public_tail_sequence IS NOT NULL)
                        OR
                        (invocation_kind <> 'batch'
                            AND camp_id IS NULL
                            AND anchor_message_id IS NULL
                            AND current_public_tail_sequence IS NULL)
                    )"#,
                    1,
                );
            if !target_schema.contains("CREATE TABLE agent_run_v162")
                || !target_schema.contains("camp_turn_id TEXT REFERENCES camp_turn(id)")
                || !target_schema.contains("'batch'")
                || !target_schema.contains("current_public_tail_sequence")
                || !target_schema.contains("'migrated_to_delivery_first_queue'")
                || !target_schema.contains("'gather_removed'")
                || target_schema.contains("camp_turn_id TEXT NOT NULL REFERENCES camp_turn(id)")
            {
                anyhow::bail!("v162 could not extend the AgentRun schema");
            }
            tx.execute_batch(&target_schema)
                .context("v163 failed to create the replacement AgentRun table")?;
            let columns = table_columns(&tx, "agent_run")?
                .into_iter()
                .map(|column| format!("\"{}\"", column.replace('"', "\"\"")))
                .collect::<Vec<_>>()
                .join(", ");
            drop_rebuild_triggers(&tx, &objects)?;
            tx.execute_batch(&format!(
                r#"
                INSERT INTO agent_run_v162({columns}) SELECT {columns} FROM agent_run;
                DROP TABLE agent_run;
                ALTER TABLE agent_run_v162 RENAME TO agent_run;
                "#,
            ))
            .context("v163 failed to replace the AgentRun table")?;
            restore_rebuild_schema_objects(&tx, "agent_run", objects)
                .context("v163 failed to restore AgentRun indexes or triggers")?;

            // Execution consoles follow an AgentRun. New Delivery-first Runs have no
            // CampTurn, while historical consoles retain their original Turn link.
            let console_schema: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'channel_execution_console'",
                [],
                |row| row.get(0),
            )?;
            let console_objects = migration_schema_objects(&tx, "channel_execution_console", true)?;
            let console_v162 =
                if console_schema.contains("CREATE TABLE \"channel_execution_console\"") {
                    console_schema.replacen(
                        "CREATE TABLE \"channel_execution_console\"",
                        "CREATE TABLE channel_execution_console_v162",
                        1,
                    )
                } else {
                    console_schema.replacen(
                        "CREATE TABLE channel_execution_console",
                        "CREATE TABLE channel_execution_console_v162",
                        1,
                    )
                }
                .replacen(
                    "camp_turn_id TEXT NOT NULL REFERENCES camp_turn(id)",
                    "camp_turn_id TEXT REFERENCES camp_turn(id)",
                    1,
                );
            if !console_v162.contains("CREATE TABLE channel_execution_console_v162")
                || !console_v162.contains("camp_turn_id TEXT REFERENCES camp_turn(id)")
                || console_v162.contains("camp_turn_id TEXT NOT NULL REFERENCES camp_turn(id)")
            {
                anyhow::bail!("v162 could not detach execution consoles from CampTurn");
            }
            tx.execute_batch(&console_v162)?;
            drop_rebuild_triggers(&tx, &console_objects)?;
            tx.execute_batch(
                "INSERT INTO channel_execution_console_v162 SELECT * FROM channel_execution_console; \
                 DROP TABLE channel_execution_console; \
                 ALTER TABLE channel_execution_console_v162 RENAME TO channel_execution_console;",
            )?;
            restore_rebuild_schema_objects(&tx, "channel_execution_console", console_objects)?;
            tx.execute_batch(
                r#"
                DROP TRIGGER IF EXISTS channel_execution_console_identity_immutable;
                CREATE TRIGGER channel_execution_console_identity_immutable
                BEFORE UPDATE ON channel_execution_console
                FOR EACH ROW
                WHEN OLD.agent_run_id <> NEW.agent_run_id
                  OR OLD.request_id <> NEW.request_id
                  OR OLD.channel_conversation_id <> NEW.channel_conversation_id
                  OR OLD.camp_turn_id IS NOT NEW.camp_turn_id
                  OR OLD.agent_id <> NEW.agent_id
                  OR OLD.target_app_id <> NEW.target_app_id
                BEGIN
                    SELECT RAISE(ABORT, 'channel execution console identity is immutable');
                END;
                "#,
            )?;

            let manifest_schema: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'context_manifest'",
                [],
                |row| row.get(0),
            )?;
            let batch_fact_branch = "(context_manifest_version = 26 AND formatter_version = 26 AND run_facts_schema_version = 5 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))";
            let current_fact_branch = "(context_manifest_version = 25 AND formatter_version = 25 AND run_facts_schema_version = 4 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))";
            let manifest_v162 = manifest_schema
                .replace(
                    "CREATE TABLE \"context_manifest\"",
                    "CREATE TABLE context_manifest_v162",
                )
                .replace(
                    "CREATE TABLE context_manifest (",
                    "CREATE TABLE context_manifest_v162 (",
                )
                .replace(
                    "formatter_version IN (20, 21, 22, 23, 24, 25)",
                    "formatter_version IN (20, 21, 22, 23, 24, 25, 26)",
                )
                .replace(
                    "context_manifest_version IN (19, 20, 21, 22, 23, 24, 25)",
                    "context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26)",
                )
                .replace(
                    "run_facts_schema_version IN (1, 2, 3, 4)",
                    "run_facts_schema_version IN (1, 2, 3, 4, 5)",
                )
                .replace(
                    "CHECK(context_delivery_profile_version IN (4, 5, 6))",
                    "CHECK(context_delivery_profile_version IN (4, 5, 6, 7))",
                )
                .replace(
                    current_fact_branch,
                    &format!("{batch_fact_branch}\n OR\n {current_fact_branch}"),
                );
            if !manifest_v162.contains("CREATE TABLE context_manifest_v162")
                || !manifest_v162.contains(batch_fact_branch)
                || !manifest_v162.contains("formatter_version IN (20, 21, 22, 23, 24, 25, 26)")
                || !manifest_v162.contains("context_delivery_profile_version IN (4, 5, 6, 7)")
            {
                anyhow::bail!("v162 could not extend the ContextManifest schema");
            }
            let manifest_objects = migration_schema_objects(&tx, "context_manifest", true)?;
            tx.execute_batch(&manifest_v162)
                .context("v163 failed to create the replacement ContextManifest table")?;
            drop_rebuild_triggers(&tx, &manifest_objects)?;
            tx.execute_batch(
                "INSERT INTO context_manifest_v162 SELECT * FROM context_manifest; \
                 DROP TABLE context_manifest; \
                 ALTER TABLE context_manifest_v162 RENAME TO context_manifest;",
            )?;
            restore_rebuild_schema_objects(
                &tx,
                "context_manifest",
                manifest_objects
                    .into_iter()
                    .filter(|(_, name, _)| {
                        !matches!(
                            name.as_str(),
                            "context_manifest_v25_only_insert"
                                | "context_manifest_quote_profile_insert"
                                | "runtime_input_delivery_attachment_auth_insert"
                        )
                    })
                    .collect(),
            )?;
            tx.execute_batch(
                r#"
                DROP TRIGGER IF EXISTS runtime_input_delivery_attachment_auth_insert;
                CREATE TRIGGER context_manifest_v26_only_insert
                BEFORE INSERT ON context_manifest
                WHEN NOT (
                    (NEW.context_manifest_version = 26
                     AND EXISTS(
                        SELECT 1 FROM agent_run
                        WHERE id = NEW.agent_run_id AND invocation_kind = 'batch'
                     ))
                    OR
                    (NEW.context_manifest_version = 25
                     AND EXISTS(
                        SELECT 1 FROM agent_run
                        WHERE id = NEW.agent_run_id AND invocation_kind = 'single_chat'
                     ))
                    OR
                    (NEW.context_manifest_version IN (22, 23, 24, 25)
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
                        'new public Camp ContextManifest must use v26; Single Chat remains v25'
                    );
                END;

                CREATE TRIGGER context_manifest_quote_profile_insert
                BEFORE INSERT ON context_manifest
                WHEN (NEW.context_manifest_version = 26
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
                          AND context_manifest_version IN (24, 25, 26)
                          AND camp_attachment_view_receipt_version IS NULL
                     ))
                )
                BEGIN
                    SELECT RAISE(
                        ABORT,
                        'Runtime Input Delivery attachment evidence does not match its manifest'
                    );
                END;
                "#,
            )?;

            let channel_delivery_schema: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'channel_delivery'",
                [],
                |row| row.get(0),
            )?;
            let channel_delivery_objects = migration_schema_objects(&tx, "channel_delivery", true)?;
            let channel_delivery_v162 =
                if channel_delivery_schema.contains("CREATE TABLE \"channel_delivery\"") {
                    channel_delivery_schema.replacen(
                        "CREATE TABLE \"channel_delivery\"",
                        "CREATE TABLE channel_delivery_v162",
                        1,
                    )
                } else {
                    channel_delivery_schema.replacen(
                        "CREATE TABLE channel_delivery",
                        "CREATE TABLE channel_delivery_v162",
                        1,
                    )
                };
            let channel_delivery_v162 = channel_delivery_v162
                .replacen(
                    "pending_binding_id TEXT REFERENCES pending_camp_binding(id) ON DELETE CASCADE,",
                    "pending_binding_id TEXT REFERENCES pending_camp_binding(id) ON DELETE CASCADE,\n                channel_binding_id TEXT REFERENCES channel_conversation_binding(id) ON DELETE CASCADE,",
                    1,
                )
                .replacen(
                    r#"CHECK(
                    (request_id IS NOT NULL AND pending_binding_id IS NULL
                        AND delivery_kind <> 'project_selection')
                    OR (request_id IS NULL AND pending_binding_id IS NOT NULL
                        AND delivery_kind = 'project_selection')
                )"#,
                    r#"CHECK(
                    (request_id IS NOT NULL
                        AND pending_binding_id IS NULL
                        AND channel_binding_id IS NULL
                        AND delivery_kind <> 'project_selection')
                    OR (request_id IS NULL
                        AND pending_binding_id IS NOT NULL
                        AND channel_binding_id IS NULL
                        AND delivery_kind = 'project_selection')
                    OR (request_id IS NULL
                        AND pending_binding_id IS NULL
                        AND channel_binding_id IS NOT NULL
                        AND delivery_kind IN ('agent_output', 'agent_attachment'))
                )"#,
                    1,
                );
            if !channel_delivery_v162.contains("CREATE TABLE channel_delivery_v162")
                || !channel_delivery_v162.contains("channel_binding_id TEXT REFERENCES")
                || !channel_delivery_v162
                    .contains("delivery_kind IN ('agent_output', 'agent_attachment')")
            {
                anyhow::bail!("v162 could not add bound-Camp Channel deliveries");
            }
            tx.execute_batch(&channel_delivery_v162)?;
            let channel_delivery_columns = table_columns(&tx, "channel_delivery")?
                .into_iter()
                .map(|column| format!("\"{}\"", column.replace('"', "\"\"")))
                .collect::<Vec<_>>()
                .join(", ");
            drop_rebuild_triggers(&tx, &channel_delivery_objects)?;
            tx.execute_batch(&format!(
                "INSERT INTO channel_delivery_v162({channel_delivery_columns}) \
                 SELECT {channel_delivery_columns} FROM channel_delivery; \
                 DROP TABLE channel_delivery; \
                 ALTER TABLE channel_delivery_v162 RENAME TO channel_delivery;"
            ))?;
            restore_rebuild_schema_objects(&tx, "channel_delivery", channel_delivery_objects)?;
            tx.execute_batch(
                r#"
                CREATE INDEX channel_delivery_binding_idx
                    ON channel_delivery(
                        channel_binding_id, status, delivery_kind,
                        source_camp_message_id, attachment_ordinal
                    )
                    WHERE channel_binding_id IS NOT NULL;
                "#,
            )?;

            tx.execute_batch(
                r#"
                CREATE TABLE camp_message_delivery (
                    id TEXT PRIMARY KEY,
                    camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
                    message_id TEXT NOT NULL REFERENCES camp_message(id) ON DELETE CASCADE,
                    recipient_agent_id TEXT NOT NULL REFERENCES agent_profile(id),
                    recipient_membership_version_at_admission INTEGER NOT NULL CHECK(
                        recipient_membership_version_at_admission >= 1
                    ),
                    queue_sequence INTEGER NOT NULL CHECK(queue_sequence >= 1),
                    status TEXT NOT NULL DEFAULT 'waiting' CHECK(status IN (
                        'waiting', 'claimed', 'settled', 'failed', 'cancelled'
                    )),
                    claimed_agent_run_id TEXT REFERENCES agent_run(id),
                    failure_code TEXT,
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    claimed_at TEXT,
                    ended_at TEXT,
                    updated_at TEXT NOT NULL,
                    UNIQUE(message_id, recipient_agent_id),
                    UNIQUE(camp_id, recipient_agent_id, queue_sequence),
                    CHECK(
                        (status = 'waiting'
                            AND claimed_agent_run_id IS NULL
                            AND claimed_at IS NULL
                            AND ended_at IS NULL)
                        OR
                        (status = 'claimed'
                            AND claimed_agent_run_id IS NOT NULL
                            AND claimed_at IS NOT NULL
                            AND ended_at IS NULL)
                        OR
                        (status IN ('settled', 'failed')
                            AND claimed_agent_run_id IS NOT NULL
                            AND claimed_at IS NOT NULL
                            AND ended_at IS NOT NULL)
                        OR
                        (status = 'cancelled' AND ended_at IS NOT NULL)
                    )
                );
                CREATE INDEX camp_message_delivery_waiting_idx
                    ON camp_message_delivery(camp_id, recipient_agent_id, queue_sequence)
                    WHERE status = 'waiting';
                CREATE INDEX camp_message_delivery_run_idx
                    ON camp_message_delivery(claimed_agent_run_id, queue_sequence)
                    WHERE claimed_agent_run_id IS NOT NULL;

                CREATE TABLE agent_run_input (
                    agent_run_id TEXT NOT NULL REFERENCES agent_run(id) ON DELETE CASCADE,
                    ordinal INTEGER NOT NULL CHECK(ordinal >= 0),
                    delivery_id TEXT NOT NULL UNIQUE
                        REFERENCES camp_message_delivery(id),
                    message_id TEXT NOT NULL REFERENCES camp_message(id),
                    message_sequence INTEGER NOT NULL CHECK(message_sequence >= 1),
                    message_content_digest TEXT NOT NULL,
                    PRIMARY KEY(agent_run_id, ordinal),
                    UNIQUE(agent_run_id, message_id),
                    UNIQUE(agent_run_id, message_sequence)
                );
                CREATE INDEX agent_run_input_message_idx
                    ON agent_run_input(message_id, agent_run_id);
                CREATE UNIQUE INDEX agent_run_active_batch_lane_idx
                    ON agent_run(camp_id, conversation_id)
                    WHERE invocation_kind = 'batch'
                      AND status IN ('queued', 'running', 'waiting');

                -- Preserve already-published responsibilities that never crossed
                -- a frozen Runtime-input boundary. A legacy queued Run is only a
                -- mutable scheduling placeholder; the new queue owns that work.
                INSERT INTO camp_message_delivery(
                    id, camp_id, message_id, recipient_agent_id,
                    recipient_membership_version_at_admission, queue_sequence,
                    status, claimed_agent_run_id, failure_code, version,
                    created_at, claimed_at, ended_at, updated_at
                )
                SELECT
                    COALESCE(delivery.id, run.id), turn.camp_id, message.id,
                    conversation.agent_id,
                    COALESCE(
                        delivery.recipient_membership_version_at_admission,
                        member.version
                    ),
                    message.sequence, 'waiting', NULL, NULL, 1,
                    run.created_at, NULL, NULL, run.updated_at
                FROM agent_run AS run
                JOIN conversation ON conversation.id = run.conversation_id
                JOIN camp_turn AS turn ON turn.id = run.camp_turn_id
                JOIN camp_message AS message
                  ON message.id = run.trigger_camp_message_id
                JOIN camp_member AS member
                  ON member.camp_id = turn.camp_id
                 AND member.agent_id = conversation.agent_id
                LEFT JOIN message_delivery AS delivery
                  ON delivery.target_agent_run_id = run.id
                 AND delivery.message_id = message.id
                WHERE run.status = 'queued'
                  AND run.invocation_kind IN ('direct', 'a2a')
                  AND conversation.kind = 'camp_member'
                  AND member.status = 'active'
                  AND member.leave_requested_at IS NULL
                  AND message.tombstoned_at IS NULL
                  AND NOT EXISTS (
                      SELECT 1 FROM context_manifest
                      WHERE context_manifest.agent_run_id = run.id
                  )
                  AND NOT EXISTS (
                      SELECT 1 FROM runtime_input_delivery
                      WHERE runtime_input_delivery.agent_run_id = run.id
                  )
                  AND (
                      delivery.id IS NULL
                      OR (
                          delivery.status = 'running'
                          AND delivery.dispatch_phase = 'materialized'
                          AND delivery.delivery_kind = 'public_a2a'
                          AND delivery.dispatch_disposition = 'dispatch'
                      )
                  )
                  AND (
                      delivery.recipient_membership_version_at_admission IS NULL
                      OR delivery.recipient_membership_version_at_admission = member.version
                  );

                -- Legacy Delivery rows that were accepted publicly but never
                -- materialized remain user work. Preserve their FIFO identity;
                -- old attempts and recovery controls do not survive the cutover.
                INSERT INTO camp_message_delivery(
                    id, camp_id, message_id, recipient_agent_id,
                    recipient_membership_version_at_admission, queue_sequence,
                    status, claimed_agent_run_id, failure_code, version,
                    created_at, claimed_at, ended_at, updated_at
                )
                SELECT
                    delivery.id, delivery.camp_id, delivery.message_id,
                    delivery.recipient_agent_id,
                    COALESCE(
                        delivery.recipient_membership_version_at_admission,
                        member.version
                    ),
                    message.sequence, 'waiting', NULL, NULL, 1,
                    delivery.created_at, NULL, NULL, delivery.updated_at
                FROM message_delivery AS delivery
                JOIN camp_message AS message ON message.id = delivery.message_id
                JOIN camp_member AS member
                  ON member.camp_id = delivery.camp_id
                 AND member.agent_id = delivery.recipient_agent_id
                WHERE delivery.status = 'pending'
                  AND delivery.dispatch_phase IN (
                      'never_attempted', 'attempted_waiting', 'projection_blocked'
                  )
                  AND delivery.target_agent_run_id IS NULL
                  AND delivery.delivery_kind = 'public_a2a'
                  AND delivery.dispatch_disposition = 'dispatch'
                  AND member.status = 'active'
                  AND member.leave_requested_at IS NULL
                  AND message.tombstoned_at IS NULL
                  AND (
                      delivery.recipient_membership_version_at_admission IS NULL
                      OR delivery.recipient_membership_version_at_admission = member.version
                  )
                  AND NOT EXISTS (
                      SELECT 1 FROM camp_message_delivery AS current
                      WHERE current.message_id = delivery.message_id
                        AND current.recipient_agent_id = delivery.recipient_agent_id
                  );

                UPDATE message_delivery_attempt
                SET status = 'cancelled', wait_condition = NULL,
                    failure_code = 'camp_message_agent_run_v1_clean_break',
                    ended_at = COALESCE(ended_at, datetime('now'))
                WHERE status IN ('attempting', 'waiting')
                  AND delivery_id IN (SELECT id FROM camp_message_delivery);

                UPDATE message_delivery
                SET status = 'cancelled', dispatch_phase = 'terminal',
                    wait_condition = NULL, active_dispatch_attempt_id = NULL,
                    manual_intervention_required = 0,
                    failure_code = 'camp_message_agent_run_v1_clean_break',
                    failure_detail_json = '{"reason":"migrated_to_delivery_first_queue"}',
                    version = version + 1,
                    ended_at = COALESCE(ended_at, datetime('now')),
                    updated_at = datetime('now')
                WHERE status IN ('pending', 'running')
                  AND id IN (SELECT id FROM camp_message_delivery);

                UPDATE agent_run
                SET status = 'cancelled', wait_reason = NULL,
                    wait_deadline_at = NULL, runtime_recovery_required = 0,
                    execution_lease_owner = NULL,
                    execution_lease_expires_at = NULL,
                    last_error_code = 'camp_message_agent_run_v1_clean_break',
                    manual_retry_allowed = 0,
                    terminal_resolution_source = 'migration',
                    terminal_reason_code = 'migrated_to_delivery_first_queue',
                    ended_at = COALESCE(ended_at, datetime('now')),
                    version = version + 1, updated_at = datetime('now')
                WHERE status = 'queued'
                  AND EXISTS (
                      SELECT 1
                      FROM camp_message_delivery AS current
                      LEFT JOIN message_delivery AS legacy
                        ON legacy.id = current.id
                      WHERE current.id = agent_run.id
                         OR legacy.target_agent_run_id = agent_run.id
                  );

                -- Gather has no current scheduler or completion semantics. Any
                -- residual aggregate is closed without synthesizing completion;
                -- already-published member requests above continue as ordinary
                -- Delivery-first work when they were still safe to requeue.
                UPDATE gather_item
                SET status = 'cancelled', terminal_source = 'delivery',
                    error_code = 'gather_removed',
                    terminal_resolution_source = 'migration',
                    terminal_reason_code = 'camp_message_agent_run_v1_clean_break',
                    version = version + 1,
                    ended_at = COALESCE(ended_at, datetime('now')),
                    updated_at = datetime('now')
                WHERE status IN ('pending', 'running');

                UPDATE gather_record
                SET status = 'cancelled',
                    cancellation_reason_code = 'gather_removed',
                    cancelled_at = COALESCE(cancelled_at, datetime('now')),
                    version = version + 1, updated_at = datetime('now')
                WHERE status IN (
                    'collecting', 'ready', 'completing'
                );

                UPDATE message_delivery
                SET status = 'cancelled', dispatch_phase = 'terminal',
                    wait_condition = NULL, active_dispatch_attempt_id = NULL,
                    manual_intervention_required = 0,
                    failure_code = 'gather_removed',
                    failure_detail_json = '{"reason":"gather_removed"}',
                    version = version + 1,
                    ended_at = COALESCE(ended_at, datetime('now')),
                    updated_at = datetime('now')
                WHERE delivery_kind = 'gather_completion'
                  AND status = 'pending';

                UPDATE agent_run
                SET status = 'cancelled', wait_reason = NULL,
                    wait_deadline_at = NULL, runtime_recovery_required = 0,
                    execution_lease_owner = NULL,
                    execution_lease_expires_at = NULL,
                    last_error_code = 'gather_removed', manual_retry_allowed = 0,
                    terminal_resolution_source = 'migration',
                    terminal_reason_code = 'gather_removed',
                    ended_at = COALESCE(ended_at, datetime('now')),
                    version = version + 1, updated_at = datetime('now')
                WHERE invocation_kind = 'gather_completion'
                  AND status = 'queued';

                UPDATE camp_turn
                SET status = 'cancelled', ended_at = COALESCE(ended_at, datetime('now')),
                    version = version + 1, updated_at = datetime('now')
                WHERE status IN ('running', 'waiting')
                  AND NOT EXISTS (
                      SELECT 1 FROM agent_run
                      WHERE agent_run.camp_turn_id = camp_turn.id
                        AND agent_run.status IN ('queued', 'running', 'waiting')
                  )
                  AND NOT EXISTS (
                      SELECT 1 FROM message_delivery
                      WHERE message_delivery.camp_turn_id = camp_turn.id
                        AND message_delivery.status IN ('pending', 'running')
                  )
                  AND NOT EXISTS (
                      SELECT 1 FROM gather_record
                      WHERE gather_record.camp_turn_id = camp_turn.id
                        AND gather_record.status IN ('collecting', 'ready', 'completing')
                  );

                DELETE FROM pending_input_edit_session;
                DELETE FROM pending_camp_input;
                DELETE FROM camp_composer_draft;

                INSERT INTO schema_migration(version, applied_at)
                VALUES (163, datetime('now'));
                UPDATE rovai_data_contract
                SET contract_version = 'v1.60', projection_schema_version = 113,
                    reset_reason = NULL, updated_at = datetime('now')
                WHERE singleton = 1;
                "#,
            )
            .context("v163 failed to create Delivery-first queue schema")?;

            tx.execute_batch(
                r#"
                ALTER TABLE channel_turn_request
                ADD COLUMN delivery_ids_json TEXT NOT NULL DEFAULT '[]'
                    CHECK(json_valid(delivery_ids_json)
                          AND json_type(delivery_ids_json) = 'array');
                "#,
            )?;

            let automation_schema: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='automation_run'",
                [],
                |row| row.get(0),
            )?;
            let automation_objects = migration_schema_objects(&tx, "automation_run", true)?;
            let automation_v162 = automation_schema
                .replace(
                    "CREATE TABLE \"automation_run\"",
                    "CREATE TABLE automation_run_v162",
                )
                .replace(
                    "CREATE TABLE automation_run (",
                    "CREATE TABLE automation_run_v162 (",
                )
                .replace(
                    "result_message_id TEXT,",
                    "result_message_id TEXT,\n                trigger_message_id TEXT UNIQUE REFERENCES camp_message(id),\n                trigger_delivery_id TEXT UNIQUE REFERENCES camp_message_delivery(id),",
                )
                .replace(
                    r#"CHECK(
                    (camp_id IS NULL AND camp_turn_id IS NULL AND root_agent_run_id IS NULL)
                    OR (camp_id IS NOT NULL AND camp_turn_id IS NOT NULL AND root_agent_run_id IS NOT NULL)
                )"#,
                    r#"CHECK(
                    (camp_id IS NULL
                        AND camp_turn_id IS NULL
                        AND root_agent_run_id IS NULL
                        AND trigger_message_id IS NULL
                        AND trigger_delivery_id IS NULL)
                    OR
                    (camp_id IS NOT NULL AND (
                        (camp_turn_id IS NOT NULL
                            AND root_agent_run_id IS NOT NULL
                            AND trigger_message_id IS NULL
                            AND trigger_delivery_id IS NULL)
                        OR
                        (camp_turn_id IS NULL
                            AND root_agent_run_id IS NULL
                            AND trigger_message_id IS NOT NULL
                            AND trigger_delivery_id IS NOT NULL)
                    ))
                )"#,
                );
            if !automation_v162.contains("CREATE TABLE automation_run_v162")
                || !automation_v162.contains("trigger_delivery_id TEXT UNIQUE")
                || !automation_v162.contains("trigger_message_id IS NOT NULL")
            {
                anyhow::bail!("v162 could not extend Automation occurrence linkage");
            }
            tx.execute_batch(&automation_v162)?;
            let automation_columns = table_columns(&tx, "automation_run")?
                .into_iter()
                .map(|column| format!("\"{}\"", column.replace('"', "\"\"")))
                .collect::<Vec<_>>()
                .join(", ");
            drop_rebuild_triggers(&tx, &automation_objects)?;
            tx.execute_batch(&format!(
                "INSERT INTO automation_run_v162({automation_columns}) \
                 SELECT {automation_columns} FROM automation_run; \
                 DROP TABLE automation_run; \
                 ALTER TABLE automation_run_v162 RENAME TO automation_run;"
            ))?;
            restore_rebuild_schema_objects(&tx, "automation_run", automation_objects)?;

            let mission_start_schema: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='mission_start'",
                [],
                |row| row.get(0),
            )?;
            let mission_start_v162 = mission_start_schema
                .replace(
                    "CREATE TABLE \"mission_start\"",
                    "CREATE TABLE mission_start_v162",
                )
                .replace(
                    "CREATE TABLE mission_start (",
                    "CREATE TABLE mission_start_v162 (",
                )
                .replace(
                    "camp_turn_id TEXT NOT NULL UNIQUE REFERENCES camp_turn(id) ON DELETE CASCADE,",
                    "camp_turn_id TEXT UNIQUE REFERENCES camp_turn(id) ON DELETE CASCADE,\n    delivery_id TEXT UNIQUE REFERENCES camp_message_delivery(id),",
                );
            let Some((mission_start_prefix, mission_start_suffix)) =
                mission_start_v162.rsplit_once("created_at TEXT NOT NULL")
            else {
                anyhow::bail!("v162 could not extend Mission start linkage");
            };
            if mission_start_suffix.trim() != ")" {
                anyhow::bail!("v162 could not extend Mission start linkage");
            }
            let mission_start_v162 = format!(
                "{mission_start_prefix}created_at TEXT NOT NULL,\n    CHECK((camp_turn_id IS NOT NULL) <> (delivery_id IS NOT NULL))\n)"
            );
            if !mission_start_v162.contains("CREATE TABLE mission_start_v162")
                || !mission_start_v162.contains("delivery_id TEXT UNIQUE")
                || !mission_start_v162.contains("camp_turn_id IS NOT NULL")
            {
                anyhow::bail!("v162 could not extend Mission start linkage");
            }
            let mission_start_objects = migration_schema_objects(&tx, "mission_start", true)?;
            tx.execute_batch(&mission_start_v162)?;
            drop_rebuild_triggers(&tx, &mission_start_objects)?;
            tx.execute_batch(
                r#"
                INSERT INTO mission_start_v162(
                    message_id, mission_id, camp_turn_id, command_id, created_at
                )
                SELECT message_id, mission_id, camp_turn_id, command_id, created_at
                FROM mission_start;
                DROP TABLE mission_start;
                ALTER TABLE mission_start_v162 RENAME TO mission_start;
                "#,
            )?;
            restore_rebuild_schema_objects(&tx, "mission_start", mission_start_objects)?;
            anyhow::ensure!(
                camp_message_agent_run_v163_schema_matches(&tx)?
                    && mission_details::v162_schema_matches(&tx)?,
                "Camp Message / AgentRun migration did not create the required schema"
            );
            validate_migration_foreign_keys(
                &tx,
                &[
                    "agent_run",
                    "camp_message_delivery",
                    "agent_run_input",
                    "automation_run",
                    "mission_start",
                    "channel_turn_request",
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
}

use super::*;

impl Database {
    pub(super) fn migrate_channel_platform_v116(&mut self) -> Result<()> {
        self.connection
            .execute_batch("PRAGMA foreign_keys = OFF;")?;
        let migration_result = (|| -> Result<()> {
            let transaction = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            let current_schema: String = transaction.query_row(
                "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'camp_message'",
                [],
                |row| row.get(0),
            )?;
            let renamed_schema = if current_schema.contains("CREATE TABLE \"camp_message\"") {
                current_schema.replacen(
                    "CREATE TABLE \"camp_message\"",
                    "CREATE TABLE camp_message_v113",
                    1,
                )
            } else {
                current_schema.replacen(
                    "CREATE TABLE camp_message",
                    "CREATE TABLE camp_message_v113",
                    1,
                )
            };
            let author_constraint = "CHECK(author_type IN ('user', 'agent', 'system'))";
            let expanded_author_constraint =
                "CHECK(author_type IN ('user', 'agent', 'system', 'external_principal'))";
            let message_v113 = renamed_schema
                .replace(
                    "REFERENCES camp_message(id)",
                    "REFERENCES camp_message_v113(id)",
                )
                .replacen(author_constraint, expanded_author_constraint, 1);
            if !message_v113.contains("CREATE TABLE camp_message_v113")
                || !message_v113.contains(expanded_author_constraint)
            {
                anyhow::bail!("v113 could not admit External Principal CampMessage authors");
            }
            let message_columns = table_columns(&transaction, "camp_message")?
                .into_iter()
                .map(|column| format!("\"{}\"", column.replace('"', "\"\"")))
                .collect::<Vec<_>>()
                .join(", ");
            let dependent_schema = {
                let mut statement = transaction.prepare(
                    r#"
                    SELECT sql
                    FROM sqlite_master
                    WHERE tbl_name = 'camp_message'
                      AND type IN ('index', 'trigger')
                      AND sql IS NOT NULL
                    ORDER BY CASE type WHEN 'index' THEN 0 ELSE 1 END, name
                    "#,
                )?;
                statement
                    .query_map([], |row| row.get::<_, String>(0))?
                    .collect::<rusqlite::Result<Vec<_>>>()?
            };

            transaction.execute_batch(&message_v113)?;
            transaction.execute_batch(&format!(
                "INSERT INTO camp_message_v113({message_columns}) \
                 SELECT {message_columns} FROM camp_message;\n\
                 DROP TABLE camp_message;\n\
                 ALTER TABLE camp_message_v113 RENAME TO camp_message;"
            ))?;
            for schema in dependent_schema {
                transaction.execute_batch(&schema)?;
            }

            let manifest_schema: String = transaction.query_row(
                "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'context_manifest'",
                [],
                |row| row.get(0),
            )?;
            let renamed_manifest = if manifest_schema.contains("CREATE TABLE \"context_manifest\"")
            {
                manifest_schema.replacen(
                    "CREATE TABLE \"context_manifest\"",
                    "CREATE TABLE context_manifest_v113",
                    1,
                )
            } else {
                manifest_schema.replacen(
                    "CREATE TABLE context_manifest",
                    "CREATE TABLE context_manifest_v113",
                    1,
                )
            };
            let mut manifest_v113 = renamed_manifest
                .replacen(
                    "CHECK(formatter_version IN (20, 21))",
                    "CHECK(formatter_version IN (20, 21, 22))",
                    1,
                )
                .replacen(
                    "CHECK(context_manifest_version IN (19, 20, 21))",
                    "CHECK(context_manifest_version IN (19, 20, 21, 22))",
                    1,
                );
            let pairing_start = manifest_v113
                .find("                    CHECK(\n                        (context_manifest_version = 19")
                .context("v113 could not locate the ContextManifest version pairing")?;
            let pairing_end = manifest_v113[pairing_start..]
                .find(
                    "                    CHECK(\n                        previous_accepted_public_boundary_sequence",
                )
                .map(|offset| pairing_start + offset)
                .context("v113 could not locate the ContextManifest pairing boundary")?;
            manifest_v113.replace_range(
                pairing_start..pairing_end,
                r#"                    CHECK(
                        (context_manifest_version = 19
                         AND formatter_version = 20
                         AND run_facts_schema_version = 1
                         AND camp_attachment_view_receipt_version IS NULL
                         AND camp_attachment_view_receipt_json IS NULL
                         AND camp_attachment_view_receipt_digest IS NULL)
                        OR
                        (context_manifest_version = 20
                         AND formatter_version = 21
                         AND run_facts_schema_version = 2
                         AND camp_attachment_view_receipt_version = 1
                         AND camp_attachment_view_receipt_json IS NOT NULL
                         AND camp_attachment_view_receipt_digest IS NOT NULL)
                        OR
                        (context_manifest_version = 21
                         AND formatter_version = 21
                         AND run_facts_schema_version = 2
                         AND camp_attachment_view_receipt_version = 2
                         AND camp_attachment_view_receipt_json IS NOT NULL
                         AND camp_attachment_view_receipt_digest IS NOT NULL)
                        OR
                        (context_manifest_version = 22
                         AND formatter_version = 22
                         AND run_facts_schema_version = 2
                         AND camp_attachment_view_receipt_version = 2
                         AND camp_attachment_view_receipt_json IS NOT NULL
                         AND camp_attachment_view_receipt_digest IS NOT NULL)
                    ),
"#,
            );
            if !manifest_v113.contains("CREATE TABLE context_manifest_v113")
                || !manifest_v113.contains("CHECK(formatter_version IN (20, 21, 22))")
                || !manifest_v113.contains("context_manifest_version IN (19, 20, 21, 22)")
                || !manifest_v113.contains("context_manifest_version = 22")
                || !manifest_v113.contains("formatter_version = 22")
            {
                anyhow::bail!("v113 could not admit External Principal context formatter v22");
            }
            let manifest_columns = table_columns(&transaction, "context_manifest")?
                .into_iter()
                .map(|column| format!("\"{}\"", column.replace('"', "\"\"")))
                .collect::<Vec<_>>()
                .join(", ");
            let manifest_dependent_schema = {
                let mut statement = transaction.prepare(
                    r#"
                    SELECT sql
                    FROM sqlite_master
                    WHERE tbl_name = 'context_manifest'
                      AND type IN ('index', 'trigger')
                      AND sql IS NOT NULL
                    ORDER BY CASE type WHEN 'index' THEN 0 ELSE 1 END, name
                    "#,
                )?;
                statement
                    .query_map([], |row| row.get::<_, String>(0))?
                    .collect::<rusqlite::Result<Vec<_>>>()?
            };
            transaction.execute_batch(&manifest_v113)?;
            transaction.execute_batch(&format!(
                "INSERT INTO context_manifest_v113({manifest_columns}) \
                 SELECT {manifest_columns} FROM context_manifest;\n\
                 DROP TABLE context_manifest;\n\
                 ALTER TABLE context_manifest_v113 RENAME TO context_manifest;"
            ))?;
            for schema in manifest_dependent_schema {
                let schema = schema
                    .replacen(
                        "context_manifest_v21_only_insert",
                        "context_manifest_v22_only_insert",
                        1,
                    )
                    .replacen(
                        "NEW.context_manifest_version <> 21",
                        "NEW.context_manifest_version <> 22",
                        1,
                    )
                    .replacen(
                        "new ContextManifest must use v21",
                        "new ContextManifest must use v22",
                        1,
                    );
                transaction.execute_batch(&schema)?;
            }

            transaction.execute_batch(
                r#"
                CREATE TABLE project_binding (
                    id TEXT PRIMARY KEY,
                    display_name TEXT NOT NULL CHECK(length(trim(display_name)) > 0),
                    binding_kind TEXT NOT NULL CHECK(binding_kind IN ('quick_chat', 'directory')),
                    canonical_path TEXT NOT NULL CHECK(length(trim(canonical_path)) > 0),
                    status TEXT NOT NULL CHECK(status IN ('active', 'archived')),
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    archived_at TEXT,
                    UNIQUE(canonical_path),
                    CHECK(
                        (status = 'active' AND archived_at IS NULL)
                        OR (status = 'archived' AND archived_at IS NOT NULL)
                    )
                );
                CREATE INDEX project_binding_status_idx
                    ON project_binding(status, updated_at DESC, id);

                CREATE TABLE external_principal (
                    id TEXT PRIMARY KEY,
                    provider TEXT NOT NULL CHECK(length(trim(provider)) > 0),
                    tenant_key TEXT NOT NULL CHECK(length(trim(tenant_key)) > 0),
                    external_user_id TEXT NOT NULL CHECK(length(trim(external_user_id)) > 0),
                    display_name TEXT NOT NULL CHECK(length(trim(display_name)) > 0),
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    UNIQUE(provider, tenant_key, external_user_id)
                );

                CREATE TABLE external_principal_app_identity (
                    principal_id TEXT NOT NULL REFERENCES external_principal(id) ON DELETE CASCADE,
                    provider TEXT NOT NULL CHECK(length(trim(provider)) > 0),
                    app_id TEXT NOT NULL CHECK(length(trim(app_id)) > 0),
                    identity_kind TEXT NOT NULL CHECK(identity_kind IN ('open_id', 'user_id', 'union_id')),
                    external_id TEXT NOT NULL CHECK(length(trim(external_id)) > 0),
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY(principal_id, provider, app_id, identity_kind),
                    UNIQUE(provider, app_id, identity_kind, external_id)
                );
                CREATE INDEX external_principal_app_identity_lookup_idx
                    ON external_principal_app_identity(provider, app_id, principal_id, identity_kind);

                CREATE TABLE channel_conversation (
                    id TEXT PRIMARY KEY,
                    provider TEXT NOT NULL CHECK(length(trim(provider)) > 0),
                    tenant_key TEXT NOT NULL CHECK(length(trim(tenant_key)) > 0),
                    chat_id TEXT NOT NULL CHECK(length(trim(chat_id)) > 0),
                    topic_key TEXT NOT NULL DEFAULT '',
                    bot_scope_app_id TEXT NOT NULL DEFAULT '',
                    conversation_kind TEXT NOT NULL CHECK(conversation_kind IN ('p2p', 'group', 'topic')),
                    display_name TEXT NOT NULL CHECK(length(trim(display_name)) > 0),
                    last_sender_display_name TEXT NOT NULL CHECK(length(trim(last_sender_display_name)) > 0),
                    last_sender_principal_id TEXT REFERENCES external_principal(id),
                    first_seen_at TEXT NOT NULL,
                    last_seen_at TEXT NOT NULL,
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    UNIQUE(provider, tenant_key, chat_id, topic_key, bot_scope_app_id),
                    CHECK(
                        (conversation_kind = 'topic' AND length(topic_key) > 0
                            AND bot_scope_app_id = '')
                        OR (conversation_kind = 'group' AND topic_key = ''
                            AND bot_scope_app_id = '')
                        OR (conversation_kind = 'p2p' AND topic_key = ''
                            AND length(bot_scope_app_id) > 0)
                    )
                );
                CREATE INDEX channel_conversation_last_seen_idx
                    ON channel_conversation(last_seen_at DESC, id);

                CREATE TABLE channel_conversation_binding (
                    id TEXT PRIMARY KEY,
                    channel_conversation_id TEXT NOT NULL UNIQUE
                        REFERENCES channel_conversation(id) ON DELETE CASCADE,
                    project_binding_id TEXT NOT NULL REFERENCES project_binding(id),
                    camp_id TEXT UNIQUE REFERENCES camp(id),
                    status TEXT NOT NULL CHECK(status = 'active'),
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE INDEX channel_conversation_binding_project_idx
                    ON channel_conversation_binding(project_binding_id, updated_at DESC, id);

                CREATE TABLE feishu_account (
                    id TEXT PRIMARY KEY,
                    identity_digest TEXT NOT NULL CHECK(length(identity_digest) > 0),
                    display_name TEXT NOT NULL CHECK(length(trim(display_name)) > 0),
                    tenant_name TEXT NOT NULL CHECK(length(trim(tenant_name)) > 0),
                    status TEXT NOT NULL CHECK(status IN ('connected', 'disconnected', 'session_expired')),
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    disconnected_at TEXT
                );
                CREATE UNIQUE INDEX feishu_account_single_connected_idx
                    ON feishu_account(status) WHERE status = 'connected';

                CREATE TABLE feishu_member_bot (
                    agent_id TEXT PRIMARY KEY REFERENCES agent_profile(id),
                    account_id TEXT NOT NULL REFERENCES feishu_account(id),
                    app_id TEXT NOT NULL UNIQUE,
                    bot_open_id TEXT,
                    bot_display_name TEXT NOT NULL CHECK(length(trim(bot_display_name)) > 0),
                    credential_ref TEXT NOT NULL UNIQUE CHECK(length(trim(credential_ref)) > 0),
                    status TEXT NOT NULL CHECK(status IN (
                        'provisioning', 'published', 'failed', 'disabled'
                    )),
                    failure_code TEXT,
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    published_at TEXT,
                    CHECK(
                        (status = 'published' AND published_at IS NOT NULL AND failure_code IS NULL)
                        OR status <> 'published'
                    )
                );
                CREATE INDEX feishu_member_bot_status_idx
                    ON feishu_member_bot(status, updated_at DESC, agent_id);

                CREATE TABLE external_group_bot_roster_state (
                    provider TEXT NOT NULL CHECK(length(trim(provider)) > 0),
                    tenant_key TEXT NOT NULL CHECK(length(trim(tenant_key)) > 0),
                    chat_id TEXT NOT NULL CHECK(length(trim(chat_id)) > 0),
                    generation INTEGER NOT NULL DEFAULT 1 CHECK(generation >= 1),
                    observed_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY(provider, tenant_key, chat_id)
                );

                CREATE TABLE external_group_bot_roster (
                    provider TEXT NOT NULL,
                    tenant_key TEXT NOT NULL,
                    chat_id TEXT NOT NULL,
                    app_id TEXT NOT NULL CHECK(length(trim(app_id)) > 0),
                    agent_id TEXT NOT NULL REFERENCES agent_profile(id),
                    status TEXT NOT NULL CHECK(status IN ('present', 'absent')),
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    observed_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY(provider, tenant_key, chat_id, app_id),
                    FOREIGN KEY(provider, tenant_key, chat_id)
                        REFERENCES external_group_bot_roster_state(provider, tenant_key, chat_id)
                        ON DELETE CASCADE
                );
                CREATE INDEX external_group_bot_roster_status_idx
                    ON external_group_bot_roster(
                        provider, tenant_key, chat_id, status, agent_id
                    );

                CREATE TABLE channel_inbound_aggregate (
                    id TEXT PRIMARY KEY,
                    provider TEXT NOT NULL CHECK(length(trim(provider)) > 0),
                    tenant_key TEXT NOT NULL CHECK(length(trim(tenant_key)) > 0),
                    chat_id TEXT NOT NULL CHECK(length(trim(chat_id)) > 0),
                    topic_key TEXT NOT NULL DEFAULT '',
                    external_message_digest TEXT NOT NULL CHECK(length(external_message_digest) > 0),
                    payload_digest TEXT NOT NULL CHECK(length(payload_digest) > 0),
                    status TEXT NOT NULL CHECK(status IN ('collecting', 'finalized', 'failed')),
                    canonical_mentions_complete INTEGER NOT NULL CHECK(canonical_mentions_complete IN (0, 1)),
                    expected_app_ids_json TEXT NOT NULL,
                    observed_app_ids_json TEXT NOT NULL,
                    frozen_payload_json TEXT NOT NULL,
                    deadline_at TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    finalized_at TEXT,
                    failure_code TEXT,
                    UNIQUE(provider, tenant_key, external_message_digest),
                    CHECK(
                        (status = 'collecting' AND finalized_at IS NULL AND failure_code IS NULL)
                        OR (status = 'finalized' AND finalized_at IS NOT NULL AND failure_code IS NULL)
                        OR (status = 'failed' AND finalized_at IS NOT NULL AND failure_code IS NOT NULL)
                    )
                );
                CREATE INDEX channel_inbound_aggregate_collecting_idx
                    ON channel_inbound_aggregate(status, deadline_at, id);

                CREATE TABLE channel_inbound_observation (
                    aggregate_id TEXT NOT NULL
                        REFERENCES channel_inbound_aggregate(id) ON DELETE CASCADE,
                    app_id TEXT NOT NULL,
                    observation_digest TEXT NOT NULL,
                    observed_at TEXT NOT NULL,
                    PRIMARY KEY(aggregate_id, app_id)
                );

                CREATE TABLE channel_turn_request (
                    id TEXT PRIMARY KEY,
                    binding_id TEXT NOT NULL REFERENCES channel_conversation_binding(id),
                    aggregate_id TEXT NOT NULL UNIQUE
                        REFERENCES channel_inbound_aggregate(id) ON DELETE CASCADE,
                    external_principal_id TEXT NOT NULL REFERENCES external_principal(id),
                    ack_app_id TEXT NOT NULL,
                    structured_content_json TEXT NOT NULL,
                    addressed_agent_ids_json TEXT NOT NULL,
                    status TEXT NOT NULL CHECK(status IN (
                        'queued', 'admitted', 'completed', 'failed'
                    )),
                    queue_position INTEGER NOT NULL CHECK(queue_position >= 0),
                    camp_id TEXT REFERENCES camp(id),
                    camp_message_id TEXT UNIQUE REFERENCES camp_message(id),
                    camp_turn_id TEXT UNIQUE REFERENCES camp_turn(id),
                    trigger_camp_sequence INTEGER,
                    failure_code TEXT,
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    admitted_at TEXT,
                    completed_at TEXT,
                    updated_at TEXT NOT NULL,
                    CHECK(
                        (status = 'queued' AND admitted_at IS NULL AND completed_at IS NULL
                            AND camp_message_id IS NULL AND camp_turn_id IS NULL)
                        OR (status = 'admitted' AND admitted_at IS NOT NULL AND completed_at IS NULL
                            AND camp_message_id IS NOT NULL AND camp_turn_id IS NOT NULL)
                        OR (status IN ('completed', 'failed') AND completed_at IS NOT NULL)
                    )
                );
                CREATE UNIQUE INDEX channel_turn_request_active_binding_idx
                    ON channel_turn_request(binding_id)
                    WHERE status = 'admitted';
                CREATE INDEX channel_turn_request_queue_idx
                    ON channel_turn_request(binding_id, status, queue_position, created_at, id);

                CREATE TABLE channel_delivery (
                    id TEXT PRIMARY KEY,
                    request_id TEXT NOT NULL REFERENCES channel_turn_request(id) ON DELETE CASCADE,
                    dedupe_key TEXT NOT NULL UNIQUE,
                    delivery_kind TEXT NOT NULL CHECK(delivery_kind IN (
                        'queue_ack', 'agent_status', 'agent_output', 'completion', 'attention'
                    )),
                    target_app_id TEXT NOT NULL,
                    source_agent_id TEXT,
                    source_camp_message_id TEXT REFERENCES camp_message(id),
                    payload_json TEXT NOT NULL,
                    status TEXT NOT NULL CHECK(status IN ('pending', 'attempting', 'sent', 'failed')),
                    attempt_count INTEGER NOT NULL DEFAULT 0 CHECK(attempt_count >= 0),
                    available_at TEXT NOT NULL,
                    lease_owner TEXT,
                    lease_expires_at TEXT,
                    external_delivery_message_id TEXT,
                    failure_code TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    ended_at TEXT,
                    CHECK(
                        (status IN ('pending', 'attempting') AND ended_at IS NULL)
                        OR (status IN ('sent', 'failed') AND ended_at IS NOT NULL)
                    ),
                    CHECK(
                        (status = 'attempting' AND lease_owner IS NOT NULL AND lease_expires_at IS NOT NULL)
                        OR (status <> 'attempting' AND lease_owner IS NULL AND lease_expires_at IS NULL)
                    )
                );
                CREATE INDEX channel_delivery_claim_idx
                    ON channel_delivery(status, available_at, created_at, id);
                CREATE INDEX channel_delivery_request_idx
                    ON channel_delivery(request_id, status, delivery_kind, id);

                UPDATE rovai_data_contract
                SET contract_version = 'v1.29', projection_schema_version = 70,
                    reset_reason = NULL, updated_at = datetime('now')
                WHERE singleton = 1;

                INSERT OR IGNORE INTO schema_migration(version, applied_at)
                VALUES (116, datetime('now'));
                "#,
            )?;
            validate_migration_foreign_keys(
                &transaction,
                &[
                    "camp_message",
                    "channel_conversation",
                    "channel_conversation_binding",
                    "channel_delivery",
                    "channel_inbound_aggregate",
                    "channel_inbound_observation",
                    "channel_turn_request",
                    "context_manifest",
                    "external_group_bot_roster",
                    "external_group_bot_roster_state",
                    "external_principal",
                    "external_principal_app_identity",
                    "feishu_account",
                    "feishu_member_bot",
                    "project_binding",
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

    pub(super) fn migrate_runtime_activity_classifier_v116(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        transaction.execute_batch(
            r#"
            UPDATE rovai_data_contract
            SET contract_version = 'v1.29', projection_schema_version = 70,
                classifier_version = 'activity-v2', reset_reason = NULL,
                updated_at = datetime('now')
            WHERE singleton = 1;

            INSERT OR IGNORE INTO schema_migration(version, applied_at)
            VALUES (116, datetime('now'));
            "#,
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn reconcile_legacy_feishu_migration_collision(&mut self) -> Result<bool> {
        if self.reconcile_web_client_migration_collision()? {
            return Ok(true);
        }
        if self.reconcile_deployed_tool_classifier_v141()? {
            return Ok(true);
        }
        if self.reconcile_main_camp_migration_collision()? {
            return Ok(true);
        }
        if !connection_has_legacy_feishu_migration_collision(&self.connection)? {
            return Ok(false);
        }
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        if !connection_has_legacy_feishu_migration_collision(&transaction)? {
            anyhow::bail!("legacy Feishu migration collision changed before reconciliation");
        }
        migrate_planned_shutdown_protocol_v3_schema(&transaction)?;
        transaction.execute(
            "INSERT INTO schema_migration(version, applied_at) VALUES (117, datetime('now'))",
            [],
        )?;
        transaction.commit()?;
        eprintln!("reconciled legacy Feishu migration marker collision");
        Ok(true)
    }

    pub(super) fn reconcile_runtime_activity_channel_v116(&mut self) -> Result<()> {
        let v116_applied = self.schema_migration_applied(116)?;
        if !v116_applied {
            self.migrate_channel_platform_v116()?;
            self.migrate_runtime_activity_classifier_v116()?;
            return Ok(());
        }

        let channel_table_count: i64 = self.connection.query_row(
            r#"
            SELECT COUNT(*)
            FROM sqlite_master
            WHERE type = 'table'
              AND name IN (
                  'external_principal',
                  'external_principal_app_identity',
                  'channel_conversation',
                  'channel_conversation_binding',
                  'feishu_account',
                  'feishu_member_bot',
                  'external_group_bot_roster_state',
                  'external_group_bot_roster',
                  'channel_inbound_aggregate',
                  'channel_inbound_observation',
                  'channel_turn_request',
                  'channel_delivery'
              )
            "#,
            [],
            |row| row.get(0),
        )?;
        let project_directory_count: i64 = self.connection.query_row(
            r#"
            SELECT COUNT(*)
            FROM sqlite_master
            WHERE type = 'table' AND name IN ('project_binding', 'project_catalog_item')
            "#,
            [],
            |row| row.get(0),
        )?;
        match (channel_table_count, project_directory_count) {
            (0, 0) => self.migrate_channel_platform_v116()?,
            (12, 1) => {}
            count => anyhow::bail!(
                "v116 channel/runtime migration collision left a partial channel schema ({count:?})"
            ),
        }

        let classifier: String = self.connection.query_row(
            "SELECT classifier_version FROM rovai_data_contract WHERE singleton = 1",
            [],
            |row| row.get(0),
        )?;
        match classifier.as_str() {
            crate::canonical_activity::CLASSIFIER_VERSION
                if self.schema_migration_applied(219)? => {}
            PRE_SUBAGENT_CLASSIFIER_VERSION if self.schema_migration_applied(147)? => {}
            V142_CLASSIFIER_VERSION if self.schema_migration_applied(142)? => {}
            V116_CLASSIFIER_VERSION => {}
            V043_CLASSIFIER_VERSION => {
                self.connection.execute(
                    r#"
                    UPDATE rovai_data_contract
                    SET classifier_version = ?1, reset_reason = NULL,
                        updated_at = datetime('now')
                    WHERE singleton = 1
                    "#,
                    [V116_CLASSIFIER_VERSION],
                )?;
            }
            value => anyhow::bail!("unsupported runtime activity classifier at v116: {value}"),
        }
        Ok(())
    }

    pub(super) fn migrate_feishu_developer_session_v117(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        transaction.execute_batch(
            r#"
            ALTER TABLE feishu_account ADD COLUMN user_id_digest TEXT;
            ALTER TABLE feishu_account ADD COLUMN tenant_id TEXT;
            ALTER TABLE feishu_account ADD COLUMN user_name TEXT;
            ALTER TABLE feishu_account ADD COLUMN email TEXT;
            ALTER TABLE feishu_account ADD COLUMN brand TEXT
                CHECK(brand IS NULL OR brand IN ('feishu', 'lark'));
            ALTER TABLE feishu_account ADD COLUMN connected_at TEXT;
            ALTER TABLE feishu_account ADD COLUMN last_verified_at TEXT;

            UPDATE feishu_account
            SET status = 'disconnected', disconnected_at = COALESCE(disconnected_at, datetime('now')),
                version = version + 1, updated_at = datetime('now')
            WHERE status IN ('connected', 'session_expired');

            DELETE FROM feishu_account
            WHERE id NOT IN (SELECT account_id FROM feishu_member_bot);

            CREATE TABLE feishu_member_bot_publication_intent (
                id TEXT PRIMARY KEY,
                agent_id TEXT NOT NULL REFERENCES agent_profile(id),
                account_id TEXT NOT NULL REFERENCES feishu_account(id),
                expected_user_id_digest TEXT NOT NULL
                    CHECK(length(trim(expected_user_id_digest)) > 0),
                expected_tenant_id TEXT NOT NULL CHECK(length(trim(expected_tenant_id)) > 0),
                requested_app_name TEXT NOT NULL CHECK(length(trim(requested_app_name)) > 0),
                provisioning_mode TEXT NOT NULL
                    CHECK(provisioning_mode = 'developer_session'),
                state TEXT NOT NULL CHECK(state IN (
                    'created', 'session_verified', 'app_created', 'credentials_read',
                    'bot_configured', 'version_published', 'connection_verified',
                    'completed', 'failed_recoverable', 'failed_unknown_remote_state'
                )),
                remote_app_id TEXT,
                credential_ref TEXT,
                last_completed_step TEXT,
                failure_code TEXT,
                version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                CHECK(
                    (state = 'failed_unknown_remote_state' AND failure_code IS NOT NULL)
                    OR state <> 'failed_unknown_remote_state'
                )
            );
            CREATE INDEX feishu_member_bot_publication_intent_agent_idx
                ON feishu_member_bot_publication_intent(agent_id, created_at DESC, id);
            CREATE UNIQUE INDEX feishu_member_bot_publication_intent_active_agent_idx
                ON feishu_member_bot_publication_intent(agent_id)
                WHERE state NOT IN ('completed', 'failed_recoverable');

            UPDATE rovai_data_contract
            SET contract_version = 'v1.30', projection_schema_version = 71,
                reset_reason = NULL, updated_at = datetime('now')
            WHERE singleton = 1;

            INSERT INTO schema_migration(version, applied_at)
            VALUES (117, datetime('now'));
            "#,
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_feishu_owner_camp_binding_v118(&mut self) -> Result<()> {
        self.connection
            .execute_batch("PRAGMA foreign_keys = OFF; PRAGMA legacy_alter_table = ON;")?;
        let migration_result = (|| -> Result<()> {
            let transaction = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            transaction.execute_batch(
                r#"
                CREATE TABLE project_catalog_item (
                    id TEXT PRIMARY KEY,
                    canonical_path TEXT NOT NULL UNIQUE
                        CHECK(length(trim(canonical_path)) > 0),
                    display_name TEXT NOT NULL CHECK(length(trim(display_name)) > 0),
                    status TEXT NOT NULL CHECK(status IN ('active', 'unavailable', 'archived')),
                    last_opened_at TEXT,
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE INDEX project_catalog_item_status_idx
                    ON project_catalog_item(status, last_opened_at DESC, id);

                INSERT INTO project_catalog_item(
                    id, canonical_path, display_name, status, last_opened_at,
                    version, created_at, updated_at
                )
                SELECT 'rvproj_' || lower(hex(randomblob(16))),
                       project.canonical_path, project.display_name,
                       CASE project.status WHEN 'active' THEN 'active' ELSE 'archived' END,
                       project.updated_at, project.version,
                       project.created_at, project.updated_at
                FROM project_binding AS project
                WHERE project.binding_kind = 'directory';

                INSERT INTO project_catalog_item(
                    id, canonical_path, display_name, status, last_opened_at,
                    version, created_at, updated_at
                )
                SELECT 'rvproj_' || lower(hex(randomblob(16))),
                       camp.project_path, camp.project_path, 'active',
                       MAX(camp.updated_at), 1, MIN(camp.created_at), MAX(camp.updated_at)
                FROM camp
                WHERE camp.project_binding_kind = 'directory'
                GROUP BY camp.project_path
                ON CONFLICT(canonical_path) DO UPDATE SET
                    last_opened_at = excluded.last_opened_at,
                    updated_at = excluded.updated_at;

                CREATE TABLE feishu_owner_identity (
                    account_id TEXT PRIMARY KEY REFERENCES feishu_account(id) ON DELETE CASCADE,
                    tenant_id TEXT NOT NULL CHECK(length(trim(tenant_id)) > 0),
                    canonical_owner_principal_id TEXT NOT NULL UNIQUE,
                    user_id_digest TEXT NOT NULL CHECK(length(trim(user_id_digest)) > 0),
                    union_id_digest TEXT,
                    verified_at TEXT NOT NULL,
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                INSERT INTO feishu_owner_identity(
                    account_id, tenant_id, canonical_owner_principal_id,
                    user_id_digest, union_id_digest, verified_at,
                    version, created_at, updated_at
                )
                SELECT account.id, account.tenant_id,
                       'rvep_' || lower(hex(randomblob(16))),
                       account.user_id_digest, NULL,
                       account.last_verified_at, 1,
                       account.connected_at, account.last_verified_at
                FROM feishu_account AS account
                WHERE account.tenant_id IS NOT NULL
                  AND account.user_id_digest IS NOT NULL
                  AND account.connected_at IS NOT NULL
                  AND account.last_verified_at IS NOT NULL;

                CREATE TABLE feishu_owner_app_identity (
                    account_id TEXT NOT NULL
                        REFERENCES feishu_owner_identity(account_id) ON DELETE CASCADE,
                    app_id TEXT NOT NULL CHECK(length(trim(app_id)) > 0),
                    open_id_digest TEXT,
                    user_id_digest TEXT,
                    union_id_digest TEXT,
                    verified_at TEXT NOT NULL,
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY(account_id, app_id),
                    CHECK(
                        open_id_digest IS NOT NULL
                        OR user_id_digest IS NOT NULL
                        OR union_id_digest IS NOT NULL
                    )
                );
                CREATE INDEX feishu_owner_app_identity_app_idx
                    ON feishu_owner_app_identity(app_id, account_id);

                ALTER TABLE channel_delivery RENAME TO channel_delivery_v117;
                ALTER TABLE channel_turn_request RENAME TO channel_turn_request_v117;
                ALTER TABLE channel_conversation_binding
                    RENAME TO channel_conversation_binding_v117;
                DROP INDEX channel_delivery_claim_idx;
                DROP INDEX channel_delivery_request_idx;
                DROP INDEX channel_turn_request_active_binding_idx;
                DROP INDEX channel_turn_request_queue_idx;
                DROP INDEX channel_conversation_binding_project_idx;

                CREATE TABLE channel_conversation_binding (
                    id TEXT PRIMARY KEY,
                    channel_conversation_id TEXT NOT NULL
                        REFERENCES channel_conversation(id) ON DELETE CASCADE,
                    execution_scope_kind TEXT NOT NULL
                        CHECK(execution_scope_kind IN ('quick_chat', 'project')),
                    project_id TEXT REFERENCES project_catalog_item(id),
                    camp_id TEXT UNIQUE REFERENCES camp(id),
                    status TEXT NOT NULL CHECK(status IN ('active', 'closed')),
                    generation INTEGER NOT NULL CHECK(generation >= 1),
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    closed_at TEXT,
                    CHECK(
                        (execution_scope_kind = 'quick_chat' AND project_id IS NULL)
                        OR (execution_scope_kind = 'project' AND project_id IS NOT NULL)
                    ),
                    CHECK(
                        (status = 'active' AND closed_at IS NULL)
                        OR (status = 'closed' AND closed_at IS NOT NULL)
                    )
                );
                CREATE UNIQUE INDEX channel_conversation_binding_active_idx
                    ON channel_conversation_binding(channel_conversation_id)
                    WHERE status = 'active';
                CREATE UNIQUE INDEX channel_conversation_binding_generation_idx
                    ON channel_conversation_binding(channel_conversation_id, generation);
                CREATE INDEX channel_conversation_binding_project_idx
                    ON channel_conversation_binding(project_id, updated_at DESC, id);

                INSERT INTO channel_conversation_binding(
                    id, channel_conversation_id, execution_scope_kind,
                    project_id, camp_id, status, generation, version,
                    created_at, updated_at, closed_at
                )
                SELECT binding.id, binding.channel_conversation_id,
                       CASE project.binding_kind
                           WHEN 'quick_chat' THEN 'quick_chat'
                           ELSE 'project'
                       END,
                       CASE project.binding_kind
                           WHEN 'quick_chat' THEN NULL
                           ELSE catalog.id
                       END,
                       binding.camp_id, 'active', 1, binding.version,
                       binding.created_at, binding.updated_at, NULL
                FROM channel_conversation_binding_v117 AS binding
                JOIN project_binding AS project
                  ON project.id = binding.project_binding_id
                LEFT JOIN project_catalog_item AS catalog
                  ON catalog.canonical_path = project.canonical_path;

                CREATE TABLE channel_turn_request (
                    id TEXT PRIMARY KEY,
                    binding_id TEXT NOT NULL REFERENCES channel_conversation_binding(id),
                    aggregate_id TEXT NOT NULL UNIQUE
                        REFERENCES channel_inbound_aggregate(id) ON DELETE CASCADE,
                    external_principal_id TEXT NOT NULL REFERENCES external_principal(id),
                    ack_app_id TEXT NOT NULL,
                    structured_content_json TEXT NOT NULL,
                    addressed_agent_ids_json TEXT NOT NULL,
                    status TEXT NOT NULL CHECK(status IN (
                        'queued', 'admitted', 'completed', 'failed'
                    )),
                    queue_position INTEGER NOT NULL CHECK(queue_position >= 0),
                    camp_id TEXT REFERENCES camp(id),
                    camp_message_id TEXT UNIQUE REFERENCES camp_message(id),
                    camp_turn_id TEXT UNIQUE REFERENCES camp_turn(id),
                    trigger_camp_sequence INTEGER,
                    failure_code TEXT,
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    admitted_at TEXT,
                    completed_at TEXT,
                    updated_at TEXT NOT NULL,
                    CHECK(
                        (status = 'queued' AND admitted_at IS NULL AND completed_at IS NULL
                            AND camp_message_id IS NULL AND camp_turn_id IS NULL)
                        OR (status = 'admitted' AND admitted_at IS NOT NULL
                            AND completed_at IS NULL
                            AND camp_message_id IS NOT NULL AND camp_turn_id IS NOT NULL)
                        OR (status IN ('completed', 'failed') AND completed_at IS NOT NULL)
                    )
                );
                CREATE UNIQUE INDEX channel_turn_request_active_binding_idx
                    ON channel_turn_request(binding_id) WHERE status = 'admitted';
                CREATE INDEX channel_turn_request_queue_idx
                    ON channel_turn_request(binding_id, status, queue_position, created_at, id);

                INSERT INTO channel_turn_request(
                    id, binding_id, aggregate_id, external_principal_id,
                    ack_app_id, structured_content_json, addressed_agent_ids_json,
                    status, queue_position, camp_id, camp_message_id, camp_turn_id,
                    trigger_camp_sequence, failure_code, version,
                    created_at, admitted_at, completed_at, updated_at
                )
                SELECT id, binding_id, aggregate_id, external_principal_id,
                       ack_app_id, structured_content_json, addressed_agent_ids_json,
                       status, queue_position, camp_id, camp_message_id, camp_turn_id,
                       trigger_camp_sequence, failure_code, version,
                       created_at, admitted_at, completed_at, updated_at
                FROM channel_turn_request_v117;

                CREATE TABLE pending_camp_binding (
                    id TEXT PRIMARY KEY,
                    channel_conversation_id TEXT NOT NULL
                        REFERENCES channel_conversation(id) ON DELETE CASCADE,
                    owner_principal_id TEXT NOT NULL REFERENCES external_principal(id),
                    acknowledgement_app_id TEXT NOT NULL CHECK(length(trim(acknowledgement_app_id)) > 0),
                    status TEXT NOT NULL CHECK(status IN (
                        'pending', 'resolving', 'resolved', 'cancelled', 'expired'
                    )),
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    nonce_digest TEXT NOT NULL CHECK(length(trim(nonce_digest)) > 0),
                    expires_at TEXT NOT NULL,
                    project_id TEXT REFERENCES project_catalog_item(id),
                    binding_id TEXT UNIQUE REFERENCES channel_conversation_binding(id),
                    camp_id TEXT UNIQUE REFERENCES camp(id),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    resolved_at TEXT,
                    CHECK(
                        (status IN ('pending', 'resolving')
                            AND project_id IS NULL AND binding_id IS NULL
                            AND camp_id IS NULL AND resolved_at IS NULL)
                        OR (status = 'resolved'
                            AND project_id IS NOT NULL AND binding_id IS NOT NULL
                            AND camp_id IS NOT NULL AND resolved_at IS NOT NULL)
                        OR (status IN ('cancelled', 'expired')
                            AND project_id IS NULL AND binding_id IS NULL
                            AND camp_id IS NULL AND resolved_at IS NOT NULL)
                    )
                );
                CREATE UNIQUE INDEX pending_camp_binding_open_conversation_idx
                    ON pending_camp_binding(channel_conversation_id)
                    WHERE status IN ('pending', 'resolving');
                CREATE INDEX pending_camp_binding_status_idx
                    ON pending_camp_binding(status, expires_at, created_at, id);

                CREATE TABLE pending_camp_message (
                    pending_binding_id TEXT NOT NULL
                        REFERENCES pending_camp_binding(id) ON DELETE CASCADE,
                    aggregate_id TEXT NOT NULL UNIQUE
                        REFERENCES channel_inbound_aggregate(id) ON DELETE CASCADE,
                    external_principal_id TEXT NOT NULL REFERENCES external_principal(id),
                    ack_app_id TEXT NOT NULL CHECK(length(trim(ack_app_id)) > 0),
                    structured_content_json TEXT NOT NULL,
                    addressed_agent_ids_json TEXT NOT NULL,
                    queue_position INTEGER NOT NULL CHECK(queue_position >= 1),
                    created_at TEXT NOT NULL,
                    PRIMARY KEY(pending_binding_id, queue_position)
                );
                CREATE INDEX pending_camp_message_fifo_idx
                    ON pending_camp_message(pending_binding_id, queue_position, created_at, aggregate_id);

                CREATE TABLE channel_delivery (
                    id TEXT PRIMARY KEY,
                    request_id TEXT REFERENCES channel_turn_request(id) ON DELETE CASCADE,
                    pending_binding_id TEXT REFERENCES pending_camp_binding(id) ON DELETE CASCADE,
                    dedupe_key TEXT NOT NULL UNIQUE,
                    delivery_kind TEXT NOT NULL CHECK(delivery_kind IN (
                        'project_selection', 'queue_ack', 'agent_status',
                        'agent_output', 'completion', 'attention'
                    )),
                    target_app_id TEXT NOT NULL,
                    source_agent_id TEXT,
                    source_camp_message_id TEXT REFERENCES camp_message(id),
                    payload_json TEXT NOT NULL,
                    status TEXT NOT NULL CHECK(status IN ('pending', 'attempting', 'sent', 'failed')),
                    attempt_count INTEGER NOT NULL DEFAULT 0 CHECK(attempt_count >= 0),
                    available_at TEXT NOT NULL,
                    lease_owner TEXT,
                    lease_expires_at TEXT,
                    external_delivery_message_id TEXT,
                    failure_code TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    ended_at TEXT,
                    CHECK(
                        (request_id IS NOT NULL AND pending_binding_id IS NULL
                            AND delivery_kind <> 'project_selection')
                        OR (request_id IS NULL AND pending_binding_id IS NOT NULL
                            AND delivery_kind = 'project_selection')
                    ),
                    CHECK(
                        (status IN ('pending', 'attempting') AND ended_at IS NULL)
                        OR (status IN ('sent', 'failed') AND ended_at IS NOT NULL)
                    ),
                    CHECK(
                        (status = 'attempting' AND lease_owner IS NOT NULL
                            AND lease_expires_at IS NOT NULL)
                        OR (status <> 'attempting' AND lease_owner IS NULL
                            AND lease_expires_at IS NULL)
                    )
                );
                CREATE INDEX channel_delivery_claim_idx
                    ON channel_delivery(status, available_at, created_at, id);
                CREATE INDEX channel_delivery_request_idx
                    ON channel_delivery(request_id, status, delivery_kind, id)
                    WHERE request_id IS NOT NULL;
                CREATE INDEX channel_delivery_pending_binding_idx
                    ON channel_delivery(pending_binding_id, status, delivery_kind, id)
                    WHERE pending_binding_id IS NOT NULL;

                INSERT INTO channel_delivery(
                    id, request_id, pending_binding_id, dedupe_key, delivery_kind,
                    target_app_id, source_agent_id, source_camp_message_id,
                    payload_json, status, attempt_count, available_at,
                    lease_owner, lease_expires_at, external_delivery_message_id,
                    failure_code, created_at, updated_at, ended_at
                )
                SELECT id, request_id, NULL, dedupe_key, delivery_kind,
                       target_app_id, source_agent_id, source_camp_message_id,
                       payload_json, status, attempt_count, available_at,
                       lease_owner, lease_expires_at, external_delivery_message_id,
                       failure_code, created_at, updated_at, ended_at
                FROM channel_delivery_v117;

                DROP TABLE channel_delivery_v117;
                DROP TABLE channel_turn_request_v117;
                DROP TABLE channel_conversation_binding_v117;
                DROP TABLE project_binding;

                UPDATE rovai_data_contract
                SET contract_version = 'v1.31', projection_schema_version = 72,
                    reset_reason = NULL, updated_at = datetime('now')
                WHERE singleton = 1;

                INSERT INTO schema_migration(version, applied_at)
                VALUES (118, datetime('now'));
                "#,
            )?;
            validate_migration_foreign_keys(
                &transaction,
                &[
                    "channel_conversation_binding",
                    "channel_delivery",
                    "channel_turn_request",
                    "feishu_owner_app_identity",
                    "feishu_owner_identity",
                    "pending_camp_binding",
                    "pending_camp_message",
                    "project_binding",
                    "project_catalog_item",
                ],
            )?;
            transaction.commit()?;
            Ok(())
        })();
        let pragma_result = self
            .connection
            .execute_batch("PRAGMA legacy_alter_table = OFF; PRAGMA foreign_keys = ON;");
        migration_result?;
        pragma_result?;
        Ok(())
    }

    pub(super) fn migrate_feishu_channel_execution_console_v119(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        transaction.execute_batch(
            r#"
            CREATE TABLE channel_execution_console (
                id TEXT PRIMARY KEY,
                agent_run_id TEXT NOT NULL UNIQUE
                    REFERENCES agent_run(id) ON DELETE CASCADE,
                request_id TEXT NOT NULL
                    REFERENCES channel_turn_request(id) ON DELETE CASCADE,
                channel_conversation_id TEXT NOT NULL
                    REFERENCES channel_conversation(id) ON DELETE CASCADE,
                camp_turn_id TEXT NOT NULL REFERENCES camp_turn(id) ON DELETE CASCADE,
                agent_id TEXT NOT NULL REFERENCES agent_profile(id),
                target_app_id TEXT NOT NULL CHECK(length(trim(target_app_id)) > 0),
                external_message_id TEXT,
                latest_sequence INTEGER NOT NULL DEFAULT 1 CHECK(latest_sequence >= 1),
                delivered_sequence INTEGER NOT NULL DEFAULT 0
                    CHECK(delivered_sequence >= 0 AND delivered_sequence <= latest_sequence),
                latest_snapshot_digest TEXT NOT NULL
                    CHECK(length(trim(latest_snapshot_digest)) > 0),
                state TEXT NOT NULL CHECK(state IN (
                    'opening', 'active', 'terminal', 'recall_pending',
                    'recalled', 'recall_failed'
                )),
                failure_code TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                recalled_at TEXT,
                CHECK(
                    (state IN ('opening', 'active', 'terminal', 'recall_pending')
                        AND recalled_at IS NULL)
                    OR (state IN ('recalled', 'recall_failed') AND recalled_at IS NOT NULL)
                )
            );
            CREATE INDEX channel_execution_console_conversation_idx
                ON channel_execution_console(
                    channel_conversation_id, state, created_at, agent_run_id
                );
            CREATE INDEX channel_execution_console_request_idx
                ON channel_execution_console(request_id, state, agent_run_id);
            CREATE TRIGGER channel_execution_console_identity_immutable
            BEFORE UPDATE ON channel_execution_console
            FOR EACH ROW
            WHEN OLD.agent_run_id <> NEW.agent_run_id
              OR OLD.request_id <> NEW.request_id
              OR OLD.channel_conversation_id <> NEW.channel_conversation_id
              OR OLD.camp_turn_id <> NEW.camp_turn_id
              OR OLD.agent_id <> NEW.agent_id
              OR OLD.target_app_id <> NEW.target_app_id
            BEGIN
                SELECT RAISE(ABORT, 'channel execution console identity is immutable');
            END;

            ALTER TABLE channel_delivery RENAME TO channel_delivery_v118;
            DROP INDEX channel_delivery_claim_idx;
            DROP INDEX channel_delivery_request_idx;
            DROP INDEX channel_delivery_pending_binding_idx;

            CREATE TABLE channel_delivery (
                id TEXT PRIMARY KEY,
                request_id TEXT REFERENCES channel_turn_request(id) ON DELETE CASCADE,
                pending_binding_id TEXT REFERENCES pending_camp_binding(id) ON DELETE CASCADE,
                console_id TEXT REFERENCES channel_execution_console(id) ON DELETE CASCADE,
                dedupe_key TEXT NOT NULL UNIQUE,
                delivery_kind TEXT NOT NULL CHECK(delivery_kind IN (
                    'project_selection', 'queue_ack', 'execution_console_upsert',
                    'execution_console_recall', 'agent_output',
                    'agent_attachment', 'attention'
                )),
                priority INTEGER NOT NULL DEFAULT 60 CHECK(priority BETWEEN 0 AND 100),
                target_app_id TEXT NOT NULL,
                source_agent_id TEXT,
                source_camp_message_id TEXT REFERENCES camp_message(id),
                attachment_ordinal INTEGER CHECK(attachment_ordinal >= 0),
                payload_json TEXT NOT NULL,
                status TEXT NOT NULL CHECK(status IN ('pending', 'attempting', 'sent', 'failed')),
                attempt_count INTEGER NOT NULL DEFAULT 0 CHECK(attempt_count >= 0),
                available_at TEXT NOT NULL,
                lease_owner TEXT,
                lease_expires_at TEXT,
                external_delivery_message_id TEXT,
                failure_code TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                ended_at TEXT,
                CHECK(
                    (request_id IS NOT NULL AND pending_binding_id IS NULL
                        AND delivery_kind <> 'project_selection')
                    OR (request_id IS NULL AND pending_binding_id IS NOT NULL
                        AND delivery_kind = 'project_selection')
                ),
                CHECK(
                    (delivery_kind IN ('execution_console_upsert', 'execution_console_recall')
                        AND console_id IS NOT NULL)
                    OR (delivery_kind NOT IN ('execution_console_upsert', 'execution_console_recall')
                        AND console_id IS NULL)
                ),
                CHECK(
                    (delivery_kind = 'agent_attachment'
                        AND source_camp_message_id IS NOT NULL
                        AND attachment_ordinal IS NOT NULL)
                    OR (delivery_kind <> 'agent_attachment' AND attachment_ordinal IS NULL)
                ),
                CHECK(
                    (status IN ('pending', 'attempting') AND ended_at IS NULL)
                    OR (status IN ('sent', 'failed') AND ended_at IS NOT NULL)
                ),
                CHECK(
                    (status = 'attempting' AND lease_owner IS NOT NULL
                        AND lease_expires_at IS NOT NULL)
                    OR (status <> 'attempting' AND lease_owner IS NULL
                        AND lease_expires_at IS NULL)
                )
            );
            CREATE INDEX channel_delivery_claim_idx
                ON channel_delivery(status, available_at, priority, created_at, id);
            CREATE INDEX channel_delivery_request_idx
                ON channel_delivery(request_id, status, delivery_kind, priority, id)
                WHERE request_id IS NOT NULL;
            CREATE INDEX channel_delivery_pending_binding_idx
                ON channel_delivery(pending_binding_id, status, delivery_kind, id)
                WHERE pending_binding_id IS NOT NULL;
            CREATE INDEX channel_delivery_console_idx
                ON channel_delivery(console_id, status, delivery_kind, id)
                WHERE console_id IS NOT NULL;

            INSERT INTO channel_delivery(
                id, request_id, pending_binding_id, console_id,
                dedupe_key, delivery_kind, priority, target_app_id,
                source_agent_id, source_camp_message_id, attachment_ordinal,
                payload_json, status, attempt_count, available_at,
                lease_owner, lease_expires_at, external_delivery_message_id,
                failure_code, created_at, updated_at, ended_at
            )
            SELECT id, request_id, pending_binding_id, NULL,
                   dedupe_key, delivery_kind,
                   CASE delivery_kind
                       WHEN 'project_selection' THEN 5
                       WHEN 'queue_ack' THEN 20
                       WHEN 'agent_output' THEN 40
                       ELSE 60
                   END,
                   target_app_id, source_agent_id, source_camp_message_id, NULL,
                   payload_json, status, attempt_count, available_at,
                   lease_owner, lease_expires_at, external_delivery_message_id,
                   failure_code, created_at, updated_at, ended_at
            FROM channel_delivery_v118
            WHERE delivery_kind IN (
                'project_selection', 'queue_ack', 'agent_output', 'attention'
            );

            DROP TABLE channel_delivery_v118;

            UPDATE rovai_data_contract
            SET contract_version = 'v1.32', projection_schema_version = 73,
                reset_reason = NULL, updated_at = datetime('now')
            WHERE singleton = 1;

            INSERT INTO schema_migration(version, applied_at)
            VALUES (119, datetime('now'));
            "#,
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_feishu_execution_console_view_state_v120(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        transaction.execute_batch(
            r#"
            ALTER TABLE channel_execution_console
            ADD COLUMN display_mode TEXT NOT NULL DEFAULT 'live'
                CHECK(display_mode IN ('live', 'collapsed', 'expanded'));
            ALTER TABLE channel_execution_console
            ADD COLUMN page_index INTEGER NOT NULL DEFAULT 0 CHECK(page_index >= 0);
            ALTER TABLE channel_execution_console
            ADD COLUMN view_version INTEGER NOT NULL DEFAULT 1 CHECK(view_version >= 1);

            UPDATE channel_execution_console
            SET display_mode = CASE
                    WHEN state IN ('terminal', 'recall_pending', 'recalled', 'recall_failed')
                        THEN 'collapsed'
                    ELSE 'live'
                END,
                page_index = 0,
                view_version = 1;

            UPDATE rovai_data_contract
            SET contract_version = 'v1.33', projection_schema_version = 74,
                reset_reason = NULL, updated_at = datetime('now')
            WHERE singleton = 1;

            INSERT INTO schema_migration(version, applied_at)
            VALUES (120, datetime('now'));
            "#,
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_feishu_execution_console_terminal_sealing_v121(&mut self) -> Result<()> {
        self.connection
            .execute_batch("PRAGMA foreign_keys = OFF; PRAGMA legacy_alter_table = ON;")?;
        let migration_result = (|| -> Result<()> {
            let transaction = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            transaction.execute_batch(
                r#"
                ALTER TABLE channel_execution_console
                    RENAME TO channel_execution_console_v120;
                DROP INDEX channel_execution_console_conversation_idx;
                DROP INDEX channel_execution_console_request_idx;
                DROP TRIGGER channel_execution_console_identity_immutable;

                CREATE TABLE channel_execution_console (
                    id TEXT PRIMARY KEY,
                    agent_run_id TEXT NOT NULL UNIQUE
                        REFERENCES agent_run(id) ON DELETE CASCADE,
                    request_id TEXT NOT NULL
                        REFERENCES channel_turn_request(id) ON DELETE CASCADE,
                    channel_conversation_id TEXT NOT NULL
                        REFERENCES channel_conversation(id) ON DELETE CASCADE,
                    camp_turn_id TEXT NOT NULL REFERENCES camp_turn(id) ON DELETE CASCADE,
                    agent_id TEXT NOT NULL REFERENCES agent_profile(id),
                    target_app_id TEXT NOT NULL CHECK(length(trim(target_app_id)) > 0),
                    external_message_id TEXT,
                    latest_sequence INTEGER NOT NULL DEFAULT 1 CHECK(latest_sequence >= 1),
                    delivered_sequence INTEGER NOT NULL DEFAULT 0
                        CHECK(delivered_sequence >= 0 AND delivered_sequence <= latest_sequence),
                    latest_snapshot_digest TEXT NOT NULL
                        CHECK(length(trim(latest_snapshot_digest)) > 0),
                    state TEXT NOT NULL CHECK(state IN (
                        'opening', 'active', 'terminal_pending', 'terminal_sealed',
                        'recall_pending', 'recalled', 'recall_failed'
                    )),
                    failure_code TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    recalled_at TEXT,
                    display_mode TEXT NOT NULL DEFAULT 'live'
                        CHECK(display_mode IN ('live', 'collapsed', 'expanded')),
                    page_index INTEGER NOT NULL DEFAULT 0 CHECK(page_index >= 0),
                    view_version INTEGER NOT NULL DEFAULT 1 CHECK(view_version >= 1),
                    CHECK(
                        (state IN (
                            'opening', 'active', 'terminal_pending', 'terminal_sealed',
                            'recall_pending'
                        ) AND recalled_at IS NULL)
                        OR (state IN ('recalled', 'recall_failed') AND recalled_at IS NOT NULL)
                    )
                );

                INSERT INTO channel_execution_console(
                    id, agent_run_id, request_id, channel_conversation_id,
                    camp_turn_id, agent_id, target_app_id, external_message_id,
                    latest_sequence, delivered_sequence, latest_snapshot_digest,
                    state, failure_code, created_at, updated_at, recalled_at,
                    display_mode, page_index, view_version
                )
                SELECT id, agent_run_id, request_id, channel_conversation_id,
                       camp_turn_id, agent_id, target_app_id, external_message_id,
                       latest_sequence, delivered_sequence, latest_snapshot_digest,
                       CASE state WHEN 'terminal' THEN 'terminal_sealed' ELSE state END,
                       failure_code, created_at, updated_at, recalled_at,
                       display_mode, page_index, view_version
                FROM channel_execution_console_v120;

                DROP TABLE channel_execution_console_v120;
                CREATE INDEX channel_execution_console_conversation_idx
                    ON channel_execution_console(
                        channel_conversation_id, state, created_at, agent_run_id
                    );
                CREATE INDEX channel_execution_console_request_idx
                    ON channel_execution_console(request_id, state, agent_run_id);
                CREATE TRIGGER channel_execution_console_identity_immutable
                BEFORE UPDATE ON channel_execution_console
                FOR EACH ROW
                WHEN OLD.agent_run_id <> NEW.agent_run_id
                  OR OLD.request_id <> NEW.request_id
                  OR OLD.channel_conversation_id <> NEW.channel_conversation_id
                  OR OLD.camp_turn_id <> NEW.camp_turn_id
                  OR OLD.agent_id <> NEW.agent_id
                  OR OLD.target_app_id <> NEW.target_app_id
                BEGIN
                    SELECT RAISE(ABORT, 'channel execution console identity is immutable');
                END;

                UPDATE rovai_data_contract
                SET contract_version = 'v1.34', projection_schema_version = 75,
                    reset_reason = NULL, updated_at = datetime('now')
                WHERE singleton = 1;

                INSERT INTO schema_migration(version, applied_at)
                VALUES (121, datetime('now'));
                "#,
            )?;
            validate_migration_foreign_keys(&transaction, &["channel_execution_console"])?;
            transaction.commit()?;
            Ok(())
        })();
        let pragma_result = self
            .connection
            .execute_batch("PRAGMA legacy_alter_table = OFF; PRAGMA foreign_keys = ON;");
        migration_result?;
        pragma_result?;
        Ok(())
    }

    pub(super) fn migrate_dingtalk_channel_v122(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        transaction.execute_batch(
            r#"
            CREATE TABLE dingtalk_account (
                id TEXT PRIMARY KEY,
                user_id_digest TEXT NOT NULL CHECK(length(user_id_digest) > 0),
                corp_id TEXT NOT NULL CHECK(length(trim(corp_id)) > 0),
                user_name TEXT NOT NULL CHECK(length(trim(user_name)) > 0),
                corp_name TEXT NOT NULL CHECK(length(trim(corp_name)) > 0),
                oauth_profile_ref TEXT NOT NULL UNIQUE
                    CHECK(length(trim(oauth_profile_ref)) > 0),
                status TEXT NOT NULL
                    CHECK(status IN ('connected', 'disconnected', 'oauth_expired')),
                version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                connected_at TEXT NOT NULL,
                last_verified_at TEXT NOT NULL,
                disconnected_at TEXT,
                UNIQUE(corp_id, user_id_digest),
                CHECK(
                    (status = 'connected' AND disconnected_at IS NULL)
                    OR (status <> 'connected' AND disconnected_at IS NOT NULL)
                )
            );
            CREATE UNIQUE INDEX dingtalk_account_single_connected_idx
                ON dingtalk_account(status) WHERE status = 'connected';

            CREATE TABLE dingtalk_owner_identity (
                account_id TEXT PRIMARY KEY
                    REFERENCES dingtalk_account(id) ON DELETE CASCADE,
                corp_id TEXT NOT NULL CHECK(length(trim(corp_id)) > 0),
                canonical_owner_principal_id TEXT NOT NULL UNIQUE,
                user_id_digest TEXT NOT NULL CHECK(length(user_id_digest) > 0),
                version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                UNIQUE(corp_id, user_id_digest)
            );

            CREATE TABLE dingtalk_member_bot_publication_intent (
                id TEXT PRIMARY KEY,
                agent_id TEXT NOT NULL REFERENCES agent_profile(id),
                account_id TEXT NOT NULL REFERENCES dingtalk_account(id),
                expected_user_id_digest TEXT NOT NULL
                    CHECK(length(expected_user_id_digest) > 0),
                expected_corp_id TEXT NOT NULL CHECK(length(trim(expected_corp_id)) > 0),
                requested_app_name TEXT NOT NULL CHECK(length(trim(requested_app_name)) > 0),
                provisioning_mode TEXT NOT NULL CHECK(provisioning_mode = 'dws_gateway'),
                state TEXT NOT NULL CHECK(state IN (
                    'created', 'account_verified', 'app_created', 'credentials_read',
                    'avatar_configured', 'robot_configured', 'permissions_configured',
                    'version_created', 'awaiting_approver_selection',
                    'awaiting_approval', 'version_released', 'stream_verified',
                    'card_verified', 'completed', 'failed_recoverable',
                    'failed_unknown_remote_state'
                )),
                remote_unified_app_id TEXT,
                app_key TEXT,
                robot_code TEXT,
                credential_ref TEXT,
                version_id TEXT,
                approval_mode TEXT CHECK(
                    approval_mode IS NULL
                    OR approval_mode IN ('NO_APPROVAL', 'SELECT_APPROVER', 'AUTO')
                ),
                approver_user_id_digest TEXT,
                last_completed_step TEXT,
                failure_code TEXT,
                version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                completed_at TEXT,
                UNIQUE(agent_id),
                UNIQUE(remote_unified_app_id),
                UNIQUE(app_key),
                UNIQUE(credential_ref),
                CHECK(
                    (state IN ('created', 'account_verified')
                        AND remote_unified_app_id IS NULL)
                    OR state NOT IN ('created', 'account_verified')
                ),
                CHECK(
                    (state = 'completed' AND completed_at IS NOT NULL
                        AND remote_unified_app_id IS NOT NULL
                        AND app_key IS NOT NULL AND robot_code IS NOT NULL
                        AND credential_ref IS NOT NULL AND version_id IS NOT NULL
                        AND failure_code IS NULL)
                    OR state <> 'completed'
                ),
                CHECK(
                    (state IN ('failed_recoverable', 'failed_unknown_remote_state')
                        AND failure_code IS NOT NULL)
                    OR state NOT IN ('failed_recoverable', 'failed_unknown_remote_state')
                )
            );
            CREATE INDEX dingtalk_publication_intent_state_idx
                ON dingtalk_member_bot_publication_intent(state, updated_at DESC, id);

            CREATE TABLE dingtalk_member_bot (
                agent_id TEXT PRIMARY KEY REFERENCES agent_profile(id),
                account_id TEXT NOT NULL REFERENCES dingtalk_account(id),
                unified_app_id TEXT NOT NULL UNIQUE
                    CHECK(length(trim(unified_app_id)) > 0),
                app_key TEXT NOT NULL UNIQUE CHECK(length(trim(app_key)) > 0),
                robot_code TEXT NOT NULL UNIQUE CHECK(length(trim(robot_code)) > 0),
                bot_display_name TEXT NOT NULL CHECK(length(trim(bot_display_name)) > 0),
                credential_ref TEXT NOT NULL UNIQUE CHECK(length(trim(credential_ref)) > 0),
                owner_user_id_digest TEXT NOT NULL CHECK(length(owner_user_id_digest) > 0),
                status TEXT NOT NULL CHECK(status IN ('published', 'disabled')),
                failure_code TEXT,
                version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                published_at TEXT NOT NULL,
                CHECK(status <> 'published' OR failure_code IS NULL)
            );
            CREATE INDEX dingtalk_member_bot_status_idx
                ON dingtalk_member_bot(status, updated_at DESC, agent_id);

            CREATE TABLE dingtalk_owner_app_identity (
                app_key TEXT PRIMARY KEY,
                account_id TEXT NOT NULL REFERENCES dingtalk_account(id),
                corp_id TEXT NOT NULL CHECK(length(trim(corp_id)) > 0),
                user_id_digest TEXT NOT NULL CHECK(length(user_id_digest) > 0),
                version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                UNIQUE(account_id, app_key)
            );

            CREATE VIEW channel_member_bot_directory AS
            SELECT 'feishu' AS provider, agent_id, account_id, app_id,
                   app_id AS remote_app_id, NULL AS robot_code,
                   bot_display_name, credential_ref, status, failure_code,
                   version, 'open_id' AS owner_identity_kind
            FROM feishu_member_bot
            UNION ALL
            SELECT 'dingtalk' AS provider, agent_id, account_id, app_key AS app_id,
                   unified_app_id AS remote_app_id, robot_code,
                   bot_display_name, credential_ref, status, failure_code,
                   version, 'user_id' AS owner_identity_kind
            FROM dingtalk_member_bot;

            CREATE VIEW channel_owner_app_identity_directory AS
            SELECT 'feishu' AS provider, app_id, account_id,
                   'open_id' AS identity_kind, open_id_digest AS identity_digest,
                   version, updated_at
            FROM feishu_owner_app_identity
            UNION ALL
            SELECT 'dingtalk' AS provider, app_key AS app_id, account_id,
                   'user_id' AS identity_kind, user_id_digest AS identity_digest,
                   version, updated_at
            FROM dingtalk_owner_app_identity;

            UPDATE rovai_data_contract
            SET contract_version = 'v1.35', projection_schema_version = 76,
                reset_reason = NULL, updated_at = datetime('now')
            WHERE singleton = 1;

            INSERT INTO schema_migration(version, applied_at)
            VALUES (122, datetime('now'));
            "#,
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_dingtalk_direct_open_platform_v123(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        transaction.execute_batch(
            r#"
            ALTER TABLE dingtalk_member_bot_publication_intent
                RENAME TO dingtalk_member_bot_publication_intent_v122;
            DROP INDEX dingtalk_publication_intent_state_idx;

            CREATE TABLE dingtalk_member_bot_publication_intent (
                id TEXT PRIMARY KEY,
                agent_id TEXT NOT NULL REFERENCES agent_profile(id),
                account_id TEXT NOT NULL REFERENCES dingtalk_account(id),
                expected_user_id_digest TEXT NOT NULL
                    CHECK(length(expected_user_id_digest) > 0),
                expected_corp_id TEXT NOT NULL CHECK(length(trim(expected_corp_id)) > 0),
                requested_app_name TEXT NOT NULL CHECK(length(trim(requested_app_name)) > 0),
                provisioning_mode TEXT NOT NULL
                    CHECK(provisioning_mode = 'direct_open_platform'),
                state TEXT NOT NULL CHECK(state IN (
                    'created', 'account_verified', 'app_created', 'credentials_read',
                    'avatar_configured', 'robot_configured', 'permissions_configured',
                    'version_created', 'awaiting_approver_selection',
                    'awaiting_approval', 'version_released', 'stream_verified',
                    'card_verified', 'completed', 'failed_recoverable',
                    'failed_unknown_remote_state'
                )),
                remote_unified_app_id TEXT,
                app_key TEXT,
                robot_code TEXT,
                credential_ref TEXT,
                version_id TEXT,
                approval_mode TEXT CHECK(
                    approval_mode IS NULL
                    OR approval_mode IN ('NO_APPROVAL', 'SELECT_APPROVER', 'AUTO')
                ),
                approver_user_id_digest TEXT,
                last_completed_step TEXT,
                failure_code TEXT,
                version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                completed_at TEXT,
                UNIQUE(agent_id),
                UNIQUE(remote_unified_app_id),
                UNIQUE(app_key),
                UNIQUE(credential_ref),
                CHECK(
                    (state IN ('created', 'account_verified')
                        AND remote_unified_app_id IS NULL)
                    OR state NOT IN ('created', 'account_verified')
                ),
                CHECK(
                    (state = 'completed' AND completed_at IS NOT NULL
                        AND remote_unified_app_id IS NOT NULL
                        AND app_key IS NOT NULL AND robot_code IS NOT NULL
                        AND credential_ref IS NOT NULL AND version_id IS NOT NULL
                        AND failure_code IS NULL)
                    OR state <> 'completed'
                ),
                CHECK(
                    (state IN ('failed_recoverable', 'failed_unknown_remote_state')
                        AND failure_code IS NOT NULL)
                    OR state NOT IN ('failed_recoverable', 'failed_unknown_remote_state')
                )
            );
            INSERT INTO dingtalk_member_bot_publication_intent(
                id, agent_id, account_id, expected_user_id_digest,
                expected_corp_id, requested_app_name, provisioning_mode,
                state, remote_unified_app_id, app_key, robot_code,
                credential_ref, version_id, approval_mode,
                approver_user_id_digest, last_completed_step, failure_code,
                version, created_at, updated_at, completed_at
            )
            SELECT id, agent_id, account_id, expected_user_id_digest,
                   expected_corp_id, requested_app_name, 'direct_open_platform',
                   state, remote_unified_app_id, app_key, robot_code,
                   credential_ref, version_id, approval_mode,
                   approver_user_id_digest, last_completed_step, failure_code,
                   version, created_at, updated_at, completed_at
            FROM dingtalk_member_bot_publication_intent_v122;
            DROP TABLE dingtalk_member_bot_publication_intent_v122;
            CREATE INDEX dingtalk_publication_intent_state_idx
                ON dingtalk_member_bot_publication_intent(state, updated_at DESC, id);

            UPDATE rovai_data_contract
            SET contract_version = 'v1.36', projection_schema_version = 77,
                reset_reason = NULL, updated_at = datetime('now')
            WHERE singleton = 1;

            INSERT INTO schema_migration(version, applied_at)
            VALUES (123, datetime('now'));
            "#,
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_channel_storage_v124(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        transaction.execute_batch(
            r#"
            CREATE TABLE channel_credentials (
                credential_ref TEXT PRIMARY KEY NOT NULL
                    CHECK(length(trim(credential_ref)) > 0 AND length(credential_ref) <= 128),
                provider TEXT NOT NULL CHECK(provider IN ('feishu', 'dingtalk')),
                credential_kind TEXT NOT NULL CHECK(credential_kind = 'member_bot'),
                remote_app_id TEXT NOT NULL
                    CHECK(length(trim(remote_app_id)) > 0 AND length(remote_app_id) <= 512),
                payload_json TEXT NOT NULL
                    CHECK(length(payload_json) > 0 AND length(payload_json) <= 65536),
                schema_version INTEGER NOT NULL DEFAULT 1 CHECK(schema_version = 1),
                revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                UNIQUE(provider, credential_kind, remote_app_id)
            );
            CREATE INDEX channel_credentials_provider_idx
                ON channel_credentials(provider);
            CREATE INDEX channel_credentials_remote_app_idx
                ON channel_credentials(provider, remote_app_id);

            CREATE TABLE channel_developer_sessions (
                provider TEXT PRIMARY KEY NOT NULL CHECK(provider IN ('feishu', 'dingtalk')),
                account_id TEXT NOT NULL
                    CHECK(length(trim(account_id)) > 0 AND length(account_id) <= 128),
                identity_json TEXT NOT NULL
                    CHECK(length(identity_json) > 0 AND length(identity_json) <= 65536),
                session_json TEXT NOT NULL
                    CHECK(length(session_json) > 0 AND length(session_json) <= 1048576),
                schema_version INTEGER NOT NULL DEFAULT 1 CHECK(schema_version = 1),
                revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            UPDATE rovai_data_contract
            SET contract_version = 'v1.37', projection_schema_version = 78,
                reset_reason = NULL, updated_at = datetime('now')
            WHERE singleton = 1;

            INSERT INTO schema_migration(version, applied_at)
            VALUES (124, datetime('now'));
            "#,
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_execution_console_snapshots_v125(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        transaction.execute_batch(
            r#"
            ALTER TABLE channel_execution_console ADD COLUMN terminal_snapshot_json TEXT
                CHECK(terminal_snapshot_json IS NULL OR (
                    json_valid(terminal_snapshot_json)
                    AND json_extract(terminal_snapshot_json, '$.schemaVersion') IS 1
                ));
            ALTER TABLE channel_execution_console DROP COLUMN display_mode;
            ALTER TABLE channel_execution_console DROP COLUMN page_index;
            ALTER TABLE channel_execution_console DROP COLUMN view_version;
            "#,
        )?;
        crate::channel::backfill_sealed_execution_console_snapshots(&transaction)?;
        transaction.execute_batch(
            r#"
            CREATE TRIGGER channel_execution_console_snapshot_immutable
            BEFORE UPDATE OF terminal_snapshot_json, latest_sequence ON channel_execution_console
            FOR EACH ROW
            WHEN OLD.terminal_snapshot_json IS NOT NULL
              AND (NEW.terminal_snapshot_json IS NOT OLD.terminal_snapshot_json
                OR NEW.latest_sequence <> OLD.latest_sequence)
            BEGIN
                SELECT RAISE(ABORT, 'sealed execution console snapshot is immutable');
            END;

            UPDATE rovai_data_contract
            SET contract_version = 'v1.38', projection_schema_version = 79,
                reset_reason = NULL, updated_at = datetime('now')
            WHERE singleton = 1;
            INSERT INTO schema_migration(version, applied_at)
            VALUES (125, datetime('now'));
            "#,
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_pending_camp_inputs_v126(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        for (_, schema) in PENDING_CAMP_SCHEMA_OBJECTS {
            transaction.execute_batch(schema)?;
        }
        transaction.execute(
            "INSERT INTO schema_migration(version, applied_at) VALUES (126, datetime('now'))",
            [],
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_camp_member_fast_v127(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        transaction.execute_batch(
            "ALTER TABLE agent_profile ADD COLUMN runtime_binding_revision TEXT NOT NULL DEFAULT '';
             UPDATE agent_profile SET runtime_binding_revision = lower(hex(randomblob(16)));
             ALTER TABLE runtime_usage_run_summary ADD COLUMN observed_service_tier TEXT;",
        )?;
        for (_, schema) in CAMP_FAST_SCHEMA_OBJECTS {
            transaction.execute_batch(schema)?;
        }
        transaction.execute(
            "INSERT INTO schema_migration(version, applied_at) VALUES (127, datetime('now'))",
            [],
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_merged_channel_contract_v128(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let state = load_receipts(&transaction)?;
        if !state.applied[126]
            || !state.applied[127]
            || !state.admits(
                V128_MIGRATION_SOURCE_DATA_CONTRACT_VERSION,
                V128_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION,
                V116_CLASSIFIER_VERSION,
            )
        {
            anyhow::bail!(
                "merged channel contract requires complete channel, Pending and Fast migrations"
            );
        }
        validate_joined_channel_schema(&transaction)?;
        transaction.execute(
            "UPDATE rovai_data_contract SET contract_version = ?1, projection_schema_version = ?2,
             updated_at = datetime('now') WHERE singleton = 1",
            params![
                V129_MIGRATION_SOURCE_DATA_CONTRACT_VERSION,
                V129_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
            ],
        )?;
        transaction.execute(
            "INSERT INTO schema_migration(version, applied_at) VALUES (128, datetime('now'))",
            [],
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn reconcile_main_camp_migration_collision(&mut self) -> Result<bool> {
        let Some(source) = main_camp_migration_collision(&self.connection)? else {
            return Ok(false);
        };
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        if main_camp_migration_collision(&transaction)? != Some(source) {
            anyhow::bail!("main Camp migration identity changed before reconciliation");
        }
        // Preserve original timestamps and every feature row. New high-numbered
        // receipts survive the lower channel chain and its historical seals.
        transaction.execute(
            "UPDATE schema_migration SET version = 126 WHERE version = 117",
            [],
        )?;
        if source.has_fast() {
            transaction.execute(
                "UPDATE schema_migration SET version = 127 WHERE version = 118",
                [],
            )?;
        }
        if source == MainThreadMigrationSource::FastLifetime {
            transaction.execute(
                "UPDATE schema_migration SET version = 130 WHERE version = 119",
                [],
            )?;
        }
        transaction.execute(
            "UPDATE rovai_data_contract SET contract_version = ?1, projection_schema_version = ?2,
             updated_at = datetime('now') WHERE singleton = 1",
            params![
                V117_MIGRATION_SOURCE_DATA_CONTRACT_VERSION,
                V117_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
            ],
        )?;
        transaction.commit()?;
        Ok(true)
    }

    pub(super) fn migrate_execution_evidence_index_v129(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let state = load_receipts(&transaction)?;
        if !state.admits(
            V129_MIGRATION_SOURCE_DATA_CONTRACT_VERSION,
            V129_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION,
            V116_CLASSIFIER_VERSION,
        ) {
            anyhow::bail!("execution evidence index migration requires the complete joined schema");
        }
        // The UNIQUE constraint already owns this exact ordered B-tree. Never
        // remove the additional index unless the constraint can serve its reads.
        let has_sequence_constraint: bool = transaction.query_row(
            r#"
            SELECT EXISTS (
                SELECT 1 FROM pragma_index_list('agent_run_execution_evidence') AS idx
                WHERE idx.origin = 'u' AND idx."unique" = 1 AND idx.partial = 0
                  AND (SELECT COUNT(*) FROM pragma_index_xinfo(idx.name) WHERE key = 1) = 2
                  AND EXISTS (
                      SELECT 1 FROM pragma_index_xinfo(idx.name)
                      WHERE key = 1 AND seqno = 0 AND name = 'agent_run_id'
                        AND "desc" = 0 AND coll = 'BINARY'
                  )
                  AND EXISTS (
                      SELECT 1 FROM pragma_index_xinfo(idx.name)
                      WHERE key = 1 AND seqno = 1 AND name = 'sequence'
                        AND "desc" = 0 AND coll = 'BINARY'
                  )
            )
            "#,
            [],
            |row| row.get(0),
        )?;
        if !has_sequence_constraint {
            anyhow::bail!("execution evidence sequence constraint is missing or incompatible");
        }
        transaction
            .execute_batch("DROP INDEX IF EXISTS agent_run_execution_evidence_run_sequence_idx;")?;
        transaction.execute(
            "UPDATE rovai_data_contract SET contract_version = ?1, projection_schema_version = ?2,
             updated_at = datetime('now') WHERE singleton = 1",
            params![
                V130_MIGRATION_SOURCE_DATA_CONTRACT_VERSION,
                V130_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
            ],
        )?;
        transaction.execute(
            "INSERT INTO schema_migration(version, applied_at) VALUES (129, datetime('now'))",
            [],
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_fast_preference_lifetime_v130(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let state = load_receipts(&transaction)?;
        if state.applied[130]
            || !state.admits(
                V130_MIGRATION_SOURCE_DATA_CONTRACT_VERSION,
                V130_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION,
                V116_CLASSIFIER_VERSION,
            )
            || !pending_fast_schema_matches(&transaction, MainThreadMigrationSource::Fast)?
        {
            anyhow::bail!("Fast lifetime migration requires the exact legacy Fast schema");
        }
        transaction.execute_batch(
            "UPDATE camp_member_fast_preference SET eligible = 0, runtime_default_fast = NULL;
             DROP TRIGGER agent_profile_fast_revision_update;",
        )?;
        for (_, schema) in CAMP_FAST_LIFETIME_SCHEMA_OBJECTS {
            transaction.execute_batch(schema)?;
        }
        transaction.execute(
            "INSERT INTO schema_migration(version, applied_at) VALUES (130, datetime('now'))",
            [],
        )?;
        // No contract marker here: main's already-applied 119 is mapped to 130
        // before the channel chain. The separate seal runs for both sources.
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_fast_lifetime_contract_v131(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let state = load_receipts(&transaction)?;
        if !state.applied[130]
            || !state.admits(
                V130_MIGRATION_SOURCE_DATA_CONTRACT_VERSION,
                V130_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION,
                V116_CLASSIFIER_VERSION,
            )
        {
            anyhow::bail!("Fast lifetime contract requires all channel and Fast migrations");
        }
        validate_joined_channel_schema(&transaction)?;
        transaction.execute(
            "UPDATE rovai_data_contract SET contract_version = ?1, projection_schema_version = ?2,
             updated_at = datetime('now') WHERE singleton = 1",
            params![
                V132_MIGRATION_SOURCE_DATA_CONTRACT_VERSION,
                V132_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
            ],
        )?;
        transaction.execute(
            "INSERT INTO schema_migration(version, applied_at) VALUES (131, datetime('now'))",
            [],
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_pending_quick_chat_v132(&mut self) -> Result<()> {
        self.connection
            .execute_batch("PRAGMA foreign_keys = OFF;")?;
        let migration_result = (|| -> Result<()> {
            let transaction = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            let marker = transaction.query_row(
                "SELECT contract_version, projection_schema_version, classifier_version
                 FROM rovai_data_contract WHERE singleton = 1",
                [],
                |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, i64>(1)?,
                        row.get::<_, String>(2)?,
                    ))
                },
            )?;
            let state = load_receipts(&transaction)?;
            if marker.0 != V132_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
                || marker.1 != V132_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
                || !state.admits(&marker.0, marker.1, &marker.2)
            {
                anyhow::bail!(
                    "Quick Chat picker migration requires the exact preceding data contract"
                );
            }
            transaction.execute_batch(
                r#"
                CREATE TABLE pending_camp_binding_v132 (
                    id TEXT PRIMARY KEY,
                    channel_conversation_id TEXT NOT NULL
                        REFERENCES channel_conversation(id) ON DELETE CASCADE,
                    owner_principal_id TEXT NOT NULL REFERENCES external_principal(id),
                    acknowledgement_app_id TEXT NOT NULL CHECK(length(trim(acknowledgement_app_id)) > 0),
                    status TEXT NOT NULL CHECK(status IN (
                        'pending', 'resolving', 'resolved', 'cancelled', 'expired'
                    )),
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    nonce_digest TEXT NOT NULL CHECK(length(trim(nonce_digest)) > 0),
                    expires_at TEXT NOT NULL,
                    project_id TEXT REFERENCES project_catalog_item(id),
                    binding_id TEXT UNIQUE REFERENCES channel_conversation_binding(id),
                    camp_id TEXT UNIQUE REFERENCES camp(id),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    resolved_at TEXT,
                    CHECK(
                        (status IN ('pending', 'resolving')
                            AND project_id IS NULL AND binding_id IS NULL
                            AND camp_id IS NULL AND resolved_at IS NULL)
                        OR (status = 'resolved'
                            AND binding_id IS NOT NULL
                            AND camp_id IS NOT NULL AND resolved_at IS NOT NULL)
                        OR (status IN ('cancelled', 'expired')
                            AND project_id IS NULL AND binding_id IS NULL
                            AND camp_id IS NULL AND resolved_at IS NOT NULL)
                    )
                );
                INSERT INTO pending_camp_binding_v132
                SELECT * FROM pending_camp_binding;
                DROP TABLE pending_camp_binding;
                ALTER TABLE pending_camp_binding_v132 RENAME TO pending_camp_binding;
                CREATE UNIQUE INDEX pending_camp_binding_open_conversation_idx
                    ON pending_camp_binding(channel_conversation_id)
                    WHERE status IN ('pending', 'resolving');
                CREATE INDEX pending_camp_binding_status_idx
                    ON pending_camp_binding(status, expires_at, created_at, id);
                "#,
            )?;
            validate_migration_foreign_keys(&transaction, &["pending_camp_binding"])?;
            transaction.execute(
                "UPDATE rovai_data_contract SET contract_version = ?1, projection_schema_version = ?2,
                 updated_at = datetime('now') WHERE singleton = 1",
                params![V133_MIGRATION_SOURCE_DATA_CONTRACT_VERSION, V133_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION],
            )?;
            transaction.execute(
                "INSERT INTO schema_migration(version, applied_at) VALUES (132, datetime('now'))",
                [],
            )?;
            transaction.commit()?;
            Ok(())
        })();
        let pragma_result = self.connection.execute_batch("PRAGMA foreign_keys = ON;");
        migration_result?;
        pragma_result?;
        Ok(())
    }
}

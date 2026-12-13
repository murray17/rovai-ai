use super::*;

pub(super) const CAMP_FAST_SCHEMA_OBJECTS: &[(&str, &str)] = &[
    (
        "agent_profile_fast_revision_insert",
        r#"CREATE TRIGGER agent_profile_fast_revision_insert AFTER INSERT ON agent_profile
            WHEN NEW.runtime_binding_revision = '' BEGIN
                UPDATE agent_profile SET runtime_binding_revision = lower(hex(randomblob(16))) WHERE id = NEW.id;
            END;"#,
    ),
    (
        "agent_profile_fast_revision_update",
        r#"CREATE TRIGGER agent_profile_fast_revision_update
            AFTER UPDATE OF selected_runtime_adapter_kind, default_runtime_installation_id,
                default_model_selection_json, default_permission_config_json ON agent_profile
            WHEN OLD.selected_runtime_adapter_kind IS NOT NEW.selected_runtime_adapter_kind
              OR OLD.default_runtime_installation_id IS NOT NEW.default_runtime_installation_id
              OR OLD.default_model_selection_json IS NOT NEW.default_model_selection_json
              OR OLD.default_permission_config_json IS NOT NEW.default_permission_config_json
            BEGIN
                UPDATE agent_profile SET runtime_binding_revision = lower(hex(randomblob(16))) WHERE id = NEW.id;
                DELETE FROM camp_member_fast_preference WHERE agent_id = NEW.id;
            END;"#,
    ),
    (
        "camp_member_fast_preference",
        r#"CREATE TABLE camp_member_fast_preference (
                camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
                agent_id TEXT NOT NULL REFERENCES agent_profile(id) ON DELETE CASCADE,
                runtime_binding_revision TEXT NOT NULL,
                fast_override INTEGER CHECK(fast_override IN (0, 1)),
                cwd TEXT NOT NULL,
                executable_fingerprint TEXT NOT NULL,
                eligible INTEGER NOT NULL DEFAULT 0 CHECK(eligible IN (0, 1)),
                runtime_default_fast INTEGER CHECK(runtime_default_fast IN (0, 1)),
                observed_fast_state TEXT NOT NULL DEFAULT 'unknown'
                    CHECK(observed_fast_state IN ('unknown', 'standard', 'fast', 'cooldown')),
                unavailable_reason TEXT,
                PRIMARY KEY(camp_id, agent_id)
            );"#,
    ),
];

pub(super) const PENDING_CAMP_SCHEMA_OBJECTS: &[(&str, &str)] = &[
    (
        "pending_camp_input",
        r#"CREATE TABLE pending_camp_input (
                id TEXT PRIMARY KEY,
                camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
                enqueue_sequence INTEGER NOT NULL CHECK(enqueue_sequence > 0),
                revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0),
                state TEXT NOT NULL DEFAULT 'queued'
                    CHECK(state IN ('queued', 'needs_repair', 'published', 'cancelled')),
                structured_content_json TEXT NOT NULL,
                reply_to_camp_message_id TEXT,
                recipient_selection_required INTEGER NOT NULL DEFAULT 0
                    CHECK(recipient_selection_required IN (0, 1)),
                execution_json TEXT NOT NULL,
                user_id TEXT NOT NULL,
                published_camp_message_id TEXT,
                published_camp_turn_id TEXT,
                published_at TEXT,
                last_attempt_error_code TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                UNIQUE(camp_id, enqueue_sequence),
                UNIQUE(camp_id, id),
                CHECK((state = 'published') = (published_camp_message_id IS NOT NULL))
            );"#,
    ),
    (
        "pending_camp_input_queue_idx",
        r#"CREATE INDEX pending_camp_input_queue_idx
                ON pending_camp_input(camp_id, enqueue_sequence)
                WHERE state IN ('queued', 'needs_repair');"#,
    ),
    (
        "pending_input_edit_session",
        r#"CREATE TABLE pending_input_edit_session (
                camp_id TEXT PRIMARY KEY REFERENCES camp(id) ON DELETE CASCADE,
                pending_input_id TEXT NOT NULL UNIQUE,
                edit_token TEXT NOT NULL,
                base_pending_revision INTEGER NOT NULL,
                recovery_required INTEGER NOT NULL DEFAULT 0 CHECK(recovery_required IN (0, 1)),
                FOREIGN KEY(camp_id, pending_input_id)
                    REFERENCES pending_camp_input(camp_id, id) ON DELETE CASCADE
            );"#,
    ),
];

// The literal wire schema of main migration 119. Keep the legacy definitions
// above intact: admission must distinguish both already-shipped Fast sources.
pub(super) const CAMP_FAST_LIFETIME_SCHEMA_OBJECTS: &[(&str, &str)] = &[
    (
        "agent_profile_fast_revision_update",
        r#"CREATE TRIGGER agent_profile_fast_revision_update
            AFTER UPDATE OF selected_runtime_adapter_kind, default_runtime_installation_id ON agent_profile
            WHEN OLD.selected_runtime_adapter_kind IS NOT NEW.selected_runtime_adapter_kind
              OR OLD.default_runtime_installation_id IS NOT NEW.default_runtime_installation_id
            BEGIN
                UPDATE agent_profile SET runtime_binding_revision = lower(hex(randomblob(16))) WHERE id = NEW.id;
                DELETE FROM camp_member_fast_preference WHERE agent_id = NEW.id;
            END;"#,
    ),
    (
        "agent_profile_fast_model_update",
        r#"CREATE TRIGGER agent_profile_fast_model_update
            AFTER UPDATE OF default_model_selection_json ON agent_profile
            WHEN OLD.default_model_selection_json IS NOT NEW.default_model_selection_json
            BEGIN
                UPDATE camp_member_fast_preference
                    SET eligible = 0, runtime_default_fast = NULL
                    WHERE agent_id = NEW.id;
            END;"#,
    ),
    (
        "adapter_installation_fast_binding_update",
        r#"CREATE TRIGGER adapter_installation_fast_binding_update
            AFTER UPDATE OF adapter_kind, executable_path, auth_scope ON adapter_installation
            WHEN OLD.adapter_kind IS NOT NEW.adapter_kind
              OR OLD.executable_path IS NOT NEW.executable_path
              OR OLD.auth_scope IS NOT NEW.auth_scope
            BEGIN
                UPDATE agent_profile SET runtime_binding_revision = lower(hex(randomblob(16)))
                    WHERE default_runtime_installation_id = NEW.id;
                DELETE FROM camp_member_fast_preference WHERE agent_id IN (
                    SELECT id FROM agent_profile WHERE default_runtime_installation_id = NEW.id
                );
            END;"#,
    ),
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum MainThreadMigrationSource {
    Pending,
    Fast,
    FastLifetime,
}

impl MainThreadMigrationSource {
    pub(super) fn has_fast(self) -> bool {
        self != Self::Pending
    }

    pub(super) fn last_migration(self) -> i64 {
        match self {
            Self::Pending => 117,
            Self::Fast => 118,
            Self::FastLifetime => 119,
        }
    }
}

pub(super) const V147_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.54";

pub(super) const V147_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 96;

pub(super) const V145_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.53";

pub(super) const V145_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 95;

pub(super) const V144_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.53";

pub(super) const V144_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 94;

pub(super) const V143_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.53";

pub(super) const V143_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 93;

pub(super) const V142_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.53";

pub(super) const V142_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 92;

pub(super) const V141_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.50";

pub(super) const V141_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 91;

pub(super) const V140_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.49";

pub(super) const V140_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 90;

pub(super) const V139_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.48";

pub(super) const V139_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 89;

pub(super) const V138_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.47";

pub(super) const V138_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 88;

pub(super) const V137_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.46";

pub(super) const V137_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 87;

pub(super) const V136_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.45";

pub(super) const V136_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 86;

pub(super) const V135_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.44";

pub(super) const V135_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 85;

pub(super) const V134_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.43";

pub(super) const V134_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 84;

pub(super) const V133_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.42";

pub(super) const V133_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 83;

pub(super) const V132_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.41";

pub(super) const V132_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 82;

pub(super) const V130_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.40";

pub(super) const V130_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 81;

pub(super) const V129_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.39";

pub(super) const V129_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 80;

pub(super) const V128_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.38";

pub(super) const V128_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 79;

pub(super) const V125_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.37";

pub(super) const V125_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 78;

pub(super) const V124_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.36";

pub(super) const V124_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 77;

pub(super) const V123_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.35";

pub(super) const V123_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 76;

pub(super) const V122_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.34";

pub(super) const V122_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 75;

pub(super) const V121_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.33";

pub(super) const V121_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 74;

pub(super) const V120_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.32";

pub(super) const V120_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 73;

pub(super) const V119_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.31";

pub(super) const V119_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 72;

pub(super) const V118_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.30";

pub(super) const V118_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 71;

pub(super) const V117_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.29";

pub(super) const V117_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 70;

pub(super) const V116_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.28";

pub(super) const V116_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 69;

pub(super) const V115_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.26";

pub(super) const V115_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 67;

pub(super) const V114_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.25";

pub(super) const V114_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 66;

pub(super) const V112_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.24";

pub(super) const V112_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 65;

pub(super) const V111_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.23";

pub(super) const V111_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 64;

pub(super) const V110_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.22";

pub(super) const V110_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 63;

pub(super) const V108_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.21";

pub(super) const V108_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 62;

pub(super) const V107_MIGRATION_SOURCE_DATA_CONTRACT_VERSION: &str = "v1.20";

pub(super) const V107_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION: i64 = 61;

pub(super) const V043_CLASSIFIER_VERSION: &str = "activity-v1";

pub(super) const V116_CLASSIFIER_VERSION: &str = "activity-v2";

pub(super) const V142_CLASSIFIER_VERSION: &str = "activity-v3";

/// Main shipped Pending/Fast/Fast lifetime as 117/118/119 while this branch
/// already used those numbers. Only the exact shipped main schemas may remap.
pub(super) fn main_camp_migration_collision(
    connection: &Connection,
) -> rusqlite::Result<Option<MainThreadMigrationSource>> {
    let marker = connection
        .query_row(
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
        )
        .optional()?;
    let Some((contract, schema, classifier)) = marker else {
        return Ok(None);
    };
    let source = match (contract.as_str(), schema, classifier.as_str()) {
        ("v1.33", 71, V116_CLASSIFIER_VERSION) => MainThreadMigrationSource::Pending,
        ("v1.34", 72, V116_CLASSIFIER_VERSION) => MainThreadMigrationSource::Fast,
        ("v1.34", 73, V116_CLASSIFIER_VERSION) => MainThreadMigrationSource::FastLifetime,
        _ => return Ok(None),
    };
    let mut state = load_receipts(connection)?;
    if !state.applied[117]
        || state.applied[118] != source.has_fast()
        || state.applied[119] != (source == MainThreadMigrationSource::FastLifetime)
    {
        return Ok(None);
    }
    let max_version: i64 =
        connection.query_row("SELECT MAX(version) FROM schema_migration", [], |row| {
            row.get(0)
        })?;
    if max_version != source.last_migration() {
        return Ok(None);
    }
    state.applied[117] = false;
    state.applied[118] = false;
    state.applied[119] = false;
    if !state.admits(
        V117_MIGRATION_SOURCE_DATA_CONTRACT_VERSION,
        V117_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION,
        &classifier,
    ) {
        return Ok(None);
    }
    let channel_objects: i64 = connection.query_row(
        "SELECT COUNT(*) FROM sqlite_master WHERE name IN
         ('external_principal', 'feishu_account', 'project_binding', 'project_catalog_item',
          'channel_conversation', 'channel_delivery', 'dingtalk_account')",
        [],
        |row| row.get(0),
    )?;
    if channel_objects != 0 {
        return Ok(None);
    }
    Ok(pending_fast_schema_matches(connection, source)?.then_some(source))
}

pub(super) fn pending_fast_schema_matches(
    connection: &Connection,
    source: MainThreadMigrationSource,
) -> rusqlite::Result<bool> {
    let has_fast = source.has_fast();
    let has_lifetime = source == MainThreadMigrationSource::FastLifetime;
    let state = load_receipts(connection)?;
    let has_source_attachments = state.applied[137];
    let normalized = |sql: &str| {
        sql.split_whitespace()
            .collect::<String>()
            .trim_end_matches(';')
            .to_string()
    };
    for (name, expected) in PENDING_CAMP_SCHEMA_OBJECTS
        .iter()
        .chain(
            CAMP_FAST_SCHEMA_OBJECTS
                .iter()
                .filter(|(name, _)| !has_lifetime || *name != "agent_profile_fast_revision_update"),
        )
        .chain(
            CAMP_FAST_LIFETIME_SCHEMA_OBJECTS
                .iter()
                .filter(|(name, _)| has_lifetime || *name != "agent_profile_fast_revision_update"),
        )
    {
        let actual = connection
            .query_row(
                "SELECT sql FROM sqlite_master WHERE name = ?1",
                [name],
                |row| row.get::<_, String>(0),
            )
            .optional()?;
        let required = (has_fast
            && CAMP_FAST_SCHEMA_OBJECTS
                .iter()
                .any(|(fast, _)| fast == name))
            || has_lifetime
            || PENDING_CAMP_SCHEMA_OBJECTS
                .iter()
                .any(|(pending, _)| pending == name);
        if required {
            let expected = if has_source_attachments && *name == "pending_camp_input" {
                expected.replacen(
                    "                UNIQUE(camp_id, enqueue_sequence)",
                    "                source_attachments_json TEXT NOT NULL DEFAULT '[]'\n\
                        CHECK(json_valid(source_attachments_json)\n\
                            AND json_type(source_attachments_json) = 'array'),\n\
                    UNIQUE(camp_id, enqueue_sequence)",
                    1,
                )
            } else if has_source_attachments && *name == "pending_input_edit_session" {
                expected.replacen(
                    "                FOREIGN KEY(camp_id, pending_input_id)",
                    "                working_source_attachments_json TEXT NOT NULL DEFAULT '[]'\n\
                        CHECK(json_valid(working_source_attachments_json)\n\
                            AND json_type(working_source_attachments_json) = 'array'),\n\
                    FOREIGN KEY(camp_id, pending_input_id)",
                    1,
                )
            } else {
                (*expected).to_string()
            };
            let expected = if state.applied[148]
                && matches!(*name, "pending_camp_input" | "pending_input_edit_session")
            {
                let mut suffix = "quotes_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(quotes_json) AND json_type(quotes_json)='array'),".to_string();
                if *name == "pending_input_edit_session" {
                    suffix.push_str("quote_trash_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(quote_trash_json) AND json_type(quote_trash_json)='array'),");
                }
                let before = if *name == "pending_camp_input" {
                    "UNIQUE(camp_id, enqueue_sequence)"
                } else {
                    "FOREIGN KEY(camp_id, pending_input_id)"
                };
                expected.replacen(before, &format!("{suffix}{before}"), 1)
            } else {
                expected
            };
            let expected = if state.applied[153]
                && matches!(*name, "pending_camp_input" | "pending_input_edit_session")
            {
                let before = if *name == "pending_camp_input" {
                    "UNIQUE(camp_id, enqueue_sequence)"
                } else {
                    "FOREIGN KEY(camp_id, pending_input_id)"
                };
                expected.replacen(
                    before,
                    &format!("client_id TEXT NOT NULL DEFAULT 'desktop',{before}"),
                    1,
                )
            } else {
                expected
            };
            if actual.as_deref().map(&normalized) != Some(normalized(&expected)) {
                return Ok(false);
            }
        } else if actual.is_some() {
            return Ok(false);
        }
    }
    let binding_columns: i64 = connection.query_row(
        "SELECT COUNT(*) FROM pragma_table_info('agent_profile')
         WHERE name = 'runtime_binding_revision' AND type = 'TEXT' AND \"notnull\" = 1 AND dflt_value = ?1",
        ["''"], |row| row.get(0),
    )?;
    let tier_columns: i64 = connection.query_row(
        "SELECT COUNT(*) FROM pragma_table_info('runtime_usage_run_summary')
         WHERE name = 'observed_service_tier' AND type = 'TEXT' AND \"notnull\" = 0",
        [],
        |row| row.get(0),
    )?;
    Ok(binding_columns == i64::from(has_fast) && tier_columns == i64::from(has_fast))
}

/// Metadata-only checks for the joined schema; never read historical business
/// rows or turn ordinary upgrades into whole-database integrity diagnostics.
pub(super) fn validate_joined_channel_schema(connection: &Connection) -> Result<()> {
    let source = if load_receipts(connection)?.applied[130] {
        MainThreadMigrationSource::FastLifetime
    } else {
        MainThreadMigrationSource::Fast
    };
    if !pending_fast_schema_matches(connection, source)? {
        anyhow::bail!("joined schema is missing the exact Pending/Fast objects or columns");
    }
    connection.prepare(
        "SELECT terminal_snapshot_json, latest_sequence FROM channel_execution_console LIMIT 0",
    )?;
    connection
        .prepare("SELECT provider, remote_app_id, payload_json FROM channel_credentials LIMIT 0")?;
    connection.prepare(
        "SELECT provider, account_id, session_json FROM channel_developer_sessions LIMIT 0",
    )?;
    let sealed_guard: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE type = 'trigger'
         AND name = 'channel_execution_console_snapshot_immutable')",
        [],
        |row| row.get(0),
    )?;
    if !sealed_guard {
        anyhow::bail!("joined schema is missing the sealed snapshot guard");
    }
    Ok(())
}

pub(super) fn connection_has_legacy_feishu_migration_collision(
    connection: &Connection,
) -> rusqlite::Result<bool> {
    let marker = connection
        .query_row(
            r#"
            SELECT contract_version, projection_schema_version, classifier_version
            FROM rovai_data_contract
            WHERE singleton = 1
            "#,
            [],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, i64>(1)?,
                    row.get::<_, String>(2)?,
                ))
            },
        )
        .optional()?;
    let Some((contract, schema, classifier)) = marker else {
        return Ok(false);
    };
    if contract != V118_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
        || schema != V118_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        || (classifier != V043_CLASSIFIER_VERSION && classifier != V116_CLASSIFIER_VERSION)
    {
        return Ok(false);
    }
    let migrations = load_receipts(connection)?;
    if !migrations.admits(
        V117_MIGRATION_SOURCE_DATA_CONTRACT_VERSION,
        V117_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION,
        &classifier,
    ) {
        return Ok(false);
    }

    let required_table_count: i64 = connection.query_row(
        r#"
        SELECT COUNT(*)
        FROM sqlite_master
        WHERE type = 'table'
          AND name IN (
              'canonical_runtime_activity',
              'project_binding',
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
              'channel_delivery',
              'feishu_member_bot_publication_intent'
          )
        "#,
        [],
        |row| row.get(0),
    )?;
    if required_table_count != 15 {
        return Ok(false);
    }
    let developer_account_column_count: i64 = connection.query_row(
        r#"
        SELECT COUNT(*)
        FROM pragma_table_info('feishu_account')
        WHERE name IN (
            'user_id_digest', 'tenant_id', 'user_name', 'email', 'brand',
            'connected_at', 'last_verified_at'
        )
        "#,
        [],
        |row| row.get(0),
    )?;
    if developer_account_column_count != 7 {
        return Ok(false);
    }

    let schema_sql = |table: &str| -> rusqlite::Result<Option<String>> {
        connection
            .query_row(
                "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?1",
                [table],
                |row| row.get(0),
            )
            .optional()
    };
    let planned_shutdown_schema = schema_sql("planned_shutdown_cycle")?;
    let camp_message_schema = schema_sql("camp_message")?;
    let context_manifest_schema = schema_sql("context_manifest")?;
    Ok(matches!(
        (
            planned_shutdown_schema,
            camp_message_schema,
            context_manifest_schema
        ),
        (Some(planned), Some(message), Some(manifest))
            if planned.contains("CHECK(protocol_version = 2)")
                && !planned.contains("protocol_version IN (2, 3)")
                && message.contains("'external_principal'")
                && manifest.contains("context_manifest_version = 22")
                && manifest.contains("formatter_version = 22")
    ))
}

pub(super) fn execution_lifecycle_v168_schema_matches(
    connection: &Connection,
) -> rusqlite::Result<bool> {
    let required_columns: i64 = connection.query_row(
        r#"
        SELECT
            EXISTS(SELECT 1 FROM pragma_table_info('agent_run')
                   WHERE name = 'execution_evidence_change_sequence' AND type = 'INTEGER')
          + EXISTS(SELECT 1 FROM pragma_table_info('agent_run_execution_evidence')
                   WHERE name = 'operation_id' AND type = 'TEXT')
          + EXISTS(SELECT 1 FROM pragma_table_info('agent_run_execution_evidence')
                   WHERE name = 'revision' AND type = 'INTEGER')
          + EXISTS(SELECT 1 FROM pragma_table_info('agent_run_execution_evidence')
                   WHERE name = 'change_sequence' AND type = 'INTEGER')
          + EXISTS(SELECT 1 FROM pragma_table_info('agent_run_execution_evidence')
                   WHERE name = 'input_blob_id' AND type = 'TEXT')
          + EXISTS(SELECT 1 FROM pragma_table_info('agent_run_execution_evidence')
                   WHERE name = 'input_preview_json' AND type = 'TEXT')
          + EXISTS(SELECT 1 FROM pragma_table_info('agent_run_execution_evidence')
                   WHERE name = 'input_byte_count' AND type = 'INTEGER')
          + EXISTS(SELECT 1 FROM pragma_table_info('agent_run_execution_evidence')
                   WHERE name = 'input_content_state' AND type = 'TEXT')
          + EXISTS(SELECT 1 FROM pragma_table_info('agent_run_execution_evidence')
                   WHERE name = 'result_blob_id' AND type = 'TEXT')
          + EXISTS(SELECT 1 FROM pragma_table_info('agent_run_execution_evidence')
                   WHERE name = 'result_preview_json' AND type = 'TEXT')
          + EXISTS(SELECT 1 FROM pragma_table_info('agent_run_execution_evidence')
                   WHERE name = 'result_byte_count' AND type = 'INTEGER')
          + EXISTS(SELECT 1 FROM pragma_table_info('agent_run_execution_evidence')
                   WHERE name = 'result_content_state' AND type = 'TEXT')
          + EXISTS(SELECT 1 FROM pragma_table_info('agent_run_execution_evidence')
                   WHERE name = 'updated_at' AND type = 'TEXT')
          + EXISTS(SELECT 1 FROM pragma_table_info('agent_run_file_change_projection')
                   WHERE name = 'source_change_sequence' AND type = 'INTEGER')
          + EXISTS(SELECT 1 FROM pragma_table_info('agent_run_file_change_projection')
                   WHERE name = 'revision' AND type = 'INTEGER')
          + EXISTS(SELECT 1 FROM pragma_table_info('agent_run_file_change_projection')
                   WHERE name = 'updated_at' AND type = 'TEXT')
          + EXISTS(SELECT 1 FROM pragma_table_info('agent_run_file_change_projection')
                   WHERE name = 'last_attempted_source_change_sequence' AND type = 'INTEGER')
          + EXISTS(SELECT 1 FROM pragma_table_info('agent_run_file_change_projection')
                   WHERE name = 'last_error_code' AND type = 'TEXT')
          + EXISTS(SELECT 1 FROM pragma_table_info('agent_run_execution_epoch_state')
                   WHERE name = 'agent_run_id' AND type = 'TEXT')
          + EXISTS(SELECT 1 FROM pragma_table_info('agent_run_execution_epoch_state')
                   WHERE name = 'execution_epoch' AND type = 'INTEGER')
          + EXISTS(SELECT 1 FROM pragma_table_info('agent_run_execution_epoch_state')
                   WHERE name = 'file_facts_change_sequence' AND type = 'INTEGER')
          + EXISTS(SELECT 1 FROM pragma_table_info('agent_run_execution_epoch_state')
                   WHERE name = 'updated_at' AND type = 'TEXT')
          + EXISTS(SELECT 1 FROM pragma_table_info('managed_blob')
                   WHERE name = 'gc_candidate_at' AND type = 'TEXT')
          + EXISTS(SELECT 1 FROM pragma_table_info('managed_blob')
                   WHERE name = 'gc_candidate_owner' AND type = 'TEXT')
        "#,
        [],
        |row| row.get(0),
    )?;
    let required_objects: i64 = connection.query_row(
        r#"
        SELECT COUNT(*) FROM sqlite_master
        WHERE (type = 'table' AND name = 'agent_run_execution_epoch_state')
           OR (type = 'index' AND name IN (
               'agent_run_execution_evidence_operation_unique',
               'agent_run_execution_evidence_change_unique',
               'agent_run_execution_evidence_change_idx',
               'agent_run_execution_evidence_input_blob_idx',
               'agent_run_execution_evidence_result_blob_idx',
               'managed_blob_gc_candidate_idx'
           ))
        "#,
        [],
        |row| row.get(0),
    )?;
    Ok(required_columns == 24 && required_objects == 7)
}

pub(super) fn legacy_delivery_first_v162_source(
    marker: &DatabaseContractMarker,
    mut migrations: LegacyReceipts,
    camp_message_agent_run_schema_matches: bool,
) -> bool {
    if marker.contract_version != "v1.60"
        || marker.projection_schema_version != 112
        || !migrations.applied[162]
        || migrations.applied[163]
        || !camp_message_agent_run_schema_matches
    {
        return false;
    }
    migrations.applied[162] = false;
    migrations.admits("v1.59", 111, &marker.classifier_version)
}

// The pushed Host preview used receipt 150 before main allocated that number.
// Admit only its exact marker, prior chain and editor schema; never infer from a table name alone.
pub(super) fn legacy_web_client_source(
    connection: &Connection,
    marker: &DatabaseContractMarker,
    mut state: LegacyReceipts,
) -> rusqlite::Result<bool> {
    if marker.contract_version != "v1.59"
        || marker.projection_schema_version != 100
        || marker.classifier_version != PRE_SUBAGENT_CLASSIFIER_VERSION
        || !state.applied[150]
        || state.applied[151]
        || state.applied[152]
        || state.applied[153]
        || state.applied[154]
    {
        return Ok(false);
    }
    state.applied[150] = false;
    if !state.admits("v1.57", 99, PRE_SUBAGENT_CLASSIFIER_VERSION)
        || !client_draft_v153_schema_matches(connection)?
    {
        return Ok(false);
    }
    let old_names: i64 = connection.query_row("SELECT count(*) FROM pragma_table_info('dingtalk_account') WHERE name IN ('user_name','corp_name') AND type='TEXT' AND \"notnull\"=1", [], |r| r.get(0))?;
    let startup: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE name='runtime_startup_setting')",
        [],
        |r| r.get(0),
    )?;
    Ok(old_names == 2 && !startup)
}

pub(super) fn mission_v156_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    for (table, column) in [
        ("mission", "camp_id"),
        ("mission_activity", "changes_json"),
        ("mission_start", "command_id"),
        ("mission_pr", "url"),
        ("mission_workspace", "preparation_token"),
        ("mission_execution_host", "id"),
        ("conversation", "native_workspace_fact_digest"),
        ("agent_run", "workspace_preparing_at"),
        ("context_manifest", "workspace_fact_included"),
    ] {
        let exists: bool = connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM pragma_table_info(?1) WHERE name=?2)",
            params![table, column],
            |r| r.get(0),
        )?;
        if !exists {
            return Ok(false);
        }
    }
    let guards:i64 = connection.query_row("SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('context_manifest_v24_only_insert','mission_workspace_binding_reset','mission_camp_delete_cleanup')",[],|r|r.get(0))?;
    Ok(guards == 3 && mission_context::legacy_preview_context_matches(connection)?)
}

pub(super) fn apply_automation_time_limit_schema_v155(tx: &Transaction<'_>) -> Result<()> {
    tx.execute_batch("ALTER TABLE automation ADD COLUMN runtime_timeout_seconds INTEGER DEFAULT 3600 CHECK(runtime_timeout_seconds IS NULL OR runtime_timeout_seconds BETWEEN 60 AND 86400);")?;
    Ok(())
}

pub(super) fn automation_time_limit_v155_schema_matches(
    connection: &Connection,
) -> rusqlite::Result<bool> {
    connection.query_row("SELECT EXISTS(SELECT 1 FROM pragma_table_info('automation') WHERE name='runtime_timeout_seconds' AND type='INTEGER' AND dflt_value='3600' AND [notnull]=0)", [], |row| row.get(0))
}

pub(super) fn camp_message_agent_run_v163_schema_matches(
    connection: &Connection,
) -> rusqlite::Result<bool> {
    let required_columns = [
        ("agent_run", "camp_id"),
        ("agent_run", "anchor_message_id"),
        ("agent_run", "current_public_tail_sequence"),
        ("camp_message", "origin_kind"),
        ("camp_message", "recall_state"),
        ("camp_message", "withdrawn_by_id"),
        ("camp_message", "withdrawn_at"),
        ("camp_message_delivery", "queue_sequence"),
        ("camp_message_delivery", "claimed_agent_run_id"),
        ("agent_run_input", "ordinal"),
        ("agent_run_input", "delivery_id"),
        ("channel_delivery", "channel_binding_id"),
        ("channel_turn_request", "delivery_ids_json"),
        ("automation_run", "trigger_message_id"),
        ("automation_run", "trigger_delivery_id"),
        ("mission_start", "delivery_id"),
    ];
    for (table, column) in required_columns {
        let present: bool = connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM pragma_table_info(?1) WHERE name = ?2)",
            params![table, column],
            |row| row.get(0),
        )?;
        if !present {
            return Ok(false);
        }
    }
    let camp_turn_nullable: bool = connection.query_row(
        "SELECT COALESCE((SELECT [notnull] = 0 FROM pragma_table_info('agent_run') WHERE name = 'camp_turn_id'), 0)",
        [],
        |row| row.get(0),
    )?;
    let console_camp_turn_nullable: bool = connection.query_row(
        "SELECT COALESCE((SELECT [notnull] = 0 FROM pragma_table_info('channel_execution_console') WHERE name = 'camp_turn_id'), 0)",
        [],
        |row| row.get(0),
    )?;
    let agent_run_schema: String = connection.query_row(
        "SELECT COALESCE(sql, '') FROM sqlite_master WHERE type = 'table' AND name = 'agent_run'",
        [],
        |row| row.get(0),
    )?;
    let context_manifest_schema: String = connection.query_row(
        "SELECT COALESCE(sql, '') FROM sqlite_master WHERE type = 'table' AND name = 'context_manifest'",
        [],
        |row| row.get(0),
    )?;
    let automation_run_schema: String = connection.query_row(
        "SELECT COALESCE(sql, '') FROM sqlite_master WHERE type = 'table' AND name = 'automation_run'",
        [],
        |row| row.get(0),
    )?;
    let mission_start_schema: String = connection.query_row(
        "SELECT COALESCE(sql, '') FROM sqlite_master WHERE type = 'table' AND name = 'mission_start'",
        [],
        |row| row.get(0),
    )?;
    let indexes: i64 = connection.query_row(
        r#"
        SELECT COUNT(*) FROM sqlite_master
        WHERE type = 'index' AND name IN (
            'camp_message_delivery_waiting_idx',
            'camp_message_delivery_run_idx',
            'agent_run_input_message_idx',
            'agent_run_active_batch_lane_idx'
        )
        "#,
        [],
        |row| row.get(0),
    )?;
    let context_guards: i64 = connection.query_row(
        r#"
        SELECT COUNT(*) FROM sqlite_master
        WHERE type = 'trigger' AND name IN (
            'context_manifest_v26_only_insert',
            'context_manifest_v27_only_insert',
            'context_manifest_v28_only_insert',
            'context_manifest_v29_only_insert',
            'context_manifest_v30_only_insert',
            'context_manifest_v31_only_insert','context_manifest_v32_only_insert','context_manifest_v33_only_insert',
            'context_manifest_quote_profile_insert',
            'runtime_input_delivery_attachment_auth_insert'
        )
        "#,
        [],
        |row| row.get(0),
    )?;
    Ok(camp_turn_nullable
        && console_camp_turn_nullable
        && agent_run_schema.contains("'batch'")
        && agent_run_schema.contains("invocation_kind = 'batch'")
        && (context_manifest_schema
            .contains("formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30)")
            || context_manifest_schema
                .contains("formatter_version IN (20, 21, 22, 23, 24, 25, 26)")
            || context_manifest_schema
                .contains("formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27)")
            || context_manifest_schema
                .contains("formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28)")
            || context_manifest_schema
                .contains("formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28, 29)")
            || context_manifest_schema
                .contains("formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30)")
            || (context_manifest_schema
                .contains("formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31)") || (context_manifest_schema.contains("formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32)") || context_manifest_schema.contains("formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33)"))))
        && (context_manifest_schema
            .contains("context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26)")
            || context_manifest_schema
                .contains("context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27)")
            || context_manifest_schema
                .contains("context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28)")
            || context_manifest_schema.contains(
                "context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29)",
            )
            || context_manifest_schema.contains(
                "context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30)",
            )
            || (context_manifest_schema.contains(
                "context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31)",
            ) || (context_manifest_schema.contains("context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32)") || context_manifest_schema.contains("context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33)"))))
        && (context_manifest_schema.contains("run_facts_schema_version IN (1, 2, 3, 4, 5)")
            || context_manifest_schema.contains("run_facts_schema_version IN (1, 2, 3, 4, 5, 6)")
            || context_manifest_schema
                .contains("run_facts_schema_version IN (1, 2, 3, 4, 5, 6, 7)")
            || (context_manifest_schema
                .contains("run_facts_schema_version IN (1, 2, 3, 4, 5, 6, 7, 8)") || context_manifest_schema.contains("run_facts_schema_version IN (1, 2, 3, 4, 5, 6, 7, 8, 9)")))
        && automation_run_schema.contains("trigger_message_id TEXT UNIQUE")
        && automation_run_schema.contains("trigger_delivery_id TEXT UNIQUE")
        && mission_start_schema
            .contains("CHECK((camp_turn_id IS NOT NULL) <> (delivery_id IS NOT NULL))")
        && context_guards == 3
        && indexes == 4)
}

pub(super) fn default_recipient_mention_v166_schema_matches(
    connection: &Connection,
) -> rusqlite::Result<bool> {
    let input_columns: i64 = connection.query_row(
        r#"
        SELECT
            EXISTS(SELECT 1 FROM pragma_table_info('agent_run_input')
                   WHERE name = 'context_manifest_version' AND type = 'INTEGER' AND [notnull] = 0)
          + EXISTS(SELECT 1 FROM pragma_table_info('agent_run_input')
                   WHERE name = 'default_recipient_display_name' AND type = 'TEXT' AND [notnull] = 0)
        "#,
        [],
        |row| row.get(0),
    )?;
    let input_guards: i64 = connection.query_row(
        r#"
        SELECT COUNT(*) FROM sqlite_master
        WHERE type = 'trigger' AND name IN (
            'agent_run_input_v27_only_insert',
            'agent_run_input_v28_only_insert',
            'agent_run_input_v29_only_insert',
            'agent_run_input_v30_only_insert',
            'agent_run_input_v31_only_insert','agent_run_input_v32_only_insert','agent_run_input_v33_only_insert',
            'agent_run_input_context_projection_immutable'
        )
        "#,
        [],
        |row| row.get(0),
    )?;
    let manifest_schema: String = connection.query_row(
        "SELECT COALESCE(sql, '') FROM sqlite_master WHERE type = 'table' AND name = 'context_manifest'",
        [],
        |row| row.get(0),
    )?;
    let triggers: i64 = connection.query_row(
        r#"
        SELECT COUNT(*) FROM sqlite_master
        WHERE type = 'trigger' AND name IN (
            'context_manifest_v27_only_insert',
            'context_manifest_v28_only_insert',
            'context_manifest_v29_only_insert',
            'context_manifest_v30_only_insert',
            'context_manifest_v31_only_insert','context_manifest_v32_only_insert','context_manifest_v33_only_insert',
            'context_manifest_quote_profile_insert',
            'runtime_input_delivery_attachment_auth_insert'
        )
        "#,
        [],
        |row| row.get(0),
    )?;
    let new_write_trigger: String = connection
        .query_row(
            "SELECT COALESCE(sql, '') FROM sqlite_master WHERE type = 'trigger' AND name IN ('context_manifest_v27_only_insert', 'context_manifest_v28_only_insert', 'context_manifest_v29_only_insert', 'context_manifest_v30_only_insert', 'context_manifest_v31_only_insert','context_manifest_v32_only_insert','context_manifest_v33_only_insert')",
            [],
            |row| row.get(0),
        )
        .optional()?
        .unwrap_or_default();
    let profile_trigger: String = connection.query_row(
        "SELECT COALESCE(sql, '') FROM sqlite_master WHERE type = 'trigger' AND name = 'context_manifest_quote_profile_insert'",
        [],
        |row| row.get(0),
    )?;
    let attachment_trigger: String = connection.query_row(
        "SELECT COALESCE(sql, '') FROM sqlite_master WHERE type = 'trigger' AND name = 'runtime_input_delivery_attachment_auth_insert'",
        [],
        |row| row.get(0),
    )?;
    if manifest_schema.contains(
        "context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33)",
    ) {
        return Ok(input_columns == 2
            && input_guards == 2
            && triggers == 3
            && manifest_schema.contains(
                "formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33)",
            )
            && manifest_schema
                .contains("context_delivery_profile_version IN (4, 5, 6, 7, 8, 9, 10)")
            && new_write_trigger.contains("NEW.context_manifest_version = 33")
            && new_write_trigger.contains("NEW.context_manifest_version = 28")
            && new_write_trigger.contains("NEW.context_manifest_version = 30")
            && new_write_trigger.contains("NEW.context_manifest_version = 27")
            && new_write_trigger.contains("invocation_kind = 'batch'")
            && profile_trigger.contains("NEW.context_manifest_version = 31")
            && profile_trigger.contains("NEW.context_delivery_profile_version = 10")
            && attachment_trigger
                .contains("context_manifest_version IN (26, 27, 28, 29, 30, 31, 32, 33)"));
    }
    if manifest_schema.contains(
        "context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32)",
    ) {
        return Ok(input_columns == 2
            && input_guards == 2
            && triggers == 3
            && manifest_schema.contains(
                "formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32)",
            )
            && manifest_schema
                .contains("context_delivery_profile_version IN (4, 5, 6, 7, 8, 9, 10)")
            && new_write_trigger.contains("NEW.context_manifest_version = 32")
            && new_write_trigger.contains("NEW.context_manifest_version = 28")
            && new_write_trigger.contains("NEW.context_manifest_version = 30")
            && new_write_trigger.contains("NEW.context_manifest_version = 27")
            && new_write_trigger.contains("invocation_kind = 'batch'")
            && profile_trigger.contains("NEW.context_manifest_version = 31")
            && profile_trigger.contains("NEW.context_delivery_profile_version = 10")
            && attachment_trigger
                .contains("context_manifest_version IN (26, 27, 28, 29, 30, 31, 32)"));
    }
    if manifest_schema.contains(
        "context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31)",
    ) {
        return Ok(input_columns == 2
            && input_guards == 2
            && triggers == 3
            && manifest_schema.contains(
                "formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31)",
            )
            && manifest_schema
                .contains("context_delivery_profile_version IN (4, 5, 6, 7, 8, 9, 10)")
            && new_write_trigger.contains("NEW.context_manifest_version = 31")
            && new_write_trigger.contains("NEW.context_manifest_version = 30")
            && new_write_trigger.contains("NEW.context_manifest_version = 27")
            && new_write_trigger.contains("invocation_kind = 'batch'")
            && profile_trigger.contains("NEW.context_manifest_version = 31")
            && profile_trigger.contains("NEW.context_delivery_profile_version = 10")
            && attachment_trigger.contains("context_manifest_version IN (26, 27, 29, 30, 31)"));
    }
    if manifest_schema
        .contains("context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30)")
    {
        return Ok(input_columns == 2
            && input_guards == 2
            && triggers == 3
            && manifest_schema
                .contains("formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30)")
            && manifest_schema
                .contains("context_delivery_profile_version IN (4, 5, 6, 7, 8, 9, 10)")
            && new_write_trigger.contains("NEW.context_manifest_version = 30")
            && new_write_trigger.contains("NEW.context_manifest_version = 27")
            && new_write_trigger.contains("invocation_kind = 'batch'")
            && profile_trigger.contains("NEW.context_manifest_version = 30")
            && profile_trigger.contains("NEW.context_delivery_profile_version = 10")
            && attachment_trigger.contains("context_manifest_version IN (26, 27, 29, 30)"));
    }
    Ok(input_columns == 2
        && input_guards == 2
        && (manifest_schema
            .contains("formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30)")
            || manifest_schema.contains("formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27)")
            || manifest_schema
                .contains("formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28)")
            || manifest_schema
                .contains("formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28, 29)")
            || manifest_schema
                .contains("formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30)"))
        && (manifest_schema
            .contains("context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27)")
            || manifest_schema
                .contains("context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28)")
            || manifest_schema.contains(
                "context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29)",
            )
            || manifest_schema.contains(
                "context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30)",
            ))
        && (manifest_schema.contains("context_delivery_profile_version IN (4, 5, 6, 7, 8)")
            || manifest_schema.contains("context_delivery_profile_version IN (4, 5, 6, 7, 8, 9)")
            || manifest_schema
                .contains("context_delivery_profile_version IN (4, 5, 6, 7, 8, 9, 10)"))
        && (new_write_trigger.contains("NEW.context_manifest_version IN (26, 27)")
            || new_write_trigger.contains("NEW.context_manifest_version = 28")
            || new_write_trigger.contains("NEW.context_manifest_version = 29")
            || new_write_trigger.contains("NEW.context_manifest_version = 30"))
        && new_write_trigger.contains("batch_input.context_manifest_version")
        && new_write_trigger.contains("invocation_kind = 'batch'")
        && (new_write_trigger.contains("NEW.context_manifest_version IN (22, 23, 24, 25, 26)")
            || new_write_trigger.contains("NEW.context_manifest_version = 26")
            || new_write_trigger.contains("NEW.context_manifest_version = 27"))
        && (profile_trigger.contains("NEW.context_manifest_version = 27")
            || profile_trigger.contains("NEW.context_manifest_version = 28")
            || profile_trigger.contains("NEW.context_manifest_version = 29")
            || profile_trigger.contains("NEW.context_manifest_version = 30"))
        && (profile_trigger.contains("NEW.context_delivery_profile_version <> 8")
            || profile_trigger.contains("NEW.context_delivery_profile_version = 8")
            || profile_trigger.contains("NEW.context_delivery_profile_version = 9")
            || profile_trigger.contains("NEW.context_delivery_profile_version = 10"))
        && (attachment_trigger.contains("context_manifest_version IN (24, 25, 26, 27)")
            || attachment_trigger.contains("context_manifest_version IN (26, 28)")
            || attachment_trigger.contains("context_manifest_version IN (26, 29)")
            || attachment_trigger.contains("context_manifest_version IN (26, 27, 29, 30)"))
        && triggers == 3)
}

pub(super) fn task_description_v167_schema_matches(
    connection: &Connection,
) -> rusqlite::Result<bool> {
    let task_schema: String = connection.query_row(
        "SELECT COALESCE(sql, '') FROM sqlite_master WHERE type = 'table' AND name = 'task'",
        [],
        |row| row.get(0),
    )?;
    let compact = task_schema.split_whitespace().collect::<String>();
    Ok(compact.contains("CHECK(length(description)<=16000)")
        && !compact.contains("CHECK(length(description)<=8000)"))
}

pub(super) fn camp_deletion_v169_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    let camp_columns: i64 = connection.query_row(
        r#"
        SELECT
            EXISTS(SELECT 1 FROM pragma_table_info('camp') WHERE name = 'deletion_operation_id')
          + EXISTS(SELECT 1 FROM pragma_table_info('camp') WHERE name = 'deletion_requested_at')
          + EXISTS(SELECT 1 FROM pragma_table_info('camp') WHERE name = 'deletion_attempt_count')
          + EXISTS(SELECT 1 FROM pragma_table_info('camp') WHERE name = 'deletion_next_attempt_at')
          + EXISTS(SELECT 1 FROM pragma_table_info('camp') WHERE name = 'deletion_last_error_code')
          + EXISTS(SELECT 1 FROM pragma_table_info('camp') WHERE name = 'deletion_attention_required')
          + EXISTS(SELECT 1 FROM pragma_table_info('camp') WHERE name = 'deletion_attention_revision')
        "#,
        [],
        |row| row.get(0),
    )?;
    let journal_columns: i64 = connection.query_row(
        r#"
        SELECT
            EXISTS(SELECT 1 FROM pragma_table_info('camp_attachment_view_operation') WHERE name = 'deletion_attempt_count')
          + EXISTS(SELECT 1 FROM pragma_table_info('camp_attachment_view_operation') WHERE name = 'deletion_next_attempt_at')
          + EXISTS(SELECT 1 FROM pragma_table_info('camp_attachment_view_operation') WHERE name = 'deletion_attention_required')
          + EXISTS(SELECT 1 FROM pragma_table_info('camp_attachment_view_operation') WHERE name = 'deletion_attention_revision')
        "#,
        [],
        |row| row.get(0),
    )?;
    let indexes: i64 = connection.query_row(
        r#"
        SELECT COUNT(*) FROM sqlite_master
        WHERE type = 'index' AND name IN (
            'camp_deletion_operation_unique',
            'camp_deletion_due_idx',
            'camp_attachment_cleanup_due_idx',
            'agent_run_camp_delete_idx'
        )
        "#,
        [],
        |row| row.get(0),
    )?;
    Ok(camp_columns == 7 && journal_columns == 4 && indexes == 4)
}

pub(super) fn lark_channel_v176_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    connection.query_row(r#"
        SELECT
            (SELECT count(*) FROM sqlite_schema WHERE type='table' AND name IN (
                'lark_account', 'lark_owner_identity', 'lark_owner_app_identity',
                'lark_member_bot', 'lark_member_bot_publication_intent')) = 5
            AND EXISTS(SELECT 1 FROM pragma_table_info('lark_account')
                WHERE name='brand' AND type='TEXT' AND "notnull"=1)
            AND (SELECT count(*) FROM sqlite_schema WHERE type='table' AND name IN (
                'channel_credentials', 'channel_developer_sessions', 'automation_notification_delivery')
                AND instr(sql, "'lark'") > 0) = 3
            AND (SELECT count(*) FROM sqlite_schema WHERE type='view' AND name IN (
                'channel_member_bot_directory', 'channel_owner_app_identity_directory')
                AND instr(sql, "'lark'") > 0) = 2
    "#, [], |row| row.get(0))
}

pub(super) fn tool_output_v170_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    connection.query_row(
        r#"
        SELECT EXISTS(
            SELECT 1 FROM pragma_table_info('agent_run_execution_evidence')
            WHERE name = 'output_truncated' AND type = 'INTEGER'
        )
        "#,
        [],
        |row| row.get(0),
    )
}

pub(super) fn task_versionless_v171_schema_matches(
    connection: &Connection,
) -> rusqlite::Result<bool> {
    let removed_columns: i64 = connection.query_row(
        r#"
        SELECT EXISTS(SELECT 1 FROM pragma_table_info('task') WHERE name = 'version')
             + EXISTS(SELECT 1 FROM pragma_table_info('agent_run') WHERE name = 'task_version_at_admission')
             + EXISTS(SELECT 1 FROM pragma_table_info('message_delivery') WHERE name = 'task_version_at_admission')
        "#,
        [],
        |row| row.get(0),
    )?;
    let manifest_schema: String = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='context_manifest'",
        [],
        |row| row.get(0),
    )?;
    let input_schema: String = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='agent_run_input'",
        [],
        |row| row.get(0),
    )?;
    let delivery_schema: String = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='message_delivery'",
        [],
        |row| row.get(0),
    )?;
    let bootstrap_schema: String = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='native_session_bootstrap_evidence'",
        [],
        |row| row.get(0),
    )?;
    let guards: i64 = connection.query_row(
        "SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN (
            'context_manifest_v28_only_insert', 'agent_run_input_v28_only_insert',
            'context_manifest_quote_profile_insert', 'runtime_input_delivery_attachment_auth_insert'
        )",
        [],
        |row| row.get(0),
    )?;
    Ok(removed_columns == 0
        && !delivery_schema.contains("task_version_at_admission")
        && bootstrap_schema.contains("'native_session_bootstrap_v4'")
        && bootstrap_schema.contains("bootstrap_formatter_version IN (3, 4)")
        && manifest_schema.contains("formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28)")
        && manifest_schema.contains("run_facts_schema_version IN (1, 2, 3, 4, 5, 6)")
        && input_schema.contains("context_manifest_version IN (26, 27, 28)")
        && guards == 4)
}

pub(super) fn public_context_v172_schema_matches(
    connection: &Connection,
) -> rusqlite::Result<bool> {
    let manifest_schema: String = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='context_manifest'",
        [],
        |row| row.get(0),
    )?;
    let input_schema: String = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='agent_run_input'",
        [],
        |row| row.get(0),
    )?;
    let guard: String = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='context_manifest_v29_only_insert'",
        [],
        |row| row.get(0),
    )?;
    let input_guard: String = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='agent_run_input_v29_only_insert'",
        [],
        |row| row.get(0),
    )?;
    let profile_guard: String = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='context_manifest_quote_profile_insert'",
        [],
        |row| row.get(0),
    )?;
    let attachment_guard: String = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='runtime_input_delivery_attachment_auth_insert'",
        [],
        |row| row.get(0),
    )?;
    Ok(manifest_schema.contains("formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28, 29)")
        && manifest_schema.contains("context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29)")
        && manifest_schema.contains("run_facts_schema_version IN (1, 2, 3, 4, 5, 6, 7)")
        && manifest_schema.contains("context_delivery_profile_version IN (4, 5, 6, 7, 8, 9)")
        && manifest_schema.contains("context_manifest_version = 29 AND formatter_version = 29 AND run_facts_schema_version = 7")
        && input_schema.contains("context_manifest_version IN (26, 27, 28, 29)")
        && guard.contains("NEW.context_manifest_version = 29")
        && guard.contains("NEW.context_delivery_profile_version = 9")
        && input_guard.contains("NEW.context_manifest_version IS NOT 29")
        && profile_guard.contains("NEW.context_manifest_version = 29")
        && attachment_guard.contains("context_manifest_version IN (26, 29)"))
}

pub(super) fn navigation_summary_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    connection.query_row(
        "SELECT
          (SELECT COUNT(*) FROM pragma_table_info('camp') WHERE
              (name IN ('navigation_activity_sequence', 'navigation_completion_sequence') AND type='INTEGER' AND [notnull]=1 AND dflt_value='0')
              OR (name='navigation_activity_at' AND type='TEXT' AND [notnull]=0)) = 3
          AND (SELECT COUNT(*) FROM sqlite_master WHERE
              (type='index' AND name IN ('camp_navigation_window_idx', 'agent_run_navigation_active_idx', 'agent_run_navigation_legacy_active_idx'))
              OR (type='trigger' AND name IN ('camp_navigation_event_insert', 'camp_navigation_event_sequence', 'camp_navigation_reply_tombstone'))) = 6",
        [], |row| row.get(0))
}

// Main and the installed metrics preview used overlapping receipts 178..180.
// Recognize main only by its complete shape, receipts and exact source marker.
pub(super) fn legacy_main_context_source(
    connection: &Connection,
    marker: &DatabaseContractMarker,
    migrations: LegacyReceipts,
) -> rusqlite::Result<bool> {
    if marker.contract_version != "v1.72"
        || !(128..=130).contains(&marker.projection_schema_version)
        || migrations.applied[181]
        || migrations.applied[182]
        || migrations.applied[183]
        || migrations.applied[184]
        || migrations.applied[185]
        || migrations.applied[186]
        || !migrations.admits(
            "v1.72",
            marker.projection_schema_version,
            &marker.classifier_version,
        )
    {
        return Ok(false);
    }
    let main_layout: bool = connection.query_row(
        "SELECT NOT EXISTS(SELECT 1 FROM sqlite_master WHERE name='runtime_session_context_latest')
          AND EXISTS(SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='context_manifest_v32_only_insert')
          AND EXISTS(SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='agent_run_input_v32_only_insert')",
        [], |row| row.get(0))?;
    if !main_layout
        || user_projection::schema_matches(connection)? != (marker.projection_schema_version >= 129)
    {
        return Ok(false);
    }
    if marker.projection_schema_version == 130 {
        return member_creation::schema_matches(connection);
    }
    connection.query_row(
        "SELECT NOT EXISTS(SELECT 1 FROM sqlite_master WHERE name IN ('member_creation', 'member_creation_camp_idx', 'member_creation_preference'))",
        [], |row| row.get(0))
}

pub(super) fn create_runtime_session_context_table(
    connection: &Connection,
) -> rusqlite::Result<()> {
    connection.execute_batch(r#"
            CREATE TABLE runtime_session_context_latest (
                conversation_id TEXT NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
                native_binding_id TEXT NOT NULL,
                native_binding_generation INTEGER NOT NULL CHECK(native_binding_generation >= 1),
                native_session_id TEXT NOT NULL,
                runtime_kind TEXT NOT NULL,
                runtime_version TEXT,
                model_key TEXT,
                effective_config_digest TEXT,
                context_used_tokens INTEGER CHECK(context_used_tokens IS NULL OR context_used_tokens >= 0),
                context_window_tokens INTEGER CHECK(context_window_tokens IS NULL OR context_window_tokens > 0),
                source TEXT NOT NULL,
                dialect_id TEXT NOT NULL,
                observed_at TEXT NOT NULL,
                source_agent_run_id TEXT NOT NULL,
                source_execution_epoch INTEGER NOT NULL CHECK(source_execution_epoch >= 1),
                PRIMARY KEY(conversation_id),
                CHECK(context_used_tokens IS NULL OR context_window_tokens IS NULL
                    OR context_used_tokens <= context_window_tokens)
            );
    "#)
}

pub(super) fn runtime_session_context_ratio_schema_matches(
    connection: &Connection,
) -> rusqlite::Result<bool> {
    let column: bool = connection.query_row(
        "SELECT COUNT(*)=1 FROM pragma_table_info('runtime_session_context_latest') WHERE name='native_context_ratio' AND type='REAL' AND [notnull]=0 AND dflt_value IS NULL",
        [], |row| row.get(0))?;
    let schema: String = connection.query_row("SELECT sql FROM sqlite_master WHERE type='table' AND name='runtime_session_context_latest'", [], |row| row.get(0))?;
    Ok(column
        && schema.contains("native_context_ratio >= 0")
        && schema.contains("native_context_ratio <= 1"))
}

pub(super) fn runtime_session_context_schema_matches(
    connection: &Connection,
) -> rusqlite::Result<bool> {
    let schema: Option<String> = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='runtime_session_context_latest'",
        [],
        |row| row.get(0),
    ).optional()?;
    Ok(schema.is_some_and(|sql| {
        sql.contains("PRIMARY KEY(conversation_id)")
            && sql.contains("native_binding_generation INTEGER NOT NULL")
            && sql.contains("context_used_tokens INTEGER")
            && sql.contains("context_window_tokens INTEGER")
            && sql.contains("observed_at TEXT NOT NULL")
    }))
}

pub(super) fn public_history_claim_v174_schema_matches(
    connection: &Connection,
) -> rusqlite::Result<bool> {
    let columns: i64 = connection.query_row(
        r#"
        SELECT COUNT(*) FROM pragma_table_info('agent_run')
        WHERE (name = 'claim_previous_public_boundary_sequence'
               OR name = 'claim_has_additional_public_messages')
          AND type = 'INTEGER' AND [notnull] = 0 AND dflt_value IS NULL
        "#,
        [],
        |row| row.get(0),
    )?;
    let schema = |kind: &str, name: &str| -> rusqlite::Result<String> {
        Ok(connection
            .query_row(
                "SELECT sql FROM sqlite_master WHERE type=?1 AND name=?2",
                params![kind, name],
                |row| row.get(0),
            )
            .optional()?
            .unwrap_or_default())
    };
    let run = schema("table", "agent_run")?;
    let manifest = schema("table", "context_manifest")?;
    let input = schema("table", "agent_run_input")?;
    let thread_names: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM schema_migration WHERE version=180) OR EXISTS(SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='context_manifest_v32_only_insert')",
        [],
        |row| row.get(0),
    )?;
    let mentions = message_mentions::schema_matches(connection)?;
    let manifest_guard = schema(
        "trigger",
        if mentions {
            "context_manifest_v33_only_insert"
        } else if thread_names {
            "context_manifest_v32_only_insert"
        } else {
            "context_manifest_v31_only_insert"
        },
    )?;
    let input_guard = schema(
        "trigger",
        if mentions {
            "agent_run_input_v33_only_insert"
        } else if thread_names {
            "agent_run_input_v32_only_insert"
        } else {
            "agent_run_input_v31_only_insert"
        },
    )?;
    let profile_guard = schema("trigger", "context_manifest_quote_profile_insert")?;
    let attachment_guard = schema("trigger", "runtime_input_delivery_attachment_auth_insert")?;
    let skills_tables: i64 = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='member_toolbox_skill') + EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='native_skill_reference') + EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='native_session_platform_skills_evidence') + EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='context_additional_skills_evidence')",
        [],
        |row| row.get(0),
    )?;
    let bootstrap = schema("table", "native_session_bootstrap_evidence")?;
    let bootstrap_guard = schema(
        "trigger",
        "native_session_bootstrap_evidence_v5_only_insert",
    )?;
    Ok((!thread_names || (manifest_guard.contains("NEW.context_manifest_version = 32 AND NEW.formatter_version = 32")
        && manifest_guard.contains("NEW.context_manifest_version = 28 AND NEW.formatter_version = 28")
        && manifest_guard.contains("NEW.run_facts_schema_version = 9 AND NEW.context_delivery_profile_version = 10")
        && profile_guard.contains("NEW.context_manifest_version = 32 AND NEW.context_delivery_profile_version = 10")))
        && columns == 2
        && skills_tables == 4
        && bootstrap_guard.contains("bootstrap_formatter_version IS NOT 5")
        && bootstrap.contains("native_session_bootstrap_v5")
        && bootstrap.contains("bootstrap_formatter_version IN (3, 4, 5)")
        && run.contains(
            "claim_previous_public_boundary_sequence INTEGER CHECK(claim_previous_public_boundary_sequence >= 0)",
        )
        && run.contains(
            "claim_has_additional_public_messages INTEGER CHECK(claim_has_additional_public_messages IN (0, 1))",
        )
        && manifest.contains(if mentions { "formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33)" } else if thread_names { "formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32)" } else { "formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31)" })
        && manifest.contains(if mentions { "context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33)" } else if thread_names { "context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32)" } else { "context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31)" })
        && manifest.contains(if thread_names { "run_facts_schema_version IN (1, 2, 3, 4, 5, 6, 7, 8, 9)" } else { "run_facts_schema_version IN (1, 2, 3, 4, 5, 6, 7, 8)" })
        && manifest.contains("context_manifest_version = 31 AND formatter_version = 31 AND run_facts_schema_version = 8")
        && manifest.contains("context_manifest_version = 30 AND formatter_version = 30 AND run_facts_schema_version = 7")
        && input.contains(if mentions { "context_manifest_version IN (26, 27, 28, 29, 30, 31, 32, 33)" } else if thread_names { "context_manifest_version IN (26, 27, 28, 29, 30, 31, 32)" } else { "context_manifest_version IN (26, 27, 28, 29, 30, 31)" })
        && manifest_guard.contains("NEW.context_manifest_version = 31 AND NEW.formatter_version = 31")
        && manifest_guard.contains("NEW.run_facts_schema_version = 8 AND NEW.context_delivery_profile_version = 10")
        && manifest_guard.contains("run.claim_previous_public_boundary_sequence IS NOT NULL")
        && manifest_guard.contains("run.claim_has_additional_public_messages IS NOT NULL")
        && manifest_guard.contains("NEW.context_manifest_version = 30 AND NEW.formatter_version = 30")
        && manifest_guard.contains("NEW.run_facts_schema_version = 7 AND NEW.context_delivery_profile_version = 10")
        && manifest_guard.contains("NEW.context_manifest_version = 29")
        && manifest_guard.contains("NEW.context_manifest_version = 27")
        && manifest_guard.contains("NEW.context_manifest_version = 26")
        && input_guard.contains(if mentions { "NEW.context_manifest_version IS NOT 33" } else if thread_names { "NEW.context_manifest_version IS NOT 32" } else { "NEW.context_manifest_version IS NOT 31" })
        && profile_guard.contains("NEW.context_manifest_version = 31 AND NEW.context_delivery_profile_version = 10")
        && profile_guard.contains("NEW.context_manifest_version = 30 AND NEW.context_delivery_profile_version = 10")
        && attachment_guard.contains(if mentions { "context_manifest_version IN (26, 27, 28, 29, 30, 31, 32, 33)" } else if thread_names { "context_manifest_version IN (26, 27, 28, 29, 30, 31, 32)" } else { "context_manifest_version IN (26, 27, 29, 30, 31)" }))
}

pub(super) fn skills_rebuild_v173_schema_matches(
    connection: &Connection,
) -> rusqlite::Result<bool> {
    let tables: i64 = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='member_toolbox_skill') + EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='native_skill_reference') + EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='native_session_platform_skills_evidence') + EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='context_additional_skills_evidence')",
        [], |row| row.get(0),
    )?;
    let bootstrap: String = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='native_session_bootstrap_evidence'",
        [], |row| row.get(0),
    )?;
    let manifest: String = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='context_manifest'",
        [],
        |row| row.get(0),
    )?;
    let input: String = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='agent_run_input'",
        [],
        |row| row.get(0),
    )?;
    let trigger: String = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='context_manifest_v30_only_insert'",
        [], |row| row.get(0),
    )?;
    let attachment_trigger: String = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='runtime_input_delivery_attachment_auth_insert'",
        [], |row| row.get(0),
    )?;
    let bootstrap_guard: Option<String> = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='native_session_bootstrap_evidence_v5_only_insert'",
        [], |row| row.get(0),
    ).optional()?;
    let input_guard: Option<String> = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='agent_run_input_v30_only_insert'",
        [], |row| row.get(0),
    ).optional()?;
    let profile_guard: Option<String> = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='context_manifest_quote_profile_insert'",
        [], |row| row.get(0),
    ).optional()?;
    Ok(tables == 4
        && bootstrap_guard.as_deref().is_some_and(|sql| sql.contains("native_session_bootstrap_v5") && sql.contains("bootstrap_formatter_version IS NOT 5"))
        && input_guard.as_deref().is_some_and(|sql| sql.contains("NEW.context_manifest_version IS NOT 30"))
        && profile_guard.as_deref().is_some_and(|sql| sql.contains("NEW.context_manifest_version = 30 AND NEW.context_delivery_profile_version = 10"))
        && bootstrap.contains("native_session_bootstrap_v5")
        && bootstrap.contains("bootstrap_formatter_version IN (3, 4, 5)")
        && manifest.contains("context_manifest_version = 30 AND formatter_version = 30 AND run_facts_schema_version = 7")
        && manifest.contains("context_delivery_profile_version IN (4, 5, 6, 7, 8, 9, 10)")
        && input.contains("context_manifest_version IN (26, 27, 28, 29, 30)")
        && trigger.contains("NEW.context_manifest_version = 30 AND NEW.formatter_version = 30")
        && trigger.contains("NEW.run_facts_schema_version = 7 AND NEW.context_delivery_profile_version = 10")
        && attachment_trigger.contains("context_manifest_version IN (26, 27, 29, 30)"))
}

pub(super) fn agent_run_notification_v164_schema_matches(
    connection: &Connection,
) -> rusqlite::Result<bool> {
    let columns: i64 = connection.query_row(
        r#"
        SELECT
            EXISTS(SELECT 1 FROM pragma_table_info('notification_episode')
                   WHERE name = 'agent_run_id')
          + EXISTS(SELECT 1 FROM pragma_table_info('notification_occurrence')
                   WHERE name = 'agent_run_id')
        "#,
        [],
        |row| row.get(0),
    )?;
    let triggers: i64 = connection.query_row(
        r#"
        SELECT COUNT(*) FROM sqlite_master
        WHERE type = 'trigger' AND name IN (
            'notification_agent_run_terminal_insert',
            'notification_agent_run_terminal_update'
        )
        "#,
        [],
        |row| row.get(0),
    )?;
    let occurrence_schema: String = connection.query_row(
        "SELECT COALESCE(sql, '') FROM sqlite_master \
         WHERE type = 'table' AND name = 'notification_occurrence'",
        [],
        |row| row.get(0),
    )?;
    let satisfaction_trigger: String = connection.query_row(
        "SELECT COALESCE(sql, '') FROM sqlite_master \
         WHERE type = 'trigger' AND name = 'notification_completion_satisfied_by_user_turn'",
        [],
        |row| row.get(0),
    )?;
    Ok(columns == 2
        && triggers == 2
        && occurrence_schema.contains("'agent_run'")
        && occurrence_schema.contains("agent_run_id = source_id")
        && satisfaction_trigger.contains("occurrence.source_type = 'agent_run'")
        && satisfaction_trigger.contains("agent_run.anchor_message_id <> NEW.id"))
}

pub(super) fn single_chat_operation_policy_v165_schema_matches(
    connection: &Connection,
) -> rusqlite::Result<bool> {
    let agent_run_schema: String = connection.query_row(
        "SELECT COALESCE(sql, '') FROM sqlite_master WHERE type = 'table' AND name = 'agent_run'",
        [],
        |row| row.get(0),
    )?;
    Ok(agent_run_schema.contains("CHECK(operation_policy_version IN (1, 2))")
        && agent_run_schema.contains(
            "operation_policy = 'single_chat_v1'\n                        AND operation_policy_version IN (1, 2)",
        )
        && agent_run_schema.contains(
            "operation_policy = 'camp_member_v1'\n                        AND operation_policy_version = 1",
        ))
}

pub(super) fn private_client_draft_v154_schema_matches(
    connection: &Connection,
) -> rusqlite::Result<bool> {
    let mut query = connection.prepare(
        "SELECT name FROM pragma_table_info('single_chat_composer_draft') WHERE pk > 0 ORDER BY pk",
    )?;
    let keys = query
        .query_map([], |r| r.get::<_, String>(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    if keys != ["conversation_id", "client_id"] {
        return Ok(false);
    }
    for table in [
        "single_chat_composer_draft",
        "single_chat_pending_input",
        "single_chat_pending_input_edit_session",
    ] {
        if connection.query_row(&format!("SELECT count(*) FROM pragma_table_info('{table}') WHERE name='client_id' AND type='TEXT' AND \"notnull\"=1 AND dflt_value=\"'desktop'\""), [], |r| r.get::<_, i64>(0))? != 1 { return Ok(false); }
    }
    Ok(true)
}

pub(super) fn apply_private_client_draft_schema_v154(tx: &Transaction<'_>) -> Result<()> {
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
    tx.execute_batch("CREATE TABLE single_chat_composer_draft_client (
        conversation_id TEXT NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
        client_id TEXT NOT NULL DEFAULT 'desktop',
        revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0),
        source_attachments_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(source_attachments_json) AND json_type(source_attachments_json)='array'),
        updated_at TEXT NOT NULL,
        quotes_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(quotes_json) AND json_type(quotes_json)='array'),
        quote_trash_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(quote_trash_json) AND json_type(quote_trash_json)='array'),
        PRIMARY KEY(conversation_id,client_id));
        INSERT INTO single_chat_composer_draft_client(conversation_id,revision,source_attachments_json,updated_at,quotes_json,quote_trash_json)
          SELECT conversation_id,revision,source_attachments_json,updated_at,quotes_json,quote_trash_json FROM single_chat_composer_draft;
        DROP TABLE single_chat_composer_draft;
        ALTER TABLE single_chat_composer_draft_client RENAME TO single_chat_composer_draft;
        ALTER TABLE single_chat_pending_input ADD COLUMN client_id TEXT NOT NULL DEFAULT 'desktop';
        ALTER TABLE single_chat_pending_input_edit_session ADD COLUMN client_id TEXT NOT NULL DEFAULT 'desktop';")?;
    for (_, sql) in triggers {
        tx.execute_batch(&sql)?;
    }
    Ok(())
}

pub(super) fn client_draft_v153_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    let keys = {
        let mut statement = connection.prepare("SELECT name, pk FROM pragma_table_info('camp_composer_draft') WHERE pk > 0 ORDER BY pk")?;
        statement
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    if keys != vec![("camp_id".to_owned(), 1), ("client_id".to_owned(), 2)] {
        return Ok(false);
    }
    for table in [
        "camp_composer_draft",
        "prepared_attachment",
        "pending_camp_input",
        "pending_input_edit_session",
    ] {
        if connection.query_row(&format!("SELECT count(*) FROM pragma_table_info('{table}') WHERE name='client_id' AND type='TEXT' AND \"notnull\"=1 AND dflt_value=\"'desktop'\""), [], |r| r.get::<_, i64>(0))? != 1 {
            return Ok(false);
        }
    }
    let foreign_keys = {
        let mut statement = connection.prepare("SELECT id, seq, \"from\", \"to\", on_delete FROM pragma_foreign_key_list('prepared_attachment') WHERE \"table\"='camp_composer_draft' ORDER BY id, seq")?;
        statement
            .query_map([], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, i64>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                ))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    if foreign_keys.len() != 2
        || foreign_keys[0].0 != foreign_keys[1].0
        || foreign_keys[0].1 != 0
        || foreign_keys[1].1 != 1
        || foreign_keys[0].2 != "camp_id"
        || foreign_keys[0].3 != "camp_id"
        || foreign_keys[1].2 != "client_id"
        || foreign_keys[1].3 != "client_id"
        || foreign_keys.iter().any(|key| key.4 != "CASCADE")
    {
        return Ok(false);
    }
    let identity_columns = table_columns(connection, "web_editor_identity")
        .map_err(|_| rusqlite::Error::InvalidQuery)?;
    Ok(identity_columns == ["client_id", "owner_id", "proof_digest"]
        && connection.query_row("SELECT count(*) FROM pragma_table_info('web_editor_identity') WHERE \"notnull\"=1 AND (name!='client_id' OR pk=1)", [], |r| r.get::<_, i64>(0))? == 3
        && connection.query_row("SELECT count(*) FROM sqlite_master WHERE name='web_editor_identity' AND replace(sql,' ','') LIKE '%CHECK(length(proof_digest)=32)%'", [], |r| r.get::<_, i64>(0))? == 1)
}

pub(super) fn apply_model_catalog_schema_v152(transaction: &Transaction<'_>) -> Result<()> {
    add_migration_column_if_missing(
        transaction,
        "adapter_capability_snapshot",
        "model_catalog_succeeded_at",
        "model_catalog_succeeded_at TEXT",
    )?;
    add_migration_column_if_missing(
        transaction,
        "agent_profile",
        "default_runtime_generation",
        "default_runtime_generation INTEGER",
    )?;
    // Never make old catalogs fresh at migration time. Legacy member identity
    // is adopted only where the existing installation predates the saved row;
    // unknown identity history must take the normal validation path once.
    transaction.execute_batch(
            "UPDATE adapter_capability_snapshot
             SET model_catalog_succeeded_at = last_successful_probe_at
             WHERE model_catalog_succeeded_at IS NULL;
             UPDATE agent_profile SET default_runtime_generation = (
                 SELECT installation.generation FROM adapter_installation installation
                 JOIN adapter_capability_snapshot snapshot ON snapshot.installation_id = installation.id
                 WHERE installation.id = agent_profile.default_runtime_installation_id
                   AND installation.adapter_kind = agent_profile.selected_runtime_adapter_kind
                   AND snapshot.probe_status = 'ready' AND snapshot.stale_at IS NULL
                   AND julianday(installation.updated_at) <= julianday(agent_profile.updated_at)
             ) WHERE default_runtime_generation IS NULL;"
        )?;
    Ok(())
}

pub(super) fn model_catalog_v152_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('adapter_capability_snapshot')
                       WHERE name = 'model_catalog_succeeded_at' AND type = 'TEXT')
             AND EXISTS(SELECT 1 FROM pragma_table_info('agent_profile')
                       WHERE name = 'default_runtime_generation' AND type = 'INTEGER')",
        [],
        |row| row.get(0),
    )
}

pub(super) fn runtime_startup_v151_schema_matches(
    connection: &Connection,
) -> rusqlite::Result<bool> {
    let columns: i64 = connection.query_row(
        r#"SELECT count(*) FROM pragma_table_info('runtime_startup_setting')
        WHERE (name='runtime_kind' AND type='TEXT' AND pk=1 AND "notnull"=1) OR
              (name='revision' AND type='INTEGER' AND "notnull"=1) OR
              (name='configuration_json' AND type='TEXT' AND "notnull"=1) OR
              (name='updated_at' AND type='TEXT' AND "notnull"=1)"#,
        [],
        |row| row.get(0),
    )?;
    let total: i64 = connection.query_row(
        "SELECT count(*) FROM pragma_table_info('runtime_startup_setting')",
        [],
        |row| row.get(0),
    )?;
    let constraints: bool = connection.query_row("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='runtime_startup_setting' AND sql LIKE '%CHECK(revision > 0)%' AND sql LIKE '%CHECK(json_valid(configuration_json))%')", [], |row| row.get(0))?;
    Ok(columns == 4 && total == 4 && constraints)
}

pub(super) fn dingtalk_display_names_v150_schema_matches(
    connection: &Connection,
) -> rusqlite::Result<bool> {
    let mut statement = connection.prepare("PRAGMA table_info(dingtalk_account)")?;
    let columns = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, bool>(3)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(["user_name", "corp_name"].iter().all(|name| {
        columns
            .iter()
            .any(|(column, kind, required)| column == name && kind == "TEXT" && !required)
    }))
}

pub(super) fn runtime_v184_source_schema_matches(
    connection: &Connection,
    has_v185: bool,
) -> rusqlite::Result<bool> {
    let cline = cline_runtime_v184_schema_matches(connection)?;
    if cline {
        return Ok(has_v185 || !connection.table_exists(None, "camp_run_continuation")?);
    }
    if !run_continuation::schema_matches(connection)? {
        return Ok(false);
    }
    // A main/134 source has no partial Preview catalog expansion.
    for (tables, tokens) in [
        (
            &DSH_RUNTIME_TABLES[..],
            ["'cline-cli'", "'command-code-cli'"],
        ),
        (&DSH_SKILL_TABLES[..], ["'cline'", "'command_code'"]),
    ] {
        for table in tables {
            let sql: String = connection.query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name=?1",
                [table],
                |row| row.get(0),
            )?;
            if tokens.iter().any(|token| sql.contains(token)) {
                return Ok(false);
            }
        }
    }
    Ok(true)
}

// Receipt 185 was independently deployed for the Preview catalog and main's
// structured Mission descriptions. Admit exact schemas, never the receipt alone.
pub(super) fn runtime_v185_source_schema_matches(
    connection: &Connection,
    has_v186: bool,
) -> rusqlite::Result<bool> {
    let descriptions = mission_description::schema_matches(connection)?;
    if connection.table_exists(None, "mission_description")? && !descriptions {
        return Ok(false);
    }
    if cline_runtime_v184_schema_matches(connection)? {
        return command_code_runtime_v185_schema_matches(connection);
    }
    // Main's receipt 186 owns the exact direct-reply index instead of the
    // Preview catalog convergence. This remains a source until migration 188.
    Ok((!has_v186 || user_anchors::schema_matches(connection)?)
        && descriptions
        && runtime_v184_source_schema_matches(connection, true)?)
}

pub(super) fn cline_runtime_v184_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    for (tables, token) in [
        (&DSH_RUNTIME_TABLES[..], "'cline-cli'"),
        (&DSH_SKILL_TABLES[..], "'cline'"),
    ] {
        for table in tables {
            let sql: Option<String> = connection
                .query_row(
                    "SELECT sql FROM sqlite_master WHERE type='table' AND name=?1",
                    [table],
                    |row| row.get(0),
                )
                .optional()?;
            if sql.is_none_or(|sql| !sql.contains(token)) {
                return Ok(false);
            }
        }
    }
    Ok(true)
}

pub(super) fn rewrite_cline_runtime_closed_sets(tx: &Transaction<'_>, reverse: bool) -> Result<()> {
    // SQLite does not allow changing CHECK expressions in place. Preserve all
    // existing trigger SQL while rebuilding the seven closed-set tables.
    let triggers = {
        let mut statement = tx.prepare(
            "SELECT name,sql FROM sqlite_master WHERE type='trigger' AND sql IS NOT NULL ORDER BY name",
        )?;
        statement
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    for (name, _) in &triggers {
        tx.execute_batch(&format!("DROP TRIGGER \"{}\"", name.replace('"', "\"\"")))?;
    }
    for (tables, old, new) in [
        (
            &DSH_RUNTIME_TABLES[..],
            "'deepseek-harness'",
            "'deepseek-harness', 'cline-cli'",
        ),
        (&DSH_SKILL_TABLES[..], "'dsh'", "'dsh', 'cline'"),
    ] {
        for table in tables {
            expand_closed_set(
                tx,
                table,
                if reverse { new } else { old },
                if reverse { old } else { new },
            )?;
        }
    }
    for (_, sql) in triggers {
        tx.execute_batch(&sql)?;
    }
    Ok(())
}

pub(super) fn command_code_runtime_v185_schema_matches(
    connection: &Connection,
) -> rusqlite::Result<bool> {
    for (tables, token) in [
        (&DSH_RUNTIME_TABLES[..], "'command-code-cli'"),
        (&DSH_SKILL_TABLES[..], "'command_code'"),
    ] {
        for table in tables {
            let sql: Option<String> = connection
                .query_row(
                    "SELECT sql FROM sqlite_master WHERE type='table' AND name=?1",
                    [table],
                    |row| row.get(0),
                )
                .optional()?;
            if sql.is_none_or(|sql| !sql.contains(token)) {
                return Ok(false);
            }
        }
    }
    Ok(true)
}

pub(super) fn rewrite_command_code_runtime_closed_sets(
    tx: &Transaction<'_>,
    reverse: bool,
) -> Result<()> {
    // SQLite does not allow changing CHECK expressions in place. Preserve all
    // existing trigger SQL while rebuilding the seven closed-set tables.
    let triggers = {
        let mut statement = tx.prepare(
            "SELECT name,sql FROM sqlite_master WHERE type='trigger' AND sql IS NOT NULL ORDER BY name",
        )?;
        statement
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    for (name, _) in &triggers {
        tx.execute_batch(&format!("DROP TRIGGER \"{}\"", name.replace('"', "\"\"")))?;
    }
    for (tables, old, new) in [
        (
            &DSH_RUNTIME_TABLES[..],
            "'cline-cli'",
            "'cline-cli', 'command-code-cli'",
        ),
        (&DSH_SKILL_TABLES[..], "'cline'", "'cline', 'command_code'"),
    ] {
        for table in tables {
            expand_closed_set(
                tx,
                table,
                if reverse { new } else { old },
                if reverse { old } else { new },
            )?;
        }
    }
    for (_, sql) in triggers {
        tx.execute_batch(&sql)?;
    }
    Ok(())
}

pub(super) fn dsh_runtime_v157_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    for (tables, token) in [
        (&DSH_RUNTIME_TABLES[..], "'deepseek-harness'"),
        (&DSH_SKILL_TABLES[..], "'dsh'"),
    ] {
        for table in tables {
            let sql: String = connection.query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name=?1",
                [table],
                |row| row.get(0),
            )?;
            if !sql.contains(token) {
                return Ok(false);
            }
        }
    }
    Ok(true)
}

pub(super) fn apply_dsh_runtime_schema_v157(tx: &Transaction<'_>) -> Result<()> {
    rewrite_dsh_runtime_closed_sets(tx, false)
}

pub(super) fn rewrite_dsh_runtime_closed_sets(tx: &Transaction<'_>, reverse: bool) -> Result<()> {
    let triggers = {
        let mut statement = tx.prepare("SELECT name,sql FROM sqlite_master WHERE type='trigger' AND sql IS NOT NULL ORDER BY name")?;
        statement
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    for (name, _) in &triggers {
        tx.execute_batch(&format!("DROP TRIGGER \"{}\"", name.replace('"', "\"\"")))?;
    }
    for (tables, old, new) in [
        (
            &DSH_RUNTIME_TABLES[..],
            "'grok-build'",
            "'grok-build', 'deepseek-harness'",
        ),
        (&DSH_SKILL_TABLES[..], "'grok'", "'grok', 'dsh'"),
    ] {
        for table in tables {
            expand_closed_set(
                tx,
                table,
                if reverse { new } else { old },
                if reverse { old } else { new },
            )?;
        }
    }
    for (_, sql) in triggers {
        tx.execute_batch(&sql)?;
    }
    Ok(())
}

pub(super) fn zcode_runtime_v149_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    for (table, token) in [
        ("adapter_installation", "'zcode-app'"),
        ("agent_profile", "'zcode-app'"),
        ("bootstrap_redelivery_requirement", "'zcode-app'"),
        ("compaction_detector_policy", "'zcode-app'"),
        ("native_session_compaction_observer_lease", "'zcode-app'"),
        ("skill_group_assignment", "'zcode'"),
        ("skill_projection_observation", "'zcode'"),
    ] {
        let sql: Option<String> = connection
            .query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name=?1",
                [table],
                |row| row.get(0),
            )
            .optional()?;
        if sql.is_none_or(|sql| !sql.contains(token)) {
            return Ok(false);
        }
    }
    Ok(true)
}

pub(super) const MESSAGE_QUOTE_OWNER_TABLES: [&str; 8] = [
    "camp_composer_draft",
    "pending_camp_input",
    "pending_input_edit_session",
    "camp_message",
    "single_chat_composer_draft",
    "single_chat_pending_input",
    "single_chat_pending_input_edit_session",
    "conversation_message",
];

pub(super) const MESSAGE_QUOTE_EDITABLE_TABLES: [&str; 4] = [
    "camp_composer_draft",
    "pending_input_edit_session",
    "single_chat_composer_draft",
    "single_chat_pending_input_edit_session",
];

pub(super) fn message_quote_v148_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    for table in MESSAGE_QUOTE_OWNER_TABLES {
        let exists: bool = connection.query_row(r#"SELECT EXISTS(SELECT 1 FROM pragma_table_info(?1) WHERE name='quotes_json' AND type='TEXT' AND "notnull"=1 AND dflt_value=?2)"#, params![table, "'[]'"], |row| row.get(0))?;
        if !exists {
            return Ok(false);
        }
    }
    for table in MESSAGE_QUOTE_EDITABLE_TABLES {
        let exists: bool = connection.query_row(r#"SELECT EXISTS(SELECT 1 FROM pragma_table_info(?1) WHERE name='quote_trash_json' AND type='TEXT' AND "notnull"=1 AND dflt_value=?2)"#, params![table, "'[]'"], |row| row.get(0))?;
        if !exists {
            return Ok(false);
        }
    }
    let guards: i64 = connection.query_row("SELECT COUNT(*) FROM sqlite_schema WHERE type='trigger' AND name IN ('context_manifest_v23_only_insert','context_manifest_v24_only_insert','context_manifest_v25_only_insert','context_manifest_v26_only_insert','context_manifest_v27_only_insert','context_manifest_v28_only_insert','context_manifest_v29_only_insert','context_manifest_v30_only_insert','context_manifest_v31_only_insert','context_manifest_v32_only_insert','context_manifest_v33_only_insert','context_manifest_quote_profile_insert')", [], |row| row.get(0))?;
    Ok(guards == 2)
}

pub(super) fn pi_runtime_v135_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    let table_sql = |table: &str| -> rusqlite::Result<Option<String>> {
        connection
            .query_row(
                "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?1",
                [table],
                |row| row.get(0),
            )
            .optional()
    };
    for (table, token) in [
        ("adapter_installation", "'pi'"),
        ("agent_profile", "'pi'"),
        ("skill_group_assignment", "'pi'"),
        ("skill_projection_observation", "'pi'"),
        (
            "native_session_bootstrap_evidence",
            "'managed_system_prompt'",
        ),
    ] {
        if !table_sql(table)?.is_some_and(|sql| sql.contains(token)) {
            return Ok(false);
        }
    }
    for table in [
        "bootstrap_redelivery_requirement",
        "compaction_detector_policy",
        "native_session_compaction_observer_lease",
    ] {
        if table_sql(table)?.is_none_or(|sql| sql.contains("'pi'")) {
            return Ok(false);
        }
    }
    let Some(receipt) = table_sql("pi_managed_input_receipt")? else {
        return Ok(false);
    };
    for token in [
        "runtime_input_delivery_id",
        "agent_run_id",
        "execution_epoch",
        "native_binding_id",
        "native_binding_generation",
        "native_session_id",
        "native_prompt_id",
        "receipt_json",
        "receipt_digest",
        "length(receipt_digest) = 64",
        "commit_nonce",
        "REFERENCES runtime_input_delivery",
    ] {
        if !receipt.contains(token) {
            return Ok(false);
        }
    }
    let required_objects: i64 = connection.query_row(
        "SELECT COUNT(*) FROM sqlite_master WHERE name IN (
            'runtime_input_delivery_pi_binding_unique',
            'pi_managed_input_receipt_run_idx',
            'pi_managed_input_receipt_insert_guard',
            'pi_managed_input_receipt_update_guard',
            'pi_managed_input_receipt_delete_guard',
            'pi_managed_input_acceptance_update_guard'
        )",
        [],
        |row| row.get(0),
    )?;
    Ok(required_objects == 6)
}

pub(super) fn pi_runtime_v136_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    if !pi_runtime_v135_schema_matches(connection)? {
        return Ok(false);
    }
    let receipt_sql: String = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'pi_managed_input_receipt'",
        [],
        |row| row.get(0),
    )?;
    let evidence_tables: i64 = connection.query_row(
        "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name IN (
            'pi_runtime_prompt_transform', 'pi_prompt_image_evidence'
        )",
        [],
        |row| row.get(0),
    )?;
    let transform_sql: String = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'pi_runtime_prompt_transform'",
        [],
        |row| row.get(0),
    )?;
    Ok(receipt_sql.contains("receipt_version IN (1, 2)")
        && evidence_tables == 2
        && transform_sql.contains("runtime_payload_blob_id")
        && transform_sql.contains("source_content_blob_id")
        && transform_sql.contains("expanded_content_blob_id")
        && transform_sql.contains("image_count")
        && transform_sql.contains("image_set_digest"))
}

pub(super) fn source_attachment_v137_schema_matches(
    connection: &Connection,
) -> rusqlite::Result<bool> {
    for (table, column) in [
        ("camp_composer_draft", "source_attachments_json"),
        ("pending_camp_input", "source_attachments_json"),
        (
            "pending_input_edit_session",
            "working_source_attachments_json",
        ),
        ("camp_message", "source_attachments_json"),
    ] {
        let admitted: bool = connection.query_row(
            "SELECT EXISTS(
                SELECT 1 FROM pragma_table_info(?1)
                WHERE name = ?2 AND type = 'TEXT' AND [notnull] = 1 AND dflt_value = '''[]'''
             )",
            params![table, column],
            |row| row.get(0),
        )?;
        if !admitted {
            return Ok(false);
        }
        let table_sql = connection
            .query_row(
                "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?1",
                [table],
                |row| row.get::<_, String>(0),
            )
            .optional()?;
        if !table_sql.is_some_and(|sql| {
            sql.contains(&format!("json_valid({column})"))
                && sql.contains(&format!("json_type({column}) = 'array'"))
        }) {
            return Ok(false);
        }
    }
    Ok(true)
}

pub(super) fn pi_native_input_v138_schema_matches(
    connection: &Connection,
) -> rusqlite::Result<bool> {
    let transform_exists: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'pi_runtime_prompt_transform')",
        [],
        |row| row.get(0),
    )?;
    if transform_exists {
        return Ok(false);
    }
    let image_sql = connection
        .query_row(
            "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'pi_prompt_image_evidence'",
            [],
            |row| row.get::<_, String>(0),
        )
        .optional()?;
    Ok(image_sql.is_some_and(|sql| {
        sql.contains("REFERENCES runtime_input_delivery(id) ON DELETE CASCADE")
            && sql.contains("evidence_version = 2")
            && sql.contains("UNIQUE(runtime_input_delivery_id, image_index)")
    }))
}

pub(super) fn pi_native_execution_v139_schema_matches(
    connection: &Connection,
) -> rusqlite::Result<bool> {
    if !pi_native_input_v138_schema_matches(connection)? {
        return Ok(false);
    }
    let receipt_archive_objects: i64 = connection.query_row(
        "SELECT COUNT(*) FROM sqlite_master WHERE name IN (
            'pi_managed_input_receipt',
            'pi_managed_input_receipt_run_idx',
            'pi_managed_input_receipt_insert_guard',
            'pi_managed_input_receipt_update_guard',
            'pi_managed_input_receipt_delete_guard'
        )",
        [],
        |row| row.get(0),
    )?;
    let acceptance_guard_exists: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master
         WHERE type = 'trigger' AND name = 'pi_managed_input_acceptance_update_guard')",
        [],
        |row| row.get(0),
    )?;
    Ok(receipt_archive_objects == 5 && !acceptance_guard_exists)
}

pub(super) fn single_chat_v140_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    for (table, column) in [
        ("conversation", "kind"),
        ("camp_turn", "kind"),
        ("agent_run", "response_delivery"),
        ("agent_run", "operation_policy"),
        ("agent_run", "operation_policy_version"),
        ("agent_run", "destination_conversation_id"),
        ("conversation_message", "source_attachments_json"),
    ] {
        let admitted: bool = connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM pragma_table_info(?1) WHERE name = ?2)",
            params![table, column],
            |row| row.get(0),
        )?;
        if !admitted {
            return Ok(false);
        }
    }
    let required_objects: i64 = connection.query_row(
        "SELECT COUNT(*) FROM sqlite_master WHERE name IN (
            'single_chat_composer_draft',
            'single_chat_pending_input',
            'single_chat_pending_input_queue_idx',
            'single_chat_pending_input_edit_session',
            'conversation_active_single_chat_unique',
            'agent_run_active_single_chat_conversation_unique',
            'agent_run_single_chat_route_update_guard',
            'conversation_message_single_chat_attachment_insert_guard',
            'conversation_message_single_chat_attachment_update_guard',
            'single_chat_composer_draft_scope_insert',
            'single_chat_pending_input_scope_insert'
        )",
        [],
        |row| row.get(0),
    )?;
    let retired_objects: i64 = connection.query_row(
        "SELECT COUNT(*) FROM sqlite_master WHERE name IN (
            'single_chat_prepared_attachment',
            'single_chat_message_attachment'
        )",
        [],
        |row| row.get(0),
    )?;
    let conversation_sql: String = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'conversation'",
        [],
        |row| row.get(0),
    )?;
    let camp_turn_sql: String = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'camp_turn'",
        [],
        |row| row.get(0),
    )?;
    let agent_run_sql: String = connection.query_row(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'agent_run'",
        [],
        |row| row.get(0),
    )?;
    Ok(required_objects == 11
        && retired_objects == 0
        && conversation_sql.contains("kind IN ('camp_member', 'single_chat')")
        && camp_turn_sql.contains("kind IN ('camp', 'single_chat')")
        && camp_turn_sql.contains("'conversation_message'")
        && agent_run_sql.contains("'single_chat'")
        && agent_run_sql.contains("response_delivery")
        && agent_run_sql.contains("destination_conversation_id"))
}

pub(super) fn runtime_image_v141_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    let column_exists: bool = connection.query_row(
        "SELECT EXISTS(
            SELECT 1 FROM pragma_table_info('agent_run_image')
            WHERE name = 'public_display_source' AND type = 'TEXT'
        )",
        [],
        |row| row.get(0),
    )?;
    let schema = connection
        .query_row(
            "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'agent_run_image'",
            [],
            |row| row.get::<_, String>(0),
        )
        .optional()?;
    Ok(column_exists
        && schema.is_some_and(|schema| {
            let schema = schema.split_whitespace().collect::<Vec<_>>().join(" ");
            schema.contains(
                "public_display_source TEXT CHECK( public_display_source IS NULL OR \
                 public_display_source IN ( 'codex_native_image_generation', \
                 'antigravity_native_generate_image' ) )",
            )
        }))
}

pub(super) fn deployed_tool_v141_image_schema_matches(
    connection: &Connection,
) -> rusqlite::Result<bool> {
    // The deployed classifier-only migration changed no image schema. Reject a
    // partially added provenance column or unexpected/future receipts, not just
    // a lookalike version marker. Lower schema fingerprints are checked above.
    let columns_and_receipts: bool = connection.query_row(
        "SELECT (SELECT max(version) FROM schema_migration) = 141
             AND (SELECT count(*) FROM pragma_table_info('agent_run_image')) = 12
             AND NOT EXISTS(SELECT 1 FROM pragma_table_info('agent_run_image')
                            WHERE name = 'public_display_source')
             AND (SELECT count(*) FROM pragma_table_info('agent_run_image')
                  WHERE (name IN ('id','agent_run_id','tool_call_id','source_key','source_path',
                                  'content_blob_id','display_name','media_type','created_at') AND type='TEXT')
                     OR (name IN ('execution_epoch','byte_size','ordinal') AND type='INTEGER')) = 12",
        [], |row| row.get(0),
    )?;
    let actual: Option<String> = connection
        .query_row(
            "SELECT sql FROM sqlite_master WHERE type='table' AND name='agent_run_image'",
            [],
            |row| row.get(0),
        )
        .optional()?;
    let expected = "CREATE TABLE agent_run_image (
        id TEXT PRIMARY KEY,
        agent_run_id TEXT NOT NULL REFERENCES agent_run(id) ON DELETE CASCADE,
        execution_epoch INTEGER NOT NULL, tool_call_id TEXT NOT NULL, source_key TEXT NOT NULL,
        source_path TEXT, content_blob_id TEXT REFERENCES managed_blob(id),
        display_name TEXT NOT NULL, media_type TEXT NOT NULL,
        byte_size INTEGER NOT NULL CHECK(byte_size > 0 AND byte_size <= 20971530),
        ordinal INTEGER NOT NULL CHECK(ordinal >= 0), created_at TEXT NOT NULL,
        CHECK((source_path IS NOT NULL) != (content_blob_id IS NOT NULL)),
        UNIQUE(agent_run_id, execution_epoch, tool_call_id, source_key))";
    Ok(columns_and_receipts
        && actual.is_some_and(|sql| {
            sql.split_whitespace().collect::<String>()
                == expected.split_whitespace().collect::<String>()
        }))
}

pub(super) fn automation_v145_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    let table_count: i64 = connection.query_row(
        "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name IN (
            'automation', 'automation_run', 'automation_notification_delivery'
        )",
        [],
        |row| row.get(0),
    )?;
    let turn_column: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('camp_turn') WHERE name = 'automation_run_id')",
        [],
        |row| row.get(0),
    )?;
    let index_count: i64 = connection.query_row(
        "SELECT COUNT(*) FROM sqlite_master WHERE type = 'index' AND name IN (
            'automation_due_idx', 'automation_run_occurrence_unique',
            'automation_run_active_idx', 'automation_run_history_idx',
            'automation_notification_claim_idx',
            'camp_turn_automation_run_unique'
        )",
        [],
        |row| row.get(0),
    )?;
    let trigger_count: i64 = connection.query_row(
        "SELECT COUNT(*) FROM sqlite_master WHERE type = 'trigger' AND name IN (
            'automation_run_snapshot_immutable',
            'automation_run_terminal_immutable',
            'camp_turn_automation_run_insert_valid',
            'camp_turn_automation_run_immutable',
            'automation_run_dispatch_link_valid'
        )",
        [],
        |row| row.get(0),
    )?;
    let run_unique_indexes: i64 = connection.query_row(
        r#"SELECT COUNT(*) FROM pragma_index_list('automation_run')
         WHERE (name = 'automation_run_occurrence_unique' AND "unique" = 1)
            OR (name = 'automation_run_active_idx' AND "unique" = 1 AND partial = 1)"#,
        [],
        |row| row.get(0),
    )?;
    Ok(table_count == 3
        && turn_column
        && index_count == 6
        && trigger_count == 5
        && run_unique_indexes == 2)
}

pub(super) fn migrate_planned_shutdown_protocol_v3_schema(
    transaction: &Transaction<'_>,
) -> Result<()> {
    transaction.execute_batch(
        r#"
        CREATE TABLE planned_shutdown_cycle_v113 (
            core_generation TEXT PRIMARY KEY
                CHECK(length(trim(core_generation)) > 0),
            protocol_version INTEGER NOT NULL
                CHECK(protocol_version IN (2, 3)),
            requested_at TEXT NOT NULL,
            settled_at TEXT,
            fenced_agent_run_count INTEGER
                CHECK(fenced_agent_run_count IS NULL OR fenced_agent_run_count >= 0),
            unsettled_effect_agent_run_count INTEGER
                CHECK(
                    unsettled_effect_agent_run_count IS NULL
                    OR unsettled_effect_agent_run_count >= 0
                ),
            CHECK (
                (settled_at IS NULL
                    AND fenced_agent_run_count IS NULL
                    AND unsettled_effect_agent_run_count IS NULL)
                OR
                (settled_at IS NOT NULL
                    AND fenced_agent_run_count IS NOT NULL
                    AND unsettled_effect_agent_run_count IS NOT NULL)
            )
        );

        INSERT INTO planned_shutdown_cycle_v113(
            core_generation, protocol_version, requested_at, settled_at,
            fenced_agent_run_count, unsettled_effect_agent_run_count
        )
        SELECT core_generation, protocol_version, requested_at, settled_at,
               fenced_agent_run_count, unsettled_effect_agent_run_count
        FROM planned_shutdown_cycle;

        DROP TABLE planned_shutdown_cycle;
        ALTER TABLE planned_shutdown_cycle_v113 RENAME TO planned_shutdown_cycle;

        CREATE INDEX planned_shutdown_cycle_pending_idx
            ON planned_shutdown_cycle(requested_at, core_generation)
            WHERE settled_at IS NULL;
        "#,
    )?;
    Ok(())
}

pub(super) fn rebuild_conversation_for_single_chat_v140(
    transaction: &Transaction<'_>,
) -> Result<()> {
    if table_columns(transaction, "conversation")?
        .iter()
        .any(|column| column == "kind")
    {
        return Ok(());
    }
    let source_schema: String = transaction.query_row(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'conversation'",
        [],
        |row| row.get(0),
    )?;
    let objects = migration_schema_objects(transaction, "conversation", true)?;
    let mut target_schema = source_schema
        .replacen(
            "CREATE TABLE conversation",
            "CREATE TABLE conversation_v140",
            1,
        )
        .replacen(
            "CREATE TABLE \"conversation\"",
            "CREATE TABLE conversation_v140",
            1,
        )
        .replacen(
            "UNIQUE(camp_id, agent_id)",
            r#"kind TEXT NOT NULL DEFAULT 'camp_member'
                    CHECK(kind IN ('camp_member', 'single_chat')),
                ended_at TEXT,
                ended_reason TEXT,
                ended_binding_generation INTEGER CHECK(ended_binding_generation >= 0),
                CHECK(
                    (kind = 'camp_member'
                        AND ended_at IS NULL
                        AND ended_reason IS NULL
                        AND ended_binding_generation IS NULL)
                    OR
                    (kind = 'single_chat'
                        AND (
                            (ended_at IS NULL
                                AND ended_reason IS NULL
                                AND ended_binding_generation IS NULL)
                            OR
                            (ended_at IS NOT NULL
                                AND ended_reason IS NOT NULL
                                AND ended_binding_generation IS NOT NULL)
                        ))
                )"#,
            1,
        );
    if !target_schema.contains("CREATE TABLE conversation_v140")
        || !target_schema.contains("kind IN ('camp_member', 'single_chat')")
        || target_schema.contains("UNIQUE(camp_id, agent_id)")
    {
        anyhow::bail!("v140 could not extend the Conversation schema");
    }
    target_schema =
        target_schema.replace("REFERENCES conversation(", "REFERENCES conversation_v140(");
    transaction.execute_batch(&target_schema)?;
    let columns = table_columns(transaction, "conversation")?
        .into_iter()
        .map(|column| format!("\"{}\"", column.replace('"', "\"\"")))
        .collect::<Vec<_>>()
        .join(", ");
    drop_rebuild_triggers(transaction, &objects)?;
    transaction.execute_batch(&format!(
        r#"
        INSERT INTO conversation_v140({columns}) SELECT {columns} FROM conversation;
        DROP TABLE conversation;
        ALTER TABLE conversation_v140 RENAME TO conversation;
        "#,
    ))?;
    restore_rebuild_schema_objects(transaction, "conversation", objects)?;
    transaction.execute_batch(
        r#"
        CREATE UNIQUE INDEX conversation_camp_member_unique
            ON conversation(camp_id, agent_id)
            WHERE kind = 'camp_member';
        CREATE UNIQUE INDEX conversation_active_single_chat_unique
            ON conversation(camp_id, agent_id)
            WHERE kind = 'single_chat' AND ended_at IS NULL;
        "#,
    )?;
    Ok(())
}

pub(super) fn rebuild_camp_turn_for_single_chat_v140(transaction: &Transaction<'_>) -> Result<()> {
    if table_columns(transaction, "camp_turn")?
        .iter()
        .any(|column| column == "kind")
    {
        return Ok(());
    }
    let source_schema: String = transaction.query_row(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'camp_turn'",
        [],
        |row| row.get(0),
    )?;
    let objects = migration_schema_objects(transaction, "camp_turn", true)?;
    let target_schema = source_schema
        .replacen(
            "CREATE TABLE camp_turn",
            "CREATE TABLE camp_turn_v140",
            1,
        )
        .replacen(
            "CREATE TABLE \"camp_turn\"",
            "CREATE TABLE camp_turn_v140",
            1,
        )
        .replacen(
            "CHECK(trigger_type IN ('camp_message', 'inbox_message', 'system_event'))",
            "CHECK(trigger_type IN ('camp_message', 'inbox_message', 'system_event', 'conversation_message'))",
            1,
        )
        .replacen(
            "UNIQUE(camp_id, trigger_type, trigger_id)",
            r#"kind TEXT NOT NULL DEFAULT 'camp'
                    CHECK(kind IN ('camp', 'single_chat')),
                UNIQUE(camp_id, trigger_type, trigger_id),
                CHECK(
                    (kind = 'single_chat' AND trigger_type = 'conversation_message')
                    OR (kind = 'camp' AND trigger_type <> 'conversation_message')
                )"#,
            1,
        );
    if !target_schema.contains("CREATE TABLE camp_turn_v140")
        || !target_schema.contains("'conversation_message'")
        || !target_schema.contains("kind IN ('camp', 'single_chat')")
    {
        anyhow::bail!("v140 could not extend the CampTurn schema");
    }
    transaction.execute_batch(&target_schema)?;
    let columns = table_columns(transaction, "camp_turn")?
        .into_iter()
        .map(|column| format!("\"{}\"", column.replace('"', "\"\"")))
        .collect::<Vec<_>>()
        .join(", ");
    drop_rebuild_triggers(transaction, &objects)?;
    transaction.execute_batch(&format!(
        r#"
        INSERT INTO camp_turn_v140({columns}) SELECT {columns} FROM camp_turn;
        DROP TABLE camp_turn;
        ALTER TABLE camp_turn_v140 RENAME TO camp_turn;
        "#,
    ))?;
    restore_rebuild_schema_objects(transaction, "camp_turn", objects)?;
    Ok(())
}

pub(super) fn rebuild_agent_run_for_single_chat_v140(transaction: &Transaction<'_>) -> Result<()> {
    if table_columns(transaction, "agent_run")?
        .iter()
        .any(|column| column == "response_delivery")
    {
        return Ok(());
    }
    let source_schema: String = transaction.query_row(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'agent_run'",
        [],
        |row| row.get(0),
    )?;
    let objects = migration_schema_objects(transaction, "agent_run", true)?;
    let mut target_schema = source_schema
        .replacen("CREATE TABLE agent_run", "CREATE TABLE agent_run_v140", 1)
        .replacen(
            "CREATE TABLE \"agent_run\"",
            "CREATE TABLE agent_run_v140",
            1,
        )
        .replacen(
            "CHECK(invocation_kind IN ('direct', 'a2a', 'gather_completion'))",
            "CHECK(invocation_kind IN ('direct', 'a2a', 'gather_completion', 'single_chat'))",
            1,
        )
        .replace("REFERENCES agent_run(", "REFERENCES agent_run_v140(")
        .replace("REFERENCES \"agent_run\"(", "REFERENCES agent_run_v140(");
    let constraint = target_schema
        .find("UNIQUE(camp_turn_id")
        .context("v140 AgentRun schema has no table constraints")?;
    target_schema.insert_str(
        constraint,
        r#"response_delivery TEXT NOT NULL DEFAULT 'camp_message'
                    CHECK(response_delivery IN ('camp_message', 'conversation_message')),
                operation_policy TEXT NOT NULL DEFAULT 'camp_member_v1'
                    CHECK(operation_policy IN ('camp_member_v1', 'single_chat_v1')),
                operation_policy_version INTEGER NOT NULL DEFAULT 1
                    CHECK(operation_policy_version = 1),
                destination_conversation_id TEXT REFERENCES conversation(id),
                CHECK(
                    (invocation_kind = 'single_chat'
                        AND response_delivery = 'conversation_message'
                        AND operation_policy = 'single_chat_v1'
                        AND destination_conversation_id = conversation_id)
                    OR
                    (invocation_kind <> 'single_chat'
                        AND response_delivery = 'camp_message'
                        AND operation_policy = 'camp_member_v1'
                        AND destination_conversation_id IS NULL)
                ),
                "#,
    );
    if !target_schema.contains("CREATE TABLE agent_run_v140")
        || !target_schema.contains("'single_chat'")
        || !target_schema.contains("response_delivery")
    {
        anyhow::bail!("v140 could not extend the AgentRun schema");
    }
    transaction.execute_batch(&target_schema)?;
    let columns = table_columns(transaction, "agent_run")?
        .into_iter()
        .map(|column| format!("\"{}\"", column.replace('"', "\"\"")))
        .collect::<Vec<_>>()
        .join(", ");
    drop_rebuild_triggers(transaction, &objects)?;
    transaction.execute_batch(&format!(
        r#"
        INSERT INTO agent_run_v140({columns}) SELECT {columns} FROM agent_run;
        DROP TABLE agent_run;
        ALTER TABLE agent_run_v140 RENAME TO agent_run;
        "#,
    ))?;
    restore_rebuild_schema_objects(transaction, "agent_run", objects)?;
    transaction.execute_batch(
        r#"
        CREATE UNIQUE INDEX agent_run_active_single_chat_conversation_unique
            ON agent_run(conversation_id)
            WHERE invocation_kind = 'single_chat'
              AND status IN ('queued', 'running', 'waiting');
        CREATE TRIGGER agent_run_single_chat_route_update_guard
            BEFORE UPDATE OF invocation_kind, response_delivery, operation_policy,
                operation_policy_version, destination_conversation_id
            ON agent_run
            WHEN (OLD.invocation_kind = 'single_chat' OR NEW.invocation_kind = 'single_chat')
              AND (
                NEW.invocation_kind <> OLD.invocation_kind
                OR NEW.response_delivery <> OLD.response_delivery
                OR NEW.operation_policy <> OLD.operation_policy
                OR NEW.operation_policy_version <> OLD.operation_policy_version
                OR NEW.destination_conversation_id IS NOT OLD.destination_conversation_id
              )
            BEGIN
                SELECT RAISE(ABORT, 'agent_run output route is immutable');
            END;
        "#,
    )?;
    Ok(())
}

pub(super) fn add_migration_column_if_missing(
    transaction: &Transaction<'_>,
    table: &str,
    column: &str,
    definition: &str,
) -> Result<()> {
    if !table_columns(transaction, table)?
        .iter()
        .any(|name| name == column)
    {
        transaction.execute(&format!("ALTER TABLE {table} ADD COLUMN {definition}"), [])?;
    }
    Ok(())
}

//! Migration 238. The unreleased independent-chat schema is an upgrade source only.
use super::*;

const RUN_SCOPE: &[(&str, &str)] = &[
    ("'gather_completion', 'single_chat', 'batch')", "'gather_completion', 'single_chat', 'batch', 'chat')"),
    ("operation_policy IN ('camp_member_v1', 'single_chat_v1')", "operation_policy IN ('camp_member_v1', 'single_chat_v1', 'chat_v1')"),
    ("(invocation_kind <> 'single_chat'\n", "(invocation_kind = 'chat' AND camp_id IS NULL AND camp_turn_id IS NULL
                        AND trigger_conversation_message_id IS NOT NULL AND response_delivery = 'conversation_message'
                        AND destination_conversation_id IS NOT NULL AND destination_conversation_id = conversation_id
                        AND operation_policy = 'chat_v1' AND operation_policy_version = 1)
                    OR
                    (invocation_kind NOT IN ('single_chat', 'chat')\n"),
];
const QUEUE_SCOPE: &[(&str, &str)] = &[(
    "CHECK((state = 'published') = (published_camp_turn_id IS NOT NULL))",
    "CHECK(published_camp_turn_id IS NULL OR state = 'published')",
)];
const SCOPE_TRIGGERS: &[(&str, &str, &str)] = &[
    (
        "single_chat_pending_input_scope_insert",
        "conversation.kind = 'single_chat'",
        "(conversation.kind = 'single_chat' OR (conversation.kind = 'chat' AND EXISTS (SELECT 1 FROM chat_topic t WHERE t.conversation_id=conversation.id AND t.archived_at IS NULL AND t.deletion_operation_id IS NULL)))",
    ),
    (
        "conversation_message_single_chat_attachment_insert_guard",
        "conversation.kind = 'single_chat'",
        "conversation.kind IN ('single_chat','chat')",
    ),
    (
        "conversation_message_single_chat_attachment_update_guard",
        "conversation.kind = 'single_chat'",
        "conversation.kind IN ('single_chat','chat')",
    ),
    (
        "agent_run_single_chat_route_update_guard",
        "(OLD.invocation_kind = 'single_chat' OR NEW.invocation_kind = 'single_chat')",
        "(OLD.invocation_kind IN ('single_chat','chat') OR NEW.invocation_kind IN ('single_chat','chat'))",
    ),
];

const LEGACY_CAMP: &str = "camp_id TEXT NOT NULL REFERENCES camp(id)";
const CHAT_CAMP: &str = "camp_id TEXT REFERENCES camp(id)";
const LEGACY_KINDS: &str = "kind IN ('camp_member', 'single_chat')";
const CHAT_KINDS: &str =
    "kind IN ('camp_member', 'single_chat', 'chat') AND ((kind = 'chat') = (camp_id IS NULL))";
const LEGACY_OPEN: &str = "(kind = 'camp_member'\n                        AND ended_at IS NULL";
const CHAT_OPEN: &str =
    "(kind IN ('camp_member', 'chat')\n                        AND ended_at IS NULL";

const MANIFEST: &[(&str, &str)] = &[
    ("14, 15, 16))", "14, 15, 16, 17))"),
    ("42, 43, 44, 45))", "42, 43, 44, 45, 46))"),
    ("12, 13, 14))", "12, 13, 14, 15))"),
    (
        "(context_manifest_version = 44 AND formatter_version = 44",
        "(context_manifest_version = 46 AND formatter_version = 46 AND run_facts_schema_version = 15 AND context_delivery_profile_version = 17 AND camp_attachment_view_receipt_version IS NULL) OR (context_manifest_version = 44 AND formatter_version = 44",
    ),
];
const JOURNAL: &[(&str, &str)] = &[
    ("camp_id TEXT NOT NULL,", "camp_id TEXT, chat_id TEXT,"),
    (
        "'controlled_rebuild','camp_delete_cleanup'",
        "'controlled_rebuild','camp_delete_cleanup','chat_delete_cleanup'",
    ),
    (
        "(kind = 'camp_delete_cleanup'",
        "(kind='chat_delete_cleanup' AND camp_id IS NULL AND chat_id IS NOT NULL AND cleanup_root_relative_path IS NOT NULL AND previous_view_state IS NULL) OR (kind = 'camp_delete_cleanup' AND camp_id IS NOT NULL AND chat_id IS NULL",
    ),
    (
        "(kind <> 'camp_delete_cleanup'",
        "(kind NOT IN ('camp_delete_cleanup','chat_delete_cleanup') AND camp_id IS NOT NULL AND chat_id IS NULL",
    ),
];
const MEMBER: &[(&str, &str)] = &[
    (
        "camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,",
        "camp_id TEXT REFERENCES camp(id) ON DELETE CASCADE, conversation_id TEXT REFERENCES conversation(id) ON DELETE CASCADE,",
    ),
    (
        "created_at TEXT NOT NULL",
        "created_at TEXT NOT NULL, CHECK ((camp_id IS NULL) <> (conversation_id IS NULL))",
    ),
];

const TASK: &[(&str, &str)] = &[
    (
        "source_agent_run_id TEXT REFERENCES agent_run(id),",
        "source_agent_run_id TEXT REFERENCES agent_run(id), chat_source_deleted INTEGER NOT NULL DEFAULT 0 CHECK(chat_source_deleted IN (0,1)),",
    ),
    (
        "closed_by_agent_run_id TEXT REFERENCES agent_run(id),",
        "closed_by_agent_run_id TEXT REFERENCES agent_run(id), chat_closer_deleted INTEGER NOT NULL DEFAULT 0 CHECK(chat_closer_deleted IN (0,1)),",
    ),
    (
        "created_by_type = 'agent' AND source_agent_run_id IS NOT NULL",
        "created_by_type = 'agent' AND ((source_agent_run_id IS NOT NULL AND chat_source_deleted=0) OR (source_agent_run_id IS NULL AND chat_source_deleted=1))",
    ),
    (
        "closed_by_type = 'agent' AND closed_by_agent_run_id IS NOT NULL",
        "closed_by_type = 'agent' AND ((closed_by_agent_run_id IS NOT NULL AND chat_closer_deleted=0) OR (closed_by_agent_run_id IS NULL AND chat_closer_deleted=1))",
    ),
];

const CONTEXT_GUARD: &str = "WHEN NOT ((NEW.source_chat_input_id IS NULL AND NOT EXISTS(SELECT 1 FROM agent_run WHERE id=NEW.agent_run_id AND invocation_kind='chat')) OR
    (NEW.context_manifest_version=46 AND NEW.source_delivery_id IS NULL AND EXISTS(
        SELECT 1 FROM agent_run r JOIN chat_topic t ON t.conversation_id=r.conversation_id
        WHERE r.id=NEW.agent_run_id AND r.invocation_kind='chat' AND r.status IN ('running','waiting')
          AND r.cancel_requested_at IS NULL AND t.archived_at IS NULL AND t.deletion_operation_id IS NULL
          AND (NEW.source_chat_input_id IS NULL OR EXISTS(SELECT 1 FROM single_chat_pending_input p
              WHERE p.id=NEW.source_chat_input_id AND p.conversation_id=r.conversation_id AND p.target_run_id=r.id
                AND p.target_execution_epoch=r.execution_epoch AND p.requested_mode='steer' AND p.state='queued')))))
    OR (NEW.context_manifest_version<>46 AND NOT (";
const DELIVERY_GUARD: &str = "OR (m.source_chat_input_id IS NOT NULL AND NEW.input_kind='steer' AND NEW.input_sequence>0 AND EXISTS(
    SELECT 1 FROM single_chat_pending_input p WHERE p.id=m.source_chat_input_id AND p.target_run_id=NEW.agent_run_id
      AND p.target_execution_epoch=NEW.execution_epoch AND p.requested_mode='steer' AND p.state='queued'))
    OR (m.source_delivery_id IS NOT NULL AND NEW.input_kind='steer'";

pub(super) fn recognizes_source(connection: &Connection, schema: i64) -> rusqlite::Result<bool> {
    connection.query_row(
        "SELECT (SELECT count(*) FROM schema_migration WHERE version BETWEEN 233 AND 237)=?1-182
             AND EXISTS(SELECT 1 FROM schema_migration WHERE version=232)
             AND NOT EXISTS(SELECT 1 FROM schema_migration WHERE version>?1+50)
             AND EXISTS(SELECT 1 FROM sqlite_schema WHERE name='chat_topic')
             AND EXISTS(SELECT 1 FROM pragma_table_info('conversation') WHERE name='camp_id' AND [notnull]=0)
             AND (?1<184 OR EXISTS(SELECT 1 FROM pragma_table_info('single_chat_pending_input') WHERE name='target_execution_epoch'))
             AND (?1<185 OR EXISTS(SELECT 1 FROM pragma_table_info('context_manifest') WHERE name='source_chat_input_id'))",
        [schema],
        |row| row.get(0),
    )
}

pub(super) fn migrate(database: &mut Database) -> Result<()> {
    database
        .connection
        .execute_batch("PRAGMA foreign_keys=OFF")?;
    let result = (|| -> Result<()> {
        let tx = database
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let schema: i64 = tx.query_row(
            "SELECT projection_schema_version FROM rovai_data_contract WHERE singleton=1",
            [],
            |row| row.get(0),
        )?;
        if (183..=187).contains(&schema) {
            anyhow::ensure!(
                recognizes_source(&tx, schema)?,
                "Unrecognized independent-chat migration source"
            );
            retire_schema(&tx, schema)?;
        } else {
            anyhow::ensure!(schema == 182, "Migration 238 requires schema 182–187");
        }
        tx.execute_batch(
            "INSERT INTO schema_migration VALUES(238,datetime('now'));
             UPDATE rovai_data_contract SET projection_schema_version=188,updated_at=datetime('now') WHERE singleton=1;",
        )?;
        tx.commit()?;
        Ok(())
    })();
    let restored = database.connection.execute_batch("PRAGMA foreign_keys=ON");
    result?;
    restored?;
    Ok(())
}

fn retire_schema(tx: &Transaction<'_>, schema: i64) -> Result<()> {
    tx.execute_batch(
        "CREATE TEMP TABLE retired_conversation(id TEXT PRIMARY KEY);
         INSERT INTO retired_conversation SELECT id FROM conversation WHERE kind='chat';
         CREATE TEMP TABLE retired_run(id TEXT PRIMARY KEY);
         INSERT INTO retired_run SELECT id FROM agent_run WHERE conversation_id IN retired_conversation;",
    )?;

    let public_reference: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM task WHERE source_agent_run_id IN retired_run OR closed_by_agent_run_id IN retired_run)
             OR EXISTS(SELECT 1 FROM camp_message WHERE agent_run_id IN retired_run OR source_agent_run_id IN retired_run)
             OR EXISTS(SELECT 1 FROM memory_revision WHERE source_agent_run_id IN retired_run)
             OR EXISTS(SELECT 1 FROM hearth_review_item WHERE source_agent_run_id IN retired_run)
             OR EXISTS(SELECT 1 FROM event_log WHERE camp_id IS NOT NULL AND source_agent_run_id IN retired_run)",
        [], |row| row.get(0),
    )?;
    let detached_task: bool = schema >= 185 && tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM task WHERE chat_source_deleted=1 OR chat_closer_deleted=1)",
        [], |row| row.get(0),
    )?;
    anyhow::ensure!(
        !public_reference && !detached_task,
        "Independent-chat retirement requires manual review of existing public references"
    );

    tx.execute_batch(
        "DROP TRIGGER IF EXISTS chat_conversation_identity_immutable;
         DROP TRIGGER IF EXISTS chat_queue_scope_insert;
         DROP TRIGGER IF EXISTS chat_queue_scope_update;
         DROP TRIGGER IF EXISTS chat_run_scope_insert;
         DROP TRIGGER IF EXISTS chat_memory_revision_source;
         DROP TRIGGER IF EXISTS chat_hearth_review_item_source;
         DROP TRIGGER IF EXISTS chat_memory_access_source;
         DROP TRIGGER IF EXISTS chat_task_source_insert;
         DROP TRIGGER IF EXISTS chat_task_creator_delete;
         DROP TRIGGER IF EXISTS chat_task_closer_delete;",
    )?;
    remove_private_rows(tx, schema)?;
    restore_schema(tx, schema)?;
    tx.execute_batch(
        "DROP INDEX conversation_agent_reply_sequence;
         DROP INDEX IF EXISTS chat_active_run;
         DROP TABLE chat_topic;
         DROP TABLE retired_run;
         DROP TABLE retired_conversation;",
    )?;
    validate_migration_foreign_keys(
        tx,
        &[
            "conversation",
            "agent_run",
            "conversation_message",
            "single_chat_pending_input",
            "native_session_bootstrap_evidence",
            "action_execution",
            "context_manifest",
            "runtime_input_delivery",
            "memory_access_evidence",
            "camp_attachment_view_operation",
            "member_creation",
            "hearth_review_item",
            "memory_revision",
            "task",
        ],
    )?;
    Ok(())
}

fn remove_private_rows(tx: &Transaction<'_>, schema: i64) -> Result<()> {
    let now = chrono::Utc::now().to_rfc3339();
    for id in crate::managed_blob::run_scope_blob_references(
        tx,
        &[],
        "SELECT id FROM retired_run",
        "conversation_id IN retired_conversation",
    )? {
        crate::managed_blob::detach_gc_candidate(
            tx,
            &id,
            crate::managed_blob::GC_OWNER_EXECUTION_LIFECYCLE,
            &now,
        )?;
    }
    tx.execute_batch(
        "DELETE FROM event_log
            WHERE camp_id IS NULL AND (
                command_type LIKE 'chat.%' OR event_type LIKE 'chat.%'
                OR entity_type='chat' OR result_entity_type='chat'
                OR source_agent_run_id IN retired_run
                OR entity_id IN retired_conversation OR entity_id IN retired_run
                OR result_entity_id IN retired_conversation OR result_entity_id IN retired_run
                OR (command_type='camp.source_attachment.upload.bind' AND
                    json_extract(result_payload_json,'$.chatComposer') LIKE 'chat:%')
                OR (command_type='camp.source_attachment.upload.bind' AND
                    json_extract(result_payload_json,'$.chatComposer') LIKE 'chat-draft:%'));
         DELETE FROM memory_access_evidence WHERE native_binding_id IN (
            SELECT native_binding_id FROM conversation WHERE id IN retired_conversation
            UNION SELECT native_binding_id FROM native_session_bootstrap_evidence WHERE conversation_id IN retired_conversation
         );
         DELETE FROM pi_prompt_image_evidence WHERE runtime_input_delivery_id IN (
            SELECT id FROM runtime_input_delivery WHERE agent_run_id IN retired_run);
         DELETE FROM runtime_input_delivery WHERE agent_run_id IN retired_run;
         DELETE FROM pi_managed_input_receipt WHERE agent_run_id IN retired_run;
         DELETE FROM action_attempt WHERE action_id IN (
            SELECT id FROM action_execution WHERE agent_run_id IN retired_run);
         DELETE FROM approval WHERE action_id IN (
            SELECT id FROM action_execution WHERE agent_run_id IN retired_run);
         DELETE FROM context_additional_skills_evidence WHERE context_manifest_id IN (
            SELECT id FROM context_manifest WHERE agent_run_id IN retired_run);
         DELETE FROM context_manifest_history_camp WHERE context_manifest_id IN (
            SELECT id FROM context_manifest WHERE agent_run_id IN retired_run);
         DELETE FROM native_session_platform_skills_evidence WHERE bootstrap_evidence_id IN (
            SELECT id FROM native_session_bootstrap_evidence WHERE conversation_id IN retired_conversation);
         DELETE FROM message_attachment WHERE conversation_message_id IN (
            SELECT id FROM conversation_message WHERE conversation_id IN retired_conversation);",
    )?;
    for table in [
        "agent_run_claim_context",
        "agent_run_execution_epoch_state",
        "agent_run_execution_evidence",
        "agent_run_file_change_projection",
        "agent_run_image",
        "agent_run_input",
        "canonical_runtime_activity",
        "skill_projection_run_registration",
        "runtime_delivery_checkpoint",
        "action_execution",
        "context_manifest",
    ] {
        tx.execute(
            &format!("DELETE FROM {table} WHERE agent_run_id IN retired_run"),
            [],
        )?;
    }
    for table in [
        "single_chat_pending_input_edit_session",
        "single_chat_pending_input",
        "single_chat_composer_draft",
        "bootstrap_redelivery_requirement",
        "native_session_compaction_observer_lease",
        "native_session_resume_attempt",
        "runtime_session_context_latest",
        "native_session_bootstrap_evidence",
        "conversation_message",
        "agent_run",
    ] {
        tx.execute(
            &format!("DELETE FROM {table} WHERE conversation_id IN retired_conversation"),
            [],
        )?;
    }
    if schema >= 185 {
        tx.execute_batch(
            "DELETE FROM member_creation WHERE conversation_id IN retired_conversation;
             DELETE FROM camp_attachment_view_operation_entry WHERE operation_id IN (
                SELECT id FROM camp_attachment_view_operation WHERE kind='chat_delete_cleanup');
             DELETE FROM camp_attachment_view_operation WHERE kind='chat_delete_cleanup';",
        )?;
    }
    tx.execute(
        "DELETE FROM conversation WHERE id IN retired_conversation",
        [],
    )?;
    Ok(())
}

fn restore_schema(tx: &Transaction<'_>, schema: i64) -> Result<()> {
    if schema >= 185 {
        for (kind, name, changes) in [
            (
                "index",
                "context_manifest_initial_run",
                &[(
                    "WHERE source_delivery_id IS NULL",
                    "WHERE source_delivery_id IS NULL AND source_chat_input_id IS NULL",
                )][..],
            ),
            (
                "trigger",
                "context_manifest_source_immutable",
                &[(
                    "UPDATE OF source_delivery_id",
                    "UPDATE OF source_delivery_id, source_chat_input_id",
                )][..],
            ),
            (
                "trigger",
                "context_manifest_v40_only_insert",
                &[
                    (")) BEGIN SELECT RAISE", "))) BEGIN SELECT RAISE"),
                    ("WHEN NOT (", CONTEXT_GUARD),
                ][..],
            ),
            (
                "trigger",
                "context_manifest_quote_profile_insert",
                &[(
                    "WHEN NOT (",
                    "WHEN NOT ((NEW.context_manifest_version=46 AND NEW.context_delivery_profile_version=17) OR ",
                )][..],
            ),
            (
                "trigger",
                "runtime_input_delivery_attachment_auth_insert",
                &[("43, 44, 45)", "43, 44, 45, 46)")][..],
            ),
            (
                "trigger",
                "runtime_input_source_insert",
                &[
                    (
                        "m.source_delivery_id IS NULL AND NEW.input_kind='start'",
                        "m.source_delivery_id IS NULL AND m.source_chat_input_id IS NULL AND NEW.input_kind='start'",
                    ),
                    (
                        "OR (m.source_delivery_id IS NOT NULL AND NEW.input_kind='steer'",
                        DELIVERY_GUARD,
                    ),
                ][..],
            ),
        ] {
            restore_object(tx, kind, name, changes)?;
        }
        tx.execute_batch("DROP INDEX context_manifest_chat_input;")?;
        for (name, changes, removed) in [
            (
                "memory_access_evidence",
                &[("camp_id TEXT NOT NULL,", "camp_id TEXT,")][..],
                &[][..],
            ),
            (
                "hearth_review_item",
                &[("source_camp_id TEXT NOT NULL,", "source_camp_id TEXT,")][..],
                &[][..],
            ),
            (
                "memory_revision",
                &[(
                    "AND source_camp_id IS NOT NULL",
                    "AND (source_camp_id IS NULL OR length(source_camp_id)>0)",
                )][..],
                &[][..],
            ),
            (
                "task",
                TASK,
                &["chat_source_deleted", "chat_closer_deleted"][..],
            ),
            ("context_manifest", MANIFEST, &[][..]),
            ("camp_attachment_view_operation", JOURNAL, &["chat_id"][..]),
            ("member_creation", MEMBER, &["conversation_id"][..]),
        ] {
            restore_table(tx, name, changes, removed)?;
        }
        tx.execute_batch("ALTER TABLE context_manifest DROP COLUMN source_chat_input_id;")?;
    }
    if schema >= 184 {
        for &(name, previous, experimental) in SCOPE_TRIGGERS {
            restore_object(tx, "trigger", name, &[(previous, experimental)])?;
        }
        tx.execute_batch(
            "ALTER TABLE conversation_message DROP COLUMN chat_skills_json;
             ALTER TABLE single_chat_pending_input DROP COLUMN target_execution_epoch;
             ALTER TABLE single_chat_pending_input DROP COLUMN target_run_id;
             ALTER TABLE single_chat_pending_input DROP COLUMN requested_mode;
             ALTER TABLE single_chat_pending_input DROP COLUMN chat_skills_json;",
        )?;
        restore_table(tx, "agent_run", RUN_SCOPE, &[])?;
        restore_table(tx, "single_chat_pending_input", QUEUE_SCOPE, &[])?;
    }
    restore_table(
        tx,
        "conversation",
        &[
            (LEGACY_CAMP, CHAT_CAMP),
            (LEGACY_KINDS, CHAT_KINDS),
            (LEGACY_OPEN, CHAT_OPEN),
        ],
        &[],
    )?;
    Ok(())
}

fn prior_ddl(
    tx: &Transaction<'_>,
    kind: &str,
    name: &str,
    changes: &[(&str, &str)],
) -> Result<String> {
    let mut ddl: String = tx.query_row(
        "SELECT sql FROM sqlite_schema WHERE type=?1 AND name=?2",
        [kind, name],
        |row| row.get(0),
    )?;
    for &(previous, experimental) in changes {
        anyhow::ensure!(
            ddl.contains(experimental),
            "Unexpected {kind} {name} in migration 238"
        );
        ddl = ddl.replace(experimental, previous);
    }
    Ok(ddl)
}

fn restore_object(
    tx: &Transaction<'_>,
    kind: &str,
    name: &str,
    changes: &[(&str, &str)],
) -> Result<()> {
    let ddl = prior_ddl(tx, kind, name, changes)?;
    tx.execute_batch(&format!("DROP {kind} {name}; {ddl};"))?;
    Ok(())
}

fn restore_table(
    tx: &Transaction<'_>,
    name: &str,
    changes: &[(&str, &str)],
    removed: &[&str],
) -> Result<()> {
    let ddl = prior_ddl(tx, "table", name, changes)?;
    rebuild_table_v171(
        tx,
        name,
        &replacement_table_schema_v171(ddl, name),
        removed,
        &[],
    )
}

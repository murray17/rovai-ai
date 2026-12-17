//! Checks shared by every supported upgrade source, starting with 0.5.0.
//! Current stores take the short startup path in db.rs.
use super::*;

pub(super) fn matches(c: &Connection) -> rusqlite::Result<bool> {
    Ok(core_tables_match(c)?
        && frozen_context_matches(c)?
        && task_settings_match(c)?
        && single_chat_matches(c)
        && teams_match(c)
        && notifications_match(c)
        && runtime_catalog_schema_contains(c, "'minimax-code-cli'", "'minimax'")?
        && shared_tables_match(c)?
        && live_directory_matches(c)?
        && execution_matches(c)?)
}

fn schema(c: &Connection, kind: &str, name: &str) -> rusqlite::Result<String> {
    c.query_row(
        "SELECT sql FROM sqlite_schema WHERE type=?1 AND name=?2",
        params![kind, name],
        |r| r.get(0),
    )
}

// Kept nullable for historical readers. New snapshots store the final input and
// the material actually used for delivery, not copies proving its construction.
const RETIRED_CONTEXT_COLUMNS: &[&str] = &[
    "context_delivery_profile_json",
    "context_delivery_profile_digest",
    "shared_message_evidence_digest",
    "run_fact_payload_json",
    "run_fact_digest",
    "attachment_digest",
    "skill_exposure_digest",
    "current_input_skill_resolution_digest",
    "mcp_exposure_digest",
    "mcp_projection_digest",
    "self_active_task_evidence_json",
    "self_active_task_evidence_digest",
    "a2a_guidance_evidence_json",
    "a2a_guidance_evidence_digest",
    "rendered_payload_digest",
];

fn core_tables_match(connection: &Connection) -> rusqlite::Result<bool> {
    // Preparing these queries checks the structures Core actually needs without
    // binding admission to a spelling of CREATE TABLE or to optional Usage data.
    for query in [
        "SELECT id,version FROM camp LIMIT 0",
        "SELECT id FROM agent_profile LIMIT 0",
        "SELECT id FROM message_delivery LIMIT 0",
        "SELECT id FROM task LIMIT 0",
        "SELECT id FROM mission LIMIT 0",
        "SELECT id,camp_id,agent_id,native_session_id,native_binding_id,native_binding_generation FROM conversation LIMIT 0",
        "SELECT id,status,execution_epoch,camp_id,conversation_id,cancel_requested_at,cancel_acknowledged_at FROM agent_run LIMIT 0",
        "SELECT id,camp_id,sequence,body FROM camp_message LIMIT 0",
        "SELECT event_id,event_type,command_id,command_type,result_status,result_code,result_payload_json,actor_type,actor_id,camp_id,source_agent_run_id FROM event_log LIMIT 0",
        "SELECT id,agent_run_id,rendered_payload_blob_id,bootstrap_evidence_id,collaboration_state_digest FROM context_manifest LIMIT 0",
        "SELECT id,status,agent_run_id,context_manifest_id,accepted_at FROM runtime_input_delivery LIMIT 0",
        "SELECT id,sha256,storage_relative_path FROM managed_blob LIMIT 0",
        "SELECT client_id,owner_id,proof_digest FROM web_editor_identity LIMIT 0",
    ] {
        if connection.prepare(query).is_err() {
            return Ok(false);
        }
    }
    if !run_bootstrap_schema_matches(connection)? {
        return Ok(false);
    }
    connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_index_list('event_log') AS indexes
            WHERE indexes.[unique]=1
              AND (SELECT count(*) FROM pragma_index_info(indexes.name))=1
              AND EXISTS(SELECT 1 FROM pragma_index_info(indexes.name) WHERE name='command_id'))",
        [],
        |row| row.get(0),
    )
}

pub(super) fn frozen_context_matches(connection: &Connection) -> rusqlite::Result<bool> {
    if connection
        .prepare("SELECT command_client_id FROM event_log LIMIT 0")
        .is_err()
    {
        return Ok(false);
    }
    for column in RETIRED_CONTEXT_COLUMNS {
        let nullable: bool = connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM pragma_table_info('context_manifest') WHERE name=?1 AND [notnull]=0)",
            [column], |row| row.get(0),
        )?;
        if !nullable {
            return Ok(false);
        }
    }
    Ok(true)
}

pub(super) fn task_settings_match(c: &Connection) -> rusqlite::Result<bool> {
    Ok(steer::retained_schema_matches(c)
        && table_columns(c, "task_preference")
            .is_ok_and(|columns| columns == ["singleton", "enabled", "heads_up_after_sequence"])
        && schema(c, "trigger", "context_manifest_v40_only_insert")
            .is_ok_and(|sql| sql.contains("NEW.context_manifest_version = 40"))
        && schema(c, "trigger", "agent_run_input_v40_only_insert").is_ok_and(|sql| {
            [
                "IS NOT 40",
                "IS NOT 43",
                "IS NOT 45",
                "IS NOT 48",
                "IS NOT 49",
                "IS NOT 50",
                "IS NOT 51",
                "IS NOT 53",
            ]
            .iter()
            .any(|version| sql.contains(version))
        }))
}

fn single_chat_matches(c: &Connection) -> bool {
    const FACT42: &str = "(context_manifest_version = 42 AND formatter_version = 42 AND run_facts_schema_version = 13 AND";
    const ADMISSION: &str = "(NEW.source_delivery_id IS NULL AND NEW.context_manifest_version = 42 AND NEW.formatter_version = 42 AND NEW.run_facts_schema_version = 13 AND NEW.context_delivery_profile_version = 16 AND EXISTS(SELECT 1 FROM agent_run r WHERE r.id=NEW.agent_run_id AND r.invocation_kind<>'batch')) OR ";
    const PROFILE: &str =
        "(NEW.context_manifest_version=42 AND NEW.context_delivery_profile_version=16) OR ";
    schema(c, "table", "context_manifest").is_ok_and(|sql| sql.contains(FACT42))
        && schema(c, "trigger", "context_manifest_v40_only_insert")
            .is_ok_and(|sql| sql.contains(ADMISSION))
        && schema(c, "trigger", "context_manifest_quote_profile_insert")
            .is_ok_and(|sql| sql.contains(PROFILE))
}

fn teams_match(c: &Connection) -> bool {
    const CONTRACT6: &str = "(contract_version IN ('native_session_bootstrap_v3', 'native_session_bootstrap_v4', 'native_session_bootstrap_v5') OR contract_version = 'native_session_bootstrap_v6')";
    const FORMAT6: &str =
        "(bootstrap_formatter_version IN (3, 4, 5) OR bootstrap_formatter_version = 6)";
    const GUARD: &str = "native_session_bootstrap_evidence_v5_only_insert";
    schema(c, "table", "team").is_ok_and(|s| s.contains("CHECK(version >= 1)") && s.contains("json_valid(roster_json)") && s.contains("CHECK(length(guidance)<=10000)"))
        && schema(c, "table", "creation_preferences").is_ok_and(|s| s.contains("json_valid(state_json)"))
        && schema(c, "table", "thread_team_bootstrap").is_ok_and(|s| s.contains("REFERENCES camp(id) ON DELETE CASCADE") && s.contains("CHECK(length(guidance) BETWEEN 1 AND 10000)"))
        && schema(c, "trigger", "thread_team_bootstrap_immutable").is_ok_and(|s| s.contains("RAISE(ABORT"))
        && schema(c, "table", "native_session_bootstrap_evidence").is_ok_and(|s| s.contains(CONTRACT6) && s.contains(FORMAT6))
        && schema(c, "trigger", GUARD).is_ok_and(|s| s.contains("NEW.contract_version = 'native_session_bootstrap_v6' AND NEW.bootstrap_formatter_version = 6"))
}

fn notifications_match(c: &Connection) -> bool {
    schema(c, "table", "notification_occurrence")
        .is_ok_and(|sql| sql.contains("interruption_kind") && sql.contains("'run_stopped'"))
        && schema(c, "index", "notification_interruption_thread_idx").is_ok()
        && [
            "notification_agent_run_terminal_insert",
            "notification_agent_run_terminal_update",
            "notification_single_chat_failure",
        ]
        .iter()
        .all(|name| {
            schema(c, "trigger", name).is_ok_and(|sql| {
                sql.contains("interruption_kind")
                    && !sql.contains("THEN 'user_stop'")
                    && (*name == "notification_agent_run_terminal_insert"
                        || sql.contains("OLD.status NOT IN"))
            })
        })
}

fn shared_tables_match(c: &Connection) -> rusqlite::Result<bool> {
    const OBJECTS: &[(&str, &str)] = &[
        (
            "runtime_common_environment",
            "CREATE TABLE runtime_common_environment (
        runtime_kind TEXT NOT NULL,
        revision INTEGER NOT NULL CHECK(revision>0),
        ciphertext BLOB NOT NULL,
        PRIMARY KEY(runtime_kind,revision)
    )",
        ),
        (
            "member_environment_inheritance",
            "CREATE TABLE member_environment_inheritance (
        member_id TEXT NOT NULL,
        runtime_kind TEXT NOT NULL,
        revision INTEGER NOT NULL,
        inherit_common INTEGER NOT NULL CHECK(inherit_common IN (0,1)),
        PRIMARY KEY(member_id,runtime_kind,revision),
        FOREIGN KEY(member_id,runtime_kind,revision)
            REFERENCES member_runtime_environment(member_id,runtime_kind,revision)
    )",
        ),
        (
            "web_pasted_text_attachment",
            "CREATE TABLE web_pasted_text_attachment (
    attachment_id TEXT PRIMARY KEY,
    camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
    client_id TEXT NOT NULL REFERENCES web_editor_identity(client_id),
    source_path TEXT NOT NULL UNIQUE,
    entered_send_flow INTEGER NOT NULL DEFAULT 0 CHECK(entered_send_flow IN (0,1))
)",
        ),
    ];
    let compact = |s: &str| s.split_whitespace().collect::<String>();
    for (name, expected) in OBJECTS {
        let actual = schema(c, "table", name).optional()?;
        if actual.as_deref().map(compact) != Some(compact(expected)) {
            return Ok(false);
        }
    }
    Ok(true)
}

fn live_directory_matches(connection: &Connection) -> rusqlite::Result<bool> {
    connection.query_row("SELECT EXISTS(SELECT 1 FROM pragma_table_info('context_manifest')
        WHERE name='live_history_directory' AND type='INTEGER')
        AND (SELECT count(*) FROM pragma_table_info('camp') WHERE name IN ('history_activity_at','history_activity_message_id','history_activity_initialized'))=3
        AND (SELECT count(*) FROM sqlite_master WHERE name IN ('camp_history_uninitialized_idx','camp_history_directory_idx','camp_message_history_activity_idx','camp_history_new','camp_history_publication','camp_history_sequence','camp_history_visibility','camp_history_message_delete','camp_history_publication_delete'))=9
        AND (SELECT count(*) FROM sqlite_master WHERE type='trigger' AND name IN (
            'context_directory_mode_insert','context_directory_mode_immutable','context_live_directory_no_snapshot'))=3",
        [], |row| row.get(0))
}

fn execution_matches(c: &Connection) -> rusqlite::Result<bool> {
    let storage: bool = c.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('agent_run_execution_evidence')
            WHERE name='storage_version' AND type='INTEGER')
        AND EXISTS(SELECT 1 FROM pragma_table_info('agent_run_execution_evidence')
            WHERE name='result_digest' AND type='TEXT' AND [notnull]=0)
        AND (SELECT count(*) FROM pragma_table_info('agent_run_execution_evidence')
            WHERE name IN ('activity_meta_json','activity_started_at','activity_terminal_at'))=3
        AND EXISTS(SELECT 1 FROM sqlite_schema WHERE type='trigger'
            AND name='execution_evidence_storage_version_immutable')
        AND EXISTS(SELECT 1 FROM sqlite_schema WHERE type='table' AND name='managed_blob'
            AND instr(sql, '''camp_deletion''') > 0)",
        [],
        |r| r.get(0),
    )?;
    if !storage {
        return Ok(false);
    }
    let definitions = c.query_row(
        "SELECT (SELECT sql FROM sqlite_master WHERE type='view' AND name='execution_activity'),
            (SELECT sql FROM sqlite_master WHERE type='trigger' AND name='execution_evidence_storage_version_insert'),
            (SELECT sql FROM sqlite_master WHERE type='trigger' AND name='execution_activity_no_copy')",
        [],
        |r| Ok((r.get::<_, Option<String>>(0)?, r.get::<_, Option<String>>(1)?, r.get::<_, Option<String>>(2)?)),
    )?;
    let (Some(view), Some(insert), Some(no_copy)) = definitions else {
        return Ok(false);
    };
    let normalize = |sql: &str| {
        sql.chars()
            .filter(|c| !c.is_ascii_whitespace())
            .collect::<String>()
            .to_ascii_lowercase()
    };
    let view = normalize(&view);
    let insert = normalize(&insert);
    let no_copy = normalize(&no_copy);
    Ok(view.contains("fromagent_run_execution_evidencewherestorage_versionin(3,4)andactivity_meta_jsonisnotnull")
        && insert.contains("whennew.storage_versionnotin(1,2,3,4)or(")
        && insert.contains("new.storage_version>=2and(new.operation_idisnullornew.input_preview_jsonisnullornew.payload_preview_json<>'{}'))beginselectraise(abort,'invalidoperationstorageformat');end")
        && no_copy.contains("whenexists(select1fromagent_run_execution_evidencewhereagent_run_id=new.agent_run_idandexecution_epoch=new.execution_epochandoperation_id=new.operation_idandstorage_versionin(3,4))beginselectraise(abort,'unifiedoperationcannothaveanactivitycopy');end"))
}

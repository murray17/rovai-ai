//! Navigation reads saved Camp facts. Historical events are used only by migration v175.
use super::*;

pub(super) const GROUP_KEY: &str = "CASE WHEN camp.project_binding_kind = 'directory' THEN 'directory:' || camp.project_path ELSE 'quick-chat' END";
pub(super) const CLIENT_VISIBLE: &str = r#"
    camp.deletion_operation_id IS NULL
    AND (camp.activation_state = 'active'
      OR EXISTS(SELECT 1 FROM pending_camp_draft_presence d WHERE d.camp_id = camp.id AND d.client_id = ?1)
      OR EXISTS(SELECT 1 FROM camp_composer_draft d WHERE d.camp_id = camp.id AND d.client_id = ?1
                AND (length(trim(d.body)) > 0 OR d.source_attachments_json <> '[]'))
      OR EXISTS(SELECT 1 FROM prepared_attachment WHERE camp_id = camp.id AND client_id = ?1))
"#;
pub(super) const LISTED: &str = "camp.activation_state = 'active' AND camp.archived_at IS NULL";
const ORDINARY_THREAD: &str = "NOT EXISTS(SELECT 1 FROM mission WHERE mission.camp_id = camp.id)";
pub(super) const ORDER: &str = "COALESCE(camp.navigation_activity_at, camp.created_at) DESC, camp.navigation_activity_sequence DESC, camp.id";

fn load_rows(
    tx: &Transaction<'_>,
    client: &crate::draft_client::DraftClient,
    predicate: &str,
    selection: &str,
    offset: usize,
    limit: usize,
) -> Result<Vec<NavigationThreadItem>> {
    let sql = format!(
        r#"
        SELECT camp.id, camp.title, camp.project_binding_kind, camp.project_path,
            lead.id, lead.display_name, camp.navigation_activity_sequence,
            COALESCE(camp.navigation_activity_at, camp.created_at), camp.navigation_completion_sequence,
            COALESCE(v.last_seen_global_sequence, 0),
            (EXISTS(SELECT 1 FROM agent_run r WHERE r.camp_id = camp.id AND r.status IN ('queued', 'running', 'waiting'))
             OR EXISTS(SELECT 1 FROM camp_turn t CROSS JOIN agent_run r INDEXED BY agent_run_navigation_legacy_active_idx ON r.camp_turn_id = t.id
                       WHERE t.camp_id = camp.id AND r.camp_id IS NULL AND r.status IN ('queued', 'running', 'waiting'))),
            camp.version, camp.activation_state, channel.provider, channel.conversation_kind,
            camp.archived_at
        FROM camp
        LEFT JOIN agent_profile lead ON lead.id = camp.default_lead_agent_id
        LEFT JOIN camp_view_state v ON v.camp_id = camp.id
        LEFT JOIN channel_conversation_binding binding ON binding.camp_id = camp.id
        LEFT JOIN channel_conversation channel ON channel.id = binding.channel_conversation_id
        WHERE {predicate} AND {CLIENT_VISIBLE} AND {ORDINARY_THREAD}
        ORDER BY {ORDER} LIMIT ?3 OFFSET ?4
    "#
    );
    let mut statement = tx.prepare(&sql)?;
    let rows = statement.query_map(
        params![
            client.id(),
            selection,
            limit.min(i64::MAX as usize) as i64,
            offset.min(i64::MAX as usize) as i64
        ],
        |row| {
            let lead_id: Option<String> = row.get(4)?;
            let completion: i64 = row.get(8)?;
            let seen: i64 = row.get(9)?;
            let loading: bool = row.get(10)?;
            Ok(NavigationThreadItem {
                id: row.get(0)?,
                title: row.get(1)?,
                channel_source: camp_channel_source_from_row(row, 13)?,
                activation_state: row.get(12)?,
                project_binding_kind: row.get(2)?,
                project_path: row.get(3)?,
                default_lead: lead_id.map(|agent_id| NavigationLeadSummary {
                    agent_id,
                    display_name: row
                        .get::<_, Option<String>>(5)
                        .ok()
                        .flatten()
                        .unwrap_or_default(),
                }),
                marker: if loading {
                    "loading"
                } else if completion > seen {
                    "unread_completed"
                } else {
                    "none"
                }
                .into(),
                last_activity_at: row.get(7)?,
                last_activity_global_sequence: row.get(6)?,
                latest_completion_global_sequence: completion,
                last_seen_global_sequence: seen,
                version: row.get(11)?,
                archived_at: row.get(15)?,
            })
        },
    )?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

pub(super) fn load_navigation_rows(
    tx: &Transaction<'_>,
    client: &crate::draft_client::DraftClient,
    ids: &[String],
) -> Result<Vec<NavigationThreadItem>> {
    load_rows(
        tx,
        client,
        "camp.id IN (SELECT value FROM json_each(?2))",
        &serde_json::to_string(ids)?,
        0,
        ids.len(),
    )
}

pub(super) fn navigation_group_count(
    tx: &Transaction<'_>,
    client: &crate::draft_client::DraftClient,
    key: &str,
) -> Result<usize> {
    Ok(tx.query_row(
        &format!("SELECT COUNT(*) FROM camp WHERE {GROUP_KEY} = ?2 AND {LISTED} AND {CLIENT_VISIBLE} AND {ORDINARY_THREAD}"),
        params![client.id(), key],
        |row| row.get::<_, i64>(0),
    )? as usize)
}

pub(super) fn load_navigation_group(
    tx: &Transaction<'_>,
    client: &crate::draft_client::DraftClient,
    key: &str,
    offset: usize,
    limit: usize,
) -> Result<Vec<NavigationThreadItem>> {
    load_rows(
        tx,
        client,
        &format!("{GROUP_KEY} = ?2 AND {LISTED}"),
        key,
        offset,
        limit,
    )
}

pub(super) fn load_navigation_groups(
    tx: &Transaction<'_>,
    client: &crate::draft_client::DraftClient,
    limits: &BTreeMap<String, usize>,
    keys: Option<&[String]>,
) -> Result<(NavigationThreadGroup, Vec<ProjectNavigationGroup>)> {
    // Seek by group on scoped reads. The activation index scans every active thread.
    let (source, filter) = if keys.is_some() {
        (
            "camp INDEXED BY camp_navigation_window_idx",
            format!("{GROUP_KEY} IN (SELECT value FROM json_each(?2))"),
        )
    } else {
        ("camp", "?2 IS NULL".into())
    };
    let visible = format!("{filter} AND {LISTED} AND {CLIENT_VISIBLE} AND {ORDINARY_THREAD}");
    // An all-groups read starts with the partial active-run indexes. For a scoped
    // read, seek into those indexes from the requested Camp/Turn IDs instead.
    let (direct_runs, legacy_runs) = if keys.is_some() {
        (
            "eligible e CROSS JOIN agent_run r INDEXED BY agent_run_navigation_active_idx ON r.camp_id = e.id",
            "eligible e CROSS JOIN camp_turn t ON t.camp_id = e.id CROSS JOIN agent_run r INDEXED BY agent_run_navigation_legacy_active_idx ON r.camp_turn_id = t.id",
        )
    } else {
        (
            "agent_run r INDEXED BY agent_run_navigation_active_idx CROSS JOIN eligible e ON e.id = r.camp_id",
            "agent_run r INDEXED BY agent_run_navigation_legacy_active_idx CROSS JOIN camp_turn t ON t.id = r.camp_turn_id CROSS JOIN eligible e ON e.id = t.camp_id",
        )
    };
    let mut statement = tx.prepare(&format!(r#"
        WITH eligible AS NOT MATERIALIZED (
            SELECT camp.id, {GROUP_KEY} AS group_key, camp.navigation_completion_sequence AS completion
            FROM {source} WHERE {visible}
        ), totals AS (
            SELECT e.group_key, COUNT(*) AS total, SUM(e.completion > COALESCE(v.last_seen_global_sequence, 0)) AS unread
            FROM eligible e LEFT JOIN camp_view_state v ON v.camp_id = e.id GROUP BY e.group_key
        ), active_threads AS (
            SELECT e.group_key, e.id AS thread_id FROM {direct_runs}
            WHERE r.status IN ('queued', 'running', 'waiting')
            UNION ALL
            SELECT e.group_key, e.id FROM {legacy_runs}
            WHERE r.camp_id IS NULL AND r.status IN ('queued', 'running', 'waiting')
        ), running AS (
            SELECT group_key, COUNT(DISTINCT thread_id) AS count FROM active_threads GROUP BY group_key
        )
        SELECT totals.group_key, totals.total, totals.unread, COALESCE(running.count, 0)
        FROM totals LEFT JOIN running USING (group_key)
    "#))?;
    let groups = statement
        .query_map(
            params![client.id(), keys.map(serde_json::to_string).transpose()?],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, i64>(1)? as usize,
                    row.get::<_, i64>(2)? as usize,
                    row.get::<_, i64>(3)? as usize,
                ))
            },
        )?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut quick_chat = NavigationThreadGroup {
        total_count: 0,
        unread_thread_count: 0,
        running_thread_count: 0,
        recent_camps: vec![],
    };
    let mut projects = vec![];
    for (key, total_count, unread_thread_count, running_thread_count) in groups {
        let limit = limits
            .get(&key)
            .copied()
            .unwrap_or(NAVIGATION_RECENT_CAMP_LIMIT)
            .max(NAVIGATION_RECENT_CAMP_LIMIT);
        let camps = load_navigation_group(tx, client, &key, 0, limit)?;
        if key == "quick-chat" {
            quick_chat = NavigationThreadGroup {
                total_count,
                unread_thread_count,
                running_thread_count,
                recent_camps: camps,
            };
        } else if let Some(first) = camps.first() {
            projects.push(ProjectNavigationGroup {
                project_key: key,
                name: project_display_name(&first.project_path),
                project_path: first.project_path.clone(),
                last_activity_at: first.last_activity_at.clone(),
                last_activity_global_sequence: first.last_activity_global_sequence,
                total_count,
                unread_thread_count,
                running_thread_count,
                recent_camps: camps,
            });
        }
    }
    projects.sort_by(|a, b| {
        b.last_activity_at
            .cmp(&a.last_activity_at)
            .then_with(|| {
                b.last_activity_global_sequence
                    .cmp(&a.last_activity_global_sequence)
            })
            .then_with(|| a.project_key.cmp(&b.project_key))
    });
    Ok((quick_chat, projects))
}

pub(super) fn navigation_camp_group_keys(
    tx: &Transaction<'_>,
    ids: &[String],
) -> Result<Vec<String>> {
    let mut statement = tx.prepare(&format!(
        "SELECT DISTINCT {GROUP_KEY} FROM camp WHERE camp.id IN (SELECT value FROM json_each(?1))"
    ))?;
    Ok(statement
        .query_map([serde_json::to_string(ids)?], |row| row.get(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?)
}

#[cfg(all(test, feature = "extended-tests"))]
mod tests {
    use super::*;
    use rusqlite::hooks::{AuthAction, AuthContext, Authorization};
    use std::sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    };

    fn seed_runs(conn: &Connection, camp: &str, count: i64) {
        conn.execute(
            "INSERT INTO conversation(id,camp_id,agent_id,created_at,updated_at)
            SELECT ?1||'-'||ROW_NUMBER() OVER (ORDER BY id),?1,id,'2026-01-01','2026-01-01'
            FROM agent_profile ORDER BY id LIMIT ?2",
            params![camp, count],
        )
        .unwrap();
        conn.execute("INSERT INTO camp_message(id,camp_id,sequence,author_type,author_id,body,structured_content_json,content_digest,address_mode,addressed_agent_ids_json,created_at,updated_at)
            VALUES(?1,?1,1,'user','local_user','request',json_array(json_object('kind','text','text','request')),'test','default','[]','2026-01-01','2026-01-01')", [camp]).unwrap();
        conn.execute(
            "INSERT INTO camp_turn(id,camp_id,trigger_type,trigger_id,status,created_at,updated_at)
            VALUES(?1,?1,'camp_message',?1,'running','2026-01-01','2026-01-01')",
            [camp],
        )
        .unwrap();
        // Odd runs use the legacy Turn link, even runs carry the Camp directly.
        conn.execute("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<?2)
            INSERT INTO agent_run(id,conversation_id,initial_camp_context_through_sequence,initial_conversation_context_through_sequence,
                responsibility_key,start_reason,purpose,completion_role,effective_config_json,status,idempotency_key,created_at,updated_at,
                invocation_kind,camp_id,camp_turn_id,anchor_message_id,current_public_tail_sequence)
            SELECT ?1||'-'||i,?1||'-'||i,1,0,i,'initial','test','required','{}','running',i,'2026-01-01','2026-01-01',
                CASE WHEN i%2=0 THEN 'batch' ELSE 'direct' END, CASE WHEN i%2=0 THEN ?1 END,
                CASE WHEN i%2=1 THEN ?1 END, CASE WHEN i%2=0 THEN ?1 END, CASE WHEN i%2=0 THEN 1 END FROM n",
            params![camp, count]).unwrap();
    }

    fn metered(database: &mut Database, row_only: bool) -> usize {
        database
            .connection()
            .authorizer(Some(|context: AuthContext<'_>| match context.action {
                AuthAction::Read {
                    table_name: "event_log",
                    ..
                } => Authorization::Deny,
                _ => Authorization::Allow,
            }))
            .unwrap();
        let steps = Arc::new(AtomicUsize::new(0));
        let counter = Arc::clone(&steps);
        database
            .connection()
            .progress_handler(
                1,
                Some(move || {
                    counter.fetch_add(1, Ordering::Relaxed);
                    false
                }),
            )
            .unwrap();
        if row_only {
            let rows = ReadModelService
                .navigation_camps(
                    database,
                    &["local-1".into()],
                    &crate::draft_client::DraftClient::default(),
                )
                .unwrap();
            assert_eq!(rows.camps.len(), 1);
        } else {
            let window = ReadModelService
                .navigation_snapshot_for_groups(
                    database,
                    &BTreeMap::new(),
                    Some(&["directory:/local".into()]),
                    &crate::draft_client::DraftClient::default(),
                )
                .unwrap();
            assert_eq!(window.projects.len(), 1);
            assert_eq!(window.projects[0].total_count, 20);
            assert_eq!(window.projects[0].running_thread_count, 2);
            assert_eq!(window.projects[0].unread_thread_count, 1);
            let both = window.projects[0]
                .recent_camps
                .iter()
                .find(|row| row.id == "local-1")
                .unwrap();
            assert_eq!(both.marker, "loading");
            assert!(both.latest_completion_global_sequence > both.last_seen_global_sequence);
            assert_eq!(window.projects[0].recent_camps.len(), 5);
            assert_eq!(window.quick_chat.total_count, 0);
        }
        database
            .connection()
            .progress_handler(0, None::<fn() -> bool>)
            .unwrap();
        database
            .connection()
            .authorizer(None::<fn(AuthContext<'_>) -> Authorization>)
            .unwrap();
        steps.load(Ordering::Relaxed)
    }

    // The new read scopes own this cost boundary: CampOpen's volume test cannot
    // detect accidentally materializing other groups or re-aggregating navigation.
    #[test]
    fn navigation_reads_no_history_and_scoped_work_does_not_grow_with_other_groups() {
        let directory =
            std::env::temp_dir().join(format!("rovai-navigation-volume-{}", uuid::Uuid::new_v4()));
        let mut database = crate::test_support::fresh_schema_database_at(&directory);
        database
            .connection()
            .execute_batch(
                "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<22)
            INSERT INTO camp(id,title,project_binding_kind,project_path,created_at,updated_at)
            SELECT 'local-'||i,'local','directory','/local','2026-01-01','2026-01-01' FROM n;
            UPDATE camp SET navigation_completion_sequence=1 WHERE id IN ('local-1','local-3','local-21','local-22');
            INSERT INTO camp_view_state(camp_id,last_seen_global_sequence,updated_at) VALUES('local-3',1,'2026-01-01');",
            )
            .unwrap();
        for (id, runs) in [
            ("local-1", 2),
            ("local-2", 1),
            ("local-21", 1),
            ("local-22", 2),
        ] {
            seed_runs(database.connection(), id, runs);
        }
        database
            .connection()
            .execute_batch(
                "UPDATE camp SET archived_at='2026-01-02' WHERE id='local-21';
            UPDATE camp SET deletion_operation_id='deleting' WHERE id='local-22'",
            )
            .unwrap();
        let baseline = [metered(&mut database, true), metered(&mut database, false)];
        database
            .connection()
            .execute_batch(
                "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<2000)
            INSERT INTO camp(id,title,project_binding_kind,project_path,created_at,updated_at)
            SELECT 'other-'||i,'other','directory','/other','2026-01-01','2026-01-01' FROM n;
            WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<50000)
            INSERT INTO event_log(event_type,camp_id,payload_json,created_at)
            SELECT 'agent_run.succeeded','other-1','{}','2026-02-01' FROM n;",
            )
            .unwrap();
        let tx = database.connection_mut().transaction().unwrap();
        for i in 1..=500 {
            seed_runs(&tx, &format!("other-{i}"), 2);
        }
        tx.commit().unwrap();
        let scaled = [metered(&mut database, true), metered(&mut database, false)];
        assert_eq!(baseline[0], scaled[0]);
        // A following group can add a terminating comparison to each index range.
        assert!(
            scaled[1] <= baseline[1] + 8,
            "scoped work grew: {baseline:?} -> {scaled:?}"
        );
        eprintln!(
            "navigation_scope_scale visible_rows=2020 other_active_runs=1000 events=50000 row_vm_steps={} group_vm_steps={}",
            scaled[0], scaled[1]
        );
        database
            .connection()
            .authorizer(Some(|context: AuthContext<'_>| match context.action {
                AuthAction::Read {
                    table_name: "event_log",
                    ..
                } => Authorization::Deny,
                _ => Authorization::Allow,
            }))
            .unwrap();
        let snapshot = ReadModelService.navigation_snapshot(&mut database).unwrap();
        assert_eq!(snapshot.projects.len(), 2);
        let page = ReadModelService
            .navigation_group_camps(&mut database, Some("/local"), 5, 10)
            .unwrap();
        assert_eq!(page.camps.len(), 10);
        let acknowledgement = ReadModelService
            .acknowledge_camp_viewed(&mut database, "local-1", snapshot.through_global_sequence)
            .unwrap();
        assert!(acknowledgement.changed);
        let repeat = ReadModelService
            .acknowledge_camp_viewed(&mut database, "local-1", snapshot.through_global_sequence)
            .unwrap();
        assert!(!repeat.changed);
        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }
}

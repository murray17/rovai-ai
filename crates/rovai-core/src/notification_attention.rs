//! Sparse navigation facts. No read cursor or preference participates in this projection.
use super::*;
use crate::native_interaction::{NativeInteractionView, notification_source};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NotificationThreadAttention {
    pub thread_id: String,
    pub group_key: Option<String>,
    pub mission_id: Option<String>,
    pub pending_approval: bool,
    pub pending_question: bool,
    pub unread_failure: bool,
    pub unread_single_chat: Option<NotificationSingleChatSource>,
}

// Both projections bind the final message to the original private destination,
// run and author. Never substitute the latest conversation with the same agent.
const PRIVATE_REPLY: &str = "
    JOIN agent_run r ON r.id=occurrence.agent_run_id AND r.invocation_kind='single_chat'
    JOIN conversation c ON c.id=r.destination_conversation_id AND c.id=r.conversation_id
      AND c.camp_id=occurrence.camp_id AND c.kind='single_chat' AND c.ended_at IS NULL
    JOIN conversation_message m ON m.id=occurrence.source_id AND m.id=r.final_conversation_message_id
      AND m.agent_run_id=r.id AND m.source_agent_run_id=r.id AND m.conversation_id=c.id
      AND m.author_type='agent' AND m.author_id=c.agent_id
    JOIN camp_member member ON member.camp_id=c.camp_id AND member.agent_id=c.agent_id
      AND member.status='active' AND member.leave_requested_at IS NULL
    JOIN agent_profile profile ON profile.id=c.agent_id AND profile.profile_status='present'";

pub(super) fn single_chat_preview(
    connection: &rusqlite::Connection,
    occurrence_id: &str,
    target: Option<&NotificationSingleChatSource>,
) -> Result<Option<NotificationPreview>> {
    let Some(target) = target else {
        return Ok(None);
    };
    let message = connection
        .query_row(
            &format!(
                "SELECT m.id, m.body FROM notification_occurrence occurrence {PRIVATE_REPLY}
            WHERE occurrence.id=?1 AND c.id=?2 AND r.id=?3 AND c.agent_id=?4"
            ),
            params![
                occurrence_id,
                target.conversation_id,
                target.agent_run_id,
                target.agent_id
            ],
            |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)),
        )
        .optional()?;
    Ok(message
        .filter(|(_, body)| !body.trim().is_empty())
        .map(|(message_id, body)| NotificationPreview {
            message_id,
            author_display_name: Some(target.agent_display_name.clone()),
            summary: bounded_message_summary(&body),
        }))
}

// Migration 249 needs the same eligible occurrences as the sidebar, before
// per-thread aggregation, latest-reply selection and the display limit.
fn sidebar_sources() -> String {
    // Restrict occurrence reads by active Thread, then Episode. Rank only live
    // sources so a cleared or ended reply cannot hide an older unread reply.
    let available = interruptions::AVAILABLE_SOURCE;
    format!(
        r#"
    WITH active AS MATERIALIZED (
        SELECT camp.id, mission.id AS mission_id,
          CASE WHEN mission.id IS NULL AND camp.project_binding_kind='directory'
            THEN 'directory:' || camp.project_path END AS group_key
        FROM camp LEFT JOIN mission ON mission.camp_id=camp.id
        WHERE camp.activation_state='active' AND camp.archived_at IS NULL
          AND camp.deletion_operation_id IS NULL
    ), unread AS (
        SELECT occurrence.id, occurrence.camp_id, occurrence.semantic,
          occurrence.admitted_change_sequence AS seq, occurrence.occurred_at AS moment
        FROM active
        CROSS JOIN notification_episode AS e INDEXED BY notification_episode_camp_idx
          ON e.camp_id=active.id
        JOIN notification_episode_disposition ed ON ed.episode_id=e.id
        CROSS JOIN notification_occurrence AS occurrence INDEXED BY notification_occurrence_episode_idx
          ON occurrence.episode_id=e.id
          AND occurrence.admitted_attention_revision>ed.cleared_through_attention_revision
        JOIN notification_occurrence_disposition d ON d.occurrence_id=occurrence.id
        WHERE occurrence.recipient_user_id=?1 AND d.acknowledged_at IS NULL AND d.resolved_at IS NULL
          AND occurrence.interruption_kind IS NULL
          AND occurrence.semantic IN ('turn_failed','turn_incomplete','single_chat_reply')
          AND ({available} OR (occurrence.source_type='camp_turn' AND EXISTS (
            SELECT 1 FROM camp_turn t WHERE t.id=occurrence.camp_turn_id AND t.camp_id=active.id)))
    ), replies AS (
        SELECT u.id, u.camp_id, u.seq, u.moment, c.id AS conversation_id, c.agent_id, profile.display_name, r.id AS run_id
        FROM unread u JOIN notification_occurrence occurrence ON occurrence.id=u.id
        {PRIVATE_REPLY} WHERE u.semantic='single_chat_reply'
    )"#
    )
}

pub(crate) fn acknowledge_pre_sidebar_sources(tx: &Transaction<'_>) -> Result<()> {
    // Receipt 248 is when this store first gained the marks. Its UTC timestamp
    // has second precision. Keep ties, invalid dates and future cutoffs unread.
    let sources = sidebar_sources();
    tx.execute(
        &format!(
            r#"{sources}, candidates AS (
                SELECT id, moment FROM unread WHERE semantic <> 'single_chat_reply'
                UNION ALL SELECT id, moment FROM replies
            )
            UPDATE notification_occurrence_disposition
            SET acknowledged_at=?2, updated_at=?2
            WHERE occurrence_id IN (
                SELECT candidates.id FROM candidates
                JOIN schema_migration m ON m.version=248
                WHERE julianday(candidates.moment) < julianday(m.applied_at)
                  AND julianday(m.applied_at) <= julianday(?2)
            )"#
        ),
        params![CURRENT_USER_ID, chrono::Utc::now().to_rfc3339()],
    )?;
    Ok(())
}

pub(super) fn projection_query() -> String {
    let sources = sidebar_sources();
    format!(
        r#"{sources}, facts(thread_id, kind, stamp, reply) AS (
        SELECT camp_id, 'failure', julianday(moment), NULL FROM unread WHERE semantic<>'single_chat_reply'
        UNION ALL SELECT camp_id, 'reply', julianday(moment), seq FROM replies
        UNION ALL SELECT COALESCE(r.camp_id,t.camp_id), 'approval', julianday(a.requested_at), NULL
          FROM approval a JOIN action_execution x ON x.id=a.action_id
          JOIN agent_run r ON r.id=x.agent_run_id LEFT JOIN camp_turn t ON t.id=r.camp_turn_id
          WHERE a.status='pending' AND a.requested_for_user_id=?1
            AND (r.invocation_kind<>'single_chat' OR EXISTS (
                SELECT 1 FROM conversation c WHERE c.id=r.destination_conversation_id AND c.ended_at IS NULL))
        UNION ALL SELECT key, 'question', julianday(value/1000.0, 'unixepoch'), NULL FROM json_each(?2)
    ), recent AS (
        SELECT thread_id, group_key, mission_id, MAX(kind='approval') AS approval,
          MAX(kind='question') AS question, MAX(kind='failure') AS failure, MAX(reply) AS latest, MAX(stamp) AS stamp
        FROM facts JOIN active ON active.id=thread_id
        GROUP BY thread_id ORDER BY stamp DESC, thread_id LIMIT 1000
    )
    SELECT thread_id, group_key, mission_id, approval, question, failure,
        conversation_id, agent_id, display_name, run_id
    FROM recent LEFT JOIN replies ON replies.camp_id=thread_id AND replies.seq=latest
    ORDER BY stamp DESC, thread_id"#
    )
}

impl NotificationInterruptionReader {
    pub fn thread_attention(
        &mut self,
        questions: &[(String, NativeInteractionView)],
    ) -> Result<Vec<NotificationThreadAttention>> {
        let tx = self.connection()?.transaction()?;
        let mut pending = std::collections::BTreeMap::<&str, i64>::new();
        for (thread, question) in questions {
            if notification_source(&tx, thread, question)?.is_some() {
                let stamp = pending.entry(thread).or_default();
                *stamp = (*stamp).max(question.created_at);
            }
        }
        let rows = tx
            .prepare(&projection_query())?
            .query_map(
                params![CURRENT_USER_ID, serde_json::to_string(&pending)?],
                |row| {
                    Ok(NotificationThreadAttention {
                        thread_id: row.get(0)?,
                        group_key: row.get(1)?,
                        mission_id: row.get(2)?,
                        pending_approval: row.get(3)?,
                        pending_question: row.get(4)?,
                        unread_failure: row.get(5)?,
                        unread_single_chat: match row.get(6)? {
                            Some(conversation_id) => Some(NotificationSingleChatSource {
                                conversation_id,
                                agent_id: row.get(7)?,
                                agent_display_name: row.get(8)?,
                                agent_run_id: row.get(9)?,
                            }),
                            None => None,
                        },
                    })
                },
            )?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        tx.commit()?;
        Ok(rows)
    }
}

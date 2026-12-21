//! A grant belongs to a group, while each held input belongs to one binding generation.
use super::*;
use rusqlite::Connection;

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ResolveGuestRequestCommand {
    pub request_id: String,
    pub app_id: String,
    pub card_message_id: String,
    pub expected_version: i64,
    pub nonce: String,
    pub action: String,
    pub operator_open_id: String,
    pub operator_union_id: Option<String>,
}
impl sealed::Sealed for ResolveGuestRequestCommand {}
impl DomainCommand for ResolveGuestRequestCommand {
    const TYPE: &'static str = "channel_guest_request.resolve";
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RemoveChannelGuestCommand {
    #[serde(
        deserialize_with = "crate::camp_id::deserialize_camp_id_string",
        alias = "campId"
    )]
    pub thread_id: String,
    pub request_id: String,
}
impl sealed::Sealed for RemoveChannelGuestCommand {}
impl DomainCommand for RemoveChannelGuestCommand {
    const TYPE: &'static str = "channel_guest_request.remove";
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GuestCardReceipt {
    pub attempt_count: i64,
    pub app_id: String,
    pub request_id: String,
    pub display_name: Option<String>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Held {
    aggregate_id: String,
    channel_binding_id: String,
    ack_app_id: String,
    structured_content: StructuredThreadMessageContent,
    addressed_agent_ids: Vec<String>,
    created_at: String,
}

pub(super) fn identify(
    tx: &Transaction<'_>,
    msg: &ObserveChannelInboundCommand,
    conversation: &str,
    now: &str,
) -> Result<Option<String>> {
    let (Some(spec), Some(union), Some(open)) = (
        ChannelProviderSpec::for_provider(&msg.provider),
        msg.sender_union_id.as_deref(),
        msg.sender_open_id.as_deref(),
    ) else {
        return Ok(None);
    };
    if !matches!(msg.conversation_kind.as_str(), "topic" | "group")
        || union.starts_with("owner:")
        || union.trim().is_empty()
        || open.trim().is_empty()
        || !msg.expected_app_ids.contains(&msg.app_id)
        || msg.canonical_agent_ids.is_empty()
        || load_verified_owner_for_app(spec, tx, &msg.provider, &msg.app_id, &msg.tenant_key)?
            .is_none()
    {
        return Ok(None);
    }
    let eligible: bool = tx.query_row(
        r#"
        SELECT EXISTS(
            SELECT 1 FROM channel_conversation c
            JOIN channel_conversation_binding b ON b.channel_conversation_id = c.id
            JOIN camp t ON t.id = b.camp_id
            JOIN channel_owner_app_identity_directory app
              ON app.provider = c.provider AND app.app_id = ?5
            WHERE c.id = ?1 AND c.provider = ?2 AND c.tenant_key = ?3 AND c.conversation_kind = ?4
              AND b.status = 'active' AND t.archived_at IS NULL AND t.deletion_operation_id IS NULL
              AND app.identity_digest IS NOT NULL
        )
        "#,
        params![
            conversation,
            msg.provider,
            msg.tenant_key,
            msg.conversation_kind,
            msg.app_id
        ],
        |r| r.get(0),
    )?;
    if !eligible {
        return Ok(None);
    }
    let principal = tx
        .query_row(
            "SELECT id FROM external_principal
             WHERE provider = ?1 AND tenant_key = ?2 AND external_user_id = ?3",
            params![msg.provider, msg.tenant_key, union],
            |r| r.get::<_, String>(0),
        )
        .optional()?
        .unwrap_or_else(|| format!("rvcgm_{}", Uuid::new_v4().simple()));
    if !is_channel_member(&principal)
        || tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM external_principal_app_identity
        WHERE provider=?1 AND app_id=?2 AND identity_kind='open_id' AND
          ((principal_id=?3 AND external_id<>?4) OR (principal_id<>?3 AND external_id=?4)))",
            params![msg.provider, msg.app_id, principal, open],
            |r| r.get::<_, bool>(0),
        )?
    {
        return Ok(None);
    }
    tx.execute(
        "INSERT INTO external_principal(id,provider,tenant_key,external_user_id,display_name,
         created_at,updated_at)
       VALUES(?1,?2,?3,?4,'群成员',?5,?5) ON CONFLICT(id) DO NOTHING",
        params![principal, msg.provider, msg.tenant_key, union, now],
    )?;
    persist_external_principal_identities(
        tx,
        &principal,
        &msg.provider,
        &msg.app_id,
        Some(open),
        None,
        None,
        now,
    )?;
    Ok(Some(principal))
}

fn expired(start: &str, now: &chrono::DateTime<Utc>) -> Result<bool> {
    Ok(*now
        >= chrono::DateTime::parse_from_rfc3339(start)?.with_timezone(&Utc) + Duration::hours(24))
}

pub(super) fn record_name(
    tx: &Transaction<'_>,
    receipt: &GuestCardReceipt,
    now: &str,
) -> Result<()> {
    let name = receipt
        .display_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty() && s.chars().count() <= 256 && !s.chars().any(char::is_control))
        .unwrap_or("群成员");
    tx.execute(
        "UPDATE external_principal SET display_name=?1, updated_at=?2, version=version+1
         WHERE id=(SELECT principal_id FROM channel_guest_request WHERE id=?3 AND state='pending'
           AND julianday(created_at)>julianday(?2)-1)",
        params![name, now, receipt.request_id],
    )?;
    Ok(())
}

fn expire_request(tx: &Transaction<'_>, id: &str, now: &str) -> Result<()> {
    tx.execute(
        "UPDATE channel_guest_request SET state='expired',held_json='[]',updated_at=?2
      WHERE id=?1 AND state='pending'",
        params![id, now],
    )?;
    Ok(())
}

pub(super) fn before_claim(tx: &Transaction<'_>, now: &chrono::DateTime<Utc>) -> Result<()> {
    let time = now.to_rfc3339();
    tx.execute(
        "UPDATE channel_guest_request SET state='expired',held_json='[]',updated_at=?1
        WHERE state='pending' AND julianday(created_at)<=julianday(?1)-1",
        [&time],
    )?;
    // Called after expired leases are reclaimed. A live attempt may still supply the
    // authoritative message ID, allowing a later click to update the original card.
    tx.execute(
        "UPDATE channel_delivery SET status='failed',failure_code='guest_request_expired',
        ended_at=?1,updated_at=?1 WHERE delivery_kind='guest_request' AND status='pending'
        AND json_extract(payload_json,'$.operation')='send'
        AND NOT EXISTS(SELECT 1 FROM channel_guest_request g
          WHERE g.id=json_extract(payload_json,'$.requestId') AND g.state='pending')",
        [&time],
    )?;
    Ok(())
}

fn queue_card(
    tx: &Transaction<'_>,
    binding: &str,
    app: &str,
    payload: &Value,
    now: &str,
) -> Result<()> {
    let key = format!(
        "guest_request:{}:{}:{}",
        payload["requestId"]
            .as_str()
            .context("missing guest request")?,
        payload["cardRevision"],
        payload["operation"]
            .as_str()
            .context("missing guest operation")?
    );
    tx.execute(
        r#"
        INSERT INTO channel_delivery(
            id, channel_binding_id, dedupe_key, delivery_kind, priority, target_app_id,
            payload_json, status, available_at, created_at, updated_at
        ) VALUES(?1, ?2, ?3, 'guest_request', ?4, ?5, ?6, 'pending', ?7, ?7, ?7)
        ON CONFLICT(dedupe_key) DO NOTHING
        "#,
        params![
            format!("rvcd_{}", Uuid::new_v4().simple()),
            binding,
            key,
            delivery_priority("guest_request"),
            app,
            payload.to_string(),
            now
        ],
    )?;
    Ok(())
}

// None means the author already has a live group grant.
pub(super) fn hold(
    tx: &Transaction<'_>,
    conversation: &ChannelConversationAdmission,
    binding: &str,
    aggregate_id: &str,
    frozen: &FrozenInboundPayload,
    observed: &BTreeSet<String>,
    now: &chrono::DateTime<Utc>,
) -> Result<Option<CommandHandlerResult>> {
    let time = now.to_rfc3339();
    let key = params![
        conversation.provider,
        conversation.tenant_key,
        conversation.chat_id,
        frozen.principal_id
    ];
    let live = tx
        .query_row(
            "SELECT id, state, created_at, held_json FROM channel_guest_request
         WHERE provider=?1 AND tenant_key=?2 AND chat_id=?3 AND principal_id=?4
           AND state IN ('pending', 'approved')",
            key,
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                ))
            },
        )
        .optional()?;
    let mut pending = None;
    if let Some((id, state, created, held)) = live {
        if state == "approved" {
            return Ok(None);
        }
        if expired(&created, now)? {
            expire_request(tx, &id, &time)?
        } else {
            pending = Some((id, serde_json::from_str::<Vec<Held>>(&held)?))
        }
    }
    if pending.is_none()
        && let Some(denied) = tx
            .query_row(
                "SELECT updated_at FROM channel_guest_request
        WHERE provider=?1 AND tenant_key=?2 AND chat_id=?3 AND principal_id=?4 AND state='denied'
        ORDER BY updated_at DESC LIMIT 1",
                key,
                |r| r.get::<_, String>(0),
            )
            .optional()?
        && !expired(&denied, now)?
    {
        mark_aggregate_failed(tx, aggregate_id, "guest_denied", &time)?;
        return Ok(Some(CommandHandlerResult::applied(
            "channel.inbound.failed",
            json!({"aggregateId":aggregate_id,"status":"failed","failureCode":"guest_denied"}),
            None,
        )));
    }
    let create = pending.is_none();
    let (id, mut held) =
        pending.unwrap_or_else(|| (format!("rvcgr_{}", Uuid::new_v4().simple()), Vec::new()));
    let created_at = tx.query_row(
        "SELECT created_at FROM channel_inbound_aggregate WHERE id=?1",
        [aggregate_id],
        |r| r.get(0),
    )?;
    held.push(Held {
        aggregate_id: aggregate_id.into(),
        channel_binding_id: binding.into(),
        ack_app_id: frozen.acknowledgement_app_id.clone(),
        structured_content: frozen.structured_content.clone(),
        addressed_agent_ids: frozen.target_agent_ids.clone(),
        created_at,
    });
    held.sort_by(|a, b| (&a.created_at, &a.aggregate_id).cmp(&(&b.created_at, &b.aggregate_id)));
    let data = serde_json::to_string(&held)?;
    if create {
        let mut receiver = None;
        for agent in &frozen.target_agent_ids {
            if let Some(app) = bot_app_id(tx, &conversation.provider, agent)?
                && observed.contains(&app)
            {
                if app == frozen.acknowledgement_app_id {
                    receiver = Some(app);
                    break;
                }
                receiver.get_or_insert(app);
            }
        }
        let app = receiver.context("No receiving Bot for member request")?;
        let spec = ChannelProviderSpec::for_provider(&conversation.provider)
            .context("Invalid guest provider")?;
        let (owner, _) = load_verified_owner_for_app(
            spec,
            tx,
            &conversation.provider,
            &app,
            &conversation.tenant_key,
        )?
        .context("Unverified Bot owner")?;
        let open = |principal: &str| {
            tx.query_row(
                "SELECT external_id FROM external_principal_app_identity
           WHERE principal_id=?1 AND provider=?2 AND app_id=?3 AND identity_kind='open_id'",
                params![principal, conversation.provider, app],
                |r| r.get::<_, String>(0),
            )
            .optional()
        };
        let digest: String = tx.query_row(
            "SELECT identity_digest FROM channel_owner_app_identity_directory
           WHERE provider=?1 AND app_id=?2",
            params![conversation.provider, app],
            |r| r.get(0),
        )?;
        let nonce = Uuid::new_v4().simple().to_string();
        tx.execute(
            "INSERT INTO channel_guest_request(id,provider,tenant_key,chat_id,principal_id,
             state,held_json,nonce,created_at,updated_at)
            VALUES(?1,?2,?3,?4,?5,'pending',?6,?7,?8,?8)",
            params![
                id,
                conversation.provider,
                conversation.tenant_key,
                conversation.chat_id,
                frozen.principal_id,
                data,
                nonce,
                time
            ],
        )?;
        queue_card(
            tx,
            binding,
            &app,
            &json!({
                "requestId": id, "operation": "send", "nonce": nonce, "version": 1, "cardRevision": 1,
                "ownerOpenId": open(&owner)?, "ownerDigest": digest,
                "applicantOpenId": open(&frozen.principal_id)?.context("Missing applicant")?,
            }),
            &time,
        )?;
    } else {
        tx.execute(
            "UPDATE channel_guest_request SET held_json=?2, updated_at=?3
             WHERE id=?1 AND state='pending'",
            params![id, data, time],
        )?;
    }
    mark_aggregate_finalized(tx, aggregate_id, &time)?;
    Ok(Some(CommandHandlerResult::applied(
        "channel.guest.pending",
        json!({"aggregateId":aggregate_id,"requestId":id,"cardQueued":create}),
        None,
    )))
}

impl ChannelService {
    pub fn resolve_guest_request(
        &self,
        db: &mut Database,
        env: &CommandEnvelope<ResolveGuestRequestCommand>,
    ) -> Result<CommandExecution> {
        let msg = &env.payload;
        let mut settled = Vec::new();
        let result = self.gateway.execute(db, env, |tx| {
            if !self.group_guests_enabled {
                return Ok(rejected(
                    "channel.guest.stale",
                    "Guest card is no longer actionable",
                ));
            }
            resolve(tx, &env.actor, &env.command_id, msg, &mut settled)
        })?;
        pump_targets_after_runs_terminal(db, &settled)?;
        Ok(result)
    }

    pub fn remove_channel_guest(
        &self,
        db: &mut Database,
        env: &CommandEnvelope<RemoveChannelGuestCommand>,
    ) -> Result<CommandExecution> {
        self.gateway.execute(db, env, |tx| {
            if !is_owner(&env.actor) {
                return Ok(rejected(
                    "channel.guest.owner_required",
                    "Only the user can remove a member",
                ));
            }
            let count = tx.execute(
                r#"
                UPDATE channel_guest_request AS g SET state = 'removed', updated_at = ?3
                WHERE id = ?1 AND state = 'approved' AND EXISTS (
                    SELECT 1 FROM channel_conversation_binding b
                    JOIN channel_conversation c ON c.id = b.channel_conversation_id
                    JOIN camp t ON t.id = b.camp_id
                    WHERE b.camp_id = ?2 AND b.status = 'active' AND t.deletion_operation_id IS NULL
                      AND (c.provider, c.tenant_key, c.chat_id) = (g.provider, g.tenant_key, g.chat_id)
                )
                "#,
                params![env.payload.request_id, env.payload.thread_id, Utc::now().to_rfc3339()],
            )?;
            if count != 1 {
                return Ok(rejected("channel.guest.stale", "Grant no longer active in this group"));
            }
            Ok(CommandHandlerResult::applied(
                "channel.guest.removed", json!({"threadId":env.payload.thread_id}), None,
            ))
        })
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelGuestView {
    pub request_id: String,
    pub display_name: String,
}

pub(crate) fn approved_guests(c: &Connection, camp: &str) -> Result<Vec<ChannelGuestView>> {
    if !GROUP_GUESTS_ENABLED {
        return Ok(Vec::new());
    }
    load_approved_guests(c, camp)
}

pub(super) fn load_approved_guests(c: &Connection, camp: &str) -> Result<Vec<ChannelGuestView>> {
    query_rows(
        c,
        r#"
        SELECT g.id, p.display_name FROM channel_conversation_binding b
        JOIN channel_conversation v ON v.id = b.channel_conversation_id
        JOIN channel_guest_request g
          ON (g.provider, g.tenant_key, g.chat_id) = (v.provider, v.tenant_key, v.chat_id)
        JOIN external_principal p ON p.id = g.principal_id
        WHERE b.camp_id = ?1 AND b.status = 'active' AND g.state = 'approved'
        ORDER BY g.updated_at, g.id
        "#,
        [camp],
        |r| {
            Ok(ChannelGuestView {
                request_id: r.get(0)?,
                display_name: r.get(1)?,
            })
        },
    )
}

pub(super) fn clear_binding(tx: &Connection, binding: &str) -> Result<()> {
    // json_each returns object text. Re-tag it after ordering to keep objects, never strings.
    tx.execute(
        "UPDATE channel_guest_request AS g SET held_json=(
        SELECT json_group_array(json(entry)) FROM (SELECT value entry FROM json_each(g.held_json)
            WHERE json_extract(value,'$.channelBindingId')<>?1 ORDER BY key))
        WHERE state='pending' AND EXISTS(SELECT 1 FROM json_each(g.held_json)
            WHERE json_extract(value,'$.channelBindingId')=?1)",
        [binding],
    )?;
    Ok(())
}

pub(crate) fn detach_deleted_camp(tx: &Connection, camp: &str) -> Result<()> {
    let Some(binding) = tx
        .query_row(
            "SELECT id FROM channel_conversation_binding WHERE camp_id=?1",
            [camp],
            |r| r.get::<_, String>(0),
        )
        .optional()?
    else {
        return Ok(());
    };
    clear_binding(tx, &binding)?;
    tx.execute(
        "DELETE FROM channel_delivery WHERE channel_binding_id=?1 AND delivery_kind<>'guest_request'",
        [&binding],
    )?;
    tx.execute(
        "DELETE FROM pending_camp_binding WHERE binding_id=?1",
        [&binding],
    )?;
    tx.execute(
        "DELETE FROM channel_turn_request WHERE binding_id=?1",
        [&binding],
    )?;
    tx.execute(
        "UPDATE channel_conversation_binding SET status='closed', camp_id=NULL,
         closed_at=COALESCE(closed_at,?2), updated_at=?2, version=version+1 WHERE id=?1",
        params![binding, Utc::now().to_rfc3339()],
    )?;
    Ok(())
}

pub(super) fn add_recipients(
    tx: &Transaction<'_>,
    message: &str,
    provider: &str,
    app: &str,
    payload: &mut Value,
) -> Result<()> {
    // Read only the sending Run's own inputs. No parent Run, authorization or latest-sender lookup.
    let recipients = query_rows(
        tx,
        r#"
        WITH source AS (
            SELECT r.id, r.trigger_camp_message_id, r.invocation_kind FROM camp_message m
            JOIN agent_run r ON r.id = m.source_agent_run_id
            WHERE m.id = ?1 AND r.invocation_kind IN ('batch', 'direct')
        ), inputs AS (
            SELECT i.message_id, i.message_sequence FROM source s
            JOIN agent_run_input i ON i.agent_run_id = s.id
            UNION ALL
            SELECT s.trigger_camp_message_id, 0 FROM source s WHERE s.invocation_kind = 'direct'
            UNION ALL
            SELECT m.id, m.sequence FROM source s
            JOIN context_manifest cm ON cm.agent_run_id = s.id
            JOIN runtime_input_delivery i ON i.context_manifest_id = cm.id
            JOIN camp_message_delivery d ON d.id = cm.source_delivery_id
            JOIN camp_message m ON m.id = d.message_id
            WHERE i.input_kind = 'steer' AND i.status = 'accepted'
        )
        SELECT p.display_name, a.external_id FROM inputs i
        JOIN camp_message m ON m.id = i.message_id
        JOIN external_principal p ON p.id = m.author_id AND p.provider = ?2
        LEFT JOIN external_principal_app_identity a
          ON a.principal_id = p.id AND a.provider = ?2 AND a.app_id = ?3
         AND a.identity_kind = 'open_id'
        WHERE m.author_type = 'external_principal' AND p.id GLOB 'rvcgm_*'
        GROUP BY p.id ORDER BY MIN(i.message_sequence), p.id
        "#,
        params![message, provider, app],
        |r| {
            Ok(json!({
                "displayName": r.get::<_, String>(0)?,
                "openId": r.get::<_, Option<String>>(1)?
            }))
        },
    )?;
    if !recipients.is_empty() {
        payload["guestRecipients"] = Value::Array(recipients);
    }
    Ok(())
}

fn resolve(
    tx: &Transaction<'_>,
    actor: &ActorRef,
    command_id: &str,
    msg: &ResolveGuestRequestCommand,
    settled: &mut Vec<String>,
) -> Result<CommandHandlerResult> {
    let stale = || rejected("channel.guest.stale", "Guest card is no longer actionable");
    if !matches!(msg.action.as_str(), "approve" | "deny")
        || msg.card_message_id.is_empty()
        || msg.operator_open_id.trim().is_empty()
    {
        return Ok(stale());
    }
    // Only the original successfully settled send authorizes a callback.
    let row = tx
        .query_row(
            r#"
        SELECT g.provider, g.tenant_key, g.state, g.created_at, g.held_json,
               g.principal_id, d.channel_binding_id, d.payload_json
        FROM channel_guest_request g
        JOIN channel_delivery d
          ON d.delivery_kind = 'guest_request' AND d.status = 'sent'
         AND d.external_delivery_message_id = ?2 AND d.target_app_id = ?3
         AND json_extract(d.payload_json, '$.requestId') = g.id
         AND json_extract(d.payload_json, '$.operation') = 'send'
        WHERE g.id = ?1 AND g.nonce = ?4 AND g.version = ?5
        "#,
            params![
                msg.request_id,
                msg.card_message_id,
                msg.app_id,
                msg.nonce,
                msg.expected_version
            ],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, String>(6)?,
                    r.get::<_, String>(7)?,
                ))
            },
        )
        .optional()?;
    let Some((provider, tenant, state, created, held, principal, binding, encoded)) = row else {
        return Ok(stale());
    };
    if !is_channel_host_for_provider(actor, &provider) {
        return Ok(rejected("channel.host_required", "Wrong channel host"));
    }
    let now = Utc::now();
    let time = now.to_rfc3339();
    let card: Value = serde_json::from_str(&encoded)?;
    let spec = ChannelProviderSpec::for_provider(&provider).context("Invalid member provider")?;
    let Some((owner, _)) = load_verified_owner_for_app(spec, tx, &provider, &msg.app_id, &tenant)?
    else {
        return Ok(stale());
    };
    if card["ownerDigest"] != opaque_digest(&format!("{provider}-open"), &msg.operator_open_id)
        || !operator_matches_channel_owner(
            tx,
            &provider,
            &msg.app_id,
            &owner,
            Some(&msg.operator_open_id),
            None,
            msg.operator_union_id.as_deref(),
            &time,
        )?
    {
        return Ok(rejected(
            "channel.guest.owner_required",
            "Only the verified owner can operate this card",
        ));
    }
    if !matches!(state.as_str(), "pending" | "expired") {
        return Ok(rejected(
            "channel.guest.processed",
            "The owner already handled this request",
        ));
    }
    let outcome = if state == "expired" || expired(&created, &now)? {
        "expired"
    } else if msg.action == "approve" {
        "approved"
    } else {
        "denied"
    };
    if state == "pending" {
        let changed = tx.execute(
            "UPDATE channel_guest_request SET state=?2,held_json='[]',updated_at=?3
                   WHERE id=?1 AND state='pending' AND version=?4 AND nonce=?5",
            params![
                msg.request_id,
                outcome,
                time,
                msg.expected_version,
                msg.nonce
            ],
        )?;
        if changed != 1 {
            return Ok(stale());
        }
    }
    if outcome == "approved" {
        for item in serde_json::from_str::<Vec<Held>>(&held)? {
            let Some(camp) = tx
                .query_row(
                    "SELECT b.camp_id FROM channel_conversation_binding b
                        JOIN camp t ON t.id=b.camp_id WHERE b.id=?1 AND b.status='active'
                        AND t.archived_at IS NULL AND t.deletion_operation_id IS NULL",
                    [&item.channel_binding_id],
                    |r| r.get::<_, String>(0),
                )
                .optional()?
            else {
                continue;
            };
            let (request, position) = insert_channel_turn_request(
                tx,
                &item.channel_binding_id,
                &camp,
                &item.aggregate_id,
                &principal,
                &item.ack_app_id,
                &item.structured_content,
                &item.addressed_agent_ids,
                &time,
            )?;
            if position > 1
                || matches!(
                    try_admit_request(tx, &request, &time, command_id, settled)?,
                    AdmissionAttempt::Deferred
                )
            {
                insert_queue_ack_delivery(tx, &request, &item.ack_app_id, position, &time)?;
            }
        }
    }
    let operation = if outcome == "approved" {
        "recall"
    } else {
        "update"
    };
    queue_card(
        tx,
        &binding,
        &msg.app_id,
        &json!({"operation":operation,"requestId":msg.request_id,
                "cardRevision":2,"state":outcome,"externalMessageId":msg.card_message_id,
                "applicantOpenId":card["applicantOpenId"]}),
        &time,
    )?;
    Ok(CommandHandlerResult::applied(
        "channel.guest.resolved",
        json!({"state":outcome}),
        None,
    ))
}

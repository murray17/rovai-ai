//! Unpublished, local-user input for a one-on-one Thread.
use super::*;
use crate::{
    camp_content::composer_document_from_content,
    local_attachment_source::{LocalAttachmentAvailability, LocalAttachmentSourceView},
};

#[derive(Deserialize, Serialize)]
struct QueuedSubmission {
    content: StructuredThreadMessageContent,
    reply_to_message_id: Option<String>,
    execution: Option<ExecutionRequest>,
}

#[derive(Debug)]
pub(crate) struct PendingInputNeedsRepair;

impl std::fmt::Display for PendingInputNeedsRepair {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str("Resolve queued messages before adding a teammate")
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ThreadPendingInputView {
    id: String,
    revision: i64,
    body: String,
    content: ComposerDocument,
    quotes: Vec<MessageQuoteSnapshot>,
    attachments: Vec<ThreadPendingAttachment>,
    reply_to_thread_message_id: Option<String>,
    last_attempt_error_code: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ThreadPendingAttachment {
    #[serde(flatten)]
    view: LocalAttachmentSourceView,
    source_path: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct RemoveThreadPendingInput {
    #[serde(
        rename = "threadId",
        alias = "campId",
        deserialize_with = "crate::camp_id::deserialize_camp_id_string"
    )]
    pub(crate) camp_id: String,
    pending_input_id: String,
    expected_revision: i64,
    #[serde(rename = "action")]
    _action: RemoveAction,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
enum RemoveAction {
    ReturnToComposer,
    Delete,
}

impl sealed::Sealed for RemoveThreadPendingInput {}
impl DomainCommand for RemoveThreadPendingInput {
    const TYPE: &'static str = "thread.pending_input.edit";
}

pub(crate) fn is_one_on_one(tx: &Connection, thread_id: &str) -> Result<bool> {
    Ok(tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM camp WHERE id=?1 AND conversation_shape='one_on_one')",
        [thread_id],
        |row| row.get(0),
    )?)
}

// Claimed deliveries already belong to an active Run. Waiting deliveries cover
// the gap between publication and claim and can use the waiting partial index.
const BUSY: &str = "EXISTS(
    SELECT 1 FROM agent_run r WHERE r.camp_id=c.id AND r.invocation_kind<>'single_chat'
        AND r.status IN ('queued','running','waiting')
) OR EXISTS (
    SELECT 1 FROM camp_message_delivery d WHERE d.camp_id=c.id AND d.status='waiting'
)";

pub(crate) fn should_queue(tx: &Connection, thread_id: &str) -> Result<bool> {
    Ok(tx.query_row(
        &format!(
            "SELECT EXISTS(SELECT 1 FROM camp c WHERE c.id=?1 AND c.activation_state='active'
            AND c.conversation_shape='one_on_one' AND (({BUSY})
                OR EXISTS(SELECT 1 FROM single_chat_pending_input WHERE thread_id=c.id)))"
        ),
        [thread_id],
        |row| row.get(0),
    )?)
}

pub(super) fn enqueue(
    tx: &Transaction<'_>,
    thread_id: &str,
    user_id: &str,
    submission: &ThreadMessageSubmission,
    execution: Option<&ExecutionRequest>,
    quotes: &[MessageQuoteSnapshot],
    now: &str,
) -> Result<CommandHandlerResult> {
    let id = Uuid::new_v4().to_string();
    let payload = QueuedSubmission {
        content: submission.structured_content.clone(),
        reply_to_message_id: submission.reply_to_camp_message_id.clone(),
        execution: execution.cloned(),
    };
    tx.execute(
        "INSERT INTO single_chat_pending_input(
            id,thread_id,enqueue_sequence,user_id,body,source_attachments_json,thread_payload_json,created_at,updated_at
         ) VALUES(?1,?2,(SELECT coalesce(max(enqueue_sequence),0)+1 FROM single_chat_pending_input WHERE thread_id=?2),
            ?3,?4,?5,?6,?7,?7)",
        params![id, thread_id, user_id, submission.body, serialize_source_attachments(&submission.source_attachments)?,
            serde_json::to_string(&payload)?, now],
    )?;
    store_quotes(tx, QuoteStorage::PrivatePending, &id, quotes)?;
    append_domain_event(
        tx,
        "thread.pending_input_queued",
        Some(thread_id),
        Some(("thread_pending_input", &id)),
        &ActorRef::User {
            user_id: user_id.to_string(),
        },
        None,
        &json!({}),
    )?;
    tx.execute(
        "UPDATE camp SET navigation_activity_at=?2, navigation_activity_sequence=(SELECT max(global_sequence) FROM event_log) WHERE id=?1",
        params![thread_id, now],
    )?;
    Ok(CommandHandlerResult::accepted(
        "thread.pending_input_queued",
        json!({"pendingInputId":id}),
        Some(EntityReference {
            entity_type: "thread_pending_input".to_string(),
            entity_id: id,
        }),
    ))
}

pub(crate) fn edit(
    db: &mut Database,
    envelope: &CommandEnvelope<RemoveThreadPendingInput>,
) -> Result<CommandExecution> {
    DomainCommandGateway.execute(db, envelope, |tx| {
        let command = &envelope.payload;
        let ActorRef::User { user_id } = &envelope.actor else {
            return Ok(rejected("camp.user_required", "Only the local user can edit the pending input"));
        };
        let removed = tx.execute(
            "DELETE FROM single_chat_pending_input WHERE thread_id=?1 AND id=?2 AND revision=?3 AND user_id=?4",
            params![command.camp_id, command.pending_input_id, command.expected_revision, user_id],
        )?;
        if removed != 1 {
            return Ok(rejected("single_chat.pending_input_changed", "Pending input changed or was already sent"));
        }
        Ok(CommandHandlerResult::applied(
            "thread.pending_input_removed", json!({}),
            Some(EntityReference { entity_type: "thread_pending_input".to_string(), entity_id: command.pending_input_id.clone() }),
        ))
    })
}

pub(crate) fn list(tx: &Connection, thread_id: &str) -> Result<Vec<ThreadPendingInputView>> {
    let mut statement = tx.prepare_cached(
        "SELECT id,revision,body,thread_payload_json,source_attachments_json,last_attempt_error_code
         FROM single_chat_pending_input WHERE thread_id=?1 ORDER BY enqueue_sequence",
    )?;
    statement
        .query_map([thread_id], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, String>(4)?,
                row.get(5)?,
            ))
        })?
        .map(|row| {
            let (id, revision, body, payload, attachments, last_attempt_error_code) = row?;
            let payload: QueuedSubmission = serde_json::from_str(&payload)?;
            Ok(ThreadPendingInputView {
                quotes: load_quotes(tx, QuoteStorage::PrivatePending, &id)?,
                id,
                revision,
                body,
                content: composer_document_from_content(&payload.content)?,
                attachments: parse_source_attachments(&attachments)?
                    .into_iter()
                    .map(|source| ThreadPendingAttachment {
                        view: source.view(LocalAttachmentAvailability::Unknown),
                        source_path: source.source_path,
                    })
                    .collect(),
                reply_to_thread_message_id: payload.reply_to_message_id,
                last_attempt_error_code,
            })
        })
        .collect()
}

pub(super) fn publish_for_upgrade(tx: &Transaction<'_>, thread_id: &str, now: &str) -> Result<()> {
    while let Some((id, _)) = head(tx, thread_id)? {
        publish(tx, thread_id, &id, now)?;
    }
    Ok(())
}

pub(crate) fn dispatch_ready(db: &mut Database) -> Result<Vec<String>> {
    let candidates = {
        let mut statement = db.connection().prepare_cached(&format!(
            "SELECT p.thread_id
             FROM single_chat_pending_input p JOIN camp c ON c.id=p.thread_id
             WHERE p.state='queued' AND c.conversation_shape='one_on_one'
               AND c.archived_at IS NULL AND c.deletion_operation_id IS NULL AND NOT ({BUSY})
               AND p.id=(SELECT id FROM single_chat_pending_input WHERE thread_id=c.id ORDER BY enqueue_sequence LIMIT 1)
             ORDER BY p.created_at,p.id",
        ))?;
        statement
            .query_map([], |row| row.get::<_, String>(0))?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let mut changed = Vec::with_capacity(candidates.len());
    for thread_id in candidates {
        let output = db.message_changes.clone();
        let tx = db
            .connection_mut()
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        let Some((id, state)) = head(&tx, &thread_id)? else {
            continue;
        };
        if state != "queued" {
            continue;
        }
        let now = chrono::Utc::now().to_rfc3339();
        tx.execute_batch("SAVEPOINT pending_publication")?;
        let messages = crate::message_changes::MessageChanges::begin(&tx, output);
        if let Err(error) = publish(&tx, &thread_id, &id, &now) {
            drop(messages);
            tx.execute_batch("ROLLBACK TO pending_publication")?;
            let code = error
                .downcast_ref::<crate::local_attachment_source::LocalAttachmentFailure>()
                .map(|failure| failure.code().as_str())
                .unwrap_or("single_chat.pending_input_send_failed");
            tx.execute(
                "UPDATE single_chat_pending_input SET state='needs_repair', last_attempt_error_code=?2, updated_at=?3 WHERE id=?1",
                params![id,code,now],
            )?;
            tx.execute_batch("RELEASE pending_publication")?;
            tx.commit()?;
        } else {
            tx.execute_batch("RELEASE pending_publication")?;
            messages.commit(tx)?;
        }
        changed.push(thread_id);
    }
    Ok(changed)
}

fn head(tx: &Connection, thread_id: &str) -> Result<Option<(String, String)>> {
    Ok(tx.query_row(
        "SELECT id,state FROM single_chat_pending_input WHERE thread_id=?1 ORDER BY enqueue_sequence LIMIT 1",
        [thread_id], |row| Ok((row.get(0)?, row.get(1)?)),
    ).optional()?)
}

fn publish(tx: &Transaction<'_>, thread_id: &str, id: &str, now: &str) -> Result<()> {
    let (user_id, payload, attachments): (String, String, String) = tx.query_row(
        "SELECT user_id,thread_payload_json,source_attachments_json
         FROM single_chat_pending_input WHERE thread_id=?1 AND id=?2",
        params![thread_id, id],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    )?;
    let payload: QueuedSubmission = serde_json::from_str(&payload)?;
    let attachments = parse_source_attachments(&attachments)?;
    validate_source_attachments(&attachments).context(PendingInputNeedsRepair)?;
    let quotes = load_quotes(tx, QuoteStorage::PrivatePending, id)?;
    let submission = load_structured_content_submission(
        tx,
        thread_id,
        payload.content,
        attachments,
        payload.reply_to_message_id,
        vec![],
        &quotes,
    )?
    .map_err(|rejection| anyhow::anyhow!(rejection.code).context(PendingInputNeedsRepair))?;
    let actor = ActorRef::User { user_id };
    let mut resolution = match resolve_address(tx, thread_id, &submission.address, &actor)? {
        AddressingOutcome::Resolved(resolution) => resolution,
        AddressingOutcome::Rejected(rejection) => {
            return Err(anyhow::anyhow!(rejection.code).context(PendingInputNeedsRepair));
        }
    };
    if resolution.targets.is_empty() {
        return Err(
            anyhow::anyhow!("camp_message.no_addressable_member").context(PendingInputNeedsRepair)
        );
    }
    ensure_resolution_conversations(tx, thread_id, &mut resolution, now)?;
    let message_id = Uuid::new_v4().to_string();
    queue_camp_message_and_runs(
        tx,
        QueueThreadMessageInput {
            camp_message_id: &message_id,
            camp_id: thread_id,
            body: &submission.body,
            structured_content: &submission.structured_content,
            source_attachments: &submission.source_attachments,
            prepared_attachment_ids: &[],
            legacy_attachment_publication_operation_id: None,
            consume_composer_draft: false,
            draft_client: &DraftClient::default(),
            draft_revision: 1,
            address_mode: submission.address.mode(),
            reply_to_camp_message_id: submission.reply_to_camp_message_id.as_deref(),
            resolution: &resolution,
            execution: payload.execution.as_ref(),
            actor: &actor,
            message_author: None,
            origin_kind: None,
            execution_epoch: None,
            command_id: id,
            now,
            generated_camp_name: None,
        },
    )?;
    store_quotes(tx, QuoteStorage::CampMessage, &message_id, &quotes)?;
    tx.execute(
        "DELETE FROM single_chat_pending_input WHERE thread_id=?1 AND id=?2",
        params![thread_id, id],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        camp_history::{ThreadHistoryService, ThreadReadInput, ThreadSearchInput},
        command::CommandResultStatus,
        context::{
            CharterDeliveryMode, ContextMaterialization, ContextService, MaterializeContextRequest,
        },
        delivery_queue::claim_waiting_delivery_batches,
        managed_blob::ManagedBlobStore,
        read_model::ReadModelService,
        runtime::{
            AgentRunExecution, BindNativeSessionCommand, ClaimAgentRunCommand,
            ExecutionRuntimeService, SucceedAgentRunCommand,
        },
        team_tool::{AuthenticatedTeamToolRun, TeamToolService},
    };

    fn claim_next_round(database: &mut Database) -> AgentRunExecution {
        let runtime = ExecutionRuntimeService::default();
        let runs = claim_waiting_delivery_batches(database, 2).unwrap();
        assert_eq!(runs.len(), 1);
        let candidate = runtime
            .load_dispatchable_agent_run(database, &runs[0])
            .unwrap()
            .unwrap();
        let workspace = candidate.execution_workspace();
        let claim = runtime
            .claim_agent_run(
                database,
                &CommandEnvelope {
                    command_id: Uuid::new_v4().to_string(),
                    actor: ActorRef::System {
                        component_id: "agent-run-scheduler".into(),
                    },
                    camp_id: Some(candidate.camp_id),
                    execution_epoch: None,
                    expected_versions: vec![],
                    payload: ClaimAgentRunCommand {
                        agent_run_id: candidate.agent_run_id,
                        expected_version: candidate.version,
                        lease_owner: "one-on-one-test".into(),
                        lease_seconds: 60,
                        workspace: Some(workspace),
                        starting_git_observation: None,
                    },
                },
            )
            .unwrap();
        assert_eq!(
            claim.result.status,
            CommandResultStatus::Accepted,
            "{:?}",
            claim.result
        );
        runtime
            .load_agent_run_execution(database, &runs[0], 1)
            .unwrap()
            .unwrap()
    }

    #[test]
    fn one_on_one_queue_publishes_fifo_and_upgrade_rolls_back_if_an_attachment_is_missing() {
        let mut db = crate::test_support::seeded_runtime_database_owned();
        let workspace = db.directory().to_owned();
        let service = CollaborationService::default();
        let actor = ActorRef::User {
            user_id: "local_user".to_owned(),
        };
        let mut configuration = CreateThreadCommand::for_test_with_members(
            workspace.to_string_lossy().into_owned(),
            &[],
            "",
        );
        configuration.activation_state = ThreadActivationState::Pending;
        let created = service
            .create_camp(
                &mut db,
                &CommandEnvelope {
                    command_id: Uuid::new_v4().to_string(),
                    actor: actor.clone(),
                    camp_id: None,
                    execution_epoch: None,
                    expected_versions: vec![],
                    payload: configuration,
                },
            )
            .unwrap();
        let thread_id = created.result.payload["threadId"].as_str().unwrap();
        let submit =
            |db: &mut Database, text: &str, attachments: Vec<LocalAttachmentSourceRef>, quotes| {
                service
                    .send_user_camp_message(
                        db,
                        &CommandEnvelope {
                            command_id: Uuid::new_v4().to_string(),
                            actor: actor.clone(),
                            camp_id: Some(thread_id.to_owned()),
                            execution_epoch: None,
                            expected_versions: vec![],
                            payload: SendUserThreadMessageCommand {
                                camp_id: thread_id.to_owned(),
                                content: composer_document_from_content(&[
                                    StructuredThreadMessageSegment::Text {
                                        text: text.to_owned(),
                                    },
                                ])
                                .unwrap(),
                                source_attachments: attachments,
                                quotes,
                                reply_to_camp_message_id: None,
                                delivery_mode: crate::steer::UserDeliveryMode::Start,
                                steer_targets: None,
                                execution: Some(ExecutionRequest {
                                    task_id: None,
                                    purpose: "Respond".into(),
                                    completion_role: required_completion_role(),
                                    budget: None,
                                }),
                            },
                        },
                    )
                    .unwrap()
            };
        let send =
            |db: &mut Database, text: &str, attachments| submit(db, text, attachments, vec![]);
        assert_eq!(created.result.code, "camp.pending_created");
        let blank = ReadModelService
            .camp_open_projection(&mut db, thread_id)
            .unwrap();
        assert_eq!(blank.one_on_one_send_would_queue, None);
        assert!(blank.camp.default_lead_agent_id.is_none());
        assert!(blank.members.is_empty() && blank.messages.is_empty());
        assert_eq!(
            send(&mut db, "draft before choosing", vec![]).result.code,
            "camp_message.no_addressable_member"
        );
        let mut chosen = CreateThreadCommand::for_test(workspace.to_string_lossy().into_owned());
        chosen.activation_state = ThreadActivationState::Pending;
        let configured = service
            .configure_pending_thread(
                &mut db,
                &CommandEnvelope {
                    command_id: Uuid::new_v4().to_string(),
                    actor: actor.clone(),
                    camp_id: Some(thread_id.to_owned()),
                    execution_epoch: None,
                    expected_versions: vec![],
                    payload: ConfigurePendingThread {
                        thread_id: ThreadId::parse(thread_id).unwrap(),
                        expected_version: blank.camp.version,
                        workspace_only: false,
                        configuration: chosen,
                    },
                },
            )
            .unwrap();
        assert_eq!(configured.result.payload["threadId"], thread_id);
        let generation = ReadModelService
            .camp_open_projection(&mut db, thread_id)
            .unwrap()
            .camp
            .membership_generation;
        assert_eq!(
            send(&mut db, "first", vec![]).result.code,
            "camp_message.deliveries_waiting"
        );
        assert!(is_one_on_one(db.connection(), thread_id).unwrap());
        assert!(should_queue(db.connection(), thread_id).unwrap());
        assert_eq!(
            ReadModelService
                .camp_open_projection(&mut db, thread_id)
                .unwrap()
                .one_on_one_send_would_queue,
            Some(true)
        );
        assert_eq!(
            ReadModelService
                .camp_snapshot(&mut db, thread_id)
                .unwrap()
                .one_on_one_send_would_queue,
            Some(true)
        );
        let first = claim_next_round(&mut db);
        assert!(should_queue(db.connection(), thread_id).unwrap());
        let runtime = ExecutionRuntimeService::default();
        let credential = TeamToolService::default()
            .prepare_binding_credential(&mut db, &first.agent_run_id, 1, false)
            .unwrap();
        let first = runtime
            .load_agent_run_execution(&db, &first.agent_run_id, 1)
            .unwrap()
            .unwrap();
        let adapter = ActorRef::System {
            component_id: format!("runtime-adapter:{}", first.runtime.adapter_kind.as_str()),
        };
        let bound = runtime
            .bind_native_session(
                &mut db,
                &CommandEnvelope {
                    command_id: Uuid::new_v4().to_string(),
                    actor: adapter.clone(),
                    camp_id: Some(thread_id.to_owned()),
                    execution_epoch: None,
                    expected_versions: vec![],
                    payload: BindNativeSessionCommand {
                        history_fork_source: None,
                        conversation_id: first.conversation_id.clone(),
                        agent_run_id: first.agent_run_id.clone(),
                        expected_conversation_version: first.conversation_version,
                        expected_execution_epoch: 1,
                        previous_adapter_installation_id: first
                            .native_adapter_installation_id
                            .clone(),
                        previous_native_session_id: first.native_session_id.clone(),
                        previous_binding_compatibility_digest: first
                            .native_binding_compatibility_digest
                            .clone(),
                        proposed_binding_id: Some(credential.native_binding_id),
                        adapter_installation_id: first.runtime.installation_id.clone(),
                        native_session_id: "continued-one-on-one-session".into(),
                        binding_compatibility_digest: first
                            .runtime
                            .binding_compatibility_digest
                            .clone(),
                    },
                },
            )
            .unwrap();
        assert_eq!(
            bound.result.status,
            CommandResultStatus::Applied,
            "{:?}",
            bound.result
        );
        let binding = |database: &Database| -> (String, i64) {
            database.connection().query_row(
                "SELECT native_binding_id,native_binding_generation FROM conversation WHERE id=?1",
                [&first.conversation_id], |row| Ok((row.get(0)?, row.get(1)?)),
            ).unwrap()
        };
        let original_binding = binding(&db);

        let ContextMaterialization::Ready(context) = ContextService
            .materialize(
                &mut db,
                &ManagedBlobStore::new(&workspace),
                &MaterializeContextRequest {
                    agent_run_id: &first.agent_run_id,
                    execution_epoch: 1,
                    charter_delivery_mode: CharterDeliveryMode::NativeAppend,
                    max_payload_bytes: 96 * 1024,
                },
            )
            .unwrap()
        else {
            panic!("first Run context must materialize");
        };
        let input = ContextService
            .prepare_input_delivery_for_context(&mut db, &first.agent_run_id, 1, &context)
            .unwrap();
        ContextService
            .acknowledge_input_delivery(&mut db, &input.id, "first-turn")
            .unwrap();

        let remove = |database: &mut Database, agent_id: &str| {
            let preview = service
                .camp_member_removal_preview(database, thread_id, agent_id)
                .unwrap()
                .unwrap();
            service
                .remove_camp_member(
                    database,
                    &CommandEnvelope {
                        command_id: Uuid::new_v4().to_string(),
                        actor: actor.clone(),
                        camp_id: Some(thread_id.to_owned()),
                        execution_epoch: None,
                        expected_versions: vec![],
                        payload: RemoveThreadMemberCommand {
                            camp_id: thread_id.to_owned(),
                            agent_id: agent_id.into(),
                            expected_membership_generation: preview.membership_generation,
                            expected_membership_version: preview.membership_version,
                            replacement_default_lead_agent_id: None,
                            reason: None,
                            source: None,
                        },
                    },
                )
                .unwrap()
        };
        assert_eq!(
            remove(&mut db, "agent_1").result.code,
            "camp.one_on_one_last_member"
        );

        let private_body = "only-in-the-unpublished-tray";
        assert_eq!(
            send(&mut db, private_body, vec![]).result.code,
            "thread.pending_input_queued"
        );
        let mut tray = list(db.connection(), thread_id).unwrap();
        assert_eq!(tray.len(), 1);
        let discarded = tray.pop().unwrap();
        assert_eq!(discarded.body, private_body);
        assert_eq!(
            edit(
                &mut db,
                &CommandEnvelope {
                    command_id: Uuid::new_v4().to_string(),
                    actor: actor.clone(),
                    camp_id: Some(thread_id.to_owned()),
                    expected_versions: vec![],
                    execution_epoch: None,
                    payload: RemoveThreadPendingInput {
                        camp_id: thread_id.to_owned(),
                        pending_input_id: discarded.id.clone(),
                        expected_revision: discarded.revision,
                        _action: RemoveAction::Delete,
                    },
                }
            )
            .unwrap()
            .result
            .status,
            CommandResultStatus::Applied
        );
        assert!(list(db.connection(), thread_id).unwrap().is_empty());
        let reader = AuthenticatedTeamToolRun {
            camp_id: thread_id.to_owned(),
            agent_id: "agent_1".into(),
            agent_run_id: first.agent_run_id.clone(),
            execution_epoch: 1,
        };
        let public_history = ThreadHistoryService
            .read(
                &mut db,
                &reader,
                &ThreadReadInput {
                    camp_id: None,
                    message_id: None,
                    thread: None,
                    before: None,
                    after: None,
                    limit: None,
                },
            )
            .unwrap();
        assert_eq!(public_history["items"].as_array().unwrap().len(), 1);
        assert!(!public_history.to_string().contains(private_body));
        let search = |db: &Database, query: &str| {
            ThreadHistoryService
                .search_camp(
                    db,
                    &reader,
                    &ThreadSearchInput {
                        camp_id: None,
                        query: query.into(),
                        limit: None,
                    },
                )
                .unwrap()
        };
        assert_eq!(search(&db, "first")["results"].as_array().unwrap().len(), 1);
        assert!(
            search(&db, private_body)["results"]
                .as_array()
                .unwrap()
                .is_empty()
        );
        let events = ReadModelService
            .events_since(&mut db, Some(thread_id), 0, 100)
            .unwrap();
        assert!(!events.events.is_empty());
        let public_events = serde_json::to_string(&events).unwrap();
        assert!(!public_events.contains(private_body));
        assert!(!public_events.contains(&discarded.id));

        let queued = send(&mut db, "second", vec![]);
        assert_eq!(queued.result.code, "thread.pending_input_queued");
        let mut excerpt: MessageQuoteSnapshot = serde_json::from_value(serde_json::json!({
            "version":1, "quoteId":"note-id", "format":"plain_text", "text":"提交改动", "capturedAt":"fixture"
        })).unwrap();
        assert_eq!(
            submit(&mut db, "", vec![], vec![excerpt.clone()])
                .result
                .code,
            "camp_message.empty_body"
        );
        excerpt.version = 2;
        excerpt.user_note = Some("another".into());
        assert_eq!(
            submit(&mut db, "", vec![], vec![excerpt.clone()])
                .result
                .code,
            "thread.pending_input_queued"
        );
        let path = workspace.join("source.txt");
        std::fs::write(&path, "test attachment").unwrap();
        let attachment =
            crate::local_attachment_source::observe_source_attachment(&path, "source.txt", None)
                .unwrap();
        assert_eq!(
            send(&mut db, "third", vec![attachment]).result.code,
            "thread.pending_input_queued"
        );
        {
            let projection = ReadModelService
                .camp_open_projection(&mut db, thread_id)
                .unwrap();
            assert_eq!(projection.messages.len(), 1);
            assert_eq!(projection.pending_inputs.len(), 3);
            assert_eq!(projection.pending_inputs[0].body, "second");
            assert_eq!(
                projection.pending_inputs[2].attachments[0].source_path,
                path.to_str().unwrap()
            );
            assert!(dispatch_ready(&mut db).unwrap().is_empty());
        }
        let current = runtime
            .load_agent_run_execution(&db, &first.agent_run_id, 1)
            .unwrap()
            .unwrap();
        let completed = runtime
            .succeed_agent_run(
                &mut db,
                &CommandEnvelope {
                    command_id: Uuid::new_v4().to_string(),
                    actor: adapter,
                    camp_id: Some(thread_id.to_owned()),
                    expected_versions: vec![],
                    execution_epoch: None,
                    payload: SucceedAgentRunCommand {
                        agent_run_id: first.agent_run_id.clone(),
                        expected_version: current.version,
                        execution_epoch: 1,
                        native_turn_id: "first-turn".into(),
                        final_output: String::new(),
                        missing_send_recovery_candidate: None,
                        ending_git_observation: None,
                    },
                },
            )
            .unwrap();
        assert_eq!(
            completed.result.status,
            CommandResultStatus::Applied,
            "{:?}",
            completed.result
        );
        // The run ended. Queued user input alone must keep the send preview busy.
        assert!(should_queue(db.connection(), thread_id).unwrap());
        {
            let mut idle = db.connection_mut().savepoint().unwrap();
            idle.execute(
                "DELETE FROM single_chat_pending_input WHERE thread_id=?1",
                [thread_id],
            )
            .unwrap();
            assert!(!should_queue(&idle, thread_id).unwrap());
            idle.rollback().unwrap();
        }
        assert_eq!(dispatch_ready(&mut db).unwrap(), [thread_id]);
        assert!(dispatch_ready(&mut db).unwrap().is_empty());
        let after_dispatch = ReadModelService
            .camp_open_projection(&mut db, thread_id)
            .unwrap();
        assert_eq!(after_dispatch.one_on_one_send_would_queue, Some(true));
        assert_eq!(after_dispatch.messages.len(), 2);
        assert_eq!(after_dispatch.messages.last().unwrap().body, "second");
        assert_eq!(after_dispatch.pending_inputs[0].body, "");
        assert_eq!(
            after_dispatch.pending_inputs[0].quotes,
            vec![excerpt.clone()]
        );
        let mut add = CommandEnvelope {
            command_id: Uuid::new_v4().to_string(),
            actor: actor.clone(),
            camp_id: Some(thread_id.to_owned()),
            execution_epoch: None,
            expected_versions: vec![],
            payload: AddThreadMemberCommand {
                camp_id: thread_id.to_owned(),
                agent_id: "agent_2".to_owned(),
                expected_membership_generation: generation,
                capability_overrides: json!({}),
                source: None,
            },
        };
        db.connection()
            .execute(
                "UPDATE camp SET archived_at=datetime('now') WHERE id=?1",
                [thread_id],
            )
            .unwrap();
        assert_eq!(
            service.add_camp_member(&mut db, &add).unwrap().result.code,
            "camp.archived"
        );
        assert!(dispatch_ready(&mut db).unwrap().is_empty());
        assert_eq!(list(db.connection(), thread_id).unwrap().len(), 2);
        db.connection()
            .execute("UPDATE camp SET archived_at=NULL WHERE id=?1", [thread_id])
            .unwrap();
        add.command_id = Uuid::new_v4().to_string();

        std::fs::remove_file(&path).unwrap();
        let rejected = service.add_camp_member(&mut db, &add).unwrap();
        assert_eq!(rejected.result.status, CommandResultStatus::Rejected);
        assert_eq!(rejected.result.code, "camp.pending_inputs_need_repair");
        let after_failure = ReadModelService
            .camp_open_projection(&mut db, thread_id)
            .unwrap();
        assert_eq!(after_failure.camp.conversation_shape, "one_on_one");
        assert_eq!(after_failure.camp.membership_generation, generation);
        assert_eq!(after_failure.members.len(), 1);
        assert_eq!(after_failure.messages.len(), 2);
        assert_eq!(after_failure.pending_inputs.len(), 2);
        std::fs::write(&path, "test attachment").unwrap();
        add.command_id = Uuid::new_v4().to_string();
        let accepted = service.add_camp_member(&mut db, &add).unwrap();
        assert_eq!(accepted.result.status, CommandResultStatus::Applied);
        let snapshot = ReadModelService.camp_snapshot(&mut db, thread_id).unwrap();
        assert_eq!(snapshot.camp.conversation_shape, "group");
        assert_eq!(snapshot.members.len(), 2);
        assert!(snapshot.pending_inputs.is_empty());
        assert_eq!(
            snapshot
                .messages
                .iter()
                .map(|m| m.body.as_str())
                .collect::<Vec<_>>(),
            ["first", "second", "", "third"]
        );
        assert!(
            snapshot
                .timeline
                .iter()
                .all(|event| event.event_type != "thread.pending_input_queued")
        );
        assert!(dispatch_ready(&mut db).unwrap().is_empty());
        let next = claim_next_round(&mut db);
        assert_eq!(next.conversation_id, first.conversation_id);
        assert_eq!(binding(&db), original_binding);
        assert_eq!(
            next.resumable_native_session_id(),
            Some("continued-one-on-one-session")
        );
        let claimed_bodies: Vec<String> = db.connection().prepare(
            "SELECT m.body FROM agent_run_input i JOIN camp_message m ON m.id=i.message_id WHERE i.agent_run_id=?1 ORDER BY i.ordinal"
        ).unwrap().query_map([&next.agent_run_id], |row| row.get(0)).unwrap().collect::<rusqlite::Result<_>>().unwrap();
        assert_eq!(claimed_bodies, ["second", "", "third"]);
        assert_eq!(snapshot.messages[2].quotes, vec![excerpt]);
        assert_eq!(
            remove(&mut db, "agent_2").result.status,
            CommandResultStatus::Accepted
        );
        let remaining = ReadModelService
            .camp_open_projection(&mut db, thread_id)
            .unwrap();
        assert_eq!(
            remaining
                .members
                .iter()
                .filter(|member| member.membership_status == "active")
                .count(),
            1
        );
        assert_eq!(remaining.camp.conversation_shape, "group");
    }
}

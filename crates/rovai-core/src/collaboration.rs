#[path = "message_mutation.rs"]
pub mod message_mutation;
#[path = "thread_pending_input.rs"]
pub(crate) mod thread_pending_input;
use crate::draft_client::DraftClient;
use crate::message_quote::{MessageQuoteSnapshot, QuoteStorage, load_quotes, store_quotes};
use std::{
    collections::{BTreeMap, BTreeSet, HashSet},
    path::Path,
};

use anyhow::{Context, Result};
use rusqlite::{Connection, OptionalExtension, Transaction, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use uuid::Uuid;

pub const DURABLE_TASK_CONTRACT_VERSION: u32 = 6;
const TRUSTED_MEMBERSHIP_SYSTEM_COMPONENTS: &[&str] = &["channel-membership-sync"];

use crate::{
    agent_profile::FrozenAgentRuntimeConfig,
    camp_attachment::{
        consume_prepared_attachments, consume_prepared_attachments_for_managed_ingest,
    },
    camp_attachment_publication::ThreadAttachmentPublicationCoordinator,
    camp_attachment_view::commit_publication_in_message_transaction,
    camp_content::{
        ComposerDocument, StructuredThreadMessageContent, StructuredThreadMessageSegment,
        canonical_content_digest, composer_document_to_content, has_all_members_mention,
        member_mention_ids, mentions_current_user, normalize_content, parse_composer_document_json,
        render_plain_text, validate_content, validate_user_authored_content,
    },
    camp_id::ThreadId,
    command::{
        ActorRef, CommandEnvelope, CommandExecution, CommandHandlerResult, DomainCommand,
        DomainCommandGateway, EntityReference, canonical_json_digest, erase_command_result_receipt,
        sealed,
    },
    context_index::index_camp_message,
    db::Database,
    delivery_queue::enqueue_message_deliveries,
    execution_budget::{
        ThreadTurnExecutionBudgetExhaustionReason, ThreadTurnExecutionBudgetRequest,
    },
    local_attachment_source::{
        LocalAttachmentSourceRef, parse_source_attachments, serialize_source_attachments,
        validate_source_attachments,
    },
    managed_attachment::{
        CommitManagedAttachmentIngest, ManagedAttachmentIngestSource, ManagedAttachmentService,
    },
};

#[cfg(test)]
use crate::camp_content::{composer_document_from_content, serialize_composer_document};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateThreadCommand {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub team: Option<crate::teams::TeamSelection>,
    pub name: Option<String>,
    pub project_binding_kind: ProjectBindingKind,
    pub project_path: String,
    pub member_agent_ids: Vec<String>,
    pub default_lead_agent_id: String,
    pub collaboration_mode: ThreadCollaborationMode,
    #[serde(default)]
    pub activation_state: ThreadActivationState,
}

impl CreateThreadCommand {
    fn initial_lead_id(&self) -> Option<&str> {
        (!self.default_lead_agent_id.is_empty()).then_some(self.default_lead_agent_id.as_str())
    }
}

#[cfg(test)]
impl CreateThreadCommand {
    pub fn for_test(project_path: String) -> Self {
        Self::for_test_with_members(project_path, &["agent_1"], "agent_1")
    }

    pub fn for_test_with_members(
        project_path: String,
        members: &[&str],
        default_lead: &str,
    ) -> Self {
        Self {
            team: None,
            name: None,
            project_binding_kind: ProjectBindingKind::Directory,
            project_path,
            member_agent_ids: members.iter().map(|member| (*member).to_string()).collect(),
            default_lead_agent_id: default_lead.to_string(),
            collaboration_mode: ThreadCollaborationMode::Peer,
            activation_state: ThreadActivationState::Active,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ConfigurePendingThread {
    pub(crate) thread_id: ThreadId,
    pub(crate) expected_version: i64,
    #[serde(default)]
    pub(crate) workspace_only: bool,
    pub(crate) configuration: CreateThreadCommand,
}

impl sealed::Sealed for ConfigurePendingThread {}
impl DomainCommand for ConfigurePendingThread {
    const TYPE: &'static str = "camp.pending_configure";
}

impl sealed::Sealed for CreateThreadCommand {}
impl DomainCommand for CreateThreadCommand {
    const TYPE: &'static str = "camp.create";
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProjectBindingKind {
    QuickChat,
    Directory,
}

impl ProjectBindingKind {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::QuickChat => "quick_chat",
            Self::Directory => "directory",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ThreadCollaborationMode {
    Peer,
    LeadCoordinated,
}

impl ThreadCollaborationMode {
    fn as_str(self) -> &'static str {
        match self {
            Self::Peer => "peer",
            Self::LeadCoordinated => "lead_coordinated",
        }
    }
}

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ThreadActivationState {
    Pending,
    #[default]
    Active,
}

impl ThreadActivationState {
    const fn as_str(self) -> &'static str {
        match self {
            Self::Pending => "pending",
            Self::Active => "active",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ThreadNameOrigin {
    Default,
    Generated,
    User,
}

impl ThreadNameOrigin {
    fn as_str(self) -> &'static str {
        match self {
            Self::Default => "default",
            Self::Generated => "generated",
            Self::User => "user",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RenameThreadCommand {
    #[serde(deserialize_with = "crate::camp_id::deserialize_camp_id_string")]
    #[serde(rename = "threadId", alias = "campId")]
    pub camp_id: String,
    pub title: String,
}

impl sealed::Sealed for RenameThreadCommand {}
impl DomainCommand for RenameThreadCommand {
    const TYPE: &'static str = "camp.rename";
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WithdrawThreadMessageCommand {
    #[serde(deserialize_with = "crate::camp_id::deserialize_camp_id_string")]
    #[serde(rename = "threadId", alias = "campId")]
    pub camp_id: String,
    pub message_id: String,
    pub expected_version: i64,
}

impl sealed::Sealed for WithdrawThreadMessageCommand {}
impl DomainCommand for WithdrawThreadMessageCommand {
    const TYPE: &'static str = "camp_message.withdraw";
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangeDefaultLeadCommand {
    #[serde(deserialize_with = "crate::camp_id::deserialize_camp_id_string")]
    #[serde(rename = "threadId", alias = "campId")]
    pub camp_id: String,
    pub successor_agent_id: String,
}

impl sealed::Sealed for ChangeDefaultLeadCommand {}
impl DomainCommand for ChangeDefaultLeadCommand {
    const TYPE: &'static str = "camp.default_lead.change";
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReconcileDefaultLeadCommand {
    #[serde(deserialize_with = "crate::camp_id::deserialize_camp_id_string")]
    #[serde(rename = "threadId", alias = "campId")]
    pub camp_id: String,
}

impl sealed::Sealed for ReconcileDefaultLeadCommand {}
impl DomainCommand for ReconcileDefaultLeadCommand {
    const TYPE: &'static str = "camp.default_lead.reconcile";
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeleteThreadCommand {
    #[serde(deserialize_with = "crate::camp_id::deserialize_camp_id_string")]
    #[serde(rename = "threadId", alias = "campId")]
    pub camp_id: String,
    #[serde(default)]
    pub workspace_disposition: MissionWorkspaceDisposition,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MissionWorkspaceDisposition {
    #[default]
    Retain,
    Cleanup,
}

impl sealed::Sealed for DeleteThreadCommand {}
impl DomainCommand for DeleteThreadCommand {
    const TYPE: &'static str = "camp.delete";
    const ALLOWED_WHILE_CAMP_DELETING: bool = true;
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscardPendingThreadCommand {
    #[serde(deserialize_with = "crate::camp_id::deserialize_camp_id_string")]
    #[serde(rename = "threadId", alias = "campId")]
    pub camp_id: String,
}

impl sealed::Sealed for DiscardPendingThreadCommand {}
impl DomainCommand for DiscardPendingThreadCommand {
    const TYPE: &'static str = "camp.pending.discard";
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddThreadMemberCommand {
    #[serde(deserialize_with = "crate::camp_id::deserialize_camp_id_string")]
    #[serde(rename = "threadId", alias = "campId")]
    pub camp_id: String,
    pub agent_id: String,
    pub expected_membership_generation: i64,
    #[serde(default = "empty_json_object")]
    pub capability_overrides: Value,
    #[serde(default)]
    pub source: Option<ThreadMembershipMutationSource>,
}

impl sealed::Sealed for AddThreadMemberCommand {}
impl DomainCommand for AddThreadMemberCommand {
    const TYPE: &'static str = "camp.member.add";
}

fn empty_json_object() -> Value {
    Value::Object(serde_json::Map::new())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThreadMembershipMutationSource {
    pub namespace: String,
    pub binding_id: String,
    pub reconciliation_generation: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoveThreadMemberCommand {
    #[serde(deserialize_with = "crate::camp_id::deserialize_camp_id_string")]
    #[serde(rename = "threadId", alias = "campId")]
    pub camp_id: String,
    pub agent_id: String,
    pub expected_membership_generation: i64,
    pub expected_membership_version: i64,
    #[serde(default)]
    pub replacement_default_lead_agent_id: Option<String>,
    #[serde(default)]
    pub reason: Option<String>,
    #[serde(default)]
    pub source: Option<ThreadMembershipMutationSource>,
}

impl sealed::Sealed for RemoveThreadMemberCommand {}
impl DomainCommand for RemoveThreadMemberCommand {
    const TYPE: &'static str = "camp.member.remove";
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ThreadMemberRemovalPreview {
    #[serde(rename = "threadId", alias = "campId")]
    pub camp_id: String,
    pub agent_id: String,
    pub display_name: String,
    pub membership_generation: i64,
    pub membership_version: i64,
    pub is_default_lead: bool,
    pub remaining_member_count: i64,
    pub next_default_lead_agent_id: Option<String>,
    pub non_terminal_agent_run_count: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub open_assigned_task_count: Option<i64>,
    pub pending_delivery_count: i64,
    pub running_delivery_count: i64,
    pub removable: bool,
    pub blocker_code: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecutionRequest {
    pub task_id: Option<String>,
    pub purpose: String,
    #[serde(default = "required_completion_role")]
    pub completion_role: String,
    #[serde(default)]
    pub budget: Option<ThreadTurnExecutionBudgetRequest>,
}

fn required_completion_role() -> String {
    "required".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SendUserThreadDraftCommand {
    #[serde(
        default,
        skip_serializing_if = "crate::draft_client::DraftClient::is_desktop"
    )]
    pub draft_client: DraftClient,
    #[serde(deserialize_with = "crate::camp_id::deserialize_camp_id_string")]
    #[serde(rename = "threadId", alias = "campId")]
    pub camp_id: String,
    pub draft_revision: i64,
    pub execution: Option<ExecutionRequest>,
}

impl sealed::Sealed for SendUserThreadDraftCommand {}
impl DomainCommand for SendUserThreadDraftCommand {
    const TYPE: &'static str = "camp.message.send_user_draft";
    fn draft_client(&self) -> Option<&DraftClient> {
        Some(&self.draft_client)
    }
}

/// One-shot local Composer submission. Editing state stays in the Renderer; Core
/// receives only the immutable content that this command publishes.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SendUserThreadMessageCommand {
    #[serde(default)]
    pub delivery_mode: crate::steer::UserDeliveryMode,
    #[serde(default)]
    pub steer_targets: Option<Vec<crate::steer::ActiveInputTarget>>,
    #[serde(deserialize_with = "crate::camp_id::deserialize_camp_id_string")]
    #[serde(rename = "threadId", alias = "campId")]
    pub camp_id: String,
    pub content: ComposerDocument,
    #[serde(default)]
    pub source_attachments: Vec<LocalAttachmentSourceRef>,
    #[serde(default)]
    pub quotes: Vec<MessageQuoteSnapshot>,
    #[serde(rename = "replyToThreadMessageId", alias = "replyToCampMessageId")]
    pub reply_to_camp_message_id: Option<String>,
    pub execution: Option<ExecutionRequest>,
}

impl sealed::Sealed for SendUserThreadMessageCommand {}
impl DomainCommand for SendUserThreadMessageCommand {
    const TYPE: &'static str = "camp.message.send_user";
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SendUserAutomationThreadMessageCommand {
    #[serde(deserialize_with = "crate::camp_id::deserialize_camp_id_string")]
    #[serde(rename = "threadId", alias = "campId")]
    pub camp_id: String,
    pub agent_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sender_agent_id: Option<String>,
    pub body: String,
    pub execution: Option<ExecutionRequest>,
}

impl sealed::Sealed for SendUserAutomationThreadMessageCommand {}
impl DomainCommand for SendUserAutomationThreadMessageCommand {
    const TYPE: &'static str = "camp.message.send_user_automation";
}

#[cfg(test)]
#[derive(Debug, Clone, Serialize)]
pub(crate) enum TestThreadMessageAddress {
    Default,
    Explicit {
        agent_ids: Vec<String>,
    },
    #[cfg(feature = "slow-tests")]
    Broadcast,
}

#[cfg(test)]
#[derive(Debug, Clone, Serialize)]
pub(crate) struct TestThreadMessageCommand {
    #[serde(rename = "threadId", alias = "campId")]
    pub camp_id: String,
    pub draft_revision: Option<i64>,
    pub body: String,
    pub prepared_attachment_ids: Vec<String>,
    pub address: TestThreadMessageAddress,
    #[serde(rename = "replyToThreadMessageId", alias = "replyToCampMessageId")]
    pub reply_to_camp_message_id: Option<String>,
    pub execution: Option<ExecutionRequest>,
}

#[cfg(all(test, feature = "slow-tests"))]
#[derive(Debug, Clone)]
pub(crate) struct TestThreadConversationCommand {
    pub project_binding_kind: ProjectBindingKind,
    pub project_path: String,
    pub body: String,
    pub address: TestThreadMessageAddress,
    pub purpose: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CreateTaskCommand {
    #[serde(deserialize_with = "crate::camp_id::deserialize_camp_id_string")]
    #[serde(rename = "threadId", alias = "campId")]
    pub camp_id: String,
    pub title: String,
    pub description: String,
    pub assignee_agent_id: String,
}

impl sealed::Sealed for CreateTaskCommand {}
impl DomainCommand for CreateTaskCommand {
    const TYPE: &'static str = "task.create";
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TaskStatus {
    Pending,
    InProgress,
    Blocked,
    Completed,
    Cancelled,
}

impl TaskStatus {
    fn as_str(self) -> &'static str {
        match self {
            Self::Pending => "pending",
            Self::InProgress => "in_progress",
            Self::Blocked => "blocked",
            Self::Completed => "completed",
            Self::Cancelled => "cancelled",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(tag = "operation", rename_all = "snake_case")]
pub enum TaskAssigneeUpdate {
    #[default]
    Unchanged,
    Assign {
        #[serde(rename = "agentId")]
        agent_id: String,
    },
    Clear,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UpdateTaskCommand {
    pub task_id: String,
    pub title: Option<String>,
    pub description: Option<String>,
    pub status: Option<TaskStatus>,
    #[serde(default)]
    pub assignee: TaskAssigneeUpdate,
    pub blocked_reason: Option<String>,
    pub completion_summary: Option<String>,
    pub cancel_reason: Option<String>,
}

impl sealed::Sealed for UpdateTaskCommand {}
impl DomainCommand for UpdateTaskCommand {
    const TYPE: &'static str = "task.update";
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskRecord {
    #[serde(rename = "taskId")]
    pub id: String,
    #[serde(rename = "threadId", alias = "campId")]
    pub camp_id: String,
    pub title: String,
    pub description: String,
    #[serde(skip)]
    pub(crate) acceptance_criteria: Vec<String>,
    pub status: TaskStatus,
    pub assignee_agent_id: Option<String>,
    pub blocked_reason: Option<String>,
    pub completion_summary: Option<String>,
    pub cancel_reason: Option<String>,
    pub created_by_type: String,
    pub created_by_id: String,
    pub source_agent_run_id: Option<String>,
    pub closed_by_type: Option<String>,
    pub closed_by_id: Option<String>,
    pub closed_by_agent_run_id: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub closed_at: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(tag = "mode", rename_all = "snake_case")]
pub enum TaskAssigneeFilter {
    #[default]
    Any,
    Unassigned,
    Agent {
        #[serde(rename = "agentId")]
        agent_id: String,
    },
}

#[derive(Debug, Clone, Default)]
pub struct TaskListQuery {
    pub statuses: Option<Vec<TaskStatus>>,
    pub assignee: TaskAssigneeFilter,
    pub limit: usize,
    pub cursor: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskDetail {
    #[serde(flatten)]
    pub task: TaskRecord,
    pub available_actions: Vec<String>,
}

pub type TaskQueryItem = TaskDetail;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskListItem {
    pub task_id: String,
    pub title: String,
    pub status: TaskStatus,
    pub assignee_agent_id: Option<String>,
    pub available_actions: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskListPage {
    pub tasks: Vec<TaskListItem>,
    pub next_cursor: Option<String>,
    pub truncated: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct TaskListRow {
    task_id: String,
    title: String,
    status: TaskStatus,
    assignee_agent_id: Option<String>,
    created_at: String,
}

#[derive(Debug, Default)]
pub struct CollaborationService {
    gateway: DomainCommandGateway,
}

impl CollaborationService {
    pub fn validate_send_message_input(command: &SendUserThreadDraftCommand) -> Result<()> {
        validate_camp_message_input(command)
    }

    pub fn send_user_camp_message(
        &self,
        database: &mut Database,
        envelope: &CommandEnvelope<SendUserThreadMessageCommand>,
    ) -> Result<CommandExecution> {
        self.send_user_camp_message_with_files(database, envelope, None)
    }

    pub fn send_user_camp_message_with_files(
        &self,
        database: &mut Database,
        envelope: &CommandEnvelope<SendUserThreadMessageCommand>,
        files: Option<&crate::project_file_reference::Preflight>,
    ) -> Result<CommandExecution> {
        crate::web_upload::protect_for_send(database, &envelope.payload.source_attachments)?;
        let command = SendUserThreadDraftCommand {
            draft_client: DraftClient::default(),
            camp_id: envelope.payload.camp_id.clone(),
            draft_revision: 1,
            execution: envelope.payload.execution.clone(),
        };
        self.execute_user_camp_message(
            database,
            envelope,
            &command,
            UserThreadMessageAttachmentCommit {
                legacy_publication_operation_id: None,
                managed_ingest_intent_id: None,
                source: UserThreadMessageSource::Inline(
                    &envelope.payload.quotes,
                    envelope.payload.delivery_mode,
                    envelope.payload.steer_targets.as_deref(),
                ),
            },
            |transaction| {
                let content = if let Some(files) = files {
                    match files.publish(transaction, &command.camp_id, &envelope.payload.content)? {
                        Ok(content) => content,
                        Err(rejection) => return Ok(Err(rejection)),
                    }
                } else {
                    let content = composer_document_to_content(&envelope.payload.content)?;
                    validate_user_authored_content(&content)?;
                    content
                };
                if let Some(rejection) =
                    invite_pending_thread_mentions(transaction, envelope, &content)?
                {
                    return Ok(Err(rejection));
                }
                load_structured_content_submission(
                    transaction,
                    &command.camp_id,
                    content,
                    envelope.payload.source_attachments.clone(),
                    envelope.payload.reply_to_camp_message_id.clone(),
                    false,
                    Vec::new(),
                )
            },
        )
    }

    pub fn withdraw_camp_message(
        &self,
        database: &mut Database,
        envelope: &CommandEnvelope<WithdrawThreadMessageCommand>,
    ) -> Result<CommandExecution> {
        self.gateway.execute(database, envelope, |transaction| {
            let ActorRef::User { user_id } = &envelope.actor else {
                return Ok(rejected(
                    "message.withdraw_user_required",
                    "Only the local Principal can withdraw a Composer message",
                ));
            };
            if user_id != crate::current_user::CURRENT_USER_ID
                || envelope.camp_id.as_deref() != Some(envelope.payload.camp_id.as_str())
                || envelope.payload.message_id.trim().is_empty()
                || envelope.payload.expected_version < 1
            {
                return Ok(rejected(
                    "message.withdraw_invalid",
                    "The message withdrawal identity is invalid",
                ));
            }
            let message = transaction
                .query_row(
                    r#"
                    SELECT author_type, author_id, origin_kind, recall_state,
                           version, source_operation_id
                    FROM camp_message
                    WHERE id = ?1 AND camp_id = ?2 AND tombstoned_at IS NULL
                    "#,
                    params![envelope.payload.message_id, envelope.payload.camp_id],
                    |row| {
                        Ok((
                            row.get::<_, String>(0)?,
                            row.get::<_, String>(1)?,
                            row.get::<_, String>(2)?,
                            row.get::<_, String>(3)?,
                            row.get::<_, i64>(4)?,
                            row.get::<_, Option<String>>(5)?,
                        ))
                    },
                )
                .optional()?;
            let Some((
                author_type,
                author_id,
                origin_kind,
                recall_state,
                version,
                source_command_id,
            )) = message
            else {
                return Ok(rejected(
                    "message.not_found",
                    "Thread message does not exist",
                ));
            };
            if author_type != "user"
                || author_id != crate::current_user::CURRENT_USER_ID
                || origin_kind != "local_composer"
            {
                return Ok(rejected(
                    "message.withdraw_ineligible",
                    "Only a local Composer message can be withdrawn",
                ));
            }
            if recall_state != "recallable" {
                return Ok(rejected(
                    if recall_state == "withdrawn" {
                        "message.withdrawn"
                    } else {
                        "message.withdraw_too_late"
                    },
                    "The message has crossed an Agent recognition boundary",
                ));
            }
            if version != envelope.payload.expected_version {
                return Ok(rejected(
                    "message.withdraw_stale",
                    "The Thread message changed before withdrawal",
                ));
            }
            let source_command_id = source_command_id
                .filter(|value| !value.trim().is_empty())
                .context("recallable Composer message has no publication command identity")?;
            if !message_mutation::capabilities(transaction, &envelope.payload.message_id)?
                .can_withdraw
            {
                return Ok(rejected(
                    "message.withdraw_too_late",
                    "The message has crossed an Agent recognition boundary",
                ));
            }

            let now = chrono::Utc::now().to_rfc3339();
            transaction.execute(
                r#"
                UPDATE camp_message_delivery
                SET status = 'cancelled', failure_code = 'message_withdrawn',
                    ended_at = ?2, version = version + 1, updated_at = ?2
                WHERE message_id = ?1 AND status = 'waiting'
                "#,
                params![envelope.payload.message_id, now],
            )?;
            transaction.execute(
                "DELETE FROM camp_message_reference WHERE camp_message_id = ?1",
                [&envelope.payload.message_id],
            )?;
            transaction.execute(
                "DELETE FROM camp_message_mention WHERE camp_message_id = ?1",
                [&envelope.payload.message_id],
            )?;
            transaction.execute(
                "DELETE FROM camp_message_attachment_ref WHERE camp_message_id = ?1",
                [&envelope.payload.message_id],
            )?;
            transaction.execute(
                "DELETE FROM message_attachment WHERE camp_message_id = ?1",
                [&envelope.payload.message_id],
            )?;
            let changed = transaction.execute(
                r#"
                UPDATE camp_message
                SET body = '', structured_content_json = '[]', quotes_json = '[]',
                    content_digest = 'erased', source_attachments_json = '[]',
                    reply_to_camp_message_id = NULL,
                    recipient_presentation_json = '{}',
                    recall_state = 'withdrawn', withdrawn_by_id = ?3,
                    withdrawn_at = ?4, version = version + 1, updated_at = ?4
                WHERE id = ?1 AND camp_id = ?2
                  AND recall_state = 'recallable' AND version = ?5
                "#,
                params![
                    envelope.payload.message_id,
                    envelope.payload.camp_id,
                    user_id,
                    now,
                    envelope.payload.expected_version,
                ],
            )?;
            if changed != 1 {
                return Ok(rejected(
                    "message.withdraw_stale",
                    "The Thread message changed before withdrawal",
                ));
            }
            erase_command_result_receipt(
                transaction,
                &source_command_id,
                SendUserThreadMessageCommand::TYPE,
                &envelope.actor,
                &envelope.payload.camp_id,
                &envelope.payload.message_id,
            )?;
            append_domain_event(
                transaction,
                "camp_message.withdrawn",
                Some(&envelope.payload.camp_id),
                Some(("camp_message", &envelope.payload.message_id)),
                &envelope.actor,
                None,
                &json!({
                    "messageId": envelope.payload.message_id,
                    "withdrawnAt": now,
                }),
            )?;
            crate::message_changes::record(
                transaction,
                &envelope.payload.camp_id,
                true,
                std::slice::from_ref(&envelope.payload.message_id),
            );
            Ok(CommandHandlerResult::applied(
                "message.withdrawn",
                json!({
                    "messageId": envelope.payload.message_id,
                    "status": "withdrawn",
                }),
                Some(EntityReference {
                    entity_type: "camp_message".to_string(),
                    entity_id: envelope.payload.message_id.clone(),
                }),
            ))
        })
    }

    #[cfg(test)]
    pub(crate) fn send_test_camp_message(
        &self,
        database: &mut Database,
        envelope: &CommandEnvelope<TestThreadMessageCommand>,
    ) -> Result<CommandExecution> {
        let draft_revision = if let Some(revision) = envelope.payload.draft_revision {
            revision
        } else {
            let mut content = match &envelope.payload.address {
                TestThreadMessageAddress::Default => Vec::new(),
                TestThreadMessageAddress::Explicit { agent_ids } => agent_ids
                    .iter()
                    .cloned()
                    .map(|agent_id| StructuredThreadMessageSegment::MemberMention { agent_id })
                    .collect(),
                #[cfg(feature = "slow-tests")]
                TestThreadMessageAddress::Broadcast => {
                    vec![StructuredThreadMessageSegment::AllMembersMention]
                }
            };
            content.push(StructuredThreadMessageSegment::Text {
                text: envelope.payload.body.clone(),
            });
            let content = normalize_content(content);
            validate_user_authored_content(&content)?;
            let composer_document = composer_document_from_content(&content)?;
            let now = chrono::Utc::now();
            let expires_at = (now + chrono::Duration::hours(24)).to_rfc3339();
            database.connection().execute(
                r#"
                INSERT INTO camp_composer_draft(
                    camp_id, body, structured_content_json, revision,
                    reply_to_camp_message_id, recipient_selection_required,
                    created_at, updated_at, expires_at
                ) VALUES (?1, ?2, ?3, 1, ?4, 0, ?5, ?5, ?6)
                ON CONFLICT(camp_id, client_id) DO UPDATE SET
                    body = excluded.body,
                    structured_content_json = excluded.structured_content_json,
                    reply_to_camp_message_id = excluded.reply_to_camp_message_id,
                    recipient_selection_required = 0,
                    revision = camp_composer_draft.revision + 1,
                    updated_at = excluded.updated_at,
                    expires_at = excluded.expires_at
                "#,
                params![
                    envelope.payload.camp_id,
                    envelope.payload.body,
                    serialize_composer_document(&composer_document)?,
                    envelope.payload.reply_to_camp_message_id,
                    now.to_rfc3339(),
                    expires_at,
                ],
            )?;
            database.connection().query_row(
                "SELECT revision FROM camp_composer_draft WHERE camp_id = ?1 AND client_id = 'desktop'",
                [&envelope.payload.camp_id],
                |row| row.get(0),
            )?
        };
        let command = CommandEnvelope {
            command_id: envelope.command_id.clone(),
            actor: envelope.actor.clone(),
            camp_id: envelope.camp_id.clone(),
            expected_versions: envelope.expected_versions.clone(),
            execution_epoch: envelope.execution_epoch,
            payload: SendUserThreadDraftCommand {
                draft_client: DraftClient::default(),
                camp_id: envelope.payload.camp_id.clone(),
                draft_revision,
                execution: envelope.payload.execution.clone(),
            },
        };
        // This fixture constructs already-admitted messages for scheduler and
        // historical migration owners. Composer admission is exercised through
        // the production send entry point in pending_camp_input::tests.
        let mut execution = self.execute_user_camp_message(
            database,
            &command,
            &command.payload,
            UserThreadMessageAttachmentCommit {
                legacy_publication_operation_id: None,
                managed_ingest_intent_id: None,
                source: UserThreadMessageSource::FixtureComposer,
            },
            |transaction| {
                load_structured_draft_submission(
                    &command.payload.draft_client,
                    transaction,
                    &command.payload.camp_id,
                    command.payload.draft_revision,
                )
            },
        )?;
        if execution.result.status != crate::command::CommandResultStatus::Rejected {
            let agent_run_ids =
                crate::delivery_queue::claim_waiting_delivery_batches(database, 100)?;
            if let Some(payload) = execution.result.payload.as_object_mut() {
                payload.insert("agentRunIds".to_string(), json!(agent_run_ids));
            }
        }
        Ok(execution)
    }

    #[cfg(all(test, feature = "slow-tests"))]
    pub(crate) fn create_test_camp_conversation(
        &self,
        database: &mut Database,
        envelope: &CommandEnvelope<TestThreadConversationCommand>,
    ) -> Result<CommandExecution> {
        let profiles = {
            let mut statement = database.connection().prepare(
                r#"
                SELECT id,
                       default_runtime_installation_id IS NOT NULL
                       AND default_model_selection_json IS NOT NULL
                       AND default_permission_config_json IS NOT NULL
                FROM agent_profile
                WHERE profile_status = 'present'
                ORDER BY member_order, id
                "#,
            )?;
            statement
                .query_map([], |row| {
                    Ok((row.get::<_, String>(0)?, row.get::<_, bool>(1)?))
                })?
                .collect::<rusqlite::Result<Vec<_>>>()?
        };
        let default_lead_agent_id = profiles
            .iter()
            .find_map(|(agent_id, configured)| configured.then_some(agent_id.clone()))
            .or_else(|| profiles.first().map(|(agent_id, _)| agent_id.clone()))
            .context("test Thread requires at least one present member")?;
        let member_agent_ids = profiles
            .iter()
            .map(|(agent_id, _)| agent_id.clone())
            .collect::<Vec<_>>();
        let created = self.create_camp(
            database,
            &CommandEnvelope {
                command_id: format!("{}:camp", envelope.command_id),
                actor: envelope.actor.clone(),
                camp_id: None,
                expected_versions: envelope.expected_versions.clone(),
                execution_epoch: envelope.execution_epoch,
                payload: CreateThreadCommand {
                    team: None,
                    name: None,
                    project_binding_kind: envelope.payload.project_binding_kind,
                    project_path: envelope.payload.project_path.clone(),
                    member_agent_ids,
                    default_lead_agent_id,
                    collaboration_mode: ThreadCollaborationMode::Peer,
                    activation_state: ThreadActivationState::Active,
                },
            },
        )?;
        if created.result.status == crate::command::CommandResultStatus::Rejected {
            return Ok(created);
        }
        let camp_id = created.result.payload["threadId"]
            .as_str()
            .context("test Thread creation returned no Thread ID")?
            .to_string();
        let mut sent = self.send_test_camp_message(
            database,
            &CommandEnvelope {
                command_id: format!("{}:message", envelope.command_id),
                actor: envelope.actor.clone(),
                camp_id: Some(camp_id.clone()),
                expected_versions: envelope.expected_versions.clone(),
                execution_epoch: envelope.execution_epoch,
                payload: TestThreadMessageCommand {
                    camp_id: camp_id.clone(),
                    draft_revision: None,
                    body: envelope.payload.body.clone(),
                    prepared_attachment_ids: Vec::new(),
                    address: envelope.payload.address.clone(),
                    reply_to_camp_message_id: None,
                    execution: Some(ExecutionRequest {
                        task_id: None,
                        purpose: envelope.payload.purpose.clone(),
                        completion_role: required_completion_role(),
                        budget: None,
                    }),
                },
            },
        )?;
        if let Some(payload) = sent.result.payload.as_object_mut() {
            payload.insert("threadId".to_string(), Value::String(camp_id));
        }
        Ok(sent)
    }

    pub(crate) fn configure_pending_thread(
        &self,
        database: &mut Database,
        envelope: &CommandEnvelope<ConfigurePendingThread>,
    ) -> Result<CommandExecution> {
        self.gateway.execute(database, envelope, |tx| {
            let input = &envelope.payload;
            let id = input.thread_id.as_str();
            if !matches!(envelope.actor, ActorRef::User { .. }) {
                return Ok(rejected("camp.user_required", "Only a User can configure a pending Thread"));
            }
            let pending: bool = tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM camp WHERE id=?1 AND activation_state='pending'
                    AND version=?2 AND archived_at IS NULL AND deletion_operation_id IS NULL)",
                params![id, input.expected_version], |row| row.get(0),
            )?;
            if !pending {
                return Ok(rejected("camp.pending_changed", "The pending Thread changed or was already sent"));
            }
            validate_project_path(&input.configuration.project_path)?;
            let next_version = input.expected_version + 1;
            let now = chrono::Utc::now().to_rfc3339();
            let payload = json!({
                "threadId": id,
                "version": next_version,
                "projectPath": input.configuration.project_path
            });
            if input.workspace_only {
                tx.execute(
                    "UPDATE camp SET project_binding_kind=?2,project_path=?3,version=?4,updated_at=?5 WHERE id=?1",
                    params![id, input.configuration.project_binding_kind.as_str(),
                        input.configuration.project_path, next_version, now],
                )?;
                return Ok(CommandHandlerResult::applied("camp.pending_configured", payload, None));
            }
            let (configuration, guidance) = match resolve_initial_roster(tx, &input.configuration, &[])? {
                Ok(result) => result,
                Err(rejection) => return Ok(rejection),
            };
            tx.execute(
                "UPDATE camp SET project_binding_kind=?2,project_path=?3,default_lead_agent_id=?4,
                   conversation_shape=?5, membership_generation=membership_generation+1,version=version+1,updated_at=?6
                 WHERE id=?1",
                params![id, configuration.project_binding_kind.as_str(), configuration.project_path,
                    configuration.initial_lead_id(), initial_conversation_shape(&configuration), now],
            )?;
            tx.execute("DELETE FROM camp_member WHERE camp_id=?1", [id])?;
            for member in &configuration.member_agent_ids {
                tx.execute(
                    "INSERT INTO camp_member(camp_id,agent_id,capability_overrides_json,status,version,joined_at)
                      VALUES(?1,?2,'{}','active',1,?3)",
                    params![id,member,now],
                )?;
            }
            tx.execute("DELETE FROM thread_team_bootstrap WHERE camp_id=?1", [id])?;
            if let Some(guidance) = guidance {
                tx.execute("INSERT INTO thread_team_bootstrap(camp_id,guidance) VALUES(?1,?2)", params![id,guidance])?;
            }
            Ok(CommandHandlerResult::applied("camp.pending_configured", payload, None))
        })
    }

    pub fn create_camp(
        &self,
        database: &mut Database,
        envelope: &CommandEnvelope<CreateThreadCommand>,
    ) -> Result<CommandExecution> {
        validate_project_path(&envelope.payload.project_path)?;
        let camp_id = ThreadId::new();
        self.gateway.execute(database, envelope, |transaction| {
            create_camp_in_tx(
                transaction,
                &envelope.actor,
                envelope.execution_epoch,
                &envelope.payload,
                &camp_id,
                &[],
            )
        })
    }

    pub fn rename_camp(
        &self,
        database: &mut Database,
        envelope: &CommandEnvelope<RenameThreadCommand>,
    ) -> Result<CommandExecution> {
        let title = normalize_camp_name(&envelope.payload.title);
        if envelope.payload.title.trim().is_empty() {
            anyhow::bail!("Thread title must not be empty");
        }
        self.gateway.execute(database, envelope, |transaction| {
            if !matches!(envelope.actor, ActorRef::User { .. }) {
                return Ok(rejected(
                    "camp.rename_user_required",
                    "Only a User can rename a Thread",
                ));
            }
            if transaction.query_row(
                "SELECT EXISTS(SELECT 1 FROM mission WHERE camp_id=?1)",
                [&envelope.payload.camp_id],
                |r| r.get::<_, bool>(0),
            )? {
                return Ok(rejected(
                    "mission.use_mission_update",
                    "Rename a Mission through mission.update",
                ));
            }
            if title.chars().count() > CAMP_NAME_MAX_SCALARS {
                return Ok(rejected(
                    "camp.name_too_long",
                    "Thread name must not exceed 80 Unicode scalar values",
                ));
            }
            let version = transaction
                .query_row(
                    "SELECT version FROM camp WHERE id = ?1",
                    [&envelope.payload.camp_id],
                    |row| row.get::<_, i64>(0),
                )
                .optional()?;
            let Some(version) = version else {
                return Ok(rejected("camp.not_found", "Thread does not exist"));
            };
            if camp_is_pending(transaction, &envelope.payload.camp_id)? {
                return Ok(rejected(
                    "camp.pending_activation_required",
                    "A pending Thread must be activated by its first message",
                ));
            }
            let now = chrono::Utc::now().to_rfc3339();
            transaction.execute(
                r#"
                UPDATE camp
                SET title = ?2, name_origin = 'user',
                    version = version + 1, updated_at = ?3
                WHERE id = ?1
                "#,
                params![envelope.payload.camp_id, title, now,],
            )?;
            append_domain_event(
                transaction,
                "camp.renamed",
                Some(&envelope.payload.camp_id),
                Some(("camp", &envelope.payload.camp_id)),
                &envelope.actor,
                envelope.execution_epoch,
                &json!({ "title": title, "version": version + 1 }),
            )?;
            Ok(CommandHandlerResult::applied(
                "camp.renamed",
                json!({
                    "threadId": envelope.payload.camp_id,
                    "title": title,
                    "version": version + 1,
                }),
                Some(EntityReference {
                    entity_type: "camp".to_string(),
                    entity_id: envelope.payload.camp_id.clone(),
                }),
            ))
        })
    }

    pub fn change_default_lead(
        &self,
        database: &mut Database,
        envelope: &CommandEnvelope<ChangeDefaultLeadCommand>,
    ) -> Result<CommandExecution> {
        self.gateway.execute(database, envelope, |transaction| {
            let version = transaction
                .query_row(
                    "SELECT version FROM camp WHERE id = ?1",
                    [&envelope.payload.camp_id],
                    |row| row.get::<_, i64>(0),
                )
                .optional()?;
            let Some(version) = version else {
                return Ok(rejected("camp.not_found", "Thread does not exist"));
            };
            if camp_is_pending(transaction, &envelope.payload.camp_id)? {
                return Ok(rejected(
                    "camp.pending_activation_required",
                    "A pending Thread must be activated by its first message",
                ));
            }
            if !actor_has_capability(
                transaction,
                &envelope.actor,
                envelope.execution_epoch,
                &envelope.payload.camp_id,
                "camp.default_lead.change",
            )? {
                return Ok(rejected(
                    "command.capability_denied",
                    "Actor lacks camp.default_lead.change",
                ));
            }
            if !is_active_member(
                transaction,
                &envelope.payload.camp_id,
                &envelope.payload.successor_agent_id,
            )? {
                return Ok(rejected(
                    "camp.default_lead_unavailable",
                    "Default Lead must be an active Thread member",
                ));
            }
            let now = chrono::Utc::now().to_rfc3339();
            transaction.execute(
                r#"
                UPDATE camp
                SET default_lead_agent_id = ?2, version = version + 1, updated_at = ?3
                WHERE id = ?1
                "#,
                params![
                    envelope.payload.camp_id,
                    envelope.payload.successor_agent_id,
                    now,
                ],
            )?;
            append_domain_event(
                transaction,
                "camp.default_lead_changed",
                Some(&envelope.payload.camp_id),
                Some(("agent_profile", &envelope.payload.successor_agent_id)),
                &envelope.actor,
                envelope.execution_epoch,
                &json!({
                    "successorAgentId": envelope.payload.successor_agent_id,
                    "version": version + 1,
                }),
            )?;
            Ok(CommandHandlerResult::applied(
                "camp.default_lead_changed",
                json!({
                    "threadId": envelope.payload.camp_id,
                    "defaultLeadAgentId": envelope.payload.successor_agent_id,
                    "version": version + 1,
                }),
                Some(EntityReference {
                    entity_type: "camp".to_string(),
                    entity_id: envelope.payload.camp_id.clone(),
                }),
            ))
        })
    }

    pub fn reconcile_default_lead(
        &self,
        database: &mut Database,
        envelope: &CommandEnvelope<ReconcileDefaultLeadCommand>,
    ) -> Result<CommandExecution> {
        self.gateway.execute(database, envelope, |transaction| {
            if !matches!(envelope.actor, ActorRef::User { .. }) {
                return Ok(rejected(
                    "camp.default_lead_reconcile_user_required",
                    "Only a User can reconcile a Thread default Lead",
                ));
            }
            let camp = transaction
                .query_row(
                    "SELECT default_lead_agent_id, version FROM camp WHERE id = ?1",
                    [&envelope.payload.camp_id],
                    |row| Ok((row.get::<_, Option<String>>(0)?, row.get::<_, i64>(1)?)),
                )
                .optional()?;
            let Some((current_lead, version)) = camp else {
                return Ok(rejected("camp.not_found", "Thread does not exist"));
            };
            if camp_is_pending(transaction, &envelope.payload.camp_id)? {
                return Ok(rejected(
                    "camp.pending_activation_required",
                    "A pending Thread must be activated by its first message",
                ));
            }

            if let Some(current_lead_id) = current_lead.as_deref()
                && is_active_member(transaction, &envelope.payload.camp_id, current_lead_id)?
            {
                return Ok(CommandHandlerResult::applied(
                    "camp.default_lead_unchanged",
                    json!({
                        "threadId": envelope.payload.camp_id,
                        "defaultLeadAgentId": current_lead_id,
                        "version": version,
                    }),
                    Some(EntityReference {
                        entity_type: "camp".to_string(),
                        entity_id: envelope.payload.camp_id.clone(),
                    }),
                ));
            }

            let successor = transaction
                .query_row(
                    r#"
                    SELECT camp_member.agent_id
                    FROM camp_member
                    JOIN agent_profile
                      ON agent_profile.id = camp_member.agent_id
                    WHERE camp_member.camp_id = ?1
                      AND camp_member.status = 'active'
                      AND camp_member.leave_requested_at IS NULL
                      AND agent_profile.profile_status = 'present'
                    ORDER BY agent_profile.member_order ASC, agent_profile.id ASC
                    LIMIT 1
                    "#,
                    [&envelope.payload.camp_id],
                    |row| row.get::<_, String>(0),
                )
                .optional()?;
            if successor == current_lead {
                return Ok(CommandHandlerResult::applied(
                    "camp.default_lead_unchanged",
                    json!({
                        "threadId": envelope.payload.camp_id,
                        "defaultLeadAgentId": successor,
                        "version": version,
                    }),
                    Some(EntityReference {
                        entity_type: "camp".to_string(),
                        entity_id: envelope.payload.camp_id.clone(),
                    }),
                ));
            }
            let now = chrono::Utc::now().to_rfc3339();
            transaction.execute(
                r#"
                UPDATE camp
                SET default_lead_agent_id = ?2, version = version + 1, updated_at = ?3
                WHERE id = ?1 AND version = ?4
                "#,
                params![envelope.payload.camp_id, successor, now, version,],
            )?;
            append_domain_event(
                transaction,
                "camp.default_lead_reconciled",
                Some(&envelope.payload.camp_id),
                Some(("camp", &envelope.payload.camp_id)),
                &envelope.actor,
                envelope.execution_epoch,
                &json!({
                    "previousDefaultLeadAgentId": current_lead,
                    "defaultLeadAgentId": successor,
                    "version": version + 1,
                }),
            )?;
            Ok(CommandHandlerResult::applied(
                "camp.default_lead_reconciled",
                json!({
                    "threadId": envelope.payload.camp_id,
                    "defaultLeadAgentId": successor,
                    "version": version + 1,
                }),
                Some(EntityReference {
                    entity_type: "camp".to_string(),
                    entity_id: envelope.payload.camp_id.clone(),
                }),
            ))
        })
    }

    pub fn discard_pending_camp(
        &self,
        database: &mut Database,
        envelope: &CommandEnvelope<DiscardPendingThreadCommand>,
    ) -> Result<CommandExecution> {
        self.gateway.execute(database, envelope, |transaction| {
            if !matches!(envelope.actor, ActorRef::User { .. }) {
                return Ok(rejected(
                    "camp.pending_discard_user_required",
                    "Only a User can discard a pending Thread",
                ));
            }
            let state = transaction
                .query_row(
                    r#"
                    SELECT activation_state, last_message_sequence
                    FROM camp WHERE id = ?1
                    "#,
                    [&envelope.payload.camp_id],
                    |row| Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?)),
                )
                .optional()?;
            let Some((activation_state, last_message_sequence)) = state else {
                return Ok(CommandHandlerResult::applied(
                    "camp.pending_absent",
                    json!({
                        "threadId": envelope.payload.camp_id,
                        "discarded": false,
                    }),
                    None,
                ));
            };
            if activation_state != "pending" {
                return Ok(rejected(
                    "camp.pending_discard_active",
                    "An active Thread cannot be discarded as a draft",
                ));
            }
            let meaningful_draft: bool = transaction.query_row(
                r#"
                SELECT
                    EXISTS(
                        SELECT 1 FROM camp_composer_draft
                        WHERE camp_id = ?1
                          AND (
                            length(trim(body)) > 0
                            OR reply_to_camp_message_id IS NOT NULL
                          )
                    )
                    OR EXISTS(
                        SELECT 1 FROM prepared_attachment WHERE camp_id = ?1
                    )
                "#,
                [&envelope.payload.camp_id],
                |row| row.get(0),
            )?;
            let has_domain_facts: bool = transaction.query_row(
                r#"
                SELECT
                    ?2 <> 0
                    OR EXISTS(
                        SELECT 1 FROM event_log
                        WHERE camp_id = ?1 AND event_type <> 'command.result'
                    )
                    OR EXISTS(SELECT 1 FROM camp_message WHERE camp_id = ?1)
                    OR EXISTS(SELECT 1 FROM camp_turn WHERE camp_id = ?1)
                    OR EXISTS(SELECT 1 FROM task WHERE camp_id = ?1)
                    OR EXISTS(SELECT 1 FROM conversation WHERE camp_id = ?1)
                "#,
                params![envelope.payload.camp_id, last_message_sequence],
                |row| row.get(0),
            )?;
            let local_draft_present: bool = transaction.query_row(
                "SELECT EXISTS(SELECT 1 FROM pending_camp_draft_presence WHERE camp_id=?1)",
                [&envelope.payload.camp_id],
                |row| row.get(0),
            )?;
            if meaningful_draft || local_draft_present || has_domain_facts {
                return Ok(CommandHandlerResult::rejected(
                    "camp.pending_not_empty",
                    json!({ "threadId": envelope.payload.camp_id }),
                ));
            }
            delete_camp_aggregate(transaction, &envelope.payload.camp_id)?;
            Ok(CommandHandlerResult::applied(
                "camp.pending_discarded",
                json!({
                    "threadId": envelope.payload.camp_id,
                    "discarded": true,
                }),
                None,
            ))
        })
    }

    pub fn snapshot_pending_camps_for_startup_cleanup(
        &self,
        database: &Database,
        created_before: &str,
    ) -> Result<Vec<String>> {
        let mut statement = database
            .connection()
            .prepare("SELECT id FROM camp WHERE activation_state = 'pending' AND created_at < ?1 ORDER BY id LIMIT 32")?;
        Ok(statement
            .query_map([created_before], |row| row.get(0))?
            .collect::<rusqlite::Result<_>>()?)
    }

    pub fn discard_empty_pending_camps_on_startup(
        &self,
        database: &mut Database,
        candidate_camp_ids: &[String],
    ) -> Result<Vec<String>> {
        let transaction = database.connection_mut().transaction()?;
        let camp_ids = {
            let mut statement = transaction.prepare(
                r#"
                SELECT camp.id
                FROM camp
                WHERE camp.activation_state = 'pending'
                  AND NOT EXISTS(SELECT 1 FROM pending_camp_draft_presence WHERE camp_id=camp.id)
                  AND camp.id IN (SELECT value FROM json_each(?1))
                  AND camp.last_message_sequence = 0
                  AND NOT EXISTS(
                      SELECT 1 FROM event_log
                      WHERE camp_id = camp.id AND event_type <> 'command.result'
                  )
                  AND NOT EXISTS(
                      SELECT 1 FROM camp_composer_draft
                      WHERE camp_id = camp.id
                        AND (
                          length(trim(body)) > 0
                          OR reply_to_camp_message_id IS NOT NULL
                        )
                  )
                  AND NOT EXISTS(
                      SELECT 1 FROM prepared_attachment WHERE camp_id = camp.id
                  )
                "#,
            )?;
            statement
                .query_map([serde_json::to_string(candidate_camp_ids)?], |row| {
                    row.get::<_, String>(0)
                })?
                .collect::<rusqlite::Result<Vec<_>>>()?
        };
        for camp_id in &camp_ids {
            delete_camp_aggregate(&transaction, camp_id)?;
        }
        transaction.commit()?;
        Ok(camp_ids)
    }

    pub fn add_camp_member(
        &self,
        database: &mut Database,
        envelope: &CommandEnvelope<AddThreadMemberCommand>,
    ) -> Result<CommandExecution> {
        validate_capability_overrides(&envelope.payload.capability_overrides)?;
        if envelope.payload.expected_membership_generation < 1 {
            anyhow::bail!("expectedMembershipGeneration must be a positive Core revision");
        }
        let result = self.gateway.execute(database, envelope, |transaction| {
            add_camp_member_in_tx(transaction, envelope)
        });
        match result {
            Err(error) if error.is::<thread_pending_input::PendingInputNeedsRepair>() => {
                // Record the rejection after the member and queued messages have rolled back.
                self.gateway.execute(database, envelope, |_| {
                    Ok(rejected(
                        "camp.pending_inputs_need_repair",
                        &error.to_string(),
                    ))
                })
            }
            result => result,
        }
    }

    pub fn camp_member_removal_preview(
        &self,
        database: &Database,
        camp_id: &str,
        agent_id: &str,
    ) -> Result<Option<ThreadMemberRemovalPreview>> {
        let connection = database.connection();
        let target = connection
            .query_row(
                r#"
                SELECT profile.display_name, member.version,
                       camp.membership_generation,
                       camp.default_lead_agent_id,
                       member.status
                FROM camp_member AS member
                JOIN camp ON camp.id = member.camp_id
                JOIN agent_profile AS profile ON profile.id = member.agent_id
                WHERE member.camp_id = ?1 AND member.agent_id = ?2
                "#,
                params![camp_id, agent_id],
                |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, i64>(1)?,
                        row.get::<_, i64>(2)?,
                        row.get::<_, Option<String>>(3)?,
                        row.get::<_, String>(4)?,
                    ))
                },
            )
            .optional()?;
        let Some((display_name, membership_version, membership_generation, default_lead, status)) =
            target
        else {
            return Ok(None);
        };
        let remaining_member_count: i64 = connection.query_row(
            r#"
            SELECT COUNT(*)
            FROM camp_member
            JOIN agent_profile ON agent_profile.id = camp_member.agent_id
            WHERE camp_member.camp_id = ?1
              AND camp_member.agent_id <> ?2
              AND camp_member.status = 'active'
              AND camp_member.leave_requested_at IS NULL
              AND agent_profile.profile_status <> 'removed'
            "#,
            params![camp_id, agent_id],
            |row| row.get(0),
        )?;
        let next_default_lead_agent_id = if default_lead.as_deref() == Some(agent_id) {
            connection
                .query_row(
                    r#"
                    SELECT member.agent_id
                    FROM camp_member AS member
                    JOIN agent_profile AS profile ON profile.id = member.agent_id
                    WHERE member.camp_id = ?1 AND member.agent_id <> ?2
                      AND member.status = 'active'
                      AND member.leave_requested_at IS NULL
                      AND profile.profile_status = 'present'
                    ORDER BY profile.member_order, profile.id
                    LIMIT 1
                    "#,
                    params![camp_id, agent_id],
                    |row| row.get::<_, String>(0),
                )
                .optional()?
        } else {
            None
        };
        let affected_deliveries =
            camp_membership_affected_deliveries(connection, camp_id, agent_id, membership_version)?;
        let legacy_non_terminal_agent_run_count = camp_membership_affected_run_ids(
            connection,
            camp_id,
            agent_id,
            membership_version,
            &affected_deliveries,
        )?
        .len() as i64;
        let batch_non_terminal_agent_run_count: i64 = connection.query_row(
            r#"
            SELECT COUNT(*)
            FROM agent_run AS run
            JOIN conversation ON conversation.id = run.conversation_id
            WHERE run.camp_id = ?1 AND conversation.agent_id = ?2
              AND run.invocation_kind = 'batch'
              AND run.status IN ('queued', 'running', 'waiting')
              AND EXISTS (
                  SELECT 1 FROM agent_run_input AS input
                  JOIN camp_message_delivery AS delivery ON delivery.id = input.delivery_id
                  WHERE input.agent_run_id = run.id
                    AND delivery.recipient_membership_version_at_admission = ?3
              )
            "#,
            params![camp_id, agent_id, membership_version],
            |row| row.get(0),
        )?;
        let non_terminal_agent_run_count =
            legacy_non_terminal_agent_run_count + batch_non_terminal_agent_run_count;
        let open_assigned_task_count = crate::task_capability::enabled(connection)?
            .then(|| {
                connection.query_row(
                    r#"
            SELECT COUNT(*) FROM task
            WHERE camp_id = ?1 AND assignee_agent_id = ?2
              AND status IN ('pending', 'in_progress', 'blocked')
            "#,
                    params![camp_id, agent_id],
                    |row| row.get::<_, i64>(0),
                )
            })
            .transpose()?;
        let legacy_pending_delivery_count = affected_deliveries
            .iter()
            .filter(|delivery| delivery.status == "pending")
            .count() as i64;
        let legacy_running_delivery_count = affected_deliveries
            .iter()
            .filter(|delivery| delivery.status == "running")
            .count() as i64;
        let (batch_pending_delivery_count, batch_running_delivery_count): (i64, i64) = connection
            .query_row(
            r#"
                SELECT
                    COALESCE(SUM(status = 'waiting'), 0),
                    COALESCE(SUM(status = 'claimed'), 0)
                FROM camp_message_delivery
                WHERE camp_id = ?1 AND recipient_agent_id = ?2
                  AND recipient_membership_version_at_admission = ?3
                "#,
            params![camp_id, agent_id, membership_version],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )?;
        let pending_delivery_count = legacy_pending_delivery_count + batch_pending_delivery_count;
        let running_delivery_count = legacy_running_delivery_count + batch_running_delivery_count;
        let removable = status == "active";
        Ok(Some(ThreadMemberRemovalPreview {
            camp_id: camp_id.to_string(),
            agent_id: agent_id.to_string(),
            display_name,
            membership_generation,
            membership_version,
            is_default_lead: default_lead.as_deref() == Some(agent_id),
            remaining_member_count,
            next_default_lead_agent_id,
            non_terminal_agent_run_count,
            open_assigned_task_count,
            pending_delivery_count,
            running_delivery_count,
            removable,
            blocker_code: (!removable).then(|| "camp.member_not_active".to_string()),
        }))
    }

    pub fn remove_camp_member(
        &self,
        database: &mut Database,
        envelope: &CommandEnvelope<RemoveThreadMemberCommand>,
    ) -> Result<CommandExecution> {
        if envelope.payload.expected_membership_generation < 1
            || envelope.payload.expected_membership_version < 1
        {
            anyhow::bail!("membership versions must be positive Core revisions");
        }
        if envelope
            .payload
            .reason
            .as_deref()
            .is_some_and(|reason| reason.trim().is_empty() || reason.chars().count() > 160)
        {
            anyhow::bail!("membership removal reason must be 1-160 characters");
        }
        let mut settled_run_ids = Vec::new();
        let execution = self.gateway.execute(database, envelope, |transaction| {
            let camp = transaction
                .query_row(
                    "SELECT membership_generation FROM camp WHERE id = ?1",
                    [&envelope.payload.camp_id],
                    |row| row.get::<_, i64>(0),
                )
                .optional()?;
            let Some(membership_generation) = camp else {
                return Ok(rejected("camp.not_found", "Thread does not exist"));
            };
            if camp_is_pending(transaction, &envelope.payload.camp_id)? {
                return Ok(rejected(
                    "camp.pending_activation_required",
                    "A pending Thread must be activated by its first message",
                ));
            }
            if !actor_has_capability(
                transaction,
                &envelope.actor,
                envelope.execution_epoch,
                &envelope.payload.camp_id,
                "camp.member.manage",
            )? {
                return Ok(rejected(
                    "command.capability_denied",
                    "Actor lacks camp.member.manage",
                ));
            }
            if let Some(rejection) = validate_membership_mutation_source(
                transaction,
                &envelope.actor,
                &envelope.payload.camp_id,
                envelope.payload.source.as_ref(),
            )? {
                return Ok(rejection);
            }
            if thread_pending_input::is_one_on_one(transaction, &envelope.payload.camp_id)? {
                return Ok(rejected("camp.one_on_one_last_member", "A one-on-one Thread must keep its only member"));
            }
            let member = transaction
                .query_row(
                    r#"
                    SELECT member.status, member.version, camp.default_lead_agent_id
                    FROM camp_member AS member
                    JOIN camp ON camp.id = member.camp_id
                    WHERE member.camp_id = ?1 AND member.agent_id = ?2
                    "#,
                    params![envelope.payload.camp_id, envelope.payload.agent_id],
                    |row| {
                        Ok((
                            row.get::<_, String>(0)?,
                            row.get::<_, i64>(1)?,
                            row.get::<_, Option<String>>(2)?,
                        ))
                    },
                )
                .optional()?;
            let Some((status, membership_version, default_lead_agent_id)) = member else {
                return Ok(rejected(
                    "camp.member_not_found",
                    "Agent is not a member of this Thread",
                ));
            };
            if status != "active" {
                return Ok(CommandHandlerResult::rejected(
                    "camp.member_not_active",
                    json!({
                        "message": "Agent is no longer an active member of this Thread",
                        "membershipVersion": membership_version,
                        "membershipGeneration": membership_generation,
                    }),
                ));
            }
            if membership_generation != envelope.payload.expected_membership_generation {
                return Ok(membership_generation_conflict(membership_generation));
            }
            if membership_version != envelope.payload.expected_membership_version {
                return Ok(CommandHandlerResult::rejected(
                    "camp.membership_version_conflict",
                    json!({ "currentMembershipVersion": membership_version }),
                ));
            }
            if default_lead_agent_id.as_deref() == Some(envelope.payload.agent_id.as_str()) {
                if let Some(replacement) = envelope
                    .payload
                    .replacement_default_lead_agent_id
                    .as_deref()
                {
                    let replacement_valid: bool = transaction.query_row(
                        r#"
                        SELECT EXISTS(
                            SELECT 1
                            FROM camp_member
                            JOIN agent_profile ON agent_profile.id = camp_member.agent_id
                            WHERE camp_member.camp_id = ?1
                              AND camp_member.agent_id = ?2
                              AND camp_member.agent_id <> ?3
                              AND camp_member.status = 'active'
                              AND camp_member.leave_requested_at IS NULL
                              AND agent_profile.profile_status = 'present'
                        )
                        "#,
                        params![
                            envelope.payload.camp_id,
                            replacement,
                            envelope.payload.agent_id
                        ],
                        |row| row.get(0),
                    )?;
                    if !replacement_valid {
                        return Ok(rejected(
                            "camp.default_lead_unavailable",
                            "Replacement Default Lead must be another active Thread member",
                        ));
                    }
                }
            } else if envelope
                .payload
                .replacement_default_lead_agent_id
                .is_some()
            {
                return Ok(rejected(
                    "camp.default_lead_replacement_not_applicable",
                    "A replacement Default Lead is only valid when removing the current Default Lead",
                ));
            }
            let now = chrono::Utc::now().to_rfc3339();
            let reason = envelope
                .payload
                .reason
                .as_deref()
                .unwrap_or("removed_from_camp");
            let outcome = end_camp_membership(
                transaction,
                &envelope.payload.camp_id,
                &envelope.payload.agent_id,
                envelope
                    .payload
                    .replacement_default_lead_agent_id
                    .as_deref(),
                reason,
                &envelope.command_id,
                &envelope.actor,
                envelope.execution_epoch,
                &now,
            )?;
            settled_run_ids = outcome.affected_run_ids.clone();
            advance_membership_source_generation(
                transaction,
                &envelope.actor,
                &envelope.payload.camp_id,
                envelope.payload.source.as_ref(),
                &now,
            )?;
            Ok(CommandHandlerResult::accepted(
                "camp.member_removed",
                json!({
                    "threadId": envelope.payload.camp_id,
                    "agentId": envelope.payload.agent_id,
                    "membershipStatus": "left",
                    "membershipVersion": outcome.membership_version,
                    "membershipGeneration": outcome.membership_generation,
                    "changed": true,
                    "cancelRequestedRunCount": outcome.cancel_requested_run_count,
                    "cancelledDeliveryCount": outcome.cancelled_delivery_count,
                    "releasedTaskCount": outcome.released_task_count,
                    "nextDefaultLeadAgentId": outcome.next_default_lead_agent_id,
                    "reconciliationId": outcome.reconciliation_id,
                    "reconciliationStatus": outcome.reconciliation_status,
                }),
                Some(EntityReference {
                    entity_type: "camp_member".to_string(),
                    entity_id: format!(
                        "{}:{}",
                        envelope.payload.camp_id, envelope.payload.agent_id
                    ),
                }),
            ))
        })?;
        crate::runtime::pump_targets_after_runs_terminal(database, &settled_run_ids)?;
        Ok(execution)
    }

    pub fn create_task(
        &self,
        database: &mut Database,
        envelope: &CommandEnvelope<CreateTaskCommand>,
    ) -> Result<CommandExecution> {
        self.gateway.execute(database, envelope, |transaction| {
            if !crate::task_capability::enabled(transaction)? {
                return Ok(rejected(crate::task_capability::DISABLED_CODE, crate::task_capability::DISABLED_MESSAGE));
            }
            if matches!(envelope.actor, ActorRef::System { .. }) {
                return Ok(rejected(
                    "task.actor_not_allowed",
                    "System components cannot create business Tasks",
                ));
            }
            if matches!(envelope.actor, ActorRef::Agent { .. })
                && (!actor_can_write_camp(
                    transaction,
                    &envelope.actor,
                    envelope.execution_epoch,
                    &envelope.payload.camp_id,
                )? || !actor_is_default_lead(
                    transaction,
                    &envelope.payload.camp_id,
                    &envelope.actor,
                )?)
            {
                return Ok(rejected(
                    "task.create_forbidden",
                    "Only the current Thread Default Lead can create a Task",
                ));
            }
            validate_task_input(&envelope.payload)?;
            let title = envelope.payload.title.trim().to_string();
            let description = envelope.payload.description.trim().to_string();
            let task_id = Uuid::new_v4().to_string();
            if envelope.camp_id.as_deref() != Some(envelope.payload.camp_id.as_str()) {
                return Ok(rejected(
                    "task.camp_mismatch",
                    "Task is outside the command Thread",
                ));
            }
            let camp_exists = transaction
                .query_row(
                    "SELECT 1 FROM camp WHERE id = ?1",
                    [&envelope.payload.camp_id],
                    |row| row.get::<_, i64>(0),
                )
                .optional()?;
            if camp_exists.is_none() {
                return Ok(rejected("camp.not_found", "Thread does not exist"));
            }
            if camp_is_pending(transaction, &envelope.payload.camp_id)? {
                return Ok(rejected(
                    "camp.pending_activation_required",
                    "A pending Thread must be activated by its first message",
                ));
            }
            if !is_current_camp_member(
                transaction,
                &envelope.payload.camp_id,
                &envelope.payload.assignee_agent_id,
            )? {
                return Ok(rejected(
                    "task.assignee_unavailable",
                    "Task assignee is not a current Thread member",
                ));
            }

            let open_task_count: i64 = transaction.query_row(
                "SELECT COUNT(*) FROM task WHERE camp_id = ?1 AND status IN ('pending', 'in_progress', 'blocked')",
                [&envelope.payload.camp_id],
                |row| row.get(0),
            )?;
            if open_task_count >= 512 {
                return Ok(rejected(
                    "task.camp_capacity_exceeded",
                    "Thread already has 512 non-terminal Tasks",
                ));
            }

            let now = chrono::Utc::now().to_rfc3339();
            let (created_by_type, created_by_id, source_agent_run_id) =
                task_creator_parts(&envelope.actor)?;
            if let Some(source_agent_run_id) = source_agent_run_id {
                let source_task_count: i64 = transaction.query_row(
                    "SELECT COUNT(*) FROM task WHERE source_agent_run_id = ?1",
                    [source_agent_run_id],
                    |row| row.get(0),
                )?;
                if source_task_count >= 32 {
                    return Ok(rejected(
                        "task.source_run_capacity_exceeded",
                        "Source AgentRun already created 32 Tasks",
                    ));
                }
            }
            transaction.execute(
                r#"
                INSERT INTO task(
                    id, camp_id, title, description, acceptance_criteria_json, status,
                    assignee_agent_id, created_by_type, created_by_id,
                    source_agent_run_id,
                    blocked_reason, completion_summary, cancel_reason,
                    closed_by_type, closed_by_id, closed_by_agent_run_id,
                    created_at, updated_at, closed_at
                ) VALUES (
                    ?1, ?2, ?3, ?4, ?5, 'pending',
                    ?6, ?7, ?8, ?9,
                    NULL, NULL, NULL, NULL, NULL, NULL,
                    ?10, ?10, NULL
                )
                "#,
                params![
                    task_id,
                    envelope.payload.camp_id,
                    title,
                    description,
                    "[]",
                    envelope.payload.assignee_agent_id,
                    created_by_type,
                    created_by_id,
                    source_agent_run_id,
                    now,
                ],
            )?;
            append_domain_event(
                transaction,
                "task.created",
                Some(&envelope.payload.camp_id),
                Some(("task", &task_id)),
                &envelope.actor,
                envelope.execution_epoch,
                &json!({
                    "status": "pending",
                    "assigneeAgentId": envelope.payload.assignee_agent_id,
                }),
            )?;
            let detail = load_task_detail(
                transaction,
                &task_id,
                &envelope.actor,
                matches!(envelope.actor, ActorRef::User { .. })
                    || actor_is_default_lead(
                        transaction,
                        &envelope.payload.camp_id,
                        &envelope.actor,
                    )?,
            )?
            .context("new Task is missing")?;
            Ok(CommandHandlerResult::applied(
                "task.created",
                serde_json::to_value(detail)?,
                Some(EntityReference {
                    entity_type: "task".to_string(),
                    entity_id: task_id.clone(),
                }),
            ))
        })
    }

    pub fn update_task(
        &self,
        database: &mut Database,
        envelope: &CommandEnvelope<UpdateTaskCommand>,
    ) -> Result<CommandExecution> {
        validate_task_update_input(&envelope.payload)?;
        self.gateway.execute(database, envelope, |transaction| {
            if !crate::task_capability::enabled(transaction)? {
                return Ok(rejected(crate::task_capability::DISABLED_CODE, crate::task_capability::DISABLED_MESSAGE));
            }
            let task = load_task_record(transaction, &envelope.payload.task_id)?;
            let Some(mut projected) = task else {
                return Ok(rejected("task.not_found", "Task does not exist"));
            };
            if envelope.camp_id.as_deref() != Some(projected.camp_id.as_str()) {
                return Ok(rejected("task.not_found", "Task does not exist"));
            }
            if camp_is_pending(transaction, &projected.camp_id)? {
                return Ok(rejected(
                    "camp.pending_activation_required",
                    "A pending Thread must be activated by its first message",
                ));
            }
            let scope = match task_read_scope(
                transaction,
                &projected.camp_id,
                &envelope.actor,
                envelope.execution_epoch,
            ) {
                Ok(scope) => scope,
                Err(_) => return Ok(rejected("task.not_found", "Task does not exist")),
            };
            if !scope.can_read(&projected) {
                return Ok(rejected("task.not_found", "Task does not exist"));
            }
            if matches!(projected.status, TaskStatus::Completed | TaskStatus::Cancelled) {
                return Ok(rejected(
                    "task.terminal",
                    "Completed or cancelled Tasks are immutable",
                ));
            }
            if matches!(envelope.actor, ActorRef::System { .. }) {
                return Ok(rejected(
                    "task.actor_not_allowed",
                    "System components cannot update business Tasks",
                ));
            }
            let is_default_lead = actor_is_default_lead(
                transaction,
                &projected.camp_id,
                &envelope.actor,
            )?;
            let can_update_any = matches!(envelope.actor, ActorRef::User { .. }) || is_default_lead;
            if !can_update_any
                && (!agent_can_update_task(
                    &envelope.actor,
                    projected.assignee_agent_id.as_deref(),
                ) || !assignee_update_fields_allowed(&envelope.payload))
            {
                return Ok(rejected(
                    "task.update_forbidden",
                    "An Assignee can update only its own execution-state fields; the User or current Default Lead owns Task responsibility definition",
                ));
            }
            let next_assignee = match &envelope.payload.assignee {
                TaskAssigneeUpdate::Unchanged => projected.assignee_agent_id.clone(),
                TaskAssigneeUpdate::Assign { agent_id } => {
                    if !is_current_camp_member(transaction, &projected.camp_id, agent_id)? {
                        return Ok(rejected(
                            "task.assignee_unavailable",
                            "Task assignee is not a current Thread member",
                        ));
                    }
                    Some(agent_id.clone())
                }
                TaskAssigneeUpdate::Clear => None,
            };
            let original = projected.clone();
            projected.assignee_agent_id = next_assignee;
            if let Some(title) = &envelope.payload.title {
                projected.title = title.trim().to_string();
            }
            if let Some(description) = &envelope.payload.description {
                let description = description.trim().to_string();
                if description
                    != synthesize_task_description(
                        &projected.description,
                        &projected.acceptance_criteria,
                    )
                {
                    projected.description = description;
                    projected.acceptance_criteria.clear();
                }
            }
            if let Some(status) = envelope.payload.status {
                projected.status = status;
            }
            if !can_update_any
                && !assignee_transition_allowed(original.status, projected.status)
            {
                return Ok(rejected(
                    "task.update_forbidden",
                    "Assignee status transition is outside execution-state authority",
                ));
            }
            projected.blocked_reason = if projected.status == TaskStatus::Blocked {
                envelope
                    .payload
                    .blocked_reason
                    .as_deref()
                    .map(str::trim)
                    .map(str::to_string)
                    .or(original.blocked_reason.clone())
            } else {
                None
            };
            projected.completion_summary = if projected.status == TaskStatus::Completed {
                envelope
                    .payload
                    .completion_summary
                    .as_deref()
                    .map(str::trim)
                    .map(str::to_string)
            } else {
                None
            };
            projected.cancel_reason = if projected.status == TaskStatus::Cancelled {
                envelope
                    .payload
                    .cancel_reason
                    .as_deref()
                    .map(str::trim)
                    .map(str::to_string)
            } else {
                None
            };
            if projected.status != TaskStatus::Blocked && envelope.payload.blocked_reason.is_some()
                || projected.status != TaskStatus::Completed
                    && envelope.payload.completion_summary.is_some()
                || projected.status != TaskStatus::Cancelled && envelope.payload.cancel_reason.is_some()
            {
                return Ok(rejected(
                    "task.invalid_projected_state",
                    "Status notes are only valid for their matching final status",
                ));
            }
            if matches!(envelope.payload.assignee, TaskAssigneeUpdate::Clear)
                && projected.status != TaskStatus::Pending
            {
                return Ok(rejected(
                    "task.invalid_projected_state",
                    "Clearing the assignee requires final status pending",
                ));
            }
            if let Err(message) = validate_projected_task(&projected) {
                return Ok(rejected("task.invalid_projected_state", &message));
            }

            let changed = task_business_fields_changed(&original, &projected);
            if !changed {
                let detail = public_task_detail(
                    original,
                    task_available_actions(&envelope.actor, &projected, can_update_any),
                );
                let mut value = serde_json::to_value(detail)?;
                value["changed"] = json!(false);
                return Ok(CommandHandlerResult::applied(
                    "task.unchanged",
                    value,
                    Some(EntityReference {
                        entity_type: "task".to_string(),
                        entity_id: envelope.payload.task_id.clone(),
                    }),
                ));
            }
            let now = chrono::Utc::now().to_rfc3339();
            if matches!(projected.status, TaskStatus::Completed | TaskStatus::Cancelled) {
                let (closed_by_type, closed_by_id, closed_by_agent_run_id) =
                    task_creator_parts(&envelope.actor)?;
                projected.closed_by_type = Some(closed_by_type.to_string());
                projected.closed_by_id = Some(closed_by_id.to_string());
                projected.closed_by_agent_run_id = closed_by_agent_run_id.map(str::to_string);
                projected.closed_at = Some(now.clone());
            } else {
                projected.closed_by_type = None;
                projected.closed_by_id = None;
                projected.closed_by_agent_run_id = None;
                projected.closed_at = None;
            }
            let updated = transaction.execute(
                r#"
                UPDATE task
                SET title = ?2, description = ?3, acceptance_criteria_json = ?4,
                    status = ?5, assignee_agent_id = ?6,
                    blocked_reason = ?7, completion_summary = ?8, cancel_reason = ?9,
                    closed_by_type = ?10, closed_by_id = ?11,
                    closed_by_agent_run_id = ?12, closed_at = ?13,
                    updated_at = ?14
                WHERE id = ?1
                "#,
                params![
                    envelope.payload.task_id,
                    projected.title,
                    projected.description,
                    serde_json::to_string(&projected.acceptance_criteria)?,
                    projected.status.as_str(),
                    projected.assignee_agent_id,
                    projected.blocked_reason,
                    projected.completion_summary,
                    projected.cancel_reason,
                    projected.closed_by_type,
                    projected.closed_by_id,
                    projected.closed_by_agent_run_id,
                    projected.closed_at,
                    now,
                ],
            )?;
            if updated != 1 {
                anyhow::bail!("Task disappeared during its update transaction");
            }
            append_domain_event(
                transaction,
                "task.updated",
                Some(&projected.camp_id),
                Some(("task", &envelope.payload.task_id)),
                &envelope.actor,
                envelope.execution_epoch,
                &json!({
                    "previousStatus": original.status,
                    "status": projected.status,
                    "assigneeAgentId": projected.assignee_agent_id,
                }),
            )?;
            if original.status != projected.status {
                crate::notification::record_status_transition(transaction, &envelope.actor, crate::notification::StatusTransition {
                    kind: "task", id: &envelope.payload.task_id, camp_id: &projected.camp_id,
                    status: projected.status.as_str(), source_message_id: None,
                })?;
            }
            let detail = load_task_detail(
                transaction,
                &envelope.payload.task_id,
                &envelope.actor,
                can_update_any,
            )?
            .context("updated Task is missing")?;
            let mut value = serde_json::to_value(detail)?;
            value["changed"] = json!(true);
            Ok(CommandHandlerResult::applied(
                "task.updated",
                value,
                Some(EntityReference {
                    entity_type: "task".to_string(),
                    entity_id: envelope.payload.task_id.clone(),
                }),
            ))
        })
    }

    pub fn list_visible_tasks(
        &self,
        database: &Database,
        camp_id: &str,
        actor: &ActorRef,
        execution_epoch: Option<i64>,
    ) -> Result<Vec<TaskRecord>> {
        crate::task_capability::require_enabled(database.connection())?;
        let scope = task_read_scope(database.connection(), camp_id, actor, execution_epoch)?;
        let mut statement = database.connection().prepare(
            r#"
            SELECT id, camp_id, title, description, acceptance_criteria_json, status,
                   assignee_agent_id, blocked_reason, completion_summary, cancel_reason,
                   created_by_type, created_by_id, source_agent_run_id,
                   closed_by_type, closed_by_id, closed_by_agent_run_id,
                   created_at, updated_at, closed_at
            FROM task
            WHERE camp_id = ?1
            ORDER BY created_at DESC, id DESC
            "#,
        )?;
        let rows = statement.query_map([camp_id], task_record_from_row)?;
        let mut tasks = Vec::new();
        for row in rows {
            let mut task = row?;
            if scope.can_read(&task) {
                task.description =
                    synthesize_task_description(&task.description, &task.acceptance_criteria);
                tasks.push(task);
            }
        }
        Ok(tasks)
    }

    pub fn query_visible_tasks(
        &self,
        database: &Database,
        camp_id: &str,
        actor: &ActorRef,
        execution_epoch: Option<i64>,
        query: &TaskListQuery,
    ) -> Result<TaskListPage> {
        crate::task_capability::require_enabled(database.connection())?;
        let can_update_any = matches!(actor, ActorRef::User { .. })
            || actor_is_default_lead(database.connection(), camp_id, actor)?;
        task_read_scope(database.connection(), camp_id, actor, execution_epoch)?;
        let mut statuses = query.statuses.clone().unwrap_or_else(|| {
            vec![
                TaskStatus::Pending,
                TaskStatus::InProgress,
                TaskStatus::Blocked,
            ]
        });
        let mut seen_statuses = BTreeSet::new();
        statuses.retain(|status| seen_statuses.insert(*status));
        if statuses.is_empty() {
            anyhow::bail!("task.invalid_status_filter: statuses must not be empty");
        }
        let limit = if query.limit == 0 {
            50
        } else {
            query.limit.clamp(1, 100)
        };
        let cursor = query
            .cursor
            .as_deref()
            .map(decode_task_cursor)
            .transpose()?;
        let status_values = statuses
            .iter()
            .map(|status| status.as_str())
            .collect::<Vec<_>>();
        let status_placeholders = (0..status_values.len())
            .map(|index| format!("?{}", index + 2))
            .collect::<Vec<_>>()
            .join(", ");
        let mut sql = format!(
            "SELECT id, title, status, assignee_agent_id, created_at FROM task WHERE camp_id = ?1 AND status IN ({status_placeholders})"
        );
        let mut values: Vec<rusqlite::types::Value> = vec![camp_id.to_string().into()];
        values.extend(
            status_values
                .into_iter()
                .map(|value| value.to_string().into()),
        );
        match &query.assignee {
            TaskAssigneeFilter::Any => {}
            TaskAssigneeFilter::Unassigned => sql.push_str(" AND assignee_agent_id IS NULL"),
            TaskAssigneeFilter::Agent { agent_id } => {
                sql.push_str(" AND assignee_agent_id = ?");
                values.push(agent_id.clone().into());
            }
        }
        if let Some((created_at, id)) = &cursor {
            sql.push_str(" AND (created_at < ? OR (created_at = ? AND id < ?))");
            values.push(created_at.clone().into());
            values.push(created_at.clone().into());
            values.push(id.clone().into());
        }
        sql.push_str(" ORDER BY created_at DESC, id DESC LIMIT ?");
        values.push(((limit + 1) as i64).into());
        let mut statement = database.connection().prepare(&sql)?;
        let mut matching = statement
            .query_map(rusqlite::params_from_iter(values), task_list_row_from_row)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let truncated = matching.len() > limit;
        matching.truncate(limit);
        let next_cursor = truncated
            .then(|| {
                matching
                    .last()
                    .map(|task| encode_task_cursor(&task.created_at, &task.task_id))
            })
            .flatten();
        let tasks = matching
            .into_iter()
            .map(|task| task_list_item(actor, task, can_update_any))
            .collect();
        Ok(TaskListPage {
            tasks,
            next_cursor,
            truncated,
        })
    }

    pub fn get_visible_task(
        &self,
        database: &Database,
        camp_id: &str,
        task_id: &str,
        actor: &ActorRef,
        execution_epoch: Option<i64>,
    ) -> Result<Option<TaskQueryItem>> {
        crate::task_capability::require_enabled(database.connection())?;
        let can_update_any = matches!(actor, ActorRef::User { .. })
            || actor_is_default_lead(database.connection(), camp_id, actor)?;
        let scope = task_read_scope(database.connection(), camp_id, actor, execution_epoch)?;
        let task = database
            .connection()
            .query_row(
                r#"
                SELECT id, camp_id, title, description, acceptance_criteria_json, status,
                       assignee_agent_id, blocked_reason, completion_summary, cancel_reason,
                       created_by_type, created_by_id, source_agent_run_id,
                       closed_by_type, closed_by_id, closed_by_agent_run_id,
                       created_at, updated_at, closed_at
                FROM task
                WHERE id = ?1 AND camp_id = ?2
                "#,
                params![task_id, camp_id],
                task_record_from_row,
            )
            .optional()?;
        Ok(task
            .filter(|candidate| scope.can_read(candidate))
            .map(|task| {
                let available_actions = task_available_actions(actor, &task, can_update_any);
                public_task_detail(task, available_actions)
            }))
    }

    #[cfg(test)]
    pub fn send_user_camp_draft(
        &self,
        database: &mut Database,
        envelope: &CommandEnvelope<SendUserThreadDraftCommand>,
    ) -> Result<CommandExecution> {
        self.send_user_camp_draft_with_publication(database, envelope, None)
    }

    pub fn send_user_camp_draft_with_managed_ingest(
        &self,
        database: &mut Database,
        envelope: &CommandEnvelope<SendUserThreadDraftCommand>,
        managed_attachment_ingest_intent_id: Option<&str>,
    ) -> Result<CommandExecution> {
        self.execute_user_camp_message(
            database,
            envelope,
            &envelope.payload,
            UserThreadMessageAttachmentCommit {
                legacy_publication_operation_id: None,
                managed_ingest_intent_id: managed_attachment_ingest_intent_id,
                source: UserThreadMessageSource::Composer,
            },
            |transaction| {
                load_structured_draft_submission(
                    &envelope.payload.draft_client,
                    transaction,
                    &envelope.payload.camp_id,
                    envelope.payload.draft_revision,
                )
            },
        )
    }

    #[cfg(test)]
    pub fn send_user_camp_draft_with_publication(
        &self,
        database: &mut Database,
        envelope: &CommandEnvelope<SendUserThreadDraftCommand>,
        attachment_publication_operation_id: Option<&str>,
    ) -> Result<CommandExecution> {
        self.execute_user_camp_message(
            database,
            envelope,
            &envelope.payload,
            UserThreadMessageAttachmentCommit {
                legacy_publication_operation_id: attachment_publication_operation_id,
                managed_ingest_intent_id: None,
                source: UserThreadMessageSource::Composer,
            },
            |transaction| {
                load_structured_draft_submission(
                    &envelope.payload.draft_client,
                    transaction,
                    &envelope.payload.camp_id,
                    envelope.payload.draft_revision,
                )
            },
        )
    }

    pub fn send_user_automation_camp_message(
        &self,
        database: &mut Database,
        envelope: &CommandEnvelope<SendUserAutomationThreadMessageCommand>,
    ) -> Result<CommandExecution> {
        if envelope.payload.agent_id.trim().is_empty() {
            anyhow::bail!("agentId must not be empty");
        }
        if envelope.payload.body.trim().is_empty() {
            anyhow::bail!("body must not be empty");
        }
        let camp_id = envelope.payload.camp_id.clone();
        let body = envelope.payload.body.clone();
        let content = normalize_content(vec![
            StructuredThreadMessageSegment::MemberMention {
                agent_id: envelope.payload.agent_id.clone(),
            },
            StructuredThreadMessageSegment::Text {
                text: format!(" {body}"),
            },
        ]);
        validate_user_authored_content(&content)?;
        let command = SendUserThreadDraftCommand {
            draft_client: DraftClient::default(),
            camp_id: camp_id.clone(),
            // Automation does not consume Composer authority or attachments.
            // The revision is therefore only a validated inert placeholder.
            draft_revision: 1,
            execution: envelope.payload.execution.clone(),
        };
        self.execute_user_camp_message(
            database,
            envelope,
            &command,
            UserThreadMessageAttachmentCommit {
                legacy_publication_operation_id: None,
                managed_ingest_intent_id: None,
                source: UserThreadMessageSource::Automation(envelope.payload.sender_agent_id.as_deref()),
            },
            move |transaction| {
                // User Automation may delegate public authorship, never Run authority.
                if !matches!(&envelope.actor, ActorRef::User { user_id } if user_id == crate::current_user::CURRENT_USER_ID) {
                    return Ok(Err(rejected(
                        "command.capability_denied",
                        "Only the local User may send User Automation messages",
                    )));
                }
                let camp_exists = transaction
                    .query_row("SELECT 1 FROM camp WHERE id = ?1", [&camp_id], |row| {
                        row.get::<_, i64>(0)
                    })
                    .optional()?
                    .is_some();
                if !camp_exists {
                    return Ok(Err(rejected("camp.not_found", "Thread does not exist")));
                }
                if let Some(sender_id) = envelope.payload.sender_agent_id.as_deref() {
                    if sender_id.trim().is_empty()
                        || active_address_target(transaction, &camp_id, sender_id)?.is_none()
                    {
                        return Ok(Err(rejected(
                            "automation.sender_unavailable",
                            "Sender must be a present current Thread member",
                        )));
                    }
                    if sender_id == envelope.payload.agent_id {
                        return Ok(Err(rejected(
                            "automation.self_address_not_allowed",
                            "Sender and recipient must be different Thread members",
                        )));
                    }
                }
                let display_name = transaction
                    .query_row(
                        "SELECT display_name FROM agent_profile WHERE id = ?1",
                        [&envelope.payload.agent_id],
                        |row| row.get::<_, String>(0),
                    )
                    .optional()?;
                let Some(display_name) = display_name else {
                    return Ok(Err(rejected(
                        "mention_target_unavailable",
                        "Every Member Mention must identify a present current Thread member",
                    )));
                };
                if active_address_target(transaction, &camp_id, &envelope.payload.agent_id)?
                    .is_none()
                {
                    return Ok(Err(rejected(
                        "mention_target_unavailable",
                        "Every Member Mention must identify a present current Thread member",
                    )));
                };
                let rendered_body = render_plain_text(&content, |agent_id| {
                    (agent_id == envelope.payload.agent_id).then(|| display_name.clone())
                })?;
                let generated_camp_name = generated_camp_name(&content, |agent_id| {
                    (agent_id == envelope.payload.agent_id).then(|| display_name.clone())
                })?;
                Ok(Ok(ThreadMessageSubmission {
                    body: rendered_body,
                    structured_content: content,
                    source_attachments: Vec::new(),
                    prepared_attachment_ids: Vec::new(),
                    address: ThreadMessageAddress::Explicit {
                        agent_ids: vec![envelope.payload.agent_id.clone()],
                    },
                    reply_to_camp_message_id: None,
                    generated_camp_name,
                }))
            },
        )
    }

    /// Shared atomic message admission used by trusted channel ingress.
    ///
    /// The channel layer owns transport aggregation, deduplication and serial
    /// queueing. Once it has one finalized request, this seam performs the same
    /// authoritative address resolution, Conversation routing, CampMessage
    /// publication and per-target Delivery creation as the local user path.
    /// Runtime configuration and AgentRun inputs remain claim-time facts. The
    /// System actor authorizes the trusted adapter only; the persisted public
    /// author remains the External Principal.
    pub(crate) fn admit_external_channel_message(
        &self,
        transaction: &Transaction<'_>,
        mut input: ExternalChannelAdmissionInput,
    ) -> Result<std::result::Result<ExternalChannelAdmissionResult, CommandHandlerResult>> {
        input.structured_content = normalize_content(input.structured_content);
        validate_content(&input.structured_content)?;
        if mentions_current_user(&input.structured_content)
            || input.structured_content.iter().any(|segment| {
                matches!(segment, StructuredThreadMessageSegment::SkillMention { .. })
            })
        {
            return Ok(Err(rejected(
                "channel.message.invalid_content",
                "External channel input cannot author local-user or Skill selection segments",
            )));
        }
        let mentioned_agent_ids = member_mention_ids(&input.structured_content);
        if mentioned_agent_ids != input.addressed_agent_ids || mentioned_agent_ids.is_empty() {
            return Ok(Err(rejected(
                "channel.message.invalid_targets",
                "External channel targets must exactly match canonical Member Mentions",
            )));
        }
        let principal_exists = transaction
            .query_row(
                "SELECT 1 FROM external_principal WHERE id = ?1",
                [&input.external_principal_id],
                |row| row.get::<_, i64>(0),
            )
            .optional()?
            .is_some();
        if !principal_exists {
            return Ok(Err(rejected(
                "channel.external_principal_not_found",
                "External Principal does not exist",
            )));
        }
        let camp_exists = transaction
            .query_row(
                "SELECT 1 FROM camp WHERE id = ?1",
                [&input.camp_id],
                |row| row.get::<_, i64>(0),
            )
            .optional()?
            .is_some();
        if !camp_exists {
            return Ok(Err(rejected("camp.not_found", "Thread does not exist")));
        }
        let address = ThreadMessageAddress::Explicit {
            agent_ids: input.addressed_agent_ids.clone(),
        };
        let system_actor = ActorRef::System {
            component_id: "channel-admission".to_string(),
        };
        let mut resolution =
            match resolve_address(transaction, &input.camp_id, &address, &system_actor)? {
                AddressingOutcome::Resolved(resolution) => resolution,
                AddressingOutcome::Rejected(result) => return Ok(Err(result)),
            };
        if resolution.targets.is_empty() {
            return Ok(Err(rejected(
                "camp_message.no_addressable_member",
                "Execution request requires at least one addressable Agent",
            )));
        }
        let mut member_names = BTreeMap::new();
        for target in &resolution.targets {
            let display_name = transaction.query_row(
                "SELECT display_name FROM agent_profile WHERE id = ?1",
                [&target.agent_id],
                |row| row.get::<_, String>(0),
            )?;
            member_names.insert(target.agent_id.clone(), display_name);
        }
        input.body = render_plain_text(&input.structured_content, |agent_id| {
            member_names.get(agent_id).cloned()
        })?;
        if input.body.trim().is_empty() {
            return Ok(Err(rejected(
                "camp_message.empty_body",
                "External channel message must contain a visible body",
            )));
        }
        let generated_camp_name = generated_camp_name(&input.structured_content, |agent_id| {
            member_names.get(agent_id).cloned()
        })?;
        ensure_resolution_conversations(transaction, &input.camp_id, &mut resolution, &input.now)?;
        let execution = ExecutionRequest {
            task_id: None,
            purpose: "Respond to the finalized external channel message".to_string(),
            completion_role: required_completion_role(),
            budget: None,
        };
        let camp_message_id = Uuid::new_v4().to_string();
        let queued = queue_camp_message_and_runs(
            transaction,
            QueueThreadMessageInput {
                camp_message_id: &camp_message_id,
                camp_id: &input.camp_id,
                body: &input.body,
                structured_content: &input.structured_content,
                source_attachments: &input.source_attachments,
                prepared_attachment_ids: &[],
                managed_attachment_ingest_intent_id: None,
                legacy_attachment_publication_operation_id: None,
                consume_composer_draft: false,
                draft_client: &DraftClient::default(),
                draft_revision: 1,
                address_mode: address.mode(),
                reply_to_camp_message_id: None,
                resolution: &resolution,
                execution: Some(&execution),
                actor: &system_actor,
                message_author: Some(ThreadMessageAuthor {
                    author_type: "external_principal",
                    author_id: &input.external_principal_id,
                    source_agent_run_id: None,
                }),
                origin_kind: Some("channel"),
                execution_epoch: None,
                command_id: &input.command_id,
                now: &input.now,
                generated_camp_name: Some(generated_camp_name),
            },
        )?;
        Ok(Ok(ExternalChannelAdmissionResult {
            camp_message_id,
            delivery_ids: queued.delivery_ids,
            camp_sequence: queued.camp_sequence,
        }))
    }

    /// Atomically materializes the ordinary Camp execution owned by one claimed
    /// scheduled Automation occurrence. The caller owns the surrounding
    /// Automation transaction and commits the Runtime-visible AgentRun only after
    /// linking it to the unique AutomationRun.
    pub(crate) fn admit_scheduled_automation(
        &self,
        transaction: &Transaction<'_>,
        input: ScheduledAutomationAdmissionInput,
    ) -> Result<std::result::Result<ScheduledAutomationAdmissionResult, CommandHandlerResult>> {
        validate_project_path(&input.project_path)?;
        let member_status = transaction
            .query_row(
                "SELECT profile_status FROM agent_profile WHERE id = ?1",
                [&input.member_id],
                |row| row.get::<_, String>(0),
            )
            .optional()?;
        if member_status.as_deref() != Some("present") {
            return Ok(Err(rejected(
                "automation.member_unavailable",
                "The selected member is no longer present",
            )));
        }

        let camp_id = ThreadId::new().to_string();
        let system_actor = ActorRef::System {
            component_id: "automation-scheduler".to_string(),
        };
        transaction.execute(
            r#"
            INSERT INTO camp(
                id, title, name_origin, collaboration_mode,
                project_binding_kind, project_path,
                default_lead_agent_id, activation_state, last_message_sequence,
                version, created_at, updated_at
            ) VALUES (?1, ?2, 'user', 'peer', ?3, ?4, ?5, 'active', 0, 1, ?6, ?6)
            "#,
            params![
                camp_id,
                input.automation_name,
                input.project_binding_kind.as_str(),
                input.project_path,
                input.member_id,
                input.now,
            ],
        )?;
        transaction.execute(
            r#"
            INSERT INTO camp_member(
                camp_id, agent_id, status, capability_overrides_json,
                leave_requested_at, leave_request_command_id,
                pending_default_lead_successor_agent_id,
                version, joined_at, left_at
            ) VALUES (?1, ?2, 'active', '{}', NULL, NULL, NULL, 1, ?3, NULL)
            "#,
            params![camp_id, input.member_id, input.now],
        )?;
        let address = ThreadMessageAddress::Explicit {
            agent_ids: vec![input.member_id.clone()],
        };
        let mut resolution = match resolve_address(transaction, &camp_id, &address, &system_actor)?
        {
            AddressingOutcome::Resolved(resolution) => resolution,
            AddressingOutcome::Rejected(result) => {
                transaction.execute("DELETE FROM camp_member WHERE camp_id = ?1", [&camp_id])?;
                transaction.execute("DELETE FROM camp WHERE id = ?1", [&camp_id])?;
                return Ok(Err(result));
            }
        };
        ensure_resolution_conversations(transaction, &camp_id, &mut resolution, &input.now)?;
        append_domain_event(
            transaction,
            "camp.created",
            Some(&camp_id),
            Some(("camp", &camp_id)),
            &system_actor,
            None,
            &json!({
                "title": input.automation_name,
                "nameOrigin": "user",
                "projectBindingKind": input.project_binding_kind,
                "projectPath": input.project_path,
                "collaborationMode": "peer",
                "defaultLeadAgentId": input.member_id,
                "memberCount": 1,
                "automationRunId": input.automation_run_id,
            }),
        )?;
        let camp_message_id = Uuid::new_v4().to_string();
        let content = normalize_content(vec![StructuredThreadMessageSegment::Text {
            text: input.prompt.clone(),
        }]);
        let execution = ExecutionRequest {
            task_id: None,
            purpose: "This is a scheduled Rovai run. Execute the saved instruction once and return the final result."
                .to_string(),
            completion_role: required_completion_role(),
            budget: None,
        };
        let queued = queue_camp_message_and_runs(
            transaction,
            QueueThreadMessageInput {
                camp_message_id: &camp_message_id,
                camp_id: &camp_id,
                body: &input.prompt,
                structured_content: &content,
                source_attachments: &[],
                prepared_attachment_ids: &[],
                legacy_attachment_publication_operation_id: None,
                managed_attachment_ingest_intent_id: None,
                consume_composer_draft: false,
                draft_client: &DraftClient::default(),
                draft_revision: 1,
                address_mode: address.mode(),
                reply_to_camp_message_id: None,
                resolution: &resolution,
                execution: Some(&execution),
                actor: &system_actor,
                message_author: Some(ThreadMessageAuthor {
                    author_type: "system",
                    author_id: &input.automation_run_id,
                    source_agent_run_id: None,
                }),
                origin_kind: Some("automation"),
                execution_epoch: None,
                command_id: &input.automation_run_id,
                now: &input.now,
                generated_camp_name: None,
            },
        )?;
        let delivery_id = queued
            .delivery_ids
            .into_iter()
            .next()
            .context("scheduled Automation admission created no Delivery")?;
        Ok(Ok(ScheduledAutomationAdmissionResult {
            camp_id,
            camp_message_id,
            delivery_id,
        }))
    }

    fn execute_user_camp_message<C, Prepare>(
        &self,
        database: &mut Database,
        envelope: &CommandEnvelope<C>,
        command: &SendUserThreadDraftCommand,
        attachment_commit: UserThreadMessageAttachmentCommit<'_>,
        prepare: Prepare,
    ) -> Result<CommandExecution>
    where
        C: DomainCommand,
        Prepare: FnOnce(
            &Transaction<'_>,
        ) -> Result<
            std::result::Result<ThreadMessageSubmission, CommandHandlerResult>,
        >,
    {
        Self::validate_send_message_input(command)?;
        let camp_message_id = Uuid::new_v4().to_string();
        self.gateway.execute(database, envelope, |transaction| {
            if crate::thread_archive::is_archived(transaction, &command.camp_id)? {
                return Ok(rejected(
                    "camp.archived",
                    "Unarchive this Thread before sending",
                ));
            }
            // A rejected command receipt is committed by the gateway. Roll back
            // tentative first-send membership even on a normal business rejection.
            let pending_submission = matches!(
                attachment_commit.source,
                UserThreadMessageSource::Inline(..)
            ) && matches!(envelope.actor, ActorRef::User { .. })
                && camp_is_pending(transaction, &command.camp_id)?;
            if pending_submission {
                let lead_selected: bool = transaction.query_row(
                    "SELECT default_lead_agent_id IS NOT NULL FROM camp WHERE id = ?1",
                    [&command.camp_id],
                    |row| row.get(0),
                )?;
                if !lead_selected {
                    return Ok(rejected(
                        "camp_message.no_addressable_member",
                        "Choose a teammate before sending",
                    ));
                }
                transaction.execute_batch("SAVEPOINT pending_thread_submission")?;
            }
            let prepared = prepare(transaction)?;
            let prepared = match prepared {
                Ok(submission) => {
                    if let Err(failure) =
                        validate_source_attachments(&submission.source_attachments)
                    {
                        Err(rejected(
                            failure.code().as_str(),
                            "A Source Attachment is unavailable; repair the message before sending",
                        ))
                    } else {
                        Ok(submission)
                    }
                }
                Err(rejection) => Err(rejection),
            };
            let result = match prepared {
                Ok(submission) => (|| -> Result<CommandHandlerResult> {
                    let camp_exists = transaction
                        .query_row(
                            "SELECT 1 FROM camp WHERE id = ?1",
                            [&command.camp_id],
                            |row| row.get::<_, i64>(0),
                        )
                        .optional()?;
                    if camp_exists.is_none() {
                        return Ok(rejected("camp.not_found", "Thread does not exist"));
                    }
                    if !actor_can_write_camp(
                        transaction,
                        &envelope.actor,
                        envelope.execution_epoch,
                        &command.camp_id,
                    )? {
                        return Ok(rejected(
                            "camp.actor_unavailable",
                            "Agent Actor is not active in this Thread or its Run epoch is stale",
                        ));
                    }
                    if command.execution.is_some()
                        && !actor_has_capability(
                            transaction,
                            &envelope.actor,
                            envelope.execution_epoch,
                            &command.camp_id,
                            "agent_run.create",
                        )?
                    {
                        return Ok(rejected(
                            "command.capability_denied",
                            "Actor lacks agent_run.create",
                        ));
                    }
                    let mut resolution = match resolve_address(
                        transaction,
                        &command.camp_id,
                        &submission.address,
                        &envelope.actor,
                    )? {
                        AddressingOutcome::Resolved(resolution) => resolution,
                        AddressingOutcome::Rejected(result) => return Ok(result),
                    };
                    if command.execution.is_some() && resolution.targets.is_empty() {
                        return Ok(rejected(
                            "camp_message.no_addressable_member",
                            "Execution request requires at least one addressable Agent",
                        ));
                    }
                    // Domain and audit timestamps must reflect the user's wall clock. Execution
                    // Budget observation has a separate non-decreasing clock because its elapsed
                    // safety semantics are not a presentation timestamp.
                    let now = chrono::Utc::now().to_rfc3339();
                    let input_quotes = match attachment_commit.source {
                        UserThreadMessageSource::Composer => load_quotes(
                            transaction,
                            QuoteStorage::ClientCampDraft(&command.draft_client),
                            &command.camp_id,
                        )?,
                        UserThreadMessageSource::Inline(quotes, ..) => quotes.to_vec(),
                        _ => Vec::new(),
                    };
                    anyhow::ensure!(
                        input_quotes.is_empty() || !submission.body.trim().is_empty(),
                        "quote.question_required"
                    );
                    if let ActorRef::User { user_id } = &envelope.actor
                        && matches!(
                            attachment_commit.source,
                            UserThreadMessageSource::Inline(
                                _,
                                crate::steer::UserDeliveryMode::Start,
                                _
                            )
                        )
                        && command.execution.is_some()
                        && thread_pending_input::should_queue(transaction, &command.camp_id)?
                    {
                        return thread_pending_input::enqueue(
                            transaction,
                            &command.camp_id,
                            user_id,
                            &submission,
                            command.execution.as_ref(),
                            &input_quotes,
                            &now,
                        );
                    }
                    if command.execution.is_some() {
                        ensure_resolution_conversations(
                            transaction,
                            &command.camp_id,
                            &mut resolution,
                            &now,
                        )?;
                    }

                    let queued = queue_camp_message_and_runs(
                        transaction,
                        QueueThreadMessageInput {
                            camp_message_id: &camp_message_id,
                            camp_id: &command.camp_id,
                            body: &submission.body,
                            structured_content: &submission.structured_content,
                            source_attachments: &submission.source_attachments,
                            prepared_attachment_ids: &submission.prepared_attachment_ids,
                            legacy_attachment_publication_operation_id: attachment_commit
                                .legacy_publication_operation_id,
                            managed_attachment_ingest_intent_id: attachment_commit
                                .managed_ingest_intent_id,
                            consume_composer_draft: attachment_commit.source.consumes_composer(),
                            draft_client: &command.draft_client,
                            draft_revision: command.draft_revision,
                            address_mode: submission.address.mode(),
                            reply_to_camp_message_id: submission
                                .reply_to_camp_message_id
                                .as_deref(),
                            resolution: &resolution,
                            execution: command.execution.as_ref(),
                            actor: &envelope.actor,
                            message_author: match attachment_commit.source {
                                UserThreadMessageSource::Automation(Some(sender_id)) => {
                                    Some(ThreadMessageAuthor {
                                        author_type: "agent",
                                        author_id: sender_id,
                                        source_agent_run_id: None,
                                    })
                                }
                                _ => None,
                            },
                            origin_kind: matches!(
                                attachment_commit.source,
                                UserThreadMessageSource::Automation(Some(_))
                            )
                            .then_some("automation"),
                            execution_epoch: envelope.execution_epoch,
                            command_id: &envelope.command_id,
                            now: &now,
                            generated_camp_name: matches!(envelope.actor, ActorRef::User { .. })
                                .then(|| submission.generated_camp_name.clone()),
                        },
                    )?;
                    if matches!(
                        attachment_commit.source,
                        UserThreadMessageSource::Inline(
                            _,
                            crate::steer::UserDeliveryMode::Steer,
                            _
                        )
                    ) {
                        if let UserThreadMessageSource::Inline(_, _, targets) =
                            attachment_commit.source
                        {
                            crate::steer::route_user_message(
                                transaction,
                                &camp_message_id,
                                targets,
                            )?;
                        }
                    }
                    store_quotes(
                        transaction,
                        QuoteStorage::CampMessage,
                        &camp_message_id,
                        &input_quotes,
                    )?;
                    let result_payload = json!({
                        "threadMessageId": camp_message_id,
                        "contentRevision": 1,
                        "sequence": queued.camp_sequence,
                        "deliveryIds": queued.delivery_ids,
                    });
                    let entity = Some(EntityReference {
                        entity_type: "camp_message".to_string(),
                        entity_id: camp_message_id.clone(),
                    });
                    if command.execution.is_some() {
                        Ok(CommandHandlerResult::accepted(
                            "camp_message.deliveries_waiting",
                            result_payload,
                            entity,
                        ))
                    } else {
                        Ok(CommandHandlerResult::applied(
                            "camp_message.sent",
                            result_payload,
                            entity,
                        ))
                    }
                })(),
                Err(rejection) => Ok(rejection),
            }?;
            if pending_submission {
                if result.status == crate::command::CommandResultStatus::Rejected {
                    transaction.execute_batch("ROLLBACK TO pending_thread_submission")?;
                }
                transaction.execute_batch("RELEASE pending_thread_submission")?;
            }
            Ok(result)
        })
    }
}

// Both ordinary additions and first-message invitations use the same membership
// lifetime, generation and event write. Callers own admission and transaction rollback.
fn commit_camp_member_add(
    transaction: &Transaction<'_>,
    actor: &ActorRef,
    execution_epoch: Option<i64>,
    command: &AddThreadMemberCommand,
    now: &str,
) -> Result<i64> {
    let capability_overrides_json = serde_json::to_string(&command.capability_overrides)?;
    transaction.execute(
        r#"
        INSERT INTO camp_member(
            camp_id, agent_id, status, capability_overrides_json,
            leave_requested_at, leave_request_command_id,
            pending_default_lead_successor_agent_id,
            version, joined_at, left_at
        ) VALUES (?1, ?2, 'active', ?3, NULL, NULL, NULL, 1, ?4, NULL)
        ON CONFLICT(camp_id, agent_id) DO UPDATE SET
            status = 'active',
            capability_overrides_json = excluded.capability_overrides_json,
            leave_requested_at = NULL,
            leave_request_command_id = NULL,
            pending_default_lead_successor_agent_id = NULL,
            joined_at = excluded.joined_at,
            left_at = NULL,
            version = camp_member.version + 1
        "#,
        params![
            command.camp_id,
            command.agent_id,
            capability_overrides_json,
            now,
        ],
    )?;

    transaction.execute(
        r#"
        UPDATE camp
        SET default_lead_agent_id = COALESCE(default_lead_agent_id, ?2),
            membership_generation = membership_generation + 1,
            version = version + 1, updated_at = ?3
        WHERE id = ?1 AND membership_generation = ?4
        "#,
        params![
            command.camp_id,
            command.agent_id,
            now,
            command.expected_membership_generation,
        ],
    )?;
    let upgraded = transaction.execute(
        "UPDATE camp SET conversation_shape='group' WHERE id=?1 AND conversation_shape='one_on_one'
          AND (SELECT count(*) FROM camp_member WHERE camp_id=?1 AND status='active' AND leave_requested_at IS NULL)>=2",
        [&command.camp_id],
    )? == 1;
    if upgraded {
        thread_pending_input::publish_for_upgrade(transaction, &command.camp_id, now)?;
    }
    let membership_version: i64 = transaction.query_row(
        "SELECT version FROM camp_member WHERE camp_id = ?1 AND agent_id = ?2",
        params![command.camp_id, command.agent_id],
        |row| row.get(0),
    )?;
    advance_membership_source_generation(
        transaction,
        actor,
        &command.camp_id,
        command.source.as_ref(),
        now,
    )?;
    append_domain_event(
        transaction,
        "camp.member_added",
        Some(&command.camp_id),
        Some(("agent_profile", &command.agent_id)),
        actor,
        execution_epoch,
        &json!({
            "agentId": command.agent_id,
            "membershipVersion": membership_version,
            "membershipGeneration": command.expected_membership_generation + 1,
        }),
    )?;
    Ok(membership_version)
}

// Only a User's first local Composer submission may turn a Member Atom into
// membership. Active sends, Agent/System sends and standalone add stay unchanged.
fn invite_pending_thread_mentions(
    transaction: &Transaction<'_>,
    envelope: &CommandEnvelope<SendUserThreadMessageCommand>,
    content: &[StructuredThreadMessageSegment],
) -> Result<Option<CommandHandlerResult>> {
    let camp_id = &envelope.payload.camp_id;
    if !matches!(envelope.actor, ActorRef::User { .. }) || !camp_is_pending(transaction, camp_id)? {
        return Ok(None);
    }
    let mut invite_ids = Vec::new();
    for agent_id in member_mention_ids(content) {
        if active_address_target(transaction, camp_id, &agent_id)?.is_some() {
            continue;
        }
        let eligible: bool = transaction.query_row(
            "SELECT EXISTS(SELECT 1 FROM agent_profile WHERE id=?1 AND profile_status='present')
             AND NOT EXISTS(SELECT 1 FROM camp_member WHERE camp_id=?2 AND agent_id=?1 AND status='active')",
            params![agent_id, camp_id], |row| row.get(0),
        )?;
        if !eligible {
            return Ok(Some(rejected(
                "mention_target_unavailable",
                "Every invited Member Mention must identify a present available AgentProfile",
            )));
        }
        invite_ids.push(agent_id);
    }
    if invite_ids.is_empty() {
        return Ok(None);
    }
    let (default_lead, mut generation): (Option<String>, i64) = transaction.query_row(
        "SELECT default_lead_agent_id, membership_generation FROM camp WHERE id=?1",
        [camp_id],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )?;
    if active_member_count(transaction, camp_id)? > 0 && default_lead.is_none() {
        return Ok(Some(rejected(
            "camp.default_lead_invariant",
            "Thread has active members but no Default Lead",
        )));
    }
    let now = chrono::Utc::now().to_rfc3339();
    for agent_id in invite_ids {
        commit_camp_member_add(
            transaction,
            &envelope.actor,
            envelope.execution_epoch,
            &AddThreadMemberCommand {
                camp_id: camp_id.clone(),
                agent_id,
                expected_membership_generation: generation,
                capability_overrides: json!({}),
                source: None,
            },
            &now,
        )?;
        generation += 1;
    }
    Ok(None)
}

/// Shared member admission for commands composing membership in their own transaction.
pub(crate) fn add_camp_member_in_tx(
    transaction: &Transaction<'_>,
    envelope: &CommandEnvelope<AddThreadMemberCommand>,
) -> Result<CommandHandlerResult> {
    let camp_state = transaction
        .query_row(
            "SELECT default_lead_agent_id, membership_generation, activation_state,
                    conversation_shape = 'one_on_one' AND archived_at IS NOT NULL
             FROM camp WHERE id = ?1",
            [&envelope.payload.camp_id],
            |row| {
                Ok((
                    row.get::<_, Option<String>>(0)?,
                    row.get::<_, i64>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, bool>(3)?,
                ))
            },
        )
        .optional()?;
    let Some((default_lead, membership_generation, activation_state, archived_one_on_one)) =
        camp_state
    else {
        return Ok(rejected("camp.not_found", "Thread does not exist"));
    };
    if activation_state == "pending" {
        return Ok(rejected(
            "camp.pending_activation_required",
            "A pending Thread must be activated by its first message",
        ));
    }
    if archived_one_on_one {
        return Ok(rejected(
            "camp.archived",
            "Unarchive this Thread before inviting a teammate",
        ));
    }
    if !actor_has_capability(
        transaction,
        &envelope.actor,
        envelope.execution_epoch,
        &envelope.payload.camp_id,
        "camp.member.manage",
    )? {
        return Ok(rejected(
            "command.capability_denied",
            "Actor lacks camp.member.manage",
        ));
    }
    if let Some(rejection) = validate_membership_mutation_source(
        transaction,
        &envelope.actor,
        &envelope.payload.camp_id,
        envelope.payload.source.as_ref(),
    )? {
        return Ok(rejection);
    }
    if envelope.payload.expected_membership_generation != membership_generation {
        return Ok(membership_generation_conflict(membership_generation));
    }
    let profile_status = transaction
        .query_row(
            "SELECT profile_status FROM agent_profile WHERE id = ?1",
            [&envelope.payload.agent_id],
            |row| row.get::<_, String>(0),
        )
        .optional()?;
    let current_membership = transaction
        .query_row(
            r#"
            SELECT status, capability_overrides_json, version
            FROM camp_member
            WHERE camp_id = ?1 AND agent_id = ?2
            "#,
            params![envelope.payload.camp_id, envelope.payload.agent_id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, i64>(2)?,
                ))
            },
        )
        .optional()?;
    if let Some((status, current_overrides_json, membership_version)) = current_membership.as_ref()
        && status == "active"
    {
        if !matches!(profile_status.as_deref(), Some("present") | Some("away")) {
            return Ok(rejected("agent.unavailable", "AgentProfile is not active"));
        }
        let current_overrides = serde_json::from_str::<Value>(current_overrides_json)
            .context("active Thread membership capability overrides are invalid")?;
        if current_overrides != envelope.payload.capability_overrides {
            return Ok(CommandHandlerResult::rejected(
                "camp.member_capability_conflict",
                json!({
                    "message": "The active Thread member has different capability overrides",
                    "agentId": envelope.payload.agent_id,
                    "currentMembershipVersion": membership_version,
                    "currentMembershipGeneration": membership_generation,
                }),
            ));
        }
        let now = chrono::Utc::now().to_rfc3339();
        advance_membership_source_generation(
            transaction,
            &envelope.actor,
            &envelope.payload.camp_id,
            envelope.payload.source.as_ref(),
            &now,
        )?;
        return Ok(CommandHandlerResult::applied(
            "camp.member_unchanged",
            json!({
                "threadId": envelope.payload.camp_id,
                "agentId": envelope.payload.agent_id,
                "membershipStatus": "active",
                "membershipVersion": membership_version,
                "membershipGeneration": membership_generation,
                "changed": false,
            }),
            Some(EntityReference {
                entity_type: "camp_member".to_string(),
                entity_id: format!("{}:{}", envelope.payload.camp_id, envelope.payload.agent_id),
            }),
        ));
    }
    if profile_status.as_deref() != Some("present") {
        return Ok(rejected("agent.unavailable", "AgentProfile is not active"));
    }
    let active_member_count: i64 = transaction.query_row(
        r#"
        SELECT COUNT(*)
        FROM camp_member
        JOIN agent_profile ON agent_profile.id = camp_member.agent_id
        WHERE camp_member.camp_id = ?1
          AND camp_member.status = 'active'
          AND camp_member.leave_requested_at IS NULL
          AND agent_profile.profile_status = 'present'
        "#,
        [&envelope.payload.camp_id],
        |row| row.get(0),
    )?;
    if active_member_count > 0 && default_lead.is_none() {
        return Ok(rejected(
            "camp.default_lead_invariant",
            "Thread has active members but no Default Lead",
        ));
    }

    let now = chrono::Utc::now().to_rfc3339();
    let membership_version = commit_camp_member_add(
        transaction,
        &envelope.actor,
        envelope.execution_epoch,
        &envelope.payload,
        &now,
    )?;
    Ok(CommandHandlerResult::applied(
        "camp.member_added",
        json!({
            "threadId": envelope.payload.camp_id,
            "agentId": envelope.payload.agent_id,
            "membershipStatus": "active",
            "membershipVersion": membership_version,
            "membershipGeneration": membership_generation + 1,
            "changed": true,
        }),
        Some(EntityReference {
            entity_type: "camp_member".to_string(),
            entity_id: format!("{}:{}", envelope.payload.camp_id, envelope.payload.agent_id),
        }),
    ))
}

fn initial_conversation_shape(command: &CreateThreadCommand) -> &'static str {
    if command.activation_state == ThreadActivationState::Pending
        && command.team.is_none()
        && command.member_agent_ids.len() == 1
    {
        "one_on_one"
    } else {
        "group"
    }
}

fn resolve_initial_roster(
    transaction: &Transaction<'_>,
    command: &CreateThreadCommand,
    additional_member_ids: &[String],
) -> Result<std::result::Result<(CreateThreadCommand, Option<String>), CommandHandlerResult>> {
    let mut resolved = command.clone();
    let mut guidance = None;
    if let Some(selection) = &command.team {
        let Some(team) = crate::teams::get_on_connection(transaction, &selection.team_id)? else {
            return Ok(Err(rejected(
                "team.unavailable",
                "The selected Team is unavailable",
            )));
        };
        if team.version != selection.expected_version {
            return Ok(Err(rejected(
                "team.conflict",
                "The selected Team has changed. Review it before creating a Thread",
            )));
        }
        resolved.member_agent_ids = team.roster.member_agent_ids;
        resolved.default_lead_agent_id = team.roster.default_lead_agent_id;
        if !team.guidance.is_empty() {
            guidance = Some(team.guidance);
        }
    }
    // Mission description mentions join the resolved roster, never replace the
    // Team's members or Lead with the caller's cached projection.
    for id in additional_member_ids {
        if !resolved.member_agent_ids.contains(id) {
            resolved.member_agent_ids.push(id.clone());
        }
    }
    let command = &resolved;
    if command.member_agent_ids.is_empty() {
        if command.activation_state == ThreadActivationState::Pending
            && command.team.is_none()
            && command.initial_lead_id().is_none()
        {
            return Ok(Ok((resolved, None)));
        }
        return Ok(Err(rejected(
            "camp.no_present_members",
            "At least one present member is required",
        )));
    }
    let mut unique_member_ids = HashSet::new();
    for member_id in &command.member_agent_ids {
        if !unique_member_ids.insert(member_id.as_str()) {
            return Ok(Err(rejected(
                "camp.invalid_initial_member",
                "Initial Thread members must be distinct",
            )));
        }
        let presence = transaction
            .query_row(
                "SELECT profile_status FROM agent_profile WHERE id = ?1",
                [member_id],
                |row| row.get::<_, String>(0),
            )
            .optional()?;
        if presence.as_deref() != Some("present") {
            return Ok(Err(CommandHandlerResult::rejected(
                "camp.invalid_initial_member",
                json!({
                    "agentId": member_id,
                    "message": "Every initial member must still be present",
                }),
            )));
        }
    }
    if !unique_member_ids.contains(command.default_lead_agent_id.as_str()) {
        return Ok(Err(rejected(
            "camp.invalid_default_lead",
            "Default Lead must belong to the selected member set",
        )));
    }
    Ok(Ok((resolved, guidance)))
}

pub(crate) fn create_camp_in_tx(
    transaction: &Transaction<'_>,
    actor: &ActorRef,
    execution_epoch: Option<i64>,
    command: &CreateThreadCommand,
    camp_id: &ThreadId,
    additional_member_ids: &[String],
) -> Result<CommandHandlerResult> {
    validate_project_path(&command.project_path)?;
    let normalized_name = normalize_camp_name(command.name.as_deref().unwrap_or(""));
    if !matches!(actor, ActorRef::User { .. }) {
        return Ok(rejected(
            "camp.user_required",
            "Only a User can create a Thread",
        ));
    }
    if normalized_name.chars().count() > CAMP_NAME_MAX_SCALARS {
        return Ok(rejected(
            "camp.name_too_long",
            "Thread name must not exceed 80 Unicode scalar values",
        ));
    }
    if command.collaboration_mode != ThreadCollaborationMode::Peer {
        return Ok(rejected(
            "camp.unsupported_collaboration_mode",
            "This collaboration mode is not available",
        ));
    }
    let (resolved, guidance) =
        match resolve_initial_roster(transaction, command, additional_member_ids)? {
            Ok(result) => result,
            Err(rejection) => return Ok(rejection),
        };
    let command = &resolved;
    let now = chrono::Utc::now().to_rfc3339();
    let (title, name_origin) = if normalized_name.is_empty() {
        (DEFAULT_CAMP_TITLE.to_string(), ThreadNameOrigin::Default)
    } else {
        (normalized_name.clone(), ThreadNameOrigin::User)
    };
    transaction.execute(
        r#"
        INSERT INTO camp(
            id, title, name_origin, collaboration_mode,
            project_binding_kind, project_path,
            default_lead_agent_id, activation_state, last_message_sequence,
            version, created_at, updated_at, conversation_shape
        ) VALUES (
            ?1, ?2, ?3, ?4, ?5, ?6,
            ?7, ?8, 0, 1, ?9, ?9, ?10
        )
        "#,
        params![
            camp_id,
            title,
            name_origin.as_str(),
            command.collaboration_mode.as_str(),
            command.project_binding_kind.as_str(),
            command.project_path,
            command.initial_lead_id(),
            command.activation_state.as_str(),
            now,
            initial_conversation_shape(command),
        ],
    )?;
    if let Some(guidance) = guidance {
        transaction.execute(
            "INSERT INTO thread_team_bootstrap(camp_id,guidance) VALUES(?1,?2)",
            params![camp_id, guidance],
        )?;
    }
    for member_id in &command.member_agent_ids {
        transaction.execute(
            r#"
            INSERT INTO camp_member(
                camp_id, agent_id, status, capability_overrides_json,
                leave_requested_at, leave_request_command_id,
                pending_default_lead_successor_agent_id,
                version, joined_at, left_at
            ) VALUES (?1, ?2, 'active', '{}', NULL, NULL, NULL, 1, ?3, NULL)
            "#,
            params![camp_id, member_id, now],
        )?;
    }
    if command.activation_state == ThreadActivationState::Active {
        append_domain_event(
            transaction,
            "camp.created",
            Some(camp_id.as_str()),
            Some(("camp", camp_id.as_str())),
            actor,
            execution_epoch,
            &json!({
                "title": title,
                "nameOrigin": name_origin,
                "projectBindingKind": command.project_binding_kind,
                "projectPath": command.project_path,
                "collaborationMode": command.collaboration_mode,
                "defaultLeadAgentId": command.default_lead_agent_id,
                "memberCount": command.member_agent_ids.len(),
            }),
        )?;
    }
    let result_code = if command.activation_state == ThreadActivationState::Pending {
        "camp.pending_created"
    } else {
        "camp.created"
    };
    Ok(CommandHandlerResult::applied(
        result_code,
        json!({
            "threadId": camp_id,
            "title": title,
            "activationState": command.activation_state,
            "defaultLeadAgentId": command.initial_lead_id(),
            "collaborationMode": command.collaboration_mode,
            "memberCount": command.member_agent_ids.len(),
            "projectBindingKind": command.project_binding_kind,
            "projectPath": command.project_path,
        }),
        Some(EntityReference {
            entity_type: "camp".to_string(),
            entity_id: camp_id.to_string(),
        }),
    ))
}

struct QueuedThreadMessage {
    camp_sequence: i64,
    delivery_ids: Vec<String>,
}

// D115 is paused while we reassess the system reply and sender wake-up.
const DELIVERY_FAILURE_NOTICE_ENABLED: bool = false;

pub(crate) fn notify_failed_delivery_sender(
    transaction: &Transaction<'_>,
    delivery_id: &str,
    now: &str,
) -> Result<()> {
    if !DELIVERY_FAILURE_NOTICE_ENABLED {
        return Ok(());
    }

    let operation_id = format!("delivery-failure:{delivery_id}");
    let original = transaction
        .query_row(
            r#"
            SELECT camp.id, message.id, message.sequence, message.author_id,
                   recipient.display_name, delivery.failure_code
            FROM camp_message_delivery AS delivery
            JOIN camp_message AS message ON message.id = delivery.message_id
                                        AND message.camp_id = delivery.camp_id
            JOIN camp ON camp.id = delivery.camp_id
            JOIN camp_member AS sender ON sender.camp_id = camp.id
                                      AND sender.agent_id = message.author_id
            JOIN agent_profile AS recipient ON recipient.id = delivery.recipient_agent_id
            WHERE delivery.id = ?1 AND delivery.status = 'failed'
              AND delivery.source_kind = 'message' AND message.origin_kind = 'agent'
              AND message.author_id <> delivery.recipient_agent_id
              AND delivery.failure_code IS NOT 'input_delivery_unknown'
              AND delivery.failure_code IS NOT 'accepted_input_outcome_unknown'
              AND camp.archived_at IS NULL AND camp.deletion_operation_id IS NULL
              AND sender.status = 'active' AND sender.leave_requested_at IS NULL
              AND NOT EXISTS (SELECT 1 FROM camp_message WHERE source_operation_id = ?2)
            "#,
            params![delivery_id, operation_id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, i64>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, String>(4)?,
                    row.get::<_, Option<String>>(5)?,
                ))
            },
        )
        .optional()?;
    let Some((camp_id, original_message_id, original_sequence, sender_id, recipient_name, code)) =
        original
    else {
        return Ok(());
    };

    let reason = code.as_deref().unwrap_or("reason not provided");
    let body = format!(
        "Message #{original_sequence} to {recipient_name} failed ({reason}). No automatic retry is scheduled."
    );
    let content = normalize_content(vec![StructuredThreadMessageSegment::Text {
        text: body.clone(),
    }]);
    let actor = ActorRef::System {
        component_id: "delivery-failure".into(),
    };
    let execution = ExecutionRequest {
        task_id: None,
        purpose: "Handle the message delivery failure notice".into(),
        completion_role: required_completion_role(),
        budget: None,
    };
    let effective_recipients = serde_json::to_string(&[&sender_id])?;
    // Membership is sufficient for enqueue. The scheduler checks presence at claim.
    let resolution = AddressResolution {
        source: "explicit",
        targets: vec![AddressTarget {
            agent_id: sender_id,
            conversation_id: None,
        }],
    };
    let message_id = Uuid::new_v4().to_string();
    let queued = queue_camp_message_and_runs(
        transaction,
        QueueThreadMessageInput {
            camp_message_id: &message_id,
            camp_id: &camp_id,
            body: &body,
            structured_content: &content,
            source_attachments: &[],
            prepared_attachment_ids: &[],
            legacy_attachment_publication_operation_id: None,
            managed_attachment_ingest_intent_id: None,
            consume_composer_draft: false,
            draft_client: &DraftClient::default(),
            draft_revision: 1,
            address_mode: "explicit",
            reply_to_camp_message_id: Some(&original_message_id),
            resolution: &resolution,
            execution: Some(&execution),
            actor: &actor,
            message_author: None,
            origin_kind: Some("system"),
            execution_epoch: None,
            command_id: &operation_id,
            now,
            generated_camp_name: None,
        },
    )?;
    anyhow::ensure!(
        queued.delivery_ids.len() == 1,
        "Delivery failure notice must enqueue exactly one Delivery"
    );
    transaction.execute(
        "UPDATE camp_message SET effective_recipient_ids_json = ?2 WHERE id = ?1",
        params![message_id, effective_recipients],
    )?;
    Ok(())
}

pub(crate) fn admit_mission_start(
    transaction: &Transaction<'_>,
    actor: &ActorRef,
    command_id: &str,
    mission: &crate::mission::MissionRecord,
) -> Result<CommandHandlerResult> {
    let camp_id = &mission.camp_id;
    let Some(lead) = &mission.default_lead_agent_id else {
        return Ok(rejected(
            "mission.lead_unavailable",
            "Mission needs a current Default Lead",
        ));
    };
    let address = ThreadMessageAddress::Explicit {
        agent_ids: vec![lead.clone()],
    };
    let mut resolution = match resolve_address(transaction, camp_id, &address, actor)? {
        AddressingOutcome::Resolved(value) => value,
        AddressingOutcome::Rejected(result) => return Ok(result),
    };
    let now = chrono::Utc::now();
    let now_text = now.to_rfc3339();
    ensure_resolution_conversations(transaction, camp_id, &mut resolution, &now_text)?;
    let message_id = Uuid::new_v4().to_string();
    let body = "Start the current Mission.".to_string();
    let content = normalize_content(vec![StructuredThreadMessageSegment::Text {
        text: body.clone(),
    }]);
    let execution = ExecutionRequest {
        task_id: None,
        purpose: "Start the current Mission".into(),
        completion_role: required_completion_role(),
        budget: None,
    };
    let queued = queue_camp_message_and_runs(
        transaction,
        QueueThreadMessageInput {
            camp_message_id: &message_id,
            camp_id,
            body: &body,
            structured_content: &content,
            source_attachments: &mission.source_attachments,
            prepared_attachment_ids: &[],
            legacy_attachment_publication_operation_id: None,
            managed_attachment_ingest_intent_id: None,
            consume_composer_draft: false,
            draft_client: &DraftClient::default(),
            draft_revision: 1,
            address_mode: address.mode(),
            reply_to_camp_message_id: None,
            resolution: &resolution,
            execution: Some(&execution),
            actor,
            message_author: None,
            origin_kind: Some("mission"),
            execution_epoch: None,
            command_id,
            now: &now_text,
            generated_camp_name: None,
        },
    )?;
    let delivery_id = queued
        .delivery_ids
        .first()
        .context("Mission start created no Delivery")?;
    transaction.execute(
        "INSERT INTO mission_start(message_id,mission_id,delivery_id,created_at,command_id) \
         VALUES(?1,?2,?3,?4,?5)",
        params![
            message_id,
            mission.info.mission_id,
            delivery_id,
            now_text,
            command_id
        ],
    )?;
    Ok(CommandHandlerResult::accepted(
        "mission.started",
        json!({"missionId":mission.info.mission_id,"threadId":camp_id,"threadMessageId":message_id,"deliveryIds":queued.delivery_ids}),
        Some(EntityReference {
            entity_type: "mission".into(),
            entity_id: mission.info.mission_id.clone(),
        }),
    ))
}

#[derive(Debug, Clone)]
pub(crate) struct ExternalChannelAdmissionInput {
    pub source_attachments: Vec<LocalAttachmentSourceRef>,
    pub camp_id: String,
    pub external_principal_id: String,
    pub body: String,
    pub structured_content: StructuredThreadMessageContent,
    pub addressed_agent_ids: Vec<String>,
    pub command_id: String,
    pub now: String,
}

#[derive(Debug, Clone)]
pub(crate) struct ExternalChannelAdmissionResult {
    pub camp_message_id: String,
    pub delivery_ids: Vec<String>,
    pub camp_sequence: i64,
}

#[derive(Debug, Clone)]
pub(crate) struct ScheduledAutomationAdmissionInput {
    pub automation_run_id: String,
    pub automation_name: String,
    pub prompt: String,
    pub member_id: String,
    pub project_binding_kind: ProjectBindingKind,
    pub project_path: String,
    pub now: String,
}

#[derive(Debug, Clone)]
pub(crate) struct ScheduledAutomationAdmissionResult {
    pub camp_id: String,
    pub camp_message_id: String,
    pub delivery_id: String,
}

#[derive(Debug, Clone, Copy)]
struct ThreadMessageAuthor<'a> {
    author_type: &'a str,
    author_id: &'a str,
    source_agent_run_id: Option<&'a str>,
}

#[derive(Debug, Clone, Copy)]
struct UserThreadMessageAttachmentCommit<'a> {
    legacy_publication_operation_id: Option<&'a str>,
    managed_ingest_intent_id: Option<&'a str>,
    source: UserThreadMessageSource<'a>,
}

#[derive(Debug, Clone, Copy)]
enum UserThreadMessageSource<'a> {
    Composer,
    Inline(
        &'a [MessageQuoteSnapshot],
        crate::steer::UserDeliveryMode,
        Option<&'a [crate::steer::ActiveInputTarget]>,
    ),
    Automation(Option<&'a str>),
    #[cfg(test)]
    FixtureComposer,
}

impl UserThreadMessageSource<'_> {
    fn consumes_composer(self) -> bool {
        match self {
            Self::Composer => true,
            #[cfg(test)]
            Self::FixtureComposer => true,
            _ => false,
        }
    }
}

struct ThreadMessageSubmission {
    body: String,
    structured_content: StructuredThreadMessageContent,
    source_attachments: Vec<LocalAttachmentSourceRef>,
    prepared_attachment_ids: Vec<String>,
    address: ThreadMessageAddress,
    reply_to_camp_message_id: Option<String>,
    generated_camp_name: String,
}

#[derive(Debug, Clone)]
enum ThreadMessageAddress {
    Default,
    Explicit { agent_ids: Vec<String> },
    Broadcast,
}

impl ThreadMessageAddress {
    fn mode(&self) -> &'static str {
        match self {
            Self::Default => "default",
            Self::Explicit { .. } => "explicit",
            Self::Broadcast => "broadcast",
        }
    }
}

fn materialize_leading_member_mention(
    content: &mut StructuredThreadMessageContent,
    agent_id: String,
) {
    content.insert(
        0,
        StructuredThreadMessageSegment::MemberMention { agent_id },
    );
    let has_leading_whitespace = matches!(
        content.get(1),
        Some(StructuredThreadMessageSegment::Text { text })
            if text.chars().next().is_some_and(char::is_whitespace)
    );
    if !has_leading_whitespace {
        content.insert(
            1,
            StructuredThreadMessageSegment::Text {
                text: " ".to_string(),
            },
        );
    }
    *content = normalize_content(std::mem::take(content));
}

fn load_structured_draft_submission(
    client: &DraftClient,
    transaction: &Transaction<'_>,
    camp_id: &str,
    expected_revision: i64,
) -> Result<std::result::Result<ThreadMessageSubmission, CommandHandlerResult>> {
    let stored = transaction
        .query_row(
            &format!(
                r#"
            SELECT structured_content_json, revision,
                   reply_to_camp_message_id, recipient_selection_required,
                   continuation_source_message_id,
                   continuation_suppressed_source_message_id,
                   recipient_selection_touched, source_attachments_json
            FROM camp_composer_draft
            WHERE client_id = '{client}' AND camp_id = ?1
            "#,
                client = client.sql_key()
            ),
            [camp_id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, i64>(1)?,
                    row.get::<_, Option<String>>(2)?,
                    row.get::<_, bool>(3)?,
                    row.get::<_, Option<String>>(4)?,
                    row.get::<_, Option<String>>(5)?,
                    row.get::<_, bool>(6)?,
                    row.get::<_, String>(7)?,
                ))
            },
        )
        .optional()?;
    let Some((
        content_json,
        revision,
        reply_to_camp_message_id,
        recipient_required,
        continuation_source_message_id,
        continuation_suppressed_source_message_id,
        recipient_selection_touched,
        source_attachments_json,
    )) = stored
    else {
        return Ok(Err(rejected(
            "draft_changed",
            "Thread Composer Draft no longer matches the requested Revision",
        )));
    };
    if revision != expected_revision {
        return Ok(Err(rejected(
            "draft_changed",
            "Thread Composer Draft no longer matches the requested Revision",
        )));
    }

    let composer_document = parse_composer_document_json(&content_json)
        .context("Thread Composer Draft contains invalid Composer Document")?;
    let mut content = composer_document_to_content(&composer_document)?;
    validate_user_authored_content(&content)?;
    if reply_to_camp_message_id.is_none()
        && !recipient_selection_touched
        && !has_all_members_mention(&content)
        && member_mention_ids(&content).is_empty()
        && let Some(source_message_id) = continuation_source_message_id.as_deref()
        && continuation_suppressed_source_message_id.as_deref() != Some(source_message_id)
    {
        let source_recipient = transaction
            .query_row(
                r#"
                SELECT address_mode, addressed_agent_ids_json
                FROM camp_message
                WHERE id = ?1 AND camp_id = ?2
                  AND author_type = 'user'
                  AND tombstoned_at IS NULL
                "#,
                params![source_message_id, camp_id],
                |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)),
            )
            .optional()?;
        let continuation_agent_id = source_recipient.and_then(|(mode, agent_ids_json)| {
            if mode != "explicit" {
                return None;
            }
            serde_json::from_str::<Vec<String>>(&agent_ids_json)
                .ok()
                .filter(|agent_ids| agent_ids.len() == 1)
                .and_then(|mut agent_ids| agent_ids.pop())
        });
        let Some(continuation_agent_id) = continuation_agent_id else {
            return Ok(Err(rejected(
                "continuation_recipient_required",
                "Continuation recipient is no longer valid; choose an explicit replacement recipient",
            )));
        };
        if active_address_target(transaction, camp_id, &continuation_agent_id)?.is_none() {
            return Ok(Err(rejected(
                "continuation_recipient_required",
                "Continuation recipient is unavailable; choose an explicit replacement recipient",
            )));
        }
        materialize_leading_member_mention(&mut content, continuation_agent_id);
    }
    let prepared_attachment_ids = {
        let mut statement = transaction.prepare(&format!(
            r#"
            SELECT id
            FROM prepared_attachment
            WHERE camp_id = ?1 AND client_id = '{client}' AND state = 'ready'
            ORDER BY ordinal, id
            "#,
            client = client.sql_key()
        ))?;
        statement
            .query_map([camp_id], |row| row.get::<_, String>(0))?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let source_attachments = parse_source_attachments(&source_attachments_json)?;
    if !load_quotes(transaction, QuoteStorage::ClientCampDraft(client), camp_id)?.is_empty() {
        let body = crate::camp_content::render_current_plain_text(transaction, &content)?;
        anyhow::ensure!(!body.trim().is_empty(), "quote.question_required");
    }
    if !prepared_attachment_ids.is_empty() && !source_attachments.is_empty() {
        anyhow::bail!("Thread Composer Draft mixes legacy Prepared and Source Attachments");
    }
    load_structured_content_submission(
        transaction,
        camp_id,
        content,
        source_attachments,
        reply_to_camp_message_id,
        recipient_required,
        prepared_attachment_ids,
    )
}

fn load_structured_content_submission(
    transaction: &Transaction<'_>,
    camp_id: &str,
    mut content: StructuredThreadMessageContent,
    source_attachments: Vec<LocalAttachmentSourceRef>,
    reply_to_camp_message_id: Option<String>,
    recipient_required: bool,
    prepared_attachment_ids: Vec<String>,
) -> Result<std::result::Result<ThreadMessageSubmission, CommandHandlerResult>> {
    if recipient_required {
        return Ok(Err(rejected(
            "reply_recipient_required",
            "Reply author is unavailable; choose an explicit replacement recipient",
        )));
    }
    if let Some(reply_id) = &reply_to_camp_message_id {
        let reply_is_available: bool = transaction.query_row(
            r#"
            SELECT EXISTS(
                SELECT 1 FROM camp_message
                WHERE id = ?1 AND camp_id = ?2 AND tombstoned_at IS NULL
            )
            "#,
            params![reply_id, camp_id],
            |row| row.get(0),
        )?;
        if !reply_is_available {
            return Ok(Err(rejected(
                "camp_message.invalid_reply",
                "Reply target is outside the Thread or no longer available",
            )));
        }
    }

    if let Err(rejection) =
        crate::thread_reference::capture_titles(transaction, camp_id, &mut content)?
    {
        return Ok(Err(rejection));
    }
    let actual_input = content.iter().any(|segment| {
        matches!(segment,
        StructuredThreadMessageSegment::Text { text } if !text.trim().is_empty())
    }) || content.iter().any(|segment| {
        matches!(
            segment,
            StructuredThreadMessageSegment::ProjectFileReference { .. }
                | StructuredThreadMessageSegment::SkillMention { .. }
                | StructuredThreadMessageSegment::MemberMention { .. }
                | StructuredThreadMessageSegment::AllMembersMention
        )
    });
    if !actual_input && source_attachments.is_empty() && prepared_attachment_ids.is_empty() {
        return Ok(Err(rejected(
            "camp_message.empty_body",
            "请填写这次的问题后再发送",
        )));
    }
    let mentioned_agent_ids = member_mention_ids(&content);
    let mut member_names = BTreeMap::new();
    for agent_id in &mentioned_agent_ids {
        let display_name = transaction
            .query_row(
                "SELECT display_name FROM agent_profile WHERE id = ?1",
                [agent_id],
                |row| row.get::<_, String>(0),
            )
            .optional()?;
        if display_name.is_none()
            || active_address_target(transaction, camp_id, agent_id)?.is_none()
        {
            return Ok(Err(rejected(
                "mention_target_unavailable",
                "Every Member Mention must identify a present current Thread member",
            )));
        }
        member_names.insert(
            agent_id.clone(),
            display_name.expect("checked Member Mention identity"),
        );
    }
    let body = match render_plain_text(&content, |agent_id| member_names.get(agent_id).cloned()) {
        Ok(body) => body,
        Err(error) => {
            return Ok(Err(CommandHandlerResult::rejected(
                "camp_message.invalid_content",
                json!({"message":error.to_string(),"segmentIndex":error.downcast_ref::<crate::camp_content::ContentSegmentError>().map(|error|error.segment_index).unwrap_or(0)}),
            )));
        }
    };
    if body.trim().is_empty() && prepared_attachment_ids.is_empty() && source_attachments.is_empty()
    {
        return Ok(Err(rejected(
            "camp_message.empty_body",
            "Thread message must contain text or at least one ready attachment",
        )));
    }
    let generated_camp_name =
        generated_camp_name(&content, |agent_id| member_names.get(agent_id).cloned())?;

    let address = if has_all_members_mention(&content) {
        ThreadMessageAddress::Broadcast
    } else if mentioned_agent_ids.is_empty() {
        ThreadMessageAddress::Default
    } else {
        ThreadMessageAddress::Explicit {
            agent_ids: mentioned_agent_ids,
        }
    };
    Ok(Ok(ThreadMessageSubmission {
        body,
        structured_content: content,
        source_attachments,
        prepared_attachment_ids,
        address,
        reply_to_camp_message_id,
        generated_camp_name,
    }))
}

struct QueueThreadMessageInput<'a> {
    camp_message_id: &'a str,
    camp_id: &'a str,
    body: &'a str,
    structured_content: &'a [StructuredThreadMessageSegment],
    source_attachments: &'a [LocalAttachmentSourceRef],
    prepared_attachment_ids: &'a [String],
    legacy_attachment_publication_operation_id: Option<&'a str>,
    managed_attachment_ingest_intent_id: Option<&'a str>,
    consume_composer_draft: bool,
    draft_client: &'a DraftClient,
    draft_revision: i64,
    address_mode: &'a str,
    reply_to_camp_message_id: Option<&'a str>,
    resolution: &'a AddressResolution,
    execution: Option<&'a ExecutionRequest>,
    actor: &'a ActorRef,
    message_author: Option<ThreadMessageAuthor<'a>>,
    origin_kind: Option<&'a str>,
    execution_epoch: Option<i64>,
    command_id: &'a str,
    now: &'a str,
    generated_camp_name: Option<String>,
}

fn queue_camp_message_and_runs(
    transaction: &Transaction<'_>,
    input: QueueThreadMessageInput<'_>,
) -> Result<QueuedThreadMessage> {
    let (activation_state, has_lead): (String, bool) = transaction.query_row(
        "SELECT activation_state, default_lead_agent_id IS NOT NULL FROM camp WHERE id = ?1",
        [input.camp_id],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )?;
    anyhow::ensure!(
        activation_state != "pending" || has_lead,
        "camp_message.no_addressable_member"
    );
    transaction.execute(
        r#"
        UPDATE camp
        SET last_message_sequence = last_message_sequence + 1,
            activation_state = 'active',
            title = CASE
                WHEN name_origin = 'default' AND ?3 IS NOT NULL THEN ?3
                ELSE title
            END,
            name_origin = CASE
                WHEN name_origin = 'default' AND ?3 IS NOT NULL THEN 'generated'
                ELSE name_origin
            END,
            version = version + 1,
            updated_at = ?2
        WHERE id = ?1
        "#,
        params![
            input.camp_id,
            input.now,
            input.generated_camp_name.as_deref()
        ],
    )?;
    if activation_state == "pending" {
        append_domain_event(
            transaction,
            "camp.activated",
            Some(input.camp_id),
            Some(("camp", input.camp_id)),
            input.actor,
            input.execution_epoch,
            &json!({ "activationState": "active" }),
        )?;
    }
    let camp_sequence: i64 = transaction.query_row(
        "SELECT last_message_sequence FROM camp WHERE id = ?1",
        [input.camp_id],
        |row| row.get(0),
    )?;

    let actor_author = actor_parts(input.actor);
    let (author_type, author_id, source_agent_run_id) =
        input.message_author.map_or(actor_author, |author| {
            (
                author.author_type,
                author.author_id,
                author.source_agent_run_id,
            )
        });
    let addressed_agent_ids = input
        .resolution
        .targets
        .iter()
        .map(|target| target.agent_id.clone())
        .collect::<Vec<_>>();
    let addressed_agent_ids_json = serde_json::to_string(&addressed_agent_ids)?;
    let structured_content_json = serde_json::to_string(input.structured_content)?;
    let source_attachments_json = serialize_source_attachments(input.source_attachments)?;
    let content_digest = canonical_content_digest(input.structured_content)?;
    let origin_kind = input.origin_kind.unwrap_or(match author_type {
        "agent" => "agent",
        "external_principal" => "channel",
        "user" if matches!(input.actor, ActorRef::User { .. }) => "local_composer",
        "user" => "system",
        _ => "system",
    });
    let recall_state = if origin_kind == "local_composer"
        && input.execution.is_some()
        && !addressed_agent_ids.is_empty()
    {
        "recallable"
    } else {
        "ineligible"
    };
    transaction.execute(
        r#"
        INSERT INTO camp_message(
            id, camp_id, sequence,
            author_type, author_id, source_agent_run_id, body,
            structured_content_json, content_digest,
            source_attachments_json,
            address_mode, addressed_agent_ids_json,
            reply_to_camp_message_id, camp_turn_id, agent_run_id,
            tombstoned_at, version, created_at, updated_at,
            origin_kind, recall_state, source_operation_id
        ) VALUES (
            ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10,
            ?11, ?12, ?13, NULL, NULL, NULL, 1, ?14, ?14, ?15, ?16, ?17
        )
        "#,
        params![
            input.camp_message_id,
            input.camp_id,
            camp_sequence,
            author_type,
            author_id,
            source_agent_run_id,
            input.body,
            structured_content_json,
            content_digest,
            source_attachments_json,
            input.address_mode,
            addressed_agent_ids_json,
            input.reply_to_camp_message_id,
            input.now,
            origin_kind,
            recall_state,
            input.command_id,
        ],
    )?;
    if !input.consume_composer_draft
        && (!input.prepared_attachment_ids.is_empty()
            || input.legacy_attachment_publication_operation_id.is_some()
            || input.managed_attachment_ingest_intent_id.is_some())
    {
        anyhow::bail!("Non-Composer Thread message cannot consume Composer attachments");
    }
    if input.legacy_attachment_publication_operation_id.is_some()
        && input.managed_attachment_ingest_intent_id.is_some()
    {
        anyhow::bail!("Thread message cannot commit legacy and Managed attachments together");
    }
    let attachment_publication = if input.draft_client.is_desktop()
        && input.consume_composer_draft
        && input.source_attachments.is_empty()
        && input.legacy_attachment_publication_operation_id.is_none()
        && input.managed_attachment_ingest_intent_id.is_none()
    {
        ThreadAttachmentPublicationCoordinator.commit_composer_intent(
            transaction,
            input.camp_id,
            input.camp_message_id,
            input.command_id,
            input.draft_revision,
            input.prepared_attachment_ids,
        )?
    } else {
        None
    };
    if let Some(intent_id) = input.managed_attachment_ingest_intent_id {
        ManagedAttachmentService.commit_ingest(
            transaction,
            CommitManagedAttachmentIngest {
                intent_id,
                camp_id: input.camp_id,
                camp_message_id: input.camp_message_id,
                expected_source: ManagedAttachmentIngestSource::Composer,
                created_by_type: author_type,
                created_by_id: author_id,
                now: input.now,
            },
        )?;
        consume_prepared_attachments_for_managed_ingest(
            transaction,
            input.camp_id,
            input.prepared_attachment_ids,
        )?;
    } else if input.consume_composer_draft && !input.draft_client.is_desktop() {
        anyhow::ensure!(
            input.prepared_attachment_ids.is_empty(),
            "Web Draft cannot consume legacy Prepared attachments"
        );
        crate::camp_attachment::consume_client_draft(
            transaction,
            input.camp_id,
            input.draft_client,
        )?;
    } else if input.consume_composer_draft {
        consume_prepared_attachments(
            transaction,
            input.camp_id,
            input.camp_message_id,
            input.prepared_attachment_ids,
            input.now,
        )?;
    }
    if let Some(operation_id) = input.legacy_attachment_publication_operation_id {
        commit_publication_in_message_transaction(
            transaction,
            Some(operation_id),
            input.camp_id,
            input.prepared_attachment_ids,
        )?;
    } else if let Some(publication) = attachment_publication.as_ref() {
        ThreadAttachmentPublicationCoordinator.bind_message_attachments(
            transaction,
            input.camp_message_id,
            publication,
        )?;
    }
    index_camp_message(
        transaction,
        input.camp_message_id,
        input.camp_id,
        input.body,
        &addressed_agent_ids_json,
    )?;
    let deliveries = if input.execution.is_some() {
        enqueue_message_deliveries(
            transaction,
            input.camp_id,
            input.camp_message_id,
            &addressed_agent_ids,
            input.now,
        )?
    } else {
        Vec::new()
    };
    let delivery_ids = deliveries
        .iter()
        .map(|delivery| delivery.delivery_id.clone())
        .collect::<Vec<_>>();

    append_domain_event(
        transaction,
        "camp_message.sent",
        Some(input.camp_id),
        Some(("camp_message", input.camp_message_id)),
        input.actor,
        input.execution_epoch,
        &json!({
            "sequence": camp_sequence,
            "addressSource": input.resolution.source,
            "addressedAgentIds": addressed_agent_ids,
            "deliveryIds": delivery_ids,
        }),
    )?;
    crate::message_changes::record(
        transaction,
        input.camp_id,
        matches!(author_type, "user" | "external_principal"),
        &[],
    );
    for delivery in &deliveries {
        append_domain_event(
            transaction,
            "camp_message_delivery.waiting",
            Some(input.camp_id),
            Some(("camp_message_delivery", &delivery.delivery_id)),
            input.actor,
            input.execution_epoch,
            &json!({
                "messageId": input.camp_message_id,
                "recipientAgentId": delivery.recipient_agent_id,
                "queueSequence": delivery.queue_sequence,
            }),
        )?;
    }
    Ok(QueuedThreadMessage {
        camp_sequence,
        delivery_ids,
    })
}

#[derive(Debug, Clone)]
struct AddressTarget {
    agent_id: String,
    conversation_id: Option<String>,
}

fn ensure_resolution_conversations(
    transaction: &Transaction<'_>,
    camp_id: &str,
    resolution: &mut AddressResolution,
    now: &str,
) -> Result<Vec<String>> {
    let mut created = Vec::new();
    for target in &mut resolution.targets {
        if target.conversation_id.is_some() {
            continue;
        }
        let conversation_id = Uuid::new_v4().to_string();
        transaction.execute(
            r#"
            INSERT INTO conversation(
                id, camp_id, agent_id,
                provider_override, model_override, action_permission_profile_ref,
                native_session_id, summary,
                summary_through_message_sequence,
                last_message_sequence,
                version, created_at, updated_at
            ) VALUES (?1, ?2, ?3, NULL, NULL, NULL, NULL, NULL, 0, 0, 1, ?4, ?4)
            "#,
            params![conversation_id, camp_id, target.agent_id, now],
        )?;
        target.conversation_id = Some(conversation_id.clone());
        created.push(conversation_id);
    }
    Ok(created)
}

#[derive(Debug)]
struct AddressResolution {
    source: &'static str,
    targets: Vec<AddressTarget>,
}

enum AddressingOutcome {
    Resolved(AddressResolution),
    Rejected(CommandHandlerResult),
}

fn resolve_address(
    transaction: &Connection,
    camp_id: &str,
    address: &ThreadMessageAddress,
    actor: &ActorRef,
) -> Result<AddressingOutcome> {
    match address {
        ThreadMessageAddress::Default => {
            let default_lead = transaction.query_row(
                "SELECT default_lead_agent_id FROM camp WHERE id = ?1",
                [camp_id],
                |row| row.get::<_, Option<String>>(0),
            )?;
            let Some(default_lead) = default_lead else {
                if active_member_count(transaction, camp_id)? == 0 {
                    return Ok(AddressingOutcome::Resolved(AddressResolution {
                        source: "default_lead",
                        targets: Vec::new(),
                    }));
                }
                return Ok(AddressingOutcome::Rejected(rejected(
                    "camp.default_lead_invariant",
                    "Thread has active members but no valid Default Lead",
                )));
            };
            let Some(target) = active_address_target(transaction, camp_id, &default_lead)? else {
                return Ok(AddressingOutcome::Rejected(rejected(
                    "camp.default_lead_invariant",
                    "Default Lead is not an active addressable member",
                )));
            };
            Ok(AddressingOutcome::Resolved(AddressResolution {
                source: "default_lead",
                targets: vec![target],
            }))
        }
        ThreadMessageAddress::Explicit { agent_ids } => {
            if agent_ids.is_empty() {
                return Ok(AddressingOutcome::Rejected(rejected(
                    "camp_message.empty_explicit_address",
                    "Explicit address requires at least one Agent",
                )));
            }
            let mut seen = HashSet::new();
            let mut targets = Vec::new();
            for agent_id in agent_ids {
                if !seen.insert(agent_id) {
                    continue;
                }
                let Some(target) = active_address_target(transaction, camp_id, agent_id)? else {
                    return Ok(AddressingOutcome::Rejected(rejected(
                        "camp_message.invalid_explicit_target",
                        "Every explicit target must be an active Thread member",
                    )));
                };
                targets.push(target);
            }
            Ok(AddressingOutcome::Resolved(AddressResolution {
                source: "explicit",
                targets,
            }))
        }
        ThreadMessageAddress::Broadcast => {
            let sender_agent_id = match actor {
                ActorRef::Agent { agent_id, .. } => Some(agent_id.as_str()),
                _ => None,
            };
            let mut statement = transaction.prepare(
                r#"
                SELECT camp_member.agent_id, conversation.id
                FROM camp_member
                JOIN camp ON camp.id = camp_member.camp_id
                JOIN agent_profile ON agent_profile.id = camp_member.agent_id
                LEFT JOIN conversation
                  ON conversation.camp_id = camp_member.camp_id
                 AND conversation.agent_id = camp_member.agent_id
                WHERE camp_member.camp_id = ?1
                  AND camp_member.status = 'active'
                  AND camp_member.leave_requested_at IS NULL
                  AND agent_profile.profile_status = 'present'
                ORDER BY camp_member.joined_at, camp_member.agent_id
                "#,
            )?;
            let rows = statement.query_map([camp_id], |row| {
                Ok(AddressTarget {
                    agent_id: row.get(0)?,
                    conversation_id: row.get(1)?,
                })
            })?;
            let mut targets = Vec::new();
            for row in rows {
                let target = row?;
                if sender_agent_id == Some(target.agent_id.as_str()) {
                    continue;
                }
                targets.push(target);
            }
            Ok(AddressingOutcome::Resolved(AddressResolution {
                source: "broadcast",
                targets,
            }))
        }
    }
}

fn active_member_count(transaction: &Connection, camp_id: &str) -> Result<i64> {
    transaction
        .query_row(
            r#"
            SELECT COUNT(*)
            FROM camp_member
            JOIN agent_profile ON agent_profile.id = camp_member.agent_id
            WHERE camp_member.camp_id = ?1
              AND camp_member.status = 'active'
              AND camp_member.leave_requested_at IS NULL
              AND agent_profile.profile_status = 'present'
            "#,
            [camp_id],
            |row| row.get(0),
        )
        .context("failed to count active Thread members")
}

fn active_address_target(
    transaction: &Connection,
    camp_id: &str,
    agent_id: &str,
) -> Result<Option<AddressTarget>> {
    transaction
        .query_row(
            r#"
            SELECT camp_member.agent_id, conversation.id
            FROM camp_member
            JOIN camp ON camp.id = camp_member.camp_id
            JOIN agent_profile ON agent_profile.id = camp_member.agent_id
            LEFT JOIN conversation
              ON conversation.camp_id = camp_member.camp_id
             AND conversation.agent_id = camp_member.agent_id
            WHERE camp_member.camp_id = ?1
              AND camp_member.agent_id = ?2
              AND camp_member.status = 'active'
              AND camp_member.leave_requested_at IS NULL
              AND agent_profile.profile_status = 'present'
            "#,
            params![camp_id, agent_id],
            |row| {
                Ok(AddressTarget {
                    agent_id: row.get(0)?,
                    conversation_id: row.get(1)?,
                })
            },
        )
        .optional()
        .context("failed to resolve active Thread member Conversation")
}

pub(crate) fn actor_can_write_camp(
    connection: &Connection,
    actor: &ActorRef,
    execution_epoch: Option<i64>,
    camp_id: &str,
) -> Result<bool> {
    let ActorRef::Agent {
        agent_id,
        source_agent_run_id,
    } = actor
    else {
        return Ok(true);
    };
    let Some(execution_epoch) = execution_epoch else {
        return Ok(false);
    };
    let count: i64 = connection.query_row(
        r#"
        SELECT COUNT(*)
        FROM agent_run
        LEFT JOIN camp_turn ON camp_turn.id = agent_run.camp_turn_id
        JOIN conversation ON conversation.id = agent_run.conversation_id
        JOIN camp_member
          ON camp_member.camp_id = COALESCE(agent_run.camp_id, camp_turn.camp_id)
         AND camp_member.agent_id = conversation.agent_id
        JOIN agent_profile ON agent_profile.id = conversation.agent_id
        WHERE agent_run.id = ?1
          AND COALESCE(agent_run.camp_id, camp_turn.camp_id) = ?2
          AND conversation.agent_id = ?3
          AND agent_run.execution_epoch = ?4
          AND agent_run.status IN ('running', 'waiting')
          AND agent_run.cancel_requested_at IS NULL
          AND camp_member.status = 'active'
          AND camp_member.leave_requested_at IS NULL
          AND camp_member.version = CAST(
              json_extract(agent_run.effective_config_json, '$.campMemberVersion')
              AS INTEGER
          )
        "#,
        params![source_agent_run_id, camp_id, agent_id, execution_epoch,],
        |row| row.get(0),
    )?;
    Ok(count == 1)
}

enum TaskReadScope {
    All,
}

impl TaskReadScope {
    fn can_read(&self, _task: &TaskRecord) -> bool {
        true
    }
}

fn task_read_scope(
    connection: &Connection,
    camp_id: &str,
    actor: &ActorRef,
    execution_epoch: Option<i64>,
) -> Result<TaskReadScope> {
    match actor {
        ActorRef::User { .. } => Ok(TaskReadScope::All),
        ActorRef::Agent { .. } => {
            if !actor_can_write_camp(connection, actor, execution_epoch, camp_id)? {
                anyhow::bail!(
                    "task.query_forbidden: AgentRun is stale or outside the active Thread"
                );
            }
            Ok(TaskReadScope::All)
        }
        ActorRef::System { .. } => {
            anyhow::bail!("task.query_forbidden: System Actors cannot read business Tasks")
        }
    }
}

fn task_record_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<TaskRecord> {
    let status = match row.get::<_, String>(5)?.as_str() {
        "pending" => TaskStatus::Pending,
        "in_progress" => TaskStatus::InProgress,
        "blocked" => TaskStatus::Blocked,
        "completed" => TaskStatus::Completed,
        "cancelled" => TaskStatus::Cancelled,
        value => {
            return Err(rusqlite::Error::FromSqlConversionFailure(
                5,
                rusqlite::types::Type::Text,
                format!("invalid Task status: {value}").into(),
            ));
        }
    };
    let acceptance_criteria_json = row.get::<_, String>(4)?;
    let acceptance_criteria = serde_json::from_str(&acceptance_criteria_json).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(4, rusqlite::types::Type::Text, Box::new(error))
    })?;
    Ok(TaskRecord {
        id: row.get(0)?,
        camp_id: row.get(1)?,
        title: row.get(2)?,
        description: row.get(3)?,
        acceptance_criteria,
        status,
        assignee_agent_id: row.get(6)?,
        blocked_reason: row.get(7)?,
        completion_summary: row.get(8)?,
        cancel_reason: row.get(9)?,
        created_by_type: row.get(10)?,
        created_by_id: row.get(11)?,
        source_agent_run_id: row.get(12)?,
        closed_by_type: row.get(13)?,
        closed_by_id: row.get(14)?,
        closed_by_agent_run_id: row.get(15)?,
        created_at: row.get(16)?,
        updated_at: row.get(17)?,
        closed_at: row.get(18)?,
    })
}

fn load_task_record(transaction: &Connection, task_id: &str) -> Result<Option<TaskRecord>> {
    transaction
        .query_row(
            r#"
            SELECT id, camp_id, title, description, acceptance_criteria_json, status,
                   assignee_agent_id, blocked_reason, completion_summary, cancel_reason,
                   created_by_type, created_by_id, source_agent_run_id,
                   closed_by_type, closed_by_id, closed_by_agent_run_id,
                   created_at, updated_at, closed_at
            FROM task WHERE id = ?1
            "#,
            [task_id],
            task_record_from_row,
        )
        .optional()
        .map_err(Into::into)
}

fn load_task_detail(
    transaction: &Connection,
    task_id: &str,
    actor: &ActorRef,
    can_update_any: bool,
) -> Result<Option<TaskDetail>> {
    Ok(load_task_record(transaction, task_id)?.map(|task| {
        let available_actions = task_available_actions(actor, &task, can_update_any);
        public_task_detail(task, available_actions)
    }))
}

fn public_task_detail(mut task: TaskRecord, available_actions: Vec<String>) -> TaskDetail {
    task.description = synthesize_task_description(&task.description, &task.acceptance_criteria);
    TaskDetail {
        task,
        available_actions,
    }
}

pub(crate) fn synthesize_task_description(
    raw_description: &str,
    legacy_acceptance_criteria: &[String],
) -> String {
    let items = legacy_acceptance_criteria
        .iter()
        .map(|item| item.trim())
        .filter(|item| !item.is_empty())
        .collect::<Vec<_>>();
    if items.is_empty() {
        return raw_description.to_string();
    }
    let supplement = format!(
        "补充要求：\n{}",
        items
            .into_iter()
            .map(|item| format!("- {item}"))
            .collect::<Vec<_>>()
            .join("\n")
    );
    if raw_description.is_empty() {
        supplement
    } else {
        format!("{raw_description}\n\n{supplement}")
    }
}

fn task_list_row_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<TaskListRow> {
    let status = match row.get::<_, String>(2)?.as_str() {
        "pending" => TaskStatus::Pending,
        "in_progress" => TaskStatus::InProgress,
        "blocked" => TaskStatus::Blocked,
        "completed" => TaskStatus::Completed,
        "cancelled" => TaskStatus::Cancelled,
        value => {
            return Err(rusqlite::Error::FromSqlConversionFailure(
                2,
                rusqlite::types::Type::Text,
                format!("unknown Task status {value}").into(),
            ));
        }
    };
    Ok(TaskListRow {
        task_id: row.get(0)?,
        title: row.get(1)?,
        status,
        assignee_agent_id: row.get(3)?,
        created_at: row.get(4)?,
    })
}

fn task_list_item(actor: &ActorRef, task: TaskListRow, can_update_any: bool) -> TaskListItem {
    TaskListItem {
        task_id: task.task_id,
        title: task.title,
        status: task.status,
        assignee_agent_id: task.assignee_agent_id.clone(),
        available_actions: task_available_actions_for(
            actor,
            task.status,
            task.assignee_agent_id.as_deref(),
            can_update_any,
        ),
    }
}

fn task_available_actions(
    actor: &ActorRef,
    task: &TaskRecord,
    can_update_any: bool,
) -> Vec<String> {
    task_available_actions_for(
        actor,
        task.status,
        task.assignee_agent_id.as_deref(),
        can_update_any,
    )
}

fn task_available_actions_for(
    actor: &ActorRef,
    status: TaskStatus,
    assignee_agent_id: Option<&str>,
    can_update_any: bool,
) -> Vec<String> {
    if matches!(status, TaskStatus::Completed | TaskStatus::Cancelled) {
        return Vec::new();
    }
    if can_update_any {
        return vec!["update".to_string()];
    }
    match actor {
        ActorRef::User { .. } => vec!["update".to_string()],
        ActorRef::Agent { agent_id, .. } if assignee_agent_id == Some(agent_id) => {
            vec!["update".to_string()]
        }
        _ => Vec::new(),
    }
}

fn actor_is_default_lead(connection: &Connection, camp_id: &str, actor: &ActorRef) -> Result<bool> {
    let ActorRef::Agent { agent_id, .. } = actor else {
        return Ok(false);
    };
    connection
        .query_row(
            "SELECT default_lead_agent_id = ?2 FROM camp WHERE id = ?1",
            params![camp_id, agent_id],
            |row| row.get(0),
        )
        .optional()
        .map(|value| value.unwrap_or(false))
        .map_err(Into::into)
}

fn encode_task_cursor(created_at: &str, task_id: &str) -> String {
    let value = format!("{created_at}\0{task_id}");
    value
        .as_bytes()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

fn decode_task_cursor(cursor: &str) -> Result<(String, String)> {
    if cursor.is_empty() || !cursor.len().is_multiple_of(2) {
        anyhow::bail!("task.invalid_cursor: cursor is malformed");
    }
    let bytes = (0..cursor.len())
        .step_by(2)
        .map(|index| u8::from_str_radix(&cursor[index..index + 2], 16))
        .collect::<std::result::Result<Vec<_>, _>>()
        .context("task.invalid_cursor: cursor is malformed")?;
    let decoded =
        String::from_utf8(bytes).context("task.invalid_cursor: cursor is not valid UTF-8")?;
    let Some((created_at, id)) = decoded.split_once('\0') else {
        anyhow::bail!("task.invalid_cursor: cursor boundary is missing");
    };
    if created_at.is_empty() || id.is_empty() {
        anyhow::bail!("task.invalid_cursor: cursor boundary is empty");
    }
    Ok((created_at.to_string(), id.to_string()))
}

fn actor_has_capability(
    transaction: &Transaction<'_>,
    actor: &ActorRef,
    execution_epoch: Option<i64>,
    camp_id: &str,
    capability: &str,
) -> Result<bool> {
    let ActorRef::Agent {
        source_agent_run_id,
        ..
    } = actor
    else {
        return Ok(true);
    };
    if !actor_can_write_camp(transaction, actor, execution_epoch, camp_id)? {
        return Ok(false);
    }
    let effective_config_json: String = transaction.query_row(
        "SELECT effective_config_json FROM agent_run WHERE id = ?1",
        [source_agent_run_id],
        |row| row.get(0),
    )?;
    let effective_config: Value = serde_json::from_str(&effective_config_json)
        .context("AgentRun effective config is invalid")?;
    Ok(effective_config["capabilities"]
        .as_array()
        .is_some_and(|capabilities| {
            capabilities
                .iter()
                .any(|candidate| candidate.as_str() == Some(capability))
        }))
}

fn validate_camp_message_input(command: &SendUserThreadDraftCommand) -> Result<()> {
    if command.draft_revision < 1 {
        anyhow::bail!("draftRevision must be a positive Core Revision");
    }
    if let Some(execution) = &command.execution {
        if execution.purpose.trim().is_empty() {
            anyhow::bail!("Execution request requires purpose");
        }
        if !matches!(execution.completion_role.as_str(), "required" | "optional") {
            anyhow::bail!("completionRole must be required or optional");
        }
        if let Some(budget) = &execution.budget {
            budget.validate()?;
        }
    }
    Ok(())
}

pub(crate) fn build_effective_config(
    transaction: &Transaction<'_>,
    conversation_id: &str,
    agent_id: &str,
    runtime: &FrozenAgentRuntimeConfig,
) -> Result<Value> {
    let (
        default_capabilities_json,
        agent_profile_version,
        capability_overrides_json,
        camp_member_version,
        conversation_version,
    ) = transaction.query_row(
        r#"
        SELECT agent_profile.default_capabilities_json,
               agent_profile.version,
               camp_member.capability_overrides_json,
               camp_member.version,
               conversation.version
        FROM conversation
        JOIN agent_profile ON agent_profile.id = conversation.agent_id
        JOIN camp_member
          ON camp_member.camp_id = conversation.camp_id
         AND camp_member.agent_id = conversation.agent_id
        WHERE conversation.id = ?1 AND conversation.agent_id = ?2
        "#,
        params![conversation_id, agent_id],
        |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, i64>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, i64>(3)?,
                row.get::<_, i64>(4)?,
            ))
        },
    )?;
    let default_capabilities: Vec<String> =
        serde_json::from_str(&default_capabilities_json).context("invalid Agent capabilities")?;
    let overrides: Value =
        serde_json::from_str(&capability_overrides_json).context("invalid capability overrides")?;
    let mut capabilities = default_capabilities.into_iter().collect::<BTreeSet<_>>();
    if let Some(overrides) = overrides.as_object() {
        for (capability, effect) in overrides {
            match effect.as_str() {
                Some("allow") => {
                    capabilities.insert(capability.clone());
                }
                Some("deny") => {
                    capabilities.remove(capability);
                }
                _ => anyhow::bail!("invalid capability override"),
            }
        }
    }
    let mut action_permission_envelope = json!({
        "schemaVersion": 2,
        "rules": [],
    });
    let action_permission_digest = canonical_json_digest(&action_permission_envelope)?;
    action_permission_envelope
        .as_object_mut()
        .expect("Action Permission Envelope is an object")
        .insert(
            "digest".to_string(),
            Value::String(action_permission_digest),
        );
    let mut snapshot = json!({
        "schemaVersion": 3,
        "mcpSnapshotLayout": crate::mcp_projection::RUN_MCP_SNAPSHOT_LAYOUT,
        "agentId": agent_id,
        "agentProfileVersion": agent_profile_version,
        "campMemberVersion": camp_member_version,
        "conversationVersion": conversation_version,
        "runtimeAdapter": runtime.adapter_kind,
        "provider": runtime.adapter_kind,
        "model": runtime.model.model_id,
        "runtime": runtime,
        "capabilities": capabilities,
        "tools": [],
        "actionPermissionEnvelope": action_permission_envelope,
    });
    let config_digest = canonical_json_digest(&snapshot)?;
    snapshot
        .as_object_mut()
        .expect("effective config snapshot is an object")
        .insert("configDigest".to_string(), Value::String(config_digest));
    Ok(snapshot)
}

fn validate_project_path(path: &str) -> Result<()> {
    if path.trim().is_empty() || !Path::new(path).is_absolute() {
        anyhow::bail!("projectPath must be a non-empty absolute path");
    }
    Ok(())
}

const CAMP_NAME_MAX_SCALARS: usize = 80;
pub(crate) const DEFAULT_CAMP_TITLE: &str = "未命名对话";

fn normalize_camp_name(value: &str) -> String {
    value.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn generated_camp_name(
    content: &[StructuredThreadMessageSegment],
    member_name: impl FnMut(&str) -> Option<String>,
) -> Result<String> {
    let title_content: Vec<_> = content_after_leading_mentions(content)
        .iter()
        .map(|segment| match segment {
            StructuredThreadMessageSegment::ThreadReference { title_at_send, .. }
            | StructuredThreadMessageSegment::MissionReference { title_at_send, .. } => {
                StructuredThreadMessageSegment::Text {
                    text: title_at_send.clone(),
                }
            }
            other => other.clone(),
        })
        .collect();
    let title = normalize_camp_name(&render_plain_text(&title_content, member_name)?)
        .chars()
        .take(CAMP_NAME_MAX_SCALARS)
        .collect::<String>();
    Ok(if title.is_empty() {
        DEFAULT_CAMP_TITLE.to_string()
    } else {
        title
    })
}

fn content_after_leading_mentions(
    content: &[StructuredThreadMessageSegment],
) -> &[StructuredThreadMessageSegment] {
    let mut cursor = 0;
    while matches!(
        content.get(cursor),
        Some(StructuredThreadMessageSegment::Text { text }) if text.trim().is_empty()
    ) {
        cursor += 1;
    }

    let mut removed_mention = false;
    loop {
        match content.get(cursor) {
            Some(
                StructuredThreadMessageSegment::MemberMention { .. }
                | StructuredThreadMessageSegment::AllMembersMention,
            ) => {
                removed_mention = true;
                cursor += 1;
            }
            Some(StructuredThreadMessageSegment::Text { text })
                if removed_mention && text.trim().is_empty() =>
            {
                cursor += 1;
            }
            _ => break,
        }
    }

    if !removed_mention {
        return content;
    }
    &content[cursor..]
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct ThreadTurnExecutionBudgetExhaustion {
    pub newly_exhausted: bool,
    pub camp_id: String,
    pub agent_runs_fenced: i64,
    pub allocated_agent_run_responsibilities: i64,
    pub accepted_a2a: i64,
}

pub(crate) fn exhaust_camp_turn_execution_budget(
    transaction: &Transaction<'_>,
    camp_turn_id: &str,
    reason: ThreadTurnExecutionBudgetExhaustionReason,
    command_id: &str,
    now: &str,
    actor: &ActorRef,
    execution_epoch: Option<i64>,
) -> Result<ThreadTurnExecutionBudgetExhaustion> {
    let state = transaction
        .query_row(
            r#"
            SELECT camp_id, status, execution_budget_exhausted_at,
                   execution_budget_root_agent_run_responsibilities
                     + agent_run_responsibilities_allocated,
                   accepted_a2a_allocated,
                   execution_budget_elapsed_seconds,
                   execution_budget_max_agent_run_responsibilities,
                   execution_budget_max_accepted_a2a,
                   execution_budget_deadline_at
            FROM camp_turn WHERE id = ?1
            "#,
            [camp_turn_id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, Option<String>>(2)?,
                    row.get::<_, i64>(3)?,
                    row.get::<_, i64>(4)?,
                    row.get::<_, Option<i64>>(5)?,
                    row.get::<_, i64>(6)?,
                    row.get::<_, i64>(7)?,
                    row.get::<_, Option<String>>(8)?,
                ))
            },
        )
        .optional()?
        .context("ThreadTurn Execution Budget target does not exist")?;
    let (
        camp_id,
        status,
        exhausted_at,
        allocated_agent_run_responsibilities,
        accepted_a2a,
        elapsed_seconds,
        max_agent_run_responsibilities,
        max_accepted_a2a,
        deadline_at,
    ) = state;
    if exhausted_at.is_some() {
        return Ok(ThreadTurnExecutionBudgetExhaustion {
            newly_exhausted: false,
            camp_id,
            agent_runs_fenced: 0,
            allocated_agent_run_responsibilities,
            accepted_a2a,
        });
    }
    if !matches!(status.as_str(), "running" | "waiting") {
        anyhow::bail!("terminal ThreadTurn cannot newly exhaust its Execution Budget");
    }

    let updated = transaction.execute(
        r#"
        UPDATE camp_turn
        SET execution_budget_exhausted_at = ?2,
            execution_budget_exhaustion_reason = ?3,
            execution_budget_exhaustion_command_id = ?4,
            version = version + 1,
            updated_at = ?2
        WHERE id = ?1
          AND status IN ('running', 'waiting')
          AND execution_budget_exhausted_at IS NULL
        "#,
        params![camp_turn_id, now, reason.as_str(), command_id],
    )?;
    if updated != 1 {
        anyhow::bail!("ThreadTurn changed before its Execution Budget was exhausted");
    }
    let settlement = crate::runtime::settle_abortive_camp_turn_in_tx(
        transaction,
        camp_turn_id,
        "execution_budget_exhausted",
        actor,
        now,
    )?;
    let message_deliveries_cancelled = settlement.message_deliveries_cancelled;
    let agent_runs_fenced = settlement.runs.len() as i64;
    append_domain_event(
        transaction,
        "camp_turn.execution_budget_exhausted",
        Some(&camp_id),
        Some(("camp_turn", camp_turn_id)),
        actor,
        execution_epoch,
        &json!({
            "reason": reason.as_str(),
            "commandId": command_id,
            "deadlineAt": deadline_at,
            "elapsedSeconds": elapsed_seconds,
            "maxAgentRunResponsibilities": max_agent_run_responsibilities,
            "maxAcceptedA2a": max_accepted_a2a,
            "allocatedAgentRunResponsibilities": allocated_agent_run_responsibilities,
            "acceptedA2a": accepted_a2a,
            "agentRunsFenced": agent_runs_fenced,
            "messageDeliveriesCancelled": message_deliveries_cancelled,
        }),
    )?;
    Ok(ThreadTurnExecutionBudgetExhaustion {
        newly_exhausted: true,
        camp_id,
        agent_runs_fenced,
        allocated_agent_run_responsibilities,
        accepted_a2a,
    })
}

pub(crate) fn delete_camp_aggregate(transaction: &Connection, camp_id: &str) -> Result<()> {
    crate::message_changes::record_deleted_thread(transaction, camp_id)?;
    transaction.execute(
        r#"
        DELETE FROM legacy_import_map
        WHERE (target_entity_type = 'camp' AND target_entity_id = ?1)
           OR (source_type = 'legacy_task' AND source_id IN (
                SELECT id FROM task WHERE camp_id = ?1
           ))
        "#,
        [camp_id],
    )?;
    // Draft reply/continuation sources reference Camp messages. Remove the Draft
    // before deleting those messages; prepared rows cascade with the Draft.
    transaction.execute(
        "DELETE FROM camp_composer_draft WHERE camp_id = ?1",
        [camp_id],
    )?;
    // An Automation occurrence references its trigger message and Delivery with
    // NO ACTION foreign keys, and terminal occurrences are immutable, so the
    // link cannot be nulled. The occurrence belongs to this Camp: remove it
    // (its notification deliveries cascade) before the Camp's messages and
    // Deliveries. The Automation definition and other occurrences are kept.
    // Historical migration fixtures also use aggregate deletion before the
    // Automation schema exists (for example, the v135-v139 Pi receipt owner).
    let automation_runs_exist: bool = transaction.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'automation_run')",
        [],
        |row| row.get(0),
    )?;
    if automation_runs_exist {
        transaction.execute("DELETE FROM automation_run WHERE camp_id = ?1", [camp_id])?;
    }
    transaction.execute(
        "DELETE FROM message_attachment WHERE camp_id = ?1",
        [camp_id],
    )?;
    // These Camp-owned rows would cascade when the Camp is removed, but their
    // committed message references must be released before deleting messages.
    // The separately prepared Camp attachment cleanup owns filesystem removal.
    transaction.execute(
        "DELETE FROM managed_attachment_ingest_intent WHERE camp_id = ?1",
        [camp_id],
    )?;
    // Current stores can identify Delivery-first Runs directly from agent_run.camp_id.
    // Supported historical migration fixtures predate that column and still exercise
    // aggregate deletion, so keep the original CampTurn ownership path available.
    let agent_run_has_camp_id: bool = transaction.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('agent_run') WHERE name = 'camp_id')",
        [],
        |row| row.get(0),
    )?;
    let camp_agent_run_ids = if agent_run_has_camp_id {
        r#"
        SELECT agent_run.id
        FROM agent_run
        WHERE agent_run.invocation_kind = 'batch'
          AND agent_run.camp_id = ?1
        UNION ALL
        SELECT agent_run.id
        FROM agent_run
        JOIN camp_turn ON camp_turn.id = agent_run.camp_turn_id
        WHERE agent_run.invocation_kind IS NOT 'batch'
          AND camp_turn.camp_id = ?1
        "#
    } else {
        r#"
        SELECT agent_run.id
        FROM agent_run
        JOIN camp_turn ON camp_turn.id = agent_run.camp_turn_id
        WHERE camp_turn.camp_id = ?1
        "#
    };
    let detached_blobs =
        crate::managed_blob::camp_blob_references(transaction, camp_id, camp_agent_run_ids)?;
    // Registration and reference removal share the caller's business transaction.
    let detached_at = chrono::Utc::now().to_rfc3339();
    for blob_id in detached_blobs {
        crate::managed_blob::detach_gc_candidate(
            transaction,
            &blob_id,
            crate::managed_blob::GC_OWNER_CAMP_DELETION,
            &detached_at,
        )?;
    }
    let delivery_queue_exists: bool = transaction.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'camp_message_delivery')",
        [],
        |row| row.get(0),
    )?;
    // Delivery-first Runs own their ordered inputs. Release those edges before
    // deleting the claimed Delivery rows and public messages they reference.
    if delivery_queue_exists {
        transaction.execute(
            &format!("DELETE FROM agent_run_input WHERE agent_run_id IN ({camp_agent_run_ids})"),
            [camp_id],
        )?;
    }
    let mission_start_exists: bool = transaction.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'mission_start')",
        [],
        |row| row.get(0),
    )?;
    if mission_start_exists {
        transaction.execute(
            r#"
            DELETE FROM mission_start
            WHERE mission_id IN (SELECT id FROM mission WHERE camp_id = ?1)
            "#,
            [camp_id],
        )?;
    }
    transaction.execute(
        &format!(
            r#"
        DELETE FROM approval
        WHERE task_id IN (SELECT id FROM task WHERE camp_id = ?1)
           OR action_id IN (
                SELECT action_execution.id
                FROM action_execution
                WHERE action_execution.agent_run_id IN ({camp_agent_run_ids})
           )
        "#
        ),
        [camp_id],
    )?;
    transaction.execute(
        &format!(
            r#"
        DELETE FROM runtime_delivery_checkpoint
        WHERE agent_run_id IN ({camp_agent_run_ids})
        "#
        ),
        [camp_id],
    )?;
    transaction.execute(
        &format!(
            r#"
        DELETE FROM runtime_input_delivery
        WHERE agent_run_id IN ({camp_agent_run_ids})
        "#
        ),
        [camp_id],
    )?;
    transaction.execute(
        &format!(
            r#"
        DELETE FROM context_manifest
        WHERE agent_run_id IN ({camp_agent_run_ids})
        "#
        ),
        [camp_id],
    )?;
    transaction.execute(
        r#"
        DELETE FROM native_session_bootstrap_evidence
        WHERE conversation_id IN (
            SELECT id FROM conversation WHERE camp_id = ?1
        )
        "#,
        [camp_id],
    )?;
    transaction.execute(
        &format!(
            r#"
        DELETE FROM action_attempt
        WHERE action_id IN (
            SELECT action_execution.id
            FROM action_execution
            WHERE action_execution.agent_run_id IN ({camp_agent_run_ids})
        )
        "#
        ),
        [camp_id],
    )?;
    transaction.execute(
        &format!(
            r#"
        DELETE FROM action_execution
        WHERE agent_run_id IN ({camp_agent_run_ids})
        "#
        ),
        [camp_id],
    )?;
    transaction.execute(
        &format!(
            r#"
        DELETE FROM agent_run_execution_evidence
        WHERE agent_run_id IN ({camp_agent_run_ids})
        "#
        ),
        [camp_id],
    )?;
    transaction.execute(
        &format!(
            r#"
        UPDATE agent_run
        SET trigger_message_delivery_id = NULL,
            trigger_conversation_message_id = NULL,
            trigger_camp_message_id = NULL,
            input_ready_at = NULL,
            final_conversation_message_id = NULL,
            final_camp_message_id = NULL
        WHERE id IN ({camp_agent_run_ids})
        "#
        ),
        [camp_id],
    )?;
    if delivery_queue_exists {
        transaction.execute(
            "DELETE FROM camp_message_delivery WHERE camp_id = ?1",
            [camp_id],
        )?;
    }
    transaction.execute("DELETE FROM message_delivery WHERE camp_id = ?1", [camp_id])?;
    transaction.execute(
        "DELETE FROM conversation_message WHERE conversation_id IN (SELECT id FROM conversation WHERE camp_id = ?1)",
        [camp_id],
    )?;
    transaction.execute(
        r#"
        DELETE FROM event_log
        WHERE (camp_id = ?1 OR task_id IN (SELECT id FROM task WHERE camp_id = ?1))
          AND NOT (
              event_type = 'command.result'
              AND command_type = 'camp.delete'
              AND result_status = 'accepted'
          )
        "#,
        [camp_id],
    )?;
    transaction.execute(
        "DELETE FROM turn WHERE runtime_session_id IN (SELECT runtime_session.id FROM runtime_session JOIN task ON task.id = runtime_session.task_id WHERE task.camp_id = ?1)",
        [camp_id],
    )?;
    transaction.execute(
        "DELETE FROM runtime_session WHERE task_id IN (SELECT id FROM task WHERE camp_id = ?1)",
        [camp_id],
    )?;
    transaction.execute(
        "DELETE FROM artifact WHERE task_id IN (SELECT id FROM task WHERE camp_id = ?1)",
        [camp_id],
    )?;
    transaction.execute(
        &format!(
            r#"
        UPDATE agent_run
        SET task_id = NULL
        WHERE id IN ({camp_agent_run_ids})
        "#
        ),
        [camp_id],
    )?;
    transaction.execute("DELETE FROM task WHERE camp_id = ?1", [camp_id])?;
    transaction.execute("DELETE FROM gather_record WHERE camp_id = ?1", [camp_id])?;
    transaction.execute(
        "UPDATE camp_message SET agent_run_id = NULL WHERE camp_id = ?1",
        [camp_id],
    )?;
    transaction.execute(
        &format!(
            r#"
        DELETE FROM agent_run
        WHERE id IN ({camp_agent_run_ids})
        "#
        ),
        [camp_id],
    )?;
    transaction.execute(
        r#"
        DELETE FROM camp_message_reference
        WHERE camp_message_id IN (
            SELECT id FROM camp_message WHERE camp_id = ?1
        )
        "#,
        [camp_id],
    )?;
    transaction.execute(
        r#"
        DELETE FROM camp_message_mention
        WHERE camp_message_id IN (
            SELECT id FROM camp_message WHERE camp_id = ?1
        )
        "#,
        [camp_id],
    )?;
    transaction.execute("DELETE FROM camp_message WHERE camp_id = ?1", [camp_id])?;
    transaction.execute("DELETE FROM camp_turn WHERE camp_id = ?1", [camp_id])?;
    transaction.execute("DELETE FROM conversation WHERE camp_id = ?1", [camp_id])?;
    transaction.execute("DELETE FROM camp_member WHERE camp_id = ?1", [camp_id])?;
    transaction.execute("DELETE FROM camp_view_state WHERE camp_id = ?1", [camp_id])?;
    transaction.execute("DELETE FROM camp WHERE id = ?1", [camp_id])?;
    Ok(())
}
fn require_json_object(value: &Value, field: &str) -> Result<()> {
    if !value.is_object() {
        anyhow::bail!("{field} must be a JSON object");
    }
    Ok(())
}

fn validate_capability_overrides(value: &Value) -> Result<()> {
    require_json_object(value, "capabilityOverrides")?;
    const CAPABILITIES: &[&str] = &[
        "camp.member.manage",
        "camp.default_lead.change",
        "task.create",
        "task.update",
        "agent_run.create",
        "agent_run.retry",
        "agent_run.cancel",
        "member.call",
        "workspace.bind",
        "action.request",
    ];
    for (capability, effect) in value.as_object().expect("validated JSON object") {
        if !CAPABILITIES.contains(&capability.as_str())
            || !matches!(effect.as_str(), Some("allow" | "deny"))
        {
            anyhow::bail!("capabilityOverrides contains an unknown capability or effect");
        }
    }
    Ok(())
}

fn validate_task_input(command: &CreateTaskCommand) -> Result<()> {
    if command.camp_id.trim().is_empty()
        || command.title.trim().is_empty()
        || command.assignee_agent_id.trim().is_empty()
    {
        anyhow::bail!("Task Thread, title, and assignee must not be empty");
    }
    if command.title.trim().chars().count() > 160 {
        anyhow::bail!("Task title must not exceed 160 characters");
    }
    if command.description.trim().chars().count() > 16_000 {
        anyhow::bail!("Task description must not exceed 16000 characters");
    }
    Ok(())
}

fn validate_task_update_input(command: &UpdateTaskCommand) -> Result<()> {
    if command.task_id.trim().is_empty() {
        anyhow::bail!("Task update requires an ID");
    }
    if command.title.is_none()
        && command.description.is_none()
        && command.status.is_none()
        && matches!(command.assignee, TaskAssigneeUpdate::Unchanged)
        && command.blocked_reason.is_none()
        && command.completion_summary.is_none()
        && command.cancel_reason.is_none()
    {
        anyhow::bail!("Task update patch must contain at least one field");
    }
    if let Some(title) = &command.title
        && (title.trim().is_empty() || title.trim().chars().count() > 160)
    {
        anyhow::bail!("Task title must contain 1 to 160 characters");
    }
    if command
        .description
        .as_ref()
        .is_some_and(|description| description.trim().chars().count() > 16_000)
    {
        anyhow::bail!("Task description must not exceed 16000 characters");
    }
    if let TaskAssigneeUpdate::Assign { agent_id } = &command.assignee
        && agent_id.trim().is_empty()
    {
        anyhow::bail!("Task assignee must not be empty");
    }
    for (name, value) in [
        ("blockedReason", command.blocked_reason.as_deref()),
        ("completionSummary", command.completion_summary.as_deref()),
        ("cancelReason", command.cancel_reason.as_deref()),
    ] {
        if let Some(value) = value
            && (value.trim().is_empty() || value.trim().chars().count() > 4_000)
        {
            anyhow::bail!("{name} must contain 1 to 4000 characters");
        }
    }
    Ok(())
}

fn validate_projected_task(task: &TaskRecord) -> std::result::Result<(), String> {
    match task.status {
        TaskStatus::Pending => Ok(()),
        TaskStatus::InProgress if task.assignee_agent_id.is_some() => Ok(()),
        TaskStatus::Blocked
            if task.assignee_agent_id.is_some()
                && task
                    .blocked_reason
                    .as_deref()
                    .is_some_and(|value| !value.is_empty()) =>
        {
            Ok(())
        }
        TaskStatus::Completed
            if task.assignee_agent_id.is_some()
                && task
                    .completion_summary
                    .as_deref()
                    .is_some_and(|value| !value.is_empty()) =>
        {
            Ok(())
        }
        TaskStatus::Cancelled
            if task
                .cancel_reason
                .as_deref()
                .is_some_and(|value| !value.is_empty()) =>
        {
            Ok(())
        }
        TaskStatus::InProgress => Err("in_progress requires an assignee".to_string()),
        TaskStatus::Blocked => Err("blocked requires an assignee and blockedReason".to_string()),
        TaskStatus::Completed => {
            Err("completed requires an assignee and completionSummary".to_string())
        }
        TaskStatus::Cancelled => Err("cancelled requires cancelReason".to_string()),
    }
}

fn task_business_fields_changed(left: &TaskRecord, right: &TaskRecord) -> bool {
    left.title != right.title
        || left.description != right.description
        || left.acceptance_criteria != right.acceptance_criteria
        || left.status != right.status
        || left.assignee_agent_id != right.assignee_agent_id
        || left.blocked_reason != right.blocked_reason
        || left.completion_summary != right.completion_summary
        || left.cancel_reason != right.cancel_reason
}

fn task_creator_parts(actor: &ActorRef) -> Result<(&'static str, &str, Option<&str>)> {
    match actor {
        ActorRef::User { user_id } => Ok(("user", user_id, None)),
        ActorRef::Agent {
            agent_id,
            source_agent_run_id,
        } => Ok(("agent", agent_id, Some(source_agent_run_id))),
        ActorRef::System { .. } => anyhow::bail!("System components cannot create business Tasks"),
    }
}

fn agent_can_update_task(actor: &ActorRef, current_assignee: Option<&str>) -> bool {
    let ActorRef::Agent { agent_id, .. } = actor else {
        return matches!(actor, ActorRef::User { .. });
    };
    current_assignee == Some(agent_id)
}

fn assignee_update_fields_allowed(command: &UpdateTaskCommand) -> bool {
    command.title.is_none()
        && command.description.is_none()
        && matches!(command.assignee, TaskAssigneeUpdate::Unchanged)
        && command.cancel_reason.is_none()
}

fn assignee_transition_allowed(current: TaskStatus, projected: TaskStatus) -> bool {
    current == projected
        || matches!(
            (current, projected),
            (
                TaskStatus::Pending,
                TaskStatus::InProgress | TaskStatus::Blocked | TaskStatus::Completed
            ) | (
                TaskStatus::InProgress,
                TaskStatus::Blocked | TaskStatus::Completed
            ) | (
                TaskStatus::Blocked,
                TaskStatus::InProgress | TaskStatus::Completed
            )
        )
}

fn rejected(code: &str, message: &str) -> CommandHandlerResult {
    CommandHandlerResult::rejected(code, json!({ "message": message }))
}

fn membership_generation_conflict(current_generation: i64) -> CommandHandlerResult {
    CommandHandlerResult::rejected(
        "camp.membership_generation_conflict",
        json!({
            "message": "Thread membership changed before this command was applied",
            "currentMembershipGeneration": current_generation,
        }),
    )
}

fn validate_membership_mutation_source(
    transaction: &Transaction<'_>,
    actor: &ActorRef,
    camp_id: &str,
    source: Option<&ThreadMembershipMutationSource>,
) -> Result<Option<CommandHandlerResult>> {
    let ActorRef::System { component_id } = actor else {
        if source.is_some() {
            return Ok(Some(rejected(
                "camp.membership_source_not_allowed",
                "Only a trusted System reconciler may submit external source evidence",
            )));
        }
        return Ok(None);
    };
    if !TRUSTED_MEMBERSHIP_SYSTEM_COMPONENTS.contains(&component_id.as_str()) {
        return Ok(Some(rejected(
            "camp.membership_system_not_allowed",
            "System component is not allowlisted for Thread membership changes",
        )));
    }
    let Some(source) = source else {
        return Ok(Some(rejected(
            "camp.membership_source_required",
            "Trusted System membership changes require bound source evidence",
        )));
    };
    if source.namespace.trim().is_empty()
        || source.binding_id.trim().is_empty()
        || source.reconciliation_generation < 1
    {
        return Ok(Some(rejected(
            "camp.membership_source_invalid",
            "Membership source namespace, binding and positive generation are required",
        )));
    }
    let last_generation = transaction
        .query_row(
            r#"
            SELECT last_reconciliation_generation
            FROM camp_membership_source_binding
            WHERE camp_id = ?1 AND source_namespace = ?2 AND binding_id = ?3
              AND trusted_component_id = ?4
            "#,
            params![camp_id, source.namespace, source.binding_id, component_id,],
            |row| row.get::<_, i64>(0),
        )
        .optional()?;
    let Some(last_generation) = last_generation else {
        return Ok(Some(rejected(
            "camp.membership_source_untrusted",
            "Membership source is not bound to this Thread and System component",
        )));
    };
    if source.reconciliation_generation != last_generation + 1 {
        return Ok(Some(CommandHandlerResult::rejected(
            "camp.membership_source_generation_conflict",
            json!({
                "message": "Membership source reconciliation generation is not the next expected value",
                "lastReconciliationGeneration": last_generation,
                "expectedReconciliationGeneration": last_generation + 1,
            }),
        )));
    }
    Ok(None)
}

fn advance_membership_source_generation(
    transaction: &Transaction<'_>,
    actor: &ActorRef,
    camp_id: &str,
    source: Option<&ThreadMembershipMutationSource>,
    now: &str,
) -> Result<()> {
    let (ActorRef::System { component_id }, Some(source)) = (actor, source) else {
        return Ok(());
    };
    let updated = transaction.execute(
        r#"
        UPDATE camp_membership_source_binding
        SET last_reconciliation_generation = ?5, updated_at = ?6
        WHERE camp_id = ?1 AND source_namespace = ?2 AND binding_id = ?3
          AND trusted_component_id = ?4
          AND last_reconciliation_generation = ?5 - 1
        "#,
        params![
            camp_id,
            source.namespace,
            source.binding_id,
            component_id,
            source.reconciliation_generation,
            now,
        ],
    )?;
    if updated != 1 {
        anyhow::bail!("membership source generation changed before command commit");
    }
    Ok(())
}

fn actor_parts(actor: &ActorRef) -> (&'static str, &str, Option<&str>) {
    match actor {
        ActorRef::User { user_id } => ("user", user_id, None),
        ActorRef::Agent {
            agent_id,
            source_agent_run_id,
        } => ("agent", agent_id, Some(source_agent_run_id)),
        ActorRef::System { component_id } => ("system", component_id, None),
    }
}

#[derive(Debug)]
struct ThreadMembershipAffectedDelivery {
    id: String,
    camp_turn_id: String,
    status: String,
    dispatch_attempt_count: i64,
    active_dispatch_attempt_id: Option<String>,
    target_agent_run_id: Option<String>,
    failure_code: String,
}

fn camp_membership_affected_deliveries(
    connection: &Connection,
    camp_id: &str,
    agent_id: &str,
    membership_version: i64,
) -> Result<Vec<ThreadMembershipAffectedDelivery>> {
    let mut statement = connection.prepare(
        r#"
        WITH affected AS (
            SELECT delivery.id, delivery.camp_turn_id, delivery.status,
                   delivery.dispatch_attempt_count,
                   delivery.active_dispatch_attempt_id,
                   delivery.target_agent_run_id,
                   delivery.created_at,
                   (
                       delivery.recipient_agent_id = ?2
                       AND delivery.recipient_membership_version_at_admission = ?3
                   ) AS recipient_affected,
                   EXISTS(
                       SELECT 1
                       FROM gather_record
                       JOIN agent_run AS initiator_run
                         ON initiator_run.id = gather_record.initiator_agent_run_id
                       WHERE gather_record.id = delivery.gather_id
                         AND gather_record.camp_id = ?1
                         AND gather_record.initiator_agent_id = ?2
                         AND gather_record.status IN ('collecting', 'ready', 'completing')
                         AND CAST(
                               json_extract(
                                   initiator_run.effective_config_json,
                                   '$.campMemberVersion'
                               ) AS INTEGER
                             ) = ?3
                   ) AS gather_initiator_affected,
                   (
                       delivery.delivery_kind = 'public_a2a'
                       AND delivery.gather_id IS NULL
                       AND EXISTS(
                           SELECT 1
                           FROM agent_run AS source_run
                           JOIN camp_turn AS source_turn
                             ON source_turn.id = source_run.camp_turn_id
                           JOIN conversation AS source_conversation
                             ON source_conversation.id = source_run.conversation_id
                           WHERE source_run.id = delivery.source_agent_run_id
                             AND source_turn.camp_id = delivery.camp_id
                             AND source_conversation.camp_id = delivery.camp_id
                             AND source_conversation.agent_id = ?2
                             AND CAST(
                                   json_extract(
                                       source_run.effective_config_json,
                                       '$.campMemberVersion'
                                   ) AS INTEGER
                                 ) = ?3
                       )
                   ) AS source_affected
            FROM message_delivery AS delivery
            WHERE delivery.camp_id = ?1
              AND delivery.status IN ('pending', 'running')
        )
        SELECT id, camp_turn_id, status, dispatch_attempt_count,
               active_dispatch_attempt_id, target_agent_run_id,
               CASE
                   WHEN recipient_affected THEN 'recipient_membership_ended'
                   WHEN gather_initiator_affected THEN 'gather_initiator_left_camp'
                   ELSE 'source_membership_ended'
               END
        FROM affected
        WHERE recipient_affected OR gather_initiator_affected OR source_affected
        ORDER BY created_at, id
        "#,
    )?;
    Ok(statement
        .query_map(params![camp_id, agent_id, membership_version], |row| {
            Ok(ThreadMembershipAffectedDelivery {
                id: row.get(0)?,
                camp_turn_id: row.get(1)?,
                status: row.get(2)?,
                dispatch_attempt_count: row.get(3)?,
                active_dispatch_attempt_id: row.get(4)?,
                target_agent_run_id: row.get(5)?,
                failure_code: row.get(6)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?)
}

fn camp_membership_affected_run_ids(
    connection: &Connection,
    camp_id: &str,
    agent_id: &str,
    membership_version: i64,
    affected_deliveries: &[ThreadMembershipAffectedDelivery],
) -> Result<Vec<String>> {
    let mut statement = connection.prepare(
        r#"
        SELECT agent_run.id
        FROM agent_run
        JOIN camp_turn ON camp_turn.id = agent_run.camp_turn_id
        JOIN conversation ON conversation.id = agent_run.conversation_id
        WHERE camp_turn.camp_id = ?1
          AND conversation.agent_id = ?2
          AND agent_run.status IN ('queued', 'running', 'waiting')
          AND CAST(
                json_extract(agent_run.effective_config_json, '$.campMemberVersion')
                AS INTEGER
              ) = ?3
        ORDER BY agent_run.created_at, agent_run.id
        "#,
    )?;
    let mut run_ids = statement
        .query_map(params![camp_id, agent_id, membership_version], |row| {
            row.get::<_, String>(0)
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    run_ids.extend(
        affected_deliveries
            .iter()
            .filter_map(|delivery| delivery.target_agent_run_id.clone()),
    );
    run_ids.sort();
    run_ids.dedup();
    Ok(run_ids)
}

#[derive(Debug)]
pub(crate) struct ThreadMembershipEndOutcome {
    pub membership_version: i64,
    pub membership_generation: i64,
    pub cancel_requested_run_count: usize,
    pub cancelled_delivery_count: usize,
    pub released_task_count: usize,
    pub next_default_lead_agent_id: Option<String>,
    pub reconciliation_id: String,
    pub reconciliation_status: &'static str,
    pub affected_run_ids: Vec<String>,
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn end_camp_membership(
    transaction: &Transaction<'_>,
    camp_id: &str,
    agent_id: &str,
    replacement_default_lead_agent_id: Option<&str>,
    reason_code: &str,
    command_id: &str,
    actor: &ActorRef,
    execution_epoch: Option<i64>,
    now: &str,
) -> Result<ThreadMembershipEndOutcome> {
    let (current_membership_version, membership_generation, current_lead) = transaction
        .query_row(
            r#"
            SELECT member.version, camp.membership_generation,
                   camp.default_lead_agent_id
            FROM camp_member AS member
            JOIN camp ON camp.id = member.camp_id
            WHERE member.camp_id = ?1 AND member.agent_id = ?2
              AND member.status = 'active'
            "#,
            params![camp_id, agent_id],
            |row| {
                Ok((
                    row.get::<_, i64>(0)?,
                    row.get::<_, i64>(1)?,
                    row.get::<_, Option<String>>(2)?,
                ))
            },
        )
        .context("active Thread membership disappeared before removal")?;
    let next_default_lead_agent_id = if current_lead.as_deref() == Some(agent_id) {
        if let Some(replacement) = replacement_default_lead_agent_id {
            let replacement_valid: bool = transaction.query_row(
                r#"
                SELECT EXISTS(
                    SELECT 1
                    FROM camp_member
                    JOIN agent_profile ON agent_profile.id = camp_member.agent_id
                    WHERE camp_member.camp_id = ?1
                      AND camp_member.agent_id = ?2
                      AND camp_member.agent_id <> ?3
                      AND camp_member.status = 'active'
                      AND camp_member.leave_requested_at IS NULL
                      AND agent_profile.profile_status = 'present'
                )
                "#,
                params![camp_id, replacement, agent_id],
                |row| row.get(0),
            )?;
            if !replacement_valid {
                anyhow::bail!(
                    "camp.default_lead_unavailable: replacement must be another active Thread member"
                );
            }
            Some(replacement.to_string())
        } else {
            transaction
                .query_row(
                    r#"
                    SELECT camp_member.agent_id
                    FROM camp_member
                    JOIN agent_profile ON agent_profile.id = camp_member.agent_id
                    WHERE camp_member.camp_id = ?1
                      AND camp_member.agent_id <> ?2
                      AND camp_member.status = 'active'
                      AND camp_member.leave_requested_at IS NULL
                      AND agent_profile.profile_status = 'present'
                    ORDER BY agent_profile.member_order, agent_profile.id
                    LIMIT 1
                    "#,
                    params![camp_id, agent_id],
                    |row| row.get::<_, String>(0),
                )
                .optional()?
        }
    } else {
        current_lead.clone()
    };
    let initiated_gather_ids = {
        let mut statement = transaction.prepare(
            r#"
            SELECT gather_record.id
            FROM gather_record
            JOIN agent_run
              ON agent_run.id = gather_record.initiator_agent_run_id
            WHERE gather_record.camp_id = ?1
              AND gather_record.initiator_agent_id = ?2
              AND CAST(
                    json_extract(agent_run.effective_config_json, '$.campMemberVersion')
                    AS INTEGER
                  ) = ?3
              AND gather_record.status IN ('collecting', 'ready', 'completing')
            ORDER BY gather_record.created_at, gather_record.id
            "#,
        )?;
        statement
            .query_map(
                params![camp_id, agent_id, current_membership_version],
                |row| row.get::<_, String>(0),
            )?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let affected_deliveries = camp_membership_affected_deliveries(
        transaction,
        camp_id,
        agent_id,
        current_membership_version,
    )?;
    let mut affected_run_ids = camp_membership_affected_run_ids(
        transaction,
        camp_id,
        agent_id,
        current_membership_version,
        &affected_deliveries,
    )?;
    let batch_run_ids = {
        let mut statement = transaction.prepare(
            r#"
            SELECT run.id
            FROM agent_run AS run
            JOIN conversation ON conversation.id = run.conversation_id
            WHERE run.camp_id = ?1
              AND conversation.agent_id = ?2
              AND run.invocation_kind = 'batch'
              AND run.status IN ('queued', 'running', 'waiting')
              AND EXISTS (
                  SELECT 1 FROM agent_run_input AS input
                  JOIN camp_message_delivery AS delivery ON delivery.id = input.delivery_id
                  WHERE input.agent_run_id = run.id
                    AND delivery.recipient_membership_version_at_admission = ?3
              )
            ORDER BY run.created_at, run.id
            "#,
        )?;
        statement
            .query_map(
                params![camp_id, agent_id, current_membership_version],
                |row| row.get::<_, String>(0),
            )?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    affected_run_ids.extend(batch_run_ids);
    affected_run_ids.sort();
    affected_run_ids.dedup();

    let cancelled_batch_delivery_count = transaction.execute(
        r#"
        UPDATE camp_message_delivery
        SET status = 'cancelled', failure_code = 'recipient_membership_ended',
            ended_at = ?3, version = version + 1, updated_at = ?3
        WHERE camp_id = ?1 AND recipient_agent_id = ?2 AND status = 'waiting'
          AND recipient_membership_version_at_admission = ?4
        "#,
        params![camp_id, agent_id, now, current_membership_version],
    )?;

    let changed = transaction.execute(
        r#"
        UPDATE camp_member
        SET status = 'left', leave_requested_at = NULL,
            leave_request_command_id = NULL,
            pending_default_lead_successor_agent_id = NULL,
            version = version + 1, left_at = ?3
        WHERE camp_id = ?1 AND agent_id = ?2 AND status = 'active'
        "#,
        params![camp_id, agent_id, now],
    )?;
    if changed != 1 {
        anyhow::bail!("active Thread membership changed before removal cutover");
    }

    let membership_version = current_membership_version + 1;
    let next_membership_generation = membership_generation + 1;
    transaction.execute(
        r#"
        UPDATE camp
        SET default_lead_agent_id = ?2,
            membership_generation = membership_generation + 1,
            version = version + 1, updated_at = ?3
        WHERE id = ?1 AND membership_generation = ?4
        "#,
        params![
            camp_id,
            next_default_lead_agent_id,
            now,
            membership_generation,
        ],
    )?;

    let reconciliation_id = format!("membership-reconciliation-{}", Uuid::new_v4());
    let reconciliation_status = "completed";
    transaction.execute(
        r#"
        INSERT INTO camp_membership_reconciliation(
            id, camp_id, agent_id, membership_version, command_id,
            status, reason_code, target_run_count, settled_run_count,
            created_at, updated_at, completed_at
        ) VALUES (
            ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8, ?9, ?9, ?9
        )
        "#,
        params![
            reconciliation_id,
            camp_id,
            agent_id,
            membership_version,
            command_id,
            reconciliation_status,
            reason_code,
            affected_run_ids.len() as i64,
            now,
        ],
    )?;
    for run_id in &affected_run_ids {
        transaction.execute(
            r#"
            INSERT INTO camp_membership_reconciliation_run(
                reconciliation_id, agent_run_id, settled_at
            ) VALUES (?1, ?2, ?3)
            "#,
            params![reconciliation_id, run_id, now],
        )?;
    }

    for gather_id in &initiated_gather_ids {
        transaction.execute(
            r#"
            UPDATE gather_record
            SET status = 'cancelled',
                cancellation_reason_code = 'gather_initiator_left_camp',
                version = version + 1, cancelled_at = ?2, updated_at = ?2
            WHERE id = ?1 AND status IN ('collecting', 'ready', 'completing')
            "#,
            params![gather_id, now],
        )?;
        transaction.execute(
            r#"
            UPDATE gather_item
            SET status = 'cancelled',
                terminal_source = CASE
                    WHEN target_agent_run_id IS NULL THEN 'delivery'
                    ELSE 'agent_run'
                END,
                error_code = 'gather_initiator_left_camp',
                terminal_resolution_source = 'camp_membership_reconciliation',
                terminal_reason_code = 'gather_initiator_left_camp',
                version = version + 1, ended_at = ?2, updated_at = ?2
            WHERE gather_id = ?1 AND status IN ('pending', 'running')
            "#,
            params![gather_id, now],
        )?;
    }

    let mut affected_turn_ids = BTreeSet::new();
    let mut cancelled_delivery_count = cancelled_batch_delivery_count;
    for delivery in &affected_deliveries {
        affected_turn_ids.insert(delivery.camp_turn_id.clone());
        if delivery.status != "pending" {
            continue;
        }
        if let Some(attempt_id) = &delivery.active_dispatch_attempt_id {
            transaction.execute(
                r#"
                UPDATE message_delivery_attempt
                SET status = 'cancelled', wait_condition = NULL,
                    failure_code = ?3, ended_at = ?2
                WHERE id = ?1 AND status = 'attempting'
                "#,
                params![attempt_id, now, delivery.failure_code],
            )?;
        }
        let terminal_status = if delivery.dispatch_attempt_count == 0 {
            "interrupted_before_dispatch"
        } else {
            "cancelled"
        };
        let updated = transaction.execute(
            r#"
            UPDATE message_delivery
            SET status = ?2, dispatch_phase = 'terminal', wait_condition = NULL,
                active_dispatch_attempt_id = NULL,
                manual_intervention_required = CASE WHEN ?3 = 0 THEN 1 ELSE 0 END,
                failure_code = ?4,
                failure_detail_json = json_object(
                    'reason', ?4,
                    'agentId', ?5,
                    'membershipVersion', ?6
                ),
                version = version + 1, updated_at = ?7, ended_at = ?7
            WHERE id = ?1 AND status = 'pending'
            "#,
            params![
                delivery.id,
                terminal_status,
                delivery.dispatch_attempt_count,
                delivery.failure_code,
                agent_id,
                membership_version,
                now,
            ],
        )?;
        if updated == 1 {
            cancelled_delivery_count += 1;
            append_domain_event(
                transaction,
                "message_delivery.cancelled",
                Some(camp_id),
                Some(("message_delivery", &delivery.id)),
                actor,
                execution_epoch,
                &json!({
                    "deliveryId": delivery.id,
                    "failureCode": delivery.failure_code,
                    "membershipVersion": membership_version,
                }),
            )?;
            transaction.execute(
                r#"
                UPDATE gather_item
                SET status = 'cancelled', terminal_source = 'delivery',
                    error_code = ?2,
                    terminal_resolution_source = 'camp_membership_reconciliation',
                    terminal_reason_code = ?2,
                    version = version + 1, ended_at = ?3, updated_at = ?3
                WHERE dispatch_delivery_id = ?1
                  AND status IN ('pending', 'running')
                "#,
                params![delivery.id, delivery.failure_code, now],
            )?;
        }
    }

    for run_id in &affected_run_ids {
        let settlement = crate::runtime::settle_abortive_agent_run_in_tx(
            transaction,
            run_id,
            "camp_membership_ended",
            actor,
            now,
        )?;
        if !settlement.camp_turn_id.is_empty() {
            affected_turn_ids.insert(settlement.camp_turn_id);
        }
    }

    let released = {
        let mut statement = transaction.prepare(
            r#"
            SELECT id, status
            FROM task
            WHERE camp_id = ?1 AND assignee_agent_id = ?2
              AND status IN ('pending', 'in_progress', 'blocked')
            ORDER BY id
            "#,
        )?;
        statement
            .query_map(params![camp_id, agent_id], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let released_task_count = released.len();
    for (task_id, previous_status) in released {
        transaction.execute(
            r#"
            UPDATE task
            SET status = 'pending', assignee_agent_id = NULL,
                blocked_reason = NULL, completion_summary = NULL, cancel_reason = NULL,
                closed_by_type = NULL, closed_by_id = NULL,
                closed_by_agent_run_id = NULL, closed_at = NULL,
                updated_at = ?2
            WHERE id = ?1
            "#,
            params![task_id, now],
        )?;
        if previous_status != "pending" {
            crate::notification::record_status_transition(
                transaction,
                actor,
                crate::notification::StatusTransition {
                    kind: "task",
                    id: &task_id,
                    camp_id,
                    status: "pending",
                    source_message_id: None,
                },
            )?;
        }
        append_domain_event(
            transaction,
            "task.assignee_membership_ended",
            Some(camp_id),
            Some(("task", &task_id)),
            actor,
            execution_epoch,
            &json!({
                "cause": "assignee_membership_ended",
                "previousStatus": previous_status,
                "status": "pending",
                "previousAssigneeAgentId": agent_id,
                "assigneeAgentId": null,
            }),
        )?;
    }

    append_domain_event(
        transaction,
        "camp.member_removed",
        Some(camp_id),
        Some(("camp_member", &format!("{camp_id}:{agent_id}"))),
        actor,
        execution_epoch,
        &json!({
            "agentId": agent_id,
            "reasonCode": reason_code,
            "membershipVersion": membership_version,
            "membershipGeneration": next_membership_generation,
            "reconciliationId": reconciliation_id,
            "reconciliationStatus": reconciliation_status,
        }),
    )?;

    if current_lead.as_deref() == Some(agent_id) {
        append_domain_event(
            transaction,
            "camp.default_lead_reconciled",
            Some(camp_id),
            Some(("camp", camp_id)),
            actor,
            execution_epoch,
            &json!({
                "previousDefaultLeadAgentId": agent_id,
                "defaultLeadAgentId": next_default_lead_agent_id,
                "cause": "membership_ended",
            }),
        )?;
    }
    for camp_turn_id in affected_turn_ids {
        crate::runtime::recompute_camp_turn(
            transaction,
            camp_id,
            &camp_turn_id,
            actor,
            execution_epoch,
            now,
        )?;
    }
    append_domain_event(
        transaction,
        if reconciliation_status == "completed" {
            "camp.membership_reconciliation_completed"
        } else {
            "camp.membership_reconciliation_started"
        },
        Some(camp_id),
        Some(("camp_membership_reconciliation", &reconciliation_id)),
        actor,
        execution_epoch,
        &json!({
            "reconciliationId": reconciliation_id,
            "agentId": agent_id,
            "status": reconciliation_status,
            "targetRunCount": affected_run_ids.len(),
        }),
    )?;
    Ok(ThreadMembershipEndOutcome {
        membership_version,
        membership_generation: next_membership_generation,
        cancel_requested_run_count: affected_run_ids.len(),
        cancelled_delivery_count,
        released_task_count,
        next_default_lead_agent_id,
        reconciliation_id,
        reconciliation_status,
        affected_run_ids,
    })
}

pub(crate) fn append_domain_event(
    transaction: &Transaction<'_>,
    event_type: &str,
    camp_id: Option<&str>,
    entity: Option<(&str, &str)>,
    actor: &ActorRef,
    execution_epoch: Option<i64>,
    payload: &Value,
) -> Result<()> {
    if let Some(camp_id) = camp_id {
        let kind = match event_type {
            "camp.member_added" | "camp.member_removed" => Some("members"),
            "camp.default_lead_changed" | "camp.default_lead_reconciled" => Some("lead"),
            _ => None,
        };
        if let Some(kind) = kind {
            let mission: Option<String> = transaction
                .query_row("SELECT id FROM mission WHERE camp_id=?1", [camp_id], |r| {
                    r.get(0)
                })
                .optional()?;
            if let Some(mission) = mission {
                crate::mission::record_activity(
                    transaction,
                    &mission,
                    kind,
                    actor,
                    execution_epoch,
                    payload.clone(),
                )?;
                transaction.execute(
                    "UPDATE mission SET updated_at=?2 WHERE id=?1",
                    params![mission, chrono::Utc::now().to_rfc3339()],
                )?;
            }
        }
    }
    let (actor_type, actor_id, source_agent_run_id) = actor_parts(actor);
    transaction.execute(
        r#"
        INSERT INTO event_log(
            event_id, task_id, turn_id, sequence, event_type, native_method,
            payload_json, camp_id, entity_type, entity_id,
            actor_type, actor_id, source_agent_run_id, execution_epoch, created_at
        ) VALUES (?1, NULL, NULL, NULL, ?2, NULL, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
        "#,
        params![
            Uuid::new_v4().to_string(),
            event_type,
            serde_json::to_string(payload)?,
            camp_id,
            entity.map(|value| value.0),
            entity.map(|value| value.1),
            actor_type,
            actor_id,
            source_agent_run_id,
            execution_epoch,
            chrono::Utc::now().to_rfc3339(),
        ],
    )?;
    Ok(())
}

fn is_active_member(transaction: &Transaction<'_>, camp_id: &str, agent_id: &str) -> Result<bool> {
    let count: i64 = transaction.query_row(
        r#"
        SELECT COUNT(*)
        FROM camp_member
        JOIN camp ON camp.id = camp_member.camp_id
        JOIN agent_profile ON agent_profile.id = camp_member.agent_id
        WHERE camp_member.camp_id = ?1
          AND camp_member.agent_id = ?2
          AND camp_member.status = 'active'
          AND camp_member.leave_requested_at IS NULL
          AND agent_profile.profile_status = 'present'
        "#,
        params![camp_id, agent_id],
        |row| row.get(0),
    )?;
    Ok(count == 1)
}

pub(crate) fn is_current_camp_member(
    transaction: &Connection,
    camp_id: &str,
    agent_id: &str,
) -> Result<bool> {
    let count: i64 = transaction.query_row(
        r#"
        SELECT COUNT(*)
        FROM camp_member
        WHERE camp_id = ?1
          AND agent_id = ?2
          AND status = 'active'
          AND leave_requested_at IS NULL
        "#,
        params![camp_id, agent_id],
        |row| row.get(0),
    )?;
    Ok(count == 1)
}

fn camp_is_pending(transaction: &Connection, camp_id: &str) -> Result<bool> {
    Ok(transaction
        .query_row(
            "SELECT activation_state = 'pending' FROM camp WHERE id = ?1",
            [camp_id],
            |row| row.get(0),
        )
        .optional()?
        .unwrap_or(false))
}

#[cfg(test)]
mod task_description_tests {
    use super::synthesize_task_description;

    #[test]
    fn legacy_acceptance_criteria_are_synthesized_once_in_order() {
        assert_eq!(synthesize_task_description("范围", &[]), "范围");
        assert_eq!(
            synthesize_task_description(
                "",
                &[
                    " 第一项 ".to_string(),
                    "  ".to_string(),
                    "第二项".to_string()
                ]
            ),
            "补充要求：\n- 第一项\n- 第二项"
        );
        assert_eq!(
            synthesize_task_description("已有范围", &["第一项".to_string(), "第二项".to_string()]),
            "已有范围\n\n补充要求：\n- 第一项\n- 第二项"
        );
    }
}

#[cfg(all(test, feature = "slow-tests"))]
mod slow_tests {
    use super::*;
    use crate::{
        agent_profile::{
            AdapterKind, AgentProfileService, RemoveMemberCommand, SetMemberPresenceCommand,
            configure_test_runtime,
        },
        camp_attachment::ThreadAttachmentStore,
        camp_attachment_view::ThreadAttachmentViewStore,
        camp_content::StructuredThreadMessageSegment as Segment,
        command::CommandResultStatus,
        current_input_skill::parse_skill_selection_snapshot,
        current_user::CURRENT_USER_ID,
        read_model::ReadModelService,
        runtime::ExecutionRuntimeService,
        runtime_resolution::RuntimeResolutionService,
    };

    fn test_database() -> (Database, std::path::PathBuf) {
        crate::test_support::fresh_schema_database()
    }

    fn composer_document(
        content: StructuredThreadMessageContent,
    ) -> crate::camp_content::ComposerDocument {
        composer_document_from_content(&content).unwrap()
    }

    #[test]
    fn add_camp_member_command_defaults_capability_overrides_to_an_object() {
        let command: AddThreadMemberCommand = serde_json::from_value(json!({
            "threadId": "rvcamp_01m0wzxbb8e1ht984tsbjmysfe",
            "agentId": "agent_2",
            "expectedMembershipGeneration": 1
        }))
        .unwrap();

        assert_eq!(command.capability_overrides, json!({}));
    }

    fn user_envelope<P>(command_id: &str, camp_id: Option<&str>, payload: P) -> CommandEnvelope<P> {
        CommandEnvelope {
            command_id: command_id.to_string(),
            actor: ActorRef::User {
                user_id: "local_user".to_string(),
            },
            camp_id: camp_id.map(str::to_string),
            expected_versions: Vec::new(),
            execution_epoch: None,
            payload,
        }
    }

    fn agent_envelope<P>(
        command_id: &str,
        camp_id: &str,
        agent_id: &str,
        source_agent_run_id: &str,
        execution_epoch: i64,
        payload: P,
    ) -> CommandEnvelope<P> {
        CommandEnvelope {
            command_id: command_id.to_string(),
            actor: ActorRef::Agent {
                agent_id: agent_id.to_string(),
                source_agent_run_id: source_agent_run_id.to_string(),
            },
            camp_id: Some(camp_id.to_string()),
            expected_versions: Vec::new(),
            execution_epoch: Some(execution_epoch),
            payload,
        }
    }

    fn system_envelope<P>(
        command_id: &str,
        camp_id: &str,
        component_id: &str,
        payload: P,
    ) -> CommandEnvelope<P> {
        CommandEnvelope {
            command_id: command_id.to_string(),
            actor: ActorRef::System {
                component_id: component_id.to_string(),
            },
            camp_id: Some(camp_id.to_string()),
            expected_versions: Vec::new(),
            execution_epoch: None,
            payload,
        }
    }

    #[test]
    fn camp_entry_reconciles_default_lead_by_member_order_without_runtime_fallback() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id =
            create_camp_with_members(&service, &mut database, &directory, &["agent_1", "agent_2"]);

        let unchanged = service
            .reconcile_default_lead(
                &mut database,
                &user_envelope(
                    "reconcile-current-lead",
                    Some(&camp_id),
                    ReconcileDefaultLeadCommand {
                        camp_id: camp_id.clone(),
                    },
                ),
            )
            .expect("valid current Lead should remain");
        assert_eq!(unchanged.result.code, "camp.default_lead_unchanged");

        database
            .connection()
            .execute(
                "UPDATE agent_profile SET profile_status = 'away' WHERE id = 'agent_1'",
                [],
            )
            .expect("Lead should become away");
        let inherited = service
            .reconcile_default_lead(
                &mut database,
                &user_envelope(
                    "reconcile-successor",
                    Some(&camp_id),
                    ReconcileDefaultLeadCommand {
                        camp_id: camp_id.clone(),
                    },
                ),
            )
            .expect("next present member should inherit");
        assert_eq!(inherited.result.payload["defaultLeadAgentId"], "agent_2");

        database
            .connection()
            .execute(
                "UPDATE agent_profile SET profile_status = 'away' WHERE id = 'agent_2'",
                [],
            )
            .expect("successor should become away");
        let empty = service
            .reconcile_default_lead(
                &mut database,
                &user_envelope(
                    "reconcile-no-successor",
                    Some(&camp_id),
                    ReconcileDefaultLeadCommand {
                        camp_id: camp_id.clone(),
                    },
                ),
            )
            .expect("Camp should retain a null Lead when no member can inherit");
        assert!(empty.result.payload["defaultLeadAgentId"].is_null());
        let empty_version = empty.result.payload["version"].as_i64().unwrap();
        let repeated = service
            .reconcile_default_lead(
                &mut database,
                &user_envelope(
                    "reconcile-no-successor-again",
                    Some(&camp_id),
                    ReconcileDefaultLeadCommand {
                        camp_id: camp_id.clone(),
                    },
                ),
            )
            .expect("repeated null reconciliation should be a no-op");
        assert_eq!(repeated.result.code, "camp.default_lead_unchanged");
        assert_eq!(repeated.result.payload["version"], empty_version);

        drop(database);
        std::fs::remove_dir_all(directory).expect("temporary database should be removable");
    }

    fn create_camp_with_members(
        service: &CollaborationService,
        database: &mut Database,
        directory: &Path,
        members: &[&str],
    ) -> String {
        let create = user_envelope(
            "create-camp",
            None,
            CreateThreadCommand::for_test_with_members(
                directory.join("workspace").to_string_lossy().to_string(),
                members,
                members.first().copied().expect("test Camp needs a member"),
            ),
        );
        let created = service
            .create_camp(database, &create)
            .expect("Camp should be created");
        let camp_id = created.result.payload["threadId"]
            .as_str()
            .expect("Camp result should include ID")
            .to_string();
        configure_test_runtime(database, members);
        camp_id
    }

    #[test]
    fn user_automation_send_is_atomic_idempotent_and_never_persists_staging_draft() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id =
            create_camp_with_members(&service, &mut database, &directory, &["agent_1", "agent_2"]);
        let command = user_envelope(
            "automation-send",
            Some(&camp_id),
            SendUserAutomationThreadMessageCommand {
                camp_id: camp_id.clone(),
                agent_id: "agent_1".to_string(),
                sender_agent_id: None,
                body: "diagnose runtime".to_string(),
                execution: Some(ExecutionRequest {
                    task_id: None,
                    purpose: "diagnose runtime".to_string(),
                    completion_role: "required".to_string(),
                    budget: None,
                }),
            },
        );

        let first = service
            .send_user_automation_camp_message(&mut database, &command)
            .unwrap();
        let replay = service
            .send_user_automation_camp_message(&mut database, &command)
            .unwrap();

        assert_eq!(first.result.status, CommandResultStatus::Accepted);
        assert!(replay.replayed);
        assert_eq!(row_count(&database, "camp_message"), 1);
        assert_eq!(row_count(&database, "camp_message_delivery"), 1);
        assert_eq!(row_count(&database, "camp_turn"), 0);
        assert_eq!(row_count(&database, "agent_run"), 0);
        assert_eq!(row_count(&database, "camp_composer_draft"), 0);

        let legacy_author: String = database
            .connection()
            .query_row("SELECT author_type FROM camp_message", [], |row| row.get(0))
            .unwrap();
        assert_eq!(legacy_author, "user");

        let mut delegated = command.clone();
        delegated.command_id = "automation-delegated-send".into();
        delegated.payload.sender_agent_id = Some("agent_2".into());
        let sent = service
            .send_user_automation_camp_message(&mut database, &delegated)
            .unwrap();
        let replay = service
            .send_user_automation_camp_message(&mut database, &delegated)
            .unwrap();
        assert_eq!(sent.result.status, CommandResultStatus::Accepted);
        assert!(replay.replayed);
        let message_id = sent.result.payload["threadMessageId"]
            .as_str()
            .unwrap()
            .to_string();
        let author: (String, String, Option<String>, String, String) = database.connection().query_row(
            "SELECT author_type, author_id, source_agent_run_id, origin_kind, recall_state FROM camp_message WHERE id=?1",
            [&message_id], |row| Ok((row.get(0)?,row.get(1)?,row.get(2)?,row.get(3)?,row.get(4)?)),
        ).unwrap();
        assert_eq!(
            author,
            (
                "agent".into(),
                "agent_2".into(),
                None,
                "automation".into(),
                "ineligible".into()
            )
        );
        let audit: (String, String, Option<String>) = database.connection().query_row(
            "SELECT actor_type, actor_id, source_agent_run_id FROM event_log WHERE command_id=?1 AND event_type='command.result'",
            [&delegated.command_id], |row| Ok((row.get(0)?,row.get(1)?,row.get(2)?)),
        ).unwrap();
        assert_eq!(
            audit,
            (
                "user".into(),
                crate::current_user::CURRENT_USER_ID.into(),
                None
            )
        );
        assert_eq!(row_count(&database, "camp_message"), 2);
        assert_eq!(row_count(&database, "camp_message_delivery"), 2);
        assert_eq!(row_count(&database, "agent_run"), 0);
        assert_eq!(row_count(&database, "camp_composer_draft"), 0);
        let sender_name: String = database
            .connection()
            .query_row(
                "SELECT display_name FROM agent_profile WHERE id='agent_2'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        let transaction = database.connection_mut().transaction().unwrap();
        let input = crate::context::project_batch_run_input_for_claim(
            &transaction,
            &camp_id,
            sent.result.payload["sequence"].as_i64().unwrap(),
            &[message_id],
            &[],
            &mut crate::message_sender::SenderNames::default(),
        )
        .unwrap();
        assert_eq!(input["messages"][0]["senderType"], "agent");
        assert_eq!(input["messages"][0]["senderId"], "agent_2");
        assert_eq!(input["messages"][0]["senderName"], sender_name);
        transaction.commit().unwrap();
        // Existing command IDs return the first result, even if the caller changes its sender.
        delegated.payload.sender_agent_id = None;
        let changed_retry = service
            .send_user_automation_camp_message(&mut database, &delegated)
            .unwrap();
        assert!(changed_retry.replayed);
        assert_eq!(changed_retry.result.payload, sent.result.payload);
        assert_eq!(row_count(&database, "camp_message"), 2);

        drop(database);
        std::fs::remove_dir_all(directory).expect("temporary database should be removable");
    }

    #[test]
    fn user_automation_send_never_reads_or_mutates_the_user_composer_draft() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id = create_camp_with_members(&service, &mut database, &directory, &["agent_1"]);
        let composer = ThreadAttachmentStore::new(&directory);
        let draft_before = composer
            .save_body(&mut database, &camp_id, "user is still drafting")
            .unwrap();
        let command = user_envelope(
            "automation-send-with-user-draft",
            Some(&camp_id),
            SendUserAutomationThreadMessageCommand {
                camp_id: camp_id.clone(),
                agent_id: "agent_1".to_string(),
                sender_agent_id: None,
                body: "independent automation message".to_string(),
                execution: None,
            },
        );

        let sent = service
            .send_user_automation_camp_message(&mut database, &command)
            .unwrap();

        assert_eq!(sent.result.status, CommandResultStatus::Applied);
        assert_eq!(row_count(&database, "camp_message"), 1);
        assert_eq!(
            composer.load_draft(&database, &camp_id).unwrap(),
            draft_before
        );

        drop(database);
        std::fs::remove_dir_all(directory).expect("temporary database should be removable");
    }

    #[test]
    fn user_automation_rejection_is_replayable_without_message_run_or_draft_effects() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id =
            create_camp_with_members(&service, &mut database, &directory, &["agent_1", "agent_2"]);
        let command = user_envelope(
            "automation-send-unavailable-member",
            Some(&camp_id),
            SendUserAutomationThreadMessageCommand {
                camp_id: camp_id.clone(),
                agent_id: "agent_999".to_string(),
                sender_agent_id: None,
                body: "must reject atomically".to_string(),
                execution: Some(ExecutionRequest {
                    task_id: None,
                    purpose: "must reject atomically".to_string(),
                    completion_role: "required".to_string(),
                    budget: None,
                }),
            },
        );

        let first = service
            .send_user_automation_camp_message(&mut database, &command)
            .unwrap();
        let replay = service
            .send_user_automation_camp_message(&mut database, &command)
            .unwrap();

        assert_eq!(first.result.status, CommandResultStatus::Rejected);
        assert_eq!(first.result.code, "mention_target_unavailable");
        assert!(replay.replayed);
        assert_eq!(row_count(&database, "camp_message"), 0);
        assert_eq!(row_count(&database, "camp_turn"), 0);
        assert_eq!(row_count(&database, "agent_run"), 0);
        assert_eq!(row_count(&database, "camp_composer_draft"), 0);

        for (index, sender, expected) in [
            (0, "agent_999", "automation.sender_unavailable"),
            (1, " ", "automation.sender_unavailable"),
            (2, "agent_1", "automation.self_address_not_allowed"),
            (3, "agent_2", "automation.sender_unavailable"),
        ] {
            if index == 3 {
                database.connection().execute(
                    "UPDATE camp_member SET status='left', left_at=datetime('now') WHERE camp_id=?1 AND agent_id='agent_2'", [&camp_id],
                ).unwrap();
            }
            let mut invalid = command.clone();
            invalid.command_id = format!("invalid-sender-{index}");
            invalid.payload.agent_id = "agent_1".into();
            invalid.payload.sender_agent_id = Some(sender.into());
            let rejected = service
                .send_user_automation_camp_message(&mut database, &invalid)
                .unwrap();
            assert_eq!(rejected.result.status, CommandResultStatus::Rejected);
            assert_eq!(rejected.result.code, expected);
            assert!(
                service
                    .send_user_automation_camp_message(&mut database, &invalid)
                    .unwrap()
                    .replayed
            );
        }
        let mut untrusted = command.clone();
        untrusted.command_id = "untrusted-automation".into();
        untrusted.actor = ActorRef::System {
            component_id: "not-user-automation".into(),
        };
        untrusted.payload.agent_id = "agent_1".into();
        let denied = service
            .send_user_automation_camp_message(&mut database, &untrusted)
            .unwrap();
        assert_eq!(denied.result.code, "command.capability_denied");
        assert_eq!(row_count(&database, "camp_message"), 0);
        assert_eq!(row_count(&database, "camp_message_delivery"), 0);
        assert_eq!(row_count(&database, "agent_run"), 0);
        assert_eq!(row_count(&database, "camp_composer_draft"), 0);

        drop(database);
        std::fs::remove_dir_all(directory).expect("temporary database should be removable");
    }

    fn create_pending_camp(
        service: &CollaborationService,
        database: &mut Database,
        directory: &Path,
        command_id: &str,
    ) -> String {
        let mut command = CreateThreadCommand::for_test(
            directory.join("workspace").to_string_lossy().to_string(),
        );
        command.activation_state = ThreadActivationState::Pending;
        service
            .create_camp(database, &user_envelope(command_id, None, command))
            .expect("pending Camp should be created")
            .result
            .payload["threadId"]
            .as_str()
            .expect("pending Camp should return its ID")
            .to_string()
    }

    #[test]
    fn pending_camp_is_hidden_until_its_draft_is_meaningful_and_first_send_activates_it() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id =
            create_pending_camp(&service, &mut database, &directory, "pending-camp-create");
        database
            .connection()
            .execute(
                "UPDATE camp SET created_at = '2026-01-01T00:00:00Z' WHERE id = ?1",
                [&camp_id],
            )
            .unwrap();
        let state: String = database
            .connection()
            .query_row(
                "SELECT activation_state FROM camp WHERE id = ?1",
                [&camp_id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(state, "pending");
        let created_events: i64 = database
            .connection()
            .query_row(
                "SELECT COUNT(*) FROM event_log WHERE camp_id = ?1",
                [&camp_id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(created_events, 0);
        let rename = service
            .rename_camp(
                &mut database,
                &user_envelope(
                    "pending-camp-rename",
                    Some(&camp_id),
                    RenameThreadCommand {
                        camp_id: camp_id.clone(),
                        title: "不应提前生效".to_string(),
                    },
                ),
            )
            .unwrap();
        assert_eq!(rename.result.code, "camp.pending_activation_required");
        assert_eq!(
            ReadModelService
                .navigation_snapshot(&mut database)
                .unwrap()
                .projects
                .len(),
            0
        );

        let draft = ThreadAttachmentStore::new(&directory)
            .save_body(&mut database, &camp_id, "先保留为草稿")
            .unwrap();
        let draft_navigation = ReadModelService.navigation_snapshot(&mut database).unwrap();
        assert_eq!(draft_navigation.projects.len(), 1);
        assert_eq!(
            draft_navigation.projects[0].recent_camps[0].activation_state,
            "pending"
        );
        assert_eq!(
            draft_navigation.projects[0].recent_camps[0].last_activity_at, "2026-01-01T00:00:00Z",
            "saving an unsent draft must not advance navigation order"
        );
        assert_eq!(
            draft_navigation.projects[0].recent_camps[0].last_activity_global_sequence,
            0
        );

        let rejected = service
            .send_test_camp_message(
                &mut database,
                &user_envelope(
                    "pending-camp-rejected-send",
                    Some(&camp_id),
                    TestThreadMessageCommand {
                        camp_id: camp_id.clone(),
                        draft_revision: Some(draft.revision + 1),
                        body: String::new(),
                        prepared_attachment_ids: Vec::new(),
                        address: TestThreadMessageAddress::Default,
                        reply_to_camp_message_id: None,
                        execution: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(rejected.result.status, CommandResultStatus::Rejected);
        let state_after_rejection: String = database
            .connection()
            .query_row(
                "SELECT activation_state FROM camp WHERE id = ?1",
                [&camp_id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(state_after_rejection, "pending");

        let sent = service
            .send_test_camp_message(
                &mut database,
                &user_envelope(
                    "pending-camp-first-send",
                    Some(&camp_id),
                    TestThreadMessageCommand {
                        camp_id: camp_id.clone(),
                        draft_revision: Some(draft.revision),
                        body: String::new(),
                        prepared_attachment_ids: Vec::new(),
                        address: TestThreadMessageAddress::Default,
                        reply_to_camp_message_id: None,
                        execution: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(sent.result.status, CommandResultStatus::Applied);
        let state: String = database
            .connection()
            .query_row(
                "SELECT activation_state FROM camp WHERE id = ?1",
                [&camp_id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(state, "active");
        let active_navigation = ReadModelService.navigation_snapshot(&mut database).unwrap();
        assert!(active_navigation.projects[0].recent_camps[0].last_activity_global_sequence > 0);
        let event_types = database
            .connection()
            .prepare(
                "SELECT event_type FROM event_log WHERE camp_id = ?1 AND event_type <> 'command.result' ORDER BY global_sequence",
            )
            .unwrap()
            .query_map([&camp_id], |row| row.get::<_, String>(0))
            .unwrap()
            .collect::<rusqlite::Result<Vec<_>>>()
            .unwrap();
        assert_eq!(event_types, vec!["camp.activated", "camp_message.sent"]);

        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn pending_discard_and_startup_cleanup_only_remove_empty_private_drafts() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let empty_id =
            create_pending_camp(&service, &mut database, &directory, "pending-empty-create");
        let discarded = service
            .discard_pending_camp(
                &mut database,
                &user_envelope(
                    "pending-empty-discard",
                    Some(&empty_id),
                    DiscardPendingThreadCommand {
                        camp_id: empty_id.clone(),
                    },
                ),
            )
            .unwrap();
        assert_eq!(discarded.result.code, "camp.pending_discarded");
        assert_eq!(row_count(&database, "camp"), 0);

        let retained_id = create_pending_camp(
            &service,
            &mut database,
            &directory,
            "pending-retained-create",
        );
        ThreadAttachmentStore::new(&directory)
            .save_body(&mut database, &retained_id, "需要跨重启保留")
            .unwrap();
        let rejected = service
            .discard_pending_camp(
                &mut database,
                &user_envelope(
                    "pending-retained-discard",
                    Some(&retained_id),
                    DiscardPendingThreadCommand {
                        camp_id: retained_id.clone(),
                    },
                ),
            )
            .unwrap();
        assert_eq!(rejected.result.code, "camp.pending_not_empty");
        let abandoned_id = create_pending_camp(
            &service,
            &mut database,
            &directory,
            "pending-abandoned-create",
        );
        let startup_candidates = service
            .snapshot_pending_camps_for_startup_cleanup(&database, &chrono::Utc::now().to_rfc3339())
            .unwrap();
        let new_id = create_pending_camp(
            &service,
            &mut database,
            &directory,
            "pending-created-after-ready",
        );
        let cleaned = service
            .discard_empty_pending_camps_on_startup(&mut database, &startup_candidates)
            .unwrap();
        assert_eq!(cleaned, vec![abandoned_id]);
        assert!(
            service
                .discard_empty_pending_camps_on_startup(&mut database, &startup_candidates)
                .unwrap()
                .is_empty()
        );
        let remaining: Vec<String> = database
            .connection()
            .prepare("SELECT id FROM camp ORDER BY id")
            .unwrap()
            .query_map([], |row| row.get(0))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap();
        let mut expected_remaining = vec![retained_id, new_id];
        expected_remaining.sort();
        assert_eq!(remaining, expected_remaining);

        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn configured_camp_creation_persists_only_the_selected_structure() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let command = CreateThreadCommand {
            team: None,
            name: Some("  重构\n\tMCP   设置页  ".to_string()),
            project_path: directory.join("workspace").to_string_lossy().to_string(),
            project_binding_kind: ProjectBindingKind::Directory,
            member_agent_ids: vec!["agent_2".to_string(), "agent_1".to_string()],
            default_lead_agent_id: "agent_1".to_string(),
            collaboration_mode: ThreadCollaborationMode::Peer,
            activation_state: ThreadActivationState::Active,
        };
        let created = service
            .create_camp(
                &mut database,
                &user_envelope("configured-camp-create", None, command),
            )
            .expect("configured Camp should be created");
        assert_eq!(created.result.status, CommandResultStatus::Applied);
        let camp_id = created.result.payload["threadId"].as_str().unwrap();
        let persisted: (String, String, String, String, i64) = database
            .connection()
            .query_row(
                r#"
                SELECT title, name_origin, collaboration_mode,
                       default_lead_agent_id,
                       (SELECT COUNT(*) FROM camp_member WHERE camp_id = camp.id)
                FROM camp WHERE id = ?1
                "#,
                [camp_id],
                |row| {
                    Ok((
                        row.get(0)?,
                        row.get(1)?,
                        row.get(2)?,
                        row.get(3)?,
                        row.get(4)?,
                    ))
                },
            )
            .unwrap();
        assert_eq!(
            persisted,
            (
                "重构 MCP 设置页".to_string(),
                "user".to_string(),
                "peer".to_string(),
                "agent_1".to_string(),
                2,
            )
        );
        assert_eq!(row_count(&database, "conversation"), 0);
        assert_eq!(row_count(&database, "camp_message"), 0);
        assert_eq!(row_count(&database, "camp_turn"), 0);
        assert_eq!(row_count(&database, "agent_run"), 0);
        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn configured_camp_creation_rejects_stale_structure_without_partial_rows() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        database
            .connection()
            .execute(
                "UPDATE agent_profile SET profile_status = 'away' WHERE id = 'agent_2'",
                [],
            )
            .unwrap();
        let create = |command_id: &str,
                      members: Vec<&str>,
                      lead: &str,
                      mode: ThreadCollaborationMode,
                      name: Option<String>| {
            user_envelope(
                command_id,
                None,
                CreateThreadCommand {
                    name,
                    team: None,
                    project_path: directory.join("workspace").to_string_lossy().to_string(),
                    project_binding_kind: ProjectBindingKind::Directory,
                    member_agent_ids: members.into_iter().map(str::to_string).collect(),
                    default_lead_agent_id: lead.to_string(),
                    collaboration_mode: mode,
                    activation_state: ThreadActivationState::Active,
                },
            )
        };
        let stale = service
            .create_camp(
                &mut database,
                &create(
                    "configured-camp-stale-member",
                    vec!["agent_2"],
                    "agent_2",
                    ThreadCollaborationMode::Peer,
                    None,
                ),
            )
            .unwrap();
        assert_eq!(stale.result.code, "camp.invalid_initial_member");
        let invalid_lead = service
            .create_camp(
                &mut database,
                &create(
                    "configured-camp-invalid-lead",
                    vec!["agent_1"],
                    "agent_2",
                    ThreadCollaborationMode::Peer,
                    None,
                ),
            )
            .unwrap();
        assert_eq!(invalid_lead.result.code, "camp.invalid_default_lead");
        let unsupported_mode = service
            .create_camp(
                &mut database,
                &create(
                    "configured-camp-unsupported-mode",
                    vec!["agent_1"],
                    "agent_1",
                    ThreadCollaborationMode::LeadCoordinated,
                    None,
                ),
            )
            .unwrap();
        assert_eq!(
            unsupported_mode.result.code,
            "camp.unsupported_collaboration_mode"
        );
        let long_name = service
            .create_camp(
                &mut database,
                &create(
                    "configured-camp-long-name",
                    vec!["agent_1"],
                    "agent_1",
                    ThreadCollaborationMode::Peer,
                    Some("😀".repeat(81)),
                ),
            )
            .unwrap();
        assert_eq!(long_name.result.code, "camp.name_too_long");
        assert_eq!(row_count(&database, "camp"), 0);
        assert_eq!(row_count(&database, "camp_member"), 0);
        assert_eq!(row_count(&database, "conversation"), 0);
        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn camp_name_normalization_and_scalar_boundaries_are_deterministic() {
        assert_eq!(
            normalize_camp_name("  中文\n\t😀  e\u{301}  "),
            "中文 😀 e\u{301}"
        );
        assert_eq!(normalize_camp_name(&"界".repeat(79)).chars().count(), 79);
        assert_eq!(normalize_camp_name(&"😀".repeat(80)).chars().count(), 80);
        assert_eq!(normalize_camp_name(&"😀".repeat(81)).chars().count(), 81);
        let long_content = vec![Segment::Text {
            text: "😀".repeat(81),
        }];
        assert_eq!(
            generated_camp_name(&long_content, |_| None)
                .unwrap()
                .chars()
                .count(),
            80
        );
    }

    #[test]
    fn generated_camp_name_removes_only_the_leading_structured_mention_block() {
        let content = vec![
            Segment::Text {
                text: " \n ".to_string(),
            },
            Segment::MemberMention {
                agent_id: "agent_1".to_string(),
            },
            Segment::Text {
                text: "  ".to_string(),
            },
            Segment::AllMembersMention,
            Segment::Text {
                text: "  讨论 ".to_string(),
            },
            Segment::MemberMention {
                agent_id: "agent_2".to_string(),
            },
            Segment::Text {
                text: " 的方案  ".to_string(),
            },
        ];
        let title = generated_camp_name(&content, |agent_id| match agent_id {
            "agent_1" => Some("开头队员".to_string()),
            "agent_2" => Some("中间队员".to_string()),
            _ => None,
        })
        .unwrap();
        assert_eq!(title, "讨论 @中间队员 的方案");

        let literal = vec![Segment::Text {
            text: "  @手写名字 仍是标题文字  ".to_string(),
        }];
        assert_eq!(
            generated_camp_name(&literal, |_| None).unwrap(),
            "@手写名字 仍是标题文字"
        );

        assert_eq!(
            generated_camp_name(
                &[
                    Segment::Text {
                        text: "参考 ".into()
                    },
                    Segment::ThreadReference {
                        thread_id: ThreadId::new().to_string(),
                        title_at_send: "登录改造".into()
                    },
                    Segment::Text {
                        text: " 检查重试".into()
                    },
                ],
                |_| None
            )
            .unwrap(),
            "参考 登录改造 检查重试"
        );

        let mention_only = vec![Segment::MemberMention {
            agent_id: "agent_1".to_string(),
        }];
        assert_eq!(
            generated_camp_name(&mention_only, |_| Some("开头队员".to_string())).unwrap(),
            "未命名对话"
        );
    }

    #[test]
    fn first_execution_creates_only_admitted_targets_and_generates_the_default_name() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id =
            create_camp_with_members(&service, &mut database, &directory, &["agent_1", "agent_2"]);
        let accepted = service
            .send_test_camp_message(
                &mut database,
                &user_envelope(
                    "configured-camp-first-message",
                    Some(&camp_id),
                    TestThreadMessageCommand {
                        camp_id: camp_id.clone(),
                        draft_revision: None,
                        body: "  第一条\n\t目标  ".to_string(),
                        prepared_attachment_ids: Vec::new(),
                        address: TestThreadMessageAddress::Default,
                        reply_to_camp_message_id: None,
                        execution: Some(ExecutionRequest {
                            task_id: None,
                            purpose: "第一条目标".to_string(),
                            completion_role: "required".to_string(),
                            budget: None,
                        }),
                    },
                ),
            )
            .unwrap();
        assert_eq!(accepted.result.status, CommandResultStatus::Accepted);
        assert_eq!(row_count(&database, "conversation"), 1);
        let target: String = database
            .connection()
            .query_row(
                "SELECT agent_id FROM conversation WHERE camp_id = ?1",
                [&camp_id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(target, "agent_1");
        let name: (String, String) = database
            .connection()
            .query_row(
                "SELECT title, name_origin FROM camp WHERE id = ?1",
                [&camp_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(name, ("第一条 目标".to_string(), "generated".to_string()));
        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn legacy_execution_budget_does_not_create_a_turn_for_claimed_delivery_work() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id = create_camp_with_members(&service, &mut database, &directory, &["agent_1"]);
        let accepted = service
            .send_test_camp_message(
                &mut database,
                &user_envelope(
                    "budgeted-initial-execution",
                    Some(&camp_id),
                    TestThreadMessageCommand {
                        camp_id: camp_id.clone(),
                        draft_revision: None,
                        body: "在冻结预算内完成任务".to_string(),
                        prepared_attachment_ids: Vec::new(),
                        address: TestThreadMessageAddress::Default,
                        reply_to_camp_message_id: None,
                        execution: Some(ExecutionRequest {
                            task_id: None,
                            purpose: "验证原子预算".to_string(),
                            completion_role: "required".to_string(),
                            budget: Some(ThreadTurnExecutionBudgetRequest {
                                elapsed_seconds: Some(300),
                                max_agent_run_responsibilities: 3,
                                max_accepted_a2a: 2,
                            }),
                        }),
                    },
                ),
            )
            .unwrap();
        assert_eq!(accepted.result.status, CommandResultStatus::Accepted);
        assert!(accepted.result.payload.get("threadTurnId").is_none());
        assert!(accepted.result.payload.get("executionBudget").is_none());
        assert_eq!(row_count(&database, "camp_turn"), 0);
        assert_eq!(row_count(&database, "agent_run"), 1);
        assert_eq!(row_count(&database, "camp_message_delivery"), 1);

        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn legacy_execution_budget_does_not_restrict_delivery_fanout() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id =
            create_camp_with_members(&service, &mut database, &directory, &["agent_1", "agent_2"]);
        let accepted = service
            .send_test_camp_message(
                &mut database,
                &user_envelope(
                    "budget-too-small-for-root-fanout",
                    Some(&camp_id),
                    TestThreadMessageCommand {
                        camp_id: camp_id.clone(),
                        draft_revision: None,
                        body: "两位队员一起处理".to_string(),
                        prepared_attachment_ids: Vec::new(),
                        address: TestThreadMessageAddress::Broadcast,
                        reply_to_camp_message_id: None,
                        execution: Some(ExecutionRequest {
                            task_id: None,
                            purpose: "验证 root admission".to_string(),
                            completion_role: "required".to_string(),
                            budget: Some(ThreadTurnExecutionBudgetRequest {
                                elapsed_seconds: Some(300),
                                max_agent_run_responsibilities: 1,
                                max_accepted_a2a: 0,
                            }),
                        }),
                    },
                ),
            )
            .unwrap();
        assert_eq!(accepted.result.status, CommandResultStatus::Accepted);
        assert_eq!(row_count(&database, "camp_message"), 1);
        assert_eq!(row_count(&database, "camp_message_delivery"), 2);
        assert_eq!(row_count(&database, "camp_turn"), 0);
        assert_eq!(row_count(&database, "agent_run"), 2);

        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn multi_target_send_records_configuration_failures_for_each_target() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let created = service
            .create_camp(
                &mut database,
                &user_envelope(
                    "configured-camp-unready",
                    None,
                    CreateThreadCommand::for_test_with_members(
                        directory.join("workspace").to_string_lossy().to_string(),
                        &["agent_1", "agent_2"],
                        "agent_1",
                    ),
                ),
            )
            .unwrap();
        let camp_id = created.result.payload["threadId"]
            .as_str()
            .unwrap()
            .to_string();
        let accepted = service
            .send_test_camp_message(
                &mut database,
                &user_envelope(
                    "configured-camp-unready-send",
                    Some(&camp_id),
                    TestThreadMessageCommand {
                        camp_id: camp_id.clone(),
                        draft_revision: None,
                        body: "请一起处理".to_string(),
                        prepared_attachment_ids: Vec::new(),
                        address: TestThreadMessageAddress::Explicit {
                            agent_ids: vec!["agent_1".to_string(), "agent_2".to_string()],
                        },
                        reply_to_camp_message_id: None,
                        execution: Some(ExecutionRequest {
                            task_id: None,
                            purpose: "协作".to_string(),
                            completion_role: "required".to_string(),
                            budget: None,
                        }),
                    },
                ),
            )
            .unwrap();
        assert_eq!(accepted.result.status, CommandResultStatus::Accepted);
        assert_eq!(row_count(&database, "camp_message"), 1);
        assert_eq!(row_count(&database, "camp_message_delivery"), 2);
        assert_eq!(row_count(&database, "camp_turn"), 0);
        let snapshot = ReadModelService
            .camp_snapshot(&mut database, &camp_id)
            .unwrap();
        assert_eq!(snapshot.agent_runs.len(), 2);
        assert!(snapshot.agent_runs.iter().all(|run| {
            run.status == "failed"
                && run.terminal_reason_code.as_deref() == Some("runtime_not_configured")
        }));
        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[derive(Debug, PartialEq, Eq)]
    struct ThreadMemberAddTestState {
        membership_generation: i64,
        membership_version: i64,
        profile_presence: String,
        member_added_event_count: usize,
    }

    fn camp_member_add_test_state(
        database: &mut Database,
        camp_id: &str,
        agent_id: &str,
    ) -> ThreadMemberAddTestState {
        let snapshot = ReadModelService.camp_snapshot(database, camp_id).unwrap();
        let member = snapshot
            .members
            .iter()
            .find(|member| member.agent_id == agent_id)
            .unwrap();
        ThreadMemberAddTestState {
            membership_generation: snapshot.camp.membership_generation,
            membership_version: member.version,
            profile_presence: member.profile_presence.clone(),
            member_added_event_count: snapshot
                .timeline
                .iter()
                .filter(|event| event.event_type == "camp.member_added")
                .count(),
        }
    }

    fn set_test_member_away(database: &mut Database, agent_id: &str, command_id: &str) {
        let service = AgentProfileService::default();
        let profile = service.get_profile(database, agent_id).unwrap().unwrap();
        let execution = service
            .set_presence(
                database,
                &user_envelope(
                    command_id,
                    None,
                    SetMemberPresenceCommand {
                        agent_id: profile.agent_id,
                        expected_version: profile.version,
                        presence: "away".to_string(),
                    },
                ),
            )
            .unwrap();
        assert_eq!(execution.result.code, "agent_profile.presence_changed");
    }

    #[test]
    fn active_away_member_add_is_idempotent() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id =
            create_camp_with_members(&service, &mut database, &directory, &["agent_1", "agent_2"]);
        set_test_member_away(
            &mut database,
            "agent_2",
            "active-member-goes-away-before-idempotent-add",
        );
        let before = camp_member_add_test_state(&mut database, &camp_id, "agent_2");

        let unchanged = service
            .add_camp_member(
                &mut database,
                &user_envelope(
                    "active-away-member-idempotent-add",
                    Some(&camp_id),
                    AddThreadMemberCommand {
                        camp_id: camp_id.clone(),
                        agent_id: "agent_2".to_string(),
                        expected_membership_generation: before.membership_generation,
                        capability_overrides: json!({}),
                        source: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(unchanged.result.status, CommandResultStatus::Applied);
        assert_eq!(unchanged.result.code, "camp.member_unchanged");

        let conflicting = service
            .add_camp_member(
                &mut database,
                &user_envelope(
                    "active-away-member-capability-conflict",
                    Some(&camp_id),
                    AddThreadMemberCommand {
                        camp_id: camp_id.clone(),
                        agent_id: "agent_2".to_string(),
                        expected_membership_generation: before.membership_generation,
                        capability_overrides: json!({"task.create": "deny"}),
                        source: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(conflicting.result.status, CommandResultStatus::Rejected);
        assert_eq!(conflicting.result.code, "camp.member_capability_conflict");

        let after = camp_member_add_test_state(&mut database, &camp_id, "agent_2");
        assert_eq!(after.profile_presence, "away");
        assert_eq!(after, before);

        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn external_noop_for_active_away_member_advances_source_generation() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id = create_camp_with_members(&service, &mut database, &directory, &["agent_1"]);
        database
            .connection()
            .execute(
                r#"
                INSERT INTO camp_membership_source_binding(
                    camp_id, source_namespace, binding_id, trusted_component_id,
                    last_reconciliation_generation, created_at, updated_at
                ) VALUES (?1, 'channel.membership', 'channel-away-member',
                          'channel-membership-sync', 0, datetime('now'), datetime('now'))
                "#,
                [&camp_id],
            )
            .unwrap();
        let added = service
            .add_camp_member(
                &mut database,
                &system_envelope(
                    "external-add-before-member-goes-away",
                    &camp_id,
                    "channel-membership-sync",
                    AddThreadMemberCommand {
                        camp_id: camp_id.clone(),
                        agent_id: "agent_2".to_string(),
                        expected_membership_generation: 1,
                        capability_overrides: json!({}),
                        source: Some(ThreadMembershipMutationSource {
                            namespace: "channel.membership".to_string(),
                            binding_id: "channel-away-member".to_string(),
                            reconciliation_generation: 1,
                        }),
                    },
                ),
            )
            .unwrap();
        assert_eq!(added.result.code, "camp.member_added");

        set_test_member_away(
            &mut database,
            "agent_2",
            "external-member-goes-away-before-noop",
        );
        let before = camp_member_add_test_state(&mut database, &camp_id, "agent_2");

        let unchanged = service
            .add_camp_member(
                &mut database,
                &system_envelope(
                    "external-noop-for-active-away-member",
                    &camp_id,
                    "channel-membership-sync",
                    AddThreadMemberCommand {
                        camp_id: camp_id.clone(),
                        agent_id: "agent_2".to_string(),
                        expected_membership_generation: before.membership_generation,
                        capability_overrides: json!({}),
                        source: Some(ThreadMembershipMutationSource {
                            namespace: "channel.membership".to_string(),
                            binding_id: "channel-away-member".to_string(),
                            reconciliation_generation: 2,
                        }),
                    },
                ),
            )
            .unwrap();
        assert_eq!(unchanged.result.status, CommandResultStatus::Applied);
        assert_eq!(unchanged.result.code, "camp.member_unchanged");

        let after = camp_member_add_test_state(&mut database, &camp_id, "agent_2");
        assert_eq!(after.profile_presence, "away");
        assert_eq!(after, before);
        assert_eq!(
            database
                .connection()
                .query_row(
                    r#"
                    SELECT last_reconciliation_generation
                    FROM camp_membership_source_binding
                    WHERE camp_id = ?1 AND source_namespace = 'channel.membership'
                      AND binding_id = 'channel-away-member'
                    "#,
                    [&camp_id],
                    |row| row.get::<_, i64>(0),
                )
                .unwrap(),
            2
        );

        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn adding_or_readding_a_member_is_generation_fenced_idempotent_and_conversation_free() {
        assert!(
            serde_json::from_value::<AddThreadMemberCommand>(json!({
                "threadId": "rvcamp_01k2ez7xpfe0zsx9nz0wxr9dby",
                "agentId": "agent_2"
            }))
            .is_err(),
            "the wire contract must not admit an unfenced add"
        );
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id = create_camp_with_members(&service, &mut database, &directory, &["agent_1"]);
        let added = service
            .add_camp_member(
                &mut database,
                &user_envelope(
                    "configured-camp-add-member",
                    Some(&camp_id),
                    AddThreadMemberCommand {
                        camp_id: camp_id.clone(),
                        agent_id: "agent_2".to_string(),
                        expected_membership_generation: 1,
                        capability_overrides: json!({}),
                        source: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(added.result.status, CommandResultStatus::Applied);
        assert_eq!(added.result.code, "camp.member_added");
        assert_eq!(added.result.payload["membershipGeneration"], 2);
        assert_eq!(added.result.payload["changed"], true);
        assert!(added.result.payload.get("rejoined").is_none());
        assert_eq!(row_count(&database, "conversation"), 0);

        let unchanged = service
            .add_camp_member(
                &mut database,
                &user_envelope(
                    "configured-camp-add-member-unchanged",
                    Some(&camp_id),
                    AddThreadMemberCommand {
                        camp_id: camp_id.clone(),
                        agent_id: "agent_2".to_string(),
                        expected_membership_generation: 2,
                        capability_overrides: json!({}),
                        source: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(unchanged.result.code, "camp.member_unchanged");
        assert_eq!(unchanged.result.payload["membershipGeneration"], 2);
        assert_eq!(unchanged.result.payload["changed"], false);
        assert_eq!(
            database
                .connection()
                .query_row(
                    "SELECT COUNT(*) FROM event_log WHERE event_type = 'camp.member_added' AND camp_id = ?1",
                    [&camp_id],
                    |row| row.get::<_, i64>(0),
                )
                .unwrap(),
            1
        );

        let conflicting = service
            .add_camp_member(
                &mut database,
                &user_envelope(
                    "configured-camp-add-member-capability-conflict",
                    Some(&camp_id),
                    AddThreadMemberCommand {
                        camp_id: camp_id.clone(),
                        agent_id: "agent_2".to_string(),
                        expected_membership_generation: 2,
                        capability_overrides: json!({"task.create": "deny"}),
                        source: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(conflicting.result.status, CommandResultStatus::Rejected);
        assert_eq!(conflicting.result.code, "camp.member_capability_conflict");
        assert_eq!(conflicting.result.payload["currentMembershipVersion"], 1);
        assert_eq!(conflicting.result.payload["currentMembershipGeneration"], 2);
        let unchanged_state: (i64, String, i64, i64) = database
            .connection()
            .query_row(
                r#"
                SELECT member.version, member.capability_overrides_json,
                       camp.membership_generation,
                       (SELECT COUNT(*) FROM event_log
                        WHERE event_type = 'camp.member_added' AND camp_id = ?1)
                FROM camp_member AS member
                JOIN camp ON camp.id = member.camp_id
                WHERE member.camp_id = ?1 AND member.agent_id = 'agent_2'
                "#,
                [&camp_id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
            )
            .unwrap();
        assert_eq!(unchanged_state, (1, "{}".to_string(), 2, 1));

        database
            .connection()
            .execute(
                r#"
                INSERT INTO conversation(
                    id, camp_id, agent_id, last_message_sequence,
                    version, created_at, updated_at
                ) VALUES (
                    'conversation-muwa-existing', ?1, 'agent_2', 0,
                    1, datetime('now'), datetime('now')
                )
                "#,
                [&camp_id],
            )
            .unwrap();
        database
            .connection()
            .execute(
                r#"
                UPDATE camp_member
                SET status = 'left', left_at = datetime('now')
                WHERE camp_id = ?1 AND agent_id = 'agent_2'
                "#,
                [&camp_id],
            )
            .unwrap();
        let reactivated = service
            .add_camp_member(
                &mut database,
                &user_envelope(
                    "configured-camp-reactivate-member",
                    Some(&camp_id),
                    AddThreadMemberCommand {
                        camp_id: camp_id.clone(),
                        agent_id: "agent_2".to_string(),
                        expected_membership_generation: 2,
                        capability_overrides: json!({}),
                        source: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(reactivated.result.status, CommandResultStatus::Applied);
        assert_eq!(reactivated.result.code, "camp.member_added");
        assert_eq!(reactivated.result.payload["membershipGeneration"], 3);
        assert!(reactivated.result.payload.get("rejoined").is_none());
        assert_eq!(row_count(&database, "conversation"), 1);
        let conversation_id: String = database
            .connection()
            .query_row(
                r#"
                SELECT id FROM conversation
                WHERE camp_id = ?1 AND agent_id = 'agent_2'
                "#,
                [&camp_id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(conversation_id, "conversation-muwa-existing");

        let stale = service
            .add_camp_member(
                &mut database,
                &user_envelope(
                    "configured-camp-add-member-stale",
                    Some(&camp_id),
                    AddThreadMemberCommand {
                        camp_id: camp_id.clone(),
                        agent_id: "agent_3".to_string(),
                        expected_membership_generation: 2,
                        capability_overrides: json!({}),
                        source: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(stale.result.status, CommandResultStatus::Rejected);
        assert_eq!(stale.result.code, "camp.membership_generation_conflict");
        assert_eq!(stale.result.payload["currentMembershipGeneration"], 3);
        assert_eq!(
            database
                .connection()
                .query_row(
                    "SELECT COUNT(*) FROM camp_member WHERE camp_id = ?1 AND agent_id = 'agent_3'",
                    [&camp_id],
                    |row| row.get::<_, i64>(0),
                )
                .unwrap(),
            0
        );
        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn removal_cutover_releases_work_persists_reconciliation_and_never_revives_the_old_run() {
        let (mut database, directory) = test_database();
        crate::task_capability::set(database.connection(), true).unwrap();
        let service = CollaborationService::default();
        let camp_id =
            create_camp_with_members(&service, &mut database, &directory, &["agent_1", "agent_2"]);
        service
            .create_task(
                &mut database,
                &user_envelope(
                    "membership-removal-task",
                    Some(&camp_id),
                    CreateTaskCommand {
                        camp_id: camp_id.clone(),
                        title: "由即将离队成员负责".to_string(),
                        description: "验证职责释放".to_string(),
                        assignee_agent_id: "agent_2".to_string(),
                    },
                ),
            )
            .unwrap();
        service
            .send_test_camp_message(
                &mut database,
                &user_envelope(
                    "membership-removal-run",
                    Some(&camp_id),
                    TestThreadMessageCommand {
                        camp_id: camp_id.clone(),
                        draft_revision: None,
                        body: "请处理这项工作".to_string(),
                        prepared_attachment_ids: Vec::new(),
                        address: TestThreadMessageAddress::Explicit {
                            agent_ids: vec!["agent_2".to_string()],
                        },
                        reply_to_camp_message_id: None,
                        execution: Some(ExecutionRequest {
                            task_id: None,
                            purpose: "验证成员离队收拢".to_string(),
                            completion_role: "required".to_string(),
                            budget: None,
                        }),
                    },
                ),
            )
            .unwrap();
        let (run_id, execution_epoch): (String, i64) = database
            .connection()
            .query_row(
                r#"
                SELECT agent_run.id, agent_run.execution_epoch
                FROM agent_run
                JOIN conversation ON conversation.id = agent_run.conversation_id
                WHERE conversation.agent_id = 'agent_2'
                "#,
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        database
            .connection()
            .execute(
                "UPDATE agent_run SET status = 'running' WHERE id = ?1",
                [&run_id],
            )
            .unwrap();

        let preview = service
            .camp_member_removal_preview(&database, &camp_id, "agent_2")
            .unwrap()
            .unwrap();
        assert!(preview.removable);
        assert!(!preview.is_default_lead);
        assert!(preview.next_default_lead_agent_id.is_none());
        assert_eq!(preview.non_terminal_agent_run_count, 1);
        assert_eq!(preview.open_assigned_task_count, Some(1));
        let removed = service
            .remove_camp_member(
                &mut database,
                &user_envelope(
                    "membership-removal-cutover",
                    Some(&camp_id),
                    RemoveThreadMemberCommand {
                        camp_id: camp_id.clone(),
                        agent_id: "agent_2".to_string(),
                        expected_membership_generation: preview.membership_generation,
                        expected_membership_version: preview.membership_version,
                        replacement_default_lead_agent_id: preview
                            .next_default_lead_agent_id
                            .clone(),
                        reason: Some("removed_from_camp".to_string()),
                        source: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(removed.result.status, CommandResultStatus::Accepted);
        assert_eq!(removed.result.payload["membershipGeneration"], 2);
        assert_eq!(removed.result.payload["cancelRequestedRunCount"], 1);
        assert_eq!(removed.result.payload["releasedTaskCount"], 1);
        assert_eq!(removed.result.payload["reconciliationStatus"], "completed");
        assert_eq!(
            database
                .connection()
                .query_row(
                    "SELECT status FROM camp_member WHERE camp_id = ?1 AND agent_id = 'agent_2'",
                    [&camp_id],
                    |row| row.get::<_, String>(0),
                )
                .unwrap(),
            "left"
        );
        assert!(
            database
                .connection()
                .query_row(
                    "SELECT cancel_requested_at IS NOT NULL FROM agent_run WHERE id = ?1",
                    [&run_id],
                    |row| row.get::<_, bool>(0),
                )
                .unwrap()
        );
        assert_eq!(
            database
                .connection()
                .query_row(
                    "SELECT status || ':' || COALESCE(assignee_agent_id, '') FROM task WHERE camp_id = ?1",
                    [&camp_id],
                    |row| row.get::<_, String>(0),
                )
                .unwrap(),
            "pending:"
        );

        let last_member_preview = service
            .camp_member_removal_preview(&database, &camp_id, "agent_1")
            .unwrap()
            .unwrap();
        assert!(last_member_preview.removable);
        assert_eq!(last_member_preview.remaining_member_count, 0);
        assert!(last_member_preview.blocker_code.is_none());
        let message_count = row_count(&database, "camp_message");
        let last_member_removed = service
            .remove_camp_member(
                &mut database,
                &user_envelope(
                    "membership-removal-last-member",
                    Some(&camp_id),
                    RemoveThreadMemberCommand {
                        camp_id: camp_id.clone(),
                        agent_id: "agent_1".to_string(),
                        expected_membership_generation: last_member_preview.membership_generation,
                        expected_membership_version: last_member_preview.membership_version,
                        replacement_default_lead_agent_id: None,
                        reason: None,
                        source: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(
            last_member_removed.result.status,
            CommandResultStatus::Accepted
        );
        assert!(last_member_removed.result.payload["nextDefaultLeadAgentId"].is_null());
        let empty = ReadModelService
            .camp_snapshot(&mut database, &camp_id)
            .unwrap();
        assert!(empty.camp.default_lead_agent_id.is_none());
        assert!(
            empty
                .members
                .iter()
                .all(|member| member.membership_status != "active")
        );
        assert_eq!(row_count(&database, "camp_message"), message_count);
        // An empty default or broadcast cannot accept work or publish an orphaned input.
        for (suffix, address) in [
            ("default", TestThreadMessageAddress::Default),
            ("all", TestThreadMessageAddress::Broadcast),
        ] {
            let rejected = service
                .send_test_camp_message(
                    &mut database,
                    &user_envelope(
                        &format!("empty-membership-send-{suffix}"),
                        Some(&camp_id),
                        TestThreadMessageCommand {
                            camp_id: camp_id.clone(),
                            draft_revision: None,
                            body: "仍需邀请后发送".to_string(),
                            prepared_attachment_ids: Vec::new(),
                            address,
                            reply_to_camp_message_id: None,
                            execution: Some(ExecutionRequest {
                                task_id: None,
                                purpose: "测试空会话".to_string(),
                                completion_role: "required".to_string(),
                                budget: None,
                            }),
                        },
                    ),
                )
                .unwrap();
            assert_eq!(rejected.result.code, "camp_message.no_addressable_member");
            assert_eq!(row_count(&database, "camp_message"), message_count);
        }

        let readded = service
            .add_camp_member(
                &mut database,
                &user_envelope(
                    "membership-removal-readd",
                    Some(&camp_id),
                    AddThreadMemberCommand {
                        camp_id: camp_id.clone(),
                        agent_id: "agent_2".to_string(),
                        expected_membership_generation: 3,
                        capability_overrides: json!({}),
                        source: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(readded.result.payload["membershipGeneration"], 4);
        let restored = ReadModelService
            .camp_snapshot(&mut database, &camp_id)
            .unwrap();
        assert_eq!(
            restored.camp.default_lead_agent_id.as_deref(),
            Some("agent_2")
        );
        assert_eq!(row_count(&database, "camp_message"), message_count);
        database
            .connection()
            .execute(
                "UPDATE agent_run SET status = 'running', ended_at = NULL, cancel_requested_at = NULL, cancel_reason_code = NULL WHERE id = ?1",
                [&run_id],
            )
            .unwrap();
        assert!(
            !actor_can_write_camp(
                database.connection(),
                &ActorRef::Agent {
                    agent_id: "agent_2".to_string(),
                    source_agent_run_id: run_id.clone(),
                },
                Some(execution_epoch),
                &camp_id,
            )
            .unwrap()
        );

        let second_preview = service
            .camp_member_removal_preview(&database, &camp_id, "agent_2")
            .unwrap()
            .unwrap();
        assert_eq!(second_preview.non_terminal_agent_run_count, 0);
        let removed_again = service
            .remove_camp_member(
                &mut database,
                &user_envelope(
                    "membership-removal-new-lifetime",
                    Some(&camp_id),
                    RemoveThreadMemberCommand {
                        camp_id: camp_id.clone(),
                        agent_id: "agent_2".to_string(),
                        expected_membership_generation: second_preview.membership_generation,
                        expected_membership_version: second_preview.membership_version,
                        replacement_default_lead_agent_id: None,
                        reason: Some("remove_new_membership_lifetime".to_string()),
                        source: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(removed_again.result.status, CommandResultStatus::Accepted);
        assert_eq!(removed_again.result.payload["cancelRequestedRunCount"], 0);
        assert_eq!(
            removed_again.result.payload["reconciliationStatus"],
            "completed"
        );
        assert_eq!(
            database
                .connection()
                .query_row(
                    "SELECT COUNT(*) FROM camp_membership_reconciliation WHERE camp_id = ?1 AND agent_id = 'agent_2'",
                    [&camp_id],
                    |row| row.get::<_, i64>(0),
                )
                .unwrap(),
            2
        );

        database
            .connection()
            .execute(
                "UPDATE agent_run SET status = 'cancelled', ended_at = datetime('now'), updated_at = datetime('now') WHERE id = ?1",
                [&run_id],
            )
            .unwrap();
        assert_eq!(
            database
                .connection()
                .query_row(
                    "SELECT status || ':' || settled_run_count || '/' || target_run_count FROM camp_membership_reconciliation WHERE command_id = 'membership-removal-cutover'",
                    [],
                    |row| row.get::<_, String>(0),
                )
                .unwrap(),
            "completed:1/1"
        );

        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn an_away_member_can_leave_when_another_current_member_remains() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id =
            create_camp_with_members(&service, &mut database, &directory, &["agent_1", "agent_2"]);
        database
            .connection()
            .execute(
                "UPDATE agent_profile SET profile_status = 'away' WHERE id = 'agent_2'",
                [],
            )
            .unwrap();

        let preview = service
            .camp_member_removal_preview(&database, &camp_id, "agent_2")
            .unwrap()
            .unwrap();
        assert!(preview.removable);
        let removed = service
            .remove_camp_member(
                &mut database,
                &user_envelope(
                    "remove-away-camp-member",
                    Some(&camp_id),
                    RemoveThreadMemberCommand {
                        camp_id: camp_id.clone(),
                        agent_id: "agent_2".to_string(),
                        expected_membership_generation: preview.membership_generation,
                        expected_membership_version: preview.membership_version,
                        replacement_default_lead_agent_id: None,
                        reason: None,
                        source: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(removed.result.status, CommandResultStatus::Accepted);
        assert_eq!(removed.result.payload["reconciliationStatus"], "completed");

        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn a_default_lead_can_leave_when_only_away_current_members_remain() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id =
            create_camp_with_members(&service, &mut database, &directory, &["agent_1", "agent_2"]);
        database
            .connection()
            .execute(
                "UPDATE agent_profile SET profile_status = 'away' WHERE id = 'agent_2'",
                [],
            )
            .unwrap();

        let preview = service
            .camp_member_removal_preview(&database, &camp_id, "agent_1")
            .unwrap()
            .unwrap();
        assert!(preview.removable);
        assert!(preview.is_default_lead);
        assert!(preview.next_default_lead_agent_id.is_none());
        let removed = service
            .remove_camp_member(
                &mut database,
                &user_envelope(
                    "remove-lead-with-only-away-members-left",
                    Some(&camp_id),
                    RemoveThreadMemberCommand {
                        camp_id: camp_id.clone(),
                        agent_id: "agent_1".to_string(),
                        expected_membership_generation: preview.membership_generation,
                        expected_membership_version: preview.membership_version,
                        replacement_default_lead_agent_id: None,
                        reason: None,
                        source: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(removed.result.status, CommandResultStatus::Accepted);
        assert!(removed.result.payload["nextDefaultLeadAgentId"].is_null());
        assert_eq!(
            database
                .connection()
                .query_row(
                    "SELECT default_lead_agent_id FROM camp WHERE id = ?1",
                    [&camp_id],
                    |row| row.get::<_, Option<String>>(0),
                )
                .unwrap(),
            None
        );

        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn external_membership_hints_require_an_allowlisted_bound_source_and_next_generation() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id = create_camp_with_members(&service, &mut database, &directory, &["agent_1"]);
        database
            .connection()
            .execute(
                r#"
                INSERT INTO camp_membership_source_binding(
                    camp_id, source_namespace, binding_id, trusted_component_id,
                    last_reconciliation_generation, created_at, updated_at
                ) VALUES (?1, 'channel.membership', 'channel-42',
                          'channel-membership-sync', 0, datetime('now'), datetime('now'))
                "#,
                [&camp_id],
            )
            .unwrap();
        let source = ThreadMembershipMutationSource {
            namespace: "channel.membership".to_string(),
            binding_id: "channel-42".to_string(),
            reconciliation_generation: 1,
        };

        let user_rejected = service
            .add_camp_member(
                &mut database,
                &user_envelope(
                    "membership-source-user",
                    Some(&camp_id),
                    AddThreadMemberCommand {
                        camp_id: camp_id.clone(),
                        agent_id: "agent_2".to_string(),
                        expected_membership_generation: 1,
                        capability_overrides: json!({}),
                        source: Some(source.clone()),
                    },
                ),
            )
            .unwrap();
        assert_eq!(
            user_rejected.result.code,
            "camp.membership_source_not_allowed"
        );

        let component_rejected = service
            .add_camp_member(
                &mut database,
                &system_envelope(
                    "membership-source-component",
                    &camp_id,
                    "untrusted-sync",
                    AddThreadMemberCommand {
                        camp_id: camp_id.clone(),
                        agent_id: "agent_2".to_string(),
                        expected_membership_generation: 1,
                        capability_overrides: json!({}),
                        source: Some(source.clone()),
                    },
                ),
            )
            .unwrap();
        assert_eq!(
            component_rejected.result.code,
            "camp.membership_system_not_allowed"
        );

        let accepted_command = system_envelope(
            "membership-source-accepted",
            &camp_id,
            "channel-membership-sync",
            AddThreadMemberCommand {
                camp_id: camp_id.clone(),
                agent_id: "agent_2".to_string(),
                expected_membership_generation: 1,
                capability_overrides: json!({}),
                source: Some(source.clone()),
            },
        );
        let accepted = service
            .add_camp_member(&mut database, &accepted_command)
            .unwrap();
        assert_eq!(accepted.result.code, "camp.member_added");
        let replayed = service
            .add_camp_member(&mut database, &accepted_command)
            .unwrap();
        assert_eq!(replayed.result, accepted.result);

        let stale = service
            .add_camp_member(
                &mut database,
                &system_envelope(
                    "membership-source-stale",
                    &camp_id,
                    "channel-membership-sync",
                    AddThreadMemberCommand {
                        camp_id: camp_id.clone(),
                        agent_id: "agent_2".to_string(),
                        expected_membership_generation: 2,
                        capability_overrides: json!({}),
                        source: Some(source),
                    },
                ),
            )
            .unwrap();
        assert_eq!(
            stale.result.code,
            "camp.membership_source_generation_conflict"
        );

        let unchanged = service
            .add_camp_member(
                &mut database,
                &system_envelope(
                    "membership-source-next",
                    &camp_id,
                    "channel-membership-sync",
                    AddThreadMemberCommand {
                        camp_id: camp_id.clone(),
                        agent_id: "agent_2".to_string(),
                        expected_membership_generation: 2,
                        capability_overrides: json!({}),
                        source: Some(ThreadMembershipMutationSource {
                            namespace: "channel.membership".to_string(),
                            binding_id: "channel-42".to_string(),
                            reconciliation_generation: 2,
                        }),
                    },
                ),
            )
            .unwrap();
        assert_eq!(unchanged.result.code, "camp.member_unchanged");
        assert_eq!(unchanged.result.payload["membershipGeneration"], 2);
        assert_eq!(
            database
                .connection()
                .query_row(
                    "SELECT last_reconciliation_generation FROM camp_membership_source_binding WHERE camp_id = ?1",
                    [&camp_id],
                    |row| row.get::<_, i64>(0),
                )
                .unwrap(),
            2
        );

        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }

    fn row_count(database: &Database, table: &str) -> i64 {
        database
            .connection()
            .query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |row| {
                row.get(0)
            })
            .unwrap()
    }

    #[test]
    fn legacy_pending_execution_intents_do_not_gate_delivery_admission() {
        let (mut database, directory) = test_database();
        let collaboration = CollaborationService::default();
        let camp_id =
            create_camp_with_members(&collaboration, &mut database, &directory, &["agent_1"]);
        let command = |command_id: &str, body: &str| {
            user_envelope(
                command_id,
                Some(&camp_id),
                TestThreadMessageCommand {
                    camp_id: camp_id.clone(),
                    draft_revision: None,
                    body: body.to_string(),
                    prepared_attachment_ids: Vec::new(),
                    address: TestThreadMessageAddress::Default,
                    reply_to_camp_message_id: None,
                    execution: Some(ExecutionRequest {
                        task_id: None,
                        purpose: body.to_string(),
                        completion_role: "required".to_string(),
                        budget: None,
                    }),
                },
            )
        };
        let cancelled_command = command("pending-cancelled", "消息先保存，执行由调度器处理");
        let cancelled_digest =
            canonical_json_digest(&serde_json::to_value(&cancelled_command).unwrap()).unwrap();
        let cancelled_intent =
            RuntimeResolutionService::intent_id_for_command(&cancelled_command.command_id);
        RuntimeResolutionService
            .begin(
                &mut database,
                &cancelled_intent,
                "camp.messages.send",
                Some(&camp_id),
                &serde_json::to_string(&cancelled_command).unwrap(),
                &cancelled_digest,
            )
            .unwrap();
        RuntimeResolutionService
            .claim(&mut database, &cancelled_intent)
            .unwrap();
        RuntimeResolutionService
            .complete_resolution(&mut database, &cancelled_intent)
            .unwrap();
        RuntimeResolutionService
            .cancel(&mut database, &cancelled_intent)
            .unwrap();
        let cancelled = collaboration
            .send_test_camp_message(&mut database, &cancelled_command)
            .unwrap();
        assert_eq!(cancelled.result.status, CommandResultStatus::Accepted);
        assert_eq!(row_count(&database, "camp_message"), 1);
        assert_eq!(row_count(&database, "camp_message_delivery"), 1);
        assert_eq!(row_count(&database, "camp_turn"), 0);
        assert_eq!(row_count(&database, "agent_run"), 1);

        let mismatched_command = command("pending-mismatch", "原始请求");
        let mismatched_digest =
            canonical_json_digest(&serde_json::to_value(&mismatched_command).unwrap()).unwrap();
        let mismatched_intent =
            RuntimeResolutionService::intent_id_for_command(&mismatched_command.command_id);
        RuntimeResolutionService
            .begin(
                &mut database,
                &mismatched_intent,
                "camp.messages.send",
                Some(&camp_id),
                &serde_json::to_string(&mismatched_command).unwrap(),
                &mismatched_digest,
            )
            .unwrap();
        RuntimeResolutionService
            .claim(&mut database, &mismatched_intent)
            .unwrap();
        RuntimeResolutionService
            .complete_resolution(&mut database, &mismatched_intent)
            .unwrap();
        let changed_command = command("pending-mismatch", "被替换的请求");
        let accepted = collaboration
            .send_test_camp_message(&mut database, &changed_command)
            .unwrap();
        assert_eq!(accepted.result.status, CommandResultStatus::Accepted);
        assert_eq!(row_count(&database, "camp_message"), 2);
        assert_eq!(row_count(&database, "camp_message_delivery"), 2);
        assert_eq!(row_count(&database, "camp_turn"), 0);
        assert_eq!(row_count(&database, "agent_run"), 1);

        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }

    fn finish_accepted_thread_deletion(database: &mut Database, camp_id: &str) {
        let deletion = crate::camp_deletion::ThreadDeletionService::default();
        let views =
            crate::camp_attachment_view::ThreadAttachmentViewStore::for_test(database).unwrap();
        let candidate = deletion.due_camps(database, 1).unwrap().remove(0);
        assert_eq!(candidate.camp_id, camp_id);
        let cleanup = views
            .prepare_camp_delete_cleanup(database, camp_id, &candidate.operation_id)
            .unwrap()
            .unwrap();
        deletion
            .commit_business_delete(database, &views, &candidate, &cleanup, &[])
            .unwrap();
    }

    fn camp_version(database: &Database, camp_id: &str) -> i64 {
        database
            .connection()
            .query_row("SELECT version FROM camp WHERE id = ?1", [camp_id], |row| {
                row.get(0)
            })
            .unwrap()
    }

    #[test]
    fn structured_mentions_can_wake_multiple_ready_members() {
        let (mut database, directory) = test_database();
        configure_test_runtime(&database, &["agent_1", "agent_2"]);
        let result = CollaborationService::default()
            .create_test_camp_conversation(
                &mut database,
                &user_envelope(
                    "mentioned-first-message",
                    None,
                    TestThreadConversationCommand {
                        project_path: directory.join("workspace").to_string_lossy().to_string(),
                        project_binding_kind: ProjectBindingKind::Directory,
                        body: "请分别回答".to_string(),
                        address: TestThreadMessageAddress::Explicit {
                            agent_ids: vec!["agent_2".to_string(), "agent_1".to_string()],
                        },
                        purpose: "并行回答".to_string(),
                    },
                ),
            )
            .expect("explicit first-message routing should succeed");

        assert_eq!(result.result.status, CommandResultStatus::Accepted);
        assert_eq!(
            result.result.payload["agentRunIds"]
                .as_array()
                .unwrap()
                .len(),
            2
        );
        let camp_id = result.result.payload["threadId"].as_str().unwrap();
        let (title, address_mode, addressed): (String, String, String) = database
            .connection()
            .query_row(
                r#"
                SELECT camp.title, camp_message.address_mode,
                       camp_message.addressed_agent_ids_json
                FROM camp_message
                JOIN camp ON camp.id = camp_message.camp_id
                WHERE camp_message.camp_id = ?1
                "#,
                [camp_id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .unwrap();
        assert_eq!(title, "请分别回答");
        assert_eq!(address_mode, "explicit");
        assert_eq!(
            serde_json::from_str::<Value>(&addressed).unwrap(),
            json!(["agent_2", "agent_1"])
        );

        drop(database);
        std::fs::remove_dir_all(directory).expect("temporary database should be removable");
    }
    #[test]
    fn rename_lead_change_and_delete_apply_after_thread_activity() {
        let (mut database, directory) = test_database();
        crate::task_capability::set(database.connection(), true).unwrap();
        let service = CollaborationService::default();
        let camp_id =
            create_camp_with_members(&service, &mut database, &directory, &["agent_1", "agent_2"]);
        // A client that opened the Thread before this message can still send its old wire shape.
        let initial_version = camp_version(&database, &camp_id);
        service
            .send_test_camp_message(
                &mut database,
                &user_envelope(
                    "message-before-delete",
                    Some(&camp_id),
                    TestThreadMessageCommand {
                        camp_id: camp_id.clone(),
                        draft_revision: None,
                        body: "仅保存历史".to_string(),
                        prepared_attachment_ids: Vec::new(),
                        address: TestThreadMessageAddress::Default,
                        reply_to_camp_message_id: None,
                        execution: None,
                    },
                ),
            )
            .expect("ordinary message should persist");
        let message_version = camp_version(&database, &camp_id);
        assert!(message_version > initial_version);
        let renamed = service
            .rename_camp(
                &mut database,
                &user_envelope(
                    "rename-camp",
                    Some(&camp_id),
                    serde_json::from_value(json!({
                        "threadId": camp_id,
                        "title": "  新的\n标题 ",
                        "expectedVersion": initial_version
                    }))
                    .unwrap(),
                ),
            )
            .expect("Camp should be renamed");
        assert_eq!(renamed.result.code, "camp.renamed");
        assert_eq!(renamed.result.payload["version"], message_version + 1);
        let changed = service
            .change_default_lead(
                &mut database,
                &user_envelope(
                    "change-lead",
                    Some(&camp_id),
                    serde_json::from_value(json!({
                        "threadId": camp_id,
                        "successorAgentId": "agent_2",
                        "expectedVersion": initial_version
                    }))
                    .unwrap(),
                ),
            )
            .expect("Default Lead should change");
        assert_eq!(changed.result.code, "camp.default_lead_changed");
        assert_eq!(changed.result.payload["version"], message_version + 2);
        let completed_execution = service
            .send_test_camp_message(
                &mut database,
                &user_envelope(
                    "completed-execution-before-delete",
                    Some(&camp_id),
                    TestThreadMessageCommand {
                        camp_id: camp_id.clone(),
                        draft_revision: None,
                        body: "执行后再删除".to_string(),
                        prepared_attachment_ids: Vec::new(),
                        address: TestThreadMessageAddress::Default,
                        reply_to_camp_message_id: None,
                        execution: Some(ExecutionRequest {
                            task_id: None,
                            purpose: "验证终态执行可随 Camp 删除".to_string(),
                            completion_role: "required".to_string(),
                            budget: None,
                        }),
                    },
                ),
            )
            .expect("execution should be admitted before deletion");
        let agent_run_id = completed_execution.result.payload["agentRunIds"][0]
            .as_str()
            .unwrap();
        database
            .connection()
            .execute(
                r#"
                UPDATE agent_run
                SET status = 'succeeded', ended_at = datetime('now'),
                    updated_at = datetime('now')
                WHERE id = ?1
                "#,
                [agent_run_id],
            )
            .unwrap();
        database
            .connection()
            .execute(
                r#"
                UPDATE camp_message_delivery
                SET status = 'settled', ended_at = datetime('now'),
                    version = version + 1, updated_at = datetime('now')
                WHERE claimed_agent_run_id = ?1
                "#,
                [agent_run_id],
            )
            .unwrap();
        let current_run_shape: (String, Option<String>, i64, i64) = database
            .connection()
            .query_row(
                r#"
                SELECT invocation_kind, camp_turn_id,
                       (SELECT COUNT(*) FROM agent_run_input WHERE agent_run_id = agent_run.id),
                       (SELECT COUNT(*) FROM camp_message_delivery
                        WHERE claimed_agent_run_id = agent_run.id)
                FROM agent_run
                WHERE id = ?1
                "#,
                [agent_run_id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
            )
            .unwrap();
        assert_eq!(
            current_run_shape,
            ("batch".to_string(), None, 1, 1),
            "Camp deletion fixture must exercise the Delivery-first Run shape",
        );
        service
            .create_task(
                &mut database,
                &user_envelope(
                    "task-before-delete",
                    Some(&camp_id),
                    CreateTaskCommand {
                        camp_id: camp_id.clone(),
                        title: "随 Camp 删除".to_string(),
                        description: "验证从属 Task 不残留".to_string(),
                        assignee_agent_id: "agent_2".to_string(),
                    },
                ),
            )
            .expect("Task should be created before deletion");
        // An Agent-delivered file retains its committed message through the
        // ingest intent, even after the ingest itself has finished.
        database
            .connection()
            .execute(
                r#"
                INSERT INTO managed_attachment_ingest_intent(
                    id, camp_id, command_id, source_kind, state, reserved_bytes,
                    plan_json, cleanup_state, committed_camp_message_id,
                    created_at, updated_at, completed_at
                )
                SELECT 'delivered-file-before-delete', ?1, 'send-file-before-delete',
                    'agent_workspace', 'committed', 0, '{}', 'none',
                    anchor_message_id, datetime('now'), datetime('now'), datetime('now')
                FROM agent_run WHERE id = ?2
                "#,
                rusqlite::params![camp_id, agent_run_id],
            )
            .unwrap();
        let execution_host_id: String = database
            .connection()
            .query_row(
                "SELECT id FROM mission_execution_host WHERE singleton=1",
                [],
                |row| row.get(0),
            )
            .unwrap();
        database.connection().execute(
            "INSERT INTO mission(id,number,camp_id,title,description,status,tags_json,source_attachments_json,created_at,updated_at) VALUES('mission-before-delete',1,?1,'cleanup intent','','completed','[]','[]','created','updated')",
            [&camp_id],
        ).unwrap();
        database.connection().execute(
            "INSERT INTO mission_workspace(id,mission_id,camp_id,execution_host_id,source_directory,repository_root,git_common_dir,worktree_path,working_directory,base_branch,branch,base_sha,preparation_token,state,diagnostic,created_at,updated_at) VALUES('workspace-before-delete','mission-before-delete',?1,?2,'/repo','/repo','/repo/.git','/worktree','/worktree','main','rovai/mission/001','base','owner','ready','old diagnostic','created','updated')",
            params![camp_id, execution_host_id],
        ).unwrap();
        let operation_id = Uuid::new_v4().to_string();
        let delete_envelope = user_envelope(
            &operation_id,
            Some(&camp_id),
            serde_json::from_value(json!({
                "threadId": camp_id,
                "expectedVersion": initial_version,
                "force": true,
                "workspaceDisposition": "cleanup"
            }))
            .unwrap(),
        );
        let deletion = crate::camp_deletion::ThreadDeletionService::default();
        let delete = deletion
            .accept(&mut database, &delete_envelope)
            .expect("deletion should be accepted");
        finish_accepted_thread_deletion(&mut database, &camp_id);
        let replay = deletion
            .accept(&mut database, &delete_envelope)
            .expect("delete should replay");
        assert_eq!(delete.result.code, "camp.delete_accepted");
        assert_eq!(delete.result.payload["workspaceCleanupScheduled"], true);
        assert!(replay.replayed);
        let cleanup_intent: (String, Option<String>, i64, Option<String>) = database
            .connection()
            .query_row(
                "SELECT state,cleanup_command_id,generation,diagnostic FROM mission_workspace WHERE id='workspace-before-delete'",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
            )
            .unwrap();
        assert_eq!(
            cleanup_intent,
            ("cleanup_pending".into(), Some(operation_id), 2, None)
        );
        assert_eq!(row_count(&database, "camp"), 0);
        assert_eq!(row_count(&database, "camp_member"), 0);
        assert_eq!(row_count(&database, "conversation"), 0);
        assert_eq!(row_count(&database, "camp_message"), 0);
        assert_eq!(row_count(&database, "message_delivery"), 0);
        assert_eq!(row_count(&database, "camp_message_delivery"), 0);
        assert_eq!(row_count(&database, "agent_run_input"), 0);
        assert_eq!(row_count(&database, "agent_run"), 0);
        assert_eq!(row_count(&database, "managed_attachment_ingest_intent"), 0);
        assert_eq!(row_count(&database, "task"), 0);
        let foreign_key_violations: i64 = database
            .connection()
            .query_row("SELECT COUNT(*) FROM pragma_foreign_key_check", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(foreign_key_violations, 0);

        drop(database);
        std::fs::remove_dir_all(directory).expect("temporary database should be removable");
    }

    #[test]
    fn accepted_delete_stops_running_work_and_replays_after_cleanup() {
        let (mut database, directory) = test_database();
        configure_test_runtime(&database, &["agent_1"]);
        let service = CollaborationService::default();
        let created = service
            .create_test_camp_conversation(
                &mut database,
                &user_envelope(
                    "camp-with-running-work",
                    None,
                    TestThreadConversationCommand {
                        project_path: directory.join("workspace").to_string_lossy().to_string(),
                        project_binding_kind: ProjectBindingKind::Directory,
                        body: "开始执行".to_string(),
                        address: TestThreadMessageAddress::Default,
                        purpose: "执行".to_string(),
                    },
                ),
            )
            .expect("Camp should be created");
        let camp_id = created.result.payload["threadId"]
            .as_str()
            .unwrap()
            .to_string();
        let running_batch_id = created.result.payload["agentRunIds"][0]
            .as_str()
            .unwrap()
            .to_string();
        database
            .connection()
            .execute(
                r#"
                UPDATE agent_run
                SET status = 'running', execution_lease_owner = 'delete-test-worker',
                    execution_lease_expires_at = datetime('now', '+5 minutes'),
                    started_at = datetime('now'), updated_at = datetime('now')
                WHERE id = ?1
                "#,
                [&running_batch_id],
            )
            .unwrap();
        assert!(
            crate::camp_attachment_view::ThreadAttachmentViewStore::for_test(&database)
                .unwrap()
                .camp_has_active_runtime(&database, &camp_id)
                .unwrap(),
            "attachment mutation fencing must recognize a running Delivery-first Run",
        );
        let epoch = database
            .connection()
            .query_row(
                "SELECT execution_epoch FROM agent_run WHERE id=?1",
                [&running_batch_id],
                |row| row.get(0),
            )
            .unwrap();
        let current = crate::planned_shutdown::ActiveExecutionKey::new(&running_batch_id, epoch);
        let cleanup_targets = ExecutionRuntimeService::default()
            .list_camp_runtime_cleanup_targets(&database, &camp_id, std::slice::from_ref(&current))
            .expect("force deletion should capture the active Runtime identity");
        assert_eq!(cleanup_targets.len(), 1);
        assert_eq!(cleanup_targets[0].adapter_kind, AdapterKind::CodexCli);
        let runtime = ExecutionRuntimeService::default();
        let deletion = crate::camp_deletion::ThreadDeletionService::default();
        let envelope = user_envelope(
            &Uuid::new_v4().to_string(),
            Some(&camp_id),
            DeleteThreadCommand {
                camp_id: camp_id.clone(),
                workspace_disposition: Default::default(),
            },
        );
        let accepted = deletion.accept(&mut database, &envelope).unwrap();
        assert_eq!(accepted.result.code, "camp.delete_accepted");
        assert_eq!(runtime.count_nonterminal_agent_runs(&database).unwrap(), 0);
        database.connection().execute(
            "UPDATE agent_run SET cancel_requested_at='old-stop',cancel_reason_code='user_requested',cancel_acknowledged_at=NULL WHERE id=?1",
            [&running_batch_id],
        ).unwrap();
        assert_eq!(
            runtime
                .list_camp_runtime_cleanup_targets(
                    &database,
                    &camp_id,
                    std::slice::from_ref(&current)
                )
                .unwrap()
                .len(),
            1
        );
        assert!(
            runtime
                .list_camp_runtime_cleanup_targets(&database, &camp_id, &[])
                .unwrap()
                .is_empty()
        );
        assert!(
            runtime
                .list_camp_runtime_cleanup_targets(
                    &database,
                    &camp_id,
                    &[crate::planned_shutdown::ActiveExecutionKey::new(
                        &running_batch_id,
                        epoch + 1
                    ),]
                )
                .unwrap()
                .is_empty()
        );
        assert!(
            database
                .connection()
                .query_row(
                    "SELECT cancel_acknowledged_at IS NULL FROM agent_run WHERE id=?1",
                    [&running_batch_id],
                    |row| row.get::<_, bool>(0),
                )
                .unwrap(),
            "selecting current cleanup targets must not fabricate a historical ACK"
        );
        finish_accepted_thread_deletion(&mut database, &camp_id);
        let replay = deletion.accept(&mut database, &envelope).unwrap();
        assert!(replay.replayed);
        assert_eq!(replay.result, accepted.result);
        assert_eq!(row_count(&database, "camp"), 0);
        assert_eq!(row_count(&database, "camp_turn"), 0);
        assert_eq!(row_count(&database, "agent_run"), 0);
        assert_eq!(row_count(&database, "conversation"), 0);
        assert_eq!(row_count(&database, "camp_message"), 0);
        let foreign_key_violations: i64 = database
            .connection()
            .query_row("SELECT COUNT(*) FROM pragma_foreign_key_check", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(foreign_key_violations, 0);

        drop(database);
        std::fs::remove_dir_all(directory).expect("temporary database should be removable");
    }

    #[test]
    fn ordinary_camp_message_does_not_create_execution_objects() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id = create_camp_with_members(&service, &mut database, &directory, &["agent_2"]);
        let send = user_envelope(
            "send-plain-message",
            Some(&camp_id),
            TestThreadMessageCommand {
                camp_id: camp_id.clone(),
                draft_revision: None,
                body: "只记录这条公共消息。".to_string(),
                prepared_attachment_ids: Vec::new(),
                address: TestThreadMessageAddress::Default,
                reply_to_camp_message_id: None,
                execution: None,
            },
        );
        let result = service
            .send_test_camp_message(&mut database, &send)
            .expect("message should be stored");

        assert_eq!(result.result.status, CommandResultStatus::Applied);
        assert_eq!(row_count(&database, "camp_message"), 1);
        assert_eq!(row_count(&database, "camp_turn"), 0);
        assert_eq!(row_count(&database, "agent_run"), 0);
        drop(database);
        std::fs::remove_dir_all(directory).expect("temporary database should be removable");
    }

    #[test]
    fn recallable_local_composer_message_is_erased_and_cannot_be_republished() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id = create_camp_with_members(&service, &mut database, &directory, &["agent_2"]);
        let reference_source = service
            .create_camp(
                &mut database,
                &user_envelope(
                    "withdraw-reference-source",
                    None,
                    CreateThreadCommand::for_test(
                        directory
                            .join("reference-workspace")
                            .to_string_lossy()
                            .into_owned(),
                    ),
                ),
            )
            .unwrap();
        let reference_id = reference_source.result.payload["threadId"]
            .as_str()
            .unwrap()
            .to_owned();
        let (output, mut changes) = tokio::sync::mpsc::unbounded_channel();
        database.message_changes = Some(output);
        let send = user_envelope(
            "withdrawable-local-composer-message",
            Some(&camp_id),
            SendUserThreadMessageCommand {
                delivery_mode: Default::default(),
                steer_targets: None,
                camp_id: camp_id.clone(),
                content: composer_document(vec![
                    Segment::ThreadReference {
                        thread_id: reference_id,
                        title_at_send: "旧标题".into(),
                    },
                    Segment::MemberMention {
                        agent_id: "agent_2".to_string(),
                    },
                    Segment::Text {
                        text: "这段原文撤回后不能恢复".to_string(),
                    },
                ]),
                source_attachments: Vec::new(),
                quotes: Vec::new(),
                reply_to_camp_message_id: None,
                execution: Some(ExecutionRequest {
                    task_id: None,
                    purpose: "验证撤回擦除".to_string(),
                    completion_role: "required".to_string(),
                    budget: None,
                }),
            },
        );
        let sent = service
            .send_user_camp_message(&mut database, &send)
            .expect("one-shot Composer message should be admitted");
        assert_eq!(sent.result.status, CommandResultStatus::Accepted);
        let message_id = sent.result.payload["threadMessageId"]
            .as_str()
            .unwrap()
            .to_string();
        let published: Value = serde_json::from_str(&changes.try_recv().unwrap()).unwrap();
        assert_eq!(published["params"]["threadId"], camp_id);
        assert_eq!(published["params"]["indexChanged"], true);
        assert_eq!(published["params"]["unavailableMessageIds"], json!([]));
        let navigation: Value = serde_json::from_str(&changes.try_recv().unwrap()).unwrap();
        assert_eq!(navigation["method"], "navigation.invalidated");
        let before: (String, i64) = database
            .connection()
            .query_row(
                "SELECT recall_state, version FROM camp_message WHERE id = ?1",
                [&message_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(before, ("recallable".to_string(), 1));
        assert_eq!(row_count(&database, "agent_run"), 0);

        let withdrawn = service
            .withdraw_camp_message(
                &mut database,
                &user_envelope(
                    "withdraw-local-composer-message",
                    Some(&camp_id),
                    WithdrawThreadMessageCommand {
                        camp_id: camp_id.clone(),
                        message_id: message_id.clone(),
                        expected_version: before.1,
                    },
                ),
            )
            .expect("recallable message should withdraw atomically");
        assert_eq!(withdrawn.result.code, "message.withdrawn");
        let removed: Value = serde_json::from_str(&changes.try_recv().unwrap()).unwrap();
        assert_eq!(
            removed["params"]["unavailableMessageIds"],
            json!([message_id])
        );
        assert_eq!(removed["params"]["indexChanged"], true);
        let navigation: Value = serde_json::from_str(&changes.try_recv().unwrap()).unwrap();
        assert_eq!(navigation["method"], "navigation.invalidated");
        assert!(
            removed["params"]["throughGlobalSequence"].as_i64().unwrap()
                > published["params"]["throughGlobalSequence"]
                    .as_i64()
                    .unwrap()
        );
        assert!(changes.try_recv().is_err());

        let snapshot = crate::read_model::ReadModelService
            .camp_snapshot(&mut database, &camp_id)
            .unwrap();
        let marker = snapshot
            .messages
            .iter()
            .find(|m| m.id == message_id)
            .unwrap();
        assert!(marker.withdrawn);
        assert!(!marker.can_delete);
        let delete = service
            .delete_camp_message(
                &mut database,
                &user_envelope(
                    "delete-withdrawn-message",
                    Some(&camp_id),
                    message_mutation::DeleteThreadMessageCommand {
                        camp_id: camp_id.clone(),
                        message_id: message_id.clone(),
                    },
                ),
            )
            .unwrap();
        assert_eq!(delete.result.code, "message.delete_unavailable");
        assert!(changes.try_recv().is_err());

        let erased: (
            String,
            String,
            String,
            String,
            String,
            String,
            Option<String>,
        ) = database
            .connection()
            .query_row(
                r#"
                SELECT body, structured_content_json, quotes_json, content_digest,
                       source_attachments_json, recall_state, reply_to_camp_message_id
                FROM camp_message WHERE id = ?1
                "#,
                [&message_id],
                |row| {
                    Ok((
                        row.get(0)?,
                        row.get(1)?,
                        row.get(2)?,
                        row.get(3)?,
                        row.get(4)?,
                        row.get(5)?,
                        row.get(6)?,
                    ))
                },
            )
            .unwrap();
        assert_eq!(
            erased,
            (
                "".to_string(),
                "[]".to_string(),
                "[]".to_string(),
                "erased".to_string(),
                "[]".to_string(),
                "withdrawn".to_string(),
                None,
            )
        );
        let delivery: (String, Option<String>) = database
            .connection()
            .query_row(
                "SELECT status, failure_code FROM camp_message_delivery WHERE message_id = ?1",
                [&message_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(
            delivery,
            (
                "cancelled".to_string(),
                Some("message_withdrawn".to_string())
            )
        );
        assert_eq!(row_count(&database, "camp_message_mention"), 0);

        let receipt: (Option<String>, Option<i64>, String, String) = database
            .connection()
            .query_row(
                r#"
                SELECT request_digest, request_digest_version,
                       result_code, result_payload_json
                FROM event_log
                WHERE event_type = 'command.result' AND command_id = ?1
                "#,
                [&send.command_id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
            )
            .unwrap();
        assert_eq!(receipt.0, None);
        assert_eq!(receipt.1, None);
        assert_eq!(receipt.2, "message.withdrawn");
        assert!(!receipt.3.contains("这段原文"));

        let mut changed_replay = send.clone();
        changed_replay.payload.content = composer_document(vec![Segment::Text {
            text: "即使正文不同，也不能用旧 commandId 重新发布".to_string(),
        }]);
        let replay = service
            .send_user_camp_message(&mut database, &changed_replay)
            .expect("erased terminal receipt should replay by actor and Camp scope");
        assert!(replay.replayed);
        assert_eq!(replay.result.code, "message.withdrawn");
        assert_eq!(row_count(&database, "camp_message"), 1);

        drop(database);
        std::fs::remove_dir_all(directory).expect("temporary database should be removable");
    }

    #[test]
    fn structured_draft_mentions_are_the_only_addressing_authority() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id =
            create_camp_with_members(&service, &mut database, &directory, &["agent_2", "agent_1"]);
        let store = ThreadAttachmentStore::new(&directory);
        let plain_content = vec![Segment::Text {
            text: "普通文字 @luoke；邮箱 dev@muwa.example 不属于 mention。".to_string(),
        }];
        let plain_draft = store
            .save_content(&mut database, &camp_id, 0, composer_document(plain_content))
            .unwrap();
        let plain = service
            .send_test_camp_message(
                &mut database,
                &user_envelope(
                    "plain-at-control-send",
                    Some(&camp_id),
                    TestThreadMessageCommand {
                        camp_id: camp_id.clone(),
                        draft_revision: Some(plain_draft.revision),
                        body: "ignored".to_string(),
                        prepared_attachment_ids: Vec::new(),
                        address: TestThreadMessageAddress::Default,
                        reply_to_camp_message_id: None,
                        execution: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(plain.result.status, CommandResultStatus::Applied);
        assert_eq!(row_count(&database, "message_delivery"), 0);
        assert_eq!(row_count(&database, "agent_run"), 0);

        let content = vec![
            Segment::Text {
                text: "普通文字 @luoke；请 ".to_string(),
            },
            Segment::MemberMention {
                agent_id: "agent_2".to_string(),
            },
            Segment::Text {
                text: " 和 ".to_string(),
            },
            Segment::MemberMention {
                agent_id: "agent_1".to_string(),
            },
            Segment::MemberMention {
                agent_id: "agent_2".to_string(),
            },
        ];
        let draft = store
            .save_content(
                &mut database,
                &camp_id,
                0,
                composer_document(content.clone()),
            )
            .unwrap();
        let send = user_envelope(
            "structured-mention-send",
            Some(&camp_id),
            TestThreadMessageCommand {
                camp_id: camp_id.clone(),
                draft_revision: Some(draft.revision),
                body: "caller supplied body must be ignored".to_string(),
                prepared_attachment_ids: vec!["caller-supplied-attachment".to_string()],
                address: TestThreadMessageAddress::Broadcast,
                reply_to_camp_message_id: None,
                execution: Some(ExecutionRequest {
                    task_id: None,
                    purpose: "验证结构化 Mention".to_string(),
                    completion_role: "required".to_string(),
                    budget: None,
                }),
            },
        );

        let sent = service
            .send_test_camp_message(&mut database, &send)
            .unwrap();
        let replay = service
            .send_test_camp_message(&mut database, &send)
            .unwrap();
        assert_eq!(sent.result.status, CommandResultStatus::Accepted);
        assert!(replay.replayed);
        assert_eq!(row_count(&database, "camp_message"), 2);
        assert_eq!(row_count(&database, "agent_run"), 2);
        assert_eq!(row_count(&database, "camp_composer_draft"), 0);

        let (body, stored_content, mode, addressed, digest): (
            String,
            Option<String>,
            String,
            String,
            String,
        ) = database
            .connection()
            .query_row(
                r#"
                SELECT body, structured_content_json, address_mode,
                       addressed_agent_ids_json, content_digest
                FROM camp_message
                WHERE id = ?1
                "#,
                [sent.result.payload["threadMessageId"].as_str().unwrap()],
                |row| {
                    Ok((
                        row.get(0)?,
                        row.get(1)?,
                        row.get(2)?,
                        row.get(3)?,
                        row.get(4)?,
                    ))
                },
            )
            .unwrap();
        assert!(body.starts_with("普通文字 @luoke；请 @"));
        assert_ne!(body, send.payload.body);
        assert_eq!(
            serde_json::from_str::<StructuredThreadMessageContent>(
                stored_content
                    .as_deref()
                    .expect("new user message is structured")
            )
            .unwrap(),
            content
        );
        assert_eq!(mode, "explicit");
        assert_eq!(
            serde_json::from_str::<Vec<String>>(&addressed).unwrap(),
            vec!["agent_2", "agent_1"]
        );
        assert_eq!(digest, canonical_content_digest(&content).unwrap());

        let actor = &send.actor;
        let AddressingOutcome::Resolved(default) = resolve_address(
            database.connection(),
            &camp_id,
            &ThreadMessageAddress::Default,
            actor,
        )
        .unwrap() else {
            panic!("expected a default recipient")
        };
        assert_eq!(default.targets.len(), 1);
        assert_eq!(default.targets[0].agent_id, "agent_2");
        {
            let mut missing_lead = database.connection_mut().savepoint().unwrap();
            missing_lead
                .execute(
                    "UPDATE camp SET default_lead_agent_id=NULL WHERE id=?1",
                    [&camp_id],
                )
                .unwrap();
            let AddressingOutcome::Rejected(failure) = resolve_address(
                &missing_lead,
                &camp_id,
                &ThreadMessageAddress::Default,
                actor,
            )
            .unwrap() else {
                panic!("an active roster without a lead must be rejected")
            };
            assert_eq!(failure.code, "camp.default_lead_invariant");
            missing_lead.rollback().unwrap();
        }

        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn direct_user_run_atomically_freezes_structured_skill_identity() {
        let (mut database, directory) = test_database();
        configure_test_runtime(&database, &["agent_1"]);
        let service = CollaborationService::default();
        let camp_id = create_camp_with_members(&service, &mut database, &directory, &["agent_1"]);
        database
            .connection()
            .execute_batch(
                r#"
                INSERT INTO skill(
                    id, name, origin, enabled, lifecycle_status,
                    current_revision_id, version, created_at, updated_at
                ) VALUES (
                    'skill-review', 'review-pr', 'imported', 1, 'active',
                    NULL, 1, datetime('now'), datetime('now')
                );
                INSERT INTO skill_revision(
                    id, skill_id, revision, name, description, source_type,
                    source_metadata_json, content_digest, risk_summary_json,
                    file_count, total_bytes, installed_at
                ) VALUES (
                    'skill-review-r1', 'skill-review', 1, 'review-pr', 'Review a PR',
                    'local_folder', '{}', 'sha256:review-pr',
                    '{"executableFileCount":0,"scriptFileCount":0,"binaryCandidateCount":0,"declaredTools":[]}',
                    1, 1, datetime('now')
                );
                UPDATE skill SET current_revision_id = 'skill-review-r1'
                WHERE id = 'skill-review';
                INSERT INTO skill_group_assignment(
                    group_key, skill_id, revision_id, created_at, updated_at
                ) VALUES (
                    'codex', 'skill-review', 'skill-review-r1',
                    datetime('now'), datetime('now')
                );
                "#,
            )
            .unwrap();
        let store = ThreadAttachmentStore::new(&directory);
        let content = vec![
            Segment::MemberMention {
                agent_id: "agent_1".to_string(),
            },
            Segment::Text {
                text: " 请用 ".to_string(),
            },
            Segment::SkillMention {
                skill_id: "skill-review".to_string(),
                name_at_send: "review-pr".to_string(),
            },
            Segment::Text {
                text: " 检查".to_string(),
            },
        ];
        let draft = store
            .save_content(
                &mut database,
                &camp_id,
                0,
                composer_document(content.clone()),
            )
            .unwrap();
        let sent = service
            .send_test_camp_message(
                &mut database,
                &user_envelope(
                    "structured-skill-send",
                    Some(&camp_id),
                    TestThreadMessageCommand {
                        camp_id: camp_id.clone(),
                        draft_revision: Some(draft.revision),
                        body: "ignored".to_string(),
                        prepared_attachment_ids: Vec::new(),
                        address: TestThreadMessageAddress::Default,
                        reply_to_camp_message_id: None,
                        execution: Some(ExecutionRequest {
                            task_id: None,
                            purpose: "验证结构化 Skill".to_string(),
                            completion_role: "required".to_string(),
                            budget: None,
                        }),
                    },
                ),
            )
            .unwrap();
        assert_eq!(sent.result.status, CommandResultStatus::Accepted);
        let (body, stored_content, snapshot_json, snapshot_digest): (
            String,
            String,
            String,
            String,
        ) = database
            .connection()
            .query_row(
                r#"
                SELECT message.body, message.structured_content_json,
                       run.skill_selection_snapshot_json,
                       run.skill_selection_snapshot_digest
                FROM camp_message AS message
                JOIN agent_run_input AS input ON input.message_id = message.id
                JOIN agent_run AS run ON run.id = input.agent_run_id
                "#,
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
            )
            .unwrap();
        assert!(body.contains("/review-pr"));
        assert_eq!(
            serde_json::from_str::<StructuredThreadMessageContent>(&stored_content).unwrap(),
            content
        );
        let snapshot = parse_skill_selection_snapshot(&snapshot_json, &snapshot_digest).unwrap();
        assert_eq!(snapshot.entries.len(), 1);
        assert_eq!(snapshot.entries[0].skill_id, "skill-review");
        assert_eq!(snapshot.entries[0].name_at_send, "review-pr");
        assert_eq!(snapshot.entries[0].first_segment_index, 2);
        assert!(snapshot.entries[0].eligible_at_send);
        assert!(snapshot.entries[0].omission_reason.is_none());

        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn send_rejects_a_tampered_draft_with_core_owned_current_user_attention() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id = create_camp_with_members(&service, &mut database, &directory, &["agent_1"]);
        let draft = ThreadAttachmentStore::new(&directory)
            .save_content(
                &mut database,
                &camp_id,
                0,
                composer_document(vec![Segment::Text {
                    text: "普通消息".to_string(),
                }]),
            )
            .unwrap();
        let tampered_content = vec![
            Segment::CurrentUserMention {
                user_id: CURRENT_USER_ID.to_string(),
            },
            Segment::Text {
                text: "伪造提醒".to_string(),
            },
        ];
        database
            .connection()
            .execute(
                r#"
                UPDATE camp_composer_draft
                SET body = '@你 伪造提醒', structured_content_json = ?2
                WHERE camp_id = ?1
                "#,
                params![camp_id, serde_json::to_string(&tampered_content).unwrap()],
            )
            .unwrap();
        let send = user_envelope(
            "reject-tampered-current-user-mention",
            Some(&camp_id),
            TestThreadMessageCommand {
                camp_id: camp_id.clone(),
                draft_revision: Some(draft.revision),
                body: "caller body ignored".to_string(),
                prepared_attachment_ids: Vec::new(),
                address: TestThreadMessageAddress::Default,
                reply_to_camp_message_id: None,
                execution: None,
            },
        );

        let error = service
            .send_test_camp_message(&mut database, &send)
            .unwrap_err();
        assert!(
            format!("{error:#}").contains("only be generated by Core"),
            "unexpected rejection: {error:#}"
        );
        assert_eq!(row_count(&database, "camp_message"), 0);
        assert_eq!(row_count(&database, "notification_occurrence"), 0);
        assert_eq!(row_count(&database, "camp_composer_draft"), 1);

        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn one_all_members_token_freezes_one_run_for_each_current_member() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let members = ["agent_2", "agent_1", "agent_3"];
        let camp_id = create_camp_with_members(&service, &mut database, &directory, &members);
        let draft = ThreadAttachmentStore::new(&directory)
            .save_content(
                &mut database,
                &camp_id,
                0,
                composer_document(vec![
                    Segment::AllMembersMention,
                    Segment::Text {
                        text: " 请同步处理；".to_string(),
                    },
                    Segment::MemberMention {
                        agent_id: "agent_2".to_string(),
                    },
                    Segment::MemberMention {
                        agent_id: "agent_2".to_string(),
                    },
                ]),
            )
            .unwrap();
        let result = service
            .send_test_camp_message(
                &mut database,
                &user_envelope(
                    "structured-all-members-send",
                    Some(&camp_id),
                    TestThreadMessageCommand {
                        camp_id: camp_id.clone(),
                        draft_revision: Some(draft.revision),
                        body: String::new(),
                        prepared_attachment_ids: Vec::new(),
                        address: TestThreadMessageAddress::Default,
                        reply_to_camp_message_id: None,
                        execution: Some(ExecutionRequest {
                            task_id: None,
                            purpose: "广播验证".to_string(),
                            completion_role: "required".to_string(),
                            budget: None,
                        }),
                    },
                ),
            )
            .unwrap();
        assert_eq!(result.result.status, CommandResultStatus::Accepted);
        assert_eq!(row_count(&database, "agent_run"), 3);
        let delivery_recipients: i64 = database
            .connection()
            .query_row(
                "SELECT COUNT(DISTINCT recipient_agent_id) FROM camp_message_delivery",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(delivery_recipients, 3);
        let (mode, addressed): (String, String) = database
            .connection()
            .query_row(
                "SELECT address_mode, addressed_agent_ids_json FROM camp_message",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(mode, "broadcast");
        let addressed = serde_json::from_str::<Vec<String>>(&addressed).unwrap();
        assert_eq!(addressed.len(), 3);
        assert_eq!(addressed.iter().collect::<HashSet<_>>().len(), 3);

        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn stale_or_unavailable_structured_draft_fails_before_any_send_state() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id = create_camp_with_members(&service, &mut database, &directory, &["agent_2"]);
        let store = ThreadAttachmentStore::new(&directory);
        let unavailable = store
            .save_content(
                &mut database,
                &camp_id,
                0,
                composer_document(vec![Segment::MemberMention {
                    agent_id: "agent_1".to_string(),
                }]),
            )
            .unwrap();
        let invalid_send = user_envelope(
            "unavailable-structured-mention",
            Some(&camp_id),
            TestThreadMessageCommand {
                camp_id: camp_id.clone(),
                draft_revision: Some(unavailable.revision),
                body: String::new(),
                prepared_attachment_ids: Vec::new(),
                address: TestThreadMessageAddress::Default,
                reply_to_camp_message_id: None,
                execution: None,
            },
        );
        let invalid = service
            .send_test_camp_message(&mut database, &invalid_send)
            .unwrap();
        assert_eq!(invalid.result.code, "mention_target_unavailable");
        assert_eq!(row_count(&database, "camp_message"), 0);
        assert_eq!(row_count(&database, "camp_turn"), 0);
        assert_eq!(row_count(&database, "agent_run"), 0);
        assert_eq!(row_count(&database, "camp_composer_draft"), 1);

        let changed = store
            .save_content(
                &mut database,
                &camp_id,
                unavailable.revision,
                composer_document(vec![Segment::Text {
                    text: "新的耐久内容".to_string(),
                }]),
            )
            .unwrap();
        let stale_send = user_envelope(
            "stale-structured-draft",
            Some(&camp_id),
            invalid_send.payload.clone(),
        );
        let stale = service
            .send_test_camp_message(&mut database, &stale_send)
            .unwrap();
        assert_eq!(stale.result.code, "draft_changed");
        assert_eq!(row_count(&database, "camp_message"), 0);
        assert_eq!(
            store.load_draft(&database, &camp_id).unwrap().revision,
            changed.revision
        );

        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn empty_camp_message_requires_at_least_one_ready_attachment() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id =
            create_camp_with_members(&service, &mut database, &directory, &["agent_1", "agent_2"]);
        let store = ThreadAttachmentStore::new(&directory);

        let rejected_empty = service
            .send_test_camp_message(
                &mut database,
                &user_envelope(
                    "empty-draft-without-attachment",
                    Some(&camp_id),
                    TestThreadMessageCommand {
                        camp_id: camp_id.clone(),
                        draft_revision: None,
                        body: String::new(),
                        prepared_attachment_ids: Vec::new(),
                        address: TestThreadMessageAddress::Default,
                        reply_to_camp_message_id: None,
                        execution: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(rejected_empty.result.status, CommandResultStatus::Rejected);
        assert_eq!(rejected_empty.result.code, "camp_message.empty_body");
        assert_eq!(
            rejected_empty.result.payload["message"],
            "请填写这次的问题后再发送"
        );
        let empty = store.load_draft(&database, &camp_id).unwrap();

        let source = directory.join("not-ready.txt");
        std::fs::write(&source, b"not ready").unwrap();
        let not_ready = store
            .prepare_from_path(
                &mut database,
                &camp_id,
                empty.revision,
                &source,
                "not-ready.txt",
            )
            .unwrap();
        database
            .connection()
            .execute(
                "UPDATE prepared_attachment SET state = 'error', last_error_code = 'injected_not_ready' WHERE id = ?1",
                [&not_ready.attachments[0].id],
            )
            .unwrap();
        let rejected_not_ready = service
            .send_user_camp_draft(
                &mut database,
                &user_envelope(
                    "empty-draft-with-non-ready-attachment",
                    Some(&camp_id),
                    SendUserThreadDraftCommand {
                        draft_client: DraftClient::default(),
                        camp_id: camp_id.clone(),
                        draft_revision: not_ready.revision,
                        execution: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(
            rejected_not_ready.result.status,
            CommandResultStatus::Rejected
        );
        assert_eq!(rejected_not_ready.result.code, "camp_message.empty_body");
        assert_eq!(row_count(&database, "camp_message"), 0);
        assert_eq!(row_count(&database, "message_attachment"), 0);
        assert_eq!(row_count(&database, "agent_run"), 0);
        assert_eq!(row_count(&database, "camp_composer_draft"), 1);
        assert_eq!(row_count(&database, "prepared_attachment"), 1);

        let reference = service
            .create_camp(
                &mut database,
                &user_envelope(
                    "create-reference-source",
                    None,
                    CreateThreadCommand::for_test(directory.to_string_lossy().into_owned()),
                ),
            )
            .unwrap();
        let send_segment = |database: &mut Database, command_id: &str, segment| {
            service
                .send_user_camp_message(
                    database,
                    &user_envelope(
                        command_id,
                        Some(&camp_id),
                        SendUserThreadMessageCommand {
                            camp_id: camp_id.clone(),
                            content: composer_document(vec![segment]),
                            source_attachments: vec![],
                            quotes: vec![],
                            reply_to_camp_message_id: None,
                            delivery_mode: Default::default(),
                            steer_targets: None,
                            execution: None,
                        },
                    ),
                )
                .unwrap()
                .result
        };
        for (command_id, segment) in [
            (
                "whitespace-only",
                Segment::Text {
                    text: " \n\t".into(),
                },
            ),
            (
                "reference-only",
                Segment::ThreadReference {
                    thread_id: reference.result.payload["threadId"]
                        .as_str()
                        .unwrap()
                        .into(),
                    title_at_send: "参考对话".into(),
                },
            ),
        ] {
            let result = send_segment(&mut database, command_id, segment);
            assert_eq!(result.status, CommandResultStatus::Rejected);
            assert_eq!(result.code, "camp_message.empty_body");
        }
        assert_eq!(row_count(&database, "camp_message"), 0);

        for (command_id, segment, mode, recipients) in [
            (
                "member-only",
                Segment::MemberMention {
                    agent_id: "agent_2".into(),
                },
                "explicit",
                json!(["agent_2"]),
            ),
            (
                "all-members-only",
                Segment::AllMembersMention,
                "broadcast",
                json!(["agent_1", "agent_2"]),
            ),
        ] {
            let result = send_segment(&mut database, command_id, segment);
            assert_eq!(result.status, CommandResultStatus::Applied);
            let (address_mode, addressed): (String, String) = database
                .connection()
                .query_row(
                    "SELECT address_mode, addressed_agent_ids_json FROM camp_message WHERE id = ?1",
                    [result.payload["threadMessageId"].as_str().unwrap()],
                    |row| Ok((row.get(0)?, row.get(1)?)),
                )
                .unwrap();
            assert_eq!(address_mode, mode);
            assert_eq!(
                serde_json::from_str::<serde_json::Value>(&addressed).unwrap(),
                recipients
            );
        }

        store.remove_camp(&camp_id).unwrap();
        drop(database);
        std::fs::remove_dir_all(directory).expect("temporary database should be removable");
    }

    #[test]
    fn attachment_only_camp_message_atomically_consumes_the_complete_draft() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id = create_camp_with_members(&service, &mut database, &directory, &["agent_2"]);
        let source = directory.join("用户原始文件.txt");
        std::fs::write(&source, b"public camp attachment").unwrap();
        let store = ThreadAttachmentStore::new(&directory);
        let draft = store
            .prepare_from_path(&mut database, &camp_id, 0, &source, "说明.txt")
            .unwrap();
        let attachment_ids = draft
            .attachments
            .iter()
            .map(|attachment| attachment.id.clone())
            .collect::<Vec<_>>();
        store
            .verify_send(&database, &camp_id, &attachment_ids)
            .unwrap();

        let view_store = ThreadAttachmentViewStore::for_test(&database).unwrap();
        let command_id = Uuid::new_v4().to_string();
        let publication = view_store
            .stage_publication(&mut database, &store, &camp_id, &command_id, draft.revision)
            .unwrap()
            .expect("attachment publication should stage a View entry");
        view_store
            .gate_publication(&mut database, &publication)
            .unwrap();
        view_store
            .promote_publication(&mut database, &publication)
            .unwrap();

        let result = service
            .send_user_camp_draft_with_publication(
                &mut database,
                &user_envelope(
                    &command_id,
                    Some(&camp_id),
                    SendUserThreadDraftCommand {
                        draft_client: DraftClient::default(),
                        camp_id: camp_id.clone(),
                        draft_revision: draft.revision,
                        execution: Some(ExecutionRequest {
                            task_id: None,
                            purpose: "Camp attachment-only message".to_string(),
                            completion_role: "required".to_string(),
                            budget: None,
                        }),
                    },
                ),
                Some(&publication.operation_id),
            )
            .unwrap();
        view_store
            .complete_publication(&mut database, &publication.operation_id)
            .unwrap();
        assert_eq!(result.result.status, CommandResultStatus::Accepted);
        assert_eq!(row_count(&database, "camp_composer_draft"), 0);
        assert_eq!(row_count(&database, "prepared_attachment"), 0);
        assert_eq!(row_count(&database, "camp_message"), 1);
        assert_eq!(row_count(&database, "message_attachment"), 1);
        assert_eq!(row_count(&database, "camp_message_delivery"), 1);
        assert_eq!(row_count(&database, "agent_run"), 0);
        let (body, content_json): (String, String) = database
            .connection()
            .query_row(
                "SELECT body, structured_content_json FROM camp_message",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(body, "");
        assert_eq!(content_json, "[]");
        let (stored_id, stored_path, stored_digest): (String, String, String) = database
            .connection()
            .query_row(
                "SELECT id, storage_path, content_digest FROM message_attachment",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .unwrap();
        assert_eq!(stored_id, attachment_ids[0]);
        assert_eq!(
            std::fs::read(&stored_path).unwrap(),
            b"public camp attachment"
        );
        assert!(stored_digest.starts_with("sha256:"));

        view_store
            .remove_camp_view(&mut database, &camp_id)
            .unwrap();
        store.remove_camp(&camp_id).unwrap();
        #[cfg(unix)]
        std::fs::set_permissions(
            view_store.root().join("camps"),
            std::os::unix::fs::PermissionsExt::from_mode(0o700),
        )
        .unwrap();
        drop(view_store);
        drop(database);
        std::fs::remove_dir_all(directory).expect("temporary database should be removable");
    }

    #[test]
    fn attachment_consumption_failure_rolls_back_message_turn_and_agent_run() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id = create_camp_with_members(&service, &mut database, &directory, &["agent_2"]);
        let source = directory.join("rollback.txt");
        std::fs::write(&source, b"must remain private").unwrap();
        let store = ThreadAttachmentStore::new(&directory);
        let draft = store
            .prepare_from_path(&mut database, &camp_id, 0, &source, "rollback.txt")
            .unwrap();
        let view_store = ThreadAttachmentViewStore::for_test(&database).unwrap();
        let command_id = Uuid::new_v4().to_string();
        let publication = view_store
            .stage_publication(&mut database, &store, &camp_id, &command_id, draft.revision)
            .unwrap()
            .expect("attachment publication should stage a View entry");
        view_store
            .gate_publication(&mut database, &publication)
            .unwrap();
        view_store
            .promote_publication(&mut database, &publication)
            .unwrap();
        database
            .connection()
            .execute_batch(
                r#"
                CREATE TRIGGER reject_test_message_attachment
                BEFORE INSERT ON message_attachment
                BEGIN
                    SELECT RAISE(ABORT, 'injected attachment consumption failure');
                END;
                "#,
            )
            .unwrap();

        let error = service
            .send_user_camp_draft_with_publication(
                &mut database,
                &user_envelope(
                    &command_id,
                    Some(&camp_id),
                    SendUserThreadDraftCommand {
                        draft_client: DraftClient::default(),
                        camp_id: camp_id.clone(),
                        draft_revision: draft.revision,
                        execution: Some(ExecutionRequest {
                            task_id: None,
                            purpose: "Camp attachment-only message".to_string(),
                            completion_role: "required".to_string(),
                            budget: None,
                        }),
                    },
                ),
                Some(&publication.operation_id),
            )
            .unwrap_err();
        assert!(
            error
                .to_string()
                .contains("injected attachment consumption failure")
        );
        assert_eq!(row_count(&database, "camp_message"), 0);
        assert_eq!(row_count(&database, "message_attachment"), 0);
        assert_eq!(row_count(&database, "camp_turn"), 0);
        assert_eq!(row_count(&database, "agent_run"), 0);
        assert_eq!(row_count(&database, "camp_composer_draft"), 1);
        assert_eq!(row_count(&database, "prepared_attachment"), 1);

        database
            .connection()
            .execute_batch("DROP TRIGGER reject_test_message_attachment;")
            .unwrap();
        view_store
            .rollback_publication(
                &mut database,
                &publication.operation_id,
                "injected_test_failure",
            )
            .unwrap();
        view_store
            .remove_camp_view(&mut database, &camp_id)
            .unwrap();
        store.remove_camp(&camp_id).unwrap();
        #[cfg(unix)]
        std::fs::set_permissions(
            view_store.root().join("camps"),
            std::os::unix::fs::PermissionsExt::from_mode(0o700),
        )
        .unwrap();
        drop(view_store);
        drop(database);
        std::fs::remove_dir_all(directory).expect("temporary database should be removable");
    }

    #[test]
    fn user_send_consumes_reply_only_from_the_exact_core_draft() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id =
            create_camp_with_members(&service, &mut database, &directory, &["agent_2", "agent_1"]);
        let parent = service
            .send_test_camp_message(
                &mut database,
                &user_envelope(
                    "reply-parent-send",
                    Some(&camp_id),
                    TestThreadMessageCommand {
                        camp_id: camp_id.clone(),
                        draft_revision: None,
                        body: "原消息".into(),
                        prepared_attachment_ids: Vec::new(),
                        address: TestThreadMessageAddress::Default,
                        reply_to_camp_message_id: None,
                        execution: None,
                    },
                ),
            )
            .unwrap();
        let parent_id = parent.result.payload["threadMessageId"]
            .as_str()
            .unwrap()
            .to_string();
        let store = ThreadAttachmentStore::new(&directory);
        let draft = store
            .save_body(&mut database, &camp_id, "引用用户消息")
            .unwrap();
        let draft = store
            .start_reply(&mut database, &camp_id, draft.revision, &parent_id)
            .unwrap();
        let sent = service
            .send_user_camp_draft(
                &mut database,
                &user_envelope(
                    "reply-draft-only-send",
                    Some(&camp_id),
                    SendUserThreadDraftCommand {
                        draft_client: DraftClient::default(),
                        camp_id: camp_id.clone(),
                        draft_revision: draft.revision,
                        execution: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(sent.result.status, CommandResultStatus::Applied);
        let reply_id = sent.result.payload["threadMessageId"].as_str().unwrap();
        let stored_reply: Option<String> = database
            .connection()
            .query_row(
                "SELECT reply_to_camp_message_id FROM camp_message WHERE id = ?1",
                [reply_id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(stored_reply.as_deref(), Some(parent_id.as_str()));
        assert_eq!(row_count(&database, "camp_composer_draft"), 0);

        drop(database);
        std::fs::remove_dir_all(directory).expect("temporary database should be removable");
    }

    #[test]
    fn continuation_send_materializes_one_mention_and_never_falls_back_when_unavailable() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id =
            create_camp_with_members(&service, &mut database, &directory, &["agent_1", "agent_2"]);
        let source = service
            .send_test_camp_message(
                &mut database,
                &user_envelope(
                    "continuation-source-send",
                    Some(&camp_id),
                    TestThreadMessageCommand {
                        camp_id: camp_id.clone(),
                        draft_revision: None,
                        body: "先交给第二位成员".into(),
                        prepared_attachment_ids: Vec::new(),
                        address: TestThreadMessageAddress::Explicit {
                            agent_ids: vec!["agent_2".into()],
                        },
                        reply_to_camp_message_id: None,
                        execution: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(source.result.status, CommandResultStatus::Applied);
        let source_message_id = source.result.payload["threadMessageId"]
            .as_str()
            .unwrap()
            .to_string();
        let store = ThreadAttachmentStore::new(&directory);
        let empty = store.load_draft(&database, &camp_id).unwrap();
        assert_eq!(
            empty
                .continuation_intent
                .as_ref()
                .unwrap()
                .recipient
                .agent_id,
            "agent_2"
        );
        let draft = store
            .save_content_with_continuation(
                &mut database,
                &camp_id,
                empty.revision,
                composer_document(vec![Segment::Text {
                    text: "继续处理下一步".into(),
                }]),
                Some(&source_message_id),
            )
            .unwrap();
        let continued = service
            .send_user_camp_draft(
                &mut database,
                &user_envelope(
                    "continuation-materialized-send",
                    Some(&camp_id),
                    SendUserThreadDraftCommand {
                        draft_client: DraftClient::default(),
                        camp_id: camp_id.clone(),
                        draft_revision: draft.revision,
                        execution: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(continued.result.status, CommandResultStatus::Applied);
        let (continued_mode, continued_addressed, continued_reply, continued_content): (
            String,
            String,
            Option<String>,
            Option<String>,
        ) = database
            .connection()
            .query_row(
                r#"
                SELECT address_mode, addressed_agent_ids_json,
                       reply_to_camp_message_id, structured_content_json
                FROM camp_message ORDER BY sequence DESC LIMIT 1
                "#,
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
            )
            .unwrap();
        assert_eq!(continued_mode, "explicit");
        assert_eq!(
            serde_json::from_str::<Vec<String>>(&continued_addressed).unwrap(),
            vec!["agent_2"]
        );
        assert!(continued_reply.is_none());
        assert!(matches!(
            serde_json::from_str::<StructuredThreadMessageContent>(
                continued_content.as_deref().unwrap()
            )
            .unwrap()
            .first(),
            Some(Segment::MemberMention { agent_id }) if agent_id == "agent_2"
        ));

        let next_empty = store.load_draft(&database, &camp_id).unwrap();
        let blocked_draft = store
            .save_content_with_continuation(
                &mut database,
                &camp_id,
                next_empty.revision,
                composer_document(vec![Segment::Text {
                    text: "对象失效时保留".into(),
                }]),
                Some(
                    &next_empty
                        .continuation_intent
                        .as_ref()
                        .unwrap()
                        .source_camp_message_id,
                ),
            )
            .unwrap();
        database
            .connection()
            .execute(
                "UPDATE agent_profile SET profile_status = 'away' WHERE id = 'agent_2'",
                [],
            )
            .unwrap();

        let rejected = service
            .send_user_camp_draft(
                &mut database,
                &user_envelope(
                    "continuation-unavailable-send",
                    Some(&camp_id),
                    SendUserThreadDraftCommand {
                        draft_client: DraftClient::default(),
                        camp_id: camp_id.clone(),
                        draft_revision: blocked_draft.revision,
                        execution: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(rejected.result.code, "continuation_recipient_required");
        assert_eq!(row_count(&database, "camp_message"), 2);
        assert_eq!(row_count(&database, "camp_composer_draft"), 1);

        let repaired = store
            .resolve_continuation_recipient(
                &mut database,
                &camp_id,
                blocked_draft.revision,
                "agent_1",
            )
            .unwrap();
        let sent = service
            .send_user_camp_draft(
                &mut database,
                &user_envelope(
                    "continuation-repaired-send",
                    Some(&camp_id),
                    SendUserThreadDraftCommand {
                        draft_client: DraftClient::default(),
                        camp_id: camp_id.clone(),
                        draft_revision: repaired.revision,
                        execution: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(sent.result.status, CommandResultStatus::Applied);
        let (mode, addressed, reply_to, content): (String, String, Option<String>, Option<String>) =
            database
                .connection()
                .query_row(
                    r#"
                SELECT address_mode, addressed_agent_ids_json,
                       reply_to_camp_message_id, structured_content_json
                FROM camp_message
                ORDER BY sequence DESC
                LIMIT 1
                "#,
                    [],
                    |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
                )
                .unwrap();
        assert_eq!(mode, "explicit");
        assert_eq!(
            serde_json::from_str::<Vec<String>>(&addressed).unwrap(),
            vec!["agent_1"]
        );
        assert!(reply_to.is_none());
        assert!(matches!(
            serde_json::from_str::<StructuredThreadMessageContent>(content.as_deref().unwrap())
                .unwrap()
                .first(),
            Some(Segment::MemberMention { agent_id }) if agent_id == "agent_1"
        ));

        drop(database);
        std::fs::remove_dir_all(directory).expect("temporary database should be removable");
    }

    #[test]
    fn unavailable_reply_recipient_and_snapshot_races_reject_without_fallback_state() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id =
            create_camp_with_members(&service, &mut database, &directory, &["agent_2", "agent_1"]);
        let parent = service
            .send_test_camp_message(
                &mut database,
                &user_envelope(
                    "unavailable-reply-parent",
                    Some(&camp_id),
                    TestThreadMessageCommand {
                        camp_id: camp_id.clone(),
                        draft_revision: None,
                        body: "Agent 原消息".into(),
                        prepared_attachment_ids: Vec::new(),
                        address: TestThreadMessageAddress::Default,
                        reply_to_camp_message_id: None,
                        execution: None,
                    },
                ),
            )
            .unwrap();
        let parent_id = parent.result.payload["threadMessageId"]
            .as_str()
            .unwrap()
            .to_string();
        database
            .connection()
            .execute(
                "UPDATE camp_message SET author_type = 'agent', author_id = 'agent_2' WHERE id = ?1",
                [&parent_id],
            )
            .unwrap();
        database
            .connection()
            .execute(
                "UPDATE agent_profile SET profile_status = 'away' WHERE id = 'agent_2'",
                [],
            )
            .unwrap();
        let store = ThreadAttachmentStore::new(&directory);
        let draft = store
            .save_body(&mut database, &camp_id, "不得回退给负责人")
            .unwrap();
        let draft = store
            .start_reply(&mut database, &camp_id, draft.revision, &parent_id)
            .unwrap();
        assert!(
            draft
                .reply_intent
                .as_ref()
                .unwrap()
                .recipient_selection_required
        );
        let before = (
            row_count(&database, "camp_message"),
            row_count(&database, "camp_turn"),
            row_count(&database, "agent_run"),
        );
        let rejected = service
            .send_user_camp_draft(
                &mut database,
                &user_envelope(
                    "unresolved-reply-send",
                    Some(&camp_id),
                    SendUserThreadDraftCommand {
                        draft_client: DraftClient::default(),
                        camp_id: camp_id.clone(),
                        draft_revision: draft.revision,
                        execution: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(rejected.result.code, "reply_recipient_required");
        assert_eq!(
            before,
            (
                row_count(&database, "camp_message"),
                row_count(&database, "camp_turn"),
                row_count(&database, "agent_run"),
            )
        );
        assert_eq!(row_count(&database, "camp_composer_draft"), 1);

        let resolved = store
            .resolve_reply_recipient(
                &mut database,
                &camp_id,
                draft.revision,
                crate::camp_attachment::ThreadComposerReplyRecipient::Member {
                    agent_id: "agent_1".into(),
                },
            )
            .unwrap();
        let accepted = service
            .send_user_camp_draft(
                &mut database,
                &user_envelope(
                    "resolved-reply-send",
                    Some(&camp_id),
                    SendUserThreadDraftCommand {
                        draft_client: DraftClient::default(),
                        camp_id: camp_id.clone(),
                        draft_revision: resolved.revision,
                        execution: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(accepted.result.status, CommandResultStatus::Applied);
        let addressed: String = database
            .connection()
            .query_row(
                "SELECT addressed_agent_ids_json FROM camp_message WHERE id = ?1",
                [accepted.result.payload["threadMessageId"].as_str().unwrap()],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(addressed, "[\"agent_1\"]");

        database
            .connection()
            .execute(
                "UPDATE agent_profile SET profile_status = 'present' WHERE id = 'agent_2'",
                [],
            )
            .unwrap();
        let race_draft = store
            .save_body(&mut database, &camp_id, "点击后作者才失效")
            .unwrap();
        let race_draft = store
            .start_reply(&mut database, &camp_id, race_draft.revision, &parent_id)
            .unwrap();
        database
            .connection()
            .execute(
                "UPDATE agent_profile SET profile_status = 'away' WHERE id = 'agent_2'",
                [],
            )
            .unwrap();
        let race_before = row_count(&database, "camp_message");
        let race = service
            .send_user_camp_draft(
                &mut database,
                &user_envelope(
                    "reply-author-race-send",
                    Some(&camp_id),
                    SendUserThreadDraftCommand {
                        draft_client: DraftClient::default(),
                        camp_id: camp_id.clone(),
                        draft_revision: race_draft.revision,
                        execution: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(race.result.code, "mention_target_unavailable");
        assert_eq!(row_count(&database, "camp_message"), race_before);
        assert_eq!(row_count(&database, "camp_composer_draft"), 1);

        database
            .connection()
            .execute(
                "UPDATE camp_message SET tombstoned_at = '2026-08-14T12:00:00Z' WHERE id = ?1",
                [&parent_id],
            )
            .unwrap();
        let missing_parent = service
            .send_user_camp_draft(
                &mut database,
                &user_envelope(
                    "reply-parent-tombstoned-send",
                    Some(&camp_id),
                    SendUserThreadDraftCommand {
                        draft_client: DraftClient::default(),
                        camp_id: camp_id.clone(),
                        draft_revision: race_draft.revision,
                        execution: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(missing_parent.result.code, "camp_message.invalid_reply");
        assert_eq!(row_count(&database, "camp_message"), race_before);

        drop(database);
        std::fs::remove_dir_all(directory).expect("temporary database should be removable");
    }

    #[test]
    fn one_fanout_trigger_claims_independent_deliveries() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id =
            create_camp_with_members(&service, &mut database, &directory, &["agent_2", "agent_1"]);
        let plain = user_envelope(
            "message-before-run",
            Some(&camp_id),
            TestThreadMessageCommand {
                camp_id: camp_id.clone(),
                draft_revision: None,
                body: "公共前置信息".to_string(),
                prepared_attachment_ids: Vec::new(),
                address: TestThreadMessageAddress::Default,
                reply_to_camp_message_id: None,
                execution: None,
            },
        );
        service
            .send_test_camp_message(&mut database, &plain)
            .expect("prefix message should be stored");

        let fanout = user_envelope(
            "fanout-message",
            Some(&camp_id),
            TestThreadMessageCommand {
                camp_id: camp_id.clone(),
                draft_revision: None,
                body: "请分别给出方案。".to_string(),
                prepared_attachment_ids: Vec::new(),
                address: TestThreadMessageAddress::Explicit {
                    agent_ids: vec![
                        "agent_2".to_string(),
                        "agent_1".to_string(),
                        "agent_2".to_string(),
                    ],
                },
                reply_to_camp_message_id: None,
                execution: Some(ExecutionRequest {
                    task_id: None,
                    purpose: "独立分析".to_string(),
                    completion_role: "required".to_string(),
                    budget: None,
                }),
            },
        );
        let first = service
            .send_test_camp_message(&mut database, &fanout)
            .expect("fanout should be created");
        let replay = service
            .send_test_camp_message(&mut database, &fanout)
            .expect("fanout retry should replay");

        assert_eq!(first.result.status, CommandResultStatus::Accepted);
        assert!(replay.replayed);
        assert_eq!(row_count(&database, "camp_message"), 2);
        assert_eq!(row_count(&database, "camp_turn"), 0);
        assert_eq!(row_count(&database, "agent_run"), 2);
        let deliveries = database
            .connection()
            .prepare("SELECT recipient_agent_id, status FROM camp_message_delivery ORDER BY recipient_agent_id")
            .unwrap()
            .query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))
            .unwrap()
            .collect::<rusqlite::Result<Vec<_>>>()
            .unwrap();
        assert_eq!(
            deliveries,
            vec![
                ("agent_1".to_string(), "claimed".to_string()),
                ("agent_2".to_string(), "claimed".to_string()),
            ]
        );
        let materialized_messages: i64 = database
            .connection()
            .query_row(
                "SELECT COUNT(*) FROM conversation_message WHERE source_camp_message_id IS NOT NULL",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(materialized_messages, 0);
        drop(database);
        std::fs::remove_dir_all(directory).expect("temporary database should be removable");
    }

    #[test]
    fn lightweight_task_updates_submitted_fields_and_is_terminal() {
        let (mut database, directory) = test_database();
        let service = CollaborationService::default();
        let camp_id =
            create_camp_with_members(&service, &mut database, &directory, &["agent_2", "agent_1"]);
        let baseline_messages = row_count(&database, "camp_message");
        let baseline_turns = row_count(&database, "camp_turn");
        let baseline_runs = row_count(&database, "agent_run");

        let create = user_envelope(
            "create-lightweight-task",
            Some(&camp_id),
            CreateTaskCommand {
                camp_id: camp_id.clone(),
                title: "  实现轻量 Task  ".to_string(),
                description: "  不自动唤醒任何队员  ".to_string(),
                assignee_agent_id: "agent_2".to_string(),
            },
        );
        assert!(!crate::task_capability::enabled(database.connection()).unwrap());
        let refused = service.create_task(&mut database, &create).unwrap();
        assert_eq!(refused.result.code, "task.feature_disabled");
        assert_eq!(row_count(&database, "task"), 0);
        crate::task_capability::set(database.connection(), true).unwrap();
        // A rejected command is a receipt too; use a new identity for the new operation.
        let create = user_envelope("create-enabled-task", Some(&camp_id), create.payload);
        let created = service.create_task(&mut database, &create).unwrap();
        let task_id = created.result.payload["taskId"]
            .as_str()
            .unwrap()
            .to_string();
        assert_eq!(created.result.status, CommandResultStatus::Applied);
        crate::db::assert_task_capability_upgrade(&mut database);
        let projection = serde_json::to_value(
            ReadModelService
                .camp_open_projection(&mut database, &camp_id)
                .unwrap(),
        )
        .unwrap();
        assert_eq!(projection["tasksEnabled"], false);
        assert!(projection.get("tasks").is_none());
        assert!(projection["coverage"].get("tasks").is_none());
        let snapshot = serde_json::to_value(
            ReadModelService
                .camp_snapshot(&mut database, &camp_id)
                .unwrap(),
        )
        .unwrap();
        assert!(snapshot.get("tasks").is_none());
        let replay = service.create_task(&mut database, &create).unwrap();
        assert_eq!(replay.result.payload, created.result.payload);
        assert!(
            service
                .get_visible_task(&database, &camp_id, &task_id, &create.actor, None)
                .unwrap_err()
                .to_string()
                .contains("task.feature_disabled")
        );
        assert!(
            service
                .list_visible_tasks(&database, &camp_id, &create.actor, None)
                .unwrap_err()
                .to_string()
                .contains("task.feature_disabled")
        );
        let blocked_update = service
            .update_task(
                &mut database,
                &user_envelope(
                    "disabled-update",
                    Some(&camp_id),
                    UpdateTaskCommand {
                        task_id: task_id.clone(),
                        title: Some("must not change".into()),
                        ..Default::default()
                    },
                ),
            )
            .unwrap();
        assert_eq!(blocked_update.result.code, "task.feature_disabled");
        crate::task_capability::set(database.connection(), true).unwrap();
        assert_eq!(
            service
                .get_visible_task(&database, &camp_id, &task_id, &create.actor, None)
                .unwrap()
                .unwrap()
                .task
                .title,
            "实现轻量 Task"
        );

        assert_eq!(row_count(&database, "camp_message"), baseline_messages);
        assert_eq!(row_count(&database, "camp_turn"), baseline_turns);
        assert_eq!(row_count(&database, "agent_run"), baseline_runs);

        let updated = service
            .update_task(
                &mut database,
                &user_envelope(
                    "start-lightweight-task",
                    Some(&camp_id),
                    UpdateTaskCommand {
                        task_id: task_id.clone(),
                        title: None,
                        description: None,
                        status: Some(TaskStatus::InProgress),
                        assignee: TaskAssigneeUpdate::Assign {
                            agent_id: "agent_2".to_string(),
                        },
                        ..Default::default()
                    },
                ),
            )
            .expect("Task update should succeed");
        assert_eq!(updated.result.status, CommandResultStatus::Applied);
        assert!(updated.result.payload.get("version").is_none());
        assert_eq!(row_count(&database, "camp_message"), baseline_messages);
        assert_eq!(row_count(&database, "camp_turn"), baseline_turns);
        assert_eq!(row_count(&database, "agent_run"), baseline_runs);

        let unchanged = service
            .update_task(
                &mut database,
                &user_envelope(
                    "unchanged-lightweight-task",
                    Some(&camp_id),
                    UpdateTaskCommand {
                        task_id: task_id.clone(),
                        status: Some(TaskStatus::InProgress),
                        ..Default::default()
                    },
                ),
            )
            .expect("An identical projected state should be a durable no-op");
        assert_eq!(unchanged.result.code, "task.unchanged");
        assert_eq!(unchanged.result.payload["changed"], false);
        assert!(unchanged.result.payload.get("version").is_none());
        let update_events_after_noop: i64 = database
            .connection()
            .query_row(
                "SELECT COUNT(*) FROM event_log WHERE entity_type = 'task' AND entity_id = ?1 AND event_type = 'task.updated'",
                [&task_id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(update_events_after_noop, 1);

        let later = service
            .update_task(
                &mut database,
                &user_envelope(
                    "later-title-lightweight-task",
                    Some(&camp_id),
                    UpdateTaskCommand {
                        task_id: task_id.clone(),
                        title: Some("最新标题".to_string()),
                        description: None,
                        status: None,
                        assignee: TaskAssigneeUpdate::Unchanged,
                        ..Default::default()
                    },
                ),
            )
            .expect("An independent field update should commit");
        assert_eq!(later.result.status, CommandResultStatus::Applied);
        assert_eq!(later.result.payload["title"], "最新标题");

        let completed = service
            .update_task(
                &mut database,
                &user_envelope(
                    "complete-lightweight-task",
                    Some(&camp_id),
                    UpdateTaskCommand {
                        task_id: task_id.clone(),
                        title: None,
                        description: None,
                        status: Some(TaskStatus::Completed),
                        assignee: TaskAssigneeUpdate::Unchanged,
                        completion_summary: Some("任务完成".to_string()),
                        ..Default::default()
                    },
                ),
            )
            .expect("Authorized declaration should complete the Task");
        assert!(completed.result.payload.get("version").is_none());
        let (status, title, closed_at): (String, String, Option<String>) = database
            .connection()
            .query_row(
                "SELECT status, title, closed_at FROM task WHERE id = ?1",
                [&task_id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .unwrap();
        assert_eq!(status, "completed");
        assert_eq!(title, "最新标题");
        assert!(closed_at.is_some());
        assert_eq!(row_count(&database, "camp_message"), baseline_messages);
        let task_update_events: i64 = database
            .connection()
            .query_row(
                "SELECT COUNT(*) FROM event_log WHERE entity_type = 'task' AND entity_id = ?1 AND event_type = 'task.updated'",
                [&task_id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(task_update_events, 3);
        let terminal = service
            .update_task(
                &mut database,
                &user_envelope(
                    "mutate-terminal-task",
                    Some(&camp_id),
                    UpdateTaskCommand {
                        task_id: task_id.clone(),
                        title: Some("不得修改".to_string()),
                        description: None,
                        status: None,
                        assignee: TaskAssigneeUpdate::Unchanged,
                        ..Default::default()
                    },
                ),
            )
            .expect("Terminal rejection should be durable");
        assert_eq!(terminal.result.code, "task.terminal");
        for removed_table in ["task_dependency", "task_evidence_binding"] {
            let exists: i64 = database
                .connection()
                .query_row(
                    "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?1",
                    [removed_table],
                    |row| row.get(0),
                )
                .unwrap();
            assert_eq!(exists, 0);
        }
        drop(database);
        std::fs::remove_dir_all(directory).expect("temporary database should be removable");
    }

    #[test]
    fn legacy_task_requirements_are_projected_and_only_cleared_by_a_changed_description() {
        let (mut database, directory) = test_database();
        crate::task_capability::set(database.connection(), true).unwrap();
        let service = CollaborationService::default();
        let camp_id = create_camp_with_members(&service, &mut database, &directory, &["agent_2"]);
        let created = service
            .create_task(
                &mut database,
                &user_envelope(
                    "create-legacy-description-task",
                    Some(&camp_id),
                    CreateTaskCommand {
                        camp_id: camp_id.clone(),
                        title: "历史任务".to_string(),
                        description: "原始范围".to_string(),
                        assignee_agent_id: "agent_2".to_string(),
                    },
                ),
            )
            .unwrap();
        let task_id = created.result.payload["taskId"].as_str().unwrap();
        database
            .connection()
            .execute(
                "UPDATE task SET acceptance_criteria_json=?2 WHERE id=?1",
                params![task_id, r#"["第一项","  ","第二项"]"#],
            )
            .unwrap();
        let user = ActorRef::User {
            user_id: "local_user".to_string(),
        };
        let projected = service
            .get_visible_task(&database, &camp_id, task_id, &user, None)
            .unwrap()
            .unwrap();
        assert_eq!(
            projected.task.description,
            "原始范围\n\n补充要求：\n- 第一项\n- 第二项"
        );
        let serialized = serde_json::to_value(&projected).unwrap();
        assert!(serialized.get("acceptanceCriteria").is_none());

        let unrelated = service
            .update_task(
                &mut database,
                &user_envelope(
                    "update-legacy-task-title",
                    Some(&camp_id),
                    UpdateTaskCommand {
                        task_id: task_id.to_string(),
                        title: Some("历史任务（已重命名）".to_string()),
                        ..Default::default()
                    },
                ),
            )
            .unwrap();
        assert!(unrelated.result.payload.get("version").is_none());
        let preserved: String = database
            .connection()
            .query_row(
                "SELECT acceptance_criteria_json FROM task WHERE id=?1",
                [task_id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(preserved, r#"["第一项","  ","第二项"]"#);

        let public_description = projected.task.description;
        let unchanged = service
            .update_task(
                &mut database,
                &user_envelope(
                    "resubmit-synthesized-description",
                    Some(&camp_id),
                    UpdateTaskCommand {
                        task_id: task_id.to_string(),
                        description: Some(public_description),
                        ..Default::default()
                    },
                ),
            )
            .unwrap();
        assert_eq!(unchanged.result.code, "task.unchanged");
        assert!(unchanged.result.payload.get("version").is_none());

        let changed = service
            .update_task(
                &mut database,
                &user_envelope(
                    "replace-synthesized-description",
                    Some(&camp_id),
                    UpdateTaskCommand {
                        task_id: task_id.to_string(),
                        description: Some("统一后的范围与要求".to_string()),
                        ..Default::default()
                    },
                ),
            )
            .unwrap();
        assert!(changed.result.payload.get("version").is_none());
        let stored: (String, String) = database
            .connection()
            .query_row(
                "SELECT description, acceptance_criteria_json FROM task WHERE id=?1",
                [task_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(stored, ("统一后的范围与要求".to_string(), "[]".to_string()));

        drop(database);
        std::fs::remove_dir_all(directory).expect("temporary database should be removable");
    }

    #[test]
    fn task_query_filters_before_stable_cursor_pagination_without_writes() {
        let (mut database, directory) = test_database();
        crate::task_capability::set(database.connection(), true).unwrap();
        let service = CollaborationService::default();
        let camp_id =
            create_camp_with_members(&service, &mut database, &directory, &["agent_2", "agent_1"]);
        let create = |command_id: &str, assignee_agent_id: &str| {
            user_envelope(
                command_id,
                Some(&camp_id),
                CreateTaskCommand {
                    camp_id: camp_id.clone(),
                    title: command_id.to_string(),
                    description: format!("description:{command_id}"),
                    assignee_agent_id: assignee_agent_id.to_string(),
                },
            )
        };
        let first = service
            .create_task(&mut database, &create("query-unassigned", "agent_2"))
            .unwrap();
        let second = service
            .create_task(&mut database, &create("query-muwa", "agent_2"))
            .unwrap();
        let third = service
            .create_task(&mut database, &create("query-luoke", "agent_1"))
            .unwrap();
        let first_id = first.result.payload["taskId"].as_str().unwrap().to_string();
        service
            .update_task(
                &mut database,
                &user_envelope(
                    "release-query-task",
                    Some(&camp_id),
                    UpdateTaskCommand {
                        task_id: first_id.clone(),
                        assignee: TaskAssigneeUpdate::Clear,
                        ..Default::default()
                    },
                ),
            )
            .unwrap();
        let second_id = second.result.payload["taskId"].as_str().unwrap();
        let unassigned_completed = service
            .update_task(
                &mut database,
                &user_envelope(
                    "cannot-complete-unassigned-task",
                    Some(&camp_id),
                    UpdateTaskCommand {
                        task_id: first_id.clone(),
                        status: Some(TaskStatus::Completed),
                        completion_summary: Some("无人负责不可直接完成".to_string()),
                        ..Default::default()
                    },
                ),
            )
            .unwrap();
        assert_eq!(
            unassigned_completed.result.code,
            "task.invalid_projected_state"
        );
        let unassigned_state: (String, Option<String>) = database
            .connection()
            .query_row(
                "SELECT status, assignee_agent_id FROM task WHERE id = ?1",
                [&first_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(unassigned_state, ("pending".to_string(), None));
        service
            .update_task(
                &mut database,
                &user_envelope(
                    "complete-query-muwa",
                    Some(&camp_id),
                    UpdateTaskCommand {
                        task_id: second_id.to_string(),
                        title: None,
                        description: None,
                        status: Some(TaskStatus::Completed),
                        assignee: TaskAssigneeUpdate::Unchanged,
                        completion_summary: Some("查询测试完成".to_string()),
                        ..Default::default()
                    },
                ),
            )
            .unwrap();
        let user = ActorRef::User {
            user_id: "local_user".to_string(),
        };
        let event_count_before = row_count(&database, "event_log");
        let active = service
            .query_visible_tasks(&database, &camp_id, &user, None, &TaskListQuery::default())
            .unwrap();
        assert_eq!(active.tasks.len(), 2);
        assert!(
            active
                .tasks
                .iter()
                .all(|task| task.status != TaskStatus::Completed)
        );

        let all_statuses = vec![
            TaskStatus::Pending,
            TaskStatus::InProgress,
            TaskStatus::Completed,
            TaskStatus::Cancelled,
        ];
        let first_page = service
            .query_visible_tasks(
                &database,
                &camp_id,
                &user,
                None,
                &TaskListQuery {
                    statuses: Some(all_statuses.clone()),
                    limit: 1,
                    ..TaskListQuery::default()
                },
            )
            .unwrap();
        assert_eq!(first_page.tasks.len(), 1);
        assert!(first_page.truncated);
        let second_page = service
            .query_visible_tasks(
                &database,
                &camp_id,
                &user,
                None,
                &TaskListQuery {
                    statuses: Some(all_statuses),
                    limit: 2,
                    cursor: first_page.next_cursor.clone(),
                    ..TaskListQuery::default()
                },
            )
            .unwrap();
        assert_eq!(second_page.tasks.len(), 2);
        assert!(!second_page.truncated);
        assert_ne!(first_page.tasks[0].task_id, second_page.tasks[0].task_id);

        let unassigned = service
            .query_visible_tasks(
                &database,
                &camp_id,
                &user,
                None,
                &TaskListQuery {
                    assignee: TaskAssigneeFilter::Unassigned,
                    ..TaskListQuery::default()
                },
            )
            .unwrap();
        assert_eq!(unassigned.tasks.len(), 1);
        assert_eq!(
            unassigned.tasks[0].task_id,
            first.result.payload["taskId"].as_str().unwrap()
        );
        assert_eq!(unassigned.tasks[0].available_actions, ["update"]);

        let completed = service
            .get_visible_task(&database, &camp_id, second_id, &user, None)
            .unwrap()
            .unwrap();
        assert!(completed.available_actions.is_empty());

        let luoke_task = service
            .get_visible_task(
                &database,
                &camp_id,
                third.result.payload["taskId"].as_str().unwrap(),
                &user,
                None,
            )
            .unwrap()
            .unwrap();
        assert_eq!(luoke_task.available_actions, ["update"]);
        assert!(
            service
                .query_visible_tasks(
                    &database,
                    &camp_id,
                    &user,
                    None,
                    &TaskListQuery {
                        cursor: Some("not-a-cursor".to_string()),
                        ..TaskListQuery::default()
                    },
                )
                .is_err()
        );
        assert_eq!(row_count(&database, "event_log"), event_count_before);

        drop(database);
        std::fs::remove_dir_all(directory).expect("temporary database should be removable");
    }

    #[test]
    fn agent_task_updates_respect_lead_and_assignee_authority() {
        let (mut database, directory) = test_database();
        crate::task_capability::set(database.connection(), true).unwrap();
        let service = CollaborationService::default();
        let camp_id =
            create_camp_with_members(&service, &mut database, &directory, &["agent_2", "agent_1"]);
        let create_user_task = |command_id: &str, assignee_agent_id: &str| {
            user_envelope(
                command_id,
                Some(&camp_id),
                CreateTaskCommand {
                    camp_id: camp_id.clone(),
                    title: command_id.to_string(),
                    description: String::new(),
                    assignee_agent_id: assignee_agent_id.to_string(),
                },
            )
        };
        let assigned = service
            .create_task(
                &mut database,
                &create_user_task("assigned-to-muwa", "agent_2"),
            )
            .unwrap();
        let assigned_id = assigned.result.payload["taskId"]
            .as_str()
            .unwrap()
            .to_string();
        let owned = service
            .create_task(
                &mut database,
                &create_user_task("assigned-to-luoke", "agent_1"),
            )
            .unwrap();
        let owned_id = owned.result.payload["taskId"].as_str().unwrap().to_string();

        let trigger = service
            .send_test_camp_message(
                &mut database,
                &user_envelope(
                    "start-luoke-task-run",
                    Some(&camp_id),
                    TestThreadMessageCommand {
                        camp_id: camp_id.clone(),
                        draft_revision: None,
                        body: "请处理 Task".to_string(),
                        prepared_attachment_ids: Vec::new(),
                        address: TestThreadMessageAddress::Explicit {
                            agent_ids: vec!["agent_1".to_string()],
                        },
                        reply_to_camp_message_id: None,
                        execution: Some(ExecutionRequest {
                            task_id: None,
                            purpose: "验证 Task 权限".to_string(),
                            completion_role: "required".to_string(),
                            budget: None,
                        }),
                    },
                ),
            )
            .unwrap();
        let source_agent_run_id = trigger.result.payload["agentRunIds"][0]
            .as_str()
            .unwrap()
            .to_string();
        let now = chrono::Utc::now().to_rfc3339();
        database
            .connection()
            .execute(
                r#"
                UPDATE agent_run
                SET status = 'running', execution_epoch = 1,
                    execution_lease_owner = 'test-runtime',
                    execution_lease_expires_at = '2999-01-01T00:00:00Z',
                    started_at = ?2, updated_at = ?2
                WHERE id = ?1
                "#,
                params![source_agent_run_id, now],
            )
            .unwrap();
        let task_operation_messages = row_count(&database, "camp_message");
        let task_operation_runs = row_count(&database, "agent_run");
        let user_tasks = service
            .list_visible_tasks(
                &database,
                &camp_id,
                &ActorRef::User {
                    user_id: "local_user".to_string(),
                },
                None,
            )
            .unwrap();
        assert_eq!(user_tasks.len(), 2);
        let luoke_actor = ActorRef::Agent {
            agent_id: "agent_1".to_string(),
            source_agent_run_id: source_agent_run_id.clone(),
        };
        let ordinary_tasks = service
            .list_visible_tasks(&database, &camp_id, &luoke_actor, Some(1))
            .unwrap();
        assert_eq!(ordinary_tasks.len(), 2);
        assert!(
            service
                .get_visible_task(&database, &camp_id, &assigned_id, &luoke_actor, Some(1),)
                .unwrap()
                .is_some()
        );
        let ordinary_forbidden = service
            .update_task(
                &mut database,
                &agent_envelope(
                    "luoke-cannot-edit-muwa-before-lead",
                    &camp_id,
                    "agent_1",
                    &source_agent_run_id,
                    1,
                    UpdateTaskCommand {
                        task_id: assigned_id.clone(),
                        title: Some("越权".to_string()),
                        description: None,
                        status: None,
                        assignee: TaskAssigneeUpdate::Unchanged,
                        ..Default::default()
                    },
                ),
            )
            .unwrap();
        assert_eq!(ordinary_forbidden.result.code, "task.update_forbidden");
        let blocked = service
            .update_task(
                &mut database,
                &agent_envelope(
                    "luoke-blocks-owned-task",
                    &camp_id,
                    "agent_1",
                    &source_agent_run_id,
                    1,
                    UpdateTaskCommand {
                        task_id: owned_id.clone(),
                        status: Some(TaskStatus::Blocked),
                        blocked_reason: Some("等待输入".to_string()),
                        ..Default::default()
                    },
                ),
            )
            .unwrap();
        assert_eq!(blocked.result.status, CommandResultStatus::Applied);

        let agent_created = service
            .create_task(
                &mut database,
                &agent_envelope(
                    "luoke-cannot-create-before-lead",
                    &camp_id,
                    "agent_1",
                    &source_agent_run_id,
                    1,
                    CreateTaskCommand {
                        camp_id: camp_id.clone(),
                        title: "普通 Agent 不得创建".to_string(),
                        description: String::new(),
                        assignee_agent_id: "agent_1".to_string(),
                    },
                ),
            )
            .unwrap();
        assert_eq!(agent_created.result.code, "task.create_forbidden");
        let agent_created_with_invalid_input = service
            .create_task(
                &mut database,
                &agent_envelope(
                    "luoke-cannot-probe-create-state",
                    &camp_id,
                    "agent_1",
                    &source_agent_run_id,
                    1,
                    CreateTaskCommand {
                        camp_id: "camp-does-not-exist".to_string(),
                        title: String::new(),
                        assignee_agent_id: String::new(),
                        ..Default::default()
                    },
                ),
            )
            .unwrap();
        assert_eq!(
            agent_created_with_invalid_input.result.code,
            "task.create_forbidden"
        );

        database
            .connection()
            .execute(
                "UPDATE camp SET default_lead_agent_id = 'agent_1' WHERE id = ?1",
                [&camp_id],
            )
            .unwrap();
        assert_eq!(
            service
                .list_visible_tasks(&database, &camp_id, &luoke_actor, Some(1))
                .unwrap()
                .len(),
            2
        );
        let lead_update = service
            .update_task(
                &mut database,
                &agent_envelope(
                    "luoke-lead-closes-muwa",
                    &camp_id,
                    "agent_1",
                    &source_agent_run_id,
                    1,
                    UpdateTaskCommand {
                        task_id: assigned_id,
                        title: Some("Lead 已收口".to_string()),
                        description: None,
                        status: None,
                        assignee: TaskAssigneeUpdate::Unchanged,
                        ..Default::default()
                    },
                ),
            )
            .unwrap();
        assert_eq!(lead_update.result.status, CommandResultStatus::Applied);
        let task_signals = crate::notification::NotificationEpisodeService::default()
            .changes_since(&mut database, "local_user", 0, 100)
            .unwrap();
        let task_signals = task_signals
            .changes
            .iter()
            .filter_map(|c| c.heads_up_signal.as_ref())
            .filter(|s| s.semantic == crate::notification::NotificationSemantic::TaskStatusChanged)
            .collect::<Vec<_>>();
        assert_eq!(
            task_signals.len(),
            1,
            "a title edit does not duplicate the blocked transition"
        );
        assert_eq!(
            task_signals[0].action.subject.as_ref().unwrap().id,
            owned_id
        );
        assert_eq!(
            task_signals[0]
                .action
                .subject
                .as_ref()
                .unwrap()
                .status
                .as_deref(),
            Some("blocked")
        );
        assert_eq!(
            task_signals[0].action.kind,
            crate::notification::NotificationActionKind::OpenTask
        );

        let lead_created = service
            .create_task(
                &mut database,
                &agent_envelope(
                    "luoke-lead-creates-task",
                    &camp_id,
                    "agent_1",
                    &source_agent_run_id,
                    1,
                    CreateTaskCommand {
                        camp_id: camp_id.clone(),
                        title: "Lead 定义责任".to_string(),
                        description: String::new(),
                        assignee_agent_id: "agent_1".to_string(),
                    },
                ),
            )
            .unwrap();
        assert_eq!(lead_created.result.status, CommandResultStatus::Applied);
        let lead_created_id = lead_created.result.payload["taskId"]
            .as_str()
            .unwrap()
            .to_string();

        database
            .connection()
            .execute(
                "UPDATE camp SET default_lead_agent_id = 'agent_2' WHERE id = ?1",
                [&camp_id],
            )
            .unwrap();
        let ordinary_cancel = service
            .update_task(
                &mut database,
                &agent_envelope(
                    "luoke-cannot-cancel-owned-task",
                    &camp_id,
                    "agent_1",
                    &source_agent_run_id,
                    1,
                    UpdateTaskCommand {
                        task_id: owned_id,
                        status: Some(TaskStatus::Cancelled),
                        cancel_reason: Some("普通 Agent 不具有取消权限".to_string()),
                        ..Default::default()
                    },
                ),
            )
            .unwrap();
        assert_eq!(ordinary_cancel.result.code, "task.update_forbidden");
        database
            .connection()
            .execute(
                r#"
                UPDATE camp SET default_lead_agent_id = 'agent_1' WHERE id = ?1;
                "#,
                [&camp_id],
            )
            .unwrap();
        database
            .connection()
            .execute(
                r#"
                UPDATE agent_run
                SET cancel_requested_at = ?2,
                    cancel_reason_code = 'user_requested_agent_run_stop'
                WHERE id = ?1
                "#,
                params![source_agent_run_id, chrono::Utc::now().to_rfc3339()],
            )
            .unwrap();
        let fenced_update = service
            .update_task(
                &mut database,
                &agent_envelope(
                    "cancel-request-fences-lead-task-write",
                    &camp_id,
                    "agent_1",
                    &source_agent_run_id,
                    1,
                    UpdateTaskCommand {
                        task_id: lead_created_id,
                        title: Some("取消后不得继续写入".to_string()),
                        ..Default::default()
                    },
                ),
            )
            .unwrap();
        assert_eq!(
            fenced_update.result.code, "task.not_found",
            "a cancellation request immediately removes the Run's task read/write scope"
        );
        assert_eq!(
            row_count(&database, "camp_message"),
            task_operation_messages,
            "Task creation and updates do not create CampMessages"
        );
        assert_eq!(row_count(&database, "agent_run"), task_operation_runs);

        drop(database);
        std::fs::remove_dir_all(directory).expect("temporary database should be removable");
    }

    #[test]
    fn queued_run_remains_dispatchable_after_task_changes() {
        let (mut database, directory) = test_database();
        crate::task_capability::set(database.connection(), true).unwrap();
        let service = CollaborationService::default();
        let camp_id =
            create_camp_with_members(&service, &mut database, &directory, &["agent_2", "agent_1"]);
        let created = service
            .create_task(
                &mut database,
                &user_envelope(
                    "create-linked-task",
                    Some(&camp_id),
                    CreateTaskCommand {
                        camp_id: camp_id.clone(),
                        title: "一次性准入".to_string(),
                        description: "Task 后续变化不得撤销已经接受的执行".to_string(),
                        assignee_agent_id: "agent_2".to_string(),
                    },
                ),
            )
            .unwrap();
        let task_id = created.result.payload["taskId"]
            .as_str()
            .unwrap()
            .to_string();
        let queued = service
            .send_test_camp_message(
                &mut database,
                &user_envelope(
                    "queue-linked-task-run",
                    Some(&camp_id),
                    TestThreadMessageCommand {
                        camp_id: camp_id.clone(),
                        draft_revision: None,
                        body: "请按执行合同完成工作。".to_string(),
                        prepared_attachment_ids: Vec::new(),
                        address: TestThreadMessageAddress::Explicit {
                            agent_ids: vec!["agent_2".to_string()],
                        },
                        reply_to_camp_message_id: None,
                        execution: Some(ExecutionRequest {
                            task_id: Some(task_id.clone()),
                            purpose: "验证 Task grandfathering".to_string(),
                            completion_role: "required".to_string(),
                            budget: None,
                        }),
                    },
                ),
            )
            .unwrap();
        let agent_run_id = queued.result.payload["agentRunIds"][0]
            .as_str()
            .unwrap()
            .to_string();
        let admission: Option<String> = database
            .connection()
            .query_row(
                "SELECT assignee_agent_id_at_admission FROM agent_run WHERE id = ?1",
                [&agent_run_id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(admission, None);

        let reassigned = service
            .update_task(
                &mut database,
                &user_envelope(
                    "reassign-linked-task",
                    Some(&camp_id),
                    UpdateTaskCommand {
                        task_id: task_id.clone(),
                        title: Some("一次性准入（已改派）".to_string()),
                        assignee: TaskAssigneeUpdate::Assign {
                            agent_id: "agent_1".to_string(),
                        },
                        ..Default::default()
                    },
                ),
            )
            .unwrap();
        assert!(reassigned.result.payload.get("version").is_none());
        let completed = service
            .update_task(
                &mut database,
                &user_envelope(
                    "complete-linked-task",
                    Some(&camp_id),
                    UpdateTaskCommand {
                        task_id: task_id.clone(),
                        status: Some(TaskStatus::Completed),
                        completion_summary: Some("责任记录已经收口".to_string()),
                        ..Default::default()
                    },
                ),
            )
            .unwrap();
        assert_eq!(completed.result.payload["status"], "completed");

        let candidates = ExecutionRuntimeService::default()
            .list_dispatchable_agent_runs(&database, 10)
            .unwrap();
        assert!(candidates.iter().any(|candidate| {
            candidate.agent_run_id == agent_run_id
                && candidate.agent_id == "agent_2"
                && candidate.task_id.is_none()
        }));

        let frozen_after: (Option<String>, String) = database
            .connection()
            .query_row(
                "SELECT assignee_agent_id_at_admission, status FROM agent_run WHERE id = ?1",
                [&agent_run_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(frozen_after, (None, "queued".to_string()));

        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn remove_member_atomically_ends_membership_releases_tasks_and_reconciles_lead() {
        let (mut database, directory) = test_database();
        crate::task_capability::set(database.connection(), true).unwrap();
        let collaboration = CollaborationService::default();
        let camp_id = create_camp_with_members(
            &collaboration,
            &mut database,
            &directory,
            &["agent_4", "agent_2"],
        );
        let single = collaboration
            .create_camp(
                &mut database,
                &user_envelope(
                    "create-sole-member-camp",
                    None,
                    CreateThreadCommand::for_test_with_members(
                        directory.join("workspace").to_string_lossy().to_string(),
                        &["agent_4"],
                        "agent_4",
                    ),
                ),
            )
            .unwrap();
        let single_id = single.result.payload["threadId"]
            .as_str()
            .unwrap()
            .to_string();
        database
            .connection()
            .execute(
                "UPDATE agent_profile SET display_name = '研究员' WHERE id = 'agent_4'",
                [],
            )
            .unwrap();
        let created = collaboration
            .create_task(
                &mut database,
                &user_envelope(
                    "create-removal-task",
                    Some(&camp_id),
                    CreateTaskCommand {
                        camp_id: camp_id.clone(),
                        title: "成员删除时释放".to_string(),
                        description: String::new(),
                        assignee_agent_id: "agent_4".to_string(),
                    },
                ),
            )
            .unwrap();
        let task_id = created.result.payload["taskId"]
            .as_str()
            .unwrap()
            .to_string();
        let profiles = AgentProfileService::default();
        let profile = profiles.get_profile(&database, "agent_4").unwrap().unwrap();
        let preview = profiles
            .removal_preview(&database, "agent_4")
            .unwrap()
            .unwrap();
        assert!(preview.removable);
        assert_eq!(preview.display_name, "研究员");
        assert_eq!(preview.current_camp_membership_count, 2);
        assert_eq!(preview.open_assigned_task_count, Some(1));
        assert_eq!(preview.default_lead_camp_count, 2);
        assert_eq!(preview.sole_member_camp_count, 1);
        let empty_impact = preview
            .affected_threads
            .iter()
            .find(|thread| thread.thread_id == single_id)
            .unwrap();
        assert_eq!(empty_impact.remaining_member_count, 0);
        assert!(empty_impact.next_default_lead_agent_id.is_none());
        let successor = preview
            .affected_threads
            .iter()
            .find(|thread| thread.thread_id == camp_id)
            .unwrap();
        assert_eq!(successor.remaining_member_count, 1);
        assert_eq!(
            successor.next_default_lead_agent_id.as_deref(),
            Some("agent_2")
        );
        assert!(successor.next_default_lead_display_name.is_some());

        collaboration
            .send_test_camp_message(
                &mut database,
                &user_envelope(
                    "sole-member-running-work",
                    Some(&single_id),
                    TestThreadMessageCommand {
                        camp_id: single_id.clone(),
                        draft_revision: None,
                        body: "保留历史".to_string(),
                        prepared_attachment_ids: Vec::new(),
                        address: TestThreadMessageAddress::Default,
                        reply_to_camp_message_id: None,
                        execution: Some(ExecutionRequest {
                            task_id: None,
                            purpose: "移除阻止条件".to_string(),
                            completion_role: "required".to_string(),
                            budget: None,
                        }),
                    },
                ),
            )
            .unwrap();
        let blocked_preview = profiles
            .removal_preview(&database, "agent_4")
            .unwrap()
            .unwrap();
        assert!(!blocked_preview.removable);
        assert_eq!(blocked_preview.non_terminal_agent_run_count, 1);
        let blocked = profiles
            .remove_member(
                &mut database,
                &user_envelope(
                    "remove-member-still-running",
                    None,
                    RemoveMemberCommand {
                        agent_id: profile.agent_id.clone(),
                        expected_version: profile.version,
                        confirmation_name: profile.display_name.clone(),
                    },
                ),
            )
            .unwrap();
        assert_eq!(blocked.result.code, "agent_profile.non_terminal_runs");
        assert_eq!(
            profiles
                .removal_preview(&database, "agent_4")
                .unwrap()
                .unwrap()
                .current_camp_membership_count,
            2
        );
        database.connection().execute(
            "UPDATE agent_run SET status = 'succeeded', ended_at = datetime('now') WHERE camp_id = ?1",
            [&single_id],
        ).unwrap();
        database
            .connection()
            .execute(
                "UPDATE agent_profile SET profile_status = 'away' WHERE id = 'agent_4'",
                [],
            )
            .unwrap();
        let retained_while_away: (String, Option<String>) = database
            .connection()
            .query_row(
                "SELECT status, assignee_agent_id FROM task WHERE id = ?1",
                [&task_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(
            retained_while_away,
            ("pending".to_string(), Some("agent_4".to_string()))
        );

        let removed = profiles
            .remove_member(
                &mut database,
                &user_envelope(
                    "remove-member-with-membership",
                    None,
                    RemoveMemberCommand {
                        agent_id: "agent_4".to_string(),
                        expected_version: profile.version,
                        confirmation_name: profile.display_name,
                    },
                ),
            )
            .unwrap();
        assert_eq!(removed.result.code, "agent_profile.removed");
        let membership_status: String = database
            .connection()
            .query_row(
                "SELECT status FROM camp_member WHERE camp_id = ?1 AND agent_id = 'agent_4'",
                [&camp_id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(membership_status, "left");
        let released: (String, Option<String>, Option<String>) = database
            .connection()
            .query_row(
                "SELECT status, assignee_agent_id, blocked_reason FROM task WHERE id = ?1",
                [&task_id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .unwrap();
        assert_eq!(released, ("pending".to_string(), None, None));
        let lead: Option<String> = database
            .connection()
            .query_row(
                "SELECT default_lead_agent_id FROM camp WHERE id = ?1",
                [&camp_id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(lead.as_deref(), Some("agent_2"));
        let cause: String = database
            .connection()
            .query_row(
                "SELECT json_extract(payload_json, '$.cause') FROM event_log WHERE entity_type = 'task' AND entity_id = ?1 AND event_type = 'task.assignee_membership_ended'",
                [&task_id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(cause, "assignee_membership_ended");

        let empty = ReadModelService
            .camp_snapshot(&mut database, &single_id)
            .unwrap();
        assert!(empty.camp.default_lead_agent_id.is_none());
        assert_eq!(empty.camp.membership_generation, 2);
        assert!(
            empty
                .members
                .iter()
                .all(|member| member.membership_status != "active")
        );
        assert_eq!(empty.messages.len(), 1);
        assert_eq!(empty.messages[0].body, "保留历史");
        let invited = collaboration
            .add_camp_member(
                &mut database,
                &user_envelope(
                    "invite-after-global-removal",
                    Some(&single_id),
                    AddThreadMemberCommand {
                        camp_id: single_id.clone(),
                        agent_id: "agent_2".to_string(),
                        expected_membership_generation: 2,
                        capability_overrides: json!({}),
                        source: None,
                    },
                ),
            )
            .unwrap();
        assert_eq!(invited.result.code, "camp.member_added");
        let restored = ReadModelService
            .camp_snapshot(&mut database, &single_id)
            .unwrap();
        assert_eq!(
            restored.camp.default_lead_agent_id.as_deref(),
            Some("agent_2")
        );
        assert_eq!(restored.messages.len(), 1);

        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }
}

#[cfg(all(test, feature = "extended-tests"))]
#[path = "collaboration_pending_invitation_tests.rs"]
mod pending_invitation_tests;

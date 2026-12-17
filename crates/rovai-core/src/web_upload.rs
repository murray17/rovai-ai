//! Web uploads live in the Thread file directory until permanent Thread deletion.
//! Only registered paste files also qualify for unsent-draft cleanup.
use crate::{
    command::*, db::Database, draft_client::DraftClient,
    local_attachment_source::LocalAttachmentSourceRef,
};
use anyhow::{Context, Result, ensure};
use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::json;

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UploadIntent {
    #[serde(default, skip_serializing_if = "UploadTarget::is_camp")]
    pub target: UploadTarget,
    pub command_id: String,
    #[serde(rename = "threadId", alias = "campId")]
    pub camp_id: String,
    pub expected_revision: i64,
    pub display_name: String,
    pub byte_size: u64,
    pub sha256: String,
}

#[derive(Clone, Default, Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum UploadTarget {
    #[default]
    Camp,
    PastedText,
    SingleChat {
        #[serde(rename = "conversationId")]
        conversation_id: String,
    },
    SingleChatPending {
        #[serde(rename = "conversationId")]
        conversation_id: String,
        #[serde(rename = "pendingInputId")]
        pending_input_id: String,
        #[serde(rename = "editToken")]
        edit_token: String,
    },
}
impl UploadTarget {
    pub fn is_pasted_text(&self) -> bool {
        matches!(self, Self::PastedText)
    }
    pub fn is_public(&self) -> bool {
        matches!(self, Self::Camp | Self::PastedText)
    }
    fn is_camp(&self) -> bool {
        matches!(self, Self::Camp)
    }
}

pub fn snapshot(
    database: &Database,
    _data_dir: &std::path::Path,
    client: &DraftClient,
    intent: &UploadIntent,
) -> Result<serde_json::Value> {
    match &intent.target {
        UploadTarget::Camp | UploadTarget::PastedText => {
            let recorded = reconcile(database, client, intent.clone())?
                .ok_or_else(|| anyhow::anyhow!("upload receipt is missing"))?;
            let mut source = recorded.result.payload["source"].clone();
            if intent.target.is_pasted_text() {
                source["generatedBy"] = json!("long_text_paste");
            }
            Ok(source)
        }
        UploadTarget::SingleChat { conversation_id }
        | UploadTarget::SingleChatPending {
            conversation_id, ..
        } => {
            let snapshot = crate::single_chat::SingleChatService::for_client(client.clone())
                .snapshot(database, conversation_id)?;
            ensure!(
                snapshot
                    .as_ref()
                    .is_some_and(|view| view.conversation.camp_id == intent.camp_id),
                "single_chat.camp_mismatch"
            );
            Ok(serde_json::to_value(snapshot)?)
        }
    }
}

#[derive(Serialize)]
pub struct BindUpload {
    client: DraftClient,
    intent: UploadIntent,
}
impl sealed::Sealed for BindUpload {}
impl DomainCommand for BindUpload {
    const TYPE: &'static str = "camp.source_attachment.upload.bind";
    fn draft_client(&self) -> Option<&DraftClient> {
        Some(&self.client)
    }
}

fn envelope(client: &DraftClient, intent: UploadIntent) -> Result<CommandEnvelope<BindUpload>> {
    ensure!(
        !client.is_desktop(),
        "upload requires a verified Web editor"
    );
    crate::camp_id::ThreadId::parse(&intent.camp_id)?;
    uuid::Uuid::parse_str(&intent.command_id)?;
    ensure!(
        intent.sha256.len() == 64 && intent.sha256.bytes().all(|byte| byte.is_ascii_hexdigit()),
        "invalid upload digest"
    );
    Ok(CommandEnvelope {
        command_id: intent.command_id.clone(),
        actor: ActorRef::User {
            user_id: crate::current_user::CURRENT_USER_ID.into(),
        },
        camp_id: Some(intent.camp_id.clone()),
        expected_versions: Vec::new(),
        execution_epoch: None,
        payload: BindUpload {
            client: client.clone(),
            intent,
        },
    })
}

pub fn reconcile(
    database: &Database,
    client: &DraftClient,
    intent: UploadIntent,
) -> Result<Option<CommandExecution>> {
    DomainCommandGateway.replay_if_recorded(database, &envelope(client, intent)?)
}

/// The upload receipt owns a Web Composer source after public drafts moved to
/// the client. A path supplied by the browser is never an authorization source.
pub fn load_composer_source(
    database: &Database,
    client: &DraftClient,
    camp_id: &str,
    attachment_id: &str,
) -> Result<Option<LocalAttachmentSourceRef>> {
    ensure!(
        !client.is_desktop(),
        "upload requires a verified Web editor"
    );
    crate::camp_id::ThreadId::parse(camp_id)?;
    uuid::Uuid::parse_str(attachment_id)?;
    let source: Option<String> = database
        .connection()
        .query_row(
            r#"
        SELECT json_extract(receipt.result_payload_json, '$.source')
        FROM event_log AS receipt
        JOIN camp ON camp.id = receipt.camp_id AND camp.deletion_operation_id IS NULL
        WHERE receipt.event_type = 'command.result'
          AND receipt.command_id = ?1 AND receipt.camp_id = ?2
          AND receipt.command_type = 'camp.source_attachment.upload.bind'
          AND receipt.command_client_id = ?3
          AND receipt.actor_type = 'user' AND receipt.actor_id = ?4
          AND receipt.result_status = 'applied'
          AND receipt.result_code = 'attachment.upload_bound'
          AND json_type(receipt.result_payload_json, '$.source') = 'object'
        "#,
            params![
                attachment_id,
                camp_id,
                client.id(),
                crate::current_user::CURRENT_USER_ID
            ],
            |row| row.get(0),
        )
        .optional()?;
    source
        .map(|json| {
            let source: LocalAttachmentSourceRef = serde_json::from_str(&json)?;
            ensure!(source.id == attachment_id, "upload reference changed");
            Ok(source)
        })
        .transpose()
}

pub fn composer_source_view(source: &LocalAttachmentSourceRef) -> Result<serde_json::Value> {
    use crate::local_attachment_source::{
        LocalAttachmentAvailability, LocalAttachmentFailureCode, validate_source_attachment,
    };
    let availability = match validate_source_attachment(source) {
        Ok(()) => LocalAttachmentAvailability::Available,
        Err(error) => match error.code() {
            LocalAttachmentFailureCode::Missing => LocalAttachmentAvailability::Missing,
            LocalAttachmentFailureCode::Unreadable => LocalAttachmentAvailability::Unreadable,
            LocalAttachmentFailureCode::KindChanged => LocalAttachmentAvailability::KindChanged,
        },
    };
    let mut view = serde_json::to_value(source.view(availability))?;
    if availability == LocalAttachmentAvailability::Available {
        view["sourcePath"] = json!(source.source_path);
        view["byteSize"] = json!(std::fs::metadata(&source.source_path)?.len());
    }
    Ok(view)
}

pub fn bind(
    database: &mut Database,
    _data_dir: &std::path::Path,
    client: &DraftClient,
    intent: UploadIntent,
    source: LocalAttachmentSourceRef,
) -> Result<CommandExecution> {
    let envelope = envelope(client, intent)?;
    ensure!(
        source.id == envelope.payload.intent.command_id,
        "upload reference changed"
    );
    ensure!(
        source.display_name == envelope.payload.intent.display_name
            && source.observed_byte_size == Some(envelope.payload.intent.byte_size),
        "upload observation changed"
    );
    if envelope.payload.intent.target.is_pasted_text() {
        validate_pasted_path(
            database,
            &envelope.payload.intent.camp_id,
            &source.source_path,
        )?;
        ensure!(
            envelope.payload.intent.byte_size <= 25 * 1024 * 1024,
            "upload_too_large"
        );
    }
    DomainCommandGateway.execute(database, &envelope, |transaction| {
        let intent = &envelope.payload.intent;
        match &intent.target {
            UploadTarget::Camp | UploadTarget::PastedText => {
                ensure!(
                    transaction.query_row(
                        "SELECT EXISTS(SELECT 1 FROM camp WHERE id = ?1 AND deletion_operation_id IS NULL)",
                        [&intent.camp_id],
                        |row| row.get::<_, bool>(0),
                    )?,
                    "camp.not_found"
                );
            }
            UploadTarget::SingleChat { conversation_id } => {
                ensure!(transaction.query_row("SELECT EXISTS(SELECT 1 FROM conversation WHERE id=?1 AND camp_id=?2 AND kind='single_chat' AND ended_at IS NULL)", rusqlite::params![conversation_id,intent.camp_id], |r| r.get::<_, bool>(0))?, "single_chat.camp_mismatch");
                crate::single_chat::SingleChatService::for_client(client.clone()).commit_source_attachment_in_transaction(transaction, conversation_id, intent.expected_revision, source.clone())?;
            }
            UploadTarget::SingleChatPending { conversation_id, pending_input_id, edit_token } => crate::single_chat::SingleChatService::for_client(client.clone()).commit_pending_source_attachment_in_transaction(transaction, &intent.camp_id, conversation_id, pending_input_id, intent.expected_revision, edit_token, source.clone())?,
        }
        if intent.target.is_pasted_text() {
            transaction.execute("INSERT INTO web_pasted_text_attachment(attachment_id,camp_id,client_id,source_path) VALUES(?1,?2,?3,?4)", params![source.id,intent.camp_id,client.id(),source.source_path])?;
        }
        let payload = if intent.target.is_public() {
            json!({"attachmentRefId":intent.command_id, "source":source})
        } else {
            json!({"attachmentRefId":intent.command_id, "draftId":client.draft_id(&intent.camp_id), "revision":intent.expected_revision+1})
        };
        Ok(CommandHandlerResult::applied("attachment.upload_bound", payload, None))
    })
}

/// Each receive, including a replay, has its own destination. Host owns the
/// last directory and file so a dropped prepare reply cannot orphan either.
pub fn prepare(
    database: &Database,
    client: &DraftClient,
    intent: &UploadIntent,
) -> Result<Option<String>> {
    envelope(client, intent.clone())?;
    let Some(root) =
        crate::storage_layout::prepare_live_attachment_output_root(database, &intent.camp_id)?
    else {
        return Ok(None);
    };
    let id = uuid::Uuid::new_v4();
    let path = if intent.target.is_pasted_text() {
        ensure!(
            intent.byte_size <= 25 * 1024 * 1024,
            "invalid pasted text upload"
        );
        root.join(format!("{id}.txt"))
    } else {
        let (_, leaf) = crate::local_attachment_snapshot::thread_file_names(&intent.display_name)?;
        root.join(id.to_string()).join(leaf)
    };
    Ok(Some(
        path.to_str().context("Invalid upload path")?.to_owned(),
    ))
}

fn validate_pasted_path(database: &Database, camp_id: &str, path: &str) -> Result<()> {
    let root = crate::storage_layout::resolve_attachment_output_root(database, camp_id)?;
    validate_pasted_path_in_root(&root, path)
}

fn validate_pasted_path_in_root(root: &std::path::Path, path: &str) -> Result<()> {
    let path = std::path::Path::new(path);
    ensure!(
        path.parent() == Some(root)
            && path.extension().is_some_and(|s| s == "txt")
            && path
                .file_stem()
                .and_then(|s| s.to_str())
                .is_some_and(|s| uuid::Uuid::parse_str(s).is_ok()),
        "invalid generated source path"
    );
    crate::camp_attachment_view::reject_existing_symlink_components(root)?;
    Ok(())
}

pub fn is_pasted_text(
    database: &Database,
    client: &DraftClient,
    camp_id: &str,
    id: &str,
) -> Result<bool> {
    Ok(database.connection().query_row("SELECT EXISTS(SELECT 1 FROM web_pasted_text_attachment WHERE camp_id=?1 AND attachment_id=?2 AND client_id=?3)",params![camp_id,id,client.id()],|r|r.get(0))?)
}

/// The application holds its pasted-text operation guard before the database
/// lock, through this durable write and publication. Removal shares that guard,
/// but releases the database lock during unlink. Failed publication never resets
/// protection and there is no per-send association.
pub fn protect_for_send(
    database: &mut Database,
    sources: &[LocalAttachmentSourceRef],
) -> Result<()> {
    if sources.is_empty() {
        return Ok(());
    }
    let tx = database.connection_mut().transaction()?;
    for source in sources {
        tx.execute("UPDATE web_pasted_text_attachment SET entered_send_flow=1 WHERE source_path=?1 AND entered_send_flow=0",[&source.source_path])?;
    }
    tx.commit()?;
    Ok(())
}

/// Only the originating verified editor can remove its generated draft file.
/// No row means no deletion authority, even if an old upload receipt remains.
/// The caller must hold the same pasted-text operation guard used by publication.
pub async fn remove_pasted_text(
    database: &tokio::sync::Mutex<Database>,
    client: &DraftClient,
    camp_id: &str,
    id: &str,
) -> Result<&'static str> {
    ensure!(!client.is_desktop(), "verified Web editor required");
    crate::camp_id::ThreadId::parse(camp_id)?;
    uuid::Uuid::parse_str(id)?;
    let (entry, root) = {
        let database = database.lock().await;
        let entry: Option<(String, bool)> = database.connection().query_row("SELECT source_path,entered_send_flow FROM web_pasted_text_attachment WHERE camp_id=?1 AND attachment_id=?2 AND client_id=?3",params![camp_id,id,client.id()],|r|Ok((r.get(0)?,r.get(1)?))).optional()?;
        let root = crate::storage_layout::resolve_attachment_output_root(&database, camp_id)?;
        (entry, root)
    };
    let Some((path, protected)) = entry else {
        return Ok("retained");
    };
    // A pre-upgrade registration can still reference the legacy directory.
    // Release the draft only; Thread deletion owns that file.
    let retained = protected || std::path::Path::new(&path).parent() != Some(root.as_path());
    if !retained {
        validate_pasted_path_in_root(&root, &path)?;
        #[cfg(test)]
        crate::application::wait_for_pasted_text_unlink_test_barrier(id).await;
        match tokio::fs::remove_file(&path).await {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(e.into()),
        }
    }
    database.lock().await.connection().execute(
        "DELETE FROM web_pasted_text_attachment WHERE attachment_id=?1 AND client_id=?2",
        params![id, client.id()],
    )?;
    Ok(if retained { "retained" } else { "deleted" })
}

pub fn discard_pasted_text(
    database: &Database,
    client: &DraftClient,
    camp_id: &str,
    ids: &[String],
) -> Result<()> {
    ensure!(
        !client.is_desktop() && ids.len() <= 10,
        "invalid generated registration release"
    );
    for id in ids {
        // A generic discard cannot discard an unprotected file's cleanup authority.
        database.connection().execute("DELETE FROM web_pasted_text_attachment WHERE camp_id=?1 AND attachment_id=?2 AND client_id=?3 AND entered_send_flow=1",params![camp_id,id,client.id()])?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::collaboration::{CollaborationService, CreateThreadCommand};
    use std::fs;
    #[cfg(feature = "extended-tests")]
    use std::path::PathBuf;

    #[test]
    fn prepare_only_creates_a_live_thread_root_and_never_reuses_a_destination() {
        let mut database = crate::test_support::seeded_runtime_database_fast_owned();
        database.thread_files_root = database.directory().join("current/attachments");
        let workspace = database.directory().join("workspace");
        fs::create_dir(&workspace).unwrap();
        let created = CollaborationService::default()
            .create_camp(
                &mut database,
                &CommandEnvelope {
                    command_id: uuid::Uuid::new_v4().to_string(),
                    actor: ActorRef::User {
                        user_id: "test-user".into(),
                    },
                    camp_id: None,
                    expected_versions: vec![],
                    execution_epoch: None,
                    payload: CreateThreadCommand::for_test(workspace.display().to_string()),
                },
            )
            .unwrap();
        let client = DraftClient::verified_web(&"a".repeat(64)).unwrap();
        let mut intent = UploadIntent {
            target: UploadTarget::Camp,
            command_id: uuid::Uuid::new_v4().to_string(),
            camp_id: crate::camp_id::ThreadId::new().to_string(),
            expected_revision: 1,
            display_name: "a?.pdf".into(),
            byte_size: 1,
            sha256: "0".repeat(64),
        };
        assert_eq!(prepare(&database, &client, &intent).unwrap(), None);
        assert!(!database.thread_files_root.exists());
        intent.camp_id = created.result.payload["threadId"].as_str().unwrap().into();
        let root = database.thread_files_root.join(&intent.camp_id);
        let destination = |intent: &UploadIntent| {
            std::path::PathBuf::from(prepare(&database, &client, intent).unwrap().unwrap())
        };
        let first = destination(&intent);
        assert_ne!(first, destination(&intent));
        let relative = first.strip_prefix(&root).unwrap();
        assert_eq!(relative.file_name().unwrap(), "a_.pdf");
        uuid::Uuid::parse_str(relative.parent().unwrap().to_str().unwrap()).unwrap();
        intent.target = UploadTarget::PastedText;
        let pasted = destination(&intent);
        assert_eq!(pasted.parent().unwrap(), root);
        assert_eq!(pasted.extension().unwrap(), "txt");
        uuid::Uuid::parse_str(pasted.file_stem().unwrap().to_str().unwrap()).unwrap();
        assert_eq!(fs::read_dir(&root).unwrap().count(), 0);
        intent.byte_size = 25 * 1024 * 1024 + 1;
        assert!(prepare(&database, &client, &intent).is_err());
        intent.byte_size = 1;
        fs::remove_dir(&root).unwrap();
        database
            .connection()
            .execute(
                "UPDATE camp SET deletion_operation_id='deleting' WHERE id=?1",
                [&intent.camp_id],
            )
            .unwrap();
        assert_eq!(prepare(&database, &client, &intent).unwrap(), None);
        assert!(!root.exists());
        // Shadow only this connection's table to distinguish a failed query from absence.
        database
            .connection()
            .execute_batch("CREATE TEMP TABLE camp (id TEXT)")
            .unwrap();
        assert!(prepare(&database, &client, &intent).is_err());
    }

    #[cfg(feature = "extended-tests")]
    #[tokio::test]
    async fn removing_a_legacy_paste_releases_only_the_web_registration() {
        let (mut database, directory) = crate::test_support::seeded_runtime_database_fast();
        database.thread_files_root = directory.join("current/attachments");
        let workspace = directory.join("workspace");
        fs::create_dir(&workspace).unwrap();
        let created = CollaborationService::default()
            .create_camp(
                &mut database,
                &CommandEnvelope {
                    command_id: uuid::Uuid::new_v4().to_string(),
                    actor: ActorRef::User {
                        user_id: "test-user".into(),
                    },
                    camp_id: None,
                    expected_versions: vec![],
                    execution_epoch: None,
                    payload: CreateThreadCommand::for_test(workspace.display().to_string()),
                },
            )
            .unwrap();
        let camp_id = created.result.payload["threadId"].as_str().unwrap();
        let editor = crate::draft_client::resolve_editor(&database, None).unwrap();
        let client = DraftClient::verified_web(&editor.client_id).unwrap();
        let id = uuid::Uuid::new_v4().to_string();
        let legacy = PathBuf::from(
            crate::storage_layout::resolve_legacy_attachment_output_root(
                database.connection(),
                camp_id,
            )
            .unwrap(),
        );
        fs::create_dir_all(&legacy).unwrap();
        let path = legacy.join(format!("{id}.txt"));
        fs::write(&path, "unsent").unwrap();
        database.connection().execute(
            "INSERT INTO web_pasted_text_attachment(attachment_id,camp_id,client_id,source_path,entered_send_flow)
             VALUES(?1,?2,?3,?4,0)",
            params![id, camp_id, editor.client_id, path.to_str().unwrap()],
        ).unwrap();
        assert!(is_pasted_text(&database, &client, camp_id, &id).unwrap());

        let database = tokio::sync::Mutex::new(database);
        assert_eq!(
            remove_pasted_text(&database, &client, camp_id, &id)
                .await
                .unwrap(),
            "retained"
        );
        let database = database.into_inner();
        assert!(!is_pasted_text(&database, &client, camp_id, &id).unwrap());
        assert_eq!(fs::read(&path).unwrap(), b"unsent");
        assert!(!database.thread_files_root.exists());
        drop(database);
        fs::remove_dir_all(directory).unwrap();
    }
}

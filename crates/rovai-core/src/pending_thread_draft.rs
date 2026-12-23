//! Retention of client-local unsent input. Core stores presence, never draft content.
use anyhow::{Result, ensure};
use rusqlite::{OptionalExtension, params};
use serde::Deserialize;

use crate::{camp_id::ThreadId, db::Database, draft_client::DraftClient};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SetPendingDraftPresence {
    pub thread_id: ThreadId,
    pub present: bool,
}

/// Called only by the authenticated User transport, with its verified editor identity.
/// Callers save their local snapshot before setting presence and serialize edits.
pub fn set_presence(
    database: &mut Database,
    client: &DraftClient,
    input: &SetPendingDraftPresence,
) -> Result<bool> {
    let tx = database.connection_mut().transaction()?;
    let state: Option<String> = tx
        .query_row(
            "SELECT activation_state FROM camp WHERE id=?1 AND deletion_operation_id IS NULL",
            [&input.thread_id],
            |row| row.get(0),
        )
        .optional()?;
    ensure!(
        state.as_deref() == Some("pending"),
        "camp.pending_draft_unavailable"
    );
    let changed = if input.present {
        tx.execute(
            "INSERT OR IGNORE INTO pending_camp_draft_presence(camp_id, client_id) VALUES (?1, ?2)",
            params![input.thread_id, client.id()],
        )?
    } else {
        tx.execute(
            "DELETE FROM pending_camp_draft_presence WHERE camp_id=?1 AND client_id=?2",
            params![input.thread_id, client.id()],
        )?
    };
    tx.commit()?;
    Ok(changed != 0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        collaboration::{
            CollaborationService, ConfigurePendingThread, CreateThreadCommand,
            DiscardPendingThreadCommand, ThreadActivationState,
        },
        command::{ActorRef, CommandEnvelope},
        read_model::ReadModelService,
    };

    fn envelope<T>(id: &str, camp: Option<&str>, payload: T) -> CommandEnvelope<T> {
        CommandEnvelope {
            command_id: id.into(),
            actor: ActorRef::User {
                user_id: "local_user".into(),
            },
            camp_id: camp.map(str::to_owned),
            expected_versions: vec![],
            execution_epoch: None,
            payload,
        }
    }

    // Regression owner: client-local drafts retain identity across database reopen,
    // remain private in navigation, and prevent both cleanup paths. Legacy Core
    // Composer tests cannot cover this marker because they write draft content to SQL.
    #[test]
    fn pending_draft_presence_survives_restart_and_fences_cleanup_until_clear_or_activation() {
        let (mut database, directory) = crate::test_support::seeded_runtime_database();
        let service = CollaborationService::default();
        let desktop = DraftClient::default();
        let web = DraftClient::verified_web(&"a".repeat(64)).unwrap();
        let mut ids = vec![];
        let workspace_path = directory.join("workspace").to_string_lossy().into_owned();
        for index in 0..5 {
            let mut command = CreateThreadCommand::for_test(workspace_path.clone());
            command.activation_state = ThreadActivationState::Pending;
            let created = service
                .create_camp(
                    &mut database,
                    &envelope(&format!("create-{index}"), None, command),
                )
                .unwrap();
            ids.push(
                ThreadId::parse(created.result.payload["threadId"].as_str().unwrap()).unwrap(),
            );
        }
        let new_project = directory.join("new-project");
        std::fs::create_dir(&new_project).unwrap();
        let project_path = new_project.to_string_lossy().into_owned();
        for (index, thread_id) in ids.iter().enumerate().skip(2) {
            let configured = service
                .configure_pending_thread(
                    &mut database,
                    &envelope(
                        &format!("configure-project-{index}"),
                        Some(thread_id.as_str()),
                        ConfigurePendingThread {
                            thread_id: thread_id.clone(),
                            expected_version: 1,
                            workspace_only: true,
                            configuration: CreateThreadCommand::for_test(project_path.clone()),
                        },
                    ),
                )
                .unwrap();
            assert_eq!(configured.result.code, "camp.pending_configured");
            assert_eq!(configured.result.payload["version"], 2);
            assert_eq!(configured.result.payload["projectPath"], project_path);
        }
        let discarded = service
            .discard_pending_camp(
                &mut database,
                &envelope(
                    "discard-retargeted-empty",
                    Some(ids[3].as_str()),
                    DiscardPendingThreadCommand {
                        camp_id: ids[3].to_string(),
                    },
                ),
            )
            .unwrap();
        assert_eq!(discarded.result.code, "camp.pending_discarded");
        assert!(
            !database
                .connection()
                .query_row(
                    "SELECT EXISTS (SELECT 1 FROM camp WHERE id = ?1)",
                    [&ids[3]],
                    |row| row.get::<_, bool>(0),
                )
                .unwrap()
        );
        let presence = |index: usize, present| SetPendingDraftPresence {
            thread_id: ids[index].clone(),
            present,
        };
        assert!(
            ReadModelService
                .navigation_snapshot(&mut database)
                .unwrap()
                .projects
                .is_empty()
        );
        for index in 0..2 {
            assert!(set_presence(&mut database, &desktop, &presence(index, true)).unwrap());
            assert!(!set_presence(&mut database, &desktop, &presence(index, true)).unwrap());
        }
        // Existing drafts stay out of listings and remain discoverable by ID on their editor.
        assert!(
            ReadModelService
                .navigation_snapshot(&mut database)
                .unwrap()
                .projects
                .is_empty()
        );
        let group = ReadModelService
            .navigation_group_camps_for_client(&mut database, Some(&workspace_path), 0, 5, &desktop)
            .unwrap();
        assert_eq!(group.total_count, 0);
        assert!(group.camps.is_empty());
        let saved_ids: Vec<_> = ids[..2].iter().map(ToString::to_string).collect();
        assert!(
            ReadModelService
                .navigation_camps(&mut database, &saved_ids, &web)
                .unwrap()
                .camps
                .is_empty()
        );
        // A pending Thread with a persisted event must also survive both cleanup paths.
        crate::test_support::seed_unrelated_events(&database);
        database.connection().execute(
            "INSERT INTO event_log(camp_id,event_type,payload_json,created_at) VALUES(?1,'test.event','{}','2026-01-01')",
            [&ids[4]],
        ).unwrap();
        database
            .connection()
            .progress_handler(4_000, Some(|| true))
            .unwrap();
        let rejected = service
            .discard_pending_camp(
                &mut database,
                &envelope(
                    "discard-saved",
                    Some(ids[0].as_str()),
                    DiscardPendingThreadCommand {
                        camp_id: ids[0].to_string(),
                    },
                ),
            )
            .unwrap();
        database
            .connection()
            .progress_handler(0, None::<fn() -> bool>)
            .unwrap();
        assert_eq!(rejected.result.code, "camp.pending_not_empty");
        drop(database);
        let mut database = Database::open(&directory).unwrap();
        let candidates = service
            .snapshot_pending_camps_for_startup_cleanup(&database, &chrono::Utc::now().to_rfc3339())
            .unwrap();
        assert_eq!(
            service
                .discard_empty_pending_camps_on_startup(&mut database, &candidates)
                .unwrap(),
            vec![ids[2].to_string()]
        );
        let recovered = ReadModelService
            .navigation_camps(&mut database, &saved_ids, &desktop)
            .unwrap();
        assert_eq!(recovered.camps.len(), 2);
        assert!(
            saved_ids
                .iter()
                .all(|id| recovered.camps.iter().any(|row| &row.id == id))
        );
        // Failed/rolled-back activation must not consume retention.
        let tx = database.connection_mut().transaction().unwrap();
        tx.execute(
            "UPDATE camp SET activation_state='active' WHERE id=?1",
            [&ids[0]],
        )
        .unwrap();
        tx.rollback().unwrap();
        assert!(!set_presence(&mut database, &desktop, &presence(0, true)).unwrap());
        database
            .connection()
            .execute(
                "UPDATE camp SET activation_state='active' WHERE id=?1",
                [&ids[0]],
            )
            .unwrap();
        assert!(set_presence(&mut database, &desktop, &presence(0, true)).is_err());
        assert_eq!(
            database
                .connection()
                .query_row(
                    "SELECT count(*) FROM pending_camp_draft_presence WHERE camp_id=?1",
                    [&ids[0]],
                    |r| r.get::<_, i64>(0)
                )
                .unwrap(),
            0
        );
        // Clearing one editor never discards another editor's retained input.
        set_presence(&mut database, &web, &presence(1, true)).unwrap();
        set_presence(&mut database, &desktop, &presence(1, false)).unwrap();
        database
            .connection()
            .progress_handler(4_000, Some(|| true))
            .unwrap();
        assert!(
            service
                .discard_empty_pending_camps_on_startup(&mut database, &candidates)
                .unwrap()
                .is_empty()
        );
        database
            .connection()
            .progress_handler(0, None::<fn() -> bool>)
            .unwrap();
        set_presence(&mut database, &web, &presence(1, false)).unwrap();
        assert_eq!(
            service
                .discard_empty_pending_camps_on_startup(&mut database, &candidates)
                .unwrap(),
            vec![ids[1].to_string()]
        );
        assert!(set_presence(&mut database, &desktop, &presence(1, true)).is_err());
        drop(database);
        std::fs::remove_dir_all(directory).unwrap();
    }
}

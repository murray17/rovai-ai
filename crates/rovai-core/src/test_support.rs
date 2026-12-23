use crate::{
    agent_profile::configure_test_runtime,
    db::{Database, TestDatabaseOpenMode},
};
use std::{
    ops::{Deref, DerefMut},
    path::{Path, PathBuf},
    sync::OnceLock,
};
use uuid::Uuid;

// libtest names the test thread with its full filter. Re-enter that same
// test for the child role without a second no-op test or a copied name.
pub(crate) fn current_test_process() -> std::process::Command {
    let thread = std::thread::current();
    let filter = thread.name().expect("named Rust test thread");
    let mut child = std::process::Command::new(std::env::current_exe().unwrap());
    child.args(["--exact", filter, "--nocapture"]);
    child
}

#[cfg(windows)]
pub(crate) const WINDOWS_PROCESS_ARGS: [&str; 3] = [
    "--exact",
    "managed_process::tests::windows_job_contains_an_immediate_grandchild_after_leader_exit",
    "--nocapture",
];

#[cfg(windows)]
pub(crate) fn windows_process_script() -> String {
    format!(
        "@echo off\r\n\"%ROVAI_TEST_EXE%\" {}\r\n",
        WINDOWS_PROCESS_ARGS.join(" ")
    )
}

pub(crate) fn test_git_binary() -> PathBuf {
    // Parallel Runtime tests replace the process-wide active command path.
    // These Git fixtures need a stable host utility independent of that state.
    #[cfg(unix)]
    for path in [
        "/usr/bin/git",
        "/opt/homebrew/bin/git",
        "/usr/local/bin/git",
    ] {
        let candidate = PathBuf::from(path);
        if candidate.is_file() {
            return candidate;
        }
    }
    crate::runtime_discovery::resolve_active_command_path("git")
        .expect("Git is required for Mission fixture tests")
}

/// A scan of unrelated events exceeds the 4,000 instruction budget in the cleanup tests.
pub(crate) fn seed_unrelated_events(database: &Database) {
    database
        .connection()
        .execute_batch(
            "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<2048)
         INSERT INTO event_log(camp_id,event_type,payload_json,created_at)
         SELECT 'other','test.event','{}','2026-01-01' FROM n;",
        )
        .unwrap();
}

pub(crate) fn assert_production_database_configuration(database: &Database) {
    let connection = database.connection();
    let journal_mode: String = connection
        .query_row("PRAGMA journal_mode", [], |row| row.get(0))
        .unwrap();
    let synchronous: i64 = connection
        .query_row("PRAGMA synchronous", [], |row| row.get(0))
        .unwrap();
    let foreign_keys: bool = connection
        .query_row("PRAGMA foreign_keys", [], |row| row.get(0))
        .unwrap();
    assert_eq!(
        journal_mode, "wal",
        "every production open must configure WAL"
    );
    assert_eq!(
        synchronous, 1,
        "every production open must configure NORMAL sync"
    );
    assert!(
        foreign_keys,
        "every production open must enforce foreign keys"
    );
}

// Domain projection tests supply the workspace owner's result explicitly; real Git
// preparation and its races are covered by the application Mission owner tests.
pub(crate) fn claim_mission_batches_with_fixture_workspaces(
    database: &mut Database,
) -> Vec<String> {
    use crate::delivery_queue::{
        capture_prepared_batch_workspace, waiting_mission_batch_workspaces,
    };
    use crate::runtime::AgentRunWorkspace;
    use rusqlite::OptionalExtension;
    let mut prepared = crate::delivery_queue::BatchWorkspaces::new();
    for (camp_id, project_path) in waiting_mission_batch_workspaces(database, &[]).unwrap() {
        let ready = database.connection().query_row(
            "SELECT working_directory,branch FROM mission_workspace WHERE camp_id=?1 AND state='ready' ORDER BY created_at,id LIMIT 1",
            [&camp_id], |row| Ok((row.get::<_,String>(0)?,row.get::<_,String>(1)?)),
        ).optional().unwrap();
        let (workspace, fact) = match ready {
            Some((root, branch)) => (
                AgentRunWorkspace {
                    execution_root: root.clone(),
                    access: "write".into(),
                    isolation: "git_worktree".into(),
                },
                serde_json::json!({"workingDirectory":root,"branch":branch}),
            ),
            None => (
                AgentRunWorkspace::runtime_managed_path(project_path.clone()),
                serde_json::json!({"workingDirectory":project_path}),
            ),
        };
        let result = capture_prepared_batch_workspace(database, &camp_id, workspace, fact).unwrap();
        prepared.insert(camp_id, Ok(result));
    }
    crate::delivery_queue::claim_waiting_delivery_batches_with_workspaces(
        database,
        100,
        &prepared,
        &[],
    )
    .unwrap()
}

pub(crate) struct OwnedTestDatabase {
    database: Option<Database>,
    directory: PathBuf,
}

impl OwnedTestDatabase {
    fn new(database: Database, directory: PathBuf) -> Self {
        Self {
            database: Some(database),
            directory,
        }
    }

    pub(crate) fn directory(&self) -> &Path {
        &self.directory
    }

    pub(crate) fn close(&mut self) {
        drop(self.database.take());
    }

    pub(crate) fn reopen_production(&mut self) -> anyhow::Result<&mut Database> {
        self.close();
        self.database = Some(Database::open(&self.directory)?);
        Ok(self
            .database
            .as_mut()
            .expect("production database should be open"))
    }
}

impl Deref for OwnedTestDatabase {
    type Target = Database;

    fn deref(&self) -> &Self::Target {
        self.database
            .as_ref()
            .expect("owned test database is closed")
    }
}

impl DerefMut for OwnedTestDatabase {
    fn deref_mut(&mut self) -> &mut Self::Target {
        self.database
            .as_mut()
            .expect("owned test database is closed")
    }
}

impl Drop for OwnedTestDatabase {
    fn drop(&mut self) {
        self.close();
        // Attachment views seal their parent directories after publication.
        // Use the attachment remover for those trees. Ordinary test symlinks
        // are removed by remove_dir_all without following their targets.
        if let Err(error) = std::fs::remove_dir_all(&self.directory)
            && error.kind() == std::io::ErrorKind::PermissionDenied
        {
            let _ = crate::local_attachment_snapshot::remove_attachment_directory(&self.directory);
        }
    }
}

fn unique_directory(kind: &str) -> PathBuf {
    std::fs::canonicalize(std::env::temp_dir())
        .expect("test temp directory should resolve")
        .join(format!("rovai-{kind}-{}", Uuid::new_v4()))
}

// Cache only the closed SQLite image. A static PathBuf would leave a database
// behind on every test process exit, since Rust does not drop statics.
fn fresh_template() -> &'static [u8] {
    static TEMPLATE: OnceLock<Vec<u8>> = OnceLock::new();
    TEMPLATE.get_or_init(|| {
        build_template("fresh-template", |path| {
            let database = Database::open(path).unwrap();
            assert!(matches!(
                crate::db::classify_database_contract(database.connection()).unwrap(),
                crate::db::DatabaseContractClassification::Current(_)
            ));
            database
        })
    })
}

fn seeded_template() -> &'static [u8] {
    static TEMPLATE: OnceLock<Vec<u8>> = OnceLock::new();
    TEMPLATE.get_or_init(|| {
        build_template("seeded-template", |path| {
            let database = fresh_schema_database_fast_at(path);
            configure_test_runtime(&database, &["agent_1", "agent_2", "agent_3"]);
            database
        })
    })
}

fn build_template(kind: &str, create: impl FnOnce(&Path) -> Database) -> Vec<u8> {
    let directory = unique_directory(kind);
    let mut database = OwnedTestDatabase::new(create(&directory), directory);
    database
        .connection()
        .execute_batch("PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE; VACUUM;")
        .expect("test database template should checkpoint");
    let integrity: String = database
        .connection()
        .query_row("PRAGMA integrity_check", [], |row| row.get(0))
        .expect("test database template integrity should be readable");
    assert_eq!(integrity, "ok", "test database template must be valid");
    let foreign_key_violations: i64 = database
        .connection()
        .query_row("SELECT COUNT(*) FROM pragma_foreign_key_check", [], |row| {
            row.get(0)
        })
        .expect("test database template foreign keys should be readable");
    assert_eq!(
        foreign_key_violations, 0,
        "test database template must satisfy foreign keys"
    );
    database.close();
    std::fs::read(database.directory().join("rovai.sqlite"))
        .expect("read checkpointed test database")
}

fn clone_template(template: &[u8], kind: &str, mode: TestDatabaseOpenMode) -> (Database, PathBuf) {
    let directory = unique_directory(kind);
    let database = clone_template_to(template, &directory, mode);
    (database, directory)
}

fn clone_template_owned(
    template: &[u8],
    kind: &str,
    mode: TestDatabaseOpenMode,
) -> OwnedTestDatabase {
    let (database, directory) = clone_template(template, kind, mode);
    OwnedTestDatabase::new(database, directory)
}

fn copy_template_to(template: &[u8], directory: &Path) {
    std::fs::create_dir_all(directory).expect("test database clone directory should exist");
    // Camp Attachment View receipts bind the physical Runtime Files Root identity.
    // Materialize that root before opening the cloned connection so tests never
    // freeze the synthetic "unmaterialized" identity and then change it later.
    crate::platform::private_storage::prepare_private_directory(&directory.join("runtime-files"))
        .expect("test Runtime Files Root should be private before database open");
    std::fs::write(directory.join("rovai.sqlite"), template)
        .expect("test database template should copy");
}

#[cfg(feature = "slow-tests")]
pub(crate) fn prepare_runtime_test_database(directory: &Path) {
    if !directory.join("rovai.sqlite").exists() && !directory.join("lumen.sqlite").exists() {
        copy_template_to(fresh_template(), directory);
    }
}

#[cfg(feature = "extended-tests")]
pub(crate) fn upgrade_source_0_5_0_at(directory: &Path) -> Database {
    static TEMPLATE: OnceLock<Vec<u8>> = OnceLock::new();
    let template = TEMPLATE.get_or_init(|| {
        build_template("migration-template", |path| {
            let database = fresh_schema_database_fast_at(path);
            crate::db::downgrade_to_0_5_0(database.connection());
            database
        })
    });
    clone_template_to(template, directory, TestDatabaseOpenMode::FastIsolated)
}

fn clone_template_to(template: &[u8], directory: &Path, mode: TestDatabaseOpenMode) -> Database {
    copy_template_to(template, directory);
    Database::open_test_snapshot(directory, mode).expect("cloned test database should fast open")
}

#[cfg(feature = "slow-tests")]
pub(crate) fn fresh_schema_database() -> (Database, PathBuf) {
    clone_template(
        fresh_template(),
        "fresh-clone",
        TestDatabaseOpenMode::ProductionLike,
    )
}

#[cfg(feature = "slow-tests")]
pub(crate) fn fresh_schema_database_fast() -> (Database, PathBuf) {
    clone_template(
        fresh_template(),
        "fresh-fast-clone",
        TestDatabaseOpenMode::FastIsolated,
    )
}

#[cfg(feature = "extended-tests")]
pub(crate) fn fresh_schema_database_fast_owned() -> OwnedTestDatabase {
    clone_template_owned(
        fresh_template(),
        "fresh-fast-owned-clone",
        TestDatabaseOpenMode::FastIsolated,
    )
}

pub(crate) fn seeded_runtime_database() -> (Database, PathBuf) {
    clone_template(
        seeded_template(),
        "seeded-clone",
        TestDatabaseOpenMode::ProductionLike,
    )
}

pub(crate) fn seeded_runtime_database_owned() -> OwnedTestDatabase {
    clone_template_owned(
        seeded_template(),
        "seeded-owned-clone",
        TestDatabaseOpenMode::ProductionLike,
    )
}

pub(crate) fn seeded_runtime_database_fast() -> (Database, PathBuf) {
    clone_template(
        seeded_template(),
        "seeded-fast-clone",
        TestDatabaseOpenMode::FastIsolated,
    )
}

pub(crate) fn seeded_runtime_database_fast_owned() -> OwnedTestDatabase {
    clone_template_owned(
        seeded_template(),
        "seeded-fast-owned-clone",
        TestDatabaseOpenMode::FastIsolated,
    )
}

pub(crate) fn fresh_schema_database_at(directory: &Path) -> Database {
    clone_template_to(
        fresh_template(),
        directory,
        TestDatabaseOpenMode::ProductionLike,
    )
}

pub(crate) fn fresh_schema_database_fast_at(directory: &Path) -> Database {
    clone_template_to(
        fresh_template(),
        directory,
        TestDatabaseOpenMode::FastIsolated,
    )
}

#[cfg(feature = "slow-tests")]
mod slow_tests {
    use super::*;

    #[test]
    fn cloned_databases_are_parallel_isolated_and_leave_the_template_clean() {
        let workers = (0..2)
            .map(|worker| {
                std::thread::spawn(move || {
                    let database = fresh_schema_database_fast_owned();
                    database
                        .connection()
                        .execute_batch(
                            "CREATE TABLE clone_isolation(value INTEGER NOT NULL);\
                             INSERT INTO clone_isolation(value) VALUES (1);",
                        )
                        .unwrap();
                    let count: i64 = database
                        .connection()
                        .query_row("SELECT COUNT(*) FROM clone_isolation", [], |row| row.get(0))
                        .unwrap();
                    assert_eq!(count, 1, "worker {worker} should see only its own row");
                    let directory = database.directory().to_path_buf();
                    drop(database);
                    assert!(!directory.exists());
                })
            })
            .collect::<Vec<_>>();
        for worker in workers {
            worker.join().unwrap();
        }

        let fresh = fresh_schema_database_fast_owned();
        let leaked: i64 = fresh.connection()
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'clone_isolation'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(leaked, 0);
    }
}

/// Absolute synthetic path for fixtures that do not access the filesystem.
pub(crate) fn absolute_test_path(path: &str) -> String {
    assert!(path.starts_with('/'));
    if cfg!(windows) {
        format!("C:{path}")
    } else {
        path.to_owned()
    }
}

// Shared input fixture for accepted-input recovery and intercepted-action owners.
#[cfg(feature = "extended-tests")]
pub(crate) fn insert_test_runtime_input(
    database: &Database,
    agent_run_id: &str,
    execution_epoch: i64,
    status: &str,
) {
    use rusqlite::OptionalExtension;
    let now = chrono::Utc::now().to_rfc3339();
    // Recovery owners intentionally use an orphaned synthetic Manifest ID, as
    // they did before source fencing existed. Manifest admission is covered by
    // context/delivery tests; restore its exact trigger before exercising recovery.
    let source_guard: Option<String> = database.connection().query_row(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='runtime_input_source_insert'",
        [], |row| row.get(0),
    ).optional().unwrap();
    if source_guard.is_some() {
        database
            .connection()
            .execute_batch("DROP TRIGGER runtime_input_source_insert;")
            .unwrap();
    }
    database
        .connection()
        .execute_batch("PRAGMA foreign_keys = OFF;")
        .unwrap();
    database
        .connection()
        .execute(
            r#"
            INSERT INTO runtime_input_delivery(
                id, agent_run_id, execution_epoch, context_manifest_id,
                native_binding_id, native_binding_generation,
                boundary_camp_message_sequence, dynamic_payload_digest,
                status, native_input_id, prepared_at, accepted_at,
                resolved_at, updated_at,
                runtime_attachment_auth_receipt_version,
                runtime_attachment_auth_receipt_json,
                runtime_attachment_auth_receipt_digest,
                runtime_request_digest
            ) VALUES (
                ?1, ?2, ?3, ?4, ?5, 1, 1, ?6, ?7, ?8, ?9, ?10, ?10, ?9,
                1, '{"schemaVersion":1}', 'sha256:test-auth', 'sha256:test-request'
            )
            "#,
            rusqlite::params![
                format!("test-input-{agent_run_id}-{execution_epoch}"),
                agent_run_id,
                execution_epoch,
                format!("test-manifest-{agent_run_id}-{execution_epoch}"),
                format!("test-binding-{agent_run_id}-{execution_epoch}"),
                format!("sha256:{agent_run_id}:{execution_epoch}"),
                status,
                (status == "accepted")
                    .then(|| format!("native-input-{agent_run_id}-{execution_epoch}")),
                now,
                (status == "accepted").then_some(now.as_str()),
            ],
        )
        .unwrap();
    if let Some(source_guard) = source_guard {
        database.connection().execute_batch(&source_guard).unwrap();
    }
    database
        .connection()
        .execute_batch("PRAGMA foreign_keys = ON;")
        .unwrap();
}

#[cfg(feature = "extended-tests")]
pub(crate) fn sqlite_query_plan(
    c: &rusqlite::Connection,
    sql: &str,
    values: &[&dyn rusqlite::ToSql],
) -> serde_json::Value {
    use serde_json::{Value, json};
    let eqp: Vec<String> = c
        .prepare(&format!("EXPLAIN QUERY PLAN {sql}"))
        .unwrap()
        .query_map(values, |r| r.get(3))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    // A query plan alone does not show which columns the VM reads.
    let vm: Vec<Value> = c
        .prepare(&format!("EXPLAIN {sql}"))
        .unwrap()
        .query_map(values, |r| {
            Ok(json!([
                r.get::<_, String>(1)?,
                r.get::<_, i64>(2)?,
                r.get::<_, i64>(3)?,
                r.get::<_, i64>(4)?,
                r.get::<_, Option<String>>(5)?
            ]))
        })
        .unwrap()
        .collect::<rusqlite::Result<Vec<Value>>>()
        .unwrap()
        .into_iter()
        .filter(|op| {
            matches!(
                op[0].as_str(),
                Some(
                    "Column"
                        | "OpenRead"
                        | "OpenEphemeral"
                        | "SorterOpen"
                        | "SorterInsert"
                        | "DeferredSeek"
                )
            )
        })
        .collect();
    json!({"queryPlan":eqp,"readOpcodes":vm})
}

// Keep real pipe I/O and process cleanup on the wall clock. Advance only once the
// mock CLI has received the request and the ACP deadline has already been set.
#[cfg(all(unix, feature = "extended-tests"))]
pub(crate) async fn advance_acp_deadline(marker: PathBuf) {
    use std::time::Duration;
    tokio::time::timeout(Duration::from_secs(10), async {
        while !marker.exists() {
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    })
    .await
    .expect("mock CLI did not receive the timed request");
    tokio::time::pause();
    tokio::time::advance(Duration::from_secs(30)).await;
    tokio::time::resume();
}

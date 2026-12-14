use std::{
    fs::File,
    io::{self, Read},
    path::{Component, Path, PathBuf},
    time::Duration,
};

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{
    core_data_dir_lock::CoreDataDirLease,
    database_admission::{
        AUTHORITY_MIGRATION_MANIFEST_FILE, AdmissionAssessment, AuthorityArtifactIdentityToken,
        AuthorityArtifactKind, AuthorityBlock, AuthorityNamespace, AuthorityPathError,
        DatabaseAdmission, MigrationAuthorityOpen, MigrationOperation,
        observe_authority_identity_token,
    },
    db::{Database, DatabaseMigrationError, DatabaseOpenError},
    platform::private_storage::create_data_new_file,
};

const MIGRATION_BACKUP_ROOT: &str = ".rovai-authority-migration-backups";
const MANIFEST_MAX_BYTES: u64 = 128 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum AuthorityMigrationPhase {
    RecoveringInterruptedSwitch,
    OpeningAuthority,
    Migrating { version: u32 },
    Reassessing,
    Completed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthorityMigrationProgress {
    pub phase: AuthorityMigrationPhase,
    pub copied_pages: Option<i32>,
    pub total_pages: Option<i32>,
}

pub struct AuthorityMigrationRunner;

impl AuthorityMigrationRunner {
    pub fn run(
        ticket: MigrationAuthorityOpen<'_>,
        runtime_camp_files_root: &Path,
        runtime_camp_files_root_identity_digest: &str,
    ) -> Result<Database, DatabaseMigrationError> {
        Self::run_with_progress(
            ticket,
            runtime_camp_files_root,
            runtime_camp_files_root_identity_digest,
            |_| {},
        )
    }

    pub fn run_with_progress(
        ticket: MigrationAuthorityOpen<'_>,
        runtime_camp_files_root: &Path,
        runtime_camp_files_root_identity_digest: &str,
        mut progress: impl FnMut(AuthorityMigrationProgress),
    ) -> Result<Database, DatabaseMigrationError> {
        match ticket.state {
            MigrationOperation::Interrupted { lease, manifest } => {
                progress(phase(AuthorityMigrationPhase::RecoveringInterruptedSwitch));
                recover_interrupted_switch(lease, &manifest)?;
                progress(phase(AuthorityMigrationPhase::Reassessing));
                continue_after_reassessment(
                    lease,
                    runtime_camp_files_root,
                    runtime_camp_files_root_identity_digest,
                    &mut progress,
                )
            }
            open @ MigrationOperation::Upgrade { .. } => {
                progress(phase(AuthorityMigrationPhase::OpeningAuthority));
                let source = match &open {
                    MigrationOperation::Upgrade {
                        source_contract, ..
                    } => source_contract.contract_version.clone(),
                    _ => unreachable!(),
                };
                let database = Database::migrate_admitted_authority(
                    MigrationAuthorityOpen { state: open },
                    runtime_camp_files_root,
                    runtime_camp_files_root_identity_digest,
                    &mut |version, elapsed| {
                        trace_startup_stage(
                            &format!("migration_{version}"),
                            elapsed,
                            Some(&source),
                        );
                        progress(phase(AuthorityMigrationPhase::Migrating { version }));
                    },
                )?;
                progress(phase(AuthorityMigrationPhase::Completed));
                Ok(database)
            }
        }
    }
}

// Only an interrupted historical copy/switch needs to select/open again.
fn continue_after_reassessment(
    lease: &CoreDataDirLease,
    runtime_camp_files_root: &Path,
    runtime_camp_files_root_identity_digest: &str,
    progress: &mut dyn FnMut(AuthorityMigrationProgress),
) -> Result<Database, DatabaseMigrationError> {
    match DatabaseAdmission::assess(lease).map_err(DatabaseMigrationError::from_admission)? {
        AdmissionAssessment::AdmittedExisting(open) => {
            Database::open_admitted_with_runtime_camp_files_root(
                *open,
                runtime_camp_files_root,
                runtime_camp_files_root_identity_digest,
            )
            .map_err(DatabaseMigrationError::from_open)
        }
        AdmissionAssessment::RequiresMigration(open) => {
            AuthorityMigrationRunner::run_with_progress(
                *open,
                runtime_camp_files_root,
                runtime_camp_files_root_identity_digest,
                progress,
            )
        }
        AdmissionAssessment::Initializable(_) => Err(DatabaseMigrationError::operation(
            "authority_migration_reassessment_lost_authority",
            "migration recovery unexpectedly found no authority database",
            false,
        )),
        AdmissionAssessment::Blocked(block) => Err(DatabaseMigrationError::blocked(
            *block,
            "migration recovery was blocked",
        )),
    }
}

/// Local diagnostic timing only: never include paths, SQL or credential rows.
pub fn trace_startup_stage(stage: &str, elapsed: Duration, source_contract: Option<&str>) {
    eprintln!(
        "[startup] {}",
        serde_json::json!({
            "stage": stage, "elapsedMs": elapsed.as_millis(),
            "sourceContract": source_contract, "targetContract": crate::db::CURRENT_DATA_CONTRACT_VERSION,
        })
    );
}

fn recover_interrupted_switch(
    lease: &CoreDataDirLease,
    manifest_path: &Path,
) -> Result<(), DatabaseMigrationError> {
    let manifest = read_manifest(manifest_path)?;
    validate_manifest_paths(lease, &manifest)?;
    let source = lease.data_dir().join(&manifest.source_file_name);
    let backup_directory = backup_directory(lease, manifest.backup_operation_id);
    let current_identity = observe_authority_identity_token(&source).map_err(|error| {
        DatabaseMigrationError::io(
            "authority_migration_recovery_source_identity_failed",
            "observe interrupted migration authority target",
            &source,
            error,
        )
    })?;
    if current_identity == manifest.source_main_identity {
        restore_original_sidecars(lease, &backup_directory, &manifest)?;
        let staging = lease.data_dir().join(&manifest.staging_file_name);
        remove_generated_file_if_identity(&staging, &manifest.migrated_main_identity)?;
    } else if current_identity.matches_legacy_rename(&manifest.migrated_main_identity) {
        preserve_stray_original_sidecars(lease, &backup_directory, &manifest)?;
    } else {
        return Err(DatabaseMigrationError::blocked(
            AuthorityBlock::MigrationRecoveryRequired {
                manifest: manifest_path.to_path_buf(),
                message: "authority main-file identity matches neither the original nor the validated migration copy"
                    .to_string(),
            },
            "interrupted migration cannot be recovered automatically",
        ));
    }
    std::fs::remove_file(manifest_path).map_err(|error| {
        DatabaseMigrationError::io(
            "authority_migration_recovery_manifest_remove_failed",
            "remove recovered migration manifest",
            manifest_path,
            error,
        )
    })?;
    Ok(())
}

fn backup_directory(lease: &CoreDataDirLease, operation_id: Uuid) -> PathBuf {
    lease
        .data_dir()
        .join(MIGRATION_BACKUP_ROOT)
        .join(operation_id.to_string())
}

fn copy_authority_file(source: &Path, destination: &Path) -> Result<(), DatabaseMigrationError> {
    let mut input = open_existing_no_follow(source).map_err(|error| {
        DatabaseMigrationError::io(
            "authority_migration_backup_source_open_failed",
            "open authority artifact for preservation",
            source,
            error,
        )
    })?;
    let mut output = create_data_new_file(destination).map_err(|error| {
        DatabaseMigrationError::io(
            "authority_migration_backup_destination_create_failed",
            "create preserved authority artifact",
            destination,
            error
                .downcast::<io::Error>()
                .unwrap_or_else(|error| io::Error::other(error.to_string())),
        )
    })?;
    io::copy(&mut input, &mut output).map_err(|error| {
        DatabaseMigrationError::io(
            "authority_migration_backup_copy_failed",
            "copy authority artifact for preservation",
            source,
            error,
        )
    })?;
    output.sync_all().map_err(|error| {
        DatabaseMigrationError::io(
            "authority_migration_backup_sync_failed",
            "flush preserved authority artifact",
            destination,
            error,
        )
    })?;
    Ok(())
}

#[cfg(unix)]
fn open_existing_no_follow(path: &Path) -> io::Result<File> {
    use std::os::unix::fs::OpenOptionsExt;

    std::fs::OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_NOFOLLOW)
        .open(path)
}

#[cfg(windows)]
fn open_existing_no_follow(path: &Path) -> io::Result<File> {
    crate::platform::private_storage::open_data_read_file(path).map_err(|error| {
        error
            .downcast::<io::Error>()
            .unwrap_or_else(|error| io::Error::other(error.to_string()))
    })
}

#[cfg(not(any(unix, windows)))]
fn open_existing_no_follow(path: &Path) -> io::Result<File> {
    File::open(path)
}

fn restore_original_sidecars(
    lease: &CoreDataDirLease,
    backup_directory: &Path,
    manifest: &AuthorityMigrationManifest,
) -> Result<(), DatabaseMigrationError> {
    for artifact in manifest
        .artifacts
        .iter()
        .filter(|artifact| artifact.kind != AuthorityArtifactKind::Main)
    {
        let source = lease.data_dir().join(&artifact.source_file_name);
        match observe_authority_identity_token(&source) {
            Ok(identity) if identity.matches_legacy_rename(&artifact.source_identity) => continue,
            Ok(_) => {
                return Err(DatabaseMigrationError::operation(
                    "authority_migration_restore_target_changed",
                    &format!(
                        "refused to overwrite changed authority sidecar {}",
                        source.display()
                    ),
                    false,
                ));
            }
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            Err(error) => {
                return Err(DatabaseMigrationError::io(
                    "authority_migration_restore_target_observation_failed",
                    "observe authority sidecar restore target",
                    &source,
                    error,
                ));
            }
        }
        let detached = backup_directory.join(
            artifact
                .detached_file_name
                .as_ref()
                .expect("non-main migration artifact has detached name"),
        );
        match observe_authority_identity_token(&detached) {
            Ok(identity) if identity.matches_legacy_rename(&artifact.source_identity) => {
                std::fs::rename(&detached, &source).map_err(|error| {
                    DatabaseMigrationError::io(
                        "authority_migration_sidecar_restore_failed",
                        "restore detached authority sidecar",
                        &source,
                        error,
                    )
                })?;
                continue;
            }
            Ok(_) => {
                return Err(DatabaseMigrationError::operation(
                    "authority_migration_detached_sidecar_changed",
                    &format!("detached authority sidecar changed: {}", detached.display()),
                    false,
                ));
            }
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            Err(error) => {
                return Err(DatabaseMigrationError::io(
                    "authority_migration_detached_sidecar_observation_failed",
                    "observe detached authority sidecar",
                    &detached,
                    error,
                ));
            }
        }
        let backup = backup_directory.join(&artifact.backup_file_name);
        let backup_identity = observe_authority_identity_token(&backup).map_err(|error| {
            DatabaseMigrationError::io(
                "authority_migration_backup_sidecar_observation_failed",
                "observe preserved authority sidecar",
                &backup,
                error,
            )
        })?;
        if backup_identity != artifact.backup_identity {
            return Err(DatabaseMigrationError::operation(
                "authority_migration_backup_sidecar_changed",
                &format!("preserved authority sidecar changed: {}", backup.display()),
                false,
            ));
        }
        copy_authority_file(&backup, &source)?;
    }
    Ok(())
}

fn preserve_stray_original_sidecars(
    lease: &CoreDataDirLease,
    backup_directory: &Path,
    manifest: &AuthorityMigrationManifest,
) -> Result<(), DatabaseMigrationError> {
    for artifact in manifest
        .artifacts
        .iter()
        .filter(|artifact| artifact.kind != AuthorityArtifactKind::Main)
    {
        let source = lease.data_dir().join(&artifact.source_file_name);
        match observe_authority_identity_token(&source) {
            Ok(identity) if identity == artifact.source_identity => {
                let recovered = backup_directory
                    .join(format!("recovered-{}", artifact_kind_name(artifact.kind)));
                if recovered.exists() {
                    return Err(DatabaseMigrationError::operation(
                        "authority_migration_recovered_sidecar_collision",
                        &format!(
                            "recovered sidecar path already exists: {}",
                            recovered.display()
                        ),
                        false,
                    ));
                }
                std::fs::rename(&source, &recovered).map_err(|error| {
                    DatabaseMigrationError::io(
                        "authority_migration_stray_sidecar_preserve_failed",
                        "preserve original sidecar after published migration",
                        &source,
                        error,
                    )
                })?;
            }
            Ok(_) => {
                return Err(DatabaseMigrationError::operation(
                    "authority_migration_published_sidecar_unknown",
                    &format!(
                        "unknown sidecar appeared beside published authority database: {}",
                        source.display()
                    ),
                    false,
                ));
            }
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            Err(error) => {
                return Err(DatabaseMigrationError::io(
                    "authority_migration_published_sidecar_observation_failed",
                    "observe sidecar beside published authority database",
                    &source,
                    error,
                ));
            }
        }
    }
    Ok(())
}

fn remove_generated_file_if_identity(
    path: &Path,
    expected: &AuthorityArtifactIdentityToken,
) -> Result<(), DatabaseMigrationError> {
    match observe_authority_identity_token(path) {
        Ok(identity) if &identity == expected => std::fs::remove_file(path).map_err(|error| {
            DatabaseMigrationError::io(
                "authority_migration_staging_cleanup_failed",
                "remove recovered migration staging file",
                path,
                error,
            )
        }),
        Ok(_) => Err(DatabaseMigrationError::operation(
            "authority_migration_staging_identity_changed",
            &format!(
                "refused to remove changed migration staging file: {}",
                path.display()
            ),
            false,
        )),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(DatabaseMigrationError::io(
            "authority_migration_staging_observation_failed",
            "observe recovered migration staging file",
            path,
            error,
        )),
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
enum MigrationSwitchStage {
    Prepared,
    SidecarsDetached,
    Published,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct MigrationManifestArtifact {
    kind: AuthorityArtifactKind,
    source_file_name: String,
    backup_file_name: String,
    detached_file_name: Option<String>,
    source_identity: AuthorityArtifactIdentityToken,
    backup_identity: AuthorityArtifactIdentityToken,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct AuthorityMigrationManifest {
    schema_version: u32,
    operation_id: Uuid,
    namespace: AuthorityNamespace,
    source_file_name: String,
    staging_file_name: String,
    backup_operation_id: Uuid,
    source_main_identity: AuthorityArtifactIdentityToken,
    migrated_main_identity: AuthorityArtifactIdentityToken,
    artifacts: Vec<MigrationManifestArtifact>,
    stage: MigrationSwitchStage,
}

fn read_manifest(path: &Path) -> Result<AuthorityMigrationManifest, DatabaseMigrationError> {
    let metadata = std::fs::symlink_metadata(path).map_err(|error| {
        DatabaseMigrationError::io(
            "authority_migration_manifest_observation_failed",
            "observe authority migration manifest",
            path,
            error,
        )
    })?;
    if metadata.file_type().is_symlink()
        || !metadata.is_file()
        || metadata.len() > MANIFEST_MAX_BYTES
    {
        return Err(DatabaseMigrationError::blocked(
            AuthorityBlock::MigrationRecoveryRequired {
                manifest: path.to_path_buf(),
                message: "migration manifest is not an admitted bounded regular file".to_string(),
            },
            "migration manifest cannot be admitted",
        ));
    }
    let mut file = open_existing_no_follow(path).map_err(|error| {
        DatabaseMigrationError::io(
            "authority_migration_manifest_open_failed",
            "open authority migration manifest",
            path,
            error,
        )
    })?;
    let mut bytes = Vec::new();
    file.by_ref()
        .take(MANIFEST_MAX_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|error| {
            DatabaseMigrationError::io(
                "authority_migration_manifest_read_failed",
                "read authority migration manifest",
                path,
                error,
            )
        })?;
    if bytes.len() as u64 > MANIFEST_MAX_BYTES {
        return Err(DatabaseMigrationError::operation(
            "authority_migration_manifest_too_large",
            "authority migration manifest exceeds its byte limit",
            false,
        ));
    }
    let manifest: AuthorityMigrationManifest = serde_json::from_slice(&bytes).map_err(|error| {
        DatabaseMigrationError::operation(
            "authority_migration_manifest_invalid",
            &format!("authority migration manifest is invalid: {error}"),
            false,
        )
    })?;
    if manifest.schema_version != 1 {
        return Err(DatabaseMigrationError::operation(
            "authority_migration_manifest_schema_unknown",
            &format!(
                "unsupported authority migration manifest schema {}",
                manifest.schema_version
            ),
            false,
        ));
    }
    Ok(manifest)
}

fn validate_manifest_paths(
    lease: &CoreDataDirLease,
    manifest: &AuthorityMigrationManifest,
) -> Result<(), DatabaseMigrationError> {
    let expected_source = match manifest.namespace {
        AuthorityNamespace::Rovai => "rovai.sqlite",
        AuthorityNamespace::Lumen => "lumen.sqlite",
    };
    if manifest.source_file_name != expected_source
        || manifest.staging_file_name
            != format!(
                ".rovai-authority-migration-{}.sqlite",
                manifest.operation_id
            )
        || manifest.backup_operation_id != manifest.operation_id
        || !is_leaf(&manifest.source_file_name)
        || !is_leaf(&manifest.staging_file_name)
    {
        return Err(DatabaseMigrationError::blocked(
            AuthorityBlock::MigrationRecoveryRequired {
                manifest: lease.data_dir().join(AUTHORITY_MIGRATION_MANIFEST_FILE),
                message: "migration manifest contains an invalid authority path".to_string(),
            },
            "migration manifest path validation failed",
        ));
    }
    for artifact in &manifest.artifacts {
        if !is_leaf(&artifact.source_file_name)
            || !is_leaf(&artifact.backup_file_name)
            || artifact
                .detached_file_name
                .as_ref()
                .is_some_and(|name| !is_leaf(name))
        {
            return Err(DatabaseMigrationError::operation(
                "authority_migration_manifest_artifact_path_invalid",
                "migration manifest contains an invalid artifact path",
                false,
            ));
        }
    }
    Ok(())
}

fn is_leaf(value: &str) -> bool {
    let mut components = Path::new(value).components();
    matches!(components.next(), Some(Component::Normal(_))) && components.next().is_none()
}

fn artifact_kind_name(kind: AuthorityArtifactKind) -> &'static str {
    match kind {
        AuthorityArtifactKind::Main => "main.sqlite",
        AuthorityArtifactKind::Wal => "wal",
        AuthorityArtifactKind::RollbackJournal => "journal",
        AuthorityArtifactKind::Shm => "shm",
    }
}

fn phase(phase: AuthorityMigrationPhase) -> AuthorityMigrationProgress {
    AuthorityMigrationProgress {
        phase,
        copied_pages: None,
        total_pages: None,
    }
}

impl DatabaseMigrationError {
    pub(crate) fn from_path(error: AuthorityPathError) -> Self {
        match error {
            AuthorityPathError::Blocked(block) => {
                let changed = matches!(
                    *block,
                    AuthorityBlock::IdentityChanged { .. }
                        | AuthorityBlock::DataDirectoryIdentityChanged
                        | AuthorityBlock::UnsupportedAuthorityArtifact { .. }
                );
                let mut error =
                    Self::blocked(*block, "authority migration ticket failed revalidation");
                if changed {
                    error.code = "authority_contract_changed".to_string();
                }
                error
            }
            AuthorityPathError::Infrastructure(error) => Self::operation(
                "authority_migration_ticket_infrastructure_failed",
                &error.message,
                error.retryable,
            ),
        }
    }

    fn from_admission(error: crate::database_admission::AdmissionInfrastructureError) -> Self {
        Self::operation(&error.code, &error.message, error.retryable)
    }

    pub(crate) fn from_open(error: DatabaseOpenError) -> Self {
        let block = error.authority_block().cloned();
        Self {
            code: error.code().to_string(),
            message: error.to_string(),
            retryable: error.retryable(),
            authority_block: block.map(Box::new),
        }
    }

    pub(crate) fn from_migration(error: anyhow::Error) -> Self {
        if let Some(error) = error.downcast_ref::<DatabaseOpenError>() {
            return Self {
                code: error.code().to_string(),
                message: error.to_string(),
                retryable: error.retryable(),
                authority_block: error.authority_block().cloned().map(Box::new),
            };
        }
        let retryable = error
            .downcast_ref::<rusqlite::Error>()
            .is_some_and(crate::database_admission::sqlite_error_is_transient)
            || error
                .downcast_ref::<io::Error>()
                .is_some_and(crate::database_admission::io_error_is_transient);
        Self::operation(
            "authority_migration_schema_failed",
            &format!("{error:#}"),
            retryable,
        )
    }

    fn io(code: &'static str, operation: &str, path: &Path, error: io::Error) -> Self {
        Self::operation(
            code,
            &format!("failed to {operation} {}: {error}", path.display()),
            crate::database_admission::io_error_is_transient(&error),
        )
    }
}

#[cfg(all(test, feature = "extended-tests"))]
mod tests {
    use super::*;
    use crate::platform::private_storage::{
        atomic_write_private_json, prepare_private_directory, publish_private_temporary_file,
    };
    use crate::{
        database_admission::{AdmissionAssessment, DatabaseAdmission},
        db::{DatabaseContractClassification, classify_database_contract},
    };
    use rusqlite::{Connection, OpenFlags};
    use std::thread;

    #[test]
    fn supported_database_is_migrated_in_place_on_one_connection_without_snapshots() {
        for name in ["rovai.sqlite", "lumen.sqlite"] {
            let directory = std::env::temp_dir().join(format!("rovai-upgrade-{}", Uuid::new_v4()));
            let database = crate::test_support::upgrade_source_0_5_0_at(&directory);
            if name == "lumen.sqlite" {
                crate::db::downgrade_to_schema_163(database.connection());
            }
            database.connection().execute_batch(
                "INSERT INTO camp(id,title,project_binding_kind,project_path,created_at,updated_at)
                 VALUES ('kept','已保存的会话','directory','/tmp','before','before');
                 UPDATE agent_profile SET display_name='我的队员' WHERE id='agent_1';"
            ).unwrap();
            let runtime_root = database.runtime_camp_files_root().to_path_buf();
            let runtime_root_identity = database
                .runtime_camp_files_root_identity_digest()
                .to_string();
            drop(database);

            // Exercise the exact legacy namespace too; migration must not make
            // a new rovai.sqlite beside an admitted lumen.sqlite.
            let source_path = directory.join(name);
            if name == "lumen.sqlite" {
                std::fs::rename(directory.join("rovai.sqlite"), &source_path).unwrap();
            }
            let original_identity =
                crate::core_data_dir_lock::FilesystemObjectIdentity::observe(&source_path).unwrap();
            let lease = CoreDataDirLease::acquire(&directory).unwrap();
            let AdmissionAssessment::RequiresMigration(ticket) =
                DatabaseAdmission::assess(&lease).unwrap()
            else {
                panic!("supported historical contract must produce a migration ticket");
            };
            let migrated =
                AuthorityMigrationRunner::run(*ticket, &runtime_root, &runtime_root_identity)
                    .unwrap();
            if name == "rovai.sqlite" {
                crate::db::assert_matches_fresh_schema(migrated.connection());
            }
            crate::test_support::assert_production_database_configuration(&migrated);
            assert!(matches!(
                classify_database_contract(migrated.connection()).unwrap(),
                DatabaseContractClassification::Current(_)
            ));
            assert!(migrated.connection().query_row(
                "SELECT EXISTS(SELECT 1 FROM camp WHERE id='kept' AND title='已保存的会话' AND created_at='before')
                 AND EXISTS(SELECT 1 FROM agent_profile WHERE id='agent_1' AND display_name='我的队员')",
                [], |row| row.get::<_,bool>(0)
            ).unwrap());
            assert!(!directory.join(AUTHORITY_MIGRATION_MANIFEST_FILE).exists());
            assert!(!directory.join(MIGRATION_BACKUP_ROOT).exists());
            assert_eq!(
                original_identity,
                crate::core_data_dir_lock::FilesystemObjectIdentity::observe(&source_path).unwrap()
            );
            if name == "lumen.sqlite" {
                assert!(!directory.join("rovai.sqlite").exists());
            }
            assert!(!std::fs::read_dir(&directory).unwrap().any(|entry| {
                entry
                    .unwrap()
                    .file_name()
                    .to_string_lossy()
                    .starts_with(".rovai-authority-migration-")
            }));

            drop(migrated);
            drop(lease);
            std::fs::remove_dir_all(directory).unwrap();
        }
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn macos_metadata_changes_during_upgrade_preserve_business_data() {
        use std::{ffi::CString, os::unix::ffi::OsStrExt};

        let directory =
            std::env::temp_dir().join(format!("rovai-migration-provenance-{}", Uuid::new_v4()));
        let database = crate::test_support::upgrade_source_0_5_0_at(&directory);
        database
            .connection()
            .execute(
                "UPDATE agent_profile SET display_name = '保留的队员' WHERE id = 'agent_1'",
                [],
            )
            .unwrap();
        let root = database.runtime_camp_files_root().to_path_buf();
        let root_identity = database
            .runtime_camp_files_root_identity_digest()
            .to_string();
        drop(database);

        let lease = CoreDataDirLease::acquire(&directory).unwrap();
        let AdmissionAssessment::RequiresMigration(ticket) =
            DatabaseAdmission::assess(&lease).unwrap()
        else {
            panic!("older authority must require migration");
        };
        let main = CString::new(directory.join("rovai.sqlite").as_os_str().as_bytes()).unwrap();
        let mut attached = false;
        let mut reassessments = 0;
        let migrated = AuthorityMigrationRunner::run_with_progress(
            *ticket,
            &root,
            &root_identity,
            |progress| {
                if progress.phase == AuthorityMigrationPhase::OpeningAuthority && !attached {
                    let value = [1_u8, 2_u8];
                    assert_eq!(
                        unsafe {
                            libc::setxattr(
                                main.as_ptr(),
                                c"com.apple.provenance".as_ptr(),
                                value.as_ptr().cast(),
                                value.len(),
                                0,
                                0,
                            )
                        },
                        0
                    );
                    attached = true;
                }
                if progress.phase == AuthorityMigrationPhase::Reassessing {
                    reassessments += 1;
                }
            },
        )
        .unwrap();
        assert!(attached);
        assert_eq!(reassessments, 0, "metadata changes need no reassessment");
        let display_name: String = migrated
            .connection()
            .query_row(
                "SELECT display_name FROM agent_profile WHERE id = 'agent_1'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(display_name, "保留的队员");
        assert!(matches!(
            classify_database_contract(migrated.connection()).unwrap(),
            DatabaseContractClassification::Current(_)
        ));

        drop(migrated);
        drop(lease);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn failed_step_rolls_back_its_ddl_and_resumes_after_the_last_receipt() {
        let directory =
            std::env::temp_dir().join(format!("rovai-migration-step-failure-{}", Uuid::new_v4()));
        let database = crate::test_support::upgrade_source_0_5_0_at(&directory);
        // Upgrades must not replay fresh-install DDL outside a versioned step.
        database
            .connection()
            .execute_batch("DROP INDEX event_task_idx")
            .unwrap();
        database.connection().execute_batch("CREATE TRIGGER reject_216 BEFORE INSERT ON schema_migration WHEN NEW.version = 216 BEGIN SELECT RAISE(ABORT, 'injected migration failure'); END;").unwrap();
        let root = database.runtime_camp_files_root().to_path_buf();
        let identity = database
            .runtime_camp_files_root_identity_digest()
            .to_string();
        drop(database);
        let lease = CoreDataDirLease::acquire(&directory).unwrap();
        let AdmissionAssessment::RequiresMigration(ticket) =
            DatabaseAdmission::assess(&lease).unwrap()
        else {
            panic!("source must require migration")
        };
        let error = match AuthorityMigrationRunner::run(*ticket, &root, &identity) {
            Err(error) => error,
            Ok(_) => panic!("216 must fail"),
        };
        assert!(!error.retryable());
        assert_eq!(error.code(), "authority_migration_schema_failed");
        let source = lease.data_dir().join("rovai.sqlite");
        let connection = Connection::open_with_flags(
            &source,
            OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NOFOLLOW,
        )
        .unwrap();
        let receipt: i64 = connection
            .query_row("SELECT MAX(version) FROM schema_migration", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(receipt, 215);
        let legacy_index_recreated: bool = connection
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE name = 'event_task_idx')",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert!(
            !legacy_index_recreated,
            "migration cannot run fresh-install bootstrap DDL"
        );
        let leaked: bool = connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE type='table' AND name='adapter_installation' AND instr(sql,'hermes-cli')>0)",
            [], |row| row.get(0)
        ).unwrap();
        assert!(
            !leaked,
            "Hermes catalog DDL must roll back with its receipt"
        );
        connection.execute_batch("DROP TRIGGER reject_216; UPDATE schema_migration SET applied_at = 'retained-committed-receipt' WHERE version = 215;").unwrap();
        drop(connection);
        let AdmissionAssessment::RequiresMigration(ticket) =
            DatabaseAdmission::assess(&lease).unwrap()
        else {
            panic!("partial committed source must remain admissible")
        };
        let database = AuthorityMigrationRunner::run(*ticket, &root, &identity).unwrap();
        let retained: String = database
            .connection()
            .query_row(
                "SELECT applied_at FROM schema_migration WHERE version = 215",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(retained, "retained-committed-receipt");
        assert!(matches!(
            classify_database_contract(database.connection()).unwrap(),
            DatabaseContractClassification::Current(_)
        ));
        assert!(!directory.join(MIGRATION_BACKUP_ROOT).exists());
        drop(database);
        drop(lease);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn changed_authority_paths_refuse_migration_and_never_initialize_an_empty_store() {
        for changed in [
            "removed",
            "replaced",
            "other_namespace",
            "removed_after_migration",
            "replaced_after_migration",
        ] {
            let directory =
                std::env::temp_dir().join(format!("rovai-migration-path-fence-{}", Uuid::new_v4()));
            let database = crate::test_support::upgrade_source_0_5_0_at(&directory);
            let root = database.runtime_camp_files_root().to_path_buf();
            let identity = database
                .runtime_camp_files_root_identity_digest()
                .to_string();
            drop(database);
            let lease = CoreDataDirLease::acquire(&directory).unwrap();
            let AdmissionAssessment::RequiresMigration(ticket) =
                DatabaseAdmission::assess(&lease).unwrap()
            else {
                panic!("source must require migration")
            };
            let source = directory.join("rovai.sqlite");
            let refused_by_os = std::cell::Cell::new(false);
            let mutate = |result: io::Result<()>| {
                if cfg!(windows)
                    && result
                        .as_ref()
                        .is_err_and(|e| matches!(e.raw_os_error(), Some(5 | 32 | 33)))
                {
                    // Windows may protect the live main handle itself. This is
                    // successful data protection, not an application failure.
                    refused_by_os.set(true);
                } else {
                    result.unwrap();
                }
            };
            match changed {
                "removed" => mutate(std::fs::remove_file(&source)),
                "replaced" => {
                    let replacement = directory.join("replacement.test-fixture");
                    std::fs::write(&replacement, b"unrelated authority").unwrap();
                    mutate(std::fs::rename(replacement, &source));
                }
                "other_namespace" => {
                    std::fs::write(directory.join("lumen.sqlite"), b"unexpected authority").unwrap()
                }
                "removed_after_migration" | "replaced_after_migration" => {}
                _ => unreachable!(),
            }
            let mut before = std::fs::read(&source).ok();
            let mut interrupted = false;
            let result =
                AuthorityMigrationRunner::run_with_progress(*ticket, &root, &identity, |update| {
                    let after_migration = update.phase
                        == AuthorityMigrationPhase::Migrating { version: 218 }
                        && matches!(
                            changed,
                            "removed_after_migration" | "replaced_after_migration"
                        );
                    if !interrupted && after_migration {
                        interrupted = true;
                        if changed == "removed_after_migration" {
                            mutate(std::fs::remove_file(&source));
                        } else {
                            let replacement = directory.join("late-replacement.test-fixture");
                            std::fs::write(&replacement, b"unrelated late authority").unwrap();
                            mutate(std::fs::rename(replacement, &source));
                        }
                        before = std::fs::read(&source).ok();
                    }
                });
            if refused_by_os.get() {
                let database =
                    result.expect("a rejected OS mutation leaves the original database usable");
                assert_eq!(database.path(), source.canonicalize().unwrap());
                assert!(matches!(
                    classify_database_contract(database.connection()).unwrap(),
                    DatabaseContractClassification::Current(_)
                ));
                drop(database);
                drop(lease);
                std::fs::remove_dir_all(directory).unwrap();
                continue;
            }
            let error = match result {
                Err(error) => error,
                Ok(_) => panic!("changed authority must refuse"),
            };
            assert_eq!(error.code(), "authority_contract_changed", "{changed}");
            assert!(!error.retryable());
            assert_eq!(std::fs::read(&source).ok(), before);
            assert!(!directory.join(MIGRATION_BACKUP_ROOT).exists());
            assert!(!directory.join(AUTHORITY_MIGRATION_MANIFEST_FILE).exists());
            if changed == "removed" {
                let error = match continue_after_reassessment(&lease, &root, &identity, &mut |_| {})
                {
                    Err(error) => error,
                    Ok(_) => panic!("reassessment must not initialize"),
                };
                assert_eq!(
                    error.code(),
                    "authority_migration_reassessment_lost_authority"
                );
                assert!(!source.exists());
            }
            drop(lease);
            std::fs::remove_dir_all(directory).unwrap();
        }
    }

    #[test]
    fn process_kill_resumes_committed_migrations_and_both_legacy_switch_sides() {
        if let Some(directory) = std::env::var_os("ROVAI_MIGRATION_KILL_HELPER_DATA_DIR") {
            return migration_process_kill_helper(directory.into());
        }

        for interruption in [
            "legacy_switch",
            "legacy_published",
            "after_215",
            "after_229",
        ] {
            let directory = std::env::temp_dir().join(format!(
                "rovai-authority-migration-kill-test-{}",
                Uuid::new_v4()
            ));
            // The old snapshot writer required this private root. Reproduce
            // its original setup, then admit ordinary ACLs during recovery.
            #[cfg(windows)]
            if interruption.starts_with("legacy_") {
                prepare_private_directory(&directory).unwrap();
            }
            let database = crate::test_support::upgrade_source_0_5_0_at(&directory);
            database
                .connection()
                .execute(
                    "UPDATE agent_profile SET display_name = '中断后仍保留' WHERE id = 'agent_1'",
                    [],
                )
                .unwrap();
            let runtime_root = database.runtime_camp_files_root().to_path_buf();
            let runtime_root_identity = database
                .runtime_camp_files_root_identity_digest()
                .to_string();
            drop(database);

            let marker = directory.join("migration-switch-reached.test-marker");
            let log_path = directory.join("helper.log");
            let log = File::create(&log_path).unwrap();
            let mut child = crate::test_support::current_test_process()
                .env("ROVAI_MIGRATION_KILL_HELPER_DATA_DIR", &directory)
                .env("ROVAI_MIGRATION_KILL_HELPER_RUNTIME_ROOT", &runtime_root)
                .env(
                    "ROVAI_MIGRATION_KILL_HELPER_RUNTIME_IDENTITY",
                    &runtime_root_identity,
                )
                .env("ROVAI_MIGRATION_KILL_HELPER_MARKER", &marker)
                .env("ROVAI_MIGRATION_KILL_HELPER_INTERRUPTION", interruption)
                .stdout(log.try_clone().unwrap())
                .stderr(log)
                .spawn()
                .unwrap();
            let deadline = std::time::Instant::now() + Duration::from_secs(60);
            let reached_marker = loop {
                if marker.exists() {
                    break true;
                }
                if child.try_wait().unwrap().is_some() || std::time::Instant::now() >= deadline {
                    break false;
                }
                thread::sleep(Duration::from_millis(20));
            };
            if child.try_wait().unwrap().is_none() {
                child.kill().unwrap();
            }
            let status = child.wait().unwrap();
            assert!(
                reached_marker,
                "migration helper missed {interruption} ({status}):\n{}",
                std::fs::read_to_string(log_path).unwrap(),
            );
            assert!(
                !status.success(),
                "helper must be terminated at the failpoint"
            );
            std::fs::remove_file(&marker).unwrap();
            assert_eq!(
                directory.join(AUTHORITY_MIGRATION_MANIFEST_FILE).is_file(),
                interruption.starts_with("legacy_")
            );
            assert_eq!(
                directory.join(MIGRATION_BACKUP_ROOT).exists(),
                interruption.starts_with("legacy_")
            );

            #[cfg(windows)]
            if interruption.starts_with("legacy_") {
                for path in [
                    directory.clone(),
                    directory.join(AUTHORITY_MIGRATION_MANIFEST_FILE),
                ] {
                    let output = std::process::Command::new("icacls.exe")
                        .arg(&path)
                        .arg("/inheritance:e")
                        .output()
                        .unwrap();
                    assert!(
                        output.status.success(),
                        "{}",
                        String::from_utf8_lossy(&output.stdout)
                    );
                }
                use std::os::windows::fs::OpenOptionsExt;
                let manifest = directory.join(AUTHORITY_MIGRATION_MANIFEST_FILE);
                let held = std::fs::OpenOptions::new()
                    .read(true)
                    .share_mode(0)
                    .open(&manifest)
                    .unwrap();
                let error =
                    read_manifest(&manifest).expect_err("sharing conflict must refuse the read");
                assert!(error.retryable(), "{error:?}");
                drop(held);
            }

            let lease = CoreDataDirLease::acquire(&directory).unwrap();
            if interruption == "legacy_switch" {
                let mut manifest =
                    read_manifest(&directory.join(AUTHORITY_MIGRATION_MANIFEST_FILE)).unwrap();
                validate_manifest_paths(&lease, &manifest).unwrap();
                for invalid in ["../rovai.sqlite", "nested/rovai.sqlite", ""] {
                    manifest.artifacts[0].source_file_name = invalid.into();
                    assert!(
                        validate_manifest_paths(&lease, &manifest).is_err(),
                        "{invalid}"
                    );
                }
            }
            let AdmissionAssessment::RequiresMigration(ticket) =
                DatabaseAdmission::assess(&lease).unwrap()
            else {
                panic!("interrupted switch must be represented by a recovery ticket");
            };
            let migrated =
                AuthorityMigrationRunner::run(*ticket, &runtime_root, &runtime_root_identity)
                    .unwrap();
            assert!(matches!(
                classify_database_contract(migrated.connection()).unwrap(),
                DatabaseContractClassification::Current(_)
            ));
            let display_name: String = migrated
                .connection()
                .query_row(
                    "SELECT display_name FROM agent_profile WHERE id = 'agent_1'",
                    [],
                    |row| row.get(0),
                )
                .unwrap();
            assert_eq!(display_name, "中断后仍保留");
            assert!(!directory.join(AUTHORITY_MIGRATION_MANIFEST_FILE).exists());

            drop(migrated);
            drop(lease);
            std::fs::remove_dir_all(directory).unwrap();
        }
    }

    // Reproduce the two on-disk states consumed by recovery. Only the current
    // migration path upgrades the copy. No historical backup engine is needed.
    fn stage_interrupted_switch(
        lease: &CoreDataDirLease,
        runtime_root: &Path,
        runtime_identity: &str,
        published: bool,
    ) {
        let operation_id = Uuid::new_v4();
        let directory = lease.data_dir();
        let source = directory.join("rovai.sqlite");
        let backup = backup_directory(lease, operation_id);
        prepare_private_directory(&directory.join(MIGRATION_BACKUP_ROOT)).unwrap();
        prepare_private_directory(&backup).unwrap();
        let source_main_identity = observe_authority_identity_token(&source).unwrap();
        let original = backup.join("original-main.sqlite");
        copy_authority_file(&source, &original).unwrap();

        // The parent closed the source before spawning this child. Open the copy
        // with its original runtime root, then close it before the real rename.
        let copy = backup.join("rovai.sqlite");
        copy_authority_file(&source, &copy).unwrap();
        drop(
            Database::open_with_runtime_camp_files_root(&backup, runtime_root, runtime_identity)
                .unwrap(),
        );
        let staging_file_name = format!(".rovai-authority-migration-{operation_id}.sqlite");
        let staging = directory.join(&staging_file_name);
        std::fs::rename(copy, &staging).unwrap();
        let migrated_main_identity = observe_authority_identity_token(&staging).unwrap();
        let mut manifest = AuthorityMigrationManifest {
            schema_version: 1,
            operation_id,
            namespace: AuthorityNamespace::Rovai,
            source_file_name: "rovai.sqlite".into(),
            staging_file_name,
            backup_operation_id: operation_id,
            source_main_identity: source_main_identity.clone(),
            migrated_main_identity,
            artifacts: vec![MigrationManifestArtifact {
                kind: AuthorityArtifactKind::Main,
                source_file_name: "rovai.sqlite".into(),
                backup_file_name: "original-main.sqlite".into(),
                detached_file_name: None,
                source_identity: source_main_identity,
                backup_identity: observe_authority_identity_token(&original).unwrap(),
            }],
            stage: MigrationSwitchStage::SidecarsDetached,
        };
        let path = directory.join(AUTHORITY_MIGRATION_MANIFEST_FILE);
        atomic_write_private_json(&path, &manifest).unwrap();
        if published {
            publish_private_temporary_file(&staging, &source).unwrap();
            manifest.stage = MigrationSwitchStage::Published;
            atomic_write_private_json(&path, &manifest).unwrap();
        }
    }

    fn migration_process_kill_helper(directory: PathBuf) {
        let runtime_root =
            PathBuf::from(std::env::var_os("ROVAI_MIGRATION_KILL_HELPER_RUNTIME_ROOT").unwrap());
        let runtime_identity =
            std::env::var("ROVAI_MIGRATION_KILL_HELPER_RUNTIME_IDENTITY").unwrap();
        let marker = PathBuf::from(std::env::var_os("ROVAI_MIGRATION_KILL_HELPER_MARKER").unwrap());
        let lease = CoreDataDirLease::acquire(&directory).unwrap();
        let interruption = std::env::var("ROVAI_MIGRATION_KILL_HELPER_INTERRUPTION").unwrap();
        let pause = || -> ! {
            std::fs::write(&marker, b"ready").unwrap();
            loop {
                thread::park();
            }
        };
        let version = match interruption.as_str() {
            "legacy_switch" | "legacy_published" => {
                stage_interrupted_switch(
                    &lease,
                    &runtime_root,
                    &runtime_identity,
                    interruption == "legacy_published",
                );
                pause();
            }
            "after_215" => 215,
            "after_229" => 229,
            _ => unreachable!(),
        };
        let AdmissionAssessment::RequiresMigration(ticket) =
            DatabaseAdmission::assess(&lease).unwrap()
        else {
            panic!("kill helper requires a supported migration source");
        };
        AuthorityMigrationRunner::run_with_progress(
            *ticket,
            &runtime_root,
            &runtime_identity,
            |progress| {
                if progress.phase == (AuthorityMigrationPhase::Migrating { version }) {
                    pause();
                }
            },
        )
        .unwrap();
        unreachable!("parent process must terminate the migration helper");
    }
}

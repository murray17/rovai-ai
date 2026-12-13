//! New shared configuration starts empty; legacy archives remain inert.
use super::*;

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
];

pub(super) fn schema_matches(c: &Connection) -> rusqlite::Result<bool> {
    for (name, expected) in OBJECTS {
        let actual: Option<String> = c
            .query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name=?1",
                [name],
                |r| r.get(0),
            )
            .optional()?;
        let compact = |s: &str| s.split_whitespace().collect::<String>();
        if actual.as_deref().map(compact) != Some(compact(expected)) {
            return Ok(false);
        }
    }
    Ok(true)
}

pub(super) fn migrate(database: &mut Database) -> Result<()> {
    let tx = database
        .connection
        .transaction_with_behavior(TransactionBehavior::Immediate)?;
    anyhow::ensure!(
        matches!(classify_database_contract(&tx)?,
        DatabaseContractClassification::SupportedMigrationSource(ref m) if m.projection_schema_version == 160),
        "Shared environment requires schema 160"
    );
    for (_, sql) in OBJECTS {
        tx.execute_batch(sql)?;
    }
    // No old key or ciphertext is needed for migration. An absent inheritance row
    // means legacy nonempty variables are independent, empty variables inherit.
    tx.execute_batch("INSERT INTO schema_migration VALUES(211,datetime('now'));
        UPDATE rovai_data_contract SET projection_schema_version=161,updated_at=datetime('now') WHERE singleton=1;")?;
    anyhow::ensure!(
        matches!(
            classify_database_contract(&tx)?,
            DatabaseContractClassification::Current(_)
                | DatabaseContractClassification::SupportedMigrationSource(_)
        ),
        "Shared environment schema admission failed"
    );
    tx.commit()?;
    Ok(())
}

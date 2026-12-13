//! Additive retention marker for client-local Pending Thread drafts.
use super::*;

const OBJECTS: &[(&str, &str)] = &[
    (
        "pending_camp_draft_presence",
        "CREATE TABLE pending_camp_draft_presence (
        camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
        client_id TEXT NOT NULL,
        PRIMARY KEY(camp_id, client_id)
    )",
    ),
    (
        "pending_camp_draft_activated",
        "CREATE TRIGGER pending_camp_draft_activated
        AFTER UPDATE OF activation_state ON camp WHEN NEW.activation_state = 'active'
        BEGIN DELETE FROM pending_camp_draft_presence WHERE camp_id=NEW.id; END",
    ),
];

pub(super) fn schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    for (name, expected) in OBJECTS {
        let actual: Option<String> = connection
            .query_row(
                "SELECT sql FROM sqlite_master WHERE name=?1",
                [name],
                |row| row.get(0),
            )
            .optional()?;
        let normalize = |sql: &str| sql.split_whitespace().collect::<String>();
        if actual.as_deref().map(normalize) != Some(normalize(expected)) {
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
        DatabaseContractClassification::SupportedMigrationSource(ref marker)
        if marker.contract_version == "v1.72" && marker.projection_schema_version == 132),
        "Pending draft retention requires v1.72/schema 132"
    );
    for (_, sql) in OBJECTS {
        tx.execute_batch(sql)?;
    }
    // Keep even an attachment-only draft discoverable before the first
    // Desktop window has imported it into its own storage.
    tx.execute_batch("INSERT INTO pending_camp_draft_presence(camp_id, client_id)
        SELECT id, 'desktop' FROM camp WHERE activation_state='pending' AND id IN (
            SELECT camp_id FROM camp_composer_draft WHERE client_id='desktop-upgrade'
            UNION SELECT camp_id FROM pending_camp_input WHERE client_id='desktop-upgrade'
        );
        INSERT INTO schema_migration VALUES (183, datetime('now'));
        UPDATE rovai_data_contract SET projection_schema_version=133, updated_at=datetime('now') WHERE singleton=1;")?;
    anyhow::ensure!(
        schema_matches(&tx)?,
        "Pending draft retention schema is incomplete"
    );
    anyhow::ensure!(
        matches!(
            classify_database_contract(&tx)?,
            DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.contract_version == "v1.72" && marker.projection_schema_version == 133
        ),
        "Pending draft retention migration failed schema admission"
    );
    tx.commit()?;
    Ok(())
}

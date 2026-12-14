//! Converge main and Mission 064 without changing any frozen input or receipt.
use super::*;

pub(super) fn schema(c: &Connection, kind: &str, name: &str) -> Result<String> {
    Ok(c.query_row(
        "SELECT sql FROM sqlite_master WHERE type=?1 AND name=?2",
        params![kind, name],
        |r| r.get(0),
    )?)
}

const MANIFEST_GUARD: &str = "context_manifest_v40_only_insert";
const USER_AUTHOR: &str = "m.author_type='user'";
const THREAD_AUTHOR: &str = "m.author_type IN ('user','agent')";

fn v45_steer_clause(guard: &str) -> Option<&str> {
    let start =
        guard.find("(NEW.source_delivery_id IS NOT NULL AND NEW.context_manifest_version = 45")?;
    let (clause, _) = guard[start..].split_once(" OR (NEW.source_delivery_id IS NULL")?;
    Some(clause)
}

pub(super) fn agent_steer_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    let guard: Option<String> = connection
        .query_row(
            "SELECT sql FROM sqlite_schema WHERE type='trigger' AND name=?1",
            [MANIFEST_GUARD],
            |row| row.get(0),
        )
        .optional()?;
    Ok(guard
        .as_deref()
        .and_then(v45_steer_clause)
        .is_some_and(|clause| clause.contains(THREAD_AUTHOR)))
}

fn replace_v45_steer_author(tx: &Transaction<'_>, old: &str, new: &str) -> Result<()> {
    let guard = schema(tx, "trigger", MANIFEST_GUARD)?;
    let clause = v45_steer_clause(&guard).context("Missing v45 Steer admission")?;
    anyhow::ensure!(
        clause.matches(old).count() == 1,
        "Unexpected v45 Steer author predicate"
    );
    let updated = guard.replacen(clause, &clause.replace(old, new), 1);
    tx.execute_batch("DROP TRIGGER context_manifest_v40_only_insert")?;
    tx.execute_batch(&updated)?;
    Ok(())
}

pub(super) fn admit_agent_authors(database: &mut Database) -> Result<()> {
    let tx = database
        .connection
        .transaction_with_behavior(TransactionBehavior::Immediate)?;
    replace_v45_steer_author(&tx, USER_AUTHOR, THREAD_AUTHOR)?;
    tx.execute_batch("INSERT INTO schema_migration VALUES(240,datetime('now'));
        UPDATE rovai_data_contract SET projection_schema_version=190,updated_at=datetime('now') WHERE singleton=1;")?;
    tx.commit()?;
    Ok(())
}

#[cfg(test)]
pub(super) fn downgrade_agent_steer_for_test(connection: &Connection) {
    quote_text::downgrade_per_run_context_for_test(connection);
    if !agent_steer_schema_matches(connection).unwrap() {
        return;
    }
    let tx = connection.unchecked_transaction().unwrap();
    replace_v45_steer_author(&tx, THREAD_AUTHOR, USER_AUTHOR).unwrap();
    tx.execute_batch("DROP INDEX IF EXISTS automation_notification_pending_at;
        DELETE FROM schema_migration WHERE version IN (240,241);
        UPDATE rovai_data_contract SET projection_schema_version=189 WHERE projection_schema_version IN (190,191);").unwrap();
    tx.commit().unwrap();
}

fn input_columns(c: &Connection) -> bool {
    c.prepare("SELECT source_delivery_id FROM context_manifest LIMIT 0")
        .is_ok()
        && c.prepare("SELECT input_kind,input_sequence FROM runtime_input_delivery LIMIT 0")
            .is_ok()
        && c.prepare(
            "SELECT requested_mode,target_execution_epoch FROM camp_message_delivery LIMIT 0",
        )
        .is_ok()
}

pub(super) fn has_unique_columns(c: &Connection, table: &str, columns: &str) -> bool {
    c.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_index_list(?1) i WHERE i.[unique]=1 AND i.partial=0
        AND (SELECT group_concat(name,',') FROM pragma_index_info(i.name))=?2)",
        params![table, columns],
        |r| r.get(0),
    )
    .unwrap_or(false)
}

fn partial_unique_index(
    c: &Connection,
    table: &str,
    name: &str,
    columns: &str,
    predicate: &str,
) -> bool {
    let valid: bool = c
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM pragma_index_list(?1) i
        WHERE i.name=?2 AND i.[unique]=1 AND i.partial=1
        AND (SELECT group_concat(name,',') FROM pragma_index_info(i.name))=?3)
        AND NOT EXISTS(SELECT 1 FROM pragma_index_list(?1) i WHERE i.name<>?2 AND i.[unique]=1
            AND (SELECT group_concat(name,',') FROM pragma_index_info(i.name))=?3)",
            params![table, name, columns],
            |r| r.get(0),
        )
        .unwrap_or(false);
    valid
        && schema(c, "index", name).is_ok_and(|sql| {
            let normalized = sql
                .chars()
                .filter(|c| !c.is_ascii_whitespace())
                .collect::<String>()
                .to_ascii_lowercase();
            normalized
                .split_once("where")
                .is_some_and(|(_, tail)| tail.trim_end_matches(';') == predicate)
        })
}

pub(super) fn input_identity_schema_matches(c: &Connection) -> bool {
    input_columns(c)
        && !has_unique_columns(c, "context_manifest", "agent_run_id")
        && has_unique_columns(
            c,
            "runtime_input_delivery",
            "context_manifest_id,execution_epoch",
        )
        && has_unique_columns(
            c,
            "runtime_input_delivery",
            "agent_run_id,execution_epoch,input_sequence",
        )
        && !has_unique_columns(c, "runtime_input_delivery", "agent_run_id,execution_epoch")
        && partial_unique_index(
            c,
            "context_manifest",
            "context_manifest_initial_run",
            "agent_run_id",
            "source_delivery_idisnull",
        )
        && partial_unique_index(
            c,
            "context_manifest",
            "context_manifest_source_delivery",
            "source_delivery_id",
            "source_delivery_idisnotnull",
        )
        && partial_unique_index(
            c,
            "runtime_input_delivery",
            "runtime_input_initial_native_identity",
            "native_binding_id,native_input_id",
            "native_input_idisnotnullandinput_kind='start'",
        )
}

pub(super) fn retained_schema_matches(c: &Connection) -> bool {
    input_identity_schema_matches(c) && c.query_row("SELECT count(*)=4 FROM sqlite_master WHERE type='trigger' AND name IN
        ('context_manifest_source_immutable',
         'runtime_input_source_immutable','runtime_input_source_insert','agent_run_claim_context_immutable')", [], |r|r.get::<_,bool>(0)).unwrap_or(false)
        && schema(c,"table","context_manifest").is_ok_and(|s|s.contains("context_manifest_version = 39 AND formatter_version = 39 AND run_facts_schema_version = 10")
            && s.contains("context_manifest_version = 37 AND formatter_version = 37 AND run_facts_schema_version = 6")
            && s.contains("context_manifest_version = 37 AND formatter_version = 37 AND run_facts_schema_version = 10"))
}

#[cfg(all(test, feature = "extended-tests"))]
mod tests {
    use super::*;
    #[test]
    fn agent_steer_migration_preserves_historic_admission_and_rolls_back_atomically() {
        let mut db = crate::test_support::fresh_schema_database_fast_owned();
        downgrade_agent_steer_for_test(db.connection());
        let prior = schema(db.connection(), "trigger", MANIFEST_GUARD).unwrap();
        assert!(
            matches!(classify_database_contract(db.connection()).unwrap(),
            DatabaseContractClassification::SupportedMigrationSource(marker) if marker.projection_schema_version == 189)
        );
        let old_clause = v45_steer_clause(&prior).unwrap();
        let expected = prior.replacen(
            old_clause,
            &old_clause.replace(USER_AUTHOR, THREAD_AUTHOR),
            1,
        );
        db.connection().execute_batch("CREATE TEMP TRIGGER reject_240 BEFORE INSERT ON schema_migration WHEN NEW.version=240 BEGIN SELECT RAISE(ABORT,'fixture'); END;").unwrap();
        assert!(db.migrate().is_err());
        assert_eq!(
            schema(db.connection(), "trigger", MANIFEST_GUARD).unwrap(),
            prior
        );
        assert!(!db.schema_migration_applied(240).unwrap());
        db.connection()
            .execute_batch("DROP TRIGGER reject_240")
            .unwrap();
        db.migrate().unwrap();
        assert_eq!(
            v45_steer_clause(&schema(db.connection(), "trigger", MANIFEST_GUARD).unwrap()),
            v45_steer_clause(&expected)
        );
        assert!(connection_has_current_data_contract(db.connection()).unwrap());
    }
}

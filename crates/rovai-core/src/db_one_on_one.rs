//! A product shape on Thread and a Thread owner for the existing unpublished input queue.
use super::*;

const CONVERSATION_OWNER: &str = "conversation_id TEXT NOT NULL";
const THREAD_OWNER: &str = "conversation_id TEXT";
const SCOPE_GUARD: &str = "WHEN NOT EXISTS(";
const THREAD_SCOPE_GUARD: &str = "WHEN (NEW.thread_id IS NULL AND NOT EXISTS(";
const OLD_GUARD_END: &str = ")\n                BEGIN";
const THREAD_GUARD_END: &str = "))
                  OR (NEW.thread_id IS NOT NULL AND NOT EXISTS(
                        SELECT 1 FROM camp WHERE id=NEW.thread_id AND conversation_shape='one_on_one'
                            AND activation_state='active' AND archived_at IS NULL AND deletion_operation_id IS NULL))
                BEGIN";

pub(super) fn schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('camp') WHERE name='conversation_shape')
            AND EXISTS(SELECT 1 FROM sqlite_schema WHERE name='thread_pending_input_sequence')
            AND EXISTS(SELECT 1 FROM sqlite_schema WHERE name='camp_message_run_reply_sequence')",
        [],
        |row| row.get(0),
    )
}

pub(super) fn migrate(database: &mut Database) -> Result<()> {
    database
        .connection
        .execute_batch("PRAGMA foreign_keys=OFF")?;
    let result = (|| -> Result<()> {
        let tx = database
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute_batch(
            "ALTER TABLE camp ADD COLUMN conversation_shape TEXT NOT NULL DEFAULT 'group'
            CHECK(conversation_shape IN ('group','one_on_one'));",
        )?;
        rebuild_queue(&tx, true)?;
        tx.execute_batch(
            "CREATE UNIQUE INDEX thread_pending_input_sequence ON single_chat_pending_input(thread_id,enqueue_sequence)
                WHERE thread_id IS NOT NULL;
             CREATE INDEX camp_message_run_reply_sequence
                ON camp_message(camp_id,source_agent_run_id,sequence DESC)
                WHERE author_type='agent' AND tombstoned_at IS NULL AND source_agent_run_id IS NOT NULL;
             INSERT INTO schema_migration VALUES(239,datetime('now'));
             UPDATE rovai_data_contract SET projection_schema_version=189,updated_at=datetime('now') WHERE singleton=1;",
        )?;
        validate_migration_foreign_keys(&tx, &["single_chat_pending_input"])?;
        tx.commit()?;
        Ok(())
    })();
    let restored = database.connection.execute_batch("PRAGMA foreign_keys=ON");
    result?;
    restored?;
    Ok(())
}

const OWNER_COLUMNS: &str = "thread_id TEXT REFERENCES camp(id) ON DELETE CASCADE,
    thread_payload_json TEXT CHECK(thread_payload_json IS NULL OR json_type(thread_payload_json)='object'),";
const OWNER_CHECK: &str = ", CHECK (
    (conversation_id IS NOT NULL AND thread_id IS NULL AND thread_payload_json IS NULL)
    OR (conversation_id IS NULL AND thread_id IS NOT NULL AND thread_payload_json IS NOT NULL
        AND state IN ('queued','needs_repair'))
)";

fn rebuild_queue(tx: &Transaction<'_>, add_thread: bool) -> Result<()> {
    let table = "single_chat_pending_input";
    let mut ddl: String = tx.query_row(
        "SELECT sql FROM sqlite_schema WHERE type='table' AND name=?1",
        [table],
        |row| row.get(0),
    )?;
    let remove = if add_thread {
        ddl = ddl.replacen(CONVERSATION_OWNER, THREAD_OWNER, 1);
        ddl = ddl.replacen(
            "user_id TEXT NOT NULL,",
            &format!("user_id TEXT NOT NULL, {OWNER_COLUMNS}"),
            1,
        );
        let end = ddl
            .rfind(')')
            .context("Pending queue DDL has no closing delimiter")?;
        ddl.insert_str(end, OWNER_CHECK);
        &[][..]
    } else {
        ddl = ddl
            .replacen(THREAD_OWNER, CONVERSATION_OWNER, 1)
            .replace(&format!(" {OWNER_COLUMNS}"), "")
            .replace(OWNER_CHECK, "");
        &["thread_id", "thread_payload_json"][..]
    };
    let guard: String = tx.query_row(
        "SELECT sql FROM sqlite_schema WHERE name='single_chat_pending_input_scope_insert'",
        [],
        |row| row.get(0),
    )?;
    let guard = if add_thread {
        guard
            .replacen(SCOPE_GUARD, THREAD_SCOPE_GUARD, 1)
            .replace(OLD_GUARD_END, THREAD_GUARD_END)
    } else {
        guard
            .replacen(THREAD_SCOPE_GUARD, SCOPE_GUARD, 1)
            .replace(THREAD_GUARD_END, OLD_GUARD_END)
    };
    rebuild_table_v171(
        tx,
        table,
        &replacement_table_schema_v171(ddl, table),
        remove,
        &["single_chat_pending_input_scope_insert"],
    )?;
    tx.execute_batch(&guard)?;
    Ok(())
}

#[cfg(test)]
pub(super) fn downgrade_for_test(connection: &Connection) {
    steer::downgrade_agent_steer_for_test(connection);
    if !schema_matches(connection).unwrap() {
        return;
    }
    connection.execute_batch("PRAGMA foreign_keys=OFF").unwrap();
    let tx = connection.unchecked_transaction().unwrap();
    tx.execute_batch(
        "DROP INDEX thread_pending_input_sequence; DROP INDEX camp_message_run_reply_sequence;",
    )
    .unwrap();
    rebuild_queue(&tx, false).unwrap();
    tx.execute_batch("ALTER TABLE camp DROP COLUMN conversation_shape;
        DELETE FROM schema_migration WHERE version IN(238,239);
        UPDATE rovai_data_contract SET projection_schema_version=182 WHERE projection_schema_version=189;").unwrap();
    tx.commit().unwrap();
    connection.execute_batch("PRAGMA foreign_keys=ON").unwrap();
}

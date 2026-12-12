//! A continuation is an authorized input source on the existing Delivery, not a second queue.
use super::*;

#[cfg(test)]
const REQUEST_GUARDS: &[(&str, &str)] = &[
    (
        "camp_delivery_source_immutable",
        "CREATE TRIGGER camp_delivery_source_immutable
        BEFORE UPDATE OF source_kind,message_id ON camp_message_delivery
        WHEN NEW.source_kind IS NOT OLD.source_kind OR NEW.message_id IS NOT OLD.message_id
        BEGIN SELECT RAISE(ABORT, 'Delivery source is immutable'); END",
    ),
    (
        "camp_continuation_source_kind",
        "CREATE TRIGGER camp_continuation_source_kind
        BEFORE INSERT ON camp_run_continuation
        WHEN NOT EXISTS(SELECT 1 FROM camp_message_delivery WHERE id=NEW.delivery_id
            AND source_kind='continuation' AND message_id IS NULL)
        BEGIN SELECT RAISE(ABORT, 'Continuation requires an internal Delivery'); END",
    ),
];

#[cfg(test)]
const OBJECTS: &[(&str, &str)] = &[
    ("camp_run_continuation", "CREATE TABLE camp_run_continuation (
        delivery_id TEXT PRIMARY KEY REFERENCES camp_message_delivery(id) ON DELETE CASCADE,
        source_agent_run_id TEXT NOT NULL REFERENCES agent_run(id),
        use_new_session INTEGER NOT NULL CHECK(use_new_session IN (0,1))
    )"),
    ("camp_run_continuation_immutable", "CREATE TRIGGER camp_run_continuation_immutable
        BEFORE UPDATE ON camp_run_continuation BEGIN SELECT RAISE(ABORT, 'continuation authorization is immutable'); END"),
    ("agent_run_input_delivery_idx", "CREATE INDEX agent_run_input_delivery_idx ON agent_run_input(delivery_id)"),
    ("agent_run_input_delivery_owner", "CREATE TRIGGER agent_run_input_delivery_owner
        BEFORE INSERT ON agent_run_input WHEN EXISTS (
            SELECT 1 FROM agent_run_input AS prior WHERE prior.delivery_id=NEW.delivery_id
              AND (prior.agent_run_id<>NEW.agent_run_id OR NOT EXISTS (
                  SELECT 1 FROM camp_run_continuation WHERE delivery_id=NEW.delivery_id))
        ) BEGIN SELECT RAISE(ABORT, 'Delivery input belongs to one authorized Run'); END"),
];

const ORDINARY_INPUT_OWNER: &str = "CREATE TRIGGER agent_run_input_delivery_owner
    BEFORE INSERT ON agent_run_input WHEN EXISTS (
        SELECT 1 FROM agent_run_input WHERE delivery_id=NEW.delivery_id
    ) BEGIN SELECT RAISE(ABORT, 'Delivery already has a frozen input'); END";

pub(super) fn retired_schema_matches(connection: &Connection) -> rusqlite::Result<bool> {
    connection.query_row("SELECT NOT EXISTS(SELECT 1 FROM sqlite_schema
        WHERE name IN ('camp_run_continuation','camp_run_continuation_input','continuation_waiting_authorization'))
        AND NOT EXISTS(SELECT 1 FROM pragma_table_info('camp_message_delivery') WHERE name='continuation_authorization_id')
        AND EXISTS(SELECT 1 FROM sqlite_schema WHERE name='agent_run_input_delivery_owner' AND sql=?1)",
        [ORDINARY_INPUT_OWNER], |row| row.get(0))
}

pub(super) fn retire(db: &mut Database) -> Result<()> {
    let tx = db
        .connection
        .transaction_with_behavior(TransactionBehavior::Immediate)?;
    anyhow::ensure!(
        matches!(classify_database_contract(&tx)?,
        DatabaseContractClassification::SupportedMigrationSource(ref m) if m.projection_schema_version==180),
        "Ordinary redelivery requires schema 180"
    );
    let now = chrono::Utc::now().to_rfc3339();
    {
        let mut waiting = tx.prepare("SELECT d.camp_id, i.message_id, d.recipient_agent_id
            FROM camp_run_continuation_input i
            JOIN camp_message_delivery d ON d.id=i.delivery_id
            JOIN camp t ON t.id=d.camp_id AND t.deletion_operation_id IS NULL AND t.archived_at IS NULL
            JOIN camp_message m ON m.id=i.message_id AND m.camp_id=d.camp_id
            JOIN camp_member member ON member.camp_id=d.camp_id AND member.agent_id=d.recipient_agent_id
            JOIN agent_profile p ON p.id=member.agent_id
            WHERE d.status='waiting' AND d.source_kind='continuation'
              AND m.tombstoned_at IS NULL AND m.recall_state<>'withdrawn' AND m.content_revision=i.content_revision
              AND member.status='active' AND member.leave_requested_at IS NULL AND p.profile_status='present'
              AND NOT EXISTS(SELECT 1 FROM mission WHERE camp_id=d.camp_id AND status='completed')
            ORDER BY d.camp_id,d.queue_sequence,d.id,i.ordinal")?;
        let inputs = waiting
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                ))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        for (thread, message, recipient) in inputs {
            crate::delivery_queue::enqueue_message_if_absent(
                &tx, &thread, &message, &recipient, &now,
            )?;
        }
    }
    tx.execute("UPDATE camp_message_delivery SET status='cancelled',failure_code='continuation_converted',
        ended_at=?1,updated_at=?1,version=version+1 WHERE source_kind='continuation' AND status='waiting'",[&now])?;
    tx.execute_batch(
        "DROP TRIGGER agent_run_input_delivery_owner;
        DROP TRIGGER camp_run_continuation_immutable;
        DROP TABLE camp_run_continuation_input;
        DROP TABLE camp_run_continuation;
        DROP INDEX continuation_waiting_authorization;
        ALTER TABLE camp_message_delivery DROP COLUMN continuation_authorization_id;",
    )?;
    tx.execute_batch(ORDINARY_INPUT_OWNER)?;
    tx.execute_batch("INSERT INTO schema_migration VALUES(231,datetime('now'));
        UPDATE rovai_data_contract SET projection_schema_version=181,updated_at=datetime('now') WHERE singleton=1;")?;
    anyhow::ensure!(
        matches!(
            classify_database_contract(&tx)?,
            DatabaseContractClassification::Current(ref marker)
                | DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.projection_schema_version == 181
        ),
        "Ordinary redelivery failed schema admission"
    );
    tx.commit()?;
    Ok(())
}

#[cfg(test)]
pub(super) fn restore_requests_for_test(c: &Connection) {
    quote_text::downgrade_edited_messages_for_test(c);
    if !c
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM schema_migration WHERE version=231)",
            [],
            |r| r.get::<_, bool>(0),
        )
        .unwrap()
    {
        return;
    }
    let tx = c.unchecked_transaction().unwrap();
    tx.execute_batch(
        "DROP TRIGGER agent_run_input_delivery_owner;
        ALTER TABLE camp_message_delivery ADD COLUMN continuation_authorization_id TEXT;",
    )
    .unwrap();
    for (name, sql) in OBJECTS {
        if *name != "agent_run_input_delivery_idx" {
            tx.execute_batch(sql).unwrap();
        }
    }
    tx.execute_batch(REQUEST_GUARDS[1].1).unwrap();
    tx.execute_batch(message_mutations::CONTINUATION_INPUT_SCHEMA)
        .unwrap();
    tx.execute_batch("DELETE FROM schema_migration WHERE version=231;
        UPDATE rovai_data_contract SET projection_schema_version=180 WHERE singleton=1 AND projection_schema_version=181;").unwrap();
    tx.commit().unwrap();
}

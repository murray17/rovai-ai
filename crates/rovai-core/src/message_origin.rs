use std::collections::BTreeMap;

use rusqlite::Connection;
use serde::Serialize;

/// The public Thread where the sending Run executed. The ID survives Thread deletion.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ThreadRef {
    pub id: String,
    pub title: Option<String>,
}

pub(crate) fn for_messages(
    connection: &Connection,
    ids_json: &str,
) -> rusqlite::Result<BTreeMap<String, ThreadRef>> {
    let mut stmt = connection.prepare_cached(
        "SELECT m.id, m.origin_camp_id, origin.title
         FROM json_each(?1) ids JOIN camp_message m ON m.id=ids.value
         LEFT JOIN camp origin ON origin.id=m.origin_camp_id AND origin.deletion_operation_id IS NULL
         WHERE m.origin_camp_id IS NOT NULL AND m.tombstoned_at IS NULL AND m.recall_state <> 'withdrawn'")?;
    stmt.query_map([ids_json], |row| {
        Ok((
            row.get(0)?,
            ThreadRef {
                id: row.get(1)?,
                title: row.get(2)?,
            },
        ))
    })?
    .collect()
}

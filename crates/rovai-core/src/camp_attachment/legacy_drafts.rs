//! One-way handoff of Desktop input frozen by migration 163. No delivery or
//! execution is created here. The current editor owns any subsequent send.
use super::*;
use crate::camp_content::ComposerSegment;

// Called inside migration 163 with foreign keys disabled for the table rebuild.
pub(crate) fn freeze(tx: &Transaction<'_>) -> Result<()> {
    tx.execute_batch(
        "UPDATE camp_composer_draft SET client_id='desktop-upgrade' WHERE client_id='desktop';
         UPDATE prepared_attachment SET client_id='desktop-upgrade' WHERE client_id='desktop';
         UPDATE pending_camp_input SET client_id='desktop-upgrade'
            WHERE client_id='desktop' AND state IN ('queued', 'needs_repair');",
    )?;
    Ok(())
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Key {
    thread_id: ThreadId,
    pending_input_id: Option<String>,
    revision: i64,
}

pub fn list(database: &Database) -> Result<Vec<Key>> {
    let mut stmt = database.connection().prepare(
        "SELECT camp_id, NULL, revision, 0 AS position FROM camp_composer_draft
         WHERE client_id='desktop-upgrade'
         UNION ALL
         SELECT camp_id, id, revision, enqueue_sequence FROM pending_camp_input
         WHERE client_id='desktop-upgrade' AND state IN ('queued', 'needs_repair')
         ORDER BY camp_id, position",
    )?;
    Ok(stmt
        .query_map([], |row| {
            Ok(Key {
                thread_id: row.get(0)?,
                pending_input_id: row.get(1)?,
                revision: row.get(2)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoveredDraft {
    draft: ThreadComposerDraftView,
    // Only Main registers sources, using paths read from the original database.
    source_paths: HashMap<String, String>,
}

pub fn read(database: &Database, key: &Key) -> Result<RecoveredDraft> {
    let connection = database.connection();
    let thread = key.thread_id.as_str();
    let (body, document, sources, quotes, reply, required, updated_at, continuation, suppressed, touched) = connection.query_row(
        "SELECT body, structured_content_json, source_attachments_json, quotes_json,
                reply_to_camp_message_id, recipient_selection_required, updated_at,
                continuation_source_message_id, continuation_suppressed_source_message_id, recipient_selection_touched
         FROM camp_composer_draft WHERE camp_id=?1 AND client_id='desktop-upgrade'
             AND revision=?2 AND ?3 IS NULL
         UNION ALL
         SELECT '', structured_content_json, source_attachments_json, quotes_json,
                reply_to_camp_message_id, recipient_selection_required, updated_at, NULL, NULL, 1
         FROM pending_camp_input WHERE camp_id=?1 AND client_id='desktop-upgrade'
             AND revision=?2 AND id=?3 AND state IN ('queued','needs_repair')",
        params![thread, key.revision, key.pending_input_id],
        |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, Option<String>>(4)?,
                row.get::<_, bool>(5)?,
                row.get::<_, String>(6)?,
                row.get::<_, Option<String>>(7)?,
                row.get::<_, Option<String>>(8)?,
                row.get::<_, bool>(9)?,
            ))
        },
    )?;
    let mut content = parse_composer_document_json(&document)?;
    if content.segments.is_empty() && !body.is_empty() {
        content.segments.push(ComposerSegment::Text { text: body });
    }
    let sources = parse_source_attachments(&sources)?;
    let mut attachments: Vec<_> = sources
        .iter()
        .map(|source| source.view(LocalAttachmentAvailability::Unknown))
        .collect();
    let mut source_paths = sources
        .into_iter()
        .map(|source| (source.id, source.source_path))
        .collect::<HashMap<_, _>>();
    if key.pending_input_id.is_none() && source_paths.is_empty() {
        let root = database
            .path()
            .parent()
            .context("Missing data directory")?
            .join("camp-attachments");
        // Read saved metadata so an unavailable directory cannot hide the draft text.
        let mut stmt = connection.prepare(
            "SELECT id, display_name, storage_path, media_type, byte_size
             FROM prepared_attachment WHERE camp_id=?1 AND client_id='desktop-upgrade'
             ORDER BY ordinal, id",
        )?;
        let mut rows = stmt.query([thread])?;
        while let Some(row) = rows.next()? {
            let media: String = row.get(3)?;
            let source = LocalAttachmentSourceRef {
                id: row.get(0)?,
                display_name: row.get(1)?,
                source_path: row.get(2)?,
                kind: if media == DIRECTORY_MEDIA_TYPE {
                    LocalAttachmentKind::Directory
                } else {
                    LocalAttachmentKind::File
                },
                media_type: Some(media),
                observed_byte_size: Some(u64::try_from(row.get::<_, i64>(4)?)?),
                pasted_text_preview: None,
            };
            attachments.push(source.view(LocalAttachmentAvailability::Unknown));
            if validate_owned_path(&root, Path::new(&source.source_path)).is_ok() {
                source_paths.insert(source.id, source.source_path);
            }
        }
    }
    let continuation_intent = project_continuation_intent(
        connection,
        thread,
        ContinuationProjectionInput {
            stored_source_message_id: continuation.as_deref(),
            suppressed_source_message_id: suppressed.as_deref(),
            recipient_selection_touched: touched,
            content: &composer_document_to_content(&content)?,
            reply_to_camp_message_id: reply.as_deref(),
            has_attachments: !attachments.is_empty(),
        },
    )?;
    let draft = ThreadComposerDraftView {
        camp_id: thread.to_owned(),
        draft_id: None,
        body: render_composer_document_for_connection(connection, &content)?,
        content,
        quotes: crate::message_quote::parse_quotes(&quotes)?,
        revision: key.revision,
        attachments,
        reply_intent: project_reply_intent(database, thread, reply.as_deref(), required)?,
        continuation_intent,
        updated_at: Some(updated_at),
        expires_at: None,
    };
    Ok(RecoveredDraft {
        draft,
        source_paths,
    })
}

/// The client acknowledges each saved draft separately. A missed reply may be
/// retried without deleting a newer draft or the next queued item.
pub fn finish(database: &mut Database, key: &Key) -> Result<()> {
    let connection = database.connection_mut();
    if let Some(id) = &key.pending_input_id {
        connection.execute(
            "DELETE FROM pending_camp_input WHERE camp_id=?1 AND client_id='desktop-upgrade'
             AND revision=?2 AND id=?3 AND state IN ('queued','needs_repair')",
            params![key.thread_id, key.revision, id],
        )?;
    } else {
        connection.execute(
            "DELETE FROM camp_composer_draft WHERE camp_id=?1 AND client_id='desktop-upgrade' AND revision=?2",
            params![key.thread_id, key.revision],
        )?;
    }
    Ok(())
}

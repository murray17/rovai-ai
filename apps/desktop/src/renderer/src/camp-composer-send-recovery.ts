import type { ThreadComposerDraftView } from '@contracts'
import { composerRecipients, hasRecipientMention, needsRecipientChoice, receivingMemberIds, validateComposerDocument } from './composer-document'
import { emptyLocalThreadComposerDraft, loadLocalThreadComposerDraft, saveLocalThreadComposerDraft, withRecipient } from './camp-composer-local-store'

type Recovery = { submitted: unknown; previous: ThreadComposerDraftView; next: ThreadComposerDraftView }
const listeners = new Set<(recovery: Recovery) => void>()

export function onLocalThreadSendRecovered(listener: (recovery: Recovery) => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

// Compare owned submission data, independent of JSON property ordering. Local
// availability/probe metadata and the draft revision are not part of the command.
function equal(left: unknown, right: unknown): boolean {
  if (left === right) return true
  if (Array.isArray(left) && Array.isArray(right)) return left.length === right.length && left.every((value, index) => equal(value, right[index]))
  if (!object(left) || !object(right)) return false
  const keys = Object.keys(left)
  return keys.length === Object.keys(right).length && keys.every(key => Object.hasOwn(right, key) && equal(left[key], right[key]))
}

// Sending adds the recipient without rewriting the saved editor document: the continuation when nobody is mentioned, the usual
// receiver when everybody mentioned is unticked. Accept only that exact addition.
function addedRecipient({ content, continuationIntent: intent, replyIntent }: ThreadComposerDraftView, sent: unknown): string | null {
  if (!validateComposerDocument(sent)) return null
  const id = needsRecipientChoice(composerRecipients(content))
    ? receivingMemberIds(sent)[0]
    : intent && !intent.toLead && !replyIntent && !hasRecipientMention(content) && intent.recipient.agentId
  return id && equal(withRecipient(content, id), sent) ? id : null
}

export function localDraftMatchesSubmission(draft: ThreadComposerDraftView, submitted: unknown): boolean {
  if (!object(submitted) || submitted.threadId !== draft.threadId) return false
  return (equal(draft.content, submitted.content) || addedRecipient(draft, submitted.content) !== null)
    && equal(draft.quotes, submitted.quotes)
    && (draft.replyIntent?.replyToThreadMessageId ?? null) === submitted.replyToThreadMessageId
    && equal(draft.attachments.map(attachment => ({
      id: attachment.id, sourcePath: attachment.sourcePath, displayName: attachment.displayName,
      kind: attachment.kind, mediaType: attachment.mediaType, observedByteSize: attachment.byteSize,
      ...(attachment.pastedTextPreview !== undefined ? { pastedTextPreview: attachment.pastedTextPreview } : {})
    })), submitted.sourceAttachments)
}

/** Settles restored sends only. Live send promises retain the normal Composer path. */
export function recoverLocalThreadSend(submitted: unknown, result: unknown, storage?: Parameters<typeof loadLocalThreadComposerDraft>[1]): void {
  if (!object(submitted) || typeof submitted.threadId !== 'string' || !object(result)
    || !object(result.commandResult) || result.commandResult.status !== 'applied') return
  const previous = loadLocalThreadComposerDraft(submitted.threadId, storage)
  if (!previous || !localDraftMatchesSubmission(previous, submitted)) return
  // Never carry a candidate hidden by a reply or a deliberate choice of the lead into the next draft.
  const payload = result.commandResult.payload
  const continued = !previous.replyIntent && previous.continuationIntent && !previous.continuationIntent.toLead
    && addedRecipient(previous, submitted.content) === previous.continuationIntent.recipient.agentId
    && object(payload) && typeof payload.threadMessageId === 'string' && payload.threadMessageId
    ? { ...previous.continuationIntent, sourceThreadMessageId: payload.threadMessageId } : null
  const next = emptyLocalThreadComposerDraft(previous.threadId, previous.revision + 1, continued)
  saveLocalThreadComposerDraft(next, storage)
  // Storage alone cannot update an already-mounted Lexical editor. Notify its
  // coordinator synchronously before recovery releases the interaction gate.
  for (const listener of listeners) listener({ submitted, previous, next })
}

import { checkedQuotes, normalizeUserNote, quotesWithinLimit } from './quote-notes'
import {
  composerMemberMentionIds, composerRecipients, hasRecipientMention, memberCanReceive, needsRecipientChoice, receivingMemberIds, setMemberReceiving,
  validateComposerDocument
} from './composer-document'
import { isReferenceAtom, projectReference } from './thread-reference'
import type {
  ThreadComposerContinuationIntentView,
  ThreadComposerDraftView,
  ThreadMessageAttachmentView,
  ThreadSnapshot,
  ComposerDocument,
  MessageQuoteSnapshot
} from '@contracts'

const STORAGE_PREFIX = 'rovai.camp-composer-draft.v1:'
const MAX_STORED_DRAFT_BYTES = 4 * 1024 * 1024
export const MAX_LOCAL_COMPOSER_ATTACHMENTS = 10
const MAX_QUOTES = 32

type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
export type ComposerStorage = DraftStorage & Pick<Storage, 'key' | 'length'>

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function string(value: unknown, maximum = 1_048_576): value is string {
  return typeof value === 'string' && value.length <= maximum && !value.includes('\0')
}

function nullableString(value: unknown, maximum = 1_048_576): value is string | null {
  return value === null || string(value, maximum)
}

function uuid(value: unknown): value is string {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(value)
}

function isComposerDocument(value: unknown): value is ComposerDocument {
  return validateComposerDocument(value)
}

function isQuote(value: unknown): value is MessageQuoteSnapshot {
  if (!object(value) || !string(value.quoteId, 512)
    || !string(value.text) || value.format !== 'plain_text' || !string(value.capturedAt, 128)) return false
  if (value.version === 1 ? value.userNote !== undefined
    : value.version !== 2 || !string(value.userNote) || !value.userNote || value.userNote !== normalizeUserNote(value.userNote)) return false
  // Source labels are optional navigation hints, never a reason to lose saved text.
  if (value.source !== undefined && (!object(value.source) || !string(value.source.messageId, 512)
    || !string(value.source.campId, 512) || !['camp', 'single_chat'].includes(String(value.source.scope)))) delete value.source
  if (value.authorAtCapture !== undefined && (!object(value.authorAtCapture) || !string(value.authorAtCapture.displayName, 512)
    || !['user', 'agent'].includes(String(value.authorAtCapture.type)))) delete value.authorAtCapture
  return true
}

function isAttachment(value: unknown): value is ThreadMessageAttachmentView {
  return object(value)
    && uuid(value.id)
    && string(value.displayName, 512)
    && (value.kind === 'file' || value.kind === 'directory')
    && (value.fileCount === null || (Number.isInteger(value.fileCount) && Number(value.fileCount) >= 0))
    && nullableString(value.mediaType, 512)
    && (value.byteSize === null || (Number.isInteger(value.byteSize) && Number(value.byteSize) >= 0))
    && (value.previewKind === 'image' || value.previewKind === 'none')
    && ['unknown', 'available', 'missing', 'unreadable', 'kind_changed'].includes(String(value.availability))
    && (value.sourcePath === undefined || string(value.sourcePath, 16_384))
    && (value.pastedTextPreview === undefined || (typeof value.pastedTextPreview === 'string'
      && Array.from(value.pastedTextPreview).length <= 160))
}

function isReplyIntent(value: unknown): boolean {
  if (value === null) return true
  if (!object(value) || !string(value.replyToThreadMessageId, 512)
    || (value.targetState !== 'available' && value.targetState !== 'message_unavailable')
    || !nullableString(value.excerpt)
    || typeof value.recipientSelectionRequired !== 'boolean') return false
  if (value.author === null) return true
  return object(value.author)
    && ['user', 'agent', 'system'].includes(String(value.author.authorType))
    && string(value.author.authorId, 512)
    && string(value.author.displayName, 512)
    && ['available', 'unavailable', 'not_applicable'].includes(String(value.author.recipientAvailability))
}

function isContinuationIntent(value: unknown): value is ThreadComposerContinuationIntentView | null {
  if (value === null) return true
  return object(value)
    && string(value.sourceThreadMessageId, 512)
    && (value.toLead === undefined || value.toLead === true)
    && object(value.recipient)
    && string(value.recipient.agentId, 512)
    && string(value.recipient.displayName, 512)
    && (value.recipient.recipientAvailability === 'available'
      || value.recipient.recipientAvailability === 'unavailable')
    && typeof value.recipientSelectionRequired === 'boolean'
}

function isStoredDraft(value: unknown, threadId: string): value is ThreadComposerDraftView {
  return object(value)
    && value.threadId === threadId
    && string(value.body)
    && isComposerDocument(value.content)
    && Number.isInteger(value.revision)
    && Number(value.revision) >= 1
    && Array.isArray(value.quotes)
    && value.quotes.length <= MAX_QUOTES
    && value.quotes.every(isQuote)
    && quotesWithinLimit(value.quotes)
    && Array.isArray(value.attachments)
    && value.attachments.length <= MAX_LOCAL_COMPOSER_ATTACHMENTS
    && value.attachments.every(isAttachment)
    && isReplyIntent(value.replyIntent)
    && isContinuationIntent(value.continuationIntent)
    && nullableString(value.updatedAt, 128)
    && nullableString(value.expiresAt, 128)
}

export function composerDraftKey(threadId: string): string {
  return `${STORAGE_PREFIX}${threadId}`
}

function browserStorage(): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function localComposerDraftIds(storage: ComposerStorage | null = browserStorage()): string[] {
  const ids: string[] = []
  for (let i = 0; storage && i < storage.length; i++) {
    const key = storage.key(i)
    if (key?.startsWith(STORAGE_PREFIX)) ids.push(key.slice(STORAGE_PREFIX.length))
  }
  return ids
}

export function loadLocalThreadComposerDraft(
  threadId: string,
  storage: DraftStorage | null = browserStorage()
): ThreadComposerDraftView | null {
  if (!storage) return null
  const encoded = storage.getItem(composerDraftKey(threadId))
  if (!encoded || encoded.length > MAX_STORED_DRAFT_BYTES) return null
  try {
    const parsed: unknown = JSON.parse(encoded)
    // Preserve the established on-disk draft format and key across the public rename.
    if (object(parsed) && 'campId' in parsed && !('threadId' in parsed)) {
      parsed.threadId = parsed.campId
      delete parsed.campId
      if (object(parsed.replyIntent) && 'replyToCampMessageId' in parsed.replyIntent) {
        parsed.replyIntent.replyToThreadMessageId = parsed.replyIntent.replyToCampMessageId
        delete parsed.replyIntent.replyToCampMessageId
      }
      if (object(parsed.continuationIntent) && 'sourceCampMessageId' in parsed.continuationIntent) {
        parsed.continuationIntent.sourceThreadMessageId = parsed.continuationIntent.sourceCampMessageId
        delete parsed.continuationIntent.sourceCampMessageId
      }
    }
    // Older clients protect an unsupported document from overwrite but treat
    // unsupported quotes as an empty draft. Strip this storage-only version
    // marker before validating the composer document or giving it to the editor.
    const content = object(parsed) ? parsed.content : undefined
    const guarded = object(content) && content.quoteSnapshotVersion === 2
    if (guarded) delete content.quoteSnapshotVersion
    if (object(content) && !validateComposerDocument(content)) {
      throw new UnsupportedComposerDocumentError()
    }
    if (object(parsed) && Array.isArray(parsed.quotes) &&
      parsed.quotes.some(q => object(q) && typeof q.version === 'number' && q.version > 2)) {
      throw new UnsupportedComposerDocumentError()
    }
    if (object(parsed) && parsed.pendingRoster !== undefined) {
      const roster = parsed.pendingRoster
      if (!object(roster) || !Array.isArray(roster.memberAgentIds)
        || !roster.memberAgentIds.every(id => string(id, 512))
        || !string(roster.defaultLeadAgentId, 512) || typeof roster.explicit !== 'boolean'
        || (roster.team !== undefined && (!object(roster.team) || !string(roster.team.teamId, 512)
          || !Number.isSafeInteger(roster.team.expectedVersion)))) delete parsed.pendingRoster
    }
    if (isStoredDraft(parsed, threadId)) return parsed
    if (guarded) throw new UnsupportedComposerDocumentError()
    return null
  } catch (error) {
    if (error instanceof UnsupportedComposerDocumentError) throw error
    return null
  }
}

export class UnsupportedComposerDocumentError extends Error {
  constructor() { super('草稿来自不兼容的版本，原始内容已保留；请升级后恢复'); this.name = 'UnsupportedComposerDocumentError' }
}

export function localThreadComposerDraftIsEmpty(draft: ThreadComposerDraftView): boolean {
  return draft.content.segments.every((segment) => segment.kind === 'text' && !segment.text)
    && draft.quotes.length === 0
    && draft.attachments.length === 0
    && draft.replyIntent === null
    && draft.continuationIntent === null
}

// Pending input and operations that unmount the editor must fail if nothing can be persisted.
export function saveRequiredLocalThreadComposerDraft(
  draft: ThreadComposerDraftView,
  storage: DraftStorage | null = browserStorage()
): void {
  if (!storage) throw new Error('Local draft storage is unavailable')
  saveLocalThreadComposerDraft(draft, storage)
}

export function saveLocalThreadComposerDraft(
  draft: ThreadComposerDraftView,
  storage: DraftStorage | null = browserStorage()
): void {
  if (!storage) return
  loadLocalThreadComposerDraft(draft.threadId, storage)
  if (!validateComposerDocument(draft.content)) throw new Error('当前草稿格式无效，原始内容已保留')
  checkedQuotes(draft.quotes)
  if (draft.quotes.length > MAX_QUOTES || !draft.quotes.every(quote => isQuote({ ...quote }))) {
    throw new Error('quote.invalid_snapshot')
  }
  if (localThreadComposerDraftIsEmpty(draft)) {
    storage.removeItem(composerDraftKey(draft.threadId))
    return
  }
  const { threadId, replyIntent, continuationIntent, ...rest } = draft
  const encoded = JSON.stringify({
    ...rest,
    content: draft.quotes.some(quote => quote.version === 2)
      ? { ...draft.content, quoteSnapshotVersion: 2 }
      : draft.content,
    campId: threadId,
    replyIntent: replyIntent === null ? null : (() => {
      const { replyToThreadMessageId, ...rest } = replyIntent
      return { ...rest, replyToCampMessageId: replyToThreadMessageId }
    })(),
    continuationIntent: continuationIntent === null ? null : (() => {
      const { sourceThreadMessageId, ...rest } = continuationIntent
      return { ...rest, sourceCampMessageId: sourceThreadMessageId }
    })()
  })
  if (encoded.length > MAX_STORED_DRAFT_BYTES) {
    throw new Error('当前输入超过本机草稿保存上限。')
  }
  storage.setItem(composerDraftKey(draft.threadId), encoded)
}

export function clearLocalThreadComposerDraft(
  threadId: string,
  storage: DraftStorage | null = browserStorage()
): void {
  if (storage) { loadLocalThreadComposerDraft(threadId, storage); storage.removeItem(composerDraftKey(threadId)) }
}

export function composerBodyForContent(
  content: ComposerDocument,
  members: ThreadSnapshot['members']
): string {
  return content.segments.map((segment) => {
    if (segment.kind === 'text') return segment.text
    const atom = segment.atom
    if (atom.type === 'all_members') return '@所有成员'
    if (atom.type === 'skill') return `$${atom.nameAtSend}`
    if (atom.type === 'project_file_reference') return atom.labelFallback
    if (isReferenceAtom(atom)) return projectReference(atom)
    return `@${members.find((member) => member.agentId === atom.agentId)?.displayName
      ?? atom.labelFallback
      ?? atom.agentId}`
  }).join('')
}

// An explicit @ hides the continuation menu, but its selection is still the fallback
// when all mentioned people are unticked. A reply always suppresses continuation.
export function resolveLocalContinuation(
  draft: ThreadComposerDraftView | null,
  members: ThreadSnapshot['members']
) {
  const intent = draft?.continuationIntent
  const member = intent && members.find(item => item.agentId === intent.recipient.agentId)
  const unavailable = Boolean(intent && (!member || !memberCanReceive(member)))
  const eligible = !draft?.replyIntent && member && !member.isDefaultLead && !unavailable ? member.agentId : null
  const candidateId = draft && !hasRecipientMention(draft.content) ? eligible : null
  return {
    member,
    candidateId,
    selectedId: intent?.toLead ? null : candidateId,
    fallbackId: intent?.toLead ? null : eligible,
    unavailable
  }
}

/** A sole member or a draft mentioning only outsiders has an unambiguous fallback.
 * In a group with existing members mentioned, the user must keep one receiver. */
export function untickedRecipient(
  draft: ThreadComposerDraftView | null,
  members: ThreadSnapshot['members']
): string | null {
  if (!draft) return null
  const mentioned = composerMemberMentionIds(draft.content)
  if (!mentioned.length) return null
  const active = members.filter(member => member.membershipStatus === 'active')
  if (active.length > 1 && active.some(member => mentioned.includes(member.agentId))) return null
  return resolveLocalContinuation(draft, members).fallbackId
    ?? active.find(member => member.isDefaultLead && memberCanReceive(member))?.agentId
    ?? null
}

// Use an existing atom if possible. Never rewrite the stored document for delivery.
export function withRecipient(content: ComposerDocument, agentId: string): ComposerDocument {
  return composerMemberMentionIds(content).includes(agentId) ? setMemberReceiving(content, agentId, true) : {
    version: 2,
    segments: [
      { kind: 'atom', atom: { type: 'member', agentId } },
      { kind: 'text', text: ' ' },
      ...content.segments
    ]
  }
}

export function materializeLocalContinuation(
  draft: ThreadComposerDraftView,
  members: ThreadSnapshot['members']
): ThreadComposerDraftView {
  const selectedId = resolveLocalContinuation(draft, members).selectedId
    ?? (needsRecipientChoice(composerRecipients(draft.content)) ? untickedRecipient(draft, members) : null)
  if (!selectedId) return draft
  const content = withRecipient(draft.content, selectedId)
  return { ...draft, content, body: composerBodyForContent(content, members) }
}

export function emptyLocalThreadComposerDraft(
  threadId: string,
  revision = 1,
  continuationIntent: ThreadComposerContinuationIntentView | null = null
): ThreadComposerDraftView {
  return {
    threadId,
    body: '',
    content: { version: 2, segments: [] },
    quotes: [],
    revision,
    attachments: [],
    replyIntent: null,
    continuationIntent,
    updatedAt: null,
    expiresAt: null
  }
}

export function nextLocalThreadComposerDraftAfterSend(input: {
  sent: ThreadComposerDraftView
  threadMessageId: string | undefined
  addressedAgentIds: readonly string[]
  members: ThreadSnapshot['members']
}): ThreadComposerDraftView {
  const leadId = input.members.find((member) => member.isDefaultLead)?.agentId ?? null
  const ids = receivingMemberIds(input.sent.content)
  const broadcast = input.sent.content.segments.some((segment) =>
    segment.kind === 'atom' && segment.atom.type === 'all_members')
  const recipientId = !broadcast && ids.length === 1 && ids[0] !== leadId
    && input.addressedAgentIds.length === 1 && input.addressedAgentIds[0] === ids[0]
    ? ids[0]
    : null
  const recipient = input.members.find((member) => member.agentId === recipientId)
  const mention = input.sent.content.segments.find((segment) =>
    segment.kind === 'atom' && segment.atom.type === 'member' && segment.atom.agentId === recipientId)
  // An accepted Pending invitation can precede its membership projection. Keep
  // the accepted route; materialization still requires a current active member.
  const available = !recipient || memberCanReceive(recipient)
  const continuationIntent = recipientId && input.threadMessageId
    ? {
        sourceThreadMessageId: input.threadMessageId,
        recipient: {
          agentId: recipientId,
          displayName: recipient?.displayName
            ?? (mention?.kind === 'atom' && mention.atom.type === 'member' ? mention.atom.labelFallback : undefined)
            ?? recipientId,
          recipientAvailability: available ? 'available' as const : 'unavailable' as const
        },
        recipientSelectionRequired: false
      }
    : null
  return emptyLocalThreadComposerDraft(
    input.sent.threadId,
    input.sent.revision + 1,
    continuationIntent
  )
}

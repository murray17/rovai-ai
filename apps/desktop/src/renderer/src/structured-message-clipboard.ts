import { validProjectFileAtom } from './project-file-reference'
import type { ComposerDocument, ProjectFileReferenceAtom, StructuredThreadMessageContent, ThreadMessageView } from '@contracts'
import { isReferenceSegment, projectReference } from './thread-reference'

const CLIPBOARD_ATTRIBUTE = 'data-rovai-structured-camp-message-v1'
const CLIPBOARD_VERSION = 1
const MAX_PRIVATE_PAYLOAD_LENGTH = 2_000_000
const MAX_SEGMENT_COUNT = 10_000
const MAX_SEGMENT_TEXT_LENGTH = 1_000_000
const MAX_AGENT_ID_LENGTH = 512

export interface StructuredClipboardMember {
  agentId: string
  displayName: string
  mentionable?: boolean
}

export interface StructuredMessageClipboardData {
  text: string
  html: string
}

type PrivateClipboardSegment =
  | { kind: 'project_file_reference'; atom: ProjectFileReferenceAtom; fallbackText: string }
  | { kind: 'text'; text: string }
  | { kind: 'member_mention'; agentId: string; fallbackText: string }
  | { kind: 'all_members_mention'; fallbackText: '@所有队员' }
  | { kind: 'current_user_mention'; userId: 'local_user'; fallbackText: string }

interface PrivateClipboardPayload {
  version: 1
  content: PrivateClipboardSegment[]
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function encodeBase64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value)
  let binary = ''
  const chunkSize = 32_768
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary)
}

function decodeBase64Utf8(value: string): string {
  const binary = atob(value)
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0))
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
}

function privateSegmentText(segment: PrivateClipboardSegment): string {
  return segment.kind === 'text' ? segment.text : segment.fallbackText
}

function isPrivateClipboardSegment(value: unknown): value is PrivateClipboardSegment {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const segment = value as Record<string, unknown>
  if (segment.kind === 'project_file_reference') return typeof segment.atom === 'object' && segment.atom !== null && validProjectFileAtom(segment.atom as Record<string, unknown>) && segment.fallbackText === (segment.atom as ProjectFileReferenceAtom).labelFallback
  if (segment.kind === 'text') {
    return typeof segment.text === 'string' && segment.text.length <= MAX_SEGMENT_TEXT_LENGTH
  }
  if (segment.kind === 'member_mention') {
    return typeof segment.agentId === 'string'
      && segment.agentId.trim().length > 0
      && segment.agentId.length <= MAX_AGENT_ID_LENGTH
      && typeof segment.fallbackText === 'string'
      && segment.fallbackText.startsWith('@')
      && segment.fallbackText.length <= MAX_SEGMENT_TEXT_LENGTH
  }
  if (segment.kind === 'current_user_mention') {
    return segment.userId === 'local_user'
      && typeof segment.fallbackText === 'string'
      && segment.fallbackText.startsWith('@')
      && segment.fallbackText.length > 1
      && [...segment.fallbackText].length <= 33
      && !/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(segment.fallbackText)
  }
  return segment.kind === 'all_members_mention' && segment.fallbackText === '@所有队员'
}

function parsePrivateClipboardPayload(encoded: string): PrivateClipboardPayload | null {
  if (!encoded || encoded.length > MAX_PRIVATE_PAYLOAD_LENGTH) return null
  try {
    const parsed = JSON.parse(decodeBase64Utf8(encoded)) as unknown
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null
    const payload = parsed as Record<string, unknown>
    if (
      payload.version !== CLIPBOARD_VERSION
      || !Array.isArray(payload.content)
      || payload.content.length === 0
      || payload.content.length > MAX_SEGMENT_COUNT
      || !payload.content.every(isPrivateClipboardSegment)
      || !payload.content.some((segment) => segment.kind !== 'text')
    ) return null
    return payload as unknown as PrivateClipboardPayload
  } catch {
    return null
  }
}

function privatePayloadFromHtml(html: string): PrivateClipboardPayload | null {
  if (!html || html.length > MAX_PRIVATE_PAYLOAD_LENGTH * 2) return null
  const attributePattern = new RegExp(`\\b${CLIPBOARD_ATTRIBUTE}\\s*=\\s*(["'])([^"']+)\\1`, 'i')
  const encoded = attributePattern.exec(html)?.[2]
  return encoded ? parsePrivateClipboardPayload(encoded) : null
}

// Avoid encoding clipboard HTML while rendering each row. Quotes and notes
// are separate from the body and never supply copy text.
export function hasMessageCopyText(
  message: Pick<ThreadMessageView, 'body' | 'content' | 'attachments'>,
  runtimeImages: readonly { displayName: string }[] = []
): boolean {
  return Boolean(message.body.trim()
    || message.content?.some(segment => segment.kind !== 'text')
    || message.attachments.some(attachment => attachment.displayName.trim())
    || runtimeImages.some(image => image.displayName.trim()))
}

export function createStructuredMessageClipboardData(
  content: StructuredThreadMessageContent | null,
  members: readonly StructuredClipboardMember[],
  currentUserName = '你'
): StructuredMessageClipboardData | null {
  if (!content?.some((segment) => segment.kind !== 'text')) return null
  const memberById = new Map(members.map((member) => [member.agentId, member]))
  const privateContent: PrivateClipboardSegment[] = content.map((segment) => {
    if (segment.kind === 'project_file_reference') return { kind: 'project_file_reference', atom: { type: 'project_file_reference', threadId: segment.threadId, rawReference: segment.rawReference, labelFallback: segment.labelAtSend, ...(segment.targetKind ? { targetKind: segment.targetKind } : {}) }, fallbackText: segment.labelAtSend }
    if (isReferenceSegment(segment)) return { kind: 'text', text: projectReference(segment) }
    if (segment.kind === 'text') return segment
    if (segment.kind === 'all_members_mention') {
      return { kind: 'all_members_mention', fallbackText: '@所有队员' }
    }
    if (segment.kind === 'current_user_mention') {
      return { kind: 'current_user_mention', userId: 'local_user', fallbackText: `@${currentUserName}` }
    }
    if (segment.kind === 'skill_mention') {
      // Paste is intentionally identity-free: a copied Skill token becomes
      // ordinary slash text and can never be reverse-parsed into a selection.
      return { kind: 'text', text: `/${segment.nameAtSend}` }
    }
    if (segment.kind === 'external_quote') {
      const attachments = segment.attachmentSummaries
        .map((attachment) => `\n[附件] ${attachment.name}${attachment.mediaType ? ` (${attachment.mediaType})` : ''}`)
        .join('')
      return {
        kind: 'text',
        text: `[外部引用]\n${segment.senderDisplayName}：\n${segment.body}${attachments}`
      }
    }
    return {
      kind: 'member_mention',
      agentId: segment.agentId,
      fallbackText: `@${memberById.get(segment.agentId)?.displayName ?? '不可用队员'}`
    }
  })
  if (
    privateContent[0]?.kind === 'current_user_mention'
    && privateContent.slice(1).some((segment) => privateSegmentText(segment).length > 0)
  ) {
    privateContent.splice(1, 0, { kind: 'text', text: ' ' })
  }
  const text = privateContent.map(privateSegmentText).join('')
  const payload: PrivateClipboardPayload = {
    version: CLIPBOARD_VERSION,
    content: privateContent
  }
  const encoded = encodeBase64Utf8(JSON.stringify(payload))
  return {
    text,
    html: `<span ${CLIPBOARD_ATTRIBUTE}="${encoded}" style="white-space: pre-wrap">${escapeHtml(text)}</span>`
  }
}

export function readStructuredMessageClipboardContent(
  html: string,
  plainText: string,
  members: readonly StructuredClipboardMember[]
): StructuredThreadMessageContent | null {
  const payload = privatePayloadFromHtml(html)
  if (!payload || payload.content.map(privateSegmentText).join('') !== plainText) return null
  const mentionableMemberIds = new Set(
    members.filter((member) => member.mentionable !== false).map((member) => member.agentId)
  )
  return payload.content.map((segment) => {
    if (segment.kind === 'project_file_reference') return { kind: 'text', text: segment.fallbackText }
    if (segment.kind === 'text') return segment
    if (segment.kind === 'all_members_mention') return { kind: 'all_members_mention' }
    if (segment.kind === 'current_user_mention') {
      return { kind: 'text', text: segment.fallbackText }
    }
    if (mentionableMemberIds.has(segment.agentId)) {
      return { kind: 'member_mention', agentId: segment.agentId }
    }
    return { kind: 'text', text: segment.fallbackText }
  })
}

/** Private HTML survives application message-copy APIs that cannot write custom MIME. */
export function readStructuredMessageComposerDocument(html: string, plainText: string): ComposerDocument | null {
  const payload = privatePayloadFromHtml(html)
  if (!payload || payload.content.map(privateSegmentText).join('') !== plainText) return null
  return { version: 2, segments: payload.content.map(segment => {
    if (segment.kind === 'project_file_reference') return { kind: 'atom', atom: { ...segment.atom } }
    if (segment.kind === 'member_mention') return { kind: 'atom', atom: { type: 'member', agentId: segment.agentId, labelFallback: segment.fallbackText.slice(1) } }
    if (segment.kind === 'all_members_mention') return { kind: 'atom', atom: { type: 'all_members' } }
    return { kind: 'text', text: privateSegmentText(segment) }
  }) }
}

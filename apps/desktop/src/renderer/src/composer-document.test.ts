import type { ComposerDocument } from '@contracts'
import { describe, expect, it } from 'vitest'
import {
  cloneComposerDocument,
  composerAddress,
  composerClipboardDocument,
  composerRecipients,
  needsRecipientChoice,
  receivingMemberIds,
  setMemberReceiving,
  composerDocumentsEqualDirect,
  composerDocumentFromLegacyContent,
  composerDocumentStatus,
  composerDocumentToPlainText,
  composerDocumentToStructuredContent,
  normalizeComposerDocument,
  parseComposerClipboardDocument,
  recoverComposerClipboardDocument,
  validateComposerDocument
} from './composer-document'

const members = [{ agentId: 'agent-a', displayName: '洛可', mentionable: true }]
const skills = [{
  id: 'skill-review',
  name: 'review-pr',
  description: '检查改动',
  origin: 'official' as const
}]

describe('ComposerDocument V2', () => {
  it('separates visible mentions from recipients and restores first-mention order on a new @', () => {
    const both = composerDocumentFromLegacyContent([
      { kind: 'member_mention', agentId: 'b' },
      { kind: 'member_mention', agentId: 'a' },
      { kind: 'member_mention', agentId: 'b' }
    ])
    const selected = setMemberReceiving(both, 'b', false)
    expect(composerRecipients(selected)).toEqual({
      hasAllMembers: false, memberAgentIds: ['b', 'a'], receivingMemberAgentIds: ['a']
    })
    expect(composerDocumentsEqualDirect(both, selected)).toBe(false)
    expect(validateComposerDocument(selected)).toBe(true)
    expect(cloneComposerDocument(selected)).toEqual(selected)
    expect(parseComposerClipboardDocument(JSON.stringify(selected))).toEqual(selected)
    expect(composerClipboardDocument(selected)).toEqual(both)
    expect(setMemberReceiving(selected, 'b', true)).toEqual(both)
    const content = composerDocumentToStructuredContent(selected)
    expect(content).toEqual([
      { kind: 'member_mention', agentId: 'b', mentionOnly: true },
      { kind: 'member_mention', agentId: 'a' },
      { kind: 'member_mention', agentId: 'b', mentionOnly: true }
    ])
    expect(composerDocumentFromLegacyContent(content)).toEqual(selected)
    expect(receivingMemberIds(composerDocumentFromLegacyContent([
      ...content, { kind: 'member_mention', agentId: 'b' }
    ]))).toEqual(['b', 'a'])
  })

  it('keeps exclusions when deleting the last recipient or temporarily broadcasting', () => {
    const b = { kind: 'member_mention', agentId: 'b', mentionOnly: true } as const
    const a = { kind: 'member_mention', agentId: 'a' } as const
    const c = { kind: 'member_mention', agentId: 'c' } as const
    const empty = composerRecipients(composerDocumentFromLegacyContent([b]))
    expect(needsRecipientChoice(empty)).toBe(true)
    expect(composerAddress(empty, [], 'lead')).toEqual({ addressMode: 'explicit', addressedAgentIds: [] })
    expect(needsRecipientChoice(composerRecipients(composerDocumentFromLegacyContent([])))).toBe(false)
    const broadcast = composerDocumentFromLegacyContent([b, { kind: 'all_members_mention' }])
    expect(needsRecipientChoice(composerRecipients(broadcast))).toBe(false)
    expect(needsRecipientChoice(composerRecipients({ ...broadcast, segments: broadcast.segments.slice(0, 1) }))).toBe(true)
    const before = composerDocumentFromLegacyContent([a, b, c])
    const after = composerDocumentFromLegacyContent([b, c])
    expect(receivingMemberIds({ ...before, segments: before.segments.slice(1) })).toEqual(['c'])
    expect(receivingMemberIds(after)).toEqual(['c'])
  })

  it('compares canonical documents directly without normalizing or stringifying them', () => {
    const canonical = {
      version: 2 as const,
      segments: [
        { kind: 'text' as const, text: '请 ' },
        {
          kind: 'atom' as const,
          atom: { type: 'member' as const, agentId: 'agent-a', labelFallback: '洛可' }
        }
      ]
    }

    expect(composerDocumentsEqualDirect(canonical, canonical)).toBe(true)
    expect(composerDocumentsEqualDirect(canonical, {
      ...canonical,
      segments: [
        canonical.segments[0],
        {
          kind: 'atom',
          atom: { type: 'member', agentId: 'agent-a', labelFallback: '新洛可' }
        }
      ]
    })).toBe(false)
    expect(composerDocumentsEqualDirect(canonical, {
      version: 2,
      segments: [{ kind: 'text', text: '请 ' }, { kind: 'text', text: '' }, canonical.segments[1]]
    })).toBe(false)
  })

  it('normalizes empty and adjacent text while preserving Atom identity', () => {
    expect(normalizeComposerDocument({
      version: 2,
      segments: [
        { kind: 'text', text: '请 ' },
        { kind: 'text', text: '' },
        { kind: 'text', text: '让 ' },
        { kind: 'atom', atom: { type: 'member', agentId: 'agent-a' } },
        { kind: 'text', text: ' 检查' }
      ]
    })).toEqual({
      version: 2,
      segments: [
        { kind: 'text', text: '请 让 ' },
        { kind: 'atom', atom: { type: 'member', agentId: 'agent-a' } },
        { kind: 'text', text: ' 检查' }
      ]
    })
  })

  it('converts the legacy authoring shape one way and projects messages at send time', () => {
    const document = composerDocumentFromLegacyContent([
      { kind: 'text', text: '请 ' },
      { kind: 'member_mention', agentId: 'agent-a' },
      { kind: 'all_members_mention' },
      { kind: 'skill_mention', skillId: 'skill-review', nameAtSend: 'review-pr' }
    ])

    expect(document).toEqual({
      version: 2,
      segments: [
        { kind: 'text', text: '请 ' },
        { kind: 'atom', atom: { type: 'member', agentId: 'agent-a' } },
        { kind: 'atom', atom: { type: 'all_members' } },
        {
          kind: 'atom',
          atom: { type: 'skill', skillId: 'skill-review', nameAtSend: 'review-pr' }
        }
      ]
    })
    expect(composerDocumentToStructuredContent(document)).toEqual([
      { kind: 'text', text: '请 ' },
      { kind: 'member_mention', agentId: 'agent-a' },
      { kind: 'all_members_mention' },
      { kind: 'skill_mention', skillId: 'skill-review', nameAtSend: 'review-pr' }
    ])
  })

  it('derives plain text from current Member names and stable Skill names', () => {
    expect(composerDocumentToPlainText({
      version: 2,
      segments: [
        { kind: 'atom', atom: { type: 'member', agentId: 'agent-a', labelFallback: '旧名字' } },
        { kind: 'text', text: ' 使用 ' },
        {
          kind: 'atom',
          atom: { type: 'skill', skillId: 'skill-review', nameAtSend: 'review-pr' }
        },
        { kind: 'text', text: '\n下一项' }
      ]
    }, members)).toBe('@洛可 使用 /review-pr\n下一项')
  })

  it('validates the V2 envelope, Atom identities and Skill snapshot names', () => {
    for (const nameAtSend of ['Native_Name', '中文 技能', 'n'.repeat(80)]) {
      for (const skillId of ['native:registered', 'rovai:managed']) {
        expect(validateComposerDocument({ version: 2, segments: [{ kind: 'atom', atom: { type: 'skill', skillId, nameAtSend } }] }))
          .toBe(skillId.startsWith('native:'))
      }
    }
    expect(validateComposerDocument({ version: 2, segments: [] })).toBe(true)
    expect(validateComposerDocument({ version: 1, segments: [] })).toBe(false)
    expect(validateComposerDocument({
      version: 2,
      segments: [{ kind: 'atom', atom: { type: 'member', agentId: ' agent-a' } }]
    })).toBe(false)
    expect(validateComposerDocument({
      version: 2,
      segments: [{
        kind: 'atom',
        atom: { type: 'skill', skillId: 'skill-review', nameAtSend: '**review**' }
      }]
    })).toBe(false)
    expect(validateComposerDocument({ version: 2, segments: [], selection: {} })).toBe(false)
    expect(validateComposerDocument({
      version: 2,
      segments: [{
        kind: 'atom',
        atom: { type: 'member', agentId: 'agent-a', presentationState: 'available' }
      }]
    })).toBe(false)
    expect(validateComposerDocument({
      version: 2,
      segments: [{ kind: 'atom', atom: { type: 'member', agentId: 'agent\u0000a' } }]
    })).toBe(false)
    expect(validateComposerDocument({
      version: 2,
      segments: [{ kind: 'atom', atom: { type: 'member', agentId: '界'.repeat(86) } }]
    })).toBe(false)
    expect(validateComposerDocument({
      version: 2,
      segments: [{
        kind: 'atom',
        atom: { type: 'member', agentId: 'agent-a', labelFallback: '𠮷'.repeat(121) }
      }]
    })).toBe(false)
  })

  it('fails closed instead of dropping Core-owned legacy message segments', () => {
    expect(() => composerDocumentFromLegacyContent([
      { kind: 'current_user_mention', userId: 'local_user' }
    ])).toThrow('cannot migrate')
  })

  it('preserves source identity for unavailable Skills when restoring clipboard content', () => {
    const encoded = JSON.stringify({
      version: 2,
      segments: [
        { kind: 'atom', atom: { type: 'member', agentId: 'agent-a' } },
        { kind: 'text', text: ' /literal ' },
        { kind: 'atom', atom: { type: 'member', agentId: 'agent-missing', labelFallback: '离队成员' } },
        {
          kind: 'atom',
          atom: { type: 'skill', skillId: 'skill-missing', nameAtSend: 'old-skill' }
        }
      ]
    })
    const parsed = parseComposerClipboardDocument(encoded)

    expect(parsed).not.toBeNull()
    expect(recoverComposerClipboardDocument(parsed!, members, skills)).toEqual({
      version: 2,
      segments: [
        { kind: 'atom', atom: { type: 'member', agentId: 'agent-a' } },
        { kind: 'text', text: ' /literal @离队成员' },
        { kind: 'atom', atom: { type: 'skill', skillId: 'skill-missing', nameAtSend: 'old-skill' } }
      ]
    })
    expect(parseComposerClipboardDocument('[{"kind":"member_mention","agentId":"agent-a"}]'))
      .toBeNull()
  })

  it('reports only small local status and treats whitespace as empty', () => {
    expect(composerDocumentStatus({
      version: 2,
      segments: [
        { kind: 'text', text: ' \n' },
        { kind: 'atom', atom: { type: 'all_members' } },
        {
          kind: 'atom',
          atom: { type: 'skill', skillId: 'missing', nameAtSend: 'missing-skill' }
        }
      ]
    }, members, skills)).toEqual({
      hasContent: true,
      hasExplicitRecipient: true,
      hasAllMembers: true,
      hasUnavailableAtom: false,
      memberAgentIds: [],
      receivingMemberAgentIds: []
    })
  })

  it('keeps every member atom while deriving each invitation identity once', () => {
    const document = {
      version: 2 as const,
      segments: [
        { kind: 'atom' as const, atom: { type: 'member' as const, agentId: 'agent_1', labelFallback: 'Alice' } },
        { kind: 'text' as const, text: ' 请看这一段 ' },
        { kind: 'atom' as const, atom: { type: 'member' as const, agentId: 'agent_1', labelFallback: 'Alice' } },
        { kind: 'atom' as const, atom: { type: 'member' as const, agentId: 'agent_2', labelFallback: 'Bob' } }
      ]
    }
    expect(composerDocumentStatus(document, members, skills).memberAgentIds).toEqual(['agent_1', 'agent_2'])
    expect(document.segments.filter((segment) => segment.kind === 'atom')).toHaveLength(3)
  })
})

// One document owner covers identity-preserving edit/copy/recall and routing isolation.
it('keeps reference identity through editing and clipboard without making it a recipient', () => {
  const threadId = 'rvcamp_01k87hrb9yfay8vvr14d2pf2db'
  const missionId = 'rvm_019abcde123470008000000000000001'
  const document: ComposerDocument = { version: 2, segments: [
    { kind: 'atom', atom: { type: 'thread_reference', threadId, labelFallback: '登录 [旧]' } },
    { kind: 'text', text: '检查' },
    { kind: 'atom', atom: { type: 'mission_reference', missionId, labelFallback: '登录\n使命' } }
  ] }
  expect(validateComposerDocument(document)).toBe(true)
  const recovered = recoverComposerClipboardDocument(parseComposerClipboardDocument(JSON.stringify(document))!, [], [])
  expect(recovered).toEqual(document)
  expect(recovered).not.toBe(document)
  expect(composerDocumentsEqualDirect(document, recovered)).toBe(true)
  const segments = composerDocumentToStructuredContent(document)
  expect(composerDocumentFromLegacyContent(segments)).toEqual(document)
  expect(composerDocumentToPlainText(document)).toContain(`[登录 \\[旧\\]](rovai://thread/${threadId})`)
  expect(composerDocumentToPlainText(document)).toContain(`[登录 使命](rovai://mission/${missionId})`)
  expect(composerDocumentStatus(document, members, skills)).toMatchObject({ hasExplicitRecipient: false, memberAgentIds: [] })
  for (const field of ['titleAtSend', 'body', 'sourceText']) {
    const forged = structuredClone(document)
    Object.assign((forged.segments[0] as { atom: object }).atom, { [field]: 'forged' })
    expect(parseComposerClipboardDocument(JSON.stringify(forged))).toBeNull()
  }
  const changed = structuredClone(document)
  Object.assign((changed.segments[0] as { atom: object }).atom, { labelFallback: '新标题' })
  expect(composerDocumentsEqualDirect(document, changed)).toBe(false)
  expect(parseComposerClipboardDocument(JSON.stringify({ ...document, version: 99 }))).toBeNull()
})

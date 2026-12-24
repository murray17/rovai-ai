import { checkedQuotes, updateUserNote } from './quote-notes'
import { validateComposerDocument } from './composer-document'
import type { ThreadComposerDraftView, ThreadSnapshot } from '@contracts'
import { describe, expect, it } from 'vitest'
import {
  clearLocalThreadComposerDraft,
  emptyLocalThreadComposerDraft,
  loadLocalThreadComposerDraft,
  materializeLocalContinuation,
  resolveLocalContinuation,
  nextLocalThreadComposerDraftAfterSend,
  saveLocalThreadComposerDraft
} from './camp-composer-local-store'
import { localDraftMatchesSubmission, onLocalThreadSendRecovered, recoverLocalThreadSend } from './camp-composer-send-recovery'

class MemoryStorage implements Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  readonly values = new Map<string, string>()
  getItem(key: string): string | null { return this.values.get(key) ?? null }
  setItem(key: string, value: string): void { this.values.set(key, value) }
  removeItem(key: string): void { this.values.delete(key) }
}

const members = [
  {
    agentId: 'lead', displayName: '队长', isDefaultLead: true,
    membershipStatus: 'active', profilePresence: 'present'
  },
  {
    agentId: 'reviewer', displayName: '审查员', isDefaultLead: false,
    membershipStatus: 'active', profilePresence: 'present'
  }
] as ThreadSnapshot['members']

describe('local Thread Composer drafts', () => {
  it('settles only the accepted matching public submission and preserves later edits and other Threads', () => {
    const storage = new MemoryStorage()
    const original: ThreadComposerDraftView = { ...emptyLocalThreadComposerDraft('thread-a', 4), body: '已发送',
      content: { version: 2, segments: [{ kind: 'text', text: '已发送' }, { kind: 'atom', atom: { type: 'thread_reference', threadId: 'rvcamp_01k87hrb9yfay8vvr14d2pf2db', labelFallback: '旧标题' } }, { kind: 'atom', atom: { type: 'mission_reference', missionId: 'rvm_019abcde123470008000000000000001', labelFallback: '登录\n使命' } }] },
      attachments: [{ id: '11111111-1111-4111-8111-111111111111', sourcePath: '/paste.txt', displayName: '粘贴内容-1.txt',
        kind: 'file', mediaType: 'text/plain', byteSize: 20_000, fileCount: 1, previewKind: 'none',
        availability: 'available', pastedTextPreview: '正文开头' }] }
    const submitted = { commandId: 'original', threadId: original.threadId, content: original.content,
      sourceAttachments: [{ id: original.attachments[0].id, sourcePath: '/paste.txt', displayName: '粘贴内容-1.txt',
        kind: 'file', mediaType: 'text/plain', observedByteSize: 20_000, pastedTextPreview: '正文开头' }],
      quotes: [], replyToThreadMessageId: null }
    const accepted = { commandResult: { status: 'applied', payload: { threadMessageId: 'message-a' } } }
    const other = { ...original, threadId: 'thread-b' }
    saveLocalThreadComposerDraft(other, storage)
    const recovered: string[] = []
    const unsubscribe = onLocalThreadSendRecovered(({ next }) => recovered.push(next.threadId))
    try {
      for (const result of [{ commandResult: { status: 'rejected' } }, { commandResult: null }, null]) {
        saveLocalThreadComposerDraft(original, storage)
        recoverLocalThreadSend(submitted, result, storage)
        expect(loadLocalThreadComposerDraft(original.threadId, storage)).toEqual(original)
      }
      const edits: ThreadComposerDraftView[] = [
        { ...original, content: { version: 2, segments: [{ kind: 'text', text: '后来修改' }] } },
        { ...original, replyIntent: { replyToThreadMessageId: 'new-reply', targetState: 'available', author: null, excerpt: null, recipientSelectionRequired: false } },
        { ...original, attachments: [{ id: '11111111-1111-4111-8111-111111111111', sourcePath: '/new', displayName: 'new', kind: 'file', mediaType: null, byteSize: 1, fileCount: 1, previewKind: 'none', availability: 'available' }] },
        { ...original, quotes: [{ version: 1, quoteId: 'new', source: { scope: 'camp', campId: original.threadId, messageId: 'source' }, authorAtCapture: { type: 'user', displayName: 'User' }, text: '新增引用', format: 'plain_text', capturedAt: '2026-10-17' }] }
      ]
      for (const edited of edits) {
        saveLocalThreadComposerDraft(edited, storage)
        recoverLocalThreadSend(submitted, accepted, storage)
        expect(loadLocalThreadComposerDraft(original.threadId, storage)).toEqual(edited)
      }
      expect(recovered).toEqual([])
      saveLocalThreadComposerDraft(original, storage)
      // Restored JSON need not retain the original property order.
      recoverLocalThreadSend({ ...submitted, content: { segments: original.content.segments, version: 2 } }, accepted, storage)
      expect(loadLocalThreadComposerDraft(original.threadId, storage)).toBeNull()
      expect(loadLocalThreadComposerDraft(other.threadId, storage)).toEqual(other)
      expect(recovered).toEqual([original.threadId])
    } finally { unsubscribe() }
  })

  it('matches a materialized continuation without treating a different recipient as the sent draft', () => {
    const draft: ThreadComposerDraftView = { ...emptyLocalThreadComposerDraft('thread-a'),
      content: { version: 2, segments: [{ kind: 'text', text: '继续' }] },
      continuationIntent: { sourceThreadMessageId: 'prior', recipient: { agentId: 'reviewer', displayName: 'Reviewer', recipientAvailability: 'available' }, recipientSelectionRequired: false } }
    const submitted = { threadId: draft.threadId, content: materializeLocalContinuation(draft, members).content,
      quotes: [], sourceAttachments: [], replyToThreadMessageId: null }
    expect(localDraftMatchesSubmission(draft, submitted)).toBe(true)
    expect(localDraftMatchesSubmission({ ...draft, continuationIntent: { ...draft.continuationIntent!, recipient: { ...draft.continuationIntent!.recipient, agentId: 'lead' } } }, submitted)).toBe(false)
  })

  it('keeps the optional lead choice locally and recovers only the submitted route', () => {
    const storage = new MemoryStorage()
    const draft: ThreadComposerDraftView = {
      ...emptyLocalThreadComposerDraft('thread-a'), body: '继续',
      content: { version: 2, segments: [{ kind: 'text', text: '继续' }] },
      continuationIntent: { sourceThreadMessageId: 'prior', recipientSelectionRequired: false,
        recipient: { agentId: 'reviewer', displayName: 'Reviewer', recipientAvailability: 'available' } }
    }
    const lead = { ...draft, continuationIntent: { ...draft.continuationIntent!, toLead: true as const } }
    const submitted = { threadId: draft.threadId, content: draft.content, quotes: [], sourceAttachments: [], replyToThreadMessageId: null }
    const continued = { ...submitted, content: materializeLocalContinuation(draft, members).content }
    const accepted = { commandResult: { status: 'applied', payload: { threadMessageId: 'new' } } }
    saveLocalThreadComposerDraft(lead, storage)
    expect(loadLocalThreadComposerDraft(lead.threadId, storage)).toEqual(lead)
    expect(materializeLocalContinuation(lead, members)).toBe(lead)
    expect(resolveLocalContinuation(lead, members)).toMatchObject({ candidateId: 'reviewer', selectedId: null })
    expect(localDraftMatchesSubmission(lead, continued)).toBe(false)
    recoverLocalThreadSend(continued, accepted, storage)
    expect(loadLocalThreadComposerDraft(lead.threadId, storage)).toEqual(lead)
    expect(localDraftMatchesSubmission(lead, submitted)).toBe(true)
    recoverLocalThreadSend(submitted, accepted, storage)
    expect(loadLocalThreadComposerDraft(lead.threadId, storage)).toBeNull()
    saveLocalThreadComposerDraft(draft, storage)
    expect(resolveLocalContinuation(loadLocalThreadComposerDraft(draft.threadId, storage), members).selectedId).toBe('reviewer')
    recoverLocalThreadSend(continued, accepted, storage)
    expect(loadLocalThreadComposerDraft(draft.threadId, storage)?.continuationIntent)
      .toEqual({ ...draft.continuationIntent, sourceThreadMessageId: 'new' })
    for (const atom of [{ type: 'member', agentId: 'lead' }, { type: 'all_members' }] as const) {
      const explicit: ThreadComposerDraftView = { ...draft, content: { version: 2, segments: [{ kind: 'atom', atom }] } }
      saveLocalThreadComposerDraft(explicit, storage)
      recoverLocalThreadSend({ ...submitted, content: explicit.content }, accepted, storage)
      expect(loadLocalThreadComposerDraft(draft.threadId, storage)).toBeNull()
    }
    for (const toLead of [false, null, 'true', 1]) {
      storage.setItem('rovai.camp-composer-draft.v1:thread-a', JSON.stringify({
        ...draft, continuationIntent: { ...draft.continuationIntent, toLead }
      }))
      expect(loadLocalThreadComposerDraft(draft.threadId, storage)).toBeNull()
    }
  })

  it('settles a fallback delivery after a Web reload without clearing newer edits', () => {
    const storage = new MemoryStorage()
    const original: ThreadComposerDraftView = {
      ...emptyLocalThreadComposerDraft('thread-a'), body: '@访客 明天',
      content: { version: 2, segments: [
        { kind: 'atom', atom: { type: 'member', agentId: 'guest', mentionOnly: true } },
        { kind: 'text', text: ' 明天' }
      ] }
    }
    const continuation = {
      sourceThreadMessageId: 'prior', recipientSelectionRequired: false,
      recipient: { agentId: 'reviewer', displayName: '审查员', recipientAvailability: 'available' as const }
    }
    for (const [intent, receiver] of [
      [null, 'lead'], [continuation, 'reviewer'], [{ ...continuation, toLead: true }, 'lead']
    ] as const) {
      const draft = { ...original, continuationIntent: intent }
      const sent = materializeLocalContinuation(draft, members)
      expect(sent.content.segments).toEqual([
        { kind: 'atom', atom: { type: 'member', agentId: receiver } },
        { kind: 'text', text: ' ' }, ...original.content.segments
      ])
      const submission = { threadId: draft.threadId, content: sent.content, quotes: [], sourceAttachments: [], replyToThreadMessageId: null }
      expect(localDraftMatchesSubmission(draft, submission)).toBe(true)
      expect(localDraftMatchesSubmission(draft, { ...submission, content: { version: 2, segments: [null] } })).toBe(false)
      expect(localDraftMatchesSubmission({
        ...draft, content: { version: 2, segments: [...draft.content.segments, { kind: 'text', text: '再改' }] }
      }, submission)).toBe(false)
      saveLocalThreadComposerDraft(draft, storage)
      recoverLocalThreadSend(submission, { commandResult: { status: 'applied', payload: { threadMessageId: 'new' } } }, storage)
      const remaining = loadLocalThreadComposerDraft(draft.threadId, storage)
      expect(remaining?.content.segments ?? []).toEqual([])
      expect(remaining?.continuationIntent?.recipient.agentId ?? null).toBe(receiver === 'lead' ? null : receiver)
    }
  })

  it('uses the sole member once and keeps the group minimum when an existing member was mentioned', () => {
    const draft: ThreadComposerDraftView = {
      ...emptyLocalThreadComposerDraft('thread-a'), body: '@队长 @访客',
      content: { version: 2, segments: [
        { kind: 'atom', atom: { type: 'member', agentId: 'lead', mentionOnly: true } },
        { kind: 'atom', atom: { type: 'member', agentId: 'guest', mentionOnly: true } }
      ] }
    }
    const sent = materializeLocalContinuation(draft, members.slice(0, 1))
    expect(sent.content.segments).toEqual([
      { kind: 'atom', atom: { type: 'member', agentId: 'lead' } }, draft.content.segments[1]
    ])
    expect(localDraftMatchesSubmission(draft, {
      threadId: draft.threadId, content: sent.content, quotes: [], sourceAttachments: [], replyToThreadMessageId: null
    })).toBe(true)
    expect(materializeLocalContinuation(draft, members)).toBe(draft)
    expect(materializeLocalContinuation(draft, [])).toBe(draft)
  })

  it('takes continuation eligibility from the current roster, including leave requests and promotions', () => {
    const draft = emptyLocalThreadComposerDraft('thread-a', 2, {
      sourceThreadMessageId: 'prior', recipientSelectionRequired: true,
      recipient: { agentId: 'reviewer', displayName: 'Reviewer', recipientAvailability: 'unavailable' }
    })
    const lead = { ...draft, continuationIntent: { ...draft.continuationIntent!, toLead: true as const } }
    expect(resolveLocalContinuation(draft, members)).toMatchObject({ selectedId: 'reviewer' })
    const promoted = [{ ...members[1], isDefaultLead: true }]
    expect(resolveLocalContinuation(draft, promoted)).toMatchObject({ candidateId: null })
    expect(materializeLocalContinuation(draft, promoted)).toBe(draft)
    for (const roster of [
      [members[0]], [{ ...members[1], membershipStatus: 'left' as const }],
      [{ ...members[1], profilePresence: 'away' as const }], [{ ...members[1], leaveRequestedAt: '2026-12-22' }]
    ]) {
      expect(resolveLocalContinuation(draft, roster)).toMatchObject({ candidateId: null, selectedId: null })
      expect(resolveLocalContinuation(lead, roster)).toMatchObject({ candidateId: null })
      expect(materializeLocalContinuation(draft, roster)).toBe(draft)
    }
    expect(nextLocalThreadComposerDraftAfterSend({
      sent: materializeLocalContinuation(draft, members), addressedAgentIds: ['reviewer'], threadMessageId: 'new',
      members: [members[0], { ...members[1], leaveRequestedAt: '2026-12-22' }]
    }).continuationIntent).toMatchObject({ recipient: { recipientAvailability: 'unavailable' }, recipientSelectionRequired: false })
  })

  it('keeps independent unsent state for each Thread and clears only the selected Thread', () => {
    const storage = new MemoryStorage()
    const campA: ThreadComposerDraftView = {
      ...emptyLocalThreadComposerDraft('camp-a'),
      body: '@审查员 检查迁移',
      content: {
        version: 2,
        segments: [
          { kind: 'atom', atom: { type: 'member', agentId: 'reviewer' } },
          { kind: 'text', text: ' 检查迁移' },
          { kind: 'atom', atom: { type: 'skill', skillId: 'review', nameAtSend: 'review' } }
        ]
      },
      attachments: [{
        id: '11111111-1111-4111-8111-111111111111', displayName: 'schema.png', kind: 'file', fileCount: 1,
        mediaType: 'image/png', byteSize: 12, previewKind: 'image',
        availability: 'available', sourcePath: '/tmp/schema.png'
      }],
      quotes: [{
        version: 1,
        quoteId: 'quote-a',
        source: { scope: 'camp', campId: 'camp-a', messageId: 'message-quote' },
        authorAtCapture: { type: 'agent', agentId: 'reviewer', displayName: '审查员' },
        text: '先检查这一段',
        format: 'plain_text',
        capturedAt: '2026-09-19T08:00:00Z',
      }],
      replyIntent: {
        replyToThreadMessageId: 'message-old', targetState: 'available',
        author: { authorType: 'agent', authorId: 'reviewer', displayName: '审查员', recipientAvailability: 'available' },
        excerpt: '旧消息', recipientSelectionRequired: false
      }
    }
    const campB = {
      ...emptyLocalThreadComposerDraft('camp-b'),
      body: '另一个会话',
      content: { version: 2 as const, segments: [{ kind: 'text' as const, text: '另一个会话' }] }
    }
    saveLocalThreadComposerDraft(campA, storage)
    saveLocalThreadComposerDraft(campB, storage)

    expect(loadLocalThreadComposerDraft('camp-a', storage)).toEqual(campA)
    expect(loadLocalThreadComposerDraft('camp-b', storage)).toEqual(campB)

    // A reopened browser restores the saved selection even without any source metadata.
    const withoutSource = { ...campA, quotes: campA.quotes.map(({ source, authorAtCapture, ...quote }) => quote) }
    saveLocalThreadComposerDraft(withoutSource, storage)
    expect(loadLocalThreadComposerDraft('camp-a', storage)).toEqual(withoutSource)
    const edit = { type: 'set_user_note' as const, quoteId: 'quote-a', userNote: ' \u0085 只解释\n细节  ' }
    const annotated = { ...withoutSource, quotes: updateUserNote(withoutSource.quotes, edit) }
    saveLocalThreadComposerDraft(annotated, storage)
    expect(loadLocalThreadComposerDraft('camp-a', storage)?.quotes[0]).toMatchObject({ version: 2, userNote: '只解释\n细节' })
    const rawContent = () => JSON.parse(storage.getItem('rovai.camp-composer-draft.v1:camp-a')!).content
    expect(validateComposerDocument(rawContent())).toBe(false)
    expect(rawContent().quoteSnapshotVersion).toBe(2)
    expect(loadLocalThreadComposerDraft('camp-a', storage)?.content).toEqual(campA.content)
    expect(updateUserNote(annotated.quotes, { ...edit, userNote: '\t' })).toEqual(withoutSource.quotes)
    expect(() => updateUserNote(annotated.quotes, { ...edit, quoteId: 'missing' })).toThrow('quote.not_found')
    const full = checkedQuotes([{ ...withoutSource.quotes[0], text: '🙂'.repeat(11_999) }])
    expect(updateUserNote(full, { ...edit, userNote: '好' })[0].version).toBe(2)
    expect(() => updateUserNote(full, { ...edit, userNote: '太长' })).toThrow('quote.limit_exceeded')
    expect(() => saveLocalThreadComposerDraft({ ...annotated, quotes: [
      { ...full[0], version: 2, userNote: '太长' }
    ] }, storage)).toThrow('quote.limit_exceeded')
    expect(loadLocalThreadComposerDraft('camp-a', storage)).toEqual(annotated)
    saveLocalThreadComposerDraft(withoutSource, storage)
    expect(rawContent()).toEqual(campA.content)
    expect(validateComposerDocument(rawContent())).toBe(true)

    clearLocalThreadComposerDraft('camp-a', storage)
    expect(loadLocalThreadComposerDraft('camp-a', storage)).toBeNull()
    expect(loadLocalThreadComposerDraft('camp-b', storage)).toEqual(campB)
  })

  it('rejects malformed local records instead of partially restoring them', () => {
    const storage = new MemoryStorage()
    storage.setItem('rovai.camp-composer-draft.v1:camp-a', JSON.stringify({
      ...emptyLocalThreadComposerDraft('camp-a'),
      content: { version: 2, segments: [{ kind: 'atom', atom: { type: 'member' } }] }
    }))
    const original = storage.getItem('rovai.camp-composer-draft.v1:camp-a')
    expect(() => loadLocalThreadComposerDraft('camp-a', storage)).toThrow('不兼容')
    expect(() => saveLocalThreadComposerDraft(emptyLocalThreadComposerDraft('camp-a'), storage)).toThrow('不兼容')
    expect(() => clearLocalThreadComposerDraft('camp-a', storage)).toThrow('不兼容')
    expect(storage.getItem('rovai.camp-composer-draft.v1:camp-a')).toBe(original)
    const future = JSON.stringify({ ...emptyLocalThreadComposerDraft('camp-a'), quotes: [{ version: 3 }] })
    storage.setItem('rovai.camp-composer-draft.v1:camp-a', future)
    expect(() => saveLocalThreadComposerDraft(emptyLocalThreadComposerDraft('camp-a'), storage)).toThrow('不兼容')
    expect(storage.getItem('rovai.camp-composer-draft.v1:camp-a')).toBe(future)
  })

  it('continues only the last accepted unique explicit non-Lead route', () => {
    const sent: ThreadComposerDraftView = {
      ...emptyLocalThreadComposerDraft('camp-a', 4),
      body: '@审查员 检查迁移',
      content: {
        version: 2,
        segments: [
          { kind: 'atom', atom: { type: 'member', agentId: 'reviewer' } },
          { kind: 'text', text: ' 检查迁移' }
        ]
      }
    }
    const next = nextLocalThreadComposerDraftAfterSend({
      sent,
      threadMessageId: 'message-1',
      addressedAgentIds: ['reviewer'],
      members
    })
    expect(next.continuationIntent).toMatchObject({
      sourceThreadMessageId: 'message-1',
      recipient: { agentId: 'reviewer', displayName: '审查员' }
    })

    const typed = {
      ...next,
      body: '还有数据库迁移也看看',
      content: { version: 2 as const, segments: [{ kind: 'text' as const, text: '还有数据库迁移也看看' }] }
    }
    const continued = materializeLocalContinuation(typed, members)
    expect(continued).toMatchObject({
      body: '@审查员 还有数据库迁移也看看',
    })
    expect(continued.content.segments[0]).toEqual({
      kind: 'atom', atom: { type: 'member', agentId: 'reviewer' }
    })

    const lead = {
      ...sent,
      content: { version: 2 as const, segments: [{ kind: 'atom' as const, atom: { type: 'member' as const, agentId: 'lead' } }] }
    }
    expect(nextLocalThreadComposerDraftAfterSend({
      sent: lead, threadMessageId: 'message-2', addressedAgentIds: ['lead'], members
    }).continuationIntent).toBeNull()
  })

  it('preserves an accepted invitation route until the membership projection arrives', () => {
    const pendingMembers = members.filter((member) => member.isDefaultLead)
    const next = nextLocalThreadComposerDraftAfterSend({
      sent: {
        ...emptyLocalThreadComposerDraft('camp-a'),
        content: { version: 2, segments: [
          { kind: 'atom', atom: { type: 'member', agentId: 'reviewer', labelFallback: '审查员' } }
        ] }
      },
      threadMessageId: 'first-message',
      addressedAgentIds: ['reviewer'],
      members: pendingMembers
    })
    expect(next.continuationIntent).toEqual({
      sourceThreadMessageId: 'first-message',
      recipient: { agentId: 'reviewer', displayName: '审查员', recipientAvailability: 'available' },
      recipientSelectionRequired: false
    })
    const storage = new MemoryStorage()
    saveLocalThreadComposerDraft(next, storage)
    expect(loadLocalThreadComposerDraft('camp-a', storage)).toEqual(next)
    const typed: ThreadComposerDraftView = {
      ...next, body: '继续', content: { version: 2, segments: [{ kind: 'text', text: '继续' }] }
    }
    expect(materializeLocalContinuation(typed, pendingMembers)).toEqual(typed)
    expect(materializeLocalContinuation(typed, members).body).toBe('@审查员 继续')
  })
})

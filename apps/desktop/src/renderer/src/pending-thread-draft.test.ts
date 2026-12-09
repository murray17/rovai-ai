import { describe, expect, it, vi } from 'vitest'
import { emptyLocalThreadComposerDraft, loadLocalThreadComposerDraft, saveLocalThreadComposerDraft, UnsupportedComposerDocumentError } from './camp-composer-local-store'
import { findProjectDraft, PendingThreadDraftPersistence } from './pending-thread-draft'

describe('Pending Thread draft recovery', () => {
  it('restores independent drafts, including attachment-only input, and releases visibility when cleared', async () => {
    const values = new Map<string, string>()
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) }, removeItem: (key: string) => { values.delete(key) } }
    const request = vi.fn(async () => ({ changed: true }))
    const persistence = new PendingThreadDraftPersistence({ request: request as never }, draft => saveLocalThreadComposerDraft(draft, storage))
    const first = { ...emptyLocalThreadComposerDraft('first'), body: 'keep my draft', content: { version: 2 as const, segments: [{ kind: 'text' as const, text: 'keep my draft' }] } }
    const second = { ...emptyLocalThreadComposerDraft('second'), attachments: [{ id: '11111111-1111-4111-8111-111111111111', displayName: 'image.png', kind: 'file' as const, fileCount: 1, mediaType: 'image/png', byteSize: 12, previewKind: 'image' as const, availability: 'available' as const, sourcePath: '/tmp/image.png' }] }
    await persistence.persist(first)
    await persistence.persist(second)
    expect(loadLocalThreadComposerDraft('first', storage)).toEqual(first)
    expect(loadLocalThreadComposerDraft('second', storage)).toEqual(second)
    await persistence.persist(first)
    expect(request).toHaveBeenCalledTimes(2)
    await persistence.persist(emptyLocalThreadComposerDraft('first'))
    expect(request).toHaveBeenLastCalledWith('threads.pendingDraft.setPresence', { threadId: 'first', present: false })
    expect(loadLocalThreadComposerDraft('first', storage)).toBeNull()
    expect(loadLocalThreadComposerDraft('second', storage)).toEqual(second)
  })

  it('reuses the most recently edited visible draft in the selected scope regardless of its roster', async () => {
    const row = (id: string, activationState = 'pending') => ({
      id, activationState, projectBindingKind: 'directory', projectPath: '/p', lastActivityAt: '2026-01-01'
    })
    const rows = [
      row('legacy'), row('older'), row('edited-to-group'), row('incompatible'), row('empty'), row('active', 'active'),
      { ...row('archived'), archivedAt: '2026-01-05' },
      { ...row('other-project'), projectPath: '/other' },
      { ...row('quick'), projectBindingKind: 'quick_chat', projectPath: '' }
    ]
    const request = vi.fn(async () => ({ threads: rows }))
    const ids = [...rows.map(thread => thread.id), 'hidden-on-this-client']
    const load = (id: string) => {
      if (id === 'incompatible') throw new UnsupportedComposerDocumentError()
      if (id === 'empty') return emptyLocalThreadComposerDraft(id)
      const draft = { ...emptyLocalThreadComposerDraft(id), body: 'unsent', updatedAt: id === 'older' ? null : '2026-01-04' }
      return id === 'legacy' ? draft : {
        ...draft, pendingRoster: { memberAgentIds: ['a', 'b'], defaultLeadAgentId: 'a', explicit: true }
      }
    }
    const client = { request: request as never }
    expect((await findProjectDraft(client, '/p', ids, load))?.id).toBe('edited-to-group')
    expect(request.mock.calls).toEqual([['navigation.threads', { threadIds: ids }]])
    expect((await findProjectDraft(client, '/p', ids, id => id === 'edited-to-group' ? null : load(id)))?.id).toBe('legacy')
    expect((await findProjectDraft(client, null, ids, load))?.id).toBe('quick')
    expect(await findProjectDraft(client, '/missing', ids, load)).toBeNull()
    rows.find(thread => thread.id === 'older')!.lastActivityAt = '2026-01-05'
    expect((await findProjectDraft(client, '/p', ids, load))?.id).toBe('older')
    request.mockRejectedValueOnce(new Error('offline'))
    await expect(findProjectDraft(client, '/p', ids, load)).rejects.toThrow('offline')
  })

  it('keeps local input after a retention failure and retries before acknowledging the save', async () => {
    const request = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ changed: true })
    const save = vi.fn()
    const persistence = new PendingThreadDraftPersistence({ request: request as never }, save)
    const draft = { ...emptyLocalThreadComposerDraft('first'), body: 'unsent work' }
    await expect(persistence.persist(draft)).rejects.toThrow('offline')
    expect(save).toHaveBeenCalledWith(draft)
    await persistence.persist(draft)
    expect(request).toHaveBeenCalledTimes(2)
    save.mockImplementationOnce(() => { throw new Error('quota') })
    await expect(persistence.persist(draft)).rejects.toThrow('quota')
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('keeps accepted activation across mounts without writing stale Pending presence', async () => {
    const request = vi.fn().mockRejectedValue(new Error('camp.pending_draft_unavailable'))
    const client = { request: request as never }
    const save = vi.fn()
    const persistence = new PendingThreadDraftPersistence(client, save)
    persistence.acknowledgeActivation('first')
    const remounted = new PendingThreadDraftPersistence(client, save)
    expect(remounted.isActivated('first')).toBe(true)
    const draft = { ...emptyLocalThreadComposerDraft('first'), body: 'follow-up' }
    await remounted.persist(draft)
    await remounted.persist(emptyLocalThreadComposerDraft('first'))
    expect(save).toHaveBeenCalledTimes(2)
    expect(request).not.toHaveBeenCalled()
    await expect(remounted.persist(emptyLocalThreadComposerDraft('second'))).rejects.toThrow('camp.pending_draft_unavailable')
    expect(new PendingThreadDraftPersistence({ request: request as never }, save).isActivated('first')).toBe(false)
  })
})

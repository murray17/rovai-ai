import { describe, expect, it, vi } from 'vitest'
import {
  clearLocalThreadComposerDraft, composerDraftKey, emptyLocalThreadComposerDraft, localComposerDraftIds,
  loadLocalThreadComposerDraft, saveLocalThreadComposerDraft, type ComposerStorage
} from '../../desktop/src/renderer/src/camp-composer-local-store'
import { recoverLocalThreadSend } from '../../desktop/src/renderer/src/camp-composer-send-recovery'
import { browserComposerStorage, discardCopiedComposerDrafts, legacyDraftRecovery } from './composer-storage'

function memory(): ComposerStorage {
  const data = new Map<string, string>()
  return {
    get length() { return data.size },
    key: index => [...data.keys()][index] ?? null,
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key)
  }
}

function write(storage: ComposerStorage, id: string, body: string) {
  const draft = emptyLocalThreadComposerDraft(id)
  draft.body = body
  draft.content.segments.push({ kind: 'text', text: body })
  saveLocalThreadComposerDraft(draft, storage)
  return draft
}

describe('public drafts in a Web editor', () => {
  it('isolates discovery, editing, refresh, send recovery and deletion even with copied storage', () => {
    const tab = memory()
    const first = browserComposerStorage('origin/owner/first', tab)
    const second = browserComposerStorage('origin/owner/second', tab)
    const a = write(first, 'same', 'A')
    expect(localComposerDraftIds(second)).toEqual([])
    expect(loadLocalThreadComposerDraft('same', second)).toBeNull()
    const b = write(second, 'same', 'B')
    write(second, 'pending', 'other')
    expect(localComposerDraftIds(first)).toEqual(['same'])
    expect(loadLocalThreadComposerDraft('same', browserComposerStorage('origin/owner/first', tab))).toEqual(a)
    expect(localComposerDraftIds(browserComposerStorage('origin/other/first', tab))).toEqual([])
    recoverLocalThreadSend({ threadId: 'same', content: a.content, sourceAttachments: [], quotes: [], replyToThreadMessageId: null },
      { commandResult: { status: 'applied' } }, first)
    expect(localComposerDraftIds(first)).toEqual([])
    clearLocalThreadComposerDraft('same', first)
    expect(loadLocalThreadComposerDraft('same', second)).toEqual(b)
    discardCopiedComposerDrafts('origin/owner/second', tab)
    expect(localComposerDraftIds(second)).toEqual([])
  })

  it('only moves an explicitly accepted, readable legacy draft and never overwrites newer input', async () => {
    const legacy = memory(), target = browserComposerStorage('a', memory())
    const request = vi.fn().mockResolvedValue({ threads: [{ id: 'visible' }, { id: 'edited' }, { id: 'changed' }] })
    write(legacy, 'private', 'Leave untouched')
    write(legacy, 'edited', 'Previous')
    const original = write(legacy, 'visible', 'Keep')
    write(legacy, 'changed', 'Before')
    legacy.setItem(composerDraftKey('damaged'), '{')
    legacy.setItem(composerDraftKey('future'), JSON.stringify({ content: { version: 999 } }))
    const restore = await legacyDraftRecovery({ request, composerStorage: target }, legacy)
    expect(localComposerDraftIds(target)).toEqual([])
    expect(loadLocalThreadComposerDraft('visible', legacy)).toEqual(original)
    expect(request).toHaveBeenCalledWith('navigation.threads', { threadIds: ['private', 'edited', 'visible', 'changed'] })
    write(target, 'edited', 'New')
    write(legacy, 'changed', 'After')
    const fail = vi.spyOn(target, 'setItem').mockImplementationOnce(() => { throw new Error('full') })
    expect(restore).toThrow('full')
    expect(loadLocalThreadComposerDraft('visible', legacy)).toEqual(original)
    fail.mockRestore()
    restore!()
    expect(loadLocalThreadComposerDraft('visible', target)).toEqual(original)
    expect(loadLocalThreadComposerDraft('edited', target)?.body).toBe('New')
    expect(loadLocalThreadComposerDraft('changed', target)).toBeNull()
    expect(loadLocalThreadComposerDraft('changed', legacy)?.body).toBe('After')
    expect(localComposerDraftIds(legacy)).toEqual(['private', 'edited', 'changed', 'damaged', 'future'])
    expect(localComposerDraftIds(browserComposerStorage('b', memory()))).toEqual([])
  })
})

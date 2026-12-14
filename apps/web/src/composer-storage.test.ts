import { describe, expect, it, vi } from 'vitest'
import {
  clearLocalThreadComposerDraft, composerDraftKey, emptyLocalThreadComposerDraft, localComposerDraftIds,
  loadLocalThreadComposerDraft, saveLocalThreadComposerDraft, type ComposerStorage
} from '../../desktop/src/renderer/src/camp-composer-local-store'
import { recoverLocalThreadSend } from '../../desktop/src/renderer/src/camp-composer-send-recovery'
import { browserComposerStorage, discardCopiedComposerDrafts, moveLegacyDrafts } from './composer-storage'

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

  it('moves readable, visible legacy drafts without replacing newer input and retries unfinished moves on reload', async () => {
    const legacy = memory(), target = browserComposerStorage('a', memory())
    const request = vi.fn()
      .mockResolvedValueOnce({ threads: [{ id: 'first' }, { id: 'second' }, { id: 'last' }] })
      .mockResolvedValueOnce({ threads: [{ id: 'second' }, { id: 'last' }] })
    const client = { request, composerStorage: target }
    write(legacy, 'private', 'Leave untouched')
    write(legacy, 'edited', 'Previous')
    write(target, 'edited', 'New')
    const first = write(legacy, 'first', 'Keep')
    const second = write(legacy, 'second', 'Retry')
    const last = write(legacy, 'last', 'Later')
    legacy.setItem(composerDraftKey('damaged'), '{')
    legacy.setItem(composerDraftKey('future'), JSON.stringify({ content: { version: 999 } }))

    const setItem = target.setItem
    vi.spyOn(target, 'setItem').mockImplementationOnce(setItem).mockImplementationOnce(() => { throw new Error('full') })
    await expect(moveLegacyDrafts(client, legacy)).rejects.toThrow('full')
    expect(request).toHaveBeenCalledWith('navigation.threads', { threadIds: ['private', 'first', 'second', 'last'] })
    expect(loadLocalThreadComposerDraft('first', target)).toEqual(first)
    expect(legacy.getItem(composerDraftKey('first'))).toBeNull()
    expect(loadLocalThreadComposerDraft('second', legacy)).toEqual(second)
    expect(loadLocalThreadComposerDraft('last', legacy)).toEqual(last)

    await moveLegacyDrafts(client, legacy)
    expect(loadLocalThreadComposerDraft('second', target)).toEqual(second)
    expect(loadLocalThreadComposerDraft('last', target)).toEqual(last)
    expect(loadLocalThreadComposerDraft('edited', target)?.body).toBe('New')
    expect(loadLocalThreadComposerDraft('edited', legacy)?.body).toBe('Previous')
    expect(localComposerDraftIds(legacy)).toEqual(['private', 'edited', 'damaged', 'future'])
    expect(localComposerDraftIds(target)).toEqual(['edited', 'first', 'second', 'last'])
  })

  it('skips the visibility request when there are no legacy drafts', async () => {
    const request = vi.fn()
    await moveLegacyDrafts({ request, composerStorage: browserComposerStorage('a', memory()) }, memory())
    expect(request).not.toHaveBeenCalled()
  })
})

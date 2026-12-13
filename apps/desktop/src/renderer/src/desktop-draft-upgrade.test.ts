import { afterEach, expect, it, vi } from 'vitest'
import {
  clearLocalThreadComposerDraft, emptyLocalThreadComposerDraft, loadLocalThreadComposerDraft,
  saveRequiredLocalThreadComposerDraft
} from './camp-composer-local-store'
import { desktopDraftUpgrade } from './desktop-draft-upgrade'

afterEach(() => vi.unstubAllGlobals())

it('restores each unsent input only after newer local edits, without publishing or replaying lost acknowledgements', async () => {
  const values = new Map<string, string>()
  let full = false
  const localStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (full) throw new Error('quota')
      values.set(key, value)
    },
    removeItem: (key: string) => { values.delete(key) }
  }
  const draft = (text: string) => ({
    ...emptyLocalThreadComposerDraft('thread'), body: text,
    content: { version: 2 as const, segments: [{ kind: 'text' as const, text }] }
  })
  const keys = [null, 'first', 'second'].map(pendingInputId => ({ threadId: 'thread', pendingInputId, revision: 1 }))
  let offline = true
  const request = vi.fn(async (method: string, key: typeof keys[number]) => {
    if (method === 'desktop.drafts.listLegacy') return [...keys]
    if (method === 'desktop.drafts.readLegacy') return draft(key.pendingInputId ?? 'old draft')
    if (method !== 'desktop.drafts.finishLegacy') throw new Error(method)
    if (offline) throw new Error('disconnected')
    keys.splice(keys.indexOf(key), 1)
  })
  vi.stubGlobal('window', { rovai: { request }, localStorage })
  const load = () => loadLocalThreadComposerDraft('thread')
  const restore = desktopDraftUpgrade()
  saveRequiredLocalThreadComposerDraft(draft('newer'))
  await restore('thread')
  expect(load()?.body).toBe('newer')
  clearLocalThreadComposerDraft('thread')
  full = true
  await restore('thread')
  expect(load()).toBeNull()
  expect(keys).toHaveLength(3)
  full = false
  await Promise.all([restore('thread'), restore()])
  expect(load()?.body).toBe('old draft')
  clearLocalThreadComposerDraft('thread')
  offline = false
  const restart = desktopDraftUpgrade()
  await restart('thread')
  expect(load()).toBeNull()
  for (const text of ['first', 'second']) {
    await restart('thread')
    expect(load()?.body).toBe(text)
    clearLocalThreadComposerDraft('thread')
  }
  expect(keys).toEqual([])
  expect(values.size).toBe(0)
  expect(request.mock.calls.every(([method]) => method.startsWith('desktop.drafts.'))).toBe(true)
})

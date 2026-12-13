import type { ThreadComposerDraftView } from '@contracts'
import {
  composerDraftKey, loadLocalThreadComposerDraft, localThreadComposerDraftIsEmpty,
  saveRequiredLocalThreadComposerDraft
} from './camp-composer-local-store'

interface LegacyKey {
  threadId: string
  pendingInputId: string | null
  revision: number
}

// One index per Desktop window. Restore a single draft per Thread on entry,
// preserving the original order of any remaining unsent messages.
export function desktopDraftUpgrade(): (threadId?: string) => Promise<void> {
  let index: Promise<LegacyKey[]> | undefined
  const restoring = new Map<string, Promise<void>>()

  async function restore(key: LegacyKey, keys: LegacyKey[]): Promise<void> {
    const storage = window.localStorage
    const localKey = composerDraftKey(key.threadId)
    const receipt = 'rovai.desktop-draft-upgrade:' + key.threadId
    const identity = JSON.stringify(key)
    // A lost acknowledgement must not bring back an input already sent or cleared.
    if (storage.getItem(receipt) !== identity) {
      if (storage.getItem(localKey) !== null) return
      const draft = await window.rovai.request<ThreadComposerDraftView>('desktop.drafts.readLegacy', key)
      if (draft.threadId !== key.threadId || storage.getItem(localKey) !== null) return
      if (!localThreadComposerDraftIsEmpty(draft)) {
        saveRequiredLocalThreadComposerDraft(draft, storage)
        if (!loadLocalThreadComposerDraft(key.threadId, storage)) return
      }
      storage.setItem(receipt, identity)
    }
    await window.rovai.request('desktop.drafts.finishLegacy', key)
    keys.splice(keys.indexOf(key), 1)
    storage.removeItem(receipt)
  }

  return async threadId => {
    index ??= window.rovai.request<LegacyKey[]>('desktop.drafts.listLegacy').catch(() => {
      index = undefined
      return []
    })
    const keys = await index
    const visited = new Set<string>()
    for (const key of [...keys]) {
      if ((threadId && threadId !== key.threadId) || visited.has(key.threadId)) continue
      visited.add(key.threadId)
      let pending = restoring.get(key.threadId)
      if (!pending) {
        pending = restore(key, keys).catch(() => {
          // The original stays in Core for the next attempt. Do not block editing.
        }).finally(() => restoring.delete(key.threadId))
        restoring.set(key.threadId, pending)
      }
      await pending
    }
  }
}

import type { NavigationThreadRows } from '@contracts'
import type { ThreadClient } from '../../desktop/src/renderer/src/camp-client'
import {
  type ComposerStorage, composerDraftKey, localComposerDraftIds, loadLocalThreadComposerDraft,
  UnsupportedComposerDocumentError
} from '../../desktop/src/renderer/src/camp-composer-local-store'
import type { RecoveryStorage } from './tab-recovery'

// A duplicated tab starts with a copy of sessionStorage. Only enumerate or
// modify rows belonging to the editor that the Host assigned to this tab.
export function browserComposerStorage(
  scope: string, storage: RecoveryStorage & Partial<Pick<Storage, 'key' | 'length'>> = sessionStorage
): ComposerStorage {
  const prefix = `rovai.web:${encodeURIComponent(scope)}:`
  return {
    get length() { return storage.length ?? 0 },
    key(index) {
      const key = storage.key?.(index)
      return key?.startsWith(prefix) ? key.slice(prefix.length) : null
    },
    getItem: key => storage.getItem(prefix + key),
    setItem: (key, value) => storage.setItem(prefix + key, value),
    removeItem: key => storage.removeItem(prefix + key)
  }
}

// Only the confirmed fork receives this storage copy. Free the original
// editor's rows here so they cannot exhaust the new tab's draft quota.
export function discardCopiedComposerDrafts(scope: string, storage: RecoveryStorage): void {
  const copied = browserComposerStorage(scope, storage)
  for (const id of localComposerDraftIds(copied)) copied.removeItem(composerDraftKey(id))
}

// Old Web rows have no editor identity. Offer a move only for conversations
// visible to this authenticated client, before mounting the first Composer.
export async function legacyDraftRecovery(
  client: Pick<ThreadClient, 'request' | 'composerStorage'>, legacy: ComposerStorage = localStorage
): Promise<(() => void) | null> {
  const target = client.composerStorage
  if (!target) return null
  const drafts = new Map<string, string>()
  for (const id of localComposerDraftIds(legacy)) {
    const key = composerDraftKey(id)
    if (target.getItem(key) !== null) continue
    const raw = legacy.getItem(key)
    try {
      if (raw && loadLocalThreadComposerDraft(id, legacy)) drafts.set(id, raw)
    } catch (error) {
      if (!(error instanceof UnsupportedComposerDocumentError)) throw error
    }
  }
  if (!drafts.size) return null
  const { threads } = await client.request<NavigationThreadRows>('navigation.threads', { threadIds: [...drafts.keys()] })
  const visible = threads.filter(({ id }) => drafts.has(id))
  if (!visible.length) return null
  return () => {
    for (const { id } of visible) {
      const key = composerDraftKey(id)
      const raw = drafts.get(id)
      if (!raw || legacy.getItem(key) !== raw || target.getItem(key) !== null) continue
      target.setItem(key, raw)
      if (legacy.getItem(key) === raw) legacy.removeItem(key)
    }
  }
}

import type { NavigationThreadRows, NavigationThreadTarget, ThreadComposerDraftView } from '@contracts'
import type { ThreadClient } from './camp-client'
import { localComposerDraftIds, loadLocalThreadComposerDraft, saveRequiredLocalThreadComposerDraft, UnsupportedComposerDocumentError } from './camp-composer-local-store'

export function hasPendingThreadDraftInput(draft: ThreadComposerDraftView): boolean {
  return Boolean(draft.body.trim() || draft.attachments.length || draft.quotes.length || draft.replyIntent)
}

/** Core owns activation, client visibility and project binding. Edit times belong to the local snapshots. */
export async function findProjectDraft(
  client: Pick<ThreadClient, 'request' | 'composerStorage' | 'restoreLegacyDrafts'>, projectPath: string | null,
  localIds?: string[],
  loadDraft = (id: string) => loadLocalThreadComposerDraft(id, client.composerStorage)
): Promise<NavigationThreadTarget | null> {
  const candidates: { thread: NavigationThreadTarget; edited: number }[] = []
  await client.restoreLegacyDrafts?.()
  localIds ??= localComposerDraftIds(client.composerStorage)
  if (!localIds.length) return null
  const { threads } = await client.request<NavigationThreadRows>('navigation.threads', { threadIds: localIds })
  for (const thread of threads) {
    if (thread.activationState !== 'pending' || thread.archivedAt
      || (thread.projectBindingKind === 'directory' ? thread.projectPath : null) !== projectPath) continue
    let draft
    try { draft = loadDraft(thread.id) } catch (error) {
      if (error instanceof UnsupportedComposerDocumentError) continue
      throw error
    }
    if (draft && hasPendingThreadDraftInput(draft)) {
      const edited = Date.parse(draft.updatedAt ?? thread.lastActivityAt)
      candidates.push({ thread, edited: Number.isFinite(edited) ? edited : 0 })
    }
  }
  candidates.sort((a, b) => b.edited - a.edited || a.thread.id.localeCompare(b.thread.id))
  return candidates[0]?.thread ?? null
}

// Accepted activation is monotonic. Retain the receipt fact across Composer
// mounts on this transport while its Pending projection is still catching up.
const activatedThreads = new WeakMap<Pick<ThreadClient, 'request'>, Set<string>>()

/** The local snapshot owns content; Core presence protects its Thread from startup cleanup.
 * The Composer coordinator serializes calls. An unacknowledged presence change remains retryable.
 */
export class PendingThreadDraftPersistence {
  private readonly acknowledged = new Map<string, boolean>()

  constructor(
    private readonly client: Pick<ThreadClient, 'request' | 'composerStorage'>,
    private readonly save = (draft: ThreadComposerDraftView): void => {
      saveRequiredLocalThreadComposerDraft(draft, client.composerStorage)
    }
  ) {}

  acknowledgeActivation(threadId: string): void {
    let threads = activatedThreads.get(this.client)
    if (!threads) {
      threads = new Set()
      activatedThreads.set(this.client, threads)
    }
    threads.add(threadId)
    this.acknowledged.delete(threadId)
  }

  isActivated(threadId: string): boolean {
    return activatedThreads.get(this.client)?.has(threadId) ?? false
  }

  async persist(draft: ThreadComposerDraftView, onSaved?: () => void): Promise<void> {
    this.save(draft)
    onSaved?.()
    if (this.isActivated(draft.threadId)) return
    const present = hasPendingThreadDraftInput(draft)
    if (this.acknowledged.get(draft.threadId) === present) return
    await this.client.request('threads.pendingDraft.setPresence', { threadId: draft.threadId, present })
    this.acknowledged.set(draft.threadId, present)
  }
}

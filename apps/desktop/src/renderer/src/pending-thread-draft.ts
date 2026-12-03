import type { NavigationThreadRows, NavigationThreadTarget, ThreadComposerDraftView, ThreadOpenProjection } from '@contracts'
import type { ThreadClient } from './camp-client'
import { localComposerDraftIds, loadLocalThreadComposerDraft, saveLocalThreadComposerDraft, UnsupportedComposerDocumentError } from './camp-composer-local-store'

export function hasPendingThreadDraftInput(draft: ThreadComposerDraftView): boolean {
  return Boolean(draft.body.trim() || draft.attachments.length || draft.quotes.length || draft.replyIntent)
}

/** Navigation owns client visibility and project membership; the saved draft owns the edited roster. */
export async function findPendingMemberDraft(
  client: Pick<ThreadClient, 'request'>, agentId: string, projectPath: string | null,
  localIds = localComposerDraftIds(), loadDraft = loadLocalThreadComposerDraft
): Promise<NavigationThreadTarget | null> {
  const candidates: { thread: NavigationThreadTarget; draft: ThreadComposerDraftView; edited: number }[] = []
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
      candidates.push({ thread, draft, edited: Number.isFinite(edited) ? edited : 0 })
    }
  }
  candidates.sort((a, b) => b.edited - a.edited || a.thread.id.localeCompare(b.thread.id))
  for (const { thread, draft } of candidates) {
    const ids = draft.pendingRoster?.memberAgentIds ?? (await client.request<ThreadOpenProjection>('threads.open', {
      threadId: thread.id, traceId: crypto.randomUUID()
    })).members.filter(member => member.membershipStatus === 'active').map(member => member.agentId)
    if (ids.length === 1 && ids[0] === agentId) return thread
  }
  return null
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
    private readonly client: Pick<ThreadClient, 'request'>,
    private readonly save = (draft: ThreadComposerDraftView): void => {
      const storage = window.localStorage
      if (!storage) throw new Error('Local draft storage is unavailable')
      saveLocalThreadComposerDraft(draft, storage)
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

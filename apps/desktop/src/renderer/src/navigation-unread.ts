import type { NavigationPreferencesApi, NavigationPreferencesSnapshot, NavigationThreadGroup, NavigationThreadItem, NavigationThreadReadState, NotificationThreadAttention } from '@contracts'

/** Running and unread are separate facts, even though legacy marker picks one. */
export function navigationThreadHasUnread(thread: NavigationThreadItem, state?: NavigationThreadReadState): boolean {
  return Boolean(state?.manualUnread) || navigationThreadHasNewReply(thread, state)
}

export function navigationThreadHasNewReply(thread: NavigationThreadItem, state?: NavigationThreadReadState): boolean {
  const seen = Math.max(thread.lastSeenGlobalSequence
    ?? (thread.marker === 'unread_completed' ? 0 : thread.latestCompletionGlobalSequence),
    state?.readThroughGlobalSequence ?? 0)
  return thread.latestCompletionGlobalSequence > seen
    || (thread.marker === 'unread_completed' && !state && thread.lastSeenGlobalSequence === undefined)
}

export function navigationGroupStatus(
  group: NavigationThreadGroup,
  displayed: NavigationThreadItem[],
  revealed: NavigationThreadItem | undefined,
  readStates: Record<string, NavigationThreadReadState>,
  interruptions: Readonly<Record<string, { unread: boolean }>> = {},
  facts: readonly NotificationThreadAttention[] = []
) {
  const rows = new Map(group.recentThreads.map(row => [row.id, row]))
  if (revealed && !revealed.archivedAt) rows.set(revealed.id, revealed)
  const displayedIds = new Set<string>()
  for (const row of displayed) {
    if (row.archivedAt) continue
    displayedIds.add(row.id)
    rows.set(row.id, row)
  }
  let unread = group.unreadThreadCount ?? 0
  let running = group.runningThreadCount ?? 0
  let manual = 0
  let interrupted = 0
  for (const row of rows.values()) {
    if (row.archivedAt) continue
    const isDisplayed = displayedIds.has(row.id)
    const state = readStates[row.id]
    const reply = !isDisplayed && navigationThreadHasNewReply(row, state)
    if (group.unreadThreadCount === undefined) {
      if (reply) unread++
    } else if (!reply && navigationThreadHasNewReply(row)) unread--
    if (row.marker === 'loading') {
      if (group.runningThreadCount === undefined) {
        if (!isDisplayed) running++
      } else if (isDisplayed) running--
    }
    if (!isDisplayed) {
      if (state?.manualUnread) manual++
      if (interruptions[row.id]?.unread) interrupted++
    }
  }
  let waiting = 0
  let failed = 0
  let privateReplies = 0
  for (const fact of facts) {
    if (displayedIds.has(fact.threadId)) continue
    if (fact.pendingApproval || fact.pendingQuestion) waiting++
    if (fact.unreadFailure) failed++
    if (fact.unreadSingleChat) privateReplies++
  }
  // Off-page public replies have only a total. Report each source separately
  // so a private reply in the same Thread never inflates a distinct-thread count.
  const counts = { waiting, failed, unread: Math.max(0, unread), privateReplies, manual, interrupted }
  return { newReply: unread > 0, running: running > 0, manualUnread: manual > 0, interruption: interrupted > 0, counts }
}

export function navigationThreadReadState(
  thread: NavigationThreadItem,
  manualUnread: boolean,
  previous?: NavigationThreadReadState
): NavigationThreadReadState {
  return {
    manualUnread,
    readThroughGlobalSequence: manualUnread
      ? previous?.readThroughGlobalSequence ?? 0
      : Math.max(previous?.readThroughGlobalSequence ?? 0,
        thread.lastSeenGlobalSequence ?? 0, thread.latestCompletionGlobalSequence)
  }
}

/** A lost write receipt is not proof of failure. Read the local owner once,
 * without replaying a write that could clear a newer manual reminder. */
export async function saveNavigationThreadReadState(
  owner: Pick<NavigationPreferencesApi, 'setThreadReadState' | 'get'>,
  threadId: string,
  state: NavigationThreadReadState | null
): Promise<{ snapshot: NavigationPreferencesSnapshot | null; confirmed: boolean }> {
  try {
    return { snapshot: await owner.setThreadReadState(threadId, state), confirmed: true }
  } catch {
    try {
      const snapshot = await owner.get()
      const actual = snapshot.threadReadStates[threadId]
      const confirmed = !snapshot.readError && (state === null
        ? actual === undefined
        : actual?.manualUnread === state.manualUnread
          && actual.readThroughGlobalSequence >= state.readThroughGlobalSequence)
      return { snapshot, confirmed }
    } catch {
      return { snapshot: null, confirmed: false }
    }
  }
}

import type { NavigationPreferencesApi, NavigationPreferencesSnapshot, NavigationThreadGroup, NavigationThreadItem, NavigationThreadReadState } from '@contracts'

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
  pinned: NavigationThreadItem[],
  revealed: NavigationThreadItem | undefined,
  readStates: Record<string, NavigationThreadReadState>,
  interruptions: Readonly<Record<string, { unread: boolean }>> = {}
) {
  const rows = new Map(group.recentThreads.map(row => [row.id, row]))
  if (revealed && !revealed.archivedAt) rows.set(revealed.id, revealed)
  const pinnedIds = new Set<string>()
  for (const row of pinned) {
    if (row.archivedAt) continue
    pinnedIds.add(row.id)
    rows.set(row.id, row)
  }
  let unread = group.unreadThreadCount ?? 0
  let running = group.runningThreadCount ?? 0
  let manualUnread = false
  let interruption = false
  for (const row of rows.values()) {
    if (row.archivedAt) continue
    const isPinned = pinnedIds.has(row.id)
    const state = readStates[row.id]
    const reply = !isPinned && navigationThreadHasNewReply(row, state)
    if (group.unreadThreadCount === undefined) {
      if (reply) unread++
    } else if (!reply && navigationThreadHasNewReply(row)) unread--
    if (row.marker === 'loading') {
      if (group.runningThreadCount === undefined) {
        if (!isPinned) running++
      } else if (isPinned) running--
    }
    if (!isPinned) {
      manualUnread ||= Boolean(state?.manualUnread)
      interruption ||= Boolean(interruptions[row.id]?.unread)
    }
  }
  return { newReply: unread > 0, running: running > 0, manualUnread, interruption }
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

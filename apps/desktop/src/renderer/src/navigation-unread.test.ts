import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NavigationStatus } from './ThreadNavigation'
import { attentionSummary, markText, missionAttentionCounts, threadMark } from './thread-attention'
import { describe, expect, it, vi } from 'vitest'
import type { NavigationPreferencesSnapshot, NavigationThreadItem } from '@contracts'
import { navigationGroupStatus, navigationThreadHasUnread, navigationThreadReadState, saveNavigationThreadReadState } from './navigation-unread'

const thread: NavigationThreadItem = {
  id: 'rvcamp_01h47kvsy5fk1shh6w1g60eec0', title: 'Concurrent replies', activationState: 'active',
  projectBindingKind: 'quick_chat', projectPath: '', defaultLead: null, marker: 'loading',
  latestCompletionGlobalSequence: 20, lastSeenGlobalSequence: 10,
  lastActivityAt: '', lastActivityGlobalSequence: 0, version: 1
}

describe('navigation read intent', () => {
  it('merges distinct visible rows with full group counts and keeps attention sources separate', () => {
    const project = { totalCount: 6, recentThreads: [thread], unreadThreadCount: 2, runningThreadCount: 2 }
    const read = navigationThreadReadState(thread, false)
    const marked = { [thread.id]: { ...read, manualUnread: true } }
    const interruptions = { [thread.id]: { unread: true } }
    const status = navigationGroupStatus(project, [thread], thread, marked, interruptions)
    expect(status).toMatchObject({ newReply: true, running: true, manualUnread: false, interruption: false })
    expect(navigationGroupStatus({ ...project, unreadThreadCount: 1, runningThreadCount: 1 }, [thread], thread, marked, interruptions))
      .toMatchObject({ newReply: false, running: false, manualUnread: false, interruption: false })
    expect(navigationGroupStatus({ ...project, unreadThreadCount: 1 }, [], thread, marked, interruptions))
      .toMatchObject({ newReply: false, running: true, manualUnread: true, interruption: true })
    // Archived pin A is retained for undo. The Core count describes only B.
    const b = { ...thread, id: 'b' }
    expect(navigationGroupStatus({ ...project, recentThreads: [b], unreadThreadCount: 1, runningThreadCount: 1 },
      [{ ...thread, archivedAt: '2026-12-05' }], b, {}, {})).toMatchObject({ newReply: true, running: true })
    expect(navigationGroupStatus({ totalCount: 1, recentThreads: [b] }, [], undefined, {}))
      .toMatchObject({ newReply: true, running: true })
    expect(navigationGroupStatus({ ...project, unreadThreadCount: 0, runningThreadCount: 0 }, [], undefined, {}))
      .toMatchObject({ newReply: false, running: false })
  })

  it('shows an unread reply while another member is running and retains it after running ends', () => {
    expect(navigationThreadHasUnread(thread)).toBe(true)
    expect(navigationThreadHasUnread({ ...thread, marker: 'none' })).toBe(true)
    expect(navigationThreadHasUnread({ ...thread, lastSeenGlobalSequence: 20 })).toBe(false)
  })

  it('keeps manual unread despite the active Thread being acknowledged in Core', () => {
    const read = { ...thread, lastSeenGlobalSequence: 20 }
    const reminder = navigationThreadReadState(read, true)
    expect(navigationThreadHasUnread(read, reminder)).toBe(true)
    expect(read.lastSeenGlobalSequence).toBe(20)
    expect(navigationThreadHasUnread(read, { ...reminder, manualUnread: false })).toBe(false)
  })

  it('marks only the known reply read, leaving running and later replies independent', () => {
    const read = navigationThreadReadState(thread, false)
    expect(navigationThreadHasUnread(thread, read)).toBe(false)
    expect(thread.marker).toBe('loading')
    expect(navigationThreadHasUnread({ ...thread, latestCompletionGlobalSequence: 21 }, read)).toBe(true)
    expect(navigationThreadReadState(thread, true, read).readThroughGlobalSequence).toBe(20)
    expect(navigationThreadReadState(thread, false, { ...read, readThroughGlobalSequence: 30 }).readThroughGlobalSequence).toBe(30)
  })

  it('preserves older marker-only fixtures without inventing unread state', () => {
    expect(navigationThreadHasUnread({ ...thread, lastSeenGlobalSequence: undefined })).toBe(false)
    expect(navigationThreadHasUnread({ ...thread, lastSeenGlobalSequence: undefined, marker: 'unread_completed' })).toBe(true)
  })

  it('reads back an uncertain local write before allowing the Core acknowledgement step', async () => {
    const desired = navigationThreadReadState(thread, false)
    const snapshot: NavigationPreferencesSnapshot = {
      schemaVersion: 9, pinnedProjectOrder: [], pins: [],
      threadReadStates: { [thread.id]: { ...desired, readThroughGlobalSequence: 30 } }
    }
    const owner = { setThreadReadState: vi.fn().mockRejectedValue(new Error('lost receipt')),
      get: vi.fn().mockResolvedValue(snapshot) }
    expect(await saveNavigationThreadReadState(owner, thread.id, desired)).toEqual({ snapshot, confirmed: true })
    expect(owner.setThreadReadState).toHaveBeenCalledExactlyOnceWith(thread.id, desired)
    expect(owner.get).toHaveBeenCalledTimes(1)

    // A later manual reminder cannot be cleared by retrying the old local step.
    snapshot.threadReadStates[thread.id].manualUnread = true
    owner.setThreadReadState.mockClear()
    expect(await saveNavigationThreadReadState(owner, thread.id, desired)).toEqual({ snapshot, confirmed: false })
    expect(snapshot.threadReadStates[thread.id].manualUnread).toBe(true)
    expect(owner.setThreadReadState).toHaveBeenCalledTimes(1)

    // Neither an older watermark nor a degraded/default snapshot proves success.
    snapshot.threadReadStates[thread.id] = { ...desired, readThroughGlobalSequence: 10 }
    expect((await saveNavigationThreadReadState(owner, thread.id, desired)).confirmed).toBe(false)
    snapshot.threadReadStates[thread.id] = desired
    snapshot.readError = 'preferences unavailable'
    expect((await saveNavigationThreadReadState(owner, thread.id, desired)).confirmed).toBe(false)
    owner.get.mockRejectedValue(new Error('read unavailable'))
    expect(await saveNavigationThreadReadState(owner, thread.id, desired)).toEqual({ snapshot: null, confirmed: false })

    // A reliable write receipt does not introduce an extra owner read.
    owner.get.mockClear()
    owner.setThreadReadState.mockResolvedValue(snapshot)
    expect((await saveNavigationThreadReadState(owner, thread.id, desired)).confirmed).toBe(true)
    expect(owner.get).not.toHaveBeenCalled()
  })
})

describe('thread and group attention', () => {
  const fact = { threadId: 'unloaded', pendingApproval: true, pendingQuestion: true, unreadFailure: true,
    missionId: null, groupKey: null, unreadSingleChat: null }
  it('uses one mark, suppressing the activity ring only for waiting', () => {
    const render = (mark: ReturnType<typeof threadMark>) => renderToStaticMarkup(createElement(NavigationStatus, { activity: 'loading', mark }))
    expect(markText(threadMark(fact, true))).toBe('等你审批')
    const question = threadMark({ ...fact, pendingApproval: false }, true)
    expect(markText(question)).toBe('等你回答')
    expect(render(question)).not.toContain('camp-loading-spinner')
    const failure = threadMark({ ...fact, pendingApproval: false, pendingQuestion: false }, true)
    expect(markText(failure)).toBe('有执行失败')
    expect(render(failure)).toContain('camp-loading-spinner')
    expect(render(failure)).not.toContain('camp-unread-dot')
    expect(render(threadMark(undefined, true))).toContain('camp-unread-dot')
  })
  it('subtracts displayed rows and counts an unloaded question only once', () => {
    const group = { recentThreads: [thread], totalCount: 2, unreadThreadCount: 1, runningThreadCount: 1 }
    const hidden = navigationGroupStatus(group, [thread], undefined, {}, {}, [fact, { ...fact, threadId: thread.id }])
    expect(hidden.counts).toEqual({ waiting: 1, failed: 1, unread: 0, privateReplies: 0, manual: 0, interrupted: 0 })
    expect(attentionSummary(hidden.counts).label).toBe('1 个在等你，1 个执行失败')
    const overlap = navigationGroupStatus({ recentThreads: [], totalCount: 1, unreadThreadCount: 1 }, [], undefined, {}, {}, [
      { ...fact, pendingApproval: false, pendingQuestion: false, unreadFailure: false,
        unreadSingleChat: { agentId: 'a', agentDisplayName: '洛可', agentRunId: 'r', conversationId: 'c' } }
    ])
    expect(attentionSummary(overlap.counts)).toEqual({ mark: 'unread', label: '1 个会话有新回复，1 个会话有新的单聊回复' })
  })
  it('waits for approvals and questions independently of the needs-you column', () => {
    const mission = { missionId: 'm1', status: 'needs_you' as const, hasUnread: false }
    expect(attentionSummary(missionAttentionCounts([mission], []))).toEqual({ mark: null, label: '' })
    const approval = { ...fact, missionId: 'm1', pendingQuestion: false }
    const question = { ...fact, missionId: 'm2', pendingApproval: false, unreadFailure: false }
    expect(missionAttentionCounts([mission], [approval]).waiting).toBe(1)
    const counts = missionAttentionCounts([{ ...mission, hasUnread: true }], [
      approval, { ...question, missionId: 'm1' }, question
    ])
    expect(attentionSummary(counts)).toEqual({ mark: 'approval', label: '2 个在等你，1 个执行失败，1 个使命有未读回复' })
    expect(missionAttentionCounts([mission], [{ ...approval, pendingApproval: false }]))
      .toEqual({ waiting: 0, failed: 1, unread: 0 })
    expect(missionAttentionCounts([{ ...mission, hasUnread: true }], []))
      .toEqual({ waiting: 0, failed: 0, unread: 1 })
  })
})

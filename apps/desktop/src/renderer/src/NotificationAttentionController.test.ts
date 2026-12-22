import { languageTestApi } from './interface-language-test-api'
import { describe, expect, it, vi } from 'vitest'
import { headsUpDestination, notificationPlainText, systemNotificationText, SystemNotificationQueue } from './notification-presentation'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type {
  NotificationActionView,
  NotificationPreference,
  NotificationEpisodeChange,
  NotificationEpisodeChangeBatch,
  NotificationEpisodeView,
  NotificationHeadsUpSignal,
  NotificationSemantic
} from '@contracts'
import {
  NOTIFICATION_RECOVERY_INTERVAL_MS,
  startNotificationRecovery,
  admitNotificationHeadsUpChanges,
  applyNotificationHeadsUpChanges,
  emptyNotificationHeadsUpState,
  promoteNotificationHeadsUpOverflow,
  notificationHeadsUpPresentation,
  readNotificationChangePages,
  shouldPollForNotificationEvent,
  visibleAcknowledgementIntent,
  filterVisibleNotificationHeadsUp,
  shouldShowHeadsUp,
  NotificationHeadsUp,
  reconcileNativeInteractionHeadsUp
} from './NotificationAttentionController'
import { preferenceFromUnknown } from './NotificationSettings'
import { changeInterfaceLanguage } from './interface-language'

it('localizes the identified first-run notification title while retaining the episode data', async () => {
  const languageApi = languageTestApi
  const current = episode('turn_completed', { thread: { id: 'camp-1', title: '初次集结' } })
  const entry = { episode: current, signal: headsUpSignal(current, 'turn_completed'), changeSequence: 1 }
  const render = (firstRunThreadId: string | null) => renderToStaticMarkup(createElement(NotificationHeadsUp, {
    entry, firstRunThreadId, busy: false, onOpen() {}, onDismiss() {}
  }))
  await changeInterfaceLanguage(languageApi, 'en')
  try {
    expect(render('camp-1')).toContain('title="First Chat"')
    expect(render('camp-1')).not.toContain('初次集结')
    expect(render(null)).toContain('title="初次集结"')
    expect(current.thread.title).toBe('初次集结')
    expect(entry.signal.action.threadId).toBe('camp-1')
  } finally {
    await changeInterfaceLanguage(languageApi, 'zh-CN')
  }
})

it('does not create visible ack commands for global cursor churn, and freezes uncertain retries', () => {
  let ids = 0
  const newId = (): string => `command-${++ids}`
  const sources = { threadId: 'camp-1', snapshotSequence: 20,
    messageIds: ['m1'], campTurnIds: ['t1'], agentRunIds: [], approvalIds: [] }
  const first = visibleAcknowledgementIntent(sources, 10, 20, null, newId)
  const retry = visibleAcknowledgementIntent({ ...sources, snapshotSequence: 900 }, 10, 900, first, newId)
  expect(retry).toBe(first)
  expect(retry.request.command.observedThroughChangeSequence).toBe(20)
  expect(ids).toBe(1)
  const newOccurrence = visibleAcknowledgementIntent(sources, 901, 902, retry, newId)
  expect(newOccurrence.request.commandId).toBe('command-2')
  expect(newOccurrence.key).not.toBe(first.key)
  const newSource = visibleAcknowledgementIntent({ ...sources, messageIds: ['m1', 'm2'] }, 901, 903, newOccurrence, newId)
  expect(newSource.request.commandId).toBe('command-3')
  sources.messageIds.push('not-previously-visible')
  expect(first.request.command.visibleMessageIds).toEqual(['m1'])
})

it('keeps the acknowledgement identity independently for each Thread across A/B/A navigation', () => {
  let ids = 0
  const newId = (): string => `command-${++ids}`
  const commands = new Map<string, ReturnType<typeof visibleAcknowledgementIntent>>()
  const source = (threadId: string) => ({ threadId, snapshotSequence: 20,
    messageIds: [`message-${threadId}`], campTurnIds: [], agentRunIds: [], approvalIds: [] })
  const a = visibleAcknowledgementIntent(source('camp-a'), 10, 20, null, newId)
  commands.set('camp-a', a)
  const b = visibleAcknowledgementIntent(source('camp-b'), 11, 20, null, newId)
  commands.set('camp-b', b)
  const aAgain = visibleAcknowledgementIntent(
    { ...source('camp-a'), snapshotSequence: 900 }, 10, 900,
    commands.get('camp-a') ?? null, newId
  )
  expect(aAgain).toBe(a)
  expect(ids).toBe(2)
})

function action(
  episodeId: string,
  kind: NotificationActionView['kind'] = 'open_camp_turn'
): NotificationActionView {
  return {
    actionId: `${episodeId}:${kind}`,
    kind,
    available: true,
    threadId: 'camp-1',
    threadTurnId: kind === 'open_camp_turn' ? 'turn-1' : null,
    agentRunId: kind === 'open_agent_run' ? 'run-1' : null,
    messageId: kind === 'open_camp_message' ? 'message-1' : null,
    approvalId: kind === 'open_approval' ? 'approval-1' : null,
    acknowledgementId: `occurrence:${episodeId}`,
    observedEpisodeVersion: 1
  }
}

function episode(
  semantic: NotificationSemantic,
  overrides: Partial<NotificationEpisodeView> = {}
): NotificationEpisodeView {
  const id = overrides.id ?? 'episode-1'
  return {
    id,
    kind: semantic === 'approval_pending' ? 'approval' : 'collaboration',
    episodeVersion: 1,
    attentionRevision: 1,
    changeSequence: 1,
    thread: { id: 'camp-1', title: 'Current title' },
    threadTurnId: semantic === 'approval_pending' ? null : 'turn-1',
    agentRunId: null,
    primarySemantic: semantic,
    unread: true,
    resolved: false,
    satisfied: false,
    pendingApprovalCount: semantic === 'approval_pending' ? 1 : 0,
    mentionCount: semantic === 'user_mention' ? 1 : 0,
    unacknowledgedMentionCount: semantic === 'user_mention' ? 1 : 0,
    mention: semantic === 'user_mention'
      ? {
        messageId: 'message-1',
        authorId: 'agent-1',
        authorDisplayName: '洛克',
        summary: '@你 请确认方案',
        available: true
      }
      : null,
    reasons: [{
      semantic,
      occurrenceCount: 1,
      unacknowledgedCount: 1,
      state: semantic === 'approval_pending'
        ? 'pending'
        : semantic === 'turn_completed'
          ? 'unsatisfied'
          : 'unacknowledged'
    }],
    primaryAction: action(
      id,
      semantic === 'approval_pending'
        ? 'open_approval'
        : semantic === 'user_mention'
          ? 'open_camp_message'
          : 'open_camp_turn'
    ),
    secondaryActions: [],
    createdAt: '2026-08-01T00:00:00Z',
    updatedAt: '2026-08-01T00:00:00Z',
    ...overrides
  }
}

function change(
  item: NotificationEpisodeView,
  sequence: number,
  reason: NotificationSemantic | null = item.primarySemantic
): NotificationEpisodeChange {
  const signal = reason ? headsUpSignal(item, reason) : null
  return {
    changeSequence: sequence,
    episodeId: item.id,
    episodeVersion: item.episodeVersion,
    attentionRevision: item.attentionRevision,
    operation: 'upsert',
    changeCause: 'occurrence_admitted',
    headsUpSignal: signal,
    headsUpInvalidation: null,
    changedAt: item.updatedAt,
    episode: item
  }
}

function headsUpSignal(
  item: NotificationEpisodeView,
  semantic: NotificationSemantic
): NotificationHeadsUpSignal {
  return {
    semantic,
    admittedAttentionRevision: item.attentionRevision,
    action: { ...action(item.id, semantic === 'approval_pending'
      ? 'open_approval'
      : semantic === 'user_mention'
        ? 'open_camp_message'
        : 'open_camp_turn'), ...(item.primaryAction.subject ? { subject: item.primaryAction.subject } : {}) },
    mention: semantic === 'user_mention' ? item.mention : null
  }
}

describe('Notification attention controller', () => {
  it('uses event-driven refresh with a low-frequency recovery poll', () => {
    expect(NOTIFICATION_RECOVERY_INTERVAL_MS).toBe(30_000)
    expect(shouldPollForNotificationEvent('notification_episode.changed')).toBe(true)
    expect(shouldPollForNotificationEvent('camp_message.sent')).toBe(false)
    expect(shouldPollForNotificationEvent('agent_run.succeeded')).toBe(false)
  })

  it('recovers thread marks on the existing timer even when heads-up delivery is disabled', () => {
    vi.useFakeTimers()
    try {
      const refresh = vi.fn()
      const poll = vi.fn(async () => undefined)
      const stop = startNotificationRecovery(poll, refresh)
      vi.advanceTimersByTime(29_999)
      expect(refresh).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1)
      expect(refresh).toHaveBeenCalledOnce()
      expect(poll).toHaveBeenCalledWith(true)
      stop()
      vi.advanceTimersByTime(30_000)
      expect(refresh).toHaveBeenCalledOnce()
    } finally { vi.useRealTimers() }
  })

  it('updates one visible heads-up in place for the same Episode', () => {
    const first = episode('user_mention')
    const updated = episode('turn_failed', {
      id: first.id,
      episodeVersion: 2,
      attentionRevision: 2,
      updatedAt: '2026-08-01T00:01:00Z'
    })
    const other = episode('turn_completed', { id: 'episode-2' })
    const initial = applyNotificationHeadsUpChanges(
      { entries: [], overflowEntries: [] },
      [change(first, 1)]
    )
    const next = applyNotificationHeadsUpChanges(initial, [
      change(updated, 2, 'turn_failed'),
      change(other, 3)
    ])

    expect(next.entries).toHaveLength(1)
    expect(next.overflowEntries).toHaveLength(1)
    expect(next.entries[0]).toMatchObject({
      episode: { id: first.id, episodeVersion: 2 },
      signal: { semantic: 'turn_failed' },
      changeSequence: 2
    })
  })

  it('does not replay an admitted reason that became inactive before hydration', () => {
    const acknowledgedMention = episode('user_mention', {
      unread: true,
      reasons: [{
        semantic: 'user_mention',
        occurrenceCount: 1,
        unacknowledgedCount: 0,
        state: 'acknowledged'
      }, {
        semantic: 'turn_failed',
        occurrenceCount: 1,
        unacknowledgedCount: 1,
        state: 'unacknowledged'
      }]
    })
    const inactiveChange = change(acknowledgedMention, 2, null)
    expect(applyNotificationHeadsUpChanges(
      { entries: [], overflowEntries: [] },
      [inactiveChange]
    ).entries).toEqual([])
  })

  it('keeps the newest exact Mention signal across unrelated Episode changes', () => {
    const first = episode('user_mention')
    const firstChange = change(first, 1)
    firstChange.headsUpSignal!.action.acknowledgementId = 'mention-a'
    const second = episode('user_mention', {
      episodeVersion: 2,
      attentionRevision: 2,
      changeSequence: 2
    })
    const secondChange = change(second, 2)
    secondChange.headsUpSignal!.action.acknowledgementId = 'mention-b'
    const queued = applyNotificationHeadsUpChanges(
      { entries: [], overflowEntries: [] },
      [firstChange, secondChange]
    )
    const unrelated = change(episode('turn_completed', { id: 'episode-2' }), 3, null)

    const retained = applyNotificationHeadsUpChanges(queued, [unrelated])

    expect(retained.entries).toHaveLength(1)
    expect(retained.entries[0].signal.action.acknowledgementId).toBe('mention-b')
    expect(retained.overflowEntries[0].signal.action.acknowledgementId).toBe('mention-a')
  })

  it('removes a pending Approval signal when its exact source state changes', () => {
    const approval = episode('approval_pending')
    const admitted = change(approval, 1)
    const acknowledgementId = admitted.headsUpSignal!.action.acknowledgementId as string
    const queued = applyNotificationHeadsUpChanges(
      { entries: [], overflowEntries: [] },
      [admitted]
    )
    const resolved: NotificationEpisodeChange = {
      ...change(episode('approval_pending', {
        resolved: true,
        primaryAction: {
          ...action(approval.id, 'acknowledge_only'),
          acknowledgementId
        }
      }), 2, null),
      changeCause: 'resolved',
      headsUpInvalidation: {
        kind: 'source_state_changed',
        acknowledgementId,
        throughAttentionRevision: null
      }
    }

    expect(applyNotificationHeadsUpChanges(queued, [resolved])).toEqual({
      entries: [],
      overflowEntries: []
    })
  })

  it('applies a Clear boundary before admitting a newer signal', () => {
    const first = episode('user_mention')
    const queued = applyNotificationHeadsUpChanges(
      { entries: [], overflowEntries: [] },
      [change(first, 1)]
    )
    const cleared: NotificationEpisodeChange = {
      ...change(first, 2, null),
      operation: 'remove',
      changeCause: 'cleared',
      episode: null,
      headsUpInvalidation: {
        kind: 'attention_cleared',
        acknowledgementId: null,
        throughAttentionRevision: 1
      }
    }
    const second = episode('user_mention', {
      episodeVersion: 3,
      attentionRevision: 2,
      changeSequence: 3
    })

    const next = applyNotificationHeadsUpChanges(queued, [cleared, change(second, 3)])

    expect(next.entries).toHaveLength(1)
    expect(next.entries[0].signal.admittedAttentionRevision).toBe(2)
  })

  it('invalidates exact signals retained in overflow', () => {
    const visible = episode('user_mention')
    const overflow = episode('approval_pending', { id: 'episode-2' })
    const overflowChange = change(overflow, 2)
    const acknowledgementId = overflowChange.headsUpSignal!.action.acknowledgementId as string
    const queued = applyNotificationHeadsUpChanges(
      { entries: [], overflowEntries: [] },
      [change(visible, 1), overflowChange],
      1
    )
    expect(queued.overflowEntries).toHaveLength(1)
    const resolved: NotificationEpisodeChange = {
      ...change(overflow, 3, null),
      changeCause: 'resolved',
      headsUpInvalidation: {
        kind: 'source_state_changed',
        acknowledgementId,
        throughAttentionRevision: null
      }
    }

    const next = applyNotificationHeadsUpChanges(queued, [resolved], 1)

    expect(next.entries).toHaveLength(1)
    expect(next.overflowEntries).toEqual([])
  })

  it('lets the user advance overflow reminders without a notification center', () => {
    const first = episode('user_mention')
    const second = episode('turn_completed', { id: 'episode-2' })
    const queued = applyNotificationHeadsUpChanges(
      { entries: [], overflowEntries: [] },
      [change(first, 1), change(second, 2)],
      1
    )

    const promoted = promoteNotificationHeadsUpOverflow({
      entries: [],
      overflowEntries: queued.overflowEntries
    }, 1)

    expect(promoted.entries[0].episode.id).toBe('episode-2')
    expect(promoted.overflowEntries).toEqual([])
  })

  it('presents and opens the exact signal rather than the Episode current primary state', () => {
    const current = episode('turn_completed', {
      mention: {
        messageId: 'message-new',
        authorId: 'agent-1',
        authorDisplayName: '洛克',
        summary: '第二条消息提到你',
        available: true
      },
      primaryAction: action('episode-1', 'open_camp_turn')
    })
    const signal = headsUpSignal(current, 'user_mention')
    signal.action.messageId = 'message-new'
    const queued = applyNotificationHeadsUpChanges({ entries: [], overflowEntries: [] }, [{
      ...change(current, 7, null),
      headsUpSignal: signal
    }])

    expect(queued.entries[0].signal.action.messageId).toBe('message-new')
    expect(notificationHeadsUpPresentation(queued.entries[0].signal)).toEqual({
      label: '提到你',
      message: '洛克：第二条消息提到你'
    })
  })

  it('does not commit a candidate cursor when a later page fails', async () => {
    const first = episode('user_mention')
    const requests: number[] = []
    const request = async (cursor: number): Promise<NotificationEpisodeChangeBatch> => {
      requests.push(cursor)
      if (cursor === 0) return {
        schemaVersion: 11,
        requestedAfterChangeSequence: 0,
        nextChangeSequence: 1,
        throughChangeSequence: 2,
        taskCapability: { enabled: true, headsUpAfterSequence: 0, observedThroughChangeSequence: 2 },
        resetRequired: false,
        hasMore: true,
        changes: [change(first, 1)]
      }
      throw new Error('page two failed')
    }

    await expect(readNotificationChangePages(0, request)).rejects.toThrow('page two failed')
    expect(requests).toEqual([0, 1])
    const retried = await readNotificationChangePages(0, async (cursor) => ({
      schemaVersion: 11,
      requestedAfterChangeSequence: cursor,
      nextChangeSequence: 2,
      throughChangeSequence: 2,
      taskCapability: { enabled: true, headsUpAfterSequence: 0, observedThroughChangeSequence: 2 },
      resetRequired: false,
      hasMore: false,
      changes: [change(first, 1)]
    }))
    expect(retried.nextChangeSequence).toBe(2)
    const paged = await readNotificationChangePages(0, async (cursor) => ({
      schemaVersion: 11,
      requestedAfterChangeSequence: cursor,
      nextChangeSequence: cursor === 0 ? 1 : 3,
      throughChangeSequence: cursor === 0 ? 2 : 3,
      taskCapability: { enabled: cursor === 0, headsUpAfterSequence: 0, observedThroughChangeSequence: cursor === 0 ? 2 : 3 },
      resetRequired: false,
      hasMore: cursor === 0,
      changes: [change(first, cursor === 0 ? 1 : 2)]
    }))
    expect(paged.changes.map(item => item.changeSequence)).toEqual([1, 2])
    expect(paged.taskCapability.enabled).toBe(false)
    expect(paged.taskCapability.observedThroughChangeSequence).toBe(3)
  })

  it('fails closed when a preference snapshot is incomplete', () => {
    expect(preferenceFromUnknown({ headsUpEnabled: true })).toBeNull()
    const preference = {
      headsUpEnabled: true,
      approvalHeadsUpEnabled: false,
      userMentionHeadsUpEnabled: true,
      turnCompletedHeadsUpEnabled: true,
      turnIncompleteHeadsUpEnabled: false,
      singleChatHeadsUpEnabled: true, missionNeedsYouHeadsUpEnabled: true,
      missionStatusHeadsUpEnabled: true, taskStatusHeadsUpEnabled: false,
      missionStatuses: ['completed'], taskStatuses: ['completed', 'blocked', 'cancelled'],
      version: 4,
      updatedAt: '2026-08-01T00:00:00Z'
    }
    expect(preferenceFromUnknown(preference)).toEqual(preference)
  })
})


it('suppresses completion only on its exact reading surface, without changing unread attention', () => {
  const privateChange = change(episode('turn_completed'), 1)
  privateChange.headsUpSignal!.action.singleChat = { conversationId: 'private-1', agentId: 'agent-1', agentDisplayName: '洛克', agentRunId: 'run-1' }
  const state = applyNotificationHeadsUpChanges({ entries: [], overflowEntries: [] }, [privateChange])
  const publicSource = { threadId: 'camp-1', snapshotSequence: 1, messageIds: [], campTurnIds: [], agentRunIds: [], approvalIds: [], surfaceVisible: true }
  for (const conversationId of [undefined, 'private-2', 'successor-1']) {
    expect(filterVisibleNotificationHeadsUp(state, [{ ...publicSource, conversationId }], true)).toBe(state)
  }
  const privateSource = { ...publicSource, conversationId: 'private-1', campTurnIds: ['turn-1'] }
  expect(filterVisibleNotificationHeadsUp(state, [privateSource], false)).toBe(state)
  expect(filterVisibleNotificationHeadsUp(state, [{ ...privateSource, surfaceVisible: false }], true)).toBe(state)
  expect(filterVisibleNotificationHeadsUp(state, [privateSource], true).entries).toEqual([])
  expect(state.entries[0].episode.unread).toBe(true)
  const failure = change(episode('turn_failed'), 2)
  const failedState = applyNotificationHeadsUpChanges({ entries: [], overflowEntries: [] }, [failure])
  expect(filterVisibleNotificationHeadsUp(failedState, [publicSource], true)).toBe(failedState)
  expect(filterVisibleNotificationHeadsUp(failedState, [{ ...publicSource, campTurnIds: ['turn-1'] }], true).entries).toEqual([])

  const agentRun = change(episode('turn_completed', {
    threadTurnId: null,
    agentRunId: 'run-1'
  }), 3)
  agentRun.headsUpSignal!.action = action('episode-1', 'open_agent_run')
  const agentRunState = applyNotificationHeadsUpChanges(
    { entries: [], overflowEntries: [] },
    [agentRun]
  )
  expect(filterVisibleNotificationHeadsUp(
    agentRunState,
    [{ ...publicSource, campTurnIds: ['turn-1'] }],
    true
  )).toBe(agentRunState)
  expect(filterVisibleNotificationHeadsUp(
    agentRunState,
    [{ ...publicSource, agentRunIds: ['run-1'] }],
    true
  ).entries).toEqual([])
})

it('suppresses every transient reminder from the attentive current Thread without marking it read', () => {
  const semantics: NotificationSemantic[] = [
    'approval_pending',
    'turn_failed',
    'turn_incomplete',
    'user_mention',
    'turn_completed'
  ]
  const queued = applyNotificationHeadsUpChanges(
    { entries: [], overflowEntries: [] },
    semantics.map((semantic, index) => change(episode(semantic, {
      id: `episode-${index + 1}`
    }), index + 1)),
    semantics.length
  )

  expect(filterVisibleNotificationHeadsUp(queued, [], false, 'camp-1')).toBe(queued)
  expect(filterVisibleNotificationHeadsUp(queued, [], true, 'camp-other')).toBe(queued)

  const quiet = filterVisibleNotificationHeadsUp(queued, [], true, 'camp-1')
  expect(quiet).toEqual({ entries: [], overflowEntries: [] })
  expect([...queued.entries, ...queued.overflowEntries].every((entry) => entry.episode.unread)).toBe(true)
})

it('retains exact urgent occurrences when completion arrives, then advances only on request', () => {
  const approval = change(episode('approval_pending'), 1)
  approval.headsUpSignal!.action.acknowledgementId = 'approval-occurrence'
  const completion = change(episode('turn_completed'), 2)
  completion.headsUpSignal!.action.acknowledgementId = 'completion-occurrence'
  const queued = applyNotificationHeadsUpChanges({ entries: [], overflowEntries: [] }, [approval, completion])
  expect(queued.entries[0].signal.semantic).toBe('approval_pending')
  expect(queued.overflowEntries[0].signal.semantic).toBe('turn_completed')
  const dismissed = { ...queued, entries: [] }
  expect(applyNotificationHeadsUpChanges(dismissed, []).entries).toEqual([])
  expect(promoteNotificationHeadsUpOverflow(dismissed).entries[0].signal.action.acknowledgementId).toBe('completion-occurrence')
})


it('separates business filters and only renders explicit mission questions', () => {
  const preference = preferenceFromUnknown({ headsUpEnabled: true, approvalHeadsUpEnabled: true,
    userMentionHeadsUpEnabled: true, turnCompletedHeadsUpEnabled: false, turnIncompleteHeadsUpEnabled: true,
    singleChatHeadsUpEnabled: true, missionNeedsYouHeadsUpEnabled: true, missionStatusHeadsUpEnabled: true,
    taskStatusHeadsUpEnabled: false, missionStatuses: ['completed'], taskStatuses: ['blocked'], version: 1, updatedAt: '' })!
  const signal = headsUpSignal(episode('mission_needs_you'), 'mission_needs_you')
  signal.action.subject = { kind: 'mission', id: 'mission', title: '通知设置', status: 'needs_you',
    sourceMessageId: null, sourceAgentRunId: 'run-1', relatedRunIds: [] }
  expect(notificationHeadsUpPresentation(signal).message).toBe('使命「通知设置」需要你')
  signal.mention = { messageId: 'question', authorId: 'agent', authorDisplayName: '爱丽丝', summary: '请确认是否保留提醒。', available: true }
  signal.action.subject.sourceMessageId = 'question'
  expect(notificationHeadsUpPresentation(signal).message).toBe('使命「通知设置」需要你：请确认是否保留提醒。')
  signal.mention.available = false
  expect(notificationHeadsUpPresentation(signal).message).toBe('使命「通知设置」需要你')
  for (const [semantic, status, enabled] of [
    ['round_completed', null, false], ['single_chat_reply', null, true], ['mission_needs_you', 'needs_you', true],
    ['mission_status_changed', 'completed', true], ['mission_status_changed', 'in_progress', false],
    ['task_status_changed', 'blocked', false]
  ] as const) {
    signal.semantic = semantic; signal.action.subject.status = status
    expect(shouldShowHeadsUp(signal, preference)).toBe(enabled)
  }
  preference.taskStatusHeadsUpEnabled = true
  expect(shouldShowHeadsUp(signal, preference)).toBe(true)
  signal.action.subject.status = 'completed'
  expect(shouldShowHeadsUp(signal, preference)).toBe(false)
})

it('coalesces only matching source identities in either arrival order without acknowledgement', () => {
  const mention = episode('user_mention', { id: 'mention' })
  const needs = episode('mission_needs_you', { id: 'needs' })
  needs.primaryAction.subject = { kind: 'mission', id: 'm', title: '同名事项', status: 'needs_you', sourceMessageId: 'message-1', sourceAgentRunId: 'run-1', relatedRunIds: [] }
  const completed = episode('mission_status_changed', { id: 'completed' })
  completed.primaryAction.subject = { ...needs.primaryAction.subject, status: 'completed' }
  const round = episode('round_completed', { id: 'round' })
  round.primaryAction.subject = { ...needs.primaryAction.subject, kind: 'round', relatedRunIds: ['run-1'] }
  for (const [preferred, lower] of [[needs, mention], [completed, round]]) {
    for (const order of [[preferred, lower], [lower, preferred]]) {
      const result = applyNotificationHeadsUpChanges({ entries: [], overflowEntries: [] }, order.map((item, i) => change(item, i+1)))
      expect([...result.entries, ...result.overflowEntries].map(item => item.episode.id)).toEqual([preferred.id])
      expect(preferred.unread).toBe(true)
    }
  }
  needs.primaryAction.subject.sourceMessageId = 'different'
  const separate = applyNotificationHeadsUpChanges({ entries: [], overflowEntries: [] }, [change(mention, 1), change(needs, 2)])
  expect(separate.entries.length + separate.overflowEntries.length).toBe(2)
})


function nativePreference(): NotificationPreference {
  return preferenceFromUnknown({ headsUpEnabled: true, approvalHeadsUpEnabled: true,
    userMentionHeadsUpEnabled: true, turnCompletedHeadsUpEnabled: true, turnIncompleteHeadsUpEnabled: true,
    singleChatHeadsUpEnabled: true, missionNeedsYouHeadsUpEnabled: true, missionStatusHeadsUpEnabled: true,
    taskStatusHeadsUpEnabled: false, missionStatuses: ['completed'], taskStatuses: ['completed'],
    version: 1, updatedAt: '2026-11-08' })!
}

it('admits native questions once into the approval queue, with baseline, quiet and preference suppression', () => {
  const source = { id: 'native-a', thread: { id: 'camp-native', title: '原会话' }, agentRunId: 'run-native',
    executionEpoch: 7, agentDisplayName: '爱丽丝', singleChat: null, createdAt: 1, expiresAt: null }
  const empty = { entries: [], overflowEntries: [] }
  const preferences = nativePreference()
  expect(reconcileNativeInteractionHeadsUp(empty, null, [source], preferences, null).entries).toEqual([])
  expect(reconcileNativeInteractionHeadsUp(empty, new Set(), [source], preferences, source.thread.id).entries).toEqual([])
  expect(reconcileNativeInteractionHeadsUp(empty, new Set(), [source], { ...preferences, approvalHeadsUpEnabled: false }, null).entries).toEqual([])
  // A disabled/quiet observation is still consumed; reopening settings does not replay it.
  expect(reconcileNativeInteractionHeadsUp(empty, new Set([source.id]), [source], preferences, null).entries).toEqual([])
  const queued = reconcileNativeInteractionHeadsUp(empty, new Set(), [source], preferences, null)
  const entry = queued.entries[0]
  expect(entry.signal.action).toMatchObject({ kind: 'open_native_interaction', interactionId: source.id,
    agentRunId: source.agentRunId, acknowledgementId: null, approvalId: null })
  expect(notificationHeadsUpPresentation(entry.signal).message).toBe('爱丽丝在等你回答')
  expect(shouldShowHeadsUp(entry.signal, preferences)).toBe(true)
  expect(reconcileNativeInteractionHeadsUp(queued, new Set([source.id]), [source], preferences, null)).toEqual(queued)
})

it('removes only expired or resolved native sources and retains independent native and approval requests', () => {
  const approval = episode('approval_pending')
  let state = applyNotificationHeadsUpChanges({ entries: [], overflowEntries: [] }, [change(approval, 1)])
  const source = { id: 'native-a', thread: { id: 'camp-native', title: '原会话' }, agentRunId: 'run-native',
    executionEpoch: 7, agentDisplayName: '雾切响子', singleChat: { conversationId: 'original-private',
      agentId: 'agent-2', agentDisplayName: '雾切响子', agentRunId: 'run-native' }, createdAt: 1, expiresAt: 100 }
  const next = { ...source, id: 'native-b', expiresAt: null }
  state = reconcileNativeInteractionHeadsUp(state, new Set(), [source, next], nativePreference(), null, 50)
  expect(state.entries[0].signal.semantic).toBe('approval_pending')
  expect(state.overflowEntries).toHaveLength(2)
  expect(state.overflowEntries[0].signal.action.singleChat?.conversationId).toBe('original-private')
  state = reconcileNativeInteractionHeadsUp(state, new Set([source.id, next.id]), [source, next], nativePreference(), null, 100)
  expect(state.overflowEntries.map(entry => entry.signal.action.interactionId)).toEqual([next.id])
  state = reconcileNativeInteractionHeadsUp(state, new Set([next.id]), [], nativePreference(), null, 101)
  expect(state.overflowEntries).toEqual([])
  expect(state.entries[0].signal.semantic).toBe('approval_pending')
})

it('localizes native attention without changing the original source name or permission semantics', async () => {
  const source = { id: 'native-a', thread: { id: 'camp-native', title: '原会话' }, agentRunId: 'run-native',
    executionEpoch: 7, agentDisplayName: 'Alice', singleChat: null, createdAt: 1, expiresAt: null }
  const entry = reconcileNativeInteractionHeadsUp({ entries: [], overflowEntries: [] }, new Set(), [source], nativePreference(), null).entries[0]
  await changeInterfaceLanguage(languageTestApi, 'en')
  try {
    expect(notificationHeadsUpPresentation(entry.signal)).toEqual({ label: 'Waiting for an answer', message: 'Alice is waiting for your answer' })
    const markup = renderToStaticMarkup(createElement(NotificationHeadsUp, { entry, busy: false, onOpen() {}, onDismiss() {} }))
    expect(markup).toContain('data-semantic="native_interaction_pending"')
    expect(markup).toContain('原会话')
    expect(markup).not.toContain('Allow once')
  } finally { await changeInterfaceLanguage(languageTestApi, 'zh-CN') }
})

describe('round completion after a mention', () => {
  const mention = change(episode('user_mention', { id: 'mention' }), 1)
  const completion = (messageId: string) => {
    const round = change(episode('round_completed', { id: 'round', kind: 'round', threadTurnId: null }), 2)
    round.headsUpSignal!.action = { ...action('round', 'open_camp_message'), messageId, agentRunId: 'run-round' }
    round.headsUpSignal!.preview = { messageId, authorDisplayName: '洛克', summary: '@你 请确认方案' }
    return round
  }

  it.each(['message-1', 'message-2'])('dispatches across desktop polls by message ID, even for identical text (%s)', messageId => {
    const recent = new Set<string>()
    const queue = new SystemNotificationQueue()
    const api = { prepare: vi.fn(), openSettings: vi.fn(), onActivate: vi.fn(), show: vi.fn(async () => undefined) }
    const round = completion(messageId)
    for (const item of [mention, round]) {
      const admitted = admitNotificationHeadsUpChanges([item], nativePreference(), 'system', recent)
      const state = applyNotificationHeadsUpChanges(emptyNotificationHeadsUpState(), admitted)
      queue.dispatch(state, api, false, null, '林')
    }
    expect(api.show).toHaveBeenCalledTimes(messageId === 'message-1' ? 1 : 2)
    expect(api.show).toHaveBeenCalledWith({ id: 'occurrence:mention', title: 'Current title', body: '洛克：@林 请确认方案' })
    expect(queue.consume('occurrence:mention')?.signal.action.messageId).toBe('message-1')
    expect(Boolean(queue.consume('occurrence:round'))).toBe(messageId !== 'message-1')
    expect(round.episode?.unread).toBe(true)
    expect(round.headsUpSignal?.semantic).toBe('round_completed')
  })

  it('keeps the Web mention alone with no overflow and respects disabled or quiet mentions', () => {
    const round = completion('message-1')
    const preference = nativePreference()
    const admitted = admitNotificationHeadsUpChanges([mention, round], preference, 'web', new Set())
    const state = applyNotificationHeadsUpChanges(emptyNotificationHeadsUpState(), admitted)
    expect(state.entries.map(entry => entry.signal.semantic)).toEqual(['user_mention'])
    expect(state.overflowEntries).toEqual([])
    const recent = new Set<string>()
    const disabled = { ...preference, userMentionHeadsUpEnabled: false }
    expect(admitNotificationHeadsUpChanges([mention, round], disabled, 'web', recent)
      .map(item => item.headsUpSignal?.semantic)).toEqual([undefined, 'round_completed'])
    admitNotificationHeadsUpChanges([mention], preference, 'quiet', recent)
    expect(admitNotificationHeadsUpChanges([round], preference, 'system', recent)).toEqual([round])
  })

  it('dismisses a message-targeted Web completion when its settling Run becomes visible', () => {
    const state = applyNotificationHeadsUpChanges(emptyNotificationHeadsUpState(), [completion('message-2')])
    const source = { threadId: 'camp-1', snapshotSequence: 2, surfaceVisible: true,
      messageIds: ['message-2'], campTurnIds: [], agentRunIds: ['another-run'], approvalIds: [] }
    expect(state.entries).toHaveLength(1)
    expect(filterVisibleNotificationHeadsUp(state, [source], true)).toBe(state)
    expect(filterVisibleNotificationHeadsUp(state, [{ ...source, agentRunIds: ['run-round'] }], true).entries).toEqual([])
  })

  it('bounds history and leaves missing previews, other messages and private replies alone', () => {
    const recent = new Set<string>()
    const mentions = Array.from({ length: 201 }, (_, i) => {
      const item = change(episode('user_mention'), i + 1)
      item.headsUpSignal!.action.messageId = `m${i}`
      return item
    })
    admitNotificationHeadsUpChanges(mentions, nativePreference(), 'web', recent)
    expect(recent.size).toBe(200)
    const other = completion('m0')
    const fallback = change(episode('round_completed'), 202)
    const reply = change(episode('single_chat_reply'), 203)
    reply.headsUpSignal!.preview = completion('m200').headsUpSignal!.preview
    const retained = [other, fallback, reply]
    expect(admitNotificationHeadsUpChanges(retained, nativePreference(), 'web', recent)).toEqual(retained)
    expect(admitNotificationHeadsUpChanges([completion('m200')], nativePreference(), 'web', recent)[0].headsUpSignal).toBeNull()
  })
})

describe('system and Web notification text', () => {
  it('keeps names and paths intact while stripping common Markdown and a truncated reference', () => {
    expect(notificationPlainText('@你 ## 结果\n> - **已完成** ~~旧~~ `file_name.ts`\n1. ~/Library * ~ _', '林'))
      .toBe('@林 结果 已完成 旧 file_name.ts ~/Library * ~ _')
    expect(notificationPlainText('```ts\nfoo\n```\n[链接](https://example.org) @你 [标题](rovai://thread/1)'))
      .toBe('foo 链接 @你 标题')
    expect(notificationPlainText('[标题](rovai://thread/…')).toBe('标题…')
    expect(notificationPlainText('@你 ## 结果 @你', '  ')).toBe('@你 结果 @你')
  })

  it('presents the frozen source, private context, same-name mission and fallback text', () => {
    const item = episode('turn_completed', { thread: { id: 't', title: '测试' } })
    const render = (semantic: NotificationSemantic, extra: Partial<NotificationHeadsUpSignal> = {}) => {
      const signal = { ...headsUpSignal(item, semantic), ...extra }
      return notificationHeadsUpPresentation(signal, item.thread.title, '甲').message
    }
    const preview = { messageId: 'message-1', authorDisplayName: '洛可', summary: '**已完成**' }
    expect(render('round_completed', { preview })).toBe('洛可：已完成')
    expect(render('round_completed', { preview: { ...preview, authorDisplayName: null } })).toBe('队员：已完成')
    expect(render('round_completed')).toBe('本轮已完成')
    expect(render('turn_completed', { preview })).toBe('本轮已完成')
    expect(render('turn_failed')).toBe('本轮执行失败')
    expect(render('turn_incomplete')).toBe('本轮执行失败')
    expect(render('approval_pending')).toBe('有操作等待你审批')
    expect(render('user_mention', { mention: null })).toBe('有人提到了你')
    const mention = { messageId: 'm', authorId: 'a', authorDisplayName: '洛可', summary: '@你 可以吗', available: true }
    expect(render('user_mention', { mention })).toBe('洛可：@甲 可以吗')
    expect(render('user_mention', { mention: { ...mention, available: false } })).toBe('洛可提到了你')
    const signal = headsUpSignal(item, 'single_chat_reply')
    signal.action.singleChat = { conversationId: 'c', agentId: 'a', agentDisplayName: '洛可', agentRunId: 'run' }
    const entry = { episode: item, signal, changeSequence: 1 }
    expect(systemNotificationText(entry, null, '甲')).toEqual({ title: '测试', body: '洛可在单聊中回复了你' })
    expect(notificationHeadsUpPresentation(signal).message).toBe('洛可已回复')
    signal.preview = preview
    expect(systemNotificationText(entry, null, '甲').body).toBe('与洛可单聊：已完成')
    expect(notificationHeadsUpPresentation(signal).message).toBe('已完成')
    const subject = { kind: 'mission' as const, id: 's', title: '测试', status: 'completed', sourceMessageId: 'm', sourceAgentRunId: null, relatedRunIds: [] }
    const source = { ...signal.action, singleChat: null, subject }
    expect(render('mission_needs_you', { action: source, mention })).toBe('需要你：@甲 可以吗')
    expect(render('mission_needs_you', { action: source })).toBe('需要你')
    expect(render('mission_status_changed', { action: source })).toBe('使命已完成')
    expect(render('task_status_changed', { action: { ...source, subject: { ...subject, kind: 'task' } } })).toBe('任务「测试」已完成')
  })

  it('drops foreground entries and registers each background click before show, including overflow', () => {
    const queue = new SystemNotificationQueue()
    const item = episode('turn_completed')
    const entry = { episode: item, signal: headsUpSignal(item, 'turn_completed'), changeSequence: 1 }
    const other = { ...entry, signal: headsUpSignal(item, 'turn_failed') }
    other.signal.action.acknowledgementId = 'second'
    const state = { entries: [entry], overflowEntries: [other] }
    const open = vi.fn()
    const api = { prepare: vi.fn(), openSettings: vi.fn(), onActivate: vi.fn(),
      show: vi.fn(async ({ id }: { id: string }) => {
        const saved = queue.consume(id)
        if (saved) open(saved)
        expect(queue.consume(id)).toBeUndefined()
      }) }
    expect(headsUpDestination(undefined, true)).toBe('web')
    expect(headsUpDestination(api, true)).toBe('quiet')
    expect(headsUpDestination(api, false)).toBe('system')
    queue.dispatch({ entries: [entry], overflowEntries: [] }, api, true, null, '')
    queue.dispatch(state, api, false, null, '')
    queue.dispatch(state, api, false, null, '')
    expect(api.show).toHaveBeenCalledTimes(1)
    expect(open).toHaveBeenCalledExactlyOnceWith(other)
    expect(queue.consume('missing')).toBeUndefined()
  })
})

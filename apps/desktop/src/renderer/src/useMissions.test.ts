import { describe, expect, it } from 'vitest'
import { shouldRefreshMissionsForEvent, unreadMissionCount } from './useMissions'

describe('unreadMissionCount', () => {
  it('counts unread Mission replies independently of Mission status', () => {
    expect(unreadMissionCount([
      { status: 'needs_you', hasUnread: false },
      { status: 'running', hasUnread: true },
      { status: 'completed', hasUnread: true }
    ])).toBe(2)
  })
})

it('ignores ordinary Thread switching and refreshes only known Mission changes', () => {
  const ids = new Set(['mission-camp'])
  for (const reason of ['threads.enter', 'navigation.campViewed', 'agent_run.terminal']) {
    expect(shouldRefreshMissionsForEvent({ method: 'navigation.invalidated', params: { reason, threadId: 'ordinary-camp' } }, ids)).toBe(false)
  }
  for (const reason of ['navigation.campViewed', 'agent_run.terminal']) {
    expect(shouldRefreshMissionsForEvent({ method: 'navigation.invalidated', params: { reason, threadId: 'mission-camp' } }, ids)).toBe(true)
  }
  expect(shouldRefreshMissionsForEvent({ method: 'agent_run.runtime_cleanup_completed', params: { threadId: 'mission-camp' } }, ids)).toBe(true)
  expect(shouldRefreshMissionsForEvent({ method: 'agent_run.runtime_cleanup_completed', params: { threadId: 'ordinary-camp' } }, ids)).toBe(false)
  expect(shouldRefreshMissionsForEvent({ method: 'runtime.state', params: { status: 'ready' } }, ids)).toBe(true)
  expect(shouldRefreshMissionsForEvent({ method: 'runtime.state', params: { status: 'starting' } }, ids)).toBe(false)
  expect(shouldRefreshMissionsForEvent({ method: 'missions.invalidated', params: {} }, ids)).toBe(true)
  expect(shouldRefreshMissionsForEvent({ method: 'members.invalidated', params: { reason: 'members.update' } }, ids)).toBe(true)
  expect(shouldRefreshMissionsForEvent({ method: 'events.batch', params: { events: [{ eventType: 'camp_message.sent', threadId: 'ordinary-camp' }] } }, ids)).toBe(false)
})

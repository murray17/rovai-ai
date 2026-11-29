import { describe, expect, it } from 'vitest'
import type { ThreadCreationPreflight } from '@contracts'
import { memberCreationHelper } from './member-creation-flow'
import { moveRosterMember } from './use-member-reorder'

describe('AI member creation entry', () => {
  const member = (agentId: string, memberOrder: number, runtimeReadiness: 'ready' | 'light_ready' | 'runtime_not_configured' = 'ready') =>
    ({ agentId, displayName: agentId, memberOrder, runtimeReadiness, runtimeConfigured: runtimeReadiness !== 'runtime_not_configured' })
  it('uses successful helper, then available default lead, then stable roster order, or manual creation', () => {
    const preflight: ThreadCreationPreflight = { admissible: true, blockers: [], initialLeadAgentId: 'c', lastMemberCreationHelperAgentId: 'a',
      presentMembers: [member('c', 3), member('b', 1, 'light_ready'), member('a', 2)] }
    expect(memberCreationHelper(preflight, 'c')).toBe('a')
    preflight.presentMembers[2].runtimeConfigured = false
    expect(memberCreationHelper(preflight, 'c')).toBe('c')
    expect(memberCreationHelper(preflight, 'removed-lead')).toBe('b')
    preflight.presentMembers = [member('unconfigured', 0, 'runtime_not_configured')]
    expect(memberCreationHelper(preflight, 'unconfigured')).toBeNull()
    preflight.presentMembers = []
    expect(memberCreationHelper(preflight, null)).toBeNull()
  })
  it('moves the selected roster row without losing hidden members', () => {
    expect(moveRosterMember(['a', 'hidden', 'b', 'away'], 'a', 'b')).toEqual(['hidden', 'b', 'a', 'away'])
    expect(moveRosterMember(['a', 'b'], 'gone', 'a')).toEqual(['a', 'b'])
  })
})

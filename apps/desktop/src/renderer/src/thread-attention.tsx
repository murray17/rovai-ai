import type { MissionRecord, NotificationThreadAttention } from '@contracts'
import { uiAttribute } from './interface-language'

export type AttentionMark = 'approval' | 'question' | 'failure' | 'unread' | null
export type AttentionCounts = { waiting: number; failed: number; unread: number }

export function threadMark(fact?: NotificationThreadAttention, unread = false): AttentionMark {
  if (fact?.pendingApproval) return 'approval'
  if (fact?.pendingQuestion) return 'question'
  if (fact?.unreadFailure) return 'failure'
  return unread || fact?.unreadSingleChat ? 'unread' : null
}

export function markText(mark: AttentionMark): string {
  switch (mark) {
    case 'approval': return uiAttribute('等你审批')
    case 'question': return uiAttribute('等你回答')
    case 'failure': return uiAttribute('有执行失败')
    case 'unread': return uiAttribute('未读')
    default: return ''
  }
}

export function AttentionIcon({ mark }: { mark: NonNullable<AttentionMark> }): React.JSX.Element {
  return <svg className="thread-attention-icon" data-attention={mark} aria-hidden="true"
    width="12" height="12" viewBox="0 0 24 24" stroke="currentColor" fill="none"
    strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    {mark === 'failure'
      ? <><circle cx="12" cy="12" r="9.6"/><path d="M12 7.1v6m0 3.4v.2"/></>
      : <path d="M6.5 13.6V5.8a1.7 1.7 0 0 1 3.4 0v5.1-7.3a1.7 1.7 0 0 1 3.4 0v7.3-6.2a1.7 1.7 0 0 1 3.4 0v7-4.2a1.7 1.7 0 0 1 3.4 0v6.6c0 4.7-2.8 7.8-7.7 7.8-3 0-5-1.6-6.6-4L2.5 13a1.9 1.9 0 0 1 3-2.2l1 1.3"/>}
  </svg>
}

export function missionAttentionCounts(
  missions: readonly Pick<MissionRecord, 'missionId' | 'status' | 'hasUnread'>[],
  threads: Iterable<NotificationThreadAttention>
): AttentionCounts {
  const waiting = new Set<string>()
  const failed = new Set<string>()
  const unread = new Set<string>()
  for (const mission of missions) {
    if (mission.status === 'needs_you') waiting.add(mission.missionId)
    if (mission.hasUnread) unread.add(mission.missionId)
  }
  for (const fact of threads) {
    if (!fact.missionId) continue
    if (fact.pendingApproval || fact.pendingQuestion) waiting.add(fact.missionId)
    if (fact.unreadFailure) failed.add(fact.missionId)
    if (fact.unreadSingleChat) unread.add(fact.missionId)
  }
  return { waiting: waiting.size, failed: failed.size, unread: unread.size }
}

type GroupCounts = AttentionCounts & { privateReplies: number; manual: number; interrupted: number }

export function attentionSummary(counts: AttentionCounts | GroupCounts) {
  const { waiting, failed, unread } = counts
  const group = 'privateReplies' in counts ? counts : null
  const hasUnread = Boolean(unread || group?.privateReplies || group?.manual || group?.interrupted)
  const mark: AttentionMark = waiting ? 'approval' : failed ? 'failure' : hasUnread ? 'unread' : null
  const label = [
    waiting ? uiAttribute('{0} 个在等你', waiting) : '',
    failed ? uiAttribute('{0} 个执行失败', failed) : '',
    unread ? group ? uiAttribute('{0} 个会话有新回复', unread) : uiAttribute('{0} 个使命有未读回复', unread) : '',
    group?.privateReplies ? uiAttribute('{0} 个会话有新的单聊回复', group.privateReplies) : '',
    group?.manual ? uiAttribute('{0} 个会话已标记未读', group.manual) : '',
    group?.interrupted ? uiAttribute('{0} 个会话有未查看的执行中断', group.interrupted) : ''
  ].filter(Boolean).join(uiAttribute('，'))
  return { mark, label }
}

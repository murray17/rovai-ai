import type { NotificationHeadsUpSignal, SystemNotificationApi } from '@contracts'
import type { NotificationHeadsUpEntry, NotificationHeadsUpState } from './NotificationAttentionController'
import { formatThreadTitle } from './camp-title'
import { uiAttribute } from './interface-language'

export function notificationPlainText(value: string | null | undefined, currentUserName = ''): string {
  const raw = value?.trim() ?? ''
  const prefix = /^@你\s+/.exec(raw)?.[0] ?? ''
  const text = raw.slice(prefix.length)
    .replace(/^\s*(?:```|~~~).*$/gm, '')
    .replace(/^[ \t]*(?:>[ \t]*|(?:[#]{1,6}|[-+*]|\d+[.)])[ \t]+)+/gm, '')
    .replace(/!?\[([^\]\n]+)\]\((?:[^()\n]|\([^()\n]*\))*\)/g, '$1')
    .replace(/!?\[([^\]\n]+)\]\([^)\n]*$/, '$1…')
    .replace(/(\*\*|~~|`+)(.+?)\1/g, '$2')
    .replace(/\s+/g, ' ').trim()
  return ((prefix ? '@你 ' : '') + text).trim().replaceAll('@你', () => `@${currentUserName.trim() || '你'}`)
}

export function notificationHeadsUpPresentation(
  signal: NotificationHeadsUpSignal, threadTitle = '', currentUserName = ''
): { label: string; message: string } {
  const preview = notificationPlainText(signal.preview?.summary, currentUserName)
  const member = uiAttribute('队员')
  switch (signal.semantic) {
    case 'native_interaction_pending':
      return { label: uiAttribute('等待回答'), message: uiAttribute('{0}在等你回答', signal.nativeInteraction?.agentDisplayName ?? member) }
    case 'approval_pending':
      return { label: uiAttribute('待审批'), message: uiAttribute('有操作等待你审批') }
    case 'turn_failed':
    case 'turn_incomplete':
      return { label: uiAttribute('执行失败'), message: uiAttribute('本轮执行失败') }
    case 'run_stopped':
      return { label: uiAttribute('执行已停止'), message: uiAttribute('本轮执行已停止') }
    case 'turn_completed':
    case 'round_completed':
      return { label: uiAttribute('本轮完成'), message: signal.semantic === 'round_completed' && preview
        ? uiAttribute('{0}：{1}', signal.preview?.authorDisplayName?.trim() || member, preview)
        : uiAttribute('本轮已完成') }
    case 'single_chat_reply':
      return { label: uiAttribute('单聊回复'), message: preview || uiAttribute('{0}已回复', signal.action.singleChat?.agentDisplayName || member) }
    case 'mission_needs_you': {
      const title = signal.action.subject?.title || uiAttribute('使命')
      const question = signal.mention?.available && signal.action.subject?.sourceMessageId === signal.mention.messageId
        ? notificationPlainText(signal.mention.summary, currentUserName) : ''
      const suffix = question ? uiAttribute('：{0}', question) : ''
      return { label: uiAttribute('使命需要你'), message: title === threadTitle
        ? uiAttribute('需要你{0}', suffix) : uiAttribute('使命「{0}」需要你{1}', title, suffix) }
    }
    case 'mission_status_changed':
    case 'task_status_changed': {
      const mission = signal.semantic === 'mission_status_changed'
      const kind = mission ? uiAttribute('使命') : uiAttribute('任务')
      const subject = signal.action.subject
      const status = { completed: uiAttribute('已完成'), in_progress: uiAttribute('进行中'), not_started: uiAttribute('未开始'), pending: uiAttribute('待开始'), blocked: uiAttribute('受阻'), cancelled: uiAttribute('已取消') }[subject?.status ?? ''] ?? uiAttribute('状态已更新')
      return { label: uiAttribute('{0}状态变更', kind), message: mission && subject?.title === threadTitle
        ? uiAttribute('使命{0}', status) : uiAttribute('{0}「{1}」{2}', kind, subject?.title || kind, status) }
    }
    case 'user_mention': {
      const author = signal.mention?.authorDisplayName?.trim()
      const summary = signal.mention?.available ? notificationPlainText(signal.mention.summary, currentUserName) : ''
      return { label: uiAttribute('提到你'), message: author
        ? summary ? uiAttribute('{0}：{1}', author, summary) : uiAttribute('{0}提到了你', author)
        : uiAttribute('有人提到了你') }
    }
  }
}

export function systemNotificationText(
  { episode, signal }: NotificationHeadsUpEntry, firstRunThreadId: string | null, currentUserName: string
): { title: string; body: string } {
  const title = formatThreadTitle(episode.thread, firstRunThreadId)
  const { message } = notificationHeadsUpPresentation(signal, title, currentUserName)
  const source = signal.action.singleChat
  let body = message
  if (source || signal.semantic === 'single_chat_reply') {
    const name = source?.agentDisplayName || signal.preview?.authorDisplayName || uiAttribute('队员')
    body = signal.semantic === 'single_chat_reply' && !notificationPlainText(signal.preview?.summary, currentUserName)
      ? uiAttribute('{0}在单聊中回复了你', name)
      : uiAttribute('与{0}单聊：{1}', name, message)
  }
  const chars = Array.from(body)
  return { title, body: chars.length <= 500 ? body : chars.slice(0, 499).join('') + '…' }
}

export function headsUpDestination(bridge: SystemNotificationApi | undefined, attentive: boolean): 'web' | 'quiet' | 'system' {
  return !bridge ? 'web' : attentive ? 'quiet' : 'system'
}

export const notificationEntryId = (entry: NotificationHeadsUpEntry): string =>
  entry.signal.action.acknowledgementId ?? entry.signal.action.actionId

export class SystemNotificationQueue {
  private readonly dispatched = new Set<string>()
  private readonly entries = new Map<string, NotificationHeadsUpEntry>()

  dispatch(state: NotificationHeadsUpState, api: SystemNotificationApi, attentive: boolean,
    firstRunThreadId: string | null, name: string): void {
    for (const entry of [...state.entries, ...state.overflowEntries]) {
      const id = notificationEntryId(entry)
      if (this.dispatched.has(id)) continue
      this.dispatched.add(id)
      if (this.dispatched.size > 1000) this.dispatched.delete(this.dispatched.values().next().value!)
      if (headsUpDestination(api, attentive) !== 'system') continue
      this.entries.set(id, entry)
      if (this.entries.size > 200) this.entries.delete(this.entries.keys().next().value!)
      void api.show({ id, ...systemNotificationText(entry, firstRunThreadId, name) }).catch(() => undefined)
    }
  }

  consume(id: string): NotificationHeadsUpEntry | undefined {
    const entry = this.entries.get(id)
    this.entries.delete(id)
    return entry
  }
}

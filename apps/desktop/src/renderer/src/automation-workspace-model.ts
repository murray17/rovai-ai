import type { AutomationNotifyChannel, AutomationProjectRef, AutomationRunSummary, AutomationSchedule, AutomationThreadNaming, AutomationView, AutomationWeekday, StoredCommandResult } from '@contracts'
import { automationStopReasons } from '../../shared/execution-presentation'
import type { ExecutionStatusShape } from './ExecutionStatusGlyph'
import { defaultThreadNaming } from './automation-thread-naming'
import { getInterfaceLanguage, uiAttribute } from './interface-language'
import { sharedRejectionMessage } from './operation-failure'

export type AutomationDraft = {
  name: string
  prompt: string
  memberId: string
  projectRef: AutomationProjectRef
  schedule: AutomationSchedule
  threadNaming: AutomationThreadNaming
  notifyChannels: AutomationNotifyChannel[]
}

export type TemplateId = 'issue-pr' | 'weekly-report' | 'release-notes'
export type SaveState = 'idle' | 'saving' | 'saved' | 'failed' | 'conflict'
export type AutomationIssue = {
  kind: 'save' | 'conflict' | 'action'
  message: string
}

export class AutomationCommandError extends Error {
  constructor(readonly code: string, message: string) {
    super(message)
  }
}

export const templates: Record<TemplateId, Pick<AutomationDraft, 'name' | 'prompt' | 'schedule'> & { description: string; icon: 'code' | 'calendar' | 'document' }> = {
  'issue-pr': {
    name: 'Issue / PR 巡检',
    description: '检查新增或更新的 Issue、PR 与评审进展，整理需要关注的事项。',
    icon: 'code',
    prompt: '检查当前项目新增和更新的 Issue、PR，整理需要我关注的风险、阻塞和下一步行动。',
    schedule: { kind: 'daily', at: '09:00' }
  },
  'weekly-report': {
    name: '每周周报总结',
    description: '汇总一周完成事项、进展与阻塞，生成可直接分享的周报。',
    icon: 'calendar',
    prompt: '汇总本周项目进展、已完成事项、未解决风险和下周优先事项，给出一份简洁周报。',
    schedule: { kind: 'weekly', weekday: 'friday', at: '17:30' }
  },
  'release-notes': {
    name: '新版更新说明',
    description: '读取近期完成的改动，整理成面向用户的简洁版本更新说明。',
    icon: 'document',
    prompt: '根据当前项目的变更和提交记录，整理面向用户的发布说明，并标出需要人工确认的内容。',
    schedule: { kind: 'manual' }
  }
}

/** A template becomes user-owned draft text when selected. Existing task text is never rewritten. */
export function localizedAutomationTemplate(id: TemplateId): typeof templates[TemplateId] {
  const template = templates[id]
  return {
    ...template,
    name: uiAttribute(template.name),
    description: uiAttribute(template.description),
    prompt: uiAttribute(template.prompt)
  }
}

export const weekdays: Array<{ value: AutomationWeekday; label: string }> = [
  { value: 'monday', label: '周一' },
  { value: 'tuesday', label: '周二' },
  { value: 'wednesday', label: '周三' },
  { value: 'thursday', label: '周四' },
  { value: 'friday', label: '周五' },
  { value: 'saturday', label: '周六' },
  { value: 'sunday', label: '周日' }
]

export const scheduleKinds: Array<{ value: AutomationSchedule['kind']; label: string }> = [
  { value: 'daily', label: '每天' },
  { value: 'weekdays', label: '工作日' },
  { value: 'weekly', label: '每周' },
  { value: 'once', label: '仅一次' },
  { value: 'cron', label: '自定义' },
  { value: 'manual', label: '手动触发' }
]

export function defaultDraft(memberId: string): AutomationDraft {
  return {
    name: '',
    prompt: '',
    memberId,
    projectRef: { kind: 'quick_chat' },
    schedule: { kind: 'daily', at: '09:00' },
    threadNaming: defaultThreadNaming(),
    notifyChannels: []
  }
}

export function draftFromAutomation(automation: AutomationView): AutomationDraft {
  return {
    name: automation.name,
    prompt: automation.prompt,
    memberId: automation.memberId,
    projectRef: automation.projectRef,
    schedule: automation.schedule,
    // Historical command replay retains its original payload, before this field existed.
    threadNaming: { ...defaultThreadNaming(), ...automation.threadNaming },
    notifyChannels: automation.notifyChannels
  }
}

export function draftFingerprint(draft: AutomationDraft): string {
  return JSON.stringify(draft)
}

export function automationFromResult(result: StoredCommandResult): AutomationView {
  if (result.status === 'rejected') {
    if (result.code === 'automation.schedule_in_past') {
      throw new AutomationCommandError(result.code, uiAttribute('请选择晚于现在的时间。'))
    }
    const message = sharedRejectionMessage(result.code)
      ?? (result.code === 'command.version_conflict'
        ? uiAttribute('任务已在其他位置更新。请选择重新载入，或确认保留当前草稿后重试。')
        : uiAttribute('任务保存失败，请重试。'))
    throw new AutomationCommandError(result.code, message)
  }
  return result.payload as unknown as AutomationView
}

export function projectValue(project: AutomationProjectRef): string {
  return project.kind === 'quick_chat' ? 'quick-chat' : project.path
}

export function projectFromValue(value: string): AutomationProjectRef {
  return value === 'quick-chat' ? { kind: 'quick_chat' } : { kind: 'directory', path: value }
}

export function scheduleWithKind(kind: AutomationSchedule['kind']): AutomationSchedule {
  switch (kind) {
    case 'daily': return { kind, at: '09:00' }
    case 'weekdays': return { kind, at: '09:00' }
    case 'weekly': return { kind, weekday: 'monday', at: '09:00' }
    case 'once': {
      const tomorrow = new Date()
      tomorrow.setDate(tomorrow.getDate() + 1)
      const date = [
        tomorrow.getFullYear(),
        String(tomorrow.getMonth() + 1).padStart(2, '0'),
        String(tomorrow.getDate()).padStart(2, '0')
      ].join('-')
      return { kind, date, at: '09:00' }
    }
    case 'cron': return { kind, expression: '0 9 * * 1-5' }
    case 'manual': return { kind }
  }
}

export function scheduleLabel(schedule: AutomationSchedule): string {
  switch (schedule.kind) {
    case 'daily': return uiAttribute('每天 {0}', schedule.at)
    case 'weekdays': return uiAttribute('工作日 {0}', schedule.at)
    case 'weekly': return uiAttribute('每{0} {1}', uiAttribute(weekdays.find((day) => day.value === schedule.weekday)?.label ?? '周一'), schedule.at)
    case 'once': return `${schedule.date} ${schedule.at}`
    case 'cron': return `Cron · ${schedule.expression}`
    case 'manual': return uiAttribute('手动触发')
  }
}

export function dateTimeLabel(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(getInterfaceLanguage() === 'en' ? 'en-US' : 'zh-CN', {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
  }).format(date)
}

export function runStatus(run: AutomationRunSummary | null): {
  label: string
  tone: 'idle' | 'success' | 'running' | 'attention' | 'danger'
  detail: string | null
  glyph: ExecutionStatusShape
} {
  if (!run) return { label: uiAttribute('尚未运行'), tone: 'idle', detail: null, glyph: 'recorded' }
  if (run.status === 'completed' && ['failed', 'partial'].includes(run.notificationStatus)) {
    return { label: uiAttribute('已完成 · 通知失败'), tone: 'attention', detail: null, glyph: 'completed' }
  }
  if (run.status === 'completed') return { label: uiAttribute('已完成'), tone: 'success', detail: null, glyph: 'completed' }
  if (run.status === 'running') return { label: uiAttribute('执行中'), tone: 'running', detail: null, glyph: 'running' }
  if (run.status === 'cancelling') return { label: uiAttribute('正在停止…'), tone: 'attention', detail: null, glyph: 'cancelling' }
  if (run.status === 'skipped') {
    return {
      label: uiAttribute('已跳过'),
      tone: 'idle',
      detail: run.reason === 'overlap' ? uiAttribute('上一次还没结束') : uiAttribute('应用退出或休眠时错过'),
      glyph: 'skipped'
    }
  }
  const stopReason = automationStopReasons.get(run.reason ?? '')
  if (run.reason === 'stopped' || stopReason) {
    return { label: uiAttribute('已停止'), tone: 'idle', detail: stopReason ? uiAttribute(stopReason) : null, glyph: 'stopped' }
  }
  const detail = run.reason === 'no_result' ? uiAttribute('没有发布结果')
    : run.reason === 'runtime_not_ready' ? uiAttribute('队员的智能体不可用')
      : run.reason === 'execution_failed' ? null : run.reason
  return { label: uiAttribute('执行失败'), tone: 'danger', detail, glyph: 'failed' }
}

export type AutomationFilter = 'all' | 'enabled' | 'closed'

export function automationPlanState(task: AutomationView): 'manual' | 'ended' | 'scheduled' {
  const { schedule } = task
  if (schedule.kind === 'manual') return 'manual'
  if (!task.enabled && schedule.kind === 'once') {
    const scheduledAt = new Date(`${schedule.date}T${schedule.at}:00`).getTime()
    return scheduledAt > Date.now() ? 'scheduled' : 'ended'
  }
  return 'scheduled'
}

const planPresentation = {
  scheduled: {
    row: 'switch', toolbar: 'switch',
    label: (task: AutomationView) => task.enabled ? uiAttribute('已开启') : uiAttribute('已关闭'),
    timing: (task: AutomationView) => task.enabled && task.nextRunAt ? uiAttribute('下次 {0}', dateTimeLabel(task.nextRunAt)) : null
  },
  manual: {
    row: 'label', toolbar: 'run-once',
    label: () => uiAttribute('手动触发'),
    timing: (task: AutomationView) => task.lastRun ? uiAttribute('上次 {0}', dateTimeLabel(task.lastRun.createdAt)) : uiAttribute('尚未运行')
  },
  ended: {
    row: 'label', toolbar: 'run-once',
    label: () => uiAttribute('计划已结束'),
    timing: () => null
  }
} as const

export function describeAutomationPlan(task: AutomationView) {
  const kind = automationPlanState(task)
  const { row, toolbar, label, timing } = planPresentation[kind]
  return {
    kind, row, toolbar, label: label(task), timing: timing(task),
    summary: kind === 'manual' ? null : scheduleLabel(task.schedule)
  }
}

export function compactPlanLine(task: AutomationView, plan: ReturnType<typeof describeAutomationPlan>): string {
  if (plan.kind === 'manual' || plan.kind === 'ended') return plan.label
  return [task.enabled ? null : plan.label, plan.summary].filter(Boolean).join(' · ')
}

export function filterAutomations(automations: AutomationView[], filter: AutomationFilter, query: string): AutomationView[] {
  const needle = query.trim().toLocaleLowerCase()
  return automations.filter((item) => (filter === 'all' || (item.schedule.kind !== 'manual' && item.enabled === (filter === 'enabled')))
    && (!needle || [item.name, item.prompt, scheduleLabel(item.schedule)].some((value) => value.toLocaleLowerCase().includes(needle))))
}

export const AUTOMATION_MIN_LIST_WIDTH = 208
export const AUTOMATION_DEFAULT_LIST_WIDTH = 248

export function automationListWidth(requested: number, available: number): number {
  return Math.round(Math.max(AUTOMATION_MIN_LIST_WIDTH, Math.min(requested, available - 327)))
}

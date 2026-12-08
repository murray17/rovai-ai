import { describe, expect, it } from 'vitest'
import type { AutomationRunSummary, AutomationView } from '@contracts'
import { changeAutomationList, emptyAutomationList } from './automation-list'
import { automationPlanState, compactPlanLine, defaultDraft, describeAutomationPlan, runStatus } from './automation-workspace-model'

function task(id: string, overrides: Partial<AutomationView> = {}): AutomationView {
  return { ...defaultDraft('member'), automationId: id, name: id, version: 1, enabled: true, nextRunAt: null,
    lastRun: null, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', ...overrides }
}
const work = task('work')
const later = '2026-02-02T00:00:00Z'
const paused = task('paused', { enabled: false })
const manual = task('manual', { schedule: { kind: 'manual' } })
const initial = changeAutomationList(emptyAutomationList(), { type: 'loaded', tasks: [work, paused, manual] })

describe('scheduled task list membership', () => {
  it('preserves the current rows as definitions change in either direction', () => {
    const closed = changeAutomationList(initial, { type: 'criteria', filter: 'closed', query: '' })
    const tasks = [task('work', { enabled: false, updatedAt: later }), task('paused', { enabled: true }), manual]
    const refreshed = changeAutomationList(closed, { type: 'loaded', tasks })
    expect(refreshed.visibleIds).toEqual(['paused'])
    expect(refreshed.records.get('paused')?.enabled).toBe(true)
    const all = changeAutomationList(refreshed, { type: 'criteria', filter: 'all', query: '' })
    expect(changeAutomationList(all, { type: 'criteria', filter: 'closed', query: '' }).visibleIds).toEqual(['work'])
  })

  it('uses the receipt for the next sort even before a new list response, breaking ties by descending ID', () => {
    const saved = changeAutomationList(initial, { type: 'saved', task: { ...paused, version: 2, enabled: true, updatedAt: later } })
    expect(saved.visibleIds).toEqual(initial.visibleIds)
    expect(changeAutomationList(saved, { type: 'criteria', filter: 'enabled', query: '' }).visibleIds).toEqual(['paused', 'work'])
    const old = changeAutomationList(saved, { type: 'saved', task: paused })
    expect(old.records.get('paused')?.enabled).toBe(true)
    expect(initial.visibleIds).toEqual(['work', 'paused', 'manual'])
  })

  it('pins a local creation outside the current criteria and removes deleted definitions immediately', () => {
    const search = changeAutomationList(initial, { type: 'criteria', filter: 'enabled', query: 'work' })
    const created = task('other', { schedule: { kind: 'manual' }, updatedAt: later })
    const receipt = changeAutomationList(search, { type: 'created', task: created })
    expect(receipt.visibleIds).toEqual(['other', 'work'])
    const refreshed = changeAutomationList(receipt, { type: 'loaded', tasks: [created, work, paused, manual] })
    expect(refreshed.visibleIds).toEqual(receipt.visibleIds)
    const removed = changeAutomationList(refreshed, { type: 'deleted', id: 'work' })
    expect(removed.visibleIds).toEqual(['other'])
    expect(changeAutomationList(removed, { type: 'saved', task: work }).records.has('work')).toBe(false)
    expect(changeAutomationList(removed, { type: 'criteria', filter: 'enabled', query: '' }).visibleIds).toEqual([])
  })

  it('prepends only external creations matching both the filter and search', () => {
    const scoped = changeAutomationList(initial, { type: 'criteria', filter: 'enabled', query: 'work' })
    const matching = task('external', { name: 'work report' })
    const wrongFilter = task('closed', { name: 'work digest', enabled: false })
    const wrongQuery = task('notes')
    const manualWork = { ...manual, automationId: 'manual-work', name: 'work notes' }
    const tasks = [matching, wrongFilter, wrongQuery, manualWork, ...initial.records.values()]
    const refreshed = changeAutomationList(scoped, { type: 'loaded', tasks })
    expect(refreshed.visibleIds).toEqual(['external', 'work'])
    expect(changeAutomationList(refreshed, { type: 'loaded', tasks }).visibleIds).toEqual(refreshed.visibleIds)
    const all = changeAutomationList(refreshed, { type: 'criteria', filter: 'all', query: '' })
    expect(all.visibleIds).toHaveLength(tasks.length)
    const closed = changeAutomationList(refreshed, { type: 'criteria', filter: 'closed', query: 'work' })
    expect(closed.visibleIds).toEqual(['closed'])
  })

  it('pins the local creation even when a refresh has already seen a newer version', () => {
    const closed = changeAutomationList(initial, { type: 'criteria', filter: 'closed', query: '' })
    const created = task('other', { schedule: { kind: 'manual' } })
    const latest = { ...created, version: 2, name: 'new name' }
    const loaded = changeAutomationList(closed, { type: 'loaded', tasks: [latest, work, paused, manual] })
    expect(loaded.visibleIds).toEqual(['paused'])
    const receipt = changeAutomationList(loaded, { type: 'created', task: created })
    expect(receipt.visibleIds).toEqual(['other', 'paused'])
    expect(receipt.records.get('other')).toEqual(latest)
    expect(changeAutomationList(receipt, { type: 'created', task: created }).visibleIds).toEqual(receipt.visibleIds)
    const enabled = changeAutomationList(receipt, { type: 'criteria', filter: 'enabled', query: '' })
    expect(enabled.visibleIds).toEqual(['work'])
  })

  it('keeps a local creation above initial matches when the initial read finishes', () => {
    const created = task('other')
    const starting = changeAutomationList(emptyAutomationList(), { type: 'criteria', filter: 'closed', query: '' })
    const beforeRead = changeAutomationList(starting, { type: 'created', task: created })
    expect(changeAutomationList(beforeRead, { type: 'loaded', tasks: [created, work, paused] }).visibleIds).toEqual(['other', 'paused'])
  })

  it('keeps manual tasks out of both automatic filters and distinguishes ended from paused once schedules', () => {
    for (const enabled of [true, false]) {
      const all = changeAutomationList(emptyAutomationList(), { type: 'loaded', tasks: [{ ...manual, enabled }] })
      for (const filter of ['enabled', 'closed'] as const) {
        expect(changeAutomationList(all, { type: 'criteria', filter, query: '' }).visibleIds).toEqual([])
      }
    }
    const once = task('once', { schedule: { kind: 'once', date: '2000-01-01', at: '12:30' }, enabled: false })
    expect(automationPlanState(once)).toBe('ended')
    expect(automationPlanState({ ...once, schedule: { kind: 'once', date: '2099-01-01', at: '12:30' } })).toBe('scheduled')
    expect(automationPlanState(manual)).toBe('manual')
  })
})

describe('scheduled task presentation', () => {
  it.each([
    [task('daily', { schedule: { kind: 'daily', at: '09:00' } }), '每天 09:00'],
    [task('paused', { enabled: false, schedule: { kind: 'daily', at: '09:00' } }), '已关闭 · 每天 09:00'],
    [manual, '手动触发'],
    [task('ended', { enabled: false, schedule: { kind: 'once', date: '2000-01-01', at: '12:30' } }), '计划已结束'],
  ] as const)('describes the compact task row with %s', (record, label) => {
    expect(compactPlanLine(record, describeAutomationPlan(record))).toBe(label)
  })

  const run: AutomationRunSummary = {
    runId: 'run-history', status: 'running', reason: null, notificationStatus: 'none',
    threadId: 'thread-history', resultMessageId: null, endedAt: null,
    createdAt: '2026-01-01T00:00:00Z', scheduledFor: '2026-01-01T00:00:00Z',
  }
  it.each([
    ['running', null, 'none', '执行中', null, 'running', 'running'],
    ['cancelling', null, 'none', '正在停止…', null, 'attention', 'cancelling'],
    ['completed', null, 'sent', '已完成', null, 'success', 'completed'],
    ['completed', null, 'failed', '已完成 · 通知失败', null, 'attention', 'completed'],
    ['completed', null, 'partial', '已完成 · 通知失败', null, 'attention', 'completed'],
    ['skipped', 'overlap', 'none', '已跳过', '上一次还没结束', 'idle', 'skipped'],
    ['skipped', 'missed', 'none', '已跳过', '应用退出或休眠时错过', 'idle', 'skipped'],
    ['failed', 'stopped', 'none', '已停止', null, 'idle', 'stopped'],
    ['failed', 'interrupted', 'none', '已停止', '应用已退出', 'idle', 'stopped'],
    ['failed', 'timeout', 'none', '已停止', '超过 1 小时', 'idle', 'stopped'],
    ['failed', 'interaction_required', 'none', '已停止', '后台无法等你确认', 'idle', 'stopped'],
    ['failed', 'no_result', 'none', '执行失败', '没有发布结果', 'danger', 'failed'],
    ['failed', 'runtime_not_ready', 'none', '执行失败', '队员的智能体不可用', 'danger', 'failed'],
    ['failed', 'execution_failed', 'none', '执行失败', null, 'danger', 'failed'],
    ['failed', 'future_reason', 'none', '执行失败', 'future_reason', 'danger', 'failed'],
  ] as const)('presents history status %s with reason %s and notification %s',
    (status, reason, notificationStatus, label, detail, tone, glyph) => {
      expect(runStatus({ ...run, status, reason, notificationStatus })).toEqual({ label, detail, tone, glyph })
    })
})

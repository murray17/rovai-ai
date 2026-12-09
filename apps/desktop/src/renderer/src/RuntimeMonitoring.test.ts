import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { usageSeriesPath } from './RuntimeUsageChart'
import type { RuntimeUsageSnapshot } from '@contracts'
import {
  MONITORING_BACKGROUND_MIN_INTERVAL_MS,
  MONITORING_EVENT_DEBOUNCE_MS,
  MONITORING_POLL_INTERVAL_MS,
  RuntimeMonitoring,
  RuntimeUsageEmpty,
  RuntimeUsageView,
  hasRuntimeUsage,
  monitoringEventRefreshDelay,
  shouldStartMonitoringBackgroundRefresh,
  shouldRefreshMonitoringEvent
} from './RuntimeMonitoring'

function snapshot(): RuntimeUsageSnapshot {
  const coverage = { eligibleRuns: 2, observedRuns: 2 }
  return {
    schemaVersion: 2,
    collection: { epoch: 'epoch-1', startedAt: '2026-08-17T02:22:00Z' },
    range: { from: '2026-08-17T02:22:00Z', to: '2026-08-17T03:22:00Z' },
    summary: {
      promptInputTotalTokens: 120,
      uncachedInputTokens: 80,
      cacheReadTokens: 40,
      cacheWriteTokens: 0,
      outputTokens: 30,
      reasoningOutputTokens: 10,
      cacheReadShare: 1 / 3,
      requestCacheHitRate: 0.5,
      cost: {
        run: [{ amount: '1.25', currency: 'USD', kind: 'run', source: 'runtime_reported' }],
        reconciliation: [],
        latestReconciledAt: null,
        difference: []
      }
    },
    trend: [{
      bucketStartAt: '2026-08-17T03:00:00Z',
      promptInputTotalTokens: 120,
      uncachedInputTokens: 80,
      cacheReadTokens: 40,
      cacheWriteTokens: 0,
      outputTokens: 30,
      reasoningOutputTokens: 10,
      cacheReadShare: 1 / 3,
      requestCacheHitRate: 0.5,
      cost: null
    }],
    byRuntime: [{
      runtimeKind: 'codex-cli',
      providerKey: null,
      modelKey: null,
      promptInputTotalTokens: 120,
      uncachedInputTokens: 80,
      cacheReadTokens: 40,
      cacheWriteTokens: 0,
      outputTokens: 30,
      reasoningOutputTokens: 10,
      cacheReadShare: 1 / 3,
      requestCacheHitRate: 0.5,
      cost: [],
      coverage
    }],
    byModel: [],
    coverage: {
      promptInputTotalTokens: coverage,
      uncachedInputTokens: coverage,
      cacheReadTokens: coverage,
      cacheWriteTokens: coverage,
      outputTokens: coverage,
      reasoningOutputTokens: coverage,
      requestCacheHitRate: coverage,
      cost: coverage
    }
  }
}

describe('RuntimeMonitoring', () => {
  it('breaks chart paths at unknown observations and retains explicit zero', () => {
    const point = snapshot().trend[0]
    const points = [12, 0, null, 8, null].map((value, index) => ({
      ...point, bucketStartAt: `2026-08-17T0${index}:00:00Z`, promptInputTotalTokens: value
    }))
    expect(usageSeriesPath(points, 'promptInputTotalTokens', index => index, value => value).trim())
      .toBe('M0,12 L1,0  M3,8')
  })

  it('shows reported zero and cost-only buckets without inventing token observations', () => {
    const data = snapshot()
    const point = data.trend[0]
    point.promptInputTotalTokens = 0
    point.outputTokens = point.cacheReadTokens = point.cacheWriteTokens = null
    expect(renderToStaticMarkup(createElement(RuntimeUsageView, { snapshot: data }))).toContain('monitoring-chart-svg')
    point.promptInputTotalTokens = null
    point.cost = [{ amount: '1.25', currency: 'USD', kind: 'run', source: 'runtime_reported' }]
    const markup = renderToStaticMarkup(createElement(RuntimeUsageView, { snapshot: data }))
    expect(markup).toContain('monitoring-trend-cost')
    expect(markup).not.toContain('monitoring-chart-svg')
  })

  it('shows the estimate note beside run cost, independently of provider billing', () => {
    const value = snapshot()
    const cost = value.summary.cost!
    const render = () => renderToStaticMarkup(createElement(RuntimeUsageView, { snapshot: value }))
    const note = '执行成本可能含估算。'
    expect(render().split('</dl>')[0]).toContain(note)
    cost.run[0].amount = '0'
    cost.reconciliation.push({ amount: '4', currency: 'USD', kind: 'reconciliation', source: 'provider' })
    const withBill = render()
    const [summary, details] = withBill.split('</dl>')
    expect(summary).toContain('USD 0')
    expect(summary).toContain(note)
    expect(details).not.toContain(note)
    cost.run = []
    expect(render()).not.toContain(note)
  })

  it('renders one concise Usage surface without legacy monitoring tabs', () => {
    const markup = renderToStaticMarkup(createElement(RuntimeMonitoring))
    expect(markup).toContain('<h1>运行监控</h1>')
    expect(markup).toContain('各智能体的 Token 用量与成本；— 表示未提供。')
    expect(markup).toContain('服务商')
    expect(markup).toContain('智能体会话')
    expect(markup).toContain('导出 JSON')
    expect(markup).toContain('正在读取用量')
    expect(markup).not.toContain('性能与可靠性')
    expect(markup).not.toContain('Session 延续率')
    expect(markup).not.toContain('Tool 耗时')
    expect(markup).not.toContain('Clean break')
    expect(markup).not.toContain('value="cline-cli"')
    expect(markup).not.toContain('value="hermes-cli"')
    expect(markup).toContain('value="command-code-cli"')
  })

  it('renders a full Usage snapshot with explicit zero and coverage', () => {
    const value = snapshot()
    const markup = renderToStaticMarkup(createElement(RuntimeUsageView, { snapshot: value }))
    expect(hasRuntimeUsage(value)).toBe(true)
    expect(markup).toContain('Input Token')
    expect(markup).toContain('Cache Write')
    expect(markup).toContain('>0</dd>')
    expect(markup).not.toContain('monitoring-coverage')
    expect(markup).toContain('<td>2/2</td>')
    expect(markup).toContain('USD 1.25')
    expect(markup).toContain('Codex')
    // Hiding new-use selectors must not erase persisted usage labels.
    for (const [kind, label] of [['cline-cli', 'Cline'], ['hermes-cli', 'Hermes Agent'], ['command-code-cli', 'Command Code']] as const) {
      value.byRuntime[0].runtimeKind = kind
      expect(renderToStaticMarkup(createElement(RuntimeUsageView, { snapshot: value }))).toContain(label)
    }
  })

  it('keeps missing fields unknown in a partial snapshot', () => {
    const value = snapshot()
    value.summary.cacheReadTokens = null
    value.summary.cacheReadShare = null
    value.coverage.cacheReadTokens = { eligibleRuns: 2, observedRuns: 0 }
    const markup = renderToStaticMarkup(createElement(RuntimeUsageView, { snapshot: value }))
    expect(markup).toContain('—')
    expect(markup).not.toContain('monitoring-coverage')
    expect(value.coverage.cacheReadTokens).toEqual({ eligibleRuns: 2, observedRuns: 0 })
    expect(markup).not.toContain('尚未上报')
  })

  it('keeps an enrolled Runtime visible when every Usage field is unknown', () => {
    const value = snapshot()
    value.summary = {
      promptInputTotalTokens: null,
      uncachedInputTokens: null,
      cacheReadTokens: null,
      cacheWriteTokens: null,
      outputTokens: null,
      reasoningOutputTokens: null,
      cacheReadShare: null,
      requestCacheHitRate: null,
      cost: null
    }
    value.byRuntime = [{
      ...value.byRuntime[0],
      runtimeKind: 'trae-cn-cli',
      promptInputTotalTokens: null,
      uncachedInputTokens: null,
      cacheReadTokens: null,
      cacheWriteTokens: null,
      outputTokens: null,
      reasoningOutputTokens: null,
      cacheReadShare: null,
      requestCacheHitRate: null,
      coverage: { eligibleRuns: 2, observedRuns: 0 }
    }]
    expect(hasRuntimeUsage(value)).toBe(true)
    const markup = renderToStaticMarkup(createElement(RuntimeUsageView, { snapshot: value }))
    expect(markup).toContain('TRAE')
    expect(markup).toContain('—')
    expect(markup).toContain('0/2')
  })

  it('recognizes and renders the empty state before any Run is enrolled', () => {
    const value = snapshot()
    value.summary = {
      promptInputTotalTokens: null,
      uncachedInputTokens: null,
      cacheReadTokens: null,
      cacheWriteTokens: null,
      outputTokens: null,
      reasoningOutputTokens: null,
      cacheReadShare: null,
      requestCacheHitRate: null,
      cost: null
    }
    value.byRuntime = []
    value.byModel = []
    expect(hasRuntimeUsage(value)).toBe(false)
    const markup = renderToStaticMarkup(createElement(RuntimeUsageEmpty))
    expect(markup).toBe('<section class="monitoring-state is-empty"><h2>暂无运行数据</h2></section>')
  })

  it('uses one bounded visible-page poll and throttles non-terminal events', () => {
    expect(MONITORING_POLL_INTERVAL_MS).toBeGreaterThanOrEqual(10_000)
    expect(MONITORING_POLL_INTERVAL_MS).toBeLessThanOrEqual(15_000)
    expect(MONITORING_BACKGROUND_MIN_INTERVAL_MS).toBeGreaterThanOrEqual(10_000)
    expect(MONITORING_BACKGROUND_MIN_INTERVAL_MS).toBeLessThanOrEqual(12_000)
    expect(MONITORING_EVENT_DEBOUNCE_MS).toBeGreaterThan(0)
    expect(shouldRefreshMonitoringEvent('monitoring.changed')).toBe(true)
    expect(shouldRefreshMonitoringEvent('agent_run.terminal')).toBe(true)
    expect(shouldRefreshMonitoringEvent('runtime.usage')).toBe(false)
    expect(shouldStartMonitoringBackgroundRefresh(20_000, 10_000)).toBe(true)
    expect(shouldStartMonitoringBackgroundRefresh(19_999, 10_000)).toBe(false)
    expect(monitoringEventRefreshDelay(15_000, 10_000, false)).toBe(5_000)
    expect(monitoringEventRefreshDelay(15_000, 10_000, true)).toBe(MONITORING_EVENT_DEBOUNCE_MS)
  })
})

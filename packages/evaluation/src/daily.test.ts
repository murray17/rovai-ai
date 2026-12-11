import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { dailyWindow, digest, renderTrends, runDaily, type DailyScope } from './daily'

const roots: string[] = []
afterEach(async () => { await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))) })
const scope: DailyScope = { threadIds: [], excludeThreadIds: [], excludeAutomationIds: ['analysis'] }
const now = new Date('2026-09-10T02:00:00Z')
describe('daily calendar and evidence contract', () => {
  it('prepared CLI rejects modified analysis input before it reaches an analysis model', async () => {
    const output=await mkdtemp(join(tmpdir(),'rovai-daily-test-'));roots.push(output)
    const result=await runDaily({output,timezone:'UTC',scope,exportTrace:async params=>{
      const facts={runs:[],deliveries:[],tools:[],deliveryEvents:[]}
      return {schemaVersion:1,window:params,scope:params,asOf:new Date().toISOString(),facts,factsDigest:digest(facts),metrics:{definitionVersion:2,runs:{terminalOutcomesInWindow:{}}}}
    }})
    const args=['scripts/eval-daily.mjs','prepared','--output',output,'--timezone','UTC']
    expect(JSON.parse(execFileSync(process.execPath,args,{encoding:'utf8'})).inputDigest).toBe(result.report.analysisInputDigest)
    const path=join(result.directory,'analysis-input.json'),pack=JSON.parse(await readFile(path,'utf8'))
    pack.yesterday.runs.createdInWindow=999
    await writeFile(path,JSON.stringify(pack))
    expect(()=>execFileSync(process.execPath,args,{stdio:'pipe'})).toThrow()
  })
  it('bounds metadata samples to their actual metric population and includes pending handoff evidence', async () => {
    const output=await mkdtemp(join(tmpdir(),'rovai-daily-test-'));roots.push(output)
    const facts={runs:[],deliveries:[{deliveryId:'old-open',deliveryKind:'public_a2a',dispatchDisposition:'dispatch',status:'pending',createdAt:'2026-09-08T01:00:00Z',waitCondition:'target_running'}],deliveryEvents:[{eventId:'completion-failure',deliveryKind:'completion',dispatchDisposition:'dispatch',eventType:'message_delivery.failed',occurredAt:'2026-09-09T01:00:00Z'}],tools:[{agentRunId:'r',operationId:'replayed',executionEpoch:1,sourceAuthority:'core',phase:'terminal',outcome:'failed',idempotentReplay:true,lastObservedAt:'2026-09-09T01:00:00Z'}]}
    const result=await runDaily({output,timezone:'Asia/Shanghai',now,scope,exportTrace:async params=>({schemaVersion:1,window:params,scope:params,asOf:now.toISOString(),facts,factsDigest:digest(facts),metrics:{definitionVersion:2,runs:{terminalOutcomesInWindow:{}},a2a:{terminalCoverage:{numerator:0,denominator:0},openWaitReasonsAsOf:{target_running:1}}}})})
    const pack=JSON.parse(await readFile(join(result.directory,'analysis-input.json'),'utf8'))
    expect(pack.samples.map((sample:{evidenceId:string})=>sample.evidenceId)).toEqual(['delivery:old-open'])
    expect(pack.samples[0]).toMatchObject({waitCondition:'target_running',cohort:'created_before_window'})
    expect(pack.coverage.analysisSamples.groups.pendingHandoffs).toMatchObject({eligible:1,selected:1,omitted:0})
  })
  it('uses complete local days including DST and rejects future, invalid dates and zones', () => {
    expect(dailyWindow('Asia/Shanghai', now)).toMatchObject({ date: '2026-09-09', since: '2026-09-08T16:00:00.000Z', until: '2026-09-09T16:00:00.000Z' })
    for (const [date, hours] of [['2026-03-08', 23], ['2026-11-01', 25]] as const) {
      const window = dailyWindow('America/New_York', new Date('2027-01-01'), date)
      expect((Date.parse(window.until) - Date.parse(window.since)) / 3_600_000).toBe(hours)
    }
    for (const date of ['2026-09-10', '2026-02-30', '../2026-01-01']) expect(() => dailyWindow('Asia/Shanghai', now, date)).toThrow()
    expect(() => dailyWindow('bad/zone', now)).toThrow()
  })
  it('retains a failed attempt, accepts verified evidence, freezes success and rejects scope reuse', async () => {
    const output = await mkdtemp(join(tmpdir(), 'rovai-daily-test-')); roots.push(output)
    const options = { output, timezone: 'Asia/Shanghai', now, scope }
    const failed = await runDaily({ ...options, exportTrace: async () => { throw new Error('Core unavailable') } })
    expect(failed.report.status).toBe('unavailable')
    expect(failed.report.metrics).toBeNull()
    const successful = await runDaily({ ...options, exportTrace: async params => {
      const facts = { runs: [{ agentRunId: 'r1', status: 'failed', failureCode: 'provider_error', endedAt: '2026-09-09T04:00:00Z', runtimeKind: 'codex-cli', runtimeVersion: 'test-version', observedModelId: null }], deliveries: [], tools: [], deliveryEvents: [] }
      return { schemaVersion: 1, window: { since: params.since, until: params.until }, scope: { ...params, excludeAutomationIds: ['analysis', 'analysis'] }, asOf: now.toISOString(), facts, factsDigest: digest(facts), exporter: { classifierVersion: 'activity-v4' }, coverage: { memoryCounters: 'unavailable' }, metrics: { definitionVersion: 1, runs: { terminalOutcomesInWindow: { failed: 1 } }, memory: { bodyReads: null, formalRevisions: null } } }
    } })
    expect(successful.report.status).toBe('available')
    expect(JSON.parse(await readFile(join(successful.directory, 'analysis-input.json'), 'utf8')).samples[0].evidenceId).toBe('run:r1')
    expect(successful.report.runtimeVersions).toMatchObject({ denominator: 1, unknownRuntime: 0, unknownModel: 1, groups: [{ runtimeKind: 'codex-cli', runtimeVersion: 'test-version', observedModelId: null, count: 1 }] })
    expect(JSON.parse(await readFile(join(failed.directory, 'report.json'), 'utf8')).status).toBe('unavailable')
    const reused = await runDaily({ ...options, exportTrace: async () => { throw new Error('Must not export twice') } })
    expect(reused.reused).toBe(true)
    expect(reused.directory).toBe(successful.directory)
    await runDaily({ ...options, date: '2026-09-08', exportTrace: async () => { throw new Error('Historical data unavailable') } })
    expect(JSON.parse(await readFile(join(output, 'latest.json'), 'utf8')).date).toBe('2026-09-09')
    await expect(runDaily({ ...options, scope: { ...scope, threadIds: ['new-camp'] }, exportTrace: async () => null })).rejects.toThrow('scope changed')
  })
  it('marks unaccounted runs unavailable and retries until the population reconciles', async () => {
    const output = await mkdtemp(join(tmpdir(), 'rovai-daily-test-'))
    roots.push(output)
    const options = { output, timezone: 'Asia/Shanghai', now, scope }
    const facts = { runs: [], deliveries: [], deliveryEvents: null, tools: [] }
    const population = { retainedRunsInWindow: 3, selected: 0, excludedByThread: 0,
      excludedByAutomation: 2, outsideThreadScope: 0, withoutThread: 0, unaccounted: 1 }
    const exportTrace = async (params: DailyScope & { since: string; until: string }) => ({
      schemaVersion: 2, scope: params, window: params, asOf: now.toISOString(), facts, factsDigest: digest(facts),
      population, metrics: { definitionVersion: 3, a2a: { eventsInWindow: null } }, coverage: { deliveryHistory: 'current_row_state_only' }
    })
    const failed = await runDaily({ ...options, exportTrace })
    expect(failed.report).toMatchObject({ status: 'unavailable', metrics: null,
      unavailableReason: 'Trace population mismatch: 1 runs neither selected nor excluded' })
    population.unaccounted = 0
    const stillMissing = await runDaily({ ...options, exportTrace })
    expect(stillMissing.report.status).toBe('unavailable')
    population.excludedByAutomation = 3
    const complete = await runDaily({ ...options, exportTrace })
    expect(complete.reused).toBe(false)
    expect(complete.directory).not.toBe(failed.directory)
    expect(complete.report).toMatchObject({ status: 'available', metrics: { a2a: { eventsInWindow: null } },
      coverage: { runPopulation: population, analysisSamples: { groups: {
        failedHandoffEvents: { status: 'unavailable', eligible: null, selected: 0, omitted: null }
      } } } })
  })
  it('rejects exported window fields or scalar filters before collecting a daily report', async () => {
    const output = await mkdtemp(join(tmpdir(), 'rovai-daily-test-')); roots.push(output)
    let exported = false
    for (const invalid of [{ ...scope, since: '2026-09-08T16:00:00Z' }, { ...scope, threadIds: 'camp-1' }]) {
      await expect(runDaily({ output, timezone: 'Asia/Shanghai', now, scope: invalid as unknown as DailyScope,
        exportTrace: async () => { exported = true; return null } })).rejects.toThrow('Daily scope requires only')
    }
    expect(exported).toBe(false)
  })
  it.each(['cached', 'new'] as const)('continues Camp-keyed history when the first Thread report is %s', async firstReport => {
    const output = await mkdtemp(join(tmpdir(), 'rovai-daily-test-'))
    roots.push(output)
    const timezone = 'Asia/Shanghai'
    const legacy = { campIds: ['one', 'two'], excludeCampIds: ['three'], excludeAutomationIds: ['analysis'] }
    const current = { threadIds: ['one', 'two'], excludeThreadIds: ['three'], excludeAutomationIds: ['analysis'] }
    const legacyKey = digest({ timezone, scope: legacy })
    const currentKey = digest({ timezone, scope: current })
    const definition = { reportDefinitionVersion: 3, exporter: null, coverage: null, definitionVersion: 2 }
    const metrics = { definitionVersion: 2, runs: { terminalOutcomesInWindow: { succeeded: 1 } } }
    const archived = {
      date: '2026-09-08', reportId: '2026-09-08-00000000-0000-4000-8000-000000000008', status: 'available', metrics,
      sourceDigest: digest({}), comparisonKey: digest({ ...definition, scopeKey: legacyKey }), runtimeVersions: null
    }
    const older = {
      ...archived, date: '2026-09-07', reportId: '2026-09-07-00000000-0000-4000-8000-000000000007',
      comparisonKey: digest({ ...definition, scopeKey: legacyKey, definitionVersion: 1 })
    }
    const historyPath = join(output, 'history.json')
    const oldHistory = JSON.stringify({ schemaVersion: 1, scopeKey: legacyKey, points: [older, archived] })
    await writeFile(historyPath, oldHistory)
    const archivedPath = join(output, archived.reportId, 'report.json')
    const archivedReport = JSON.stringify({ ...archived, scope: legacy, scopeKey: legacyKey })
    await mkdir(join(output, archived.reportId))
    await writeFile(archivedPath, archivedReport)

    const exportTrace = vi.fn(async (params: DailyScope & { since: string; until: string }) => ({
      schemaVersion: 1, window: params, scope: params, asOf: now.toISOString(), facts: {}, factsDigest: digest({}), metrics
    }))
    const options = { output, timezone, now, scope: { ...current, threadIds: ['two', 'one', 'two'] }, exportTrace }
    for (const change of [
      { timezone: 'UTC' },
      { scope: { ...current, threadIds: [] } },
      { scope: { ...current, excludeThreadIds: [] } },
      { scope: { ...current, excludeAutomationIds: [] } }
    ]) {
      await expect(runDaily({ ...options, ...change })).rejects.toThrow('scope changed')
    }
    expect(await readFile(historyPath, 'utf8')).toBe(oldHistory)

    if (firstReport === 'cached') {
      const cached = await runDaily({ ...options, date: archived.date })
      expect(cached.reused).toBe(true)
      expect(JSON.parse(await readFile(historyPath, 'utf8'))).toEqual({ schemaVersion: 1, scopeKey: currentKey, points: [older, archived] })
    }
    expect(exportTrace).not.toHaveBeenCalled()

    const fresh = await runDaily(options)
    expect(fresh.report.scope).toEqual(current)
    expect(fresh.report).toMatchObject({ status: 'available', scopeKey: currentKey, comparisonKey: digest({ ...definition, scopeKey: currentKey }) })
    expect(exportTrace).toHaveBeenCalledTimes(1)
    expect(exportTrace.mock.calls[0][0]).toEqual({ ...current, since: '2026-09-08T16:00:00.000Z', until: '2026-09-09T16:00:00.000Z' })
    const pack = JSON.parse(await readFile(join(fresh.directory, 'analysis-input.json'), 'utf8'))
    expect(pack.comparableHistory).toEqual([archived])
    const trends = JSON.parse(await readFile(join(fresh.directory, 'trend-data.json'), 'utf8'))
    expect(trends.points.map((point: { comparisonKey: string }) => point.comparisonKey)).toEqual([
      older.comparisonKey, fresh.report.comparisonKey, fresh.report.comparisonKey
    ])
    const history = JSON.parse(await readFile(historyPath, 'utf8'))
    expect(history.scopeKey).toBe(currentKey)
    expect(history.points.slice(0, 2)).toEqual([older, archived])
    expect(await readFile(archivedPath, 'utf8')).toBe(archivedReport)
  })
  it('keeps unknown memory values and gaps out of the plotted lines', () => {
    const metrics = { runs: { terminalOutcomesInWindow: { succeeded: 2 } }, memory: { bodyReads: null, formalRevisions: null } }
    const points = ['2026-09-01', '2026-09-03'].map(date => ({ date, metrics, reportId: date, sourceDigest: 'x', status: 'available', comparisonKey: 'same' }))
    const svg = renderTrends(points, 'same')
    expect(svg).toContain('未知 / 没有可比较数据')
    expect(svg).not.toContain('stroke="#2563eb" fill="none"')
    expect(svg).toContain('Run 完成')
    const unknown = renderTrends([{ ...points[0], metrics: { runs: { terminalOutcomesInWindow: { succeeded: null, failed: null, cancelled: null } } } }], 'same')
    expect(unknown).not.toContain('<circle')
  })
})

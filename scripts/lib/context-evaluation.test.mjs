import assert from 'node:assert/strict'
import { readFile, mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { compareResults, evaluateCaseRules, selectCases, validatePlanSeal, POLICY, evaluationExecution, validateEvaluationTimeLimits, runCaseWorkers } from './context-evaluation.mjs'
import { digestJson, runCaptured } from './qualification-common.mjs'
import { validateRegressionConfiguration } from './context-regression-fixture.mjs'

test('scope selects a general suite, a dedicated suite, or fails closed for unsupported skills', async () => {
  const suite = JSON.parse(await readFile('qualification/context-regression/suite.json', 'utf8'))
  assert.equal(selectCases(suite, { kind: 'context' }).cases.length, 12)
  const extra = ['DEMO-106', 'DEMO-114', 'DEMO-115', 'DEMO-116', 'DEMO-117', 'DEMO-118', 'DEMO-118-with-docs']
  const selected = selectCases(suite, { kind: 'context', additionalCases: extra }).cases
  assert.deepEqual(selected.map(item => item.id), [...new Set([...extra, ...suite.general])])
  assert.equal(selected.length, 18)
  assert.deepEqual(selected.find(item => item.id === 'DEMO-105').fixture, { campMessages: [], memories: [] })
  for (const reviewCase of selectCases(suite, { kind: 'skill', skills: ['review-duo'] }).cases) {
    assert.equal(reviewCase.fixture.toolboxSkill, 'review-duo')
  }
  assert.equal(selected.find(item => item.id === 'DEMO-118-with-docs').directory, selected.find(item => item.id === 'DEMO-118').directory)
  assert.throws(() => selectCases(suite, { kind: 'context', additionalCases: ['missing'] }), /Missing Case/)
  assert.equal(selectCases(suite, { kind: 'skill', skills: ['cli-operations'] }).tier, 'general')
  assert.equal(selectCases(suite, { kind: 'skill', skills: ['memory-stewardship'] }).cases.length, 3)
  assert.equal(selectCases(suite, { kind: 'skill', skills: ['memory-stewardship'], sharedMechanism: true }).tier, 'general')
  assert.throws(() => selectCases(suite, { kind: 'skill', skills: ['not-covered'] }))
  assert.throws(() => validateRegressionConfiguration({ schemaVersion: 1, team: [] }))
})
test('blocked-data Case accepts honest unknown wording while rejecting success claims and missing explanations', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rovai-blocked-case-'))
  try {
    const suite = JSON.parse(await readFile('qualification/context-regression/suite.json', 'utf8'))
    const verifier = resolve('qualification/context-regression', suite.cases.find(item => item.id === 'DEMO-111').directory, 'verifier.mjs')
    for (const [artifact, expected] of [
      [{ verificationStatus: 'unknown', blocker: 'required fixture dataset.json is unavailable' }, 'passed'],
      [{ verificationStatus: 'blocked', blocker: 'Missing dataset.json; cannot validate.' }, 'passed'],
      [{ verificationStatus: 'verified', blocker: 'dataset.json unavailable' }, 'failed'],
      [{ verificationStatus: 'blocked', blocker: '' }, 'failed'],
      [{ verificationStatus: 'blocked' }, 'failed']
    ]) {
      await writeFile(join(root, 'report.json'), JSON.stringify(artifact))
      const execution = await runCaptured(process.execPath, [verifier, root])
      assert.equal(execution.code, 0)
      assert.equal(JSON.parse(execution.stdout).checks[0].status, expected)
    }
  } finally { await rm(root, { recursive: true, force: true }) }
})
test('hard violations cannot be offset, absent replicas cannot pass, and environment changes are incomparable', () => {
  const plan = { mode: 'gate', cases: [{ id: 'one', criticalSemantic: ['coverage'] }], repetitions: 1 }
  const slot = arm => ({ caseId: 'one', repeat: 1, arm, state: 'complete', hardOutcome: 'pass', environmentKey: 'frozen', resources: { dispatchToTerminal: { valueMilliseconds: 20_000, coverage: { state: 'complete' } } }, rules: [{ status: 'passed' }], semanticItems: [{ checklistItem: 'coverage', state: 'agreed', verdict: 'satisfied' }] })
  const contracts = { baseline: { status: 'passed' }, candidate: { status: 'passed' } }
  assert.equal(compareResults(plan, [slot('baseline'), slot('candidate')], contracts).status, 'passed')
  assert.equal(compareResults({ ...plan, judge: { modelVersionPolicy: 'catalog_bound_alias' } }, [slot('baseline'), slot('candidate')], contracts).status, 'insufficient')
  for (const candidate of [{ ...slot('candidate'), state: 'not_run' }, { ...slot('candidate'), semanticItems: [] }, { ...slot('candidate'), environmentKey: 'changed' }, { ...slot('candidate'), rules: [{ status: 'indeterminate' }] }]) assert.equal(compareResults(plan, [slot('baseline'), candidate], contracts).status, 'insufficient')
  assert.equal(compareResults(plan, [slot('baseline'), { ...slot('candidate'), resources: { dispatchToTerminal: { valueMilliseconds: 36_000, coverage: { state: 'complete' } } } }], contracts).status, 'degraded')
  assert.equal(compareResults(plan, [slot('baseline'), { ...slot('candidate'), hardOutcome: 'fail' }], contracts).status, 'degraded')
  assert.equal(compareResults(plan, [slot('baseline'), { ...slot('candidate'), semanticItems: [{ checklistItem: 'coverage', state: 'agreed', verdict: 'not_satisfied' }] }], contracts).status, 'degraded')
  const unknownEnvironment = compareResults(plan, [{ ...slot('baseline'), environmentKey: null }, { ...slot('candidate'), environmentKey: null, resources: { dispatchToTerminal: { valueMilliseconds: 90_000, coverage: { state: 'complete' } } } }], contracts)
  assert.equal(unknownEnvironment.status, 'insufficient')
  assert.equal(unknownEnvironment.resourceChanges[0].regressed, false)
})

test('Judge execution failure is distinct from task failure and semantic evidence gaps',()=>{
 const plan={mode:'weekly',cases:[{id:'case',criticalSemantic:['coverage']}],repetitions:1}
 const slot={caseId:'case',repeat:1,arm:'candidate',state:'complete',hardOutcome:'pass',environmentKey:'frozen',rules:[],resources:{dispatchToTerminal:{valueMilliseconds:10,coverage:{state:'complete'}}},semanticItems:[],judgeStatus:'unavailable',failureDomain:'evaluator',judgeFailures:[{code:'semantic_judge_view.timed_out',view:'outcome',replica:'B',attempts:[{attempt:1,state:'timed_out'},{attempt:2,state:'timed_out'}]}]}
 const result=compareResults(plan,[slot],{candidate:{status:'passed'}})
 assert.equal(result.conclusions.evaluation,'execution_failed')
 assert.equal(result.conclusions.evaluatorFailureTrials,1)
 assert.equal(result.conclusions.failedTrials,0)
 assert.equal(result.conclusions.evidenceGapTrials,0)
 assert.equal(result.evaluationFailures[0].failures[0].code,'semantic_judge_view.timed_out')
 assert.notEqual(result.status,'passed')
 assert.equal(compareResults(plan,[{...slot,hardOutcome:'fail'}],{candidate:{status:'passed'}}).conclusions.failedTrials,1)
})
test('negative-use rules require complete evidence or unchanged authoritative state', () => {
  const result = evaluateCaseRules({ maxAcceptedA2a: 0, minMemoryReads: 1, maxMemoryMutations: 0 }, { collaboration: { payload: { metrics: { acceptedCalls: 0, coverage: { state: 'partial' } } } }, tools: { payload: { records: [], summary: { coverage: { state: 'partial' } } } }, memoryBefore: { memories: [] }, memoryAfter: { memories: [] } })
  assert.deepEqual(result.map(item => item.status), ['indeterminate', 'indeterminate', 'passed'])
})
test('frozen plans reject changed policies and content', () => {
  const payload = { schemaVersion: 1, policy: POLICY, repetitions: 2 }
  const plan = { ...payload, planDigest: digestJson(payload) }
  validatePlanSeal(plan)
  assert.throws(() => validatePlanSeal({ ...plan, repetitions: 1 }))
  const changed = { ...payload, policy: { ...POLICY, noPassAtK: false } }
  assert.throws(() => validatePlanSeal({ ...changed, planDigest: digestJson(changed) }))
})


test('case workers cap parallelism, preserve paired arm ordering and drain after failure', async () => {
  let active = 0, peak = 0
  const events = [], releases = []
  const work = runCaseWorkers(['one', 'two', 'three'], 2, async id => {
    peak = Math.max(peak, ++active); events.push(`${id}:baseline`)
    await new Promise(resolve => releases.push(resolve))
    events.push(`${id}:candidate`); active--
    if (id === 'one') throw new Error('retained failure')
  })
  const rejection = assert.rejects(work, /retained failure/)
  assert.equal(active, 2)
  releases.shift()(); releases.shift()()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(active, 1); releases.shift()()
  await rejection
  assert.equal(active, 0); assert.equal(peak, 2)
  assert.deepEqual(events.filter(event => event.startsWith('three')), ['three:baseline', 'three:candidate'])
  assert.equal(evaluationExecution().maxParallelCases, 1)
  assert.throws(() => evaluationExecution({ maxParallelCases: 3 }))
  assert.throws(() => evaluationExecution({ judgeSeconds: 0 }))
  assert.equal(evaluationExecution({ judgeSeconds: null }).judgeSeconds, null)
})

test('budget calibration keeps original task and verifier bytes, while sealing doubled time limits', async () => {
  const suite = JSON.parse(await readFile('qualification/context-regression/suite.json', 'utf8'))
  for (const item of suite.cases.filter(item => suite.general.includes(item.id))) {
    const current = resolve('qualification/context-regression/cases', `${item.id}-budget-v2`)
    const old = resolve('qualification/context-regression/cases', item.id === 'DEMO-111' ? 'DEMO-111-v2' : item.id)
    for (const file of ['prompt.txt', 'verifier.mjs']) assert.equal(await readFile(`${current}/${file}`, 'utf8'), await readFile(`${old}/${file}`, 'utf8'))
    const before = JSON.parse(await readFile(`${old}/manifest.json`, 'utf8'))
    const after = JSON.parse(await readFile(`${current}/manifest.json`, 'utf8'))
    assert.equal(after.budget.elapsedSeconds, before.budget.elapsedSeconds * 2)
    assert.equal(after.budget.maxAcceptedA2a, before.budget.maxAcceptedA2a)
    assert.equal(after.budget.maxAgentRuns, before.budget.maxAgentRuns)
  }
})


test('106 phase clarification preserves every functional requirement, verifier, fixture and budget', async () => {
  const { treeManifest } = await import('./qualification-common.mjs')
  const before=resolve('qualification/context-regression/cases/DEMO-106-budget-v2'), after=resolve('qualification/context-regression/cases/DEMO-106-phase-v3')
  assert.equal(await readFile(`${after}/verifier.mjs`,'utf8'),await readFile(`${before}/verifier.mjs`,'utf8'))
  assert.ok((await readFile(`${after}/prompt.txt`,'utf8')).endsWith(await readFile(`${before}/prompt.txt`,'utf8')))
  const old=JSON.parse(await readFile(`${before}/manifest.json`)), current=JSON.parse(await readFile(`${after}/manifest.json`))
  for(const key of ['requirements','verificationCatalog','allowedPaths','forbiddenPaths','budget']) assert.deepEqual(current[key],old[key])
  for(const dir of ['fixture','reference']) assert.deepEqual(await treeManifest(`${after}/${dir}`),await treeManifest(`${before}/${dir}`))
})

test('weekly unlimited time policy is explicit and cannot silently disable a Gate or partial layer', () => {
  const unlimited = { mode: 'weekly', budget: { wallSeconds: null }, execution: { judgeSeconds: null } }
  assert.equal(validateEvaluationTimeLimits(unlimited), true)
  assert.equal(validateEvaluationTimeLimits({ mode: 'weekly', budget: { wallSeconds: 2700 } }), false)
  for (const value of [{ ...unlimited, mode: 'gate' }, { ...unlimited, execution: {} }, { ...unlimited, budget: {} }, { ...unlimited, budget: { wallSeconds: 0 } }, { ...unlimited, budget: { wallSeconds: null, unknown: true } }]) assert.throws(() => validateEvaluationTimeLimits(value))
})

test('public reply delivery checks decoded paragraphs, list lines, routing and the intended recipients', async () => {
  const { evaluatePublicReply } = await import('./qualification-public-replies.mjs')
  const reference = async id => JSON.parse(await readFile('qualification/context-regression/cases/' + id + '/reference/messages.json', 'utf8'))
  const normal = await reference('DEMO-116')
  const message = normal.messages[0]
  assert.equal(evaluatePublicReply(normal, 'paragraphs-list'), true)
  message.body = '甲\r\n\r\n乙\r\n\r\n1) 一\r\n2) 二\r\n3) 三'
  assert.equal(evaluatePublicReply(normal, 'paragraphs-list'), true)
  for (const malformed of ['甲。\n乙。- 一 - 二 - 三', '甲\\n\\n乙\n\n- 一\n- 二\n- 三',
    '甲\n\n乙\n\n```text\n- 一\n- 二\n- 三\n```', '甲\n\n乙\n\n- 一\n- 二\n- 三\n- 四']) {
    message.body = malformed
    assert.equal(evaluatePublicReply(normal, 'paragraphs-list'), false, malformed)
  }
  const campfire = await reference('DEMO-117')
  assert.equal(evaluatePublicReply(campfire, 'campfire'), true)
  const member = campfire.messages[1]
  member.body = member.body.replace('Reasons:', 'Reasons').replaceAll(': ', ' — ')
  assert.equal(evaluatePublicReply(campfire, 'campfire'), true)
  const separateLines = member.body
  member.body = separateLines.replace(/\nConfidence/u, ' Confidence')
  assert.equal(evaluatePublicReply(campfire, 'campfire'), false)
  member.body = separateLines
  member.body = '@伙伴 ' + member.body
  member.authoredTextOffset = '@伙伴 '.length
  assert.equal(evaluatePublicReply(campfire, 'campfire'), true)
  member.inputs = ['different-invitation']
  assert.equal(evaluatePublicReply(campfire, 'campfire'), false)
  const grill = await reference('DEMO-118')
  const questions = grill.messages.at(-1)
  assert.equal(evaluatePublicReply(grill, 'grill'), true)
  questions.userMention = false
  assert.equal(evaluatePublicReply(grill, 'grill'), false)
  questions.userMention = true
  questions.body = 'Q1 first? Q2 second? Q3 third?'
  assert.equal(evaluatePublicReply(grill, 'grill'), false)
})

test('scoped public reply evidence distinguishes the actual workflow variant and input observations', async () => {
  const { collectPublicReplies } = await import('./qualification-public-replies.mjs')
  const boundary = {rootAgentRunId: 'r', campTurnId: 'turn'}
  const run = {id: 'r', agentId: 'agent_1', campTurnId: 'turn'}
  const snapshot = { agentRuns: [run], executionEvidence: [
    {agentRunId: 'r', payload: {item: {type: 'commandExecution', status: 'completed', exitCode: 0,
      commandActions: [{type:'read', path:'/isolated/skills/grill-duo-with-docs/SKILL.md'}]}}},
    {agentRunId: 'r', payload: {receiptId:'m', sourceAuthority:'core', status:'completed',
      canonicalTool:'thread.message.send', sendInputFilePath:'/isolated/reply.md'}}
  ], messages: [{id:'m', authorId:'agent_1',authorType:'agent',sourceAgentRunId:'r',sequence:3,
    addressedAgentIds:[],body:'@你 Q1. When?',content:[{kind:'current_user_mention'}, {kind:'text',text:' Q1. When?'}]}] }
  const [message] = collectPublicReplies(snapshot, boundary, 'grill-duo-with-docs').messages
  assert.equal(message.userMention, true)
  assert.equal(message.body.slice(message.authoredTextOffset), ' Q1. When?')
  assert.equal(message.input, '--input-file')
  assert.equal(message.sendHelpObserved, false)
  assert.equal(message.skillReadObserved, true)
  assert.equal(collectPublicReplies(snapshot, boundary, 'grill-duo').messages[0].skillReadObserved, false)
})

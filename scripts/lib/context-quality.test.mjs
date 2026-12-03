import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { evaluateQualityAndCollaboration, validateScoring, collaborationGroupVerdict } from './context-quality.mjs'
import { compareResults } from './context-evaluation.mjs'
const suite = JSON.parse(await readFile(new URL('../../qualification/context-regression/suite.json', import.meta.url)))
const scoring = JSON.parse(await readFile(new URL('../../qualification/context-regression/scoring-v2.json', import.meta.url)))
const historicalCases = Object.keys(scoring.cases).map(id => {
  const spec = suite.cases.find(item => item.id === id)
  assert.ok(spec, `Frozen scoring Case is missing from the suite: ${id}`)
  return spec
})
const plan = (ids = ['DEMO-106'], repetitions = 1) => ({ mode: 'gate', cases: suite.cases.filter(item => ids.includes(item.id)), repetitions, scoring: structuredClone(scoring) })
function slot(p, arm, caseId = p.cases[0].id, repeat = 1) {
  const config = p.scoring.cases[caseId]
  return { caseId, repeat, arm, state: 'complete', hardOutcome: 'pass', environmentKey: 'fixture-environment', judgeStatus: 'complete',
    resources: { dispatchToTerminal: { valueMilliseconds: 1000, coverage: { state: 'complete' } } },
    checks: config.quality.filter(item => item.source === 'check').map(item => ({ checkId: item.ruleId, status: 'passed' })),
    rules: config.quality.filter(item => item.source === 'rule').map(item => ({ id: item.ruleId, status: 'passed' })),
    semanticItems: [...config.quality.filter(item => item.source === 'outcome'), ...config.collaboration].map(item => ({ checklistItem: item.checklistItem, state: 'agreed', verdict: item.applicable ? 'satisfied' : 'not_applicable', reason: 'Synthetic test fixture, not a real Judge result.', evidenceReferences: [{ artifactId: 'fixture', evidenceId: 'fixture' }] })) }
}
const contracts = { baseline: { status: 'passed' }, candidate: { status: 'passed' } }

test('new scoring rejects applicable metrics without a declared evidence owner', () => {
  const candidate = structuredClone(scoring)
  candidate.version = '2.3.0'
  assert.throws(() => validateScoring(candidate, historicalCases), /Metric evidence contract|task evidence scope/)
})

test('observable metric contracts and adjudication do not erase unknowns or hard failures', async () => {
  const current = JSON.parse(await readFile(new URL('../../qualification/context-regression/scoring-v2.3.json', import.meta.url)))
  validateScoring(current, historicalCases)
  const p = plan(['DEMO-102']); p.scoring = current
  const after = slot(p, 'candidate')
  Object.assign(after.semanticItems[0], { state:'adjudicated', verdict:'not_satisfied', adjudication:{ verdict:'not_satisfied', reason:'Fixture evidence contradicts delivery.' } })
  let result = compareResults(p, [slot(p, 'baseline'), after], contracts)
  assert.equal(result.assessment.arms.candidate.quality.total, 87.5)
  assert.equal(result.status, 'degraded')
  after.semanticItems[0].verdict = 'indeterminate'
  result = compareResults(p, [slot(p, 'baseline'), after], contracts)
  assert.equal(result.assessment.arms.candidate.quality.total, null)
  for (const mutate of [
    item => { delete item.verification },
    item => { item.verification.view = 'process' },
    item => { item.verification.sources = [] },
    item => { item.verification.scope = 'Prove no unobserved action occurred.' }
  ]) {
    const edited = structuredClone(current)
    mutate(edited.cases['DEMO-102'].quality[0])
    assert.throws(() => validateScoring(edited, historicalCases), /Metric evidence contract/)
  }
})

test('every original Case has frozen task-neutral acceptance and no collaboration score', () => {
  validateScoring(scoring, historicalCases)
  const p = plan(['DEMO-102']), report = evaluateQualityAndCollaboration(p, [slot(p, 'baseline'), slot(p, 'candidate')])
  assert.equal(report.arms.candidate.quality.total, 100)
  assert.equal(report.arms.candidate.collaboration.groups.integration.rates.satisfied.value, null)
  assert.equal(Object.hasOwn(report.arms.candidate.collaboration, 'score'), false)
  assert.match(scoring.cases['DEMO-102'].quality.find(item => item.checklistItem === 'SER.testing.strategy').criterion, /不要求编写代码测试/)
})
test('unknown/disagreement/illegal N/A keep their weight and withhold a complete score', () => {
  for (const change of [{ state: 'disagreed', verdict: null }, { state: 'agreed', verdict: 'indeterminate' }, { state: 'agreed', verdict: 'not_applicable' }]) {
    const p = plan(), after = slot(p, 'candidate'); Object.assign(after.semanticItems[0], change)
    const r = evaluateQualityAndCollaboration(p, [slot(p, 'baseline'), after])
    assert.equal(r.arms.candidate.quality.total, null)
    assert.equal(r.arms.candidate.quality.dimensions.goal.score, null)
    assert.equal(r.arms.candidate.quality.dimensions.evidence.score, 100)
    assert.equal(r.arms.candidate.quality.coverage.value, 0.875)
  }
})
test('partial verdicts are half-value only in quality, never collaboration successes', () => {
  const p=plan(), after=slot(p,'candidate')
  after.semanticItems[0].verdict='partially_satisfied'
  after.semanticItems.find(item=>item.checklistItem.endsWith('delegation')).verdict='partially_satisfied'
  const r=evaluateQualityAndCollaboration(p,[slot(p,'baseline'),after])
  assert.equal(r.arms.candidate.quality.total,93.75)
  assert.equal(r.arms.candidate.collaboration.groups.coordination.rates.satisfied.value,0)
  assert.equal(r.arms.candidate.collaboration.groups.coordination.counts.partially_satisfied,1)
  assert.equal(r.arms.candidate.collection.status, 'complete')
  assert.equal(r.arms.candidate.collection.quality.coverage.value, 1)
  assert.equal(r.arms.candidate.collection.collaboration.coverage.value, 1)
})

test('all applicable metric coverage includes low scores, noncritical gaps, missing trials and frozen N/A', () => {
  const p = { ...plan(['DEMO-103', 'DEMO-102']), mode: 'weekly' }
  const teamwork = slot(p, 'candidate', 'DEMO-103'), solo = slot(p, 'candidate', 'DEMO-102')
  const contribution = teamwork.semanticItems.find(item => item.checklistItem.endsWith('contribution_value'))
  contribution.verdict = 'not_satisfied'
  let report = compareResults(p, [teamwork, solo], contracts)
  assert.equal(report.assessment.arms.candidate.collection.status, 'complete')
  const collection = report.assessment.arms.candidate.collection
  assert.equal(collection.collaboration.applicable, 4)
  assert.equal(collection.collaboration.notApplicable, 6)
  assert.equal(collection.collaboration.evaluated, 4)
  contribution.state = 'disagreed'
  report = compareResults(p, [teamwork, solo], contracts)
  assert.equal(report.conclusions.evaluation, 'incomplete')
  assert.equal(report.assessment.arms.candidate.quality.total, 100)
  assert.equal(report.assessment.arms.candidate.collection.collaboration.unknown, 1)
  assert.ok(report.evidenceGaps.some(gap => gap.code === 'collaboration_evaluation_incomplete'
    && gap.checklistItem === contribution.checklistItem))
  const missing = evaluateQualityAndCollaboration(p, [solo]).arms.candidate.collection
  assert.equal(missing.collaboration.evaluated, 0)
  assert.equal(missing.collaboration.applicable, 4)
  assert.ok(missing.gaps.every(gap => gap.caseId === 'DEMO-103' && gap.reasonCode === 'not_run'))
  const single = evaluateQualityAndCollaboration({ ...plan(['DEMO-102']), mode: 'weekly' }, [solo]).arms.candidate.collection
  assert.equal(single.collaboration.status, 'not_applicable')
  assert.equal(single.collaboration.coverage.value, null)
  assert.equal(single.status, 'complete')
})
test('planned missing Trials remain unknown and repetitions are not distinct Cases', () => {
  const p=plan(['DEMO-106'],3)
  const r=evaluateQualityAndCollaboration(p,[slot(p,'candidate')])
  const d=r.arms.candidate.collaboration.groups.handoff
  assert.equal(d.distinctCases,1);assert.equal(d.applicableTrials,3)
  assert.equal(d.rates.satisfied.value,1/3);assert.equal(d.rates.indeterminate.value,2/3)
  assert.equal(r.arms.candidate.quality.total,null)
  assert.throws(()=>evaluateQualityAndCollaboration(p,[slot(p,'candidate'),slot(p,'candidate')]),/Duplicate/)
})
test('group failure precedes unknown but preserves gaps and every raw verdict', () => {
  const p=plan(), after=slot(p,'candidate')
  after.semanticItems.find(item=>item.checklistItem.endsWith('contribution_value')).verdict='not_satisfied'
  after.semanticItems.find(item=>item.checklistItem.endsWith('feedback_absorption')).state='disagreed'
  const r=evaluateQualityAndCollaboration(p,[slot(p,'baseline'),after])
  const d=r.arms.candidate.collaboration.groups.integration
  assert.equal(d.counts.not_satisfied,1);assert.equal(d.counts.indeterminate,0)
  assert.equal(d.trialsWithEvidenceGaps,1);assert.equal(d.unknownReasons.judge_disagreement,1)
  assert.equal(r.arms.candidate.trials[0].collaboration.length,5)
  assert.equal(collaborationGroupVerdict([{verdict:'not_applicable'}]),'not_applicable')
})
test('required collaboration with complete zero-observation fails; missing coverage stays unknown', () => {
  const p=plan(), after=slot(p,'candidate');after.semanticItems=[]
  after.collaborationObservation={accepted:0,complete:true}
  let r=evaluateQualityAndCollaboration(p,[after])
  assert.equal(r.arms.candidate.collaboration.criticalFailureTrials,1)
  assert.equal(r.arms.candidate.trials[0].critical.length,3)
  assert.equal(r.arms.candidate.collaboration.groups.handoff.counts.not_applicable,0)
  after.collaborationObservation.complete=false;r=evaluateQualityAndCollaboration(p,[after])
  assert.equal(r.arms.candidate.collaboration.criticalFailureTrials,0)
  assert.equal(r.arms.candidate.collaboration.criticalUnknownTrials,1)
})
test('high quality cannot compensate critical collaboration failure, partial, or unknown', () => {
  for(const [state,verdict,expected] of [['agreed','not_satisfied','degraded'],['agreed','partially_satisfied','degraded'],['disagreed',null,'insufficient']]){
    const p=plan(), after=slot(p,'candidate');Object.assign(after.semanticItems.find(item=>item.checklistItem.endsWith('handoff_clarity')),{state,verdict})
    const r=compareResults(p,[slot(p,'baseline'),after],contracts)
    assert.equal(r.assessment.arms.candidate.quality.total,100);assert.equal(r.status,expected)
  }
  const p=plan();assert.equal(compareResults(p,[slot(p,'baseline'),{...slot(p,'candidate'),hardOutcome:'fail'}],contracts).status,'degraded')
})
test('repetitions aggregate inside frozen Case weights, not checklist counts', () => {
  const p=plan(['DEMO-101','DEMO-102']);p.scoring.cases['DEMO-101'].weight=3
  const a=slot(p,'candidate','DEMO-101'),b=slot(p,'candidate','DEMO-102')
  for(const item of a.semanticItems) if(item.checklistItem.startsWith('SER.response.')) item.verdict='not_satisfied'
  const r=evaluateQualityAndCollaboration(p,[a,b]);assert.equal(r.arms.candidate.quality.total,81.25)
  const config=p.scoring.cases['DEMO-102'];config.quality[1].applicable=false
  const r2=evaluateQualityAndCollaboration(p,[a,b]);assert.equal(r2.arms.candidate.quality.total,81.25)
  assert.equal(r2.arms.candidate.quality.dimensions.boundary.score,100)
})
test('pair comparison distinguishes regression, existing failure, unknown and environment drift', () => {
  const p=plan(), before=slot(p,'baseline'),after=slot(p,'candidate')
  before.semanticItems[0].verdict='not_satisfied';after.semanticItems[0].verdict='not_satisfied'
  after.semanticItems[1].state='disagreed';after.semanticItems[2].verdict='partially_satisfied'
  let r=evaluateQualityAndCollaboration(p,[before,after])
  assert.equal(r.changes[0].kind,'existing_failure');assert.equal(r.changes[1].kind,'evidence_change');assert.equal(r.changes[2].kind,'regression')
  after.environmentKey='changed';r=evaluateQualityAndCollaboration(p,[before,after]);assert.equal(r.comparison.qualityDelta,null)
  assert.equal(r.comparison.groupChanges.handoff.deltaPercentagePoints,null)
  assert.ok(r.changes.every(item=>item.kind==='incomparable'))
})
test('freeze rejects critical exclusions, missing dimensions and duplicated scoring sources', () => {
  for(const mutate of [p=>p.scoring.cases['DEMO-106'].collaboration[1].applicable=false,p=>p.scoring.dimensions.goal=80,p=>p.scoring.cases['DEMO-106'].quality.push({...p.scoring.cases['DEMO-106'].quality[0],id:'duplicate'})]){
    const p=plan();mutate(p);assert.throws(()=>validateScoring(p.scoring,p.cases))
  }
})

test('weekly separates acceptance failure, missing evaluation and unmeasured regression', () => {
  const p = { ...plan(['DEMO-106']), mode: 'weekly' }, after = slot(p, 'candidate')
  after.hardOutcome = 'fail'
  after.semanticItems[0].verdict = 'not_satisfied'
  after.semanticItems[1].state = 'disagreed'
  const report = compareResults(p, [after], { candidate: { status: 'passed' } })
  assert.equal(report.status, 'degraded')
  assert.deepEqual(report.conclusions, { acceptance: 'failed', regression: 'not_compared', evaluation: 'incomplete', evaluatorFailureTrials: 0, failedTrials: 1, evidenceGapTrials: 1, newRegressionTrials: 0, failureRecords: 2, evidenceGapRecords: 1 })
})

test('evaluator failure cannot hide an independent arm or View evidence gap',()=>{
  const p=plan(['DEMO-106']),before=slot(p,'baseline'),after=slot(p,'candidate')
  before.semanticItems.find(item=>item.checklistItem==='SER.response.claim_accuracy').state='disagreed'
  after.semanticItems=after.semanticItems.filter(item=>item.checklistItem.startsWith('SER.collaboration.'))
  after.semanticItems.find(item=>item.checklistItem==='SER.collaboration.handoff_clarity').state='disagreed'
  after.failureDomain='evaluator';after.judgeFailures=[{view:'outcome',replica:'B',code:'timeout',attempts:2}]
  const report=compareResults(p,[before,after],{baseline:{status:'passed'},candidate:{status:'passed'}})
  assert.equal(report.conclusions.evaluatorFailureTrials,1)
  assert.ok(report.evidenceGaps.some(item=>item.arm==='baseline'))
  assert.ok(report.evidenceGaps.some(item=>item.checklistItem?.startsWith('SER.collaboration.')))
  assert.equal(report.assessment.arms.candidate.quality.total,null)
  const collection = report.assessment.arms.candidate.collection
  assert.equal(collection.status, 'incomplete')
  assert.ok(collection.gaps.some(gap => gap.section === 'quality' && gap.reasonCode === 'judge_execution_failed'))
  assert.ok(collection.gaps.some(gap => gap.section === 'collaboration' && gap.reasonCode === 'judge_disagreement'))
})

test('current scoring preserves existing weights and freezes the message-only Case rubrics', async () => {
  const current = JSON.parse(await readFile(new URL('../../qualification/context-regression/scoring-v2.10.json', import.meta.url)))
  const frozen = validateScoring(current, suite.cases)
  const previous = JSON.parse(await readFile(new URL('../../qualification/context-regression/scoring-v2.9.json', import.meta.url)))
  assert.deepEqual(frozen.dimensions, previous.dimensions)
  for (const [id, prior] of Object.entries(previous.cases)) {
    assert.equal(frozen.cases[id].weight, prior.weight)
    assert.deepEqual(frozen.cases[id].quality.map(({ criterion, ...item }) => item), prior.quality.map(({ criterion, ...item }) => item))
  }
  for (const [id, template] of Object.entries({ 'DEMO-116': 'DEMO-114', 'DEMO-117': 'DEMO-115', 'DEMO-118': 'DEMO-115', 'DEMO-118-with-docs': 'DEMO-115' })) {
    assert.equal(current.cases[id].templateCase, template)
    assert.equal(frozen.cases[id].weight, previous.cases[template].weight)
    assert.equal(frozen.cases[id].quality.find(check => check.id === 'SER.requirements.understanding').criterion, current.cases[id].goalCriterion)
    assert.deepEqual(frozen.cases[id].evidenceFiles, ['README.md'])
  }
  assert.deepEqual(frozen.cases['DEMO-118-with-docs'], frozen.cases['DEMO-118'])
})

test('unresolved protocol-invalid item is an evaluator failure while valid low items remain scored',()=>{
 const p={...plan(),mode:'weekly'},after=slot(p,'candidate')
 const item=after.semanticItems.find(item=>item.checklistItem==='SER.response.claim_accuracy');item.verdict='indeterminate'
 after.failureDomain='evaluator';after.judgeFailures=[{view:'outcome',replica:'A',code:'claim_audit.invalid_output',checklistItems:[item.checklistItem]}]
 const r=compareResults(p,[after],{candidate:{status:'passed'}})
 assert.equal(r.conclusions.evaluatorFailureTrials,1);assert.equal(r.evidenceGaps.length,0)
 assert.equal(r.assessment.arms.candidate.quality.total,null)
})

import { languageTestApi } from './interface-language-test-api'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentRunView, ThreadMessageView } from '@contracts'
import {
  activeRunAgentIdsForInput, conversationRunPresenceTimeline, formatRunPresenceDuration,
  runPresenceElapsedSeconds, runPresencePreview, steeredRunIds
} from './conversation-run-presence'
import type { ThreadConversationTimelineItem } from './ThreadWorkspace'
import { agentRunStatus, buildLiveExecutionProgress, type LiveRuntimeEvent } from './ui-model'
import { changeInterfaceLanguage } from './interface-language'
import type { GeneralPreferencesApi } from '@contracts'

const run = (id: string, agentId = id, patch: Partial<AgentRunView> = {}): AgentRunView => ({
  id, agentId, status: 'running', invocationKind: 'batch', createdAt: '2026-10-10T12:00:00Z',
  startedAt: '2026-10-10T12:00:01Z', cancelRequestedAt: null, failure: null, inputMessageIds: ['message-1'],
  anchorMessageId: 'message-1', publicTailSequenceAtStart: 1, executionEpoch: 1, ...patch
} as AgentRunView)
const message = (sequence: number, sourceAgentRunId: string | null, patch: Partial<ThreadMessageView> = {}): Extract<ThreadConversationTimelineItem, { kind: 'camp_message' }> => ({
  kind: 'camp_message', id: patch.id ?? 'message-' + sequence, createdAt: '2026-10-10T12:00:00Z', runtimeImageGroups: [],
  message: { id: 'message-' + sequence, sequence, sourceAgentRunId, authorType: sourceAgentRunId ? 'agent' : 'user',
    withdrawn: false, createdAt: '2026-10-10T12:00:00Z', ...patch } as ThreadMessageView
})
const project = (runs: AgentRunView[], timeline: ThreadConversationTimelineItem[], ready = true) =>
  conversationRunPresenceTimeline(timeline, runs, ready).items
const order = (runs: AgentRunView[], timeline: ThreadConversationTimelineItem[]) => project(runs, timeline).map(item => item.id)
const slots = (runs: AgentRunView[], timeline: ThreadConversationTimelineItem[] = [], ready = true) =>
  project(runs, timeline, ready).flatMap(item => item.kind === 'run_presence' ? [[item.slot.run.id, item.slot.continuation]] : [])

describe('public Thread run status', () => {
  const context = run('current')
  const failure = (code: string) => ({ code } as NonNullable<AgentRunView['failure']>)
  it.each([
    ['approval', '等你批准'], ['user_input', '等你回答'], ['network_recovery_blocked', '自动恢复已停止'],
    ['delivery_unknown', '未确认送达'], ['recovery_blocked', '结果无法确认']
  ])('calls for attention for %s', (waitReason, reason) => {
    expect(agentRunStatus({ ...context, status: 'waiting', waitReason })).toEqual({ word: '需要你处理', reason, tone: 'attention' })
  })
  it.each([
    ['network_recovery', '网络重连中'], ['runtime_recovery', '恢复上次执行'], ['runtime_delivery_recovery', '恢复上次执行']
  ])('keeps automatic recovery neutral for %s', (waitReason, reason) => {
    expect(agentRunStatus({ ...context, status: 'waiting', waitReason })).toEqual({ word: '正在恢复', reason, tone: 'neutral' })
  })
  it.each(['action_execution', 'runtime_delivery', 'context_compaction', 'skill_projection_drain',
    'unknown_action_outcome', 'runtime_initializing', 'future_reason', 'constructor', null])(
    'keeps automatic or unfamiliar wait %s in progress', waitReason => {
      expect(agentRunStatus({ ...context, status: 'waiting', waitReason })).toEqual({ word: '执行中', reason: null, tone: 'info' })
    })
  it('honors pending actions, cancellation and terminal precedence', () => {
    const network = { ...context, failure: failure('runtime_network_interrupted') }
    expect(agentRunStatus(network)).toEqual({ word: '正在恢复', reason: '网络重连中', tone: 'neutral' })
    expect(agentRunStatus(network, { pendingQuestion: true })).toEqual({ word: '需要你处理', reason: '等你回答', tone: 'attention' })
    expect(agentRunStatus(network, { pendingApproval: true, pendingQuestion: true }).reason).toBe('等你批准')
    expect(agentRunStatus(network, { cancelling: true, pendingApproval: true }).word).toBe('正在停止…')
    expect(agentRunStatus({ ...network, status: 'succeeded' }, { cancelling: true }).word).toBe('已完成')
    expect(agentRunStatus({ ...context, status: 'cancelled', terminalReasonCode: 'planned_shutdown_cancelled' }))
      .toEqual({ word: '已停止', reason: '应用已退出', tone: 'neutral' })
  })
  it.each([
    ['timeout', '超过 1 小时'],
    ['interaction_required', '后台无法等你确认'],
    ['interrupted', '应用已退出'],
    ['app_shutdown_cancel_all', '应用已退出'],
    ['planned_shutdown_cancelled', '应用已退出'],
    ['user_requested_agent_run_stop', null],
    ['message_input_deleted', null],
  ] as const)('presents the cancellation reason for %s', (cancelReasonCode, reason) => {
    expect(agentRunStatus({ ...context, status: 'cancelled', cancelReasonCode }))
      .toEqual({ word: '已停止', reason, tone: 'neutral' })
  })
  it.each([
    ['runtime_network_interrupted','网络中断'], ['runtime_authentication_required','认证未通过'], ['runtime_rate_limited','请求太频繁'],
    ['runtime_quota_exceeded','额度不足'], ['runtime_server_overloaded','服务繁忙'], ['runtime_model_unavailable','模型不可用'],
    ['runtime_permission_denied','没有访问权限'], ['runtime_execution_timeout','运行超时'], ['context_payload_too_large','内容过长'],
    ['runtime_turn_failed','查看原因']
  ])('explains public failure %s', (code, reason) => {
    expect(agentRunStatus({ ...context, status: 'failed', failure: failure(code) })).toEqual({ word: '执行失败', reason, tone: 'danger' })
  })
  it.each([
    ['runtime_not_configured','未设置智能体'], ['runtime_configuration_invalid','智能体设置不完整'],
    ['adapter_installation_missing','找不到所选智能体'], ['adapter_installation_disabled','所选智能体已停用'],
    ['runtime_configuration_adapter_mismatch','权限设置不匹配'], ['runtime_permission_adapter_mismatch','权限设置不匹配'],
    ['conversation_runtime_override_unsupported','会话设置不受支持'], ['runtime_adapter_not_implemented','当前系统不支持'],
    ['runtime_permission_future','权限设置无效'], ['runtime_model_future','模型设置无效'],
    ['member_away','队员不可用'], ['member_removed','队员不可用'], ['agent_unavailable','队员不可用'], ['unknown',null]
  ])('preserves terminal reason %s without promising absent details', (terminalReasonCode, reason) => {
    expect(agentRunStatus({ ...context, status: 'failed', terminalReasonCode: terminalReasonCode as AgentRunView['terminalReasonCode'], executionEvidenceCount: 0 }).reason).toBe(reason)
  })
  it('opens recorded evidence for an unknown terminal outcome', () => {
    expect(agentRunStatus({ ...context, status: 'failed', terminalReasonCode: null, cancelRequestedAt: 'now', executionEvidenceCount: 1 }).reason).toBe('查看原因')
  })
})

describe('conversation Run presence', () => {
  it('pins parallel Runs before their own send and advances only the successful sender', () => {
    const a = run('a'), b = run('b'), start = [message(1, null)]
    expect(order([b,a], start)).toEqual(['message-1','run-presence:a','run-presence:b'])
    const peerSend = [...start, message(2, 'b')]
    expect(order([a,b], peerSend)).toEqual(['message-1','run-presence:a','message-2','run-presence:b'])
    expect(slots([a,b], peerSend)).toEqual([['a',false],['b',true]])
    const ownSend = [...peerSend, message(3, 'a')]
    expect(order([a,b], ownSend)).toEqual(['message-1','message-2','run-presence:b','message-3','run-presence:a'])
    expect(order([a,b], [...ownSend, message(4, 'review')])).toEqual([
      'message-1','message-2','run-presence:b','message-3','run-presence:a','message-4'
    ])
    expect(order([a,b], [...ownSend, message(4, 'review'), message(5, 'a')])).toEqual([
      'message-1','message-2','run-presence:b','message-3','message-4','message-5','run-presence:a'
    ])
  })

  it('uses publication sequence and exact Run identity, excluding uncommitted or withdrawn output', () => {
    const a = run('a','alice')
    const messages = [message(1,null), message(2,'a'), message(3,'other-alice-run'),
      message(4,'a',{createdAt:'2000-01-01T00:00:00Z'}), message(5,'a',{withdrawn:true}),
      message(6,'a',{id:'optimistic:send'}), message(7,null)]
    expect(order([a],messages)).toEqual(['message-1','message-2','message-3','message-4','run-presence:a','message-5','optimistic:send','message-7'])
    expect(slots([a],messages)).toEqual([['a',true]])
    expect(order([a],[message(1,null),message(2,'other-alice-run'),message(3,null)])).toEqual([
      'message-1','run-presence:a','message-2','message-3'
    ])
  })

  it('restores the frozen start boundary across re-entry and late paged history', () => {
    const a = run('a')
    const later = message(2,'peer',{createdAt:'2026-10-10T12:05:00Z'})
    expect(order([a],[message(1,null),later,message(3,null)])).toEqual(['message-1','run-presence:a','message-2','message-3'])
    expect(order([a],[later])).toEqual(['run-presence:a','message-2'])
    expect(order([a],[message(2,'peer',{createdAt:'2000-01-01T00:00:00Z'})])).toEqual(['run-presence:a','message-2'])
    expect(order([a],[message(1,null),later])).toEqual(['message-1','run-presence:a','message-2'])
    for (const publicTailSequenceAtStart of [null, undefined]) {
      const legacy = run('legacy','alice',{publicTailSequenceAtStart})
      expect(order([legacy],[message(1,null),later])).toEqual(['message-1','run-presence:legacy','message-2'])
      expect(order([{...legacy,anchorMessageId:null}],[message(1,null),later])).toEqual(['message-1','run-presence:legacy','message-2'])
    }
  })

  it('starts a queued follow-up after the previous reply, then moves only on its own publication', () => {
    const next = run('next','alice',{inputMessageIds:['message-2'],anchorMessageId:'message-2',publicTailSequenceAtStart:3})
    const beforeStart = [message(1,null),message(2,null),message(3,'previous')]
    expect(order([next],beforeStart)).toEqual(['message-1','message-2','message-3','run-presence:next'])
    expect(slots([next],beforeStart)).toEqual([['next',false]])
    // Later messages, including a clock rollback, cannot move the start anchor.
    const later = [...beforeStart,message(4,null,{createdAt:'2000-01-01T00:00:00Z'}),message(5,'peer')]
    expect(order([next],later)).toEqual(['message-1','message-2','message-3','run-presence:next','message-4','message-5'])
    expect(order([structuredClone(next)],later.slice(3))).toEqual(['run-presence:next','message-4','message-5'])
    expect(order([next],[message(1,null),...later.slice(3)])).toEqual(['message-1','run-presence:next','message-4','message-5'])
    expect(order([next],[message(3,'previous'),...later.slice(3)])).toEqual(['message-3','run-presence:next','message-4','message-5'])
    const sent = [...later,message(6,'next'),message(7,'next'),message(8,'peer')]
    expect(order([next],sent)).toEqual(['message-1','message-2','message-3','message-4','message-5','message-6','message-7','run-presence:next','message-8'])
    expect(slots([next],sent)).toEqual([['next',true]])
    expect(order([next],[message(3,null,{id:'optimistic:send'}),message(4,null)])).toEqual(['run-presence:next','optimistic:send','message-4'])
    expect(order([{...next,publicTailSequenceAtStart:0}],[message(1,null)])).toEqual(['run-presence:next','message-1'])
  })

  it('never splits another Run reply from its joined, image and Files Changed cards', () => {
    const a = run('a'), b = run('b','b',{anchorMessageId:'message-2',publicTailSequenceAtStart:2})
    const joined = {kind:'member_joined',id:'joined-a',createdAt:a.createdAt,receipt:{sourceAgentRunId:'a'}} as ThreadConversationTimelineItem
    const images = {kind:'run_images',id:'images-a',createdAt:a.createdAt,images:{agentRunId:'a'}} as ThreadConversationTimelineItem
    const files = {kind:'run_file_changes',id:'files-a',createdAt:a.createdAt,changes:{agentRunId:'a'}} as ThreadConversationTimelineItem
    const timeline = [message(1,null),message(2,'a'),joined,images,files,message(3,'peer')]
    expect(order([b],timeline)).toEqual(['message-1','message-2','joined-a','images-a','files-a','run-presence:b','message-3'])
    expect(slots([b],timeline)).toEqual([['b',false]])
    expect(order([b,a],timeline)).toEqual(['message-1','message-2','joined-a','images-a','files-a','run-presence:a','run-presence:b','message-3'])
    expect(slots([b,a],timeline)).toEqual([['a',true],['b',false]])
    // The old projection's input anchor must respect the same atomic group.
    expect(order([{...b,publicTailSequenceAtStart:null}],timeline)).toEqual(order([b],timeline))
  })

  it.each(['failed', 'cancelled'] as const)('keeps %s artifacts together and continues the adjacent Run identity', status => {
    const a = run('a','alice',{status, cancelReasonCode:'user_requested_agent_run_stop'})
    const artifact = {kind:'run_artifacts',id:'artifact-a',createdAt:a.createdAt,run:a,imageGroups:[],fileChanges:[],memberCreations:[]} as ThreadConversationTimelineItem
    expect(order([a],[message(1,null),artifact,message(2,'peer')])).toEqual(['message-1','artifact-a','run-presence:a','message-2'])
    expect(slots([a],[artifact])).toEqual([['a',true]])
    const files = {kind:'run_file_changes',id:'files-a',createdAt:a.createdAt,changes:{agentRunId:'a'}} as ThreadConversationTimelineItem
    expect(order([a],[message(1,null),message(2,'a'),files,message(3,'peer')])).toEqual(['message-1','message-2','files-a','run-presence:a','message-3'])
    expect(slots([a],[message(2,'a'),files])).toEqual([['a',true]])
    // Publishing an intermediate artifact alone does not move a running row.
    expect(order([{...a,status:'running'}],[message(1,null),message(2,'peer'),files])).toEqual([
      'message-1','run-presence:a','message-2','files-a'
    ])
    expect(order([{...a,status:'running'}],[message(1,null),files,message(2,'peer')])).toEqual([
      'message-1','run-presence:a','files-a','message-2'
    ])
  })

  const artifacts = (owner: AgentRunView, createdAt = owner.createdAt): ThreadConversationTimelineItem => ({
    kind: 'run_artifacts', id: 'artifacts-' + owner.id, run: owner, createdAt,
    imageGroups: [], fileChanges: [], memberCreations: []
  })

  it('keeps the stopped output ahead of the next input’s execution, including after its first reply', () => {
    const old = run('old', 'alice', { status: 'cancelled', cancelReasonCode: 'user_requested_agent_run_stop',
      endedAt: '2026-10-10T12:00:17.474559+00:00' })
    const next = run('next', 'alice', { publicTailSequenceAtStart: 2, anchorMessageId: 'message-2',
      createdAt: '2026-10-10T12:00:17.802575+00:00', startedAt: '2026-10-10T12:00:17.870314+00:00' })
    const timeline = [message(1, null), message(2, null), artifacts(old, old.endedAt!)]
    const projected = conversationRunPresenceTimeline(timeline, [old, next])
    expect(projected.items.map(item => item.id)).toEqual(['message-1', 'message-2', 'artifacts-old', 'run-presence:next'])
    expect(projected.resultRowByRunId.get(old.id)).toBe('artifacts-old')
    expect(order([old, next], [...timeline, message(3, next.id)]))
      .toEqual(['message-1', 'message-2', 'artifacts-old', 'message-3', 'run-presence:next'])
  })

  it('orders independent output groups by end time, carrying a retained status with its own output', () => {
    const image = run('image', 'alice', { status: 'failed', endedAt: '2026-10-10T12:00:09Z' })
    const file = run('file', 'bob', { status: 'succeeded', endedAt: '2026-10-10T12:00:05Z' })
    const next = run('next', 'charlie', { startedAt: '2026-10-10T12:00:08Z' })
    const timeline = [message(1, null), artifacts(image, '2026-10-10T12:00:02Z'), artifacts(file, file.endedAt!)]
    expect(order([image, file, next], timeline))
      .toEqual(['message-1', 'artifacts-file', 'run-presence:next', 'artifacts-image', 'run-presence:image'])
    expect(slots([image, file, next], timeline)).toEqual([['next', false], ['image', true]])
  })

  it('uses creation time for queued rows and puts output first only on a true time tie', () => {
    const stamp = '2026-10-10T12:00:05.123456Z'
    const queued = run('a', 'alice', { status: 'queued', startedAt: null, createdAt: stamp })
    const equal = run('z', 'bob', { status: 'succeeded', endedAt: '2026-10-10T13:00:05.123456000+01:00' })
    const later = run('b', 'carol', { status: 'succeeded', endedAt: '2026-10-10T12:00:05.123457Z' })
    expect(order([queued, equal, later], [message(1, null), artifacts(later), artifacts(equal)]))
      .toEqual(['message-1', 'artifacts-z', 'run-presence:a', 'artifacts-b'])
  })

  it('orders a task created before the interruption and a later task around the successor', () => {
    const old = run('old', 'alice', { status: 'cancelled', cancelReasonCode: 'user_requested_agent_run_stop',
      endedAt: '2026-10-10T12:00:05Z' })
    const next = run('next', 'alice', { publicTailSequenceAtStart: 2, anchorMessageId: 'message-2',
      createdAt: '2026-10-10T12:00:05.4Z', startedAt: '2026-10-10T12:00:06Z' })
    const task = { kind: 'task_card', id: 'task-before-stop', createdAt: '2026-10-10T12:00:04Z',
      task: { sourceAgentRunId: old.id } } as ThreadConversationTimelineItem
    const later = { ...task, id: 'later-task', createdAt: '2026-10-10T12:00:07Z' }
    const gap = [task, artifacts(old, old.endedAt!), later]
    const timeline = [message(2, null), ...gap, message(3, 'peer')]
    const expected = ['task-before-stop', 'artifacts-old', 'run-presence:next', 'later-task', 'message-3']
    expect(order([old, next], timeline)).toEqual(['message-2', ...expected])
    // Before the anchor loads, the entire gap stays before the first loaded message.
    expect(order([old, next], timeline.slice(1))).toEqual(expected)
  })

  it('preserves equal-time public events in source order before completed output and new starts', () => {
    const stamp = '2026-10-10T12:00:05Z'
    const old = run('z', 'alice', { status: 'succeeded', endedAt: stamp })
    const next = run('a', 'bob', { startedAt: stamp })
    const events = [
      { kind: 'task_card', id: 'task-z', createdAt: stamp },
      { kind: 'task_card', id: 'task-a', createdAt: stamp },
      { kind: 'member_joined', id: 'legacy-join', createdAt: stamp, receipt: { sourceAgentRunId: null } },
      { kind: 'stop_event', id: 'turn-stop', createdAt: stamp }
    ] as ThreadConversationTimelineItem[]
    expect(order([old, next], [message(1, null), artifacts(old), ...events]))
      .toEqual(['message-1', 'task-z', 'task-a', 'legacy-join', 'turn-stop', 'artifacts-z', 'run-presence:a'])
  })

  it('leaves output and public events without a usable time in place', () => {
    const old = run('old', 'bob', { status: 'succeeded', endedAt: '2026-10-10T12:00:00Z' })
    const next = run('next')
    const task = { kind: 'task_card', id: 'task' } as ThreadConversationTimelineItem
    const stop = { kind: 'stop_event', id: 'stop' } as ThreadConversationTimelineItem
    for (const boundary of [task, stop, artifacts(run('undated', 'carol', { status: 'failed', endedAt: null })),
      artifacts(run('invalid', 'dan', { status: 'succeeded', endedAt: 'unknown' }))]) {
      expect(order([next], [message(1, null), boundary, artifacts(old)]))
        .toEqual(['message-1', 'run-presence:next', boundary.id, 'artifacts-old'])
      expect(order([], [message(1, null), artifacts(old), boundary]))
        .toEqual(['message-1', 'artifacts-old', boundary.id])
    }
  })

  it('shows startup Runs, omits private and superseded terminal Runs, and preserves approval waits', () => {
    const runs = [run('queued','',{status:'queued'}),run('unstarted','',{status:'waiting',startedAt:null}),
      run('private','',{invocationKind:'single_chat'}),run('done','',{status:'succeeded'}),
      run('stopped','',{status:'cancelled'}),run('approval','alice',{status:'waiting',waitReason:'approval'})]
    expect(slots(runs)).toEqual([['approval',false],['queued',false]])
    expect(runPresencePreview(runs[5]).text).toBe('等你批准')
  })

  it.each([null, 'user_requested_agent_run_stop', 'app_shutdown_cancel_all', 'planned_shutdown_cancelled',
    'camp_turn_cancelled', 'single_chat_ended', 'execution_budget_exhausted'] as const)
  ('retains only the latest public cancellation until acceptance or a newer Run, with reason %s', cancelReasonCode => {
    const stopped = run('stopped', 'alice', { status: 'cancelled', cancelReasonCode })
    const next = run('next', 'alice', { createdAt: '2026-10-10T12:01:00Z' })
    expect(slots([stopped])).toEqual([['stopped', false]])
    expect(slots([structuredClone(stopped)], [], false)).toEqual([])
    expect(slots([structuredClone(stopped)])).toEqual([['stopped', false]])
    expect(slots([{ ...stopped, hasAcceptedContinuation: true }])).toEqual([])
    const oldFailure = run('older', 'alice', { status: 'failed', createdAt: '2026-10-10T11:59:00Z' })
    const acknowledged = conversationRunPresenceTimeline([], [oldFailure, stopped], true, new Set([stopped.id]))
    expect(acknowledged.items).toEqual([])
    expect(stopped.hasAcceptedContinuation).toBeUndefined()
    for (const status of ['queued', 'running', 'waiting', 'failed', 'succeeded'] as const) {
      expect(slots([stopped, { ...next, status }]).flat()).not.toContain(stopped.id)
    }
    expect(slots([stopped, run('peer', 'audrey')])).toEqual([['peer', false], ['stopped', false]])
    expect(slots([stopped, { ...next, invocationKind: 'single_chat' }])).toEqual([['stopped', false]])
    expect(slots([{ ...stopped, invocationKind: 'single_chat' }])).toEqual([])
    expect(slots([{ ...stopped, invocationKind: 'direct' }])).toEqual([['stopped', false]])
    expect(slots([{ ...stopped, status: 'succeeded' }])).toEqual([])
  })

  it('keeps only the latest unacknowledged batch failure after authoritative re-entry', () => {
    const failed = run('failed','alice',{status:'failed'})
    const next = run('next','alice',{createdAt:'2026-10-10T12:01:00Z'})
    expect(slots([failed])).toEqual([['failed',false]])
    expect(slots([failed],[],false)).toEqual([])
    expect(slots([failed,next])).toEqual([['next',false]])
    expect(slots([failed,{...next,status:'succeeded'}])).toEqual([])
    expect(slots([failed,{...next,status:'queued'}])).toEqual([['next',false]])
    expect(slots([{...failed,hasAcceptedContinuation:true},{...next,status:'queued'}])).toEqual([['next',false]])
    expect(slots([{...failed,hasAcceptedContinuation:true},{...next,status:'failed'}])).toEqual([['next',false]])
    expect(slots([{...failed,invocationKind:'direct'}])).toEqual([])
    const rejected = { ...failed, startedAt: null, failure: {
      runtimeKind: 'codex-cli', origin: 'rovai', phase: 'execution', code: 'context_payload_too_large',
      summary: '输入内容过大', detail: null, retryable: false
    } } as AgentRunView
    expect(runPresencePreview(rejected)).toEqual({ kind: 'error', label: '执行失败', text: '内容过长' })
    expect(order([rejected, { ...next, status: 'succeeded' }], [message(1, null), message(2, 'next')]))
      .toEqual(['message-1', 'run-presence:failed', 'message-2'])
    expect(slots([rejected], [], false)).toEqual([])
    expect(slots([{ ...rejected, hasAcceptedContinuation: true }])).toEqual([])
  })

  it('advances only at source newlines, preserving partial lines and command precedence', () => {
    const event = (id: number, delta: string): LiveRuntimeEvent => ({
      id:String(id),agentRunId:'a',eventType:'agent.text.delta',payload:{itemId:'text',delta},createdAt:'2026-10-10T12:00:00Z'
    } as LiveRuntimeEvent)
    const events: LiveRuntimeEvent[] = []
    for (const [delta,expected] of [
      ['第一行。继续','第一行。继续'],['追加','第一行。继续追加'],['\r\n','第一行。继续追加'],
      ['\r\n第二','第二'],['行','第二行'],['\n  \n','第二行'],['第三行','第三行']
    ]) {
      events.push(event(events.length+1,delta))
      expect(runPresencePreview(run('a'),events)).toEqual({kind:'narration',text:expected})
    }
    events.push({id:'command',agentRunId:'a',eventType:'activity.started',createdAt:'2026-10-10T12:01:00Z',
      payload:{item:{id:'command',type:'commandExecution',command:'pnpm typecheck',status:'inProgress'}}} as LiveRuntimeEvent)
    expect(runPresencePreview(run('a'),events)).toMatchObject({kind:'command',text:'pnpm typecheck',iconKind:'terminal'})
    expect(runPresencePreview(run('a','alice',{status:'failed'}),events).kind).toBe('error')
    expect(runPresencePreview(run('a','alice',{cancelRequestedAt:'now'}),events)).toEqual({kind:'status',label:'正在停止…',text:''})
  })

  it('uses the purpose of this shell call and keeps the font source for commands and reads', () => {
    const shell = {
      id: 'shell', agentRunId: 'a', eventType: 'runtime.action', createdAt: '2026-10-10T12:01:00Z',
      payload: { kind: 'execute', input: 'pwd', status: 'in_progress' },
      canonical: {
        operationId: 'shell', activityDomain: 'shell', semanticKind: 'shell.execute',
        presentationHint: 'shell', toolName: 'Bash', phase: 'started'
      } as NonNullable<LiveRuntimeEvent['canonical']>
    } satisfies LiveRuntimeEvent
    expect(runPresencePreview(run('a'), [shell])).toMatchObject({ kind: 'command', text: 'pwd' })
    expect(runPresencePreview(run('a'), [shell]).usesToolDescription).toBeUndefined()
    const described = {
      ...shell, payload: { ...shell.payload, toolDescription: 'Show the current directory' }
    }
    expect(runPresencePreview(run('a'), [described])).toMatchObject({
      kind: 'command', text: 'Show the current directory', usesToolDescription: true
    })
    const read = { ...described, payload: { ...described.payload, input: "sed -n '1,4p' notes.txt; sed -n '1,4p' brief.txt" } }
    expect(runPresencePreview(run('a'), [read]).text).toMatch(/^阅读 /u)
    expect(runPresencePreview(run('a'), [read]).usesToolDescription).toBeUndefined()
  })

  it('keeps the current line start stable as a long narration grows', () => {
    const body = '早期进展。'.repeat(2000) + '\n当前正在检查输入。'
    const events: LiveRuntimeEvent[] = [{ id: 'long-text', agentRunId: 'a', eventType: 'agent.text.delta',
      payload: { itemId: 'text', delta: body }, createdAt: '2026-10-10T12:00:00Z' }]
    expect(runPresencePreview(run('a'), events)).toEqual({ kind: 'narration', text: '当前正在检查输入。' })
    const line = '从这一行的开头显示。' + '进展。'.repeat(5000)
    const lineEvents = [{ ...events[0], payload: { itemId: 'text', delta: line } }]
    expect(runPresencePreview(run('a'), lineEvents)).toEqual({ kind: 'narration', text: line })
    lineEvents.push({ ...events[0], id: 'continued', payload: { itemId: 'text', delta: '继续追加。' } })
    expect(runPresencePreview(run('a'), lineEvents)).toEqual({ kind: 'narration', text: line + '继续追加。' })
    expect(buildLiveExecutionProgress(events, 'a').items).toContainEqual(expect.objectContaining({ kind: 'narration', body }))
  })

  it('does not turn a long hidden HTML comment into a visible activity preview', () => {
    const body = '<!--' + 'hidden comment '.repeat(500) + '-->'
    const events: LiveRuntimeEvent[] = [{ id: 'hidden-text', agentRunId: 'a', eventType: 'agent.text.delta',
      payload: { itemId: 'text', delta: body }, createdAt: '2026-11-15T00:00:00Z' }]
    expect(runPresencePreview(run('a'), events).kind).toBe('status')
    expect(runPresencePreview(run('a'), events).text).not.toContain('hidden comment')
  })

  it('shows current-epoch activity before a late ACK while keeping old evidence behind the connection fence', () => {
    const initializing = run('a', 'alice', { waitReason: 'runtime_initializing' })
    const accepted = { ...initializing, waitReason: null }
    const connecting = '启动中…'
    const working = expect.stringMatching(/^alice(?:正在为你推进|正在推进这项任务|正与你一起推进)…$/)
    const thinking: LiveRuntimeEvent = { id: 'phase', agentRunId: 'a', executionEpoch: 1,
      eventType: 'agent_run.runtime_phase_changed', payload: { phase: 'thinking' }, createdAt: '2026-10-10T12:00:00Z' }
    expect(runPresencePreview(initializing)).toEqual({ kind: 'status', text: connecting })
    expect(runPresencePreview(accepted)).toEqual({ kind: 'status', text: working })
    expect(runPresencePreview(accepted, [thinking])).toEqual({ kind: 'status', text: working })
    const titled = { ...thinking, payload: { phase: 'thinking', thinkingTitle: '核对现有边界' } }
    expect(runPresencePreview(accepted, [titled]).text).toBe('核对现有边界')
    expect(runPresencePreview(initializing, [titled]).text).toEqual(connecting)

    const text: LiveRuntimeEvent = {
      id: 'text', agentRunId: 'a', executionEpoch: 1, eventType: 'agent.text.delta',
      payload: { itemId: 'text', delta: '已经开始处理' }, createdAt: '2026-10-10T12:00:00Z'
    }
    const command: LiveRuntimeEvent = { id: 'command', agentRunId: 'a', executionEpoch: 1, eventType: 'activity.started',
      createdAt: '2026-10-10T12:01:00Z', payload: { item: { id: 'command', type: 'commandExecution', command: 'pnpm typecheck', status: 'inProgress' } } }
    expect(runPresencePreview(accepted, [text])).toEqual({ kind: 'narration', text: '已经开始处理' })
    for (const current of [text, command]) {
      expect(runPresencePreview(initializing, [current])).toEqual(runPresencePreview(accepted, [current]))
      for (const untrusted of [{ ...current, executionEpoch: 0 }, { ...current, executionEpoch: null },
        { ...current, executionEpoch: undefined }, { ...current, executionEpoch: 2 }, { ...current, agentRunId: 'another-run' }]) {
        expect(runPresencePreview(initializing, [untrusted]).text).toEqual(connecting)
      }
    }
    expect(runPresencePreview(initializing, [text, { ...command, executionEpoch: 0 }])).toEqual({ kind: 'narration', text: '已经开始处理' })
    expect(runPresencePreview(initializing, [{ ...text, payload: { itemId: 'text', delta: '  ' } }]).text).toEqual(connecting)
    // A reconnect can still have earlier evidence; it must describe the new initialization.
    expect(runPresencePreview({ ...initializing, executionEpoch: 2 }, [text, command]).text).toEqual(connecting)
    expect(runPresencePreview({ ...initializing, cancelRequestedAt: 'now' }, [text, command]).label).toBe('正在停止…')
    expect(runPresencePreview({ ...initializing, status: 'cancelled', cancelRequestedAt: 'now' }, [text, command]).label).toBe('已停止')
    expect(runPresencePreview({ ...initializing, status: 'failed' }, [text, command]).kind).toBe('error')
    expect(runPresencePreview({ ...initializing, status: 'waiting', waitReason: 'approval' }, [text, command]).text).toBe('等你批准')
  })
})


describe('deleting claimed Run inputs', () => {
  const deleted = { summary: '原消息已删除', deleted: true }
  const stopped = run('stopped', 'alice', {
    status: 'cancelled', cancelReasonCode: 'message_input_deleted', inputPreviews: { 'message-1': deleted }
  })
  const completeWithoutSteer = new Set<string>()
  const supplement = message(2, null)
  const boundSteer = { requestedMode: 'steer', messageId: supplement.id, targetAgentRunId: stopped.id } as const
  const projectWithSteers = (
    runs: readonly AgentRunView[], steers: ReadonlySet<string> | null, timeline: readonly ThreadConversationTimelineItem[] = []
  ) => conversationRunPresenceTimeline(timeline, runs, true, undefined, undefined, steers)

  it('omits the Run and its result reservation when every claimed input was deleted', () => {
    const result = projectWithSteers([stopped], completeWithoutSteer)
    expect(result.items).toEqual([])
    expect(result.resultRowByRunId.has(stopped.id)).toBe(false)
  })

  it.each([
    ['stopped manually', { cancelReasonCode: 'user_requested_agent_run_stop' }],
    ['missing claimed inputs', { inputMessageIds: undefined }],
    ['empty claimed inputs', { inputMessageIds: [] }],
    ['missing a deletion preview', { inputPreviews: undefined }],
    ['at least one input is still present', { inputMessageIds: ['message-1', 'message-2'] }]
  ] satisfies Array<[string, Partial<AgentRunView>]>)('retains the latest stopped Run when %s', (_case, patch) => {
    const result = projectWithSteers([{ ...stopped, ...patch }], completeWithoutSteer)
    expect(result.items.map(item => item.id)).toEqual(['run-presence:stopped'])
    expect(result.resultRowByRunId.get(stopped.id)).toBe('run-presence:stopped')
  })

  it('does not revive an older failure from the same teammate after hiding the latest stop', () => {
    const failure = run('older', stopped.agentId, { status: 'failed', createdAt: '2026-10-10T11:59:00Z' })
    expect(projectWithSteers([failure, stopped], completeWithoutSteer).items).toEqual([])
  })

  it('keeps the published reply and its file changes together after the stopped line disappears', () => {
    const reply = message(3, stopped.id)
    const files: ThreadConversationTimelineItem = {
      kind: 'run_file_changes', id: 'files', createdAt: reply.createdAt,
      changes: {
        schemaVersion: 2, agentRunId: stopped.id, executionEpoch: 1, completedAt: reply.createdAt,
        files: [{ evidenceFileId: 'file', path: 'src/app.ts', changeKind: 'update', presentationKind: 'exact_mutations', operationCount: 1 }],
        fileCount: 1, operationCount: 1
      }
    }
    const result = projectWithSteers([stopped], completeWithoutSteer, [reply, files])
    expect(result.items).toEqual([reply, files])
    expect(result.resultRowByRunId.has(stopped.id)).toBe(false)
  })

  it('retains the partially deleted batch until the same teammate starts the remaining input', () => {
    const original = { ...stopped, inputMessageIds: ['message-1', supplement.id] }
    const successor = run('successor', stopped.agentId, {
      createdAt: '2026-10-10T12:01:00Z', inputMessageIds: [supplement.id],
      anchorMessageId: supplement.id, publicTailSequenceAtStart: 2
    })
    expect(projectWithSteers([original], completeWithoutSteer, [supplement]).items.map(item => item.id))
      .toEqual(['run-presence:stopped', supplement.id])
    expect(projectWithSteers([original, successor], completeWithoutSteer, [supplement]).items.map(item => item.id))
      .toEqual([supplement.id, 'run-presence:successor'])
  })

  it('omits the affected stops when the remaining input is deleted before or after it is claimed again', () => {
    const original = { ...stopped, inputMessageIds: ['message-1', supplement.id],
      inputPreviews: { ...stopped.inputPreviews, [supplement.id]: deleted } }
    const successor = { ...stopped, id: 'successor', createdAt: '2026-10-10T12:01:00Z',
      inputMessageIds: [supplement.id], inputPreviews: { [supplement.id]: deleted } }
    expect(projectWithSteers([original], completeWithoutSteer).items).toEqual([])
    expect(projectWithSteers([original, successor], completeWithoutSteer).items).toEqual([])
  })

  it('uses the bound Run in a mixed group delivery without treating the ordinary target as a steer', () => {
    const other = { ...stopped, id: 'other', agentId: 'beatrice' }
    const ordinary = { ...boundSteer, requestedMode: 'start' as const, targetAgentRunId: other.id }
    const unbound = { ...boundSteer, targetAgentRunId: null }
    const steers = steeredRunIds([boundSteer, ordinary, unbound], true)
    expect(steers).toEqual(new Set([stopped.id]))
    expect(projectWithSteers([stopped, other], steers, [supplement]).items.map(item => item.id))
      .toEqual(['run-presence:stopped', supplement.id])
  })

  it('keeps the stop anchored to the bound input in a one-on-one conversation', () => {
    const steers = steeredRunIds([boundSteer], true)
    const anchors = new Map([[stopped.id, supplement.message]])
    const result = conversationRunPresenceTimeline([supplement], [stopped], true, undefined, anchors, steers)
    expect(result.items.map(item => item.id)).toEqual([supplement.id, 'run-presence:stopped'])
  })

  it('retains the stopped row before and after loading the page with its bound steer', () => {
    const recent = Array.from({ length: 20 }, (_, index) => message(supplement.message.sequence + 1 + index, null))
    const steers = steeredRunIds([boundSteer], true)
    expect(projectWithSteers([stopped], steers, recent).items.map(item => item.id)).toContain('run-presence:stopped')
    expect(projectWithSteers([stopped], steers, [supplement, ...recent]).items.map(item => item.id))
      .toContain('run-presence:stopped')
  })

  it('omits the stopped row after deletion removes its only steer from the delivery snapshot', () => {
    const steers = steeredRunIds([], true)
    expect(steers).toEqual(completeWithoutSteer)
    expect(projectWithSteers([stopped], steers).items).toEqual([])
  })

  it('retains the stop when the delivery window is truncated or the caller omits it', () => {
    const steers = steeredRunIds([], false)
    expect(steers).toBeNull()
    expect(projectWithSteers([stopped], steers).items.map(item => item.id)).toEqual(['run-presence:stopped'])
    expect(conversationRunPresenceTimeline([], [stopped]).items.map(item => item.id)).toEqual(['run-presence:stopped'])
  })

  it('lists each teammate whose public Run claimed the deletion target, in Run order', () => {
    const runs = [
      run('steer-recipient', 'alice', { inputMessageIds: ['message-2'] }),
      run('waiting', 'beatrice', { status: 'waiting' }),
      run('queued', 'carol', { status: 'queued' }),
      run('running', 'dana'),
      run('duplicate', 'beatrice'),
      run('ended', 'elena', { status: 'succeeded' }),
      run('private', 'florence', { invocationKind: 'single_chat' }),
      run('legacy', 'grace', { inputMessageIds: undefined }),
      run('internal-notice', 'heidi', { inputMessageIds: ['notice'], sourceMessageIds: ['message-1'] })
    ]
    expect(activeRunAgentIdsForInput(runs, 'message-1')).toEqual(['beatrice', 'carol', 'dana'])
    expect(activeRunAgentIdsForInput(runs, 'outside-all-inputs')).toEqual([])
  })
})

describe('conversation presence copy and duration', () => {
  afterEach(() => vi.restoreAllMocks())

  it('draws independent choices, allows repeats and retains them across snapshots and locales', async () => {
    const samples = [0, 0, 0, 0, 1 / 3 - Number.EPSILON, 1 / 3,
      2 / 3 - Number.EPSILON, 2 / 3, 1 - Number.EPSILON, 1 - Number.EPSILON]
    let draw = 0
    const random = vi.spyOn(Math, 'random').mockImplementation(() => samples[draw++ % samples.length])
    const connecting = ['启动中…']
    const working = ['爱丽丝正在为你推进…', '爱丽丝正在推进这项任务…', '爱丽丝正与你一起推进…']
    const englishConnecting = ['Starting…']
    const englishWorking = ['爱丽丝 is moving this forward…', '爱丽丝 is working on this task…', '爱丽丝 is working through this with you…']
    const runs = Array.from({ length: 30 }, (_, index) => run(`choice-${index}`, 'alice'))
    const preview = (run: AgentRunView, waitReason: string | null) => runPresencePreview({ ...run, waitReason }, [], '爱丽丝').text
    const chinese = runs.map(run => [preview(run, 'runtime_initializing'), preview(run, null)])
    expect(random).toHaveBeenCalledTimes(runs.length)
    expect(chinese.slice(0, 5)).toEqual([
      [connecting[0], working[0]], [connecting[0], working[0]],
      [connecting[0], working[0]], [connecting[0], working[0]], [connecting[0], working[0]]
    ])
    expect(new Set(chinese.map(pair => pair[0]))).toEqual(new Set(connecting))
    expect(new Set(chinese.map(pair => pair[1]))).toEqual(new Set(working))
    expect(runs.map(run => [preview(structuredClone(run), 'runtime_initializing'), preview(structuredClone(run), null)])).toEqual(chinese)
    expect(random).toHaveBeenCalledTimes(runs.length)
    const api = languageTestApi
    try {
      await changeInterfaceLanguage(api, 'en')
      runs.forEach((run, index) => {
        expect(preview(run, 'runtime_initializing')).toBe(englishConnecting[connecting.indexOf(chinese[index][0])])
        expect(preview(run, null)).toBe(englishWorking[working.indexOf(chinese[index][1])])
      })
      expect(formatRunPresenceDuration(88)).toBe('1m 28s')
      expect(formatRunPresenceDuration(3858)).toBe('1h 04m 18s')
    } finally {
      await changeInterfaceLanguage(api, 'zh-CN')
    }
    expect(runs.map(run => [preview(run, 'runtime_initializing'), preview(run, null)])).toEqual(chinese)
    expect(runPresencePreview(runs[0], [], '另一位队员').text).toContain('另一位队员')
    expect(random).toHaveBeenCalledTimes(runs.length)
  })

  it('uses real start/end facts, clamps clock reversal and omits unknown durations', () => {
    const current = run('clock')
    const now = Date.parse('2026-10-10T12:01:29Z')
    expect(runPresenceElapsedSeconds(current, now)).toBe(88)
    expect(runPresenceElapsedSeconds(current, now + 2000)).toBe(90)
    expect(runPresenceElapsedSeconds({ ...current, status: 'waiting' }, now)).toBe(88)
    expect(runPresenceElapsedSeconds({ ...current, status: 'failed', endedAt: '2026-10-10T12:01:00Z' }, now)).toBe(59)
    expect(runPresenceElapsedSeconds({ ...current, status: 'failed', endedAt: null }, now)).toBeNull()
    const stopped = { ...current, status: 'cancelled' as const, endedAt: '2026-10-10T12:01:00Z' }
    expect(runPresenceElapsedSeconds(stopped, now)).toBe(59)
    expect(runPresenceElapsedSeconds(stopped, now + 60_000)).toBe(59)
    expect(runPresenceElapsedSeconds({ ...stopped, endedAt: null }, now)).toBeNull()
    for (const startedAt of [null, 'invalid']) expect(runPresenceElapsedSeconds({ ...current, startedAt }, now)).toBeNull()
    expect(runPresenceElapsedSeconds({ ...current, endedAt: 'invalid' }, now)).toBeNull()
    expect(runPresenceElapsedSeconds(current, Date.parse('2026-10-10T12:00:00Z'))).toBe(0)
    expect(formatRunPresenceDuration(6)).toBe('6秒')
    expect(formatRunPresenceDuration(88)).toBe('1分 28秒')
    expect(formatRunPresenceDuration(3858)).toBe('1时 04分 18秒')
  })
})

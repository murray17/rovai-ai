import type { ProjectFilesApi, ProjectFilesRequest, ProjectFilesResult } from '@contracts'
import { saveLocalThreadComposerDraft } from '../../../apps/desktop/src/renderer/src/camp-composer-local-store'
import { createReviewModel } from '../../../scripts/fixtures/host-web-parity/model'
import { initial, run as runTemplate, agents as agentTemplates, initialDraft, installations } from '../../../scripts/fixtures/host-web-parity/data'
export { installations }
const exportAvatarRef = 'rovai://member-avatar/managed/123e4567-e89b-12d3-a456-426614174000'

export const profiles = ['爱丽丝', '奥黛丽', '雾切响子', '药师寺惠'].map((name, i) => ({
  ...structuredClone(agentTemplates[i % 2]), agentId: `presence-member-${i}`, displayName: name,
  avatarRef: null, memberOrder: i, teamRole: ['架构与实现', '交互与前端', '独立审核', '测试与验证'][i],
  professionalResponsibilities: ['理解系统边界，整合实现。', '设计并实现清晰一致的界面。', '独立核对设计与实现。', '检查流程、边界与恢复。'][i],
  runtimeConfiguration: { ...structuredClone(agentTemplates[0].runtimeConfiguration), model: { mode: 'runtime_default' } }
}))
export const scenarios: Record<string, { name: string; steps: string[]; descriptions: string[] }> = {
  stream: { name: '流式正文与命令', steps: ['流式正文', '执行命令', '首次回复', '继续流式', '执行结束'],
    descriptions: ['正文逐字更新，满一行后省略，不横向滚动。', '命令保持单行，点击查看完整过程。', '紧接同一个 Run 的回复，不重复头像。', '继续处理仍在当前回复下方，单行展示。', '执行结束，占位直接收起。'] },
  parallel: { name: '两位队员并行', steps: ['已发送', '处理中', '一位回复', '两位回复', '全部结束'],
    descriptions: ['输入已发送，排队阶段不占位。', '爱丽丝已开始执行，奥黛丽仍排队，不占位。', '奥黛丽先回复；爱丽丝的占位仍留在原处。', '爱丽丝继续处理，与同一个 Run 的最新回复衔接。', '所有执行结束，占位收起。'] },
  single: { name: '同一队员连续回复', steps: ['已发送', '处理中', '首次回复', '再次回复', '执行结束'],
    descriptions: ['排队不占位。', '执行卡正文逐字流出，保持单行。', '首次回复下方另起一行显示执行命令。', '第二条回复追加，执行正文跟随最新回复。', '结束后不留下完成行。'] },
  interleaved: { name: '其他队员插入消息', steps: ['已发送', '处理中', '首次回复', '他人插话', '再次回复', '执行结束'],
    descriptions: ['等待期间不预占会话。', '执行内容显示在最新消息下面。', '同一 Run 的回复和占位衔接，不重复头像。', '另一位队员插话后，本 Run 的占位仍留在自己回复下方。', '本 Run 再次回复后，收起重复头像，继续向下展示。', '执行结束，占位收起。'] },
  same_member: { name: '同一队员不同 Run', steps: ['处理中', '首次回复', '另一 Run 回复', '本 Run 再回复', '执行结束'],
    descriptions: ['本次执行正在进行。', '本 Run 已回复，后续占位无需头像。', '另一 Run 的回复插入，本 Run 的占位保持原位。', '本 Run 再次回复，重新衔接为无头像的占位。', '不留下完成行。'] },
  followup: { name: '运行中追加两条输入', steps: ['正在处理', '追加输入', '继续追加', '领取新输入', '新一轮回复', '全部结束'],
    descriptions: ['前一次执行仍在进行。', '新输入排队，已有占位保持原位。', '继续追加也不重复占位。', '新执行接在上一轮回复与产物之后，后来插话不移动它。', '本轮公开回复后才移动执行行。', '两次执行分别结束，占位收起。'] },
  stopped_followup: { name: '中断后处理排队输入', steps: ['收到后续消息', '已停止', '后续执行', '后续回复'],
    descriptions: ['上一轮还在执行。', '文件卡下保留停止行。', '新执行排在上一轮中断之后。', '执行行跟在自己的回复下方。'] },
  queue_status: { name: '普通消息排队状态', steps: ['空闲提交', '开始启动', '等待上一轮', '部分队员等待'],
    descriptions: ['消息已提交给空闲队员。', '执行已建立。', '爱丽丝还在处理上一条。', '爱丽丝在忙，奥黛丽空闲。'] },
  failed: { name: '执行异常', steps: ['已发送', '处理中', '执行中断'],
    descriptions: ['先确认本次输入已经被接受。', '处理中的状态不承诺完成时间。', '中断后可查看原因，也可以直接重试本次请求。'] },
  silent: { name: '结束但没有公开回复', steps: ['已发送', '处理中', '执行结束'],
    descriptions: ['队员接到了本次输入。', '执行过程与公开回复分别展示。', '结束即收起占位，执行记录仍可从顶栏查看。'] }
}
const baseTime = Date.now() - 54_000
const at = (seconds: number) => new Date(baseTime + seconds * 1000).toISOString()
const aid = (index: number) => profiles[index].agentId
export function makeMessage(id: string, sequence: number, body: string, author = -1, sourceAgentRunId: string | null = null, seconds = sequence * 8): any {
  const content = body.split(/(@爱丽丝|@奥黛丽|@雾切响子|@药师寺惠)/g).filter(Boolean).map(text => {
    const member = profiles.find(p => text === `@${p.displayName}`)
    return member ? { kind: 'member_mention', agentId: member.agentId } : { kind: 'text', text }
  })
  return { id, sequence, timelineGlobalSequence: null, authorType: author < 0 ? 'user' : 'agent',
    authorId: author < 0 ? 'local_user' : aid(author), sourceAgentRunId, body,
    content, quotes: [], attachments: [], addressMode: 'explicit',
    addressedAgentIds: author < 0 ? [aid(0)] : [], replyToThreadMessageId: null, threadTurnId: null,
    presentation: null, withdrawn: false, canWithdraw: false, version: 1, createdAt: at(seconds),
    runtimeModel: author < 0 ? null : { adapterKind: 'codex-cli', modelId: null, reasoningEffort: null } }
}
function delivery(id: string, messageId: string, agentId: string, targetAgentRunId: string | null, status = 'waiting'): any {
  return { id, messageId, recipientAgentId: agentId, targetAgentRunId, status,
    threadTurnId: null, taskId: null, recipientMembershipVersionAtAdmission: 1,
    dispatchPhase: targetAgentRunId ? 'materialized' : 'attempted_waiting', waitCondition: targetAgentRunId ? null : 'target_busy',
    dispatchAttemptCount: 1, retryGeneration: 0, contextManifestId: null, manualInterventionRequired: false,
    failureCode: null, version: 1, createdAt: at(30), updatedAt: at(30), endedAt: null,
    deliveryKind: 'public_a2a', dispatchDisposition: 'dispatch', completionRole: 'required', gatherId: null,
    gatherDispatchDeliveryId: null, recipientCanonicalPosition: 0, edgeKind: 'forward', targetParentAgentRunId: null, returnToAgentRunId: null }
}
const networkFailure = { code: 'runtime_network_interrupted', runtimeKind: 'codex-cli', origin: 'runtime',
  phase: 'execution', summary: '连接中断', detail: '连接中断，本次执行未完成。', retryable: true }
function makeRun(id: string, agent = 0, status = 'running', inputs = ['request-main'], seconds = 48): any {
  return { ...structuredClone(runTemplate), id, agentId: aid(agent), status, inputMessageIds: inputs,
    canContinue: (status === 'failed' || status === 'cancelled') && inputs.length > 0,
    anchorMessageId: inputs.at(-1), publicTailSequenceAtStart: 3, inputSummary: '按现在的界面做一版队员占位，保留群聊的消息顺序。',
    purpose: '核对队员占位方案', threadTurnId: null, invocationKind: 'batch',
    a2aRootAgentRunId: id, runtimeModel: { adapterKind: 'codex-cli', modelId: 'frozen-run-model', reasoningEffort: 'high' },
    createdAt: at(31), startedAt: at(34), updatedAt: at(seconds), endedAt: ['succeeded', 'failed', 'cancelled'].includes(status) ? at(seconds) : null,
    executionEvidenceCount: 3, executionEvidenceChangeSequence: 3,
    failure: status === 'failed' ? networkFailure : null }
}
function evidence(run: any, published = false): any[] {
  if (run.status === 'queued') return []
  const finish = ['succeeded', 'failed', 'cancelled'].includes(run.status)
  const commandActive = !finish && (state.scenario === 'stream' ? state.stage === 1 : !published && !['single','same_member'].includes(state.scenario) || published && state.scenario === 'single' && state.stage === 2)
  const events: any[] = [
    { id: `e-${run.id}-1`, agentRunId: run.id, executionEpoch: 1, sequence: 1,
      eventType: 'agent.text.delta', kind: 'narration', phase: 'updated',
      payload: { itemId: `n-${run.id}`, delta: '先核对当前会话、消息和输入框的结构，再检查多个队员同时回复时的顺序。\n\n同时确认执行内容能够随正文与命令更新，且不会影响原有复制和回复按钮。' },
      contentBlobId: null, contentByteCount: 0, isTruncated: false, occurredAt: at(35) },
    { id: `e-${run.id}-2`, agentRunId: run.id, executionEpoch: 1, sequence: 2,
      eventType: commandActive ? 'activity.started' : 'activity.completed', kind: 'command', phase: commandActive ? 'started' : 'completed',
      payload: { item: { id: `tool-${run.id}`, type: 'commandExecution', command: 'rg -n "latestAgentMessageId|is-persistent|message-actions" apps/desktop/src/renderer/src/ThreadWorkspace.tsx apps/desktop/src/renderer/src/styles.css', status: commandActive ? 'inProgress' : 'completed',
        aggregatedOutput: commandActive ? '' : '演示记录\n已核对复制、回复按钮的显隐规则。\n保留公开消息的原始顺序。' } },
      contentBlobId: null, contentByteCount: 0, isTruncated: false, occurredAt: at(38) },
    { id: `e-${run.id}-3`, agentRunId: run.id, executionEpoch: 1, sequence: 3,
      eventType: 'agent.text.delta', kind: 'narration', phase: 'updated',
      payload: { itemId: `n2-${run.id}`, delta: run.status === 'failed' ? '运行连接中断。保留本次执行记录。' : finish ? '本次检查结束。' : published ? '继续检查消息衔接。刚才已经发出一条回复，接下来确认其他队员插话时，占位仍留在自己的消息之后。\n\n我会按 Run 判断是否重复头像，再检查原有复制和回复按钮、键盘操作以及窄窗口下的表现。' : '我先看看现在的消息结构，确认队员回复和执行内容怎样衔接。\n\n这行正文会随着处理持续更新，满一行后省略，不横向滚动；完整内容仍然保留在执行台里。接下来检查多个队员同时处理时的消息顺序。' },
      contentBlobId: null, contentByteCount: 0, isTruncated: false, occurredAt: at(43) }
  ]
  return commandActive ? events.slice(0, 2) : events
}
const backing = createReviewModel('desktop', 'camp')
// Exercise the production directory controls and layout with a stationary, empty project.
const projectFiles: ProjectFilesApi = {
  async request<T>({ action }: ProjectFilesRequest): Promise<ProjectFilesResult<T>> {
    if (action === 'poll') return new Promise(() => {})
    const value = action === 'resolve' ? { scopeId: 'scope', rootId: 'root', name: 'rovai-ai', revision: 0 }
      : action === 'list' ? { entries: [], partial: false } : { watchFailed: false }
    return { ok: true, value: value as T }
  }
}
const listeners = new Set<() => void>()
const coreEventListeners = new Set<(event: any) => void>()
const timers = new Set<ReturnType<typeof setTimeout>>()
const initialScenario = new URLSearchParams(location.search).get('scenario') || 'stream'
const initialStage = new URLSearchParams(location.search).get('stage')
let state: any = { scenario: scenarios[initialScenario] ? initialScenario : 'stream', stage: initialStage === null ? initialScenario === 'stream' ? 0 : 1 : Number(initialStage), generation: 0,
  snapshot: null, draft: { ...structuredClone(initialDraft), body: '', content: { version: 2, segments: [] } },
  busy: false, playing: false, streamPaused: false, stopId: null, note: '', version: 0 }
const update = (patch: any) => { state = { ...state, ...patch, version: state.version + 1 }; listeners.forEach(fn => fn()) }
let extraMessages: any[] = [], extraRuns: any[] = [], extraDeliveries: any[] = []
const stopped = new Map<string, any>()
const retries = new Map<string, { status: 'pending' | 'started'; runId: string; deliveryIds: string[] }>()
// Only this browser fixture persists its simulated server records. Production
// derives hasAcceptedContinuation from the source member's waiting messages.
const persistenceKey = 'run-presence-acceptance-server'
let stopTrigger: HTMLElement | null = null
let playTimer: ReturnType<typeof setTimeout> | null = null
let serial = 0
let liveSequence = 100
const later = (fn: () => void, ms: number) => { const id = setTimeout(() => { timers.delete(id); fn() }, ms); timers.add(id) }

function snapshot() {
  const s = state.stage, kind = state.scenario
  const value: any = { ...structuredClone(initial), thread: { ...initial.thread, title: '队员在会话中的占位', projectPath: '/prototype/rovai-ai', defaultLeadAgentId: aid(0) },
    members: profiles.map((p, i) => ({ agentId: p.agentId, displayName: p.displayName, avatarRef: null, teamRole: p.teamRole,
      accent: p.accent, membershipStatus: 'active', profilePresence: 'present', memberOrder: i, isDefaultLead: i === 0, version: 1, leaveRequestedAt: null })),
    messages: [makeMessage('history-user', 1, '消息发出去以后，我想在会话里直接知道队员有没有接到。'),
      makeMessage('history-alice', 2, '明白。我会保留现在的消息、输入框和执行台，让实际开始处理的队员在会话里被看见。', 0),
      makeMessage('request-main', 3, kind === 'parallel' ? '@爱丽丝 @奥黛丽 看看这个占位方案，按现有界面做一版。' : '@爱丽丝 按现在的界面做一版队员占位，保留群聊的消息顺序。', -1, null, 30)],
    agentRuns: [], messageDeliveries: [], executionEvidence: [], turns: [], approvals: [] }
  value.messages[2].addressedAgentIds = kind === 'parallel' ? [aid(0), aid(1)] : [aid(0)]
  value.messages[0].addressedAgentIds = []
  const addReply = (id: string, seq: number, body: string, author = 0, runId = 'run-alice') => value.messages.push(makeMessage(id, seq, body, author, runId, seq * 12))
  let aStatus = s === scenarios[kind].steps.length - 1 ? 'succeeded' : 'running'
  if (kind === 'failed' && s === 2) aStatus = 'failed'
  if (kind === 'silent' && s === 2) aStatus = 'succeeded'
  if (s > 0 || ['followup', 'stream', 'same_member'].includes(kind)) value.agentRuns.push(makeRun('run-alice', 0, aStatus))
  value.messageDeliveries.push(delivery('delivery-alice', 'request-main', aid(0), value.agentRuns.length ? 'run-alice' : null, value.agentRuns.length ? 'running' : 'waiting'))
  if (kind === 'parallel') {
    value.messageDeliveries.push(delivery('delivery-audrey', 'request-main', aid(1), s >= 1 ? 'run-audrey' : null, s >= 2 ? 'running' : 'waiting'))
    if (s === 1) value.agentRuns.push({ ...makeRun('run-audrey', 1, 'queued'), startedAt: null })
    if (s >= 2) {
      value.agentRuns.push(makeRun('run-audrey', 1, s >= 3 ? 'succeeded' : 'running'))
      addReply('reply-audrey', 4, '建议沿用队员自己的头像和姓名，下面只放一行执行内容。\n\n回复出现后，继续使用现在的消息气泡。', 1, 'run-audrey')
    }
    if (s >= 3) addReply('reply-alice', 5, '我核对了现有组件。正在处理的占位只会跟随自己发出的消息；谁先回复，就先显示谁的消息。')
    if (s >= 4) addReply('reply-alice-2', 6, '交互稿已整理好。正文流式、并行、连续回复和插话状态都能切换查看。')
  } else if (kind === 'stream') {
    if (s >= 2) addReply('reply-alice', 4, '先确认了一点：保留现在的消息和操作按钮，只把执行中的内容接到会话末尾。')
    if (s >= 4) addReply('reply-alice-2', 5, '这次检查完成了。占位已收起，公开回复继续保留在原来的顺序里。')
  } else if (kind === 'same_member') {
    if (s >= 1) addReply('reply-alice', 4, '这一条是当前 Run 的公开回复，我还会继续检查。')
    if (s >= 2) {
      value.agentRuns.push(makeRun('run-alice-other', 0, 'succeeded'))
      addReply('reply-alice-other', 5, '这是我另一次 Run 发来的结果。', 0, 'run-alice-other')
    }
    if (s >= 3) addReply('reply-alice-2', 6, '回到原来这次 Run，继续确认消息的衔接和头像。')
  } else if (kind === 'single' || kind === 'interleaved') {
    if (s >= 2) addReply('reply-alice', 4, '我先核对了当前的消息布局。可以在回复出现之前，显示队员的头像、姓名和处理状态。')
    if (kind === 'interleaved' && s >= 3) addReply('reply-review', 5, '这里要保留每条公开消息的先后顺序，后来的回复不要挪回旧位置。', 2, 'historical-review')
    if (s >= (kind === 'interleaved' ? 4 : 3)) addReply('reply-alice-2', 6, '这条是同一次执行的后续回复。前面的消息继续保留，执行入口跟随最新回复。')
  } else if (kind === 'followup') {
    if (s >= 1) value.messages.push(makeMessage('followup-1', 4, '也看看运行中继续发消息时，会不会重复出现同一个队员。', -1, null, 45))
    if (s >= 2) value.messages.push(makeMessage('followup-2', 5, '还有，没有发出回复就结束时，要留个明确状态。', -1, null, 48))
    if (s >= 1) value.messageDeliveries.push(delivery('delivery-followup-1', 'followup-1', aid(0), s >= 3 ? 'run-alice-next' : null, s >= 3 ? 'running' : 'waiting'))
    if (s >= 2) value.messageDeliveries.push(delivery('delivery-followup-2', 'followup-2', aid(0), s >= 3 ? 'run-alice-next' : null, s >= 3 ? 'running' : 'waiting'))
    if (s >= 3) {
      value.agentRuns[0].status = 'succeeded'; value.agentRuns[0].endedAt = at(55)
      addReply('reply-alice', 6, '第一版已核对。接着处理你刚追加的两个问题。')
      value.agentRuns.push({ ...makeRun('run-alice-next', 0, s >= 5 ? 'succeeded' : 'running', ['followup-1', 'followup-2'], 90),
        publicTailSequenceAtStart: 6, createdAt: at(73), startedAt: at(74) })
      value.agentRuns.at(-1).inputSummary = '检查追加输入和没有公开回复的结束状态。'
      value.memberCreations = [{ creationId: 'joined-reviewer', sourceAgentRunId: 'run-alice', agentId: aid(2),
        displayName: profiles[2].displayName, avatarRef: null, teamRole: profiles[2].teamRole,
        professionalResponsibilities: profiles[2].professionalResponsibilities, personalityTraits: ['细致', '冷静'],
        creatorAgentId: aid(0), creatorDisplayName: profiles[0].displayName, createdAt: at(54) }]
      value.agentRunFileChanges = [{ schemaVersion: 3, agentRunId: 'run-alice', executionEpoch: 1,
        files: [{ evidenceFileId: 'presence-order-file', path: 'conversation-run-presence.ts', changeKind: 'modify',
          presentationKind: 'full_net_diff', operationCount: 1, additions: 8, deletions: 3 }],
        fileCount: 1, operationCount: 1, additions: 8, deletions: 3, completedAt: at(55) }]
      addReply('followup-peer', 7, '我会继续核对回复和附属卡片是否完整。', 2, 'review-after-start')
    }
    if (s >= 4) addReply('reply-followup', 8, '追加的两条输入等待时不占位，实际开始后才显示下一次执行。结束后占位直接收起。', 0, 'run-alice-next')
  } else if (kind === 'stopped_followup') {
    value.messages.push(makeMessage('next-input', 4, '请用这个示例继续检查。', -1, null, 45))
    const previous = makeRun('run-alice', 0, s >= 1 ? 'cancelled' : 'running', ['request-main'], 47)
    value.agentRuns = [previous]
    value.messageDeliveries = [delivery('delivery-alice', 'request-main', aid(0), previous.id, 'claimed'),
      delivery('delivery-next', 'next-input', aid(0), s >= 2 ? 'run-next' : null, s >= 2 ? 'claimed' : 'waiting')]
    if (s >= 1) {
      value.tasks = [{ taskId: 'followup-task', threadId: value.thread.id, title: '核对示例文件', description: '',
        status: 'pending', assigneeAgentId: aid(0), createdByType: 'agent', createdById: aid(0),
        sourceAgentRunId: previous.id, createdAt: at(46), updatedAt: at(46), closedAt: null,
        closedByType: null, closedById: null, closedByAgentRunId: null, blockedReason: null,
        completionSummary: null, cancelReason: null, availableActions: ['update'] }]
      previous.cancelReasonCode = 'user_requested_agent_run_stop'
      previous.cancelRequestedAt = previous.endedAt
      value.agentRunFileChanges = [{ schemaVersion: 3, agentRunId: previous.id, executionEpoch: 1,
        files: [{ evidenceFileId: 'probe', path: 'probe.mjs', changeKind: 'create', presentationKind: 'operation_history', operationCount: 1 }],
        fileCount: 1, operationCount: 1, completedAt: previous.endedAt }]
    }
    if (s >= 2) value.agentRuns.push({ ...makeRun('run-next', 0, 'running', ['next-input']),
      publicTailSequenceAtStart: 4, createdAt: at(47.3), startedAt: at(47.4) })
    if (s >= 3) addReply('next-reply', 5, '我已开始检查新示例。', 0, 'run-next')
  } else if (kind === 'queue_status') {
    const history = makeMessage('queue-history', 1, '核对上一版发布记录。')
    const request = makeMessage('queue-request', 2, '@爱丽丝 核对本周发布清单。')
    const pending = (message: any, index: number, runId: string | null = null) => ({
      ...delivery(`${message.id}-${index}`, message.id, aid(index), runId, runId ? 'claimed' : 'waiting'),
      requestedMode: 'start', waitCondition: null, messageSequence: message.sequence,
      createdAt: message.createdAt, updatedAt: message.createdAt
    })
    const previousRun = { ...makeRun('queue-previous', 0, 'succeeded', [history.id], 14),
      createdAt: at(9), startedAt: at(10), inputSummary: history.body }
    const currentRun = { ...makeRun('queue-current', 0, s === 1 ? 'queued' : 'running', [request.id]),
      startedAt: s === 1 ? null : at(34), inputSummary: request.body }
    value.thread.title = '核对发布清单'
    value.messages = [history, request]
    value.agentRuns = s === 0 ? [previousRun] : [previousRun, currentRun]
    value.messageDeliveries = [pending(request, 0, s === 0 ? null : currentRun.id)]
    if (s >= 2) {
      const followup = makeMessage('queue-followup', 3, '@爱丽丝 有缺漏的话，补上对应负责人。')
      value.messages.push(followup)
      value.messageDeliveries.push(pending(followup, 0))
    }
    if (s === 3) {
      const mixed = makeMessage('queue-mixed', 4, '@爱丽丝 @奥黛丽 对照验收记录，再核对风险项。')
      mixed.addressedAgentIds = [aid(0), aid(1)]
      value.messages.push(mixed)
      value.messageDeliveries.push(pending(mixed, 0), pending(mixed, 1))
    }
  }
  value.messages.push(...extraMessages)
  value.agentRuns.push(...extraRuns)
  value.messageDeliveries.push(...extraDeliveries)
  value.agentRuns = value.agentRuns.map((r: any) => stopped.has(r.id) ? { ...r, ...stopped.get(r.id).run } : r)
  value.agentRuns = value.agentRuns.map((r: any) => ({ ...r, hasAcceptedContinuation: !controls.holdContinuationProjection
    && ['failed','cancelled'].includes(r.status) && r.inputMessageIds.length > 0 && r.inputMessageIds.every((id:string) =>
      extraDeliveries.some(d => d.messageId === id && d.recipientAgentId === r.agentId && d.status === 'waiting')) }))
  value.messages = value.messages.filter((m: any) => !stopped.has(m.sourceAgentRunId) || stopped.get(m.sourceAgentRunId).publishedIds.includes(m.id))
  value.executionEvidence = kind === 'queue_status' ? [] : value.agentRuns.flatMap((run: any) => evidence(run, value.messages.some((m: any) => m.authorType === 'agent' && m.sourceAgentRunId === run.id)))
  value.agentRuns.forEach((run: any) => { const count = value.executionEvidence.filter((e: any) => e.agentRunId === run.id).length; run.executionEvidenceCount = count; run.executionEvidenceChangeSequence = count })
  value.messages.sort((a: any, b: any) => a.sequence - b.sequence)
  value.throughGlobalSequence = value.messages.length
  // Local presentation metadata; the failed Run remains in execution history.
  value.prototypeRetries = Object.fromEntries(retries)
  return value
}
const streams = new Map<string, { full: string; shown: number }>()
// Simulated evidence really grows over time. Both the Run card and the inline
// row consume these same partial records; no decorative typewriter overlay.
function seedStreams(value: any) {
  for (const run of value.agentRuns) {
    if (run.status !== 'running') continue
    const tail = value.executionEvidence.filter((e: any) => e.agentRunId === run.id).at(-1)
    if (tail?.kind !== 'narration') continue
    const full = tail.payload.delta
    if (!streams.has(tail.id) || streams.get(tail.id)!.full !== full) streams.set(tail.id, { full, shown: 6 })
    const entry = streams.get(tail.id)!
    tail.payload = { ...tail.payload, delta: full.slice(0, entry.shown) }
  }
  return value
}
const refresh = () => {
  const value = seedStreams(snapshot())
  update({ snapshot: value, stopId: value.agentRuns.some((r: any) => r.id === state.stopId && ['running','waiting'].includes(r.status)) ? state.stopId : null })
  if (controls.persistServer) sessionStorage.setItem(persistenceKey, JSON.stringify({
    scenario: state.scenario, stage: state.stage, serial, extraMessages, extraRuns, extraDeliveries,
    retries: [...retries], stopped: [...stopped], holdDispatch: controls.holdDispatch
  }))
}
function streamTick() {
  if (document.hidden || state.streamPaused) return
  let changed = false
  const evidence = state.snapshot.executionEvidence.map((item: any) => {
    const entry = streams.get(item.id)
    if (!entry || entry.shown >= entry.full.length || !state.snapshot.agentRuns.some((r: any) => r.id === item.agentRunId && r.status === 'running')) return item
    entry.shown = Math.min(entry.full.length, entry.shown + 2)
    changed = true
    return { ...item, revision: (item.revision || 0) + 1, payload: { ...item.payload, delta: entry.full.slice(0, entry.shown) } }
  })
  if (changed) update({ snapshot: { ...state.snapshot, executionEvidence: evidence } })
}
const halt = () => { if (playTimer) clearTimeout(playTimer); playTimer = null; update({ playing: false }) }
function localSend(body: string, recipients = [aid(0)], draft?: any) {
  const number = ++serial, id = `local-${number}`, seq = ++liveSequence
  const msg = makeMessage(id, seq, body, -1, null, 100 + number * 5)
  msg.addressedAgentIds = recipients
  if (draft) { msg.content = draft.content.segments; msg.attachments = draft.attachments; msg.quotes = draft.quotes }
  extraMessages.push(msg)
  for (const agentId of recipients) extraDeliveries.push(delivery(`local-delivery-${number}-${agentId}`, id, agentId, null))
  refresh()
  later(() => {
    for (const agentId of recipients) {
      const runId = `local-run-${number}-${agentId}`
      const r = makeRun(runId, profiles.findIndex(p => p.agentId === agentId), 'running', [id], 112 + number * 5)
      r.inputSummary = body; r.startedAt = at(102 + number * 5)
      r.publicTailSequenceAtStart = Math.max(0, ...state.snapshot.messages.map((m: any) => m.sequence))
      extraRuns.push(r)
      extraDeliveries = extraDeliveries.map(d => d.messageId === id && d.recipientAgentId === agentId ? { ...d, status: 'running', targetAgentRunId: runId } : d)
    }
    refresh()
  }, 1400)
  later(() => {
    for (const agentId of recipients) {
      const runId = `local-run-${number}-${agentId}`
      if (stopped.has(runId)) continue
      extraMessages.push(makeMessage(`${id}-reply-${agentId}`, ++liveSequence,
        '已收到。这是一条演示回复；占位现在收起，后续消息会继续追加在会话里。', profiles.findIndex(p => p.agentId === agentId), runId, 116 + number * 5))
      extraRuns = extraRuns.map(r => r.id === runId ? { ...r, status: 'succeeded', updatedAt: at(122 + number * 5), endedAt: at(122 + number * 5) } : r)
    }
    refresh()
  }, 4600)
}
const executionReadMode = new URLSearchParams(location.search).get('executionRead')
const invalidationListeners = new Set<(change?: import('@contracts').ThreadReadInvalidation) => void>()
const controls = { holdExportImage: false, steerReview: false, holdContinue: false, holdStop: false, holdDispatch: false, holdContinuationProjection: false, holdEntrySnapshot: false,
  failNextProjectWrite: false as boolean | 'inaccessible', preparedFiles: [] as string[], projectWriteGate: null as Promise<void> | null,
  defaultSaveGate: null as Promise<boolean> | null,
  failNextExecutionPage: executionReadMode === 'fail', holdExecutionPage: executionReadMode === 'hold',
  holdExecutionChanges: false, liveEvidence: false,
  holdSourceRead: false, failNextSourceRead: false, wrongSourceOwner: false,
  persistServer: false, continuationMode: 'normal', stopError: false,
  executionReads: [] as any[], hiddenMessages: [] as any[], visibleSources: [] as any[],
  exportHistory: null as any[] | null, exportReadDelay: 0, failNextExportPage: false, exportReads: [] as any[],
  exportReadGate: null as Promise<void> | null,
  exportImageGroups: [] as any[],
  continueAttempts: [] as any[], stopAttempts: [] as any[], receipts: new Map<string, any>() }
const pendingFixture = new URLSearchParams(location.search).has('pendingOneOnOne')
const pendingRequests: Array<{ method: string; input: any }> = []

export const model = {
  pendingRequests,
  controls,
  resync: () => invalidationListeners.forEach(listener => listener()),
  async cancel(run: any) {
    controls.stopAttempts.push({ id: run.id, version: run.version })
    while (controls.holdStop) await new Promise(resolve => setTimeout(resolve, 20))
    if (controls.stopError) throw new Error('Simulated stop transport failure')
    model.stop(run.id)
  },
  get: () => state, subscribe: (fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn) },
  note: (note: string) => update({ note }),
  showExportCase() {
    this.setScenario('stream'); halt()
    const first = makeMessage('export-user', 1, '@爱丽丝 请整理消息。')
    first.quotes = [{ version: 2, quoteId: 'export-note', format: 'plain_text', text: '选文背景',
      userNote: '请补充说明', capturedAt: '2026-12-15T00:00:00Z' }]
    first.content = [{ kind: 'member_mention', agentId: aid(0) }, { kind: 'text', text: ' 请整理消息。' }, { kind: 'thread_reference', threadId: 'private-thread-id', titleAtSend: '关联讨论' }, { kind: 'mission_reference', missionId: 'private-mission-id', titleAtSend: '关联使命' }]
    const second = makeMessage('export-code', 2, '[@药师寺惠](https://example.com) 普通网页。\n\n```diff\n-old\n+new\n```\n\n| 内容 | 结果 |\n| --- | --- |\n| 文件 | 完整 |\n\n<script>window.exportInjected=1</script>', 0)
    second.body += '\n\n`inline()`\n\n- [x] 完成实现\n- [ ] 等待验收\n\n' + '[长链接' + 'url'.repeat(70) + '](https://example.com/long)'
    second.body += '\n\n```js\nconst longLine = "' + 'visible-code-'.repeat(24) + '";\n```'
    second.content = [{ kind: 'text', text: second.body }]
    second.addressedAgentIds = [aid(1)]
    second.attachments = [{ id: 'export-file', displayName: '报告.pdf', kind: 'file', fileCount: null, mediaType: 'application/pdf', byteSize: 4200, previewKind: 'none', availability: 'available' },
      { id: 'export-image', displayName: '图片.png', kind: 'file', fileCount: null, mediaType: 'image/png', byteSize: 256, previewKind: 'image', availability: 'available' },
      { id: 'export-missing', displayName: '缺失.png', kind: 'file', fileCount: null, mediaType: 'image/png', byteSize: 100, previewKind: 'image', availability: 'missing' }]
    const third = makeMessage('export-reply', 3, '最后一条消息。', 1); third.replyToThreadMessageId = first.id
    const withdrawn = makeMessage('export-withdrawn', 4, '不应导出的撤回内容'); withdrawn.withdrawn = true
    update({ snapshot: { ...state.snapshot, thread: { ...state.snapshot.thread, title: '消息导出' }, messages: [first, second, third, withdrawn], agentRuns: [], agentRunFileChanges: [], agentRunImages: [], messageDeliveries: [], executionEvidence: [],
      members: state.snapshot.members.map((member: any) => member.agentId === aid(0) ? { ...member, avatarRef: exportAvatarRef } : member) },
      draft: { ...state.draft, body: '保留的草稿', content: { version: 2, segments: [{ kind: 'text', text: '保留的草稿' }] } } })
  },
  showExportPendingCase() {
    this.showExportCase(); controls.holdExportImage = true
    update({ snapshot: { ...state.snapshot, messages: state.snapshot.messages.map((message: any) => message.id === 'export-code'
      ? { ...message, attachments: message.attachments.map((attachment: any) => attachment.id === 'export-image' ? { ...attachment, id: 'export-image-pending' } : attachment) } : message) } })
  },
  showExportGroupCase() {
    this.showExportCase()
    const messages = [1, 2, 3].map(sequence => ({ ...makeMessage(`export-group-${sequence}`, sequence, `连续消息 ${sequence}。`, 0), threadTurnId: 'export-same-turn' }))
    update({ snapshot: { ...state.snapshot, messages } })
  },
  showFullExportCase(count = 500, layout = 'gapped') {
    this.showExportCase()
    controls.exportReads = []; controls.exportReadDelay = 0; controls.failNextExportPage = false
    const first = state.snapshot.messages.slice(0, 3).map((message: any) => structuredClone(message))
    first[1].sourceAgentRunId = 'old-image-run'
    const history = [...first, ...Array.from({ length: Math.max(0, count - 3) }, (_, i) => makeMessage(`history-${i + 4}`, i + 4, `历史正文 ${i + 4}`, i % 2 ? 0 : -1))].slice(0, count)
    if (history[3]) { history[3].authorType = 'system'; history[3].body = '系统记录不导出' }
    if (history[4]) { history[4].withdrawn = true; history[4].body = '已撤回正文不导出' }
    controls.exportHistory = history
    controls.exportImageGroups = [{ agentRunId: 'old-image-run', executionEpoch: 1, createdAt: first[1].createdAt,
      images: [{ id: 'legacy-image', displayName: '旧关联输出.png', mediaType: 'image/png', byteSize: 32 }] }]
    const window = layout === 'all' ? history : layout === 'tail' ? history.slice(-20) : [...history.slice(0, 1), ...history.slice(-20)]
    update({ snapshot: { ...state.snapshot, messages: window, agentRunImages: [] } })
  },
  revealExportHistory() { update({ snapshot: { ...state.snapshot, messages: [...controls.exportHistory!] } }) },
  appendExportMessage(showInTimeline = false) {
    const history = controls.exportHistory!
    history.push(makeMessage(`history-${history.at(-1).sequence + 1}`, history.at(-1).sequence + 1, '读取开始后新增的消息'))
    if (showInTimeline) this.revealExportHistory()
  },
  removeExportMessage(id: string) {
    controls.exportHistory = controls.exportHistory!.filter(message => message.id !== id)
    invalidationListeners.forEach(listener => listener({ messages: [{ threadId: state.snapshot.thread.id, indexChanged: true,
      unavailableMessageIds: [id], throughGlobalSequence: ++state.version }] }))
  },
  showReplyCase(long = false, allLoaded = false, wrapped = false, grouped = false, messageCount = 120, largeBody = false) {
    this.setScenario('stream'); halt()
    const messages = [
      { ...makeMessage('reply-a', 1, '回复详情沿用当前会话里的回复锚点。'), canEdit: true, canDelete: true, canWithdraw: true },
      makeMessage('reply-b', 2, '我先核对消息的来源，再把详情接到回复块上。', 0),
      makeMessage('reply-c', 3, '详情用头像、作者和正文排列，复制与回到原文悬浮出现。', 1),
      makeMessage('reply-d', 4, '执行中的消息也要能查看过程。'),
      makeMessage('reply-e', 5, '这里是另一个话题。'),
      makeMessage('reply-f', 6, '已经确认，执行条可以复用原有浮层。', 2),
      makeMessage('reply-g', 7, '合批收到两条输入时，仍然沿着最后一条输入的回复锚点展示。', 0, 'run-alice'),
      makeMessage('reply-h', 8, '这个回复属于第二个话题。', 3),
      makeMessage('reply-i', 9, '另一批输入不会把两个回复链合并。', 0, 'run-other')
    ]
    const parents: Record<string,string> = { 'reply-b':'reply-a','reply-c':'reply-a','reply-d':'reply-b',
      'reply-f':'reply-d','reply-g':'reply-d','reply-h':'reply-e','reply-i':'reply-h' }
    for (const message of messages) message.replyToThreadMessageId = parents[message.id] ?? null
    if (long) for (let i = 10; i <= messageCount; i++) {
      // At 1.7 line height, keep the expanded text below 320px and the split text above it.
      let body = `长链回复 ${i}${wrapped ? '\n\n' + '消息正文会随会话宽度重新换行，关闭右侧详情后仍应显示选中的原文。'.repeat(grouped ? 14 : 16) : ''}`
      if (largeBody && (i === 321 || i === messageCount)) body += '\n\n' + ('大正文完整性检查。\n\n| 项目 | 状态 |\n| --- | --- |\n| 输入 | 保留 |\n\n~~~ts\nconsole.log("complete body");\n~~~\n\n').repeat(150)
      messages.push({ ...makeMessage(`long-${i}`,i,body,0,grouped ? 'run-alice' : null), replyToThreadMessageId:'reply-g' })
    }
    const run = { ...makeRun('run-alice',0,'running',['reply-c','reply-d']),anchorMessageId:'reply-d',publicTailSequenceAtStart:4 }
    const other = { ...makeRun('run-other',0,'running',['reply-f','reply-h']),anchorMessageId:'reply-h',publicTailSequenceAtStart:8 }
    controls.hiddenMessages = long && !allLoaded ? messages.slice(0,-12) : []
    update({ snapshot: { ...state.snapshot, thread: { ...state.snapshot.thread,title:'回复详情' }, messages:long && !allLoaded ? messages.slice(-12) : messages,
      agentRuns:[run,other],executionEvidence:[...evidence(run),...evidence(other)],messageDeliveries:[] } })
    model.resync()
  },
  historyCoverage() {
    const messages = state.snapshot.messages
    return { loadedCount: messages.length, totalCount: messages.length + controls.hiddenMessages.length,
      omittedCount: controls.hiddenMessages.length, complete: !controls.hiddenMessages.length,
      hasEarlier: !!controls.hiddenMessages.length, oldestLoadedSequence: messages[0]?.sequence ?? null,
      newestLoadedSequence: messages.at(-1)?.sequence ?? null }
  },
  async loadEarlierHistory() {
    const page = controls.hiddenMessages.slice(-50)
    controls.hiddenMessages = controls.hiddenMessages.slice(0, -50)
    update({ snapshot: { ...state.snapshot, messages: [...page, ...state.snapshot.messages] } })
  },
  appendHistoryMessage() {
    const sequence = state.snapshot.messages.at(-1).sequence + 1
    update({ snapshot: { ...state.snapshot, messages: [...state.snapshot.messages,
      makeMessage(`append-${sequence}`, sequence, `新消息 ${sequence}`, 0)] } })
  },
  emitCoreEvent(event: any) { coreEventListeners.forEach(listener => listener(event)) },
  editReply(id: string, body: string, quotes?: import('@contracts').MessageQuoteSnapshot[]) {
    const messages = state.snapshot.messages.map((message: any) => message.id === id
      ? { ...message, body, quotes: quotes ?? message.quotes, content: [{ kind: 'text', text: body }], contentRevision: (message.contentRevision ?? 1) + 1, version: message.version + 1 }
      : message)
    update({ snapshot: { ...state.snapshot, messages } })
    model.emitCoreEvent({ method: 'thread.messages.changed', params: {
      threadId: state.snapshot.thread.id, throughGlobalSequence: state.version, indexChanged: true
    } })
  },
  finishReplyRuns() {
    halt()
    update({ snapshot: { ...state.snapshot, agentRuns:state.snapshot.agentRuns.map((run:any)=>({ ...run,status:'succeeded',endedAt:new Date().toISOString() })) } })
    model.resync()
  },
  withdrawReply() {
    update({ snapshot: { ...state.snapshot, messages:state.snapshot.messages.map((m:any)=>m.id==='reply-c'
      ? { ...m,body:'',content:[],withdrawn:true,version:m.version+1 } : m) } })
    model.resync()
  },
  showSourceCase(kind: 'batch' | 'batch-history' | 'history' | 'missing' | 'withdrawn' | 'legacy' | 'attachment') {
    this.setScenario('stream'); halt()
    const source = makeMessage('source-first', 1, '第一条原始输入：核对执行行的来源。')
    const peer = makeMessage('source-peer', 2, '第二条来自奥黛丽的补充。', 1)
    const following = Array.from({ length: 12 }, (_, index) => makeMessage(`source-following-${index}`, index + 3,
      `后续消息 ${index + 1}，不是这次执行的输入。`, 2))
    if (kind === 'attachment') {
      source.body = ''; source.content = []
      source.attachments = [{ id: 'source-file', displayName: '核对清单.txt', kind: 'file',
        mediaType: 'text/plain', byteSize: 128, previewKind: 'none', availability: 'available' }]
    }
    if (kind === 'withdrawn') source.withdrawn = true
    const absent = kind === 'history' || kind === 'batch-history' || kind === 'missing'
    const run = { ...makeRun('run-alice', 0, 'running', kind === 'legacy' ? [] : kind.startsWith('batch')
      ? [source.id, peer.id, source.id] : [source.id]), anchorMessageId: following.at(-1)!.id,
      publicTailSequenceAtStart: 14, inputSummary: source.body }
    controls.hiddenMessages = kind === 'history' || kind === 'batch-history' ? [source] : []
    controls.holdSourceRead = false; controls.failNextSourceRead = false; controls.wrongSourceOwner = false
    controls.executionReads = []
    update({ streamPaused: true, snapshot: { ...state.snapshot,
      messages: [...(absent ? [] : [source]), peer, ...following], agentRuns: [run],
      messageDeliveries: [], executionEvidence: evidence(run) } })
  },
  showSteerCase(kind: 'empty' | 'attachment' | 'idle' | 'other-member' | 'ready' | 'mixed' | 'incompatible' | 'not-ready' | 'unknown' | 'accepted' | 'mixed-receipt' | 'queued' | 'ended') {
    this.setScenario('stream'); halt();
    controls.steerReview = true
    const multiple = kind === 'mixed' || kind === 'mixed-receipt'
    const eligible = ['empty', 'attachment', 'ready', 'not-ready', 'other-member', 'accepted', 'mixed', 'mixed-receipt'].includes(kind)
    const emptyBody = kind === 'empty' || kind === 'attachment'
    const first = { ...makeRun('run-alice'), canSteer: eligible,
      steerUnavailableReason: eligible || kind === 'idle' || kind === 'ended' ? null
        : kind === 'unknown' ? 'input_outcome_unknown' : kind === 'not-ready' ? 'execution_not_ready' : 'version_incompatible' }
    if (kind === 'not-ready') first.status = 'queued'
    if (kind === 'ended') { first.status = 'succeeded'; first.endedAt = at(60) }
    const message = { ...makeMessage('steer-example', 4, '请采用这条更正。'), canWithdraw: kind === 'queued',
      addressedAgentIds: multiple ? [aid(0), aid(1), aid(2)] : [aid(0)] }
    const receipt = { ...delivery('steer-example-delivery', message.id, aid(0), first.id, 'settled'),
      requestedMode: 'steer', inputDeliveryStatus: kind === 'unknown' ? 'delivery_unknown' : 'accepted' }
    const deliveries: any[] = ['empty','attachment','idle','other-member','ready','not-ready'].includes(kind) ? [] : kind === 'queued'
      ? [delivery('steer-example-delivery', message.id, aid(0), null, 'waiting')]
      : [receipt]
    if (multiple) deliveries.push(delivery('pending-example', message.id, aid(1), null, 'waiting'),
      { ...delivery('unknown-example', message.id, aid(2), 'previous-run', 'failed'), requestedMode: 'steer', inputDeliveryStatus: 'delivery_unknown' })
    // Active threads read local storage on mount. Seed the same store as the editor.
    const draft = { ...state.draft, body: emptyBody ? '' : '采用这条更正。',
        attachments: kind === 'attachment' ? [{ id: crypto.randomUUID(), displayName: '补充说明.txt', kind: 'file',
          fileCount: null, mediaType: 'text/plain', byteSize: 128, previewKind: 'none', availability: 'available' }] : [],
        content: { version: 2, segments: emptyBody ? [] : [
        ...(multiple ? [0,1,2] : kind === 'other-member' ? [2] : []).map(index => ({ kind: 'atom', atom: { type: 'member', agentId: aid(index) } })),
        { kind: 'text', text: '采用这条更正。' }] } }
    saveLocalThreadComposerDraft(draft)
    update({ streamPaused: true, generation: state.generation + 1,
      snapshot: { ...state.snapshot, thread: { ...state.snapshot.thread, title: '插话与消息投递' },
        messages: [...state.snapshot.messages.slice(0, 2), ...(deliveries.length ? [message] : [])],
        agentRuns: kind === 'idle' ? [] : multiple ? [first, { ...makeRun('run-audrey', 1), canSteer: false, steerUnavailableReason: 'version_incompatible' }] : [first],
        messageDeliveries: deliveries },
      draft })
  },
  showReceiptCase(routes: Array<'steer' | 'steer-pending' | 'steer-sending' | 'running' | 'waiting' | 'unknown' | 'unknown-cancelled' | 'unknown-noncodex' | 'failed' | 'cancelled' | 'succeeded' | 'failed-before-run' | 'cancelled-before-run' | 'steer-failed' | 'steer-cancelled'>, completed = false) {
    this.setScenario('stream'); halt(); controls.steerReview = true
    const message = { ...makeMessage('receipt-example', 4,
      routes.map((_, index) => '@' + profiles[index].displayName).join(' ') + ' 请按这条补充继续处理。'),
      addressedAgentIds: routes.map((_, index) => aid(index)), canWithdraw: routes.every(route => route === 'waiting') }
    const runs: any[] = [], deliveries: any[] = []
    routes.forEach((route, index) => {
      const runId = `receipt-run-${index}`
      const steered = route === 'steer' || route === 'steer-failed' || route === 'steer-cancelled'
      const unknown = route.startsWith('unknown')
      const pendingSteer = route === 'steer-pending' || route === 'steer-sending'
      const noRun = route === 'waiting' || route.endsWith('-before-run')
      const status = route.startsWith('failed') || route === 'steer-failed' ? 'failed'
        : route.startsWith('cancelled') || route === 'steer-cancelled' || route === 'unknown-cancelled' ? 'cancelled'
        : completed || route === 'succeeded' ? 'succeeded' : route === 'steer-pending' ? 'queued' : 'running'
      if (!noRun && route !== 'unknown') runs.push({
        ...makeRun(runId, index, status,
          steered || pendingSteer ? ['history-user'] : [message.id]),
        ...(route === 'unknown-noncodex' ? { runtimeModel: { adapterKind: 'pi', modelId: null, reasoningEffort: null } } : {}),
        canSteer: !completed, steerUnavailableReason: null,
        executionEvidenceCount: 0, executionEvidenceChangeSequence: 0
      })
      deliveries.push({ ...delivery(`receipt-delivery-${index}`, message.id, aid(index), noRun ? null : runId,
        pendingSteer ? 'claimed' : route === 'waiting' ? 'waiting' : unknown || status === 'failed' ? 'failed' : status === 'cancelled' ? 'cancelled' : route === 'running' && !completed ? 'running' : 'settled'),
        requestedMode: steered || pendingSteer || unknown ? 'steer' : 'start',
        canReconcile: route === 'unknown-cancelled',
        ...(pendingSteer ? { dispatchPhase: route === 'steer-sending' ? 'attempting' : 'materialized' } : {}),
        inputDeliveryStatus: steered ? 'accepted' : unknown ? 'delivery_unknown' : null })
    })
    update({ streamPaused: true, generation: state.generation + 1,
      snapshot: { ...state.snapshot, messages: [...state.snapshot.messages.slice(0, 2), message],
        agentRuns: runs, messageDeliveries: deliveries, executionEvidence: [] },
      draft: { ...state.draft, body: '', attachments: [], content: { version: 2, segments: [] } }
    })
  },
  async answerQuestion(interaction: { id: string }) {
    update({ snapshot: { ...state.snapshot, nativeInteractions: state.snapshot.nativeInteractions.filter(
      (item: { id: string }) => item.id !== interaction.id
    ) } })
    return { status: 'sent' as const }
  },
  showStatusCase(kind: 'wait' | 'recovery' | 'configuration', waitReason = 'action_execution') {
    this.setScenario('stream'); halt()
    const source = makeMessage('status-input', 1, kind === 'wait' ? '请一起核对这份执行记录。'
      : kind === 'recovery' ? '请检查昨天提交的修订。' : '请检查配置并整理更新记录。')
    const runs = [makeRun('status-run', 0, kind === 'wait' ? 'waiting' : 'failed', [source.id])]
    const messages = [source], deliveries = []
    const run = runs[0]
    Object.assign(run, { inputSummary: source.body, executionEvidenceCount: 0, executionEvidenceChangeSequence: 0,
      failure: null, waitReason: kind === 'wait' ? waitReason : null })
    const nativeInteractions = []
    if (kind === 'wait') {
      source.addressedAgentIds = [aid(0), aid(1)]
      const second = makeRun('question-run', 1, 'running', [source.id])
      second.runtimeModel = { adapterKind: 'pi', modelId: null, reasoningEffort: null }
      runs.push(second)
      nativeInteractions.push({ id: 'pending-question', agentRunId: second.id, executionEpoch: second.executionEpoch,
        status: 'pending', createdAt: Date.now(), expiresAt: null, canSkip: true,
        questions: [{ id: 'question', kind: 'confirm', title: '继续核对历史记录吗？', description: null, options: [], placeholder: null, prefill: null, multiline: false }] })
    } else if (kind === 'recovery') {
      // Runtime loss settles with last_error_code=accepted_input_outcome_unknown.
      // Core exposes the fence and recorded evidence, not that code as a terminal reason.
      run.terminalReasonCode = null
      run.cancelRequestedAt = run.endedAt
      run.cancelReasonCode = 'accepted_input_outcome_unknown'
      run.executionEvidenceCount = 1
      run.executionEvidenceChangeSequence = 1
      const next = makeMessage('next-input', 2, '请先整理后续要点，等上一轮结束后处理。')
      messages.push(next)
      deliveries.push({ ...delivery('waiting-next', next.id, aid(0), null, 'waiting'), waitCondition: null })
    } else {
      run.terminalReasonCode = 'runtime_not_configured'
      const next = makeMessage('next-input', 2, '智能体已配置，继续整理更新记录。')
      const successor = makeRun('next-run', 0, 'running', [next.id])
      Object.assign(successor, { createdAt: at(65), startedAt: at(66), inputSummary: next.body })
      messages.push(next); runs.push(successor)
    }
    update({ streamPaused: true, generation: state.generation + 1, snapshot: { ...state.snapshot,
      thread: { ...state.snapshot.thread, title: '核对执行记录' }, messages, agentRuns: runs,
      messageDeliveries: deliveries, nativeInteractions, executionEvidence: kind === 'recovery' ? evidence(run).slice(0, 1) : [] } })
  },
  showSteerTimeline(olderSource = false, agentAuthor = false) {
    this.showSteerCase('accepted')
    const message = makeMessage('steer-example', 4, '采用这条更正。\n' + '保留 command 的现有交互和消息原文。\n'.repeat(80) + '正文末尾。', agentAuthor ? 1 : -1)
    message.attachments = [{ id: 'source-file', displayName: '补充说明.txt', kind: 'file', mediaType: 'text/plain', byteSize: 128, previewKind: 'none', availability: 'available' }]
    controls.hiddenMessages = olderSource ? [message] : []
    const base = evidence(makeRun('run-alice'))[1]
    const command = (id: string, sequence: number, active = false) => ({ ...base, id, sequence, occurredAt: at(35 + sequence),
      eventType: active ? 'activity.started' : 'activity.completed', phase: active ? 'started' : 'completed',
      payload: { item: { id, type: 'commandExecution', command: 'pwd', status: active ? 'inProgress' : 'completed', aggregatedOutput: '/workspace' } } })
    const input = { ...base, id: 'steer-marker', sequence: 3, eventType: 'agent_run.input', kind: 'step', phase: 'updated', occurredAt: at(38),
      revision: 1, changeSequence: 3, payload: { messageId: message.id, deliveryId: 'steer-delivery', preview: message.body.slice(0, 240),
        status: 'pending', sourceAvailable: true, createdAt: message.createdAt } }
    update({ snapshot: { ...state.snapshot, messages: [...state.snapshot.messages.filter((m: any) => m.id !== message.id), ...(olderSource ? [] : [message])],
      executionEvidence: [command('before-1', 1), command('before-2', 2, true), input, command('after-1', 4)],
      agentRuns: state.snapshot.agentRuns.map((r: any) => ({ ...r, executionEvidenceCount: 4, executionEvidenceChangeSequence: 4 })) } })
  },
  updateSteerTimeline(status: string) {
    update({ snapshot: { ...state.snapshot, executionEvidence: state.snapshot.executionEvidence.map((e: any) => e.id === 'steer-marker'
      ? { ...e, revision: e.revision + 1, changeSequence: state.version + 10, payload: { ...e.payload, status } }
      : e.id === 'before-2' ? { ...e, eventType: 'activity.completed', phase: 'completed', payload: { item: { ...e.payload.item, status: 'completed' } } } : e) } })
  },
  deleteSteerTimelineSource() {
    const id = 'steer-example'
    controls.hiddenMessages = controls.hiddenMessages.filter(message => message.id !== id)
    update({ snapshot: { ...state.snapshot, messages: state.snapshot.messages.filter((message: any) => message.id !== id) } })
    // The old execution page remains in memory until the normal cursor refresh.
    model.emitCoreEvent({ method: 'thread.messages.changed', params: {
      threadId: state.snapshot.thread.id, throughGlobalSequence: state.version, indexChanged: true, unavailableMessageIds: [id]
    } })
  },
  finishSteerRuns() {
    update({ streamPaused: true, snapshot: { ...state.snapshot, agentRuns: state.snapshot.agentRuns.map((run: any) =>
      ({ ...run, status: 'succeeded', endedAt: at(90), canSteer: false, steerUnavailableReason: null })) } })
  },
  async withdrawMessage(message: any) {
    update({ snapshot: { ...state.snapshot, messages: state.snapshot.messages.filter((m: any) => m.id !== message.id),
      messageDeliveries: state.snapshot.messageDeliveries.filter((d: any) => d.messageId !== message.id) } })
  },
  setHistoryModel(runtimeModel: any) {
    update({ streamPaused: true, snapshot: { ...state.snapshot,
      messages: state.snapshot.messages.map((message: any) => message.id === 'history-alice' ? { ...message, runtimeModel } : message)
    } })
  },
  setRunModel(runtimeModel: any) {
    update({ streamPaused: true, snapshot: { ...state.snapshot,
      agentRuns: state.snapshot.agentRuns.map((run: any) => run.id === 'run-alice' ? { ...run, runtimeModel } : run)
    } })
  },
  setRunCanContinue(canContinue: boolean) {
    update({ snapshot: { ...state.snapshot,
      agentRuns: state.snapshot.agentRuns.map((run: any) => run.id === 'run-alice' ? { ...run, canContinue } : run)
    } })
  },
  setMemberAvailability(membershipStatus: string, profilePresence: string) {
    update({ streamPaused: true, snapshot: { ...state.snapshot,
      members: state.snapshot.members.map((member: any) => member.agentId === aid(0) ? { ...member, membershipStatus, profilePresence } : member)
    } })
  },
  showStartupStatus(waitReason: 'runtime_initializing' | null, preserveEvidence = false, status?: 'queued' | 'running') {
    update({ streamPaused: true, snapshot: { ...state.snapshot,
      agentRuns: state.snapshot.agentRuns.map((run: any) => run.id === 'run-alice' ? { ...run, waitReason,
        ...(status ? { status } : {}), executionEvidenceCount: preserveEvidence ? run.executionEvidenceCount : 0 } : run),
      executionEvidence: preserveEvidence ? state.snapshot.executionEvidence
        : state.snapshot.executionEvidence.filter((item: any) => item.agentRunId !== 'run-alice')
    } })
  },
  showNarration(text: string) {
    const evidence = state.snapshot.executionEvidence.map((item: any) => item.id === 'e-run-alice-3'
      ? { ...item, revision: (item.revision || 0) + 1, payload: { ...item.payload, delta: text } } : item)
    update({ streamPaused: true, snapshot: { ...state.snapshot, executionEvidence: evidence } })
  },
  setStage(stage: number) { halt(); streams.clear(); update({ streamPaused: false, stage: Math.max(0, Math.min(scenarios[state.scenario].steps.length - 1, stage)) }); refresh() },
  setScenario(scenario: string) {
    if (!scenarios[scenario]) return
    controls.persistServer = false; controls.holdDispatch = false; controls.holdContinuationProjection = false; controls.holdEntrySnapshot = false
    sessionStorage.removeItem(persistenceKey)
    halt(); timers.forEach(clearTimeout); timers.clear(); streams.clear(); extraMessages = []; extraRuns = []; extraDeliveries = []; stopped.clear(); retries.clear(); liveSequence = 100; stopTrigger = null
    update({ scenario, stage: ['followup','stream','same_member'].includes(scenario) ? 0 : 1, streamPaused: false, stopId: null, generation: state.generation + 1, note: '' }); refresh()
  },
  reset() { this.setScenario(state.scenario); this.setStage(0) },
  play() {
    if (state.playing) { halt(); update({ streamPaused: true }); return }
    if (state.stage === scenarios[state.scenario].steps.length - 1) this.setStage(0)
    update({ playing: true, streamPaused: false })
    const step = () => {
      if (!state.playing) return
      if (state.stage >= scenarios[state.scenario].steps.length - 1) { update({ playing: false }); return }
      streams.clear(); update({ stage: state.stage + 1 }); refresh(); playTimer = setTimeout(step, 6500)
    }
    playTimer = setTimeout(step, 6500)
  },
  requestStop(id: string | null, trigger?: HTMLElement) {
    if (id && !state.snapshot.agentRuns.some((r: any) => r.id === id && ['running','waiting'].includes(r.status))) return
    if (id) { halt(); stopTrigger = trigger ?? null }
    update({ stopId: id })
  },
  restoreStopFocus() { if (stopTrigger?.isConnected) stopTrigger.focus() },
  stop(id: string, cancelReasonCode = 'user_requested_agent_run_stop') {
    const source = state.snapshot.agentRuns.find((r: any) => r.id === id && ['running','waiting'].includes(r.status))
    if (!source) { update({ stopId: null }); return }
    halt(); stopped.set(id, { run: { ...source, status: 'cancelled', canContinue: source.inputMessageIds.length > 0,
      endedAt: new Date().toISOString(), cancelReasonCode, cancelRequestedAt: new Date().toISOString() },
      publishedIds: state.snapshot.messages.filter((m: any) => m.sourceAgentRunId === id).map((m: any) => m.id) })
    refresh()
  },
  retry(id: string) {
    const source = state.snapshot.agentRuns.find((r: any) => r.id === id)
    if (!source?.canContinue) return null
    halt()
    const runId = `retry-run-${++serial}`
    const deliveryIds = source.inputMessageIds.map((messageId:string, index:number) => {
      const existing=extraDeliveries.find(d => d.messageId===messageId && d.recipientAgentId===source.agentId && d.status==='waiting')
      if (existing) return existing.id
      const id = `retry-delivery-${serial}-${index}`
      extraDeliveries.push({ ...delivery(id, messageId, source.agentId, null),
        waitCondition: null,
        messageSequence: state.snapshot.messages.find((m:any) => m.id === messageId)?.sequence,
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() })
      return id
    })
    if (retries.get(id)?.status !== 'pending') {
      retries.set(id, { status: 'pending', runId, deliveryIds })
      scheduleRetry(source, runId, deliveryIds)
    }
    refresh()
    return deliveryIds
  },
  failRun(id: string) {
    extraRuns = extraRuns.map(r => r.id === id ? { ...r, status: 'failed', canContinue: r.inputMessageIds.length > 0, endedAt: new Date().toISOString(),
      failure: networkFailure } : r)
    refresh()
  },
  async send(draft: any, deliveryMode?: string) {
    if (controls.steerReview) {
      liveSequence = Math.max(liveSequence, ...state.snapshot.messages.map((message: any) => message.sequence))
      const atoms = draft.content.segments.flatMap((s: any) => s.kind === 'atom' && s.atom.type === 'member' ? [s.atom.agentId] : [])
      const recipients = [...new Set<string>(atoms.length ? atoms : [aid(0)])]
      const message = { ...makeMessage(`steer-local-${++serial}`, ++liveSequence, draft.body || (draft.quotes.length ? '' : '请查看附件。')),
        content: draft.content.segments, attachments: draft.attachments, quotes: draft.quotes, addressedAgentIds: recipients, canWithdraw: true }
      const deliveries = recipients.map(agentId => {
        const run = state.snapshot.agentRuns.find((r: any) => r.agentId === agentId && ['running', 'waiting'].includes(r.status))
        const steer = run?.canSteer && deliveryMode === 'steer'
        return { ...delivery(`${message.id}-${agentId}`, message.id, agentId, steer ? run.id : null, steer ? 'settled' : 'waiting'),
          requestedMode: steer ? 'steer' : 'start', inputDeliveryStatus: steer ? 'accepted' : null }
      })
      update({ snapshot: { ...state.snapshot, messages: [...state.snapshot.messages, message], messageDeliveries: [...state.snapshot.messageDeliveries, ...deliveries] } })
      return { threadTurnId: null, agentRunIds: [], deliveryIds: deliveries.map(d => d.id), addressedAgentIds: recipients }
    }
    const recipients = profiles.filter(p => draft.body.includes(`@${p.displayName}`)).map(p => p.agentId)
    if (!recipients.length) recipients.push(aid(0))
    localSend(draft.body || '请查看附件。', recipients, draft)
    return { threadTurnId: null, agentRunIds: [], deliveryIds: extraDeliveries.slice(-recipients.length).map(d => d.id), addressedAgentIds: recipients }
  },
  rename(title: string) { update({ snapshot: { ...state.snapshot, thread: { ...state.snapshot.thread, title } } }) },
  async changeLead(agentId: string) { update({ snapshot: { ...state.snapshot, thread: { ...state.snapshot.thread, defaultLeadAgentId: agentId }, members: state.snapshot.members.map((m: any) => ({ ...m, isDefaultLead: m.agentId === agentId })) } }) },
  fileApi: new URLSearchParams(location.search).has('projectFiles') ? { ...backing.fileApi, projectFiles } : backing.fileApi,
  client: { ...backing.client,
    onEvent(listener: (event: any) => void) {
      coreEventListeners.add(listener)
      const unsubscribe = backing.client.onEvent(listener)
      return () => { coreEventListeners.delete(listener); unsubscribe() }
    },
    memberAvatars: { ...backing.client.memberAvatars, async read(avatarRef: string, rendition: any) {
      if (avatarRef !== exportAvatarRef) return backing.client.memberAvatars.read(avatarRef, rendition)
      const canvas = document.createElement('canvas'); canvas.width = 400; canvas.height = 200
      const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#c223a7'; ctx.fillRect(0, 0, 400, 200)
      ctx.fillStyle = '#e5a01b'; ctx.fillRect(150, 50, 100, 100)
      const blob = await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), 'image/png'))
      const crop = { centerX: .5, centerY: .5, size: .5 }
      return { mediaType: 'image/png', bytes: new Uint8Array(await blob.arrayBuffer()), width: 400, height: 200, crop, displayCrop: crop }
    } },
    composerAttachments: { ...backing.client.composerAttachments,
      async prepare(threadId: string, revision: number, file: File) {
        controls.preparedFiles.push(file.name)
        if (pendingFixture) return { id: crypto.randomUUID(), displayName: file.name, kind: 'file', mediaType: file.type,
          byteSize: file.size, fileCount: null, previewKind: 'none', availability: 'available' }
        return backing.client.composerAttachments.prepare(threadId, revision, file)
      },
      async preview(locator: any) {
      if (locator.attachmentRefId === 'export-missing') return { availability: 'missing', preview: null }
      if (locator.attachmentRefId === 'export-image' || locator.attachmentRefId === 'export-image-pending') {
        while (locator.attachmentRefId === 'export-image-pending' && controls.holdExportImage) await new Promise(resolve => setTimeout(resolve, 20))
        const canvas = document.createElement('canvas'); canvas.width = 160; canvas.height = 100
        const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#a2c6ad'; ctx.fillRect(0, 0, 160, 100); ctx.fillStyle = '#173b25'; ctx.fillText('Embedded original', 12, 48)
        const blob = await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), 'image/png'))
        return { availability: 'available', preview: { blob } }
      }
      return backing.client.composerAttachments.preview(locator)
    } },
    onInvalidated: (listener: (change?: import('@contracts').ThreadReadInvalidation) => void) => { invalidationListeners.add(listener); return () => invalidationListeners.delete(listener) },
    request: async (method: string, input: any = {}): Promise<any> => {
      if (method === 'preferences.tasks.get') return { enabled: true, headsUpAfterSequence: 0, observedThroughChangeSequence: 0 }
      if (pendingFixture) {
        pendingRequests.push({ method, input })
        if (method === 'threads.open') return { thread: { ...state.snapshot.thread, activationState: 'pending' }, members: state.snapshot.members.slice(0, 1) }
        if (method === 'threads.create' && input.pendingThreadId) {
          if (input.workspaceOnly && controls.projectWriteGate) await controls.projectWriteGate
          if (input.workspaceOnly && controls.failNextProjectWrite) {
            const cause = controls.failNextProjectWrite
            controls.failNextProjectWrite = false
            if (cause === 'inaccessible') throw new Error('workspace directory does not exist')
            return { status: 'rejected', code: 'camp.pending_changed', payload: {} }
          }
          return { status: 'applied', payload: { version: input.expectedVersion + 1,
            projectPath: input.workspace?.projectPath ?? '' } }
        }
        if (method === 'thread.messages.send') return model.send(input.draft, input.deliveryMode)
      }
      if (method === 'threads.pendingDraft.setPresence') {
        return { threadId: input.threadId, present: input.present }
      }
      if (method === 'messageQuotes.capture') return {
        version: 1, quoteId: crypto.randomUUID(), text: input.selection.text, format: 'plain_text', capturedAt: new Date().toISOString()
      }
      if (method === 'thread.messages.find') {
        const matches: any[] = []
        for (const message of [...controls.hiddenMessages, ...state.snapshot.messages]) {
          for (let start = message.body.indexOf(input.query); start >= 0; start = message.body.indexOf(input.query, start + input.query.length)) {
            matches.push({ messageId: message.id, messageSequence: message.sequence, occurrenceIndex: 0,
              startOffset: start, endOffset: start + input.query.length })
          }
        }
        const selectedMatchIndex = matches.length ? Math.min(input.selectedMatchIndex ?? 0, matches.length - 1) : null
        return { schemaVersion: 1, throughGlobalSequence: state.version, threadId: input.threadId, query: input.query,
          totalMatchCount: matches.length, selectedMatchIndex, match: selectedMatchIndex === null ? null : matches[selectedMatchIndex] }
      }
      if (method === 'agentRunImages.read' && input.imageId === 'legacy-image') {
        const canvas = document.createElement('canvas'); canvas.width = 80; canvas.height = 40
        const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#23794b'; ctx.fillRect(0, 0, 80, 40)
        return { mediaType: 'image/png', data: canvas.toDataURL('image/png').split(',')[1] }
      }
      if (method === 'threads.open' || method === 'thread.messages.page') {
        controls.exportReads.push({ method, ...input })
        const all = controls.exportHistory ?? state.snapshot.messages
        const rows = method === 'threads.open' ? all.slice(-20) : all.filter((message: any) => message.sequence < input.beforeSequence).slice(-input.limit)
        const hasMore = all.some((message: any) => message.sequence < rows[0]?.sequence)
        const messages = structuredClone(rows)
        const result = method === 'threads.open' ? { ...state.snapshot, schemaVersion: 9, throughGlobalSequence: state.version,
          thread: { ...state.snapshot.thread, id: input.threadId, title: input.threadId === state.snapshot.thread.id ? state.snapshot.thread.title : '其他会话' }, messages,
          agentRunImages: controls.exportImageGroups,
          coverage: { messages: { hasEarlier: hasMore, complete: !hasMore, loadedCount: rows.length, totalCount: all.length,
            oldestLoadedSequence: rows[0]?.sequence ?? null, newestLoadedSequence: rows.at(-1)?.sequence ?? null } } }
          : { schemaVersion: 1, threadId: input.threadId, throughGlobalSequence: input.throughGlobalSequence,
            requestedBeforeSequence: input.beforeSequence, messages, hasMore, nextBeforeSequence: hasMore ? rows[0].sequence : null }
        const fail = method === 'thread.messages.page' && controls.failNextExportPage
        if (fail) controls.failNextExportPage = false
        if (controls.exportReadGate) await controls.exportReadGate
        if (controls.exportReadDelay) await new Promise(resolve => setTimeout(resolve, controls.exportReadDelay))
        if (fail) throw new Error('Simulated export read failure')
        return result
      }
      if (['agentRunExecution.page', 'agentRunExecution.changes', 'agentRunEvidence.getContent', 'thread.messages.around', 'thread.messages.replies'].includes(method))
        controls.executionReads.push({ method, ...input })
      if (method === 'members.list') return profiles
      if (method === 'agentRunExecution.page' || method === 'agentRunExecution.changes') {
        if (method === 'agentRunExecution.page' && controls.failNextExecutionPage) {
          controls.failNextExecutionPage = false
          throw new Error('Simulated transient execution read failure')
        }
        const all = state.snapshot.executionEvidence.filter((e: any) => e.agentRunId === input.agentRunId)
        const blocks = all.map((e: any) => ({ key: e.id, kind: e.kind === 'command' ? 'toolGroup' : 'item',
          sequence: e.sequence, lastSequence: e.sequence, changeSequence: state.version, toolCount: e.kind === 'command' ? 1 : 0,
          counts: { completed: 0, failed: 0, stopped: 0, recorded: 0, running: e.kind === 'command' ? 1 : 0, waiting: 0 },
          evidence: [structuredClone(e)] }))
        const common = { schemaVersion: 3, threadId: state.snapshot.thread.id, agentRunId: input.agentRunId,
          throughSequence: all.at(-1)?.sequence ?? 0, throughChangeSequence: state.version }
        if (method === 'agentRunExecution.changes') {
          const response = { ...common,
          requestedAfterChangeSequence: input.afterChangeSequence, nextAfterChangeSequence: state.version,
          blocks: blocks.slice(-1), refreshedBlocks: [], hasMore: false }
          while (controls.holdExecutionChanges) await new Promise(resolve => setTimeout(resolve, 20))
          return response
        }
        const before = input.beforeSequence ?? null
        const eligible = blocks.filter((b: any) => before === null || b.sequence < before)
        const page = eligible.slice(-(input.limit ?? 24)), hasMore = eligible.length > page.length
        const response = { ...common, requestedBeforeSequence: before, blocks: page, hasMore,
          nextBeforeSequence: hasMore ? page[0].sequence : null }
        while (controls.holdExecutionPage) await new Promise(resolve => setTimeout(resolve, 20))
        return response
      }
      if (method === 'agentRuns.continue') {
        controls.continueAttempts.push(structuredClone(input))
        while (controls.holdContinue) await new Promise(resolve => setTimeout(resolve, 20))
        if (controls.receipts.has(input.commandId)) return controls.receipts.get(input.commandId)
        if (controls.continuationMode === 'reject') return { commandId: input.commandId, status: 'rejected', payload: {} }
        const result = { commandId: input.commandId, status: 'applied', payload: { threadId: state.snapshot.thread.id, agentRunId:input.command?.agentRunId, deliveryIds: model.retry(input.command?.agentRunId) } }
        controls.receipts.set(input.commandId, result)
        if (controls.continuationMode === 'response-lost') throw new Error('Simulated lost receipt')
        return result
      }
      if (method === 'thread.messages.replies') {
        const all = [...controls.hiddenMessages,...state.snapshot.messages]
        const byId = new Map(all.map((m:any)=>[m.id,m]))
        const root = (id:string): string => { const seen=new Set<string>(); let m:any=byId.get(id); while(m?.replyToThreadMessageId && !seen.has(m.id) && byId.has(m.replyToThreadMessageId)) { seen.add(m.id); m=byId.get(m.replyToThreadMessageId) } return m?.id ?? id }
        const rootId = root(input.messageId)
        const chain = all.filter((m:any)=>root(m.id)===rootId).sort((a:any,b:any)=>a.sequence-b.sequence)
        const candidates = chain.filter((m:any)=>input.before ? m.sequence<input.sequence : m.sequence>(input.sequence??0))
        const page = input.before ? candidates.slice(-(input.limit??50)) : candidates.slice(0,input.limit??50)
        return { schemaVersion:1,threadId:state.snapshot.thread.id,messageId:input.messageId,rootMessageId:rootId,
          throughGlobalSequence:state.version,sourceAvailable:byId.has(input.messageId),replyCount:Math.max(0,chain.length-1),
          hasEarlier:!!page.length && chain[0].sequence<page[0].sequence,
          hasLater:!!page.length && chain.at(-1).sequence>page.at(-1).sequence,messages:structuredClone(page),
          runAnchorMessageIds:(input.runAnchorMessageIds??[]).filter((id:string)=>root(id)===rootId) }
      }
      if (method === 'thread.messages.anchors') {
        const items = state.snapshot.messages.filter((m: any) => m.authorType === 'user').map((m: any) => ({
          messageId: m.id, sequence: m.sequence, title: m.body.replace(/\s+/g, ' ').slice(0, 80), messageVersion: m.version }))
        return { schemaVersion: 1, throughGlobalSequence: state.version, threadId: state.snapshot.thread.id, totalCount: items.length, items }
      }
      if (method === 'thread.messages.anchorPreview') return { schemaVersion: 1, threadId: state.snapshot.thread.id, messageId: input.messageId, throughGlobalSequence: state.version, sourceAvailable: true, firstReply: null }
      if (method === 'threads.members.fast.set') return { status: 'applied', payload: {} }
      if (method === 'thread.messages.around') {
        if (controls.failNextSourceRead) { controls.failNextSourceRead = false; throw new Error('Simulated source read failure') }
        const response = { schemaVersion: 1, threadId: controls.wrongSourceOwner ? 'wrong-thread' : state.snapshot.thread.id,
          anchorMessageId: input.messageId, throughGlobalSequence: state.version,
          sourceAvailable: [...state.snapshot.messages, ...controls.hiddenMessages].some((message: any) => message.id === input.messageId),
          messages: structuredClone([...state.snapshot.messages, ...controls.hiddenMessages]), hasEarlier: false, hasLater: false }
        while (controls.holdSourceRead) await new Promise(resolve => setTimeout(resolve, 20))
        return response
      }
      if (method === 'agentRunEvidence.getContent') {
        const e = state.snapshot.executionEvidence.find((x: any) => x.id === input.evidenceId)
        return { payload: e?.payload || {}, canonical: e?.canonical || null }
      }
      if (method === 'agentRunEvidence.list') {
        const es = state.snapshot.executionEvidence.filter((e: any) => e.agentRunId === input.agentRunId)
        return { schemaVersion: 1, agentRunId: input.agentRunId, evidence: es, hasMore: false, throughSequence: es.length, nextAfterSequence: es.length }
      }
      return backing.client.request(method as never, input)
    }
  }
}
function scheduleRetry(source: any, runId: string, deliveryIds: string[]) {
  const start = () => {
    if (controls.holdDispatch) { later(start, 100); return }
    const agentIndex = profiles.findIndex(p => p.agentId === source.agentId)
    const run = makeRun(runId, agentIndex, 'running', [...source.inputMessageIds])
    const now = new Date().toISOString()
    Object.assign(run, { inputSummary: source.inputSummary, anchorMessageId: source.anchorMessageId,
      publicTailSequenceAtStart: Math.max(0, ...state.snapshot.messages.map((m: any) => m.sequence)), createdAt: now, startedAt: now, updatedAt: now })
    extraRuns.push(run)
    extraDeliveries = extraDeliveries.map(d => deliveryIds.includes(d.id) ? { ...d, status: 'running', targetAgentRunId: runId } : d)
    retries.set(source.id, { status: 'started', runId, deliveryIds }); refresh()
    later(() => {
      if (stopped.has(runId) || extraRuns.find(r => r.id === runId)?.status !== 'running') return
      const endedAt = new Date().toISOString()
      extraMessages.push({ ...makeMessage(`${runId}-reply`, ++liveSequence,
        '已继续检查刚才的请求。占位跟随最新消息，原有回复和复制、回复按钮的显示规则都保留。', agentIndex, runId), createdAt: endedAt })
      extraRuns = extraRuns.map(r => r.id === runId ? { ...r, status: 'succeeded', updatedAt: endedAt, endedAt } : r)
      extraDeliveries = extraDeliveries.map(d => deliveryIds.includes(d.id) ? { ...d, status: 'succeeded', endedAt } : d)
      refresh()
    }, 3500)
  }
  later(start, 1100)
}

const savedServer = sessionStorage.getItem(persistenceKey)
if (savedServer) {
  const saved = JSON.parse(savedServer)
  Object.assign(state, { scenario: saved.scenario, stage: saved.stage })
  serial = saved.serial; extraMessages = saved.extraMessages; extraRuns = saved.extraRuns; extraDeliveries = saved.extraDeliveries
  for (const [sourceId, record] of saved.retries) retries.set(sourceId, record)
  for (const [sourceId, record] of saved.stopped ?? []) stopped.set(sourceId, record)
  controls.persistServer = true; controls.holdDispatch = saved.holdDispatch
}
refresh()
for (const [sourceId, record] of retries) if (record.status === 'pending')
  scheduleRetry(state.snapshot.agentRuns.find((r: any) => r.id === sourceId), record.runId, record.deliveryIds)
const streamingTimer = setInterval(streamTick, 90)
addEventListener('pagehide', () => clearInterval(streamingTimer), { once: true })
document.addEventListener('visibilitychange', () => { if (document.hidden && state.playing) halt() })
// Opt-in native IME acceptance: real production editor, bounded public history,
// and Run-local events, with no Host, Core, model or user's daily data.
const historyScale = Number(new URLSearchParams(location.search).get('historyScale'))
if (Number.isInteger(historyScale) && historyScale >= 20 && historyScale <= 1000) {
  model.showReplyCase(true, true, false, true, historyScale)
  model.showNarration('持续执行与中文组合输入检查')
  const record = (value: any) => console.log('ROVAI_NATIVE_IME ' + JSON.stringify({ at: performance.now(), ...value }))
  let nativeRound = 0
  let calibrationPending = new URLSearchParams(location.search).has('imeTiming')
  if (calibrationPending) {
    new PerformanceObserver(list => list.getEntries().filter(entry => entry.name === 'keydown').forEach(entry =>
      record({ type:'eventTiming', start:entry.startTime, duration:entry.duration,
        processingStart:(entry as any).processingStart, processingEnd:(entry as any).processingEnd })))
      .observe({ type:'event', durationThreshold:16 } as any)
    requestAnimationFrame(() => record({ type:'environment', width:innerWidth, height:innerHeight,
      devicePixelRatio, userAgent:navigator.userAgent, messageCount:historyScale, eventIntervalMs:32 }))
  }
  for (const name of ['compositionstart', 'compositionupdate', 'compositionend', 'beforeinput', 'input', 'keydown']) {
    document.addEventListener(name, (event: any) => {
      if (!(event.target instanceof Element) || !event.target.closest('[contenteditable="true"]')) return
      if (name === 'keydown' && event.code === 'KeyA' && event.metaKey) nativeRound++
      record({ type: name, start:event.timeStamp, round:nativeRound, data: event.data, key: event.key, code:event.code,
        metaKey:event.metaKey,ctrlKey:event.ctrlKey,altKey:event.altKey,inputType: event.inputType,
        isComposing: event.isComposing, text: event.target.closest('[contenteditable="true"]').textContent })
      if (name === 'keydown' && calibrationPending && event.code === 'KeyA' && !event.metaKey) {
        calibrationPending = false
        record({ type:'calibration', start:event.timeStamp, busyMs:65 })
        const until = performance.now() + 65
        while (performance.now() < until) { /* Isolated, once-only endpoint calibration, excluded from samples. */ }
      }
    }, true)
  }
  let lastMessageId = state.snapshot.messages.at(-1)?.id
  model.subscribe(() => {
    const last = state.snapshot.messages.at(-1)
    if (last?.id === lastMessageId) return
    lastMessageId = last?.id
    record({ type: 'published', body: last?.body, authorType: last?.authorType })
  })
  let revision = 10_000
  const nativeStream = setInterval(() => model.emitCoreEvent({ method: 'agent.text.block', params: {
    threadId: state.snapshot.thread.id, agentRunId: 'run-alice', executionEpoch: 1,
    evidenceId: 'native-tail', sequence: 10_000, changeSequence: ++revision, revision,
    payload: { blockId: 'native-tail', status: 'streaming', text: `持续执行与中文组合输入检查 ${revision}` }
  } }), 32)
  addEventListener('pagehide', () => clearInterval(nativeStream), { once: true })
}

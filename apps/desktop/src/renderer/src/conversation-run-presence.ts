import type { AgentRunView, MessageDeliveryView, ThreadMessageView } from '@contracts'
import { agentRunIsStarting, agentRunStatus, buildLiveExecutionProgress, type ActivityIconKind, type LiveRuntimeEvent } from './ui-model'
import { uiAttribute } from './interface-language'
import { executionStepToolDescription, localizedExecutionStepTitle } from './execution-step-language'
import type { ThreadConversationTimelineItem } from './ThreadWorkspace'

export interface ConversationRunPresenceSlot {
  run: AgentRunView
  continuation: boolean
}

export function isUserInterruptedRun(run: AgentRunView): boolean {
  return run.status === 'cancelled' && run.cancelReasonCode === 'user_requested_agent_run_stop'
}

/** Core cancelled this Run after an input was deleted, and all its claimed inputs are now deleted. */
export function isDeletedInputRun(run: AgentRunView): boolean {
  const inputs = run.inputMessageIds ?? []
  return run.status === 'cancelled' && run.cancelReasonCode === 'message_input_deleted'
    && inputs.length > 0 && inputs.every(id => run.inputPreviews?.[id]?.deleted === true)
}

/** An incomplete delivery window can omit a binding even when its message is visible. */
export function steeredRunIds(
  deliveries: readonly Pick<MessageDeliveryView, 'requestedMode' | 'targetAgentRunId' | 'messageId'>[],
  visibleMessageById: ReadonlyMap<string, Pick<ThreadMessageView, 'withdrawn'>>,
  deliveriesComplete: boolean
): ReadonlySet<string> | null {
  if (!deliveriesComplete) return null
  const ids = new Set<string>()
  for (const delivery of deliveries) {
    if (delivery.requestedMode !== 'steer' || !delivery.targetAgentRunId) continue
    const message = visibleMessageById.get(delivery.messageId)
    if (message && !message.withdrawn) ids.add(delivery.targetAgentRunId)
  }
  return ids
}

export function activeRunAgentIdsForInput(
  runs: readonly Pick<AgentRunView, 'agentId' | 'invocationKind' | 'status' | 'inputMessageIds'>[],
  messageId: string
): string[] {
  const ids = new Set<string>()
  for (const run of runs) {
    if (run.invocationKind !== 'single_chat'
      && (run.status === 'queued' || run.status === 'running' || run.status === 'waiting')
      && run.inputMessageIds?.includes(messageId)) {
      ids.add(run.agentId)
    }
  }
  return [...ids]
}

/** Keep public activity, the latest unresolved stop/failure, and input rejections at their source. */
function eligibleConversationRuns(
  runs: readonly AgentRunView[],
  continuedRunIds?: ReadonlySet<string>,
  runsWithVisibleSteer?: ReadonlySet<string> | null
): AgentRunView[] {
  const publicRuns = runs.filter(run => run.invocationKind !== 'single_chat')
  const latestByAgent = new Map<string, AgentRunView>()
  for (const run of publicRuns) {
    const previous = latestByAgent.get(run.agentId)
    if (!previous || run.createdAt > previous.createdAt
      || run.createdAt === previous.createdAt && run.id > previous.id) latestByAgent.set(run.agentId, run)
  }
  return publicRuns.filter(run => run.status === 'running' || agentRunIsStarting(run)
    || run.status === 'waiting' && run.startedAt !== null
    || (run.status === 'failed' && run.invocationKind === 'batch' || run.status === 'cancelled')
      && (run.failure?.code === 'context_payload_too_large' || latestByAgent.get(run.agentId)?.id === run.id)
      && !run.hasAcceptedContinuation && !continuedRunIds?.has(run.id)
      && !(isDeletedInputRun(run) && runsWithVisibleSteer != null && !runsWithVisibleSteer.has(run.id)))
}

export interface RunPresencePreview {
  kind: 'narration' | 'command' | 'status' | 'error'
  usesToolDescription?: boolean
  text: string
  label?: string
  iconKind?: ActivityIconKind
}

export type ConversationPresenceTimelineItem = ThreadConversationTimelineItem | {
  kind: 'run_presence'
  id: string
  createdAt: string
  slot: ConversationRunPresenceSlot
}

function outputRunId(item: ThreadConversationTimelineItem | undefined): string | null {
  if (item?.kind === 'camp_message') return !item.message.withdrawn && item.message.authorType === 'agent'
    ? item.message.sourceAgentRunId : null
  if (item?.kind === 'run_artifacts') return item.run.id
  if (item?.kind === 'run_file_changes') return item.changes.agentRunId
  if (item?.kind === 'run_images') return item.images.agentRunId
  if (item?.kind === 'member_joined') return item.receipt.sourceAgentRunId ?? null
  return null
}

const presenceRowId = (runId: string): string => 'run-presence:' + runId

function presenceRow(run: AgentRunView, continuation: boolean): ConversationPresenceTimelineItem {
  return { kind: 'run_presence', id: presenceRowId(run.id), createdAt: run.startedAt ?? run.createdAt,
    slot: { run, continuation } }
}

/** Normalize UTC offsets but retain the fractional seconds that Date truncates. */
function runOrderTime(time: string | null | undefined): string | null {
  if (!time) return null
  const millis = Date.parse(time)
  if (!Number.isFinite(millis)) return null
  const subMillis = time.match(/\.\d{3}(\d{1,6})/)?.[1] ?? ''
  return new Date(millis).toISOString().slice(0, -1) + subMillis.padEnd(6, '0')
}

/** Place transient rows and choose one timeline row for each visible failure or stop. */
export function conversationRunPresenceTimeline(
  timeline: readonly ThreadConversationTimelineItem[],
  runs: readonly AgentRunView[],
  snapshotReady = true,
  continuedRunIds?: ReadonlySet<string>,
  steerInputByRun?: ReadonlyMap<string, ThreadMessageView>,
  runsWithVisibleSteer?: ReadonlySet<string> | null
): { items: ConversationPresenceTimelineItem[]; resultRowByRunId: ReadonlyMap<string, string> } {
  const messages: ThreadMessageView[] = []
  const resultRowByRunId = new Map<string, string>()
  for (const item of timeline) {
    if (item.kind === 'camp_message') {
      messages.push(item.message)
      if (item.interruptedRun && !item.message.withdrawn) resultRowByRunId.set(item.interruptedRun.id, item.id)
    } else if (item.kind === 'run_artifacts' && isUserInterruptedRun(item.run)) {
      resultRowByRunId.set(item.run.id, item.id)
    }
  }
  const runsAtIndex = new Map<number, AgentRunView[]>()
  for (const run of eligibleConversationRuns(runs, continuedRunIds, runsWithVisibleSteer)) {
    if (run.status === 'failed' || run.status === 'cancelled') {
      // Reserve retained results even while the cached entry defers rendering their rows.
      resultRowByRunId.set(run.id, presenceRowId(run.id))
      if (!snapshotReady) continue
    }
    const ownMessage = messages.filter(message => !message.withdrawn && message.authorType === 'agent'
      && message.sourceAgentRunId === run.id && !message.id.startsWith('optimistic:'))
      .reduce<ThreadMessageView | null>((last, message) => !last || message.sequence > last.sequence ? message : last, null)
    const inputAnchor = messages.find(message => message.id === run.anchorMessageId)
    const startSequence = run.publicTailSequenceAtStart
    // The last claimed input may precede another Run's reply. Pin to Core's
    // frozen public tail at claim time, independent of paging or wall clocks.
    // Legacy projections retain their input/time fallback, never today's tail.
    const startAnchor = startSequence != null
      ? messages.filter(message => !message.id.startsWith('optimistic:') && message.sequence <= startSequence)
        .reduce<ThreadMessageView | null>((last, message) => !last || message.sequence > last.sequence ? message : last, null)
      : inputAnchor ?? (run.anchorMessageId ? null : messages.filter(message => !message.id.startsWith('optimistic:')
      && message.createdAt <= (run.startedAt ?? run.createdAt))
      .reduce<ThreadMessageView | null>((last, message) => !last || message.sequence > last.sequence ? message : last, null))
    const previousAnchor = ownMessage ?? startAnchor
    const steerAnchor = steerInputByRun?.get(run.id)
    const anchor = steerAnchor && (!previousAnchor || steerAnchor.sequence > previousAnchor.sequence)
      ? steerAnchor : previousAnchor
    let index = anchor ? timeline.findIndex(item => item.kind === 'camp_message' && item.id === anchor.id) : -1
    // A terminal silent Run may instead have a standalone artifact group.
    if (!ownMessage && (run.status === 'failed' || run.status === 'cancelled')) {
      const artifactIndex = timeline.findLastIndex(item => item.kind !== 'camp_message' && outputRunId(item) === run.id)
      if (artifactIndex >= 0) index = artifactIndex
    }
    // Every message's output group is atomic, including an earlier Run's reply
    // used as the start anchor. Continuation identity is still checked below.
    const anchorRunId = outputRunId(timeline[index])
    if (anchorRunId) {
      while (index + 1 < timeline.length && timeline[index + 1].kind !== 'camp_message'
        && outputRunId(timeline[index + 1]) === anchorRunId) index += 1
    }
    const group = runsAtIndex.get(index)
    if (group) group.push(run)
    else runsAtIndex.set(index, [run])
  }

  const result: ConversationPresenceTimelineItem[] = []
  const pending: { time: string; runId: string; rows: ConversationPresenceTimelineItem[] }[] = []
  const flush = (): void => {
    if (!pending.length) return
    // On a tie, public events share an empty tie key, followed by Run outputs and new starts.
    pending.sort((a, b) => a.time.localeCompare(b.time)
      || Number(a.rows[0].kind === 'run_presence') - Number(b.rows[0].kind === 'run_presence')
      || a.runId.localeCompare(b.runId))
    for (const block of pending) result.push(...block.rows)
    pending.length = 0
  }
  const place = (rows: ConversationPresenceTimelineItem[], at?: string | null, runId = ''): void => {
    const time = runOrderTime(at)
    if (time) pending.push({ time, runId, rows })
    else {
      // Public messages, their attached output and undated items keep their original positions.
      flush()
      result.push(...rows)
    }
  }
  for (let index = -1; index < timeline.length; index++) {
    const item = timeline[index]
    const ownerId = outputRunId(item)
    const anchored = runsAtIndex.get(index) ?? []
    if (item) {
      const rows: ConversationPresenceTimelineItem[] = [item]
      const owner = anchored.find(run => run.id === ownerId)
      if (owner) rows.push(presenceRow(owner, true))
      if (item.kind === 'run_artifacts') place(rows, item.run.endedAt, item.run.id)
      else place(rows, item.kind !== 'camp_message' && !ownerId ? item.createdAt : null)
    }
    for (const run of anchored) {
      if (run.id === ownerId) continue
      const row = presenceRow(run, false)
      place([row], row.createdAt, run.id)
    }
  }
  flush()
  return { items: result, resultRowByRunId }
}

const singleLine = (text: string): string => text.replace(/\s+/g, ' ').trim()

/** Source newlines advance within one row; a trailing/blank line keeps the last text. */
function currentNarrationLine(text: string): string {
  return text.replace(/\r\n?/g, '\n').split('\n').findLast(line => line.trim())?.trim() ?? ''
}

const fallbackCopy = {
  working: ['{0}正在为你推进…', '{0}正在推进这项任务…', '{0}正与你一起推进…']
} as const

// Keep only recent renderer-local choices; a full reload draws again.
const fallbackChoices = new Map<string, number>()
const maxFallbackChoices = 512

/** Draw independently per Run/phase, then retain the index across ticks and locales. */
function fallbackText(runId: string, phase: keyof typeof fallbackCopy, name: string): string {
  const choices = fallbackCopy[phase]
  const key = `${phase}:${runId}`
  const index = fallbackChoices.get(key) ?? Math.floor(Math.random() * choices.length)
  fallbackChoices.delete(key)
  fallbackChoices.set(key, index)
  if (fallbackChoices.size > maxFallbackChoices) fallbackChoices.delete(fallbackChoices.keys().next().value!)
  return uiAttribute(choices[index], name)
}

/** Only authoritative start/end timestamps contribute; unknown time stays absent. */
export function runPresenceElapsedSeconds(run: Pick<AgentRunView, 'startedAt' | 'endedAt' | 'status'>, now: number): number | null {
  const start = run.startedAt ? Date.parse(run.startedAt) : NaN
  const live = run.status === 'running' || run.status === 'waiting'
  const end = run.endedAt ? Date.parse(run.endedAt) : live ? now : NaN
  return Number.isFinite(start) && Number.isFinite(end) ? Math.max(0, Math.floor((end - start) / 1000)) : null
}

export function formatRunPresenceDuration(seconds: number): string {
  const s = seconds % 60
  const m = Math.floor(seconds / 60) % 60
  const h = Math.floor(seconds / 3600)
  if (h) return uiAttribute('{0}时 {1}分 {2}秒', h, String(m).padStart(2, '0'), String(s).padStart(2, '0'))
  if (seconds >= 60) return uiAttribute('{0}分 {1}秒', m, String(s).padStart(2, '0'))
  return uiAttribute('{0}秒', s)
}

export function runPresencePreview(run: AgentRunView, events: readonly LiveRuntimeEvent[] = [], name = run.agentId, status = agentRunStatus(run)): RunPresencePreview {
  if (status.word !== '执行中') return {
    kind: run.status === 'failed' ? 'error' : 'status',
    label: uiAttribute(status.word),
    text: status.reason ? uiAttribute(status.reason) : ''
  }
  const initializing = agentRunIsStarting(run)
  // ACP can acknowledge the input only at prompt completion. Current-epoch
  // activity already describes what is happening, without changing that ACK.
  // Older or unscoped evidence must not hide a genuine reconnection.
  const progress = buildLiveExecutionProgress(events.filter(event =>
    event.agentRunId === run.id && (!initializing || event.executionEpoch === run.executionEpoch)
  ), run.id, { includePublicResults: false })
  const latest = progress.items.findLast(item => item.kind === 'tool' || item.kind === 'narration' && item.body.trim())
  if (latest?.kind === 'tool') return {
    kind: 'command',
    text: singleLine(localizedExecutionStepTitle(latest.step, true)),
    ...(executionStepToolDescription(latest.step) ? { usesToolDescription: true } : {}),
    iconKind: latest.step.publicCommand && latest.step.iconKind === 'unknown' ? 'terminal' : latest.step.iconKind
  }
  if (latest?.kind === 'narration') return { kind: 'narration', text: currentNarrationLine(latest.body) }
  if (initializing) return { kind: 'status', text: uiAttribute('启动中…') }
  return { kind: 'status', text: progress.runtimeThinkingTitle || (run.status === 'waiting' ? uiAttribute('执行中') : fallbackText(run.id, 'working', name)) }
}

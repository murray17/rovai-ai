import { BusyLabel } from './BusyLabel'
import { useShortcutAction, useShortcuts } from './ShortcutProvider'
import { shouldSendComposerKey } from '../../shared/shortcuts'
import { useThreadClient } from './camp-client'
import { useTextareaInputHistory } from './use-textarea-input-history'
import { singleInputHistory } from './input-history'
import { useMobileLayout } from './MobileLayout'
import { useInterruptionAttention } from './thread-interruption-attention'
import { ThreadPanelCollapseButton, ThreadPanelDismissHint, useThreadPanelDismiss } from './ThreadPanelDismiss'
import { newCommandId } from '../../shared/command-id'
import { RunningText } from './RunningText'
import { useRuntimePhase } from './useRuntimePhase'
import { useOptionalFilePreview } from './file-preview-context'
import { MessageMarkdown } from './MessageMarkdown'
import { ExecutionNarration } from './ExecutionNarration'
import { revealMessageQuote } from './message-quote-reveal'
import { ReturnToLatest } from './ReturnToLatest'
import { MessageQuotes, MessageQuoteSelectionToolbar } from './MessageQuotes'
import { useQuoteEditor, useQuoteNotes } from './quote-notes'
import type { MessageQuoteAction, MessageQuoteSnapshot } from '@contracts'
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type FormEvent
} from 'react'
import { createPortal } from 'react-dom'
import * as Dialog from '@radix-ui/react-dialog'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import type {
  AgentRunExecutionEvidenceView,
  AgentProfile,
  ActionApprovalView,
  NotificationSingleChatSource,
  ThreadMemberView,
  CoreEvent,
  SingleChatPendingInputView,
  SingleChatConversationView,
  SingleChatMessageView,
  SingleChatRunView,
  SingleChatSnapshot,
  StoredCommandResult
} from '@contracts'
import { AppDialogBody, AppDialogContent, AppDialogFooter, AppDialogHeader } from './AppDialog'
import { AttachmentCard } from './AttachmentCard'
import {
  attachmentDragKind,
  dataTransferContainsFiles,
  droppedAttachmentInputs,
  type AttachmentDragKind
} from './attachment-drop'
import { MemberAvatar } from './MemberAvatar'
import { ApprovalDock, rectanglesOverlap, type ThreadLeavePreparation, type NotificationFocusTarget, type VisibleNotificationSources } from './ThreadWorkspace'
import {
  CompactionEventRow,
  RuntimeRetryNotice,
  ToolActivityGroup,
  selectCompletePresentableExecutionEvidence
} from './ExecutionToolGroup'
import { executionPhaseFeedback, executionRunSummary } from './execution-run-summary'
import { ComposerPrimaryAction } from './ComposerPrimaryAction'
import { SafeMarkdown } from './SafeMarkdown'
import { FileReferenceText } from './FileReferenceLink'
import { TextareaWebLinks } from './TextareaWebLinks'
import { padPastedWebLink } from './web-link-ranges'
import { shouldSubmitStructuredComposerOnEnter } from './StructuredMentionComposer'
import { readErrorMessage } from './error-message'
import {
  buildLiveExecutionProgress,
  liveRuntimeEventFromExecutionEvidence,
  type ExecutionProgressItem
} from './ui-model'
import {
  executionHasActiveCompaction,
  groupConsecutiveToolItems,
  toolActivityGroupHasActiveTool,
  type GroupedExecutionProgressItem,
  type ToolProgressItem
} from './execution-tool-grouping'
import { UiText, uiAttribute } from './interface-language'
import { rejectionMessage } from './operation-failure'
import { useThreadDetailCopy } from './camp-detail-copy'

const NON_TERMINAL_RUNS = new Set<SingleChatRunView['status']>(['queued', 'running', 'waiting'])
export const SINGLE_CHAT_POLL_INTERVAL_MS = 800
const END_CONFIRMATION_STORAGE_KEY = 'rovai.single-chat.skip-end-confirmation.v1'

export type SingleChatTargetRequest = {
  agentId: string
  sequence: number
}

export type SingleChatEndTarget = {
  threadId: string
  conversationId: string
  displayName: string
}

export function singleChatOpeningAgent(
  selected: string | null,
  alreadyOpen: boolean,
  unread: NotificationSingleChatSource | null | undefined,
  conversations: readonly Pick<SingleChatConversationView, 'id' | 'agentId'>[]
): string | null {
  if (alreadyOpen || !unread) return selected
  // The list may already reflect an end/reopen that the sidebar has not seen.
  return conversations.some(c => c.id === unread.conversationId && c.agentId === unread.agentId)
    ? unread.agentId : selected
}

export function singleChatTargetRequestIsCurrent(
  request: SingleChatTargetRequest,
  currentSequence: number,
  selectedAgentId: string | null
): boolean {
  return request.sequence === currentSequence && request.agentId === selectedAgentId
}

export function singleChatConversationReady(
  snapshot: SingleChatSnapshot | null,
  selectedAgentId: string | null,
  loading: boolean
): boolean {
  return Boolean(
    !loading
    && selectedAgentId
    && (!snapshot || snapshot.conversation.agentId === selectedAgentId)
  )
}

export function singleChatEndTargetFromSnapshot(
  snapshot: SingleChatSnapshot,
  displayName: string
): SingleChatEndTarget {
  return {
    threadId: snapshot.conversation.threadId,
    conversationId: snapshot.conversation.id,
    displayName
  }
}

export function singleChatEndCommand(
  target: SingleChatEndTarget
): {
  threadId: string
  conversationId: string
} {
  return {
    threadId: target.threadId,
    conversationId: target.conversationId
  }
}

export function singleChatSnapshotNeedsPolling(snapshot: SingleChatSnapshot | null): boolean {
  return Boolean(
    snapshot
    && (
      snapshot.agentRuns.some((run) => NON_TERMINAL_RUNS.has(run.status))
      || snapshot.pendingInputs.items.some((item) => item.state === 'queued')
    )
  )
}

export function startSingleChatPolling<Timer>(
  conversationId: string,
  refresh: (conversationId: string) => Promise<SingleChatSnapshot | null | undefined>,
  schedule: (callback: () => void, delayMs: number) => Timer,
  cancel: (timer: Timer) => void
): () => void {
  let disposed = false
  let timer: Timer | null = null

  const queueNext = (): void => {
    timer = schedule(() => void poll(), SINGLE_CHAT_POLL_INTERVAL_MS)
  }
  const poll = async (): Promise<void> => {
    timer = null
    let next: SingleChatSnapshot | null | undefined
    try {
      next = await refresh(conversationId)
    } catch {
      next = undefined
    }
    if (disposed) return
    if (next === undefined || singleChatSnapshotNeedsPolling(next)) queueNext()
  }

  queueNext()
  return () => {
    disposed = true
    if (timer !== null) cancel(timer)
    timer = null
  }
}

export type SingleChatChangeRefreshTarget = 'none' | 'conversation-list' | 'current-conversation'

function eventRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function nonEmptyEventString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

export function singleChatChangeRefreshTarget(
  event: CoreEvent,
  threadId: string,
  currentConversationId: string | null,
  panelVisible = true
): SingleChatChangeRefreshTarget {
  if (event.method !== 'single_chat.changed' && event.method !== 'agent_run.interaction_changed') return 'none'
  const params = eventRecord(event.params)
  if (params?.threadId !== threadId) return 'none'
  if (!panelVisible) return 'conversation-list'
  if (event.method === 'agent_run.interaction_changed' && currentConversationId) return 'current-conversation'
  const result = eventRecord(params.result)
  const resultPayload = eventRecord(result?.payload)
  const conversationId = nonEmptyEventString(params.conversationId)
    ?? nonEmptyEventString(resultPayload?.conversationId)
  const resultCode = nonEmptyEventString(result?.code)
  const reason = nonEmptyEventString(params.reason)

  if (resultCode === 'single_chat.opened' || resultCode === 'single_chat.ended') {
    return 'conversation-list'
  }
  if (conversationId && conversationId === currentConversationId) {
    return 'current-conversation'
  }
  if (resultCode === 'single_chat.reply_queued' || reason === 'pending_input_published') {
    return 'conversation-list'
  }
  // If Core cannot identify the changed conversation, reconcile the bounded
  // active list. Other identified conversations cannot affect this transcript.
  return conversationId ? 'none' : 'conversation-list'
}

function SingleChatGlyph(): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15a4 4 0 0 1-4 4H8l-5 3 1.6-4.5A7 7 0 0 1 3 13V8a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" />
    </svg>
  )
}

function ChevronGlyph(): React.JSX.Element {
  return <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="m4 6 4 4 4-4" /></svg>
}

function LockGlyph(): React.JSX.Element {
  return <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><rect x="3.5" y="7" width="9" height="6.5" rx="1.5" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /></svg>
}

function CheckGlyph(): React.JSX.Element {
  return <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="m3.2 8.2 2.7 2.7 6.8-6.4" /></svg>
}

type PreparingSingleChatAttachment = {
  id: string
  name: string
  error: string | null
}


function SingleChatAttachmentStrip({ children }: { children: React.ReactNode }): React.JSX.Element {
  return <div className="composer-attachment-strip" role="group" aria-label={uiAttribute("待发送附件")}>{children}</div>
}

function SingleChatAttachmentPlaceholder({ item, onRemove }: {
  item: PreparingSingleChatAttachment
  onRemove?(): void
}): React.JSX.Element {
  return (
    <div className={`attachment-card composer-attachment-card attachment-${item.error ? 'error' : 'preparing'}`}>
      <span className="attachment-visual" aria-hidden="true">
        {item.error ? '!' : <i className="attachment-loading" />}
      </span>
      <span className="attachment-copy">
        <strong title={item.name}>{item.name}</strong>
        <small>{item.error ?? uiAttribute("正在安全接入…")}</small>
      </span>
      {item.error && onRemove && <button className="attachment-remove" type="button" aria-label={uiAttribute("移除失败附件 {0}", String(item.name))} onClick={onRemove}>×</button>}
    </div>
  )
}

function safeStoredBoolean(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === 'true'
  } catch {
    return false
  }
}

function storeBoolean(key: string, value: boolean): void {
  try {
    window.localStorage.setItem(key, String(value))
  } catch {
    // A denied local-storage write should not block the explicit end action.
  }
}

function resultMessage(result: StoredCommandResult): string {
  if (result.code === 'single_chat.runtime_not_ready') return uiAttribute("这位队员的智能体暂不可用。")
  if (result.code === 'single_chat.member_unavailable') return uiAttribute("这位队员已不在当前会话中。")
  if (result.code === 'single_chat.draft_changed') return uiAttribute("附件草稿刚刚发生变化，请重试。")
  if (result.code === 'single_chat.pending_input_changed') return uiAttribute("这条排队消息刚刚发生变化，请重试。")
  if (result.code === 'single_chat.pending_input_edit_open') return uiAttribute("另一处正在编辑这条排队消息。")
  return rejectionMessage(result.code, uiAttribute('操作未完成。'))
}

function resultPayloadString(result: StoredCommandResult, field: string): string | null {
  const value = result.payload[field]
  return typeof value === 'string' && value.trim() ? value : null
}

export { formatExecutionDuration as formatSingleChatDuration, executionRunSummary as singleChatRunSummary } from './execution-run-summary'

export function singleChatEvidenceForRun(
  evidence: readonly AgentRunExecutionEvidenceView[],
  run: Pick<SingleChatRunView, 'id' | 'executionEpoch'>
): AgentRunExecutionEvidenceView[] {
  return evidence
    .filter((item) => item.agentRunId === run.id && item.executionEpoch === run.executionEpoch)
    .sort((left, right) => left.sequence - right.sequence)
}

function memberCanSingleChat(member: ThreadMemberView): boolean {
  return member.membershipStatus === 'active'
    && member.leaveRequestedAt === null
    && member.profilePresence === 'present'
}

export function SingleChatRunHistory({
  threadId,
  conversationId,
  run,
  evidence,
  finalMessage,
  now,
  cancelling = false,
  onNotify = () => undefined
}: {
  threadId: string
  conversationId: string
  run: SingleChatRunView
  evidence: AgentRunExecutionEvidenceView[]
  finalMessage: SingleChatMessageView | null
  now: string
  cancelling?: boolean
  onNotify?(message: string): void
}): React.JSX.Element {
  const runtime = useRuntimePhase(threadId, run)
  const theme = useOptionalFilePreview()?.resolvedTheme ?? 'day'
  // The portal container belongs to this run and this exact narration identity.
  // Moving its host at final publication preserves the mounted diagram/viewer.
  const [bodyHosts] = useState(() => new Map<string, HTMLDivElement>())
  const bodyHost = (key: string): HTMLDivElement | null => {
    if (typeof document === 'undefined') return null
    let host = bodyHosts.get(key)
    if (!host) { host = document.createElement('div'); bodyHosts.set(key, host) }
    return host
  }
  const terminal = !NON_TERMINAL_RUNS.has(run.status)
  const stopping = !terminal && (cancelling || run.cancelRequestedAt !== null)
  const [open, setOpen] = useState(!terminal)
  const previousStatus = useRef(run.status)
  useEffect(() => {
    const wasTerminal = !NON_TERMINAL_RUNS.has(previousStatus.current)
    if (!wasTerminal && terminal) setOpen(false)
    if (wasTerminal && !terminal) setOpen(true)
    previousStatus.current = run.status
  }, [run.status, terminal])

  const processItems = useMemo(() => {
    const events = evidence.map(liveRuntimeEventFromExecutionEvidence)
    return buildLiveExecutionProgress(events, run.id, { textMode: 'complete' }).items
  }, [evidence, run.id])
  const narration = processItems.filter(item => item.kind === 'narration')
  const matches = finalMessage?.agentRunId === run.id ? narration.filter(item => item.body.trim() === finalMessage.body.trim()) : []
  const handoff = matches.length === 1 ? matches[0] : null
  const grouped = useMemo(() => groupConsecutiveToolItems(processItems.filter(item => item.key !== handoff?.key)), [processItems, handoff?.key])
  const narrationEvidence = new Map(evidence.map(item => [`narration:${item.id}`, item]))
  const narrationBody = (item: Extract<ExecutionProgressItem, { kind: 'narration' }>) => <ExecutionNarration
    threadId={threadId} evidence={narrationEvidence.get(item.key)} preview={item.body}
    Body={MessageMarkdown} theme={theme} contentComplete={item.key === handoff?.key || item.contentComplete === true} />
  const bodySlot = (item: Extract<ExecutionProgressItem, { kind: 'narration' }>) => {
    const host = bodyHost(item.key)
    return host ? <div ref={element => { if (element && host.parentElement !== element) element.append(host) }} /> : narrationBody(item)
  }
  const completeEvidence = useMemo(
    () => selectCompletePresentableExecutionEvidence(evidence),
    [evidence]
  )
  const trailingItem = grouped.at(-1)
  const showThinking = runtime.runtimePhase === 'thinking' && run.status === 'running' && !finalMessage
  const liveTailKey = run.status === 'running' && !stopping && !showThinking && trailingItem?.kind === 'toolGroup'
    ? trailingItem.key
    : null
  const hasActiveTool = toolActivityGroupHasActiveTool(
    processItems.filter((item): item is ToolProgressItem => item.kind === 'tool'), run.status
  )
  const reportTerminalSummary = terminal && run.status !== 'succeeded'
  const hasActiveCompaction = executionHasActiveCompaction(processItems)
  const retry = !terminal ? processItems.findLast((item) => item.kind === 'diagnostic') : null
  const feedback = run.status === 'waiting' ? uiAttribute('等待继续')
    : retry?.kind === 'diagnostic'
      ? uiAttribute("等待 Claude Code 自动重试（{0}/{1}）", String(retry.diagnostic.attempt), String(retry.diagnostic.maxAttempts))
      : executionPhaseFeedback(run.status, processItems, finalMessage !== null, runtime.runtimePhase, runtime.runtimeThinkingTitle)

  const renderItem = (item: GroupedExecutionProgressItem): React.JSX.Element | null => {
    if (item.kind === 'toolGroup' || item.kind === 'tool') {
      return <ToolActivityGroup
        key={item.key}
        threadId={threadId}
        items={item.kind === 'toolGroup' ? item.items : [item]}
        liveTail={item.key === liveTailKey}
        cancelling={stopping}
        runId={run.id}
        runStatus={run.status}
        completeEvidence={completeEvidence}
        onFileOpenError={onNotify}
      />
    }
    if (item.kind === 'narration') {
      return <div className="single-chat-narration" key={item.key}>{bodySlot(item)}</div>
    }
    if (item.kind === 'plan') {
      return <div className="process-plan live-progress-plan" key={item.key}>
        {item.explanation && <SafeMarkdown>{item.explanation}</SafeMarkdown>}
        {item.plan.length > 0 && <ol>{item.plan.map((step, index) => (
          <li className={`plan-${step.status}`} key={`${index}:${step.step}`}>
            <span aria-hidden="true">{step.status === 'completed' ? '✓' : step.status === 'inProgress' ? '●' : '○'}</span>
            <span>{step.step}</span>
          </li>
        ))}</ol>}
      </div>
    }
    if (item.kind === 'diagnostic') {
      return !terminal ? <RuntimeRetryNotice diagnostic={item.diagnostic} key={item.key} /> : null
    }
    if (item.kind === 'compaction') {
      return <CompactionEventRow
        key={item.key}
        threadId={threadId}
        compaction={item.compaction}
        runId={run.id}
        runStatus={run.status}
        completeEvidence={completeEvidence.byCompactionId.get(item.compaction.id)}
      />
    }
    return null
  }

  return (
    <section className={`single-chat-agent-response${stopping ? ' is-stopping' : ''}`} aria-label={uiAttribute("队员回复")} data-single-chat-run-id={run.id} tabIndex={-1}>
      <div className="single-chat-agent-column">
        <details
          className={`single-chat-run-history${terminal ? ' is-terminal' : ' is-live'}`}
          open={!terminal || open}
          onToggle={(event) => { if (terminal) setOpen(event.currentTarget.open) }}
        >
          <summary hidden={!terminal}>
            <span className="single-chat-run-summary" data-notification-run-id={reportTerminalSummary ? run.id : undefined}
              data-notification-turn-id={reportTerminalSummary ? run.threadTurnId : undefined}>{terminal && executionRunSummary(run, now)}</span>
            <span className="single-chat-disclosure" aria-hidden="true"><ChevronGlyph /></span>
          </summary>
          <div className="single-chat-execution-content process-content">
            {grouped.map(renderItem)}
            {!terminal && !stopping && (!hasActiveTool || showThinking) && !hasActiveCompaction && liveTailKey === null && feedback && (
              <div className="process-action current" role="status">
                <span className="process-spinner" aria-hidden="true" />
                <RunningText text={feedback} />
              </div>
            )}
            {stopping && <div className="run-stop-feedback" role="status"><UiText zh="正在停止…" /></div>}
            {grouped.length === 0 && run.status === 'failed' && (
              <p className="single-chat-process-note is-error"><UiText zh={"本轮回复失败，可以重新发送。"} /></p>
            )}
          </div>
        </details>
        {finalMessage && <>
          <hr className="single-chat-final-rule" />
          <div className="single-chat-final" data-single-chat-message-id={finalMessage.id} data-message-quote-body={finalMessage.id} data-quote-owner={`single_chat:${conversationId}`} data-notification-run-id={terminal ? run.id : undefined} data-notification-turn-id={run.threadTurnId}>
            {handoff ? bodySlot(handoff) : <MessageMarkdown theme={theme}>{finalMessage.body}</MessageMarkdown>}
          </div>
        </>}
        {narration.map(item => {
          const host = bodyHost(item.key)
          return host ? createPortal(narrationBody(item), host, item.key) : null
        })}
      </div>
    </section>
  )
}

async function revealPrivateQuote(quote: MessageQuoteSnapshot): Promise<void> {
  if (!quote.source) return
  const root = document.querySelector<HTMLElement>(`[data-single-chat-owner="${CSS.escape(quote.source.conversationId ?? '')}"]`)
  const target = root?.querySelector<HTMLElement>(`[data-message-quote-body="${CSS.escape(quote.source.messageId)}"]`)
  if (!target) throw new Error('quote.source_unavailable')
  revealMessageQuote(target)
}

function SingleChatTranscript({
  snapshot,
  now,
  cancelling,
  onNotify
}: {
  snapshot: SingleChatSnapshot
  now: string
  cancelling: boolean
  onNotify(message: string): void
}): React.JSX.Element {
  const runsByTrigger = useMemo(() => new Map(
    snapshot.agentRuns.map((run) => [run.triggerConversationMessageId, run])
  ), [snapshot.agentRuns])
  const finalByRun = useMemo(() => {
    const result = new Map<string, SingleChatMessageView>()
    for (const message of snapshot.messages) {
      if (message.authorType === 'agent' && message.agentRunId) result.set(message.agentRunId, message)
    }
    return result
  }, [snapshot.messages])

  return <>
    {snapshot.messages.map((message) => {
      if (message.authorType === 'agent') return null
      if (message.authorType === 'system') {
        return <p className="single-chat-system-message" key={message.id}>{message.body}</p>
      }
      const run = runsByTrigger.get(message.id) ?? null
      return (
        <div className="single-chat-turn" key={message.id} data-single-chat-message-id={message.id}>
          <div className="single-chat-user-message">
            <div className="single-chat-user-content">
              <MessageQuotes history quotes={message.quotes ?? []} onReveal={revealPrivateQuote} />
              {message.body.trim() && (
                <div className="single-chat-user-bubble" data-message-quote-body={message.id} data-quote-owner={`single_chat:${snapshot.conversation.id}`}>
                  <FileReferenceText text={message.body} />
                </div>
              )}
              {message.attachments.length > 0 && (
                <div className="single-chat-message-attachments" role="group" aria-label={uiAttribute("附件 {0} 个", String(message.attachments.length))}>
                  {message.attachments.map((attachment) => (
                    <AttachmentCard
                      attachment={attachment}
                      locator={{
                        owner: 'single_chat_message',
                        threadId: snapshot.conversation.threadId,
                        conversationId: snapshot.conversation.id,
                        conversationMessageId: message.id,
                        attachmentRefId: attachment.id
                      }}
                      onNotify={onNotify}
                      presentation="user-timeline"
                      key={attachment.id}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
          {run && (
            <SingleChatRunHistory
              conversationId={snapshot.conversation.id}
              threadId={snapshot.conversation.threadId}
              cancelling={cancelling && run.id === snapshot.conversation.activeAgentRunId}
              onNotify={onNotify}
              run={run}
              evidence={singleChatEvidenceForRun(snapshot.executionEvidence, run)}
              finalMessage={finalByRun.get(run.id) ?? null}
              now={now}
            />
          )}
        </div>
      )
    })}
  </>
}

function singleChatPendingError(code: string | null): string | null {
  if (!code) return null
  if (code === 'attachment_missing') return uiAttribute("附件已被移动或删除，请编辑这条消息。")
  if (code === 'attachment_unreadable') return uiAttribute("附件当前无法读取，请检查权限或编辑这条消息。")
  if (code === 'attachment_kind_changed') return uiAttribute("附件类型已变化，请编辑这条消息。")
  return uiAttribute("发送未完成（{0}），消息已保留。", String(code))
}

function SingleChatPendingQueue({ snapshot, busyOutside, onRefresh, onNotify, onReturnToComposer }: {
  snapshot: SingleChatSnapshot
  busyOutside: boolean
  onRefresh(): Promise<void>
  onNotify(message: string): void
  onReturnToComposer(item: SingleChatPendingInputView, editToken: string | null): Promise<void>
}): React.JSX.Element | null {
  const client = useThreadClient()
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const queue = snapshot.pendingInputs
  const session = queue.editSession
  const perform = async (item: SingleChatPendingInputView, remove: boolean): Promise<void> => {
    if (busyRef.current || busyOutside) return
    busyRef.current = true
    setBusy(true)
    try {
      const editToken = session?.pendingInputId === item.id ? session.editToken : null
      if (remove) {
        const result = await client.request<StoredCommandResult>('singleChat.pendingInputs.edit', {
          commandId: newCommandId(), command: { threadId: snapshot.conversation.threadId,
            conversationId: snapshot.conversation.id, pendingInputId: item.id,
            expectedRevision: item.revision, editToken, action: { type: 'delete' } }
        })
        if (result.status === 'rejected') throw new Error(resultMessage(result))
      } else await onReturnToComposer(item, editToken)
    } catch (error) {
      onNotify(readErrorMessage(error, uiAttribute('待发送消息操作未完成。')))
    } finally {
      await onRefresh().catch(() => undefined)
      busyRef.current = false
      setBusy(false)
    }
  }
  if (queue.items.length === 0) return null

  return (
    <section className="pending-input-queue single-chat-pending-queue" aria-label={uiAttribute("单聊待发送消息")}>
      <div className="pending-input-heading"><span><UiText zh={"待发送 · "} />{queue.items.length}</span></div>
      <ul className="pending-input-list">
        {queue.items.map((item) => {
          const repairMessage = singleChatPendingError(item.lastAttemptErrorCode)
          return (
            <li className="pending-input-row" key={item.id}>
              <div className="pending-input-preview" title={item.body}>
                <span className="pending-input-mark" aria-hidden="true" />
                <span className="pending-input-copy">{item.body || item.quotes?.find(q => q.userNote)?.userNote || uiAttribute("附件消息 · {0}", String(item.attachments.length))}</span>
                {item.attachments.length > 0 && <small>{item.attachments.length}<UiText zh={" 个附件"} /></small>}
                {session?.pendingInputId === item.id && <small><UiText zh={"上次编辑未完成 · 请移回输入框"} /></small>}
              </div>
              <span className="pending-input-actions">
                <button className="pending-input-edit" type="button" disabled={busy || busyOutside} onClick={() => { void perform(item, false) }} aria-label={uiAttribute("编辑待发送消息")} title={uiAttribute("移回输入框编辑（覆盖当前内容）")}>
                  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.2 11.9.7-3.2 6.8-6.8a1.25 1.25 0 0 1 1.8 0l1.6 1.6a1.25 1.25 0 0 1 0 1.8L6.3 12l-3.1.7Z" /><path d="m9.8 2.8 3.4 3.4" /></svg>
                </button>
                <button className="pending-input-delete" type="button" disabled={busy || busyOutside} onClick={() => { void perform(item, true) }} aria-label={uiAttribute("删除待发送消息")}>
                  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 4.5 7 7m0-7-7 7" /></svg>
                </button>
              </span>
              {repairMessage && <p className="pending-input-error">{repairMessage}</p>}
              {item.attachments.length > 0 && (
                <div className="single-chat-pending-attachments">
                  {item.attachments.map((attachment) => (
                    <AttachmentCard
                      key={attachment.id}
                      attachment={attachment}
                      locator={{
                        owner: 'single_chat_pending',
                        threadId: snapshot.conversation.threadId,
                        conversationId: snapshot.conversation.id,
                        pendingInputId: item.id,
                        attachmentRefId: attachment.id
                      }}
                      onNotify={onNotify}
                      presentation="user-timeline"
                    />
                  ))}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

type PendingReturnRecovery = {
  snapshot: SingleChatSnapshot
  item: SingleChatPendingInputView
  editToken: string | null
  commandId: string
}

export function SingleChatPanel({
  threadId,
  members,
  entryHost,
  visible,
  prefetchEnabled = true,
  onOpen,
  onClose,
  onLeaveGuardChange,
  onNotify = () => undefined,
  target,
  notificationFocus,
  onNotificationFocusPresented,
  onVisibleNotificationSources,
  profileById = new Map(),
  busy = false,
  onResolveApproval = () => undefined
}: {
  target?: (NotificationSingleChatSource & { requestId: number }) | null
  notificationFocus?: NotificationFocusTarget | null
  onNotificationFocusPresented?(requestId: number): void
  onVisibleNotificationSources?(sources: VisibleNotificationSources): void
  profileById?: Map<string, AgentProfile>
  busy?: boolean
  onResolveApproval?(approval: ActionApprovalView, optionId: string): void | Promise<void>
  threadId: string
  members: ThreadMemberView[]
  entryHost?: HTMLElement | null
  visible: boolean
  prefetchEnabled?: boolean
  onOpen(): void
  onClose(): void
  onLeaveGuardChange?(guard: (() => ThreadLeavePreparation) | null): void
  onNotify?(message: string): void
}): React.JSX.Element {
  const client = useThreadClient()
  const mobile = useMobileLayout()
  const copy = useThreadDetailCopy()
  const unreadReply = useInterruptionAttention()?.threads.get(threadId)?.unreadSingleChat
  const latestUnread = useRef(unreadReply)
  latestUnread.current = unreadReply
  const openedThread = useRef<string | null>(null)
  const panelId = useId()
  const initialAgentId = members.find((member) => memberCanSingleChat(member) && member.isDefaultLead)?.agentId
    ?? members.find(memberCanSingleChat)?.agentId
    ?? null
  const shortcutContext = useShortcuts()
  const panelRef = useRef<HTMLElement>(null)
  const dismiss = useThreadPanelDismiss({ visible, panelRef, onClose })
  const triggerRef = useRef<HTMLButtonElement>(null)
  const focusPanel = useRef(false)
  const visibleRef = useRef(visible)
  const prefetchEnabledRef = useRef(prefetchEnabled)
  const campIdRef = useRef(threadId)
  const selectedAgentIdRef = useRef<string | null>(initialAgentId)
  const currentConversationIdRef = useRef<string | null>(null)
  const conversationsRef = useRef<SingleChatConversationView[]>([])
  const listReadScopeRef = useRef<{
    pending: Promise<SingleChatConversationView[] | undefined> | null
    refreshAgain: boolean
  } | null>(null)
  const snapshotRef = useRef<SingleChatSnapshot | null>(null)
  const targetRequestSequenceRef = useRef(0)
  const currentReadInFlightRef = useRef<{
    conversationId: string
    targetRequest: SingleChatTargetRequest
    promise: Promise<SingleChatSnapshot | null | undefined> | null
  } | null>(null)
  const currentReadAgainRef = useRef(false)
  const viewportRef = useRef<HTMLElement>(null)
  const approvalRef = useRef<HTMLElement>(null)
  const lastVisibleSources = useRef('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const composerRef = useRef<HTMLTextAreaElement>(null)
  const dragLeaveTimer = useRef<number | null>(null)
  const dragActivityTimer = useRef<number | null>(null)
  const followLatestRef = useRef(true)
  const [conversations, setConversations] = useState<SingleChatConversationView[]>([])
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(initialAgentId)
  const [snapshot, setSnapshot] = useState<SingleChatSnapshot | null>(null)
  const recoveryKey = `single-chat:${threadId}`
  const [bodyDrafts, updateBodyDrafts] = useState<Record<string, string>>(() => {
    const saved = client.editingRecovery?.get(recoveryKey)
    return saved && typeof saved === 'object' ? Object.fromEntries(Object.entries(saved).filter(([, value]) => typeof value === 'string')) : {}
  })
  const setBodyDrafts: typeof updateBodyDrafts = (next) => updateBodyDrafts(current => {
    const value = typeof next === 'function' ? next(current) : next
    client.editingRecovery?.set(recoveryKey, value)
    return value
  })
  useEffect(() => client.onInvalidated?.(() => {
    const saved = client.editingRecovery?.get(recoveryKey)
    if (saved && typeof saved === 'object') updateBodyDrafts(Object.fromEntries(Object.entries(saved).filter(([, value]) => typeof value === 'string')))
  }), [client, recoveryKey])
  const [quoteBusy, setQuoteBusy] = useState(false)
  const quoteTailRef = useRef<Promise<void>>(Promise.resolve())
  const quoteOperationCount = useRef(0)
  const [loading, setLoading] = useState(false)
  const loadingRef = useRef(false)
  const [sending, setSending] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [ending, setEnding] = useState(false)
  const [preparingAttachments, setPreparingAttachments] = useState<PreparingSingleChatAttachment[]>([])
  const [attachmentDragState, setAttachmentDragState] = useState<AttachmentDragKind | null>(null)
  const [returningPending, setReturningPending] = useState(false)
  const returningPendingRef = useRef(false)
  const leaveLeaseCountRef = useRef(0)
  const [leaving, setLeaving] = useState(false)
  const returnRequestInFlightRef = useRef(false)
  const [pendingReturnRecovery, setPendingReturnRecovery] = useState<PendingReturnRecovery | null>(null)
  useLayoutEffect(() => {
    onLeaveGuardChange?.(() => {
      if (returningPendingRef.current) {
        throw new Error(uiAttribute('单聊消息移回结果尚未确认，请先在单聊中重试恢复消息。'))
      }
      leaveLeaseCountRef.current += 1
      setLeaving(true)
      let completed = false
      return { complete(didLeave) {
        if (completed) return
        completed = true
        if (!didLeave) {
          leaveLeaseCountRef.current -= 1
          setLeaving(leaveLeaseCountRef.current > 0)
        }
      } }
    })
    return () => onLeaveGuardChange?.(null)
  }, [onLeaveGuardChange])
  const [error, setError] = useState<string | null>(null)
  const [endDialogOpen, setEndDialogOpen] = useState(false)
  const [endTarget, setEndTarget] = useState<SingleChatEndTarget | null>(null)
  const [skipEndConfirmation, setSkipEndConfirmation] = useState(false)
  const [now, setNow] = useState(() => new Date().toISOString())

  const activeMembers = useMemo(() => members.filter(memberCanSingleChat), [members])
  const memberById = useMemo(() => new Map(activeMembers.map((member) => [member.agentId, member])), [activeMembers])
  const activeMemberIdsKey = activeMembers.map((member) => member.agentId).join('\u0000')
  const activeMembersRef = useRef(activeMembers)
  const memberByIdRef = useRef(memberById)
  const selectedMember = selectedAgentId ? memberById.get(selectedAgentId) ?? null : null
  const currentTargetReady = singleChatConversationReady(snapshot, selectedAgentId, loading)
  const currentSnapshot = currentTargetReady ? snapshot : null
  const bodyDraftKey = snapshot?.conversation.agentId === selectedAgentId
    ? `${threadId}:${snapshot.conversation.id}` : `${threadId}:pending:${selectedAgentId ?? ''}`
  const draft = bodyDrafts[bodyDraftKey] ?? ''
  const setDraft = (value: string): void => setBodyDrafts((current) => ({ ...current, [bodyDraftKey]: value }))
  const inputHistory = useTextareaInputHistory({
    draft, setDraft, inputRef: composerRef,
    target: visible && currentSnapshot ? bodyDraftKey : null,
    getHistory: () => currentSnapshot
      ? singleInputHistory(currentSnapshot.messages, currentSnapshot.pendingInputs.items)
      : []
  })
  useEffect(() => {
    if (!snapshot || snapshot.conversation.agentId !== selectedAgentId) return
    const pendingKey = `${threadId}:pending:${selectedAgentId ?? ''}`
    setBodyDrafts((current) => {
      if (!(pendingKey in current)) return current
      const next = { ...current, [bodyDraftKey]: current[bodyDraftKey] ?? current[pendingKey] }
      delete next[pendingKey]
      return next
    })
  }, [threadId, selectedAgentId, snapshot?.conversation.id, bodyDraftKey])
  const activeRun = currentSnapshot?.agentRuns.find((run) => NON_TERMINAL_RUNS.has(run.status)) ?? null
  const runningCount = conversations.filter((conversation) => (
    visible && conversation.id === currentSnapshot?.conversation.id
      ? currentSnapshot.conversation.activeAgentRunId !== null
      : conversation.activeAgentRunId !== null
  )).length

  visibleRef.current = visible
  prefetchEnabledRef.current = prefetchEnabled
  campIdRef.current = threadId
  activeMembersRef.current = activeMembers
  memberByIdRef.current = memberById

  useEffect(() => {
    selectedAgentIdRef.current = selectedAgentId
  }, [selectedAgentId])
  useEffect(() => {
    snapshotRef.current = snapshot
  }, [snapshot])

  const acceptSnapshot = useCallback((
    conversationId: string,
    next: SingleChatSnapshot | null
  ): void => {
    if (
      !visibleRef.current
      || campIdRef.current !== threadId
      || currentConversationIdRef.current !== conversationId
    ) return
    if (next && snapshotRef.current?.conversation.id === conversationId
      && next.draft.revision < snapshotRef.current.draft.revision) return
    // Mutation projections own database drafts, not Runtime-local question state.
    // The authoritative singleChat.get always supplies an explicit list, including [].
    if (next && next.nativeInteractions === undefined && snapshotRef.current?.conversation.id === conversationId) {
      next = { ...next, nativeInteractions: snapshotRef.current.nativeInteractions }
    }
    snapshotRef.current = next
    setSnapshot(next)
    setError(null)
  }, [threadId])

  const refreshCurrent = useCallback((
    conversationId = currentConversationIdRef.current
  ): Promise<SingleChatSnapshot | null | undefined> => {
    if (
      !visibleRef.current
      || campIdRef.current !== threadId
      || !conversationId
      || currentConversationIdRef.current !== conversationId
      || !selectedAgentIdRef.current
    ) return Promise.resolve(undefined)

    const targetRequest: SingleChatTargetRequest = {
      agentId: selectedAgentIdRef.current,
      sequence: targetRequestSequenceRef.current
    }
    currentReadAgainRef.current = true
    const inFlight = currentReadInFlightRef.current
    if (
      inFlight
      && inFlight.conversationId === conversationId
      && inFlight.targetRequest.sequence === targetRequest.sequence
      && inFlight.targetRequest.agentId === targetRequest.agentId
      && inFlight.promise
    ) return inFlight.promise

    const currentRead = {
      conversationId,
      targetRequest,
      promise: null as Promise<SingleChatSnapshot | null | undefined> | null
    }
    currentReadInFlightRef.current = currentRead

    const reading = (async (): Promise<SingleChatSnapshot | null | undefined> => {
      let latest: SingleChatSnapshot | null | undefined
      while (
        currentReadInFlightRef.current === currentRead
        && currentReadAgainRef.current
      ) {
        currentReadAgainRef.current = false
        if (
          !visibleRef.current
          || campIdRef.current !== threadId
          || currentConversationIdRef.current !== currentRead.conversationId
          || !singleChatTargetRequestIsCurrent(
            currentRead.targetRequest,
            targetRequestSequenceRef.current,
            selectedAgentIdRef.current
          )
        ) break

        try {
          const loaded = await client.request<SingleChatSnapshot | null>(
            'singleChat.get',
            { conversationId: currentRead.conversationId }
          )
          const next = !loaded || (loaded.conversation.threadId === threadId
            && loaded.conversation.id === currentRead.conversationId) ? loaded : null
          if (
            currentReadInFlightRef.current === currentRead
            && visibleRef.current
            && campIdRef.current === threadId
            && currentConversationIdRef.current === currentRead.conversationId
            && singleChatTargetRequestIsCurrent(
              currentRead.targetRequest,
              targetRequestSequenceRef.current,
              selectedAgentIdRef.current
            )
            && !currentReadAgainRef.current
            && (!next || next.conversation.agentId === currentRead.targetRequest.agentId)
          ) {
            acceptSnapshot(currentRead.conversationId, next)
            latest = next
          }
        } catch (nextError) {
          if (
            currentReadInFlightRef.current === currentRead
            && visibleRef.current
            && campIdRef.current === threadId
            && currentConversationIdRef.current === currentRead.conversationId
            && singleChatTargetRequestIsCurrent(
              currentRead.targetRequest,
              targetRequestSequenceRef.current,
              selectedAgentIdRef.current
            )
            && !currentReadAgainRef.current
          ) {
            setError(readErrorMessage(nextError, uiAttribute('单聊暂时无法读取。')))
            latest = undefined
          }
        }
      }
      return latest
    })()
    currentRead.promise = reading
    const clearCurrentRead = (): void => {
      if (currentReadInFlightRef.current === currentRead) currentReadInFlightRef.current = null
    }
    void reading.then(clearCurrentRead, clearCurrentRead)
    return reading
  }, [acceptSnapshot, threadId])

  const refreshList = useCallback((): Promise<SingleChatConversationView[] | undefined> => {
    const scope = listReadScopeRef.current
    if (!scope || campIdRef.current !== threadId
      || (!visibleRef.current && !prefetchEnabledRef.current)) return Promise.resolve(undefined)
    scope.refreshAgain = true
    if (scope.pending) return scope.pending

    const reading = (async (): Promise<SingleChatConversationView[] | undefined> => {
      let latest: SingleChatConversationView[] | undefined
      while (scope === listReadScopeRef.current && campIdRef.current === threadId && scope.refreshAgain) {
        scope.refreshAgain = false
        try {
          const nextConversations = await client.request<SingleChatConversationView[]>('singleChat.list', { threadId })
          if (scope !== listReadScopeRef.current || campIdRef.current !== threadId) return undefined
          if (scope.refreshAgain) continue
          conversationsRef.current = nextConversations
          setConversations(nextConversations)
          latest = nextConversations
        } catch (nextError) {
          if (scope === listReadScopeRef.current && campIdRef.current === threadId
            && visibleRef.current && !scope.refreshAgain) {
            setError(readErrorMessage(nextError, uiAttribute('单聊列表暂时无法读取。')))
          }
        }
      }
      return latest
    })()
    scope.pending = reading
    void reading.then(() => { scope.pending = null })
    return reading
  }, [client, threadId])

  useEffect(() => {
    listReadScopeRef.current = { pending: null, refreshAgain: false }
    conversationsRef.current = []
    setConversations([])
    return () => { listReadScopeRef.current = null }
  }, [refreshList])

  useEffect(() => {
    // Keep automatic entry reads behind the formal workspace snapshot.
    // An open panel still performs its own user-requested read below.
    if (prefetchEnabled && !visibleRef.current) void refreshList()
  }, [prefetchEnabled, refreshList])

  useEffect(() => {
    if (!visible) {
      openedThread.current = null
      ++targetRequestSequenceRef.current
      currentReadAgainRef.current = false
      return
    }
    // Freeze manual selection at open. New private replies update the dot only.
    const unreadAtOpen = latestUnread.current
    const requestSequence = ++targetRequestSequenceRef.current
    const requestIsCurrent = (): boolean => (
      visibleRef.current
      && campIdRef.current === threadId
      && requestSequence === targetRequestSequenceRef.current
    )
    followLatestRef.current = true
    setPreparingAttachments([])
    currentConversationIdRef.current = null
    snapshotRef.current = null
    setSnapshot(null)
    setError(null)
    loadingRef.current = true
    setLoading(true)
    void (async () => {
      try {
        const nextConversations = await refreshList()
        if (!nextConversations || !requestIsCurrent()) return
        const availableMembers = activeMembersRef.current
        const availableMemberById = memberByIdRef.current
        if (target && (!availableMemberById.has(target.agentId)
          || !nextConversations.some((conversation) => conversation.id === target.conversationId
            && conversation.agentId === target.agentId))) {
          throw new Error(uiAttribute('原单聊已结束或来源不可用。'))
        }
        let agentId = target?.agentId ?? singleChatOpeningAgent(
          selectedAgentIdRef.current, openedThread.current === threadId, unreadAtOpen, nextConversations
        )
        openedThread.current = threadId
        if (!agentId || !availableMemberById.has(agentId)) {
          agentId = nextConversations.find((conversation) => availableMemberById.has(conversation.agentId))?.agentId
            ?? availableMembers.find((member) => member.isDefaultLead)?.agentId
            ?? availableMembers[0]?.agentId
            ?? null
        }
        if (!requestIsCurrent()) return
        selectedAgentIdRef.current = agentId
        setSelectedAgentId(agentId)
        const conversation = agentId
          ? nextConversations.find((candidate) => candidate.agentId === agentId
            && (!target || candidate.id === target.conversationId)) ?? null
          : null
        currentConversationIdRef.current = conversation?.id ?? null
        if (conversation) await refreshCurrent(conversation.id)
      } catch (nextError) {
        if (requestIsCurrent()) setError(readErrorMessage(nextError, uiAttribute('无法打开原单聊。')))
      } finally {
        if (requestIsCurrent()) {
          loadingRef.current = false
          setLoading(false)
        }
      }
    })()
    return () => {
      ++targetRequestSequenceRef.current
      currentReadAgainRef.current = false
    }
  // Only actual target eligibility changes should repeat the panel-open list read.
  }, [activeMemberIdsKey, threadId, refreshCurrent, refreshList, target, visible])

  const pollingRequired = singleChatSnapshotNeedsPolling(currentSnapshot)
  useEffect(() => {
    const conversationId = currentSnapshot?.conversation.id ?? null
    if (!visible || !conversationId || !pollingRequired) return
    return startSingleChatPolling(
      conversationId,
      refreshCurrent,
      (callback, delayMs) => window.setTimeout(callback, delayMs),
      (timer) => window.clearTimeout(timer)
    )
  }, [currentSnapshot?.conversation.id, pollingRequired, refreshCurrent, visible])

  useEffect(() => {
    return client.onEvent?.((event) => {
      const target = singleChatChangeRefreshTarget(
        event,
        threadId,
        currentConversationIdRef.current,
        visibleRef.current
      )
      if (target === 'current-conversation') {
        void refreshCurrent().catch(() => undefined)
      } else if (target === 'conversation-list') {
        void refreshList().catch(() => undefined)
      }
    })
  }, [threadId, client, refreshCurrent, refreshList])

  useEffect(() => {
    return client.onInvalidated?.(() => {
      void refreshList().catch(() => undefined)
      void refreshCurrent().catch(() => undefined)
    })
  }, [client, refreshCurrent, refreshList])

  useEffect(() => {
    if (!visible || !activeRun) return
    setNow(new Date().toISOString())
    const interval = window.setInterval(() => setNow(new Date().toISOString()), 1_000)
    return () => window.clearInterval(interval)
  }, [activeRun?.id, visible])

  useEffect(() => {
    if (!visible || (!mobile && !focusPanel.current)) return
    focusPanel.current = false
    panelRef.current?.focus({ preventScroll: true })
  }, [visible, mobile])

  useEffect(() => {
    if (!visible) return
    if (!followLatestRef.current) return
    const viewport = viewportRef.current
    if (viewport) viewport.scrollTop = viewport.scrollHeight
  }, [currentSnapshot?.conversation.id, currentSnapshot?.conversation.lastMessageSequence, activeRun?.executionEvidenceCount, sending, visible])

  useLayoutEffect(() => {
    const viewport = viewportRef.current
    const transcript = viewport?.querySelector('.single-chat-transcript')
    if (!visible || !viewport || !transcript || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (followLatestRef.current) viewport.scrollTop = viewport.scrollHeight
    })
    observer.observe(transcript)
    observer.observe(viewport)
    return () => observer.disconnect()
  }, [currentSnapshot?.conversation.id, visible])

  useEffect(() => {
    if (!onVisibleNotificationSources) return
    let frame: number | null = null
    const publish = (): void => {
      frame = null
      const viewport = viewportRef.current
      const canObserve = visible && currentSnapshot !== null && viewport !== null
        && document.visibilityState === 'visible' && document.hasFocus()
      const campTurnIds = new Set<string>()
      const agentRunIds = new Set<string>()
      const terminalRunIds = new Set(currentSnapshot?.agentRuns
        .filter(run => !NON_TERMINAL_RUNS.has(run.status)).map(run => run.id) ?? [])
      const approvalIds = new Set<string>()
      if (canObserve && viewport) {
        const bounds = viewport.getBoundingClientRect()
        for (const node of viewport.querySelectorAll<HTMLElement>('[data-notification-turn-id]')) {
          if (node.getClientRects().length && rectanglesOverlap(node.getBoundingClientRect(), bounds)) {
            campTurnIds.add(node.dataset.notificationTurnId!)
          }
        }
        for (const node of viewport.querySelectorAll<HTMLElement>('[data-notification-run-id]')) {
          const runId = node.dataset.notificationRunId!
          if (terminalRunIds.has(runId) && node.getClientRects().length
            && rectanglesOverlap(node.getBoundingClientRect(), bounds)) agentRunIds.add(runId)
        }
        for (const node of approvalRef.current?.querySelectorAll<HTMLElement>('[data-approval-id]') ?? []) {
          if (node.getClientRects().length && rectanglesOverlap(node.getBoundingClientRect(), {
            top: 0, right: window.innerWidth, bottom: window.innerHeight, left: 0
          })) approvalIds.add(node.dataset.approvalId!)
        }
      }
      const sources: VisibleNotificationSources = { threadId,
        conversationId: currentSnapshot?.conversation.id ?? null, surfaceVisible: canObserve,
        snapshotSequence: 0, messageIds: [], campTurnIds: [...campTurnIds].sort(),
        agentRunIds: [...agentRunIds].sort(), approvalIds: [...approvalIds].sort() }
      const signature = JSON.stringify(sources)
      if (signature !== lastVisibleSources.current) {
        lastVisibleSources.current = signature
        onVisibleNotificationSources(sources)
      }
    }
    const schedule = (): void => { if (frame === null) frame = window.requestAnimationFrame(publish) }
    const viewport = viewportRef.current
    const observer = new MutationObserver(schedule)
    if (panelRef.current) observer.observe(panelRef.current, { subtree: true, childList: true, attributes: true })
    schedule()
    viewport?.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    window.addEventListener('focus', schedule)
    document.addEventListener('visibilitychange', schedule)
    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame)
      observer.disconnect()
      viewport?.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('focus', schedule)
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [threadId, currentSnapshot, onVisibleNotificationSources, visible])

  useEffect(() => {
    if (!visible || !notificationFocus?.active || notificationFocus.approvalId || notificationFocus.interactionId
      || currentSnapshot?.conversation.id !== notificationFocus.conversationId) return
    const node = viewportRef.current?.querySelector<HTMLElement>(
      `[data-single-chat-run-id="${CSS.escape(notificationFocus.agentRunId ?? '')}"]`)
    if (!node) return
    node.scrollIntoView({ block: 'center', behavior: 'auto' })
    node.focus({ preventScroll: true })
    if (document.activeElement === node) onNotificationFocusPresented?.(notificationFocus.requestId)
  }, [currentSnapshot, notificationFocus, onNotificationFocusPresented, visible])

  const performPendingReturn = async (transfer: PendingReturnRecovery): Promise<void> => {
    if (leaveLeaseCountRef.current > 0 || returnRequestInFlightRef.current) return
    const { snapshot: current, item, editToken, commandId } = transfer
    returnRequestInFlightRef.current = true
    returningPendingRef.current = true
    setReturningPending(true)
    setPendingReturnRecovery(null)
    if (composerRef.current) composerRef.current.disabled = true
    let uncertain = false
    try {
      let result: StoredCommandResult
      try {
        result = await client.request<StoredCommandResult>('singleChat.pendingInputs.edit', {
          commandId, command: { threadId: current.conversation.threadId,
            conversationId: item.conversationId, pendingInputId: item.id, expectedRevision: item.revision,
            editToken, action: { type: 'return_to_composer', expectedDraftRevision: current.draft.revision } }
        })
      } catch {
        // The body lives in the durable command result, not the attachment-only
        // Draft. Retry this exact command to recover a lost successful response.
        uncertain = true
        setPendingReturnRecovery(transfer)
        throw new Error(uiAttribute('移回结果尚未确认，请重试恢复消息。当前输入已保留。'))
      }
      if (result.status === 'rejected') throw new Error(resultMessage(result))
      const body = resultPayloadString(result, 'body') ?? ''
      const returnedDraft = result.payload.draft as unknown as SingleChatSnapshot['draft']
      const key = `${current.conversation.threadId}:${item.conversationId}`
      if (currentConversationIdRef.current === item.conversationId) inputHistory.reset()
      setBodyDrafts((drafts) => ({ ...drafts, [key]: body }))
      if (currentConversationIdRef.current === item.conversationId) {
        const latest = snapshotRef.current?.conversation.id === item.conversationId ? snapshotRef.current : current
        acceptMutationSnapshot({ ...latest, draft: returnedDraft,
          pendingInputs: { ...latest.pendingInputs,
            items: latest.pendingInputs.items.filter((entry) => entry.id !== item.id),
            editSession: latest.pendingInputs.editSession?.pendingInputId === item.id ? null : latest.pendingInputs.editSession } })
        setPreparingAttachments([])
        setError(null)
        window.requestAnimationFrame(() => composerRef.current?.focus())
      }
    } finally {
      returnRequestInFlightRef.current = false
      if (!uncertain) {
        returningPendingRef.current = false
        setReturningPending(false)
        if (composerRef.current) composerRef.current.disabled = false
      }
    }
  }

  const returnPendingInputToComposer = async (item: SingleChatPendingInputView, editToken: string | null): Promise<void> => {
    const current = snapshotRef.current
    if (!current || current.conversation.id !== item.conversationId || returningPendingRef.current
      || sending || ending || quoteOperationCount.current > 0 || preparingAttachments.some((entry) => !entry.error)) return
    await performPendingReturn({ snapshot: current, item, editToken, commandId: newCommandId() })
  }

  const acceptMutationSnapshot = (next: SingleChatSnapshot): void => {
    acceptSnapshot(next.conversation.id, next)
    void refreshCurrent(next.conversation.id)
  }

  const openConversation = async (
    agentId: string,
    targetRequest: SingleChatTargetRequest = {
      agentId,
      sequence: targetRequestSequenceRef.current
    }
  ): Promise<SingleChatSnapshot | null> => {
    const result = await client.request<StoredCommandResult>('singleChat.open', {
      commandId: newCommandId(),
      command: { threadId, agentId }
    })
    if (
      !visibleRef.current
      || campIdRef.current !== threadId
      || !singleChatTargetRequestIsCurrent(
        targetRequest,
        targetRequestSequenceRef.current,
        selectedAgentIdRef.current
      )
    ) return null
    if (result.status === 'rejected') throw new Error(resultMessage(result))
    const conversationId = resultPayloadString(result, 'conversationId')
    if (!conversationId) throw new Error(uiAttribute('单聊已打开，但未返回对话标识。'))
    currentConversationIdRef.current = conversationId
    await refreshList()
    const next = await refreshCurrent(conversationId)
    if (!singleChatTargetRequestIsCurrent(
      targetRequest,
      targetRequestSequenceRef.current,
      selectedAgentIdRef.current
    )) return null
    if (!next || next.conversation.id !== conversationId) {
      throw new Error(uiAttribute('单聊已不在当前会话中。'))
    }
    return next
  }

  const chooseTarget = async (agentId: string): Promise<void> => {
    if (returningPendingRef.current) return
    const targetRequest: SingleChatTargetRequest = {
      agentId,
      sequence: ++targetRequestSequenceRef.current
    }
    const requestIsCurrent = (): boolean => visibleRef.current
      && campIdRef.current === threadId
      && singleChatTargetRequestIsCurrent(
        targetRequest,
        targetRequestSequenceRef.current,
        selectedAgentIdRef.current
      )
    followLatestRef.current = true
    setPreparingAttachments([])
    selectedAgentIdRef.current = agentId
    setSelectedAgentId(agentId)
    currentConversationIdRef.current = null
    currentReadAgainRef.current = false
    snapshotRef.current = null
    setSnapshot(null)
    setError(null)
    loadingRef.current = true
    setLoading(true)
    try {
      await openConversation(agentId, targetRequest)
    } catch (nextError) {
      if (requestIsCurrent()) setError(readErrorMessage(nextError, uiAttribute('无法打开这段单聊。')))
    } finally {
      if (requestIsCurrent()) {
        loadingRef.current = false
        setLoading(false)
      }
    }
  }

  const prepareFiles = async (files: File[]): Promise<void> => {
    if (returningPendingRef.current) return
    const agentId = selectedAgentIdRef.current
    if (
      !agentId
      || !singleChatConversationReady(snapshotRef.current, agentId, loadingRef.current)
      || ending
      || files.length === 0
    ) return
    const pending = files.map((file) => ({ id: newCommandId(), name: file.name, error: null }))
    setPreparingAttachments((current) => [...current, ...pending])
    setError(null)
    let current = snapshotRef.current?.conversation.agentId === agentId
      ? snapshotRef.current
      : null
    try {
      if (!current) current = await openConversation(agentId)
      if (!current) throw new Error(uiAttribute('单聊已不在当前会话中。'))
      for (const [index, file] of files.entries()) {
        const item = pending[index]
        try {
          const next = await client.singleChatAttachments.prepare(
            current.conversation.id,
            current.draft.revision,
            file
          )
          current = next
          acceptMutationSnapshot(next)
          setPreparingAttachments((items) => items.filter(({ id }) => id !== item.id))
        } catch (nextError) {
          const message = readErrorMessage(nextError, uiAttribute('附件处理失败，请移除后重试。'))
          setPreparingAttachments((items) => items.map((candidate) => (
            candidate.id === item.id ? { ...candidate, error: message } : candidate
          )))
        }
      }
    } catch (nextError) {
      const message = readErrorMessage(nextError, uiAttribute('无法为这段单聊添加附件。'))
      setPreparingAttachments((items) => items.map((candidate) => (
        pending.some(({ id }) => id === candidate.id) ? { ...candidate, error: message } : candidate
      )))
    }
  }

  const clearAttachmentDragState = (): void => {
    if (dragLeaveTimer.current !== null) {
      window.clearTimeout(dragLeaveTimer.current)
      dragLeaveTimer.current = null
    }
    if (dragActivityTimer.current !== null) {
      window.clearTimeout(dragActivityTimer.current)
      dragActivityTimer.current = null
    }
    setAttachmentDragState(null)
  }

  const keepAttachmentDragActive = (): void => {
    if (dragActivityTimer.current !== null) window.clearTimeout(dragActivityTimer.current)
    dragActivityTimer.current = window.setTimeout(() => {
      dragActivityTimer.current = null
      clearAttachmentDragState()
    }, 1_200)
  }

  const attachmentDropBlocked = !currentTargetReady || ending || sending || quoteBusy
    || returningPending || preparingAttachments.some((item) => !item.error)

  const enterAttachmentDropSurface = (event: ReactDragEvent<HTMLElement>): void => {
    const kind = attachmentDragKind(event.dataTransfer)
    if (!kind) return
    event.stopPropagation()
    if (attachmentDropBlocked) {
      event.dataTransfer.dropEffect = 'none'
      return
    }
    event.preventDefault()
    if (dragLeaveTimer.current !== null) {
      window.clearTimeout(dragLeaveTimer.current)
      dragLeaveTimer.current = null
    }
    keepAttachmentDragActive()
    setAttachmentDragState(kind)
  }

  const continueAttachmentDrop = (event: ReactDragEvent<HTMLElement>): void => {
    const kind = attachmentDragKind(event.dataTransfer)
    if (!kind) return
    event.stopPropagation()
    if (attachmentDropBlocked) {
      event.dataTransfer.dropEffect = 'none'
      clearAttachmentDragState()
      return
    }
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    if (dragLeaveTimer.current !== null) {
      window.clearTimeout(dragLeaveTimer.current)
      dragLeaveTimer.current = null
    }
    keepAttachmentDragActive()
    if (attachmentDragState !== kind) setAttachmentDragState(kind)
  }

  const leaveAttachmentDropSurface = (event: ReactDragEvent<HTMLElement>): void => {
    if (!dataTransferContainsFiles(event.dataTransfer)) return
    event.stopPropagation()
    event.preventDefault()
    if (dragLeaveTimer.current !== null) window.clearTimeout(dragLeaveTimer.current)
    dragLeaveTimer.current = window.setTimeout(() => {
      dragLeaveTimer.current = null
      setAttachmentDragState(null)
    }, 24)
  }

  const dropAttachments = (event: ReactDragEvent<HTMLElement>): void => {
    if (!dataTransferContainsFiles(event.dataTransfer)) return
    event.preventDefault()
    event.stopPropagation()
    if (attachmentDropBlocked) {
      event.dataTransfer.dropEffect = 'none'
      clearAttachmentDragState()
      return
    }
    const files = droppedAttachmentInputs(event.dataTransfer).map(({ file }) => file)
    clearAttachmentDragState()
    if (files.length === 0) return
    void prepareFiles(files)
  }

  useEffect(() => {
    if (attachmentDropBlocked) clearAttachmentDragState()
  }, [attachmentDropBlocked])

  useEffect(() => () => {
    if (dragLeaveTimer.current !== null) window.clearTimeout(dragLeaveTimer.current)
    if (dragActivityTimer.current !== null) window.clearTimeout(dragActivityTimer.current)
  }, [])

  const removeDraftAttachment = async (attachmentId: string): Promise<void> => {
    if (returningPendingRef.current) return
    const current = snapshotRef.current
    if (
      !current
      || !singleChatConversationReady(current, selectedAgentIdRef.current, loadingRef.current)
      || ending
    ) return
    setError(null)
    try {
      const next = await client.singleChatAttachments.remove(
        current.conversation.id,
        current.draft.revision,
        attachmentId
      )
      acceptMutationSnapshot(next)
    } catch (nextError) {
      setError(readErrorMessage(nextError, uiAttribute('附件未能移除，请重试。')))
    }
  }

  const mutateDraftQuote = (action: MessageQuoteAction): Promise<string | undefined> => {
    if (returningPendingRef.current) return Promise.reject(new Error('quote.owner_unavailable'))
    const owner = snapshotRef.current?.conversation.id
    const commandId = newCommandId()
    if (!owner || owner !== currentSnapshot?.conversation.id) return Promise.reject(new Error('quote.owner_unavailable'))
    inputHistory.adopt()
    const structural = action.type !== 'set_user_note'
    if (structural) {
      quoteOperationCount.current += 1
      setQuoteBusy(true)
    }
    const operation = quoteTailRef.current.then(async () => {
      const current = snapshotRef.current
      if (!current || current.conversation.id !== owner || currentConversationIdRef.current !== owner) throw new Error('quote.owner_unavailable')
      const next = await client.request<SingleChatSnapshot>('messageQuotes.mutateDraft', {
        commandId, command: { threadId, conversationId: owner, expectedRevision: current.draft.revision, action }
      })
      acceptSnapshot(owner, next)
      return action.type === 'add' ? next.draft.quotes.at(-1)?.quoteId : undefined
    })
    quoteTailRef.current = operation.then(() => undefined, () => undefined)
    return operation.finally(() => {
      if (structural) {
        quoteOperationCount.current -= 1
        setQuoteBusy(quoteOperationCount.current > 0)
      }
    })
  }

  const quoteNotes = useQuoteNotes(currentSnapshot?.conversation.id ?? '', currentSnapshot?.draft.quotes ?? [], mutateDraftQuote)
  const hasSendableInput = Boolean(inputHistory.value.trim() || quoteNotes.count
    || (!currentSnapshot?.draft.quotes?.length && currentSnapshot?.draft.attachments.length))
  const sendDisabled = !hasSendableInput || !selectedMember || !currentTargetReady || sending
    || returningPending || ending || quoteBusy || preparingAttachments.some((item) => !item.error)
  const quoteEditor = useQuoteEditor({
    notes: quoteNotes,
    client,
    onFocus: () => {
      const input = composerRef.current
      if (!input || !visibleRef.current) return
      input.focus()
      input.setSelectionRange(input.value.length, input.value.length)
    },
    onSend: mobile || !visible || sendDisabled ? undefined : () => composerRef.current?.form?.requestSubmit()
  })

  const send = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (returningPendingRef.current || sendDisabled) return
    const body = inputHistory.value.trim()
    const agentId = selectedAgentIdRef.current
    if (
      !agentId
      || !singleChatConversationReady(snapshotRef.current, agentId, loadingRef.current)
    ) return
    followLatestRef.current = true
    setSending(true)
    setError(null)
    try {
      const owner = snapshotRef.current?.conversation.id ?? null
      if (!await quoteNotes.flush()) return
      if (owner !== currentConversationIdRef.current || agentId !== selectedAgentIdRef.current) return
      const current = snapshotRef.current?.conversation.agentId === agentId
        ? snapshotRef.current
        : await openConversation(agentId)
      if (!current) throw new Error(uiAttribute('无法打开这段单聊。'))
      if (!body && !current.draft.quotes?.some(q => q.userNote)
        && (current.draft.quotes?.length || !current.draft.attachments.length)) return
      inputHistory.adopt()
      const result = await client.request<StoredCommandResult>('singleChat.send', {
        commandId: newCommandId(),
        command: {
          threadId,
          conversationId: current.conversation.id,
          body,
          draftRevision: current.draft.revision
        }
      })
      if (result.status === 'rejected') throw new Error(resultMessage(result))
      setDraft('')
      setPreparingAttachments([])
      await refreshCurrent(current.conversation.id)
    } catch (nextError) {
      setError(readErrorMessage(nextError, uiAttribute('消息未发送，请重试。')))
    } finally {
      setSending(false)
    }
  }

  const stopCurrentRun = async (): Promise<void> => {
    const run = activeRun
    const current = snapshotRef.current
    if (
      !run
      || !current
      || !singleChatConversationReady(current, selectedAgentIdRef.current, loadingRef.current)
      || current.conversation.activeAgentRunId !== run.id
      || cancelling
    ) return
    setCancelling(true)
    setError(null)
    const commandId = newCommandId()
    try {
      const result = await client.request<StoredCommandResult>('agentRuns.cancel', {
        commandId,
        command: { threadId, agentRunId: run.id, expectedVersion: run.version }
      })
      if (result.status === 'rejected') {
        throw new Error(resultMessage(result))
      }
      await refreshCurrent(current.conversation.id)
    } catch (nextError) {
      if (currentConversationIdRef.current === current.conversation.id) {
        setError(readErrorMessage(nextError, uiAttribute('停止请求未完成，请重试。')))
      }
    } finally {
      setCancelling(false)
    }
  }

  const endConversation = async (target: SingleChatEndTarget): Promise<void> => {
    if (ending) return
    setEnding(true)
    setError(null)
    try {
      const result = await client.request<StoredCommandResult>('singleChat.end', {
        commandId: newCommandId(),
        command: singleChatEndCommand(target)
      })
      if (result.status === 'rejected') throw new Error(resultMessage(result))
      if (skipEndConfirmation) storeBoolean(END_CONFIRMATION_STORAGE_KEY, true)
      setEndDialogOpen(false)
      setEndTarget(null)
      if (
        campIdRef.current === target.threadId
        && currentConversationIdRef.current === target.conversationId
      ) {
        setPreparingAttachments([])
        currentConversationIdRef.current = null
        currentReadAgainRef.current = false
        snapshotRef.current = null
        setSnapshot(null)
      }
      if (campIdRef.current === target.threadId) {
        const remainingConversations = conversationsRef.current.filter((conversation) => (
          conversation.id !== target.conversationId
        ))
        conversationsRef.current = remainingConversations
        setConversations(remainingConversations)
        await refreshList()
      }
    } catch (nextError) {
      setError(readErrorMessage(nextError, uiAttribute('单聊未结束，请重试。')))
    } finally {
      setEnding(false)
    }
  }

  const requestEnd = (): void => {
    const current = snapshotRef.current
    const agentId = selectedAgentIdRef.current
    if (
      !current
      || !singleChatConversationReady(current, agentId, loadingRef.current)
      || current.conversation.id !== currentConversationIdRef.current
    ) return
    const target = singleChatEndTargetFromSnapshot(
      current,
      memberByIdRef.current.get(current.conversation.agentId)?.displayName ?? uiAttribute('这位队员')
    )
    if (safeStoredBoolean(END_CONFIRMATION_STORAGE_KEY)) {
      void endConversation(target)
      return
    }
    setEndTarget(target)
    setSkipEndConfirmation(false)
    setEndDialogOpen(true)
  }

  const entries = (
    <div className="camp-detail-entries" role="group" aria-label={uiAttribute("单聊入口")}>
      <button
        ref={triggerRef}
        className="camp-detail-entry"
        type="button"
        data-detail="single-chat"
        aria-label={unreadReply ? uiAttribute('{0}，有新的单聊回复', copy.singleChat) : undefined}
        aria-expanded={visible}
        aria-controls={panelId}
        aria-haspopup="dialog"
        onClick={(event) => {
          if (visible) {
            onClose()
            return
          }
          focusPanel.current = event.detail === 0
          onOpen()
        }}
      >
        {unreadReply && <i className="single-chat-unread-dot" aria-hidden="true" />}
        {runningCount > 0
          ? <span className="camp-loading-spinner" role="img" aria-label={uiAttribute("{0} 段单聊正在回复", String(runningCount))} />
          : <SingleChatGlyph />}
        <span className="camp-detail-entry-copy">
          <span>{copy.singleChat}</span>
          {conversations.length > 0 && <small>{conversations.length}</small>}
        </span>
        <span className="compact-header-hint" aria-hidden="true" title={unreadReply ? uiAttribute('{0}，有新的单聊回复', copy.singleChatTitle) : copy.singleChatTitle} />
      </button>
    </div>
  )

  const inSingleChat = (target: EventTarget | null): boolean => visible && target instanceof Node && Boolean(panelRef.current?.contains(target))
  useShortcutAction('composer', target => { if (!inSingleChat(target)) return false; composerRef.current?.focus() }, currentTargetReady && !sending && !ending, 100)
  useShortcutAction('attach', target => { if (!inSingleChat(target)) return false; fileInputRef.current?.click() }, !!selectedMember && currentTargetReady && !sending && !returningPending && !ending && !quoteBusy && !preparingAttachments.some(item => !item.error), 100)
  useShortcutAction('latest', target => {
    if (!inSingleChat(target) || !viewportRef.current) return false
    followLatestRef.current = true
    viewportRef.current.scrollTop = viewportRef.current.scrollHeight
  }, !!currentSnapshot, 100)

  return <>
    {!mobile && (entryHost ? createPortal(entries, entryHost.querySelector('[data-detail-slot="single-chat"]') ?? entryHost) : <div className="camp-detail-entry-fallback">{entries}</div>)}
    <aside
      ref={panelRef}
      id={panelId}
      data-single-chat-owner={currentSnapshot?.conversation.id}
      className={`single-chat-popover${attachmentDragState ? ' is-dragging-attachments' : ''}`}
      role="dialog"
      aria-modal={false}
      aria-labelledby={`${panelId}-title`}
      tabIndex={-1}
      hidden={!visible}
      onDragEnter={enterAttachmentDropSurface}
      onDragOver={continueAttachmentDrop}
      onDragLeave={leaveAttachmentDropSurface}
      onDrop={dropAttachments}
    >
      <header className="single-chat-heading">
        <SingleChatGlyph />
        <strong id={`${panelId}-title`}>{copy.singleChatTitle}</strong>
        <span><UiText zh={"当前会话"} /></span>
        <ThreadPanelCollapseButton label={uiAttribute("收起单聊")} mobile={mobile} onDismiss={dismiss} />
      </header>

      <div className="single-chat-target-bar">
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button className={`single-chat-target-trigger${selectedMember ? '' : ' no-target'}`} type="button" disabled={activeMembers.length === 0 || ending || returningPending || sending || quoteBusy || preparingAttachments.some((item) => !item.error)}>
              {selectedMember && <MemberAvatar agentId={selectedMember.agentId} avatarRef={selectedMember.avatarRef} displayName={selectedMember.displayName} size="mention" decorative />}
              <span className="single-chat-target-copy">
                <strong>{selectedMember?.displayName ?? uiAttribute("选择单聊对象")}</strong>
                <small>{selectedMember?.teamRole ?? uiAttribute("当前会话中的队员")}</small>
              </span>
              <span className="single-chat-target-chevron"><ChevronGlyph /></span>
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content onCloseAutoFocus={(event) => event.preventDefault()} className="single-chat-target-menu" sideOffset={6} align="start" collisionPadding={12}>
              <div className="single-chat-target-menu-heading">
                <strong><UiText zh={"选择单聊对象"} /></strong>
                <span><UiText zh={"单聊正文不会进入公屏"} /></span>
              </div>
              {activeMembers.map((member) => (
                <DropdownMenu.Item className="single-chat-target-option" key={member.agentId} onSelect={() => void chooseTarget(member.agentId)}>
                  <MemberAvatar agentId={member.agentId} avatarRef={member.avatarRef} displayName={member.displayName} size="mention" decorative />
                  <span className="single-chat-target-option-copy">
                    <strong>{member.displayName}</strong>
                    <span>{member.teamRole}</span>
                  </span>
                  {selectedAgentId === member.agentId && <span className="single-chat-target-current" aria-label={uiAttribute("当前对象")}><CheckGlyph /></span>}
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
        <span className="single-chat-private-label"><LockGlyph /><UiText zh={"仅你可见"} /></span>
        <button className="single-chat-end-button" type="button" disabled={!snapshot || !currentTargetReady || returningPending || ending} aria-busy={ending && !endTarget} aria-label={selectedMember ? uiAttribute("结束与{0}的单聊", String(selectedMember.displayName)) : uiAttribute("结束单聊")} onClick={requestEnd}>
          <BusyLabel busy={ending && !endTarget}>{uiAttribute("结束")}</BusyLabel>
        </button>
      </div>

      <div className="single-chat-reading-surface">
      <section
        ref={viewportRef}
        className="single-chat-viewport"
        aria-label={selectedMember ? uiAttribute("与{0}的单聊消息", String(selectedMember.displayName)) : uiAttribute("单聊消息")}
        onScroll={() => {
          const viewport = viewportRef.current
          if (!viewport) return
          followLatestRef.current = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight < 72
        }}
      >
        <div className="single-chat-transcript">
          {loading && <div className="single-chat-empty" role="status"><span className="single-chat-spinner" /><strong><UiText zh={"正在打开单聊"} /></strong></div>}
          {!loading && !selectedMember && <div className="single-chat-empty"><strong><UiText zh={"当前没有可单聊的队员"} /></strong><span><UiText zh={"队员回到当前会话后即可开始单聊。"} /></span></div>}
          {!loading && !sending && selectedMember && !currentSnapshot && <div className="single-chat-empty"><strong><UiText zh={"和 "} />{selectedMember.displayName}<UiText zh={" 单独聊聊"} /></strong><span><UiText zh={"发送第一条消息开始这段对话。"} /></span></div>}
          {!sending && currentSnapshot && currentSnapshot.messages.length === 0 && <div className="single-chat-empty"><strong><UiText zh={"和 "} />{selectedMember?.displayName}<UiText zh={" 单独聊聊"} /></strong><span><UiText zh={"发送第一条消息开始这段对话。"} /></span></div>}
          {currentSnapshot && <SingleChatTranscript snapshot={currentSnapshot} now={now} cancelling={cancelling} onNotify={onNotify} />}
          {sending && !activeRun && <div className="process-action current single-chat-send-feedback" role="status">
            <span className="process-spinner" aria-hidden="true" /><RunningText text={uiAttribute("准备中…")} />
          </div>}
        </div>
      </section>

      <ReturnToLatest
        viewportRef={viewportRef}
        ownerKey={threadId + ':' + (currentSnapshot?.conversation.id ?? selectedAgentId)}
        contentRevision={String(currentSnapshot?.conversation.lastMessageSequence ?? 0) + ':' + (activeRun?.executionEvidenceCount ?? 0)}
        scope="single"
        enabled={visible && currentSnapshot !== null}
        onLatest={() => { followLatestRef.current = true }}
      />
      </div>
      {currentSnapshot && <ApprovalDock
        approvals={currentSnapshot.approvals} profileById={profileById} busy={busy}
        interactions={currentSnapshot.nativeInteractions ?? []} threadId={threadId} conversationId={currentSnapshot.conversation.id} onNotice={onNotify}
        agentRuns={currentSnapshot.agentRuns.map(run => ({ id: run.id, agentId: currentSnapshot.conversation.agentId }))}
        onRespond={async (interaction, answer) => {
          const result = await client.request<import('@contracts').NativeInteractionResult>('nativeInteractions.respond', {
            commandId: newCommandId(), threadId, agentRunId: interaction.agentRunId,
            executionEpoch: interaction.executionEpoch, interactionId: interaction.id, answer
          })
          void refreshCurrent().catch(() => undefined)
          return result
        }}
        onResolve={onResolveApproval} containerRef={approvalRef}
        focusRequest={notificationFocus?.active && (notificationFocus.approvalId || notificationFocus.interactionId) ? notificationFocus.requestId : null}
        focusApprovalId={notificationFocus?.interactionId ?? notificationFocus?.approvalId ?? null}
        onFocusPresented={onNotificationFocusPresented}
      />}

      {currentSnapshot && (
        <SingleChatPendingQueue
          snapshot={currentSnapshot}
          busyOutside={sending || ending || quoteBusy || returningPending || leaving || preparingAttachments.some((item) => !item.error)}
          onRefresh={async () => {
            await refreshCurrent()
          }}
          onNotify={onNotify}
          onReturnToComposer={returnPendingInputToComposer}
        />
      )}

      {currentSnapshot && <MessageQuoteSelectionToolbar key={currentSnapshot.conversation.id}
        ownerKey={`single_chat:${currentSnapshot.conversation.id}`} messages={currentSnapshot.messages}
        disabled={!visible || sending || quoteBusy || returningPending || preparingAttachments.some((item) => !item.error)}
        editor={quoteEditor} onAdd={(selection) => mutateDraftQuote({ type: 'add', selection })} />}
      <form className="composer single-chat-composer" onSubmit={(event) => void send(event)}>
        <div className={`composer-box single-chat-composer-box${activeRun ? ' is-running' : ''}`}>
          <div className="composer-input">
            {((currentSnapshot?.draft.attachments.length ?? 0) > 0 || preparingAttachments.length > 0) && (
              <SingleChatAttachmentStrip>
                {currentSnapshot?.draft.attachments.map((attachment) => (
                  <AttachmentCard
                    attachment={attachment}
                    locator={{
                      owner: 'single_chat_composer',
                      threadId,
                      conversationId: currentSnapshot.conversation.id,
                      attachmentRefId: attachment.id
                    }}
                    onNotify={onNotify}
                    presentation="composer"
                    key={attachment.id}
                    onRemove={() => void removeDraftAttachment(attachment.id)}
                  />
                ))}
                {preparingAttachments.map((item) => (
                  <SingleChatAttachmentPlaceholder
                    item={item}
                    key={item.id}
                    onRemove={item.error
                      ? () => setPreparingAttachments((current) => current.filter(({ id }) => id !== item.id))
                      : undefined}
                  />
                ))}
              </SingleChatAttachmentStrip>
            )}
            <MessageQuotes key={currentSnapshot?.conversation.id ?? 'empty'} quotes={currentSnapshot?.draft.quotes ?? []}
              editor={quoteEditor} disabled={sending || returningPending || quoteBusy} onReveal={revealPrivateQuote}
              onRemove={quoteId => mutateDraftQuote({ type: 'remove', quoteId })} />
            <label className="sr-only" htmlFor={`${panelId}-composer`}><UiText zh={"发送单聊消息"} /></label>
            <textarea
              ref={composerRef}
              id={`${panelId}-composer`}
              value={inputHistory.value}
              disabled={!selectedMember || !currentTargetReady || sending || returningPending || ending}
              placeholder={selectedMember ? uiAttribute("给 {0} 发消息…", String(selectedMember.displayName)) : uiAttribute("选择一位队员后开始单聊")}
              onChange={(event) => inputHistory.edit(event.target.value)}
              onPaste={(event) => {
                const files = Array.from(event.clipboardData.files)
                if (files.length > 0) {
                  event.preventDefault()
                  void prepareFiles(files)
                  return
                }
                const input = event.currentTarget
                const { value, selectionStart, selectionEnd, ownerDocument } = input
                const padded = padPastedWebLink(event.clipboardData.getData('text/plain'),
                  value[selectionStart - 1] ?? '', value[selectionEnd] ?? '')
                if (!padded || ownerDocument.activeElement !== input) return
                // Insert an escaped text fragment as a single native edit.
                // insertText coalesces with the previous typing for Undo.
                const fragment = ownerDocument.createElement('span')
                fragment.textContent = padded.text
                if (!ownerDocument.execCommand('insertHTML', false, fragment.innerHTML)) return
                event.preventDefault()
                if (padded.advance) {
                  const caret = input.selectionEnd + 1
                  input.setSelectionRange(caret, caret)
                }
              }}
              onKeyDown={(event) => {
                if (inputHistory.onKeyDown(event)) return
                if (mobile) return
                if (event.nativeEvent.keyCode === 229 || event.repeat) return
                const submit = shortcutContext
                  ? shouldSendComposerKey(event.nativeEvent, client.platform, shortcutContext.snapshot?.preferences.sendMode ?? 'enter')
                  : shouldSubmitStructuredComposerOnEnter({ key: event.key, shiftKey: event.shiftKey, isComposing: event.nativeEvent.isComposing })
                if (!submit) return
                event.preventDefault()
                event.currentTarget.form?.requestSubmit()
              }}
            />
          </div>
          <TextareaWebLinks key={bodyDraftKey} inputRef={composerRef} value={inputHistory.value}
            enabled={visible && currentTargetReady && !sending && !returningPending && !ending} />
          <div className="composer-action-row">
            <div className="composer-tools">
              <input
                ref={fileInputRef}
                className="composer-file-input"
                type="file"
                multiple
                tabIndex={-1}
                onChange={(event) => {
                  const files = Array.from(event.currentTarget.files ?? [])
                  event.currentTarget.value = ''
                  if (files.length > 0) void prepareFiles(files)
                }}
              />
              <button
                className="composer-attachment-button"
                type="button"
                aria-label={uiAttribute("添加文件")}
                title={uiAttribute("添加文件")}
                disabled={!selectedMember || !currentTargetReady || sending || returningPending || ending || quoteBusy || preparingAttachments.some((item) => !item.error)}
                onClick={() => fileInputRef.current?.click()}
              >
                <svg aria-hidden="true" viewBox="0 0 18 18"><path d="m6.2 9.8 4.65-4.65a2.5 2.5 0 0 1 3.54 3.54l-6.1 6.1a4 4 0 0 1-5.66-5.66l6.1-6.1" /></svg>
              </button>
            </div>
            <div className="composer-actions">
              {!shortcutContext && !activeRun && (
                <span className="composer-hint">
                  <span className="sr-only"><UiText zh={"Enter 发送，Shift+Enter 换行"} /></span>
                  <span className="composer-hint-visual" aria-hidden="true">
                    <kbd>↵</kbd><span><UiText zh={"发送"} /></span><span className="composer-hint-separator">·</span><kbd>⇧↵</kbd><span><UiText zh={"换行"} /></span>
                  </span>
                </span>
              )}
              {activeRun && !hasSendableInput
                ? <ComposerPrimaryAction action="stop" type="button" busy={cancelling} disabled={!currentTargetReady || cancelling} onClick={() => void stopCurrentRun()} />
                : <ComposerPrimaryAction
                    action="send"
                    type="submit"
                    busy={sending || preparingAttachments.some((item) => !item.error)}
                    disabled={sendDisabled}
                  />}
            </div>
          </div>
        </div>
        {pendingReturnRecovery && <div className="single-chat-error" role="alert">
          <span><UiText zh={"移回结果尚未确认，当前输入已保留。"} /></span>
          <button type="button" onClick={() => {
            void performPendingReturn(pendingReturnRecovery).catch((nextError) => setError(readErrorMessage(nextError)))
          }}><UiText zh={"重试移回消息"} /></button>
        </div>}
        {error && <div className="single-chat-error" role="alert"><span>{error}</span><button type="button" onClick={() => setError(null)}><UiText zh={"关闭"} /></button></div>}
      </form>
      <footer className="single-chat-footer">
        <span><UiText zh={"单聊正文不会进入公屏"} /></span>
        <ThreadPanelDismissHint />
      </footer>
      {attachmentDragState && (
        <div className="single-chat-drop-layer" aria-hidden="true">
          <div className="single-chat-drop-callout">
            <strong>{uiAttribute("松手添加到当前消息")}</strong>
            <span>
              {attachmentDragState === 'directory'
                ? uiAttribute("将引用此文件夹的当前位置，不会移动原文件")
                : uiAttribute("支持文件与文件夹 · 原位置移动或删除后可能不可用")}
            </span>
          </div>
        </div>
      )}
      <span className="sr-only" aria-live="polite">
        {attachmentDragState ? uiAttribute("已进入单聊附件区域，释放以添加文件或文件夹。") : ''}
      </span>
    </aside>

    <Dialog.Root open={endDialogOpen} onOpenChange={(open) => {
      if (ending) return
      setEndDialogOpen(open)
      if (!open) setEndTarget(null)
    }}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <AppDialogContent tone="danger" aria-describedby={`${panelId}-end-description`}>
          <AppDialogHeader
            title={endTarget ? uiAttribute("结束与{0}的单聊？", String(endTarget.displayName)) : uiAttribute("结束单聊？")}
            description={uiAttribute("这段对话将被删除且无法回复。")}
            descriptionId={`${panelId}-end-description`}
            icon="trash"
            hideClose
          />
          <AppDialogBody>
            <label className="single-chat-confirm-choice">
              <input type="checkbox" checked={skipEndConfirmation} onChange={(event) => setSkipEndConfirmation(event.target.checked)} />
              <span><UiText zh={"不再询问"} /></span>
            </label>
          </AppDialogBody>
          <AppDialogFooter>
            <Dialog.Close asChild><button className="quiet-button" type="button" data-dialog-autofocus disabled={ending}><UiText zh={"取消"} /></button></Dialog.Close>
            <button className="danger-button" type="button" disabled={ending || !endTarget} aria-busy={ending} onClick={() => endTarget && void endConversation(endTarget)}>
              <BusyLabel busy={ending}>{uiAttribute("结束")}</BusyLabel>
            </button>
          </AppDialogFooter>
        </AppDialogContent>
      </Dialog.Portal>
    </Dialog.Root>
  </>
}

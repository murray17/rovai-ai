import { BusyLabel } from './BusyLabel'
import { reportOperationFailure } from './operation-failure'
import type { NavigationFindIntent } from './camp-navigation-search'
import { ThreadMessageEditor } from './ThreadMessageEditor'
import { MoreMenuIcon, SidebarMenuIcon } from './SidebarMenuIcon'
import { RovaiBrandMark } from './RovaiBrandMark'
import { ForkIcon } from './ForkIcon'
import { InlineProjectFileReference } from './InlineProjectFileReference'
import { projectFileLink } from './project-file-reference'
import { interactionDraft, saveInteractionDraft, retainInteractionDrafts, type InteractionDraftScope } from './native-interaction-drafts'
import type { NativeInteractionView, NativeInteractionAnswer, NativeInteractionResult } from '@contracts'
import { MessageExportDialog, MessageSelectButton, MessageSelectGlyph, MessageSelectionDock, useMessageExport } from './MessageExport'
import { campMessageAuthorLabel, createMessageExportEntry, type MessageExportEntry } from './message-export'
import { nativeSkillCatalogNotices } from './native-skill-diagnostics'
import { InlineThreadReference, useOpenReference } from './InlineThreadReference'
import { isReferenceSegment, projectReference } from './thread-reference'
import { ReplyDetails } from './ReplyDetails'
import { ThreadReplyReader } from './thread-reply-reader'
import { useTaskCapability } from './TaskCapabilityProvider'
import { RunInputRow, RunInputSourceContext } from './RunInputRow'
import { useShortcutAction, useShortcuts } from './ShortcutProvider'
import { splitterScale, useCollapsibleSplitter } from './useCollapsibleSplitter'
import { SplitterFeedback } from './SplitterFeedback'
import { MessageReeditButton } from './MessageReeditButton'
import type { MessageReeditStore } from './message-reedit-store'
import { taskEditorValues, taskEditorUpdate, type TaskEditorValues } from './task-editor-draft'
import { WithdrawalRejectedError } from './message-withdrawal'
import { groupExecutionEventsByRunId } from './execution-events'
export { groupExecutionEventsByRunId } from './execution-events'
import { ContinueAgentRunButton } from './ContinueAgentRunButton'
import { ConversationRunPresence } from './ConversationRunPresence'
import { MessageQuotePreview } from './MessageQuotePreview'
import { ConversationRunSource } from './ConversationRunSource'
import { useRunSourceNavigation } from './useRunSourceNavigation'
import { activeRunAgentIdsForInput, conversationRunPresenceTimeline, isUserInterruptedRun, steeredRunIds } from './conversation-run-presence'
import { PendingThreadDraftPersistence } from './pending-thread-draft'
import { pastedTextFileName } from './long-text-paste'
import { MessageModelSummary, ModelSummaryText, ProfileModelFields } from './ThreadModelInformation'
import { MessageAuthorProfileTrigger } from './MessageAuthorProfileTrigger'
import { memberRuntimeConfigurationPresentation, modelSummary, runtimeAdapterLabel } from './runtime-model-presentation'
export { memberRuntimeConfigurationPresentation, type MemberRuntimeConfigurationPresentation } from './runtime-model-presentation'
import { MemberJoinedCard } from './MemberJoinedCard'
import type { MemberCreationView } from '@contracts'
import { CopyIcon } from './CopyIcon'
import { newCommandId } from '../../shared/command-id'
import { useMobileLayout } from './MobileLayout'
import { useThreadClient, useThreadConnection, useEditingRecovery, type ThreadClient } from './camp-client'
import { useExecutionDisclosureAnchor } from './useExecutionDisclosureAnchor'
import { useExecutionMetrics, useExecutionMetricsVisibility } from './useExecutionMetrics'
import { executionUsageTotal } from './execution-metrics-reader'
import { RunningText } from './RunningText'
import { useRuntimePhase } from './useRuntimePhase'
import { ExecutionContentContext, ExecutionVirtualList } from './ExecutionVirtualList'
import { ExecutionNarration } from './ExecutionNarration'
import type { MessageQuoteSnapshot } from '@contracts'
import { revealMessageQuote } from './message-quote-reveal'
import { MessageQuotes, MessageQuoteSelectionToolbar } from './MessageQuotes'
import { checkedQuotes, normalizeUserNote, updateUserNote, useQuoteEditor, useQuoteNotes } from './quote-notes'
import { dismissMessageQuoteSelection } from './message-quote-selection'
import { currentUserDisplayName } from '@contracts'
import { CurrentUserAvatar, useCurrentUserProfile } from './CurrentUserProfile'
import { markdownInlineContentPrefix } from './safe-markdown-model'
import { ExecutionLatestContext, ExecutionReadingContext, useExecutionWindow } from './useExecutionWindow'
import { ReturnToLatest } from './ReturnToLatest'
import { UserMessageAnchors } from './UserMessageAnchors'
import { useThreadUserAnchors } from './useThreadUserAnchors'
import { useThreadOrigins } from './useReferenceAvailability'
import { mergeNavigationMessages, type ThreadUserAnchorNavigation } from './thread-user-anchor-navigation'
import { prefersReducedMotion } from './reduced-motion'
import { useClosingSnapshot } from './use-closing-snapshot'
import { isFileFindTarget, useOptionalFileFind } from './FilePreviewFind'
import { readErrorMessage } from './error-message'
import { collapsedMessageProjection } from './conversation-message-collapse'
import { samePublicMessageSegment } from './public-message-grouping'
import { messageTimeParts, useMessageTimeDate } from './message-time'
import { usePublicMessageLayout } from './usePublicMessageLayout'
import { useRunLiveEvents } from './useRunLiveEvents'
import { TimelineVirtualList, PUBLIC_TIMELINE_VIRTUAL_THRESHOLD, type TimelineVirtualListHandle } from './TimelineVirtualList'
import { useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type DragEvent as ReactDragEvent, type FormEvent, type JSX, type KeyboardEvent as ReactKeyboardEvent, type Ref, type RefObject } from 'react'
import { createPortal, flushSync } from 'react-dom'
import * as Dialog from '@radix-ui/react-dialog'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import * as Popover from '@radix-ui/react-popover'
import { ThreadDetailPopover } from './ThreadDetailPopover'
import { ThreadPanelCollapseButton, ThreadPanelDismissHint, useThreadPanelDismiss } from './ThreadPanelDismiss'
import { SingleChatPanel } from './SingleChatPanel'
import {
  ExecutionHistoryBoundary,
  CompactionEventRow, ExecutionToolGroupStateContext, FileOperationRow, ModifiedFileRow, RuntimeRetryNotice,
  ToolActivityGroup, ToolCallRow, selectCompletePresentableExecutionEvidence, type ToolCallStep
} from './ExecutionToolGroup'
import { executionPhaseFeedback, executionRunSummary } from './execution-run-summary'
import { ComposerPrimaryAction } from './ComposerPrimaryAction'
import type { OneOnOnePendingInputView } from '@contracts'
import { isNewConversationAgentAvailable } from './new-conversation-availability'
import { OneOnOneQueue, OneOnOneSteerNote, QueueEditIcon, useOneOnOneUpgrade } from './OneOnOneThread'
import { PendingThreadControls, pendingRecipientIssue, usePendingThreadConfiguration, type ConversationRoster, type PendingThreadSetup } from './PendingThreadControls'
import { ComposerDeliveryAction, deliveryPlans, deliveryActionLabel } from './ComposerDeliveryAction'
import { ThreadMemberFastToggle } from './ThreadMemberFastToggle'
import { useThreadMemberFast, type ThreadMemberFastControls } from './useThreadMemberFast'
import type {
  ActionApprovalView,
  AdapterInstallation,
  AgentProfile,
  AgentRunFileChangesView,
  AgentRunImagesView,
  AgentRunExecutionEvidencePage,
  AgentRunExecutionEvidenceView,
  AgentRunView,
  RuntimeExecutionMetricsSnapshot,
  BuiltinMemberAvatarRole,
  ThreadComposerDraftView,
  ComposerDocument,
  ThreadComposerReplyRecipient,
  ThreadMessageAttachmentView,
  ThreadMessageAroundSnapshot,
  ThreadMessageFindSnapshot,
  ThreadMessageView,
  ThreadMemberRemovalPreview,
  RemoveThreadMemberCommand,
  ThreadOpenCollectionCoverage,
  ThreadOpenMessageCoverage,
  ThreadOpenProjection,
  ThreadSnapshot,
  ExecutionConsolePlacement,
  MessageDeliveryView,
  TaskStatus,
  TaskView,
  NavigationThreadItem,
  ComposerSkillCandidates,
  StoredCommandResult,
  StructuredThreadMessageContent
} from '@contracts'
import { EmptyInline } from './ui-elements'
import { FOLDER_PATH, NavigationIcon } from './NavigationIcon'
import { isNewConversationMemberAvailable } from './new-conversation-availability'
import {
  StructuredMentionComposer,
  type StructuredMentionComposerHandle
} from './StructuredMentionComposer'
import { ComposerRecipientRail } from './ComposerRecipientRail'
import { threadInputHistory } from './input-history'
import {
  composerDocumentsEqualDirect,
  composerDocumentFromText,
  composerAddress,
  composerMemberMentionIds,
  composerRecipients,
  hasRecipientMention,
  memberCanReceive,
  needsRecipientChoice,
  setMemberReceiving,
  emptyComposerDocument,
  type ComposerLocalStatus
} from './composer-document'
import { composerInvitationTargets, isThreadMemberInvitable } from './composer-invitations'
import { localThreadComposerDraftIsEmpty,
  MAX_LOCAL_COMPOSER_ATTACHMENTS,
  composerBodyForContent,
  emptyLocalThreadComposerDraft,
  loadLocalThreadComposerDraft,
  materializeLocalContinuation,
  resolveLocalContinuation,
  nextLocalThreadComposerDraftAfterSend,
  saveLocalThreadComposerDraft,
  saveRequiredLocalThreadComposerDraft
} from './camp-composer-local-store'
import { localDraftMatchesSubmission, onLocalThreadSendRecovered } from './camp-composer-send-recovery'
import {
  DraftMutationCoordinator,
  draftCoordinatorChangeRefreshesProjection,
  type DraftMutation
} from './draft-mutation-coordinator'
import { AttachmentCard, AttachmentPlaceholder, ComposerAttachmentStrip } from './AttachmentCard'
export { attachmentRevealLabel } from './AttachmentCard'
import {
  attachmentDragKind,
  dataTransferContainsFiles,
  droppedAttachmentInputs,
  type AttachmentDragKind,
  type AttachmentKind,
  type AttachmentPreparationInput
} from './attachment-drop'
export {
  attachmentDragKind,
  dataTransferContainsFiles,
  droppedAttachmentInputs
} from './attachment-drop'
import {
  agentRunStatus,
  type AgentRunStatus,
  agentRunIsStarting,
  agentRunHasCurrentActivity,
  agentRunWaitDetail,
  automationStopReasons,
  buildLiveExecutionProgress,
  executionEvidenceResultText,
  liveRuntimeEventFromExecutionEvidence,
  type LiveExecutionProgress,
  type LiveRuntimeEvent,
  type RuntimeDiagnostic,
  localDayKey,
  messageClockTime,
  relativeTimeLabel,
  timelineDayLabel,
} from './ui-model'
import { MemberAvatar } from './MemberAvatar'
import { ImageGallery, partitionMessageAttachments, releaseUnshownUserImages, type GalleryImage, type ImagePublication } from './ImageGallery'
import type { ImagePreviewUrl } from './image-preview-url'
import { ExecutionAvatarRail } from './ExecutionAvatarRail'
import { ExecutionIcon, ExecutionOverviewMark, ExecutionStopIcon, RunInputIcon } from './ExecutionIcons'
import { ExecutionStatusGlyph, SpinnerGlyph, type ExecutionStatusShape } from './ExecutionStatusGlyph'
import { AgentRunDeliveryRecipients } from './AgentRunDeliveryRecipients'
import { localizeExecutionEngineTerms } from './product-copy'
import { formatThreadTitle } from './camp-title'
import { writeClipboardText } from './clipboard'
import { runtimeReadinessLabel } from './runtime-status'
import { runtimeEditorInstallation } from './MemberRuntimeParameters'
import { mentionCandidateRuntime } from './mention-runtime'
import { SafeMarkdown } from './SafeMarkdown'
import { MessageMarkdown } from './MessageMarkdown'
import { AgentMessageContent } from './AgentMessageContent'
import { FilePreviewPane } from './FilePreviewPane'
import { selectPreviewContents } from './file-preview-selection'
import { FilePreviewResizeHandle, FilePreviewWorkspace, useInitializeFilePreviewMinimumWidth, useOptionalFilePreviewLayout } from './FilePreviewLayout'
import { useExecutionPreviewHost, useOptionalFilePreview } from './FilePreviewContext'
import { EXECUTION_OVERVIEW_SCOPE, rememberExecutionTab, restoredExecutionTab } from './execution-tab-selection'
import {
  agentRunFileChangeHasReviewableDiff,
  agentRunFileChangesPreviewTarget,
  agentRunFileChangesSummaryLabel
} from './file-changes-presentation'
import { RunFileChangePath } from './RunFileChangePath'
import { openAgentRunCurrentFilePreview } from './agent-run-file-preview'
import { FileReferenceText, type FileReferenceActivation } from './FileReferenceLink'
import {
  captureTimelineReadingAnchor,
  restoreTimelineReadingAnchor,
  visibleTimelineMessageAnchor,
  type TimelineMessageAnchor,
  type TimelineReadingAnchor
} from './timeline-reading-anchor'
import { RuntimeFailureNotice } from './RuntimeFailureNotice'
import { identityColorToken } from './theme'
import { composerSkillsFromCandidates } from './composer-skill-picker'
import { createStructuredMessageClipboardData, hasMessageCopyText } from './structured-message-clipboard'
import { LiveThreadWorldMap } from './LiveThreadWorldMap'
import {
  AppDialogBody,
  AppDialogContent,
  AppDialogFooter,
  AppDialogHeader,
  AppDialogImpact,
  AppDialogImpactList
} from './AppDialog'
import {
  campTimelineContentChanged,
  campTimelineFollowingLatestAfterScroll,
  campTimelineIsNearBottom,
  followLatestThreadTimeline,
  restoredThreadTimelineScrollTop,
  type ThreadTimelineReadingPosition,
  type ThreadTimelineViewportGeometry
} from './camp-timeline-position'
import {
  applyConversationFindHighlights,
  centeredConversationFindScrollTop,
  conversationFindCurrentRange,
  nextConversationFindIndex,
  pendingConversationFindStatus
} from './camp-conversation-find'
import {
  executionHasActiveCompaction,
  groupConsecutiveToolItems,
  toolActivityGroupHasActiveTool,
  type GroupedExecutionProgressItem,
  type ToolProgressItem
} from './execution-tool-grouping'
import { ThreadRunStatusProvider, useThreadRunStatus, type ThreadRunStatusReader } from './ThreadRunStatus'
import { UiText, getInterfaceLanguage, uiAttribute, useInterfaceLanguage, useUiText } from './interface-language'

function localizedAgentRunWaitDetail(waitReason: string | null): string | null {
  const detail = agentRunWaitDetail(waitReason)
  return detail === null ? null : uiAttribute(detail)
}

const NON_TERMINAL_RUNS = new Set(['queued', 'running', 'waiting'])
const EXECUTION_EVIDENCE_PAGE_LIMIT = 1_000
const EXECUTION_DRAWER_HEIGHT_STORAGE_KEY = 'rovai.execution-drawer-height.v1'
const EXECUTION_DRAWER_HARD_MIN_HEIGHT = 48
const EXECUTION_DRAWER_PREFERRED_MIN_HEIGHT = 160
const EXECUTION_DRAWER_MAX_HEIGHT = 520
const EXECUTION_DRAWER_MAX_VIEWPORT_RATIO = 0.6
const EXECUTION_DRAWER_MIN_TIMELINE_HEIGHT = 112
const EXECUTION_DRAWER_KEYBOARD_STEP = 24
const EXECUTION_DRAWER_KEYBOARD_PAGE_STEP = 80
const CAMP_CONVERSATION_VIEW_STORAGE_KEY = 'rovai.camp-conversation-view.v1'
const CAMP_HISTORY_AUTOLOAD_THRESHOLD_PX = 120
const CAMP_TIMELINE_READING_POSITION_LIMIT = 50
const campTimelineReadingPositions = new Map<string, ThreadTimelineReadingPosition>()

if (typeof window !== 'undefined') {
  try {
    window.localStorage.removeItem('rovai.camp-timeline-reading-positions.v2')
  } catch {
    // Legacy cleanup is best effort; reading positions now live only in Renderer memory.
  }
}

export function rememberedThreadTimelineReadingPosition(
  threadId: string
): ThreadTimelineReadingPosition | null {
  const position = campTimelineReadingPositions.get(threadId)
  return position ? { ...position } : null
}

export function rememberThreadTimelineReadingPosition(
  threadId: string,
  position: ThreadTimelineReadingPosition
): void {
  campTimelineReadingPositions.delete(threadId)
  campTimelineReadingPositions.set(threadId, {
    scrollTop: Math.max(0, Number.isFinite(position.scrollTop) ? position.scrollTop : 0),
    followingLatest: position.followingLatest
  })

  while (campTimelineReadingPositions.size > CAMP_TIMELINE_READING_POSITION_LIMIT) {
    const oldestThreadId = campTimelineReadingPositions.keys().next().value
    if (!oldestThreadId) break
    campTimelineReadingPositions.delete(oldestThreadId)
  }
}

export function campHistoryKeyboardInputMovesEarlier(
  key: string,
  shiftKey: boolean
): boolean {
  return key === 'ArrowUp'
    || key === 'PageUp'
    || key === 'Home'
    || (key === ' ' && shiftKey)
}

export function composerHasSendablePayload(
  draft: Pick<ThreadComposerDraftView, 'body' | 'quotes' | 'attachments'> | null,
  editor?: { hasContent: boolean; hasNote: boolean }
): boolean {
  if (!draft) return false
  // The editor includes pending changes. After flush, send checks the saved draft.
  if (editor?.hasContent ?? draft.body.trim()) return true
  if (!draft.quotes.length) return draft.attachments.length > 0
  return editor?.hasNote ?? draft.quotes.some(quote => normalizeUserNote(quote.userNote ?? ''))
}

export function composerSendIsDisabled(input: {
  hasSendablePayload: boolean
  hasAvailableRecipient: boolean
  hasUnavailableMention: boolean
  replyRepairRequired: boolean
  continuationRepairRequired: boolean
  busy: boolean
  composerSubmitting: boolean
  routingMutating: boolean
  composerDraftAvailable: boolean
  preparingAttachmentCount: number
  failedAttachmentCount: number
}): boolean {
  return !input.hasSendablePayload
    || !input.hasAvailableRecipient
    || input.hasUnavailableMention
    || input.replyRepairRequired
    || input.continuationRepairRequired
    || input.busy
    || input.composerSubmitting
    || input.routingMutating
    || !input.composerDraftAvailable
    || input.preparingAttachmentCount > 0
    || input.failedAttachmentCount > 0
}

export type ThreadInspectorTab = 'tasks' | 'members'
export type ThreadConversationView = 'conversation' | 'world'
export interface FirstRunThreadContext {
  memberAgentId: string
  memberRole: BuiltinMemberAvatarRole
}
export interface ThreadMemberAddOutcome {
  addedAgentIds: string[]
  unchangedAgentIds: string[]
  failures: Array<{ agentId: string; message: string }>
}
export interface ThreadMemberRemoveOutcome {
  status: 'removed' | 'conflict' | 'failed'
  message?: string
  reconciliationStatus?: 'reconciling' | 'settled'
}
type ThreadInspectorSurfaceTab = ThreadInspectorTab | 'execution'
export interface ThreadLeavePreparation {
  complete(didLeave: boolean): void
}
// A false result keeps the editor open with the in-flight action’s own feedback.
export type ThreadLeaveGuard = () => Promise<ThreadLeavePreparation | false>
type DraftLoadState =
  | { state: 'loading' }
  | { state: 'ready' }
  | { state: 'error'; error: Error }

type ReplyFocusModality = 'pointer' | 'keyboard'
type ConversationFindStatus = 'idle' | 'searching' | 'loading_target' | 'ready' | 'error'

interface ExecutionConsoleReadingPosition {
  outerRatio: number
  results: Map<string, number>
}

function scrollPositionRatio(element: HTMLElement): number | null {
  const maximum = Math.max(0, element.scrollHeight - element.clientHeight)
  return maximum > 0 ? element.scrollTop / maximum : null
}

function captureExecutionConsoleReadingPosition(
  drawer: HTMLElement | null,
  fallback: ExecutionConsoleReadingPosition | null = null
): ExecutionConsoleReadingPosition | null {
  const body = drawer?.querySelector<HTMLElement>('.execution-drawer-body') ?? null
  if (!drawer || !body) return null
  const results = new Map<string, number>()
  for (const result of drawer.querySelectorAll<HTMLElement>('[data-tool-result-key]')) {
    const key = result.dataset.toolResultKey
    if (!key) continue
    results.set(key, scrollPositionRatio(result) ?? fallback?.results.get(key) ?? 0)
  }
  return {
    outerRatio: scrollPositionRatio(body) ?? fallback?.outerRatio ?? 0,
    results
  }
}

function restoreExecutionConsoleReadingPosition(
  drawer: HTMLElement | null,
  position: ExecutionConsoleReadingPosition
): void {
  const body = drawer?.querySelector<HTMLElement>('.execution-drawer-body') ?? null
  if (!drawer || !body) return
  body.scrollTop = Math.round(
    Math.max(0, body.scrollHeight - body.clientHeight) * position.outerRatio
  )
  for (const result of drawer.querySelectorAll<HTMLElement>('[data-tool-result-key]')) {
    const key = result.dataset.toolResultKey
    const ratio = key ? position.results.get(key) : undefined
    if (ratio === undefined) continue
    result.scrollTop = Math.round(
      Math.max(0, result.scrollHeight - result.clientHeight) * ratio
    )
  }
}

function scheduleExecutionConsoleReadingRestore(
  portal: HTMLElement,
  position: ExecutionConsoleReadingPosition
): () => void {
  // Bottom placement measures its height bounds after the portal moves. Two
  // frames alone can restore against the temporary CSS height before that
  // measurement commits, shifting the reader when the final height is applied.
  const restoreWhenReady = (): void => {
    const drawer = portal.querySelector<HTMLElement>('.execution-drawer')
    if (!drawer) return
    frame = window.requestAnimationFrame(drawer.dataset.layoutReady === 'false'
      ? restoreWhenReady
      : () => restoreExecutionConsoleReadingPosition(drawer, position))
  }
  let frame = window.requestAnimationFrame(restoreWhenReady)
  return () => window.cancelAnimationFrame(frame)
}

export function canStopAgentRun(
  run: Pick<AgentRunView, 'status' | 'waitReason' | 'cancelRequestedAt' | 'threadTurnId'>,
  turn: Pick<ThreadSnapshot['turns'][number], 'cancelRequestedAt'> | null
): boolean {
  return NON_TERMINAL_RUNS.has(run.status)
    && run.cancelRequestedAt === null
    && run.waitReason !== 'recovery_blocked'
    && (run.threadTurnId === null || turn?.cancelRequestedAt === null)
}

export type AgentRunStopViewState =
  | 'available'
  | 'stopping'
  | 'confirming'
  | 'stopped'
  | 'hidden'

export function agentRunStopViewState(
  run: Pick<AgentRunView, 'status' | 'waitReason' | 'cancelRequestedAt' | 'threadTurnId'>,
  turn: Pick<ThreadSnapshot['turns'][number], 'cancelRequestedAt'> | null,
  local: { cancelling: boolean; confirming: boolean; turnCancelling: boolean }
): AgentRunStopViewState {
  if (run.status === 'cancelled') return 'stopped'
  if (!NON_TERMINAL_RUNS.has(run.status)) return 'hidden'
  if (local.cancelling || local.turnCancelling) return 'stopping'
  if (local.confirming) return 'confirming'
  return canStopAgentRun(run, turn) ? 'available' : 'hidden'
}

interface ConversationFindState {
  navigationAnchor?: NavigationFindIntent
  open: boolean
  query: string
  status: ConversationFindStatus
  snapshot: ThreadMessageFindSnapshot | null
  error: string | null
}

interface ConversationFindRestorePoint {
  threadId: string
  scrollTop: number
  followingLatest: boolean
  anchor: TimelineMessageAnchor | null
}

function timelineViewportWidth(timeline: HTMLElement): number {
  // Preserve fractional transition widths while accounting for a non-overlay scrollbar.
  return timeline.getBoundingClientRect().width - (timeline.offsetWidth - timeline.clientWidth)
}

export function composerDraftNeedsReplyRepair(draft: ThreadComposerDraftView | null): boolean {
  const intent = draft?.replyIntent
  if (!intent) return false
  if (intent.targetState === 'message_unavailable' || intent.recipientSelectionRequired) return true
  const author = intent.author
  return author?.authorType === 'agent'
    && author.recipientAvailability === 'unavailable'
    && draft.content.segments.some((segment) =>
      segment.kind === 'atom'
        && segment.atom.type === 'member'
        && segment.atom.agentId === author.authorId
    )
}

export function composerDraftNeedsContinuationRepair(
  draft: ThreadComposerDraftView | null,
  members: ThreadSnapshot['members'],
  hasLocalPayload = false
): boolean {
  return hasLocalPayload && resolveLocalContinuation(draft, members).needsRepair
}

async function mutateComposerDraft(
  client: ThreadClient,
  draft: ThreadComposerDraftView,
  mutation: DraftMutation,
  snapshot: ThreadSnapshot
): Promise<ThreadComposerDraftView> {
  const update = (changes: Partial<ThreadComposerDraftView>): ThreadComposerDraftView => {
    const content = changes.content ?? draft.content
    return {
      ...draft,
      ...changes,
      body: changes.body ?? composerBodyForContent(content, snapshot.members),
      revision: draft.revision + 1,
      updatedAt: new Date().toISOString()
    }
  }
  const prependRecipient = (
    content: ComposerDocument,
    recipient: ThreadComposerReplyRecipient
  ): ComposerDocument => {
    const atom = recipient.kind === 'all_members'
      ? { type: 'all_members' as const }
      : { type: 'member' as const, agentId: recipient.agentId }
    const segments = [...content.segments]
    const first = segments[0]
    const alreadyFirst = first?.kind === 'atom'
      && first.atom.type === atom.type
      && (atom.type !== 'member' || (first.atom.type === 'member' && first.atom.agentId === atom.agentId))
    if (!alreadyFirst) segments.unshift({ kind: 'atom', atom }, { kind: 'text', text: ' ' })
    const next = { version: 2 as const, segments }
    return atom.type === 'member' ? setMemberReceiving(next, atom.agentId, true) : next
  }
  switch (mutation.kind) {
    case 'return_pending_input':
      throw new Error(uiAttribute('旧版待发送输入已停用。'))
    case 'quote': {
      if (mutation.action.type === 'add') {
        const quote = await client.request<MessageQuoteSnapshot>('messageQuotes.capture', {
          threadId: draft.threadId,
          selection: mutation.action.selection
        })
        return update({ quotes: checkedQuotes([...draft.quotes, quote]) })
      }
      if (mutation.action.type === 'set_user_note') {
        return update({ quotes: updateUserNote(draft.quotes, mutation.action) })
      }
      if (mutation.action.type === 'remove') {
        const quoteId = mutation.action.quoteId
        return update({ quotes: draft.quotes.filter((quote) => quote.quoteId !== quoteId) })
      }
      throw new Error(uiAttribute('引用撤销仅在当前编辑操作中可用。'))
    }
    case 'save_content':
      return update({ content: mutation.content })
    case 'add_source_attachment': {
      const attachment = mutation.pastedText && client.composerAttachments.preparePastedText
        ? await client.composerAttachments.preparePastedText(draft.threadId, mutation.file)
        : await client.composerAttachments.prepare(draft.threadId, draft.revision, mutation.file)
      mutation.onPrepared?.(attachment)
      return update({ attachments: [...draft.attachments, attachment] })
    }
    case 'remove_source_attachment':
      if (!mutation.pastedText) {
        await client.composerAttachments.discard?.(draft.threadId, [mutation.attachmentId])
          .catch(() => undefined)
      }
      return update({ attachments: draft.attachments.filter(({ id }) => id !== mutation.attachmentId) })
    case 'start_reply': {
      const message = mutation.message
      if (message.withdrawn || message.id.startsWith('optimistic:')) {
        throw new Error('camp_message.invalid_reply')
      }
      const authorMember = message.authorType === 'agent'
        ? snapshot.members.find(({ agentId }) => agentId === message.authorId) ?? null
        : null
      const recipientAvailable = Boolean(authorMember && memberCanReceive(authorMember))
      const content = recipientAvailable
        ? prependRecipient(draft.content, { kind: 'member', agentId: message.authorId })
        : draft.content
      return update({
        content,
        replyIntent: {
          replyToThreadMessageId: message.id,
          targetState: 'available',
          author: {
            authorType: message.authorType === 'agent' ? 'agent' : message.authorType === 'user' ? 'user' : 'system',
            authorId: message.authorId,
            displayName: authorMember?.displayName ?? message.authorDisplayName ?? (
              message.authorType === 'agent' ? uiAttribute('不可用队员')
                : message.authorType === 'user' ? uiAttribute('用户') : uiAttribute('系统')
            ),
            recipientAvailability: message.authorType === 'agent'
              ? recipientAvailable ? 'available' : 'unavailable'
              : 'not_applicable'
          },
          excerpt: message.body.replace(/\s+/gu, ' ').slice(0, 160),
          recipientSelectionRequired: message.authorType === 'agent' && !recipientAvailable
        }
      })
    }
    case 'cancel_reply':
      return update({ replyIntent: null })
    case 'resolve_reply_recipient': {
      if (!draft.replyIntent) throw new Error('camp_message.invalid_reply')
      return update({
        content: prependRecipient(draft.content, mutation.recipient),
        replyIntent: { ...draft.replyIntent, recipientSelectionRequired: false }
      })
    }
    case 'dismiss_continuation':
      return draft.continuationIntent?.sourceThreadMessageId === mutation.sourceThreadMessageId
        ? update({ continuationIntent: null }) : draft
    case 'select_continuation': {
      const intent = draft.continuationIntent
      if (!intent || intent.sourceThreadMessageId !== mutation.sourceThreadMessageId
        || Boolean(intent.toLead) === mutation.toLead) return draft
      const continuationIntent = { ...intent, recipientSelectionRequired: false }
      if (mutation.toLead) continuationIntent.toLead = true
      else delete continuationIntent.toLead
      return update({ continuationIntent })
    }
    case 'resolve_continuation_recipient':
      return update({
        content: prependRecipient(draft.content, { kind: 'member', agentId: mutation.agentId }),
        continuationIntent: null
      })
  }
}

function emptyLocalComposerDraft(threadId: string): ThreadComposerDraftView {
  return emptyLocalThreadComposerDraft(threadId)
}

export function composerRecipientSummary(
  content: ComposerDocument,
  members: ThreadSnapshot['members']
): string | null {
  const currentMembers = campInspectorMembers(members)
  if (currentMembers.length === 0) return uiAttribute('暂无队员')
  if (!currentMembers.some(campMemberIsLeadEligible)) return uiAttribute('队员均暂离')
  if (content.segments.some((segment) =>
    segment.kind === 'atom'
      && (segment.atom.type === 'member' || segment.atom.type === 'all_members')
  )) return null
  const defaultLead = currentMembers.find((member) => member.isDefaultLead && campMemberIsLeadEligible(member))
  return defaultLead ? uiAttribute("默认由队长 @{0} 接收", String(defaultLead.displayName)) :uiAttribute("默认队长当前不可用")
}

export function campConversationViewFromStoredValue(value: string | null): ThreadConversationView {
  return value === 'conversation' ? 'conversation' : 'world'
}

export function initialThreadConversationView(
  storedValue: string | null,
  showingFirstRunWelcome: boolean,
  worldMapEnabled = true
): ThreadConversationView {
  return showingFirstRunWelcome || !worldMapEnabled
    ? 'conversation'
    : campConversationViewFromStoredValue(storedValue)
}

export type AgentExecutionProcess = {
  agentId: string
  runs: AgentRunView[]
  waitingDeliveries: MessageDeliveryView[]
}

function executionTabForSnapshot(snapshot: ThreadSnapshot): string {
  return restoredExecutionTab(snapshot.thread.id,
    agentExecutionProcesses(snapshot.agentRuns, snapshot.messageDeliveries).map(process => process.agentId))
}

export function agentRunCountsAsExecuting(run: Pick<AgentRunView, 'status' | 'waitReason'>): boolean {
  return NON_TERMINAL_RUNS.has(run.status)
    && run.waitReason !== 'recovery_blocked'
    && run.waitReason !== 'network_recovery_blocked'
}

export type ThreadMessageSendReceipt = {
  threadMessageId?: string
  publishedMessageSequence?: number
  deliveryIds: string[]
  agentRunIds: string[]
  addressedAgentIds: string[]
}

type ExecutionDrawerFocusRequest = {
  sequence: number
  moveDomFocus: boolean
}

type SubmittedExecutionRequest = ThreadMessageSendReceipt & { firstThreadSubmission: boolean }

export function preferredAgentProcessRun(runs: AgentRunView[]): AgentRunView | null {
  const newestFirst = runs.slice().sort((left, right) =>
    right.createdAt.localeCompare(left.createdAt) || right.id.localeCompare(left.id)
  )
  return newestFirst.find((run) => run.status === 'running')
    ?? newestFirst.find((run) => NON_TERMINAL_RUNS.has(run.status))
    ?? newestFirst[0]
    ?? null
}

export function runningAgentRunForWorkspaceEntry(
  runs: readonly AgentRunView[]
): AgentRunView | null {
  return runs
    .filter((run) => run.status === 'running' || agentRunIsStarting(run))
    .sort((left, right) =>
      right.createdAt.localeCompare(left.createdAt) || right.id.localeCompare(left.id)
    )[0] ?? null
}

export function executionWorkspaceEntrySelection(
  runs: readonly AgentRunView[]
): { selectedAgentId: string; focusedRun: AgentRunView } | null {
  const focusedRun = runningAgentRunForWorkspaceEntry(runs)
  return focusedRun
    ? { selectedAgentId: EXECUTION_OVERVIEW_SCOPE, focusedRun }
    : null
}

export function messageDeliveryWaitsInExecutionQueue(delivery: MessageDeliveryView): boolean {
  if (delivery.deliveryKind !== 'public_a2a'
    || delivery.dispatchDisposition !== 'dispatch'
    || delivery.targetAgentRunId !== null) return false
  if (delivery.status === 'waiting') return true
  return delivery.status === 'pending'
    && (delivery.dispatchPhase === 'never_attempted' || delivery.dispatchPhase === 'attempted_waiting')
}

function unfinishedPublicRunForAgent(runs: readonly AgentRunView[], agentId: string): AgentRunView | undefined {
  return runs.find(run => run.agentId === agentId
    && run.invocationKind !== 'single_chat' && NON_TERMINAL_RUNS.has(run.status))
}

export function deliveryWaitsForPreviousRun(delivery: MessageDeliveryView, runs: readonly AgentRunView[]): boolean {
  return delivery.requestedMode !== 'steer' && messageDeliveryWaitsInExecutionQueue(delivery)
    && (delivery.waitCondition != null || (delivery.status === 'waiting'
      && unfinishedPublicRunForAgent(runs, delivery.recipientAgentId) !== undefined))
}

export function agentExecutionProcesses(
  runs: AgentRunView[],
  deliveries: readonly MessageDeliveryView[] = []
): AgentExecutionProcess[] {
  const grouped = new Map<string, AgentExecutionProcess>()
  for (const run of runs) {
    const process = grouped.get(run.agentId) ?? {
      agentId: run.agentId,
      runs: [],
      waitingDeliveries: []
    }
    process.runs.push(run)
    grouped.set(run.agentId, process)
  }
  for (const delivery of deliveries) {
    if (!messageDeliveryWaitsInExecutionQueue(delivery)) continue
    const process = grouped.get(delivery.recipientAgentId) ?? {
      agentId: delivery.recipientAgentId,
      runs: [],
      waitingDeliveries: []
    }
    process.waitingDeliveries.push(delivery)
    grouped.set(delivery.recipientAgentId, process)
  }
  return [...grouped.values()]
    .map((process) => ({
      ...process,
      runs: process.runs.slice().sort((left, right) =>
        left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id)
      ),
      waitingDeliveries: process.waitingDeliveries.slice().sort((left, right) =>
        left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id)
      )
    }))
    .sort((left, right) => {
      const leftLatest = [left.runs.at(-1)?.createdAt, left.waitingDeliveries.at(-1)?.createdAt]
        .filter((value): value is string => Boolean(value)).sort().at(-1) ?? ''
      const rightLatest = [right.runs.at(-1)?.createdAt, right.waitingDeliveries.at(-1)?.createdAt]
        .filter((value): value is string => Boolean(value)).sort().at(-1) ?? ''
      return rightLatest.localeCompare(leftLatest)
        || left.agentId.localeCompare(right.agentId)
    })
}

export function runningThreadMembers(
  runs: readonly Pick<AgentRunView, 'agentId' | 'status' | 'cancelRequestedAt'>[],
  members: readonly ThreadSnapshot['members'][number][]
): ThreadSnapshot['members'] {
  const runningIds = new Set(runs.filter(run => run.status === 'running' && !run.cancelRequestedAt).map(run => run.agentId))
  return members.filter(member => runningIds.has(member.agentId))
    .sort((left, right) => left.memberOrder - right.memberOrder || left.agentId.localeCompare(right.agentId))
}

export function executionDisclosureOpenAfterActivity(
  currentOpen: boolean,
  active: boolean
): boolean {
  return currentOpen || active
}

export function executionDisclosureIsLiveOpen(
  status: AgentRunView['status'],
  focused: boolean,
  cancelling: boolean
): boolean {
  return NON_TERMINAL_RUNS.has(status) && focused && !cancelling
}

export function firstSubmittedAgentRun(
  receipt: ThreadMessageSendReceipt,
  runs: readonly AgentRunView[]
): AgentRunView | null {
  const runById = new Map(runs.map((run) => [run.id, run]))
  for (const runId of receipt.agentRunIds) {
    const run = runById.get(runId)
    if (run) return run
  }
  if (receipt.threadMessageId) {
    const batchRun = runs.find((run) => run.inputMessageIds?.includes(receipt.threadMessageId!))
    if (batchRun) return batchRun
  }
  return null
}

export function isViewingNonTerminalAgentRun(
  selectedAgentId: string | null,
  focusedRunId: string | null,
  runs: readonly AgentRunView[]
): boolean {
  if (selectedAgentId === EXECUTION_OVERVIEW_SCOPE) {
    return runs.some((run) => NON_TERMINAL_RUNS.has(run.status))
  }
  if (!selectedAgentId || !focusedRunId) return false
  const focusedRun = runs.find((run) =>
    run.id === focusedRunId && run.agentId === selectedAgentId
  )
  return Boolean(focusedRun && NON_TERMINAL_RUNS.has(focusedRun.status))
}

export function taskCreationBlocksSubmittedRunAutoFocus(
  taskCreationActive: boolean,
  inspectorVisible: boolean,
  inspectorSurfaceTab: ThreadInspectorSurfaceTab
): boolean {
  return taskCreationActive && inspectorVisible && inspectorSurfaceTab === 'tasks'
}

export function executionConsoleIsVisible(
  placement: ExecutionConsolePlacement,
  inspectorVisible: boolean,
  inspectorSurfaceTab: ThreadInspectorSurfaceTab,
  rightVisible = false
): boolean {
  if (placement === 'bottom') return true
  if (placement === 'right') return rightVisible
  return inspectorVisible && inspectorSurfaceTab === 'execution'
}

export function executionPlacementChangeShouldStart(
  current: ExecutionConsolePlacement,
  target: ExecutionConsolePlacement,
  pending: boolean
): boolean {
  return !pending && current !== target
}

export function executionPlacementSaveFailureMessage(
  current: ExecutionConsolePlacement
): string {
  if (current === 'bottom') return uiAttribute("未能保存，仍在底部。")
  if (current === 'right') return uiAttribute("未能保存，仍在右侧。")
  return uiAttribute("未能保存，仍在详情浮层。")
}

export function attachmentDropIsBlocked({
  mentionPopoverPresent
}: {
  executionDrawerPresent: boolean
  mentionPopoverPresent: boolean
}): boolean {
  return mentionPopoverPresent
}

export function agentRunTerminalNote(
  run: Pick<AgentRunView, 'terminalReasonCode'>
): string | null {
  if (run.terminalReasonCode === 'planned_shutdown_cancelled') {
    return uiAttribute("因 Rovai 计划关闭，执行引擎已确认取消本次执行。")
  }
  if (run.terminalReasonCode === 'runtime_interrupted') {
    return uiAttribute("执行连续性已中断，最终结果无法确认；本次执行未被记为已取消。")
  }
  return null
}

export function agentRunShowsUnsettledWarning(
  run: Pick<AgentRunView, 'status' | 'hasUnsettledExternalEffects'>
): boolean {
  return run.hasUnsettledExternalEffects
    && (run.status === 'failed' || run.status === 'cancelled')
}

export function executionDrawerIsNearBottom(
  scrollTop: number,
  scrollHeight: number,
  clientHeight: number,
  threshold = 32
): boolean {
  return scrollHeight - scrollTop - clientHeight <= threshold
}

export type ExecutionDrawerHeightBounds = {
  min: number
  max: number
}

export function executionDrawerHeightBounds(
  timelinePaneHeight: number,
  runPulseHeight: number,
  viewportHeight: number
): ExecutionDrawerHeightBounds {
  const safePaneHeight = Math.max(0, timelinePaneHeight)
  const safePulseHeight = Math.max(0, runPulseHeight)
  const reservedTimelineHeight = Math.min(
    EXECUTION_DRAWER_MIN_TIMELINE_HEIGHT,
    Math.max(EXECUTION_DRAWER_HARD_MIN_HEIGHT, Math.floor(safePaneHeight * 0.25))
  )
  const availableHeight = Math.max(
    EXECUTION_DRAWER_HARD_MIN_HEIGHT,
    Math.floor(safePaneHeight - safePulseHeight - reservedTimelineHeight)
  )
  const viewportLimit = Math.max(
    EXECUTION_DRAWER_HARD_MIN_HEIGHT,
    Math.floor(Math.max(0, viewportHeight) * EXECUTION_DRAWER_MAX_VIEWPORT_RATIO)
  )
  const max = Math.max(
    EXECUTION_DRAWER_HARD_MIN_HEIGHT,
    Math.min(EXECUTION_DRAWER_MAX_HEIGHT, availableHeight, viewportLimit)
  )
  return {
    min: Math.min(EXECUTION_DRAWER_PREFERRED_MIN_HEIGHT, max),
    max
  }
}

export function clampExecutionDrawerHeight(
  height: number,
  bounds: ExecutionDrawerHeightBounds
): number {
  return Math.min(bounds.max, Math.max(bounds.min, Math.round(height)))
}

export function defaultExecutionDrawerMaxHeight(
  viewportWidth: number,
  viewportHeight: number,
  bounds: ExecutionDrawerHeightBounds
): number {
  const responsiveLimit = viewportWidth <= 1_040 && viewportHeight <= 760
    ? 210
    : viewportWidth <= 1_040
      ? 270
      : 320
  return Math.max(
    EXECUTION_DRAWER_HARD_MIN_HEIGHT,
    Math.min(bounds.max, responsiveLimit, Math.floor(Math.max(0, viewportHeight) * 0.38))
  )
}

export function executionDrawerHeightFromStoredValue(value: string | null): number | null {
  if (value === null || value.trim() === '') return null
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return null
  const rounded = Math.round(parsed)
  return rounded >= EXECUTION_DRAWER_HARD_MIN_HEIGHT && rounded <= EXECUTION_DRAWER_MAX_HEIGHT
    ? rounded
    : null
}

function storedExecutionDrawerHeight(): number | null {
  if (typeof window === 'undefined') return null
  try {
    return executionDrawerHeightFromStoredValue(
      window.sessionStorage.getItem(EXECUTION_DRAWER_HEIGHT_STORAGE_KEY)
    )
  } catch {
    return null
  }
}

function persistExecutionDrawerHeight(height: number | null): void {
  if (typeof window === 'undefined') return
  try {
    if (height === null) {
      window.sessionStorage.removeItem(EXECUTION_DRAWER_HEIGHT_STORAGE_KEY)
    } else {
      window.sessionStorage.setItem(EXECUTION_DRAWER_HEIGHT_STORAGE_KEY, String(height))
    }
  } catch {
    // Session persistence is an enhancement; resizing remains usable if storage is unavailable.
  }
}

function scrollExecutionDrawerToLatest(body: HTMLElement): void {
  body.scrollTop = body.scrollHeight
}
export type NotificationFocusTarget = {
  requestId: number
  conversationId?: string
  agentRunId?: string
  kind: 'native_interaction' | 'approval' | 'camp_turn' | 'agent_run' | 'camp_message' | 'single_chat' | 'mission' | 'task'
  subjectId?: string
  threadTurnId: string | null
  messageId?: string
  approvalId?: string
  interactionId?: string
  active?: boolean
}
export type VisibleNotificationSources = {
  threadId: string
  conversationId?: string | null
  surfaceVisible?: boolean
  snapshotSequence: number
  messageIds: string[]
  campTurnIds: string[]
  agentRunIds: string[]
  approvalIds: string[]
}

type VisibilityRect = Pick<DOMRect, 'top' | 'right' | 'bottom' | 'left'>

export function rectanglesOverlap(left: VisibilityRect, right: VisibilityRect): boolean {
  return left.bottom > right.top
    && left.top < right.bottom
    && left.right > right.left
    && left.left < right.right
}
export interface ThreadRuntimeRecoveryTarget {
  agentId: string
  blockerCode: string
}
export interface ThreadRuntimeRecovery {
  threadId: string
  targets: ThreadRuntimeRecoveryTarget[]
}

type MentionPopoverRequest = {
  target:
    | { kind: 'member'; agentId: string }
    | { kind: 'current_user' }
    | { kind: 'all_members'; context: 'composer' | 'history'; agentIds: string[] }
  trigger: HTMLElement
  focusPanel: boolean
}

export function runtimeRecoveryReason(blockerCode: string): string {
  switch (blockerCode) {
    case 'runtime_not_configured':
      return uiAttribute("尚未配置智能体")
    case 'runtime_authentication_required':
      return uiAttribute("智能体认证未通过")
    case 'adapter_installation_missing':
      return uiAttribute("所选智能体尚未安装")
    case 'adapter_installation_disabled':
      return uiAttribute("所选智能体已停用")
    case 'runtime_probe_required':
      return uiAttribute("智能体需要重新检查")
    case 'runtime_configuration_adapter_mismatch':
      return uiAttribute("运行配置已变更，请重新选择")
    case 'conversation_runtime_override_unsupported':
      return uiAttribute("当前对话的运行配置不受支持")
    case 'runtime_model_adapter_mismatch':
    case 'runtime_model_unavailable':
    case 'runtime_permission_adapter_mismatch':
    case 'runtime_permission_schema_mismatch':
      return uiAttribute("当前运行配置已失效")
    case 'member_away':
      return uiAttribute("队员当前已离队")
    case 'member_removed':
    case 'agent_unavailable':
      return uiAttribute("队员当前不可用")
    default:
      return uiAttribute("智能体暂不可用")
  }
}

function emptyThreadStarters(): FirstRunThreadStarter[] {
  return [
  {
    title: uiAttribute('先了解项目'),
    body: uiAttribute('读取项目结构并给出可靠的起步建议。'),
    prompt: uiAttribute('先了解当前项目结构，再告诉我最值得优先处理的三件事。')
  },
  {
    title: uiAttribute('梳理步骤'),
    body: uiAttribute('把目标拆分为负责人、顺序和验收点。'),
    prompt: uiAttribute('把这次改动拆成可执行的步骤，并标出需要我决策的部分。')
  },
  {
    title: uiAttribute('检查工作区'),
    body: uiAttribute('确认目录、Git 能力和当前执行条件。'),
    prompt: uiAttribute('检查当前工作区状态，先说明风险，再提出下一步。')
  }
  ]
}

export interface FirstRunThreadStarter {
  title: string
  body: string
  prompt: string
}

export function firstRunThreadStarters(): FirstRunThreadStarter[] {
  return [
    {
      title: uiAttribute('创建一位新队员'),
      body: uiAttribute('从身份、职责和工作方式开始。'),
      prompt: uiAttribute('我想创建一个新的队员，请用 member-studio 帮我开始。')
    },
    {
      title: uiAttribute('创建一个定时任务'),
      body: uiAttribute('日报、巡检，让队员按时完成。'),
      prompt: uiAttribute('我想创建一个定时任务，让你定期帮我处理一件事。请先问我想做什么、多久执行一次、在什么时间执行，再根据我的回答帮我创建。')
    },
    {
      title: uiAttribute('做一个实用小工具'),
      body: uiAttribute('番茄钟、倒计时，或你自己的点子。'),
      prompt: uiAttribute('帮我做一个能直接预览的小工具网页，比如番茄钟或倒计时。先问我想做哪一种、需要什么功能，再用一个独立 HTML 文件做出第一版。')
    }
  ]
}

export async function loadCompleteAgentRunExecutionEvidence(
  requestPage: (params: {
    threadId: string
    agentRunId: string
    afterSequence: number
    limit: number
  }) => Promise<AgentRunExecutionEvidencePage>,
  threadId: string,
  agentRunId: string
): Promise<AgentRunExecutionEvidenceView[]> {
  const evidence: AgentRunExecutionEvidenceView[] = []
  let afterSequence = 0
  let throughSequence: number | null = null
  for (;;) {
    const page = await requestPage({
      threadId,
      agentRunId,
      afterSequence,
      limit: EXECUTION_EVIDENCE_PAGE_LIMIT
    })
    if (
      page.schemaVersion !== 1
      || page.agentRunId !== agentRunId
      || page.requestedAfterSequence !== afterSequence
      || (throughSequence !== null && page.throughSequence !== throughSequence)
    ) {
      throw new Error('Execution Evidence page is incompatible')
    }
    throughSequence = page.throughSequence
    let previousSequence = afterSequence
    for (const item of page.evidence) {
      if (item.agentRunId !== agentRunId || item.sequence <= previousSequence
        || item.sequence > throughSequence) {
        throw new Error('Execution Evidence page order is incompatible')
      }
      previousSequence = item.sequence
    }
    if (page.nextAfterSequence !== (page.evidence.at(-1)?.sequence ?? throughSequence)) {
      throw new Error('Execution Evidence page cursor is incompatible')
    }
    evidence.push(...page.evidence)
    if (!page.hasMore) break
    if (page.nextAfterSequence <= afterSequence) {
      throw new Error('Execution Evidence page did not advance')
    }
    afterSequence = page.nextAfterSequence
  }
  // Sequence is a stable timeline position, not a row count (offline aggregation leaves gaps).
  if (throughSequence !== null && (evidence.at(-1)?.sequence ?? 0) !== throughSequence) {
    throw new Error('Execution Evidence history is incomplete')
  }
  return evidence
}

export async function loadExecutionNarrationBodies(
  evidence: AgentRunExecutionEvidenceView[],
  requestContent: (evidenceId: string) => Promise<{ payload: unknown }>
): Promise<Map<string, string>> {
  const bodies = new Map<string, string>()
  // Only hydrate displayed narration. Tool results keep their existing expand-to-load path;
  // hidden reasoning is neither requested nor exposed by this adapter.
  for (const item of evidence) {
    if (item.eventType !== 'agent.text.block' || !item.isTruncated || !item.contentBlobId) continue
    const response = await requestContent(item.id)
    const text = executionEvidenceResultText(item.eventType, response.payload)
    if (text === null) throw new Error('Execution narration content is unavailable')
    bodies.set(`narration:${item.id}`, text)
  }
  return bodies
}

export type ThreadConversationTimelineItem =
  | { kind: 'member_joined'; id: string; createdAt: string; receipt: MemberCreationView }
  | {
      kind: 'task_card'
      id: string
      createdAt: string
      task: TaskView
    }
  | {
      kind: 'camp_message'
      id: string
      createdAt: string
      message: ThreadMessageView
      runtimeImageGroups: AgentRunImagesView[]
      interruptedRun?: AgentRunView
    }
  | {
      kind: 'run_file_changes'
      id: string
      createdAt: string
      changes: AgentRunFileChangesView
    }
  | {
      kind: 'run_images'
      id: string
      createdAt: string
      images: AgentRunImagesView
    }
  | {
      kind: 'run_artifacts'
      id: string
      createdAt: string
      run: AgentRunView
      imageGroups: AgentRunImagesView[]
      memberCreations: MemberCreationView[]
      fileChanges: AgentRunFileChangesView[]
    }
  | {
      kind: 'stop_event'
      id: string
      createdAt: string
      threadTurnId: string
      elapsedLabel: string
      hasUnsettledExternalEffects: boolean
    }

const TIMELINE_KIND_RANK: Record<ThreadConversationTimelineItem['kind'], number> = {
  camp_message: 0,
  task_card: 1,
  member_joined: 1,
  stop_event: 2,
  run_images: 3,
  run_artifacts: 3,
  run_file_changes: 4
}

function compareTimelinePresentationOrder(
  left: ThreadConversationTimelineItem,
  right: ThreadConversationTimelineItem
): number {
  return left.createdAt.localeCompare(right.createdAt)
    || TIMELINE_KIND_RANK[left.kind] - TIMELINE_KIND_RANK[right.kind]
    || left.id.localeCompare(right.id)
}

export function campConversationTimeline(
  messages: ThreadMessageView[],
  turns: ThreadSnapshot['turns'] = [],
  agentRuns: ThreadSnapshot['agentRuns'] = [],
  tasks: ThreadSnapshot['tasks'] = [],
  agentRunFileChanges: ThreadSnapshot['agentRunFileChanges'] = [],
  agentRunImages: AgentRunImagesView[] = [],
  memberCreations: MemberCreationView[] = []
): ThreadConversationTimelineItem[] {
  const taskCards: ThreadConversationTimelineItem[] = tasks.map((task) => ({
    kind: 'task_card',
    id: `task:${task.taskId}`,
    createdAt: task.createdAt,
    task
  }))
  const runFileChangeCards: ThreadConversationTimelineItem[] = agentRunFileChanges.map((changes) => ({
    kind: 'run_file_changes',
    id: `run-file-changes:${changes.agentRunId}:${changes.executionEpoch}`,
    createdAt: changes.completedAt,
    changes
  }))
  const publicMessages = messages
    .filter((message) => {
      const kind = (message.presentation as { kind?: string } | null)?.kind
      const isLegacyApprovalResolution = message.authorType === 'system'
        && message.authorId === 'approval'
      return kind !== 'a2a_event' && kind !== 'task_event' && !isLegacyApprovalResolution
    })
    .map((message): Extract<ThreadConversationTimelineItem, { kind: 'camp_message' }> => ({
      kind: 'camp_message',
      id: message.id,
      createdAt: message.createdAt,
      message,
      runtimeImageGroups: []
    }))
  const publicAgentMessageRunIds = new Set(
    publicMessages.flatMap((item) => item.message.authorType === 'agent'
      ? item.message.sourceAgentRunId ?? []
      : [])
  )
  const runById = new Map(agentRuns.map((run) => [run.id, run]))
  const runImageCards: ThreadConversationTimelineItem[] = agentRunImages
    .filter((images) => {
      if (images.images.length === 0) return false
      if (publicAgentMessageRunIds.has(images.agentRunId)) return true
      const status = runById.get(images.agentRunId)?.status
      return status !== undefined && !NON_TERMINAL_RUNS.has(status)
    })
    .map((images) => ({
      kind: 'run_images',
      id: `run-images:${images.agentRunId}:${images.executionEpoch}`,
      createdAt: images.createdAt,
      images
    }))
  const unsettledTurnIds = new Set(
    agentRuns
      .filter((run) => run.hasUnsettledExternalEffects)
      .map((run) => run.threadTurnId)
  )
  const automationStoppedTurnIds = new Set(agentRuns
    .filter(run => run.threadTurnId !== null && automationStopReasons.has(run.cancelReasonCode ?? ''))
    .map(run => run.threadTurnId))
  const stopEvents: ThreadConversationTimelineItem[] = turns
    .filter((turn) => turn.status === 'cancelled' && turn.cancelRequestedAt !== null && !automationStoppedTurnIds.has(turn.id))
    .map((turn) => ({
      kind: 'stop_event',
      id: `stop:${turn.id}`,
      createdAt: turn.cancelRequestedAt as string,
      threadTurnId: turn.id,
      elapsedLabel: formatStopElapsed(turn.createdAt, turn.cancelRequestedAt as string),
      hasUnsettledExternalEffects: unsettledTurnIds.has(turn.id)
    }))

  const sortedMessages = publicMessages.sort((left, right) => {
    return left.message.sequence - right.message.sequence
      || compareTimelinePresentationOrder(left, right)
  })
  const joinedCards: ThreadConversationTimelineItem[] = memberCreations
    .filter((receipt) => {
      const run = receipt.sourceAgentRunId ? runById.get(receipt.sourceAgentRunId) : undefined
      // A successful creation is durable even if its Run later fails or is cancelled.
      // Old receipts and unavailable Runs remain readable without guessing an origin.
      return !run || !NON_TERMINAL_RUNS.has(run.status)
    })
    .map((receipt) => ({
      kind: 'member_joined', id: receipt.creationId,
      createdAt: (receipt.sourceAgentRunId ? runById.get(receipt.sourceAgentRunId)?.endedAt : null) ?? receipt.createdAt,
      receipt
    }))
  const sortedCards = [...taskCards, ...stopEvents, ...runImageCards, ...runFileChangeCards, ...joinedCards]
    .sort(compareTimelinePresentationOrder)
  const sortedItems: ThreadConversationTimelineItem[] = []
  let messageIndex = 0
  let cardIndex = 0
  // Sequence is authoritative for messages even when the wall clock moves back.
  // Merge separately ordered streams instead of using a non-transitive comparator.
  while (messageIndex < sortedMessages.length && cardIndex < sortedCards.length) {
    if (compareTimelinePresentationOrder(sortedMessages[messageIndex], sortedCards[cardIndex]) <= 0) {
      sortedItems.push(sortedMessages[messageIndex++])
    } else {
      sortedItems.push(sortedCards[cardIndex++])
    }
  }
  sortedItems.push(...sortedMessages.slice(messageIndex), ...sortedCards.slice(cardIndex))
  const lastPublicMessageByRunId = new Map<string, Extract<ThreadConversationTimelineItem, { kind: 'camp_message' }>>()
  for (const item of sortedMessages) {
    if (item.kind === 'camp_message'
      && item.message.authorType === 'agent'
      && item.message.sourceAgentRunId) {
      lastPublicMessageByRunId.set(item.message.sourceAgentRunId, item)
    }
  }
  for (const run of agentRuns) {
    const message = lastPublicMessageByRunId.get(run.id)
    if (message && isUserInterruptedRun(run)) message.interruptedRun = run
  }
  const anchoredCardIds = new Set<string>()
  const cardsByAnchorMessageId = new Map<string, ThreadConversationTimelineItem[]>()
  for (const card of [...runImageCards, ...joinedCards, ...runFileChangeCards]) {
    if (card.kind !== 'run_file_changes' && card.kind !== 'run_images' && card.kind !== 'member_joined') continue
    const runId = card.kind === 'run_images' ? card.images.agentRunId
      : card.kind === 'run_file_changes' ? card.changes.agentRunId : card.receipt.sourceAgentRunId
    if (!runId) continue
    // With no public message, place the images immediately before that Run's Files Changed.
    const fileCard = card.kind === 'run_images'
      ? runFileChangeCards.find((candidate) => candidate.kind === 'run_file_changes'
        && candidate.changes.agentRunId === runId && candidate.changes.executionEpoch === card.images.executionEpoch)
      : undefined
    const anchor = lastPublicMessageByRunId.get(runId) ?? fileCard
    if (!anchor) continue
    anchoredCardIds.add(card.id)
    if (card.kind === 'run_images' && anchor.kind === 'camp_message') {
      anchor.runtimeImageGroups.push(card.images)
      anchor.runtimeImageGroups.sort((left, right) => left.createdAt.localeCompare(right.createdAt)
        || left.executionEpoch - right.executionEpoch)
      continue
    }
    cardsByAnchorMessageId.set(
      anchor.id,
      [...(cardsByAnchorMessageId.get(anchor.id) ?? []), card].sort((left, right) =>
        TIMELINE_KIND_RANK[left.kind] - TIMELINE_KIND_RANK[right.kind]
          || (left.kind === 'member_joined' && right.kind === 'member_joined'
            ? left.receipt.createdAt.localeCompare(right.receipt.createdAt) : 0)
          || compareTimelinePresentationOrder(left, right)
      )
    )
  }

  const anchoredItems = sortedItems.flatMap((item) => {
    if (anchoredCardIds.has(item.id)) return []
    const cards = cardsByAnchorMessageId.get(item.id) ?? []
    return item.kind === 'run_file_changes' ? [...cards, item] : [item, ...cards]
  })
  const outputsByRunId = new Map<string, Extract<ThreadConversationTimelineItem, { kind: 'run_artifacts' }>>()
  // Terminal artifacts without a public message still belong to the executing member.
  // Keep their first timeline position and group every epoch under that exact Run once.
  return anchoredItems.flatMap((item): ThreadConversationTimelineItem[] => {
    if (item.kind !== 'run_images' && item.kind !== 'run_file_changes' && item.kind !== 'member_joined') return [item]
    const runId = item.kind === 'run_images' ? item.images.agentRunId
      : item.kind === 'run_file_changes' ? item.changes.agentRunId : item.receipt.sourceAgentRunId
    if (!runId) return [item]
    const run = runById.get(runId)
    if (!run || NON_TERMINAL_RUNS.has(run.status) || publicAgentMessageRunIds.has(runId)) return [item]
    const existing = outputsByRunId.get(runId)
    const output = existing ?? {
      kind: 'run_artifacts', id: `run-artifacts:${runId}`, createdAt: item.createdAt,
      run, imageGroups: [], memberCreations: [], fileChanges: []
    } satisfies Extract<ThreadConversationTimelineItem, { kind: 'run_artifacts' }>
    if (item.kind === 'run_images') output.imageGroups.push(item.images)
    else if (item.kind === 'member_joined') {
      output.memberCreations.push(item.receipt)
      output.memberCreations.sort((left, right) => left.createdAt.localeCompare(right.createdAt)
        || left.creationId.localeCompare(right.creationId))
    } else output.fileChanges.push(item.changes)
    outputsByRunId.set(runId, output)
    return existing ? [] : [output]
  })
}

export function formatStopElapsed(createdAt: string, cancelRequestedAt: string): string {
  const started = new Date(createdAt).getTime()
  const stopped = new Date(cancelRequestedAt).getTime()
  if (!Number.isFinite(started) || !Number.isFinite(stopped)) return uiAttribute("0 秒")
  const seconds = Math.max(0, Math.round((stopped - started) / 1_000))
  if (seconds < 60) return uiAttribute("{0} 秒", String(seconds))
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  return remainder
    ? uiAttribute('{0}分{1}秒', minutes, remainder)
    : uiAttribute('{0}分', minutes)
}

export function campInspectorMembers(
  members: ReadonlyArray<ThreadSnapshot['members'][number]>
): ThreadSnapshot['members'] {
  return members
    .filter((member) => member.membershipStatus === 'active' && member.profilePresence !== 'removed')
    .slice()
    .sort((left, right) => left.memberOrder - right.memberOrder || left.agentId.localeCompare(right.agentId))
}

export const campMemberIsLeadEligible = memberCanReceive

export function structuredThreadContentPlainText(
  content: StructuredThreadMessageContent,
  members: ReadonlyArray<Pick<ThreadSnapshot['members'][number], 'agentId' | 'displayName'>>,
  currentUserName = '你'
): string {
  const names = new Map(members.map((member) => [member.agentId, member.displayName]))
  const parts = content.map((segment) => {
    if (segment.kind === 'text') return segment.text
    if (segment.kind === 'project_file_reference') return projectFileLink(segment)
    if (isReferenceSegment(segment)) return projectReference(segment)
    if (segment.kind === 'all_members_mention') return '@所有队员'
    if (segment.kind === 'current_user_mention') return `@${currentUserName}`
    if (segment.kind === 'skill_mention') return `/${segment.nameAtSend}`
    if (segment.kind === 'external_quote') {
      const attachments = segment.attachmentSummaries
        .map((attachment) => `\n> [附件] ${attachment.name}${attachment.mediaType ? ` (${attachment.mediaType})` : ''}`)
        .join('')
      const body = segment.body.length > 0
        ? segment.body.replaceAll('\n', '\n> ')
        : '（无文本）'
      return `引用 ${segment.senderDisplayName}：\n> ${body}${attachments}`
    }
    return `@${names.get(segment.agentId) ?? '不可用队员'}`
  })
  return content[0]?.kind === 'current_user_mention' && parts.slice(1).some(Boolean)
    ? `${parts[0]} ${parts.slice(1).join('')}`
    : parts.join('')
}

export function projectLeadingCurrentUserMentionMarkdownBody(
  content: StructuredThreadMessageContent | null,
  members: ReadonlyArray<Pick<ThreadSnapshot['members'][number], 'agentId' | 'displayName'>>
): string | null {
  if (!content) return null
  const leadingSegment = content[0]
  if (
    leadingSegment?.kind !== 'current_user_mention'
    || leadingSegment.userId !== 'local_user'
    || content.slice(1).some((segment) => segment.kind === 'current_user_mention')
  ) return null

  return structuredThreadContentMarkdownParts(content.slice(1), members).join('')
}

function structuredThreadContentMarkdownParts(
  content: StructuredThreadMessageContent,
  members: ReadonlyArray<Pick<ThreadSnapshot['members'][number], 'agentId' | 'displayName'>>
): string[] {
  const names = new Map(members.map((member) => [member.agentId, member.displayName]))
  return content.map((segment) => {
    if (segment.kind === 'text') return segment.text
    if (segment.kind === 'project_file_reference') return projectFileLink(segment)
    if (isReferenceSegment(segment)) return projectReference(segment)
    if (segment.kind === 'all_members_mention') return escapeMarkdownLiteral('@所有队员')
    if (segment.kind === 'member_mention') {
      return escapeMarkdownLiteral(`@${names.get(segment.agentId) ?? '不可用队员'}`)
    }
    if (segment.kind === 'skill_mention') {
      return escapeMarkdownLiteral(`/${segment.nameAtSend}`)
    }
    if (segment.kind === 'external_quote') {
      return escapeMarkdownLiteral(`引用 ${segment.senderDisplayName}：${segment.body}`)
    }
    return ''
  })
}

function inlineMentionMarkdown(
  content: StructuredThreadMessageContent,
  members: ThreadSnapshot['members'],
  pendingMemberProfiles: readonly PendingMemberMentionProfile[],
  onActivateMemberMention?: (agentId: string, trigger: HTMLElement, focusPanel: boolean) => void,
  onActivateCurrentUserMention?: (trigger: HTMLElement, focusPanel: boolean) => void
): { markdown: string; inlineContent: Record<string, React.ReactNode> } {
  const parts = structuredThreadContentMarkdownParts(content, [...pendingMemberProfiles, ...members])
  const source = parts.join('')
  const inlineContent: Record<string, React.ReactNode> = {}
  if (!content.some((segment) => segment.kind === 'member_mention' || segment.kind === 'current_user_mention')) {
    return { markdown: source, inlineContent }
  }
  const prefix = markdownInlineContentPrefix(source)
  // Reuse a placeholder per identity so repeated Markdown reference labels still match.
  const memberTokens = new Map<string, string>()
  content.forEach((segment, index) => {
    if (segment.kind === 'current_user_mention') {
      const token = `${prefix}END`
      inlineContent[token] ??= <CurrentUserMentionToken onActivate={onActivateCurrentUserMention} />
      parts[index] = token + (index === 0 && content.length > 1 ? ' ' : '')
    } else if (segment.kind === 'member_mention') {
      const { agentId } = segment
      const token = memberTokens.get(agentId) ?? `${prefix}${index}END`
      memberTokens.set(agentId, token)
      inlineContent[token] ??= (
        <MemberMentionToken
          agentId={agentId}
          member={members.find((member) => member.agentId === agentId)}
          pendingProfile={pendingMemberProfiles.find((profile) => profile.agentId === agentId)}
          onActivate={onActivateMemberMention}
        />
      )
      parts[index] = token
    }
  })
  return { markdown: parts.join(''), inlineContent }
}

function escapeMarkdownLiteral(value: string): string {
  return value
    .replace(/[\r\n]+/g, ' ')
    .replace(/([\\`*_{}\[\]()<>#+\-.!|])/g, '\\$1')
}

export function emptyThreadRuntimeSummary(
  members: ThreadSnapshot['members'],
  agents: AgentProfile[]
): string {
  const activeMembers = members.filter((member) =>
    member.membershipStatus === 'active' && member.profilePresence === 'present'
  )
  if (activeMembers.length === 0) return uiAttribute("暂无在队的队员")

  const profileById = new Map(agents.map((agent) => [agent.agentId, agent]))
  const profiles = activeMembers.map((member) => profileById.get(member.agentId))
  if (profiles.some((profile) => !profile)) return uiAttribute("正在检查智能体…")

  const readyCount = profiles.filter((profile) => (
    profile?.runtimeReadiness.status === 'ready'
    || profile?.runtimeReadiness.status === 'light_ready'
    || profile?.runtimeReadiness.status === 'installed_unverified'
  )).length
  if (readyCount === activeMembers.length) return uiAttribute("智能体可用")
  if (readyCount === 0) return uiAttribute("智能体不可用")
  return uiAttribute("{0}/{1} 个智能体可用", String(readyCount), String(activeMembers.length))
}

export function QuickChatWorkspace({
  agents,
  recentThreads,
  firstRunThreadId = null,
  onOpenThread,
  onNewConversation,
  onOpenMembers,
  onOpenRuntimeSettings
}: {
  agents: AgentProfile[]
  recentThreads: NavigationThreadItem[]
  firstRunThreadId?: string | null
  onOpenThread(thread: NavigationThreadItem): void
  onNewConversation(): void
  onOpenMembers(): void
  onOpenRuntimeSettings(): void
}): JSX.Element {
  const hasAvailableMember = agents.some((agent) => agent.presence === 'present' && isNewConversationMemberAvailable({
    runtimeConfigured: agent.runtimeConfiguration !== null,
    runtimeReadiness: agent.runtimeReadiness.status
  }))
  return (
    <section className="workspace-shell new-conversation-workspace quick-chat-workspace" aria-label={uiAttribute("快速对话")}>
      <div className="new-conversation-main">
        <div className="new-conversation-stage">
          {recentThreads.length === 0 && <>
          <RovaiBrandMark className="quick-chat-mark" width={96} height={66} wide />
          <h2>{hasAvailableMember ? uiAttribute("开始一段协作") : uiAttribute("还没有可用的队员")}</h2>
          <p className="quick-chat-subline">{hasAvailableMember ? uiAttribute("选好队员，写下你想完成的事。") : uiAttribute("先添加队员或完成运行配置。")}</p>
          <div className={`quick-chat-empty${hasAvailableMember ? '' : ' quick-chat-empty-unavailable'}`}>
            {hasAvailableMember
              ? <button className="quick-chat-create" type="button" onClick={onNewConversation}><span aria-hidden="true">＋</span><UiText zh={"新对话"} /></button>
              : <>
                  <button className="quick-chat-create" type="button" onClick={onOpenMembers}>
                    <NavigationIcon name="user" /><UiText zh="前往队员" />
                  </button>
                  <button className="quick-chat-secondary" type="button" onClick={onOpenRuntimeSettings}>
                    <NavigationIcon name="cpu" /><UiText zh="查看智能体" />
                  </button>
                </>}
          </div>
          </>}
          {recentThreads.length > 0 && (
            <div className="quick-chat-continue" aria-label={uiAttribute("最近对话")}>
              <header className="quick-chat-continue-title"><h2><UiText zh={"最近对话"} /></h2><button className="quiet-button" type="button" onClick={onNewConversation}><span aria-hidden="true">＋</span><UiText zh={"新对话"} /></button></header>
              {recentThreads.map((thread) => (
                <button className="quick-chat-continue-row" type="button" key={thread.id} onClick={() => onOpenThread(thread)}>
                  <span className="camp-marker-slot" aria-hidden="true">
                    {thread.marker === 'unread_completed' && <i className="task-dot camp-marker-unread_completed" />}
                  </span>
                  <span className="truncate" title={formatThreadTitle(thread, firstRunThreadId)}>{formatThreadTitle(thread, firstRunThreadId)}</span>
                  {thread.marker === 'loading' && <span className="camp-loading-spinner camp-marker-loading" role="img" aria-label={uiAttribute("正在运行")} />}
                  <small>{relativeTimeLabel(thread.lastActivityAt)}</small>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

type PendingMemberMentionProfile = Pick<AgentProfile, 'agentId' | 'displayName'>
const EMPTY_PENDING_MEMBER_PROFILES: readonly PendingMemberMentionProfile[] = []
const EMPTY_CAMP_MESSAGES: ThreadMessageView[] = []
const EMPTY_LIVE_RUNTIME_EVENTS: LiveRuntimeEvent[] = []

function highlightNotificationTarget(target: HTMLElement): void {
  target.classList.add('notification-focus-target')
  window.setTimeout(() => target.classList.remove('notification-focus-target'), 1_800)
}

// Subscribe to split geometry in this leaf so resizing does not rerender the timeline.
function RevealConversation({ notificationActive, navigationActive, onHidePreview }: {
  notificationActive: boolean
  navigationActive: boolean
  onHidePreview?(): void
}): null {
  const layout = useOptionalFilePreviewLayout()
  useLayoutEffect(() => {
    if (!layout?.visible || (!notificationActive && !navigationActive)) return
    if (layout.compact) onHidePreview?.()
    else if (navigationActive && layout.expanded) {
      layout.cancelResize()
      layout.setFoldPreview(null)
      layout.setExpanded(false, false)
    }
  }, [notificationActive, navigationActive, layout, onHidePreview])
  return null
}

export interface ThreadWorkspaceHandle {
  inviteMembers(): void
  flushPendingDraft(): Promise<void>
  setPendingRoster(roster: ConversationRoster): void
  focusComposer(): void
}

export function ThreadWorkspace({
  ref,
  snapshot: suppliedSnapshot,
  onLoadHistoricalRun,
  onMessageMember,
  pendingSetup,
  navigationFindIntent = null,
  onNavigationFindConsumed,
  userAnchorNavigation,
  missionBoard = null,
  previewTabsInPane = false,
  executionAutoOpen = false,
  suppressExecutionAutoOpen: suppressExecutionAutoOpenForSurface = false,
  initialComposerDraft = null,
  onInitialComposerDraftConsumed,
  openCoverage = null,
  messageHistory = null,
  onLoadEarlierMessages,
  optimisticMessages = EMPTY_CAMP_MESSAGES,
  imagePublications,
  projectName,
  agents,
  installations = [],
  liveRuntimeEvents = EMPTY_LIVE_RUNTIME_EVENTS,
  busy,
  onSend,
  onWithdrawMessage,
  onMessageMutation,
  onForkMessage,
  forkBusy = false,
  reeditStore,
  onReconcileDelivery,
  onPendingThreadLeave,
  onThreadLeaveGuardChange,
  onChangeLead,
  onAddMembers,
  onPreviewMemberRemoval,
  onRemoveGuest,
  onRemoveMember,
  onTasksChanged,
  onResolveApproval,
  onRespondInteraction,
  cancellingTurnIds = new Set<string>(),
  cancellingRunIds = new Set<string>(),
  confirmingRunIds = new Set<string>(),
  onCancelAgentRun = async () => undefined,
  stopping,
  executionPlacement = 'inspector',
  onExecutionPlacementChange = async () => undefined,
  worldMapEnabled = true,
  workspaceEntrySnapshotReady = true,
  inspectorVisible = false,
  inspectorTab: controlledInspectorTab,
  detailEntryHost,
  singleChatVisible = false,
  onOpenSingleChat = () => undefined,
  onCloseSingleChat = () => undefined,
  onCloseInspector = () => undefined,
  onInspectorTabChange,
  onOpenInspector,
  notificationFocus = null,
  onNotificationFocusPresented,
  onVisibleNotificationSources,
  onVisibleSingleChatSources,
  singleChatTarget,
  runtimeRecovery = null,
  firstRunThread = null,
  firstRunThreadId = null,
  onConfigureRuntime,
  onOpenMembers,
  onDismissRuntimeRecovery,
  onNotify = () => undefined,
  onNotifyError
}: {
  ref?: Ref<ThreadWorkspaceHandle>
  snapshot: ThreadSnapshot
  onLoadHistoricalRun?(runId: string): Promise<AgentRunView | null>
  onMessageMember?(agentId: string): void
  pendingSetup?: PendingThreadSetup
  navigationFindIntent?: NavigationFindIntent | null
  onNavigationFindConsumed?(intent: NavigationFindIntent): void
  userAnchorNavigation?: ThreadUserAnchorNavigation
  missionBoard?: React.ReactNode
  previewTabsInPane?: boolean
  executionAutoOpen?: boolean
  suppressExecutionAutoOpen?: boolean
  initialComposerDraft?: ThreadComposerDraftView | null
  onInitialComposerDraftConsumed?(draft: ThreadComposerDraftView): void
  openCoverage?: ThreadOpenProjection['coverage'] | null
  messageHistory?: ThreadOpenMessageCoverage | null
  onLoadEarlierMessages?(): Promise<void>
  optimisticMessages?: ThreadMessageView[]
  imagePublications?: readonly ImagePublication[]
  projectName: string | null
  agents: AgentProfile[]
  installations?: AdapterInstallation[]
  liveRuntimeEvents?: LiveRuntimeEvent[]
  busy: boolean
  onSend(draft: ThreadComposerDraftView, deliveryMode?: 'start' | 'steer', steerTargets?: Array<{agentRunId: string; executionEpoch: number}>,
    displayedImages?: ReadonlyMap<string, ImagePreviewUrl>, pendingSnapshot?: ThreadSnapshot): Promise<ThreadMessageSendReceipt | void>
  onWithdrawMessage?(message: ThreadMessageView): Promise<void>
  onMessageMutation?(threadId: string): Promise<void>
  onForkMessage?(message: ThreadMessageView): void
  forkBusy?: boolean
  reeditStore?: MessageReeditStore
  onReconcileDelivery?(deliveryId: string): Promise<string>
  onPendingThreadLeave?(draft: ThreadComposerDraftView): Promise<void>
  onThreadLeaveGuardChange?(threadId: string, guard: ThreadLeaveGuard | null): void
  onChangeLead(agentId: string): Promise<void>
  onAddMembers?(agentIds: string[]): Promise<ThreadMemberAddOutcome>
  onPreviewMemberRemoval?(agentId: string): Promise<ThreadMemberRemovalPreview | null>
  onRemoveGuest?(threadId: string, requestId: string): Promise<void>
  onRemoveMember?(command: RemoveThreadMemberCommand): Promise<ThreadMemberRemoveOutcome>
  onTasksChanged(): Promise<void>
  onResolveApproval(approval: ActionApprovalView, optionId: string): void | Promise<void>
  onRespondInteraction?(interaction: NativeInteractionView, answer: NativeInteractionAnswer): Promise<NativeInteractionResult>
  cancellingTurnIds?: ReadonlySet<string>
  cancellingRunIds?: ReadonlySet<string>
  confirmingRunIds?: ReadonlySet<string>
  onCancelAgentRun?(run: AgentRunView): Promise<void>
  stopping: boolean
  /** Retained only for source compatibility; the public Composer exposes no Stop action. */
  onStop?(): void
  executionPlacement?: ExecutionConsolePlacement
  onExecutionPlacementChange?(placement: ExecutionConsolePlacement): Promise<ExecutionConsolePlacement | void>
  worldMapEnabled?: boolean
  workspaceEntrySnapshotReady?: boolean
  inspectorVisible?: boolean
  inspectorTab?: ThreadInspectorTab
  detailEntryHost?: HTMLElement | null
  singleChatVisible?: boolean
  onOpenSingleChat?(): void
  onCloseSingleChat?(): void
  onCloseInspector?(): void
  onInspectorTabChange?(tab: ThreadInspectorTab): void
  onOpenInspector?(tab: ThreadInspectorTab): void
  notificationFocus?: NotificationFocusTarget | null
  onNotificationFocusPresented?(requestId: number): void
  onVisibleNotificationSources?(sources: VisibleNotificationSources): void
  onVisibleSingleChatSources?(sources: VisibleNotificationSources): void
  singleChatTarget?: import("@contracts").NotificationSingleChatSource & { requestId: number } | null
  runtimeRecovery?: ThreadRuntimeRecovery | null
  firstRunThread?: FirstRunThreadContext | null
  firstRunThreadId?: string | null
  onConfigureRuntime?(agentId: string): void
  onOpenMembers?(): void
  onDismissRuntimeRecovery?(): void
  onNotify?(message: string): void
  onNotifyError?(message: string): void
}): JSX.Element {
  const taskCapability = useTaskCapability()
  const tasksEnabled = taskCapability.enabled && suppliedSnapshot.tasksEnabled
  const taskFocusWasRemoved = !tasksEnabled && typeof document !== 'undefined' && !!document.activeElement?.closest('.task-panel-scroll, .camp-detail-entry[data-detail="tasks"], .task-editor-dialog, .task-cancel-dialog')
  const [historicalRun, setHistoricalRun] = useState<AgentRunView | null>(null)
  const client = useThreadClient()
  const [composerLocalStatus, setComposerLocalStatus] = useState<ComposerLocalStatus>({
    hasContent: false,
    hasExplicitRecipient: false,
    hasAllMembers: false,
    hasUnavailableAtom: false,
    memberAgentIds: [],
    receivingMemberAgentIds: []
  })
  // The first editor projection arrives after the draft is restored. Null means
  // the editor has not reported its atoms yet, including any retained mentions.
  const [liveComposerAtoms, setLiveComposerAtoms] = useState<{
    threadId: string; content: ComposerDocument
  } | null>(null)
  const lastMentionThread = useRef<string | null>(null)
  const editorAtoms = liveComposerAtoms?.threadId === suppliedSnapshot.thread.id ? liveComposerAtoms.content : null
  const pendingConfig = usePendingThreadConfiguration(suppliedSnapshot, projectName, agents, client, editorAtoms, pendingSetup)
  const pendingConfigRef = useRef(pendingConfig)
  pendingConfigRef.current = pendingConfig
  const [projectStoppedSend, setProjectStoppedSend] = useState(false)
  const pendingComposer = pendingConfig !== null
  const localSnapshot = pendingConfig?.preview ?? suppliedSnapshot
  const snapshot = useMemo(() => historicalRun && !localSnapshot.agentRuns.some(run => run.id === historicalRun.id)
    ? { ...localSnapshot, agentRuns: [...localSnapshot.agentRuns, historicalRun] }
    : localSnapshot, [localSnapshot, historicalRun])
  const oneOnOne = snapshot.thread.conversationShape === 'one_on_one'
  const isUpgrading = useOneOnOneUpgrade(snapshot.thread)
  const queuedEditRef = useRef(false)
  const [queuedEditBusy, setQueuedEditBusy] = useState(false)
  const displayedComposerImages = useMemo(() => new Map<string, ImagePreviewUrl>(), [client, snapshot.thread.id])
  useEffect(() => () => releaseUnshownUserImages(client, snapshot.thread.id), [client, snapshot.thread.id])
  const interfaceLanguage = useInterfaceLanguage()
  const messageTimeDate = useMessageTimeDate()
  const { profile: currentUserProfile } = useCurrentUserProfile()
  const currentUserName = currentUserDisplayName(currentUserProfile)
  const filePreview = useOptionalFilePreview()
  const rightPreviewBlocksExecutionAutoOpen = executionPlacement === 'right'
    && Boolean(filePreview?.paneVisible && filePreview.activeTab && filePreview.activeTab.kind !== 'execution')
  const replyReader = useMemo(() => new ThreadReplyReader(snapshot.thread.id, client), [snapshot.thread.id, client])
  const replyDetail = useSyncExternalStore(replyReader.subscribe, replyReader.getSnapshot, replyReader.getSnapshot)
  const [replyFull, setReplyFull] = useState(false)
  const [replyWidth, setReplyWidth] = useState(466)
  const [replyExecutionVisible, setReplyExecutionVisible] = useState(false)
  const replyExecutionHost = useRef<HTMLDivElement>(null)
  const replyExecutionPanelRef = useRef<HTMLElement>(null)
  const closeReplyExecution = useCallback(() => setReplyExecutionVisible(false), [])
  const dismissReplyExecution = useThreadPanelDismiss({
    visible: !!replyDetail.messageId && replyExecutionVisible, panelRef: replyExecutionPanelRef, onClose: closeReplyExecution
  })
  const replyTrigger = useRef<HTMLElement | null>(null)
  useEffect(() => replyReader.start(), [replyReader])
  const replyRunAnchors = snapshot.agentRuns.filter(run => run.status === 'running' || run.status === 'waiting')
    .map(run => run.anchorMessageId).filter((id): id is string => !!id).sort().join('\n')
  useEffect(() => replyReader.setRunAnchors(replyRunAnchors.split('\n').filter(Boolean)), [replyReader, replyRunAnchors])
  useEffect(() => { setReplyFull(false); setReplyExecutionVisible(false) }, [replyReader])
  const closeReplyDetails = useCallback((restoreFocus = true): void => {
    setReplyExecutionVisible(false)
    setReplyFull(false)
    replyReader.close()
    if (restoreFocus) requestAnimationFrame(() => replyTrigger.current?.focus({ preventScroll: true }))
  }, [replyReader])
  const openReplyDetails = (messageId: string): void => {
    cancelReplyReveal()
    replyTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    filePreview?.hidePane()
    onCloseInspector()
    onCloseSingleChat()
    setReplyExecutionVisible(false)
    replyReader.open(messageId)
  }
  useEffect(() => {
    if (filePreview?.paneVisible) closeReplyDetails()
  }, [filePreview?.paneVisible, closeReplyDetails])
  useEffect(() => {
    if (!replyDetail.messageId) return
    const escape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented
        || document.querySelector('.app-dialog, .mention-profile-popover, [role="menu"][data-state="open"], [data-radix-popper-content-wrapper]')) return
      // Each overlaid Thread panel owns its first Escape.
      if (replyExecutionVisible || inspectorVisible || singleChatVisible) return
      closeReplyDetails()
      event.preventDefault()
      event.stopPropagation()
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [replyDetail.messageId, replyExecutionVisible, inspectorVisible, singleChatVisible, closeReplyDetails])
  const initializePreviewMinimumWidth = useInitializeFilePreviewMinimumWidth()
  useEffect(() => {
    filePreview?.syncFileChanges(snapshot.thread.id, snapshot.agentRunFileChanges)
  }, [filePreview?.syncFileChanges, snapshot.agentRunFileChanges, snapshot.thread.id])
  const executionPreviewHost = useExecutionPreviewHost(snapshot.thread.id)
  const notifyError = onNotifyError ?? onNotify
  const openCurrentAgentRunFile = useCallback((
    changes: AgentRunFileChangesView,
    evidenceFileId: string
  ): void => {
    void openAgentRunCurrentFilePreview({
      filePreview,
      threadId: snapshot.thread.id,
      changes,
      evidenceFileId,
      onError: notifyError
    })
  }, [filePreview, notifyError, snapshot.thread.id])
  const [, setComposerDraftProjectionVersion] = useState(0)
  const [draftLoadState, setDraftLoadState] = useState<DraftLoadState>({ state: 'loading' })
  const [composerPersistenceError, setComposerPersistenceError] = useState<Error | null>(null)
  const [memberInvitationThreadId, setMemberInvitationThreadId] = useState<string | null>(null)
  const [fileInsertionPending, setFileInsertionPending] = useState(false)
  const singleChatLeaveGuardRef = useRef<(() => ThreadLeavePreparation) | null>(null)
  const bindSingleChatLeaveGuard = useCallback((guard: (() => ThreadLeavePreparation) | null): void => {
    singleChatLeaveGuardRef.current = guard
  }, [])
  const [preparingAttachments, setPreparingAttachments] = useState<Array<{ id: string; name: string; kind: AttachmentKind }>>([])
  const preparingAttachmentNames = useRef(new Map<string, string>())
  const [pasteMessage, setPasteMessage] = useState<string | null>(null)
  const [failedAttachments, setFailedAttachments] = useState<Array<{ id: string; name: string; kind: AttachmentKind; error: string }>>([])
  const [attachmentDragState, setAttachmentDragState] = useState<AttachmentDragKind | null>(null)
  const [composerSubmitting, setComposerSubmitting] = useState(false)
  const [composerInviteMessage, setComposerInviteMessage] = useState<string | null>(null)
  const [routingMutating, setRoutingMutating] = useState(false)
  const mobile = useMobileLayout()
  const suppressExecutionAutoOpen = !executionAutoOpen || mobile || suppressExecutionAutoOpenForSurface
  const composerAction = useRef<Promise<boolean> | null>(null)
  const beginComposerAction = (): ((success: boolean) => void) => {
    let finish!: (success: boolean) => void
    composerAction.current = new Promise(resolve => { finish = resolve })
    return success => {
      composerAction.current = null
      finish(success)
    }
  }
  const composerLockAwaitingDisabledCommitRef = useRef(false)
  const [replyInteractionError, setReplyInteractionError] = useState<string | null>(null)
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null)
  const [messageRemoval, setMessageRemoval] = useState<{
    message: ThreadMessageView; kind: 'withdraw' | 'delete'; commandId: string
  } | null>(null)
  const [messageEdit, setMessageEdit] = useState<{ id: string; contentWidth?: number } | null>(null)
  const editingMessageId = messageEdit?.id
  const [deliveryMode, setDeliveryMode] = useState<'start' | 'steer'>('steer')
  useEffect(() => setDeliveryMode('steer'), [snapshot.thread.id])
  const [withdrawingMessageId, setWithdrawingMessageId] = useState<string | null>(null)
  const [withdrawalError, setWithdrawalError] = useState<string | null>(null)
  const removalOpen = messageRemoval !== null
  const removalView = useClosingSnapshot(removalOpen, { messageRemoval, withdrawingMessageId, withdrawalError })
  const deletionTargetId = removalView.messageRemoval?.kind === 'delete' ? removalView.messageRemoval.message.id : null
  const deletingMessage = deletionTargetId !== null
  const removalBusy = removalView.withdrawingMessageId !== null
  const [reeditMessageId, setReeditMessageId] = useState<string | null>(null)
  const [reeditError, setReeditError] = useState<string | null>(null)
  useEffect(() => {
    setMessageRemoval(null)
    setMessageEdit(null)
    setWithdrawalError(null)
    setReeditMessageId(null)
    setReeditError(null)
  }, [snapshot.thread.id])
  const [starterNotice, setStarterNotice] = useState<string | null>(null)
  const [mentionPopover, setMentionPopover] = useState<MentionPopoverRequest | null>(null)
  const [composerSkillCatalog, setComposerSkillCatalog] = useState<{
    candidates: ComposerSkillCandidates
    status: 'loading' | 'ready' | 'error'
    refreshFailed: boolean
  }>({ candidates: { skills: [], errors: [], diagnostics: [] }, status: 'loading', refreshFailed: false })
  const [skillCatalogRefreshing, setSkillCatalogRefreshing] = useState(false)
  const refreshSkillCatalogRef = useRef<((refresh?: boolean) => void) | null>(null)
  const composerEditorRef = useRef<HTMLDivElement>(null)
  const composerHandleRef = useRef<StructuredMentionComposerHandle>(null)
  useImperativeHandle(ref, () => ({
    inviteMembers: () => setMemberInvitationThreadId(snapshot.thread.id),
    async flushPendingDraft() {
      if (pendingComposer) {
        await attachmentPreparationQueue.current
        await composerHandleRef.current?.flush()
      }
    },
    setPendingRoster: roster => pendingConfigRef.current?.changeRoster(roster),
    focusComposer: () => composerHandleRef.current?.focus('end')
  }), [snapshot.thread.id, pendingComposer])
  const composerFileInputRef = useRef<HTMLInputElement>(null)
  const draftThreadId = useRef<string | null>(null)
  const initializedComposerRoute = useRef<{
    revision: number
    publishedMessageSequence: number
  } | null>(null)
  const activeThreadIdRef = useRef(snapshot.thread.id)
  const activeSnapshotRef = useRef(snapshot)
  const activeProfilesRef = useRef(agents)
  activeProfilesRef.current = agents
  const prefilledDraftRef = useRef(initialComposerDraft)
  const focusedPendingDraftRef = useRef<string | null>(null)
  const activationStateRef = useRef(snapshot.thread.activationState)
  const pendingDraftPersistence = useRef<PendingThreadDraftPersistence | null>(null)
  if (!pendingDraftPersistence.current) pendingDraftPersistence.current = new PendingThreadDraftPersistence(client, draft => {
    const config = pendingConfigRef.current
    saveRequiredLocalThreadComposerDraft(config?.withRoster(draft) ?? draft, client.composerStorage)
  })
  const pendingThreadLeaveRef = useRef(onPendingThreadLeave)
  activeThreadIdRef.current = snapshot.thread.id
  activeSnapshotRef.current = snapshot
  activationStateRef.current = snapshot.thread.activationState
  pendingThreadLeaveRef.current = onPendingThreadLeave
  const draftCoordinatorRef = useRef<DraftMutationCoordinator | null>(null)
  if (!draftCoordinatorRef.current) {
    // Only this exact already-written snapshot can skip the onChange write.
    // Record it after success so a failed save never suppresses a later retry.
    let locallySavedDraft: ThreadComposerDraftView | null = null
    draftCoordinatorRef.current = new DraftMutationCoordinator({
      load: async (threadId) => {
        const stored = loadLocalThreadComposerDraft(threadId, client.composerStorage)
        // Restore before the entry load persists presence. Later route reads
        // share this binding but the open tray already owns the current roster.
        if (stored?.pendingRoster && !draftCoordinatorRef.current?.getCurrentDraft()) {
          pendingConfigRef.current?.restoreRoster(stored.pendingRoster, stored.content)
        }
        const prefill = prefilledDraftRef.current
        if (!stored && prefill?.threadId === threadId && activationStateRef.current === 'pending') {
          // The initial prompt lives in the editor until the first saved edit.
          return prefill
        }
        let draft = stored ?? emptyLocalComposerDraft(threadId)
        if (draft.attachments.length > 0 && client.composerAttachments.restore) {
          draft = {
            ...draft,
            attachments: await client.composerAttachments.restore(threadId, draft.attachments)
          }
        }
        if (draft.replyIntent) {
          const reply = draft.replyIntent
          const sourceAvailable = await client.request<ThreadMessageAroundSnapshot>(
            'thread.messages.around',
            { threadId, messageId: reply.replyToThreadMessageId }
          ).then((around) => around.threadId === threadId
            && around.anchorMessageId === reply.replyToThreadMessageId
            && around.sourceAvailable
          ).catch(() => false)
          if (!sourceAvailable) {
            draft = {
              ...draft,
              replyIntent: {
                ...reply,
                targetState: 'message_unavailable',
                recipientSelectionRequired: true
              }
            }
          }
        }
        const continuation = draft.continuationIntent
        // A Pending projection can lag an accepted first-send invitation. Only
        // the Active roster can establish whether that recipient is unavailable.
        if (continuation && activationStateRef.current === 'active') {
          const { member, unavailable, needsRepair } = resolveLocalContinuation(draft, activeSnapshotRef.current.members)
          draft = {
            ...draft,
            continuationIntent: {
              ...continuation,
              recipient: {
                ...continuation.recipient,
                displayName: member?.displayName ?? continuation.recipient.displayName,
                recipientAvailability: unavailable ? 'unavailable' : 'available'
              },
              recipientSelectionRequired: needsRepair
            }
          }
        }
        draft = { ...draft, body: composerBodyForContent(draft.content, activeSnapshotRef.current.members) }
        if (activationStateRef.current === 'pending') {
          await pendingDraftPersistence.current!.persist(draft)
        }
        return draft
      },
      mutate: async (draft, mutation) => {
        const next = await mutateComposerDraft(client, draft, mutation, activeSnapshotRef.current)
        const pastedTextMutation = (mutation.kind === 'add_source_attachment'
          || mutation.kind === 'remove_source_attachment') && mutation.pastedText
        const onSaved = (): void => {
          locallySavedDraft = next
          if (prefilledDraftRef.current?.threadId === next.threadId) prefilledDraftRef.current = null
          if (pastedTextMutation) mutation.onAccepted?.(next)
        }
        if (activationStateRef.current === 'pending') {
          await pendingDraftPersistence.current!.persist(next, onSaved)
        } else if (pastedTextMutation || mutation.kind === 'quote' || (mutation.kind === 'save_content' && mutation.requireLocalSave)) {
          // This operation needs a definite local acceptance point. Ordinary
          // autosave and other attachment entry points keep their existing path.
          saveRequiredLocalThreadComposerDraft(next, client.composerStorage)
          onSaved()
        }
        return next
      },
      onChange: (draft, _epoch, kind) => {
        if (draft && activationStateRef.current === 'active') {
          try {
            if (draft !== locallySavedDraft) {
              saveLocalThreadComposerDraft(draft, client.composerStorage)
              locallySavedDraft = draft
            }
            setComposerPersistenceError(null)
          } catch (error) {
            setComposerPersistenceError(
              error instanceof Error ? error : new Error(readErrorMessage(error))
            )
          }
        }
        if (draftCoordinatorChangeRefreshesProjection(kind)) {
          setComposerDraftProjectionVersion((version) => version + 1)
        }
      }
    })
  }
  const draftCoordinator = draftCoordinatorRef.current
  const coordinatorDraft = draftCoordinator.getCurrentDraft()
  const composerDraft = draftLoadState.state === 'ready'
    && coordinatorDraft?.threadId === snapshot.thread.id
    ? coordinatorDraft
    : null
  const dragLeaveTimer = useRef<number | null>(null)
  const dragActivityTimer = useRef<number | null>(null)
  const attachmentPreparationQueue = useRef<Promise<void>>(Promise.resolve())
  // The original editor owns fallback until the existing save/leave path
  // confirms a local write. No new persisted recovery state is needed.
  const pastedTextRecoveryThread = useRef<string | null>(null)
  useEffect(() => {
    if (!pasteMessage) return
    const timer = window.setTimeout(() => setPasteMessage(null), 5_000)
    return () => window.clearTimeout(timer)
  }, [pasteMessage])
  const workspaceShellRef = useRef<HTMLElement>(null)
  const timelineScrollRef = useRef<HTMLDivElement>(null)
  const timelineVirtualRef = useRef<TimelineVirtualListHandle>(null)
  const conversationFindRestoreController = useRef<AbortController | null>(null)
  const cancelConversationFindRestore = useCallback((): void => {
    conversationFindRestoreController.current?.abort()
    conversationFindRestoreController.current = null
  }, [])
  const ensureTimelineMessageMounted = useCallback((id: string) => {
    cancelConversationFindRestore()
    const current = timelineReadingPosition.current
    if (current) timelineReadingPosition.current = { ...current, position: { ...current.position, followingLatest: false } }
    return timelineVirtualRef.current?.ensureMounted(id) ?? Promise.resolve(null)
  }, [cancelConversationFindRestore])
  const runSourceNavigation = useRunSourceNavigation(snapshot.thread.id, snapshot.messages, timelineScrollRef, ensureTimelineMessageMounted)
  const historyLoaderRef = useRef<HTMLDivElement>(null)
  const timelineTouchStartY = useRef<number | null>(null)
  const earlierMessageLoadInFlightRef = useRef(false)
  const conversationFindSurfaceRef = useRef<HTMLDivElement>(null)
  const conversationFindInputRef = useRef<HTMLInputElement>(null)
  const conversationFindRequestGeneration = useRef(0)
  const consumedNavigationFind = useRef<NavigationFindIntent | null>(null)
  const conversationFindNotify = useRef(onNotify)
  conversationFindNotify.current = onNotify
  const conversationFindDebounceTimer = useRef<number | null>(null)
  const conversationFindRestorePoint = useRef<ConversationFindRestorePoint | null>(null)
  const conversationFindOpenRef = useRef(false)
  const timelineVisibleAnchorRef = useRef<TimelineMessageAnchor | null>(null)
  const timelineLayoutAnchorRef = useRef<{
    threadId: string
    width: number
    hidden: boolean
    scrollTop: number
    anchor: TimelineReadingAnchor
  } | null>(null)
  const [conversationFind, setConversationFind] = useState<ConversationFindState>({
    open: false,
    query: '',
    status: 'idle',
    snapshot: null,
    error: null
  })
  conversationFindOpenRef.current = conversationFind.open
  const recipientRepairFirstOptionRef = useRef<HTMLButtonElement>(null)
  const autoSuppressedContinuationSourceRef = useRef<string | null>(null)
  const [quoteSourceId, setQuoteSourceId] = useState<string | null>(null)
  const [anchoredMessages, setAnchoredMessages] = useState<ThreadMessageView[]>([])
  const [replyAnchorWindows, setReplyAnchorWindows] = useState(
    () => new Map<string, ThreadMessageView[] | null>()
  )
  const replyAnchorLoads = useRef(new Map<string, Promise<ThreadMessageView[] | null>>())
  const replyRevealGeneration = useRef(0)
  const replyRevealActive = useRef(false)
  const replyRevealCleanup = useRef<(() => void) | null>(null)
  const cancelReplyReveal = useCallback((): void => {
    // Explicit reading actions supersede both reply reveals and search returns.
    cancelConversationFindRestore()
    replyRevealGeneration.current++
    replyRevealActive.current = false
    replyRevealCleanup.current?.()
    replyRevealCleanup.current = null
  }, [cancelConversationFindRestore])
  const preserveTimelineReadingPosition = useCallback(() => !replyRevealActive.current, [])
  useEffect(() => cancelReplyReveal, [snapshot.thread.id, cancelReplyReveal])
  const approvalDockRef = useRef<HTMLElement>(null)
  const lastTimelineItem = useRef<{
    threadId: string
    itemId: string | null
    itemCount: number
  } | null>(null)
  const timelineReadingPosition = useRef<{
    threadId: string
    position: ThreadTimelineReadingPosition
  } | null>(null)
  const timelineViewportGeometry = useRef<{
    threadId: string
    geometry: ThreadTimelineViewportGeometry
  } | null>(null)
  const timelinePositionSaveTimer = useRef<number | null>(null)
  const lastVisibleNotificationSources = useRef<string | null>(null)
  const preparedNotificationRequest = useRef<number | null>(null)
  const showingFirstRunWelcome = firstRunThread !== null
    && snapshot.messages.length === 0
    && snapshot.agentRuns.length === 0
  const [conversationView, setConversationView] = useState<ThreadConversationView>(() => {
    if (typeof window === 'undefined') {
      return initialThreadConversationView(null, showingFirstRunWelcome, worldMapEnabled)
    }
    try {
      return initialThreadConversationView(
        window.localStorage.getItem(CAMP_CONVERSATION_VIEW_STORAGE_KEY),
        showingFirstRunWelcome,
        worldMapEnabled
      )
    } catch {
      return initialThreadConversationView(null, showingFirstRunWelcome, worldMapEnabled)
    }
  })
  const firstRunConversationShownForThread = useRef<string | null>(
    showingFirstRunWelcome ? snapshot.thread.id : null
  )
  const [worldMapRoutesVisible, setWorldMapRoutesVisible] = useState(false)
  const [localInspectorTab, setLocalInspectorTab] = useState<ThreadInspectorTab>('tasks')
  const [workspaceEntrySelection] = useState(() =>
    workspaceEntrySnapshotReady && !suppressExecutionAutoOpen && !rightPreviewBlocksExecutionAutoOpen
      ? executionWorkspaceEntrySelection(snapshot.agentRuns)
      : null
  )
  const [workspaceEntryTab] = useState(() => workspaceEntrySelection ? executionTabForSnapshot(snapshot) : null)
  const workspaceEntryRunningRun = workspaceEntrySelection?.focusedRun ?? null
  const [executionPlacementPending, setExecutionPlacementPending] = useState(false)
  const [executionPlacementError, setExecutionPlacementError] = useState<{
    message: string
    detail: string | null
    target: ExecutionConsolePlacement
  } | null>(null)
  const [executionInspectorActive, setExecutionInspectorActive] = useState(
    executionPlacement === 'inspector'
  )
  const [executionShortcutCollapsed, setExecutionShortcutCollapsed] = useState(false)
  const [executionDrawerAgentId, setExecutionDrawerAgentId] = useState<string | null>(
    workspaceEntryTab
  )
  const [executionDrawerFocusedRunId, setExecutionDrawerFocusedRunId] = useState<string | null>(
    workspaceEntryTab === EXECUTION_OVERVIEW_SCOPE ? workspaceEntrySelection?.focusedRun.id ?? null : null
  )
  const executionSelectionClosed = useRef(false)
  const executionSelectionSurface = useRef<string | null>(null)
  const selectExecutionTab = useCallback((agentId: string | null): void => {
    if (agentId !== null) {
      executionSelectionClosed.current = false
      rememberExecutionTab(snapshot.thread.id, agentId)
    }
    setExecutionDrawerAgentId(agentId)
  }, [snapshot.thread.id])
  const [executionDrawerFocusRequest, setExecutionDrawerFocusRequest] = useState<ExecutionDrawerFocusRequest>({
    sequence: workspaceEntryRunningRun ? 1 : 0,
    moveDomFocus: false
  })
  const [submittedExecutionRequests, setSubmittedExecutionRequests] = useState<SubmittedExecutionRequest[]>([])
  const publishedMessageSequence = snapshot.messages.reduce((latest, message) => Math.max(latest, message.sequence), 0)
  const executionDrawerTriggerRef = useRef<HTMLButtonElement | null>(null)
  const executionDrawerReturnAgentIdRef = useRef<string | null>(null)
  const bottomPlacementButtonRef = useRef<HTMLButtonElement>(null)
  const inspectorPlacementButtonRef = useRef<HTMLButtonElement>(null)
  const rightPlacementButtonRef = useRef<HTMLButtonElement>(null)
  const bottomExecutionDrawerHostRef = useRef<HTMLDivElement>(null)
  const inspectorExecutionDrawerHostRef = useRef<HTMLDivElement>(null)
  const executionReadingPosition = useRef<ExecutionConsoleReadingPosition | null>(null)
  const executionPlacementMenuReadingPosition = useRef<ExecutionConsoleReadingPosition | null>(null)
  const pendingExecutionReadingPosition = useRef<ExecutionConsoleReadingPosition | null>(null)
  const cancelExecutionReadingRestore = useRef<(() => void) | null>(null)
  const executionReadingCaptureFrames = useRef<[number, number] | null>(null)
  const executionPlacementRequest = useRef(false)
  const executionPlacementMounted = useRef(true)
  const workspaceEntrySnapshotHandled = useRef(workspaceEntrySnapshotReady)
  const executionEntryInteractionThreadId = useRef<string | null>(null)
  const workspaceEntryInspectorHandled = useRef(false)
  const mountedThreadId = useRef(snapshot.thread.id)
  const [executionDrawerPortal] = useState<HTMLDivElement | null>(() => {
    if (typeof document === 'undefined') return null
    const portal = document.createElement('div')
    portal.className = 'execution-drawer-portal'
    return portal
  })
  const managedShortcuts = Boolean(useShortcuts())
  const inspectorTab = controlledInspectorTab ?? localInspectorTab
  const inspectorSurfaceTab: ThreadInspectorSurfaceTab = executionPlacement === 'inspector'
    && executionInspectorActive
    ? 'execution'
    : inspectorTab
  // Secondary phone panels return to the last primary view, without becoming navigation history.
  const mobilePrimaryView = useRef<'conversation' | 'execution'>('conversation')
  const [mobileExecutionMaximized, setMobileExecutionMaximized] = useState(false)
  useEffect(() => {
    if (!inspectorVisible || inspectorSurfaceTab !== 'execution') setMobileExecutionMaximized(false)
  }, [inspectorVisible, inspectorSurfaceTab])
  useLayoutEffect(() => {
    if (!mobile || singleChatVisible || (inspectorVisible && inspectorSurfaceTab !== 'execution')) return
    mobilePrimaryView.current = inspectorVisible ? 'execution' : 'conversation'
  }, [mobile, singleChatVisible, inspectorVisible, inspectorSurfaceTab])
  const [taskCreationActive, setTaskCreationActive] = useState(false)
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null)
  useLayoutEffect(() => {
    if (tasksEnabled) return
    setFocusedTaskId(null)
    if (inspectorVisible && inspectorSurfaceTab === 'tasks') onCloseInspector()
    if (taskFocusWasRemoved) composerHandleRef.current?.focus()
  }, [tasksEnabled, inspectorVisible, inspectorSurfaceTab, onCloseInspector, taskFocusWasRemoved])

  const [taskFocusRequest, setTaskFocusRequest] = useState(0)
  const [earlierMessageStatus, setEarlierMessageStatus] = useState<
    'idle' | 'loading' | 'error'
  >('idle')
  useEffect(() => {
    try {
      window.localStorage.setItem(CAMP_CONVERSATION_VIEW_STORAGE_KEY, conversationView)
    } catch {
      // A denied storage surface must not block the Thread reading plane.
    }
  }, [conversationView])
  useEffect(() => {
    if (!worldMapEnabled && conversationView === 'world') {
      setConversationView('conversation')
    }
  }, [conversationView, worldMapEnabled])
  useLayoutEffect(() => {
    if (!executionDrawerPortal) return
    const host = replyExecutionVisible ? replyExecutionHost.current : executionPlacement === 'right'
      ? executionPreviewHost
      : executionPlacement === 'inspector'
        ? inspectorExecutionDrawerHostRef.current
        : bottomExecutionDrawerHostRef.current
    if (!host) return
    if (executionDrawerPortal.parentElement !== host) host.appendChild(executionDrawerPortal)

    const readingPosition = pendingExecutionReadingPosition.current
    if (!readingPosition) return
    pendingExecutionReadingPosition.current = null
    cancelExecutionReadingRestore.current?.()
    cancelExecutionReadingRestore.current = scheduleExecutionConsoleReadingRestore(
      executionDrawerPortal, readingPosition
    )
  }, [executionDrawerPortal, executionPlacement, executionPreviewHost, inspectorVisible, replyExecutionVisible])
  useEffect(() => {
    executionPlacementMounted.current = true
    return () => {
      executionPlacementMounted.current = false
      cancelExecutionReadingRestore.current?.()
      if (executionReadingCaptureFrames.current) {
        window.cancelAnimationFrame(executionReadingCaptureFrames.current[0])
        window.cancelAnimationFrame(executionReadingCaptureFrames.current[1])
      }
      executionDrawerPortal?.remove()
    }
  }, [executionDrawerPortal])
  useEffect(() => {
    if (!executionDrawerPortal) return undefined
    const captureAfterInteraction = (): void => {
      if (executionReadingCaptureFrames.current) {
        window.cancelAnimationFrame(executionReadingCaptureFrames.current[0])
        window.cancelAnimationFrame(executionReadingCaptureFrames.current[1])
      }
      const firstFrame = window.requestAnimationFrame(() => {
        const secondFrame = window.requestAnimationFrame(() => {
          executionReadingCaptureFrames.current = null
          const position = captureExecutionConsoleReadingPosition(
            executionDrawerPortal.querySelector<HTMLElement>('.execution-drawer'),
            executionReadingPosition.current
          )
          if (position) executionReadingPosition.current = position
        })
        executionReadingCaptureFrames.current = [firstFrame, secondFrame]
      })
      executionReadingCaptureFrames.current = [firstFrame, firstFrame]
    }
    executionDrawerPortal.addEventListener('wheel', captureAfterInteraction, { capture: true, passive: true })
    executionDrawerPortal.addEventListener('pointerup', captureAfterInteraction, true)
    executionDrawerPortal.addEventListener('keyup', captureAfterInteraction, true)
    return () => {
      executionDrawerPortal.removeEventListener('wheel', captureAfterInteraction, true)
      executionDrawerPortal.removeEventListener('pointerup', captureAfterInteraction, true)
      executionDrawerPortal.removeEventListener('keyup', captureAfterInteraction, true)
      if (executionReadingCaptureFrames.current) {
        window.cancelAnimationFrame(executionReadingCaptureFrames.current[0])
        window.cancelAnimationFrame(executionReadingCaptureFrames.current[1])
        executionReadingCaptureFrames.current = null
      }
    }
  }, [executionDrawerPortal])
  useEffect(() => {
    executionReadingPosition.current = null
    pendingExecutionReadingPosition.current = null
    cancelExecutionReadingRestore.current?.()
  }, [executionDrawerAgentId, snapshot.thread.id])
  useEffect(() => {
    if (!showingFirstRunWelcome
      || firstRunConversationShownForThread.current === snapshot.thread.id) return
    firstRunConversationShownForThread.current = snapshot.thread.id
    setConversationView('conversation')
  }, [showingFirstRunWelcome, snapshot.thread.id])
  const memberById = useMemo(
    () => new Map(snapshot.members.map((member) => [member.agentId, member])),
    [snapshot.members]
  )
  const profileById = useMemo(
    () => new Map(agents.map((agent) => [agent.agentId, agent])),
    [agents]
  )
  const pendingMemberProfiles = useMemo(() => {
    const mentionedIds = new Set(optimisticMessages.flatMap((message) =>
      (message.content ?? []).flatMap((segment) => segment.kind === 'member_mention' ? [segment.agentId] : [])
    ))
    // 受理回执先于名册投影时，只补展示资料，不推断成员资格。
    return agents.filter((agent) => mentionedIds.has(agent.agentId)
      && !memberById.has(agent.agentId) && agent.presence !== 'removed')
  }, [optimisticMessages, agents, memberById])
  const messageMentionNames = useMemo(
    () => [...snapshot.members, ...pendingMemberProfiles],
    [snapshot.members, pendingMemberProfiles]
  )
  const memberFast = useThreadMemberFast(snapshot, profileById, installations, onNotify)
  const composerRosterMembers = useMemo(
    () => snapshot.members.map((member) => ({
      agentId: member.agentId,
      displayName: member.displayName,
      teamRole: member.teamRole,
      avatarRef: member.avatarRef,
      ...mentionCandidateRuntime(profileById.get(member.agentId), installations),
      mentionable: member.membershipStatus === 'active' && member.profilePresence === 'present'
    })),
    [snapshot.members, profileById, installations, interfaceLanguage]
  )
  const canInviteFromComposer = snapshot.thread.activationState === 'pending' || Boolean(onAddMembers)
  const composerMentionCandidates = useMemo(() => {
    if (!canInviteFromComposer) return composerRosterMembers
    const activeIds = new Set(snapshot.members
      .filter((member) => member.membershipStatus === 'active')
      .map((member) => member.agentId))
    const current = composerRosterMembers.filter((member) => activeIds.has(member.agentId))
    const outside = agents.filter((agent) => agent.presence === 'present' && !activeIds.has(agent.agentId))
      .sort((left, right) => left.memberOrder - right.memberOrder || left.agentId.localeCompare(right.agentId))
      .map((agent) => ({
        agentId: agent.agentId,
        displayName: agent.displayName,
        teamRole: agent.teamRole,
        avatarRef: agent.avatarRef,
        ...mentionCandidateRuntime(agent, installations),
        mentionable: isThreadMemberInvitable(agent),
        inThread: false
      }))
    return [...current, ...outside]
  }, [agents, canInviteFromComposer, composerRosterMembers, snapshot.members, installations, interfaceLanguage])
  useEffect(() => {
    let cancelled = false
    let requestSequence = 0
    let requested = false
    setComposerSkillCatalog({ candidates: { skills: [], errors: [], diagnostics: [] }, status: 'loading', refreshFailed: false })
    setSkillCatalogRefreshing(false)
    const loadSkillCatalog = async (refresh = false): Promise<void> => {
      if (requested && !refresh) return
      requested = true
      const request = ++requestSequence
      if (refresh) setSkillCatalogRefreshing(true)
      try {
        const candidates = await client.request<ComposerSkillCandidates>('skills.candidates', { threadId: snapshot.thread.id, refresh })
        if (!cancelled && request === requestSequence) setComposerSkillCatalog({ candidates, status: 'ready', refreshFailed: false })
      } catch {
        if (!cancelled && request === requestSequence) {
          setComposerSkillCatalog((current) => current.status === 'ready'
            ? { ...current, refreshFailed: true }
            : { ...current, status: 'error', refreshFailed: false })
        }
      } finally {
        if (!cancelled && request === requestSequence) setSkillCatalogRefreshing(false)
      }
    }
    refreshSkillCatalogRef.current = (refresh = false) => void loadSkillCatalog(refresh)
    const invalidate = (): void => {
      requestSequence += 1
      requested = false
      setComposerSkillCatalog({ candidates: { skills: [], errors: [], diagnostics: [] }, status: 'loading', refreshFailed: false })
    }
    const unsubscribeInvalidation = client.onInvalidated?.(invalidate)
    const unsubscribe = client.onEvent?.((event) => {
      if (event.method !== 'runtime.state') return
      const params = event.params !== null && typeof event.params === 'object'
        ? event.params as Record<string, unknown>
        : {}
      if (params.status === 'ready') invalidate()
    })
    return () => {
      cancelled = true
      refreshSkillCatalogRef.current = null
      unsubscribe?.()
      unsubscribeInvalidation?.()
    }
  }, [client, snapshot.thread.id, snapshot.thread.projectPath, snapshot.thread.membershipGeneration])
  const closeMentionPopover = useCallback((returnFocus: boolean): void => {
    const trigger = mentionPopover?.trigger
    setMentionPopover(null)
    if (returnFocus && trigger) {
      window.requestAnimationFrame(() => trigger.focus({ preventScroll: true }))
    }
  }, [mentionPopover?.trigger])
  const openCurrentUserProfilePopover = (trigger: HTMLElement, focusPanel: boolean): void => {
    if (mentionPopover?.trigger === trigger) {
      closeMentionPopover(true)
      return
    }
    setMentionPopover({ target: { kind: 'current_user' }, trigger, focusPanel })
  }
  const openMemberProfilePopover = (
    agentId: string,
    trigger: HTMLElement,
    focusPanel: boolean
  ): void => {
    const member = memberById.get(agentId)
    if (
      !member
      || member.membershipStatus !== 'active'
      || member.profilePresence === 'removed'
      || !profileById.has(agentId)
    ) return
    if (mentionPopover?.trigger === trigger) {
      closeMentionPopover(true)
      return
    }
    setMentionPopover({
      target: { kind: 'member', agentId },
      trigger,
      focusPanel
    })
  }
  const openAllMembersMentionPopover = (
    context: 'composer' | 'history',
    agentIds: string[],
    trigger: HTMLElement,
    focusPanel: boolean
  ): void => {
    if (mentionPopover?.trigger === trigger) {
      closeMentionPopover(true)
      return
    }
    setMentionPopover({
      target: { kind: 'all_members', context, agentIds },
      trigger,
      focusPanel
    })
  }

  useEffect(() => setMentionPopover(null), [snapshot.thread.id])
  useLayoutEffect(() => {
    if (workspaceEntrySnapshotHandled.current) return
    if (!workspaceEntrySnapshotReady && !rightPreviewBlocksExecutionAutoOpen) return
    workspaceEntrySnapshotHandled.current = true
    if (executionEntryInteractionThreadId.current === snapshot.thread.id) return
    if (suppressExecutionAutoOpen || rightPreviewBlocksExecutionAutoOpen) return
    const entrySelection = executionWorkspaceEntrySelection(snapshot.agentRuns)
    const runningRun = entrySelection?.focusedRun ?? null
    const selectedTab = runningRun ? executionTabForSnapshot(snapshot) : null
    selectExecutionTab(selectedTab)
    setExecutionDrawerFocusedRunId(selectedTab === EXECUTION_OVERVIEW_SCOPE ? runningRun?.id ?? null : null)
    setExecutionDrawerFocusRequest((request) => ({
      sequence: request.sequence + 1,
      moveDomFocus: false
    }))
    if (executionPlacement !== 'inspector') {
      setExecutionInspectorActive(false)
    } else if (runningRun) {
      setExecutionInspectorActive(true)
    }
    executionDrawerTriggerRef.current = null
    executionDrawerReturnAgentIdRef.current = null
    if (!mobile && runningRun && executionPlacement === 'inspector') {
      onOpenInspector?.(inspectorTab)
    } else if (runningRun && executionPlacement === 'right') {
      filePreview?.openExecution()
    }
  }, [
    executionPlacement,
    inspectorTab,
    mobile,
    onOpenInspector,
    filePreview,
    snapshot.agentRuns,
    workspaceEntrySnapshotReady,
    suppressExecutionAutoOpen,
    rightPreviewBlocksExecutionAutoOpen,
    selectExecutionTab
  ])
  useLayoutEffect(() => {
    if (workspaceEntryInspectorHandled.current) return
    if (!workspaceEntrySnapshotReady && !rightPreviewBlocksExecutionAutoOpen) return
    workspaceEntryInspectorHandled.current = true
    if (suppressExecutionAutoOpen || rightPreviewBlocksExecutionAutoOpen) return
    if (!mobile && workspaceEntryRunningRun && executionPlacement === 'inspector') {
      onOpenInspector?.(inspectorTab)
    } else if (workspaceEntryRunningRun && executionPlacement === 'right') {
      filePreview?.openExecution()
    }
  }, [
    executionPlacement,
    inspectorTab,
    mobile,
    onOpenInspector,
    filePreview,
    workspaceEntryRunningRun,
    workspaceEntrySnapshotReady,
    suppressExecutionAutoOpen,
    rightPreviewBlocksExecutionAutoOpen
  ])
  useLayoutEffect(() => {
    if (mountedThreadId.current === snapshot.thread.id) return
    mountedThreadId.current = snapshot.thread.id
    executionEntryInteractionThreadId.current = null
    workspaceEntrySnapshotHandled.current = workspaceEntrySnapshotReady || rightPreviewBlocksExecutionAutoOpen
    const entrySelection = workspaceEntrySnapshotReady && !suppressExecutionAutoOpen && !rightPreviewBlocksExecutionAutoOpen
      ? executionWorkspaceEntrySelection(snapshot.agentRuns)
      : null
    const runningRun = entrySelection?.focusedRun ?? null
    const selectedTab = runningRun ? executionTabForSnapshot(snapshot) : null
    selectExecutionTab(selectedTab)
    setExecutionDrawerFocusedRunId(selectedTab === EXECUTION_OVERVIEW_SCOPE ? runningRun?.id ?? null : null)
    setExecutionDrawerFocusRequest((request) => ({
      sequence: request.sequence + 1,
      moveDomFocus: false
    }))
    setSubmittedExecutionRequests([])
    setExecutionInspectorActive(executionPlacement === 'inspector')
    executionDrawerTriggerRef.current = null
    executionDrawerReturnAgentIdRef.current = null
    if (!mobile && runningRun && executionPlacement === 'inspector') {
      onOpenInspector?.(inspectorTab)
    } else if (runningRun && executionPlacement === 'right') {
      filePreview?.openExecution()
    }
  }, [executionPlacement, filePreview, inspectorTab, mobile, onOpenInspector, snapshot.agentRuns, snapshot.thread.id, suppressExecutionAutoOpen, rightPreviewBlocksExecutionAutoOpen, workspaceEntrySnapshotReady, selectExecutionTab])
  useLayoutEffect(() => {
    if (executionDrawerAgentId !== null) return
    const trigger = executionDrawerTriggerRef.current
    const returnAgentId = executionDrawerReturnAgentIdRef.current
    executionDrawerTriggerRef.current = null
    executionDrawerReturnAgentIdRef.current = null
    if (trigger?.isConnected) {
      trigger.focus({ preventScroll: true })
      return
    }
    const currentAgentTrigger = returnAgentId
      ? document.querySelector<HTMLButtonElement>(
        `.run-pulse-${executionPlacement} .run-pulse-chip[data-agent-id="${CSS.escape(returnAgentId)}"]`
      )
      : null
    if (currentAgentTrigger) {
      currentAgentTrigger.focus({ preventScroll: true })
      return
    }
    const fallback = executionPlacement === 'right'
      ? rightPlacementButtonRef.current
      : executionPlacement === 'inspector'
        ? inspectorPlacementButtonRef.current
        : bottomPlacementButtonRef.current
    fallback?.focus({ preventScroll: true })
  }, [executionDrawerAgentId, executionPlacement])

  const composerInviteTargets = composerInvitationTargets(
    composerLocalStatus.memberAgentIds,
    snapshot.members,
    agents,
    canInviteFromComposer && !pendingComposer
  )
  const pendingInviteIds = snapshot.thread.activationState === 'active' ? composerInviteTargets.inviteAgentIds : []
  const pendingInviteNames = pendingInviteIds.map((agentId) =>
    profileById.get(agentId)?.displayName ?? agentId)
  const hasUnavailableMention = composerLocalStatus.hasUnavailableAtom
    || composerInviteTargets.unavailableAgentIds.length > 0
  const runById = useMemo(
    () => new Map(snapshot.agentRuns.map((run) => [run.id, run])),
    [snapshot.agentRuns]
  )
  const executionProcesses = useMemo(
    () => agentExecutionProcesses(snapshot.agentRuns, snapshot.messageDeliveries),
    [snapshot.agentRuns, snapshot.messageDeliveries]
  )
  const runningMembers = useMemo(
    () => runningThreadMembers(snapshot.agentRuns, snapshot.members),
    [snapshot.agentRuns, snapshot.members]
  )
  const executionProcessByAgentId = useMemo(
    () => new Map(executionProcesses.map((process) => [process.agentId, process])),
    [executionProcesses]
  )
  const anchorText = useCallback((message: ThreadMessageView) => message.content?.length
    ? structuredThreadContentPlainText(message.content, messageMentionNames, currentUserName)
    : message.body, [messageMentionNames, currentUserName])
  const anchorIdentityKeys = useMemo(() => ({
    names: JSON.stringify([currentUserName, messageMentionNames.map(member => [member.agentId,
      profileById.get(member.agentId)?.displayName ?? member.displayName])]),
    avatars: JSON.stringify(messageMentionNames.map(member => [member.agentId,
      (profileById.get(member.agentId) ?? member).avatarRef]))
  }), [currentUserName, messageMentionNames, profileById])
  const anchorNavigation = useThreadUserAnchors(snapshot.thread.id, client, snapshot.messages, optimisticMessages,
    anchorIdentityKeys, anchorText, userAnchorNavigation, workspaceEntrySnapshotReady)
  const deletedMessageIds = useMemo(() => {
    const ids = new Set<string>()
    for (const message of snapshot.messages) {
      if (message.replyParentDeleted && message.replyToThreadMessageId) ids.add(message.replyToThreadMessageId)
    }
    for (const run of snapshot.agentRuns) {
      for (const [id, preview] of Object.entries(run.inputPreviews ?? {})) if (preview.deleted) ids.add(id)
    }
    return ids
  }, [snapshot.messages, snapshot.agentRuns])
  const imagePublicationReady = useCallback((message: ThreadMessageView): boolean =>
    !imagePublications?.some(publication => publication.awaitingReceipt(snapshot.thread.id, message)),
  [imagePublications, snapshot.thread.id])
  const visibleThreadMessages = useMemo(() => mergeNavigationMessages(
    runSourceNavigation.messages, anchoredMessages, anchorNavigation.navigation.windowMessages(), optimisticMessages, snapshot.messages
  ).filter(message => !message.missionStart && !deletedMessageIds.has(message.id)
    && imagePublicationReady(message)
    && (message.withdrawn || !anchorNavigation.navigation.bodyIsUnavailable(message.id))),
  [runSourceNavigation.messages, anchoredMessages, anchorNavigation.window, anchorNavigation.anchors,
    anchorNavigation.navigation, optimisticMessages, snapshot.messages, deletedMessageIds, imagePublicationReady])
  const openReference = useOpenReference()
  const threadOrigins = useThreadOrigins({ client, threadId: snapshot.thread.id }, visibleThreadMessages, snapshot.throughGlobalSequence)
  const messageExport = useMessageExport(snapshot.thread.id, visibleThreadMessages)
  const normalStart = messageHistory?.oldestLoadedSequence ?? snapshot.messages[0]?.sequence ?? null
  const anchorWindowEnd = anchorNavigation.window?.messages.at(-1)?.sequence ?? null
  const hasAnchorGap = normalStart !== null && anchorWindowEnd !== null && anchorWindowEnd < normalStart
    && anchorNavigation.window?.nextMessageSequence != null && anchorNavigation.window.nextMessageSequence < normalStart
  const anchorWindowStart = anchorNavigation.window?.messages[0]?.sequence ?? null
  const anchorWindowBeforeNormal = normalStart !== null && anchorWindowStart !== null && anchorWindowStart < normalStart
  const visibleMessageById = useMemo(
    () => new Map(visibleThreadMessages.map((message) => [message.id, message])),
    [visibleThreadMessages]
  )
  const withdrawalTarget = messageRemoval?.kind === 'withdraw' && !withdrawingMessageId ? messageRemoval.message.id : null
  const targetWithdrawn = !!withdrawalTarget && !!visibleMessageById.get(withdrawalTarget)?.withdrawn
  useEffect(() => {
    if (!withdrawalTarget) return
    const closeIfConfirmed = (): void => {
      if (!targetWithdrawn && !reeditStore?.readReady(snapshot.thread.id, withdrawalTarget)) return
      setMessageRemoval(null)
      setWithdrawalError(null)
    }
    closeIfConfirmed()
    return reeditStore?.subscribe(snapshot.thread.id, withdrawalTarget, closeIfConfirmed)
  }, [withdrawalTarget, targetWithdrawn, reeditStore, snapshot.thread.id])
  const activeDeletedMessageIds = useRef(deletedMessageIds)
  activeDeletedMessageIds.current = deletedMessageIds
  const messageBodyUnavailable = (id: string): boolean =>
    activeDeletedMessageIds.current.has(id) || anchorNavigation.navigation.bodyIsUnavailable(id)
  const editTarget = editingMessageId ? visibleMessageById.get(editingMessageId) : undefined
  const editUnavailable = !!editingMessageId && (messageBodyUnavailable(editingMessageId)
    || editTarget?.withdrawn || editTarget?.canEdit === false)
  const editingMessage = editUnavailable ? undefined : editTarget
  const hideComposerForEdit = mobile && conversationView === 'conversation' && !!editingMessage
  useEffect(() => {
    if (editUnavailable) setMessageEdit(current => current?.id === editingMessageId ? null : current)
  }, [editingMessageId, editUnavailable])
  const activeVisibleMessageById = useRef(visibleMessageById)
  activeVisibleMessageById.current = visibleMessageById
  const replyParentById = useMemo(() => {
    const messages = new Map(visibleMessageById)
    for (const windowMessages of replyAnchorWindows.values()) {
      for (const message of windowMessages ?? []) {
        if (!deletedMessageIds.has(message.id) && (message.withdrawn || !anchorNavigation.navigation.bodyIsUnavailable(message.id))
          && (messages.get(message.id)?.version ?? 0) <= message.version) messages.set(message.id, message)
      }
    }
    return messages
  }, [replyAnchorWindows, visibleMessageById, deletedMessageIds, anchorNavigation.navigation, anchorNavigation.anchors])
  const conversationTimeline = useMemo(
    () => campConversationTimeline(
      visibleThreadMessages,
      snapshot.turns,
      snapshot.agentRuns,
      tasksEnabled ? snapshot.tasks ?? [] : [],
      snapshot.agentRunFileChanges,
      snapshot.agentRunImages,
      snapshot.memberCreations
    ),
    [
      snapshot.agentRuns,
      snapshot.tasks,
      tasksEnabled,
      snapshot.turns,
      snapshot.agentRunFileChanges,
      snapshot.agentRunImages,
      snapshot.memberCreations,
      visibleThreadMessages
    ]
  )
  // Applied receipts update both presence and historical markers together while
  // Core's refreshed projection is in flight; re-entry still uses the Core fact.
  const [acceptedRetry, setAcceptedRetry] = useState<{threadId: string; sequence: number; ids: Set<string>} | null>(null)
  const pendingProjection = acceptedRetry?.threadId === snapshot.thread.id
    && acceptedRetry.sequence === snapshot.throughGlobalSequence ? acceptedRetry.ids : undefined
  const steerInputByRun = useMemo(() => {
    const latest = new Map<string, ThreadMessageView>()
    if (!oneOnOne) return latest
    for (const delivery of snapshot.messageDeliveries) {
      if (delivery.requestedMode !== 'steer' || !delivery.targetAgentRunId) continue
      const message = visibleMessageById.get(delivery.messageId)
      const previous = latest.get(delivery.targetAgentRunId)
      if (message && !message.withdrawn && (!previous || message.sequence > previous.sequence)) {
        latest.set(delivery.targetAgentRunId, message)
      }
    }
    return latest
  }, [oneOnOne, snapshot.messageDeliveries, visibleMessageById])
  const deliveriesComplete = openCoverage?.messageDeliveries.complete !== false
  const runsWithBoundSteer = useMemo(
    () => steeredRunIds(snapshot.messageDeliveries, deliveriesComplete),
    [snapshot.messageDeliveries, deliveriesComplete]
  )
  const { items: presenceTimeline, resultRowByRunId } = useMemo(() => conversationRunPresenceTimeline(
    conversationTimeline, snapshot.agentRuns, workspaceEntrySnapshotReady, pendingProjection, steerInputByRun, runsWithBoundSteer
  ), [conversationTimeline, snapshot.agentRuns, workspaceEntrySnapshotReady, pendingProjection, steerInputByRun, runsWithBoundSteer])
  // Row metadata is structural: execution text does not rebuild this list. Results
  // attached to a public message remain in that message's measured row.
  const timelineRows = useMemo(() => {
    const rows: Array<{ id: string; index: number; previousDay: string; previousAuthor: string | null }> = []
    let day = '', author: string | null = null
    for (let index = 0; index < presenceTimeline.length; index++) {
      const item = presenceTimeline[index]
      rows.push({ id: item.id, index, previousDay: day, previousAuthor: author })
      if (item.kind === 'run_presence') { author = null; continue }
      const nextDay = localDayKey(item.createdAt)
      if (nextDay && nextDay !== day) { day = nextDay; author = null }
      if (item.kind !== 'camp_message' || item.message.withdrawn) { author = null; continue }
      const message = item.message
      author = ['user', 'agent', 'external_principal'].includes(message.authorType)
        ? `${message.authorType}:${message.authorId}` : null
      if (item.interruptedRun && resultRowByRunId.get(item.interruptedRun.id) === item.id) author = null
      if (message.authorType !== 'agent' || !message.sourceAgentRunId) continue
      while (index + 1 < presenceTimeline.length) {
        const next = presenceTimeline[index + 1]
        const runId = next.kind === 'run_file_changes' ? next.changes.agentRunId
          : next.kind === 'member_joined' ? next.receipt.sourceAgentRunId : null
        if (runId !== message.sourceAgentRunId || next.kind !== 'run_file_changes' && next.kind !== 'member_joined') break
        index++; author = null
      }
    }
    return rows
  }, [presenceTimeline, resultRowByRunId])
  const virtualTimelineEnabled = timelineRows.length > PUBLIC_TIMELINE_VIRTUAL_THRESHOLD

  const historyBoundaryId = anchorWindowBeforeNormal
    ? conversationTimeline.find(item => item.kind === 'camp_message' && item.message.sequence >= normalStart!)?.id : null
  const latestAgentMessageId = useMemo(() => {
    for (let index = conversationTimeline.length - 1; index >= 0; index -= 1) {
      const item = conversationTimeline[index]
      if (item.kind === 'camp_message' && item.message.authorType === 'agent') {
        return item.message.id
      }
    }
    return null
  }, [conversationTimeline])
  const userAnchors = anchorNavigation.anchors
  const groupingFollowsLatest = useCallback(() => !conversationFind.open
    && (timelineReadingPosition.current?.threadId !== snapshot.thread.id
      || timelineReadingPosition.current.position.followingLatest !== false),
  [conversationFind.open, snapshot.thread.id])
  const stopFollowingForEarlierInput = useCallback(() => {
    const current = timelineReadingPosition.current
    if (current?.threadId === snapshot.thread.id) timelineReadingPosition.current = {
      threadId: current.threadId, position: { ...current.position, followingLatest: false }
    }
  }, [snapshot.thread.id])
  useEffect(() => {
    if (conversationView !== 'conversation' || notificationFocus?.active) {
      cancelReplyReveal()
      anchorNavigation.navigation.cancelNavigation()
      runSourceNavigation.cancel()
    }
  }, [conversationView, notificationFocus?.requestId, notificationFocus?.active, anchorNavigation.navigation, runSourceNavigation.cancel, cancelReplyReveal])
  const shortPublicMessages = usePublicMessageLayout(
    timelineScrollRef, conversationTimeline, snapshot.thread.id,
    conversationView === 'conversation', groupingFollowsLatest, preserveTimelineReadingPosition, virtualTimelineEnabled
  )
  const defaultLead = snapshot.members.find((member) => member.isDefaultLead && campMemberIsLeadEligible(member)) ?? null
  const hasCurrentMembers = campInspectorMembers(snapshot.members).length > 0
  const effectiveComposerDraft = composerDraft && editorAtoms
    ? { ...composerDraft, content: editorAtoms }
    : composerDraft
  const hasAvailableRecipient = pendingInviteIds.length > 0 || snapshot.members.some(campMemberIsLeadEligible)
  const replyRepairRequired = composerDraftNeedsReplyRepair(effectiveComposerDraft)
  const recipients = useMemo(() => composerRecipients(editorAtoms ?? composerDraft?.content ?? emptyComposerDocument()),
    [editorAtoms, composerDraft?.content])
  const choosingRecipient = needsRecipientChoice(recipients)
  const hasExplicitRecipient = recipients.hasAllMembers || recipients.memberAgentIds.length > 0
  const replyAuthor = composerDraft?.replyIntent?.author
  const prepareRecalledContent = (document: ComposerDocument): ComposerDocument =>
    replyAuthor?.authorType === 'agent' ? setMemberReceiving(document, replyAuthor.authorId, true) : document
  const continuationIntent = composerDraft?.continuationIntent ?? null
  const continuationReplacementMembers = composerRosterMembers.filter((member) =>
    member.mentionable !== false
      && member.agentId !== continuationIntent?.recipient.agentId
  )
  const continuation = resolveLocalContinuation(effectiveComposerDraft, snapshot.members)
  const leadUnavailable = !pendingConfig && !defaultLead && !hasExplicitRecipient && !continuation.selectedId
  const hasReadyAttachment = (composerDraft?.attachments.length ?? 0) > 0
  const quoteNotes = useQuoteNotes(snapshot.thread.id, composerDraft?.quotes ?? [], action => draftCoordinator.mutateQuote(action))
  const hasSendablePayload = composerHasSendablePayload(composerDraft, {
    hasContent: composerLocalStatus.hasContent,
    hasNote: quoteNotes.count > 0
  })
  const oneOnOneActiveRun = oneOnOne && snapshot.thread.activationState === 'active'
    ? snapshot.agentRuns.find(run => run.invocationKind !== 'single_chat'
      && NON_TERMINAL_RUNS.has(run.status)) : null
  const composerDeliveryPlans = hasSendablePayload ? deliveryPlans(snapshot, effectiveComposerDraft, deliveryMode) : []
  const composerDeliveryLabel = deliveryActionLabel(composerDeliveryPlans)
  const hasLocalDraftPayload = Boolean(
    hasSendablePayload
      || hasExplicitRecipient
      || preparingAttachments.length > 0
  )
  const continuationRepairRequired = hasLocalDraftPayload && continuation.needsRepair
  const recipientSummary = useMemo(
    () => hasExplicitRecipient && hasAvailableRecipient
      ? null
      : composerRecipientSummary(emptyComposerDocument(), snapshot.members),
    [hasExplicitRecipient, hasAvailableRecipient, snapshot.members]
  )
  const composerSkills = useMemo(
    () => composerSkillsFromCandidates(composerSkillCatalog.candidates),
    [composerSkillCatalog.candidates]
  )
  const unlistedSkillName = useMemo(() => {
    if (composerSkillCatalog.status !== 'ready' || effectiveComposerDraft?.threadId !== snapshot.thread.id) return null
    const candidateIds = new Set(composerSkills.map((skill) => skill.id))
    const missing = effectiveComposerDraft.content.segments.find((segment) => segment.kind === 'atom'
      && segment.atom.type === 'skill' && !candidateIds.has(segment.atom.skillId))
    return missing?.kind === 'atom' && missing.atom.type === 'skill' ? missing.atom.nameAtSend : null
  }, [effectiveComposerDraft, composerSkillCatalog.status, composerSkills, snapshot.thread.id])
  const activeRuns = snapshot.agentRuns.filter((run) => NON_TERMINAL_RUNS.has(run.status))
  const executionBlocked = activeRuns.length > 0 || stopping
  const composerInteractionDisabled = messageExport.selecting || draftLoadState.state !== 'ready'
    || routingMutating
    || composerSubmitting
  const recipientIds = recipients.hasAllMembers && pendingConfig
    ? [...new Set([...pendingConfig.roster.memberAgentIds, ...recipients.memberAgentIds])]
    : composerAddress(recipients, snapshot.members, continuation.selectedId ?? snapshot.thread.defaultLeadAgentId).addressedAgentIds
  const recipientIssue = pendingConfig ? pendingRecipientIssue(recipientIds, pendingConfig.roster, profileById, effectiveComposerDraft?.content) : null
  const recipientAction = recipientIssue?.action
  const pendingRosterReady = !pendingConfig || (recipientIds.length > 0 && !recipientIssue)
  const pendingSendDescriptionId = useId()
  const composerRecipientName = recipients.hasAllMembers ? uiAttribute('所有队员')
    : recipientIds.map(id => profileById.get(id)?.displayName ?? memberById.get(id)?.displayName ?? id).join(uiAttribute('、'))
      || uiAttribute('默认负责人')
  const composerSendDisabled = choosingRecipient || leadUnavailable || !pendingRosterReady || fileInsertionPending || composerSendIsDisabled({
    hasSendablePayload,
    hasAvailableRecipient,
    hasUnavailableMention,
    replyRepairRequired,
    continuationRepairRequired,
    busy,
    composerSubmitting,
    routingMutating,
    composerDraftAvailable: composerDraft !== null,
    preparingAttachmentCount: preparingAttachments.length,
    failedAttachmentCount: failedAttachments.length
      + (composerDraft?.attachments.some(({ availability }) => availability !== 'available') ? 1 : 0)
  })
  const executionDrawerOverview = executionDrawerAgentId === EXECUTION_OVERVIEW_SCOPE
  const executionDrawerProcess = executionDrawerOverview
      ? {
        agentId: EXECUTION_OVERVIEW_SCOPE,
        runs: executionProcesses.flatMap((process) => process.runs).sort((left, right) =>
          left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id)
        ),
        waitingDeliveries: executionProcesses.flatMap((process) => process.waitingDeliveries).sort((left, right) =>
          left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id)
        )
      }
    : executionDrawerAgentId
      ? executionProcessByAgentId.get(executionDrawerAgentId) ?? null
      : null
  const executionDrawerProfile = executionDrawerProcess && !executionDrawerOverview
    ? profileById.get(executionDrawerProcess.agentId) ?? null
    : null
  useLayoutEffect(() => {
    const visible = replyExecutionVisible || (executionPlacement === 'bottom'
      ? executionDrawerAgentId !== null && !executionShortcutCollapsed
      : executionConsoleIsVisible(executionPlacement, inspectorVisible, inspectorSurfaceTab,
        Boolean(filePreview?.paneVisible && filePreview.activeTab?.kind === 'execution')))
    const surface = visible ? `${snapshot.thread.id}:${replyExecutionVisible ? 'reply' : executionPlacement}` : null
    if (executionSelectionSurface.current !== surface) {
      executionSelectionSurface.current = surface
      executionSelectionClosed.current = false
    }
    // Closing a selection is intentional even when another host, such as reply details, stays visible.
    if (!workspaceEntrySnapshotReady || !visible || executionSelectionClosed.current
      || executionDrawerProcess || executionProcessByAgentId.size === 0) return
    selectExecutionTab(restoredExecutionTab(snapshot.thread.id, executionProcessByAgentId.keys()))
    setExecutionDrawerFocusedRunId(null)
    setExecutionDrawerFocusRequest(request => ({ sequence: request.sequence + 1, moveDomFocus: false }))
  }, [executionPlacement, executionDrawerAgentId, executionDrawerProcess, executionShortcutCollapsed,
    inspectorVisible, inspectorSurfaceTab, filePreview?.paneVisible, filePreview?.activeTab?.kind,
    replyExecutionVisible, workspaceEntrySnapshotReady, snapshot.thread.id, executionProcessByAgentId,
    selectExecutionTab])
  const executionDrawerInstallation = executionDrawerProfile?.runtimeConfiguration
    ? runtimeEditorInstallation(
        installations,
        executionDrawerProfile.runtimeConfiguration.adapterKind
      )
    : null
  const pendingApprovals = snapshot.approvals.filter((approval) => approval.status === 'pending')
  const nativeInteractions = snapshot.nativeInteractions ?? []
  useEffect(() => {
    if (snapshot.nativeInteractions) retainInteractionDrafts({ threadId: snapshot.thread.id, conversationId: null }, new Set(snapshot.nativeInteractions.map(request => request.id)))
  }, [snapshot.thread.id, snapshot.nativeInteractions])
  const previousPendingInteractionCount = useRef(pendingApprovals.length + nativeInteractions.length)
  const executionEventsByRunId = useMemo(
    () => groupExecutionEventsByRunId(
      snapshot.agentRuns,
      snapshot.executionEvidence,
      liveRuntimeEvents
    ),
    [liveRuntimeEvents, snapshot.agentRuns, snapshot.executionEvidence]
  )
  const executionProgressByRunId = useMemo(
    () => new Map(snapshot.agentRuns.map((run) => [
      run.id,
      buildLiveExecutionProgress(openCoverage ? (executionEventsByRunId.get(run.id) ?? []).slice(-48) : executionEventsByRunId.get(run.id) ?? [], run.id, { includePublicResults: false })
    ])),
    [executionEventsByRunId, snapshot.agentRuns, openCoverage]
  )
  const truncatedEvidenceByRunId = useMemo(() => {
    const grouped = new Map<string, AgentRunExecutionEvidenceView[]>()
    for (const evidence of snapshot.executionEvidence) {
      if (!evidence.isTruncated) continue
      grouped.set(evidence.agentRunId, [...(grouped.get(evidence.agentRunId) ?? []), evidence])
    }
    return grouped
  }, [snapshot.executionEvidence])
  const loadedEvidenceCountByRunId = useMemo(() => {
    const counts = new Map<string, number>()
    for (const evidence of snapshot.executionEvidence) {
      counts.set(evidence.agentRunId, (counts.get(evidence.agentRunId) ?? 0) + 1)
    }
    return counts
  }, [snapshot.executionEvidence])

  const saveStructuredDraft = async (
    threadId: string,
    content: ComposerDocument
  ): Promise<void> => {
    if (draftCoordinator.getCurrentDraft()?.threadId !== threadId) {
      throw new Error('Composer Draft context changed before content persistence.')
    }
    const requireLocalSave = pastedTextRecoveryThread.current === threadId
    await draftCoordinator.saveContent(content, requireLocalSave)
    if (requireLocalSave) pastedTextRecoveryThread.current = null
  }

  const retryComposerDraftLoad = async (): Promise<void> => {
    if (draftLoadState.state === 'loading') return
    const threadId = snapshot.thread.id
    const composerHandle = composerHandleRef.current
    composerHandle?.setInteractionLocked(true)
    setDraftLoadState({ state: 'loading' })
    try {
      await draftCoordinator.load()
      if (draftThreadId.current !== threadId) return
      setComposerPersistenceError(null)
      setDraftLoadState({ state: 'ready' })
    } catch (error) {
      if (draftThreadId.current !== threadId) return
      setDraftLoadState({
        state: 'error',
        error: error instanceof Error ? error : new Error(readErrorMessage(error))
      })
    } finally {
      composerHandle?.setInteractionLocked(false)
    }
  }

  const prepareForThreadLeave = useCallback(async (): Promise<ThreadLeavePreparation | false> => {
    if (composerAction.current && !await composerAction.current) return false
    const composerHandle = composerHandleRef.current
    composerHandle?.cancelHistoryPreview()
    composerHandle?.setInteractionLocked(true)
    const pendingLeavePreparations: ThreadLeavePreparation[] = []
    try {
      const privatePreparation = singleChatLeaveGuardRef.current?.()
      if (privatePreparation) pendingLeavePreparations.push(privatePreparation)
      if (draftLoadState.state !== 'ready') {
        return { complete(didLeave) {
          for (const preparation of pendingLeavePreparations) preparation.complete(didLeave)
          if (!didLeave) composerHandle?.setInteractionLocked(false)
        } }
      }
      await attachmentPreparationQueue.current
      const flushed = await composerHandle?.flush()
      const draft = flushed?.draft ?? await draftCoordinator.waitForIdle()
      const untouchedPrefill = draft === prefilledDraftRef.current
      if (activationStateRef.current === 'active') {
        // Autosave reports errors without rejecting the edit. Leaving must retry
        // that same snapshot and fail before unmounting if storage is still full.
        saveRequiredLocalThreadComposerDraft(draft, client.composerStorage)
      }
      if (activationStateRef.current === 'pending' && !untouchedPrefill) {
        // Attachment-only changes do not dirty Lexical. Retry the existing
        // presence/save acknowledgement before allowing this editor to leave.
        await pendingDraftPersistence.current!.persist(draft)
      }
      const settlePending = activationStateRef.current === 'pending'
        && !pendingDraftPersistence.current!.isActivated(snapshot.thread.id)
        ? pendingThreadLeaveRef.current
        : undefined
      let completed = false
      return {
        complete(didLeave) {
          if (completed) return
          completed = true
          for (const preparation of pendingLeavePreparations) preparation.complete(didLeave)
          if (!didLeave) composerHandle?.setInteractionLocked(false)
          if (didLeave && settlePending) {
            void settlePending(untouchedPrefill ? emptyLocalComposerDraft(draft.threadId) : draft).catch(() => undefined)
          }
        }
      }
    } catch (error) {
      for (const preparation of pendingLeavePreparations) preparation.complete(false)
      composerHandle?.setInteractionLocked(false)
      const normalized = error instanceof Error ? error : new Error(readErrorMessage(error))
      setComposerPersistenceError(normalized)
      throw normalized
    }
  }, [draftCoordinator, draftLoadState.state, snapshot.thread.id])

  useLayoutEffect(() => {
    const threadId = snapshot.thread.id
    onThreadLeaveGuardChange?.(threadId, prepareForThreadLeave)
    return () => onThreadLeaveGuardChange?.(threadId, null)
  }, [onThreadLeaveGuardChange, prepareForThreadLeave, snapshot.thread.id])

  useLayoutEffect(() => {
    if (
      draftLoadState.state !== 'error'
      || !composerLockAwaitingDisabledCommitRef.current
    ) return
    composerLockAwaitingDisabledCommitRef.current = false
    composerHandleRef.current?.setInteractionLocked(false)
  }, [draftLoadState.state])

  const loadReplyAnchorWindow = useCallback((messageId: string): Promise<ThreadMessageView[] | null> => {
    const existing = replyAnchorLoads.current.get(messageId)
    if (existing) return existing
    const threadId = snapshot.thread.id
    const request = client.request<ThreadMessageAroundSnapshot>('thread.messages.around', {
      threadId,
      messageId
    }).then((around) => {
      if (
        around.schemaVersion !== 1
        || around.threadId !== threadId
        || around.anchorMessageId !== messageId
        || (around.sourceAvailable && !around.messages.some((message) => message.id === messageId))
      ) throw new Error(uiAttribute('消息定位合同不兼容。'))
      return around.sourceAvailable ? around.messages : null
    }).catch(() => null).then((messages) => {
      if (draftThreadId.current === threadId) {
        setReplyAnchorWindows((current) => {
          const next = new Map(current)
          next.set(messageId, messages)
          return next
        })
      }
      return messages
    }).finally(() => {
      replyAnchorLoads.current.delete(messageId)
    })
    replyAnchorLoads.current.set(messageId, request)
    return request
  }, [client, snapshot.thread.id])

  useEffect(() => {
    if (!composerDraft || hasLocalDraftPayload || composerSubmitting || routingMutating) return
    const initializedRoute = initializedComposerRoute.current
    if (initializedRoute && initializedRoute.revision === composerDraft.revision
      && initializedRoute.publishedMessageSequence >= publishedMessageSequence) return
    const threadId = snapshot.thread.id
    let cancelled = false
    // Pending publication bypasses submitMessage. Refresh Core's route projection
    // when a message enters the conversation, without replacing the local editor.
    void (async () => {
      const epoch = draftCoordinator.getEpoch()
      await draftCoordinator.waitForIdle()
      if (cancelled || epoch !== draftCoordinator.getEpoch()) return
      const localVersion = composerHandleRef.current?.getLocalVersion() ?? 0
      const refreshed = await draftCoordinator.load(() => !cancelled
        && composerHandleRef.current?.getLocalVersion() === localVersion
        && !composerHandleRef.current?.isDirty())
      if (cancelled || draftThreadId.current !== threadId
        || epoch !== draftCoordinator.getEpoch()
        || composerHandleRef.current?.getLocalVersion() !== localVersion
        || composerHandleRef.current?.isDirty()) return
      initializedComposerRoute.current = { revision: refreshed.revision, publishedMessageSequence }
    })().catch(() => { /* Keep the current Draft; the next publication or Draft mutation refreshes it. */ })
    return () => { cancelled = true }
  }, [snapshot.thread.id, publishedMessageSequence, composerDraft !== null, hasLocalDraftPayload, composerSubmitting, routingMutating])

  useEffect(() => {
    const missingReplyIds = new Set(visibleThreadMessages.flatMap((message) => {
      const replyId = message.replyToThreadMessageId
      return replyId && !visibleMessageById.has(replyId) && !replyAnchorWindows.has(replyId)
        ? [replyId]
        : []
    }))
    for (const messageId of missingReplyIds) void loadReplyAnchorWindow(messageId)
  }, [loadReplyAnchorWindow, replyAnchorWindows, visibleThreadMessages, visibleMessageById])

  const focusConversationFindInput = useCallback((select = false): void => {
    window.requestAnimationFrame(() => {
      const input = conversationFindInputRef.current
      input?.focus({ preventScroll: true })
      if (select) input?.select()
    })
  }, [])

  const requestConversationFind = useCallback(async (
    query: string,
    selectedMatchIndex: number | undefined,
    anchorMessageId: string | null,
    generation: number,
    verifyNavigationAnchor = false
  ): Promise<void> => {
    const threadId = snapshot.thread.id
    try {
      const result = await client.request<ThreadMessageFindSnapshot>(
        'thread.messages.find',
        {
          threadId,
          query,
          ...(selectedMatchIndex === undefined ? {} : { selectedMatchIndex }),
          ...(anchorMessageId ? { anchorMessageId } : {})
        }
      )
      const hasValidSelection = result.totalMatchCount === 0
        ? result.selectedMatchIndex === null && result.match === null
        : result.selectedMatchIndex !== null
          && result.selectedMatchIndex >= 0
          && result.selectedMatchIndex < result.totalMatchCount
          && result.match !== null
      if (
        result.schemaVersion !== 1
        || result.threadId !== threadId
        || result.query !== query
        || result.totalMatchCount < 0
        || !hasValidSelection
      ) throw new Error(uiAttribute('会话查找合同不兼容。'))
      if (conversationFindRequestGeneration.current !== generation) return

      setConversationFind((current) => current.open && current.query === query
        ? {
            ...current,
            snapshot: result,
            status: result.match ? 'loading_target' : 'ready',
            error: null
          }
        : current)

      const selectedMatch = result.match
      if (!selectedMatch) {
        if (verifyNavigationAnchor) conversationFindNotify.current(uiAttribute('原消息已修改或撤回，会话里没有其他匹配'))
        return
      }
      let target = timelineScrollRef.current?.querySelector<HTMLElement>(
        `[data-message-id="${CSS.escape(selectedMatch.messageId)}"]`
      ) ?? null
      if (!target && !activeVisibleMessageById.current.has(selectedMatch.messageId)) {
        const around = await client.request<ThreadMessageAroundSnapshot>(
          'thread.messages.around',
          { threadId, messageId: selectedMatch.messageId }
        )
        if (
          around.schemaVersion !== 1
          || around.threadId !== threadId
          || around.anchorMessageId !== selectedMatch.messageId
          || !around.sourceAvailable
          || !around.messages.some((message) => message.id === selectedMatch.messageId)
        ) throw new Error(uiAttribute('命中消息当前不可用。'))
        if (conversationFindRequestGeneration.current !== generation) return
        setAnchoredMessages((current) => {
          const merged = new Map(current.map((message) => [message.id, message]))
          for (const message of around.messages) merged.set(message.id, message)
          return [...merged.values()]
        })
      }

      await new Promise<void>((resolve) => {
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()))
      })
      if (conversationFindRequestGeneration.current !== generation) return
      await timelineVirtualRef.current?.ensureMounted(selectedMatch.messageId)
      if (conversationFindRequestGeneration.current !== generation) return
      target = timelineScrollRef.current?.querySelector<HTMLElement>(
        `[data-message-id="${CSS.escape(selectedMatch.messageId)}"]`
      ) ?? null
      if (!target) throw new Error(uiAttribute('命中消息暂时无法显示。'))
      const timeline = timelineScrollRef.current
      if (timeline) {
        const timelineBounds = timeline.getBoundingClientRect()
        const findSurfaceBounds = conversationFindSurfaceRef.current?.getBoundingClientRect() ?? null
        const currentRange = conversationFindCurrentRange(
          timeline,
          query,
          selectedMatch.messageId,
          selectedMatch.occurrenceIndex
        )
        const rangeBounds = currentRange?.getBoundingClientRect() ?? null
        const targetBounds = rangeBounds && rangeBounds.width + rangeBounds.height > 0
          ? rangeBounds
          : target.getBoundingClientRect()
        timeline.scrollTop = centeredConversationFindScrollTop({
          currentScrollTop: timeline.scrollTop,
          maximumScrollTop: timeline.scrollHeight - timeline.clientHeight,
          viewportTop: timelineBounds.top,
          viewportBottom: timelineBounds.bottom,
          targetTop: targetBounds.top,
          targetBottom: targetBounds.bottom,
          topInset: findSurfaceBounds
            ? Math.max(0, findSurfaceBounds.bottom - timelineBounds.top + 8)
            : 0,
          bottomInset: 12
        })
        timelineVisibleAnchorRef.current = visibleTimelineMessageAnchor(timeline)
        timelineReadingPosition.current = {
          threadId,
          position: {
            scrollTop: Math.max(0, timeline.scrollTop),
            followingLatest: false
          }
        }
      }
      if (verifyNavigationAnchor && selectedMatch.messageId !== anchorMessageId) {
        conversationFindNotify.current(uiAttribute('原消息已修改或撤回，已定位到其他匹配'))
      }
      focusConversationFindInput()
      setConversationFind((current) => current.open && current.query === query
        ? { ...current, status: 'ready', error: null }
        : current)
    } catch {
      if (conversationFindRequestGeneration.current !== generation) return
      setConversationFind((current) => current.open && current.query === query
        ? {
            ...current,
            status: 'error',
            error:uiAttribute("暂时无法搜索完整会话。")
          }
        : current)
    }
  }, [client, focusConversationFindInput, snapshot.thread.id])

  const openConversationFind = useCallback((): void => {
    cancelReplyReveal()
    runSourceNavigation.cancel()
    anchorNavigation.navigation.cancelNavigation()
    if (!conversationFind.open) {
      const timeline = timelineScrollRef.current
      const storedPosition = timelineReadingPosition.current?.threadId === snapshot.thread.id
        ? timelineReadingPosition.current.position
        : null
      const anchor = timeline && !timeline.hidden
        ? visibleTimelineMessageAnchor(timeline)
        : timelineVisibleAnchorRef.current
      timelineVisibleAnchorRef.current = anchor
      conversationFindRestorePoint.current = {
        threadId: snapshot.thread.id,
        scrollTop: Math.max(0, timeline?.scrollTop ?? storedPosition?.scrollTop ?? 0),
        followingLatest: storedPosition?.followingLatest
          ?? (timeline ? campTimelineIsNearBottom(
            timeline.scrollTop,
            timeline.scrollHeight,
            timeline.clientHeight
          ) : true),
        anchor
      }
      if (timeline) {
        timelineReadingPosition.current = {
          threadId: snapshot.thread.id,
          position: { scrollTop: timeline.scrollTop, followingLatest: false }
        }
      }
      setConversationFind((current) => ({
        ...current,
        open: true,
        status: current.query.trim() ? 'searching' : 'idle',
        snapshot: null,
        error: null
      }))
      setConversationView('conversation')
    }
    focusConversationFindInput(true)
  }, [conversationFind.open, focusConversationFindInput, snapshot.thread.id, anchorNavigation.navigation, runSourceNavigation.cancel, cancelReplyReveal])

  const pendingNavigationFind = workspaceEntrySnapshotReady
    && navigationFindIntent?.threadId === snapshot.thread.id
    && consumedNavigationFind.current !== navigationFindIntent ? navigationFindIntent : null

  useEffect(() => {
    if (!pendingNavigationFind) return
    const frame = window.requestAnimationFrame(() => {
      // Reply details can also cover the timeline at narrow widths via CSS.
      if (replyDetail.messageId && workspaceShellRef.current?.querySelector('.timeline-pane')?.getClientRects().length === 0) {
        closeReplyDetails(false)
        return
      }
      consumedNavigationFind.current = pendingNavigationFind
      onNavigationFindConsumed?.(pendingNavigationFind)
      conversationFindRequestGeneration.current++
      openConversationFind()
      setConversationFind({
        open: true,
        query: pendingNavigationFind.query,
        navigationAnchor: pendingNavigationFind,
        status: 'searching',
        snapshot: null,
        error: null
      })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [pendingNavigationFind, onNavigationFindConsumed, openConversationFind, replyDetail.messageId, closeReplyDetails])

  const closeConversationFind = useCallback((restore = true): void => {
    cancelConversationFindRestore()
    const generation = ++conversationFindRequestGeneration.current
    if (conversationFindDebounceTimer.current !== null) {
      window.clearTimeout(conversationFindDebounceTimer.current)
      conversationFindDebounceTimer.current = null
    }
    setConversationFind((current) => ({
      ...current,
      open: false,
      navigationAnchor: undefined,
      status: 'idle',
      snapshot: null,
      error: null
    }))
    const restorePoint = conversationFindRestorePoint.current
    conversationFindRestorePoint.current = null
    if (!restore || restorePoint?.threadId !== snapshot.thread.id) return
    const controller = new AbortController()
    conversationFindRestoreController.current = controller
    const isCurrent = (): boolean => !controller.signal.aborted
      && conversationFindRequestGeneration.current === generation
      && mountedThreadId.current === restorePoint.threadId && !conversationFindOpenRef.current
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(async () => {
        try {
          if (!isCurrent()) return
          const timeline = timelineScrollRef.current
          if (!timeline) return
          let nextScrollTop = restorePoint.scrollTop
          const anchor = restorePoint.anchor
          if (anchor && timelineVirtualRef.current) {
            const mounted = await timelineVirtualRef.current.ensureMounted(anchor.messageId, controller.signal)
            if (!mounted || !isCurrent()) return
          }
          const anchorNode = anchor
            ? timeline.querySelector<HTMLElement>(
                `[data-message-id="${CSS.escape(anchor.messageId)}"]`
              )
            : null
          if (anchorNode && anchor) {
            const viewport = timeline.getBoundingClientRect()
            nextScrollTop = timeline.scrollTop
              + anchorNode.getBoundingClientRect().top
              - viewport.top
              - anchor.topOffset
          }
          timeline.scrollTop = Math.max(0, nextScrollTop)
          timelineVirtualRef.current?.rememberAnchor()
          timelineVisibleAnchorRef.current = visibleTimelineMessageAnchor(timeline)
          timelineReadingPosition.current = {
            threadId: restorePoint.threadId,
            position: {
              scrollTop: Math.max(0, timeline.scrollTop),
              followingLatest: restorePoint.followingLatest
            }
          }
        } finally {
          if (conversationFindRestoreController.current === controller) conversationFindRestoreController.current = null
        }
      })
    })
  }, [snapshot.thread.id, cancelConversationFindRestore])

  const navigateUserAnchor = useCallback((messageId: string): void => {
    cancelReplyReveal()
    runSourceNavigation.cancel()
    const threadId = snapshot.thread.id
    if (conversationFind.open) closeConversationFind(false)
    // Stop following before a window mounts; otherwise layout restoration can scroll it away.
    const viewport = timelineScrollRef.current
    if (viewport) timelineReadingPosition.current = { threadId,
      position: { scrollTop: viewport.scrollTop, followingLatest: false } }
    void anchorNavigation.navigation.locate(messageId, visibleMessageById).then(ticket => {
      if (ticket === null) return
      window.requestAnimationFrame(() => window.requestAnimationFrame(async () => {
        await timelineVirtualRef.current?.ensureMounted(messageId)
        const viewport = timelineScrollRef.current
        if (!viewport || viewport.hidden || mountedThreadId.current !== threadId
          || !anchorNavigation.navigation.currentNavigation(ticket)) return
        const target = viewport.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(messageId)}"]`)
        if (!target) return
        target.focus({ preventScroll: true })
        viewport.scrollTo({ top: Math.max(0, viewport.scrollTop + target.getBoundingClientRect().top
          - viewport.getBoundingClientRect().top - 18), behavior: prefersReducedMotion() ? 'instant' : 'smooth' })
      }))
    }).catch(error => (onNotifyError ?? onNotify)(readErrorMessage(error)))
  }, [snapshot.thread.id, conversationFind.open, closeConversationFind, anchorNavigation.navigation, cancelReplyReveal,
    visibleMessageById, onNotifyError, onNotify, runSourceNavigation.cancel])

  const navigateConversationFind = (direction: 1 | -1): void => {
    const snapshotResult = conversationFind.snapshot
    const nextIndex = nextConversationFindIndex(
      snapshotResult?.selectedMatchIndex ?? null,
      snapshotResult?.totalMatchCount ?? 0,
      direction
    )
    if (nextIndex === null || !conversationFind.query) return
    const generation = conversationFindRequestGeneration.current + 1
    conversationFindRequestGeneration.current = generation
    setConversationFind((current) => ({ ...current, status: 'searching', error: null }))
    void requestConversationFind(conversationFind.query, nextIndex, null, generation)
  }

  const retryConversationFind = (): void => {
    if (!conversationFind.query.trim()) return
    const generation = conversationFindRequestGeneration.current + 1
    conversationFindRequestGeneration.current = generation
    setConversationFind((current) => ({ ...current, status: 'searching', error: null }))
    void requestConversationFind(
      conversationFind.query,
      conversationFind.snapshot?.selectedMatchIndex ?? undefined,
      conversationFind.navigationAnchor?.anchorMessageId ?? conversationFindRestorePoint.current?.anchor?.messageId ?? null,
      generation,
      !!conversationFind.navigationAnchor && !conversationFind.snapshot
    )
  }

  useEffect(() => {
    if (conversationFindDebounceTimer.current !== null) {
      window.clearTimeout(conversationFindDebounceTimer.current)
      conversationFindDebounceTimer.current = null
    }
    // Closing already cancels requests and owns an asynchronous anchor restore.
    // Do not invalidate that restore when the closed state commits.
    if (!conversationFind.open) return undefined
    const generation = conversationFindRequestGeneration.current + 1
    conversationFindRequestGeneration.current = generation
    if (!conversationFind.query.trim()) {
      setConversationFind((current) => ({
        ...current,
        status: 'idle',
        snapshot: null,
        error: null
      }))
      return undefined
    }
    if (Array.from(conversationFind.query).length > 512) {
      setConversationFind((current) => ({
        ...current,
        status: 'error',
        snapshot: null,
        error:uiAttribute("搜索内容不能超过 512 个字符。")
      }))
      return undefined
    }
    setConversationFind((current) => ({
      ...current,
      status: 'searching',
      snapshot: null,
      error: null
    }))
    conversationFindDebounceTimer.current = window.setTimeout(() => {
      conversationFindDebounceTimer.current = null
      void requestConversationFind(
        conversationFind.query,
        undefined,
        conversationFind.navigationAnchor?.anchorMessageId ?? conversationFindRestorePoint.current?.anchor?.messageId ?? null,
        generation,
        !!conversationFind.navigationAnchor
      )
    }, conversationFind.navigationAnchor ? 0 : 180)
    return () => {
      if (conversationFindDebounceTimer.current !== null) {
        window.clearTimeout(conversationFindDebounceTimer.current)
        conversationFindDebounceTimer.current = null
      }
    }
  }, [
    conversationFind.open,
    conversationFind.query,
    conversationFind.navigationAnchor,
    requestConversationFind
  ])

  useEffect(() => {
    if (managedShortcuts) return
    const handleFindShortcut = (event: globalThis.KeyboardEvent): void => {
      if (event.defaultPrevented || event.isComposing || isFileFindTarget(event.target)) return
      if (
        event.altKey
        || (!event.metaKey && !event.ctrlKey)
        || event.key.toLowerCase() !== 'f'
      ) return
      event.preventDefault()
      openConversationFind()
    }
    window.addEventListener('keydown', handleFindShortcut)
    return () => window.removeEventListener('keydown', handleFindShortcut)
  }, [openConversationFind, managedShortcuts])

  useLayoutEffect(() => {
    const timeline = timelineScrollRef.current
    if (
      !timeline
      || !conversationFind.open
      || !conversationFind.query
      || conversationView !== 'conversation'
    ) return undefined
    return applyConversationFindHighlights(
      timeline,
      conversationFind.query,
      conversationFind.snapshot?.match?.messageId ?? null,
      conversationFind.snapshot?.match?.occurrenceIndex ?? null
    )
  }, [
    conversationFind.open,
    conversationFind.query,
    conversationFind.snapshot?.match?.messageId,
    conversationFind.snapshot?.match?.occurrenceIndex,
    conversationView,
    visibleThreadMessages
  ])

  const mutateRoutingDraft = async (
    mutation: () => Promise<ThreadComposerDraftView>
  ): Promise<ThreadComposerDraftView> => {
    const composerHandle = composerHandleRef.current
    if (!composerHandle || composerAction.current || draftLoadState.state !== 'ready') {
      throw new Error(uiAttribute('收件人未更新。'))
    }
    const finishAction = beginComposerAction()
    let succeeded = false
    setRoutingMutating(true)
    composerHandle.setInteractionLocked(true)
    let before: Awaited<ReturnType<StructuredMentionComposerHandle['flush']>> | null = null
    try {
      composerHandle.adoptHistoryPreview()
      before = await composerHandle.flush()
      const nextDraft = await mutation()
      if (!composerDocumentsEqualDirect(before.document, nextDraft.content)) {
        composerHandle.replaceDocument(nextDraft.content, 'end')
      }
      succeeded = true
      return nextDraft
    } catch (error) {
      const refreshedDraft = draftCoordinator.getCurrentDraft()
      if (
        before
        && refreshedDraft
        && !composerDocumentsEqualDirect(before.document, refreshedDraft.content)
      ) {
        composerHandle.replaceDocument(refreshedDraft.content, 'end')
      }
      throw error
    } finally {
      composerHandle.setInteractionLocked(false)
      finishAction(succeeded)
      setRoutingMutating(false)
    }
  }

  const focusComposerAtBoundary = (
    _modality: ReplyFocusModality,
    boundary: 'start' | 'end'
  ): void => {
    window.requestAnimationFrame(() => {
      composerHandleRef.current?.focus(boundary)
    })
  }

  const startReply = async (
    message: ThreadMessageView,
    modality: ReplyFocusModality
  ): Promise<void> => {
    if (
      message.id.startsWith('optimistic:')
      || composerAction.current
      || draftLoadState.state !== 'ready'
    ) return
    setReplyInteractionError(null)
    try {
      const draft = await mutateRoutingDraft(() => draftCoordinator.startReply(message))
      if (composerDraftNeedsReplyRepair(draft)) {
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => recipientRepairFirstOptionRef.current?.focus())
        })
      } else {
        focusComposerAtBoundary(modality, 'end')
      }
    } catch (error) {
      setReplyInteractionError(replyDraftErrorMessage(error))
    }
  }

  const cancelReply = async (focusBoundary: 'start' | 'end' = 'end'): Promise<void> => {
    if (
      composerAction.current
      || draftLoadState.state !== 'ready'
    ) return
    setReplyInteractionError(null)
    try {
      await mutateRoutingDraft(() => draftCoordinator.cancelReply())
      focusComposerAtBoundary('keyboard', focusBoundary)
    } catch (error) {
      setReplyInteractionError(replyDraftErrorMessage(error))
    }
  }

  const resolveReplyRecipient = async (recipient: ThreadComposerReplyRecipient): Promise<void> => {
    if (
      composerAction.current
      || draftLoadState.state !== 'ready'
    ) return
    setReplyInteractionError(null)
    try {
      await mutateRoutingDraft(() => draftCoordinator.resolveReplyRecipient(recipient))
      focusComposerAtBoundary('keyboard', 'end')
    } catch (error) {
      setReplyInteractionError(replyDraftErrorMessage(error))
    }
  }

  // Serialize the choice independently of debounced content saves. Removing
  // a mention can restore the exact saved text before the first save runs.
  const selectContinuation = (toLead: boolean): void => {
    const draft = draftCoordinator.getCurrentDraft()
    if (draft?.threadId !== snapshot.thread.id || !draft.continuationIntent) return
    const epoch = draftCoordinator.getEpoch()
    void draftCoordinator.selectContinuation(draft.continuationIntent.sourceThreadMessageId, toLead)
      .catch(error => {
        if (draftCoordinator.getEpoch() === epoch) setReplyInteractionError(replyDraftErrorMessage(error))
      })
  }

  const dismissContinuation = async (): Promise<void> => {
    const intent = draftCoordinator.getCurrentDraft()?.continuationIntent
    if (
      !intent
      || composerAction.current
      || draftLoadState.state !== 'ready'
    ) return
    setReplyInteractionError(null)
    try {
      await mutateRoutingDraft(() =>
        draftCoordinator.dismissContinuation(intent.sourceThreadMessageId))
    } catch (error) {
      setReplyInteractionError(replyDraftErrorMessage(error))
    }
  }

  const resolveContinuationRecipient = async (agentId: string): Promise<void> => {
    if (
      composerAction.current
      || draftLoadState.state !== 'ready'
    ) return
    setReplyInteractionError(null)
    try {
      await mutateRoutingDraft(() => draftCoordinator.resolveContinuationRecipient(agentId))
      focusComposerAtBoundary('keyboard', 'end')
    } catch (error) {
      setReplyInteractionError(replyDraftErrorMessage(error))
    }
  }

  useEffect(() => {
    const sourceMessageId = continuationIntent?.sourceThreadMessageId ?? null
    if (
      !sourceMessageId
      || snapshot.thread.activationState === 'pending'
      || !continuation.unavailable
      || composerDraft?.replyIntent
      || hasExplicitRecipient
      || hasLocalDraftPayload
      || routingMutating
    ) {
      if (!continuation.unavailable || sourceMessageId === null) {
        autoSuppressedContinuationSourceRef.current = null
      }
      return
    }
    if (autoSuppressedContinuationSourceRef.current === sourceMessageId) return
    autoSuppressedContinuationSourceRef.current = sourceMessageId
    void dismissContinuation()
  }, [
    snapshot.thread.activationState,
    composerDraft?.replyIntent,
    continuationIntent?.sourceThreadMessageId,
    continuation.unavailable,
    hasExplicitRecipient,
    hasLocalDraftPayload,
    routingMutating
  ])

  const revealQuote = async (quote: MessageQuoteSnapshot): Promise<void> => {
    cancelReplyReveal()
    runSourceNavigation.cancel()
    anchorNavigation.navigation.cancelNavigation()
    const threadId = snapshot.thread.id
    if (quote.source?.scope !== 'camp' || quote.source.campId !== threadId) throw new Error('quote.owner_mismatch')
    const messageId = quote.source.messageId
    setConversationView('conversation')
    setQuoteSourceId(messageId)
    let source = visibleMessageById.get(messageId)
    if (!source) {
      const messages = replyAnchorWindows.get(messageId) ?? await loadReplyAnchorWindow(messageId)
      if (activeThreadIdRef.current !== threadId) return
      source = messages?.find(message => message.id === messageId)
      if (!source || !messages) throw new Error('quote.source_unavailable')
      setAnchoredMessages(current => [...new Map([...current, ...messages].map(message => [message.id, message])).values()])
    }
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    if (activeThreadIdRef.current !== threadId) return
    await timelineVirtualRef.current?.ensureMounted(messageId)
    if (activeThreadIdRef.current !== threadId) return
    const target = timelineScrollRef.current?.querySelector<HTMLElement>(`[data-message-quote-body="${CSS.escape(messageId)}"][data-quote-owner="thread:${CSS.escape(threadId)}"]`)
    if (!target) throw new Error('quote.source_unavailable')
    revealMessageQuote(target)
  }

  const revealThreadMessage = async (
    messageId: string,
    { fromDetails = false, notification = false, unavailableMessage = uiAttribute('引用的消息当前不可用。') } = {}
  ): Promise<void> => {
    const threadId = snapshot.thread.id
    cancelReplyReveal()
    const generation = replyRevealGeneration.current
    replyRevealActive.current = true
    const isCurrent = (): boolean => activeThreadIdRef.current === threadId
      && replyRevealGeneration.current === generation
    runSourceNavigation.cancel()
    anchorNavigation.navigation.cancelNavigation()
    // Explicit navigation owns the reading position before closing/resizing the pane
    // or mounting history. Otherwise ResizeObserver can restore the latest message.
    const viewport = timelineScrollRef.current
    timelineReadingPosition.current = { threadId,
      position: { scrollTop: viewport?.scrollTop ?? 0, followingLatest: false } }
    if (fromDetails) closeReplyDetails(false)
    setConversationView('conversation')
    setReplyInteractionError(null)
    if (!visibleMessageById.has(messageId)) {
      const messages = replyAnchorWindows.get(messageId) ?? await loadReplyAnchorWindow(messageId)
      if (!isCurrent()) return
      if (!messages) {
        cancelReplyReveal()
        if (!notification) setReplyInteractionError(unavailableMessage)
        return
      }
      setAnchoredMessages((current) => {
        const merged = new Map(current.map((message) => [message.id, message]))
        for (const message of messages) merged.set(message.id, message)
        return [...merged.values()]
      })
    }
    // Even an already mounted row has new geometry when the detail pane closes.
    await new Promise<void>(resolve => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    })
    if (!isCurrent()) return
    await timelineVirtualRef.current?.ensureMounted(messageId)
    if (!isCurrent()) return
    const scroll = timelineScrollRef.current
    const target = scroll?.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(messageId)}"]`)
    if (!scroll?.clientHeight || !target) {
      cancelReplyReveal()
      if (!notification) setReplyInteractionError(unavailableMessage)
      return
    }
    target.focus({ preventScroll: true })
    if (notification) highlightNotificationTarget(target)
    const destination = (): number => Math.max(0, Math.min(scroll.scrollHeight - scroll.clientHeight,
      scroll.scrollTop + target.getBoundingClientRect().top - scroll.getBoundingClientRect().top
      - Math.max(18, (scroll.clientHeight - target.clientHeight) / 2)))
    const finish = (): void => {
      if (!isCurrent()) return
      // Grouping can change row heights during the animation. Finish against the
      // destination's current geometry, then hand reading ownership back to layout.
      const top = destination()
      cancelReplyReveal()
      scroll.scrollTo({ top, behavior: 'instant' })
      timelineLayoutAnchorRef.current = { threadId, width: timelineViewportWidth(scroll), hidden: false,
        scrollTop: scroll.scrollTop, anchor: captureTimelineReadingAnchor(scroll) }
      timelineReadingPosition.current = { threadId, position: { scrollTop: scroll.scrollTop, followingLatest: false } }
      timelineVirtualRef.current?.rememberAnchor()
      timelineViewportGeometry.current = { threadId,
        geometry: { scrollTop: scroll.scrollTop, scrollHeight: scroll.scrollHeight, clientHeight: scroll.clientHeight } }
    }
    scroll.addEventListener('scrollend', finish)
    replyRevealCleanup.current = () => {
      scroll.removeEventListener('scrollend', finish)
      scroll.scrollTo({ top: scroll.scrollTop, behavior: 'instant' })
    }
    const top = destination()
    // Traversing unmeasured virtual rows changes the destination during a smooth
    // animation. Mount then locate directly; short, fully mounted history keeps it.
    if (timelineVirtualRef.current?.virtual || Math.abs(top - scroll.scrollTop) <= 1 || prefersReducedMotion()) finish()
    else scroll.scrollTo({ top, behavior: 'smooth' })
  }

  useLayoutEffect(() => {
    const threadId = snapshot.thread.id
    setQuoteSourceId(null)
    conversationFindRequestGeneration.current += 1
    if (conversationFindDebounceTimer.current !== null) {
      window.clearTimeout(conversationFindDebounceTimer.current)
      conversationFindDebounceTimer.current = null
    }
    conversationFindRestorePoint.current = null
    timelineVisibleAnchorRef.current = null
    setConversationFind({
      open: false,
      query: '',
      status: 'idle',
      snapshot: null,
      error: null
    })
    // Each Thread owns an independent local editor. The persisted record is only
    // a local Composer capability; Core Draft/Pending state is not recreated.
    const epoch = draftCoordinator.beginEpoch(threadId)
    let cancelled = false
    setDraftLoadState({ state: 'loading' })
    setComposerPersistenceError(null)
    setComposerInviteMessage(null)
    setComposerLocalStatus({
      hasContent: false,
      hasExplicitRecipient: false,
      hasAllMembers: false,
      hasUnavailableAtom: false,
      memberAgentIds: [],
      receivingMemberAgentIds: []
    })
    initializedComposerRoute.current = null
    setPreparingAttachments([])
    preparingAttachmentNames.current.clear()
    setPasteMessage(null)
    setFailedAttachments([])
    setAttachmentDragState(null)
    setAnchoredMessages([])
    setReplyAnchorWindows(new Map())
    replyAnchorLoads.current.clear()
    setReplyInteractionError(null)
    autoSuppressedContinuationSourceRef.current = null
    draftThreadId.current = threadId
    void draftCoordinator.load().then((entryDraft) => {
      if (cancelled || draftCoordinator.getEpoch() !== epoch || draftThreadId.current !== threadId) return
      initializedComposerRoute.current = {
        revision: entryDraft.revision,
        publishedMessageSequence
      }
      setDraftLoadState({ state: 'ready' })
      onInitialComposerDraftConsumed?.(entryDraft)
    }).catch((error) => {
      if (cancelled || draftCoordinator.getEpoch() !== epoch || draftThreadId.current !== threadId) return
      setDraftLoadState({
        state: 'error',
        error: error instanceof Error ? error : new Error(readErrorMessage(error))
      })
    })
    return () => { cancelled = true }
  }, [snapshot.thread.id])

  useLayoutEffect(() => onLocalThreadSendRecovered(({ submitted, next }) => {
    if (draftThreadId.current !== next.threadId || composerHandleRef.current?.isDirty()) return
    const current = draftCoordinator.getCurrentDraft()
    if (current && !localDraftMatchesSubmission(current, submitted)) return
    // Fence a load/mutation that began before the receipt was recovered. Merely
    // clearing localStorage would let that older read restore the sent document.
    draftCoordinator.acceptAuthoritativeDraft(next, true)
    initializedComposerRoute.current = { revision: next.revision, publishedMessageSequence }
    composerHandleRef.current?.replaceDocument(next.content, 'end')
    setComposerPersistenceError(null)
    setDraftLoadState({ state: 'ready' })
  }), [draftCoordinator, snapshot.thread.id, publishedMessageSequence])

  useEffect(() => {
    const previousCount = previousPendingInteractionCount.current
    const count = pendingApprovals.length + nativeInteractions.length
    previousPendingInteractionCount.current = count
    if (conversationFind.open || count >= previousCount) return
    if (count === 0 && (document.activeElement === document.body || approvalDockRef.current?.contains(document.activeElement))) {
      composerEditorRef.current?.focus()
    }
  }, [conversationFind.open, pendingApprovals.length, nativeInteractions.length])

  useEffect(() => {
    if (
      conversationFindOpenRef.current
      || busy
      || composerSubmitting
      || replyRepairRequired
      || continuationRepairRequired
    ) return
    if (approvalDockRef.current?.contains(document.activeElement)) return
    composerEditorRef.current?.focus()
  }, [
    busy,
    composerSubmitting,
    continuationRepairRequired,
    replyRepairRequired
  ])

  useLayoutEffect(() => {
    // Let the editor restore the saved mentions before applying the tray selection.
    if (!pendingConfig || draftLoadState.state !== 'ready' || !editorAtoms) return
    const roster = pendingSetup?.takeRosterOnOpen?.(snapshot.thread.id)
    if (roster) pendingConfig.changeRoster(roster)
  }, [pendingConfig, pendingSetup, draftLoadState.state, editorAtoms, snapshot.thread.id])

  useEffect(() => {
    const threadId = snapshot.thread.id
    if (!pendingComposer || busy || draftLoadState.state !== 'ready' || focusedPendingDraftRef.current === threadId) return
    const frame = window.requestAnimationFrame(() => {
      if (!composerHandleRef.current) return
      composerHandleRef.current.focus('end')
      focusedPendingDraftRef.current = threadId
    })
    return () => window.cancelAnimationFrame(frame)
  }, [pendingComposer, snapshot.thread.id, busy, draftLoadState.state])

  useEffect(() => {
    if (!notificationFocus?.active || ['approval', 'native_interaction', 'single_chat'].includes(notificationFocus.kind)) return
    setConversationView('conversation')
    if (notificationFocus.kind === 'task' && notificationFocus.subjectId) {
      if (!tasksEnabled) return
      setFocusedTaskId(notificationFocus.subjectId)
      setTaskFocusRequest(notificationFocus.requestId)
      openInspector('tasks')
      return
    }
    if (notificationFocus.kind !== 'agent_run' || !notificationFocus.agentRunId) return
    if (preparedNotificationRequest.current === notificationFocus.requestId) return
    const run = snapshot.agentRuns.find((candidate) => candidate.id === notificationFocus.agentRunId)
    if (!run) return
    preparedNotificationRequest.current = notificationFocus.requestId
    executionEntryInteractionThreadId.current = snapshot.thread.id
    if (executionPlacement === 'inspector') {
      setExecutionInspectorActive(true)
      onOpenInspector?.(inspectorTab)
    } else if (executionPlacement === 'right') {
      filePreview?.openExecution()
    }
    selectExecutionTab(run.agentId)
    setExecutionDrawerFocusedRunId(run.id)
    setExecutionDrawerFocusRequest((request) => ({
      sequence: request.sequence + 1,
      moveDomFocus: true
    }))
  }, [executionPlacement, filePreview, inspectorTab, notificationFocus, onOpenInspector, snapshot.agentRuns, snapshot.thread.id, selectExecutionTab])

  useEffect(() => {
    if (!notificationFocus?.active || notificationFocus.kind !== 'camp_message' || conversationView !== 'conversation') return
    const { requestId, messageId } = notificationFocus
    if (!messageId || preparedNotificationRequest.current === requestId) return
    preparedNotificationRequest.current = requestId
    const fromDetails = !!replyDetail.messageId
      && workspaceShellRef.current?.querySelector('.timeline-pane')?.getClientRects().length === 0
    void revealThreadMessage(messageId, { fromDetails, notification: true })
      .finally(() => onNotificationFocusPresented?.(requestId))
  }, [notificationFocus, conversationView, replyDetail.messageId, revealThreadMessage, onNotificationFocusPresented])

  useEffect(() => {
    if (!notificationFocus?.active || notificationFocus.kind === 'single_chat' || notificationFocus.kind === 'camp_message') return undefined
    let frame: number | null = null
    let preparedTarget: HTMLElement | null = null
    let focusObserved = false
    const presentTarget = (target: HTMLElement): void => {
      if (preparedTarget !== target) {
        preparedTarget = target
        focusObserved = false
        highlightNotificationTarget(target)
        target.scrollIntoView({
          block: 'center',
          behavior: prefersReducedMotion()
            ? 'auto'
            : 'smooth'
        })
      }
      if (focusObserved && document.activeElement === target) {
        onNotificationFocusPresented?.(notificationFocus.requestId)
        return
      }
      target.focus({ preventScroll: true })
      focusObserved = document.activeElement === target
      frame = window.requestAnimationFrame(present)
    }
    const present = (): void => {
      if (['approval', 'native_interaction'].includes(notificationFocus.kind)) {
        return
      }
      if (notificationFocus.kind === 'task' || notificationFocus.kind === 'mission') {
        const id = notificationFocus.subjectId
        const target = id ? document.querySelector<HTMLElement>(notificationFocus.kind === 'task'
          ? `.task-detail[data-task-id="${CSS.escape(id)}"]`
          : `.mission-intro[data-mission-id="${CSS.escape(id)}"]`) : null
        if (target && target.getClientRects().length > 0) presentTarget(target)
        else frame = window.requestAnimationFrame(present)
        return
      }
      if (notificationFocus.kind === 'agent_run') {
        const runId = notificationFocus.agentRunId
        const target = runId
          ? executionDrawerPortal?.querySelector<HTMLElement>(
              `[data-agent-run-id="${CSS.escape(runId)}"]`
            ) ?? null
          : null
        if (target) {
          presentTarget(target)
        } else {
          frame = window.requestAnimationFrame(present)
        }
        return
      }
      const turnId = notificationFocus.threadTurnId
      const targets = turnId
        ? timelineScrollRef.current?.querySelectorAll<HTMLElement>(
            `[data-camp-turn-id="${CSS.escape(turnId)}"]`
          )
        : null
      const target = targets && targets.length > 0 ? targets[targets.length - 1] : null
      if (target) {
        presentTarget(target)
      } else {
        frame = window.requestAnimationFrame(present)
      }
    }
    frame = window.requestAnimationFrame(present)
    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame)
    }
  }, [executionDrawerPortal, notificationFocus, onNotificationFocusPresented, snapshot.messages, snapshot.agentRuns])

  const flushTimelineReadingPosition = useCallback((threadId?: string): void => {
    if (timelinePositionSaveTimer.current !== null) {
      window.clearTimeout(timelinePositionSaveTimer.current)
      timelinePositionSaveTimer.current = null
    }
    const current = timelineReadingPosition.current
    if (!current || (threadId && current.threadId !== threadId)) return
    rememberThreadTimelineReadingPosition(current.threadId, current.position)
  }, [])

  const recordTimelineReadingPosition = useCallback((
    threadId: string,
    scroll: HTMLElement
  ): void => {
    const layout = timelineLayoutAnchorRef.current
    const width = timelineViewportWidth(scroll)
    if (layout?.threadId === threadId && (
      layout.hidden || layout.width !== width || !scroll.clientHeight
      || (Math.abs(layout.scrollTop - scroll.scrollTop) <= 1
        && timelineReadingPosition.current?.position.followingLatest === false)
    )) return
    if (width > 0 && scroll.clientHeight > 0 && (
      !layout || layout.threadId !== threadId
      || (!layout.hidden && layout.width === width && Math.abs(layout.scrollTop - scroll.scrollTop) > 1)
    )) {
      timelineLayoutAnchorRef.current = {
        threadId, width, hidden: false, scrollTop: scroll.scrollTop,
        anchor: captureTimelineReadingAnchor(scroll)
      }
    }
    timelineVisibleAnchorRef.current = visibleTimelineMessageAnchor(scroll)
    const previousPosition = timelineReadingPosition.current?.threadId === threadId
      ? timelineReadingPosition.current.position
      : null
    const previousGeometry = timelineViewportGeometry.current?.threadId === threadId
      ? timelineViewportGeometry.current.geometry
      : null
    const geometry = {
      scrollTop: Math.max(0, scroll.scrollTop),
      scrollHeight: scroll.scrollHeight,
      clientHeight: scroll.clientHeight
    }
    timelineReadingPosition.current = {
      threadId,
      position: {
        scrollTop: geometry.scrollTop,
        followingLatest: !replyRevealActive.current && !conversationFind.open && campTimelineFollowingLatestAfterScroll(
          previousPosition,
          previousGeometry,
          geometry
        )
      }
    }
    timelineViewportGeometry.current = { threadId, geometry }
    if (timelinePositionSaveTimer.current !== null) {
      window.clearTimeout(timelinePositionSaveTimer.current)
    }
    timelinePositionSaveTimer.current = window.setTimeout(() => {
      timelinePositionSaveTimer.current = null
      const current = timelineReadingPosition.current
      if (current) rememberThreadTimelineReadingPosition(current.threadId, current.position)
    }, 180)
  }, [conversationFind.open])

  const captureFilePreviewAnchor = useCallback((source?: HTMLElement): void => {
    const scroll = timelineScrollRef.current
    if (!scroll || !scroll.clientWidth) return
    timelineLayoutAnchorRef.current = {
      threadId: snapshot.thread.id, width: timelineViewportWidth(scroll), hidden: false, scrollTop: scroll.scrollTop,
      anchor: captureTimelineReadingAnchor(scroll, source)
    }
  }, [snapshot.thread.id])

  const openSkillPreview = useCallback((skillId: string, source: HTMLElement): void => {
    if (!filePreview) return
    captureFilePreviewAnchor(source)
    void filePreview.open({
      kind: 'skill_reference',
      threadId: snapshot.thread.id,
      skillId,
      rawReference: 'SKILL.md'
    }).then((outcome) => {
      if (outcome.kind === 'error') notifyError?.(outcome.error.message)
    })
  }, [captureFilePreviewAnchor, filePreview, notifyError, snapshot.thread.id])

  const restoreTimelineLayout = useCallback((): void => {
    const scroll = timelineScrollRef.current
    if (!scroll) return
    if (replyRevealActive.current) return
    const threadId = snapshot.thread.id
    const saved = timelineLayoutAnchorRef.current
    const width = timelineViewportWidth(scroll)
    if (!width || !scroll.clientHeight) {
      if (saved?.threadId === threadId) saved.hidden = true
      return
    }
    const current = timelineReadingPosition.current
    const followingLatest = current?.threadId !== threadId || current.position.followingLatest !== false
    if (timelineVirtualRef.current?.virtual) {
      timelineVirtualRef.current.restoreAnchor()
    } else if (followingLatest) {
      scroll.scrollTop = scroll.scrollHeight
    } else if (saved?.threadId === threadId && (saved.hidden || saved.width !== width)) {
      restoreTimelineReadingAnchor(scroll, saved.anchor)
    }
    timelineLayoutAnchorRef.current = {
      threadId, width, hidden: false, scrollTop: scroll.scrollTop,
      anchor: saved?.threadId === threadId && !followingLatest ? saved.anchor : captureTimelineReadingAnchor(scroll)
    }
    timelineReadingPosition.current = { threadId, position: { scrollTop: scroll.scrollTop, followingLatest } }
    timelineViewportGeometry.current = {
      threadId, geometry: { scrollTop: scroll.scrollTop, scrollHeight: scroll.scrollHeight, clientHeight: scroll.clientHeight }
    }
    timelineVisibleAnchorRef.current = visibleTimelineMessageAnchor(scroll)
  }, [snapshot.thread.id])

  const followTimelineAfterUserSend = useCallback((threadId: string): void => {
    cancelReplyReveal()
    runSourceNavigation.cancel()
    const scroll = timelineScrollRef.current
    const position = scroll
      ? followLatestThreadTimeline(scroll)
      : { scrollTop: 0, followingLatest: true }
    timelineReadingPosition.current = { threadId, position }
    if (scroll) {
      timelineViewportGeometry.current = {
        threadId,
        geometry: {
          scrollTop: position.scrollTop,
          scrollHeight: scroll.scrollHeight,
          clientHeight: scroll.clientHeight
        }
      }
    }
    if (timelinePositionSaveTimer.current !== null) {
      window.clearTimeout(timelinePositionSaveTimer.current)
      timelinePositionSaveTimer.current = null
    }
    rememberThreadTimelineReadingPosition(threadId, position)
  }, [runSourceNavigation.cancel, cancelReplyReveal])

  useLayoutEffect(() => {
    const threadId = snapshot.thread.id
    if (conversationView === 'conversation') {
      const scroll = timelineScrollRef.current
      if (scroll) {
        const current = timelineReadingPosition.current?.threadId === threadId
          ? timelineReadingPosition.current.position
          : rememberedThreadTimelineReadingPosition(threadId)
        const scrollTop = restoredThreadTimelineScrollTop(
          current,
          scroll.scrollHeight,
          scroll.clientHeight
        )
        scroll.scrollTop = scrollTop
        timelineLayoutAnchorRef.current = {
          threadId, width: timelineViewportWidth(scroll), hidden: false, scrollTop,
          anchor: captureTimelineReadingAnchor(scroll)
        }
        timelineReadingPosition.current = {
          threadId,
          position: {
            scrollTop,
            followingLatest: current?.followingLatest !== false
              || campTimelineIsNearBottom(scrollTop, scroll.scrollHeight, scroll.clientHeight)
          }
        }
        timelineViewportGeometry.current = {
          threadId,
          geometry: {
            scrollTop,
            scrollHeight: scroll.scrollHeight,
            clientHeight: scroll.clientHeight
          }
        }
        lastTimelineItem.current = {
          threadId,
          itemId: conversationTimeline.at(-1)?.id ?? null,
          itemCount: conversationTimeline.length
        }
      }
    }
    return () => flushTimelineReadingPosition(threadId)
  }, [conversationView, flushTimelineReadingPosition, snapshot.thread.id])

  useLayoutEffect(restoreTimelineLayout, [conversationView, filePreview?.paneVisible, restoreTimelineLayout])

  useLayoutEffect(() => {
    if (conversationView !== 'conversation') return
    const scroll = timelineScrollRef.current
    if (!scroll) return
    const threadId = snapshot.thread.id
    const nextMarker = {
      itemId: conversationTimeline.at(-1)?.id ?? null,
      itemCount: conversationTimeline.length
    }
    const previous = lastTimelineItem.current
    if (!previous || previous.threadId !== threadId) {
      lastTimelineItem.current = { threadId, ...nextMarker }
      return
    }
    if (!campTimelineContentChanged(previous, nextMarker)) return
    const position = timelineReadingPosition.current?.threadId === threadId
      ? timelineReadingPosition.current.position
      : null
    if (position?.followingLatest !== false) {
      scroll.scrollTop = scroll.scrollHeight
    }
    timelineReadingPosition.current = {
      threadId,
      position: {
        scrollTop: Math.max(0, scroll.scrollTop),
        followingLatest: position?.followingLatest !== false
          && campTimelineIsNearBottom(scroll.scrollTop, scroll.scrollHeight, scroll.clientHeight)
      }
    }
    timelineViewportGeometry.current = {
      threadId,
      geometry: {
        scrollTop: Math.max(0, scroll.scrollTop),
        scrollHeight: scroll.scrollHeight,
        clientHeight: scroll.clientHeight
      }
    }
    lastTimelineItem.current = { threadId, ...nextMarker }
  }, [conversationTimeline, conversationView, snapshot.thread.id])

  useLayoutEffect(() => {
    if (virtualTimelineEnabled || conversationView !== 'conversation' || typeof ResizeObserver === 'undefined') {
      return undefined
    }
    const scroll = timelineScrollRef.current
    const track = scroll?.querySelector<HTMLElement>('.timeline-track') ?? null
    if (!scroll || !track) return undefined
    const threadId = snapshot.thread.id
    const current = timelineReadingPosition.current
    if (current?.threadId !== threadId || current.position.followingLatest !== false) {
      const position = followLatestThreadTimeline(scroll)
      timelineReadingPosition.current = { threadId, position }
    }
    timelineViewportGeometry.current = {
      threadId,
      geometry: {
        scrollTop: Math.max(0, scroll.scrollTop),
        scrollHeight: scroll.scrollHeight,
        clientHeight: scroll.clientHeight
      }
    }
    let resizeFrame: number | null = null
    let settleFrame: number | null = null
    const observer = new ResizeObserver(() => {
      restoreTimelineLayout()
      if (resizeFrame !== null) window.cancelAnimationFrame(resizeFrame)
      if (settleFrame !== null) window.cancelAnimationFrame(settleFrame)
      resizeFrame = window.requestAnimationFrame(() => {
        resizeFrame = null
        settleFrame = window.requestAnimationFrame(() => {
          settleFrame = null
          const latest = timelineReadingPosition.current
          if (latest?.threadId !== threadId || latest.position.followingLatest !== false) {
            const position = followLatestThreadTimeline(scroll)
            timelineReadingPosition.current = { threadId, position }
          }
          timelineViewportGeometry.current = {
            threadId,
            geometry: {
              scrollTop: Math.max(0, scroll.scrollTop),
              scrollHeight: scroll.scrollHeight,
              clientHeight: scroll.clientHeight
            }
          }
        })
      })
    })
    observer.observe(scroll)
    observer.observe(track)
    return () => {
      observer.disconnect()
      if (resizeFrame !== null) window.cancelAnimationFrame(resizeFrame)
      if (settleFrame !== null) window.cancelAnimationFrame(settleFrame)
    }
  }, [conversationView, restoreTimelineLayout, snapshot.thread.id, virtualTimelineEnabled])

  useEffect(() => {
    if (!onVisibleNotificationSources) return undefined
    let frame: number | null = null
    const publish = (): void => {
      frame = null
      const timeline = timelineScrollRef.current
      const campForeground = !singleChatVisible
        && document.visibilityState === 'visible'
        && document.hasFocus()
      const canObserveConversation = campForeground
        && conversationView === 'conversation'
        && timeline !== null
        && !timeline.hidden
      const messageIds = new Set<string>()
      const campTurnIds = new Set<string>()
      const agentRunIds = new Set<string>()
      const terminalRunIds = new Set(snapshot.agentRuns
        .filter(run => ['succeeded', 'failed', 'cancelled'].includes(run.status)).map(run => run.id))
      const approvalIds = new Set<string>()
      if (canObserveConversation && timeline) {
        const viewport = timeline.getBoundingClientRect()
        for (const node of timeline.querySelectorAll<HTMLElement>('[data-message-id]')) {
          if (!node.getClientRects().length || !rectanglesOverlap(node.getBoundingClientRect(), viewport)) continue
          const messageId = node.dataset.messageId
          const threadTurnId = node.dataset.threadTurnId
          if (messageId) messageIds.add(messageId)
          if (threadTurnId && !node.classList.contains('user')) campTurnIds.add(threadTurnId)
        }
        for (const node of timeline.querySelectorAll<HTMLElement>('[data-presence-run][data-presence-state="failed"]')) {
          const runId = node.dataset.presenceRun
          if (runId && terminalRunIds.has(runId) && node.getClientRects().length
            && rectanglesOverlap(node.getBoundingClientRect(), viewport)) agentRunIds.add(runId)
        }
        const approvalNode = approvalDockRef.current?.querySelector<HTMLElement>(
          '[data-approval-id]'
        ) ?? null
        if (approvalNode && approvalNode.getClientRects().length > 0 && rectanglesOverlap(approvalNode.getBoundingClientRect(), {
          top: 0,
          right: window.innerWidth,
          bottom: window.innerHeight,
          left: 0
        })) {
          const approvalId = approvalNode.dataset.approvalId
          if (approvalId) approvalIds.add(approvalId)
        }
      }
      if (campForeground) {
        for (const node of executionDrawerPortal?.querySelectorAll<HTMLElement>(
          '.execution-drawer [data-agent-run-id]'
        ) ?? []) {
          const viewport = node.closest<HTMLElement>('.execution-drawer-body')
          if (!viewport || !node.getClientRects().length || viewport.hidden) continue
          if (!rectanglesOverlap(node.getBoundingClientRect(), viewport.getBoundingClientRect())) continue
          const agentRunId = node.dataset.agentRunId
          if (agentRunId && terminalRunIds.has(agentRunId)) agentRunIds.add(agentRunId)
        }
      }
      const sources: VisibleNotificationSources = {
        threadId: snapshot.thread.id,
        surfaceVisible: canObserveConversation || agentRunIds.size > 0,
        snapshotSequence: snapshot.throughGlobalSequence,
        messageIds: [...messageIds].sort(),
        campTurnIds: [...campTurnIds].sort(),
        agentRunIds: [...agentRunIds].sort(),
        approvalIds: [...approvalIds].sort()
      }
      const signature = JSON.stringify(sources)
      if (lastVisibleNotificationSources.current === signature) return
      lastVisibleNotificationSources.current = signature
      onVisibleNotificationSources(sources)
    }
    const schedule = (): void => {
      if (frame !== null) return
      frame = window.requestAnimationFrame(publish)
    }
    const timeline = timelineScrollRef.current
    const workspace = workspaceShellRef.current
    const resizeObserver = new ResizeObserver(schedule)
    const observeExecutionDrawer = (): void => {
      if (!executionDrawerPortal) return
      resizeObserver.observe(executionDrawerPortal)
      const drawer = executionDrawerPortal.querySelector<HTMLElement>('.execution-drawer')
      if (drawer) resizeObserver.observe(drawer)
    }
    const observer = new MutationObserver(() => {
      observeExecutionDrawer()
      schedule()
    })
    if (timeline) observer.observe(timeline, { subtree: true, childList: true, attributes: true })
    if (approvalDockRef.current) observer.observe(approvalDockRef.current, { subtree: true, childList: true, attributes: true })
    if (bottomExecutionDrawerHostRef.current) observer.observe(bottomExecutionDrawerHostRef.current, { subtree: true, childList: true, attributes: true })
    if (inspectorExecutionDrawerHostRef.current) observer.observe(inspectorExecutionDrawerHostRef.current, { subtree: true, childList: true, attributes: true })
    if (executionDrawerPortal) observer.observe(executionDrawerPortal, { subtree: true, childList: true, attributes: true })
    observeExecutionDrawer()
    schedule()
    timeline?.addEventListener('scroll', schedule, { passive: true })
    workspace?.addEventListener('scroll', schedule, {
      capture: true,
      passive: true
    })
    executionDrawerPortal?.addEventListener('scroll', schedule, {
      capture: true,
      passive: true
    })
    window.addEventListener('resize', schedule)
    window.addEventListener('focus', schedule)
    document.addEventListener('visibilitychange', schedule)
    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame)
      observer.disconnect()
      resizeObserver.disconnect()
      timeline?.removeEventListener('scroll', schedule)
      workspace?.removeEventListener('scroll', schedule, true)
      executionDrawerPortal?.removeEventListener('scroll', schedule, true)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('focus', schedule)
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [
    conversationView,
    executionDrawerAgentId,
    executionDrawerFocusedRunId,
    executionDrawerPortal,
    executionPlacement,
    executionPreviewHost,
    filePreview?.activeTab?.id,
    filePreview?.paneVisible,
    inspectorVisible,
    singleChatVisible,
    onVisibleNotificationSources,
    snapshot.approvals,
    snapshot.agentRuns,
    snapshot.thread.id,
    snapshot.messages,
    snapshot.throughGlobalSequence
  ])

  const submitMessage = async (): Promise<void> => {
    if (
      composerSendDisabled
      || composerAction.current
      || queuedEditRef.current
    ) return
    const threadId = snapshot.thread.id
    const composerHandle = composerHandleRef.current
    if (!composerHandle || composerHandle.hasPendingFileInsertion()) return
    const selectedProject = pendingConfig?.captureProject()
    followTimelineAfterUserSend(threadId)
    const finishAction = beginComposerAction()
    let succeeded = false
    setComposerSubmitting(true)
    let restoreEditorFocus = true
    let addedAgentIds: string[] = []
    let sendAttempted = false
    let sendAccepted = false
    composerHandle.setInteractionLocked(true)
    setComposerInviteMessage(null)
    try {
      composerHandle.adoptHistoryPreview()
      if (!await quoteNotes.flush()) { restoreEditorFocus = false; return }
      await attachmentPreparationQueue.current
      const flushed = await composerHandle.flush()
      const frozenDraft = flushed.draft ?? draftCoordinator.getCurrentDraft()
      if (!frozenDraft) throw new Error(uiAttribute('消息未发送。'))
      if (needsRecipientChoice(composerRecipients(frozenDraft.content))) return
      let pendingSnapshot: ThreadSnapshot | undefined
      if (pendingConfig && pendingSetup) {
        if (selectedProject && !await selectedProject()) { setProjectStoppedSend(true); return }
        try { pendingSnapshot = await pendingConfig.prepareSend(composerMemberMentionIds(frozenDraft.content)) }
        catch (error) { pendingSetup.onError(error); return }
      }
      const currentSnapshot = pendingSnapshot ?? activeSnapshotRef.current
      // A member can request leave while attachments or the editor flush.
      // Preserve the draft for repair instead of falling through to the lead.
      if (currentSnapshot.thread.id !== threadId
        || composerDraftNeedsContinuationRepair(frozenDraft, currentSnapshot.members, true)) return
      const routedDraft = materializeLocalContinuation(frozenDraft, currentSnapshot.members)
      // Flush can change recipients; keep the execution snapshot from this
      // submission so an ended target cannot turn into a successor's Steer.
      const submittedDeliveryPlans = deliveryPlans(
        pendingSnapshot ?? { ...currentSnapshot, agentRuns: snapshot.agentRuns }, routedDraft, deliveryMode
      )
      if (pendingSnapshot && submittedDeliveryPlans.some(plan => {
        const profile = activeProfilesRef.current.find(agent => agent.agentId === plan.agentId)
        return !profile || !isNewConversationAgentAvailable(profile)
      })) return
      const inviteTargets = composerInvitationTargets(
        composerMemberMentionIds(routedDraft.content),
        currentSnapshot.members,
        activeProfilesRef.current,
        !pendingSnapshot && (currentSnapshot.thread.activationState === 'pending' || Boolean(onAddMembers))
      )
      if (inviteTargets.unavailableAgentIds.length > 0) {
        throw new Error(uiAttribute('提及的队员当前不可接收，请调整后重试。'))
      }
      if (inviteTargets.inviteAgentIds.length > 0 && currentSnapshot.thread.activationState === 'active') {
        if (!onAddMembers) throw new Error(uiAttribute('当前无法邀请队员，请稍后重试。'))
        const outcome = await onAddMembers(inviteTargets.inviteAgentIds)
        addedAgentIds = outcome.addedAgentIds
        if (outcome.failures.length > 0) {
          const failed = outcome.failures.map(({ agentId, message }) =>
            `${profileById.get(agentId)?.displayName ?? agentId}${uiAttribute('：')}${message}`).join(uiAttribute('；'))
          const added = addedAgentIds.map((agentId) => profileById.get(agentId)?.displayName ?? agentId)
          setComposerInviteMessage(added.length > 0
            ? uiAttribute('已邀请 {0}；{1}。消息未发送，草稿已保留。', added.join(uiAttribute('、')), failed)
            : uiAttribute('{0}。消息未发送，草稿已保留。', failed))
          return
        }
      }
      sendAttempted = true
      const steerTargets = submittedDeliveryPlans.flatMap(plan => plan.route === 'steer' && plan.target ? [plan.target] : [])
      const submittedMode = oneOnOne && steerTargets.length === 0 ? 'start' : deliveryMode
      const sendReceipt = await onSend(routedDraft, submittedMode, steerTargets, displayedComposerImages, pendingSnapshot)
      if (!sendReceipt) {
        setComposerInviteMessage(uiAttribute('消息未被当前对话接受。'))
        return
      }
      sendAccepted = true
      if (currentSnapshot.thread.activationState === 'pending' && sendReceipt.threadMessageId) {
        prefilledDraftRef.current = null
        pendingDraftPersistence.current!.acknowledgeActivation(threadId)
      }
      if (mountedThreadId.current === threadId
        && !suppressExecutionAutoOpen
        && (sendReceipt.deliveryIds.length || sendReceipt.agentRunIds.length)) {
        setSubmittedExecutionRequests((current) => [...current, {
          ...sendReceipt,
          firstThreadSubmission: currentSnapshot.thread.activationState === 'pending'
            && !currentSnapshot.thread.missionId
        }])
      }
      try {
        const nextDraft = nextLocalThreadComposerDraftAfterSend({
          sent: routedDraft,
          threadMessageId: sendReceipt.threadMessageId,
          addressedAgentIds: sendReceipt.addressedAgentIds,
          members: activeSnapshotRef.current.members
        })
        // The accepted response can arrive before the Active projection. Clear the
        // persisted first input immediately so reopening cannot resurrect a sent draft.
        if (frozenDraft.attachments.some(attachment => attachment.generatedBy === 'long_text_paste')) {
          saveRequiredLocalThreadComposerDraft(nextDraft, client.composerStorage)
        } else {
          saveLocalThreadComposerDraft(nextDraft, client.composerStorage)
        }
        if (sendReceipt.threadMessageId && frozenDraft.attachments.length > 0) {
          await client.composerAttachments.discard?.(threadId, frozenDraft.attachments.map(({ id }) => id))
            .catch(() => undefined)
        }
        if (draftThreadId.current === threadId) {
          draftCoordinator.acceptAuthoritativeDraft(nextDraft)
          initializedComposerRoute.current = {
            revision: nextDraft.revision,
            publishedMessageSequence: Math.max(
              publishedMessageSequence,
              sendReceipt.publishedMessageSequence ?? 0
            )
          }
          composerHandle.replaceDocument(nextDraft.content, 'end')
          setComposerPersistenceError(null)
          setDraftLoadState({ state: 'ready' })
        }
      } catch (error) {
        if (draftThreadId.current === threadId) {
          restoreEditorFocus = false
          composerLockAwaitingDisabledCommitRef.current = true
          setDraftLoadState({
            state: 'error',
            error: error instanceof Error ? error : new Error(readErrorMessage(error))
          })
        }
        throw error
      }
      succeeded = true
    } catch (error) {
      if (!sendAccepted && addedAgentIds.length > 0 && sendAttempted) {
        const names = addedAgentIds.map((agentId) => profileById.get(agentId)?.displayName ?? agentId)
        setComposerInviteMessage(uiAttribute(
          '已邀请 {0}；消息发送结果未确认。请先查看会话，再决定是否重试。草稿已保留。',
          names.join('、')
        ))
      } else if (!sendAttempted) {
        setComposerInviteMessage(readErrorMessage(error, uiAttribute('邀请未完成，消息未发送。草稿已保留。')))
      }
      // onSend owns ordinary send failure presentation. A post-send Draft load
      // failure is represented by draftLoadState and recovered by explicit reload.
    } finally {
      if (!composerLockAwaitingDisabledCommitRef.current) {
        composerHandle.setInteractionLocked(false)
      }
      finishAction(succeeded)
      setComposerSubmitting(false)
      if (restoreEditorFocus) {
        window.requestAnimationFrame(() => composerHandleRef.current?.focus('end'))
      }
    }
  }

  const changeQueuedInput = async (item: OneOnOnePendingInputView, restore: boolean): Promise<void> => {
    if (queuedEditRef.current || composerAction.current) return
    const threadId = snapshot.thread.id
    const editor = composerHandleRef.current
    if (!editor) return
    queuedEditRef.current = true
    setQueuedEditBusy(true)
    editor.setInteractionLocked(true)
    try {
      const draft = restore ? (await editor.flush()).draft ?? draftCoordinator.getCurrentDraft() : null
      if (restore && (!draft || !localThreadComposerDraftIsEmpty(draft))) return
      const result = await client.request<StoredCommandResult>('singleChat.pendingInputs.edit', {
        commandId: newCommandId(),
        command: { threadId, pendingInputId: item.id, expectedRevision: item.revision, action: { type: 'delete' } }
      })
      if (result.status === 'rejected') throw new Error(uiAttribute('队列已更新，请重新读取。'))
      if (draft) {
        const restored: ThreadComposerDraftView = {
          ...draft,
          revision: draft.revision + 1,
          body: item.body,
          content: item.content,
          quotes: item.quotes,
          attachments: item.attachments.length > 0 && client.composerAttachments.restore
            ? await client.composerAttachments.restore(threadId, item.attachments).catch(() => item.attachments)
            : item.attachments,
          replyIntent: item.replyToThreadMessageId ? {
            replyToThreadMessageId: item.replyToThreadMessageId, targetState: 'available' as const,
            author: null, excerpt: null, recipientSelectionRequired: false
          } : null,
          updatedAt: new Date().toISOString()
        }
        if (mountedThreadId.current === threadId) {
          draftCoordinator.acceptAuthoritativeDraft(restored)
          editor.replaceDocument(restored.content, 'end')
          editor.focus('end')
        }
      } else if (item.attachments.length > 0) {
        await client.composerAttachments.discard?.(threadId, item.attachments.map(({ id }) => id)).catch(() => undefined)
      }
      await onMessageMutation?.(threadId)
    } catch (error) {
      const failure = reportOperationFailure('thread.queue.edit', error)
      notifyError(failure.message)
    } finally {
      editor.setInteractionLocked(false)
      queuedEditRef.current = false
      setQueuedEditBusy(false)
    }
  }

  const submit = (event: FormEvent): void => {
    event.preventDefault()
    void submitMessage()
  }

  const quoteEditor = useQuoteEditor({
    notes: quoteNotes,
    client,
    onFocus: () => composerHandleRef.current?.focus('end'),
    onSend: mobile || composerInteractionDisabled || composerSendDisabled ? undefined : submitMessage
  })

  const prepareFiles = async (
    inputs: AttachmentPreparationInput[],
    pastedText?: { text: string; editor: StructuredMentionComposerHandle; epoch: number }
  ): Promise<void> => {
    if (
      draftLoadState.state !== 'ready'
      || composerAction.current
    ) return
    const threadId = snapshot.thread.id
    const pending = inputs.map(({ file, kindHint }, index) => ({
      id: newCommandId(),
      kind: kindHint,
      file: file.name
        ? file
        : new File([file], `粘贴图片-${Date.now()}-${index + 1}.png`, { type: file.type })
    }))
    for (const item of pending) preparingAttachmentNames.current.set(item.id, item.file.name)
    setPreparingAttachments((current) => [
      ...current,
      ...pending.map(({ id, file, kind }) => ({ id, name: file.name, kind }))
    ])
    const recoverPastedText = (): boolean => {
      if (!pastedText || draftThreadId.current !== threadId
        || draftCoordinator.getEpoch() !== pastedText.epoch) return false
      pastedTextRecoveryThread.current = threadId
      pastedText.editor.appendText(pastedText.text)
      setPasteMessage(uiAttribute('未能创建附件，原文已追加到输入框末尾'))
      // A recovered paste must not leave an error card blocking the send button.
      setFailedAttachments((current) => current.filter(({ id }) => !pending.some(item => item.id === id)))
      return true
    }
    const selectedProject = pendingConfig?.captureProject()
    const preparePending = async (): Promise<void> => {
      const projectFailure = new Error(uiAttribute('项目切换失败，附件未添加。'))
      try {
        await (pastedText?.editor ?? composerHandleRef.current)?.flush()
        if (selectedProject && !await selectedProject()) throw projectFailure
      } catch (error) {
        if (!recoverPastedText() && draftThreadId.current === threadId) {
          setFailedAttachments((current) => [
            ...current,
            ...pending.map((item) => ({
              id: item.id,
              name: item.file.name,
              kind: item.kind,
              error: error === projectFailure ? projectFailure.message : attachmentErrorMessage(error)
            }))
          ])
        }
        setPreparingAttachments((current) => current.filter(
          ({ id }) => !pending.some((item) => item.id === id)
        ))
        for (const item of pending) preparingAttachmentNames.current.delete(item.id)
        return
      }
      for (const item of pending) {
        let accepted = false
        let preparedAttachmentId: string | null = null
        try {
          if (pastedText && (draftThreadId.current !== threadId || draftCoordinator.getEpoch() !== pastedText.epoch)) continue
          if (pastedText && (draftCoordinator.getCurrentDraft()?.attachments.length ?? 0) >= MAX_LOCAL_COMPOSER_ATTACHMENTS) {
            throw new Error('Composer attachment limit reached')
          }
          await draftCoordinator.addSourceAttachment(item.file, pastedText ? {
            pastedText: true,
            onAccepted: () => { accepted = true },
            onPrepared: attachment => { preparedAttachmentId = attachment.id }
          } : undefined)
        } catch (error) {
          if (pastedText && accepted && draftThreadId.current === threadId) {
            setComposerPersistenceError(error instanceof Error ? error : new Error(readErrorMessage(error)))
          } else if (recoverPastedText()) {
            // Restore content first. Cleanup is secondary and never turns an
            // otherwise usable editor into a failed draft.
            if (preparedAttachmentId) {
              await client.composerAttachments.removePastedText?.(threadId, preparedAttachmentId)
                .catch(() => {
                  if (draftThreadId.current === threadId) {
                    setPasteMessage(uiAttribute('原文已回填，生成文件清理失败。'))
                  }
                })
            }
          } else if (draftThreadId.current === threadId) {
            setFailedAttachments((current) => [
              ...current,
              {
                id: item.id,
                name: item.file.name,
                kind: item.kind,
                error: client.attachments.kind === 'download' ? readErrorMessage(error) : attachmentErrorMessage(error)
              }
            ])
          }
        } finally {
          preparingAttachmentNames.current.delete(item.id)
          setPreparingAttachments((current) => current.filter(({ id }) => id !== item.id))
        }
      }
    }
    attachmentPreparationQueue.current = attachmentPreparationQueue.current.then(
      preparePending,
      preparePending
    )
    await attachmentPreparationQueue.current
  }

  const pasteLongText = (text: string): boolean => {
    const editor = composerHandleRef.current
    if (!editor || !client.composerAttachments.preparePastedText
      || draftLoadState.state !== 'ready' || composerAction.current) return false
    let file: File
    try {
      const names = [
        ...(draftCoordinator.getCurrentDraft()?.attachments.map(item => item.displayName) ?? []),
        ...preparingAttachmentNames.current.values()
      ]
      file = new File([text], pastedTextFileName(names, index => uiAttribute('粘贴内容-{0}.txt', index)), { type: 'text/plain;charset=utf-8' })
    } catch {
      // Still inside paste: the ordinary text branch can insert the original.
      return false
    }
    void prepareFiles([{ file, kindHint: 'file' }], { text, editor, epoch: draftCoordinator.getEpoch() })
    return true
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

  const attachmentDropBlocked = attachmentDropIsBlocked({
    executionDrawerPresent: Boolean(executionDrawerProcess),
    mentionPopoverPresent: Boolean(mentionPopover)
  }) || composerInteractionDisabled

  const enterAttachmentDropSurface = (event: ReactDragEvent<HTMLElement>): void => {
    const kind = attachmentDragKind(event.dataTransfer)
    if (!kind || attachmentDropBlocked) {
      if (kind) event.dataTransfer.dropEffect = 'none'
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
    const inputs = droppedAttachmentInputs(event.dataTransfer)
    clearAttachmentDragState()
    if (inputs.length === 0) return
    void prepareFiles(inputs)
  }

  useEffect(() => {
    if (attachmentDropBlocked) clearAttachmentDragState()
  }, [attachmentDropBlocked])

  useEffect(() => () => {
    if (dragLeaveTimer.current !== null) window.clearTimeout(dragLeaveTimer.current)
    if (dragActivityTimer.current !== null) window.clearTimeout(dragActivityTimer.current)
  }, [])

  const removePreparedAttachment = async (attachmentId: string): Promise<void> => {
    if (
      composerInteractionDisabled
      || composerAction.current
    ) return
    const threadId = snapshot.thread.id
    const pastedText = draftCoordinator.getCurrentDraft()?.attachments.some(
      attachment => attachment.id === attachmentId && attachment.generatedBy === 'long_text_paste'
    ) ?? false
    let removedFromSavedDraft = false
    try {
      await composerHandleRef.current?.flush()
      await draftCoordinator.removeSourceAttachment(attachmentId, pastedText, () => { removedFromSavedDraft = true })
    } catch (error) {
      setComposerPersistenceError(error instanceof Error ? error : new Error(readErrorMessage(error)))
      if (!removedFromSavedDraft) return
    }
    if (pastedText) {
      try {
        await client.composerAttachments.removePastedText?.(threadId, attachmentId)
      } catch {
        if (draftThreadId.current === threadId) setPasteMessage(uiAttribute('附件已移除，生成文件清理失败。'))
      }
    }
  }

  const copyMessage = (
    id: string,
    body: string,
    content: StructuredThreadMessageContent | null
  ): void => {
    const structuredClipboard = createStructuredMessageClipboardData(content, messageMentionNames, currentUserName)
    void writeClipboardText(
      structuredClipboard?.text ?? body,
      structuredClipboard?.html
    ).then((copied) => {
      if (!copied) return
      setCopiedMessageId(id)
      window.setTimeout(() => {
        setCopiedMessageId((current) => current === id ? null : current)
      }, 1_600)
    })
  }

  const openMessageRemoval = (message: ThreadMessageView, kind: 'withdraw' | 'delete'): void => {
    setWithdrawalError(null)
    setMessageRemoval({ message, kind, commandId: newCommandId() })
  }

  const stoppingMemberNames = deletionTargetId === null ? [] : activeRunAgentIdsForInput(snapshot.agentRuns, deletionTargetId)
    .map(id => memberById.get(id)?.displayName ?? id)
  const liveDeleteMessageDescription = stoppingMemberNames.length === 0
    ? uiAttribute('这条消息将被永久删除。')
    : uiAttribute('删除后，{0}会停止处理这条消息。', stoppingMemberNames.join(uiAttribute('、')))
  const deleteMessageDescription = useClosingSnapshot(removalOpen && withdrawingMessageId === null, liveDeleteMessageDescription)

  const messageMutationCommitted = async (): Promise<void> => {
    try { await onMessageMutation?.(snapshot.thread.id) }
    catch { notifyError(uiAttribute('消息已更新，刷新失败。')) }
  }

  const confirmMessageRemoval = async (): Promise<void> => {
    if (!messageRemoval || withdrawingMessageId) return
    const { message, kind, commandId } = messageRemoval
    const threadId = snapshot.thread.id
    setWithdrawingMessageId(message.id)
    setWithdrawalError(null)
    try {
      if (kind === 'withdraw') {
        await onWithdrawMessage?.(message)
      } else {
        const result = await client.request<StoredCommandResult>('thread.messages.delete', {
          commandId, command: { threadId, messageId: message.id }
        })
        if (result.status === 'rejected') {
          setMessageRemoval(current => current?.commandId === commandId
            ? { ...current, commandId: newCommandId() } : current)
          throw new Error(uiAttribute('删除失败，请重试。'))
        }
        reeditStore?.deleteMessage(threadId, message.id)
        await messageMutationCommitted()
      }
      setMessageRemoval(current => current?.commandId === commandId ? null : current)
    } catch (error) {
      if (error instanceof WithdrawalRejectedError) {
        // The dialog's premise no longer holds (claimed, already withdrawn or changed): close it and say why.
        setMessageRemoval(current => current?.commandId === commandId ? null : current)
        if (error.code === 'message.withdrawn') onNotify(error.message)
        else notifyError(error.message)
        return
      }
      setWithdrawalError(readErrorMessage(error, kind === 'delete'
        ? uiAttribute('删除失败，请重试。') : uiAttribute('撤回失败，请重试。')))
    } finally {
      setWithdrawingMessageId(null)
    }
  }

  const chooseStarterPrompt = (prompt: string, announceDraft = false): void => {
    if (composerInteractionDisabled || composerDraft?.threadId !== snapshot.thread.id) return
    composerHandleRef.current?.setDocument(composerDocumentFromText(prompt), 'end')
    if (announceDraft) setStarterNotice(uiAttribute('内容已填入，可编辑后发送。'))
  }

  const restoreWithdrawnText = (messageId: string): void => {
    const document = reeditStore?.readReady(snapshot.thread.id, messageId)
    if (!document) {
      const message = uiAttribute('重新编辑已过期，当前草稿已保留。')
      if (reeditMessageId) setReeditError(message)
      else onNotify(message)
      return
    }
    if (composerInteractionDisabled || busy || composerDraft?.threadId !== snapshot.thread.id) return
    const handle = composerHandleRef.current
    if (!handle) return
    handle.adoptHistoryPreview()
    handle.setDocument(prepareRecalledContent(document), 'end')
    setReeditMessageId(null)
    setReeditError(null)
    requestAnimationFrame(() => { if (draftThreadId.current === snapshot.thread.id) handle.focus('end') })
  }
  const requestReedit = (messageId: string): void => {
    if (composerInteractionDisabled || busy) return
    if (!reeditStore?.readReady(snapshot.thread.id, messageId)) { restoreWithdrawnText(messageId); return }
    const visible = composerHandleRef.current?.getDocument()
    const original = draftCoordinator.getCurrentDraft()
    const hasText = (document: ComposerDocument | undefined): boolean => Boolean(document?.segments.some(segment =>
      segment.kind === 'atom' || segment.text.length > 0))
    if (hasText(visible) || hasText(original?.content) || original?.attachments.length || original?.quotes.length
      || original?.replyIntent || preparingAttachments.length || failedAttachments.length) {
      setReeditError(null)
      setReeditMessageId(messageId)
    } else restoreWithdrawnText(messageId)
  }

  const selectInspectorTab = (tab: ThreadInspectorTab): void => {
    if (controlledInspectorTab === undefined) setLocalInspectorTab(tab)
    onInspectorTabChange?.(tab)
  }

  const rememberExecutionReadingPosition = (): ExecutionConsoleReadingPosition | null => {
    const position = captureExecutionConsoleReadingPosition(
      executionDrawerPortal?.querySelector<HTMLElement>('.execution-drawer') ?? null,
      executionReadingPosition.current
    )
    executionReadingPosition.current = position
    return position
  }

  const restoreExecutionReadingPositionAfterLayout = (
    position: ExecutionConsoleReadingPosition | null
  ): void => {
    if (!position || !executionDrawerPortal) return
    cancelExecutionReadingRestore.current?.()
    cancelExecutionReadingRestore.current = scheduleExecutionConsoleReadingRestore(
      executionDrawerPortal, position
    )
  }

  const captureExecutionPlacementMenuReadingPosition = (): void => {
    const position = executionReadingPosition.current
      ?? captureExecutionConsoleReadingPosition(
        executionDrawerPortal?.querySelector<HTMLElement>('.execution-drawer') ?? null
      )
    executionPlacementMenuReadingPosition.current = position
    executionReadingPosition.current = position
  }

  const trackExecutionPlacementMenu = (open: boolean): void => {
    if (open && executionPlacementMenuReadingPosition.current === null) {
      captureExecutionPlacementMenuReadingPosition()
    }
  }

  const selectInspectorSurfaceTab = (tab: ThreadInspectorSurfaceTab): void => {
    if (tab === 'tasks' && !tasksEnabled) return
    if (tab === 'execution') {
      setExecutionInspectorActive(true)
      restoreExecutionReadingPositionAfterLayout(executionReadingPosition.current)
      return
    }
    if (executionPlacement === 'inspector' && executionInspectorActive) {
      rememberExecutionReadingPosition()
      executionDrawerPortal
        ?.querySelector<HTMLElement>('.execution-drawer-body')
        ?.removeAttribute('data-execution-reading-intent')
    }
    setExecutionInspectorActive(false)
    selectInspectorTab(tab)
  }

  const closeMobileSecondaryPanel = (): void => {
    onCloseSingleChat()
    if (mobilePrimaryView.current === 'execution') {
      selectInspectorSurfaceTab('execution')
      onOpenInspector?.(inspectorTab)
    } else {
      onCloseInspector()
    }
    detailEntryHost?.querySelector<HTMLButtonElement>('.mobile-camp-more')?.focus({ preventScroll: true })
  }

  const openInspector = (tab: ThreadInspectorTab): void => {
    if (tab === 'tasks' && !tasksEnabled) return
    setExecutionInspectorActive(false)
    selectInspectorTab(tab)
    onOpenInspector?.(tab)
  }

  const recipientRecoveryAction = (!hasAvailableRecipient || leadUnavailable) && (
    <button
      type="button"
      className="composer-recipient-recovery"
      disabled={composerInteractionDisabled || busy}
      onClick={() => {
        if (hasCurrentMembers) {
          if (onOpenMembers) onOpenMembers()
          else openInspector('members')
        } else {
          if (snapshot.thread.activationState === 'pending') {
            composerHandleRef.current?.startMention()
            return
          }
          openInspector('members')
          setMemberInvitationThreadId(snapshot.thread.id)
        }
      }}
    >{hasCurrentMembers ? uiAttribute('管理队员') : uiAttribute('邀请队员')}</button>
  )

  const focusPlacementButton = (placement: ExecutionConsolePlacement): void => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        const target = placement === 'right'
          ? rightPlacementButtonRef.current
          : placement === 'inspector'
            ? inspectorPlacementButtonRef.current
            : bottomPlacementButtonRef.current
        target?.focus({ preventScroll: true })
      })
    })
  }

  const moveExecution = async (target: ExecutionConsolePlacement): Promise<void> => {
    if (!executionPlacementChangeShouldStart(
      executionPlacement,
      target,
      executionPlacementRequest.current
    )) return
    executionPlacementRequest.current = true
    setExecutionPlacementPending(true)
    setExecutionPlacementError(null)
    const readingPosition = executionPlacementMenuReadingPosition.current
      ?? executionReadingPosition.current
      ?? captureExecutionConsoleReadingPosition(
        executionDrawerPortal?.querySelector<HTMLElement>('.execution-drawer') ?? null,
        executionReadingPosition.current
      )
    executionPlacementMenuReadingPosition.current = null
    try {
      const confirmedPlacement = await onExecutionPlacementChange(target)
      if (!executionPlacementMounted.current) return
      if (confirmedPlacement && confirmedPlacement !== target) {
        throw new Error(uiAttribute('保存后的执行台位置与请求不一致'))
      }
      executionReadingPosition.current = readingPosition
      pendingExecutionReadingPosition.current = readingPosition
      if (target === 'inspector') {
        const executionTab = filePreview?.tabs.find((tab) => tab.kind === 'execution')
        if (executionTab) filePreview?.close(executionTab.id)
        setExecutionInspectorActive(true)
        onOpenInspector?.(inspectorTab)
      } else if (target === 'right') {
        setExecutionInspectorActive(false)
        onCloseInspector()
        filePreview?.openExecution()
      } else {
        const executionTab = filePreview?.tabs.find((tab) => tab.kind === 'execution')
        if (executionTab) filePreview?.close(executionTab.id)
        setExecutionInspectorActive(false)
        onCloseInspector()
      }
      focusPlacementButton(target)
    } catch (nextError) {
      if (!executionPlacementMounted.current) return
      setExecutionPlacementError({
        message: executionPlacementSaveFailureMessage(executionPlacement),
        detail: readErrorMessage(nextError, null),
        target
      })
    } finally {
      executionPlacementRequest.current = false
      if (executionPlacementMounted.current) setExecutionPlacementPending(false)
    }
  }

  const loadEarlierMessages = async (): Promise<void> => {
    if (
      !onLoadEarlierMessages
      || !messageHistory?.hasEarlier
      || earlierMessageLoadInFlightRef.current
    ) return
    const timeline = timelineScrollRef.current
    if (!timeline) return
    timelineVirtualRef.current?.rememberAnchor()
    const threadId = snapshot.thread.id
    const readingAnchor = captureTimelineReadingAnchor(timeline)
    const previousScrollHeight = timeline.scrollHeight
    const previousScrollTop = timeline.scrollTop
    earlierMessageLoadInFlightRef.current = true
    setEarlierMessageStatus('loading')
    try {
      await onLoadEarlierMessages()
      await new Promise<void>((resolve) => {
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => resolve())
        })
      })

      if (
        timelineScrollRef.current === timeline
        && mountedThreadId.current === threadId
        && !timeline.hidden
        && !conversationFindOpenRef.current
      ) {
        if (timelineVirtualRef.current?.virtual && readingAnchor.message) {
          await timelineVirtualRef.current.ensureMounted(readingAnchor.message.messageId)
          if (timelineScrollRef.current !== timeline || mountedThreadId.current !== threadId) return
        }
        if (readingAnchor.source || readingAnchor.message) {
          restoreTimelineReadingAnchor(timeline, readingAnchor)
        } else if (timelineVirtualRef.current?.virtual) {
          timelineVirtualRef.current.restoreAnchor()
        } else {
          timeline.scrollTop = previousScrollTop + timeline.scrollHeight - previousScrollHeight
        }
        recordTimelineReadingPosition(threadId, timeline)
      }
      setEarlierMessageStatus('idle')
    } catch {
      setEarlierMessageStatus(mountedThreadId.current === threadId ? 'error' : 'idle')
    } finally {
      earlierMessageLoadInFlightRef.current = false
    }
  }

  const historyLoader = !conversationFind.open && messageHistory?.hasEarlier && (
                <div ref={historyLoaderRef} key="normal-history-loader"
                  className={`camp-history-loader is-${earlierMessageStatus}`}
                  role={earlierMessageStatus === 'error' ? 'alert' : 'status'}
                  aria-live={earlierMessageStatus === 'error' ? 'assertive' : 'polite'}
                  aria-atomic="true"
                >
                  {earlierMessageStatus === 'error' ? (
                    <>
                      <span className="camp-history-error-message"><UiText zh={"较早消息暂时没有加载"} /></span>
                      <span className="camp-history-separator" aria-hidden="true">·</span>
                      <button
                        className="camp-history-text-button"
                        type="button"
                        onClick={() => void loadEarlierMessages()}
                      ><UiText zh={"重试"} /></button>
                    </>
                  ) : (
                    <button
                      className="camp-history-text-button"
                      type="button"
                      disabled={earlierMessageStatus === 'loading'}
                      onClick={() => void loadEarlierMessages()}
                    >
                      {earlierMessageStatus === 'loading' ? (
                        <>
                          <span className="camp-history-spinner" aria-hidden="true" />
                          <span><UiText zh={"正在加载更早消息…"} /></span>
                        </>
                      ) : (
                        <>
                          <span aria-hidden="true">↑</span>
                          <span><UiText zh={"加载更早消息"} /></span>
                        </>
                      )}
                    </button>
                  )}
                  <span className="camp-history-separator" aria-hidden="true">·</span>
                  <span className="camp-history-count"><UiText zh={"已显示 "} />{messageHistory.loadedCount} / {messageHistory.totalCount}<UiText zh={" 条"} /></span>
                </div>
              )

  const maybeLoadEarlierFromUserInput = (): void => {
    const timeline = timelineScrollRef.current
    if (
      !timeline
      || conversationView !== 'conversation'
      || conversationFindOpenRef.current
      || earlierMessageStatus !== 'idle'
      || !messageHistory?.hasEarlier
      || !historyLoaderRef.current
      || Math.abs(historyLoaderRef.current.getBoundingClientRect().bottom
        - timeline.getBoundingClientRect().top) > CAMP_HISTORY_AUTOLOAD_THRESHOLD_PX
    ) return

    void loadEarlierMessages()
  }

  const checkHistoryAfterUserInput = (): void => {
    window.requestAnimationFrame(maybeLoadEarlierFromUserInput)
  }

  const openExecutionProcess = (
    agentId: string,
    trigger: HTMLButtonElement | null = null,
    options: { runId?: string | null; moveDomFocus?: boolean; reveal?: boolean; entryInteraction?: boolean; loadedRun?: AgentRunView } = {}
  ): void => {
    const process = executionProcessByAgentId.get(agentId)
    if (!process && !options.loadedRun) return
    if (options.loadedRun) setHistoricalRun(options.loadedRun)
    if (options.entryInteraction !== false) executionEntryInteractionThreadId.current = snapshot.thread.id
    if (executionPlacement === 'inspector' && options.reveal !== false) {
      setExecutionInspectorActive(true)
      onOpenInspector?.(inspectorTab)
    } else if (executionPlacement === 'right' && options.reveal !== false) {
      filePreview?.openExecution()
    }
    const requestedRun = options.runId
      ? process?.runs.find((run) => run.id === options.runId) ?? null
      : null
    const focusedRunId = options.loadedRun?.id ?? requestedRun?.id ?? preferredAgentProcessRun(process?.runs ?? [])?.id ?? null
    if (trigger) {
      executionDrawerTriggerRef.current = trigger
      executionDrawerReturnAgentIdRef.current = agentId
    } else if (options.moveDomFocus === false) {
      executionDrawerTriggerRef.current = null
      executionDrawerReturnAgentIdRef.current = null
    }
    setExecutionShortcutCollapsed(false)
    selectExecutionTab(agentId)
    setExecutionDrawerFocusedRunId(focusedRunId)
    setExecutionDrawerFocusRequest((request) => ({
      sequence: request.sequence + 1,
      moveDomFocus: options.moveDomFocus ?? true
    }))
  }

  const openReplyRun = async (message: ThreadMessageView, trigger: HTMLButtonElement): Promise<void> => {
    const summary = message.replyRun
    if (!summary) return
    try {
      const run = snapshot.agentRuns.find(item => item.id === summary.id) ?? await onLoadHistoricalRun?.(summary.id)
      if (run && trigger.isConnected) openExecutionProcess(run.agentId, trigger, { runId: run.id, loadedRun: run })
    } catch (error) {
      notifyError(reportOperationFailure('thread.open', error).message)
    }
  }

  const openExecutionOverview = (
    trigger: HTMLButtonElement | null = null,
    moveDomFocus = true
  ): void => {
    executionEntryInteractionThreadId.current = snapshot.thread.id
    if (executionPlacement === 'inspector') {
      setExecutionInspectorActive(true)
      onOpenInspector?.(inspectorTab)
    } else if (executionPlacement === 'right') {
      filePreview?.openExecution()
    }
    if (trigger) executionDrawerTriggerRef.current = trigger
    setExecutionShortcutCollapsed(false)
    executionDrawerReturnAgentIdRef.current = EXECUTION_OVERVIEW_SCOPE
    selectExecutionTab(EXECUTION_OVERVIEW_SCOPE)
    setExecutionDrawerFocusedRunId(null)
    setExecutionDrawerFocusRequest((request) => ({
      sequence: request.sequence + 1,
      moveDomFocus
    }))
  }

  const openPreferredExecutionTab = (moveDomFocus = true, trigger: HTMLButtonElement | null = null): void => {
    const agentId = restoredExecutionTab(snapshot.thread.id, executionProcessByAgentId.keys())
    if (agentId === EXECUTION_OVERVIEW_SCOPE) openExecutionOverview(trigger, moveDomFocus)
    else openExecutionProcess(agentId, trigger, { moveDomFocus })
  }

  const closeExecutionProcess = (): void => {
    executionEntryInteractionThreadId.current = snapshot.thread.id
    executionSelectionClosed.current = true
    selectExecutionTab(null)
    setExecutionDrawerFocusedRunId(null)
  }

  useEffect(() => {
    const submittedExecutionRequest = submittedExecutionRequests[0]
    if (!submittedExecutionRequest) return
    const consumeRequest = (): void => { setSubmittedExecutionRequests((current) => current.slice(1)) }
    // Consume even before the Run arrives so leaving the preview cannot replay
    // an automatic navigation that was declined while the user was reading.
    if (suppressExecutionAutoOpen || rightPreviewBlocksExecutionAutoOpen) { consumeRequest(); return }
    if (taskCreationBlocksSubmittedRunAutoFocus(
      taskCreationActive,
      inspectorVisible,
      inspectorSurfaceTab
    )) {
      consumeRequest()
      return
    }
    const targetRun = firstSubmittedAgentRun(submittedExecutionRequest, snapshot.agentRuns)
    if (!targetRun) return
    consumeRequest()
    if (!executionShortcutCollapsed && executionConsoleIsVisible(
      executionPlacement,
      inspectorVisible,
      inspectorSurfaceTab,
      Boolean(
        filePreview?.paneVisible
        && filePreview.activeTab?.kind === 'execution'
      )
    ) && isViewingNonTerminalAgentRun(
      executionDrawerAgentId,
      executionDrawerFocusedRunId,
      snapshot.agentRuns
    )) return
    if (submittedExecutionRequest.firstThreadSubmission && !mobile && executionPlacement === 'right'
      && filePreview && !filePreview.paneVisible && filePreview.tabs.length === 0) {
      initializePreviewMinimumWidth?.()
    }
    openExecutionProcess(targetRun.agentId, null, {
      runId: targetRun.id,
      moveDomFocus: false,
      reveal: !mobile,
      entryInteraction: false
    })
  }, [
    executionDrawerAgentId,
    executionDrawerFocusedRunId,
    executionShortcutCollapsed,
    executionPlacement,
    inspectorSurfaceTab,
    inspectorVisible,
    filePreview,
    snapshot.agentRuns,
    submittedExecutionRequests,
    initializePreviewMinimumWidth,
    mobile,
    taskCreationActive,
    suppressExecutionAutoOpen,
    rightPreviewBlocksExecutionAutoOpen
  ])

  const conversationFindTotal = conversationFind.snapshot?.totalMatchCount ?? 0
  const conversationFindSelectedIndex = conversationFind.snapshot?.selectedMatchIndex ?? null
  const conversationFindBusy = conversationFind.status === 'searching'
    || conversationFind.status === 'loading_target'
  const conversationFindCountLabel = conversationFind.snapshot
    && conversationFindSelectedIndex !== null
    ? `${conversationFindSelectedIndex + 1} / ${conversationFindTotal}`
    : conversationFind.status === 'ready' && conversationFind.query.trim()
      ? uiAttribute('无匹配')
      : conversationFind.status === 'error'
        ? uiAttribute('搜索失败')
        : conversationFind.query.trim()
          ? uiAttribute('正在查找')
          : uiAttribute('输入关键词')
  const conversationFindAnnouncement = conversationFind.error
    ?? (conversationFindBusy
      ? uiAttribute('正在查找当前会话')
      : conversationFind.snapshot && conversationFindSelectedIndex !== null
        ? uiAttribute("第 {0} 项，共 {1} 项", String(conversationFindSelectedIndex + 1), String(conversationFindTotal))
        : conversationFind.status === 'ready' && conversationFind.query.trim()
          ? uiAttribute('当前会话中没有匹配项')
          : '')
  const conversationFindNavigationDisabled = conversationFindBusy
    || conversationFindTotal <= 0

  const leadingRecipientAgentIdFor = (message: ThreadMessageView): string | null =>
    oneOnOne ? null : defaultRecipientMentionAgentId(message)

  // A default recipient alone must not create a bubble for a quote-only message.
  const hasPublicMessageBody = (message: ThreadMessageView): boolean =>
    message.body.trim().length > 0 || (!message.quotes?.length && leadingRecipientAgentIdFor(message) !== null)

  // Share message semantics with the timeline; only the reader's outer layout differs.
  const renderPublicMessageBody = (message: ThreadMessageView, context: 'timeline' | 'reply' | 'export', forceExpanded = false): JSX.Element => {
    const onFileReference: FileReferenceActivation = (rawReference, source, target) => {
      if (!filePreview) return
      if (context === 'reply') closeReplyDetails()
      else captureFilePreviewAnchor(source)
      void filePreview.open({ kind: 'message_reference', threadId: snapshot.thread.id,
        messageId: message.id, rawReference }, target).then(outcome => {
        if (outcome.kind === 'error') notifyError(outcome.error.message)
      })
    }
    if (message.authorType === 'agent' && !message.content?.some(segment => segment.kind === 'current_user_mention')) {
      return <AgentMessageMarkdownBody body={message.body} content={message.content} members={snapshot.members}
        pendingMemberProfiles={pendingMemberProfiles} onActivateMemberMention={openMemberProfilePopover}
        onFileReference={onFileReference} />
    }
    return <TruncatedStructuredMessageBody body={message.body} content={message.content} members={snapshot.members}
      pendingMemberProfiles={pendingMemberProfiles} leadingRecipientAgentId={context === 'export' ? null : leadingRecipientAgentIdFor(message)}
      edited={context !== 'export' && (message.contentRevision ?? 1) > 1}
      truncate={context === 'timeline' && (message.authorType === 'user' || message.authorType === 'external_principal')}
      forceExpanded={forceExpanded} renderLeadingCurrentUserMarkdown={message.authorType === 'agent'}
      onActivateCurrentUserMention={openCurrentUserProfilePopover} onActivateMemberMention={openMemberProfilePopover}
      onActivateAllMembersMention={(trigger, focusPanel) => openAllMembersMentionPopover('history', message.addressedAgentIds, trigger, focusPanel)}
      onActivateSkillMention={openSkillPreview} onFileReference={onFileReference} />
  }

  const startMessageEdit = (messageId: string): void => {
    if (editingMessageId === messageId) return
    const bubble = timelineScrollRef.current?.querySelector<HTMLElement>(
      `[data-message-id="${CSS.escape(messageId)}"] .message-bubble[data-message-quote-body]`
    )
    let contentWidth: number | undefined
    if (bubble) {
      const styles = getComputedStyle(bubble)
      contentWidth = bubble.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight)
    }
    setMessageEdit({ id: messageId, contentWidth })
  }

  const closeMessageEditorAfterSave = async (messageId: string): Promise<void> => {
    const close = (): void => setMessageEdit(current => current?.id === messageId ? null : current)
    const root = document.documentElement
    if (typeof document.startViewTransition !== 'function' || prefersReducedMotion()
      || root.classList.contains('message-edit-transition')) {
      close()
      return
    }

    const row = () => timelineScrollRef.current?.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(messageId)}"]`)
    const before = row()?.querySelector<HTMLElement>('.message-surface > .message-bubble:has(> .revision-editor)')
    if (!before) {
      close()
      return
    }

    before.style.viewTransitionName = 'message-edit-out'
    root.classList.add('message-edit-transition')
    let after: HTMLElement | null | undefined
    const transition = document.startViewTransition(() => {
      flushSync(close)
      after = row()?.querySelector<HTMLElement>('.message-surface > .message-bubble[data-message-quote-body]')
      if (after) after.style.viewTransitionName = 'message-edit-in'
    })
    const clearNames = (): void => {
      root.classList.remove('message-edit-transition')
      before.style.removeProperty('view-transition-name')
      after?.style.removeProperty('view-transition-name')
    }
    void transition.ready.catch(() => undefined)
    void transition.finished.then(clearNames, clearNames)
    // Keep the editor busy until its old frame has been captured and the new content committed.
    await transition.updateCallbackDone.catch(close)
  }

  const renderMessageEditor = (message: ThreadMessageView): JSX.Element => {
    const defaultLead = snapshot.members.find(member => member.agentId === snapshot.thread.defaultLeadAgentId)
    const hideDefaultRecipient = oneOnOne && snapshot.members.some(campMemberIsLeadEligible)
    return <ThreadMessageEditor key={message.id} message={message} threadId={snapshot.thread.id}
      defaultLead={hideDefaultRecipient ? null : (defaultLead?.displayName ?? null)} contentWidth={messageEdit?.contentWidth}
      editorContext={{
        referenceScope: { threadId: snapshot.thread.id, client, projectBound: snapshot.thread.projectBindingKind === 'directory' },
        members: composerMentionCandidates.filter(member => snapshot.members.some(current => current.agentId === member.agentId)),
        skills: composerSkills,
        onNeedSkills: () => refreshSkillCatalogRef.current?.()
      }}
      onCancel={() => setMessageEdit(null)}
      onSaved={async () => {
        await messageMutationCommitted()
        await closeMessageEditorAfterSave(message.id)
      }} />
  }

  const messageDeleteAction = (message: ThreadMessageView): (() => void) | undefined =>
    message.canDelete || (message.submittedAsSteer && message.authorType === 'user')
      ? () => openMessageRemoval(message, 'delete') : undefined

  const groupingMessage = (message: ThreadMessageView): ThreadMessageView => ({
    ...message,
    threadTurnId: message.threadTurnId
      ?? (message.sourceAgentRunId ? runById.get(message.sourceAgentRunId)?.threadTurnId : null)
      ?? null
  })
  const publicMessagesJoin = (message: ThreadMessageView, next: ThreadMessageView): boolean =>
    !(next.id === historyBoundaryId && (hasAnchorGap || historyLoader))
    && shortPublicMessages.has(message.id) && samePublicMessageSegment(groupingMessage(message), groupingMessage(next))
  const exportEntry = (message: ThreadMessageView): MessageExportEntry => {
    const names = new Map(messageMentionNames.map(member => [member.agentId, member.displayName]))
    const parent = message.replyToThreadMessageId ? replyParentById.get(message.replyToThreadMessageId) : null
    const index = presenceTimeline.findIndex(item => item.kind === 'camp_message' && item.message.id === message.id)
    const next = index >= 0 ? presenceTimeline[index + 1] : undefined
    return createMessageExportEntry(message, { memberById, names, currentUserName, avatarDataUrl: currentUserProfile.avatarDataUrl, parent,
      nextGroupedMessageId: next?.kind === 'camp_message' && publicMessagesJoin(message, next.message) ? next.message.id : null,
      runtimeImages: presenceTimeline.flatMap(item => item.kind === 'camp_message' && item.message.id === message.id ? item.runtimeImageGroups.flatMap(group => group.images) : []) })
  }
  const openSelectedExport = (): void => messageExport.open(messageExport.eligible.filter(m => messageExport.selected.has(m.id)).map(m => exportEntry(m)))
  const executionDrawer = executionDrawerProcess ? (
    <ExecutionDrawer
      key={executionDrawerProcess.agentId}
      placement={replyExecutionVisible ? 'inspector' : executionPlacement}
      process={executionDrawerProcess}
      oneOnOne={oneOnOne}
      overview={executionDrawerOverview}
      memberFast={memberFast}
      member={memberById.get(executionDrawerProcess.agentId) ?? null}
      profile={executionDrawerProfile}
      installation={executionDrawerInstallation}
      turns={snapshot.turns}
      messages={visibleThreadMessages}
      deliveries={snapshot.messageDeliveries}
      progressByRunId={executionProgressByRunId}
      windowedEvidence={openCoverage !== null}
      executionEventsByRunId={executionEventsByRunId}
      threadId={snapshot.thread.id}
      truncatedEvidenceByRunId={truncatedEvidenceByRunId}
      loadedEvidenceCountByRunId={loadedEvidenceCountByRunId}
      runHistoryComplete={openCoverage?.agentRuns.complete ?? true}
      cancellingTurnIds={cancellingTurnIds}
      cancellingRunIds={cancellingRunIds}
      confirmingRunIds={confirmingRunIds}
      focusedRunId={executionDrawerFocusedRunId}
      focusRequest={executionDrawerFocusRequest}
      onClose={replyExecutionVisible ? () => setReplyExecutionVisible(false) : closeExecutionProcess}
      onCancelAgentRun={onCancelAgentRun}
      memberById={memberById}
      onRevealMessage={(messageId) => void revealThreadMessage(messageId)}
      onFileOpenError={notifyError}
    />
  ) : null
  const rightExecutionVisible = executionPlacement === 'right'
    && Boolean(filePreview?.paneVisible && filePreview.activeTab?.kind === 'execution')

  const workspaceAvailable = (): boolean => Boolean(workspaceShellRef.current?.getClientRects().length)
  useShortcutAction('execution', () => {
    if (!workspaceAvailable()) return false
    const opened = executionPlacement === 'bottom' ? executionDrawerAgentId !== null && !executionShortcutCollapsed
      : executionPlacement === 'right' ? rightExecutionVisible : inspectorVisible && inspectorSurfaceTab === 'execution'
    if (!opened) {
      if (executionDrawerAgentId === null) openPreferredExecutionTab()
      else if (executionPlacement === 'right') filePreview?.openExecution()
      else if (executionPlacement === 'inspector') { setExecutionInspectorActive(true); onOpenInspector?.(inspectorTab) }
      else setExecutionShortcutCollapsed(false)
      restoreExecutionReadingPositionAfterLayout(executionReadingPosition.current)
    } else {
      rememberExecutionReadingPosition()
      if (executionPlacement === 'right') filePreview?.hidePane()
      else if (executionPlacement === 'inspector') onCloseInspector()
      else {
        if (bottomExecutionDrawerHostRef.current?.contains(document.activeElement)) {
          workspaceShellRef.current?.querySelector<HTMLButtonElement>('.execution-bottom-collapse-button')
            ?.focus({ preventScroll: true })
        }
        setExecutionShortcutCollapsed(true)
      }
    }
  })
  useShortcutAction('tasks', () => {
    if (!tasksEnabled || !workspaceAvailable()) return false
    if (inspectorVisible && inspectorSurfaceTab === 'tasks') onCloseInspector()
    else openInspector('tasks')
  })
  useShortcutAction('members', () => {
    if (!workspaceAvailable()) return false
    if (inspectorVisible && inspectorSurfaceTab === 'members') onCloseInspector()
    else openInspector('members')
  })
  useShortcutAction('dm', () => {
    if (!workspaceAvailable()) return false
    if (singleChatVisible) onCloseSingleChat(); else onOpenSingleChat()
  })
  useShortcutAction('preview', () => {
    if (!workspaceAvailable() || !filePreview) return false
    if (filePreview.paneVisible) filePreview.hidePane(); else filePreview.showPane()
  })
  useShortcutAction('composer', target => {
    if (!workspaceAvailable() || composerInteractionDisabled || (target instanceof Element && target.closest('.single-chat-popover'))) return false
    composerHandleRef.current?.focus()
  })
  useShortcutAction('attach', target => {
    if (!workspaceAvailable() || busy || composerInteractionDisabled || (target instanceof Element && target.closest('.single-chat-popover'))) return false
    composerFileInputRef.current?.click()
  })
  useShortcutAction('latest', target => {
    if (!workspaceAvailable() || conversationView !== 'conversation' || conversationFind.open || (target instanceof Element && target.closest('.single-chat-popover,.execution-drawer,.file-preview-pane'))) return false
    followTimelineAfterUserSend(snapshot.thread.id)
  })
  useShortcutAction('find', target => {
    if (!workspaceAvailable() || isFileFindTarget(target) || (target instanceof Element && target.closest('.single-chat-popover,.execution-drawer'))) return false
    openConversationFind()
  })
  useShortcutAction('next', target => {
    if (!workspaceAvailable() || isFileFindTarget(target) || !conversationFind.open) return false
    navigateConversationFind(1)
  })
  useShortcutAction('previous', target => {
    if (!workspaceAvailable() || isFileFindTarget(target) || !conversationFind.open) return false
    navigateConversationFind(-1)
  })

  return (
    <ThreadRunStatusProvider approvals={snapshot.approvals} nativeInteractions={snapshot.nativeInteractions}>
    <RunInputSourceContext.Provider value={{
      bodyIsUnavailable: messageBodyUnavailable,
      body: async messageId => {
        if (messageBodyUnavailable(messageId)) return null
        const threadId = snapshot.thread.id
        const message = activeVisibleMessageById.current.get(messageId)
          ?? (replyAnchorWindows.get(messageId) ?? await loadReplyAnchorWindow(messageId))?.find(item => item.id === messageId)
        return activeThreadIdRef.current === threadId && message && !message.withdrawn && !messageBodyUnavailable(messageId)
          ? anchorText(message) : null
      },
      reveal: messageId => {
        setConversationView('conversation')
        if (executionPlacement === 'inspector') onCloseInspector()
        else if (executionPlacement === 'right') filePreview?.hidePane()
        void revealThreadMessage(messageId, { unavailableMessage: uiAttribute('原消息不可用') })
      }
    }}>
    <section ref={workspaceShellRef} className={`workspace-shell camp-workspace${messageExport.selecting ? ' message-export-selecting' : ''}${replyDetail.messageId ? ' reply-detail-open' : ''}${replyFull ? ' reply-detail-full' : ''}`} style={{ '--reply-detail-width': `${replyWidth}px` } as CSSProperties} data-thread-upgraded={isUpgrading || undefined} data-mobile-panel={mobile && inspectorVisible ? inspectorSurfaceTab : undefined} data-mobile-execution-maximized={mobile && mobileExecutionMaximized || undefined} aria-label={uiAttribute("会话：{0}", String(formatThreadTitle(snapshot.thread, firstRunThreadId)))}>
      <MessageExportDialog key={snapshot.thread.id} threadId={snapshot.thread.id} title={formatThreadTitle(snapshot.thread, firstRunThreadId)}
        entries={messageExport.entries} renderBody={message => renderPublicMessageBody(message, 'export', true)} onClose={messageExport.close} />
      <FilePreviewWorkspace
      >
        <RevealConversation notificationActive={!!notificationFocus?.active
          && ['camp_turn', 'mission', 'task'].includes(notificationFocus.kind)}
          navigationActive={!!pendingNavigationFind || (!!notificationFocus?.active && notificationFocus.kind === 'camp_message')}
          onHidePreview={filePreview?.hidePane} />
        <section
          className="timeline-pane"
          tabIndex={-1}
          onDragEnter={enterAttachmentDropSurface}
          onDragOver={continueAttachmentDrop}
          onDragLeave={leaveAttachmentDropSurface}
          onDrop={dropAttachments}
        >
          <div className={`camp-conversation-stage ${conversationFind.open ? 'conversation-find-open' : ''}`.trim()}>
            <div className={`conversation-floating-tools ${conversationFind.open ? 'find-open' : ''}`.trim()}>
              {conversationFind.open && (
                <div className="conversation-find-surface" ref={conversationFindSurfaceRef}>
                  <form
                    className="conversation-find-form"
                    role="search"
                    aria-label={uiAttribute("查找当前会话")}
                    onSubmit={(event) => {
                      event.preventDefault()
                      navigateConversationFind(1)
                    }}
                  >
                    <svg className="conversation-find-glyph" viewBox="0 0 24 24" aria-hidden="true">
                      <circle cx="10.5" cy="10.5" r="5.5" />
                      <path d="m15 15 4 4" />
                    </svg>
                    <input
                      ref={conversationFindInputRef}
                      type="text"
                      value={conversationFind.query}
                      aria-label={uiAttribute("搜索当前会话")}
                      aria-describedby="conversation-find-status"
                      placeholder={uiAttribute("搜索当前会话")}
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(event) => {
                        const nextQuery = event.target.value
                        setConversationFind((current) => ({
                          ...current,
                          query: nextQuery,
                          navigationAnchor: undefined,
                          status: pendingConversationFindStatus(nextQuery),
                          snapshot: null,
                          error: null
                        }))
                      }}
                      onKeyDown={(event) => {
                        if (event.nativeEvent.isComposing) return
                        if (event.key === 'Escape') {
                          event.preventDefault()
                          closeConversationFind()
                          return
                        }
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          navigateConversationFind(event.shiftKey ? -1 : 1)
                        }
                      }}
                    />
                    <span
                      className={`conversation-find-count ${conversationFindBusy ? 'busy' : ''}`.trim()}
                      aria-hidden="true"
                    >
                      {conversationFindBusy && <i className="conversation-find-spinner" />}
                      {conversationFindCountLabel}
                    </span>
                    <span className="conversation-find-divider" aria-hidden="true" />
                    <button
                      className="conversation-find-icon-button"
                      type="button"
                      aria-label={uiAttribute("上一个匹配项")}
                      title={uiAttribute("上一个匹配项（Shift+Enter）")}
                      disabled={conversationFindNavigationDisabled}
                      onClick={() => navigateConversationFind(-1)}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 14 5-5 5 5" /></svg>
                    </button>
                    <button
                      className="conversation-find-icon-button"
                      type="button"
                      aria-label={uiAttribute("下一个匹配项")}
                      title={uiAttribute("下一个匹配项（Enter）")}
                      disabled={conversationFindNavigationDisabled}
                      onClick={() => navigateConversationFind(1)}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
                    </button>
                    <button
                      className="conversation-find-icon-button close"
                      type="button"
                      aria-label={uiAttribute("关闭会话查找")}
                      title={uiAttribute("关闭（Esc）")}
                      onClick={() => closeConversationFind()}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="m7 7 10 10M17 7 7 17" />
                      </svg>
                    </button>
                  </form>
                  {conversationFind.error && (
                    <div className="conversation-find-error" role="alert">
                      <span>{conversationFind.error}</span>
                      <button type="button" onClick={retryConversationFind}><UiText zh={"重试"} /></button>
                    </div>
                  )}
                  <span id="conversation-find-status" className="sr-only" aria-live="polite">
                    {conversationFindAnnouncement}
                  </span>
                </div>
              )}
              {worldMapEnabled && (
                <div className="camp-conversation-view-controls" role="group" aria-label={uiAttribute("会话区视图")}>
                  <button
                    type="button"
                    aria-pressed={conversationView === 'conversation'}
                    onClick={() => setConversationView('conversation')}
                  ><UiText zh={"会话"} /></button>
                  <button
                    type="button"
                    aria-pressed={conversationView === 'world'}
                    onClick={(event) => {
                      const trigger = event.currentTarget
                      const preserveKeyboardFocus = event.detail === 0
                      if (conversationFind.open) closeConversationFind(false)
                      setConversationView('world')
                      if (preserveKeyboardFocus) {
                        window.requestAnimationFrame(() => trigger.focus({ preventScroll: true }))
                      }
                    }}
                  ><UiText zh={"地图"} /></button>
                  {conversationView === 'world' && (
                    <button
                      className="camp-world-map-route-toggle"
                      type="button"
                      aria-label={worldMapRoutesVisible ? uiAttribute("隐藏地图路线") : uiAttribute("展示地图路线")}
                      aria-pressed={worldMapRoutesVisible}
                      title={worldMapRoutesVisible ? uiAttribute("隐藏路线") : uiAttribute("展示路线")}
                      onClick={() => setWorldMapRoutesVisible((visible) => !visible)}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M5 18c2.2-4 3.2-7.4 7-7.4 3.1 0 3.1-4.6 7-4.6" />
                        <circle cx="5" cy="18" r="1.8" />
                        <circle cx="19" cy="6" r="1.8" />
                      </svg>
                    </button>
                  )}
                </div>
              )}
            </div>
            <div
              className="timeline-scroll camp-timeline"
              ref={timelineScrollRef}
              tabIndex={-1}
              aria-label={uiAttribute("对话时间线")}
              hidden={conversationView !== 'conversation'}
              onWheelCapture={(event) => {
                cancelReplyReveal()
                captureFilePreviewAnchor()
                if (event.deltaY < 0) {
                  stopFollowingForEarlierInput()
                  checkHistoryAfterUserInput()
                }
              }}
              onTouchStartCapture={(event) => {
                timelineTouchStartY.current = event.touches[0]?.clientY ?? null
                cancelReplyReveal(); captureFilePreviewAnchor()
              }}
              onTouchMoveCapture={(event) => {
                const y = event.touches[0]?.clientY
                if (y !== undefined && timelineTouchStartY.current !== null && y > timelineTouchStartY.current + 2) {
                  stopFollowingForEarlierInput()
                }
              }}
              onPointerDownCapture={cancelReplyReveal}
              onKeyDownCapture={(event) => {
                if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) {
                  cancelReplyReveal()
                  captureFilePreviewAnchor()
                }
                if (campHistoryKeyboardInputMovesEarlier(event.key, event.shiftKey)) {
                  stopFollowingForEarlierInput()
                  checkHistoryAfterUserInput()
                }
              }}
              onScroll={(event) => recordTimelineReadingPosition(
                snapshot.thread.id,
                event.currentTarget
              )}
            >
              <div className="timeline-track">
              {missionBoard}
              {!anchorWindowBeforeNormal && historyLoader}
              <TimelineVirtualList items={timelineRows} viewportRef={timelineScrollRef} controllerRef={timelineVirtualRef}
                editingId={editingMessage?.id}
                followingLatest={groupingFollowsLatest} preserveReadingPosition={preserveTimelineReadingPosition}>
              {(row) => {
                const items: JSX.Element[] = []
                let lastDayKey = row.previousDay
                let previousMessageAuthorKey = row.previousAuthor
                const timelineIndex = row.index
                const timelineItem = presenceTimeline[timelineIndex]
                if (timelineItem.id === historyBoundaryId) {
                  if (hasAnchorGap) items.push(<div className="camp-history-gap" role="status" key="anchor-history-gap">{uiAttribute('中间消息尚未加载')}</div>)
                  if (historyLoader) items.push(historyLoader)
                  previousMessageAuthorKey = null
                }
                if (timelineItem.kind === 'run_presence') {
                  previousMessageAuthorKey = null
                  items.push(<ConversationRunPresence key={timelineItem.id} snapshot={snapshot}
                    slot={timelineItem.slot} profiles={agents} installations={installations}
                    source={!oneOnOne && <ConversationRunSource key={`${snapshot.thread.id}:${timelineItem.slot.run.id}`}
                      run={timelineItem.slot.run} messages={visibleMessageById} members={snapshot.members} text={anchorText}
                      loading={runSourceNavigation.loading} unavailable={runSourceNavigation.unavailable}
                      error={runSourceNavigation.error} onReveal={messageId => {
                        anchorNavigation.navigation.cancelNavigation()
                        if (conversationFind.open) closeConversationFind(false)
                        setConversationView('conversation')
                        const viewport = timelineScrollRef.current
                        if (viewport) timelineReadingPosition.current = { threadId: snapshot.thread.id,
                          position: { scrollTop: viewport.scrollTop, followingLatest: false } }
                        void runSourceNavigation.reveal(timelineItem.slot.run.id, messageId, visibleMessageById)
                      }} />}
                    onActivateMember={openMemberProfilePopover} eventsByRunId={executionEventsByRunId}
                    windowedEvidence={openCoverage !== null}
                    stopState={run => agentRunStopViewState(run, snapshot.turns.find(turn => turn.id === run.threadTurnId) ?? null, {
                      cancelling: cancellingRunIds.has(run.id) || run.cancelRequestedAt !== null,
                      confirming: confirmingRunIds.has(run.id),
                      turnCancelling: run.threadTurnId !== null && cancellingTurnIds.has(run.threadTurnId)
                    })}
                    onContinued={id => setAcceptedRetry(previous => ({
                      threadId: snapshot.thread.id, sequence: snapshot.throughGlobalSequence,
                      ids: new Set(previous?.threadId === snapshot.thread.id && previous.sequence === snapshot.throughGlobalSequence
                        ? previous.ids : undefined).add(id)
                    }))}
                    onStop={onCancelAgentRun} onOpen={openExecutionProcess} onError={notifyError} />)
                  return items
                }
                const dayKey = localDayKey(timelineItem.createdAt)
                if (dayKey && dayKey !== lastDayKey) {
                  if (lastDayKey) {
                    items.push(
                      <div className="timeline-node timeline-day" key={`day-${dayKey}-${timelineItem.id}`}>
                        {timelineDayLabel(timelineItem.createdAt, interfaceLanguage)}
                      </div>
                    )
                  }
                  lastDayKey = dayKey
                  previousMessageAuthorKey = null
                }
                if (timelineItem.kind === 'member_joined') {
                  previousMessageAuthorKey = null
                  items.push(<MemberJoinedCard key={timelineItem.id} receipt={timelineItem.receipt} onConfigure={onConfigureRuntime} />)
                  return items
                }
                if (timelineItem.kind === 'task_card') {
                  previousMessageAuthorKey = null
                  items.push(
                    <TaskTimelineCard
                      key={timelineItem.id}
                      task={timelineItem.task}
                      assigneeName={taskAssigneeName(timelineItem.task, snapshot)}
                      onOpen={() => {
                        setFocusedTaskId(timelineItem.task.taskId)
                        setTaskFocusRequest((request) => request + 1)
                        openInspector('tasks')
                      }}
                    />
                  )
                  return items
                }
                if (timelineItem.kind === 'run_artifacts') {
                  previousMessageAuthorKey = null
                  const { run, imageGroups, memberCreations, fileChanges } = timelineItem
                  const member = memberById.get(run.agentId)
                  const profile = profileById.get(run.agentId)
                  const author = member?.displayName ?? profile?.displayName ?? run.agentId
                  const canInspect = Boolean(member && profile
                    && member.membershipStatus === 'active' && member.profilePresence !== 'removed')
                  const authorPart = (variant: 'avatar' | 'name'): JSX.Element => {
                    const content = variant === 'avatar'
                      ? <MemberAvatar agentId={run.agentId} avatarRef={member?.avatarRef ?? profile?.avatarRef ?? null}
                          displayName={author} size="list" decorative />
                      : <strong>{author}</strong>
                    return canInspect
                      ? <MessageAuthorProfileTrigger agentId={run.agentId} displayName={author}
                          variant={variant} onActivate={openMemberProfilePopover}>{content}</MessageAuthorProfileTrigger>
                      : content
                  }
                  items.push(
                    <section className="agent-message-output run-artifact-output" key={timelineItem.id}
                      data-run-artifact-output-id={run.id} data-camp-turn-id={run.threadTurnId}
                      aria-label={uiAttribute("{0}的运行产物", String(author))}>
                      <div className="timeline-node conversation-bubble agent"
                        style={{ '--agent-accent': identityColorToken(run.agentId) } as CSSProperties}>
                        {authorPart('avatar')}
                        <div className="message-body">
                          <div className="bubble-meta">
                            {authorPart('name')}
                            {profile?.runtimeConfiguration && <span>{runtimeAdapterLabel(profile.runtimeConfiguration.adapterKind)}</span>}
                            <time>{messageClockTime(run.endedAt ?? timelineItem.createdAt)}</time>
                          </div>
                          {imageGroups.length > 0 && (
                            <section className="message-attachments agent-message-outputs" aria-label={uiAttribute("Agent 输出图片")}>
                              <div className="agent-output-images">
                                <ImageGallery images={imageGroups.flatMap((group) => group.images.map((image) => ({
                                  kind: 'runtime' as const, threadId: snapshot.thread.id, image
                                })))} />
                              </div>
                            </section>
                          )}
                        </div>
                      </div>
                      {(memberCreations.length > 0 || fileChanges.length > 0) && (
                        <div className="run-result-stack">
                          {memberCreations.map((receipt) => (
                            <MemberJoinedCard key={receipt.creationId} receipt={receipt} onConfigure={onConfigureRuntime} />
                          ))}
                          {fileChanges.map((changes) => (
                            <AgentRunFileChangesTimelineCard key={`${changes.agentRunId}:${changes.executionEpoch}`}
                              changes={changes} onOpenReview={(selectedEvidenceFileId) => {
                                return filePreview?.openFileChanges(snapshot.thread.id, changes, selectedEvidenceFileId)
                              }} onOpenCurrent={(evidenceFileId) => openCurrentAgentRunFile(changes, evidenceFileId)} />
                          ))}
                        </div>
                      )}
                      {resultRowByRunId.get(run.id) === timelineItem.id && (
                        <RunInterruptionMarker run={run} author={author} onOpen={openExecutionProcess} />
                      )}
                    </section>
                  )
                  return items
                }
                if (timelineItem.kind === 'run_images') {
                  previousMessageAuthorKey = null
                  items.push(
                    <div className="timeline-node conversation-bubble runtime-image-supplement" key={timelineItem.id}>
                      <div className="message-body">
                        <ImageGallery images={timelineItem.images.images.map((image) => ({ kind: 'runtime', threadId: snapshot.thread.id, image }))} />
                      </div>
                    </div>
                  )
                  return items
                }
                if (timelineItem.kind === 'run_file_changes') {
                  previousMessageAuthorKey = null
                  items.push(
                    <AgentRunFileChangesTimelineCard
                      key={timelineItem.id}
                      changes={timelineItem.changes}
                      onOpenReview={(selectedEvidenceFileId) => {
                        return filePreview?.openFileChanges(snapshot.thread.id, timelineItem.changes, selectedEvidenceFileId)
                      }}
                      onOpenCurrent={(evidenceFileId) => openCurrentAgentRunFile(timelineItem.changes, evidenceFileId)}
                    />
                  )
                  return items
                }
                if (timelineItem.kind === 'stop_event') {
                  previousMessageAuthorKey = null
                  const turnRun = snapshot.agentRuns
                    .filter((candidate) => candidate.threadTurnId === timelineItem.threadTurnId)
                    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0]
                  items.push(
                    <StopOutcomeEvent
                      key={timelineItem.id}
                      item={timelineItem}
                      onOpenDrawer={turnRun
                        ? (trigger) => openExecutionProcess(turnRun.agentId, trigger)
                        : undefined}
                    />
                  )
                  return items
                }
                const campMessage = timelineItem.message
                const origin = campMessage.fromThread
                const fromThread = origin && origin.title !== null ? threadOrigins.get(origin.id) ?? origin : origin
                const interruptedRun = timelineItem.interruptedRun && resultRowByRunId.get(timelineItem.interruptedRun.id) === timelineItem.id
                  ? timelineItem.interruptedRun : undefined
                if (campMessage.withdrawn) {
                  previousMessageAuthorKey = null
                  items.push(
                    <div
                      className="timeline-node withdrawn-message-event"
                      key={campMessage.id}
                      role="status"
                      aria-label={uiAttribute("你撤回了第{0}条消息", String(campMessage.sequence))}
                    >
                      <span><UiText zh={"你撤回了一条消息"} /></span>
                      {reeditStore && <MessageReeditButton store={reeditStore} threadId={snapshot.thread.id}
                        messageId={campMessage.id} disabled={composerInteractionDisabled || busy}
                        onSelect={() => requestReedit(campMessage.id)} />}
                      <time dateTime={campMessage.createdAt}>{messageClockTime(campMessage.createdAt)}</time>
                    </div>
                  )
                  return items
                }
                const member = memberById.get(campMessage.authorId)
                const author = campMessageAuthorLabel(campMessage, memberById, currentUserName)
                const authorProfile = profileById.get(campMessage.authorId) ?? null
                const authorProfileAvailable = Boolean(
                  campMessage.authorType === 'agent'
                  && member
                  && authorProfile
                  && member.membershipStatus === 'active'
                  && member.profilePresence !== 'removed'
                )
                const sourceRun = campMessage.sourceAgentRunId
                  ? runById.get(campMessage.sourceAgentRunId) ?? null
                  : null
                const displayBody = campMessage.body
                const humanAuthored = campMessage.authorType === 'user'
                  || campMessage.authorType === 'external_principal'
                const showBody = hasPublicMessageBody(campMessage)
                const runtimeImages = timelineItem.runtimeImageGroups.flatMap((group) => group.images)
                const messageAuthorKey = campMessage.authorType === 'user'
                  || campMessage.authorType === 'agent'
                  || campMessage.authorType === 'external_principal'
                  ? `${campMessage.authorType}:${campMessage.authorId}`
                  : null
                const followsSameAuthor = messageAuthorKey !== null
                  && previousMessageAuthorKey === messageAuthorKey
                const previousItem = presenceTimeline[timelineIndex - 1]
                const nextItem = presenceTimeline[timelineIndex + 1]
                const isGroupContinuation = previousItem?.kind === 'camp_message'
                  && publicMessagesJoin(previousItem.message, campMessage)
                const joinsNextMessage = nextItem?.kind === 'camp_message'
                  && publicMessagesJoin(campMessage, nextItem.message)
                const messageTime = messageTimeParts(campMessage.createdAt, interfaceLanguage, messageTimeDate)
                const isEditingMessage = editingMessage?.id === campMessage.id
                const messageTimestamp = (!joinsNextMessage || isEditingMessage) && messageTime ? (
                  <time className="message-action-time" dateTime={campMessage.createdAt} tabIndex={0}
                    title={messageTime.full} aria-label={`${messageTime.full} · #${campMessage.sequence}`}>
                    {messageTime.short}
                  </time>
                ) : undefined
                const campMessageDeliveries = snapshot.messageDeliveries.filter((delivery) =>
                  delivery.deliveryKind === 'public_a2a'
                  && delivery.messageId === campMessage.id
                )
                const userMessageRuns = campMessage.authorType === 'user'
                  ? snapshot.agentRuns.filter((run) =>
                      (run.inputMessageIds ?? []).includes(campMessage.id)
                      || (run.invocationKind === 'direct' && !run.inputMessageIds?.length
                        && executionRunInputMessageIds(run, snapshot.turns).includes(campMessage.id))
                    )
                  : []
                const replyParentId = campMessage.replyToThreadMessageId
                const replyParent = replyParentId ? replyParentById.get(replyParentId) ?? null : null
                const replyParentUnavailable = Boolean(
                  replyParentId
                  && replyAnchorWindows.has(replyParentId)
                  && replyAnchorWindows.get(replyParentId) === null
                )
                const replyQuote = replyParentId && (
                                <ReplyParentQuote
                                  parent={replyParent}
                                  projectedBody={replyParent?.content
                                    ? structuredThreadContentPlainText(replyParent.content, messageMentionNames, currentUserName)
                                    : replyParent?.body ?? ''}
                                  authorLabel={replyParent
                                    ? campMessageAuthorLabel(replyParent, memberById, currentUserName)
                                    : null}
                                  unavailable={replyParentUnavailable}
                                  deleted={campMessage.replyParentDeleted === true}
                                  loading={!replyParent && !replyParentUnavailable}
                                  onReveal={() => openReplyDetails(campMessage.id)}
                                />
                              )
                const isConversationFindCurrent = conversationFind.open
                  && conversationFind.snapshot?.match?.messageId === campMessage.id
                const trailingResultItems: Extract<
                  ThreadConversationTimelineItem,
                  { kind: 'run_file_changes' | 'member_joined' }
                >[] = []
                if (campMessage.authorType === 'agent' && campMessage.sourceAgentRunId) {
                  for (
                    let nextIndex = timelineIndex + 1;
                    nextIndex < presenceTimeline.length;
                    nextIndex += 1
                  ) {
                    const candidate = presenceTimeline[nextIndex]
                    const candidateRunId = candidate.kind === 'run_file_changes' ? candidate.changes.agentRunId
                      : candidate.kind === 'member_joined' ? candidate.receipt.sourceAgentRunId : null
                    if (candidateRunId !== campMessage.sourceAgentRunId
                      || (candidate.kind !== 'run_file_changes' && candidate.kind !== 'member_joined')) break
                    trailingResultItems.push(candidate)
                  }
                }
                const copied = copiedMessageId === campMessage.id
                const handleReply = oneOnOne || campMessage.id.startsWith('optimistic:')
                  ? undefined
                  : (modality: ReplyFocusModality) => void startReply(campMessage, modality)
                const handleCopy = hasMessageCopyText(campMessage, runtimeImages)
                  ? () => copyMessage(
                      campMessage.id,
                      displayBody.trim() ? displayBody : [
                        ...campMessage.attachments.map(attachment => attachment.displayName),
                        ...runtimeImages.map(image => image.displayName)
                      ].join('\n'),
                      campMessage.content
                    )
                  : undefined
                const worked = campMessage.replyRun?.lastReplyMessageId === campMessage.id
                  ? executionRunSummary(campMessage.replyRun, campMessage.createdAt) : null
                const workedAction = worked && <button type="button" className="one-on-one-worked"
                  aria-label={uiAttribute('{0}，查看执行过程', worked)}
                  title={uiAttribute('{0} · 查看执行过程', worked)}
                  onClick={event => void openReplyRun(campMessage, event.currentTarget)}><ExecutionIcon /></button>
                const messageClasses = [
                  'timeline-node conversation-bubble', campMessage.channelMember ? 'channel-member' : campMessage.authorType,
                  campMessage.authorType === 'agent' && 'public-agent-message',
                  followsSameAuthor && 'same-author',
                  isGroupContinuation && 'is-group-continuation',
                  joinsNextMessage && 'joins-next-message',
                  isConversationFindCurrent && 'conversation-find-current-message'
                ].filter(Boolean).join(' ')
                const messageElement = (
                  <article
                    className={messageClasses}
                    key={campMessage.id}
                    data-message-id={campMessage.id}
                    data-export-selected={messageExport.selecting && messageExport.selected.has(campMessage.id) || undefined}
                    data-camp-turn-id={campMessage.threadTurnId ?? sourceRun?.threadTurnId}
                    aria-label={uiAttribute("{0}，{1}，第{2}条消息", String(author), String(messageClockTime(campMessage.createdAt)), String(campMessage.sequence))}
                    tabIndex={-1}
                    style={member ? { '--agent-accent': identityColorToken(member.agentId) } as React.CSSProperties : undefined}
                  >
                    {messageExport.selecting && messageExport.eligible.some(m => m.id === campMessage.id) && <label className="message-export-check" data-quote-exclude>
                      <input type="checkbox" checked={messageExport.selected.has(campMessage.id)} onChange={() => undefined}
                        onClick={event => messageExport.toggle(campMessage.id, event.shiftKey)} aria-label={uiAttribute('选择 {0} 的消息', author)} />
                    </label>}
                    {campMessage.authorType === 'agent' && (authorProfileAvailable
                      ? (
                          <MessageAuthorProfileTrigger
                            agentId={campMessage.authorId}
                            displayName={author}
                            variant="avatar"
                            onActivate={openMemberProfilePopover}
                          >
                            <MemberAvatar
                              agentId={campMessage.authorId}
                              avatarRef={member?.avatarRef ?? null}
                              displayName={author}
                              size="list"
                              decorative
                            />
                          </MessageAuthorProfileTrigger>
                        )
                      : (
                          <MemberAvatar
                            agentId={campMessage.authorId}
                            avatarRef={member?.avatarRef ?? null}
                            displayName={author}
                            size="list"
                            decorative
                          />
                        ))}
                    {campMessage.channelMember && <GuestAvatar name={author} />}
                    {!campMessage.channelMember && (campMessage.authorType === 'user' || campMessage.authorType === 'external_principal') && (
                      <button
                        type="button"
                        className="message-author-trigger message-author-avatar-trigger current-user-profile-trigger"
                        aria-label={uiAttribute("查看{0}的个人资料", String(currentUserDisplayName(currentUserProfile)))}
                        aria-haspopup="dialog"
                        aria-expanded={false}
                        onClick={(event) => openCurrentUserProfilePopover(event.currentTarget, event.detail === 0)}
                      >
                        <CurrentUserAvatar profile={currentUserProfile} className="local-message-avatar" />
                      </button>
                    )}
                    {(campMessage.authorType === 'user'
                      || campMessage.authorType === 'agent'
                      || campMessage.authorType === 'external_principal')
                      ? (
                          <div className="message-body">
                            <div className={fromThread ? 'bubble-meta has-thread-origin' : 'bubble-meta'}>
                              {campMessage.authorType === 'agent' && authorProfileAvailable
                                ? (
                                    <MessageAuthorProfileTrigger
                                      agentId={campMessage.authorId}
                                      displayName={author}
                                      variant="name"
                                      onActivate={openMemberProfilePopover}
                                    >
                                      <strong>{author}</strong>
                                    </MessageAuthorProfileTrigger>
                                  )
                                : <strong>{author}</strong>}
                              {fromThread && <span className="message-thread-origin">
                                <UiText zh="来自" />
                                {fromThread.title === null
                                  ? <span className="message-mention-token ref-message-link is-unavailable">
                                      <NavigationIcon name="messages" /><span className="reference-token-label"><UiText zh="已删除的会话" /></span>
                                    </span>
                                  : <button type="button" className="message-mention-token ref-message-link"
                                      aria-label={uiAttribute('会话引用：{0}', fromThread.title)}
                                      onClick={event => {
                                        if (event.detail > 0 && window.getSelection()?.toString()) return
                                        openReference?.({ kind: 'thread', id: fromThread.id })
                                      }}>
                                      <NavigationIcon name="messages" /><span className="reference-token-label">{fromThread.title}</span>
                                    </button>}
                              </span>}
                              {campMessage.authorType === 'agent' && (
                                <MessageModelSummary message={campMessage} installations={installations}
                                  displayName={author} avatarRef={authorProfile?.avatarRef ?? null} />
                              )}
                            </div>
                            <div className="public-message-readout">
                            <MessageSurface
                              timestamp={messageTimestamp}
                              copied={copied}
                              hasDelivery={campMessage.authorType === 'agent' && campMessageDeliveries.length > 0}
                              showActions={campMessage.authorType !== 'agent'}
                              editInline={oneOnOne}
                              onFork={oneOnOne && campMessage.authorType === 'user' && !campMessage.id.startsWith('optimistic:') && onForkMessage ? () => onForkMessage(campMessage) : undefined}
                              forkBusy={forkBusy}
                              actionAfter={campMessage.authorType === 'user' ? oneOnOne
                                ? <OneOnOneSteerNote message={campMessage} deliveries={campMessageDeliveries} />
                                : <UserMessageDeliveryReceipt
                                  message={campMessage}
                                  onReconcile={onReconcileDelivery}
                                  runs={userMessageRuns}
                                  resultRowByRunId={resultRowByRunId}
                                  deliveries={campMessageDeliveries}
                                  allRuns={snapshot.agentRuns}
                                  memberById={memberById}
                                  onOpenExecution={(run, trigger) => openExecutionProcess(
                                    run.agentId,
                                    trigger,
                                    { runId: run.id }
                                  )}
                                /> : undefined}
                              onReply={humanAuthored ? undefined : handleReply}
                              onCopy={handleCopy}
                              onWithdraw={campMessage.canWithdraw && onWithdrawMessage ? () => openMessageRemoval(campMessage, 'withdraw') : undefined}
                              onEdit={campMessage.canEdit ? () => startMessageEdit(campMessage.id) : undefined}
                              onDelete={messageDeleteAction(campMessage)}
                              deleteDisabled={campMessage.canDelete === false}
                              onSelect={messageExport.eligible.some(m => m.id === campMessage.id) ? () => messageExport.start(campMessage.id) : undefined}
                            >
                              <MessageQuotes history quotes={campMessage.quotes ?? []} onReveal={revealQuote} />

                              {isEditingMessage ? (
                                <div className="message-bubble" data-quote-exclude>
                                  {replyQuote}
                                  {renderMessageEditor(campMessage)}
                                </div>
                              ) : <>
                              {!showBody && replyQuote && <div className="message-bubble">{replyQuote}</div>}
                              {humanAuthored && (
                                <MessageAttachmentGroups
                                  attachments={campMessage.attachments}
                                  threadId={snapshot.thread.id}
                                  messageId={campMessage.id}
                                  presentation="user"
                                  onNotify={onNotify}
                                />
                              )}
                              {showBody && (
                                campMessage.authorType === 'agent'
                                && !campMessage.content?.some((segment) =>
                                  segment.kind === 'current_user_mention'
                                )
                                  ? (
                                      <AgentMessageContent className="final-copy" data-message-quote-body={campMessage.id} data-quote-owner={`thread:${snapshot.thread.id}`}>
                                        {replyQuote}
                                        {renderPublicMessageBody(campMessage, 'timeline')}
                                      </AgentMessageContent>
                                    )
                                  : (
                                      campMessage.authorType === 'agent' ? (
                                        <AgentMessageContent className="message-bubble" data-message-quote-body={campMessage.id} data-quote-owner={`thread:${snapshot.thread.id}`}>
                                          {replyQuote}
                                          {renderPublicMessageBody(campMessage, 'timeline', isConversationFindCurrent || quoteSourceId === campMessage.id)}
                                        </AgentMessageContent>
                                      ) : (
                                        <div className="message-bubble" data-message-quote-body={campMessage.authorType === 'user' ? campMessage.id : undefined} data-quote-owner={`thread:${snapshot.thread.id}`}>
                                          {replyQuote}
                                          {renderPublicMessageBody(campMessage, 'timeline', isConversationFindCurrent || quoteSourceId === campMessage.id)}
                                        </div>
                                      )
                                    )
                              )}
                              {!humanAuthored && (
                                <MessageAttachmentGroups
                                  attachments={campMessage.attachments}
                                  runtimeImages={runtimeImages.map((image) => ({
                                    kind: 'runtime',
                                    threadId: snapshot.thread.id,
                                    image
                                  }))}
                                  threadId={snapshot.thread.id}
                                  messageId={campMessage.id}
                                  presentation="agent"
                                  onNotify={onNotify}
                                />
                              )}
                              </>}
                            </MessageSurface>
                            {campMessage.authorType === 'agent' && (
                              <ThreadMessageDeliveryFooter
                                deliveries={campMessageDeliveries}
                                memberById={memberById}
                                onActivateMemberMention={openMemberProfilePopover}
                              />
                            )}
                            {campMessage.authorType === 'agent'
                              && trailingResultItems.length === 0 && !interruptedRun
                              && (
                                <MessageActions
                                  timestamp={messageTimestamp}
                                  timeAfter
                                  copied={copied}
                                  className={`agent-message-actions${campMessage.id === latestAgentMessageId ? ' is-persistent' : ''}`}
                                  afterCopy={workedAction}
                                  onReply={handleReply}
                                  onCopy={handleCopy}
                                  onFork={!snapshot.thread.missionId && !campMessage.withdrawn && !campMessage.id.startsWith('optimistic:') && onForkMessage ? () => onForkMessage(campMessage) : undefined}
                                  forkBusy={forkBusy}
                                  onDelete={messageDeleteAction(campMessage)}
                                  deleteDisabled={campMessage.canDelete === false}
                                  onSelect={messageExport.eligible.some(m => m.id === campMessage.id) ? () => messageExport.start(campMessage.id) : undefined}
                                />
                              )}
                            </div>
                          </div>
                        )
                      : (
                          <MessageSurface copied={copied} hasDelivery={false} onCopy={handleCopy}>
                            <div className="system-message-card">
                              <div className="system-message-meta">
                                <NavigationIcon name="cpu" />
                                <span><UiText zh={"系统"} /></span>
                                <time dateTime={campMessage.createdAt} title={`#${campMessage.sequence}`}>
                                  {messageClockTime(campMessage.createdAt)}
                                </time>
                              </div>
                              <p>{displayBody}</p>
                            </div>
                          </MessageSurface>
                        )}
                  </article>
                )
                if (trailingResultItems.length > 0 || interruptedRun) {
                  items.push(
                    <div
                      className={`agent-message-output public-message-output${followsSameAuthor ? ' same-author' : ''}${isGroupContinuation ? ' is-group-continuation' : ''}`}
                      data-message-output-id={campMessage.id}
                      key={`agent-message-output:${campMessage.id}`}
                    >
                      {messageElement}
                      {trailingResultItems.length > 0 && <div className="run-result-stack">
                        {trailingResultItems.map((resultItem) => resultItem.kind === 'member_joined' ? (
                          <MemberJoinedCard key={resultItem.id} receipt={resultItem.receipt} onConfigure={onConfigureRuntime} />
                        ) : (
                          <AgentRunFileChangesTimelineCard
                            key={resultItem.id}
                            changes={resultItem.changes}
                            onOpenReview={(selectedEvidenceFileId) => {
                              return filePreview?.openFileChanges(
                                snapshot.thread.id,
                                resultItem.changes,
                                selectedEvidenceFileId
                              )
                            }}
                            onOpenCurrent={(evidenceFileId) => openCurrentAgentRunFile(
                              resultItem.changes,
                              evidenceFileId
                            )}
                          />
                        ))}
                      </div>}
                      {interruptedRun && (
                        <RunInterruptionMarker run={interruptedRun} author={author} onOpen={openExecutionProcess} />
                      )}
                      <MessageActions
                        timestamp={messageTimestamp}
                        timeAfter
                        copied={copied}
                        afterCopy={workedAction}
                        className={`agent-message-output-actions${campMessage.id === latestAgentMessageId ? ' is-persistent' : ''}`}
                        onReply={handleReply}
                        onCopy={handleCopy}
                        onFork={!snapshot.thread.missionId && campMessage.authorType === 'agent' && !campMessage.withdrawn && !campMessage.id.startsWith('optimistic:') && onForkMessage ? () => onForkMessage(campMessage) : undefined}
                        forkBusy={forkBusy}
                        onDelete={messageDeleteAction(campMessage)}
                        deleteDisabled={campMessage.canDelete === false}
                        onSelect={messageExport.eligible.some(m => m.id === campMessage.id) ? () => messageExport.start(campMessage.id) : undefined}
                      />
                    </div>
                  )
                  previousMessageAuthorKey = null
                  return items
                }
                items.push(messageElement)
                return items
              }}
              </TimelineVirtualList>
              {anchorWindowBeforeNormal && !historyBoundaryId && <>
                {hasAnchorGap && <div className="camp-history-gap" role="status">{uiAttribute('中间消息尚未加载')}</div>}
                {historyLoader}
              </>}
              {!missionBoard && conversationTimeline.length === 0 && snapshot.agentRuns.length === 0 && (
                pendingConfig ? <PendingThreadWelcome snapshot={snapshot}
                  teamName={pendingSetup?.teams.find(team => team.id === pendingConfig.roster.team?.teamId)?.name} /> : <EmptyThreadWelcome
                  snapshot={snapshot}
                  projectName={projectName}
                  agents={agents}
                  firstRunThread={firstRunThread}
                  starterNotice={starterNotice}
                  starterDisabled={composerInteractionDisabled || composerDraft?.threadId !== snapshot.thread.id}
                  onChoosePrompt={chooseStarterPrompt}
                />
              )}
              </div>
            </div>
            <UserMessageAnchors key={snapshot.thread.id} anchors={userAnchors}
              viewportRef={timelineScrollRef} enabled={conversationView === 'conversation'}
              followingLatest={groupingFollowsLatest} onNavigate={navigateUserAnchor}
              contentRevision={visibleThreadMessages} previews={anchorNavigation.previews}
              onPreview={anchorNavigation.navigation.preview}
              onRetryPreview={id => void anchorNavigation.navigation.readPreview(id)} />
            {conversationView === 'conversation' && anchorNavigation.status !== 'ready' && <div className="conversation-anchor-index-status" role="status">
              {anchorNavigation.status === 'loading'
                ? <span className="sr-only">{uiAttribute('正在加载消息目录…')}</span>
                : <button className="camp-history-text-button" type="button" onClick={() => void anchorNavigation.navigation.refresh()}>
                  {uiAttribute('消息目录暂不可用，重试')}
                </button>}
            </div>}
            <ReturnToLatest
              viewportRef={timelineScrollRef}
              ownerKey={snapshot.thread.id}
              contentRevision={publishedMessageSequence}
              scope="camp"
              enabled={conversationView === 'conversation' && !conversationFind.open}
              onLatest={() => followTimelineAfterUserSend(snapshot.thread.id)}
            />
            {worldMapEnabled && (
              <div className="camp-world-map-panel" hidden={conversationView !== 'world'}>
                <LiveThreadWorldMap
                  snapshot={snapshot}
                  eventsByRunId={executionEventsByRunId}
                  routesVisible={worldMapRoutesVisible}
                  active={conversationView === 'world'}
                  onOpenExecutionProcess={(agentId, trigger) => openExecutionProcess(agentId, trigger)}
                />
              </div>
            )}
            {snapshot.thread.activationState === 'active' && <ThreadDetailPopover
              portalHost={replyDetail.messageId ? workspaceShellRef.current : null}
              executionActions={executionPlacement === 'inspector' ? <ExecutionPlacementControl
                placement="inspector" placementButtonRef={inspectorPlacementButtonRef}
                onPlacementMenuIntent={captureExecutionPlacementMenuReadingPosition}
                onPlacementMenuOpenChange={trackExecutionPlacementMenu}
                onMovePlacement={moveExecution} placementPending={executionPlacementPending}
                placementError={executionPlacementError} /> : undefined}
              entryHost={detailEntryHost}
              activeTab={inspectorSurfaceTab}
              visible={inspectorVisible}
              showExecution={executionPlacement !== 'bottom'}
              executionExpanded={executionPlacement === 'inspector'
                ? inspectorVisible && inspectorSurfaceTab === 'execution'
                : rightExecutionVisible}
              mobileExecutionMaximized={mobileExecutionMaximized}
              onToggleMobileExecutionMaximized={mobile ? () => setMobileExecutionMaximized((expanded) => !expanded) : undefined}
              runningMembers={runningMembers}
              executionCount={executionProcesses.length}
              oneOnOne={oneOnOne}
              tasksEnabled={tasksEnabled && (!oneOnOne || (openCoverage?.tasks?.totalCount ?? (snapshot.tasks ?? []).length) > 0)}
              taskCount={openCoverage?.tasks?.totalCount ?? (snapshot.tasks ?? []).length}
              memberCount={campInspectorMembers(snapshot.members).length}
              singleChatVisible={singleChatVisible}
              singleChatThreadId={snapshot.thread.id}
              onOpenSingleChat={onOpenSingleChat}
              onOpenMissionActivity={mobile && snapshot.thread.missionId && filePreview ? () => {
                onCloseInspector(); onCloseSingleChat()
                filePreview.openMissionActivity(snapshot.thread.missionId!)
              } : undefined}
              onOpen={(tab) => {
                if (tab === 'tasks' && !tasksEnabled) return
                if (tab === 'execution' && executionPlacement === 'right') {
                  onCloseInspector()
                  if (executionDrawerAgentId === null) openPreferredExecutionTab(false)
                  else filePreview?.openExecution()
                  return
                }
                selectInspectorSurfaceTab(tab)
                onOpenInspector?.(tab === 'execution' ? inspectorTab : tab)
              }}
              onClose={mobile && inspectorSurfaceTab !== 'execution' ? closeMobileSecondaryPanel : onCloseInspector}
            >
            <section className="camp-detail-content execution-sidecar-panel" data-empty={executionProcesses.length === 0} hidden={inspectorSurfaceTab !== 'execution'}>
              {executionPlacement === 'inspector' && (
                <RunPulse
                  key={snapshot.thread.id}
                  placement="inspector"
                  oneOnOne={oneOnOne}
                  placementButtonRef={inspectorPlacementButtonRef}
                  processes={executionProcesses}
                  memberById={memberById}
                  stopping={stopping}
                  selectedAgentId={executionDrawerAgentId}
                  railActive={inspectorVisible && inspectorSurfaceTab === 'execution'}
                  revealRequest={executionDrawerFocusRequest.sequence}
                  onOpen={openExecutionProcess}
                  onOpenOverview={openExecutionOverview}
                  onClose={closeExecutionProcess}
                  onPlacementMenuIntent={captureExecutionPlacementMenuReadingPosition}
                  onPlacementMenuOpenChange={trackExecutionPlacementMenu}
                  onMovePlacement={moveExecution}
                  placementPending={executionPlacementPending}
                  placementError={executionPlacementError}
                />
              )}
              <div
                ref={inspectorExecutionDrawerHostRef}
                className="execution-sidecar-detail execution-drawer-host execution-drawer-host-inspector"
              >
                {!executionDrawerPortal && executionPlacement === 'inspector' && executionDrawer}
                {executionPlacement === 'inspector' && !executionDrawer && (
                  <div className="execution-sidecar-empty">
                    {executionProcesses.length > 0 ? uiAttribute("选择一位队员，查看连续执行历史。") : uiAttribute("暂无执行记录")}
                  </div>
                )}
              </div>
            </section>
            {tasksEnabled && <section className="camp-detail-content tab-scroll task-panel-scroll" hidden={inspectorSurfaceTab !== 'tasks'}>
              <TaskPanel
                snapshot={snapshot}
                coverage={openCoverage?.tasks ?? null}
                busy={busy}
                focusTaskId={focusedTaskId}
                focusRequest={taskFocusRequest}
                onTasksChanged={onTasksChanged}
                onOpenAgent={openExecutionProcess}
                onCreateModeChange={setTaskCreationActive}
              />
            </section>}
            <section className="camp-detail-content tab-scroll camp-members-panel" hidden={inspectorSurfaceTab !== 'members'}>
              <ThreadMembersPanel key={snapshot.thread.id}
                addDialogOpen={memberInvitationThreadId === snapshot.thread.id}
                setAddDialogOpen={(open) => setMemberInvitationThreadId(open ? snapshot.thread.id : null)}
                memberFast={memberFast}
                snapshot={snapshot}
                profileById={profileById}
                installations={installations}
                busy={busy}
                onChangeLead={onChangeLead}
                onAddMembers={onAddMembers}
                onPreviewMemberRemoval={onPreviewMemberRemoval}
                onRemoveGuest={onRemoveGuest}
                onRemoveMember={onRemoveMember}
              />
            </section>
            </ThreadDetailPopover>}
            {!oneOnOne && snapshot.thread.activationState === 'active' && (
              <SingleChatPanel
                onLeaveGuardChange={bindSingleChatLeaveGuard}
                target={singleChatTarget}
                notificationFocus={notificationFocus?.kind === 'single_chat' ? notificationFocus : null}
                onNotificationFocusPresented={onNotificationFocusPresented}
                onVisibleNotificationSources={onVisibleSingleChatSources}
                profileById={profileById}
                busy={busy}
                onResolveApproval={onResolveApproval}
                threadId={snapshot.thread.id}
                members={snapshot.members}
                entryHost={detailEntryHost}
                visible={singleChatVisible}
                prefetchEnabled={workspaceEntrySnapshotReady}
                onOpen={onOpenSingleChat}
                onClose={mobile ? closeMobileSecondaryPanel : onCloseSingleChat}
                onNotify={onNotify}
              />
            )}
          </div>
          {executionPlacement === 'bottom' && (!oneOnOne || executionDrawerAgentId !== null) && (
            <RunPulse
              placement="bottom"
              oneOnOne={oneOnOne}
              showEmpty={snapshot.thread.activationState === 'active'}
              placementButtonRef={bottomPlacementButtonRef}
              processes={executionProcesses}
              memberById={memberById}
              stopping={stopping}
              selectedAgentId={executionShortcutCollapsed ? null : executionDrawerAgentId}
              onOpen={openExecutionProcess}
              onOpenOverview={openExecutionOverview}
              onExpand={trigger => openPreferredExecutionTab(true, trigger)}
              onClose={closeExecutionProcess}
              onPlacementMenuIntent={captureExecutionPlacementMenuReadingPosition}
              onPlacementMenuOpenChange={trackExecutionPlacementMenu}
              onMovePlacement={moveExecution}
              placementPending={executionPlacementPending}
              placementError={executionPlacementError}
            />
          )}
          <div
            ref={bottomExecutionDrawerHostRef}
            hidden={executionShortcutCollapsed && executionPlacement === 'bottom'}
            inert={executionShortcutCollapsed && executionPlacement === 'bottom'}
            className="execution-drawer-host execution-drawer-host-bottom"
          >
            {!executionDrawerPortal && executionPlacement === 'bottom' && executionDrawer}
          </div>
        </section>

        {replyDetail.messageId && <ReplyDetails state={replyDetail} reader={replyReader} width={replyWidth} full={replyFull}
          imagePublicationReady={imagePublicationReady}
          onWidth={setReplyWidth} onFull={() => setReplyFull(value => !value)} onClose={() => closeReplyDetails()}
          snapshot={snapshot} profiles={agents} eventsByRunId={executionEventsByRunId} windowedEvidence={openCoverage !== null}
          author={message => campMessageAuthorLabel(message, memberById, currentUserName)}
          onReveal={messageId => void revealThreadMessage(messageId, { fromDetails: true })}
          onOpenExecution={(agentId, trigger, options) => {
            onCloseInspector()
            onCloseSingleChat()
            setReplyExecutionVisible(true)
            openExecutionProcess(agentId, trigger, { ...options, reveal: false })
          }}
          onError={error => notifyError(readErrorMessage(error, uiAttribute('复制失败')))}
          onCopy={async message => {
            const structured = createStructuredMessageClipboardData(message.content, messageMentionNames, currentUserName)
            const text = message.body.trim() ? message.body : message.attachments.map(item => item.displayName).join('\n')
            if (!await writeClipboardText(structured?.text ?? text, structured?.html)) {
              throw new Error(uiAttribute('复制失败'))
            }
          }}
          renderBody={message => <>
            <div className="reply-detail-body">
              <MessageQuotes history quotes={message.quotes ?? []} onReveal={quote => {
                const source = quote.source
                if (source?.scope !== 'camp' || source.campId !== snapshot.thread.id) throw new Error('quote.owner_mismatch')
                return revealThreadMessage(source.messageId, { fromDetails: true })
              }} />
              {hasPublicMessageBody(message) && renderPublicMessageBody(message, 'reply')}
            </div>
            <MessageAttachmentGroups attachments={message.attachments} threadId={snapshot.thread.id} messageId={message.id}
              presentation={message.authorType === 'agent' ? 'agent' : 'user'} onNotify={onNotify} />
          </>} />}
        {replyDetail.messageId && replyExecutionVisible && <aside ref={replyExecutionPanelRef} tabIndex={-1} className="camp-detail-popover reply-execution-popover" role="dialog" aria-modal={false} aria-label={uiAttribute('执行过程')}>
          <header className="camp-detail-heading"><strong>{uiAttribute('执行过程')}</strong>
            <ThreadPanelCollapseButton label={uiAttribute('收起执行过程')} mobile={mobile} onDismiss={dismissReplyExecution} />
          </header>
          <div ref={replyExecutionHost} className="execution-drawer-host execution-drawer-host-inspector" />
          <footer className="camp-detail-footer"><ThreadPanelDismissHint /></footer>
        </aside>}

        {filePreview ? (
          <>
            <FilePreviewResizeHandle onClose={filePreview.hidePane} />
            <FilePreviewPane tabsInPane={previewTabsInPane} />
          </>
        ) : null}

        <div
          className="conversation-controls"
          onDragEnter={enterAttachmentDropSurface}
          onDragOver={continueAttachmentDrop}
          onDragLeave={leaveAttachmentDropSurface}
          onDrop={dropAttachments}
        >
          <ApprovalDock
              approvals={pendingApprovals}
              interactions={nativeInteractions}
              agentRuns={snapshot.agentRuns}
              threadId={snapshot.thread.id}
              onRespond={onRespondInteraction}
              onNotice={onNotify}
              profileById={profileById}
              busy={busy}
              onResolve={onResolveApproval}
              containerRef={approvalDockRef}
              focusRequest={notificationFocus && ['approval', 'native_interaction'].includes(notificationFocus.kind) && notificationFocus.active
                ? notificationFocus.requestId
                : null}
              focusApprovalId={notificationFocus && ['approval', 'native_interaction'].includes(notificationFocus.kind)
                ? notificationFocus.interactionId ?? notificationFocus.approvalId ?? null
                : null}
              onFocusPresented={onNotificationFocusPresented}
          />

          {runtimeRecovery && runtimeRecovery.targets.length > 0 && (
            <RuntimeRecoveryDock
              recovery={runtimeRecovery}
              memberById={memberById}
              profileById={profileById}
              onConfigure={onConfigureRuntime}
              onDismiss={onDismissRuntimeRecovery}
            />
          )}

          <div className="message-composer-selection-slot">
          <MessageSelectionDock selection={messageExport} onExport={openSelectedExport} />
          <form
        style={{ visibility: messageExport.selecting ? 'hidden' : undefined, display: hideComposerForEdit ? 'none' : undefined }}
        inert={messageExport.selecting || hideComposerForEdit}
        className={[
          'composer',
          attachmentDragState ? 'is-dragging-attachments' : ''
        ].filter(Boolean).join(' ')}
        onSubmit={(event) => void submit(event)}
      >
        <div>
        <div className={oneOnOne || pendingConfig ? "composer-route-slot is-compact" : "composer-route-slot"}>
        {!pendingConfig && !oneOnOne && draftLoadState.state === 'loading' && (
          <div className="composer-route-rail" aria-label={uiAttribute("正在加载接收者路由")} aria-busy="true">
            <span className="composer-route-placeholder" aria-hidden="true"><span /><span /></span>
          </div>
        )}
        {draftLoadState.state === 'ready' && pendingInviteNames.length > 0 && (
          <div className="composer-route-rail composer-invite-rail"
            aria-label={uiAttribute('发送时邀请 {0}', pendingInviteNames.join('、'))}
            title={uiAttribute('发送时邀请 {0}', pendingInviteNames.join('、'))}>
            <span className="pending-invite-summary">
              <svg aria-hidden="true" viewBox="0 0 16 16"><path d="M6.5 8.5a2.75 2.75 0 1 0 0-5.5 2.75 2.75 0 0 0 0 5.5ZM2 13.5v-1c0-1.7 1.8-3 4.5-3s4.5 1.3 4.5 3v1M12.5 4v5M10 6.5h5" /></svg>
              <span><UiText zh={'发送时邀请'} /></span>
              <strong>{pendingInviteNames.join('、')}</strong>
            </span>
          </div>
        )}
        {!pendingConfig && composerDraft && pendingInviteNames.length === 0 && !continuationRepairRequired
          && !replyRepairRequired
          && (!oneOnOne || !hasAvailableRecipient) && (
            !hasAvailableRecipient || leadUnavailable
              ? <div className="composer-route-rail" aria-label={uiAttribute('接收者路由')}>
                  <span className="mention-target-summary" title={recipientSummary ?? undefined}>
                    <svg aria-hidden="true" viewBox="0 0 16 16">
                      <path d="M3 3.5v3.25c0 1.8 1.45 3.25 3.25 3.25H13M10.5 7.5l2.5 2.5-2.5 2.5" />
                    </svg>
                    <span>{recipientSummary}</span>
                    {recipientRecoveryAction}
                  </span>
                </div>
              : <ComposerRecipientRail
                  members={snapshot.members}
                  recipients={recipients}
                  candidateId={continuation.candidateId}
                  selectedId={continuation.selectedId}
                  defaultLeadId={defaultLead?.agentId ?? null}
                  disabled={composerInteractionDisabled}
                  onSelectContinuation={selectContinuation}
                  onReceivingChange={(agentId, receives) => composerHandleRef.current?.setMemberReceiving(agentId, receives)}
                />
          )}
        </div>
        <MessageQuoteSelectionToolbar
          ownerKey={`thread:${snapshot.thread.id}`}
          messages={visibleThreadMessages}
          disabled={composerInteractionDisabled}
          editor={quoteEditor}
          onAdd={async (selection) => {
            const draft = await mutateRoutingDraft(() => draftCoordinator.mutateQuote({ type: 'add', selection }))
            return draft.quotes.at(-1)?.quoteId
          }}
        />
        {pendingConfig?.projectError && <div className="read-failure pending-composer-notice" role="alert">
          <span>{projectStoppedSend ? pendingConfig.projectError.stoppedMessage : pendingConfig.projectError.message}</span>
          <button type="button" onClick={() => { setProjectStoppedSend(false); pendingConfig.retryProject() }}>{uiAttribute('重试')}</button>
          <button type="button" onClick={() => pendingConfig.setProjectOpen(true)}>{uiAttribute('选择其他项目')}</button>
        </div>}
        {recipientIssue && !pendingConfig?.projectError && <div className="read-failure pending-composer-notice" id={pendingSendDescriptionId} role="status">
          <span>{recipientIssue.message}</span>
          {recipientAction?.type === 'configure' && onConfigureRuntime && <button type="button" onClick={() => onConfigureRuntime(recipientAction.agentId)}>{uiAttribute('配置智能体')}</button>}
          {recipientAction?.type === 'add' && pendingConfig && <button type="button" disabled={busy || composerInteractionDisabled} onClick={() => pendingConfig.addMember(recipientAction.agentId)}>{uiAttribute('加入对话')}</button>}
        </div>}
        {pendingConfig && pendingSetup && <PendingThreadControls projectOpen={pendingConfig.projectOpen} setProjectOpen={pendingConfig.setProjectOpen} workspace={pendingConfig.workspace} selection={pendingConfig.roster}
          setup={pendingSetup} agents={agents} disabled={busy || composerSubmitting}
          onRosterChange={pendingConfig.changeRoster} onProjectChange={workspace => { setProjectStoppedSend(false); pendingConfig.changeProject(workspace) }} />}
        {oneOnOne && <OneOnOneQueue items={snapshot.pendingInputs ?? []}
          canEdit={!composerLocalStatus.hasContent && !hasReadyAttachment && preparingAttachments.length === 0
            && !composerDraft?.quotes.length && !composerDraft?.replyIntent}
          busy={Boolean(busy || queuedEditBusy || composerInteractionDisabled || composerSubmitting)}
          onEdit={item => void changeQueuedInput(item, true)}
          onDelete={item => void changeQueuedInput(item, false)} />}
        <div className="composer-box">
          {attachmentDragState && (
            <span className="composer-destination"><UiText zh={"将添加到这条消息"} /></span>
          )}
          <div className="composer-input">
            {composerDraft?.replyIntent && (
              <div className="composer-reply-region">
                <div
                  className={`composer-reply-line${replyRepairRequired ? ' needs-repair' : ''}`}
                  title={`${composerDraft.replyIntent.author?.displayName ?? uiAttribute("引用消息")} · ${composerDraft.replyIntent.excerpt ?? uiAttribute("引用的消息当前不可用")}`}
                >
                  <span className="composer-reply-copy">
                    <strong><UiText zh={"回复 "} />{composerDraft.replyIntent.author?.displayName ?? uiAttribute("引用消息")}</strong>
                    <span>{composerDraft.replyIntent.excerpt ?? uiAttribute("引用的消息当前不可用")}</span>
                  </span>
                  <button
                    ref={composerDraft.replyIntent.targetState === 'message_unavailable'
                      ? recipientRepairFirstOptionRef
                      : undefined}
                    className="composer-reply-cancel"
                    type="button"
                    aria-label={uiAttribute("取消回复")}
                    title={uiAttribute("取消回复")}
                    disabled={composerInteractionDisabled}
                    onClick={() => void cancelReply()}
                  >
                    <svg aria-hidden="true" viewBox="0 0 12 12">
                      <path d="m3 3 6 6M9 3 3 9" />
                    </svg>
                  </button>
                </div>
                {replyRepairRequired && (
                  <div className="reply-recipient-repair" role="alert" aria-live="assertive">
                    {composerDraft.replyIntent.targetState === 'message_unavailable'
                      ? (
                          <div className="reply-recipient-repair-copy">
                            <strong><UiText zh={"引用的消息当前不可用"} /></strong>
                            <span><UiText zh={"请取消引用后再发送，当前输入会继续保留。"} /></span>
                          </div>
                        )
                      : (
                          <>
                            <div className="reply-recipient-repair-copy">
                              <strong><UiText zh={"原作者当前不可接收，请选择其他成员"} /></strong>
                              <span><UiText zh={"引用会保留；只有你显式选择新接收者后才能发送。"} /></span>
                            </div>
                            <div className="reply-recipient-options" aria-label={uiAttribute("选择替代接收者")}>
                              {composerRosterMembers.filter((member) => member.mentionable !== false).map((member, index) => (
                                <button
                                  ref={index === 0 ? recipientRepairFirstOptionRef : undefined}
                                  className="quiet-button compact"
                                  type="button"
                                  key={member.agentId}
                                  disabled={composerInteractionDisabled}
                                  onClick={() => void resolveReplyRecipient({
                                    kind: 'member',
                                    agentId: member.agentId
                                  })}
                                >
                                  @{member.displayName}
                                </button>
                              ))}
                              <button
                                ref={composerRosterMembers.every((member) => member.mentionable === false)
                                  ? recipientRepairFirstOptionRef
                                  : undefined}
                                className="quiet-button compact"
                                type="button"
                                disabled={composerInteractionDisabled || !hasAvailableRecipient}
                                onClick={() => void resolveReplyRecipient({ kind: 'all_members' })}
                              ><UiText zh={"@所有队员"} /></button>
                              {recipientRecoveryAction}
                            </div>
                          </>
                        )}
                  </div>
                )}
                <span className="composer-reply-status" role="status" aria-live="polite">
                  {replyInteractionError ?? ''}
                </span>
              </div>
            )}
            {(composerDraft?.attachments.length ?? 0) > 0
              || preparingAttachments.length > 0
              || failedAttachments.length > 0
              ? (
                  <ComposerAttachmentStrip>
                    {composerDraft?.attachments.map((attachment) => (
                      <AttachmentCard
                        attachment={attachment}
                        displayedImages={displayedComposerImages}
                        locator={{
                          owner: 'composer',
                          threadId: snapshot.thread.id,
                          attachmentRefId: attachment.id
                        }}
                        key={attachment.id}
                        onRemove={() => void removePreparedAttachment(attachment.id)}
                        presentation="composer"
                      />
                    ))}
                    {preparingAttachments.map((attachment) => (
                      <AttachmentPlaceholder
                        key={attachment.id}
                        name={attachment.name}
                        kind={attachment.kind}
                        state="preparing"
                      />
                    ))}
                    {failedAttachments.map((attachment) => (
                      <AttachmentPlaceholder
                        key={attachment.id}
                        name={attachment.name}
                        kind={attachment.kind}
                        state="error"
                        detail={attachment.error}
                        onRemove={() => setFailedAttachments((current) =>
                          current.filter(({ id }) => id !== attachment.id)
                        )}
                      />
                    ))}
                  </ComposerAttachmentStrip>
                )
              : null}
            {continuationRepairRequired && continuationIntent && !composerDraft?.replyIntent && (
              <div className="reply-recipient-repair" role="alert" aria-live="assertive">
                <div className="reply-recipient-repair-copy">
                  <strong><UiText zh={"原接收者当前不可接收，请选择其他成员"} /></strong>
                </div>
                <div className="reply-recipient-options" aria-label={uiAttribute("选择替代接收者")}>
                  {continuationReplacementMembers.length === 0
                    ? <><span className="reply-recipient-empty"><UiText zh={"当前没有其他可接收成员"} /></span>{recipientRecoveryAction}</>
                    : continuationReplacementMembers.map((member, index) => (
                      <button
                        ref={index === 0 ? recipientRepairFirstOptionRef : undefined}
                        className="quiet-button compact"
                        type="button"
                        key={member.agentId}
                        disabled={composerInteractionDisabled}
                        onClick={() => void resolveContinuationRecipient(member.agentId)}
                      >
                        @{member.displayName}
                      </button>
                    ))}
                </div>
              </div>
            )}
            {draftLoadState.state === 'error' && (
              <div className="reply-recipient-repair composer-draft-load-error" role="alert">
                <div className="reply-recipient-repair-copy">
                  <strong><UiText zh={"输入框无法初始化"} /></strong>
                  <span>{draftLoadState.error.message}</span>
                </div>
                <button
                  className="quiet-button compact"
                  type="button"
                  onClick={() => void retryComposerDraftLoad()}
                ><UiText zh={"重新初始化"} /></button>
              </div>
            )}
            <MessageQuotes key={snapshot.thread.id} quotes={composerDraft?.quotes ?? []} editor={quoteEditor}
              disabled={composerInteractionDisabled} onReveal={revealQuote}
              onRemove={quoteId => mutateRoutingDraft(() => draftCoordinator.mutateQuote({ type: 'remove', quoteId }))} />
            <StructuredMentionComposer
              ref={composerHandleRef}
              id="camp-message"
              referenceScope={{ threadId: snapshot.thread.id, client,
                projectBound: pendingConfig?.projectBound ?? snapshot.thread.projectBindingKind === 'directory' }}
              draftIdentity={`${snapshot.thread.id}:composer`}
              inputHistory={() => threadInputHistory(visibleThreadMessages).map(prepareRecalledContent)}
              onDocumentChange={content => {
                // Only real edits call this before the effective projection.
                // History previews and Esc update the projection alone.
                if (lastMentionThread.current === snapshot.thread.id && !hasRecipientMention(content)) {
                  selectContinuation(true)
                }
              }}
              onEffectiveDocumentChange={content => {
                if (draftLoadState.state !== 'ready') return
                const atoms: ComposerDocument = { version: 2, segments: content.segments.filter(segment => segment.kind === 'atom') }
                lastMentionThread.current = hasRecipientMention(atoms) ? snapshot.thread.id : null
                setLiveComposerAtoms(previous => previous?.threadId === snapshot.thread.id
                  && composerDocumentsEqualDirect(previous.content, atoms)
                  ? previous : { threadId: snapshot.thread.id, content: atoms })
              }}
              document={composerDraft?.threadId === snapshot.thread.id
                ? composerDraft.content
                : emptyComposerDocument()}
              ready={draftLoadState.state === 'ready'
                && composerDraft?.threadId === snapshot.thread.id}
              getAuthoritativeDraft={() => draftCoordinator.getCurrentDraft()}
              persistDocument={(content) => saveStructuredDraft(snapshot.thread.id, content)}
              waitForDraftAuthority={() => draftCoordinator.waitForIdle().then(() => undefined)}
              onLocalStatusChange={setComposerLocalStatus}
              onFileInsertionPendingChange={setFileInsertionPending}
              onPersistenceErrorChange={setComposerPersistenceError}
              onBackspaceAtStart={composerDraft?.replyIntent
                ? () => cancelReply('start')
                : undefined}
              onPasteFiles={(files) => void prepareFiles(
                files.map((file) => ({ file, kindHint: 'file' }))
              )}
              onPasteLongText={pasteLongText}
              onSubmit={submitMessage}
              members={composerMentionCandidates}
              pendingThread={pendingComposer}
              pendingInviteIds={pendingInviteIds}
              skills={composerSkills}
              skillCatalogStatus={composerSkillCatalog.status}
              skillCatalogErrors={[...composerSkillCatalog.candidates.errors, ...nativeSkillCatalogNotices(composerSkillCatalog.candidates.diagnostics ?? [])]}
              skillCatalogRefreshFailed={composerSkillCatalog.refreshFailed}
              skillCatalogRefreshing={skillCatalogRefreshing}
              onNeedSkills={() => refreshSkillCatalogRef.current?.()}
              onRefreshSkills={() => refreshSkillCatalogRef.current?.(true)}
              ariaLabel={choosingRecipient ? uiAttribute('选择接收者') : uiAttribute("给 {0} 发消息", composerRecipientName)}
              placeholder={draftLoadState.state === 'error'
                ? uiAttribute("输入框暂不可用")
                : oneOnOne && defaultLead
                  ? uiAttribute('发消息给{0}，输入 @ 可引用会话、使命或文件', defaultLead.displayName)
                  : uiAttribute('发消息，输入 @ 可引用会话、使命或文件')}
              disabled={composerInteractionDisabled}
              editorRef={composerEditorRef}
              onActivateMemberMention={(member, trigger, focusPanel) =>
                openMemberProfilePopover(member.agentId, trigger, focusPanel)}
              onActivateAllMembersMention={(trigger, focusPanel) =>
                openAllMembersMentionPopover(
                  'composer',
                  composerRosterMembers
                    .filter((member) => member.mentionable !== false)
                    .map((member) => member.agentId),
                  trigger,
                  focusPanel
                )}
              onActivateSkillMention={openSkillPreview}
            />
            {unlistedSkillName && (
              <span className="composer-reply-status" role="status" aria-live="polite">
                {unlistedSkillName}<UiText zh={" 的来源当前不在候选中，仍可发送。"} /></span>
            )}
            {!composerDraft?.replyIntent && replyInteractionError && (
              <span className="composer-reply-status" role="status" aria-live="polite">
                {replyInteractionError}
              </span>
            )}
            {composerPersistenceError && (
              <span className="composer-reply-status" role="status" aria-live="polite"><UiText zh={"本机草稿保存失败；当前窗口内内容仍保留。"} />{composerPersistenceError.message}
              </span>
            )}
            {composerInviteMessage && (
              <span className="composer-reply-status composer-invite-error" role="alert">
                {composerInviteMessage}
              </span>
            )}
            {pasteMessage && (
              <span className="composer-reply-status composer-paste-status" role="status" aria-live="polite">
                {pasteMessage}
              </span>
            )}
          </div>
          <div className="composer-action-row">
            <div className="composer-tools">
              <input
                ref={composerFileInputRef}
                className="composer-file-input"
                type="file"
                multiple
                tabIndex={-1}
                disabled={composerInteractionDisabled}
                onChange={(event) => {
                  const files = Array.from(event.currentTarget.files ?? [])
                  event.currentTarget.value = ''
                  if (files.length > 0) {
                    void prepareFiles(files.map((file) => ({ file, kindHint: 'file' })))
                  }
                }}
              />
              <button
                className="composer-attachment-button"
                type="button"
                aria-label={uiAttribute("添加文件")}
                title={uiAttribute("添加文件")}
                disabled={busy || composerInteractionDisabled}
                onClick={() => composerFileInputRef.current?.click()}
              >
                <svg aria-hidden="true" viewBox="0 0 18 18">
                  <path d="m6.2 9.8 4.65-4.65a2.5 2.5 0 0 1 3.54 3.54l-6.1 6.1a4 4 0 0 1-5.66-5.66l6.1-6.1" />
                </svg>
              </button>
              {mobile && <button className="composer-attachment-button" type="button" aria-label={uiAttribute("提及队员")} disabled={busy || composerInteractionDisabled} onPointerDown={(event) => event.preventDefault()} onClick={() => composerHandleRef.current?.startMention()}>@</button>}
            </div>
            <div className="composer-actions">
              {!managedShortcuts && !executionBlocked && (
                <span className="composer-hint">
                  <span className="sr-only"><UiText zh={"Enter 发送，Shift+Enter 换行"} /></span>
                  <span className="composer-hint-visual" aria-hidden="true">
                    <kbd>↵</kbd>
                    <span>{pendingInviteIds.length > 0
                      ? <UiText zh={'邀请并发送'} /> : composerDeliveryLabel}</span>
                    <span className="composer-hint-separator">·</span>
                    <kbd>⇧↵</kbd>
                    <span><UiText zh={"换行"} /></span>
                  </span>
                </span>
              )}
              {oneOnOneActiveRun && !hasSendablePayload ? <ComposerPrimaryAction
                action="stop" type="button" disabled={Boolean(busy || oneOnOneActiveRun.cancelRequestedAt || cancellingRunIds.has(oneOnOneActiveRun.id))}
                busy={Boolean(oneOnOneActiveRun.cancelRequestedAt || cancellingRunIds.has(oneOnOneActiveRun.id))}
                onClick={() => void onCancelAgentRun(oneOnOneActiveRun).catch(error => notifyError(reportOperationFailure('run.stop', error).message))} />
                : <ComposerDeliveryAction
                oneOnOne={oneOnOne}
                plans={composerDeliveryPlans}
                mode={deliveryMode}
                onModeChange={setDeliveryMode}
                action="send"
                type="submit"
                disabled={composerSendDisabled}
                aria-describedby={recipientIssue && !pendingConfig?.projectError ? pendingSendDescriptionId : undefined}
                busy={Boolean(busy || composerSubmitting || preparingAttachments.length > 0)}
                invite={pendingInviteIds.length > 0}
              />}
            </div>
          </div>
        </div>
        </div>
          </form>
          </div>
        </div>
        {attachmentDragState && (
          <div
            className={`conversation-drop-layer ${
              executionDrawerProcess && executionPlacement === 'bottom' && !executionShortcutCollapsed
                ? 'has-bottom-execution-drawer'
                : ''
            }`.trim()}
            aria-hidden="true"
          >
            <div className="conversation-drop-callout">
              <span className="conversation-drop-glyph">
                <svg viewBox="0 0 36 36">
                  <path className="paper" d="M21 7.5h6.2l3.3 3.4v12.9c0 1.5-1.2 2.7-2.7 2.7H21c-1.5 0-2.7-1.2-2.7-2.7V10.2c0-1.5 1.2-2.7 2.7-2.7Z" />
                  <path d="M27 7.8v4h3.3M21 7.5h6.2l3.3 3.4v12.9c0 1.5-1.2 2.7-2.7 2.7H21c-1.5 0-2.7-1.2-2.7-2.7V10.2c0-1.5 1.2-2.7 2.7-2.7Z" />
                  <path className="folder-fill" d={FOLDER_PATH} transform="translate(3.5 9) scale(.95)" strokeWidth={1.53} />
                </svg>
              </span>
              <span className="conversation-drop-copy">
                <strong><UiText zh={"松手添加到当前消息"} /></strong>
                <span>
                  {attachmentDragState === 'directory'
                    ? uiAttribute("将引用此文件夹的当前位置，不会移动原文件")
                    : uiAttribute("支持文件与文件夹 · 原位置移动或删除后可能不可用")}
                </span>
              </span>
            </div>
          </div>
        )}
        <span className="sr-only" aria-live="polite">
          {attachmentDragState
            ? uiAttribute("已进入当前消息附件区域，释放以添加文件或文件夹。")
            : ''}
        </span>
      </FilePreviewWorkspace>
      {mentionPopover && (
        <MentionProfilePopover
          request={mentionPopover}
          onMessageMember={oneOnOne ? undefined : onMessageMember}
          members={snapshot.members}
          profiles={agents}
          installations={installations}
          onClose={closeMentionPopover}
        />
      )}
      {executionPlacement === 'right' && executionPreviewHost && createPortal(
        <>
          <RunPulse
            key={snapshot.thread.id}
            placement="right"
            oneOnOne={oneOnOne}
            showEmpty={snapshot.thread.activationState === 'active'}
            placementButtonRef={rightPlacementButtonRef}
            processes={executionProcesses}
            memberById={memberById}
            stopping={stopping}
            selectedAgentId={executionDrawerAgentId}
            revealRequest={executionDrawerFocusRequest.sequence}
            onOpen={openExecutionProcess}
            onOpenOverview={openExecutionOverview}
            onClose={closeExecutionProcess}
            onPlacementMenuIntent={captureExecutionPlacementMenuReadingPosition}
            onPlacementMenuOpenChange={trackExecutionPlacementMenu}
            onMovePlacement={moveExecution}
            placementPending={executionPlacementPending}
            placementError={executionPlacementError}
          />
          {!executionDrawer && (
            <div className="execution-sidecar-empty execution-preview-empty">
              {executionProcesses.length > 0 ? uiAttribute("选择一位队员，查看连续执行历史。") : uiAttribute("暂无执行记录")}
            </div>
          )}
        </>,
        executionPreviewHost
      )}
      {executionDrawerPortal && createPortal(executionDrawer, executionDrawerPortal)}
      <Dialog.Root open={reeditMessageId !== null} onOpenChange={open => {
        if (!open) { setReeditMessageId(null); setReeditError(null) }
      }}>
        <Dialog.Portal><Dialog.Overlay className="dialog-overlay app-dialog-overlay" />
          <AppDialogContent className="message-reedit-dialog" width="compact" onCloseAutoFocus={event => event.preventDefault()}>
            <AppDialogHeader title={uiAttribute('替换当前输入文字？')}
              description={uiAttribute('将填入撤回消息的正文，当前输入文字会被替换。')} />
            {reeditError && <AppDialogBody><p className="message-withdraw-error" role="alert">{reeditError}</p></AppDialogBody>}
            <AppDialogFooter>
              <button className="quiet-button" type="button" onClick={() => { setReeditMessageId(null); setReeditError(null) }}><UiText zh="取消" /></button>
              <button className="primary-button conversation-primary-action" type="button" disabled={composerInteractionDisabled || busy}
                onClick={() => { if (reeditMessageId) restoreWithdrawnText(reeditMessageId) }}><UiText zh="替换文字" /></button>
            </AppDialogFooter>
          </AppDialogContent>
        </Dialog.Portal>
      </Dialog.Root>
      <Dialog.Root
        open={removalOpen}
        onOpenChange={(open) => {
          if (!open && !withdrawingMessageId) {
            setMessageRemoval(null)
            setWithdrawalError(null)
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay app-dialog-overlay app-dialog-exits" />
          <AppDialogContent className="message-withdraw-dialog" tone="danger" width="compact" exitMotion inert={!removalOpen}>
            <AppDialogHeader
              icon="warning"
              title={deletingMessage ? uiAttribute('删除这条消息？') : uiAttribute('撤回这条消息？')}
              description={deletingMessage ? deleteMessageDescription : uiAttribute('队员领取前可以撤回。')}
              closeDisabled={removalBusy}
            />
            {removalView.withdrawalError && <AppDialogBody>
              <p className="message-withdraw-error" role="alert">{removalView.withdrawalError}</p>
            </AppDialogBody>}
            <AppDialogFooter>
              <button
                className="quiet-button"
                type="button"
                aria-label={uiAttribute("取消")}
                disabled={removalBusy}
                onClick={() => {
                  setMessageRemoval(null)
                  setWithdrawalError(null)
                }}
              ><UiText zh={"取消"} /></button>
              <button
                className="danger-button"
                type="button"
                aria-label={deletingMessage ? uiAttribute("确认删除消息") : uiAttribute("确认撤回消息")}
                disabled={removalBusy}
                aria-busy={removalBusy}
                onClick={() => void confirmMessageRemoval()}
              >
                <BusyLabel busy={removalBusy}>{uiAttribute(deletingMessage ? '删除' : '撤回')}</BusyLabel>
              </button>
            </AppDialogFooter>
          </AppDialogContent>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
    </RunInputSourceContext.Provider>
    </ThreadRunStatusProvider>
  )
}

const RUN_PULSE_MEMBER_NAME_LINE_LENGTH = 6
const RUN_PULSE_MEMBER_NAME_SEGMENTER = new Intl.Segmenter(undefined, {
  granularity: 'grapheme'
})

export function runPulseMemberNameLines(
  displayName: string
): [firstLine: string, secondLine?: string] {
  const graphemes = Array.from(
    RUN_PULSE_MEMBER_NAME_SEGMENTER.segment(displayName),
    (entry) => entry.segment
  )
  if (graphemes.length <= RUN_PULSE_MEMBER_NAME_LINE_LENGTH) return [displayName]

  const firstLine = graphemes.slice(0, RUN_PULSE_MEMBER_NAME_LINE_LENGTH).join('')
  const secondLineEnd = RUN_PULSE_MEMBER_NAME_LINE_LENGTH * 2
  const secondLine = graphemes
    .slice(RUN_PULSE_MEMBER_NAME_LINE_LENGTH, secondLineEnd)
    .join('')

  return [
    firstLine,
    graphemes.length > secondLineEnd ? `${secondLine}…` : secondLine
  ]
}

type RunPulseStateShape = ExecutionStatusShape

/** Use only the work already visible in this member's execution pane. */
export function executionDeliveryQueuePresentation(process: AgentExecutionProcess, agentId = process.agentId, oneOnOne = false): {
  label: string
  detail: string | null
  blocked: boolean
  tone: 'neutral'
} {
  const previousRun = unfinishedPublicRunForAgent(process.runs, agentId)
  const runs = previousRun ? [previousRun] : []
  const deliveries = process.waitingDeliveries.filter(delivery => delivery.recipientAgentId === agentId)
  const blocked = oneOnOne
    ? previousRun !== undefined || deliveries.some(delivery => delivery.waitCondition != null)
    : deliveries.some(delivery => deliveryWaitsForPreviousRun(delivery, runs))
  return {
    label: blocked || oneOnOne ? '排队中' : '',
    tone: 'neutral',
    blocked,
    detail: blocked && previousRun ? '等待上一轮完成' : null
  }
}

function runPulseStateShape(run: AgentRunView, state: AgentRunStatus): RunPulseStateShape {
  if (state.word === '正在停止…') return 'cancelling'
  if (state.word === '需要你处理') return 'waiting'
  if (NON_TERMINAL_RUNS.has(run.status)) return 'running'
  if (run.status === 'succeeded') return 'completed'
  if (run.status === 'failed') return 'failed'
  if (run.status === 'cancelled') return 'stopped'
  return 'recorded'
}

function runPulseProcessState(
  process: AgentExecutionProcess,
  stopping: boolean,
  readStatus: ThreadRunStatusReader,
  oneOnOne: boolean
): {
  run: AgentRunView | null
  label: string
  tone: 'info' | 'attention' | 'success' | 'danger' | 'neutral'
  shape: RunPulseStateShape
} {
  const run = preferredAgentProcessRun(process.runs)
  if (run && NON_TERMINAL_RUNS.has(run.status)) {
    const presentation = readStatus(run, stopping)
    return { run, label: uiAttribute(presentation.word), tone: presentation.tone, shape: runPulseStateShape(run, presentation) }
  }
  if (process.waitingDeliveries.length > 0) {
    const queue = executionDeliveryQueuePresentation(process, process.agentId, oneOnOne)
    return { run: null, label: queue.label ? uiAttribute(queue.label) : '', tone: queue.tone, shape: 'queued' }
  }
  if (run) {
    const presentation = readStatus(run)
    return { run, label: uiAttribute(presentation.word), tone: presentation.tone, shape: runPulseStateShape(run, presentation) }
  }
  return { run: null, label:uiAttribute("暂无执行"), tone: 'neutral', shape: 'recorded' }
}

function RunPulse({
  placement,
  oneOnOne,
  showEmpty = false,
  placementButtonRef,
  processes,
  memberById,
  stopping,
  selectedAgentId,
  railActive = true,
  revealRequest = 0,
  onOpen,
  onOpenOverview,
  onExpand,
  onClose,
  onPlacementMenuIntent,
  onPlacementMenuOpenChange,
  onMovePlacement,
  placementPending,
  placementError
}: {
  showEmpty?: boolean
  placement: ExecutionConsolePlacement
  oneOnOne: boolean
  placementButtonRef: RefObject<HTMLButtonElement | null>
  processes: AgentExecutionProcess[]
  memberById: Map<string, ThreadSnapshot['members'][number]>
  stopping: boolean
  selectedAgentId: string | null
  railActive?: boolean
  revealRequest?: number
  onOpen(agentId: string, trigger: HTMLButtonElement): void
  onOpenOverview(trigger: HTMLButtonElement): void
  onExpand?(trigger: HTMLButtonElement): void
  onClose(): void
  onPlacementMenuIntent(): void
  onPlacementMenuOpenChange(open: boolean): void
  onMovePlacement(target: ExecutionConsolePlacement): Promise<void>
  placementPending: boolean
  placementError: { message: string; detail: string | null; target: ExecutionConsolePlacement } | null
}): JSX.Element {
  const readStatus = useThreadRunStatus()
  const visibleProcesses = processes.slice().sort((left, right) => {
    const leftPosition = memberById.get(left.agentId)?.memberOrder ?? Number.MAX_SAFE_INTEGER
    const rightPosition = memberById.get(right.agentId)?.memberOrder ?? Number.MAX_SAFE_INTEGER
    return leftPosition - rightPosition || left.agentId.localeCompare(right.agentId)
  })
  const activeProcessCount = visibleProcesses.filter((process) =>
    process.runs.some(agentRunCountsAsExecuting) || process.waitingDeliveries.length > 0
  ).length
  if (visibleProcesses.length === 0) return showEmpty && placement !== 'inspector' ? (
    <div className={`run-pulse run-pulse-${placement} run-pulse-empty`}>
      {placement === 'bottom' && <>
        <span className="run-pulse-bottom-caption"><ExecutionIcon /><span><UiText zh={"执行"} /></span></span>
        <span className="run-pulse-empty-label"><UiText zh={"暂无执行记录"} /></span>
      </>}
      <ExecutionPlacementControl placement={placement} placementButtonRef={placementButtonRef}
          onPlacementMenuIntent={onPlacementMenuIntent} onPlacementMenuOpenChange={onPlacementMenuOpenChange}
          onMovePlacement={onMovePlacement} placementPending={placementPending} placementError={placementError} />
    </div>
  ) : <></>
  return (
    <div className={`run-pulse run-pulse-${placement}${placement === 'right' ? ' run-pulse-inspector' : ''}`} aria-label={uiAttribute("Agent 执行台")}>
      {placement === 'bottom' && <span className="run-pulse-bottom-caption">
        <ExecutionIcon />
        <span><UiText zh={"执行"} /></span>
      </span>}
      {placement !== 'bottom' ? <ExecutionAvatarRail
        items={[{
          agentId: EXECUTION_OVERVIEW_SCOPE,
          avatarRef: null,
          displayName:uiAttribute("总览"),
          overview: true,
          statusLabel:uiAttribute("全部队员"),
          statusTone: activeProcessCount > 0 ? 'info' : 'neutral',
          stateShape: activeProcessCount > 0 ? 'running' : 'recorded'
        }, ...visibleProcesses.flatMap(process => {
          const state = runPulseProcessState(process, stopping, readStatus, oneOnOne)
          if (!state.run && process.waitingDeliveries.length === 0) return []
          const member = memberById.get(process.agentId)
          return [{
            agentId: process.agentId,
            avatarRef: member?.avatarRef ?? null,
            displayName: member?.displayName ?? process.agentId,
            statusLabel: state.label,
            statusTone: state.tone,
            stateShape: state.shape
          }]
        })]}
        selectedAgentId={selectedAgentId}
        revealRequest={revealRequest}
        active={railActive}
        onOpen={(agentId, trigger) => {
          if (agentId === EXECUTION_OVERVIEW_SCOPE) onOpenOverview(trigger)
          else onOpen(agentId, trigger)
        }}
      /> : <ul className="run-pulse-list" aria-label={uiAttribute("队员执行过程入口")}>
        <li>
          <button
            type="button"
            className={`run-pulse-chip run-pulse-overview-chip${selectedAgentId === EXECUTION_OVERVIEW_SCOPE ? ' is-selected' : ''}`}
            aria-label={uiAttribute("打开全部队员执行总览")}
            aria-pressed={selectedAgentId === EXECUTION_OVERVIEW_SCOPE}
            aria-expanded={selectedAgentId === EXECUTION_OVERVIEW_SCOPE}
            aria-controls="agent-execution-drawer"
            title={uiAttribute("总览 · 全部队员")}
            data-agent-id={EXECUTION_OVERVIEW_SCOPE}
            onClick={(event) => onOpenOverview(event.currentTarget)}
          >
            <ExecutionOverviewMark className="run-pulse-overview-mark" />
            <span className="run-pulse-chip-copy"><strong><span><UiText zh={"总览"} /></span></strong></span>
          </button>
        </li>
        {visibleProcesses.map((process) => {
          const state = runPulseProcessState(process, stopping, readStatus, oneOnOne)
          if (!state.run && process.waitingDeliveries.length === 0) return null
          const member = memberById.get(process.agentId)
          const memberName = member?.displayName ?? process.agentId
          return (
            <li key={process.agentId}>
              <button
                type="button"
                className={`run-pulse-chip${selectedAgentId === process.agentId ? ' is-selected' : ''}`}
                aria-label={state.label
                  ? uiAttribute('打开{0}的执行过程，{1}', memberName, state.label)
                  : uiAttribute('打开{0}的执行过程', memberName)}
                aria-pressed={selectedAgentId === process.agentId}
                aria-expanded={selectedAgentId === process.agentId}
                aria-controls="agent-execution-drawer"
                title={state.label ? `${memberName} · ${state.label}` : memberName}
                data-agent-id={process.agentId}
                onClick={(event) => onOpen(process.agentId, event.currentTarget)}
              >
                <MemberAvatar
                  agentId={process.agentId}
                  avatarRef={member?.avatarRef ?? null}
                  displayName={memberName}
                  size="list"
                  decorative
                />
                <span className="run-pulse-chip-copy">
                  <strong><span>{memberName}</span></strong>
                </span>
                {state.label ? <span
                  className={`run-pulse-chip-state tone-${state.tone} state-${state.shape}`}
                  role="img"
                  aria-label={state.label}
                  title={state.label}
                >
                  <ExecutionStatusGlyph status={state.shape} />
                </span> : <span className="run-pulse-chip-state" aria-hidden="true" />}
              </button>
            </li>
          )
        })}
      </ul>}
      {placement !== 'inspector' && <ExecutionPlacementControl placement={placement} placementButtonRef={placementButtonRef}
          onPlacementMenuIntent={onPlacementMenuIntent} onPlacementMenuOpenChange={onPlacementMenuOpenChange}
          onMovePlacement={onMovePlacement} placementPending={placementPending} placementError={placementError} />}
      {placement === 'bottom' && <button
        className="execution-bottom-collapse-button"
        type="button"
        aria-expanded={selectedAgentId !== null}
        aria-controls="agent-execution-drawer"
        aria-label={selectedAgentId === null ? uiAttribute("展开执行详情") : uiAttribute("收起执行详情")}
        onClick={(event) => {
          if (selectedAgentId === null) {
            if (onExpand) onExpand(event.currentTarget)
            else onOpenOverview(event.currentTarget)
          }
          else onClose()
        }}
      >
        <span>{selectedAgentId === null ? uiAttribute("展开") : uiAttribute("收起")}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d={selectedAgentId === null ? 'm5 15 7-7 7 7' : 'm5 9 7 7 7-7'} />
        </svg>
      </button>}
    </div>
  )
}

function ExecutionPlacementControl({
  placement, placementButtonRef, onPlacementMenuIntent, onPlacementMenuOpenChange,
  onMovePlacement, placementPending, placementError
}: {
  placement: ExecutionConsolePlacement
  placementButtonRef: RefObject<HTMLButtonElement | null>
  onPlacementMenuIntent(): void
  onPlacementMenuOpenChange(open: boolean): void
  onMovePlacement(target: ExecutionConsolePlacement): Promise<void>
  placementPending: boolean
  placementError: { message: string; detail: string | null; target: ExecutionConsolePlacement } | null
}): JSX.Element {
  const placementLabel = placement === 'right'
    ? uiAttribute('固定到右侧')
    : placement === 'inspector'
      ? uiAttribute('浮层')
      : uiAttribute('底部')
  return (
    <div className="execution-placement-control">
      <DropdownMenu.Root onOpenChange={onPlacementMenuOpenChange}>
        <DropdownMenu.Trigger asChild>
          <button
            ref={placementButtonRef}
            className="execution-placement-button"
            type="button"
            aria-label={uiAttribute("切换执行台位置，当前{0}", String(placementLabel))}
            aria-busy={placementPending}
            title={placementPending ? uiAttribute("正在保存执行台位置") : uiAttribute("切换执行台位置 · {0}", String(placementLabel))}
            disabled={placementPending}
            onPointerDownCapture={onPlacementMenuIntent}
            onKeyDownCapture={(event) => {
              if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
                onPlacementMenuIntent()
              }
            }}
          >
            <ExecutionPlacementSwitchIcon />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className="execution-placement-menu" sideOffset={6} align="end">
            <div className="execution-placement-menu-heading"><UiText zh={"切换执行台位置"} /></div>
            {([
              ['right', '固定到右侧', '与会话并排，不遮挡正文'],
              ['inspector', '浮层', '保持会话宽度，按需展开'],
              ['bottom', '底部', '宽幅查看过程与工具输出']
            ] as const).map(([target, title, description]) => (
              <DropdownMenu.Item
                className={`execution-placement-option${placement === target ? ' is-selected' : ''}`}
                data-placement={target}
                key={target}
                disabled={placementPending}
                onSelect={() => { void onMovePlacement(target) }}
              >
                <ExecutionPlacementIcon target={target} />
                <span><strong>{uiAttribute(title)}</strong><small>{uiAttribute(description)}</small></span>
                {placement === target && <svg className="execution-placement-check" viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8 3 3 6-6" /></svg>}
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {placementError && (
        <span className="execution-placement-feedback" role="alert" title={placementError.detail ?? undefined}>
          <span>{placementError.message}</span>
          <button type="button" onClick={() => void onMovePlacement(placementError.target)}><UiText zh={"重试"} /></button>
        </span>
      )}
    </div>
  )
}

function ExecutionPlacementIcon({ target }: { target: ExecutionConsolePlacement }): JSX.Element {
  if (target === 'right') return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <rect x="2.5" y="3" width="15" height="14" rx="1.5" />
      <path d="M12.5 3v14" />
    </svg>
  )
  return target === 'inspector' ? (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <rect x="4" y="5" width="12" height="10" rx="1.5" />
      <path d="M6.5 7.5h7" />
    </svg>
  ) : (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M3.5 15.5h13" />
      <path d="m6.5 7 3.5 3.5L13.5 7" />
    </svg>
  )
}

function ExecutionPlacementSwitchIcon(): JSX.Element {
  return <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <path d="M3 8h18M8 8v13m3-8h7m-2-2 2 2-2 2m-5 3h7m-5-2-2 2 2 2" />
  </svg>
}

type ExecutionDeliveryQueueBatch = {
  agentId: string
  deliveries: MessageDeliveryView[]
  messageIds: string[]
  createdAt: string
}

export function executionRunInputMessageIds(
  run: AgentRunView,
  turns: ThreadSnapshot['turns']
): string[] {
  if (run.sourceMessageIds) return run.sourceMessageIds
  const sourceIds: string[] = []
  for (const messageId of run.inputMessageIds ?? []) {
    if (messageId && !sourceIds.includes(messageId)) sourceIds.push(messageId)
  }
  if (run.anchorMessageId && !sourceIds.includes(run.anchorMessageId)) {
    sourceIds.push(run.anchorMessageId)
  }
  const turn = turns.find((candidate) => candidate.id === run.threadTurnId)
  if (turn?.triggerType === 'camp_message' && !sourceIds.includes(turn.triggerId)) {
    sourceIds.push(turn.triggerId)
  }
  return sourceIds
}

function executionTriggerMessage(
  run: AgentRunView,
  turns: ThreadSnapshot['turns'],
  messageById: ReadonlyMap<string, ThreadMessageView>
): ThreadMessageView | null {
  const first = executionRunInputMessageIds(run, turns)[0]
  return first && !run.inputPreviews?.[first]?.deleted ? messageById.get(first) ?? null : null
}

export function executionMessageSummary(
  message: Pick<ThreadMessageView, 'body' | 'attachments'> | null,
  run: Pick<AgentRunView, 'inputSummary' | 'purpose' | 'sourceMessageIds' | 'inputMessageIds' | 'inputPreviews'>
): string {
  const first = (run.sourceMessageIds ?? run.inputMessageIds)?.[0]
  if (first && run.inputPreviews?.[first]?.deleted) return uiAttribute('原消息已删除')
  if (run.inputSummary !== undefined) {
    return run.inputSummary || run.purpose.trim().replace(/\s+/gu, ' ') || uiAttribute('执行记录')
  }
  const body = message?.body.trim().replace(/\s+/gu, ' ')
  if (body) return body
  const attachment = message?.attachments[0]?.displayName
  if (attachment) return message!.attachments.length > 1
    ? uiAttribute("{0} 等 {1} 个附件", String(attachment), String(message!.attachments.length))
    : attachment
  return run.purpose.trim().replace(/\s+/gu, ' ') || uiAttribute('执行记录')
}

export function executionEmptyStateShouldRender(
  currentEntryCount: number,
  historyRunCount: number,
  runHistoryComplete: boolean
): boolean {
  return currentEntryCount === 0 && historyRunCount === 0 && runHistoryComplete
}

export function executionDeliveryQueueBatches(
  deliveries: readonly MessageDeliveryView[]
): ExecutionDeliveryQueueBatch[] {
  const byAgent = new Map<string, MessageDeliveryView[]>()
  const ordered = deliveries.filter(messageDeliveryWaitsInExecutionQueue).sort((left, right) =>
    (left.messageSequence ?? Infinity) - (right.messageSequence ?? Infinity)
      || left.createdAt.localeCompare(right.createdAt))
  for (const delivery of ordered) {
    const batch = byAgent.get(delivery.recipientAgentId)
    if (batch) batch.push(delivery)
    else byAgent.set(delivery.recipientAgentId, [delivery])
  }
  return [...byAgent.values()].map((batch) => ({
    agentId: batch[0].recipientAgentId,
    deliveries: batch,
    messageIds: batch.map(delivery => delivery.messageId),
    createdAt: batch[0].createdAt
  })).sort((left, right) =>
    right.createdAt.localeCompare(left.createdAt) || left.agentId.localeCompare(right.agentId))
}

function executionRunDurationLabel(run: AgentRunView, now: number): string {
  const start = Date.parse(run.startedAt ?? run.createdAt)
  const end = NON_TERMINAL_RUNS.has(run.status)
    ? now
    : Date.parse(run.endedAt ?? run.updatedAt)
  if (!Number.isFinite(start) || !Number.isFinite(end)) return '—'
  const elapsedSeconds = Math.max(0, Math.floor((end - start) / 1_000))
  const minutes = Math.floor(elapsedSeconds / 60)
  const seconds = elapsedSeconds % 60
  if (minutes >= 60) return uiAttribute("{0}时 {1}分", String(Math.floor(minutes / 60)), String(minutes % 60))
  return uiAttribute("{0}分 {1}秒", String(minutes), String(String(seconds).padStart(2, '0')))
}

function metricK(value: number | null): string {
  if (value === null || !Number.isSafeInteger(value) || value < 0) return '—'
  return `${(value / 1000).toFixed(1).replace(/\.0$/, '')}k`
}

type RunUsage = RuntimeExecutionMetricsSnapshot['runs'][number]
type SessionContext = RuntimeExecutionMetricsSnapshot['sessions'][number]

function ExecutionUsagePopover({ run, usage, total }: { run: AgentRunView; usage: RunUsage | null; total: number }): JSX.Element {
  const rows = [
    ['Input Token', usage?.promptInputTotalTokens ?? null],
    ['Output Token', usage?.outputTokens ?? null],
    ['Cache Read', usage?.cacheReadTokens ?? null],
    ['Cache Write', usage?.cacheWriteTokens ?? null]
  ] as const
  return <Popover.Root>
    <Popover.Trigger asChild>
      <button className="execution-usage-trigger" type="button"
        aria-label={uiAttribute('查看本次执行用量与耗时；{0}', metricK(total).replace(/k$/, 'K'))}
        title={uiAttribute('查看本次执行用量与耗时')}>
        {metricK(total).replace(/k$/, 'K')}
      </button>
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content className="execution-metric-popover" sideOffset={6} align="end">
        <dl>
          {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{metricK(value)}</dd></div>)}
          <div className="execution-usage-duration"><dt>{uiAttribute('执行耗时')}</dt><dd>{executionRunDurationLabel(run, Date.now())}</dd></div>
        </dl>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>
}

function ExecutionDurationPopover({ run }: { run: AgentRunView }): JSX.Element {
  return <Popover.Root>
    <Popover.Trigger asChild>
      <button className="execution-duration-trigger" type="button"
        aria-label={uiAttribute('查看本次执行耗时')}
        title={uiAttribute('查看本次执行耗时')}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5" /><path d="M8 4.75V8l2.25 1.5" /></svg>
      </button>
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content className="execution-metric-popover execution-duration-popover" sideOffset={6} align="end">
        <div className="execution-duration-reading">{executionRunDurationLabel(run, Date.now())}</div>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>
}

function ExecutionContextPopover({ context }: { context: SessionContext | null }): JSX.Element {
  const used = context?.usedTokens ?? null
  const windowTokens = context?.windowTokens ?? null
  const nativeRatio = context?.nativeRatio ?? null
  const percent = used !== null && windowTokens !== null && windowTokens > 0
    ? Math.min(100, Math.max(0, used / windowTokens * 100))
    : nativeRatio !== null && Number.isFinite(nativeRatio) && nativeRatio >= 0 && nativeRatio <= 1
      ? nativeRatio * 100
      : null
  return <Popover.Root>
    <Popover.Trigger asChild>
      <button className="execution-context-trigger" type="button"
        aria-label={uiAttribute('当前原生会话上下文：{0} / {1}，{2}', metricK(used), metricK(windowTokens), percent === null ? uiAttribute('比例未知') : `${percent.toFixed(1)}%`)}
        title={uiAttribute('当前原生会话上下文')}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle className="execution-context-track" cx="12" cy="12" r="8" />
          {percent !== null && <circle className="execution-context-fill" cx="12" cy="12" r="8"
            strokeDasharray={`${percent * 0.50265} 50.265`} />}
        </svg>
        <span className="execution-context-value" aria-hidden="true">{percent === null ? '—' : `${percent.toFixed(1)}%`}</span>
      </button>
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content className="execution-metric-popover execution-context-popover" sideOffset={6} align="end">
        <span>{metricK(used)} / {metricK(windowTokens)}</span>
        <span>{percent === null ? '—' : `${percent.toFixed(1)}%`}</span>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>
}

function ExecutionRunMetric({ run, usage, cancelling, starting, threadId, windowedEvidence, liveRevision, hasCurrentActivity, onActivity }: {
  run: AgentRunView
  usage: RunUsage | null
  cancelling: boolean
  starting: boolean
  threadId: string
  windowedEvidence: boolean
  liveRevision: unknown
  hasCurrentActivity: boolean
  onActivity(runId: string, epoch: number): void
}): JSX.Element {
  // Reuse the conversation preview's bounded tail reader while the empty card
  // is collapsed. Web snapshots may only invalidate evidence, without live events.
  const currentEvents = useRunLiveEvents(threadId, run, Array.isArray(liveRevision) ? liveRevision : undefined)
  const tail = useExecutionWindow(starting && windowedEvidence, threadId, run, currentEvents, null, true)
  const tailHasActivity = agentRunHasCurrentActivity(run, currentEvents)
    || agentRunHasCurrentActivity(run, tail.evidence.map(liveRuntimeEventFromExecutionEvidence))
  useEffect(() => {
    if (hasCurrentActivity || tailHasActivity) onActivity(run.id, run.executionEpoch)
  }, [hasCurrentActivity, tailHasActivity, run.id, run.executionEpoch, onActivity])
  const live = NON_TERMINAL_RUNS.has(run.status) && !starting
  const [duration, setDuration] = useState(() => executionRunDurationLabel(run, Date.now()))
  useEffect(() => {
    if (!live) return undefined
    const timer = window.setInterval(() => {
      const next = executionRunDurationLabel(run, Date.now())
      setDuration(previous => previous === next ? previous : next)
    }, 1_000)
    return () => window.clearInterval(timer)
  }, [live, run.id, run.executionEpoch, run.startedAt, run.createdAt])
  if (cancelling || starting) return <span className="execution-run-status" role="status">
    {uiAttribute(cancelling ? '正在停止…' : '启动中…')}
  </span>
  if (live) return <span className="execution-run-metric">{duration}</span>
  const total = executionUsageTotal(run, usage)
  const status = agentRunStatus(run)
  return <span className="execution-run-metric-group">
    {(run.status === 'failed' || run.status === 'cancelled') && <span className={`execution-run-status tone-${status.tone}`}>
      {uiAttribute(status.word)}{status.reason && status.reason !== '查看原因' && ` · ${uiAttribute(status.reason)}`}
    </span>}
    {total !== null ? <ExecutionUsagePopover run={run} usage={usage} total={total} />
      : <ExecutionDurationPopover run={run} />}
  </span>
}

function ExecutionCardChevron({ expanded }: { expanded: boolean }): JSX.Element {
  return <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={expanded ? 'm5 15 7-7 7 7' : 'm5 9 7 7 7-7'} />
  </svg>
}

function ExecutionBatchIcon(): JSX.Element {
  return <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 17l10 5 10-5" />
  </svg>
}

function ExecutionLocateIcon(): JSX.Element {
  return <svg className="execution-input-locate-icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 11V4h16v12h-6l-4 4v-4H8M2 12h8m-3-3 3 3-3 3" />
  </svg>
}

function ExecutionInputList({
  messageIds,
  messageById,
  previews,
  memberById,
  onRevealMessage
}: {
  messageIds: readonly string[]
  previews?: AgentRunView['inputPreviews']
  messageById: ReadonlyMap<string, ThreadMessageView>
  memberById: Map<string, ThreadSnapshot['members'][number]>
  onRevealMessage(messageId: string): void
}): JSX.Element {
  const { profile: currentUserProfile } = useCurrentUserProfile()
  return <ol className="execution-input-list">
    {messageIds.map((messageId) => {
      const preview = previews?.[messageId]
      const message = preview?.deleted ? undefined : messageById.get(messageId)
      const authorMember = message?.authorType === 'agent'
        ? memberById.get(message.authorId)
        : null
      const author = message
        ? message.authorType === 'agent'
          ? authorMember?.displayName ?? message.authorId
          : currentUserDisplayName(currentUserProfile)
        : uiAttribute('消息')
      const summary = preview?.deleted ? uiAttribute('原消息已删除')
        : preview ? preview.summary ?? uiAttribute('消息内容尚未载入')
          : message ? message.body || message.attachments.map((item) => item.displayName).join('、')
            : uiAttribute('消息内容尚未载入')
      return <li key={messageId}>
        {message?.authorType === 'agent'
          ? <MemberAvatar agentId={message.authorId} avatarRef={authorMember?.avatarRef ?? null}
              displayName={author} size="execution" decorative />
          : message
            ? <CurrentUserAvatar profile={currentUserProfile} className="execution-input-user" />
            : <span className="execution-input-placeholder" aria-hidden="true"><ExecutionBatchIcon /></span>}
        <div>
          <div><strong>{author}</strong>{!preview?.deleted && <button type="button" onClick={() => onRevealMessage(messageId)}>
            <ExecutionLocateIcon /><UiText zh={"定位原消息"} /></button>}</div>
          <p title={summary}>{summary}</p>
        </div>
      </li>
    })}
  </ol>
}

function ExecutionInputCountPopover({
  messageIds,
  messageById,
  previews,
  memberById,
  onRevealMessage,
  subject
}: {
  messageIds: readonly string[]
  previews?: AgentRunView['inputPreviews']
  messageById: ReadonlyMap<string, ThreadMessageView>
  memberById: Map<string, ThreadSnapshot['members'][number]>
  onRevealMessage(messageId: string): void
  subject: string
}): JSX.Element | null {
  if (messageIds.length <= 1) return null
  const label = uiAttribute("查看{0}的 {1} 条输入", String(subject), String(messageIds.length))
  return <Popover.Root>
    <Popover.Trigger asChild>
      <button className="execution-batch-count" type="button" aria-label={label} title={uiAttribute("{0} 条输入", String(messageIds.length))}>
        <ExecutionBatchIcon /><span>{messageIds.length}</span>
      </button>
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content
        className="compact-menu execution-input-popover"
        side="bottom"
        align="end"
        sideOffset={6}
        collisionPadding={12}
        aria-label={uiAttribute("{0}输入", String(subject))}
      >
        <div className="execution-input-popover-heading">
          <strong>{messageIds.length}<UiText zh={" 条输入"} /></strong>
          <span>{subject}</span>
        </div>
        <ExecutionInputList
          messageIds={messageIds}
          messageById={messageById}
          previews={previews}
          memberById={memberById}
          onRevealMessage={onRevealMessage}
        />
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>
}

function ExecutionDrawer({
  memberFast,
  placement,
  process,
  oneOnOne,
  overview,
  member,
  profile,
  installation,
  turns,
  messages,
  deliveries,
  progressByRunId,
  windowedEvidence,
  executionEventsByRunId,
  threadId,
  truncatedEvidenceByRunId,
  loadedEvidenceCountByRunId,
  runHistoryComplete,
  cancellingTurnIds,
  cancellingRunIds,
  confirmingRunIds,
  focusedRunId,
  focusRequest,
  onClose,
  onCancelAgentRun,
  memberById,
  onRevealMessage,
  onFileOpenError
}: {
  memberFast: ThreadMemberFastControls
  placement: ExecutionConsolePlacement
  process: AgentExecutionProcess
  oneOnOne: boolean
  overview: boolean
  member: ThreadSnapshot['members'][number] | null
  profile: AgentProfile | null
  installation: AdapterInstallation | null
  turns: ThreadSnapshot['turns']
  messages: ThreadMessageView[]
  deliveries: ThreadSnapshot['messageDeliveries']
  progressByRunId: Map<string, LiveExecutionProgress>
  windowedEvidence: boolean
  executionEventsByRunId: Map<string, LiveRuntimeEvent[]>
  threadId: string
  truncatedEvidenceByRunId: Map<string, AgentRunExecutionEvidenceView[]>
  loadedEvidenceCountByRunId: Map<string, number>
  runHistoryComplete: boolean
  cancellingTurnIds: ReadonlySet<string>
  cancellingRunIds: ReadonlySet<string>
  confirmingRunIds: ReadonlySet<string>
  focusedRunId: string | null
  focusRequest: ExecutionDrawerFocusRequest
  onClose(): void
  onCancelAgentRun(run: AgentRunView): Promise<void>
  memberById: Map<string, ThreadSnapshot['members'][number]>
  onRevealMessage(messageId: string): void
  onFileOpenError(message: string): void
}): JSX.Element {
  const client = useThreadClient()
  const mobile = useMobileLayout()
  const recovery = useEditingRecovery()
  const readStatus = useThreadRunStatus()
  const groupKey = `mobile-execution-groups:${threadId}:${process.agentId}`
  const [expandedGroups, setExpandedGroups] = useState<ReadonlySet<string>>(() => {
    try {
      const saved = mobile ? recovery?.get(groupKey) : null
      return new Set(Array.isArray(saved) ? saved.filter((key): key is string => typeof key === 'string') : [])
    } catch { return new Set() }
  })
  useEffect(() => { if (!mobile) setExpandedGroups(new Set()) }, [threadId, mobile])
  useEffect(() => { try { if (mobile) recovery?.set(groupKey, [...expandedGroups]) } catch { /* Optional disclosure memory must not block the editor. */ } }, [mobile, recovery, groupKey, expandedGroups])
  const groupState = useMemo(() => ({
    expanded: expandedGroups,
    change(keys: string[], expanded: boolean): void {
      setExpandedGroups(previous => {
        const next = new Set(previous)
        for (const key of keys) { if (expanded) next.add(key); else next.delete(key) }
        return next
      })
    }
  }), [expandedGroups])
  const fastControl = overview ? null : memberFast.get(process.agentId)
  const drawerRef = useRef<HTMLElement>(null)
  const drawerBodyRef = useRef<HTMLDivElement>(null)
  const [heightBounds, setHeightBounds] = useState<ExecutionDrawerHeightBounds | null>(null)
  const [preferredHeight, setPreferredHeight] = useState<number | null>(storedExecutionDrawerHeight)
  const [measuredHeight, setMeasuredHeight] = useState<number | null>(null)
  const [resizing, setResizing] = useState(false)
  const [dragHeight, setDragHeight] = useState<number | null>(null)
  const [submittingStopRunIds, setSubmittingStopRunIds] = useState<ReadonlySet<string>>(
    () => new Set()
  )
  const [activeEpochs, setActiveEpochs] = useState<ReadonlyMap<string, number>>(() => new Map())
  const recordActivity = useCallback((runId: string, epoch: number): void => {
    setActiveEpochs(current => current.get(runId) === epoch ? current : new Map(current).set(runId, epoch))
  }, [])
  const processRef = useRef(process)
  processRef.current = process
  const resolvedFocusedRun = process.runs.find((run) => run.id === focusedRunId)
    ?? preferredAgentProcessRun(process.runs)
  const resolvedFocusedRunId = resolvedFocusedRun?.id ?? null
  const focusedRunIsHistory = Boolean(resolvedFocusedRun && !NON_TERMINAL_RUNS.has(resolvedFocusedRun.status))
  const [expandedRunIds, setExpandedRunIds] = useState<ReadonlySet<string>>(
    () => new Set(resolvedFocusedRunId ? [resolvedFocusedRunId] : [])
  )
  const [expandedQueueAgents, setExpandedQueueAgents] = useState<ReadonlySet<string>>(
    () => new Set()
  )
  const [historyOpen, setHistoryOpen] = useState(focusedRunIsHistory)
  const messageById = useMemo(
    () => new Map(messages.map((message) => [message.id, message])),
    [messages]
  )
  const newestFirstRuns = useMemo(() => process.runs.slice().sort((left, right) =>
    right.createdAt.localeCompare(left.createdAt) || right.id.localeCompare(left.id)
  ), [process.runs])
  const metricsVisibility = useExecutionMetricsVisibility(drawerRef)
  const metrics = useExecutionMetrics(client, threadId, process.agentId, {
    ...metricsVisibility, runs: newestFirstRuns, expandedRunIds
  })
  const usageByRunId = useMemo(() => new Map(metrics?.runs.map((run) => [run.agentRunId, run]) ?? []), [metrics])
  const currentConversationId = newestFirstRuns[0]?.conversationId ?? null
  const sessionContext = overview || !currentConversationId ? null
    : metrics?.sessions.find((session) => session.conversationId === currentConversationId
        && session.agentId === process.agentId) ?? null
  const currentRuns = newestFirstRuns.filter((run) =>
    NON_TERMINAL_RUNS.has(run.status)
  )
  const deliveryQueueBatches = executionDeliveryQueueBatches(process.waitingDeliveries)
  const historyRuns = newestFirstRuns.filter((run) => !NON_TERMINAL_RUNS.has(run.status))
  const latestRun = resolvedFocusedRun ?? currentRuns[0] ?? null
  const latestProgress = latestRun
    ? progressByRunId.get(latestRun.id)
    : undefined
  const progressFollowKey = JSON.stringify([
    latestRun?.status ?? null,
    latestRun?.waitReason ?? null,
    windowedEvidence ? latestRun?.executionEvidenceCount : latestProgress?.items ?? []
  ])
  const followedProgressKey = useRef(progressFollowKey)
  const followingLatestRef = useRef(false)
  const resumeFollowingLatestFrames = useRef<[number, number] | null>(null)
  const [followingLatest, setFollowingLatestState] = useState(false)
  const [latestRequest, setLatestRequest] = useState(0)
  const [hasNewer, setHasNewer] = useState(false)
  const latestContext = useMemo(() => ({
    runId: latestRun?.id ?? null, request: latestRequest, setHasNewer
  }), [latestRun?.id, latestRequest])
  const setFollowingLatest = (following: boolean): void => {
    followingLatestRef.current = following
    if (drawerBodyRef.current) drawerBodyRef.current.dataset.followingLatest = String(following)
    setFollowingLatestState((current) => current === following ? current : following)
  }
  useShortcutAction('latest', target => {
    if (!(target instanceof Node) || !drawerRef.current?.contains(target) || !drawerRef.current.getClientRects().length) return false
    setFollowingLatest(Boolean(latestRun && NON_TERMINAL_RUNS.has(latestRun.status)))
    setLatestRequest(request => request + 1)
    const body = drawerBodyRef.current
    if (body) {
      body.dispatchEvent(new Event('execution-return-latest'))
      delete body.dataset.executionAnchorKey
      scrollExecutionDrawerToLatest(body)
    }
  }, true, 100)
  const resumeFollowingLatestAfterReadingInteraction = (): void => {
    if (resumeFollowingLatestFrames.current) {
      window.cancelAnimationFrame(resumeFollowingLatestFrames.current[0])
      window.cancelAnimationFrame(resumeFollowingLatestFrames.current[1])
    }
    const firstFrame = window.requestAnimationFrame(() => {
      const secondFrame = window.requestAnimationFrame(() => {
        resumeFollowingLatestFrames.current = null
        const body = drawerBodyRef.current
        if (!body || !latestRun || !NON_TERMINAL_RUNS.has(latestRun.status)) return
        if (executionDrawerIsNearBottom(body.scrollTop, body.scrollHeight, body.clientHeight, 1)) {
          setFollowingLatest(true)
        }
      })
      resumeFollowingLatestFrames.current = [firstFrame, secondFrame]
    })
    resumeFollowingLatestFrames.current = [firstFrame, firstFrame]
  }
  const markExecutionReadingIntent = (): void => {
    const body = drawerBodyRef.current
    if (body) body.dataset.executionReadingIntent = String(window.performance.now())
  }
  const finishExecutionReadingInteraction = (): void => {
    markExecutionReadingIntent()
    resumeFollowingLatestAfterReadingInteraction()
  }
  useEffect(() => () => {
    if (!resumeFollowingLatestFrames.current) return
    window.cancelAnimationFrame(resumeFollowingLatestFrames.current[0])
    window.cancelAnimationFrame(resumeFollowingLatestFrames.current[1])
  }, [])
  useExecutionDisclosureAnchor(drawerBodyRef, `${threadId}:${process.agentId}`, () => setFollowingLatest(false))
  const appliedHeight = placement !== 'bottom' ? null : dragHeight ?? (preferredHeight !== null && heightBounds
    ? clampExecutionDrawerHeight(preferredHeight, heightBounds)
    : null)

  const applyPreferredHeight = useCallback((height: number): void => {
    const bounds = heightBounds ?? {
      min: EXECUTION_DRAWER_HARD_MIN_HEIGHT,
      max: EXECUTION_DRAWER_MAX_HEIGHT
    }
    const nextHeight = clampExecutionDrawerHeight(height, bounds)
    setPreferredHeight(nextHeight)
    persistExecutionDrawerHeight(nextHeight)
  }, [heightBounds])

  const resetPreferredHeight = useCallback((): void => {
    drawerRef.current?.style.removeProperty('--execution-reading-height')
    setPreferredHeight(null)
    persistExecutionDrawerHeight(null)
  }, [])

  const heightSplitter = useCollapsibleSplitter({
    size: appliedHeight ?? measuredHeight ?? heightBounds?.min ?? EXECUTION_DRAWER_HARD_MIN_HEIGHT,
    collapsed: false, minimum: heightBounds?.min ?? EXECUTION_DRAWER_HARD_MIN_HEIGHT,
    maximum: heightBounds?.max ?? EXECUTION_DRAWER_MAX_HEIGHT, axis: 'y', direction: -1,
    disabled: placement !== 'bottom' || !heightBounds, scopeKey: `${threadId}:${process.agentId}`,
    readSize: () => drawerRef.current?.offsetHeight ?? heightBounds?.min ?? EXECUTION_DRAWER_HARD_MIN_HEIGHT,
    scale: () => splitterScale(drawerRef.current, 'y'),
    capture: () => undefined,
    onPreview: setDragHeight,
    onCommit: height => { setDragHeight(null); applyPreferredHeight(height) },
    onCollapse: () => { setDragHeight(null); onClose() },
    onCancel: () => setDragHeight(null),
    onActiveChange: setResizing
  })

  const handleResizeKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (heightSplitter.active) return
    const bounds = heightBounds
    if (!bounds) return
    const currentHeight = preferredHeight
      ?? measuredHeight
      ?? drawerRef.current?.getBoundingClientRect().height
      ?? bounds.min
    let nextHeight: number | null = null
    switch (event.key) {
      case 'Delete':
      case 'Backspace':
        event.preventDefault()
        onClose()
        return
      case 'ArrowUp':
      case 'ArrowRight':
        nextHeight = currentHeight + EXECUTION_DRAWER_KEYBOARD_STEP
        break
      case 'ArrowDown':
      case 'ArrowLeft':
        nextHeight = currentHeight - EXECUTION_DRAWER_KEYBOARD_STEP
        break
      case 'PageUp':
        nextHeight = currentHeight + EXECUTION_DRAWER_KEYBOARD_PAGE_STEP
        break
      case 'PageDown':
        nextHeight = currentHeight - EXECUTION_DRAWER_KEYBOARD_PAGE_STEP
        break
      case 'Home':
        nextHeight = bounds.min
        break
      case 'End':
        nextHeight = bounds.max
        break
      case 'Enter':
      case ' ':
        event.preventDefault()
        resetPreferredHeight()
        return
      default:
        return
    }
    event.preventDefault()
    applyPreferredHeight(nextHeight)
  }

  useLayoutEffect(() => {
    const drawer = drawerRef.current
    if (placement !== 'bottom') {
      setHeightBounds(null)
      setMeasuredHeight(null)
      return undefined
    }
    if (!drawer) return undefined
    let timelinePane: HTMLElement | null = null
    let runPulse: HTMLElement | null = null
    let observer: ResizeObserver | null = null
    const measure = (): void => {
      if (!timelinePane) return
      const nextBounds = executionDrawerHeightBounds(
        timelinePane.clientHeight,
        runPulse?.getBoundingClientRect().height ?? 0,
        window.innerHeight
      )
      setHeightBounds((current) => current
        && current.min === nextBounds.min
        && current.max === nextBounds.max
        ? current
        : nextBounds)
      const nextMeasuredHeight = Math.round(drawer.getBoundingClientRect().height)
      setMeasuredHeight((current) => current === nextMeasuredHeight ? current : nextMeasuredHeight)
    }
    const frame = window.requestAnimationFrame(() => {
      timelinePane = drawer.closest<HTMLElement>('.timeline-pane')
      if (!timelinePane) return
      runPulse = timelinePane.querySelector<HTMLElement>('.run-pulse')
      measure()
      observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
      observer?.observe(timelinePane)
      observer?.observe(drawer)
      if (runPulse) observer?.observe(runPulse)
      window.addEventListener('resize', measure)
    })
    return () => {
      window.cancelAnimationFrame(frame)
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [placement])

  useLayoutEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const drawer = drawerRef.current
      if (drawer) setMeasuredHeight(Math.round(drawer.getBoundingClientRect().height))
      if (followingLatestRef.current && drawerBodyRef.current) {
        scrollExecutionDrawerToLatest(drawerBodyRef.current)
      }
    })
    return () => window.cancelAnimationFrame(frame)
  }, [appliedHeight])

  useEffect(() => {
    if (placement !== 'bottom') return
    const drawer = drawerRef.current
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return
      if (
        event.key === 'Escape'
        && event.target instanceof Element
        && event.target.closest('.tool-call-result-scroll')
      ) return
      if (event.key === 'Escape' && drawerRef.current?.contains(document.activeElement)) {
        event.preventDefault()
        onClose()
      }
    }
    drawer?.addEventListener('keydown', handleKeyDown)
    return () => {
      drawer?.removeEventListener('keydown', handleKeyDown)
    }
  }, [onClose, placement])

  useLayoutEffect(() => {
    const requestedRunId = focusedRunId
      && processRef.current.runs.some((run) => run.id === focusedRunId)
      ? focusedRunId
      : preferredAgentProcessRun(processRef.current.runs)?.id ?? null
    const runId = requestedRunId
    drawerBodyRef.current?.dispatchEvent(new Event('execution-return-latest'))
    if (!runId) return undefined
    const run = processRef.current.runs.find((candidate) => candidate.id === runId) ?? null
    const followLatest = Boolean(run && NON_TERMINAL_RUNS.has(run.status))
    if (run && !followLatest) setHistoryOpen(true)
    followedProgressKey.current = progressFollowKey
    setExpandedRunIds((current) => current.has(runId) ? current : new Set(current).add(runId))
    setFollowingLatest(followLatest)
    const frame = window.requestAnimationFrame(() => {
      const target = drawerRef.current?.querySelector<HTMLElement>(
        `[data-agent-run-id="${CSS.escape(runId)}"]`
      )
      const body = drawerBodyRef.current
      if (followLatest && body) scrollExecutionDrawerToLatest(body)
      else target?.scrollIntoView({ block: 'start' })
      if (focusRequest.moveDomFocus) target?.focus({ preventScroll: true })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [focusRequest.sequence, process.agentId])

  useLayoutEffect(() => {
    if (!followingLatestRef.current || !latestRun) return undefined
    if (followedProgressKey.current === progressFollowKey) return undefined
    followedProgressKey.current = progressFollowKey
    const terminal = !NON_TERMINAL_RUNS.has(latestRun.status)
    const frame = window.requestAnimationFrame(() => {
      const body = drawerBodyRef.current
      if (body && followingLatestRef.current) scrollExecutionDrawerToLatest(body)
      if (terminal) setFollowingLatest(false)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [progressFollowKey, latestRun?.id])

  const displayName = overview
    ? uiAttribute('全部队员')
    : member?.displayName ?? profile?.displayName ?? process.agentId
  const drawerTitle = overview
    ? uiAttribute('总览')
    : executionDrawerTitle(displayName, profile?.runtimeConfiguration?.adapterKind ?? null)
  const runtimeConfiguration = profile?.runtimeConfiguration
    ? memberRuntimeConfigurationPresentation(profile.runtimeConfiguration, installation)
    : null
  const accessibleHeight = Math.round(
    appliedHeight ?? measuredHeight ?? heightBounds?.min ?? EXECUTION_DRAWER_HARD_MIN_HEIGHT
  )
  const accessibleBounds = heightBounds ?? {
    min: EXECUTION_DRAWER_HARD_MIN_HEIGHT,
    max: EXECUTION_DRAWER_MAX_HEIGHT
  }
  const defaultMaxHeight = heightBounds && typeof window !== 'undefined'
    ? defaultExecutionDrawerMaxHeight(window.innerWidth, window.innerHeight, heightBounds)
    : null
  const drawerStyle: CSSProperties | undefined = placement !== 'bottom'
    ? undefined
    : appliedHeight === null
      ? defaultMaxHeight === null ? undefined : { maxHeight: defaultMaxHeight }
      : { height: appliedHeight, minHeight: appliedHeight, maxHeight: appliedHeight }

  const toggleRun = (runId: string): void => {
    setExpandedRunIds((current) => {
      const next = new Set(current)
      if (next.has(runId)) next.delete(runId)
      else next.add(runId)
      return next
    })
  }

  const stopRun = (run: AgentRunView): void => {
    setSubmittingStopRunIds((current) => new Set(current).add(run.id))
    void onCancelAgentRun(run).finally(() => {
      setSubmittingStopRunIds((current) => {
        if (!current.has(run.id)) return current
        const next = new Set(current)
        next.delete(run.id)
        return next
      })
    })
  }

  const runStopState = (run: AgentRunView): AgentRunStopViewState => {
    const owningTurn = turns.find((turn) => turn.id === run.threadTurnId) ?? null
    return agentRunStopViewState(run, owningTurn, {
      cancelling: cancellingRunIds.has(run.id)
        || submittingStopRunIds.has(run.id)
        || run.cancelRequestedAt !== null,
      confirming: confirmingRunIds.has(run.id),
      turnCancelling: run.threadTurnId !== null && cancellingTurnIds.has(run.threadTurnId)
    })
  }

  const renderRunCard = (run: AgentRunView): JSX.Element => {
    const cancelling = NON_TERMINAL_RUNS.has(run.status) && (
      (run.threadTurnId !== null && cancellingTurnIds.has(run.threadTurnId))
      || cancellingRunIds.has(run.id)
      || submittingStopRunIds.has(run.id)
      || run.cancelRequestedAt !== null
    )
    const focused = run.id === resolvedFocusedRunId
    const expanded = expandedRunIds.has(run.id)
    const hasCurrentActivity = activeEpochs.get(run.id) === run.executionEpoch
      || agentRunHasCurrentActivity(run, executionEventsByRunId.get(run.id) ?? [])
    const state = readStatus(run, cancelling)
    const stateShape = runPulseStateShape(run, state)
    const starting = state.word === '执行中' && agentRunIsStarting(run, hasCurrentActivity)
    const sourceMessage = executionTriggerMessage(run, turns, messageById)
    const inputMessageIds = executionRunInputMessageIds(run, turns)
    const summary = executionMessageSummary(sourceMessage, run)
    const runMember = memberById.get(run.agentId)
    const runMemberName = runMember?.displayName ?? run.agentId
    const stopState = runStopState(run)
    const contentId = `execution-run-content-${run.id}`
    return (
      <li
        className={`execution-process-stage status-${starting ? 'starting' : run.status}${cancelling ? ' is-stopping' : ''}${focused ? ' is-focused' : ''}`}
        data-agent-run-id={run.id}
        key={run.id}
        tabIndex={-1}
        aria-current={focused ? 'step' : undefined}
        aria-label={[runMemberName, uiAttribute(state.word), summary].join(uiAttribute('，'))}
      >
        <span className={`execution-process-node tone-${state.tone} state-${stateShape}`} aria-hidden="true">
          <ExecutionStatusGlyph status={stateShape} />
        </span>
        <article className="execution-process-card">
          <header className="execution-run-card-header">
            <h3 className="execution-run-heading">
              {starting ? (<span className="execution-run-toggle is-starting" title={`${runMemberName} · ${summary}`}>
                  {overview && <MemberAvatar agentId={run.agentId} avatarRef={runMember?.avatarRef ?? null}
                    displayName={runMemberName} size="execution" decorative />}
                  <span className="execution-run-summary">{summary}</span>
                </span>) : (<button
                className="execution-run-toggle"
                type="button"
                aria-expanded={expanded}
                aria-controls={contentId}
                title={`${runMemberName} · ${summary}`}
                onClick={() => toggleRun(run.id)}
              >
                {overview && <MemberAvatar agentId={run.agentId} avatarRef={runMember?.avatarRef ?? null}
                  displayName={runMemberName} size="execution" decorative />}
                <span className="execution-run-summary">{summary}</span>
              </button>)}
            </h3>
            <ExecutionInputCountPopover
              messageIds={inputMessageIds}
              messageById={messageById}
              previews={run.inputPreviews}
              memberById={memberById}
              onRevealMessage={onRevealMessage}
              subject={uiAttribute("本次执行")}
            />
            <span className="execution-run-trailing">
              <ExecutionRunMetric run={run} cancelling={cancelling} starting={starting}
                threadId={threadId} windowedEvidence={windowedEvidence} liveRevision={executionEventsByRunId.get(run.id)}
                hasCurrentActivity={hasCurrentActivity} onActivity={recordActivity} usage={usageByRunId.get(run.id)?.executionEpoch === run.executionEpoch
                ? usageByRunId.get(run.id)! : null} />
              <span className="execution-run-operations">
                {!starting && (<button type="button" aria-label={expanded ? uiAttribute("收起卡片") : uiAttribute("展开卡片")} aria-expanded={expanded}
                  aria-controls={contentId} onClick={() => toggleRun(run.id)}>
                  <ExecutionCardChevron expanded={expanded} />
                </button>)}
                {run.canContinue && (
                  <ContinueAgentRunButton threadId={threadId} agentRunId={run.id} failed={run.status === 'failed'} onError={onFileOpenError} />
                )}
                {(stopState === 'available' || stopState === 'confirming') && (
                  <button className="is-danger" type="button" aria-label={uiAttribute("停止{0}的本次执行", String(runMemberName))}
                    title={uiAttribute("停止本次执行")} disabled={stopState !== 'available'} onClick={() => stopRun(run)}>
                    <ExecutionStopIcon />
                  </button>
                )}
              </span>
            </span>
          </header>
          <div id={contentId} hidden={starting || !expanded}>
            <RunExecutionDisclosure
              run={run}
              windowedEvidence={windowedEvidence}
              liveRevision={executionEventsByRunId.get(run.id)}
              progress={progressByRunId.get(run.id)}
              threadId={threadId}
              truncatedEvidence={truncatedEvidenceByRunId.get(run.id)}
              loadedEvidenceCount={loadedEvidenceCountByRunId.get(run.id) ?? 0}
              cancelling={cancelling}
              focused={focused}
              expanded={expanded}
              hideSummary
              onFileOpenError={onFileOpenError}
            />
            <AgentRunDeliveryRecipients
              sourceAgentRunId={run.id}
              deliveries={deliveries}
              memberById={memberById}
            />
          </div>
        </article>
      </li>
    )
  }

  const renderDeliveryQueueBatch = (batch: ExecutionDeliveryQueueBatch): JSX.Element => {
    const expansionKey = `delivery:${batch.deliveries[0].id}`
    const expanded = expandedQueueAgents.has(expansionKey)
    const runMember = memberById.get(batch.agentId)
    const runMemberName = runMember?.displayName ?? batch.agentId
    const queue = executionDeliveryQueuePresentation(process, batch.agentId, oneOnOne)
    const queueLabel = queue.label ? uiAttribute(queue.label) : ''
    const queueDetail = queue.detail ? uiAttribute(queue.detail) : undefined
    const sourceMessage = messageById.get(batch.messageIds[0]) ?? null
    const summary = sourceMessage
      ? sourceMessage.body.trim().replace(/\s+/gu, ' ')
        || sourceMessage.attachments.map((item) => item.displayName).join('、')
        || uiAttribute(queue.blocked ? '排队消息' : '待处理消息')
      : uiAttribute(queue.blocked ? '排队消息' : '待处理消息')
    const contentId = `execution-delivery-queue-content-${batch.deliveries[0].id}`
    const toggle = (): void => setExpandedQueueAgents((current) => {
      const next = new Set(current)
      if (next.has(expansionKey)) next.delete(expansionKey)
      else next.add(expansionKey)
      return next
    })
    return (
      <li className={`execution-process-stage status-${queue.blocked ? 'queued' : 'preparing'}`} data-delivery-queue-agent-id={batch.agentId}
        key={`delivery-queue:${batch.deliveries[0].id}`}>
        <span className={`execution-process-node tone-neutral state-${queue.blocked ? 'queued' : 'running'}`} aria-hidden="true">
          <ExecutionStatusGlyph status={queue.blocked ? 'queued' : 'running'} />
        </span>
        <article className="execution-process-card">
          <header className="execution-run-card-header">
            <h3 className="execution-run-heading">
              <button className="execution-run-toggle" type="button" aria-expanded={expanded}
                aria-controls={contentId} title={`${runMemberName} · ${summary}`} onClick={toggle}>
                {overview && <MemberAvatar agentId={batch.agentId} avatarRef={runMember?.avatarRef ?? null}
                  displayName={runMemberName} size="execution" decorative />}
                <span className="execution-run-summary">{summary}</span>
              </button>
            </h3>
            <ExecutionInputCountPopover
              messageIds={batch.messageIds}
              messageById={messageById}
              memberById={memberById}
              onRevealMessage={onRevealMessage}
              subject={uiAttribute(queue.blocked ? '排队消息' : '待处理消息')}
            />
            <span className="execution-run-trailing">
              <span className="execution-run-status" title={queueDetail}>{queueLabel}</span>
              <span className="execution-run-operations">
                <button type="button" aria-label={expanded ? uiAttribute(queue.blocked ? '收起排队消息' : '收起待处理消息') : uiAttribute(queue.blocked ? '展开排队消息' : '展开待处理消息')}
                  aria-expanded={expanded} aria-controls={contentId} onClick={toggle}>
                  <ExecutionCardChevron expanded={expanded} />
                </button>
              </span>
            </span>
          </header>
          <div className="execution-queue-inputs" id={contentId} hidden={!expanded}>
            <ExecutionInputList messageIds={batch.messageIds} messageById={messageById}
              memberById={memberById} onRevealMessage={onRevealMessage} />
          </div>
        </article>
      </li>
    )
  }

  const currentEntries = [
    ...currentRuns.map((run) => ({ kind: 'run' as const, createdAt: run.createdAt, id: run.id, run })),
    ...deliveryQueueBatches.map((batch) => ({
      kind: 'delivery_queue' as const,
      createdAt: batch.createdAt,
      id: batch.deliveries[0].id,
      batch
    }))
  ].sort((left, right) =>
    right.createdAt.localeCompare(left.createdAt) || right.id.localeCompare(left.id)
  )

  return (
    <section
      id="agent-execution-drawer"
      ref={drawerRef}
      className={`execution-drawer execution-drawer-${placement}${placement === 'right' ? ' execution-drawer-inspector' : ''}${(preferredHeight !== null || dragHeight !== null) && placement === 'bottom' ? ' is-user-sized' : ''}${resizing ? ' is-resizing' : ''}`}
      role="region"
      aria-labelledby="execution-drawer-title"
      tabIndex={-1}
      data-placement={placement}
      data-layout-ready={placement !== 'bottom' || heightBounds !== null ? 'true' : 'false'}
      data-user-sized={preferredHeight !== null && placement === 'bottom' ? 'true' : 'false'}
      style={drawerStyle}
    >
      {placement === 'bottom' && (
        <div
          className="execution-drawer-resize-handle"
          role="separator"
          aria-label={uiAttribute("调整执行详情高度")}
          aria-orientation="horizontal"
          aria-valuemin={heightSplitter.active ? 0 : accessibleBounds.min}
          aria-valuemax={accessibleBounds.max}
          aria-valuenow={accessibleHeight}
          aria-valuetext={uiAttribute("{0} 像素；上下方向键调整，Enter 恢复默认高度", String(accessibleHeight))}
          tabIndex={0}
          title={uiAttribute("上下拖动调整，最矮处继续向下内推直接收起；Enter 恢复默认高度；Delete 收起；Escape 取消拖动")}
          {...heightSplitter.handlers}
          onKeyDown={handleResizeKeyDown}
          onDoubleClick={() => { heightSplitter.cancel(); resetPreferredHeight() }}
        ><SplitterFeedback phase={heightSplitter.phase} target={heightSplitter.target} label={uiAttribute('继续拖动收起执行详情')} /></div>
      )}
        <header className={`execution-drawer-header${overview ? ' is-overview' : ''}`}>
          <div className="execution-drawer-agent">
            {overview
              ? <ExecutionOverviewMark className="execution-overview-mark" />
              : <MemberAvatar
                  agentId={process.agentId}
                  avatarRef={member?.avatarRef ?? profile?.avatarRef ?? null}
                  displayName={displayName}
                  size="list"
                  decorative
                />}
            <div>
              <div className="execution-drawer-title-line">
                <h2 id="execution-drawer-title">{drawerTitle}</h2>
                {(runtimeConfiguration || fastControl) && (
                  <span className="execution-config-line">
                    {runtimeConfiguration && (
                      <span className="execution-model-params" title={runtimeConfiguration.summary}>{runtimeConfiguration.summary}</span>
                    )}
                    {fastControl?.value && <span className="execution-drawer-fast-slot">
                      <ThreadMemberFastToggle value={fastControl.value} displayName={displayName}
                        pending={fastControl.pending} onToggle={next => { void memberFast.save(process.agentId, next) }} />
                    </span>}
                  </span>
                )}
              </div>
            </div>
          </div>
          {!overview && <span className="execution-header-metrics">
            <ExecutionContextPopover context={sessionContext} />
          </span>}
        </header>
        <div
          ref={drawerBodyRef}
          className="execution-drawer-body"
          aria-label={overview ? uiAttribute("全部队员的执行总览") : uiAttribute("{0}的连续执行历史", String(displayName))}
          data-following-latest={followingLatest ? 'true' : 'false'}
          onWheelCapture={finishExecutionReadingInteraction}
          onPointerDownCapture={markExecutionReadingIntent}
          onPointerMoveCapture={(event) => {
            if (event.buttons !== 0) markExecutionReadingIntent()
          }}
          onPointerUpCapture={finishExecutionReadingInteraction}
          onKeyDownCapture={markExecutionReadingIntent}
          onKeyUpCapture={finishExecutionReadingInteraction}
          onScroll={(event) => {
            const body = event.currentTarget
            if (body.dataset.executionDisclosureAnchor === 'true') return
            if (body.dataset.executionAdjustedTop !== undefined
              && Math.abs(Number(body.dataset.executionAdjustedTop) - body.scrollTop) < 1) return
            if (body.scrollHeight - body.clientHeight <= 1) return
            const eligible = Boolean(
              latestRun && NON_TERMINAL_RUNS.has(latestRun.status)
            )
            const nearBottom = executionDrawerIsNearBottom(
              body.scrollTop,
              body.scrollHeight,
              body.clientHeight
            )
            if (!eligible || !nearBottom) setFollowingLatest(false)
          }}
        >
          <ExecutionLatestContext.Provider value={latestContext}>
          <ExecutionReadingContext.Provider value={setFollowingLatest}>
          <ExecutionToolGroupStateContext.Provider value={groupState}>
          {currentEntries.length > 0 && <section aria-label={uiAttribute("当前执行与排队")}>
            <ol className="execution-process-timeline">{currentEntries.map((entry) =>
              entry.kind === 'run'
                ? renderRunCard(entry.run)
                : renderDeliveryQueueBatch(entry.batch)
            )}</ol>
          </section>}
          {(historyRuns.length > 0 || !runHistoryComplete) && <section className={`execution-history-section${currentEntries.length === 0 ? ' is-first' : ''}`} aria-label={uiAttribute("执行历史")}>
            <button className="execution-history-toggle" type="button" aria-expanded={historyOpen}
              aria-controls={`execution-history-${process.agentId}`} onClick={() => setHistoryOpen((open) => !open)}>
              <ExecutionCardChevron expanded={historyOpen} />
              <span><UiText zh={"执行历史"} /></span>
              {historyRuns.length > 0 && <span className="execution-history-count">{historyRuns.length}</span>}
            </button>
            <div className="execution-history-list" id={`execution-history-${process.agentId}`} hidden={!historyOpen}>
              {historyRuns.length > 0
                ? <ol className="execution-process-timeline">{historyRuns.map(renderRunCard)}</ol>
                : <div className="execution-current-empty"><UiText zh={"暂无执行历史"} /></div>}
              {!runHistoryComplete && <p className="execution-history-partial"><UiText zh={"更早执行尚未载入"} /></p>}
            </div>
          </section>}
          {executionEmptyStateShouldRender(
            currentEntries.length,
            historyRuns.length,
            runHistoryComplete
          )
            && <div className="execution-current-empty"><UiText zh={"当前没有执行"} /></div>}
          <div className="execution-reading-space" aria-hidden="true" />
          </ExecutionToolGroupStateContext.Provider>
          </ExecutionReadingContext.Provider>
          </ExecutionLatestContext.Provider>
        </div>
        <ReturnToLatest
          viewportRef={drawerBodyRef}
          ownerKey={threadId + ':' + process.agentId}
          contentRevision={latestRun ? latestRun.id + ':' + latestRun.executionEvidenceCount + ':' + latestRun.updatedAt : null}
          scope="execution"
          hasNewer={hasNewer}
          onLatest={() => {
            setFollowingLatest(Boolean(latestRun && NON_TERMINAL_RUNS.has(latestRun.status)))
            setLatestRequest((request) => request + 1)
            const body = drawerBodyRef.current
            if (body) {
              body.dispatchEvent(new Event('execution-return-latest'))
              delete body.dataset.executionAnchorKey
            }
          }}
        />
    </section>
  )
}

function ThreadMessageDeliveryFooter({
  deliveries,
  memberById,
  onActivateMemberMention
}: {
  deliveries: MessageDeliveryView[]
  onReconcile?(deliveryId: string): Promise<string>
  memberById: Map<string, ThreadSnapshot['members'][number]>
  onActivateMemberMention(
    agentId: string,
    trigger: HTMLElement,
    focusPanel: boolean
  ): void
}): JSX.Element | null {
  const publicDeliveries = deliveries.filter(isPublicA2aDelivery)
  if (publicDeliveries.length === 0) return null
  const ordered = publicDeliveries.slice().sort((left, right) =>
    left.recipientCanonicalPosition - right.recipientCanonicalPosition
  )
  return (
    <footer className="message-delivery-footer" aria-label={uiAttribute("消息发送对象")}>
      <span className="message-delivery-handoff-rail" aria-hidden="true" />
      <span className="message-delivery-label"><UiText zh={"发送给"} /></span>
      <span className="message-delivery-recipients">
        {ordered.map((delivery, index) => {
          const recipient = memberById.get(delivery.recipientAgentId)
          const available = Boolean(
            recipient
            && recipient.membershipStatus === 'active'
            && recipient.profilePresence !== 'removed'
          )
          const displayName = recipient?.displayName ?? delivery.recipientAgentId
          const showMemberProfile = (
            trigger: HTMLElement,
            respectTextSelection: boolean,
            focusPanel: boolean
          ): void => {
            if (!available) return
            if (respectTextSelection && window.getSelection()?.toString()) return
            onActivateMemberMention(delivery.recipientAgentId, trigger, focusPanel)
          }
          return (
            <span className="message-delivery-recipient-group" key={delivery.id}>
              {index > 0 && <span className="message-delivery-recipient-separator" aria-hidden="true">、</span>}
              <span
                className={`message-delivery-recipient-name message-mention-token${available ? ' is-interactive' : ' is-unavailable'}`}
                data-agent-id={delivery.recipientAgentId}
                role={available ? 'button' : undefined}
                tabIndex={available ? 0 : undefined}
                aria-label={available ? uiAttribute("查看{0}的基础信息", String(displayName)) : undefined}
                aria-haspopup={available ? 'dialog' : undefined}
                aria-expanded={available ? false : undefined}
                title={available ? uiAttribute("查看{0}的基础信息", String(displayName)) : uiAttribute("该队员已不可用")}
                onClick={(event) => showMemberProfile(event.currentTarget, true, false)}
                onKeyDown={(event) => {
                  if ((event.key !== 'Enter' && event.key !== ' ') || !available) return
                  event.preventDefault()
                  showMemberProfile(event.currentTarget, false, true)
                }}
              >
                @{displayName}
              </span>
            </span>
          )
        })}
      </span>
    </footer>
  )
}

const receiptWords = ['已收到', '发送中', '待发送', '排队中', '未确认送达', '已停止', '执行失败'] as const

function UserMessageDeliveryReceipt({
  deliveries, allRuns, resultRowByRunId, onReconcile,
  message,
  runs,
  memberById,
  onOpenExecution
}: {
  message: ThreadMessageView
  runs: AgentRunView[]
  allRuns: AgentRunView[]
  deliveries: MessageDeliveryView[]
  resultRowByRunId: ReadonlyMap<string, string>
  onReconcile?(deliveryId: string): Promise<string>
  memberById: Map<string, ThreadSnapshot['members'][number]>
  onOpenExecution(run: AgentRunView, trigger: HTMLButtonElement): void
}): JSX.Element | null {
  const readStatus = useThreadRunStatus()
  const [checking, setChecking] = useState<string | null>(null)
  const [checkResult, setCheckResult] = useState<string | null>(null)
  if (message.id.startsWith('optimistic:') || message.addressedAgentIds.length === 0) return null
  const runByAgentId = new Map<string, AgentRunView>()
  for (const run of runs.slice().sort((left, right) => right.createdAt.localeCompare(left.createdAt))) {
    if (!runByAgentId.has(run.agentId)) runByAgentId.set(run.agentId, run)
  }
  const ordered = message.addressedAgentIds.map((agentId) => {
    const candidates = deliveries.filter(item => item.recipientAgentId === agentId)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    const delivery = candidates[0]
    const boundRun = allRuns.find(r => r.id === delivery?.targetAgentRunId)
    const latestRun = runByAgentId.get(agentId)
    let run = delivery?.requestedMode === 'steer' ? boundRun ?? latestRun ?? null
      : latestRun && (!boundRun || latestRun.createdAt >= boundRun.createdAt) ? latestRun : boundRun ?? null
    if (delivery?.status === 'waiting' && delivery.requestedMode !== 'steer') {
      const runDelivery = deliveries.find(item => item.targetAgentRunId === run?.id)
      if (!run || delivery.createdAt >= (runDelivery?.createdAt ?? run.createdAt)) run = null
    }
    // Classify each target once. A Steer receipt describes delivery, even when
    // its target Run later finishes; ordinary targets describe execution.
    const steer = delivery?.requestedMode === 'steer'
    let word: string
    if (run && !steer) word = readStatus(run).word
    else if (steer && delivery.inputDeliveryStatus === 'accepted') word = '已收到'
    else if (delivery?.inputDeliveryStatus === 'delivery_unknown') word = '未确认送达'
    else if (delivery?.status === 'failed' || run?.status === 'failed') word = '执行失败'
    else if (delivery?.status === 'cancelled' || run?.status === 'cancelled') word = '已停止'
    else if (steer) word = delivery.dispatchPhase === 'attempting' ? '发送中' : '待发送'
    else if (delivery?.status === 'settled') word = '已完成'
    else word = delivery && deliveryWaitsForPreviousRun(delivery, allRuns) ? '排队中' : ''
    const counted = steer || (!run ? Boolean(word) && word !== '已完成'
      : (word === '执行失败' || word === '已停止') && !resultRowByRunId.has(run.id))
    return { agentId, delivery, run, word, counted }
  }).filter(item => item.run !== null || item.delivery !== undefined)
  const counts = new Map<string, number>()
  for (const { counted, word } of ordered) {
    if (counted) counts.set(word, (counts.get(word) ?? 0) + 1)
  }
  if (counts.size === 0) return null
  const multiRecipient = message.addressedAgentIds.length > 1
  const labelFor = (word: typeof receiptWords[number]): string => {
    const count = counts.get(word)
    if (!count) return ''
    if (multiRecipient) return uiAttribute(`${word} {0}`, count)
    if (word === '已收到') return uiAttribute('{0}已收到', memberById.get(ordered[0].agentId)?.displayName ?? ordered[0].agentId)
    return uiAttribute(word)
  }
  const ordinaryLabels = receiptWords.filter(word => word !== '执行失败').map(labelFor).filter(Boolean)
  const failureLabel = labelFor('执行失败')
  const prefix = ordered.some(item => item.delivery?.requestedMode === 'steer') ? uiAttribute('插话') : ''
  const presentation = {
    className: counts.has('未确认送达') ? 'is-unknown' : failureLabel ? 'is-failed' : counts.has('发送中') ? 'is-sending'
      : counts.has('待发送') || counts.has('排队中') ? 'is-queued' : counts.has('已停止') ? 'is-stopped' : 'is-confirmed',
    label: [prefix, ...ordinaryLabels, failureLabel].filter(Boolean).join(' · ')
  }
  return (
    <div className="user-message-receipt-row">
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button
            className={`user-message-receipt ${presentation.className}`}
            type="button"
            aria-label={uiAttribute("查看消息处理状态，{0}", String(presentation.label))}
          >
            {presentation.className === 'is-sending' ? <RunInputIcon />
              : presentation.className === 'is-stopped' ? <ExecutionStatusGlyph status="stopped" />
              : presentation.className === 'is-failed' ? <ExecutionStatusGlyph status="failed" />
              : presentation.className === 'is-confirmed' ? <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8 3 3 6-6" /></svg>
              : presentation.className === 'is-unknown' ? <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m8 2 6 11H2Z" /><path d="M8 6v3m0 2h.01" /></svg>
              : <svg viewBox="0 0 16 16" aria-hidden="true">
                  <circle cx="8" cy="8" r="5.6" /><path d="M8 4.7V8l2.2 1.4" />
                </svg>}
            <span>
              {prefix && `${prefix} · `}{ordinaryLabels.join(' · ')}
              {ordinaryLabels.length > 0 && failureLabel && <span aria-hidden="true"> · </span>}
              {failureLabel && <span className="user-message-receipt-failure">{failureLabel}</span>}
            </span>
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className="user-message-receipt-menu" sideOffset={5} align="end">
            <h3><UiText zh={"消息处理状态"} /></h3>
            {ordered.map(({ agentId, run, delivery, word }) => {
              const member = memberById.get(agentId)
              const displayName = member?.displayName ?? agentId
              return <div className="user-message-receipt-recipient" key={agentId}>
                <MemberAvatar agentId={agentId} avatarRef={member?.avatarRef ?? null} displayName={displayName} size="mention" decorative />
                <span><strong>{displayName}</strong>{word && <small>{uiAttribute(word)}</small>}</span>
                {delivery?.canReconcile && word === '未确认送达' && onReconcile && <button type="button" disabled={checking === delivery.id} aria-busy={checking === delivery.id} onClick={async () => {
                  setChecking(delivery.id); setCheckResult(null)
                  try {
                    const status = await onReconcile(delivery.id)
                    if (status !== 'accepted') setCheckResult(uiAttribute('暂未确认送达'))
                  } catch { setCheckResult(uiAttribute('暂时无法核对')) }
                  finally { setChecking(null) }
                }}>
                  <BusyLabel busy={checking === delivery.id}>{uiAttribute('核对结果')}</BusyLabel>
                </button>}
                {run && <DropdownMenu.Item asChild>
                  <button type="button" onClick={(event) => onOpenExecution(run, event.currentTarget)}><UiText zh={"查看执行"} /></button>
                </DropdownMenu.Item>}
              </div>
            })}
            {checkResult && <p role="status">{checkResult}</p>}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  )
}

function isPublicA2aDelivery(
  delivery: MessageDeliveryView
): delivery is Extract<MessageDeliveryView, { deliveryKind: 'public_a2a' }> {
  return delivery.deliveryKind === 'public_a2a'
}

function MentionProfilePopover({
  request,
  members,
  profiles,
  installations,
  onClose,
  onMessageMember
}: {
  request: MentionPopoverRequest
  members: ThreadSnapshot['members']
  profiles: AgentProfile[]
  installations: AdapterInstallation[]
  onClose(returnFocus: boolean): void
  onMessageMember?(agentId: string): void
}): JSX.Element {
  const { profile: currentUserProfile } = useCurrentUserProfile()
  const currentUser = request.target.kind === 'current_user'
  const panelRef = useRef<HTMLDivElement>(null)
  const focusedPanelRef = useRef(false)
  const [position, setPosition] = useState<{
    top: number
    left: number
    arrowX: number
    placement: 'top' | 'bottom'
  } | null>(null)
  const memberById = useMemo(
    () => new Map(members.map((member) => [member.agentId, member])),
    [members]
  )
  const profileById = useMemo(
    () => new Map(profiles.map((profile) => [profile.agentId, profile])),
    [profiles]
  )

  useLayoutEffect(() => {
    const panel = panelRef.current
    if (!panel) return undefined
    let frame = 0
    const update = (): void => {
      if (!document.body.contains(request.trigger)) {
        onClose(false)
        return
      }
      const anchor = request.trigger.getBoundingClientRect()
      const panelRect = panel.getBoundingClientRect()
      const gap = 9
      const margin = 12
      const availableBelow = window.innerHeight - anchor.bottom
      const placement = availableBelow >= panelRect.height + gap || anchor.top < panelRect.height + gap
        ? 'bottom'
        : 'top'
      const unclampedTop = placement === 'bottom'
        ? anchor.bottom + gap
        : anchor.top - panelRect.height - gap
      const unclampedLeft = anchor.left + (anchor.width / 2) - (panelRect.width / 2)
      const left = Math.max(margin, Math.min(
        unclampedLeft,
        window.innerWidth - panelRect.width - margin
      ))
      const top = Math.max(margin, Math.min(
        unclampedTop,
        window.innerHeight - panelRect.height - margin
      ))
      setPosition({
        top: Math.round(top),
        left: Math.round(left),
        arrowX: Math.round(anchor.left + (anchor.width / 2) - left),
        placement
      })
    }
    frame = window.requestAnimationFrame(update)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    const observer = new ResizeObserver(update)
    observer.observe(panel)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
      observer.disconnect()
    }
  }, [onClose, request.trigger])

  useEffect(() => {
    focusedPanelRef.current = false
  }, [request.trigger])

  useEffect(() => {
    const trigger = request.trigger
    trigger.setAttribute('aria-expanded', 'true')
    trigger.dataset.mentionOpen = 'true'
    return () => {
      trigger.setAttribute('aria-expanded', 'false')
      delete trigger.dataset.mentionOpen
    }
  }, [request.trigger])

  useEffect(() => {
    if (!request.focusPanel || !position || focusedPanelRef.current) return
    focusedPanelRef.current = true
    panelRef.current?.focus({ preventScroll: true })
  }, [position, request.focusPanel])

  useEffect(() => {
    const handlePointerDown = (event: globalThis.PointerEvent): void => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (panelRef.current?.contains(target) || request.trigger.contains(target)) return
      onClose(false)
    }
    const handleKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      onClose(true)
    }
    document.addEventListener('pointerdown', handlePointerDown, true)
    document.addEventListener('keydown', handleKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true)
      document.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [onClose, request.trigger])

  const profile = request.target.kind === 'member'
    ? profileById.get(request.target.agentId) ?? null
    : null
  const member = request.target.kind === 'member'
    ? memberById.get(request.target.agentId) ?? null
    : null
  const style = {
    top: position?.top ?? 0,
    left: position?.left ?? 0,
    '--mention-popover-arrow-x': `${position?.arrowX ?? 28}px`,
    '--mention-popover-accent': member?.accent ?? 'var(--brand)'
  } as CSSProperties
  const ariaLabel = currentUser
    ? uiAttribute("{0}的个人资料", String(currentUserDisplayName(currentUserProfile)))
    : profile ? uiAttribute("{0}的基础信息", String(profile.displayName)) : uiAttribute('所有队员范围')

  return createPortal(
    <div
      ref={panelRef}
      className={`mention-profile-popover${position ? ' is-positioned' : ''}`}
      role="dialog"
      aria-modal="false"
      aria-label={ariaLabel}
      data-content-kind={currentUser ? 'current_user' : profile ? 'member' : 'group'}
      data-placement={position?.placement ?? 'bottom'}
      tabIndex={-1}
      style={style}
    >
      <div className="mention-profile-popover-arrow" aria-hidden="true" />
      <div className="mention-profile-popover-inner">
        {currentUser && (
          <div className="current-user-profile-card">
            <CurrentUserAvatar profile={currentUserProfile} size={160} />
            <h2>{currentUserDisplayName(currentUserProfile)}</h2>
          </div>
        )}
        {profile && member
          ? (
              <article className="identity-card">
                <header className="identity-card-header">
                  <MemberAvatar agentId={profile.agentId} avatarRef={profile.avatarRef} displayName={profile.displayName}
                    size="profile" decorative />
                  <div className="identity-card-heading">
                    <h2>{profile.displayName}</h2>
                    {profile.teamRole.trim() && <p>{profile.teamRole}</p>}
                    <span className={`identity-card-presence presence-${profile.presence}`}>
                      <i aria-hidden="true" />{mentionPresenceLabel(profile.presence)}
                    </span>
                  </div>
                  {onMessageMember && profile.presence === 'present' && <button className="identity-card-close identity-card-message" type="button"
                    aria-label={uiAttribute('发消息给{0}', profile.displayName)} title={uiAttribute('发消息给{0}', profile.displayName)}
                    onClick={() => { onClose(false); onMessageMember(profile.agentId) }}><NavigationIcon name="messages" /></button>}
                  <button className="identity-card-close" type="button" aria-label={uiAttribute('关闭身份卡')} onClick={() => onClose(true)}>
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
                  </button>
                </header>
                {profile.professionalResponsibilities.trim() && <section className="identity-card-responsibilities">
                  <h3><UiText zh="专业职责" /></h3>
                  <p>{profile.professionalResponsibilities}</p>
                </section>}
                {(profile.personalityTraits.length > 0 || profile.workingPrinciples.trim() || profile.growthTopic.trim()) && <details className="identity-card-more">
                  <summary>
                    <span><UiText zh="更多设定" /></span>
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m7 5 5 5-5 5" /></svg>
                  </summary>
                  <dl>
                    {profile.personalityTraits.length > 0 && <div><dt><UiText zh="性格底色" /></dt><dd className="identity-card-traits">{profile.personalityTraits.map(trait => <span key={trait}>{trait}</span>)}</dd></div>}
                    {profile.workingPrinciples.trim() && <div><dt><UiText zh="工作准则" /></dt><dd>{profile.workingPrinciples}</dd></div>}
                    {profile.growthTopic.trim() && <div><dt><UiText zh="成长课题" /></dt><dd>{profile.growthTopic}</dd></div>}
                  </dl>
                </details>}
                <footer className="identity-card-runtime" aria-label={uiAttribute('运行配置')}>
                  <div className="identity-card-runtime-title">
                    <span className="identity-card-runtime-label"><UiText zh="智能体" /></span>
                    <span className={`identity-card-runtime-value runtime-${profile.runtimeReadiness.status}`}>{mentionRuntimeLabel(profile)}</span>
                  </div>
                  <ProfileModelFields profile={profile} installations={installations} />
                </footer>
              </article>
            )
          : request.target.kind === 'all_members'
            ? (
                <MentionAllMembersPopover
                  request={request.target}
                  memberById={memberById}
                  profileById={profileById}
                />
              )
            : null}
      </div>
    </div>,
    document.body
  )
}

function MentionAllMembersPopover({
  request,
  memberById,
  profileById
}: {
  request: Extract<MentionPopoverRequest['target'], { kind: 'all_members' }>
  memberById: Map<string, ThreadSnapshot['members'][number]>
  profileById: Map<string, AgentProfile>
}): JSX.Element {
  const rows = request.agentIds.map((agentId) => ({
    agentId,
    member: memberById.get(agentId) ?? null,
    profile: profileById.get(agentId) ?? null
  }))
  const historical = request.context === 'history'
  return (
    <div className="mention-group-popover">
      <header className="mention-group-header">
        <span aria-hidden="true">@</span>
        <div>
          <h2><UiText zh={"所有队员"} /></h2>
          <p><UiText zh={"群体提及"} /></p>
        </div>
      </header>
      <div className="mention-profile-status">
        <span><i aria-hidden="true" />{historical ? uiAttribute("发送时已冻结 {0} 位收件人", String(rows.length)) : uiAttribute("当前 {0} 位在队队员", String(rows.length))}</span>
      </div>
      <div className="mention-group-body">
        <p>{historical
          ? uiAttribute("历史消息展示发送接受时冻结的收件人范围，之后的加入或离队不会改写它。")
          : uiAttribute("发送接受时会冻结当前实际寻址的队员集合。")}</p>
        <div className="mention-group-members">
          {rows.map(({ agentId, member, profile }) => {
            const displayName = profile?.displayName ?? member?.displayName ?? uiAttribute('不可用队员')
            return (
              <div className="mention-group-member" key={agentId}>
                <MemberAvatar
                  agentId={agentId}
                  avatarRef={profile?.avatarRef ?? member?.avatarRef ?? null}
                  displayName={displayName}
                  size="mention"
                  decorative
                />
                <strong>{displayName}</strong>
                <span>{mentionPresenceLabel(profile?.presence ?? member?.profilePresence ?? 'removed')}</span>
              </div>
            )
          })}
          {rows.length === 0 && <p className="mention-group-empty"><UiText zh={"没有可显示的收件人。"} /></p>}
        </div>
      </div>
    </div>
  )
}

function mentionPresenceLabel(presence: AgentProfile['presence']): string {
  return ({ present:uiAttribute("在队"), away:uiAttribute("暂离"), removed:uiAttribute("已移除") })[presence]
}

function mentionRuntimeLabel(profile: AgentProfile): string {
  if (!profile.runtimeConfiguration) return uiAttribute('未配置智能体')
  const runtime = runtimeAdapterLabel(profile.runtimeConfiguration.adapterKind)
  const readiness = runtimeReadinessLabel(profile.runtimeReadiness.status)
  return readiness ? `${runtime} · ${readiness}` : runtime
}

export function RuntimeRecoveryDock({
  recovery,
  memberById,
  profileById,
  onConfigure,
  onDismiss
}: {
  recovery: ThreadRuntimeRecovery
  memberById: Map<string, ThreadSnapshot['members'][number]>
  profileById: Map<string, AgentProfile>
  onConfigure?(agentId: string): void
  onDismiss?(): void
}): JSX.Element {
  const targetCount = recovery.targets.length
  return (
    <section
      className="runtime-recovery-dock"
      role="alert"
      aria-label={uiAttribute("消息未发送，目标队员的智能体不可用")}
    >
      <header>
        <div className="runtime-recovery-heading">
          <span className="runtime-recovery-symbol" aria-hidden="true">!</span>
          <div>
            <strong><UiText zh={"消息未发送"} /></strong>
            <span>{targetCount}<UiText zh={" 位目标队员暂时不可执行 · 当前输入已保留"} /></span>
          </div>
        </div>
        {onDismiss && (
          <button className="icon-button" type="button" aria-label={uiAttribute("关闭运行配置提示")} onClick={onDismiss}>×</button>
        )}
      </header>
      <div className="runtime-recovery-targets">
        {recovery.targets.map((target) => {
          const displayName = memberById.get(target.agentId)?.displayName
            ?? profileById.get(target.agentId)?.displayName
            ?? uiAttribute('目标队员')
          return (
            <div className="runtime-recovery-target" key={target.agentId}>
              <span className="runtime-recovery-target-mark" aria-hidden="true" />
              <div>
                <strong>{displayName}</strong>
                <small>{runtimeRecoveryReason(target.blockerCode)}</small>
              </div>
              {onConfigure && (
                <button
                  className="quiet-button compact"
                  type="button"
                  aria-label={uiAttribute("配置{0}的智能体", String(displayName))}
                  onClick={() => onConfigure(target.agentId)}
                ><UiText zh={"去配置"} /></button>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

type MemberRemovalDetails =
  | { status: 'loading' | 'unavailable' }
  | { status: 'ready'; preview: ThreadMemberRemovalPreview }
  | { status: 'blocked'; message: string }

interface MemberRemovalDialog {
  displayName: string
  command: RemoveThreadMemberCommand
  details: MemberRemovalDetails
  submitError?: string
}

function GuestAvatar({ name }: { name: string }): JSX.Element {
  return <span className="channel-guest-avatar" aria-hidden="true">{Array.from(name.trim())[0] || '群'}</span>
}

function ThreadMembersPanel({
  addDialogOpen,
  setAddDialogOpen,
  memberFast,
  snapshot,
  profileById,
  installations,
  busy,
  onChangeLead,
  onAddMembers,
  onPreviewMemberRemoval,
  onRemoveGuest,
  onRemoveMember
}: {
  addDialogOpen: boolean
  setAddDialogOpen(open: boolean): void
  memberFast: ThreadMemberFastControls
  snapshot: ThreadSnapshot
  profileById: Map<string, AgentProfile>
  installations: AdapterInstallation[]
  busy: boolean
  onChangeLead(agentId: string): Promise<void>
  onAddMembers?(agentIds: string[]): Promise<ThreadMemberAddOutcome>
  onPreviewMemberRemoval?(agentId: string): Promise<ThreadMemberRemovalPreview | null>
  onRemoveGuest?(threadId: string, requestId: string): Promise<void>
  onRemoveMember?(command: RemoveThreadMemberCommand): Promise<ThreadMemberRemoveOutcome>
}): JSX.Element {
  const mobile = useMobileLayout()
  const members = campInspectorMembers(snapshot.members)
  const presentCount = members.filter(campMemberIsLeadEligible).length
  const awayCount = members.length - presentCount
  const activeAgentIds = useMemo(
    () => new Set(members.map((member) => member.agentId)),
    [members]
  )
  const candidateProfiles = useMemo(
    () => [...profileById.values()]
      .filter((profile) => isThreadMemberInvitable(profile) && !activeAgentIds.has(profile.agentId))
      .sort((left, right) => left.memberOrder - right.memberOrder || left.agentId.localeCompare(right.agentId)),
    [activeAgentIds, profileById]
  )
  const [expandedRuntimeAgentIds, setExpandedRuntimeAgentIds] = useState<Set<string>>(
    () => new Set()
  )
  const [addSearch, setAddSearch] = useState('')
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<Set<string>>(() => new Set())
  const [addSubmitting, setAddSubmitting] = useState(false)
  const [addResult, setAddResult] = useState<{
    tone: 'success' | 'attention' | 'danger'
    message: string
    failures: Map<string, string>
  } | null>(null)
  const [removal, setRemoval] = useState<MemberRemovalDialog | null>(null)
  useEffect(() => {
    setRemoval(current => current && current.command.threadId !== snapshot.thread.id ? null : current)
  }, [snapshot.thread.id])
  const [removeSubmitting, setRemoveSubmitting] = useState(false)

  useEffect(() => {
    const eligibleIds = new Set(candidateProfiles.map((profile) => profile.agentId))
    setSelectedCandidateIds((current) => {
      const next = [...current].filter((agentId) => eligibleIds.has(agentId))
      return next.length === current.size ? current : new Set(next)
    })
  }, [candidateProfiles])

  const filteredCandidates = useMemo(() => {
    const needle = addSearch.trim().toLocaleLowerCase()
    if (!needle) return candidateProfiles
    return candidateProfiles.filter((profile) =>
      `${profile.displayName} ${profile.teamRole}`.toLocaleLowerCase().includes(needle)
    )
  }, [addSearch, candidateProfiles])

  const openAddDialog = (): void => {
    setAddDialogOpen(true)
  }

  useEffect(() => {
    if (!addDialogOpen) return
    setAddSearch('')
    setSelectedCandidateIds(new Set())
    setAddResult(null)
  }, [addDialogOpen])

  const closeAddDialog = (): void => {
    if (addSubmitting) return
    setAddDialogOpen(false)
    setAddResult(null)
  }

  const toggleCandidate = (agentId: string): void => {
    setSelectedCandidateIds((current) => {
      const next = new Set(current)
      if (next.has(agentId)) next.delete(agentId)
      else next.add(agentId)
      return next
    })
  }

  const submitAddMembers = async (): Promise<void> => {
    if (!onAddMembers || selectedCandidateIds.size === 0 || addSubmitting) return
    const eligibleIds = new Set(candidateProfiles.map((profile) => profile.agentId))
    const requestedAgentIds = [...selectedCandidateIds].filter((agentId) => eligibleIds.has(agentId))
    if (requestedAgentIds.length !== selectedCandidateIds.size) {
      setSelectedCandidateIds(new Set(requestedAgentIds))
      return
    }
    setAddSubmitting(true)
    setAddResult(null)
    try {
      const outcome = await onAddMembers(requestedAgentIds)
      const succeeded = [...outcome.addedAgentIds, ...outcome.unchangedAgentIds]
      if (outcome.failures.length === 0) {
        setAddDialogOpen(false)
        setSelectedCandidateIds(new Set())
        return
      }
      setSelectedCandidateIds(new Set(outcome.failures.map((failure) => failure.agentId)))
      setAddResult({
        tone: succeeded.length > 0 ? 'attention' : 'danger',
        message: succeeded.length > 0
          ? uiAttribute("已加入 {0} 位；另有 {1} 位未加入，可直接重试。", String(succeeded.length), String(outcome.failures.length))
          : uiAttribute("{0} 位队员均未加入，请检查后重试。", String(outcome.failures.length)),
        failures: new Map(outcome.failures.map((failure) => [failure.agentId, failure.message]))
      })
    } catch (error) {
      setAddResult({
        tone: 'danger',
        message: readErrorMessage(error, uiAttribute('邀请队员失败，请重试。')),
        failures: new Map()
      })
    } finally {
      setAddSubmitting(false)
    }
  }

  const openRemovalDialog = async (member: ThreadSnapshot['members'][number]): Promise<void> => {
    if (!onRemoveMember) return
    const command: RemoveThreadMemberCommand = {
      threadId: snapshot.thread.id,
      agentId: member.agentId,
      expectedMembershipGeneration: snapshot.thread.membershipGeneration,
      expectedMembershipVersion: member.version
    }
    setRemoval({ displayName: member.displayName, command, details: { status: onPreviewMemberRemoval ? 'loading' : 'unavailable' } })
    if (!onPreviewMemberRemoval) return

    let details: MemberRemovalDetails
    try {
      const preview = await onPreviewMemberRemoval(member.agentId)
      if (!preview || !preview.removable) {
        details = { status: 'blocked', message: uiAttribute('这位队员已不在当前会话中。') }
      } else if (preview.threadId !== command.threadId || preview.agentId !== command.agentId
        || preview.membershipVersion !== command.expectedMembershipVersion) {
        details = { status: 'blocked', message: uiAttribute('队员名单已变化，请重新选择要移出的队员。') }
      } else {
        details = { status: 'ready', preview }
      }
    } catch {
      // A missing impact breakdown does not invalidate the revisions captured when the dialog opened.
      details = { status: 'unavailable' }
    }
    setRemoval(current => current?.command === command ? { ...current, details } : current)
  }

  const closeRemovalDialog = (): void => {
    if (!removeSubmitting) setRemoval(null)
  }

  const removalPreview = removal?.details.status === 'ready' ? removal.details.preview : null
  const canRemove = removal?.command.threadId === snapshot.thread.id
    && (removal.details.status === 'ready' || removal.details.status === 'unavailable')

  const submitRemoveMember = async (): Promise<void> => {
    if (!onRemoveMember || !removal || !canRemove || removeSubmitting) return
    const { command } = removal
    setRemoveSubmitting(true)
    try {
      const outcome = await onRemoveMember(removalPreview ? {
        ...command,
        expectedMembershipGeneration: removalPreview.membershipGeneration,
        replacementDefaultLeadAgentId: removalPreview.nextDefaultLeadAgentId
      } : command)
      setRemoval(current => {
        if (current?.command !== command) return current
        if (outcome.status === 'removed') return null
        if (outcome.status === 'conflict') {
          return { ...current, details: { status: 'blocked', message: outcome.message ?? uiAttribute('队员名单已变化，请重新选择要移出的队员。') }, submitError: undefined }
        }
        return { ...current, submitError: outcome.message ?? uiAttribute('移出未完成，请重试。') }
      })
    } catch (error) {
      const { message } = reportOperationFailure('thread.member.remove', error)
      setRemoval(current => current?.command === command ? { ...current, submitError: message } : current)
    } finally {
      setRemoveSubmitting(false)
    }
  }

  const toggleRuntimeDetails = (agentId: string): void => {
    setExpandedRuntimeAgentIds((current) => {
      const next = new Set(current)
      if (next.has(agentId)) next.delete(agentId)
      else next.add(agentId)
      return next
    })
  }

  const removalDeliveryCount = removalPreview
    ? removalPreview.pendingDeliveryCount + removalPreview.runningDeliveryCount
    : 0
  const removalHasActualImpact = Boolean(removalPreview && (
    removalPreview.nonTerminalAgentRunCount > 0
    || (removalPreview.openAssignedTaskCount ?? 0) > 0
    || removalDeliveryCount > 0
    || removalPreview.isDefaultLead
    || removalPreview.remainingMemberCount === 0
  ))
  const removalMessage = removal?.details.status === 'blocked' ? removal.details.message : removal?.submitError
  const showRemovalDialogBody = removal?.details.status === 'loading' || Boolean(removalMessage) || removalHasActualImpact

  return (
    <section aria-label={uiAttribute("当前会话队员")}>
      <div className="camp-members-summary">
        <div className="camp-members-summary-line">
          <div>
            <small>{members.length === 0 ? uiAttribute('0 位队员') : <>{presentCount}<UiText zh={" 位在队 · "} />{awayCount}<UiText zh={" 位暂离"} /></>}</small>
          </div>
          <div className="camp-members-summary-actions">
            <button
              className="camp-add-member-button"
              type="button"
              disabled={busy || !onAddMembers}
              onClick={openAddDialog}
            >
              <span aria-hidden="true">＋</span><UiText zh={" 邀请"} /></button>
          </div>
        </div>
      </div>

      {snapshot.membershipReconciliations.map((reconciliation) => {
        const displayName = profileById.get(reconciliation.agentId)?.displayName ?? uiAttribute('已移出队员')
        return (
          <div className="camp-members-reconciliation" role="status" key={reconciliation.id}>
            <SpinnerGlyph className="camp-members-reconciliation-mark" />
            <span>
              <strong><UiText zh={"正在收拢"} />{displayName}<UiText zh={"的已开始工作"} /></strong>
              <small>{reconciliation.settledRunCount}/{reconciliation.targetRunCount}<UiText zh={" 个执行已结束；新消息和工具写入已停止。"} /></small>
            </span>
          </div>
        )
      })}

      <div className="camp-inspector-member-list" role="list" aria-label={uiAttribute("会话队员列表")}>
        {members.map((member) => {
          const profile = profileById.get(member.agentId) ?? null
          const fastControl = memberFast.get(member.agentId)
          const fast = fastControl?.value
          const present = campMemberIsLeadEligible(member)
          const presenceLabel = member.leaveRequestedAt
            ? uiAttribute('正在暂离')
            : member.profilePresence === 'away'
              ? uiAttribute('暂离')
              : uiAttribute('在队')
          const runtimeLabel = profile ? mentionRuntimeLabel(profile) : uiAttribute('智能体未载入')
          const runtimeTone = profile?.runtimeReadiness.status === 'ready'
            ? 'ready'
            : profile?.runtimeReadiness.status === 'needs_attention'
              ? 'attention'
              : 'neutral'
          const installation = profile?.runtimeConfiguration
            ? runtimeEditorInstallation(installations, profile.runtimeConfiguration.adapterKind)
            : null
          const runtimeConfiguration = profile?.runtimeConfiguration
            ? memberRuntimeConfigurationPresentation(profile.runtimeConfiguration, installation)
            : null
          const runtimeDetailsOpen = expandedRuntimeAgentIds.has(member.agentId)
          const runtimeDetailsId = `camp-member-runtime-${member.agentId}`
          return (
            <article className={`camp-inspector-member-row ${fast ? 'has-fast' : ''} ${present ? '' : 'is-away'}`} role="listitem" key={member.agentId}>
              <span className="camp-inspector-member-avatar">
                <MemberAvatar agentId={member.agentId} avatarRef={member.avatarRef} displayName={member.displayName} size="list" decorative />
              </span>
              <span className="camp-inspector-member-copy">
                <span className="camp-inspector-member-name">
                  <strong>{member.displayName}</strong>
                  {member.isDefaultLead && <small><UiText zh={"队长"} /></small>}
                </span>
                {member.teamRole.trim() && <small className="camp-member-role" title={member.teamRole}>{member.teamRole}</small>}
                {!runtimeConfiguration && <small>{runtimeLabel}</small>}
                {runtimeConfiguration && <button type="button" className="camp-member-model-summary"
                  aria-label={uiAttribute('{0}的模型信息', member.displayName)}
                  aria-expanded={runtimeDetailsOpen} aria-controls={runtimeDetailsId}
                  title={`${runtimeLabel} · ${modelSummary(runtimeConfiguration)}`}
                  onClick={() => toggleRuntimeDetails(member.agentId)}>
                  <span className="camp-member-runtime-label">{runtimeLabel}<span aria-hidden="true"> · </span></span>
                  <ModelSummaryText presentation={runtimeConfiguration} />
                  <svg aria-hidden="true" viewBox="0 0 16 16"><path d="m6 4 4 4-4 4" /></svg>
                </button>}
              </span>
              {!mobile && fastControl && fast && <ThreadMemberFastToggle value={fast} displayName={member.displayName} pending={fastControl.pending}
                onToggle={next => { void memberFast.save(member.agentId, next) }} />}
              <span className={`camp-inspector-member-state ${present ? '' : 'is-away'}`}>
                <strong>{presenceLabel}</strong>
                {runtimeTone === 'attention' && profile && <small className="runtime-attention">{runtimeReadinessLabel(profile.runtimeReadiness.status)}</small>}
              </span>
              {!mobile && <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <button
                    className="camp-member-action-button"
                    type="button"
                    aria-label={uiAttribute("{0}的队员操作", String(member.displayName))}
                    disabled={busy}
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <circle cx="3" cy="8" r="1.35" />
                      <circle cx="8" cy="8" r="1.35" />
                      <circle cx="13" cy="8" r="1.35" />
                    </svg>
                  </button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content onCloseAutoFocus={(event) => event.preventDefault()}
                    className="camp-member-menu"
                    align="end"
                    sideOffset={5}
                    collisionPadding={10}
                    aria-label={uiAttribute("{0}的队员操作", String(member.displayName))}
                  >
                    <DropdownMenu.Item
                      className="camp-member-menu-item"
                      disabled={busy || member.isDefaultLead || !present}
                      onSelect={() => { void onChangeLead(member.agentId).catch(() => undefined) }}
                    >
                      <strong>{member.isDefaultLead ? uiAttribute("当前队长") : uiAttribute("设为队长")}</strong>
                      {!present && <small><UiText zh={"暂离的队员不可设为队长"} /></small>}
                    </DropdownMenu.Item>
                    <DropdownMenu.Separator className="camp-member-menu-separator" />
                    <DropdownMenu.Item
                      className="camp-member-menu-item"
                      disabled={!runtimeConfiguration}
                      onSelect={() => runtimeConfiguration && toggleRuntimeDetails(member.agentId)}
                    >
                      <strong><UiText zh={"模型信息"} /></strong>
                      {!runtimeConfiguration && <small><UiText zh={"请先配置智能体"} /></small>}
                    </DropdownMenu.Item>
                    <DropdownMenu.Separator className="camp-member-menu-separator" />
                    <DropdownMenu.Item
                      className="camp-member-menu-item is-danger"
                      disabled={!onRemoveMember}
                      onSelect={() => void openRemovalDialog(member)}
                    >
                      <strong><UiText zh={"移出当前会话"} /></strong>
                    </DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>}
              {runtimeConfiguration && runtimeDetailsOpen && (
                <dl
                  className="camp-inspector-runtime-detail"
                  id={runtimeDetailsId}
                  aria-label={uiAttribute('{0}的模型信息', member.displayName)}
                >
                  <div><dt><UiText zh={"模型"} /></dt><dd>{runtimeConfiguration.model}</dd></div>
                  {runtimeConfiguration.effort && (
                    <div>
                      <dt>{runtimeConfiguration.effort.label}</dt>
                      <dd>{runtimeConfiguration.effort.value}</dd>
                    </div>
                  )}
                </dl>
              )}
            </article>
          )
        })}
        {members.length === 0 && <EmptyInline text={uiAttribute("邀请队员加入，继续这次讨论。")} />}
      </div>

      {!!snapshot.channelGuests?.length && (
        <section className="channel-guests">
          <h4><UiText zh={"已允许的群成员"} /></h4>
          {snapshot.channelGuests.map(guest => (
            <div className="channel-guest-row" key={guest.requestId}>
              <GuestAvatar name={guest.displayName} />
              <span className="truncate">{guest.displayName}</span>
              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <button type="button" className="camp-member-action-button" disabled={busy || !onRemoveGuest}
                    aria-label={uiAttribute('{0}的群成员操作', guest.displayName)}>
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <circle cx="3" cy="8" r="1.35" /><circle cx="8" cy="8" r="1.35" /><circle cx="13" cy="8" r="1.35" />
                    </svg>
                  </button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content className="camp-member-menu" align="end" sideOffset={5} collisionPadding={10}>
                    <DropdownMenu.Item className="camp-member-menu-item is-danger"
                      onSelect={() => void onRemoveGuest?.(snapshot.thread.id, guest.requestId)}>
                      <strong><UiText zh="移除" /></strong>
                    </DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
            </div>
          ))}
        </section>
      )}

      <Dialog.Root open={addDialogOpen} onOpenChange={(open) => !open && closeAddDialog()}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay app-dialog-overlay" />
          <AppDialogContent className="camp-member-dialog" width="wide" aria-describedby="camp-add-member-description"
            onOpenAutoFocus={mobile ? event => {
              // Let touch users browse first; search focuses only after an explicit tap.
              event.preventDefault()
              if (event.target instanceof HTMLElement) event.target.focus({ preventScroll: true })
            } : undefined}>
            <AppDialogHeader
              title={uiAttribute("邀请队员")}
              description={uiAttribute("选择要加入这次讨论的队员。")}
              descriptionId="camp-add-member-description"
              icon="user"
              kicker={uiAttribute("当前会话")}
              closeDisabled={addSubmitting}
              hideDescription
            />
            <AppDialogBody className="camp-member-dialog-body">
              {addResult && (
                <div className={`camp-member-dialog-alert is-${addResult.tone}`} role="status">{addResult.message}</div>
              )}
              <label className="camp-member-search-field">
                <svg aria-hidden="true" viewBox="0 0 20 20"><circle cx="8.5" cy="8.5" r="5.5" /><path d="m13 13 4 4" /></svg>
                <input
                  type="search"
                  aria-label={uiAttribute("搜索队员")}
                  placeholder={uiAttribute("搜索队员…")}
                  value={addSearch}
                  data-dialog-autofocus
                  autoComplete="off"
                  onChange={(event) => setAddSearch(event.target.value)}
                />
              </label>
              <div className="camp-member-candidate-caption">
                <strong><UiText zh={"可邀请队员"} /></strong>
                <span>{filteredCandidates.length}<UiText zh={" 位"} /></span>
              </div>
              <div className="camp-member-candidate-list" role="group" aria-label={uiAttribute("可邀请队员")}>
                {filteredCandidates.map((profile) => {
                  const failure = addResult?.failures.get(profile.agentId) ?? null
                  const checked = selectedCandidateIds.has(profile.agentId)
                  return (
                    <div className="camp-member-candidate-entry" key={profile.agentId} data-selected={checked}>
                      <label className="camp-member-candidate-row">
                        <input type="checkbox" checked={checked} disabled={addSubmitting}
                          onChange={() => toggleCandidate(profile.agentId)} aria-label={uiAttribute('选择{0}', profile.displayName)} />
                        <MemberAvatar agentId={profile.agentId} avatarRef={profile.avatarRef} displayName={profile.displayName} size="picker" decorative />
                        <span className="camp-member-candidate-identity">
                          <strong>{profile.displayName}</strong>
                          {profile.teamRole.trim() && <span>{profile.teamRole}</span>}
                        </span>
                      </label>
                      {profile.professionalResponsibilities.trim()
                        ? <details className="camp-member-invite-detail">
                            <summary>
                              <span>{mentionRuntimeLabel(profile)}</span>
                              <span className="camp-member-invite-detail-label">
                                <UiText zh="职责" />
                                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><path d="m5 6 3 3 3-3" /></svg>
                              </span>
                            </summary>
                            <p>{profile.professionalResponsibilities}</p>
                          </details>
                        : <div className="camp-member-candidate-meta">{mentionRuntimeLabel(profile)}</div>}
                      {failure && <p className="camp-member-candidate-error" role="alert">{failure}</p>}
                    </div>
                  )
                })}
                {filteredCandidates.length === 0 && (
                  <div className="camp-member-candidate-empty">
                    <strong>{candidateProfiles.length === 0 ? uiAttribute("没有可邀请的队员") : uiAttribute("没有匹配的队员")}</strong>
                    <p>{candidateProfiles.length === 0
                      ? uiAttribute("暂无其他可用队员，可在「队员」中检查配置。")
                      : uiAttribute("换一个姓名或角色关键词试试。")}</p>
                  </div>
                )}
              </div>
            </AppDialogBody>
            <AppDialogFooter>
              <Dialog.Close asChild><button className="quiet-button" type="button" disabled={addSubmitting}><UiText zh={"取消"} /></button></Dialog.Close>
              <button
                className="primary-button conversation-primary-button"
                type="button"
                disabled={selectedCandidateIds.size === 0 || addSubmitting}
                aria-busy={addSubmitting}
                onClick={() => void submitAddMembers()}
              >
                <BusyLabel busy={addSubmitting}>{uiAttribute("邀请队员{0}", String(selectedCandidateIds.size > 0 ? ` · ${selectedCandidateIds.size}` : ''))}</BusyLabel>
              </button>
            </AppDialogFooter>
          </AppDialogContent>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root open={removal?.command.threadId === snapshot.thread.id} onOpenChange={(open) => !open && closeRemovalDialog()}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay app-dialog-overlay" />
          <AppDialogContent
            className="camp-member-removal-dialog"
            tone="danger"
            aria-describedby="camp-remove-member-description"
          >
            <AppDialogHeader
              title={uiAttribute("移出{0}？", String(removal?.displayName ?? uiAttribute("这位队员")))}
              description={removal?.details.status === 'unavailable'
                ? uiAttribute('只影响当前会话。正在执行的工作会停止，未完成的任务会回到待分配。')
                : uiAttribute('只影响当前会话，移出后不再接收这里的新工作。')}
              descriptionId="camp-remove-member-description"
              icon="user"
              kicker={uiAttribute("当前会话")}
              closeDisabled={removeSubmitting}
            />
            {showRemovalDialogBody && (
              <AppDialogBody>
                {removal?.details.status === 'loading' && (
                  <div className="camp-member-preview-loading" aria-label={uiAttribute("正在读取移出影响")}>
                    <span /><span /><span className="is-short" />
                  </div>
                )}
                {removalMessage && (
                  <div className="camp-member-dialog-alert is-danger" role="alert">{removalMessage}</div>
                )}
                {removalPreview && removalHasActualImpact && (
                  <AppDialogImpactList>
                    {removalPreview.nonTerminalAgentRunCount > 0 && (
                      <AppDialogImpact tone="warning" icon="bolt" label={uiAttribute("已开始的执行")}>
                        {removalPreview.nonTerminalAgentRunCount}<UiText zh={" 个执行将停止接收新写入，并在后台收拢。"} /></AppDialogImpact>
                    )}
                    {(removalPreview.openAssignedTaskCount ?? 0) > 0 && (
                      <AppDialogImpact tone="warning" icon="keep" label={uiAttribute("未完成任务")}>
                        {removalPreview.openAssignedTaskCount}<UiText zh={" 个任务将释放负责人，回到待分配状态。"} /></AppDialogImpact>
                    )}
                    {removalDeliveryCount > 0 && (
                      <AppDialogImpact tone="warning" icon="info" label={uiAttribute("等待消息")}>
                        {removalDeliveryCount}<UiText zh={" 个投递将取消或结束。"} /></AppDialogImpact>
                    )}
                    {(removalPreview.isDefaultLead || removalPreview.remainingMemberCount === 0) && (
                      <AppDialogImpact tone="warning" icon="user" label={removalPreview.remainingMemberCount === 0 ? uiAttribute('会话状态') : uiAttribute("队长职责")}>
                        {removalPreview.remainingMemberCount === 0
                          ? uiAttribute('移出后暂无队员，邀请后可继续发送。历史记录保留。')
                          : removalPreview.nextDefaultLeadAgentId
                          ? uiAttribute("将交给{0}。", String(profileById.get(removalPreview.nextDefaultLeadAgentId)?.displayName ?? uiAttribute("另一位在队队员")))
                          : uiAttribute("剩余队员都处于暂离状态，会话将暂时没有队长；有人归队后自动恢复。")}
                      </AppDialogImpact>
                    )}
                  </AppDialogImpactList>
                )}
              </AppDialogBody>
            )}
            <AppDialogFooter note={removalPreview ? uiAttribute("提交后立即阻止该队员的新消息与工具写入。") : undefined}>
              <Dialog.Close asChild><button className="quiet-button" type="button" disabled={removeSubmitting}><UiText zh={"取消"} /></button></Dialog.Close>
              <button
                className="danger-button"
                type="button"
                disabled={removeSubmitting || !canRemove}
                aria-busy={removeSubmitting}
                onClick={() => void submitRemoveMember()}
              >
                <BusyLabel busy={removeSubmitting}>{uiAttribute("移出当前会话")}</BusyLabel>
              </button>
            </AppDialogFooter>
          </AppDialogContent>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  )
}

const connectedSnapshot = (): boolean => true
const noConnectionSubscription = (): (() => void) => () => undefined

export function ApprovalDock({
  approvals, interactions = [], agentRuns = [], threadId = '', conversationId = null, onRespond, onNotice,
  profileById, busy, onResolve, containerRef, focusRequest, focusApprovalId, onFocusPresented
}: {
  approvals: ActionApprovalView[]
  interactions?: NativeInteractionView[]
  agentRuns?: Pick<AgentRunView, 'id' | 'agentId'>[]
  threadId?: string
  conversationId?: string | null
  onRespond?(interaction: NativeInteractionView, answer: NativeInteractionAnswer): Promise<NativeInteractionResult>
  onNotice?(message: string): void
  profileById: Map<string, AgentProfile>
  busy: boolean
  onResolve(approval: ActionApprovalView, optionId: string): void | Promise<void>
  containerRef: RefObject<HTMLElement | null>
  focusRequest: number | null
  focusApprovalId: string | null
  onFocusPresented?(requestId: number): void
}): JSX.Element | null {
  const t = useUiText()
  const connection = useThreadConnection()
  const draftScope = useMemo(() => ({ threadId, conversationId }), [threadId, conversationId])
  const connected = useSyncExternalStore(connection?.subscribe ?? noConnectionSubscription, connection?.getSnapshot ?? connectedSnapshot, connectedSnapshot)
  const [uncertain, setUncertain] = useState<Set<string>>(() => new Set())
  const [activeId, setActiveId] = useState<string | null>(null)
  const [collapsed, setCollapsed] = useState(false)
  const [expandedReasonIds, setExpandedReasonIds] = useState<Set<string>>(() => new Set())
  const [completed, setCompleted] = useState<Set<string>>(() => new Set())
  const [submitting, setSubmitting] = useState<Set<string>>(() => new Set())
  const [settled, setSettled] = useState<Record<string, { approval: ActionApprovalView; message: string }>>({})
  const acknowledgementRef = useRef<HTMLButtonElement>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [now, setNow] = useState(Date.now)
  const inFlight = useRef(new Map<string, ActionApprovalView | null>())
  const contentId = useId()
  const presentedFocusRequest = useRef<number | null>(null)
  const arrival = useRef(new Map<string, number>())
  const visibleApprovals = [...new Map([
    ...[...inFlight.current.values()].filter(approval => approval !== null).map(approval => [approval.id, approval] as const),
    ...approvals.map(approval => [approval.id, approval] as const),
    ...Object.values(settled).map(({ approval }) => [approval.id, approval] as const)
  ]).values()]
  const pending = [
    ...visibleApprovals.map(approval => ({ id: approval.id, approval, interaction: null as NativeInteractionView | null, createdAt: 0 })),
    ...interactions.map(interaction => ({ id: interaction.id, approval: null as ActionApprovalView | null, interaction, createdAt: interaction.createdAt }))
  ].map(item => {
    if (!arrival.current.has(item.id)) arrival.current.set(item.id, arrival.current.size)
    return { ...item, order: arrival.current.get(item.id)! }
  }).filter(item => !completed.has(item.id) && (!item.interaction?.expiresAt || now < item.interaction.expiresAt || inFlight.current.has(item.id)))
    .sort((a, b) => a.order - b.order)
  const currentIndex = Math.max(0, pending.findIndex(item => item.id === activeId))
  const item = pending[currentIndex]
  const approval = item?.approval
  const interaction = item?.interaction
  const question = interaction?.questions[0]
  const agentId = approval?.agentId ?? agentRuns.find(run => run.id === interaction?.agentRunId)?.agentId ?? ''
  const sourceLabel = `${profileById.get(agentId)?.displayName ?? agentId} · ${approval ? runtimeAdapterLabel(approval.adapterKind) : 'Pi'}`
  const previousActive = useRef<string | null>(null)
  const settledApproval = approval && settled[approval.id]

  useLayoutEffect(() => {
    if (settledApproval && !collapsed && (document.activeElement === document.body || containerRef.current?.contains(document.activeElement))) {
      acknowledgementRef.current?.focus({ preventScroll: true })
    }
  }, [settledApproval, collapsed, containerRef])

  useEffect(() => {
    if (!interactions.some(request => request.expiresAt !== null)) return
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [interactions])
  useEffect(() => {
    retainInteractionDrafts(draftScope, new Set(interactions.filter(request =>
      !completed.has(request.id) && (request.expiresAt === null || request.expiresAt > now || inFlight.current.has(request.id))
    ).map(request => request.id)))
  }, [draftScope, interactions, completed, now])
  useEffect(() => {
    const old = previousActive.current
    const ids = pending.map(request => request.id)
    if (!ids.includes(activeId ?? '') && item) setActiveId(item.id)
    previousActive.current = item?.id ?? null
    setExpandedReasonIds(expanded => new Set([...expanded].filter(id => ids.includes(id))))
    // Appending another member's question never changes the current request or focus.
    if (old && !ids.includes(old) && item && (document.activeElement === document.body || containerRef.current?.contains(document.activeElement))) {
      containerRef.current?.querySelector<HTMLElement>('[data-approval-summary]')?.focus({ preventScroll: true })
    }
  }, [pending.map(request => request.id).join('|'), activeId, item?.id, containerRef])
  useEffect(() => {
    if (focusRequest === null || presentedFocusRequest.current === focusRequest) return
    setCollapsed(false)
    if (focusApprovalId && pending.some(request => request.id === focusApprovalId)) setActiveId(focusApprovalId)
  }, [focusRequest, focusApprovalId, pending.map(request => request.id).join('|')])
  useEffect(() => {
    if (focusRequest === null || presentedFocusRequest.current === focusRequest || collapsed || !item) return
    if (focusApprovalId && item.id !== focusApprovalId) return
    const frame = requestAnimationFrame(() => {
      const target = containerRef.current?.querySelector<HTMLElement>('[data-approval-summary]')
      target?.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
      target?.focus({ preventScroll: true })
      if (document.activeElement === target) { presentedFocusRequest.current = focusRequest; onFocusPresented?.(focusRequest) }
    })
    return () => cancelAnimationFrame(frame)
  }, [item?.id, collapsed, focusRequest, focusApprovalId, containerRef, onFocusPresented])

  if (!item) return null
  const requestBusy = submitting.has(item.id) || (Boolean(approval) && busy)
  const questionDisabled = requestBusy || !connected || uncertain.has(item.id) || interaction?.status === 'unknown' || !onRespond
  const showReason = approval && Boolean(approval.reason?.trim())
    && normalizedApprovalText(approval.reason ?? '') !== normalizedApprovalText(approval.actionSummary)
  const changeRequest = (index: number): void => {
    if (pending[index]) setActiveId(pending[index].id)
  }
  const submit = async (answer: NativeInteractionAnswer | string): Promise<void> => {
    if (inFlight.current.has(item.id) || settled[item.id]) return
    inFlight.current.set(item.id, approval ?? null)
    setSubmitting(current => new Set(current).add(item.id))
    setErrors(current => { const next = { ...current }; delete next[item.id]; return next })
    try {
      if (approval && typeof answer === 'string') {
        await onResolve(approval, answer)
        setCompleted(current => new Set(current).add(item.id))
      } else if (interaction && typeof answer !== 'string' && onRespond) {
        const result = await onRespond(interaction, answer)
        if (result.status === 'failed') { setErrors(current => ({ ...current, [item.id]: t('提交失败，内容已保留') })); return }
        if (result.status === 'unknown' || result.status === 'pending') {
          setUncertain(current => new Set(current).add(item.id))
          setErrors(current => ({ ...current, [item.id]: t('提交结果待核对，内容已保留') }))
          return
        }
        if (result.status === 'expired' || result.status === 'unavailable') {
          onNotice?.(t(result.status === 'expired' ? '回答期限已过' : '请求已失效'))
        }
        setCompleted(current => new Set(current).add(item.id))
      }
    } catch (error) {
      if (approval) {
        const feedback = reportOperationFailure('approval.resolve', error)
        if (feedback.outcome === 'resolved' || feedback.outcome === 'gone') {
          setSettled(current => ({ ...current, [approval.id]: { approval, message: feedback.message } }))
        } else {
          setErrors(current => ({ ...current, [item.id]: feedback.message }))
        }
        return
      }
      const resultUncertain = Boolean(interaction) && !(error && typeof error === 'object' && 'requestNotSent' in error && error.requestNotSent === true)
      if (resultUncertain) setUncertain(current => new Set(current).add(item.id))
      setErrors(current => ({ ...current, [item.id]: t(resultUncertain ? '提交结果待核对，内容已保留' : '提交失败，内容已保留') }))
    } finally {
      inFlight.current.delete(item.id)
      setSubmitting(current => { const next = new Set(current); next.delete(item.id); return next })
    }
  }
  return <section className={`approval-dock pending-dock${interaction ? ' is-question' : ''}${collapsed ? ' is-collapsed' : ''}`}
    aria-label={uiAttribute('{0} 项待处理', String(pending.length))} ref={containerRef}>
    <header>
      <div className="approval-dock-heading" tabIndex={-1} data-approval-summary={item.id}
        aria-label={`${approval?.actionSummary ?? question?.title ?? ''}, ${sourceLabel}`}>
        <strong title={approval?.actionSummary}>{approval?.actionSummary ?? t('等待回答')}</strong>
        {approval && <span title={sourceLabel}>{sourceLabel}</span>}
      </div>
      <nav className="pending-pagination" aria-label={uiAttribute('待处理请求控制')}>
        <button type="button" aria-label={uiAttribute('上一项请求')} aria-disabled={currentIndex === 0}
          onClick={event => { event.currentTarget.focus({ preventScroll: true }); changeRequest(currentIndex - 1) }}><PendingChevron direction="left" /></button>
        <span className="pending-page-count">{currentIndex + 1} / {pending.length}</span>
        <button type="button" aria-label={uiAttribute('下一项请求')} aria-disabled={currentIndex === pending.length - 1}
          onClick={event => { event.currentTarget.focus({ preventScroll: true }); changeRequest(currentIndex + 1) }}><PendingChevron direction="right" /></button>
        <button className="approval-dock-collapse" type="button"
          aria-label={collapsed ? uiAttribute('展开待处理') : uiAttribute('收起待处理')}
          aria-expanded={!collapsed} aria-controls={contentId} onClick={() => setCollapsed(value => !value)}>
          <PendingChevron direction={collapsed ? 'up' : 'down'} />
        </button>
      </nav>
    </header>
    {!collapsed && <div className="approval-dock-scroll pending-content" id={contentId} data-approval-id={item.id}>
      {settledApproval ? <>
        <p className="pending-status" role="status">{settledApproval.message}</p>
        <div className="approval-dock-actions">
          <button ref={acknowledgementRef} className="quiet-button approval-acknowledge" type="button" onClick={() => {
            setCompleted(current => new Set(current).add(item.id))
            setSettled(current => { const next = { ...current }; delete next[item.id]; return next })
          }}><UiText zh="知道了" /></button>
        </div>
      </> : approval ? <>
        {showReason && <ApprovalReason key={approval.id} reason={approval.reason!} expanded={expandedReasonIds.has(approval.id)}
          onToggle={() => setExpandedReasonIds(previous => { const next = new Set(previous); if (next.has(approval.id)) next.delete(approval.id); else next.add(approval.id); return next })} />}
        <pre tabIndex={0} role="region" aria-label={uiAttribute('完整审批请求，可滚动')}
          onKeyDown={event => selectPreviewContents(event, event.currentTarget)}>{JSON.stringify(approval.canonicalInput, null, 2)}</pre>
        <div className="approval-dock-actions">{approval.options.map(option => {
          const label = approvalOptionLabel(approval, option, t)
          return <button className={`runtime-option option-${option.kind}`} type="button" key={option.optionId}
            data-option-id={option.optionId} onClick={() => void submit(option.optionId)} disabled={requestBusy || !connected}
            title={label} aria-label={label}>{label}</button>
        })}{approval.options.length === 0 && <p className="approval-option-error"><UiText zh="当前智能体未提供可无损回传的原生选项，请求无法提交。" /></p>}</div>
      </> : interaction && question && <div>
        <div className="pending-owner"><MemberAvatar agentId={agentId} avatarRef={profileById.get(agentId)?.avatarRef ?? null}
          displayName={profileById.get(agentId)?.displayName ?? agentId} size="execution" decorative />{sourceLabel}</div>
        <h3 id={`native-question-${interaction.id}`}>{question.title}</h3>
        {question.description !== null && <p className="native-question-description">{question.description}</p>}
        {question.kind === 'select' && <div className="native-question-options" role="group" aria-labelledby={`native-question-${interaction.id}`}>
          {question.options.map(option => <button type="button" className="native-question-option" key={option.id}
            disabled={questionDisabled} onClick={() => void submit({ kind: 'select', optionId: option.id })}>
            <span>{option.label}</span><PendingChevron direction="right" /></button>)}
        </div>}
        <NativeQuestionAnswer key={interaction.id} interaction={interaction} draftScope={draftScope} disabled={questionDisabled}
          submitting={requestBusy} now={now} onSubmit={answer => void submit(answer)} />
      </div>}
      {(errors[item.id] || interaction?.status === 'unknown') && <p className="pending-error" role="alert">{errors[item.id] ?? t('提交结果待核对，内容已保留')}</p>}
    </div>}
  </section>
}

function PendingChevron({ direction }: { direction: 'left' | 'right' | 'up' | 'down' }): JSX.Element {
  return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={direction === 'left' ? 'm12 5-5 5 5 5' : direction === 'right' ? 'm8 5 5 5-5 5' : direction === 'up' ? 'm5 12 5-5 5 5' : 'm5 7 5 5 5-5'} />
  </svg>
}

function NativeQuestionAnswer({ interaction, draftScope, disabled, submitting, now, onSubmit }: {
  interaction: NativeInteractionView; draftScope: InteractionDraftScope; disabled: boolean; submitting: boolean; now: number
  onSubmit(answer: NativeInteractionAnswer): void
}): JSX.Element {
  const t = useUiText()
  const question = interaction.questions[0]
  const [text, setText] = useState(() => interactionDraft(draftScope, interaction.id, question.prefill ?? ''))
  const inputProps = { className: 'native-question-input', value: text,
    'aria-labelledby': `native-question-${interaction.id}`, placeholder: question.placeholder ?? undefined,
    // Connection recovery keeps this draft mounted; only actions are fenced.
    readOnly: submitting,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setText(event.target.value); saveInteractionDraft(draftScope, interaction.id, event.target.value)
    },
    onKeyDown: (event: ReactKeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (event.key === 'Enter' && !event.nativeEvent.isComposing && !disabled && (!question.multiline || event.metaKey || event.ctrlKey)) {
        event.preventDefault(); onSubmit({ kind: 'input', value: text })
      }
    }
  }
  return <>
    {question.kind === 'input' && (question.multiline ? <textarea {...inputProps} rows={4} /> : <input {...inputProps} type="text" />)}
    <footer className="native-question-actions">
      <span className="pending-submit-status" role="status">{submitting ? t('提交中…') : interaction.expiresAt !== null ? t('{0} 秒后失效', String(Math.max(0, Math.ceil((interaction.expiresAt - now) / 1000)))) : ''}</span>
      <div>
        {interaction.canSkip && <button className="quiet-button compact native-question-secondary" type="button" disabled={disabled} onClick={() => onSubmit({ kind: 'skip' })}><UiText zh="跳过" /></button>}
        {question.kind === 'confirm' ? <>
          <button className="quiet-button compact native-question-secondary" type="button" disabled={disabled} onClick={() => onSubmit({ kind: 'confirm', confirmed: false })}><UiText zh="否" /></button>
          <button className="primary-button compact" type="button" disabled={disabled} onClick={() => onSubmit({ kind: 'confirm', confirmed: true })}><UiText zh="是" /></button>
        </> : question.kind === 'input' && <button className="primary-button compact" type="button" disabled={disabled} onClick={() => onSubmit({ kind: 'input', value: text })}><UiText zh="提交" /></button>}
      </div>
    </footer>
  </>
}

function approvalOptionLabel(
  approval: ActionApprovalView,
  option: ActionApprovalView['options'][number],
  t: ReturnType<typeof useUiText>
): string {
  const coreLabel = approval.permissionSemantics === 'core_enforced_v1'
    && ['core.deny', 'core.allow_once'].includes(option.optionId)
  // Historical Claude approvals froze Chinese host labels. Present the verified native
  // equivalents without changing their option IDs, responses or stored history.
  if (isClaudePermission(approval)) {
    if (option.optionId === 'claude.deny' && option.label === '拒绝') return 'No'
    if (option.optionId === 'claude.allow_once' && option.label === '允许一次') return 'Yes'
  }
  // Only Core-owned application text is localized. Runtime choices stay in their native language.
  return coreLabel ? t(option.label) : option.label
}

function isClaudePermission(approval: ActionApprovalView): boolean {
  return approval.adapterKind === 'claude-code-cli' && approval.nativeMethod === 'claude/permission_request'
}

function normalizedApprovalText(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

function ApprovalReason({ reason, expanded, onToggle }: {
  reason: string
  expanded: boolean
  onToggle(): void
}): JSX.Element {
  const reasonId = useId()
  const reasonRef = useRef<HTMLParagraphElement>(null)
  const [overflows, setOverflows] = useState(false)

  useLayoutEffect(() => {
    const element = reasonRef.current
    if (!element) return undefined
    const measure = (): void => {
      const lineHeight = Number.parseFloat(window.getComputedStyle(element).lineHeight)
      setOverflows(element.scrollHeight > lineHeight * 2 + 1)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    measure()
    return () => observer.disconnect()
  }, [reason])

  return <div className="approval-reason-wrap">
    <p ref={reasonRef} id={reasonId} className={expanded ? 'approval-reason is-expanded' : 'approval-reason'}>{reason}</p>
    {(overflows || expanded) && <button type="button" className="approval-reason-toggle"
      aria-expanded={expanded} aria-controls={reasonId} onClick={onToggle}>
      {expanded ? uiAttribute("收起全文") : uiAttribute("展开全文")}
    </button>}
  </div>
}

function PendingThreadWelcome({ snapshot, teamName }: { snapshot: ThreadSnapshot; teamName?: string }): React.JSX.Element | null {
  const members = snapshot.members.filter(member => member.membershipStatus === 'active')
  const lead = members.find(member => member.isDefaultLead)
  const participants = [lead, ...members.filter(member => member !== lead)].filter(member => !!member)
  if (participants.length === 0) return null
  const oneOnOne = snapshot.thread.conversationShape === 'one_on_one'
  const title = teamName ? uiAttribute('今天想让{0}做点什么？', teamName) : oneOnOne
    ? uiAttribute('今天想和{0}做点什么？', participants[0].displayName)
    : uiAttribute('今天想让大家做点什么？')
  return <section className="empty-camp-welcome pending-thread-welcome" aria-label={title}>
    <span className="pending-thread-avatars">
      {participants.slice(0, 3).map(member => <MemberAvatar key={member.agentId} agentId={member.agentId}
        avatarRef={member.avatarRef} displayName={member.displayName} size={participants.length === 1 ? 'profile' : 'list'} decorative />)}
    </span>
    <h2>{title}</h2>
    {oneOnOne ? <p>{uiAttribute('消息由{0}接收，@ 可邀请其他队员加入。', participants[0].displayName)}</p>
      : lead && <p>{uiAttribute('默认发给队长{0}，@ 可指定队员。', lead.displayName)}</p>}
  </section>
}

function EmptyThreadWelcome({
  snapshot,
  projectName,
  agents,
  firstRunThread,
  starterNotice,
  starterDisabled,
  onChoosePrompt
}: {
  snapshot: ThreadSnapshot
  projectName: string | null
  agents: AgentProfile[]
  firstRunThread: FirstRunThreadContext | null
  starterNotice: string | null
  starterDisabled: boolean
  onChoosePrompt(prompt: string, announceDraft?: boolean): void
}): JSX.Element {
  const mobile = useMobileLayout()
  const t = useUiText()
  const activeMembers = snapshot.members.filter((member) =>
    member.membershipStatus === 'active' && member.profilePresence === 'present'
  )
  const lead = activeMembers.find((member) => member.isDefaultLead)
    ?? snapshot.members.find((member) => member.isDefaultLead)
    ?? null
  const projectLabel = snapshot.thread.projectBindingKind === 'quick_chat'
    ? uiAttribute('快速对话')
    : projectName ?? uiAttribute('当前项目')

  if (firstRunThread) {
    const firstMember = activeMembers.find(
      (member) => member.agentId === firstRunThread.memberAgentId
    ) ?? lead
    const profile = agents.find(
      (agent) => agent.agentId === firstRunThread.memberAgentId
    ) ?? null
    const displayName = firstMember?.displayName ?? profile?.displayName ?? uiAttribute('队员')
    return (
      <FirstRunThreadWelcome
        displayName={displayName}
        agentId={firstRunThread.memberAgentId}
        avatarRef={firstMember?.avatarRef ?? profile?.avatarRef ?? null}
        starterNotice={starterNotice}
        starterDisabled={starterDisabled}
        onChoosePrompt={onChoosePrompt}
      />
    )
  }

  if (mobile) {
    return (
      <MobileEmptyThreadWelcome
        pending={snapshot.thread.activationState === 'pending'}
        starterDisabled={starterDisabled}
        onChoosePrompt={onChoosePrompt}
      />
    )
  }

  const runtimeSummary = emptyThreadRuntimeSummary(snapshot.members, agents)
  return (
    <section className="empty-camp-welcome camp-home-welcome" aria-labelledby="empty-camp-title">
      <h2 id="empty-camp-title">{uiAttribute("想先做些什么？")}</h2>
      <p className="camp-home-context">
        <span className="sr-only"><UiText zh={"当前协作配置："} /></span>
        <span className="camp-home-project" title={projectLabel}>{projectLabel}</span>
        <span className="camp-home-separator">·</span>
        <span>{lead ? t('队长{0}', lead.displayName) : t('默认队长未设置')}</span>
        <span className="camp-home-separator">·</span>
        <span>{activeMembers.length}<UiText zh={" 位队员"} /></span>
      </p>
      <div className="camp-home-actions" aria-label={uiAttribute("起步建议")}>
        {emptyThreadStarters().map((starter) => (
          <button type="button" key={starter.title} disabled={starterDisabled} onClick={() => onChoosePrompt(starter.prompt)}>
            {starter.title}
          </button>
        ))}
      </div>
      {runtimeSummary !==uiAttribute("智能体可用") && (
        <p className="camp-home-runtime" role="status">{runtimeSummary}</p>
      )}
    </section>
  )
}

function MobileEmptyThreadWelcome({
  pending,
  starterDisabled,
  onChoosePrompt
}: {
  pending: boolean
  starterDisabled: boolean
  onChoosePrompt(prompt: string, announceDraft?: boolean): void
}): JSX.Element {
  const [open, setOpen] = useState(false)
  const titleId = useId()
  const suggestionsId = useId()
  return (
    <section className="empty-camp-welcome mobile-empty-camp-welcome" aria-labelledby={titleId}>
      <h2 id={titleId}>{pending ? uiAttribute("开始一段新对话") : uiAttribute("开始这段协作")}</h2>
      <div className="mobile-starter-panel">
        <button
          type="button"
          className="mobile-starter-toggle"
          aria-expanded={open}
          aria-controls={suggestionsId}
          onClick={() => setOpen((current) => !current)}
        >
          <span><UiText zh={"起步建议"} /></span>
          <svg className={open ? 'is-open' : ''} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m6 8 4 4 4-4" />
          </svg>
        </button>
        {open && (
          <div className="mobile-starter-list" id={suggestionsId} aria-label={uiAttribute("起步建议")}>
            {emptyThreadStarters().map((starter) => (
              <button
                type="button"
                key={starter.title}
                disabled={starterDisabled}
                onClick={() => {
                  onChoosePrompt(starter.prompt)
                  setOpen(false)
                }}
              >
                <span>{starter.title}</span>
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m8 5 5 5-5 5" />
                </svg>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

function FirstRunThreadWelcome({
  displayName,
  agentId,
  avatarRef,
  starterNotice,
  starterDisabled,
  onChoosePrompt
}: {
  displayName: string
  agentId: string
  avatarRef: string | null
  starterNotice: string | null
  starterDisabled: boolean
  onChoosePrompt(prompt: string, announceDraft?: boolean): void
}): JSX.Element {
  const starters = firstRunThreadStarters()
  const t = useUiText()
  return (
    <section className="empty-camp-welcome first-run-camp-welcome" aria-labelledby="first-run-camp-title">
      <div className="first-run-camp-intro">
        <MemberAvatar
          agentId={agentId}
          avatarRef={avatarRef}
          displayName={displayName}
          decorative
          size="profile"
          className="first-run-camp-avatar"
        />
        <div>
          <h2 id="first-run-camp-title">{t('你好，我是{0}。', displayName)}</h2>
          <p><UiText zh={"从一件具体的事开始。"} /></p>
        </div>
      </div>

      <div className="first-run-starters" aria-label={uiAttribute("可选的起步内容")}>
        {starters.map((starter, index) => (
          <button
            type="button"
            key={starter.title}
            disabled={starterDisabled}
            onClick={() => onChoosePrompt(starter.prompt, true)}
          >
            <span className="first-run-starter-glyph" aria-hidden="true">
              {index < 2 ? <NavigationIcon name={index === 0 ? 'users' : 'calendar-clock'} /> : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="m8 7-5 5 5 5m8-10 5 5-5 5m-3-12-2 14" /></svg>}
            </span>
            <span><strong>{starter.title}</strong><small>{starter.body}</small></span>
          </button>
        ))}
      </div>

      <p className="first-run-draft-notice sr-only" role="status" aria-live="polite">
        {starterNotice}
      </p>
    </section>
  )
}

export function AgentRunFileChangesTimelineCard({
  changes,
  onOpenReview,
  onOpenCurrent
}: {
  changes: AgentRunFileChangesView
  onOpenReview(selectedEvidenceFileId: string | undefined, trigger: HTMLButtonElement): string | void
  onOpenCurrent(evidenceFileId: string, trigger: HTMLButtonElement): void
}): JSX.Element {
  const find = useOptionalFileFind()
  const [showAllFiles, setShowAllFiles] = useState(false)
  const visibleFiles = showAllFiles ? changes.files : changes.files.slice(0, 3)
  const additionalFileCount = Math.max(0, changes.files.length - 3)
  const defaultPreviewTarget = agentRunFileChangesPreviewTarget(changes)
  const hasReviewableDiff = defaultPreviewTarget?.kind === 'review'
  useEffect(() => {
    setShowAllFiles(false)
  }, [changes.agentRunId, changes.executionEpoch])
  return (
    <article className="timeline-node run-file-changes-card">
      <div className="run-file-changes-header-actions">
        <button
          className="run-file-changes-card-header"
          type="button"
          disabled={!defaultPreviewTarget}
          aria-label={hasReviewableDiff
            ? uiAttribute("查看 Files Changed，{0}", String(agentRunFileChangesSummaryLabel(changes)))
            : defaultPreviewTarget
              ? uiAttribute("打开当前文件 {0}，{1}", String(defaultPreviewTarget.file.path), String(agentRunFileChangesSummaryLabel(changes)))
              : `Files Changed${uiAttribute('，')}${agentRunFileChangesSummaryLabel(changes)}`}
          onClick={(event) => {
            if (!defaultPreviewTarget) return
            if (defaultPreviewTarget.kind === 'review') {
              onOpenReview(undefined, event.currentTarget)
            } else {
              onOpenCurrent(defaultPreviewTarget.file.evidenceFileId, event.currentTarget)
            }
          }}
        >
          <span className="run-file-changes-card-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M4 7h6l2 2h8v10H4Z" />
              <path d="M8 13h8M12 11v4" />
            </svg>
          </span>
          <span className="run-file-changes-card-copy">
            <strong>Files Changed</strong>
            <span>{agentRunFileChangesSummaryLabel(changes)}</span>
          </span>
          <span className="run-file-changes-card-view" aria-hidden="true">
            {hasReviewableDiff ? uiAttribute("查看变化") : uiAttribute("查看文件")}
          </span>
        </button>
        {find && <button type="button" className="file-find-icon" aria-label={uiAttribute("查找这次文件变化")} title={uiAttribute("查找这次文件变化")}
          disabled={!hasReviewableDiff}
          onClick={event => { const id = onOpenReview(undefined, event.currentTarget); if (id) find.request(id, true) }}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></svg>
        </button>}
      </div>
      <div className="run-file-changes-card-files" aria-label={uiAttribute("变更文件")}>
        {visibleFiles.map((file) => {
          return (
            <button
              key={file.evidenceFileId}
              className="run-file-change-file"
              type="button"
              aria-label={agentRunFileChangeHasReviewableDiff(file)
                ? uiAttribute("查看 {0} 的文件变化", String(file.path))
                : uiAttribute("打开当前文件预览：{0}", String(file.path))}
              onClick={(event) => {
                if (agentRunFileChangeHasReviewableDiff(file)) {
                  onOpenReview(file.evidenceFileId, event.currentTarget)
                } else {
                  onOpenCurrent(file.evidenceFileId, event.currentTarget)
                }
              }}
            >
              <RunFileChangePath path={file.path} />
              <span className="run-file-change-stats" aria-hidden="true">
                {file.additions !== undefined && file.deletions !== undefined
                  ? <>
                      {file.additions > 0 && <i className="addition">+{file.additions}</i>}
                      {file.deletions > 0 && <i className="deletion">−{file.deletions}</i>}
                    </>
                  : <i>{file.operationCount}<UiText zh={" 次修改"} /></i>}
              </span>
              <svg className="run-file-change-file-arrow" viewBox="0 0 16 16" aria-hidden="true">
                <path d="m6.25 3.75 4 4.25-4 4.25" />
              </svg>
            </button>
          )
        })}
        {additionalFileCount > 0 && (
          <button
            className="run-file-changes-more-files"
            type="button"
            aria-expanded={showAllFiles}
            onClick={() => setShowAllFiles((visible) => !visible)}
          >
            <span>{showAllFiles ? uiAttribute("收起文件") : uiAttribute("再显示 {0} 个文件", String(additionalFileCount))}</span>
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="m4.75 6.25 3.25 3.5 3.25-3.5" />
            </svg>
          </button>
        )}
      </div>
    </article>
  )
}


function RunInterruptionMarker({ run, author, onOpen }: {
  run: AgentRunView
  author: string
  onOpen: (agentId: string, trigger: HTMLButtonElement, options: { runId: string }) => void
}): JSX.Element {
  return (
    <div className="run-interruption-marker" data-interrupted-run-id={run.id}>
      <button type="button" className="run-interruption-trigger"
        aria-label={uiAttribute("已停止，查看{0}的本次执行", author)}
        title={uiAttribute("查看本次执行")}
        onClick={(event) => onOpen(run.agentId, event.currentTarget, { runId: run.id })}>
        <ExecutionStatusGlyph status="stopped" />
        <UiText zh={"已停止"} />
      </button>
    </div>
  )
}

function StopOutcomeEvent({
  item,
  onOpenDrawer
}: {
  item: Extract<ThreadConversationTimelineItem, { kind: 'stop_event' }>
  onOpenDrawer?: (trigger: HTMLButtonElement) => void
}): JSX.Element {
  return (
    <div className="timeline-node run-stopped-event" role="status">
      <div>
        <span><i aria-hidden="true" /><UiText zh={"你已在 "} />{item.elapsedLabel}<UiText zh={"后停止"} /></span>
        {item.hasUnsettledExternalEffects && onOpenDrawer && (
          <button type="button" onClick={(event) => onOpenDrawer(event.currentTarget)}><UiText zh={"结果待确认 · 查看执行详情"} /></button>
        )}
      </div>
    </div>
  )
}

export function defaultRecipientMentionAgentId(
  message: Pick<ThreadMessageView, 'authorType' | 'addressMode' | 'addressedAgentIds'>
): string | null {
  const humanAuthored = message.authorType === 'user'
    || message.authorType === 'external_principal'
  return humanAuthored
    && message.addressMode === 'default'
    && message.addressedAgentIds.length === 1
    ? message.addressedAgentIds[0]
    : null
}

function ReplyParentQuote({
  parent,
  projectedBody,
  authorLabel,
  unavailable,
  deleted,
  loading,
  onReveal
}: {
  parent: ThreadMessageView | null
  projectedBody: string
  authorLabel: string | null
  unavailable: boolean
  deleted?: boolean
  loading: boolean
  onReveal(): void
}): JSX.Element {
  if (!parent || deleted) {
    return (
      <button type="button" onClick={onReveal} className={`reply-parent-quote${unavailable ? ' is-unavailable' : ''}`}>
        <span className="reply-quote-prefix">{uiAttribute('回复')}</span>
        <span>{deleted ? uiAttribute("原消息已删除") : unavailable ? uiAttribute("引用的消息当前不可用") : loading ? uiAttribute("正在载入引用…") : uiAttribute("引用消息")}</span>
      </button>
    )
  }
  return (
    <MessageQuotePreview
      authorLabel={authorLabel ?? uiAttribute("原消息")}
      body={projectedBody}
      onReveal={onReveal}
    />
  )
}

function MessageSurface({
  timestamp,
  copied,
  hasDelivery,
  showActions = true,
  actionAfter,
  editInline,
  onFork,
  forkBusy,
  onReply,
  onCopy,
  onSelect,
  onWithdraw,
  onEdit,
  onDelete,
  deleteDisabled = false,
  withdrawing = false,
  children
}: {
  timestamp?: React.ReactNode
  copied: boolean
  hasDelivery: boolean
  showActions?: boolean
  actionAfter?: React.ReactNode
  editInline?: boolean
  onFork?(): void
  forkBusy?: boolean
  onReply?(modality: ReplyFocusModality): void
  onCopy?(): void
  onSelect?(): void
  onWithdraw?(): void
  onEdit?(): void
  onDelete?(): void
  deleteDisabled?: boolean
  withdrawing?: boolean
  children: React.ReactNode
}): JSX.Element {
  return (
    <div className={`message-surface${hasDelivery ? ' has-delivery' : ''}${copied ? ' copied' : ''}`}>
      {children}
      {showActions && (
        <div className="message-action-line">
          <MessageActions
            timestamp={timestamp}
            copied={copied}
            onReply={onReply}
            onCopy={onCopy}
            onSelect={onSelect}
            onWithdraw={onWithdraw}
            onEdit={onEdit}
            editInline={editInline}
            onFork={onFork}
            forkBusy={forkBusy}
            onDelete={onDelete}
            deleteDisabled={deleteDisabled}
            withdrawing={withdrawing}
          />
          {actionAfter}
        </div>
      )}
    </div>
  )
}

export function MessageActions({
  timestamp,
  timeAfter = false,
  copied,
  className,
  afterCopy,
  editInline = false,
  onReply,
  onCopy,
  onSelect,
  onWithdraw,
  onEdit,
  onDelete,
  deleteDisabled = false,
  onFork,
  forkBusy = false,
  withdrawing = false
}: {
  timestamp?: React.ReactNode
  timeAfter?: boolean
  copied: boolean
  className?: string
  afterCopy?: React.ReactNode
  editInline?: boolean
  onReply?(modality: ReplyFocusModality): void
  onCopy?(): void
  onSelect?(): void
  onWithdraw?(): void
  onEdit?(): void
  onDelete?(): void
  deleteDisabled?: boolean
  onFork?(): void
  forkBusy?: boolean
  withdrawing?: boolean
}): JSX.Element {
  return (
    <div
      className={`message-actions${copied ? ' copied' : ''}${onFork ? ' has-fork' : ''}${className ? ` ${className}` : ''}`}
      role="group"
      aria-label={uiAttribute("消息操作")}
    >
      {onCopy && <span className="copy-feedback" role="status" aria-live="polite">
        {copied ? uiAttribute("已复制") : ''}
      </span>}
      {!timeAfter && timestamp}
      {onCopy && <MessageCopyButton copied={copied} onCopy={onCopy} />}
      {afterCopy}
      {editInline && onEdit && <button type="button" className="message-edit-button"
        aria-label={uiAttribute('编辑这条消息')} title={uiAttribute('编辑')} onClick={onEdit}><QueueEditIcon /></button>}
      {onWithdraw && (
        <button
          className="message-withdraw-button"
          type="button"
          aria-label={withdrawing ? uiAttribute("正在撤回这条消息") : uiAttribute("撤回这条消息")}
          title={uiAttribute("撤回")}
          disabled={withdrawing}
          onClick={onWithdraw}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9 7H5v-4" />
            <path d="M5.4 7.1A8 8 0 1 1 4.2 15" />
          </svg>
        </button>
      )}
      {onReply && (
        <button
          className="message-reply-button"
          type="button"
          aria-label={uiAttribute("回复这条消息")}
          title={uiAttribute("回复")}
          onClick={(event) => onReply(event.detail === 0 ? 'keyboard' : 'pointer')}
        >
          <MessageReplyIcon />
        </button>
      )}
      {(onFork || (!editInline && onEdit) || onDelete) ? <DropdownMenu.Root modal={false}>
        <DropdownMenu.Trigger asChild><button className="message-more-button" type="button" title={uiAttribute('更多消息操作')} aria-label={uiAttribute('更多消息操作')}><MoreMenuIcon /></button></DropdownMenu.Trigger>
        <DropdownMenu.Portal><DropdownMenu.Content className="sidebar-action-menu message-action-menu" align="start" sideOffset={4} collisionPadding={8} onCloseAutoFocus={event => event.preventDefault()} loop>
          {!editInline && onEdit && <DropdownMenu.Item className="sidebar-action-menu-item" onSelect={onEdit}>
            <SidebarMenuIcon kind="edit" /><span><UiText zh="编辑" /></span>
          </DropdownMenu.Item>}
          {onFork && <DropdownMenu.Item className="sidebar-action-menu-item" disabled={forkBusy} onSelect={onFork}><ForkIcon /><span>{uiAttribute('从此处分叉')}</span></DropdownMenu.Item>}
          {onSelect && <DropdownMenu.Item className="sidebar-action-menu-item" onSelect={onSelect}><MessageSelectGlyph /><span>{uiAttribute('多选')}</span></DropdownMenu.Item>}
          {onDelete && <>
            {(onEdit || onFork || onSelect) && <DropdownMenu.Separator className="sidebar-action-menu-separator" />}
            <DropdownMenu.Item className="sidebar-action-menu-item danger" disabled={deleteDisabled} onSelect={onDelete}>
              <SidebarMenuIcon kind="trash" /><span><UiText zh="删除" /></span>
            </DropdownMenu.Item>
          </>}
        </DropdownMenu.Content></DropdownMenu.Portal>
      </DropdownMenu.Root> : onSelect && <MessageSelectButton onSelect={onSelect} />}
      {timeAfter && timestamp}
    </div>
  )
}

function MessageReplyIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20 18v-2a4 4 0 0 0-4-4H4" />
      <path d="m9 17-5-5 5-5" />
    </svg>
  )
}

export function TruncatedStructuredMessageBody({
  body,
  content,
  members,
  pendingMemberProfiles = EMPTY_PENDING_MEMBER_PROFILES,
  leadingRecipientAgentId,
  truncate,
  edited = false,
  forceExpanded,
  renderLeadingCurrentUserMarkdown = false,
  onActivateCurrentUserMention,
  onActivateMemberMention,
  onActivateAllMembersMention,
  onActivateSkillMention,
  onFileReference
}: {
  body: string
  content: StructuredThreadMessageContent | null
  members: ThreadSnapshot['members']
  pendingMemberProfiles?: readonly PendingMemberMentionProfile[]
  leadingRecipientAgentId?: string | null
  truncate: boolean
  edited?: boolean
  forceExpanded: boolean
  renderLeadingCurrentUserMarkdown?: boolean
  onActivateCurrentUserMention?(trigger: HTMLElement, focusPanel: boolean): void
  onActivateMemberMention?(
    agentId: string,
    trigger: HTMLElement,
    focusPanel: boolean
  ): void
  onActivateAllMembersMention?(trigger: HTMLElement, focusPanel: boolean): void
  onActivateSkillMention?(skillId: string, trigger: HTMLElement): void
  onFileReference?: FileReferenceActivation
}): JSX.Element {
  const projection = useMemo(
    () => truncate ? collapsedMessageProjection(body, content) : null,
    [body, content, truncate]
  )
  const [expanded, setExpanded] = useState(false)
  const contentId = useId()
  const displayFullMessage = forceExpanded || expanded || projection === null
  const displayBody = displayFullMessage ? body : projection.body
  const displayContent = displayFullMessage ? content : projection.content

  const messageBody = (
    <StructuredMessageBody
      body={displayBody}
      contentComplete={displayFullMessage}
      edited={edited}
      content={displayContent}
      members={members}
      pendingMemberProfiles={pendingMemberProfiles}
      leadingRecipientAgentId={leadingRecipientAgentId}
      renderLeadingCurrentUserMarkdown={renderLeadingCurrentUserMarkdown}
      onActivateCurrentUserMention={onActivateCurrentUserMention}
      onActivateMemberMention={onActivateMemberMention}
      onActivateAllMembersMention={onActivateAllMembersMention}
      onActivateSkillMention={onActivateSkillMention}
      onFileReference={onFileReference}
    />
  )
  if (!projection || forceExpanded) return messageBody

  return (
    <div className="message-long-copy">
      <div id={contentId}>{messageBody}</div>
      <button
        className="message-long-toggle"
        type="button"
        aria-controls={contentId}
        aria-expanded={expanded}
        onClick={() => setExpanded((current) => !current)}
      >
        <span>{expanded ? uiAttribute("收起") : uiAttribute("展开")}</span>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
      <span className="sr-only" aria-live="polite" data-quote-exclude>
        {expanded ? uiAttribute("全文已展开") : uiAttribute("其余内容已收起")}<UiText zh={"，共 "} />{projection.lineCount}<UiText zh={" 行"} /></span>
    </div>
  )
}

export function AgentMessageMarkdownBody({
  body,
  content,
  members,
  pendingMemberProfiles = EMPTY_PENDING_MEMBER_PROFILES,
  onActivateMemberMention,
  onFileReference
}: {
  body: string
  content: StructuredThreadMessageContent | null
  members: ThreadSnapshot['members']
  pendingMemberProfiles?: readonly PendingMemberMentionProfile[]
  onActivateMemberMention(agentId: string, trigger: HTMLElement, focusPanel: boolean): void
  onFileReference?: FileReferenceActivation
}): JSX.Element {
  const theme = useOptionalFilePreview()?.resolvedTheme ?? 'day'
  // Only authoritative leading tokens form a recipient prefix. Literal @names
  // stay Markdown text; the Renderer never derives addressing from the body.
  if (!content?.some((segment) => segment.kind === 'member_mention')) {
    return <MessageMarkdown theme={theme} onFileReference={onFileReference}>{body}</MessageMarkdown>
  }
  let prefixLength = 0
  for (const [index, segment] of content.entries()) {
    if (segment.kind === 'member_mention') prefixLength = index + 1
    else if (segment.kind !== 'text' || segment.text.trim().length > 0) break
  }
  const { markdown: markdownBody, inlineContent } = inlineMentionMarkdown(
    content.slice(prefixLength), members, pendingMemberProfiles, onActivateMemberMention
  )
  if (prefixLength === 0) {
    return <MessageMarkdown theme={theme} onFileReference={onFileReference} inlineContent={inlineContent}>{markdownBody}</MessageMarkdown>
  }

  const hasBody = markdownBody.trim().length > 0
  const inlineBody = hasBody && !/^\s*[\r\n]/u.test(markdownBody)
  const prefix = (
    <StructuredMessageBody
      inline={hasBody}
      body=""
      content={content.slice(0, prefixLength)}
      members={members}
      pendingMemberProfiles={pendingMemberProfiles}
      onActivateMemberMention={onActivateMemberMention}
    />
  )
  return (
    <div className="member-mention-markdown-body" data-inline-body={inlineBody}>
      {hasBody ? (
        <MessageMarkdown theme={theme}
          className="member-mention-markdown-content"
          leadingContent={prefix}
          inlineLeadingContent={inlineBody}
          inlineContent={inlineContent}
          onFileReference={onFileReference}
        >
          {markdownBody}
        </MessageMarkdown>
      ) : prefix}
    </div>
  )
}

export function StructuredMessageBody({
  body,
  edited = false,
  content,
  members,
  pendingMemberProfiles = EMPTY_PENDING_MEMBER_PROFILES,
  leadingRecipientAgentId,
  inline = false,
  contentComplete = true,
  renderLeadingCurrentUserMarkdown = false,
  onActivateCurrentUserMention,
  onActivateMemberMention,
  onActivateAllMembersMention,
  onActivateSkillMention,
  onFileReference
}: {
  body: string
  edited?: boolean
  content: StructuredThreadMessageContent | null
  members: ThreadSnapshot['members']
  pendingMemberProfiles?: readonly PendingMemberMentionProfile[]
  leadingRecipientAgentId?: string | null
  inline?: boolean
  contentComplete?: boolean
  renderLeadingCurrentUserMarkdown?: boolean
  onActivateCurrentUserMention?(trigger: HTMLElement, focusPanel: boolean): void
  onActivateMemberMention?(
    agentId: string,
    trigger: HTMLElement,
    focusPanel: boolean
  ): void
  onActivateAllMembersMention?(trigger: HTMLElement, focusPanel: boolean): void
  onActivateSkillMention?(skillId: string, trigger: HTMLElement): void
  onFileReference?: FileReferenceActivation
}): JSX.Element {
  const theme = useOptionalFilePreview()?.resolvedTheme ?? 'day'
  const memberById = new Map(members.map((member) => [member.agentId, member]))
  const pendingProfileById = new Map(pendingMemberProfiles.map((profile) => [profile.agentId, profile]))
  const mentionNames = [...pendingMemberProfiles, ...members]
  const leadingRecipientPrefix = leadingRecipientAgentId ? (
    <span className="default-recipient-mention-prefix" data-quote-exclude="">
      <MemberMentionToken
        agentId={leadingRecipientAgentId}
        member={memberById.get(leadingRecipientAgentId)}
        pendingProfile={pendingProfileById.get(leadingRecipientAgentId)}
        onActivate={onActivateMemberMention}
      />
      {body.length > 0 && !/^\s/u.test(body) ? ' ' : ''}
    </span>
  ) : null
  const markdownBody = renderLeadingCurrentUserMarkdown && content !== null
    ? projectLeadingCurrentUserMentionMarkdownBody(content, mentionNames)
    : null
  const editedMark = edited ? <span className="public-message-edited" data-quote-exclude=""><UiText zh="（已编辑）" /></span> : null
  if (content === null) {
    return <p>{leadingRecipientPrefix}<FileReferenceText text={body} onActivate={onFileReference} />{editedMark}</p>
  }
  if (markdownBody !== null) {
    const inlineMentions = content.some((segment) => segment.kind === 'member_mention')
      ? inlineMentionMarkdown(content.slice(1), members, pendingMemberProfiles, onActivateMemberMention)
      : null
    return (
      <div className="current-user-markdown-body">
        {leadingRecipientPrefix}
        <span className="current-user-mention-prefix">
          <CurrentUserMentionToken onActivate={onActivateCurrentUserMention} />
          {markdownBody.length > 0 ? ' ' : ''}
        </span>
        {markdownBody.length > 0 && (
          <MessageMarkdown theme={theme} contentComplete={contentComplete} className="current-user-markdown-content" onFileReference={onFileReference} inlineContent={inlineMentions?.inlineContent}>
            {inlineMentions?.markdown ?? markdownBody}
          </MessageMarkdown>
        )}
      </div>
    )
  }
  if (renderLeadingCurrentUserMarkdown && content.some((segment) => segment.kind === 'current_user_mention')) {
    const { markdown, inlineContent } = inlineMentionMarkdown(
      content, members, pendingMemberProfiles, onActivateMemberMention, onActivateCurrentUserMention
    )
    return <MessageMarkdown theme={theme} contentComplete={contentComplete} onFileReference={onFileReference} inlineContent={inlineContent}>{markdown}</MessageMarkdown>
  }
  const Tag = inline ? 'span' : 'p'
  return (
    <Tag className="structured-message-body">
      {leadingRecipientPrefix}
      {content.map((segment, index) => {
        if (segment.kind === 'text') {
          // Core's quote separator belongs to the plain-text/context projection;
          // the shared preview already owns the visual gap before the message.
          const text = content[index - 1]?.kind === 'external_quote'
            ? segment.text.replace(/^\n\n/u, '')
            : segment.text
          return text ? (
            <span key={`text-${index}`}>
              <FileReferenceText text={text} onActivate={onFileReference} />
            </span>
          ) : null
        }
        if (segment.kind === 'current_user_mention') {
          return (
            <span key={`current-user-${index}`}>
              <CurrentUserMentionToken onActivate={onActivateCurrentUserMention} />
              {index === 0 && content.slice(1).some((candidate) => (
                candidate.kind !== 'text' || candidate.text.length > 0
              )) ? ' ' : ''}
            </span>
          )
        }
        if (segment.kind === 'project_file_reference') return <InlineProjectFileReference key={`file-${index}`} file={segment} files={content.filter(item => item.kind === 'project_file_reference')} />
        if (isReferenceSegment(segment)) return <InlineThreadReference key={`reference-${index}`} segment={segment} />
        if (segment.kind === 'skill_mention') {
          return (
            <button
              type="button"
              className="message-mention-token skill-mention is-interactive"
              aria-label={uiAttribute("预览 Skill /{0} 文件", String(segment.nameAtSend))}
              key={`skill-${index}-${segment.skillId}`}
              onClick={(event) => onActivateSkillMention?.(segment.skillId, event.currentTarget)}
            >
              /{segment.nameAtSend}
            </button>
          )
        }
        if (segment.kind === 'external_quote') {
          const excerpt = [
            segment.body,
            ...segment.attachmentSummaries.map((attachment) => `[附件] ${attachment.name}`)
          ].filter((text) => text.trim().length > 0).join(' ')
          return (
            <MessageQuotePreview
              key={`external-quote-${index}`}
              authorLabel={segment.senderDisplayName}
              body={excerpt || uiAttribute('（无文本）')}
            />
          )
        }
        if (segment.kind === 'all_members_mention') {
          const interactive = Boolean(onActivateAllMembersMention)
          return (
            <span
              className={`message-mention-token all-members${interactive ? ' is-interactive' : ''}`}
              role={interactive ? 'button' : undefined}
              tabIndex={interactive ? 0 : undefined}
              aria-label={interactive ? uiAttribute("查看所有队员范围") : undefined}
              aria-haspopup={interactive ? 'dialog' : undefined}
              aria-expanded={interactive ? false : undefined}
              key={`all-${index}`}
              onClick={(event) => {
                if (!onActivateAllMembersMention || window.getSelection()?.toString()) return
                onActivateAllMembersMention(event.currentTarget, false)
              }}
              onKeyDown={(event) => {
                if (!onActivateAllMembersMention || (event.key !== 'Enter' && event.key !== ' ')) return
                event.preventDefault()
                onActivateAllMembersMention(event.currentTarget, true)
              }}
            ><UiText zh={"@所有队员"} /></span>
          )
        }
        return (
          <MemberMentionToken
            key={`member-${index}-${segment.agentId}`}
            agentId={segment.agentId}
            member={memberById.get(segment.agentId)}
            pendingProfile={pendingProfileById.get(segment.agentId)}
            onActivate={onActivateMemberMention}
          />
        )
      })}
      {editedMark}
    </Tag>
  )
}

function MemberMentionToken({
  agentId,
  member,
  pendingProfile,
  onActivate
}: {
  agentId: string
  member: ThreadSnapshot['members'][number] | undefined
  pendingProfile?: PendingMemberMentionProfile
  onActivate?(agentId: string, trigger: HTMLElement, focusPanel: boolean): void
}): JSX.Element {
  const available = Boolean(
    member
    && member.membershipStatus === 'active'
    && member.profilePresence !== 'removed'
  )
  const pending = !member && Boolean(pendingProfile)
  const displayName = member?.displayName ?? pendingProfile?.displayName ?? uiAttribute('不可用队员')
  const interactive = Boolean(available && onActivate)
  const showMemberProfile = (
    trigger: HTMLElement,
    respectTextSelection: boolean,
    focusPanel: boolean
  ): void => {
    if (!interactive || !member || !onActivate) return
    if (respectTextSelection && window.getSelection()?.toString()) return
    onActivate(member.agentId, trigger, focusPanel)
  }
  return (
    <span
      className={`message-mention-token${available || pending ? '' : ' is-unavailable'}${interactive ? ' is-interactive' : ''}`}
      data-agent-id={agentId}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={pending ? uiAttribute('队员 {0} 的名册正在同步', displayName) : interactive && member ? uiAttribute("查看{0}的基础信息", String(member.displayName)) : undefined}
      aria-haspopup={interactive ? 'dialog' : undefined}
      aria-expanded={interactive ? false : undefined}
      title={pending ? uiAttribute('正在同步队员名册') : available && member ? uiAttribute("查看{0}的基础信息", String(member.displayName)) : uiAttribute("该队员已不可用")}
      onClick={(event) => showMemberProfile(event.currentTarget, true, false)}
      onKeyDown={(event) => {
        if ((event.key !== 'Enter' && event.key !== ' ') || !interactive) return
        event.preventDefault()
        showMemberProfile(event.currentTarget, false, true)
      }}
    >
      @{displayName}
    </span>
  )
}

function CurrentUserMentionToken({ onActivate }: {
  onActivate?(trigger: HTMLElement, focusPanel: boolean): void
}): JSX.Element {
  const { profile } = useCurrentUserProfile()
  const displayName = currentUserDisplayName(profile)
  return (
    <span
      className={`message-mention-token current-user${onActivate ? ' is-interactive' : ''}`}
      data-quote-current-user-name={displayName}
      role={onActivate ? 'button' : undefined}
      tabIndex={onActivate ? 0 : undefined}
      aria-label={onActivate ? uiAttribute("查看{0}的个人资料", String(displayName)) : uiAttribute("提及当前用户：{0}", String(displayName))}
      aria-haspopup={onActivate ? 'dialog' : undefined}
      aria-expanded={onActivate ? false : undefined}
      onClick={(event) => {
        if (window.getSelection()?.toString()) return
        onActivate?.(event.currentTarget, false)
      }}
      onKeyDown={(event) => {
        if (!onActivate || (event.key !== 'Enter' && event.key !== ' ')) return
        event.preventDefault()
        onActivate(event.currentTarget, true)
      }}
    >
      @{displayName}
    </span>
  )
}

function MessageCopyButton({
  copied,
  onCopy
}: {
  copied: boolean
  onCopy(): void
}): JSX.Element {
  return (
    <button
      className="message-copy-button"
      type="button"
      aria-label={copied ? uiAttribute("已复制这条消息") : uiAttribute("复制这条消息")}
      title={uiAttribute("复制")}
      onClick={() => { dismissMessageQuoteSelection(); onCopy() }}
    >
      <CopyIcon copied={copied} />
    </button>
  )
}


export function MessageAttachmentGroups({
  attachments,
  runtimeImages = [],
  threadId,
  messageId,
  presentation,
  onNotify
}: {
  attachments: ThreadMessageAttachmentView[]
  runtimeImages?: GalleryImage[]
  threadId: string
  messageId: string
  presentation: 'user' | 'agent'
  onNotify: (message: string) => void
}): JSX.Element | null {
  const groups = partitionMessageAttachments(attachments)
  const images: GalleryImage[] = [
    ...groups.images.map((image): GalleryImage => ({
      kind: 'attachment',
      threadId,
      locator: { owner: 'message', threadId, messageId, attachmentRefId: image.id },
      image
    })),
    ...runtimeImages
  ]
  if (images.length === 0 && groups.files.length === 0) return null

  if (presentation === 'user') {
    return (
      <section className="message-attachments user-message-attachments" aria-label={uiAttribute("消息附件")}>
        {images.length > 0 && (
          <div className="user-message-images">
            <ImageGallery images={images} variant="user-attachment" />
          </div>
        )}
        {groups.files.length > 0 && (
          <div className="user-message-files" role="group" aria-label={uiAttribute("消息文件")}>
            {groups.files.map((attachment) => (
              <AttachmentCard
                attachment={attachment}
                locator={{ owner: 'message', threadId, messageId, attachmentRefId: attachment.id }}
                key={attachment.id}
                onNotify={onNotify}
                presentation="user-timeline"
              />
            ))}
          </div>
        )}
      </section>
    )
  }

  return (
    <section className="message-attachments agent-message-outputs" aria-label={uiAttribute("Agent 交付")}>
      {images.length > 0 && (
        <div className="agent-output-images">
          <ImageGallery images={images} variant="agent-output" />
        </div>
      )}
      {groups.files.length > 0 && (
        <div className="agent-output-files">
          <div className="agent-output-file-grid" role="group" aria-label={uiAttribute("Agent 交付文件：{0} 个", String(groups.files.length))}>
            {groups.files.map((attachment) => (
              <AttachmentCard
                attachment={attachment}
                locator={{ owner: 'message', threadId, messageId, attachmentRefId: attachment.id }}
                key={attachment.id}
                onNotify={onNotify}
                presentation="agent-timeline"
              />
            ))}
          </div>
        </div>
      )}
    </section>
  )
}


function attachmentErrorMessage(error: unknown): string {
  const message = readErrorMessage(error)
  if (message.includes('25 MiB')) return uiAttribute("文件超过 25 MiB")
  if (message.includes('attachment_unreadable')) return uiAttribute("文件当前无法读取")
  if (message.includes('attachment_kind_changed')) return uiAttribute("文件类型已变化")
  if (message.includes('legacy_draft.attachments_locked')) return uiAttribute("请先发送或移除旧版草稿附件")
  if (message.includes('unsupported item')) return uiAttribute("文件夹包含不支持的项目")
  if (message.includes('regular files and directories')) return uiAttribute("仅支持普通文件或文件夹")
  return uiAttribute("安全接入失败，可移除后重试")
}

function replyDraftErrorMessage(error: unknown): string {
  const message = readErrorMessage(error)
  if (message.includes('draft_changed')) return uiAttribute("草稿已在其他位置更新，请重试。")
  if (message.includes('mention_target_unavailable')) {
    return uiAttribute("所选成员当前不可接收，请选择其他成员。")
  }
  if (message.includes('camp_message.invalid_reply')) return uiAttribute("引用的消息当前不可用。")
  if (message.includes('continuation_replacement_invalid')) {
    return uiAttribute("原接收者当前不可接收，请选择其他成员。")
  }
  if (message.includes('continuation_source_invalid')) {
    return uiAttribute("延续来源已经变化，草稿已刷新，请重新确认接收者。")
  }
  return uiAttribute("接收者状态未能更新，草稿内容已保留，请重试。")
}

type TaskTimelineCardPresentation = {
  headline: string
  noteLabel: string
  note: string
  unassigned: boolean
}

function taskTimelineCardPresentation(task: TaskView, t: ReturnType<typeof useUiText>): TaskTimelineCardPresentation {
  if (task.status === 'pending' && !task.assigneeAgentId) {
    return {
      headline: t('任务等待重新分配'),
      noteLabel: t('需要处理'),
      note: t('等待用户或默认负责人重新分配'),
      unassigned: true
    }
  }
  if (task.status === 'pending') {
    return {
      headline: t('任务责任已更新'),
      noteLabel: t('当前'),
      note: t('等待负责人开始；创建不会自动启动执行'),
      unassigned: false
    }
  }
  if (task.status === 'in_progress') {
    return {
      headline: t('任务正在推进'),
      noteLabel: t('当前'),
      note: t('任务处于进行中；打开详情可查看责任与关联执行'),
      unassigned: false
    }
  }
  if (task.status === 'blocked') {
    return {
      headline: t('任务暂时受阻'),
      noteLabel: t('阻塞原因'),
      note: task.blockedReason?.trim() || t('阻塞原因尚未提供'),
      unassigned: false
    }
  }
  if (task.status === 'completed') {
    return {
      headline: t('任务已经完成'),
      noteLabel: t('完成摘要'),
      note: task.completionSummary?.trim() || t('完成摘要尚未提供'),
      unassigned: false
    }
  }
  return {
    headline: t('任务已经取消'),
    noteLabel: t('取消原因'),
    note: task.cancelReason?.trim() || t('取消原因尚未提供'),
    unassigned: false
  }
}

function TaskTimelineStatusIcon({
  status,
  unassigned
}: {
  status: TaskStatus
  unassigned: boolean
}): JSX.Element {
  if (unassigned) {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="9" cy="8" r="2.75" />
        <path d="M4.5 18c.65-3 2.2-4.5 4.5-4.5 1.45 0 2.6.58 3.4 1.72" />
        <path d="M17.5 7.5v6M14.5 10.5h6" />
      </svg>
    )
  }
  if (status === 'in_progress') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" />
        <path d="m10 8.5 5 3.5-5 3.5Z" />
      </svg>
    )
  }
  if (status === 'blocked') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M8 3.5h8L20.5 8v8L16 20.5H8L3.5 16V8Z" />
        <path d="M12 7.5v5.75M12 16.5h.01" />
      </svg>
    )
  }
  if (status === 'completed') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" />
        <path d="m8.25 12.15 2.4 2.4 5.25-5.35" />
      </svg>
    )
  }
  if (status === 'cancelled') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" />
        <path d="m9 9 6 6M15 9l-6 6" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5v4.8l3 1.8" />
    </svg>
  )
}

export function TaskTimelineCard({
  task,
  assigneeName,
  onOpen
}: {
  task: TaskView
  assigneeName: string
  onOpen(): void
}): JSX.Element {
  const descriptionId = useId()
  const t = useUiText()
  const presentation = taskTimelineCardPresentation(task, t)
  const ownerStyle = task.assigneeAgentId
    ? { '--task-owner-accent': identityColorToken(task.assigneeAgentId) } as CSSProperties
    : undefined
  return (
    <button
      aria-label={uiAttribute("打开任务：{0}", String(task.title))}
      aria-describedby={descriptionId}
      className={`timeline-node timeline-event-card task-event-card status-${task.status}${presentation.unassigned ? ' is-unassigned' : ''}`}
      data-task-assignment={presentation.unassigned ? 'unassigned' : 'assigned'}
      data-task-status={task.status}
      style={ownerStyle}
      type="button"
      onClick={onOpen}
    >
      <span className="task-card-glyph" aria-hidden="true">
        <TaskTimelineStatusIcon status={task.status} unassigned={presentation.unassigned} />
      </span>
      <span className="task-card-copy">
        <span className="task-card-state-row">
          <span className="task-card-headline">{presentation.headline}</span>
          <span className="event-card-status">{taskStatusLabel(task.status)}</span>
        </span>
        <strong className="task-card-title">{task.title}</strong>
        <span className="task-card-meta">
          <span className={`task-card-owner${presentation.unassigned ? ' is-unassigned' : ''}`}>
            <i className="task-owner-mark" aria-hidden="true" />
            <span><UiText zh={"负责人 · "} />{assigneeName}</span>
          </span>
          <time dateTime={task.updatedAt}><UiText zh={"更新于 "} />{messageClockTime(task.updatedAt)}</time>
        </span>
        <span className="task-card-note">
          <b>{presentation.noteLabel}</b>
          <span>{presentation.note}</span>
        </span>
      </span>
      <span className="task-card-chevron" aria-hidden="true">
        <svg viewBox="0 0 16 16">
          <path d="m6 3.5 4.5 4.5L6 12.5" />
        </svg>
      </span>
      <span className="sr-only" id={descriptionId}><UiText zh={"状态："} />{taskStatusLabel(task.status)}<UiText zh={"；负责人："} />{assigneeName}；
        {presentation.noteLabel}：{presentation.note}
      </span>
    </button>
  )
}

type RunExecutionHistoryStatus = 'idle' | 'loading' | 'ready' | 'failed'

function RunExecutionContent({
  run,
  windowedEvidence = false,
  liveRevision,
  progress,
  runtimeFeedback,
  threadId,
  truncatedEvidence,
  historicalEvidence,
  historyStatus,
  finalBody,
  cancelling,
  showStopFeedback,
  onLoadHistoricalEvidence,
  onFileOpenError
}: {
  run: AgentRunView
  windowedEvidence?: boolean
  liveRevision?: unknown
  progress?: LiveExecutionProgress
  runtimeFeedback: Pick<LiveExecutionProgress, 'runtimePhase' | 'runtimeThinkingTitle'>
  threadId: string
  truncatedEvidence: AgentRunExecutionEvidenceView[]
  historicalEvidence: AgentRunExecutionEvidenceView[] | null
  historyStatus: RunExecutionHistoryStatus
  finalBody: string | null
  cancelling: boolean
  showStopFeedback: boolean
  onLoadHistoricalEvidence(): Promise<void>
  onFileOpenError(message: string): void
}): JSX.Element {
  const theme = useOptionalFilePreview()?.resolvedTheme ?? 'day'
  const client = useThreadClient()
  const mobile = useMobileLayout()
  const nonTerminal = NON_TERMINAL_RUNS.has(run.status)
  const publicFailure = run.status === 'failed' ? run.failure : null
  const showUnsettledWarning = agentRunShowsUnsettledWarning(run)
  const [narrationBodies, setNarrationBodies] = useState<Map<string, string>>(new Map())
  const windowPage = useExecutionWindow(windowedEvidence, threadId, run, liveRevision, narrationBodies)
  const displayedEvidence = windowedEvidence ? windowPage.evidence : historicalEvidence
  const narrationEvidence = displayedEvidence ?? truncatedEvidence
  const narrationCache = useRef(new Map<string, { stamp: string; body: string }>())
  const latestNarrationIds = useRef(new Set<string>())
  const [narrationStatus, setNarrationStatus] = useState<RunExecutionHistoryStatus>('idle')
  const [narrationRetry, setNarrationRetry] = useState(0)
  useEffect(() => {
    if (windowedEvidence) return undefined
    let disposed = false
    const needed = narrationEvidence.filter(item => item.eventType === 'agent.text.block'
      && item.isTruncated && item.contentBlobId)
    const stamps = new Map(needed.map(item => [item.id, `${item.contentBlobId}:${item.contentByteCount}`]))
    const cache = narrationCache.current
    if (!windowPage.hasNewer) latestNarrationIds.current = new Set(stamps.keys())
    for (const [id, stamp] of stamps) {
      const cached = cache.get(id)
      if (!cached) continue
      cache.delete(id)
      if (cached.stamp === stamp) cache.set(id, cached)
    }
    const cachedBodies = (): Map<string, string> => {
      let bytes = [...cache.values()].reduce((total, value) => total + value.body.length * 2, 0)
      for (const [id, value] of cache) {
        if (cache.size <= 64 && bytes <= 8 * 1024 * 1024) break
        if (stamps.has(id) || latestNarrationIds.current.has(id)) continue
        cache.delete(id)
        bytes -= value.body.length * 2
      }
      // Body retention is independent from the two mounted pages as well.
      return new Map(needed.flatMap(item => {
        const cached = cache.get(item.id)
        return cached ? [[`narration:${item.id}`, cached.body] as const] : []
      }))
    }
    setNarrationBodies(cachedBodies())
    const missing = needed.filter(item => !cache.has(item.id))
    if (missing.length === 0) {
      setNarrationStatus('ready')
      return undefined
    }
    setNarrationStatus('loading')
    void loadExecutionNarrationBodies(missing, (evidenceId) =>
      client.request('agentRunEvidence.getContent', { threadId, evidenceId })
    ).then((bodies) => {
      if (disposed) return
      for (const item of missing) {
        const body = bodies.get(`narration:${item.id}`)
        if (body !== undefined) cache.set(item.id, { stamp: stamps.get(item.id)!, body })
      }
      setNarrationBodies(cachedBodies())
      setNarrationStatus('ready')
    }).catch(() => {
      if (!disposed) setNarrationStatus('failed')
    })
    return () => { disposed = true }
  }, [client, threadId, narrationEvidence, narrationRetry, windowPage.hasNewer, windowedEvidence])
  const historicalProgress = useMemo(() => {
    if (!displayedEvidence) return null
    const build = () => buildLiveExecutionProgress(displayedEvidence.map(liveRuntimeEventFromExecutionEvidence),
      run.id, { includePublicResults: false })
    return windowedEvidence ? windowPage.project(displayedEvidence, build) : build()
  }, [displayedEvidence, run.id, windowedEvidence])
  const effectiveProgress = historicalProgress ?? progress
  const finalKey = finalBody ? comparableMessageText(finalBody) : null
  const processItems = useMemo(() => (effectiveProgress?.items ?? []).map((item) =>
    item.kind === 'narration' && narrationBodies.has(item.key)
      ? { ...item, body: narrationBodies.get(item.key)!, contentComplete: narrationEvidence.some(evidence =>
          item.key === `narration:${evidence.id}` && !evidence.outputTruncated
          && (evidence.payload as { status?: string }).status === 'completed') }
      : item
  ).filter((item) =>
    item.kind !== 'narration' || !finalKey || comparableMessageText(item.body) !== finalKey
  ), [effectiveProgress?.items, finalKey, narrationBodies, narrationEvidence])
  const groupedProcessItems = useMemo(() => {
    if (!windowedEvidence) return groupConsecutiveToolItems(processItems)
    return windowPage.blocks.flatMap((block): GroupedExecutionProgressItem[] => {
      const progress = buildLiveExecutionProgress(block.evidence.map(liveRuntimeEventFromExecutionEvidence), run.id, { includePublicResults: false })
      if (block.kind === 'toolGroup') {
        const items = progress.items.filter((item): item is ToolProgressItem => item.kind === 'tool')
        return block.toolCount > 0 && items.length ? [{ key: block.key, kind: 'toolGroup' as const, items, block }] : []
      }
      return progress.items.filter(item => item.kind !== 'narration' || !finalKey || comparableMessageText(item.body) !== finalKey)
    })
  }, [processItems, windowedEvidence, windowPage.blocks, run.id, finalKey])
  const activeToolItems = useMemo(
    () => processItems.filter((item): item is ToolProgressItem => item.kind === 'tool'),
    [processItems]
  )
  const hasActiveTool = toolActivityGroupHasActiveTool(activeToolItems, run.status)
  const hasActiveCompaction = executionHasActiveCompaction(processItems)
  const trailingProcessItem = groupedProcessItems[groupedProcessItems.length - 1]
  const { runtimePhase, runtimeThinkingTitle } = runtimeFeedback
  const showThinkingFeedback = run.status === 'running'
    && runtimePhase === 'thinking'
    && (!windowedEvidence || !windowPage.hasNewer)
    && !hasActiveCompaction
    && !finalBody
  const liveTailToolGroupKey = run.status === 'running'
    && !cancelling
    && (!showThinkingFeedback || hasActiveTool)
    && trailingProcessItem?.kind === 'toolGroup'
    ? trailingProcessItem.key
    : null
  const activeRetryDiagnostic = nonTerminal
    ? processItems.reduce<RuntimeDiagnostic | null>((latest, item) =>
        item.kind === 'diagnostic' ? item.diagnostic : latest, null)
    : null
  const completeEvidence = selectCompletePresentableExecutionEvidence(
    displayedEvidence ?? truncatedEvidence
  )
  const initialFeedback = executionPhaseFeedback(
    run.status,
    processItems,
    Boolean(finalBody),
    runtimePhase,
    runtimeThinkingTitle
  )
  const phaseFeedback = (!windowedEvidence || !windowPage.hasNewer) ? initialFeedback : null
  const feedback = run.status === 'waiting' ? localizedAgentRunWaitDetail(run.waitReason) ?? uiAttribute('等待继续')
    : run.failure?.code === 'runtime_network_interrupted' ? uiAttribute('正在恢复连接')
      : activeRetryDiagnostic
        ? uiAttribute("等待 Claude Code 自动重试（{0}/{1}）", String(activeRetryDiagnostic.attempt), String(activeRetryDiagnostic.maxAttempts))
        : phaseFeedback
  const sequenceByKey = useMemo(() => new Map<string, number>((displayedEvidence ?? []).flatMap(item => [
    [`narration:${item.id}`, item.sequence] as const,
    [`tool:${item.canonical?.operationId ?? item.id}`, item.sequence] as const
  ])), [displayedEvidence])
  const narrationByKey = useMemo(() => new Map((displayedEvidence ?? []).map(item => [`narration:${item.id}`, item])), [displayedEvidence])
  const earlierLoadError = windowPage.direction === 'newer' ? null : windowPage.error
  // A live Run already presents its connection/thinking feedback. Stacking the
  // empty initial history-page loader above it makes the card 50px taller until
  // the first window request settles, then visibly moves that feedback upward.
  const earlierLoading = windowPage.loading
    && windowPage.direction !== 'newer'
    && (!nonTerminal || windowPage.evidence.length > 0)
  const processItemGap = mobile ? 14 : 8

  return (
    <ExecutionContentContext.Provider value={windowedEvidence ? windowPage.contentCache : null}>
    <div className={`process-content${cancelling && nonTerminal ? ' is-stopping' : ''}`} ref={windowPage.root}
      data-execution-run-id={run.id}
      data-execution-loaded-count={windowedEvidence ? windowPage.blocks.length : undefined}
      data-execution-first-sequence={windowedEvidence ? windowPage.blocks[0]?.sequence : undefined}>
      {windowedEvidence && <ExecutionHistoryBoundary loading={earlierLoading} error={earlierLoadError}
        loadingLabel={windowPage.evidence.length ? '正在加载执行记录…' : '正在加载…'}
        onRetry={() => void windowPage.move('retry')} />}
      {showUnsettledWarning && (
        <p className="execution-uncertain" role="status"><UiText zh={"仍有外部效果待确认"} /></p>
      )}
      <ExecutionVirtualList items={groupedProcessItems} enabled={windowedEvidence} gap={processItemGap}
        gapAfter={(item, next) => (item.kind === 'toolGroup' && next.kind === 'compaction')
          || (item.kind === 'compaction' && (next.kind === 'toolGroup' || next.kind === 'compaction')) ? 4 : processItemGap}
        onVisible={visible => {
        const sequences = visible.flatMap(item => item.kind === 'toolGroup' && item.block ? [item.block.sequence]
          : sequenceByKey.has(item.key) ? [sequenceByKey.get(item.key)!] : [])
        if (sequences.length) windowPage.setViewport(Math.min(...sequences), Math.max(...sequences))
      }}>{(item) => {
        if (item.kind === 'toolGroup') {
          return (
            <ToolActivityGroup
              key={item.key}
              threadId={threadId}
              items={item.items}
              block={item.block}
              liveTail={item.key === liveTailToolGroupKey}
              cancelling={cancelling}
              runId={run.id}
              runStatus={run.status}
              completeEvidence={completeEvidence}
              onFileOpenError={onFileOpenError}
            />
          )
        }
        if (item.kind === 'input') return <RunInputRow key={item.key} itemKey={item.key} input={item.input} runId={run.id} />
        if (item.kind === 'fast') {
          const label = item.state === 'fast' ? uiAttribute('原生反馈：Fast')
            : item.state === 'standard' ? uiAttribute('原生反馈：标准速度')
              : item.state === 'cooldown' ? uiAttribute('原生反馈：Fast 冷却中')
                : uiAttribute('Fast 实际状态未确认')
          return <div className="execution-fast-observation" key={item.key}>
            <span>{label}</span>{item.disabledReason && <span>{item.disabledReason}</span>}
          </div>
        }
        if (item.kind === 'diagnostic') {
          return nonTerminal
            ? <RuntimeRetryNotice diagnostic={item.diagnostic} key={item.key} />
            : null
        }
        if (item.kind === 'compaction') {
          return (
            <CompactionEventRow
              key={item.key}
              threadId={threadId}
              compaction={item.compaction}
              runId={run.id}
              runStatus={run.status}
              completeEvidence={completeEvidence.byCompactionId.get(item.compaction.id)}
            />
          )
        }
        if (item.kind === 'narration') {
          return (
            <div className={`process-copy stream-${item.kind}`} key={item.key} data-execution-item-key={item.key}>
              {windowedEvidence ? <ExecutionNarration threadId={threadId} evidence={narrationByKey.get(item.key)} preview={item.body} Body={MessageMarkdown} theme={theme} contentComplete={item.contentComplete} />
                : <MessageMarkdown theme={theme} contentComplete={item.contentComplete === true}>{item.body}</MessageMarkdown>}
            </div>
          )
        }
        if (item.kind === 'plan') {
          return (
            <div className="process-plan live-progress-plan" key={item.key} data-execution-item-key={item.key}>
              {item.explanation && <SafeMarkdown>{item.explanation}</SafeMarkdown>}
              {item.plan.length > 0 && (
                <ol>
                  {item.plan.map((step, index) => (
                    <li className={`plan-${step.status}`} key={`${index}:${step.step}`}>
                      <span aria-hidden="true">{step.status === 'completed' ? '✓' : step.status === 'inProgress' ? '●' : '○'}</span>
                      <span>{step.step}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )
        }
        if (item.kind !== 'tool') return null
        const step = item.step
        if (step.fileChanges?.length) {
          return step.fileChanges.map((change, index) => (
            <ModifiedFileRow
              change={change}
              itemKey={`${item.key}:file:${index}`}
              completeEvidence={completeEvidence.byToolId.get(step.id)}
              threadId={threadId}
              key={`${item.key}:file:${index}:${change.path}`}
              onFileOpenError={onFileOpenError}
              semanticKind={step.fileChangeSemantics}
            />
          ))
        }
        if (step.fileOperation) {
          return (
            <FileOperationRow
              key={item.key}
              threadId={threadId}
              step={step as ToolCallStep & { fileOperation: NonNullable<ToolCallStep['fileOperation']> }}
              runStatus={run.status}
              completeEvidence={completeEvidence.byFileOperationToolId.get(step.id)}
              onFileOpenError={onFileOpenError}
            />
          )
        }
        const fullEvidence = completeEvidence.byToolId.get(step.detailOperationId ?? step.id)
        return (
          <ToolCallRow
            key={item.key}
            threadId={threadId}
            step={step}
            runId={run.id}
            runStatus={run.status}
            completeEvidence={fullEvidence}
            onFileOpenError={onFileOpenError}
          />
        )
      }}</ExecutionVirtualList>
      {windowedEvidence && windowPage.direction === 'newer' && (windowPage.loading || windowPage.error) && <div className={`camp-history-loader execution-history-loader${windowPage.error ? ' is-error' : ''}`}
        role={windowPage.error ? 'alert' : 'status'}>
        {windowPage.loading && <span className="camp-history-spinner" aria-label={uiAttribute("正在加载执行记录")} />}
        {windowPage.error && <button className="camp-history-text-button" type="button"
          onClick={() => void windowPage.move('retry')}><UiText zh={"读取失败，重试"} /></button>}
      </div>}
      {(historyStatus === 'loading' || narrationStatus === 'loading') && (
        <div className="process-action current" role="status">
          <span className="process-spinner" aria-hidden="true" />
          <span><UiText zh={"正在读取完整过程"} /></span>
        </div>
      )}
      {(historyStatus === 'failed' || narrationStatus === 'failed') && (
        <div className="process-action history-load-error" role="status">
          <span><UiText zh={"完整执行过程读取失败。"} /></span>
          <button className="quiet-button compact" type="button" onClick={() => {
            if (narrationStatus === 'failed') setNarrationRetry((value) => value + 1)
            if (historyStatus === 'failed') void onLoadHistoricalEvidence()
          }}><UiText zh={"重试"} /></button>
        </div>
      )}
      {nonTerminal && !cancelling && run.waitReason === 'recovery_blocked' && (
        <div className="process-recovery-blocker" role="status">
          <div>
            <strong><UiText zh={"结果无法确认"} /></strong>
            <p><UiText zh={"原请求不会自动重发。请先查看执行记录，再决定是否重新发送；清理完成后，后续消息会按正常顺序继续执行。"} /></p>
          </div>
        </div>
      )}
      {nonTerminal && !cancelling && run.waitReason === 'network_recovery_blocked' && (
        <div className="process-recovery-blocker" role="status">
          <div>
            <strong><UiText zh={"自动恢复已停止"} /></strong>
            <p><UiText zh={"恢复前的安全条件已经变化，Rovai AI 不会自动重发原请求。\n              请检查执行记录；需要继续时可停止本次运行，再发送后续任务。"} /></p>
          </div>
        </div>
      )}
      {nonTerminal
        && !cancelling
        && run.waitReason !== 'recovery_blocked'
        && run.waitReason !== 'network_recovery_blocked'
        && (!hasActiveTool || showThinkingFeedback)
        && !hasActiveCompaction
        && (liveTailToolGroupKey === null || showThinkingFeedback)
        && feedback
        && (
          <div className={`process-action current${feedback === phaseFeedback ? ' is-phase-feedback' : ''}`} role="status">
            <span className="process-spinner" aria-hidden="true" />
            <RunningText text={feedback} />
          </div>
        )}
      {cancelling && nonTerminal && showStopFeedback && (
        <div className="run-stop-feedback" role="status"><UiText zh="正在停止…" /></div>
      )}
      {publicFailure && <RuntimeFailureNotice failure={publicFailure} presentation="agent-run" />}
    </div>
    </ExecutionContentContext.Provider>
  )
}

export function RunExecutionDisclosure({
  run,
  windowedEvidence = false,
  liveRevision: initialLiveRevision,
  progress: initialProgress,
  threadId,
  truncatedEvidence = [],
  loadedEvidenceCount = 0,
  finalBody = null,
  cancelling = false,
  focused = false,
  expanded,
  hideSummary = false,
  onFileOpenError = () => undefined
}: {
  run: AgentRunView
  windowedEvidence?: boolean
  liveRevision?: unknown
  progress?: LiveExecutionProgress
  threadId: string
  truncatedEvidence?: AgentRunExecutionEvidenceView[]
  loadedEvidenceCount?: number
  finalBody?: string | null
  cancelling?: boolean
  focused?: boolean
  expanded?: boolean
  hideSummary?: boolean
  onFileOpenError?(message: string): void
}): JSX.Element | null {
  const client = useThreadClient()
  const mobile = useMobileLayout()
  const liveRevision = useRunLiveEvents(threadId, run, Array.isArray(initialLiveRevision) ? initialLiveRevision : undefined)
  const progress = useMemo(() => liveRevision.length
    ? buildLiveExecutionProgress(windowedEvidence ? liveRevision.slice(-48) : liveRevision, run.id, { includePublicResults: false })
    : initialProgress, [liveRevision, initialProgress, run.id, windowedEvidence])
  const restoredPhase = useRuntimePhase(threadId, run, windowedEvidence)
  // Current feedback is shared by the summary and content. An empty restored
  // phase must also clear old feedback, including after Core reconnection.
  const runtimeFeedback = windowedEvidence ? restoredPhase : {
    runtimePhase: progress?.runtimePhaseEpoch != null && progress.runtimePhaseEpoch !== run.executionEpoch
      ? undefined : progress?.runtimePhase,
    runtimeThinkingTitle: progress?.runtimeThinkingTitle
  }
  const recovery = useEditingRecovery()
  const readStatus = useThreadRunStatus()
  const recoveryKey = `mobile-run:${threadId}:${run.id}`
  const nonTerminal = NON_TERMINAL_RUNS.has(run.status)
  const active = executionDisclosureIsLiveOpen(run.status, focused, cancelling)
  const cancellingActive = nonTerminal && cancelling
  const publicFailure = run.status === 'failed' ? run.failure : null
  const hasPublicFailure = publicFailure !== null
  const defaultOpen = (mobile ? nonTerminal : active) || hasPublicFailure
  const [open, setOpen] = useState(() => {
    try {
      const saved = mobile ? recovery?.get(recoveryKey) : null
      return typeof saved === 'boolean' ? saved : defaultOpen
    } catch { return defaultOpen }
  })
  useEffect(() => { try { if (mobile) recovery?.set(recoveryKey, open) } catch { /* Optional disclosure memory. */ } }, [mobile, recovery, recoveryKey, open])
  const previousNonTerminal = useRef(nonTerminal)
  const [historicalEvidence, setHistoricalEvidence] = useState<AgentRunExecutionEvidenceView[] | null>(null)
  const [historyStatus, setHistoryStatus] = useState<RunExecutionHistoryStatus>('idle')
  const shouldActivateContent = expanded !== undefined
    ? expanded
    : windowedEvidence
      ? open || active || cancellingActive
      : open || focused || nonTerminal
  const [contentMounted, setContentMounted] = useState(() => shouldActivateContent)
  useEffect(() => {
    if (expanded !== undefined) {
      previousNonTerminal.current = nonTerminal
      return
    }
    const completed = previousNonTerminal.current && !nonTerminal
    if (mobile) { previousNonTerminal.current = nonTerminal; return }
    setOpen((currentOpen) => completed
      ? hasPublicFailure
      : executionDisclosureOpenAfterActivity(currentOpen, active || cancellingActive || hasPublicFailure))
    previousNonTerminal.current = nonTerminal
  }, [active, cancellingActive, expanded, hasPublicFailure, nonTerminal, mobile])
  useEffect(() => {
    if (shouldActivateContent) setContentMounted(true)
  }, [shouldActivateContent])

  const durableEvidenceCount = Math.max(0, run.executionEvidenceCount)
  const historyNeeded = !windowedEvidence && !nonTerminal && loadedEvidenceCount < durableEvidenceCount
  const showUnsettledWarning = agentRunShowsUnsettledWarning(run)
  const hasDisclosureWithoutProgress = nonTerminal
    || durableEvidenceCount > 0
    || truncatedEvidence.length > 0
    || showUnsettledWarning
    || hasPublicFailure
  if (!hasDisclosureWithoutProgress) {
    const finalKey = finalBody ? comparableMessageText(finalBody) : null
    const hasProgress = (progress?.items ?? []).some((item) =>
      item.kind !== 'narration' || !finalKey || comparableMessageText(item.body) !== finalKey
    )
    if (!hasProgress) return null
  }

  const loadHistoricalEvidence = async (): Promise<void> => {
    if (!historyNeeded || historyStatus === 'loading' || historyStatus === 'ready') return
    setHistoryStatus('loading')
    try {
      const evidence = await loadCompleteAgentRunExecutionEvidence(
        (params) => client.request<AgentRunExecutionEvidencePage>(
          'agentRunEvidence.list',
          params
        ),
        threadId,
        run.id
      )
      setHistoricalEvidence(evidence)
      setHistoryStatus('ready')
    } catch {
      setHistoryStatus('failed')
    }
  }

  useEffect(() => {
    if (!hideSummary || !expanded) return
    setContentMounted(true)
    void loadHistoricalEvidence()
  }, [expanded, hideSummary])

  const shouldMountContent = windowedEvidence ? shouldActivateContent : contentMounted || shouldActivateContent
  const content = shouldMountContent ? (
    <RunExecutionContent
      run={run}
      windowedEvidence={windowedEvidence}
      liveRevision={liveRevision}
      progress={progress}
      runtimeFeedback={runtimeFeedback}
      threadId={threadId}
      truncatedEvidence={truncatedEvidence}
      historicalEvidence={historicalEvidence}
      historyStatus={historyStatus}
      finalBody={finalBody}
      cancelling={cancelling}
      showStopFeedback={!hideSummary}
      onLoadHistoricalEvidence={loadHistoricalEvidence}
      onFileOpenError={onFileOpenError}
    />
  ) : null

  const phaseSummary = executionPhaseFeedback(run.status, progress?.items ?? [], Boolean(finalBody),
    runtimeFeedback.runtimePhase, runtimeFeedback.runtimeThinkingTitle)
  const liveSummary = cancelling ? uiAttribute("正在停止")
    : run.status === 'waiting' ? localizedAgentRunWaitDetail(run.waitReason) ?? uiAttribute("等待继续")
      : run.failure?.code === 'runtime_network_interrupted' ? uiAttribute("正在恢复连接")
        : phaseSummary ?? uiAttribute("执行中")
  const liveOpen = !mobile && (active || cancellingActive)
  if (hideSummary) {
    return expanded
      ? <div className={`execution-disclosure ${nonTerminal
        ? `run-live ${cancellingActive ? 'is-cancelling' : 'is-running'}`
        : 'worked is-terminal'}`}>{content}</div>
      : null
  }
  return (
    <details
      className={`execution-disclosure ${liveOpen
        ? `run-live ${cancellingActive ? 'is-cancelling' : 'is-running'}`
        : `worked ${nonTerminal ? 'is-live-collapsed' : 'is-terminal'}`}`}
      open={liveOpen || open}
      onToggle={(event) => {
        const nextOpen = event.currentTarget.open
        if (!liveOpen) setOpen(nextOpen)
        if (nextOpen) {
          setContentMounted(true)
          void loadHistoricalEvidence()
        }
      }}
    >
      <summary hidden={liveOpen} className={mobile ? 'mobile-run-summary' : undefined}>
        {mobile && <time className="mobile-run-time">{runIntervalLabel(run)}</time>}
        <span className="process-disclosure-label">{nonTerminal
          ? liveSummary : mobile ? uiAttribute(readStatus(run, cancelling).word)
            : executionRunSummary(run, run.updatedAt)}</span>
        {mobile && focused && nonTerminal && <span className="current-run-badge"><UiText zh={"当前执行"} /></span>}
        <span className="process-disclosure-slot" aria-hidden="true">
          <svg viewBox="0 0 16 16" focusable="false">
            <path d="m4.75 6.25 3.25 3.5 3.25-3.5" />
          </svg>
        </span>
      </summary>
      {content}
    </details>
  )
}

function comparableMessageText(value: string): string {
  return value.replace(/[\s*_`#>-]+/g, '').toLocaleLowerCase()
}

export function executionDrawerTitle(
  displayName: string,
  runtimeAdapterKind: string | null
): string {
  return runtimeAdapterKind
    ? `${displayName} ${runtimeAdapterLabel(runtimeAdapterKind)}`
    : displayName
}

function runIntervalLabel(run: AgentRunView): string {
  const startedAt = run.startedAt ?? run.createdAt
  const endedAt = NON_TERMINAL_RUNS.has(run.status)
    ? null
    : run.endedAt ?? run.updatedAt
  return `${messageClockTime(startedAt)}–${endedAt ? messageClockTime(endedAt) :uiAttribute("现在")}`
}

interface TaskEditorDraft extends TaskEditorValues {
  revision: number
  base?: TaskEditorValues
}

interface TaskDraftSubmission {
  revision: number
  method: 'tasks.create' | 'tasks.update'
  params: Record<string, unknown>
  status: 'pending' | 'unknown' | 'rejected' | 'applied'
  error: string | null
}

interface TaskDraftStore {
  identity: number
  revision: number
  edits: Map<string, TaskEditorDraft>
  cancellations: Map<string, { revision: number; reason: string }>
  submissions: Map<string, TaskDraftSubmission>
  listeners: Set<() => void>
}

// Local input survives the optional panel, but never crosses a Host or Thread.
// Weak Host ownership also releases drafts when the client is discarded.
const taskDraftStores = new WeakMap<ThreadClient, Map<string, TaskDraftStore>>()
let nextTaskDraftIdentity = 0

interface TaskPanelProps {
  snapshot: ThreadSnapshot
  coverage?: ThreadOpenCollectionCoverage | null
  busy: boolean
  focusTaskId?: string | null
  focusRequest?: number
  onTasksChanged(): Promise<void>
  onOpenAgent?(agentId: string, trigger?: HTMLButtonElement): void
  onCreateModeChange?(active: boolean): void
}

export function TaskPanel(props: TaskPanelProps): JSX.Element {
  const client = useThreadClient()
  let threads = taskDraftStores.get(client)
  if (!threads) taskDraftStores.set(client, threads = new Map())
  let drafts = threads.get(props.snapshot.thread.id)
  if (!drafts) {
    drafts = {
      identity: ++nextTaskDraftIdentity, revision: 0,
      edits: new Map(), cancellations: new Map(), submissions: new Map(), listeners: new Set()
    }
    threads.set(props.snapshot.thread.id, drafts)
  }
  return <TaskPanelEditor key={drafts.identity} {...props} drafts={drafts} />
}

function TaskPanelEditor({
  drafts,
  snapshot,
  coverage = null,
  busy,
  focusTaskId = null,
  focusRequest = 0,
  onTasksChanged,
  onOpenAgent = () => {},
  onCreateModeChange
}: TaskPanelProps & { drafts: TaskDraftStore }): JSX.Element {
  const client = useThreadClient()
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all')
  const [editorOpen, setEditorOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const detailRef = useRef<HTMLElement>(null)
  const editBase = useRef<TaskEditorValues | null>(null)
  const [mode, setMode] = useState<'list' | 'create' | 'edit'>('list')
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [assigneeAgentId, setAssigneeAgentId] = useState('')
  const [status, setStatus] = useState<TaskStatus>('pending')
  const [blockedReason, setBlockedReason] = useState('')
  const [completionSummary, setCompletionSummary] = useState('')
  const [cancelReason, setCancelReason] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const draftKey = selectedTaskId ?? 'new'
  const submissionKey = cancelOpen ? `cancel:${draftKey}` : draftKey
  const submission = useSyncExternalStore(
    useCallback((listener) => {
      drafts.listeners.add(listener)
      return () => { drafts.listeners.delete(listener) }
    }, [drafts]),
    useCallback(() => drafts.submissions.get(submissionKey) ?? null, [drafts, submissionKey]),
    () => null
  )
  const submitting = submission?.status === 'pending'
  const currentDraft = (cancelOpen ? drafts.cancellations : drafts.edits).get(draftKey)
  const errorMessage = formError ?? (currentDraft?.revision === submission?.revision ? submission?.error : null)
  const selectedTask = selectedTaskId
    ? (snapshot.tasks ?? []).find((task) => task.taskId === selectedTaskId) ?? null
    : null
  const detailTask = detailTaskId
    ? (snapshot.tasks ?? []).find((task) => task.taskId === detailTaskId) ?? null
    : null
  const visibleTasks = (snapshot.tasks ?? []).filter((task) => statusFilter === 'all' || task.status === statusFilter)
  const openTaskCount = (snapshot.tasks ?? []).filter((task) => task.status !== 'completed' && task.status !== 'cancelled').length
  const activeMembers = snapshot.members.filter((member) =>
    member.membershipStatus === 'active' && member.leaveRequestedAt === null)

  useEffect(() => {
    onCreateModeChange?.(editorOpen && mode === 'create')
    return () => onCreateModeChange?.(false)
  }, [editorOpen, mode, onCreateModeChange])

  const resetForm = (): void => {
    setEditorOpen(false)
    setCancelOpen(false)
    setMode('list')
    setSelectedTaskId(null)
    setTitle('')
    setDescription('')
    setAssigneeAgentId('')
    setStatus('pending')
    setBlockedReason('')
    setCompletionSummary('')
    setCancelReason('')
    editBase.current = null
    setFormError(null)
  }

  const applyDraft = (draft: Omit<TaskEditorDraft, 'revision'>): void => {
    setTitle(draft.title)
    setDescription(draft.description)
    setAssigneeAgentId(draft.assigneeAgentId)
    setStatus(draft.status)
    setBlockedReason(draft.blockedReason)
    setCompletionSummary(draft.completionSummary)
    editBase.current = draft.base ?? null
    setFormError(null)
  }

  // Capture committed input even if another window turns Task off before close.
  useLayoutEffect(() => {
    if (!editorOpen) return
    const values = {
      title, description, assigneeAgentId, status, blockedReason, completionSummary,
      ...(editBase.current ? { base: editBase.current } : {})
    }
    const previous = drafts.edits.get(selectedTaskId ?? 'new')
    // Reopening the same input is not an edit. A revision changes only with input.
    if (previous && previous.base === values.base
      && (['title', 'description', 'assigneeAgentId', 'status', 'blockedReason', 'completionSummary'] as const)
        .every((field) => previous[field] === values[field])) return
    drafts.edits.set(selectedTaskId ?? 'new', { ...values, revision: ++drafts.revision })
  }, [drafts, editorOpen, selectedTaskId, title, description, assigneeAgentId, status, blockedReason, completionSummary])

  useLayoutEffect(() => {
    if (cancelOpen && selectedTaskId && drafts.cancellations.get(selectedTaskId)?.reason !== cancelReason) {
      drafts.cancellations.set(selectedTaskId, { reason: cancelReason, revision: ++drafts.revision })
    }
  }, [drafts, cancelOpen, selectedTaskId, cancelReason])

  useLayoutEffect(() => {
    // The request may have started in an editor which has since unmounted.
    if (submission?.status === 'applied' && (editorOpen || cancelOpen)
      && !(cancelOpen ? drafts.cancellations : drafts.edits).has(draftKey)) resetForm()
  }, [drafts, submission, editorOpen, cancelOpen, draftKey])

  const closeEditor = (): void => {
    if (!submitting) setEditorOpen(false)
  }

  const beginCreate = (): void => {
    resetForm()
    const draft = drafts.edits.get('new')
    if (draft) applyDraft(draft)
    setMode('create')
    setEditorOpen(true)
  }

  const beginEdit = (task: TaskView): void => {
    setSelectedTaskId(task.taskId)
    const values = taskEditorValues(task)
    const saved = drafts.edits.get(task.taskId)
    if (saved) saved.base ??= values
    applyDraft(saved ?? { ...values, base: values })
    setMode('edit')
    setEditorOpen(true)
  }

  useEffect(() => {
    if (!focusTaskId || focusRequest === 0) return
    const task = (snapshot.tasks ?? []).find((candidate) => candidate.taskId === focusTaskId)
    if (task) {
      setDetailTaskId(task.taskId)
    } else {
      setDetailTaskId(null)
      setFormError(uiAttribute('这项任务当前不可见，无法打开详情。'))
    }
  }, [focusRequest, focusTaskId])

  useEffect(() => {
    if (!detailTaskId) return
    detailRef.current?.focus({ preventScroll: true })
    const scroll = detailRef.current?.closest('.task-panel-scroll')
    if (scroll) scroll.scrollTop = 0
  }, [detailTaskId, focusRequest])

  const submitDraft = async (
    method: TaskDraftSubmission['method'], params: Record<string, unknown>, cancellation = false
  ): Promise<void> => {
    const entries = cancellation ? drafts.cancellations : drafts.edits
    const key = selectedTaskId ?? 'new'
    const submissionKey = cancellation ? `cancel:${key}` : key
    const draft = entries.get(key)
    const previous = drafts.submissions.get(submissionKey)
    // Guard the store as well as the button, including before React rerenders.
    if (!draft || previous?.status === 'pending') return
    const request = previous?.status === 'unknown' && previous.revision === draft.revision
      ? previous
      : { revision: draft.revision, method, params: { ...params, commandId: newCommandId() } }
    const pending: TaskDraftSubmission = { ...request, status: 'pending', error: null }
    const publish = (next: TaskDraftSubmission): void => {
      drafts.submissions.set(submissionKey, next)
      drafts.listeners.forEach((listener) => listener())
    }
    setFormError(null)
    publish(pending)
    let result: StoredCommandResult
    try {
      result = await client.request<StoredCommandResult>(pending.method, pending.params)
    } catch (error) {
      // A lost receipt is not a new operation: retain its exact ID and payload.
      publish({ ...pending, status: 'unknown', error: localizeExecutionEngineTerms(readErrorMessage(error)) })
      return
    }
    if (result.status === 'rejected') {
      publish({ ...pending, status: 'rejected', error: taskCommandMessage(result) })
      return
    }
    if (entries.get(key)?.revision === pending.revision) entries.delete(key)
    publish({ ...pending, status: 'applied' })
    try {
      await onTasksChanged()
    } catch (error) {
      // A refresh failure must not make an acknowledged save retryable.
      setFormError(localizeExecutionEngineTerms(readErrorMessage(error)))
    }
  }

  const submitCreate = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (!title.trim() || submitting || busy) return
    if (!assigneeAgentId) {
      setFormError(uiAttribute('请选择负责人。'))
      return
    }
    await submitDraft('tasks.create', {
      threadId: snapshot.thread.id, title: title.trim(), description: description.trim(), assigneeAgentId
    })
  }

  const submitUpdate = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (!selectedTask || !title.trim() || submitting || busy) return
    if (submission?.status === 'unknown' && currentDraft?.revision === submission.revision) {
      await submitDraft(submission.method, submission.params)
      return
    }
    const { patch, effective } = taskEditorUpdate(
      { title, description, status, assigneeAgentId, blockedReason, completionSummary },
      taskEditorValues(selectedTask), editBase.current
    )
    if ((effective.status === 'in_progress' || effective.status === 'blocked') && !effective.assigneeAgentId) {
      setFormError(uiAttribute('进行中或已阻塞的任务必须有负责人。'))
      return
    }
    if (effective.status === 'blocked' && !effective.blockedReason.trim()) {
      setFormError(uiAttribute('请填写阻塞原因。'))
      return
    }
    if (effective.status === 'completed' && !effective.completionSummary.trim()) {
      setFormError(uiAttribute('请填写完成摘要。'))
      return
    }
    if (Object.keys(patch).length === 0) {
      setFormError(uiAttribute('没有需要提交的修改。'))
      return
    }
    await submitDraft('tasks.update', { threadId: snapshot.thread.id, taskId: selectedTask.taskId, ...patch })
  }

  const submitCancel = async (): Promise<void> => {
    if (!selectedTask || !cancelReason.trim() || submitting || busy) return
    await submitDraft('tasks.update', {
      threadId: snapshot.thread.id, taskId: selectedTask.taskId, status: 'cancelled', cancelReason: cancelReason.trim()
    }, true)
  }

  const terminal = selectedTask
    ? selectedTask.status === 'completed' || selectedTask.status === 'cancelled'
    : false

  const detailTerminal = detailTask?.status === 'completed' || detailTask?.status === 'cancelled'

  return (
    <div className="task-panel">
      {!detailTask && <>
        <div className="task-action-row">
          <span className="task-list-summary">{openTaskCount > 0 ? uiAttribute("{0} 项未完成", String(openTaskCount)) : uiAttribute("{0} 项任务", String((snapshot.tasks ?? []).length))}</span>
          <select
            className="task-status-filter"
            aria-label={uiAttribute("筛选任务状态")}
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.currentTarget.value as 'all' | TaskStatus)}
          >
            <option value="all"><UiText zh={"全部状态"} /></option>
            <option value="in_progress"><UiText zh={"进行中"} /></option>
            <option value="pending"><UiText zh={"待处理"} /></option>
            <option value="blocked"><UiText zh={"已阻塞"} /></option>
            <option value="completed"><UiText zh={"已完成"} /></option>
            <option value="cancelled"><UiText zh={"已取消"} /></option>
          </select>
          <button className="primary-button conversation-primary-button compact task-new-button" type="button" onClick={() => beginCreate()} disabled={busy}>
            <span aria-hidden="true">＋</span><UiText zh={" 新建"} /></button>
        </div>
        {errorMessage && !editorOpen && !cancelOpen && <p className="task-form-error" role="alert">{errorMessage}</p>}
        {coverage && !coverage.complete && (
          <p className="task-history-note" role="status"><UiText zh={"当前显示 "} />{coverage.loadedCount} / {coverage.totalCount}<UiText zh={" 个任务；更早的已结束任务尚未载入。"} /></p>
        )}
        <div className="task-list">
          {visibleTasks.map((task) => (
            <button className="task-list-row" type="button" key={task.taskId} data-task-id={task.taskId} onClick={() => setDetailTaskId(task.taskId)}>
              <span className={`task-state-dot state-${task.status}`} aria-hidden="true">{task.status === 'completed' ? '✓' : task.status === 'blocked' ? '!' : task.status === 'cancelled' ? '−' : ''}</span>
              <span className="task-list-copy">
                <strong>{task.title}</strong>
                <span className="task-list-meta">
                  <b className={`state-${task.status}`}>{taskStatusLabel(task.status)}</b>
                  <small>{taskAssigneeName(task, snapshot)}</small>
                </span>
                {task.status === 'blocked' && task.blockedReason && <small className="task-list-note">{task.blockedReason}</small>}
              </span>
              <svg className="task-list-chevron" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.3"><path d="m6 4 4 4-4 4" /></svg>
            </button>
          ))}
          {visibleTasks.length === 0 && <p className="task-empty">{(snapshot.tasks ?? []).length === 0 ? uiAttribute("暂无任务") : uiAttribute("没有符合筛选条件的任务")}</p>}
        </div>
      </>}

      {detailTask && <article className="task-detail" ref={detailRef} tabIndex={-1} aria-label={uiAttribute("任务详情")} data-task-id={detailTask.taskId}>
        <div className="task-detail-navigation">
          <button className="quiet-button compact" type="button" onClick={() => setDetailTaskId(null)}><span aria-hidden="true">←</span><UiText zh={" 返回"} /></button>
        </div>
        <h3>{detailTask.title}</h3>
        <div className="task-detail-meta"><span className={`task-detail-status state-${detailTask.status}`}>{taskStatusLabel(detailTask.status)}</span><span>{taskAssigneeName(detailTask, snapshot)}</span></div>
        <section className="task-detail-section"><strong><UiText zh={"责任范围与要求"} /></strong><p className="task-detail-copy">{detailTask.description ||uiAttribute("暂无责任范围与要求")}</p></section>
        {detailTask.blockedReason && <section className="task-detail-section task-outcome is-blocked"><strong><UiText zh={"阻塞原因"} /></strong><p className="task-detail-copy">{detailTask.blockedReason}</p></section>}
        {detailTask.completionSummary && <section className="task-detail-section task-outcome is-completed"><strong><UiText zh={"完成摘要"} /></strong><p className="task-detail-copy">{detailTask.completionSummary}</p></section>}
        {detailTask.cancelReason && <section className="task-detail-section task-outcome"><strong><UiText zh={"取消原因"} /></strong><p className="task-detail-copy">{detailTask.cancelReason}</p></section>}
        <RelatedTaskExecution task={detailTask} snapshot={snapshot} onOpenAgent={onOpenAgent} />
        <details className="task-audit-disclosure"><summary><UiText zh={"更多信息"} /></summary><TaskAuditDetail task={detailTask} /></details>
        {detailTerminal
          ? <p className="task-terminal-note"><UiText zh={"已结束的任务保留为只读记录，不能重新打开或删除。"} /></p>
          : <div className="task-detail-actions">
              <button className="quiet-button" type="button" disabled={busy} onClick={() => beginEdit(detailTask)}><UiText zh={"编辑"} /></button>
              <button className="quiet-button task-cancel-action" type="button" disabled={busy} onClick={() => {
                setSelectedTaskId(detailTask.taskId)
                setCancelReason(drafts.cancellations.get(detailTask.taskId)?.reason ?? '')
                setFormError(null)
                setCancelOpen(true)
              }}><UiText zh={"取消任务"} /></button>
            </div>}
      </article>}

      <Dialog.Root open={editorOpen} onOpenChange={(open) => { if (!open) closeEditor() }}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay app-dialog-overlay" />
          <AppDialogContent className="task-editor-dialog" width="wide">
            <AppDialogHeader icon="pencil" title={mode === 'create' ? uiAttribute("新建任务") : uiAttribute("编辑任务")} description={mode === 'create' ? uiAttribute("记录需要持续跟踪的责任范围与要求。") : uiAttribute("修改任务内容与状态。")}
            hideDescription />
            <form className="task-editor" onSubmit={(event) => void (mode === 'create' ? submitCreate(event) : submitUpdate(event))}>
              <AppDialogBody>
                {errorMessage && <p className="task-form-error" role="alert">{errorMessage}</p>}
                {mode === 'edit' && terminal && <p className="task-terminal-note" role="status"><UiText zh={"这项任务已结束，不能再修改。你的草稿仍保留。"} /></p>}
                <TaskFields
                  title={title}
                  description={description}
                  assigneeAgentId={assigneeAgentId}
                  status={mode === 'create' ? 'pending' : status}
                  blockedReason={blockedReason}
                  completionSummary={completionSummary}
                  members={activeMembers}
                  disabled={busy || (mode === 'edit' && terminal)}
                  showStatus={mode === 'edit'}
                  requireAssignee={mode === 'create'}
                  autoFocusTitle
                  onTitle={setTitle}
                  onDescription={setDescription}
                  onAssignee={setAssigneeAgentId}
                  onStatus={setStatus}
                  onBlockedReason={setBlockedReason}
                  onCompletionSummary={setCompletionSummary}
                />
              </AppDialogBody>
              <AppDialogFooter>
                <small className="task-draft-note"><UiText zh="关闭后保留本次草稿" /></small>
                <button className="quiet-button" type="button" disabled={submitting} onClick={closeEditor}><UiText zh={"收起"} /></button>
                <button className="primary-button conversation-primary-button task-submit" type="submit" disabled={!title.trim() || submitting || busy || (mode === 'edit' && (terminal || !selectedTask))} aria-busy={submitting}>
                  <BusyLabel busy={submitting}>{mode === 'create' ? uiAttribute("新建") : uiAttribute("保存")}</BusyLabel>
                </button>
              </AppDialogFooter>
            </form>
          </AppDialogContent>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root open={cancelOpen} onOpenChange={(open) => { if (!submitting) setCancelOpen(open) }}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay app-dialog-overlay" />
          <AppDialogContent className="task-cancel-dialog" tone="danger" width="compact">
            <AppDialogHeader icon="warning" title={uiAttribute("取消任务？")} description={selectedTask?.title} />
            <AppDialogBody>
              <p className="task-cancel-description"><UiText zh={"任务将结束，已经接受或正在进行的执行不会停止。"} /></p>
              <label className="task-field"><span><UiText zh={"取消原因"} /></span><textarea data-dialog-autofocus value={cancelReason} rows={3} maxLength={4000} required disabled={busy} onChange={(event) => setCancelReason(event.currentTarget.value)} /></label>
              {errorMessage && <p className="task-form-error" role="alert">{errorMessage}</p>}
            </AppDialogBody>
            <AppDialogFooter>
              <button className="quiet-button" type="button" disabled={submitting} onClick={() => setCancelOpen(false)}><UiText zh={"取消"} /></button>
              <button className="danger-button" type="button" disabled={!cancelReason.trim() || submitting || busy || terminal} aria-busy={submitting} onClick={() => void submitCancel()}>
                <BusyLabel busy={submitting}>{uiAttribute("取消任务")}</BusyLabel>
              </button>
            </AppDialogFooter>
          </AppDialogContent>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  )
}

function TaskFields({
  title,
  description,
  assigneeAgentId,
  status,
  blockedReason = '',
  completionSummary = '',
  cancelReason = '',
  members,
  disabled,
  showStatus,
  requireAssignee = false,
  autoFocusTitle = false,
  onTitle,
  onDescription,
  onAssignee,
  onStatus,
  onBlockedReason = () => {},
  onCompletionSummary = () => {}
}: {
  title: string
  description: string
  assigneeAgentId: string
  status: TaskStatus
  blockedReason?: string
  completionSummary?: string
  cancelReason?: string
  members: ThreadSnapshot['members']
  disabled: boolean
  showStatus: boolean
  requireAssignee?: boolean
  autoFocusTitle?: boolean
  onTitle(value: string): void
  onDescription(value: string): void
  onAssignee(value: string): void
  onStatus(value: TaskStatus): void
  onBlockedReason?(value: string): void
  onCompletionSummary?(value: string): void
}): JSX.Element {
  const unavailableAssignee = assigneeAgentId
    && !members.some((member) => member.agentId === assigneeAgentId)

  return (
    <>
      <label className="task-field"><span><UiText zh={"标题"} /></span><input value={title} maxLength={160} required data-dialog-autofocus={autoFocusTitle || undefined} disabled={disabled} onChange={(event) => onTitle(event.currentTarget.value)} /></label>
      <label className="task-field"><span><UiText zh={"责任范围与要求"} /></span><textarea value={description} rows={6} maxLength={16000} disabled={disabled} onChange={(event) => onDescription(event.currentTarget.value)} placeholder={uiAttribute("记录需要跨消息持续跟踪的责任范围与要求…")} /></label>
      <div className="task-field-grid">
        <label className="task-field"><span><UiText zh={"负责人"} /></span><select value={assigneeAgentId} required={requireAssignee} disabled={disabled} onChange={(event) => onAssignee(event.currentTarget.value)}><option value="">{requireAssignee ? uiAttribute("请选择负责人") : uiAttribute("未分配")}</option>{unavailableAssignee && <option value={assigneeAgentId}><UiText zh={"队员不可用"} /></option>}{members.map((member) => <option value={member.agentId} key={member.agentId}>{member.displayName}{member.profilePresence === 'away' ? uiAttribute("（离开）") : ''}</option>)}</select></label>
        {showStatus && <label className="task-field"><span><UiText zh={"状态"} /></span><select value={status} disabled={disabled} onChange={(event) => onStatus(event.currentTarget.value as TaskStatus)}><option value="pending"><UiText zh={"待处理"} /></option><option value="in_progress"><UiText zh={"进行中"} /></option><option value="blocked"><UiText zh={"已阻塞"} /></option><option value="completed"><UiText zh={"已完成"} /></option>{status === 'cancelled' && <option value="cancelled"><UiText zh={"已取消"} /></option>}</select></label>}
      </div>
      {showStatus && status === 'blocked' && <label className="task-field"><span><UiText zh={"阻塞原因"} /></span><textarea value={blockedReason} rows={3} maxLength={4000} required disabled={disabled} onChange={(event) => onBlockedReason(event.currentTarget.value)} /></label>}
      {showStatus && status === 'completed' && <label className="task-field"><span><UiText zh={"完成摘要"} /></span><textarea value={completionSummary} rows={3} maxLength={4000} required disabled={disabled} onChange={(event) => onCompletionSummary(event.currentTarget.value)} /></label>}
      {showStatus && status === 'cancelled' && <label className="task-field"><span><UiText zh={"取消原因"} /></span><textarea value={cancelReason} rows={3} disabled readOnly /></label>}
    </>
  )
}

function taskStatusLabel(status: TaskStatus): string {
  if (status === 'in_progress') return uiAttribute("进行中")
  if (status === 'blocked') return uiAttribute("已阻塞")
  if (status === 'completed') return uiAttribute("已完成")
  if (status === 'cancelled') return uiAttribute("已取消")
  return uiAttribute("待处理")
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat(getInterfaceLanguage() === 'en' ? 'en-US' : 'zh-CN', {
    dateStyle: 'short',
    timeStyle: 'short'
  }).format(new Date(value))
}

function TaskAuditDetail({ task }: { task: TaskView }): JSX.Element {
  return (
    <section className="task-detail-section" aria-label={uiAttribute("任务审计信息")}>
      <strong><UiText zh={"责任与审计"} /></strong>
      <dl className="task-detail-grid">
        <div><dt><UiText zh={"任务 ID"} /></dt><dd>{task.taskId}</dd></div>
        <div><dt><UiText zh={"创建者"} /></dt><dd>{task.createdByType} · {task.createdById}</dd></div>
        <div><dt><UiText zh={"来源执行"} /></dt><dd>{task.sourceAgentRunId ?? uiAttribute("无")}</dd></div>
        <div><dt><UiText zh={"创建时间"} /></dt><dd>{formatDateTime(task.createdAt)}</dd></div>
        <div><dt><UiText zh={"更新时间"} /></dt><dd>{formatDateTime(task.updatedAt)}</dd></div>
        <div><dt><UiText zh={"结束者"} /></dt><dd>{task.closedByType ? `${task.closedByType} · ${task.closedById}` : uiAttribute("未结束")}</dd></div>
        <div><dt><UiText zh={"结束时间"} /></dt><dd>{task.closedAt ? formatDateTime(task.closedAt) : uiAttribute("未结束")}</dd></div>
      </dl>
    </section>
  )
}

function RelatedTaskExecution({
  task,
  snapshot,
  onOpenAgent
}: {
  task: TaskView
  snapshot: ThreadSnapshot
  onOpenAgent(agentId: string, trigger?: HTMLButtonElement): void
}): JSX.Element {
  const readStatus = useThreadRunStatus()
  const runs = snapshot.agentRuns.filter((run) => run.taskId === task.taskId)
  const processes = agentExecutionProcesses(runs)
  const deliveries = snapshot.messageDeliveries.filter((delivery) => delivery.taskId === task.taskId)
  return (
    <section className="task-detail-section" aria-label={uiAttribute("关联执行")}>
      <strong><UiText zh={"关联执行"} /></strong>
      <p>{runs.length}<UiText zh={" 个执行 · "} />{deliveries.length}<UiText zh={" 个消息投递"} /></p>
      <div className="task-related-runs">
        {processes.map((process) => {
          const run = preferredAgentProcessRun(process.runs)
          const memberName = snapshot.members.find((member) => member.agentId === process.agentId)?.displayName
            ?? process.agentId
          return (
            <button
              className="quiet-button compact"
              type="button"
              key={process.agentId}
              onClick={(event) => onOpenAgent(process.agentId, event.currentTarget)}
            >
              {memberName} · {run ? uiAttribute(readStatus(run).word) : uiAttribute("执行过程")}
            </button>
          )
        })}
        {runs.length === 0 && <small><UiText zh={"尚无关联执行"} /></small>}
      </div>
    </section>
  )
}

function taskAssigneeName(task: TaskView, snapshot: ThreadSnapshot): string {
  if (!task.assigneeAgentId) return uiAttribute("未分配")
  return snapshot.members.find((member) => member.agentId === task.assigneeAgentId)?.displayName
    ?? uiAttribute('队员不可用')
}

function taskCommandMessage(result: StoredCommandResult): string {
  const messages: Record<string, string> = {
    'task.terminal': uiAttribute('已完成或已取消的任务不能再修改。'),
    'task.assignee_unavailable': uiAttribute('所选负责人已不在当前会话，或当前不可用。'),
    'task.invalid_status_transition': uiAttribute('当前任务状态不允许这样变更。')
  }
  return messages[result.code] ?? uiAttribute("修改未完成：{0}", String(result.code))
}

import { languageTestApi } from './interface-language-test-api'
import { emptyLocalThreadComposerDraft, nextLocalThreadComposerDraftAfterSend, materializeLocalContinuation } from './camp-composer-local-store'
import { deliveryPlans } from './ComposerDeliveryAction'
import { RemoteConnectionStatus } from './RemoteConnectionStatus'
import { VISIBLE_PRODUCT_RUNTIMES, visibleProductRuntimes } from './runtime-products'
import { DEFAULT_APPEARANCE } from '../../shared/appearance'
import { changeInterfaceLanguage } from './interface-language'
import * as shortcuts from './ShortcutProvider'
import { AgentRunFileChangesReviewSurface } from './FileChangesPreview'
import { agentRunFileChangesSummaryLabel, agentRunFilePathParts } from './file-changes-presentation'
import { ThreadDetailEntries } from './ThreadDetailPopover'
import { ConversationRunSource } from './ConversationRunSource'
import { createElement, type ComponentProps } from 'react'
import { ExecutionToolGroupStateContext } from './ExecutionToolGroup'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi, afterEach } from 'vitest'
import type {
  ActionApprovalView,
  AdapterInstallation,
  AgentProfile,
  AgentRunFileChangesDetailView,
  AgentRunFileChangesView,
  AgentRunView,
  AgentRunExecutionEvidenceView,
  AppUpdateSnapshot,
  ThreadComposerDraftView,
  ThreadMessageView,
  ThreadOpenProjection,
  ThreadSnapshot,
  StoredCommandResult,
  CanonicalRuntimeActivityView,
  CoreMethod,
  GeneralPreferencesApi,
  HealthStatus,
  MessageDeliveryView,
  NotificationActionView,
  NavigationSnapshot,
  RovaiApi,
  SupervisorSnapshot
} from '@contracts'
import {
  activeThreadSurfaceNeedsLeaveGuard,
  App,
  applyCancellationResult,
  AppHeader,
  CAMP_OPEN_FEEDBACK_DELAY_MS,
  type CachedThreadSnapshot,
  ControlledShutdownOverlay,
  SHUTDOWN_FEEDBACK_DELAY_MS,
  WindowDragStrip,
  allNavigationThreads,
  authoritativeWorkspaceIsAvailable,
  bootstrapAuthorityCopy,
  campActivationPreview,
  campViewIsVisibleForReadAcknowledgement,
  cancellableTurnIds,
  campCreationPreflightFromAgents,
  campMessageExecutionPurpose,
  campMessageSendParams,
  campOpenProjectionAsSnapshot,
  campSnapshotWithCurrentAnchor,
  commandFailureMessage,
  createActiveThreadRefreshCoordinator,
  effectiveCancellingRunIds,
  effectiveCancellingTurnIds,
  notificationFocusMatchesAction,
  resolveNotificationAgentRun,
  resolveNotificationSubject,
  missionDrawerSuppressesExecutionAutoOpen,
  navigationWithoutDeletedThreads,
  optimisticThreadMessage,
  prepareActiveAutomationForAppQuit,
  prepareActiveThreadForAppQuit,
  rectanglesIntersect,
  recentThreadSnapshot,
  reconcileCancellingTurnIds,
  reconcileRunCancellationIds,
  refreshActiveThreadForCoreEvent,
  rememberThreadSnapshot,
  requestAuthoritativeThreadOpenProjection,
  runtimeRecoveryFromCommandResult,
  runAutomationLeaveTransition,
  selectProjectDirectory,
  SettingsView,
  shouldRefreshNavigationForCoreEvent,
  shouldRefreshActiveThreadForCoreEvent,
  StartupRouteLoading,
  shouldLoadRuntimeHealth,
  startupFeedbackShouldBeVisible,
  startupGateShouldBeVisible,
  windowDragStripPage
} from './App'
import {
  ThreadNavigation,
  campNavigationMenuLabels,
  copyThreadLinkToClipboard,
  projectNavigationMenuLabels,
  toggleNavigationGroup,
  type NavigationSettingsSection
} from './ThreadNavigation'
import {
  ThreadWorkspace,
  QuickChatWorkspace,
  RunExecutionDisclosure,
  TaskPanel,
  AgentRunFileChangesTimelineCard,
  agentExecutionProcesses,
  runningThreadMembers,
  agentRunTerminalNote,
  agentRunCountsAsExecuting,
  agentRunShowsUnsettledWarning,
  attachmentDragKind,
  attachmentDropIsBlocked,
  agentRunStopViewState,
  attachmentRevealLabel,
  canStopAgentRun,
  campConversationViewFromStoredValue,
  campConversationTimeline,
  composerDraftNeedsContinuationRepair,
  composerDraftNeedsReplyRepair,
  composerHasSendablePayload,
  composerRecipientSummary,
  composerSendIsDisabled,
  campInspectorMembers,
  campMemberIsLeadEligible,
  clampExecutionDrawerHeight,
  defaultExecutionDrawerMaxHeight,
  dataTransferContainsFiles,
  droppedAttachmentInputs,
  emptyThreadRuntimeSummary,
  executionDrawerHeightBounds,
  executionDrawerHeightFromStoredValue,
  executionDrawerIsNearBottom,
  executionDrawerTitle,
  executionConsoleIsVisible,
  executionEmptyStateShouldRender,
  executionPlacementChangeShouldStart,
  executionPlacementSaveFailureMessage,
  executionDisclosureOpenAfterActivity,
  executionDisclosureIsLiveOpen,
  deliveryWaitsForPreviousRun,
  executionDeliveryQueueBatches,
  executionDeliveryQueuePresentation,
  executionRunInputMessageIds,
  executionMessageSummary,
  executionWorkspaceEntrySelection,
  firstSubmittedAgentRun,
  formatStopElapsed,
  groupExecutionEventsByRunId,
  isViewingNonTerminalAgentRun,
  loadCompleteAgentRunExecutionEvidence,
  loadExecutionNarrationBodies,
  MessageAttachmentGroups,
  memberRuntimeConfigurationPresentation,
  preferredAgentProcessRun,
  rectanglesOverlap,
  runningAgentRunForWorkspaceEntry,
  runPulseMemberNameLines,
  taskCreationBlocksSubmittedRunAutoFocus
} from './ThreadWorkspace'
import { MobileLayoutProvider } from './MobileLayout'
import { normalizeThreadTitle } from './camp-title'
import {
  initialThreadSelection,
  limitDraftNameInput,
  planInitialThreadSelection,
  projectWorkspaceActionsDisabled,
  toggleThreadMemberSelection,
  workspaceInspectionShouldStart,
  workspaceSubmissionBlocked,
  workspaceGitPresentation
} from './NewConversationDialog'
import {
  MemberRuntimeForm,
  MembersView,
  RuntimeInstallationsPanel,
  hasDuplicateMemberDisplayName,
  memberIdentityTargetAgent
} from './MemberManagement'

import { MemoryLibrary } from './MemoryLibrary'
import { SafeMarkdown } from './SafeMarkdown'
import type { AppUpdatesController } from './useAppUpdates'
import {
  activityStatusForAgentRun,
  activityIconKind,
  agentRunPresentation,
  agentRunWaitDetail,
  buildGitStatusEntries,
  buildLiveExecutionProgress,
  diffLineKind,
  executionActivityCurrentInstruction,
  executionActivityTitle,
  executionEvidenceResultText,
  formatByteSize,
  liveRuntimeEventFromCore,
  liveRuntimeEventFromExecutionEvidence,
  parseGitStatus,
  runtimeCompactionDetailText,
  runtimeCompactionIsExpandable,
  runtimeCompactionTitle,
  selectCompleteExecutionEvidence,
  type LiveRuntimeEvent
} from './ui-model'

// Exercise the same controlled disclosure state used to preserve open groups across paging.
function renderExpandedExecution(props: ComponentProps<typeof RunExecutionDisclosure>): string {
  const expanded = new Set((props.progress?.items ?? []).filter(item => item.kind === 'tool')
    .map(item => `${props.run.id}:${item.key}`))
  return renderToStaticMarkup(createElement(ExecutionToolGroupStateContext.Provider,
    { value: { expanded, change: () => {} } }, createElement(RunExecutionDisclosure, props)))
}

function testAppUpdatesController(): AppUpdatesController {
  return {
    snapshot: null,
    loading: false,
    loadError: true,
    actionError: null,
    check: async () => false,
    download: async () => false,
    install: async () => false,
    dismissPrompt: async () => false
  }
}

function testAppUpdateSnapshot(overrides: Partial<AppUpdateSnapshot> = {}): AppUpdateSnapshot {
  return {
    currentVersion: '0.0.2',
    status: 'available',
    availableRelease: {
      version: '0.0.3',
      releaseName: null,
      releaseDate: null,
      releaseNotes: null
    },
    lastCheckSource: 'startup',
    checkedAt: '2026-08-24T08:00:00.000Z',
    lastSuccessfulCheckAt: '2026-08-24T08:00:01.000Z',
    downloadPercent: null,
    transferredBytes: null,
    totalBytes: null,
    bytesPerSecond: null,
    failureReason: null,
    pendingPrompt: { id: 'prompt-1', version: '0.0.3' },
    ...overrides
  }
}

function supervisorSnapshot(
  overrides: Partial<SupervisorSnapshot> = {}
): SupervisorSnapshot {
  return {
    schemaVersion: 1,
    revision: 1,
    generation: 1,
    runtimeMode: 'bootstrap_only',
    fullCoreState: 'starting',
    authorityState: { kind: 'assessing' },
    startupPhase: 'assessing_authority',
    restartAttempt: 0,
    capabilities: {
      authoritativeWorkspace: false,
      coreRequests: false,
      localPreferences: true,
      supervisorStatus: true,
      diagnosticsExport: true,
      fullCoreRetry: false
    },
    localDegradations: [],
    coreSubsystems: [],
    lastError: null,
    migrationProgress: null,
    ...overrides
  }
}

describe('accepted Thread deletion tombstone', () => {
  it('removes a Thread from stale navigation snapshots and adjusts its group count', () => {
    const deleted = {
      id: 'camp-delete', title: '待删除', activationState: 'active' as const,
      projectBindingKind: 'quick_chat' as const, projectPath: '', defaultLead: null,
      marker: 'none' as const, lastActivityAt: '2026-09-21T00:00:00Z',
      lastActivityGlobalSequence: 2, latestCompletionGlobalSequence: 0, version: 1
    }
    const kept = { ...deleted, id: 'camp-keep', title: '保留' }
    const snapshot: NavigationSnapshot = {
      schemaVersion: 3,
      throughGlobalSequence: 2,
      quickChat: { totalCount: 2, recentThreads: [deleted, kept] },
      projects: []
    }

    const filtered = navigationWithoutDeletedThreads(snapshot, new Set(['camp-delete']))

    expect(filtered.quickChat.totalCount).toBe(1)
    expect(filtered.quickChat.recentThreads.map((thread) => thread.id)).toEqual(['camp-keep'])
  })
})

describe('availability-first workspace gate', () => {
  it('holds locale-dependent page copy until the local language snapshot is restored', () => {
    vi.stubGlobal('document', { documentElement: { dataset: {}, style: {} } })
    vi.stubGlobal('window', { rovai: { platform: 'darwin' } })
    try {
      const markup = renderToStaticMarkup(createElement(App))
      expect(markup).toContain('language-bootstrap')
      expect(markup).not.toContain('unified-sidebar')
      expect(markup).not.toContain('bootstrap-shell')
      expect(markup).not.toContain('sidebar-empty')
      expect(markup).not.toContain('onboarding-app-shell')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('mounts the authoritative workspace only for one fully ready capability snapshot', () => {
    expect(authoritativeWorkspaceIsAvailable(null)).toBe(false)
    expect(authoritativeWorkspaceIsAvailable(supervisorSnapshot())).toBe(false)
    expect(authoritativeWorkspaceIsAvailable(supervisorSnapshot({
      runtimeMode: 'full_core',
      fullCoreState: 'ready',
      authorityState: { kind: 'current', origin: 'existing' },
      capabilities: {
        authoritativeWorkspace: true,
        coreRequests: false,
        localPreferences: true,
        supervisorStatus: true,
        diagnosticsExport: true,
        fullCoreRetry: false
      }
    }))).toBe(false)
    expect(authoritativeWorkspaceIsAvailable(supervisorSnapshot({
      runtimeMode: 'full_core',
      fullCoreState: 'ready',
      authorityState: { kind: 'current', origin: 'existing' },
      startupPhase: null,
      capabilities: {
        authoritativeWorkspace: true,
        coreRequests: true,
        localPreferences: true,
        supervisorStatus: true,
        diagnosticsExport: true,
        fullCoreRetry: false
      }
    }))).toBe(true)
  })

  it('keeps an occupied authority technical reason out of the recovery copy', () => {
    const copy = bootstrapAuthorityCopy(supervisorSnapshot({
      fullCoreState: 'blocked',
      authorityState: {
        kind: 'owned_by_active_core',
        dataDir: '/private/authority',
        owner: { pid: 42 }
      },
      startupPhase: null
    }))

    expect(copy.title).toBe('暂时无法打开会话')
    expect(copy.description).toContain('导出诊断')
    expect(`${copy.title}${copy.description}`).not.toMatch(/Core|工作区|数据|authority/)
  })

  it('uses the same product recovery copy for Windows preparation failures', () => {
    const copy = bootstrapAuthorityCopy(supervisorSnapshot({
      fullCoreState: 'blocked',
      authorityState: { kind: 'unknown' },
      startupPhase: 'preparing_windows_data_root'
    }))

    expect(copy.title).toBe('暂时无法打开会话')
    expect(copy.description).toContain('重新打开')
    expect(`${copy.title}${copy.description}`).not.toMatch(/Core|数据库|壳层|目录/)
  })
})

describe('active Thread event invalidation', () => {
  it('refreshes the active Thread when a persisted AgentRun reaches terminal', () => {
    expect(shouldRefreshActiveThreadForCoreEvent({
      method: 'agent_run.terminal',
      params: { agentRunId: 'run-1' }
    }, 'camp-1')).toBe(true)
  })

  it('keeps Thread-scoped invalidations on their target Thread', () => {
    expect(shouldRefreshActiveThreadForCoreEvent({
      method: 'agent_run.terminal',
      params: { threadId: 'camp-2', agentRunId: 'run-2' }
    }, 'camp-1')).toBe(false)
    expect(shouldRefreshActiveThreadForCoreEvent({
      method: 'agent_run.cancelled',
      params: { threadId: 'camp-1', agentRunId: 'run-1' }
    }, 'camp-1')).toBe(true)
    const images = { method: 'agent_run.images.updated', params: { threadId: 'camp-1', agentRunId: 'run-1', executionEpoch: 1 } }
    expect(shouldRefreshActiveThreadForCoreEvent(images, 'camp-1')).toBe(true)
    expect(shouldRefreshActiveThreadForCoreEvent(images, 'camp-2')).toBe(false)
    expect(shouldRefreshActiveThreadForCoreEvent(images, 'camp-1', true)).toBe(false)
    const created = { method: 'thread.memberCreated', params: { threadId: 'camp-1' } }
    expect(shouldRefreshActiveThreadForCoreEvent(created, 'camp-1')).toBe(true)
    expect(shouldRefreshActiveThreadForCoreEvent(created, 'camp-2')).toBe(false)
    expect(shouldRefreshActiveThreadForCoreEvent(created, 'camp-1', true)).toBe(false)
    const fast = { method: 'thread.member.fast.updated', params: { threadId: 'camp-1' } }
    expect(shouldRefreshActiveThreadForCoreEvent(fast, 'camp-1')).toBe(true)
    expect(shouldRefreshActiveThreadForCoreEvent(fast, 'camp-2')).toBe(false)
    expect(shouldRefreshActiveThreadForCoreEvent(fast, 'camp-1', true)).toBe(false)
  })

  it('refreshes membership cutover and reconciliation projections', () => {
    for (const method of [
      'camp.member_added',
      'camp.member_removed',
      'camp.membership_reconciliation_started',
      'camp.membership_reconciliation_completed'
    ]) {
      expect(shouldRefreshActiveThreadForCoreEvent({
        method,
        params: { threadId: 'camp-1' }
      }, 'camp-1')).toBe(true)
    }
  })

  it('requires an exact Thread for runtime model observation events', () => {
    expect(shouldRefreshActiveThreadForCoreEvent({
      method: 'agent_run.runtime_model_observed',
      params: { agentRunId: 'run-1' }
    }, 'camp-1')).toBe(false)
    expect(shouldRefreshActiveThreadForCoreEvent({
      method: 'agent_run.runtime_model_observed',
      params: { threadId: 'camp-1', agentRunId: 'run-1' }
    }, 'camp-1')).toBe(true)
  })

  it('ignores unrelated events and missing active Threads', () => {
    expect(shouldRefreshActiveThreadForCoreEvent({
      method: 'monitoring.changed',
      params: {}
    }, 'camp-1')).toBe(false)
    expect(shouldRefreshActiveThreadForCoreEvent({
      method: 'agent_run.terminal',
      params: { agentRunId: 'run-1' }
    }, null)).toBe(false)
  })

  it('does not start a projection refresh after shutdown begins', () => {
    expect(shouldRefreshActiveThreadForCoreEvent({
      method: 'agent_run.cancelled',
      params: { threadId: 'camp-1', agentRunId: 'run-1' }
    }, 'camp-1', true)).toBe(false)
  })

  it('coalesces an invalidation burst into one in-flight read and one trailing read', async () => {
    let releaseFirstRead!: () => void
    const firstRead = new Promise<void>((resolve) => {
      releaseFirstRead = resolve
    })
    const refreshOnce = vi.fn()
      .mockImplementationOnce(() => firstRead)
      .mockResolvedValue(undefined)
    const coordinator = createActiveThreadRefreshCoordinator(refreshOnce)

    const first = coordinator.refresh('camp-1')
    await Promise.resolve()
    expect(refreshOnce).toHaveBeenCalledTimes(1)

    const joinedSecond = coordinator.refresh('camp-1')
    const joinedThird = coordinator.refresh('camp-1')
    expect(joinedSecond).toBe(first)
    expect(joinedThird).toBe(first)
    expect(refreshOnce).toHaveBeenCalledTimes(1)

    releaseFirstRead()
    await first

    expect(refreshOnce).toHaveBeenCalledTimes(2)
    expect(refreshOnce).toHaveBeenNthCalledWith(1, 'camp-1')
    expect(refreshOnce).toHaveBeenNthCalledWith(2, 'camp-1')
  })

  it('does not lose an invalidation at the refresh completion boundary', async () => {
    let releaseFirstRead!: () => void
    const firstRead = new Promise<void>((resolve) => {
      releaseFirstRead = resolve
    })
    const refreshOnce = vi.fn()
      .mockImplementationOnce(() => firstRead)
      .mockResolvedValue(undefined)
    const coordinator = createActiveThreadRefreshCoordinator(refreshOnce)

    const first = coordinator.refresh('camp-1')
    await Promise.resolve()
    const boundaryRefresh = firstRead.then(() => coordinator.refresh('camp-1'))

    releaseFirstRead()
    await Promise.all([first, boundaryRefresh])

    expect(refreshOnce).toHaveBeenCalledTimes(2)
  })

  it('discards an in-flight failure and queued refresh when its Thread is deleted', async () => {
    let rejectRead!: (error: Error) => void
    let current = true
    const refreshOnce = vi.fn()
      .mockImplementationOnce(() => new Promise<void>((_resolve, reject) => { rejectRead = reject }))
      .mockRejectedValue(new Error('Camp does not exist'))
    const coordinator = createActiveThreadRefreshCoordinator(refreshOnce, () => current)
    const refresh = coordinator.refresh('deleted-thread')
    const settled = expect(refresh).resolves.toBeUndefined()
    await Promise.resolve()
    coordinator.refresh('deleted-thread')
    current = false
    rejectRead(new Error('Camp does not exist'))
    await settled
    await coordinator.refresh('deleted-thread')
    expect(refreshOnce).toHaveBeenCalledTimes(1)
  })

  it('keeps refresh errors visible for a Thread that is still current', async () => {
    const refreshOnce = vi.fn().mockRejectedValue(new Error('connection lost'))
    const coordinator = createActiveThreadRefreshCoordinator(refreshOnce, () => true)
    await expect(coordinator.refresh('current-thread')).rejects.toThrow('connection lost')
  })

  it('refreshes terminal state from threads.open and replaces the running Thread surface', async () => {
    const projection = (status: AgentRunView['status']): ThreadOpenProjection => {
      const terminal = status === 'succeeded'
      const complete = {
        loadedCount: 0,
        totalCount: 0,
        omittedCount: 0,
        complete: true
      }
      return {
        schemaVersion: 9,
        tasksEnabled: true,
        throughGlobalSequence: terminal ? 12 : 10,
        thread: {
          id: 'camp-terminal-refresh', title: '终态刷新', activationState: 'active',
          projectBindingKind: 'quick_chat', projectPath: '/quick-chat',
          defaultLeadAgentId: 'agent_2', membershipGeneration: 1, version: 1,
          createdAt: '2026-08-25T00:00:00Z', updatedAt: '2026-08-25T00:00:02Z'
        },
        members: [{
          agentId: 'agent_2', displayName: '沐瓦', teamRole: '验收员', avatarRef: null,
          accent: '#39777a', membershipStatus: 'active', leaveRequestedAt: null,
          profilePresence: 'present', memberOrder: 0, isDefaultLead: true, version: 1
        }],
        membershipReconciliations: [],
        tasks: [],
        messages: [{
    quotes: [],
          withdrawn: false, canWithdraw: false, version: 1,
          id: 'message-terminal-refresh', sequence: 1, timelineGlobalSequence: null,
          authorType: 'user', authorId: 'local_user', sourceAgentRunId: null,
          body: '完成验收', content: [{ kind: 'text', text: '完成验收' }], attachments: [],
          addressMode: 'default', addressedAgentIds: [], replyToThreadMessageId: null,
          threadTurnId: 'turn-terminal-refresh', presentation: null,
          createdAt: '2026-08-25T00:00:00Z'
        }],
        messageDeliveries: [],
        turns: [{
          id: 'turn-terminal-refresh', triggerType: 'camp_message',
          triggerId: 'message-terminal-refresh', status: terminal ? 'completed' : 'running',
          cancelRequestedAt: null, aggregateReasonCode: null,
          executionBudget: TEST_EXECUTION_BUDGET, version: terminal ? 2 : 1,
          createdAt: '2026-08-25T00:00:00Z', updatedAt: '2026-08-25T00:00:02Z',
          endedAt: terminal ? '2026-08-25T00:00:02Z' : null
        }],
        agentRuns: [{
          id: 'run-terminal-refresh', threadTurnId: 'turn-terminal-refresh',
          conversationId: 'conversation-terminal-refresh', agentId: 'agent_2', taskId: null,
          responsibilityKey: 'direct:agent_2', responsibilityGeneration: 0,
          purpose: '完成验收', completionRole: 'required', status,
          waitReason: null, cancelRequestedAt: null, cancelReasonCode: null,
          cancelAcknowledgedAt: null, terminalResolutionSource: null, terminalReasonCode: null,
          failure: null, runtimeModel: null, executionEpoch: 1,
          permissionSemantics: 'runtime_managed_v2', invocationKind: 'direct',
          triggerDeliveryGeneration: 0, a2aParentAgentRunId: null,
          a2aRootAgentRunId: null, a2aDepth: 0, executionEvidenceCount: 0,
          executionEvidenceChangeSequence: 0,
          hasUnsettledExternalEffects: false, workspace: { path: '/quick-chat' },
          startingGitObservation: null, endingGitObservation: null,
          version: terminal ? 2 : 1, createdAt: '2026-08-25T00:00:00Z',
          startedAt: '2026-08-25T00:00:00Z',
          endedAt: terminal ? '2026-08-25T00:00:02Z' : null,
          updatedAt: '2026-08-25T00:00:02Z'
        }],
        executionEvidence: [], agentRunFileChanges: [], approvals: [],
        coverage: {
          tasks: complete,
          messages: {
            loadedCount: 1, totalCount: 1, omittedCount: 0, complete: true,
            oldestLoadedSequence: 1, newestLoadedSequence: 1, hasEarlier: false
          },
          messageDeliveries: complete,
          turns: { ...complete, loadedCount: 1, totalCount: 1 },
          agentRuns: { ...complete, loadedCount: 1, totalCount: 1 },
          approvals: complete
        }
      }
    }

    let snapshot = campOpenProjectionAsSnapshot(projection('running'), null)
    const renderThread = (): string => renderToStaticMarkup(createElement(ThreadWorkspace, {
      snapshot,
      executionAutoOpen: true,
      projectName: null,
      agents: [agentProfile()],
      busy: false,
      onSend: async () => undefined,
      onChangeLead: async () => undefined,
      onTasksChanged: async () => undefined,
      onResolveApproval: () => undefined,
      stopping: false,
      onStop: () => undefined
    }))
    const runningMarkup = renderThread()
    expect(runningMarkup).toContain('执行中')
    expect(runningMarkup).toContain('status-running')

    const request = vi.fn()
    const api: Pick<RovaiApi, 'request'> = {
      async request<T>(method: CoreMethod, params?: unknown): Promise<T> {
        request(method, params)
        return projection('succeeded') as T
      }
    }
    const coordinator = createActiveThreadRefreshCoordinator(async (threadId) => {
      const refreshed = await requestAuthoritativeThreadOpenProjection(
        api,
        threadId,
        'trace-terminal-refresh'
      )
      snapshot = campOpenProjectionAsSnapshot(refreshed, snapshot)
    })
    const refresh = refreshActiveThreadForCoreEvent({
      method: 'agent_run.terminal',
      params: { agentRunId: 'run-terminal-refresh' }
    }, 'camp-terminal-refresh', coordinator)

    expect(refresh).not.toBeNull()
    await refresh

    expect(request).toHaveBeenCalledWith('threads.open', {
      traceId: 'trace-terminal-refresh',
      threadId: 'camp-terminal-refresh'
    })
    const refreshedMarkup = renderThread()
    expect(refreshedMarkup).toContain('已完成')
    expect(refreshedMarkup).toContain('state-completed')
    expect(refreshedMarkup).not.toContain('state-running')
    expect(refreshedMarkup).not.toContain('execution-disclosure is-running')
    expect(snapshot.agentRuns[0]?.status).toBe('succeeded')
  })
})

describe('navigation event invalidation', () => {
  it('refreshes only for the generic Core invalidation', () => {
    expect(shouldRefreshNavigationForCoreEvent({
      method: 'navigation.invalidated',
      params: { reason: 'agent_run.terminal', threadId: 'camp-1' }
    })).toBe(true)
    expect(shouldRefreshNavigationForCoreEvent({
      method: 'agent_run.terminal',
      params: { agentRunId: 'run-1' }
    })).toBe(false)
  })

  it('ignores unrelated events and all invalidations during shutdown', () => {
    expect(shouldRefreshNavigationForCoreEvent({
      method: 'runtime.discovery.updated',
      params: {}
    })).toBe(false)
    expect(shouldRefreshNavigationForCoreEvent({
      method: 'navigation.invalidated',
      params: {}
    }, true)).toBe(false)
  })
})

const TEST_EXECUTION_BUDGET = {
  schemaVersion: 1 as const,
  acceptedAt: '2026-07-30T10:00:00Z',
  deadlineAt: '2026-07-30T11:00:00Z',
  elapsedSeconds: 3600,
  maxAgentRunResponsibilities: 32,
  maxAcceptedA2a: 16,
  allocatedAgentRunResponsibilities: 1,
  acceptedA2a: 0,
  exhaustedAt: null,
  exhaustionReason: null,
  exhaustionCommandId: null
}


function canonicalActivity(
  operationId: string,
  overrides: Partial<CanonicalRuntimeActivityView> = {}
): CanonicalRuntimeActivityView {
  return {
    operationId,
    classifierVersion: 'activity-v1',
    activityDomain: 'tool',
    semanticKind: 'tool.call',
    toolName: null,
    presentationHint: 'Runtime 工具调用',
    phase: 'terminal',
    outcome: 'succeeded',
    credibility: 'runtime_structured',
    coverageLevel: 'fine_grained',
    sourceAuthority: 'runtime',
    sourceEvidenceIds: [],
    firstEvidenceSequence: 1,
    lastEvidenceSequence: 1,
    revision: 1,
    ...overrides
  }
}

describe('cold startup route presentation', () => {
  it('removes the global gate as soon as Main Window Session returns a target', () => {
    expect(startupFeedbackShouldBeVisible('loading')).toBe(true)
    expect(startupFeedbackShouldBeVisible('waiting')).toBe(true)
    expect(startupFeedbackShouldBeVisible('resolved')).toBe(false)
    expect(startupGateShouldBeVisible(null)).toBe(true)
    expect(startupGateShouldBeVisible({
      schemaVersion: 1,
      sessionId: 'session-1',
      startupLocationMode: 'last_location',
      lastSettingsSection: 'general',
      restorableLocationStatus: 'valid',
      restorableLocation: { kind: 'camp', threadId: 'camp-1' }
    })).toBe(false)
  })

  it('renders Thread startup as a full-window brand canvas with separate recovery', () => {
    const loading = renderToStaticMarkup(createElement(StartupRouteLoading, {
      kind: 'camp',
      waiting: false,
      error: null,
      onRetry: () => undefined
    }))
    const waiting = renderToStaticMarkup(createElement(StartupRouteLoading, {
      kind: 'camp',
      waiting: true,
      error: 'Core unavailable',
      onRetry: () => undefined,
      onExportDiagnostics: async () => null
    }))
    expect(loading).toContain('data-startup-route="camp"')
    expect(loading).toContain('class="startup-loading-canvas"')
    expect(loading).toContain('role="status"')
    expect(loading).toContain('aria-busy="true"')
    expect(loading).toContain('data-brand-mark="horizon"')
    expect(loading).toContain('正在打开会话')
    expect(loading).not.toContain('准备好后会自动打开')
    expect(loading).not.toContain('startup-route-status')
    expect(loading).not.toContain('startup-route-progress')
    expect(loading).not.toContain('startup-route-skeleton')
    expect(waiting).not.toContain('Core unavailable')
    expect(waiting).toContain('class="startup-recovery-canvas"')
    expect(waiting).toContain('role="alertdialog"')
    expect(waiting).toContain('暂时无法打开会话')
    expect(waiting).toContain('重新打开')
    expect(waiting).toContain('导出诊断')
    expect(waiting).not.toContain('准备好后会自动打开')
    const browserWaiting = renderToStaticMarkup(createElement(StartupRouteLoading, {
      kind: 'camp', waiting: true, error: 'Host unavailable', onRetry: () => undefined
    }))
    expect(browserWaiting).toContain('重新打开')
    expect(browserWaiting).not.toContain('导出诊断')
  })
})

describe('Project directory selection', () => {
  it('blocks Project actions and inspection until removed authority is ready', () => {
    const workspace = { name: 'Downloads', projectPath: '/Users/person/Downloads' }

    expect(projectWorkspaceActionsDisabled(false, false)).toBe(true)
    expect(projectWorkspaceActionsDisabled(false, true)).toBe(false)
    expect(workspaceInspectionShouldStart(true, false, workspace.projectPath)).toBe(false)
    expect(workspaceInspectionShouldStart(true, true, workspace.projectPath)).toBe(true)
    expect(workspaceSubmissionBlocked(workspace, false)).toBe(true)
    expect(workspaceSubmissionBlocked(null, false)).toBe(false)
  })

  it('selects the Project without entering the new-conversation flow', async () => {
    const workspace = { name: 'rovai-ai', projectPath: '/repo/rovai-ai' }
    const effects: unknown[] = []

    const outcome = await selectProjectDirectory(
      async () => workspace,
      async (projectPath) => { effects.push(['restore', projectPath]) },
      (project, workspaceHint) => { effects.push(['select', project, workspaceHint]) }
    )

    expect(outcome).toBe('selected')
    expect(effects).toEqual([
      ['restore', '/repo/rovai-ai'],
      ['select', { kind: 'directory', projectPath: '/repo/rovai-ai' }, workspace]
    ])
  })

  it('leaves the current Project unchanged when the directory picker is cancelled', async () => {
    const effects: string[] = []

    const outcome = await selectProjectDirectory(
      async () => null,
      async () => { effects.push('restore') },
      () => { effects.push('select') }
    )

    expect(outcome).toBe('cancelled')
    expect(effects).toEqual([])
  })

  it('does not select or inspect a Project when restoring its access state fails', async () => {
    const workspace = { name: 'Downloads', projectPath: '/Users/person/Downloads' }
    const selectProject = vi.fn()

    await expect(selectProjectDirectory(
      async () => workspace,
      async () => { throw new Error('restore failed') },
      selectProject
    )).rejects.toThrow('restore failed')

    expect(selectProject).not.toHaveBeenCalled()
  })
})

describe('Thread snapshot cache', () => {
  it('retains the current workspace until an uncached Thread projection is ready', () => {
    const snapshot = (threadId: string): ThreadSnapshot => ({
      thread: { id: threadId }
    } as ThreadSnapshot)
    const current = snapshot('camp-current')
    const cachedTarget = snapshot('camp-target')

    expect(campActivationPreview(current, 'camp-current', null, 'camp-target')).toBeNull()
    expect(campActivationPreview(current, 'camp-current', cachedTarget, 'camp-target'))
      .toBe(cachedTarget)
    expect(campActivationPreview(current, 'camp-current', null, 'camp-current')).toBe(current)
    expect(CAMP_OPEN_FEEDBACK_DELAY_MS).toBe(400)
  })

  it('keeps a bounded least-recently-used Thread snapshot cache', () => {
    const snapshot = (threadId: string): ThreadSnapshot => ({
      thread: { id: threadId }
    } as ThreadSnapshot)
    const cache = new Map<string, CachedThreadSnapshot>()
    const first = snapshot('camp-1')
    const second = snapshot('camp-2')
    const third = snapshot('camp-3')

    rememberThreadSnapshot(cache, first, 2)
    rememberThreadSnapshot(cache, second, 2)
    const row = { id: first.thread.id } as NavigationSnapshot['quickChat']['recentThreads'][number]
    cache.get(first.thread.id)!.navigationRow = row
    rememberThreadSnapshot(cache, first, 2)
    expect(recentThreadSnapshot(cache, 'camp-1')).toBe(first)
    expect(cache.get(first.thread.id)?.navigationRow).toBe(row)
    rememberThreadSnapshot(cache, third, 2)

    expect([...cache.keys()]).toEqual(['camp-1', 'camp-3'])
    expect(recentThreadSnapshot(cache, 'camp-2')).toBeNull()
    rememberThreadSnapshot(cache, second, 2)
    rememberThreadSnapshot(cache, first, 2)
    expect(cache.get(first.thread.id)?.navigationRow).toBeNull()
  })

  it('adapts the bounded open projection without restoring heavy history', () => {
    const message = (id: string, sequence: number): ThreadMessageView => ({
    quotes: [],
      withdrawn: false, canWithdraw: false, version: 1,
      id,
      sequence,
      timelineGlobalSequence: sequence,
      authorType: 'user',
      authorId: 'local_user',
      sourceAgentRunId: null,
      body: id,
      content: [{ kind: 'text', text: id }],
      attachments: [],
      addressMode: 'default',
      addressedAgentIds: [],
      replyToThreadMessageId: null,
      threadTurnId: null,
      presentation: null,
      createdAt: `2026-08-14T00:00:${String(sequence).padStart(2, '0')}Z`
    })
    const thread = {
      id: 'camp-1',
      title: 'Thread',
      activationState: 'active' as const,
      projectBindingKind: 'quick_chat' as const,
      projectPath: '/quick-chat',
      defaultLeadAgentId: null,
      membershipGeneration: 1,
      version: 1,
      createdAt: '2026-08-14T00:00:00Z',
      updatedAt: '2026-08-14T00:00:00Z'
    }
    const previous = {
      schemaVersion: 33,
      throughGlobalSequence: 10,
      thread,
      members: [],
      membershipReconciliations: [],
      tasks: [],
      messages: [message('older', 1)],
      messageDeliveries: [],
      turns: [],
      agentRuns: [],
      executionEvidence: [],
      contextManifests: [{ id: 'must-not-survive' }],
      approvals: [],
      actions: [{ id: 'must-not-survive' }],
      timeline: []
    } as unknown as ThreadSnapshot
    const complete = {
      loadedCount: 0,
      totalCount: 0,
      omittedCount: 0,
      complete: true
    }
    const projection = {
      schemaVersion: 9,
        tasksEnabled: true,
      throughGlobalSequence: 20,
      thread,
      members: [],
      membershipReconciliations: [],
      tasks: [],
      messages: [message('recent', 101)],
      messageDeliveries: [],
      turns: [],
      agentRuns: [],
      executionEvidence: [],
      agentRunFileChanges: [],
      approvals: [],
      coverage: {
        tasks: complete,
        messages: {
          loadedCount: 1,
          totalCount: 101,
          omittedCount: 100,
          complete: false,
          oldestLoadedSequence: 101,
          newestLoadedSequence: 101,
          hasEarlier: true
        },
        messageDeliveries: complete,
        turns: complete,
        agentRuns: complete,
        approvals: complete
      }
    } satisfies ThreadOpenProjection

    const snapshot = campOpenProjectionAsSnapshot(projection, previous)

    expect(snapshot.schemaVersion).toBe(37)
    expect(snapshot.messages.map(({ id }) => id)).toEqual(['older', 'recent'])
    expect(snapshot.timeline).toEqual([])
    expect(snapshot.messages.every((message) => message.timelineGlobalSequence === null)).toBe(true)
    expect(snapshot.contextManifests).toEqual([])
    expect(snapshot.actions).toEqual([])
    expect(snapshot.openCoverage?.messages.loadedCount).toBe(2)
    expect(snapshot.openCoverage?.messages.omittedCount).toBe(99)
  })
})

describe('task event projections', () => {
  it('shows the complete structured recipient fanout and never infers recipients from a reply', () => {
    const members: ThreadSnapshot['members'] = [
      {
        agentId: 'agent_1', displayName: '叮叮', teamRole: 'Lead', avatarRef: null,
        accent: '#D56A4A', membershipStatus: 'active', leaveRequestedAt: null,
        profilePresence: 'present', memberOrder: 0, isDefaultLead: true, version: 1
      },
      {
        agentId: 'agent_2', displayName: '芝士', teamRole: 'Reviewer', avatarRef: null,
        accent: '#4F7F9F', membershipStatus: 'active', leaveRequestedAt: null,
        profilePresence: 'present', memberOrder: 1, isDefaultLead: false, version: 1
      }
    ]
    expect(composerRecipientSummary({ version: 2, segments: [] }, members))
      .toBe('默认由队长 @叮叮 接收')
    expect(composerRecipientSummary({ version: 2, segments: [
      { kind: 'atom', atom: { type: 'member', agentId: 'agent_2' } },
      { kind: 'atom', atom: { type: 'member', agentId: 'agent_1' } }
    ] }, members)).toBeNull()
    expect(composerRecipientSummary({
      version: 2,
      segments: [{ kind: 'atom', atom: { type: 'all_members' } }]
    }, members))
      .toBeNull()
    expect(composerRecipientSummary({ version: 2, segments: [] }, [])).toBe('暂无队员')
    expect(composerRecipientSummary({ version: 2, segments: [
      { kind: 'atom', atom: { type: 'all_members' } }
    ] }, [])).toBe('暂无队员')
    expect(composerRecipientSummary({ version: 2, segments: [] }, members.map(member => ({
      ...member, profilePresence: 'away'
    })))).toBe('队员均暂离')
  })

  it('requires explicit repair only until an unavailable reply author is visibly replaced', () => {
    const base: ThreadComposerDraftView = {
    quotes: [],
      threadId: 'camp-1', body: '继续', revision: 4, attachments: [],
      updatedAt: '2026-08-14T00:00:00Z', expiresAt: '2026-08-21T00:00:00Z',
      content: {
        version: 2,
        segments: [{ kind: 'atom', atom: { type: 'member', agentId: 'agent_2' } }]
      },
      continuationIntent: null,
      replyIntent: {
        replyToThreadMessageId: 'message-1', targetState: 'available', excerpt: '原消息',
        recipientSelectionRequired: false,
        author: {
          authorType: 'agent', authorId: 'agent_2', displayName: '芝士',
          recipientAvailability: 'unavailable'
        }
      }
    }
    expect(composerDraftNeedsReplyRepair(base)).toBe(true)
    expect(composerDraftNeedsReplyRepair({
      ...base,
      content: {
        version: 2,
        segments: [{ kind: 'atom', atom: { type: 'member', agentId: 'agent_1' } }]
      }
    })).toBe(false)
    expect(composerDraftNeedsReplyRepair({
      ...base,
      content: { version: 2, segments: [] },
      replyIntent: { ...base.replyIntent!, recipientSelectionRequired: true }
    })).toBe(true)
    expect(composerDraftNeedsReplyRepair({
      ...base,
      content: { version: 2, segments: [] },
      replyIntent: {
        ...base.replyIntent!, targetState: 'message_unavailable', author: null, excerpt: null
      }
    })).toBe(true)
  })

  it('treats only timeline nodes that overlap the visible viewport as observed', () => {
    const viewport = { top: 100, right: 500, bottom: 500, left: 100 }
    expect(rectanglesOverlap(
      { top: 120, right: 480, bottom: 240, left: 120 },
      viewport
    )).toBe(true)
    expect(rectanglesOverlap(
      { top: 500, right: 480, bottom: 620, left: 120 },
      viewport
    )).toBe(false)
    expect(rectanglesOverlap(
      { top: 120, right: 100, bottom: 240, left: 20 },
      viewport
    )).toBe(false)
  })

  it('accepts only file payloads and keeps a dragged directory as one attachment input', () => {
    const directoryFile = { name: '项目资料' } as File
    const directoryItem = {
      kind: 'file',
      getAsFile: () => directoryFile,
      webkitGetAsEntry: () => ({ isDirectory: true })
    } as unknown as DataTransferItem
    const transfer = {
      types: ['Files'],
      items: [directoryItem],
      files: [directoryFile]
    } as unknown as DataTransfer

    expect(dataTransferContainsFiles(transfer)).toBe(true)
    expect(attachmentDragKind(transfer)).toBe('directory')
    expect(droppedAttachmentInputs(transfer)).toEqual([
      { file: directoryFile, kindHint: 'directory' }
    ])
    expect(dataTransferContainsFiles({ types: ['text/plain'] } as unknown as DataTransfer))
      .toBe(false)
  })

  it('keeps file drag feedback available while the execution drawer is visible', () => {
    expect(attachmentDropIsBlocked({
      executionDrawerPresent: true,
      mentionPopoverPresent: false
    })).toBe(false)
    expect(attachmentDropIsBlocked({
      executionDrawerPresent: false,
      mentionPopoverPresent: true
    })).toBe(true)
    expect(attachmentDropIsBlocked({
      executionDrawerPresent: true,
      mentionPopoverPresent: true
    })).toBe(true)
  })

  it('delays safe-exit feedback while keeping the shutdown surface non-interactive', () => {
    expect(SHUTDOWN_FEEDBACK_DELAY_MS).toBe(400)

    const pendingMarkup = renderToStaticMarkup(createElement(ControlledShutdownOverlay, {
      visible: false
    }))
    expect(pendingMarkup).toContain('shutdown-scrim is-pending')
    expect(pendingMarkup).toContain('aria-hidden="true"')
    expect(pendingMarkup).not.toContain('role="dialog"')
    expect(pendingMarkup).not.toContain('正在安全退出')

    const markup = renderToStaticMarkup(createElement(ControlledShutdownOverlay))
    expect(markup).toContain('shutdown-scrim is-visible')
    expect(markup).toContain('role="dialog"')
    expect(markup).toContain('aria-modal="true"')
    expect(markup).toContain('aria-live="polite"')
    expect(markup).toContain('aria-busy="true"')
    expect(markup).toContain('aria-labelledby="controlled-shutdown-title"')
    expect(markup).toContain('aria-describedby="controlled-shutdown-description controlled-shutdown-evidence"')
    expect(markup).toContain('tabindex="-1"')
    expect(markup).toContain('shutdown-safe-mark')
    expect(markup).toContain('正在安全退出')
    expect(markup).toContain('保存本地状态并关闭后台服务')
    expect(markup).toContain('未完成的任务会取消')
    expect(markup).toContain('未确认的改动')
    expect(markup).toContain('待核对记录')
    expect(markup).not.toContain('AgentRun')
    expect(markup).not.toContain('shutdown-stop-mark')
    expect(markup).not.toContain('<button')
  })

  it('projects one live Task card at creation and suppresses legacy status cards', () => {
    const task = {
      taskId: 'task-live-card',
      threadId: 'camp-live-card',
      title: '更新后的任务标题',
      description: '只在任务详情显示',
      status: 'completed',
      assigneeAgentId: 'agent_2',
      blockedReason: null,
      completionSummary: '已经完成',
      cancelReason: null,
      createdByType: 'user',
      createdById: 'local_user',
      sourceAgentRunId: null,
      closedByType: 'user',
      closedById: 'local_user',
      closedByAgentRunId: null,
      createdAt: '2026-08-05T02:00:00Z',
      updatedAt: '2026-08-05T02:10:00Z',
      closedAt: '2026-08-05T02:10:00Z',
      availableActions: []
    } satisfies NonNullable<ThreadSnapshot['tasks']>[number]
    const message = (
      id: string,
      sequence: number,
      createdAt: string,
      presentation: ThreadSnapshot['messages'][number]['presentation'] = null
    ): ThreadSnapshot['messages'][number] => ({
    quotes: [],
      withdrawn: false, canWithdraw: false, version: 1,
      id,
      sequence,
      timelineGlobalSequence: sequence,
      authorType: presentation ? 'system' : 'user',
      authorId: presentation ? 'task-state' : 'local_user',
      sourceAgentRunId: null,
      body: presentation ? 'legacy task status' : id,
      content: [{ kind: 'text', text: presentation ? 'legacy task status' : id }],
      attachments: [],
      addressMode: presentation ? 'broadcast' : 'default',
      addressedAgentIds: [],
      replyToThreadMessageId: null,
      threadTurnId: null,
      presentation,
      createdAt
    })
    const legacyTaskPresentation = (
      fromStatus: 'pending' | 'in_progress',
      toStatus: 'in_progress' | 'completed'
    ): ThreadSnapshot['messages'][number]['presentation'] => ({
      kind: 'task_event',
      taskId: task.taskId,
      titleAtEvent: task.title,
      fromStatus,
      toStatus,
      assigneeNameAtEvent: '沐瓦',
      occurredAt: '2026-08-05T02:05:00Z'
    })
    const projected = campConversationTimeline(
      [
        message('before-task', 1, '2026-08-05T01:59:00Z'),
        message('legacy-started', 3, '2026-08-05T02:05:00Z', legacyTaskPresentation('pending', 'in_progress')),
        message('legacy-completed', 4, '2026-08-05T02:10:00Z', legacyTaskPresentation('in_progress', 'completed')),
        message('after-task', 5, '2026-08-05T02:11:00Z')
      ],
      [],
      [],
      [task]
    )

    const initializationMessage = {
      ...message('camp-initialized', 1, '2026-08-05T01:58:00Z'),
      authorType: 'system' as const,
      authorId: 'camp-initializer'
    }
    const legacyApprovalResolution = {
      ...message('approval-resolved', 6, '2026-08-05T02:12:00Z'),
      authorType: 'system' as const,
      authorId: 'approval',
      body: 'Approval approval-1 for action action-1 was approved.',
      content: [{
        kind: 'text' as const,
        text: 'Approval approval-1 for action action-1 was approved.'
      }]
    }
    expect(campConversationTimeline([])).toEqual([])
    expect(campConversationTimeline([initializationMessage])).toMatchObject([
      { kind: 'camp_message', message: { authorType: 'system' } }
    ])

    expect(projected.map((item) => item.id)).toEqual([
      'before-task',
      `task:${task.taskId}`,
      'after-task'
    ])
    expect(campConversationTimeline([legacyApprovalResolution])).toEqual([])
    expect(projected[1]).toMatchObject({
      kind: 'task_card',
      task: {
        taskId: task.taskId,
        title: '更新后的任务标题',
        status: 'completed',
        assigneeAgentId: 'agent_2'
      }
    })

    const updated = campConversationTimeline([], [], [], [{
      ...task,
      title: '再次更新标题',
      status: 'cancelled',
      completionSummary: null,
      cancelReason: '不再需要',
      assigneeAgentId: null,
    }])
    expect(updated).toHaveLength(1)
    expect(updated[0]).toMatchObject({
      id: `task:${task.taskId}`,
      kind: 'task_card',
      task: {
        title: '再次更新标题',
        status: 'cancelled',
        assigneeAgentId: null
      }
    })
  })

  it('renders a Task card directly from its business projection', () => {
    const task = {
      taskId: 'task-old',
      threadId: 'camp-old',
      title: '较早的任务',
      description: '',
      status: 'pending',
      assigneeAgentId: null,
      blockedReason: null,
      completionSummary: null,
      cancelReason: null,
      createdByType: 'user',
      createdById: 'local_user',
      sourceAgentRunId: null,
      closedByType: null,
      closedById: null,
      closedByAgentRunId: null,
      createdAt: '2026-07-01T00:00:00Z',
      updatedAt: '2026-07-01T00:00:00Z',
      closedAt: null,
      availableActions: ['update']
    } satisfies NonNullable<ThreadSnapshot['tasks']>[number]

    expect(campConversationTimeline([], [], [], [task])).toMatchObject([{
      id: 'task:task-old',
      kind: 'task_card',
      createdAt: task.createdAt
    }])

    const message = (sequence: number, createdAt = task.createdAt): ThreadMessageView => ({
    quotes: [],
      withdrawn: false, canWithdraw: false, version: 1,
      id: `message-${sequence}`, sequence, timelineGlobalSequence: null,
      authorType: 'user', authorId: 'local_user', sourceAgentRunId: null,
      body: 'message', content: [{ kind: 'text', text: 'message' }], attachments: [],
      addressMode: 'default', addressedAgentIds: [], replyToThreadMessageId: null,
      threadTurnId: null, presentation: null, createdAt
    })
    const stop: ThreadSnapshot['turns'][number] = {
      id: 'same-time-stop', triggerType: 'camp_message', triggerId: 'message-1',
      status: 'cancelled', cancelRequestedAt: task.createdAt, aggregateReasonCode: null,
      executionBudget: TEST_EXECUTION_BUDGET, version: 1, createdAt: task.createdAt,
      updatedAt: task.createdAt, endedAt: task.createdAt
    }
    const changes: ThreadSnapshot['agentRunFileChanges'][number] = {
      schemaVersion: 2, agentRunId: 'completed-run', executionEpoch: 1,
      files: [{ evidenceFileId: 'same-time-file', path: 'src/app.ts', changeKind: 'update',
        presentationKind: 'operation_history', operationCount: 1 }],
      fileCount: 1, operationCount: 1, completedAt: task.createdAt
    }
    // Both open messages and retained history pages use business ordering;
    // history publication sequences must not affect the visible order.
    for (const withHistoricalSequences of [false, true]) {
      const messages = [message(2), message(1)].map((entry) => ({
        ...entry, timelineGlobalSequence: withHistoricalSequences ? 100 - entry.sequence : null
      }))
      const tasks = [{ ...task, taskId: 'b' }, { ...task, taskId: 'a' }]
      const expected = ['message-1', 'message-2', 'task:a', 'task:b',
        'stop:same-time-stop', 'run-file-changes:completed-run:1']
      expect(campConversationTimeline(messages, [stop], [], tasks, [changes])
        .map((item) => item.id)).toEqual(expected)
      expect(campConversationTimeline(messages.toReversed(), [stop], [], tasks.toReversed(), [changes])
        .map((item) => item.id)).toEqual(expected)
    }

    const skewedMessages = [
      message(2, '2026-07-01T00:00:00Z'),
      message(1, '2026-07-01T00:02:00Z')
    ]
    const betweenMessages = { ...task, createdAt: '2026-07-01T00:01:00Z' }
    const skewedOrder = ['task:task-old', 'message-1', 'message-2']
    expect(campConversationTimeline(skewedMessages, [], [], [betweenMessages])
      .map((item) => item.id)).toEqual(skewedOrder)
    expect(campConversationTimeline(skewedMessages.toReversed(), [], [], [betweenMessages])
      .map((item) => item.id)).toEqual(skewedOrder)
  })

  it('projects every completed AgentRun file-change Evidence as its own timeline card', () => {
    const changes: ThreadSnapshot['agentRunFileChanges'] = [{
      schemaVersion: 2,
      agentRunId: 'run-a',
      executionEpoch: 1,
      files: [{
        evidenceFileId: 'ef-run-a-0',
        path: 'src/app.ts', changeKind: 'update', presentationKind: 'operation_history',
        operationCount: 1, additions: 4, deletions: 1
      }],
      fileCount: 1,
      operationCount: 1,
      additions: 4,
      deletions: 1,
      completedAt: '2026-08-27T00:00:00Z'
    }, {
      schemaVersion: 2,
      agentRunId: 'run-b',
      executionEpoch: 2,
      files: [{
        evidenceFileId: 'ef-run-b-0',
        path: 'src/styles.css', changeKind: 'update', presentationKind: 'exact_mutations',
        operationCount: 2
      }],
      fileCount: 1,
      operationCount: 2,
      completedAt: '2026-08-27T00:01:00Z'
    }]

    expect(campConversationTimeline([], [], [], [], changes)).toMatchObject([
      { id: 'run-file-changes:run-a:1', kind: 'run_file_changes', changes: { agentRunId: 'run-a' } },
      { id: 'run-file-changes:run-b:2', kind: 'run_file_changes', changes: { agentRunId: 'run-b' } }
    ])
  })

  it('anchors Run artifacts after public output and withholds active images until then', () => {
    const message = (
      id: string,
      sequence: number,
      agentRunId: string,
      authorId: string,
      createdAt: string
    ): ThreadSnapshot['messages'][number] => ({
    quotes: [],
      withdrawn: false, canWithdraw: false, version: 1,
      id,
      sequence,
      timelineGlobalSequence: sequence,
      authorType: 'agent',
      authorId,
      sourceAgentRunId: agentRunId,
      body: id,
      content: [{ kind: 'text', text: id }],
      attachments: [],
      addressMode: 'default',
      addressedAgentIds: [],
      replyToThreadMessageId: null,
      threadTurnId: 'turn-multi-agent',
      presentation: null,
      createdAt
    })
    const changes = (
      agentRunId: string,
      completedAt: string
    ): ThreadSnapshot['agentRunFileChanges'][number] => ({
      schemaVersion: 2,
      agentRunId,
      executionEpoch: 1,
      files: [{
        evidenceFileId: `ef-${agentRunId}-0`,
        path: `${agentRunId}/result.ts`,
        changeKind: 'update',
        presentationKind: 'full_net_diff',
        operationCount: 1,
        additions: 1,
        deletions: 1
      }],
      fileCount: 1,
      operationCount: 1,
      additions: 1,
      deletions: 1,
      completedAt
    })
    const run = (
      status: ThreadSnapshot['agentRuns'][number]['status']
    ): ThreadSnapshot['agentRuns'][number] => ({
      id: 'run-claude',
      threadTurnId: 'turn-multi-agent',
      conversationId: 'conversation-claude',
      agentId: 'agent-claude',
      taskId: null,
      responsibilityKey: 'root',
      responsibilityGeneration: 1,
      purpose: 'generate an image',
      completionRole: 'required',
      status,
      waitReason: null,
      cancelRequestedAt: null,
      cancelReasonCode: null,
      cancelAcknowledgedAt: null,
      terminalResolutionSource: status === 'succeeded' ? 'runtime_terminal' : null,
      terminalReasonCode: null,
      failure: null,
      runtimeModel: null,
      executionEpoch: 1,
      permissionSemantics: 'runtime_managed_v2',
      invocationKind: 'direct',
      triggerDeliveryGeneration: 0,
      a2aParentAgentRunId: null,
      a2aRootAgentRunId: null,
      a2aDepth: 0,
      executionEvidenceCount: 1,
      executionEvidenceChangeSequence: 1,
      hasUnsettledExternalEffects: false,
      workspace: null,
      startingGitObservation: null,
      endingGitObservation: null,
      version: 1,
      createdAt: '2026-08-28T06:49:30.000000Z',
      startedAt: '2026-08-28T06:49:31.000000Z',
      endedAt: status === 'succeeded' ? '2026-08-28T06:49:56.000000Z' : null,
      updatedAt: '2026-08-28T06:49:56.000000Z'
    })

    const projected = campConversationTimeline(
      [
        message('claude-message', 1, 'run-claude', 'agent-claude', '2026-08-28T06:49:36.444822Z'),
        message('claude-followup', 2, 'run-claude', 'agent-claude', '2026-08-28T06:49:38.000000Z'),
        message('kiro-message', 3, 'run-kiro', 'agent-kiro', '2026-08-28T06:49:40.099875Z')
      ],
      [],
      [],
      [],
      [
        changes('run-claude', '2026-08-28T06:49:40.554605Z'),
        changes('run-kiro', '2026-08-28T06:49:40.099875Z')
      ]
    )

    expect(projected.map((item) => item.id)).toEqual([
      'claude-message',
      'claude-followup',
      'run-file-changes:run-claude:1',
      'kiro-message',
      'run-file-changes:run-kiro:1'
    ])
    const images = [{
      agentRunId: 'run-claude', executionEpoch: 1,
      createdAt: '2026-08-28T06:49:55.000000Z',
      images: [{ id: 'runtime-image', displayName: '结果.png', mediaType: 'image/png', byteSize: 32 }]
    }]
    const imageTimeline = campConversationTimeline([
      message('claude-message', 1, 'run-claude', 'agent-claude', '2026-08-28T06:49:36.444822Z'),
      message('kiro-message', 2, 'run-kiro', 'agent-kiro', '2026-08-28T06:49:40.099875Z')
    ], [], [run('running')], [], [changes('run-claude', '2026-08-28T06:49:40.554605Z')], images)
    expect(imageTimeline.map((item) => item.id)).toEqual([
      'claude-message', 'run-file-changes:run-claude:1', 'kiro-message'
    ])
    expect(imageTimeline[0]).toMatchObject({ kind: 'camp_message', runtimeImageGroups: images })
    const imageTimelineWithEpochs = campConversationTimeline([
      message('claude-message', 1, 'run-claude', 'agent-claude', '2026-08-28T06:49:36.444822Z')
    ], [], [run('running')], [], [], [{
      ...images[0], executionEpoch: 2, createdAt: '2026-08-28T06:50:00.000000Z',
      images: [{ ...images[0].images[0], id: 'runtime-image-2' }]
    }, images[0]])
    expect(imageTimelineWithEpochs[0]).toMatchObject({
      kind: 'camp_message',
      runtimeImageGroups: [{ executionEpoch: 1 }, { executionEpoch: 2 }]
    })
    expect(campConversationTimeline([
      message('kiro-message', 1, 'run-kiro', 'agent-kiro', '2026-08-28T06:49:40.099875Z')
    ], [], [run('running')], [], [], images)
      .map((item) => item.id)).toEqual(['kiro-message'])
    expect(campConversationTimeline([{
      ...message('invalid-user-source', 1, 'run-claude', 'local_user', '2026-08-28T06:49:40.099875Z'),
      authorType: 'user'
    }], [], [run('running')], [], [], images)
      .map((item) => item.id)).toEqual(['invalid-user-source'])
    expect(campConversationTimeline([], [], [run('succeeded')], [], [changes('run-claude', '2026-08-28T06:49:40Z')], images))
      .toMatchObject([{ kind: 'run_artifacts', run: { id: 'run-claude', agentId: 'agent-claude' },
        imageGroups: images, fileChanges: [{ agentRunId: 'run-claude' }] }])
  })

  it('localizes file change totals and the current directory in English', async () => {
    const languageApi = languageTestApi
    await changeInterfaceLanguage(languageApi, 'en')
    try {
      const changes = {
        schemaVersion: 2, agentRunId: 'run-localized', executionEpoch: 1,
        files: [], fileCount: 1, operationCount: 1, completedAt: '2026-08-27T00:00:00Z'
      } satisfies AgentRunFileChangesView
      expect(agentRunFileChangesSummaryLabel(changes)).toBe('1 file · 1 change')
      expect(agentRunFileChangesSummaryLabel({ ...changes, fileCount: 4, operationCount: 5 })).toBe('4 files · 5 changes')
      expect(agentRunFileChangesSummaryLabel({ ...changes, additions: 1, deletions: 2 })).toBe('1 file · +1 −2')
      expect(agentRunFilePathParts('README.md').directory).toBe('Current directory')
    } finally {
      await changeInterfaceLanguage(languageApi, 'zh-CN')
    }
  })

  it('renders a three-row Files Changed card with a quiet review entry and mixed totals', () => {
    const changes = {
      schemaVersion: 2,
      agentRunId: 'run-card',
      executionEpoch: 3,
      files: [{
        evidenceFileId: 'ef-card-0',
        path: 'src/app.ts', changeKind: 'update', presentationKind: 'full_net_diff',
        operationCount: 1, additions: 4, deletions: 1
      }, {
        evidenceFileId: 'ef-card-1',
        path: 'styles.css', changeKind: 'update', presentationKind: 'operation_only',
        operationCount: 1
      }, {
        evidenceFileId: 'ef-card-2',
        path: '/xxx/xxx/CONTEXT.md', changeKind: 'update', presentationKind: 'exact_mutations',
        operationCount: 2
      }, {
        evidenceFileId: 'ef-card-3',
        path: '/tmp/outside-fixture.json', changeKind: 'add', presentationKind: 'operation_only',
        operationCount: 1
      }],
      fileCount: 4,
      operationCount: 5,
      completedAt: '2026-08-27T00:00:00Z'
    } satisfies AgentRunFileChangesView

    const markup = renderToStaticMarkup(createElement(AgentRunFileChangesTimelineCard, {
      changes,
      onOpenReview: vi.fn(),
      onOpenCurrent: vi.fn()
    }))

    expect(markup).toContain('Files Changed')
    expect(markup).toContain('4 个文件 · 5 次修改')
    expect(markup).toContain('class="run-file-changes-card-view"')
    expect(markup).toContain('aria-label="查看 src/app.ts 的文件变化"')
    expect(markup).toContain('aria-label="打开当前文件预览：styles.css"')
    expect(markup).toContain('<span class="run-file-change-directory">/xxx/xxx/</span><span class="run-file-change-basename">CONTEXT.md</span>')
    expect(markup).toContain('<span class="run-file-change-directory"></span><span class="run-file-change-basename">styles.css</span>')
    expect(markup).not.toContain('当前目录')
    expect(markup).not.toContain('/tmp/outside-fixture.json')
    expect(markup).toContain('再显示 1 个文件')
    expect(markup).not.toContain('本次运行的文件变化')
  })

  it('renders Qoder totals when path-only operations stay in the operation count', () => {
    const changes = {
      schemaVersion: 2,
      agentRunId: 'run-qoder-totals',
      executionEpoch: 1,
      files: [{
        evidenceFileId: 'ef-qoder-0',
        path: 'src/app.ts', changeKind: 'update', presentationKind: 'full_net_diff',
        operationCount: 2, additions: 1, deletions: 1
      }],
      fileCount: 1,
      operationCount: 2,
      additions: 1,
      deletions: 1,
      completedAt: '2026-08-28T00:00:00Z'
    } satisfies AgentRunFileChangesView

    const markup = renderToStaticMarkup(createElement(AgentRunFileChangesTimelineCard, {
      changes,
      onOpenReview: vi.fn(),
      onOpenCurrent: vi.fn()
    }))

    expect(markup).toContain('1 个文件 · +1 −1')
    expect(markup).toContain('class="addition">+1</i>')
    expect(markup).toContain('class="deletion">−1</i>')
    expect(markup).not.toContain('2 次修改')
  })

  it('renders file changes in evidence order with reliable coordinates and a single open-current action', () => {
    const changes = {
      schemaVersion: 2,
      agentRunId: 'run-review',
      executionEpoch: 4,
      files: [{
        evidenceFileId: 'ef-review-0',
        path: 'src/full.ts', changeKind: 'update', presentationKind: 'full_net_diff',
        operationCount: 1, additions: 1, deletions: 1
      }, {
        evidenceFileId: 'ef-review-1',
        path: 'src/exact.ts', changeKind: 'update', presentationKind: 'exact_mutations',
        operationCount: 1
      }, {
        evidenceFileId: 'ef-review-2',
        path: '/tmp/history.ts', changeKind: 'update', presentationKind: 'operation_history',
        operationCount: 3
      }, {
        evidenceFileId: 'ef-review-3',
        path: 'src/path-only.ts', changeKind: 'update', presentationKind: 'operation_only',
        operationCount: 1
      }, {
        evidenceFileId: 'ef-review-4',
        path: 'src/patch.ts', changeKind: 'update', presentationKind: 'reported_mutations',
        operationCount: 1, additions: 1, deletions: 1
      }],
      fileCount: 5,
      operationCount: 7,
      completedAt: '2026-08-27T00:00:00Z'
    } satisfies AgentRunFileChangesView
    const detail = {
      schemaVersion: 2,
      card: changes,
      files: [{
        ...changes.files[0],
        blocks: [{
          sequence: 1,
          semantics: 'full_net_diff',
          changeKind: 'update',
          additions: 1,
          deletions: 1,
          diff: '@@ -10,1 +10,1 @@\n-const oldValue = 1\n+const newValue = 2'
        }]
      }, {
        ...changes.files[1],
        blocks: [{
          sequence: 2,
          semantics: 'exact_mutation',
          changeKind: 'update',
          diff: '-const enabled = false\n+const enabled = true'
        }]
      }, {
        ...changes.files[2],
        blocks: [{
          sequence: 3,
          semantics: 'operation_only',
          changeKind: 'update'
        }, {
          sequence: 5,
          semantics: 'reported_mutation',
          changeKind: 'update',
          diff: '-before\n+after'
        }, {
          sequence: 4,
          semantics: 'exact_mutation',
          changeKind: 'update',
          diff: '-old\n+new'
        }]
      }, {
        ...changes.files[3],
        blocks: [{
          sequence: 6,
          semantics: 'operation_only',
          changeKind: 'update'
        }]
      }, {
        ...changes.files[4],
        blocks: [{ sequence: 7, semantics: 'reported_mutation', changeKind: 'update', diff: '-before\n+after' }]
      }]
    } satisfies AgentRunFileChangesDetailView
    const renderReview = (
      selectedPath: string,
      overrides: Partial<ComponentProps<typeof AgentRunFileChangesReviewSurface>> = {}
    ) => renderToStaticMarkup(createElement(
      AgentRunFileChangesReviewSurface,
      {
        changes,
        detail,
        detailStatus: 'ready',
        selectedEvidenceFileId: changes.files.find((file) => file.path === selectedPath)?.evidenceFileId ?? null,
        onSelectEvidenceFileId: vi.fn(),
        onOpenCurrent: vi.fn(),
        openCurrentStatus: 'idle',
        openCurrentError: null,
        onRetry: vi.fn(),
        ...overrides
      }
    ))

    const [fullMarkup, exactMarkup, historyMarkup, operationOnlyMarkup, patchMarkup] =
      changes.files.map((file) => renderReview(file.path))
    for (const markup of [fullMarkup, exactMarkup, historyMarkup, operationOnlyMarkup, patchMarkup]) {
      expect(markup).not.toMatch(/完整差异|片段差异|补丁片段|操作记录|仅文件操作|完整文件差异|精确替换|修改 \d/)
      expect(markup.match(/class="agent-run-file-review-open-current"/g)).toHaveLength(1)
    }
    expect(fullMarkup).toContain('@@ -10,1 +10,1 @@')
    expect(fullMarkup).toContain('>10<')
    expect(exactMarkup).toContain('data-file-find-id="ef-review-1:0:1">const enabled = true')
    expect(patchMarkup).toContain('data-file-find-id="ef-review-4:0:1">after')
    for (const markup of [exactMarkup, patchMarkup, historyMarkup]) {
      expect(markup).not.toContain('is-hunk')
      expect(markup).not.toContain('>10<')
      expect(markup).not.toMatch(/<section class="agent-run-file-review-block[^"]*"><header>/)
    }

    expect(historyMarkup).toContain('3 次修改')
    expect(historyMarkup.match(/class="agent-run-file-review-block is-exact-mutation"/g)).toHaveLength(2)
    expect(Array.from(historyMarkup.matchAll(/data-file-find-id="ef-review-2:([^"]+)">([^<]*)/g), match => match.slice(1)))
      .toEqual([['0:0', 'old'], ['0:1', 'new'], ['1:0', 'before'], ['1:1', 'after']])

    const noBlocksMarkup = renderReview('src/full.ts', { detail: { ...detail, files: [{ ...detail.files[0], blocks: [] }] } })
    for (const markup of [operationOnlyMarkup, noBlocksMarkup]) {
      expect(markup).toContain('role="group" aria-label="没有可审查的差异内容"')
      expect(markup).not.toContain('class="agent-run-file-review-diff-code"')
      const emptyMarkup = markup.slice(markup.indexOf('<div class="agent-run-file-review-empty"'))
      expect(emptyMarkup.replace(/<[^>]+>/g, '')).toBe('打开当前文件')
      expect(markup.slice(0, markup.indexOf('</header>'))).not.toContain('agent-run-file-review-open-current')
    }
    for (const detailStatus of ['loading', 'error'] as const) {
      const markup = renderReview('src/path-only.ts', { detailStatus })
      expect(markup).toContain(detailStatus === 'loading' ? '正在读取文件变化' : '文件变化暂时无法读取')
      expect(markup).not.toContain('class="agent-run-file-review-empty"')
      expect(markup.slice(0, markup.indexOf('</header>'))).toContain('agent-run-file-review-open-current')
    }
  })

  it('keeps ordinary directories quiet and presents Git detection metadata and warnings', () => {
    const inspection = (
      state: 'not_git' | 'git_valid' | 'git_invalid',
      headCommit: string | null = null,
      branch: string | null = null
    ) => ({
      name: 'workspace',
      projectPath: '/workspace',
      gitObservation: {
        state,
        repositoryRoot: state === 'git_valid' ? '/workspace' : null,
        gitCommonDir: state === 'git_valid' ? '/workspace/.git' : null,
        objectFormat: state === 'git_valid' ? 'sha1' as const : null,
        headCommit,
        branch,
        dirty: state === 'git_valid' ? false : null,
        observedAt: '2026-07-30T00:00:00Z'
      }
    })

    expect(workspaceGitPresentation(null)).toEqual({ kind: 'none' })
    expect(workspaceGitPresentation(inspection('not_git'))).toEqual({ kind: 'none' })
    expect(workspaceGitPresentation(inspection('git_valid')))
      .toEqual({ kind: 'metadata', label: 'Git · 尚无提交' })
    expect(workspaceGitPresentation(inspection(
      'git_valid',
      '1111111111111111111111111111111111111111',
      'feature/git-label'
    ))).toEqual({ kind: 'metadata', label: 'Git · feature/git-label' })
    expect(workspaceGitPresentation(inspection(
      'git_valid',
      '1111111111111111111111111111111111111111'
    ))).toEqual({ kind: 'metadata', label: 'Git · detached' })
    expect(workspaceGitPresentation(inspection('git_invalid'))).toEqual({
      kind: 'warning',
      label: 'Git 状态异常',
      detail: '无法读取当前 Git 状态。目录仍可使用；执行前会重新检查 Git 状态。'
    })
    expect(workspaceGitPresentation({ name: 'workspace', projectPath: '/workspace' }, 'loading'))
      .toEqual({ kind: 'loading', label: '检测 Git…' })
    expect(workspaceGitPresentation({ name: 'workspace', projectPath: '/workspace' }, 'failed'))
      .toEqual({
        kind: 'warning',
        label: 'Git 检测失败',
        detail: '未能完成 Git 检测。目录仍可使用；执行前会重新检查 Git 状态。'
      })
  })

  it('loads Runtime health only for member and Runtime settings views', () => {
    expect(shouldLoadRuntimeHealth('compose', 'skills', false, false)).toBe(false)
    expect(shouldLoadRuntimeHealth('camp', 'skills', false, false)).toBe(false)
    expect(shouldLoadRuntimeHealth('settings', 'skills', false, false)).toBe(false)
    expect(shouldLoadRuntimeHealth('members', 'skills', false, false)).toBe(true)
    expect(shouldLoadRuntimeHealth('settings', 'runtime', false, false)).toBe(true)
    expect(shouldLoadRuntimeHealth('settings', 'diagnostics', false, false)).toBe(false)
    expect(shouldLoadRuntimeHealth('members', 'skills', true, false)).toBe(false)
    expect(shouldLoadRuntimeHealth('members', 'skills', false, true)).toBe(false)
  })

  it('merges an anchored notification Run only into its own Thread', () => {
    const recentRun = { id: 'run-recent' } as AgentRunView
    const historicalRun = { id: 'run-notification-source' } as AgentRunView
    const runSnapshot = { agentRuns: [recentRun] } as ThreadSnapshot
    expect(campSnapshotWithCurrentAnchor(runSnapshot, 'camp-1', {
      threadId: 'camp-other',
      agentRuns: [historicalRun]
    })).toBe(runSnapshot)
    expect(campSnapshotWithCurrentAnchor(runSnapshot, 'camp-1', {
      threadId: 'camp-1',
      agentRuns: [historicalRun]
    }).agentRuns.map(({ id }) => id)).toEqual([
      'run-recent',
      'run-notification-source'
    ])
  })

  it('looks up the exact Mission or Task from a notification without reading a Thread snapshot', async () => {
    const request = vi.fn()
    const client = { request } as Pick<RovaiApi, 'request'>
    for (const kind of ['mission', 'task'] as const) {
      const source = { kind, id: 'subject' }
      const key = kind === 'mission' ? 'missionId' : 'taskId'
      const record = { [key]: source.id, threadId: 'thread' }
      request.mockResolvedValueOnce(record)
      await expect(resolveNotificationSubject(client, 'thread', source)).resolves.toBe(record)
      expect(request).toHaveBeenLastCalledWith(kind === 'mission' ? 'missions.get' : 'tasks.get',
        kind === 'mission' ? { missionId: source.id } : { threadId: 'thread', taskId: source.id })
      for (const other of [null, { ...record, threadId: 'other' }, { ...record, [key]: 'other' }]) {
        request.mockResolvedValueOnce(other)
        await expect(resolveNotificationSubject(client, 'thread', source)).resolves.toBeNull()
      }
      request.mockRejectedValueOnce(new Error('unavailable'))
      await expect(resolveNotificationSubject(client, 'thread', source)).resolves.toBeNull()
    }
    expect(request.mock.calls.some(([method]) => method === 'threads.snapshot')).toBe(false)
  })

  it('resolves an uncached notification Run from the current Core snapshot and preserves exact identity checks', async () => {
    const run = { id: 'run-notification-source' } as AgentRunView
    const schemaVersion: ThreadSnapshot['schemaVersion'] = 36
    const snapshot = {
      schemaVersion,
      thread: { id: 'thread-source' },
      agentRuns: [run]
    } as unknown as ThreadSnapshot
    const request = vi.fn().mockResolvedValue(snapshot)
    const client = { request } as Pick<RovaiApi, 'request'>

    await expect(resolveNotificationAgentRun(client, 'thread-source', run.id, null)).resolves.toBe(run)
    expect(request).toHaveBeenCalledWith('threads.snapshot', { threadId: 'thread-source' })

    request.mockClear()
    await expect(resolveNotificationAgentRun(client, 'thread-source', run.id, snapshot)).resolves.toBe(run)
    expect(request).not.toHaveBeenCalled()
    await expect(resolveNotificationAgentRun(client, 'thread-source', run.id, {
      ...snapshot, agentRuns: []
    })).resolves.toBe(run)
    await expect(resolveNotificationAgentRun(client, 'thread-source', run.id, {
      ...snapshot, thread: { ...snapshot.thread, id: 'other-thread' }
    })).resolves.toBe(run)
    expect(request).toHaveBeenCalledTimes(2)

    request.mockResolvedValue({ ...snapshot, agentRuns: [] })
    await expect(resolveNotificationAgentRun(client, 'thread-source', run.id, null)).resolves.toBeNull()
    for (const incompatible of [
      { ...snapshot, schemaVersion: 34 },
      { ...snapshot, schemaVersion: 35 },
      { ...snapshot, thread: { ...snapshot.thread, id: 'other-thread' } }
    ]) {
      request.mockResolvedValue(incompatible)
      await expect(resolveNotificationAgentRun(client, 'thread-source', run.id, null))
        .rejects.toThrow('执行定位合同不兼容。')
    }
    request.mockRejectedValue(new Error('snapshot unavailable'))
    await expect(resolveNotificationAgentRun(client, 'thread-source', run.id, null))
      .rejects.toThrow('snapshot unavailable')
  })

  it('requires a message rectangle to intersect the timeline viewport before auto-read', () => {
    const viewport = { top: 100, right: 500, bottom: 500, left: 100 }
    expect(rectanglesIntersect(
      { top: 450, right: 300, bottom: 550, left: 200 },
      viewport
    )).toBe(true)
    expect(rectanglesIntersect(
      { top: 500, right: 300, bottom: 550, left: 200 },
      viewport
    )).toBe(false)
    expect(rectanglesIntersect(
      { top: 0, right: 300, bottom: 100, left: 200 },
      viewport
    )).toBe(false)
    expect(rectanglesIntersect(
      { top: 200, right: 100, bottom: 300, left: 0 },
      viewport
    )).toBe(false)
  })

  it('binds presentation completion to the exact typed notification target', () => {
    const messageAction = {
      kind: 'open_camp_message',
      messageId: 'message-1',
      threadTurnId: 'turn-1',
      approvalId: null
    } as NotificationActionView
    expect(notificationFocusMatchesAction({
      requestId: 1,
      kind: 'camp_message',
      threadTurnId: 'turn-1',
      messageId: 'message-1'
    }, messageAction)).toBe(true)
    expect(notificationFocusMatchesAction({
      requestId: 2,
      kind: 'camp_message',
      threadTurnId: 'turn-1',
      messageId: 'message-stale'
    }, messageAction)).toBe(false)
    expect(notificationFocusMatchesAction({
      requestId: 3,
      kind: 'camp_turn',
      threadTurnId: 'turn-1'
    }, { ...messageAction, kind: 'open_camp_turn', messageId: null })).toBe(true)
    const agentRunAction = {
      ...messageAction,
      kind: 'open_agent_run',
      messageId: null,
      threadTurnId: null,
      agentRunId: 'run-1'
    } as NotificationActionView
    expect(notificationFocusMatchesAction({
      requestId: 4,
      kind: 'agent_run',
      threadTurnId: null,
      agentRunId: 'run-1'
    }, agentRunAction)).toBe(true)
    expect(notificationFocusMatchesAction({
      requestId: 5,
      kind: 'agent_run',
      threadTurnId: null,
      agentRunId: 'run-stale'
    }, agentRunAction)).toBe(false)
    expect(notificationFocusMatchesAction({
      requestId: 6,
      kind: 'approval',
      threadTurnId: null,
      approvalId: 'approval-1'
    }, { ...messageAction, kind: 'open_approval', messageId: null, approvalId: 'approval-1' })).toBe(true)
    const privateAction = { ...messageAction, kind: 'open_single_chat', approvalId: null,
      singleChat: { conversationId: 'private-original', agentId: 'agent-1', agentDisplayName: '洛克', agentRunId: 'private-run' }
    } as NotificationActionView
    for (const [conversationId, agentRunId, expected] of [
      ['private-original', 'private-run', true], ['private-successor', 'private-run', false],
      ['private-original', 'another-run', false]
    ] as const) {
      expect(notificationFocusMatchesAction({ requestId: 7, kind: 'single_chat', threadTurnId: 'turn-1',
        conversationId, agentRunId }, privateAction)).toBe(expected)
    }
  })

  it('projects a user message into the conversation before Core acknowledgement', () => {
    const optimistic = optimisticThreadMessage(
      null,
      'command-optimistic',
      {
    quotes: [],
        threadId: 'camp-optimistic',
        body: '立即显示这条消息',
        content: { version: 2, segments: [
          { kind: 'text', text: '立即显示这条消息 ' },
          { kind: 'atom', atom: { type: 'member', agentId: 'agent_2' } },
          { kind: 'atom', atom: { type: 'member', agentId: 'agent_2' } }
        ] },
        revision: 3,
        attachments: [{
          id: 'attachment-1',
          displayName: '说明.txt',
          kind: 'file',
          fileCount: 1,
          mediaType: 'text/plain',
          byteSize: 12,
          previewKind: 'none',
          availability: 'available'
        }],
        continuationIntent: null,
        replyIntent: {
          replyToThreadMessageId: 'message-parent',
          targetState: 'available',
          author: {
            authorType: 'agent',
            authorId: 'agent_2',
            displayName: '芝士',
            recipientAvailability: 'available'
          },
          excerpt: '原消息',
          recipientSelectionRequired: false
        },
        updatedAt: '2026-07-30T09:59:00Z',
        expiresAt: '2026-08-06T09:59:00Z'
      },
      '2026-07-30T10:00:00Z'
    )

    expect(optimistic).toMatchObject({
      id: 'optimistic:command-optimistic',
      sequence: 1,
      authorType: 'user',
      authorId: 'local_user',
      body: '立即显示这条消息',
      addressMode: 'explicit',
      addressedAgentIds: ['agent_2'],
      replyToThreadMessageId: 'message-parent',
      attachments: [{
        id: 'attachment-1',
        displayName: '说明.txt'
      }],
      timelineGlobalSequence: null
    })
    expect(campConversationTimeline([optimistic]).map((item) => item.id)).toEqual([
      'optimistic:command-optimistic'
    ])
  })

  it('submits the current Renderer input without a persistent Core Draft identity', () => {
    const params = campMessageSendParams('command-1', 'camp-1', {
    quotes: [],
      threadId: 'camp-1',
      body: '请 @沐瓦 检查',
      content: {
        version: 2,
        segments: [{ kind: 'atom', atom: { type: 'member', agentId: 'agent_2' } }]
      },
      revision: 7,
      attachments: [],
      replyIntent: null,
      continuationIntent: null,
      updatedAt: '2026-08-03T00:00:00Z',
      expiresAt: '2026-08-10T00:00:00Z'
    })

    expect(params).toEqual({
      commandId: 'command-1',
      threadId: 'camp-1',
      content: {
        version: 2,
        segments: [{ kind: 'atom', atom: { type: 'member', agentId: 'agent_2' } }]
      },
      sourceAttachments: [],
      quotes: [],
      replyToThreadMessageId: null,
      execution: {
        taskId: null,
        purpose: '请 @沐瓦 检查',
        completionRole: 'required'
      }
    })
    expect(params).not.toHaveProperty('draftRevision')
    expect(params).not.toHaveProperty('body')
    expect(params).not.toHaveProperty('address')
    expect(params).not.toHaveProperty('agentIds')
    expect(params).not.toHaveProperty('preparedAttachmentIds')
    expect(params.execution).not.toHaveProperty('expectedOutput')
  })

  it('uses the current edit before flush and the saved note afterwards', () => {
    const plain = { version: 1, quoteId: 'first', text: '原文', format: 'plain_text', capturedAt: '2026-12-16T00:00:00Z' } as const
    const noted = { ...plain, quoteId: 'second', version: 2, userNote: '请说明依据' } as const
    const draft = { body: '', attachments: [], quotes: [plain] }
    const saved = { ...draft, quotes: [plain, noted] }

    expect(composerHasSendablePayload(draft)).toBe(false)
    expect(composerHasSendablePayload({ ...draft, body: '请核对' })).toBe(true)
    expect(composerHasSendablePayload(draft, { hasContent: false, hasNote: true })).toBe(true)
    expect(composerHasSendablePayload(saved)).toBe(true)
    expect(composerHasSendablePayload(saved, { hasContent: false, hasNote: false })).toBe(false)
    expect(composerHasSendablePayload({ ...draft, quotes: [{ ...noted, userNote: '　 ' }] })).toBe(false)
  })

  it('requires sendable content and a recipient and blocks unfinished attachments', () => {
    const baseGate = {
      hasAvailableRecipient: true,
      hasUnavailableMention: false,
      replyRepairRequired: false,
      continuationRepairRequired: false,
      busy: false,
      composerSubmitting: false,
      routingMutating: false,
      composerDraftAvailable: true,
      preparingAttachmentCount: 0,
      failedAttachmentCount: 0
    }

    const empty = { body: '   ', attachments: [], quotes: [] }
    expect(composerSendIsDisabled({
      ...baseGate, hasSendablePayload: true, hasAvailableRecipient: false
    })).toBe(true)
    expect(composerSendIsDisabled({
      ...baseGate,
      hasSendablePayload: composerHasSendablePayload({ ...empty, body: '请核对' })
    })).toBe(false)
    expect(composerSendIsDisabled({
      ...baseGate,
      hasSendablePayload: composerHasSendablePayload(empty)
    })).toBe(true)
    expect(composerSendIsDisabled({
      ...baseGate,
      hasSendablePayload: true,
      preparingAttachmentCount: 1
    })).toBe(true)
    expect(composerSendIsDisabled({
      ...baseGate,
      hasSendablePayload: true,
      failedAttachmentCount: 1
    })).toBe(true)
  })

  it('guards every transition away from a mounted Thread surface', () => {
    expect(activeThreadSurfaceNeedsLeaveGuard('camp', 'camp-a')).toBe(true)
    expect(activeThreadSurfaceNeedsLeaveGuard('compose', 'camp-a')).toBe(false)
    expect(activeThreadSurfaceNeedsLeaveGuard('members', 'camp-a')).toBe(false)
    expect(activeThreadSurfaceNeedsLeaveGuard('camp', null)).toBe(false)
  })

  it('prepares only the matching mounted Thread before App quit', async () => {
    const complete = vi.fn()
    const guard = vi.fn(async () => ({ complete }))
    const registration = { threadId: 'camp-a', guard }

    await prepareActiveThreadForAppQuit('camp', 'camp-a', registration)

    expect(guard).toHaveBeenCalledOnce()
    expect(complete).toHaveBeenCalledOnce()
    expect(complete).toHaveBeenCalledWith(true)

    await prepareActiveThreadForAppQuit('compose', 'camp-a', registration)
    await prepareActiveThreadForAppQuit('camp', 'camp-b', registration)
    await prepareActiveThreadForAppQuit('camp', null, registration)
    expect(guard).toHaveBeenCalledOnce()
  })

  it('propagates App quit Draft preparation failures without completing a leave', async () => {
    const failure = new Error('draft save failed')
    const guard = vi.fn(async () => {
      throw failure
    })

    await expect(prepareActiveThreadForAppQuit('camp', 'camp-a', {
      threadId: 'camp-a',
      guard
    })).rejects.toBe(failure)
    expect(guard).toHaveBeenCalledOnce()
  })

  it('waits for Automation save before leaving and stays when saving fails', async () => {
    const events: string[] = []
    const saved = await runAutomationLeaveTransition(
      'automations',
      async () => {
        events.push('save:start')
        await Promise.resolve()
        events.push('save:end')
        return true
      },
      () => { events.push('transition') }
    )

    expect(saved).toBe(true)
    expect(events).toEqual(['save:start', 'save:end', 'transition'])

    const transition = vi.fn()
    const stayed = await runAutomationLeaveTransition(
      'automations',
      async () => false,
      transition
    )
    expect(stayed).toBe(false)
    expect(transition).not.toHaveBeenCalled()
  })

  it('guards Automation changes during App quit', async () => {
    const guard = vi.fn(async () => true)
    await prepareActiveAutomationForAppQuit('automations', guard)
    expect(guard).toHaveBeenCalledOnce()

    await prepareActiveAutomationForAppQuit('memory', guard)
    expect(guard).toHaveBeenCalledOnce()

    await expect(prepareActiveAutomationForAppQuit(
      'automations',
      async () => false
    )).rejects.toThrow('定时任务修改尚未保存')
  })

  it('keeps attachment-only message bytes empty while supplying a non-empty execution purpose', () => {
    const draft: ThreadComposerDraftView = {
      quotes: [],
      threadId: 'camp-attachment-only',
      body: '',
      content: { version: 2, segments: [] },
      revision: 4,
      attachments: [{
        id: 'attachment-only',
        sourcePath: '/tmp/说明.txt',
        displayName: '说明.txt',
        kind: 'file',
        fileCount: 1,
        mediaType: 'text/plain',
        byteSize: 12,
        previewKind: 'none',
        availability: 'available',
        pastedTextPreview: '正文开头'
      }],
      replyIntent: null,
      continuationIntent: null,
      updatedAt: '2026-08-20T00:00:00Z',
      expiresAt: '2026-08-27T00:00:00Z'
    }

    expect(composerHasSendablePayload(draft)).toBe(true)
    expect(composerHasSendablePayload({
      ...draft,
      quotes: [{ version: 1, quoteId: 'q', text: '原文', format: 'plain_text', capturedAt: draft.updatedAt! }]
    })).toBe(false)
    expect(campMessageExecutionPurpose(draft)).toBe('Thread attachment-only message')
    expect(campMessageSendParams('command-attachment-only', draft.threadId, draft)).toEqual({
      commandId: 'command-attachment-only',
      threadId: draft.threadId,
      content: { version: 2, segments: [] },
      sourceAttachments: [{
        id: 'attachment-only',
        sourcePath: '/tmp/说明.txt',
        displayName: '说明.txt',
        kind: 'file',
        mediaType: 'text/plain',
        observedByteSize: 12,
        pastedTextPreview: '正文开头'
      }],
      quotes: [],
      replyToThreadMessageId: null,
      execution: {
        taskId: null,
        purpose: 'Thread attachment-only message',
        completionRole: 'required'
      }
    })
    expect(optimisticThreadMessage(null, 'command-attachment-only', draft)).toMatchObject({
      body: '',
      content: [],
      attachments: [{ id: 'attachment-only', pastedTextPreview: '正文开头' }]
    })
  })

  it('limits stopping to a pending command on an active Turn', () => {
    const running = {
      turns: [{
        id: 'turn-running',
        triggerType: 'camp_message' as const,
        triggerId: 'message-1',
        status: 'running' as const,
        cancelRequestedAt: null,
        aggregateReasonCode: null,
        executionBudget: TEST_EXECUTION_BUDGET,
        version: 1,
        createdAt: '2026-07-30T10:00:00Z',
        updatedAt: '2026-07-30T10:00:00Z',
        endedAt: null
      }]
    }
    const cancellationSnapshot = {
      turns: [{
        id: 'turn-running',
        status: 'running' as const
      }, {
        id: 'turn-waiting-for-retry',
        status: 'waiting' as const
      }],
      agentRuns: [{
        threadTurnId: 'turn-running',
        status: 'running' as const
      }, {
        threadTurnId: 'turn-waiting-for-retry',
        status: 'failed' as const
      }]
    }
    expect(cancellableTurnIds(cancellationSnapshot)).toEqual(['turn-running'])
    expect(cancellableTurnIds(cancellationSnapshot, 'camp_cleanup')).toEqual([
      'turn-running',
      'turn-waiting-for-retry'
    ])

    const cancelling = new Set(['turn-running'])
    expect(reconcileCancellingTurnIds(cancelling, running)).toBe(cancelling)
    expect([...effectiveCancellingTurnIds(new Set(), {
      turns: running.turns.map((turn) => ({
        ...turn,
        cancelRequestedAt: '2026-07-30T10:00:01Z'
      }))
    })]).toEqual([])
    expect([...effectiveCancellingTurnIds(
      new Set(['turn-running', 'turn-from-another-camp']),
      running
    )]).toEqual(['turn-running'])

    const cancelled = {
      turns: running.turns.map((turn) => ({
        ...turn,
        status: 'cancelled' as const,
        cancelRequestedAt: '2026-07-30T10:00:01Z',
        endedAt: '2026-07-30T10:00:02Z'
      }))
    }
    expect([...reconcileCancellingTurnIds(cancelling, cancelled)]).toEqual([])
  })

  it('projects Run-local cancellation from local latency into authoritative state', () => {
    const activeRun = {
      id: 'run-local-stop',
      status: 'running' as const,
      cancelRequestedAt: null,
      hasUnsettledExternalEffects: true
    }
    const local = new Set([activeRun.id, 'run-from-another-camp'])
    expect([...effectiveCancellingRunIds(local, { agentRuns: [activeRun] })])
      .toEqual([activeRun.id])
    expect(reconcileRunCancellationIds(local, { agentRuns: [activeRun] }))
      .toEqual(new Set([activeRun.id]))

    const requested = {
      ...activeRun,
      cancelRequestedAt: '2026-08-19T01:00:00Z'
    }
    expect([...effectiveCancellingRunIds(new Set(), { agentRuns: [requested] })])
      .toEqual([])
    expect([...reconcileRunCancellationIds(local, { agentRuns: [requested] })])
      .toEqual([])
    expect([...reconcileRunCancellationIds(local, {
      agentRuns: [{ ...requested, status: 'cancelled' as const }]
    })]).toEqual([])

    const snapshot = { agentRuns: [activeRun, { ...activeRun, id: 'unrelated' }],
      turns: [{ id: 'turn', status: 'running' }] } as ThreadSnapshot
    const result: StoredCommandResult = { commandId: 'stop', commandType: 'agent_run.cancel',
      recordedAt: '2026-09-01T00:00:00Z',
      resultEntity: null, status: 'applied', code: 'agent_run.cancelled',
      payload: { agentRunId: activeRun.id, status: 'cancelled', threadTurnId: 'turn', threadTurnStatus: 'running' }
    }
    const settled = applyCancellationResult(snapshot, result)
    expect(settled.agentRuns[0].status).toBe('cancelled')
    expect(settled.agentRuns[0].hasUnsettledExternalEffects).toBe(false)
    expect(settled.agentRuns[1]).toBe(snapshot.agentRuns[1])
    expect(settled.turns[0].status).toBe('running')
    expect([...effectiveCancellingRunIds(local, settled)]).toEqual([])
    expect(applyCancellationResult(snapshot, { ...result, status: 'rejected' })).toBe(snapshot)
    const stoppedTurn = applyCancellationResult(snapshot, { ...result, payload: {
      threadTurnId: 'turn', threadTurnStatus: 'cancelled', runs: [
        { agentRunId: activeRun.id, terminalStatus: 'cancelled', terminalCode: 'agent_run.cancelled' },
        { agentRunId: 'unrelated', terminalStatus: 'failed', terminalCode: 'agent_run.accepted_input_outcome_unknown' }
      ]
    } })
    expect(stoppedTurn.agentRuns.map((run) => run.status)).toEqual(['cancelled', 'failed'])
    expect(stoppedTurn.agentRuns.map((run) => run.hasUnsettledExternalEffects)).toEqual([false, true])
    expect(stoppedTurn.turns[0].status).toBe('cancelled')

    const alreadyTerminal = applyCancellationResult(snapshot, {
      ...result,
      code: 'agent_run.already_terminal'
    })
    expect(alreadyTerminal.agentRuns[0].hasUnsettledExternalEffects).toBe(true)
  })

  it('admits Run Stop only for an active non-blocked Run outside Turn cancellation', () => {
    const run = {
      threadTurnId: 'turn',
      status: 'waiting' as const,
      waitReason: 'runtime_delivery',
      cancelRequestedAt: null
    }
    const turn = { cancelRequestedAt: null }
    expect(canStopAgentRun(run, turn)).toBe(true)
    expect(canStopAgentRun({ ...run, waitReason: 'recovery_blocked' }, turn)).toBe(false)
    expect(canStopAgentRun({ ...run, waitReason: 'network_recovery_blocked' }, turn)).toBe(true)
    expect(canStopAgentRun({ ...run, cancelRequestedAt: '2026-08-19T01:00:00Z' }, turn))
      .toBe(false)
    expect(canStopAgentRun(run, { cancelRequestedAt: '2026-08-19T01:00:00Z' }))
      .toBe(false)
    expect(canStopAgentRun({ ...run, status: 'cancelled' }, turn)).toBe(false)
    expect(canStopAgentRun(run, null)).toBe(false)
    const batchRun = { ...run, threadTurnId: null }
    expect(canStopAgentRun(batchRun, null)).toBe(true)
    expect(agentRunStopViewState(batchRun, null, {
      cancelling: false,
      confirming: false,
      turnCancelling: false
    })).toBe('available')

    expect(agentRunStopViewState(run, turn, {
      cancelling: false,
      confirming: false,
      turnCancelling: false
    })).toBe('available')
    expect(agentRunStopViewState(run, turn, {
      cancelling: true,
      confirming: false,
      turnCancelling: false
    })).toBe('stopping')
    expect(agentRunStopViewState(run, turn, {
      cancelling: false,
      confirming: true,
      turnCancelling: false
    })).toBe('confirming')
    expect(agentRunStopViewState({ ...run, status: 'cancelled' }, turn, {
      cancelling: false,
      confirming: false,
      turnCancelling: false
    })).toBe('stopped')
    expect(agentRunStopViewState({ ...run, status: 'failed', cancelRequestedAt: '2026-09-01T00:00:00Z' }, turn, {
      cancelling: true, confirming: true, turnCancelling: true
    })).toBe('hidden')
    expect(agentRunStopViewState({ ...run, waitReason: 'recovery_blocked' }, turn, {
      cancelling: false,
      confirming: false,
      turnCancelling: false
    })).toBe('hidden')

  })

  it('projects one terminal Stop outcome at the authoritative cancellation boundary', () => {
    const userMessage: ThreadMessageView = {
    quotes: [],
      withdrawn: false, canWithdraw: false, version: 1,
      id: 'message-stop',
      sequence: 1,
      timelineGlobalSequence: 10,
      authorType: 'user' as const,
      authorId: 'local_user',
      sourceAgentRunId: null,
      body: '停止这个执行',
      content: [{ kind: 'text', text: '停止这个执行' }],
      attachments: [],
      addressMode: 'default' as const,
      addressedAgentIds: ['agent-1'],
      replyToThreadMessageId: null,
      threadTurnId: 'turn-stop',
      presentation: null,
      createdAt: '2026-07-31T10:00:00Z'
    }
    const turn = {
      id: 'turn-stop',
      triggerType: 'camp_message' as const,
      triggerId: userMessage.id,
      status: 'cancelled' as const,
      cancelRequestedAt: '2026-07-31T10:02:18Z',
      aggregateReasonCode: null,
      executionBudget: TEST_EXECUTION_BUDGET,
      version: 3,
      createdAt: '2026-07-31T10:00:00Z',
      updatedAt: '2026-07-31T10:02:19Z',
      endedAt: '2026-07-31T10:02:19Z'
    }
    const agentRuns = [{
      threadTurnId: turn.id,
      status: 'cancelled',
      hasUnsettledExternalEffects: false
    }] as ThreadSnapshot['agentRuns']

    expect(formatStopElapsed(turn.createdAt, turn.cancelRequestedAt)).toBe('2分18秒')
    expect(formatStopElapsed('invalid', 'invalid')).toBe('0 秒')

    const projected = campConversationTimeline(
      [userMessage],
      [turn],
      agentRuns
    )
    expect(projected.map((item) => item.kind)).toEqual(['camp_message', 'stop_event'])
    expect(projected[1]).toMatchObject({
      id: 'stop:turn-stop',
      elapsedLabel: '2分18秒',
      hasUnsettledExternalEffects: false
    })

    expect(campConversationTimeline(
      [userMessage],
      [{ ...turn, status: 'waiting' as const, endedAt: null }],
      agentRuns
    ).map((item) => item.kind)).toEqual(['camp_message'])
  })

  it('keeps execution first, exposes the active detail, and only marks actual execution as loading', () => {
    const entries = (showExecution: boolean, runningCount: number): string => renderToStaticMarkup(createElement(ThreadDetailEntries, {
      activeTab: 'tasks', visible: true, panelId: 'camp-details', showExecution,
      runningMembers: Array.from({ length: runningCount }, (_, index) => ({
        agentId: `agent-${index}`, displayName: `队员 ${index + 1}`, avatarRef: null
      })), executionCount: 2, taskCount: 4, memberCount: 3, onSelect: () => undefined
    }))
    const running = entries(true, 2)
    expect(running.indexOf('data-detail="execution"')).toBeLessThan(running.indexOf('data-detail="tasks"'))
    expect(running.indexOf('data-detail="members"')).toBeLessThan(running.indexOf('data-detail="tasks"'))
    expect(running).toContain('aria-label="执行，2 位队员正在执行：队员 1、队员 2"')
    expect(running).toMatch(/data-detail="tasks" aria-expanded="true"/)
    expect(running).toContain('aria-controls="camp-details"')
    const idle = entries(true, 0)
    expect(idle).not.toContain('camp-execution-orbits')
    expect(idle).toContain('<span>执行</span><small>2</small>')
    expect(idle).toContain('<span>队员</span><small>3</small>')
    expect(entries(false, 2)).not.toContain('data-detail="execution"')
  })

  it('selects actual running members once in roster order, excluding waits, queued, stopping and terminal runs', () => {
    const members: ThreadSnapshot['members'] = Array.from({ length: 7 }, (_, index) => ({
      agentId: `agent-${index}`, displayName: `队员 ${index}`, avatarRef: null, teamRole: '队员', accent: '',
      membershipStatus: 'active', leaveRequestedAt: null, profilePresence: 'present', memberOrder: index,
      isDefaultLead: index === 0, version: 1
    }))
    const runs: Pick<AgentRunView, 'agentId' | 'status' | 'cancelRequestedAt'>[] = [
      { agentId: 'agent-2', status: 'running', cancelRequestedAt: null },
      { agentId: 'agent-1', status: 'running', cancelRequestedAt: null },
      { agentId: 'agent-1', status: 'running', cancelRequestedAt: null },
      ...(['waiting', 'queued', 'failed', 'succeeded', 'cancelled'] as const).map((status, index) => ({
        agentId: `agent-${index + 2}`, status, cancelRequestedAt: null
      })),
      { agentId: 'agent-0', status: 'running', cancelRequestedAt: '2026-09-14T00:00:00Z' }
    ]
    expect(runningThreadMembers(runs, [...members].reverse()).map(member => member.agentId)).toEqual(['agent-1', 'agent-2'])
    expect(runningThreadMembers(runs.map(run => ({ ...run, status: 'succeeded' })), members)).toEqual([])
  })

  it('shows unsettled external effects only after a failed or cancelled AgentRun', () => {
    expect(agentRunShowsUnsettledWarning({
      status: 'running',
      hasUnsettledExternalEffects: true
    })).toBe(false)
    expect(agentRunShowsUnsettledWarning({
      status: 'waiting',
      hasUnsettledExternalEffects: true
    })).toBe(false)
    expect(agentRunShowsUnsettledWarning({
      status: 'failed',
      hasUnsettledExternalEffects: true
    })).toBe(true)
    expect(agentRunShowsUnsettledWarning({
      status: 'cancelled',
      hasUnsettledExternalEffects: true
    })).toBe(true)
    expect(agentRunShowsUnsettledWarning({
      status: 'failed',
      hasUnsettledExternalEffects: false
    })).toBe(false)
  })

  it('requires continuation repair only after payload exists and never while reply owns routing', () => {
    const members: ThreadSnapshot['members'] = [{
      agentId: 'agent_2', displayName: '芝士', teamRole: 'Reviewer', avatarRef: null,
      accent: '#4F7F9F', membershipStatus: 'active', leaveRequestedAt: null,
      profilePresence: 'away', memberOrder: 1, isDefaultLead: false, version: 1
    }]
    const draft: ThreadComposerDraftView = {
    quotes: [],
      threadId: 'camp-1', body: '继续', revision: 3, attachments: [],
      updatedAt: '2026-08-14T00:00:00Z', expiresAt: '2026-08-21T00:00:00Z',
      content: { version: 2, segments: [{ kind: 'text', text: '继续' }] }, replyIntent: null,
      continuationIntent: {
        sourceThreadMessageId: 'message-1', recipientSelectionRequired: false,
        recipient: {
          agentId: 'agent_2', displayName: '芝士', recipientAvailability: 'available'
        }
      }
    }
    expect(composerDraftNeedsContinuationRepair(draft, members, true)).toBe(true)
    expect(composerDraftNeedsContinuationRepair(draft, [], true)).toBe(true)
    expect(composerDraftNeedsContinuationRepair(draft, [{ ...members[0], profilePresence: 'present' }], true)).toBe(false)
    expect(composerDraftNeedsContinuationRepair(draft, members, false)).toBe(false)
    expect(composerDraftNeedsContinuationRepair({
      ...draft,
      replyIntent: {
        replyToThreadMessageId: 'message-2', targetState: 'available', excerpt: '引用',
        recipientSelectionRequired: false,
        author: {
          authorType: 'user', authorId: 'current-user', displayName: '你',
          recipientAvailability: 'not_applicable'
        }
      }
    }, members, true)).toBe(false)
  })

  it('renders the visible Thread header and limits structural drag strips to overlay pages', () => {
    const thread = {
      thread: { activationState: 'active', createdAt: '2026-07-31T00:00:00Z' },
      agentRuns: [{ status: 'running' }],
      approvals: [{ status: 'pending' }]
    } as unknown as ThreadSnapshot
    const campMarkup = renderToStaticMarkup(createElement(AppHeader, {
      threadTitle: '会话界面',
      contextLabel: 'Quick Chat',
      thread,
      onFocusApprovals: () => undefined
    }))
    expect(campMarkup).toContain('Quick Chat')
    expect(campMarkup).not.toContain('运行中 1')
    expect(campMarkup).toContain('待处理 1')
    expect(campMarkup).toContain('aria-label="待处理 1，定位输入框上方待处理区域"')
    expect(campMarkup).toContain('camp-detail-entry-host')
    expect(campMarkup).not.toContain('topbar-inspector-toggle')

    const composeStrip = renderToStaticMarkup(createElement(WindowDragStrip, {
      page: 'compose'
    }))
    const settingsStrip = renderToStaticMarkup(createElement(WindowDragStrip, {
      page: 'settings'
    }))
    const membersStrip = renderToStaticMarkup(createElement(WindowDragStrip, {
      page: 'members'
    }))
    const memoryStrip = renderToStaticMarkup(createElement(WindowDragStrip, {
      page: 'memory'
    }))
    expect(composeStrip).toContain('window-drag-strip-compose')
    expect(settingsStrip).toContain('window-drag-strip-settings')
    expect(membersStrip).toContain('window-drag-strip-members')
    expect(memoryStrip).toContain('window-drag-strip-memory')
    expect(composeStrip).toContain('aria-hidden="true"')
    expect(settingsStrip).toContain('aria-hidden="true"')
    expect(membersStrip).toContain('aria-hidden="true"')
    expect(memoryStrip).toContain('aria-hidden="true"')
    expect(composeStrip).not.toContain('快速对话')
    expect(settingsStrip).not.toContain('设置')
    expect(windowDragStripPage('compose')).toBe('compose')
    expect(windowDragStripPage('settings')).toBe('settings')
    expect(windowDragStripPage('members')).toBe('members')
    expect(windowDragStripPage('memory')).toBe('memory')
    expect(windowDragStripPage('camp')).toBeNull()
  })

  it('only acknowledges a Thread as viewed while that exact conversation is visible', () => {
    expect(campViewIsVisibleForReadAcknowledgement(
      'camp', 'camp-1', 'camp-1', 'visible', true
    )).toBe(true)
    expect(campViewIsVisibleForReadAcknowledgement(
      'settings', 'camp-1', 'camp-1', 'visible', true
    )).toBe(false)
    expect(campViewIsVisibleForReadAcknowledgement(
      'camp', 'camp-1', 'camp-1', 'hidden', true
    )).toBe(false)
    expect(campViewIsVisibleForReadAcknowledgement(
      'camp', 'camp-1', 'camp-1', 'visible', false
    )).toBe(false)
    expect(campViewIsVisibleForReadAcknowledgement(
      'camp', 'camp-1', 'camp-2', 'visible', true
    )).toBe(false)
  })

  it('keeps create mode independent from the currently selected member', () => {
    const selected = agentProfile()
    expect(memberIdentityTargetAgent('create', selected)).toBeNull()
    expect(memberIdentityTargetAgent('edit', selected)).toBe(selected)
  })

  it('keeps Quick Chat as a durable-Thread entry surface without a direct composer', () => {
    const markup = renderToStaticMarkup(createElement(QuickChatWorkspace, {
      agents: [],
      recentThreads: [],
      onOpenThread: () => undefined,
      onNewConversation: () => undefined,
      onOpenMembers: () => undefined,
      onOpenRuntimeSettings: () => undefined
    }))

    expect(markup).toContain('aria-label="快速对话"')
    expect(markup).toContain('class="quick-chat-mark" data-brand-mark="horizon" data-brand-layout="separated"')
    expect(markup).not.toContain('data-brand-point="rendezvous"')
    expect(markup).toContain('还没有可用的队员')
    expect(markup).not.toContain('Arctic Dawn')
    expect(markup).not.toContain('在晨光里')
    expect(markup).toContain('前往队员')
    expect(markup).toContain('查看智能体')
    expect(markup).not.toContain('<textarea')
    expect(markup).not.toContain('<form')
  })

  it('shows the home creation entry only for a present, configured, usable member', () => {
    const member = { ...agentProfile(), runtimeConfiguration: configuredRuntime('codex-cli'),
      runtimeReadiness: { status: 'light_ready' as const, blockers: [] } }
    const render = (agents: AgentProfile[]) => renderToStaticMarkup(createElement(QuickChatWorkspace, {
      agents, recentThreads: [], onOpenThread: () => undefined, onNewConversation: () => undefined,
      onOpenMembers: () => undefined, onOpenRuntimeSettings: () => undefined
    }))
    expect(render([member])).toContain('开始一段协作')
    expect(render([{ ...member, runtimeConfiguration: null }])).toContain('还没有可用的队员')
    expect(render([{ ...member, presence: 'removed' }])).toContain('还没有可用的队员')
  })

  it('keeps recent conversations accessible when members become unavailable', () => {
    const markup = renderToStaticMarkup(createElement(QuickChatWorkspace, {
      agents: [], recentThreads: [{ id: 'recent-camp', title: '已有对话', activationState: 'active',
        projectBindingKind: 'quick_chat', projectPath: '/tmp/quick-chat', defaultLead: null,
        marker: 'unread_completed', lastActivityAt: '2026-09-08T00:00:00Z',
        lastActivityGlobalSequence: 2, latestCompletionGlobalSequence: 2, version: 1 }],
      onOpenThread: () => undefined, onNewConversation: () => undefined,
      onOpenMembers: () => undefined, onOpenRuntimeSettings: () => undefined
    }))
    expect(markup).toContain('最近对话')
    expect(markup).toContain('已有对话')
    expect(markup).toContain('camp-marker-unread_completed')
    expect(markup).not.toContain('开始一段协作')
    expect(markup).not.toContain('还没有可用的队员')
  })

  it('shows the localized first-run title in navigation and recent chats across language changes', async () => {
    const languageApi = languageTestApi
    const thread = {
      id: 'camp-first', title: '初次集结', activationState: 'active' as const,
      projectBindingKind: 'quick_chat' as const, projectPath: '/tmp/quick-chat', defaultLead: null,
      marker: 'none' as const, lastActivityAt: '2026-09-30T00:00:00Z',
      lastActivityGlobalSequence: 0, latestCompletionGlobalSequence: 0, version: 1
    }
    const recent = () => renderToStaticMarkup(createElement(QuickChatWorkspace, {
      agents: [], recentThreads: [thread], firstRunThreadId: thread.id,
      onOpenThread() {}, onNewConversation() {}, onOpenMembers() {}, onOpenRuntimeSettings() {}
    }))
    const navigation = (pinned: boolean) => renderToStaticMarkup(createElement(ThreadNavigation, {
      view: 'camp', state: 'ready', activeThreadId: thread.id, firstRunThreadId: thread.id,
      navigation: {
        schemaVersion: 3, throughGlobalSequence: 0, projects: [],
        quickChat: { totalCount: 1, recentThreads: [thread] }
      },
      pins: pinned ? [{ kind: 'camp', targetKey: thread.id, pinnedAt: '' }] : [],
      pendingMemoryCount: 0, onNewConversation() {}, onMembers() {}, onMemory() {},
      onSettings() {}, onOpenProject() {}, onThread() {}, onError() {},
      async onRemoveProject() {}, async onRename() {}, async onDelete() {}
    }))
    await changeInterfaceLanguage(languageApi, 'en')
    try {
      expect(recent()).toContain('title="First Chat">First Chat</span>')
      for (const pinned of [false, true]) {
        const markup = navigation(pinned)
        expect(markup).toContain('aria-label="First Chat" title="First Chat"')
        expect(markup).not.toContain('初次集结')
      }
      expect(thread.title).toBe('初次集结')
      thread.title = '我的会话'
      expect(recent()).toContain('title="我的会话">我的会话</span>')
      expect(navigation(false)).toContain('aria-label="我的会话" title="我的会话"')
      thread.title = '初次集结'
    } finally {
      await changeInterfaceLanguage(languageApi, 'zh-CN')
    }
    expect(recent()).toContain('title="初次集结">初次集结</span>')
    expect(navigation(false)).toContain('aria-label="初次集结" title="初次集结"')
  })

  it('defaults to configured usable members without preferring deep readiness', () => {
    const selection = initialThreadSelection({
      admissible: true,
      presentMembers: [
        {
          agentId: 'agent-unready', displayName: '未就绪',
          memberOrder: 0, runtimeConfigured: true, runtimeReadiness: 'needs_attention'
        },
        {
          agentId: 'agent-light', displayName: '可用',
          memberOrder: 1, runtimeConfigured: true, runtimeReadiness: 'light_ready'
        },
        {
          agentId: 'agent-unsaved', displayName: '未保存配置',
          memberOrder: 2, runtimeConfigured: false, runtimeReadiness: 'ready'
        },
        {
          agentId: 'agent-ready', displayName: '已就绪',
          memberOrder: 1, runtimeConfigured: true, runtimeReadiness: 'ready'
        }
      ],
      initialLeadAgentId: 'agent-ready',
      blockers: []
    })

    expect(selection).toEqual({
      memberIds: ['agent-light', 'agent-ready'],
      leadId: 'agent-light'
    })
  })

  it('normalizes optional Thread names before applying the local scalar boundary', () => {
    expect(normalizeThreadTitle('  重构\n\tMCP  设置页  ')).toBe('重构 MCP 设置页')
    expect(normalizeThreadTitle('\u0085项目\u0085名称\u0085')).toBe('项目 名称')
    expect(normalizeThreadTitle('\uFEFF名称')).toBe('\uFEFF名称')
    expect(Array.from(normalizeThreadTitle('😀'.repeat(80))).length).toBe(80)
    expect(Array.from(normalizeThreadTitle(limitDraftNameInput('😀'.repeat(81)))).length).toBe(80)
    expect(limitDraftNameInput('  重构   MCP  ')).toBe('  重构   MCP  ')
  })

  it('prefers saved default members and keeps invalid stored defaults outside the dialog draft', () => {
    const preflight = {
      admissible: true,
      presentMembers: [
        { agentId: 'agent-a', displayName: '洛可', memberOrder: 0, runtimeConfigured: true, runtimeReadiness: 'ready' as const },
        { agentId: 'agent-b', displayName: '沐瓦', memberOrder: 1, runtimeConfigured: true, runtimeReadiness: 'ready' as const }
      ],
      initialLeadAgentId: 'agent-a',
      blockers: []
    }
    expect(initialThreadSelection(preflight, {
      memberAgentIds: ['agent-b', 'removed-agent'],
      defaultLeadAgentId: 'removed-agent'
    })).toEqual({ memberIds: ['agent-b'], leadId: 'agent-b' })
  })

  it('silently filters unavailable saved members and picks an available Lead', () => {
    const preflight = {
      admissible: true,
      presentMembers: [
        { agentId: 'agent-a', displayName: '洛可', memberOrder: 0, runtimeConfigured: true, runtimeReadiness: 'ready' as const }
      ],
      initialLeadAgentId: 'agent-a',
      blockers: []
    }
    const preferred = {
      memberAgentIds: ['agent-a', 'agent-b'],
      defaultLeadAgentId: 'agent-b'
    }
    const plan = planInitialThreadSelection(preflight, preferred)

    expect(plan).toEqual({
      memberIds: ['agent-a'],
      leadId: 'agent-a'
    })
    expect(preferred).toEqual({
      memberAgentIds: ['agent-a', 'agent-b'],
      defaultLeadAgentId: 'agent-b'
    })
  })

  it('reuses a currently valid saved configuration without extra dialog state', () => {
    const preflight = {
      admissible: true,
      presentMembers: [
        { agentId: 'agent-a', displayName: '洛可', memberOrder: 0, runtimeConfigured: true, runtimeReadiness: 'ready' as const }
      ],
      initialLeadAgentId: 'agent-a',
      blockers: []
    }
    const preferred = { memberAgentIds: ['agent-a'], defaultLeadAgentId: 'agent-a' }
    expect(planInitialThreadSelection(preflight, preferred)).toEqual({
      memberIds: ['agent-a'],
      leadId: 'agent-a'
    })
  })

  it('falls back to available members when all saved members are unavailable', () => {
    const preflight = {
      admissible: true,
      presentMembers: [
        { agentId: 'agent-a', displayName: '洛可', memberOrder: 0, runtimeConfigured: true, runtimeReadiness: 'ready' as const }
      ],
      initialLeadAgentId: 'agent-a',
      blockers: []
    }
    const preferred = { memberAgentIds: ['agent-b'], defaultLeadAgentId: 'agent-b' }
    expect(planInitialThreadSelection(preflight, preferred)).toEqual({
      memberIds: ['agent-a'],
      leadId: 'agent-a'
    })
  })

  it('allows clearing the draft, switches a removed Lead, and preserves a manual Lead', () => {
    const removedLead = toggleThreadMemberSelection({
      memberIds: ['agent-a', 'agent-b'],
      leadId: 'agent-a',
      toggledMemberId: 'agent-a',
      stableMemberOrder: ['agent-a', 'agent-b']
    })
    expect(removedLead).toEqual({
      memberIds: ['agent-b'],
      leadId: 'agent-b'
    })

    expect(toggleThreadMemberSelection({
      ...removedLead,
      toggledMemberId: 'agent-b',
      stableMemberOrder: ['agent-a', 'agent-b']
    })).toEqual({
      memberIds: [],
      leadId: ''
    })

    expect(toggleThreadMemberSelection({
      ...removedLead,
      toggledMemberId: 'agent-a',
      stableMemberOrder: ['agent-a', 'agent-b']
    })).toEqual({
      memberIds: ['agent-a', 'agent-b'],
      leadId: 'agent-b'
    })
    expect(toggleThreadMemberSelection({ memberIds: [], leadId: '', toggledMemberId: 'agent-b', stableMemberOrder: ['agent-a', 'agent-b'] }))
      .toEqual({ memberIds: ['agent-b'], leadId: 'agent-b' })
  })

  it('derives the initial Quick Chat preflight from the already loaded member order', () => {
    const unconfigured = agentProfile()
    const configured: AgentProfile = {
      ...agentProfile(),
      agentId: 'agent_1',
      displayName: '洛可',
      memberOrder: 1,
      runtimeConfiguration: {
        adapterKind: 'codex-cli',
        model: { mode: 'runtime_default' },
        permissions: {
          adapterKind: 'codex-cli',
          schemaVersion: 1,
          values: {
            sandbox_mode: 'workspace-write',
            approval_policy: 'on-request'
          }
        }
      },
      runtimeReadiness: { status: 'needs_attention', blockers: [] }
    }
    expect(campCreationPreflightFromAgents([configured, unconfigured])).toEqual({
      admissible: true,
      presentMembers: [
        {
          agentId: unconfigured.agentId,
          displayName: unconfigured.displayName,
          memberOrder: 0,
          runtimeConfigured: false,
          runtimeReadiness: 'runtime_not_configured'
        },
        {
          agentId: configured.agentId,
          displayName: configured.displayName,
          memberOrder: 1,
          runtimeConfigured: true,
          runtimeReadiness: 'needs_attention'
        }
      ],
      initialLeadAgentId: unconfigured.agentId,
      blockers: []
    })
  })

  it('orders Thread navigation by the authoritative activity sequence', () => {
    const baseThread = {
      title: '对话', activationState: 'active' as const,
      projectBindingKind: 'directory' as const, projectPath: '/repo',
      defaultLead: null, marker: 'none' as const, lastActivityAt: '2026-07-22T00:00:00Z',
      latestCompletionGlobalSequence: 0, version: 1
    }
    const threads = allNavigationThreads({
      schemaVersion: 3,
      throughGlobalSequence: 20,
      quickChat: {
        totalCount: 1,
        recentThreads: [{
          ...baseThread, id: 'older', projectBindingKind: 'quick_chat', projectPath: '/quick-chat',
          lastActivityGlobalSequence: 9
        }]
      },
      projects: [{
        projectKey: 'directory:/repo', name: 'rovai', projectPath: '/repo',
        lastActivityAt: '2026-07-22T00:00:01Z', lastActivityGlobalSequence: 10,
        totalCount: 1,
        recentThreads: [{
          ...baseThread, id: 'newer',
          lastActivityGlobalSequence: 10
        }]
      }]
    })
    expect(threads.map((thread) => thread.id)).toEqual(['newer', 'older'])
  })

  it('defines the final unified Thread and Project menu labels', () => {
    expect(campNavigationMenuLabels(false)).toEqual(['置顶', '标记未读', '重命名', '复制会话链接', '分叉', '导出', '删除'])
    expect(campNavigationMenuLabels(true)).toEqual(['取消置顶', '标记未读', '重命名', '复制会话链接', '分叉', '导出', '删除'])
    expect(projectNavigationMenuLabels(false)).toEqual(['新建对话', '置顶项目', '重命名', '在 Finder 中显示', '复制项目路径', '归档会话', '移除项目'])
    expect(projectNavigationMenuLabels(true)).toEqual(['新建对话', '取消置顶项目', '重命名', '在 Finder 中显示', '复制项目路径', '归档会话', '移除项目'])
  })

  it('copies the Thread link with its escaped navigation title and reports clipboard failures', async () => {
    const thread = { id: 'rvcamp_01k87hrb9yfay8vvr14d2pf2db', title: 'A < B & "C"',
      channelSource: { provider: 'lark', conversationKind: 'group' } as const }
    const link = `rovai://thread/${thread.id}`
    const write = vi.fn(async () => true)
    await copyThreadLinkToClipboard(thread, write)
    expect(write).toHaveBeenCalledWith(link, `<a href="${link}">【Lark群聊】A &lt; B &amp; &quot;C&quot;</a>`)
    await expect(copyThreadLinkToClipboard(thread, async () => false))
      .rejects.toThrow('无法复制会话链接，请重试。')
    await expect(copyThreadLinkToClipboard(thread, async () => {
      throw new Error('clipboard unavailable')
    })).rejects.toThrow('无法复制会话链接，请重试。')
  })

  it('renders Thread-first navigation with unified menus and Quick Chat as the last visual project', () => {
    const longTitle = '围绕多 Agent 协作控制面梳理一个足够长、必须由真实侧栏宽度裁切的对话标题'
    const markup = renderToStaticMarkup(createElement(ThreadNavigation, {
      platform: 'win32',
      view: 'camp',
      state: 'ready',
      navigation: {
        schemaVersion: 3,
        throughGlobalSequence: 12,
        quickChat: {
          totalCount: 12,
          recentThreads: [{
            id: 'camp-quick-chat', title: '快速对话讨论', activationState: 'active', projectPath: '/quick-chat',
            projectBindingKind: 'quick_chat', defaultLead: null, marker: 'none',
            lastActivityAt: '2026-07-22T00:00:00Z', lastActivityGlobalSequence: 10,
            latestCompletionGlobalSequence: 0, version: 1
          }]
        },
        projects: [{
          projectKey: 'directory:/repo', name: 'rovai-ai', projectPath: '/repo',
          lastActivityAt: '2026-07-22T00:00:01Z', lastActivityGlobalSequence: 12,
          totalCount: 1,
          recentThreads: [{
            id: 'camp-project', title: longTitle, activationState: 'active', projectPath: '/repo',
            channelSource: { provider: 'feishu', conversationKind: 'topic' },
            projectBindingKind: 'directory', defaultLead: null, marker: 'unread_completed',
            lastActivityAt: '2026-07-22T00:00:01Z', lastActivityGlobalSequence: 12,
            latestCompletionGlobalSequence: 12, version: 2
          }]
        }]
      },
      activeThreadId: 'camp-project',
      pins: [
        { kind: 'camp', targetKey: 'camp-quick-chat', pinnedAt: '2026-07-30T10:00:00Z' },
        { kind: 'project', targetKey: 'directory:/repo', pinnedAt: '2026-07-30T11:00:00Z' }
      ],
      onNewConversation: () => undefined,
      onMembers: () => undefined,
      onMissions: () => undefined,
      missionAttention: { waiting: 0, failed: 0, unread: 3 },
      onMemory: () => undefined,
      pendingMemoryCount: 2,
      onSettings: () => undefined,
      onOpenProject: () => undefined,
      onThread: () => undefined,
      onRemoveProject: async () => undefined,
      onRename: async () => undefined,
      onDelete: async () => undefined,
      onError: () => undefined
    }))

    expect(markup).toContain('新对话')
    expect(markup).toContain('title="搜索（Ctrl+K）"')
    expect(markup).not.toContain('⌘K')
    expect(markup).toContain('aria-label="Rovai AI"')
    expect(markup).toContain('data-brand-mark="horizon"')
    expect(markup).toContain('data-brand-layout="separated"')
    expect(markup).not.toContain('data-brand-point="rendezvous"')
    expect(markup).toContain('<strong>Rovai AI</strong>')
    expect(markup).toContain('队员')
    expect(markup).toContain('记忆，2 条普通提案待确认')
    expect(markup).toContain('使命板，3 个使命有未读回复')
    expect(markup).toContain('class="mission-rail-badge-dot"')
    expect(markup.match(/<span class="rail-label">使命板<\/span>/g)).toHaveLength(1)
    expect(markup.indexOf('<span class="rail-label">使命板</span>'))
      .toBeLessThan(markup.indexOf('<span class="rail-label">定时任务</span>'))
    expect(markup).toContain('data-navigation-icon="square-pen"')
    expect(markup.match(/<button[^>]*aria-label="队员"[^>]*>.*?<\/button>/)?.[0]).toContain('data-navigation-icon="user"')
    expect(markup.match(/<button[^>]*aria-label="团队"[^>]*>.*?<\/button>/)?.[0]).toContain('data-navigation-icon="users"')
    expect(markup).toContain('data-navigation-icon="brain"')
    expect(markup).toContain('data-navigation-icon="settings"')
    expect(markup).toContain('id="pinned-heading">置顶')
    expect(markup).toContain('class="pinned-camp-icon"')
    expect(markup).toContain('M8.1 4.75h7.8c3.13 0 5.35 2.15 5.35 5.1')
    expect(markup).toContain('class="camp-unread-dot"')
    expect(markup).toContain('快速对话讨论')
    expect(markup).toContain('rovai-ai')
    expect(markup).toContain(longTitle)
    expect(markup).toContain(`aria-label="【飞书话题】${longTitle}，有新回复"`)
    expect(markup).toContain(`title="【飞书话题】${longTitle} · 未读"`)
    expect(markup).toContain(`>【飞书话题】${longTitle}</span>`)
    expect(markup).toContain('管理')
    expect(markup).toContain('aria-label="管理项目“rovai-ai”"')
    expect(markup).toContain('aria-label="管理“快速对话讨论”"')
    expect(markup).toContain('aria-label="在“rovai-ai”中新建对话"')
    expect(markup).toContain('aria-label="在“快速对话”中新建对话"')
    expect(markup).toContain('class="project-heading-row current-project"')
    expect(markup).toContain('class="project-select-row"')
    expect(markup).not.toContain('class="project-disclosure-button"')
    expect(markup).toContain('data-sidebar-menu-target="project:directory:/repo"')
    expect(markup).toContain('data-sidebar-menu-target="thread:camp-quick-chat"')
    expect(markup).not.toContain('data-sidebar-menu-target="project:quick-chat"')
    expect(markup).not.toContain('row-pin-button')
    expect(markup).not.toContain('group-pin-button')
    expect(markup).not.toContain('camp-group-count')
    expect(markup).toContain('查看更多')
    expect(markup).not.toContain('查看全部')
    expect(markup).not.toContain('5 / 12')
    expect(markup).toContain('设置')
    expect(markup).toContain('viewBox="0 0 24 24"')
    expect(markup.indexOf('id="projects-heading"')).toBeLessThan(markup.indexOf('data-group="quick-chat"'))
    expect(markup).not.toContain('北极晨光 · Workspace')
    expect(markup).not.toContain('Core 尚未检测')
    expect(markup).not.toContain('⌄')
    expect(markup).toContain('data-group="directory:/repo"')
    expect(markup).not.toContain('data-group="pinned-directory:/repo"')
    expect(markup).not.toContain('最近任务')
    expect(markup).not.toContain('Lumen AI')
    expect(markup).not.toContain('Horizonward')
  })

  it('renders the current empty workspace without inventing a pinnable Core project', () => {
    const markup = renderToStaticMarkup(createElement(ThreadNavigation, {
      view: 'camp',
      state: 'ready',
      navigation: {
        schemaVersion: 3,
        throughGlobalSequence: 1,
        quickChat: { totalCount: 0, recentThreads: [] },
        projects: [{
          projectKey: 'directory:/repo/empty-project',
          name: 'empty-project',
          projectPath: '/repo/empty-project',
          lastActivityAt: '',
          lastActivityGlobalSequence: 0,
          totalCount: 0,
          recentThreads: []
        }]
      },
      activeThreadId: null,
      currentProjectKey: 'directory:/repo/empty-project',
      shellOnlyProjectPath: '/repo/empty-project',
      onNewConversation: () => undefined,
      onMembers: () => undefined,
      onMemory: () => undefined,
      pendingMemoryCount: 0,
      onSettings: () => undefined,
      onOpenProject: () => undefined,
      onThread: () => undefined,
      onRemoveProject: async () => undefined,
      onRename: async () => undefined,
      onDelete: async () => undefined,
      onError: () => undefined
    }))

    expect(markup).toContain('data-group="directory:/repo/empty-project"')
    expect(markup).toContain('aria-current="true"')
    expect(markup).toContain('empty-project')
    expect(markup).toContain('还没有对话')
    expect(markup).toContain('管理项目“empty-project”')
  })

  it('keeps Settings restoration separate from the actionable update badge', () => {
    const baseProps = {
      state: 'ready' as const,
      navigation: null,
      activeThreadId: null,
      updateSnapshot: testAppUpdateSnapshot(),
      onNewConversation: () => undefined,
      onMembers: () => undefined,
      onMemory: () => undefined,
      pendingMemoryCount: 0,
      onSettings: () => undefined,
      onOpenUpdates: () => undefined,
      onOpenProject: () => undefined,
      onThread: () => undefined,
      onRemoveProject: async () => undefined,
      onRename: async () => undefined,
      onDelete: async () => undefined,
      onError: () => undefined
    }
    const ordinary = renderToStaticMarkup(createElement(ThreadNavigation, {
      ...baseProps,
      view: 'camp'
    }))
    expect(ordinary).toContain('role="group" aria-label="设置与应用更新"')
    expect(ordinary).toContain('aria-label="设置，打开上次保留的设置页面"')
    expect(ordinary).toContain('aria-label="打开关于与更新，Rovai AI v0.0.3 更新可用"')
    expect(ordinary).toContain('>有更新</span>')

    const settings = renderToStaticMarkup(createElement(ThreadNavigation, {
      ...baseProps,
      view: 'settings',
      settingsSection: 'general'
    }))
    expect(settings).toContain('aria-label="关于与更新，Rovai AI v0.0.3 更新可用"')
    expect(settings).toContain('settings-app-update-badge')
  })

  it('keeps unread and loading together in the stable trailing status lane', () => {
    const makeThread = (id: string, marker: 'none' | 'unread_completed' | 'loading') => ({
      id,
      title: `${id} 对话`,
      activationState: 'active' as const,
      projectPath: '/repo',
      projectBindingKind: 'directory' as const,
      defaultLead: null,
      marker,
      lastActivityAt: '2026-08-05T00:00:00Z',
      lastActivityGlobalSequence: 1,
      latestCompletionGlobalSequence: 0,
      version: 1
    })
    const markup = renderToStaticMarkup(createElement(ThreadNavigation, {
      view: 'camp',
      state: 'ready',
      navigation: {
        schemaVersion: 3,
        throughGlobalSequence: 1,
        quickChat: { totalCount: 0, recentThreads: [] },
        projects: [{
          projectKey: 'directory:/repo',
          name: 'rovai-ai',
          projectPath: '/repo',
          lastActivityAt: '2026-08-05T00:00:00Z',
          lastActivityGlobalSequence: 1,
          totalCount: 4,
          recentThreads: [
            makeThread('plain', 'none'),
            makeThread('unread', 'unread_completed'),
            makeThread('opening', 'unread_completed'),
            makeThread('running', 'loading')
          ]
        }]
      },
      activeThreadId: 'plain',
      openingThreadId: 'opening',
      onNewConversation: () => undefined,
      onMembers: () => undefined,
      onMemory: () => undefined,
      pendingMemoryCount: 0,
      onSettings: () => undefined,
      onOpenProject: () => undefined,
      onThread: () => undefined,
      onRemoveProject: async () => undefined,
      onRename: async () => undefined,
      onDelete: async () => undefined,
      onError: () => undefined
    }))

    expect(markup.match(/class="camp-status-slot"/g)).toHaveLength(4)
    expect(markup).not.toContain('class="camp-marker-slot"')
    expect(markup).toContain('data-status="none"')
    expect(markup).toContain('data-status="unread"')
    expect(markup).toContain('data-status="opening-unread"')
    expect(markup).toContain('data-status="loading"')
    expect(markup.match(/class="camp-unread-dot"/g)).toHaveLength(2)
    expect(markup).toContain('aria-busy="true" aria-label="opening 对话，有新回复，正在打开"')
    expect(markup).toContain('aria-label="running 对话，正在运行"')
    expect(markup).toContain('title="opening 对话 · 未读 · 正在打开"')
    expect(markup).toContain('class="camp-loading-spinner camp-open-spinner"')
    expect(markup).toContain('class="camp-loading-spinner camp-marker-loading"')
    expect(markup).not.toContain('role="img" aria-label="正在运行"')
    expect(markup).toContain('aria-expanded="true" aria-controls="camp-group-content-directory--repo"')
    expect(markup).toContain('project-folder-open')
    expect(markup).toContain('project-folder-closed')
    expect(markup).not.toContain('project-disclosure-button')
    const selectStart = markup.indexOf('class="project-select-row"')
    const selectEnd = markup.indexOf('</button>', selectStart)
    const menuStart = markup.indexOf('group-menu-trigger')
    const createStart = markup.indexOf('group-create-button')
    expect(menuStart).toBeGreaterThan(selectEnd)
    expect(createStart).toBeGreaterThan(menuStart)
  })

  it('prefers fresh navigation markers over stale pinned Thread fallbacks', () => {
    const makeThread = (marker: 'none' | 'loading') => ({
      id: 'pinned-camp',
      title: '置顶对话',
      activationState: 'active' as const,
      projectPath: '/repo',
      projectBindingKind: 'directory' as const,
      defaultLead: null,
      marker,
      lastActivityAt: '2026-09-05T00:00:00Z',
      lastActivityGlobalSequence: 1,
      latestCompletionGlobalSequence: 0,
      version: 1
    })
    const renderMarkers = (
      navigationMarker: 'none' | 'loading',
      pinnedMarker: 'none' | 'loading'
    ): string => renderToStaticMarkup(createElement(ThreadNavigation, {
      view: 'camp',
      state: 'ready',
      navigation: {
        schemaVersion: 3,
        throughGlobalSequence: 1,
        quickChat: { totalCount: 0, recentThreads: [] },
        projects: [{
          projectKey: 'directory:/repo',
          name: 'rovai-ai',
          projectPath: '/repo',
          lastActivityAt: '2026-09-05T00:00:00Z',
          lastActivityGlobalSequence: 1,
          totalCount: 1,
          recentThreads: [makeThread(navigationMarker)]
        }]
      },
      activeThreadId: null,
      pins: [{ kind: 'camp', targetKey: 'pinned-camp', pinnedAt: '2026-09-05T00:00:00Z' }],
      pinnedThreadItems: [makeThread(pinnedMarker)],
      onNewConversation: () => undefined,
      onMembers: () => undefined,
      onMemory: () => undefined,
      pendingMemoryCount: 0,
      onSettings: () => undefined,
      onOpenProject: () => undefined,
      onThread: () => undefined,
      onRemoveProject: async () => undefined,
      onRename: async () => undefined,
      onDelete: async () => undefined,
      onError: () => undefined
    }))

    const running = renderMarkers('loading', 'none')
    expect(running.match(/camp-loading-spinner camp-marker-loading/g) ?? []).toHaveLength(1)

    const completed = renderMarkers('none', 'loading')
    expect(completed).not.toContain('camp-loading-spinner camp-marker-loading')
  })

  it('keeps project disclosure state stable without coupling it to Thread pagination', () => {
    const collapsed = toggleNavigationGroup(new Set<string>(), 'directory:/repo')
    expect(collapsed.has('directory:/repo')).toBe(true)
    const reopened = toggleNavigationGroup(collapsed, 'directory:/repo')
    expect(reopened.has('directory:/repo')).toBe(false)
    expect(toggleNavigationGroup(new Set(['directory:/repo']), 'quick-chat')).toEqual(
      new Set(['directory:/repo', 'quick-chat'])
    )
  })

  it('replaces ordinary navigation with the grouped settings category list', () => {
    const markup = renderToStaticMarkup(createElement(ThreadNavigation, {
      view: 'settings',
      state: 'ready',
      navigation: null,
      activeThreadId: null,
      settingsSection: 'diagnostics',
      onNewConversation: () => undefined,
      onMembers: () => undefined,
      onMemory: () => undefined,
      pendingMemoryCount: 0,
      onSettings: () => undefined,
      onSettingsSectionChange: () => undefined,
      onSettingsBack: () => undefined,
      onOpenProject: () => undefined,
      onThread: () => undefined,
      onRemoveProject: async () => undefined,
      onRename: async () => undefined,
      onDelete: async () => undefined,
      onError: () => undefined
    }))

    expect(markup).toContain('aria-label="设置分类"')
    expect(markup).toContain('aria-label="Rovai AI"')
    expect(markup).not.toContain('rail-search-button')
    expect(markup).toContain('返回 App')
    expect(markup).not.toContain('应用级偏好与本机能力')
    expect(markup).not.toContain('settings-sidebar-title')
    expect(markup.match(/class="settings-sidebar-group"/g)).toHaveLength(3)
    const applicationHeading = '<h2 id="settings-sidebar-group-application" class="settings-sidebar-group-title">应用</h2>'
    const capabilitiesHeading = '<h2 id="settings-sidebar-group-capabilities" class="settings-sidebar-group-title">能力</h2>'
    const supportHeading = '<h2 id="settings-sidebar-group-support" class="settings-sidebar-group-title">支持</h2>'
    const applicationStart = markup.indexOf(applicationHeading)
    const capabilitiesStart = markup.indexOf(capabilitiesHeading)
    const supportStart = markup.indexOf(supportHeading)
    expect(applicationStart).toBeGreaterThanOrEqual(0)
    expect(applicationStart).toBeLessThan(capabilitiesStart)
    expect(capabilitiesStart).toBeLessThan(supportStart)
    const applicationGroup = markup.slice(applicationStart, capabilitiesStart)
    const capabilitiesGroup = markup.slice(capabilitiesStart, supportStart)
    const supportGroup = markup.slice(supportStart)
    expect(applicationGroup).toContain('<strong>通用</strong>')
    expect(applicationGroup).toContain('<strong>外观</strong>')
    expect(applicationGroup).toContain('<strong>提醒</strong>')
    expect(applicationGroup).toContain('data-navigation-icon="sliders-horizontal"')
    expect(applicationGroup).toContain('data-navigation-icon="sun-moon"')
    expect(applicationGroup).toContain('data-navigation-icon="bell-ring"')
    expect(applicationGroup.indexOf('<strong>通用</strong>')).toBeLessThan(applicationGroup.indexOf('<strong>外观</strong>'))
    expect(applicationGroup.indexOf('<strong>外观</strong>')).toBeLessThan(applicationGroup.indexOf('<strong>提醒</strong>'))
    expect(capabilitiesGroup).toContain('<strong>Skills</strong>')
    expect(capabilitiesGroup).toContain('<strong>工具箱</strong>')
    expect(capabilitiesGroup).toContain('<strong>MCP</strong>')
    expect(capabilitiesGroup).toContain('<strong>智能体</strong>')
    expect(capabilitiesGroup).toContain('<strong>远程连接</strong>')
    expect(capabilitiesGroup).toContain('<strong>渠道</strong>')
    expect(capabilitiesGroup).toContain('data-navigation-icon="sparkles"')
    expect(capabilitiesGroup).toContain('data-navigation-icon="blocks"')
    expect(capabilitiesGroup).toContain('data-navigation-icon="cpu"')
    expect(capabilitiesGroup).toContain('data-navigation-icon="radio-tower"')
    expect(capabilitiesGroup.indexOf('<strong>智能体</strong>')).toBeLessThan(capabilitiesGroup.indexOf('<strong>MCP</strong>'))
    expect(capabilitiesGroup.indexOf('<strong>MCP</strong>')).toBeLessThan(capabilitiesGroup.indexOf('<strong>Skills</strong>'))
    expect(capabilitiesGroup.indexOf('<strong>Skills</strong>')).toBeLessThan(capabilitiesGroup.indexOf('<strong>工具箱</strong>'))
    expect(capabilitiesGroup.indexOf('<strong>工具箱</strong>')).toBeLessThan(capabilitiesGroup.indexOf('<strong>远程连接</strong>'))
    expect(capabilitiesGroup.indexOf('<strong>远程连接</strong>')).toBeLessThan(capabilitiesGroup.indexOf('<strong>渠道</strong>'))
    expect(supportGroup).toContain('<strong>诊断与修复</strong>')
    expect(supportGroup).toContain('<strong>运行监控</strong>')
    expect(supportGroup).toContain('<strong>关于与更新</strong>')
    expect(supportGroup).toContain('data-navigation-icon="chart-line"')
    expect(supportGroup).toContain('data-navigation-icon="stethoscope"')
    expect(supportGroup).toContain('data-navigation-icon="info"')
    expect(supportGroup.indexOf('<strong>运行监控</strong>')).toBeLessThan(supportGroup.indexOf('<strong>诊断与修复</strong>'))
    expect(supportGroup.indexOf('<strong>诊断与修复</strong>')).toBeLessThan(supportGroup.indexOf('<strong>关于与更新</strong>'))
    expect(markup).toContain('data-navigation-icon="arrow-left"')
    expect(markup).toContain('class="active" type="button" aria-current="page"')
    expect(markup).not.toContain('新对话')
    expect(markup).not.toContain('快速对话')
    expect(markup).not.toContain('Core')
  })

  it('maps each settings category to its corresponding right-side content', () => {
    const baseProps = {
      appearance: { ...DEFAULT_APPEARANCE, preference: 'system' as const, resolvedTheme: 'day' as const },
      health: null,
      agents: [],
      installations: [],
      busy: null,
      updates: testAppUpdatesController(),
      onDiagnosticsNavigate: () => undefined,
      onReload: async () => undefined,
      onAppearanceChange: async (preferences: import('@contracts').AppearancePreferences) => ({ ...preferences, resolvedTheme: 'day' as const })
    }
    const contentBySection: Record<Exclude<NavigationSettingsSection, 'memory'>, string> = {
      remote: '远程连接',
      general: '通用',
      skills: 'Skills',
      toolbox: '工具箱',
      mcp: 'MCP',
      runtime: '智能体',
      channels: '渠道',
      appearance: '外观',
      shortcuts: '快捷键',
      notifications: '提醒',
      archive: '归档',
      monitoring: '运行监控',
      diagnostics: '诊断与修复',
      about: '关于与更新'
    }
    for (const [section, heading] of Object.entries(contentBySection) as Array<[NavigationSettingsSection, string]>) {
      const markup = renderToStaticMarkup(createElement(SettingsView, { remoteConnection: createElement(RemoteConnectionStatus, { origin: 'http://fixture.invalid', state: 'live', onLogout: () => undefined }), preferencesApi: {} as GeneralPreferencesApi, ...baseProps, section,
        archiveContent: createElement('header', { className: 'settings-page-heading' }, createElement('h1', null, '归档'))
      }))
      if (section === 'shortcuts') {
        expect(markup).not.toContain('<h1>快捷键</h1>') // Desktop capability is required.
      } else if (section === 'mcp') {
        expect(markup).toContain(`<h1>${heading}<span>`)
        expect(markup.match(/class="capability-library-heading"/g)).toHaveLength(1)
      } else if (section === 'skills' || section === 'toolbox') {
        expect(markup).toContain(`<h1>${heading}</h1>`)
        expect(markup).toContain('class="rebuilt-skills-page"')
      } else {
        expect(markup).toContain(`<h1>${heading}</h1>`)
        expect(markup.match(/class="settings-page-heading"/g)).toHaveLength(1)
      }
      expect(markup).not.toContain('project-hero')
    }
  })

  it('keeps only lightweight in-app reminder settings', () => {
    const markup = renderToStaticMarkup(createElement(SettingsView, { preferencesApi: {} as GeneralPreferencesApi,
      appearance: { ...DEFAULT_APPEARANCE, preference: 'system', resolvedTheme: 'day' },
      health: null,
      agents: [],
      installations: [],
      busy: null,
      updates: testAppUpdatesController(),
      section: 'notifications',
      onDiagnosticsNavigate: () => undefined,
      onReload: async () => undefined,
      onAppearanceChange: async (preferences: import('@contracts').AppearancePreferences) => ({ ...preferences, resolvedTheme: 'day' as const })
    }))

    expect(markup).not.toContain('notification-center-link')
    expect(markup).not.toContain('打开通知中心')
    expect(markup).toContain('选择哪些事情会弹出提醒。')
    expect(markup).toContain('aria-label="应用内提醒设置"')
    expect(markup).toContain('正在读取提醒设置')
    expect(markup).not.toContain('关闭主开关时会保留四类选择')
    expect(markup).not.toContain('持久边界')
  })

  it('describes theme and reading controls in the shared Appearance header', () => {
    const markup = renderToStaticMarkup(createElement(SettingsView, { preferencesApi: {} as GeneralPreferencesApi,
      appearance: { ...DEFAULT_APPEARANCE, preference: 'night', resolvedTheme: 'night' },
      health: null,
      agents: [],
      installations: [],
      busy: null,
      updates: testAppUpdatesController(),
      section: 'appearance',
      onDiagnosticsNavigate: () => undefined,
      onReload: async () => undefined,
      onAppearanceChange: async (preferences: import('@contracts').AppearancePreferences) => ({ ...preferences, resolvedTheme: 'day' as const })
    }))

    expect(markup).toContain('主题、字号与阅读疏密。')
    expect(markup).not.toContain('当前 · Steel Night')
    expect(markup).not.toContain('当前呈现')
    expect(markup).not.toContain('已生效')
    expect(markup).not.toContain('当前视觉语言')
  })

  it('shows unknown status on every row after the first runtime read fails', () => {
    const markup = renderToStaticMarkup(createElement(RuntimeInstallationsPanel, {
      health: null, readFailed: true, installations: [], onReload: async () => undefined
    }))
    const rows = markup.match(/class="runtime-product-row"/g) ?? []
    expect(rows.length).toBeGreaterThan(0)
    expect(markup.match(/暂时无法确认/g)).toHaveLength(rows.length)
    expect(markup).not.toContain('正在检查…')
    expect(markup).not.toContain('尚无当前平台的智能体准入信息')
  })

  it('places the real Runtime rescan action in the shared page header', () => {
    const markup = renderToStaticMarkup(createElement(SettingsView, { preferencesApi: {} as GeneralPreferencesApi,
      appearance: { ...DEFAULT_APPEARANCE, preference: 'system', resolvedTheme: 'day' },
      health: null,
      agents: [],
      installations: [],
      busy: null,
      updates: testAppUpdatesController(),
      section: 'runtime',
      onDiagnosticsNavigate: () => undefined,
      onReload: async () => undefined,
      onAppearanceChange: async (preferences: import('@contracts').AppearancePreferences) => ({ ...preferences, resolvedTheme: 'day' as const })
    }))
    const headerEnd = markup.indexOf('</header>')
    const rescan = markup.indexOf('重新检测')
    const directory = markup.indexOf('智能体目录')

    expect(markup.match(/class="settings-page-heading"/g)).toHaveLength(1)
    expect(rescan).toBeGreaterThan(0)
    expect(rescan).toBeLessThan(headerEnd)
    expect(headerEnd).toBeLessThan(directory)
    expect(markup).toContain('<h1>智能体</h1>')
    expect(markup).toContain('安装并检查队员使用的智能体。')
    expect(markup).not.toContain('Cursor Agent')
    expect(markup).not.toContain('高级诊断与自定义启动入口')
  })

  it('keeps global project navigation and the brand-row search button on the members page', () => {
    const navigation = createElement(ThreadNavigation, {
      view: 'members',
      state: 'ready',
      currentProjectKey: 'directory:/repo',
      navigation: {
        schemaVersion: 3,
        throughGlobalSequence: 1,
        quickChat: { totalCount: 0, recentThreads: [] },
        projects: [{
          projectKey: 'directory:/repo',
          name: 'should-not-render',
          projectPath: '/repo',
          lastActivityAt: '2026-08-01T00:00:00Z',
          lastActivityGlobalSequence: 0,
          totalCount: 0,
          recentThreads: []
        }]
      },
      activeThreadId: null,
      onNewConversation: () => undefined,
      onMembers: () => undefined,
      onMemory: () => undefined,
      pendingMemoryCount: 0,
      onSettings: () => undefined,
      onOpenProject: () => undefined,
      onThread: () => undefined,
      onRemoveProject: async () => undefined,
      onRename: async () => undefined,
      onDelete: async () => undefined,
      onError: () => undefined
    })
    const markup = renderToStaticMarkup(navigation)
    const brandRow = markup.slice(markup.indexOf('class="unified-brand"'), markup.indexOf('<nav'))
    expect(brandRow).toContain('class="rail-search-button"')
    expect(brandRow).toContain('aria-label="搜索对话、使命和消息"')
    expect(brandRow).toContain('title="搜索（⌘K）"')
    expect(brandRow).toContain('data-navigation-icon="search"')
    expect(markup).not.toContain('conversation-jump')
    expect(markup).toContain('新对话')
    expect(markup).toContain('设置')
    expect(markup).toContain('should-not-render')
    expect(markup).toContain('id="projects-heading"')
    expect(markup).not.toContain('data-highlighted="true"')
    expect(markup.match(/class="project-select-row"[^>]+/g)?.every(row => !row.includes('aria-current'))).toBe(true)

    const shortcutLabel = vi.spyOn(shortcuts, 'useShortcutLabel')
    try {
      for (const [binding, title] of [['⌥S', '搜索（⌥S）'], ['', '搜索']]) {
        shortcutLabel.mockReturnValueOnce(binding)
        expect(renderToStaticMarkup(navigation)).toContain(`aria-label="搜索对话、使命和消息" title="${title}"`)
        expect(shortcutLabel).toHaveBeenCalledWith('jump', 'darwin')
      }
    } finally {
      shortcutLabel.mockRestore()
    }
  })

  it('disables the sidebar Project picker while navigation authority is loading', () => {
    const markup = renderToStaticMarkup(createElement(ThreadNavigation, {
      view: 'compose',
      state: 'loading',
      navigation: null,
      activeThreadId: null,
      onNewConversation: () => undefined,
      onMembers: () => undefined,
      onMemory: () => undefined,
      pendingMemoryCount: 0,
      onSettings: () => undefined,
      onOpenProject: () => undefined,
      onThread: () => undefined,
      onRemoveProject: async () => undefined,
      onRename: async () => undefined,
      onDelete: async () => undefined,
      onError: () => undefined
    }))

    expect(markup).toMatch(/aria-label="选择工作目录"[^>]*disabled=""/)
  })

  it('keeps an unready Default Lead selectable while warning that execution is blocked', () => {
    const profile = agentProfile()
    const unreadyProfile: AgentProfile = {
      ...profile,
      agentId: 'agent_1',
      displayName: '洛可',
      runtimeConfiguration: null,
      runtimeReadiness: { status: 'runtime_not_configured', blockers: [] }
    }
    const snapshot: ThreadSnapshot = {
      schemaVersion: 36,
      tasksEnabled: true,
      throughGlobalSequence: 1,
      thread: {
        id: 'camp-1', title: 'Lead 调整', activationState: 'active', projectBindingKind: 'quick_chat', projectPath: '/quick-chat',
        defaultLeadAgentId: 'agent_1',
        membershipGeneration: 1,
        version: 2, createdAt: '2026-07-22T00:00:00Z', updatedAt: '2026-07-22T00:00:00Z'
      },
      membershipReconciliations: [],
      members: [{
        agentId: 'agent_1', displayName: '洛可', teamRole: 'Lead',
        avatarRef: null, accent: '#D56A4A', membershipStatus: 'active', leaveRequestedAt: null, profilePresence: 'present', memberOrder: 0,
        isDefaultLead: true, version: 1
      }],
      tasks: [], messages: [], messageDeliveries: [], turns: [], agentRuns: [],
      contextManifests: [], executionEvidence: [], agentRunFileChanges: [],
      approvals: [], actions: [], timeline: []
    }
    const workspaceProps: Parameters<typeof ThreadWorkspace>[0] = {
      snapshot,
      projectName: null,
      agents: [unreadyProfile],
      busy: false,
      onSend: async () => undefined,
      onChangeLead: async () => undefined,
      onTasksChanged: async () => undefined,
      onResolveApproval: () => undefined,
      stopping: false,
      onStop: () => undefined,
      inspectorTab: 'members',
      executionPlacement: 'bottom',
      runtimeRecovery: {
        threadId: 'camp-1',
        targets: [{
          agentId: 'agent_1',
          blockerCode: 'runtime_not_configured'
        }]
      },
      onConfigureRuntime: () => undefined,
      onDismissRuntimeRecovery: () => undefined
    }
    const markup = renderToStaticMarkup(createElement(ThreadWorkspace, workspaceProps))
    const pendingMarkup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      ...workspaceProps,
      snapshot: {
        ...snapshot,
        thread: { ...snapshot.thread, activationState: 'pending' }
      }
    }))
    const readyMarkup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      ...workspaceProps,
      agents: [{
        ...unreadyProfile,
        runtimeReadiness: { status: 'ready', blockers: [] }
      }]
    }))
    const mobileMarkup = renderToStaticMarkup(createElement(
      MobileLayoutProvider,
      { value: true, children: createElement(ThreadWorkspace, workspaceProps) }
    ))

    expect(markup).toContain('给 洛可 发消息')
    expect(markup).toContain('发消息，输入 @ 可引用会话、使命或文件')
    expect(markup).not.toContain('默认由队长 @洛可 接收')
    expect(markup).toContain('class="empty-camp-welcome camp-home-welcome"')
    expect(markup).toContain('想先做些什么？')
    expect(markup).not.toContain('class="empty-camp-mark"')
    expect(pendingMarkup).toContain('想先做些什么？')
    expect(pendingMarkup).not.toContain('开始一段新对话')
    expect(pendingMarkup).not.toContain('新对话草稿')
    expect(pendingMarkup).not.toContain('当前只是一份草稿。')
    expect(markup).toContain('快速对话')
    expect(markup).toContain('队长洛可')
    expect(markup).toContain('1 位队员')
    expect(markup).not.toContain('负责人 · 洛可')
    expect(markup).not.toContain('1 位队员已在队')
    expect(markup).toContain('智能体不可用')
    expect(markup).toContain('class="camp-home-runtime"')
    expect(readyMarkup).not.toContain('class="camp-home-runtime"')
    expect(markup).toContain('先了解项目')
    expect(markup).toContain('梳理步骤')
    expect(markup).toContain('检查工作区')
    expect(markup).not.toContain('读取项目结构并给出可靠的起步建议。')
    expect(mobileMarkup).toContain('class="empty-camp-welcome mobile-empty-camp-welcome"')
    expect(mobileMarkup).toContain('开始这段协作')
    expect(mobileMarkup).toContain('>起步建议</span>')
    expect(mobileMarkup).toContain('aria-expanded="false"')
    expect(mobileMarkup).not.toContain('class="empty-camp-mark"')
    expect(mobileMarkup).not.toContain('class="camp-home-context"')
    expect(mobileMarkup).not.toContain('class="camp-home-actions"')
    expect(mobileMarkup).not.toContain('读取项目结构并给出可靠的起步建议。')
    expect(mobileMarkup).not.toContain('先了解项目')
    expect(markup).toContain('>队员</span><small>1</small>')
    expect(markup).not.toContain('camp-lead-picker')
    expect(markup).toContain('>队长</small>')
    expect(markup).not.toContain('默认负责人 · 洛可')
    expect(markup).toContain('1 位在队 · 0 位暂离')
    expect(markup).not.toContain('上下文投递')
    expect(markup).not.toContain('AgentRun 上下文投递清单')
    expect(markup).not.toContain('value="approvals"')
    expect(markup).not.toContain('当前 Thread 上下文')
    expect(markup).toContain('消息未发送')
    expect(markup).toContain('1 位目标队员暂时不可执行')
    expect(markup).toContain('当前输入已保留')
    expect(markup).toContain('尚未配置智能体')
    expect(markup).toContain('配置洛可的智能体')
    expect(markup.indexOf('class="runtime-recovery-dock"')).toBeLessThan(markup.indexOf('class="composer"'))
    expect(markup).toMatch(
      /<div class="composer-actions"><span class="composer-hint"><span class="sr-only">Enter 发送，Shift\+Enter 换行<\/span><span class="composer-hint-visual" aria-hidden="true"><kbd>↵<\/kbd><span>发送<\/span><span class="composer-hint-separator">·<\/span><kbd>⇧↵<\/kbd><span>换行<\/span><\/span><\/span><button class="composer-primary-action is-send"/
    )
    expect(markup).toContain('aria-label="发送消息"')
    expect(markup).not.toContain('<span class="composer-hint">Enter</span>')
    expect(markup).not.toContain('agent_run.runtime_not_ready')
    expect(markup).not.toContain('agent_1')
    expect(markup).not.toContain('Runtime')
  })

  it('turns runtime admission rejection into a scoped composer recovery', () => {
    const result = {
      commandId: 'command-runtime-recovery',
      commandType: 'thread.message.send',
      status: 'rejected' as const,
      code: 'agent_run.runtime_not_ready',
      payload: {
        agentId: 'agent_2',
        conversationId: 'conversation-1',
        blockerCode: 'runtime_authentication_required',
        detail: 'raw runtime detail'
      },
      resultEntity: null,
      recordedAt: '2026-08-06T00:00:00Z'
    }

    expect(runtimeRecoveryFromCommandResult('camp-1', result)).toEqual({
      threadId: 'camp-1',
      targets: [{
        agentId: 'agent_2',
        blockerCode: 'runtime_authentication_required'
      }]
    })
    expect(commandFailureMessage(result)).toBe('目标队员的智能体暂不可用。')
    const unknown = { ...result, code: 'fixture.internal', payload: { message: 'Internal error detail' } }
    for (const fallback of ['队员未加入。', '会话未创建。', '草稿未清除。', '消息未发送。', '撤回未完成。']) {
      expect(commandFailureMessage(unknown, fallback)).toBe(fallback)
    }
    expect(runtimeRecoveryFromCommandResult('camp-1', {
      ...result,
      code: 'camp_message.no_addressable_member'
    })).toBeNull()
    expect(runtimeRecoveryFromCommandResult('camp-1', {
      ...result,
      payload: { blockerCode: 'runtime_not_configured' }
    })).toBeNull()
    expect(commandFailureMessage({ ...result, code: 'reply_recipient_required' }))
      .toBe('原作者当前不可接收，请选择其他成员。')
    expect(commandFailureMessage({ ...result, code: 'mention_target_unavailable' }))
      .toBe('消息未发送：一位收件人当前不可接收，请重新选择。')
    expect(commandFailureMessage({ ...result, code: 'camp_message.invalid_reply' }))
      .toBe('消息未发送：引用的消息当前不可用。请取消引用后重试。')
  })

  it('summarizes empty Thread runtime readiness without inventing Ready state', () => {
    const member = {
      agentId: 'agent_1', displayName: '洛可', teamRole: 'Lead',
      avatarRef: null, accent: '#D56A4A', membershipStatus: 'active' as const, leaveRequestedAt: null,
      profilePresence: 'present' as const, memberOrder: 0, isDefaultLead: true,
      version: 1
    }
    const ready = {
      ...agentProfile(),
      agentId: member.agentId,
      runtimeReadiness: { status: 'ready' as const, blockers: [] }
    }
    const unready = {
      ...ready,
      agentId: 'agent_2',
      runtimeReadiness: { status: 'needs_attention' as const, blockers: [] }
    }
    const secondMember = {
      ...member,
      agentId: unready.agentId,
      displayName: '沐瓦',
      isDefaultLead: false,
      memberOrder: 1
    }

    expect(emptyThreadRuntimeSummary([member], [])).toBe('正在检查智能体…')
    expect(emptyThreadRuntimeSummary([member], [ready])).toBe('智能体可用')
    expect(emptyThreadRuntimeSummary([member, secondMember], [ready, unready])).toBe('1/2 个智能体可用')
    expect(emptyThreadRuntimeSummary([{ ...member, profilePresence: 'away' }], [ready])).toBe('暂无在队的队员')
  })

  it('projects current Thread members and admits only present members as Default Lead', () => {
    const present: ThreadSnapshot['members'][number] = {
      agentId: 'agent_present', displayName: '洛可', teamRole: '协调',
      avatarRef: null, accent: '#D56A4A', membershipStatus: 'active', leaveRequestedAt: null,
      profilePresence: 'present', memberOrder: 2, isDefaultLead: true, version: 1
    }
    const away: ThreadSnapshot['members'][number] = {
      ...present,
      agentId: 'agent_away', displayName: '沐瓦', membershipStatus: 'active',
      profilePresence: 'away', memberOrder: 1, isDefaultLead: false
    }
    const leaving: ThreadSnapshot['members'][number] = {
      ...present,
      agentId: 'agent_leaving', displayName: '栖鹿', leaveRequestedAt: '2026-08-11T00:00:00Z',
      memberOrder: 3, isDefaultLead: false
    }
    const removed: ThreadSnapshot['members'][number] = {
      ...present,
      agentId: 'agent_removed', displayName: '已移除', profilePresence: 'removed',
      memberOrder: 0, isDefaultLead: false
    }
    const left: ThreadSnapshot['members'][number] = {
      ...present,
      agentId: 'agent_left', displayName: '已离开', membershipStatus: 'left',
      memberOrder: 4, isDefaultLead: false
    }

    expect(campInspectorMembers([present, removed, left, leaving, away]).map((member) => member.agentId)).toEqual([
      'agent_away',
      'agent_present',
      'agent_leaving'
    ])
    expect(campMemberIsLeadEligible(present)).toBe(true)
    expect(campMemberIsLeadEligible(away)).toBe(false)
    expect(campMemberIsLeadEligible(leaving)).toBe(false)
    expect(campMemberIsLeadEligible(left)).toBe(false)
  })

  it('keeps the Thread composer interactive when reconciliation leaves no Default Lead', () => {
    const profile: AgentProfile = {
      ...agentProfile(),
      agentId: 'agent_1',
      displayName: '洛可',
      presence: 'away'
    }
    const snapshot: ThreadSnapshot = {
      schemaVersion: 36,
      tasksEnabled: true,
      throughGlobalSequence: 1,
      thread: {
        id: 'camp-empty', title: '暂无可用队员', activationState: 'active', projectBindingKind: 'quick_chat', projectPath: '/quick-chat',
        defaultLeadAgentId: null,
        membershipGeneration: 1,
        version: 2, createdAt: '2026-07-27T00:00:00Z', updatedAt: '2026-07-27T00:00:00Z'
      },
      membershipReconciliations: [],
      members: [{
        agentId: profile.agentId, displayName: profile.displayName, teamRole: 'Lead',
        avatarRef: null, accent: '#D56A4A', membershipStatus: 'active', leaveRequestedAt: null, profilePresence: 'away', memberOrder: 0,
        isDefaultLead: false, version: 1
      }],
      tasks: [], messages: [], messageDeliveries: [], turns: [], agentRuns: [],
      contextManifests: [], executionEvidence: [], agentRunFileChanges: [],
      approvals: [], actions: [], timeline: []
    }
    const markup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      snapshot,
      projectName: null,
      agents: [profile],
      busy: false,
      onSend: async () => undefined,
      onChangeLead: async () => undefined,
      onTasksChanged: async () => undefined,
      onResolveApproval: () => undefined,
      stopping: false,
      onStop: () => undefined
    }))

    expect(markup).toContain('给 默认负责人 发消息')
    expect(markup).toMatch(/id="camp-message"[^>]*contentEditable="true"|contentEditable="true"[^>]*id="camp-message"/)
    expect(markup).not.toMatch(/id="camp-message"[^>]*\sdisabled(?:=|\s|>)/)
    expect(commandFailureMessage({
      commandId: 'command-1',
      commandType: 'thread.message.send',
      status: 'rejected',
      code: 'camp_message.no_addressable_member',
      payload: { message: 'Execution request requires at least one addressable Agent' },
      resultEntity: null,
      recordedAt: '2026-07-27T00:00:00Z'
    })).toBe('当前无可用队员。')
  })

  it('renders a copy action and routes one long-lived execution entry per Agent', () => {
    const profile = {
      ...agentProfile(),
      agentId: 'agent_2',
      displayName: '沐瓦',
      runtimeReadiness: { status: 'ready' as const, blockers: [] }
    }
    const snapshot: ThreadSnapshot = {
      schemaVersion: 36,
      tasksEnabled: true,
      throughGlobalSequence: 3,
      thread: {
        id: 'camp-live', title: '实现功能', activationState: 'active', projectBindingKind: 'directory', projectPath: '/repo',
        defaultLeadAgentId: 'agent_2',
        membershipGeneration: 1,
        version: 1, createdAt: '2026-07-28T05:00:00Z', updatedAt: '2026-07-28T05:01:00Z'
      },
      membershipReconciliations: [],
      members: [{
        agentId: 'agent_2', displayName: '沐瓦', teamRole: '开发者',
        avatarRef: null, accent: '#39777a', membershipStatus: 'active', leaveRequestedAt: null, profilePresence: 'present',
        memberOrder: 0, isDefaultLead: true, version: 1
      }],
      tasks: [],
      messageDeliveries: [],
      messages: [{
    quotes: [],
        withdrawn: false, canWithdraw: false, version: 1,
        id: 'message-user', sequence: 1, timelineGlobalSequence: 1,
        authorType: 'user', authorId: 'local_user',
        sourceAgentRunId: null, body: '请 @沐瓦 实现复制。',
        content: [
          { kind: 'text', text: '请 ' },
          { kind: 'member_mention', agentId: 'agent_2' },
          { kind: 'text', text: ' 实现复制。' }
        ],
        addressMode: 'explicit',
        attachments: [],
        addressedAgentIds: ['agent_2'], replyToThreadMessageId: null,
        threadTurnId: 'turn-1', presentation: null, createdAt: '2026-07-28T05:00:00Z'
      }],
      turns: [{
        id: 'turn-1', triggerType: 'camp_message', triggerId: 'message-user', status: 'running',
        cancelRequestedAt: null, aggregateReasonCode: null, executionBudget: TEST_EXECUTION_BUDGET,
        version: 1, createdAt: '2026-07-28T05:00:00Z',
        updatedAt: '2026-07-28T05:01:00Z', endedAt: null
      }],
      agentRuns: [{
        id: 'run-muwa', threadTurnId: 'turn-1', conversationId: 'conversation-muwa',
        inputMessageIds: ['message-user'], anchorMessageId: 'message-user',
        agentId: 'agent_2', taskId: null, responsibilityKey: 'direct:agent_2',
        responsibilityGeneration: 0, purpose: '实现复制',
        completionRole: 'required', status: 'running', waitReason: null, cancelRequestedAt: null, cancelReasonCode: null, cancelAcknowledgedAt: null, executionEpoch: 1,
        terminalResolutionSource: null, terminalReasonCode: null,
        failure: null,
        runtimeModel: null,
        permissionSemantics: 'runtime_managed_v2', invocationKind: 'direct', triggerDeliveryGeneration: 0,
        a2aParentAgentRunId: null, a2aRootAgentRunId: null, a2aDepth: 0,
        executionEvidenceCount: 3,
        executionEvidenceChangeSequence: 3,
        hasUnsettledExternalEffects: false,
        workspace: { path: '/repo' }, startingGitObservation: null, endingGitObservation: null,
        version: 2,
        createdAt: '2026-07-28T05:00:00Z', startedAt: '2026-07-28T05:00:01Z',
        endedAt: null, updatedAt: '2026-07-28T05:01:00Z'
      }],
      contextManifests: [],
      executionEvidence: [{
        id: 'evidence-1', agentRunId: 'run-muwa', executionEpoch: 1, sequence: 1,
        eventType: 'agent.reasoning.summary.delta', kind: 'reasoning_summary', phase: 'updated',
        payload: { itemId: 'reasoning-1', delta: '先检查消息组件。' }, contentBlobId: 'blob-reasoning', contentByteCount: 42,
        isTruncated: true, occurredAt: '2026-07-28T05:00:02Z'
      }, {
        id: 'evidence-2', agentRunId: 'run-muwa', executionEpoch: 1, sequence: 2,
        eventType: 'activity.completed', kind: 'reasoning_summary', phase: 'completed',
        payload: { item: { id: 'reasoning-1', type: 'reasoning', status: 'completed' } },
        contentBlobId: null, contentByteCount: 96, isTruncated: false,
        occurredAt: '2026-07-28T05:00:03Z'
      }, {
        id: 'evidence-3', agentRunId: 'run-muwa', executionEpoch: 1, sequence: 3,
        eventType: 'activity.started', kind: 'command', phase: 'started',
        payload: { item: { id: 'command-1', type: 'commandExecution', command: 'pnpm test', status: 'inProgress' } },
        canonical: canonicalActivity('command-1', {
          activityDomain: 'shell', semanticKind: 'shell.execute',
          presentationHint: '执行 Shell 命令', phase: 'started', outcome: 'unknown',
          sourceEvidenceIds: ['evidence-3'], firstEvidenceSequence: 3,
          lastEvidenceSequence: 3
        }),
        contentBlobId: null, contentByteCount: 120, isTruncated: false,
        occurredAt: '2026-07-28T05:00:04Z'
      }],
      agentRunFileChanges: [], approvals: [], actions: [], timeline: []
    }
    const historicalRun = {
      ...snapshot.agentRuns[0],
      id: 'run-muwa-history',
      threadTurnId: null,
      purpose: 'Handle the claimed Thread message batch',
      invocationKind: 'batch' as const,
      status: 'succeeded' as const,
      executionEvidenceCount: 0,
      executionEvidenceChangeSequence: 0,
      createdAt: '2026-07-28T04:30:00Z',
      startedAt: '2026-07-28T04:30:01Z',
      endedAt: '2026-07-28T04:31:00Z',
      updatedAt: '2026-07-28T04:31:00Z'
    }
    const groupedSnapshot = {
      ...snapshot,
      agentRuns: [historicalRun, ...snapshot.agentRuns]
    }
    const processes = agentExecutionProcesses(groupedSnapshot.agentRuns)
    expect(processes).toHaveLength(1)
    expect(processes[0].agentId).toBe('agent_2')
    expect(processes[0].runs.map((run) => run.id)).toEqual(['run-muwa-history', 'run-muwa'])
    expect(preferredAgentProcessRun(processes[0].runs)?.id).toBe('run-muwa')
    expect(runningAgentRunForWorkspaceEntry(groupedSnapshot.agentRuns)?.id).toBe('run-muwa')
    expect(runningAgentRunForWorkspaceEntry([
      { ...historicalRun, status: 'waiting' },
      historicalRun
    ])).toBeNull()
    expect(runningAgentRunForWorkspaceEntry([
      snapshot.agentRuns[0],
      {
        ...snapshot.agentRuns[0],
        id: 'run-muwa-newer',
        createdAt: '2026-07-28T05:30:00Z'
      }
    ])?.id).toBe('run-muwa-newer')
    expect(executionWorkspaceEntrySelection([
      snapshot.agentRuns[0],
      {
        ...snapshot.agentRuns[0],
        id: 'run-muwa-newer',
        createdAt: '2026-07-28T05:30:00Z'
      }
    ])).toMatchObject({
      selectedAgentId: '__execution_overview__',
      focusedRun: { id: 'run-muwa-newer' }
    })
    expect(executionWorkspaceEntrySelection([
      { ...historicalRun, status: 'waiting' },
      historicalRun
    ])).toBeNull()
    expect(executionDisclosureOpenAfterActivity(true, false)).toBe(true)
    expect(executionDisclosureOpenAfterActivity(false, true)).toBe(true)
    expect(executionDisclosureOpenAfterActivity(false, false)).toBe(false)
    expect(executionDisclosureIsLiveOpen('running', true, false)).toBe(true)
    expect(executionDisclosureIsLiveOpen('running', false, false)).toBe(false)
    expect(executionDisclosureIsLiveOpen('queued', true, true)).toBe(false)
    expect(agentRunCountsAsExecuting({ status: 'waiting', waitReason: 'runtime_recovery' })).toBe(true)
    expect(agentRunCountsAsExecuting({ status: 'waiting', waitReason: 'recovery_blocked' })).toBe(false)
    expect(agentRunCountsAsExecuting({
      status: 'waiting', waitReason: 'network_recovery_blocked'
    })).toBe(false)

    const submittedFirstRun = {
      ...snapshot.agentRuns[0],
      id: 'run-submitted-first',
      agentId: 'agent_3',
      threadTurnId: 'turn-submitted',
      inputMessageIds: ['message-submitted'],
      status: 'queued' as const,
      createdAt: '2026-07-28T06:00:00Z'
    }
    const submittedSecondRun = {
      ...snapshot.agentRuns[0],
      id: 'run-submitted-second',
      threadTurnId: 'turn-submitted',
      status: 'queued' as const,
      createdAt: '2026-07-28T06:00:00Z'
    }
    const submittedRuns = [submittedSecondRun, submittedFirstRun]
    const waitingDelivery: MessageDeliveryView = {
      id: 'delivery-waiting-1',
      messageId: 'message-waiting-1',
      threadTurnId: null,
      taskId: null,
      recipientAgentId: 'agent_2',
      recipientMembershipVersionAtAdmission: 1,
      status: 'waiting',
      dispatchPhase: 'never_attempted',
      waitCondition: null,
      dispatchAttemptCount: 0,
      retryGeneration: 0,
      contextManifestId: null,
      targetAgentRunId: null,
      manualInterventionRequired: false,
      failureCode: null,
      version: 1,
      createdAt: '2026-07-28T06:02:00Z',
      updatedAt: '2026-07-28T06:02:00Z',
      endedAt: null,
      deliveryKind: 'public_a2a',
      dispatchDisposition: 'dispatch',
      completionRole: null,
      gatherId: null,
      gatherDispatchDeliveryId: null,
      recipientCanonicalPosition: 0,
      edgeKind: 'forward',
      targetParentAgentRunId: null,
      returnToAgentRunId: null
    }
    const secondWaitingDelivery: MessageDeliveryView = {
      ...waitingDelivery,
      id: 'delivery-waiting-2',
      messageId: 'message-waiting-2',
      createdAt: '2026-07-28T06:03:00Z',
      updatedAt: '2026-07-28T06:03:00Z'
    }
    expect(agentExecutionProcesses([], [waitingDelivery])).toMatchObject([{
      agentId: 'agent_2',
      runs: [],
      waitingDeliveries: [{ id: 'delivery-waiting-1' }]
    }])
    const queueProcess = { agentId: 'agent_2', runs: [], waitingDeliveries: [waitingDelivery] }
    expect(executionDeliveryQueuePresentation(queueProcess)).toMatchObject({ label: '', detail: null, blocked: false })
    expect(executionDeliveryQueuePresentation(queueProcess, queueProcess.agentId, true))
      .toMatchObject({ label: '排队中', detail: null, blocked: false })
    const previousRun = { ...snapshot.agentRuns[0], agentId: 'agent_2' }
    expect(executionDeliveryQueuePresentation({ ...queueProcess, runs: [previousRun] }))
      .toMatchObject({ label: '排队中', detail: '等待上一轮完成', blocked: true })
    const cleanupRun = { ...previousRun, status: 'cancelled' as const, cancelRequestedAt: '2020-01-01T00:00:00Z', cancelAcknowledgedAt: null }
    expect(executionDeliveryQueuePresentation({ ...queueProcess, runs: [cleanupRun] }))
      .toMatchObject({ label: '', detail: null, blocked: false })
    expect(executionDeliveryQueuePresentation({
      ...queueProcess, runs: [cleanupRun],
      waitingDeliveries: [{ ...waitingDelivery, status: 'pending', waitCondition: 'target_busy' }]
    })).toMatchObject({ label: '排队中', detail: null, blocked: true })
    expect(executionDeliveryQueuePresentation({ ...queueProcess, runs: [{ ...cleanupRun, cancelAcknowledgedAt: '2020-01-01T00:00:01Z' }] }))
      .toMatchObject({ label: '', blocked: false })
    // Overview / private history cannot supply another member's queue copy.
    expect(executionDeliveryQueuePresentation({ ...queueProcess, runs: [{ ...previousRun, agentId: 'other' }, { ...previousRun, invocationKind: 'single_chat' }] }))
      .toMatchObject({ label: '', blocked: false })
    expect(deliveryWaitsForPreviousRun({ ...waitingDelivery, requestedMode: 'steer' }, [previousRun])).toBe(false)
    expect(deliveryWaitsForPreviousRun({ ...waitingDelivery, status: 'settled', waitCondition: 'target_busy' }, [previousRun])).toBe(false)
    expect(executionDeliveryQueueBatches([secondWaitingDelivery, waitingDelivery])).toMatchObject([{
      agentId: 'agent_2',
      messageIds: ['message-waiting-1', 'message-waiting-2']
    }])
    expect(executionDeliveryQueueBatches([
      { ...waitingDelivery, messageSequence: 3 },
      { ...secondWaitingDelivery, messageSequence: 1 },
      { ...secondWaitingDelivery, id: 'middle', messageId: 'middle', messageSequence: 2 }
    ])).toMatchObject([{ messageIds: ['message-waiting-2', 'middle', 'message-waiting-1'] }])
    expect(executionDeliveryQueueBatches([{
      ...waitingDelivery,
      dispatchDisposition: 'gather_captured'
    }])).toEqual([])
    expect(executionRunInputMessageIds({
      ...submittedSecondRun,
      inputMessageIds: ['message-waiting-1', 'message-waiting-2'],
      anchorMessageId: 'message-waiting-2'
    }, snapshot.turns)).toEqual(['message-waiting-1', 'message-waiting-2'])
    const noticeRun = {
      ...submittedSecondRun,
      inputMessageIds: ['internal-notice'],
      anchorMessageId: 'internal-notice',
      sourceMessageIds: ['original'],
      inputPreviews: {
        'internal-notice': { summary: 'Private failure notice', deleted: false },
        original: { summary: 'Public original message', deleted: false }
      }
    }
    expect(executionRunInputMessageIds(noticeRun, snapshot.turns)).toEqual(['original'])
    const reference = renderToStaticMarkup(createElement(ConversationRunSource, {
      run: noticeRun, messages: new Map<string, ThreadMessageView>(), members: snapshot.members,
      loading: null, error: null, unavailable: new Set<string>(), text: source => source.body,
      onReveal: () => undefined
    }))
    expect(reference).toContain('Public original message')
    expect(reference).not.toContain('Private failure notice')
    expect(firstSubmittedAgentRun({
      deliveryIds: ['delivery-1', 'delivery-2'],
      agentRunIds: ['run-submitted-first', 'run-submitted-second'],
      addressedAgentIds: ['agent_3', 'agent_2']
    }, submittedRuns)?.id).toBe('run-submitted-first')
    expect(firstSubmittedAgentRun({
      threadMessageId: 'message-submitted',
      deliveryIds: ['delivery-1', 'delivery-2'],
      agentRunIds: [],
      addressedAgentIds: ['agent_3', 'agent_2']
    }, submittedRuns)?.id).toBe('run-submitted-first')
    expect(isViewingNonTerminalAgentRun('agent_2', 'run-muwa', groupedSnapshot.agentRuns))
      .toBe(true)
    expect(isViewingNonTerminalAgentRun('agent_2', 'run-muwa-history', groupedSnapshot.agentRuns))
      .toBe(false)
    expect(isViewingNonTerminalAgentRun(null, 'run-muwa', groupedSnapshot.agentRuns))
      .toBe(false)
    expect(isViewingNonTerminalAgentRun(
      '__execution_overview__',
      null,
      groupedSnapshot.agentRuns
    )).toBe(true)
    expect(taskCreationBlocksSubmittedRunAutoFocus(true, true, 'tasks')).toBe(true)
    expect(taskCreationBlocksSubmittedRunAutoFocus(true, true, 'members')).toBe(false)
    expect(taskCreationBlocksSubmittedRunAutoFocus(true, true, 'execution')).toBe(false)
    expect(taskCreationBlocksSubmittedRunAutoFocus(true, false, 'tasks')).toBe(false)
    expect(taskCreationBlocksSubmittedRunAutoFocus(false, true, 'tasks')).toBe(false)
    expect(executionConsoleIsVisible('bottom', false, 'tasks')).toBe(true)
    expect(executionConsoleIsVisible('inspector', true, 'execution')).toBe(true)
    expect(executionConsoleIsVisible('inspector', true, 'tasks')).toBe(false)
    expect(executionConsoleIsVisible('inspector', false, 'execution')).toBe(false)
    expect(executionConsoleIsVisible('right', false, 'tasks', true)).toBe(true)
    expect(executionConsoleIsVisible('right', true, 'execution', false)).toBe(false)
    expect(executionPlacementChangeShouldStart('bottom', 'inspector', false)).toBe(true)
    expect(executionPlacementChangeShouldStart('bottom', 'inspector', true)).toBe(false)
    expect(executionPlacementChangeShouldStart('bottom', 'bottom', false)).toBe(false)
    expect(executionPlacementSaveFailureMessage('bottom')).toBe('未能保存，仍在底部。')
    expect(executionPlacementSaveFailureMessage('right')).toBe('未能保存，仍在右侧。')
    expect(executionPlacementSaveFailureMessage('inspector')).toBe('未能保存，仍在详情浮层。')
    expect(executionEmptyStateShouldRender(0, 0, true)).toBe(true)
    expect(executionEmptyStateShouldRender(0, 1, true)).toBe(false)
    expect(executionEmptyStateShouldRender(0, 0, false)).toBe(false)
    expect(executionDrawerIsNearBottom(648, 1_000, 320)).toBe(true)
    expect(executionDrawerIsNearBottom(647, 1_000, 320)).toBe(false)
    expect(executionDrawerHeightBounds(600, 54, 920)).toEqual({ min: 160, max: 434 })
    expect(executionDrawerHeightBounds(260, 54, 700)).toEqual({ min: 141, max: 141 })
    expect(defaultExecutionDrawerMaxHeight(1_440, 920, { min: 160, max: 434 })).toBe(320)
    expect(defaultExecutionDrawerMaxHeight(1_040, 700, { min: 160, max: 334 })).toBe(210)
    expect(clampExecutionDrawerHeight(300, { min: 160, max: 280 })).toBe(280)
    expect(clampExecutionDrawerHeight(120, { min: 160, max: 280 })).toBe(160)
    expect(executionDrawerHeightFromStoredValue('312.4')).toBe(312)
    expect(executionDrawerHeightFromStoredValue('47')).toBeNull()
    expect(executionDrawerHeightFromStoredValue('not-a-height')).toBeNull()
    expect(campConversationViewFromStoredValue('conversation')).toBe('conversation')
    expect(campConversationViewFromStoredValue('world')).toBe('world')
    expect(campConversationViewFromStoredValue(null)).toBe('world')

    const workspaceProps: Parameters<typeof ThreadWorkspace>[0] = {
      snapshot: groupedSnapshot,
      executionAutoOpen: true,
      executionPlacement: 'bottom',
      projectName: 'Rovai',
      agents: [profile],
      liveRuntimeEvents: [{
        id: 'live-2', agentRunId: 'run-muwa', eventType: 'agent.text.delta',
        payload: { itemId: 'message-1', delta: '正在补充复制入口。' },
        createdAt: '2026-07-28T05:00:03Z'
      }],
      busy: false,
      onSend: async () => undefined,
      onChangeLead: async () => undefined,
      onTasksChanged: async () => undefined,
      onResolveApproval: () => undefined,
      stopping: false,
      onStop: () => undefined
    }
    const markup = renderToStaticMarkup(createElement(ThreadWorkspace, workspaceProps))
    const manualExecutionMarkup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      ...workspaceProps, executionAutoOpen: false
    }))
    expect(manualExecutionMarkup).not.toContain('class="execution-drawer execution-drawer-bottom')
    expect(manualExecutionMarkup).toContain('data-presence-run="run-muwa"')
    const suppressedMissionDrawerMarkup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      ...workspaceProps,
      missionBoard: createElement('section', null, 'Mission board'),
      suppressExecutionAutoOpen: true
    }))
    const queuedMarkup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      ...workspaceProps,
      snapshot: {
        ...snapshot,
        agentRuns: [{
          ...snapshot.agentRuns[0],
          status: 'queued',
          startedAt: null,
          updatedAt: '2026-07-28T05:00:00Z'
        }]
      },
      liveRuntimeEvents: []
    }))
    const secondInputMessage: ThreadMessageView = {
      ...snapshot.messages[0],
      id: 'message-waiting-1',
      sequence: 2,
      timelineGlobalSequence: 2,
      body: '补充第一条排队输入。',
      content: [{ kind: 'text', text: '补充第一条排队输入。' }],
      threadTurnId: null,
      createdAt: '2026-07-28T06:02:00Z'
    }
    const thirdInputMessage: ThreadMessageView = {
      ...secondInputMessage,
      id: 'message-waiting-2',
      sequence: 3,
      timelineGlobalSequence: 3,
      body: '补充第二条排队输入。',
      content: [{ kind: 'text', text: '补充第二条排队输入。' }],
      createdAt: '2026-07-28T06:03:00Z'
    }
    const waitingQueueMarkup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      ...workspaceProps,
      snapshot: {
        ...snapshot,
        messages: [...snapshot.messages, secondInputMessage, thirdInputMessage],
        messageDeliveries: [waitingDelivery, secondWaitingDelivery]
      }
    }))
    const waitingOverHistoryMarkup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      ...workspaceProps,
      snapshot: {
        ...snapshot,
        messages: [...snapshot.messages, secondInputMessage, thirdInputMessage],
        messageDeliveries: [waitingDelivery, secondWaitingDelivery],
        agentRuns: [historicalRun],
        executionEvidence: []
      }
    }))
    const batchedRunMarkup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      ...workspaceProps,
      snapshot: {
        ...snapshot,
        messages: [...snapshot.messages, secondInputMessage],
        agentRuns: [{
          ...snapshot.agentRuns[0],
          inputMessageIds: ['message-user', 'message-waiting-1'],
          anchorMessageId: 'message-waiting-1'
        }]
      }
    }))
    const failedReceiptMarkup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      ...workspaceProps,
      snapshot: {
        ...snapshot,
        agentRuns: [{
          ...snapshot.agentRuns[0],
          status: 'failed',
          startedAt: '2026-07-28T05:00:01Z',
          endedAt: '2026-07-28T05:00:05Z',
          updatedAt: '2026-07-28T05:00:05Z'
        }]
      },
      liveRuntimeEvents: []
    }))
    const failedHistoryMarkup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      ...workspaceProps,
      snapshot: {
        ...groupedSnapshot,
        agentRuns: [{ ...historicalRun, status: 'failed' }, ...snapshot.agentRuns]
      }
    }))
    const disabledMapMarkup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      ...workspaceProps,
      worldMapEnabled: false
    }))

    expect(markup).toContain('aria-label="复制这条消息"')
    expect(markup).not.toContain('aria-label="回复这条消息"')
    expect(markup).toContain('发消息，输入 @ 可引用会话、使命或文件')
    expect(markup).toContain('title="复制"')
    expect(markup).not.toContain('>复制</button>')
    expect(markup).not.toContain('d="M16.7 17.3H10l-4.2 3.1v-3.1h-.7a2.6 2.6 0 0 1-2.6-2.6V7.6A2.6 2.6 0 0 1 5.1 5h11.8a2.6 2.6 0 0 1 2.6 2.6v2.2"')
    expect(markup).not.toContain('d="m15.2 9.2-3.6 3.5 3.6 3.5"')
    expect(markup).not.toContain('class="user-message-receipt-row"')
    expect(queuedMarkup).not.toContain('class="user-message-receipt-row"')
    expect(waitingQueueMarkup).toContain('data-delivery-queue-agent-id="agent_2"')
    expect(waitingQueueMarkup).toContain('aria-label="查看排队消息的 2 条输入"')
    expect(waitingQueueMarkup).toContain('d="m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 17l10 5 10-5"')
    expect(waitingQueueMarkup).toContain('class="execution-input-locate-icon"')
    expect(waitingQueueMarkup).toMatch(
      /<h3 class="execution-run-heading"><button class="execution-run-toggle"[\s\S]*?<\/button><\/h3><button class="execution-batch-count"/
    )
    expect(waitingOverHistoryMarkup).toContain('aria-label="打开沐瓦的执行过程"')
    expect(waitingOverHistoryMarkup).not.toContain('aria-label="打开沐瓦的执行过程，')
    expect(batchedRunMarkup).toContain('aria-label="查看本次执行的 2 条输入"')
    expect(batchedRunMarkup).toContain('class="execution-batch-count"')
    expect(failedReceiptMarkup).not.toContain('未完成 · 1')
    expect(failedHistoryMarkup).not.toContain('项失败待处理')
    expect(markup).toContain('class="message-actions" role="group" aria-label="消息操作"')
    expect(markup.indexOf('class="message-action-time"'))
      .toBeLessThan(markup.indexOf('class="message-copy-button"'))
    expect(markup.match(/class="bubble-meta">([^]*?)<\/div>/)?.[1]).not.toContain('<time')
    expect(markup).toContain('class="message-surface"')
    expect(markup).toContain('class="message-mention-token is-interactive"')
    expect(markup).toContain('data-agent-id="agent_2"')
    expect(markup).toContain('role="button"')
    expect(markup).toContain('tabindex="0"')
    expect(markup).toContain('aria-label="查看沐瓦的基础信息"')
    expect(markup).toContain('title="查看沐瓦的基础信息"')
    expect(markup).toContain('aria-haspopup="dialog"')
    expect(markup).not.toContain('role="link"')
    expect(markup.indexOf('class="message-bubble"'))
      .toBeLessThan(markup.indexOf('class="message-copy-button"'))
    expect(markup).toContain('aria-label="Agent 执行台"')
    expect(markup).toContain('aria-label="切换执行台位置，当前底部"')
    expect(markup).toContain('class="execution-placement-button"')
    expect(markup).toContain('class="run-pulse-bottom-caption"')
    expect(markup).toContain('class="execution-bottom-collapse-button"')
    expect(markup).toContain('class="run-pulse-chip run-pulse-overview-chip is-selected"')
    expect(markup).not.toContain('class="run-pulse-chip is-selected"')
    expect(markup).toMatch(/data-agent-run-id="run-muwa"[\s\S]*?aria-current="step"/)
    expect(suppressedMissionDrawerMarkup).not.toContain('class="run-pulse-chip is-selected"')
    expect(suppressedMissionDrawerMarkup).not.toContain('run-pulse-overview-chip is-selected')
    expect(suppressedMissionDrawerMarkup).not.toContain('class="execution-drawer execution-drawer-bottom"')
    expect(missionDrawerSuppressesExecutionAutoOpen(true, 'bottom')).toBe(true)
    expect(missionDrawerSuppressesExecutionAutoOpen(false, 'bottom')).toBe(false)
    expect(missionDrawerSuppressesExecutionAutoOpen(true, 'right')).toBe(false)
    expect(missionDrawerSuppressesExecutionAutoOpen(true, 'inspector')).toBe(false)
    expect((markup.match(/class="run-pulse-chip(?: is-selected)?"/g) ?? [])).toHaveLength(1)
    expect(markup).not.toContain('<small>执行过程</small>')
    expect(markup).toContain('class="run-pulse-chip-copy"><strong><span>沐瓦</span></strong>')
    expect(markup).not.toContain('Handle the claimed Thread message batch')
    expect(markup).toContain('class="run-pulse-chip-state tone-info state-running" role="img"')
    expect(markup).toMatch(/title="沐瓦 · [^"]+"/)
    expect(markup).not.toMatch(/run-pulse-chip-state[^>]*>[^<]+<\/span>/)
    expect(markup).toContain('data-agent-id="agent_2"')
    expect(markup).toContain('执行中')
    expect(markup.indexOf('class="local-message-avatar"'))
      .toBeLessThan(markup.indexOf('class="message-body"'))
    expect(markup).not.toContain('>审计 <small>')
    expect(markup).not.toContain('value="execution"')
    expect(markup).not.toContain('Thinking')
    expect(markup).not.toContain('先检查消息组件。')
    expect(markup).not.toContain('完整证据')
    expect(markup).not.toContain('正在整理思路')
    expect(markup).not.toContain('Progress')
    expect(markup).toContain('正在补充复制入口。')
    expect(markup).not.toContain('Steps')
    expect(markup).toContain('aria-label="会话区视图"')
    expect(markup).toContain('aria-label="会话世界地图"')
    expect(disabledMapMarkup).not.toContain('aria-label="会话区视图"')
    expect(disabledMapMarkup).not.toContain('>会话</button>')
    expect(disabledMapMarkup).not.toContain('>地图</button>')
    expect(disabledMapMarkup).not.toContain('aria-label="会话世界地图"')
    expect(markup).toContain('执行 · 正在运行')
    expect(markup).toContain('pnpm test')
    expect(markup).not.toContain('pnpm test：pnpm test')
    expect(markup).not.toContain('conversation-bubble agent agent-run-message')
    expect(markup).toContain('execution-disclosure')
    expect(markup).not.toContain('stream-reasoning')
    expect(markup).toContain('process-copy stream-narration')
    expect(markup).not.toContain('tool-call-disclosure')
    expect(markup).not.toContain('working-row')
    expect(markup).not.toContain('live-execution-progress')
    expect(markup).not.toContain('aria-label="停止当前执行"')
    expect(markup).not.toContain('class="composer-primary-action is-stop"')
    expect(markup).not.toContain('aria-label="停止当前运行"')
    expect(markup).not.toContain('加入待发送')

    const cachedPreviewMarkup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      snapshot: groupedSnapshot,
      projectName: 'Rovai',
      agents: [profile],
      busy: false,
      onSend: async () => undefined,
      onChangeLead: async () => undefined,
      onTasksChanged: async () => undefined,
      onResolveApproval: () => undefined,
      stopping: false,
      onStop: () => undefined,
      workspaceEntrySnapshotReady: false
    }))
    expect(cachedPreviewMarkup).toContain('class="run-pulse-chip"')
    expect(cachedPreviewMarkup).not.toContain('class="run-pulse-chip is-selected"')
    expect(cachedPreviewMarkup).not.toContain('execution-disclosure')

    const inspectorMarkup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      snapshot: groupedSnapshot,
      executionAutoOpen: true,
      projectName: 'Rovai',
      agents: [profile],
      busy: false,
      onSend: async () => undefined,
      onChangeLead: async () => undefined,
      onTasksChanged: async () => undefined,
      onResolveApproval: () => undefined,
      stopping: false,
      onStop: () => undefined,
      inspectorVisible: true
    }))
    const inspectorTabListStart = inspectorMarkup.indexOf('class="camp-detail-entries"')
    const inspectorTabListEnd = inspectorMarkup.indexOf('</div>', inspectorTabListStart)
    const inspectorTabList = inspectorMarkup.slice(inspectorTabListStart, inspectorTabListEnd)
    expect([...inspectorTabList.matchAll(/data-detail="([^"]+)"/g)].map(([, entry]) => entry))
      .toEqual(['execution', 'members', 'tasks'])
    expect(inspectorMarkup).toMatch(/data-detail="execution"[^>]*aria-expanded="true"/)
    expect(inspectorMarkup).toContain('data-placement="inspector"')
    expect(inspectorMarkup).toContain('aria-label="切换执行台位置，当前浮层"')
    expect(inspectorMarkup).not.toContain('class="run-pulse run-pulse-bottom"')

    const terminalInspectorMarkup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      snapshot: {
        ...groupedSnapshot,
        agentRuns: groupedSnapshot.agentRuns.map((run) => ({
          ...run,
          status: 'succeeded' as const,
          endedAt: run.endedAt ?? '2026-07-28T05:31:00Z'
        }))
      },
      projectName: 'Rovai',
      agents: [profile],
      busy: false,
      onSend: async () => undefined,
      onChangeLead: async () => undefined,
      onTasksChanged: async () => undefined,
      onResolveApproval: () => undefined,
      stopping: false,
      onStop: () => undefined,
      executionPlacement: 'inspector',
      inspectorVisible: true
    }))
    expect(terminalInspectorMarkup).toMatch(/data-detail="execution"[^>]*aria-expanded="true"/)

    const ordinaryInspectorMarkup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      snapshot,
      executionPlacement: 'bottom',
      projectName: 'Rovai',
      agents: [profile],
      busy: false,
      onSend: async () => undefined,
      onChangeLead: async () => undefined,
      onTasksChanged: async () => undefined,
      onResolveApproval: () => undefined,
      stopping: false,
      onStop: () => undefined,
      inspectorVisible: true
    }))
    const ordinaryTabListStart = ordinaryInspectorMarkup.indexOf('class="camp-detail-entries"')
    const ordinaryTabListEnd = ordinaryInspectorMarkup.indexOf('</div>', ordinaryTabListStart)
    const ordinaryTabList = ordinaryInspectorMarkup.slice(ordinaryTabListStart, ordinaryTabListEnd)
    expect([...ordinaryTabList.matchAll(/data-detail="([^"]+)"/g)].map(([, entry]) => entry))
      .toEqual(['members', 'tasks'])
    expect(ordinaryInspectorMarkup).toMatch(/data-detail="tasks" aria-expanded="true"/)

    const groupedEvidenceMarkup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      snapshot: {
        ...snapshot,
        agentRuns: snapshot.agentRuns.map((run) => ({ ...run, executionEvidenceCount: 5 })),
        executionEvidence: [{
          id: 'command-started', agentRunId: 'run-muwa', executionEpoch: 1, sequence: 1,
          eventType: 'activity.started', kind: 'command' as const, phase: 'started' as const,
          payload: { item: { id: 'command-1', type: 'commandExecution', command: 'pnpm test', status: 'inProgress' } },
          canonical: canonicalActivity('command-1', {
            activityDomain: 'shell', semanticKind: 'shell.execute', presentationHint: '执行 Shell 命令',
            sourceEvidenceIds: ['command-started', 'command-completed'], firstEvidenceSequence: 1,
            lastEvidenceSequence: 2, revision: 2
          }),
          contentBlobId: 'blob-command-started', contentByteCount: 20_000, isTruncated: true,
          occurredAt: '2026-07-28T05:00:02Z'
        }, {
          id: 'command-completed', agentRunId: 'run-muwa', executionEpoch: 1, sequence: 2,
          eventType: 'activity.completed', kind: 'command' as const, phase: 'completed' as const,
          payload: { item: { id: 'command-1', type: 'commandExecution', command: 'pnpm test', status: 'completed' } },
          canonical: canonicalActivity('command-1', {
            activityDomain: 'shell', semanticKind: 'shell.execute', presentationHint: '执行 Shell 命令',
            sourceEvidenceIds: ['command-started', 'command-completed'], firstEvidenceSequence: 1,
            lastEvidenceSequence: 2, revision: 2
          }),
          contentBlobId: 'blob-command-completed', contentByteCount: 20_000, isTruncated: true,
          occurredAt: '2026-07-28T05:00:03Z'
        }, {
          id: 'files-started', agentRunId: 'run-muwa', executionEpoch: 1, sequence: 3,
          eventType: 'activity.started', kind: 'file_change' as const, phase: 'started' as const,
          payload: { item: { id: 'files-1', type: 'fileChange', status: 'inProgress', changes: [{ path: 'app.tsx' }] } },
          canonical: canonicalActivity('files-1', {
            activityDomain: 'file', semanticKind: 'file.write', presentationHint: '修改文件',
            sourceEvidenceIds: ['files-started', 'files-completed'], firstEvidenceSequence: 3,
            lastEvidenceSequence: 4, revision: 2
          }),
          contentBlobId: 'blob-files-started', contentByteCount: 20_000, isTruncated: true,
          occurredAt: '2026-07-28T05:00:04Z'
        }, {
          id: 'files-completed', agentRunId: 'run-muwa', executionEpoch: 1, sequence: 4,
          eventType: 'activity.completed', kind: 'file_change' as const, phase: 'completed' as const,
          payload: { item: { id: 'files-1', type: 'fileChange', status: 'completed', changes: [{ path: 'app.tsx' }] } },
          canonical: canonicalActivity('files-1', {
            activityDomain: 'file', semanticKind: 'file.write', presentationHint: '修改文件',
            sourceEvidenceIds: ['files-started', 'files-completed'], firstEvidenceSequence: 3,
            lastEvidenceSequence: 4, revision: 2
          }),
          contentBlobId: 'blob-files-completed', contentByteCount: 20_000, isTruncated: true,
          occurredAt: '2026-07-28T05:00:05Z'
        }, {
          id: 'second-command', agentRunId: 'run-muwa', executionEpoch: 1, sequence: 5,
          eventType: 'activity.started', kind: 'command' as const, phase: 'started' as const,
          payload: { item: { id: 'command-2', type: 'commandExecution', command: 'pnpm typecheck', status: 'inProgress' } },
          canonical: canonicalActivity('command-2', {
            activityDomain: 'shell', semanticKind: 'shell.execute', presentationHint: '执行 Shell 命令',
            phase: 'started', outcome: 'unknown', sourceEvidenceIds: ['second-command'],
            firstEvidenceSequence: 5, lastEvidenceSequence: 5
          }),
          contentBlobId: 'blob-second-command', contentByteCount: 20_000, isTruncated: true,
          occurredAt: '2026-07-28T05:00:06Z'
        }]
      },
      projectName: 'Rovai',
      agents: [profile],
      liveRuntimeEvents: [],
      busy: false,
      onSend: async () => undefined,
      onChangeLead: async () => undefined,
      onTasksChanged: async () => undefined,
      onResolveApproval: () => undefined,
      stopping: false,
      onStop: () => undefined
    }))
    expect(groupedEvidenceMarkup).not.toContain('tool-call-disclosure')
    expect(groupedEvidenceMarkup).not.toContain('complete-evidence-control')
    expect(groupedEvidenceMarkup).not.toContain('查看完整工具调用')
    expect(groupedEvidenceMarkup).not.toContain('查看完整文件变更')
    expect(groupedEvidenceMarkup).not.toContain('complete-evidence-standalone')
    expect(groupedEvidenceMarkup).not.toContain('完整证据')

    const cancellingMarkup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      snapshot,
      executionAutoOpen: true,
      projectName: 'Rovai',
      agents: [profile],
      liveRuntimeEvents: [],
      busy: false,
      onSend: async () => undefined,
      onChangeLead: async () => undefined,
      onTasksChanged: async () => undefined,
      onResolveApproval: () => undefined,
      cancellingRunIds: new Set(['run-muwa']),
      onCancelAgentRun: async () => undefined,
      stopping: false
    }))
    expect(cancellingMarkup).toContain('正在停止…')
    expect(cancellingMarkup).not.toContain('process-action cancelling')
    expect(cancellingMarkup).toContain('execution-disclosure run-live is-cancelling')
    expect(cancellingMarkup).not.toContain('aria-label="终止沐瓦的本次执行"')
    expect(cancellingMarkup).not.toContain('aria-label="停止当前运行"')
    expect(cancellingMarkup).not.toContain('class="composer-primary-action is-stop"')
    expect(cancellingMarkup).not.toMatch(/<textarea[^>]*disabled/)
    expect(cancellingMarkup).not.toContain('execution-disclosure is-running')

    const terminalMarkup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      snapshot: {
        ...snapshot,
        messages: [...snapshot.messages, {
          id: 'message-agent', sequence: 2, timelineGlobalSequence: 4,
          authorType: 'agent' as const, authorId: 'agent_2',
          quotes: [], withdrawn: false, canWithdraw: false, version: 1,
          sourceAgentRunId: 'run-muwa', body: '复制入口已完成。', content: [{ kind: 'text', text: '复制入口已完成。' }], addressMode: 'broadcast' as const,
          attachments: [],
          addressedAgentIds: [], replyToThreadMessageId: 'message-user',
          threadTurnId: 'turn-1', presentation: null, createdAt: '2026-07-28T05:02:00Z'
        }, {
          id: 'message-user-follow-up', sequence: 3, timelineGlobalSequence: 5,
          authorType: 'user' as const, authorId: 'local_user',
          quotes: [], withdrawn: false, canWithdraw: false, version: 1,
          sourceAgentRunId: null, body: '我再确认一下。', content: [{ kind: 'text', text: '我再确认一下。' }], addressMode: 'default' as const,
          attachments: [],
          addressedAgentIds: ['agent_2'], replyToThreadMessageId: null,
          threadTurnId: null, presentation: null, createdAt: '2026-07-28T05:03:00Z'
        }],
        turns: snapshot.turns.map((turn) => ({
          ...turn,
          status: 'completed' as const,
          endedAt: '2026-07-28T05:02:00Z'
        })),
        agentRuns: snapshot.agentRuns.map((run) => ({
          ...run,
          status: 'succeeded' as const,
          endedAt: '2026-07-28T05:02:00Z'
        }))
      },
      projectName: 'Rovai',
      agents: [profile],
      busy: false,
      onSend: async () => undefined,
      onChangeLead: async () => undefined,
      onTasksChanged: async () => undefined,
      onResolveApproval: () => undefined,
      stopping: false,
      onStop: () => undefined
    }))
    expect(terminalMarkup).not.toContain('execution-disclosure')
    expect(terminalMarkup).not.toContain(' open=""')
    expect(terminalMarkup).not.toContain('terminal-run-row')
    expect(terminalMarkup).not.toContain('来自执行')
    expect(terminalMarkup).not.toContain('message-run-origin')
    expect(terminalMarkup).toContain('复制入口已完成。')
    expect(terminalMarkup).toContain('reply-parent-quote')
    expect(terminalMarkup).toContain('你 ·')
    expect(terminalMarkup).toContain('aria-label="回复这条消息"')
    expect((terminalMarkup.match(/aria-label="回复这条消息"/g) ?? [])).toHaveLength(1)
    expect(terminalMarkup).toContain('class="message-actions agent-message-actions is-persistent"')
    const persistentActionsStart = terminalMarkup.indexOf('class="message-actions agent-message-actions is-persistent"')
    const persistentActionsEnd = terminalMarkup.indexOf('</div>', persistentActionsStart)
    const persistentActionsMarkup = terminalMarkup.slice(persistentActionsStart, persistentActionsEnd)
    expect(persistentActionsMarkup.indexOf('class="message-copy-button"'))
      .toBeLessThan(persistentActionsMarkup.indexOf('class="message-reply-button"'))
    expect(persistentActionsMarkup.indexOf('class="message-action-time"')).toBeGreaterThan(
      persistentActionsMarkup.indexOf('class="message-reply-button"')
    )
    expect(terminalMarkup).not.toContain('message-continuation-time')
    expect(terminalMarkup).not.toContain('class="composer-primary-action is-stop"')
    expect(terminalMarkup).toContain('class="composer-primary-action is-send"')

    const restoredMarkup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      snapshot: {
        ...snapshot,
        executionEvidence: [],
        turns: snapshot.turns.map((turn) => ({
          ...turn,
          status: 'completed' as const,
          endedAt: '2026-07-28T05:02:00Z'
        })),
        agentRuns: snapshot.agentRuns.map((run) => ({
          ...run,
          status: 'succeeded' as const,
          endedAt: '2026-07-28T05:02:00Z'
        }))
      },
      projectName: 'Rovai',
      agents: [profile],
      liveRuntimeEvents: [],
      busy: false,
      onSend: async () => undefined,
      onChangeLead: async () => undefined,
      onTasksChanged: async () => undefined,
      onResolveApproval: () => undefined,
      stopping: false,
      onStop: () => undefined
    }))
    expect(restoredMarkup).toContain('已完成')
    expect(restoredMarkup).not.toContain('处理过程 · 1分59秒')

    const cancelledMarkup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      snapshot: {
        ...snapshot,
        throughGlobalSequence: 4,
        turns: snapshot.turns.map((turn) => ({
          ...turn,
          status: 'cancelled' as const,
          cancelRequestedAt: '2026-07-28T05:00:05Z',
          endedAt: '2026-07-28T05:00:06Z'
        })),
        agentRuns: snapshot.agentRuns.map((run) => ({
          ...run,
          status: 'cancelled' as const,
          hasUnsettledExternalEffects: false,
          endedAt: '2026-07-28T05:00:06Z'
        })),
        timeline: [{
          globalSequence: 4,
          eventId: 'event-cancel',
          eventType: 'camp_turn.cancel_requested',
          threadId: snapshot.thread.id,
          entityType: 'camp_turn',
          entityId: 'turn-1',
          actorType: 'user',
          actorId: 'local_user',
          sourceAgentRunId: null,
          executionEpoch: null,
          payload: { agentRunCount: 1 },
          createdAt: '2026-07-28T05:00:05Z'
        }]
      },
      projectName: 'Rovai',
      agents: [profile],
      busy: false,
      onSend: async () => undefined,
      onChangeLead: async () => undefined,
      onTasksChanged: async () => undefined,
      onResolveApproval: () => undefined,
      stopping: false,
      onStop: () => undefined,
      inspectorVisible: false
    }))
    expect(cancelledMarkup).toContain('workspace-grid inspector-collapsed')
    expect(cancelledMarkup).not.toContain('aria-label="会话详情"')
    expect(cancelledMarkup).toContain('你已在 5 秒后停止')
    expect(cancelledMarkup).not.toContain('结果待确认 · 查看执行详情')
    expect(cancelledMarkup).not.toContain('run-message-state tone-neutral')
    expect(cancelledMarkup).not.toContain('pnpm test')

    const plannedStoppedMarkup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      snapshot: {
        ...snapshot,
        throughGlobalSequence: 5,
        turns: snapshot.turns.map((turn) => ({
          ...turn,
          status: 'failed' as const,
          cancelRequestedAt: null,
          aggregateReasonCode: 'required_run_incomplete' as const,
          endedAt: '2026-07-28T05:00:06Z'
        })),
        agentRuns: snapshot.agentRuns.map((run) => ({
          ...run,
          status: 'cancelled' as const,
          terminalResolutionSource: 'runtime_terminal' as const,
          terminalReasonCode: 'planned_shutdown_cancelled' as const,
          hasUnsettledExternalEffects: true,
          endedAt: '2026-07-28T05:00:06Z'
        })),
        timeline: []
      },
      projectName: 'Rovai',
      agents: [profile],
      busy: false,
      onSend: async () => undefined,
      onChangeLead: async () => undefined,
      onTasksChanged: async () => undefined,
      onResolveApproval: () => undefined,
      stopping: false,
      onStop: () => undefined,
      inspectorVisible: false
    }))
    expect(plannedStoppedMarkup).toContain('已停止')
  })

  it('keeps Run titles stable when their source message is outside the loaded page', () => {
    const message = { body: '已载入的消息正文', attachments: [] }
    const run = { inputSummary: '早期触发消息', purpose: 'Handle the claimed Thread message batch' }
    expect(executionMessageSummary(null, run)).toBe('早期触发消息')
    expect(executionMessageSummary(message, run)).toBe('早期触发消息')
    // A null summary is authoritative; cached message text must not revive it.
    expect(executionMessageSummary(message, { ...run, inputSummary: null }))
      .toBe(run.purpose)
    expect(executionMessageSummary(null, { ...run, inputSummary: 'Message withdrawn' }))
      .toBe('Message withdrawn')
    expect(executionMessageSummary(null, {
      ...run, inputMessageIds: ['internal-notice'], sourceMessageIds: ['original'],
      inputPreviews: { original: { summary: null, deleted: true } }
    })).toBe('原消息已删除')
    // Older projections without the additive field retain their existing path.
    expect(executionMessageSummary(message, { ...run, inputSummary: undefined }))
      .toBe(message.body)
  })

  it('labels the execution drawer with the member and configured Runtime product', () => {
    expect(executionDrawerTitle('雾切响子', 'copilot-cli'))
      .toBe('雾切响子 GitHub Copilot')
    expect(executionDrawerTitle('爱丽丝', 'codex-cli')).toBe('爱丽丝 Codex CLI')
    expect(executionDrawerTitle('药师寺惠', null)).toBe('药师寺惠')
  })

  it('splits execution dock member names into two six-grapheme lines and truncates after twelve', () => {
    expect(runPulseMemberNameLines('洛可')).toEqual(['洛可'])
    expect(runPulseMemberNameLines('星野未来产品经理')).toEqual(['星野未来产品', '经理'])
    expect(runPulseMemberNameLines('一二三四五六七八九十甲乙')).toEqual([
      '一二三四五六',
      '七八九十甲乙'
    ])
    expect(runPulseMemberNameLines('一二三四五六七八九十甲乙丙')).toEqual([
      '一二三四五六',
      '七八九十甲乙…'
    ])
    expect(runPulseMemberNameLines('👨‍👩‍👧‍👦一二三四五六')).toEqual([
      '👨‍👩‍👧‍👦一二三四五',
      '六'
    ])
  })

  it('presents the saved model, catalog effort label and model strategy without inventing Runtime defaults', () => {
    const installation = codexInstallation()
    installation.snapshot!.models = [{
      id: 'gpt-5.6-sol',
      displayName: 'GPT-5.6 Sol',
      isDefault: true,
      hidden: false,
      deprecated: false,
      options: [{
        key: 'reasoning_effort',
        label: 'Reasoning effort',
        valueType: 'enum',
        values: [
          { value: 'xhigh', label: 'Extra high' },
          { value: 'ultra', label: 'Ultra' }
        ],
        defaultValue: 'high',
        scope: 'run'
      }]
    }]

    expect(memberRuntimeConfigurationPresentation({
      adapterKind: 'codex-cli',
      model: {
        mode: 'explicit',
        modelId: 'gpt-5.6-sol',
        options: { reasoning_effort: 'xhigh' }
      },
      permissions: { adapterKind: 'codex-cli', schemaVersion: 1, values: {} }
    }, installation)).toEqual({
      model: 'GPT-5.6 Sol',
      effort: { label: '推理强度', value: 'Extra high' },
      strategy: '固定模型',
      summary: 'GPT-5.6 Sol · 推理强度 Extra high'
    })

    expect(memberRuntimeConfigurationPresentation({
      adapterKind: 'codex-cli',
      model: {
        mode: 'explicit',
        modelId: 'gpt-5.6-sol',
        options: { reasoning_effort: 'ultra' }
      },
      permissions: { adapterKind: 'codex-cli', schemaVersion: 1, values: {} }
    }, installation)).toEqual({
      model: 'GPT-5.6 Sol',
      effort: { label: '推理强度', value: 'Ultra' },
      strategy: '固定模型',
      summary: 'GPT-5.6 Sol · 推理强度 Ultra'
    })

    expect(memberRuntimeConfigurationPresentation(
      configuredRuntime('codex-cli'),
      installation
    )).toEqual({
      model: '智能体默认',
      effort: null,
      strategy: '跟随智能体默认',
      summary: '智能体默认'
    })

    expect(memberRuntimeConfigurationPresentation({
      adapterKind: 'claude-code-cli',
      model: {
        mode: 'explicit',
        modelId: 'claude-sonnet-4-6',
        options: { effort: 'high' }
      },
      permissions: { adapterKind: 'claude-code-cli', schemaVersion: 1, values: {} }
    }, null)).toEqual({
      model: 'claude-sonnet-4-6',
      effort: { label: '思考强度', value: 'high' },
      strategy: '固定模型',
      summary: 'claude-sonnet-4-6 · 思考强度 high'
    })
  })

  it('shows app-owned model and effort labels in English', async () => {
    const languageApi = languageTestApi
    await changeInterfaceLanguage(languageApi, 'en')
    try {
      expect(memberRuntimeConfigurationPresentation(configuredRuntime('codex-cli'), null)).toEqual({
        model: 'Agent default',
        effort: null,
        strategy: 'Follow the Agent default',
        summary: 'Agent default'
      })
      expect(memberRuntimeConfigurationPresentation({
        adapterKind: 'claude-code-cli',
        model: { mode: 'explicit', modelId: 'claude-sonnet-4-6', options: { effort: 'high' } },
        permissions: { adapterKind: 'claude-code-cli', schemaVersion: 1, values: {} }
      }, null)).toEqual({
        model: 'claude-sonnet-4-6',
        effort: { label: 'Thinking intensity', value: 'high' },
        strategy: 'Fixed model',
        summary: 'claude-sonnet-4-6 · Thinking intensity high'
      })
    } finally {
      await changeInterfaceLanguage(languageApi, 'zh-CN')
    }
  })

  it.each(['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'])(
    'keeps the raw effort value when the model catalog has no label for %s',
    (value) => {
      expect(memberRuntimeConfigurationPresentation({
        adapterKind: 'claude-code-cli',
        model: {
          mode: 'explicit',
          modelId: 'claude-sonnet-4-6',
          options: { effort: value }
        },
        permissions: { adapterKind: 'claude-code-cli', schemaVersion: 1, values: {} }
      }, null).effort).toEqual({ label: '思考强度', value })
    }
  )

  it('keeps concurrent Runtime approvals in one dock directly above the composer', () => {
    const profiles = [{
      ...agentProfile(),
      agentId: 'agent_1',
      displayName: '洛可'
    }, {
      ...agentProfile(),
      agentId: 'agent_2',
      displayName: '沐瓦'
    }]
    const approvals: ActionApprovalView[] = profiles.map((profile, index) => ({
      id: `approval-${index + 1}`,
      actionId: `action-${index + 1}`,
      actionKind: 'command',
      actionSummary: index === 0 ? '运行 pnpm test' : '写入构建产物',
      canonicalInput: { command: index === 0 ? 'pnpm test' : 'pnpm build' },
      reason: '智能体需要用户确认。',
      agentRunId: `run-${index + 1}`,
      agentId: profile.agentId,
      adapterKind: 'codex-cli',
      nativeMethod: 'item/commandExecution/requestApproval',
      requestDigest: `digest-${index + 1}`,
      permissionSemantics: 'runtime_managed_v2',
      options: [{
        optionId: 'allow-once',
        kind: 'allow_once',
        label: '允许一次',
        consequence: '只允许当前请求。',
        nativeResponseDigest: `response-${index + 1}`
      }],
      status: 'pending',
      requestedForUserId: 'local_user',
      resolvedByType: null,
      resolvedById: null,
      resolutionCode: null,
      version: 1,
      requestedAt: `2026-07-30T03:00:0${index}Z`,
      resolvedAt: null
    }))
    const snapshot: ThreadSnapshot = {
      schemaVersion: 36,
      tasksEnabled: true,
      throughGlobalSequence: 2,
      thread: {
        id: 'camp-approval', title: '审批停靠区', activationState: 'active', projectBindingKind: 'quick_chat', projectPath: '/quick-chat',
        defaultLeadAgentId: 'agent_1',
        membershipGeneration: 1,
        version: 1, createdAt: '2026-07-30T03:00:00Z', updatedAt: '2026-07-30T03:00:01Z'
      },
      membershipReconciliations: [],
      members: profiles.map((profile, index) => ({
        agentId: profile.agentId,
        displayName: profile.displayName,
        teamRole: index === 0 ? 'Lead' : '开发者',
        avatarRef: null,
        accent: index === 0 ? '#A65F4A' : '#39777A',
        membershipStatus: 'active',
        leaveRequestedAt: null,
        profilePresence: 'present',
        memberOrder: index,
        isDefaultLead: index === 0,
        version: 1
      })),
      tasks: [], messages: [], messageDeliveries: [], turns: [], agentRuns: [],
      contextManifests: [], executionEvidence: [], agentRunFileChanges: [],
      approvals, actions: [], timeline: []
    }
    const markup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      snapshot,
      projectName: null,
      agents: profiles,
      busy: false,
      onSend: async () => undefined,
      onChangeLead: async () => undefined,
      onTasksChanged: async () => undefined,
      onResolveApproval: () => undefined,
      stopping: false,
      onStop: () => undefined
    }))

    expect(markup).toContain('aria-label="2 项待处理"')
    expect(markup).toContain('洛可 · Codex CLI')
    expect(markup).not.toContain('洛可、沐瓦')
    expect(markup).not.toContain('只允许当前请求。')
    expect(markup).toContain('data-approval-summary')
    expect(markup).toContain('运行 pnpm test')
    expect(markup).toContain('aria-label="收起待处理"')
    expect(markup).toContain('aria-expanded="true"')
    expect(markup).not.toContain('class="approval-card')
    expect((markup.match(/class="camp-detail-entry(?: [^"]*)?"/g) ?? []).length).toBe(4)
    expect(markup).not.toContain('message-export-entry-button')
    expect(markup).toContain('>执行</span></span></button>')
    expect(markup).not.toContain('aria-label="执行，共 0')
    expect(markup).toContain('>任务</span></span>')
    expect(markup).toContain('>队员</span><small>2</small>')
    expect(markup).toContain('>单聊</span></span>')
    expect(markup).not.toContain('上下文投递')
    expect(markup).not.toContain('>审批<')
    expect(markup.indexOf('class="approval-dock"')).toBeLessThan(markup.indexOf('class="composer"'))
  })

  it('keeps image and file regions separate and orders them by author intent', () => {
    const attachments: ThreadMessageView['attachments'] = [{
      id: 'file-first', displayName: 'report.pdf', kind: 'file', fileCount: 1,
      mediaType: 'application/pdf', byteSize: 1200, previewKind: 'none', availability: 'available'
    }, {
      id: 'image-second', displayName: 'preview.png', kind: 'file', fileCount: 1,
      mediaType: 'image/png', byteSize: 2400, previewKind: 'image', availability: 'available'
    }, {
      id: 'opaque-image', displayName: 'corrupt.webp', kind: 'file', fileCount: 1,
      mediaType: 'image/webp', byteSize: 1800, previewKind: 'none', availability: 'available'
    }]
    const renderGroups = (presentation: 'user' | 'agent') => renderToStaticMarkup(createElement(
      MessageAttachmentGroups,
      { attachments, threadId: 'camp', messageId: 'message-1', presentation, onNotify: vi.fn() }
    ))

    const userMarkup = renderGroups('user')
    expect(userMarkup.indexOf('user-message-images')).toBeLessThan(userMarkup.indexOf('user-message-files'))
    expect(userMarkup).toContain('image-gallery-user-attachment')
    expect(userMarkup).toContain('class="attachment-card user-timeline')
    expect(userMarkup).not.toContain('PDF · 1.2 KB')

    const agentMarkup = renderGroups('agent')
    expect(agentMarkup.indexOf('agent-output-images')).toBeLessThan(agentMarkup.indexOf('agent-output-files'))
    expect(agentMarkup).toContain('class="agent-output-file-grid"')
    expect(agentMarkup).toContain('agent-artifact-icon type-pdf')
    expect(agentMarkup).toContain('agent-artifact-icon type-image')
    expect(agentMarkup).toContain('aria-label="Agent 交付文件：2 个"')
    expect(agentMarkup).not.toContain('agent-delivery-heading')
    expect(agentMarkup).not.toContain('<strong>交付文件</strong>')
    expect(agentMarkup).not.toContain('>2 个</span>')
  })

  it('renders an attachment-only message shell without an empty body bubble', () => {
    const attachmentOnlyMessage: ThreadMessageView = {
    quotes: [],
      withdrawn: false, canWithdraw: false, version: 1,
      id: 'message-attachment-only',
      sequence: 1,
      timelineGlobalSequence: 1,
      authorType: 'user',
      authorId: 'local_user',
      sourceAgentRunId: null,
      body: '',
      content: [],
      attachments: [{
        id: 'attachment-timeline',
        displayName: '说明.txt',
        kind: 'file',
        fileCount: 1,
        mediaType: 'text/plain',
        byteSize: 12,
        previewKind: 'none',
        availability: 'unknown'
      }, {
        id: 'attachment-timeline-failed',
        displayName: '不可用.txt',
        kind: 'file',
        fileCount: 1,
        mediaType: 'text/plain',
        byteSize: 8,
        previewKind: 'none',
        availability: 'unreadable'
      }],
      addressMode: 'default',
      addressedAgentIds: ['agent_1'],
      replyToThreadMessageId: null,
      threadTurnId: 'turn-attachment-only',
      presentation: null,
      createdAt: '2026-08-20T00:00:00Z'
    }
    const snapshot: ThreadSnapshot = {
      schemaVersion: 36,
      tasksEnabled: true,
      throughGlobalSequence: 1,
      thread: {
        id: 'camp-attachment-only', title: '附件消息', activationState: 'active', projectBindingKind: 'quick_chat', projectPath: '/quick-chat',
        defaultLeadAgentId: 'agent_1', membershipGeneration: 1, version: 1,
        createdAt: '2026-08-20T00:00:00Z', updatedAt: '2026-08-20T00:00:00Z'
      },
      membershipReconciliations: [],
      members: [{
        agentId: 'agent_1', displayName: '洛可', teamRole: 'Lead',
        avatarRef: null, accent: '#526f88', membershipStatus: 'active', leaveRequestedAt: null,
        profilePresence: 'present', memberOrder: 0, isDefaultLead: true, version: 1
      }],
      tasks: [],
      messages: [attachmentOnlyMessage],
      messageDeliveries: [],
      turns: [],
      agentRuns: [],
      contextManifests: [],
      executionEvidence: [],
      agentRunFileChanges: [],
      approvals: [],
      actions: [],
      timeline: []
    }
    const markup = renderToStaticMarkup(createElement(ThreadWorkspace, {
      snapshot,
      projectName: null,
      agents: [agentProfile()],
      busy: false,
      onSend: async () => undefined,
      onChangeLead: async () => undefined,
      onTasksChanged: async () => undefined,
      onResolveApproval: () => undefined,
      stopping: false,
      onStop: () => undefined
    }))

    expect(markup).toContain('class="timeline-node conversation-bubble user"')
    expect(markup).toContain('<strong>你</strong>')
    expect(markup).not.toContain('aria-label="回复这条消息"')
    expect(markup).toContain('class="message-attachments user-message-attachments" aria-label="消息附件"')
    expect(markup).toContain('title="说明.txt">说明</strong>')
    expect(markup).toContain('>TXT</span>')
    expect(markup).not.toContain('正在准备供队员读取')
    expect(markup).toContain('文件无法读取')
    expect(markup).not.toContain('attachment-projection-')
    expect(markup).toContain('attachment-availability-unreadable')
    expect(markup).toContain('aria-label="使用系统应用打开 说明.txt"')
    expect(markup).toContain('aria-label="使用系统应用打开 不可用.txt"')
    expect(markup).not.toContain('aria-label="使用系统应用打开 不可用.txt" disabled=""')
    expect(markup).toContain('class="message-bubble"')
    expect(markup).toContain('class="default-recipient-mention-prefix" data-quote-exclude=""')
    expect(markup).toContain('data-agent-id="agent_1"')
    expect(markup.replace(/<[^>]*>/gu, '')).toContain('@洛可')
  })

  it('uses platform-native labels for revealing Timeline Attachments', () => {
    expect(attachmentRevealLabel('darwin')).toBe('在 Finder 中显示')
    expect(attachmentRevealLabel('win32')).toBe('在文件资源管理器中显示')
    expect(attachmentRevealLabel('linux')).toBe('显示所在位置')
  })

  it('renders the Scheme C handoff footer only for Agent messages, not human deliveries', () => {
    const publicMessage: ThreadMessageView = {
    quotes: [],
      withdrawn: false, canWithdraw: false, version: 1,
      id: 'public-a2a-message',
      sequence: 1,
      timelineGlobalSequence: 2,
      authorType: 'agent',
      authorId: 'agent_1',
      sourceAgentRunId: 'run-luoke',
      body: '请检查 Downloads 目录里的页面。',
      content: [{ kind: 'text', text: '请检查 Downloads 目录里的页面。' }],
      attachments: [],
      addressMode: 'explicit',
      addressedAgentIds: ['agent_2', 'agent_3'],
      replyToThreadMessageId: null,
      threadTurnId: 'turn-a2a',
      presentation: null,
      createdAt: '2026-07-30T03:00:00Z'
    }
    const delivery: MessageDeliveryView = {
      id: 'delivery-a2a',
      messageId: publicMessage.id,
      threadTurnId: 'turn-a2a',
      taskId: null,
      recipientAgentId: 'agent_2',
      recipientMembershipVersionAtAdmission: 1,
      deliveryKind: 'public_a2a',
      dispatchDisposition: 'dispatch',
      completionRole: 'required',
      gatherId: null,
      gatherDispatchDeliveryId: null,
      recipientCanonicalPosition: 0,
      edgeKind: 'forward',
      targetParentAgentRunId: 'run-luoke',
      returnToAgentRunId: null,
      status: 'settled',
      dispatchPhase: 'terminal',
      waitCondition: null,
      dispatchAttemptCount: 1,
      retryGeneration: 0,
      contextManifestId: 'manifest-a2a',
      targetAgentRunId: 'run-muwa',
      manualInterventionRequired: false,
      failureCode: null,
      version: 3,
      createdAt: '2026-07-30T03:00:00Z',
      updatedAt: '2026-07-30T03:00:02Z',
      endedAt: '2026-07-30T03:00:02Z'
    }
    const failedDelivery: MessageDeliveryView = {
      ...delivery,
      id: 'delivery-a2a-failed',
      recipientAgentId: 'agent_3',
      recipientCanonicalPosition: 1,
      status: 'failed',
      dispatchAttemptCount: 2,
      contextManifestId: null,
      targetAgentRunId: null,
      failureCode: 'runtime_unavailable'
    }
    const fileChanges: ThreadSnapshot['agentRunFileChanges'][number] = {
      schemaVersion: 2,
      agentRunId: 'run-luoke',
      executionEpoch: 1,
      files: [{
        evidenceFileId: 'ef-luoke-message',
        path: 'src/message-actions.tsx',
        changeKind: 'update',
        presentationKind: 'full_net_diff',
        operationCount: 1,
        additions: 3,
        deletions: 1
      }],
      fileCount: 1,
      operationCount: 1,
      additions: 3,
      deletions: 1,
      completedAt: '2026-07-30T03:00:03Z'
    }
    expect(campConversationTimeline([publicMessage]).map((item) => item.id)).toEqual([publicMessage.id])

    const snapshot: ThreadSnapshot = {
      schemaVersion: 36,
      tasksEnabled: true,
      throughGlobalSequence: 3,
      thread: {
        id: 'camp-a2a', title: 'Agent 协作', activationState: 'active', projectBindingKind: 'quick_chat', projectPath: '/quick-chat',
        defaultLeadAgentId: 'agent_1',
        membershipGeneration: 1,
        version: 1, createdAt: '2026-07-30T03:00:00Z', updatedAt: '2026-07-30T03:00:01Z'
      },
      membershipReconciliations: [],
      members: [{
        agentId: 'agent_1', displayName: '洛可', teamRole: 'Lead',
        avatarRef: null, accent: '#D56A4A', membershipStatus: 'active', leaveRequestedAt: null, profilePresence: 'present',
        memberOrder: 0, isDefaultLead: true, version: 1
      }, {
        agentId: 'agent_2', displayName: '沐瓦', teamRole: '开发者',
        avatarRef: null, accent: '#39777a', membershipStatus: 'active', leaveRequestedAt: null, profilePresence: 'present',
        memberOrder: 1, isDefaultLead: false, version: 1
      }, {
        agentId: 'agent_3', displayName: '小狐狸', teamRole: '评审',
        avatarRef: null, accent: '#8a5c75', membershipStatus: 'active', leaveRequestedAt: null, profilePresence: 'present',
        memberOrder: 2, isDefaultLead: false, version: 1
      }],
      tasks: [],
      messages: [publicMessage],
      messageDeliveries: [failedDelivery, delivery],
      turns: [],
      agentRuns: [],
      contextManifests: [],
      executionEvidence: [],
      agentRunFileChanges: [fileChanges],
      approvals: [],
      actions: [],
      timeline: []
    }
    const agents: AgentProfile[] = [{
      ...agentProfile(),
      agentId: 'agent_1',
      displayName: '洛可',
      runtimeReadiness: { status: 'ready', blockers: [] }
    }, {
      ...agentProfile(),
      agentId: 'agent_2',
      displayName: '沐瓦',
      runtimeReadiness: { status: 'ready', blockers: [] }
    }, {
      ...agentProfile(),
      agentId: 'agent_3',
      displayName: '小狐狸',
      runtimeReadiness: { status: 'ready', blockers: [] }
    }]
    const renderWorkspace = (candidateSnapshot: ThreadSnapshot): string =>
      renderToStaticMarkup(createElement(ThreadWorkspace, {
        snapshot: candidateSnapshot,
        projectName: null,
        agents,
        busy: false,
        onSend: async () => undefined,
        onChangeLead: async () => undefined,
        onTasksChanged: async () => undefined,
        onResolveApproval: () => undefined,
        stopping: false,
        onStop: () => undefined
      }))
    const markup = renderWorkspace(snapshot)
    const continuedMarkup = renderWorkspace({
      ...snapshot,
      messageDeliveries: [...snapshot.messageDeliveries,
        { ...failedDelivery, id: 'another-waiting', status: 'waiting', messageId: 'another-input' },
        { ...failedDelivery, id: 'another-terminal', messageId: 'another-input' }
      ]
    })
    expect(continuedMarkup.match(/<footer class="message-delivery-footer"[\s\S]*?<\/footer>/)?.[0])
      .toBe(markup.match(/<footer class="message-delivery-footer"[\s\S]*?<\/footer>/)?.[0])

    for (const authorType of ['user', 'external_principal'] as const) {
      const humanMarkup = renderWorkspace({
        ...snapshot,
        messages: [{ ...publicMessage, authorType, authorId: 'local_user', sourceAgentRunId: null }],
        agentRunFileChanges: []
      })
      expect(humanMarkup).not.toContain('message-delivery-footer')
      expect(humanMarkup).not.toContain('发送给')
      expect(humanMarkup).toContain('请检查 Downloads 目录里的页面。')
    }

    expect(markup).not.toContain('<h2>会话</h2>')
    expect(markup).toContain('请检查 Downloads 目录里的页面。')
    expect(markup).toMatch(/class="agent-message-output(?: [^"]*)?"/)
    expect(markup.indexOf('data-message-id="public-a2a-message"')).toBeGreaterThan(0)
    expect(markup.indexOf('data-message-id="public-a2a-message"'))
      .toBeLessThan(markup.indexOf('class="timeline-node run-file-changes-card"'))
    expect(markup.indexOf('class="timeline-node run-file-changes-card"'))
      .toBeLessThan(markup.indexOf('class="message-actions agent-message-output-actions is-persistent"'))
    expect(markup.indexOf('class="message-delivery-footer"'))
      .toBeLessThan(markup.indexOf('class="message-actions agent-message-output-actions is-persistent"'))
    expect(markup).toContain('class="message-actions agent-message-output-actions is-persistent"')
    expect((markup.match(/class="message-actions/g) ?? [])).toHaveLength(1)
    expect((markup.match(/class="message-action-time"/g) ?? [])).toHaveLength(1)
    expect(markup.indexOf('class="message-action-time"'))
      .toBeGreaterThan(markup.indexOf('class="message-reply-button"'))
    expect(markup).toContain('class="message-surface has-delivery"')
    expect(markup).toContain('class="message-delivery-footer"')
    expect(markup).toContain('class="message-delivery-handoff-rail"')
    const handoffText = markup.replace(/<[^>]+>/g, '')
    expect(handoffText).toContain('发送给@沐瓦、@小狐狸')
    expect(markup).not.toContain('发送给：')
    expect(markup.indexOf('@沐瓦')).toBeLessThan(markup.indexOf('@小狐狸'))
    expect((markup.match(/class="message-delivery-recipient-name message-mention-token is-interactive"/g) ?? []))
      .toHaveLength(2)
    expect(markup).toContain('aria-label="查看沐瓦的基础信息"')
    expect(markup).toContain('aria-label="查看小狐狸的基础信息"')
    expect(markup).toContain('role="button"')
    expect(markup).toContain('tabindex="0"')
    expect(markup).toContain('class="message-author-trigger message-author-avatar-trigger"')
    expect(markup).toContain('class="message-author-trigger message-author-name-trigger"')
    expect((markup.match(/aria-label="查看洛可的基础信息"/g) ?? [])).toHaveLength(2)
    expect((markup.match(/data-agent-id="agent_1"/g) ?? [])).toHaveLength(2)
    expect(markup).not.toContain('message-author-link')
    expect(markup).not.toContain('class="timeline-node timeline-day"')
    expect(markup).not.toContain('今天 ·')
    expect(markup).not.toContain('发布准备')
    expect(markup).not.toContain('投递失败')
    expect(markup).not.toContain('message-delivery-state')
    expect(markup).not.toContain('已送达')
    expect(markup).not.toContain('来自执行')
    expect(markup).not.toContain('message-run-origin')
    expect(markup).not.toContain('delivery-status-list is-compact')
    expect(markup).not.toContain('个收件人')
    expect(markup).not.toContain('活动')
    expect(markup).not.toContain('Core Outcome')
    expect(markup).not.toContain('返回责任')
    expect(markup).not.toContain('Correlation')

    const unavailableAuthorMarkup = renderWorkspace({
      ...snapshot,
      members: snapshot.members.map((member) => member.agentId === publicMessage.authorId
        ? { ...member, profilePresence: 'removed' as const }
        : member)
    })
    expect(unavailableAuthorMarkup).not.toContain('message-author-trigger')
    expect(unavailableAuthorMarkup).not.toContain('aria-label="查看洛可的基础信息"')
    expect(unavailableAuthorMarkup).toContain('<strong>洛可</strong>')
  })

  it('renders GFM while sanitizing HTML and suppressing remote images', () => {
    const markup = renderToStaticMarkup(createElement(
      SafeMarkdown,
      null,
      '### 结论\n\n| 项目 | 结果 |\n| --- | --- |\n| **测试** | `PASS` |\n\n<script>alert(1)</script>\n\n![remote](https://example.com/image.png)'
    ))

    expect(markup).toContain('<table>')
    expect(markup).toContain('<strong>测试</strong>')
    expect(markup).toContain('<code>PASS</code>')
    expect(markup).not.toContain('<script')
    expect(markup).not.toContain('<img')
    expect(markup).not.toContain('alert(1)')
  })

  it('renders durable Task records below a single explicit creation action', () => {
    const snapshot: ThreadSnapshot = {
      schemaVersion: 36,
      tasksEnabled: true,
      throughGlobalSequence: 1,
      thread: {
        id: 'camp-task', title: 'Task 管理', activationState: 'active', projectBindingKind: 'quick_chat', projectPath: '/quick-chat',
        defaultLeadAgentId: 'agent_2',
        membershipGeneration: 1,
        version: 1, createdAt: '2026-07-23T00:00:00Z', updatedAt: '2026-07-23T00:00:00Z'
      },
      membershipReconciliations: [],
      members: [{
        agentId: 'agent_2', displayName: '沐瓦', teamRole: '开发者',
        avatarRef: null, accent: '#39777a', membershipStatus: 'active', leaveRequestedAt: null, profilePresence: 'present', memberOrder: 0,
        isDefaultLead: true, version: 1
      }],
      tasks: [{
        taskId: 'task-1', threadId: 'camp-task', title: '实现 Task 工具', description: '跨消息持续跟踪，不自动唤醒负责人。',
        blockedReason: null, completionSummary: null, cancelReason: null,
        status: 'pending', assigneeAgentId: 'agent_2', createdByType: 'user',
        createdById: 'local_user', sourceAgentRunId: null, closedByType: null,
        closedById: null, closedByAgentRunId: null,
        createdAt: '2026-07-23T00:00:00Z', updatedAt: '2026-07-23T00:00:00Z',
        closedAt: null, availableActions: ['update']
      }],
      messages: [], messageDeliveries: [], turns: [], agentRuns: [], contextManifests: [],
      executionEvidence: [], agentRunFileChanges: [], approvals: [], actions: [], timeline: []
    }
    const markup = renderToStaticMarkup(createElement(TaskPanel, {
      snapshot,
      busy: false,
      onTasksChanged: async () => undefined
    }))
    const emptyMarkup = renderToStaticMarkup(createElement(TaskPanel, {
      snapshot: { ...snapshot, tasks: [] },
      busy: false,
      onTasksChanged: async () => undefined
    }))

    expect(markup).toContain('task-action-row')
    expect(markup).toContain('task-new-button')
    expect(markup).toContain('新建')
    expect(markup).toContain('实现 Task 工具')
    expect(markup).not.toContain('跨消息持续跟踪，不自动唤醒负责人。')
    expect(markup).toContain('筛选任务状态')
    expect(markup).toContain('沐瓦')
    expect(markup).not.toContain('acceptanceCriteria')
    expect(markup).not.toContain('长期事项')
    expect(markup).not.toContain('创建或指派不会唤醒队员')
    expect(emptyMarkup).toContain('新建')
    expect(emptyMarkup).not.toContain('普通对话不需要 Task')
    expect(emptyMarkup).not.toContain('empty-inline')
  })

  it('explains context blockers and A2A delivery without relying on color', () => {
    expect(agentRunPresentation({ status: 'failed', waitReason: null, terminalReasonCode: 'adapter_installation_disabled' })).toEqual({ label: '所选 Runtime 已停用', tone: 'danger' })
    expect(agentRunPresentation({ status: 'queued', waitReason: null })).toEqual({ label: '启动中…', tone: 'neutral' })
    expect(agentRunPresentation({ status: 'queued', waitReason: null }, false, true)).toEqual({ label: '执行中', tone: 'info' })
    expect(agentRunPresentation({ status: 'running', waitReason: 'runtime_initializing' })).toEqual({ label: '启动中…', tone: 'neutral' })
    expect(agentRunPresentation({ status: 'waiting', waitReason: 'delivery_unknown' })).toEqual({
      label: '投递待确认',
      tone: 'danger'
    })
    expect(agentRunPresentation({ status: 'waiting', waitReason: 'recovery_blocked' })).toEqual({
      label: '结果待确认',
      tone: 'danger'
    })
    expect(agentRunPresentation({ status: 'waiting', waitReason: 'network_recovery' })).toEqual({
      label: '连接中断，等待恢复',
      tone: 'attention'
    })
    expect(agentRunPresentation({
      status: 'running',
      waitReason: null,
      failure: {
        runtimeKind: 'opencode-cli',
        origin: 'runtime',
        phase: 'execution',
        code: 'runtime_network_interrupted',
        summary: '网络连接中断',
        detail: null,
        retryable: true
      }
    })).toEqual({
      label: '正在恢复',
      tone: 'attention'
    })
    expect(agentRunPresentation({
      status: 'waiting',
      waitReason: 'network_recovery_blocked'
    })).toEqual({ label: '需要处理', tone: 'danger' })
    expect(agentRunWaitDetail('recovery_blocked')).toContain('原请求不会自动重发')
    expect(agentRunWaitDetail('network_recovery')).toContain('确认输入未被接收')
    expect(agentRunWaitDetail('network_recovery_blocked')).toContain('需要处理')
    expect(agentRunPresentation({ status: 'running', waitReason: null }, true)).toEqual({
      label: '正在停止…',
      tone: 'neutral'
    })
    expect(agentRunPresentation({ status: 'cancelled', waitReason: null }, true)).toEqual({
      label: '已停止',
      tone: 'neutral'
    })
    expect(agentRunPresentation({
      status: 'cancelled',
      waitReason: null,
      terminalReasonCode: 'planned_shutdown_cancelled'
    })).toEqual({
      label: '已停止',
      tone: 'neutral'
    })
    expect(agentRunTerminalNote({
      terminalReasonCode: 'planned_shutdown_cancelled'
    })).toBe('因 Rovai 计划关闭，执行引擎已确认取消本次执行。')
    expect(agentRunPresentation({
      status: 'failed',
      waitReason: null,
      terminalReasonCode: 'runtime_interrupted'
    })).toEqual({
      label: '执行已中断',
      tone: 'neutral'
    })
    expect(agentRunTerminalNote({
      terminalReasonCode: 'runtime_interrupted'
    })).toBe('执行连续性已中断，最终结果无法确认；本次执行未被记为已取消。')
    expect(agentRunTerminalNote({ terminalReasonCode: null })).toBeNull()
    expect(formatByteSize(4_096)).toBe('4.0 KB')
  })

  it('drops 100,000 transient Command output frames before Renderer state', () => {
    let accepted = 0
    for (let index = 0; index < 100_000; index += 1) {
      const event = liveRuntimeEventFromCore({
        method: 'command.output.delta',
        params: {
          agentRunId: 'run-output-heavy',
          executionEpoch: 3,
          payload: { itemId: 'command-1', delta: `frame-${index}` }
        }
      }, `transient-${index}`)
      if (event !== null) accepted += 1
    }
    expect(accepted).toBe(0)
  })

  it('groups execution events by current Run while preserving snapshot authority and stable time order', () => {
    const evidence = (
      id: string,
      agentRunId: string,
      sequence: number,
      occurredAt: string,
      source: string
    ): AgentRunExecutionEvidenceView => ({
      id,
      agentRunId,
      executionEpoch: 1,
      sequence,
      eventType: 'agent.text.delta',
      kind: 'narration',
      phase: 'updated',
      payload: { source },
      canonical: null,
      contentBlobId: null,
      contentByteCount: 0,
      isTruncated: false,
      occurredAt
    })
    const sharedTime = '2026-09-03T08:00:01Z'
    const buckets = groupExecutionEventsByRunId(
      [{ id: 'run-a' }, { id: 'run-b' }, { id: 'run-empty' }],
      [
        evidence('snapshot-z', 'run-a', 2, sharedTime, 'snapshot-z'),
        evidence('snapshot-a', 'run-a', 3, sharedTime, 'snapshot-a'),
        evidence('snapshot-b', 'run-b', 1, sharedTime, 'snapshot-b')
      ],
      [{
        id: 'snapshot-z',
        agentRunId: 'run-a',
        eventType: 'agent.text.delta',
        payload: { source: 'live-duplicate' },
        createdAt: '2026-09-03T08:00:00Z'
      }, {
        id: 'live-y',
        agentRunId: 'run-a',
        eventType: 'agent.text.delta',
        payload: { source: 'live-y' },
        createdAt: sharedTime
      }, {
        id: 'outside-camp',
        agentRunId: 'run-outside',
        eventType: 'agent.text.delta',
        payload: { source: 'outside' },
        createdAt: sharedTime
      }]
    )

    expect(buckets.get('run-a')?.map((event) => event.id)).toEqual([
      'snapshot-z',
      'snapshot-a',
      'live-y'
    ])
    expect(buckets.get('run-a')?.[0]?.payload).toEqual({ source: 'snapshot-z' })
    expect(buckets.get('run-b')?.map((event) => event.id)).toEqual(['snapshot-b'])
    expect(buckets.has('run-empty')).toBe(false)
    expect(buckets.has('run-outside')).toBe(false)
  })

  it('omits live reasoning summaries while projecting narration, plans and execution steps', () => {
    const reasoningEvent = liveRuntimeEventFromCore({
      method: 'agent.reasoning.summary.delta',
      params: {
        agentRunId: 'run-muwa',
        payload: { itemId: 'reasoning-1', delta: '先检查现有实现。' }
      }
    }, 'live-1')
    expect(reasoningEvent).toBeNull()

    const captured = [
      reasoningEvent,
      liveRuntimeEventFromCore({
        method: 'agent.text.delta',
        params: {
          agentRunId: 'run-muwa',
          payload: { itemId: 'message-1', delta: '正在核对时间线。' }
        }
      }, 'live-2'),
      liveRuntimeEventFromCore({
        method: 'runtime.plan',
        params: {
          agentRunId: 'run-muwa',
          payload: {
            explanation: '定位后再修改。',
            plan: [
              { step: '检查事件流', status: 'completed' },
              { step: '补充界面投影', status: 'inProgress' }
            ]
          }
        }
      }, 'live-3'),
      liveRuntimeEventFromCore({
        method: 'activity.started',
        params: {
          agentRunId: 'run-muwa',
          canonical: canonicalActivity('command-1', {
            activityDomain: 'shell', semanticKind: 'shell.execute',
            presentationHint: '执行 Shell 命令', phase: 'started', outcome: 'unknown'
          }),
          payload: {
            item: {
              id: 'command-1',
              type: 'commandExecution',
              command: 'pnpm test',
              status: 'inProgress'
            }
          }
        }
      }, 'live-4')
    ].filter((value) => value !== null)

    const progress = buildLiveExecutionProgress(captured, 'run-muwa')
    expect(progress.items.map((item) => item.kind)).toEqual([
      'narration', 'plan', 'tool'
    ])
    expect(progress.items[0]).toMatchObject({ body: '正在核对时间线。' })
    expect(progress.items[1]).toMatchObject({
      plan: [
        { step: '检查事件流', status: 'completed' },
        { step: '补充界面投影', status: 'inProgress' }
      ]
    })
    expect(progress.items[2]).toMatchObject({
      step: {
        title: 'pnpm test',
        detail: '$ pnpm test',
        status: 'running'
      }
    })
    expect(liveRuntimeEventFromCore({ method: 'runtime.usage', params: {} }, 'ignored')).toBeNull()

    const historicalProgress = buildLiveExecutionProgress([{
      id: 'reasoning-1',
      agentRunId: 'run-muwa',
      eventType: 'agent.reasoning.summary.delta',
      payload: { itemId: 'reasoning-1', delta: '不会显示的思考摘要。' },
      createdAt: '2026-07-28T05:00:04Z'
    },
      {
        id: 'live-5',
        agentRunId: 'run-muwa',
        eventType: 'activity.completed',
        payload: {
          item: {
            id: 'reasoning-1',
            type: 'reasoning',
            status: 'completed'
          }
        },
        createdAt: '2026-07-28T05:00:05Z'
      }
    ], 'run-muwa')
    expect(historicalProgress.items).toEqual([])
  })

  it('folds Codex Compaction phases into one non-Tool item with explicit expansion content', () => {
    const compactionEvents = [
      liveRuntimeEventFromCore({
        method: 'runtime.compaction.display',
        params: {
          agentRunId: 'run-compact',
          evidenceId: 'evidence-started',
          payload: {
            schemaVersion: 1,
            compactionId: 'compact-1',
            adapterKind: 'codex-cli',
            phase: 'started'
          }
        }
      }, 'compact-started'),
      liveRuntimeEventFromCore({
        method: 'runtime.compaction.display',
        params: {
          agentRunId: 'run-compact',
          evidenceId: 'evidence-completed',
          payload: {
            schemaVersion: 1,
            compactionId: 'compact-1',
            adapterKind: 'codex-cli',
            phase: 'completed',
            completionEvidence: 'native_terminal',
            tokens: { before: 128_420, after: 61_208 },
            messages: { compacted: 37 },
            elapsedMs: 1_420,
            summaryText: 'The conversation focused on preserving explicit boundaries.'
          }
        }
      }, 'compact-completed')
    ].filter((event) => event !== null)

    const progress = buildLiveExecutionProgress(compactionEvents, 'run-compact')
    expect(progress.items).toHaveLength(1)
    expect(progress.items[0]).toMatchObject({
      key: 'compaction:compact-1',
      kind: 'compaction',
      compaction: {
        phase: 'completed',
        tokens: { before: 128_420, after: 61_208 },
        messages: { compacted: 37 }
      }
    })
    const item = progress.items[0].kind === 'compaction'
      ? progress.items[0].compaction
      : null
    expect(item).not.toBeNull()
    expect(runtimeCompactionIsExpandable(item!)).toBe(true)
    expect(runtimeCompactionTitle(item!)).toBe('压缩会话上下文 · Codex · 128.4K → 61.2K')
    expect(runtimeCompactionDetailText(item!)).toBe([
      '压缩前：128,420 tokens',
      '压缩后：61,208 tokens',
      '减少：67,212 tokens · 52.3%',
      '整理消息：37',
      '耗时：1.42 秒',
      '',
      '会话摘要',
      '',
      'The conversation focused on preserving explicit boundaries.'
    ].join('\n'))
  })

  it('keeps metadata-only Compaction static and selects only its truncated local evidence', () => {
    const progress = buildLiveExecutionProgress([{
      id: 'evidence-compact',
      agentRunId: 'run-compact-static',
      eventType: 'runtime.compaction.display',
      payload: {
        schemaVersion: 1,
        compactionId: 'compact-static',
        adapterKind: 'codebuddy-cli',
        phase: 'completed',
        completionEvidence: 'post_compaction_boundary',
        elapsedMs: 800
      },
      createdAt: '2026-09-02T00:00:00Z'
    }], 'run-compact-static')
    const item = progress.items[0].kind === 'compaction'
      ? progress.items[0].compaction
      : null
    expect(runtimeCompactionTitle(item!)).toBe('已进入压缩后的新上下文 · CodeBuddy')
    expect(runtimeCompactionIsExpandable(item!)).toBe(false)
    expect(runtimeCompactionDetailText(item!)).toBeNull()

    const evidence = {
      id: 'evidence-compact', agentRunId: 'run-compact-static', executionEpoch: 1,
      sequence: 1, eventType: 'runtime.compaction.display', kind: 'step',
      phase: 'completed', payload: {
        schemaVersion: 1, compactionId: 'compact-static', adapterKind: 'codebuddy-cli',
        phase: 'completed', summaryText: 'preview'
      }, contentBlobId: 'blob-1', contentByteCount: 20_000, isTruncated: true,
      occurredAt: '2026-09-02T00:00:00Z', canonical: null
    } satisfies AgentRunExecutionEvidenceView
    const selected = selectCompleteExecutionEvidence([evidence])
    expect(selected.byCompactionId.get('compact-static')?.id).toBe('evidence-compact')
    expect(selected.byToolId.size).toBe(0)
  })

  it.each(['message-1', null])('keeps complete streaming narration for item %s', (itemId) => {
    const deltas = [
      '正文开头🙂\n\n```text\n'.padEnd(4_000, '文'),
      '甲',
      '文'.repeat(4_000),
      '\n```\n\n正文末尾🙂'
    ]
    const events: LiveRuntimeEvent[] = []
    let body = ''
    for (const delta of deltas) {
      body += delta
      events.push({
        id: `text-${events.length}`, agentRunId: 'run-long-text', eventType: 'agent.text.delta',
        payload: { itemId, delta }, createdAt: '2026-08-31T00:00:00Z'
      })
      const progress = buildLiveExecutionProgress(events, 'run-long-text')
      const narration = progress.items.find((item) => item.kind === 'narration')
      expect(progress.items).toHaveLength(1)
      expect(narration?.body).toHaveLength(body.length)
      expect(narration?.body).toBe(body)
    }
  })

  it('keeps complete plan explanations across updates', () => {
    const explanation = '计划开头🙂'.padEnd(2_000, '文')
    const plan = [{ step: '核对正文完整性', status: 'inProgress' }]
    const events: LiveRuntimeEvent[] = [{
      id: 'plan-1', agentRunId: 'run-long-plan', eventType: 'runtime.plan',
      payload: { explanation, plan }, createdAt: '2026-08-31T00:00:00Z'
    }]
    let body = explanation
    for (const delta of ['甲', `${'文'.repeat(4_000)}计划末尾🙂`]) {
      body += delta
      events.push({
        id: `plan-${events.length + 1}`, agentRunId: 'run-long-plan', eventType: 'runtime.plan.delta',
        payload: { delta }, createdAt: '2026-08-31T00:00:01Z'
      })
      const item = buildLiveExecutionProgress(events, 'run-long-plan').items
        .find((item) => item.kind === 'plan')
      expect(item?.explanation).toHaveLength(body.length)
      expect(item).toMatchObject({ explanation: body, plan })
    }
  })

  it('omits anonymous ACP thoughts without merging narration across tool boundaries', () => {
    const progress = buildLiveExecutionProgress([{
      id: 'thought-1', agentRunId: 'run-acp', eventType: 'agent.thought.delta',
      payload: { itemId: null, delta: '先检查' }, createdAt: '2026-08-03T00:00:01Z'
    }, {
      id: 'thought-2', agentRunId: 'run-acp', eventType: 'agent.thought.delta',
      payload: { itemId: null, delta: '页面。' }, createdAt: '2026-08-03T00:00:02Z'
    }, {
      id: 'text-1', agentRunId: 'run-acp', eventType: 'agent.text.delta',
      payload: { itemId: null, delta: '第一段' }, createdAt: '2026-08-03T00:00:03Z'
    }, {
      id: 'text-2', agentRunId: 'run-acp', eventType: 'agent.text.delta',
      payload: { itemId: null, delta: '说明。' }, createdAt: '2026-08-03T00:00:04Z'
    }, {
      id: 'tool-1', agentRunId: 'run-acp', eventType: 'runtime.action',
      payload: { toolCallId: 'tool-1', title: '运行命令', status: 'completed' },
      createdAt: '2026-08-03T00:00:05Z'
    }, {
      id: 'text-3', agentRunId: 'run-acp', eventType: 'agent.text.delta',
      payload: { itemId: null, delta: '第二段' }, createdAt: '2026-08-03T00:00:06Z'
    }, {
      id: 'text-4', agentRunId: 'run-acp', eventType: 'agent.text.delta',
      payload: { itemId: null, delta: '说明。' }, createdAt: '2026-08-03T00:00:07Z'
    }], 'run-acp')

    expect(progress.items.map((item) => item.kind)).toEqual([
      'narration', 'tool', 'narration'
    ])
    expect(progress.items[0]).toMatchObject({ body: '第一段说明。' })
    expect(progress.items[2]).toMatchObject({ body: '第二段说明。' })
  })

  it('omits Runtime markup with no visible content after a Tool', () => {
    const progress = buildLiveExecutionProgress([{
      id: 'tool-1', agentRunId: 'run-renderless-narration', eventType: 'runtime.action',
      payload: { toolCallId: 'tool-1', title: 'Edit', status: 'completed' },
      createdAt: '2026-08-27T10:45:16Z'
    }, {
      id: 'thought-close', agentRunId: 'run-renderless-narration', eventType: 'agent.text.delta',
      payload: { itemId: null, delta: '</think>\n\n' },
      createdAt: '2026-08-27T10:45:17Z'
    }], 'run-renderless-narration')

    expect(progress.items.map((item) => item.kind)).toEqual(['tool'])
  })

  it('shows the latest Claude API retry while the AgentRun is still running', () => {
    const retryEvents = [1, 2].map((attempt) => liveRuntimeEventFromCore({
      method: 'runtime.diagnostic',
      params: {
        agentRunId: 'run-claude-retrying',
        payload: {
          diagnosticId: 'claude-api-retry',
          code: 'runtime_api_retrying',
          status: 'retrying',
          attempt,
          maxAttempts: 10,
          retryAfterSeconds: attempt === 1 ? 0 : 4,
          rawDetail: 'api_key=private-key'
        }
      }
    }, `retry-${attempt}`)).filter((event) => event !== null)
    const progress = buildLiveExecutionProgress(retryEvents, 'run-claude-retrying')
    expect(progress.items).toEqual([{
      key: 'diagnostic:claude-api-retry',
      kind: 'diagnostic',
      diagnostic: {
        id: 'claude-api-retry',
        code: 'runtime_api_retrying',
        status: 'retrying',
        attempt: 2,
        maxAttempts: 10,
        retryAfterSeconds: 4
      }
    }])

    const run: AgentRunView = {
      id: 'run-claude-retrying', threadTurnId: 'turn-1', conversationId: 'conversation-claude',
      agentId: 'agent-claude', taskId: null, responsibilityKey: 'direct:agent-claude',
      responsibilityGeneration: 0, purpose: '检查 API', completionRole: 'required',
      status: 'running', waitReason: null, cancelRequestedAt: null, cancelReasonCode: null,
      cancelAcknowledgedAt: null, executionEpoch: 1, terminalResolutionSource: null,
      terminalReasonCode: null, failure: null, runtimeModel: null,
      permissionSemantics: 'runtime_managed_v2', invocationKind: 'direct',
      triggerDeliveryGeneration: 0, a2aParentAgentRunId: null, a2aRootAgentRunId: null,
      a2aDepth: 0, executionEvidenceCount: 2, executionEvidenceChangeSequence: 2,
      hasUnsettledExternalEffects: false,
      workspace: { path: '/repo' }, startingGitObservation: null, endingGitObservation: null,
      version: 1, createdAt: '2026-08-20T15:50:27Z', startedAt: '2026-08-20T15:50:28Z',
      endedAt: null, updatedAt: '2026-08-20T15:50:29Z'
    }
    const markup = renderToStaticMarkup(createElement(RunExecutionDisclosure, {
      run, progress, threadId: 'camp-1', focused: true
    }))
    expect(markup).toContain('class="runtime-retry-notice"')
    expect(markup).toContain('Claude Code API 暂时不可用')
    expect(markup).toContain('将在 4 秒后重试（第 2/10 次）')
    expect(markup).toContain('本次执行尚未结束，可继续等待或停止执行。')
    expect(markup).toContain('等待 Claude Code 自动重试（2/10）')
    expect(markup).not.toContain('private-key')
  })

  it('keeps native Fast feedback scoped to its Run without inferring missing state', () => {
    const states = ['unknown', 'fast', 'standard', 'cooldown'] as const
    const events = states.map((state, i) => liveRuntimeEventFromCore({ method: 'runtime.fast.observed',
      params: { agentRunId: 'fast-run', payload: { state, disabledReason: i === 3 ? 'Native cooldown reason' : null } }
    }, `fast-${i}`)!).filter(Boolean)
    const progress = buildLiveExecutionProgress(events, 'fast-run')
    expect(progress.items.map(item => item.kind === 'fast' ? item.state : null)).toEqual(states)
    expect(buildLiveExecutionProgress(events, 'another-run').items).toEqual([])
    const markup = renderToStaticMarkup(createElement(RunExecutionDisclosure, {
      run: { id: 'fast-run', status: 'running', executionEpoch: 1, executionEvidenceCount: 4,
        hasUnsettledExternalEffects: false, failure: null } as AgentRunView,
      progress, threadId: 'camp-1', focused: true
    }))
    for (const label of ['Fast 实际状态未确认', '原生反馈：Fast', '原生反馈：标准速度', '原生反馈：Fast 冷却中', 'Native cooldown reason']) {
      expect(markup).toContain(label)
    }
    expect(markup).not.toContain('已按标准模式执行')
    expect(markup).not.toContain('正在重试')
  })

  it('keeps the complete Tool chronology after more than twelve operations', () => {
    const progress = buildLiveExecutionProgress(Array.from({ length: 15 }, (_, index) => ({
      id: `tool-evidence-${index + 1}`,
      agentRunId: 'run-long',
      eventType: 'runtime.action',
      payload: {
        toolCallId: `tool-${index + 1}`,
        status: 'completed',
        output: `result-${index + 1}`
      },
      canonical: canonicalActivity(`tool-${index + 1}`, {
        presentationHint: `Tool ${index + 1}`,
        firstEvidenceSequence: index + 1,
        lastEvidenceSequence: index + 1
      }),
      createdAt: `2026-08-18T00:00:${String(index).padStart(2, '0')}Z`
    })), 'run-long')

    expect(progress.items).toHaveLength(15)
    expect(progress.items[0]).toMatchObject({
      kind: 'tool',
      step: { id: 'tool-1', title: 'Tool 1', detail: 'result-1' }
    })
    expect(progress.items[14]).toMatchObject({
      kind: 'tool',
      step: { id: 'tool-15', title: 'Tool 15', detail: 'result-15' }
    })
  })

  it('preserves canonical identity when rebuilding terminal execution history', () => {
    const canonical = canonicalActivity('command-1', {
      activityDomain: 'shell', semanticKind: 'shell.execute',
      presentationHint: '读取 SKILL.md', phase: 'terminal', outcome: 'succeeded',
      sourceEvidenceIds: ['command-started', 'command-completed'],
      firstEvidenceSequence: 1, lastEvidenceSequence: 2, revision: 2
    })
    const evidence: AgentRunExecutionEvidenceView[] = [{
      id: 'command-started', agentRunId: 'run-terminal', executionEpoch: 1, sequence: 1,
      eventType: 'activity.started', kind: 'command', phase: 'started',
      payload: {
        item: {
          id: 'native-command-1', type: 'commandExecution',
          command: 'sed -n 1,120p SKILL.md', status: 'inProgress',
          commandActions: [{ type: 'read', path: 'SKILL.md' }]
        }
      },
      canonical,
      contentBlobId: null, contentByteCount: 0, isTruncated: false,
      occurredAt: '2026-08-12T03:14:07Z'
    }, {
      id: 'command-completed', agentRunId: 'run-terminal', executionEpoch: 1, sequence: 2,
      eventType: 'activity.completed', kind: 'command', phase: 'completed',
      payload: {
        item: {
          id: 'native-command-1', type: 'commandExecution',
          command: 'sed -n 1,120p SKILL.md', status: 'completed',
          commandActions: [{ type: 'read', path: 'SKILL.md' }]
        }
      },
      canonical,
      contentBlobId: null, contentByteCount: 0, isTruncated: false,
      occurredAt: '2026-08-12T03:14:08Z'
    }]

    const progress = buildLiveExecutionProgress(
      evidence.map(liveRuntimeEventFromExecutionEvidence),
      'run-terminal'
    )

    expect(progress.items).toEqual([expect.objectContaining({
      kind: 'tool',
      step: expect.objectContaining({
        id: 'command-1',
        title: 'sed -n 1,120p SKILL.md',
        status: 'completed'
      })
    })])
  })

  it('does not present a denied or not-executed canonical outcome as completed', () => {
    const progress = buildLiveExecutionProgress([{
      id: 'tool-denied', agentRunId: 'run-acp', eventType: 'runtime.action',
      payload: { toolCallId: 'tool-1', status: 'declined' },
      canonical: canonicalActivity('tool-1', {
        activityDomain: 'tool', phase: 'terminal', outcome: 'not_executed'
      }),
      createdAt: '2026-08-05T00:00:00Z'
    }], 'run-acp')

    expect(progress.items[0]).toMatchObject({
      kind: 'tool',
      step: { status: 'skipped' }
    })
  })

  it('projects cancelled activity and unfinished activity in a cancelled run as stopped', () => {
    const progress = buildLiveExecutionProgress([{
      id: 'tool-cancelled', agentRunId: 'run-cancelled', eventType: 'runtime.action',
      payload: { toolCallId: 'tool-1', status: 'cancelled' },
      canonical: canonicalActivity('tool-1', {
        activityDomain: 'shell', phase: 'terminal', outcome: 'cancelled'
      }),
      createdAt: '2026-08-18T02:59:19Z'
    }], 'run-cancelled')

    expect(progress.items[0]).toMatchObject({
      kind: 'tool',
      step: { status: 'stopped' }
    })
    expect(activityStatusForAgentRun('running', 'cancelled')).toBe('stopped')
    expect(activityStatusForAgentRun('completed', 'cancelled')).toBe('completed')
    expect(activityStatusForAgentRun('running', 'failed')).toBe('recorded')
  })

  it('projects an interrupted terminal as stopped without claiming cancellation', () => {
    const canonical = canonicalActivity('command-interrupted', {
      activityDomain: 'shell', phase: 'terminal', outcome: 'unsettled'
    })
    const progress = buildLiveExecutionProgress([{
      id: 'command-interrupted-terminal',
      agentRunId: 'run-interrupted',
      eventType: 'activity.completed',
      payload: {
        reasonCode: 'runtime_interrupted',
        item: {
          id: 'command-interrupted',
          type: 'commandExecution',
          status: 'interrupted',
          command: 'long-running-command',
          aggregatedOutput: null
        }
      },
      canonical,
      createdAt: '2026-08-18T03:00:00Z'
    }], 'run-interrupted')

    expect(canonical.outcome).toBe('unsettled')
    expect(progress.items[0]).toMatchObject({
      kind: 'tool',
      step: { status: 'stopped' }
    })
  })

  it('shows only a failed AgentRun original error and places it after existing execution records', () => {
    const run: AgentRunView = {
      id: 'run-claude-failed', threadTurnId: 'turn-1', conversationId: 'conversation-claude',
      agentId: 'agent-claude', taskId: null, responsibilityKey: 'direct:agent-claude',
      responsibilityGeneration: 0, purpose: '检查仓库', completionRole: 'required',
      status: 'failed', waitReason: null, cancelRequestedAt: null, cancelReasonCode: null, cancelAcknowledgedAt: null, executionEpoch: 1,
      terminalResolutionSource: 'runtime_terminal', terminalReasonCode: null,
      failure: {
        runtimeKind: 'claude-code-cli', origin: 'runtime', phase: 'terminal',
        code: 'runtime_rate_limited', summary: '请求受到速率限制',
        detail: '请稍后重试。', retryable: true
      },
      runtimeModel: null,
      permissionSemantics: 'runtime_managed_v2', invocationKind: 'direct', triggerDeliveryGeneration: 0,
      a2aParentAgentRunId: null, a2aRootAgentRunId: null, a2aDepth: 0,
      executionEvidenceCount: 0, executionEvidenceChangeSequence: 0,
      hasUnsettledExternalEffects: false,
      workspace: { path: '/repo' }, startingGitObservation: null, endingGitObservation: null,
      version: 1, createdAt: '2026-08-18T00:00:00Z', startedAt: '2026-08-18T00:00:01Z',
      endedAt: '2026-08-18T00:00:02Z', updatedAt: '2026-08-18T00:00:02Z'
    }

    const markup = renderToStaticMarkup(createElement(RunExecutionDisclosure, {
      run, threadId: 'camp-1'
    }))
    expect(markup).toContain('<details class="execution-disclosure worked is-terminal" open="">')
    expect(markup).toContain('class="process-disclosure-label"')
    expect(markup).toContain('class="process-disclosure-slot"')
    expect(markup).toContain('<path d="m4.75 6.25 3.25 3.5 3.25-3.5"></path>')
    expect(markup).not.toContain('⌄')
    expect(markup).toContain('请稍后重试。')
    expect(markup).not.toContain('Claude Code 返回错误')
    expect(markup).not.toContain('请求受到速率限制')
    expect(markup).not.toContain('Rovai 内部错误')

    const positionedMarkup = renderToStaticMarkup(createElement(RunExecutionDisclosure, {
      run,
      progress: {
        items: [{
          key: 'narration:before-failure',
          kind: 'narration',
          body: '已执行前置检查。'
        }]
      },
      threadId: 'camp-1'
    }))
    expect(positionedMarkup.indexOf('已执行前置检查。')).toBeGreaterThan(-1)
    expect(positionedMarkup.indexOf('请稍后重试。'))
      .toBeGreaterThan(positionedMarkup.indexOf('已执行前置检查。'))
  })

  it('mounts Run details only after a terminal Run is focused while keeping non-terminal details immediate', async () => {
    const run: AgentRunView = {
      id: 'run-lazy-history', threadTurnId: 'turn-1', conversationId: 'conversation-lazy',
      agentId: 'agent-lazy', taskId: null, responsibilityKey: 'direct:agent-lazy',
      responsibilityGeneration: 0, purpose: '检查懒挂载', completionRole: 'required',
      status: 'succeeded', waitReason: null, cancelRequestedAt: null, cancelReasonCode: null,
      cancelAcknowledgedAt: null, executionEpoch: 1, terminalResolutionSource: null,
      terminalReasonCode: null, failure: null, runtimeModel: null,
      permissionSemantics: 'runtime_managed_v2', invocationKind: 'direct',
      triggerDeliveryGeneration: 0, a2aParentAgentRunId: null, a2aRootAgentRunId: null,
      a2aDepth: 0, executionEvidenceCount: 1, executionEvidenceChangeSequence: 1,
      hasUnsettledExternalEffects: false,
      workspace: { path: '/repo' }, startingGitObservation: null, endingGitObservation: null,
      version: 1, createdAt: '2026-09-03T08:00:00Z', startedAt: '2026-09-03T08:00:01Z',
      endedAt: '2026-09-03T08:00:02Z', updatedAt: '2026-09-03T08:00:02Z'
    }
    const progress = {
      items: [{
        key: 'narration:lazy',
        kind: 'narration' as const,
        body: '仅在详情激活后渲染'
      }]
    }

    const collapsedMarkup = renderToStaticMarkup(createElement(RunExecutionDisclosure, {
      run, progress, threadId: 'camp-1'
    }))
    expect(collapsedMarkup).toContain('<details class="execution-disclosure worked is-terminal">')
    expect(collapsedMarkup).toContain('class="process-disclosure-label"')
    expect(collapsedMarkup).not.toContain('class="process-content"')
    expect(collapsedMarkup).not.toContain('仅在详情激活后渲染')

    const focusedMarkup = renderToStaticMarkup(createElement(RunExecutionDisclosure, {
      run, progress, threadId: 'camp-1', focused: true
    }))
    expect(focusedMarkup).toContain('class="process-content"')
    expect(focusedMarkup).toContain('仅在详情激活后渲染')

    const waitingMarkup = renderToStaticMarkup(createElement(RunExecutionDisclosure, {
      run: {
        ...run,
        id: 'run-lazy-waiting',
        status: 'waiting' as const,
        waitReason: 'recovery_blocked' as const,
        endedAt: null
      },
      progress,
      threadId: 'camp-1'
    }))
    expect(waitingMarkup).toContain('class="process-content"')
    expect(waitingMarkup).toContain('仅在详情激活后渲染')
    expect(waitingMarkup).toContain('结果无法确认')
    expect(waitingMarkup).toContain('清理完成后，后续消息会按正常顺序继续执行')

    const networkBlockedMarkup = renderToStaticMarkup(createElement(RunExecutionDisclosure, {
      run: {
        ...run,
        id: 'run-network-recovery-blocked',
        status: 'waiting' as const,
        waitReason: 'network_recovery_blocked' as const,
        endedAt: null
      },
      progress,
      threadId: 'camp-1'
    }))
    expect(networkBlockedMarkup).toContain('自动恢复已停止')
    expect(networkBlockedMarkup).not.toContain('process-spinner')

    const languageApi = languageTestApi
    await changeInterfaceLanguage(languageApi, 'en')
    try {
      const englishMarkup = renderToStaticMarkup(createElement(RunExecutionDisclosure, {
        run: { ...run, status: 'waiting', waitReason: 'recovery_blocked', endedAt: null },
        progress,
        threadId: 'camp-1'
      }))
      expect(englishMarkup).toContain('The Agent accepted the task, but Rovai AI cannot confirm its final result after restart.')
      expect(englishMarkup).toContain('Outcome could not be confirmed')
      expect(englishMarkup).toContain('The original request will not be sent again automatically.')
      expect(englishMarkup).toContain('仅在详情激活后渲染')
      expect(englishMarkup).not.toContain('原请求不会自动重发')
    } finally {
      await changeInterfaceLanguage(languageApi, 'zh-CN')
    }
  })

  it('does not present an ACP protocol kind as Copilot execution detail', () => {
    const progress = buildLiveExecutionProgress([{
      id: 'copilot-tool-call', agentRunId: 'run-copilot', eventType: 'runtime.action',
      payload: {
        toolCallId: 'tool-1', kind: 'execute', title: '检查工作区状态', status: 'pending'
      },
      canonical: canonicalActivity('tool-1', {
        activityDomain: 'shell', semanticKind: 'shell.execute',
        presentationHint: '检查工作区状态', phase: 'started', outcome: 'unknown'
      }),
      createdAt: '2026-08-14T00:00:00Z'
    }], 'run-copilot')

    expect(progress.items[0]).toMatchObject({
      kind: 'tool',
      step: {
        title: '检查工作区状态',
        detail: '',
        status: 'running'
      }
    })
    expect(executionEvidenceResultText('runtime.action', { kind: 'execute' })).toBeNull()

    const run: AgentRunView = {
      id: 'run-copilot', threadTurnId: 'turn-1', conversationId: 'conversation-copilot',
      agentId: 'agent-copilot', taskId: null, responsibilityKey: 'direct:agent-copilot',
      responsibilityGeneration: 0, purpose: '检查工作区状态', completionRole: 'required',
      status: 'running', waitReason: null, cancelRequestedAt: null, cancelReasonCode: null, cancelAcknowledgedAt: null, executionEpoch: 1,
      terminalResolutionSource: null, terminalReasonCode: null,
      failure: null,
      runtimeModel: null,
      permissionSemantics: 'runtime_managed_v2', invocationKind: 'direct', triggerDeliveryGeneration: 0,
      a2aParentAgentRunId: null, a2aRootAgentRunId: null, a2aDepth: 0,
      executionEvidenceCount: 1, executionEvidenceChangeSequence: 1,
      hasUnsettledExternalEffects: false,
      workspace: { path: '/repo' }, startingGitObservation: null, endingGitObservation: null,
      version: 1, createdAt: '2026-08-14T00:00:00Z', startedAt: '2026-08-14T00:00:01Z',
      endedAt: null, updatedAt: '2026-08-14T00:00:02Z'
    }
    const markup = renderExpandedExecution({
      run, progress, threadId: 'camp-1', focused: true
    })
    expect(markup).toContain('tool-call-static')
    expect(markup).toContain('class="tool-activity-group status-running"')
    expect(markup).toContain('aria-label="执行中：检查工作区状态"')
    expect(markup).not.toContain('class="tool-group-count"')
    expect(markup).toContain('aria-live="polite"')
    expect(markup).not.toContain('<span>Thinking</span>')
    expect(markup).not.toContain('<details class="process-action tool-call-disclosure')
    expect(markup).not.toContain('tool-call-disclosure-slot is-placeholder')
    expect(markup).not.toContain('>execute<')
  })

  it('shows a transient thinking tail after a settled Tool group without changing Tool identity', () => {
    const settledTool = {
      key: 'tool:settled',
      kind: 'tool' as const,
      step: {
        id: 'tool-settled',
        title: 'pnpm test',
        publicCommand: 'pnpm test',
        publicResult: 'Tests passed',
        detail: 'Tests passed',
        status: 'completed' as const,
        activityDomain: 'shell',
        iconKind: 'terminal' as const,
        toolName: null,
        credibility: 'runtime_structured' as const
      }
    }
    const run: AgentRunView = {
      id: 'run-live-tail', threadTurnId: 'turn-live-tail', conversationId: 'conversation-live-tail',
      agentId: 'agent-live-tail', taskId: null, responsibilityKey: 'direct:agent-live-tail',
      responsibilityGeneration: 0, purpose: '验证连续操作摘要', completionRole: 'required',
      status: 'running', waitReason: null, cancelRequestedAt: null, cancelReasonCode: null,
      cancelAcknowledgedAt: null, executionEpoch: 1, terminalResolutionSource: null,
      terminalReasonCode: null, failure: null, runtimeModel: null,
      permissionSemantics: 'runtime_managed_v2', invocationKind: 'direct',
      triggerDeliveryGeneration: 0, a2aParentAgentRunId: null, a2aRootAgentRunId: null,
      a2aDepth: 0, executionEvidenceCount: 1, executionEvidenceChangeSequence: 1,
      hasUnsettledExternalEffects: false,
      workspace: { path: '/repo' }, startingGitObservation: null, endingGitObservation: null,
      version: 1, createdAt: '2026-08-26T00:00:00Z', startedAt: '2026-08-26T00:00:01Z',
      endedAt: null, updatedAt: '2026-08-26T00:00:02Z'
    }

    const liveTailMarkup = renderToStaticMarkup(createElement(RunExecutionDisclosure, {
      run,
      progress: { items: [settledTool] },
      threadId: 'camp-live-tail',
      focused: true
    }))
    expect(liveTailMarkup).toContain('class="tool-activity-group status-running"')
    expect(liveTailMarkup).toContain('aria-label="执行中：pnpm test"')
    expect(liveTailMarkup).toContain('running-text tool-group-current')
    expect(liveTailMarkup).not.toContain('class="tool-group-count"')
    expect(liveTailMarkup).not.toContain('<span>Thinking</span>')

    const thinkingTailMarkup = renderToStaticMarkup(createElement(RunExecutionDisclosure, {
      run,
      progress: { items: [settledTool], runtimePhase: 'thinking' },
      threadId: 'camp-live-tail',
      focused: true
    }))
    expect(thinkingTailMarkup).toContain('class="tool-activity-group status-completed"')
    expect(thinkingTailMarkup).toContain('aria-label="已完成 1 个步骤"')
    expect(thinkingTailMarkup).toContain('class="process-action current is-phase-feedback" role="status"')
    expect((thinkingTailMarkup.match(/title="思考中"/g) ?? [])).toHaveLength(1)
    expect(thinkingTailMarkup).not.toContain('aria-label="执行中：pnpm test"')

    const activeToolMarkup = renderToStaticMarkup(createElement(RunExecutionDisclosure, {
      run,
      progress: {
        items: [settledTool, {
          key: 'tool:next', kind: 'tool',
          step: { ...settledTool.step, id: 'tool-next', title: 'pnpm lint', publicCommand: 'pnpm lint', status: 'running' }
        }],
        runtimePhase: 'thinking'
      },
      threadId: 'camp-live-tail',
      focused: true
    }))
    expect(activeToolMarkup).toContain('aria-label="执行中：pnpm lint"')
    expect(activeToolMarkup).toContain('title="思考中"')

    const boundaryMarkup = renderToStaticMarkup(createElement(RunExecutionDisclosure, {
      run,
      progress: {
        items: [
          settledTool,
          { key: 'narration:boundary', kind: 'narration', body: '继续检查结果。' }
        ],
        runtimePhase: 'thinking'
      },
      threadId: 'camp-live-tail',
      focused: true
    }))
    expect(boundaryMarkup).toContain('class="tool-activity-group status-completed"')
    expect(boundaryMarkup).toContain('aria-label="已完成 1 个步骤"')
    expect(boundaryMarkup).toContain('title="思考中"')
    expect(boundaryMarkup).not.toMatch(/工作了|处理过程 ·|正在工作/)

    for (const items of [
      [{ key: 'narration:n', kind: 'narration' as const, body: '已检查正文。' }],
      [{ key: 'plan:p', kind: 'plan' as const, explanation: '检查计划', plan: [] }],
      [settledTool, { key: 'narration:n', kind: 'narration' as const, body: '继续检查。' }]
    ]) {
      const markup = renderToStaticMarkup(createElement(RunExecutionDisclosure, {
        run, progress: { items, runtimePhase: 'thinking', runtimeThinkingTitle: '检查调用链' },
        threadId: 'camp-live-tail', focused: true
      }))
      expect(markup).toContain('title="检查调用链"')
      expect(markup).not.toContain('title="思考中"')
    }
    const titledCollapsed = renderToStaticMarkup(createElement(RunExecutionDisclosure, {
      run, progress: { items: [settledTool], runtimePhase: 'thinking', runtimeThinkingTitle: 'Checking state' },
      threadId: 'camp-live-tail'
    }))
    expect(titledCollapsed).toContain('process-disclosure-label">Checking state</span>')
    for (const phase of ['imminent', 'started', 'completed']) {
      const compaction = buildLiveExecutionProgress([{
        id: `compact-${phase}`, agentRunId: run.id, eventType: 'runtime.compaction.display', createdAt: run.createdAt,
        payload: { schemaVersion: 1, compactionId: 'compact', adapterKind: 'codex-cli', phase }
      }], run.id)
      const markup = renderToStaticMarkup(createElement(RunExecutionDisclosure, {
        run, progress: { ...compaction, runtimePhase: 'thinking', runtimeThinkingTitle: '原生短标题' },
        threadId: 'camp-live-tail', focused: true
      }))
      expect(markup.includes('title="原生短标题"')).toBe(phase !== 'started')
    }
    for (const state of [
      { run: { ...run, status: 'waiting' as const, waitReason: 'action_approval' as const } },
      { run, cancelling: true },
      { run: { ...run, executionEpoch: run.executionEpoch + 1 } }
    ]) {
      const markup = renderToStaticMarkup(createElement(RunExecutionDisclosure, {
        ...state, progress: { items: [], runtimePhase: 'thinking', runtimePhaseEpoch: run.executionEpoch,
          runtimeThinkingTitle: '旧标题' }, threadId: 'camp-live-tail', focused: true
      }))
      expect(markup).not.toContain('title="旧标题"')
    }
    for (const runtimeThinkingTitle of ['', 'x'.repeat(81), 'line\nbreak', 'control\u0085inside']) {
      const markup = renderToStaticMarkup(createElement(RunExecutionDisclosure, {
        run, progress: { items: [settledTool], runtimePhase: 'thinking', runtimeThinkingTitle },
        threadId: 'camp-live-tail', focused: true
      }))
      expect(markup).toContain('title="思考中"')
    }
    const finalMarkup = renderToStaticMarkup(createElement(RunExecutionDisclosure, {
      run,
      progress: { items: [settledTool], runtimePhase: 'thinking' },
      finalBody: '最终正文已经到达',
      threadId: 'camp-live-tail',
      focused: true
    }))
    expect(finalMarkup).not.toContain('title="思考中"')

    const queuedMarkup = renderToStaticMarkup(createElement(RunExecutionDisclosure, {
      run: { ...run, status: 'queued', startedAt: null }, threadId: 'camp-live-tail', focused: true
    }))
    expect(queuedMarkup).toContain('<span>启动中…</span>')
    expect(queuedMarkup).not.toMatch(/等待开始|正在处理|工作了|处理过程 ·/)
    const backgroundMarkup = renderToStaticMarkup(createElement(RunExecutionDisclosure, {
      run, progress: { items: [settledTool] }, threadId: 'camp-live-tail'
    }))
    expect(backgroundMarkup).toContain('process-disclosure-label">执行中</span>')
    expect(backgroundMarkup).not.toMatch(/工作了|处理过程 ·/)
    const terminalMarkup = renderToStaticMarkup(createElement(RunExecutionDisclosure, {
      run: { ...run, status: 'succeeded', endedAt: '2026-08-26T00:00:14Z' },
      progress: { items: [settledTool], runtimePhase: 'thinking' }, threadId: 'camp-live-tail'
    }))
    expect(terminalMarkup).toContain('工作了 13 秒')
    expect(terminalMarkup).not.toContain('<span>Thinking</span>')
    expect(terminalMarkup).not.toContain('title="思考中"')

    const renderLive = (items: ReturnType<typeof buildLiveExecutionProgress>['items'] = [], finalBody: string | null = null): string =>
      renderToStaticMarkup(createElement(RunExecutionDisclosure, {
        run, progress: { items }, finalBody, threadId: 'camp-live-tail', focused: true
      }))
    expect(renderLive()).toContain('<span>执行中</span>')
    for (const items of [
      [{ key: 'narration:first', kind: 'narration' as const, body: '第一段流式正文' }],
      [{ key: 'plan:first', kind: 'plan' as const, explanation: '准备检查', plan: [] }]
    ]) {
      expect(renderLive(items)).not.toContain('role="status"')
      expect(renderLive(items)).not.toContain('工作了')
    }
    expect(renderLive([], '最终正文已经到达')).not.toContain('role="status"')
    const waitingMarkup = renderToStaticMarkup(createElement(RunExecutionDisclosure, {
      run: { ...run, status: 'waiting', waitReason: 'network_recovery' },
      progress: { items: [{ key: 'narration:previous', kind: 'narration', body: '已有正文' }] },
      threadId: 'camp-live-tail', focused: true
    }))
    expect(waitingMarkup).toContain('连接中断，等待恢复')
  })

  it('keeps Built-in Thread inputs behind nested Tool rows without exposing results', () => {
    const readResult = {
      mode: 'item',
      message: { messageId: 'message-1', body: '完整消息正文' }
    }
    const searchResult = {
      results: Array.from({ length: 14 }, (_, index) => ({
        messageId: `message-${index + 1}`,
        snippet: `search-result-${index + 1}`
      })),
      truncated: false,
      searchIncomplete: false
    }
    const builtInEvent = (
      operation: 'thread.read' | 'thread.search',
      result: unknown,
      sequence: number
    ) => ({
      id: `${operation}-${sequence}`,
      agentRunId: 'run-builtins',
      eventType: 'runtime.action',
      payload: {
        toolCallId: `${operation}-${sequence}`,
        status: 'completed',
        kind: 'builtin_tool_invocation',
        sourceAuthority: 'core',
        canonicalTool: operation,
        input: null,
        output: null,
        operationProjection: {
          operation,
          canonicalInput: { query: 'public-input-query' },
          canonicalResult: result
        },
        coreEnvelope: {
          contractVersion: 1,
          ok: true,
          operation,
          requestId: `private-request-${sequence}`,
          receipt: `private-receipt-${sequence}`,
          result
        }
      },
      canonical: canonicalActivity(`${operation}-${sequence}`, {
        toolName: operation,
        presentationHint: operation,
        firstEvidenceSequence: sequence,
        lastEvidenceSequence: sequence
      }),
      createdAt: `2026-08-18T00:00:0${sequence}Z`
    })
    const events = [
      builtInEvent('thread.read', readResult, 1),
      builtInEvent('thread.search', searchResult, 2)
    ]
    const progress = buildLiveExecutionProgress(events, 'run-builtins')
    expect(progress.items).toHaveLength(2)
    expect(progress.items[0]).toMatchObject({
      kind: 'tool',
      step: { title: 'thread.read' }
    })
    const readItem = progress.items[0]
    if (readItem.kind !== 'tool') throw new Error('Expected camp.read Tool progress')
    expect(JSON.parse(readItem.step.detail)).toEqual({ query: 'public-input-query' })
    expect(readItem.step.detail).not.toContain('coreEnvelope')
    expect(readItem.step.detail).not.toContain('private-request-1')

    const resultText = executionEvidenceResultText('runtime.action', events[1].payload)
    expect(resultText).not.toBeNull()
    expect(JSON.parse(resultText ?? 'null')).toEqual({ query: 'public-input-query' })
    expect(resultText).not.toContain('search-result-1')
    expect(resultText).not.toContain('private-request-2')

    const run: AgentRunView = {
      id: 'run-builtins', threadTurnId: 'turn-1', conversationId: 'conversation-builtins',
      agentId: 'agent-builtins', taskId: null, responsibilityKey: 'direct:agent-builtins',
      responsibilityGeneration: 0, purpose: '读取 Thread 历史', completionRole: 'required',
      status: 'succeeded', waitReason: null, cancelRequestedAt: null, cancelReasonCode: null, cancelAcknowledgedAt: null, executionEpoch: 1,
      terminalResolutionSource: null, terminalReasonCode: null,
      failure: null,
      runtimeModel: null,
      permissionSemantics: 'runtime_managed_v2', invocationKind: 'direct', triggerDeliveryGeneration: 0,
      a2aParentAgentRunId: null, a2aRootAgentRunId: null, a2aDepth: 0,
      executionEvidenceCount: 2, executionEvidenceChangeSequence: 2,
      hasUnsettledExternalEffects: false,
      workspace: { path: '/repo' }, startingGitObservation: null, endingGitObservation: null,
      version: 1, createdAt: '2026-08-18T00:00:00Z', startedAt: '2026-08-18T00:00:00Z',
      endedAt: '2026-08-18T00:00:02Z', updatedAt: '2026-08-18T00:00:02Z'
    }
    const markup = renderExpandedExecution({
      run, progress, threadId: 'camp-1', focused: true
    })
    expect(markup.match(/<details class="tool-activity-group/g)).toHaveLength(1)
    expect(markup).toContain('aria-label="已完成 2 个步骤"')
    expect(markup).not.toContain('>全部成功<')
    expect(markup).not.toContain('class="tool-group-count"')
    expect(markup.match(/<details class="process-action tool-call-disclosure/g)).toHaveLength(2)
    expect(markup).not.toContain('tool-output-copy-button')
    expect(markup).not.toContain('search-result-1')
    expect(markup).not.toContain('search-result-14')
    expect(markup).not.toContain('role="region"')
    expect(markup).not.toContain('tool-call-result-scroll')
    expect(markup).not.toContain('complete-evidence-control')
    expect(markup).not.toContain('complete-evidence-standalone')
    expect(markup).not.toContain('查看完整工具调用')
    expect(markup).not.toContain('public-input-query')
    expect(markup).not.toContain('private-request-2')
  })

  it('uses one 16px SVG family and inline cues and trailing state markup for the converged icon set', () => {
    const icons = [
      { iconKind: 'terminal' as const, activityDomain: 'shell' },
      { iconKind: 'file' as const, activityDomain: 'file' },
      { iconKind: 'file-read' as const, activityDomain: 'file' },
      { iconKind: 'file-write' as const, activityDomain: 'file' },
      { iconKind: 'web' as const, activityDomain: 'tool' },
      { iconKind: 'tool' as const, activityDomain: 'tool' },
      { iconKind: 'rovai' as const, activityDomain: 'tool' },
      { iconKind: 'runtime' as const, activityDomain: 'runtime' },
      { iconKind: 'unknown' as const, activityDomain: 'unknown' }
    ]
    const run: AgentRunView = {
      id: 'run-domains', threadTurnId: 'turn-domains', conversationId: 'conversation-domains',
      agentId: 'agent-domains', taskId: null, responsibilityKey: 'direct:agent-domains',
      responsibilityGeneration: 0, purpose: '验证指令图标', completionRole: 'required',
      status: 'succeeded', waitReason: null, cancelRequestedAt: null, cancelReasonCode: null,
      cancelAcknowledgedAt: null, executionEpoch: 1, terminalResolutionSource: null,
      terminalReasonCode: null, failure: null, runtimeModel: null,
      permissionSemantics: 'runtime_managed_v2', invocationKind: 'direct',
      triggerDeliveryGeneration: 0, a2aParentAgentRunId: null, a2aRootAgentRunId: null,
      a2aDepth: 0, executionEvidenceCount: icons.length,
      executionEvidenceChangeSequence: icons.length, hasUnsettledExternalEffects: false,
      workspace: { path: '/repo' }, startingGitObservation: null, endingGitObservation: null,
      version: 1, createdAt: '2026-08-19T00:00:00Z', startedAt: '2026-08-19T00:00:00Z',
      endedAt: '2026-08-19T00:00:09Z', updatedAt: '2026-08-19T00:00:09Z'
    }
    const progress = {
      items: icons.map(({ iconKind, activityDomain }) => ({
        key: `tool:${iconKind}`,
        kind: 'tool' as const,
        step: {
          id: `tool-${iconKind}`,
          title: `${iconKind} command`,
          publicCommand: null,
          publicResult: null,
          detail: `${iconKind} complete result`,
          status: 'completed' as const,
          activityDomain,
          iconKind,
          toolName: null,
          credibility: 'runtime_structured' as const
        }
      }))
    }
    const markup = renderExpandedExecution({
      run, progress, threadId: 'camp-domains', focused: true
    })

    for (const { iconKind } of icons) {
      expect(markup).toContain(`data-icon-domain="${iconKind}"`)
      expect(markup).not.toContain(`${iconKind} complete result`)
    }
    expect(markup).toContain('aria-label="已完成 9 个步骤"')
    expect(markup.match(/class="tool-group-icon"/g)).toHaveLength(1)
    expect(markup.match(/class="tool-call-icon"/g)).toHaveLength(icons.length)
    expect(markup.match(/<svg viewBox="0 0 16 16"/g)?.length).toBeGreaterThanOrEqual(icons.length)
    expect(markup.match(/<summary[^>]*class="tool-call-summary"/g)).toHaveLength(icons.length)
    expect(markup.match(/class="tool-call-state status-completed"/g)).toHaveLength(icons.length)
    expect(markup.match(/class="command-expand-cue"/g)).toHaveLength(icons.length)
    expect(markup).toMatch(/tool-call-icon[\s\S]*tool-call-title[\s\S]*command-expand-cue[\s\S]*tool-call-state/)
    expect(markup).not.toMatch(/<summary class="tool-call-summary"[^>]*aria-label=/)
  })

  it('keeps a Claude Bash command expandable when the tool result has no output', () => {
    const progress = buildLiveExecutionProgress([{
      id: 'claude-bash-started', agentRunId: 'run-claude', eventType: 'runtime.action',
      payload: {
        toolCallId: 'toolu-claude-bash', status: 'pending', kind: 'execute',
        toolName: 'Bash', title: 'Bash',
        input: "printf '%s\\n' 'ROVAI_CLAUDE_EMPTY_OUTPUT_OK'"
      },
      canonical: canonicalActivity('toolu-claude-bash', {
        activityDomain: 'shell', semanticKind: 'shell.execute',
        presentationHint: 'Bash', phase: 'started', outcome: 'unknown'
      }),
      createdAt: '2026-08-18T00:00:00Z'
    }, {
      id: 'claude-bash-completed', agentRunId: 'run-claude', eventType: 'runtime.action',
      payload: {
        toolCallId: 'toolu-claude-bash', status: 'completed', kind: 'execute',
        toolName: 'Bash', title: 'Bash',
        input: "printf '%s\\n' 'ROVAI_CLAUDE_EMPTY_OUTPUT_OK'", output: null
      },
      canonical: canonicalActivity('toolu-claude-bash', {
        activityDomain: 'shell', semanticKind: 'shell.execute',
        presentationHint: 'Bash', phase: 'terminal', outcome: 'succeeded'
      }),
      createdAt: '2026-08-18T00:00:01Z'
    }], 'run-claude')

    expect(progress.items[0]).toMatchObject({
      kind: 'tool',
      step: {
        title: "printf '%s\\n' 'ROVAI_CLAUDE_EMPTY_OUTPUT_OK'",
        publicCommand: "printf '%s\\n' 'ROVAI_CLAUDE_EMPTY_OUTPUT_OK'",
        status: 'completed'
      }
    })
    const item = progress.items[0]
    if (item.kind !== 'tool') throw new Error('Expected Claude Bash tool progress')
    expect(item.step.detail).toBe(
      "$ printf '%s\\n' 'ROVAI_CLAUDE_EMPTY_OUTPUT_OK'"
    )

    const run: AgentRunView = {
      id: 'run-claude', threadTurnId: 'turn-1', conversationId: 'conversation-claude',
      agentId: 'agent-claude', taskId: null, responsibilityKey: 'direct:agent-claude',
      responsibilityGeneration: 0, purpose: '执行无输出 Bash 命令', completionRole: 'required',
      status: 'succeeded', waitReason: null, cancelRequestedAt: null, cancelReasonCode: null, cancelAcknowledgedAt: null, executionEpoch: 1,
      terminalResolutionSource: null, terminalReasonCode: null,
      failure: null,
      runtimeModel: null,
      permissionSemantics: 'runtime_managed_v2', invocationKind: 'direct', triggerDeliveryGeneration: 0,
      a2aParentAgentRunId: null, a2aRootAgentRunId: null, a2aDepth: 0,
      executionEvidenceCount: 2, executionEvidenceChangeSequence: 2,
      hasUnsettledExternalEffects: false,
      workspace: { path: '/repo' }, startingGitObservation: null, endingGitObservation: null,
      version: 1, createdAt: '2026-08-18T00:00:00Z', startedAt: '2026-08-18T00:00:00Z',
      endedAt: '2026-08-18T00:00:01Z', updatedAt: '2026-08-18T00:00:01Z'
    }
    const markup = renderExpandedExecution({
      run, progress, threadId: 'camp-1', focused: true
    })
    expect(markup).toContain('tool-call-disclosure')
    expect(markup).toContain('command-expand-cue')
    expect(markup).not.toContain('tool-call-disclosure-slot is-placeholder')
    expect(markup).toContain('class="tool-call-state status-completed"')
    expect(markup).toContain('aria-label="成功"')
    expect(markup).not.toContain('tool-call-result-scroll')
    expect(markup).not.toContain('ROVAI_CLAUDE_EMPTY_OUTPUT_OK</pre>')
    expect(markup).toContain(
      'class="tool-call-title" title="printf &#x27;%s\\n&#x27; &#x27;ROVAI_CLAUDE_EMPTY_OUTPUT_OK&#x27;"'
    )
    expect(markup).not.toContain('tool-output-copy-button')
    expect(markup).not.toContain('>已完成<')
    expect(markup).not.toContain('tool-call-static')

    const failedMarkup = renderExpandedExecution({
      run: { ...run, status: 'failed' as const },
      progress: {
        items: [{
          key: 'tool:failed-command',
          kind: 'tool' as const,
          step: {
            id: 'failed-command', title: 'pnpm test', publicCommand: 'pnpm test', publicResult: 'exit 1', detail: 'exit 1',
            status: 'failed' as const, activityDomain: 'shell', iconKind: 'terminal' as const,
            toolName: null,
            credibility: 'runtime_structured'
          }
        }]
      },
      threadId: 'camp-1',
      focused: true
    })
    expect(failedMarkup).toContain('class="tool-call-state status-failed"')
    expect(failedMarkup).toContain('aria-label="失败"')
  })

  it('defers a generic running Shell row until its concrete command is available', () => {
    const pending: LiveRuntimeEvent = {
      id: 'kimi-bash-pending', agentRunId: 'run-kimi', eventType: 'runtime.action',
      payload: {
        toolCallId: 'kimi:tool:1', status: 'pending', kind: 'execute',
        toolName: 'Bash', title: 'Bash', output: '{"command": "pwd"'
      },
      canonical: canonicalActivity('kimi:tool:1', {
        activityDomain: 'shell', semanticKind: 'shell.execute', toolName: 'Bash',
        presentationHint: 'Bash', phase: 'progress', outcome: 'unknown'
      }),
      createdAt: '2026-08-23T00:00:00Z'
    }

    expect(buildLiveExecutionProgress([pending], 'run-kimi').items).toEqual([])

    const completed: LiveRuntimeEvent = {
      ...pending,
      id: 'kimi-bash-completed',
      payload: {
        toolCallId: 'kimi:tool:1', status: 'completed', kind: 'execute',
        toolName: 'Bash', title: 'Bash', input: 'pwd', output: '/repo\n'
      },
      canonical: canonicalActivity('kimi:tool:1', {
        activityDomain: 'shell', semanticKind: 'shell.execute', toolName: 'Bash',
        presentationHint: 'Bash', phase: 'terminal', outcome: 'succeeded'
      }),
      createdAt: '2026-08-23T00:00:01Z'
    }
    const progress = buildLiveExecutionProgress([pending, completed], 'run-kimi')

    expect(progress.items).toHaveLength(1)
    expect(progress.items[0]).toMatchObject({
      key: 'tool:kimi:tool:1',
      kind: 'tool',
      step: {
        title: 'pwd',
        publicCommand: 'pwd',
        detail: '$ pwd\n/repo\n',
        status: 'completed'
      }
    })
  })

  it('still shows concrete running commands and terminal generic Shell evidence', () => {
    const concreteRunning: LiveRuntimeEvent = {
      id: 'shell-concrete', agentRunId: 'run-shell', eventType: 'runtime.action',
      payload: { status: 'pending', kind: 'execute', toolName: 'Bash', input: 'git status' },
      canonical: canonicalActivity('shell-concrete', {
        activityDomain: 'shell', semanticKind: 'shell.execute', toolName: 'Bash',
        presentationHint: 'Bash', phase: 'started', outcome: 'unknown'
      }),
      createdAt: '2026-08-23T00:00:00Z'
    }
    const genericTerminal: LiveRuntimeEvent = {
      id: 'shell-generic-terminal', agentRunId: 'run-shell', eventType: 'runtime.action',
      payload: { status: 'completed', kind: 'execute', toolName: 'Bash' },
      canonical: canonicalActivity('shell-generic-terminal', {
        activityDomain: 'shell', semanticKind: 'shell.execute', toolName: 'Bash',
        presentationHint: 'Bash', phase: 'terminal', outcome: 'succeeded'
      }),
      createdAt: '2026-08-23T00:00:01Z'
    }
    const progress = buildLiveExecutionProgress([concreteRunning, genericTerminal], 'run-shell')

    expect(progress.items).toMatchObject([
      { kind: 'tool', step: { title: 'git status', status: 'running' } },
      { kind: 'tool', step: { title: '终端操作', status: 'completed' } }
    ])
  })

  it('renders one reliable terminal FileChange Activity as sibling rows inside the Tool group', () => {
    const progress = buildLiveExecutionProgress([{
      id: 'raw-apply-patch', agentRunId: 'run-files', eventType: 'runtime.action',
      payload: { toolCallId: 'apply-1', status: 'completed', toolName: 'apply_patch' },
      canonical: canonicalActivity('apply-1', {
        activityDomain: 'file', semanticKind: 'file.write', toolName: 'apply_patch',
        presentationHint: 'apply_patch'
      }),
      createdAt: '2026-08-27T00:00:00Z'
    }, {
      id: 'terminal-file-change', agentRunId: 'run-files', eventType: 'activity.completed',
      payload: {
        item: { id: 'files-1', type: 'fileChange', status: 'completed' }
      },
      canonical: canonicalActivity('files-1', {
        activityDomain: 'file', semanticKind: 'file.write', toolName: null,
        presentationHint: '编辑了 2 个文件',
        diffProjection: {
          schemaVersion: 1,
          source: 'runtime_reported',
          revision: 1,
          sourceEvidenceIds: ['terminal-file-change'],
          status: 'available',
          semanticKind: 'unified_diff_snapshot',
          entries: [{
            path: 'src/app.ts', changeKind: 'update', additions: 2, deletions: 1,
            diff: '@@ -1 +1,2 @@\n-old\n+new\n+next\n'
          }, {
            path: 'src/styles.css', changeKind: 'add', additions: 1, deletions: 0,
            diff: 'new file mode 100644\n@@ -0,0 +1 @@\n+green\n'
          }]
        }
      }),
      createdAt: '2026-08-27T00:00:01Z'
    }], 'run-files')

    expect(progress.items).toHaveLength(1)
    expect(progress.items[0]).toMatchObject({
      kind: 'tool',
      step: {
        currentInstruction: '修改 2 个文件',
        fileChanges: [
          { path: 'src/app.ts', additions: 2, deletions: 1 },
          { path: 'src/styles.css', additions: 1, deletions: 0 }
        ]
      }
    })

    const run: AgentRunView = {
      id: 'run-files', threadTurnId: 'turn-files', conversationId: 'conversation-files',
      agentId: 'agent-files', taskId: null, responsibilityKey: 'direct:agent-files',
      responsibilityGeneration: 0, purpose: '修改文件', completionRole: 'required',
      status: 'succeeded', waitReason: null, cancelRequestedAt: null, cancelReasonCode: null,
      cancelAcknowledgedAt: null, executionEpoch: 1, terminalResolutionSource: 'runtime_terminal',
      terminalReasonCode: null, failure: null, runtimeModel: null,
      permissionSemantics: 'runtime_managed_v2', invocationKind: 'direct',
      triggerDeliveryGeneration: 0, a2aParentAgentRunId: null, a2aRootAgentRunId: null,
      a2aDepth: 0, executionEvidenceCount: 2, executionEvidenceChangeSequence: 2,
      hasUnsettledExternalEffects: false,
      workspace: { path: '/repo' }, startingGitObservation: null, endingGitObservation: null,
      version: 1, createdAt: '2026-08-27T00:00:00Z', startedAt: '2026-08-27T00:00:00Z',
      endedAt: '2026-08-27T00:00:02Z', updatedAt: '2026-08-27T00:00:02Z'
    }
    const markup = renderExpandedExecution({
      run, progress, threadId: 'camp-1', focused: true
    })
    expect(markup.match(/class="process-action modified-file-row"/g)).toHaveLength(2)
    expect(markup.match(/class="tool-activity-group status-completed"/g)).toHaveLength(1)
    expect(markup).toContain('aria-label="已完成 1 个步骤"')
    expect(markup).toContain('aria-label="编辑 src/app.ts，新增 2 行，删除 1 行"')
    expect(markup).toContain('aria-label="新增 src/styles.css，新增 1 行，删除 0 行"')
    expect(markup.match(/data-icon-domain="file-write"/g)).toHaveLength(2)
    expect(markup.match(/class="tool-file-link"/g)).toHaveLength(2)
    expect(markup.match(/aria-controls="[^"]+" aria-expanded="false"/g)).toHaveLength(2)
    expect(markup).toContain('src/app.ts · 打开文件预览')
    expect(markup).toContain('app.ts 的文件差异')
    expect(markup).not.toContain('modified-file-diff-line is-metadata')
    expect(markup).not.toContain('new file mode 100644')
    expect(markup).not.toContain('apply_patch')
    expect(markup).not.toContain('编辑了 2 个文件')
  })

  it('keeps a successful path-only file operation as a normal 修改 row without an inline diff', () => {
    const progress = buildLiveExecutionProgress([{
      id: 'terminal-qoder-edit', agentRunId: 'run-qoder', eventType: 'runtime.action',
      payload: {
        toolCallId: 'qoder-edit',
        status: 'completed',
        kind: 'edit',
        output: 'Successfully modified file',
        runtimeFileOperation: {
          schemaVersion: 2,
          status: 'available', operationKind: 'write',
          path: 'rovai-runtime-validation/qoder-cli.txt'
        }
      },
      canonical: canonicalActivity('qoder-edit', {
        activityDomain: 'file',
        semanticKind: 'file.write',
        toolName: 'Edit',
        presentationHint: null,
        phase: 'terminal',
        outcome: 'succeeded'
      }),
      createdAt: '2026-08-27T00:00:00Z'
    }], 'run-qoder')

    expect(progress.items).toHaveLength(1)
    expect(progress.items[0]).toMatchObject({
      kind: 'tool',
      step: {
        title: '编辑 qoder-cli.txt',
        currentInstruction: '编辑 qoder-cli.txt',
        detail: 'Successfully modified file',
        status: 'completed',
        activityDomain: 'file'
      }
    })
    if (progress.items[0]?.kind !== 'tool') throw new Error('expected one file Tool row')
    expect(progress.items[0].step.fileChanges).toBeUndefined()
    expect(progress.items[0].step.fileChangeSemantics).toBeUndefined()
  })

  it.each(['exact_mutation', 'reported_mutation'] as const)('renders %s as separate rows without inferred hunk line numbers', (semanticKind) => {
    const exactEdit = (
      toolCallId: string,
      oldText: string,
      newText: string
    ): LiveRuntimeEvent => ({
      id: `terminal-${toolCallId}`,
      agentRunId: 'run-claude-edits',
      eventType: 'runtime.action',
      payload: {
        toolCallId,
        status: 'completed',
        kind: 'edit',
        toolName: 'Edit'
      },
      canonical: canonicalActivity(toolCallId, {
        activityDomain: 'file',
        semanticKind: 'file.write',
        toolName: 'Edit',
        presentationHint: 'Edit',
        phase: 'terminal',
        outcome: 'succeeded',
        diffProjection: {
          schemaVersion: 1,
          source: 'runtime_reported',
          revision: 1,
          sourceEvidenceIds: [`evidence-${toolCallId}`],
          status: 'available',
          semanticKind,
          entries: [{
            path: 'apps/desktop/src/renderer/src/ThreadWorkspace.tsx',
            changeKind: 'update',
            additions: 1,
            deletions: 1,
            diff: `-${oldText}\n+${newText}\n`
          }]
        }
      }),
      createdAt: '2026-08-27T00:00:00Z'
    })
    const progress = buildLiveExecutionProgress([
      exactEdit('toolu-edit-1', 'const enabled = false', 'const enabled = true'),
      exactEdit('toolu-edit-2', 'const enabled = true', 'const enabled = ready')
    ], 'run-claude-edits')

    expect(progress.items).toHaveLength(2)
    expect(progress.items).toMatchObject([
      {
        key: 'tool:toolu-edit-1',
        step: { title: '编辑 ThreadWorkspace.tsx', fileChangeSemantics: semanticKind }
      },
      {
        key: 'tool:toolu-edit-2',
        step: { title: '编辑 ThreadWorkspace.tsx', fileChangeSemantics: semanticKind }
      }
    ])

    const run: AgentRunView = {
      id: 'run-claude-edits', threadTurnId: 'turn-claude-edits', conversationId: 'conversation-claude-edits',
      agentId: 'agent-claude', taskId: null, responsibilityKey: 'direct:agent-claude',
      responsibilityGeneration: 0, purpose: '连续修改文件', completionRole: 'required',
      status: 'succeeded', waitReason: null, cancelRequestedAt: null, cancelReasonCode: null,
      cancelAcknowledgedAt: null, executionEpoch: 1, terminalResolutionSource: 'runtime_terminal',
      terminalReasonCode: null, failure: null, runtimeModel: null,
      permissionSemantics: 'runtime_managed_v2', invocationKind: 'direct',
      triggerDeliveryGeneration: 0, a2aParentAgentRunId: null, a2aRootAgentRunId: null,
      a2aDepth: 0, executionEvidenceCount: 4, executionEvidenceChangeSequence: 4,
      hasUnsettledExternalEffects: false,
      workspace: { path: '/repo' }, startingGitObservation: null, endingGitObservation: null,
      version: 1, createdAt: '2026-08-27T00:00:00Z', startedAt: '2026-08-27T00:00:00Z',
      endedAt: '2026-08-27T00:00:02Z', updatedAt: '2026-08-27T00:00:02Z'
    }
    const markup = renderExpandedExecution({
      run, progress, threadId: 'camp-1', focused: true
    })
    expect(markup.match(/class="process-action modified-file-row"/g)).toHaveLength(2)
    expect(markup.match(/modified-file-diff is-exact-mutation/g)).toHaveLength(2)
    expect(markup.match(/class="tool-activity-group status-completed"/g)).toHaveLength(1)
    expect(markup).toContain('aria-label="已完成 2 个步骤"')
    expect(markup).toContain(semanticKind === 'reported_mutation' ? 'ThreadWorkspace.tsx 的补丁片段' : 'ThreadWorkspace.tsx 的修改片段')
    expect(markup).not.toContain('const enabled = false')
    expect(markup).not.toContain('const enabled = ready')
    expect(markup).not.toContain('@@')
    expect(markup).not.toContain('oldLine')
    expect(markup).not.toContain('newLine')
  })

  it('uses truthful public Shell command previews across Runtime adapters', () => {
    const genericShell = canonicalActivity('shell-command', {
      activityDomain: 'shell', semanticKind: 'shell.execute', toolName: null,
      presentationHint: '执行 Shell 命令', phase: 'started', outcome: 'unknown'
    })
    const codexPayload = (command: string): Record<string, unknown> => ({
      item: { type: 'commandExecution', command, commandActions: [{ type: 'unknown' }] }
    })
    const cases = [
      {
        adapter: 'codex-cli',
        canonical: genericShell,
        payload: codexPayload(
          "/bin/zsh -lc 'rovai camp read --help && rovai camp read --camp-id rvcamp_example'"
        ),
        expected: 'rovai camp read --help && rovai camp read --camp-id rvcamp_example'
      },
      { adapter: 'opencode-cli', canonical: { ...genericShell, presentationHint: 'Run fixed printf' }, payload: {}, expected: 'Run fixed printf' },
      { adapter: 'copilot-cli', canonical: { ...genericShell, presentationHint: 'Inspect attachment file' }, payload: {}, expected: 'Inspect attachment file' },
      { adapter: 'kiro-cli', canonical: { ...genericShell, presentationHint: 'Read project file' }, payload: {}, expected: 'Read project file' },
      { adapter: 'qoder-cli', canonical: { ...genericShell, presentationHint: 'Search project' }, payload: {}, expected: 'Search project' },
      { adapter: 'codebuddy-cli', canonical: { ...genericShell, presentationHint: 'Apply patch' }, payload: {}, expected: 'Apply patch' },
      { adapter: 'qwen-code', canonical: { ...genericShell, presentationHint: 'Run tests' }, payload: {}, expected: 'Run tests' },
      {
        adapter: 'trae-cn-cli',
        canonical: { ...genericShell, presentationHint: 'bash' },
        payload: { input: "printf 'TRAE_DISPLAY_LEFT\\n' && printf 'TRAE_DISPLAY_RIGHT\\n'" },
        expected: "printf 'TRAE_DISPLAY_LEFT\\n' && printf 'TRAE_DISPLAY_RIGHT\\n'"
      },
      {
        adapter: 'claude-code-cli',
        canonical: { ...genericShell, toolName: 'Bash', presentationHint: 'Bash' },
        payload: { input: "cargo test --package private-package -- token_must_not_leak" },
        expected: 'cargo test --package private-package -- token_must_not_leak'
      },
      {
        adapter: 'antigravity-app',
        canonical: { ...genericShell, toolName: 'run_command', presentationHint: 'run_command' },
        payload: { input: { command: 'pnpm test' } },
        expected: 'pnpm test'
      }
    ]

    expect(cases).toHaveLength(10)
    for (const testCase of cases) {
      expect(
        executionActivityTitle(testCase.canonical, testCase.payload),
        testCase.adapter
      ).toBe(testCase.expected)
    }
    for (const toolName of [
      'run_command',
      'exec_command',
      'execute_command',
      'bash',
      'execute',
      'shell',
      'terminal'
    ]) {
      expect(executionActivityTitle({
        ...genericShell,
        toolName,
        presentationHint: toolName
      }, {})).toBe('终端操作')
    }
    const agySensitive = executionActivityTitle({
      ...genericShell,
      toolName: 'run_command'
    }, {
      input: {
        command: 'OPENAI_API_KEY=sk-agy-secret pnpm test -- --password agy-password --token agy-token'
      }
    })
    expect(agySensitive).toContain('OPENAI_API_KEY=sk-agy-secret')
    expect(agySensitive).toContain('--password agy-password')
    expect(agySensitive).toContain('--token agy-token')
    expect(agySensitive).not.toContain('[已隐藏]')
    expect(agySensitive).toContain('agy-password')
    expect(agySensitive).toContain('agy-token')
    const reopenedAgyProgress = buildLiveExecutionProgress([{
      id: 'agy-command-completed', agentRunId: 'run-agy', eventType: 'runtime.action',
      payload: {
        toolCallId: 'agy:conversation:step:4', status: 'completed', kind: 'execute',
        toolName: 'run_command', input: { command: 'pnpm test' }, output: 'tests passed'
      },
      canonical: canonicalActivity('agy:conversation:step:4', {
        activityDomain: 'shell', semanticKind: 'shell.execute', toolName: 'run_command',
        phase: 'terminal', outcome: 'succeeded'
      }),
      createdAt: '2026-08-21T00:00:00Z'
    }], 'run-agy')
    expect(reopenedAgyProgress.items[0]).toMatchObject({
      kind: 'tool',
      step: {
        title: 'pnpm test',
        detail: '$ pnpm test\ntests passed',
        status: 'completed',
        activityDomain: 'shell',
        toolName: 'run_command'
      }
    })
    expect(executionActivityTitle(genericShell, codexPayload(
      `/bin/zsh -lc "rovai send --public-only --body 'TOP_SECRET_ARGUMENT'"`
    ))).toBe("rovai send --public-only --body 'TOP_SECRET_ARGUMENT'")
    expect(executionActivityTitle(genericShell, codexPayload(
      `/bin/zsh -lc 'rovai --help'`
    ))).toBe('rovai --help')
    expect(executionActivityTitle(genericShell, codexPayload(
      `/bin/zsh -lc 'rovai send --help'`
    ))).toBe('rovai send --help')
    expect(executionActivityTitle(genericShell, codexPayload(
      `rg --help /private/project/path`
    ))).toBe('rg --help /private/project/path')
    expect(executionActivityTitle(genericShell, codexPayload(
      `rovai send --body '--help'`
    ))).toBe("rovai send --body '--help'")
    expect(executionActivityTitle(genericShell, codexPayload(
      `rovai send 'TOP_SECRET_POSITIONAL_BODY'`
    ))).toBe("rovai send 'TOP_SECRET_POSITIONAL_BODY'")
    expect(executionActivityTitle(genericShell, codexPayload(
      `rovai camp TOP_SECRET_UNKNOWN_ACTION`
    ))).toBe('rovai camp TOP_SECRET_UNKNOWN_ACTION')
    expect(executionActivityTitle(genericShell, codexPayload(
      `git status && git checkout feature/command-preview && git rebase main`
    ))).toBe('git status && git checkout feature/command-preview && git rebase main')
    expect(executionActivityTitle(genericShell, codexPayload(
      `node -e 'console.log("一段很长的内联脚本")'`
    ))).toBe(`node -e 'console.log("一段很长的内联脚本")'`)
    expect(executionActivityTitle(genericShell, codexPayload(
      "node <<'NODE'\nconst message = 'heredoc script';\nconsole.log(message);\nNODE"
    ))).toBe("node const message = 'heredoc script' ; console.log(message)")
    const sensitive = executionActivityTitle(genericShell, codexPayload(
      `OPENAI_API_KEY=sk-secret curl -H 'Authorization: Bearer secret-token' --token abc https://example.test`
    ))
    expect(sensitive).toContain('OPENAI_API_KEY=sk-secret')
    expect(sensitive).toContain('Authorization: Bearer secret-token')
    expect(sensitive).toContain('--token abc')
    expect(sensitive).not.toContain('[已隐藏]')
    expect(sensitive).toContain('secret-token')
    expect(executionActivityTitle(genericShell, codexPayload(
      `curl --header='Authorization: Bearer another-secret' https://example.test`
    ))).toBe("curl --header='Authorization: Bearer another-secret' https://example.test")
    expect(executionActivityTitle({
      ...genericShell,
      presentationHint: '搜索项目文件'
    }, {
      item: {
        type: 'commandExecution', command: 'rg executionActivityTitle apps',
        commandActions: [{ type: 'search', query: 'executionActivityTitle', path: 'apps' }]
      }
    })).toBe('rg executionActivityTitle apps')
    expect(executionActivityTitle(canonicalActivity('file-write', {
      activityDomain: 'file', semanticKind: 'file.write', toolName: null,
      presentationHint: 'write_file', phase: 'started', outcome: 'unknown'
    }), {
      input: 'TOP_SECRET_NON_SHELL_INPUT'
    })).toBe('write_file')
  })

  it('derives the converged icon from canonical identity instead of display text', () => {
    expect(activityIconKind(canonicalActivity('delegation', {
      activityDomain: 'tool', semanticKind: 'tool.agent', toolName: 'Agent'
    }))).toBe('agent')
    expect(activityIconKind(canonicalActivity('named-only', {
      activityDomain: 'tool', semanticKind: 'tool.call', toolName: 'Agent'
    }))).toBe('tool')
    expect(activityIconKind(canonicalActivity('shell-rovai', {
      activityDomain: 'shell', semanticKind: 'shell.execute', toolName: 'rovai',
      sourceAuthority: 'core', credibility: 'core_verified'
    }))).toBe('terminal')
    expect(activityIconKind(canonicalActivity('web', {
      activityDomain: 'tool', semanticKind: 'tool.web.search', toolName: 'web_search'
    }))).toBe('web')
    expect(activityIconKind(canonicalActivity('rovai', {
      activityDomain: 'tool', semanticKind: 'tool.call', toolName: 'thread.read',
      sourceAuthority: 'core', credibility: 'core_verified'
    }))).toBe('rovai')
    expect(activityIconKind(canonicalActivity('search', {
      activityDomain: 'tool', semanticKind: 'tool.search', toolName: 'search'
    }))).toBe('tool')
    expect(activityIconKind(canonicalActivity('legacy-git', {
      activityDomain: 'git', semanticKind: 'git.status'
    }))).toBe('unknown')
  })

  it('shows admitted typed Web queries directly and joins multiple queries', () => {
    const query = 'password=公开测试词 token=也照常展示'
    const queries = [query, '第二个搜索词']
    const event: LiveRuntimeEvent = {
      id: 'web-search-completed',
      agentRunId: 'run-search',
      eventType: 'runtime.action',
      payload: {
        toolCallId: 'web-search-1',
        status: 'completed',
        kind: 'web_search',
        toolName: 'WebSearch',
        runtimeSearchOperation: {
          schemaVersion: 1,
          source: 'runtime_reported',
          status: 'available',
          searchKind: 'web',
          query,
          queries
        },
        output: '找到 3 条结果'
      },
      canonical: canonicalActivity('web-search-1', {
        classifierVersion: 'activity-v2',
        activityDomain: 'tool',
        semanticKind: 'tool.web.search',
        toolName: 'WebSearch'
      }),
      createdAt: '2026-08-29T00:00:00Z'
    }
    const progress = buildLiveExecutionProgress([event], 'run-search')

    expect(progress.items[0]).toMatchObject({
      kind: 'tool',
      step: {
        title: 'Web 搜索',
        currentInstruction: `搜索 ${queries.join('，')}`,
        iconKind: 'web',
        detail: `搜索 ${queries.join('，')}\n找到 3 条结果`
      }
    })
    expect(executionEvidenceResultText('runtime.action', event.payload, event.canonical)).toBe(
      `搜索 ${queries.join('，')}\n找到 3 条结果`
    )
    expect(executionEvidenceResultText('runtime.action', {
      runtimeSearchOperation: {
        schemaVersion: 1,
        source: 'runtime_reported',
        status: 'available',
        searchKind: 'web',
        query
      },
      output: 'single result'
    }, event.canonical)).toBe(
      `搜索 ${query}\nsingle result`
    )
    expect(executionEvidenceResultText('runtime.action', {
      runtimeSearchOperation: {
        schemaVersion: 1,
        source: 'runtime_reported',
        status: 'available',
        searchKind: 'web',
        query
      },
      input: query
    }, event.canonical)).toBe(`搜索 ${query}`)
    expect(executionEvidenceResultText('activity.completed', {
      item: {
        type: 'webSearch',
        output: 'Codex search result'
      },
      runtimeSearchOperation: {
        schemaVersion: 1,
        source: 'runtime_reported',
        status: 'available',
        searchKind: 'web',
        query
      }
    }, event.canonical)).toBe(`搜索 ${query}\nCodex search result`)
    expect(executionEvidenceResultText('runtime.action', {
      runtimeSearchOperation: {
        schemaVersion: 1,
        source: 'runtime_reported',
        status: 'available',
        searchKind: 'web',
        query,
        queries: [query, 42]
      },
      output: 'malformed projection result'
    }, event.canonical)).toBe('malformed projection result')

    expect(executionEvidenceResultText('runtime.action', {
      toolName: 'database.execute',
      query: 'SELECT * FROM users',
      queries: ['SELECT * FROM users', 'DELETE FROM users'],
      output: '1 row'
    }, canonicalActivity('database-1', {
      activityDomain: 'tool', semanticKind: 'tool.call', toolName: 'database.execute'
    }))).toBe('1 row')
    expect(executionEvidenceResultText('runtime.action', {
      runtimeSearchOperation: {
        schemaVersion: 1,
        source: 'runtime_reported',
        status: 'available',
        searchKind: 'web',
        query: 'architecture'
      },
      output: 'vector result'
    }, canonicalActivity('vector-1', {
      activityDomain: 'tool', semanticKind: 'tool.call', toolName: 'vector.lookup'
    }))).toBe('vector result')
    expect(executionEvidenceResultText('activity.completed', {
      item: {
        type: 'dynamicToolCall',
        query: 'some provider argument',
        output: 'done'
      }
    }, canonicalActivity('dynamic-1', {
      activityDomain: 'tool', semanticKind: 'tool.call', toolName: 'dynamic'
    }))).toBe('done')
  })

  it('uses a reliable file-operation path for the Renderer-owned file title', () => {
    expect(executionActivityTitle(canonicalActivity('file-operation', {
      classifierVersion: 'activity-v2',
      activityDomain: 'file',
      semanticKind: 'file.write',
      toolName: 'Edit',
      presentationHint: null
    }), {
      runtimeFileOperation: {
        schemaVersion: 2,
        status: 'available',
        operationKind: 'write',
        path: 'rovai-runtime-validation/qoder-cli.txt'
      }
    })).toBe('编辑 qoder-cli.txt')
    expect(executionActivityTitle(canonicalActivity('file-add', {
      classifierVersion: 'activity-v3',
      activityDomain: 'file',
      semanticKind: 'file.write',
      toolName: 'Write',
      presentationHint: null
    }), {
      runtimeFileOperation: {
        schemaVersion: 2,
        status: 'available',
        operationKind: 'write',
        changeKind: 'add',
        path: 'src/new-file.ts'
      }
    })).toBe('新增 new-file.ts')
    expect(executionActivityTitle(canonicalActivity('file-read', {
      classifierVersion: 'activity-v3',
      activityDomain: 'file',
      semanticKind: 'file.read',
      toolName: 'Read',
      presentationHint: null
    }), {
      runtimeFileOperation: {
        schemaVersion: 2,
        status: 'available',
        operationKind: 'read',
        path: 'docs/README.md'
      }
    })).toBe('阅读 README.md')
  })

  it('prefers concrete active-group instructions without changing generic Tool row fallbacks', () => {
    const genericShellActivity = canonicalActivity('generic-shell-current-instruction', {
      activityDomain: 'shell', semanticKind: 'shell.execute', toolName: 'exec_command',
      presentationHint: 'Shell', phase: 'started', outcome: 'unknown'
    })
    expect(executionActivityCurrentInstruction(genericShellActivity, {})).toBeNull()
    expect(executionActivityCurrentInstruction(genericShellActivity, {
      input: { command: 'pnpm typecheck' }
    })).toBe('pnpm typecheck')

    const fileActivity = canonicalActivity('file-current-instruction', {
      activityDomain: 'file', semanticKind: 'file.write', toolName: 'Edit',
      presentationHint: '修改 settings.ts', phase: 'started', outcome: 'unknown'
    })
    expect(executionActivityTitle(fileActivity, {})).toBe('Edit')
    expect(executionActivityCurrentInstruction(fileActivity, {})).toBe('修改 settings.ts')

    const genericFileActivity = canonicalActivity('generic-file-current-instruction', {
      activityDomain: 'file', semanticKind: 'file.write', toolName: 'Edit',
      presentationHint: '文件操作', phase: 'started', outcome: 'unknown'
    })
    expect(executionActivityCurrentInstruction(genericFileActivity, {})).toBeNull()

    const toolActivity = canonicalActivity('tool-current-instruction', {
      activityDomain: 'tool', semanticKind: 'tool.call', toolName: 'workspace.inspect',
      presentationHint: '检查工作区状态', phase: 'started', outcome: 'unknown'
    })
    expect(executionActivityCurrentInstruction(toolActivity, {})).toBe('检查工作区状态')

    const sparseTerminalProgress = buildLiveExecutionProgress([{
      id: 'file-instruction-started', agentRunId: 'run-file-instruction', eventType: 'runtime.action',
      payload: { toolCallId: 'file-instruction', status: 'pending', kind: 'edit', toolName: 'Edit', title: '修改 settings.ts' },
      canonical: fileActivity,
      createdAt: '2026-09-03T00:00:00Z'
    }, {
      id: 'file-instruction-completed', agentRunId: 'run-file-instruction', eventType: 'runtime.action',
      payload: { toolCallId: 'file-instruction', status: 'completed', kind: 'edit', toolName: 'Edit', title: null },
      canonical: canonicalActivity('file-current-instruction', {
        activityDomain: 'file', semanticKind: 'file.write', toolName: 'Edit',
        presentationHint: null, phase: 'terminal', outcome: 'succeeded'
      }),
      createdAt: '2026-09-03T00:00:01Z'
    }], 'run-file-instruction')
    expect(sparseTerminalProgress.items[0]).toMatchObject({
      kind: 'tool',
      step: { title: 'Edit', currentInstruction: '修改 settings.ts', status: 'completed' }
    })
  })

  it('keeps historical activity-v2 Codex structured reads as observed terminal commands', () => {
    const progress = buildLiveExecutionProgress([{
      id: 'codex-command', agentRunId: 'run-codex', eventType: 'activity.started',
      payload: {
        item: {
          id: 'command-1', type: 'commandExecution', status: 'inProgress',
          command: '/bin/zsh -lc "sed -n 1,120p /repo/docs/README.md"',
          commandActions: [{ type: 'read', path: '/repo/docs/README.md' }]
        }
      },
      canonical: canonicalActivity('command-1', {
        activityDomain: 'shell', semanticKind: 'shell.execute',
        presentationHint: '读取 README.md', phase: 'started', outcome: 'unknown'
      }),
      createdAt: '2026-08-11T00:00:00Z'
    }], 'run-codex')

    expect(progress.items[0]).toMatchObject({
      kind: 'tool',
      step: {
        title: 'sed -n 1,120p /repo/docs/README.md',
        detail: '$ sed -n 1,120p /repo/docs/README.md',
        activityDomain: 'shell'
      }
    })
  })

  it('renders activity-v3 typed reads and evidence-backed adds as static linked file rows', () => {
    const progress = buildLiveExecutionProgress([{
      id: 'codex-read-completed', agentRunId: 'run-codex-read', eventType: 'activity.completed',
      payload: {
        item: {
          id: 'command-read-1', type: 'commandExecution', status: 'completed',
          command: '/bin/zsh -lc "sed -n 1,120p /repo/docs/README.md"',
          commandActions: [{ type: 'read', path: '/repo/docs/README.md' }],
          aggregatedOutput: 'private file content must not become row detail'
        },
        runtimeFileOperation: {
          schemaVersion: 2,
          source: 'runtime_reported',
          status: 'available',
          operationKind: 'read',
          path: 'docs/README.md'
        }
      },
      canonical: canonicalActivity('command-read-1', {
        classifierVersion: 'activity-v3',
        activityDomain: 'file', semanticKind: 'file.read', toolName: null,
        presentationHint: null, phase: 'terminal', outcome: 'succeeded'
      }),
      createdAt: '2026-09-06T00:00:00Z'
    }, {
      id: 'opencode-add-completed', agentRunId: 'run-codex-read', eventType: 'runtime.action',
      payload: {
        toolCallId: 'write-add-1', status: 'completed', kind: 'write', toolName: 'Write',
        runtimeFileOperation: {
          schemaVersion: 2,
          source: 'runtime_reported',
          status: 'available',
          operationKind: 'write',
          changeKind: 'add',
          path: 'src/new-file.ts'
        }
      },
      canonical: canonicalActivity('write-add-1', {
        classifierVersion: 'activity-v3',
        activityDomain: 'file', semanticKind: 'file.write', toolName: 'Write',
        presentationHint: null, phase: 'terminal', outcome: 'succeeded'
      }),
      createdAt: '2026-09-06T00:00:01Z'
    }], 'run-codex-read')

    expect(progress.items[0]).toMatchObject({
      kind: 'tool',
      step: {
        title: '阅读 README.md',
        detail: '',
        iconKind: 'file-read',
        fileOperation: { operationKind: 'read', path: 'docs/README.md' }
      }
    })
    expect(progress.items[1]).toMatchObject({
      kind: 'tool',
      step: {
        title: '新增 new-file.ts',
        iconKind: 'file-write',
        fileOperation: { operationKind: 'write', changeKind: 'add', path: 'src/new-file.ts' }
      }
    })

    const run: AgentRunView = {
      id: 'run-codex-read', threadTurnId: 'turn-codex-read', conversationId: 'conversation-codex-read',
      agentId: 'agent-codex-read', taskId: null, responsibilityKey: 'direct:agent-codex-read',
      responsibilityGeneration: 0, purpose: '阅读文件', completionRole: 'required',
      status: 'succeeded', waitReason: null, cancelRequestedAt: null, cancelReasonCode: null,
      cancelAcknowledgedAt: null, executionEpoch: 1, terminalResolutionSource: 'runtime_terminal',
      terminalReasonCode: null, failure: null, runtimeModel: null,
      permissionSemantics: 'runtime_managed_v2', invocationKind: 'direct',
      triggerDeliveryGeneration: 0, a2aParentAgentRunId: null, a2aRootAgentRunId: null,
      a2aDepth: 0, executionEvidenceCount: 2, executionEvidenceChangeSequence: 2,
      hasUnsettledExternalEffects: false,
      workspace: { path: '/repo' }, startingGitObservation: null, endingGitObservation: null,
      version: 1, createdAt: '2026-09-06T00:00:00Z', startedAt: '2026-09-06T00:00:00Z',
      endedAt: '2026-09-06T00:00:01Z', updatedAt: '2026-09-06T00:00:01Z'
    }
    const markup = renderExpandedExecution({
      run, progress, threadId: 'camp-codex-read', focused: true
    })
    expect(markup).toContain('class="process-action tool-call-summary tool-call-static file-operation-row status-completed"')
    expect(markup).toContain('role="group" aria-label="阅读 docs/README.md，成功"')
    expect(markup).toContain('role="group" aria-label="新增 src/new-file.ts，成功"')
    expect(markup).toContain('data-icon-domain="file-read"')
    expect(markup).toContain('data-icon-domain="file-write"')
    expect(markup).toContain('class="tool-file-link"')
    expect(markup).toContain('docs/README.md · 打开文件预览')
    expect(markup).toContain('>README.md</button>')
    expect(markup).toContain('>new-file.ts</button>')
    expect(markup).not.toContain('private file content must not become row detail')
    expect(markup).not.toContain('<details class="process-action tool-call-disclosure')
    expect(markup).toContain('class="tool-group-disclosure"')
    expect(markup).not.toContain('class="tool-group-state status-completed"')
  })

  it('selects one terminal full-content entry per logical Tool item', () => {
    const evidence: AgentRunExecutionEvidenceView[] = [{
      id: 'command-started', agentRunId: 'run-1', executionEpoch: 1, sequence: 1,
      eventType: 'activity.started', kind: 'command', phase: 'started',
      payload: { item: { id: 'command-1', type: 'commandExecution' } },
      canonical: canonicalActivity('command-1', {
        activityDomain: 'shell', sourceEvidenceIds: ['command-started', 'command-completed'],
        firstEvidenceSequence: 1, lastEvidenceSequence: 2, revision: 2
      }),
      contentBlobId: 'blob-1', contentByteCount: 20_000, isTruncated: true,
      occurredAt: '2026-08-05T01:00:00Z'
    }, {
      id: 'command-completed', agentRunId: 'run-1', executionEpoch: 1, sequence: 2,
      eventType: 'activity.completed', kind: 'command', phase: 'completed',
      payload: { item: { id: 'command-1', type: 'commandExecution' } },
      canonical: canonicalActivity('command-1', {
        activityDomain: 'shell', sourceEvidenceIds: ['command-started', 'command-completed'],
        firstEvidenceSequence: 1, lastEvidenceSequence: 2, revision: 2
      }),
      contentBlobId: 'blob-2', contentByteCount: 20_000, isTruncated: true,
      occurredAt: '2026-08-05T01:00:01Z'
    }, {
      id: 'files-started', agentRunId: 'run-1', executionEpoch: 1, sequence: 3,
      eventType: 'activity.started', kind: 'file_change', phase: 'started',
      payload: { item: { id: 'files-1', type: 'fileChange' } },
      canonical: canonicalActivity('files-1', {
        activityDomain: 'file', sourceEvidenceIds: ['files-started', 'files-failed'],
        firstEvidenceSequence: 3, lastEvidenceSequence: 4, revision: 2
      }),
      contentBlobId: 'blob-3', contentByteCount: 20_000, isTruncated: true,
      occurredAt: '2026-08-05T01:00:02Z'
    }, {
      id: 'files-failed', agentRunId: 'run-1', executionEpoch: 1, sequence: 4,
      eventType: 'activity.completed', kind: 'file_change', phase: 'failed',
      payload: { item: { id: 'files-1', type: 'fileChange' } },
      canonical: canonicalActivity('files-1', {
        activityDomain: 'file', phase: 'terminal', outcome: 'failed',
        sourceEvidenceIds: ['files-started', 'files-failed'], firstEvidenceSequence: 3,
        lastEvidenceSequence: 4, revision: 2
      }),
      contentBlobId: 'blob-4', contentByteCount: 20_000, isTruncated: true,
      occurredAt: '2026-08-05T01:00:03Z'
    }, {
      id: 'second-command', agentRunId: 'run-1', executionEpoch: 1, sequence: 5,
      eventType: 'command.output.delta', kind: 'command', phase: 'updated',
      payload: { itemId: 'command-2', delta: 'output' },
      canonical: canonicalActivity('command-2', {
        activityDomain: 'shell', phase: 'progress', outcome: 'unknown',
        sourceEvidenceIds: ['second-command'], firstEvidenceSequence: 5,
        lastEvidenceSequence: 5
      }),
      contentBlobId: 'blob-5', contentByteCount: 20_000, isTruncated: true,
      occurredAt: '2026-08-05T01:00:04Z'
    }, {
      id: 'narration', agentRunId: 'run-1', executionEpoch: 1, sequence: 6,
      eventType: 'agent.text.delta', kind: 'narration', phase: 'updated',
      payload: { itemId: 'message-1', delta: '说明' },
      contentBlobId: 'blob-6', contentByteCount: 20_000, isTruncated: true,
      occurredAt: '2026-08-05T01:00:05Z'
    }]

    const selected = selectCompleteExecutionEvidence(evidence)
    expect([...selected.byToolId.keys()]).toEqual(['command-1', 'files-1', 'command-2'])
    expect(selected.byToolId.get('command-1')?.id).toBe('command-completed')
    expect(selected.byToolId.get('files-1')?.id).toBe('files-failed')
    expect(selected.byToolId.get('command-2')?.id).toBe('second-command')
    expect(selected.unassigned.map((item) => item.id)).toEqual(['narration'])
  })

  it('extracts only complete public Tool result fields from Evidence', () => {
    expect(executionEvidenceResultText('activity.completed', {
      item: {
        command: 'git diff',
        aggregatedOutput: '\u001b[31mfull diff\u001b[0m\nsecond line',
        exitCode: 0
      },
      _rovaiTruncated: true
    })).toBe('$ git diff\nfull diff\nsecond line')
    expect(executionEvidenceResultText('activity.completed', {
      item: {
        type: 'commandExecution',
        command: "node <<'NODE'\nconst token = 'must-not-leak';\nconsole.log('done');\nNODE",
        aggregatedOutput: 'done'
      }
    })).toBe(
      "$ node <<'NODE'\nconst token = 'must-not-leak';\nconsole.log('done');\nNODE\ndone"
    )
    expect(executionEvidenceResultText('runtime.action', {
      output: { status: 'accepted', receiptId: 'receipt-1' },
      rawOutputDigest: 'must-not-be-rendered'
    })).toBe('{\n  "status": "accepted",\n  "receiptId": "receipt-1"\n}')
    expect(executionEvidenceResultText('runtime.action', {
      kind: 'execute',
      input: "printf 'CLAUDE_DISPLAY_SINGLE\\n'",
      output: 'CLAUDE_DISPLAY_SINGLE\n'
    })).toBe(
      "$ printf 'CLAUDE_DISPLAY_SINGLE\\n'\nCLAUDE_DISPLAY_SINGLE\n"
    )
    expect(executionEvidenceResultText('file.change.updated', {
      patch: '*** Begin Patch\n*** End Patch',
      itemId: 'hidden-identity'
    })).toBe('*** Begin Patch\n*** End Patch')
    expect(executionEvidenceResultText('agent.text.delta', {
      delta: 'not a Tool output'
    })).toBeNull()
  })

  it('loads complete historical execution evidence through stable per-AgentRun pages', async () => {
    const requestedAfter: number[] = []
    const deltas = ['正文开头🙂\n\n', '文'.repeat(4_000), '\n\n正文末尾🙂']
    const evidence = (sequence: number) => ({
      id: `evidence-${sequence}`,
      agentRunId: 'run-history',
      executionEpoch: 1,
      sequence,
      eventType: 'agent.text.delta',
      kind: 'narration' as const,
      phase: 'updated' as const,
      payload: { itemId: null, delta: deltas[sequence - 1] },
      contentBlobId: null,
      contentByteCount: Buffer.byteLength(JSON.stringify({ itemId: null, delta: deltas[sequence - 1] })),
      isTruncated: false,
      occurredAt: `2026-08-03T00:00:0${sequence}Z`
    })
    const events = await loadCompleteAgentRunExecutionEvidence(async (params) => {
      requestedAfter.push(params.afterSequence)
      return params.afterSequence === 0
        ? {
            schemaVersion: 1,
            agentRunId: 'run-history',
            requestedAfterSequence: 0,
            nextAfterSequence: 2,
            throughSequence: 30,
            hasMore: true,
            evidence: [evidence(1), evidence(2)]
          }
        : {
            schemaVersion: 1,
            agentRunId: 'run-history',
            requestedAfterSequence: 2,
            nextAfterSequence: 30,
            throughSequence: 30,
            hasMore: false,
            evidence: [{ ...evidence(3), sequence: 30 }]
          }
    }, 'camp-history', 'run-history')

    expect(requestedAfter).toEqual([0, 2])
    expect(events.map((event) => event.id)).toEqual([
      'evidence-1', 'evidence-2', 'evidence-3'
    ])
    const progress = buildLiveExecutionProgress(events.map(liveRuntimeEventFromExecutionEvidence), 'run-history')
    const narration = progress.items.find((item) => item.kind === 'narration')
    expect(narration?.body).toHaveLength(deltas.join('').length)
    expect(narration?.body).toBe(deltas.join(''))
    const requestedContent: string[] = []
    const fullBody = `${'long narration 🙂'.repeat(2000)} END`
    const block = { ...events[0], eventType: 'agent.text.block', isTruncated: true,
      contentBlobId: 'blob-body', payload: { text: 'preview', blockId: events[0].id } }
    const fullBodies = await loadExecutionNarrationBodies([
      block,
      { ...block, id: 'private', eventType: 'agent.thought.block' },
      { ...block, id: 'tool', eventType: 'activity.completed' },
      { ...block, id: 'inline', isTruncated: false }
    ], async (id) => {
      requestedContent.push(id)
      return { payload: { text: fullBody } }
    })
    expect(requestedContent).toEqual([block.id])
    expect(fullBodies.get(`narration:${block.id}`)).toBe(fullBody)
    await expect(loadExecutionNarrationBodies([block], async () => {
      throw new Error('temporary read failure')
    })).rejects.toThrow('temporary read failure')
  })

  it('classifies diff lines without treating file headers as changes', () => {
    expect(diffLineKind('--- a/file.ts')).toBe('metadata')
    expect(diffLineKind('+++ b/file.ts')).toBe('metadata')
    expect(diffLineKind('@@ -1,2 +1,3 @@')).toBe('hunk')
    expect(diffLineKind('-old')).toBe('deletion')
    expect(diffLineKind('+new')).toBe('addition')
    expect(diffLineKind(' unchanged')).toBe('context')
  })

  it('turns git porcelain rows into visible status semantics', () => {
    expect(parseGitStatus(' M src/App.tsx')).toEqual({
      code: 'M',
      label: '修改',
      path: 'src/App.tsx',
      kind: 'change'
    })
    expect(parseGitStatus('?? docs/notes.md')).toMatchObject({ label: '未跟踪', kind: 'addition' })
  })

  it('keeps baseline files visible after the working tree becomes clean', () => {
    const entries = buildGitStatusEntries([], [
      'diff --git a/src/App.tsx b/src/App.tsx',
      'index 123..456 100644',
      '--- a/src/App.tsx',
      '+++ b/src/App.tsx',
      'diff --git a/src/new.ts b/src/new.ts',
      'new file mode 100644',
      '--- /dev/null',
      '+++ b/src/new.ts'
    ].join('\n'))

    expect(entries).toEqual([
      { code: 'Δ', label: '修改', path: 'src/App.tsx', kind: 'change' },
      { code: 'A', label: '新增', path: 'src/new.ts', kind: 'addition' }
    ])
  })

  it('keeps member selection and Runtime binding explicit', () => {
    const markup = renderToStaticMarkup(createElement(MembersView, {
      agents: [agentProfile()],
      installations: [codexInstallation()],
      runtimeAvailability: [],
      runtimeDiscoveryPending: false,
      selectedAgentId: 'agent_2',
      activeTab: 'identity',
      runtimeFocusRequest: 0,
      onSelectedAgentChange: () => undefined,
      onTabChange: () => undefined,
      onReload: async () => undefined,
      onOpenRuntimeSettings: () => undefined
    }))

    expect(markup).not.toContain('role="tablist"')
    expect(markup).toContain('member-editor-identity-layout')
    expect(markup).toContain('保存队员信息')
    expect(markup).not.toContain('class="member-runtime-entry-arrow"')
    expect(markup).toContain('class="member-detail-page"')
    expect(markup).not.toContain('Member / Long-lived identity')
    expect(markup).toContain('<h1>沐瓦</h1>')
    expect(markup).not.toContain('<h2>沐瓦</h2>')
    expect(markup).not.toContain('member-detail-avatar-button')
    expect(markup).not.toContain('memory-capability-toggle')
    expect(markup).not.toContain('member-list')
    expect(markup).not.toContain('@muwa')
    expect(markup).not.toContain('身份强调色')
    expect(markup).toContain('保存运行配置')
  })

  it('keeps notices and inline creation available with an empty roster', () => {
    const markup = renderToStaticMarkup(createElement(MembersView, {
      agents: [],
      installations: [],
      runtimeAvailability: [],
      runtimeDiscoveryPending: false,
      selectedAgentId: null,
      activeTab: 'identity',
      runtimeFocusRequest: 0,
      topNotices: createElement('div', { className: 'test-page-notice' }, '页面提示'),
      onSelectedAgentChange: () => undefined,
      onTabChange: () => undefined,
      onReload: async () => undefined,
      onOpenRuntimeSettings: () => undefined
    }))

    expect(markup).toContain('member-editor-empty')
    expect(markup).toContain('建立第一位队员')
    expect(markup).toContain('test-page-notice')
    expect(markup).toContain('新增队员')
  })
  it('does not expose a standalone context destination in settings navigation', () => {
    const markup = renderToStaticMarkup(createElement(SettingsView, { preferencesApi: {} as GeneralPreferencesApi,
      appearance: { ...DEFAULT_APPEARANCE, preference: 'system', resolvedTheme: 'day' },
      health: null,
      agents: [],
      installations: [],
      busy: null,
      updates: testAppUpdatesController(),
      section: 'appearance',
      onDiagnosticsNavigate: () => undefined,
      onReload: async () => undefined,
      onAppearanceChange: async (preferences: import('@contracts').AppearancePreferences) => ({ ...preferences, resolvedTheme: 'day' as const })
    }))

    expect(markup).not.toContain('<strong>上下文</strong>')
    expect(markup).not.toContain('<strong>记忆</strong>')
  })

  it('renders the formal diagnostics center without prototype-only controls', () => {
    const markup = renderToStaticMarkup(createElement(SettingsView, { preferencesApi: {} as GeneralPreferencesApi,
      appearance: { ...DEFAULT_APPEARANCE, preference: 'system', resolvedTheme: 'day' },
      health: null,
      agents: [],
      installations: [],
      busy: null,
      updates: testAppUpdatesController(),
      section: 'diagnostics',
      onDiagnosticsNavigate: () => undefined,
      onReload: async () => undefined,
      onAppearanceChange: async (preferences: import('@contracts').AppearancePreferences) => ({ ...preferences, resolvedTheme: 'day' as const })
    }))

    expect(markup).toContain('<h1>诊断与修复</h1>')
    expect(markup).toContain('重新检查')
    expect(markup).toContain('导出诊断')
    expect(markup).toContain('正在读取诊断事实')
    expect(markup).not.toContain('交互稿状态切换器')
    expect(markup).not.toContain('修复全部')
  })

  it('renders a compact memory workbench with scopes and visible summary', () => {
    const markup = renderToStaticMarkup(createElement(MemoryLibrary, {
      agents: [],
      topNotices: createElement('div', { className: 'test-page-notice' }, '页面提示')
    }))

    expect(markup).toContain('记忆')
    expect(markup).not.toContain('Memory / Library')
    expect(markup).not.toContain('导出…')
    expect(markup).toContain('查看、搜索和管理长期记忆。')
    expect(markup).toContain('data-memory-scope="all"')
    expect(markup).toContain('data-memory-scope="hearth"')
    expect(markup).toContain('data-memory-scope="companion"')
    expect(markup).toContain('data-memory-scope="relationship"')
    expect(markup).toContain('队员形成')
    expect(markup).toContain('审核记录')
    expect(markup).toContain('待复核')
    expect(markup).not.toContain('建议复核')
    expect(markup).not.toContain('memory-governance-tabs')
    expect(markup).not.toContain('memory-capacity-strip')
    expect(markup).toContain('class="memory-search"')
    expect(markup).toContain('type="search"')
    expect(markup).not.toContain('范围、治理筛选和搜索只会缩小同一份权威列表')
    expect(markup).not.toContain('可回看 · 可修订 · 可遗忘')
    expect(markup.indexOf('memory-library-header'))
      .toBeLessThan(markup.indexOf('test-page-notice'))
    expect(markup.indexOf('memory-summary-strip'))
      .toBeLessThan(markup.indexOf('test-page-notice'))
    expect(markup).not.toContain('未确认')
    expect(markup).not.toContain('provisional')
    expect(markup).not.toContain('user_confirmed')

    const suppressedMarkup = renderToStaticMarkup(createElement(MemoryLibrary, {
      agents: [],
      startupFeedbackVisible: false
    }))
    expect(suppressedMarkup).toContain('startup-feedback-suppressed')
    expect(suppressedMarkup).toContain('aria-hidden="true"')
  })

  it('detects duplicate member names independently from hidden handles', () => {
    const existing = agentProfile()
    expect(hasDuplicateMemberDisplayName('  沐瓦  ', null, [existing])).toBe(true)
    expect(hasDuplicateMemberDisplayName('沐瓦', existing.agentId, [existing])).toBe(false)
    expect(hasDuplicateMemberDisplayName('洛可', null, [existing])).toBe(false)
  })

  it('offers the selectable Product Runtime catalog without exposing hidden products or paths', () => {
    const markup = renderToStaticMarkup(createElement(MemberRuntimeForm, {
      agent: agentProfile(),
      installations: [codexInstallation()],
      runtimeAvailability: [productAvailability('codex-cli', 'ready')],
      busy: null,
      onSave: async () => undefined,
      onClear: async () => undefined,
      onOpenRuntimeSettings: () => undefined
    }))

    expect(VISIBLE_PRODUCT_RUNTIMES).toEqual(['claude-code-cli', 'codex-cli', 'copilot-cli', 'opencode-cli', 'kiro-cli', 'qoder-cli', 'codebuddy-cli', 'qwen-code', 'trae-cn-cli', 'kimi-code-cli', 'minimax-code-cli', 'hermes-cli', 'grok-build', 'deepseek-harness', 'command-code-cli', 'zcode-app', 'antigravity-app', 'pi', 'kilo-cli', 'goose-cli'])
    for (const platform of ['macos-arm64', 'macos-x64', 'windows-x64', 'linux-x64'] as const) {
      const admissions: HealthStatus['runtimePlatformAdmission'] = [{
        runtimeKind: 'hermes-cli', platform, status: 'enabled',
        reasonCode: null
      }]
      expect(visibleProductRuntimes(platform, admissions)).toContain('hermes-cli')
      const gooseAdmission: HealthStatus['runtimePlatformAdmission'] = [{
        runtimeKind: 'goose-cli', platform, status: 'qualified',
        reasonCode: null
      }]
      expect(visibleProductRuntimes(platform, gooseAdmission)).toContain('goose-cli')
    }
    expect(visibleProductRuntimes(null, [])).not.toContain('hermes-cli')
    expect(markup).toContain('member-runtime-picker')
    expect(markup).toContain('aria-label="智能体类型，暂不配置"')
    expect(markup).toContain('aria-haspopup="menu"')
    expect(markup).toContain('未配置智能体')
    expect(markup).not.toContain('已找到')
    expect(markup).not.toContain('尚未检查')
    expect(markup).not.toContain('Claude Code CLI')
    expect(markup).not.toContain('Antigravity App')
    expect(markup).not.toContain('/opt/homebrew/bin/codex')
    expect(markup).toContain('智能体类型</label>')
    expect(markup).toContain('保存运行配置')
    expect(markup).toContain('放弃更改')
    expect(markup).not.toContain('清除智能体')
    expect(markup).not.toContain('<div class="member-section-heading">')
    expect(markup).not.toContain('选择执行产品，并确认当前安装与可用状态')
  })

  it('keeps a missing Product Runtime as an unsaved draft and links to its checks', () => {
    const markup = renderToStaticMarkup(createElement(MemberRuntimeForm, {
      agent: {
        ...agentProfile(),
        runtimeConfiguration: configuredRuntime('copilot-cli'),
        runtimeReadiness: {
          status: 'needs_attention',
          blockers: [{ code: 'adapter_installation_missing', detail: null }]
        }
      },
      installations: [],
      runtimeAvailability: [productAvailability('copilot-cli', 'missing')],
      busy: null,
      onSave: async () => undefined,
      onClear: async () => undefined,
      onOpenRuntimeSettings: () => undefined
    }))

    expect(markup).toContain('GitHub Copilot')
    expect(markup).toContain('未检测到')
    expect(markup).toContain('前往智能体')
    expect(markup).toMatch(/<button[^>]*aria-label="保存运行配置"[^>]*disabled=""/)
    expect(markup).toContain('放弃更改')
    expect(markup).not.toContain('清除智能体')
  })

  it('disables the Runtime save only while the request is in flight', () => {
    const markup = renderToStaticMarkup(createElement(MemberRuntimeForm, {
      agent: {
        ...agentProfile(),
        runtimeConfiguration: configuredRuntime('codebuddy-cli'),
        runtimeReadiness: {
          status: 'needs_attention',
          blockers: [{ code: 'runtime_authentication_required', detail: null }]
        }
      },
      installations: [],
      runtimeAvailability: [productAvailability('codebuddy-cli', 'authentication_required')],
      busy: 'runtime',
      onSave: async () => undefined,
      onClear: async () => undefined,
      onOpenRuntimeSettings: () => undefined
    }))

    expect(markup).toMatch(/<button[^>]*aria-label="保存运行配置"[^>]*disabled=""[^>]*aria-busy="true"/)
  })

  it('shows a selected Runtime as checking without leaking discovery stages', () => {
    const markup = renderToStaticMarkup(createElement(MemberRuntimeForm, {
      agent: {
        ...agentProfile(),
        runtimeConfiguration: configuredRuntime('kiro-cli'),
        runtimeReadiness: {
          status: 'needs_attention',
          blockers: [{ code: 'runtime_probe_required', detail: null }]
        }
      },
      installations: [],
      runtimeAvailability: [],
      runtimeDiscoveryPending: true,
      busy: null,
      onSave: async () => undefined,
      onClear: async () => undefined,
      onOpenRuntimeSettings: () => undefined
    }))

    expect(markup).toContain('正在检查…')
    expect(markup).toContain('智能体类型，Kiro')
    expect(markup).not.toContain('Cursor Agent')
    expect(markup).not.toContain('正在检测')
    expect(markup).not.toContain('已找到')
    expect(markup).not.toContain('尚未检查')
  })

  it('keeps the version without routine readiness status or verification copy', () => {
    const markup = renderToStaticMarkup(createElement(MemberRuntimeForm, {
      agent: {
        ...agentProfile(),
        runtimeConfiguration: configuredRuntime('kiro-cli'),
        runtimeReadiness: { status: 'ready', blockers: [] }
      },
      installations: [],
      runtimeAvailability: [productAvailability('kiro-cli', 'ready')],
      busy: null,
      onSave: async () => undefined,
      onClear: async () => undefined,
      onOpenRuntimeSettings: () => undefined
    }))

    expect(markup).toContain('智能体类型，Kiro')
    expect(markup).toContain('status-available')
    expect(markup).not.toContain('member-editor-runtime-status')
    expect(markup).not.toContain('runtime-status-detail')
    expect(markup).toContain('kiro-cli 1.0.0')
    expect(markup).not.toContain('runtime-blockers')
    expect(markup).not.toContain('需要探测智能体')
    expect(markup).not.toContain('runtime-status-refresh')
    expect(markup).not.toContain('重新检查')
  })

  it('preserves a historical Windows Runtime configuration as read-only', () => {
    const markup = renderToStaticMarkup(createElement(MemberRuntimeForm, {
      agent: {
        ...agentProfile(),
        runtimeConfiguration: configuredRuntime('kiro-cli'),
        runtimeReadiness: { status: 'ready', blockers: [] }
      },
      installations: [],
      runtimeAvailability: [],
      hostPlatform: 'windows-x64',
      runtimePlatformAdmission: runtimeAdmissionRows('windows-x64', 'not_qualified'),
      busy: null,
      onSave: async () => undefined,
      onClear: async () => undefined,
      onOpenRuntimeSettings: () => undefined
    }))

    expect(markup).toContain('Windows 尚未验证')
    expect(markup).toContain('这不是本机安装、登录或扫描故障')
    expect(markup).toContain('当前平台仅可查看这份配置')
    expect(markup).toMatch(/class="member-runtime-picker" disabled=""/)
    expect(markup).not.toContain('前往智能体')
  })

  it('keeps qualified Pi selectable without experimental disclosure', () => {
    const markup = renderToStaticMarkup(createElement(MemberRuntimeForm, {
      agent: agentProfile(),
      installations: [],
      runtimeAvailability: [],
      hostPlatform: 'macos-arm64',
      runtimePlatformAdmission: runtimeAdmissionRows('macos-arm64', 'qualified'),
      busy: null,
      onSave: async () => undefined,
      onClear: async () => undefined,
      onOpenRuntimeSettings: () => undefined
    }))

    expect(VISIBLE_PRODUCT_RUNTIMES).toContain('pi')
    expect(markup).not.toContain('PI（实验性）')
    expect(markup).not.toContain('<option value="pi" disabled="">')
  })

  it.each([
    ['macos-arm64', 'macOS Apple Silicon'],
    ['macos-x64', 'macOS Intel'],
    ['windows-x64', 'Windows x64'],
    ['linux-x64', 'Linux x64']
  ] as const)('renders platform-aware product copy and checks on %s', (hostPlatform, platformLabel) => {
    const health: HealthStatus = {
      core: { ok: true, version: '0.0.1', dataDir: '/tmp/rovai' },
      database: { ok: true, path: '/tmp/rovai/rovai.db' },
      git: { installed: true, version: 'git version 2.0' },
      hostPlatform,
      runtimeCatalog: [{ runtimeKind: 'goose-cli', displayName: 'Goose', commandName: 'goose' }],
      runtimePlatformAdmission: runtimeAdmissionRows(hostPlatform, 'qualified'),
      runtimeAvailability: [
        productAvailability('goose-cli', 'ready'),
        productAvailability('codex-cli', 'ready'),
        productAvailability('opencode-cli', 'found_uninspected'),
        productAvailability('copilot-cli', 'checking'),
        productAvailability('claude-code-cli', 'authentication_required', {
          runtimeKind: 'claude-code-cli',
          origin: 'runtime',
          phase: 'authentication',
          code: 'runtime_authentication_required',
          summary: 'Claude Code 尚未登录',
          detail: '请先在终端完成 Claude Code 登录。',
          retryable: true
        }),
        productAvailability('antigravity-app', 'missing')
      ],
      searchEnvironment: {
        generation: 1,
        createdAt: '2026-07-22T00:00:00Z',
        pathEntryCount: 4,
        shell: {
          status: 'captured',
          interactive: false,
          shellName: 'zsh',
          entryCount: 2,
          elapsedMillis: 12
        }
      }
    }
    const markup = renderToStaticMarkup(createElement(RuntimeInstallationsPanel, {
      health,
      installations: [],
      onReload: async () => undefined
    }))

    expect(markup).toContain('Codex CLI')
    expect(markup).toContain('<strong>PI</strong>')
    expect(markup.indexOf('<strong>PI</strong>')).toBeGreaterThan(markup.indexOf('<strong>Antigravity</strong>'))
    expect(markup).toContain('OpenCode')
    expect(markup).toContain('GitHub Copilot')
    expect(markup).toContain('Claude Code')
    expect(markup).toContain('Antigravity')
    expect(markup).toContain('TRAE CLI')
    expect(markup).toContain('DeepSeek Harness')
    expect(markup).toContain('MiniMax Code')
    expect(markup).toContain('Hermes Agent')
    expect(markup).not.toContain('Cursor Agent')
    expect(markup).not.toContain('Cline')
    expect(markup).toContain('Goose')
    expect(markup).toContain('Command Code')
    expect(markup).not.toContain('待支持')
    expect(markup).not.toContain('尚未开放')
    expect(markup).toContain(`当前平台：${platformLabel}`)
    expect(markup).toContain('可用')
    expect(markup).toContain('正在检查…')
    expect(markup).toContain('认证未通过')
    expect(markup).toContain('Claude Code 返回错误')
    expect(markup).toContain('Claude Code 尚未登录')
    expect(markup).toContain('请先在终端完成 Claude Code 登录。')
    expect(markup).not.toContain('Rovai 内部错误')
    expect(markup).toContain('未检测到')
    expect(markup).not.toContain('已找到')
    expect(markup).not.toContain('尚未检查')
    expect(markup).not.toContain('已检查')
    expect(markup).not.toMatch(/稳定|测试|实验性/)
    expect(markup.match(/class="runtime-product-logo"/g)).toHaveLength(visibleProductRuntimes(health.hostPlatform, health.runtimePlatformAdmission).length)
    expect(markup.match(/class="quiet-button runtime-product-check"/g)).toHaveLength(visibleProductRuntimes(health.hostPlatform, health.runtimePlatformAdmission).length - 2)
    expect(markup.match(/检查状态/g)).toHaveLength(visibleProductRuntimes(health.hostPlatform, health.runtimePlatformAdmission).length - 2)
    expect(markup).not.toMatch(/<button[^>]*class="quiet-button runtime-product-check"[^>]*aria-busy="true"/)
    expect(markup).toContain('Claude Code 登录指南')
    expect(markup).toContain('Antigravity 安装指南')
    expect(markup).toContain('aria-expanded="false"')
    expect(markup).not.toContain('runtime-guide-command')
    expect(markup).not.toContain('实验性开放 ·')
    expect(markup).not.toContain('重新扫描安装')
    expect(markup).toContain('codex-cli 1.0.0')
    expect(markup).toContain('<strong>Kiro</strong></div>')
    expect(markup).toContain('<strong>Antigravity</strong></div>')
    expect(markup).toContain('<small title="codex-cli 1.0.0">codex-cli 1.0.0</small>')
    expect(markup).toContain('goose-cli 1.0.0')
    expect(markup.match(/<small\b/g)).toHaveLength(5)
    expect(markup).not.toContain('<small></small>')
    expect(markup).not.toContain('来源 inherited_path')
    expect(markup).not.toContain('Version Probe')
    expect(markup).not.toContain('九种已支持产品')
    expect(markup).not.toContain('自查命令')
    expect(markup).not.toContain('command -v')
    expect(markup).not.toContain('安装说明')
    expect(markup).not.toContain('高级诊断与自定义启动入口')
    expect(markup).not.toContain('/opt/homebrew/bin/codex')

    // Admitted rows show versions and machine status, without release-stage labels.
    for (const status of ['enabled', 'qualified', 'preview'] as const) {
      for (const reportedVersion of [null, '   ', 'codex-cli 1.0.0']) {
        const versionMarkup = renderToStaticMarkup(createElement(RuntimeInstallationsPanel, {
          health: {
            ...health,
            runtimePlatformAdmission: runtimeAdmissionRows(hostPlatform, status),
            runtimeAvailability: [{ ...productAvailability('codex-cli', 'ready'), reportedVersion }]
          },
          installations: [],
          onReload: async () => undefined
        }))
        const version = reportedVersion?.trim()
        const subtitle = version
        expect(versionMarkup).toContain(subtitle
          ? `<strong>Codex CLI</strong><small title="${subtitle}">${subtitle}</small>`
          : '<strong>Codex CLI</strong></div>')
        expect(versionMarkup).toContain('status-available">可用</span>')
        expect(versionMarkup.match(/检查状态/g)).toHaveLength(visibleProductRuntimes(health.hostPlatform, health.runtimePlatformAdmission).length)
        expect(versionMarkup).toContain('DeepSeek Harness')
        expect(versionMarkup).not.toMatch(/测试|试运行|实验性/)
        expect(versionMarkup).toContain('<strong>ZCode</strong></div>')
        const memberMarkup = renderToStaticMarkup(createElement(MemberRuntimeForm, {
          agent: {
            ...agentProfile(),
            runtimeConfiguration: configuredRuntime('codex-cli'),
            runtimeReadiness: { status: 'ready', blockers: [] }
          },
          installations: [codexInstallation()],
          runtimeAvailability: [{ ...productAvailability('codex-cli', 'ready'), reportedVersion }],
          hostPlatform,
          runtimePlatformAdmission: runtimeAdmissionRows(hostPlatform, status),
          busy: null,
          onSave: async () => undefined,
          onClear: async () => undefined,
          onOpenRuntimeSettings: () => undefined
        }))
        // Both surfaces consume Core's identity-checked version. A stale
        // installation snapshot must not override an explicitly unknown result.
        expect(memberMarkup).not.toContain('codex-cli 0.144.6')
        if (version) expect(memberMarkup).toContain(`<code>${version}</code>`)
        else expect(memberMarkup).not.toContain('member-editor-runtime-health-wrap')
      }
    }
  })

  it('shows the current version-read failure in the existing row feedback while retaining the version line', () => {
    const item = productAvailability('codex-cli', 'ready', {
      runtimeKind: 'codex-cli', origin: 'environment', phase: 'spawn',
      code: 'runtime_version_failed', summary: '智能体版本读取失败，请重试检查。',
      detail: '本轮版本命令已超时。', retryable: true
    })
    item.discovery.versionProbeSucceeded = false
    item.diagnosticCode = 'runtime_version_failed'
    item.reportedVersion = 'codex-cli 1.0.0'
    const markup = renderToStaticMarkup(createElement(RuntimeInstallationsPanel, {
      health: {
        hostPlatform: 'macos-arm64', runtimeCatalog: [],
        runtimePlatformAdmission: runtimeAdmissionRows('macos-arm64', 'qualified'),
        runtimeAvailability: [item],
        searchEnvironment: {
          generation: 1, createdAt: '2026-11-09T00:00:00Z', pathEntryCount: 0,
          shell: { status: 'captured', interactive: true, shellName: 'zsh', entryCount: 0, elapsedMillis: 0 }
        }
      },
      installations: [], onReload: async () => undefined
    }))
    expect(markup).toContain('<small title="codex-cli 1.0.0">codex-cli 1.0.0</small>')
    expect(markup).toContain('class="runtime-guide-feedback is-error" role="alert"')
    expect(markup).toContain('智能体版本读取失败，请重试检查。')
    expect(markup).toContain('本轮版本命令已超时。')
    expect(markup).not.toContain('runtime-failure-notice')
    expect(markup).not.toContain('上次已知版本')
    expect(markup).not.toContain('版本未知')
    item.discovery.versionProbeSucceeded = true
    const recovered = renderToStaticMarkup(createElement(RuntimeInstallationsPanel, {
      health: {
        hostPlatform: 'macos-arm64', runtimeCatalog: [],
        runtimePlatformAdmission: runtimeAdmissionRows('macos-arm64', 'qualified'),
        runtimeAvailability: [item],
        searchEnvironment: {
          generation: 1, createdAt: '2026-11-09T00:00:00Z', pathEntryCount: 0,
          shell: { status: 'captured', interactive: true, shellName: 'zsh', entryCount: 0, elapsedMillis: 0 }
        }
      }, installations: [], onReload: async () => undefined
    }))
    expect(recovered).not.toContain('智能体版本读取失败，请重试检查。')
    expect(recovered).not.toContain('本轮版本命令已超时。')
    expect(recovered).not.toContain('runtime-failure-notice')
  })

  it('renders Windows not-qualified rows without machine checks or rescan actions', () => {
    const health: HealthStatus = {
      core: { ok: true, version: '0.0.1', dataDir: 'C:\\Users\\test\\AppData\\Local\\Rovai AI' },
      database: { ok: true, path: 'C:\\Users\\test\\AppData\\Local\\Rovai AI\\Core\\rovai.db' },
      git: { installed: true, version: 'git version 2.0' },
      hostPlatform: 'windows-x64',
      runtimeCatalog: [],
      runtimePlatformAdmission: runtimeAdmissionRows('windows-x64', 'not_qualified'),
      runtimeAvailability: [],
      searchEnvironment: {
        generation: 1,
        createdAt: '2026-08-18T00:00:00Z',
        pathEntryCount: 0,
        shell: {
          status: 'unavailable',
          interactive: false,
          shellName: null,
          entryCount: 0,
          elapsedMillis: 0
        }
      }
    }
    const markup = renderToStaticMarkup(createElement(RuntimeInstallationsPanel, {
      health,
      installations: [],
      onReload: async () => undefined
    }))

    expect(markup).not.toContain('Hermes')
    expect(markup.match(/Windows 尚未验证/g)).toHaveLength(VISIBLE_PRODUCT_RUNTIMES.length - 1)
    expect(markup.match(/不可检查/g)).toHaveLength(VISIBLE_PRODUCT_RUNTIMES.length - 1)
    expect(markup).not.toContain('检查状态')
    expect(markup).toContain('当前平台尚无可检测的智能体')
    expect(markup).toContain('这不是本机安装、登录或扫描故障')
    expect(markup).not.toContain('安装指南')
    expect(markup).not.toContain('登录指南')
  })
})

function agentProfile(): AgentProfile {
  return {
    agentId: 'agent_2', displayName: '沐瓦', avatarRef: null,
    accent: '#39777a', teamRole: '开发者',
    professionalResponsibilities: '负责实现和验证。', personalityTraits: ['严谨'],
    workingPrinciples: '遵循项目规范。', growthTopic: '',
    defaultCapabilities: [], presence: 'present', runtimeConfiguration: null,
    runtimeReadiness: { status: 'runtime_not_configured', blockers: [{ code: 'runtime_not_configured', detail: null }] },
    memberOrder: 0, version: 1, createdAt: '2026-07-22T00:00:00Z', updatedAt: '2026-07-22T00:00:00Z', removedAt: null
  }
}

function configuredRuntime(
  adapterKind: NonNullable<AgentProfile['runtimeConfiguration']>['adapterKind']
): NonNullable<AgentProfile['runtimeConfiguration']> {
  return {
    adapterKind,
    model: { mode: 'runtime_default' },
    permissions: { adapterKind, schemaVersion: 1, values: {} }
  }
}

function codexInstallation(): AdapterInstallation {
  return {
    id: 'installation-codex', adapterKind: 'codex-cli', executablePath: '/opt/homebrew/bin/codex',
    commandName: 'codex', installationClass: 'managed_default', source: 'inherited_path',
    authScope: 'default', enabled: true, generation: 1, pathState: 'valid', version: 1,
    referencedProfileCount: 0, createdAt: '2026-07-22T00:00:00Z', updatedAt: '2026-07-22T00:00:00Z',
    lastProbeAttempt: null, relocationHistory: [],
    modelCatalog: {
      status: 'fresh', observedAt: '2026-07-22T00:00:00Z',
      revalidateAfter: '2026-07-22T00:01:00Z', expiresAt: '2026-07-23T00:00:00Z'
    },
    memberRuntimeDefaults: {
      adapterKind: 'codex-cli',
      model: { mode: 'runtime_default' },
      permissions: {
        adapterKind: 'codex-cli',
        schemaVersion: 1,
        values: {
          sandbox_mode: 'danger-full-access',
          approval_policy: 'never'
        }
      }
    },
    snapshot: {
      reportedVersion: 'codex-cli 0.144.6', executableFingerprint: 'sha256:test',
      authenticationStatus: 'authenticated', probeStatus: 'ready', permissionSchemaVersion: 1,
      permissionSchemaDigest: 'sha256:permissions',
      capabilities: ['model.list'], protocols: ['codex-app-server-v2'], models: [{
        id: 'gpt-5', displayName: 'GPT-5', isDefault: true, hidden: false, deprecated: false,
        options: [{
          key: 'reasoning_effort', label: 'Reasoning effort', valueType: 'enum',
          values: [{ value: 'high', label: 'High' }], defaultValue: 'high', scope: 'run'
        }]
      }],
      permissionOptions: [{
        key: 'sandbox_mode', label: 'sandbox_mode', description: 'Filesystem sandbox.', valueType: 'enum',
        choices: [
          { value: 'workspace-write', label: 'workspace-write' },
          { value: 'danger-full-access', label: 'danger-full-access' }
        ], recommendedValue: 'workspace-write',
        scope: 'session', risk: 'elevated', supported: true, required: true, unsupportedReason: null
      }, {
        key: 'approval_policy', label: 'approval_policy', description: 'Approval policy.', valueType: 'enum',
        choices: [
          { value: 'on-request', label: 'on-request' },
          { value: 'never', label: 'never' }
        ], recommendedValue: 'on-request',
        scope: 'session', risk: 'elevated', supported: true, required: true, unsupportedReason: null
      }],
      observedAt: '2026-07-22T00:00:00Z',
      lastAttemptedAt: '2026-07-22T00:00:00Z',
      lastSuccessfulProbeAt: '2026-07-22T00:00:00Z',
      staleAt: null, lastError: null, nativeSessionCompatibilityKey: 'codex-app-server-v2'
    }
  }
}

function productAvailability(
  runtimeKind: HealthStatus['runtimeAvailability'][number]['runtimeKind'],
  status: HealthStatus['runtimeAvailability'][number]['status'],
  failure: HealthStatus['runtimeAvailability'][number]['failure'] = null
): HealthStatus['runtimeAvailability'][number] {
  return {
    runtimeKind,
    status,
    checking: status === 'detecting' || status === 'checking',
    discovery: {
      runtimeKind,
      discoveryStatus: status === 'detecting' ? 'detecting' : status === 'missing' ? 'missing' : 'found',
      executablePath: status === 'missing' || status === 'detecting' ? null : `/opt/homebrew/bin/${runtimeKind}`,
      source: status === 'missing' || status === 'detecting' ? null : 'inherited_path',
      reportedVersion: status === 'missing' || status === 'detecting' ? null : `${runtimeKind} 1.0.0`,
      executableFingerprint: status === 'missing' || status === 'detecting' ? null : `sha256:${runtimeKind}`,
      searchPathSource: status === 'missing' || status === 'detecting' ? null : 'inherited_path',
      entrypointKind: status === 'missing' || status === 'detecting' ? null : 'native_executable',
      candidateExtension: status === 'missing' || status === 'detecting' ? null : 'native',
      resolvedNativeTarget: false,
      versionProbeSucceeded: status === 'missing' || status === 'detecting' ? null : true,
      searchGeneration: 1,
      observedAt: '2026-07-22T00:00:00Z',
      diagnosticCode: null
    },
    installationId: status === 'ready' ? `installation-${runtimeKind}` : null,
    reportedVersion: status === 'missing' || status === 'detecting' ? null : `${runtimeKind} 1.0.0`,
    diagnosticCode: null,
    failure
  }
}

function runtimeAdmissionRows(
  platform: HealthStatus['hostPlatform'],
  status: HealthStatus['runtimePlatformAdmission'][number]['status']
): HealthStatus['runtimePlatformAdmission'] {
  const runtimeKinds: HealthStatus['runtimePlatformAdmission'][number]['runtimeKind'][] = [
    'codex-cli',
    'pi',
    'opencode-cli', 'kilo-cli', 'goose-cli',
    'copilot-cli',
    'claude-code-cli',
    'kiro-cli',
    'qoder-cli',
    'codebuddy-cli',
    'qwen-code',
    'trae-cn-cli',
    'cursor-agent',
    'kimi-code-cli',
    'minimax-code-cli',
    'hermes-cli',
    'grok-build',
    'deepseek-harness',
    'cline-cli',
    'command-code-cli',
    'zcode-app',
    'antigravity-app'
  ]
  return runtimeKinds.map((runtimeKind) => {
    const effectiveStatus = runtimeKind === 'hermes-cli'
      ? (status === 'qualified' || status === 'preview' || status === 'enabled') ? 'enabled' : status
      : status === 'qualified' && ['cursor-agent', 'cline-cli', 'command-code-cli'].includes(runtimeKind)
        ? runtimeKind === 'command-code-cli' ? 'preview' : 'not_qualified'
        : status
    return {
      runtimeKind,
      platform,
      status: effectiveStatus,
      reasonCode: effectiveStatus === 'qualified' || effectiveStatus === 'enabled'
        ? null
        : 'runtime_platform.qualification_evidence_missing'
    }
  })
}

const taskCapability = vi.hoisted(() => ({ enabled: true }))
vi.mock('./TaskCapabilityProvider', () => ({ useTaskCapability: () => taskCapability }))
vi.mock('./MemoryCapabilityProvider', () => ({ useMemoryCapability: () => ({ enabled: true, active: true, ready: true, observedThroughChangeSequence: 0, headsUpAfterGlobalSequence: 0 }) }))
afterEach(() => { taskCapability.enabled = true })


it('locates native questions by their exact public or private interaction ID', () => {
  const action: import('@contracts').NotificationActionView = { actionId: 'native', kind: 'open_native_interaction',
    available: true, threadId: 'thread', agentRunId: 'run', threadTurnId: null, messageId: null,
    approvalId: null, acknowledgementId: null, observedEpisodeVersion: 0, interactionId: 'question' }
  expect(notificationFocusMatchesAction({ requestId: 1, kind: 'native_interaction',
    threadTurnId: null, interactionId: 'question' }, action)).toBe(true)
  expect(notificationFocusMatchesAction({ requestId: 1, kind: 'native_interaction',
    threadTurnId: null, interactionId: 'other' }, action)).toBe(false)
  const privateAction = { ...action, singleChat: { conversationId: 'original-private', agentId: 'agent',
    agentDisplayName: 'Alice', agentRunId: 'run' } }
  expect(notificationFocusMatchesAction({ requestId: 2, kind: 'single_chat', threadTurnId: null,
    conversationId: 'original-private', agentRunId: 'run', interactionId: 'question' }, privateAction)).toBe(true)
  expect(notificationFocusMatchesAction({ requestId: 2, kind: 'single_chat', threadTurnId: null,
    conversationId: 'successor-private', agentRunId: 'run', interactionId: 'question' }, privateAction)).toBe(false)
})

it('uses the Core queue preview when the busy delivery is outside the open window', () => {
  const snapshot = {
    thread: { conversationShape: 'one_on_one', activationState: 'active', defaultLeadAgentId: 'lead' },
    members: [{ agentId: 'lead', displayName: 'Lead' }], agentRuns: [], oneOnOneSendWouldQueue: true
  } as unknown as ThreadSnapshot
  expect(deliveryPlans(snapshot, null, 'start')[0].route).toBe('queue')
  expect(deliveryPlans({ ...snapshot, oneOnOneSendWouldQueue: false }, null, 'start')[0].route).toBe('start')
  expect(deliveryPlans({ ...snapshot, oneOnOneSendWouldQueue: undefined }, null, 'start')[0].route).toBe('start')
})

it('uses the same recipients for delivery plans, optimistic messages and the next draft', () => {
  const active = { membershipStatus: 'active', profilePresence: 'present', leaveRequestedAt: null }
  const snapshot = {
    thread: { defaultLeadAgentId: 'lead' }, messages: [],
    members: [
      { ...active, agentId: 'lead', isDefaultLead: true },
      { ...active, agentId: 'a', displayName: 'A' },
      { ...active, agentId: 'away', leaveRequestedAt: '2026-10-17' },
      { ...active, agentId: 'left', membershipStatus: 'left' },
      { ...active, agentId: 'missing', profilePresence: 'missing' }
    ],
    agentRuns: ['a', 'lead'].map(agentId => ({ agentId, id: agentId, status: 'running', canSteer: true }))
  } as unknown as ThreadSnapshot
  const a = { kind: 'atom', atom: { type: 'member', agentId: 'a' } } as const
  const b = { kind: 'atom', atom: { type: 'member', agentId: 'lead', mentionOnly: true } } as const
  const sent: ThreadComposerDraftView = {
    ...emptyLocalThreadComposerDraft('thread'), content: { version: 2, segments: [a, b] }
  }
  expect(deliveryPlans(snapshot, sent, 'steer')).toMatchObject([{ agentId: 'a', route: 'steer', target: { agentRunId: 'a' } }])
  const optimistic = optimisticThreadMessage(snapshot, 'send', sent)
  expect(optimistic).toMatchObject({ addressMode: 'explicit', addressedAgentIds: ['a'] })
  const next = nextLocalThreadComposerDraftAfterSend({
    sent, members: snapshot.members, threadMessageId: 'msg', addressedAgentIds: optimistic.addressedAgentIds
  })
  expect(next.continuationIntent?.recipient.agentId).toBe('a')
  const toLead: ThreadComposerDraftView = {
    ...next, body: 'follow up', content: { version: 2, segments: [{ kind: 'text', text: 'follow up' }] },
    continuationIntent: { ...next.continuationIntent!, toLead: true }
  }
  expect(composerDraftNeedsContinuationRepair(toLead, [], true)).toBe(false)
  expect(deliveryPlans(snapshot, toLead, 'steer')).toMatchObject([{ agentId: 'lead', target: { agentRunId: 'lead' } }])
  expect(optimisticThreadMessage(snapshot, 'lead', materializeLocalContinuation(toLead, snapshot.members)))
    .toMatchObject({ addressMode: 'default', addressedAgentIds: ['lead'] })
  const back = { ...toLead, continuationIntent: next.continuationIntent }
  expect(deliveryPlans(snapshot, back, 'steer')).toMatchObject([{ agentId: 'a', target: { agentRunId: 'a' } }])
  expect(optimisticThreadMessage(snapshot, 'back', materializeLocalContinuation(back, snapshot.members)).addressedAgentIds).toEqual(['a'])
  const empty: ThreadComposerDraftView = { ...next, content: { version: 2, segments: [b] } }
  expect(materializeLocalContinuation(empty, snapshot.members)).toBe(empty)
  expect(deliveryPlans(snapshot, empty, 'steer')).toEqual([])
  const all: ThreadComposerDraftView = {
    ...empty, content: { version: 2, segments: [b, { kind: 'atom', atom: { type: 'all_members' } }] }
  }
  expect(deliveryPlans(snapshot, all, 'start').map(plan => plan.agentId)).toEqual(['lead', 'a'])
  expect(optimisticThreadMessage(snapshot, 'send', all)).toMatchObject({ addressMode: 'broadcast', addressedAgentIds: ['lead', 'a'] })
})

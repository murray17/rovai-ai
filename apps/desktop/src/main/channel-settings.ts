import { guestAction, guestCard, guestCardOwner, guestDisplayName } from './feishu-guest-card'
import { ChannelRosterQueries } from './channel-roster'
import { createHash, randomUUID } from 'node:crypto'
import { BotConnection, type BotConnectionStatus } from './bot-connection'
import { readFile } from 'node:fs/promises'
import {
  createLarkChannel,
  DefaultCache,
  LarkChannelError,
  normalize,
  type BotAddedEvent,
  type BotIdentity,
  type CardActionEvent,
  type LarkChannel,
  type NormalizedMessage,
  type RawMessageEvent
} from '@larksuiteoapi/node-sdk'
import type {
  AgentProfile,
  ChannelMemberBotView,
  ChannelQrAttemptView,
  ChannelSettingsSnapshot,
  CoreEvent,
  StoredCommandResult
} from '@contracts'
import type { CoreClient } from './core-client'
import {
  FEISHU_PROVIDER_PROFILE,
  presentProviderError,
  presentProviderMessage,
  type ChannelProviderProfile,
  type HostBoundChannelRequest,
  type OpenPlatformProviderKind,
  type ProviderChannelRequest
} from './channel-provider-profile'
import {
  feishuInboundResources, withFeishuInboundFiles, feishuAttachmentFailureCode,
  type PendingFeishuAttachments
} from './feishu-inbound-attachments'
import { canAdvanceFeishuLoginStage, feishuLoginFailureDetail } from '../shared/feishu-login-progress'
import type {
  ChannelCredentialStore,
  FeishuAppCredential,
  PublishedChannelCredential
} from './channel-credential-store'
import type {
  FeishuDeveloperIdentity,
  FeishuDeveloperSessionInspection,
  FeishuDeveloperSessionService,
  FeishuLoginStage
} from './feishu-developer-session'
import {
  UnavailableFeishuDeveloperSessionService,
  UnavailableFeishuMemberBotProvisioner,
  isUnknownRemoteProvisioningError,
  type FeishuMemberBotProvisioner,
  type MemberBotAvatarSource,
  type MemberBotProvisioningStep
} from './feishu-member-bot-provisioner'
import type { MemberBotAvatarSourceResolver } from './member-bot-avatar-source'
import { ProvisioningTimingRecorder } from './feishu-provisioning-timing'
import {
  memberBotAppDescription,
  memberBotWelcomeCopy
} from '../shared/channel-member-bot-copy'
import type { FeishuExecutionPreviewHost } from './feishu-execution-preview'
import { sendFeishuAgentOutput } from './feishu-agent-output-card'
import { feishuNativeAnswer, feishuNativeQuestionCard, nativeCardResultText,
  sendFeishuNativeQuestion, type NativeCardSource } from './native-interaction-cards'
import { feishuPageCardResponse, feishuPageFailure, withFeishuPageDeadline, type FeishuCardActionResponse } from './feishu-card-action'
import {
  feishuExecutionStateCard,
  type ExecutionConsoleSnapshot
} from '../shared/execution-presentation/feishu-card'
import type { ExecutionViewScope } from './execution-view-service'
import {
  AdaptiveChannelHostPump,
  trackedExecutionCoreEventWake
} from './channel-host-pump'

type CoreChannelSnapshot = {
  schemaVersion: 2
  account: {
    accountId: string
    userIdDigest: string
    tenantId: string
    userName: string
    email: string | null
    tenantName: string
    brand: 'feishu' | 'lark'
    status: 'connected' | 'disconnected' | 'session_expired'
    version: number
    connectedAt: string
    lastVerifiedAt: string
  } | null
  memberBots: Array<{
    agentId: string
    accountId: string
    brand: 'feishu' | 'lark'
    appId: string
    botDisplayName: string
    credentialRef: string
    status: 'published' | 'disabled'
    failureCode: string | null
    version: number
    ownerIdentityStatus: 'verified' | 'unverified'
  }>
  publicationIntents: Array<{
    publicationIntentId: string
    agentId: string
    accountId: string
    expectedUserIdDigest: string
    expectedTenantId: string
    requestedAppName: string
    provisioningMode: 'developer_session'
    state:
      | 'created'
      | 'session_verified'
      | 'app_created'
      | 'credentials_read'
      | 'bot_configured'
      | 'version_published'
      | 'connection_verified'
      | 'completed'
      | 'failed_recoverable'
      | 'failed_unknown_remote_state'
    remoteAppId: string | null
    credentialRef: string | null
    lastCompletedStep: string | null
    failureCode: string | null
    version: number
    createdAt: string
    updatedAt: string
  }>
  pendingBindingCount: number
  bindingIssueCount: number
  groupGuestsEnabled?: boolean
  transportConversations: Array<{
    channelConversationId: string
    bindingId: string | null
    provider: 'feishu'
    tenantKey: string
    chatId: string
    topicKey: string
    conversationKind: 'group' | 'topic'
    threadId: string | null
  }>
  pendingAggregates: Array<{
    aggregateId: string
    tenantKey: string
    chatId: string
    topicKey: string
    conversationKind: 'p2p' | 'group' | 'topic'
    acknowledgementAppId: string
  }>
}

type ClaimedChannelDelivery = {
  deliveryId: string
  requestId: string | null
  deliveryKind:
    | 'project_selection'
    | 'guest_request'
    | 'queue_ack'
    | 'execution_console_upsert'
    | 'execution_console_recall'
    | 'agent_output'
    | 'agent_attachment'
    | 'attention'
    | 'native_interaction'
  targetAppId: string
  credentialRef: string
  chatId: string
  topicKey: string
  conversationKind: 'p2p' | 'group' | 'topic'
  payload: Record<string, unknown>
  attemptCount: number
  updateMessageId?: string | null
  recipientOpenId?: string | null
}

type TopicRosterRefreshRequest = {
  provider: string
  tenantKey: string
  chatId: string
  requiredRosterGeneration: number
}

type CreateChannel = typeof createLarkChannel

type DesktopAttachmentTarget = {
  attachmentId: string
  displayName: string
  kind: 'file'
  mediaType: string
  path: string
  openRisk: 'normal' | 'confirm'
}

type ExecutionConsoleSource = ExecutionConsoleSnapshot & {
  threadId: string
  threadTurnId: string
  channelConversationId: string
  agentId: string
  runCreatedAt: string
  targetAppId: string
  externalMessageId: string | null
  state: 'opening' | 'active' | 'terminal_pending' | 'terminal_sealed'
}

export interface ChannelHostDependencies {
  core: Pick<CoreClient, 'request'>
  /** Feishu when omitted; the Lark instance injects its own profile. */
  profile?: ChannelProviderProfile
  credentialStore: ChannelCredentialStore
  developerSession?: FeishuDeveloperSessionService
  memberBotProvisioner?: FeishuMemberBotProvisioner
  memberBotAvatarSource?: MemberBotAvatarSourceResolver
  createChannel?: CreateChannel
  executionPreview?: FeishuExecutionPreviewHost
  executionView?: {
    createExecutionViewUrl(scope: ExecutionViewScope): Promise<string | null>
    revokeExecutionViewUrl(url: string | null): void
  }
  now?: () => number
  setTimeout?: typeof globalThis.setTimeout
  clearTimeout?: typeof globalThis.clearTimeout
}

type ManagedChannel = {
  connectionStatus: BotConnectionStatus
  connection?: BotConnection
  credentialDigest: string
  observationPending: boolean
  agentId: string
  appId: string
  credentialRef: string
  channel: LarkChannel
  unsubscribers: Array<() => void>
}

export function feishuMemberBotWelcomeCard(displayName: string): Record<string, unknown> {
  const copy = memberBotWelcomeCopy(displayName)
  return {
    config: { wide_screen_mode: true },
    header: {
      template: 'blue',
      title: { tag: 'plain_text', content: copy.title }
    },
    elements: [{ tag: 'div', text: { tag: 'lark_md', content: copy.body } }]
  }
}

type RawInboundEvent = {
  tenant_key?: string
  sender?: {
    tenant_key?: string
    sender_id?: { union_id?: string; user_id?: string; open_id?: string }
  }
  message?: {
    message_type?: string
    content?: string
    mentions?: Array<{
      key?: string
      name?: string
      id?: { open_id?: string; user_id?: string; union_id?: string }
    }>
  }
}

type RawCardActionEvent = {
  event_id?: string
  app_id?: string
  operator?: {
    open_id?: string
    user_id?: string
    union_id?: string
  }
}

type ExecutionCardPresentationState = {
  agentRunId: string
  targetAppId: string
  externalMessageId: string | null
  executionViewUrl: string | null
  recentOutputVisible: boolean
  latestSource: ExecutionConsoleSource
  lastCardDigest: string | null
}

const HOST_WORKER_ID = `desktop-${randomUUID()}`
const NON_OWNER_DM_HINT_THROTTLE_MS = 24 * 60 * 60_000
const unavailableMemberBotAvatarSource: MemberBotAvatarSourceResolver = {
  async resolve(avatarRef) {
    if (avatarRef === null) return undefined
    throw new Error('feishu_member_bot_avatar_unavailable')
  }
}
// Only possible for legacy Feishu rows: Lark rows are constrained to brand=lark.
const BRAND_MOVED_FAILURE = 'feishu_brand_moved_to_lark'

export class ChannelSettingsService {
  readonly #dependencies: ChannelHostDependencies | null
  readonly #profile: ChannelProviderProfile
  readonly #developerSession: FeishuDeveloperSessionService
  readonly #memberBotProvisioner: FeishuMemberBotProvisioner
  readonly #memberBotAvatarSource: MemberBotAvatarSourceResolver
  readonly #createChannel: CreateChannel
  readonly #now: () => number
  readonly #listeners = new Set<(snapshot: ChannelSettingsSnapshot) => void>()
  readonly #managedChannels = new Map<string, ManagedChannel>()
  readonly #publicationFailures = new Map<string, string>()
  readonly #connectionFailures = new Map<string, string>()
  #connectionGeneration = 0
  readonly #chatInfo = new Map<string, { name: string; mode: 'group' | 'topic'; readAt: number }>()
  readonly #chatInfoReads = new Map<string, Promise<{ name?: string; mode?: 'group' | 'topic' }>>()
  readonly #rosters = new ChannelRosterQueries(() => this.#now(), ms => this.#hostPump?.wakeAfter(ms))
  readonly #finalizing = new Map<string, Promise<boolean>>()
  readonly #dmHints = new Map<string, number>()
  readonly #executionCardStates = new Map<string, ExecutionCardPresentationState>()
  readonly #executionCardTails = new Map<string, Promise<unknown>>()
  readonly #hostPump: AdaptiveChannelHostPump | null
  #activeQrAttempt: ChannelQrAttemptView | null = null
  #activeQrAbort: AbortController | null = null
  #connectionCommit: {
    attemptId: string
    commandId: string
    command: object
    previousAccount: CoreChannelSnapshot['account']
    busy: boolean
    retryAfter: number
    applied: StoredCommandResult | null
  } | null = null
  #activeProvisioning: ChannelSettingsSnapshot['activeProvisioning'] = null
  #activeProvisioningAbort: AbortController | null = null
  #started = false
  #stopped = false
  #inboundDownloads = new Set<string>()
  #inboundAbort = new AbortController()
  #aggregateRecovery: Promise<boolean> | null = null
  #sessionStatus: 'valid' | 'invalid' | 'unavailable' | 'unknown' = 'unknown'
  #sessionCheckGeneration = 0

  constructor(dependencies?: ChannelHostDependencies) {
    this.#dependencies = dependencies ?? null
    this.#profile = dependencies?.profile ?? FEISHU_PROVIDER_PROFILE
    this.#developerSession = dependencies?.developerSession
      ?? new UnavailableFeishuDeveloperSessionService()
    this.#memberBotProvisioner = dependencies?.memberBotProvisioner
      ?? new UnavailableFeishuMemberBotProvisioner()
    this.#memberBotAvatarSource = dependencies?.memberBotAvatarSource
      ?? unavailableMemberBotAvatarSource
    this.#createChannel = dependencies?.createChannel ?? createLarkChannel
    this.#now = dependencies?.now ?? Date.now
    this.#hostPump = dependencies ? new AdaptiveChannelHostPump({
      run: () => this.#pumpOnce(),
      onError: (error) => {
        console.warn(`[rovai] ${this.#profile.logLabel} outbox pump failed: ${channelFailureCode(error)}`)
      },
      classifyCoreEvent: (event) => trackedExecutionCoreEventWake(event, (agentRunId) => {
        const state = this.#executionCardStates.get(agentRunId)
        return Boolean(state
          && ['opening', 'active', 'terminal_pending'].includes(state.latestSource.state))
      }),
      now: this.#now,
      setTimeout: dependencies.setTimeout,
      clearTimeout: dependencies.clearTimeout
    }) : null
  }

  async start(): Promise<void> {
    return this.#translated(() => this.#start())
  }

  async #start(): Promise<void> {
    if (!this.#dependencies || this.#started) return
    this.#started = true
    this.#stopped = false
    const generation = ++this.#connectionGeneration
    const current = (): boolean => !this.#stopped && generation === this.#connectionGeneration
    this.#inboundAbort = new AbortController()
    ++this.#sessionCheckGeneration
    try {
      const publishedCredentials = await this.#dependencies.credentialStore.listPublished()
      if (!current()) return
      const credentialsByRef = new Map(publishedCredentials
        .filter((item): item is PublishedChannelCredential & {
          credential: FeishuAppCredential
        } => item.provider === this.#profile.kind)
        .map((item) => [item.credentialRef, item.credential] as const))
      let snapshot = await this.#coreSnapshot()
      if (!current()) return
      await this.#recoverPublicationIntents(snapshot)
      if (!current()) return
      snapshot = await this.#coreSnapshot()
      if (!current()) return
      if (snapshot.account?.status === 'connected' && snapshot.account.brand !== this.#profile.kind) {
        await this.#expireAccount(snapshot.account)
        if (!current()) return
        snapshot = await this.#coreSnapshot()
        if (!current()) return
      }
      for (const bot of snapshot.memberBots.filter((candidate) => candidate.status === 'published')) {
        if (!current()) return
        if (bot.brand !== this.#profile.kind) {
          this.#connectionFailures.set(bot.agentId, BRAND_MOVED_FAILURE)
          continue
        }
        try {
          this.#startPublishedBot(bot, credentialsByRef.get(bot.credentialRef) ?? null)
        } catch (error) {
          this.#connectionFailures.set(bot.agentId, channelFailureCode(error))
        }
      }
      await this.#emit()
      if (!current()) return
      this.#hostPump?.start()
    } catch (error) {
      if (!current()) return
      await this.stop()
      this.#started = false
      throw error
    }
  }

  async stop(): Promise<void> {
    this.#started = false
    this.#stopped = true
    this.#connectionFailures.clear()
    ++this.#connectionGeneration
    this.#aggregateRecovery = null
    this.#inboundAbort.abort()
    this.#sessionCheckGeneration += 1
    this.#sessionStatus = 'unknown'
    this.#activeQrAbort?.abort()
    this.#activeQrAbort = null
    this.#activeProvisioningAbort?.abort()
    this.#activeProvisioningAbort = null
    this.#activeProvisioning = null
    this.#hostPump?.stop()
    const channels = [...this.#managedChannels.values()]
    this.#managedChannels.clear()
    this.#rosters.clear()
    this.#finalizing.clear()
    this.#chatInfo.clear()
    this.#chatInfoReads.clear()
    for (const state of this.#executionCardStates.values()) {
      this.#dependencies?.executionView?.revokeExecutionViewUrl(state.executionViewUrl)
    }
    this.#executionCardStates.clear()
    this.#executionCardTails.clear()
    await Promise.allSettled(channels.map((managed) => this.#disconnectManaged(managed)))
  }

  async get(): Promise<ChannelSettingsSnapshot> {
    if (!this.#dependencies) return unavailableSnapshot(this.#profile)
    const commit = this.#connectionCommit
    if (commit && !commit.busy && this.#now() >= commit.retryAfter) {
      await this.#resolveConnectionCommit()
    }
    return this.#publicSnapshot(await this.#coreSnapshot())
  }

  onChanged(listener: (snapshot: ChannelSettingsSnapshot) => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  handleCoreEvent(event: CoreEvent): void {
    this.#hostPump?.handleCoreEvent(event)
  }

  async connect(): Promise<ChannelSettingsSnapshot> {
    return this.#translated(() => this.#connect())
  }

  async #connect(): Promise<ChannelSettingsSnapshot> {
    this.#requireHost()
    if (this.#activeQrAttempt) throw new Error('已有一个飞书二维码流程正在进行。')
    this.#sessionCheckGeneration += 1
    this.#sessionStatus = 'unknown'
    this.#activeProvisioningAbort?.abort()
    const attemptId = randomUUID()
    const abort = new AbortController()
    this.#activeQrAbort = abort
    this.#activeQrAttempt = {
      attemptId, purpose: 'account_login', agentId: null, stage: 'loading_local_session',
      qrDataUrl: null, expiresAt: null, detail: '正在读取 Rovai 本地渠道数据…'
    }
    void this.#emit()
    try {
      const previous = (await this.#coreSnapshot()).account
      if (abort.signal.aborted || this.#activeQrAttempt?.attemptId !== attemptId) {
        throw new Error('feishu_login_cancelled')
      }
      const identity = await this.#developerSession.beginLogin({
        forceFresh: true,
        signal: abort.signal,
        onQrReady: ({ payload, expiresAt, waitUntil }) => {
          if (abort.signal.aborted || this.#activeQrAttempt?.attemptId !== attemptId
            || !['loading_local_session', 'preparing', 'awaiting_scan'].includes(this.#activeQrAttempt.stage)) return
          this.#activeQrAttempt = { ...this.#activeQrAttempt, qrDataUrl: payload, expiresAt, waitUntil }
          void this.#emit()
        },
        onStatus: (stage) => {
          // Local commit/activation, not a remote login callback, owns these stages.
          if (!['saving_local_session', 'connected', 'expired', 'failed', 'cancelled'].includes(stage)) {
            this.#updateLoginAttempt(attemptId, stage)
          }
        }
      })
      if (abort.signal.aborted || this.#activeQrAttempt?.attemptId !== attemptId) {
        throw new Error('feishu_login_cancelled')
      }
      const pending = pendingFeishuConnection(this.#developerSession)
      this.#connectionCommit = {
        attemptId, commandId: randomUUID(), busy: false, retryAfter: Number.POSITIVE_INFINITY, applied: null,
        previousAccount: previous,
        command: {
          expectedPreviousAccountVersion: previous?.status === 'connected' ? previous.version : null,
          account: feishuConnectionAccount(this.#profile.kind, identity), developerSession: pending
        }
      }
      this.#activeQrAbort = null
      this.#updateLoginAttempt(attemptId, 'saving_local_session')
      await this.#resolveConnectionCommit()
    } catch (error) {
      // An old cancellation/failure cannot discard a newer pending replacement or its Dialog.
      if (this.#activeQrAttempt?.attemptId !== attemptId) return this.#emit()
      if (this.#connectionCommit) return this.#emit()
      await this.#developerSession.discardPendingLogin?.().catch(() => undefined)
      if (this.#activeQrAttempt?.attemptId !== attemptId) return this.#emit()
      if (channelFailureCode(error) === 'feishu_login_cancelled') {
        this.#finishQr()
        return this.#emit()
      }
      this.#failQr(error)
      if (['expired', 'awaiting_refresh'].includes(this.#activeQrAttempt.stage)) return this.#emit()
      throw error
    }
    return this.#emit()
  }

  async #resolveConnectionCommit(): Promise<void> {
    const commit = this.#connectionCommit
    if (!commit || commit.busy) return
    const sessionCheckGeneration = this.#sessionCheckGeneration
    commit.busy = true
    if (this.#activeQrAttempt?.attemptId === commit.attemptId) {
      this.#activeQrAttempt = { ...this.#activeQrAttempt, commitUncertain: false,
        detail: commit.retryAfter === Number.POSITIVE_INFINITY ? '正在保存连接' : '正在核对连接保存结果' }
      void this.#emit()
    }
    try {
      // Replaying the exact command ID recovers a lost acknowledgement without a second switch.
      if (!commit.applied) {
        let result: StoredCommandResult | undefined
        for (let retry = 0; retry < 2; retry += 1) {
          try {
            result = await this.#commandWithId(this.#method('account.commitConnection'),
              commit.commandId, commit.command, false)
            break
          } catch { /* The transaction may already have committed. */ }
        }
        if (result?.status === 'rejected') {
          this.#connectionCommit = null
          await this.#developerSession.discardPendingLogin?.().catch(() => undefined)
          this.#failQr(new Error('feishu_local_save_failed'))
          return
        }
        if (!result || result.status !== 'applied') throw new Error('feishu_local_save_outcome_unknown')
        // A truncated receipt is still uncertain: re-read it by command ID on recovery.
        sessionRevisionFrom(result)
        commit.applied = result
      }
      await activatePendingFeishuLogin(this.#developerSession, sessionRevisionFrom(commit.applied))
      if (!this.#stopped && sessionCheckGeneration === this.#sessionCheckGeneration) {
        this.#sessionStatus = 'valid'
      }
      this.#updateLoginAttempt(commit.attemptId, 'connected')
      this.#connectionCommit = null
      if (this.#activeQrAttempt?.attemptId === commit.attemptId) this.#finishQr()
    } catch {
      commit.retryAfter = this.#now() + 2_000
      if (this.#activeQrAttempt?.attemptId === commit.attemptId) {
        this.#activeQrAttempt = { ...this.#activeQrAttempt,
          commitUncertain: true,
          detail: '暂时无法确认连接是否保存完成，请点击“核对保存结果”继续。' }
      }
    } finally {
      commit.busy = false
    }
  }

  async disconnect(): Promise<ChannelSettingsSnapshot> {
    return this.#translated(() => this.#disconnect())
  }

  async #disconnect(): Promise<ChannelSettingsSnapshot> {
    this.#requireHost()
    if (this.#connectionCommit) return this.#emit()
    this.#sessionCheckGeneration += 1
    this.#sessionStatus = 'unknown'
    const snapshot = await this.#coreSnapshot()
    this.#activeProvisioningAbort?.abort()
    this.#activeProvisioningAbort = null
    await this.#developerSession.disconnect()
    if (snapshot.account?.status === 'connected') {
      await this.#command(this.#method('account.disconnect'), {
        accountId: snapshot.account.accountId,
        expectedVersion: snapshot.account.version
      })
    }
    this.#activeQrAbort?.abort()
    this.#finishQr()
    return this.#emit()
  }

  async publishMemberBot(agentId: string): Promise<ChannelSettingsSnapshot> {
    return this.#translated(() => this.#publishMemberBot(agentId))
  }

  async #publishMemberBot(agentId: string): Promise<ChannelSettingsSnapshot> {
    return this.#publishNewMemberBot(agentId, 'publish')
  }

  async retryMemberBot(agentId: string): Promise<ChannelSettingsSnapshot> {
    return this.#translated(() => this.#retryMemberBot(agentId))
  }

  async #retryMemberBot(agentId: string): Promise<ChannelSettingsSnapshot> {
    this.#requireHost()
    const snapshot = await this.#coreSnapshot()
    const bot = snapshot.memberBots.find((candidate) => candidate.agentId === agentId) ?? null
    const intent = latestPublicationIntent(snapshot, agentId)
    const credentialRef = bot?.credentialRef ?? memberCredentialRef(this.#profile.kind, agentId)
    const credential = await this.#dependencies!.credentialStore.read(credentialRef)
    const recovering = bot ? this.#managedChannels.get(bot.appId) : undefined
    const connectionOnlyIntent = intent?.state === 'completed' || intent?.state === 'version_published'
      || intent?.state === 'connection_verified' || (intent?.state === 'failed_recoverable'
        && ['version_published', 'connection_verified'].includes(intent.lastCompletedStep ?? ''))
    if (recovering?.connection && !recovering.connection.terminal && connectionOnlyIntent) {
      if (recovering.channel.getConnectionStatus?.()?.state !== 'reconnecting') {
        try { await recovering.connection.connect() }
        catch (error) { if (recovering.connection.terminal) throw error }
      }
      return this.#emit()
    }
    const canResumeInitialConnection = !bot
      && credential !== null
      && intent?.state === 'failed_recoverable'
      && intent.lastCompletedStep === 'version_published'
      && intent.remoteAppId === credential.appId
      && intent.credentialRef === credentialRef
    if (canResumeInitialConnection) {
      return this.#publishNewMemberBot(agentId, 'retry')
    }
    if (
      (!bot && !canResumeInitialConnection)
      || bot?.status === 'disabled'
      || !credential
      || intent?.state === 'failed_unknown_remote_state'
    ) {
      return this.#publishNewMemberBot(agentId, 'retry')
    }
    if (bot && credential.appId !== bot.appId) {
      throw new Error('本机凭据与该队员冻结的飞书应用不一致；为避免换绑，已停止重试。')
    }
    if (bot?.ownerIdentityStatus === 'unverified') {
      return this.#publishNewMemberBot(agentId, 'retry')
    }
    if (
      bot?.status === 'published'
      && intent?.state === 'completed'
      && this.#memberBotProvisioner.reconcile
      && snapshot.account?.status === 'connected'
    ) {
      const generation = this.#sessionCheckGeneration
      const inspection = await this.#inspectDeveloperSession()
      if (generation !== this.#sessionCheckGeneration) throw new Error('飞书账号已变化，请重新操作。')
      if (
        inspection.status === 'valid'
        && accountIdForIdentity(inspection.identity) === snapshot.account.accountId
        && userIdDigest(this.#profile.kind, inspection.identity.userId) === snapshot.account.userIdDigest
        && inspection.identity.tenantId === snapshot.account.tenantId
      ) return this.#publishNewMemberBot(agentId, 'retry', inspection)
    }
    const bindingAccountId = bot?.accountId ?? intent?.accountId
    if (!bindingAccountId) throw new Error('该队员缺少可恢复的飞书账号绑定。')
    const agent = await this.#dependencies!.core.request<AgentProfile>('members.get', { agentId })
    await this.#connectPublishedCredential(agent, credentialRef, credential)
    this.#publicationFailures.delete(agentId)
    if (this.#activeProvisioning?.agentId === agentId) {
      this.#activeProvisioning = {
        ...this.#activeProvisioning,
        stage: 'completed',
        detail: 'Bot 已发布并建立长连接。',
        remoteAppId: credential.appId,
        failureCode: null
      }
    }
    return this.#emit()
  }

  async cancelQrAttempt(attemptId: string): Promise<ChannelSettingsSnapshot> {
    return this.#translated(() => this.#cancelQrAttempt(attemptId))
  }

  async #cancelQrAttempt(attemptId: string): Promise<ChannelSettingsSnapshot> {
    if (this.#activeQrAttempt?.attemptId === attemptId && !this.#connectionCommit) {
      this.#activeQrAbort?.abort()
      this.#finishQr()
    }
    return this.#emit()
  }

  async refreshLoginQr(attemptId: string): Promise<boolean> {
    return this.#translated(() => this.#refreshLoginQr(attemptId))
  }

  async #refreshLoginQr(attemptId: string): Promise<boolean> {
    if (this.#activeQrAttempt?.attemptId !== attemptId) return false
    if (this.#connectionCommit) {
      await this.#resolveConnectionCommit()
      await this.#emit()
    } else if (['expired', 'awaiting_refresh'].includes(this.#activeQrAttempt.stage)) {
      this.#activeQrAbort?.abort()
      this.#finishQr()
      await this.#connect()
    }
    return true
  }

  async #publishNewMemberBot(
    agentId: string,
    operation: 'publish' | 'retry',
    verified?: FeishuDeveloperSessionInspection
  ): Promise<ChannelSettingsSnapshot> {
    this.#requireHost()
    if (this.#activeProvisioningAbort && this.#activeProvisioning && !['completed', 'failed', 'unknown_remote_state'].includes(
      this.#activeProvisioning.stage
    )) throw new Error('已有一名队员正在发布。')
    if (this.#activeQrAttempt) throw new Error('已有一个飞书二维码流程正在进行。')
    const snapshot = await this.#coreSnapshot()
    const account = snapshot.account?.status === 'connected' ? snapshot.account : null
    if (!account) throw new Error('飞书登录已过期，请先重新连接账号。')
    const existingBot = snapshot.memberBots.find((bot) => bot.agentId === agentId) ?? null
    const previousIntent = latestPublicationIntent(snapshot, agentId)
    if (existingBot?.status === 'published' && operation === 'publish') {
      throw new Error('该队员已经绑定并发布为飞书 Bot，不会创建第二个应用。')
    }
    if (existingBot) {
      if (
        !previousIntent
        || previousIntent.remoteAppId !== existingBot.appId
        || previousIntent.accountId !== existingBot.accountId
        || (previousIntent.credentialRef !== null
          && previousIntent.credentialRef !== existingBot.credentialRef)
      ) {
        throw new Error('该队员的飞书应用状态不一致；为避免换绑，已停止操作。')
      }
      if (account.accountId !== existingBot.accountId) {
        throw new Error('请先连接最初发布该队员应用的飞书账号。')
      }
      if (!['completed', 'failed_recoverable', 'failed_unknown_remote_state'].includes(
        previousIntent.state
      )) {
        throw new Error('该队员已有未完成的同应用发布记录。')
      }
    } else if (previousIntent?.state === 'completed') {
      throw new Error('该队员已有已完成的发布状态，但本地 Bot 绑定缺失；不会创建第二个应用。')
    }
    if (!existingBot && previousIntent?.state === 'failed_unknown_remote_state') {
      if (!previousIntent.remoteAppId) {
        throw new Error('上次创建结果无法确认。为避免重复创建应用，请先在飞书开放平台核对。')
      }
    }
    if (
      previousIntent
      && !['completed', 'failed_recoverable', 'failed_unknown_remote_state'].includes(
        previousIntent.state
      )
    ) {
      throw new Error('该队员已有未完成的发布记录。')
    }
    const generation = this.#sessionCheckGeneration
    const inspection = verified ?? await this.#inspectDeveloperSession()
    if (generation !== this.#sessionCheckGeneration) throw new Error('飞书账号已变化，请重新操作。')
    if (inspection.status === 'unavailable') {
      throw new Error('暂时无法检查飞书登录状态，请稍后重试。已有登录会话已保留。')
    }
    if (
      inspection.status === 'invalid'
      || accountIdForIdentity(inspection.identity) !== account.accountId
      || userIdDigest(this.#profile.kind, inspection.identity.userId) !== account.userIdDigest
      || inspection.identity.tenantId !== account.tenantId
    ) {
      await this.#expireAccount(account).catch(() => undefined)
      throw new Error('飞书登录已过期或账号已变化，请先重新连接账号。')
    }
    const { identity } = inspection
    await this.#upsertAccount(identity)
    const agent = await this.#dependencies!.core.request<AgentProfile>('members.get', { agentId })
    if (!agent || agent.presence !== 'present') throw new Error('该队员当前不可发布。')
    const appDescription = memberBotAppDescription(this.#profile.kind, agent.teamRole)
    const resuming = Boolean(existingBot || (previousIntent?.remoteAppId
      && ['failed_recoverable', 'failed_unknown_remote_state'].includes(previousIntent.state)))
    const publicationIntentId = resuming && previousIntent
      ? previousIntent.publicationIntentId : `rvfpi_${randomUUID().replaceAll('-', '')}`
    const avatarSource = await this.#memberBotAvatarSource.resolve(agent.avatarRef, { publicationIntentId })
    if (resuming) {
      if (!previousIntent) throw new Error('该队员缺少可恢复的飞书发布状态。')
      return this.#reconcileFrozenMemberBot(
        account,
        identity,
        agent,
        previousIntent,
        appDescription,
        avatarSource
      )
    }

    const timing = new ProvisioningTimingRecorder({
      publicationIntentId,
      agentId,
      recovering: false
    })
    await this.#command(this.#method('publicationIntent.create'), {
      publicationIntentId,
      accountId: account.accountId,
      agentId,
      expectedUserIdDigest: account.userIdDigest,
      expectedTenantId: account.tenantId,
      requestedAppName: agent.displayName,
      provisioningMode: 'developer_session'
    })
    let intentVersion = 1
    let lastCompletedStep: string | null = null
    const advanceIntent = async (
      payload: {
        state: CoreChannelSnapshot['publicationIntents'][number]['state']
        remoteAppId: string | null
        credentialRef: string | null
        lastCompletedStep: string | null
        failureCode: string | null
      }
    ): Promise<void> => {
      await this.#advancePublicationIntent(publicationIntentId, intentVersion, payload)
      intentVersion += 1
      lastCompletedStep = payload.lastCompletedStep
    }
    let remoteAppId: string | null = null
    let credentialWritten = false
    const credentialRef = memberCredentialRef(this.#profile.kind, agentId)
    const abort = new AbortController()
    this.#activeProvisioningAbort = abort
    this.#activeProvisioning = {
      publicationIntentId,
      agentId,
      stage: 'verifying_session',
      detail: '正在确认当前开发者会话、账号和租户与发布目标一致。',
      remoteAppId: null,
      failureCode: null
    }
    await this.#emit()
    try {
      await advanceIntent({
        state: 'session_verified',
        remoteAppId: null,
        credentialRef: null,
        lastCompletedStep: 'session_verified',
        failureCode: null
      })
      const provisioned = await this.#memberBotProvisioner.create({
        publicationIntentId,
        agentId,
        appName: agent.displayName,
        appDescription,
        avatarSource,
        expectedDeveloperIdentity: {
          userId: identity.userId,
          tenantId: identity.tenantId
        },
        timing,
        signal: abort.signal,
        onRemoteAppCreated: async ({ appId }) => {
          remoteAppId = appId
          await advanceIntent({
            state: 'app_created',
            remoteAppId: appId,
            credentialRef: null,
            lastCompletedStep: 'app_created',
            failureCode: null
          })
        },
        onProgress: (step, appId) => {
          if (appId) remoteAppId = appId
          this.#handleProvisioningProgress(step, appId, false)
        }
      })
      remoteAppId = provisioned.appId
      const botDisplayName = provisioned.botDisplayName
      const credential: FeishuAppCredential = {
        appId: provisioned.appId,
        appSecret: provisioned.appSecret
      }
      await this.#command(this.#method('publicationIntent.storeCredential'), {
        provider: this.#profile.kind,
        publicationIntentId,
        expectedIntentVersion: intentVersion,
        credentialRef,
        remoteAppId,
        credential: { appSecret: credential.appSecret }
      })
      credentialWritten = true
      intentVersion += 1
      lastCompletedStep = 'credentials_read'
      await advanceIntent({
        state: 'bot_configured',
        remoteAppId,
        credentialRef,
        lastCompletedStep: 'bot_configured',
        failureCode: null
      })
      await advanceIntent({
        state: 'version_published',
        remoteAppId,
        credentialRef,
        lastCompletedStep: 'version_published',
        failureCode: null
      })
      this.#setProvisioningProgress(
        'connecting_bot',
        '在线配置已确认，正在使用该队员的独立凭据建立消息长连接。',
        remoteAppId
      )
      await this.#publishCredential(
        account.accountId,
        { ...agent, displayName: botDisplayName },
        credentialRef,
        credential,
        provisioned.ownerOpenId,
        timing
      )
      this.#publicationFailures.delete(agentId)
      this.#activeProvisioning = {
        publicationIntentId,
        agentId,
        stage: 'completed',
        detail: 'Bot 已发布并建立长连接。',
        remoteAppId,
        failureCode: null
      }
      await this.#sendMemberBotWelcome(
        remoteAppId,
        publicationIntentId,
        provisioned.ownerOpenId,
        agent.displayName
      ).catch((error) => {
        console.warn(`[rovai] ${this.#profile.logLabel} member Bot welcome failed: ${channelFailureCode(error)}`)
      })
      timing.recordTotal('ok')
      this.#finishQr()
      return this.#emit()
    } catch (error) {
      if (this.#stopped || abort.signal.aborted) throw error
      timing.recordTotal('failed', error)
      const failureCode = channelFailureCode(error)
      const unknownRemoteState = isUnknownRemoteProvisioningError(error)
      let failureStatePersisted = false
      try {
        await this.#advancePublicationIntent(publicationIntentId, intentVersion, {
          state: unknownRemoteState ? 'failed_unknown_remote_state' : 'failed_recoverable',
          remoteAppId,
          credentialRef: credentialWritten ? credentialRef : null,
          lastCompletedStep,
          failureCode
        })
        failureStatePersisted = true
      } catch {
        // Keep the original failure. An in-memory App ID is not a recovery identity.
      }
      if (unknownRemoteState && !failureStatePersisted) remoteAppId = null
      const connection = remoteAppId && lastCompletedStep === 'version_published'
        ? this.#managedChannels.get(remoteAppId)?.connection : undefined
      const recoveringConnection = connection && !connection.terminal
      if (!connection) this.#publicationFailures.set(agentId, failureCode)
      this.#activeProvisioning = {
        publicationIntentId,
        agentId,
        stage: recoveringConnection ? 'connecting_bot' : unknownRemoteState ? 'unknown_remote_state' : 'failed',
        detail: recoveringConnection ? connection.status === 'online'
          ? 'Bot 已发布，连接已建立，正在保存结果。' : 'Bot 已发布，正在重连。' : unknownRemoteState
          ? '无法确认本次创建请求是否已在飞书落地。为避免重复应用，Rovai 不会自动再次创建。'
          : recoverableProvisioningDetail(failureCode, remoteAppId !== null),
        remoteAppId,
        failureCode: recoveringConnection ? null : failureCode
      }
      const result = await this.#emit()
      if (recoveringConnection) return result
      throw error
    } finally {
      if (this.#activeProvisioningAbort === abort) this.#activeProvisioningAbort = null
    }
  }

  async #reconcileFrozenMemberBot(
    account: NonNullable<CoreChannelSnapshot['account']>,
    identity: FeishuDeveloperIdentity,
    agent: AgentProfile,
    intent: CoreChannelSnapshot['publicationIntents'][number],
    appDescription: string,
    avatarSource: MemberBotAvatarSource | undefined
  ): Promise<ChannelSettingsSnapshot> {
    const remoteAppId = intent.remoteAppId
    if (!remoteAppId || !this.#memberBotProvisioner.reconcile) {
      throw new Error('当前版本无法核对已创建的飞书应用；为避免重复创建应用，不会自动重试。')
    }
    const credentialRef = intent.credentialRef ?? memberCredentialRef(this.#profile.kind, agent.agentId)
    const timing = new ProvisioningTimingRecorder({
      publicationIntentId: intent.publicationIntentId,
      agentId: agent.agentId,
      appId: remoteAppId,
      recovering: true
    })
    const abort = new AbortController()
    this.#activeProvisioningAbort = abort
    this.#activeProvisioning = {
      publicationIntentId: intent.publicationIntentId,
      agentId: agent.agentId,
      stage: 'verifying_session',
      detail: '正在确认当前开发者会话仍有权管理已绑定应用。',
      remoteAppId,
      failureCode: null
    }
    await this.#emit()

    let intentVersion = intent.version
    let credentialWritten = false
    let lastCompletedStep = intent.lastCompletedStep
    const advanceIntent = async (
      payload: {
        state: CoreChannelSnapshot['publicationIntents'][number]['state']
        remoteAppId: string
        credentialRef: string | null
        lastCompletedStep: string | null
        failureCode: string | null
      }
    ): Promise<void> => {
      await this.#advancePublicationIntent(intent.publicationIntentId, intentVersion, payload)
      intentVersion += 1
      lastCompletedStep = payload.lastCompletedStep
    }

    try {
      const reopeningCompletedBinding = intent.state === 'completed'
      if (reopeningCompletedBinding) {
        await advanceIntent({
          state: 'session_verified',
          remoteAppId,
          credentialRef,
          lastCompletedStep: 'session_verified',
          failureCode: null
        })
      }
      const provisioned = await this.#memberBotProvisioner.reconcile({
        publicationIntentId: intent.publicationIntentId,
        agentId: agent.agentId,
        remoteAppId,
        appName: agent.displayName,
        appDescription,
        avatarSource,
        expectedDeveloperIdentity: {
          userId: identity.userId,
          tenantId: identity.tenantId
        },
        timing,
        signal: abort.signal,
        onProgress: (step, appId) => this.#handleProvisioningProgress(step, appId, true)
      })
      if (provisioned.appId !== remoteAppId || !provisioned.publishedVersionId) {
        throw new Error('feishu_console_reconciliation_identity_mismatch')
      }
      if (reopeningCompletedBinding) {
        await advanceIntent({
          state: 'app_created',
          remoteAppId,
          credentialRef,
          lastCompletedStep: 'app_created',
          failureCode: null
        })
      }
      const credential = {
        appId: remoteAppId,
        appSecret: provisioned.appSecret
      }
      await this.#command(this.#method('publicationIntent.storeCredential'), {
        provider: this.#profile.kind,
        publicationIntentId: intent.publicationIntentId,
        expectedIntentVersion: intentVersion,
        credentialRef,
        remoteAppId,
        credential: { appSecret: credential.appSecret }
      })
      credentialWritten = true
      intentVersion += 1
      lastCompletedStep = 'credentials_read'
      await advanceIntent({
        state: 'bot_configured',
        remoteAppId,
        credentialRef,
        lastCompletedStep: 'bot_configured',
        failureCode: null
      })
      await advanceIntent({
        state: 'version_published',
        remoteAppId,
        credentialRef,
        lastCompletedStep: 'version_published',
        failureCode: null
      })
      this.#setProvisioningProgress(
        'connecting_bot',
        '在线配置已确认，正在使用该队员的独立凭据建立消息长连接。',
        remoteAppId
      )
      await this.#publishCredential(
        account.accountId,
        { ...agent, displayName: provisioned.botDisplayName },
        credentialRef,
        credential,
        provisioned.ownerOpenId,
        timing
      )
      this.#publicationFailures.delete(agent.agentId)
      this.#activeProvisioning = {
        publicationIntentId: intent.publicationIntentId,
        agentId: agent.agentId,
        stage: 'completed',
        detail: 'Bot 已发布并建立长连接。',
        remoteAppId,
        failureCode: null
      }
      if (!reopeningCompletedBinding) {
        await this.#sendMemberBotWelcome(
          remoteAppId,
          intent.publicationIntentId,
          provisioned.ownerOpenId,
          agent.displayName
        ).catch((error) => {
          console.warn(`[rovai] ${this.#profile.logLabel} member Bot welcome failed: ${channelFailureCode(error)}`)
        })
      }
      timing.recordTotal('ok')
      return this.#emit()
    } catch (error) {
      if (this.#stopped || abort.signal.aborted) throw error
      timing.recordTotal('failed', error)
      const failureCode = channelFailureCode(error)
      await this.#advancePublicationIntent(intent.publicationIntentId, intentVersion, {
        state: 'failed_recoverable',
        remoteAppId,
        credentialRef: credentialWritten ? credentialRef : intent.credentialRef,
        lastCompletedStep,
        failureCode
      }).catch(() => undefined)
      const connection = remoteAppId && lastCompletedStep === 'version_published'
        ? this.#managedChannels.get(remoteAppId)?.connection : undefined
      const recoveringConnection = connection && !connection.terminal
      if (!connection) this.#publicationFailures.set(agent.agentId, failureCode)
      this.#activeProvisioning = {
        publicationIntentId: intent.publicationIntentId,
        agentId: agent.agentId,
        stage: recoveringConnection ? 'connecting_bot' : 'failed',
        detail: recoveringConnection ? connection.status === 'online'
          ? 'Bot 已发布，连接已建立，正在保存结果。' : 'Bot 已发布，正在重连。' : recoverableProvisioningDetail(failureCode, true),
        remoteAppId,
        failureCode: recoveringConnection ? null : failureCode
      }
      const result = await this.#emit()
      if (recoveringConnection) return result
      throw error
    } finally {
      if (this.#activeProvisioningAbort === abort) this.#activeProvisioningAbort = null
    }
  }

  async #upsertAccount(identity: FeishuDeveloperIdentity): Promise<void> {
    await this.#command(this.#method('account.upsert'), feishuConnectionAccount(this.#profile.kind, identity))
  }

  async #inspectDeveloperSession(): Promise<FeishuDeveloperSessionInspection> {
    const generation = this.#sessionCheckGeneration
    const inspection = await this.#developerSession.inspect().catch(() => ({ status: 'unavailable' as const }))
    if (generation === this.#sessionCheckGeneration) this.#sessionStatus = inspection.status
    return inspection
  }

  async #expireAccount(account: NonNullable<CoreChannelSnapshot['account']>): Promise<void> {
    this.#sessionStatus = 'invalid'
    if (account.status !== 'connected') return
    await this.#command(this.#method('account.expire'), {
      accountId: account.accountId,
      expectedVersion: account.version
    })
  }

  async #advancePublicationIntent(
    publicationIntentId: string,
    expectedVersion: number,
    input: {
      state: CoreChannelSnapshot['publicationIntents'][number]['state']
      remoteAppId: string | null
      credentialRef: string | null
      lastCompletedStep: string | null
      failureCode: string | null
    }
  ): Promise<void> {
    await this.#command(this.#method('publicationIntent.advance'), {
      publicationIntentId,
      expectedVersion,
      ...input
    })
  }

  #setProvisioningProgress(
    stage: NonNullable<ChannelSettingsSnapshot['activeProvisioning']>['stage'],
    detail: string,
    remoteAppId: string | null = this.#activeProvisioning?.remoteAppId ?? null
  ): void {
    if (!this.#activeProvisioning) return
    this.#activeProvisioning = {
      ...this.#activeProvisioning,
      stage,
      detail,
      remoteAppId
    }
    void this.#emit()
  }

  #handleProvisioningProgress(
    step: MemberBotProvisioningStep,
    remoteAppId: string | undefined,
    recoveringFrozenApp: boolean
  ): void {
    const progress: Record<MemberBotProvisioningStep, {
      stage: NonNullable<ChannelSettingsSnapshot['activeProvisioning']>['stage']
      detail: string
    }> = {
      session_verified: {
        stage: 'creating_app',
        detail: recoveringFrozenApp
          ? '正在读取已冻结 App 的当前远端状态，不会创建第二个应用。'
          : '正在创建并冻结这名队员唯一的飞书应用身份。'
      },
      app_created: {
        stage: 'activating_app',
        detail: recoveringFrozenApp
          ? '正在确认 Bot 与已发布版本处于可继续配置状态。'
          : '正在启用 Bot 并完成首次应用发布。'
      },
      activation_started: {
        stage: 'activating_app',
        detail: recoveringFrozenApp
          ? '正在确认 Bot 与已发布版本处于可继续配置状态。'
          : '正在启用 Bot 并完成首次应用发布。'
      },
      activation_published: {
        stage: 'configuring_permissions',
        detail: '正在读取当前配置并提交所需权限、事件与回调变更。'
      },
      configuration_started: {
        stage: 'configuring_permissions',
        detail: '正在读取当前配置并提交所需权限、事件与回调变更。'
      },
      configuration_waiting: {
        stage: 'waiting_configuration',
        detail: '飞书正在同步权限、事件与长连接设置；这个过程可能需要几十秒。'
      },
      configuration_verified: {
        stage: 'publishing_version',
        detail: '配置已生效，正在发布包含最新 Bot 配置的应用版本。'
      },
      version_published: {
        stage: 'verifying_configuration',
        detail: '正在确认 Bot、发布版本及应用资料均已生效。'
      },
      online_verified: {
        stage: 'connecting_bot',
        detail: '在线配置已确认，正在使用该队员的独立凭据建立消息长连接。'
      }
    }
    const next = progress[step]
    this.#setProvisioningProgress(
      next.stage,
      next.detail,
      remoteAppId ?? this.#activeProvisioning?.remoteAppId ?? null
    )
  }

  #updateLoginAttempt(attemptId: string, stage: FeishuLoginStage): void {
    if (this.#activeQrAttempt?.attemptId !== attemptId
      || !canAdvanceFeishuLoginStage(this.#activeQrAttempt.stage as FeishuLoginStage, stage)) return
    const details: Partial<Record<FeishuLoginStage, string>> = {
      loading_local_session: '正在读取 Rovai 本地渠道数据…',
      preparing: '正在准备二维码',
      awaiting_scan: '请使用飞书扫码',
      scan_confirmed: '已扫码，请在手机上确认',
      completing_login: '正在建立登录会话',
      inspecting_identity: '正在读取账号与企业信息',
      saving_local_session: '正在保存连接',
      connected: '已连接',
      expired: '二维码已过期，请点击刷新后重新扫码。',
      cancelled: '登录已取消。',
      failed: '飞书账号登录失败。'
    }
    this.#activeQrAttempt = {
      ...this.#activeQrAttempt,
      stage,
      ...(!['loading_local_session', 'preparing', 'awaiting_scan'].includes(stage)
        ? { qrDataUrl: null, expiresAt: null, waitUntil: null } : {}),
      detail: details[stage] ?? this.#activeQrAttempt.detail
    }
    void this.#emit()
  }

  async #recoverPublicationIntents(snapshot: CoreChannelSnapshot): Promise<void> {
    const active = snapshot.publicationIntents.filter((intent) => ![
      'completed',
      'failed_recoverable',
      'failed_unknown_remote_state'
    ].includes(intent.state))
    for (const intent of active) {
      const safeToRetry = intent.state === 'created' || Boolean(intent.remoteAppId)
      await this.#advancePublicationIntent(intent.publicationIntentId, intent.version, {
        state: safeToRetry ? 'failed_recoverable' : 'failed_unknown_remote_state',
        remoteAppId: intent.remoteAppId,
        credentialRef: intent.credentialRef,
        lastCompletedStep: intent.lastCompletedStep,
        failureCode: safeToRetry
          ? 'desktop_restarted'
          : 'desktop_restarted_with_unknown_remote_state'
      })
    }
  }

  async #publishCredential(
    accountId: string,
    agent: AgentProfile,
    credentialRef: string,
    credential: FeishuAppCredential,
    ownerOpenId: string,
    timing?: ProvisioningTimingRecorder
  ): Promise<void> {
    const snapshot = await this.#coreSnapshot()
    const existing = snapshot.memberBots.find(bot => bot.agentId === agent.agentId)
    if (!existing || existing.status === 'disabled') {
      await this.#command(this.#method('memberBot.upsert'), {
        accountId, agentId: agent.agentId, appId: credential.appId, ownerOpenId,
        botOpenId: null, botDisplayName: agent.displayName, credentialRef
      })
    } else if (existing.accountId !== accountId || existing.appId !== credential.appId || existing.credentialRef !== credentialRef) {
      throw new Error('feishu_member_bot.binding_immutable')
    }
    const expectedIntent = latestPublicationIntent(snapshot, agent.agentId)
    await this.#connectBot(agent.agentId, credentialRef, credential, timing)
    if (expectedIntent) {
      const current = latestPublicationIntent(await this.#coreSnapshot(), agent.agentId)
      if (current?.publicationIntentId !== expectedIntent.publicationIntentId || current.state !== 'completed') {
        throw new Error('publication_connection_not_settled')
      }
    }
  }

  async #connectPublishedCredential(
    agent: AgentProfile,
    credentialRef: string,
    credential: FeishuAppCredential
  ): Promise<void> {
    const managed = await this.#connectBot(agent.agentId, credentialRef, credential)
    await this.#activateManagedChannel(managed)
  }

  async #activateManagedChannel(managed: ManagedChannel): Promise<void> {
    const previous = this.#managedChannels.get(managed.appId)
    if (previous && previous !== managed) await this.#disconnectManaged(previous)
    this.#managedChannels.set(managed.appId, managed)
  }

  async #sendMemberBotWelcome(
    appId: string,
    publicationIntentId: string,
    ownerOpenId: string,
    displayName: string
  ): Promise<void> {
    const managed = this.#managedChannels.get(appId)
    if (!managed) throw new Error('feishu_member_bot_not_connected')
    const response = await managed.channel.rawClient.im.v1.message.create({
      params: { receive_id_type: 'open_id' },
      data: {
        receive_id: ownerOpenId,
        msg_type: 'interactive',
        content: JSON.stringify(feishuMemberBotWelcomeCard(displayName)),
        uuid: createHash('sha256')
          .update(`feishu-member-bot-welcome-v1\0${publicationIntentId}`)
          .digest('hex')
          .slice(0, 50)
      }
    })
    if (response.code !== 0 || !response.data?.message_id) {
      throw new Error('feishu_member_bot_welcome_failed')
    }
  }

  #startPublishedBot(
    bot: CoreChannelSnapshot['memberBots'][number],
    credential: FeishuAppCredential | null
  ): void {
    if (!credential || credential.appId !== bot.appId) throw new Error('published_bot_credential_missing')
    this.#managedForBot(bot, credential).connection!.start()
  }

  async #connectBot(
    agentId: string,
    credentialRef: string,
    credential: FeishuAppCredential,
    timing?: ProvisioningTimingRecorder
  ): Promise<ManagedChannel> {
    const generation = this.#connectionGeneration
    const snapshot = await this.#coreSnapshot()
    if (this.#stopped || generation !== this.#connectionGeneration) throw new Error('connection_cancelled')
    const bot = snapshot.memberBots.find(bot => bot.agentId === agentId)
    if (!bot || bot.appId !== credential.appId || bot.credentialRef !== credentialRef) throw new Error('published_bot_binding_missing')
    const previous = this.#managedChannels.get(bot.appId)
    if (previous && (previous.connection?.terminal || previous.credentialDigest !== digest(credential.appSecret))) {
      await this.#disconnectManaged(previous)
      if (this.#managedChannels.get(bot.appId) === previous) this.#managedChannels.delete(bot.appId)
    }
    if (this.#stopped || generation !== this.#connectionGeneration) throw new Error('connection_cancelled')
    const managed = this.#managedForBot(bot, credential)
    const connect = () => managed.connection!.connect()
    if (timing) await timing.measure('websocket_handshake_ms', connect)
    else await connect()
    return managed
  }

  #managedForBot(bot: CoreChannelSnapshot['memberBots'][number], credential: FeishuAppCredential): ManagedChannel {
    const existing = this.#managedChannels.get(bot.appId)
    if (existing) {
      if (existing.credentialRef !== bot.credentialRef || existing.agentId !== bot.agentId) throw new Error('published_bot_binding_immutable')
      if (existing.credentialDigest === digest(credential.appSecret)) return existing
      this.#managedChannels.delete(bot.appId)
      void this.#disconnectManaged(existing)
    }
    const agentId = bot.agentId
    const credentialRef = bot.credentialRef
    const channel = this.#createChannel({
      appId: credential.appId,
      appSecret: credential.appSecret,
      domain: this.#profile.sdkDomain,
      transport: 'websocket',
      source: 'rovai-ai',
      includeRawEvent: true,
      cache: new DefaultCache(),
      handshakeTimeoutMs: 20_000,
      identityTimeoutMs: 15_000,
      initialConnectRetry: false,
      policy: { dmMode: 'open', requireMention: true, respondToMentionAll: false },
      safety: {
        dedup: { ttl: 10 * 60_000, maxEntries: 10_000 },
        chatQueue: { enabled: true },
        staleMessageWindowMs: 10 * 60_000
      },
      outbound: { retry: { maxAttempts: 2, baseDelayMs: 350 } }
    })
    const managed: ManagedChannel = {
      connectionStatus: 'unknown',
      credentialDigest: digest(credential.appSecret),
      observationPending: false,
      agentId,
      appId: credential.appId,
      credentialRef,
      channel,
      unsubscribers: []
    }
    managed.unsubscribers.push(channel.on('message', (message) => this.#handleMessage(managed, message)))
    managed.unsubscribers.push(channel.on('cardAction', (event) => (
      this.#handleCardAction(managed, event)
    )))
    managed.unsubscribers.push(channel.on('reject', (event) => {
      logFeishuBotDiagnostic('message.rejected', {
        appIdDigest: digest(managed.appId),
        agentId: managed.agentId,
        eventType: 'im.message.receive_v1',
        messageIdDigest: digest(event.messageId),
        chatIdDigest: digest(event.chatId),
        reason: `sdk_policy_${event.reason}`
      })
    }))
    managed.unsubscribers.push(channel.on('botAdded', (event) => this.#handleBotRosterChanged(managed, event, false)))
    managed.unsubscribers.push(channel.on('botRemoved', (event) => this.#handleBotRosterChanged(managed, event, true)))
    const generation = this.#connectionGeneration
    managed.connection = new BotConnection({
      channel,
      now: this.#now,
      setTimeout: this.#dependencies?.setTimeout ?? globalThis.setTimeout,
      clearTimeout: this.#dependencies?.clearTimeout ?? globalThis.clearTimeout,
      changed: () => {
        if (this.#stopped || generation !== this.#connectionGeneration) return
        managed.connectionStatus = managed.connection!.status
        if (this.#activeProvisioning?.remoteAppId === managed.appId && this.#activeProvisioning.stage === 'connecting_bot') {
          const connection = managed.connection!
          if (connection.terminal) {
            this.#activeProvisioning = { ...this.#activeProvisioning, stage: 'failed',
              detail: 'Bot 已发布，连接需要处理。', failureCode: connection.failureCode }
          } else if (connection.failureCode === 'connection_confirmation_pending') {
            this.#activeProvisioning = { ...this.#activeProvisioning, detail: 'Bot 已发布，连接已建立，正在保存结果。' }
          } else if (connection.status === 'reconnecting') {
            this.#activeProvisioning = { ...this.#activeProvisioning, detail: 'Bot 已发布，正在重连。' }
          }
        }
        void this.#emit().catch(() => undefined)
      },
      afterConnect: async () => {
        if (this.#stopped || generation !== this.#connectionGeneration) throw new Error('connection_cancelled')
        await this.#observeConnectedBot(managed)
        if (this.#stopped || generation !== this.#connectionGeneration) return
        this.#connectionFailures.delete(agentId)
        this.#publicationFailures.delete(agentId)
        this.#hostPump?.wake()
        void this.#dependencies?.executionPreview?.connected(agentId, bot.appId, channel).catch(() => undefined)
      }
    })
    this.#managedChannels.set(bot.appId, managed)
    return managed
  }

  async #observeConnectedBot(managed: ManagedChannel): Promise<void> {
    const identity = managed.channel.botIdentity
    if (!identity?.openId) throw new Error('bot_identity_unavailable')
    // A rejected receipt must not pin a later attempt to an earlier Owner state.
    const observationId = randomUUID()
    for (let retry = 0; retry < 3; retry++) {
      if (this.#stopped || this.#managedChannels.get(managed.appId) !== managed) throw new Error('connection_cancelled')
      const snapshot = await this.#coreSnapshot()
      if (this.#stopped || this.#managedChannels.get(managed.appId) !== managed) throw new Error('connection_cancelled')
      const bot = snapshot.memberBots.find(bot => bot.agentId === managed.agentId)
      if (!bot || bot.appId !== managed.appId || bot.credentialRef !== managed.credentialRef) throw new Error('published_bot_binding_immutable')
      // Legacy published bindings learn their App-scoped Owner on the first
      // trusted inbound message. Keep that transport alive to permit verification.
      if (bot.ownerIdentityStatus !== 'verified') {
        managed.observationPending = true
        return
      }
      try {
        await this.#commandWithId(this.#method('memberBot.observeConnection'),
          stableCommandId('observe-connection', observationId, this.#profile.kind, managed.appId, String(bot.version), identity.openId, identity.name), {
          accountId: bot.accountId, agentId: bot.agentId, appId: bot.appId,
          credentialRef: bot.credentialRef, expectedVersion: bot.version,
          botOpenId: identity.openId, botDisplayName: identity.name
        })
        managed.observationPending = false
        break
      } catch (error) {
        if (String((error as { code?: string }).code ?? '').endsWith('owner_identity.unverified')) {
          managed.observationPending = true
          return
        }
        if (retry === 2 || !String((error as { code?: string }).code ?? error).includes('version_conflict')) throw error
      }
    }
    // Re-read for each CAS. Only the latest exact intent may be completed.
    let completingIntentId: string | undefined
    for (let retry = 0; retry < 4; retry++) {
      if (this.#stopped || this.#managedChannels.get(managed.appId) !== managed) throw new Error('connection_cancelled')
      const snapshot = await this.#coreSnapshot()
      if (this.#stopped || this.#managedChannels.get(managed.appId) !== managed) throw new Error('connection_cancelled')
      const bot = snapshot.memberBots.find(bot => bot.agentId === managed.agentId)
      const intent = latestPublicationIntent(snapshot, managed.agentId)
      if (!bot || !intent || intent.accountId !== bot.accountId || intent.remoteAppId !== managed.appId || intent.credentialRef !== managed.credentialRef) return
      if (completingIntentId && completingIntentId !== intent.publicationIntentId) return
      completingIntentId = intent.publicationIntentId
      if (intent.state === 'completed') {
        if (this.#activeProvisioning?.publicationIntentId === intent.publicationIntentId) {
          this.#activeProvisioning = { ...this.#activeProvisioning, stage: 'completed', detail: 'Bot 已发布并建立长连接。', failureCode: null }
        }
        return
      }
      const canComplete = intent.state === 'version_published' || intent.state === 'connection_verified'
        || (intent.state === 'failed_recoverable' && ['version_published', 'connection_verified'].includes(intent.lastCompletedStep ?? ''))
      if (!canComplete || bot.ownerIdentityStatus !== 'verified') return
      const next = intent.state === 'connection_verified' || intent.lastCompletedStep === 'connection_verified' ? 'completed' : 'connection_verified'
      try {
        await this.#commandWithId(this.#method('publicationIntent.advance'),
          stableCommandId('complete-connection', this.#profile.kind, intent.publicationIntentId, String(intent.version), next), {
          publicationIntentId: intent.publicationIntentId, expectedVersion: intent.version, state: next, remoteAppId: managed.appId, credentialRef: managed.credentialRef,
          lastCompletedStep: next, failureCode: null
        })
      } catch (error) {
        if (retry === 3 || !String((error as { code?: string }).code ?? error).includes('version_conflict')) throw error
      }
    }
    throw new Error('connection_completion_pending')
  }

  async #disconnectManaged(managed: ManagedChannel): Promise<void> {
    managed.connectionStatus = 'offline'
    for (const unsubscribe of managed.unsubscribers.splice(0)) unsubscribe()
    if (managed.connection) await managed.connection.stop()
    else await managed.channel.disconnect().catch(() => undefined)
  }

  async #handleMessage(managed: ManagedChannel, message: NormalizedMessage): Promise<void> {
    const reject = (reason: string, conversationKind?: string): void => {
      logFeishuBotDiagnostic('message.rejected', {
        ...messageDiagnostic(managed, message),
        ...(conversationKind ? { conversationKind } : {}),
        reason
      })
    }
    if (this.#stopped) {
      reject('host_stopped')
      return
    }
    const raw = (message.raw ?? {}) as RawInboundEvent
    const tenantKey = raw.sender?.tenant_key || raw.tenant_key
    if (!tenantKey) {
      reject('tenant_key_missing')
      return
    }
    const senderOpenId = raw.sender?.sender_id?.open_id ?? null
    const senderUserId = raw.sender?.sender_id?.user_id ?? null
    const senderUnionId = raw.sender?.sender_id?.union_id ?? null
    const senderExternalUserId = raw.sender?.sender_id?.union_id
      || raw.sender?.sender_id?.user_id
      || raw.sender?.sender_id?.open_id
      || message.senderId
    const isGroup = message.chatType !== 'p2p'
    if (isGroup && !message.mentionedBot) return reject('bot_not_mentioned')
    if (isGroup && canonicalInboundBody(message, new Set(message.mentions.map(m => m.name ?? ''))) === '/new') {
      return reject('control_command_dm_only')
    }
    const coreSnapshot = await this.#coreSnapshot()
    const prior = coreSnapshot.transportConversations.find(c => c.chatId === message.chatId && c.tenantKey === tenantKey)
    let conversationKind: 'group' | 'topic' | 'p2p' = isGroup ? prior?.conversationKind ?? 'group' : 'p2p'
    const messageTopic = message.rootId || (message.replyToMessageId ? '' : message.messageId)
    let topicKey = conversationKind === 'topic' ? messageTopic : ''
    const owner = await this.#commandWithId(
      this.#method('owner.verify'),
      stableCommandId('owner', managed.appId, tenantKey, message.messageId),
      {
        provider: this.#profile.kind,
        appId: managed.appId,
        tenantKey,
        inbound: { chatId: message.chatId, topicKey, conversationKind },
        senderOpenId,
        senderUserId,
        senderUnionId,
        senderDisplayName: message.senderName || '飞书成员'
      },
      false
    )
    if (owner.code === 'channel.inbound.ignored_archived') return
    this.#hostPump?.wake()
    logFeishuBotDiagnostic('message.normalized', messageDiagnostic(managed, message))
    // Chat metadata can refine the mode and topic key. Check the same exact binding on both sides of that read.
    const hasCurrentBinding = () => coreSnapshot.transportConversations.some(c =>
      c.chatId === message.chatId && c.tenantKey === tenantKey && c.topicKey === topicKey
      && c.conversationKind === conversationKind && !!c.bindingId && !!c.threadId)
    const guest = coreSnapshot.groupGuestsEnabled === true && owner.payload.classification === 'non_owner'
      && isGroup && !!senderUnionId && !!senderOpenId
      && hasCurrentBinding()
    if (owner.payload.classification !== 'owner' && !guest) {
      reject(
        owner.payload.classification === 'unverified'
          ? 'owner_identity_unverified'
          : 'non_owner'
      )
      if (message.chatType === 'p2p') {
        await this.#sendDmHint(
          managed,
          message,
          senderExternalUserId,
          owner.payload.classification === 'unverified' ? 'connection' : 'non_owner',
          owner.payload.classification === 'unverified'
            ? '飞书连接异常，请稍后重试。'
            : '该 Bot 当前仅供 Rovai Owner 使用。'
        )
      }
      await this.#emit()
      return
    }
    if (managed.observationPending) {
      // Join any in-flight confirmation before requesting another. A trusted
      // message can arrive while the first observation is still settling.
      void managed.connection?.connect().then(() => {
        if (managed.observationPending && !this.#stopped && this.#managedChannels.get(managed.appId) === managed) {
          managed.connection?.start()
        }
      }).catch(() => undefined)
    }
    const chatInfo = isGroup ? await this.#readChatInfo(managed.channel, tenantKey, message.chatId) : null
    conversationKind = chatInfo?.mode ?? conversationKind
    topicKey = conversationKind === 'topic' ? messageTopic : ''
    if (guest && !hasCurrentBinding()) return
    if (conversationKind === 'group' && message.threadId) {
      reject('message_thread_unsupported', conversationKind)
      return
    }
    if (conversationKind === 'topic' && !topicKey) {
      reject('topic_key_missing', conversationKind)
      return
    }
    const knownByOpenId = new Map(
      [...this.#managedChannels.values()]
        .filter((candidate) => candidate.channel.botIdentity?.openId)
        .map((candidate) => [candidate.channel.botIdentity!.openId, candidate])
    )
    const knownByUserId = new Map(
      [...this.#managedChannels.values()]
        .filter((candidate) => candidate.channel.botIdentity?.userId)
        .map((candidate) => [candidate.channel.botIdentity!.userId!, candidate])
    )
    const publishedBots = coreSnapshot.memberBots.filter((candidate) => candidate.status === 'published')
    const mentionedByAppId = new Map<string, { appId: string; agentId: string }>()
    let canonicalMentionsComplete = true
    for (const mention of message.mentions) {
      const stableMatch = (mention.openId ? knownByOpenId.get(mention.openId) : undefined)
        ?? (mention.userId ? knownByUserId.get(mention.userId) : undefined)
        ?? (mention.isBot ? managed : undefined)
      if (stableMatch) {
        mentionedByAppId.set(stableMatch.appId, stableMatch)
        continue
      }
      const nameMatches = publishedBots.filter((bot) => bot.botDisplayName === mention.name)
      if (nameMatches.length === 1) {
        const [match] = nameMatches
        mentionedByAppId.set(match.appId, { appId: match.appId, agentId: match.agentId })
      } else if (nameMatches.length > 1) {
        canonicalMentionsComplete = false
        for (const match of nameMatches) {
          mentionedByAppId.set(match.appId, { appId: match.appId, agentId: match.agentId })
        }
      }
    }
    if (conversationKind === 'p2p' && !mentionedByAppId.has(managed.appId)) {
      mentionedByAppId.set(managed.appId, managed)
    }
    const mentioned = [...mentionedByAppId.values()]
    if (mentioned.length === 0) {
      reject('canonical_mention_missing', conversationKind)
      return
    }
    const acknowledgementAppId = mentioned[0].appId
    const expectedApps = mentioned.map((candidate) => candidate.appId).sort()
    const canonicalAgentIds = [...new Set(mentioned.map((candidate) => candidate.agentId))].sort()
    canonicalMentionsComplete = conversationKind === 'p2p' || canonicalMentionsComplete
    const expectedBotNames = new Set(
      publishedBots
        .filter((bot) => expectedApps.includes(bot.appId))
        .map((bot) => bot.botDisplayName)
    )
    if (managed.channel.botIdentity?.name) expectedBotNames.add(managed.channel.botIdentity.name)
    const body = canonicalInboundBody(message, expectedBotNames)
    const name = chatInfo?.name
    const conversationDisplayName = !isGroup ? message.senderName || '飞书私聊'
      : name && conversationKind === 'topic' ? name + ' · 话题' : name || ''
    if (body === '/new') {
      if (conversationKind !== 'p2p') {
        reject('control_command_dm_only', conversationKind)
        return
      }
      const started = await this.#commandWithId(
        this.#method('dm.startNew'),
        stableCommandId('dm-new', managed.appId, tenantKey, message.messageId),
        {
          provider: this.#profile.kind,
          appId: managed.appId,
          tenantKey,
          chatId: message.chatId,
          conversationDisplayName,
          targetAgentId: managed.agentId
        },
        false
      )
      if (started.code === 'channel.inbound.ignored_archived') return
      await managed.channel.send(message.chatId, {
        text: started.status === 'rejected'
          ? started.code === 'channel.dm.busy'
            ? '当前回复尚未结束，请等待完成后再发送 /new。'
            : '暂时无法开始新的快速对话，请稍后重试。'
          : '已开始新的快速对话。'
      })
      await this.#emit()
      return
    }
    const quoteMessageId = message.replyToMessageId
      && !(conversationKind === 'topic' && message.replyToMessageId === topicKey)
      ? message.replyToMessageId
      : null
    const quote = quoteMessageId
      ? await this.#readExternalQuote(managed.channel, quoteMessageId)
      : null
    const observation = await this.#commandWithId(this.#hostMethod('inbound.observe'), stableCommandId(
      'observe', managed.appId, tenantKey, message.messageId
    ), {
      provider: this.#profile.kind,
      appId: managed.appId,
      externalMessageId: message.messageId,
      tenantKey,
      chatId: message.chatId,
      topicKey,
      conversationKind,
      conversationDisplayName,
      senderExternalUserId,
      senderOpenId,
      senderUserId,
      senderUnionId,
      senderDisplayName: message.senderName || '飞书成员',
      body,
      attachmentSummaries: message.resources.map((resource) => ({
        name: resource.fileName || resource.type,
        mediaType: resource.type
      })),
      resources: feishuInboundResources(message),
      quote,
      canonicalAgentIds,
      canonicalMentionsComplete,
      expectedAppIds: expectedApps,
      acknowledgementAppId
    }, false)
    if (observation.code === 'channel.inbound.ignored_archived') return
    if (observation.status === 'rejected') {
      reject(`core_${safeDiagnosticReason(observation.code)}`, conversationKind)
      return
    }
    this.#hostPump?.wake()
    logFeishuBotDiagnostic('message.accepted', {
      ...messageDiagnostic(managed, message),
      conversationKind
    })
    const aggregateId = stringPayload(observation, 'aggregateId')
    if (observation.payload.readyToFinalize === true) {
      await this.#finalizeAggregate(aggregateId, tenantKey, message.chatId, conversationKind)
      this.#hostPump?.wake()
    }
    await this.#emit()
  }

  async #sendDmHint(
    managed: ManagedChannel,
    message: NormalizedMessage,
    senderExternalUserId: string,
    kind: 'connection' | 'non_owner',
    text: string
  ): Promise<void> {
    const key = `${kind}\0${managed.appId}\0${senderExternalUserId}`
    const lastSentAt = this.#dmHints.get(key)
    if (lastSentAt !== undefined && this.#now() - lastSentAt < NON_OWNER_DM_HINT_THROTTLE_MS) return
    this.#dmHints.set(key, this.#now())
    await managed.channel.send(message.chatId, {
      text
    }).catch((error) => {
      logFeishuBotDiagnostic(`${kind}_hint.failed`, {
        ...messageDiagnostic(managed, message),
        reason: channelFailureCode(error)
      })
    })
  }

  async #handleCardAction(
    managed: ManagedChannel,
    event: CardActionEvent
  ): Promise<FeishuCardActionResponse | void> {
    if (this.#stopped) return
    const preview = await this.#dependencies?.executionPreview?.handleCardAction(managed.appId, event)
    if (preview) return preview
    if (event.action.value && typeof event.action.value === 'object' && 'kind' in event.action.value
      && event.action.value.kind === 'native_interaction') return this.#handleNativeCardAction(managed, event)
    const executionAction = executionConsoleCardAction(event.action.value)
    if (executionAction) {
      return this.#handleExecutionConsoleCardAction(managed, event, executionAction)
    }
    const guest = guestAction(event.action.value)
    if (guest) {
      const raw = (event.raw ?? {}) as RawCardActionEvent
      // The tenant check needs only field presence. Never log an operator ID or raw event.
      console.info(`[${this.#profile.kind}.bot.guest_request.callback] hasOperatorUnionId=${!!raw.operator?.union_id}`)
      try {
        const result = await this.#commandWithId(this.#method('guestRequest.resolve'), randomUUID(), {
          ...guest, appId: managed.appId, cardMessageId: event.messageId,
          operatorOpenId: raw.operator?.open_id ?? event.operator.openId ?? '',
          operatorUnionId: raw.operator?.union_id ?? null
        }, false)
        if (result.code === 'channel.guest.owner_required') return { toast: { type: 'warning', content: '无权限' } }
        if (result.code === 'channel.guest.processed') return { toast: { type: 'info', content: '申请已处理' } }
        if (result.code !== 'channel.guest.resolved') return { toast: { type: 'warning', content: '申请状态已变化，请稍后重试' } }
        this.#hostPump?.wake()
        await this.#emit()
        if (result.payload.state === 'expired') return { toast: { type: 'warning', content: '申请已失效' } }
        return { toast: { type: 'success', content: result.payload.state === 'approved' ? '已允许，正在处理消息' : '已拒绝' } }
      } catch {
        return { toast: { type: 'error', content: '处理失败，请重试' } }
      }
    }
    const projectAction = projectCardAction(
      event.action.value,
      event.action.tag === 'select_static' ? event.action.option : undefined
    )
    if (!projectAction) {
      logFeishuBotDiagnostic('card.rejected', {
        appIdDigest: digest(managed.appId),
        agentId: managed.agentId,
        reason: 'invalid_card_action'
      })
      return
    }
    this.#hostPump?.wake()
    const raw = (event.raw ?? {}) as RawCardActionEvent
    let result: StoredCommandResult
    try {
      const command = {
          pendingBindingId: projectAction.pendingBindingId,
          appId: managed.appId,
          externalPickerMessageId: event.messageId,
          expectedVersion: projectAction.expectedVersion,
          nonce: projectAction.nonce,
          action: projectAction.action,
          projectId: projectAction.projectId,
          operatorOpenId: raw.operator?.open_id ?? event.operator.openId ?? null,
          operatorUserId: raw.operator?.user_id ?? event.operator.userId ?? null,
          operatorUnionId: raw.operator?.union_id ?? null
      }
      const method = this.#method('pendingBinding.resolve')
      result = await this.#commandWithId(method, randomUUID(), {
        ...command, checkRoster: ['bind', 'quick_chat'].includes(command.action)
      }, false)
      if (result.code === 'channel.binding.roster_required') {
        if (!await this.#reconcileChatRoster(stringPayload(result, 'chatId'), stringPayload(result, 'tenantKey'))) {
          return { toast: { type: 'error', content: '群内 Bot 状态读取失败，请重试' } }
        }
        result = await this.#commandWithId(method, randomUUID(), command, false)
      }
    } catch (error) {
      logFeishuBotDiagnostic('card.resolve_failed', {
        appIdDigest: digest(managed.appId),
        agentId: managed.agentId,
        reason: channelFailureCode(error)
      })
      return { toast: { type: 'error', content: '创建失败，请重试' } }
    }
    if (result.code === 'channel.binding.owner_required') {
      logFeishuBotDiagnostic('card.rejected', {
        appIdDigest: digest(managed.appId),
        agentId: managed.agentId,
        reason: 'owner_required'
      })
    }
    if (result.status !== 'rejected' || result.payload.pickerRefreshQueued === true) {
      this.#hostPump?.wake()
    }
    void this.#emit().catch((error) => {
      logFeishuBotDiagnostic('card.snapshot_failed', {
        appIdDigest: digest(managed.appId),
        agentId: managed.agentId,
        reason: channelFailureCode(error)
      })
    })
    return projectCardActionResponse(result)
  }

  async #handleExecutionConsoleCardAction(
    managed: ManagedChannel,
    event: CardActionEvent,
    action: ExecutionConsoleCardAction
  ): Promise<FeishuCardActionResponse> {
    const raw = (event.raw ?? {}) as RawCardActionEvent
    try {
      return await this.#enqueueExecutionCard(action.agentRunId, () => withFeishuPageDeadline(
        async (checkDeadline) => {
          let state = this.#executionCardStates.get(action.agentRunId)
          if (state && (state.targetAppId !== managed.appId
            || state.externalMessageId !== event.messageId)) {
            return executionConsoleCardActionResponse('stale')
          }
          const operator = {
            operatorOpenId: raw.operator?.open_id ?? event.operator.openId ?? null,
            operatorUserId: raw.operator?.user_id ?? event.operator.userId ?? null,
            operatorUnionId: raw.operator?.union_id ?? null
          }
          if (action.action === 'execution_stop') {
            this.#hostPump?.wake()
            if (!raw.event_id) return executionConsoleCardActionResponse('stale')
            const result = await this.#commandWithId(
              this.#hostMethod('executionConsole.agentRun.cancel'),
              stableCommandId('execution-stop', managed.appId, raw.event_id),
              {
                callbackEventId: raw.event_id,
                appId: managed.appId,
                externalMessageId: event.messageId,
                agentRunId: action.agentRunId,
                ...operator
              },
              false
            )
            checkDeadline()
            if (result.status === 'rejected') return executionConsoleCardActionResponse(result.code)
            this.#hostPump?.wake()
            const terminalStatus = executionTerminalStatus(result.payload.status)
            if (!state || !terminalStatus) {
              return { toast: { type: 'success', content: '停止请求已处理' } }
            }
            const source: ExecutionConsoleSource = {
              ...state.latestSource,
              run: {
                ...state.latestSource.run,
                status: terminalStatus,
                waitReason: null
              },
              state: 'terminal_pending'
            }
            state.latestSource = source
            const card = feishuExecutionStateCard(source, state)
            state.lastCardDigest = digest(JSON.stringify(card))
            return {
              ...feishuPageCardResponse(card),
              toast: {
                type: 'success',
                content: terminalStatus === 'cancelled' ? '已取消执行' : '执行已结束'
              }
            }
          }
          const result = await this.#commandWithId(
            this.#hostMethod('executionConsole.recentOutput.authorize'),
            randomUUID(),
            {
              agentRunId: action.agentRunId,
              appId: managed.appId,
              externalMessageId: event.messageId,
              ...operator
            },
            false
          )
          checkDeadline()
          if (result.status === 'rejected') return executionConsoleCardActionResponse(result.code)
          const sequence = result.payload.snapshotSequence
          if (typeof sequence !== 'number' || !Number.isSafeInteger(sequence) || sequence < 1) {
            return executionConsoleCardActionResponse('stale')
          }
          const current = await this.#dependencies!.core.request<ExecutionConsoleSource | null>(
            'channels.executionConsole.source',
            { agentRunId: action.agentRunId, expectedSequence: sequence }
          )
          checkDeadline()
          if (!current || current.targetAppId !== managed.appId
            || current.externalMessageId !== event.messageId) {
            return executionConsoleCardActionResponse('stale')
          }
          state ??= {
            agentRunId: current.agentRunId,
            targetAppId: current.targetAppId,
            externalMessageId: current.externalMessageId,
            executionViewUrl: null,
            recentOutputVisible: false,
            latestSource: current,
            lastCardDigest: null
          }
          this.#executionCardStates.set(action.agentRunId, state)
          state.latestSource = current
          state.recentOutputVisible = action.visible
          const card = feishuExecutionStateCard(current, state)
          state.lastCardDigest = digest(JSON.stringify(card))
          checkDeadline()
          return feishuPageCardResponse(card)
        }
      ))
    } catch (error) {
      const { response, reason, providerCode } = feishuPageFailure(error)
      logFeishuBotDiagnostic('execution_console.card_response_failed', {
        appIdDigest: digest(managed.appId),
        agentId: managed.agentId,
        messageIdDigest: digest(event.messageId),
        reason,
        ...(providerCode === undefined ? {} : { providerCode: String(providerCode) })
      })
      return response
    }
  }

  #finalizeAggregate(
    aggregateId: string, tenantKey: string, chatId: string, conversationKind: 'p2p' | 'group' | 'topic'
  ): Promise<boolean> {
    const existing = this.#finalizing.get(aggregateId)
    if (existing) return existing
    const finish = async () => {
      let requireFreshRoster = true
      const signal = this.#inboundAbort.signal
      const submit = () => this.#commandWithId(this.#hostMethod('inbound.finalize'), randomUUID(), {
        aggregateId, requireFreshRoster
      }, false)
      let finalized = await submit()
      if (finalized.code === 'channel.roster_sync_required' && conversationKind !== 'p2p') {
        requireFreshRoster = await this.#reconcileChatRoster(chatId, tenantKey)
        if (signal.aborted || (!requireFreshRoster && this.#rosters.waitForInboundRetry(tenantKey, chatId))) return false
        finalized = await submit()
      }
      if (finalized.code === 'channel.membership_sync_required') {
        const threadId = stringPayload(finalized, 'threadId')
        const bindingId = stringPayload(finalized, 'bindingId')
        const agentIds = arrayPayload(finalized, 'agentIds')
        let membershipGeneration = numberPayload(finalized, 'expectedMembershipGeneration')
        let reconciliationGeneration = numberPayload(finalized, 'nextReconciliationGeneration')
        for (const agentId of agentIds) {
          const added = await this.#commandWithId('channels.membership.add', randomUUID(), {
            threadId,
            agentId,
            expectedMembershipGeneration: membershipGeneration,
            capabilityOverrides: {},
            source: { namespace: this.#profile.kind, bindingId, reconciliationGeneration }
          })
          membershipGeneration = numberPayload(added, 'membershipGeneration')
          reconciliationGeneration += 1
        }
        finalized = await submit()
      }
      return finalized.status !== 'rejected'
    }
    const result = finish().finally(() => this.#finalizing.delete(aggregateId))
    this.#finalizing.set(aggregateId, result)
    return result
  }

  async #recoverPendingAggregates(): Promise<boolean> {
    const lifetimeSignal = this.#inboundAbort.signal
    const snapshot = await this.#coreSnapshot()
    if (lifetimeSignal.aborted || this.#stopped) return false
    const results = await Promise.allSettled(snapshot.pendingAggregates.map(aggregate => this.#finalizeAggregate(
      aggregate.aggregateId, aggregate.tenantKey, aggregate.chatId, aggregate.conversationKind
    )))
    return results.some(result => result.status === 'fulfilled' && result.value)
  }

  async #handleBotRosterChanged(managed: ManagedChannel, event: BotAddedEvent, removed: boolean): Promise<void> {
    if (this.#stopped) return
    logFeishuBotDiagnostic(removed ? 'bot.removed' : 'bot.added', { chatIdDigest: digest(event.chatId), appIdDigest: digest(managed.appId) })
    const snapshot = await this.#coreSnapshot()
    const bound = snapshot.transportConversations.find(c => c.chatId === event.chatId && c.bindingId)
    if (!bound || this.#stopped) return
    await this.#command(this.#hostMethod('roster.reconcile'), {
      provider: this.#profile.kind, tenantKey: bound.tenantKey, chatId: event.chatId,
      presentAppIds: [], membershipEvent: { appId: managed.appId, present: !removed }
    })
    this.#hostPump?.wake()
  }

  #reconcileChatRoster(chatId: string, tenantKey: string): Promise<boolean> {
    const signal = this.#inboundAbort.signal
    return this.#rosters.run(tenantKey, chatId, async () => {
      const snapshot = await this.#coreSnapshot()
      const bots = snapshot.memberBots.filter(bot => bot.status === 'published')
      const presentAppIds: string[] = []
      const absentAppIds: string[] = []
      let issueChanged = false
      await Promise.all(bots.map(async bot => {
        const managed = this.#managedChannels.get(bot.appId)
        if (!managed) {
          if (this.#connectionFailures.get(bot.agentId) === 'published_bot_credential_missing'
            && this.#rosters.setIssue(this.#profile.kind, bot.agentId, 'credentials')) issueChanged = true
          return
        }
        try {
          const response = await managed.channel.rawClient.im.v1.chatMembers.isInChat({ path: { chat_id: chatId } })
          if (response.code !== 0 || typeof response.data?.is_in_chat !== 'boolean') throw response
          if (signal.aborted) return
          if (response.data.is_in_chat) presentAppIds.push(bot.appId)
          else absentAppIds.push(bot.appId)
          if (this.#rosters.setIssue(this.#profile.kind, bot.agentId)) issueChanged = true
        } catch (error) {
          const issue = feishuRosterAccessIssue(error)
          if (!signal.aborted && issue && this.#rosters.setIssue(this.#profile.kind, bot.agentId, issue)) issueChanged = true
        }
      }))
      if (signal.aborted) return false
      if (issueChanged && this.#listeners.size) void this.#emit().catch(() => undefined)
      if (!presentAppIds.length && !absentAppIds.length) return false
      const result = await this.#commandWithId(this.#hostMethod('roster.reconcile'), randomUUID(), {
        provider: this.#profile.kind, tenantKey, chatId, presentAppIds, absentAppIds
      }, false)
      return result.status !== 'rejected'
    })
  }

  async #readExternalQuote(channel: LarkChannel, messageId: string): Promise<{
    senderDisplayName: string
    body: string
    attachmentSummaries: Array<{ name: string; mediaType: string | null }>
  }> {
    try {
      const response = await channel.rawClient.im.v1.message.get({
        path: { message_id: messageId },
        params: { with_sender_name: true }
      })
      const item = response.data?.items?.[0]
      if (!item || item.deleted) throw new Error('quoted_message_unavailable')
      return {
        senderDisplayName: item.sender?.sender_name || '飞书成员',
        body: await externalMessageBody(item.msg_type, item.body?.content, {
          messageId: item.message_id || messageId,
          botIdentity: channel.botIdentity,
          mentions: item.mentions
        }),
        attachmentSummaries: externalAttachmentSummaries(item.msg_type, item.body?.content)
      }
    } catch {
      return {
        senderDisplayName: '飞书消息',
        body: '[引用的飞书消息不可读取]',
        attachmentSummaries: []
      }
    }
  }

  async #readChatInfo(channel: LarkChannel, tenant: string, chat: string): Promise<{ name?: string; mode?: 'group' | 'topic' }> {
    const key = JSON.stringify([tenant, chat])
    const saved = this.#chatInfo.get(key)
    if (saved && this.#now() - saved.readAt < 86_400_000) return saved
    const active = this.#chatInfoReads.get(key)
    if (active) return active
    const read = channel.getChatInfo(chat).then(info => {
      const mode = String(info.chatType) === 'topic' ? 'topic' as const : 'group' as const
      if (info.name) this.#chatInfo.set(key, { name: info.name, mode, readAt: this.#now() })
      return info.name ? { name: info.name, mode } : saved ?? (mode === 'topic' ? { mode } : {})
    }).catch(() => saved ?? {}).finally(() => this.#chatInfoReads.delete(key))
    this.#chatInfoReads.set(key, read)
    return read
  }

  async #handleNativeCardAction(managed: ManagedChannel, event: CardActionEvent): Promise<FeishuCardActionResponse> {
    const raw = event.raw as RawCardActionEvent & { action?: { form_value?: unknown } } | undefined
    let action: ReturnType<typeof feishuNativeAnswer>
    try { action = feishuNativeAnswer(event.action.value, raw?.action?.form_value) }
    catch { return { toast: { type: 'error', content: '未读取到有效回答，填写内容已保留' } } }
    if (!action) return {}
    try {
      return await withFeishuPageDeadline(check => this.#enqueueExecutionCard(`native:${action.interactionId}`, async () => {
        check()
        if (raw?.app_id && raw.app_id !== managed.appId) throw new Error('native_card_app_mismatch')
        const result = await this.#dependencies!.core.request<import('@contracts').NativeInteractionResult>(this.#hostMethod('nativeInteractions.respond'), {
          ...action, appId: managed.appId, externalMessageId: event.messageId, chatId: event.chatId,
          operatorOpenId: raw?.operator?.open_id ?? event.operator.openId ?? null,
          operatorUserId: raw?.operator?.user_id ?? event.operator.userId ?? null,
          operatorUnionId: raw?.operator?.union_id ?? null
        })
        this.#hostPump?.wake()
        check()
        if (result.status === 'failed' || result.status === 'pending' || result.status === 'unknown') {
          return { toast: { type: 'error' as const, content: nativeCardResultText(result) + (result.status === 'unknown' ? '，内容已保留' : '') } }
        }
        // The existing Outbox owns this question's final card state.
        return { toast: { type: 'info' as const, content: nativeCardResultText(result) } }
      }))
    } catch {
      this.#hostPump?.wake()
      // A lost Core response is not proof that the answer was never written.
      return { toast: { type: 'error', content: '暂未取得提交结果，填写内容已保留，请核对问题状态' } }
    }
  }

  async #pumpOnce(): Promise<boolean> {
    if (!this.#dependencies || this.#stopped) return false
    const tick = await this.#dependencies.core.request<{
      deliveries: ClaimedChannelDelivery[]
      rosterRefreshes: TopicRosterRefreshRequest[]
      hasOutstandingWork: boolean
      inboundAttachments?: PendingFeishuAttachments[]
    }>(this.#hostMethod('host.tick'), {
      workerId: HOST_WORKER_ID,
      limit: 20,
      inboundAttachmentAppIds: [...this.#managedChannels.values()].filter(managed => !managed.connection?.terminal).map(managed => managed.appId)
    })
    const rosterRefreshes = Array.isArray(tick.rosterRefreshes)
      ? tick.rosterRefreshes
      : []
    const rosterResults = await Promise.allSettled(rosterRefreshes.map((refresh) => {
      if (refresh.provider !== this.#profile.kind
        || !refresh.tenantKey
        || !refresh.chatId
        || !Number.isSafeInteger(refresh.requiredRosterGeneration)) {
        return Promise.resolve(false)
      }
      return this.#reconcileChatRoster(refresh.chatId, refresh.tenantKey)
    }))
    if (rosterResults.some((result) => result.status === 'fulfilled' && result.value)) {
      this.#hostPump?.wake()
    }
    const deliveries = Array.isArray(tick.deliveries)
      ? tick.deliveries
      : []
    for (const delivery of deliveries) await this.#deliver(delivery)
    for (const pending of tick.inboundAttachments ?? []) {
      if (this.#stopped) break
      if (this.#inboundDownloads.has(pending.requestId)) continue
      if (this.#inboundDownloads.size >= 2) break
      if (pending.retryAt && Date.parse(pending.retryAt) > this.#now()) {
        this.#hostPump?.wakeAt(pending.retryAt)
        continue
      }
      const managed = this.#managedChannels.get(pending.appId)
      if (!managed || managed.connection?.terminal) continue
      this.#inboundDownloads.add(pending.requestId)
      let retryDelay = 0
      void this.#downloadInboundAttachments(managed, pending, this.#inboundAbort.signal)
        .catch(() => { retryDelay = 5_000 })
        .finally(() => {
          this.#inboundDownloads.delete(pending.requestId)
          if (!this.#stopped) {
            if (retryDelay) this.#hostPump?.wakeAfter(retryDelay)
            else this.#hostPump?.wake()
          }
        })
    }
    this.#scheduleBackgroundMaintenance()
    return tick.hasOutstandingWork === true
      || rosterRefreshes.length > 0
      || deliveries.length > 0
  }

  #scheduleBackgroundMaintenance(): void {
    if (this.#aggregateRecovery) return
    const recovery = this.#recoverPendingAggregates()
    this.#aggregateRecovery = recovery
    void recovery.then(progress => {
      if (progress && this.#aggregateRecovery === recovery && !this.#stopped) this.#hostPump?.wake()
    }, error => {
      console.warn(`[rovai] ${this.#profile.logLabel} aggregate recovery failed: ${channelFailureCode(error)}`)
    }).finally(() => {
      if (this.#aggregateRecovery === recovery) this.#aggregateRecovery = null
    })
  }

  async #downloadInboundAttachments(
    managed: ManagedChannel, pending: PendingFeishuAttachments, signal: AbortSignal
  ): Promise<void> {
    const complete = (files: string[], failureCode: string | null): Promise<StoredCommandResult> => {
      signal.throwIfAborted()
      return this.#commandWithId(this.#hostMethod('inbound.attachments.complete'), randomUUID(), {
        requestId: pending.requestId, appId: pending.appId, attempt: pending.attempt, files, failureCode
      }, false)
    }
    let result: StoredCommandResult
    try {
      result = await withFeishuInboundFiles(managed.channel, pending, files => complete(files, null), signal)
    } catch (error) {
      if (signal.aborted) return
      result = await complete([], feishuAttachmentFailureCode(error))
    }
    if (typeof result.payload.retryAt === 'string') this.#hostPump?.wakeAt(result.payload.retryAt)
  }

  async #deliver(delivery: ClaimedChannelDelivery): Promise<void> {
    if (delivery.deliveryKind === 'native_interaction') {
      const reference = delivery.payload.nativeInteraction as { interactionId: string }
      return this.#enqueueExecutionCard(`native:${reference.interactionId}`, () => this.#deliverNow(delivery, null))
    }
    if (delivery.deliveryKind === 'execution_console_upsert') {
      const agentRunId = requiredPayloadString(delivery.payload, 'agentRunId')
      return this.#enqueueExecutionCard(agentRunId, () => this.#deliverNow(delivery, agentRunId))
    }
    if (delivery.deliveryKind === 'execution_console_recall') {
      const state = this.#executionCardStateForMessage(delivery.targetAppId, delivery.updateMessageId)
      const queueKey = state?.agentRunId
        ?? `recall:${delivery.targetAppId}:${delivery.updateMessageId ?? delivery.deliveryId}`
      return this.#enqueueExecutionCard(queueKey, () => this.#deliverNow(
        delivery,
        state?.agentRunId ?? null
      ))
    }
    return this.#deliverNow(delivery, null)
  }

  async #deliverNow(delivery: ClaimedChannelDelivery, executionAgentRunId: string | null): Promise<void> {
    const managed = this.#managedChannels.get(delivery.targetAppId)
    if (!managed || managed.connection?.terminal || managed.credentialRef !== delivery.credentialRef) {
      await this.#settleDelivery(delivery, null, new Error('target_bot_not_connected'))
      return
    }
    try {
      let messageId: string | null = null
      const replyOptions = delivery.topicKey
        ? { replyTo: delivery.topicKey, replyInThread: true }
        : undefined
      let displayName: string | undefined
      if (delivery.deliveryKind === 'guest_request') {
        const payload = delivery.payload
        if (payload.operation === 'send') {
          const ownerId = await guestCardOwner(managed.channel, this.#profile.kind, managed.appId, payload)
          displayName = await guestDisplayName(managed.channel, delivery.chatId, payload.applicantOpenId)
          const sent = await managed.channel.send(delivery.chatId, { card: guestCard(payload, ownerId) }, replyOptions)
          messageId = sent.messageId
        } else {
          messageId = requiredPayloadString(payload, 'externalMessageId')
          if (payload.operation === 'recall') await managed.channel.recallMessage(messageId)
          else if (payload.operation === 'update') await managed.channel.updateCard(messageId, guestCard(payload))
          else throw new Error('guest_operation_invalid')
        }
      } else if (delivery.deliveryKind === 'project_selection') {
        const operation = projectSelectionOperation(delivery.payload)
        if (delivery.payload.placement !== 'conversation') {
          throw new Error('legacy_private_project_picker_retired')
        }
        if (operation === 'recall') {
          messageId = delivery.updateMessageId ?? null
          if (!messageId) throw new Error('project_picker_message_missing')
          await managed.channel.recallMessage(messageId)
        } else if (operation === 'update') {
          messageId = delivery.updateMessageId ?? null
          if (messageId) {
            try {
              await managed.channel.updateCard(messageId, deliveryCard(delivery))
            } catch (error) {
              if (!isRecallTargetRevoked(error)) throw error
              const sent = await managed.channel.send(
                delivery.chatId,
                { card: deliveryCard(delivery) },
                replyOptions
              )
              messageId = sent.messageId
            }
          } else {
            const sent = await managed.channel.send(
              delivery.chatId,
              { card: deliveryCard(delivery) },
              replyOptions
            )
            messageId = sent.messageId
          }
        } else {
          const sent = await managed.channel.send(
            delivery.chatId,
            { card: deliveryCard(delivery) },
            replyOptions
          )
          messageId = sent.messageId
        }
      } else if (delivery.deliveryKind === 'queue_ack'
        && delivery.payload.action === 'recall') {
        messageId = delivery.updateMessageId ?? null
        if (messageId) await managed.channel.recallMessage(messageId)
      } else if (delivery.deliveryKind === 'execution_console_recall') {
        messageId = delivery.updateMessageId ?? null
        if (messageId) await managed.channel.recallMessage(messageId)
        if (executionAgentRunId) {
          const state = this.#executionCardStates.get(executionAgentRunId)
          this.#dependencies?.executionView?.revokeExecutionViewUrl(state?.executionViewUrl ?? null)
          this.#executionCardStates.delete(executionAgentRunId)
        }
      } else if (delivery.deliveryKind === 'native_interaction') {
        const source = await this.#dependencies!.core.request<NativeCardSource | null>(this.#hostMethod('nativeInteractions.source'), {
          deliveryId: delivery.deliveryId, appId: managed.appId
        })
        if (source) {
          const card = feishuNativeQuestionCard(source)
          if (delivery.updateMessageId) {
            await managed.channel.updateCard(delivery.updateMessageId, card)
            messageId = delivery.updateMessageId
          } else if (source.interaction.status === 'pending') {
            messageId = await sendFeishuNativeQuestion(managed.channel.rawClient.im.v1.message, {
              deliveryId: source.deliveryId, chatId: delivery.chatId, topicKey: delivery.topicKey, card
            })
          }
          if (source.interaction.expiresAt !== null && source.interaction.status === 'pending') {
            this.#hostPump?.wakeAt(new Date(source.interaction.expiresAt).toISOString())
          }
        }
      } else if (delivery.deliveryKind === 'execution_console_upsert') {
        const source = await this.#dependencies!.core.request<ExecutionConsoleSource | null>(
          'channels.executionConsole.source',
          {
            agentRunId: requiredPayloadString(delivery.payload, 'agentRunId'),
            expectedSequence: requiredPayloadNumber(delivery.payload, 'expectedSequence')
          }
        )
        if (source) {
          if (source.targetAppId !== delivery.targetAppId) {
            throw new Error('execution_console_target_app_mismatch')
          }
          messageId = delivery.updateMessageId ?? null
          let state = this.#executionCardStates.get(source.agentRunId)
          if (!state) {
            state = {
              agentRunId: source.agentRunId,
              targetAppId: source.targetAppId,
              externalMessageId: messageId,
              executionViewUrl: messageId ? null : await this.#dependencies?.executionView
                ?.createExecutionViewUrl({
                  channelConversationId: source.channelConversationId,
                  targetAppId: source.targetAppId,
                  threadId: source.threadId,
                  agentId: source.agentId,
                  focusRunId: source.agentRunId,
                  maxRunCreatedAt: source.runCreatedAt
                }) ?? null,
              recentOutputVisible: false,
              latestSource: source,
              lastCardDigest: null
            }
            this.#executionCardStates.set(source.agentRunId, state)
          }
          state.latestSource = source
          const card = feishuExecutionStateCard(source, state)
          const cardDigest = digest(JSON.stringify(card))
          if (messageId) {
            if (state.lastCardDigest !== cardDigest) {
              await managed.channel.updateCard(messageId, card)
            }
          } else {
            const sent = await managed.channel.send(delivery.chatId, { card }, replyOptions)
            messageId = sent.messageId
          }
          state.externalMessageId = messageId
          state.lastCardDigest = cardDigest
        } else {
          messageId = delivery.updateMessageId ?? null
        }
      } else if (delivery.deliveryKind === 'agent_output') {
        messageId = await sendFeishuAgentOutput(managed.channel.rawClient.im.v1.message, {
          deliveryId: delivery.deliveryId,
          chatId: delivery.chatId,
          topicKey: delivery.topicKey,
          payload: delivery.payload,
          ownerOpenId: delivery.recipientOpenId,
          receiveIdType: delivery.payload.deliveryScope === 'automation_owner'
            ? 'open_id'
            : 'chat_id'
        })
      } else if (delivery.deliveryKind === 'agent_attachment') {
        const threadId = requiredPayloadString(delivery.payload, 'threadId')
        const attachmentId = requiredPayloadString(delivery.payload, 'attachmentId')
        const target = await this.#dependencies!.core.request<DesktopAttachmentTarget | null>(
          'thread.attachments.desktopOpenTarget',
          delivery.payload.storage === 'source_ref'
            ? { owner: 'message', threadId, attachmentRefId: attachmentId, messageId: requiredPayloadString(delivery.payload, 'sourceThreadMessageId') }
            : { threadId, attachmentId }
        )
        if (!target || target.kind !== 'file' || target.attachmentId !== attachmentId) {
          throw new Error('channel_attachment_unavailable')
        }
        const bytes = await readFile(target.path)
        if (delivery.payload.storage !== 'source_ref') verifyAttachmentBytes(delivery.payload, bytes)
        const sent = delivery.payload.attachmentKind === 'image'
          ? await managed.channel.send(delivery.chatId, { image: { source: bytes } }, replyOptions)
          : await managed.channel.send(delivery.chatId, {
              file: {
                source: bytes,
                fileName: requiredPayloadString(delivery.payload, 'fileName')
              }
            }, replyOptions)
        messageId = sent.messageId
      } else {
        const sent = await managed.channel.send(
          delivery.chatId,
          { card: deliveryCard(delivery) },
          replyOptions
        )
        messageId = sent.messageId
      }
      await this.#settleDelivery(delivery, messageId, null, displayName)
    } catch (error) {
      if (
        (delivery.deliveryKind === 'execution_console_recall'
          || (delivery.deliveryKind === 'guest_request' && delivery.payload.operation === 'recall')
          || (delivery.deliveryKind === 'project_selection'
            && projectSelectionOperation(delivery.payload) === 'recall')
          || (delivery.deliveryKind === 'queue_ack' && delivery.payload.action === 'recall'))
        && isRecallTargetRevoked(error)
      ) {
        if (delivery.deliveryKind === 'execution_console_recall' && executionAgentRunId) {
          const state = this.#executionCardStates.get(executionAgentRunId)
          this.#dependencies?.executionView?.revokeExecutionViewUrl(state?.executionViewUrl ?? null)
          this.#executionCardStates.delete(executionAgentRunId)
        }
        await this.#settleDelivery(delivery, delivery.updateMessageId ?? null, null)
        return
      }
      await this.#settleDelivery(delivery, null, error)
    }
  }

  async #settleDelivery(
    delivery: ClaimedChannelDelivery,
    messageId: string | null,
    error: unknown,
    displayName?: string
  ): Promise<void> {
    const failureCode = error ? channelFailureCode(error) : null
    const retryable = error instanceof LarkChannelError
      ? ['rate_limited', 'send_timeout', 'not_connected', 'unknown', 'upload_failed'].includes(error.code)
      : ['target_bot_not_connected', 'send_timeout', 'upload_failed'].includes(failureCode ?? '')
    const result = await this.#commandWithId(this.#hostMethod('deliveries.settle'), randomUUID(), {
      deliveryId: delivery.deliveryId,
      ...(delivery.deliveryKind === 'guest_request' && {
        guestCard: { attemptCount: delivery.attemptCount, appId: delivery.targetAppId, requestId: delivery.payload.requestId, displayName }
      }),
      workerId: HOST_WORKER_ID,
      outcome: error ? 'failed' : 'sent',
      externalDeliveryMessageId: messageId,
      externalUpdateMessageId: delivery.deliveryKind === 'execution_console_upsert'
        ? messageId
        : null,
      failureCode,
      retryable
    })
    this.#hostPump?.wake()
    const availableAt = result.payload.availableAt
    if (typeof availableAt === 'string') this.#hostPump?.wakeAt(availableAt)
  }

  async #coreSnapshot(): Promise<CoreChannelSnapshot> {
    const snapshot = await this.#dependencies!.core.request<CoreChannelSnapshot>(
      this.#method('snapshot')
    )
    if (snapshot.schemaVersion !== 2) throw new Error('Unsupported Core channel snapshot')
    return snapshot
  }

  #publicSnapshot(snapshot: CoreChannelSnapshot): ChannelSettingsSnapshot {
    // Core can publish its commit before the replacement Cookie Session is active.
    const account = this.#connectionCommit ? this.#connectionCommit.previousAccount : snapshot.account
    const connected = account?.status === 'connected'
    const published = new Set(snapshot.memberBots.filter(bot => bot.status === 'published').map(bot => bot.agentId))
    const bots = new Map<string, ChannelMemberBotView>()
    for (const bot of snapshot.memberBots) {
      bots.set(bot.agentId, {
        agentId: bot.agentId,
        publicationStatus: bot.status,
        botDisplayName: bot.botDisplayName,
        appId: bot.appId,
        managementUrl: memberBotManagementUrl(this.#profile, bot.appId),
        failureCode: this.#publicationFailures.get(bot.agentId) ?? bot.failureCode
      })
    }
    for (const intent of snapshot.publicationIntents) {
      if (
        bots.has(intent.agentId)
        || !['failed_recoverable', 'failed_unknown_remote_state'].includes(intent.state)
      ) continue
      const ownAccount = snapshot.account?.accountId === intent.accountId
      bots.set(intent.agentId, {
        agentId: intent.agentId,
        publicationStatus: 'failed',
        botDisplayName: intent.requestedAppName,
        appId: intent.remoteAppId,
        managementUrl: ownAccount && intent.remoteAppId
          ? memberBotManagementUrl(this.#profile, intent.remoteAppId)
          : null,
        failureCode: this.#publicationFailures.get(intent.agentId) ?? intent.failureCode
      })
    }
    if (this.#activeProvisioning) {
      const { agentId, stage, remoteAppId, failureCode } = this.#activeProvisioning
      const existing = bots.get(agentId)
      bots.set(agentId, {
        agentId,
        publicationStatus: stage === 'failed' || stage === 'unknown_remote_state'
          ? 'failed'
          : stage === 'completed'
            ? 'published'
            : 'provisioning',
        botDisplayName: existing?.botDisplayName ?? null,
        appId: remoteAppId ?? existing?.appId ?? null,
        managementUrl: existing?.managementUrl ?? null,
        failureCode
      })
    }
    for (const [agentId, failureCode] of this.#publicationFailures) {
      const bot = bots.get(agentId)
      bots.set(agentId, {
        agentId,
        publicationStatus: bot?.publicationStatus === 'disabled' ? 'disabled' : published.has(agentId) ? 'published' : 'failed',
        botDisplayName: bot?.botDisplayName ?? null,
        appId: bot?.appId ?? null,
        managementUrl: bot?.managementUrl ?? null,
        failureCode
      })
    }
    return this.#present({
      schemaVersion: 4,
      channels: [{
        kind: this.#profile.kind,
        displayName: this.#profile.displayName,
        hostStatus: 'ready',
        connection: {
          sessionStatus: connected ? this.#sessionStatus : account?.status === 'session_expired' ? 'invalid' : 'unknown',
          status: connected
            ? 'connected'
            : account?.status === 'session_expired'
              ? 'session_expired'
              : 'not_connected',
          account: account?.status !== 'disconnected' && account ? {
            accountId: account.accountId,
            userName: account.userName,
            ...(account.email ? { email: account.email } : {}),
            tenantName: account.tenantName,
            brand: account.brand,
            connectedAt: account.connectedAt,
            lastVerifiedAt: account.lastVerifiedAt
          } : null
        },
        memberBots: [...bots.values()].map(bot => {
          const managed = bot.appId ? this.#managedChannels.get(bot.appId) : undefined
          const connection = managed?.connection
          const failure = this.#connectionFailures.get(bot.agentId)
          const intent = latestPublicationIntent(snapshot, bot.agentId)
          const publicationNeedsAction = intent?.state === 'failed_unknown_remote_state'
            || (intent?.state === 'failed_recoverable'
              && !['version_published', 'connection_verified'].includes(intent.lastCompletedStep ?? ''))
          return { ...bot, rosterIssue: this.#rosters.issues.get(bot.agentId), publicationStatus: published.has(bot.agentId)
              ? publicationNeedsAction ? 'failed' as const : 'published' as const : bot.publicationStatus,
            failureCode: publicationNeedsAction ? intent?.failureCode ?? bot.failureCode : bot.failureCode,
            published: published.has(bot.agentId),
            connectionStatus: connection?.status ?? (failure ? 'offline' as const : 'unknown' as const),
            connectionFailureCode: connection?.failureCode ?? failure ?? null,
            connectionNeedsAttention: connection?.needsAttention ?? Boolean(failure),
            canReconcile: failure === BRAND_MOVED_FAILURE ? false
              : connection?.terminal || Boolean(failure) || bot.publicationStatus === 'failed' || publicationNeedsAction
          }
        }).sort((left, right) => left.agentId.localeCompare(right.agentId)),
        pendingBindingCount: snapshot.pendingBindingCount,
        bindingIssueCount: snapshot.bindingIssueCount
      }],
      pendingBindingCount: snapshot.pendingBindingCount,
      bindingIssueCount: snapshot.bindingIssueCount,
      activeQrAttempt: this.#activeQrAttempt ? structuredClone(this.#activeQrAttempt) : null,
      activeProvisioning: this.#activeProvisioning
        ? structuredClone(this.#activeProvisioning)
        : null
    })
  }

  // Shared failure codes and copy leave this instance under its own provider name.
  #present(snapshot: ChannelSettingsSnapshot): ChannelSettingsSnapshot {
    const text = (value: string): string => presentProviderMessage(this.#profile, value)
    const code = (value: string | null): string | null => value === null ? null : text(value)
    const provisioning = snapshot.activeProvisioning
    return {
      ...snapshot,
      channels: snapshot.channels.map(provider => ({
        ...provider,
        memberBots: provider.memberBots.map(bot => ({ ...bot, failureCode: code(bot.failureCode) }))
      })),
      activeQrAttempt: snapshot.activeQrAttempt
        ? { ...snapshot.activeQrAttempt, detail: text(snapshot.activeQrAttempt.detail) }
        : null,
      activeProvisioning: provisioning
        ? { ...provisioning, detail: text(provisioning.detail), failureCode: code(provisioning.failureCode) }
        : null
    }
  }

  async #translated<T>(operation: () => Promise<T>): Promise<T> {
    try { return await operation() } catch (error) { throw presentProviderError(this.#profile, error) }
  }

  #method<Name extends ProviderChannelRequest>(name: Name) {
    return `${this.#profile.methodPrefix}${name}` as const
  }

  #hostMethod<Name extends HostBoundChannelRequest>(name: Name) {
    return `${this.#profile.hostMethodPrefix}${name}` as const
  }

  async #command(method: Parameters<CoreClient['request']>[0], command: object): Promise<StoredCommandResult> {
    return this.#commandWithId(method, randomUUID(), command)
  }

  async #commandWithId(
    method: Parameters<CoreClient['request']>[0],
    commandId: string,
    command: object,
    throwOnRejected = true
  ): Promise<StoredCommandResult> {
    const result = await this.#dependencies!.core.request<StoredCommandResult>(method, {
      commandId,
      command
    })
    if (throwOnRejected && result.status === 'rejected') {
      throw Object.assign(new Error(commandFailureMessage(result)), { code: result.code })
    }
    return result
  }

  #enqueueExecutionCard<T>(agentRunId: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.#executionCardTails.get(agentRunId) ?? Promise.resolve()
    const result = previous.catch(() => undefined).then(operation)
    const tail = result.then(() => undefined, () => undefined)
    this.#executionCardTails.set(agentRunId, tail)
    void tail.finally(() => {
      if (this.#executionCardTails.get(agentRunId) === tail) {
        this.#executionCardTails.delete(agentRunId)
      }
    })
    return result
  }

  #executionCardStateForMessage(
    targetAppId: string,
    externalMessageId: string | null | undefined
  ): ExecutionCardPresentationState | null {
    if (!externalMessageId) return null
    return [...this.#executionCardStates.values()].find((state) => (
      state.targetAppId === targetAppId && state.externalMessageId === externalMessageId
    )) ?? null
  }

  async #emit(): Promise<ChannelSettingsSnapshot> {
    const snapshot = await this.get()
    for (const listener of this.#listeners) listener(structuredClone(snapshot))
    return snapshot
  }

  #finishQr(): void {
    this.#activeQrAbort = null
    this.#activeQrAttempt = null
  }

  #failQr(error: unknown): void {
    this.#activeQrAbort = null
    if (!this.#activeQrAttempt) return
    const code = channelFailureCode(error)
    const timedOut = ['feishu_login_timeout', 'feishu_login_scan_timeout', 'feishu_login_handoff_timeout',
      'feishu_login_identity_timeout', 'feishu_request_timeout'].includes(code)
    this.#activeQrAttempt = {
      ...this.#activeQrAttempt,
      stage: code === 'feishu_login_expired' ? 'expired' : timedOut ? 'awaiting_refresh' : 'failed',
      qrDataUrl: null,
      expiresAt: null,
      waitUntil: null,
      detail: timedOut ? '请刷新二维码后继续扫码。' : channelFailureDetail(error)
    }
    void this.#emit()
  }

  #requireHost(): void {
    if (!this.#dependencies) throw new Error('飞书渠道宿主不可用。')
  }
}

function unavailableSnapshot(profile: ChannelProviderProfile): ChannelSettingsSnapshot {
  return {
    schemaVersion: 4,
    channels: [{
      kind: profile.kind,
      displayName: profile.displayName,
      hostStatus: 'unavailable',
      connection: { status: 'not_connected', account: null },
      memberBots: [],
      pendingBindingCount: 0,
      bindingIssueCount: 0
    }],
    pendingBindingCount: 0,
    bindingIssueCount: 0,
    activeQrAttempt: null,
    activeProvisioning: null
  }
}

function memberBotManagementUrl(profile: ChannelProviderProfile, appId: string): string | null {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(appId)) return null
  return `${profile.login.domains.defaultOrigin}/app/${encodeURIComponent(appId)}/baseinfo`
}

function memberCredentialRef(kind: ChannelProviderProfile['kind'], agentId: string): string {
  return `${kind}-member-${createHash('sha256').update(agentId).digest('hex').slice(0, 32)}`
}

function digest(value: string): `sha256:${string}` {
  return `sha256:${createHash('sha256').update(value).digest('hex')}`
}

function messageDiagnostic(
  managed: Pick<ManagedChannel, 'agentId' | 'appId'>,
  message: Pick<NormalizedMessage, 'messageId' | 'chatId'>
): Record<string, string> {
  return {
    appIdDigest: digest(managed.appId),
    agentId: managed.agentId,
    eventType: 'im.message.receive_v1',
    messageIdDigest: digest(message.messageId),
    chatIdDigest: digest(message.chatId)
  }
}

function safeDiagnosticReason(value: string): string {
  return value.replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 96) || 'unknown'
}

function logFeishuBotDiagnostic(
  stage: string,
  fields: Readonly<Record<string, string>>
): void {
  console.info(`[feishu.bot.${stage}] ${JSON.stringify(fields)}`)
}

// Namespaced by provider, matching Core's `<provider>-user` digest check.
function userIdDigest(provider: OpenPlatformProviderKind, userId: string): `sha256:${string}` {
  return digest(`${provider}-user\0${userId}`)
}

function accountIdForIdentity(identity: FeishuDeveloperIdentity): `sha256:${string}` {
  return digest(`${identity.brand}\0${identity.tenantId}\0${identity.userId}`)
}

function feishuConnectionAccount(provider: OpenPlatformProviderKind, identity: FeishuDeveloperIdentity): {
  accountId: `sha256:${string}`
  userIdDigest: `sha256:${string}`
  tenantId: string
  userName: string
  email: string | null
  tenantName: string
  brand: 'feishu' | 'lark'
} {
  return {
    accountId: accountIdForIdentity(identity),
    userIdDigest: userIdDigest(provider, identity.userId),
    tenantId: identity.tenantId,
    userName: identity.userName,
    email: identity.email ?? null,
    tenantName: identity.tenantName,
    brand: identity.brand
  }
}

function sessionRevisionFrom(result: StoredCommandResult): number {
  const payload = result.payload
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('channel_developer_session_response_invalid')
  }
  const revision = (payload as Record<string, unknown>).sessionRevision
  if (!Number.isSafeInteger(revision) || Number(revision) < 1) {
    throw new Error('channel_developer_session_response_invalid')
  }
  return Number(revision)
}

function pendingFeishuConnection(
  service: FeishuDeveloperSessionService
): ReturnType<NonNullable<FeishuDeveloperSessionService['pendingConnection']>> {
  if (!service.pendingConnection) throw new Error('feishu_login_pending_session_missing')
  return service.pendingConnection()
}

async function activatePendingFeishuLogin(
  service: FeishuDeveloperSessionService,
  revision: number
): Promise<void> {
  if (!service.activatePendingLogin) throw new Error('feishu_login_pending_session_missing')
  await service.activatePendingLogin(revision)
}

function latestPublicationIntent(
  snapshot: CoreChannelSnapshot,
  agentId: string
): CoreChannelSnapshot['publicationIntents'][number] | null {
  return snapshot.publicationIntents.filter(intent => intent.agentId === agentId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null
}

function stableCommandId(...parts: string[]): string {
  const hex = createHash('sha256').update(parts.join('\0')).digest('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

function feishuRosterAccessIssue(error: unknown): 'credentials' | 'permission' | undefined {
  const failure = error as { code?: unknown; response?: { status?: number; data?: { code?: unknown } } } | null
  const status = failure?.response?.status
  const tokenCode = error instanceof Error ? /failed to get (?:tenant|app)_access_token, code: (\d+)/u.exec(error.message)?.[1] : undefined
  const code = Number(failure?.response?.data?.code ?? tokenCode ?? failure?.code)
  if (status === 401 || [10005, 10015, 20013, 99991663, 99991664, 99991665, 99991668].includes(code)) return 'credentials'
  if (status === 403 || code === 99991672) return 'permission'
}

function channelFailureCode(error: unknown): string {
  if (error instanceof LarkChannelError) return error.code
  if (error instanceof Error && /^[a-z][a-z0-9_.-]{1,80}$/i.test(error.message)) return error.message
  return 'unknown'
}

function recoverableProvisioningDetail(failureCode: string, hasRemoteApp: boolean): string {
  if (!hasRemoteApp) {
    return failureCode === 'feishu_connection_error'
      ? '飞书连接异常；尚未创建队员应用，可以稍后重试。'
      : '发布尚未完成；排除问题后可以安全重试。'
  }
  if ([
    'feishu_console_event_verification_failed',
    'feishu_console_scope_update_verification_failed',
    'feishu_console_scope_verification_failed',
    'feishu_console_callback_verification_failed'
  ].includes(failureCode)) {
    return '飞书在线配置在本次等待窗口内仍未确认生效；原应用已保留，可以稍后继续核对。'
  }
  if (failureCode === 'feishu_connection_error') {
    return '飞书连接异常；原应用已保留，可以安全重试核对，不会创建第二个应用。'
  }
  return '已保留这名队员的原应用；可以安全重试核对和恢复，不会创建第二个应用。'
}

function channelFailureDetail(error: unknown): string {
  const code = channelFailureCode(error)
  const loginDetail = feishuLoginFailureDetail(code)
  if (loginDetail) return loginDetail
  const details: Record<string, string> = {
    feishu_developer_session_expired: '飞书开发者会话已过期，请重新登录。',
    feishu_developer_identity_changed: '飞书账号或企业身份已变化，请重新连接。',
    feishu_connection_error: '飞书连接异常，请稍后重试。',
    feishu_console_event_verification_failed:
      '飞书事件与长连接配置尚未确认生效；原应用已保留，可以稍后继续核对。',
    feishu_console_scope_update_verification_failed:
      '飞书消息权限尚未确认生效；原应用已保留，可以稍后继续核对。',
    feishu_console_scope_verification_failed:
      '飞书消息权限尚未确认生效；原应用已保留，可以稍后继续核对。',
    feishu_console_callback_verification_failed:
      '飞书回调与长连接配置尚未确认生效；原应用已保留，可以稍后继续核对。',
    feishu_console_version_not_published:
      '飞书应用版本尚未确认发布；原应用已保留，可以稍后继续核对。',
    feishu_console_remote_app_unavailable:
      '原飞书应用已删除或当前账号无权访问，无法按原 App ID 重试。'
  }
  if (details[code]) return details[code]
  return code === 'unknown'
    ? '飞书操作失败，请关闭后重试。'
    : `飞书操作失败（${code}），请关闭后重试。`
}

function canonicalInboundBody(
  message: NormalizedMessage,
  expectedBotNames: ReadonlySet<string>
): string {
  let body = message.content
  // The SDK represents rich-post image nodes as Markdown even though the same
  // image is already delivered through the structured resource list.
  for (const resource of message.resources) {
    if (resource.type === 'image') {
      body = body.replaceAll(`![image](${resource.fileKey})`, '')
    }
  }
  for (const mention of message.mentions) {
    // The SDK strips its own Bot's placeholder in text messages, but a rich-post
    // `at` node can already be rendered as @name before that stripping pass.
    // Remove one occurrence for every target Bot, including the receiving Bot.
    if (!mention.name || !expectedBotNames.has(mention.name)) continue
    const token = `@${mention.name}`
    const index = body.indexOf(token)
    if (index >= 0) body = `${body.slice(0, index)}${body.slice(index + token.length)}`
  }
  return body.replace(/[ \t]+/gu, ' ').replace(/^\s+|\s+$/gu, '')
}

function commandFailureMessage(result: StoredCommandResult): string {
  const message = result.payload.message
  return typeof message === 'string' ? message : result.code
}

function stringPayload(result: StoredCommandResult, key: string): string {
  const value = result.payload[key]
  if (typeof value !== 'string' || value.length === 0) throw new Error(`Core omitted ${key}`)
  return value
}

function numberPayload(result: StoredCommandResult, key: string): number {
  const value = result.payload[key]
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new Error(`Core omitted ${key}`)
  return value
}

function requiredPayloadString(payload: Record<string, unknown>, key: string): string {
  const value = payload[key]
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`channel_delivery_${key}_invalid`)
  }
  return value
}

function requiredPayloadNumber(payload: Record<string, unknown>, key: string): number {
  const value = payload[key]
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`channel_delivery_${key}_invalid`)
  }
  return value
}

function verifyAttachmentBytes(payload: Record<string, unknown>, bytes: Buffer): void {
  const expectedSize = requiredPayloadNumber(payload, 'size')
  const expectedDigest = requiredPayloadString(payload, 'contentDigest')
  const actualDigest = `sha256:${createHash('sha256').update(bytes).digest('hex')}`
  if (bytes.byteLength !== expectedSize || actualDigest !== expectedDigest) {
    throw new Error('channel_attachment_integrity_mismatch')
  }
}

function isRecallTargetRevoked(error: unknown): boolean {
  if (error instanceof LarkChannelError) return error.code === 'target_revoked'
  if (!isRecord(error)) return false
  const response = isRecord(error.response) ? error.response : null
  const responseData = response && isRecord(response.data) ? response.data : null
  const directData = isRecord(error.data) ? error.data : null
  const status = response?.status ?? error.status
  const code = responseData?.code ?? directData?.code ?? error.code
  return status === 404 || code === 230020 || code === 230017
}

function arrayPayload(result: StoredCommandResult, key: string): string[] {
  const value = result.payload[key]
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    throw new Error(`Core omitted ${key}`)
  }
  return value
}

type ExternalMessageNormalization = {
  messageId: string
  botIdentity?: BotIdentity
  mentions?: Array<{
    key?: string
    id?: string | { open_id?: string; user_id?: string; union_id?: string }
    id_type?: string
    name?: string
    tenant_key?: string
  }>
}

async function externalMessageBody(
  messageType: string | undefined,
  encoded: string | undefined,
  normalization: ExternalMessageNormalization
): Promise<string> {
  if (!encoded) return '[引用消息无可读文本]'
  if (messageType === 'text' || messageType === 'post') {
    const mentions = (normalization.mentions ?? []).flatMap((mention) => {
      if (!mention.key || !mention.id) return []
      const id = typeof mention.id === 'string'
        ? mention.id_type === 'user_id'
          ? { user_id: mention.id }
          : mention.id_type === 'union_id'
            ? { union_id: mention.id }
            : { open_id: mention.id }
        : mention.id
      return [{
        key: mention.key,
        id,
        name: mention.name,
        tenant_key: mention.tenant_key
      }]
    })
    const event: RawMessageEvent = {
      sender: { sender_id: {} },
      message: {
        message_id: normalization.messageId,
        chat_id: 'external_quote',
        chat_type: 'p2p',
        message_type: messageType,
        content: encoded,
        mentions
      }
    }
    const normalized = await normalize(event, {
      botIdentity: normalization.botIdentity ?? {
        openId: 'external_quote',
        name: 'Rovai'
      },
      stripBotMentions: false
    })
    return normalized.content || (messageType === 'post' ? '[富文本消息]' : '[引用消息无可读文本]')
  }
  try {
    JSON.parse(encoded)
  } catch {
    return encoded.slice(0, 8_000)
  }
  return `[${messageType || '消息'}]`
}

function externalAttachmentSummaries(
  messageType: string | undefined,
  encoded: string | undefined
): Array<{ name: string; mediaType: string | null }> {
  if (!['image', 'file', 'audio', 'media', 'sticker'].includes(messageType ?? '')) return []
  let name = messageType || '附件'
  if (encoded) {
    try {
      const parsed = JSON.parse(encoded) as Record<string, unknown>
      if (typeof parsed.file_name === 'string') name = parsed.file_name
    } catch { /* deterministic fallback */ }
  }
  return [{ name, mediaType: messageType ?? null }]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

type ProjectCardAction = {
  pendingBindingId: string
  expectedVersion: number
  nonce: string
  action: 'bind' | 'quick_chat' | 'cancel' | 'refresh'
  projectId: string | null
}

type ExecutionConsoleCardActionName = 'execution_recent_output' | 'execution_stop'

type ExecutionConsoleCardAction =
  | { action: 'execution_recent_output'; agentRunId: string; visible: boolean }
  | { action: 'execution_stop'; agentRunId: string }

type ProjectCardOption = {
  projectId: string
  displayName: string
}

type ProjectSelectionOperation = 'send' | 'update' | 'recall'

function projectCardActionResponse(result: StoredCommandResult): FeishuCardActionResponse {
  if (result.code === 'channel.binding.owner_required') {
    return { toast: { type: 'warning', content: '仅 Rovai Owner 可以选择项目' } }
  }
  if (result.code === 'channel.project_unavailable') {
    return { toast: { type: 'warning', content: '该项目已不可用，请重新选择' } }
  }
  if (result.code === 'channel.binding.refreshed') {
    return { toast: { type: 'info', content: '项目列表已更新' } }
  }
  if (result.code === 'channel.binding.cancelled') {
    return { toast: { type: 'info', content: '已取消项目选择' } }
  }
  if (result.code === 'channel.binding.resolved') {
    return { toast: {
      type: 'success',
      content: result.payload.executionScopeKind === 'quick_chat'
        ? '已开始快速对话，正在处理消息'
        : '项目已绑定，正在处理消息'
    } }
  }
  if (result.code === 'channel.binding.expired'
    || result.code === 'channel.binding.not_found'
    || result.code === 'channel.binding.stale_card'
    || result.code === 'channel.binding.invalid_nonce'
    || result.code === 'channel.binding.callback_app_mismatch'
    || result.code === 'channel.binding.already_resolved') {
    return { toast: { type: 'info', content: '该项目选择已完成或卡片已过期' } }
  }
  return { toast: { type: 'error', content: '创建失败，请重试' } }
}

function executionConsoleCardActionResponse(
  result: string | ExecutionConsoleCardActionName
): FeishuCardActionResponse {
  if (result === 'channel.execution_console.owner_required') {
    return { toast: { type: 'warning', content: '无权限' } }
  }
  if (result === 'stale'
    || result === 'channel.execution_console.not_found'
    || result === 'channel.execution_console.stale_card'
    || result === 'channel.execution_console.callback_app_mismatch') {
    return { toast: { type: 'info', content: '执行记录状态已更新，请重新操作' } }
  }
  return { toast: { type: 'error', content: '执行记录更新失败，请重试' } }
}

function executionTerminalStatus(
  value: unknown
): 'succeeded' | 'failed' | 'cancelled' | null {
  return value === 'succeeded' || value === 'failed' || value === 'cancelled'
    ? value
    : null
}

function projectSelectionOperation(payload: Record<string, unknown>): ProjectSelectionOperation {
  return payload.operation === 'update'
    ? 'update'
    : payload.operation === 'recall'
      ? 'recall'
      : 'send'
}

function projectCardAction(value: unknown, selectedOption?: string): ProjectCardAction | null {
  if (!isRecord(value)) return null
  const action = value.rovaiAction === 'bind_project'
    ? 'bind'
    : value.rovaiAction === 'start_quick_chat'
      ? 'quick_chat'
      : value.rovaiAction === 'cancel_binding'
        ? 'cancel'
        : value.rovaiAction === 'refresh_projects'
          ? 'refresh'
          : null
  if (!action
    || typeof value.pendingBindingId !== 'string'
    || typeof value.nonce !== 'string'
    || typeof value.expectedVersion !== 'number'
    || !Number.isSafeInteger(value.expectedVersion)
    || value.expectedVersion < 1) return null
  const projectId = typeof selectedOption === 'string' && selectedOption.trim().length > 0
    ? selectedOption
    : typeof value.projectId === 'string'
      ? value.projectId
      : null
  if (action === 'bind' && !projectId) return null
  if (action === 'quick_chat' && projectId !== null) return null
  return {
    pendingBindingId: value.pendingBindingId,
    expectedVersion: value.expectedVersion,
    nonce: value.nonce,
    action,
    projectId
  }
}

function executionConsoleCardAction(value: unknown): ExecutionConsoleCardAction | null {
  if (!isRecord(value)) return null
  if (typeof value.agentRunId !== 'string' || value.agentRunId.trim().length === 0) return null
  if (value.action === 'execution_recent_output' && typeof value.visible === 'boolean') {
    return { action: value.action, agentRunId: value.agentRunId, visible: value.visible }
  }
  if (value.action === 'execution_stop') {
    return { action: value.action, agentRunId: value.agentRunId }
  }
  return null
}

function projectCardOptions(value: unknown): ProjectCardOption[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!isRecord(item)
      || typeof item.projectId !== 'string'
      || typeof item.displayName !== 'string') return []
    return [{ projectId: item.projectId, displayName: item.displayName }]
  })
}

function projectSelectionCard(input: {
  pendingBindingId: string
  conversationKind: 'group' | 'topic'
  expectedVersion: number
  nonce: string
  projectOptions: ProjectCardOption[]
  notice?: 'project_unavailable' | 'moved_to_conversation'
}): Record<string, unknown> {
  const actionValue = (rovaiAction: string, projectId?: string): Record<string, unknown> => ({
    rovaiAction,
    pendingBindingId: input.pendingBindingId,
    expectedVersion: input.expectedVersion,
    nonce: input.nonce,
    ...(projectId ? { projectId } : {})
  })
  const projectSelector = input.projectOptions.length > 0
    ? {
        tag: 'select_static',
        type: 'default',
        width: 'fill',
        placeholder: { tag: 'plain_text', content: '选择项目' },
        options: input.projectOptions.map((project) => ({
          text: {
            tag: 'plain_text',
            content: boundedPlainText(project.displayName, 48)
          },
          value: project.projectId
        })),
        behaviors: [{
          type: 'callback',
          value: actionValue('bind_project')
        }]
      }
    : null
  const scope = input.conversationKind === 'topic' ? '话题' : '群聊'
  const scopeCopy = [
    '选择一个项目，或直接开始快速对话。',
    `选择项目后，这个${scope}之后都会使用该项目；快速对话不绑定项目。`
  ]
  const notice = input.notice === 'project_unavailable'
    ? '刚才选择的项目已不可用，项目列表已经更新。'
    : input.notice === 'moved_to_conversation'
      ? '项目选择已移至当前会话，请在这里继续。'
      : null
  return {
    schema: '2.0',
    config: { update_multi: true },
    header: {
      title: { tag: 'plain_text', content: '选择 Rovai 项目' },
      template: input.notice ? 'orange' : 'blue'
    },
    body: {
      elements: [
        {
          tag: 'markdown',
          content: [
            notice,
            ...scopeCopy,
            input.projectOptions.length === 0
              ? '当前没有可用项目。可以直接开始快速对话，或在 Rovai 创建或打开一个项目后刷新。'
              : null
          ].filter(Boolean).join('\n\n')
        },
        ...(projectSelector ? [projectSelector] : []),
        {
          tag: 'column_set',
          horizontal_spacing: '8px',
          columns: [
            { text: '开始快速对话', action: 'start_quick_chat', type: 'primary' },
            { text: '刷新项目', action: 'refresh_projects', type: 'default' }
          ].map((button) => ({
            tag: 'column',
            width: 'weighted',
            weight: 1,
            elements: [{
              tag: 'button',
              text: { tag: 'plain_text', content: button.text },
              type: button.type,
              width: 'fill',
              behaviors: [{ type: 'callback', value: actionValue(button.action) }]
            }]
          }))
        }
      ]
    }
  }
}

function boundedPlainText(value: string, maxCharacters: number): string {
  const characters = Array.from(value.trim())
  return characters.length <= maxCharacters
    ? characters.join('')
    : `${characters.slice(0, maxCharacters - 1).join('')}…`
}

function deliveryCard(delivery: ClaimedChannelDelivery): Record<string, unknown> {
  if (delivery.deliveryKind === 'project_selection') {
    const conversationKind = delivery.payload.conversationKind === 'topic' ? 'topic' : 'group'
    const notice = delivery.payload.notice === 'project_unavailable'
      || delivery.payload.notice === 'moved_to_conversation'
        ? delivery.payload.notice
        : undefined
    return projectSelectionCard({
      pendingBindingId: String(delivery.payload.pendingBindingId ?? ''),
      conversationKind,
      expectedVersion: Number(delivery.payload.expectedVersion ?? 1),
      nonce: String(delivery.payload.nonce ?? ''),
      projectOptions: projectCardOptions(delivery.payload.projectOptions),
      ...(notice ? { notice } : {})
    })
  }
  const text = typeof delivery.payload.text === 'string' ? delivery.payload.text : ''
  if (!['queue_ack', 'attention'].includes(delivery.deliveryKind)) {
    throw new Error('channel_delivery_card_kind_invalid')
  }
  const title = delivery.deliveryKind === 'attention'
    ? 'Rovai 需要你确认'
    : 'Rovai 已接收'
  return {
    schema: '2.0',
    config: { update_multi: true },
    header: {
      title: { tag: 'plain_text', content: title },
      template: delivery.deliveryKind === 'attention'
          ? 'orange'
          : 'blue'
    },
    body: {
      elements: [{ tag: 'markdown', content: text || '状态已更新' }]
    }
  }
}

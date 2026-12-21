import { createHash } from 'node:crypto'
import { mkdtemp, rename, rm, writeFile, readFile, access } from 'node:fs/promises'
import { PassThrough, Readable } from 'node:stream'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  createLarkChannel,
  Client,
  DefaultCache,
  Domain,
  LarkChannelError,
  LoggerLevel,
  normalize,
  type RawMessageEvent
} from '@larksuiteoapi/node-sdk'
import { describe, expect, it, vi } from 'vitest'
import type { AgentRunExecutionEvidenceView } from '@contracts'
import { ChannelHostLifecycle } from './channel-host-lifecycle'
import { FEISHU_PROVIDER_PROFILE, LARK_PROVIDER_PROFILE } from './channel-provider-profile'
import {
  ChannelSettingsService,
  feishuMemberBotWelcomeCard,
  type ChannelHostDependencies
} from './channel-settings'
import type {
  ChannelCredentialStore,
  FeishuAppCredential
} from './channel-credential-store'
import type {
  FeishuDeveloperIdentity,
  FeishuDeveloperSessionInspection
} from './feishu-developer-session'
import type { FeishuMemberBotProvisioner } from './feishu-member-bot-provisioner'
import type { PendingFeishuAttachments } from './feishu-inbound-attachments'

function channelCore(
  handler: (method: string, params: unknown) => unknown | Promise<unknown>
): ChannelHostDependencies['core'] {
  // Model the local write/read contract: publication now observes its binding
  // through snapshot before connecting, instead of issuing a second upsert.
  const bots = new Map<string, Record<string, unknown>>()
  const intents = new Map<string, Record<string, unknown>>()
  return {
    request: async (method: string, params: unknown) => {
      const result = await handler(method, params)
      const command = (params as { command?: Record<string, unknown> } | undefined)?.command
      if (command && (result as { status?: string })?.status === 'applied') {
        if (method.endsWith('memberBot.upsert')) bots.set(String(command.agentId), {
          ...command, brand: method.includes('.lark.') ? 'lark' : 'feishu', status: 'published',
          botDisplayName: command.botDisplayName, failureCode: null, version: 1, ownerIdentityStatus: 'verified'
        })
        if (method.endsWith('publicationIntent.create')) intents.set(String(command.publicationIntentId), {
          ...command, state: 'created', version: 1, remoteAppId: null, credentialRef: null,
          lastCompletedStep: null, failureCode: null, createdAt: '2026-11-13', updatedAt: '2026-11-13'
        })
        const intent = intents.get(String(command.publicationIntentId))
        if (intent && method.endsWith('publicationIntent.advance')) Object.assign(intent, command, { version: Number(command.expectedVersion) + 1 })
        if (intent && method.endsWith('publicationIntent.storeCredential')) Object.assign(intent, {
          state: 'credentials_read', lastCompletedStep: 'credentials_read', remoteAppId: command.remoteAppId,
          credentialRef: command.credentialRef, version: Number(command.expectedIntentVersion) + 1
        })
      }
      if (method.endsWith('.snapshot') && result && typeof result === 'object') {
        const snapshot = result as Record<string, unknown>
        const rows = snapshot.memberBots as Array<Record<string, unknown>>
        const existing = new Set(rows.map(bot => String(bot.agentId)))
        const stored = snapshot.publicationIntents as Array<Record<string, unknown>>
        const known = new Set(stored.map(intent => String(intent.publicationIntentId)))
        return { ...snapshot,
          memberBots: [...rows.map(bot => {
            const saved = bots.get(String(bot.agentId))
            return saved?.appId === bot.appId && saved?.credentialRef === bot.credentialRef
              ? { ...bot, ownerIdentityStatus: 'verified' } : bot
          }), ...[...bots.values()].filter(bot => !existing.has(String(bot.agentId)))],
          publicationIntents: [...stored, ...[...intents.values()].filter(intent => !known.has(String(intent.publicationIntentId)))]
        }
      }
      return result
    }
  } as ChannelHostDependencies['core']
}

function consoleCommandEvidence(agentRunId: string): AgentRunExecutionEvidenceView[] {
  return [{
    id: `evidence-${agentRunId}`,
    agentRunId,
    executionEpoch: 1,
    sequence: 1,
    eventType: 'activity.completed',
    kind: 'command',
    phase: 'completed',
    payload: { item: {
      type: 'commandExecution', command: 'pnpm test', status: 'completed',
      aggregatedOutput: 'tests passed\nAuthorization: Bearer private-stdout-token'
    } },
    contentBlobId: null,
    contentByteCount: 0,
    isTruncated: false,
    occurredAt: '2026-08-28T00:00:01Z',
    canonical: null
  }]
}

function memoryCredentialStore(
  initial: Record<string, FeishuAppCredential> = {},
  providerOf: (credentialRef: string) => 'feishu' | 'lark' = () => 'feishu'
): ChannelCredentialStore & { values: Map<string, FeishuAppCredential> } {
  const values = new Map(Object.entries(initial))
  const store = {
    values,
    async read(credentialRef: string) {
      return values.get(credentialRef) ?? null
    },
    async write(credentialRef: string, credential: FeishuAppCredential) {
      values.set(credentialRef, structuredClone(credential))
    },
    async delete(credentialRef: string) {
      values.delete(credentialRef)
    },
    async listPublished() {
      return [...values].map(([credentialRef, credential]) => ({
        agentId: credentialRef,
        credentialRef,
        provider: providerOf(credentialRef),
        remoteAppId: credential.appId,
        credential,
        revision: 1
      }))
    }
  }
  return store
}

function coreSnapshot(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const snapshot = {
    schemaVersion: 2,
    account: null,
    memberBots: [],
    publicationIntents: [],
    pendingBindingCount: 0,
    bindingIssueCount: 0,
    transportConversations: [],
    pendingAggregates: [],
    ...overrides
  }
  return {
    ...snapshot,
    memberBots: (snapshot.memberBots as Array<Record<string, unknown>>).map((bot) => ({
      ownerIdentityStatus: 'unverified',
      ...bot
    }))
  }
}

function identity(overrides: Partial<FeishuDeveloperIdentity> = {}): FeishuDeveloperIdentity {
  return {
    brand: 'feishu',
    userId: 'owner-user-id',
    userName: 'Murray',
    email: 'murray@example.com',
    tenantId: 'tenant-1',
    tenantName: '星海科技',
    ...overrides
  }
}

function connectedAccount(value = identity()): Record<string, unknown> {
  const digest = (input: string): string => `sha256:${createHash('sha256').update(input).digest('hex')}`
  return {
    accountId: digest(`${value.brand}\0${value.tenantId}\0${value.userId}`),
    userIdDigest: digest(`feishu-user\0${value.userId}`),
    tenantId: value.tenantId,
    userName: value.userName,
    email: value.email ?? null,
    tenantName: value.tenantName,
    brand: value.brand,
    status: 'connected',
    version: 1,
    connectedAt: '2026-08-27T00:00:00Z',
    lastVerifiedAt: '2026-08-27T00:00:00Z'
  }
}

function developerSession(value = identity()): NonNullable<ChannelHostDependencies['developerSession']> & {
  inspect: ReturnType<typeof vi.fn>
  disconnect: ReturnType<typeof vi.fn>
} {
  return {
    beginLogin: vi.fn(async () => value),
    pendingConnection: vi.fn(() => ({ identity: value, session: { cookies: [] } })),
    activatePendingLogin: vi.fn(async () => undefined),
    discardPendingLogin: vi.fn(async () => value),
    inspect: vi.fn(async () => ({ status: 'valid' as const, identity: value })),
    requireExpectedIdentity: vi.fn(async () => value),
    disconnect: vi.fn(async () => undefined)
  }
}

function presentAgent(
  agentId = 'agent-a',
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    agentId,
    displayName: '审阅员',
    avatarRef: null,
    accent: null,
    teamRole: '代码审阅',
    professionalResponsibilities: '',
    personalityTraits: [],
    workingPrinciples: '',
    growthTopic: '',
    defaultCapabilities: [],
    presence: 'present',
    runtimeConfiguration: null,
    runtimeReadiness: { status: 'ready', blockers: [] },
    memberOrder: 0,
    version: 1,
    createdAt: '2026-08-27T00:00:00Z',
    updatedAt: '2026-08-27T00:00:00Z',
    removedAt: null,
    ...overrides
  }
}

function fakeCreateChannel(): NonNullable<ChannelHostDependencies['createChannel']> {
  return vi.fn(() => ({
    botIdentity: { openId: 'bot-open-id', name: '审阅员' },
    on: vi.fn(() => () => undefined),
    connect: vi.fn(async () => undefined),
    disconnect: vi.fn(async () => undefined),
    rawClient: {
      im: { v1: { message: {
        create: vi.fn(async () => ({ code: 0, data: { message_id: 'om_welcome' } }))
      } } }
    }
  })) as unknown as NonNullable<ChannelHostDependencies['createChannel']>
}

function controlledChannels(identities: Record<string, { openId: string; name: string }>): {
  createChannel: NonNullable<ChannelHostDependencies['createChannel']>
  handlers: Map<string, (event: unknown) => unknown | Promise<unknown>>
  send: ReturnType<typeof vi.fn>
  updateCard: ReturnType<typeof vi.fn>
  recallMessage: ReturnType<typeof vi.fn>
  createMessage: ReturnType<typeof vi.fn>
  replyMessage: ReturnType<typeof vi.fn>
  getMessage: ReturnType<typeof vi.fn>
  getResource: ReturnType<typeof vi.fn>
  getChatMode: ReturnType<typeof vi.fn>
  getMembers: ReturnType<typeof vi.fn>
  isInChat: Map<string, ReturnType<typeof vi.fn>>
} {
  const handlers = new Map<string, (event: unknown) => unknown | Promise<unknown>>()
  const send = vi.fn(async () => ({ messageId: 'om_sent' }))
  const updateCard = vi.fn(async () => undefined)
  const recallMessage = vi.fn(async () => undefined)
  const createMessage = vi.fn(async () => ({ code: 0, data: { message_id: 'om_output' } }))
  const replyMessage = vi.fn(async () => ({ code: 0, data: { message_id: 'om_output_reply' } }))
  const getMessage = vi.fn(async () => ({ code: 0, data: { items: [] as unknown[] } }))
  const getResource = vi.fn(async () => ({ getReadableStream: () => Readable.from(['resource']) }))
  const getChatMode = vi.fn(async (_chatId: string): Promise<'p2p' | 'group' | 'topic'> => 'group')
  const getMembers = vi.fn(async () => ({ code: 0, data: { items: [] } }))
  const isInChat = new Map<string, ReturnType<typeof vi.fn>>()
  const createChannel = vi.fn((options: { appId: string }) => {
    const observeMembership = vi.fn(async () => ({ code: 0, data: { is_in_chat: true } }))
    isInChat.set(options.appId, observeMembership)
    return {
      botIdentity: identities[options.appId],
      on: (event: string, handler: (value: unknown) => unknown | Promise<unknown>) => {
        handlers.set(`${options.appId}:${event}`, handler)
        return () => handlers.delete(`${options.appId}:${event}`)
      },
      connect: vi.fn(async () => undefined),
      disconnect: vi.fn(async () => undefined),
      send,
      updateCard,
      recallMessage,
      getChatMode,
      getChatInfo: vi.fn(async (chatId: string) => ({ name: '测试群', chatType: await getChatMode(chatId) })),
      rawClient: {
        im: { v1: {
          message: { create: createMessage, reply: replyMessage, get: getMessage },
          messageResource: { get: getResource },
          chatMembers: {
            get: getMembers,
            isInChat: observeMembership
          }
        } }
      }
    }
  }) as unknown as NonNullable<ChannelHostDependencies['createChannel']>
  return {
    createChannel,
    handlers,
    send,
    updateCard,
    recallMessage,
    createMessage,
    replyMessage,
    getMessage,
    getResource,
    getChatMode,
    getMembers,
    isInChat
  }
}

function inertInterval(): Pick<ChannelHostDependencies, 'setTimeout' | 'clearTimeout'> {
  return {
    setTimeout: vi.fn(() => ({ unref() {} })) as unknown as typeof globalThis.setTimeout,
    clearTimeout: vi.fn() as unknown as typeof globalThis.clearTimeout
  }
}

function normalizedMessage(input: {
  messageId: string
  chatId?: string
  chatType?: 'p2p' | 'group'
  senderUserId: string
  senderOpenId?: string
  senderUnionId?: string
  omitSenderUserId?: boolean
  content: string
  rawContentType?: string
  rawEncodedContent?: string
  resources?: Array<{ fileKey: string; fileName: string; type: string }>
  mentions?: Array<{ key: string; openId?: string; name?: string; isBot?: boolean }>
  rootId?: string
  threadId?: string
  replyToMessageId?: string
}): Record<string, unknown> {
  const mentions = input.mentions ?? []
  return {
    messageId: input.messageId,
    chatId: input.chatId ?? 'oc_test',
    chatType: input.chatType ?? 'p2p',
    senderId: input.senderOpenId ?? input.senderUserId,
    senderName: '飞书成员',
    content: input.content,
    rawContentType: input.rawContentType ?? 'text',
    resources: input.resources ?? [],
    mentions,
    mentionAll: false,
    mentionedBot: (input.chatType ?? 'p2p') === 'p2p' || mentions.some((mention) => mention.isBot),
    rootId: input.rootId,
    threadId: input.threadId,
    replyToMessageId: input.replyToMessageId,
    createTime: Date.now(),
    raw: {
      tenant_key: 'tenant-1',
      sender: {
        tenant_key: 'tenant-1',
        sender_id: {
          open_id: input.senderOpenId ?? `ou_${input.senderUserId}`,
          ...(input.omitSenderUserId ? {} : { user_id: input.senderUserId }),
          union_id: input.senderUnionId ?? `on_${input.senderUserId}`
        }
      },
      message: {
        message_type: input.rawContentType ?? 'text',
        content: input.rawEncodedContent ?? JSON.stringify({ text: input.content }),
        mentions: mentions.map((mention) => ({
          key: mention.key,
          name: mention.name,
          id: { open_id: mention.openId }
        }))
      }
    }
  }
}

describe('channel settings service', () => {
  it('does not schedule a Bot when stop overtakes the startup snapshot', async () => {
    const createChannel = fakeCreateChannel()
    let release!: (value: unknown) => void
    let reading = false
    const service = new ChannelSettingsService({
      ...inertInterval(), createChannel,
      credentialStore: memoryCredentialStore({ 'credential-a': { appId: 'cli_a', appSecret: 'fixture' } }),
      core: channelCore(method => {
        if (method.endsWith('.snapshot')) {
          reading = true
          return new Promise(resolve => { release = resolve })
        }
        return { status: 'applied', payload: {} }
      })
    })
    const starting = service.start()
    await vi.waitFor(() => expect(reading).toBe(true))
    await service.stop()
    release(coreSnapshot({ memberBots: [{ agentId: 'agent-a', accountId: 'account-1', appId: 'cli_a',
      credentialRef: 'credential-a', brand: 'feishu', status: 'published', version: 1, botDisplayName: 'A' }] }))
    await starting
    expect(createChannel).not.toHaveBeenCalled()
  })

  it.each(['unverified', 'verified'] as const)('keeps a legacy Owner transport online when the snapshot says %s and completes after inbound verification', async initialStatus => {
    const harness = controlledChannels({ cli_a: { openId: 'ou_a', name: 'A' } })
    let ownerVerified = false
    const requests: string[] = []
    const rejectedObservations = new Set<string>()
    let intent = { publicationIntentId: 'intent-a', agentId: 'agent-a', accountId: 'account-1',
      remoteAppId: 'cli_a', credentialRef: 'credential-a', state: 'failed_recoverable',
      lastCompletedStep: 'version_published', version: 7, failureCode: 'transport_error',
      createdAt: '2026-11-13', updatedAt: '2026-11-13' }
    const create = vi.fn(), reconcile = vi.fn()
    const service = new ChannelSettingsService({
      ...inertInterval(), createChannel: harness.createChannel, memberBotProvisioner: { create, reconcile },
      credentialStore: memoryCredentialStore({ 'credential-a': { appId: 'cli_a', appSecret: 'fixture' } }),
      core: channelCore((method, raw) => {
        requests.push(method)
        const envelope = raw as { commandId?: string; command?: Record<string, unknown> }
        if (method.endsWith('.snapshot')) return coreSnapshot({ memberBots: [{ agentId: 'agent-a',
          accountId: 'account-1', appId: 'cli_a', brand: 'feishu', credentialRef: 'credential-a',
          status: 'published', failureCode: null, version: 1, botDisplayName: 'A',
          ownerIdentityStatus: ownerVerified ? 'verified' : initialStatus }], publicationIntents: [intent] })
        if (method.endsWith('memberBot.observeConnection') && (!ownerVerified || rejectedObservations.has(envelope.commandId!))) {
          rejectedObservations.add(envelope.commandId!)
          return { status: 'rejected', code: 'feishu_owner_identity.unverified', payload: {} }
        }
        if (method.endsWith('owner.verify')) {
          ownerVerified = true
          return { status: 'applied', payload: { classification: 'owner' } }
        }
        if (method.endsWith('publicationIntent.advance')) {
          expect(envelope.command?.expectedVersion).toBe(intent.version)
          intent = { ...intent, ...envelope.command, version: intent.version + 1 }
        }
        return { status: 'applied', payload: {} }
      })
    })
    await service.start()
    await vi.waitFor(async () => expect((await service.get()).channels[0].memberBots[0]).toMatchObject({
      connectionStatus: 'online', connectionFailureCode: null, published: true
    }))
    expect(requests.filter(method => method.endsWith('memberBot.observeConnection'))).toHaveLength(initialStatus === 'unverified' ? 0 : 1)
    const channel = vi.mocked(harness.createChannel).mock.results[0].value
    expect(channel.disconnect).not.toHaveBeenCalled()
    expect(intent.state).toBe('failed_recoverable')
    await harness.handlers.get('cli_a:message')!(normalizedMessage({
      messageId: 'owner-first-message', senderUserId: 'owner', senderOpenId: 'ou_owner', content: '/new'
    }))
    await vi.waitFor(() => expect(intent.state).toBe('completed'))
    expect(requests.filter(method => method.endsWith('owner.verify'))).toHaveLength(1)
    expect(channel.disconnect).not.toHaveBeenCalled()
    expect(requests).not.toContain('channels.feishu.memberBot.upsert')
    expect(create).not.toHaveBeenCalled()
    expect(reconcile).not.toHaveBeenCalled()
    await service.stop()
  })

  it.each(['success', 'cas', 'newer', 'exhausted'] as const)('automatically finishes only the current local connection intent (%s)', async scenario => {
    const harness = controlledChannels({ cli_a: { openId: 'ou_a', name: 'A' } })
    let intent = { publicationIntentId: 'intent-a', agentId: 'agent-a', accountId: 'account-1',
      remoteAppId: 'cli_a', credentialRef: 'credential-a', state: 'failed_recoverable',
      lastCompletedStep: 'version_published', version: 7, failureCode: 'transport_error',
      createdAt: '2026-11-13', updatedAt: '2026-11-13' }
    const advances: Array<Record<string, unknown>> = []
    const requests: string[] = []
    const create = vi.fn(), reconcile = vi.fn()
    const service = new ChannelSettingsService({
      ...inertInterval(), memberBotProvisioner: { create, reconcile },
      createChannel: options => {
        const channel = harness.createChannel(options)
        channel.getConnectionStatus = () => ({ state: 'connected', reconnectAttempts: 0 })
        return channel
      },
      credentialStore: memoryCredentialStore({ 'credential-a': { appId: 'cli_a', appSecret: 'fixture' } }),
      core: channelCore((method, raw) => {
        requests.push(method)
        if (method.endsWith('.snapshot')) return coreSnapshot({ memberBots: [{ agentId: 'agent-a',
          accountId: 'account-1', appId: 'cli_a', brand: 'feishu', credentialRef: 'credential-a',
          status: 'published', failureCode: null, version: 1, botDisplayName: 'A', ownerIdentityStatus: 'verified' }], publicationIntents: [intent] })
        if (method.endsWith('publicationIntent.advance')) {
          const command = (raw as { command: Record<string, unknown> }).command
          advances.push(command)
          expect(command.expectedVersion).toBe(intent.version)
          if (scenario === 'exhausted' || (scenario === 'cas' && advances.length === 1)) {
            intent = { ...intent, version: intent.version + 1 }
            return { status: 'rejected', code: 'version_conflict', payload: {} }
          }
          intent = { ...intent, ...command, version: intent.version + 1 }
          if (scenario === 'newer') intent = { ...intent, publicationIntentId: 'intent-newer',
            state: 'version_published', lastCompletedStep: 'version_published', version: 9 }
        }
        return { status: 'applied', payload: {} }
      })
    })
    await service.start()
    await vi.waitFor(() => expect(advances.length).toBe(scenario === 'exhausted' ? 4 : scenario === 'cas' ? 3 : scenario === 'newer' ? 1 : 2))
    if (scenario === 'exhausted') {
      await vi.waitFor(async () => expect((await service.get()).channels[0].memberBots[0]).toMatchObject({
        connectionFailureCode: 'connection_confirmation_pending', connectionStatus: 'online'
      }))
    } else {
      expect(intent.state).toBe(scenario === 'newer' ? 'version_published' : 'completed')
      expect(advances.every(command => command.publicationIntentId === 'intent-a')).toBe(true)
    }
    expect(requests).not.toContain('channels.feishu.memberBot.upsert')
    expect(create).not.toHaveBeenCalled()
    expect(reconcile).not.toHaveBeenCalled()
    expect(harness.createMessage).not.toHaveBeenCalled()
    await service.stop()
  })

  it('keeps Core generation changes and stop independent of a never-ready Bot', async () => {
    const harness = controlledChannels({ cli_a: { openId: 'ou_a', name: 'A' } })
    const original = harness.createChannel
    const neverReady = vi.fn((options: Parameters<NonNullable<ChannelHostDependencies['createChannel']>>[0]) => {
      const channel = original(options)
      channel.connect = vi.fn(() => new Promise<void>(() => {}))
      return channel
    }) as NonNullable<ChannelHostDependencies['createChannel']>
    const requests: string[] = []
    const service = new ChannelSettingsService({
      ...inertInterval(), createChannel: neverReady,
      credentialStore: memoryCredentialStore({ 'credential-a': { appId: 'cli_a', appSecret: 'fixture' } }),
      core: channelCore(method => {
        requests.push(method)
        if (method === 'channels.feishu.snapshot') return coreSnapshot({ memberBots: [{
          agentId: 'agent-a', accountId: 'account-1', appId: 'cli_a', brand: 'feishu',
          credentialRef: 'credential-a', status: 'published', failureCode: null, version: 1,
          botDisplayName: 'A', ownerIdentityStatus: 'verified'
        }] })
        return { status: 'applied', payload: {} }
      })
    })
    const lifecycle = new ChannelHostLifecycle(service)
    const ready = (generation: number) => ({ generation, fullCoreState: 'ready' as const,
      capabilities: { authoritativeWorkspace: true, coreRequests: true } })
    await lifecycle.update(ready(1))
    expect(neverReady).toHaveBeenCalledOnce()
    expect(requests).toContain('channels.host.tick')
    await lifecycle.update(ready(2))
    expect(neverReady).toHaveBeenCalledTimes(2)
    expect((await service.get()).channels[0].memberBots[0]).toMatchObject({
      published: true, publicationStatus: 'published', connectionStatus: 'connecting'
    })
    await lifecycle.stop()
  })

  it('preserves reconciliation when a published App still has an unresolved publication intent', async () => {
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore(), ...inertInterval(),
      core: channelCore(() => coreSnapshot({ memberBots: [{ agentId: 'agent-a', accountId: 'account-1',
        appId: 'cli_a', credentialRef: 'credential-a', brand: 'feishu', status: 'published', version: 1,
        botDisplayName: 'A', failureCode: null }], publicationIntents: [{ publicationIntentId: 'intent-a',
        agentId: 'agent-a', accountId: 'account-1', remoteAppId: 'cli_a', credentialRef: 'credential-a',
        state: 'failed_unknown_remote_state', lastCompletedStep: 'app_created', failureCode: 'remote_outcome_unknown',
        version: 4, createdAt: '2026-11-13', updatedAt: '2026-11-13' }] }))
    })
    expect((await service.get()).channels[0].memberBots[0]).toMatchObject({
      published: true, publicationStatus: 'failed', connectionStatus: 'unknown', canReconcile: true
    })
  })

  it('makes an observed identity conflict terminal without replacing the App or channel', async () => {
    const harness = controlledChannels({ cli_a: { openId: 'ou_wrong', name: 'Wrong' } })
    let queued = false
    let claimed = false
    const settlements: Array<Record<string, unknown>> = []
    const attachmentClaims: unknown[] = []
    const service = new ChannelSettingsService({
      ...inertInterval(), createChannel: harness.createChannel,
      credentialStore: memoryCredentialStore({ 'credential-a': { appId: 'cli_a', appSecret: 'fixture' } }),
      core: channelCore((method, raw) => {
        if (method === 'channels.feishu.snapshot') return coreSnapshot({ memberBots: [{
          agentId: 'agent-a', accountId: 'account-1', appId: 'cli_a', brand: 'feishu',
          credentialRef: 'credential-a', status: 'published', failureCode: null, version: 1,
          botDisplayName: 'A', ownerIdentityStatus: 'verified'
        }] })
        if (method === 'channels.feishu.memberBot.observeConnection') return {
          status: 'rejected', code: 'feishu_member_bot.identity_conflict', payload: { message: 'Identity mismatch' }
        }
        if (method === 'channels.host.tick') {
          attachmentClaims.push((raw as { inboundAttachmentAppIds: string[] }).inboundAttachmentAppIds)
          if (!queued || claimed) return { deliveries: [], inboundAttachments: [] }
          claimed = true
          return { deliveries: [{ deliveryId: 'conflict-output', deliveryKind: 'agent_output',
            targetAppId: 'cli_a', credentialRef: 'credential-a', chatId: 'oc_private',
            payload: { kind: 'agent_output', presentationVersion: 1, body: 'reply', memberRecipients: [] } }],
          inboundAttachments: [{ requestId: 'conflict-file', appId: 'cli_a', messageId: 'om_file', attempt: 1,
            resources: [{ fileKey: 'file_fixture', name: 'fixture.txt', kind: 'file' }] }] }
        }
        if (method === 'channels.deliveries.settle') settlements.push((raw as { command: Record<string, unknown> }).command)
        return { status: 'applied', payload: {} }
      })
    })
    await service.start()
    await vi.waitFor(async () => expect((await service.get()).channels[0].memberBots[0]).toMatchObject({
      publicationStatus: 'published', published: true, connectionStatus: 'offline',
      connectionFailureCode: 'identity_conflict', canReconcile: true
    }))
    expect(harness.createChannel).toHaveBeenCalledOnce()
    queued = true
    service.handleCoreEvent({ method: 'agent_run.started', params: {} })
    await vi.waitFor(() => expect(settlements).toHaveLength(1))
    expect(settlements[0]).toMatchObject({ outcome: 'failed', failureCode: 'target_bot_not_connected' })
    expect(attachmentClaims.at(-1)).toEqual([])
    expect(harness.createMessage).not.toHaveBeenCalled()
    expect(harness.getResource).not.toHaveBeenCalled()
    await service.stop()
  })

  it.each([FEISHU_PROVIDER_PROFILE, LARK_PROVIDER_PROFILE])('keeps $kind HTTP delivery available during SDK recovery', async profile => {
    const harness = controlledChannels({ cli_a: { openId: 'ou_a', name: 'A' } })
    let queued = false, claimed = false
    const settlements: Array<Record<string, unknown>> = []
    const attachmentClaims: unknown[] = []
    const service = new ChannelSettingsService({
      profile, ...inertInterval(), createChannel: harness.createChannel,
      credentialStore: memoryCredentialStore({ 'credential-a': { appId: 'cli_a', appSecret: 'fixture' } }, () => profile.kind),
      core: channelCore((method, raw) => {
        if (method.endsWith('.snapshot')) return coreSnapshot({ memberBots: [{ agentId: 'agent-a',
          accountId: 'account-1', appId: 'cli_a', brand: profile.kind, credentialRef: 'credential-a',
          status: 'published', failureCode: null, version: 1, botDisplayName: 'A' }] })
        if (method === `${profile.hostMethodPrefix}host.tick`) {
          attachmentClaims.push((raw as { inboundAttachmentAppIds: string[] }).inboundAttachmentAppIds)
          if (!queued || claimed) return { deliveries: [] }
          claimed = true
          return { deliveries: [{ deliveryId: 'recovery-output', deliveryKind: 'agent_output',
            targetAppId: 'cli_a', credentialRef: 'credential-a', chatId: 'oc_private', conversationKind: 'p2p',
            topicKey: '', requestId: null, attemptCount: 1, updateMessageId: null, recipientOpenId: null,
            payload: { kind: 'agent_output', presentationVersion: 1, body: 'reply', mentionPrincipal: false, memberRecipients: [] } }] }
        }
        if (method === `${profile.hostMethodPrefix}deliveries.settle`) settlements.push((raw as { command: Record<string, unknown> }).command)
        return { status: 'applied', payload: {} }
      })
    })
    await service.start()
    await vi.waitFor(async () => expect((await service.get()).channels[0].memberBots[0].connectionStatus).toBe('online'))
    harness.handlers.get('cli_a:reconnecting')!({})
    queued = true
    service.handleCoreEvent({ method: 'agent_run.started', params: {} })
    await vi.waitFor(() => expect(settlements).toHaveLength(1))
    expect(settlements[0]).toMatchObject({ outcome: 'sent', externalDeliveryMessageId: 'om_output' })
    expect(attachmentClaims.at(-1)).toEqual(['cli_a'])
    expect(harness.createMessage).toHaveBeenCalledOnce()
    expect((await service.get()).channels[0].memberBots[0].connectionStatus).toBe('reconnecting')
    expect(harness.createChannel).toHaveBeenCalledOnce()
    await service.stop()
  })

  it.each([FEISHU_PROVIDER_PROFILE, LARK_PROVIDER_PROFILE])('submits native answers with trusted platform identity and retains forms on failure ($kind)', async profile => {
    const harness = controlledChannels({ cli_a: { openId: 'bot-a', name: '审阅员' } })
    const requests: Array<{ method: string; params: unknown }> = []
    let status = 'failed'
    let pendingUpdate: Record<string, unknown> | null = null
    const settlements: Array<Record<string, unknown>> = []
    const service = new ChannelSettingsService({
      profile, ...inertInterval(), createChannel: harness.createChannel,
      credentialStore: memoryCredentialStore({ 'member-a': { appId: 'cli_a', appSecret: 'secret' } }, () => profile.kind),
      core: channelCore((method, params) => {
        requests.push({ method, params })
        if (method === `${profile.methodPrefix}snapshot`) return coreSnapshot({ memberBots: [{
          agentId: 'agent-a', accountId: 'account-1', brand: profile.kind, appId: 'cli_a', botDisplayName: '审阅员',
          credentialRef: 'member-a', status: 'published', failureCode: null, version: 1, ownerIdentityStatus: 'verified'
        }] })
        if (method === `${profile.hostMethodPrefix}host.tick`) {
          const delivery = pendingUpdate
          pendingUpdate = null
          return { deliveries: delivery ? [delivery] : [] }
        }
        if (method === `${profile.hostMethodPrefix}deliveries.settle`) settlements.push((params as { command: Record<string, unknown> }).command)
        if (method === `${profile.hostMethodPrefix}nativeInteractions.respond`) return { status, alreadyHandled: false }
        if (method === `${profile.hostMethodPrefix}nativeInteractions.source`) return { deliveryId: 'delivery-a', agentDisplayName: '审阅员',
          questionPreview: '原问题\n\n原说明', answerPreview: '回答：\n  中文\n ',
          interaction: { id: 'question-a', status: 'sent', questions: [], canSkip: true, createdAt: 1, expiresAt: null } }
        return { status: 'applied', payload: {} }
      })
    })
    await service.start()
    try {
      const handler = harness.handlers.get('cli_a:cardAction')!
      const event = { messageId: 'card-a', chatId: 'chat-a', operator: { userId: 'normalized-owner' },
        action: { value: { kind: 'native_interaction', deliveryId: 'delivery-a', interactionId: 'question-a', answerKind: 'input', operatorUserId: 'forged-user' } },
        raw: { app_id: 'cli_a', operator: { user_id: 'platform-owner', open_id: 'platform-open', union_id: 'platform-union' }, action: { form_value: { answer: '  中文\n ' } } } }
      const failure = await handler(event) as Record<string, unknown>
      expect(failure).toMatchObject({ toast: { type: 'error' } })
      expect(failure).not.toHaveProperty('card')
      expect(harness.updateCard).not.toHaveBeenCalled()
      const response = requests.find(item => item.method.endsWith('nativeInteractions.respond'))!
      expect(response.params).toEqual({ deliveryId: 'delivery-a', interactionId: 'question-a', appId: 'cli_a', externalMessageId: 'card-a', chatId: 'chat-a',
        answer: { kind: 'input', value: '  中文\n ' }, operatorUserId: 'platform-owner', operatorOpenId: 'platform-open', operatorUnionId: 'platform-union' })
      status = 'sent'
      expect(await handler(event)).toEqual({ toast: { type: 'info', content: '已发送' } })
      expect(requests.filter(item => item.method.endsWith('nativeInteractions.respond'))).toHaveLength(2)
      const before = requests.length
      expect(await handler({ ...event, raw: { ...event.raw, action: { form_value: {} } } })).toMatchObject({ toast: { type: 'error' } })
      expect(requests.slice(before).some(item => item.method.endsWith('nativeInteractions.respond'))).toBe(false)
      // Desktop/Web can finish the request too: the existing Outbox event is
      // enough to update this same card, without another channel answer.
      const update = { deliveryId: 'completed-update', deliveryKind: 'native_interaction', targetAppId: 'cli_a',
        credentialRef: 'member-a', chatId: 'chat-a', topicKey: '', conversationKind: 'p2p', attemptCount: 1,
        updateMessageId: 'card-a', recipientOpenId: null, payload: { nativeInteraction: { interactionId: 'question-a' } } }
      harness.updateCard.mockRejectedValueOnce(new LarkChannelError('send_timeout', 'temporary card update timeout'))
      pendingUpdate = update
      service.handleCoreEvent({ method: 'agent_run.interaction_changed', params: { agentRunId: 'run-a' } })
      await vi.waitFor(() => expect(settlements).toContainEqual(expect.objectContaining({ deliveryId: 'completed-update', outcome: 'failed', retryable: true })))
      pendingUpdate = { ...update, attemptCount: 2 }
      service.handleCoreEvent({ method: 'agent_run.interaction_changed', params: { agentRunId: 'run-a' } })
      await vi.waitFor(() => expect(settlements).toContainEqual(expect.objectContaining({ deliveryId: 'completed-update', outcome: 'sent' })))
      expect(harness.updateCard).toHaveBeenCalledTimes(2)
      const [messageId, resultCard] = harness.updateCard.mock.calls[1] as unknown as [string, Record<string, unknown>]
      expect(messageId).toBe('card-a')
      expect(JSON.stringify(resultCard)).toContain('审阅员 · 回答已发送')
      expect(JSON.stringify(resultCard)).toContain('原问题\\n\\n原说明')
      expect(JSON.stringify(resultCard)).toContain('回答：\\n  中文\\n ')
      expect(JSON.stringify(resultCard)).not.toContain('"tag":"button"')
      expect(requests.filter(item => item.method.endsWith('nativeInteractions.respond'))).toHaveLength(2)
      expect(harness.createMessage).not.toHaveBeenCalled()
      expect(harness.send).not.toHaveBeenCalled()
      expect(harness.recallMessage).not.toHaveBeenCalled()
    } finally { await service.stop() }
  })

  it.each([FEISHU_PROVIDER_PROFILE, LARK_PROVIDER_PROFILE])('$kind recovers pending attachment downloads without blocking the pump or submitting partial inputs', async (profile) => {
    const harness = controlledChannels({ cli_a: { openId: 'ou_bot_a', name: '审阅员' } })
    const stream = new PassThrough()
    harness.getResource.mockResolvedValue({ getReadableStream: () => stream })
    let completed = false
    let downloaded: string[] = []
    let ticks = 0
    const service = new ChannelSettingsService({
      ...inertInterval(),
      profile,
      credentialStore: memoryCredentialStore({ 'feishu-member-a': { appId: 'cli_a', appSecret: 'secret-a' } }, () => profile.kind),
      createChannel: harness.createChannel,
      core: channelCore(async (method, raw) => {
        if (method === `${profile.methodPrefix}snapshot`) return coreSnapshot({ memberBots: [{
          agentId: 'agent-a', accountId: 'account-1', brand: profile.kind, appId: 'cli_a',
          botDisplayName: '审阅员', credentialRef: 'feishu-member-a', status: 'published',
          failureCode: null, version: 1, ownerIdentityStatus: 'verified'
        }, {
          agentId: 'agent-offline', accountId: 'account-1', brand: profile.kind, appId: 'cli_offline',
          botDisplayName: '未连接队员', credentialRef: 'missing-credential', status: 'published',
          failureCode: null, version: 1, ownerIdentityStatus: 'verified'
        }] })
        if (method === `${profile.hostMethodPrefix}host.tick`) {
          expect(raw).toMatchObject({ inboundAttachmentAppIds: ['cli_a'] })
          ticks += 1
          return { deliveries: [], hasOutstandingWork: !completed, inboundAttachments: completed ? [] : [{
            requestId: 'queued-request', appId: 'cli_a', messageId: 'received-message', attempt: 0,
            retryAt: null, resources: [{ fileKey: 'img_key', kind: 'image', name: 'image' }]
          }] }
        }
        if (method === `${profile.hostMethodPrefix}inbound.attachments.complete`) {
          const command = (raw as { command: { files: string[]; failureCode: string | null } }).command
          expect(command.failureCode).toBeNull()
          downloaded = command.files
          expect(await readFile(downloaded[0], 'utf8')).toBe('complete image bytes')
          completed = true
          return { status: 'applied', payload: { ready: true, retryAt: null } }
        }
        return { status: 'applied', payload: {} }
      })
    })
    try {
      await service.start()
      await vi.waitFor(() => expect(harness.getResource).toHaveBeenCalledTimes(1))
      expect(completed).toBe(false)
      // A channel wake while bytes are still streaming must not start a duplicate.
      const priorTicks = ticks
      await harness.handlers.get('cli_a:message')!(normalizedMessage({
        messageId: 'wake', senderUserId: 'owner-user-id', content: 'hello'
      }))
      await vi.waitFor(() => expect(ticks).toBeGreaterThan(priorTicks))
      expect(harness.getResource).toHaveBeenCalledTimes(1)
      stream.end('complete image bytes')
      await vi.waitFor(() => expect(completed).toBe(true))
      await vi.waitFor(async () => {
        for (const path of downloaded) await expect(access(path)).rejects.toThrow()
      })
    } finally { stream.destroy(); await service.stop() }
  })

  it.each([FEISHU_PROVIDER_PROFILE, LARK_PROVIDER_PROFILE])('$kind silently discards messages to archived DMs and topics', async (profile) => {
    const harness = controlledChannels({ cli_a: { openId: 'ou_bot_a', name: '审阅员' } })
    harness.getChatMode.mockRejectedValue(new Error('chat mode temporarily unavailable'))
    let knownTopics: Array<{ chatId: string; tenantKey: string; conversationKind: string }> = []
    const scopes: unknown[] = []
    const dispatches: string[] = []
    const service = new ChannelSettingsService({
      ...inertInterval(), profile, createChannel: harness.createChannel,
      credentialStore: memoryCredentialStore({ 'feishu-member-a': { appId: 'cli_a', appSecret: 'secret-a' } }, () => profile.kind),
      core: channelCore((method, raw) => {
        if (method === `${profile.methodPrefix}snapshot`) return coreSnapshot({ transportConversations: knownTopics, memberBots: [{
          agentId: 'agent-a', accountId: 'account-1', brand: profile.kind, appId: 'cli_a',
          botDisplayName: '审阅员', credentialRef: 'feishu-member-a', status: 'published',
          failureCode: null, version: 1, ownerIdentityStatus: 'verified'
        }] })
        if (method.endsWith('owner.verify')) {
          scopes.push((raw as { command: { inbound: unknown } }).command.inbound)
          return { status: 'applied', code: 'channel.inbound.ignored_archived', payload: { status: 'ignored' } }
        }
        if (method.endsWith('host.tick')) return { deliveries: [] }
        if (/inbound\.|dm\.startNew|roster\.reconcile/.test(method)) dispatches.push(method)
        return { status: 'applied', payload: {} }
      })
    })
    try {
      await service.start()
      const receive = harness.handlers.get('cli_a:message')!
      await receive(normalizedMessage({ messageId: 'dm-new', senderUserId: 'owner', content: '/new' }))
      knownTopics = [{ chatId: 'oc_forum', tenantKey: 'tenant-1', conversationKind: 'topic' }]
      await receive(normalizedMessage({ messageId: 'topic-file', senderUserId: 'owner', content: '请看附件',
        chatId: 'oc_forum', chatType: 'group', rootId: 'topic-root', resources: [{ type: 'file', fileKey: 'ignored', fileName: 'note.txt' }],
        mentions: [{ key: '@_user_1', isBot: true }] }))
      expect(scopes).toEqual([
        { chatId: 'oc_test', topicKey: '', conversationKind: 'p2p' },
        { chatId: 'oc_forum', topicKey: 'topic-root', conversationKind: 'topic' }
      ])
      expect(dispatches).toEqual([])
      expect(harness.getResource).not.toHaveBeenCalled()
      expect(harness.send).not.toHaveBeenCalled()
    } finally { await service.stop() }
  })

  it.each([FEISHU_PROVIDER_PROFILE, LARK_PROVIDER_PROFILE])('$kind rejects unsupported rich-post folders through its download queue', async (profile) => {
    const hostMethod = (name: string): string => `${profile.hostMethodPrefix}${name}`
    let observed = false
    const harness = controlledChannels({ cli_a: { openId: 'ou_bot_a', name: '审阅员' } })
    let pending: PendingFeishuAttachments | null = null
    let resources: PendingFeishuAttachments['resources'] = []
    let attention = false
    let settled = false
    const notice = '暂不支持下载此类附件，本条消息未交给队员。请改为普通图片或文件重新发送。'
    const service = new ChannelSettingsService({
      ...inertInterval(),
      profile,
      credentialStore: memoryCredentialStore({ 'feishu-member-a': { appId: 'cli_a', appSecret: 'secret-a' } }, () => profile.kind),
      createChannel: harness.createChannel,
      core: channelCore((method, raw) => {
        const command = (raw as { command?: Record<string, unknown> } | undefined)?.command ?? {}
        if (method === `${profile.methodPrefix}owner.verify`) {
          return { status: 'applied', payload: { classification: 'owner' } }
        }
        if (method === `${profile.methodPrefix}snapshot`) return coreSnapshot({ memberBots: [{
          agentId: 'agent-a', accountId: 'account-1', brand: profile.kind, appId: 'cli_a',
          botDisplayName: '审阅员', credentialRef: 'feishu-member-a', status: 'published',
          failureCode: null, version: 1, ownerIdentityStatus: 'verified'
        }] })
        if (method === hostMethod('inbound.observe')) {
          expect(command.body).toBe('请读取这个文件夹')
          observed = true
          expect(command.resources).toEqual([{ fileKey: 'folder_key', name: '资料', kind: 'folder' }])
          resources = command.resources as PendingFeishuAttachments['resources']
          return { status: 'accepted', payload: { aggregateId: 'folder-aggregate', readyToFinalize: true } }
        }
        if (method === hostMethod('inbound.finalize')) {
          pending = resources.length ? { requestId: 'folder-request', appId: 'cli_a', messageId: 'folder-message',
            attempt: 0, retryAt: null, resources } : null
          return { status: 'accepted', payload: {} }
        }
        if (method === hostMethod('host.tick')) {
          const deliveries = attention ? [{
            deliveryId: 'folder-attention', requestId: 'folder-request', deliveryKind: 'attention',
            targetAppId: 'cli_a', credentialRef: 'feishu-member-a', chatId: 'oc_test', topicKey: '',
            conversationKind: 'p2p', attemptCount: 1, updateMessageId: null,
            recipientOpenId: null, payload: { text: notice }
          }] : []
          attention = false
          return { deliveries, inboundAttachments: pending ? [pending] : [],
            hasOutstandingWork: pending !== null || deliveries.length > 0 }
        }
        if (method === hostMethod('inbound.attachments.complete')) {
          expect(command).toMatchObject({ requestId: 'folder-request', files: [],
            failureCode: 'channel.attachments.unsupported' })
          pending = null
          attention = true
          return { status: 'applied', payload: { ready: false, retryAt: null } }
        }
        if (method === hostMethod('deliveries.settle')) {
          expect(command).toMatchObject({ deliveryId: 'folder-attention', outcome: 'sent' })
          settled = true
        }
        return { status: 'applied', payload: {} }
      })
    })
    try {
      await service.start()
      await harness.handlers.get('cli_a:message')!(normalizedMessage({
        messageId: 'folder-message', senderUserId: 'owner-user-id', content: '请读取这个文件夹',
        rawContentType: 'post', rawEncodedContent: JSON.stringify({ title: '',
          content: [[{ tag: 'text', text: '请读取这个文件夹' }]],
          files: [{ file_key: 'folder_key', file_name: '资料', is_folder: true }]
        })
      }))
      expect(observed).toBe(true)
      await vi.waitFor(() => expect(settled).toBe(true))
      expect(harness.getResource).not.toHaveBeenCalled()
      expect(harness.send).toHaveBeenCalledWith('oc_test', {
        card: expect.objectContaining({ body: { elements: [{ tag: 'markdown', content: notice }] } })
      }, undefined)
    } finally { await service.stop() }
  })

  it('opens settings and starts without inspecting the developer web session', async () => {
    const session = developerSession()
    session.inspect.mockRejectedValue(new Error('ERR_INTERNET_DISCONNECTED'))
    const commands: string[] = []
    const service = new ChannelSettingsService({
      ...inertInterval(),
      credentialStore: memoryCredentialStore(),
      developerSession: session,
      core: channelCore((method) => {
        commands.push(method)
        if (method === 'channels.feishu.snapshot') return coreSnapshot({ account: connectedAccount() })
        return { status: 'applied', payload: { deliveries: [] } }
      })
    })
    try {
      await service.start()
      await service.get()
      expect(session.inspect).not.toHaveBeenCalled()
      expect(commands).not.toContain('channels.feishu.account.expire')
      expect(session.disconnect).not.toHaveBeenCalled()
    } finally {
      await service.stop()
    }
  })

  it('starts published Bots before a pending developer session inspection finishes', async () => {
    const session = developerSession()
    let finishInspection!: (value: FeishuDeveloperSessionInspection) => void
    const pending = new Promise<FeishuDeveloperSessionInspection>((resolve) => { finishInspection = resolve })
    session.inspect.mockReturnValue(pending)
    const createChannel = fakeCreateChannel()
    const service = new ChannelSettingsService({
      ...inertInterval(),
      developerSession: session,
      credentialStore: memoryCredentialStore({
        'feishu-member-a': { appId: 'cli_a', appSecret: 'fixture-secret' }
      }),
      createChannel,
      core: channelCore((method) => {
        if (method === 'channels.feishu.snapshot') return coreSnapshot({
          account: connectedAccount(),
          memberBots: [{
            agentId: 'agent-a', accountId: connectedAccount().accountId,
            brand: 'feishu', appId: 'cli_a', botDisplayName: '审阅员',
            credentialRef: 'feishu-member-a', status: 'published', failureCode: null,
            version: 1, ownerIdentityStatus: 'verified'
          }]
        })
        return { status: 'applied', payload: { deliveries: [] } }
      })
    })
    const starting = service.start()
    try {
      await vi.waitFor(() => expect(createChannel).toHaveBeenCalledTimes(1), { timeout: 200 })
      await starting
    } finally {
      finishInspection({ status: 'valid', identity: identity() })
      await starting
      await service.stop()
    }
  })

  it.each([
    ['Feishu', FEISHU_PROVIDER_PROFILE, Domain.Feishu],
    ['Lark', LARK_PROVIDER_PROFILE, Domain.Lark]
  ] as const)('%s starts only its own published Bots with its explicit SDK domain and Core requests', async (_name, profile, domain) => {
    const other = profile.kind === 'feishu' ? 'lark' : 'feishu'
    const created = fakeCreateChannel()
    // Constructing a Bot channel without a domain would silently use the SDK default.
    const createChannel = vi.fn((options: Parameters<typeof created>[0]) => {
      if (options.domain === undefined) throw new Error('sdk_domain_missing')
      return created(options)
    }) as unknown as typeof created
    expect(() => createChannel({ appId: 'cli_x', appSecret: 'fixture' })).toThrow('sdk_domain_missing')
    const methods: string[] = []
    const account = connectedAccount(identity({ brand: profile.kind }))
    const service = new ChannelSettingsService({
      ...inertInterval(),
      profile,
      developerSession: developerSession(identity({ brand: profile.kind })),
      credentialStore: memoryCredentialStore({
        [`${profile.kind}-member-a`]: { appId: 'cli_own', appSecret: 'fixture-secret' },
        [`${other}-member-a`]: { appId: 'cli_other', appSecret: 'fixture-secret' }
      }, (credentialRef) => credentialRef.startsWith('lark-') ? 'lark' : 'feishu'),
      createChannel,
      core: channelCore((method) => {
        methods.push(method)
        if (method === `channels.${profile.kind}.snapshot`) return coreSnapshot({
          account,
          memberBots: [{
            agentId: 'agent-a', accountId: account.accountId,
            brand: profile.kind, appId: 'cli_own', botDisplayName: '审阅员',
            credentialRef: `${profile.kind}-member-a`, status: 'published', failureCode: null,
            version: 1, ownerIdentityStatus: 'verified'
          }]
        })
        if (method.startsWith('channels.feishu.') || method.startsWith('channels.lark.')) {
          throw new Error(`unexpected ${method}`)
        }
        return { status: 'applied', payload: { deliveries: [] } }
      })
    })
    try {
      await service.start()
      expect(createChannel).toHaveBeenCalledTimes(2)
      expect(created).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ appId: 'cli_own', domain }))
      expect(methods.filter((method) => method.startsWith(`channels.${other}.`))).toEqual([])
      expect((await service.get()).channels[0]).toMatchObject({ kind: profile.kind, displayName: profile.displayName })
    } finally {
      await service.stop()
    }
  })

  it('expires a legacy brand=lark Feishu account and does not start its Bots', async () => {
    const createChannel = fakeCreateChannel()
    const legacy = connectedAccount(identity({ brand: 'lark' }))
    let account: Record<string, unknown> = legacy
    const commands: Array<[string, unknown]> = []
    const service = new ChannelSettingsService({
      ...inertInterval(),
      developerSession: developerSession(),
      credentialStore: memoryCredentialStore({ 'feishu-member-a': { appId: 'cli_a', appSecret: 'fixture-secret' } }),
      createChannel,
      core: channelCore((method, params) => {
        if (method === 'channels.feishu.snapshot') return coreSnapshot({
          account,
          memberBots: [{
            agentId: 'agent-a', accountId: legacy.accountId,
            brand: 'lark', appId: 'cli_a', botDisplayName: '审阅员',
            credentialRef: 'feishu-member-a', status: 'published', failureCode: null,
            version: 1, ownerIdentityStatus: 'verified'
          }]
        })
        commands.push([method, params])
        if (method === 'channels.feishu.account.expire') account = { ...legacy, status: 'session_expired' }
        return { status: 'applied', payload: { deliveries: [] } }
      })
    })
    try {
      await service.start()
      expect(commands.filter(([method]) => method === 'channels.feishu.account.expire')).toEqual([[
        'channels.feishu.account.expire',
        expect.objectContaining({ command: { accountId: legacy.accountId, expectedVersion: 1 } })
      ]])
      expect(createChannel).not.toHaveBeenCalled()
      const provider = (await service.get()).channels[0]
      expect(provider.connection.status).toBe('session_expired')
      expect(provider.memberBots[0]).toMatchObject({ agentId: 'agent-a', connectionFailureCode: 'feishu_brand_moved_to_lark' })
    } finally {
      await service.stop()
    }
  })

  it('presents shared failures under the Lark name without changing Feishu copy', async () => {
    const snapshot = coreSnapshot({
      memberBots: [{
        agentId: 'agent-a', accountId: 'account', brand: 'lark', appId: 'cli_a', botDisplayName: '审阅员',
        credentialRef: 'lark-member-a', status: 'disabled', failureCode: 'feishu_connection_error',
        version: 1, ownerIdentityStatus: 'verified'
      }]
    })
    const lark = new ChannelSettingsService({
      profile: LARK_PROVIDER_PROFILE,
      credentialStore: memoryCredentialStore(),
      core: channelCore(() => snapshot)
    })
    const feishu = new ChannelSettingsService({
      credentialStore: memoryCredentialStore(),
      core: channelCore(() => snapshot)
    })
    await expect(lark.publishMemberBot('agent-b')).rejects.toThrow(/^Lark 登录已过期，请先重新连接账号。$/)
    await expect(feishu.publishMemberBot('agent-b')).rejects.toThrow(/^飞书登录已过期，请先重新连接账号。$/)
    expect((await lark.get()).channels[0].memberBots[0]?.failureCode).toBe('lark_connection_error')
    expect((await feishu.get()).channels[0].memberBots[0]?.failureCode).toBe('feishu_connection_error')
  })

  it.each(['expired', 'identity_changed'] as const)(
    'leaves saved identity alone at startup even if the next operation would report %s',
    async (reason) => {
      const session = developerSession()
      session.inspect.mockResolvedValue({ status: 'invalid', reason })
      const commands: string[] = []
      const service = new ChannelSettingsService({
        ...inertInterval(), credentialStore: memoryCredentialStore(), developerSession: session,
        core: channelCore((method) => {
          commands.push(method)
          if (method === 'channels.feishu.snapshot') return coreSnapshot({ account: connectedAccount() })
          return { status: 'applied', payload: { deliveries: [] } }
        })
      })
      try {
        await service.start()
        await service.get()
        expect(session.inspect).not.toHaveBeenCalled()
        expect(commands).not.toContain('channels.feishu.account.expire')
      } finally {
        await service.stop()
      }
    }
  )

  it('ignores a stale background invalidation after a new account connection commits', async () => {
    const replacement = identity({ userId: 'replacement-owner' })
    const session = developerSession(replacement)
    let finishInspection!: (value: FeishuDeveloperSessionInspection) => void
    const inspecting = new Promise<FeishuDeveloperSessionInspection>((resolve) => { finishInspection = resolve })
    session.inspect.mockReturnValue(inspecting)
    let account = connectedAccount()
    const commands: string[] = []
    const service = new ChannelSettingsService({
      ...inertInterval(), credentialStore: memoryCredentialStore(), developerSession: session,
      core: channelCore((method) => {
        commands.push(method)
        if (method === 'channels.feishu.snapshot') return coreSnapshot({ account })
        if (method === 'channels.feishu.account.commitConnection') {
          account = connectedAccount(replacement)
          return { status: 'applied', payload: { sessionRevision: 2 } }
        }
        return { status: 'applied', payload: { deliveries: [] } }
      })
    })
    try {
      await service.start()
      await service.connect()
      finishInspection({ status: 'invalid', reason: 'expired' })
      await new Promise<void>((resolve) => setImmediate(resolve))

      expect(commands).not.toContain('channels.feishu.account.expire')
      expect(commands).not.toContain('channels.feishu.account.upsert')
      expect((await service.get()).channels[0].connection).toMatchObject({
        status: 'connected', account: { accountId: connectedAccount(replacement).accountId }
      })
    } finally {
      finishInspection({ status: 'invalid', reason: 'expired' })
      await service.stop()
    }
  })

  it('preserves the account when publishing cannot inspect the developer session temporarily', async () => {
    const session = developerSession()
    session.inspect.mockResolvedValue({ status: 'unavailable' })
    const commands: string[] = []
    const provision = vi.fn()
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore(), developerSession: session,
      memberBotProvisioner: { create: provision },
      core: channelCore((method) => {
        commands.push(method)
        return method === 'channels.feishu.snapshot'
          ? coreSnapshot({ account: connectedAccount() }) : { status: 'applied' }
      })
    })

    await expect(service.publishMemberBot('agent-a')).rejects.toThrow('已有登录会话已保留')
    expect(commands).not.toContain('channels.feishu.account.expire')
    expect(provision).not.toHaveBeenCalled()
  })

  it('propagates card-action acknowledgements through the installed Lark SDK', async () => {
    const channel = createLarkChannel({
      appId: 'cli_card_ack_test',
      appSecret: 'secret-card-ack-test',
      transport: 'websocket',
      includeRawEvent: true,
      loggerLevel: LoggerLevel.error
    })
    const internals = channel as unknown as {
      registerDispatcherHandlers: () => void
      dispatcher: {
        invoke: (event: unknown, options: { needCheck: false }) => Promise<unknown>
      }
    }
    internals.registerDispatcherHandlers()
    channel.on('cardAction', async () => ({
      toast: { type: 'warning', content: '仅 Rovai Owner 可以选择项目' }
    }))

    await expect(internals.dispatcher.invoke({
      schema: '2.0',
      header: { event_type: 'card.action.trigger' },
      event: {
        context: { open_message_id: 'om_card_ack', open_chat_id: 'oc_card_ack' },
        operator: { open_id: 'ou_card_ack' },
        action: { tag: 'button', value: { rovaiAction: 'bind_project' } }
      }
    }, { needCheck: false })).resolves.toEqual({
      toast: { type: 'warning', content: '仅 Rovai Owner 可以选择项目' }
    })
  })

  it('shares a token exchange across SDK clients and obtains a fresh token after credential rotation', async () => {
    const transport = vi.fn(async (_url: string, credentials: { app_secret: string }) => ({
      tenant_access_token: credentials.app_secret === 'first' ? 'first-token' : 'rotated-token', expire: 7200
    }))
    const manager = (secret: string, cache: DefaultCache) => {
      const client = new Client({ appId: 'cli_shared_token', appSecret: secret, cache, loggerLevel: LoggerLevel.error })
      const token = (client as unknown as { tokenManager: {
        requestToken: typeof transport; getCustomTenantAccessToken(): Promise<string>
      } }).tokenManager
      token.requestToken = transport
      return token
    }
    const cache = new DefaultCache()
    const a = manager('first', cache)
    const b = manager('first', cache)
    expect(await Promise.all([a.getCustomTenantAccessToken(), b.getCustomTenantAccessToken()]))
      .toEqual(['first-token', 'first-token'])
    expect(transport).toHaveBeenCalledTimes(1)
    expect(await manager('rotated', new DefaultCache()).getCustomTenantAccessToken()).toBe('rotated-token')
    expect(transport).toHaveBeenCalledTimes(2)
  })

  it('surfaces Feishu Bot removal events through the installed Lark SDK', async () => {
    const channel = createLarkChannel({
      appId: 'cli_bot_removed_test',
      appSecret: 'secret-bot-removed-test',
      transport: 'websocket',
      includeRawEvent: true,
      loggerLevel: LoggerLevel.error
    })
    const internals = channel as unknown as {
      registerDispatcherHandlers: () => void
      dispatcher: {
        invoke: (event: unknown, options: { needCheck: false }) => Promise<unknown>
      }
    }
    internals.registerDispatcherHandlers()
    const removed = vi.fn()
    channel.on('botRemoved', removed)

    await internals.dispatcher.invoke({
      schema: '2.0',
      header: { event_type: 'im.chat.member.bot.deleted_v1' },
      event: {
        chat_id: 'oc_removed',
        operator_id: { open_id: 'ou_owner' },
        name: '审阅员'
      }
    }, { needCheck: false })

    expect(removed).toHaveBeenCalledWith(expect.objectContaining({
      chatId: 'oc_removed',
      botName: '审阅员'
    }))
  })

  it('projects only public Feishu setup facts while the host is unavailable', async () => {
    const snapshot = await new ChannelSettingsService().get()

    expect(snapshot).toEqual({
      schemaVersion: 4,
      channels: [{
        kind: 'feishu',
        displayName: '飞书',
        hostStatus: 'unavailable',
        connection: {
          status: 'not_connected',
          account: null
        },
        memberBots: [],
        pendingBindingCount: 0,
        bindingIssueCount: 0
      }],
      pendingBindingCount: 0,
      bindingIssueCount: 0,
      activeQrAttempt: null,
      activeProvisioning: null
    })
    expect(JSON.stringify(snapshot)).not.toMatch(/cookie|csrf|secret|token/i)
  })

  it('returns an isolated snapshot for each Renderer read', async () => {
    const service = new ChannelSettingsService()
    const first = await service.get()
    first.channels.length = 0

    expect((await service.get()).channels).toHaveLength(1)
  })

  it('strips host routing and credential references from Renderer snapshots', async () => {
    const credentialStore = memoryCredentialStore({
      'feishu-member-a': { appId: 'cli_a', appSecret: 'super-secret' }
    })
    const service = new ChannelSettingsService({
      credentialStore,
      core: channelCore(() => coreSnapshot({
        account: {
          accountId: 'controller-app',
          userIdDigest: `sha256:${'a'.repeat(64)}`,
          tenantId: 'tenant-1',
          userName: 'Murray',
          email: 'murray@example.com',
          tenantName: '星海科技',
          brand: 'feishu',
          status: 'connected',
          version: 3,
          connectedAt: '2026-08-27T00:00:00Z',
          lastVerifiedAt: '2026-08-27T00:00:00Z'
        },
        memberBots: [{
          agentId: 'agent-a',
          accountId: 'controller-app',
          brand: 'feishu',
          appId: 'cli_a',
          botDisplayName: '审阅员',
          credentialRef: 'feishu-member-a',
          status: 'published',
          failureCode: null,
          version: 1
        }],
        transportConversations: [{ tenantKey: 'tenant-private', chatId: 'chat-private' }],
        pendingAggregates: [{ aggregateId: 'aggregate-private' }]
      }))
    })

    const snapshot = await service.get()
    const serialized = JSON.stringify(snapshot)

    expect(serialized).toContain('审阅员')
    expect(snapshot.channels[0].memberBots[0]?.managementUrl)
      .toBe('https://open.feishu.cn/app/cli_a/baseinfo')
    expect(serialized).not.toMatch(/credentialRef|ownerIdentityStatus|super-secret|tenant-private|chat-private|aggregate-private/)
  })

  it('projects a Lark instance bot into the exact Lark app management page', async () => {
    const methods: string[] = []
    const service = new ChannelSettingsService({
      profile: LARK_PROVIDER_PROFILE,
      credentialStore: memoryCredentialStore(),
      core: channelCore((method) => { methods.push(method); return coreSnapshot({
        memberBots: [{
          agentId: 'agent-a',
          accountId: 'account-lark',
          brand: 'lark',
          appId: 'cli_lark_agent',
          botDisplayName: 'Reviewer',
          credentialRef: 'feishu-member-a',
          status: 'published',
          failureCode: null,
          version: 1
        }, {
          agentId: 'agent-z',
          accountId: 'account-lark',
          brand: 'lark',
          appId: 'https://example.invalid/app',
          botDisplayName: 'Unsafe',
          credentialRef: 'feishu-member-z',
          status: 'published',
          failureCode: null,
          version: 1
        }]
      }) })
    })

    const provider = (await service.get()).channels[0]
    expect(provider).toMatchObject({ kind: 'lark', displayName: 'Lark' })
    expect(provider.memberBots[0]?.managementUrl).toBe('https://open.larksuite.com/app/cli_lark_agent/baseinfo')
    expect(provider.memberBots[1]?.managementUrl).toBeNull()
    expect(new Set(methods)).toEqual(new Set(['channels.lark.snapshot']))
  })

  it('connects a real developer identity without registering an app or storing a controller secret', async () => {
    const credentialStore = memoryCredentialStore()
    const provision = vi.fn()
    const activatePendingLogin = vi.fn(async () => undefined)
    const beginLogin = vi.fn(async () => ({
      brand: 'feishu' as const,
      userId: 'owner-user-id',
      userName: 'Murray',
      email: 'murray@example.com',
      tenantId: 'tenant-1',
      tenantName: '星海科技'
    }))
    const commands: Array<{ method: string; params: unknown }> = []
    const service = new ChannelSettingsService({
      credentialStore,
      memberBotProvisioner: { create: provision },
      developerSession: {
        beginLogin,
        pendingConnection: () => ({ identity: identity(), session: { cookies: [] } }),
        activatePendingLogin,
        async discardPendingLogin() { return null },
        async inspect() { return { status: 'invalid', reason: 'missing' } },
        async requireExpectedIdentity() { throw new Error('not_used') },
        async disconnect() {}
      },
      core: channelCore((method, params) => {
        commands.push({ method, params })
        if (method === 'channels.feishu.account.commitConnection') {
          return { status: 'applied', payload: { sessionRevision: 1 } }
        }
        return coreSnapshot()
      })
    })

    await service.connect()

    expect(beginLogin).toHaveBeenCalledWith(expect.objectContaining({ forceFresh: true }))
    expect(activatePendingLogin).toHaveBeenCalledWith(1)
    expect(provision).not.toHaveBeenCalled()
    expect(credentialStore.values.size).toBe(0)
    const commit = commands.find((entry) => (
      entry.method === 'channels.feishu.account.commitConnection'
    ))
    expect(commit).toBeDefined()
    expect(JSON.stringify(commit)).toContain('Murray')
    expect(JSON.stringify(commit)).toContain('murray@example.com')
    expect(JSON.stringify(commit)).toContain('owner-user-id')
    expect(JSON.stringify(commit)).toContain('tenant-1')
    expect(JSON.stringify(commit)).not.toMatch(/appSecret|client_secret|controller/i)
  })

  it.each([
    ['feishu', FEISHU_PROVIDER_PROFILE],
    ['lark', LARK_PROVIDER_PROFILE]
  ] as const)('commits a %s connection with the user digest namespace Core verifies', async (kind, profile) => {
    // Core rejects the commit unless userIdDigest = sha256("<provider>-user\0userId").
    const owner = identity({ brand: kind })
    const commands: Array<{ method: string; params: unknown }> = []
    let connected = false
    const service = new ChannelSettingsService({
      profile,
      credentialStore: memoryCredentialStore(),
      developerSession: {
        beginLogin: async () => owner,
        pendingConnection: () => ({ identity: owner, session: { cookies: [] } }),
        async activatePendingLogin() {},
        async discardPendingLogin() { return null },
        async inspect() { return { status: 'invalid', reason: 'missing' } },
        async requireExpectedIdentity() { throw new Error('not_used') },
        async disconnect() {}
      },
      core: channelCore((method, params) => {
        commands.push({ method, params })
        if (method === `channels.${kind}.account.commitConnection`) {
          connected = true
          return { status: 'applied', payload: { sessionRevision: 1 } }
        }
        return coreSnapshot({ account: connected ? connectedAccount(owner) : null })
      })
    })

    await service.connect()

    const commit = commands.find((entry) => entry.method === `channels.${kind}.account.commitConnection`)
    const account = (commit?.params as { command: { account: Record<string, unknown> } }).command.account
    const digest = (input: string): string => `sha256:${createHash('sha256').update(input).digest('hex')}`
    expect(account).toMatchObject({ brand: kind, userIdDigest: digest(`${kind}-user\0owner-user-id`) })
    expect((await service.get()).channels[0]?.connection).toMatchObject({
      status: 'connected', sessionStatus: 'valid'
    })
  })

  it('uses only the developer session for publishing', async () => {
    const diagnosticLines: string[] = []
    const info = vi.spyOn(console, 'info').mockImplementation((line) => {
      diagnosticLines.push(String(line))
    })
    const owner = identity()
    const credentialStore = memoryCredentialStore()
    const memberBotUpserts: Record<string, unknown>[] = []
    const storedCredentials: Record<string, unknown>[] = []
    let publicationIntentId = ''
    const provision = vi.fn(async () => ({
      appId: 'cli-normal',
      appSecret: 'normal-secret',
      ownerOpenId: 'ou_owner_normal',
      botOpenId: 'bot-open-id',
      botDisplayName: '审阅员',
      publishedVersionId: null
    }))
    const avatarSource = {
      pngBytes: new Uint8Array([1, 2, 3]),
      width: 192,
      height: 192
    }
    const resolveAvatar = vi.fn(async () => avatarSource)
    const channels = controlledChannels({
      'cli-normal': { openId: 'bot-open-id', name: '审阅员' }
    })
    const service = new ChannelSettingsService({
      credentialStore,
      developerSession: developerSession(owner),
      memberBotProvisioner: { create: provision },
      memberBotAvatarSource: { resolve: resolveAvatar },
      createChannel: channels.createChannel,
      core: channelCore((method, rawParams) => {
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({ account: connectedAccount(owner) })
        }
        if (method === 'members.get') return presentAgent('agent-a', {
          avatarRef: 'rovai://member-avatar/builtin/luoke/v1'
        })
        if (method === 'channels.feishu.publicationIntent.create') {
          publicationIntentId = String(
            (rawParams as { command: Record<string, unknown> }).command.publicationIntentId
          )
        }
        if (method === 'channels.feishu.memberBot.upsert') {
          memberBotUpserts.push(
            (rawParams as { command: Record<string, unknown> }).command
          )
        }
        if (method === 'channels.feishu.publicationIntent.storeCredential') {
          storedCredentials.push(
            (rawParams as { command: Record<string, unknown> }).command
          )
        }
        return { status: 'applied' }
      })
    })

    const normal = await service.publishMemberBot('agent-a')

    expect(provision).toHaveBeenCalledTimes(1)
    expect(provision).toHaveBeenCalledWith(expect.objectContaining({
      expectedDeveloperIdentity: { userId: owner.userId, tenantId: owner.tenantId },
      avatarSource
    }))
    expect(resolveAvatar).toHaveBeenCalledWith('rovai://member-avatar/builtin/luoke/v1', { publicationIntentId })
    expect(normal.activeQrAttempt).toBeNull()
    expect(normal.activeProvisioning).toMatchObject({
      agentId: 'agent-a',
      stage: 'completed',
      remoteAppId: 'cli-normal'
    })
    expect(storedCredentials).toContainEqual(expect.objectContaining({
      provider: 'feishu', remoteAppId: 'cli-normal',
      credential: { appSecret: 'normal-secret' }
    }))
    expect(memberBotUpserts).toHaveLength(1)
    expect(memberBotUpserts).toEqual([
      expect.objectContaining({
        appId: 'cli-normal',
        ownerOpenId: 'ou_owner_normal',
        botOpenId: null
      })
    ])
    expect(channels.createMessage).toHaveBeenCalledOnce()
    expect(channels.createMessage).toHaveBeenCalledWith({
      params: { receive_id_type: 'open_id' },
      data: {
        receive_id: 'ou_owner_normal',
        msg_type: 'interactive',
        content: JSON.stringify(feishuMemberBotWelcomeCard('审阅员')),
        uuid: createHash('sha256')
          .update(`feishu-member-bot-welcome-v1\0${publicationIntentId}`)
          .digest('hex')
          .slice(0, 50)
      }
    })

    expect(provision).toHaveBeenCalledTimes(1)
    const timingLines = diagnosticLines.filter((line) => (
      line.startsWith('[feishu.provision.timing] ')
    ))
    expect(timingLines.map((line) => JSON.parse(
      line.slice('[feishu.provision.timing] '.length)
    )).map((sample: { phase: string }) => sample.phase)).toEqual([
      'websocket_handshake_ms',
      'total_ms'
    ])
    expect(timingLines.join('\n')).not.toMatch(/cli-normal|normal-secret|ou_owner_normal/)
    info.mockRestore()
  })

  it('keeps a new Bot publication completed when the welcome card fails', async () => {
    const owner = identity()
    const channels = controlledChannels({
      'cli-welcome-failure': { openId: 'bot-open-id', name: '审阅员' }
    })
    channels.createMessage.mockRejectedValueOnce(new Error('feishu_open_api_http_503'))
    const advancedStates: string[] = []
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore(),
      developerSession: developerSession(owner),
      memberBotProvisioner: { create: vi.fn(async () => ({
        appId: 'cli-welcome-failure',
        appSecret: 'normal-secret',
        ownerOpenId: 'ou_owner_normal',
        botOpenId: 'bot-open-id',
        botDisplayName: '审阅员',
        publishedVersionId: null
      })) },
      createChannel: channels.createChannel,
      core: channelCore((method, rawParams) => {
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({ account: connectedAccount(owner) })
        }
        if (method === 'members.get') return presentAgent()
        if (method === 'channels.feishu.publicationIntent.advance') {
          advancedStates.push(String(
            (rawParams as { command: Record<string, unknown> }).command.state
          ))
        }
        return { status: 'applied' }
      })
    })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    try {
      await expect(service.publishMemberBot('agent-a')).resolves.toMatchObject({
        activeProvisioning: { stage: 'completed', remoteAppId: 'cli-welcome-failure' }
      })
      expect(advancedStates.at(-1)).toBe('completed')
      expect(channels.createMessage).toHaveBeenCalledOnce()
      expect(warn).toHaveBeenCalledWith(
        '[rovai] Feishu member Bot welcome failed: feishu_open_api_http_503'
      )
    } finally {
      warn.mockRestore()
    }
  })

  it('keeps fresh activation copy distinct after the new App ID is frozen', async () => {
    const owner = identity()
    let activationDetail: string | null = null
    let service!: ChannelSettingsService
    const create = vi.fn(async (
      input: Parameters<FeishuMemberBotProvisioner['create']>[0]
    ) => {
      await input.onRemoteAppCreated?.({
        appId: 'cli-fresh-activation',
        creationMode: 'template'
      })
      input.onProgress?.('app_created', 'cli-fresh-activation')
      activationDetail = (await service.get()).activeProvisioning?.detail ?? null
      return {
        appId: 'cli-fresh-activation',
        appSecret: 'fresh-secret',
        ownerOpenId: 'ou_owner_fresh',
        botDisplayName: '审阅员',
        publishedVersionId: 'version_2'
      }
    })
    service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore(),
      developerSession: developerSession(owner),
      memberBotProvisioner: { create },
      createChannel: fakeCreateChannel(),
      core: channelCore((method) => {
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({ account: connectedAccount(owner) })
        }
        if (method === 'members.get') return presentAgent()
        return { status: 'applied' }
      })
    })

    await service.publishMemberBot('agent-a')

    expect(activationDetail).toBe('正在启用 Bot 并完成首次应用发布。')
  })

  it('keeps one frozen app binding and reactivates a disabled Bot without creating another app', async () => {
    const owner = identity()
    const account = connectedAccount(owner)
    const credentialStore = memoryCredentialStore()
    const create = vi.fn()
    const reconcile = vi.fn(async () => ({
      appId: 'cli-frozen',
      appSecret: 'recovered-secret',
      ownerOpenId: 'ou_owner_frozen',
      botDisplayName: '审阅员',
      publishedVersionId: 'version-existing'
    }))
    let publicationIntent: Record<string, unknown> = {
      publicationIntentId: 'intent-frozen',
      agentId: 'agent-a',
      accountId: account.accountId,
      expectedUserIdDigest: account.userIdDigest,
      expectedTenantId: owner.tenantId,
      requestedAppName: '审阅员',
      provisioningMode: 'developer_session',
      state: 'completed',
      remoteAppId: 'cli-frozen',
      credentialRef: 'credential-frozen',
      lastCompletedStep: 'completed',
      failureCode: null,
      version: 8,
      createdAt: '2026-08-27T00:00:00Z',
      updatedAt: '2026-08-27T00:01:00Z'
    }
    let memberBot: Record<string, unknown> = {
      agentId: 'agent-a',
      accountId: account.accountId,
      appId: 'cli-frozen',
      botDisplayName: '审阅员',
      credentialRef: 'credential-frozen',
      status: 'published',
      failureCode: null,
      version: 1
    }
    const advancedStates: string[] = []
    const storedCredentials: Record<string, unknown>[] = []
    let intentCreates = 0
    const channels = controlledChannels({
      'cli-frozen': { openId: 'bot-open-id', name: '审阅员' }
    })
    const service = new ChannelSettingsService({
      credentialStore,
      developerSession: developerSession(owner),
      memberBotProvisioner: { create, reconcile },
      createChannel: channels.createChannel,
      core: channelCore((method, rawParams) => {
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({
            account,
            memberBots: [memberBot],
            publicationIntents: [publicationIntent]
          })
        }
        if (method === 'members.get') return presentAgent()
        const params = rawParams as { command?: Record<string, unknown> }
        if (method === 'channels.feishu.publicationIntent.create') intentCreates += 1
        if (method === 'channels.feishu.publicationIntent.advance') {
          const state = String(params.command?.state)
          advancedStates.push(state)
          publicationIntent = {
            ...publicationIntent,
            ...params.command,
            version: Number(publicationIntent.version) + 1,
            updatedAt: '2026-08-27T00:02:00Z'
          }
        }
        if (method === 'channels.feishu.publicationIntent.storeCredential') {
          storedCredentials.push(params.command ?? {})
          publicationIntent = {
            ...publicationIntent,
            state: 'credentials_read',
            credentialRef: params.command?.credentialRef,
            version: Number(publicationIntent.version) + 1
          }
        }
        if (method === 'channels.feishu.memberBot.upsert') {
          expect(params.command).toMatchObject({
            agentId: 'agent-a',
            accountId: account.accountId,
            appId: 'cli-frozen',
            credentialRef: 'credential-frozen'
          })
          memberBot = { ...memberBot, status: 'published', version: 2 }
        }
        return { status: 'applied' }
      })
    })

    await expect(service.publishMemberBot('agent-a'))
      .rejects.toThrow('不会创建第二个应用')

    memberBot = { ...memberBot, status: 'disabled', version: 2 }
    const reactivated = await service.publishMemberBot('agent-a')

    expect(create).not.toHaveBeenCalled()
    expect(intentCreates).toBe(0)
    expect(reconcile).toHaveBeenCalledWith(expect.objectContaining({
      publicationIntentId: 'intent-frozen',
      remoteAppId: 'cli-frozen'
    }))
    expect(advancedStates).toEqual([
      'session_verified',
      'app_created',
      'bot_configured',
      'version_published',
      'connection_verified',
      'completed'
    ])
    expect(storedCredentials).toHaveLength(1)
    expect(channels.createMessage).not.toHaveBeenCalled()
    expect(reactivated.channels[0].memberBots).toContainEqual(expect.objectContaining({
      agentId: 'agent-a',
      appId: 'cli-frozen',
      publicationStatus: 'published'
    }))
  })

  it('fails before creating an intent when an assigned avatar has no safe Main resolver', async () => {
    const owner = identity()
    const provision = vi.fn()
    const commands: string[] = []
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore(),
      developerSession: developerSession(owner),
      memberBotProvisioner: { create: provision },
      core: channelCore((method) => {
        commands.push(method)
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({ account: connectedAccount(owner) })
        }
        if (method === 'members.get') return presentAgent('agent-a', {
          avatarRef: 'rovai://member-avatar/builtin/luoke/v1'
        })
        return { status: 'applied' }
      })
    })

    await expect(service.publishMemberBot('agent-a'))
      .rejects.toThrow('feishu_member_bot_avatar_unavailable')

    expect(provision).not.toHaveBeenCalled()
    expect(commands).not.toContain('channels.feishu.publicationIntent.create')
  })

  it('fails closed on developer identity drift without creating an app', async () => {
    const owner = identity()
    const provision = vi.fn()
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore(),
      developerSession: developerSession(identity({ userId: 'different-owner' })),
      memberBotProvisioner: { create: provision },
      core: channelCore((method) => {
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({ account: connectedAccount(owner) })
        }
        return { status: 'applied' }
      })
    })

    await expect(service.publishMemberBot('agent-a')).rejects.toThrow('账号已变化')

    expect(provision).not.toHaveBeenCalled()
  })

  it('does not persist a placeholder account when login cannot produce a complete identity', async () => {
    const commands: string[] = []
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore(),
      developerSession: {
        async beginLogin() { throw new Error('feishu_developer_identity_incomplete') },
        async inspect() { return { status: 'invalid', reason: 'missing' } },
        async requireExpectedIdentity() { throw new Error('not_used') },
        async disconnect() {}
      },
      core: channelCore((method) => {
        commands.push(method)
        return method === 'channels.feishu.snapshot' ? coreSnapshot() : { status: 'applied' }
      })
    })

    await expect(service.connect()).rejects.toThrow('feishu_developer_identity_incomplete')

    expect(commands).not.toContain('channels.feishu.account.upsert')
    expect((await service.get()).activeQrAttempt).toMatchObject({
      stage: 'failed',
      detail: '已登录飞书，但未能读取完整的账号与企业信息。请关闭后重试。'
    })
  })

  it('treats a cancelled account switch as a quiet no-op', async () => {
    const account = connectedAccount()
    const commands: string[] = []
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore(),
      developerSession: {
        async beginLogin() { throw new Error('feishu_login_cancelled') },
        async inspect() { return { status: 'valid', identity: identity() } },
        async requireExpectedIdentity() { return identity() },
        async disconnect() {}
      },
      core: channelCore((method) => {
        commands.push(method)
        if (method === 'channels.feishu.snapshot') return coreSnapshot({ account })
        return { status: 'applied' }
      })
    })

    await expect(service.connect()).resolves.toMatchObject({
      activeQrAttempt: null,
      channels: [{ connection: { status: 'connected' } }]
    })

    expect(commands).not.toContain('channels.feishu.account.expire')
    expect((await service.get()).channels[0].connection.status).toBe('connected')
  })

  it('quietly closes a cancelled first login without creating account state', async () => {
    const commands: string[] = []
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore(),
      developerSession: {
        async beginLogin() { throw new Error('feishu_login_cancelled') },
        async inspect() { return { status: 'invalid', reason: 'missing' } },
        async requireExpectedIdentity() { throw new Error('not_used') },
        async disconnect() {}
      },
      core: channelCore((method) => {
        commands.push(method)
        return method === 'channels.feishu.snapshot' ? coreSnapshot() : { status: 'applied' }
      })
    })

    await expect(service.connect()).resolves.toMatchObject({
      activeQrAttempt: null,
      channels: [{ connection: { status: 'not_connected', account: null } }]
    })

    expect(commands).not.toContain('channels.feishu.account.upsert')
  })

  it('discards a pending session only when Core definitively rejects the switch', async () => {
    const account = connectedAccount()
    const activatePendingLogin = vi.fn(async () => undefined)
    const discardPendingLogin = vi.fn(async () => identity())
    const commands: string[] = []
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore(),
      developerSession: {
        async beginLogin() { return identity({ userId: 'replacement-owner' }) },
        pendingConnection: () => ({
          identity: identity({ userId: 'replacement-owner' }),
          session: { cookies: [] }
        }),
        activatePendingLogin,
        discardPendingLogin,
        async inspect() { return { status: 'valid', identity: identity() } },
        async requireExpectedIdentity() { return identity() },
        async disconnect() {}
      },
      core: channelCore((method) => {
        commands.push(method)
        if (method === 'channels.feishu.snapshot') return coreSnapshot({ account })
        if (method === 'channels.feishu.account.commitConnection') {
          return { status: 'rejected', code: 'core_switch_failed', payload: {} }
        }
        return { status: 'applied' }
      })
    })

    await expect(service.connect()).resolves.toMatchObject({ activeQrAttempt: { stage: 'failed', detail: expect.stringContaining('原连接已保留') } })

    expect(discardPendingLogin).toHaveBeenCalledTimes(1)
    expect(activatePendingLogin).not.toHaveBeenCalled()
    expect(commands).not.toContain('channels.feishu.account.expire')
  })

  it('recovers a lost commit acknowledgement with the same command ID before activating', async () => {
    const session = developerSession()
    const attempts: unknown[] = []
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore(), developerSession: session,
      core: channelCore((method, params) => {
        if (method === 'channels.feishu.snapshot') return coreSnapshot({ account: connectedAccount() })
        if (method === 'channels.feishu.account.commitConnection') {
          attempts.push(params)
          if (attempts.length === 1) throw new Error('lost acknowledgement')
          return { status: 'applied', payload: { sessionRevision: 2 } }
        }
        return { status: 'applied' }
      })
    })
    expect((await service.connect()).activeQrAttempt).toBeNull()
    expect(attempts).toHaveLength(2)
    expect(attempts[0]).toEqual(attempts[1])
    expect(session.activatePendingLogin).toHaveBeenCalledWith(2)
    expect(session.discardPendingLogin).not.toHaveBeenCalled()
  })

  it.each(['transport failure', 'truncated receipt'])(
    'retains an uncertain commit after %s, locks cancellation and resumes via a result check', async (failure) => {
    const session = developerSession()
    let unavailable = true
    const commands: unknown[] = []
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore(), developerSession: session,
      core: channelCore((method, params) => {
        if (method === 'channels.feishu.snapshot') return coreSnapshot({ account: connectedAccount() })
        if (method === 'channels.feishu.account.commitConnection') {
          commands.push(params)
          if (unavailable) {
            if (failure === 'truncated receipt') return { status: 'applied', payload: {} }
            throw new Error('offline')
          }
          return { status: 'applied', payload: { sessionRevision: 3 } }
        }
        return { status: 'applied' }
      })
    })
    const result = await service.connect()
    expect(result.activeQrAttempt).toMatchObject({ stage: 'saving_local_session', commitUncertain: true })
    const attemptId = result.activeQrAttempt!.attemptId
    await service.cancelQrAttempt(attemptId)
    await service.disconnect()
    await expect(service.connect()).rejects.toThrow('正在进行')
    expect(session.discardPendingLogin).not.toHaveBeenCalled()
    expect(session.disconnect).not.toHaveBeenCalled()
    unavailable = false
    await service.refreshLoginQr(attemptId)
    expect((await service.get()).activeQrAttempt).toBeNull()
    expect(commands.every((command) => JSON.stringify(command) === JSON.stringify(commands[0]))).toBe(true)
    expect(session.activatePendingLogin).toHaveBeenCalledWith(3)
  })

  it.each([false, true])('waits for session activation before projecting the committed account (replacement: %s)', async (replacement) => {
    const previous = replacement ? connectedAccount() : null
    const owner = identity({ userId: 'next-owner', userName: '新账号' })
    const session = developerSession(owner)
    let release!: () => void
    session.activatePendingLogin = vi.fn(() => new Promise<void>((resolve) => { release = resolve }))
    let account = previous
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore(), developerSession: session,
      core: channelCore((method) => {
        if (method === 'channels.feishu.snapshot') return coreSnapshot({ account })
        if (method === 'channels.feishu.account.commitConnection') {
          account = connectedAccount(owner)
          return { status: 'applied', payload: { sessionRevision: 2 } }
        }
        return { status: 'applied' }
      })
    })
    const connecting = service.connect()
    await vi.waitFor(() => expect(session.activatePendingLogin).toHaveBeenCalled())
    const pending = await service.get()
    expect(pending.activeQrAttempt?.stage).toBe('saving_local_session')
    expect(pending.channels[0].connection).toMatchObject(replacement
      ? { status: 'connected', account: { userName: 'Murray' } }
      : { status: 'not_connected', account: null })
    release()
    const activated = await connecting
    expect(activated.activeQrAttempt).toBeNull()
    expect(activated.channels[0].connection).toMatchObject({ status: 'connected', account: { userName: '新账号' } })
  })

  it('locks cancellation while the actual local commit is in flight', async () => {
    const session = developerSession()
    let resolve!: (value: unknown) => void
    const commit = new Promise((done) => { resolve = done })
    const started = vi.fn()
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore(), developerSession: session,
      core: channelCore((method) => {
        if (method === 'channels.feishu.snapshot') return coreSnapshot()
        if (method === 'channels.feishu.account.commitConnection') { started(); return commit }
        return { status: 'applied' }
      })
    })
    const connecting = service.connect()
    await vi.waitFor(() => expect(started).toHaveBeenCalled())
    const attemptId = (await service.get()).activeQrAttempt!.attemptId
    await service.cancelQrAttempt(attemptId)
    expect((await service.get()).activeQrAttempt?.stage).toBe('saving_local_session')
    expect(session.activatePendingLogin).not.toHaveBeenCalled()
    resolve({ status: 'applied', payload: { sessionRevision: 1 } })
    expect((await connecting).activeQrAttempt).toBeNull()
    expect(session.discardPendingLogin).not.toHaveBeenCalled()
  })

  it.each(['feishu_login_timeout', 'feishu_login_scan_timeout', 'feishu_login_handoff_timeout',
    'feishu_login_identity_timeout', 'feishu_request_timeout', 'feishu_login_expired'])(
    'keeps %s quiet and lets the QR region start one isolated replacement', async (code) => {
      const session = developerSession()
      const options: NonNullable<Parameters<typeof session.beginLogin>[0]>[] = []
      session.beginLogin = vi.fn(async (input) => {
        options.push(input!)
        input?.onStatus?.('awaiting_scan')
        input?.onQrReady?.({ payload: `data:image/png;base64,qr-${options.length}`, expiresAt: null })
        if (options.length === 1) throw new Error(code)
        return new Promise<FeishuDeveloperIdentity>((_, reject) => {
          input?.signal?.addEventListener('abort', () => reject(new Error('feishu_login_cancelled')), { once: true })
        })
      })
      const service = new ChannelSettingsService({
        credentialStore: memoryCredentialStore(), developerSession: session,
        core: channelCore(() => coreSnapshot({ account: connectedAccount() }))
      })
      const first = (await service.connect()).activeQrAttempt!
      expect(first).toMatchObject({ stage: code.endsWith('_expired') ? 'expired' : 'awaiting_refresh', qrDataUrl: null })
      if (!code.endsWith('_expired')) expect(first.detail).not.toMatch(/超时|过期|失败/u)
      const refreshing = service.refreshLoginQr(first.attemptId)
      await vi.waitFor(() => expect(options).toHaveLength(2))
      const next = (await service.get()).activeQrAttempt!
      expect(next.attemptId).not.toBe(first.attemptId)
      expect(next.stage).toBe('awaiting_scan')
      expect(await service.refreshLoginQr(first.attemptId)).toBe(false)
      options[0].onStatus?.('scan_confirmed')
      options[0].onQrReady?.({ payload: 'data:image/png;base64,late', expiresAt: null })
      expect((await service.get()).activeQrAttempt).toEqual(next)
      await service.cancelQrAttempt(next.attemptId)
      await refreshing
      expect(session.activatePendingLogin).not.toHaveBeenCalled()
      expect((await service.get()).channels[0].connection.status).toBe('connected')
      expect((await service.get()).activeQrAttempt).toBeNull()
    }
  )

  it('ignores late QR, stage and failure callbacks from a cancelled attempt', async () => {
    const session = developerSession()
    const options: NonNullable<Parameters<typeof session.beginLogin>[0]>[] = []
    const fail: ((error: Error) => void)[] = []
    session.beginLogin = vi.fn((input) => {
      options.push(input!)
      return new Promise<FeishuDeveloperIdentity>((_, reject) => { fail.push(reject) })
    })
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore(), developerSession: session,
      core: channelCore(() => coreSnapshot({ account: connectedAccount() }))
    })
    const first = service.connect()
    await vi.waitFor(() => expect(options).toHaveLength(1))
    const old = (await service.get()).activeQrAttempt!.attemptId
    await service.cancelQrAttempt(old)
    const second = service.connect()
    await vi.waitFor(() => expect(options).toHaveLength(2))
    options[1].onStatus?.('scan_confirmed')
    options[1].onQrReady?.({ payload: 'stale-image', expiresAt: null })
    options[1].onStatus?.('awaiting_scan')
    options[0].onStatus?.('failed')
    options[0].onQrReady?.({ payload: 'old-image', expiresAt: null })
    fail[0](new Error('feishu_login_cancelled'))
    await first
    expect((await service.get()).activeQrAttempt).toMatchObject({ stage: 'scan_confirmed', qrDataUrl: null })
    expect(session.discardPendingLogin).not.toHaveBeenCalled()
    const current = (await service.get()).activeQrAttempt!.attemptId
    await service.cancelQrAttempt(current)
    fail[1](new Error('feishu_login_cancelled'))
    await second
  })

  it('fails before provisioning when the developer session has expired', async () => {
    const owner = identity()
    const provision = vi.fn()
    const expiredSession = developerSession(owner)
    expiredSession.inspect.mockResolvedValue({ status: 'invalid', reason: 'expired' })
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore(),
      developerSession: expiredSession,
      memberBotProvisioner: { create: provision },
      core: channelCore((method) => {
        if (method === 'channels.feishu.snapshot') return coreSnapshot({ account: connectedAccount(owner) })
        return { status: 'applied' }
      })
    })

    await expect(service.publishMemberBot('agent-a')).rejects.toThrow('登录已过期')

    expect(provision).not.toHaveBeenCalled()
  })

  it('disconnects only the developer session and preserves member Bot credentials', async () => {
    const owner = identity()
    const session = developerSession(owner)
    const credential = { appId: 'cli-member', appSecret: 'member-secret' }
    const credentialStore = memoryCredentialStore({ 'feishu-member-existing': credential })
    let account = connectedAccount(owner)
    const service = new ChannelSettingsService({
      credentialStore,
      developerSession: session,
      core: channelCore((method) => {
        if (method === 'channels.feishu.snapshot') return coreSnapshot({ account })
        if (method === 'channels.feishu.account.disconnect') {
          account = { ...account, status: 'disconnected', version: 2 }
          return { status: 'applied' }
        }
        return { status: 'applied' }
      })
    })

    await service.disconnect()

    expect(session.disconnect).toHaveBeenCalledTimes(1)
    expect(credentialStore.values.get('feishu-member-existing')).toEqual(credential)
  })

  it('keeps a failed connection retry recoverable before completing the same Bot binding', async () => {
    const owner = identity()
    const credentialStore = memoryCredentialStore()
    let publicationIntent: Record<string, unknown> | null = null
    let memberBots: Record<string, unknown>[] = []
    let connectCount = 0
    const createChannel = vi.fn(() => ({
      botIdentity: { openId: 'bot-open-id', name: '审阅员' },
      on: vi.fn(() => () => undefined),
      connect: vi.fn(async () => {
        connectCount += 1
        if (connectCount <= 2) throw new Error('handshake_failed')
      }),
      disconnect: vi.fn(async () => undefined)
    })) as unknown as NonNullable<ChannelHostDependencies['createChannel']>
    const service = new ChannelSettingsService({
      credentialStore,
      developerSession: developerSession(owner),
      memberBotProvisioner: {
        async create(input) {
          await input.onRemoteAppCreated?.({
            appId: 'cli-retry',
            creationMode: 'template'
          })
          return {
            appId: 'cli-retry',
            appSecret: 'retry-secret',
            ownerOpenId: 'ou_owner_retry',
            botDisplayName: '审阅员',
            publishedVersionId: null
          }
        }
      },
      createChannel,
      core: channelCore((method, rawParams) => {
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({
            account: connectedAccount(owner),
            memberBots,
            publicationIntents: publicationIntent ? [publicationIntent] : []
          })
        }
        if (method === 'members.get') return presentAgent()
        const params = rawParams as { command?: Record<string, unknown> }
        if (method === 'channels.feishu.publicationIntent.create') {
          publicationIntent = {
            ...params.command,
            state: 'created',
            remoteAppId: null,
            credentialRef: null,
            lastCompletedStep: null,
            failureCode: null,
            version: 1,
            createdAt: '2026-08-27T00:00:00Z',
            updatedAt: '2026-08-27T00:00:00Z'
          }
        } else if (method === 'channels.feishu.publicationIntent.advance' && publicationIntent) {
          publicationIntent = {
            ...publicationIntent,
            ...params.command,
            version: Number(publicationIntent.version) + 1,
            updatedAt: '2026-08-27T00:01:00Z'
          }
        } else if (
          method === 'channels.feishu.publicationIntent.storeCredential'
          && publicationIntent
        ) {
          const command = params.command ?? {}
          const credential = command.credential as { appSecret?: string } | undefined
          credentialStore.values.set(String(command.credentialRef), {
            appId: String(command.remoteAppId),
            appSecret: String(credential?.appSecret)
          })
          publicationIntent = {
            ...publicationIntent,
            state: 'credentials_read',
            credentialRef: command.credentialRef,
            lastCompletedStep: 'credentials_read',
            version: Number(publicationIntent.version) + 1
          }
        } else if (method === 'channels.feishu.memberBot.upsert') {
          expect(params.command).toMatchObject({ ownerOpenId: 'ou_owner_retry' })
          memberBots = [{
            agentId: 'agent-a',
            accountId: connectedAccount(owner).accountId,
            appId: 'cli-retry',
            botDisplayName: '审阅员',
            credentialRef: params.command?.credentialRef,
            status: 'published',
            failureCode: null,
            version: 1,
            ownerIdentityStatus: 'verified'
          }]
        }
        return { status: 'applied' }
      })
    })

    await expect(service.publishMemberBot('agent-a')).resolves.toMatchObject({
      activeProvisioning: { stage: 'connecting_bot', detail: 'Bot 已发布，正在重连。', failureCode: null }
    })
    expect(await service.get()).toMatchObject({
      channels: [{ memberBots: [expect.objectContaining({
        agentId: 'agent-a',
        appId: 'cli-retry',
        publicationStatus: 'published', connectionStatus: 'reconnecting'
      })] }]
    })
    expect([...credentialStore.values.values()]).toContainEqual({
      appId: 'cli-retry',
      appSecret: 'retry-secret'
    })
    await expect(service.retryMemberBot('agent-a')).resolves.toMatchObject({
      activeProvisioning: { stage: 'connecting_bot', detail: 'Bot 已发布，正在重连。' }
    })
    expect(publicationIntent).toMatchObject({
      state: 'failed_recoverable',
      remoteAppId: 'cli-retry',
      lastCompletedStep: 'version_published'
    })
    const retried = await service.retryMemberBot('agent-a')

    expect(retried.activeProvisioning).toMatchObject({
      agentId: 'agent-a',
      stage: 'completed',
      remoteAppId: 'cli-retry'
    })
    expect(retried.channels[0].memberBots).toContainEqual(expect.objectContaining({
      agentId: 'agent-a',
      publicationStatus: 'published'
    }))
    expect(publicationIntent).toMatchObject({ state: 'completed' })
  })

  it('persists unknown remote state and blocks a second app creation attempt', async () => {
    const owner = identity()
    const unknownError = Object.assign(new Error('provisioning_transport_lost'), {
      code: 'provisioning_transport_lost',
      remoteState: 'create_outcome_unknown' as const
    })
    const provision = vi.fn(async (
      _input: Parameters<FeishuMemberBotProvisioner['create']>[0]
    ) => {
      throw unknownError
    })
    let publicationIntent: Record<string, unknown> | null = null
    let createCount = 0
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore(),
      developerSession: developerSession(owner),
      memberBotProvisioner: { create: provision },
      core: channelCore((method, rawParams) => {
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({
            account: connectedAccount(owner),
            publicationIntents: publicationIntent ? [publicationIntent] : []
          })
        }
        if (method === 'members.get') return presentAgent()
        const params = rawParams as { command?: Record<string, unknown> }
        if (method === 'channels.feishu.publicationIntent.create') {
          createCount += 1
          publicationIntent = {
            ...params.command,
            state: 'created',
            remoteAppId: null,
            credentialRef: null,
            lastCompletedStep: null,
            failureCode: null,
            version: 1,
            createdAt: '2026-08-27T00:00:00Z',
            updatedAt: '2026-08-27T00:00:00Z'
          }
        } else if (method === 'channels.feishu.publicationIntent.advance' && publicationIntent) {
          publicationIntent = {
            ...publicationIntent,
            ...params.command,
            version: Number(publicationIntent.version) + 1,
            updatedAt: '2026-08-27T00:01:00Z'
          }
        }
        return { status: 'applied' }
      })
    })

    await expect(service.publishMemberBot('agent-a')).rejects.toThrow('provisioning_transport_lost')
    await expect(service.publishMemberBot('agent-a')).rejects.toThrow('避免重复创建应用')

    expect(provision).toHaveBeenCalledTimes(1)
    expect(createCount).toBe(1)
    expect(publicationIntent).toMatchObject({
      state: 'failed_unknown_remote_state',
      remoteAppId: null
    })
  })

  it('does not expose an in-memory App ID when the durable freeze also fails', async () => {
    const owner = identity()
    let publicationIntent: Record<string, unknown> | null = null
    let advanceCalls = 0
    const create = vi.fn(async (
      input: Parameters<FeishuMemberBotProvisioner['create']>[0]
    ) => {
      try {
        await input.onRemoteAppCreated?.({
          appId: 'cli-not-frozen',
          creationMode: 'template'
        })
      } catch {
        throw Object.assign(new Error('core_freeze_failed'), {
          code: 'core_freeze_failed',
          remoteState: 'create_outcome_unknown' as const
        })
      }
      throw new Error('expected durable freeze to fail')
    })
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore(),
      developerSession: developerSession(owner),
      memberBotProvisioner: { create },
      createChannel: fakeCreateChannel(),
      core: channelCore((method, rawParams) => {
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({
            account: connectedAccount(owner),
            publicationIntents: publicationIntent ? [publicationIntent] : []
          })
        }
        if (method === 'members.get') return presentAgent()
        const params = rawParams as { command?: Record<string, unknown> }
        if (method === 'channels.feishu.publicationIntent.create') {
          publicationIntent = {
            ...params.command,
            state: 'created',
            remoteAppId: null,
            credentialRef: null,
            lastCompletedStep: null,
            failureCode: null,
            version: 1,
            createdAt: '2026-08-27T00:00:00Z',
            updatedAt: '2026-08-27T00:00:00Z'
          }
          return { status: 'applied' }
        }
        if (method === 'channels.feishu.publicationIntent.advance') {
          advanceCalls += 1
          if (advanceCalls === 1 && publicationIntent) {
            publicationIntent = {
              ...publicationIntent,
              ...params.command,
              version: 2,
              updatedAt: '2026-08-27T00:01:00Z'
            }
            return { status: 'applied' }
          }
          throw new Error('core_publication_write_unavailable')
        }
        return { status: 'applied' }
      })
    })

    await expect(service.publishMemberBot('agent-a')).rejects.toThrow('core_freeze_failed')

    expect((await service.get()).activeProvisioning).toMatchObject({
      stage: 'unknown_remote_state',
      remoteAppId: null
    })
    expect(publicationIntent).toMatchObject({
      state: 'session_verified',
      remoteAppId: null
    })
  })

  it('keeps an Event timeout recoverable after App-ID freeze and reconciles the same app', async () => {
    const owner = identity()
    const credentialStore = memoryCredentialStore()
    let publicationIntent: Record<string, unknown> | null = null
    let memberBots: Record<string, unknown>[] = []
    let intentCreates = 0
    const eventError = Object.assign(new Error('feishu_console_event_verification_failed'), {
      code: 'feishu_console_event_verification_failed',
      remoteState: 'known_frozen' as const
    })
    const create = vi.fn(async (
      input: Parameters<FeishuMemberBotProvisioner['create']>[0]
    ) => {
      await input.onRemoteAppCreated?.({
        appId: 'cli-event-timeout',
        creationMode: 'template'
      })
      input.onProgress?.('configuration_waiting', 'cli-event-timeout')
      throw eventError
    })
    const reconcile = vi.fn(async () => ({
      appId: 'cli-event-timeout',
      appSecret: 'event-timeout-secret',
      ownerOpenId: 'ou_owner_event_timeout',
      botDisplayName: '审阅员',
      publishedVersionId: 'version_2'
    }))
    const service = new ChannelSettingsService({
      credentialStore,
      developerSession: developerSession(owner),
      memberBotProvisioner: { create, reconcile },
      createChannel: fakeCreateChannel(),
      core: channelCore((method, rawParams) => {
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({
            account: connectedAccount(owner),
            memberBots,
            publicationIntents: publicationIntent ? [publicationIntent] : []
          })
        }
        if (method === 'members.get') return presentAgent()
        const params = rawParams as { command?: Record<string, unknown> }
        if (method === 'channels.feishu.publicationIntent.create') {
          intentCreates += 1
          publicationIntent = {
            ...params.command,
            state: 'created',
            remoteAppId: null,
            credentialRef: null,
            lastCompletedStep: null,
            failureCode: null,
            version: 1,
            createdAt: '2026-08-27T00:00:00Z',
            updatedAt: '2026-08-27T00:00:00Z'
          }
        } else if (method === 'channels.feishu.publicationIntent.advance' && publicationIntent) {
          publicationIntent = {
            ...publicationIntent,
            ...params.command,
            version: Number(publicationIntent.version) + 1,
            updatedAt: '2026-08-27T00:01:00Z'
          }
        } else if (method === 'channels.feishu.memberBot.upsert') {
          memberBots = [{
            agentId: 'agent-a',
            accountId: connectedAccount(owner).accountId,
            appId: params.command?.appId,
            botDisplayName: params.command?.botDisplayName,
            credentialRef: params.command?.credentialRef,
            status: 'published',
            failureCode: null,
            version: 1
          }]
        }
        return { status: 'applied' }
      })
    })

    await expect(service.publishMemberBot('agent-a'))
      .rejects.toThrow('feishu_console_event_verification_failed')
    expect(publicationIntent).toMatchObject({
      state: 'failed_recoverable',
      remoteAppId: 'cli-event-timeout',
      lastCompletedStep: 'app_created'
    })
    expect((await service.get()).activeProvisioning).toMatchObject({
      stage: 'failed',
      remoteAppId: 'cli-event-timeout',
      detail: expect.stringContaining('原应用已保留')
    })

    await expect(service.retryMemberBot('agent-a')).resolves.toMatchObject({
      activeProvisioning: { stage: 'completed', remoteAppId: 'cli-event-timeout' }
    })
    expect(create).toHaveBeenCalledTimes(1)
    expect(reconcile).toHaveBeenCalledTimes(1)
    expect(reconcile).toHaveBeenCalledWith(expect.objectContaining({
      remoteAppId: 'cli-event-timeout'
    }))
    expect(intentCreates).toBe(1)
    expect(publicationIntent).toMatchObject({
      state: 'completed',
      remoteAppId: 'cli-event-timeout'
    })
  })

  it('projects a frozen failed publication intent after a Desktop restart', async () => {
    const account = connectedAccount()
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore(),
      core: channelCore((method) => {
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({
            account,
            publicationIntents: [{
              publicationIntentId: 'intent-unknown',
              agentId: 'agent-a',
              accountId: account.accountId,
              expectedUserIdDigest: account.userIdDigest,
              expectedTenantId: account.tenantId,
              requestedAppName: '审阅员',
              provisioningMode: 'developer_session',
              state: 'failed_unknown_remote_state',
              remoteAppId: 'cli-frozen',
              credentialRef: null,
              lastCompletedStep: 'session_verified',
              failureCode: 'feishu_console_event_verification_failed',
              version: 3,
              createdAt: '2026-08-27T00:00:00Z',
              updatedAt: '2026-08-27T00:01:00Z'
            }]
          })
        }
        throw new Error(`unexpected method: ${method}`)
      })
    })

    const snapshot = await service.get()

    expect(snapshot.channels[0].memberBots).toContainEqual(expect.objectContaining({
      agentId: 'agent-a',
      publicationStatus: 'failed',
      botDisplayName: '审阅员',
      appId: 'cli-frozen',
      connectionStatus: 'unknown',
      published: false,
      managementUrl: 'https://open.feishu.cn/app/cli-frozen/baseinfo',
      failureCode: 'feishu_console_event_verification_failed'
    }))
  })

  it('reconciles the frozen remote app on an explicit retry without creating another app', async () => {
    const owner = identity()
    const credentialStore = memoryCredentialStore()
    const create = vi.fn()
    const reconcile = vi.fn(async () => ({
      appId: 'cli-published-remotely',
      appSecret: 'recovered-secret',
      ownerOpenId: 'ou_owner_published_remotely',
      botDisplayName: '审阅员',
      publishedVersionId: 'version_1'
    }))
    let publicationIntent: Record<string, unknown> = {
      publicationIntentId: 'intent-unknown',
      agentId: 'agent-a',
      accountId: connectedAccount(owner).accountId,
      expectedUserIdDigest: connectedAccount(owner).userIdDigest,
      expectedTenantId: owner.tenantId,
      requestedAppName: '审阅员',
      provisioningMode: 'developer_session',
      state: 'failed_unknown_remote_state',
      remoteAppId: 'cli-published-remotely',
      credentialRef: null,
      lastCompletedStep: null,
      failureCode: 'feishu_console_release_version_http_400',
      version: 4,
      createdAt: '2026-08-27T00:00:00Z',
      updatedAt: '2026-08-27T00:01:00Z'
    }
    let memberBots: Record<string, unknown>[] = []
    let intentCreates = 0
    const memberBotProvisioner = { create, reconcile } as FeishuMemberBotProvisioner
    const avatarSource = {
      pngBytes: new Uint8Array([4, 5, 6]),
      width: 192,
      height: 192
    }
    const service = new ChannelSettingsService({
      credentialStore,
      developerSession: developerSession(owner),
      memberBotProvisioner,
      memberBotAvatarSource: { resolve: vi.fn(async () => avatarSource) },
      createChannel: fakeCreateChannel(),
      core: channelCore((method, rawParams) => {
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({
            account: connectedAccount(owner),
            memberBots,
            publicationIntents: [publicationIntent]
          })
        }
        if (method === 'members.get') return presentAgent('agent-a', {
          avatarRef: 'rovai://member-avatar/builtin/luoke/v1'
        })
        const params = rawParams as { command?: Record<string, unknown> }
        if (method === 'channels.feishu.publicationIntent.create') intentCreates += 1
        if (method === 'channels.feishu.publicationIntent.advance') {
          publicationIntent = {
            ...publicationIntent,
            ...params.command,
            version: Number(publicationIntent.version) + 1,
            updatedAt: '2026-08-27T00:02:00Z'
          }
        }
        if (method === 'channels.feishu.publicationIntent.storeCredential') {
          const command = params.command ?? {}
          const credential = command.credential as { appSecret?: string } | undefined
          credentialStore.values.set(String(command.credentialRef), {
            appId: String(command.remoteAppId),
            appSecret: String(credential?.appSecret)
          })
          publicationIntent = {
            ...publicationIntent,
            state: 'credentials_read',
            credentialRef: command.credentialRef,
            lastCompletedStep: 'credentials_read',
            version: Number(publicationIntent.version) + 1
          }
        }
        if (method === 'channels.feishu.memberBot.upsert') {
          memberBots = [{
            agentId: 'agent-a',
            accountId: connectedAccount(owner).accountId,
            appId: 'cli-published-remotely',
            botDisplayName: '审阅员',
            credentialRef: params.command?.credentialRef,
            status: 'published',
            failureCode: null,
            version: 1
          }]
        }
        return { status: 'applied' }
      })
    })

    const recovered = await service.publishMemberBot('agent-a')

    expect(create).not.toHaveBeenCalled()
    expect(reconcile).toHaveBeenCalledWith(expect.objectContaining({
      publicationIntentId: 'intent-unknown',
      remoteAppId: 'cli-published-remotely',
      expectedDeveloperIdentity: { userId: owner.userId, tenantId: owner.tenantId },
      appDescription: 'Rovai AI Teammate · 代码审阅',
      avatarSource
    }))
    expect(intentCreates).toBe(0)
    const storedCredential = [...credentialStore.values.entries()][0]
    expect(storedCredential?.[1]).toEqual({
      appId: 'cli-published-remotely',
      appSecret: 'recovered-secret'
    })
    expect(publicationIntent).toMatchObject({
      state: 'completed',
      remoteAppId: 'cli-published-remotely',
      credentialRef: storedCredential?.[0]
    })
    expect(recovered.activeProvisioning).toMatchObject({
      stage: 'completed',
      remoteAppId: 'cli-published-remotely'
    })
  })

  it('rechecks online readiness on retry for a completed Bot without changing its app id', async () => {
    const owner = identity()
    const credentialRef = 'credential-agent-a'
    const credentialStore = memoryCredentialStore({
      [credentialRef]: { appId: 'cli-frozen', appSecret: 'existing-secret' }
    })
    const create = vi.fn()
    const reconcile = vi.fn(async () => ({
      appId: 'cli-frozen',
      appSecret: 'existing-secret',
      ownerOpenId: 'ou_owner_frozen',
      botDisplayName: '审阅员',
      publishedVersionId: 'version_2'
    }))
    let publicationIntent: Record<string, unknown> = {
      publicationIntentId: 'intent-completed',
      agentId: 'agent-a',
      accountId: connectedAccount(owner).accountId,
      expectedUserIdDigest: connectedAccount(owner).userIdDigest,
      expectedTenantId: owner.tenantId,
      requestedAppName: '审阅员',
      provisioningMode: 'developer_session',
      state: 'completed',
      remoteAppId: 'cli-frozen',
      credentialRef,
      lastCompletedStep: 'completed',
      failureCode: null,
      version: 7,
      createdAt: '2026-08-27T00:00:00Z',
      updatedAt: '2026-08-27T00:01:00Z'
    }
    const memberBot = {
      agentId: 'agent-a',
      accountId: connectedAccount(owner).accountId,
      brand: 'feishu',
      appId: 'cli-frozen',
      ownerIdentityStatus: 'verified',
      botDisplayName: '审阅员',
      credentialRef,
      status: 'published',
      failureCode: null,
      version: 3
    }
    const service = new ChannelSettingsService({
      credentialStore,
      developerSession: developerSession(owner),
      memberBotProvisioner: { create, reconcile },
      memberBotAvatarSource: {
        resolve: vi.fn(async () => ({
          pngBytes: new Uint8Array([4, 5, 6]),
          width: 192,
          height: 192
        }))
      },
      createChannel: fakeCreateChannel(),
      core: channelCore((method, rawParams) => {
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({
            account: connectedAccount(owner),
            memberBots: [memberBot],
            publicationIntents: [publicationIntent]
          })
        }
        if (method === 'members.get') return presentAgent()
        const params = rawParams as { command?: Record<string, unknown> }
        if (method === 'channels.feishu.publicationIntent.advance') {
          publicationIntent = {
            ...publicationIntent,
            ...params.command,
            version: Number(publicationIntent.version) + 1,
            updatedAt: '2026-08-27T00:02:00Z'
          }
        }
        return { status: 'applied' }
      })
    })

    await expect(service.retryMemberBot('agent-a')).resolves.toMatchObject({
      activeProvisioning: { stage: 'completed', remoteAppId: 'cli-frozen' }
    })
    expect(create).not.toHaveBeenCalled()
    expect(reconcile).toHaveBeenCalledWith(expect.objectContaining({
      remoteAppId: 'cli-frozen',
      publicationIntentId: 'intent-completed'
    }))
    expect(publicationIntent).toMatchObject({
      state: 'completed',
      remoteAppId: 'cli-frozen',
      credentialRef
    })
  })

  it('shares the existing Bot connection with an explicit preview without admitting preview callbacks to Core', async () => {
    const harness = controlledChannels({ cli_a: { openId: 'ou_bot_a', name: '审阅员' } })
    const requests: string[] = []
    const previewResponse = { card: { type: 'raw' as const, data: { schema: '2.0', body: { elements: [] } } } }
    const executionPreview = {
      connected: vi.fn(async () => undefined),
      handleCardAction: vi.fn(async () => previewResponse)
    }
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore({ 'feishu-member-a': { appId: 'cli_a', appSecret: 'secret-a' } }),
      createChannel: harness.createChannel, executionPreview, ...inertInterval(),
      core: channelCore((method) => {
        requests.push(method)
        if (method === 'channels.feishu.snapshot') return coreSnapshot({ memberBots: [{
          agentId: 'agent-a', accountId: 'account-1', brand: 'feishu', appId: 'cli_a',
          botDisplayName: '审阅员', credentialRef: 'feishu-member-a', status: 'published',
          failureCode: null, version: 1, ownerIdentityStatus: 'verified'
        }] })
        if (method === 'agents.list') return [presentAgent()]
        if (method === 'channels.delivery.claim') return []
        return { status: 'applied', code: 'ok', payload: {} }
      })
    })
    await service.start()
    expect(harness.createChannel).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(executionPreview.connected).toHaveBeenCalledWith('agent-a', 'cli_a', expect.anything()))
    const result = await harness.handlers.get('cli_a:cardAction')!({
      messageId: 'om_preview', chatId: 'oc_preview', operator: { openId: 'ou_owner' },
      action: { tag: 'button', value: { action: 'execution_console_page', agentRunId: 'feishu-preview:fixture', pageIndex: 1, snapshotSequence: 1 } }
    })
    expect(result).toEqual(previewResponse)
    expect(harness.updateCard).not.toHaveBeenCalled()
    expect(requests).not.toContain('channels.executionConsole.page.authorize')
    expect(requests).not.toContain('channels.executionConsole.source')
    await service.stop()
  })

  it.each([FEISHU_PROVIDER_PROFILE, LARK_PROVIDER_PROFILE])(
    'sends $kind guest cards in the originating conversation and settles the applicant name', async profile => {
      const harness = controlledChannels({ cli_a: { openId: 'ou_bot', name: 'A' } })
      const ownerDigest = 'sha256:' + createHash('sha256').update(profile.kind + '-open\0ou_owner').digest('hex')
      const deliveries = ['group', 'topic'].map(kind => ({
        deliveryId: 'guest-' + kind, deliveryKind: 'guest_request', requestId: null,
        targetAppId: 'cli_a', credentialRef: 'credential-a', chatId: 'oc_' + kind,
        topicKey: kind === 'topic' ? 'om_root' : '', conversationKind: kind, attemptCount: 1,
        payload: { operation: 'send', requestId: kind, nonce: 'nonce', version: 1,
          ownerOpenId: 'ou_owner', ownerDigest, applicantOpenId: 'ou_guest' }
      }))
      const settlements: Array<Record<string, unknown>> = []
      const callbacks: Array<Record<string, unknown>> = []
      harness.getMembers.mockImplementation(async ({ path }) => {
        if (path.chat_id === 'oc_group') throw new Error('name_unavailable')
        return { code: 0, data: { items: [{ member_id: 'ou_guest', name: '林晓' }] } }
      })
      harness.send.mockImplementation(async chat => ({ messageId: 'om_' + chat }))
      const service = new ChannelSettingsService({
        profile, ...inertInterval(), createChannel: harness.createChannel,
        credentialStore: memoryCredentialStore({ 'credential-a': { appId: 'cli_a', appSecret: 'fixture' } }, () => profile.kind),
        core: channelCore((method, raw) => {
          if (method === `${profile.methodPrefix}snapshot`) return coreSnapshot({ memberBots: [{
            agentId: 'agent-a', accountId: 'account-1', brand: profile.kind, appId: 'cli_a',
            botDisplayName: 'A', credentialRef: 'credential-a', status: 'published',
            failureCode: null, version: 1, ownerIdentityStatus: 'verified'
          }] })
          if (method === `${profile.hostMethodPrefix}host.tick`) return { deliveries: deliveries.splice(0) }
          const command = (raw as { command?: Record<string, unknown> })?.command
          if (command && method === `${profile.hostMethodPrefix}deliveries.settle`) settlements.push(command)
          if (command && method === `${profile.methodPrefix}guestRequest.resolve`) {
            callbacks.push(command)
            return { status: 'applied', code: 'channel.guest.resolved', payload: { state: 'approved' } }
          }
          return { status: 'applied', payload: {} }
        })
      })
      const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
      try {
        await service.start()
        await vi.waitFor(() => expect(settlements).toHaveLength(2))
        for (const kind of ['group', 'topic']) {
          const chat = 'oc_' + kind
          const call = harness.send.mock.calls.find(([target]) => target === chat)!
          expect(call[2]).toEqual(kind === 'topic' ? { replyTo: 'om_root', replyInThread: true } : undefined)
          const [body, buttons] = call[1].card.body.elements
          expect(body.content).toBe('<at id="ou_owner"></at> <at id="ou_guest"></at> 想在本群使用队员。')
          expect(settlements).toContainEqual(expect.objectContaining({
            outcome: 'sent', externalDeliveryMessageId: 'om_' + chat,
            guestCard: { appId: 'cli_a', attemptCount: 1, requestId: kind, displayName: kind === 'topic' ? '林晓' : '群成员' }
          }))
          const operator = { open_id: 'ou_owner', ...(kind === 'topic' && { union_id: 'on_private' }) }
          await harness.handlers.get('cli_a:cardAction')!({
            messageId: 'om_' + chat, chatId: chat, operator: { openId: 'ou_owner' }, raw: { operator },
            action: { tag: 'button', value: buttons.columns[0].elements[0].behaviors[0].value }
          })
          expect(callbacks.at(-1)).toMatchObject({
            requestId: kind, action: 'approve', cardMessageId: 'om_' + chat,
            operatorOpenId: 'ou_owner', operatorUnionId: kind === 'topic' ? 'on_private' : null
          })
        }
        expect(harness.getMembers).toHaveBeenCalledTimes(2)
        const diagnostics = info.mock.calls.map(([line]) => String(line)).filter(line => line.includes('guest_request.callback'))
        expect(diagnostics).toEqual([
          `[${profile.kind}.bot.guest_request.callback] hasOperatorUnionId=false`,
          `[${profile.kind}.bot.guest_request.callback] hasOperatorUnionId=true`
        ])
      } finally {
        info.mockRestore()
        await service.stop()
      }
    }
  )

  it('gates non-owner input, keeps /new private-only, and trusts callback operator envelopes', async () => {
    let bound = false
    let groupGuestsEnabled: boolean | undefined = true
    let guestRejection: string | null = null
    const harness = controlledChannels({ cli_a: { openId: 'ou_bot_a', name: '审阅员' } })
    const commands: Array<{ method: string; command: Record<string, unknown> }> = []
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore({
        'feishu-member-a': { appId: 'cli_a', appSecret: 'secret-a' }
      }),
      createChannel: harness.createChannel,
      now: () => 200_000_000,
      ...inertInterval(),
      core: channelCore((method, rawParams) => {
        const command = ((rawParams as { command?: Record<string, unknown> } | undefined)?.command ?? {})
        commands.push({ method, command })
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({
            groupGuestsEnabled,
            memberBots: [{
              agentId: 'agent-a',
              accountId: 'account-1',
              brand: 'feishu',
              appId: 'cli_a',
              botDisplayName: '审阅员',
              credentialRef: 'feishu-member-a',
              status: 'published',
              failureCode: null,
              version: 1,
              ownerIdentityStatus: 'verified'
            }],
            transportConversations: [{
              channelConversationId: 'rvcc_group',
              bindingId: bound ? 'binding-a' : null,
              provider: 'feishu',
              tenantKey: 'tenant-1',
              chatId: 'oc_group',
              topicKey: '',
              conversationKind: 'group',
              threadId: bound ? 'thread-a' : null
            }]
          })
        }
        if (method === 'channels.inbound.observe') return { status: 'applied', code: 'channel.inbound.collecting', payload: { aggregateId: 'aggregate' } }
        if (method === 'channels.feishu.guestRequest.resolve') {
          if (guestRejection) return { status: 'rejected', code: guestRejection, payload: {} }
          return { status: 'applied', code: 'channel.guest.resolved', payload: { state: 'approved' } }
        }
        if (method === 'channels.feishu.owner.verify') {
          const owner = command.senderUserId === 'owner-user-id'
          return {
            status: 'applied',
            code: owner ? 'channel.owner.verified' : 'channel.owner.non_owner',
            payload: { classification: owner ? 'owner' : 'non_owner' }
          }
        }
        if (method === 'channels.feishu.dm.startNew') {
          return { status: 'applied', code: 'channel.dm.started_new', payload: {} }
        }
        if (method === 'channels.feishu.pendingBinding.resolve') {
          if (command.pendingBindingId === 'rvpcb_fail') throw new Error('core_unavailable')
          if (command.operatorUserId !== 'owner-user-id') {
            return {
              status: 'rejected',
              code: 'channel.binding.owner_required',
              payload: {}
            }
          }
          if (command.checkRoster) return { status: 'applied', code: 'channel.binding.roster_required', payload: {tenantKey:'tenant-1',chatId:'oc_group'} }
          return {
            status: 'accepted',
            code: 'channel.binding.resolved',
            payload: {
              projectDisplayName: command.action === 'quick_chat' ? null : 'Rovai 项目',
              executionScopeKind: command.action === 'quick_chat' ? 'quick_chat' : 'project'
            }
          }
        }
        if (method === 'channels.executionConsole.source') {
          return {
            sequence: 7,
            agentRunId: 'run-console',
            agentDisplayName: '审阅员',
            run: { status: 'succeeded', waitReason: null, terminalReasonCode: null },
            evidence: consoleCommandEvidence('run-console'),
            publicOutput: '执行台输出',
            startedAt: '2026-08-28T00:00:00Z',
            terminalAt: '2026-08-28T00:00:05Z',
            targetAppId: 'cli_a',
            externalMessageId: 'om_console',
            state: 'terminal_sealed'
          }
        }
        if (method === 'channels.executionConsole.recentOutput.authorize') {
          if (command.operatorUserId !== 'owner-user-id') {
            return {
              status: 'rejected',
              code: 'channel.execution_console.owner_required',
              payload: {}
            }
          }
          return {
            status: 'accepted',
            code: 'channel.execution_console.recent_output_authorized',
            payload: { snapshotSequence: 7 }
          }
        }
        if (method === 'channels.host.tick') {
          return { deliveries: [] }
        }
        return { status: 'applied', code: `${method}.applied`, payload: {} }
      })
    })
    await service.start()
    await vi.waitFor(() => expect(commands.some(({ method }) => (
      method === 'channels.host.tick'
    ))).toBe(true))
    expect(harness.isInChat.get('cli_a')).not.toHaveBeenCalled()
    const messageHandler = harness.handlers.get('cli_a:message')!

    const outsider = normalizedMessage({
      messageId: 'om_outsider',
      senderUserId: 'other-user',
      content: '你好'
    })
    await messageHandler(outsider)
    await messageHandler({ ...outsider, messageId: 'om_outsider_again' })
    expect(commands.filter(({ method }) => method === 'channels.inbound.observe')).toHaveLength(0)
    expect(harness.send.mock.calls.filter(([, input]) => (
      (input as { text?: string }).text === '该 Bot 当前仅供 Rovai Owner 使用。'
    ))).toHaveLength(1)

    await messageHandler(normalizedMessage({
      messageId: 'om_new_private',
      senderUserId: 'owner-user-id',
      content: '/new'
    }))
    expect(commands.filter(({ method }) => method === 'channels.feishu.dm.startNew')).toHaveLength(1)
    expect(commands.filter(({ method }) => method === 'channels.inbound.observe')).toHaveLength(0)

    await messageHandler(normalizedMessage({
      messageId: 'om_new_group',
      chatId: 'oc_group',
      chatType: 'group',
      senderUserId: 'owner-user-id',
      content: '/new',
      rawEncodedContent: JSON.stringify({ text: '@_bot /new' }),
      mentions: [{ key: '@_bot', openId: 'ou_bot_a', name: '审阅员', isBot: true }]
    }))
    expect(commands.filter(({ method }) => method === 'channels.feishu.dm.startNew')).toHaveLength(1)

    const cardHandler = harness.handlers.get('cli_a:cardAction')!
    const guest = normalizedMessage({ messageId: 'guest-one', senderUserId: 'guest', chatId: 'oc_group',
      chatType: 'group', content: '请检查', mentions: [{ key: '@_bot', openId: 'ou_bot_a', name: '审阅员', isBot: true }] })
    await messageHandler(guest)
    bound = true
    harness.getChatMode.mockClear()
    groupGuestsEnabled = undefined
    await messageHandler({ ...guest, messageId: 'guest-missing-flag' })
    groupGuestsEnabled = false
    await messageHandler({ ...guest, messageId: 'guest-disabled' })
    expect(harness.getChatMode).not.toHaveBeenCalled()
    expect(harness.getMembers).not.toHaveBeenCalled()
    expect(commands.filter(c => c.method === 'channels.inbound.observe')).toHaveLength(0)
    groupGuestsEnabled = true
    await messageHandler({ ...guest, messageId: 'guest-two' })
    expect(commands.filter(c => c.method === 'channels.inbound.observe')).toMatchObject([
      { command: { senderUnionId: 'on_guest', senderOpenId: 'ou_guest', externalMessageId: 'guest-two' } }
    ])
    const guestClick = { messageId: 'real-card', chatId: 'oc_group',
      operator: { openId: 'ou_normalized' }, raw: { operator: { open_id: 'ou_operator' } },
      action: { tag: 'button', value: { kind: 'guest_request', requestId: 'request', expectedVersion: 1,
        nonce: 'nonce', action: 'approve', operatorOpenId: 'ou_injected', cardMessageId: 'injected' } } }
    expect(await cardHandler(guestClick)).toMatchObject({ toast: { content: '已允许，正在处理消息' } })
    expect(commands.find(c => c.method.endsWith('guestRequest.resolve'))?.command)
      .toMatchObject({ operatorOpenId: 'ou_operator', operatorUnionId: null, cardMessageId: 'real-card', appId: 'cli_a' })
    guestRejection = 'channel.guest.processed'
    expect(await cardHandler(guestClick)).toMatchObject({ toast: { type: 'info', content: '申请已处理' } })
    guestRejection = 'channel.guest.stale'
    expect(await cardHandler(guestClick)).toMatchObject({ toast: { type: 'warning', content: '申请状态已变化，请稍后重试' } })
    guestRejection = 'channel.guest.owner_required'
    expect(await cardHandler(guestClick)).toMatchObject({ toast: { type: 'warning', content: '无权限' } })
    const ownerResult = await cardHandler({
      messageId: 'om_card',
      chatId: 'oc_group',
      operator: { openId: 'ou_owner', userId: 'owner-user-id' },
      action: {
        tag: 'select_static',
        option: 'rvproj_1',
        value: {
          rovaiAction: 'bind_project',
          pendingBindingId: 'rvpcb_1',
          expectedVersion: 1,
          nonce: 'nonce-1',
          operatorOpenId: 'ou_spoofed'
        }
      },
      raw: {
        operator: {
          open_id: 'ou_owner',
          user_id: 'owner-user-id',
          union_id: 'on_owner'
        }
      }
    })
    const callback = commands.find(({ method }) => (
      method === 'channels.feishu.pendingBinding.resolve'
    ))?.command
    expect(callback).toMatchObject({
      appId: 'cli_a',
      externalPickerMessageId: 'om_card',
      operatorOpenId: 'ou_owner',
      operatorUserId: 'owner-user-id',
      operatorUnionId: 'on_owner'
    })
    expect(JSON.stringify(callback)).not.toContain('ou_spoofed')
    const firstResolveIndex = commands.findLastIndex(({ method }) => (
      method === 'channels.feishu.pendingBinding.resolve'
    ))
    expect(commands[firstResolveIndex - 1]?.method).toBe('channels.roster.reconcile')
    expect(ownerResult).toEqual({
      toast: { type: 'success', content: '项目已绑定，正在处理消息' }
    })
    expect(harness.updateCard).not.toHaveBeenCalled()

    const nonOwnerResult = await cardHandler({
      messageId: 'om_card',
      chatId: 'oc_group',
      operator: { openId: 'ou_other', userId: 'other-user-id' },
      action: {
        tag: 'button',
        value: {
          rovaiAction: 'bind_project',
          pendingBindingId: 'rvpcb_1',
          projectId: 'rvproj_1',
          expectedVersion: 1,
          nonce: 'nonce-1'
        }
      },
      raw: {
        operator: {
          open_id: 'ou_other',
          user_id: 'other-user-id',
          union_id: 'on_other'
        }
      }
    })
    expect(harness.isInChat.get('cli_a')).toHaveBeenCalledTimes(1)
    expect(nonOwnerResult).toEqual({
      toast: { type: 'warning', content: '仅 Rovai Owner 可以选择项目' }
    })
    expect(commands.filter(({ method }) => (
      method === 'channels.feishu.pendingBinding.resolve'
    ))).toHaveLength(3)
    expect(harness.updateCard).not.toHaveBeenCalled()

    for (const owner of [true, false]) {
      const result = await cardHandler({
        messageId: 'om_card',
        chatId: 'oc_group',
        operator: { openId: owner ? 'ou_owner' : 'ou_other' },
        action: {
          tag: 'button',
          value: {
            rovaiAction: 'start_quick_chat',
            pendingBindingId: 'rvpcb_1',
            expectedVersion: 1,
            nonce: 'nonce-1',
            operatorUserId: 'spoofed-owner'
          }
        },
        raw: { operator: {
          open_id: owner ? 'ou_owner' : 'ou_other',
          user_id: owner ? 'owner-user-id' : 'other-user-id',
          union_id: owner ? 'on_owner' : 'on_other'
        } }
      })
      const resolveIndex = commands.findLastIndex(({ method }) => (
        method === 'channels.feishu.pendingBinding.resolve'
      ))
      if (owner) expect(commands[resolveIndex - 1]?.method).toBe('channels.roster.reconcile')
      else expect(commands[resolveIndex]?.command.checkRoster).toBe(true)
      expect(commands[resolveIndex]?.command).toMatchObject({
        action: 'quick_chat',
        projectId: null,
        pendingBindingId: 'rvpcb_1',
        externalPickerMessageId: 'om_card',
        expectedVersion: 1,
        nonce: 'nonce-1',
        appId: 'cli_a',
        operatorUserId: owner ? 'owner-user-id' : 'other-user-id'
      })
      expect(result).toEqual({ toast: owner
        ? { type: 'success', content: '已开始快速对话，正在处理消息' }
        : { type: 'warning', content: '仅 Rovai Owner 可以选择项目' }
      })
    }
    expect(harness.updateCard).not.toHaveBeenCalled()

    const failedResult = await cardHandler({
      messageId: 'om_card_fail',
      chatId: 'oc_group',
      operator: { openId: 'ou_owner', userId: 'owner-user-id' },
      action: {
        tag: 'button',
        value: {
          rovaiAction: 'bind_project',
          pendingBindingId: 'rvpcb_fail',
          projectId: 'rvproj_1',
          expectedVersion: 1,
          nonce: 'nonce-1'
        }
      },
      raw: {
        operator: {
          open_id: 'ou_owner',
          user_id: 'owner-user-id',
          union_id: 'on_owner'
        }
      }
    })
    expect(failedResult).toEqual({
      toast: { type: 'error', content: '创建失败，请重试' }
    })

    const tickCountBeforePaging = commands.filter(({ method }) => (
      method === 'channels.host.tick'
    )).length
    const pageResult = await cardHandler({
      messageId: 'om_console',
      chatId: 'oc_group',
      operator: { openId: 'ou_owner', userId: 'owner-user-id' },
      action: {
        tag: 'button',
        value: {
          action: 'execution_recent_output',
          agentRunId: 'run-console',
          visible: true,
          operatorUserId: 'spoofed-user'
        }
      },
      raw: {
        operator: {
          open_id: 'ou_owner',
          user_id: 'owner-user-id',
          union_id: 'on_owner'
        }
      }
    })
    const executionCallback = commands.find(({ method }) => (
      method === 'channels.executionConsole.recentOutput.authorize'
    ))?.command
    expect(executionCallback).toMatchObject({
      appId: 'cli_a',
      externalMessageId: 'om_console',
      agentRunId: 'run-console',
      operatorOpenId: 'ou_owner',
      operatorUserId: 'owner-user-id',
      operatorUnionId: 'on_owner'
    })
    expect(JSON.stringify(executionCallback)).not.toContain('spoofed-user')
    expect(executionCallback).not.toHaveProperty('snapshotSequence')
    const authorizationIndex = commands.findIndex(({ method }) => method === 'channels.executionConsole.recentOutput.authorize')
    const sourceIndex = commands.findIndex(({ method }) => method === 'channels.executionConsole.source')
    expect(authorizationIndex).toBeLessThan(sourceIndex)
    expect(harness.updateCard).not.toHaveBeenCalled()
    expect(pageResult).toEqual({
      card: { type: 'raw', data: expect.objectContaining({
        header: expect.objectContaining({
          title: { tag: 'plain_text', content: '审阅员 · 已完成' }
        }),
        body: expect.objectContaining({ elements: expect.arrayContaining([
          expect.objectContaining({ tag: 'markdown', content: '执行台输出' })
        ]) })
      }) }
    })

    const sourceReadsBeforeOutsider = commands.filter(({ method }) => method === 'channels.executionConsole.source').length
    const outsiderExecutionResult = await cardHandler({
      messageId: 'om_console',
      chatId: 'oc_group',
      operator: { openId: 'ou_other', userId: 'other-user-id' },
      action: {
        tag: 'button',
        value: {
          action: 'execution_recent_output',
          agentRunId: 'run-console',
          visible: true
        }
      },
      raw: {
        operator: {
          open_id: 'ou_other',
          user_id: 'other-user-id',
          union_id: 'on_other'
        }
      }
    })
    expect(outsiderExecutionResult).toEqual({
      toast: { type: 'warning', content: '无权限' }
    })
    expect(commands.filter(({ method }) => method === 'channels.executionConsole.source')).toHaveLength(sourceReadsBeforeOutsider)
    expect(harness.updateCard).not.toHaveBeenCalled()

    const repeatedPageResult = await cardHandler({
      messageId: 'om_console',
      chatId: 'oc_group',
      operator: { openId: 'ou_owner', userId: 'owner-user-id' },
      action: {
        tag: 'button',
        value: {
          action: 'execution_recent_output',
          agentRunId: 'run-console',
          visible: false
        }
      },
      raw: {
        operator: {
          open_id: 'ou_owner',
          user_id: 'owner-user-id',
          union_id: 'on_owner'
        }
      }
    })
    expect(repeatedPageResult).toEqual({
      card: { type: 'raw', data: expect.objectContaining({
        body: expect.objectContaining({ elements: [expect.objectContaining({ tag: 'column_set' })] })
      }) }
    })
    expect(harness.updateCard).not.toHaveBeenCalled()
    expect(commands.filter(({ method }) => method === 'channels.host.tick')).toHaveLength(
      tickCountBeforePaging
    )
    expect(commands.some(({ method }) => method === 'channels.executionConsole.view.update')).toBe(false)
    expect(harness.send).not.toHaveBeenCalledWith(
      'oc_group',
      expect.objectContaining({ card: expect.anything() }),
      expect.anything()
    )
    await service.stop()
  })

  it.each(['unavailable', 'authorize', 'source', 'source_error'] as const)(
    'returns a safe page error for %s without dispatching late work or pumping the outbox', async (failure) => {
      const harness = controlledChannels({ cli_a: { openId: 'ou_bot_a', name: '审阅员' } })
      let release!: (value: unknown) => void
      const deferred = new Promise<unknown>(resolve => { release = resolve })
      const source = {
        sequence: 7, agentRunId: 'run-console', agentDisplayName: '审阅员',
        run: { status: 'succeeded', waitReason: null, terminalReasonCode: null },
        evidence: consoleCommandEvidence('run-console'), publicOutput: null,
        startedAt: '2026-08-28T00:00:00Z', terminalAt: '2026-08-28T00:00:05Z',
        targetAppId: 'cli_a', externalMessageId: 'om_console', state: 'terminal_sealed'
      }
      const authorized = { status: 'accepted', code: 'channel.execution_console.recent_output_authorized', payload: { snapshotSequence: 7 } }
      const requests: string[] = []
      const service = new ChannelSettingsService({
        credentialStore: memoryCredentialStore({ 'feishu-member-a': { appId: 'cli_a', appSecret: 'secret-a' } }),
        createChannel: harness.createChannel, ...inertInterval(),
        core: channelCore((method) => {
          requests.push(method)
          if (method === 'channels.feishu.snapshot') return coreSnapshot({ memberBots: [{
            agentId: 'agent-a', accountId: 'account-1', brand: 'feishu', appId: 'cli_a',
            botDisplayName: '审阅员', credentialRef: 'feishu-member-a', status: 'published',
            failureCode: null, version: 1, ownerIdentityStatus: 'verified'
          }] })
          if (method === 'agents.list') return [presentAgent()]
          if (method === 'channels.delivery.claim') return []
          if (method === 'channels.executionConsole.recentOutput.authorize') {
            if (failure === 'unavailable') throw Object.assign(new Error('private-core-diagnostic'), { code: 'full_core_unavailable' })
            return failure === 'authorize' ? deferred : authorized
          }
          if (method === 'channels.executionConsole.source') {
            if (failure === 'source_error') throw new Error('private-core-diagnostic')
            return failure === 'source' ? deferred : source
          }
          return { status: 'applied', code: 'ok', payload: {} }
        })
      })
      await service.start()
      await vi.waitFor(async () => {
        expect(requests).toContain('channels.host.tick')
        expect((await service.get()).channels[0].memberBots[0].connectionStatus).toBe('online')
      })
      const tickCount = requests.filter(method => method === 'channels.host.tick').length
      vi.useFakeTimers()
      try {
        let response: unknown
        const pending = Promise.resolve(harness.handlers.get('cli_a:cardAction')!({
          messageId: 'om_console', chatId: 'oc_group', operator: { openId: 'ou_owner' },
          action: { tag: 'button', value: { action: 'execution_recent_output', agentRunId: 'run-console', visible: true } }
        })).then(value => { response = value })
        await vi.advanceTimersByTimeAsync(2500)
        expect(response).toEqual({ toast: { type: 'error', content: failure === 'unavailable'
          ? 'Rovai 执行服务暂不可用，请检查本机 Rovai 状态后重试'
          : failure === 'source_error' ? '执行记录暂时无法翻页，请稍后重试'
            : '翻页响应超时，请稍后重试' } })
        release(failure === 'authorize' ? authorized : source)
        await pending
        await vi.advanceTimersByTimeAsync(0)
        expect(harness.updateCard).not.toHaveBeenCalled()
        if (failure === 'authorize' || failure === 'unavailable') expect(requests).not.toContain('channels.executionConsole.source')
        expect(requests.filter(method => method === 'channels.host.tick')).toHaveLength(tickCount)
        expect(JSON.stringify(response)).not.toContain('private-core-diagnostic')
      } finally {
        release(null)
        vi.useRealTimers()
        await service.stop()
      }
    }
  )

  it.each([FEISHU_PROVIDER_PROFILE, LARK_PROVIDER_PROFILE])(
    '$kind asks Core before reading the parent group during recovery', async profile => {
      const harness = controlledChannels({ cli_a: { openId: 'ou_a', name: '审阅员' } })
      const pending = new Set(['ready', 'duplicate', 'stale'])
      const submissions: string[] = []
      let reconciled = false
      const service = new ChannelSettingsService({
        ...inertInterval(), profile, createChannel: harness.createChannel,
        credentialStore: memoryCredentialStore({ 'bot-cred': { appId: 'cli_a', appSecret: 'secret' } }, () => profile.kind),
        core: channelCore((method, raw) => {
          if (method === `${profile.methodPrefix}snapshot`) return coreSnapshot({ memberBots: [{
            agentId: 'agent-a', accountId: 'account-1', brand: profile.kind, appId: 'cli_a',
            botDisplayName: '审阅员', credentialRef: 'bot-cred', status: 'published',
            failureCode: null, version: 1, ownerIdentityStatus: 'verified'
          }], pendingAggregates: [...pending].map(id => ({
            aggregateId: id, tenantKey: 'tenant-1', chatId: `group-${id}`, conversationKind: 'topic'
          })) })
          if (method === `${profile.hostMethodPrefix}inbound.finalize`) {
            const { aggregateId, requireFreshRoster } = (raw as { command: { aggregateId: string; requireFreshRoster: boolean } }).command
            expect(requireFreshRoster).toBe(true)
            submissions.push(aggregateId)
            if (aggregateId === 'stale' && !reconciled) return { status: 'rejected', code: 'channel.roster_sync_required', payload: {} }
            pending.delete(aggregateId)
            return aggregateId === 'duplicate'
              ? { status: 'applied', code: 'channel.inbound.already_finalized', payload: {} }
              : { status: 'accepted', code: 'channel.turn.admitted', payload: {} }
          }
          if (method === `${profile.hostMethodPrefix}roster.reconcile`) reconciled = true
          if (method === `${profile.hostMethodPrefix}host.tick`) return { deliveries: [] }
          return { status: 'applied', payload: {} }
        })
      })
      try {
        await service.start()
        await vi.waitFor(() => expect(pending.size).toBe(0))
        expect(submissions.sort()).toEqual(['duplicate', 'ready', 'stale', 'stale'])
        expect(harness.isInChat.get('cli_a')).toHaveBeenCalledExactlyOnceWith({ path: { chat_id: 'group-stale' } })
      } finally { await service.stop() }
    }
  )

  it.each([FEISHU_PROVIDER_PROFILE, LARK_PROVIDER_PROFILE])(
    '$kind admits group mentions with partial results or after one failed retry', async profile => {
      vi.useFakeTimers()
      const ids = ['a', 'b', 'c', 'd', 'e']
      const harness = controlledChannels(Object.fromEntries(ids.map(id => [id, { openId: 'ou_' + id, name: id }])))
      let pending = ''
      let fresh = false
      const writes: unknown[] = []
      const admissions: Array<[string, boolean]> = []
      const service = new ChannelSettingsService({
        profile, createChannel: harness.createChannel,
        credentialStore: memoryCredentialStore(Object.fromEntries(ids.map(id => [id, { appId: id, appSecret: 'fixture' }])), () => profile.kind),
        core: channelCore((method, raw) => {
          if (method.endsWith('.snapshot')) return coreSnapshot({
            memberBots: ids.map(id => ({ agentId: id, accountId: 'account-1', brand: profile.kind, appId: id,
              botDisplayName: id, credentialRef: id, status: 'published', failureCode: null, ownerIdentityStatus: 'verified', version: 1 })),
            pendingAggregates: pending ? [{ aggregateId: pending, tenantKey: 'tenant-1', chatId: 'group', conversationKind: 'group' }] : []
          })
          if (method.endsWith('host.tick')) return { deliveries: [], hasOutstandingWork: Boolean(pending) }
          const { command } = raw as { command: { aggregateId: string; requireFreshRoster: boolean } }
          if (method.endsWith('roster.reconcile')) {
            fresh = true
            writes.push(command)
          }
          if (method.endsWith('inbound.finalize')) {
            if (command.requireFreshRoster && !fresh) return { status: 'rejected', code: 'channel.roster_sync_required', payload: {} }
            admissions.push([command.aggregateId, command.requireFreshRoster])
            pending = ''
            return { status: 'accepted', code: 'channel.turn.admitted', payload: {} }
          }
          return { status: 'applied', payload: {} }
        })
      })
      try {
        await service.start()
        await vi.advanceTimersByTimeAsync(0)
        harness.isInChat.get('a')!.mockResolvedValue({ code: 99991672 })
        harness.isInChat.get('b')!.mockResolvedValue({ code: 0, data: { is_in_chat: false } })
        pending = 'partial'
        service.handleCoreEvent({ method: 'automation.notification.available', params: {} })
        await vi.advanceTimersByTimeAsync(0)
        expect(writes).toEqual([expect.objectContaining({ presentAppIds: ['c', 'd', 'e'], absentAppIds: ['b'] })])
        expect(admissions).toEqual([['partial', true]])
        expect((await service.get()).channels[0].memberBots.find(bot => bot.agentId === 'a')?.rosterIssue).toBe('permission')
        for (const read of harness.isInChat.values()) {
          expect(read).toHaveBeenCalledTimes(1)
          read.mockRejectedValue(new Error('offline'))
        }
        fresh = false
        pending = 'all-failed'
        service.handleCoreEvent({ method: 'automation.notification.available', params: {} })
        await vi.advanceTimersByTimeAsync(4_999)
        expect(admissions).toHaveLength(1)
        for (const read of harness.isInChat.values()) expect(read).toHaveBeenCalledTimes(2)
        await vi.advanceTimersByTimeAsync(1)
        expect(admissions).toEqual([['partial', true], ['all-failed', false]])
        await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1_000)
        for (const read of harness.isInChat.values()) expect(read).toHaveBeenCalledTimes(3)
        expect(writes).toHaveLength(1)
      } finally {
        await service.stop()
        vi.useRealTimers()
      }
    }
  )

  it('accepts topics only from a standalone topic-group chat mode', async () => {
    const harness = controlledChannels({ cli_a: { openId: 'ou_bot_a', name: '审阅员' } })
    harness.getChatMode.mockImplementation(async (chatId: string) => (
      chatId === 'oc_topic_group' ? 'topic' : 'group'
    ))
    const observations: Record<string, unknown>[] = []
    let hostTicks = 0
    let needsRoster = false
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore({
        'feishu-member-a': { appId: 'cli_a', appSecret: 'secret-a' }
      }),
      createChannel: harness.createChannel,
      ...inertInterval(),
      core: channelCore((method, rawParams) => {
        const command = ((rawParams as { command?: Record<string, unknown> } | undefined)?.command ?? {})
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({ memberBots: [{
            agentId: 'agent-a', accountId: 'account-1', brand: 'feishu', appId: 'cli_a',
            botDisplayName: '审阅员', credentialRef: 'feishu-member-a', status: 'published',
            failureCode: null, version: 1, ownerIdentityStatus: 'verified'
          }], transportConversations: [{
            channelConversationId: 'rvcc_topic', bindingId: null, provider: 'feishu',
            tenantKey: 'tenant-1', chatId: 'oc_topic_group', topicKey: 'om_topic_root',
            conversationKind: 'topic', threadId: null
          }] })
        }
        if (method === 'channels.feishu.owner.verify') {
          return {
            status: 'applied',
            code: 'channel.owner.verified',
            payload: { classification: 'owner' }
          }
        }
        if (method === 'channels.inbound.finalize' && needsRoster) {
          return { status: 'rejected', code: 'channel.roster_sync_required', payload: {} }
        }
        if (method === 'channels.roster.reconcile') needsRoster = false
        if (method === 'channels.inbound.observe') {
          observations.push(command)
          needsRoster = true
          return {
            status: 'accepted',
            code: 'channel.inbound.collecting',
            payload: { aggregateId: `rvcia_${observations.length}`, readyToFinalize: true }
          }
        }
        if (method === 'channels.host.tick') {
          hostTicks += 1
          return { deliveries: [] }
        }
        return { status: 'applied', code: `${method}.applied`, payload: {} }
      })
    })
    await service.start()
    await vi.waitFor(() => expect(hostTicks).toBe(1))
    expect(harness.isInChat.get('cli_a')).not.toHaveBeenCalled()
    const messageHandler = harness.handlers.get('cli_a:message')!
    const initialRosterReads = harness.isInChat.get('cli_a')!.mock.calls.length
    const mention = [{ key: '@_bot', openId: 'ou_bot_a', name: '审阅员', isBot: true }]

    await messageHandler(normalizedMessage({
      messageId: 'om_group_reply',
      chatId: 'oc_regular_group',
      chatType: 'group',
      senderUserId: 'owner-user-id',
      content: '普通群消息回复',
      rawEncodedContent: JSON.stringify({ text: '@_bot 普通群消息回复' }),
      mentions: mention,
      rootId: 'om_regular_root',
      threadId: 'omt_regular_thread'
    }))
    await messageHandler(normalizedMessage({
      messageId: 'om_topic_reply',
      chatId: 'oc_topic_group',
      chatType: 'group',
      senderUserId: 'owner-user-id',
      content: '独立话题群消息',
      rawEncodedContent: JSON.stringify({ text: '@_bot 独立话题群消息' }),
      mentions: mention,
      rootId: 'om_topic_root',
      threadId: 'omt_topic_thread',
      replyToMessageId: 'om_topic_parent'
    }))
    await messageHandler(normalizedMessage({
      messageId: 'om_second_topic_root',
      chatId: 'oc_topic_group',
      chatType: 'group',
      senderUserId: 'owner-user-id',
      content: '独立话题群新话题',
      rawEncodedContent: JSON.stringify({ text: '@_bot 独立话题群新话题' }),
      mentions: mention,
      threadId: 'omt_second_topic'
    }))

    expect(observations).toHaveLength(2)
    expect(observations).not.toContainEqual(expect.objectContaining({
      chatId: 'oc_regular_group'
    }))
    expect(observations[0]).toMatchObject({
      chatId: 'oc_topic_group',
      conversationKind: 'topic',
      topicKey: 'om_topic_root',
      conversationDisplayName: '测试群 · 话题',
      quote: {
        senderDisplayName: '飞书消息',
        body: '[引用的飞书消息不可读取]',
        attachmentSummaries: []
      }
    })
    expect(observations[1]).toMatchObject({
      chatId: 'oc_topic_group',
      conversationKind: 'topic',
      topicKey: 'om_second_topic_root',
      conversationDisplayName: '测试群 · 话题'
    })
    expect(harness.isInChat.get('cli_a')).toHaveBeenCalledTimes(initialRosterReads + 2)
    await harness.handlers.get('cli_a:botRemoved')!({
      chatId: 'oc_topic_group',
      operator: { openId: 'ou_owner' },
      botName: '审阅员'
    })
    expect(harness.isInChat.get('cli_a')).toHaveBeenCalledTimes(initialRosterReads + 2)
    await service.stop()
  })

  it('separates a Topic structural root parent from an explicit normalized quote', async () => {
    const harness = controlledChannels({ cli_a: { openId: 'ou_bot_a', name: '审阅员' } })
    harness.getChatMode.mockResolvedValue('topic')
    const quotedPost = JSON.stringify({
      zh_cn: {
        title: '',
        content: [[
          { tag: 'at', user_id: 'ou_writer', user_name: '小王' },
          { tag: 'text', text: ' 原始问题' }
        ]]
      },
      en_us: {
        title: '',
        content: [[
          { tag: 'at', user_id: 'ou_writer', user_name: '小王' },
          { tag: 'text', text: ' 原始问题' }
        ]]
      }
    })
    harness.getMessage.mockResolvedValue({
      code: 0,
      data: {
        items: [{
          message_id: 'om_topic_parent',
          deleted: false,
          msg_type: 'post',
          body: { content: quotedPost },
          mentions: [{
            key: '@_user_1',
            id: 'ou_writer',
            id_type: 'open_id',
            name: '小王'
          }],
          sender: { sender_name: 'Murray' }
        }]
      }
    })
    const observations: Record<string, unknown>[] = []
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore({
        'feishu-member-a': { appId: 'cli_a', appSecret: 'secret-a' }
      }),
      createChannel: harness.createChannel,
      ...inertInterval(),
      core: channelCore((method, rawParams) => {
        const command = ((rawParams as { command?: Record<string, unknown> } | undefined)?.command ?? {})
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({ memberBots: [{
            agentId: 'agent-a', accountId: 'account-1', brand: 'feishu', appId: 'cli_a',
            botDisplayName: '审阅员', credentialRef: 'feishu-member-a', status: 'published',
            failureCode: null, version: 1, ownerIdentityStatus: 'verified'
          }] })
        }
        if (method === 'channels.feishu.owner.verify') {
          return {
            status: 'applied',
            code: 'channel.owner.verified',
            payload: { classification: 'owner' }
          }
        }
        if (method === 'channels.inbound.observe') {
          observations.push(command)
          return {
            status: 'accepted',
            code: 'channel.inbound.collecting',
            payload: { aggregateId: `rvcia_${observations.length}`, readyToFinalize: false }
          }
        }
        if (method === 'channels.host.tick') return { deliveries: [] }
        return { status: 'applied', code: `${method}.applied`, payload: {} }
      })
    })
    await service.start()
    const messageHandler = harness.handlers.get('cli_a:message')!
    const mention = [{ key: '@_bot', openId: 'ou_bot_a', name: '审阅员', isBot: true }]

    await messageHandler(normalizedMessage({
      messageId: 'om_structural_child',
      chatId: 'oc_topic_group',
      chatType: 'group',
      senderUserId: 'owner-user-id',
      content: '结构父链消息',
      rawEncodedContent: JSON.stringify({ text: '@_bot 结构父链消息' }),
      mentions: mention,
      rootId: 'om_topic_root',
      threadId: 'omt_topic_thread',
      replyToMessageId: 'om_topic_root'
    }))
    await messageHandler(normalizedMessage({
      messageId: 'om_explicit_reply',
      chatId: 'oc_topic_group',
      chatType: 'group',
      senderUserId: 'owner-user-id',
      content: '显式回复',
      rawEncodedContent: JSON.stringify({ text: '@_bot 显式回复' }),
      mentions: mention,
      rootId: 'om_topic_root',
      threadId: 'omt_topic_thread',
      replyToMessageId: 'om_topic_parent'
    }))

    expect(observations).toHaveLength(2)
    expect(observations[0]).toMatchObject({
      topicKey: 'om_topic_root',
      body: '结构父链消息',
      quote: null
    })
    expect(observations[1]).toMatchObject({
      topicKey: 'om_topic_root',
      body: '显式回复',
      quote: {
        senderDisplayName: 'Murray',
        body: '@小王 原始问题',
        attachmentSummaries: []
      }
    })
    expect(harness.getMessage).toHaveBeenCalledTimes(1)
    expect(harness.getMessage).toHaveBeenCalledWith({
      path: { message_id: 'om_topic_parent' },
      params: { with_sender_name: true }
    })
    await service.stop()
  })

  it('filters ineligible group messages locally and retains only successful group-name reads for 24 hours', async () => {
    const harness = controlledChannels({ cli_a: { openId: 'ou_bot_a', name: '审阅员' } })
    let now = Date.now()
    let owner = false
    const observations: Array<Record<string, unknown>> = []
    const changes: Array<Record<string, unknown>> = []
    const service = new ChannelSettingsService({
      ...inertInterval(), now: () => now, createChannel: harness.createChannel,
      credentialStore: memoryCredentialStore({ 'credential-a': { appId: 'cli_a', appSecret: 'fixture' } }),
      core: channelCore((method, raw) => {
        if (method.endsWith('.snapshot')) return coreSnapshot({ transportConversations: [{
          tenantKey: 'tenant-1', chatId: 'known-group', conversationKind: 'group', bindingId: 'binding'
        }], memberBots: [{
          agentId: 'agent-a', accountId: 'account-1', appId: 'cli_a', botDisplayName: '审阅员',
          brand: 'feishu', status: 'published', credentialRef: 'credential-a', ownerIdentityStatus: 'verified', failureCode: null
        }] })
        if (method.endsWith('owner.verify')) return { code: 'verified', payload: { classification: owner ? 'owner' : 'non_owner' } }
        if (method.endsWith('inbound.observe')) {
          observations.push((raw as { command: Record<string, unknown> }).command)
          return { code: 'channel.inbound.collecting', payload: { aggregateId: 'agg', readyToFinalize: false } }
        }
        if (method.endsWith('roster.reconcile')) changes.push((raw as { command: Record<string, unknown> }).command)
        if (method.endsWith('host.tick')) return { deliveries: [] }
        return { status: 'applied', payload: {} }
      })
    })
    await service.start()
    const forward = harness.handlers.get('cli_a:message')!
    const groupMessage = (messageId: string, content: string, mentioned: boolean) =>
      normalizedMessage({ messageId, content, chatId: 'oc_cached', chatType: 'group', senderUserId: 'owner',
        mentions: mentioned ? [{ key: '@_bot', openId: 'ou_bot_a', name: '审阅员', isBot: true }] : [] })
    try {
      for (const chatId of ['unused-group', 'known-group']) {
        await harness.handlers.get('cli_a:botAdded')!({ chatId })
        await harness.handlers.get('cli_a:botRemoved')!({ chatId })
      }
      expect(changes.map(c => [c.chatId, c.membershipEvent])).toEqual([
        ['known-group', { appId: 'cli_a', present: true }], ['known-group', { appId: 'cli_a', present: false }]
      ])
      await forward(groupMessage('missing-mention', '消息', false))
      await forward(groupMessage('wrong-owner', '消息', true))
      owner = true
      await forward(groupMessage('group-new', '/new', true))
      expect(harness.getMessage).not.toHaveBeenCalled()
      expect(harness.getChatMode).not.toHaveBeenCalled()
      expect(harness.isInChat.get('cli_a')).not.toHaveBeenCalled()

      harness.getChatMode.mockRejectedValueOnce(new Error('offline'))
      await forward(groupMessage('cold', '消息', true))
      await forward(groupMessage('success', '消息', true))
      await forward(groupMessage('cached', '消息', true))
      now += 24 * 60 * 60 * 1000 + 1
      await service.get()
      expect(harness.getChatMode).toHaveBeenCalledTimes(2)
      harness.getChatMode.mockRejectedValueOnce(new Error('offline'))
      await forward(groupMessage('stale', '消息', true))
      expect(harness.getChatMode).toHaveBeenCalledTimes(3)
      expect(observations.map(c => c.conversationDisplayName)).toEqual(['', '测试群', '测试群', '测试群'])
    } finally { await service.stop() }
  })

  it('refreshes a Topic parent roster requested by Core before delivery materialization', async () => {
    const harness = controlledChannels({ cli_a: { openId: 'ou_bot_a', name: '审阅员' } })
    const calls: Array<{ method: string; command: Record<string, unknown> }> = []
    let refreshRequested = false
    let now = 200_000
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore({
        'feishu-member-a': { appId: 'cli_a', appSecret: 'secret-a' }
      }),
      createChannel: harness.createChannel,
      ...inertInterval(),
      now: () => now,
      core: channelCore((method, rawParams) => {
        const command = ((rawParams as { command?: Record<string, unknown> } | undefined)?.command
          ?? {})
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({
            transportConversations: [{ tenantKey: 'tenant-1', chatId: 'oc_topic_group' }],
            memberBots: [{
              agentId: 'agent-a', accountId: 'account-1', brand: 'feishu', appId: 'cli_a',
              botDisplayName: '审阅员', credentialRef: 'feishu-member-a', status: 'published',
              failureCode: null, version: 1, ownerIdentityStatus: 'verified'
            }]
          })
        }
        if (method === 'channels.host.tick') {
          calls.push({ method, command })
          expect(rawParams).toEqual({ workerId: expect.any(String), limit: 20, inboundAttachmentAppIds: ['cli_a'] })
          if (refreshRequested) {
            return { deliveries: [], rosterRefreshes: [], hasOutstandingWork: true }
          }
          refreshRequested = true
          return {
            deliveries: [],
            rosterRefreshes: [{
              provider: 'feishu',
              tenantKey: 'tenant-1',
              chatId: 'oc_topic_group',
              requiredRosterGeneration: 7
            }]
          }
        }
        if (method === 'channels.roster.reconcile') {
          calls.push({ method, command })
          return { status: 'applied', payload: { generation: 7 } }
        }
        return { status: 'applied', payload: {} }
      })
    })

    await service.start()
    await vi.waitFor(() => {
      expect(calls.some((call) => call.method === 'channels.roster.reconcile')).toBe(true)
    })

    expect(harness.isInChat.get('cli_a')).toHaveBeenCalledTimes(1)
    expect(calls[0].method).toBe('channels.host.tick')
    expect(calls.find((call) => call.method === 'channels.roster.reconcile')?.command)
      .toMatchObject({
        provider: 'feishu',
        tenantKey: 'tenant-1',
        chatId: 'oc_topic_group',
        presentAppIds: ['cli_a']
      })
    // Only the group named in the durable refresh set consumes another round.
    const wake = async () => {
      const ticks = calls.filter((call) => call.method === 'channels.host.tick').length
      service.handleCoreEvent({ method: 'agent_run.started', params: {} })
      await vi.waitFor(() => expect(calls.filter((call) => call.method === 'channels.host.tick').length).toBeGreaterThan(ticks))
    }
    now = 215_000
    refreshRequested = false
    await wake()
    await vi.waitFor(() => expect(harness.isInChat.get('cli_a')).toHaveBeenCalledTimes(2))
    now = 230_000
    await wake()
    expect(harness.isInChat.get('cli_a')).toHaveBeenCalledTimes(2)
    expect(calls.filter((call) => call.method === 'channels.roster.reconcile')).toHaveLength(2)
    now = 260_000
    await wake()
    expect(harness.isInChat.get('cli_a')).toHaveBeenCalledTimes(2)
    await service.stop()
  })

  it.each([true, false])('delivers group/topic workspace pickers and recalls them durably (projects: %s)', async (hasProjects) => {
    const harness = controlledChannels({ cli_a: { openId: 'ou_bot_a', name: '审阅员' } })
    const settlements: Array<Record<string, unknown>> = []
    let delivered = false
    const projectPayload = (conversationKind: 'group' | 'topic') => ({
      kind: 'project_selection',
      placement: 'conversation',
      operation: 'send',
      pendingBindingId: `rvpcb_${conversationKind}`,
      conversationKind,
      expectedVersion: 1,
      nonce: `nonce-${conversationKind}`,
      projectOptions: hasProjects ? [{ projectId: 'project-safe', displayName: 'Rovai AI' }] : []
    })
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore({
        'feishu-member-a': { appId: 'cli_a', appSecret: 'secret-a' }
      }),
      createChannel: harness.createChannel,
      ...inertInterval(),
      core: channelCore((method, rawParams) => {
        const command = ((rawParams as { command?: Record<string, unknown> } | undefined)?.command ?? {})
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({ memberBots: [{
            agentId: 'agent-a', accountId: 'account-1', brand: 'feishu', appId: 'cli_a',
            botDisplayName: '审阅员', credentialRef: 'feishu-member-a', status: 'published',
            failureCode: null, version: 1, ownerIdentityStatus: 'verified'
          }] })
        }
        if (method === 'channels.host.tick') {
          if (delivered) return { deliveries: [] }
          delivered = true
          return { deliveries: [{
            deliveryId: 'picker-group', requestId: null, deliveryKind: 'project_selection',
            targetAppId: 'cli_a', credentialRef: 'feishu-member-a', chatId: 'oc_group',
            topicKey: '', conversationKind: 'group', attemptCount: 1,
            updateMessageId: null, recipientOpenId: 'ou_owner', payload: projectPayload('group')
          }, {
            deliveryId: 'picker-topic', requestId: null, deliveryKind: 'project_selection',
            targetAppId: 'cli_a', credentialRef: 'feishu-member-a', chatId: 'oc_topic_group',
            topicKey: 'om_topic_root', conversationKind: 'topic', attemptCount: 1,
            updateMessageId: null, recipientOpenId: 'ou_owner', payload: projectPayload('topic')
          }, {
            deliveryId: 'picker-update', requestId: null, deliveryKind: 'project_selection',
            targetAppId: 'cli_a', credentialRef: 'feishu-member-a', chatId: 'oc_group',
            topicKey: '', conversationKind: 'group', attemptCount: 1,
            updateMessageId: 'om_picker_group', recipientOpenId: 'ou_owner',
            payload: { ...projectPayload('group'), operation: 'update', expectedVersion: 2 }
          }, {
            deliveryId: 'picker-recall', requestId: null, deliveryKind: 'project_selection',
            targetAppId: 'cli_a', credentialRef: 'feishu-member-a', chatId: 'oc_group',
            topicKey: '', conversationKind: 'group', attemptCount: 1,
            updateMessageId: 'om_picker_group', recipientOpenId: 'ou_owner',
            payload: {
              kind: 'project_selection_recall', placement: 'conversation', operation: 'recall',
              pendingBindingId: 'rvpcb_group', expectedVersion: 2,
              externalPickerMessageId: 'om_picker_group'
            }
          }] }
        }
        if (method === 'channels.deliveries.settle') {
          settlements.push(command)
          return { status: 'applied', payload: {} }
        }
        return { status: 'applied', payload: {} }
      })
    })

    await service.start()
    await vi.waitFor(() => expect(settlements).toHaveLength(4))

    expect(harness.send).toHaveBeenCalledWith(
      'oc_group',
      { card: expect.objectContaining({
        header: expect.objectContaining({
          title: { tag: 'plain_text', content: '选择 Rovai 项目' }
        })
      }) },
      undefined
    )
    expect(harness.send).toHaveBeenCalledWith(
      'oc_topic_group',
      { card: expect.any(Object) },
      { replyTo: 'om_topic_root', replyInThread: true }
    )
    const groupPickerInput = harness.send.mock.calls.find(([target]) => target === 'oc_group')?.[1] as {
      card: {
        config: Record<string, unknown>
        body: { elements: Array<Record<string, unknown>> }
      }
    }
    expect(groupPickerInput.card.config).toEqual({ update_multi: true })
    expect(groupPickerInput.card.body.elements.some((element) => element.tag === 'action')).toBe(false)
    if (hasProjects) expect(groupPickerInput.card.body.elements).toContainEqual({
      tag: 'select_static',
      type: 'default',
      width: 'fill',
      placeholder: { tag: 'plain_text', content: '选择项目' },
      options: [{
        text: { tag: 'plain_text', content: 'Rovai AI' },
        value: 'project-safe'
      }],
      behaviors: [{
        type: 'callback',
        value: {
          rovaiAction: 'bind_project',
          pendingBindingId: 'rvpcb_group',
          expectedVersion: 1,
          nonce: 'nonce-group'
        }
      }]
    })
    else expect(groupPickerInput.card.body.elements.some((element) => element.tag === 'select_static')).toBe(false)
    for (const kind of ['group', 'topic'] as const) {
      const target = kind === 'topic' ? 'oc_topic_group' : 'oc_group'
      const picker = harness.send.mock.calls.find(([chat]) => chat === target)?.[1] as typeof groupPickerInput
      expect(picker.card.body.elements.map((element) => element.tag)).toEqual(
        hasProjects ? ['markdown', 'select_static', 'column_set'] : ['markdown', 'column_set']
      )
      const scope = kind === 'topic' ? '话题' : '群聊'
      expect(picker.card.body.elements[0]?.content).toBe([
        '选择一个项目，或直接开始快速对话。',
        `选择项目后，这个${scope}之后都会使用该项目；快速对话不绑定项目。`,
        ...(!hasProjects ? ['当前没有可用项目。可以直接开始快速对话，或在 Rovai 创建或打开一个项目后刷新。'] : [])
      ].join('\n\n'))
      expect(picker.card.body.elements.at(-1)).toEqual({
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
            behaviors: [{ type: 'callback', value: {
              rovaiAction: button.action,
              pendingBindingId: `rvpcb_${kind}`,
              expectedVersion: 1,
              nonce: `nonce-${kind}`
            } }]
          }]
        }))
      })
    }
    expect(harness.send.mock.calls.map(([target]) => target)).not.toContain('ou_owner')
    expect(JSON.stringify(harness.send.mock.calls)).not.toContain('选择后会立即处理刚才的消息。')
    expect(JSON.stringify(harness.send.mock.calls)).not.toContain('项目路径只保留在 Rovai 本机，不会发送到飞书。')
    expect(JSON.stringify(harness.send.mock.calls)).not.toContain('canonicalPath')
    expect(harness.updateCard).toHaveBeenCalledWith('om_picker_group', expect.any(Object))
    expect(harness.recallMessage).toHaveBeenCalledWith('om_picker_group')
    await service.stop()
  })

  it('accepts the frozen App-scoped Owner open_id when an event omits user_id', async () => {
    const harness = controlledChannels({ cli_a: { openId: 'ou_bot_a', name: '审阅员' } })
    const commands: Array<{ method: string; command: Record<string, unknown> }> = []
    const owner = identity()
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore({
        'feishu-member-a': { appId: 'cli_a', appSecret: 'secret-a' }
      }),
      createChannel: harness.createChannel,
      ...inertInterval(),
      core: channelCore((method, rawParams) => {
        const command = ((rawParams as { command?: Record<string, unknown> } | undefined)?.command ?? {})
        commands.push({ method, command })
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({
            account: connectedAccount(owner),
            memberBots: [{
              agentId: 'agent-a',
              accountId: 'account-1',
              brand: 'feishu',
              appId: 'cli_a',
              botDisplayName: '审阅员',
              credentialRef: 'feishu-member-a',
              status: 'published',
              failureCode: null,
              version: 1,
              ownerIdentityStatus: 'verified'
            }]
          })
        }
        if (method === 'channels.feishu.owner.verify') {
          const isOwner = command.senderOpenId === 'ou_owner_for_cli_a'
          return {
            status: 'applied',
            code: isOwner ? 'channel.owner.verified' : 'channel.owner.non_owner',
            payload: { classification: isOwner ? 'owner' : 'non_owner' }
          }
        }
        if (method === 'channels.inbound.observe') {
          return {
            status: 'accepted',
            code: 'channel.inbound.accepted',
            payload: { aggregateId: 'rvcia_owner', readyToFinalize: false }
          }
        }
        if (method === 'channels.host.tick') {
          return { deliveries: [] }
        }
        return { status: 'applied', code: `${method}.applied`, payload: {} }
      })
    })
    await service.start()

    await harness.handlers.get('cli_a:message')!(normalizedMessage({
      messageId: 'om_owner_without_user_id',
      senderUserId: owner.userId,
      senderOpenId: 'ou_owner_for_cli_a',
      senderUnionId: 'on_owner',
      omitSenderUserId: true,
      content: '你好'
    }))

    expect(commands.find(({ method }) => method === 'channels.feishu.owner.verify')?.command)
      .toMatchObject({
        appId: 'cli_a',
        senderOpenId: 'ou_owner_for_cli_a',
        senderUserId: null,
        senderUnionId: 'on_owner'
      })
    expect(commands.filter(({ method }) => method === 'channels.inbound.observe')).toHaveLength(1)
    expect(harness.send).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      text: '该 Bot 当前仅供 Rovai Owner 使用。'
    }))
    await service.stop()
  })

  it('reports a connection error when Core has no frozen App-scoped Owner identity', async () => {
    const harness = controlledChannels({ cli_a: { openId: 'ou_bot_a', name: '审阅员' } })
    const commands: Array<{ method: string; command: Record<string, unknown> }> = []
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore({
        'feishu-member-a': { appId: 'cli_a', appSecret: 'secret-a' }
      }),
      createChannel: harness.createChannel,
      ...inertInterval(),
      core: channelCore((method, rawParams) => {
        const command = ((rawParams as { command?: Record<string, unknown> } | undefined)?.command ?? {})
        commands.push({ method, command })
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({
            account: connectedAccount(),
            memberBots: [{
              agentId: 'agent-a',
              accountId: 'account-1',
              brand: 'feishu',
              appId: 'cli_a',
              botDisplayName: '审阅员',
              credentialRef: 'feishu-member-a',
              status: 'published',
              failureCode: null,
              version: 1,
              ownerIdentityStatus: 'unverified'
            }]
          })
        }
        if (method === 'channels.host.tick') {
          return { deliveries: [] }
        }
        if (method === 'channels.feishu.owner.verify') {
          return {
            status: 'applied',
            code: 'channel.owner.unverified',
            payload: { classification: 'unverified' }
          }
        }
        return { status: 'applied', code: `${method}.applied`, payload: {} }
      })
    })
    await service.start()

    await harness.handlers.get('cli_a:message')!(normalizedMessage({
      messageId: 'om_owner_resolution_unavailable',
      senderUserId: 'owner-user-id',
      senderOpenId: 'ou_owner',
      senderUnionId: 'on_owner',
      omitSenderUserId: true,
      content: '你好'
    }))

    expect(commands.filter(({ method }) => method === 'channels.feishu.owner.verify'))
      .toHaveLength(1)
    expect(commands.filter(({ method }) => method === 'channels.inbound.observe'))
      .toHaveLength(0)
    expect(harness.send).toHaveBeenCalledWith('oc_test', {
      text: '飞书连接异常，请稍后重试。'
    })
    expect(harness.send).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      text: '该 Bot 当前仅供 Rovai Owner 使用。'
    }))
    await service.stop()
  })

  it('freezes the first canonical mentioned managed Bot as the multi-Bot acknowledgement sender', async () => {
    const harness = controlledChannels({
      cli_a: { openId: 'ou_bot_a', name: '审阅员' },
      cli_b: { openId: 'ou_bot_b', name: '资料员' }
    })
    const observations: Record<string, unknown>[] = []
    const bots = [{
      agentId: 'agent-a',
      accountId: 'account-1',
      brand: 'feishu',
      appId: 'cli_a',
      botDisplayName: '审阅员',
      credentialRef: 'feishu-member-a',
      status: 'published',
      failureCode: null,
      version: 1,
      ownerIdentityStatus: 'verified'
    }, {
      agentId: 'agent-b',
      accountId: 'account-1',
      brand: 'feishu',
      appId: 'cli_b',
      botDisplayName: '资料员',
      credentialRef: 'feishu-member-b',
      status: 'published',
      failureCode: null,
      version: 1,
      ownerIdentityStatus: 'verified'
    }]
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore({
        'feishu-member-a': { appId: 'cli_a', appSecret: 'secret-a' },
        'feishu-member-b': { appId: 'cli_b', appSecret: 'secret-b' }
      }),
      createChannel: harness.createChannel,
      ...inertInterval(),
      core: channelCore((method, rawParams) => {
        const command = ((rawParams as { command?: Record<string, unknown> } | undefined)?.command ?? {})
        if (method === 'channels.feishu.snapshot') return coreSnapshot({ memberBots: bots })
        if (method === 'channels.feishu.owner.verify') {
          return {
            status: 'applied',
            code: 'channel.owner.verified',
            payload: { classification: 'owner' }
          }
        }
        if (method === 'channels.inbound.observe') {
          observations.push(command)
          return {
            status: 'accepted',
            code: 'channel.inbound.collecting',
            payload: { aggregateId: 'rvcia_1', readyToFinalize: false }
          }
        }
        if (method === 'channels.host.tick') {
          return { deliveries: [] }
        }
        return { status: 'applied', code: `${method}.applied`, payload: {} }
      })
    })
    await service.start()
    const messageHandler = harness.handlers.get('cli_a:message')!
    await messageHandler(normalizedMessage({
      messageId: 'om_multi',
      chatId: 'oc_multi',
      chatType: 'group',
      senderUserId: 'owner-user-id',
      content: '@资料员 一起检查',
      rawEncodedContent: JSON.stringify({ text: '@_bot_b @_bot_a 一起检查' }),
      mentions: [
        { key: '@_bot_b', openId: 'ou_bot_b', name: '资料员', isBot: false },
        { key: '@_bot_a', openId: 'ou_bot_a', name: '审阅员', isBot: true }
      ]
    }))
    expect(observations).toHaveLength(1)
    expect(observations[0]).toMatchObject({
      acknowledgementAppId: 'cli_b',
      expectedAppIds: ['cli_a', 'cli_b'],
      canonicalAgentIds: ['agent-a', 'agent-b'],
      canonicalMentionsComplete: true,
      body: '一起检查'
    })
    await service.stop()
  })

  it('freezes one SDK-normalized rich-text body across multi-Bot observations', async () => {
    const harness = controlledChannels({
      cli_alice: { openId: 'ou_alice', name: '爱丽丝' },
      cli_kirigiri: { openId: 'ou_kirigiri', name: '雾切响子' },
      cli_megumi: { openId: 'ou_megumi', name: '药师寺惠' }
    })
    const bots = [{
      agentId: 'agent_6', accountId: 'account-1', brand: 'feishu', appId: 'cli_alice',
      botDisplayName: '爱丽丝', credentialRef: 'feishu-alice', status: 'published',
      failureCode: null, version: 1, ownerIdentityStatus: 'verified'
    }, {
      agentId: 'agent_7', accountId: 'account-1', brand: 'feishu', appId: 'cli_kirigiri',
      botDisplayName: '雾切响子', credentialRef: 'feishu-kirigiri', status: 'published',
      failureCode: null, version: 1, ownerIdentityStatus: 'verified'
    }, {
      agentId: 'agent_8', accountId: 'account-1', brand: 'feishu', appId: 'cli_megumi',
      botDisplayName: '药师寺惠', credentialRef: 'feishu-megumi', status: 'published',
      failureCode: null, version: 1, ownerIdentityStatus: 'verified'
    }]
    const observations: Record<string, unknown>[] = []
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore({
        'feishu-alice': { appId: 'cli_alice', appSecret: 'secret-alice' },
        'feishu-kirigiri': { appId: 'cli_kirigiri', appSecret: 'secret-kirigiri' },
        'feishu-megumi': { appId: 'cli_megumi', appSecret: 'secret-megumi' }
      }),
      createChannel: harness.createChannel,
      ...inertInterval(),
      core: channelCore((method, rawParams) => {
        const command = ((rawParams as { command?: Record<string, unknown> } | undefined)?.command ?? {})
        if (method === 'channels.feishu.snapshot') return coreSnapshot({ memberBots: bots })
        if (method === 'channels.feishu.owner.verify') {
          return {
            status: 'applied',
            code: 'channel.owner.verified',
            payload: { classification: 'owner' }
          }
        }
        if (method === 'channels.inbound.observe') {
          observations.push(command)
          return {
            status: 'accepted',
            code: 'channel.inbound.collecting',
            payload: { aggregateId: 'rvcia_rich_post', readyToFinalize: false }
          }
        }
        if (method === 'channels.host.tick') return { deliveries: [] }
        return { status: 'applied', code: `${method}.applied`, payload: {} }
      })
    })
    await service.start()
    const rawPost = JSON.stringify({
      zh_cn: {
        title: '',
        content: [[
          { tag: 'at', user_id: '@_user_1', user_name: '药师寺惠' },
          { tag: 'text', text: ' ' },
          { tag: 'at', user_id: '@_user_2', user_name: '雾切响子' },
          { tag: 'text', text: ' ' },
          { tag: 'at', user_id: '@_user_3', user_name: '爱丽丝' },
          { tag: 'text', text: ' ' },
          { tag: 'at', user_id: '@_user_4', user_name: '小王' },
          { tag: 'text', text: ' ' },
          { tag: 'img', image_key: 'img_one' },
          { tag: 'text', text: ' ![image](example) 你们报个数' }
        ]]
      },
      en_us: {
        title: '',
        content: [[
          { tag: 'at', user_id: '@_user_1', user_name: '药师寺惠' },
          { tag: 'text', text: ' ' },
          { tag: 'at', user_id: '@_user_2', user_name: '雾切响子' },
          { tag: 'text', text: ' ' },
          { tag: 'at', user_id: '@_user_3', user_name: '爱丽丝' },
          { tag: 'text', text: ' ' },
          { tag: 'at', user_id: '@_user_4', user_name: '小王' },
          { tag: 'text', text: ' ' },
          { tag: 'img', image_key: 'img_one' },
          { tag: 'text', text: ' ![image](example) 你们报个数' }
        ]]
      }
    })
    const rawMentions = [
      { key: '@_user_1', openId: 'ou_megumi', name: '药师寺惠' },
      { key: '@_user_2', openId: 'ou_kirigiri', name: '雾切响子' },
      { key: '@_user_3', openId: 'ou_alice', name: '爱丽丝' },
      { key: '@_user_4', openId: 'ou_human', name: '小王' }
    ]
    const cases = [{
      appId: 'cli_alice',
      content: '@药师寺惠 @雾切响子 @小王 ![image](img_one) ![image](example) 你们报个数'
    }, {
      appId: 'cli_kirigiri',
      content: '@药师寺惠 @爱丽丝 @小王 ![image](img_one) ![image](example) 你们报个数'
    }, {
      appId: 'cli_megumi',
      content: '@雾切响子 @爱丽丝 @小王 ![image](img_one) ![image](example) 你们报个数'
    }]
    for (const current of cases) {
      await harness.handlers.get(`${current.appId}:message`)!(normalizedMessage({
        messageId: 'om_rich_post',
        chatId: 'oc_multi',
        chatType: 'group',
        senderUserId: 'owner-user-id',
        content: current.content,
        resources: [{ fileKey: 'img_one', fileName: 'image', type: 'image' }],
        rawContentType: 'post',
        rawEncodedContent: rawPost,
        mentions: rawMentions.map((mention) => ({
          ...mention,
          isBot: mention.openId === ({
            cli_alice: 'ou_alice',
            cli_kirigiri: 'ou_kirigiri',
            cli_megumi: 'ou_megumi'
          } as Record<string, string>)[current.appId]
        }))
      }))
    }

    expect(observations).toHaveLength(3)
    expect(observations.map((observation) => observation.body)).toEqual([
      '@小王 ![image](example) 你们报个数',
      '@小王 ![image](example) 你们报个数',
      '@小王 ![image](example) 你们报个数'
    ])
    expect(observations[0]).toMatchObject({
      resources: [{ fileKey: 'img_one', name: 'image', kind: 'image' }],
      attachmentSummaries: [{ name: 'image', mediaType: 'image' }]
    })
    expect(observations).toEqual(expect.arrayContaining([
      expect.objectContaining({
        expectedAppIds: ['cli_alice', 'cli_kirigiri', 'cli_megumi'],
        canonicalAgentIds: ['agent_6', 'agent_7', 'agent_8'],
        canonicalMentionsComplete: true
      })
    ]))
    expect(JSON.stringify(observations)).not.toMatch(/tag|@_user_|en_us/u)
    await service.stop()
  })

  it('normalizes Lark rich-post Bot mentions left visible by the SDK before comparing observations', async () => {
    const harness = controlledChannels({
      cli_alice: { openId: 'ou_alice', name: '爱丽丝' },
      cli_kirigiri: { openId: 'ou_kirigiri', name: '雾切响子' }
    })
    const bots = [
      { agentId: 'agent_6', appId: 'cli_alice', botDisplayName: '爱丽丝',
        credentialRef: 'lark-alice' },
      { agentId: 'agent_7', appId: 'cli_kirigiri', botDisplayName: '雾切响子',
        credentialRef: 'lark-kirigiri' }
    ].map(bot => ({ ...bot, accountId: 'account-1', brand: 'lark', status: 'published',
      failureCode: null, version: 1, ownerIdentityStatus: 'verified' }))
    const observations: Record<string, unknown>[] = []
    const service = new ChannelSettingsService({
      profile: LARK_PROVIDER_PROFILE,
      credentialStore: memoryCredentialStore({
        'lark-alice': { appId: 'cli_alice', appSecret: 'secret-alice' },
        'lark-kirigiri': { appId: 'cli_kirigiri', appSecret: 'secret-kirigiri' }
      }, () => 'lark'),
      createChannel: harness.createChannel,
      ...inertInterval(),
      core: channelCore((method, rawParams) => {
        const command = ((rawParams as { command?: Record<string, unknown> } | undefined)?.command ?? {})
        if (method === 'channels.lark.snapshot') return coreSnapshot({ memberBots: bots })
        if (method === 'channels.lark.owner.verify') return {
          status: 'applied', code: 'channel.owner.verified', payload: { classification: 'owner' }
        }
        if (method === 'channels.lark.inbound.observe') {
          observations.push(command)
          return { status: 'accepted', code: 'channel.inbound.collecting',
            payload: { aggregateId: 'rvcia_lark_post', readyToFinalize: false } }
        }
        if (method === 'channels.lark.host.tick') return { deliveries: [] }
        return { status: 'applied', code: `${method}.applied`, payload: {} }
      })
    })
    await service.start()
    const event: RawMessageEvent = {
      sender: { tenant_key: 'tenant-1', sender_id: {
        open_id: 'ou_owner', user_id: 'owner-user-id' } },
      message: {
        message_id: 'om_lark_post_image', chat_id: 'oc_multi', chat_type: 'group',
        message_type: 'post',
        content: JSON.stringify({ zh_cn: { title: '', content: [[
          { tag: 'at', user_id: '@_user_1', user_name: '爱丽丝' },
          { tag: 'text', text: ' ' },
          { tag: 'at', user_id: '@_user_2', user_name: '雾切响子' },
          { tag: 'text', text: ' 你们能看到这是什么吗 ' },
          { tag: 'img', image_key: 'img_lark_post' }
        ]] } }),
        mentions: [
          { key: '@_user_1', id: { open_id: 'ou_alice' }, name: '爱丽丝' },
          { key: '@_user_2', id: { open_id: 'ou_kirigiri' }, name: '雾切响子' }
        ]
      }
    }
    for (const [appId, openId, name] of [
      ['cli_alice', 'ou_alice', '爱丽丝'],
      ['cli_kirigiri', 'ou_kirigiri', '雾切响子']
    ] as const) {
      const message = await normalize(event, {
        botIdentity: { openId, name }, stripBotMentions: true, includeRaw: true
      })
      await harness.handlers.get(`${appId}:message`)!(message)
    }
    expect(observations).toHaveLength(2)
    expect(observations.map(observation => observation.body)).toEqual([
      '你们能看到这是什么吗', '你们能看到这是什么吗'
    ])
    expect(observations.map(({ appId: _appId, ...observation }) => observation)[0]).toEqual(
      observations.map(({ appId: _appId, ...observation }) => observation)[1]
    )
    expect(observations[0]).toMatchObject({
      expectedAppIds: ['cli_alice', 'cli_kirigiri'],
      canonicalAgentIds: ['agent_6', 'agent_7'],
      resources: [{ fileKey: 'img_lark_post', name: 'image', kind: 'image' }]
    })
    await service.stop()
  })

  it.each([
    { label: 'live send', runStatus: 'running', updateMessageId: null },
    { label: 'live update', runStatus: 'running', updateMessageId: 'om_console' },
    { label: 'sealed send', runStatus: 'succeeded', updateMessageId: null },
    { label: 'sealed update', runStatus: 'succeeded', updateMessageId: 'om_console' }
  ])('keeps $label console disclosure separate from permanent Agent output cards', async ({ runStatus, updateMessageId }) => {
    const harness = controlledChannels({ cli_a: { openId: 'ou_bot_a', name: '芝士' } })
    const settlements: Array<Record<string, unknown>> = []
    const createExecutionViewUrl = vi.fn(async () => 'http://192.168.1.23:8765/execution/run-1#t=fixed-token')
    const revokeExecutionViewUrl = vi.fn()
    let delivered = false
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore({
        'feishu-member-a': { appId: 'cli_a', appSecret: 'secret-a' }
      }),
      createChannel: harness.createChannel,
      executionView: { createExecutionViewUrl, revokeExecutionViewUrl },
      ...inertInterval(),
      core: channelCore((method, rawParams) => {
        const command = ((rawParams as { command?: Record<string, unknown> } | undefined)?.command ?? {})
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({
            memberBots: [{
              agentId: 'agent-a', accountId: 'account-1', brand: 'feishu', appId: 'cli_a',
              botDisplayName: '芝士', credentialRef: 'feishu-member-a', status: 'published',
              failureCode: null, version: 1, ownerIdentityStatus: 'verified'
            }]
          })
        }
        if (method === 'channels.host.tick') {
          if (delivered) return { deliveries: [] }
          delivered = true
          return {
            deliveries: [{
              deliveryId: 'delivery-console', requestId: 'request-1',
              deliveryKind: 'execution_console_upsert', targetAppId: 'cli_a',
              credentialRef: 'feishu-member-a', chatId: 'oc_group', topicKey: '',
              conversationKind: 'group', attemptCount: 1, updateMessageId,
              recipientOpenId: 'ou_owner',
              payload: {
                kind: 'execution_console_upsert', executionConsoleId: 'console-1',
                agentRunId: 'run-1', expectedSequence: 1
              }
            }, {
              deliveryId: 'delivery-output', requestId: 'request-1',
              deliveryKind: 'agent_output', targetAppId: 'cli_a',
              credentialRef: 'feishu-member-a', chatId: 'oc_group', topicKey: '',
              conversationKind: 'group', attemptCount: 1, updateMessageId: null,
              recipientOpenId: 'ou_owner',
              payload: { kind: 'agent_output', presentationVersion: 1, body: '这是永久正文。', mentionPrincipal: true,
                reply: { status: 'available', messageId: 'cm_parent', authorDisplayName: 'Murray', body: '请检查这个问题。' },
                memberRecipients: [{ agentId: 'agent-b', displayName: '响子', openId: 'ou_bot_b' }] }
            }]
          }
        }
        if (method === 'channels.executionConsole.source') {
          return {
            sequence: 1,
            agentRunId: 'run-1',
            threadId: 'camp-1',
            threadTurnId: 'turn-1',
            channelConversationId: 'channel-1',
            agentId: 'agent-a',
            runCreatedAt: '2026-08-28T00:00:00Z',
            agentDisplayName: '芝士',
            run: { status: runStatus, waitReason: null, terminalReasonCode: null },
            evidence: consoleCommandEvidence('run-1'),
            publicOutput: runStatus === 'succeeded' ? '执行台最终回复。' : null,
            startedAt: '2026-08-28T00:00:00Z',
            terminalAt: runStatus === 'succeeded' ? '2026-08-28T00:00:05Z' : null,
            targetAppId: 'cli_a',
            externalMessageId: updateMessageId,
            state: runStatus === 'succeeded' ? 'terminal_sealed' : 'active'
          }
        }
        if (method === 'channels.deliveries.settle') {
          settlements.push(command)
          return { status: 'applied', payload: {} }
        }
        return { status: 'applied', payload: {} }
      })
    })

    await service.start()
    await vi.waitFor(() => expect(settlements).toHaveLength(2))

    const expectedCard = expect.objectContaining({
      header: expect.objectContaining({ title: {
        tag: 'plain_text', content: runStatus === 'succeeded' ? '芝士 · 已完成' : '芝士 · 执行中'
      } })
    })
    if (updateMessageId) {
      expect(harness.updateCard).toHaveBeenCalledWith(updateMessageId, expectedCard)
      expect(harness.send).not.toHaveBeenCalled()
    } else {
      expect(harness.send).toHaveBeenCalledWith('oc_group', { card: expectedCard }, undefined)
      expect(harness.updateCard).not.toHaveBeenCalled()
    }
    const card = (updateMessageId
      ? harness.updateCard.mock.calls[0][1]
      : (harness.send.mock.calls[0][1] as { card: unknown }).card
    ) as { body: { elements: Array<{ tag: string; content?: string }> } }
    const visibleBody = card.body.elements
      .filter((element) => element.tag === 'markdown')
      .map((element) => element.content).join('\n')
    expect(card.body.elements).toEqual([expect.objectContaining({ tag: 'column_set' })])
    expect(visibleBody).not.toContain('pnpm test')
    expect(visibleBody).not.toContain('执行台最终回复。')
    expect(JSON.stringify(card)).not.toContain('collapsible_panel')
    expect(JSON.stringify(card)).not.toContain('private-stdout-token')
    expect(JSON.stringify(card)).not.toContain('tests passed')
    expect(createExecutionViewUrl).toHaveBeenCalledTimes(updateMessageId ? 0 : 1)
    expect(JSON.stringify(card).includes('fixed-token')).toBe(updateMessageId === null)
    expect(harness.createMessage).toHaveBeenCalledTimes(1)
    const outputRequest = harness.createMessage.mock.calls[0][0] as unknown as { data: { content: string; msg_type: string; receive_id: string } }
    expect(outputRequest.data).toMatchObject({ msg_type: 'interactive', receive_id: 'oc_group' })
    expect(JSON.parse(outputRequest.data.content)).toEqual({
      schema: '2.0', config: { update_multi: true }, body: { elements: [
        { tag: 'markdown', text_size: 'notation', content: '> 回复 Murray\n> 请检查这个问题。' },
        { tag: 'markdown', content: '这是永久正文。' },
        { tag: 'markdown', text_size: 'notation', content: '发送给 <at id="ou_bot_b"></at> <at id="ou_owner"></at>' }
      ] }
    })
    expect(JSON.stringify(harness.send.mock.calls)).not.toContain('Rovai 队员回复')
    expect(settlements.every((command) => command.outcome === 'sent')).toBe(true)
    expect(settlements).toContainEqual(expect.objectContaining({
      deliveryId: 'delivery-console',
      externalDeliveryMessageId: updateMessageId ?? 'om_sent',
      externalUpdateMessageId: updateMessageId ?? 'om_sent'
    }))
    await service.stop()
  })

  it('returns an 已取消 execution card immediately after the Owner stops the exact Run', async () => {
    const harness = controlledChannels({ cli_a: { openId: 'ou_bot_a', name: '芝士' } })
    const settlements: Array<Record<string, unknown>> = []
    const commands: Array<{ method: string; command: Record<string, unknown> }> = []
    let delivered = false
    let runStatus: 'running' | 'cancelled' = 'running'
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore({
        'feishu-member-a': { appId: 'cli_a', appSecret: 'secret-a' }
      }),
      createChannel: harness.createChannel,
      ...inertInterval(),
      core: channelCore((method, rawParams) => {
        const command = ((rawParams as { command?: Record<string, unknown> } | undefined)?.command ?? {})
        commands.push({ method, command })
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({ memberBots: [{
            agentId: 'agent-a', accountId: 'account-1', brand: 'feishu', appId: 'cli_a',
            botDisplayName: '芝士', credentialRef: 'feishu-member-a', status: 'published',
            failureCode: null, version: 1, ownerIdentityStatus: 'verified'
          }] })
        }
        if (method === 'channels.host.tick') {
          if (delivered) return { deliveries: [] }
          delivered = true
          return { deliveries: [{
            deliveryId: 'delivery-console', requestId: 'request-1',
            deliveryKind: 'execution_console_upsert', targetAppId: 'cli_a',
            credentialRef: 'feishu-member-a', chatId: 'oc_group', topicKey: '',
            conversationKind: 'group', attemptCount: 1, updateMessageId: null,
            recipientOpenId: 'ou_owner',
            payload: {
              kind: 'execution_console_upsert', executionConsoleId: 'console-1',
              agentRunId: 'run-1', expectedSequence: 1
            }
          }] }
        }
        if (method === 'channels.executionConsole.source') {
          return {
            sequence: 1,
            agentRunId: 'run-1',
            threadId: 'camp-1',
            threadTurnId: 'turn-1',
            channelConversationId: 'channel-1',
            agentId: 'agent-a',
            runCreatedAt: '2026-08-28T00:00:00Z',
            agentDisplayName: '芝士',
            run: { status: runStatus, waitReason: null, terminalReasonCode: null },
            evidence: consoleCommandEvidence('run-1'),
            publicOutput: null,
            startedAt: '2026-08-28T00:00:00Z',
            terminalAt: runStatus === 'cancelled' ? '2026-08-28T00:00:05Z' : null,
            targetAppId: 'cli_a',
            externalMessageId: runStatus === 'cancelled' ? 'om_sent' : null,
            state: runStatus === 'cancelled' ? 'terminal_sealed' : 'active'
          }
        }
        if (method === 'channels.executionConsole.agentRun.cancel') {
          runStatus = 'cancelled'
          return {
            status: 'applied',
            code: 'agent_run.cancelled',
            payload: {
              agentRunId: 'run-1',
              threadId: 'camp-1',
              threadTurnId: 'turn-1',
              threadTurnStatus: 'cancelled',
              status: 'cancelled'
            }
          }
        }
        if (method === 'channels.deliveries.settle') {
          settlements.push(command)
          return { status: 'applied', payload: {} }
        }
        return { status: 'applied', payload: {} }
      })
    })

    await service.start()
    await vi.waitFor(() => expect(settlements).toHaveLength(1))

    const response = await harness.handlers.get('cli_a:cardAction')!({
      messageId: 'om_sent',
      chatId: 'oc_group',
      operator: { openId: 'ou_owner', userId: 'owner-user-id' },
      action: {
        tag: 'button',
        value: { action: 'execution_stop', agentRunId: 'run-1' }
      },
      raw: {
        event_id: 'evt-stop-1',
        operator: {
          open_id: 'ou_owner',
          user_id: 'owner-user-id',
          union_id: 'on_owner'
        }
      }
    })

    expect(commands.find(({ method }) => method === 'channels.executionConsole.agentRun.cancel')?.command)
      .toMatchObject({
        callbackEventId: 'evt-stop-1',
        appId: 'cli_a',
        externalMessageId: 'om_sent',
        agentRunId: 'run-1',
        operatorOpenId: 'ou_owner',
        operatorUserId: 'owner-user-id',
        operatorUnionId: 'on_owner'
      })
    expect(response).toEqual({
      card: {
        type: 'raw',
        data: expect.objectContaining({
          header: expect.objectContaining({
            title: { tag: 'plain_text', content: '芝士 · 已取消' }
          }),
          body: expect.objectContaining({
            elements: [expect.objectContaining({ tag: 'column_set' })]
          })
        })
      },
      toast: { type: 'success', content: '已取消执行' }
    })
    expect(JSON.stringify(response)).not.toContain('停止执行')
    await service.stop()
  })

  it('treats an already-revoked execution console as a successful recall', async () => {
    const harness = controlledChannels({ cli_a: { openId: 'ou_bot_a', name: '芝士' } })
    harness.recallMessage.mockRejectedValueOnce({ response: { status: 404, data: { code: 230020 } } })
    const settlements: Array<Record<string, unknown>> = []
    let delivered = false
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore({
        'feishu-member-a': { appId: 'cli_a', appSecret: 'secret-a' }
      }),
      createChannel: harness.createChannel,
      ...inertInterval(),
      core: channelCore((method, rawParams) => {
        const command = ((rawParams as { command?: Record<string, unknown> } | undefined)?.command ?? {})
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({ memberBots: [{
            agentId: 'agent-a', accountId: 'account-1', brand: 'feishu', appId: 'cli_a',
            botDisplayName: '芝士', credentialRef: 'feishu-member-a', status: 'published',
            failureCode: null, version: 1, ownerIdentityStatus: 'verified'
          }] })
        }
        if (method === 'channels.host.tick') {
          if (delivered) return { deliveries: [] }
          delivered = true
          return { deliveries: [{
            deliveryId: 'delivery-recall', requestId: 'request-1',
            deliveryKind: 'execution_console_recall', targetAppId: 'cli_a',
            credentialRef: 'feishu-member-a', chatId: 'oc_group', topicKey: '',
            conversationKind: 'group', attemptCount: 1, updateMessageId: 'om_console',
            recipientOpenId: null,
            payload: { kind: 'execution_console_recall', executionConsoleId: 'console-1' }
          }] }
        }
        if (method === 'channels.deliveries.settle') {
          settlements.push(command)
          return { status: 'applied', payload: {} }
        }
        return { status: 'applied', payload: {} }
      })
    })

    await service.start()
    await vi.waitFor(() => expect(settlements).toHaveLength(1))

    expect(harness.recallMessage).toHaveBeenCalledWith('om_console')
    expect(settlements[0]).toMatchObject({
      outcome: 'sent', externalDeliveryMessageId: 'om_console', failureCode: null
    })
    await service.stop()
  })

  it.each(['legacy', 'source_ref'])('settles a %s attachment upload independently using its current content rules', async (storage) => {
    const directory = await mkdtemp(join(tmpdir(), 'rovai-channel-attachment-'))
    const path = join(directory, 'result.png')
    const bytes = Buffer.from('verified image bytes')
    await writeFile(path, bytes)
    const contentDigest = `sha256:${createHash('sha256').update(bytes).digest('hex')}`
    const harness = controlledChannels({ cli_a: { openId: 'ou_bot_a', name: '芝士' } })
    harness.send.mockImplementation(async (_to, input) => {
      if ('image' in input) throw new LarkChannelError('upload_failed', 'upload failed')
      return { messageId: 'om_body' }
    })
    const currentBytes = storage === 'source_ref' ? Buffer.from('edited image with a different size') : bytes
    if (storage === 'source_ref') {
      await writeFile(`${path}.new`, currentBytes)
      await rename(`${path}.new`, path)
    }
    const targets: unknown[] = []
    const settlements: Array<Record<string, unknown>> = []
    let delivered = false
    const service = new ChannelSettingsService({
      credentialStore: memoryCredentialStore({
        'feishu-member-a': { appId: 'cli_a', appSecret: 'secret-a' }
      }),
      createChannel: harness.createChannel,
      ...inertInterval(),
      core: channelCore((method, rawParams) => {
        const command = ((rawParams as { command?: Record<string, unknown> } | undefined)?.command ?? {})
        if (method === 'channels.feishu.snapshot') {
          return coreSnapshot({ memberBots: [{
            agentId: 'agent-a', accountId: 'account-1', brand: 'feishu', appId: 'cli_a',
            botDisplayName: '芝士', credentialRef: 'feishu-member-a', status: 'published',
            failureCode: null, version: 1, ownerIdentityStatus: 'verified'
          }] })
        }
        if (method === 'channels.host.tick') {
          if (delivered) return { deliveries: [] }
          delivered = true
          return { deliveries: [{
            deliveryId: 'delivery-body', requestId: 'request-1', deliveryKind: 'agent_output',
            targetAppId: 'cli_a', credentialRef: 'feishu-member-a', chatId: 'oc_group',
            topicKey: '', conversationKind: 'group', attemptCount: 1, updateMessageId: null,
            recipientOpenId: null,
            payload: { kind: 'agent_output', presentationVersion: 1, body: '先发送正文。', mentionPrincipal: false, memberRecipients: [] }
          }, {
            deliveryId: 'delivery-image', requestId: 'request-1', deliveryKind: 'agent_attachment',
            targetAppId: 'cli_a', credentialRef: 'feishu-member-a', chatId: 'oc_group',
            topicKey: '', conversationKind: 'group', attemptCount: 1, updateMessageId: null,
            recipientOpenId: null,
            payload: {
              kind: 'agent_attachment', threadId: 'camp-1', attachmentId: 'attachment-1',
              attachmentKind: 'image', fileName: 'result.png',
              ...(storage === 'source_ref'
                ? { storage, sourceThreadMessageId: 'message-1' }
                : { size: bytes.byteLength, contentDigest }),
              requiresBodyDelivery: true, ordinal: 0
            }
          }] }
        }
        if (method === 'thread.attachments.desktopOpenTarget') {
          targets.push(rawParams)
          return {
            attachmentId: 'attachment-1', displayName: 'result.png', kind: 'file',
            mediaType: 'image/png', path, openRisk: 'normal'
          }
        }
        if (method === 'channels.deliveries.settle') {
          settlements.push(command)
          return { status: 'applied', payload: {} }
        }
        return { status: 'applied', payload: {} }
      })
    })

    try {
      await service.start()
      await vi.waitFor(() => expect(settlements).toHaveLength(2))

      expect(harness.createMessage).toHaveBeenCalledTimes(1)
      expect(harness.send.mock.calls.filter(([, input]) => 'markdown' in input)).toHaveLength(0)
      expect(harness.send.mock.calls.filter(([, input]) => 'image' in input)).toHaveLength(1)
      const imageCall = harness.send.mock.calls.find(([, input]) => 'image' in input)
      expect(imageCall?.[1]).toEqual({ image: { source: currentBytes } })
      expect(targets).toEqual([storage === 'source_ref'
        ? { owner: 'message', threadId: 'camp-1', attachmentRefId: 'attachment-1', messageId: 'message-1' }
        : { threadId: 'camp-1', attachmentId: 'attachment-1' }])
      expect(settlements).toEqual(expect.arrayContaining([
        expect.objectContaining({ deliveryId: 'delivery-body', outcome: 'sent' }),
        expect.objectContaining({
          deliveryId: 'delivery-image', outcome: 'failed',
          failureCode: 'upload_failed', retryable: true
        })
      ]))
    } finally {
      await service.stop()
      await rm(directory, { recursive: true, force: true })
    }
  })
})

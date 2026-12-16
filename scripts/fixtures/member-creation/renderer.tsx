import React from 'react'
import { createRoot } from 'react-dom/client'
import { BusinessApp } from '../../../apps/desktop/src/renderer/src/BusinessApp'
import { ThreadClientProvider } from '../../../apps/desktop/src/renderer/src/camp-client'
import { navigationGroupKey } from '../../../apps/desktop/src/renderer/src/navigation-window-reader'
import { CurrentUserProfileContext } from '../../../apps/desktop/src/renderer/src/CurrentUserProfile'
import { createReviewModel } from '../host-web-parity/model'
import { initial, agents, installations, message, navigation, now, availability, run as fixtureRun } from '../host-web-parity/data'
import { DEFAULT_GENERAL_PREFERENCES } from '../../../apps/desktop/src/shared/general-preferences-model'
import { EMPTY_SNAPSHOT } from '../../../apps/desktop/src/shared/navigation-preferences-model'
import { DEFAULT_APPEARANCE } from '../../../apps/desktop/src/shared/appearance'
import { applyAppearanceSnapshot } from '../../../apps/desktop/src/renderer/src/theme'
import { changeInterfaceLanguage } from '../../../apps/desktop/src/renderer/src/interface-language'
import { persistProjectConversationDefaults } from '../../../apps/desktop/src/renderer/src/new-conversation-preferences'
import { runTeamCreationRegression } from './team-creation-regression'
import { runUserImageRegression } from './user-image-regression'
import '../../../apps/desktop/src/renderer/src/styles.css'
import '../../../apps/desktop/src/renderer/src/member-editor.css'
import '../../../apps/web/src/mobile.css'

// Production UI with deterministic in-memory transport; never a Core or real model.
const model = createReviewModel('web', 'camp')
const profiles = structuredClone(agents)
const calls: Array<{ method: string; params: any }> = []
const events = new Set<(event: any) => void>()
const pendingMode = new URLSearchParams(location.search).get('flow') === 'pending'
const defaultUndo = new URLSearchParams(location.search).get('defaultUndo')
const defaultTeams = defaultUndo || pendingMode ? profiles.map((profile, index) => ({
  id: `team-${index}`, name: `团队${index === 0 ? '甲' : '乙'}`, version: 1, guidance: '',
  memberAgentIds: !defaultUndo && index === 0 ? profiles.map(member => member.agentId) : [profile.agentId], defaultLeadAgentId: profile.agentId
})) : []
if (defaultUndo) persistProjectConversationDefaults({ [initial.thread.projectPath]: { teamId: defaultTeams[0].id } })
if (pendingMode && new URLSearchParams(location.search).has('unconfigured')) Object.assign(profiles[1], { runtimeConfiguration: null })
const environmentMode = new URLSearchParams(location.search).get('flow') === 'environment'
const commonEnvironment = { revision: 1, environment: { API_TIMEOUT_MS: '60000' } }
const checkpoint = pendingMode ? JSON.parse(localStorage.getItem('pending-fixture') ?? 'null') : null
const threads = new Map<string, any>(checkpoint?.threads ?? [])
if (pendingMode && new URLSearchParams(location.search).has('projectGroup')) threads.set(initial.thread.id, structuredClone(initial))
const pendingPresence = new Set<string>(checkpoint?.presence ?? [])
let unavailable = false, rejectSend = false, lastHelper: string | null = profiles[1].agentId
let failedOpenId: string | null = null
let sequence = checkpoint?.sequence ?? 1
const appearance = { ...DEFAULT_APPEARANCE, preference: 'day', resolvedTheme: 'day' } as const
applyAppearanceSnapshot(document.documentElement, appearance)
const prefs = { ...DEFAULT_GENERAL_PREFERENCES, interfaceLanguagePreference: 'zh-CN' as const, interfaceLanguage: 'zh-CN' as const,
  oneClickNewConversationEnabled: pendingMode, newConversationTeamId: defaultUndo === 'team' ? defaultTeams[0].id : null,
  newConversationDefaults: defaultUndo === 'first' ? null : { memberAgentIds: [profiles[0].agentId], defaultLeadAgentId: profiles[0].agentId } }
const navPrefs = { ...EMPTY_SNAPSHOT }
const applied = (payload = {}) => ({ status: 'applied', code: 'ok', payload, resultEntity: null })
const visibleRows = () => [...threads.values()]
  .filter(({ thread }) => thread.activationState === 'active' || pendingPresence.has(thread.id))
  .map(thread => {
    const { quickChat, projects } = navigation(thread)
    return (projects[0] ?? quickChat).recentThreads[0]
  })
const nav = () => {
  const rows = visibleRows().filter(row => row.activationState === 'active')
  const quick = rows.filter(row => row.projectBindingKind === 'quick_chat')
  const project = navigation(initial).projects[0]
  const directory = rows.filter(row => row.projectPath === project.projectPath)
  return { schemaVersion: 4, throughGlobalSequence: sequence,
    projects: directory.length ? [{ ...project, projectKey: navigationGroupKey(directory[0]), totalCount: directory.length, recentThreads: directory }] : [],
    quickChat: { totalCount: quick.length, recentThreads: quick } }
}
const invalidate = (threadId: string) => events.forEach((fn) => fn({ method: 'thread.memberCreated', params: { threadId } }))
const projection = (thread: any) => {
  const coverage = (count: number) => ({ totalCount: count, loadedCount: count, omittedCount: 0, complete: true })
  return { ...structuredClone(thread), schemaVersion: 9, throughGlobalSequence: sequence,
    coverage: { tasks: coverage(0), messages: { ...coverage(thread.messages.length), hasEarlier: false,
      oldestLoadedSequence: thread.messages[0]?.sequence ?? null, newestLoadedSequence: thread.messages.at(-1)?.sequence ?? null },
    messageDeliveries: coverage(thread.messageDeliveries.length), turns: coverage(0), agentRuns: coverage(thread.agentRuns.length), approvals: coverage(0) } }
}
const client = { ...model.client, onInvalidated: undefined,
  onEvent: (fn: any) => { events.add(fn); return () => events.delete(fn) },
  request: async (method: string, params: any = {}) => {
    calls.push({ method, params: structuredClone(params) })
    const command = params.command ?? params
    const thread = threads.get(command.threadId)
    if (method === 'members.list') return structuredClone(profiles)
    if (method === 'members.get') return structuredClone(profiles.find((member) => member.agentId === command.agentId))
    if (environmentMode && method === 'member.runtimeEnvironment.get') return { revision: 0, environment: {}, inheritCommon: true, common: structuredClone(commonEnvironment) }
    if (environmentMode && method === 'runtime.environment.get') return structuredClone(commonEnvironment)
    if (environmentMode && method === 'runtime.startup.get') return { runtimeKind: params.runtimeKind, revision: 1, configuration: { programPath: '/fixture/codex', environment: [] }, reconnectRequired: false, commonEnvironment: structuredClone(commonEnvironment) }
    if (method === 'runtime.installations.list') return installations
    if (method === 'health.check' || (environmentMode && method === 'runtime.status.get')) return {
      runtimeAvailability: availability, hostPlatform: environmentMode ? 'macos-arm64' : 'darwin',
      runtimePlatformAdmission: environmentMode ? availability.map(({ runtimeKind }) => ({ runtimeKind, platform: 'macos-arm64', status: 'qualified', reasonCode: null })) : []
    }
    if (method === 'teams.list') return defaultTeams
    if (['memory.hearthReviewItems.list', 'missions.list', 'missions.cleanup.list'].includes(method)) return []
    if (method === 'preferences.projects.get' || method === 'preferences.projects.restore') return { revision: 0, projects: nav().projects.map(project => ({ projectPath: project.projectPath, name: project.name })), removedProjectPaths: [] }
    if (method === 'navigation.snapshot') return nav()
    if (method === 'navigation.threads') {
      const rows = visibleRows().filter(row => params.threadIds.includes(row.id))
      return { throughGlobalSequence: sequence, groupKeys: [...new Set(rows.map(navigationGroupKey))], threads: rows }
    }
    if (method === 'navigation.findThread') return visibleRows().find(row => row.id === command.threadId) ?? null
    if (method === 'threads.pendingDraft.setPresence') {
      if (!thread || thread.thread.activationState !== 'pending') throw new Error('pending draft unavailable')
      const changed = pendingPresence.has(command.threadId) !== command.present
      if (command.present) pendingPresence.add(command.threadId); else pendingPresence.delete(command.threadId)
      const groupKey = navigationGroupKey(thread.thread)
      if (changed) events.forEach(fn => fn({ method: 'navigation.invalidated', params: { scope: 'group', threadId: command.threadId, groupKeys: [groupKey] } }))
      return { changed }
    }
    if (method === 'threads.exists') return !!thread
    if (method === 'threads.creationPreflight') return { admissible: true, blockers: [], initialLeadAgentId: profiles[0].agentId,
      lastMemberCreationHelperAgentId: lastHelper, presentMembers: profiles.filter((member) => member.presence === 'present').map((member) => ({
        agentId: member.agentId, displayName: member.displayName, memberOrder: member.memberOrder,
        runtimeConfigured: !unavailable, runtimeReadiness: unavailable ? 'runtime_not_configured' : 'ready' })) }
    if (method === 'threads.create') {
      const id = command.pendingThreadId ?? `rvcamp_fixture_${++sequence}`
      const snapshot = command.pendingThreadId ? threads.get(id) : structuredClone(initial)
      if (command.pendingThreadId && (!snapshot || snapshot.thread.activationState !== 'pending' || snapshot.thread.version !== command.expectedVersion)) {
        return { status: 'rejected', code: 'camp.pending_changed' }
      }
      const projectPath = command.workspace?.projectPath ?? ''
      Object.assign(snapshot.thread, { id, projectPath, projectBindingKind: projectPath ? 'directory' : 'quick_chat',
        version: command.pendingThreadId ? snapshot.thread.version + 1 : 1 })
      if (!command.workspaceOnly) {
        const ids: string[] = command.memberAgentIds
        snapshot.thread.defaultLeadAgentId = command.defaultLeadAgentId
        snapshot.thread.conversationShape = !command.team && ids.length === 1 ? 'one_on_one' : 'group'
        snapshot.members = ids.map((id, memberOrder) => ({ ...initial.members.find(member => member.agentId === id),
          memberOrder, isDefaultLead: id === command.defaultLeadAgentId }))
      }
      if (!command.pendingThreadId) {
        Object.assign(snapshot.thread, { title: command.name || '未命名对话', activationState: command.activationState })
        snapshot.messages = []
      }
      threads.set(id, snapshot)
      return applied({ threadId: id, version: snapshot.thread.version, projectPath })
    }
    if (method === 'threads.open' || method === 'threads.enter') {
      if (command.threadId === failedOpenId) throw new Error('Fixture could not read this draft')
      if (!thread) throw Object.assign(new Error('Thread does not exist or is being deleted'), {
        kind: 'infrastructure_failure', code: 'core_request_failed'
      })
      return projection(thread)
    }
    if (method === 'thread.messages.anchors') {
      const items = thread.messages.filter((message: any) => message.authorType === 'user').map((message: any) => ({
        messageId: message.id, sequence: message.sequence, title: message.body, messageVersion: message.version
      }))
      return { schemaVersion: 1, threadId: command.threadId, throughGlobalSequence: sequence, totalCount: items.length, items }
    }
    if (method === 'threads.discardPending') { if (thread?.thread.activationState === 'pending' && !pendingPresence.has(command.threadId)) threads.delete(command.threadId); return applied() }
    if (method === 'navigation.threadViewed') return { threadId: command.threadId, lastSeenGlobalSequence: command.throughGlobalSequence, changed: false, navigation: { throughGlobalSequence: sequence, groupKeys: [], threads: [] } }
    if (method === 'thread.pendingInputs.get') return { threadId: command.threadId, executionActive: false, items: [], editSession: null, submissionOutcomes: [] }
    if (method === 'messageQuotes.capture') return {
      version: 1, quoteId: crypto.randomUUID(), text: command.selection.text, format: 'plain_text', capturedAt: now
    }
    if (method === 'thread.messages.send') {
      if (rejectSend) { rejectSend = false; return { commandResult: { status: 'rejected', code: 'fixture.send_rejected', payload: { message: 'Fixture rejected send' } } } }
      const content = command.content.segments ?? command.content
      const body = content.map((segment: any) => segment.text ?? '').join('')
      const item = { ...message(thread.messages.length + 1, body, 'user'), quotes: command.quotes,
        addressedAgentIds: [thread.thread.defaultLeadAgentId], createdAt: new Date().toISOString() }
      pendingPresence.delete(command.threadId); thread.thread.activationState = 'active'; thread.thread.title = body.split('\n')[0]; thread.messages.push(item); sequence++
      return { commandResult: applied({ threadMessageId: item.id, sequence: item.sequence, deliveryIds: [], agentRunIds: [], addressedAgentIds: [thread.thread.defaultLeadAgentId] }) }
    }
    if (method === 'events.subscribe') return { schemaVersion: 9, events: [], nextGlobalSequence: sequence, throughGlobalSequence: sequence, resetRequired: false }
    if (method === 'notifications.inbox') return { schemaVersion: 8, items: [], unreadCount: 0, throughChangeSequence: 0, nextCursor: null }
    if (method === 'notifications.preference.get') return { version: 1, updatedAt: now, headsUpEnabled: false }
    if (method === 'notifications.changesSince') return { schemaVersion: 8, changes: [], nextChangeSequence: 0, throughChangeSequence: 0, retainedFloorChangeSequence: 0, resetRequired: false, hasMore: false }
    if (method === 'notifications.acknowledgeVisibleSources') return applied()
    if (method === 'members.reorder') { const next = command.orderedAgentIds.map((id: string, memberOrder: number) => ({ ...profiles.find((member) => member.agentId === id)!, memberOrder })); profiles.splice(0, profiles.length, ...next); return applied() }
    return model.client.request(method as any, params)
  }
}
const preferences: any = { appearance: { get: async () => appearance, onChanged: () => () => {} },
  generalPreferences: new Proxy({}, { get: (_, key) => async (value: any) => {
    if (key === 'setInterfaceLanguagePreference') {
      Object.assign(prefs, { interfaceLanguagePreference: value, interfaceLanguage: value === 'system' ? 'en' : value,
        systemLanguage: 'en', languageRevision: prefs.languageRevision + 1, readError: null })
    }
    if (key === 'setNewConversationDefaults' || key === 'setNewConversationTeam') {
      calls.push({ method: key, params: structuredClone(value) })
      if (defaultUndo === 'failure') throw new Error('Default save failed')
      if (key === 'setNewConversationDefaults') Object.assign(prefs, { newConversationDefaults: value, newConversationTeamId: null })
      else prefs.newConversationTeamId = value
    }
    return structuredClone(prefs)
  } }),
  navigationPreferences: new Proxy({}, { get: (_, key) => key === 'onChanged' ? () => () => {} : async () => navPrefs }) }
const environment: any = { client, files: { ...model.fileApi, bindThread: async () => {} }, preferences,
  navigationHistory: pendingMode ? undefined : { initial: { entries: [{ kind: 'members', agentId: profiles[0].agentId, tab: 'identity' }], index: 0 },
    write: (state: any) => state, go: async () => false, listen: () => () => {} } }
;(window as any).memberCreationQA = { calls, threads, profiles, pendingPresence, errors: [],
  checkpoint: () => localStorage.setItem('pending-fixture', JSON.stringify({ threads: [...threads].filter(([id, t]) => t.thread.activationState === 'active' || pendingPresence.has(id)), presence: [...pendingPresence], sequence })),
  failOpen: (id: string | null) => { failedOpenId = id },
  seedOlderDraft: (sourceId: string) => {
    const id = `rvcamp_fixture_${++sequence}`
    const snapshot = structuredClone(threads.get(sourceId))
    snapshot.thread.id = id
    threads.set(id, snapshot)
    const prefix = 'rovai.camp-composer-draft.v1:'
    const saved = JSON.parse(localStorage.getItem(prefix + sourceId)!)
    saved.campId = id
    saved.updatedAt = '2020-01-01T00:00:00.000Z'
    saved.body = `更早的草稿 @${profiles[0].displayName}`
    saved.content.segments = [{ kind: 'text', text: '更早的草稿 ' },
      { kind: 'atom', atom: { type: 'member', agentId: profiles[0].agentId, labelFallback: profiles[0].displayName } }]
    saved.quotes = [{ version: 1, quoteId: 'historical-quote', text: '保留的引用', format: 'plain_text', capturedAt: saved.updatedAt }]
    saved.attachments = [{ id: '11111111-1111-4111-8111-111111111111', displayName: 'draft.txt', kind: 'file',
      fileCount: null, mediaType: 'text/plain', byteSize: 12, previewKind: 'none', availability: 'available' }]
    localStorage.setItem(prefix + id, JSON.stringify(saved))
    pendingPresence.add(id)
    return id
  },
  unavailable: (value: boolean) => { unavailable = value },
  rejectSend: () => { rejectSend = true },
  lastHelper: (id: string | null) => { lastHelper = id },
  language: (language: any) => changeInterfaceLanguage(preferences.generalPreferences, language),
  theme: (theme: 'night' | 'day') => applyAppearanceSnapshot(document.documentElement, { ...appearance, preference: theme, resolvedTheme: theme }),
  join: (threadId: string) => {
    const thread = threads.get(threadId), helper = profiles.find((member) => member.agentId === thread.thread.defaultLeadAgentId)!
    const member = { ...structuredClone(profiles[0]), agentId: 'new-teammate', displayName: 'Nova', teamRole: 'Research partner', avatarRef: null,
      professionalResponsibilities: 'Compare evidence and explain uncertainty.', personalityTraits: ['Curious', 'Precise'], runtimeConfiguration: null }
    if (!profiles.some((profile) => profile.agentId === member.agentId)) profiles.push(member)
    const createdAt = new Date().toISOString(), runId = `creator-${threadId}`
    thread.agentRuns = [{ ...fixtureRun, id: runId, agentId: helper.agentId, threadTurnId: `turn-${threadId}`,
      executionEvidenceCount: 0, createdAt, startedAt: createdAt, updatedAt: createdAt }]
    thread.memberCreations = [{ ...member, creationId: 'fixture-creation', sourceAgentRunId: runId,
      creatorAgentId: helper.agentId, creatorDisplayName: helper.displayName, createdAt }]
    thread.messages.push({ ...message(thread.messages.length + 1, 'Nova 已创建，正在整理本次结果。', 'agent'),
      authorId: helper.agentId, sourceAgentRunId: runId, createdAt })
    events.forEach((fn) => fn({ method: 'members.invalidated', params: {} })); invalidate(threadId)
  },
  finish: (threadId: string) => {
    const thread = threads.get(threadId), run = thread.agentRuns[0], completedAt = new Date().toISOString()
    Object.assign(run, { status: 'succeeded', endedAt: completedAt, updatedAt: completedAt, version: 2 })
    thread.messages.push({ ...message(thread.messages.length + 1, 'Nova 已加入队伍，可以前往队员页配置智能体。', 'agent'),
      authorId: run.agentId, sourceAgentRunId: run.id, createdAt: completedAt })
    thread.agentRunFileChanges = [{ schemaVersion: 2, agentRunId: run.id, executionEpoch: 1,
      fileCount: 1, operationCount: 1, completedAt,
      files: [{ evidenceFileId: 'fixture-file', path: 'notes/nova.md', changeKind: 'create', presentationKind: 'operation_history', operationCount: 1 }] }]
    invalidate(threadId)
  },
  away: () => { const member = profiles.find((item) => item.agentId === 'new-teammate')!; member.displayName = 'Nova renamed'; member.presence = 'away'; events.forEach((fn) => fn({ method: 'members.invalidated', params: {} })) }
}
window.addEventListener('error', (event) => (window as any).memberCreationQA.errors.push(String(event.error?.stack ?? event.message)))
window.addEventListener('unhandledrejection', (event) => (window as any).memberCreationQA.errors.push(String(event.reason)))
const root = createRoot(document.getElementById('root')!)
const app = <ThreadClientProvider client={client as any}><CurrentUserProfileContext.Provider value={{ profile: { displayName: '', avatarDataUrl: null }, update: async () => {} } as any}><BusinessApp environment={environment} /></CurrentUserProfileContext.Provider></ThreadClientProvider>
const flow = new URLSearchParams(location.search).get('flow')
if (flow === 'quote-send') {
  const snapshot = structuredClone(initial)
  const shape = new URLSearchParams(location.search).get('shape')
  snapshot.thread.conversationShape = shape === 'one_on_one' ? 'one_on_one' : 'group'
  if (shape === 'one_on_one') snapshot.members = snapshot.members.slice(0, 1)
  snapshot.messages = [message(1, '请核对这段原文', 'agent')]
  threads.set(snapshot.thread.id, snapshot)
  environment.navigationHistory.initial = { entries: [{ kind: 'camp', threadId: snapshot.thread.id }], index: 0 }
  root.render(app)
} else if (flow === 'teams') {
  environment.navigationHistory.initial = { entries: [{ kind: 'teams' }], index: 0 }
  ;(window as any).regressionResult = runTeamCreationRegression(root, app, client, profiles, environment, events)
} else if (flow === 'user-images') {
  ;(window as any).regressionResult = runUserImageRegression(root, app, client, environment, threads, events)
} else root.render(app)

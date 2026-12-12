import { ArchiveSettings } from '@renderer/ArchiveSettings'
import { ThreadClientProvider } from '@renderer/camp-client'
import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ThreadNavigation } from '@renderer/ThreadNavigation'
import { WindowDragStrip } from '@renderer/BusinessApp'
import { HostWebSettings } from '@renderer/HostWebSettings'
import { GeneralSettings } from '@renderer/GeneralSettings'
import { MemoryCapabilityProvider } from '@renderer/MemoryCapabilityProvider'
import { MobileLayoutProvider } from '@renderer/MobileLayout'
import { MobileSettingsLayout } from '@renderer/MobileSettingsLayout'
import { QuickChatWorkspace } from '@renderer/ThreadWorkspace'
import { AppearanceSettings } from '@renderer/AppearanceSettings'
import { NotificationSettings } from '@renderer/NotificationSettings'
import { editableSnapshot, configurationFromSnapshot, withSnapshotValue } from '@renderer/runtime-startup-editor'
import { RuntimeInstallationsPanel } from '@renderer/MemberManagement'
import { ChannelSettings } from '@renderer/ChannelSettings'
import { RuntimeMonitoring } from '@renderer/RuntimeMonitoring'
import { DiagnosticsCenter } from '@renderer/DiagnosticsCenter'
import { AboutUpdatesSettingsView } from '@renderer/AboutUpdatesSettings'
import * as fixture from './data'
import '@renderer/styles.css'
import '@renderer/member-editor.css'
import '../../../apps/web/src/mobile.css'

const ignore = () => {}
const phone = new URLSearchParams(location.search).has('phone')
const clone = structuredClone
const requests = []
let releaseHostStatus
let holdDefaultsSave
let finishDefaultsSave
let hostTokenGeneration = 1
const state = {
  hostWeb: { enabled: false }, holdHostStatus: false, loseHostStartReply: false,
  preferences: fixture.preferences(), notifications: fixture.notifications(),
  channels: fixture.channelsSnapshot(), executionWeb: fixture.executionWeb(),
  memory: { enabled: true, headsUpAfterGlobalSequence: 0, observedThroughChangeSequence: 0 },
  startup: {}, diagnostics: fixture.diagnosticsSnapshot(), scenario: 'normal', failure: null, archiveDeleteRejection: null
}
state.preferences.newConversationDefaults.memberAgentIds = fixture.largeRoster.slice(0, 12).map(a => a.agentId)
function aboutSnapshot() {
  const snapshot = fixture.updateSnapshot(state.scenario === 'server_no_candidate' ? 'current' : 'normal')
  if (state.scenario === 'server_download_failed') return {
    ...snapshot, status: 'download_failed', failureReason: 'download_failed',
    currentRelease: { version: snapshot.currentVersion, releaseName: 'Rovai AI 0.0.6', releaseDate: null, releaseNotes: '当前版日志' }
  }
  if (state.scenario === 'server_no_candidate') return {
    ...snapshot, status: 'check_failed', failureReason: 'updater_unavailable'
  }
  return snapshot
}
const channelListeners = new Set(), webListeners = new Set(), hostListeners = new Set()
let pendingChannelAction = null
let pendingStartupInspection = null
const pendingRuntimeChecks = new Map()
const emitChannels = () => channelListeners.forEach(fn => fn(clone(state.channels)))
async function channelAction(action, kind) {
  await request(`channels.${action}`, { kind })
  if (action === 'connect') {
    state.channels.activeQrAttempt = {
      attemptId: `fixture-${kind}`, kind, purpose: 'account_login', agentId: null, stage: 'awaiting_scan',
      detail: '隔离测试：等待扫码', qrDataUrl: null, expiresAt: null
    }
    emitChannels()
  }
  return new Promise((resolve, reject) => { pendingChannelAction = { action, kind, resolve, reject } })
}
async function request(method, params) {
  requests.push({ method, params: clone(params) })
  if (state.failure === method) {
    state.failure = null
    throw new Error('隔离测试：暂时无法完成，请重试。')
  }
}
const memoryListeners = new Set()
const memoryClient = {
  async request(method, params) {
    await request(method, params)
    if (method === 'preferences.memory.set' && state.memory.enabled !== params.enabled) {
      state.memory.enabled = params.enabled
      state.memory.observedThroughChangeSequence++
      memoryListeners.forEach(listener => listener({ method: 'preferences.memory_changed', params: {} }))
    }
    return clone(state.memory)
  },
  onEvent(listener) { memoryListeners.add(listener); return () => memoryListeners.delete(listener) }
}
const archiveRows = Array.from({ length: 205 }, (_, index) => ({
  threadId: `archive-fixture-${index}`, missionId: null,
  title: `归档样例 ${index + 1}`, projectKey: 'directory:/fixture',
  lastMessageAt: '2026-11-18T14:32:00.000Z'
}))
const archivedMission = {
  missionId: 'archive-mission', title: '归档使命样例', workspaceEverCreated: true, workspaceResourcesPresent: true
}
archiveRows.push({
  ...archiveRows[0], threadId: 'archive-mission-thread',
  missionId: archivedMission.missionId, title: archivedMission.title
})
const archiveNotices = []
const archiveListeners = new Set()
const invalidateArchive = (threadId, reason) => {
  for (const listener of archiveListeners) listener({ method: 'navigation.invalidated', params: { threadId, reason } })
}
const archiveClient = {
  onEvent(listener) { archiveListeners.add(listener); return () => archiveListeners.delete(listener) },
  async request(method, params) {
    await request(method, params)
    if (method === 'threads.archive.list') {
      if (state.loopArchiveCursor) return { items: [], nextCursor: 'repeated' }
      const remaining = archiveRows.filter(item => !params.cursor || item.threadId > params.cursor)
        .sort((a, b) => a.threadId < b.threadId ? -1 : 1)
      const items = remaining.slice(0, params.limit ?? 200)
      return { items: clone(items), nextCursor: remaining.length > items.length ? items.at(-1).threadId : null }
    }
    if (method === 'threads.unarchive') {
      const { threadId } = params.command
      archiveRows.splice(archiveRows.findIndex(row => row.threadId === threadId), 1)
      invalidateArchive(threadId, 'threads.archive_changed')
      return { status: 'applied', payload: { threadId, archivedAt: null, changed: true } }
    }
    if (method === 'missions.get') return archivedMission
    if (method === 'missions.delivery') return { workspace: null }
    if (method === 'threads.delete') {
      const index = archiveRows.findIndex(row => row.threadId === params.command.threadId)
      const code = state.archiveDeleteRejection
      state.archiveDeleteRejection = null
      if (!code || code === 'camp.not_found') archiveRows.splice(index, 1)
      if (!code) invalidateArchive(params.command.threadId, 'camps.delete_accepted')
      return code ? { status: 'rejected', code } : { status: 'accepted', code: 'camp.delete_accepted' }
    }
  }
}
const savePreference = key => async value => {
  await request(key, value)
  if (key === 'newConversationDefaults' && holdDefaultsSave) await holdDefaultsSave
  state.preferences[key] = clone(value)
  return clone(state.preferences)
}
Object.assign(window, { rovai: {
  selectRuntimeExecutable: async () => '/sample/custom/codex',
  platform: 'darwin', onEvent: () => () => {},
  hostWeb: {
    onChanged: fn => { hostListeners.add(fn); return () => hostListeners.delete(fn) },
    token: async () => ({ administratorToken: `fixture-token-${hostTokenGeneration}` }),
    status: async () => {
      await request('hostWeb.status')
      const snapshot = clone(state.hostWeb)
      if (state.holdHostStatus) {
        state.holdHostStatus = false
        return new Promise(resolve => { releaseHostStatus = () => resolve(snapshot) })
      }
      return snapshot
    },
    start: async params => {
      await request('hostWeb.start', params)
      state.hostWeb = { enabled: true, listen: params.listen, origin: 'http://127.0.0.1:' + params.listen.split(':').at(-1), addresses: [{ origin: 'http://127.0.0.1:' + params.listen.split(':').at(-1), interface: 'lo0', recommended: false }], sessions: 0 }
      if (state.loseHostStartReply) { state.loseHostStartReply = false; throw new Error('启动结果未知') }
      return { ...clone(state.hostWeb), administratorToken: `fixture-token-${hostTokenGeneration}` }
    },
    rotate: async () => { await request('hostWeb.rotate'); return { ...clone(state.hostWeb), administratorToken: `fixture-token-${++hostTokenGeneration}` } },
    stop: async () => { await request('hostWeb.stop'); state.hostWeb = { enabled: false }; return clone(state.hostWeb) }
  },
  generalPreferences: {
    get: async () => clone(state.preferences),
    setStartupLocationMode: savePreference('startupLocationMode'),
    setNewConversationDefaults: savePreference('newConversationDefaults'),
    setWorldMapEnabled: savePreference('worldMapEnabled'),
    setExecutionConsoleAutoOpen: savePreference('executionConsoleAutoOpen')
  },
  windowControls: { getResetCapability: async () => ({ canReset: true, reason: null }), resetBounds: async () => ({ performed: true }) },
  channels: {
    get: async () => clone(state.channels), onChanged: fn => { channelListeners.add(fn); return () => channelListeners.delete(fn) },
    connect: kind => channelAction('connect', kind),
    disconnect: kind => channelAction('disconnect', kind),
    cancelQrAttempt: async attemptId => {
      await request('channels.cancelQrAttempt', { attemptId })
      state.channels.activeQrAttempt = null
      emitChannels()
      pendingChannelAction.reject(new Error(pendingChannelAction.kind === 'feishu' ? 'feishu_login_cancelled' : 'dingtalk_operation_cancelled'))
      pendingChannelAction = null
      return clone(state.channels)
    },
    getExecutionWebSettings: async () => clone(state.executionWeb),
    onExecutionWebSettingsChanged: fn => { webListeners.add(fn); return () => webListeners.delete(fn) },
    setExecutionWebSettings: async value => {
      await request('executionWeb', value)
      state.executionWeb = { ...state.executionWeb, ...value }
      webListeners.forEach(fn => fn(clone(state.executionWeb)))
      return clone(state.executionWeb)
    }
  },
  exportMonitoring: async () => null, exportDiagnostics: async () => null,
  request: async (method, params = {}) => {
    await request(method, params)
    if (method === 'runtime.startup.get') return clone(state.startup[params.runtimeKind] ?? { runtimeKind: params.runtimeKind, revision: 0, configuration: { programPath: null, environment: [] } })
    if (method === 'runtime.startup.save') {
      const previous = state.startup[params.runtimeKind] ?? { runtimeKind: params.runtimeKind, revision: 0, configuration: { programPath: null, environment: [] } }
      let next = editableSnapshot(previous.configuration)
      const conflicts = params.edits.flatMap(edit => {
        const current = edit.path[0] === 'programPath' ? next.programPath : next.environment[edit.path[1]] ?? null
        return current !== edit.before && current !== edit.after ? [{ ...edit, current }] : []
      })
      if (conflicts.length) return { status: 'conflict', latest: clone(previous), conflicts }
      for (const edit of params.edits) next = withSnapshotValue(next, edit.path, edit.after)
      const settings = { runtimeKind: params.runtimeKind, revision: previous.revision + 1, configuration: configurationFromSnapshot(next), reconnectRequired: true }
      state.startup[params.runtimeKind] = settings
      return clone(settings)
    }
    if (method === 'runtime.startup.inspect' || method === 'runtime.startup.check') {
      if (state.deferStartupInspection) {
        state.deferStartupInspection = false
        return new Promise(resolve => { pendingStartupInspection = resolve })
      }
      return {
        status: method === 'runtime.startup.check' ? 'authentication_required' : 'recognized',
        executablePath: params.configuration.programPath ?? '/sample/bin/codex', reportedVersion: state.previewVersion ?? '0.153.4'
      }
    }
    if (method === 'runtime.product.check') {
      if (state.holdRuntimeKind === params.runtimeKind) return new Promise(resolve => pendingRuntimeChecks.set(params.runtimeKind, resolve))
      return { ready: false, outcome: state.checkOutcome ?? 'stable_failure' }
    }
    if (method === 'notifications.preference.get') return clone(state.notifications)
    if (method === 'notifications.preference.update') {
      state.notifications = { ...state.notifications, ...params.command, version: state.notifications.version + 1 }
      return { status: 'applied', payload: clone(state.notifications) }
    }
    if (method === 'monitoring.snapshot') return fixture.monitoringSnapshot(params, state.scenario)
    if (method === 'diagnostics.check') return clone(state.diagnostics)
    if (method === 'mcp.config.repairPermissions') {
      const item = state.diagnostics.checks.find(item => item.id === 'mcp-config')
      item.status = 'ok'; item.code = 'mcp_config_valid'
      state.diagnostics.summary.attention--; state.diagnostics.summary.ok++
      return { status: 'applied' }
    }
    throw new Error('Unimplemented isolated fixture method: ' + method)
  }
} })

function Fixture() {
  const [mobile, setMobile] = useState(phone)
  const [page, setPage] = useState('general')
  const [remotePort, setRemotePort] = useState(null)
  const [generation, setGeneration] = useState(0)
  const [roster, setRoster] = useState(fixture.largeRoster)
  const [appearance, setAppearance] = useState(fixture.appearance)
  const [updateError, setUpdateError] = useState(null)
  const [runtimeHealth, setRuntimeHealth] = useState(fixture.healthSnapshot)
  Object.assign(window.settingsTest, {
    setMobile,
    setRuntimeChecking: (runtimeKind, checking) => setRuntimeHealth(health => ({
      ...health, runtimeAvailability: health.runtimeAvailability.map(item => item.runtimeKind === runtimeKind ? { ...item, checking, status: checking ? 'checking' : 'ready' } : item)
    })),
    navigate: (value, scenario = 'normal') => {
      state.scenario = scenario; setPage(value); setGeneration(n => n + 1)
    },
    unavailableLead: () => {
      const id = state.preferences.newConversationDefaults.defaultLeadAgentId
      setRoster(fixture.largeRoster.map(agent => agent.agentId === id ? { ...agent, presence: 'away' } : agent))
    },
    updateError: () => setUpdateError('download'),
    resetZoom: value => setAppearance(a => ({ ...a, zoomPercentage: value }))
  })
  if (page === 'quick-chat-empty') return <div className="app-shell"><main className="content">
    <QuickChatWorkspace agents={[]} recentThreads={[]} onOpenThread={ignore} onNewConversation={ignore}
      onOpenMembers={ignore} onOpenRuntimeSettings={ignore} />
  </main></div>

  const workbench = <div className="settings-workbench"><div className={`settings-panel settings-panel-${page}`} key={`${page}-${generation}`}>
    {page === 'general' && <GeneralSettings api={window.rovai.generalPreferences} windowControls={window.rovai.windowControls}
      agents={roster} initialPreferences={state.preferences} onPreferencesChange={ignore} />}
    {page === 'remote' && <HostWebSettings portDraft={remotePort} onPortDraftChange={setRemotePort} api={window.rovai.hostWeb} />}
    {page === 'appearance' && <AppearanceSettings appearance={appearance} disabled={false} zoomManagedBy={phone ? 'browser' : 'desktop'}
      onChange={async value => { setAppearance(value); return value }} />}
    {page === 'notifications' && <NotificationSettings />}
    {page === 'archive' && <ThreadClientProvider client={archiveClient}>
      <ArchiveSettings projectNames={{ 'directory:/fixture': '本机项目名称' }} onDeleted={ignore}
        onRestored={item => { state.restoredArchiveThread = item.threadId }}
        onNotify={message => archiveNotices.push(message)} onError={message => archiveNotices.push(message)} />
    </ThreadClientProvider>}
    {page === 'runtime' && <RuntimeInstallationsPanel health={runtimeHealth} installations={[]} onReload={async () => { await request('runtime.reload') }} />}
    {page === 'channels' && <ChannelSettings agents={fixture.agents} />}
    {page === 'monitoring' && <RuntimeMonitoring />}
    {page === 'diagnostics' && <DiagnosticsCenter onNavigate={setPage} />}
    {page === 'about' && <AboutUpdatesSettingsView snapshot={aboutSnapshot()} product={state.scenario.startsWith('server_') ? 'server' : 'desktop'} canUpdate loading={false}
      loadError={false} actionError={updateError} onCheck={() => {}} onDownload={() => setUpdateError('download')} onInstall={() => {}} />}
  </div></div>
  if (phone) return <MobileLayoutProvider value={true}><ThreadClientProvider client={archiveClient}>
    <div className="app-shell" data-mobile-view="settings"><main className="content settings-content">
      <MobileSettingsLayout overview={false} section={page} appearance={appearance} menuOpen={false}
        triggerRef={null} onOpenMenu={ignore} onBack={ignore} onSectionChange={setPage}>
        {workbench}
      </MobileSettingsLayout>
    </main></div>
  </ThreadClientProvider></MobileLayoutProvider>

  return <div className="app-shell">
    <WindowDragStrip page="settings" />
    <ThreadNavigation navigation={fixture.navigation} view="settings" state="ready" activeThreadId={null} pendingMemoryCount={0}
      settingsSection={page} onSettingsSectionChange={setPage} onSettingsBack={() => {}} onNewConversation={() => {}}
      onMembers={() => {}} onMemory={() => {}} onSettings={() => {}} onOpenProject={() => {}} onThread={() => {}}
      onRemoveProject={async () => {}} onRename={async () => {}} onDelete={async () => {}} onError={error => { throw error }} />
    <main className="content settings-content">
      <MobileLayoutProvider value={mobile}>{workbench}</MobileLayoutProvider>
    </main>
  </div>
}
window.settingsTest = {
  archiveNotices,
  finishRuntimeCheck: (kind, result) => { pendingRuntimeChecks.get(kind)(result); pendingRuntimeChecks.delete(kind) },
  requests, state,
  notifyHostChange: () => hostListeners.forEach(fn => fn()),
  releaseHostStatus: () => releaseHostStatus?.(),
  holdDefaultsSave: () => { holdDefaultsSave = new Promise(resolve => { finishDefaultsSave = resolve }) },
  releaseDefaultsSave: () => {
    finishDefaultsSave?.()
    holdDefaultsSave = null
  },
  updateChannel: (kind, patch) => {
    Object.assign(state.channels.channels.find(channel => channel.kind === kind), patch)
    emitChannels()
  },
  finishChannelAction: error => {
    const pending = pendingChannelAction
    pendingChannelAction = null
    state.channels.activeQrAttempt = null
    if (error) pending.reject(new Error(error))
    else {
      const channel = state.channels.channels.find(channel => channel.kind === pending.kind)
      channel.connection = pending.action === 'disconnect'
        ? { status: 'not_connected', account: null }
        : { status: 'connected', account: { ...channel.connection.account, accountId: 'switched-account', userName: '新账号' } }
      pending.resolve(clone(state.channels))
    }
    emitChannels()
  },
  fail: method => { state.failure = method },
  finishStartupInspection: result => { pendingStartupInspection(result); pendingStartupInspection = null },
  settle: () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 35))))
}
createRoot(document.getElementById('root')).render(<MemoryCapabilityProvider client={memoryClient}><Fixture /></MemoryCapabilityProvider>)

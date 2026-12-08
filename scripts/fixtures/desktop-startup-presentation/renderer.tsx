import { DEFAULT_GENERAL_PREFERENCES } from '../../../apps/desktop/src/shared/general-preferences-model'
import { shortcutDefaults } from '../../../apps/desktop/src/shared/shortcuts'
import { EMPTY_SNAPSHOT, sanitizeSnapshot, registerNavigationProjects } from '../../../apps/desktop/src/shared/navigation-preferences-model'
import type { GeneralPreferencesSnapshot, NavigationSnapshot, NavigationPreferencesSnapshot, NavigationMessageSearchPage, NavigationSearchResult, MissionRecord, ThemePreference } from '@contracts'
import type { ThreadCreationPreflight, CoreEvent, DesktopStartupSnapshot, HealthStatus, OnboardingSnapshot, ResolvedFilePreview, RestorableLocation, RovaiApi, SupervisorSnapshot } from '@contracts'
import { createRoot, type Root } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { App } from '../../../apps/desktop/src/renderer/src/App'
import { desktopThreadClient } from '../../../apps/desktop/src/renderer/src/desktop-camp-client'
import { NewConversationDialog } from '../../../apps/desktop/src/renderer/src/NewConversationDialog'
import { STARTUP_LOADING_EXIT_MS, StartupLoadingCanvas } from '../../../apps/desktop/src/renderer/src/StartupLoadingCanvas'
import { applyAppearanceSnapshot } from '../../../apps/desktop/src/renderer/src/theme'
import { DEFAULT_APPEARANCE } from '../../../apps/desktop/src/shared/appearance'
import { initial as runFixture, message as fixtureMessage, run as runTemplate } from '../host-web-parity/data'
import '../../../apps/desktop/src/renderer/src/styles.css'

const threadId = 'rvcamp_01h47kvsy5fk1shh6w1g60eec0'
const errors: string[] = []
window.addEventListener('error', event => errors.push(String(event.error?.stack ?? event.message)))
window.addEventListener('unhandledrejection', event => errors.push(String(event.reason)))
const calls: string[] = []
const listeners = new Set<(snapshot: SupervisorSnapshot) => void>()
const coreListeners = new Set<(event: CoreEvent) => void>()
const navigationPreferenceListeners = new Set<(snapshot: NavigationPreferencesSnapshot) => void>()
const languageListeners = new Set<(snapshot: GeneralPreferencesSnapshot) => void>()
let localLanguage: GeneralPreferencesSnapshot = { ...DEFAULT_GENERAL_PREFERENCES, interfaceLanguagePreference: 'zh-CN', interfaceLanguage: 'zh-CN' }
const responses = new Map<string, unknown>()
const requestHandlers = new Map<string, (params: any) => unknown>()
let now = 0
let nextTimer = 0
const timers = new Map<number, { at: number; callback: () => void }>()
Object.defineProperty(performance, 'now', { value: () => now })
window.setTimeout = ((callback: () => void, delay = 0) => {
  const id = ++nextTimer
  timers.set(id, { at: now + delay, callback })
  return id
}) as typeof window.setTimeout
window.clearTimeout = id => { timers.delete(id) }

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((accept, refuse) => { resolve = accept; reject = refuse })
  return { promise, resolve, reject }
}
let localSession = deferred<DesktopStartupSnapshot>()
let initialSupervisor = deferred<SupervisorSnapshot>()
let onboarding = deferred<OnboardingSnapshot>()
let root: Root | null = null
let supervisor: SupervisorSnapshot
let appearanceTheme: 'day' | 'night' = 'day'
let captureNavigation: (theme: 'day' | 'night', collapsed: boolean, setup?: () => void) => Promise<unknown>
let captureStoppedThread: (theme: 'day' | 'night') => Promise<void>
let prepareNavigationSearch: () => Promise<void>
let checkNavigationSearchPanels: () => Promise<void>

function starting(): SupervisorSnapshot {
  return {
    schemaVersion: 1, revision: 1, generation: 1, runtimeMode: 'bootstrap_only', fullCoreState: 'starting',
    authorityState: { kind: 'assessing' }, startupPhase: 'assessing_authority', restartAttempt: 0,
    capabilities: { authoritativeWorkspace: false, coreRequests: false, localPreferences: true,
      supervisorStatus: true, diagnosticsExport: true, fullCoreRetry: false },
    localDegradations: [], coreSubsystems: [], lastError: null, migrationProgress: null
  }
}

function session(target: RestorableLocation): DesktopStartupSnapshot {
  return { schemaVersion: 1, sessionId: 'main-window-1', startupLocationMode: 'last_location',
    lastSettingsSection: 'general', restorableLocationStatus: 'valid', restorableLocation: target }
}

// Unknown query methods remain pending, never return fabricated business empties.
// Only Supervisor and Core event subscriptions are active; authority calls are recorded.
function api(path = ''): unknown {
  return new Proxy(() => undefined, {
    get(_target, key) {
      if (path === '' && key === 'platform') return 'darwin'
      if (path === '' && key === 'windowClose') return undefined
      if (path === '' && key === 'shortcuts') return {
        get: async () => ({ revision: 0, preferences: shortcutDefaults(), degraded: false }),
        save: async () => { throw new Error('Shortcut changes use their dedicated fixture') },
        onChanged: () => () => undefined, onMouseSide: () => () => undefined, setRecording: async () => {}
      }
      return api(path ? `${path}.${String(key)}` : String(key))
    },
    apply(_target, _this, args) {
      if (path === 'supervisor.onChanged') {
        listeners.add(args[0])
        return () => listeners.delete(args[0])
      }
      if (path === 'onEvent') {
        coreListeners.add(args[0])
        return () => coreListeners.delete(args[0])
      }
      if (path === 'navigationPreferences.onChanged') {
        navigationPreferenceListeners.add(args[0])
        return () => navigationPreferenceListeners.delete(args[0])
      }
      if (path === 'navigationPreferences.registerProjects') {
        calls.push(path)
        if (requestHandlers.has(path)) return Promise.resolve().then(() => requestHandlers.get(path)!(args))
        const next = registerNavigationProjects(sanitizeSnapshot(responses.get('navigationPreferences.get')), args[0], args[1])
        responses.set('navigationPreferences.get', next)
        navigationPreferenceListeners.forEach(listener => listener(next))
        return Promise.resolve(next)
      }
      if (path === 'navigationPreferences.get' && requestHandlers.has(path)) { calls.push(path); return Promise.resolve().then(() => requestHandlers.get(path)!(args)) }
      if (path === 'navigationPreferences.moveProject' && requestHandlers.has(path)) {
        calls.push(path)
        return Promise.resolve().then(() => requestHandlers.get(path)!(args))
      }
      if (path === 'navigationPreferences.get' && responses.has(path)) {
        calls.push(path)
        return Promise.resolve(sanitizeSnapshot(responses.get(path)))
      }
      if (path === 'navigationPreferences.setThreadReadState') {
        const previous = responses.get('navigationPreferences.get') as NavigationPreferencesSnapshot
        const next = { ...previous, threadReadStates: { ...previous.threadReadStates, [args[0]]: args[1] } }
        responses.set('navigationPreferences.get', next)
        navigationPreferenceListeners.forEach(listener => listener(next))
        calls.push(path)
        return Promise.resolve(next)
      }
      if (path === 'generalPreferences.onInterfaceLanguageChanged') {
        languageListeners.add(args[0])
        return () => languageListeners.delete(args[0])
      }
      if (path === 'generalPreferences.setInterfaceLanguagePreference') {
        localLanguage = { ...localLanguage, interfaceLanguagePreference: args[0],
          interfaceLanguage: args[0] === 'system' ? localLanguage.systemLanguage : args[0], languageRevision: localLanguage.languageRevision + 1 }
        languageListeners.forEach(listener => listener(localLanguage))
        return Promise.resolve(localLanguage)
      }
      if (path.split('.').at(-1)?.startsWith('on')) return () => undefined
      if (path === 'supervisor.getSnapshot') return initialSupervisor.promise
      if (path === 'desktopSession.getStartupSnapshot') { calls.push(path); return localSession.promise }
      if (path === 'generalPreferences.getInterfaceLanguage') { calls.push(path); return Promise.resolve(localLanguage) }
      if (path === 'currentUserProfile.get') return Promise.resolve({ displayName: '', avatarDataUrl: null })
      if (path === 'appearance.get') return Promise.resolve({ ...DEFAULT_APPEARANCE, resolvedTheme: appearanceTheme })
      if (path === 'generalPreferences.get') return Promise.resolve({ ...localLanguage,
        startupLocationMode: 'last_location', lastSettingsSection: 'general', executionConsolePlacement: 'bottom',
        newConversationDefaults: null, newConversationDefaultsRequireConfirmation: false,
        oneClickNewConversationEnabled: false, worldMapEnabled: true, ...(responses.get(path) ?? {}) })
      calls.push(path === 'request' ? args[0] : path)
      if (path === 'request' && requestHandlers.has(args[0])) return Promise.resolve().then(() => requestHandlers.get(args[0])!(args[1]))
      if (responses.has(path)) return Promise.resolve(responses.get(path))
      if (path === 'request' && responses.has(args[0])) return Promise.resolve(responses.get(args[0]))
      if (path === 'onboarding.get') return onboarding.promise
      return new Promise(() => undefined)
    }
  })
}

function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message)
}
const frames = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
async function flush() { await frames(); check(errors.length === 0, errors.join('\n')) }

function typeNavigationSearch(query: string) {
  const input = document.querySelector<HTMLInputElement>('.command-palette-input')!
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, query)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

function resolvedThemeColor(token: string): string {
  const probe = document.createElement('span')
  probe.style.color = 'var(' + token + ')'
  document.body.appendChild(probe)
  const color = getComputedStyle(probe).color
  probe.remove()
  return color
}

async function advance(milliseconds: number) {
  const end = now + milliseconds
  while (true) {
    const next = [...timers.entries()].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0]
    if (!next) break
    now = next[1].at
    timers.delete(next[0])
    flushSync(next[1].callback)
  }
  now = end
  await flush()
}

async function reset(target: RestorableLocation | null = { kind: 'camp', threadId }, resolveSupervisor = true) {
  if (root) flushSync(() => root!.unmount())
  timers.clear()
  listeners.clear()
  coreListeners.clear()
  navigationPreferenceListeners.clear()
  languageListeners.clear()
  localLanguage = { ...DEFAULT_GENERAL_PREFERENCES, interfaceLanguagePreference: 'zh-CN', interfaceLanguage: 'zh-CN' }
  responses.clear()
  requestHandlers.clear()
  calls.length = 0
  errors.length = 0
  now = 0
  supervisor = starting()
  localSession = deferred()
  initialSupervisor = deferred()
  onboarding = deferred()
  Object.assign(window, { rovai: api() as RovaiApi })
  if (target) localSession.resolve(session(target))
  if (resolveSupervisor) initialSupervisor.resolve(supervisor)
  root = createRoot(document.getElementById('root')!)
  flushSync(() => root!.render(<App />))
  check(document.querySelector('.language-bootstrap') && !document.querySelector('.startup-loading-canvas'),
    'The first committed frame must wait for the local language before rendering localized startup content')
  await flush()
}

function publish(next: Partial<SupervisorSnapshot>) {
  supervisor = { ...supervisor, ...next, revision: supervisor.revision + 1 }
  listeners.forEach(listener => listener(supervisor))
}

function pageFrame(kind: string, feedback: boolean) {
  check(document.querySelector('.unified-sidebar'), 'Startup must preserve the ordinary navigation rail')
  check(!document.querySelector('.bootstrap-shell, .onboarding-app-shell'), 'Ordinary startup must not use the recovery shell')
  check(document.querySelector(`[data-startup-frame="${kind}"]`), `Expected the ${kind} target frame`)
  const canvas = document.querySelector<HTMLElement>('.startup-loading-canvas')
  check(Boolean(canvas) === feedback, `Feedback visibility at ${now}ms is incorrect`)
  if (canvas) {
    check(canvas.dataset.startupRoute === kind, `Expected ${kind} on the full-window startup canvas`)
    check(canvas.getAttribute('aria-busy') === 'true' && canvas.getAttribute('role') === 'status',
      'Loading canvas must expose one polite busy status')
    check(canvas.querySelector('.sr-only')?.textContent === '正在打开会话',
      'Loading canvas keeps its status available to assistive technology')
    check(!canvas.querySelector('h1, h2, p, button, .startup-route-progress, .startup-route-skeleton'),
      'Loading canvas must not render visible copy, progress chrome or recovery actions')
    const rect = canvas.getBoundingClientRect()
    check(Math.abs(rect.left) < 1 && Math.abs(rect.top) < 1
      && Math.abs(rect.width - window.innerWidth) < 1 && Math.abs(rect.height - window.innerHeight) < 1,
    'Loading canvas must cover the complete Renderer viewport')
    const mark = canvas.querySelector<SVGElement>('.startup-loading-mark')
    check(mark, 'Loading canvas must include the Rovai horizon mark')
    const artwork = mark.querySelector('svg[viewBox="0 0 1024 1024"]')
    check(mark.dataset.brandMark === 'horizon' && artwork?.querySelectorAll('path').length === 2
      && artwork.querySelector('path[fill="#7897AE"]')
      && artwork.querySelector('path[fill="none"][stroke="#7897AE"]'),
    'Loading canvas must use the blue star and arc of the Rovai horizon mark')
    const markRect = mark.getBoundingClientRect()
    check(Math.abs(markRect.width - 48) < 1 && Math.abs(markRect.height - 48) < 1,
      'Loading mark must keep its approved 48px geometry')
    check(Math.abs(markRect.left + markRect.width / 2 - window.innerWidth / 2) < 1
      && Math.abs(markRect.top + markRect.height / 2 - window.innerHeight / 2) < 1,
    'Loading mark must remain centered in the full window')
  }
  check(!document.querySelector('.sidebar-empty'), 'Unknown navigation is not an empty workspace')
  check(document.documentElement.scrollWidth <= window.innerWidth, 'Startup must not overflow horizontally')
}

function recoveryFrame(kind: string) {
  const recovery = document.querySelector<HTMLElement>('.startup-recovery-canvas')
  check(recovery, `Expected ${kind} startup recovery`)
  check(recovery.dataset.startupRoute === kind, `Expected ${kind} startup recovery route`)
  check(recovery.getAttribute('role') === 'alertdialog' && recovery.textContent?.includes('暂时无法打开会话'),
    'Startup recovery must be a focused alert dialog with safe product copy')
  check(recovery.textContent?.includes('重新打开') && !recovery.querySelector('.startup-loading-mark'),
    'Startup recovery must be separate from the brand loading state')
}

function noAuthority() {
  // Session state, interface language and preview retention are Main-owned
  // local reads; none enter Core authority before admission.
  check(calls.every(call => ['desktopSession.getStartupSnapshot', 'generalPreferences.getInterfaceLanguage', 'filePreview.updateRetention'].includes(call)), `Pre-ready authority calls: ${calls.join(', ')}`)
}

Object.assign(window, { startupTest: {
  async runProjects() {
    const cases: string[] = []
    const emptyNavigation: NavigationSnapshot = { schemaVersion: 3, throughGlobalSequence: 0, projects: [], quickChat: { totalCount: 0, recentThreads: [] } }
    const group = (path: string) => ({ projectKey: `directory:${path}`, projectPath: path, name: path.split('/').at(-1)!, totalCount: 1, recentThreads: [], lastActivityAt: '', lastActivityGlobalSequence: 0 })
    const health: HealthStatus = { core: { ok: true, version: 'fixture', dataDir: '/isolated/fixture' }, database: { ok: true, path: '/isolated/fixture/rovai.sqlite' }, git: { installed: true, version: 'fixture' }, hostPlatform: 'macos-arm64', runtimeCatalog: [], runtimePlatformAdmission: [], runtimeAvailability: [], searchEnvironment: { generation: 1, createdAt: '2026-08-31T00:00:00Z', pathEntryCount: 0, shell: { status: 'unavailable', interactive: false, shellName: null, entryCount: 0, elapsedMillis: 0 } } }
    const boot = async (preferences: NavigationPreferencesSnapshot, navigation = emptyNavigation, setup?: () => void) => {
      await reset({ kind: 'quick_chat' })
      responses.set('runtime.status.get', health)
      responses.set('members.list', [])
      responses.set('runtime.installations.list', [])
      responses.set('navigation.snapshot', navigation)
      responses.set('navigationPreferences.get', preferences)
      responses.set('memory.hearthReviewItems.list', [])
      responses.set('threads.deletionIssues', [])
      setup?.()
      onboarding.resolve({ schemaVersion: 2, status: 'completed', origin: 'existing_installation', completedAt: '2026-08-31T00:00:00Z', selectedMemberRole: null, memberAgentId: null, quickChatThreadId: null })
      publish({ runtimeMode: 'full_core', fullCoreState: 'ready', startupPhase: null, authorityState: { kind: 'current', origin: 'existing' }, capabilities: { ...supervisor.capabilities, authoritativeWorkspace: true, coreRequests: true } })
      await flush()
      for (let pass = 0; pass < 6 && !calls.includes('navigation.snapshot'); pass++) await advance(100)
      await flush()
    }
    const saved = () => responses.get('navigationPreferences.get') as NavigationPreferencesSnapshot
    const visible = (path: string) => !!document.querySelector(`[data-group="directory:${path}"]`)
    const refresh = async () => {
      coreListeners.forEach(listener => listener({ method: 'navigation.invalidated', params: { scope: 'all', reason: 'fixture' } }))
      await advance(100); await flush()
    }
    const add = async (path: string) => {
      responses.set('selectWorkspaceDirectory', { projectPath: path, name: path.split('/').at(-1)! })
      const button = document.querySelector<HTMLButtonElement>('.section-create-button[aria-label="选择工作目录"]')
      check(button && !button.disabled, 'Project add must remain available')
      button.click(); await flush(); await flush()
    }
    localStorage.setItem('rovai.current-project.v1', JSON.stringify({ kind: 'directory', projectPath: '/old-empty' }))
    await boot({ ...EMPTY_SNAPSHOT, projectNames: { 'directory:/old': '旧别名', 'directory:/alias-only': '残留' }, removedProjects: [{ targetKey: 'directory:/removed', removedAt: '2026-10-01T00:00:00Z' }] }, { ...emptyNavigation, projects: [group('/old'), group('/removed')] })
    check(saved().legacyProjectsSynced && saved().registeredProjects.includes('/old-empty') && saved().registeredProjects.includes('/old'), 'Complete import preserves the old empty selection before startup changes it: ' + JSON.stringify({ saved: saved(), calls }))
    check(!saved().registeredProjects.includes('/removed') && !saved().registeredProjects.includes('/alias-only'), 'Removal wins and aliases do not invent directories')
    check(document.body.textContent?.includes('旧别名'), 'Saved aliases remain visible')
    const writes = calls.filter(call => call === 'navigationPreferences.registerProjects').length
    const reads = calls.filter(call => call === 'navigationPreferences.get').length
    await refresh(); await refresh()
    check(calls.filter(call => call === 'navigationPreferences.registerProjects').length === writes && calls.filter(call => call === 'navigationPreferences.get').length === reads, 'Completed migration never rereads preferences or resynchronizes on navigation refresh')
    await add('/empty-a'); await add('/empty-b')
    check(visible('/empty-a') && visible('/empty-b'), 'All empty directories remain after switching')
    const restarted = structuredClone(saved())
    await boot(restarted)
    check(visible('/empty-a') && visible('/empty-b') && visible('/old'), 'Saved directories survive restart and zero remaining conversations')
    check(!calls.includes('navigationPreferences.registerProjects'), 'Completed startup does not attempt migration')
    cases.push('Empty directories survive switching and restart; completed migration performs no reads or writes during navigation refresh')
    await boot({ ...EMPTY_SNAPSHOT, legacyProjectsSynced: true }, { ...emptyNavigation, projects: [group('/old')] })
    check(!visible('/old') && !calls.includes('navigationPreferences.registerProjects'), 'An intentionally empty completed list cannot revive legacy projects')
    await add('/after-complete')
    check(saved().registeredProjects.includes('/after-complete'), 'Completion does not disable explicit directory saving')
    cases.push('An empty completed list stays empty until an explicit add')
    await boot(structuredClone(EMPTY_SNAPSHOT), { ...emptyNavigation, projects: [group('/fallback')] }, () => requestHandlers.set('navigationPreferences.registerProjects', () => { throw new Error('fixture save failed') }))
    check(visible('/fallback') && !saved().legacyProjectsSynced, 'Failed migration keeps legacy navigation and does not mark completion')
    const failedWrites = calls.filter(call => call === 'navigationPreferences.registerProjects').length
    await refresh(); await refresh()
    check(calls.filter(call => call === 'navigationPreferences.registerProjects').length === failedWrites, 'Failure does not start automatic retry')
    const previousSelection = localStorage.getItem('rovai.current-project.v1')
    await add('/unsaved')
    check(!visible('/unsaved') && !saved().registeredProjects.includes('/unsaved') && localStorage.getItem('rovai.current-project.v1') === previousSelection, 'A failed add neither displays nor selects an unsaved directory')
    check(document.querySelector('.app-toast')?.textContent?.includes('项目目录未保存，请重新添加。') && !document.querySelector('.app-toast-action, .error-banner'), 'A failed add gives one ordinary notice with no recovery action or banner')
    await advance(6000)
    check(!document.querySelector('.app-toast'), 'The ordinary save failure notice expires')
    requestHandlers.delete('navigationPreferences.registerProjects')
    await add('/unsaved')
    check(saved().registeredProjects.includes('/unsaved') && visible('/unsaved') && !saved().legacyProjectsSynced, 'Adding again saves and displays the directory without reopening legacy import')
    cases.push('Failed import keeps legacy projects; failed adds remain absent until a successful add')
    await boot(structuredClone(EMPTY_SNAPSHOT), { ...emptyNavigation, projects: [group('/fallback')] }, () => requestHandlers.set('navigationPreferences.get', () => { throw new Error('fixture read failed') }))
    check(visible('/fallback'), 'First preference read failure cannot hide successful Core navigation')
    await boot(structuredClone(EMPTY_SNAPSHOT), { ...emptyNavigation, projects: [group('/fallback')] })
    check(saved().legacyProjectsSynced && saved().registeredProjects.includes('/fallback'), 'The next startup can complete legacy import after storage recovers')
    requestHandlers.set('navigationPreferences.registerProjects', () => { throw new Error('fixture later save failed') })
    await add('/unsaved-after-completion')
    check(saved().legacyProjectsSynced && !visible('/unsaved-after-completion') && !document.querySelector('.error-banner'), 'A later save failure keeps the completed marker without a temporary row or persistent banner')
    cases.push('First preference read failure preserves ordinary navigation')
    const paths = ['/a', '/b', '/c']
    const [a, b, c] = paths.map(path => 'directory:' + path)
    const initial = registerNavigationProjects(EMPTY_SNAPSHOT, paths, true)
    let save = deferred<NavigationPreferencesSnapshot>()
    await boot(initial, emptyNavigation, () => requestHandlers.set('navigationPreferences.moveProject', () => save.promise))
    const order = () => Array.from(document.querySelectorAll<HTMLElement>('.navigation-projects > [data-project-sort-key]'), row => row.dataset.group).join()
    const moveUp = async (id: string) => {
      const row = document.querySelector<HTMLButtonElement>(`[data-project-sort-key="${id}"] .project-select-row`)!
      row.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowUp', altKey: true }))
      await flush()
    }
    await moveUp(c)
    check(order() === [a, c, b].join(), 'The released folder moves while the save is pending')
    const broadcast = { ...initial, projectOrder: [b, a, c] }
    navigationPreferenceListeners.forEach(listener => listener(broadcast))
    save.reject(new Error('fixture save failed'))
    await flush()
    check(order() === [b, a, c].join() && !document.querySelector('.app-toast'), 'Failure immediately restores the latest confirmed order')
    save = deferred<NavigationPreferencesSnapshot>()
    await moveUp(c)
    const newer = { ...initial, projectOrder: [c, a, b] }
    navigationPreferenceListeners.forEach(listener => listener(newer))
    save.resolve({ ...initial, projectOrder: [b, c, a] })
    await flush()
    check(order() === [c, a, b].join(), 'A late move reply never overwrites a newer broadcast')
    cases.push('Optimistic folder move, immediate rollback and late-reply handling in the production sidebar')
    const longPath = 'C:/' + 'a/'.repeat(4_094) + 'x'
    const longKey = 'directory:' + longPath
    const withLongPath = registerNavigationProjects(EMPTY_SNAPSHOT, ['/a', longPath], true)
    save = deferred<NavigationPreferencesSnapshot>()
    await boot(withLongPath, emptyNavigation, () => requestHandlers.set('navigationPreferences.moveProject', () => save.promise))
    await moveUp(longKey)
    check(order() === [longKey, a].join(), 'A maximum-length folder stays visible during an optimistic move')
    save.resolve({ ...withLongPath, projectOrder: [longKey, a] })
    await flush()
    check(order() === [longKey, a].join(), 'The saved long folder remains in its new position')
    cases.push('Maximum-length project paths remain usable during sidebar reorder')
    return { ok: true, cases }
  },

  captureNavigation: (theme: 'day' | 'night', collapsed: boolean) => captureNavigation(theme, collapsed),
  captureStoppedThread: (theme: 'day' | 'night') => captureStoppedThread(theme),
  prepareNavigationSearch: () => prepareNavigationSearch(),
  checkNavigationSearchPanels: () => checkNavigationSearchPanels(),
  async exhaustNavigationSearchPages() {
    let pages = 0
    requestHandlers.set('navigation.searchMessages', ({ query }) => ({
      schemaVersion: 1, throughGlobalSequence: 0, query, items: [], nextCursor: ++pages < 7 ? String(pages) : null
    }))
    typeNavigationSearch('更早的消息')
    await advance(250)
    for (let frame = 0; frame < 10 && !document.querySelector('.search-status-action'); frame++) await flush()
    const action = document.querySelector('.search-status-action')
    check(pages === 6 && action?.textContent === '继续搜索更早的消息',
      'A short result list offers manual continuation after five automatic pages')
    const style = getComputedStyle(action)
    check(style.fontWeight === '400' && style.color === resolvedThemeColor('--muted'),
      'Continuation uses the quiet text treatment')
  },
  async checkNavigationSearchStatuses() {
    const { items: [target] } = await requestHandlers.get('navigation.search')!({ query: '' }) as NavigationSearchResult
    requestHandlers.set('navigation.search', ({ query }) => ({
      schemaVersion: 1, throughGlobalSequence: 0, query, truncated: false,
      items: Array.from({ length: 20 }, (_, index) => ({
        ...target, thread: { ...target.thread, id: 'scrollable-' + index }
      }))
    }))
    const older = deferred<NavigationMessageSearchPage>()
    const scrollQuery = '可滚动名单'
    const cursors: Array<string | null> = []
    requestHandlers.set('navigation.searchMessages', ({ query, cursor }) => {
      cursors.push(cursor)
      if (cursor === 'older-page') return older.promise
      return {
        schemaVersion: 1, throughGlobalSequence: 0, query,
        nextCursor: cursor ? null : 'older-page',
        items: cursor ? [{
          target, snippet: scrollQuery,
          message: { id: 'older-hit', sequence: 1, authorType: 'user', authorId: 'user', authorName: '', createdAt: '' }
        }] : []
      }
    })
    typeNavigationSearch(scrollQuery)
    await advance(250)
    await flush()
    const list = document.querySelector<HTMLElement>('.command-palette-list')!
    check(list.scrollHeight > list.clientHeight && cursors.length === 1 && !document.querySelector('.search-status-action'),
      'A scrollable list leaves continuation to scrolling')
    list.scrollTop = list.scrollHeight - list.clientHeight - 60
    list.dispatchEvent(new Event('scroll'))
    await flush()
    check(document.querySelector('.search-status [role=status]')?.textContent === '正在搜索更早的消息…',
      'Continuation uses the older-page copy even if the first page had no message hits')
    older.resolve({ schemaVersion: 1, throughGlobalSequence: 0, query: scrollQuery, items: [], nextCursor: 'after-empty-page' })
    await flush()
    await flush()
    check(cursors.join(',') === ',older-page,after-empty-page'
      && document.querySelector('.search-result.has-snippet mark')?.textContent === scrollQuery,
      'A scrollable list continues from an empty page without a second scroll')

    requestHandlers.set('navigation.search', ({ query }) => ({
      schemaVersion: 1, throughGlobalSequence: 0, query, items: [], truncated: false
    }))
    requestHandlers.set('navigation.searchMessages', ({ query }) => ({
      schemaVersion: 1, throughGlobalSequence: 0, query, items: [], nextCursor: null
    }))
    for (const [query, copy] of [
      ['空态查找', '没有匹配的对话或使命。'],
      ['rvcamp_01h47kvsy5fk1shh6w1g60eecf', '没有找到这个会话。']
    ]) {
      typeNavigationSearch(query)
      await advance(250)
      await flush()
      const empty = document.querySelector('.command-palette-empty')
      check(empty?.textContent === copy, 'An exhausted search uses the empty status')
      const style = getComputedStyle(empty)
      check(style.fontSize === '12px' && style.padding === '16px 14px', 'The empty status restores the original spacing')
    }

    requestHandlers.set('navigation.search', () => { throw new Error('Fixture unavailable') })
    typeNavigationSearch('失败查找')
    await advance(250)
    const error = document.querySelector('.search-status.is-error')
    const retry = error?.querySelector('button')
    check(error && retry?.textContent === '重试', 'A failed read offers a retry')
    const style = getComputedStyle(retry)
    check(getComputedStyle(error).padding === '8px 14px' && Number(style.fontWeight) >= 600
      && style.color === resolvedThemeColor('--danger'), 'Retry keeps the bold danger treatment and standard status spacing')
  },
  async layoutNavigationSearch(theme: ThemePreference) {
    const resolvedTheme = theme === 'night' || theme === 'ember' ? 'night' : 'day'
    applyAppearanceSnapshot(document.documentElement, { ...DEFAULT_APPEARANCE, preference: theme, resolvedTheme })
    await flush()
    const palette = document.querySelector('.command-palette')!
    const box = palette.getBoundingClientRect()
    const mark = palette.querySelector('mark')!
    check(document.documentElement.dataset.themeId === theme && box.width === 540
      && box.top === 96 && box.bottom <= innerHeight, 'Search fits the current desktop theme and viewport')
    check(getComputedStyle(mark).backgroundColor !== 'rgba(0, 0, 0, 0)' && mark.textContent === '定位词',
      'Search highlights the continuous text match in the current theme')
    return { width: innerWidth, height: innerHeight }
  },
  async run() {
    const cases: string[] = []
    await reset(null, false)
    pageFrame('location', true)
    noAuthority()
    cases.push('the local language resolves before null initial snapshots show the brand canvas')

    for (const target of [{ kind: 'camp', threadId }, { kind: 'members', agentId: null, tab: 'identity' },
      { kind: 'memory' }, { kind: 'quick_chat' }] as RestorableLocation[]) {
      await reset(target)
      pageFrame(target.kind, true)
      await advance(399)
      pageFrame(target.kind, true)
      await advance(1)
      pageFrame(target.kind, true)
      noAuthority()
      cases.push(`${target.kind}: full-window brand feedback starts immediately and stays visible`)
    }

    await reset()
    const startupFrameBeforeShutdown = document.querySelector('[data-startup-frame="camp"]')
    check(coreListeners.size > 0, 'The root App must subscribe to shutdown before Core is ready')
    coreListeners.forEach(listener => listener({ method: 'runtime.state', params: { status: 'shutting_down' } }))
    publish({ runtimeMode: 'bootstrap_only', fullCoreState: 'shutting_down', startupPhase: null,
      capabilities: { ...supervisor.capabilities, authoritativeWorkspace: false, coreRequests: false } })
    await flush()
    check(startupFrameBeforeShutdown === document.querySelector('[data-startup-frame="camp"]'),
      'Shutdown before authority ready must preserve the existing startup frame')
    check(document.querySelector('.shutdown-scrim.is-pending'),
      'Shutdown must block interaction during the anti-flash window')
    await advance(399)
    check(!document.querySelector('.shutdown-scrim.is-visible, .startup-loading-canvas'),
      'Shutdown must not expose opening feedback during the anti-flash window')
    await advance(1)
    check(document.querySelector('.shutdown-scrim.is-visible'),
      'Shutdown before authority ready must show safe-exit feedback after 400ms')
    check(document.body.textContent?.includes('正在安全退出'),
      'Shutdown before authority ready must use the safe-exit copy')
    check(!document.querySelector('.startup-loading-canvas'),
      'Shutdown feedback must replace route-opening feedback rather than compete with it')
    noAuthority()
    cases.push('pre-ready shutdown preserves its frame and shows only safe-exit feedback')

    await reset()
    publish({ startupPhase: 'migrating_authority' })
    await flush()
    pageFrame('camp', true)
    await advance(399)
    pageFrame('camp', true)
    await advance(1)
    pageFrame('camp', true)
    check(document.querySelector('.startup-loading-canvas .sr-only')?.textContent === '正在打开会话',
      'Migration uses the same accessible brand loading status')
    check(!document.body.textContent?.match(/升级|数据库|migration|staging|schema|复制页数/), 'Internal migration details must not reach the opening UI')
    noAuthority()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }))
    await flush()
    check(!document.querySelector('[role="dialog"]'), 'The pending navigation shortcut must not open an empty Camp palette')
    cases.push('migration keeps the target frame without authority requests')

    await reset({ kind: 'camp', threadId }, false)
    publish({ startupPhase: 'migrating_authority' })
    initialSupervisor.resolve({ ...starting(), runtimeMode: 'full_core', fullCoreState: 'ready',
      capabilities: { ...supervisor.capabilities, authoritativeWorkspace: true, coreRequests: true } })
    await advance(400)
    check(document.querySelector('.startup-loading-canvas .sr-only')?.textContent === '正在打开会话',
      'A stale initial ready snapshot cannot replace a newer starting event')
    noAuthority()
    cases.push('subscribe-first startup ignores a late initial Supervisor snapshot')

    await reset({ kind: 'quick_chat' })
    onboarding.resolve({ schemaVersion: 2, status: 'in_progress', step: 'welcome',
      selectedMemberRole: null, runtimeSelection: null, provisioning: null })
    noAuthority()
    await advance(100)
    publish({ runtimeMode: 'full_core', fullCoreState: 'ready', startupPhase: null,
      authorityState: { kind: 'current', origin: 'initialized' },
      capabilities: { ...supervisor.capabilities, authoritativeWorkspace: true, coreRequests: true } })
    await flush()
    check(document.querySelector('.onboarding-welcome'), 'A real first install proceeds immediately once ready')
    check(!document.querySelector('.startup-loading-canvas, .bootstrap-shell'), 'Ready onboarding replaces the initial loading canvas')
    check(!calls.includes('threads.enter'), 'A fresh first-run flow must not enter an existing Camp')
    cases.push('first-run authority gate stays intact and ready onboarding replaces loading immediately')
    const welcome = document.querySelector('.onboarding-welcome')
    const languages = document.querySelectorAll<HTMLInputElement>('input[name="onboarding-language"]')
    check(languages.length === 3, 'Onboarding exposes system, Simplified Chinese and English in the existing position')
    document.querySelector<HTMLInputElement>('input[name="onboarding-language"][value="en"]')!.click()
    await flush()
    check(document.documentElement.lang === 'en' && document.querySelector('#onboarding-welcome-title')?.textContent === 'Welcome to Rovai',
      'Manual English updates app-owned content and the page language')
    document.querySelector<HTMLInputElement>('input[name="onboarding-language"][value="system"]')!.click()
    await flush()
    check(localLanguage.interfaceLanguagePreference === 'system' && document.querySelector<HTMLInputElement>('input[name="onboarding-language"][value="system"]')!.checked,
      'Switching to system retains the preference even when the effective language stays English')
    check(document.querySelector('.onboarding-welcome') === welcome, 'Changing language preserves the current component tree')
    cases.push('Onboarding language choices update in place and distinguish system from its resolved language')

    await reset()
    await advance(350)
    publish({ runtimeMode: 'full_core', fullCoreState: 'ready', startupPhase: null,
      authorityState: { kind: 'current', origin: 'existing' },
      capabilities: { ...supervisor.capabilities, authoritativeWorkspace: true, coreRequests: true } })
    await flush()
    pageFrame('camp', true)
    await advance(49)
    pageFrame('camp', true)
    await advance(1)
    pageFrame('camp', true)
    onboarding.resolve({ schemaVersion: 2, status: 'completed', origin: 'existing_installation',
      completedAt: '2026-08-30T00:00:00Z', selectedMemberRole: null, memberAgentId: null, quickChatThreadId: null })
    await flush()
    // The production restore path intentionally paints the route before entering
    // the Camp. Allow that additional pair of frames to complete.
    await flush()
    check(calls.includes('threads.enter'), 'The restored Camp begins loading once authority and onboarding are ready')
    check(!calls.includes('navigation.threadViewed') && !calls.includes('desktopSession.commitRestorableLocation'),
      'A candidate route is not a committed/read Camp')
    check(document.querySelector('.startup-loading-canvas[data-startup-route="camp"]'), 'The same brand canvas survives authority handoff')
    check(!document.querySelector('.bootstrap-shell, .onboarding-app-shell'), 'No intermediate recovery shell')
    const currentRail = document.querySelector('.unified-sidebar')
    listeners.forEach(listener => listener(starting()))
    await flush()
    check(currentRail === document.querySelector('.unified-sidebar'), 'A stale Supervisor revision cannot reset the workspace')
    cases.push('ready handoff keeps loading visible until real Camp authority is available')

    await reset()
    publish({ fullCoreState: 'blocked', capabilities: { ...supervisor.capabilities, fullCoreRetry: true },
      lastError: { code: 'authority_contract_changed', message: 'migration schema /private/fixture.sqlite', retryable: false, details: {} },
      authorityState: { kind: 'owned_by_active_core', dataDir: '/isolated/fixture', owner: { pid: 42 } } })
    await flush()
    check(document.querySelector('.bootstrap-shell'), 'An actual admission blocker still exposes recovery controls immediately')
    check(document.body.textContent?.includes('导出诊断'), 'Blocked startup retains diagnostics')
    check(document.body.textContent?.includes('暂时无法打开会话') && document.body.textContent?.includes('重新打开'), 'Recovery actions use product copy')
    check(!document.body.textContent?.match(/migration|schema|sqlite|private|Core/), 'Structured reasons remain in diagnostics only')
    noAuthority()
    cases.push('confirmed blocker remains recoverable without mounting authority')

    await reset(null)
    localSession.reject(new Error('Local session read failed'))
    await flush()
    pageFrame('location', false)
    recoveryFrame('location')
    check(document.querySelector('[role="alertdialog"]')?.textContent?.includes('暂时无法打开会话'),
      'Local session failure must replace loading with recovery immediately')
    check(!document.body.textContent?.includes('Local session read failed'), 'Local technical failure stays out of visible copy')
    noAuthority()
    cases.push('local preference read errors stay local and replace loading with recovery immediately')

    await reset({ kind: 'members', agentId: null, tab: 'runtime' })
    const health: HealthStatus = {
      core: { ok: true, version: 'fixture', dataDir: '/isolated/fixture' },
      database: { ok: true, path: '/isolated/fixture/rovai.sqlite' },
      git: { installed: true, version: 'fixture' },
      hostPlatform: 'macos-arm64', runtimeCatalog: [], runtimePlatformAdmission: [], runtimeAvailability: [],
      searchEnvironment: { generation: 1, createdAt: '2026-08-31T00:00:00Z', pathEntryCount: 0,
        shell: { status: 'unavailable', interactive: false, shellName: null, entryCount: 0, elapsedMillis: 0 } }
    }
    responses.set('runtime.status.get', health)
    responses.set('members.list', [])
    responses.set('runtime.installations.list', [])
    onboarding.resolve({ schemaVersion: 2, status: 'completed', origin: 'existing_installation',
      completedAt: '2026-08-31T00:00:00Z', selectedMemberRole: null, memberAgentId: null, quickChatThreadId: null })
    publish({ runtimeMode: 'full_core', fullCoreState: 'ready', startupPhase: null,
      authorityState: { kind: 'current', origin: 'existing' },
      capabilities: { ...supervisor.capabilities, authoritativeWorkspace: true, coreRequests: true } })
    await flush()
    await flush()
    await advance(0)
    check(coreListeners.size > 0, 'The production App must subscribe to Core events')
    for (const events of [
      ['runtime.availability.updated'],
      ['runtime.discovery.updated'],
      ['runtime.discovery.completed'],
      ['runtime.discovery.updated', 'runtime.availability.updated'],
      ['runtime.availability.updated', 'runtime.discovery.completed'],
      ['runtime.availability.updated']
    ] as const) {
      calls.length = 0
      for (const method of events) {
        coreListeners.forEach(listener => listener({ method, params: { runtimeKind: 'copilot-cli' } }))
      }
      await flush()
      check(calls.filter(call => call === 'runtime.status.get').length === 1, `${events}: refresh Runtime status once`)
      check(calls.filter(call => call === 'runtime.installations.list').length === 1, `${events}: refresh installations once`)
      check(!calls.includes('members.list'), `${events}: Runtime status events must not reload members`)
    }
    cases.push('Runtime availability refreshes health and installations without reloading members')
    cases.push('Runtime discovery coalesces same-tick events without reloading members')

    await advance(STARTUP_LOADING_EXIT_MS)
    const authoritativeWorkspaceBeforeShutdown = document.querySelector('.authoritative-workspace')
    const appShellBeforeShutdown = document.querySelector('.app-shell')
    check(authoritativeWorkspaceBeforeShutdown && appShellBeforeShutdown,
      'The ready authority surface must be mounted before the shutdown transition')
    coreListeners.forEach(listener => listener({ method: 'runtime.state', params: { status: 'shutting_down' } }))
    publish({ runtimeMode: 'bootstrap_only', fullCoreState: 'shutting_down', startupPhase: null,
      capabilities: { ...supervisor.capabilities, authoritativeWorkspace: false, coreRequests: false } })
    await flush()
    check(authoritativeWorkspaceBeforeShutdown.isConnected
      && authoritativeWorkspaceBeforeShutdown === document.querySelector('.authoritative-workspace')
      && appShellBeforeShutdown === document.querySelector('.app-shell'),
      'Planned shutdown must retain the mounted authoritative workspace')
    check(document.querySelector('.shutdown-scrim.is-pending'),
      'The retained authority surface must be guarded during the anti-flash window')
    check(!document.querySelector('.startup-loading-canvas'),
      'Planned shutdown must not remount the route-opening surface')
    await advance(399)
    check(!document.querySelector('.shutdown-scrim.is-visible'),
      'Safe-exit feedback must remain hidden before 400ms')
    await advance(1)
    check(document.querySelector('.shutdown-scrim.is-visible'),
      'The retained authority surface must show safe-exit feedback after 400ms')
    check(document.body.textContent?.includes('正在安全退出'),
      'The retained authority surface must use the safe-exit copy')
    cases.push('planned shutdown retains the authoritative surface and safe-exit modal')

    await reset({ kind: 'quick_chat' })
    responses.set('runtime.status.get', health)
    responses.set('members.list', [])
    responses.set('runtime.installations.list', [])
    responses.set('navigation.snapshot', { schemaVersion: 3, projects: [], quickChat: { recentThreads: [], totalCount: 0 } })
    const navPreferences: NavigationPreferencesSnapshot = { schemaVersion: 7, pinnedProjectOrder: [], registeredProjects: [], legacyProjectsSynced: false, pins: [], removedProjects: [], projectOrder: [], projectNames: {}, threadReadStates: {} }
    responses.set('navigationPreferences.get', navPreferences)
    responses.set('memory.hearthReviewItems.list', [])
    responses.set('preferences.memory.get', { enabled: true, headsUpAfterGlobalSequence: 0, observedThroughChangeSequence: 0 })
    responses.set('memory.list', { capacities: [], memories: ['M', 'N'].map(id => ({
      id, scope: 'hearth', kind: 'preference', creationOrigin: 'user', companionAgentId: null,
      relationshipAgentIds: [], direction: null, directedActorAgentId: null, lifecycle: 'active',
      currentRevisionId: 'revision-' + id, currentBody: '导航记忆 ' + id, currentBodyUtf8Bytes: 16,
      currentRetrievalKeys: [id], reviewAfter: null, reviewDue: false, outgoingSuccessorIds: [], incomingPredecessorIds: [],
      version: 1, createdAt: '2026-09-13T00:00:00Z', updatedAt: '2026-09-13T00:00:00Z', retiredAt: null, forgottenAt: null, revisions: []
    })) })
    onboarding.resolve({ schemaVersion: 2, status: 'completed', origin: 'existing_installation',
      completedAt: '2026-08-31T00:00:00Z', selectedMemberRole: null, memberAgentId: null, quickChatThreadId: null })
    publish({ runtimeMode: 'full_core', fullCoreState: 'ready', startupPhase: null,
      authorityState: { kind: 'current', origin: 'existing' },
      capabilities: { ...supervisor.capabilities, authoritativeWorkspace: true, coreRequests: true } })
    await flush(); await advance(0); await flush()
    await advance(STARTUP_LOADING_EXIT_MS)
    check(!document.querySelector('.startup-loading-canvas'), 'The ready workspace releases its startup canvas after the exit transition')
    const clickNavigation = async (name: string, selector = 'button') => {
      const button = [...document.querySelectorAll<HTMLButtonElement>(selector)].find(item => item.textContent?.trim() === name || item.getAttribute('aria-label') === name)
      check(button && !button.disabled, 'Missing available navigation button: ' + name)
      button.click(); await flush(); await flush()
    }
    const back = async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: '[', metaKey: true, bubbles: true, cancelable: true })); await flush(); await flush() }
    const forward = async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: ']', metaKey: true, bubbles: true, cancelable: true })); await flush(); await flush() }
    const shortcut = async (key: string) => { window.dispatchEvent(new KeyboardEvent('keydown', { key, metaKey: true, bubbles: true, cancelable: true })); await flush(); await flush() }
    const openMemory = async () => {
      await clickNavigation('设置', '.unified-sidebar button')
      await clickNavigation('记忆', '.settings-sidebar-menu button')
    }
    const jumpToThread = async (name: string) => {
      await shortcut('k')
      const button = [...document.querySelectorAll<HTMLButtonElement>('.command-palette-item')].find(item => item.querySelector('.truncate')?.textContent === name)
      check(button && !button.disabled, 'Missing conversation jump result: ' + name)
      button.click(); await flush(); await flush()
    }
    check(document.querySelector<HTMLButtonElement>('[aria-label="后退"]')?.disabled, 'Restored home begins a new one-entry history')
    await clickNavigation('设置', '.unified-sidebar button')
    check(document.querySelector('.settings-panel-general'), 'Settings open directly to their default section')
    check(!document.querySelector('.navigation-collapse-button, .navigation-resize-handle'), 'Mac settings remove layout and history controls')
    await clickNavigation('外观', '.settings-sidebar-menu button')
    check(document.querySelector('.settings-panel-appearance'), 'Independent settings categories navigate')
    await back(); check(document.querySelector('.settings-panel-general'), 'Back restores the previous settings category')
    await back(); check(document.querySelector('.compose-content'), 'No phantom Settings landing entry')
    await forward(); check(document.querySelector('.settings-panel-general'), 'Forward restores settings')
    await clickNavigation('返回 App', '.settings-sidebar-back')
    check(document.querySelector('.compose-content'), 'Return App restores the page preceding settings')
    await openMemory()
    check(document.querySelector('.memory-catalog-item.selected')?.textContent?.includes('导航记忆 M'), 'Memory uses the real initial list selection')
    const memoryRows = [...document.querySelectorAll<HTMLButtonElement>('.memory-catalog-item')]
    check(memoryRows.length === 2, 'The fixture must have two distinct memory targets')
    memoryRows[1].click(); await flush(); await flush()
    check(document.querySelector('.memory-catalog-item.selected')?.textContent?.includes('导航记忆 N'), 'Selecting a resource navigates to it')
    await back()
    check(document.querySelector('.memory-catalog-item.selected')?.textContent?.includes('导航记忆 M'), 'Back restores the previous memory detail')
    await back(); check(document.querySelector('.settings-panel-general'), 'Automatic first memory selection replaces rather than pushes')
    await back(); check(document.querySelector('.compose-content'), 'Memory entry retains the real Settings step')
    await forward(); check(document.querySelector('.settings-panel-general'), 'Forward restores the Settings entry')
    await forward(); check(document.querySelector('.memory-catalog-item.selected')?.textContent?.includes('导航记忆 M'), 'Forward restores memory ID after remount')
    await clickNavigation('通用', '.settings-sidebar-menu button')
    await back()
    await back(); check(document.querySelector('.settings-panel-general'), 'Back traverses the Settings entry before the main workspace')
    await back(); check(document.querySelector('.compose-content'), 'Main-page layout controls remain outside Settings and Memory')
    await clickNavigation('收起导航侧栏')
    check(document.querySelectorAll('.navigation-history-button').length === 0, 'Folded main pages show only the expand button')
    await forward()
    check(document.querySelector('[aria-label="展开导航侧栏"]'), 'Entering settings preserves collapsed layout')
    await clickNavigation('展开导航侧栏')
    check(!document.querySelector('.navigation-collapse-button, .navigation-resize-handle'), 'Expanded Mac settings have no collapse or resize entry')
    cases.push('Desktop navigation shares settings and memory history, restores details, and respects Mac folded controls')

    const stamp = '2026-09-13T00:00:00Z'
    const coverage = { loadedCount: 0, totalCount: 0, omittedCount: 0, complete: true }
    const campProjection = (id: string) => ({
      schemaVersion: 9, tasksEnabled: false, throughGlobalSequence: 0,
      thread: { id, title: '导航会话 ' + id, activationState: 'active', projectBindingKind: 'quick_chat',
        projectPath: '/fixture/quick-chat', defaultLeadAgentId: null, membershipGeneration: 1, version: 1, createdAt: stamp, updatedAt: stamp },
      members: [], membershipReconciliations: [], tasks: [], messages: [], messageDeliveries: [], turns: [],
      agentRuns: [], executionEvidence: [], approvals: [], agentRunFileChanges: [],
      coverage: { tasks: coverage, messages: { ...coverage, hasEarlier: false, oldestLoadedSequence: null, newestLoadedSequence: null },
        messageDeliveries: coverage, turns: coverage, agentRuns: coverage, approvals: coverage }
    })
    responses.set('navigation.snapshot', { schemaVersion: 3, throughGlobalSequence: 0, projects: [], quickChat: {
      totalCount: 4, recentThreads: ['A', 'B', 'C', 'D'].map(id => ({ id, title: '导航会话 ' + id, activationState: 'active',
        projectBindingKind: 'quick_chat', projectPath: '/fixture/quick-chat', defaultLead: null, marker: 'none',
        lastActivityAt: stamp, lastActivityGlobalSequence: 0, latestCompletionGlobalSequence: 0, version: 1 }))
    } })
    requestHandlers.set('navigation.search', ({ query }) => ({ schemaVersion: 1, query, throughGlobalSequence: 0,
      items: (responses.get('navigation.snapshot') as NavigationSnapshot).quickChat.recentThreads.map(thread => ({
        kind: 'thread', mission: null, match: null, thread, lastActivityAt: thread.lastActivityAt
      })), truncated: false }))
    requestHandlers.set('navigation.threads', ({ threadIds }) => ({ throughGlobalSequence: 0, groupKeys: ['quick-chat'],
      threads: (responses.get('navigation.snapshot') as NavigationSnapshot).quickChat.recentThreads.filter(camp => threadIds.includes(camp.id)) }))
    responses.set('navigation.threadViewed', { changed: false, navigation: { throughGlobalSequence: 0, groupKeys: ['quick-chat'], threads: [] } })
    responses.set('skills.list', [])
    responses.set('skills.deliveryGroups.list', [])
    responses.set('skills.candidates', { skills: [], errors: [] })
    responses.set('threads.exists', true)
    responses.set('threads.pendingDraft.setPresence', { changed: false })
    requestHandlers.set('thread.composerDraft.get', ({ threadId }) => ({ threadId, body: '', content: { version: 2, segments: [] },
      revision: 1, attachments: [], replyIntent: null, continuationIntent: null, updatedAt: stamp, expiresAt: null }))
    requestHandlers.set('thread.pendingInputs.get', ({ threadId }) => ({ threadId, executionActive: false, editSession: null, items: [] }))
    let campRequest = (id: string): unknown => campProjection(id)
    requestHandlers.set('threads.enter', ({ command }) => campRequest(command.threadId))
    requestHandlers.set('threads.open', ({ threadId }) => campRequest(threadId))
    for (const listener of coreListeners) listener({ method: 'navigation.invalidated', params: {} } as CoreEvent)
    await advance(500); await flush()
    await clickNavigation('返回 App', '.settings-sidebar-back')
    await clickNavigation('导航会话 A', '.camp-nav-open')
    check(document.querySelector('.camp-topbar h1')?.textContent === '导航会话 A', 'Camp A is a real authoritative navigation destination')
    const markUnread = async (id: string) => {
      const next = { ...(responses.get('navigationPreferences.get') as NavigationPreferencesSnapshot),
        threadReadStates: { [id]: { manualUnread: true, readThroughGlobalSequence: 0 } } }
      responses.set('navigationPreferences.get', next)
      navigationPreferenceListeners.forEach(listener => listener(next))
      await flush(); await flush()
    }
    const manualUnread = (id: string) => (responses.get('navigationPreferences.get') as NavigationPreferencesSnapshot).threadReadStates[id]?.manualUnread
    await markUnread('A')
    window.dispatchEvent(new Event('focus'))
    for (const listener of coreListeners) listener({ method: 'navigation.invalidated', params: {} } as CoreEvent)
    await advance(500); await flush()
    check(manualUnread('A') && document.querySelector('[data-thread-id="A"] .camp-unread-dot'),
      'Manual unread on the active Thread survives focus and navigation refresh')
    await clickNavigation('导航会话 A', '.camp-nav-open')
    check(manualUnread('A') === false, 'Explicit successful reopening clears the manual reminder')

    let stoppedRun = { ...runTemplate, id: 'manual-stop-run', threadTurnId: null,
      invocationKind: 'batch' as const, executionEvidenceCount: 0, executionEvidenceChangeSequence: 0 }
    let stopReadUnavailable = false
    campRequest = id => {
      if (id === 'A' && stopReadUnavailable) throw new Error('Fixture stop read unavailable')
      return id === 'A' ? { ...campProjection(id), members: runFixture.members, agentRuns: [stoppedRun] } : campProjection(id)
    }
    const reopenRunningThread = async () => {
      stoppedRun = { ...stoppedRun, status: 'running', cancelRequestedAt: null, cancelReasonCode: null, endedAt: null }
      await clickNavigation('导航会话 B', '.camp-nav-open')
      await clickNavigation('导航会话 A', '.camp-nav-open')
      await clickNavigation('会话', '.camp-conversation-view-controls button')
      check(document.querySelector('.run-presence-stop'), 'The real Thread must offer its Run stop action')
      check(!manualUnread('A'), 'A reopened Thread starts without a manual reminder')
    }
    const stopRun = async () => {
      const stop = document.querySelector<HTMLButtonElement>('.run-presence-stop')!
      stop.scrollIntoView({ block: 'center' })
      await flush()
      stop.click()
      await advance(0); await flush()
      const confirm = document.querySelector<HTMLButtonElement>('.run-presence-stop-confirmation .danger-button')
      check(confirm && !confirm.disabled, 'Stop confirmation must be available: ' + JSON.stringify({
        label: stop.getAttribute('aria-label'), disabled: stop.disabled, rect: stop.getBoundingClientRect().toJSON(),
        popover: document.querySelector('.run-presence-stop-confirmation')?.textContent
      }))
      confirm.click(); await flush(); await flush()
    }
    const cancelResult = () => ({ status: 'applied', code: 'agent_run.cancelled', payload: {
      agentRunId: stoppedRun.id, status: 'cancelled' } })
    const settleStop = () => { stoppedRun = { ...stoppedRun, status: 'cancelled',
      cancelRequestedAt: stamp, cancelReasonCode: 'user_requested_agent_run_stop', endedAt: stamp } }
    const stopReply = deferred<unknown>()
    requestHandlers.set('agentRuns.cancel', () => stopReply.promise)
    await reopenRunningThread()
    await stopRun()
    check(!manualUnread('A'), 'A pending stop must not create a reminder')
    await clickNavigation('导航会话 B', '.camp-nav-open')
    settleStop(); stopReply.resolve(cancelResult()); await flush(); await flush()
    check(!manualUnread('A') && !document.querySelector('[data-thread-id="A"] .camp-unread-dot') && !manualUnread('B'),
      'A successful stop must not mark either Thread unread after navigation')
    await clickNavigation('导航会话 A', '.camp-nav-open')
    check(!manualUnread('A'), 'Reopening a stopped Thread preserves its normal read state')

    await reopenRunningThread()
    requestHandlers.set('agentRuns.cancel', () => { settleStop(); return cancelResult() })
    await stopRun()
    window.dispatchEvent(new Event('focus'))
    for (const listener of coreListeners) listener({ method: 'navigation.invalidated', params: {} } as CoreEvent)
    await advance(500); await flush()
    check(!manualUnread('A') && !document.querySelector('[data-thread-id="A"] .camp-unread-dot'),
      'A successful stop must not create a blue dot while the current Thread is focused and refreshed')

    for (const result of [
      { status: 'rejected', code: 'command.version_conflict', payload: {} },
      { status: 'applied', code: 'agent_run.already_terminal', payload: { agentRunId: stoppedRun.id, status: 'succeeded' } }
    ]) {
      await reopenRunningThread()
      requestHandlers.set('agentRuns.cancel', () => result)
      await stopRun()
      check(!manualUnread('A'), 'Rejected stops and already-terminal results must not create reminders')
    }

    await reopenRunningThread()
    requestHandlers.set('agentRuns.cancel', () => {
      settleStop(); stopReadUnavailable = true
      throw new Error('Fixture lost stop receipt')
    })
    await stopRun()
    check(!manualUnread('A'), 'An unknown stop outcome must not create a reminder before reconciliation')
    const reminderWrites = calls.filter(call => call === 'navigationPreferences.setThreadReadState').length
    stopReadUnavailable = false
    for (const listener of coreListeners) listener({ method: 'agent_run.terminal', params: { threadId: 'A' } } as CoreEvent)
    await flush(); await flush()
    check(!manualUnread('A') && !document.querySelector('[data-thread-id="A"] .camp-unread-dot'),
      'A later authoritative cancelled Run must not create a lost-receipt reminder')
    for (const listener of coreListeners) listener({ method: 'agent_run.terminal', params: { threadId: 'A' } } as CoreEvent)
    await flush(); await flush()
    check(calls.filter(call => call === 'navigationPreferences.setThreadReadState').length === reminderWrites,
      'Terminal refreshes must not save a stop reminder')
    requestHandlers.delete('agentRuns.cancel')
    campRequest = id => campProjection(id)
    await clickNavigation('导航会话 A', '.camp-nav-open')
    cases.push('User stops do not create a Thread unread reminder, including lost receipts and navigation races')
    await markUnread('A')
    cases.push('Manual unread survives automatic observation and clears only after an explicit successful open')
    const switchCallStart = calls.length
    await clickNavigation('导航会话 B', '.camp-nav-open')
    await flush(); await flush()
    const switchCalls = calls.slice(switchCallStart)
    check(!switchCalls.some(method => ['navigation.snapshot', 'navigation.groupThreads', 'missions.list', 'skills.candidates', 'navigation.threadViewed'].includes(method)),
      'An ordinary read Camp switch must not read the sidebar, Missions or Skill directories, or acknowledge again')
    check(switchCalls.includes('navigation.threads'), 'Camp switching validates only the target navigation row')
    const navigationFindRequests: { threadId: string; query: string; anchorMessageId: string }[] = []
    const threads = (responses.get('navigation.snapshot') as NavigationSnapshot).quickChat.recentThreads
    const currentThread = threads.find(thread => thread.id === 'B')!
    const nameThread = threads.find(thread => thread.id === 'A')!
    const searchNames = ({ query }: { query: string }) => ({
      query, schemaVersion: 1, throughGlobalSequence: 0, truncated: false,
      items: [{ kind: 'thread', thread: nameThread, mission: null, match: null, lastActivityAt: stamp }]
    })
    const searchMessages = (query: string, messageId = 'edited-hit'): NavigationMessageSearchPage => ({
      query, schemaVersion: 1, throughGlobalSequence: 0, nextCursor: null,
      items: [{
        target: { kind: 'thread', thread: currentThread, mission: null, match: null, lastActivityAt: stamp },
        message: { id: messageId, sequence: 1, authorId: 'user', authorType: 'user', authorName: '', createdAt: stamp },
        snippet: '定位词'
      }]
    })
    const bodyPage = deferred<NavigationMessageSearchPage>()
    requestHandlers.set('navigation.search', searchNames)
    requestHandlers.set('navigation.searchMessages', () => bodyPage.promise)
    requestHandlers.set('thread.messages.find', input => {
      navigationFindRequests.push(input)
      return { threadId: input.threadId, query: input.query, schemaVersion: 1, throughGlobalSequence: 0,
        totalMatchCount: 0, selectedMatchIndex: null, match: null }
    })
    await shortcut('k')
    typeNavigationSearch('定位词')
    await advance(250); await flush(); await flush()
    const firstSearchRow = document.querySelector('.command-palette [role="option"]')
    check(firstSearchRow?.textContent?.includes('导航会话 A') && !document.querySelector('.search-result.has-snippet'),
      'The name result is available while its body search is still pending')
    bodyPage.resolve(searchMessages('定位词'))
    await flush()
    check(document.querySelector('.search-result.has-snippet')?.textContent?.includes('导航会话 B'),
      'Navigation search shows the body hit for the current Thread')
    check(firstSearchRow === document.querySelector('.command-palette [role="option"]'),
      'Appended message hits preserve the first visible and selected row')
    document.querySelector<HTMLButtonElement>('.search-result.has-snippet')!.click()
    await flush(); await advance(50); await flush()
    check(navigationFindRequests.length === 1 && navigationFindRequests[0].threadId === 'B'
      && navigationFindRequests[0].query === '定位词' && navigationFindRequests[0].anchorMessageId === 'edited-hit',
      'Opening a body hit in the current Thread consumes its search intent exactly once')
    check(document.querySelector<HTMLInputElement>('.conversation-find-surface input')?.value === '定位词'
      && document.body.textContent?.includes('原消息已修改或撤回'), 'A missing hit keeps the Find box open and reports the changed anchor')
    cases.push('Navigation search applies a one-shot body hit anchor to an already active Thread')
    document.querySelector<HTMLButtonElement>('.conversation-find-surface button.close')?.click()
    await flush()
    requestHandlers.delete('navigation.searchMessages')
    requestHandlers.delete('thread.messages.find')
    requestHandlers.set('navigation.search', ({ query }) => ({ schemaVersion: 1, query, throughGlobalSequence: 0,
      items: (responses.get('navigation.snapshot') as NavigationSnapshot).quickChat.recentThreads.map(thread => ({
        kind: 'thread', mission: null, match: null, thread, lastActivityAt: thread.lastActivityAt
      })), truncated: false }))
    cases.push('Ordinary Camp switching reads only the target row without unrelated queries')
    const skillReadStart = calls.filter(method => method === 'skills.candidates').length
    const editor = document.querySelector<HTMLElement>('.structured-mention-editor')!
    editor.focus()
    document.execCommand('insertText', false, '/')
    await flush(); await flush()
    check(calls.filter(method => method === 'skills.candidates').length === skillReadStart + 1,
      'Opening the Skill picker loads its catalog once')
    document.execCommand('selectAll')
    document.execCommand('delete')
    await flush()
    cases.push('The Skill picker loads its catalog on demand')
    check(document.querySelector('.camp-topbar h1')?.textContent === '导航会话 B', 'Camp switches share the same history')
    {
      const previous = responses.get('navigationPreferences.get') as NavigationPreferencesSnapshot
      const folders = registerNavigationProjects(previous, ['/alpha', '/beta'])
      const publishPreferences = (next: NavigationPreferencesSnapshot) => {
        responses.set('navigationPreferences.get', next)
        navigationPreferenceListeners.forEach(listener => listener(next))
      }
      publishPreferences(folders)
      const opening = deferred<unknown>()
      campRequest = id => id === 'A' ? opening.promise : campProjection(id)
      await back()
      const reordered = { ...structuredClone(folders), projectOrder: [...folders.projectOrder!].reverse() }
      publishPreferences(reordered)
      await flush()
      check(manualUnread('A'), 'A pending open retains the reminder when another window moves a folder')
      publishPreferences({ ...reordered, threadReadStates: { ...reordered.threadReadStates, B: { manualUnread: true, readThroughGlobalSequence: 0 } } })
      opening.resolve(campProjection('A'))
      await flush(); await flush()
      check(document.querySelector('.camp-topbar h1')?.textContent === '导航会话 A', 'Back restores the Camp ID and title')
      check(manualUnread('A') === false && !document.querySelector('[data-thread-id="A"] .camp-unread-dot') && manualUnread('B'),
        'Opening A clears A and preserves a reminder set on B while A was loading')
      await clickNavigation('导航会话 B', '.camp-nav-open')
      await markUnread('A')
      const reopening = deferred<unknown>()
      campRequest = id => id === 'A' ? reopening.promise : campProjection(id)
      await back()
      const pending = responses.get('navigationPreferences.get') as NavigationPreferencesSnapshot
      publishPreferences({ ...pending, threadReadStates: { ...pending.threadReadStates, A: { ...pending.threadReadStates.A, manualUnread: false } } })
      publishPreferences(pending)
      reopening.resolve(campProjection('A'))
      await flush(); await flush()
      check(manualUnread('A') && document.querySelector('[data-thread-id="A"] .camp-unread-dot'),
        'A newer reminder on A survives an older open of A, including when its value changes back')
      await clickNavigation('导航会话 A', '.camp-nav-open')
      publishPreferences({ ...previous, threadReadStates: (responses.get('navigationPreferences.get') as NavigationPreferencesSnapshot).threadReadStates })
    }
    cases.push('Reordering folders in another window lets an in-flight Thread open clear its manual unread reminder')
    const delayedCamp = deferred<unknown>()
    campRequest = id => id === 'C' ? delayedCamp.promise : campProjection(id)
    await clickNavigation('导航会话 C', '.camp-nav-open')
    check(document.querySelector('.structured-mention-editor')?.getAttribute('contenteditable') === 'false', 'A pending departure locks the existing composer')
    await clickNavigation('导航会话 A', '.camp-nav-open')
    check(document.querySelector('.structured-mention-editor')?.getAttribute('contenteditable') === 'true', 'Cancelling a slow departure releases the composer without waiting for its old request')
    delayedCamp.resolve(campProjection('C')); await flush(); await flush()
    check(document.querySelector('.camp-topbar h1')?.textContent === '导航会话 A', 'A late read cannot override a renewed selection of the displayed Camp')
    await forward(); check(document.querySelector('.camp-topbar h1')?.textContent === '导航会话 B', 'Cancelling a pending push preserves the forward branch')
    campRequest = id => { if (id === 'C') throw new Error('Fixture Camp unavailable'); return campProjection(id) }
    await markUnread('C')
    await clickNavigation('导航会话 C', '.camp-nav-open')
    check(document.querySelector('.camp-topbar h1')?.textContent === '导航会话 B', 'A failed Camp read keeps the displayed page')
    check(manualUnread('C'), 'A failed explicit open must preserve the manual unread reminder')
    await back(); check(document.querySelector('.camp-topbar h1')?.textContent === '导航会话 A', 'Failed reads do not consume a history entry')
    campRequest = id => { if (id === 'B') throw new Error('Fixture Camp removed'); return campProjection(id) }
    requestHandlers.set('threads.exists', ({ threadId }) => threadId !== 'B')
    await forward(); check(document.querySelector('.compose-content'), 'A deleted historical Camp resolves to the valid home page')
    await back(); check(document.querySelector('.camp-topbar h1')?.textContent === '导航会话 A', 'Deleted-resource fallback replaces the current entry')
    const pendingDiscard = deferred<unknown>()
    requestHandlers.set('threads.discardPending', () => pendingDiscard.promise)
    campRequest = id => {
      const projection = campProjection(id)
      return id === 'D' ? { ...projection, thread: { ...projection.thread, activationState: 'pending' } } : projection
    }
    await clickNavigation('导航会话 D', '.camp-nav-open')
    await flush(); await flush()
    await clickNavigation('导航会话 A', '.camp-nav-open')
    await flush(); await flush()
    check(calls.includes('threads.discardPending'), 'Leaving the loaded empty Camp must initiate cleanup before the race is tested')
    await back(); check(document.querySelector('.camp-topbar h1')?.textContent === '导航会话 D', 'A blank pending Camp can be revisited before its leave cleanup finishes')
    pendingDiscard.resolve({ status: 'applied', code: 'thread.pending_discarded', payload: {} }); await flush(); await flush()
    check(document.querySelector('.compose-content'), 'Late cleanup of the revisited empty Camp replaces it with a valid page')
    await forward(); check(document.querySelector('.camp-topbar h1')?.textContent === '导航会话 A', 'Empty Camp cleanup preserves the forward branch')
    cases.push('Desktop Camp navigation preserves the forward branch, ignores stale reads and retains the page on failure')
    campRequest = id => campProjection(id)
    requestHandlers.delete('threads.exists')
    await clickNavigation('导航会话 B', '.camp-nav-open')
    await markUnread('B')
    await clickNavigation('导航会话 A', '.camp-nav-open')
    campRequest = id => { if (id === 'B') throw new Error('Fixture full projection unavailable'); return campProjection(id) }
    await clickNavigation('导航会话 B', '.camp-nav-open')
    check(manualUnread('B'), 'A cached preview after projection failure must retain manual unread')
    campRequest = id => campProjection(id)
    await clickNavigation('导航会话 A', '.camp-nav-open')
    cases.push('Failed opens with and without cached projections retain manual unread')
    const navigationResponses = new Map(responses)
    const navigationHandlers = new Map(requestHandlers)
    captureNavigation = async (theme, collapsed, setup) => {
      appearanceTheme = theme
      window.localStorage.removeItem('rovai.navigation-layout.v1')
      await reset({ kind: 'quick_chat' })
      for (const [method, response] of navigationResponses) responses.set(method, response)
      for (const [method, handler] of navigationHandlers) requestHandlers.set(method, handler)
      campRequest = id => campProjection(id)
      setup?.()
      onboarding.resolve({ schemaVersion: 2, status: 'completed', origin: 'existing_installation', completedAt: stamp,
        selectedMemberRole: null, memberAgentId: null, quickChatThreadId: null })
      publish({ runtimeMode: 'full_core', fullCoreState: 'ready', startupPhase: null, authorityState: { kind: 'current', origin: 'existing' },
        capabilities: { ...supervisor.capabilities, authoritativeWorkspace: true, coreRequests: true } })
      await flush(); await advance(0); await flush(); await advance(0); await flush()
      await advance(STARTUP_LOADING_EXIT_MS)
      await clickNavigation('导航会话 A', '.camp-nav-open')
      await clickNavigation('导航会话 B', '.camp-nav-open')
      if (collapsed) await clickNavigation('收起导航侧栏')
      document.documentElement.dataset.theme = theme
      await flush()
      const center = (selector: string) => {
        const rect = document.querySelector(selector)!.getBoundingClientRect()
        return rect.y + rect.height / 2
      }
      check(document.querySelectorAll('.camp-detail-entry').length === 2
        && !document.querySelector('.camp-detail-entry[data-detail="tasks"]'),
      'The real Camp header keeps its two actions while Tasks are disabled')
      return { control: center('.navigation-collapse-button'), title: center('.camp-topbar h1'), actions: center('.camp-detail-entry') }
    }

    captureStoppedThread = async theme => {
      await captureNavigation(theme, false)
      campRequest = id => id === 'A'
        ? { ...campProjection(id), members: runFixture.members, agentRuns: [stoppedRun] }
        : campProjection(id)
      requestHandlers.set('agentRuns.cancel', () => { settleStop(); return cancelResult() })
      await reopenRunningThread()
      await stopRun()
      const dot = document.querySelector<HTMLElement>('[data-thread-id="A"] .camp-unread-dot')
      check(!dot, 'The stopped Thread must not acquire an unread dot in ' + theme)
      await flush()
    }

    prepareNavigationSearch = async () => {
      await captureNavigation('day', false, () => {
        requestHandlers.set('navigation.search', searchNames)
        requestHandlers.set('navigation.searchMessages', ({ query }) => searchMessages(query))
      })
      await shortcut('k')
      typeNavigationSearch('定位词')
      await advance(250); await flush()
      check(document.querySelector('.search-result.has-snippet'), 'Search shows a message snippet for theme checks')
    }

    checkNavigationSearchPanels = async () => {
      const query = '定位词'
      const hit = fixtureMessage(1, query + '\n\n[fixture.txt](docs/fixture.txt)', 'agent')
      const reply = { ...fixtureMessage(2, '回复内容', 'user'), replyToThreadMessageId: hit.id }
      const file: ResolvedFilePreview = {
        handleId: 'search-preview', reopenToken: 'search-preview', previewKey: 'search-preview',
        displayPath: 'docs/fixture.txt', fileName: 'fixture.txt', pathPresentation: 'project_relative',
        size: 7, mime: 'text/plain', extension: '.txt', kind: 'text', hasExternalUpdate: false,
        contentGeneration: 'search-preview', contentVersion: { size: 7, mtimeMs: 1 }, capabilities: ['read']
      }
      await captureNavigation('day', false, () => {
        campRequest = id => {
          const projection = campProjection(id)
          return id === currentThread.id ? { ...projection, messages: [hit, reply],
            coverage: { ...projection.coverage, messages: { loadedCount: 2, totalCount: 2, omittedCount: 0,
              complete: true, hasEarlier: false, oldestLoadedSequence: 1, newestLoadedSequence: 2 } } } : projection
        }
        responses.set('filePreview.bindThread', undefined)
        responses.set('filePreview.updateRetention', undefined)
        responses.set('filePreview.release', undefined)
        responses.set('filePreview.open', { ok: true, value: { kind: 'file_preview', file } })
        responses.set('filePreview.readText', { ok: true, value: { text: 'fixture',
          contentGeneration: file.contentGeneration, contentVersion: file.contentVersion } })
        requestHandlers.set('navigation.search', searchNames)
        requestHandlers.set('navigation.searchMessages', ({ query }) => searchMessages(query, hit.id))
        requestHandlers.set('thread.messages.find', ({ threadId, query }) => ({
          threadId, query, schemaVersion: 1, throughGlobalSequence: 0, totalMatchCount: 1, selectedMatchIndex: 0,
          match: { messageId: hit.id, messageSequence: hit.sequence, occurrenceIndex: 0, startOffset: 0, endOffset: [...query].length }
        }))
        requestHandlers.set('thread.messages.replies', ({ threadId, messageId }) => ({
          threadId, messageId, schemaVersion: 1, throughGlobalSequence: 0, rootMessageId: hit.id,
          sourceAvailable: true, replyCount: 1, hasEarlier: false, hasLater: false, messages: [hit, reply], runAnchorMessageIds: []
        }))
      })
      const click = async (selector: string) => {
        const control = document.querySelector<HTMLElement>(selector)
        check(control?.getClientRects().length, 'Missing visible control: ' + selector)
        control.click()
        await flush()
      }
      const revealHit = async (panel: string) => {
        await shortcut('k')
        typeNavigationSearch(query)
        await advance(250)
        await click('.search-result.has-snippet')
        const hitVisibleAndFocused = () => {
          const match = document.querySelector(`.timeline-pane [data-message-id="${hit.id}"].conversation-find-current-message`)
          const input = document.querySelector<HTMLInputElement>('.conversation-find-surface input')
          return match?.getClientRects().length && input?.value === query && input === document.activeElement
        }
        for (let frame = 0; frame < 5 && !hitVisibleAndFocused(); frame++) await advance(50)
        check(hitVisibleAndFocused(), 'Navigation search reveals and focuses the loaded hit from ' + panel)
        await click('.conversation-find-surface button.close')
      }
      const timeline = document.querySelector('.timeline-pane')!
      await click('.timeline-pane .markdown-file-reference')
      await click('.file-preview-expand-toggle[aria-pressed=false]')
      check(!timeline.getClientRects().length, 'The expanded file preview covers the conversation')
      await revealHit('an expanded file preview')
      check(document.querySelector('.file-preview-expand-toggle[aria-pressed=false]'),
        'The expanded file preview returns to the split without closing its tab')
      await revealHit('a regular file preview split')
      check(document.querySelector('.file-preview-expand-toggle[aria-pressed=false]'),
        'A regular file preview split stays open after navigation search')
      await click('.timeline-pane .reply-parent-quote')
      check(document.querySelector('.reply-detail-panel'), 'The reply details open from the conversation')
      if (timeline.getClientRects().length) await click('.reply-detail-expand')
      check(!timeline.getClientRects().length, 'The full-width reply details cover the conversation')
      await revealHit('full-width reply details')
      check(!document.querySelector('.reply-detail-panel'), 'Reply details close when they cover the hit')
      await click('.timeline-pane .markdown-file-reference')
      await click('.file-preview-tab-close')
    }

    // Hold the authority response so cached navigation is a behavioral assertion,
    // independent of machine speed or the post-response meaningful-paint log.
    {
      let tasksEnabled = false
      let taskSequence = 0
      const taskSnapshot = () => ({ enabled: tasksEnabled, headsUpAfterSequence: 0,
        observedThroughChangeSequence: taskSequence })
      const cachedProjection = (id: string) => {
        const projection = campProjection(id)
        const body = '缓存正文 ' + id
        return { ...projection, tasksEnabled,
          ...(tasksEnabled ? { tasks: [] } : { tasks: undefined }),
          messages: [{ ...runFixture.messages[0], id: 'cached-' + id, sequence: 1,
            body, content: [{ kind: 'text', text: body }] }],
          coverage: { ...projection.coverage, tasks: tasksEnabled ? coverage : undefined,
            messages: { loadedCount: 1, totalCount: 1, omittedCount: 0, complete: true,
              hasEarlier: false, oldestLoadedSequence: 1, newestLoadedSequence: 1 } } }
      }
      const displayed = (id: string) => document.querySelector('.camp-topbar h1')?.textContent === '导航会话 ' + id
        && document.querySelector('[data-message-id="cached-' + id + '"]')?.textContent?.includes('缓存正文 ' + id)
      const taskEntry = () => document.querySelector<HTMLButtonElement>('.camp-detail-entry[data-detail="tasks"]')
      const publishTasks = async (enabled: boolean) => {
        tasksEnabled = enabled
        ++taskSequence
        responses.set('preferences.tasks.get', taskSnapshot())
        coreListeners.forEach(listener => listener({ method: 'preferences.tasks_changed', params: {} } as CoreEvent))
        await flush(); await flush()
      }
      await captureNavigation('day', false, () => {
        responses.set('preferences.tasks.get', taskSnapshot())
        responses.set('generalPreferences.get', { worldMapEnabled: false })
        campRequest = cachedProjection
      })
      check(displayed('B'), 'The cache scenario starts with real message content in B')
      const currentRow = () => document.querySelector('#global-navigation .camp-nav-row.selected [aria-current="page"]')
        ?.closest<HTMLElement>('[data-thread-id]')?.dataset.threadId
      await clickNavigation('新对话', '#global-navigation button')
      check(document.querySelector('.new-camp-dialog') && currentRow() === 'B', 'The dialog preserves its underlying Thread')
      await clickNavigation('取消', '.new-camp-dialog button')
      check(!document.querySelector('.new-camp-dialog') && currentRow() === 'B', 'Cancelling keeps the same selection')
      await back(); await back()
      check(document.querySelector('.compose-content') && !document.querySelector('#global-navigation .camp-nav-row.selected'),
        'Returning to the Quick Chat home clears the sidebar selection')
      await forward(); await forward()
      for (const enabled of [false, true]) {
        if (enabled) {
          await publishTasks(true)
          check(taskEntry(), 'Enabling Tasks refreshes the current projection')
        }
        for (const id of ['A', 'B', 'A', 'B']) {
          const authority = deferred<ReturnType<typeof cachedProjection>>()
          campRequest = target => target === id ? authority.promise : cachedProjection(target)
          const before = calls.length
          await clickNavigation('导航会话 ' + id, '.camp-nav-open')
          check(displayed(id), 'A revisit must display cached messages before authority returns; tasks=' + enabled)
          check(currentRow() === id, 'The in-window preview must immediately identify the current Thread')
          check(calls.slice(before).filter(method => method === 'threads.enter').length === 1,
            'A cached revisit still verifies authority exactly once')
          check(!calls.slice(before).includes('threads.open'), 'Ordinary switching must not add a capability refresh')
          authority.resolve(cachedProjection(id))
          await flush(); await flush()
          campRequest = cachedProjection
          check(Boolean(taskEntry()) === enabled, 'The verified projection uses the current Task capability')
        }
      }
      const unchangedStart = calls.length
      await publishTasks(true)
      check(!calls.slice(unchangedStart).includes('threads.open'), 'An unchanged capability observation must not refresh the Thread')
      cases.push('Cached Thread revisits show messages before authority returns without redundant reads, with Tasks off and on')

      taskEntry()!.click(); await flush(); await flush()
      check(document.querySelector('.task-panel-scroll'), 'The Task panel is open before disabling the capability')
      const lateEnabled = deferred<ReturnType<typeof cachedProjection>>()
      const oldEnabledProjection = cachedProjection('B')
      let firstRead = true
      campRequest = id => {
        if (id === 'B' && firstRead) { firstRead = false; return lateEnabled.promise }
        return cachedProjection(id)
      }
      coreListeners.forEach(listener => listener({ method: 'agent_run.terminal', params: { threadId: 'B' } } as CoreEvent))
      await flush(); await flush()
      check(!firstRead, 'A projection read is in flight before disabling Tasks')
      await publishTasks(false)
      check(displayed('B') && !taskEntry() && !document.querySelector('.task-panel-scroll'),
        'Disabling Tasks closes its panel and keeps the conversation content')
      lateEnabled.resolve(oldEnabledProjection)
      await flush(); await flush()
      check(!taskEntry(), 'A late enabled projection cannot restore disabled Task UI')
      campRequest = cachedProjection
      const afterDisable = deferred<ReturnType<typeof cachedProjection>>()
      campRequest = id => id === 'A' ? afterDisable.promise : cachedProjection(id)
      await clickNavigation('导航会话 A', '.camp-nav-open')
      check(displayed('B'), 'An actual disable invalidates A cached under the enabled capability')
      afterDisable.resolve(cachedProjection('A'))
      await flush(); await flush()
      check(displayed('A') && !taskEntry(), 'A fresh disabled projection becomes the new cache entry')
      campRequest = cachedProjection
      cases.push('Actual Task disable clears incompatible caches and panels while rejecting late enabled UI')

      // Enabling can race an enter for a different Thread. The old disabled
      // response must not leave that destination without its restored Task UI.
      const lateDisabled = deferred<ReturnType<typeof cachedProjection>>()
      const oldDisabledProjection = cachedProjection('C')
      let firstEnter = true
      campRequest = id => {
        if (id === 'C' && firstEnter) { firstEnter = false; return lateDisabled.promise }
        return cachedProjection(id)
      }
      await clickNavigation('导航会话 C', '.camp-nav-open')
      check(displayed('A') && !firstEnter, 'A cold destination waits for its in-flight enter')
      await publishTasks(true)
      lateDisabled.resolve(oldDisabledProjection)
      await flush(); await flush(); await flush()
      check(displayed('C') && taskEntry(), 'Enabling during enter must converge the destination to the enabled projection')
      const cycled = deferred<ReturnType<typeof cachedProjection>>()
      campRequest = id => id === 'D' ? cycled.promise : cachedProjection(id)
      await clickNavigation('导航会话 D', '.camp-nav-open')
      await publishTasks(false)
      const intermediateProjection = cachedProjection('D')
      await publishTasks(true)
      campRequest = cachedProjection
      cycled.resolve(intermediateProjection)
      await flush(); await flush(); await flush()
      check(displayed('D') && taskEntry(), 'An off/on cycle must also reject a projection from the intermediate disabled state')

      const alreadyCurrent = deferred<ReturnType<typeof cachedProjection>>()
      campRequest = id => id === 'B' ? alreadyCurrent.promise : cachedProjection(id)
      await clickNavigation('导航会话 B', '.camp-nav-open')
      await publishTasks(false)
      const currentStart = calls.length
      alreadyCurrent.resolve(cachedProjection('B'))
      await flush(); await flush()
      check(displayed('B') && !taskEntry() && !calls.slice(currentStart).includes('threads.open'),
        'A response already matching the new capability commits without another read')
      cases.push('Task capability changes during enter cannot commit the previous capability projection')
    }

    {
      const path = '/fixture/restored-project'
      const key = 'directory:' + path
      const id = 'restored-thread-9'
      const row = (navigationResponses.get('navigation.snapshot') as NavigationSnapshot).quickChat.recentThreads[0]
      const rows = Array.from({ length: 9 }, (_, index) => ({
        ...row, id: 'restored-thread-' + (index + 1), projectPath: path, projectBindingKind: 'directory' as const
      }))
      const paths = [...Array.from({ length: 16 }, (_, index) => '/fixture/earlier-' + index), path]
      await reset({ kind: 'camp', threadId: id })
      for (const [method, response] of navigationResponses) responses.set(method, response)
      for (const [method, handler] of navigationHandlers) requestHandlers.set(method, handler)
      responses.set('navigationPreferences.get', { ...EMPTY_SNAPSHOT, registeredProjects: paths,
        projectOrder: paths.map(path => 'directory:' + path), legacyProjectsSynced: true })
      const projectProjection = (threadId: string) => {
        const projection = campProjection(threadId)
        return { ...projection, thread: { ...projection.thread, projectBindingKind: 'directory' as const, projectPath: path } }
      }
      campRequest = projectProjection
      requestHandlers.set('navigation.snapshot', ({ groupLimits }) => ({ schemaVersion: 4, throughGlobalSequence: 1,
        quickChat: { totalCount: 0, recentThreads: [] }, projects: [{ projectPath: path, projectKey: key, name: 'restored',
          lastActivityAt: stamp, lastActivityGlobalSequence: 1, totalCount: rows.length, recentThreads: rows.slice(0, groupLimits?.[key] ?? 5) }] }))
      requestHandlers.set('navigation.threads', ({ threadIds }) => ({ throughGlobalSequence: 1, groupKeys: [key],
        threads: rows.filter(thread => threadIds.includes(thread.id)) }))
      onboarding.resolve({ schemaVersion: 2, status: 'completed', origin: 'existing_installation', completedAt: stamp,
        selectedMemberRole: null, memberAgentId: null, quickChatThreadId: null })
      publish({ runtimeMode: 'full_core', fullCoreState: 'ready', startupPhase: null, authorityState: { kind: 'current', origin: 'existing' },
        capabilities: { ...supervisor.capabilities, authoritativeWorkspace: true, coreRequests: true } })
      await flush(); await advance(0); await flush(); await advance(STARTUP_LOADING_EXIT_MS); await flush()
      const group = document.querySelector<HTMLElement>(`[data-group="${key}"]`)!
      const list = document.querySelector<HTMLElement>('.navigation-scroll')!
      const selected = group?.querySelector<HTMLElement>('.camp-nav-row.selected')
      check(selected?.dataset.threadId === id && group.querySelectorAll('.camp-nav-row')[5] === selected
        && selected.querySelector('[aria-current="page"]') && !group.querySelector('.collapse-camps'),
      'First Desktop restore must reveal the unpinned ninth Thread after the five-row window')
      const bounds = list.getBoundingClientRect()
      const rect = selected.getBoundingClientRect()
      check(list.scrollTop > 0 && rect.top >= bounds.top - 1 && rect.bottom <= bounds.bottom + 1,
        'Cold restore must locate the complete selected row after applying saved directory order')
      group.querySelector<HTMLButtonElement>('.show-more-camps')!.click()
      await flush()
      check(group.querySelectorAll('.camp-nav-row')[8] === selected, 'The revealed row must retain its DOM identity at its real rank')
      group.querySelector<HTMLButtonElement>('.collapse-camps')!.click()
      await flush()
      check(group.querySelectorAll('.camp-nav-row')[5] === selected, 'Collapsing the window must restore the same selected node')
      list.scrollTop = 0
      rows[8].title = '新的窗口外标题'
      const resync = async () => {
        for (const listener of coreListeners) listener({ method: 'navigation.invalidated', params: { scope: 'all' } })
        await advance(500); await flush()
      }
      await resync()
      check(selected.textContent?.includes(rows[8].title) && list.scrollTop === 0,
        'Resync must refresh the current row while preserving a manual scroll')

      const sidebar = document.querySelector<HTMLElement>('#global-navigation')!
      const currentPages = () => [...sidebar.querySelectorAll('[aria-current="page"]')]
      const heading = group.querySelector<HTMLButtonElement>('.project-select-row')!
      const otherProject = sidebar.querySelector<HTMLButtonElement>(`[data-group="directory:${paths[0]}"] .project-select-row`)!
      const projectBackground = (button: HTMLButtonElement) => getComputedStyle(button.closest('.project-heading-row')!).backgroundColor
      const selectionFill = getComputedStyle(selected).backgroundColor
      check(selectionFill !== 'rgba(0, 0, 0, 0)' && projectBackground(heading) !== selectionFill,
        'An expanded project leaves the selection fill on its visible Thread')
      await clickNavigation('团队')
      check(group.querySelector('.camp-nav-row.selected') === selected && list.scrollTop === 0
        && currentPages().length === 1 && currentPages()[0].getAttribute('aria-label') === '团队',
      'Teams keeps the supplemental selection and scroll position, and owns the current page')
      rows[8].title = '在团队页更新的标题'
      await resync()
      check(selected.textContent?.includes(rows[8].title) && currentPages().length === 1
        && currentPages()[0].getAttribute('aria-label') === '团队', 'The selected Thread stays fresh on Teams')
      heading.click(); await flush()
      check(projectBackground(heading) === selectionFill && heading.getAttribute('aria-description')?.includes(rows[8].title),
        'Folding the selected Thread group transfers its fill and announces the hidden Thread title')
      await back()
      check(group.querySelectorAll('.camp-nav-row')[5]?.contains(currentPages()[0]) && currentPages().length === 1,
        'Returning from Teams starts a new visit and expands the selected group')
      check(projectBackground(heading) !== selectionFill && !heading.hasAttribute('aria-description')
        && getComputedStyle(group.querySelector('.camp-nav-row.selected')!).backgroundColor === selectionFill,
        'Reopening the group transfers the selection fill back to the Thread')

      for (const gesture of ['scroll', 'collapse'] as const) {
        group.querySelector<HTMLButtonElement>('.camp-nav-open')!.click(); await flush(); await flush()
        const authority = deferred<ReturnType<typeof projectProjection>>()
        campRequest = threadId => threadId === id ? authority.promise : projectProjection(threadId)
        await back()
        const previewRow = group.querySelector<HTMLElement>('.camp-nav-row.selected')
        check(previewRow?.dataset.threadId === id && group.querySelectorAll('.camp-nav-row')[5] === previewRow
          && currentPages().length === 1 && previewRow.contains(currentPages()[0]),
        'The cached off-window Thread is current and visible before the authority read resolves')
        if (gesture === 'scroll') {
          list.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -120 }))
          list.scrollTop = 0
        } else {
          heading.click(); await flush()
          otherProject.click(); await flush()
          check(currentPages().length === 0, 'A manually collapsed current group has no current-page marker')
          check(projectBackground(heading) === selectionFill && projectBackground(otherProject) !== selectionFill
            && otherProject.getAttribute('aria-current') === 'true',
          'Choosing another creation target preserves the collapsed reading location and its unique fill')
        }
        const confirmed = projectProjection(id)
        confirmed.thread.title = '正式会话 ' + gesture
        authority.resolve(confirmed)
        await flush(); await flush()
        check(document.querySelector('.camp-topbar h1')?.textContent === confirmed.thread.title,
          'The authoritative Thread must replace its preview after a manual ' + gesture)
        check(gesture === 'scroll' ? list.scrollTop === 0
          : !group.querySelector('.camp-nav-row') && otherProject.getAttribute('aria-current') === 'true',
          'Confirming the preview must respect the manual ' + gesture)
        campRequest = projectProjection
      }
      await clickNavigation('团队')
      heading.click(); await flush()
      rows.pop()
      await resync()
      check(!group.querySelector('.camp-nav-row.selected') && group.querySelectorAll('.camp-nav-row').length === 5,
        'An authoritative empty by-ID result must withdraw the supplemental row on Teams')
      check(heading.getAttribute('aria-current') === 'true' && projectBackground(heading) === selectionFill,
        'Without a presentable Thread the chosen project recovers its selection fill')
      cases.push('Desktop cold restore locates the unpinned off-screen active row once and preserves it through pagination')
      cases.push('Cached and off-page Thread selection respects current-page ownership, manual scrolling and folding')
    }

    // Use the real startup restore and workspace gates: the Thread is ready
    // before missions.list, so selection/snapshot readiness alone cannot ACK.
    const originalHasFocus = document.hasFocus.bind(document)
    Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => true })
    for (const outcome of ['loaded', 'failed'] as const) {
      await reset({ kind: 'camp', threadId: 'A' })
      for (const [method, response] of navigationResponses) responses.set(method, response)
      for (const [method, handler] of navigationHandlers) requestHandlers.set(method, handler)
      const mission: MissionRecord = { missionId: 'mission-attention', threadId: 'A', number: 1,
        title: '恢复的使命', description: '', status: 'not_started', sourceMessageId: null,
        projectPath: '/fixture/quick-chat', projectBindingKind: 'quick_chat', detailsVersion: 1,
        tags: [], attachments: [], createdAt: stamp, updatedAt: stamp, memberAgentIds: [],
        defaultLeadAgentId: null, runningAgentIds: [], startAvailable: false, hasUnread: false,
        workspaceEverCreated: false, workspaceResourcesPresent: false, cleanupAvailable: false }
      const projection = campProjection('A')
      campRequest = id => id === 'A'
        ? { ...projection, thread: { ...projection.thread, missionId: mission.missionId } }
        : campProjection(id)
      const missions = deferred<MissionRecord[]>()
      requestHandlers.set('missions.list', () => missions.promise)
      const task = { enabled: false, headsUpAfterSequence: 0, observedThroughChangeSequence: 10 }
      responses.set('preferences.tasks.get', task)
      responses.set('notifications.inbox', { schemaVersion: 11, throughChangeSequence: 10, unreadCount: 1, items: [], nextCursor: null })
      responses.set('notifications.changesSince', { schemaVersion: 11, nextChangeSequence: 10,
        resetRequired: false, hasMore: false, taskCapability: task, changes: [] })
      let unread = true
      const acknowledgements: unknown[] = []
      requestHandlers.set('notifications.threadInterruptions', ({ threadIds }) => ({ throughChangeSequence: 10,
        threads: threadIds.map(threadId => ({ threadId, hasUnreadInterruption: threadId === 'A' && unread })) }))
      requestHandlers.set('notifications.acknowledgeThreadInterruptions', request => {
        acknowledgements.push(request)
        unread = false
        return { commandId: request.commandId, status: 'applied', code: 'ok', payload: { resultingChangeSequence: 10 } }
      })
      onboarding.resolve({ schemaVersion: 2, status: 'completed', origin: 'existing_installation', completedAt: stamp,
        selectedMemberRole: null, memberAgentId: null, quickChatThreadId: null })
      publish({ runtimeMode: 'full_core', fullCoreState: 'ready', startupPhase: null, authorityState: { kind: 'current', origin: 'existing' },
        capabilities: { ...supervisor.capabilities, authoritativeWorkspace: true, coreRequests: true } })
      await flush(); await advance(0); await flush(); await advance(STARTUP_LOADING_EXIT_MS)
      const placeholder = () => document.querySelector<HTMLElement>('.camp-content > .mission-section-empty')
      check(placeholder()?.textContent?.includes('正在读取使命'), 'Mission restore must wait for the separate mission list')
      check(!document.querySelector('#global-navigation .camp-nav-row.selected'), 'A Mission cannot select an ordinary Thread row')
      check(!document.querySelector('.workspace-shell') && unread && acknowledgements.length === 0,
        'Loading mission content cannot acknowledge its interruption')
      if (outcome === 'failed') {
        missions.reject(new Error('Mission list unavailable'))
        await flush(); await flush()
        check(placeholder()?.getAttribute('role') === 'alert' && !document.querySelector('.workspace-shell'),
          'Mission failure must keep the workspace unmounted')
        check(unread && acknowledgements.length === 0, 'Mission load failure must preserve the interruption')
        requestHandlers.set('missions.list', () => [mission])
        await clickNavigation('重试', '.camp-content > .mission-section-empty button')
      } else missions.resolve([mission])
      await flush(); await flush()
      check(document.querySelector('.workspace-shell') && !unread && acknowledgements.length === 1,
        'Only successfully displayed mission content acknowledges the observed interruption')
    }
    Object.defineProperty(document, 'hasFocus', { configurable: true, value: originalHasFocus })
    cases.push('mission restore waits for actual content before interruption ACK, including load failure and retry')

    // Exercise the shared App with Web-style invalidation, including a refresh
    // already in flight when deletion is accepted and removal in another client.
    const invalidationListeners = new Set<() => void>()
    desktopThreadClient.onInvalidated = listener => {
      invalidationListeners.add(listener)
      return () => { invalidationListeners.delete(listener) }
    }
    await captureNavigation('day', false)
    const invalidateWeb = () => invalidationListeners.forEach(listener => listener())
    check(invalidationListeners.size > 0, 'The shared App subscribes to Web invalidation')
    const staleProjection = deferred<unknown>()
    campRequest = id => id === 'B' ? staleProjection.promise : campProjection(id)
    invalidateWeb(); await flush()
    const openReads = calls.filter(call => call === 'threads.open').length
    invalidateWeb(); await flush()
    for (const listener of coreListeners) listener({ method: 'navigation.invalidated',
      params: { scope: 'camp', reason: 'camps.delete_accepted', threadId: 'B' } })
    await flush()
    check(document.querySelector('.compose-content'), 'Accepted deletion leaves the current Thread')
    staleProjection.reject(new Error('Camp does not exist'))
    await flush(); await flush()
    check(!document.querySelector('.error-banner'), 'A failed pre-deletion refresh must not show a global error')
    check(calls.filter(call => call === 'threads.open').length === openReads, 'Deletion cancels the trailing projection read')
    cases.push('Accepted deletion discards in-flight Web refresh failures and queued reads')

    campRequest = id => campProjection(id)
    await clickNavigation('导航会话 A', '.camp-nav-open')
    campRequest = () => { throw new Error('Camp does not exist') }
    requestHandlers.set('threads.exists', () => false)
    invalidateWeb(); await flush(); await flush()
    check(document.querySelector('.compose-content') && !document.querySelector('.error-banner'),
      'Authoritative removal before a local receipt leaves the Thread without a failure banner')
    check(!document.querySelector('[data-thread-id="A"]'), 'Externally deleted Threads stay out of navigation')
    cases.push('Web refresh confirms external deletion before removing the current Thread')

    campRequest = id => campProjection(id)
    requestHandlers.set('threads.exists', () => true)
    await clickNavigation('导航会话 C', '.camp-nav-open')
    campRequest = () => { throw new Error('Fixture connection lost') }
    const attempts = () => calls.filter(call => call === 'threads.open').length
    const beforeFailure = attempts()
    invalidateWeb(); await flush(); await flush()
    check(attempts() === beforeFailure + 1, 'One passive refresh starts a recovery episode')
    for (const [index, delay] of [1000, 3000, 10000].entries()) {
      await advance(delay - 1)
      check(attempts() === beforeFailure + 1 + index, 'A passive retry waits for its backoff')
      check(!document.querySelector('.error-banner, .app-toast'), 'A pending refresh recovery stays quiet')
      await advance(1); await flush()
    }
    const notice = document.querySelector('.app-toast[role=status]')
    check(attempts() === beforeFailure + 4 && notice?.textContent?.includes('会话暂时没有刷新，Rovai 没有响应。'),
      'Exhausting three passive retries displays one neutral notice')
    check(!document.querySelector('.error-banner') && !document.body.textContent?.includes('Fixture connection lost'),
      'Passive failures preserve the Thread and keep transport details in diagnostics')
    invalidateWeb(); await flush()
    check(document.querySelector('.app-toast[role=status]') === notice, 'A repeat failure leaves the existing notice in place')
    campRequest = id => campProjection(id)
    document.querySelector<HTMLButtonElement>('.app-toast[role=status] .app-toast-action')!.click()
    await flush(); await flush()
    check(document.querySelector('.camp-content .workspace-shell') && !document.querySelector('.app-toast, .error-banner'),
      'Retry restores the current Thread without replacing its workspace')
    cases.push('Web refresh backs off and reports persistent failures once in place')

    const beforeInterruptedRefresh = attempts()
    campRequest = () => { throw new Error('Fixture connection lost') }
    invalidateWeb(); await flush()
    const delayedRetry = deferred<unknown>()
    campRequest = () => delayedRetry.promise
    invalidateWeb()
    await advance(999)
    check(attempts() === beforeInterruptedRefresh + 1, 'An invalidation during backoff waits for the scheduled retry')
    await advance(1)
    check(attempts() === beforeInterruptedRefresh + 2, 'The scheduled refresh retry is in flight')
    const olderProjection = { ...campProjection('C'), throughGlobalSequence: 1 }
    const lastReply = '重试期间到达的最后一条消息'
    const newerProjection = {
      ...olderProjection,
      throughGlobalSequence: 2,
      messages: [fixtureMessage(1, lastReply, 'agent')],
      coverage: {
        ...olderProjection.coverage,
        messages: {
          ...olderProjection.coverage.messages,
          loadedCount: 1, totalCount: 1, oldestLoadedSequence: 1, newestLoadedSequence: 1
        }
      }
    }
    campRequest = () => newerProjection
    invalidateWeb(); invalidateWeb(); await flush()
    check(attempts() === beforeInterruptedRefresh + 2, 'Notifications during the retry join the in-flight request')
    delayedRetry.resolve(olderProjection)
    await flush(); await flush()
    check(attempts() === beforeInterruptedRefresh + 3, 'A burst during the retry causes exactly one follow-up read')
    check(document.querySelector('.camp-workspace')?.textContent?.includes(lastReply),
      'The follow-up read shows the last reply without a new notification or navigation')
    cases.push('Web refresh retries retain updates that arrive before the response')
    delete desktopThreadClient.onInvalidated

    let memoryPollingFailed = true, memoryPollingReset = false, memoryEventSequence = 1
    await captureNavigation('day', false, () => {
      requestHandlers.set('events.subscribe', ({ afterGlobalSequence }) => {
        if (memoryPollingFailed) throw new Error('Fixture Memory polling disconnected')
        return { schemaVersion: 9, memoryCapability: responses.get('preferences.memory.get'),
          requestedAfterGlobalSequence: afterGlobalSequence, nextGlobalSequence: memoryEventSequence, throughGlobalSequence: memoryEventSequence,
          events: [{ globalSequence: memoryEventSequence, eventType: 'memory.agent_revised', entityType: 'memory',
            entityId: 'M', actorType: 'agent', actorId: 'fixture-member', payload: { scope: 'hearth' } }],
          hasMore: false, resetRequired: memoryPollingReset }
      })
    })
    await openMemory()
    const reviewReadsBeforeRecovery = calls.filter(call => call === 'memory.hearthReviewItems.list').length
    const libraryReadsBeforeRecovery = calls.filter(call => call === 'memory.list').length
    const beforeRecovery = responses.get('memory.list') as any
    responses.set('memory.list', { ...beforeRecovery, memories: beforeRecovery.memories.map((memory: any) =>
      memory.id === 'M' ? { ...memory, currentBody: '轮询断线后的最新记忆', version: memory.version + 1 } : memory) })
    responses.set('memory.hearthReviewItems.list', [{ reviewItemId: 'recovery-review', requestedAction: 'add', status: 'pending',
      stale: false, version: 1, candidateKind: 'agreement', candidateBody: '断线期间的新候选', candidateRetrievalKeys: ['恢复'],
      targetMemoryId: null, baseRevisionId: null, sourceAgentId: 'fixture-member', sourceThreadId: 'B',
      sourceAgentRunId: 'fixture-run', sourceExecutionEpoch: 1, acceptedMemoryId: null, acceptedRevisionId: null,
      resolvedByUserId: null, invalidationReason: null, editedBeforeAcceptance: null, createdAt: stamp, resolvedAt: null }])
    memoryPollingFailed = false
    await advance(1_400); await flush(); await flush()
    check(document.querySelector('.memory-catalog')?.textContent?.includes('轮询断线后的最新记忆'),
      'Recovered Desktop polling refreshes actual Memory content while old behavior notices are suppressed')
    check(document.querySelector('.memory-review-entry')?.textContent?.includes('1'), 'Recovered polling refreshes the pending review count')
    check(calls.filter(call => call === 'memory.list').length === libraryReadsBeforeRecovery + 1,
      'Recovered polling requests the Memory library once')
    check(calls.filter(call => call === 'memory.hearthReviewItems.list').length === reviewReadsBeforeRecovery + 1,
      'The mounted page provides the recovered count without a second parent request')
    check(!document.querySelector('.memory-change-notice'), 'Recovery must not replay the old Memory behavior notice')
    memoryPollingReset = true; memoryEventSequence = 2
    const beforeGap = responses.get('memory.list') as any
    responses.set('memory.list', { ...beforeGap, memories: beforeGap.memories.map((memory: any) =>
      memory.id === 'M' ? { ...memory, currentBody: '事件缺口后的最新记忆', version: memory.version + 1 } : memory) })
    await advance(1_400); await flush(); await flush()
    check(document.querySelector('.memory-catalog')?.textContent?.includes('事件缺口后的最新记忆'), 'A reset batch refreshes current Memory data')
    check(!document.querySelector('.memory-change-notice'), 'An event gap cannot replay the retained batch as a new behavior notice')
    cases.push('Desktop Memory polling recovery refreshes content and pending count once without replaying old notices')

    const reviewFromOtherThread = { ...(responses.get('memory.hearthReviewItems.list') as any[])[0], sourceThreadId: 'B' }
    let liveMemorySequence = 0, liveMemoryEvents: unknown[] = [], polledMemoryThread: string | null = null
    await captureNavigation('day', false, () => {
      requestHandlers.set('events.subscribe', ({ threadId, afterGlobalSequence }) => {
        polledMemoryThread = threadId
        return { schemaVersion: 9, memoryCapability: responses.get('preferences.memory.get'),
          requestedAfterGlobalSequence: afterGlobalSequence, nextGlobalSequence: liveMemorySequence,
          throughGlobalSequence: liveMemorySequence, events: liveMemoryEvents, hasMore: false, resetRequired: false }
      })
    })
    await clickNavigation('导航会话 A', '.camp-nav-open')
    await openMemory()
    check(polledMemoryThread === 'A', 'The Desktop retains Thread A while displaying Memory')
    const memoryReads = () => ({ library: calls.filter(call => call === 'memory.list').length,
      reviews: calls.filter(call => call === 'memory.hearthReviewItems.list').length })
    const changeMemory = (body: string, reviews: unknown[]) => {
      const library = responses.get('memory.list') as any
      responses.set('memory.list', { ...library, memories: library.memories.map((memory: any) =>
        memory.id === 'M' ? { ...memory, currentBody: body, version: memory.version + 1 } : memory) })
      responses.set('memory.hearthReviewItems.list', reviews)
      coreListeners.forEach(listener => listener({ method: 'memory.changed', params: {} } as CoreEvent))
    }
    const beforeOtherThread = memoryReads()
    liveMemorySequence = 1 // Thread B's event is absent from Thread A's scoped poll.
    changeMemory('其他会话 B 形成的最新记忆', [reviewFromOtherThread])
    await flush(); await flush()
    check(document.querySelector('.memory-catalog')?.textContent?.includes('其他会话 B 形成的最新记忆'),
      'Global Memory changes from Thread B refresh the page while Thread A remains selected')
    check(document.querySelector('.memory-review-entry')?.textContent?.includes('1'), 'Cross-Thread candidates refresh the pending count')
    check(memoryReads().library === beforeOtherThread.library + 1 && memoryReads().reviews === beforeOtherThread.reviews + 1,
      'A global cross-Thread invalidation reads each Memory list once')

    const beforeOwnThread = memoryReads()
    liveMemorySequence = 2
    liveMemoryEvents = [{ globalSequence: 2, eventType: 'memory.agent_revised', campId: 'A', entityType: 'memory',
      entityId: 'M', actorType: 'agent', actorId: 'fixture-member', payload: { scope: 'hearth' } }]
    changeMemory('当前会话 A 的实时记忆变化', [reviewFromOtherThread])
    await flush(); await flush(); await advance(1_400); await flush()
    check(memoryReads().library === beforeOwnThread.library + 1 && memoryReads().reviews === beforeOwnThread.reviews + 1,
      'The global signal and ordinary scoped Memory event must not reload content twice')
    check(document.querySelector('.memory-change-notice'), 'Current Thread Memory events still produce their behavior notice')

    const beforeUserChange = memoryReads()
    liveMemorySequence = 3; liveMemoryEvents = [] // User management has no Thread event.
    changeMemory('人工管理保存后的最新记忆', [])
    await flush(); await flush(); await advance(1_400); await flush()
    check(document.querySelector('.memory-catalog')?.textContent?.includes('人工管理保存后的最新记忆'),
      'A global user-management change refreshes Memory despite the selected Thread')
    check(document.querySelector('.memory-review-entry')?.textContent?.includes('审核记录'), 'User review resolution clears the pending count')
    check(memoryReads().library === beforeUserChange.library + 1 && memoryReads().reviews === beforeUserChange.reviews + 1,
      'User management refreshes each list once')
    await back(); await back()
    const beforeOutsideChange = memoryReads()
    changeMemory('页面外收到的其他会话记忆变化', [reviewFromOtherThread])
    await flush(); await flush()
    check(memoryReads().library === beforeOutsideChange.library && memoryReads().reviews === beforeOutsideChange.reviews + 1,
      'Outside Memory, the global signal refreshes the parent review count without loading the library')
    cases.push('Desktop global Memory changes refresh across Threads and user management without duplicate polling reads')

    await captureNavigation('day', false)
    await clickNavigation('导航会话 B', '.camp-nav-open')
    const cancelledPush = deferred<unknown>()
    campRequest = id => id === 'C' ? cancelledPush.promise : campProjection(id)
    await clickNavigation('导航会话 C', '.camp-nav-open')
    await back()
    check(document.querySelector('.camp-topbar h1')?.textContent === '导航会话 A', 'Back while C loads must traverse committed A/B history')
    cancelledPush.resolve(campProjection('C')); await flush(); await flush()
    await forward()
    check(document.querySelector('.camp-topbar h1')?.textContent === '导航会话 B', 'Forward after cancelled C restores B')
    check(document.querySelector<HTMLButtonElement>('[aria-label="前进"]')?.disabled, 'Unseen C must not survive in the forward branch')

    await captureNavigation('day', false)
    const memoryLoading = deferred<unknown>(), campLoading = deferred<unknown>()
    requestHandlers.set('memory.list', () => memoryLoading.promise)
    campRequest = id => id === 'C' ? campLoading.promise : campProjection(id)
    await openMemory()
    await jumpToThread('导航会话 C')
    memoryLoading.resolve(responses.get('memory.list')); await flush(); await flush()
    check(document.querySelector('.memory-catalog-item.selected')?.textContent?.includes('导航记忆 M'), 'Memory may normalize its displayed entry while C loads')
    campLoading.resolve(campProjection('C')); await flush(); await flush()
    check(document.querySelector('.camp-topbar h1')?.textContent === '导航会话 C', 'Old memory normalization must not cancel the newer C navigation')
    await back()
    check(document.querySelector('.memory-catalog-item.selected')?.textContent?.includes('导航记忆 M'), 'Memory correction survives the pending Camp commit')
    await back()
    check(document.querySelector('.settings-panel-general'), 'Memory history retains the real Settings entry')
    await back()
    check(document.querySelector('.camp-topbar h1')?.textContent === '导航会话 B', 'Memory normalization must not create an extra history entry')
    cases.push('Pending pushes never enter history and memory normalization cannot supersede newer navigation')

    await captureNavigation('day', false)
    const cleanup = deferred<unknown>(), afterCleanup = deferred<unknown>()
    requestHandlers.set('threads.discardPending', () => cleanup.promise)
    campRequest = id => id === 'C' ? afterCleanup.promise : id === 'D'
      ? { ...campProjection(id), thread: { ...campProjection(id).thread, activationState: 'pending' } } : campProjection(id)
    await clickNavigation('导航会话 D', '.camp-nav-open')
    await flush(); await flush()
    await clickNavigation('导航会话 A', '.camp-nav-open')
    await flush(); await flush()
    await back()
    check(document.querySelector('.camp-topbar h1')?.textContent === '导航会话 D', 'Cleanup race must revisit D before opening C')
    check(calls.includes('threads.discardPending'), 'Cleanup race must have a pending discard')
    await clickNavigation('导航会话 C', '.camp-nav-open')
    cleanup.resolve({ status: 'applied', code: 'thread.pending_discarded', payload: {} }); await flush(); await flush()
    check(document.querySelector('.compose-content'), 'Deleted displayed pending Camp must resolve to home during a slow departure: ' + document.querySelector('.camp-topbar h1')?.textContent)
    afterCleanup.resolve(campProjection('C')); await flush(); await flush()
    check(document.querySelector('.camp-topbar h1')?.textContent === '导航会话 C', 'Pending Camp cleanup must not cancel a newer destination')
    await back()
    check(document.querySelector('.compose-content'), 'Deleted Camp fallback remains a corrected history entry')

    const navigationAgents = ['A', 'B'].map((name, index) => ({
      agentId: 'agent-' + name, displayName: '导航队员 ' + name, avatarRef: null, accent: null,
      teamRole: '项目协作', professionalResponsibilities: '', personalityTraits: [], workingPrinciples: '', growthTopic: '',
      defaultCapabilities: [], presence: 'present', removedAt: null, memberOrder: index, version: 1, createdAt: stamp, updatedAt: stamp,
      runtimeConfiguration: { adapterKind: 'codex-cli', model: { mode: 'runtime_default' },
        permissions: { adapterKind: 'codex-cli', schemaVersion: 1, values: {} } }, runtimeReadiness: { status: 'ready', blockers: [] }
    }))
    const setupCreation = () => {
      responses.set('members.list', navigationAgents)
      responses.set('generalPreferences.get', { oneClickNewConversationEnabled: true,
        newConversationDefaults: { memberAgentIds: ['agent-A'], defaultLeadAgentId: 'agent-A' } })
    }
    await captureNavigation('day', false, setupCreation)
    const lateCreation = deferred<unknown>()
    requestHandlers.set('threads.create', () => lateCreation.promise)
    await clickNavigation('新对话', '.unified-primary-nav button')
    check(calls.includes('threads.create'), 'One-click creation must reach Core before navigation moves')
    await openMemory()
    lateCreation.resolve({ status: 'applied', payload: { threadId: 'NEW' } }); await flush(); await flush()
    check(document.querySelector('.memory-catalog-item.selected'), 'Late Camp creation must leave the newer memory page visible')
    check(!document.querySelector('.camp-topbar'), 'Late creation must not activate its new Camp')
    await back()
    check(document.querySelector('.settings-panel-general'), 'Leaving the newer Memory page first restores Settings')
    await back()
    check(document.querySelector('.camp-topbar h1')?.textContent === '导航会话 B', 'Late creation must not add a navigation step')
    const failedCreation = deferred<unknown>()
    requestHandlers.set('threads.create', () => failedCreation.promise)
    await clickNavigation('新对话', '.unified-primary-nav button')
    await openMemory()
    failedCreation.reject(new Error('Fixture creation rejected')); await flush(); await flush()
    check(!document.querySelector('.new-camp-dialog'), 'Obsolete creation failure must not reopen its dialog over the newer page')
    requestHandlers.set('threads.create', () => ({ status: 'applied', payload: { threadId: 'NEW' } }))
    await shortcut('n')
    check(document.querySelector('.camp-topbar h1')?.textContent === '导航会话 NEW', 'Current creation intent still opens its new Camp')
    await back()
    check(document.querySelector('.memory-catalog-item.selected'), 'Successful current creation adds exactly one history entry')
    cases.push('One-click creation success and failure respect newer navigation intent')

    await captureNavigation('day', false, setupCreation)
    await clickNavigation('队员', '.unified-primary-nav button')
    const selectMember = async (name: string) => {
      const button = document.querySelector<HTMLButtonElement>(`[aria-label^="导航队员 ${name}，"]`)
      check(button, 'Member row must exist'); button.click(); await flush(); await flush()
    }
    const selectedMemberName = () => document.querySelector<HTMLInputElement>('.member-editor-page:not([hidden]) input[id$="displayName"]')?.value
    await selectMember('A'); await selectMember('B')
    const addOptions = document.querySelector<HTMLButtonElement>('[aria-label="选择添加方式"]')
    check(addOptions, 'The member creation menu must be available')
    addOptions.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
    await flush()
    await clickNavigation('手动创建', '[role="menuitem"]')
    const draftName = document.querySelector<HTMLInputElement>('.member-editor-page:not([hidden]) input[id$="displayName"]')!
    check(draftName, 'New-member name input must exist')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(draftName, '保留的队员草稿')
    draftName.dispatchEvent(new Event('input', { bubbles: true })); await flush()
    await back()
    check(selectedMemberName() === '导航队员 A', 'History replay must leave creating mode and show A')
    await clickNavigation('继续编辑新队员草稿')
    check(selectedMemberName() === '保留的队员草稿', 'Changing display mode must retain the new-member draft')
    await selectMember('A')
    document.querySelector<HTMLButtonElement>('.member-sidebar-row.selected .member-runtime-shortcut')!.click(); await flush(); await flush()
    document.querySelector<HTMLButtonElement>('.personal-roster-button')!.click(); await flush()
    check(document.querySelector('.personal-editor-page:not([hidden])'), 'Personal profile mode must be active before replay')
    await back()
    check(selectedMemberName() === '导航队员 A', 'Same-agent tab replay must leave personal profile mode')
    cases.push('Member history replay selects the requested editor while retaining new-member drafts')

    let dialogOpen = true
    let dialogBusy = false
    const creation = deferred<void>()
    const submissions: { draft: unknown; enableOneClick: boolean }[] = []
    let preflight: ThreadCreationPreflight = {
      admissible: true, blockers: [], initialLeadAgentId: 'agent-a',
      presentMembers: ['agent-a', 'agent-b', 'agent-c', 'agent-d'].map((agentId, index) => ({
        agentId, displayName: agentId, memberOrder: index, runtimeConfigured: true,
        runtimeReadiness: index % 2 ? 'ready' : 'light_ready'
      }))
    }
    const renderDraft = () => flushSync(() => root!.render(<NewConversationDialog
      open={dialogOpen} initialWorkspace={null} projects={[]} preflight={preflight} agents={[]}
      busy={dialogBusy} projectAccessReady
      onOpenChange={open => { dialogOpen = open; renderDraft() }}
      onChooseWorkspaceDirectory={async () => null} onWorkspaceSelected={async () => undefined}
      onCreate={(draft, enableOneClick) => { submissions.push({ draft, enableOneClick }); return creation.promise }}
    />))
    renderDraft()
    await flush()
    document.querySelector<HTMLButtonElement>('[aria-labelledby~="new-camp-members-label"]')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
    )
    await advance(0)
    await flush()
    document.querySelector<HTMLElement>('[role="menuitemcheckbox"]')!.click()
    await flush()
    document.querySelector<HTMLElement>('.new-camp-member-grid')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    )
    await advance(0)
    document.querySelector<HTMLInputElement>('.new-camp-quick-label input')!.click()
    await flush()
    preflight = structuredClone(preflight)
    preflight.presentMembers[0].runtimeReadiness = 'ready'
    renderDraft()
    await flush()
    check(document.querySelector<HTMLInputElement>('.new-camp-quick-label input')!.checked,
      'Background candidate refresh must preserve the one-click checkbox')
    check(document.getElementById('new-camp-members-value')!.textContent === '3 位队员',
      'Background candidate refresh must preserve the selected team')
    check(document.getElementById('new-camp-lead-value')!.textContent === 'agent-b',
      'Background candidate refresh must preserve the selected Lead')
    const form = document.querySelector<HTMLFormElement>('.new-camp-dialog form')!
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await flush()
    check(submissions.length === 1 && submissions[0].enableOneClick, 'Repeated submit must create only once with the requested quick setting')
    dialogBusy = true
    renderDraft()
    await flush()
    check(document.querySelector<HTMLInputElement>('.new-camp-quick-label input')!.disabled, 'Submitting locks the quick setting')
    creation.reject(new Error('Creation rejected by Core'))
    await flush()
    dialogBusy = false
    renderDraft()
    await flush()
    check(document.body.textContent?.includes('Creation rejected by Core'), 'Creation failure is recoverable inside the dialog')
    check(document.querySelector<HTMLInputElement>('.new-camp-quick-label input')!.checked
      && document.getElementById('new-camp-members-value')!.textContent === '3 位队员',
      'Creation failure retains the selected team and checkbox')
    dialogOpen = false
    renderDraft()
    await flush()
    dialogOpen = true
    renderDraft()
    await flush()
    check(!document.querySelector<HTMLInputElement>('.new-camp-quick-label input')!.checked,
      'Reopening must reset the opt-in checkbox')
    check(document.getElementById('new-camp-members-value')!.textContent === '4 位队员', 'Reopening starts a fresh draft')
    cases.push('New Conversation preserves edited drafts across candidate refresh and creation failure')

    const openMembers = async () => {
      document.querySelector<HTMLButtonElement>('[aria-labelledby~="new-camp-members-label"]')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
      )
      await advance(0)
      await flush()
    }
    const key = async (key: string) => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
      await advance(0)
      await flush()
    }
    // A candidate disappearing at runtime must block submit, while retaining the user's draft.
    preflight = structuredClone(preflight)
    preflight.presentMembers[0].runtimeReadiness = 'needs_attention'
    renderDraft()
    await flush()
    check(document.getElementById('new-camp-members-value')!.textContent === '4 位队员', 'Refresh must not silently drop a selected member')
    check(document.querySelector<HTMLButtonElement>('.compact-primary')!.disabled, 'An unavailable selection blocks submission')
    document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await flush()
    check(submissions.length === 1, 'A synthetic submit cannot bypass the availability guard')
    await openMembers()
    document.querySelector<HTMLButtonElement>('.compact-menu-heading button')!.click()
    await flush()
    await key('Escape')
    check(document.getElementById('new-camp-members-value')!.textContent === '3 位队员'
      && document.getElementById('new-camp-lead-value')!.textContent === 'agent-b', 'Explicit all-selection repairs team and Lead')

    dialogOpen = false
    renderDraft()
    await flush()
    preflight = structuredClone(preflight)
    preflight.presentMembers[0].runtimeConfigured = false
    preflight.presentMembers[0].runtimeReadiness = 'ready'
    preflight.presentMembers[1].runtimeReadiness = 'light_ready'
    preflight.presentMembers[2].runtimeReadiness = 'needs_attention'
    dialogOpen = true
    renderDraft()
    await flush()
    check(document.getElementById('new-camp-members-value')!.textContent === '2 位队员', 'Only configured and usable teammates start selected')
    check(document.getElementById('new-camp-lead-value')!.textContent === 'agent-b', 'Light readiness is not ranked below deep readiness')
    await openMembers()
    const items = [...document.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]')]
    check(items.length === 4 && items[0].hasAttribute('data-disabled') && items[2].hasAttribute('data-disabled'), 'Unavailable teammates stay visible and disabled')
    check(items[0].textContent?.includes('未配置智能体') && items[2].textContent?.includes('智能体不可用'), 'Unavailable labels distinguish missing config from unavailable agent')
    check(items[1].textContent?.includes('可用') && items[3].textContent?.includes('可用'), 'Usable teammates share one availability label')
    items[0].click()
    items[2].click()
    await flush()
    check(items[0].getAttribute('aria-checked') === 'false' && items[2].getAttribute('aria-checked') === 'false', 'Disabled clicks cannot add a teammate')
    items[1].focus()
    await key('ArrowDown')
    check(document.activeElement === items[3], 'Vertical arrows preserve the visual column across disabled holes')
    await key('ArrowRight')
    check(document.activeElement === items[1], 'Horizontal arrows wrap past disabled teammates')
    await key('Escape')
    document.querySelector<HTMLButtonElement>('[aria-labelledby~="new-camp-lead-label"]')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
    )
    await advance(0)
    await flush()
    check(document.querySelectorAll('[role="menuitemradio"]').length === 2, 'Lead menu contains only available selected teammates')
    await key('Escape')
    const optIn = document.querySelector<HTMLInputElement>('.new-camp-quick-label input')!
    const help = document.querySelector<HTMLButtonElement>('[aria-label="一键新建说明"]')!
    check(!document.querySelector('[role="tooltip"]'), 'Quick-start explanation is hidden by default')
    help.focus()
    help.click()
    await flush()
    check(document.querySelector('[role="tooltip"]')?.textContent?.includes('可在「设置 → 通用」关闭。'), 'Help opens through focus and click')
    check(!optIn.checked, 'Opening help must not toggle one-click opt-in')
    await key('Escape')
    check(!document.querySelector('[role="tooltip"]') && document.querySelector('.new-camp-dialog'), 'Escape dismisses help without closing the dialog')
    document.querySelector<HTMLButtonElement>('.compact-cancel')!.focus()
    help.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: null }))
    await flush()
    check(document.querySelector('[role="tooltip"]'), 'Help also opens on hover')
    document.querySelector('[role="tooltip"]')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse' }))
    await advance(0)
    check(document.querySelector('.new-camp-dialog'), 'Interacting with tooltip content keeps the dialog open')
    help.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }))
    await advance(120)
    check(!document.querySelector('[role="tooltip"]'), 'Hover help closes after pointer leaves')
    check(!document.body.textContent?.includes('本次新建成功后生效'), 'No redundant effective-after-creation copy remains')
    cases.push('New Conversation gates selection, Lead and submit by saved usable runtimes and keeps help independent')

    dialogOpen = false
    renderDraft()
    await flush()
    preflight.presentMembers = preflight.presentMembers.map(member => ({ ...member, runtimeConfigured: false }))
    dialogOpen = true
    renderDraft()
    await flush()
    check(document.getElementById('new-camp-members-value')!.textContent === '暂无可用队员'
      && document.querySelector<HTMLButtonElement>('.compact-primary')!.disabled, 'An all-unconfigured roster cannot create a conversation')
    cases.push('New Conversation handles an all-unconfigured roster')
    preflight = structuredClone(preflight)
    preflight.presentMembers[1].runtimeConfigured = true
    renderDraft()
    await flush()
    await openMembers()
    document.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]')[1].click()
    await flush()
    await key('Escape')
    check(document.getElementById('new-camp-lead-value')!.textContent === 'agent-b'
      && !document.querySelector<HTMLButtonElement>('.compact-primary')!.disabled, 'Selecting the first recovered member also establishes a Lead')

    flushSync(() => root!.render(<StartupLoadingCanvas visible route="camp" />))
    await flush()
    check(document.querySelector('.startup-loading-canvas:not(.is-exiting)'),
      'The standalone brand canvas must begin in its visible phase')
    flushSync(() => root!.render(<StartupLoadingCanvas visible={false} route="camp" />))
    await flush()
    const exitingCanvas = document.querySelector<HTMLElement>('.startup-loading-canvas.is-exiting')
    check(exitingCanvas, 'Ready content must wait behind the startup canvas exit phase')
    check(getComputedStyle(exitingCanvas).transitionDuration === '0.18s',
      'The startup canvas must use the approved 180ms exit')
    await advance(STARTUP_LOADING_EXIT_MS - 1)
    check(document.querySelector('.startup-loading-canvas.is-exiting'),
      'The startup canvas must remain mounted until its exit completes')
    await advance(1)
    check(!document.querySelector('.startup-loading-canvas'),
      'The startup canvas must release the ready workspace after its exit')
    cases.push('startup brand canvas fades before revealing ready content')

    return { ok: true, cases }
  },
  async captureNewConversation(theme: string, state = 'members') {
    document.documentElement.dataset.theme = theme
    if (root) flushSync(() => root!.unmount())
    root = createRoot(document.getElementById('root')!)
    const preflight: ThreadCreationPreflight = {
      admissible: true, blockers: [], initialLeadAgentId: '洛可',
      presentMembers: ['洛可', '沐瓦', '阿澈', '泽安'].map((displayName, index) => ({
        agentId: displayName, displayName, memberOrder: index, runtimeConfigured: state !== 'empty' && index < 2,
        runtimeReadiness: index === 0 ? 'light_ready' : index === 1 ? 'ready' : 'runtime_not_configured'
      }))
    }
    flushSync(() => root!.render(<NewConversationDialog
      open initialWorkspace={null} projects={[]} preflight={preflight} agents={[]}
      busy={false} projectAccessReady onOpenChange={() => undefined}
      onChooseWorkspaceDirectory={async () => null} onWorkspaceSelected={async () => undefined}
      onCreate={async () => undefined}
    />))
    await advance(0)
    document.getAnimations().forEach(animation => {
      if (animation.effect?.getTiming().iterations !== Infinity) animation.finish()
    })
    await flush()
    if (state === 'members') {
      document.querySelector<HTMLButtonElement>('[aria-labelledby~="new-camp-members-label"]')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
      )
      await advance(0)
    } else if (state === 'help') {
      const help = document.querySelector<HTMLButtonElement>('[aria-label="一键新建说明"]')!
      help.scrollIntoView({ block: 'nearest' })
      await advance(0)
      help.click()
    }
    await flush()
    const surface = document.querySelector(state === 'members' ? '.new-camp-member-grid' : state === 'help' ? '[role="tooltip"]' : '.new-camp-dialog')!
    check(surface, `Missing new conversation ${state} capture in ${theme}; focus=${document.activeElement?.outerHTML}`)
    const bounds = surface.getBoundingClientRect()
    check(bounds.left >= 0 && bounds.right <= window.innerWidth, 'New conversation overlays stay inside the viewport')
    check(bounds.top >= 0 && bounds.bottom <= window.innerHeight, 'New conversation overlays remain vertically visible')
    return { width: window.innerWidth, height: window.innerHeight }
  },
  async capture(theme: string, state = 'loading') {
    appearanceTheme = theme === 'night' ? 'night' : 'day'
    document.documentElement.dataset.theme = appearanceTheme
    if (state === 'local-error') {
      await reset(null)
      localSession.reject(new Error('Private local preference failure'))
    } else {
      await reset()
      if (state === 'blocked') {
        publish({ fullCoreState: 'blocked', capabilities: { ...supervisor.capabilities, fullCoreRetry: true },
          lastError: { code: 'authority_contract_changed', message: 'migration schema /private/fixture.sqlite', retryable: false, details: {} } })
      }
    }
    document.documentElement.dataset.theme = theme
    await flush()
    if (state === 'loading') pageFrame('camp', true)
    if (state === 'local-error') recoveryFrame('location')
    if (state === 'blocked') {
      const recoveryMark = document.querySelector<SVGElement>('.bootstrap-shell-mark[data-brand-mark="horizon"]')
      check(recoveryMark?.querySelectorAll('path').length === 2, 'The recovery shell uses the shared Rovai mark')
      const { width, height } = recoveryMark.getBoundingClientRect()
      check(width === 20 && height === 20 && getComputedStyle(recoveryMark).backgroundColor === 'rgba(0, 0, 0, 0)',
        'The recovery mark is 20px with a transparent background')
    }
    check(document.documentElement.scrollWidth <= window.innerWidth, 'Startup recovery must not overflow horizontally')
    if (state !== 'loading') {
      check(document.body.textContent?.includes('暂时无法打开会话'), 'Failure capture keeps the same product title')
      check(document.body.textContent?.includes('导出诊断'), 'Failure capture retains diagnostics')
    }
    noAuthority()
    const loading = document.querySelector<HTMLElement>('.startup-loading-canvas')
    const mark = document.querySelector<SVGElement>('.startup-loading-mark')
    if (state === 'loading') {
      check(now === 0, 'Loading screenshots must capture the initial frame without advancing timers')
      check(loading && mark, 'Loading capture must include the full-window brand canvas')
      const expectedSurface = theme === 'night' ? 'rgb(24, 29, 33)' : 'rgb(255, 255, 255)'
      check(getComputedStyle(loading).backgroundColor === expectedSurface,
        `Loading canvas must use the ${theme} solid surface`)
    }
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      animation: mark ? getComputedStyle(mark).animationName : 'none'
    }
  }
} })

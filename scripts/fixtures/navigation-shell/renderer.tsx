import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { NavigationShell } from '../../../apps/desktop/src/renderer/src/NavigationShell'
import { MobileConversationDrawer, MobileLayoutProvider, useMobileViewport } from '../../../apps/desktop/src/renderer/src/MobileLayout'
import { AppHeader } from '../../../apps/desktop/src/renderer/src/AppHeader'
import { WindowsApplicationMenu } from '../../../apps/desktop/src/renderer/src/WindowsApplicationMenu'
import { ThreadNavigation, type NavigationRowReveal } from '../../../apps/desktop/src/renderer/src/ThreadNavigation'
import { ThreadInterruptionAttentionContext, useThreadInterruptionAttention } from '../../../apps/desktop/src/renderer/src/thread-interruption-attention'
import { createDesktopNavigation, type NavigationTarget } from '../../../apps/desktop/src/renderer/src/desktop-navigation'
import { WindowDragStrip } from '../../../apps/desktop/src/renderer/src/App'
import { navigationThreadReadState } from '../../../apps/desktop/src/renderer/src/navigation-unread'
import { navigationWithProjectDirectories } from '../../../apps/desktop/src/renderer/src/new-conversation-preferences'
import { EMPTY_SNAPSHOT, moveProjectKey } from '../../../apps/desktop/src/shared/navigation-preferences-model'
import { createNavigationWindowReader, type NavigationGroupLimits } from '../../../apps/desktop/src/renderer/src/navigation-window-reader'
import { browserPreferences } from '../../../apps/web/src/preferences'
import type { ConsoleClient } from '../../../apps/web/src/client'
import type { NavigationThreadItem, NavigationPin, NavigationSnapshot, NavigationSnapshotRequest, NavigationProjectMove, NotificationThreadAttention } from '@contracts'
import '../../../apps/desktop/src/renderer/src/styles.css'
import '../../../apps/web/src/styles.css'
import '../../../apps/web/src/mobile.css'

const noop = (): void => undefined
const navigationListeners = new Set<(direction: 'back' | 'forward') => void>()
const actions: string[] = []
const newConversation = (): void => { actions.push('new-chat') }
const preferences = browserPreferences('navigation-shell-fixture', { request: async () => undefined } as unknown as ConsoleClient).preferences.navigationPreferences
Object.assign(window, { rovai: { platform: 'win32', clipboard: { write: async ({ text }: { text: string }) => { actions.push('clipboard:' + text) } }, windowControls: {
  popupApplicationMenu: async () => undefined,
  onNavigationRequested: (listener: (direction: 'back' | 'forward') => void) => {
    navigationListeners.add(listener)
    return () => navigationListeners.delete(listener)
  }
} } })
let renders = 0
const pinnedCamp = {
  id: 'rvcamp_01h47kvsy5fk1shh6w1g60eec0', title: '置顶对话', activationState: 'active', projectPath: '/fixture/quick-chat',
  projectBindingKind: 'quick_chat', defaultLead: null, marker: 'unread_completed',
  lastActivityAt: '2026-09-17T00:00:02Z', lastActivityGlobalSequence: 2,
  latestCompletionGlobalSequence: 2, version: 1
} satisfies NavigationThreadItem
const ordinaryCamp = {
  ...pinnedCamp, id: 'rvcamp_01h47kvsy5fk1shh6w1g60eec1', title: '普通对话', marker: 'none',
  lastActivityAt: '2026-09-17T00:00:01Z', lastActivityGlobalSequence: 1,
  latestCompletionGlobalSequence: 0
} satisfies NavigationThreadItem
const runningCamp = {
  ...pinnedCamp, id: 'rvcamp_01h47kvsy5fk1shh6w1g60eec2', title: '会话 sidecar 交互优化与实现',
  projectBindingKind: 'directory', projectPath: '/fixture/rovai-ai', marker: 'loading', lastSeenGlobalSequence: 0
} satisfies NavigationThreadItem
const navigationSnapshot = {
  schemaVersion: 3,
  throughGlobalSequence: 2,
  quickChat: { totalCount: 2, recentThreads: [pinnedCamp, ordinaryCamp] },
  projects: [{ projectKey: 'directory:/fixture/rovai-ai', name: 'rovai-ai', projectPath: '/fixture/rovai-ai',
    lastActivityAt: runningCamp.lastActivityAt, lastActivityGlobalSequence: 2, totalCount: 1, recentThreads: [runningCamp] }]
} satisfies NavigationSnapshot
const navigationPins = [{
  kind: 'camp', targetKey: pinnedCamp.id, pinnedAt: '2026-09-17T00:00:03Z'
}] satisfies NavigationPin[]
const paginationReads: NavigationSnapshotRequest[] = []
const paginationErrors: string[] = []
// Attention covers rows outside the navigation window, including the sixth row before Show more.
const paginationAttention: NotificationThreadAttention[] = [
  { threadId: runningCamp.id + '-5', groupKey: 'directory:/fixture/rovai-ai', missionId: null,
    pendingApproval: true, pendingQuestion: false, unreadFailure: false, unreadSingleChat: null },
  { threadId: runningCamp.id + '-6', groupKey: 'directory:/fixture/rovai-ai', missionId: null,
    pendingApproval: false, pendingQuestion: false, unreadFailure: true, unreadSingleChat: null },
  { threadId: ordinaryCamp.id + '-5', groupKey: null, missionId: null,
    pendingApproval: false, pendingQuestion: false, unreadFailure: false,
    unreadSingleChat: { conversationId: 'c', agentId: 'a', agentDisplayName: 'A', agentRunId: 'r' } }
]
let paginationTitleVersion = 0
let holdPaginationRead = false
let releasePaginationRead: ((fail: boolean) => void) | undefined
function paginationSnapshot(request: NavigationSnapshotRequest): NavigationSnapshot {
  const group = (key: string, base: NavigationThreadItem) => ({
    totalCount: 28,
    runningThreadCount: base.marker === 'loading' ? 1 : 0,
    unreadThreadCount: base.id === runningCamp.id ? 1 : 0,
    recentThreads: Array.from({ length: Math.min(28, request.groupLimits?.[key] ?? 5) }, (_, index) => ({
      ...base, id: index === 0 ? base.id : `${base.id}-${index}`,
      marker: index === 5 ? base.marker : 'none' as const,
      latestCompletionGlobalSequence: index === 5 && base.id === runningCamp.id ? 2 : 0,
      title: `分页 ${paginationTitleVersion} · ${index + 1}`
    }))
  })
  return {
    schemaVersion: 3, throughGlobalSequence: paginationTitleVersion + 2,
    quickChat: group('quick-chat', ordinaryCamp),
    projects: [
      { ...navigationSnapshot.projects[0], ...group('directory:/fixture/rovai-ai', runningCamp) },
      { ...navigationSnapshot.projects[0], projectKey: 'directory:/fixture/pinned', projectPath: '/fixture/pinned',
        name: '置顶项目', ...group('directory:/fixture/pinned', { ...runningCamp, id: 'pinned-project-thread', projectPath: '/fixture/pinned' }) }
    ].filter(project => !request.groupKeys || request.groupKeys.includes(project.projectKey))
  }
}
function Content(): React.JSX.Element { renders++; return <div style={{ paddingTop: 60 }}><textarea aria-label="保留的草稿" defaultValue="未发送内容" /></div> }
const hostOrderKey = 'fixture.host-project-order'
const defaultOrder = ['/fixture/rovai-ai', '/b', '/c', '/d'].map(path => 'directory:' + path)
const readHostOrder = (): string[] => JSON.parse(localStorage.getItem(hostOrderKey) ?? 'null') ?? defaultOrder

function Fixture(): React.JSX.Element {
  const [pagination, setPagination] = useState<{ snapshot: NavigationSnapshot; limits: NavigationGroupLimits } | null>(null)
  const attention = useThreadInterruptionAttention(!!pagination, [], { threadId: null, visible: false }, pagination)
  const paginationReader = useMemo(() => createNavigationWindowReader(async request => {
    paginationReads.push(request)
    const snapshot = paginationSnapshot(request)
    if (holdPaginationRead) {
      holdPaginationRead = false
      await new Promise<void>((resolve, reject) => {
        releasePaginationRead = fail => {
          releasePaginationRead = undefined
          if (fail) reject(new Error('Obsolete pagination read failed'))
          else resolve()
        }
      })
    }
    return snapshot
  }, (snapshot, limits) => setPagination({ snapshot, limits }), {
    readThreads: async () => ({ throughGlobalSequence: 2, groupKeys: [], threads: [] })
  }), [])
  useEffect(() => () => paginationReader.dispose(), [paginationReader])
  const [folderOrderFixture, setFolderOrderFixture] = useState(false)
  const [savedPreferences, setSavedPreferences] = useState(EMPTY_SNAPSHOT)
  const [hostOrder, setHostOrder] = useState(readHostOrder)
  const moveFolder = useCallback((move: NavigationProjectMove) => {
    if (move.section === 'pinned') return preferences.moveProject(move)
    const next = moveProjectKey(readHostOrder(), move)
    localStorage.setItem(hostOrderKey, JSON.stringify(next))
    setHostOrder(next)
  }, [])
  useEffect(() => {
    const update = (event: StorageEvent) => { if (event.key === hostOrderKey) setHostOrder(readHostOrder()) }
    window.addEventListener('storage', update)
    return () => window.removeEventListener('storage', update)
  }, [])
  const { threadReadStates } = savedPreferences
  const [running, setRunning] = useState(true)
  const [draft, setDraft] = useState(false)
  const [pins, setPins] = useState<NavigationPin[]>(navigationPins)
  const [pinSaveFailed, setPinSaveFailed] = useState(false)
  const [visit, setVisit] = useState<{ id: string; reveal: NavigationRowReveal } | null>(null)
  const [longLabels, setLongLabels] = useState(false)
  useEffect(() => {
    void preferences.get().then(setSavedPreferences)
    return preferences.onChanged(setSavedPreferences)
  }, [])
  const [settings, setSettings] = useState(false)
  const [browser, setBrowser] = useState(false)
  const mobile = useMobileViewport(browser)
  const drawerTrigger = useRef<HTMLButtonElement>(null)
  const drawerScroll = useRef(0)
  const [target, setTarget] = useState<NavigationTarget>({ kind: 'quick_chat' })
  const navigation = useMemo(() => {
    const value = createDesktopNavigation(async (next, transaction) => {
      if (transaction.commit()) { setTarget(next); setSettings(next.kind === 'settings') }
    })
    value.reset({ kind: 'quick_chat' })
    return value
  }, [])
  const [platform, setPlatform] = useState<'win32' | 'darwin'>('win32')
  const [disabled, setDisabled] = useState(false)
  document.documentElement.dataset.rovaiPlatform = browser ? 'browser' : platform
  document.documentElement.dataset.rovaiSurface = browser ? 'web' : 'desktop'
  const searchSnapshot = pagination?.snapshot ?? {
    ...navigationSnapshot,
    quickChat: draft ? { totalCount: 1, recentThreads: [pinnedCamp] } : navigationSnapshot.quickChat,
    projects: navigationSnapshot.projects.map(project => ({ ...project,
      name: longLabels ? 'Rovai AI 长期协作工作区与菜单栏交互完整项目名称' : project.name,
      recentThreads: [{ ...runningCamp, title: longLabels
        ? '会话长标题在侧栏和搜索结果中只做末尾透明度淡出，切换宽度与短名称后重新判断是否需要截断'
        : runningCamp.title, marker: running ? 'loading' as const : 'none' as const }] }))
  }
  Object.assign(window.rovai, { request: async (method: string, { query }: { query?: string } = {}) => {
    if (method === 'notifications.threadAttention') return paginationAttention
    const base = { schemaVersion: 1, throughGlobalSequence: 2, query }
    if (method === 'navigation.searchMessages') return { ...base, items: [], nextCursor: null }
    if (method !== 'navigation.search') throw new Error('Unexpected fixture request: ' + method)
    const rows = [...searchSnapshot.projects.flatMap(project => project.recentThreads), ...searchSnapshot.quickChat.recentThreads]
    return { ...base, items: rows.map(thread => ({ kind: 'thread', mission: null, match: null,
      thread, lastActivityAt: thread.lastActivityAt })), truncated: false }
  } })
  Object.assign(window, { navigationTest: {
    renders: () => renders, setSettings, setPlatform, setDisabled, setBrowser, navigation, target, actions, setRunning, setLongLabels,
    startPagination: () => paginationReader.refresh('explicit'), paginationReads, paginationErrors,
    paginationLimits: pagination?.limits,
    holdPaginationRead: () => { holdPaginationRead = true },
    releasePaginationRead: (fail: boolean) => releasePaginationRead?.(fail),
    revisePaginationTitles: () => { paginationTitleVersion++ },
    threadReadStates, preferences, setFolderOrderFixture, setDraft, setPinSaveFailed,
    visit: (id: string) => setVisit({ id, reveal: { status: 'pending' } }),
    hostOrder: readHostOrder, moveFolder,
    hostNavigation: (direction: 'back' | 'forward') => navigationListeners.forEach(listener => listener(direction)),
    hostListenerCount: () => navigationListeners.size,
    settle: () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 150))))
  } })
  const sidebar = <ThreadInterruptionAttentionContext.Provider value={attention}>
    <ThreadNavigation platform={platform} view={settings ? 'settings' : visit || draft ? 'camp' : 'compose'} state="ready"
      navigation={folderOrderFixture
        ? navigationWithProjectDirectories(searchSnapshot, { revision: 0, removedProjectPaths: [], projects: hostOrder.map(key => ({ projectPath: key.slice('directory:'.length), name: null })) })
        : searchSnapshot}
      projectOrdering={folderOrderFixture ? { projectPaths: hostOrder.map(key => key.slice('directory:'.length)), pinnedProjectOrder: savedPreferences.pinnedProjectOrder, move: moveFolder } : undefined}
      groupLimits={pagination?.limits} onGroupLimitChange={pagination ? paginationReader.resizeGroup : undefined}
      pins={folderOrderFixture ? savedPreferences.pins : pagination ? [{ kind: 'project', targetKey: 'directory:/fixture/pinned', pinnedAt: '' }] : pins}
      openedNavigationRow={draft ? { ...ordinaryCamp, activationState: 'pending' } : undefined}
      activeThreadId={draft ? ordinaryCamp.id : visit?.id ?? (pagination ? runningCamp.id : pinnedCamp.id)} activeRowReveal={visit?.reveal} pendingMemoryCount={0} threadReadStates={threadReadStates}
      onNewConversation={newConversation} onMembers={noop} onMemory={noop} onSettings={() => setSettings(true)} onSettingsBack={() => setSettings(false)}
      onCreateInProject={() => { actions.push('new-chat') }} onRenameProject={async () => undefined}
      onTogglePin={async (kind, targetKey) => {
        if (pinSaveFailed) return false
        setPins(previous => previous.some(pin => pin.kind === kind && pin.targetKey === targetKey)
          ? previous.filter(pin => pin.kind !== kind || pin.targetKey !== targetKey)
          : [...previous, { kind, targetKey, pinnedAt: new Date().toISOString() }])
        return true
      }}
      onOpenProject={noop} onThread={() => { actions.push('open-thread') }} onRemoveProject={async () => undefined} onRename={async () => undefined} onDelete={async thread => { actions.push('delete:' + thread.id) }}
      onError={error => { if (pagination) paginationErrors.push(String(error)); else throw error }}
      onRevealProject={browser ? undefined : async project => { actions.push('reveal:' + project.projectPath) }}
      onProjectPathCopied={() => { actions.push('copied-path') }}
      onSetThreadUnread={async (thread, unread) => { await preferences.setThreadReadState(thread.id, navigationThreadReadState(thread, unread, threadReadStates[thread.id])) }} />
  </ThreadInterruptionAttentionContext.Provider>
  if (mobile) return <MobileLayoutProvider value>
    <MobileConversationDrawer open onOpenChange={noop} triggerRef={drawerTrigger} scrollPosition={drawerScroll}>
      {sidebar}
    </MobileConversationDrawer>
  </MobileLayoutProvider>
  return <><WindowsApplicationMenu /><NavigationShell platform={platform} browser={browser} disabled={disabled} settings={settings} navigation={navigation}
    onNewConversation={newConversation} nativeWindowControls={browser ? undefined : window.rovai.windowControls}>
    {sidebar}
    {browser && !settings
      ? <AppHeader threadTitle={ordinaryCamp.title} contextLabel={null} thread={null} onFocusApprovals={noop} />
      : <WindowDragStrip page={settings ? 'settings' : 'compose'} />}
    <main className={`content task-content ${settings ? 'settings-content' : 'compose-content'}`}><Content /></main>
  </NavigationShell></>
}
createRoot(document.getElementById('root')!).render(<Fixture />)

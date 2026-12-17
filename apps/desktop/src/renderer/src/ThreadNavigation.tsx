import { BusyLabel } from './BusyLabel'
import { useClosingSnapshot } from './use-closing-snapshot'
import { MoreMenuIcon, SidebarMenuIcon, type SidebarMenuIconKind } from './SidebarMenuIcon'
import { RovaiBrandMark } from './RovaiBrandMark'
import { TeamGlyph } from './MissionDefinitionEditor'
import { useShortcutAction, useShortcutLabel, useShortcuts } from './ShortcutProvider'
import { useThreadClient } from './camp-client'
import { useMobileLayout } from './MobileLayout'
import { useNavigationPressMenu } from './useNavigationPressMenu'
import { useProjectFolderDrag } from './use-project-folder-drag'
import { orderedPinnedProjects } from '../../shared/navigation-preferences-model'
import { navigationGroupStatus, navigationThreadHasNewReply } from './navigation-unread'
import { setNavigationSectionCollapsed, useCollapsedNavigationSections, type NavigationSection } from './navigation-sections'
import { AttentionIcon, attentionSummary, markText, threadMark, type AttentionCounts, type AttentionMark } from './thread-attention'
import { useInterruptionAttention } from './thread-interruption-attention'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type JSX
} from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import type {
  AppUpdateSnapshot,
  NavigationPin,
  NavigationProjectMove,
  NavigationThreadItem,
  NavigationThreadReadState,
  NavigationThreadTarget,
  NavigationThreadGroup,
  NavigationSnapshot,
  NotificationThreadAttention,
  ProjectNavigationGroup,
  SettingsSection
} from '@contracts'
import {
  appUpdateBadgePresentation,
  type AppUpdateBadgePresentation
} from './app-update-presentation'
import { escapeHtml } from './structured-message-clipboard'
import { writeClipboardText } from './clipboard'
import {
  AppDialogBody,
  AppDialogContent,
  AppDialogFooter,
  AppDialogHeader
} from './AppDialog'
import { FOLDER_OPEN_PATH, FOLDER_PATH, NavigationIcon, type NavigationIconName } from './NavigationIcon'
import { MissionIcon } from './MissionIcon'
import {
  revealInFileManagerLabel,
  shouldHandlePrimaryShortcut
} from './renderer-platform'
import { allNavigationThreads } from './ui-model'
import { NavigationSearchPanel } from './NavigationSearchPanel'
import type { NavigationSearchRow } from './camp-navigation-search'
import { NavigationTitle } from './NavigationTitle'
import { formatThreadTitle, normalizeThreadTitle, THREAD_TITLE_MAX_SCALARS } from './camp-title'
import { ProjectRenameDialog } from './ProjectRenameDialog'
import { normalizeFailure, reportOperationFailure } from './operation-failure'
import { useNavigationCollapsed } from './NavigationShell'
import {
  NAVIGATION_INITIAL_VISIBLE_CAMPS,
  NAVIGATION_MORE_CAMPS_STEP,
  navigationGroupKey,
  type NavigationGroupLimits
} from './navigation-window-reader'
import { UiText, uiAttribute } from './interface-language'

export type NavigationSettingsSection = SettingsSection

/** One positioning request per visit, including across mobile drawer mounts. */
export interface NavigationRowReveal { status: 'pending' | 'expanding' | 'done' }

type NavigationAction = {
  kind: 'rename' | 'delete'
  thread: NavigationThreadItem
} | {
  kind: 'remove_project'
  project: ProjectNavigationGroup
} | {
  kind: 'archive_project'
  project: ProjectNavigationGroup
  count: number
} | null

export function campNavigationMenuLabels(pinned: boolean, unread = false): string[] {
  return [pinned ? uiAttribute('取消置顶') : uiAttribute('置顶'),
    unread ? uiAttribute('标记已读') : uiAttribute('标记未读'),
    uiAttribute('重命名'), uiAttribute('复制会话链接'), uiAttribute('分叉'), uiAttribute('导出'), uiAttribute('删除')]
}

export async function copyThreadLinkToClipboard(
  thread: Pick<NavigationThreadItem, 'id' | 'title' | 'channelSource'>,
  writeText: typeof writeClipboardText = writeClipboardText,
  firstRunThreadId: string | null = null
): Promise<void> {
  let copied = false
  try {
    const link = `rovai://thread/${thread.id}`
    const title = escapeHtml(formatThreadTitle(thread, firstRunThreadId))
    copied = await writeText(link, `<a href="${escapeHtml(link)}">${title}</a>`)
  } catch {
    copied = false
  }
  if (!copied) throw new Error(uiAttribute('无法复制会话链接，请重试。'))
}

export function projectNavigationMenuLabels(pinned: boolean, platform: NodeJS.Platform = 'darwin'): string[] {
  return [uiAttribute('新建对话'), pinned ? uiAttribute('取消置顶项目') : uiAttribute('置顶项目'),
    uiAttribute('重命名'), revealInFileManagerLabel(platform),
    uiAttribute('复制项目路径'), uiAttribute('归档会话'), uiAttribute('移除项目')]
}

export function toggleNavigationGroup(groups: ReadonlySet<string>, groupKey: string): Set<string> {
  const next = new Set(groups)
  if (next.has(groupKey)) next.delete(groupKey)
  else next.add(groupKey)
  return next
}

export function activateProjectNavigationRow(
  onSelectProject: () => void,
  onToggleExpanded: () => void
): void {
  onSelectProject()
  onToggleExpanded()
}

export function navigationPaginationControls(
  visibleCount: number,
  hasMore: boolean
): { showMore: boolean; showCollapse: boolean } {
  return {
    showMore: hasMore,
    showCollapse: visibleCount > NAVIGATION_INITIAL_VISIBLE_CAMPS
  }
}

export function navigationGroupWindow(
  group: NavigationThreadGroup,
  limit: number,
  pinnedThreadIds: ReadonlySet<string>,
  activeRow?: NavigationThreadItem,
  pinnedInGroup = 0
): { threads: NavigationThreadItem[]; windowCount: number; hasMore: boolean } {
  const unpinned = group.recentThreads.filter(thread => !pinnedThreadIds.has(thread.id))
  const threads = unpinned.slice(0, limit)
  const windowCount = threads.length
  if (activeRow?.activationState === 'active' && group.totalCount > 0 && !activeRow.archivedAt && !pinnedThreadIds.has(activeRow.id)
    && !threads.some(thread => thread.id === activeRow.id)) threads.push(activeRow)
  const pinnedCount = Math.max(pinnedInGroup, group.recentThreads.length - unpinned.length)
  return {
    threads, windowCount,
    hasMore: threads.length < group.totalCount - pinnedCount
  }
}

type ProjectOrdering = {
  projectPaths: readonly string[]
  pinnedProjectOrder: readonly string[]
  move(request: NavigationProjectMove): void
}

type ProjectMoveActions = { up?: () => void; down?: () => void }

function projectMoveActions(projects: ProjectNavigationGroup[], registered: Set<string>, section: NavigationProjectMove['section'], ordering?: ProjectOrdering) {
  const actions = new Map<string, ProjectMoveActions>()
  if (!ordering) return actions
  const keys = projects.filter(project => registered.has(project.projectPath)).map(project => project.projectKey)
  keys.forEach((projectKey, index) => {
    const before = (beforeProjectKey: string | null) => ordering.move({ section, projectKey, beforeProjectKey })
    actions.set(projectKey, {
      up: index > 0 ? () => before(keys[index - 1]) : undefined,
      down: index + 1 < keys.length ? () => before(keys[index + 2] ?? null) : undefined
    })
  })
  return actions
}

export function ThreadNavigation({
  navigationId = 'global-navigation',
  settingsNavigation,
  footer,
  view,
  state,
  disabled = false,
  navigation,
  projectListRead,
  groupLimits = {},
  onGroupLimitChange = async () => undefined,
  activeThreadId,
  openedNavigationRow,
  activeRowReveal,
  canLocateActiveRow = true,
  firstRunThreadId = null,
  openingThreadId = null,
  currentProjectKey = 'quick-chat',
  shellOnlyProjectPath = null,
  creatingConversation = false,
  pins = [],
  projectOrdering,
  pinnedThreadItems = [],
  pinReadIssue,
  onRetryPins,
  threadReadStates = {},
  onSetThreadUnread,
  onRevealProject,
  onProjectPathCopied = () => undefined,
  platform = 'darwin',
  settingsSection = 'general',
  updateSnapshot = null,
  onNewConversation,
  onMembers,
  onTeams = () => undefined,
  onAutomations = () => undefined,
  onMissions = () => undefined,
  missionAttention = { waiting: 0, failed: 0, unread: 0 },
  onMemory,
  pendingMemoryCount,
  onSettings,
  onOpenUpdates = () => undefined,
  onSettingsSectionChange = () => undefined,
  onSettingsBack = () => undefined,
  onOpenProject,
  onSelectProject = () => undefined,
  onCreateInProject = () => undefined,
  onThread,
  onSearchResult,
  searchProjectPaths,
  onTogglePin = async () => false,
  onRemoveProject,
  onArchiveProjectThreads,
  onNotify,
  onRenameProject,
  onConfigureProjectDefault,
  onThreadLinkCopyResult,
  onExportThread,
  onForkThread,
  forkBusy = false,
  onArchive,
  onRename,
  onDelete,
  onThreadUnavailable,
  onError
}: {
  navigationId?: string
  settingsNavigation?: React.ReactNode
  footer?: React.ReactNode
  view: 'compose' | 'camp' | 'members' | 'teams' | 'automations' | 'missions' | 'memory' | 'settings'
  state: 'loading' | 'ready' | 'error'
  disabled?: boolean
  navigation: NavigationSnapshot | null
  projectListRead?: { issue: string | null; retrying: boolean; onRetry(): void }
  groupLimits?: NavigationGroupLimits
  onGroupLimitChange?(groupKey: string, limit: number): Promise<void>
  activeThreadId: string | null
  openedNavigationRow?: NavigationThreadItem | null
  activeRowReveal?: NavigationRowReveal
  canLocateActiveRow?: boolean
  firstRunThreadId?: string | null
  openingThreadId?: string | null
  currentProjectKey?: string
  shellOnlyProjectPath?: string | null
  creatingConversation?: boolean
  pins?: NavigationPin[]
  projectOrdering?: ProjectOrdering
  pinnedThreadItems?: NavigationThreadItem[]
  pinReadIssue?: string | null
  onRetryPins?(): Promise<void>
  threadReadStates?: Record<string, NavigationThreadReadState>
  onSetThreadUnread?(thread: NavigationThreadItem, unread: boolean): Promise<void>
  onRevealProject?(project: ProjectNavigationGroup): Promise<void>
  onProjectPathCopied?(): void
  platform?: NodeJS.Platform
  settingsSection?: NavigationSettingsSection
  updateSnapshot?: AppUpdateSnapshot | null
  onNewConversation(): void
  onMembers(): void
  onTeams?(): void
  onAutomations?(): void
  onMissions?(): void
  missionAttention?: AttentionCounts
  onMemory(): void
  pendingMemoryCount: number
  onSettings(): void
  onOpenUpdates?(): void
  onSettingsSectionChange?(section: NavigationSettingsSection): void
  onSettingsBack?(): void
  onOpenProject(): void
  onSelectProject?(project: ProjectNavigationGroup | null): void
  onCreateInProject?(project: ProjectNavigationGroup | null): void
  onThread(thread: NavigationThreadTarget): void
  onSearchResult?(row: NavigationSearchRow): void
  searchProjectPaths?: readonly string[]
  onTogglePin?(kind: NavigationPin['kind'], targetKey: string, thread?: NavigationThreadItem): Promise<boolean>
  onRenameProject?(project: ProjectNavigationGroup, name: string | null): Promise<void>
  onConfigureProjectDefault?(project: ProjectNavigationGroup): void
  onRemoveProject(project: ProjectNavigationGroup): Promise<void>
  onArchiveProjectThreads?(project: ProjectNavigationGroup): Promise<boolean>
  onNotify?(message: string): void
  onThreadLinkCopyResult?(failure: string | null): void
  onExportThread?(thread: NavigationThreadItem): void
  onForkThread?(thread: NavigationThreadItem): void
  forkBusy?: boolean
  onRename(thread: NavigationThreadItem, title: string): Promise<void>
  onArchive?(thread: NavigationThreadItem): Promise<void>
  onDelete(thread: NavigationThreadItem): Promise<void>
  onThreadUnavailable?(thread: NavigationThreadItem, message: string): void
  onError(error: unknown): void
}): JSX.Element {
  const client = useThreadClient()
  const mobile = useMobileLayout()
  const collapsed = useNavigationCollapsed()
  const navigationCollapsed = !mobile && collapsed
  const settingsSidebar = view === 'settings' && !mobile
  const navigationScroll = useRef<HTMLDivElement>(null)
  useProjectFolderDrag(navigationScroll, disabled || settingsSidebar || navigationCollapsed ? undefined : projectOrdering?.move)
  const [collapsedProjectGroups, setCollapsedProjectGroups] = useState<Set<string>>(() => new Set())
  const collapsedSections = useCollapsedNavigationSections()
  const attention = useInterruptionAttention()
  const missionSummary = attentionSummary(missionAttention)
  const factsByGroup = new Map<string, NotificationThreadAttention[]>()
  for (const fact of attention?.threads.values() ?? []) {
    if (fact.missionId) continue
    const key = fact.groupKey ?? 'quick-chat'
    const facts = factsByGroup.get(key) ?? []
    facts.push(fact)
    factsByGroup.set(key, facts)
  }
  const [loadingGroups, setLoadingGroups] = useState<Set<string>>(() => new Set())
  const [action, setAction] = useState<NavigationAction>(null)
  const [renameTitle, setRenameTitle] = useState('')
  const [actionIssue, setActionIssue] = useState<{ code: string | null; message: string } | null>(null)
  const [renameProject, setRenameProject] = useState<ProjectNavigationGroup | null>(null)
  const [actionBusy, setActionBusy] = useState(false)
  const normalizedRenameTitle = normalizeThreadTitle(renameTitle)
  const renameTitleLength = Array.from(normalizedRenameTitle).length
  const renameTooLong = renameTitleLength > THREAD_TITLE_MAX_SCALARS
  const renameInvalid = renameTooLong || actionIssue?.code === 'camp.name_too_long'
  const renameIssue = renameTooLong ? uiAttribute('对话名称最多 80 个字符。') : actionIssue?.message
  const renameCanSubmit = !!normalizedRenameTitle && !renameInvalid && !actionBusy
  const actionOpen = action !== null
  const actionView = useClosingSnapshot(actionOpen, {
    action, actionBusy, actionIssue, renameTitle, renameCanSubmit,
    renameInvalid, renameIssue, renameTooLong, renameTitleLength
  })
  const { action: displayedAction, actionBusy: displayedBusy } = actionView
  const [paletteOpen, setPaletteOpen] = useState(false)
  const loadingGroupsRef = useRef<Set<string>>(new Set())
  const navigationThreads = useMemo(
    () => navigation ? allNavigationThreads(navigation) : [],
    [navigation]
  )
  const campById = useMemo(() => new Map(
    [...pinnedThreadItems, ...navigationThreads].map((thread) => [thread.id, thread])
  ), [navigationThreads, pinnedThreadItems])
  const projectByKey = useMemo(
    () => new Map((navigation?.projects ?? []).map((project) => [project.projectKey, project])),
    [navigation]
  )
  const pinnedThreadIds = useMemo(
    () => new Set(pins.filter((pin) => pin.kind === 'camp').map((pin) => pin.targetKey)),
    [pins]
  )
  const pinnedThreads = pins
    .filter((pin) => pin.kind === 'camp')
    .flatMap((pin) => campById.get(pin.targetKey) ?? [])
    .filter(thread => thread.activationState === 'active' && !thread.archivedAt)
  const pinnedKeys = orderedPinnedProjects(pins, projectOrdering?.pinnedProjectOrder ?? [])
  const pinnedProjects = pinnedKeys.flatMap(key => projectByKey.get(key) ?? [])
  const pinnedProjectKeys = new Set(pinnedKeys)
  const ordinaryProjects = (navigation?.projects ?? []).filter(project => !pinnedProjectKeys.has(project.projectKey))
  const registered = new Set(projectOrdering?.projectPaths)
  const pinnedMoves = projectMoveActions(pinnedProjects, registered, 'pinned', projectOrdering)
  const ordinaryMoves = projectMoveActions(ordinaryProjects, registered, 'projects', projectOrdering)
  const quickChatTotalCount = navigation?.quickChat.totalCount ?? 0
  const currentThreadId = view === 'camp' ? activeThreadId : null
  const activeRow = activeThreadId
    ? campById.get(activeThreadId) ?? (openedNavigationRow?.id === activeThreadId ? openedNavigationRow : undefined)
    : undefined
  const activeGroupKey = activeRow && !activeRow.archivedAt ? navigationGroupKey(activeRow) : null
  const pinsByGroup = new Map<string, NavigationThreadItem[]>()
  for (const thread of pinnedThreads) {
    const key = navigationGroupKey(thread)
    const rows = pinsByGroup.get(key)
    if (rows) rows.push(thread)
    else pinsByGroup.set(key, [thread])
  }
  const groupWindow = (key: string, group: NavigationThreadGroup) => {
    const pinned = pinsByGroup.get(key) ?? []
    const revealed = key === activeGroupKey && group.totalCount > 0 ? activeRow : undefined
    const page = navigationGroupWindow(group, groupLimits[key] ?? NAVIGATION_INITIAL_VISIBLE_CAMPS, pinnedThreadIds, revealed, pinned.length)
    const collapsed = collapsedProjectGroups.has(key)
    const displayed = collapsed ? pinned : [...pinned, ...page.threads]
    const status = navigationGroupStatus(group, displayed, revealed, threadReadStates, attention?.snapshots, factsByGroup.get(key))
    return { ...page, status }
  }
  const quickChatWindow = groupWindow('quick-chat', navigation?.quickChat ?? { recentThreads: [], totalCount: 0 })
  // The project used for new conversations can differ from the one being read.
  const currentConversationProject = view === 'compose' || view === 'camp' ? currentProjectKey : null
  let highlightedProjectKey = currentConversationProject
  const activeSection = activeRow && activeGroupKey
    ? (pinnedThreadIds.has(activeRow.id) || pinnedProjectKeys.has(activeGroupKey) ? 'pinned' : 'projects')
    : null
  const sectionHighlighted = !mobile && activeSection && collapsedSections.has(activeSection) ? activeSection : null
  if (!mobile && activeRow && activeGroupKey) {
    const group = activeGroupKey === 'quick-chat' ? navigation?.quickChat : projectByKey.get(activeGroupKey)
    if (sectionHighlighted || pinnedThreadIds.has(activeRow.id)) {
      highlightedProjectKey = null
    } else if (group && groupWindow(activeGroupKey, group).threads.some(thread => thread.id === activeRow.id)) {
      highlightedProjectKey = collapsedProjectGroups.has(activeGroupKey) ? activeGroupKey : null
    }
  }
  const updateBadge = appUpdateBadgePresentation(updateSnapshot)
  const managed = Boolean(useShortcuts())
  const jumpLabel = useShortcutLabel('jump', platform)
  const searchLabel = uiAttribute('搜索')
  useShortcutAction('jump', () => setPaletteOpen(open => !open), !disabled)

  useEffect(() => {
    if (disabled || managed) return undefined
    const onKeyDown = (event: KeyboardEvent): void => {
      if (shouldHandlePrimaryShortcut(platform, event, 'K')) {
        event.preventDefault()
        setPaletteOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [disabled, platform, managed])

  const showMore = async (groupKey: string): Promise<void> => {
    if (loadingGroupsRef.current.has(groupKey)) return
    loadingGroupsRef.current = new Set(loadingGroupsRef.current).add(groupKey)
    setLoadingGroups(new Set(loadingGroupsRef.current))
    try {
      const currentLimit = groupLimits[groupKey] ?? NAVIGATION_INITIAL_VISIBLE_CAMPS
      await onGroupLimitChange(groupKey, currentLimit + (mobile ? NAVIGATION_INITIAL_VISIBLE_CAMPS : NAVIGATION_MORE_CAMPS_STEP))
    } catch (error) {
      onError(error)
    } finally {
      const nextLoading = new Set(loadingGroupsRef.current)
      nextLoading.delete(groupKey)
      loadingGroupsRef.current = nextLoading
      setLoadingGroups(new Set(nextLoading))
    }
  }

  const collapseGroupThreads = (groupKey: string): void => {
    void onGroupLimitChange(groupKey, NAVIGATION_INITIAL_VISIBLE_CAMPS).catch(onError)
  }

  const toggleProjectGroup = (groupKey: string): void => {
    setCollapsedProjectGroups((current) => toggleNavigationGroup(current, groupKey))
    if (collapsedProjectGroups.has(groupKey)
      || loadingGroupsRef.current.has(groupKey)
      || (groupLimits[groupKey] ?? NAVIGATION_INITIAL_VISIBLE_CAMPS) > NAVIGATION_INITIAL_VISIBLE_CAMPS) {
      collapseGroupThreads(groupKey)
    }
  }

  // Ignore the drawer's initial restoration. A subsequent scroll while the
  // row read is pending belongs to the user (including keys and scrollbar drag).
  useEffect(() => {
    const list = navigationScroll.current
    if (!activeThreadId || !activeRowReveal || !list) return
    const initialTop = list.scrollTop
    const onScroll = (): void => { if (list.scrollTop !== initialTop) activeRowReveal.status = 'done' }
    list.addEventListener('scroll', onScroll)
    return () => list.removeEventListener('scroll', onScroll)
  }, [activeRowReveal, activeThreadId])

  // A row read or an expanded group may arrive in a later commit.
  useEffect(() => {
    if (!activeRowReveal || activeRowReveal.status === 'done' || !activeThreadId) return
    if (navigationCollapsed) {
      activeRowReveal.status = 'done'
      return
    }
    const list = navigationScroll.current
    if (!canLocateActiveRow || !activeGroupKey || !list?.clientHeight) return
    const row = list.querySelector<HTMLElement>('.camp-nav-row.selected')
    if (row) {
      activeRowReveal.status = 'done'
      const bounds = list.getBoundingClientRect()
      const target = row.getBoundingClientRect()
      if (target.top < bounds.top) list.scrollTop += target.top - bounds.top
      else if (target.bottom > bounds.bottom) list.scrollTop += target.bottom - bounds.bottom
    } else if (activeRowReveal.status === 'pending' && activeSection && collapsedSections.has(activeSection)) {
      setNavigationSectionCollapsed(activeSection, false)
    } else if (activeRowReveal.status === 'pending' && !pinnedThreadIds.has(activeThreadId)
      && collapsedProjectGroups.has(activeGroupKey) && (activeGroupKey === 'quick-chat' || projectByKey.has(activeGroupKey))) {
      activeRowReveal.status = 'expanding'
      toggleProjectGroup(activeGroupKey)
    }
  })

  const cancelRowReveal = (): void => { if (activeRowReveal) activeRowReveal.status = 'done' }

  const togglePin = async (
    kind: NavigationPin['kind'],
    targetKey: string,
    thread?: NavigationThreadItem
  ): Promise<void> => {
    const wasPinned = kind === 'camp' ? pinnedThreadIds.has(targetKey) : pinnedProjectKeys.has(targetKey)
    if (await onTogglePin(kind, targetKey, thread)) {
      const inPinnedProject = thread && pinnedProjectKeys.has(navigationGroupKey(thread))
      setNavigationSectionCollapsed(!wasPinned || inPinnedProject ? 'pinned' : 'projects', false)
    }
  }

  const sectionHeading = (section: NavigationSection, label: string, addProject?: JSX.Element) => {
    const collapsed = collapsedSections.has(section)
    const selected = sectionHighlighted === section
    return <div className="sidebar-group-title navigation-section-title" data-highlighted={selected || undefined}>
      <button type="button" className="navigation-section-toggle" aria-expanded={!collapsed}
        aria-current={selected && currentThreadId ? 'page' : undefined}
        aria-description={selected && activeRow ? uiAttribute('所选会话：{0}', formatThreadTitle(activeRow, firstRunThreadId)) : undefined}
        onClick={() => { cancelRowReveal(); setNavigationSectionCollapsed(section, !collapsed) }}>
        <span id={`${section}-heading`}>{label}</span><NavigationIcon name="chevron-down" />
      </button>
      {addProject}
    </div>
  }

  const copyThreadLink = async (thread: NavigationThreadItem): Promise<void> => {
    try {
      await copyThreadLinkToClipboard(thread, writeClipboardText, firstRunThreadId)
    } catch (error) {
      if (onThreadLinkCopyResult && error instanceof Error) onThreadLinkCopyResult(error.message)
      else onError(error)
      return
    }
    onThreadLinkCopyResult?.(null)
  }

  const copyProjectPath = async (project: ProjectNavigationGroup): Promise<void> => {
    try {
      if (!await writeClipboardText(project.projectPath)) throw new Error(uiAttribute('无法复制项目路径，请重试。'))
      onProjectPathCopied()
    } catch (error) { onError(error) }
  }

  const setThreadUnread = (thread: NavigationThreadItem, unread: boolean): void => {
    void onSetThreadUnread?.(thread, unread).catch(onError)
  }

  const openAction = (kind: 'rename' | 'delete' | 'archive', thread: NavigationThreadItem): void => {
    if (kind === 'archive') {
      void onArchive?.(thread).catch(onError)
      return
    }
    setAction({ kind, thread })
    setRenameTitle(thread.title)
    setActionIssue(null)
  }

  const openProjectRemoval = (project: ProjectNavigationGroup): void => {
    setAction({ kind: 'remove_project', project })
  }

  const openProjectArchive = async (project: ProjectNavigationGroup): Promise<void> => {
    try {
      const { count } = await client.request<{ count: number }>('threads.archive.projectCount', { projectPath: project.projectPath })
      if (count === 0) {
        onNotify?.(uiAttribute('没有可归档的会话'))
        return
      }
      setAction({ kind: 'archive_project', project, count })
    } catch (error) { onError(error) }
  }

  const closeAction = (): void => {
    if (actionBusy) return
    setAction(null)
  }

  const showThreadActionFailure = (operation: 'thread.rename' | 'thread.delete', thread: NavigationThreadItem, error: unknown): void => {
    const feedback = reportOperationFailure(operation, error, { presentation: 'detail' })
    if (feedback.outcome === 'gone' && onThreadUnavailable) {
      setAction(null)
      onThreadUnavailable(thread, feedback.message)
      return
    }
    setActionIssue({ code: normalizeFailure(error).code, message: feedback.message })
  }

  const submitRename = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (!action || action.kind !== 'rename' || !renameCanSubmit) return
    setActionBusy(true)
    setActionIssue(null)
    try {
      await onRename(action.thread, normalizedRenameTitle)
      setAction(null)
    } catch (error) {
      showThreadActionFailure('thread.rename', action.thread, error)
    } finally {
      setActionBusy(false)
    }
  }

  const confirmDelete = async (): Promise<void> => {
    if (!action || action.kind !== 'delete' || actionBusy) return
    setActionBusy(true)
    setActionIssue(null)
    try {
      await onDelete(action.thread)
      setAction(null)
    } catch (error) {
      showThreadActionFailure('thread.delete', action.thread, error)
    } finally {
      setActionBusy(false)
    }
  }

  const confirmProjectAction = async (): Promise<void> => {
    if (!action || (action.kind !== 'remove_project' && action.kind !== 'archive_project') || actionBusy) return
    setActionBusy(true)
    try {
      if (action.kind === 'remove_project') await onRemoveProject(action.project)
      else if (!await onArchiveProjectThreads?.(action.project)) return
      setAction(null)
    } catch (error) {
      onError(error)
    } finally {
      setActionBusy(false)
    }
  }

  return (
    <>
      <aside id={navigationId} className={`unified-sidebar ${settingsSidebar ? 'settings-navigation-mode' : ''}${navigationCollapsed ? ' is-collapsed' : ''}`} inert={disabled || navigationCollapsed} aria-label={settingsSidebar ? uiAttribute("设置分类") : uiAttribute("全局导航")}>
        <div className="unified-sidebar-drag" aria-hidden="true" />
        <div className="unified-brand">
          <span className="rail-logo" role="img" aria-label="Rovai AI">
            <RovaiBrandMark className="rail-logo-mark" width={20} height={20} />
            <span><strong>Rovai AI</strong></span>
          </span>
          {!settingsSidebar && (
            <button
              className="rail-search-button"
              type="button"
              aria-label={uiAttribute('搜索对话、使命和消息')}
              title={jumpLabel ? `${searchLabel}（${jumpLabel}）` : searchLabel}
              onClick={() => setPaletteOpen(true)}
            >
              <NavigationIcon name="search" />
            </button>
          )}
        </div>
        {settingsSidebar
          ? (
              settingsNavigation ?? <SettingsSidebarNavigation
                groups={SETTINGS_SIDEBAR_GROUPS.map(group => ({ ...group, items: group.items.filter(item => (item.key !== 'channels' || client.channels) && (item.key !== 'shortcuts' || managed)) }))}
                section={settingsSection}
                updateBadge={updateBadge}
                pendingMemoryCount={pendingMemoryCount}
                onSectionChange={onSettingsSectionChange}
                onBack={onSettingsBack}
              />
            )
          : (
              <>
                <nav className="unified-primary-nav" aria-label={uiAttribute("主要页面")}>
                  <button className={`rail-button new-conversation-button ${view === 'compose' ? 'active' : ''}`} type="button" aria-label={uiAttribute("新对话")} title={uiAttribute("新对话")} onClick={onNewConversation} disabled={state !== 'ready' || creatingConversation}>
                    <span className="rail-glyph" aria-hidden="true"><NavigationIcon name="square-pen" /></span><span className="rail-label"><UiText zh={"新对话"} /></span>
                  </button>
                  <button className={`rail-button ${view === 'members' ? 'active' : ''}`} type="button" aria-current={view === 'members' ? 'page' : undefined} aria-label={uiAttribute("队员")} title={uiAttribute("队员")} onClick={onMembers}>
                    <span className="rail-glyph" aria-hidden="true"><NavigationIcon name="user" /></span><span className="rail-label"><UiText zh={"队员"} /></span>
                  </button>
                  <button className={`rail-button ${view === 'teams' ? 'active' : ''}`} type="button" aria-current={view === 'teams' ? 'page' : undefined} aria-label={uiAttribute('团队')} title={uiAttribute('团队')} onClick={onTeams}>
                    <span className="rail-glyph" aria-hidden="true"><TeamGlyph/></span><span className="rail-label">{uiAttribute('团队')}</span>
                  </button>
                  <button
                    className={`rail-button ${view === 'missions' ? 'active' : ''}`}
                    type="button"
                    aria-current={view === 'missions' ? 'page' : undefined}
                    aria-label={missionSummary.label ? uiAttribute("使命板，{0}", missionSummary.label) : uiAttribute("使命板")}
                    title={missionSummary.label ? uiAttribute("使命板 · {0}", missionSummary.label) : uiAttribute("使命板")}
                    onClick={onMissions}
                  >
                    <span className="rail-glyph" aria-hidden="true"><MissionIcon /></span><span className="rail-label"><UiText zh={"使命板"} /></span>
                    {missionSummary.mark && <span className="mission-rail-mark" aria-hidden="true">
                      {missionSummary.mark === 'unread' ? <i className="mission-rail-badge-dot" /> : <AttentionIcon mark={missionSummary.mark} />}
                    </span>}
                  </button>
                  <button className={`rail-button ${view === 'automations' ? 'active' : ''}`} type="button" aria-current={view === 'automations' ? 'page' : undefined} aria-label={uiAttribute("定时任务")} title={uiAttribute("定时任务")} onClick={onAutomations}>
                    <span className="rail-glyph" aria-hidden="true"><NavigationIcon name="calendar-clock" /></span><span className="rail-label"><UiText zh={"定时任务"} /></span>
                  </button>
                </nav>

      <div className="navigation-scroll" ref={navigationScroll} onWheel={cancelRowReveal} onTouchMove={cancelRowReveal}
        onClickCapture={event => {
          if (event.target instanceof Element && event.target.closest('.project-select-row, .camp-pagination-actions')) cancelRowReveal()
        }}>
        {mobile && <header className="mobile-navigation-heading"><h2><UiText zh={"对话"} /></h2><div>
          <button className="mobile-icon-button" type="button" aria-label={uiAttribute("选择工作目录")} disabled={state !== 'ready'} onClick={onOpenProject}><NavigationIcon name="folder-open" /></button>
          <button className="mobile-icon-button" type="button" aria-label={uiAttribute("搜索对话、使命和消息")} onClick={() => setPaletteOpen(true)}><NavigationIcon name="search" /></button>
        </div></header>}
        {(pinnedThreads.length > 0 || pinnedProjects.length > 0 || pinReadIssue) && (
          <section className="pinned-navigation" aria-labelledby="pinned-heading" data-project-sort-section="pinned">
            {sectionHeading('pinned', uiAttribute('置顶'))}
            {pinReadIssue && <div className="inline-error" role="alert">
              <span>{pinReadIssue}</span>
              {onRetryPins && <button className="quiet-button compact" type="button" onClick={() => void onRetryPins()}><UiText zh="重试" /></button>}
            </div>}
            {!collapsedSections.has('pinned') && pinnedThreads.map((thread) => (
              <ThreadRow
                key={thread.id}
                thread={thread}
                firstRunThreadId={firstRunThreadId}
                readState={threadReadStates[thread.id]}
                onSetUnread={onSetThreadUnread ? (unread) => setThreadUnread(thread, unread) : undefined}
                active={thread.id === activeThreadId}
                current={thread.id === currentThreadId}
                opening={thread.id === openingThreadId}
                pinned
                onTogglePin={() => void togglePin('camp', thread.id, thread)}
                onCopyThreadLink={() => void copyThreadLink(thread)}
                onExport={onExportThread ? () => onExportThread(thread) : undefined}
                onFork={onForkThread ? () => onForkThread(thread) : undefined}
                forkBusy={forkBusy}
                onThread={onThread}
                onAction={openAction}
              />
            ))}
            {!collapsedSections.has('pinned') && pinnedProjects.map((project) => {
              const groupKey = projectKey(project)
              const window = groupWindow(groupKey, project)
              return <ThreadGroup
                key={`pinned-${project.projectKey}`}
                groupKey={groupKey}
                pinTargetKey={project.projectKey}
                moveActions={pinnedMoves.get(project.projectKey)}
                label={project.name}
                totalCount={project.totalCount}
                {...window}
                projectExpanded={!collapsedProjectGroups.has(groupKey)}
                loadingMore={loadingGroups.has(groupKey)}
                activeThreadId={activeThreadId}
                currentThreadId={currentThreadId}
                firstRunThreadId={firstRunThreadId}
                openingThreadId={openingThreadId}
                currentProject={currentConversationProject === project.projectKey}
                highlighted={highlightedProjectKey === groupKey}
                createDisabled={creatingConversation}
                pinned
                onShowMore={() => void showMore(groupKey)}
                onCollapseThreads={() => collapseGroupThreads(groupKey)}
                onToggleExpanded={() => toggleProjectGroup(groupKey)}
                onSelectProject={() => onSelectProject(project)}
                onCreate={() => onCreateInProject(project)}
                onTogglePin={project.projectPath === shellOnlyProjectPath
                  ? undefined
                  : () => void togglePin('project', project.projectKey)}
                onRenameProject={onRenameProject ? () => setRenameProject(project) : undefined}
                onConfigureProjectDefault={onConfigureProjectDefault ? () => onConfigureProjectDefault(project) : undefined}
                onRemoveProject={() => openProjectRemoval(project)}
                onArchiveProject={onArchiveProjectThreads && registered.has(project.projectPath) ? () => void openProjectArchive(project) : undefined}
                onToggleThreadPin={(thread) => void togglePin('camp', thread.id, thread)}
                onCopyThreadLink={(thread) => void copyThreadLink(thread)}
                onExportThread={onExportThread}
                onForkThread={onForkThread}
                forkBusy={forkBusy}
                threadReadStates={threadReadStates}
                onSetThreadUnread={onSetThreadUnread ? setThreadUnread : undefined}
                platform={platform}
                onRevealProject={onRevealProject ? () => { void onRevealProject(project).catch(onError) } : undefined}
                onCopyProjectPath={() => void copyProjectPath(project)}
                onThread={onThread}
                onAction={openAction}
              />
            })}
          </section>
        )}
        <section className="navigation-projects" aria-labelledby="projects-heading" data-project-sort-section="projects">
          {sectionHeading('projects', uiAttribute('项目'), <button className="section-create-button" type="button"
            aria-label={uiAttribute('选择工作目录')} title={uiAttribute('选择工作目录')} disabled={state !== 'ready'}
            onClick={onOpenProject}><NavigationIcon name="plus" /></button>)}
          {projectListRead?.issue && <div className="inline-error" role="alert">
            <span>{projectListRead.issue}</span>
            <button className="quiet-button compact" type="button" aria-disabled={projectListRead.retrying || undefined}
              aria-busy={projectListRead.retrying} onClick={projectListRead.onRetry}>
              <BusyLabel busy={projectListRead.retrying}><UiText zh="重试" /></BusyLabel>
            </button>
          </div>}
          {!collapsedSections.has('projects') && <>
          {projectListRead && !projectListRead.issue && <p className="sidebar-empty" role="status"><UiText zh="正在读取…" /></p>}
          {ordinaryProjects.map((project) => {
            const groupKey = projectKey(project)
            const window = groupWindow(groupKey, project)
            return (
              <ThreadGroup
                key={project.projectKey}
                groupKey={groupKey}
                pinTargetKey={project.projectKey}
                moveActions={ordinaryMoves.get(project.projectKey)}
                label={project.name}
                totalCount={project.totalCount}
                {...window}
                projectExpanded={!collapsedProjectGroups.has(groupKey)}
                loadingMore={loadingGroups.has(groupKey)}
                activeThreadId={activeThreadId}
                currentThreadId={currentThreadId}
                firstRunThreadId={firstRunThreadId}
                openingThreadId={openingThreadId}
                currentProject={currentConversationProject === project.projectKey}
                highlighted={highlightedProjectKey === groupKey}
                createDisabled={creatingConversation}
                onShowMore={() => void showMore(groupKey)}
                onCollapseThreads={() => collapseGroupThreads(groupKey)}
                onToggleExpanded={() => toggleProjectGroup(groupKey)}
                onSelectProject={() => onSelectProject(project)}
                onCreate={() => onCreateInProject(project)}
                onTogglePin={project.projectPath === shellOnlyProjectPath
                  ? undefined
                  : () => void togglePin('project', project.projectKey)}
                onRenameProject={onRenameProject ? () => setRenameProject(project) : undefined}
                onConfigureProjectDefault={onConfigureProjectDefault ? () => onConfigureProjectDefault(project) : undefined}
                onRemoveProject={() => openProjectRemoval(project)}
                onArchiveProject={onArchiveProjectThreads && registered.has(project.projectPath) ? () => void openProjectArchive(project) : undefined}
                onToggleThreadPin={(thread) => void togglePin('camp', thread.id, thread)}
                onCopyThreadLink={(thread) => void copyThreadLink(thread)}
                onExportThread={onExportThread}
                onForkThread={onForkThread}
                forkBusy={forkBusy}
                threadReadStates={threadReadStates}
                onSetThreadUnread={onSetThreadUnread ? setThreadUnread : undefined}
                platform={platform}
                onRevealProject={onRevealProject ? () => { void onRevealProject(project).catch(onError) } : undefined}
                onCopyProjectPath={() => void copyProjectPath(project)}
                onThread={onThread}
                onAction={openAction}
              />
            )
          })}
          {!projectListRead && navigation?.projects.length === 0 && <p className="sidebar-empty"><UiText zh={"选择工作目录后，对话会在这里成组显示。"} /></p>}
          {navigation && <ThreadGroup
            groupKey="quick-chat"
            label={uiAttribute("快速对话")}
            totalCount={quickChatTotalCount}
            {...quickChatWindow}
            projectExpanded={!collapsedProjectGroups.has('quick-chat')}
            loadingMore={loadingGroups.has('quick-chat')}
            activeThreadId={activeThreadId}
            currentThreadId={currentThreadId}
            firstRunThreadId={firstRunThreadId}
            openingThreadId={openingThreadId}
            currentProject={currentConversationProject === 'quick-chat'}
            highlighted={highlightedProjectKey === 'quick-chat'}
            createDisabled={creatingConversation}
            onShowMore={() => void showMore('quick-chat')}
            onCollapseThreads={() => collapseGroupThreads('quick-chat')}
            onToggleExpanded={() => toggleProjectGroup('quick-chat')}
            onSelectProject={() => onSelectProject(null)}
            onCreate={() => onCreateInProject(null)}
            onToggleThreadPin={(thread) => void togglePin('camp', thread.id, thread)}
            onCopyThreadLink={(thread) => void copyThreadLink(thread)}
            onExportThread={onExportThread}
                onForkThread={onForkThread}
                forkBusy={forkBusy}
            threadReadStates={threadReadStates}
            onSetThreadUnread={onSetThreadUnread ? setThreadUnread : undefined}
            platform={platform}
            onThread={onThread}
            onAction={openAction}
          />}
          </>}
        </section>
          </div>
      <div className="unified-sidebar-footer">
        {footer}
        <div className="sidebar-settings-entry" role="group" aria-label={uiAttribute("设置与应用更新")}>
          <button
            className={`rail-button sidebar-settings-main${mobile && view === 'settings' ? ' active' : ''}`}
            aria-current={mobile && view === 'settings' ? 'page' : undefined}
            type="button"
            aria-label={mobile ? uiAttribute("设置") : uiAttribute("设置，打开上次保留的设置页面")}
            onClick={() => {
              onSettings()
            }}
          >
            <span className="rail-glyph" aria-hidden="true"><NavigationIcon name="settings" /></span><span className="rail-label"><UiText zh={"设置"} /></span>
          </button>
          {pendingMemoryCount > 0 && <button type="button" className="team-memory-review-shortcut" aria-label={uiAttribute('记忆，{0} 条普通提案待确认', String(pendingMemoryCount))} title={uiAttribute('记忆，{0} 条普通提案待确认', String(pendingMemoryCount))} onClick={onMemory}><NavigationIcon name="brain"/><span>{pendingMemoryCount}</span></button>}
          {updateBadge && (
            <button
              className={`app-update-badge is-${updateBadge.kind}`}
              type="button"
              aria-label={uiAttribute("打开关于与更新，{0}", String(updateBadge.accessibleLabel))}
              title={updateBadge.accessibleLabel}
              onClick={() => {
                onOpenUpdates()
              }}
            >
              <UpdateBadgeIcon kind={updateBadge.kind} />
              <span>{updateBadge.label}</span>
            </button>
          )}
        </div>
      </div>
              </>
            )}
      </aside>

      {renameProject && onRenameProject && <ProjectRenameDialog project={renameProject} onClose={() => setRenameProject(null)} onSave={onRenameProject} />}

      {paletteOpen && <NavigationSearchPanel
        onClose={() => setPaletteOpen(false)}
        projects={navigation?.projects}
        missionProjectPaths={searchProjectPaths}
        firstRunThreadId={firstRunThreadId}
        onChoose={row => {
          setPaletteOpen(false)
          if (onSearchResult) onSearchResult(row)
          else onThread(row.target.thread)
        }}
      />}

      <Dialog.Root open={actionOpen} onOpenChange={(open) => { if (!open) closeAction() }}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay app-dialog-overlay app-dialog-exits" />
          <AppDialogContent
            className="camp-action-dialog"
            exitMotion
            inert={!actionOpen}
            tone={displayedAction?.kind === 'delete' || displayedAction?.kind === 'remove_project' ? 'danger' : 'brand'}
          >
            {displayedAction?.kind === 'rename' ? (
              <>
                <AppDialogHeader
                  title={uiAttribute("重命名对话")}
                  description={uiAttribute("仅更新侧栏中的对话名称。项目归属、队员、消息与活动顺序保持不变。")}
                  icon="pencil"
                  closeDisabled={displayedBusy}
                  hideDescription
                />
                <form className="app-dialog-form" onSubmit={(event) => void submitRename(event)}>
                  <AppDialogBody>
                    <label className="field-label" htmlFor="rename-camp-title">
                      <UiText zh="对话名称" />
                      <input
                        id="rename-camp-title"
                        data-dialog-autofocus
                        autoComplete="off"
                        value={actionView.renameTitle}
                        readOnly={displayedBusy}
                        aria-invalid={actionView.renameInvalid}
                        aria-describedby={actionView.renameIssue ? 'rename-camp-error' : undefined}
                        onChange={(event) => { setRenameTitle(event.target.value); setActionIssue(null) }}
                        onKeyDown={(event) => { if (event.key === 'Enter' && event.nativeEvent.isComposing) event.preventDefault() }}
                      />
                    </label>
                    {actionView.renameIssue && <div className="compact-field-meta">
                      <p id="rename-camp-error" className="compact-field-error" role="alert">{actionView.renameIssue}</p>
                      {actionView.renameTooLong && <span>{actionView.renameTitleLength} / {THREAD_TITLE_MAX_SCALARS}</span>}
                    </div>}
                  </AppDialogBody>
                  <AppDialogFooter>
                    <Dialog.Close asChild><button className="quiet-button" type="button" disabled={displayedBusy}><UiText zh={"取消"} /></button></Dialog.Close>
                    <button className="primary-button conversation-primary-button" type="submit" disabled={!actionView.renameCanSubmit} aria-busy={displayedBusy}>
                      <BusyLabel busy={displayedBusy}>{uiAttribute("保存名称")}</BusyLabel>
                    </button>
                  </AppDialogFooter>
                </form>
              </>
            ) : displayedAction?.kind === 'delete' ? (
              <>
                <AppDialogHeader
                  title={uiAttribute("删除对话？")}
                  description={uiAttribute("会一并删除此对话保存的附件，包含已编辑内容。原始工作区文件和外部引用文件不受影响。")}
                  icon="trash"
                  closeDisabled={displayedBusy}
                />
                {actionView.actionIssue && <AppDialogBody>
                  <p className="compact-inline-error" role="alert">{actionView.actionIssue.message}</p>
                </AppDialogBody>}
                <AppDialogFooter>
                  <Dialog.Close asChild><button className="quiet-button" type="button" autoFocus data-dialog-autofocus disabled={displayedBusy}><UiText zh={"取消"} /></button></Dialog.Close>
                  <button className="danger-button" type="button" onClick={() => void confirmDelete()} disabled={displayedBusy} aria-busy={displayedBusy}>
                    <BusyLabel busy={displayedBusy}>{uiAttribute("删除")}</BusyLabel>
                  </button>
                </AppDialogFooter>
              </>
            ) : displayedAction?.kind === 'archive_project' ? (
              <>
                <AppDialogHeader
                  title={uiAttribute('归档“{0}”中的会话？', displayedAction.project.name)}
                  description={uiAttribute('将归档 {0} 个会话。', String(displayedAction.count))}
                  closeDisabled={displayedBusy}
                />
                <AppDialogFooter>
                  <Dialog.Close asChild><button className="quiet-button" type="button" autoFocus data-dialog-autofocus disabled={displayedBusy}><UiText zh="取消" /></button></Dialog.Close>
                  <button className="primary-button conversation-primary-button" type="button" onClick={() => void confirmProjectAction()} disabled={displayedBusy} aria-busy={displayedBusy}>
                    <BusyLabel busy={displayedBusy}>{uiAttribute('归档')}</BusyLabel>
                  </button>
                </AppDialogFooter>
              </>
            ) : displayedAction?.kind === 'remove_project' ? (
              <>
                <AppDialogHeader
                  title={uiAttribute("从侧栏移除“{0}”？", String(displayedAction.project.name))}
                  description={uiAttribute("文件、会话记录和正在进行的执行都会保留。重新选择同一目录即可恢复显示。")}
                  icon="folder"
                  closeDisabled={displayedBusy}
                />
                <AppDialogFooter>
                  <Dialog.Close asChild><button className="quiet-button" type="button" autoFocus data-dialog-autofocus disabled={displayedBusy}><UiText zh={"取消"} /></button></Dialog.Close>
                  <button className="danger-button" type="button" onClick={() => void confirmProjectAction()} disabled={displayedBusy} aria-busy={displayedBusy}>
                    <BusyLabel busy={displayedBusy}>{uiAttribute("移除")}</BusyLabel>
                  </button>
                </AppDialogFooter>
              </>
            ) : null}
          </AppDialogContent>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}

type SettingsSidebarItem<Section extends string> = {
  key: Section
  icon: NavigationIconName
  label: string
}

export type SettingsSidebarGroup<Section extends string = NavigationSettingsSection> = {
  key: string
  label: string
  items: SettingsSidebarItem<Section>[]
}

export const SETTINGS_SIDEBAR_GROUPS: SettingsSidebarGroup[] = [
  {
    key: 'application',
    label:"应用",
    items: [
      { key: 'general', icon: 'sliders-horizontal', label:"通用" },
      { key: 'memory', icon: 'brain', label: '记忆' },
      { key: 'appearance', icon: 'sun-moon', label:"外观" },
      { key: 'shortcuts', icon: 'keyboard', label: '快捷键' },
      { key: 'notifications', icon: 'bell-ring', label:"提醒" },
      { key: 'archive', icon: 'archive', label: "归档" }
    ]
  },
  {
    key: 'capabilities',
    label:"能力",
    items: [
      { key: 'runtime', icon: 'cpu', label:"智能体" },
      { key: 'mcp', icon: 'blocks', label: 'MCP' },
      { key: 'skills', icon: 'sparkles', label: 'Skills' },
      { key: 'toolbox', icon: 'briefcase-business', label:"工具箱" },
      { key: 'remote', icon: 'monitor-smartphone', label:"远程连接" },
      { key: 'channels', icon: 'radio-tower', label:"渠道" }
    ]
  },
  {
    key: 'support',
    label:"支持",
    items: [
      { key: 'monitoring', icon: 'chart-line', label:"运行监控" },
      { key: 'diagnostics', icon: 'stethoscope', label:"诊断与修复" },
      { key: 'about', icon: 'info', label:"关于与更新" }
    ]
  }
]

export function SettingsSidebarNavigation<Section extends string>({
  groups,
  section,
  updateBadge,
  pendingMemoryCount = 0,
  onSectionChange,
  onBack
}: {
  groups: SettingsSidebarGroup<Section>[]
  section: Section
  updateBadge: AppUpdateBadgePresentation | null
  pendingMemoryCount?: number
  onSectionChange(section: Section): void
  onBack(): void
}): JSX.Element {
  return (
    <div className="settings-sidebar-navigation">
      <div className="settings-sidebar-heading">
        <button className="settings-sidebar-back" type="button" onClick={onBack}>
          <span aria-hidden="true"><NavigationIcon name="arrow-left" /></span>
          <strong><UiText zh={"返回 App"} /></strong>
        </button>
      </div>
      <nav className="settings-sidebar-menu" aria-label={uiAttribute("设置页面")}>
        {groups.map((group) => {
          const headingId = `settings-sidebar-group-${group.key}`
          return (
            <section className="settings-sidebar-group" aria-labelledby={headingId} key={group.key}>
              <h2 id={headingId} className="settings-sidebar-group-title">{uiAttribute(group.label)}</h2>
              {group.items.map((item) => (
                <button
                  className={`${section === item.key ? 'active' : ''} ${item.key === 'about' && updateBadge ? 'has-update-badge' : ''}`.trim()}
                  type="button"
                  aria-current={section === item.key ? 'page' : undefined}
                  aria-label={item.key === 'about' && updateBadge
                    ? uiAttribute("关于与更新，{0}", String(updateBadge.accessibleLabel))
                    : undefined}
                  key={item.key}
                  onClick={() => onSectionChange(item.key)}
                >
                  <span className="settings-sidebar-icon" aria-hidden="true"><NavigationIcon name={item.icon} /></span>
                  <strong>{uiAttribute(item.label)}</strong>
                  {item.key === 'memory' && pendingMemoryCount > 0 && <span className="team-memory-count">{pendingMemoryCount}</span>}
                  {item.key === 'about' && updateBadge && (
                    <span
                      className={`app-update-badge settings-app-update-badge is-${updateBadge.kind}`}
                      aria-hidden="true"
                    >
                      <UpdateBadgeIcon kind={updateBadge.kind} />
                      <span>{updateBadge.label}</span>
                    </span>
                  )}
                </button>
              ))}
            </section>
          )
        })}
      </nav>
    </div>
  )
}

function UpdateBadgeIcon({
  kind
}: {
  kind: AppUpdateBadgePresentation['kind']
}): JSX.Element {
  if (kind === 'ready') {
    return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 8 3 3 7-7" /></svg>
  }
  if (kind === 'failed') {
    return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2 14 13H2ZM8 6v3m0 2h.01" /></svg>
  }
  if (kind === 'available') {
    return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v8m0 0 3-3m-3 3L5 7M3 13h10" /></svg>
  }
  return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2a6 6 0 1 1-5.2 3" /></svg>
}

function unreadLabels(manual: boolean, reply: boolean, interruption: boolean): string {
  return [
    manual ? uiAttribute('已标记未读') : '',
    reply ? uiAttribute('有新回复') : '',
    interruption ? uiAttribute('有未查看的执行中断') : ''
  ].filter(Boolean).join('，')
}

export function NavigationStatus({ mark, activity }: { mark: AttentionMark; activity: 'opening' | 'loading' | null }): JSX.Element {
  if (mark === 'approval' || mark === 'question') activity = null
  const unread = Boolean(mark)
  const status = activity && unread ? `${activity}-unread` : activity ?? (unread ? 'unread' : 'none')
  return <span className="camp-status-cluster" data-status={status} aria-hidden="true">
    {mark && <span className="camp-status-slot">{mark === 'unread' ? <i className="camp-unread-dot" /> : <AttentionIcon mark={mark} />}</span>}
    {activity && <span className="camp-status-slot"><span className={`camp-loading-spinner ${activity === 'opening' ? 'camp-open-spinner' : 'camp-marker-loading'}`} /></span>}
  </span>
}

function ThreadGroup({
  groupKey,
  pinTargetKey,
  moveActions,
  label,
  totalCount,
  threads,
  windowCount,
  hasMore,
  projectExpanded,
  status,
  loadingMore,
  activeThreadId,
  currentThreadId,
  firstRunThreadId,
  openingThreadId,
  currentProject,
  highlighted,
  createDisabled,
  pinned = false,
  onShowMore,
  onCollapseThreads,
  onToggleExpanded,
  onSelectProject,
  onCreate,
  onTogglePin,
  onRemoveProject,
  onArchiveProject,
  onRenameProject,
  onConfigureProjectDefault,
  onToggleThreadPin,
  onCopyThreadLink,
  onExportThread,
  onForkThread,
  forkBusy = false,
  threadReadStates,
  onSetThreadUnread,
  platform,
  onRevealProject,
  onCopyProjectPath,
  onThread,
  onAction
}: {
  groupKey: string
  pinTargetKey?: string
  moveActions?: ProjectMoveActions
  label: string
  totalCount: number
  threads: NavigationThreadItem[]
  windowCount: number
  hasMore: boolean
  projectExpanded: boolean
  status?: ReturnType<typeof navigationGroupStatus>
  loadingMore: boolean
  activeThreadId: string | null
  currentThreadId: string | null
  firstRunThreadId: string | null
  openingThreadId: string | null
  currentProject: boolean
  highlighted: boolean
  createDisabled: boolean
  pinned?: boolean
  onShowMore(): void
  onCollapseThreads(): void
  onToggleExpanded(): void
  onSelectProject(): void
  onCreate(): void
  onTogglePin?(): void
  onRenameProject?(): void
  onConfigureProjectDefault?(): void
  onRemoveProject?(): void
  onArchiveProject?(): void
  threadReadStates: Record<string, NavigationThreadReadState>
  onSetThreadUnread?(thread: NavigationThreadItem, unread: boolean): void
  platform: NodeJS.Platform
  onRevealProject?(): void
  onCopyProjectPath?(): void
  onToggleThreadPin(thread: NavigationThreadItem): void
  onCopyThreadLink(thread: NavigationThreadItem): void
  onExportThread?(thread: NavigationThreadItem): void
  onForkThread?(thread: NavigationThreadItem): void
  forkBusy?: boolean
  onThread(thread: NavigationThreadItem): void
  onAction(kind: 'rename' | 'delete' | 'archive', thread: NavigationThreadItem): void
}): JSX.Element {
  const mobile = useMobileLayout()
  const projectMenuLabels = projectNavigationMenuLabels(pinned, platform)
  const folderButton = useRef<HTMLButtonElement>(null)
  function moveFocusedFolder(direction: keyof ProjectMoveActions) {
    const move = moveActions?.[direction]
    if (!move) return
    move()
    requestAnimationFrame(() => {
      folderButton.current?.focus({ preventScroll: true })
      folderButton.current?.scrollIntoView({ block: 'nearest' })
    })
  }
  const projectMenuItems: SidebarActionMenuItem[] = pinTargetKey
    ? [{ key: 'new-chat', label: projectMenuLabels[0], icon: 'square-pen', onSelect: onCreate, disabled: createDisabled }]
    : []
  if (onTogglePin) {
    projectMenuItems.push({
      key: 'toggle-pin',
      label: projectMenuLabels[1],
      separatorBefore: true,
      icon: 'pin',
      filled: pinned,
      onSelect: onTogglePin
    })
  }
  if (onRenameProject) {
    projectMenuItems.push({ key: 'rename-project', label: projectMenuLabels[2], icon: 'edit', onSelect: onRenameProject })
  }
  if (onConfigureProjectDefault) {
    projectMenuItems.push({ key: 'conversation-default', label: uiAttribute('新对话默认队员'), icon: 'users', onSelect: onConfigureProjectDefault })
  }
  if (moveActions) {
    projectMenuItems.push(
      { key: 'move-up', label: uiAttribute('上移项目'), icon: 'move-up', disabled: !moveActions.up, separatorBefore: true, onSelect: () => moveActions.up?.() },
      { key: 'move-down', label: uiAttribute('下移项目'), icon: 'move-down', disabled: !moveActions.down, onSelect: () => moveActions.down?.() }
    )
  }
  if (onRevealProject) projectMenuItems.push({ key: 'reveal-project', label: projectMenuLabels[3], icon: 'reveal', separatorBefore: true, onSelect: onRevealProject })
  if (onCopyProjectPath) projectMenuItems.push({ key: 'copy-path', label: projectMenuLabels[4], icon: 'copy', separatorBefore: !onRevealProject, onSelect: onCopyProjectPath })
  if (onArchiveProject) {
    projectMenuItems.push({
      key: 'archive-threads', label: projectMenuLabels[5], icon: 'archive',
      separatorBefore: true, disabled: totalCount === 0, onSelect: onArchiveProject
    })
  }
  if (onRemoveProject) {
    projectMenuItems.push({
      key: 'remove-project',
      label: projectMenuLabels[6],
      icon: 'remove',
      danger: true,
      separatorBefore: !onArchiveProject && projectMenuItems.length > 0,
      onSelect: onRemoveProject
    })
  }
  const canMove = !!(moveActions?.up || moveActions?.down)
  const pressMenu = useNavigationPressMenu(!!pinTargetKey && projectMenuItems.length > 0, canMove ? '.project-folder-touch-target' : undefined)
  const contentId = `camp-group-content-${groupKey.replace(/[^a-zA-Z0-9_-]/g, '-')}`
  const paginationControls = navigationPaginationControls(windowCount, hasMore)
  const hiddenSelection = highlighted && !mobile && !projectExpanded
    ? threads.find(thread => thread.id === activeThreadId) : undefined
  const summary = status && attentionSummary(status.counts)
  const unread = summary?.label ?? ''
  return (
    <section className="camp-nav-group" data-group={groupKey} data-project-sort-key={canMove ? pinTargetKey : undefined}>
      <div className={`project-heading-row ${currentProject ? 'current-project' : ''}`} data-menu-open={pressMenu.open || undefined}
        data-highlighted={highlighted || undefined}
        onContextMenu={(event) => { if (!event.defaultPrevented) pressMenu.rowProps.onContextMenu?.(event) }} data-expanded={projectExpanded ? 'true' : 'false'}>
        <button
          {...pressMenu.rowProps}
          ref={folderButton}
          className="project-select-row"
          aria-keyshortcuts={moveActions ? 'Alt+ArrowUp Alt+ArrowDown' : undefined}
          onKeyDown={event => {
            pressMenu.rowProps.onKeyDown?.(event)
            if (!moveActions || !event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return
            if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
              event.preventDefault()
              moveFocusedFolder(event.key === 'ArrowUp' ? 'up' : 'down')
            }
          }}
          type="button"
          title={unread ? `${label}，${unread}` : label}
          aria-label={status && (unread || status.running)
            ? label + (unread ? '，' + unread : '') + (status.running ? uiAttribute('，正在运行') : '') : undefined}
          aria-current={currentProject ? 'true' : undefined}
          aria-description={hiddenSelection && uiAttribute('所选会话：{0}', formatThreadTitle(hiddenSelection, firstRunThreadId))}
          aria-expanded={projectExpanded}
          aria-controls={contentId}
          data-sidebar-focus-target={`project-row:${groupKey}`}
          onClick={() => activateProjectNavigationRow(onSelectProject, onToggleExpanded)}
        >
          <span className="project-folder-touch-target" aria-hidden="true">
            <svg className="project-folder-glyph" viewBox="0 0 24 24">
              <path className="project-folder-closed" d={FOLDER_PATH} />
              <path className="project-folder-open" d={FOLDER_OPEN_PATH} />
            </svg>
          </span>
          <NavigationTitle>{label}</NavigationTitle>
          {(unread || status?.running) && <NavigationStatus mark={summary?.mark ?? null} activity={status?.running ? 'loading' : null} />}
        </button>
        {pinTargetKey && projectMenuItems.length > 0 && (
          <SidebarActionMenu
            target={`project:${pinTargetKey}`}
            label={uiAttribute("管理项目“{0}”", String(label))}
            triggerClassName="group-menu-trigger"
            items={projectMenuItems}
            pressMenu={pressMenu}
            mobile={mobile}
          />
        )}
        <button className="group-create-button" type="button" aria-label={uiAttribute("在“{0}”中新建对话", String(label))} title={uiAttribute("新建对话")} disabled={createDisabled} onClick={onCreate}><NavigationIcon name="square-pen" /></button>
      </div>
      <div id={contentId} className="camp-group-children" hidden={!projectExpanded}>
        {projectExpanded && threads.map((thread) => (
          <ThreadRow
            key={thread.id}
            thread={thread}
            firstRunThreadId={firstRunThreadId}
            readState={threadReadStates[thread.id]}
            onSetUnread={onSetThreadUnread ? (unread) => onSetThreadUnread(thread, unread) : undefined}
            active={thread.id === activeThreadId}
            current={thread.id === currentThreadId}
            opening={thread.id === openingThreadId}
            pinned={false}
            onTogglePin={() => onToggleThreadPin(thread)}
            onCopyThreadLink={() => onCopyThreadLink(thread)}
            onExport={onExportThread ? () => onExportThread(thread) : undefined}
                onFork={onForkThread ? () => onForkThread(thread) : undefined}
                forkBusy={forkBusy}
            onThread={onThread}
            onAction={onAction}
          />
        ))}
        {projectExpanded && threads.length === 0 && totalCount === 0 && <p className="sidebar-empty"><UiText zh={"还没有对话"} /></p>}
        {projectExpanded && (paginationControls.showMore || paginationControls.showCollapse) && (
          <div className="camp-pagination-actions">
            {paginationControls.showMore && <button className="show-more-camps" type="button" onClick={onShowMore} disabled={loadingMore}>{loadingMore ? uiAttribute("正在读取…") : uiAttribute("查看更多")}</button>}
            {paginationControls.showCollapse && <button className="collapse-camps" type="button" onClick={onCollapseThreads} disabled={loadingMore}><UiText zh={"收起"} /></button>}
          </div>
        )}
      </div>
    </section>
  )
}

function ThreadRow({
  thread,
  readState,
  onSetUnread,
  firstRunThreadId,
  active,
  current,
  opening,
  pinned,
  onTogglePin,
  onCopyThreadLink,
  onExport,
  onFork,
  forkBusy = false,
  onThread,
  onAction
}: {
  thread: NavigationThreadItem
  readState?: NavigationThreadReadState
  onSetUnread?(unread: boolean): void
  firstRunThreadId: string | null
  active: boolean
  current: boolean
  opening: boolean
  pinned: boolean
  onTogglePin(): void
  onCopyThreadLink(): void
  onExport?(): void
  onFork?(): void
  forkBusy?: boolean
  onThread(thread: NavigationThreadItem): void
  onAction(kind: 'rename' | 'delete' | 'archive', thread: NavigationThreadItem): void
}): JSX.Element {
  const mobile = useMobileLayout()
  const pressMenu = useNavigationPressMenu(true)
  const title = formatThreadTitle(thread, firstRunThreadId)
  const attention = useInterruptionAttention()
  const hasNewReply = navigationThreadHasNewReply(thread, readState)
  const hasInterruption = attention?.snapshots[thread.id]?.unread ?? false
  const hasUnread = Boolean(readState?.manualUnread || hasNewReply || hasInterruption)
  const fact = attention?.threads.get(thread.id)
  const mark = threadMark(fact, hasUnread)
  const unreadLabel = mark === 'unread'
    ? [unreadLabels(Boolean(readState?.manualUnread), hasNewReply, hasInterruption),
      fact?.unreadSingleChat && uiAttribute('有新的单聊回复')].filter(Boolean).join(uiAttribute('，'))
    : markText(mark)
  const tooltip = mark === 'unread' && !fact?.unreadSingleChat ? uiAttribute('未读') : unreadLabel
  const loadingStatus = opening ? 'opening' : thread.marker === 'loading' ? 'loading' : null
  const canArchive = !thread.archivedAt
  const menuLabels = campNavigationMenuLabels(pinned, hasUnread)
  const menuItems: SidebarActionMenuItem[] = [{
    key: 'toggle-pin', label: menuLabels[0], icon: 'pin', filled: pinned, onSelect: onTogglePin
  }, {
    key: 'rename', label: menuLabels[2], icon: 'edit', onSelect: () => onAction('rename', thread)
  }]
  if (onSetUnread) menuItems.splice(1, 0, {
    key: 'toggle-unread', label: menuLabels[1], icon: hasUnread ? 'read' : 'unread',
    onSelect: () => onSetUnread(!hasUnread)
  })
  menuItems.push({
    key: 'copy-id',
    label: menuLabels[3],
    icon: 'copy',
    onSelect: onCopyThreadLink
  })
  if (onFork) menuItems.push({
    key: 'fork', label: menuLabels[4], icon: 'fork', disabled: forkBusy, onSelect: onFork
  })
  if (onExport) menuItems.push({
    key: 'export', label: menuLabels[5], icon: 'export', onSelect: onExport
  })
  if (canArchive) menuItems.push({
    key: 'archive', label: uiAttribute('归档'), icon: 'archive', onSelect: () => onAction('archive', thread)
  })
  menuItems.push({
    key: 'delete',
    label: menuLabels[6],
    icon: 'trash',
    danger: true,
    separatorBefore: true,
    onSelect: () => onAction('delete', thread)
  })
  return (
    <div className={`camp-nav-row${active ? ' selected' : ''}${opening ? ' opening' : ''}`} data-thread-id={thread.id} data-menu-open={pressMenu.open || undefined}
      onContextMenu={(event) => { if (!event.defaultPrevented) pressMenu.rowProps.onContextMenu?.(event) }}>
      <button
        {...pressMenu.rowProps}
        className="camp-nav-open"
        type="button"
        aria-current={current ? 'page' : undefined}
        aria-busy={opening || undefined}
        aria-label={`${title}${unreadLabel ? `，${unreadLabel}` : ''}${opening ? uiAttribute("，正在打开") : thread.marker === 'loading' ? uiAttribute("，正在运行") : ''}`}
        title={`${title}${tooltip ? ` · ${tooltip}` : ''}${opening ? uiAttribute(" · 正在打开") : loadingStatus ? uiAttribute(" · 正在运行") : ''}`}
        onClick={() => onThread(thread)}
      >
        {pinned && <span className="pinned-camp-icon" aria-hidden="true"><NavigationIcon name="messages" /></span>}
        <NavigationTitle selected={active}>{title}</NavigationTitle>
        <NavigationStatus mark={mark} activity={loadingStatus} />
      </button>
      {!mobile && canArchive && <span className="camp-row-actions">
        <button className="camp-row-action" type="button" title={menuLabels[0]} aria-label={menuLabels[0]}
          onKeyDown={pressMenu.rowProps.onKeyDown} onClick={onTogglePin}><SidebarMenuIcon kind="pin" filled={pinned} /></button>
        <button className="camp-row-action" type="button" title={uiAttribute('归档')} aria-label={uiAttribute('归档')}
          onKeyDown={pressMenu.rowProps.onKeyDown} onClick={() => onAction('archive', thread)}><NavigationIcon name="archive" /></button>
      </span>}
      <SidebarActionMenu
        target={`thread:${thread.id}`}
        label={uiAttribute("管理“{0}”", String(title))}
        triggerClassName="camp-menu-trigger"
        items={menuItems}
        pressMenu={pressMenu}
        mobile={mobile}
      />
    </div>
  )
}

type SidebarActionMenuItem = {
  key: string
  label: string
  icon: SidebarMenuIconKind
  disabled?: boolean
  filled?: boolean
  danger?: boolean
  separatorBefore?: boolean
  onSelect(): void
}

function SidebarActionMenu({
  target,
  label,
  triggerClassName,
  items,
  pressMenu,
  mobile = false
}: {
  target: string
  label: string
  triggerClassName: string
  items: SidebarActionMenuItem[]
  pressMenu?: ReturnType<typeof useNavigationPressMenu>
  mobile?: boolean
}): JSX.Element {
  const restoreRowFocusOnClose = useRef(false)
  const trigger = (
    <button
      className={`sidebar-menu-trigger ${triggerClassName}${mobile ? ' mobile-context-trigger' : ''}`}
      type="button" aria-label={label} title={uiAttribute('更多操作')}
      data-sidebar-menu-target={target}
      data-state={pressMenu?.open ? 'open' : 'closed'}
      aria-haspopup="menu" aria-expanded={pressMenu?.open ?? false}
      onClick={pressMenu?.contextPoint ? () => pressMenu.setOpen(false) : undefined}
    >
      {mobile ? uiAttribute('操作') : <MoreMenuIcon />}
    </button>
  )
  return (
    <DropdownMenu.Root key={mobile ? 'mobile' : 'desktop'} open={pressMenu?.open} onOpenChange={pressMenu?.setOpen}>
      {pressMenu?.contextPoint ? <>
        {trigger}
        <DropdownMenu.Trigger asChild>
          <button className="sidebar-context-anchor" aria-hidden="true" tabIndex={-1}
            style={{ left: pressMenu.contextPoint.x, top: pressMenu.contextPoint.y }} />
        </DropdownMenu.Trigger>
      </> : <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>}
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          {...pressMenu?.menuProps}
          className="sidebar-action-menu"
          aria-label={label}
          align={pressMenu?.contextPoint ? 'start' : 'end'}
          sideOffset={pressMenu?.contextPoint ? 0 : 4}
          collisionPadding={8}
          loop
          onEscapeKeyDown={() => { restoreRowFocusOnClose.current = true }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            const restoreRowFocus = restoreRowFocusOnClose.current
            restoreRowFocusOnClose.current = false
            // The modal focus trap must be released before returning to the row.
            if (restoreRowFocus) pressMenu?.restoreRowFocus()
          }}
        >
          {items.flatMap((item) => [
            item.separatorBefore
              ? <DropdownMenu.Separator className="sidebar-action-menu-separator" key={`${item.key}-separator`} />
              : null,
            <DropdownMenu.Item
              className={`sidebar-action-menu-item ${item.danger ? 'danger' : ''}`}
              key={item.key}
              disabled={item.disabled}
              onSelect={() => {
                item.onSelect()
              }}
            >
              <SidebarMenuIcon kind={item.icon} filled={item.filled} />
              <span>{item.label}</span>
            </DropdownMenu.Item>
          ])}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

function projectKey(project: ProjectNavigationGroup): string {
  return project.projectKey
}

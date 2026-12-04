import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import * as Popover from '@radix-ui/react-popover'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { AgentProfile, ComposerDocument, CreateThreadRequest, NewConversationDefaults, ProjectNavigationGroup, StoredCommandResult, Team, TeamSelection, ThreadComposerDraftView, ThreadOpenProjection, ThreadSnapshot, WorkspaceSelection } from '@contracts'
import { newCommandId } from '../../shared/command-id'
import { DialogControlIcon } from './AppDialog'
import { MemberAvatar } from './MemberAvatar'
import { useMobileViewport } from './MobileLayout'
import { MissionProjectPicker } from './NewConversationDialog'
import { TeamGlyph } from './MissionDefinitionEditor'
import { NavigationIcon } from './NavigationIcon'
import type { ThreadClient } from './camp-client'
import { loadLocalThreadComposerDraft, saveLocalThreadComposerDraft } from './camp-composer-local-store'
import { memberSearchMatches } from './member-search'
import { composerInvitationTargets } from './composer-invitations'
import { composerMemberMentionIds } from './composer-document'
import { normalizeFailure, OperationFailure, reportOperationFailure } from './operation-failure'
import { isNewConversationAgentAvailable } from './new-conversation-availability'
import { uiAttribute } from './interface-language'

export type PendingThreadConfiguration = Pick<CreateThreadRequest, 'workspace' | 'team' | 'memberAgentIds' | 'defaultLeadAgentId'>

export type ConversationRoster = NewConversationDefaults & { team?: TeamSelection }

export type InitialPendingRoster = Pick<ConversationRoster, 'team'> & { explicit: boolean }

type DefaultScope = 'project' | 'global'

type ConfiguredProject = Pick<ThreadSnapshot['thread'], 'projectBindingKind' | 'projectPath' | 'version'>

export interface PendingThreadSetup {
  projects: ProjectNavigationGroup[]
  teams: Team[]
  initialRoster?: InitialPendingRoster
  defaults(projectPath: string | null): ConversationRoster | null
  onChooseDirectory(): Promise<WorkspaceSelection | null>
  onSaveDefault(configuration: PendingThreadConfiguration, scope: DefaultScope): Promise<void>
  onProjectConfigured?(threadId: string, workspace: WorkspaceSelection | null, project: ConfiguredProject): void
  onError(error: unknown): void
}

const emptyRoster: ConversationRoster = { memberAgentIds: [], defaultLeadAgentId: '' }

function customRoster(memberAgentIds: string[]): ConversationRoster {
  return { memberAgentIds, defaultLeadAgentId: memberAgentIds[0] ?? '' }
}

function rosterLeadFirst(roster: ConversationRoster): string[] {
  const lead = roster.defaultLeadAgentId
  return [...roster.memberAgentIds].sort((left, right) => Number(right === lead) - Number(left === lead))
}

function addRosterMembers(roster: ConversationRoster, agentIds: readonly string[]): ConversationRoster {
  const added = agentIds.filter(id => !roster.memberAgentIds.includes(id))
  return added.length ? customRoster([...rosterLeadFirst(roster), ...added]) : roster
}

function sameRoster(a: ConversationRoster, b: ConversationRoster): boolean {
  return a.team?.teamId === b.team?.teamId && a.team?.expectedVersion === b.team?.expectedVersion
    && a.defaultLeadAgentId === b.defaultLeadAgentId && a.memberAgentIds.length === b.memberAgentIds.length
    && a.memberAgentIds.every(id => b.memberAgentIds.includes(id))
}

export function pendingRecipientIssue(
  recipientIds: readonly string[], roster: ConversationRoster, profiles: ReadonlyMap<string, AgentProfile>,
  content?: ComposerDocument
): { message: string; action?: { type: 'configure' | 'add'; agentId: string } } | null {
  for (const id of recipientIds) {
    const profile = profiles.get(id)
    if (!profile) {
      const mention = content?.segments.flatMap(segment => segment.kind === 'atom' ? [segment.atom] : [])
        .find(atom => atom.type === 'member' && atom.agentId === id)
      const name = (mention?.type === 'member' && mention.labelFallback) || uiAttribute('该队员')
      return { message: uiAttribute('找不到{0}的资料。请删除相关提及，并改选可用队员。', name) }
    }
    if (profile.presence === 'removed' || profile.removedAt) {
      return { message: uiAttribute('{0}已移除。请删除相关提及，并改选可用队员。', profile.displayName) }
    }
    if (profile.presence === 'away') {
      return { message: uiAttribute('{0}已离开。请等该队员回来，或改选其他收件人。', profile.displayName) }
    }
    if (!isNewConversationAgentAvailable(profile)) {
      return { action: { type: 'configure', agentId: id }, message: profile.runtimeConfiguration && profile.runtimeReadiness.status !== 'runtime_not_configured'
        ? uiAttribute('{0}的智能体当前不可用。请检查配置，或改选其他收件人。', profile.displayName)
        : uiAttribute('{0}还没配置智能体。请配置智能体，或改选其他收件人。', profile.displayName) }
    }
    if (!roster.memberAgentIds.includes(id)) {
      return { action: { type: 'add', agentId: id },
        message: uiAttribute('{0}不在草稿名单中。请加入名单，或删除对该队员的提及。', profile.displayName) }
    }
  }
  return null
}

function previewWithRoster(snapshot: ThreadSnapshot, agents: AgentProfile[], roster: ConversationRoster): ThreadSnapshot {
  const members = roster.memberAgentIds.flatMap((agentId, memberOrder) => {
    const profile = agents.find(agent => agent.agentId === agentId)
    if (!profile) return []
    return [{
      agentId, displayName: profile.displayName, avatarRef: profile.avatarRef, teamRole: profile.teamRole,
      accent: profile.accent ?? '', profilePresence: profile.presence, membershipStatus: 'active' as const,
      leaveRequestedAt: null, memberOrder, isDefaultLead: agentId === roster.defaultLeadAgentId, version: 1
    }]
  })
  const conversationShape = !roster.team && members.length === 1 ? 'one_on_one' : 'group'
  return { ...snapshot, members, thread: { ...snapshot.thread, conversationShape, defaultLeadAgentId: roster.defaultLeadAgentId || null } }
}

export function usePendingThreadConfiguration(
  snapshot: ThreadSnapshot,
  projectName: string | null,
  agents: AgentProfile[],
  client: Pick<ThreadClient, 'request'>,
  editorAtoms: ComposerDocument | null,
  setup?: PendingThreadSetup
) {
  const [draft, setDraft] = useState(() => {
    const thread = snapshot.thread
    const workspace = thread.projectBindingKind === 'directory'
      ? { name: projectName ?? uiAttribute('当前项目'), projectPath: thread.projectPath } : null
    const roster: ConversationRoster = {
      memberAgentIds: snapshot.members.filter(member => member.membershipStatus === 'active').map(member => member.agentId),
      defaultLeadAgentId: thread.defaultLeadAgentId ?? '',
      team: setup?.initialRoster?.team
    }
    return { workspace, boundWorkspace: workspace, roster, explicit: setup?.initialRoster?.explicit ?? roster.memberAgentIds.length > 0 }
  })
  const applied = useRef({ version: snapshot.thread.version, roster: draft.roster })
  const refreshVersion = useRef(false)
  const draftRef = useRef(draft)
  const rosterEditedAt = useRef<string | null>(null)
  const handledMentions = useRef(new Set<string>())
  const projectWrite = useRef<{ result: Promise<boolean>; pending: boolean } | null>(null)
  const [projectError, setProjectError] = useState<{ workspace: WorkspaceSelection | null; message: string; stoppedMessage: string } | null>(null)
  const [projectOpen, setProjectOpen] = useState(false)
  const active = Boolean(setup && snapshot.thread.activationState === 'pending')
  const roster = draft.roster
  const preview = useMemo(() => active ? previewWithRoster(snapshot, agents, roster) : snapshot, [active, agents, roster, snapshot])
  const updateDraft = useCallback((next: typeof draft): void => {
    draftRef.current = next
    setDraft(next)
  }, [])

  const saveRoster = useCallback((next: typeof draft): void => {
    try {
      const saved = loadLocalThreadComposerDraft(snapshot.thread.id)
      if (saved && (!saved.pendingRoster || saved.pendingRoster.explicit !== next.explicit || !sameRoster(saved.pendingRoster, next.roster))) {
        rosterEditedAt.current = new Date().toISOString()
        saveLocalThreadComposerDraft({ ...saved, pendingRoster: { ...next.roster, explicit: next.explicit }, updatedAt: rosterEditedAt.current })
      }
    } catch (error) { setup?.onError(error) }
  }, [snapshot.thread.id, setup])

  const changeRoster = useCallback((roster: ConversationRoster): void => {
    const next = { ...draftRef.current, roster, explicit: true }
    updateDraft(next)
    saveRoster(next)
  }, [saveRoster, updateDraft])

  const includeMentionedMembers = useCallback((agentIds: readonly string[]): void => {
    const handled = handledMentions.current
    const newIds = agentIds.filter(id => !handled.has(id))
    // A tray selection can remove someone whose atom is still in the editor.
    // Only a newly eligible mention may add that person again.
    const nextHandled = new Set(agentIds.filter(id => handled.has(id)))
    if (newIds.length) {
      const current = draftRef.current
      const { members } = previewWithRoster(snapshot, agents, current.roster)
      const { inviteAgentIds, unavailableAgentIds } = composerInvitationTargets(newIds, members, agents, true)
      for (const id of newIds) {
        if (!unavailableAgentIds.includes(id)) nextHandled.add(id)
      }
      const nextRoster = addRosterMembers(current.roster, inviteAgentIds)
      if (nextRoster !== current.roster) changeRoster(nextRoster)
    }
    handledMentions.current = nextHandled
  }, [agents, snapshot, changeRoster])

  useLayoutEffect(() => {
    if (active && editorAtoms) includeMentionedMembers(composerMemberMentionIds(editorAtoms))
  }, [active, includeMentionedMembers, editorAtoms])

  if (!active || !setup) return null

  async function configure(workspace: WorkspaceSelection | null, selection?: ConversationRoster): Promise<void> {
    const { id } = snapshot.thread
    if (refreshVersion.current) {
      const current = await client.request<ThreadOpenProjection>('threads.open', { threadId: id, traceId: newCommandId() })
      applied.current = { version: current.thread.version, roster: {
        memberAgentIds: current.members.filter(member => member.membershipStatus === 'active').map(member => member.agentId),
        defaultLeadAgentId: current.thread.defaultLeadAgentId ?? ''
      } }
      refreshVersion.current = false
    }
    const result = await client.request<StoredCommandResult & { payload: { version: number; projectPath: string } }>('threads.create', {
      commandId: newCommandId(), pendingThreadId: id, expectedVersion: applied.current.version,
      workspace: workspace ? { projectPath: workspace.projectPath } : null,
      ...(selection ?? { workspaceOnly: true }),
      collaborationMode: 'peer', activationState: 'pending'
    })
    if (result.status === 'rejected') {
      refreshVersion.current = result.code === 'camp.pending_changed'
      throw new OperationFailure(normalizeFailure(result))
    }
    const { version, projectPath } = result.payload
    applied.current = { version, roster: selection ?? applied.current.roster }
    if (!selection) {
      updateDraft({ ...draftRef.current, boundWorkspace: workspace })
      setup?.onProjectConfigured?.(id, workspace, {
        version, projectPath, projectBindingKind: workspace ? 'directory' : 'quick_chat'
      })
    }
  }

  const selectProject = (workspace: WorkspaceSelection | null): void => {
    const current = draftRef.current
    updateDraft({
      ...current, workspace,
      roster: current.explicit ? current.roster : setup.defaults(workspace?.projectPath ?? null) ?? emptyRoster
    })
  }

  const changeProject = (workspace: WorkspaceSelection | null): void => {
    setProjectError(null)
    if (workspace?.projectPath === draftRef.current.workspace?.projectPath) return
    selectProject(workspace)
    // Latest selection stays editable. Only the writes consume consecutive Thread versions.
    const previous = projectWrite.current
    const write = { pending: true, result: Promise.resolve(true) }
    write.result = Promise.resolve(previous?.result).then(async () => {
      try {
        await configure(workspace)
        if (projectWrite.current === write) saveRoster(draftRef.current)
        return true
      } catch (error) {
        if (projectWrite.current === write) {
          selectProject(draftRef.current.boundWorkspace)
          saveRoster(draftRef.current)
          const failure = normalizeFailure(error)
          if (failure.kind === 'connection') refreshVersion.current = true
          const inaccessible = workspace && /workspace directory (does not exist|is not readable)|workspace metadata is unavailable|workspace path is not a directory/i.test(failure.raw)
          const message = inaccessible ? uiAttribute('无法访问所选项目。') : reportOperationFailure('thread.configure', error).message
          setProjectError({ workspace, message, stoppedMessage: inaccessible ? uiAttribute('无法访问所选项目，消息未发送。')
            : uiAttribute('{0}消息未发送。', message) })
        }
        return false
      } finally {
        write.pending = false
      }
    })
    projectWrite.current = write
  }

  // Capture the in-flight selection at the gesture. A failed write may settle while
  // the editor flushes, and a later deliberate gesture may use the restored binding.
  const captureProject = (): (() => Promise<boolean>) => {
    const selected = projectWrite.current
    const waiting = selected?.pending ? selected.result : null
    return async () => {
      if (waiting && !await waiting) return false
      let checked = selected
      while (checked !== projectWrite.current) {
        checked = projectWrite.current
        if (checked && !await checked.result) return false
      }
      return true
    }
  }

  return {
    workspace: draft.workspace,
    roster,
    preview,
    projectBound: draft.workspace !== null && draft.workspace.projectPath === draft.boundWorkspace?.projectPath,
    projectError,
    projectOpen, setProjectOpen,
    retryProject: () => { if (projectError) changeProject(projectError.workspace) },
    withRoster: (saved: ThreadComposerDraftView): ThreadComposerDraftView => ({
      ...saved, pendingRoster: { ...draftRef.current.roster, explicit: draftRef.current.explicit },
      updatedAt: rosterEditedAt.current && (!saved.updatedAt || saved.updatedAt < rosterEditedAt.current)
        ? rosterEditedAt.current : saved.updatedAt
    }),
    restoreRoster: (saved: NonNullable<ThreadComposerDraftView['pendingRoster']>, content: ComposerDocument) => {
      const { explicit, ...roster } = saved
      // Tray edits always set explicit. Older default rosters may have missed
      // an invitation on autosave, so resolve their restored atoms normally.
      if (explicit) handledMentions.current = new Set(composerMemberMentionIds(content))
      updateDraft({ ...draftRef.current, roster, explicit })
    },
    changeRoster,
    addMember: (id: string) => changeRoster(addRosterMembers(draftRef.current.roster, [id])),
    changeProject,
    captureProject,
    prepareSend: async (agentIds: readonly string[]) => {
      includeMentionedMembers(agentIds)
      const { boundWorkspace, roster } = draftRef.current
      const prepared = previewWithRoster(snapshot, agents, roster)
      if (composerInvitationTargets(agentIds, prepared.members, agents, false).unavailableAgentIds.length > 0) {
        throw new Error(uiAttribute('提及的队员当前不可接收，请调整后重试。'))
      }
      const team = roster.team
      if (!sameRoster(roster, applied.current.roster) || (team &&
        setup.teams.find(item => item.id === team.teamId)?.version !== team.expectedVersion)) await configure(boundWorkspace, roster)
      return prepared
    }
  }
}

export function PendingThreadControls({ workspace, selection, setup, agents, disabled, projectOpen, setProjectOpen, onRosterChange, onProjectChange }: {
  workspace: WorkspaceSelection | null
  selection: ConversationRoster
  setup: PendingThreadSetup
  agents: AgentProfile[]
  disabled: boolean
  onRosterChange(selection: ConversationRoster): void
  onProjectChange(workspace: WorkspaceSelection | null): void
  projectOpen: boolean
  setProjectOpen(open: boolean): void
}): React.JSX.Element {
  const [savingDefault, setSavingDefault] = useState(false)
  const saved = setup.defaults(workspace?.projectPath ?? null)
  const sameDefault = saved !== null && sameRoster(selection, saved)
  const changeProject = (next: WorkspaceSelection | null): void => {
    setProjectOpen(false)
    onProjectChange(next)
  }
  const saveDefault = async (scope: DefaultScope): Promise<void> => {
    setSavingDefault(true)
    try { await setup.onSaveDefault({ ...selection, workspace }, scope) }
    catch (error) { setup.onError(error) }
    finally { setSavingDefault(false) }
  }
  const canSaveDefault = !sameDefault && selection.memberAgentIds.length > 0 && selection.memberAgentIds.every(id =>
    agents.some(agent => agent.agentId === id && isNewConversationAgentAvailable(agent))
  )
  return <section className="composer-tray pending-thread-controls" aria-label={uiAttribute('对话设置')}>
    <MissionProjectPicker open={projectOpen} projects={setup.projects} workspace={workspace} projectLabel={workspace?.name ?? uiAttribute('快速对话')}
      portalContainer={null} side="top" showChevron disabled={disabled} onOpenChange={setProjectOpen}
      onQuickChat={() => changeProject(null)} onProject={changeProject}
      onChooseDirectory={() => void setup.onChooseDirectory().then(result => { if (result) changeProject(result) }).catch(setup.onError)} />
    <ConversationPeoplePicker selection={selection} agents={agents} teams={setup.teams} disabled={disabled} onChange={onRosterChange}
      defaultAction={canSaveDefault ? { projectName: workspace?.name, saving: savingDefault, save: saveDefault } : undefined} />
  </section>
}

export function ConversationPeoplePicker({ selection, agents, teams, disabled, variant = 'tray', defaultOpen = false, defaultAction, onDismiss, onChange }: {
  selection: ConversationRoster
  agents: AgentProfile[]
  teams: Team[]
  disabled?: boolean
  variant?: 'tray' | 'project-default'
  defaultOpen?: boolean
  defaultAction?: { projectName?: string; saving: boolean; save(scope: DefaultScope): Promise<void> }
  onDismiss?(): void
  onChange(selection: ConversationRoster, replacement: boolean): void
}): React.JSX.Element {
  const [peopleOpen, setPeopleOpen] = useState(defaultOpen)
  const [scopeOpen, setScopeOpen] = useState(false)
  const [allTeams, setAllTeams] = useState(false)
  const [query, setQuery] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const scopeMenu = useRef<HTMLDivElement>(null)
  const confirmingDefault = useRef(false)
  const projectDefault = variant === 'project-default'
  const compactViewport = useMobileViewport(!projectDefault)
  const canChooseScope = Boolean(defaultAction && !disabled && !defaultAction.saving)
  useEffect(() => {
    if (!canChooseScope) setScopeOpen(false)
  }, [canChooseScope])
  const lead = selection.defaultLeadAgentId
  const selected = rosterLeadFirst(selection)
  const emptyProject = projectDefault && selected.length === 0
  const teamId = selection.team?.teamId
  const team = teams.find(item => item.id === teamId)
  const names = selected.map(id => agents.find(agent => agent.agentId === id)?.displayName ?? id)
  const audience = team?.name ?? (names.length > 3 ? uiAttribute('{0} 等 {1} 人', names[0], names.length)
    : names.join('、') || uiAttribute(emptyProject ? '选择队员' : '请选择'))
  const matches = query.trim().toLocaleLowerCase()
  const listedTeams = teams.filter(item => !matches || memberSearchMatches(item.name, matches))
  const listedAgents = agents.filter(agent => agent.presence !== 'removed'
    && (!matches || memberSearchMatches(agent.displayName, matches) || memberSearchMatches(agent.teamRole, matches)))
  const teamAvailable = (item: Team): boolean => item.memberAgentIds.every(id => agents.some(agent => agent.agentId === id && isNewConversationAgentAvailable(agent)))
  const enterTeam = matches && !disabled ? listedTeams.find(teamAvailable) : undefined
  const enterAgent = matches && !disabled && !enterTeam ? listedAgents.find(isNewConversationAgentAvailable) : undefined
  const enterTargetName = enterTeam?.name ?? enterAgent?.displayName
  const targetHintId = useId()
  const [announcedTarget, setAnnouncedTarget] = useState('')
  useEffect(() => {
    if (!peopleOpen || !enterTargetName) {
      setAnnouncedTarget('')
      return
    }
    // Key echo interrupts polite speech. Announce after the search text settles.
    const timer = window.setTimeout(() => setAnnouncedTarget(enterTargetName), 250)
    return () => window.clearTimeout(timer)
  }, [peopleOpen, query, enterTargetName])
  const closeSearch = (): void => {
    setPeopleOpen(false)
    setScopeOpen(false)
    setQuery('')
    setAllTeams(false)
  }
  const confirmDefault = (scope: DefaultScope): void => {
    confirmingDefault.current = true
    setScopeOpen(false)
    void defaultAction?.save(scope)
  }
  const chooseTeam = (item: Team): void => {
    closeSearch()
    onChange({
      memberAgentIds: item.memberAgentIds, defaultLeadAgentId: item.defaultLeadAgentId,
      team: { teamId: item.id, expectedVersion: item.version }
    }, true)
  }
  return <Popover.Root open={peopleOpen} onOpenChange={open => {
    if (open) setPeopleOpen(true)
    else {
      closeSearch()
      onDismiss?.()
    }
  }}>
      <Popover.Trigger asChild>
        <button type="button" className={`conversation-people-trigger ${projectDefault ? 'project-conversation-defaults-value' : 'pending-thread-people'}`}
          disabled={disabled} data-empty={emptyProject || undefined} aria-label={uiAttribute('参与的队员：{0}', audience)}>
          {team ? <span className="pending-thread-team-icon"><TeamGlyph /></span> : selected.length === 0 ? !projectDefault && <NavigationIcon name="users" /> : <span className="pending-thread-avatars">
            {selected.slice(0, 3).map(id => {
              const member = agents.find(item => item.agentId === id)
              return <MemberAvatar key={id} agentId={id} avatarRef={member?.avatarRef ?? null} displayName={member?.displayName ?? ''} size="mention" decorative />
            })}
          </span>}
          <span className="conversation-people-name">{audience}</span>
          {team && <small>{uiAttribute('{0} 人', selected.length)}</small>}
          <DialogControlIcon name="chevron" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="compact-menu pending-thread-picker" align={projectDefault ? 'end' : 'start'}
          side={projectDefault ? 'bottom' : 'top'} sideOffset={6} collisionPadding={10}
          onOpenAutoFocus={event => { event.preventDefault(); search.current?.focus() }}
          onEscapeKeyDown={event => {
            if (scopeMenu.current) {
              event.preventDefault()
              setScopeOpen(false)
            }
          }}
          onInteractOutside={event => {
            if (scopeMenu.current?.contains(event.target as Node)) event.preventDefault()
          }}
          onKeyDown={event => {
            if (event.defaultPrevented || !event.currentTarget.contains(event.target as Node)
              || !['ArrowDown', 'ArrowUp'].includes(event.key) || event.nativeEvent.isComposing) return
            const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
            if (!buttons.length) return
            const current = buttons.indexOf(document.activeElement as HTMLButtonElement)
            const next = current < 0 ? event.key === 'ArrowDown' ? 0 : buttons.length - 1
              : (current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
            event.preventDefault()
            buttons[next].focus()
          }}>
          <label className="mission-picker-search"><NavigationIcon name="search" />
            <input ref={search} value={query} onChange={event => setQuery(event.target.value)}
              aria-label={uiAttribute('搜索团队或队员')} aria-describedby={enterTargetName ? targetHintId : undefined} placeholder={uiAttribute('搜索团队、队员或角色')}
              autoComplete="off" spellCheck={false}
              onKeyDown={event => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
                event.preventDefault()
                if (enterTeam) chooseTeam(enterTeam)
                else if (enterAgent) { closeSearch(); onChange(customRoster([enterAgent.agentId]), true) }
              }} />
          </label>
          <span id={targetHintId} className="sr-only" role="status" aria-live="polite" aria-atomic="true">
            {announcedTarget && announcedTarget === enterTargetName && uiAttribute('按回车选择{0}', announcedTarget)}
          </span>
          <div className="pending-thread-picker-results">
            {listedTeams.length > 0 && <div className="pending-thread-picker-group">
              <h3>{uiAttribute('团队')}</h3>
              {(matches || allTeams ? listedTeams : listedTeams.slice(0, 3)).map(item => <button type="button" className="compact-option"
                key={item.id} data-enter-target={enterTeam === item || undefined} disabled={disabled || !teamAvailable(item)}
                aria-pressed={teamId === item.id} onClick={() => chooseTeam(item)}>
                <span className="pending-thread-team-icon"><TeamGlyph /></span>
                <span className="pending-thread-option-copy"><strong>{item.name}</strong><small>
                  {uiAttribute('{0} 人 · 队长 {1}', item.memberAgentIds.length,
                    agents.find(agent => agent.agentId === item.defaultLeadAgentId)?.displayName ?? '—')}
                </small></span>
                {teamId === item.id && <DialogControlIcon name="check" />}
              </button>)}
              {!matches && !allTeams && listedTeams.length > 3 && <button type="button" className="pending-thread-more-teams"
                onClick={() => setAllTeams(true)}>
                {uiAttribute('全部 {0} 个团队', listedTeams.length)}<DialogControlIcon name="chevron" />
              </button>}
            </div>}
            {listedAgents.length > 0 && <div className="pending-thread-picker-group">
              <h3>{uiAttribute('队员')}</h3>
              {listedAgents.map(agent => {
                const checked = selected.includes(agent.agentId)
                const canUse = isNewConversationAgentAvailable(agent)
                return <div className="pending-thread-person" key={agent.agentId}>
                  <button type="button" className="compact-option" disabled={disabled || !canUse} data-enter-target={enterAgent === agent || undefined} onClick={() => {
                    closeSearch()
                    onChange(customRoster([agent.agentId]), true)
                  }}>
                    <MemberAvatar agentId={agent.agentId} avatarRef={agent.avatarRef} displayName={agent.displayName} size="mention" decorative />
                    <span className="pending-thread-option-copy"><strong>{agent.displayName}</strong>
                      {selected.length > 1 && agent.agentId === lead && <span className="pending-thread-lead" title={uiAttribute('队长')}>
                        <span className="sr-only">{uiAttribute('队长')}</span><NavigationIcon name="crown" />
                      </span>}
                      {agent.teamRole && <small>{agent.teamRole}</small>}
                    </span>
                  </button>
                  <button className="pending-thread-check" type="button" aria-pressed={checked}
                    aria-label={uiAttribute(checked ? '移除 {0}' : '添加 {0}', agent.displayName)}
                    disabled={disabled || (!canUse && !checked) || (checked && selected.length === 1)}
                    onClick={() => onChange(checked ? customRoster(selected.filter(id => id !== agent.agentId))
                      : addRosterMembers(selection, [agent.agentId]), false)}>
                    <span aria-hidden="true">{checked && <DialogControlIcon name="check" />}</span>
                  </button>
                </div>
              })}
            </div>}
            {!listedTeams.length && !listedAgents.length && <p className="mission-picker-empty" role="status">
              {uiAttribute('没有匹配的团队或队员')}
            </p>}
          </div>
          {!projectDefault && <div className="pending-thread-default-footer">
            {defaultAction && <DropdownMenu.Root modal={false} open={scopeOpen && canChooseScope} onOpenChange={open => {
              setScopeOpen(open)
              if (open) confirmingDefault.current = false
            }}>
              <DropdownMenu.Trigger asChild>
                <button type="button" className="pending-thread-save-default" disabled={!canChooseScope}>
                  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.3 9.7 5.8l3.8.55-2.75 2.68.65 3.78L8 11.03 4.6 12.8l.65-3.78L2.5 6.35l3.8-.55Z" /></svg>
                  {uiAttribute('设为默认')}
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content ref={scopeMenu} className="sidebar-action-menu pending-thread-default-menu pending-thread-picker-scopes"
                  side={compactViewport ? 'top' : 'right'} align="end" sideOffset={8} collisionPadding={8}
                  onCloseAutoFocus={event => {
                    if (confirmingDefault.current) {
                      event.preventDefault()
                      search.current?.focus({ preventScroll: true })
                    }
                  }}>
                  {defaultAction.projectName !== undefined && <DropdownMenu.Item className="sidebar-action-menu-item" onSelect={() => confirmDefault('project')}>
                    {uiAttribute('只用于 {0}', defaultAction.projectName)}
                  </DropdownMenu.Item>}
                  <DropdownMenu.Item className="sidebar-action-menu-item" onSelect={() => confirmDefault('global')}>{uiAttribute('所有项目')}</DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>}
          </div>}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
}

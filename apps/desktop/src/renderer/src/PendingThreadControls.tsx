import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import * as Popover from '@radix-ui/react-popover'
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { AgentProfile, CreateThreadRequest, NewConversationDefaults, ProjectNavigationGroup, StoredCommandResult, Team, TeamSelection, ThreadSnapshot, WorkspaceSelection } from '@contracts'
import { newCommandId } from '../../shared/command-id'
import { DialogControlIcon } from './AppDialog'
import { MemberAvatar } from './MemberAvatar'
import { MissionProjectPicker } from './NewConversationDialog'
import { TeamGlyph } from './MissionDefinitionEditor'
import { NavigationIcon } from './NavigationIcon'
import type { ThreadClient } from './camp-client'
import { composerInvitationTargets } from './composer-invitations'
import { normalizeFailure, OperationFailure } from './operation-failure'
import { isNewConversationAgentAvailable } from './new-conversation-availability'
import { uiAttribute } from './interface-language'

export type PendingThreadConfiguration = Pick<CreateThreadRequest, 'workspace' | 'team' | 'memberAgentIds' | 'defaultLeadAgentId'>

export type ConversationRoster = NewConversationDefaults & { team?: TeamSelection }

export type InitialPendingRoster = Pick<ConversationRoster, 'team'> & { explicit: boolean }

type ConfiguredProject = Pick<ThreadSnapshot['thread'], 'projectBindingKind' | 'projectPath' | 'version'>

export interface PendingThreadSetup {
  projects: ProjectNavigationGroup[]
  teams: Team[]
  initialRoster?: InitialPendingRoster
  defaults(projectPath: string | null): ConversationRoster | null
  onChooseDirectory(): Promise<WorkspaceSelection | null>
  onSaveDefault(configuration: PendingThreadConfiguration, scope: 'project' | 'global'): Promise<void>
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
  mentionedAgentIds: readonly string[],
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
  const draftRef = useRef(draft)
  const handledMentions = useRef(new Set<string>())
  const projectWrite = useRef(Promise.resolve())
  const active = Boolean(setup && snapshot.thread.activationState === 'pending')
  const roster = draft.roster
  const preview = useMemo(() => active ? previewWithRoster(snapshot, agents, roster) : snapshot, [active, agents, roster, snapshot])
  const updateDraft = useCallback((next: typeof draft): void => {
    draftRef.current = next
    setDraft(next)
  }, [])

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
      if (nextRoster !== current.roster) updateDraft({ ...current, roster: nextRoster, explicit: true })
    }
    handledMentions.current = nextHandled
  }, [agents, snapshot, updateDraft])

  useLayoutEffect(() => {
    if (active) includeMentionedMembers(mentionedAgentIds)
  }, [active, includeMentionedMembers, mentionedAgentIds])

  if (!active || !setup) return null

  async function configure(workspace: WorkspaceSelection | null, selection?: ConversationRoster): Promise<void> {
    const { id } = snapshot.thread
    const result = await client.request<StoredCommandResult & { payload: { version: number; projectPath: string } }>('threads.create', {
      commandId: newCommandId(), pendingThreadId: id, expectedVersion: applied.current.version,
      workspace: workspace ? { projectPath: workspace.projectPath } : null,
      ...(selection ?? { workspaceOnly: true }),
      collaborationMode: 'peer', activationState: 'pending'
    })
    if (result.status === 'rejected') throw new OperationFailure(normalizeFailure(result))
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
    if (workspace?.projectPath === draftRef.current.workspace?.projectPath) return
    selectProject(workspace)
    // Latest selection stays editable. Only the writes consume consecutive Thread versions.
    const write = projectWrite.current.then(() => configure(workspace)).catch(error => {
      if (projectWrite.current !== write) return
      selectProject(draftRef.current.boundWorkspace)
      setup.onError(error)
    })
    projectWrite.current = write
  }

  const waitForProject = async (): Promise<void> => {
    let write: Promise<void>
    do {
      write = projectWrite.current
      await write
    } while (write !== projectWrite.current)
  }

  return {
    workspace: draft.workspace,
    roster,
    preview,
    projectBound: draft.workspace !== null && draft.workspace.projectPath === draft.boundWorkspace?.projectPath,
    changeRoster: (selection: ConversationRoster) => updateDraft({ ...draftRef.current, roster: selection, explicit: true }),
    changeProject,
    waitForProject,
    prepareSend: async (agentIds: readonly string[]) => {
      await waitForProject()
      includeMentionedMembers(agentIds)
      const { boundWorkspace, roster } = draftRef.current
      const prepared = previewWithRoster(snapshot, agents, roster)
      if (composerInvitationTargets(agentIds, prepared.members, agents, false).unavailableAgentIds.length > 0) {
        throw new Error(uiAttribute('提及的队员当前不可接收，请调整后重试。'))
      }
      if (!sameRoster(roster, applied.current.roster)) await configure(boundWorkspace, roster)
      return prepared
    }
  }
}

export function PendingThreadControls({ workspace, selection, setup, agents, disabled, onRosterChange, onProjectChange }: {
  workspace: WorkspaceSelection | null
  selection: ConversationRoster
  setup: PendingThreadSetup
  agents: AgentProfile[]
  disabled: boolean
  onRosterChange(selection: ConversationRoster): void
  onProjectChange(workspace: WorkspaceSelection | null): void
}): React.JSX.Element {
  const [projectOpen, setProjectOpen] = useState(false)
  const [savedScope, setSavedScope] = useState<'project' | 'global' | null>(null)
  const saved = setup.defaults(workspace?.projectPath ?? null)
  const sameDefault = saved !== null && sameRoster(selection, saved)
  const changeProject = (next: WorkspaceSelection | null): void => {
    setProjectOpen(false)
    setSavedScope(null)
    onProjectChange(next)
  }
  const save = (scope: 'project' | 'global'): void => {
    void setup.onSaveDefault({ ...selection, workspace }, scope).then(() => setSavedScope(scope))
  }
  const canSaveDefault = !sameDefault && selection.memberAgentIds.length > 0 && selection.memberAgentIds.every(id =>
    agents.some(agent => agent.agentId === id && isNewConversationAgentAvailable(agent))
  )
  return <section className="composer-tray pending-thread-controls" aria-label={uiAttribute('对话设置')}>
    <MissionProjectPicker open={projectOpen} projects={setup.projects} workspace={workspace} projectLabel={workspace?.name ?? uiAttribute('快速对话')}
      portalContainer={null} side="top" disabled={disabled} onOpenChange={setProjectOpen}
      onQuickChat={() => changeProject(null)} onProject={changeProject}
      onChooseDirectory={() => void setup.onChooseDirectory().then(result => { if (result) changeProject(result) }).catch(setup.onError)} />
    <ConversationPeoplePicker selection={selection} agents={agents} teams={setup.teams} disabled={disabled}
      onChange={next => { setSavedScope(null); onRosterChange(next) }} />
    {canSaveDefault && (workspace ? <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild><button type="button" className="pending-thread-save-default" disabled={disabled}>
        {uiAttribute('设为默认')}<DialogControlIcon name="chevron" />
      </button></DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="sidebar-action-menu pending-thread-default-menu" side="top" align="end" sideOffset={6}>
          <DropdownMenu.Item className="sidebar-action-menu-item" onSelect={() => save('project')}>
            {uiAttribute('只用于 {0}', workspace.name)}
          </DropdownMenu.Item>
          <DropdownMenu.Item className="sidebar-action-menu-item" onSelect={() => save('global')}>{uiAttribute('所有项目')}</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root> : <button type="button" className="pending-thread-save-default" disabled={disabled}
      onClick={() => save('global')}>{uiAttribute('设为默认')}</button>)}
    {sameDefault && savedScope && <span className="pending-thread-default-saved" role="status">{
      savedScope === 'project' && workspace ? uiAttribute('已设为 {0} 的默认', workspace.name) : uiAttribute('已设为默认')
    }</span>}
  </section>
}

export function ConversationPeoplePicker({ selection, agents, teams, disabled, variant = 'tray', defaultOpen = false, onDismiss, onChange }: {
  selection: ConversationRoster
  agents: AgentProfile[]
  teams: Team[]
  disabled?: boolean
  variant?: 'tray' | 'project-default'
  defaultOpen?: boolean
  onDismiss?(): void
  onChange(selection: ConversationRoster): void
}): React.JSX.Element {
  const [peopleOpen, setPeopleOpen] = useState(defaultOpen)
  const [allTeams, setAllTeams] = useState(false)
  const [query, setQuery] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const projectDefault = variant === 'project-default'
  const lead = selection.defaultLeadAgentId
  const selected = rosterLeadFirst(selection)
  const emptyProject = projectDefault && selected.length === 0
  const teamId = selection.team?.teamId
  const team = teams.find(item => item.id === teamId)
  const names = selected.map(id => agents.find(agent => agent.agentId === id)?.displayName ?? id)
  const audience = team?.name ?? (names.length > 3 ? uiAttribute('{0} 等 {1} 人', names[0], names.length)
    : names.join('、') || uiAttribute(emptyProject ? '选择队员' : '请选择'))
  const matches = query.trim().toLocaleLowerCase()
  const listedTeams = teams.filter(item => item.name.toLocaleLowerCase().includes(matches))
  const listedAgents = agents.filter(agent => agent.presence !== 'removed'
    && `${agent.displayName} ${agent.teamRole}`.toLocaleLowerCase().includes(matches))
  const chooseTeam = (item: Team): void => {
    setPeopleOpen(false)
    onChange({
      memberAgentIds: item.memberAgentIds, defaultLeadAgentId: item.defaultLeadAgentId,
      team: { teamId: item.id, expectedVersion: item.version }
    })
  }
  return <Popover.Root open={peopleOpen} onOpenChange={open => {
    setPeopleOpen(open)
    if (!open) {
      setQuery('')
      setAllTeams(false)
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
          onKeyDown={event => {
            if (!['ArrowDown', 'ArrowUp'].includes(event.key) || event.nativeEvent.isComposing) return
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
              aria-label={uiAttribute('搜索团队或队员')} placeholder={uiAttribute('搜索团队、队员或角色')}
              autoComplete="off" spellCheck={false}
              onKeyDown={event => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
                event.preventDefault()
                event.currentTarget.closest('.pending-thread-picker')
                  ?.querySelector<HTMLButtonElement>('.compact-option:not(:disabled)')?.click()
              }} />
          </label>
          <div className="pending-thread-picker-results">
            {listedTeams.length > 0 && <div className="pending-thread-picker-group">
              <h3>{uiAttribute('团队')}</h3>
              {(matches || allTeams ? listedTeams : listedTeams.slice(0, 3)).map(item => <button type="button" className="compact-option"
                key={item.id} disabled={disabled || !item.memberAgentIds.every(id => agents.some(agent => agent.agentId === id && isNewConversationAgentAvailable(agent)))}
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
                  <button type="button" className="compact-option" disabled={disabled || !canUse} onClick={() => {
                    setPeopleOpen(false)
                    onChange(customRoster([agent.agentId]))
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
                      : addRosterMembers(selection, [agent.agentId]))}>
                    <span aria-hidden="true">{checked && <DialogControlIcon name="check" />}</span>
                  </button>
                </div>
              })}
            </div>}
            {!listedTeams.length && !listedAgents.length && <p className="mission-picker-empty" role="status">
              {uiAttribute('没有匹配的团队或队员')}
            </p>}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
}

import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import * as Popover from '@radix-ui/react-popover'
import { useRef, useState } from 'react'
import type { AgentProfile, CreateThreadRequest, NewConversationDefaults, ProjectNavigationGroup, Team, TeamSelection, ThreadSnapshot, WorkspaceSelection } from '@contracts'
import { DialogControlIcon } from './AppDialog'
import { MemberAvatar } from './MemberAvatar'
import { MissionProjectPicker } from './NewConversationDialog'
import { TeamGlyph } from './MissionDefinitionEditor'
import { NavigationIcon } from './NavigationIcon'
import { isNewConversationAgentAvailable } from './new-conversation-availability'
import { uiAttribute } from './interface-language'

export type PendingThreadConfiguration = Pick<CreateThreadRequest, 'workspace' | 'team' | 'memberAgentIds' | 'defaultLeadAgentId'>

export type ConversationRoster = NewConversationDefaults & { team?: TeamSelection }

export function PendingThreadControls({ snapshot, projectName, projects, agents, teams, teamId, defaultRoster,
  explicitlySelected, projectDefaultUnavailable, disabled, onChange, onChooseDirectory, onSaveDefault }: {
  snapshot: ThreadSnapshot
  projectName: string | null
  projects: ProjectNavigationGroup[]
  agents: AgentProfile[]
  teams: Team[]
  teamId: string | null
  defaultRoster(projectPath: string | null): ConversationRoster | null
  explicitlySelected: boolean
  projectDefaultUnavailable?: boolean
  disabled: boolean
  onChange(configuration: PendingThreadConfiguration, explicitRosterChoice?: boolean): Promise<void>
  onChooseDirectory(): Promise<WorkspaceSelection | null>
  onSaveDefault(configuration: PendingThreadConfiguration, scope: 'project' | 'global'): Promise<void>
}): React.JSX.Element {
  const [projectOpen, setProjectOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [savedScope, setSavedScope] = useState<'project' | 'global' | null>(null)
  const busy = useRef(false)
  const workspace = snapshot.thread.projectBindingKind === 'directory'
    ? { name: projectName ?? uiAttribute('当前项目'), projectPath: snapshot.thread.projectPath } : null
  const team = teams.find(item => item.id === teamId)
  const current: ConversationRoster = {
    memberAgentIds: snapshot.members.filter(member => member.membershipStatus === 'active').map(member => member.agentId),
    defaultLeadAgentId: snapshot.thread.defaultLeadAgentId ?? '',
    team: team ? { teamId: team.id, expectedVersion: team.version } : undefined
  }
  const saved = defaultRoster(workspace?.projectPath ?? null)
  const sameDefault = saved !== null && current.team?.teamId === saved.team?.teamId
    && current.defaultLeadAgentId === saved?.defaultLeadAgentId
    && current.memberAgentIds.length === saved.memberAgentIds.length
    && current.memberAgentIds.every(id => saved.memberAgentIds.includes(id))
  const change = async (selection: ConversationRoster, next: WorkspaceSelection | null, explicit = false): Promise<void> => {
    if (busy.current) return
    busy.current = true
    setSaving(true)
    setSavedScope(null)
    try { await onChange({ ...selection, workspace: next ? { projectPath: next.projectPath } : null }, explicit) }
    finally { busy.current = false; setSaving(false) }
  }
  const changeProject = (next: WorkspaceSelection | null): void => {
    setProjectOpen(false)
    const selection = explicitlySelected ? current : defaultRoster(next?.projectPath ?? null)
    void change(selection ?? { memberAgentIds: [], defaultLeadAgentId: '' }, next)
  }
  const save = (scope: 'project' | 'global'): void => {
    if (busy.current) return
    busy.current = true
    setSaving(true)
    void onSaveDefault({ ...current, workspace }, scope).then(() => setSavedScope(scope))
      .finally(() => { busy.current = false; setSaving(false) })
  }
  const locked = disabled || saving
  const canSaveDefault = !sameDefault && current.memberAgentIds.length > 0 && current.memberAgentIds.every(id =>
    agents.some(agent => agent.agentId === id && isNewConversationAgentAvailable(agent))
  )
  return <section className="composer-tray pending-thread-controls" aria-label={uiAttribute('对话设置')}>
    <MissionProjectPicker open={projectOpen} projects={projects} workspace={workspace} projectLabel={workspace?.name ?? uiAttribute('快速对话')}
      portalContainer={null} side="top" disabled={locked} onOpenChange={setProjectOpen}
      onQuickChat={() => changeProject(null)} onProject={changeProject}
      onChooseDirectory={() => void onChooseDirectory().then(result => { if (result) changeProject(result) })} />
    <ConversationPeoplePicker selection={current} agents={agents} teams={teams} disabled={locked}
      warning={projectDefaultUnavailable ? uiAttribute('项目默认配置不可用') : undefined}
      onChange={selection => void change(selection, workspace, true)} />
    {canSaveDefault && (workspace ? <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild><button type="button" className="pending-thread-save-default" disabled={locked}>
        {uiAttribute('设为默认')}<Chevron />
      </button></DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="sidebar-action-menu pending-thread-default-menu" side="top" align="end" sideOffset={6}>
          <DropdownMenu.Item className="sidebar-action-menu-item" onSelect={() => save('project')}>
            {uiAttribute('只用于 {0}', workspace.name)}
          </DropdownMenu.Item>
          <DropdownMenu.Item className="sidebar-action-menu-item" onSelect={() => save('global')}>{uiAttribute('所有项目')}</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root> : <button type="button" className="pending-thread-save-default" disabled={locked}
      onClick={() => save('global')}>{uiAttribute('设为默认')}</button>)}
    {sameDefault && savedScope && <span className="pending-thread-default-saved" role="status">{
      savedScope === 'project' && workspace ? uiAttribute('已设为 {0} 的默认', workspace.name) : uiAttribute('已设为默认')
    }</span>}
  </section>
}

export function ConversationPeoplePicker({ selection, agents, teams, disabled, warning, onChange }: {
  selection: ConversationRoster
  agents: AgentProfile[]
  teams: Team[]
  disabled?: boolean
  warning?: string
  onChange(selection: ConversationRoster): void
}): React.JSX.Element {
  const [peopleOpen, setPeopleOpen] = useState(false)
  const [allTeams, setAllTeams] = useState(false)
  const [query, setQuery] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const lead = selection.defaultLeadAgentId
  const selected = [...selection.memberAgentIds].sort((left, right) => Number(right === lead) - Number(left === lead))
  const teamId = selection.team?.teamId
  const team = teams.find(item => item.id === teamId)
  const names = selected.map(id => agents.find(agent => agent.agentId === id)?.displayName ?? id)
  const audience = team?.name ?? (names.length > 3 ? uiAttribute('{0} 等 {1} 人', names[0], names.length) : names.join('、') || uiAttribute('请选择'))
  const matches = query.trim().toLocaleLowerCase()
  const listedTeams = teams.filter(item => item.name.toLocaleLowerCase().includes(matches))
  const listedAgents = agents.filter(agent => agent.presence !== 'removed'
    && `${agent.displayName} ${agent.teamRole}`.toLocaleLowerCase().includes(matches))
  const roster = (memberAgentIds: string[]): ConversationRoster => ({ memberAgentIds, defaultLeadAgentId: memberAgentIds[0] ?? '' })
  const chooseTeam = (item: Team): void => {
    setPeopleOpen(false)
    onChange({
      memberAgentIds: item.memberAgentIds, defaultLeadAgentId: item.defaultLeadAgentId,
      team: { teamId: item.id, expectedVersion: item.version }
    })
  }
  return <Popover.Root open={peopleOpen} onOpenChange={open => { setPeopleOpen(open); if (!open) { setQuery(''); setAllTeams(false) } }}>
      <Popover.Trigger asChild>
        <button type="button" className="pending-thread-people" disabled={disabled} data-warning={Boolean(warning) || undefined}
          title={warning} aria-label={[uiAttribute('参与的队员：{0}', audience), warning].filter(Boolean).join(' · ')}>
          {team ? <span className="pending-thread-team-icon"><TeamGlyph /></span> : selected.length === 0 ? <NavigationIcon name="users" /> : <span className="pending-thread-avatars">
            {selected.slice(0, 3).map(id => {
              const member = agents.find(item => item.agentId === id)
              return <MemberAvatar key={id} agentId={id} avatarRef={member?.avatarRef ?? null} displayName={member?.displayName ?? ''} size="mention" decorative />
            })}
          </span>}
          {warning && <NavigationIcon name="info" />}
          <span>{audience}{team && <small>{uiAttribute('{0} 人', selected.length)}</small>}</span>
          <Chevron />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="compact-menu pending-thread-picker" align="start" side="top" sideOffset={6} collisionPadding={10}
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
              {!matches && !allTeams && listedTeams.length > 3 && <button type="button" className="compact-option"
                onClick={() => setAllTeams(true)}>{uiAttribute('全部 {0} 个团队', listedTeams.length)}</button>}
            </div>}
            {listedAgents.length > 0 && <div className="pending-thread-picker-group">
              <h3>{uiAttribute('队员')}</h3>
              {listedAgents.map(agent => {
                const checked = selected.includes(agent.agentId)
                const canUse = isNewConversationAgentAvailable(agent)
                return <div className="pending-thread-person" key={agent.agentId}>
                  <button type="button" className="compact-option" disabled={disabled || !canUse} onClick={() => {
                    setPeopleOpen(false)
                    onChange(roster([agent.agentId]))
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
                    onClick={() => onChange(roster(checked ? selected.filter(id => id !== agent.agentId) : [...selected, agent.agentId]))}>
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

function Chevron(): React.JSX.Element {
  return <svg className="pending-thread-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <path d="m4.5 6.5 3.5 3 3.5-3" />
  </svg>
}

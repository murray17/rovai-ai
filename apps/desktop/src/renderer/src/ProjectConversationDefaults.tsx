import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { useEffect, useRef, useState } from 'react'
import type { AgentProfile, ProjectNavigationGroup, Team } from '@contracts'
import { ConversationPeoplePicker, type ConversationRoster } from './PendingThreadControls'
import { uiAttribute } from './interface-language'
import type { ProjectConversationDefaults as SavedDefaults } from './new-conversation-preferences'

export function ProjectConversationDefaults({ projects, defaults, focusProjectPath, agents, teams, defaultRoster, onSave }: {
  projects: ProjectNavigationGroup[]
  defaults: SavedDefaults
  focusProjectPath: string | null
  agents: AgentProfile[]
  teams: Team[]
  defaultRoster(path: string): ConversationRoster | null
  onSave(projectPath: string, roster: ConversationRoster | null): void
}): React.JSX.Element {
  const [open, setOpen] = useState(Boolean(focusProjectPath))
  const [adding, setAdding] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const focused = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focusProjectPath) setOpen(true)
  }, [focusProjectPath])
  useEffect(() => {
    if (open && focusProjectPath) focused.current?.scrollIntoView({ block: 'nearest' })
  }, [open, focusProjectPath])
  const saved = projects.filter(project => defaults[project.projectPath])
  const rows = projects.filter(project => defaults[project.projectPath]
    || project.projectPath === adding || project.projectPath === focusProjectPath)
  const unsaved = projects.filter(project => !rows.includes(project))
  const needle = query.trim().toLocaleLowerCase()
  return <section className="project-conversation-defaults">
    <button type="button" className="quiet-button project-conversation-defaults-heading" aria-expanded={open}
      onClick={() => { setOpen(value => !value); setQuery('') }}>
      <strong>{uiAttribute('单独设置的项目')}</strong>
      <span>{saved.length ? uiAttribute('{0} 个', saved.length) : uiAttribute('无')}</span>
      <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <path d="m4.5 6.5 3.5 3 3.5-3" />
      </svg>
    </button>
    {open && <>
      {rows.length > 6 && <input className="project-defaults-search" type="search" aria-label={uiAttribute('搜索项目')}
        value={query} onChange={event => setQuery(event.target.value)} />}
      <div className="project-conversation-defaults-list">
        {rows.filter(project => project.name.toLocaleLowerCase().includes(needle)).map(project => {
          const path = project.projectPath
          const choice = defaults[path]
          const team = choice && 'teamId' in choice ? teams.find(item => item.id === choice.teamId) : undefined
          const selection = team
            ? { memberAgentIds: team.memberAgentIds, defaultLeadAgentId: team.defaultLeadAgentId,
                team: { teamId: team.id, expectedVersion: team.version } }
            : choice && 'memberAgentIds' in choice ? choice
              : defaultRoster(path) ?? { memberAgentIds: [], defaultLeadAgentId: '' }
          const highlighted = focusProjectPath === path
          return <div className="project-conversation-defaults-row" key={path} ref={highlighted ? focused : undefined} data-selected={highlighted || undefined}>
            <span title={path}>{project.name}</span>
            <ConversationPeoplePicker selection={selection} agents={agents} teams={teams} onChange={next => {
              onSave(path, next)
              if (adding === path) setAdding(null)
            }} />
            {choice && <button type="button" className="quiet-button compact" aria-label={uiAttribute('恢复通用默认')}
              title={uiAttribute('恢复通用默认')} onClick={() => onSave(path, null)}>×</button>}
          </div>
        })}
      </div>
      {unsaved.length > 0 && <DropdownMenu.Root modal={false}>
        <DropdownMenu.Trigger asChild><button className="quiet-button compact" type="button">{uiAttribute('添加项目')}</button></DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className="sidebar-action-menu pending-thread-default-menu" sideOffset={4}>
            {unsaved.map(project => <DropdownMenu.Item className="sidebar-action-menu-item" key={project.projectPath}
              onSelect={() => { setQuery(''); setAdding(project.projectPath) }}>{project.name}</DropdownMenu.Item>)}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>}
    </>}
  </section>
}

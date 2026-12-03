import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { useEffect, useRef, useState } from 'react'
import type { AgentProfile, ProjectNavigationGroup, Team } from '@contracts'
import { DialogControlIcon } from './AppDialog'
import { NavigationIcon } from './NavigationIcon'
import { ConversationPeoplePicker, type ConversationRoster } from './PendingThreadControls'
import { uiAttribute } from './interface-language'
import type { ConversationDefaultChoice, ProjectConversationDefaults as SavedDefaults } from './new-conversation-preferences'

const emptyRoster: ConversationRoster = { memberAgentIds: [], defaultLeadAgentId: '' }

export function ProjectConversationDefaults({ projects, defaults, focusProjectPath, agents, teams, defaultRoster, onSave }: {
  projects: ProjectNavigationGroup[]
  defaults: SavedDefaults
  focusProjectPath: string | null
  agents: AgentProfile[]
  teams: Team[]
  defaultRoster(path: string): ConversationRoster | null
  onSave(projectPath: string, roster: ConversationRoster | ConversationDefaultChoice | null): boolean
}): React.JSX.Element {
  const [open, setOpen] = useState(Boolean(focusProjectPath))
  const [adding, setAdding] = useState(() => focusProjectPath && !defaults[focusProjectPath] ? focusProjectPath : null)
  const [query, setQuery] = useState('')
  const [undo, setUndo] = useState<{ path: string; previous: ConversationDefaultChoice | null } | null>(null)
  const focused = useRef<HTMLDivElement>(null)
  const openingPicker = useRef(false)
  const focusedPath = adding ?? focusProjectPath
  useEffect(() => {
    if (open) focused.current?.scrollIntoView({ block: 'nearest' })
  }, [open, focusedPath])
  const saved = projects.filter(project => defaults[project.projectPath])
  const pending = adding && !defaults[adding] ? projects.find(project => project.projectPath === adding) : undefined
  const rows = pending ? [...saved, pending] : saved
  const unsaved = projects.filter(project => !rows.includes(project))
  const needle = query.trim().toLocaleLowerCase()
  return <section className="project-conversation-defaults">
    <button type="button" className="project-conversation-defaults-heading" aria-expanded={open}
      onClick={() => { setOpen(value => !value); setQuery(''); setAdding(null) }}>
      <strong>{uiAttribute('单独设置的项目')}</strong>
      <span>{saved.length ? uiAttribute('{0} 个', saved.length) : uiAttribute('无')}</span>
      <DialogControlIcon name="chevron" />
    </button>
    {open && <>
      {saved.length > 6 && <label className="runtime-model-search project-defaults-search">
        <NavigationIcon name="search" />
        <input type="search" aria-label={uiAttribute('搜索项目')} placeholder={uiAttribute('搜索项目')}
          value={query} spellCheck={false} autoComplete="off" onChange={event => setQuery(event.target.value)} />
      </label>}
      <div className="project-conversation-defaults-list">
        {rows.filter(project => project.name.toLocaleLowerCase().includes(needle)).map(project => {
          const path = project.projectPath
          const choice = defaults[path]
          const team = choice && 'teamId' in choice ? teams.find(item => item.id === choice.teamId) : undefined
          const selection = team
            ? { memberAgentIds: team.memberAgentIds, defaultLeadAgentId: team.defaultLeadAgentId,
                team: { teamId: team.id, expectedVersion: team.version } }
            : choice && 'memberAgentIds' in choice ? choice
              : choice ? defaultRoster(path) ?? emptyRoster : emptyRoster
          const highlighted = focusedPath === path
          return <div className="project-conversation-defaults-row" key={path} data-undo={undo?.path === path || undefined} ref={highlighted ? focused : undefined} data-selected={highlighted || undefined}>
            <span className="project-conversation-defaults-name" title={path}>
              <NavigationIcon name="folder" /><span>{project.name}</span>
            </span>
            <ConversationPeoplePicker variant="project-default" selection={selection} agents={agents} teams={teams}
              defaultOpen={!choice} onDismiss={choice ? undefined : () => setAdding(null)}
              onChange={(next, replacement) => {
                if (!onSave(path, next)) return
                setUndo(replacement ? { path, previous: choice ?? null } : null)
                if (adding === path) setAdding(null)
              }} />
            {undo?.path === path && <button type="button" className="quiet-button compact" onClick={() => {
              if (onSave(path, undo.previous)) setUndo(null)
            }}>{uiAttribute('撤销')}</button>}
            {choice && <button type="button" className="project-conversation-defaults-remove" aria-label={uiAttribute('恢复通用默认')}
              title={uiAttribute('恢复通用默认')} onClick={() => { if (onSave(path, null)) setUndo(null) }}><DialogControlIcon name="close" /></button>}
          </div>
        })}
      </div>
      {unsaved.length > 0 && <DropdownMenu.Root modal={false}>
        <DropdownMenu.Trigger asChild><button className="project-conversation-defaults-add" type="button">
          <DialogControlIcon name="plus" />{uiAttribute('为项目设置默认')}
        </button></DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className="sidebar-action-menu pending-thread-default-menu" sideOffset={4}
            onCloseAutoFocus={event => {
              // Let the newly opened people picker receive focus after choosing a project.
              if (openingPicker.current) event.preventDefault()
              openingPicker.current = false
            }}>
            {unsaved.map(project => <DropdownMenu.Item className="sidebar-action-menu-item" key={project.projectPath}
              onSelect={() => {
                openingPicker.current = true
                setQuery('')
                setAdding(project.projectPath)
              }}>{project.name}</DropdownMenu.Item>)}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>}
    </>}
  </section>
}

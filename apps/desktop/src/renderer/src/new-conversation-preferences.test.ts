import { describe, expect, it } from 'vitest'
import type {
  AgentProfile,
  GeneralPreferencesSnapshot,
  NavigationThreadItem,
  NavigationSnapshot
} from '@contracts'
import {
  currentProjectAccessDecision,
  currentProjectForThread,
  currentProjectWorkspace,
  navigationWithProjectDirectories,
  navigationWithProjectOrder,
  parseCurrentProject,
  projectConversationDefault,
  projectTargetKey,
  resolveNewConversationDefaults
} from './new-conversation-preferences'

describe('new conversation preferences', () => {
  it('restores only exact current Project selections', () => {
    expect(parseCurrentProject(null)).toEqual({ kind: 'quick_chat' })
    expect(parseCurrentProject('{broken')).toEqual({ kind: 'quick_chat' })
    expect(parseCurrentProject(JSON.stringify({ kind: 'directory', projectPath: '/repo' })))
      .toEqual({ kind: 'directory', projectPath: '/repo' })
    expect(parseCurrentProject(JSON.stringify({ kind: 'directory', projectPath: '' })))
      .toEqual({ kind: 'quick_chat' })
  })

  it('derives the current Project from a Thread without coupling it to disclosure state', () => {
    expect(currentProjectForThread(thread('directory', '/repo')))
      .toEqual({ kind: 'directory', projectPath: '/repo' })
    expect(currentProjectForThread(thread('quick_chat', '/quick-chat')))
      .toEqual({ kind: 'quick_chat' })
  })

  it('projects the persisted Project order without mutating the activity-sorted snapshot', () => {
    const navigation: NavigationSnapshot = {
      schemaVersion: 3,
      throughGlobalSequence: 7,
      quickChat: { totalCount: 0, recentThreads: [] },
      projects: [project('/repo/c'), project('/repo/a'), project('/repo/b')]
    }

    const displayed = navigationWithProjectOrder(navigation, [
      projectTargetKey('/repo/b'),
      projectTargetKey('/repo/a')
    ])

    expect(displayed?.projects.map((candidate) => candidate.projectPath))
      .toEqual(['/repo/b', '/repo/a', '/repo/c'])
    expect(navigation.projects.map((candidate) => candidate.projectPath))
      .toEqual(['/repo/c', '/repo/a', '/repo/b'])
    expect(navigationWithProjectOrder(navigation, null)).toBe(navigation)
  })

  it('does not inspect a cached Project until removed-Project authority is ready', () => {
    const navigation: NavigationSnapshot = {
      schemaVersion: 3,
      throughGlobalSequence: 7,
      quickChat: { totalCount: 0, recentThreads: [] },
      projects: []
    }
    const currentProject = { kind: 'directory', projectPath: '/Users/person/Downloads' } as const

    expect(currentProjectAccessDecision({
      currentProject,
      currentWorkspaceHint: null,
      navigation,
      removedProjectKeys: new Set(),
      removedProjectAuthorityReady: false
    })).toBe('wait')
    expect(currentProjectAccessDecision({
      currentProject,
      currentWorkspaceHint: null,
      navigation,
      removedProjectKeys: new Set([projectTargetKey(currentProject.projectPath)]),
      removedProjectAuthorityReady: true
    })).toBe('fallback')
    expect(currentProjectAccessDecision({
      currentProject,
      currentWorkspaceHint: null,
      navigation,
      removedProjectKeys: new Set(),
      removedProjectAuthorityReady: true
    })).toBe('inspect')
    expect(currentProjectAccessDecision({
      currentProject,
      currentWorkspaceHint: { name: 'Downloads', projectPath: currentProject.projectPath },
      navigation,
      removedProjectKeys: new Set(),
      removedProjectAuthorityReady: true
    })).toBe('keep_hint')
  })

  it('resolves the saved default for display without requiring a ready runtime', () => {
    const preferences = configuredPreferences()
    const present = profile('agent-a', 'present')
    const unready = profile('agent-b', 'present')
    unready.runtimeReadiness.status = 'needs_attention'
    expect(resolveNewConversationDefaults(preferences, [present, unready])?.defaults).toEqual(preferences.newConversationDefaults)
  })

  it('keeps the usable project roster, then falls through the general default and member order', () => {
    const a = availableProfile('agent-a', 2)
    const b = availableProfile('agent-b', 1)
    const c = availableProfile('agent-c', 0)
    const agents = [a, b, c]
    const general = {
      ...configuredPreferences(), newConversationDefaultsRequireConfirmation: true,
      newConversationDefaults: { memberAgentIds: ['agent-c', 'agent-a'], defaultLeadAgentId: 'agent-c' }
    }
    const project = { memberAgentIds: ['missing', 'agent-b'], defaultLeadAgentId: 'missing' }
    expect(projectConversationDefault(project, general, agents, [])?.defaults)
      .toEqual({ memberAgentIds: ['agent-b'], defaultLeadAgentId: 'agent-b' })
    b.presence = 'away'
    c.runtimeReadiness.status = 'needs_attention'
    expect(projectConversationDefault(project, general, agents, [])?.defaults)
      .toEqual({ memberAgentIds: ['agent-a'], defaultLeadAgentId: 'agent-a' })
    expect(general.newConversationDefaults.memberAgentIds).toEqual(['agent-c', 'agent-a'])
    c.runtimeReadiness.status = 'ready'
    expect(projectConversationDefault(undefined, null, agents, [])?.lead.agentId).toBe('agent-c')
    expect(projectConversationDefault(undefined, null, [profile('agent-d', 'present')], [])).toBeNull()
  })

  it('uses a partial default team as a roster and restores the team when all members are available', () => {
    const a = availableProfile('agent-a', 0)
    const b = availableProfile('agent-b', 1)
    const team = { id: 'team-1', name: 'Release', guidance: '', version: 1,
      memberAgentIds: ['agent-a', 'agent-b'], defaultLeadAgentId: 'agent-b' }
    const preferences = { ...configuredPreferences(), newConversationTeamId: team.id }
    b.runtimeConfiguration = null
    const partial = projectConversationDefault(undefined, preferences, [a, b], [team])
    expect(partial?.defaults).toEqual({ memberAgentIds: ['agent-a'], defaultLeadAgentId: 'agent-a' })
    expect(partial?.team).toBeUndefined()
    const restored = projectConversationDefault(undefined, preferences, [a, availableProfile('agent-b', 1)], [team])
    expect(restored?.defaults.memberAgentIds).toEqual(team.memberAgentIds)
    expect(restored?.lead.agentId).toBe('agent-b')
    expect(restored?.team).toEqual({ teamId: team.id, expectedVersion: team.version })
  })
})

function configuredPreferences(): GeneralPreferencesSnapshot {
  return {
    schemaVersion: 9,
    remoteAccess: { autoStart: false, port: 8766 },
    executionConsoleAutoOpen: false,
      newConversationTeamId: null,
      interfaceLanguagePreference: 'zh-CN', systemLanguage: 'en', languageRevision: 0, readError: null,
    interfaceLanguage: 'zh-CN',
    startupLocationMode: 'last_location',
    lastSettingsSection: 'general',
    executionConsolePlacement: 'bottom',
    newConversationDefaults: {
      memberAgentIds: ['agent-a', 'agent-b'],
      defaultLeadAgentId: 'agent-a'
    },
    newConversationDefaultsRequireConfirmation: false,
    oneClickNewConversationEnabled: true,
    worldMapEnabled: true
  }
}

function profile(agentId: string, presence: AgentProfile['presence']): AgentProfile {
  return {
    agentId,
    displayName: agentId,
    avatarRef: null,
    accent: null,
    teamRole: '',
    professionalResponsibilities: '',
    personalityTraits: [],
    workingPrinciples: '',
    growthTopic: '',
    defaultCapabilities: [],
    presence,
    runtimeConfiguration: null,
    runtimeReadiness: { status: 'runtime_not_configured', blockers: [] },
    memberOrder: 0,
    version: 1,
    createdAt: '2026-08-09T00:00:00Z',
    updatedAt: '2026-08-09T00:00:00Z',
    removedAt: presence === 'removed' ? '2026-08-09T00:00:00Z' : null
  }
}

function availableProfile(agentId: string, memberOrder: number): AgentProfile {
  return {
    ...profile(agentId, 'present'), memberOrder,
    runtimeConfiguration: { adapterKind: 'codex-cli', model: { mode: 'runtime_default' },
      permissions: { adapterKind: 'codex-cli', schemaVersion: 1,
        values: { sandbox_mode: 'workspace-write', approval_policy: 'on-request' } } },
    runtimeReadiness: { status: 'ready', blockers: [] }
  }
}

function thread(
  projectBindingKind: NavigationThreadItem['projectBindingKind'],
  projectPath: string
): Pick<NavigationThreadItem, 'projectBindingKind' | 'projectPath'> {
  return { projectBindingKind, projectPath }
}

function project(projectPath: string): NavigationSnapshot['projects'][number] {
  return {
    projectKey: projectTargetKey(projectPath),
    name: projectPath.split('/').at(-1) ?? projectPath,
    projectPath,
    lastActivityAt: '2026-08-09T00:00:00Z',
    lastActivityGlobalSequence: 1,
    totalCount: 0,
    recentThreads: []
  }
}

it('shows the Host catalog, including empty directories, and hides absent groups', () => {
  const group = project('/published')
  const navigation: NavigationSnapshot = {
    schemaVersion: 4, throughGlobalSequence: 1,
    quickChat: { totalCount: 0, recentThreads: [] },
    projects: [group, project('/removed')]
  }
  const catalog = { revision: 1, removedProjectPaths: ['/removed'], projects: [
    { projectPath: '/empty', name: null }, { projectPath: '/published', name: 'Shared name' }
  ] }
  const result = navigationWithProjectDirectories(navigation, catalog)
  expect(result?.projects.map(row => [row.projectPath, row.name])).toEqual([
    ['/empty', 'empty'], ['/published', 'Shared name']
  ])
  expect(navigationWithProjectDirectories(navigation, null)?.projects).toEqual([])
})

import { sendExistingCampMessage, composerDocumentForAddress } from './lib/create-configured-camp.mjs'
import { initializeGitFixture } from './lib/git-fixture.mjs'
import { mkdtemp, mkdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { configureCodexRuntime } from './configure-codex-runtime.mjs'
import { startSmokeCore, waitFor } from './lib/qualification-core.mjs'
import { removeEphemeralRuntimeCampFilesRoot } from './lib/runtime-camp-files-root.mjs'

const fixtureRoot = await realpath(await mkdtemp(join(tmpdir(), 'rovai-camp-intake-smoke-')))
const projectRoot = join(fixtureRoot, 'project')
const dataDir = join(fixtureRoot, 'data')
let core = null

try {
  await mkdir(projectRoot)
  await writeFile(join(projectRoot, 'README.md'), '# Camp intake fixture\n')
  await initializeGitFixture(projectRoot, {
    name: 'Rovai-ai Camp Intake Smoke', email: 'camp-intake@rovai.local'
  })

  core = startSmokeCore(dataDir)
  await core.request('health.check')

  const structural = await core.request('camps.creationPreflight')
  if (!structural.admissible
      || !structural.initialLeadAgentId
      || structural.presentMembers.length === 0
      || structural.presentMembers.some((member) => member.runtimeConfigured)) {
    throw new Error(`Unconfigured present members could not create a Camp: ${JSON.stringify(structural)}`)
  }

  const beforeSelection = await core.request('navigation.snapshot')
  const selectedWorkspace = await core.request('workspaces.inspect', { path: projectRoot })
  const afterSelection = await core.request('navigation.snapshot')
  if (JSON.stringify(afterSelection) !== JSON.stringify(beforeSelection)) {
    throw new Error(`Inspecting a repository changed persistent navigation state: ${JSON.stringify({ beforeSelection, afterSelection })}`)
  }

  const createCommandId = crypto.randomUUID()
  const createRequest = {
    commandId: createCommandId,
    name: null,
    workspace: { projectPath: selectedWorkspace.projectPath },
    memberAgentIds: structural.presentMembers.map((member) => member.agentId),
    defaultLeadAgentId: structural.initialLeadAgentId,
    collaborationMode: 'peer'
  }
  const created = await core.request('camps.create', createRequest)
  const createReplay = await core.request('camps.create', createRequest)
  if (created.status !== 'applied' || created.code !== 'camp.created') {
    throw new Error(`Configured Camp creation was not applied: ${JSON.stringify(created)}`)
  }
  if (createReplay.commandId !== created.commandId
      || createReplay.payload?.threadId !== created.payload?.threadId) {
    throw new Error(`Configured Camp creation replay was not stable: ${JSON.stringify(createReplay)}`)
  }

  const threadId = created.payload.threadId
  let snapshot = await core.request('camps.snapshot', { threadId })
  if (snapshot.thread.title !== '未命名对话'
      || snapshot.thread.projectBindingKind !== 'directory'
      || snapshot.thread.projectPath !== selectedWorkspace.projectPath
      || snapshot.thread.defaultLeadAgentId !== structural.initialLeadAgentId
      || snapshot.members.length !== structural.presentMembers.length
      || snapshot.messages.length !== 0
      || snapshot.turns.length !== 0
      || snapshot.agentRuns.length !== 0) {
    throw new Error(`Configured Camp was not empty at creation: ${JSON.stringify(snapshot)}`)
  }
  const navigationAfterCreation = await core.request('navigation.snapshot')
  if (!navigationAfterCreation.projects
    .flatMap((project) => project.recentThreads)
    .some((candidate) => candidate.id === threadId && candidate.title === '未命名对话')) {
    throw new Error(`Empty Camp did not appear in navigation: ${JSON.stringify(navigationAfterCreation)}`)
  }

  await core.stop()
  core = startSmokeCore(dataDir)
  const restoredEmptySnapshot = await core.request('camps.snapshot', { threadId })
  if (restoredEmptySnapshot.messages.length !== 0
      || restoredEmptySnapshot.turns.length !== 0
      || restoredEmptySnapshot.agentRuns.length !== 0) {
    throw new Error(`Empty Camp did not survive restart unchanged: ${JSON.stringify(restoredEmptySnapshot)}`)
  }

  const restoredHealth = await core.request('health.check')
  if (process.platform === 'win32'
      && process.env.ROVAI_WINDOWS_RUNTIME_QUALIFICATION_ADAPTER !== 'codex-cli') {
    let platformBlock = null
    try {
      await configureCodexRuntime(core.request, restoredHealth, ['agent_1'])
    } catch (error) {
      if (!String(error).includes('runtime_platform_not_qualified')) throw error
      platformBlock = 'runtime_platform_not_qualified'
    }
    if (!platformBlock) {
      throw new Error('Windows Runtime configuration did not fail closed at platform admission')
    }
    const deletion = await core.request('camps.delete', {
      commandId: crypto.randomUUID(),
      command: { threadId }
    })
    if (deletion.status !== 'accepted' || deletion.code !== 'camp.delete_accepted') {
      throw new Error(`Quiescent Windows Camp deletion was not accepted: ${JSON.stringify(deletion)}`)
    }
    await core.stop()
    core = startSmokeCore(dataDir)
    const afterDeletionRestart = await core.request('navigation.snapshot')
    if (afterDeletionRestart.quickChat.totalCount !== 0 || afterDeletionRestart.projects.length !== 0) {
      throw new Error(`Deleted Windows Camp or Project group returned after restart: ${JSON.stringify(afterDeletionRestart)}`)
    }
    console.log(JSON.stringify({
      ok: true,
      platform: 'windows-x64',
      threadId,
      structuralIntake: true,
      emptyCampRestartStable: true,
      runtimeExecutionBlocked: platformBlock,
      deleted: true,
      deletionSurvivedRestart: true
    }, null, 2))
  } else {
  const codexInstallation = await configureCodexRuntime(core.request, restoredHealth, ['agent_1'])
  const ready = await core.request('camps.creationPreflight')
  if (!ready.admissible || ready.initialLeadAgentId !== 'agent_1') {
    throw new Error(`Ready-first Lead selection did not select Luoke: ${JSON.stringify(ready)}`)
  }

  const sendCommandId = crypto.randomUUID()
  const firstRequest = {
    commandId: sendCommandId,
    threadId,
    content: composerDocumentForAddress({ mode: 'default' }, 'Reply with INTAKE_OK. Do not call tools.'),
    sourceAttachments: [],
    quotes: [],
    replyToThreadMessageId: null,
    execution: {
      taskId: null,
      purpose: 'Verify configured Camp intake and public reply.',
      completionRole: 'required'
    }
  }
  const firstResponse = await core.request('thread.messages.send', firstRequest)
  const replayResponse = await core.request('thread.messages.send', firstRequest)
  const first = firstResponse.commandResult
  const replay = replayResponse.commandResult
  if (first?.status !== 'accepted') {
    throw new Error(`Camp intake was not accepted: ${JSON.stringify(first)}`)
  }
  if (replay?.commandId !== first.commandId || JSON.stringify(replay.payload) !== JSON.stringify(first.payload)) {
    throw new Error(`Camp intake replay was not stable: ${JSON.stringify(replay)}`)
  }

  snapshot = await waitFor(async () => {
    const candidate = await core.request('camps.snapshot', { threadId })
    return candidate.agentRuns[0]?.status === 'succeeded'
      && candidate.messages.some((message) => message.authorType === 'agent' && message.body.includes('INTAKE_OK'))
      ? candidate
      : null
  }, 'first Camp AgentRun')
  if (snapshot.thread.defaultLeadAgentId !== structural.initialLeadAgentId
      || snapshot.thread.title === '未命名对话'
      || snapshot.members.length !== 4
      || snapshot.messageDeliveries.find(item => item.messageId === first.payload.threadMessageId)?.targetAgentRunId !== snapshot.agentRuns[0]?.id
      || snapshot.agentRuns.length !== 1
      || snapshot.agentRuns[0].startingGitObservation?.state !== 'git_valid'
      || snapshot.agentRuns[0].endingGitObservation?.state !== 'git_valid') {
    throw new Error(`Camp intake produced the wrong domain cardinality: ${JSON.stringify(snapshot)}`)
  }

  const firstConversationId = snapshot.agentRuns[0].conversationId
  const followUp = await sendExistingCampMessage(core.request, threadId,
    'Reply with CONTINUE_OK. Do not call tools.', 'Verify continued Camp conversation.')
  if (followUp.status !== 'accepted') {
    throw new Error(`Follow-up Camp message was not accepted: ${JSON.stringify(followUp)}`)
  }
  snapshot = await waitFor(async () => {
    const candidate = await core.request('camps.snapshot', { threadId })
    return candidate.agentRuns.length === 2
      && candidate.agentRuns.every((agentRun) => agentRun.status === 'succeeded')
      && candidate.messages.some((message) => message.authorType === 'agent' && message.body.includes('CONTINUE_OK'))
      ? candidate
      : null
  }, 'follow-up Camp AgentRun')
  if (snapshot.agentRuns[1].conversationId !== firstConversationId) {
    throw new Error('The same Camp member did not retain one logical Conversation')
  }

  await core.stop()
  core = startSmokeCore(dataDir)
  const restoredNavigation = await core.request('navigation.snapshot')
  const restoredCamp = restoredNavigation.projects
    .flatMap((project) => project.recentThreads)
    .find((candidate) => candidate.id === threadId)
  const restoredSnapshot = await core.request('camps.snapshot', { threadId })
  if (!restoredCamp || restoredSnapshot.messages.length !== snapshot.messages.length
      || restoredSnapshot.agentRuns[1]?.conversationId !== firstConversationId) {
    throw new Error('Core restart did not restore the same Camp and Conversation')
  }

  const deletion = await core.request('camps.delete', {
    commandId: crypto.randomUUID(),
    command: { threadId }
  })
  if (deletion.status !== 'accepted' || deletion.code !== 'camp.delete_accepted') {
    throw new Error(`Quiescent Camp deletion was not accepted: ${JSON.stringify(deletion)}`)
  }
  const afterDeletion = await core.request('navigation.snapshot')
  if (afterDeletion.quickChat.totalCount !== 0 || afterDeletion.projects.length !== 0) {
    throw new Error(`Deleting the last Camp left a Project navigation group: ${JSON.stringify(afterDeletion)}`)
  }

  await core.stop()
  core = startSmokeCore(dataDir)
  const afterDeletionRestart = await core.request('navigation.snapshot')
  if (afterDeletionRestart.quickChat.totalCount !== 0 || afterDeletionRestart.projects.length !== 0) {
    throw new Error(`Deleted Camp or Project group returned after restart: ${JSON.stringify(afterDeletionRestart)}`)
  }

  console.log(JSON.stringify({
    ok: true,
    runtime: codexInstallation.snapshot.reportedVersion,
    threadId,
    defaultLeadAgentId: snapshot.thread.defaultLeadAgentId,
    memberCount: snapshot.members.length,
    messageCount: snapshot.messages.length,
    agentRunCount: snapshot.agentRuns.length,
    conversationId: firstConversationId,
    restored: true,
    deleted: true,
    projectGroupRemoved: true,
    deletionSurvivedRestart: true
  }, null, 2))
  }
} finally {
  if (core) await core.stop()
  if (process.env.ROVAI_KEEP_SMOKE_FIXTURE === '1') {
    console.error(`Preserved smoke fixture: ${fixtureRoot}`)
  } else {
    await removeEphemeralRuntimeCampFilesRoot(dataDir)
    await rm(fixtureRoot, { recursive: true, force: true })
  }
}

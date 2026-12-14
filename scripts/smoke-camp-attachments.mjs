import { createConfiguredCampAndSend } from './lib/create-configured-camp.mjs'
import { mkdtemp, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { configureCodexRuntime } from './configure-codex-runtime.mjs'
import { startSmokeCore, waitFor } from './lib/qualification-core.mjs'
import { removeEphemeralRuntimeCampFilesRoot } from './lib/runtime-camp-files-root.mjs'

const fixtureRoot = await realpath(await mkdtemp(join(tmpdir(), 'rovai-camp-attachment-smoke-')))
const dataDir = join(fixtureRoot, 'data')
const sourcePath = join(fixtureRoot, 'public-attachment.txt')
const token = `PUBLIC_ATTACHMENT_TOKEN_${crypto.randomUUID().replaceAll('-', '').toUpperCase()}`
const firstAgents = ['agent_1', 'agent_2']
let core = null

try {
  await writeFile(sourcePath, [
    'Rovai-ai Camp Attachment Runtime acceptance fixture.',
    `TOKEN=${token}`,
    'The correct response is the exact value after TOKEN=.'
  ].join('\n'), { mode: 0o600 })

  core = startSmokeCore(dataDir)
  const health = await core.request('health.check')
  const installation = await configureCodexRuntime(
    core.request,
    health,
    firstAgents
  )
  const attachment = {
    id: crypto.randomUUID(), kind: 'file', sourcePath, displayName: 'Runtime 公共附件.txt',
    mediaType: 'text/plain', observedByteSize: (await stat(sourcePath)).size
  }
  const firstSent = await createConfiguredCampAndSend(core.request, {
    commandId: crypto.randomUUID(),
    name: 'Camp Attachment Runtime Smoke',
    defaultLeadAgentId: firstAgents[0],
    address: { mode: 'explicit', agentIds: firstAgents },
    sourceAttachments: [attachment],
    body: [
      '读取本条消息携带的本地附件引用，不要猜测内容。',
      '必须使用文件读取工具打开 Current Input 给出的附件路径。',
      '只回复附件中 TOKEN= 后面的完整值，不要添加其他文字。'
    ].join('\n'),
    purpose: 'Verify two addressed Camp members can read their resolved source attachment path.'
  })
  const { threadId, agentRunIds: firstRunIds } = firstSent.payload
  if (firstSent.status !== 'accepted' || firstRunIds?.length !== 2) {
    throw new Error(`Two-member attachment message was not accepted: ${JSON.stringify(firstSent)}`)
  }

  const snapshot = await waitFor(async () => {
    const candidate = await core.request('camps.snapshot', { threadId })
    const runs = candidate.agentRuns.filter((run) => firstRunIds.includes(run.id))
    failOnTerminalError(runs, candidate)
    return runs.length === 2 && runs.every((run) => run.status === 'succeeded')
      ? candidate
      : null
  }, 'two addressed members to read the public attachment', 300_000)
  assertRunRepliesContain(snapshot, firstRunIds, token, 'addressed members')

  const firstMessage = snapshot.messages.find((message) =>
    message.attachments?.some((item) => item.id === attachment.id)
  )
  const firstManifests = snapshot.contextManifests.filter((manifest) =>
    firstRunIds.includes(manifest.agentRunId)
  )
  if (firstMessage?.attachments?.length !== 1
      || firstMessage.attachments[0]?.previewKind !== 'none'
      || firstMessage.attachments[0]?.availability !== 'unknown'
      || JSON.stringify(firstMessage).includes(sourcePath)
      || firstManifests.length !== 2
      || firstManifests.some((manifest) =>
        manifest.delivery?.status !== 'accepted'
        || manifest.attachmentRefs.length !== 1
        || manifest.attachmentRefs[0].attachmentId !== attachment.id
        || manifest.attachmentRefs[0].path !== sourcePath
      )) {
    throw new Error('Attachment must hide the source path in public history and resolve it for both Runs')
  }
  const dataEntries = await readdir(dataDir)
  if (dataEntries.includes('camp-attachments')) {
    throw new Error(`New source attachment created a persistent camp-attachments directory: ${JSON.stringify(dataEntries)}`)
  }

  console.log(JSON.stringify({
    ok: true,
    runtime: installation.snapshot.reportedVersion,
    threadId,
    attachmentId: attachment.id,
    addressedMemberRunIds: firstRunIds,
    tokenVerifiedByRunCount: 2,
    runLocalResolutionVerified: true,
    persistentAttachmentDirectoryAbsent: true,
    contextFormatterVersion: firstManifests[0].formatterVersion
  }, null, 2))
} finally {
  if (core) await core.stop()
  await removeEphemeralRuntimeCampFilesRoot(dataDir)
  await rm(fixtureRoot, { recursive: true, force: true })
}

function assertRunRepliesContain(snapshot, runIds, expectedToken, label) {
  const replies = snapshot.messages.filter((message) =>
    message.sourceAgentRunId && runIds.includes(message.sourceAgentRunId)
  )
  if (replies.length !== runIds.length
      || replies.some((message) => !message.body.includes(expectedToken))) {
    throw new Error(`${label} did not return the attachment token: ${JSON.stringify({
      runIds,
      replies
    })}`)
  }
}

function failOnTerminalError(runs, snapshot) {
  if (runs.some((run) => run.status === 'failed' || run.status === 'cancelled')) {
    throw new Error(`Attachment Runtime Run failed: ${JSON.stringify({
      runs,
      recentMessages: snapshot.messages.slice(-8),
      recentTimeline: snapshot.timeline.slice(-12)
    })}`)
  }
}

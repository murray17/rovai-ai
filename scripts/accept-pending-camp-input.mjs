// Opt-in real Runtime acceptance. All data, files, Skills and MCP configuration are isolated.
// This owns the Desktop RPC/scheduler integration; deterministic state transitions live in Rust tests.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { configureProductRuntime } from './configure-product-runtime.mjs'
import { requestRunCancellation, sendExistingCampMessage, acceptedRun } from './lib/create-configured-camp.mjs'
import { assertUserDataIsIsolated, seedCompletedOnboardingForAcceptance } from './lib/dev-desktop.mjs'
import { startSmokeCore, waitFor } from './lib/qualification-core.mjs'

const { values } = parseArgs({ options: {
  core: { type: 'string' },
  'runtime-config': { type: 'string' }
} })
const repository = resolve(import.meta.dirname, '..')
const executable = resolve(values.core ?? join(repository, 'target/debug/rovai-core'))
const runtimeConfig = values['runtime-config']
  ? JSON.parse(await readFile(resolve(values['runtime-config']), 'utf8'))
  : { adapterKind: 'claude-code-cli' }
const fixtureRoot = await realpath(await mkdtemp(join(tmpdir(), 'rovai-pending-input-acceptance-')))
const dataDir = assertUserDataIsIsolated(join(fixtureRoot, 'user-data'))
const projectPath = join(fixtureRoot, 'project')
await mkdir(dataDir)
await mkdir(projectPath)
await writeFile(join(projectPath, 'README.md'), '# Pending Camp Input acceptance\nSynthetic queue tests only.\n')
seedCompletedOnboardingForAcceptance(dataDir)
/** @type {string[]} */
const checks = []
const report = { fixtureRoot, dataDir, projectPath, executable, runtimeKind: runtimeConfig.adapterKind, checks }
let core

try {
  core = startSmokeCore(dataDir, executable)
  await core.request('health.check')
  const agentId = 'agent_2'
  await configureProductRuntime(core.request, runtimeConfig.adapterKind, [agentId])
  if (runtimeConfig.model || runtimeConfig.permissions) {
    const profile = await core.request('members.get', { agentId })
    const configured = await core.request('members.runtime.set', {
      commandId: crypto.randomUUID(), command: {
        agentId, expectedVersion: profile.version, adapterKind: runtimeConfig.adapterKind,
        model: runtimeConfig.model ?? profile.runtimeConfiguration.model,
        permissions: runtimeConfig.permissions ?? profile.runtimeConfiguration.permissions
      }
    })
    assert.equal(configured.status, 'applied')
  }
  const created = await core.request('threads.create', {
    commandId: crypto.randomUUID(), name: '待发送队列验收', activationState: 'pending',
    workspace: { projectPath }, memberAgentIds: [agentId], defaultLeadAgentId: agentId, collaborationMode: 'peer'
  })
  assert.equal(created.status, 'applied')
  const threadId = created.payload.threadId
  report.threadId = threadId
  const snapshot = () => core.request('threads.snapshot', { threadId })
  const send = (body, sourceAttachments = []) =>
    sendExistingCampMessage(core.request, threadId, body, 'Verify one-on-one queued input', { sourceAttachments })

  const firstBody = '请用终端执行 sleep 30，等命令结束后回复完成。'
  const first = await send(firstBody)
  const { agentRunId: firstRunId } = acceptedRun(first)
  await waitFor(async () => (await snapshot()).agentRuns.some(run =>
    run.id === firstRunId && run.status === 'running'), 'first running AgentRun')

  const token = crypto.randomUUID()
  const sourcePath = join(fixtureRoot, 'queue-token.txt')
  await writeFile(sourcePath, token)
  const secondBody = '请只回复 QUEUE_OK，不要使用工具。'
  const thirdBody = '请用文件读取工具打开本条消息的附件，只回复文件中的完整校验值。'
  const returned = await send('取回后不应发布的消息')
  const second = await send(secondBody)
  const third = await send(thirdBody, [{
    id: crypto.randomUUID(), sourcePath, displayName: 'queue-token.txt',
    kind: 'file', mediaType: 'text/plain', observedByteSize: Buffer.byteLength(token)
  }])
  const queued = [returned, second, third]
  for (const input of queued) assert.equal(input.code, 'thread.pending_input_queued')
  const held = await snapshot()
  assert.deepEqual(held.pendingInputs.map(item => item.id), queued.map(input => input.payload.pendingInputId))
  assert.equal(held.pendingInputs[2].attachments[0].sourcePath, sourcePath)
  assert.equal(held.messages.filter(message => message.authorType === 'user').length, 1)
  const [head] = held.pendingInputs
  const removed = await core.request('singleChat.pendingInputs.edit', {
    commandId: crypto.randomUUID(),
    command: { threadId, pendingInputId: head.id, expectedRevision: head.revision, action: { type: 'return_to_composer' } }
  })
  assert.equal(removed.code, 'thread.pending_input_removed')
  check('忙碌时三条输入按顺序进入私人队列，第一条可取回')

  await requestRunCancellation(core.request, threadId, held.agentRuns.find(run => run.id === firstRunId))
  const completed = await waitFor(async () => {
    const value = await snapshot()
    const failure = value.agentRuns.find(run => run.status === 'failed')
    assert.ok(!failure, JSON.stringify(failure?.failure))
    return !value.pendingInputs?.length && value.agentRuns.filter(run => run.status === 'succeeded').length === 2
      ? value : null
  }, 'queued messages to finish after cancellation', 240_000)
  const inputs = completed.messages.filter(message => message.authorType === 'user')
  assert.deepEqual(inputs.map(message => message.body), [firstBody, secondBody, thirdBody])
  const runs = inputs.map(message => {
    const delivery = completed.messageDeliveries.find(item => item.messageId === message.id)
    return completed.agentRuns.find(run => run.id === delivery.targetAgentRunId)
  })
  assert.equal(completed.agentRuns.length, 3)
  assert.deepEqual(runs.map(run => run.status), ['cancelled', 'succeeded', 'succeeded'])
  assert.ok(Date.parse(runs[1].endedAt) <= Date.parse(runs[2].startedAt))
  report.fifo = runs.map(({ id, status }) => ({ id, status }))
  check('停止当前任务后，剩余两条消息各发布、执行一次，按顺序完成')

  assert.equal(inputs[2].attachments[0].displayName, 'queue-token.txt')
  assert.ok(!JSON.stringify(inputs[2]).includes(sourcePath))
  assert.ok(completed.messages.some(message => message.sourceAgentRunId === runs[2].id && message.body.includes(token)))
  check('公开消息隐藏本地路径，接收方读到了排队附件里的随机校验值')
  report.status = 'passed'
} catch (error) {
  report.status = 'failed'
  report.error = error.message
  process.exitCode = 1
} finally {
  await core?.stop()
  await writeFile(join(fixtureRoot, 'acceptance.json'), `${JSON.stringify(report, null, 2)}\n`)
  console.log(JSON.stringify(report, null, 2))
}

function check(message) {
  checks.push(message)
  console.log(`PASS ${message}`)
}

import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { mkdtemp, mkdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { configureProductRuntime } from './configure-product-runtime.mjs'
import { createConfiguredCampAndSend } from './lib/create-configured-camp.mjs'
import { startSmokeCore, waitFor } from './lib/qualification-core.mjs'
import { removeEphemeralRuntimeCampFilesRoot } from './lib/runtime-camp-files-root.mjs'

const root = resolve(import.meta.dirname, '..')
const fixtureRoot = await realpath(await mkdtemp(join(tmpdir(), 'rovai-recovery-smoke-')))
const projectRoot = join(fixtureRoot, 'project')
const dataDir = join(fixtureRoot, 'data')
const adapterKind = process.env.ROVAI_RECOVERY_ADAPTER ?? 'opencode-cli'
const coreBinary = resolve(process.env.ROVAI_RECOVERY_BIN ?? join(root, 'target/debug/rovai-core'))
const agentId = 'agent_1'
let firstCore = null
let recoveredCore = null
let restartedCore = null

try {
  await mkdir(projectRoot)
  await writeFile(join(projectRoot, 'README.md'), '# Recovery Smoke\n')
  await git(['init', '-b', 'main'], projectRoot)
  await git(['config', 'user.name', 'Rovai-ai Recovery Smoke'], projectRoot)
  await git(['config', 'user.email', 'recovery@rovai.local'], projectRoot)
  await git(['add', 'README.md'], projectRoot)
  await git(['commit', '-m', 'fixture'], projectRoot)

  firstCore = startSmokeCore(dataDir, coreBinary)
  await firstCore.request('health.check')
  const installation = await configureProductRuntime(firstCore.request, adapterKind, [agentId])
  await firstCore.request('preferences.tasks.set', { enabled: true })
  const workspace = await firstCore.request('workspaces.inspect', { path: projectRoot })
  const created = await createConfiguredCampAndSend(firstCore.request, {
    commandId: crypto.randomUUID(),
    workspace,
    defaultLeadAgentId: agentId,
    body: [
      '执行 Rovai-ai 硬崩溃恢复验收。',
      '必须使用你的 Shell/Bash 工具执行命令 `sleep 20`。',
      '命令结束后只回复 RECOVERY_OK，不要修改文件，也不要调用 rovai Built-in CLI。'
    ].join('\n'),
    purpose: 'Verify that accepted input is never replayed after a Core crash.',
  })
  if (created.status !== 'accepted') {
    throw new Error(`Camp intake was not accepted: ${JSON.stringify(created)}`)
  }
  const threadId = created.payload.threadId
  const agentRunId = created.payload.agentRunIds?.[0]
  if (!agentRunId) throw new Error(`Camp intake returned no AgentRun: ${JSON.stringify(created)}`)

  const acceptedManifest = await waitFor(async () => {
    const snapshot = await firstCore.request('camps.snapshot', { threadId })
    failOnApproval(snapshot)
    const run = snapshot.agentRuns.find((candidate) => candidate.id === agentRunId)
    const manifest = snapshot.contextManifests.find((candidate) =>
      candidate.agentRunId === agentRunId
    )
    if (run?.status === 'failed' || run?.status === 'cancelled') {
      throw new Error(`AgentRun terminated before crash injection: ${JSON.stringify({ run, snapshot })}`)
    }
    return run?.status === 'running'
      && manifest?.delivery?.status === 'accepted'
      ? manifest
      : null
  }, 'accepted Runtime input before crash injection', 120_000)

  // Give the Runtime time to enter the requested long-running command. Native
  // Runtime tools are not necessarily reflected as Rovai-ai Action rows, so the
  // durable condition here is accepted input plus a still-running AgentRun.
  await delay(1_500)
  const crashSnapshot = await firstCore.request('camps.snapshot', { threadId })
  const crashRun = crashSnapshot.agentRuns.find((candidate) => candidate.id === agentRunId)
  if (crashRun?.status !== 'running') {
    throw new Error(`AgentRun completed before crash injection: ${JSON.stringify(crashSnapshot)}`)
  }
  const taskCommandId = crypto.randomUUID()
  const taskRequest = {
    commandId: taskCommandId,
    threadId,
    title: 'Durable recovery checkpoint',
    assigneeAgentId: agentId,
    description: 'Must survive a hard Core restart exactly once without re-enqueueing the accepted input.'
  }
  const createdTask = await firstCore.request('tasks.create', taskRequest)
  const taskId = createdTask.payload?.taskId
  if (createdTask.status !== 'applied' || !taskId) {
    throw new Error(`Durable Task was not created before crash: ${JSON.stringify(createdTask)}`)
  }

  const originalEpoch = crashRun.executionEpoch
  const manifestId = acceptedManifest.id
  process.kill(firstCore.pid, 'SIGKILL')
  const crashed = await firstCore.stop()
  assert.equal(crashed.signal, 'SIGKILL')
  firstCore = null

  recoveredCore = startSmokeCore(dataDir, coreBinary)
  function assertRecovered(snapshot) {
    const [run] = snapshot.agentRuns
    assert.deepEqual(snapshot.agentRuns.map(item => item.id), [agentRunId])
    assert.equal(run.status, 'failed')
    assert.equal(run.executionEpoch, originalEpoch)
    assert.deepEqual(snapshot.turns.map(turn => turn.id), crashSnapshot.turns.map(turn => turn.id))
    assert.deepEqual(snapshot.tasks.map(task => task.taskId), [taskId])
    assert.deepEqual(snapshot.contextManifests.map(item => item.id), [manifestId])
    const [{ delivery }] = snapshot.contextManifests
    assert.equal(delivery.status, 'accepted')
    assert.equal(delivery.executionEpoch, originalEpoch)
    const receipt = snapshot.messageDeliveries.find(item => item.id === created.payload.deliveryIds[0])
    assert.equal(receipt.targetAgentRunId, agentRunId)
    assert.equal(receipt.status, 'failed')
    assert.equal(receipt.failureCode, 'accepted_input_outcome_unknown')
    assert.ok(!snapshot.actions.some(action => action.status === 'unknown'))
  }

  await recoveredCore.request('health.check')
  const replayedTask = await recoveredCore.request('tasks.create', taskRequest)
  assert.equal(replayedTask.commandId, taskCommandId)
  assert.equal(replayedTask.payload.taskId, taskId)
  const recovered = await recoveredCore.request('threads.snapshot', { threadId })
  assertRecovered(recovered)
  await recoveredCore.stop()
  recoveredCore = null

  restartedCore = startSmokeCore(dataDir, coreBinary)
  await restartedCore.request('health.check')
  const restarted = await restartedCore.request('threads.snapshot', { threadId })
  assertRecovered(restarted)
  assert.deepEqual(restarted.messages.map(item => item.id), recovered.messages.map(item => item.id))
  await restartedCore.stop()
  restartedCore = null

  process.stdout.write(`${JSON.stringify({
    ok: true,
    coreBinary,
    adapterKind,
    runtimeVersion: installation.snapshot.reportedVersion,
    threadId,
    agentRunId,
    originalExecutionEpoch: originalEpoch,
    recoveredExecutionEpoch: restarted.agentRuns[0].executionEpoch,
    acceptedInputOutcomeClosedUnknown: true,
    originalPromptResent: false,
    contextManifestPreserved: true,
    taskId,
    taskCommandReplayStable: true,
    duplicateAgentRuns: 0,
    duplicateTasks: 0,
    cleanSecondRestart: true
  }, null, 2)}\n`)
} finally {
  if (firstCore) await firstCore.stop()
  if (recoveredCore) await recoveredCore.stop()
  if (restartedCore) await restartedCore.stop()
  await removeEphemeralRuntimeCampFilesRoot(dataDir)
  await rm(fixtureRoot, { recursive: true, force: true })
}

function failOnApproval(snapshot) {
  const approval = snapshot.approvals.find((candidate) => candidate.status === 'pending')
  if (approval) throw new Error(`Recovery smoke unexpectedly requested approval: ${JSON.stringify(approval)}`)
}

async function git(args, cwd) {
  await new Promise((resolveGit, rejectGit) => {
    const child = spawn('git', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] })
    const stderr = []
    child.stderr.on('data', (chunk) => stderr.push(String(chunk)))
    child.once('error', rejectGit)
    child.once('close', (code) => code === 0
      ? resolveGit()
      : rejectGit(new Error(`git failed (${code}): ${stderr.join('')}`)))
  })
}

import assert from 'node:assert/strict'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createConfiguredCampAndSend } from './lib/create-configured-camp.mjs'
import { startQualificationCore } from './lib/qualification-core.mjs'

const repository = resolve(import.meta.dirname, '..')
const root = await realpath(await mkdtemp(join(tmpdir(), 'rovai-copilot-session-error-')))
const data = join(root, 'data')
const home = join(root, 'home')
const workspace = join(root, 'project')
const executable = join(root, 'copilot')
const peer = new URL('./fixtures/streaming-acp-runtime.mjs', import.meta.url)
const adapterKind = 'copilot-cli'
const agentId = 'agent_1'
const secret = 'copilot-integration-fixture-key'
let core
try {
  for (const directory of [data, home, workspace]) await mkdir(directory)
  await writeFile(executable, [
    '#!' + process.execPath,
    "process.argv.push('--fixture-session-error')",
    'import(' + JSON.stringify(peer.href) + ')'
  ].join('\n') + '\n', { mode: 0o700 })
  console.log('Automatic acceptance:', data, join(data, 'managed-skill-library'))
  core = startQualificationCore({
    coreExecutable: join(repository, 'target/debug/rovai-core'),
    dataDirectory: data,
    workingDirectory: workspace,
    runtimeCacheDirectory: join(root, 'cache'),
    mcpConfigPath: join(data, 'mcp.json'),
    environmentOverrides: { HOME: home }
  })
  const request = core.request.bind(core)
  await request('health.check')
  const startup = await request('runtime.startup.get', { runtimeKind: adapterKind })
  await request('runtime.startup.save', {
    runtimeKind: adapterKind,
    expectedRevision: startup.revision,
    configuration: { programPath: executable, environment: [] }
  })
  await request('runtime.discovery.rescan', { interactiveShell: false })
  assert.equal((await request('runtime.product.check', { runtimeKind: adapterKind })).ready, true)
  const installations = await request('runtime.installations.list')
  const installation = installations.find(item => item.adapterKind === adapterKind
    && item.installationClass === 'managed_default' && item.authScope === 'default')
  assert.ok(installation, 'Copilot fixture installation is missing')
  assert.equal(await realpath(installation.executablePath), executable)
  const member = await request('members.get', { agentId })
  const configured = await request('members.runtime.set', {
    commandId: crypto.randomUUID(),
    command: {
      agentId,
      expectedVersion: member.version,
      adapterKind,
      model: installation.memberRuntimeDefaults.model,
      permissions: installation.memberRuntimeDefaults.permissions,
      environment: { expectedRevision: 0, json: JSON.stringify({ COPILOT_TEST_API_KEY: secret }) }
    }
  })
  assert.equal(configured.status, 'applied', configured.code)
  const sent = await createConfiguredCampAndSend(request, {
    commandId: crypto.randomUUID(),
    name: 'Copilot error regression',
    workspace: { projectPath: workspace },
    memberAgentIds: [agentId],
    defaultLeadAgentId: agentId,
    body: 'Test error settlement',
    purpose: 'Check the final Run and its published messages'
  })
  assert.ok(['accepted', 'applied'].includes(sent.status), sent.code)
  const threadId = sent.payload.threadId
  const deadline = Date.now() + 30_000
  let snapshot
  let run
  do {
    snapshot = await request('threads.snapshot', { threadId })
    run = snapshot.agentRuns.find(item => ['failed', 'succeeded', 'cancelled'].includes(item.status))
    if (run) break
    await delay(100)
  } while (Date.now() < deadline)
  assert.equal(run?.status, 'failed')
  assert.equal(run.failure?.code, 'runtime_model_unavailable')
  assert.equal(run.failure.retryable, false)
  assert.equal(run.failure.detail, 'Execution failed: Model "fixture" is not available. Request: [redacted]')
  assert.equal(snapshot.messages.filter(message => message.authorType === 'agent').length, 0)
  const batch = await request('events.subscribe', { threadId, afterGlobalSequence: 0, limit: 2000 })
  const failed = batch.events.find(event => event.eventType === 'agent_run.failed' && event.entityId === run.id)
  assert.equal(failed?.payload.failure.code, 'runtime_model_unavailable')
  assert.equal(failed.payload.manualRetryAllowed, false)
  assert.ok(!JSON.stringify(failed).includes(secret))
  console.log('Passed: native error echo failed the accepted Run; the Thread contains no agent reply.')
} finally {
  await core?.stop()
  await rm(root, { recursive: true, force: true })
}

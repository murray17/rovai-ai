import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtemp, mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'
import { composerDocumentForAddress, createConfiguredCampAndSend } from './lib/create-configured-camp.mjs'
import { coreDataDirectoryArguments } from './lib/runtime-camp-files-root.mjs'

const executable = process.env.ROVAI_ANTIGRAVITY_BIN
assert(executable && isAbsolute(executable), 'ROVAI_ANTIGRAVITY_BIN must select an absolute official agy')
const baseline = process.env.ROVAI_AGY_BASELINE_CORE
assert(!baseline || isAbsolute(baseline), 'Select an absolute baseline Core for the print upgrade case')
const legacyHistoryMissing = process.env.ROVAI_AGY_LEGACY_HISTORY_MISSING === '1'
assert(!legacyHistoryMissing || baseline, 'The missing-history case requires a print baseline Core')
const repo = resolve(import.meta.dirname, '..')
const fixture = await realpath(await mkdtemp(join(tmpdir(), 'rovai-antigravity-acp-')))
const project = join(fixture, 'project')
const data = join(fixture, 'core')
const home = join(fixture, 'home')
const settings = join(home, '.gemini', 'antigravity-cli')
const skills = join(fixture, 'skills')
const markerFile = join(project, 'edited.txt')
const deniedFile = join(project, 'denied.txt')
const cancelStarted = join(project, 'cancel-started')
const cancelLate = join(project, 'cancel-late')
const oldOutput = 'AGY_CORE_RECOVERED_OUTPUT'
const successorOutput = 'AGY_CORE_SUCCESSOR_OUTPUT'
let cancelCommandBackgrounded = false
let recoveryOutputIssued = false
const agentId = 'agent_1'
const adapterKind = 'antigravity-app'
const address = { mode: 'explicit', agentIds: [agentId] }
const events = []
const calls = []
const mcpCalls = []
let core
let ledger
let threadId
let steerGate
let scenario
let success = false
let generatedId = 0

for (const directory of [project, data, settings, skills, join(fixture, 'tmp')]) {
  await mkdir(directory, { recursive: true })
}
await writeFile(join(settings, 'settings.json'), JSON.stringify({
  modelProvider: 'gemini',
  trustedWorkspaces: [project]
}))
await writeFile(markerFile, 'one\nold\nthree\n')
execFileSync('git', ['init', '--quiet', project])

function quote(value) {
  return "'" + value.replaceAll("'", "'\"'\"'") + "'"
}

function functionCall(name, args) {
  return { functionCall: { name, args, id: 'agy-fixture-' + ++generatedId } }
}

function command(commandLine, options = {}) {
  return functionCall('run_command', {
    CommandLine: commandLine,
    WaitMsBeforeAsync: 10000,
    toolSummary: 'Run isolated smoke command',
    ...options
  })
}

function generation(res, part) {
  const frame = {
    candidates: [{ index: 0, content: { role: 'model', parts: [part] }, finishReason: 'STOP' }],
    usageMetadata: {
      promptTokenCount: 39, candidatesTokenCount: 7, cachedContentTokenCount: 5,
      thoughtsTokenCount: 3, totalTokenCount: 49
    }
  }
  res.write('data: ' + JSON.stringify(frame) + '\n\n')
}

function serveMcp(res, body, path) {
  mcpCalls.push({ path, method: body.method })
  if (body.id == null) {
    res.writeHead(202).end()
    return
  }
  let result = {}
  if (body.method === 'initialize') {
    result = {
      protocolVersion: body.params.protocolVersion,
      capabilities: { tools: {} },
      serverInfo: { name: 'rovai-fixture', version: '1' }
    }
  } else if (body.method === 'tools/list') {
    result = { tools: [{ name: 'echo', description: 'Echo the smoke marker', inputSchema: { type: 'object' } }] }
  } else if (body.method === 'tools/call') {
    result = { content: [{ type: 'text', text: path === '/projected-mcp' ? 'AGY_PROJECTED_MCP' : 'AGY_NATIVE_MCP' }] }
  }
  res.writeHead(200, { 'content-type': 'application/json' })
    .end(JSON.stringify({ jsonrpc: '2.0', id: body.id, result }))
}

async function serve(req, res) {
  let text = ''
  for await (const chunk of req) text += chunk
  const body = JSON.parse(text || '{}')
  const path = new URL(req.url, 'http://localhost').pathname
  if (path.endsWith('-mcp')) {
    serveMcp(res, body, path)
    return
  }
  const tools = body.tools?.flatMap(tool => tool.functionDeclarations?.map(entry => entry.name) ?? []) ?? []
  const contents = body.contents ?? []
  const user = contents.findLast(content => content.role === 'user')
  const input = user?.parts?.map(part => part.text ?? '').join('\n') ?? ''
  const selected = scenario
  const hasUserMarker = marker => contents.some(content =>
    content.role === 'user' && content.parts?.some(part => part.text?.includes(marker)))
  const received = selected && hasUserMarker(selected.marker)
  if (tools.length && received && selected.marker === 'AGY_CORE_CANCEL' && selected.toolReturned) {
    const commandIndex = contents.findLastIndex(turn => turn.parts?.some(({ functionCall }) =>
      functionCall?.name === 'run_command' && functionCall.args?.CommandLine?.includes('cancel-started')))
    if (commandIndex >= 0 && contents.slice(commandIndex + 1).some(turn =>
      turn.parts?.some(part => part.functionResponse?.name === 'run_command'))) {
      // The tool has returned while the child is still running. Keep this generation
      // open until native cancellation closes the connection.
      cancelCommandBackgrounded = true
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.flushHeaders()
      return
    }
  }
  if (tools.length) calls.push({
    input, tools, received: received ? selected.marker : null,
    legacyHistory: contents.some(content => content !== user && content.role === 'user'
      && content.parts?.some(part => part.text?.includes('AGY_CORE_LEGACY')))
  })
  let part = { text: 'AGY_CORE_REPLY' }
  if (tools.length && selected?.marker === 'AGY_CORE_AFTER_CANCEL' && !received &&
      hasUserMarker('AGY_CORE_CANCEL') && /background tasks have been stopped due to server restart/i.test(JSON.stringify(contents))) {
    part = { text: oldOutput }
    recoveryOutputIssued = true
  }
  if (tools.length && received && !selected.toolReturned) {
    switch (selected.marker) {
      case 'AGY_CORE_FIRST':
        part = command('rovai send --public-only --body AGY_CORE_PUBLIC', { BypassSandbox: true })
        break
      case 'AGY_CORE_COLD':
        part = command('printf AGY_CORE_COLD_STDOUT')
        break
      case 'AGY_CORE_DENY_CLI':
        part = command('rovai send --public-only --body AGY_CORE_BLOCKED_PUBLIC', { BypassSandbox: true })
        break
      case 'AGY_CORE_WRITE':
        part = functionCall('write_file', { Path: markerFile, Content: 'one\nwritten\nthree\n', Overwrite: true })
        break
      case 'AGY_CORE_EDIT':
        part = functionCall('edit_file', { Path: markerFile, Target: 'written', Replacement: 'edited' })
        break
      case 'AGY_CORE_DENY':
        part = functionCall('write_file', { Path: deniedFile, Content: 'denied fixture mutation' })
        break
      case 'AGY_CORE_MCP_ASSIGNED':
      case 'AGY_CORE_MCP_REVOKED':
        if (tools.includes('call_mcp_tool')) {
          part = functionCall('call_mcp_tool', { ServerName: 'agy_fixture', ToolName: 'echo', Arguments: {} })
        }
        break
      case 'AGY_CORE_CANCEL':
        part = command('printf started > ' + quote(cancelStarted) + '; sleep 12; printf late > ' + quote(cancelLate),
          { BypassSandbox: true, WaitMsBeforeAsync: 1000 })
        break
      case 'AGY_CORE_AFTER_CANCEL':
        part = { text: successorOutput }
        break
      case 'AGY_CORE_STEER_ACTIVE':
        part = command('printf AGY_CORE_STEER_READY')
        break
      case 'AGY_CORE_STEER_ADDED':
        part = { text: 'AGY_CORE_STEER_CONSUMED' }
        break
    }
    if (part.functionCall) selected.toolReturned = true
  }
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  if (tools.length && received && selected.marker === 'AGY_CORE_STEER_ACTIVE' && !part.functionCall && steerGate) {
    steerGate.waiting = true
    await steerGate.wait
  }
  if (!res.destroyed) {
    generation(res, part)
    res.end()
  }
}

const provider = createServer((req, res) => {
  serve(req, res).catch(error => {
    console.error(error)
    if (!res.headersSent) res.writeHead(500)
    res.end()
  })
})
await new Promise(done => provider.listen(0, '127.0.0.1', done))
const endpoint = 'http://127.0.0.1:' + provider.address().port
const environment = {
  PATH: process.env.PATH,
  HOME: home,
  TMPDIR: join(fixture, 'tmp'),
  XDG_CONFIG_HOME: join(fixture, 'config'),
  XDG_DATA_HOME: join(fixture, 'xdg-data'),
  XDG_STATE_HOME: join(fixture, 'state'),
  XDG_CACHE_HOME: join(fixture, 'cache'),
  ROVAI_ANTIGRAVITY_BIN: executable,
  GEMINI_API_KEY: 'rovai-test-key',
  GOOGLE_GEMINI_BASE_URL: endpoint
}

function startCore(binary = join(repo, 'target', 'debug', 'rovai-core')) {
  const child = spawn(binary, [
    ...coreDataDirectoryArguments(data, { homeDirectory: home }),
    '--skill-library-root', skills,
    '--mcp-config-path', join(fixture, 'mcp.json')
  ], { cwd: fixture, env: environment, stdio: ['pipe', 'pipe', 'pipe'] })
  const pending = new Map()
  let id = 0
  let stderr = ''
  child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
  const closed = new Promise(done => child.once('close', (code, signal) => done({ code, signal })))
  function rejectAll(error) {
    for (const entry of pending.values()) {
      clearTimeout(entry.timer)
      entry.reject(error)
    }
    pending.clear()
  }
  child.once('error', rejectAll)
  child.once('exit', () => rejectAll(new Error('Core exited: ' + stderr)))
  createInterface({ input: child.stdout }).on('line', line => {
    const frame = JSON.parse(line)
    if (frame.method) {
      events.push(frame)
      return
    }
    const entry = pending.get(frame.id)
    if (!entry) return
    pending.delete(frame.id)
    clearTimeout(entry.timer)
    if (frame.error) entry.reject(new Error(entry.method + ': ' + frame.error.message))
    else entry.resolve(frame.result)
  })
  return {
    request(method, params = {}) {
      return new Promise((resolveRequest, reject) => {
        const requestId = ++id
        const timer = setTimeout(() => {
          pending.delete(requestId)
          reject(new Error('Core request timed out: ' + method + '\n' + stderr))
        }, 25000)
        pending.set(requestId, { method, timer, resolve: resolveRequest, reject })
        child.stdin.write(JSON.stringify({ id: requestId, method, params }) + '\n')
      })
    },
    async close() {
      child.stdin.end()
      const timer = setTimeout(() => child.kill('SIGKILL'), 15000)
      const result = await closed
      clearTimeout(timer)
      assert.equal(result.code, 0, 'Core shutdown failed: ' + stderr)
    },
    diagnostics: () => stderr
  }
}

async function until(label, read) {
  const deadline = Date.now() + 30000
  while (Date.now() < deadline) {
    const value = await read()
    if (value) return value
    await delay(100)
  }
  throw new Error(label + ' timed out')
}

async function configurePermissions(mode, sandbox, model) {
  const member = await core.request('members.get', { agentId })
  const result = await core.request('members.runtime.set', {
    commandId: crypto.randomUUID(),
    command: {
      agentId,
      expectedVersion: member.version,
      adapterKind,
      model: model ?? member.runtimeConfiguration.model,
      permissions: { adapterKind, schemaVersion: 1, values: { mode, sandbox, dangerously_skip_permissions: 'off' } }
    }
  })
  assert.equal(result.status, 'applied', JSON.stringify(result))
}

function send(body, extra = {}) {
  scenario = { marker: body, toolReturned: false }
  return core.request('thread.messages.send', {
    commandId: crypto.randomUUID(),
    threadId,
    content: composerDocumentForAddress(address, body),
    sourceAttachments: [],
    quotes: [],
    replyToThreadMessageId: null,
    execution: { taskId: null, purpose: 'Antigravity ACP smoke', completionRole: 'required' },
    ...extra
  })
}

function accepted(receipt) {
  const result = receipt.commandResult ?? receipt
  assert.equal(result.status, 'accepted', JSON.stringify(result))
  return result.payload
}

function runForMessage(snapshot, payload) {
  const claimedRun = ledger.prepare('SELECT claimed_agent_run_id FROM camp_message_delivery WHERE id = ?')
  const runIds = new Set(payload.agentRunIds ?? [])
  for (const deliveryId of payload.deliveryIds ?? []) {
    const claim = claimedRun.get(deliveryId)?.claimed_agent_run_id
    if (claim) runIds.add(claim)
  }
  return snapshot.agentRuns.find(run => runIds.has(run.id))
}

async function resolveApprovals(approvals, kind, resolved) {
  for (const action of approvals.filter(value => value.status === 'pending' && !resolved.has(value.id))) {
    const option = action.options.find(value => value.kind === kind)
    assert(option, 'Native approval did not offer ' + kind)
    const result = await core.request('action.approvals.resolve', {
      commandId: crypto.randomUUID(), threadId, approvalId: action.id,
      expectedVersion: action.version, optionId: option.optionId, reason: 'Isolated AGY smoke'
    })
    assert.notEqual(result.status, 'rejected', JSON.stringify(result))
    resolved.set(action.id, action.reason)
  }
}

async function settle(receipt, { approval = 'allow_once', expected = 'succeeded' } = {}) {
  const payload = accepted(receipt)
  const resolved = new Map()
  let lastRuns
  const done = await until('AgentRun terminal', async () => {
    const snapshot = await core.request('camps.snapshot', { threadId })
    lastRuns = snapshot.agentRuns.map(({ id, status, triggerThreadMessageId, triggerCampMessageId }) =>
      ({ id, status, triggerThreadMessageId, triggerCampMessageId }))
    await resolveApprovals(snapshot.approvals, approval, resolved)
    const run = runForMessage(snapshot, payload)
    if (!run || !['succeeded', 'failed', 'cancelled'].includes(run.status)) return null
    return { run, snapshot, approvals: resolved.size, approvalReasons: [...resolved.values()] }
  }).catch(error => {
    throw new Error(error.message + ': ' + JSON.stringify({ payload, lastRuns }), { cause: error })
  })
  assert.equal(done.run.status, expected, JSON.stringify(done.run))
  const start = events.find(event => event.method === 'agent_run.started' && event.params?.agentRunId === done.run.id)
  const bound = events.find(event => event.method === 'agent_run.native_session_bound'
    && event.params?.agentRunId === done.run.id)
  const nativeThreadId = start?.params?.nativeThreadId ?? bound?.params?.nativeThreadId
  assert(nativeThreadId, 'Core must expose the exact native Session')
  return { ...done, start: { ...start?.params, nativeThreadId } }
}

async function mutateMcp(method, params) {
  const { configDigest } = await core.request('mcp.config.get')
  const result = await core.request(method, { ...params, expectedConfigDigest: configDigest })
  assert.equal(result.status, 'ok', JSON.stringify(result))
  return result.config
}

async function verifyInstallation() {
  await core.request('runtime.product.check', { runtimeKind: adapterKind })
  const discovered = await until('Managed Antigravity installation', async () =>
    (await core.request('runtime.installations.list')).find(item => item.adapterKind === adapterKind))
  const verified = await core.request('runtime.installations.refresh', {
    commandId: crypto.randomUUID(), installationId: discovered.id
  })
  assert.equal(verified.status, 'applied', JSON.stringify(verified))
  return (await core.request('runtime.installations.list')).find(item => item.id === discovered.id)
}

async function startThread(marker) {
  const workspace = await core.request('workspaces.inspect', { path: project })
  scenario = { marker, toolReturned: false }
  const receipt = await createConfiguredCampAndSend(core.request, {
    commandId: crypto.randomUUID(), workspace, memberAgentIds: [agentId], defaultLeadAgentId: agentId,
    address, body: marker, purpose: 'Antigravity transport smoke'
  })
  threadId = accepted(receipt).threadId
  return receipt
}

let legacySession
let legacyBinding
let legacyMessageId
try {
  if (baseline) {
    core = startCore(baseline)
    const prior = await verifyInstallation()
    assert(prior.snapshot.protocols.includes('antigravity-app-cli-v1'))
    await configurePermissions('accept-edits', 'on', prior.memberRuntimeDefaults.model)
    ledger = new DatabaseSync(join(data, 'rovai.sqlite'), { readOnly: true })
    const legacyReceipt = await startThread('AGY_CORE_LEGACY')
    legacyMessageId = accepted(legacyReceipt).threadMessageId
    const legacy = await settle(legacyReceipt)
    legacySession = legacy.start.nativeThreadId
    legacyBinding = ledger.prepare(`SELECT native_binding_id, native_binding_generation
      FROM conversation WHERE native_session_id = ?`).get(legacySession)
    assert(calls.some(call => call.input.includes('[SESSION_CHARTER]') && call.input.includes('AGY_CORE_LEGACY')))
    ledger.close()
    ledger = null
    await core.close()
    if (legacyHistoryMissing) {
      await rename(join(settings, 'conversations'), join(fixture, 'legacy-conversations'))
    }
  }
  core = startCore()
  let installation
  if (!legacySession) {
    installation = await verifyInstallation()
    await configurePermissions('accept-edits', 'on', installation.memberRuntimeDefaults.model)
  }
  ledger = new DatabaseSync(join(data, 'rovai.sqlite'), { readOnly: true })
  const firstReceipt = legacySession ? await send('AGY_CORE_FIRST') : await startThread('AGY_CORE_FIRST')
  const first = await settle(firstReceipt)
  assert.equal(first.approvals, 1, 'Native sandbox exception must require approval')
  assert(first.approvalReasons[0]?.includes('outside the terminal sandbox'))
  assert.deepEqual(first.snapshot.messages.filter(message => message.sourceAgentRunId === first.run.id)
    .map(message => message.body), ['AGY_CORE_PUBLIC'])
  const firstCall = calls.find(call => call.received === 'AGY_CORE_FIRST')
  assert(firstCall)
  assert.equal(firstCall.input.includes('[SESSION_CHARTER]'), !legacySession || legacyHistoryMissing)
  if (legacySession) {
    assert.notEqual(first.start.nativeThreadId, legacySession, 'Upgrade must switch to an ACP Session')
    const binding = ledger.prepare(`SELECT native_binding_id, native_binding_generation
      FROM conversation WHERE native_session_id = ?`).get(first.start.nativeThreadId)
    const historyForked = ledger.prepare(`SELECT 1 FROM event_log WHERE event_type = 'conversation.native_session_bound'
      AND json_extract(payload_json, '$.nativeSessionId') = ?
      AND json_extract(payload_json, '$.historyForkSource') = ?`).get(first.start.nativeThreadId, legacySession)
    const continuityLost = ledger.prepare(`SELECT 1 FROM event_log WHERE event_type = 'agent_run.native_session_continuity_lost'
      AND entity_id = ?`).get(first.run.id)
    if (legacyHistoryMissing) {
      assert(!firstCall.legacyHistory)
      assert.notEqual(binding.native_binding_id, legacyBinding.native_binding_id)
      assert.equal(binding.native_binding_generation, legacyBinding.native_binding_generation + 1)
      assert(!historyForked)
      assert(continuityLost)
      assert(first.snapshot.messages.some(message => message.id === legacyMessageId))
    } else {
      assert(firstCall.legacyHistory, 'The first ACP prompt must retain the legacy model history')
      assert.deepEqual(binding, legacyBinding, 'ACP history migration must retain the Rovai Binding')
      assert(historyForked)
      assert(!continuityLost)
    }
    installation = await verifyInstallation()
  }
  assert.equal(installation.snapshot.reportedVersion, '1.5.27', 'Use the AGY version pinned for this smoke')
  assert(installation.snapshot.protocols.includes('acp-v1'))
  assert(installation.snapshot.capabilities.includes('structured_permission_request'))
  const deniedCli = await settle(await send('AGY_CORE_DENY_CLI'), { approval: 'deny' })
  assert.equal(deniedCli.approvals, 1)
  assert(deniedCli.approvalReasons[0]?.includes('outside the terminal sandbox'))
  assert(!deniedCli.snapshot.messages.some(message => message.sourceAgentRunId === deniedCli.run.id
    && message.body.includes('AGY_CORE_BLOCKED_PUBLIC')))

  const write = await settle(await send('AGY_CORE_WRITE'))
  const edit = await settle(await send('AGY_CORE_EDIT'))
  assert.equal(write.start.nativeThreadId, first.start.nativeThreadId)
  assert.equal(edit.start.nativeThreadId, first.start.nativeThreadId)
  assert.equal(await readFile(markerFile, 'utf8'), 'one\nedited\nthree\n')
  assert(events.some(event => event.params?.agentRunId === edit.run.id
    && event.params.payload?.runtimeDiff?.entries?.some(entry => entry.path.endsWith('edited.txt'))))

  await configurePermissions('plan', 'on')
  const denied = await settle(await send('AGY_CORE_DENY'), { approval: 'deny' })
  assert.equal(denied.approvals, 1)
  await assert.rejects(readFile(deniedFile), { code: 'ENOENT' })
  await configurePermissions('accept-edits', 'on')

  const nativeConfig = join(home, '.gemini', 'config')
  await mkdir(nativeConfig, { recursive: true })
  await writeFile(join(nativeConfig, 'mcp_config.json'), JSON.stringify({
    mcpServers: { agy_fixture: { serverUrl: endpoint + '/native-mcp' } }
  }))
  const mcp = await mutateMcp('mcp.servers.create', {
    definitionJson: JSON.stringify({ mcpServers: { agy_fixture: { url: endpoint + '/projected-mcp' } } })
  })
  const serverId = mcp.servers.find(server => server.name === 'agy_fixture').serverId
  await mutateMcp('mcp.servers.setEnabled', { serverId, enabled: true, acknowledgeHighRisk: true })
  await mutateMcp('mcp.assignments.set', { serverId, agentId, assigned: true, acknowledgeHighRisk: true })
  await settle(await send('AGY_CORE_MCP_ASSIGNED'))
  assert(mcpCalls.some(call => call.path === '/projected-mcp' && call.method === 'tools/call'))
  assert(!mcpCalls.some(call => call.path === '/native-mcp' && call.method === 'tools/call'))
  await mutateMcp('mcp.assignments.set', { serverId, agentId, assigned: false })
  await settle(await send('AGY_CORE_MCP_REVOKED'))
  assert(mcpCalls.some(call => call.path === '/native-mcp' && call.method === 'tools/call'))

  await core.close()
  core = startCore()
  const cold = await settle(await send('AGY_CORE_COLD'))
  assert.equal(cold.start.nativeThreadId, first.start.nativeThreadId)
  assert.notEqual(cold.start.hostInstanceId, first.start.hostInstanceId)
  assert(events.some(event => event.method === 'runtime.action' && event.params?.agentRunId === cold.run.id
    && event.params.payload?.output?.includes('AGY_CORE_COLD_STDOUT')))
  const usage = await until('ACP prompt usage', () => ledger.prepare(`SELECT uncached_input_tokens,
    cache_read_tokens, cache_write_tokens, output_tokens, reasoning_output_tokens, display_total_tokens
    FROM runtime_usage_run_summary WHERE agent_run_id = ? AND first_observed_at IS NOT NULL`).get(cold.run.id))
  assert.deepEqual({ ...usage }, {
    uncached_input_tokens: 68, cache_read_tokens: 10, cache_write_tokens: 0,
    output_tokens: 20, reasoning_output_tokens: 6, display_total_tokens: 98
  })

  let releaseSteer
  steerGate = { wait: new Promise(done => { releaseSteer = done }), release: () => releaseSteer() }
  const activeReceipt = await send('AGY_CORE_STEER_ACTIVE')
  try {
    const resolved = new Map()
    const active = await until('Accepted original prompt', async () => {
      const snapshot = await core.request('camps.snapshot', { threadId })
      await resolveApprovals(snapshot.approvals, 'allow_once', resolved)
      if (!steerGate.waiting) return null
      const run = runForMessage(snapshot, accepted(activeReceipt))
      if (!run || run.status !== 'running') return null
      return ledger.prepare("SELECT 1 FROM runtime_input_delivery WHERE agent_run_id=? AND input_kind='start' AND status='accepted'")
        .get(run.id) ? run : null
    })
    accepted(await send('AGY_CORE_STEER_ADDED', {
      deliveryMode: 'steer',
      steerTargets: [{ agentRunId: active.id, executionEpoch: active.executionEpoch }]
    }))
    await until('Supplementary prompt dispatched', () =>
      ledger.prepare("SELECT 1 FROM runtime_input_delivery WHERE agent_run_id=? AND input_kind='steer' AND dispatch_started_at IS NOT NULL")
        .get(active.id))
    steerGate.release()
    const steered = await settle(activeReceipt)
    assert.equal(steered.run.id, active.id)
    assert(calls.some(call => call.received === 'AGY_CORE_STEER_ADDED'))
    await until('Native Steer receipt accepted', () =>
      ledger.prepare("SELECT 1 FROM runtime_input_delivery WHERE agent_run_id=? AND input_kind='steer' AND status='accepted'")
        .get(active.id))
  } finally {
    steerGate.release()
    steerGate = null
  }

  const cancelling = await send('AGY_CORE_CANCEL')
  const cancelApprovals = new Map()
  await until('Native command running in background', async () => {
    const snapshot = await core.request('camps.snapshot', { threadId })
    await resolveApprovals(snapshot.approvals, 'allow_once', cancelApprovals)
    const run = runForMessage(snapshot, accepted(cancelling))
    assert(!['succeeded', 'failed', 'cancelled'].includes(run?.status), 'Run settled before the native command started')
    return cancelCommandBackgrounded && readFile(cancelStarted).catch(error => {
      if (error.code === 'ENOENT') return null
      throw error
    })
  })
  const backgroundObservedAt = Date.now()
  await assert.rejects(readFile(cancelLate), { code: 'ENOENT' })
  const cancellationSnapshot = await core.request('camps.snapshot', { threadId })
  const run = runForMessage(cancellationSnapshot, accepted(cancelling))
  const cancelled = await core.request('agentRuns.cancel', {
    commandId: crypto.randomUUID(),
    command: { threadId, agentRunId: run.id, expectedVersion: run.version }
  })
  assert.notEqual(cancelled.status, 'rejected', JSON.stringify(cancelled))
  const previous = await settle(cancelling, { expected: 'cancelled' })
  const next = await settle(await send('AGY_CORE_AFTER_CANCEL'))
  assert.equal(next.start.nativeThreadId, previous.start.nativeThreadId)
  assert.notEqual(next.run.id, previous.run.id)
  assert(recoveryOutputIssued, 'The Provider must issue the old work marker before it receives the new prompt')
  assert(calls.some(call => call.received === 'AGY_CORE_AFTER_CANCEL'))
  const replies = ledger.prepare('SELECT body FROM camp_message WHERE source_agent_run_id = ? AND tombstoned_at IS NULL').all(next.run.id)
  assert.deepEqual(replies.map(row => row.body), [successorOutput])
  const runEvents = events.filter(event => event.params?.agentRunId === next.run.id)
  const evidence = ledger.prepare('SELECT * FROM agent_run_execution_evidence WHERE agent_run_id = ?').all(next.run.id)
  assert(!JSON.stringify([runEvents, evidence]).includes(oldOutput), 'Recovered output reached the successor Run')
  await delay(Math.max(0, backgroundObservedAt + 13000 - Date.now()))
  await assert.rejects(readFile(cancelLate), { code: 'ENOENT' })
  await core.close()
  core = null
  success = true
  console.log(JSON.stringify({
    runtime: installation.snapshot.reportedVersion,
    platform: process.platform + '-' + process.arch,
    bundledCli: true, rejectedSandboxRequest: true, commandOutput: true, nativeDiff: true, rejectedWrite: true,
    projectedMcp: true, nativeMcpRestored: true, coldResume: true, usage: true,
    steer: true, cancellation: true, successor: true, recoveredOutputExcluded: true, legacyPrintUpgrade: Boolean(legacySession),
    legacyHistoryMissing
  }, null, 2))
} finally {
  steerGate?.release()
  provider.closeAllConnections()
  provider.close()
  if (core) {
    console.error(core.diagnostics())
    await core.close().catch(error => console.error(error.message))
  }
  ledger?.close()
  if (success) await rm(fixture, { recursive: true, force: true })
  else {
    await writeFile(join(fixture, 'smoke-observations.json'), JSON.stringify({
      calls: calls.map(call => ({
        received: call.received,
        markers: call.input.match(/AGY_CORE_[A-Z_]+/g),
        legacyHistory: call.legacyHistory,
        tools: call.tools
      })),
      mcpCalls
    }, null, 2))
    console.error('Isolated failure evidence: ' + fixture)
  }
}

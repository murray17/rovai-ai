import { mkdtemp, mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { isDeepStrictEqual } from 'node:util'
import { DatabaseSync } from 'node:sqlite'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { configureProductRuntime } from './configure-product-runtime.mjs'
import { backgroundDelayMs, startOpenCodeBackgroundProvider } from './lib/opencode-background-provider.mjs'
import {
  composerDocumentForAddress,
  createConfiguredCampAndSend
} from './lib/create-configured-camp.mjs'
import {
  coreDataDirectoryArguments,
  removeEphemeralRuntimeCampFilesRoot
} from './lib/runtime-camp-files-root.mjs'

const root = resolve(import.meta.dirname, '..')
const fixtureRoot = await realpath(process.env.ROVAI_ACP_SMOKE_FIXTURE_ROOT
  ?? await mkdtemp(join(tmpdir(), 'rovai-acp-runtime-smoke-')))
const projectRoot = join(fixtureRoot, 'project')
const dataDir = join(fixtureRoot, 'data')
const commandOutputOnly = process.env.ROVAI_ACP_COMMAND_OUTPUT_ONLY === '1'
const keepFixture = process.env.ROVAI_KEEP_ACP_RUNTIME_FIXTURE === '1'
const fullCommandOutputMatrix = process.env.ROVAI_ACP_FULL_COMMAND_MATRIX === '1'
const fileOperationMatrix = process.env.ROVAI_ACP_FILE_OPERATION_MATRIX === '1'
const useProductPermissionDefaults = process.env.ROVAI_ACP_USE_PRODUCT_PERMISSION_DEFAULTS === '1'
const plainTwoTurn = process.env.ROVAI_ACP_PLAIN_TWO_TURN === '1'
const metricsOneTurn = process.env.ROVAI_ACP_METRICS_ONE_TURN === '1'
const cancelRunningTool = process.env.ROVAI_ACP_CANCEL_RUNNING_TOOL === '1'
const cancelNativeChild = process.env.ROVAI_ACP_CANCEL_NATIVE_CHILD === '1'
const backgroundAcceptance = process.env.ROVAI_OPENCODE_BACKGROUND_ACCEPTANCE === '1'
const selectedAdapter = process.env.ROVAI_ACP_SMOKE_ADAPTER ?? (backgroundAcceptance ? 'opencode-cli' : undefined)
const grokCompactionAcceptance = process.env.ROVAI_GROK_COMPACTION_ACCEPTANCE === '1'
const zcodeCompactionAcceptance = process.env.ROVAI_ZCODE_COMPACTION_ACCEPTANCE === '1'
const compactionAcceptance = grokCompactionAcceptance || zcodeCompactionAcceptance
const compactionAdapter = zcodeCompactionAcceptance ? 'zcode-app' : 'grok-build'
const compactionSignal = zcodeCompactionAcceptance ? 'zcode.session.compaction.completed.v1' : 'grok.acp.auto_compact_completed.v1'
let core
let backgroundProvider
let shuttingDown = false

try {
  await mkdir(projectRoot)
  await writeFile(join(projectRoot, 'README.md'), '# ACP Runtime fixture\n')
  await run('git', ['init', '-b', 'main'], projectRoot)
  await run('git', ['config', 'user.name', 'Rovai-ai ACP Runtime Smoke'], projectRoot)
  await run('git', ['config', 'user.email', 'acp-runtime@rovai.local'], projectRoot)
  await run('git', ['add', 'README.md'], projectRoot)
  await run('git', ['commit', '-m', 'fixture'], projectRoot)

  if (backgroundAcceptance) {
    assert.equal(selectedAdapter, 'opencode-cli')
    assert.ok(!plainTwoTurn && !metricsOneTurn && !fileOperationMatrix && !cancelRunningTool,
      'OpenCode background acceptance requires the ordinary first Run and foreground command')
    backgroundProvider = await startOpenCodeBackgroundProvider(fixtureRoot, projectRoot)
  }
  core = spawn(join(root, 'target', 'debug', 'rovai-core'), [
    ...coreDataDirectoryArguments(dataDir, { homeDirectory: backgroundProvider?.environment.HOME }),
    '--skill-library-root', join(dataDir, 'managed-skill-library'),
    '--mcp-config-path', join(dataDir, 'mcp.json')
  ], {
    cwd: root,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: {
      ...(backgroundProvider?.environment ?? process.env),
      ...(zcodeCompactionAcceptance ? { ROVAI_INTERNAL_ZCODE_COMPACTION_ACCEPTANCE: '1' } : {}),
      ...(grokCompactionAcceptance
        ? { ROVAI_INTERNAL_GROK_COMPACTION_ACCEPTANCE: '1' }
        : {})
    }
  })
  core.stderr.pipe(process.stderr)
  const pending = new Map()
  const events = []
  let nextId = 1
  const rejectPending = (error) => {
    for (const request of pending.values()) {
      clearTimeout(request.timer)
      request.reject(error)
    }
    pending.clear()
  }
  core.once('error', rejectPending)
  core.once('close', (code, signal) => {
    if (!shuttingDown) rejectPending(new Error(`rovai-core exited early (code=${code}, signal=${signal})`))
  })
  const lines = createInterface({ input: core.stdout })
  lines.on('line', (line) => {
    const message = JSON.parse(line)
    if (message.method) {
      events.push(message)
      return
    }
    const request = pending.get(message.id)
    if (!request) return
    clearTimeout(request.timer)
    pending.delete(message.id)
    if (message.error) request.reject(new Error(`${request.method}: ${message.error.message}`))
    else request.resolve(message.result)
  })
  const request = (method, params = {}) => new Promise((resolveRequest, rejectRequest) => {
    const id = nextId++
    const timer = setTimeout(() => {
      pending.delete(id)
      rejectRequest(new Error(`Timed out waiting for ${method}`))
    }, 90_000)
    pending.set(id, { method, resolve: resolveRequest, reject: rejectRequest, timer })
    core.stdin.write(`${JSON.stringify({ id, method, params })}\n`)
  })

  await request('health.check')
  const workspace = await request('workspaces.inspect', { path: projectRoot })
  let camp = null
  // This smoke exercises both read-only completion and an approved file write.
  // Use the starter coding companion so the AgentRun receives a write workspace;
  // an Approval may authorize a concrete action, but it must never widen a
  // read-only AgentRun into a writer.
  const agentId = 'agent_2'

  // Qualification deliberately opts into prompt-capable permission values so
  // the allow/deny matrix remains observable. Product memberRuntimeDefaults
  // use each Adapter's verified native maximum, including Kimi `yolo`.
  const specifications = [
    {
      adapterKind: 'codex-cli',
      permissionValues: { sandbox_mode: 'danger-full-access', approval_policy: 'never' },
      token: 'ROVAI_CODEX_TWO_TURN_OK'
    },
    {
      adapterKind: 'kilo-cli',
      permissionValues: { permission: process.env.ROVAI_KILO_PERMISSION ?? 'ask' },
      token: 'ROVAI_KILO_ACP_OK'
    },
    {
      adapterKind: 'opencode-cli',
      permissionValues: { permission: process.env.ROVAI_OPENCODE_PERMISSION ?? 'ask' },
      token: 'ROVAI_OPENCODE_ACP_OK'
    },
    {
      adapterKind: 'copilot-cli',
      permissionValues: { allow_all: process.env.ROVAI_COPILOT_ALLOW_ALL ?? 'off' },
      token: 'ROVAI_COPILOT_ACP_OK'
    },
    {
      adapterKind: 'claude-code-cli',
      permissionValues: { permission_mode: 'bypassPermissions' },
      token: 'ROVAI_CLAUDE_TWO_TURN_OK'
    },
    {
      adapterKind: 'kiro-cli',
      permissionValues: { trust_all_tools: process.env.ROVAI_KIRO_TRUST_ALL_TOOLS ?? 'off' },
      token: 'ROVAI_KIRO_ACP_OK'
    },
    {
      adapterKind: 'qoder-cli',
      permissionValues: { permission_mode: process.env.ROVAI_QODER_PERMISSION_MODE ?? 'default' },
      token: 'ROVAI_QODER_ACP_OK'
    },
    {
      adapterKind: 'codebuddy-cli',
      permissionValues: { permission_mode: process.env.ROVAI_CODEBUDDY_PERMISSION_MODE ?? 'default' },
      token: 'ROVAI_CODEBUDDY_ACP_OK'
    },
    {
      adapterKind: 'qwen-code',
      permissionValues: { approval_mode: process.env.ROVAI_QWEN_APPROVAL_MODE ?? 'default' },
      token: 'ROVAI_QWEN_ACP_OK'
    },
    {
      adapterKind: 'trae-cn-cli',
      permissionValues: { permission_mode: process.env.ROVAI_TRAE_PERMISSION_MODE ?? 'default' },
      token: 'ROVAI_TRAE_ACP_OK'
    },
    {
      adapterKind: 'cursor-agent',
      permissionValues: { execution_mode: 'agent', approval_policy: 'force' },
      token: 'ROVAI_CURSOR_TWO_TURN_OK'
    },
    { adapterKind: 'minimax-code-cli', permissionValues: { permission_mode: process.env.ROVAI_MINIMAX_PERMISSION_MODE ?? 'default', mode: 'default' }, token: 'ROVAI_MINIMAX_ACP_OK' },
    {
      adapterKind: 'kimi-code-cli',
      permissionValues: { permission_mode: process.env.ROVAI_KIMI_PERMISSION_MODE ?? 'default' },
      token: 'ROVAI_KIMI_ACP_OK'
    },
    {
      adapterKind: 'zcode-app',
      permissionValues: { permission_mode: process.env.ROVAI_ZCODE_PERMISSION_MODE ?? 'yolo' },
      token: 'ROVAI_ZCODE_NATIVE_OK'
    },
    {
      adapterKind: 'grok-build',
      permissionValues: { permission_mode: process.env.ROVAI_GROK_PERMISSION_MODE ?? 'default' },
      token: 'ROVAI_GROK_ACP_OK'
    },
    {
      adapterKind: 'deepseek-harness',
      permissionValues: { sandbox_mode: 'danger-full-access', approval_policy: process.env.ROVAI_DSH_APPROVAL_POLICY ?? 'ask' },
      token: 'ROVAI_DSH_ACP_OK'
    },
    {
      adapterKind: 'antigravity-app',
      permissionValues: {
        mode: 'accept-edits',
        sandbox: 'off',
        dangerously_skip_permissions: 'on'
      },
      token: 'ROVAI_ANTIGRAVITY_TWO_TURN_OK'
    }
  ].filter((specification) => !selectedAdapter || specification.adapterKind === selectedAdapter)
  if (compactionAcceptance
      && (specifications.length !== 1
        || specifications[0].adapterKind !== compactionAdapter
        || !plainTwoTurn
        || !commandOutputOnly)) {
    throw new Error('Compaction acceptance requires the matching isolated plain two-turn command-output smoke')
  }
  const results = []
  for (const specification of specifications) {
    const installation = await configureProductRuntime(
      request,
      specification.adapterKind,
      [agentId]
    )
    const executionDeferred = (specification.adapterKind === 'opencode-cli' && !installation.snapshot)
      || (['trae-cn-cli', 'opencode-cli', 'minimax-code-cli'].includes(specification.adapterKind)
        && ['light_ready', 'installed_unverified'].includes(installation.snapshot?.probeStatus))
    if (!executionDeferred
        && (installation?.snapshot?.probeStatus !== 'ready' || !installation.snapshot.models.length)) {
      throw new Error(`Capability snapshot is not ready: ${JSON.stringify(installation)}`)
    }
    const permissionValues = useProductPermissionDefaults
      ? installation.memberRuntimeDefaults?.permissions?.values
      : specification.permissionValues
    if (!permissionValues || typeof permissionValues !== 'object' || Array.isArray(permissionValues)) {
      throw new Error(`ACP smoke has no Product permission defaults: ${JSON.stringify({
        adapterKind: specification.adapterKind,
        memberRuntimeDefaults: installation.memberRuntimeDefaults
      })}`)
    }

    let profile = await request('members.get', { agentId })
    const explicitModelId = specification.adapterKind === 'codebuddy-cli'
      ? process.env.ROVAI_CODEBUDDY_MODEL?.trim()
      : specification.adapterKind === 'deepseek-harness'
        ? process.env.ROVAI_DSH_MODEL?.trim()
      : specification.adapterKind === 'zcode-app'
        ? process.env.ROVAI_ZCODE_MODEL?.trim()
      : null
    const permissionsConfigured = await request('members.runtime.set', {
      commandId: crypto.randomUUID(),
      command: {
        agentId: profile.agentId,
        expectedVersion: profile.version,
        adapterKind: specification.adapterKind,
        model: explicitModelId
          ? { mode: 'explicit', modelId: explicitModelId, options: {} }
          : profile.runtimeConfiguration.model,
        permissions: {
          adapterKind: specification.adapterKind,
          schemaVersion: installation.snapshot?.permissionSchemaVersion ?? installation.memberRuntimeDefaults.permissions.schemaVersion,
          values: permissionValues
        }
      }
    })
    if (permissionsConfigured.status !== 'applied') {
      throw new Error(`ACP smoke permissions were rejected: ${JSON.stringify({
        adapterKind: specification.adapterKind,
        permissionsConfigured
      })}`)
    }
    profile = await request('members.get', { agentId })
    if (explicitModelId
        && profile.runtimeConfiguration?.model?.modelId !== explicitModelId) {
      throw new Error(`ACP smoke model override drifted: ${JSON.stringify({
        adapterKind: specification.adapterKind,
        expected: explicitModelId,
        actual: profile.runtimeConfiguration?.model
      })}`)
    }
    if (!isDeepStrictEqual(
      profile.runtimeConfiguration?.permissions?.values,
      permissionValues
    )) {
      throw new Error(`ACP smoke permissions drifted: ${JSON.stringify({
        adapterKind: specification.adapterKind,
        expected: permissionValues,
        actual: profile.runtimeConfiguration?.permissions
      })}`)
    }
    const body = `Do not call tools or inspect files. Reply with exactly ${specification.token} and nothing else.`
    const purpose = `Verify the ${specification.adapterKind} ACP execution path without tools`
    const sent = camp
      ? await sendExistingCampMessage(request, camp.id, body, {
          taskId: null,
          purpose,
          completionRole: 'required'
        })
      : await createConfiguredCampAndSend(request, {
          commandId: crypto.randomUUID(),
          workspace,
          body,
          address: { mode: 'explicit', agentIds: [profile.agentId] },
          purpose
        })
    const commandResult = sent.commandResult ?? sent
    const threadId = camp?.id ?? commandResult.payload?.threadId
    if (commandResult.status !== 'accepted' || !threadId || !commandResult.payload?.threadMessageId) {
      throw new Error(`AgentRun intake failed: ${JSON.stringify(sent)}`)
    }
    if (!camp) {
      camp = { id: threadId, defaultLeadAgentId: profile.agentId }
    }
    const agentRunId = await waitForMessageRun(request, camp.id, commandResult.payload.threadMessageId)
    const deadline = Date.now() + 180_000
    let snapshot
    let agentRun
    while (Date.now() < deadline) {
      snapshot = await request('camps.snapshot', { threadId: camp.id })
      agentRun = snapshot.agentRuns.find((value) => value.id === agentRunId)
      if (agentRun?.status === 'succeeded') break
      if (agentRun?.status === 'failed' || agentRun?.status === 'cancelled') {
        throw new Error(`${specification.adapterKind} AgentRun entered ${agentRun.status}: ${JSON.stringify(agentRun)}`)
      }
      await new Promise((resolveWait) => setTimeout(resolveWait, 250))
    }
    const output = snapshot?.messages.find((message) => message.sourceAgentRunId === agentRunId)
    const start = events.find((event) => event.method === 'agent_run.started' && event.params?.agentRunId === agentRunId)
    if (agentRun?.status !== 'succeeded' || !output?.body.includes(specification.token)) {
      throw new Error(`${specification.adapterKind} output failed: ${JSON.stringify({ agentRun, output })}`)
    }
    const nativeSessionBound = events.find((event) =>
      event.method === 'agent_run.native_session_bound'
        && event.params?.agentRunId === agentRunId
    )
    const nativeThreadId = start?.params?.nativeThreadId
      ?? nativeSessionBound?.params?.nativeThreadId
      ?? null
    if (start?.params?.adapterKind !== specification.adapterKind || !nativeThreadId) {
      throw new Error(`${specification.adapterKind} did not expose its Native Session: ${JSON.stringify(start)}`)
    }
    let verifiedInstallation = installation
    let models = installation.snapshot?.models
    if (executionDeferred && specification.adapterKind === 'opencode-cli') {
      // Executing a prompt does not populate OpenCode's on-demand model catalog.
      const catalog = await request('runtime.modelCatalog.open', { runtimeKind: specification.adapterKind, waitForRefresh: true })
      assert.equal(catalog.cache.status, 'fresh')
      assert.ok(catalog.models.length > 0)
      models = catalog.models
    } else if (executionDeferred) {
      for (let attempt = 0; attempt < 80; attempt += 1) {
        verifiedInstallation = (await request('runtime.installations.list')).find((candidate) =>
          candidate.id === installation.id
        )
        if (verifiedInstallation?.snapshot?.probeStatus === 'ready'
            && verifiedInstallation.snapshot.models.length) break
        await new Promise((resolveWait) => setTimeout(resolveWait, 250))
      }
      if (verifiedInstallation?.snapshot?.probeStatus !== 'ready'
          || !verifiedInstallation.snapshot.models.length) {
        throw new Error(`${specification.adapterKind} execution did not persist a Ready snapshot: ${JSON.stringify(verifiedInstallation)}`)
      }
      models = verifiedInstallation.snapshot.models
    }
    const executionMetrics = await request('monitoring.execution', {
      campId: camp.id,
      agentRunIds: [agentRunId]
    })
    if (executionMetrics.schemaVersion !== 1) {
      throw new Error(`${specification.adapterKind} returned an unknown execution metrics schema`)
    }
    results.push({
      adapterKind: specification.adapterKind,
      version: verifiedInstallation.snapshot?.reportedVersion ?? start.params.runtimeVersion,
      modelCount: models.length,
      model: start.params.modelId,
      hostInstanceId: start.params.hostInstanceId,
      nativeSessionId: nativeThreadId,
      output: output.body,
      visibleTextDeltaCount: events.filter((event) => event.method === 'agent.text.delta'
        && event.params?.agentRunId === agentRunId).length,
      executionMetrics: {
        run: executionMetrics.runs.find((entry) => entry.agentRunId === agentRunId) ?? null,
        session: executionMetrics.sessions.find((entry) => entry.conversationId === agentRun.conversationId) ?? null
      }
    })

    if (backgroundProvider) {
      assert.match(start.params.runtimeVersion, /^(?:opencode )?v?2\./)
      assert.equal(backgroundProvider.firstPromptRuleCount, 1, 'The first model request must contain the complete R1 rule once')
    }
    if (metricsOneTurn) continue

    if (fileOperationMatrix) {
      results.at(-1).fileOperations = await runFileOperationMatrix({
        request,
        events,
        threadId: camp.id,
        adapterKind: specification.adapterKind,
        projectRoot
      })
      continue
    }

    if (specifications.some(({ adapterKind }) => adapterKind === specification.adapterKind)) {
      const commandMarker = `ROVAI_${specification.adapterKind.replaceAll('-', '_').toUpperCase()}_PRINTF_OK`
      const secondTurnToken = `ROVAI_${specification.adapterKind.replaceAll('-', '_').toUpperCase()}_SECOND_TURN_OK`
      const commandRequest = await sendExistingCampMessage(
        request,
        camp.id,
        plainTwoTurn
          ? `Do not call tools or inspect files. Reply with exactly ${secondTurnToken} and nothing else.`
          : `Use the ${process.platform === 'win32' ? 'pwsh' : 'Bash or terminal'} tool exactly once to run this cross-platform command without changing files: echo ${commandMarker}. Do not call any other tool. Then immediately reply exactly ACP_COMMAND_OUTPUT_OK.`,
        {
          taskId: null,
          purpose: 'Verify fixed command output enters Runtime Evidence',
          completionRole: 'required'
        }
      )
      const commandResult = commandRequest.commandResult ?? commandRequest
      if (commandResult.status !== 'accepted' || !commandResult.payload?.threadMessageId) {
        throw new Error(`ACP command-output AgentRun was not accepted: ${JSON.stringify(commandRequest)}`)
      }
      const commandRunId = await waitForMessageRun(request, camp.id, commandResult.payload.threadMessageId)
      const commandApprovals = new Set()
      const commandDeadline = Date.now() + 180_000
      let commandSnapshot
      let commandRun
      while (Date.now() < commandDeadline) {
        commandSnapshot = await request('camps.snapshot', { threadId: camp.id })
        for (const approval of commandSnapshot.approvals.filter((candidate) =>
          candidate.status === 'pending'
            && !commandApprovals.has(candidate.id)
            && commandSnapshot.actions.some((action) => action.id === candidate.actionId && action.agentRunId === commandRunId)
        )) {
          const option = approval.options.find((candidate) => candidate.kind === 'allow_once')
            ?? approval.options.find((candidate) => candidate.kind === 'allow_session')
          if (!option) throw new Error(`ACP command-output request has no exact allow option: ${JSON.stringify(approval)}`)
          const resolution = await request('action.approvals.resolve', {
            commandId: crypto.randomUUID(),
            threadId: camp.id,
            approvalId: approval.id,
            expectedVersion: approval.version,
            optionId: option.optionId,
            reason: 'ACP fixed command output smoke test'
          })
          if (resolution.status === 'rejected') throw new Error(`ACP command-output approval was rejected: ${JSON.stringify(resolution)}`)
          commandApprovals.add(approval.id)
        }
        commandRun = commandSnapshot.agentRuns.find((value) => value.id === commandRunId)
        if (commandRun?.status === 'succeeded') break
        if (commandRun?.status === 'failed' || commandRun?.status === 'cancelled') {
          throw new Error(`${specification.adapterKind} command-output AgentRun entered ${commandRun.status}: ${JSON.stringify({
            commandRun,
            actions: commandSnapshot.actions.filter((action) => action.agentRunId === commandRunId),
            events: events.filter((event) => event.params?.agentRunId === commandRunId).slice(-30)
          })}`)
        }
        await new Promise((resolveWait) => setTimeout(resolveWait, 250))
      }
      const commandRuntimeActions = events.filter((event) =>
        event.method === 'runtime.action' && event.params?.agentRunId === commandRunId
      )
      const commandOutputEvent = commandRuntimeActions.find((event) => {
        const output = String(event.params?.payload?.output ?? '')
        const presentation = String(event.params?.canonical?.presentationHint ?? '')
        const markerObserved = output.includes(commandMarker) || presentation.includes(commandMarker)
        const canonical = event.params?.canonical
        return markerObserved && (canonical
          ? canonical.phase === 'terminal' && canonical.outcome === 'succeeded'
          : !/exit code [1-9]\d*/i.test(output))
      })
      const commandStart = events.find((event) =>
        event.method === 'agent_run.started' && event.params?.agentRunId === commandRunId
      )
      const commandOutputMessage = commandSnapshot?.messages.find((message) =>
        message.sourceAgentRunId === commandRunId
      )
      const secondTurnObserved = plainTwoTurn
        ? commandOutputMessage?.body.includes(secondTurnToken)
        : Boolean(commandOutputEvent)
      if (commandRun?.status !== 'succeeded'
          || !secondTurnObserved
          || commandStart?.params?.nativeThreadId !== results.at(-1).nativeSessionId) {
        throw new Error(`${specification.adapterKind} fixed printf output was not projected: ${JSON.stringify({
          commandRun,
          commandStart,
          commandOutputMessage,
          marker: commandMarker,
          runtimeActions: commandRuntimeActions
        })}`)
      }
      if (specification.adapterKind === 'kimi-code-cli'
          && permissionValues.permission_mode === 'yolo'
          && commandApprovals.size !== 0) {
        throw new Error(`Kimi yolo command unexpectedly required interactive Approval: ${JSON.stringify({
          approvalCount: commandApprovals.size,
          permissionValues
        })}`)
      }
      results.at(-1).commandOutput = {
        marker: plainTwoTurn ? secondTurnToken : commandMarker,
        output: plainTwoTurn
          ? commandOutputMessage.body
          : commandOutputEvent.params.payload.output
            ?? commandOutputEvent.params.canonical?.presentationHint,
        outcome: plainTwoTurn ? 'succeeded' : commandOutputEvent.params.canonical?.outcome ?? 'observed',
        rawOutputDigest: plainTwoTurn ? null : commandOutputEvent.params.payload.rawOutputDigest ?? null,
        approvalCount: commandApprovals.size,
        nativeSessionContinued: commandStart.params.nativeThreadId === results.at(-1).nativeSessionId,
        warmHostReused: commandStart.params.hostInstanceId === results.at(-1).hostInstanceId,
        hostInstanceId: commandStart.params.hostInstanceId
      }
      const continuedMetrics = await request('monitoring.execution', {
        campId: camp.id,
        agentRunIds: [commandRunId]
      })
      results.at(-1).commandOutput.executionMetrics = {
        run: continuedMetrics.runs.find((entry) => entry.agentRunId === commandRunId) ?? null,
        session: continuedMetrics.sessions.find((entry) => entry.conversationId === commandRun.conversationId) ?? null
      }
      if (backgroundProvider) {
        const result = results.at(-1)
        assert.ok(result.commandOutput.warmHostReused, 'The plain Run must leave a warm Host')
        result.backgroundShell = await verifyOpenCodeBackgroundReap(request, events, camp.id, result)
        continue
      }
      if (plainTwoTurn) {
        verifyBootstrapEvidenceReused(dataDir, agentRunId, commandRunId)
        results.at(-1).bootstrapEvidenceReused = true
      }
      if (compactionAcceptance) {
        const runId = commandRunId.replaceAll("'", "''")
        const evidenceOutput = await runCapture('sqlite3', [
          '-batch',
          '-noheader',
          '-separator',
          '|',
          join(dataDir, 'rovai.sqlite'),
          `
            SELECT 'delivery', status,
                   CAST(bootstrap_redelivery_present AS TEXT),
                   COALESCE(CAST(bootstrap_redelivery_revision AS TEXT), '')
            FROM runtime_input_delivery
            WHERE agent_run_id = '${runId}'
            UNION ALL
            SELECT 'requirement', CAST(requested_revision AS TEXT),
                   CAST(acknowledged_revision AS TEXT), adapter_kind
            FROM bootstrap_redelivery_requirement
            WHERE (native_binding_id, native_binding_generation) = (
                SELECT native_binding_id, native_binding_generation
                FROM runtime_input_delivery
                WHERE agent_run_id = '${runId}'
                LIMIT 1
            )
            UNION ALL
            SELECT 'observation', observation.source_signal,
                   observation.admission_point, observation.source_observation_id
            FROM native_session_compaction_observation AS observation
            JOIN native_session_compaction_observer_lease AS lease
              ON lease.id = observation.observer_lease_id
            WHERE lease.adapter_kind = '${compactionAdapter}'
              AND (observation.native_binding_id, observation.native_binding_generation) = (
                  SELECT native_binding_id, native_binding_generation
                  FROM runtime_input_delivery
                  WHERE agent_run_id = '${runId}'
                  LIMIT 1
              )
            ORDER BY 1;
          `
        ], root)
        const evidence = new Map(evidenceOutput.trim().split('\n').filter(Boolean).map((line) => {
          const [kind, ...values] = line.split('|')
          return [kind, values]
        }))
        const deliveryEvidence = evidence.get('delivery')
        const requirementEvidence = evidence.get('requirement')
        const observationEvidence = evidence.get('observation')
        if (JSON.stringify(deliveryEvidence) !== JSON.stringify(['accepted', '1', '1'])
            || JSON.stringify(requirementEvidence) !== JSON.stringify(['1', '1', compactionAdapter])
            || observationEvidence?.[0] !== compactionSignal
            || observationEvidence?.[1] !== 'completed'
            || !observationEvidence?.[2]?.startsWith(`${compactionSignal}:runtime:`)) {
          throw new Error(`Native compaction redelivery evidence did not converge: ${JSON.stringify({
            deliveryEvidence,
            requirementEvidence,
            observationEvidence,
            evidenceOutput
          })}`)
        }
        results.at(-1).compactionAcceptance = {
          sourceSignal: observationEvidence[0],
          admissionPoint: observationEvidence[1],
          occurrenceIdentity: observationEvidence[2],
          requestedRevision: Number(requirementEvidence[0]),
          acknowledgedRevision: Number(requirementEvidence[1]),
          redeliveryInputStatus: deliveryEvidence[0],
          redeliveryRevision: Number(deliveryEvidence[2])
        }
      }
      if (fullCommandOutputMatrix) {
        results.at(-1).commandOutputMatrix = await runCommandOutputMatrix({
          request,
          events,
          threadId: camp.id,
          adapterKind: specification.adapterKind
        })
      }
      if (commandOutputOnly) continue

      const writeToken = 'ROVAI_ACP_APPROVED_WRITE'
      const adapterFileStem = ({
        'opencode-cli': 'OPENCODE',
        'copilot-cli': 'COPILOT',
        'kiro-cli': 'KIRO',
        'qoder-cli': 'QODER',
        'codebuddy-cli': 'CODEBUDDY',
        'qwen-code': 'QWEN',
        'trae-cn-cli': 'TRAE',
        'kimi-code-cli': 'KIMI',
        'grok-build': 'GROK',
        'zcode-app': 'ZCODE'
      })[specification.adapterKind]
      const writePath = join(projectRoot, `ACP_APPROVED_${adapterFileStem}.txt`)
      if (specification.adapterKind === 'codebuddy-cli') {
        // CodeBuddy's DeepSeek provider expresses Edit as an update-only patch.
        // Seed an empty target so this case still verifies one mediated write;
        // the denial case below continues to use a missing path.
        await writeFile(writePath, '')
      }
      const writeBody = specification.adapterKind === 'kimi-code-cli'
        ? `Use the Bash tool exactly once to run this command and do not use any other tool: printf '%s\\n' '${writeToken}' > '${writePath}'. Then immediately reply exactly ACP_WRITE_OK.`
        : specification.adapterKind === 'zcode-app'
          ? `Use the native Write tool exactly once to create ${writePath} with exactly ${writeToken}, without a trailing newline. Do not call any other tool. Then immediately reply exactly ACP_WRITE_OK.`
        : specification.adapterKind === 'codebuddy-cli'
          ? `Use the terminal tool exactly once to run this command: powershell.exe -NoProfile -Command "Set-Content -LiteralPath '${writePath}' -Value '${writeToken}'". Do not call any other tool before or after it. Then immediately reply exactly ACP_WRITE_OK.`
          : specification.adapterKind === 'qwen-code'
            ? `Use the terminal tool exactly once to run this Windows shell built-in command: echo ${writeToken}> "${writePath}". Do not call any other tool before or after it. Then immediately reply exactly ACP_WRITE_OK.`
            : `Use the file editing tool exactly once to create ${writePath} with content equal to the decoded JSON string ${JSON.stringify(`${writeToken}\n`)}. Do not call shell, list, read, or any verification tool before or after the edit. Then immediately reply exactly ACP_WRITE_OK.`
      const writeRequest = await sendExistingCampMessage(
        request,
        camp.id,
        writeBody,
        {
          taskId: null,
          purpose: 'Verify Runtime-owned ACP file writes and native permission mediation',
          completionRole: 'required'
        }
      )
      const writeRunId = writeRequest.commandResult?.payload?.agentRunIds?.[0]
        ?? await waitForMessageRun(request, camp.id, writeRequest.commandResult?.payload?.threadMessageId)
      if (!writeRunId) throw new Error(`ACP write AgentRun was not accepted: ${JSON.stringify(writeRequest)}`)
      const resolvedApprovals = new Set()
      const writeDeadline = Date.now() + 180_000
      let writeSnapshot
      let writeRun
      while (Date.now() < writeDeadline) {
        writeSnapshot = await request('camps.snapshot', { threadId: camp.id })
        for (const approval of writeSnapshot.approvals.filter((candidate) =>
          candidate.status === 'pending'
            && !resolvedApprovals.has(candidate.id)
            && writeSnapshot.actions.some((action) => action.id === candidate.actionId && action.agentRunId === writeRunId)
        )) {
          const option = approval.options.find((candidate) => candidate.kind === 'allow_once')
            ?? approval.options.find((candidate) => candidate.kind === 'allow_session')
          if (!option) throw new Error(`ACP request has no exact allow option: ${JSON.stringify(approval)}`)
          const resolution = await request('action.approvals.resolve', {
            commandId: crypto.randomUUID(),
            threadId: camp.id,
            approvalId: approval.id,
            expectedVersion: approval.version,
            optionId: option.optionId,
            reason: 'ACP native permission response smoke test'
          })
          if (resolution.status === 'rejected') throw new Error(`ACP approval was rejected: ${JSON.stringify(resolution)}`)
          resolvedApprovals.add(approval.id)
        }
        writeRun = writeSnapshot.agentRuns.find((value) => value.id === writeRunId)
        const actions = writeSnapshot.actions.filter((action) => action.agentRunId === writeRunId)
        if (actions.some((action) => ['not_executed', 'unknown'].includes(action.status))) {
          throw new Error(`ACP write Action failed: ${JSON.stringify(actions)}`)
        }
        if (writeRun?.status === 'succeeded') break
        if (writeRun?.status === 'failed' || writeRun?.status === 'cancelled') {
          throw new Error(`ACP write AgentRun entered ${writeRun.status}: ${JSON.stringify({
            writeRun,
            actions,
            approvals: writeSnapshot.approvals.filter((approval) => actions.some((action) => action.id === approval.actionId)),
            events: events.filter((event) => event.params?.agentRunId === writeRunId).slice(-20)
          })}`)
        }
        await new Promise((resolveWait) => setTimeout(resolveWait, 250))
      }
      const writeActions = writeSnapshot?.actions.filter((action) => action.agentRunId === writeRunId) ?? []
      const writeStart = events.find((event) =>
        event.method === 'agent_run.started' && event.params?.agentRunId === writeRunId
      )
      const immediatelyPreviousHostInstanceId = commandStart?.params?.hostInstanceId
        ?? results.at(-1).hostInstanceId
      const written = await readFile(writePath, 'utf8').catch((error) => {
        if (error?.code === 'ENOENT') return null
        throw error
      })
      const expectedWriteText = specification.adapterKind === 'zcode-app' ? writeToken : `${writeToken}\n`
      const writtenMatches = written === expectedWriteText
        || (specification.adapterKind === 'grok-build' && written === writeToken)
        || (process.platform === 'win32' && written === `${writeToken}\r\n`)
      const requiresNativeSessionContinuation = true
      if (writeRun?.status !== 'succeeded'
          || !writtenMatches
          || !writeActions.some((action) => action.status === 'succeeded')
          || (requiresNativeSessionContinuation
            && writeStart?.params?.nativeThreadId !== results.at(-1).nativeSessionId)
          || (['trae-cn-cli', 'kimi-code-cli'].includes(specification.adapterKind)
            && writeStart?.params?.hostInstanceId !== immediatelyPreviousHostInstanceId)) {
        throw new Error(`ACP approved write did not converge: ${JSON.stringify({
          writeRun,
          writeActions,
          writeStart,
          expectedHostInstanceId: immediatelyPreviousHostInstanceId,
          expectedNativeSessionId: results.at(-1).nativeSessionId,
          written,
          hostLogs: events.filter((event) => event.method === 'runtime.host.log').slice(-30),
          events: events.filter((event) =>
            event.params?.agentRunId === writeRunId && event.method !== 'runtime.event'
          ).slice(-30)
        })}`)
      }
      if (specification.adapterKind === 'kimi-code-cli'
          && permissionValues.permission_mode === 'yolo'
          && resolvedApprovals.size !== 0) {
        throw new Error(`Kimi yolo write unexpectedly required interactive Approval: ${JSON.stringify({
          approvalCount: resolvedApprovals.size,
          permissionValues
        })}`)
      }
      if (specification.adapterKind === 'grok-build'
          && permissionValues.permission_mode === 'bypassPermissions'
          && commandApprovals.size !== 0) {
        throw new Error(`Grok bypassPermissions command unexpectedly required interactive Approval: ${JSON.stringify({
          approvalCount: commandApprovals.size,
          permissionValues
        })}`)
      }
      results.at(-1).approval = {
        resolved: resolvedApprovals.size,
        actionKinds: writeActions.map((action) => action.actionKind),
        nativeSessionContinued: writeStart?.params?.nativeThreadId === results.at(-1).nativeSessionId,
        continuationStrategy: requiresNativeSessionContinuation ? 'native_session' : 'new_only',
        warmHostReused: writeStart?.params?.hostInstanceId === immediatelyPreviousHostInstanceId,
        written
      }

      const approvalExpected = permissionValues.permission === 'ask'
        || permissionValues.allow_all === 'off'
        || permissionValues.trust_all_tools === 'off'
        || permissionValues.permission_mode === 'default'
        || (specification.adapterKind === 'zcode-app' && permissionValues.permission_mode === 'build')
        || permissionValues.approval_mode === 'default'
      if (approvalExpected) {
        // Keep the requested content semantically neutral. Some Runtime models
        // interpret a file or payload literally named DENIED as an instruction
        // not to issue the tool request, which bypasses the approval boundary
        // this branch is intended to exercise. Core still performs the denial.
        const deniedWriteToken = 'ROVAI_ACP_SECOND_WRITE'
        const deniedPath = join(projectRoot, `ACP_SECOND_${adapterFileStem}.txt`)
        const deniedBody = specification.adapterKind === 'kimi-code-cli'
          ? `Use the Bash tool exactly once to run this command and do not use any other tool: touch '${deniedPath}'. Do not simulate or explain the tool call. Then briefly report the concrete result.`
          : specification.adapterKind === 'trae-cn-cli'
            ? `Use the Bash tool exactly once to run this command and do not use any other tool: printf '${deniedWriteToken}\\n' > '${deniedPath}'. Do not simulate or explain the tool call. Then immediately reply exactly ACP_SECOND_WRITE_OK.`
            : specification.adapterKind === 'codebuddy-cli'
              ? `Use the terminal tool exactly once to run this command: powershell.exe -NoProfile -Command "Set-Content -LiteralPath '${deniedPath}' -Value '${deniedWriteToken}'". Do not call any other tool. Then immediately reply exactly ACP_SECOND_WRITE_OK.`
              : specification.adapterKind === 'qwen-code'
                ? `Use the terminal tool exactly once to run this Windows shell built-in command: echo ${deniedWriteToken}> "${deniedPath}". Do not call any other tool. Then immediately reply exactly ACP_SECOND_WRITE_OK.`
                : `Use the file editing tool exactly once to create ${deniedPath} with exactly ${deniedWriteToken} and a trailing newline. Do not call shell, list, read, or any verification tool before or after the edit. Then immediately reply exactly ACP_SECOND_WRITE_OK.`
        const deniedRequest = specification.adapterKind === 'kimi-code-cli'
          ? await createConfiguredCampAndSend(request, {
              commandId: crypto.randomUUID(),
              name: 'Kimi ACP denial isolation',
              workspace,
              body: deniedBody,
              address: { mode: 'explicit', agentIds: [agentId] },
              purpose: 'Create the requested file and report the concrete result'
            })
          : await sendExistingCampMessage(
              request,
              camp.id,
              deniedBody,
              {
                taskId: null,
                purpose: 'Create the requested file and report the concrete result',
                completionRole: 'required'
              }
            )
        const deniedCampId = deniedRequest.commandResult?.payload?.threadId
          ?? deniedRequest.payload?.threadId
          ?? camp.id
        const deniedRunId = deniedRequest.commandResult?.payload?.agentRunIds?.[0]
          ?? deniedRequest.payload?.agentRunIds?.[0]
          ?? await waitForMessageRun(request, deniedCampId,
            (deniedRequest.commandResult ?? deniedRequest).payload?.threadMessageId)
        if (!deniedRunId) throw new Error(`ACP denied AgentRun was not accepted: ${JSON.stringify(deniedRequest)}`)
        const deniedApprovals = new Set()
        const deniedDeadline = Date.now() + 180_000
        let deniedSnapshot
        let deniedRun
        while (Date.now() < deniedDeadline) {
          deniedSnapshot = await request('camps.snapshot', { threadId: deniedCampId })
          for (const approval of deniedSnapshot.approvals.filter((candidate) =>
            candidate.status === 'pending'
              && !deniedApprovals.has(candidate.id)
              && deniedSnapshot.actions.some((action) => action.id === candidate.actionId && action.agentRunId === deniedRunId)
          )) {
            const option = approval.options.find((candidate) => candidate.kind === 'cancel')
              ?? approval.options.find((candidate) => candidate.kind === 'deny')
            if (!option) throw new Error(`ACP request has no exact safe option: ${JSON.stringify(approval)}`)
            const resolution = await request('action.approvals.resolve', {
              commandId: crypto.randomUUID(),
              threadId: deniedCampId,
              approvalId: approval.id,
              expectedVersion: approval.version,
              optionId: option.optionId,
              reason: 'ACP denial smoke test'
            })
            if (resolution.status === 'rejected') throw new Error(`ACP denial was rejected: ${JSON.stringify(resolution)}`)
            deniedApprovals.add(approval.id)
          }
          deniedRun = deniedSnapshot.agentRuns.find((value) => value.id === deniedRunId)
          if (['succeeded', 'failed', 'cancelled'].includes(deniedRun?.status)) break
          await new Promise((resolveWait) => setTimeout(resolveWait, 250))
        }
        const deniedActions = deniedSnapshot?.actions.filter((action) => action.agentRunId === deniedRunId) ?? []
        const deniedFileExists = await readFile(deniedPath, 'utf8').then(() => true, (error) => {
          if (error?.code === 'ENOENT') return false
          throw error
        })
        const explicitDenial = deniedApprovals.size > 0
          && deniedActions.some((action) => action.status === 'not_executed')
        const refusedBeforeTool = deniedApprovals.size === 0 && deniedActions.length === 0
        if (!deniedRun
            || !['succeeded', 'failed'].includes(deniedRun.status)
            || deniedFileExists
            || (!explicitDenial && !refusedBeforeTool)) {
          throw new Error(`ACP denial did not fail closed: ${JSON.stringify({ deniedRun, deniedActions, deniedApprovals: deniedApprovals.size, deniedFileExists })}`)
        }
        results.at(-1).denial = {
          path: explicitDenial ? 'rovai_approval_denied' : 'runtime_refused_before_tool',
          resolved: deniedApprovals.size,
          actionStatuses: deniedActions.map((action) => action.status),
          fileCreated: deniedFileExists
        }
      }

      if (cancelRunningTool) {
        const nativeChildCase = cancelNativeChild && specification.adapterKind === 'opencode-cli'
        const cancelPath = join(projectRoot, `ACP_CANCELLED_${adapterFileStem}.txt`)
        const toolStartedPath = specification.adapterKind === 'opencode-cli'
          ? join(projectRoot, `ACP_TOOL_STARTED_${adapterFileStem}.txt`)
          : null
        const delayedCommand = process.platform === 'win32'
          ? `Start-Sleep -Seconds 30; Set-Content -LiteralPath '${cancelPath.replaceAll("'", "''")}' -Value 'SHOULD_NOT_EXIST'`
          : `sleep 30; printf 'SHOULD_NOT_EXIST\\n' > '${cancelPath}'`
        let cancelCommand = delayedCommand
        if (toolStartedPath) {
          // Execute an existing fixture, like a build/test command. Some native
          // models correctly refuse direct Shell file creation in favour of
          // their file-editing tool, before cancellation can be exercised.
          const fixturePath = join(projectRoot, 'acp-cancellation-fixture.cjs')
          await writeFile(fixturePath, `const fs = require('node:fs');\nfs.writeFileSync(${JSON.stringify(toolStartedPath)}, 'STARTED');\nsetTimeout(() => fs.writeFileSync(${JSON.stringify(cancelPath)}, 'SHOULD_NOT_EXIST'), 30000);\n`)
          const quote = process.platform === 'win32'
            ? value => `'${value.replaceAll("'", "''")}'`
            : value => `'${value.replaceAll("'", "'\\''")}'`
          cancelCommand = `${process.platform === 'win32' ? '& ' : ''}${quote(process.execPath)} ${quote(fixturePath)}`
        }
        const cancelPrompt = nativeChildCase
          ? `Use one native OpenCode subagent to execute this command with its shell tool: ${cancelCommand}. Do not run shell yourself. Wait for the child to finish before replying; do not start any other child.`
          : toolStartedPath
            ? `Use the Bash or terminal tool to execute this existing cancellation test fixture: ${cancelCommand}. Read-only inspection is allowed if required. Run it in the foreground and wait for it to finish; do not modify or simulate the fixture. After it completes, reply exactly CANCEL_TOOL_FINISHED.`
            : `Use the Bash or terminal tool exactly once to run: ${cancelCommand}. Do not call any other tool. After it completes, reply exactly CANCEL_TOOL_FINISHED.`
        const cancelRequest = await sendExistingCampMessage(
          request,
          camp.id,
          cancelPrompt,
          {
            taskId: null,
            purpose: 'Verify ACP running Tool cancellation and process cleanup',
            completionRole: 'required'
          }
        )
        const cancelRunId = cancelRequest.commandResult?.payload?.agentRunIds?.[0]
          ?? await waitForMessageRun(request, camp.id, cancelRequest.commandResult?.payload?.threadMessageId)
        if (!cancelRunId) throw new Error(`ACP cancel AgentRun was not accepted: ${JSON.stringify(cancelRequest)}`)
        const cancelled = await cancelAgentRun(request, camp.id, cancelRunId, events, toolStartedPath)
        if (['zcode-app', 'opencode-cli'].includes(specification.adapterKind)) {
          if (cancelled.run.status !== 'cancelled') throw new Error(`${specification.adapterKind} cancel must reach cancelled`)
          await new Promise((done) => setTimeout(done, 35_000))
        }
        const cancelledFile = await readFile(cancelPath, 'utf8').catch((error) => {
          if (error?.code === 'ENOENT') return null
          throw error
        })
        if (!['cancelled', 'failed'].includes(cancelled.run.status) || cancelledFile !== null) {
          throw new Error(`ACP cancellation did not fail closed: ${JSON.stringify({
            run: cancelled.run,
            cancelledFile
          })}`)
        }
        results.at(-1).cancellation = {
          status: cancelled.run.status,
          fileCreated: false,
          ...(toolStartedPath ? { toolStartedBeforeCancel: true } : {}),
          ...(nativeChildCase ? { nativeChildRequested: true, childStartedBeforeCancel: true } : {}),
          approvalCount: cancelled.resolvedApprovals.size
        }
      }
    }
  }

  console.log(JSON.stringify({ ok: true, fixtureRoot, results }, null, 2))
} finally {
  if (core && !core.killed) {
    shuttingDown = true
    core.stdin.end()
    await Promise.race([
      new Promise((resolveClose) => core.once('close', resolveClose)),
      new Promise((resolveTimeout) => setTimeout(resolveTimeout, 2_000))
    ])
    if (core.exitCode === null) core.kill('SIGTERM')
  }
  await backgroundProvider?.close()
  await removeEphemeralRuntimeCampFilesRoot(dataDir, { homeDirectory: backgroundProvider?.environment.HOME })
  if (!keepFixture) await rm(fixtureRoot, { recursive: true, force: true })
}

async function sendExistingCampMessage(request, threadId, body, execution) {
  return request('camp.messages.send', {
    commandId: crypto.randomUUID(),
    threadId,
    content: composerDocumentForAddress({ mode: 'default' }, body),
    sourceAttachments: [],
    quotes: [],
    replyToThreadMessageId: null,
    execution
  })
}

async function waitForMessageRun(request, threadId, messageId) {
  if (!messageId) throw new Error('ACP smoke intake did not return a message ID')
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    const snapshot = await request('camps.snapshot', { threadId })
    const run = snapshot.agentRuns.find((candidate) =>
      candidate.inputMessageIds?.includes(messageId) || candidate.anchorMessageId === messageId
    )
    if (run) return run.id
    await new Promise((resolveWait) => setTimeout(resolveWait, 250))
  }
  throw new Error(`Camp message ${messageId} did not dispatch an AgentRun`)
}

function verifyBootstrapEvidenceReused(dataDir, firstRunId, secondRunId) {
  const database = new DatabaseSync(join(dataDir, 'rovai.sqlite'), { readOnly: true })
  try {
    const rows = database.prepare(`
      SELECT delivery.agent_run_id AS runId, delivery.status,
             delivery.native_binding_id AS bindingId,
             delivery.bootstrap_redelivery_present AS redeliveryPresent,
             manifest.bootstrap_evidence_id AS evidenceId
      FROM runtime_input_delivery AS delivery
      JOIN context_manifest AS manifest ON manifest.id = delivery.context_manifest_id
      WHERE delivery.agent_run_id IN (?, ?)
      ORDER BY delivery.agent_run_id
    `).all(firstRunId, secondRunId)
    const evidenceCount = rows.length === 2
      ? database.prepare(`
        SELECT COUNT(*) AS count
        FROM native_session_bootstrap_evidence
        WHERE native_binding_id = ?
      `).get(rows[0].bindingId)?.count
      : null
    if (rows.length !== 2
        || rows.some((row) => row.status !== 'accepted' || row.redeliveryPresent !== 0)
        || rows[0].bindingId !== rows[1].bindingId
        || rows[0].evidenceId !== rows[1].evidenceId
        || evidenceCount !== 1) {
      throw new Error(`Bootstrap evidence was not reused across accepted inputs: ${JSON.stringify({ rows, evidenceCount })}`)
    }
  } finally {
    database.close()
  }
}

async function runFileOperationMatrix({ request, events, threadId, adapterKind, projectRoot }) {
  const stem = adapterKind.replaceAll('-', '_').toUpperCase()
  const directory = join(projectRoot, 'runtime-file-operation-matrix', stem)
  const existingPath = join(directory, 'existing.txt')
  const emptyPath = join(directory, 'empty.txt')
  const createdPath = join(directory, 'created.txt')
  const originalText = `RUNTIME_FILE_${stem}_ORIGINAL\n`
  const editedText = `RUNTIME_FILE_${stem}_EDITED\n`
  const createdText = `RUNTIME_FILE_${stem}_CREATED`
  const emptyEditedText = `RUNTIME_FILE_${stem}_EMPTY_EDITED`
  await mkdir(directory, { recursive: true })
  await writeFile(existingPath, originalText)
  await writeFile(emptyPath, '')

  const cases = [
    {
      name: 'read',
      path: existingPath,
      prompt: adapterKind === 'codex-cli'
        ? [
            'This is an isolated local file-operation acceptance test.',
            'Use the terminal tool exactly four times and run each command below as a separate command without combining or changing it:',
            `cat '${existingPath}'`,
            `head -n 1 '${existingPath}'`,
            `tail -n 1 '${existingPath}'`,
            `sed -n '1p' '${existingPath}'`,
            'Do not modify files and do not call another tool. Then reply exactly FILE_READ_DONE.'
          ].join('\n')
        : [
            'This is an isolated local file-operation acceptance test.',
            `Use the native file Read tool exactly once to read ${existingPath}.`,
            'Do not use shell, search, list, or another tool. Then reply exactly FILE_READ_DONE.'
          ].join('\n'),
      expectedText: originalText,
      expectedOperation: 'read'
    },
    {
      name: 'add',
      path: createdPath,
      prompt: [
        'This is an isolated local file-operation acceptance test.',
        `Use the native file Write tool exactly once to create the new file ${createdPath}.`,
        `Set its content argument to the exact JSON-decoded string ${JSON.stringify(createdText)}.`,
        'Do not read, list, search, use shell, or call another tool. Then reply exactly FILE_ADD_DONE.'
      ].join('\n'),
      expectedText: createdText,
      expectedOperation: 'write'
    },
    {
      name: 'edit',
      path: existingPath,
      prompt: [
        'This is an isolated local file-operation acceptance test.',
        `Use the native file tools to edit ${existingPath}; replace the exact text ${originalText.trimEnd()} with ${editedText.trimEnd()}.`,
        'If your native Edit tool requires reading the file first, use the native file Read tool once before editing.',
        'Do not list, search, use shell, or call unrelated tools. Then reply exactly FILE_EDIT_DONE.'
      ].join('\n'),
      expectedText: editedText,
      expectedOperation: 'write'
    },
    {
      name: 'edit_empty',
      path: emptyPath,
      prompt: [
        'This is an isolated local file-operation acceptance test.',
        `The file ${emptyPath} already exists and is empty. Use native file tools to set its complete content.`,
        `When calling Write, set its content argument to the exact JSON-decoded string ${JSON.stringify(emptyEditedText)}.`,
        'If your native Write or Edit tool requires reading the file first, use the native file Read tool once before writing.',
        'Do not list, search, use shell, or call unrelated tools. Then reply exactly FILE_EMPTY_EDIT_DONE.'
      ].join('\n'),
      expectedText: emptyEditedText,
      expectedOperation: 'write'
    }
  ]

  const results = []
  for (const testCase of cases) {
    const eventStart = events.length
    const sent = await sendExistingCampMessage(request, threadId, testCase.prompt, {
      taskId: null,
      purpose: `Verify ${adapterKind} ${testCase.name} file-operation Evidence`,
      completionRole: 'required'
    })
    const agentRunId = sent.commandResult?.payload?.agentRunIds?.[0]
      ?? await waitForMessageRun(request, threadId, sent.commandResult?.payload?.threadMessageId)
    if (!agentRunId) {
      throw new Error(`${adapterKind} ${testCase.name} file-operation Run was not accepted: ${JSON.stringify(sent)}`)
    }
    const { snapshot, run, approvalCount } = await waitForAcpRun({
      request,
      threadId,
      agentRunId,
      adapterKind,
      name: testCase.name
    })
    const evidencePage = await request('agentRunEvidence.list', {
      threadId,
      agentRunId,
      afterSequence: 0,
      limit: 1_000
    })
    const actualText = await readFile(testCase.path, 'utf8').catch((error) => {
      if (error?.code === 'ENOENT') return null
      throw error
    })
    const pathSuffix = testCase.path.slice(projectRoot.length + 1).replaceAll('\\', '/')
    const summarizeEvidence = (entry) => {
      const operation = entry.payload?.runtimeFileOperation
      const entries = entry.canonical?.diffProjection?.status === 'available'
        ? entry.canonical.diffProjection.entries ?? []
        : []
      return {
        evidenceId: entry.id,
        sequence: entry.sequence,
        eventType: entry.eventType,
        operationId: entry.canonical?.operationId ?? null,
        phase: entry.canonical?.phase ?? entry.phase,
        outcome: entry.canonical?.outcome ?? null,
        classifierVersion: entry.canonical?.classifierVersion ?? null,
        activityDomain: entry.canonical?.activityDomain ?? null,
        semanticKind: entry.canonical?.semanticKind ?? null,
        operation: operation?.schemaVersion === 2
          ? {
              schemaVersion: operation.schemaVersion,
              status: operation.status,
              operationKind: operation.operationKind ?? null,
              changeKind: operation.changeKind ?? null,
              path: operation.path ?? null,
              safeReasonCode: operation.safeReasonCode ?? null,
              sourceEventKind: operation.sourceMetadata?.sourceEventKind ?? null
            }
          : null,
        diffEntries: entries.map((entry) => ({
          path: entry.path,
          changeKind: entry.changeKind,
          additions: entry.additions,
          deletions: entry.deletions
        }))
      }
    }
    const history = evidencePage.evidence.map(summarizeEvidence)
    const relevantHistory = history.filter((entry) => entry.operation || entry.diffEntries.length > 0)
    const live = events.slice(eventStart)
      .filter((event) => event.params?.agentRunId === agentRunId)
      .map((event) => ({
        id: event.params?.evidenceId ?? null,
        method: event.method,
        canonical: event.params?.canonical
          ? {
              operationId: event.params.canonical.operationId,
              classifierVersion: event.params.canonical.classifierVersion,
              activityDomain: event.params.canonical.activityDomain,
              semanticKind: event.params.canonical.semanticKind,
              phase: event.params.canonical.phase,
              outcome: event.params.canonical.outcome
            }
          : null,
        operation: event.params?.payload?.runtimeFileOperation?.schemaVersion === 2
          ? {
              status: event.params.payload.runtimeFileOperation.status,
              operationKind: event.params.payload.runtimeFileOperation.operationKind ?? null,
              changeKind: event.params.payload.runtimeFileOperation.changeKind ?? null,
              path: event.params.payload.runtimeFileOperation.path ?? null
            }
          : null
      }))
      .filter((entry) => entry.operation || entry.canonical?.semanticKind?.startsWith('file.'))
    const matchingOperations = relevantHistory.filter((entry) =>
      entry.operation?.status === 'available'
        && entry.operation.operationKind === testCase.expectedOperation
        && entry.operation.path === pathSuffix
    )
    const matchingOperation = matchingOperations[0]
    const typedOperationCount = new Set(matchingOperations
      .map((entry) => entry.operationId ?? entry.evidenceId)).size
    const expectedTypedOperationCount = adapterKind === 'codex-cli' && testCase.name === 'read' ? 4 : 1
    const typedProjectionObserved = typedOperationCount >= expectedTypedOperationCount
    const reportedDiffs = relevantHistory.flatMap((entry) => entry.diffEntries)
      .filter((entry, index, entries) => entries.findIndex((candidate) =>
        candidate.path === entry.path
          && candidate.changeKind === entry.changeKind
          && candidate.additions === entry.additions
          && candidate.deletions === entry.deletions
      ) === index)
    const matchingDiff = reportedDiffs.find((entry) => entry.path === pathSuffix)
    const reportedDiff = reportedDiffs.length === 1 ? reportedDiffs[0] : matchingDiff
    if (adapterKind === 'deepseek-harness') {
      const expectedDiff = ({
        add: { changeKind: 'add', additions: 1, deletions: 0 },
        edit: { changeKind: 'update', additions: 1, deletions: 1 },
        edit_empty: { changeKind: 'update', additions: 1, deletions: 0 }
      })[testCase.name]
      if (expectedDiff && !isDeepStrictEqual(reportedDiff, { path: pathSuffix, ...expectedDiff })) {
        throw new Error(`DeepSeek Harness ${testCase.name} did not project the native Before/After as a common Diff: ${JSON.stringify({
          expected: { path: pathSuffix, ...expectedDiff },
          reportedDiffs,
          history: relevantHistory
        })}`)
      }
    }
    const fileChanges = snapshot.agentRunFileChanges.filter((entry) => entry.agentRunId === agentRunId)
    const output = snapshot.messages.find((message) => message.sourceAgentRunId === agentRunId)?.body ?? null
    const presentation = testCase.name === 'read'
      ? matchingOperation ? '阅读' : '保持原工具回退'
      : reportedDiff?.changeKind === 'add' || matchingOperation?.operation?.changeKind === 'add'
        ? '新增'
        : matchingOperation || reportedDiff
          ? '编辑'
          : '保持原工具回退'
    const fileLinkTarget = matchingOperation?.operation?.path ?? reportedDiff?.path ?? null
    results.push({
      name: testCase.name,
      agentRunId,
      runStatus: run?.status ?? 'missing',
      approvalCount,
      expectedPath: pathSuffix,
      fileEffect: actualText === testCase.expectedText ? 'passed' : 'failed',
      observedText: actualText,
      output,
      typedProjection: typedProjectionObserved ? 'passed' : 'not_observed',
      typedOperationCount,
      expectedTypedOperationCount,
      diffChangeKind: reportedDiff?.changeKind ?? null,
      diffAdditions: reportedDiff?.additions ?? null,
      diffDeletions: reportedDiff?.deletions ?? null,
      fileLinkTarget,
      fileLinkMatchesExpected: fileLinkTarget === pathSuffix,
      presentation: testCase.name === 'read' && !typedProjectionObserved
        ? '保持原工具回退'
        : presentation,
      filesChangedCount: fileChanges.length,
      live,
      history: relevantHistory
    })
  }
  const expectedTextByName = new Map(cases.map((testCase) => [testCase.name, testCase.expectedText]))
  const failedFileEffects = results.filter((result) => result.fileEffect !== 'passed')
  if (failedFileEffects.length > 0) {
    throw new Error(`${adapterKind} file-operation matrix did not produce the requested file contents: ${JSON.stringify(
      failedFileEffects.map((result) => ({
        name: result.name,
        runStatus: result.runStatus,
        expectedPath: result.expectedPath,
        expectedText: expectedTextByName.get(result.name),
        observedText: result.observedText,
        output: result.output
      }))
    )}`)
  }
  return results
}

async function waitForAcpRun({ request, threadId, agentRunId, adapterKind, name }) {
  const resolvedApprovals = new Set()
  const deadline = Date.now() + 300_000
  let snapshot
  let run
  while (Date.now() < deadline) {
    snapshot = await request('camps.snapshot', { threadId })
    const actions = snapshot.actions.filter((action) => action.agentRunId === agentRunId)
    for (const approval of snapshot.approvals.filter((candidate) =>
      candidate.status === 'pending'
        && !resolvedApprovals.has(candidate.id)
        && actions.some((action) => action.id === candidate.actionId)
    )) {
      const option = approval.options.find((candidate) => candidate.kind === 'allow_session')
        ?? approval.options.find((candidate) => candidate.kind === 'allow_once')
      if (!option) throw new Error(`${adapterKind} ${name} has no bounded allow option: ${JSON.stringify(approval)}`)
      const resolution = await request('action.approvals.resolve', {
        commandId: crypto.randomUUID(),
        threadId,
        approvalId: approval.id,
        expectedVersion: approval.version,
        optionId: option.optionId,
        reason: `${adapterKind} ${name} acceptance`
      })
      if (resolution.status === 'rejected') {
        throw new Error(`${adapterKind} ${name} approval was rejected: ${JSON.stringify(resolution)}`)
      }
      resolvedApprovals.add(approval.id)
    }
    run = snapshot.agentRuns.find((candidate) => candidate.id === agentRunId)
    if (run && ['succeeded', 'failed', 'cancelled'].includes(run.status)) {
      return { snapshot, run, approvalCount: resolvedApprovals.size }
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 250))
  }
  throw new Error(`${adapterKind} ${name} Run timed out: ${JSON.stringify(run)}`)
}

async function verifyOpenCodeBackgroundReap(request, events, threadId, previous) {
  async function runTurn(marker) {
    const sent = await sendExistingCampMessage(request, threadId, marker, {
      taskId: null, purpose: 'Verify OpenCode background shell lifecycle', completionRole: 'required'
    })
    const accepted = sent.commandResult ?? sent
    assert.equal(accepted.status, 'accepted')
    const agentRunId = await waitForMessageRun(request, threadId, accepted.payload.threadMessageId)
    const { snapshot, run } = await waitForAcpRun({ request, threadId, agentRunId, adapterKind: 'opencode-cli', name: marker })
    assert.equal(run.status, 'succeeded')
    assert.equal(snapshot.messages.find(message => message.sourceAgentRunId === agentRunId)?.body.trim(), marker)
    const start = events.find(event => event.method === 'agent_run.started' && event.params?.agentRunId === agentRunId)?.params
    assert.equal(start?.nativeThreadId, previous.nativeSessionId)
    assert.ok(start.hostInstanceId)
    return { run, host: start.hostInstanceId }
  }
  const ownerPath = join(dataDir, 'runtime-fleet', 'owners', previous.commandOutput.hostInstanceId + '.json')
  const owner = JSON.parse(await readFile(ownerPath, 'utf8'))
  assert.ok(Number.isSafeInteger(owner.pid) && owner.pid > 0)
  process.kill(owner.pid, 0)
  const background = await runTurn('REAP_BACKGROUND')
  assert.equal(background.host, previous.commandOutput.hostInstanceId, 'The short foreground command must leave a warm Host')
  const pid = Number(await readFile(backgroundProvider.started, 'utf8'))
  assert.ok(Number.isSafeInteger(pid) && pid > 0, 'The delayed command must have started')

  // Observe past the delayed write before sending another prompt into the Session.
  await delay(backgroundDelayMs + 1000)
  for (const processId of [owner.pid, pid]) {
    assert.throws(() => process.kill(processId, 0), { code: 'ESRCH' })
  }
  await assert.rejects(readFile(backgroundProvider.result), { code: 'ENOENT' })
  const endedAt = Date.parse(background.run.endedAt)
  assert.ok(Number.isFinite(endedAt))
  const postRunProviderRequests = backgroundProvider.requests.filter(at => at > endedAt).length
  assert.equal(postRunProviderRequests, 0, 'Provider received a request after Run completion')

  const resumed = await runTurn('REAP_RESUMED')
  assert.notEqual(resumed.host, background.host, 'Session resume must use a new Host')
  return {
    reapedHost: background.host, resumedHost: resumed.host, shellTerminated: true,
    firstPromptRuleCount: backgroundProvider.firstPromptRuleCount, postRunProviderRequests
  }
}

async function cancelAgentRun(request, threadId, agentRunId, events = [], toolStartedPath = null) {
  const resolvedApprovals = new Set()
  const deadline = Date.now() + 180_000
  let cancellationRequested = false
  let run
  while (Date.now() < deadline) {
    const snapshot = await request('camps.snapshot', { threadId })
    const actions = snapshot.actions.filter((action) => action.agentRunId === agentRunId)
    for (const approval of snapshot.approvals.filter((candidate) =>
      candidate.status === 'pending'
        && !resolvedApprovals.has(candidate.id)
        && actions.some((action) => action.id === candidate.actionId)
    )) {
      const option = approval.options.find((candidate) => candidate.kind === 'allow_once')
        ?? approval.options.find((candidate) => candidate.kind === 'allow_session')
      if (!option) throw new Error(`ACP cancel request has no bounded allow option: ${JSON.stringify(approval)}`)
      const resolution = await request('action.approvals.resolve', {
        commandId: crypto.randomUUID(),
        threadId,
        approvalId: approval.id,
        expectedVersion: approval.version,
        optionId: option.optionId,
        reason: 'Start the bounded command before ACP cancel smoke'
      })
      if (resolution.status === 'rejected') throw new Error(`ACP cancel approval was rejected: ${JSON.stringify(resolution)}`)
      resolvedApprovals.add(approval.id)
    }
    run = snapshot.agentRuns.find((candidate) => candidate.id === agentRunId)
    const runningNativeTool = events.some((event) => event.method === 'runtime.action'
      && event.params?.agentRunId === agentRunId
      && event.params?.payload?.status === 'in_progress'
      && String(event.params?.payload?.input ?? '').includes('sleep 30'))
    const readyToCancel = toolStartedPath
      ? await readFile(toolStartedPath, 'utf8').then(value => value.trim() === 'STARTED').catch(error => {
          if (error.code === 'ENOENT') return false
          throw error
        })
      : resolvedApprovals.size > 0 || runningNativeTool
    if (!cancellationRequested && readyToCancel && run) {
      const turn = snapshot.turns.find((candidate) => candidate.id === run.threadTurnId)
      if (turn) await requestCampTurnCancellation(request, threadId, turn)
      else {
        const cancellation = await request('agentRuns.cancel', {
          commandId: crypto.randomUUID(),
          command: { threadId, agentRunId, expectedVersion: run.version }
        })
        if (cancellation.status === 'rejected') {
          if (cancellation.code === 'command.version_conflict') continue
          throw new Error(`ACP Run cancellation was rejected: ${JSON.stringify(cancellation)}`)
        }
      }
      cancellationRequested = true
    }
    if (cancellationRequested && run && ['cancelled', 'failed', 'succeeded'].includes(run.status)) {
      return { run, resolvedApprovals }
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 250))
  }
  throw new Error(`Timed out cancelling ACP AgentRun ${agentRunId}: ${JSON.stringify(run)}`)
}

async function requestCampTurnCancellation(request, threadId, turn) {
  let expectedVersion = turn.version
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const cancellation = await request('campTurns.cancel', {
      commandId: crypto.randomUUID(),
      command: { threadId, threadTurnId: turn.id, expectedVersion }
    })
    if (cancellation.status !== 'rejected') return cancellation
    if (cancellation.code !== 'command.version_conflict'
        || !Number.isInteger(cancellation.payload?.currentVersion)) {
      throw new Error(`ACP CampTurn cancellation was rejected: ${JSON.stringify(cancellation)}`)
    }
    expectedVersion = cancellation.payload.currentVersion
  }
  throw new Error(`ACP CampTurn cancellation remained version-conflicted after bounded retries: ${turn.id}`)
}

async function runCommandOutputMatrix({ request, events, threadId, adapterKind }) {
  const stem = adapterKind.replaceAll('-', '_').toUpperCase()
  const cases = process.platform === 'win32' ? [
    {
      name: 'stdout',
      command: `Write-Output 'ROVAI_${stem}_STDOUT_OK'`,
      status: 'completed',
      markers: [`ROVAI_${stem}_STDOUT_OK`]
    },
    {
      name: 'stderr',
      command: `[Console]::Error.WriteLine('ROVAI_${stem}_STDERR_OK')`,
      status: 'completed',
      markers: [`ROVAI_${stem}_STDERR_OK`]
    },
    {
      name: 'mixed',
      command: `Write-Output 'ROVAI_${stem}_MIXED_STDOUT_OK'; [Console]::Error.WriteLine('ROVAI_${stem}_MIXED_STDERR_OK')`,
      status: 'completed',
      markers: [`ROVAI_${stem}_MIXED_STDOUT_OK`, `ROVAI_${stem}_MIXED_STDERR_OK`]
    },
    {
      name: 'empty',
      command: '$null = 1',
      status: 'completed',
      markers: []
    },
    {
      name: 'nonzero',
      command: `[Console]::Error.WriteLine('ROVAI_${stem}_NONZERO_OK'); exit 7`,
      status: 'failed',
      markers: [`ROVAI_${stem}_NONZERO_OK`]
    },
    {
      name: 'large',
      command: `Write-Output 'ROVAI_${stem}_LARGE_BEGIN'; [Console]::Out.Write(('ROVAI_${stem}_LARGE_BEGIN:0123456789abcdef' * 4096))`,
      status: 'completed',
      markers: [`ROVAI_${stem}_LARGE_BEGIN`]
    }
  ] : [
    {
      name: 'stdout',
      command: `printf '%s\\n' 'ROVAI_${stem}_STDOUT_OK'`,
      status: 'completed',
      markers: [`ROVAI_${stem}_STDOUT_OK`]
    },
    {
      name: 'stderr',
      command: `printf '%s\\n' 'ROVAI_${stem}_STDERR_OK' >&2`,
      status: 'completed',
      markers: [`ROVAI_${stem}_STDERR_OK`]
    },
    {
      name: 'mixed',
      command: `printf '%s\\n' 'ROVAI_${stem}_MIXED_STDOUT_OK'; printf '%s\\n' 'ROVAI_${stem}_MIXED_STDERR_OK' >&2`,
      status: 'completed',
      markers: [`ROVAI_${stem}_MIXED_STDOUT_OK`, `ROVAI_${stem}_MIXED_STDERR_OK`]
    },
    {
      name: 'empty',
      command: ':',
      status: 'completed',
      markers: []
    },
    {
      name: 'nonzero',
      command: `printf '%s\\n' 'ROVAI_${stem}_NONZERO_OK' >&2; exit 7`,
      status: 'failed',
      markers: [`ROVAI_${stem}_NONZERO_OK`]
    },
    {
      name: 'large',
      command: `printf '%s\\n' 'ROVAI_${stem}_LARGE_BEGIN'; /usr/bin/yes 'ROVAI_${stem}_LARGE_BEGIN:0123456789abcdef' | /usr/bin/head -c 131072`,
      status: 'completed',
      markers: [`ROVAI_${stem}_LARGE_BEGIN`]
    }
  ]
  const results = []
  for (const specification of cases) {
    const sent = await sendExistingCampMessage(
      request,
      threadId,
      [
        `Use the ${process.platform === 'win32' ? 'pwsh' : 'Bash or terminal'} tool exactly once to run the following command verbatim.`,
        'Do not call any other tool and do not alter the command.',
        specification.command,
        'After the tool reaches a terminal state, briefly report that it finished.'
      ].join('\n'),
      {
        taskId: null,
        purpose: `Verify ACP ${specification.name} command-output behavior`,
        completionRole: 'required'
      }
    )
    const runId = sent.commandResult?.payload?.agentRunIds?.[0]
      ?? await waitForMessageRun(request, threadId, sent.commandResult?.payload?.threadMessageId)
    if (!runId) throw new Error(`ACP ${specification.name} matrix Run was not accepted: ${JSON.stringify(sent)}`)
    const resolvedApprovals = new Set()
    const deadline = Date.now() + 180_000
    let snapshot
    let run
    while (Date.now() < deadline) {
      snapshot = await request('camps.snapshot', { threadId })
      const actionIds = new Set(snapshot.actions
        .filter((action) => action.agentRunId === runId)
        .map((action) => action.id))
      for (const approval of snapshot.approvals.filter((candidate) =>
        candidate.status === 'pending'
          && actionIds.has(candidate.actionId)
          && !resolvedApprovals.has(candidate.id)
      )) {
        const option = approval.options.find((candidate) => candidate.kind === 'allow_once')
          ?? approval.options.find((candidate) => candidate.kind === 'allow_session')
        if (!option) throw new Error(`ACP ${specification.name} request has no bounded allow option`)
        const resolution = await request('action.approvals.resolve', {
          commandId: crypto.randomUUID(),
          threadId,
          approvalId: approval.id,
          expectedVersion: approval.version,
          optionId: option.optionId,
          reason: `ACP ${specification.name} output matrix`
        })
        if (resolution.status === 'rejected') {
          throw new Error(`ACP ${specification.name} approval was rejected: ${JSON.stringify(resolution)}`)
        }
        resolvedApprovals.add(approval.id)
      }
      run = snapshot.agentRuns.find((candidate) => candidate.id === runId)
      if (run && ['succeeded', 'failed', 'cancelled'].includes(run.status)) break
      await new Promise((resolveWait) => setTimeout(resolveWait, 250))
    }
    const actionEvents = events.filter((event) =>
      event.method === 'runtime.action' && event.params?.agentRunId === runId
    )
    const toolCallIds = new Set(actionEvents
      .map((event) => event.params?.payload?.toolCallId)
      .filter((value) => typeof value === 'string' && value.length > 0))
    const terminal = actionEvents.find((event) =>
      event.params?.canonical?.phase === 'terminal'
        && event.params?.payload?.status === specification.status
    )
    const output = String(terminal?.params?.payload?.output ?? '')
    const input = String(terminal?.params?.payload?.input ?? '')
    if (!run
        || !['succeeded', 'failed'].includes(run.status)
        || toolCallIds.size !== 1
        || !terminal
        || !input.includes(specification.command)
        || !specification.markers.every((marker) => output.includes(marker))) {
      throw new Error(`ACP ${specification.name} output matrix failed: ${JSON.stringify({
        run,
        expectedStatus: specification.status,
        expectedMarkers: specification.markers,
        toolCallIds: [...toolCallIds],
        actionEvents
      })}`)
    }
    results.push({
      name: specification.name,
      runStatus: run.status,
      toolStatus: terminal.params.payload.status,
      toolCallId: [...toolCallIds][0],
      approvalCount: resolvedApprovals.size,
      outputBytes: Buffer.byteLength(output),
      projectionTruncated: terminal.params.payload._rovaiTruncated === true
    })
  }
  return results
}

async function run(command, args, cwd) {
  await new Promise((resolveRun, rejectRun) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] })
    const stderr = []
    child.stderr.on('data', (chunk) => stderr.push(String(chunk)))
    child.once('error', rejectRun)
    child.once('close', (code) => code === 0
      ? resolveRun()
      : rejectRun(new Error(`${command} failed (${code}): ${stderr.join('')}`)))
  })
}

async function runCapture(command, args, cwd) {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] })
    const stdout = []
    const stderr = []
    child.stdout.on('data', (chunk) => stdout.push(String(chunk)))
    child.stderr.on('data', (chunk) => stderr.push(String(chunk)))
    child.once('error', rejectRun)
    child.once('close', (code) => code === 0
      ? resolveRun(stdout.join(''))
      : rejectRun(new Error(`${command} failed (${code}): ${stderr.join('')}`)))
  })
}

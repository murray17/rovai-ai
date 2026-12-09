import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { access, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import electron from 'electron'
import { fakeCodexAcceptanceRuntime } from '../fixtures/controlled-codex.mjs'
import { seedCompletedOnboardingForAcceptance } from './dev-desktop.mjs'
import { admitElectronIntegrationTest } from './electron-sandbox-capability.mjs'
import { launchAcceptanceBrowser, pause } from './host-web-browser.mjs'
import { removeEphemeralRuntimeCampFilesRoot } from './runtime-camp-files-root.mjs'

const root = resolve(import.meta.dirname, '../..')
const chrome = process.env.ROVAI_REVIEW_CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

test('one Desktop Host shares projects with an already signed-in mobile Web client', { timeout: 180_000 }, async t => {
  if (process.platform !== 'darwin') { t.skip('Requires a local macOS Desktop and Chrome'); return }
  try { await access(chrome) } catch { t.skip('Requires Chrome'); return }
  if (!admitElectronIntegrationTest(t)) return

  const fixture = await realpath(await mkdtemp('/tmp/rv-projects-'))
  const userData = join(fixture, 'desktop')
  const browserData = join(fixture, 'browser')
  const output = process.env.ROVAI_HOST_PROJECTS_OUTPUT ?? fixture
  const projectA = join(fixture, 'Project A')
  const projectB = join(fixture, 'Project B')
  const removedOlder = join(fixture, 'Previously removed')
  const oldEmpty = join(fixture, 'Previously registered empty')
  const executable = join(fixture, 'codex-fixture.mjs')
  const skills = join(userData, 'managed-skill-library')
  await Promise.all([userData, output, projectA, projectB, removedOlder, oldEmpty].map(path => mkdir(path, { recursive: true, mode: 0o700 })))
  seedCompletedOnboardingForAcceptance(userData)
  await writeFile(executable, fakeCodexAcceptanceRuntime(), { mode: 0o700 })
  const evidence = []
  const verified = label => { evidence.push(label); console.log(JSON.stringify({ verified: label })) }
  console.log(JSON.stringify({ channel: 'automatic_acceptance', userData, skills, browserData }))
  let desktop, web
  let stage = 'legacy fixture'
  try {
    desktop = await launchDesktop(userData)
    const ask = async (method, params = {}) => {
      const reply = await desktop.evaluate(`(async () => {
        try { return { value: await window.rovai.request(${JSON.stringify(method)}, ${JSON.stringify(params)}) } }
        catch (error) { return { error } }
      })()`)
      if (reply.error) throw new Error(method + ': ' + JSON.stringify(reply.error))
      return reply.value
    }
    const info = await ask('app.info')
    assert.equal(info.dataDir, userData)
    const member = (await ask('members.list')).find(item => item.presence === 'present')
    assert.ok(member, 'isolated Desktop provides a built-in member')
    await firstMessage(ask, removedOlder, member.agentId, 'Previous conversation')
    await desktop.close()
    desktop = undefined

    // The migration is additive. Remove only its schema and receipt from this
    // stopped, isolated database to present the exact older authority layout.
    const db = new DatabaseSync(join(userData, 'rovai.sqlite'))
    try {
      db.exec(`
        BEGIN;
        DROP TRIGGER host_project_on_thread_activation;
        DROP TRIGGER host_project_on_private_message;
        DROP TABLE host_project_directory;
        DROP TABLE host_project_preferences;
        DELETE FROM schema_migration WHERE version=243;
        UPDATE rovai_data_contract SET projection_schema_version=192 WHERE singleton=1;
        COMMIT;
      `)
      await installFixtureRuntime(db, executable, member.agentId)
    } finally { db.close() }
    await writeFile(join(userData, 'navigation.json'), JSON.stringify({
      schemaVersion: 8, pins: [], pinnedProjectOrder: [], threadReadStates: {},
      registeredProjects: [oldEmpty], legacyProjectsSynced: true,
      projectNames: { [projectKey(oldEmpty)]: 'Imported name' },
      projectOrder: [projectKey(oldEmpty)],
      removedProjects: [{ targetKey: projectKey(removedOlder), removedAt: '2026-12-08T00:00:00Z' }]
    }), { mode: 0o600 })

    stage = 'upgraded Desktop and mobile sign-in'
    desktop = await launchDesktop(userData)
    const port = await freePort()
    const started = await desktop.evaluate(`window.rovai.hostWeb.start({ listen: '127.0.0.1:${port}', allowInsecureLan: false })`)
    assert.ok(started.administratorToken)
    web = await launchAcceptanceBrowser({ executable: chrome, args: [
      '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
      '--remote-debugging-port=0', `--user-data-dir=${browserData}`, 'about:blank'
    ] })
    await web.send('Emulation.setDeviceMetricsOverride', { width: 393, height: 852, deviceScaleFactor: 1, mobile: true })
    await web.send('Page.navigate', { url: `http://127.0.0.1:${port}/` })
    await web.wait(`document.querySelector('#administrator-token') !== null`)
    await web.click(`document.querySelector('#administrator-token')`)
    await web.send('Input.insertText', { text: started.administratorToken })
    await web.click(`document.querySelector('.web-login button[type=submit]')`)
    await openMobileDrawer(web)
    for (const surface of [desktop, web]) {
      await surface.wait(`Boolean(${projectRow(oldEmpty)})`)
      assert.equal(await surface.evaluate(`Boolean(${projectRow(removedOlder)})`), false)
      assert.equal(await surface.evaluate(`${projectRow(oldEmpty)}.textContent.trim()`), 'Imported name')
    }
    assert.ok((await ask('preferences.projects.get')).removedProjectPaths.includes(removedOlder))
    verified('7: previously removed project remains hidden after upgrade')

    stage = 'shared empty directory'
    await ask('preferences.projects.restore', { projectPath: projectA })
    await web.wait(`Boolean(${projectRow(projectA)})`)
    verified('1: existing mobile session receives an empty Desktop project')

    stage = 'first publication'
    const threadId = await firstMessage(ask, projectA, member.agentId, 'Shared project conversation')
    const thread = `document.querySelector(${JSON.stringify(`[data-thread-id="${threadId}"] button`)})`
    if (!await desktop.evaluate(`${projectRow(projectA)}.getAttribute('aria-expanded') === 'true'`)) await desktop.click(projectRow(projectA))
    await desktop.wait(`Boolean(${thread})`)
    await desktop.click(thread)
    await desktop.wait(`document.body.textContent.includes('First shared message')`)
    await openMobileThread(web, projectA, threadId)
    await web.wait(`document.body.textContent.includes('First shared message')`)
    const composer = "document.querySelector('.camp-composer [contenteditable=true], [contenteditable=true]')"
    await web.click(composer)
    await web.send('Input.insertText', { text: 'Mobile continuation was published' })
    const sendButton = "document.querySelector('.composer-primary-action.is-send:not(:disabled)')"
    await web.wait(`Boolean(${sendButton})`)
    await web.click(sendButton)
    await web.wait(`Boolean(${composer}) && !${composer}.textContent.includes('Mobile continuation was published') &&
      document.body.textContent.includes('Mobile continuation was published')`)
    await web.click(composer)
    await web.send('Input.insertText', { text: 'Mobile draft stays here' })
    await web.wait(`${composer}?.textContent.includes('Mobile draft stays here')`)
    verified('2: mobile opens the published conversation and sends a continuation')

    stage = 'rename and remove with another client editing'
    const renamed = '\u5b98\u7f51'
    await selectDesktopProjectAction(desktop, projectA, '\u91cd\u547d\u540d')
    const renameInput = "document.querySelector('#rename-project-name')"
    await desktop.wait(`Boolean(${renameInput})`)
    assert.ok(await desktop.evaluate(`[...document.querySelectorAll('[role=dialog] .sr-only')].some(node =>
      node.textContent.trim() === '\u4fee\u6539\u9879\u76ee\u663e\u793a\u540d\u79f0\u3002')`))
    await desktop.evaluate(`${renameInput}.focus(); ${renameInput}.select()`)
    await desktop.send('Input.insertText', { text: renamed })
    await desktop.click("document.querySelector('[role=dialog] button[type=submit]:not(:disabled)')")
    await desktop.wait(`!${renameInput}`)
    await openMobileDrawer(web)
    await web.wait(`${projectRow(projectA)}?.textContent.includes(${JSON.stringify(renamed)})`)
    verified('3: renamed project reaches mobile')
    await selectDesktopProjectAction(desktop, projectA, '\u79fb\u9664\u9879\u76ee')
    const confirmRemoval = "document.querySelector('[role=dialog] .danger-button:not(:disabled)')"
    await desktop.wait(`Boolean(${confirmRemoval})`)
    await desktop.click(confirmRemoval)
    await desktop.wait(`!${projectRow(projectA)} && !document.body.textContent.includes('First shared message')`)
    await web.wait(`!${projectRow(projectA)}`)
    await web.click(`document.querySelector('.mobile-conversation-drawer[data-state=open] button[aria-label="\u5173\u95ed\u4e3b\u83dc\u5355"]')`)
    await web.wait(`${composer}?.textContent.includes('Mobile draft stays here') && document.body.textContent.includes('First shared message')`)
    verified('4: remote removal keeps the open conversation and draft')

    stage = 'explicit restoration through mobile directory picker'
    await openMobileDrawer(web)
    const selectDirectory = `document.querySelector('.mobile-conversation-drawer[data-state=open] [aria-label="\u9009\u62e9\u5de5\u4f5c\u76ee\u5f55"]:not(:disabled)')`
    await web.wait(`Boolean(${selectDirectory})`)
    await web.click(selectDirectory)
    await web.wait(`Boolean(document.querySelector('[aria-label="\u8f93\u5165\u5b8c\u6574\u8def\u5f84"]:not(:disabled)'))`)
    await web.click(`document.querySelector('[aria-label="\u8f93\u5165\u5b8c\u6574\u8def\u5f84"]')`)
    await web.wait(`Boolean(document.querySelector('#host-workspace-path:not(:disabled)'))`)
    await web.click(`document.querySelector('#host-workspace-path')`)
    await web.evaluate(`document.querySelector('#host-workspace-path').select()`)
    await web.send('Input.insertText', { text: projectA })
    await web.click(`[...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='\u524d\u5f80')`)
    await web.wait(`Boolean(document.querySelector('[role=dialog] .primary-button:not(:disabled)'))`)
    await web.click(`document.querySelector('[role=dialog] .primary-button')`)
    await web.wait(`!document.querySelector('.web-workspace-picker')`)
    await desktop.wait(`Boolean(${projectRow(projectA)})`)
    await openMobileThread(web, projectA, threadId)
    await web.wait(`${composer}?.textContent.includes('Mobile draft stays here') && document.body.textContent.includes('First shared message')`)
    verified('5: mobile picker restores the original project, conversation and draft on both clients')

    stage = 'automation in a new directory'
    const created = await ask('automations.create', { commandId: randomUUID(), command: {
      name: 'Host project scheduler fixture', prompt: 'Complete the controlled local fixture.',
      memberId: member.agentId, projectRef: { kind: 'directory', path: projectB },
      schedule: { kind: 'once', date: '2099-12-09', at: '11:00' }, notifyChannels: []
    } })
    assert.equal(created.status, 'applied', JSON.stringify(created))
    const automationId = created.payload.automationId ?? created.payload.id
    assert.ok(automationId, JSON.stringify(created))
    const run = await ask('automations.run', { commandId: randomUUID(), command: { automationId } })
    assert.equal(run.status, 'accepted', JSON.stringify(run))
    let automation
    for (let attempt = 0; attempt < 100; attempt++) {
      automation = await ask('automations.get', { automationId })
      if (automation?.lastRun?.status === 'completed') break
      if (automation?.lastRun?.status === 'failed') break
      await pause(200)
    }
    assert.equal(automation?.lastRun?.runId, run.payload.runId)
    assert.equal(automation?.lastRun?.status, 'completed', JSON.stringify(automation?.lastRun))
    assert.ok((await ask('preferences.projects.get')).projects.some(item => item.projectPath === projectB),
      'the Automation admission registered B in Core')
    await openMobileDrawer(web)
    for (const surface of [desktop, web]) await surface.wait(`Boolean(${projectRow(projectB)})`)
    verified('6: an automation completes in a new directory and both clients show it')
    await ask('preferences.projects.move', { projectPath: projectB, beforeProjectPath: projectA })
    for (const surface of [desktop, web]) {
      await surface.wait(`(${projectRow(projectB)}?.compareDocumentPosition(${projectRow(projectA)}) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0`)
    }
    await web.capture(join(output, 'mobile-host-projects.png'))
    await ask('preferences.projects.remove', { projectPath: projectB })
    const repeated = await ask('automations.run', { commandId: randomUUID(), command: { automationId } })
    assert.equal(repeated.status, 'accepted', JSON.stringify(repeated))
    assert.ok((await ask('preferences.projects.get')).removedProjectPaths.includes(projectB))
    for (const surface of [desktop, web]) await surface.wait(`!${projectRow(projectB)}`)
    verified('additional: both clients share ordinary order and background admission honors an explicit removal')
    await writeFile(join(output, 'host-project-list-live.json'), JSON.stringify({ evidence }, null, 2))
    console.log(JSON.stringify({ evidence }))
  } catch (error) {
    if (web) await web.capture(join(output, 'mobile-host-projects-failure.png')).catch(() => undefined)
    throw new Error(`Project acceptance at ${stage}: ${error.message}`, { cause: error })
  } finally {
    await web?.close()
    await desktop?.close()
    if (!process.env.ROVAI_KEEP_HOST_PROJECTS_FIXTURE) {
      await removeEphemeralRuntimeCampFilesRoot(userData, { temporaryDirectory: fixture })
      await rm(fixture, { force: true, recursive: true })
    }
  }
})

function projectKey(path) { return 'directory:' + path }
function projectRow(path) { return `document.querySelector(${JSON.stringify(`[data-group="${projectKey(path)}"] .project-select-row`)})` }

async function selectDesktopProjectAction(desktop, path, label) {
  const button = `document.querySelector(${JSON.stringify(`[data-sidebar-menu-target="project:${projectKey(path)}"]`)})`
  await desktop.click(button)
  const item = `[...document.querySelectorAll('.sidebar-action-menu-item')].find(item => item.textContent.trim() === ${JSON.stringify(label)})`
  await desktop.wait(`Boolean(${item})`)
  await desktop.click(item)
}

async function openMobileDrawer(web) {
  if (await web.evaluate(`Boolean(document.querySelector('.mobile-conversation-drawer[data-state=open]'))`)) return
  await web.wait(`Boolean(document.querySelector('.mobile-conversation-list-open')) &&
    !document.querySelector('.mobile-conversation-drawer[data-state=closed], .mobile-conversation-scrim[data-state=closed]')`)
  await web.click(`[...document.querySelectorAll('.mobile-conversation-list-open')].find(button => button.getClientRects().length)`)
  await web.wait(`Boolean(document.querySelector('.mobile-conversation-drawer[data-state=open]'))`)
}

async function openMobileThread(web, path, threadId) {
  await openMobileDrawer(web)
  const thread = `document.querySelector(${JSON.stringify(`[data-thread-id="${threadId}"] button`)})`
  await web.wait(`Boolean(${projectRow(path)})`)
  if (!await web.evaluate(`${projectRow(path)}.getAttribute('aria-expanded') === 'true'`)) await web.click(projectRow(path))
  await web.wait(`Boolean(${thread})`)
  await web.click(thread)
  await web.wait(`!document.querySelector('.mobile-conversation-drawer[data-state=open]')`)
}

async function firstMessage(ask, path, agentId, name) {
  const created = await ask('threads.create', { commandId: randomUUID(), name, workspace: { projectPath: path, name },
    memberAgentIds: [agentId], defaultLeadAgentId: agentId, collaborationMode: 'peer', activationState: 'pending' })
  assert.equal(created.status, 'applied', JSON.stringify(created))
  const threadId = created.payload.threadId
  assert.ok(threadId, JSON.stringify(created))
  const { commandResult } = await ask('thread.messages.send', {
    commandId: randomUUID(), threadId,
    content: { version: 2, segments: [{ kind: 'text', text: 'First shared message' }] },
    sourceAttachments: [], quotes: [], replyToThreadMessageId: null, execution: null
  })
  assert.equal(commandResult?.status, 'applied', JSON.stringify(commandResult))
  return threadId
}

async function launchDesktop(userData) {
  const env = { ...process.env, ROVAI_ALLOW_ISOLATED_INSTANCE: '1', ROVAI_HOST_BIN: join(root, 'target/debug/rovai-host') }
  delete env.ELECTRON_RUN_AS_NODE
  const desktop = await launchAcceptanceBrowser({ executable: electron,
    args: [root, `--user-data-dir=${userData}`, '--remote-debugging-port=0'], env })
  try {
    await desktop.wait(`window.rovai?.supervisor.getSnapshot().then(s => ['ready', 'blocked'].includes(s.fullCoreState))`, 45_000)
    const state = await desktop.evaluate('window.rovai.supervisor.getSnapshot()')
    assert.equal(state.fullCoreState, 'ready', JSON.stringify(state.lastError))
    await desktop.send('Emulation.setFocusEmulationEnabled', { enabled: true })
    return desktop
  } catch (error) {
    const supervisor = await desktop.evaluate('window.rovai?.supervisor.getSnapshot()').catch(() => null)
    await desktop.close()
    throw new Error(`Desktop did not become ready: ${JSON.stringify(supervisor)}`, { cause: error })
  }
}

async function freePort() {
  const server = createServer()
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  const { port } = server.address()
  await new Promise(done => server.close(done))
  return port
}

async function installFixtureRuntime(db, executable, memberId) {
  const id = 'codex-host-project-test'
  const fingerprint = 'sha256:' + createHash('sha256').update(await readFile(executable)).digest('hex')
  const permissions = { sandbox_mode: 'workspace-write', approval_policy: 'on-request' }
  const permissionOptions = Object.entries(permissions).map(([key, value]) => ({
    key, label: key, description: '', valueType: 'enum', choices: [{ value, label: value }],
    recommendedValue: value, scope: 'session', risk: 'normal', supported: true, required: true, unsupportedReason: null
  }))
  db.prepare(`INSERT INTO runtime_startup_setting(runtime_kind,revision,configuration_json,updated_at)
    VALUES ('codex-cli',1,?,datetime('now'))
    ON CONFLICT(runtime_kind) DO UPDATE SET revision=revision+1,configuration_json=excluded.configuration_json`)
    .run(JSON.stringify({ programPath: executable, environment: [] }))
  db.exec(`DELETE FROM adapter_installation WHERE adapter_kind='codex-cli' AND auth_scope='default' AND installation_class='managed_default'`)
  db.prepare(`INSERT INTO adapter_installation(
    id,adapter_kind,executable_path,command_name,installation_class,source,auth_scope,enabled,generation,path_state,version,created_at,updated_at
  ) VALUES (?,'codex-cli',?,'codex','managed_default','known_location','default',1,1,'valid',1,datetime('now'),datetime('now'))`)
    .run(id, executable)
  db.prepare(`INSERT INTO adapter_capability_snapshot(
    installation_id,reported_version,executable_fingerprint,authentication_status,probe_status,permission_schema_version,
    permission_schema_digest,capabilities_json,protocols_json,model_catalog_json,permission_options_json,observed_at,
    last_attempted_at,last_successful_probe_at,native_session_compatibility_key
  ) VALUES (?,'acceptance',?,'authenticated','ready',1,'sha256:fixture-permissions',?,'["codex-app-server-v2"]',?,?,
    datetime('now'),datetime('now'),datetime('now'),'codex-cli:app-server-v2')`).run(
    id, fingerprint, JSON.stringify(['app_server.initialize', 'model.list', 'structured_permission_request']),
    JSON.stringify([{ id: 'fixture-model', displayName: 'Local fixture', isDefault: true, hidden: false, deprecated: false, options: [] }]),
    JSON.stringify(permissionOptions))
  db.prepare(`UPDATE agent_profile SET selected_runtime_adapter_kind='codex-cli',default_runtime_installation_id=?,
    default_model_selection_json='{"mode":"runtime_default"}',default_permission_config_json=? WHERE id=?`)
    .run(id, JSON.stringify({ adapterKind: 'codex-cli', schemaVersion: 1, values: permissions }), memberId)
}

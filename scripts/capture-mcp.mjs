import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmod, mkdir, mkdtemp, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { seedCompletedOnboardingForAcceptance } from './lib/dev-desktop.mjs'
import {
  capture, connectCdp, evaluate, openSettingsSection, request, setTheme, terminateChild,
  waitForExpression, waitForSelector, waitForTarget
} from './lib/desktop-cdp.mjs'

const appPath = process.argv[2]
if (!appPath) throw new Error('Usage: node scripts/capture-mcp.mjs <Rovai AI.app> [output-prefix]')
const output = resolve(process.argv[3] ?? join(tmpdir(), 'rovai-mcp'))
const port = Number(process.env.ROVAI_DEBUG_PORT ?? 0)
const fixture = await realpath(await mkdtemp(join(tmpdir(), 'rovai-mcp-app-')))
const home = join(fixture, 'home')
const codexHome = join(home, '.codex')
const dataDir = join(fixture, 'electron')
const config = join(dataDir, 'mcp.json')
const secret = 'rovai-test-only-masked-value'
await mkdir(dirname(output), { recursive: true })
await mkdir(codexHome, { recursive: true })
await mkdir(dataDir)
seedCompletedOnboardingForAcceptance(dataDir)
await writeFile(join(codexHome, 'config.toml'), `[mcp_servers.imported_docs]
command = "/usr/bin/env"
args = ["node"]
env = { API_TOKEN = "${secret}" }
`)
console.log(JSON.stringify({ channel: 'automatic_acceptance', dataDir, skills: join(dataDir, 'managed-skill-library'), config }))
const app = spawn(join(appPath, 'Contents/MacOS/Rovai AI'), [
  `--remote-debugging-port=${port}`, `--user-data-dir=${dataDir}`
], {
  env: { ...process.env, HOME: home, CODEX_HOME: codexHome, XDG_CONFIG_HOME: join(home, '.config'),
    CLAUDE_CONFIG_DIR: join(home, '.claude'), ROVAI_ALLOW_ISOLATED_INSTANCE: '1' },
  stdio: ['ignore', 'ignore', 'pipe']
})
const stderr = []
app.stderr.on('data', chunk => stderr.push(String(chunk)))
let cdp
try {
  const target = await waitForTarget(port, stderr)
  cdp = await connectCdp(target.webSocketDebuggerUrl, { timeoutMs: 15_000 })
  const read = expression => evaluate(cdp, expression, true)
  const wait = expression => waitForExpression(cdp, expression, 15_000, true)
  const element = selector => `document.querySelector(${JSON.stringify('.settings-panel-mcp ' + selector)})`
  const click = async (selector, label) => {
    const button = label
      ? `[...document.querySelectorAll(${JSON.stringify(selector)})].find(b => b.textContent.trim() === ${JSON.stringify(label)})`
      : element(selector)
    await wait(`Boolean((${button})?.matches(':enabled'))`)
    await read(`(${button}).click()`)
  }
  const screenshot = async name => {
    const safe = await read(`(() => {
      const panel = document.querySelector('.settings-panel-mcp')
      const text = [panel.textContent, ...[...panel.querySelectorAll('input, textarea')].map(n => n.value)].join(' ')
      return !text.includes(${JSON.stringify(secret)}) && !text.includes('_rovai')
        && document.documentElement.scrollWidth <= innerWidth + 1 && panel.scrollWidth <= panel.clientWidth + 1
    })()`)
    assert.ok(safe, `${name}: unexpected MCP metadata, credential or layout overflow`)
    await capture(cdp, `${output}-${name}.png`)
  }
  const resize = (width, height) => cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await resize(1440, 920)
  await waitForSelector(cdp, '.sidebar-settings-main', 45_000)
  await wait("window.rovai.supervisor.getSnapshot().then(s => s.fullCoreState === 'ready')")
  assert.equal((await request(cdp, 'app.info')).dataDir, dataDir)
  await setTheme(cdp, 'day')
  await openSettingsSection(cdp, 'MCP')
  await waitForSelector(cdp, '.mcp-first-connection')
  assert.deepEqual((await request(cdp, 'mcp.config.get')).servers, [])
  await screenshot('empty')

  await click('.mcp-first-connection button[aria-label="从本机导入 MCP"]')
  const pick = '.capability-import-pick'
  await wait(`${element(pick)}?.textContent.includes('imported_docs')`)
  assert.equal(await read(`${element(pick)}.ariaPressed`), 'false')
  await click('button[aria-label="查看 imported_docs 配置"]')
  await waitForSelector(cdp, '.capability-import-json textarea')
  await screenshot('import')
  await click(pick)
  await click('.capability-detail-header .primary-button')
  await wait(`${element('.capability-item-name')}?.textContent === 'imported_docs'`)
  const imported = (await request(cdp, 'mcp.config.get')).servers
  assert.equal(imported.length, 1)
  assert.equal(imported[0].enabled, false)
  assert.ok(!JSON.stringify(imported).includes(secret))
  await screenshot('imported')

  await click('.capability-library-actions button', '添加')
  const editor = element('textarea[aria-label="MCP 配置 JSON"]')
  await wait(`${editor}?.value.includes('my-server')`)
  await read(`${editor}.select()`)
  await cdp.send('Input.insertText', { text: JSON.stringify({ mcpServers: { 'smoke-http': { url: 'https://example.test/mcp' } } }) })
  await click('.capability-detail-header button', '添加 MCP')
  await wait(`document.querySelectorAll('.capability-item-name').length === 2 && ${editor}?.value.includes('smoke-http')`)
  const member = '.capability-member-choice'
  await click(member)
  await wait(`${element(member)}?.ariaPressed === 'true' && !${element(member)}.disabled`)
  const chosen = (await request(cdp, 'mcp.config.get')).servers.find(server => server.name === 'smoke-http')
  assert.equal(chosen.assignedAgentIds.length, 1)
  assert.equal(chosen.enabled, true)
  await screenshot('day')
  await click(member)
  await wait(`${element(member)}?.ariaPressed === 'false' && !${element(member)}.disabled`)
  await chmod(config, 0o644)
  await openSettingsSection(cdp, '通用')
  await openSettingsSection(cdp, 'MCP')
  await click('.settings-panel-mcp .capability-error button', '修复权限')
  await wait(`!${element('.capability-error')}`)
  assert.equal((await stat(config)).mode & 0o777, 0o600)

  await resize(1040, 700)
  await setTheme(cdp, 'night')
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  const row = `[...document.querySelectorAll('.capability-item')].find(b => b.querySelector('.capability-item-name').textContent === 'smoke-http')`
  await read(`(${row}).click()`)
  await wait(`${editor}?.value.includes('smoke-http')`)
  await screenshot('night-compact')
  await click('button[aria-label="删除 MCP"]')
  await click('.app-dialog button', '确认删除')
  await wait(`document.querySelectorAll('.capability-item-name').length === 1`)
  assert.deepEqual((await request(cdp, 'mcp.config.get')).servers.map(server => server.name), ['imported_docs'])
  console.log(JSON.stringify({ ok: true, output }))
} finally {
  cdp?.close()
  await terminateChild(app)
  await rm(fixture, { recursive: true, force: true, maxRetries: 3 })
}

import assert from 'node:assert/strict'
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import electron from 'electron'
import { admitElectronIntegrationTest } from './electron-sandbox-capability.mjs'
import { seedCompletedOnboardingForAcceptance } from './dev-desktop.mjs'
import { launchAcceptanceBrowser } from './host-web-browser.mjs'
import { removeEphemeralRuntimeCampFilesRoot } from './runtime-camp-files-root.mjs'

const root = resolve(import.meta.dirname, '../..')
const toggle = 'document.querySelector("#remote-enabled")'
const autoStart = 'document.querySelector("#remote-auto-start")'
const portField = 'document.querySelector("#remote-port")'

async function reservePort() {
  const server = createServer(socket => socket.destroy())
  await new Promise((done, reject) => {
    server.once('error', reject)
    server.listen(0, '0.0.0.0', done)
  })
  return { port: server.address().port, close: () => new Promise(done => server.close(done)) }
}

test('Desktop remote settings persist the next port, explain a failed startup, and retry from the same control', { timeout: 150_000 }, async t => {
  if (process.platform !== 'darwin') return t.skip('Native macOS Electron acceptance')
  if (!admitElectronIntegrationTest(t)) return
  const fixture = await realpath(await mkdtemp(join(tmpdir(), 'rovai-remote-settings-')))
  const profile = join(fixture, 'user-data')
  const output = process.env.ROVAI_HOST_WEB_LIVE_OUTPUT ?? fixture
  await mkdir(profile, { mode: 0o700 })
  seedCompletedOnboardingForAcceptance(profile)
  await mkdir(output, { recursive: true })
  const env = { ...process.env, ROVAI_ALLOW_ISOLATED_INSTANCE: '1', ROVAI_HOST_BIN: process.env.ROVAI_HOST_BIN ?? join(root, 'target/debug/rovai-host') }
  delete env.ELECTRON_RUN_AS_NODE
  console.log(JSON.stringify({ channel: 'automatic_acceptance', userData: profile, skillLibraryRoot: join(profile, 'managed-skill-library'), runtime: false }))
  let browser, blocker
  const launch = async () => {
    browser = await launchAcceptanceBrowser({ executable: electron, args: [root, '--user-data-dir=' + profile, '--remote-debugging-port=0'], env })
    await browser.wait('Boolean(window.rovai?.hostWeb)')
    await browser.wait("window.rovai.supervisor.getSnapshot().then(s => s.fullCoreState === 'ready')", 35000)
    assert.equal(await browser.evaluate("window.rovai.request('app.info', {}).then(s => s.dataDir)"), profile)
    await browser.evaluate("window.rovai.generalPreferences.setInterfaceLanguagePreference('zh-CN')")
  }
  const openSettings = async () => {
    await browser.send('Emulation.setFocusEmulationEnabled', { enabled: true })
    await browser.send('Page.bringToFront')
    await browser.wait('Boolean(document.querySelector(".settings-sidebar-menu, .navigation-resize-handle:not([aria-disabled=true])"))')
    if (!await browser.evaluate('Boolean(document.querySelector(".settings-sidebar-menu"))')) {
      await browser.evaluate('document.querySelector(".sidebar-settings-main").click()')
    }
    const remoteSection = '[...document.querySelectorAll(".settings-sidebar-menu button")].find(e => e.textContent.trim() === "远程连接")'
    await browser.wait('Boolean(' + remoteSection + ')')
    await browser.evaluate(remoteSection + '.click()')
    await browser.wait(portField + ' && !' + portField + '.disabled')
  }
  const enterPort = async value => {
    await browser.click(portField)
    await browser.evaluate(portField + '.select()')
    await browser.send('Input.insertText', { text: String(value) })
    await browser.evaluate(portField + '.blur()')
  }
  const capture = async state => {
    for (const theme of ['day', 'night']) {
      await browser.evaluate('window.rovai.appearance.setPreference(' + JSON.stringify(theme) + ')')
      await browser.wait('document.documentElement.dataset.theme === ' + JSON.stringify(theme))
      await browser.capture(join(output, 'desktop-remote-' + state + '-' + theme + '.png'))
    }
  }
  try {
    await launch()
    await openSettings()
    assert.equal(await browser.evaluate(autoStart + '.checked'), false)
    assert.equal(await browser.evaluate(portField + '.value'), '8766')
    await enterPort(65536)
    await browser.wait('Boolean(document.querySelector("#remote-port-error"))')
    assert.equal(await browser.evaluate('window.rovai.hostWeb.status().then(s => s.remoteAccess.port)'), 8766)

    const first = await reservePort()
    blocker = await reservePort()
    await first.close()
    await enterPort(first.port)
    await browser.wait('window.rovai.hostWeb.status().then(s => s.remoteAccess.port === ' + first.port + ')')
    await browser.click(toggle)
    await browser.wait(toggle + '.checked && !' + toggle + '.disabled')
    await enterPort(blocker.port)
    await browser.click(autoStart)
    await browser.wait('window.rovai.hostWeb.status().then(s => s.remoteAccess.autoStart && s.remoteAccess.port === ' + blocker.port + ')')
    assert.equal(await browser.evaluate('window.rovai.hostWeb.status().then(s => s.listen)'), '0.0.0.0:' + first.port)
    await capture('enabled-autostart')
    await browser.click(toggle)
    await browser.wait('!' + toggle + '.checked && !' + toggle + '.disabled')
    await capture('stopped-autostart')
    await browser.close()
    browser = null

    await launch()
    await openSettings()
    await browser.wait('Boolean(document.querySelector("#remote-recovery-error")?.textContent)')
    assert.match(await browser.evaluate('document.querySelector("#remote-recovery-error").textContent'), /端口已被占用/)
    assert.equal(await browser.evaluate(autoStart + '.checked'), true)
    assert.equal(await browser.evaluate(portField + '.value'), String(blocker.port))
    await capture('startup-failed')
    const retryPort = blocker.port
    await blocker.close()
    blocker = null
    await browser.click(toggle)
    await browser.wait(toggle + '.checked && !' + toggle + '.disabled && !document.querySelector("#remote-recovery-error")')
    assert.equal(await browser.evaluate('window.rovai.hostWeb.status().then(s => s.listen)'), '0.0.0.0:' + retryPort)
    await browser.click(toggle)
    await browser.wait('!' + toggle + '.checked && !' + toggle + '.disabled')
    assert.deepEqual(browser.errors, [])
  } finally {
    if (blocker) await blocker.close()
    if (browser) await browser.close()
    await removeEphemeralRuntimeCampFilesRoot(profile, { temporaryDirectory: fixture })
    await rm(fixture, { recursive: true, force: true })
  }
})

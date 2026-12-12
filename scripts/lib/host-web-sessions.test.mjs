import assert from 'node:assert/strict'
import { access, mkdtemp, mkdir, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { launchHost, within } from './host-test-client.mjs'
import { composerDraftStoragePrefix, connectCdp, storedComposerDraftExpression } from './desktop-cdp.mjs'
import { acceptancePage, launchAcceptanceBrowser } from './host-web-browser.mjs'
import { coreDataDirectoryArguments, removeEphemeralRuntimeCampFilesRoot } from './runtime-camp-files-root.mjs'

const repository = resolve(import.meta.dirname, '../..')
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
// Owns actual tab close/reopen + durable browser auth + Host capacity. Lower
// layers cannot prove that production pages release their SSE/request ownership.
test('Web tab isolation, session capacity and persistent login', { timeout: 180_000 }, async t => {
  if (process.platform !== 'darwin' || !await access(chrome).then(() => true, () => false)) { t.skip('Requires macOS Chrome'); return }
  const fixture = await realpath(await mkdtemp(join(tmpdir(), 'rovai-session-tabs-')))
  const data = join(fixture, 'core'), profile = join(fixture, 'chrome')
  const output = process.env.ROVAI_SESSION_OUTPUT ?? join(fixture, 'evidence')
  await mkdir(output, { recursive: true })
  console.log(JSON.stringify({ channel: 'automatic_acceptance', dataDir: data, skillLibraryRoot: join(data, 'skills'), mcpConfigPath: join(data, 'mcp.json'), profile, runtime: false }))
  const host = launchHost(process.env.ROVAI_HOST_BIN ?? join(repository, 'target/debug/rovai-host'), [
    ...coreDataDirectoryArguments(data), '--skill-library-root', join(data, 'skills'), '--mcp-config-path', join(data, 'mcp.json')
  ], { cwd: repository })
  const launch = () => launchAcceptanceBrowser({ executable: chrome, args: ['--headless=new', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'] })
  const ready = `document.querySelector('.camp-nav-open') && !document.querySelector('.web-login-overlay')`
  const identity = `JSON.parse(sessionStorage.getItem('rovai.web.session.v1')).editor.clientId`
  const composer = `document.querySelector('#camp-message')`
  const openCamp = async page => {
    await page.send('Page.bringToFront')
    await page.click(`document.querySelector('.camp-nav-open')`)
    await page.wait(`${composer}?.getAttribute('contenteditable')==='true'`)
  }
  let browser, second
  try {
    await within(host.ready)
    const [member] = await host.request('members.list')
    const created = await host.request('camps.create', { commandId: crypto.randomUUID(), name: 'Session capacity', workspace: null, memberAgentIds: [member.agentId], defaultLeadAgentId: member.agentId, collaborationMode: 'peer' })
    const web = await host.request('host.web.start', { listen: '127.0.0.1:0', uiDirectory: process.env.ROVAI_WEB_UI ?? join(repository, 'out/web') })
    browser = await launch()
    await browser.send('Page.navigate', { url: web.origin })
    await browser.wait(`document.querySelector('#administrator-token')!==null`)
    await browser.click(`document.querySelector('#administrator-token')`)
    await browser.send('Input.insertText', { text: web.administratorToken })
    await browser.click(`document.querySelector('.web-login button[type=submit]')`)
    await browser.wait(ready)
    await openCamp(browser)
    const firstId = await browser.evaluate(identity)
    const typeDraft = async (page, text) => {
      await page.evaluate(`${composer}.focus()`)
      await page.send('Input.insertText', { text })
      await page.wait(`JSON.parse(${storedComposerDraftExpression(created.payload.threadId)})?.body === ${JSON.stringify(text)}`)
    }
    await t.test('the first tab persists its draft locally', () => typeDraft(browser, '常驻标签 A 的草稿'))
    await t.test('a duplicated tab releases its copy without clearing the source draft', async () => {
      const draft = storedComposerDraftExpression(created.payload.threadId)
      const source = await browser.evaluate(draft)
      assert.ok(source)
      // Like Duplicate Tab, window.open starts with the opener's sessionStorage.
      await browser.send('Runtime.evaluate', { expression: 'window.copiedTab = window.open(); true', userGesture: true })
      try {
        const hasCopy = `Object.values(window.copiedTab.sessionStorage).includes(${JSON.stringify(source)})`
        assert.equal(await browser.evaluate(hasCopy), true)
        await browser.evaluate('window.copiedTab.location.href = location.href')
        await browser.wait(`(() => {
          const id = JSON.parse(window.copiedTab.sessionStorage.getItem('rovai.web.session.v1'))?.editor.clientId
          return id && id !== ${JSON.stringify(firstId)}
        })()`)
        assert.equal(await browser.evaluate(hasCopy), false)
        assert.equal(await browser.evaluate(draft), source)
      } finally { await browser.evaluate('window.copiedTab?.close()') }
    })
    const newPage = async () => {
      const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', background: true })
      const cdp = await connectCdp(`ws://127.0.0.1:${browser.port}/devtools/page/${targetId}`, { timeoutMs: 20_000 })
      const page = acceptancePage(cdp)
      await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 920, deviceScaleFactor: 1, mobile: false })
      await page.send('Page.navigate', { url: web.origin })
      return { ...page, async close() {
        try { await browser.send('Target.closeTarget', { targetId }) } finally { cdp.close() }
      } }
    }
    second = await newPage(); await second.wait(ready); await openCamp(second)
    const secondId = await second.evaluate(identity)
    assert.notEqual(secondId, firstId)
    await t.test('a second editor starts empty and saves its own draft', async () => {
      assert.equal(await second.evaluate(`${composer}.textContent`), '')
      await typeDraft(second, '常驻标签 B 的草稿')
    })

    const inherited = []
    await t.test('40 newly opened tabs get fresh editors within the Host limit', async () => {
      const seen = new Set([firstId, secondId])
      for (let index = 0; index < 40; index++) {
        const page = await newPage()
        try {
          await page.wait(ready); await openCamp(page)
          const id = await page.evaluate(identity)
          assert.equal(seen.has(id), false, `reopen ${index}: fresh editor`); seen.add(id)
          if (await page.evaluate(`${composer}.textContent`)) inherited.push(index)
          assert.ok((await host.request('host.web.status')).sessions <= 32)
        } finally { await page.close() }
      }
      assert.equal((await host.request('host.web.status')).sessions, 32)
    })
    await t.test('no new editor inherits a draft', () => assert.deepEqual(inherited, []))
    for (const [page, id, draft] of [[browser, firstId, '常驻标签 A 的草稿'], [second, secondId, '常驻标签 B 的草稿']]) {
      await t.test(`refresh restores ${draft} under the same editor`, async () => {
        const before = await page.evaluate('performance.timeOrigin')
        await page.send('Page.reload')
        await page.wait(`performance.timeOrigin !== ${before} && (${ready})`)
        await openCamp(page)
        assert.equal(await page.evaluate(identity), id)
        await page.wait(`${composer}?.textContent===${JSON.stringify(draft)}`)
      })
    }
    await browser.capture(join(output, 'active-tab-after-40-reopens.png'))
    const threadId = created.payload.threadId
    const original = await browser.evaluate(storedComposerDraftExpression(threadId))
    await second.close(); second = undefined
    await browser.close(); browser = await launch()
    await browser.send('Page.navigate', { url: web.origin })
    await t.test('reopening the browser retains login without inheriting an editor', async () => {
      await browser.wait(ready); await openCamp(browser)
      assert.equal(browser.responses.some(response => response.path === '/api/v1/login'), false)
      assert.equal((await host.request('host.web.status')).sessions, 32)
      assert.equal(await browser.evaluate(`${composer}.textContent`), '')
    })
    await t.test('legacy drafts stay intact until explicitly restored to this tab', async () => {
      assert.ok(original)
      const key = JSON.stringify(composerDraftStoragePrefix + threadId)
      await browser.evaluate(`localStorage.setItem(${key}, ${JSON.stringify(original)})`)
      for (const accept of [false, true]) {
        await browser.send('Page.reload')
        const label = accept ? '恢复到当前标签页' : '暂不恢复'
        const choice = `[...document.querySelectorAll('.app-dialog button')].find(b => b.textContent.trim() === '${label}')`
        await browser.wait(`Boolean(${choice})`)
        await browser.click(choice)
        await browser.wait(ready); await openCamp(browser)
        assert.equal(await browser.evaluate(`localStorage.getItem(${key})`), accept ? null : original)
        if (accept) await browser.wait(`${composer}?.textContent === '常驻标签 A 的草稿'`)
        else assert.equal(await browser.evaluate(`${composer}.textContent`), '')
      }
    })
    assert.deepEqual(browser.errors, [])
    t.after(async () => {
      if (!t.passed) return
      await writeFile(join(output, 'validation.json'), JSON.stringify({
        passed: true, sequentialTabClosesAndReopens: 40, persistentBrowserReopen: true,
        activeTabsRetainSessionsAndDrafts: 2, freshEditorsWithoutInheritedDrafts: true,
        legacyDraftRestored: true, finalSessionCount: 32, runtime: false, platform: 'macOS Chrome', fixture
      }, null, 2) + '\n')
    })
  } finally {
    await second?.close(); await browser?.close(); await host.close()
    await removeEphemeralRuntimeCampFilesRoot(data, { temporaryDirectory: fixture })
  }
})

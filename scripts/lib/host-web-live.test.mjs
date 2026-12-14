import assert from 'node:assert/strict'
import { mkdir, writeFile, readFile, realpath, mkdtemp, rm, access } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import test from 'node:test'
import { createServer } from 'node:net'
import { admitElectronIntegrationTest } from './electron-sandbox-capability.mjs'
import { removeEphemeralRuntimeCampFilesRoot } from './runtime-camp-files-root.mjs'
import { DatabaseSync } from 'node:sqlite'
import { preserveClipboard } from './desktop-acceptance.mjs'
import { composerDraftExpression } from './desktop-cdp.mjs'
import electron from 'electron'
import { launchAcceptanceBrowser, pause } from './host-web-browser.mjs'
import { exerciseBrowserManagement } from './host-web-management-ui.mjs'
const root = resolve(import.meta.dirname, '../..')
const chrome = process.env.ROVAI_REVIEW_CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
// Owns the real native entry + browser shared-page seam. The component fixture
// cannot detect bootstrap/reauth remounts or IPC/HTTP editor ownership mistakes.
// Seed records without execution. A separate smoke exercises Runtime and approval.
test('actual Desktop and browser share Camp geometry while three drafts and reauthentication stay independent', { timeout: 240_000 }, async t => {
  if (process.platform !== 'darwin') { t.skip('This native Desktop acceptance currently requires macOS; no other platform qualification claimed.'); return }
  try { await access(chrome) } catch { t.skip('A local Chrome binary is required for actual browser acceptance.'); return }
  if (!admitElectronIntegrationTest(t)) return
  const fixture = await realpath(await mkdtemp(join(tmpdir(), 'rovai-real-desktop-web-')))
  const output = process.env.ROVAI_HOST_WEB_LIVE_OUTPUT ?? fixture
  await mkdir(output, { recursive: true })
  const userData = join(fixture, 'user-data'); await mkdir(userData, { mode: 0o700 })
  console.log(JSON.stringify({ channel: 'automatic_acceptance', fixture, userData, skills: join(userData, 'managed-skill-library') }))
  let desktop, web, second
  let stage = 'native startup'
  try {
    desktop = await launchBrowser('desktop', userData)
    await desktop.wait(`Boolean(window.rovai?.request)`)
    await desktop.wait(`window.rovai.supervisor.getSnapshot().then(s=>s.fullCoreState==='ready')`)
    const request = (method, params = {}) => desktop.evaluate(`window.rovai.request(${JSON.stringify(method)},${JSON.stringify(params)})`)
    const info = await request('app.info'); assert.ok(info.dataDir.startsWith(userData)); console.log(JSON.stringify({ stage: 'desktop-ready', data: info.dataDir }))
    stage = 'native onboarding'
    await desktop.evaluate(`(async()=>{const api=window.rovai.onboarding;let s=await api.get();if(s.status==='uninitialized')s=await api.showWelcome();if(s.status==='in_progress'&&s.step==='welcome')s=await api.completeWelcome();if(s.status==='in_progress'&&s.step==='member'){await api.selectMember('luoke');s=await api.completeMemberSelection()}if(s.status==='in_progress'&&s.step==='runtime')s=await api.deferRuntimeSetup();return s.status})()`)
    await desktop.evaluate(`window.__beforeAcceptanceReload=true`)
    await desktop.send('Page.reload')
    await desktop.wait(`window.__beforeAcceptanceReload!==true && document.querySelector('.unified-sidebar')!==null`)
    stage = 'seed shared Camp'
    await desktop.evaluate(`window.rovai.appearance.setPreference('day')`)
    const profiles = await request('members.list')
    const projectPath = join(fixture, 'owner-project'); await mkdir(projectPath)
    await writeFile(join(projectPath, 'guide.md'), '# Images\n\n![Inline fixture](./inline.png)\n\n[Child guide](./child.md#details)')
    await writeFile(join(projectPath, 'child.md'), '# Details\n\nCHILD_GUIDE_MARKER')
    await writeFile(join(projectPath, 'inline.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==', 'base64'))
    const projectWorkspace = { projectPath, name: 'owner-project' } // Fixture path; actual browser inspection below uses HTTP/Core.
    const createThread = async (name, activationState) => {
      const created = await request('threads.create', {
        commandId: crypto.randomUUID(), name, workspace: projectWorkspace, activationState,
        memberAgentIds: [profiles[0].agentId], defaultLeadAgentId: profiles[0].agentId, collaborationMode: 'peer'
      })
      assert.equal(created.status, 'applied', JSON.stringify(created))
      return created.payload.threadId
    }
    const sendRecord = async (threadId, text) => {
      const { commandResult } = await request('thread.messages.send', {
        commandId: crypto.randomUUID(), threadId, execution: null,
        content: { version: 2, segments: [{ kind: 'text', text }] },
        sourceAttachments: [], quotes: [], replyToThreadMessageId: null
      })
      assert.equal(commandResult?.status, 'applied', JSON.stringify(commandResult))
    }
    const threadId = await createThread('Desktop and Web live parity', 'active')
    for (let i = 1; i <= 8; i++) {
      await sendRecord(threadId, `Controlled Host record ${i}.\n\n**Shared production Camp** preserves message structure and reading position.\n\n\`commandId\` belongs to Rust Host.\n\n${i === 1 ? '[Preview guide](./guide.md#images)' : ''}`)
    }
    const choose = async browser => {
      console.log(JSON.stringify({ stage: 'show acceptance surface', surface: browser === desktop ? 'desktop' : 'browser', visibility: await browser.evaluate('document.visibilityState') }))
      // macOS occlusion can keep a CDP-controlled native window hidden even
      // after bringToFront. Use the existing acceptance focus emulation so this
      // shared-page test does not depend on other windows' OS focus.
      if (browser === desktop) await browser.send('Emulation.setFocusEmulationEnabled', { enabled: true })
      await browser.send('Page.bringToFront')
      await browser.wait(`document.visibilityState==='visible'`)
      await browser.wait(`document.body.innerText.includes('Desktop and Web live parity')`)
      await browser.click(`[...document.querySelectorAll('button')].find(e=>e.textContent.includes('Desktop and Web live parity'))`)
      await browser.wait(`document.querySelector('[contenteditable=true]') !== null`)
    }
    await choose(desktop)
    stage = 'start Web and login'
    await desktop.click(`document.querySelector('.sidebar-settings-main')`)
    await desktop.click(`[...document.querySelectorAll('.settings-sidebar-menu button')].find(e=>e.textContent.trim()==='远程连接')`)
    await desktop.wait(`document.querySelector('[aria-label="远程访问"]:not(:disabled)')!==null`)
    await desktop.wait(`document.querySelector('#remote-token')?.value.length===64`)
    const initialToken = await desktop.evaluate(`document.querySelector('#remote-token').value`)
    const selectAvailablePort = async () => {
      const probe = createServer(socket => socket.destroy())
      await new Promise((resolve, reject) => probe.once('error', reject).listen(0, '0.0.0.0', resolve))
      const { port } = probe.address()
      try {
        const field = `document.querySelector('#remote-port')`
        await desktop.click(field)
        await desktop.evaluate(`${field}.select()`)
        await desktop.send('Input.insertText', { text: String(port) })
        await desktop.evaluate(`${field}.blur()`)
        await desktop.wait(`window.rovai.hostWeb.status().then(s => s.remoteAccess.port === ${port})`)
        return port
      } finally { await new Promise(resolve => probe.close(resolve)) }
    }
    const port = await selectAvailablePort()
    await desktop.click(`document.querySelector('[aria-label="远程访问"]')`)
    await desktop.wait(`document.querySelector('#remote-enabled').checked && !document.querySelector('#remote-enabled').disabled`)
    let started = { ...await desktop.evaluate(`window.rovai.hostWeb.status()`), ...await desktop.evaluate(`window.rovai.hostWeb.token()`) }
    assert.equal(started.listen, `0.0.0.0:${port}`)
    assert.equal(started.administratorToken, initialToken)
    assert.equal(await desktop.evaluate(`document.querySelectorAll('.remote-token-actions button').length`), 2)
    const nextPort = await selectAvailablePort()
    assert.equal((await desktop.evaluate(`window.rovai.hostWeb.status()`)).listen, started.listen, 'editing the port must not restart the listener')
    assert.equal((await desktop.evaluate(`window.rovai.hostWeb.token()`)).administratorToken, started.administratorToken)
    await desktop.click(`document.querySelector('#remote-enabled')`)
    assert.equal(await desktop.evaluate(`document.querySelector('[role=dialog]')===null`), true)
    await desktop.wait(`!document.querySelector('#remote-enabled').checked && !document.querySelector('#remote-enabled').disabled`)
    assert.equal(await desktop.evaluate(`document.querySelector('#remote-token').value`), initialToken)
    const checkCopy = async (label, value) => {
      const button = `document.querySelector('button[aria-label="${label}"]')`
      const clipboard = await preserveClipboard()
      try {
        await clipboard.write(value, async () => {
          await desktop.click(button)
          await desktop.wait(`${button}.title === '已复制'`)
        })
      } finally { await clipboard.restore() }
    }
    await checkCopy('复制登录 Token', initialToken)
    await desktop.capture(join(output, 'desktop-remote-stopped.png'))
    assert.ok((await request('app.info')).dataDir)
    await desktop.click(`document.querySelector('#remote-enabled')`)
    await desktop.wait(`document.querySelector('#remote-enabled').checked && !document.querySelector('#remote-enabled').disabled`)
    started = { ...await desktop.evaluate(`window.rovai.hostWeb.status()`), ...await desktop.evaluate(`window.rovai.hostWeb.token()`) }
    assert.equal(started.administratorToken, initialToken)
    assert.equal(started.listen, `0.0.0.0:${nextPort}`)
    assert.equal(await desktop.evaluate(`document.querySelector('#remote-port').value`), String(nextPort))
    assert.ok(started.addresses.length > 0)
    const address = await desktop.evaluate(`document.querySelector('.remote-connection-address[aria-label="远程地址"]').dataset.address`)
    assert.ok(address)
    await checkCopy('复制远程地址', address)
    await checkCopy('复制登录 Token', initialToken)
    assert.equal(await desktop.evaluate(`document.querySelector('.remote-feedback')===null`), true, 'successful copy uses the icon without a page notice')
    await desktop.capture(join(output, 'desktop-remote-enabled.png'))
    await desktop.click(`document.querySelector('.settings-sidebar-back')`)
    await choose(desktop)
    const login = async (browser, token) => { await browser.wait(`document.querySelector('#administrator-token') !== null`); await browser.click(`document.querySelector('#administrator-token')`); await browser.send('Input.insertText', { text: token }); await browser.click(`document.querySelector('.web-login button[type=submit]')`); await browser.wait(`document.querySelector('.web-login-overlay') === null`) }
    web = await launchBrowser('web', join(fixture, 'chrome-a')); await web.send('Page.navigate', { url: started.origin }); await login(web, started.administratorToken)
    stage = 'Owner opens a Host directory without preauthorization'
    await web.wait(`[...document.querySelectorAll('[aria-label="选择工作目录"]')].some(element=>element.getClientRects().length>0 && !element.disabled)`)
    await web.click(`[...document.querySelectorAll('[aria-label="选择工作目录"]')].find(element=>element.getClientRects().length>0 && !element.disabled)`)
    await web.wait(`document.querySelector('[aria-label="输入完整路径"]:not(:disabled)')!==null`)
    await web.click(`document.querySelector('[aria-label="输入完整路径"]')`)
    await web.wait(`document.querySelector('#host-workspace-path')!==null && !document.querySelector('.web-workspace-list[aria-busy=true]')`)
    await web.click(`document.querySelector('#host-workspace-path')`); await web.evaluate(`document.querySelector('#host-workspace-path').select()`); await web.send('Input.insertText', { text: projectPath })
    await web.click(`[...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='前往')`)
    await web.wait(`document.querySelector('[role=dialog] .primary-button:not(:disabled)')!==null`)
    await web.capture(join(output, 'web-host-directory-picker.png'))
    await web.click(`document.querySelector('[role=dialog] .primary-button')`)
    await web.wait(`document.querySelector('.web-workspace-picker')===null`)
    await choose(web)
    stage = 'shared geometry and settings'
    await pause(1200)
    const geometry = async browser => browser.evaluate(`({viewport:[innerWidth,innerHeight],sidebar:document.querySelector('.unified-sidebar').getBoundingClientRect().width,header:document.querySelector('.camp-topbar')?.getBoundingClientRect().height,composer:document.querySelector('[contenteditable=true]').getBoundingClientRect().width})`)
    assert.deepEqual(await geometry(desktop), await geometry(web)); assert.equal((await geometry(web)).sidebar, 270); assert.equal((await geometry(web)).header, 38)
    await desktop.capture(join(output, 'desktop-day.png')); await web.capture(join(output, 'web-day.png'))
    await desktop.evaluate(`window.rovai.appearance.setPreference('night')`); await web.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] }); await pause(400)
    await desktop.capture(join(output, 'desktop-night.png')); await web.capture(join(output, 'web-night.png'))
    // The main merge must reach the actual browser, including native capability
    // differences. This path catches accidental window.rovai access in settings.
    await web.click(`document.querySelector('.sidebar-settings-main')`)
    await web.wait(`document.querySelector('[aria-label="启用世界地图"]:not(:disabled)') !== null`)
    assert.equal(await web.evaluate(`document.querySelector('#general-window-heading') === null`), true)
    assert.equal(await web.evaluate(`document.querySelector('#host-web-heading') === null`), true)
    await web.click(`document.querySelector('[aria-label="启用世界地图"]')`)
    await web.wait(`document.querySelector('[aria-label="启用世界地图"]').checked && !document.querySelector('[aria-label="启用世界地图"]').disabled`)
    assert.equal(await desktop.evaluate(`window.rovai.generalPreferences.get().then(s=>s.worldMapEnabled)`), false, 'browser preference does not modify Desktop')
    await web.capture(join(output, 'web-general-night.png'))
    for (const selector of ['#general-memory-enabled', '#general-task-enabled']) {
      const toggle = `document.querySelector('${selector}')`
      await web.wait(`${toggle}?.disabled === false`)
      if (!await web.evaluate(`${toggle}.checked`)) await web.click(toggle)
      await web.wait(`${toggle}.checked && !${toggle}.disabled`)
    }
    await web.click(`[...document.querySelectorAll('.settings-sidebar-menu button')].find(e=>e.textContent.trim()==='外观')`)
    await web.wait(`document.querySelector('.appearance-settings-page') !== null`)
    assert.equal(await web.evaluate(`document.querySelector('#appearance-zoom') === null`), true)
    assert.match(await web.evaluate('document.body.innerText'), /使用浏览器菜单或快捷键/)
    await web.capture(join(output, 'web-appearance-night.png'))
    const downloadDirectory = join(fixture, 'browser-downloads'); await mkdir(downloadDirectory)
    await web.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDirectory })
    stage = 'shared management settings through HTTP'
    const settings = async label => web.click(`[...document.querySelectorAll('.settings-sidebar-menu button')].find(e=>e.textContent.trim()===${JSON.stringify(label)})`)
    await settings('提醒')
    await web.wait(`document.querySelector('[data-notification-preference="headsUpEnabled"]:not(:disabled)')!==null`)
    const priorPreference = await request('notifications.preference.get')
    await web.click(`document.querySelector('[data-notification-preference="headsUpEnabled"]')`)
    await web.wait(`document.querySelector('[data-notification-preference="headsUpEnabled"]').checked===${!priorPreference.headsUpEnabled} && document.querySelector('[data-notification-preference="headsUpEnabled"]').getAttribute('aria-disabled')!=='true'`)
    assert.equal((await request('notifications.preference.get')).headsUpEnabled, !priorPreference.headsUpEnabled)
    await web.capture(join(output, 'web-notifications-night.png'))
    await settings('运行监控')
    await web.wait(`document.querySelector('.monitoring-state.is-empty')!==null`)
    await web.click(`[...document.querySelectorAll('.runtime-monitoring button')].find(e=>e.textContent==='导出 JSON')`)
    await web.wait(`document.querySelector('.monitoring-export-notice')?.textContent.includes('下载已开始')`)
    await settings('诊断与修复')
    await web.wait(`document.querySelector('#diagnostics-summary-title')!==null`)
    await web.click(`[...document.querySelectorAll('.diagnostics-center button')].find(e=>e.textContent==='导出诊断')`)
    await web.wait(`document.querySelector('.diagnostics-notice')?.textContent.includes('诊断 JSON 已导出')`)
    assert.equal(await web.evaluate(`document.querySelector('.diagnostics-notice button.quiet-button')===null`), true, 'browser export has no native file manager control')
    await web.capture(join(output, 'web-diagnostics-night.png'))
    for (const file of ['rovai-diagnostics.json', 'rovai-runtime-monitoring.json']) {
      for (let attempt = 0; attempt < 50; attempt++) { try { await access(join(downloadDirectory, file)); break } catch { await pause(100) } }
      const downloaded = JSON.parse(await readFile(join(downloadDirectory, file), 'utf8'))
      if (file === 'rovai-diagnostics.json') assert.equal(downloaded.format, 'rovai-diagnostics-v5')
      else assert.ok(downloaded.exportedAt)
    }
    await settings('渠道')
    await web.wait(`document.querySelector('.channel-settings')?.textContent.includes('渠道由运行此服务的 Rovai Desktop 管理')`)
    assert.equal(await web.evaluate(`window.rovai===undefined`), true)
    let managementPassed = false
    await t.test('shared browser management writes are visible to Desktop', async () => {
      await settings('记忆')
      await exerciseBrowserManagement({ web, read: request, fixture, threadId, openCamp: () => choose(web), capture: name => web.capture(join(output, name)) })
      managementPassed = true
    })
    if (!managementPassed) {
      await web.capture(join(output, 'web-management-failure.png'))
      const before = await web.evaluate('performance.timeOrigin')
      await web.send('Page.reload')
      await web.wait(`performance.timeOrigin !== ${before} && Boolean(document.querySelector('.camp-nav-open'))`)
    }
    await choose(web)
    await web.wait(`document.querySelector('[contenteditable=true]') !== null`)
    stage = 'Web relative Markdown image and child file'
    await web.click(`[...document.querySelectorAll('.message-file-reference, .markdown-file-reference')].find(e=>e.textContent.includes('Preview guide'))`)
    await web.wait(`document.querySelector('.file-preview-markdown img')?.naturalWidth===1`)
    await web.click(`[...document.querySelectorAll('.file-preview-markdown .markdown-file-reference')].find(e=>e.textContent.includes('Child guide'))`)
    await web.wait(`[...document.querySelectorAll('.file-preview-markdown')].some(e=>e.getClientRects().length>0 && e.textContent.includes('CHILD_GUIDE_MARKER'))`)
    await web.click(`document.querySelector('[aria-label="关闭 child.md"]')`)
    await web.click(`document.querySelector('[aria-label="关闭 guide.md"]')`)
    stage = 'Web preview and final-line quote'
    const uploadPath = join(fixture, 'main-sync-preview.md')
    await writeFile(uploadPath, '# Main sync preview\n\nPREVIEW_SELECTION_ONLY\n\nThe last line stays inside the file.\n')
    await web.setFiles('.conversation-controls .composer-file-input', [uploadPath])
    await web.wait(`document.querySelector('.composer-attachment-card .attachment-open:not(:disabled)') !== null`)
    await web.click(`document.querySelector('.composer-attachment-card .attachment-open')`)
    await web.wait(`document.querySelector('.file-preview-markdown')?.innerText.includes('PREVIEW_SELECTION_ONLY')`)
    await web.click(`document.querySelector('.file-preview-markdown')`)
    await web.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 4 })
    await web.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 4 })
    const selected = await web.evaluate('getSelection().toString()')
    assert.match(selected, /PREVIEW_SELECTION_ONLY/)
    assert.doesNotMatch(selected, /Controlled Host record|设置与应用更新/)
    await web.capture(join(output, 'web-preview-select-all.png'))
    await web.click(`document.querySelector('[aria-label="收起文件预览"]')`)
    // Native final-line selection can end just outside the message body. Main's
    // clamping fix must survive the shared UI + authenticated quote mutation.
    await web.evaluate(`(()=>{const root=[...document.querySelectorAll('[data-message-quote-body]')].at(-1);root.scrollIntoView({block:'center'});const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let node,line;while(node=walker.nextNode())if(node.textContent.includes('commandId'))line=node;const range=document.createRange();range.setStart(line,line.textContent.indexOf('commandId'));range.setEndAfter(root);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);document.dispatchEvent(new Event('selectionchange'))})()`)
    await web.wait(`document.querySelector('.message-quote-selection-toolbar button') !== null`)
    await web.click(`document.querySelector('.message-quote-selection-toolbar button')`)
    await web.wait(`document.querySelector('.conversation-controls .message-quotes-trigger') !== null`)
    await web.click(`document.querySelector('.conversation-controls .message-quotes-trigger')`)
    await web.wait(`document.querySelector('.message-quote-full-text') !== null`)
    assert.equal(await web.evaluate(`document.querySelector('.message-quote-full-text').textContent.replaceAll('\`','').trim()`), 'commandId belongs to Rust Host.')
    await web.capture(join(output, 'web-last-line-quote.png'))
    await web.key('Escape')
    await web.wait(`document.querySelector('.message-quotes-popover')===null`)
    stage = 'independent drafts and reauthentication'
    const type = async (browser, text) => { stage = `${browser === desktop ? 'Desktop' : browser === web ? 'Web A' : 'Web B'} Composer input`; await browser.click(`document.querySelector('[contenteditable=true]')`); await browser.send('Input.insertText', { text }) }
    const desktopText = 'Desktop draft remains independent.'
    const webText = 'Browser A draft survives reauthentication.'
    const secondText = 'Browser B independent draft.'
    await type(desktop, desktopText)
    await type(web, webText)
    await web.evaluate(`window.__acceptedComposer=document.querySelector('#camp-message');true`)
    stage = 'second browser login'
    second = await launchBrowser('web', join(fixture, 'chrome-b'))
    await second.send('Page.navigate', { url: started.origin })
    await login(second, started.administratorToken)
    await choose(second)
    assert.equal(await second.evaluate(`document.querySelector('#camp-message').textContent`), '')
    await type(second, secondText)
    const readDraft = async (browser, expected, id = threadId) => {
      const draft = composerDraftExpression(id)
      await browser.wait(`${draft}.body === ${JSON.stringify(expected)}`)
      return browser.evaluate(draft)
    }
    const readGroupDrafts = () => Promise.all([
      readDraft(desktop, desktopText), readDraft(web, webText), readDraft(second, secondText)
    ])
    const drafts = await readGroupDrafts()
    assert.deepEqual(drafts.map(draft => draft.attachments.length), [0, 1, 0])
    assert.deepEqual(drafts.map(draft => draft.quotes.length), [0, 1, 0])
    stage = 'private browser editors and attachments'
    const privateFile = join(fixture, 'private-browser.md')
    await writeFile(privateFile, '# Private attachment\n\nPRIVATE_BROWSER_ATTACHMENT')
    await web.click(`document.querySelector('[data-detail="single-chat"]')`)
    await web.wait(`document.querySelector('.single-chat-composer textarea:not(:disabled)')!==null`)
    await web.click(`document.querySelector('.single-chat-composer textarea')`)
    await web.send('Input.insertText', { text: 'Browser A private unsent text.' })
    await web.setFiles('.single-chat-composer .composer-file-input', [privateFile])
    await web.wait(`document.querySelector('.single-chat-composer .attachment-open:not(:disabled)')!==null`)
    const privateConversationId = await web.evaluate(`document.querySelector('[data-single-chat-owner]').dataset.singleChatOwner`)
    assert.ok(privateConversationId)
    await second.click(`document.querySelector('[data-detail="single-chat"]')`)
    await second.wait(`document.querySelector('.single-chat-composer textarea:not(:disabled)')!==null`)
    await second.wait(`document.querySelector('[data-single-chat-owner]')?.dataset.singleChatOwner===${JSON.stringify(privateConversationId)}`)
    assert.equal(await second.evaluate(`document.querySelector('.single-chat-composer textarea').value`), '')
    assert.equal(await second.evaluate(`document.querySelectorAll('.single-chat-composer .attachment-card').length`), 0)
    await second.click(`document.querySelector('.single-chat-composer textarea')`)
    await second.send('Input.insertText', { text: 'Browser B private unsent text.' })
    await web.click(`document.querySelector('.single-chat-composer .attachment-open')`)
    await web.wait(`[...document.querySelectorAll('.file-preview-content')].some(e=>e.getClientRects().length>0 && e.innerText.includes('PRIVATE_BROWSER_ATTACHMENT'))`)
    await web.click(`document.querySelector('[aria-label="收起文件预览"]')`)
    await web.evaluate(`window.__privateComposer=document.querySelector('.single-chat-composer textarea'); true`)
    await web.capture(join(output, 'web-private-editor.png'))
    stage = 'token rotation and reauthentication'
    const rotated = await desktop.evaluate(`window.rovai.hostWeb.rotate()`); await login(web, rotated.administratorToken)
    assert.equal(await web.evaluate(`window.__privateComposer===document.querySelector('.single-chat-composer textarea')`), true)
    assert.equal(await web.evaluate(`document.querySelector('.single-chat-composer textarea').value`), 'Browser A private unsent text.')
    await web.wait(`document.querySelector('.single-chat-composer .attachment-open:not(:disabled)')!==null`)
    await login(second, rotated.administratorToken)
    assert.equal(await second.evaluate(`document.querySelector('.single-chat-composer textarea').value`), 'Browser B private unsent text.')
    assert.equal(await second.evaluate(`document.querySelectorAll('.single-chat-composer .attachment-card').length`), 0)
    await web.click(`document.querySelector('[aria-label="收起单聊"]')`)
    await second.click(`document.querySelector('[aria-label="收起单聊"]')`)
    assert.equal(await web.evaluate(`window.__acceptedComposer===document.querySelector('[contenteditable=true]')`), true)
    assert.equal(await web.evaluate(`document.querySelector('#camp-message').textContent`), webText)
    assert.deepEqual(await readGroupDrafts(), drafts)
    assert.equal(await web.evaluate('typeof window.rovai'), 'undefined')
    assert.deepEqual(desktop.errors, []); assert.deepEqual(web.errors, []); assert.deepEqual(second.errors, [])
    await web.capture(join(output, 'web-after-reauth.png'))
    stage = 'one-on-one queue return'
    const queueId = await createThread('Browser queue', 'pending')
    await sendRecord(queueId, 'Start a one-on-one thread.')
    await exerciseQueueReturn({ web, desktop, second, queueId, dataDir: info.dataDir, fixture, output, type, readDraft })
    assert.deepEqual(await readGroupDrafts(), drafts)
    assert.deepEqual(web.errors, [])
    const evidence = { stage: 'managed-desktop-web-passed', simulation: false, realRuntime: false, desktopFocusEmulated: true, threadId, geometry: await geometry(web), draftOwners: ['desktop', 'web', 'web'], sameComposerAfterReauth: true, nativeBridgeInBrowser: false,
      ownerModel: { desktopSettingsStart: true, pendingPortAppliesOnlyOnNextStart: true, stopWithoutConfirmation: true, copiedAddressAndToken: true, copyIconFeedbackWithoutPageNotice: true, tokenReadableBeforeStartAndAfterStop: true, tokenPreservedOnRestart: true, actualInterfaceAddress: true, nonLoopbackOrigin: !started.origin.includes('127.0.0.1'), directoryPickerWithoutPreauthorization: true, sameMachineBrowsers: true, secondPhysicalDevice: false },
      management: { notificationPreferenceSavedThroughUi: true, monitoringReadAndDownload: true, relativeMarkdownImageAndChild: true, diagnosticsReadAndDownload: true, channelNativeCapabilityExplicit: true, memoryCreateReviseRetire: true, automationCreateClose: true, mcpCreate: true, nativeSkillRead: true, toolboxAssignment: true, builtinAvatarAndManagedAvatarUpload: true, taskCreateUpdateCancel: true, privateDraftAndAttachmentIsolation: true, privateReauthenticationPreservesEditor: true },
      mainSync: { browserGeneralPreferences: true, nativeWindowControlsAbsent: true, browserZoomExplicit: true, previewSelectAllScoped: true, finalLineQuoteAccepted: true, pendingReturnScopedToCurrentClient: true, pendingReturnRequiresEmptyDraft: true, pendingAttachmentsAddedInComposer: true, pendingFixture: 'one needs_repair row in isolated database; no Runtime' } }
    await desktop.evaluate(`window.rovai.hostWeb.stop()`)
    assert.ok((await request('app.info')).dataDir)
    if (!managementPassed) return
    await writeFile(join(output, 'desktop-web-live.json'), JSON.stringify({ ...evidence, coreAliveAfterWebStop: true }, null, 2))
    console.log(JSON.stringify({ ...evidence, coreAliveAfterWebStop: true }))
  } catch (error) {
    if (web) await web.capture(join(output, 'web-failure.png')).catch(() => undefined)
    throw new Error(`Live acceptance at ${stage}: ${error.message}`, { cause: error })
  } finally {
    if (second) await second.close(); if (web) await web.close(); if (desktop) await desktop.close()
    if (process.env.ROVAI_KEEP_HOST_WEB_LIVE_FIXTURE !== '1') {
      await removeEphemeralRuntimeCampFilesRoot(userData, { temporaryDirectory: fixture })
      await rm(fixture, { recursive: true, force: true })
    }
  }
})
async function launchBrowser(surface, profile) {
  const env = { ...process.env, ROVAI_ALLOW_ISOLATED_INSTANCE: '1', ROVAI_HOST_BIN: process.env.ROVAI_HOST_BIN ?? join(root, 'target/debug/rovai-host') }
  if (surface === 'desktop') {
    env.HOME = join(profile, 'home')
    env.CODEX_HOME = join(env.HOME, '.codex')
    env.CLAUDE_CONFIG_DIR = join(env.HOME, '.claude')
    const skill = join(env.CODEX_HOME, 'skills', 'browser-fixture')
    await mkdir(skill, { recursive: true })
    await writeFile(join(skill, 'SKILL.md'), '---\nname: browser-fixture\ndescription: Isolated browser skill\n---\n\n# Browser skill content\n')
  }
  delete env.ELECTRON_RUN_AS_NODE
  const args = surface === 'web'
    ? ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank']
    : [root, `--user-data-dir=${profile}`, '--remote-debugging-port=0']
  return launchAcceptanceBrowser({ executable: surface === 'web' ? chrome : electron, args, env })
}

// Only the isolated Host receives this repair row. No execution is scheduled.
async function exerciseQueueReturn({ web, desktop, second, queueId, dataDir, fixture, output, type, readDraft }) {
  const pendingId = crypto.randomUUID()
  const text = 'Pending input returned to Browser A.'
  const db = new DatabaseSync(join(dataDir, 'rovai.sqlite'))
  try {
    const payload = { content: [{ kind: 'text', text }], reply_to_message_id: null, execution: null }
    db.prepare(`insert into single_chat_pending_input(id,thread_id,enqueue_sequence,user_id,state,body,
      thread_payload_json,last_attempt_error_code,created_at,updated_at)
      values(?,?,1,'local_user','needs_repair',?,?,'attachment_missing',?,?)`)
      .run(pendingId, queueId, text, JSON.stringify(payload), new Date().toISOString(), new Date().toISOString())
    const entry = `document.querySelector('.camp-nav-row[data-thread-id="${queueId}"] .camp-nav-open')`
    await web.wait(`Boolean(${entry})`)
    await web.click(entry)
    const edit = `document.querySelector('[data-pending-input="${pendingId}"] button[aria-label="编辑排队中的消息"]')`
    await web.wait(`${edit}?.disabled === false`)
    await type(web, 'x')
    await web.wait(`${edit}?.disabled === true`)
    await web.key('Backspace')
    await web.wait(`${edit}?.disabled === false`)
    await web.click(edit)
    await web.wait(`!${edit} && document.querySelector('#camp-message')?.textContent === ${JSON.stringify(text)}`)
    assert.equal(db.prepare('select 1 from single_chat_pending_input where id=?').get(pendingId), undefined)
  } finally { db.close() }
  const upload = join(fixture, 'pending-repair.txt')
  await writeFile(upload, 'Attached after returning to the ordinary Composer.\n')
  await web.setFiles('.conversation-controls .composer-file-input', [upload])
  await web.wait(`document.querySelector('.composer-attachment-card .attachment-open:not(:disabled)') !== null`)
  await web.wait(`${composerDraftExpression(queueId)}.attachments.length === 1`)
  await readDraft(web, text, queueId)
  for (const other of [desktop, second]) {
    const draft = await other.evaluate(composerDraftExpression(queueId))
    assert.equal(draft.body, '')
    assert.deepEqual(draft.attachments, [])
  }
  await web.capture(join(output, 'web-pending-return.png'))
}

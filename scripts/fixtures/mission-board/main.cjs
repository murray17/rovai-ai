const assert = require('node:assert/strict')
const { mkdirSync, writeFileSync } = require('node:fs')
const { dirname, isAbsolute, join } = require('node:path')
const { app, BrowserWindow } = require('electron')
const [renderer, userData, mode = 'standard'] = process.argv.slice(2)
let stage = 'startup'
assert(isAbsolute(renderer) && isAbsolute(userData))
mkdirSync(userData, { recursive: true })
app.setPath('userData', userData); app.setPath('sessionData', join(userData, 'session'))
// In-memory Renderer projections only. No Core, SQLite, Skill Library or Runtime.
app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: process.platform === 'linux', width: 1440, height: 920, useContentSize: true,
    ...(mode === 'archive' ? { titleBarStyle: 'hidden' } : {}),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false } })
  await window.loadFile(renderer, mode === 'large-diff'
    ? { query: { largeDiff: '1' } }
    : mode === 'project-archive' ? { query: { projectArchive: '1' } }
    : mode === 'editor-pointer' ? { query: { pointerCatalog: '1' } } : mode === 'team-source' ? { query: { missionTeams: '1' } } : undefined)
  const waitFor = async (expression, message, timeout = 6000) => {
    const deadline = Date.now() + timeout
    while (Date.now() < deadline) {
      if (await window.webContents.executeJavaScript(expression, true)) return
      await new Promise(resolve => setTimeout(resolve, 30))
    }
    throw new Error(message)
  }
  const pointFor = async selector => window.webContents.executeJavaScript(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)})
    if (!element) return null
    const bounds = element.getClientRects()[0] ?? element.getBoundingClientRect()
    return { x: Math.round(bounds.x + bounds.width / 2), y: Math.round(bounds.y + bounds.height / 2) }
  })()`, true)
  const click = async (selector, button = 'left') => {
    const point = await pointFor(selector)
    assert(point, `No pointer target for ${selector}`)
    const zoom = window.webContents.getZoomFactor()
    point.x = Math.round(point.x * zoom)
    point.y = Math.round(point.y * zoom)
    window.webContents.sendInputEvent({ type: 'mouseMove', ...point })
    window.webContents.sendInputEvent({ type: 'mouseDown', ...point, button, clickCount: 1 })
    window.webContents.sendInputEvent({ type: 'mouseUp', ...point, button, clickCount: 1 })
  }
  const wheel = async selector => {
    const point = await pointFor(selector)
    assert(point, `No wheel target for ${selector}`)
    await window.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseWheel', ...point, deltaX: 0, deltaY: 1000 })
  }
  const settle = () => window.webContents.executeJavaScript('new Promise(resolve => setTimeout(resolve, 250))', true)
  const capture = async name => {
    const inspector = window.webContents.debugger
    if (!inspector.isAttached()) inspector.attach('1.3')
    const { data } = await inspector.sendCommand('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(dirname(userData), name), Buffer.from(data, 'base64'))
  }
  if (mode === 'read-feedback') {
    const contents = window.webContents
    contents.debugger.attach('1.3')
    const cases = await require('./read-feedback.cjs')({
      load: (method) => window.loadFile(renderer, { query: { failRead: method } }),
      run: (expression) => contents.executeJavaScript(expression, true),
      waitFor,
      send: (method, params) => contents.debugger.sendCommand(method, params)
    })
    console.log(JSON.stringify({ ok: true, cases }))
    app.exit(0)
    return
  }
  if (mode === 'project-archive') {
    const run = expression => window.webContents.executeJavaScript(expression, true)
    const cases = await require('./project-archive.cjs')({ run, waitFor, click })
    console.log(JSON.stringify({ ok: true, cases }))
    app.exit(0)
    return
  }
  if (mode === 'archive') {
    const run = code => window.webContents.executeJavaScript(code, true)
    const card = '.mission-board-card[data-mission-id="mission-1"]'
    const editor = '.mission-drawer #camp-message'
    const qa = 'window.missionQA'
    const m = qa + '.items.find(m => m.missionId === "mission-1")'
    await waitFor('!!document.querySelector(' + JSON.stringify(card) + ')', 'Mission board did not load')
    await click(card)
    await waitFor('!!document.querySelector(' + JSON.stringify(editor) + ')', 'Mission editor did not open')
    const archiveOpenMission = async () => {
      // Keep the drawer's draft active while invoking its board card's command.
      await run(`document.querySelector(${JSON.stringify(card)}).dispatchEvent(new MouseEvent('contextmenu', {
        bubbles: true, cancelable: true, clientX: 300, clientY: 120
      }))`)
      await waitFor("!!document.querySelector('.mission-action-menu [data-navigation-icon=archive]')", 'Mission archive menu did not open')
      await click('.mission-action-menu [role=menuitem]:has([data-navigation-icon=archive])')
    }
    const archiveToast = '.app-toast:not(.is-success):has(.app-toast-glyph [data-navigation-icon=archive])'
    const restoredView = '.app-toast.is-success[role=status]:has(.app-toast-glyph svg circle + path) > .app-toast-action'
    const toastAction = n => `${archiveToast} > .app-toast-action:nth-of-type(${n})`
    assert.equal(await run("!!document.querySelector('.mission-card-archive, .mission-drawer .mission-header-action[title=归档]')"), false)
    assert.equal(await run("!!document.querySelector('.mission-drawer .mission-activity-entry')"), true)
    await click('.mission-drawer [aria-label="关闭使命抽屉"]')
    await waitFor("!document.querySelector('.mission-drawer')", 'Mission drawer did not close')
    await run(qa + '.holdThreadOpen()')
    await click(card)
    await waitFor("!!document.querySelector('.mission-drawer [data-message-id]')", 'Cached messages must render before Core returns the new projection')
    await run(qa + '.releaseThreadOpen()')
    await waitFor("document.getElementById('camp-message')?.isContentEditable", 'The authoritative open must enable the editor')
    await run("document.getElementById('camp-message').focus(); document.execCommand('insertText', false, '保留的使命草稿')")
    for (const [failure, reason] of [['transport', 'fixture connection lost'], ['rejected', '记录正在删除。']]) {
      await run(qa + '.failNextArchive(' + JSON.stringify(failure) + ')')
      await archiveOpenMission()
      await waitFor('document.body.textContent.includes(' + JSON.stringify('归档失败：' + reason) + ')', 'The archive error must name the operation and the cause: ' + failure)
      assert.equal(await run("document.body.textContent.includes('离开当前会话前未能完成输入操作')"), false)
      await waitFor("document.getElementById('camp-message')?.isContentEditable", 'Failed archive must return control to the editor')
      assert.equal(await run("document.getElementById('camp-message').textContent"), '保留的使命草稿')
      await click('.app-toast-close')
      await waitFor("!document.querySelector('.app-toast-message')", 'The error message should dismiss')
    }
    await archiveOpenMission()
    await waitFor("!document.getElementById('camp-message') && !document.querySelector(" + JSON.stringify(card) + ")", 'Archive did not return to board')
    assert.equal(await run(qa + ".calls.find(c => c.method === 'threads.archive').savedDraft"), '保留的使命草稿')
    await waitFor("document.querySelector('.app-toast-message')?.textContent === '已归档'", 'Archive toast did not appear')
    const measuredToast = await run(`(() => {
      const toast = document.querySelector(${JSON.stringify(archiveToast)})
      const style = getComputedStyle(toast)
      return { top: toast.getBoundingClientRect().top - document.querySelector('.app-shell').getBoundingClientRect().top,
        appRegion: style.getPropertyValue('-webkit-app-region'),
        buttons: [...toast.querySelectorAll('.app-toast-action')].map(button => button.textContent) }
    })()`)
    assert.deepEqual(measuredToast, { top: 58, appRegion: 'no-drag', buttons: ['撤销', '查看'] })
    await click(toastAction(1))
    await waitFor('!!document.querySelector(' + JSON.stringify(card) + ')', 'Native click on Undo did not restore the Mission card')
    await waitFor("document.querySelector('.app-toast-message')?.textContent === '已取消归档'", 'Undo did not show restoration feedback')
    await click(restoredView)
    await waitFor("document.getElementById('camp-message')?.textContent.includes('保留的使命草稿')", 'View from Undo did not open the restored Mission with its draft')
    await click('.mission-drawer [aria-label="关闭使命抽屉"]')
    await waitFor("!document.querySelector('.mission-drawer')", 'Mission drawer did not close after Undo')

    // A separate archived record with a later last-message time must appear below the just-archived target.
    await run(qa + '.setArchive(' + qa + '.items[0], true)')
    await click('.mission-view-trigger')
    await waitFor('document.querySelectorAll("[role=menuitemradio]").length === 2', 'The board/list view menu did not open')
    await click('[role=menuitemradio]:last-child')
    await waitFor("!!document.querySelector('.mission-list-cards')", 'List view did not open')
    assert.equal(await run("!!document.querySelector('.mission-list-cards .mission-card-archive')"), false)
    // Right-click a visible cell so the row's menu is positioned within the viewport.
    await click(card + ' .mission-card-open', 'right')
    await waitFor("!!document.querySelector('.mission-action-menu [data-navigation-icon=archive]')", 'Mission list archive menu did not open')
    const icons = await run(`[...document.querySelectorAll('.mission-action-menu > .compact-option')].map(item => ({
      label: item.querySelector('span:last-of-type')?.textContent.trim(),
      icon: item.firstElementChild.matches('svg, .mission-state-glyph')
    }))`)
    assert(icons.length >= 7 && icons.every(item => item.icon))
    const status = await run(`(() => {
      const icon = document.querySelector('.mission-action-menu .mission-state-glyph')
      return [icon.classList.contains('is-in_progress'), icon.getBoundingClientRect().width, getComputedStyle(icon).marginInlineStart, getComputedStyle(icon).marginInlineEnd]
    })()`)
    assert.deepEqual(status, [true, 14, '1px', '1px'])
    await click('.mission-action-menu [role=menuitem]:has([data-navigation-icon=archive])')
    await waitFor("document.querySelector('.app-toast-message')?.textContent === '已归档'", 'Archive toast did not appear from the list')
    await click(toastAction(2))
    await waitFor("document.querySelector('#archive-tab-mission')?.getAttribute('aria-selected') === 'true'", 'View did not open the Mission archive tab')
    const missionThreadId = await run(m + '.threadId')
    await waitFor(`document.querySelector('.archive-row')?.dataset.archiveThread === ${JSON.stringify(missionThreadId)}`, 'View did not put the newly archived Mission first')
    await click('.archive-row .archive-restore')
    await waitFor("document.querySelector('.app-toast-message')?.textContent === '已取消归档'", 'Settings did not show restoration feedback')
    assert(await run("!!document.querySelector('.archive-settings')"))
    await click(restoredView)
    await waitFor("document.getElementById('camp-message')?.textContent.includes('保留的使命草稿')", 'View in Settings did not open the restored Mission')
    await run("document.getElementById('camp-message').focus(); document.execCommand('insertText',false,'跨窗口'); " + qa + '.setArchive(' + m + ', true)')
    await waitFor("!document.getElementById('camp-message') && document.body.textContent.includes('该使命已归档')", 'External archive did not leave the open Mission')
    assert((await run(qa + '.storedDraft(' + m + '.threadId).body')).includes('跨窗口'))
    const opens = qa + ".calls.filter(c => c.method === 'threads.enter' || c.method === 'threads.open').length"
    const beforeLink = await run(opens)
    await run(qa + '.holdThreadOpen(); void ' + qa + '.openStoredLink(' + m + '.threadId)')
    await waitFor(opens + ' > ' + beforeLink, 'Archived link must request the authoritative projection')
    assert.equal(await run("!!document.getElementById('camp-message') || !!document.querySelector('.mission-drawer')"), false, 'An archived mission must have no warm preview')
    await run(qa + '.releaseThreadOpen()')
    await run(qa + '.openStoredLink(' + qa + '.archivedChatLink())')
    await waitFor("!!document.querySelector('.compose-content') && document.body.textContent.includes('该会话已归档')", 'Archived chat link did not go to new conversation')
    assert.equal(await run("!!document.getElementById('camp-message')"), false)
    await run(qa + ".setLanguage('en')")
    await waitFor("document.documentElement.lang === 'en'", 'English did not apply')
    const chatId = 'fixture-project-camp-0'
    await click(`[data-thread-id="${chatId}"] .camp-nav-open`, 'right')
    await waitFor("!!document.querySelector('.sidebar-action-menu [data-navigation-icon=archive]')", 'Chat archive menu did not open')
    await click('.sidebar-action-menu [role=menuitem]:has([data-navigation-icon=archive])')
    await waitFor("document.querySelector('.app-toast-message')?.textContent === 'Archived'", 'English archive toast did not appear')
    await click(toastAction(2))
    await waitFor("document.querySelector('#archive-tab-chat')?.getAttribute('aria-selected') === 'true'", 'View did not open the chat archive tab')
    await waitFor(`document.querySelector('.archive-row')?.dataset.archiveThread === '${chatId}'`, 'Chat did not appear in Archives')
    await click('.archive-row .archive-restore')
    await waitFor("document.querySelector('.app-toast-message')?.textContent === 'Unarchived'", 'Settings did not show English restoration feedback')
    await click(restoredView)
    await waitFor(`document.querySelector('[data-thread-id="${chatId}"] .camp-nav-open')?.getAttribute('aria-current') === 'page' && !!document.getElementById('camp-message')`, 'View did not reopen the restored chat')
    console.log(JSON.stringify({ ok: true, cases: ['cached mission before formal open', 'failed archive keeps editor and reports cause',
      'save before archive and native Undo/View', 'list menu icons and Mission archive tab/View', 'external archive saves draft',
      'archived mission and chat links', 'English chat archive tab and restored chat View'] }))
    app.exit(0)
    return
  }
  if (mode === 'execution-auto-open') {
    stage = 'Mission execution auto-open'
    const run = code => window.webContents.executeJavaScript(code, true)
    const cases = []
    const executionSelected = `!!document.querySelector('.file-preview-tab-activate[aria-label="执行"][aria-selected="true"]')`
    const executionVisible = `!!document.querySelector('.execution-drawer')?.checkVisibility()`
    for (const enabled of [false, true]) {
      await window.loadFile(renderer, { query: { executionAutoOpen: enabled ? '1' : '0' } })
      await waitFor(`!!document.querySelector('.mission-board-card[data-mission-id="mission-1"]')`, 'Running Mission is available')
      await run(`localStorage.setItem('rovai.mission-drawer-width', '1040')`)
      await click('.mission-board-card[data-mission-id="mission-1"]')
      await waitFor(`!!document.querySelector('.mission-drawer #camp-message') && !!document.querySelector('.file-preview-tab-activate[aria-selected="true"]')`, 'Mission drawer and preview are ready')
      await settle()
      assert.equal(await run(executionSelected), enabled, 'Running Mission drawer follows the saved auto-open preference')
      assert.equal(await run(executionVisible), enabled, 'Drawer visibility follows the preference')
      cases.push(`running-drawer-auto-open-${enabled}`)
      await click('[aria-label="展开为完整会话"]')
      await waitFor(`!!document.querySelector('.mission-full')`, 'Mission expands into the full conversation')
      await settle()
      assert.equal(await run(executionSelected), enabled, 'Full Mission preserves the same auto-open policy')
      assert.equal(await run(executionVisible), enabled, 'Full visibility follows the preference')
      cases.push(`running-full-auto-open-${enabled}`)
      if (!enabled) {
        await click('.mission-session-header .camp-detail-entry[data-detail="execution"]')
        await waitFor(executionVisible, 'Explicit execution entry still opens when auto-open is disabled')
        cases.push('manual-full-with-auto-open-disabled')
        await click('[aria-label="折叠为使命抽屉"]')
        await waitFor(`!!document.querySelector('.mission-drawer') && ${executionVisible}`, 'Folding retains the manually opened execution desk')
        cases.push('manual-drawer-with-auto-open-disabled')
      }
    }
    window.setContentSize(390, 844)
    await window.loadFile(renderer, { query: { executionAutoOpen: '1' } })
    await waitFor(`!!document.querySelector('.mission-status-tabs')`, 'Mobile Mission status tabs are ready')
    await click('.mission-status-tabs button:nth-child(3)')
    await waitFor(`!!document.querySelector('.mission-board-card[data-mission-id="mission-1"]')`, 'Mobile Mission list is ready')
    await click('.mission-board-card[data-mission-id="mission-1"]')
    await waitFor(`!!document.querySelector('#camp-message') && !!document.querySelector('.mobile-camp-tabs')`, 'Mobile Mission conversation is ready')
    await settle()
    assert.equal(await run("!!document.querySelector('.camp-topbar .mission-header-action[title=归档]')"), false)
    assert.equal(await run(executionSelected), false, 'Mobile ignores the enabled auto-open preference')
    assert.equal(await run(executionVisible), false, 'Mobile Mission execution remains manual')
    cases.push('mobile-mission-manual-with-auto-open-enabled')
    console.log(JSON.stringify({ ok: true, cases }))
    app.exit(0)
    return
  }
  if (mode === 'splitters') {
    await require('./splitters.cjs')({ window, waitFor, click, settle })
    console.log(JSON.stringify({ ok: true, cases: ['Mission drawer and Diff tree settle final release, interruption, drag-click isolation and Escape'] }))
    app.exit(0)
    return
  }
  if (mode === 'web-links') {
    try {
      await require('./web-links.cjs')({ window, userData, waitFor, click, settle })
    } catch (error) {
      await capture('mission-web-links-failure.png')
      console.error(await window.webContents.executeJavaScript('JSON.stringify({errors:window.missionQA.errors,description:document.querySelector(".mission-description")?.outerHTML,body:document.body.innerText.slice(-1600),calls:window.missionQA.calls.slice(-4)})'))
      throw error
    }
    console.log(JSON.stringify({ ok: true, cases: ['Mission URLs preserve references and drafts across display, create, edit, copy, open, Escape and save'] }))
    app.exit(0)
    return
  }
  if (mode === 'mention-pointer') {
    await require('./mention-pointer.cjs')({ window, userData, waitFor, click, wheel, settle })
    console.log(JSON.stringify({ ok: true, cases: ['Mission mention candidates are visible and selectable with native input'] }))
    app.exit(0)
    return
  }
  if (mode === 'team-source') {
    await require('./team-source.cjs')({ window, userData, waitFor, click, settle })
    console.log(JSON.stringify({ ok: true, cases: ['Mission Team source, guidance, Custom, late library and exact retry'] }))
    app.exit(0)
    return
  }
  if (mode === 'editor-pointer') {
    window.webContents.debugger.attach('1.3')
    window.setContentSize(1040, 700)
    await waitFor('window.innerWidth === 1040 && window.innerHeight === 700', 'Mission editor pointer fixture did not resize')
    await waitFor("!!document.querySelector('.mission-board-card')", 'Mission board did not load for editor pointer acceptance')
    await click('.mission-new-entry')
    await waitFor("!!document.querySelector('.mission-create-dialog')", 'Pointer click did not open Mission creation', 1500)
    await settle()

    await click('.mission-create-dialog .mission-editor-project-property')
    await waitFor("!!document.querySelector('.mission-editor-project-popover')", 'Pointer click did not open the project picker', 1500)
    await settle()
    await wheel('.mission-editor-project-list')
    await waitFor("document.querySelector('.mission-editor-project-list')?.scrollTop > 0 && document.querySelector('.mission-create-dialog')?.contains(document.querySelector('.mission-editor-project-popover'))", 'Project picker did not remain in the Mission dialog and scroll under wheel input', 1500)
    await click('.mission-editor-project-list .compact-option:last-of-type')
    await waitFor("!!document.querySelector('.mission-create-dialog') && !document.querySelector('.mission-editor-project-popover') && document.querySelector('.mission-editor-project-property')?.textContent?.includes('示例项目 14')", 'Project pointer selection did not commit inside the Mission dialog', 1500)
    await settle()

    await click('.mission-create-dialog .mission-editor-team-property')
    await waitFor("!!document.querySelector('.mission-editor-team-popover')", 'Pointer click did not open the team picker', 1500)
    await settle()
    await waitFor("document.querySelector('.mission-create-dialog')?.contains(document.querySelector('.mission-editor-team-popover'))", 'Team picker escaped or closed after pointer input', 1500)
    await wheel('.mission-editor-team-list')
    await waitFor("document.querySelector('.mission-editor-team-list')?.scrollTop > 0 && !!document.querySelector('.mission-editor-team-popover')", 'Team picker did not remain open and scroll under wheel input', 1500)
    await click('.mission-editor-team-list .mission-editor-team-row:last-child .mission-editor-team-member')
    await waitFor("!!document.querySelector('.mission-create-dialog') && !!document.querySelector('.mission-editor-team-popover') && document.querySelectorAll('.mission-editor-team-member[aria-checked=true]').length === 19", 'Team pointer selection closed the picker or failed to toggle', 1500)
    await click('.mission-editor-team-footer .compact-primary')
    await waitFor("!!document.querySelector('.mission-create-dialog') && !document.querySelector('.mission-editor-team-popover')", 'Team completion did not return to the Mission dialog', 1500)
    await settle()

    await click('.mission-create-dialog .mission-editor-tag-property')
    await waitFor("!!document.querySelector('.mission-editor-tag-popover')", 'Pointer click did not open the tag picker', 1500)
    await settle()
    await wheel('.mission-tag-options')
    await waitFor("document.querySelector('.mission-tag-options')?.scrollTop > 0 && document.querySelector('.mission-create-dialog')?.contains(document.querySelector('.mission-editor-tag-popover'))", 'Tag picker did not remain in the Mission dialog and scroll under wheel input', 1500)
    await click('.mission-editor-tag-option:last-of-type')
    await waitFor("!!document.querySelector('.mission-create-dialog') && !!document.querySelector('.mission-editor-tag-popover') && !!document.querySelector('.mission-editor-tag-option[aria-checked=true]')", 'Tag pointer selection closed the picker or failed to toggle', 1500)
    console.log(JSON.stringify({ ok: true, cases: ['project/team/tag wheel input and pointer selection remain inside the Mission editor'] }))
    app.exit(0)
    return
  }
  if (mode === 'wide-direct-expand') {
    window.setContentSize(2560, 1440)
    window.webContents.setZoomFactor(1)
    await waitFor("document.querySelector('.navigation-shell')?.clientWidth >= 2500", 'Wide Mission fixture did not resize')
    await waitFor("!!document.querySelector('.mission-board-card')", 'Wide Mission board did not load')
    await window.webContents.executeJavaScript(`(() => {
      localStorage.setItem('rovai.mission-drawer-width', '1906')
      document.querySelector('.mission-board-card').click()
    })()`, true)
    await waitFor("!!document.querySelector('.mission-drawer .mission-drawer-resize-handle')", 'Wide Mission drawer did not open')
    await window.webContents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))', true)
    const point = await window.webContents.executeJavaScript(`(() => {
      const handle = document.querySelector('.mission-drawer-resize-handle')
      const drawer = document.querySelector('.mission-drawer')
      const shell = document.querySelector('.navigation-shell')
      const handleBounds = handle.getBoundingClientRect()
      const drawerBounds = drawer.getBoundingClientRect()
      const shellBounds = shell.getBoundingClientRect()
      const rail = parseFloat(getComputedStyle(shell).getPropertyValue('--rail-width')) || 0
      const scale = shellBounds.width / shell.clientWidth
      return {
        x: Math.round(handleBounds.x + handleBounds.width / 2),
        y: Math.round(handleBounds.y + 96),
        snapX: Math.round(shellBounds.left + (rail + 48) * scale),
        logicalWidth: Number(handle.getAttribute('aria-valuenow')),
        renderedWidth: drawerBounds.width
      }
    })()`, true)
    assert(point.logicalWidth > 1400, 'Wide acceptance must begin above the ordinary content cap')
    assert(Math.abs(point.renderedWidth - point.logicalWidth) <= 2,
      `Wide Mission drawer rendered ${point.renderedWidth}px for a ${point.logicalWidth}px logical width`)
    window.webContents.sendInputEvent({ type: 'mouseMove', x: point.x, y: point.y })
    window.webContents.sendInputEvent({ type: 'mouseDown', x: point.x, y: point.y, button: 'left', clickCount: 1 })
    const expandX = point.snapX - 8
    window.webContents.sendInputEvent({ type: 'mouseMove', x: expandX, y: point.y, button: 'left' })
    await waitFor("!!document.querySelector('.mission-full')", 'Direct wide drag did not expand before release')
    const full = await window.webContents.executeJavaScript(`(() => ({
      width: document.querySelector('.mission-full').getBoundingClientRect().width,
      available: document.querySelector('.mission-active-content').getBoundingClientRect().width
    }))()`, true)
    assert(Math.abs(full.width - full.available) <= 2,
      `Expanded Mission rendered ${full.width}px in a ${full.available}px workspace`)
    window.webContents.sendInputEvent({ type: 'mouseUp', x: expandX, y: point.y, button: 'left', clickCount: 1 })
    console.log(JSON.stringify({ ok: true, cases: [], layouts: {
      wideDrawerLogicalWidth: point.logicalWidth,
      wideDrawerRenderedWidth: Math.round(point.renderedWidth),
      wideFullWidth: Math.round(full.width),
      wideDirectExpandedBeforeRelease: true
    } }))
    app.exit(0)
    return
  }
  let narrowLayout = null
  if (mode === 'standard') {
    await waitFor("!!document.querySelector('.mission-board-card')", 'Mission board did not load for narrow-window acceptance', 15000)
    for (const theme of ['day', 'night']) {
      await window.webContents.executeJavaScript(`document.documentElement.dataset.theme = '${theme}'`, true)
      await settle()
      await capture(`mission-board-${theme}.png`)
    }
    await window.webContents.executeJavaScript("document.documentElement.dataset.theme = 'day'", true)
    stage = 'narrow resize'
    window.setContentSize(820, 700)
    await waitFor('window.innerWidth === 820 && window.innerHeight === 700', 'Narrow Mission fixture did not resize')
    try {
      await waitFor("(() => { const nav = document.querySelector('.mission-lane-nav'); const host = document.querySelector('.mission-board-scroll'); return !!nav && !!host && getComputedStyle(nav).display === 'flex' && host.scrollWidth > host.clientWidth })()", 'Narrow Mission board did not expose horizontal lane navigation')
    } catch (error) {
      const diagnostic = await window.webContents.executeJavaScript(`(() => {
        const nav = document.querySelector('.mission-lane-nav'), host = document.querySelector('.mission-board-scroll')
        return { innerWidth, innerHeight, nav: nav ? getComputedStyle(nav).display : null, view: host?.dataset.view ?? null, clientWidth: host?.clientWidth ?? null, scrollWidth: host?.scrollWidth ?? null, columns: document.querySelectorAll('.mission-column').length }
      })()`, true)
      throw new Error(`${error.message}: ${JSON.stringify(diagnostic)}`)
    }
    const narrow = await window.webContents.executeJavaScript(`(() => {
      const host = document.querySelector('.mission-board-scroll')
      const widths = [...document.querySelectorAll('.mission-column')].map(column => column.getBoundingClientRect().width)
      return { minimumLaneWidth: Math.min(...widths), hostWidth: host.clientWidth, boardWidth: host.scrollWidth }
    })()`, true)
    assert(narrow.minimumLaneWidth >= 277, `Narrow Mission lanes collapsed to ${narrow.minimumLaneWidth}px`)
    stage = 'narrow lane navigation'
    await window.webContents.executeJavaScript("document.querySelector('.mission-lane-nav button:last-child')?.click()", true)
    await settle()
    await waitFor("(() => { const host = document.querySelector('.mission-board-scroll'); const button = document.querySelector('.mission-lane-nav button:last-child'); return !!host && !!button && host.scrollLeft > 20 && button.getAttribute('aria-pressed') === 'true' })()", 'Narrow status control did not move the horizontal board viewport')
    narrowLayout = { narrowLaneWidth: Math.round(narrow.minimumLaneWidth), narrowBoardScrollable: narrow.boardWidth > narrow.hostWidth }
    stage = 'desktop restore'
    window.setContentSize(1440, 920)
    await waitFor('window.innerWidth === 1440 && window.innerHeight === 920', 'Mission fixture did not restore its desktop size')
    await window.webContents.executeJavaScript("document.querySelector('.mission-board-scroll')?.scrollTo({ left: 0, behavior: 'auto' })", true)
  }
  const acceptance = mode === 'mentions' ? 'window.missionQA.runMentions()' : mode === 'large-diff'
    ? 'window.missionQA.runLargeDiff()'
    : mode === 'checkout-view' ? 'window.missionQA.runCheckoutView()'
      : mode === 'delete' ? 'window.missionQA.runDelete()' : 'window.missionQA.run()'
  stage = 'renderer acceptance'
  const report = await window.webContents.executeJavaScript(`Promise.resolve().then(() => ${acceptance}).catch(error => ({ ok: false, error: error?.stack ?? String(error) }))`, true)
  if (!report.ok) {
    console.error(report.error ?? 'Mission acceptance failed without an error detail')
    console.log(JSON.stringify(report))
    app.exit(1)
    return
  }
  if (mode === 'mentions') {
    for (const theme of ['day', 'night']) {
      await window.webContents.executeJavaScript(`document.documentElement.dataset.theme = '${theme}'`, true)
      await settle()
      await capture(`mission-mentions-${theme}.png`)
    }
  }
  if (mode === 'mentions' || mode === 'large-diff' || mode === 'checkout-view' || mode === 'delete') {
    console.log(JSON.stringify(report)); app.exit(report.ok ? 0 : 1); return
  }
  report.layouts = narrowLayout
  stage = 'drawer reopen'
  await window.webContents.executeJavaScript(`(() => {
    localStorage.setItem('rovai.mission-drawer-width', '1040')
    document.querySelector('.mission-board-card')?.click()
  })()`, true)
  await waitFor("!!document.querySelector('.mission-drawer .mission-drawer-resize-handle') && !!document.querySelector('.file-preview-retained-host:not([hidden])')", 'Mission drawer did not reopen for pointer acceptance')
  const geometry = async () => window.webContents.executeJavaScript(`(() => {
    const handle = document.querySelector('.mission-drawer-resize-handle').getBoundingClientRect()
    const drawer = document.querySelector('.mission-drawer').getBoundingClientRect()
    const shell = document.querySelector('.navigation-shell').getBoundingClientRect()
    const rail = parseFloat(getComputedStyle(document.querySelector('.navigation-shell')).getPropertyValue('--rail-width')) || 0
    return { x: Math.round(handle.x + handle.width / 2), y: Math.round(handle.y + 96), right: drawer.right, snapX: shell.left + rail + 48 }
  })()`, true)
  let point = await geometry()
  window.webContents.sendInputEvent({ type: 'mouseMove', x: point.x, y: point.y })
  window.webContents.sendInputEvent({ type: 'mouseDown', x: point.x, y: point.y, button: 'left', clickCount: 1 })
  const narrowX = Math.round(point.right - 640)
  window.webContents.sendInputEvent({ type: 'mouseMove', x: narrowX, y: point.y, button: 'left' })
  await waitFor("!document.querySelector('.file-preview-retained-host:not([hidden])') && getComputedStyle(document.querySelector('.mission-drawer .timeline-pane')).display !== 'none'", 'Pointer shrink did not preserve the message area before release')
  window.webContents.sendInputEvent({ type: 'mouseUp', x: narrowX, y: point.y, button: 'left', clickCount: 1 })

  point = await geometry()
  window.webContents.sendInputEvent({ type: 'mouseMove', x: point.x, y: point.y })
  window.webContents.sendInputEvent({ type: 'mouseDown', x: point.x, y: point.y, button: 'left', clickCount: 1 })
  const expandX = Math.round(point.snapX - 8)
  window.webContents.sendInputEvent({ type: 'mouseMove', x: expandX, y: point.y, button: 'left' })
  await waitFor("!!document.querySelector('.mission-full')", 'Pointer drag did not expand before release')
  window.webContents.sendInputEvent({ type: 'mouseUp', x: expandX, y: point.y, button: 'left', clickCount: 1 })
  report.layouts = { ...report.layouts, pointerShrinkPreservedMessages: true, pointerExpandedBeforeRelease: true }
  console.log(JSON.stringify(report)); app.exit(report.ok ? 0 : 1)
}).catch(error => { console.error(`Mission fixture failed during ${stage}:`, error); app.exit(1) })

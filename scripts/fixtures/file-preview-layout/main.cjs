const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { mkdirSync, writeFileSync, realpathSync } = require('node:fs')
const { isAbsolute, join, dirname } = require('node:path')
const { app, BrowserWindow, ipcMain } = require('electron')

const [renderer, userData, shortcutModule, shortcutPreload, siteModule, sourceModule] = process.argv.slice(2)
const { installCloseTabShortcut } = require(shortcutModule)
assert.ok(isAbsolute(renderer) && isAbsolute(userData), 'The preview fixture requires isolated absolute paths')
mkdirSync(userData, { recursive: true })
app.setPath('userData', userData)
app.setPath('sessionData', join(userData, 'session'))

// Only the production Renderer runs here. The closed API fixture never starts
// Core, SQLite, a Skill Library, a Runtime, or any daily App/data connection.
app.whenReady().then(async () => {
  const window = new BrowserWindow({
    show: process.platform === 'linux', width: 1440, height: 920, useContentSize: true,
    webPreferences: { preload: shortcutPreload, contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false }
  })
  const { HtmlPreviewSite } = require(siteModule)
  const { createPreviewFileSource } = require(sourceModule)
  const htmlFile = join(userData, 'find.html')
  writeFileSync(htmlFile, '<h1>HTML 文件预览</h1><p>文件<strong>预览</strong> bridge</p><p hidden>隐藏词</p><p style="display:none">隐藏词</p><button>按钮可见词</button>')
  const sites = new Map()
  ipcMain.handle('html-fixture-prepare', async event => {
    assert.equal(event.senderFrame, window.webContents.mainFrame)
    const site = await HtmlPreviewSite.create({generation:randomUUID(), hostOrigin:'null', entryPath:'/find.html', validate:async()=>{}, openResource:createPreviewFileSource(realpathSync(userData), realpathSync(htmlFile), false)})
    sites.set(site.descriptor.previewId, site)
    return site.descriptor
  })
  ipcMain.handle('html-fixture-release', async (_event, previewId) => {
    const site = sites.get(previewId); sites.delete(previewId); await site?.close()
  })
  app.on('before-quit', () => { for (const site of sites.values()) void site.close() })
  installCloseTabShortcut(window.webContents, process.platform, () => window.close())
  let nativeCloseRequests = 0
  window.on('close', event => { nativeCloseRequests += 1; event.preventDefault() })
  window.webContents.on('console-message', event => console.error(event.message))
  await window.loadFile(renderer)
  const run = async (code) => {
    try { return await window.webContents.executeJavaScript(code, true) }
    catch (error) { throw new Error(`${code}: ${error.stack ?? error.message}`, { cause: error }) }
  }
  const snapshot = async () => {
    await run('window.previewTest.settle()')
    return run('window.previewTest.snapshot()')
  }
  const open = async () => { await run('window.previewTest.open()'); return snapshot() }
  const conversationSnapshot = async () => { await snapshot(); return run('window.previewTest.conversationSnapshot()') }
  const closeTo = (value, expected, message) => assert.ok(Math.abs(value - expected) < 1, `${message}: ${value}, expected ${expected}`)
  const cases = []
  let resizePerformance
  const check = async (name, operation) => {
    try { await operation(); cases.push(name) } catch (error) {
      console.error(name, error)
      console.error(await run('JSON.stringify({ state: window.previewTest.snapshot(), pointerEvents: window.previewTest.pointerEvents })'))
      writeFileSync(join(dirname(userData), 'failure.png'), (await window.webContents.capturePage()).toPNG())
      throw new Error(`${name}: ${error.message}`, { cause: error })
    }
  }
  window.webContents.debugger.attach('1.3')
  const viewport = async (width, height = 920) => {
    await window.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: 1, mobile: false
    })
    return snapshot()
  }
  let pointer
  let mousePressed = false
  const mouse = (type, clickCount = 1) => {
    if (type === 'mouseDown') mousePressed = true
    if (type === 'mouseUp') mousePressed = false
    window.webContents.sendInputEvent({
      type, ...pointer, button: 'left', clickCount, modifiers: mousePressed ? ['leftButtonDown'] : []
    })
  }
  const begin = async () => {
    const state = await snapshot()
    assert.ok(state.handle, 'The split separator must be available')
    pointer = { x: state.handle.x, y: state.handle.y }
    mouse('mouseMove')
    mouse('mouseDown')
    await snapshot()
    return state
  }
  const drag = async (requestedWidth) => {
    const state = await begin()
    pointer.x += Math.round(state.width - requestedWidth)
    mouse('mouseMove')
    return snapshot()
  }
  const release = async () => { mouse('mouseUp'); return snapshot() }
  const key = async (keyCode, modifiers = []) => {
    window.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers })
    if (keyCode === 'Enter') window.webContents.sendInputEvent({ type: 'char', keyCode: '\r', modifiers })
    window.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers })
    return snapshot()
  }
  const reset = async () => {
    await begin()
    await release()
    mouse('mouseDown', 2)
    mouse('mouseUp', 2)
    return snapshot()
  }
  const capture = async (name, clip) => writeFileSync(join(dirname(userData), `${name}.png`), (await window.webContents.capturePage(clip)).toPNG())
  const click = async (selector) => {
    await run(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({ block: 'nearest', inline: 'nearest' })`)
    await snapshot()
    pointer = await run(`(() => { const rect = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) } })()`)
    mouse('mouseMove')
    await snapshot()
    mouse('mouseDown')
    mouse('mouseUp')
    return snapshot()
  }
  const reviewSnapshot = async () => { await snapshot(); return run('window.previewTest.reviewSnapshot()') }
  const assertScopedSelection = async (selector) => {
    const result = await run(`(() => {
      const body = document.querySelector(${JSON.stringify(selector)})
      const selection = window.getSelection()
      return { text: selection.toString(),
        contained: body.contains(selection.anchorNode) && body.contains(selection.focusNode),
        complete: selection.containsNode(body, true) }
    })()`)
    assert.equal(result.contained, true, 'Select all stays in the active file body')
    assert.equal(result.complete, true, 'Select all covers the complete file body')
    assert.ok(result.text.length > 0)
    return result.text
  }

  const initialExecutionFixture = async (scenario = 'new', ratio = null, width = 1440) => {
    await run(`localStorage.clear(); sessionStorage.clear();
      ${ratio === null ? '' : `localStorage.setItem('rovai.file-preview.preferred-ratio', '${ratio}')`}`)
    await window.loadFile(renderer, { query: { 'initial-execution': scenario } })
    await viewport(width)
    // Only pending threads accept initialComposerDraft. Use the active editor for existing ones.
    if (scenario === 'existing') {
      const editor = 'document.querySelector("form.composer .structured-mention-editor[contenteditable=true]")'
      await waitForExecution(`Boolean(${editor})`)
      await run(`${editor}.focus()`)
      await window.webContents.insertText('继续核对文件预览')
    }
  }
  const waitForExecution = async expression => {
    for (let attempt = 0; attempt < 120; attempt++) {
      await snapshot()
      if (await run(expression)) return
    }
    throw new Error(`First execution did not settle: ${expression}`)
  }
  const submitFirstMessage = async () => {
    await waitForExecution('[...document.querySelectorAll("form.composer button[type=submit]:not(:disabled)")].some(button => button.getBoundingClientRect().width > 0)')
    await run(`(() => {
      const form = [...document.querySelectorAll('form.composer')].find(form => form.getBoundingClientRect().width > 0)
      form.querySelector('.structured-mention-editor[contenteditable]').focus()
      form.requestSubmit()
    })()`)
    await waitForExecution('window.previewTest.executionPhase() === "submitted"')
  }
  const claimFirstRun = async () => {
    await run('window.previewTest.claimFirstRun()')
    await waitForExecution('window.previewTest.activeTabKind() === "execution"')
    return snapshot()
  }

  await check('ordinary image restores zoom and both scroll axes after preview reconstruction', async () => {
    await run('window.previewTest.openFindFixture("reading.png")')
    await waitForExecution('document.querySelector(".file-preview-image-content img")?.naturalWidth === 2600')
    await click('.file-preview-image-controls button:nth-child(3)')
    await click('.file-preview-image-controls button:nth-child(4)')
    await run(`window.previousImage=document.querySelector('.file-preview-image-content img');
      document.querySelector('.file-preview-image-scroll').scrollTo(420, 310)`)
    await snapshot()
    const before = await run('window.previewTest.imageReading()')
    assert.equal(before.imageScale, 1.25)
    assert.equal(before.imageScrollLeft, 420)
    assert.equal(before.imageScrollTop, 310)
    // Hold the new image until the pane has a size, as on a cold decode.
    await run(`(() => {
      const observer = new MutationObserver(() => {
        const image = document.querySelector('.file-preview-image-content img')
        if (!image?.src || image === previousImage) return
        observer.disconnect()
        const src = image.src
        image.removeAttribute('src')
        window.finishImageLoad = () => { image.src = src }
      })
      observer.observe(document.body, { childList: true, subtree: true })
      window.previewTest.rebuildPreview()
    })()`)
    await waitForExecution(`typeof window.finishImageLoad === 'function'
      && document.querySelector('.file-preview-image-scroll')?.clientHeight > 0`)
    assert.equal(await run('document.querySelector(".file-preview-image-content img").naturalWidth'), 0)
    await run('window.finishImageLoad()')
    await waitForExecution(`(() => {
      const image = document.querySelector('.file-preview-image-content img')
      const scroll = document.querySelector('.file-preview-image-scroll')
      return image?.naturalWidth === 2600 && image !== previousImage
        && scroll?.scrollLeft === 420 && scroll.scrollTop === 310
    })()`)
    await snapshot()
    const position = await run(`(() => {const e=document.querySelector('.file-preview-image-scroll');
      return {left:e.scrollLeft,top:e.scrollTop,width:e.querySelector('img').getBoundingClientRect().width}})()`)
    assert.deepEqual(position, { left: 420, top: 310, width: 3250 })
    await capture('image-reading-restored')
  })
  await check('image wheel, drag and menu use the viewport while copying the original pixels', async () => {
    const region = 'document.querySelector(".file-preview-image-scroll")'
    pointer = await run(`(() => { const r = ${region}.getBoundingClientRect()
      return { x: Math.round(r.left + r.width * .7), y: Math.round(r.top + r.height * .6) } })()`)
    const pixel = () => run(`(() => { const r = ${region}.querySelector('img').getBoundingClientRect()
      return { x: (${pointer.x} - r.left) * 2600 / r.width, y: (${pointer.y} - r.top) * 1800 / r.height } })()`)
    const before = await pixel()
    await window.webContents.debugger.sendCommand('Input.dispatchMouseEvent', {
      type: 'mouseWheel', ...pointer, deltaX: 0, deltaY: -100
    })
    await waitForExecution('window.previewTest.imageReading()?.imageScale > 1.5')
    const after = await pixel()
    assert.ok(Math.abs(after.x - before.x) < 1 && Math.abs(after.y - before.y) < 1)
    const offset = () => run(`[${region}.scrollLeft, ${region}.scrollTop]`)
    const [left, top] = await offset()
    mouse('mouseMove')
    mouse('mouseDown')
    await snapshot()
    pointer.x -= 45
    pointer.y -= 30
    mouse('mouseMove')
    await release()
    assert.deepEqual(await offset(), [left + 45, top + 30])
    assert.equal(await run(`document.activeElement === ${region}`), true)
    await key('F10', ['shift'])
    const items = '.image-context-menu [role=menuitem]'
    await waitForExecution(`document.querySelectorAll('${items}').length === 3`)
    assert.deepEqual(await run(`Array.from(document.querySelectorAll('${items}'), i => i.innerText)`),
      ['复制图片', '复制完整路径', '在 Finder 中显示'])
    for (const theme of ['horizon', 'classic-red', 'ember', 'night', 'day']) {
      await run(`window.previewTest.setTheme('${theme}')`)
      const colors = await run(`(() => {
        const menu = document.querySelector('.image-context-menu')
        const probe = document.createElement('span')
        probe.style.cssText = 'color:var(--ink);background:var(--surface-raised)'
        document.body.append(probe)
        const pair = el => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]
        const result = { actual: pair(menu), expected: pair(probe) }
        probe.remove()
        return result
      })()`)
      assert.deepEqual(colors.actual, colors.expected, theme)
    }
    await key('Escape')
    await waitForExecution(`!document.querySelector('.image-context-menu') && document.activeElement === ${region}`)
    await key('F10', ['shift'])
    await click('.image-context-menu [role=separator] + [role=menuitem]')
    assert.deepEqual(await run('window.previewTest.copiedPaths()'), ['absolute:reading.png'])
    await run(`Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      write: async ([item]) => {
        const bitmap = await createImageBitmap(await item.getType('image/png'))
        const ctx = document.createElement('canvas').getContext('2d')
        ctx.drawImage(bitmap, 0, 0)
        const rgba = ctx.getImageData(0, 0, 2, 2).data
        window.copiedImage = [bitmap.width, bitmap.height, rgba[3], rgba[15]]
        bitmap.close()
      } } }); void 0`)
    pointer = await run(`(() => { const r = ${region}.getBoundingClientRect()
      return { x: Math.round(r.left + 100), y: Math.round(r.top + 100) } })()`)
    for (const type of ['mouseDown', 'mouseUp']) window.webContents.sendInputEvent({ type, ...pointer, button: 'right', clickCount: 1 })
    await waitForExecution(`Boolean(document.querySelector('${items}'))`)
    await run('Promise.all(document.querySelector(".image-context-menu").getAnimations().map(a => a.finished)).then(() => true)')
    await capture('image-reading-menu')
    await click(items)
    await waitForExecution(`document.querySelector('.file-preview-image-feedback')?.textContent === '已复制图片'`)
    assert.deepEqual(await run('window.copiedImage'), [2600, 1800, 0, 255])
    assert.equal(await run(`document.querySelector('.file-preview-image-feedback').getBoundingClientRect().bottom <=
      ${region}.getBoundingClientRect().bottom`), true, 'Image feedback stays above the wrapping toolbar')
    await capture('image-reading-copy')
    await run(`delete navigator.clipboard; ${region}.focus()`)
    await key('0')
    await waitForExecution('window.previewTest.imageReading()?.imageScale == null')
    assert.deepEqual(await offset(), [0, 0])
  })
  await check('automatic image refresh keeps keyboard focus and retries a failed decode', async () => {
    const panel = '.file-preview-tab-panel:not([hidden]) .file-preview-image-stage'
    const region = `document.querySelector('${panel} .file-preview-image-scroll')`
    await run('window.previewTest.openFindFixture("refresh.png")')
    await waitForExecution(`${region}?.querySelector('img')?.naturalWidth > 0`)
    await run(`${region}.focus({preventScroll:true})`)
    const original = await run(`${region}.querySelector('img').src`)
    await key('F10', ['shift'])
    await waitForExecution('!!document.querySelector(".image-context-menu")')
    assert.deepEqual(await run('Array.from(document.querySelectorAll(".image-context-menu [role=menuitem]"), i => i.innerText)'),
      ['复制图片'], 'A name-only preview has neither a path nor a local reveal action')
    await key('Escape')
    await waitForExecution(`document.activeElement === ${region}`)
    const refreshed = await run('window.previewTest.refreshActive()')
    assert.equal(refreshed.imageWidth, refreshed.revision * 10)
    assert.notEqual(await run(`${region}.querySelector('img').src`), original)
    assert.equal(await run(`document.activeElement === ${region}`), true, 'Refresh keeps focus in the image')
    await key('=')
    await waitForExecution('window.previewTest.imageReading()?.imageScale === 1.25')
    const zoomButton = `document.querySelector('${panel} button[aria-label="放大"]')`
    await run(`${zoomButton}.focus()`)
    await run('window.previewTest.refreshActive()')
    assert.equal(await run(`document.activeElement === ${zoomButton}`), true, 'Refresh also preserves toolbar focus')
    await run(`${region}.querySelector('img').src = 'data:image/png;base64,AAAA'`)
    await waitForExecution(`Boolean(${region}.querySelector('[role=alert]'))`)
    const repaired = await run('window.previewTest.refreshActive()')
    assert.equal(repaired.imageWidth, repaired.revision * 10, 'A valid new source replaces a decode error')
  })
  if (process.env.ROVAI_FILE_PREVIEW_CASE === 'image-reading') {
    console.log(JSON.stringify({ ok: true, cases }))
    app.exit(0)
    return
  }

  await check('Markdown refresh and reconstruction restore the reader without scrolling its container', async () => {
    const reader = `document.querySelector('.file-preview-tab-panel:not([hidden]) .file-preview-markdown')`
    const readPosition = async () => {
      await snapshot()
      return run(`(() => {
        const reader = ${reader}
        const container = reader.parentElement
        const inner = reader.getBoundingClientRect()
        const outer = container.getBoundingClientRect()
        return {
          scrollTop: reader.scrollTop, containerScrollTop: container.scrollTop,
          height: container.clientHeight, containerScrollHeight: container.scrollHeight,
          visibleHeight: Math.min(inner.bottom, outer.bottom) - Math.max(inner.top, outer.top),
          revision: reader.querySelector('.safe-markdown > p:last-child')?.textContent
        }
      })()`)
    }
    const assertRestored = (position, scrollTop, context) => {
      assert.equal(position.scrollTop, scrollTop, `${context}: restore the Markdown reader`)
      assert.equal(position.containerScrollTop, 0, `${context}: the outer container stays at the top`)
      assert.equal(position.containerScrollHeight, position.height, `${context}: the table status stays inside the reader`)
      closeTo(position.visibleHeight, position.height, `${context}: the full reader remains visible`)
      assert.equal(position.revision, '阅读版本二')
    }
    const paragraphs = Array.from({ length: 80 }, (_, index) => `第 ${index + 1} 段。文件更新后，预览保留原来的阅读位置。`)
    const table = '| 项目 | 状态 |\n| --- | --- |\n| Markdown | 预览 |'
    for (const [sample, width, height] of [['table', 2560, 1315], ['plain', 1440, 920]]) {
      await viewport(width, height)
      const source = ['# Markdown 阅读位置', '## 核心阅读', ...paragraphs.slice(0, 40),
        ...(sample === 'table' ? [table] : []), '## 阅读检查点', ...paragraphs.slice(40)].join('\n\n')
      await run(`window.previewTest.setMarkdownSource(${JSON.stringify(source + '\n\n阅读版本一')}); window.previewTest.openMarkdown()`)
      const offset = await run(`(() => {
        const body = ${reader}
        const heading = body.querySelector('h2:last-of-type')
        const top = heading.getBoundingClientRect().top - body.getBoundingClientRect().top
        const offset = Math.floor(body.scrollTop + top - 24)
        body.scrollTop = offset
        return offset
      })()`)
      const before = await readPosition()
      assert.equal(before.scrollTop, offset, `${sample}: establish a saved reading position`)
      await capture(`markdown-reading-${sample}-before`)

      await run(`window.previewTest.setMarkdownSource(${JSON.stringify(source + '\n\n阅读版本二')}); window.previewTest.refreshActive()`)
      const refreshed = await readPosition()
      await capture(`markdown-reading-${sample}-refreshed`)
      assertRestored(refreshed, offset, `${sample} after refresh`)

      await open()
      await click('[role="tab"][aria-label="preview-reader.md"]')
      assertRestored(await readPosition(), offset, `${sample} after switching tabs`)

      await run(`window.readerBeforeRebuild = ${reader}; window.previewTest.rebuildPreview()`)
      await waitForExecution(`${reader}?.clientHeight > 0 && ${reader} !== window.readerBeforeRebuild`)
      const reconstructed = await readPosition()
      await capture(`markdown-reading-${sample}-reconstructed`)
      assertRestored(reconstructed, offset, `${sample} after reconstruction`)
      await run('window.previewTest.closeActiveTab()')
      await snapshot()
    }
    await run('window.previewTest.setMarkdownSource()')
  })
  if (process.env.ROVAI_FILE_PREVIEW_CASE === 'markdown-reading') {
    console.log(JSON.stringify({ ok: true, cases }))
    app.exit(0)
    return
  }

  await check('first submitted Run uses 420px without persisting or changing width when files join the pane', async () => {
    for (const theme of ['day', 'night']) {
      await initialExecutionFixture()
      await run(`window.previewTest.setTheme('${theme}')`)
      await submitFirstMessage()
      await run('window.firstRunFocus = document.activeElement')
      const state = await claimFirstRun()
      closeTo(state.width, 420, 'First Run width')
      assert.equal(state.stored, null)
      assert.equal(state.aligned, true)
      assert.equal(state.overflow, false)
      assert.equal(await run('window.firstRunFocus === document.activeElement'), true, 'Auto-open preserves DOM focus')
      await capture(`first-run-minimum-${theme}`)
      await run('window.previewTest.openMarkdown()')
      closeTo((await snapshot()).width, 420, 'Adding a file keeps the shared width')
      await run('window.previewTest.selectExecution(); window.previewTest.hidePane()')
      await snapshot()
      await run('window.previewTest.showPane()')
      closeTo((await snapshot()).width, 420, 'Reopening keeps the shared width')
      await begin()
      await release()
      const resized = await key('Left')
      closeTo(resized.width, 444, 'User can resize the initialized pane')
      assert.ok(Number(resized.stored) > 0)
    }
  })

  await check('saved widths and active Thread submissions keep their original proportions', async () => {
    for (const [scenario, saved] of [['new', .64], ['existing', null]]) {
      await initialExecutionFixture(scenario, saved)
      await submitFirstMessage()
      const state = await claimFirstRun()
      closeTo(state.width, Math.min(state.available - 420, state.available * (saved ?? .56)), 'Existing ratio')
      assert.equal(state.stored, saved === null ? null : String(saved))
    }
  })

  const openReadingTab = async kind => {
    await run(kind === 'file' ? 'window.previewTest.openMarkdown()'
      : kind === 'file_change' ? 'window.previewTest.openExecutionChanges()' : 'window.previewTest.openActivity()')
    await snapshot()
    assert.equal(await run('window.previewTest.activeTabKind()'), kind)
  }

  await check('visible files, Diff and Activity keep selection across submitted and late Runs without deferred jumps', async () => {
    for (const kind of ['file', 'file_change', 'mission_activity']) {
      for (const timing of ['before-send', 'after-send']) {
        await initialExecutionFixture()
        if (timing === 'before-send') await openReadingTab(kind)
        await submitFirstMessage()
        if (timing === 'after-send') await openReadingTab(kind)
        const prior = await run('window.previewTest.executionPreviewState()')
        await run('window.previewFocus = document.activeElement; window.previewTest.claimFirstRun()')
        await waitForExecution('window.previewTest.executionPhase() === "running"')
        assert.deepEqual(await run('window.previewTest.executionPreviewState()'), prior, `${kind}/${timing}: preserve the selected reading tab`)
        assert.equal(await run('window.previewFocus === document.activeElement'), true, 'Auto-open must not move keyboard focus')
        const state = await snapshot()
        closeTo(state.width, state.available * .56, 'Reading keeps the shared width')
        assert.equal(state.stored, null)
        await capture(`execution-preserves-${kind}-${timing}`)
        await run('window.previewTest.closeActiveTab()')
        await snapshot()
        assert.deepEqual(await run('window.previewTest.executionPreviewState().tabKinds'), [], 'Closing the preview cannot replay the consumed auto-open')
      }
    }
  })

  await check('hidden reading tabs, empty panes and selected execution keep automatic execution opening', async () => {
    for (const scenario of ['hidden-file', 'hidden-activity', 'opened-empty', 'explicit-execution']) {
      await initialExecutionFixture(scenario)
      if (scenario === 'hidden-file') await run('window.previewTest.openMarkdown()')
      else if (scenario === 'hidden-activity') await run('window.previewTest.openActivity()')
      else if (scenario === 'explicit-execution') await run('window.previewTest.openExecution()')
      else await run('window.previewTest.showPane()')
      await snapshot()
      if (scenario.startsWith('hidden-') || scenario === 'opened-empty') {
        await run('window.previewTest.hidePane()')
        await snapshot()
      }
      await submitFirstMessage()
      const state = await claimFirstRun()
      closeTo(state.width, state.available * .56, `${scenario} retains width`)
      assert.equal(state.stored, null)
      assert.equal(await run('window.previewTest.activeTabKind()'), 'execution', 'Existing selection priority is unchanged')
      if (scenario.startsWith('hidden-')) assert.equal(state.tabCount, 2)
    }
  })

  await check('returning to a Thread preserves reading tabs for ready and delayed snapshots while explicit Run navigation still opens execution', async () => {
    for (const kind of ['file', 'file_change', 'mission_activity']) {
      for (const entry of ['remount', 'delayed', 'thread-switch']) {
        await initialExecutionFixture('existing')
        await submitFirstMessage()
        await claimFirstRun()
        await openReadingTab(kind)
        const prior = await run('window.previewTest.executionPreviewState()')
        if (entry === 'thread-switch') {
          await run('window.previewTest.switchCamp()')
          await run('window.previewTest.switchCamp()')
        } else {
          await run(`window.previewTest.reenterExecution(${entry !== 'delayed'})`)
          await snapshot()
          if (entry === 'delayed') await run('window.previewTest.resolveExecutionEntry()')
        }
        await snapshot()
        assert.deepEqual(await run('window.previewTest.executionPreviewState()'), prior, `${kind}/${entry}: restore this Thread's selection`)
        await run('window.previewTest.hidePane()')
        await snapshot()
        assert.equal(await run('window.previewTest.executionPreviewState().visible'), false, 'Leaving reading must not replay entry auto-open')
        await run('window.previewTest.showPane(); window.previewTest.focusExecutionNotification()')
        await waitForExecution('window.previewTest.activeTabKind() === "execution"')
        assert.equal(await run('document.activeElement?.getAttribute("data-agent-run-id")'), 'review-run', 'Explicit notification still focuses the exact Run')
      }
    }
  })

  await check('closing reading before a delayed entry snapshot arrives cannot reopen execution', async () => {
    for (const kind of ['file', 'file_change', 'mission_activity']) {
      await initialExecutionFixture('existing')
      await openReadingTab(kind)
      await run('window.previewTest.reenterExecution(false)')
      await snapshot()
      await run('window.previewTest.closeActiveTab()')
      await snapshot()
      await run('window.previewTest.claimFirstRun(); window.previewTest.resolveExecutionEntry()')
      await snapshot()
      assert.deepEqual(await run('window.previewTest.executionPreviewState().tabKinds'), [], 'A delayed snapshot cannot revive entry navigation')
      assert.equal(await run('window.previewTest.executionPreviewState().visible'), false)
    }
  })

  await check('first Run respects the compact breakpoint and starts at minimum in a wide workspace', async () => {
    await initialExecutionFixture('new', null, 1040)
    await submitFirstMessage()
    const compact = await claimFirstRun()
    assert.equal(compact.compact, true)
    closeTo(compact.width, compact.available, 'Compact preview still replaces the conversation')
    assert.equal(compact.handle, null)
    const expanded = await viewport(1440)
    closeTo(expanded.width, expanded.available * .56, 'Compact entry did not change the default ratio')
    await initialExecutionFixture('new', null, 2560)
    await submitFirstMessage()
    closeTo((await claimFirstRun()).width, 420, 'Wide first Run uses the minimum')
  })

  await run('localStorage.clear(); sessionStorage.clear()')
  await window.loadFile(renderer)
  await viewport(1440)
  await check('the persistent preview toggle opens an empty reading plane and closes without saving a new ratio', async () => {
    const initial = await reviewSnapshot()
    assert.equal(initial.toggleVisible, true)
    assert.equal(initial.separatorVisible, false)
    assert.equal(initial.toggleExpanded, 'false')
    const opened = await click('.file-preview-toggle')
    assert.equal(opened.visible, true)
    assert.equal(opened.tabCount, 0, 'An empty preview is not a fake file tab')
    const empty = await reviewSnapshot()
    assert.equal(empty.emptyVisible, true)
    assert.equal(empty.headerDrag, 'drag')
    assert.equal(empty.toggleNoDrag, true)
    assert.ok(empty.dragSpace >= 24, 'The toggle leaves a blank native window drag target')
    assert.equal(empty.fileOpens.length, 0)
    await capture('preview-empty')
    assert.equal((await click('.file-preview-toggle')).visible, false)
    assert.equal((await snapshot()).stored, null)
  })

  await check('44/56 default shares the header/body boundary and keeps the complete workspace', async () => {
    const state = await open()
    closeTo(state.available, 1170, 'Workspace excludes the navigation rail')
    closeTo(state.width, state.available * .56, 'Default preview ratio')
    assert.equal(state.aligned, true)
    assert.equal(state.overflow, false)
    assert.equal(state.stored, null, 'Opening must not persist a clamped ratio')
    assert.equal(state.handle.width, 1)
    assert.equal(state.lineWidth, '1px')
    const rail = await run(`(() => {
      const handle = document.querySelector('.file-preview-resize-handle')
      const top = document.querySelector('.camp-topbar').getBoundingClientRect()
      const pane = document.querySelector('.file-preview-pane').getBoundingClientRect()
      const bounds = handle.getBoundingClientRect()
      return { top: bounds.top, headerTop: top.top, x: bounds.x, paneX: pane.x,
        bottom: bounds.bottom, paneBottom: pane.bottom, hitWidth: getComputedStyle(handle, '::before').width,
        oldLine: getComputedStyle(handle, '::after').content, grip: getComputedStyle(handle.querySelector('.file-preview-splitter-grip')).opacity,
        paneBorder: getComputedStyle(document.querySelector('.file-preview-pane')).borderLeftWidth,
        tabBorder: getComputedStyle(document.querySelector('.file-preview-tabs')).borderLeftWidth }
    })()`)
    closeTo(rail.top, rail.headerTop, 'One rail spans header and body')
    closeTo(rail.x, rail.paneX, 'Rail and preview start on the same pixel')
    closeTo(rail.bottom, rail.paneBottom, 'Rail spans the entire reading plane')
    assert.equal(rail.hitWidth, '11px')
    assert.equal(rail.oldLine, 'none')
    assert.equal(rail.paneBorder, '0px')
    assert.equal(rail.tabBorder, '0px')
    assert.equal(rail.grip, '0')
    assert.deepEqual(state.aria, { min: '420', max: '750', now: '655' })
    await capture('preview-day-1440x920')
  })

  await check('continuous resizing reuses geometry observers and keeps the retained viewer aligned', async () => {
    // Exercise the real layout/CSS with a long mounted reading surface. A small
    // empty split misses style invalidation spreading through message contents.
    await run(`(() => {
      const track = document.querySelector('.timeline-track')
      const sample = track.querySelector('.safe-markdown')
      for (let index = 0; index < 120; index++) {
        const copy = sample.cloneNode(true)
        copy.dataset.resizeLoad = 'true'
        track.append(copy)
      }
    })()`)
    await begin()
    await run(`(() => {
      const anchor = document.querySelector('.file-preview-anchor')
      const observe = ResizeObserver.prototype.observe
      const measure = anchor.getBoundingClientRect
      const counts = { subscriptions: 0, measurements: 0 }
      ResizeObserver.prototype.observe = function (target, options) {
        if (target === anchor) counts.subscriptions++
        return observe.call(this, target, options)
      }
      anchor.getBoundingClientRect = function () {
        counts.measurements++
        return measure.call(this)
      }
      window.finishResizeMeasurement = () => {
        ResizeObserver.prototype.observe = observe
        anchor.getBoundingClientRect = measure
        return counts
      }
    })()`)
    await window.webContents.debugger.sendCommand('Performance.enable')
    const metrics = async () => Object.fromEntries((await window.webContents.debugger.sendCommand('Performance.getMetrics')).metrics.map(({ name, value }) => [name, value]))
    const before = await metrics()
    const contentWidthToken = () => run('getComputedStyle(document.querySelector(".timeline-track")).getPropertyValue("--file-preview-width")')
    const initialContentToken = await contentWidthToken()
    let changedContentToken
    const startX = pointer.x
    const moves = 36
    let counts
    try {
      for (let index = 1; index <= moves; index++) {
        pointer.x = startX + Math.round(150 * Math.sin(index / moves * Math.PI * 2))
        mouse('mouseMove')
        await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
        if (index === moves / 4) changedContentToken = await contentWidthToken()
      }
    } finally {
      counts = await run('window.finishResizeMeasurement()')
    }
    const after = await metrics()
    resizePerformance = { moves, ...counts,
      layouts: after.LayoutCount - before.LayoutCount,
      styleRecalculations: after.RecalcStyleCount - before.RecalcStyleCount,
      layoutMs: (after.LayoutDuration - before.LayoutDuration) * 1000,
      styleMs: (after.RecalcStyleDuration - before.RecalcStyleDuration) * 1000 }
    console.error('Continuous resize measurements:', JSON.stringify(resizePerformance))
    const state = await snapshot()
    assert.equal(state.aligned, true)
    assert.equal(state.overflow, false)
    assert.equal(state.stored, null, 'Continuous dragging never persists intermediate widths')
    await key('Escape')
    await release()
    await run('document.querySelectorAll("[data-resize-load]").forEach(node => node.remove())')
    assert.equal(counts.subscriptions, 0, 'A live drag must not recreate the anchor observer')
    assert.ok(counts.measurements <= moves + 2, 'A live drag must not synchronously remeasure after every width commit')
    assert.equal(changedContentToken, initialContentToken, 'Split geometry must not invalidate inherited styles throughout the conversation')
  })

  await check('source preview uses one read-only CodeMirror with real lines, syntax, search and stable theme updates', async () => {
    const day = await run('window.previewTest.sourceSnapshot(true)')
    assert.equal(day.fontSize, '14px')
    assert.equal(day.fontWeight, '400')
    assert.equal(day.lineHeight, '22.4px')
    assert.equal(day.contentPaddingTop, '14px')
    assert.equal(day.contentEditable, 'false')
    assert.equal(day.readOnly, 'true')
    assert.equal(day.tabIndex, '0')
    assert.notEqual(day.keywordColor, day.sourceColor, 'Loaded TS syntax receives the base theme colors')
    assert.equal(day.horizontalScroll, true, 'Long source lines scroll inside CodeMirror')
    assert.deepEqual(day.targetLines.map((line) => line.match(/readingLine\d+/)?.[0]), [
      'readingLine120', 'readingLine121', 'readingLine122'
    ])
    assert.ok(day.gutterLines.includes('120'), 'The target keeps its real file line number')
    assert.match(day.selectedText, /^const readingLine\d+/, 'Native source selection excludes gutter line numbers')
    await capture('source-reader-day')

    await run('window.previewTest.bookmarkSource()')
    const readingBeforeTheme = await run('window.previewTest.sourceSnapshot()')
    await run('window.previewTest.setTheme("night")')
    const night = await run('window.previewTest.sourceSnapshot()')
    assert.equal(night.sameEditor, true, 'Theme changes reconfigure the existing editor')
    assert.equal(night.firstVisibleLine, readingBeforeTheme.firstVisibleLine,
      'Theme changes preserve the visible source line')
    assert.notEqual(night.keywordColor, day.keywordColor, 'Night uses the dark base syntax colors')
    await capture('source-reader-night')

    await run('document.querySelector(".file-preview-tab-panel:not([hidden]) .file-preview-code").focus()')
    await key('f', [process.platform === 'darwin' ? 'meta' : 'control'])
    let searching = await run('window.previewTest.sourceSnapshot()')
    assert.equal(searching.searchVisible, true)
    assert.equal(searching.replaceVisible, false, 'Read-only search never exposes replace controls')
    await run('window.previewTest.setSourceSearch("readingLine120")')
    searching = await run('window.previewTest.sourceSnapshot()')
    assert.ok(searching.searchMatches >= 1)
    assert.equal(searching.currentMatches, 1)
    await capture('source-reader-search-night')
    await key('Escape')
    await run('window.previewTest.setTheme("day")')
  })

  await check('source select all copies the entire loaded file beyond virtualized lines and preserves read-only content', async () => {
    for (const selector of ['.file-preview-code', '.cm-content']) {
      await run(`document.querySelector(${JSON.stringify(selector)}).focus()`)
      await key('a', [process.platform === 'darwin' ? 'meta' : 'control'])
      const selected = await run('window.previewTest.sourceSelectionSnapshot()')
      assert.equal(selected.complete, true)
      assert.equal(selected.copied, selected.document, 'Copy includes all source text without gutter line numbers')
      assert.equal(selected.copied.split('\n').length, 300)
      assert.ok(selected.renderedLines < 300, 'The fixture exercises offscreen source lines')
      await window.webContents.insertText('must not edit the preview')
      assert.equal((await run('window.previewTest.sourceSelectionSnapshot()')).document, selected.document)
    }
  })

  await check('Markdown document mode preserves hierarchy and uses static shared syntax highlighting', async () => {
    await run('window.previewTest.openMarkdown()')
    const day = await run('window.previewTest.markdownSnapshot()')
    assert.equal(day.bodyFontSize, '15px')
    assert.equal(day.bodyLineHeight, '24.75px')
    assert.deepEqual([day.h1, day.h2, day.h3], ['26px', '21px', '17px'])
    assert.equal(day.codeLanguage, 'tsx')
    assert.equal(day.codeFontSize, '13px')
    assert.notEqual(day.syntaxColor, day.sourceColor)
    assert.equal(day.editorCount, 0, 'Fenced blocks render static spans, not editor instances')
    assert.equal(day.tableFontSize, '14px')
    assert.equal(day.tableScrolls, true)
    assert.ok(day.documentWidth <= 780 && day.documentWidth < day.paneWidth)
    assert.equal(day.pageOverflow, false)
    assert.match(day.metadata.text, /Metadatadocument_typefile-preview-fixture/)
    assert.match(day.metadata.text, /tags- markdown\s+- accessibility/)
    assert.match(day.metadata.text, /ownersrenderer: desktop-team\s+review: design-team/)
    assert.equal(day.metadata.background, 'rgb(244, 245, 245)')
    assert.equal(day.metadata.borderColor, 'rgb(217, 222, 225)')
    assert.equal(day.metadata.borderRadius, '8px')
    assert.equal(day.metadata.overflows, false)
    assert.equal(day.metadata.descriptionWraps, true)
    assert.equal(day.metadata.headingCount, 0, 'Metadata never enters the document heading hierarchy')

    await click('.file-preview-tab-panel:not([hidden]) .safe-markdown h1')
    for (const modifier of process.platform === 'darwin' ? ['meta', 'control'] : ['control']) {
      await key('a', [modifier])
      const text = await assertScopedSelection('.file-preview-tab-panel:not([hidden]) .file-preview-markdown-document')
      assert.ok(text.includes('document_type') && text.includes('文件预览') && text.includes('滚轮经过宽表格'),
        'Select all includes Metadata and the complete active Markdown document')
      await run('window.getSelection().removeAllRanges()')
    }
    await key('f', [process.platform === 'darwin' ? 'meta' : 'control'])
    await run('window.previewTest.setSourceSearch("文件预览")')
    await run(`window.addEventListener('keydown', event => { window.previewSelectionKey = event }, { capture: true, once: true })`)
    await key('a', [process.platform === 'darwin' ? 'meta' : 'control'])
    assert.equal(await run('window.previewSelectionKey.defaultPrevented'), false,
      'A focused find input keeps its native select-all behavior')
    window.webContents.selectAll()
    await snapshot()
    assert.equal(await run(`(() => {
      const input = document.activeElement
      return input.tagName === 'INPUT' && input.selectionStart === 0 && input.selectionEnd === input.value.length
    })()`), true, 'Native select all selects only the find query')
    await run('delete window.previewSelectionKey')
    await key('Escape')

    const reader = await run(`(() => {
      const reader = document.querySelector('.file-preview-tab-panel:not([hidden]) .file-preview-markdown')
      const table = document.querySelector('.file-preview-tab-panel:not([hidden]) .markdown-table-scroll')
      reader.scrollTop = 0
      const bounds = table.getBoundingClientRect()
      return {
        x: Math.round(bounds.left + bounds.width / 2),
        y: Math.round(bounds.top + bounds.height / 2),
        scrollHeight: reader.scrollHeight,
        clientHeight: reader.clientHeight
      }
    })()`)
    assert.ok(reader.scrollHeight > reader.clientHeight, 'The Markdown fixture has vertical reading overflow')
    await window.webContents.debugger.sendCommand('Input.dispatchMouseEvent', {
      type: 'mouseWheel', x: reader.x, y: reader.y, deltaX: 0, deltaY: 180
    })
    await snapshot()
    const readingPosition = await run(`document.querySelector(
      '.file-preview-tab-panel:not([hidden]) .file-preview-markdown'
    ).scrollTop`)
    assert.ok(readingPosition > 0, 'Vertical wheel input over a wide table continues scrolling the Markdown reader')
    await capture('markdown-reader-day')

    await run('window.previewTest.setTheme("night")')
    const night = await run('window.previewTest.markdownSnapshot()')
    assert.notEqual(night.syntaxColor, day.syntaxColor)
    assert.equal(night.metadata.background, 'rgb(40, 41, 42)')
    assert.equal(night.metadata.borderColor, 'rgb(61, 63, 65)')
    assert.equal(night.editorCount, 0)
    assert.equal(night.pageOverflow, false)
    assert.equal(await run(`document.querySelector(
      '.file-preview-tab-panel:not([hidden]) .file-preview-markdown'
    ).scrollTop`), readingPosition, 'Theme changes preserve Markdown reading position')
    await capture('markdown-reader-night')

    await click('[role="tab"][aria-label="preview-layout.ts"]')
    await click('[role="tab"][aria-label="preview-reader.md"]')
    assert.equal(await run(`document.querySelector(
      '.file-preview-tab-panel:not([hidden]) .file-preview-markdown'
    ).scrollTop`), readingPosition, 'Tab switches preserve Markdown reading position')

    await viewport(1111)
    const narrow = await run('window.previewTest.markdownSnapshot()')
    assert.match(narrow.metadata.columns, /^104px /)
    assert.equal(narrow.metadata.overflows, false)
    assert.equal(narrow.pageOverflow, false)
    await capture('markdown-reader-narrow-night')
    await viewport(2560, 1440)
    for (const theme of ['day', 'night']) {
      await run(`window.previewTest.setTheme(${JSON.stringify(theme)})`)
      await snapshot()
      const wide = await run(`(() => {
        const doc = document.querySelector('.file-preview-tab-panel:not([hidden]) .safe-markdown')
        const paragraph = [...doc.children].find(n => n.tagName === 'P')
        const table = doc.querySelector('.markdown-table-scroll')
        const tableFrame = table.closest('.markdown-table-frame')
        return { document: doc.getBoundingClientRect().width, paragraph: paragraph.getBoundingClientRect().width,
          table: tableFrame.getBoundingClientRect().width, scrolls: table.scrollWidth > table.clientWidth,
          overflow: document.documentElement.scrollWidth > innerWidth }
      })()`)
      closeTo(wide.document, 1120, 'Wide preview expands the document track')
      closeTo(wide.paragraph, 930, 'Ordinary prose retains a readable maximum')
      closeTo(wide.table, 1120, 'Wide tables can use the full artifact track')
      assert.equal(wide.overflow, false)
      await capture(`markdown-reader-${theme}-2k`)
    }
    await viewport(1440)
    await run('window.previewTest.setTheme("day"); window.previewTest.closeExtraTabs(); window.previewTest.open()')
  })

  await check('tool file links wait for the first read and open a separate tab when it fails', async () => {
    const before = await reviewSnapshot()
    const beforeLayout = await snapshot()
    await run('window.previewTest.startPendingToolPreview()')
    const whileReading = await reviewSnapshot()
    const whileReadingLayout = await snapshot()
    assert.equal(whileReading.selectedTab, before.selectedTab)
    assert.equal(whileReadingLayout.visible, beforeLayout.visible)
    assert.equal(whileReadingLayout.tabCount, beforeLayout.tabCount,
      'A Tool file link must not expose a provisional Tab while its first content read is pending')
    const pendingOpened = await run('window.previewTest.finishPendingToolPreview()')
    assert.equal(pendingOpened.kind, 'preview')
    assert.equal((await reviewSnapshot()).selectedTab, 'tool-link-preview.ts')
    await run('window.previewTest.closeExtraTabs()')
    await open()

    const beforeFailure = await reviewSnapshot()
    const beforeFailureLayout = await snapshot()
    const failed = await run('window.previewTest.openToolPreview(true)')
    const afterFailure = await reviewSnapshot()
    const afterFailureLayout = await snapshot()
    assert.equal(failed.kind, 'preview_error')
    assert.equal(afterFailure.selectedTab, 'tool-link-preview.ts，读取失败')
    assert.equal(afterFailureLayout.visible, true)
    assert.equal(afterFailureLayout.tabCount, beforeFailureLayout.tabCount + 1)
    assert.equal((await run('window.previewTest.recoverySnapshot()')).text, '无法打开文件')
    assert.equal(afterFailure.fileRestores.length, beforeFailure.fileRestores.length + 1)
    assert.equal(afterFailure.fileReads, beforeFailure.fileReads + 1)
    assert.equal(afterFailure.releases.length, beforeFailure.releases.length + 1)
    await click('[role="tab"][aria-label="preview-layout.ts"]')
    assert.equal((await reviewSnapshot()).selectedTab, beforeFailure.selectedTab)
    assert.equal((await run('window.previewTest.recoverySnapshot()')).text, undefined)
    await run('window.previewTest.closeExtraTabs()')

    const opened = await run('window.previewTest.openToolPreview(false)')
    const afterSuccess = await reviewSnapshot()
    const afterSuccessLayout = await snapshot()
    assert.equal(opened.kind, 'preview')
    assert.equal(afterSuccess.selectedTab, 'tool-link-preview.ts')
    assert.equal(afterSuccessLayout.tabCount, beforeFailureLayout.tabCount + 1)
    assert.equal(afterSuccess.fileRestores.length, beforeFailure.fileRestores.length + 2)
    assert.equal(afterSuccess.fileReads, beforeFailure.fileReads + 2)
    await run('window.previewTest.closeExtraTabs()')
    await open()
  })

  await check('hot Camp sessions retain content and read positions without reopening', async () => {
    await run('window.previewTest.openTab(0)')
    const before = await reviewSnapshot()
    assert.equal((await snapshot()).tabCount, 2)
    assert.equal(before.selectedTab, 'app.ts')

    await run('window.previewTest.switchCamp()')
    assert.equal((await snapshot()).visible, false)
    assert.equal((await snapshot()).tabCount, 0)
    await run('window.previewTest.switchCamp()')
    const restored = await reviewSnapshot()
    assert.equal((await snapshot()).visible, true)
    assert.equal((await snapshot()).tabCount, 2)
    assert.equal(restored.selectedTab, 'app.ts')
    assert.equal(restored.fileRestores.length, before.fileRestores.length)
    assert.equal(restored.fileReads, before.fileReads, 'A hot Camp performs no repeat read')
    assert.deepEqual(restored.campBindings.slice(-2), ['camp-2', 'camp-1'])

    await click('[role="tab"][aria-label="preview-layout.ts"]')
    const activated = await reviewSnapshot()
    assert.equal(activated.fileRestores.length, before.fileRestores.length)
    assert.equal(activated.fileReads, before.fileReads, 'A cached background tab performs no repeat read')

    await click('.file-preview-toggle')
    const hidden = await reviewSnapshot()
    await run('window.previewTest.switchCamp()')
    await run('window.previewTest.switchCamp()')
    assert.equal((await snapshot()).visible, false)
    assert.equal((await snapshot()).tabCount, 0)
    const stillHidden = await reviewSnapshot()
    assert.equal(stillHidden.fileRestores.length, hidden.fileRestores.length)
    assert.equal(stillHidden.fileReads, hidden.fileReads, 'A hidden Pane does not restore content')

    await click('.file-preview-toggle')
    const shown = await reviewSnapshot()
    assert.equal((await snapshot()).tabCount, 2)
    assert.equal(shown.fileRestores.length, hidden.fileRestores.length)
    assert.equal(shown.fileReads, hidden.fileReads)
    await run('window.previewTest.closeExtraTabs()')
    await open()
  })

  await check('missing files use only the centered generic file state in both themes', async () => {
    await run('window.previewTest.closeAll(); window.previewTest.openMissing()')
    const state = await run('window.previewTest.recoverySnapshot()')
    assert.equal(state.text, '无法打开文件')
    assert.equal(state.paragraphs, 1)
    assert.equal(state.buttons, 0)
    assert.equal(state.childCount, 2)
    assert.equal(state.pathVisible, false)
    assert.equal(state.resourceType, 'file')
    closeTo(state.iconWidth, 32, 'Missing file icon width')
    closeTo(state.iconHeight, 32, 'Missing file icon height')
    assert.ok(state.centeredX < 1 && state.centeredY < 1, 'Missing file state stays centered')
    assert.ok(state.borderWidths.every((width) => width === '0px'))
    assert.equal(state.background, 'rgba(0, 0, 0, 0)')
    await capture('preview-missing-day')
    await run('window.previewTest.setTheme("night")')
    await snapshot()
    assert.equal((await run('window.previewTest.recoverySnapshot()')).text, '无法打开文件')
    await capture('preview-missing-night')
    await run('window.previewTest.setTheme("day"); window.previewTest.closeAll()')
    await open()
  })

  await check('file paths use available width before truncating directories and preserve the filename in narrow panes', async () => {
    await run('window.previewTest.openPath(0)')
    const short = await run('window.previewTest.pathSnapshot()')
    assert.equal(short.pathTitle, 'crates/rovai-core/src/acp.rs')
    assert.deepEqual(short.segments.map(segment => segment.text), ['crates', 'rovai-core', 'src', 'acp.rs'])
    assert.ok(short.segments.every(segment => !segment.truncated), 'The short acp.rs path fits without any ellipses')
    await capture('preview-path-acp-day')

    await run('window.previewTest.openPath(1)')
    const wide = await run('window.previewTest.pathSnapshot()')
    assert.ok(wide.segments.every(segment => !segment.truncated), 'Directory character limits cannot truncate a path that fits')
    assert.equal(wide.pathOverflow, false)

    await viewport(1_111)
    const narrow = await run('window.previewTest.pathSnapshot()')
    assert.equal(narrow.pathOverflow, false)
    assert.equal(narrow.segments[1].truncated, true, 'An overlong middle directory yields space')
    assert.equal(narrow.segments.at(-1).truncated, false, 'The filename stays readable')
    assert.ok(narrow.segments.at(-1).right <= narrow.partsRight + 1, 'The filename remains inside the path row')
    await run('window.previewTest.setTheme("night")')
    await snapshot()
    await capture('preview-path-narrow-night')

    await viewport(2_560, 1_440)
    const expanded = await run('window.previewTest.pathSnapshot()')
    assert.ok(expanded.segments.every(segment => !segment.truncated), 'Widening the pane restores the complete path')
    await capture('preview-path-wide-night')
    await run('window.previewTest.setTheme("day"); window.previewTest.closeExtraTabs()')
    await viewport(1_440)
    await open()
  })

  await check('external files show their opened location and the path control reveals the exact file', async () => {
    await run('window.previewTest.openExternal()')
    const external = await run('window.previewTest.pathSnapshot()')
    assert.equal(external.pathVisible, true)
    assert.equal(external.pathTitle, '~/Desktop/Reports/report.ts')
    assert.equal(external.pathLabel, '在文件夹中显示 ~/Desktop/Reports/report.ts')
    assert.equal(external.tooltipText, '~/Desktop/Reports/report.ts')
    assert.equal(external.pathButton, true)
    await click('.file-preview-tab-panel:not([hidden]) .file-preview-path-button')
    assert.equal((await run('window.previewTest.revealCalls()')).length, 1)
    assert.equal((await run('window.previewTest.pathSnapshot()')).tooltipVisible, true,
      'Hovering the path control exposes the complete path')
    await capture('preview-external-path-day')
    await run('window.previewTest.closeExtraTabs()')
    await open()
  })

  await check('attachment display names remove the path row and return its height to the viewer', async () => {
    const projectFile = await run('window.previewTest.pathSnapshot()')
    assert.equal(projectFile.pathVisible, true)
    closeTo(projectFile.pathHeight, 33, 'Project-relative path row height')
    assert.equal(projectFile.updateVisible, false)
    await run('window.previewTest.openAttachment()')
    const fileNameOnly = await run('window.previewTest.pathSnapshot()')
    assert.equal(fileNameOnly.pathVisible, false)
    assert.equal(fileNameOnly.pathHeight, 0)
    assert.equal(fileNameOnly.updateVisible, false)
    closeTo(fileNameOnly.contentTop, fileNameOnly.panelTop, 'Attachment viewer reclaims the path row')
    await capture('preview-attachment-name-only-day')
    await run('window.previewTest.closeExtraTabs()')
    await open()
  })

  await check('tabs shrink equally before minimum-width overflow, and expand again after closing', async () => {
    // The fixed directory control occupies one additional 36px toolbar slot.
    await viewport(1_604)
    const tabs = async () => { await snapshot(); return run('window.previewTest.tabSnapshot()') }
    const equalWidths = (state, width) => state.tabs.forEach(tab => closeTo(tab.width, width, 'Equal tab widths'))
    await run('window.previewTest.openTab(0)')
    await run('window.previewTest.openTab(1)')
    const roomy = await tabs()
    equalWidths(roomy, 180)
    assert.equal(roomy.overflow, false)
    assert.deepEqual(roomy.edges, { left: false, right: false })
    assert.ok(roomy.tabs.every(tab => !tab.faded))
    await capture('tabs-roomy-day')

    await run('window.previewTest.openTab(2)')
    const shrinking = await tabs()
    assert.equal(shrinking.tabs.length, 4)
    assert.ok(shrinking.tabs[0].width > 120 && shrinking.tabs[0].width < 180)
    equalWidths(shrinking, shrinking.tabs[0].width)
    assert.equal(shrinking.overflow, false, 'Tabs fit by shrinking before horizontal scrolling is needed')
    assert.deepEqual(shrinking.edges, { left: false, right: false }, 'Arrows never consume space or cause early overflow')
    assert.ok(shrinking.tabs.every(tab => !tab.faded), 'Text must not fade before the minimum tab width')
    await capture('tabs-shrinking-day')

    await run('window.previewTest.openTab(3)')
    const crowded = await tabs()
    equalWidths(crowded, 120)
    assert.equal(crowded.overflow, true)
    assert.ok(crowded.tabs.every(tab => tab.faded))
    assert.ok(crowded.tabs.every(tab => tab.iconWidth === (tab.fileIcon ? 16 : 14) && tab.closeWidth === 24))
    await capture('tabs-minimum-day')

    await run('document.querySelector("[role=tab]").focus()')
    await key('End')
    await key('Enter')
    const focused = await tabs()
    const selected = focused.tabs.find(tab => tab.selected)
    assert.ok(selected.left >= focused.left - 1 && selected.right <= focused.right + 1,
      'Keyboard activation keeps the complete selected tab reachable through overflow')
    await click('.file-preview-tab.is-active .file-preview-tab-close')
    const closed = await tabs()
    assert.equal(closed.tabs.length, 4)
    closeTo(closed.tabs[0].width, shrinking.tabs[0].width, 'Closing a tab returns space to the remaining tabs')
    assert.equal(closed.overflow, false)
    assert.deepEqual(closed.edges, { left: false, right: false })
    assert.ok(closed.tabs.every(tab => !tab.faded))

    await viewport(1_200)
    equalWidths(await tabs(), 120)
    assert.equal((await tabs()).overflow, true)
    await run('window.previewTest.setTheme("night")')
    await snapshot()
    await capture('tabs-minimum-night')
    await viewport(1_604)
    const expanded = await tabs()
    closeTo(expanded.tabs[0].width, shrinking.tabs[0].width, 'Widening the preview expands tabs')
    assert.equal(expanded.overflow, false)
    assert.deepEqual(expanded.edges, { left: false, right: false }, 'Widening hides both arrows when all tabs fit')
    assert.ok(expanded.tabs.every(tab => !tab.faded))
    await capture('tabs-shrinking-night')
    await run('window.previewTest.setTheme("day"); window.previewTest.closeExtraTabs()')
    await open()
    equalWidths(await tabs(), 180)
    assert.equal((await snapshot()).stored, null, 'Tab layout does not write preview width preferences')
    await viewport(1_440)
  })

  await check('edge arrows track overflow and scroll without changing the active file or reading positions', async () => {
    const tabs = async () => { await snapshot(); return run('window.previewTest.tabSnapshot()') }
    const settledTabs = async () => {
      let previous = -1
      let stable = 0
      for (let attempt = 0; attempt < 30; attempt += 1) {
        await new Promise(resolve => setTimeout(resolve, 50))
        const state = await tabs()
        stable = Math.abs(state.scrollLeft - previous) < .1 ? stable + 1 : 0
        if (stable >= 2) return state
        previous = state.scrollLeft
      }
      throw new Error('Tab scrolling did not settle')
    }
    const reading = () => run(`({
      selected: document.querySelector('[role="tab"][aria-selected="true"]').id,
      conversation: document.querySelector('.camp-timeline').scrollTop,
      file: document.querySelector('.file-preview-tab-panel:not([hidden]) .file-preview-code .cm-scroller').scrollTop
    })`)
    for (let index = 0; index < 8; index += 1) await run(`window.previewTest.openTab(${index})`)
    await run('window.previewTest.sourceSnapshot(true)')
    await snapshot()
    await run(`document.querySelector('.camp-timeline').scrollTop = 180;
      document.querySelector('.file-preview-tab-panel:not([hidden]) .file-preview-code .cm-scroller').scrollTop = 360`)
    const before = await reading()
    const end = await tabs()
    assert.deepEqual(end.edges, { left: true, right: false }, 'Opening the last tab reveals the right endpoint')
    assert.ok(end.tabs.every(tab => tab.width === 120))
    await capture('tabs-scroll-end-day')

    await click('.file-preview-tab-scroll.is-left')
    const middle = await settledTabs()
    assert.ok(middle.scrollLeft > 0 && middle.scrollLeft < end.scrollLeft, 'The left button scrolls toward earlier tabs')
    assert.deepEqual(middle.edges, { left: true, right: true })
    assert.deepEqual(await reading(), before, 'Scrolling does not activate a file or move either reading plane')
    await capture('tabs-scroll-middle-day')

    await run('document.querySelector(".file-preview-tab-scroll.is-left").focus()')
    await key('Enter')
    const start = await settledTabs()
    closeTo(start.scrollLeft, 0, 'Repeated left navigation reaches the beginning')
    assert.deepEqual(start.edges, { left: false, right: true })
    assert.equal(start.tabs[0].focused, true, 'A disappearing arrow returns keyboard focus to the boundary tab')
    assert.deepEqual(await reading(), before)

    await window.webContents.debugger.sendCommand('Input.dispatchMouseEvent', {
      type: 'mouseWheel', x: (start.left + start.right) / 2, y: start.top + 14, deltaX: 130, deltaY: 0
    })
    const wheeled = await settledTabs()
    assert.ok(wheeled.scrollLeft > 0, 'Horizontal wheel input remains usable')
    assert.deepEqual(wheeled.edges, { left: true, right: true }, 'Wheel input refreshes the edge buttons')
    assert.deepEqual(await reading(), before)

    await click('.file-preview-tab-scroll.is-right')
    let right = await settledTabs()
    if (right.edges.right) { await click('.file-preview-tab-scroll.is-right'); right = await settledTabs() }
    closeTo(right.scrollLeft, right.maximum, 'The right button reaches the end')
    assert.deepEqual(right.edges, { left: true, right: false })
    assert.deepEqual(await reading(), before)

    await run('document.querySelectorAll("[role=tab]")[3].focus({ preventScroll: true })')
    const focused = await tabs()
    const focusedTab = focused.tabs.find(tab => tab.focused)
    assert.ok(focusedTab.left >= focused.visibleLeft - 1 && focusedTab.right <= focused.visibleRight + 1,
      'Keyboard focus reveals the entire tab and close control clear of both arrows')
    assert.deepEqual(await reading(), before, 'Moving focus retains manual tab activation')

    await window.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }]
    })
    await run('document.querySelector(".file-preview-tab-scroll.is-right").focus()')
    await key('Enter')
    const reduced = await tabs()
    closeTo(reduced.scrollLeft, reduced.maximum, 'Reduced motion jumps directly to the scroll target')
    assert.equal(reduced.tabs.at(-1).focused, true)
    await run('window.previewTest.setTheme("night")')
    await snapshot()
    await capture('tabs-scroll-end-night')
    await window.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [] })
    await run(`window.previewTest.setTheme("day");
      document.querySelector('.camp-timeline').scrollTop = 0;
      window.previewTest.closeExtraTabs()`)
    await open()
    assert.deepEqual((await tabs()).edges, { left: false, right: false })
  })

  await check('dragging left protects the conversation minimum and commits only on release', async () => {
    const moving = await drag(750)
    closeTo(moving.conversation, 420, 'Conversation minimum')
    assert.equal(moving.lineWidth, '1px')
    assert.equal(moving.hint, '继续拖动收起会话')
    assert.equal(moving.aligned, true)
    assert.equal(moving.stored, null)
    const done = await release()
    closeTo(Number(done.stored) * done.available, 750, 'Committed preview width')
    assert.equal(done.resizing, false)
    await reset()
  })

  await check('conversation folds flush with navigation while held and reverses without losing reading state', async () => {
    await run('window.previewTest.bookmark(); document.querySelector(".camp-timeline").scrollTop = 200')
    const before = await snapshot()
    await drag(1_000)
    await new Promise(resolve => setTimeout(resolve, 220))
    const held = await snapshot()
    assert.equal(held.expanded, true)
    closeTo(held.width, held.available, 'Full preview occupies the entire content area')
    closeTo(held.conversation, 0, 'Conversation leaves no restore rail')
    assert.equal(held.phase, 'collapsed')
    pointer.x += 300
    mouse('mouseMove')
    const reversed = await snapshot()
    assert.equal(reversed.expanded, false)
    closeTo(reversed.width, 700, 'Reversal keeps the latest pointer position')
    assert.equal(reversed.timelineScroll, before.timelineScroll)
    await release()
    await drag(1_000)
    await new Promise(resolve => setTimeout(resolve, 220))
    const folded = await release()
    assert.equal(folded.handle, null, 'No displaced restore handle remains after release')
    assert.equal(folded.expanded, true)
    await capture('preview-expanded-day')
    const restored = await click('.file-preview-expand-toggle')
    closeTo(restored.width, 700, 'Restore returns to the useful split width')
    assert.equal(restored.timelineScroll, before.timelineScroll)
    assert.equal(restored.sameViewer, true)
    assert.equal(restored.sameEditor, true)
    assert.equal(restored.scroll, 640)
    await click('.file-preview-expand-toggle')
    for (const action of ['openExecution()', 'openActivity()', 'open()']) {
      await run('window.previewTest.' + action)
      const selected = await snapshot()
      assert.equal(selected.expanded, true, 'Switching preview kinds retains expanded mode')
      closeTo(selected.width, selected.available, 'Every preview kind fills the content area')
    }
    await run('window.previewTest.setTheme("night")')
    await capture('preview-expanded-night')
    await key('Escape')
    assert.equal((await snapshot()).expanded, false, 'Escape restores split mode')
    await run('window.previewTest.setTheme("day"); window.previewTest.closeExtraTabs()')
    await open()
    await reset()
  })

  await check('the minimum is stable and releasing inside the threshold never collapses', async () => {
    const moving = await drag(380)
    closeTo(moving.width, 420, 'Minimum preview width')
    await new Promise(resolve => setTimeout(resolve, 400))
    assert.equal((await snapshot()).visible, true, 'Holding at the minimum without further travel does not close')
    closeTo((await release()).width, 420, 'Release keeps the visible minimum')
    await drag(380)
    const done = await release()
    assert.equal(done.visible, true)
    closeTo(done.width, 420, 'Early release commits the minimum without rebound')
    await new Promise(resolve => setTimeout(resolve, 400))
    assert.equal((await snapshot()).visible, true, 'No delayed close after release')
  })

  await check('drag-to-close keeps the preferred ratio, file tab, reading position and draft', async () => {
    await run('window.previewTest.bookmark()')
    const before = await snapshot()
    const moving = await drag(319)
    await new Promise(resolve => setTimeout(resolve, 220))
    const held = await snapshot()
    closeTo(held.width, 0, 'The preview fully folds while the pointer remains held')
    assert.equal(held.phase, 'collapsed')
    assert.equal(held.resizing, true, 'Capture remains active for reversal')
    await capture('preview-held-fold')
    await release()
    await new Promise(resolve => setTimeout(resolve, 200))
    const closed = await snapshot()
    assert.equal(closed.visible, false)
    assert.equal(closed.handle, null)
    assert.equal(closed.tabCount, 0, 'Hidden preview tabs leave the persistent toggle available')
    assert.equal((await reviewSnapshot()).toggleVisible, true)
    closeTo(closed.conversation, closed.available, 'Conversation reclaims the full width')
    assert.equal(closed.stored, before.stored)
    assert.match(closed.focused, /camp-timeline/)
    const reopened = await open()
    closeTo(reopened.width, before.width, 'Reopen last stable width')
    assert.equal(reopened.tabCount, 1)
    assert.equal(reopened.sameViewer, true)
    assert.equal(reopened.scroll, 640)
    assert.equal(reopened.draft, '保留这条未发送草稿')
  })

  await check('fast release uses its final coordinate even without a move frame', async () => {
    const start = await begin()
    pointer.x += Math.round(start.width - 500)
    closeTo((await release()).width, 500, 'Final release width without a move event')
    const next = await begin()
    pointer.x += Math.round(next.width - 340)
    await release()
    await new Promise(resolve => setTimeout(resolve, 220))
    assert.equal((await snapshot()).visible, false, 'Fast release beyond the threshold closes immediately')
    closeTo((await open()).width, 500, 'Collapse retains the useful pre-gesture width')
    await run('document.querySelector(".file-preview-resize-handle").focus()')
    closeTo((await key('Home')).width, 420, 'Keyboard reset for the following cancellation cases')
  })

  await check('Escape rolls back; native interruption settles the last observed coordinate', async () => {
    const before = await snapshot()
    await drag(280)
    await key('Escape')
    const cancelled = await release()
    assert.equal(cancelled.visible, true)
    assert.equal(cancelled.stored, before.stored)
    closeTo(cancelled.width, before.width, 'Escape restores the initial width')
    for (const finish of [() => run('window.previewTest.cancelPointer()'), () => run('window.previewTest.cancelPointer(true)'), () => run('window.dispatchEvent(new Event("blur"))')]) {
      await drag(500)
      await finish()
      const done = await release()
      closeTo(done.width, 500, 'Native interruption commits the latest width')
      closeTo(Number(done.stored) * done.available, 500, 'Latest width persists')
      assert.equal(done.resizing, false)
      await run('document.querySelector(".file-preview-resize-handle").focus()')
      await key('Home')
    }
  })

  await check('keyboard resize uses 24/80px steps, double click resets, Delete and Backspace close', async () => {
    await run('document.querySelector(".file-preview-resize-handle").focus()')
    for (const [code, modifiers, expected] of [
      ['Left', [], 444], ['Left', ['shift'], 524], ['Right', [], 500], ['Right', ['shift'], 420], ['Right', [], 420]
    ]) closeTo((await key(code, modifiers)).width, expected, 'Keyboard preview width')
    assert.equal(Number((await reset()).stored), .56, 'Default ratio reset')
    for (const code of ['Delete', 'Backspace']) {
      await run('document.querySelector(".file-preview-resize-handle").focus()')
      assert.equal((await key(code)).visible, false)
      assert.equal((await open()).stored, '0.56')
    }
  })

  await check('container resize settles active dragging within the new bounds', async () => {
    await drag(700)
    await viewport(1_130)
    const done = await release()
    closeTo(done.width, 440, 'Container clamps while preserving the conversation')
    assert.notEqual(done.stored, '0.56', 'The last observed position replaces the old preference')
    assert.equal(done.resizing, false)
    const restored = await viewport(1_440)
    closeTo(restored.width, restored.available * Number(done.stored), 'Committed ratio after window expands')
    assert.equal(restored.aligned, true)
    await reset()
  })

  await check('actual workspace threshold replaces the conversation and returns without losing content', async () => {
    const split = await viewport(1_111)
    assert.equal(split.compact, false)
    closeTo(split.conversation, 420, 'Last split conversation width')
    const compact = await viewport(1_110)
    assert.equal(compact.compact, true)
    assert.equal(compact.returnVisible, false)
    assert.equal(compact.controlsVisible, false)
    assert.equal(compact.handle, null)
    assert.equal(compact.aligned, true)
    assert.equal(compact.overflow, false)
    assert.equal(compact.focused, 'file-preview-tab-activate')
    closeTo(compact.width, compact.available, 'Compact preview width')
    await click('.file-preview-toggle[aria-controls="file-preview-pane"]')
    const back = await snapshot()
    assert.equal(back.visible, false)
    assert.equal(back.controlsVisible, true)
    assert.equal(back.focused, 'file-preview-toggle')
    assert.equal(back.stored, '0.56')
    await open()
    await viewport(1_040, 700)
    await capture('preview-day-1040x700')
  })

  await check('compact conversation follows its own width on a 2560px desktop without remounting content', async () => {
    const wide = await viewport(2_560, 1_440)
    await run('window.previewTest.bookmark()')
    for (const conversationWidth of [481, 480, 450, 420]) {
      const moving = await drag(wide.available - conversationWidth)
      closeTo(moving.conversation, conversationWidth, 'Requested conversation width')
      const layout = await conversationSnapshot()
      assert.deepEqual(layout.overflows, [], 'Conversation, cards and Composer must not overflow')
      closeTo(layout.task.left, layout.files.left, 'Task and Files Changed stay aligned')
      closeTo(layout.task.right, layout.files.right, 'Both cards share the right boundary')
      assert.equal(layout.viewLabel, '查看变化')
      assert.equal(layout.fileStatsFit, true)
      assert.deepEqual(layout.fileStats, ['+123−45', '+124−46'])
      assert.equal(layout.pathTruncated, true, 'Long paths give space to the statistics')
      assert.equal(layout.fileNamesFit, true, 'Directory truncation preserves the filenames')
      assert.ok(layout.attachment.width >= 28 && layout.attachment.height >= 28, 'Attachment hit target is preserved')
      assert.ok(layout.send.height >= 28 && layout.stop.height >= 28, 'Primary actions retain their hit targets')
      assert.equal(layout.codeScrolls, true)
      assert.equal(layout.tableScrolls, true)
      if (conversationWidth <= 480) {
        assert.equal(layout.glyphWidth, 26)
        assert.equal(layout.filesGlyphWidth, 24)
        assert.equal(layout.chevronVisible, false)
        assert.equal(layout.hintVisible, false)
        closeTo(layout.task.left, layout.track.left, 'Compact task removes its left indent')
        closeTo(layout.task.width, layout.track.width, 'Compact task uses the reading track')
        assert.ok(layout.noteBody.top >= layout.noteLabel.bottom, 'Task status explanation stacks vertically')
        closeTo(layout.composer.left - layout.pane.left, 12, 'Compact Composer gutter')
      } else {
        assert.equal(layout.glyphWidth, 30)
        assert.equal(layout.chevronVisible, true)
        assert.equal(layout.hintVisible, true)
        closeTo(layout.task.left - layout.track.left, 42, 'Standard card indent stays unchanged')
      }
      const done = await release()
      assert.equal(done.sameEditor, true)
      assert.equal(done.sameTimeline, true)
      assert.equal(done.sameTask, true)
      assert.equal(done.sameViewer, true)
      assert.equal(done.draft, '保留这条未发送草稿')
      await capture(`conversation-day-${conversationWidth}px`, { x: 270, y: 0, width: 600, height: 1440 })
    }
  })

  await check('compact find owns the tool area and approval/recovery stay above the same Composer', async () => {
    await run('window.previewTest.find(true)')
    const finding = await conversationSnapshot()
    assert.equal(finding.viewSwitcherVisible, false)
    assert.equal(finding.findOverflow, false)
    assert.ok(finding.find.left >= finding.pane.left && finding.find.right <= finding.pane.right)
    await capture('conversation-find-420px', { x: 270, y: 0, width: 600, height: 1440 })
    await run('document.querySelector(".conversation-find-icon-button.close").click()')
    assert.equal((await conversationSnapshot()).viewSwitcherVisible, true)
    await viewport(2_560, 700)
    await run('window.previewTest.docks("both")')
    const docked = await conversationSnapshot()
    assert.deepEqual(docked.overflows, [])
    assert.equal(docked.approvalHeadingSingleLine, true)
    assert.equal(docked.recoveryTextWraps, true)
    assert.equal(docked.approvalActionsVisible, true, 'The sample approval options are fully readable')
    closeTo(docked.approval.width, docked.pane.width - 24, 'Approval keeps the compact conversation gutters')
    closeTo(docked.approval.left, docked.pane.left + 12, 'Approval is centered in the conversation column')
    closeTo(docked.recovery.width, docked.approval.width, 'Recovery follows the same compact width')
    assert.ok(docked.approval.bottom <= docked.composer.top && docked.recovery.bottom <= docked.composer.top)
    assert.ok(docked.composer.bottom <= 700, 'Both docks keep the Composer within the window')
    assert.equal((await snapshot()).sameEditor, true)
    await capture('conversation-approval-recovery-420px', { x: 270, y: 0, width: 600, height: 700 })
    await run('window.previewTest.docks("none")')
    await reset()
  })

  await check('wide, night and 200% reduced-motion layouts preserve one boundary without overflow', async () => {
    await run('window.previewTest.setTheme("night")')
    const wide = await viewport(2_560, 1_440)
    closeTo(wide.width, wide.available * .56, 'Wide preview ratio')
    assert.equal(wide.aligned, true)
    assert.equal(wide.overflow, false)
    await capture('preview-night-2560x1440')
    await drag(wide.available - 450)
    await release()
    await capture('conversation-night-450px', { x: 270, y: 0, width: 600, height: 1440 })
    await reset()
    await viewport(1_440)
    await window.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }]
    })
    window.webContents.setZoomFactor(2)
    const zoomed = await snapshot()
    assert.equal(zoomed.compact, true)
    assert.equal(zoomed.reducedMotion, true)
    assert.equal(zoomed.aligned, true)
    assert.equal(zoomed.overflow, false)
    assert.ok(Number.parseFloat(zoomed.transition) <= .00001, 'Reduced motion disables visible layout transitions')
    await capture('preview-night-200-percent-reduced-motion')
    window.webContents.setZoomFactor(1)
    await viewport(1_440)
  })

  await check('Camp changes release capture and reload restores the saved ratio from local storage', async () => {
    await drag(300)
    await run('window.previewTest.switchCamp()')
    const changed = await release()
    assert.equal(changed.visible, false)
    assert.equal(changed.resizing, false)
    assert.equal(changed.stored, '0.56')
    await new Promise(resolve => {
      window.webContents.once('did-finish-load', resolve)
      window.webContents.reload()
    })
    const reopened = await open()
    closeTo(reopened.width, reopened.available * .56, 'Reloaded ratio')
    assert.equal(reopened.stored, '0.56')
  })

  await check('File Change opens beside the unchanged conversation with its own tab and immutable evidence', async () => {
    await run('window.previewTest.setTheme("day"); window.previewTest.bookmark()')
    const before = await snapshot()
    const reads = (await reviewSnapshot()).fileReads
    const opened = await click('.run-file-change-file')
    assert.equal(opened.controlsVisible, true)
    assert.equal(opened.sameEditor, true)
    assert.equal(opened.sameTimeline, true)
    assert.equal(opened.sameViewer, true)
    closeTo(opened.width, before.width, 'Review uses the same preview ratio')
    assert.equal(opened.tabCount, 2)
    const review = await reviewSnapshot()
    assert.equal(review.reviewInPreview, true)
    assert.match(review.selectedTab, /^File Change·very-long-file-preview-name\.tsx$/)
    assert.match(review.text, /历史新内容/)
    assert.equal(review.fileReads, reads, 'Historical review never reads the working file')
    assert.deepEqual(review.reviewRequests, [{ threadId: 'camp-1', agentRunId: 'run-1', executionEpoch: 1 }])
    assert.deepEqual(review.tabs.map(tab => tab.icon), ['file', 'file_change'])
    assert.ok(review.tabs.every(tab => tab.iconVisible && tab.noDrag))
    assert.equal(review.headerDrag, 'drag')
    assert.ok(review.dragSpace >= 24)
    assert.equal(review.pickerVisible, true)
    assert.equal(review.sidebarVisible, false)
    assert.equal(review.toolbarHeight, 40)
    assert.equal(review.diffStart, review.toolbarHeight)
    assert.equal(review.toolbarStatsVisible, true)
    assert.equal(review.horizontalScroll, false, 'Short diff lines do not force a full-page minimum width')
    assert.deepEqual(review.overflow, [])
    await capture('file-change-day-1440x920')
  })

  await check('420px review keeps navigation and current-file access while restoring the review tab state', async () => {
    await drag(420)
    await release()
    await run('window.previewTest.selectChangedFile(1)')
    await run('window.previewTest.bookmarkReview()')
    const narrow = await reviewSnapshot()
    assert.equal(narrow.selectedTab, 'File Change·styles.css')
    assert.match(narrow.selectedFile, /styles\.css$/)
    assert.equal(narrow.pickerVisible, true)
    assert.equal(narrow.toolbarHeight, 40)
    assert.equal(narrow.diffStart, narrow.toolbarHeight)
    assert.equal(narrow.horizontalScroll, true, 'Long diff lines scroll inside their own reading surface')
    assert.deepEqual(narrow.overflow, [])
    await capture('file-change-day-420px')
    await run('document.querySelector(".agent-run-file-review-open-current").focus()')
    await key('Enter')
    const current = await reviewSnapshot()
    assert.equal(current.selectedTab, 'styles.css')
    assert.equal(current.reviewVisible, false)
    assert.equal(current.tabs.length, 3)
    assert.equal((await snapshot()).focused, 'file-preview-tab-activate', 'Opening from a hidden review transfers keyboard focus to the current file tab')
    assert.deepEqual(current.fileOpens.at(-1), {
      kind: 'run_evidence', threadId: 'camp-1', agentRunId: 'run-1', executionEpoch: 1,
      evidenceFileId: 'file-1', action: 'open_current'
    })
    await click('[role="tab"][aria-label="File Change·styles.css"]')
    const restored = await reviewSnapshot()
    assert.equal(restored.sameReview, true)
    assert.equal(restored.reviewScroll, 640)
    assert.equal(restored.reviewRequests.length, 1)
    await run('window.previewTest.openReview(1)')
    assert.equal((await snapshot()).tabCount, 3, 'Opening the same run reuses its review tab')
    assert.equal((await reviewSnapshot()).reviewRequests.length, 1)
    await click('[aria-label="关闭 styles.css"]')
    assert.equal((await snapshot()).tabCount, 2)
    await reset()
  })

  await check('review epochs stay separate, retry stays in preview, and closing reviews never releases a file handle', async () => {
    const before = await reviewSnapshot()
    await run('window.previewTest.otherEpoch(true)')
    const failed = await reviewSnapshot()
    assert.equal(failed.tabs.length, 3)
    assert.match(failed.error, /文件变化暂时无法读取/)
    assert.equal((await snapshot()).controlsVisible, true)
    await click('.file-preview-tab-panel:not([hidden]) .agent-run-file-review-state button')
    assert.equal((await reviewSnapshot()).error, undefined)
    assert.equal((await reviewSnapshot()).fileReads, before.fileReads)
    await click('[aria-label="关闭 File Change·styles.css"]')
    assert.deepEqual((await reviewSnapshot()).releases, before.releases)
    await viewport(2_560, 1_440)
    await run('window.previewTest.setTheme("night")')
    assert.equal((await reviewSnapshot()).sidebarVisible, true)
    assert.deepEqual((await reviewSnapshot()).overflow, [])
    await capture('file-change-night-2560x1440')
    await viewport(1_110)
    assert.equal((await snapshot()).returnVisible, false)
    assert.equal((await reviewSnapshot()).reviewVisible, true)
    await click('.file-preview-toggle')
    assert.equal((await snapshot()).controlsVisible, true)
    await click('.file-preview-toggle')
    assert.equal((await reviewSnapshot()).reviewVisible, true)
    assert.equal((await snapshot()).stored, '0.56')
    await run('window.previewTest.closeAll()')
    assert.equal((await snapshot()).visible, false)
    assert.equal((await reviewSnapshot()).toggleVisible, true)
    await click('.file-preview-toggle')
    assert.equal((await reviewSnapshot()).emptyVisible, true)
    assert.equal((await snapshot()).focused, 'file-preview-toggle')
    await click('.file-preview-toggle[aria-controls="file-preview-pane"]')
    await viewport(1_440)
    await run('window.previewTest.openReview(); window.previewTest.switchCamp()')
    assert.equal((await snapshot()).visible, false)
    await run('window.previewTest.openReview()')
    assert.equal((await snapshot()).visible, false, 'A stale card cannot open review in another Camp')
  })
  await check('file find owns independent queries, keeps Markdown nodes, and traverses immutable changes', async () => {
    await run('window.previewTest.switchCamp(); window.previewTest.setTheme("day")')
    await run('window.previewTest.closeAll(); window.previewTest.find(false)')
    await run('window.previewTest.openMarkdown()')
    await click('.file-preview-find-trigger')
    await run('window.previewTest.setSourceSearch("文件预览")')
    let found = await run('window.previewTest.findSnapshot()')
    assert.equal(found.count, '1 / 2')
    assert.equal(found.marked, 2, 'A match can span Markdown inline formatting without changing text')
    assert.equal(found.current, '文件预览')
    assert.equal(found.nativePanel, false)
    await run('window.findDocumentNode = document.querySelector(".file-preview-markdown-document")')
    await click('.file-find-form [aria-label="下一个匹配"]')
    assert.equal((await run('window.previewTest.findSnapshot()')).count, '2 / 2')
    await capture('file-find-markdown-day')
    await click('.timeline-track > h2')
    assert.equal((await run('window.previewTest.findSnapshot()')).visible, false)
    assert.equal(await run('window.findDocumentNode === document.querySelector(".file-preview-markdown-document")'), true)
    await key('f', [process.platform === 'darwin' ? 'meta' : 'control'])
    assert.equal((await run('window.previewTest.findSnapshot()')).visible, false, 'Conversation shortcut does not open file find')
    await run('document.querySelector(".conversation-find-form input").value = "会话专用"')
    await click('.file-preview-find-trigger')
    assert.match(await run('window.previewTest.findableMarkdownText()'), /document_type/,
      'The Markdown find index includes visible Metadata fields')
    await run('window.previewTest.setSourceSearch("document_type")')
    found = await run('window.previewTest.findSnapshot()')
    assert.equal(found.count, '1 / 1', 'File find includes visible Metadata fields')
    assert.equal(found.current, 'document_type')
    await run('window.previewTest.setSourceSearch("文件预览")')
    found = await run('window.previewTest.findSnapshot()')
    assert.equal(found.conversationQuery, '会话专用')
    assert.equal(found.query, '文件预览')
    await key('Escape')
    await run('window.previewTest.find(false)')
    await click('.file-preview-toggle')
    assert.equal((await run('window.previewTest.findSnapshot()')).toggleBackground, 'rgba(0, 0, 0, 0)')
    await click('.file-preview-toggle')
    assert.notEqual((await run('window.previewTest.findSnapshot()')).toggleBackground, 'rgba(0, 0, 0, 0)')
    await run('window.previewTest.openReview()')
    await click('.file-preview-find-trigger')
    await run('window.previewTest.setSourceSearch("历史新内容 1")')
    const currentFile = await run('window.previewTest.findSnapshot()')
    assert.equal(currentFile.count, '1 / 35')
    await run('const scope = document.querySelector(".file-find-scope-row select"); scope.value = "all"; scope.dispatchEvent(new Event("change", { bubbles: true }))')
    await run('window.previewTest.setSourceSearch("历史新内容 1")')
    assert.equal((await run('window.previewTest.findSnapshot()')).count, '1 / 71')
    await click('.file-find-form [aria-label="上一个匹配"]')
    await snapshot()
    found = await run('window.previewTest.findSnapshot()')
    assert.equal(found.selectedFile, 'file-1')
    assert.equal(found.count, '71 / 71')
    assert.equal(found.current, '历史新内容 1')
    await capture('file-find-diff-all-day')
    await click('.file-find-form [aria-label="查找选项"]')
    await click('.file-find-options button:last-child')
    await run('window.previewTest.setSourceSearch("(")')
    assert.match((await run('window.previewTest.findSnapshot()')).error, /正则表达式无效/)
    await key('Escape')
  })
  await check('compact changed-file picker filters, scrolls, supports keyboard cancellation, and keeps live code typography', async () => {
    await viewport(1_440)
    await run('window.previewTest.openFileReviewFixture("many")')
    await drag(420)
    await release()
    const before = await reviewSnapshot()
    await click('.file-preview-tab-panel:not([hidden]) .agent-run-file-review-diff-line.is-addition code')
    await key('a', [process.platform === 'darwin' ? 'meta' : 'control'])
    await assertScopedSelection('.file-preview-tab-panel:not([hidden]) .agent-run-file-review-blocks')
    await run('window.getSelection().removeAllRanges()')
    const typography = () => run(`(() => {
      const row = document.querySelector('.file-preview-tab-panel:not([hidden]) .agent-run-file-review-diff-line.is-addition');
      const code = row.querySelector('code');
      return { font: getComputedStyle(code).fontSize, lineHeight: getComputedStyle(code).lineHeight,
        columns: row.children.length, numbersFit: [...row.querySelectorAll('span')].every(node => node.scrollWidth <= node.clientWidth),
        hunk: !!row.closest('.agent-run-file-review-block').querySelector('.is-hunk') };
    })()`)
    for (const size of [14, 24]) {
      await run(`window.previewTest.setCodeFontSize(${size})`)
      const text = await typography()
      assert.equal(text.font, `${size}px`, 'Full diff follows production reading preferences')
      closeTo(Number.parseFloat(text.lineHeight), size * 1.6, 'Code line height')
      assert.equal(text.columns, 4)
      assert.equal(text.numbersFit, true)
      assert.deepEqual((await reviewSnapshot()).overflow, [])
    }
    await run('window.previewTest.setCodeFontSize(14)')
    await click('.file-preview-tab-panel:not([hidden]) .changed-file-trigger')
    assert.equal(await run('document.activeElement.getAttribute("aria-label")'), '筛选变更文件')
    assert.equal(await run('document.querySelectorAll(".changed-file-option").length'), 32)
    await window.webContents.insertText('no-matching-file')
    await snapshot()
    assert.equal(await run('document.querySelectorAll(".changed-file-option").length'), 0)
    await key('Enter')
    assert.equal((await reviewSnapshot()).selectedTab, before.selectedTab, 'Empty results do not commit another selection')
    await key('Escape')
    assert.equal(await run('!!document.querySelector(".changed-file-popover")'), false)
    assert.equal(await run('document.activeElement.className'), 'changed-file-trigger')
    await key('Down')
    assert.equal(await run('document.querySelectorAll(".changed-file-option").length'), 32, 'Reopening clears only the filter')
    for (let index = 0; index < 31; index += 1) await key('Down')
    assert.equal(await run('document.querySelector(".changed-file-option.is-active strong").textContent'), 'file-31.tsx')
    assert.equal(await run(`(() => {
      const list = document.querySelector('.changed-file-options');
      const row = document.querySelector('.changed-file-option.is-active').getBoundingClientRect();
      const bounds = list.getBoundingClientRect();
      return list.scrollTop > 0 && row.top >= bounds.top && row.bottom <= bounds.bottom + 1;
    })()`), true, 'Keyboard selection remains visible in the popup without scrolling the page')
    await capture('file-change-picker-day-420px')
    await key('Enter')
    assert.equal((await reviewSnapshot()).selectedTab, 'File Change·file-31.tsx')
    for (const size of [14, 24]) {
      await run(`window.previewTest.setCodeFontSize(${size})`)
      const text = await typography()
      assert.equal(text.font, `${size}px`, 'Exact fragments follow the same live font preference')
      assert.equal(text.columns, 2, 'Exact fragments retain only sign and content')
      assert.equal(text.hunk, false, 'No line numbers or hunk are invented')
    }
    await capture('file-change-exact-day-24px')
    await run('window.previewTest.setCodeFontSize(14)')
    await click('.file-preview-tab-panel:not([hidden]) .changed-file-trigger')
    await window.webContents.insertText('file-12.tsx')
    await snapshot()
    assert.equal(await run('document.querySelectorAll(".changed-file-option").length'), 1)
    await key('Enter')
    assert.equal((await reviewSnapshot()).selectedTab, 'File Change·file-12.tsx')
    await click('.file-preview-tab-panel:not([hidden]) .changed-file-trigger')
    await click('.file-preview-tab-panel:not([hidden]) .agent-run-file-review-pane-meta > span')
    assert.equal(await run('!!document.querySelector(".changed-file-popover")'), false, 'Outside click cancels the popup')
    assert.equal((await reviewSnapshot()).selectedTab, 'File Change·file-12.tsx')
    await click('.file-preview-tab-panel:not([hidden]) .changed-file-trigger')
    await key('f', [process.platform === 'darwin' ? 'meta' : 'control'])
    assert.equal((await run('window.previewTest.findSnapshot()')).visible, true, 'A portaled picker still routes shortcuts to file find')
    assert.equal(await run('!!document.querySelector(".changed-file-popover")'), false)
    await key('Escape')
    await click('.file-preview-tab-panel:not([hidden]) .changed-file-trigger')
    await viewport(2_560, 1_440)
    assert.equal((await reviewSnapshot()).sidebarVisible, true)
    assert.equal(await run('!!document.querySelector(".changed-file-popover")'), false, 'Responsive switch closes the hidden picker')
    await run('window.previewTest.setTheme("night")')
    const after = await reviewSnapshot()
    assert.equal(after.pickerVisible, false)
    assert.equal(after.toolbarHeight, 40)
    assert.equal(after.diffStart, after.toolbarHeight)
    assert.equal(after.toolbarStatsVisible, false)
    assert.equal(await run('getComputedStyle(document.documentElement).colorScheme'), 'dark')
    assert.equal(await run('getComputedStyle(document.querySelector(".file-preview-tab-panel:not([hidden]) .agent-run-file-review")).backgroundColor'), 'rgb(25, 30, 34)')
    await capture('file-change-sidebar-night-2560x1440')
    assert.equal(after.fileReads, before.fileReads, 'Switching immutable evidence never reads current files')
    assert.equal(after.reviewRequests.length, before.reviewRequests.length, 'Filtering and navigation reuse the loaded evidence')
    await run('window.previewTest.setTheme("day")')
    await viewport(1_440)
  })
  await check('a single file keeps its name, totals and accessible open action in a 360px English preview', async () => {
    await viewport(630)
    await run('window.previewTest.setLanguage("en")')
    await run('window.previewTest.openFileReviewFixture("single")')
    const single = await reviewSnapshot()
    assert.equal(single.pickerVisible, false)
    assert.equal(single.sidebarVisible, false)
    assert.equal(single.toolbarHeight, 40)
    assert.equal(single.diffStart, single.toolbarHeight)
    assert.equal(single.toolbarStatsVisible, true)
    assert.deepEqual(single.overflow, [])
    assert.match(single.selectedFile, /very-long-file-preview-name\.tsx$/)
    const selector = '.file-preview-tab-panel:not([hidden]) .agent-run-file-review-pane-header'
    const toolbar = await run(`(() => {
      const row = document.querySelector('${selector}')
      const basename = row.querySelector('.changed-file-inline-path strong')
      const action = row.querySelector('.agent-run-file-review-open-current')
      return { width: row.clientWidth, fullNameFits: basename.scrollWidth === basename.clientWidth,
        actionName: action.getAttribute('aria-label'), labelVisible: !!action.querySelector('.agent-run-file-review-open-label').getClientRects().length }
    })()`)
    assert.equal(toolbar.width, 360)
    assert.equal(toolbar.fullNameFits, true)
    assert.equal(toolbar.actionName, 'Open current file')
    assert.equal(toolbar.labelVisible, false)
    await capture('file-change-single-en-360px')
    await run('window.previewTest.setLanguage("zh-CN")')
    await viewport(1_440)
  })
  await check('mixed review shows chronological code and opens a path-only file from the empty state', async () => {
    await viewport(630)
    await run('window.previewTest.openFileReviewFixture("mixed")')
    const panel = '.file-preview-tab-panel:not([hidden])'
    const selectFile = async (name) => {
      await click(`${panel} .changed-file-trigger`)
      await window.webContents.insertText(name)
      await snapshot()
      await key('Enter')
    }
    const patch = await reviewSnapshot()
    assert.equal(patch.selectedTab, 'File Change·patch.ts')
    assert.equal(patch.text, '−before+after')
    await selectFile('history.ts')
    const history = await reviewSnapshot()
    assert.equal(history.toolbarHeight, 40)
    assert.equal(history.text, '@@ -12 +12 @@−12first+12second−second+before−before+after')
    const separators = await run(`Array.from(document.querySelectorAll('${panel} .agent-run-file-review-block'), block => getComputedStyle(block).borderTopWidth)`)
    assert.deepEqual(separators, ['0px', '1px', '1px'])
    await capture('file-change-mixed-history-360px')
    await selectFile('path-only.ts')
    const empty = await reviewSnapshot()
    assert.equal(empty.text, '打开当前文件')
    assert.equal(empty.fileReads, patch.fileReads, 'Selecting a path-only record never reads the current file')
    assert.deepEqual(empty.overflow, [])
    const action = `${panel} .agent-run-file-review-empty .agent-run-file-review-open-current`
    assert.equal(await run(`document.querySelectorAll('${panel} .agent-run-file-review-open-current').length`), 1)
    assert.equal(await run(`document.querySelector('${action} .agent-run-file-review-open-label').checkVisibility()`), true)
    await capture('file-change-path-only-360px')
    await run(`document.querySelector('${action}').focus()`)
    await key('Enter')
    const opened = await reviewSnapshot()
    assert.equal(opened.selectedTab, 'path-only.ts')
    assert.deepEqual(opened.fileOpens.at(-1), {
      kind: 'run_evidence', threadId: 'camp-1', agentRunId: 'run-mixed', executionEpoch: 1,
      evidenceFileId: 'file-operation-only', action: 'open_current'
    })
    await click('[role="tab"][aria-label="File Change·path-only.ts"]')
    const restored = await reviewSnapshot()
    assert.equal(restored.text, empty.text)
    assert.equal(restored.reviewRequests.length, patch.reviewRequests.length)
    await viewport(1_440)
  })
  await check('operation-only DiffCard opens once and reuses the loaded current file', async () => {
    await run('window.previewTest.closeAll()')
    const before = await reviewSnapshot()
    assert.equal(await run('document.querySelector("[data-diff-card=operation-only] .run-file-changes-card-view").textContent.trim()'), '查看文件')
    await click('[data-diff-card="operation-only"] .run-file-changes-card-header')
    const opened = await reviewSnapshot()
    assert.equal(opened.reviewVisible, false)
    assert.equal(opened.selectedTab, 'path-only.ts')
    assert.equal(opened.reviewRequests.length, before.reviewRequests.length, 'Direct current-file preview does not read immutable detail')
    assert.deepEqual(opened.fileRestores.at(-1), {
      kind: 'run_evidence', threadId: 'camp-1', agentRunId: 'run-operation-only', executionEpoch: 1,
      evidenceFileId: 'file-operation-only', action: 'open_current'
    })
    const tabCount = opened.tabs.length
    await click('[data-diff-card="operation-only"] .run-file-change-file')
    const failed = await reviewSnapshot()
    assert.equal(failed.selectedTab, 'path-only.ts')
    assert.equal(failed.tabs.length, tabCount)
    assert.equal(failed.fileRestores.length, opened.fileRestores.length, 'A cached click never restores or reads the file again')
    assert.equal(failed.fileReads, opened.fileReads)
    await run('window.previewTest.clearToolNotices()')
  })
  await check('DiffCard find opens its own review and searches all immutable changes', async () => {
    await run('window.previewTest.closeAll()')
    await click('.run-file-changes-header-actions [aria-label="查找这次文件变化"]')
    await snapshot()
    assert.equal((await run('window.previewTest.findSnapshot()')).visible, true)
    assert.equal(await run('document.querySelector(".file-find-scope-row select").value'), 'all')
    await run('window.previewTest.setSourceSearch("历史新内容 1")')
    assert.equal((await run('window.previewTest.findSnapshot()')).count, '1 / 71')
    await key('Escape')
  })
  await check('HTML find uses the isolated bridge and excludes hidden text', async () => {
    await run('window.previewTest.openHtml()')
    assert.equal(await run('document.querySelector(".file-preview-html").getAttribute("sandbox")'), 'allow-scripts allow-same-origin')
    await click('.file-preview-find-trigger')
    await run('window.previewTest.setSourceSearch("文件预览")')
    assert.equal((await run('window.previewTest.findSnapshot()')).count, '1 / 2')
    await run('window.previewTest.setSourceSearch("隐藏词")')
    assert.equal((await run('window.previewTest.findSnapshot()')).count, '0 / 0')
    await run('window.previewTest.setSourceSearch("按钮可见词")')
    assert.equal((await run('window.previewTest.findSnapshot()')).count, '1 / 1')
    await capture('file-find-html-day')
    await key('Escape')
    await run('window.retainedHtmlFrame = document.querySelector(".file-preview-html")')
    const frame = window.webContents.mainFrame.framesInSubtree.find(frame => frame.url.includes('.localhost'))
    assert.ok(frame, 'The HTML document has its own live frame')
    const marker = await frame.executeJavaScript('window.previewRetentionMarker = { value: 37 }; performance.timeOrigin')
    await run('window.previewTest.switchCamp()')
    assert.equal(await run('window.retainedHtmlFrame.closest("[inert]") !== null'), true)
    await run('window.previewTest.switchCamp()')
    assert.equal(await run('window.retainedHtmlFrame === document.querySelector(".file-preview-html")'), true)
    assert.equal(await frame.executeJavaScript('window.previewRetentionMarker.value'), 37)
    assert.equal(await frame.executeJavaScript('performance.timeOrigin'), marker)
    await run('document.querySelector(".file-preview-html").focus()')
    await key('f', [process.platform === 'darwin' ? 'meta' : 'control'])
    await snapshot()
    assert.equal((await run('window.previewTest.findSnapshot()')).visible, true)
    await run('window.previewTest.closeAll()')
  })
  await check('patch metadata, page boundaries and image surfaces respect their search scope', async () => {
    await run('window.previewTest.openFindFixture("find.patch")')
    await click('.file-preview-tab-panel:not([hidden]) .file-preview-patch-line code')
    await key('a', [process.platform === 'darwin' ? 'meta' : 'control'])
    await assertScopedSelection('.file-preview-tab-panel:not([hidden]) .file-preview-patch-document')
    await run('window.getSelection().removeAllRanges()')
    await click('.file-preview-find-trigger')
    await run('window.previewTest.setSourceSearch("patch")')
    assert.equal((await run('window.previewTest.findSnapshot()')).count, '1 / 2')
    await run('window.previewTest.setSourceSearch("No newline")')
    assert.equal((await run('window.previewTest.findSnapshot()')).count, '0 / 0')
    await run('window.previewTest.openFindFixture("find.log")')
    await click('.file-preview-find-trigger')
    await run('window.previewTest.setSourceSearch("second-page")')
    assert.equal((await run('window.previewTest.findSnapshot()')).count, '0 / 0')
    assert.match(await run('document.querySelector(".file-find-scope-row").textContent'), /当前已加载页/)
    await click('.file-preview-tab-panel:not([hidden]) .file-preview-page-controls button:last-child')
    assert.equal((await run('window.previewTest.findSnapshot()')).visible, false)
    await click('.file-preview-find-trigger')
    await run('window.previewTest.setSourceSearch("second-page")')
    assert.equal((await run('window.previewTest.findSnapshot()')).count, '1 / 1')
    await key('Escape')
    await key('a', [process.platform === 'darwin' ? 'meta' : 'control'])
    const pageSelection = await run('window.previewTest.sourceSelectionSnapshot()')
    assert.equal(pageSelection.complete, true)
    assert.equal(pageSelection.copied, 'second-page needle', 'Paged text selects only the loaded page')
    await run('window.previewTest.openFindFixture("find.svg")')
    assert.equal(await run('document.querySelector(".file-preview-find-trigger").disabled'), true)
    await run('document.querySelector(".file-preview-tab-panel:not([hidden])").focus()')
    await key('f', [process.platform === 'darwin' ? 'meta' : 'control'])
    assert.equal((await run('window.previewTest.findSnapshot()')).visible, false)
    assert.equal((await run('window.previewTest.findSnapshot()')).conversationQuery, undefined)
    const safety = await run('window.previewTest.workerSafety()')
    assert.equal(safety.cancelled, 'AbortError')
    assert.match(safety.timeout, /耗时过长/)
  })
  await check('primary W closes the active file or review tab, restores focus, and keeps the conversation alive', async () => {
    const primary = process.platform === 'darwin' ? 'meta' : 'control'
    for (const width of [1440, 1040]) {
      await viewport(width)
      await run('window.previewTest.closeAll(); window.previewTest.open()')
      await run('window.previewTest.openFindFixture("find.html")')
      await run('document.querySelector(".file-preview-tab-panel:not([hidden]) iframe").focus()')
      assert.equal((await snapshot()).tabCount, 2)
      assert.equal((await key('w', [primary])).tabCount, 1)
      assert.equal((await snapshot()).focused, 'file-preview-tab-activate')
      assert.equal(nativeCloseRequests, 0)
      const last = await key('w', [primary])
      assert.equal(last.tabCount, 0)
      assert.equal(last.visible, false)
      assert.equal(nativeCloseRequests, 0, 'Closing the last file must not close the window')
    }
    await viewport(1440)
    await run('window.previewTest.open()')
    await click('.run-file-change-file')
    assert.equal((await snapshot()).tabCount, 2)
    assert.equal((await key('w', [primary])).tabCount, 1)
    assert.equal(nativeCloseRequests, 0)
    await run('window.previewTest.closeAll()')
    await click('.file-preview-toggle')
    assert.equal((await key('w', [primary])).visible, false, 'An empty preview closes without closing the window')
    assert.equal(nativeCloseRequests, 0)
    await key('w', [primary])
    assert.equal(nativeCloseRequests, 1, 'With preview hidden, the native window close path remains available')
  })
  await check('tool reads stay on one Chinese line and file previews do not toggle command details', async () => {
    await run('window.previewTest.closeAll(); window.previewTest.showToolRows()')
    await snapshot()
    for (const theme of ['day', 'night']) {
      await run(`window.previewTest.setTheme(${JSON.stringify(theme)})`)
      for (const width of [420, 800]) {
        const rows = await run(`(() => {
          document.querySelector('#tool-row-content').style.width = '${width}px';
          return [...document.querySelectorAll('#tool-rows .shell-read-summary-copy')].map(row => {
            const links = [...row.querySelectorAll('button')];
            return { text: row.textContent, height: row.getBoundingClientRect().height,
              tops: links.map(link => link.getBoundingClientRect().top),
              right: row.getBoundingClientRect().right, lastRight: links.at(-1).getBoundingClientRect().right,
              dashed: links.every(link => getComputedStyle(link).textDecorationStyle === 'dashed') };
          });
        })()`)
        assert.deepEqual(rows.map(row => row.text), ['阅读src/index.ts，tests/index.ts', '阅读tool-link-preview.ts'])
        for (const row of rows) {
          assert.equal(row.height, 28)
          assert.ok(row.tops.every(top => top === row.tops[0]))
          assert.ok(row.lastRight <= row.right + 1)
          assert.equal(row.dashed, true)
        }
      }
      await capture(`tool-rows-${theme}`)
    }
    const read = '[data-tool-case="read-0"]'
    for (const [index, path] of ['src/index.ts', 'tests/index.ts'].entries()) {
      await click(`${read} [role="listitem"]:nth-child(${index + 1}) button`)
      const state = await run('window.previewTest.toolState()')
      assert.deepEqual(state.requests.at(-1), { kind: 'camp_workspace', threadId: 'camp-1', rawReference: path })
      assert.equal(await run(`document.querySelector('${read} details').open`), false)
    }
    await click(`${read} .shell-read-summary-title`)
    assert.equal(await run(`document.querySelector('${read} details').open`), true)
    assert.match(await run(`document.querySelector('${read} .tool-call-detail').textContent`), /完整读取结果/)
    await click(`${read} .shell-read-summary-title`)
  })
  await check('edit summary supports pointer and keyboard diff toggles independently of file preview', async () => {
    const edit = '[data-tool-case="edit"]'
    const expanded = () => run(`document.querySelector('${edit} details').open`)
    const before = await run('window.previewTest.toolState()')
    for (const target of ['.modified-file-title > span', '.tool-call-icon', '.modified-file-stats', '.tool-call-disclosure-slot', '.modified-file-title']) {
      await click(`${edit} ${target}`)
      assert.equal(await expanded(), true, `${target} expands the diff`)
      assert.equal(await run(`document.querySelector('${edit} .modified-file-diff').hidden`), false)
      assert.notEqual(await run(`getComputedStyle(document.querySelector('${edit} summary')).backgroundColor`), 'rgba(0, 0, 0, 0)')
      await click(`${edit} ${target}`)
      assert.equal(await expanded(), false)
    }
    assert.deepEqual((await run('window.previewTest.toolState()')).requests, before.requests)
    await click(`${edit} .tool-file-link`)
    assert.equal(await expanded(), false)
    assert.equal((await run('window.previewTest.toolState()')).requests.at(-1).rawReference, 'src/tool-link-preview.ts')
    for (const code of ['Enter', 'Space']) {
      await run(`document.querySelector('${edit} summary').focus()`)
      await key(code)
      assert.equal(await expanded(), true)
      await key('Tab')
      assert.equal(await run(`document.activeElement === document.querySelector('${edit} .tool-file-link')`), true)
      await key(code)
      assert.equal(await expanded(), true, 'Keyboard file preview preserves the open diff')
      await run(`document.querySelector('${edit} summary').focus()`)
      await key(code)
      assert.equal(await expanded(), false)
    }
    assert.equal(await run('document.querySelector(\'[data-tool-case="path-only"] details\')'), null)
    assert.deepEqual((await run('window.previewTest.toolState()')).notices, [])
    await run('window.previewTest.closeAll()')
    const beforeFailure = await run('window.previewTest.toolState()')
    await run('window.previewTest.failNextToolRead()')
    await click(`${edit} .tool-file-link`)
    const afterFailure = await run('window.previewTest.toolState()')
    assert.equal(afterFailure.tabs, beforeFailure.tabs + 1)
    assert.notEqual(afterFailure.activeTabId, beforeFailure.activeTabId)
    assert.deepEqual(afterFailure.notices, beforeFailure.notices)
    assert.equal(await run('document.querySelector(".file-preview-recovery p")?.textContent'), '无法打开文件')
    assert.equal(await expanded(), false)
    await click(`${edit} .modified-file-title > span`)
    await capture('tool-edit-preview-and-diff')
  })
  await check('a cold background tab downloads on the first menu click without starting its preview', async () => {
    await viewport(1_440)
    await run('window.previewTest.prepareColdDownload()')
    const before = await run('window.previewTest.downloadState()')
    assert.equal(before.tab.loadState, 'cold')
    assert.equal(before.activeTabId, 'cold-download-current')
    const target = await run(`(() => {
      const rect = document.querySelector('[role="tab"][aria-label="preview-layout.ts"]').getBoundingClientRect()
      return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) }
    })()`)
    window.webContents.sendInputEvent({ type: 'mouseDown', ...target, button: 'right', clickCount: 1 })
    window.webContents.sendInputEvent({ type: 'mouseUp', ...target, button: 'right', clickCount: 1 })
    await snapshot()
    assert.equal(await run('document.querySelector(".file-preview-tab-menu button").disabled'), false)
    assert.equal(await run('document.querySelector(".file-preview-tab-menu button").textContent'), '下载文件')
    await click('.file-preview-tab-menu button')
    const after = await run('window.previewTest.downloadState()')
    assert.deepEqual(after.requests, [before.tab.sourceRequest])
    assert.equal(after.restores, before.restores)
    assert.equal(after.reads, before.reads)
    assert.equal(after.activeTabId, before.activeTabId)
    assert.equal(after.tab.loadState, 'cold')
    assert.deepEqual(after.tab.downloadState, { ok: true, value: { started: true } })
  })
  await check('automatic refresh updates rendered text, image and HTML and restores the visible page line', async () => {
    await run('window.previewTest.switchCamp()')
    await run('window.previewTest.closeAll()')
    await run('window.previewTest.openFindFixture("refresh.txt")')
    const text = await run('window.previewTest.refreshActive()')
    assert.equal(text.text, 'refresh revision ' + text.revision)
    await run('window.previewTest.openFindFixture("refresh.png")')
    const image = await run('window.previewTest.refreshActive()')
    assert.equal(image.imageWidth, image.revision * 10)
    await run('window.previewTest.openFindFixture("refresh.log")')
    const line = await run('window.previewTest.scrollPage()')
    assert.ok(line > 101, 'The saved line must come from scrolling a non-first page')
    const page = await run('window.previewTest.refreshActive()')
    assert.equal(page.startLine, line)
    assert.equal(page.readingLine, line)
    assert.ok(page.text.startsWith('line ' + line + ' revision ' + page.revision))
    const shortened = await run('window.previewTest.refreshActive(true)')
    assert.equal(shortened.startLine, 5)
    assert.ok(shortened.text.startsWith('line 5 revision ' + shortened.revision))
    await capture('automatic-refresh-reading')
    await run('window.previewTest.openHtml()')
    writeFileSync(htmlFile, '<h1>HTML 自动更新后的真实内容</h1>')
    const html = await run('window.previewTest.refreshActive()')
    const frame = window.webContents.mainFrame.framesInSubtree.find(frame => frame.url.startsWith(html.htmlOrigin))
    assert.ok(frame, 'The committed candidate must have a live page')
    assert.equal(await frame.executeJavaScript('document.body.innerText'), 'HTML 自动更新后的真实内容')
    await capture('automatic-refresh-html')
  })
  console.log(JSON.stringify({ ok: true, cases, resizePerformance }))
  app.exit(0)
}).catch(error => { console.error(error); app.exit(1) })

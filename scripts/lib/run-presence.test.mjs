import assert from 'node:assert/strict'
import test, { after, before, describe } from 'node:test'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { tmpdir } from 'node:os'
import { launchAcceptanceBrowser, pause } from './host-web-browser.mjs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { verifyDesktopThreadHeader } from './desktop-thread-header-cases.mjs'
import { verifyRunStatus } from './run-status-cases.mjs'
import { verifyRunSources } from './run-presence-source-cases.mjs'

const chrome = process.env.ROVAI_TEST_CHROME ?? process.env.ROVAI_REVIEW_CHROME ?? (process.platform === 'darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : process.platform === 'win32'
    ? join(process.env.PROGRAMFILES ?? 'C:\\Program Files', 'Google/Chrome/Application/chrome.exe') : '/usr/bin/google-chrome')
const chromeInstalled = await access(chrome).then(() => true, () => false)

describe('pending conversation configuration', { timeout: 45_000, skip: !chromeInstalled && 'Chrome is not installed' }, () => {
  let root, browser
  before(async () => {
    root = await mkdtemp(join(tmpdir(), 'rovai-pending-configuration-'))
    await promisify(execFile)(process.execPath, [resolve(import.meta.dirname, '../fixtures/run-presence/build.mjs'), root])
    browser = await launchAcceptanceBrowser({ executable: chrome,
      args: ['--headless=new', `--user-data-dir=${join(root, 'profile')}`, '--no-first-run',
        '--disable-background-networking', '--remote-debugging-port=0', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), 'about:blank'] })
  })
  after(async () => {
    try { assert.deepEqual(browser?.errors ?? [], []) }
    finally {
      await browser?.close()
      if (root) await rm(root, { recursive: true, force: true })
    }
  })
  const editor = '[contenteditable="true"]'
  const send = '.composer-primary-action.is-send:not(:disabled)'
  const openDraft = async (empty, query = '') => {
    const url = pathToFileURL(join(root, 'rovai-teammate-presence.html'))
    url.search = 'pendingOneOnOne&pure=1' + (empty ? '&emptyRoster' : '') + query
    await browser.send('Page.navigate', { url: url.href })
    await browser.wait(`location.href === ${JSON.stringify(url.href)} && Boolean(document.querySelector('${editor}'))`)
  }
  const click = selector => browser.click(`document.querySelector(${JSON.stringify(selector)})`)
  const assertNoticeLayout = async () => {
    for (const [width, height] of [[1040, 700], [1440, 920]]) {
      await browser.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
      await browser.wait(`innerWidth === ${width} && innerHeight === ${height}`)
      const layout = await browser.evaluate(`(() => {
        const notice = document.querySelector('.pending-composer-notice')
        const { left, right, bottom } = notice.getBoundingClientRect()
        const tray = document.querySelector('.pending-thread-controls.composer-tray').getBoundingClientRect()
        const [first, second] = notice.querySelectorAll('button')
        return { noticeEdges: [left, right], trayEdges: [tray.left, tray.right], trayGap: tray.top - bottom,
          actionGap: second ? second.getBoundingClientRect().left - first.getBoundingClientRect().right : null,
          expectedActionGap: parseFloat(getComputedStyle(notice).columnGap) }
      })()`)
      assert.deepEqual(layout.noticeEdges, layout.trayEdges, `notice and tray edges at ${width}px`)
      assert.ok(layout.trayGap > 0, `expected space above the tray at ${width}px, got ${layout.trayGap}px`)
      if (layout.actionGap !== null) assert.equal(layout.actionGap, layout.expectedActionGap)
    }
  }
  test('three rapid roster selections all render without a Core request', async () => {
    await openDraft(true)
    assert.equal(await browser.evaluate('document.querySelector(".pending-thread-people .conversation-people-name")?.textContent'), '请选择')
    assert.equal(await browser.evaluate('Boolean(document.querySelector(".composer-route-rail"))'), false)
    await click('.pending-thread-people')
    await browser.wait('document.querySelectorAll(".pending-thread-check:not(:disabled)").length >= 3')
    const selectedCounts = await browser.evaluate(`(async () => {
      __presence.pendingRequests.length = 0
      const buttons = [...document.querySelectorAll('.pending-thread-check:not(:disabled)')].slice(0, 3)
      const counts = []
      for (const button of buttons) {
        button.click()
        await new Promise(resolve => requestAnimationFrame(resolve))
        counts.push(document.querySelectorAll('.pending-thread-check[aria-pressed="true"]').length)
      }
      return counts
    })()`)
    assert.deepEqual(selectedCounts, [1, 2, 3])
    assert.deepEqual(await browser.evaluate('__presence.pendingRequests.filter(call => call.method !== "thread.messages.anchors")'), [])
  })

  test('the tray saves the chosen roster only after confirming a scope and clears the receipt on a roster change', async () => {
    const action = '.pending-thread-controls > .pending-thread-save-default'
    const receipt = '.pending-thread-controls > .pending-thread-default-saved[role="status"]'
    const menu = '.pending-thread-default-scopes'
    const row = '.pending-thread-check[aria-label$="奥黛丽"]'
    const has = selector => browser.evaluate('!!document.querySelector(' + JSON.stringify(selector) + ')')
    const waitForPickerGap = () => browser.wait(`
      document.querySelector('.pending-thread-people').getBoundingClientRect().top -
      document.querySelector('.pending-thread-picker').getBoundingClientRect().bottom === 6`)
    for (const quick of [false, true]) {
      const width = quick ? 390 : 1440
      await browser.send('Emulation.setDeviceMetricsOverride', { width, height: 920, deviceScaleFactor: 1, mobile: false })
      await openDraft(false, quick ? '&quickStart' : '')
      await click('.pending-thread-people')
      assert.equal(await has(action), false)
      assert.equal(await has(receipt), false)
      await waitForPickerGap()
      const rowTop = () => browser.evaluate(`document.querySelector('${row}').getBoundingClientRect().top`)
      const initialTop = await rowTop()
      for (const selected of [true, false, true]) {
        await click(row)
        await browser.wait(`document.querySelector('${row}').getAttribute('aria-pressed') === '${selected}'`)
        assert.equal(await has(action), selected)
        await waitForPickerGap()
        assert.equal(await rowTop(), initialTop)
      }
      if (quick) {
        await click('.pending-thread-person:has(' + row + ') .compact-option')
        await browser.wait('!document.querySelector(".pending-thread-picker")')
        assert.equal(await has(action), true)
      }
      await click(action)
      await browser.wait(`!document.querySelector('.pending-thread-picker') && document.querySelector('${menu}')?.dataset.side === 'top'`)
      await browser.wait(`document.querySelector('${action}').getBoundingClientRect().top - document.querySelector('${menu}').getBoundingClientRect().bottom === 6`)
      const scopes = () => browser.evaluate(`[...document.querySelectorAll('${menu} [role="menuitem"]')].map(e => e.textContent)`)
      assert.deepEqual(await scopes(), quick ? ['所有项目'] : ['只用于 rovai-ai', '所有项目'])
      const bounds = await browser.evaluate(`document.querySelector('${menu}').getBoundingClientRect().toJSON()`)
      assert.ok(bounds.left >= 0 && bounds.right <= width)
      await browser.key('Escape')
      await browser.wait(`!document.querySelector('${menu}') && document.activeElement.matches('${action}')`)
      await browser.key('Enter')
      await browser.wait(`Boolean(document.querySelector('${menu}'))`)
      await click(menu + ' [role="menuitem"]')
      const expected = quick ? '已设为默认' : '已设为 rovai-ai 的默认'
      await browser.wait(`document.querySelector('${receipt}')?.textContent === '${expected}' && !document.querySelector('${action}')`)
      await browser.wait('document.activeElement.matches(".pending-thread-people")')
      await click('.pending-thread-people')
      await waitForPickerGap()
      assert.equal(await has(receipt), true)
      const extra = '.pending-thread-check[aria-label$="雾切响子"]'
      await click(extra)
      assert.equal(await has(action), true)
      assert.equal(await has(receipt), false)
      await click(extra)
      assert.equal(await has(action), false)
      assert.equal(await has(receipt), false)
    }
    await browser.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 920, deviceScaleFactor: 1, mobile: false })
  })

  test('a failed save can be retried and a late success cannot restore a dismissed receipt', async () => {
    const action = '.pending-thread-save-default'
    const receipt = '.pending-thread-default-saved'
    const other = '.pending-thread-check[aria-label$="雾切响子"]'
    const startSave = async () => {
      await browser.evaluate('__presence.controls.defaultSaveGate = new Promise(resolve => window.finishDefaultSave = resolve); true')
      await click(action)
      await click('.pending-thread-default-scopes [role="menuitem"]')
      await browser.wait(`document.querySelector('${action}')?.disabled`)
    }
    await openDraft(false, '&quickStart')
    await click('.pending-thread-people')
    await click('.pending-thread-person:has(.pending-thread-check[aria-label$="奥黛丽"]) .compact-option')
    await startSave()
    await browser.evaluate('finishDefaultSave(false)')
    await browser.wait(`document.querySelector('${action}:enabled') && !document.querySelector('${receipt}')`)
    await startSave()
    await click('.pending-thread-people')
    await click(other)
    await click(other)
    await browser.evaluate('finishDefaultSave(true)')
    await browser.wait(`!document.querySelector('${action}') && !document.querySelector('${receipt}')`)
    assert.equal(await browser.evaluate("document.querySelector('.conversation-people-name').textContent"), '奥黛丽')
  })

  test('first send configures the changed roster exactly once and skips an unchanged roster', async () => {
    for (const changed of [true, false]) {
      await openDraft(false)
      if (changed) {
        await click('.pending-thread-people')
        await click('.pending-thread-check[aria-pressed="false"]:not(:disabled)')
        await click('.pending-thread-people')
      }
      await click(editor)
      await browser.send('Input.insertText', { text: '首条消息' })
      await browser.wait(`Boolean(document.querySelector('${send}'))`)
      await browser.evaluate('__presence.pendingRequests.length = 0')
      await click(send)
      await browser.wait('__presence.pendingRequests.some(call => call.method === "thread.messages.send")')
      const writes = await browser.evaluate('__presence.pendingRequests.filter(call => ["threads.create", "thread.messages.send"].includes(call.method))')
      assert.deepEqual(writes.map(call => call.method), changed ? ['threads.create', 'thread.messages.send'] : ['thread.messages.send'])
      if (changed) {
        assert.ok(writes[0].input.pendingThreadId)
        assert.deepEqual(writes[0].input.memberAgentIds, ['presence-member-0', 'presence-member-1'])
      }
    }
  })

  test('a saved roster survives re-opening and is sent to Core only on first send', async () => {
    await openDraft(false)
    await click(editor)
    await browser.send('Input.insertText', { text: '这份草稿的队长' })
    await click('.pending-thread-people')
    await browser.send('Input.insertText', { text: 'aodaili' })
    await browser.wait('document.querySelector("[data-enter-target]")?.textContent.includes("奥黛丽")')
    await browser.key('Enter')
    await browser.wait('Object.values(localStorage).some(value => value.includes("这份草稿的队长") && value.includes("presence-member-1"))')
    await openDraft(false)
    await browser.wait('document.querySelector(".conversation-people-name")?.textContent === "奥黛丽" && document.querySelector("#camp-message")?.textContent.includes("这份草稿的队长")')
    assert.equal(await browser.evaluate('__presence.pendingRequests.some(call => call.method === "threads.create")'), false)
    await click(send)
    await browser.wait('__presence.pendingRequests.some(call => call.method === "thread.messages.send")')
    assert.deepEqual(await browser.evaluate('__presence.pendingRequests.find(call => call.method === "threads.create").input.memberAgentIds'), ['presence-member-1'])
  })

  test('broadcast restores its selected roster and sends the structured all-members token', async () => {
    await openDraft(false)
    await click('.pending-thread-people')
    await click('.pending-thread-check[aria-pressed="false"]:not(:disabled)')
    await browser.key('Escape')
    await click(editor)
    await browser.send('Input.insertText', { text: '@所有队员' })
    const all = '.structured-mention-menu [aria-label^="所有队员"]'
    await browser.wait(`!!document.querySelector('${all}')`)
    await click(all)
    await browser.send('Input.insertText', { text: '请一起复核' })
    await browser.wait('Object.values(localStorage).some(value => value.includes("请一起复核") && value.includes("all_members") && value.includes("pendingRoster"))')
    await openDraft(false)
    await browser.wait('document.querySelector(".conversation-people-name")?.textContent === "爱丽丝、奥黛丽" && document.querySelector("#camp-message")?.getAttribute("aria-label").includes("所有队员")')
    await click(send)
    await browser.wait('__presence.pendingRequests.some(call => call.method === "thread.messages.send")')
    const writes = await browser.evaluate('__presence.pendingRequests.filter(call => ["threads.create", "thread.messages.send"].includes(call.method))')
    assert.deepEqual(writes.map(call => call.method), ['threads.create', 'thread.messages.send'])
    assert.deepEqual(writes[0].input.memberAgentIds, ['presence-member-0', 'presence-member-1'])
    assert.ok(writes[1].input.draft.content.segments.some(segment => segment.kind === 'atom' && segment.atom.type === 'all_members'))
  })

  test('a one-member team keeps the team welcome and keyboard target in both themes', async () => {
    for (const theme of ['day', 'night']) {
      await openDraft(false, '&soloTeam')
      await browser.send('Emulation.setDeviceMetricsOverride', { width: 1040, height: 700, deviceScaleFactor: 1, mobile: false })
      await browser.send('Emulation.setFocusEmulationEnabled', { enabled: true })
      await browser.evaluate(`__presence.setTheme(${JSON.stringify(theme)})`)
      await browser.wait(`document.documentElement.dataset.theme === ${JSON.stringify(theme)}`)
      await browser.evaluate("document.querySelector('.pending-thread-people').focus()")
      await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
      await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
      await browser.wait('document.activeElement.matches(".pending-thread-picker input")')
      await browser.key('Enter')
      await browser.wait('document.activeElement.matches(".pending-thread-picker input") && !document.querySelector("[data-enter-target]")')
      await browser.send('Input.insertText', { text: 'huadian' })
      await browser.wait('document.querySelector("[data-enter-target]")?.textContent.includes("花店") && document.querySelector(".pending-thread-picker [role=status]")?.textContent === "按回车选择花店"')
      await browser.evaluate("document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }))")
      assert.equal(await browser.evaluate('document.activeElement.matches(".pending-thread-picker input")'), true)
      await browser.key('Enter')
      await browser.wait('document.querySelector(".pending-thread-welcome h2")?.textContent.includes("花店")')
      assert.equal(await browser.evaluate('document.querySelector(".pending-thread-welcome p").textContent'), '默认发给队长爱丽丝，@ 可指定队员。')
    }
  })

  test('first send and the accessible name follow the addressed members', async () => {
    const query = '&unconfiguredTeammate'
    await openDraft(false, query)
    const key = await browser.evaluate('"rovai.camp-composer-draft.v1:" + __presence.getState().snapshot.thread.id')
    const write = async (atoms, pendingRoster) => {
      await browser.evaluate(`localStorage.setItem(${JSON.stringify(key)}, JSON.stringify({
        campId: __presence.getState().snapshot.thread.id, body: '请确认', revision: 1, attachments: [], quotes: [],
        pendingRoster: ${JSON.stringify(pendingRoster)},
        replyIntent: null, continuationIntent: null, updatedAt: new Date().toISOString(), expiresAt: null,
        content: { version: 2, segments: [...${JSON.stringify(atoms)}.map(atom => ({kind:'atom', atom})), {kind:'text', text:'请确认'}] }
      }))`)
      await openDraft(false, query)
    }
    try {
      await write([])
      await browser.wait(`document.querySelector('${send}') && document.querySelector('.pending-thread-welcome p')?.textContent.includes('@ 可指定队员')`)
      assert.equal(await browser.evaluate('document.querySelector(".pending-composer-notice")'), null)
      for (const [atom, name] of [[{ type: 'member', agentId: 'presence-member-1' }, '奥黛丽'], [{ type: 'all_members' }, '所有队员']]) {
        await write([atom])
        await browser.wait(`document.querySelector('.pending-composer-notice')?.textContent.includes('奥黛丽还没配置智能体') && document.querySelector('#camp-message')?.getAttribute('aria-label').includes(${JSON.stringify(name)})`)
        assert.equal(await browser.evaluate(`Boolean(document.querySelector('${send}'))`), false)
        assert.equal(await browser.evaluate('document.querySelector(".pending-composer-notice button").textContent'), '配置智能体')
      }
      await assertNoticeLayout()
      await browser.evaluate(`(() => {
        const input = document.querySelector('#camp-message'); input.focus()
        const range = document.createRange(); range.selectNodeContents(input)
        const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range)
      })()`)
      await browser.send('Input.insertText', { text: '直接给队长' })
      await browser.wait(`!!document.querySelector('${send}') && !document.querySelector('.pending-composer-notice')`)
      assert.equal(await browser.evaluate('document.querySelector("#camp-message").textContent'), '直接给队长')
      await write([{ type: 'member', agentId: 'missing-profile', labelFallback: '旧队员' }])
      await browser.wait(`document.querySelector('.pending-composer-notice')?.textContent.includes('找不到旧队员的资料。请删除相关提及')`)
      assert.equal(await browser.evaluate(`Boolean(document.querySelector('${send}'))`), false)
      // Older autosaves could retain the default roster even after storing the mention.
      await write([{ type: 'member', agentId: 'presence-member-2' }], {
        memberAgentIds: ['presence-member-0'], defaultLeadAgentId: 'presence-member-0', explicit: false
      })
      await browser.wait(`!!document.querySelector('${send}') && document.querySelector('.pending-thread-people')?.textContent.includes('雾切响子')`)
      assert.deepEqual(await browser.evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(key)})).pendingRoster.memberAgentIds`),
        ['presence-member-0', 'presence-member-2'])
    } finally { await browser.evaluate(`localStorage.removeItem(${JSON.stringify(key)})`) }
  })

  test('an in-flight project failure stops send and preserves the draft for a deliberate retry', async () => {
    await openDraft(false)
    const project = '.pending-thread-controls .mission-editor-project-property'
    assert.equal(await browser.evaluate(`document.querySelector('${project}').textContent`), 'rovai-ai')
    await click(editor)
    await browser.send('Input.insertText', { text: '原项目上的消息' })
    await browser.wait(`Boolean(document.querySelector('${send}'))`)
    await browser.evaluate(`__presence.pendingRequests.length = 0; __presence.controls.failNextProjectWrite = true; __presence.controls.projectWriteGate = new Promise(resolve => window.releaseProjectWrite = resolve); true`)
    await click(project)
    await click('.mission-editor-project-list .compact-option')
    await click(send)
    await browser.evaluate('window.releaseProjectWrite()')
    await browser.wait(`document.querySelector('${project}').textContent === 'rovai-ai' && document.querySelector('.pending-composer-notice')?.textContent.includes('消息未发送')`)
    assert.equal(await browser.evaluate('__presence.pendingRequests.some(call => call.method === "thread.messages.send")'), false)
    assert.doesNotMatch(await browser.evaluate('document.querySelector(".pending-composer-notice").textContent'), /无法访问所选项目/)
    assert.equal(await browser.evaluate('document.querySelector("#camp-message").textContent'), '原项目上的消息')
    assert.equal(await browser.evaluate('Boolean(document.querySelector(".prototype-toast"))'), false)
    await click(send)
    await browser.wait('__presence.getState().snapshot.messages.some(message => message.body === "原项目上的消息")')
    const writes = await browser.evaluate('__presence.pendingRequests.filter(call => ["threads.create", "thread.messages.send"].includes(call.method))')
    assert.deepEqual(writes.map(call => call.method), ['threads.create', 'thread.messages.send'])
    assert.equal(writes[0].input.workspaceOnly, true)
    assert.equal(writes[0].input.workspace, null)
    assert.equal(writes[1].input.draft.body, '原项目上的消息')
  })

  test('project failure stops a waiting attachment, and Retry only switches projects', async () => {
    await openDraft(false)
    const project = '.pending-thread-controls .mission-editor-project-property'
    await browser.evaluate('__presence.controls.failNextProjectWrite = true; __presence.controls.projectWriteGate = new Promise(resolve => window.releaseProjectWrite = resolve); true')
    await click(project)
    await click('.mission-editor-project-list .compact-option')
    await browser.evaluate(`(() => {
      const transfer = new DataTransfer()
      transfer.items.add(new File(['keep me'], 'pending.txt', { type: 'text/plain' }))
      const input = document.querySelector('form.composer input[type="file"]')
      input.files = transfer.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
    await browser.evaluate('window.releaseProjectWrite()')
    await browser.wait('Boolean(document.querySelector(".pending-composer-notice"))')
    assert.deepEqual(await browser.evaluate('__presence.controls.preparedFiles'), [])
    await click('.pending-composer-notice button')
    await browser.wait(`document.querySelector('${project}').textContent.includes('快速对话') && !document.querySelector('.pending-composer-notice')`)
    assert.deepEqual(await browser.evaluate('__presence.controls.preparedFiles'), [])
    assert.equal(await browser.evaluate('__presence.pendingRequests.some(call => call.method === "thread.messages.send")'), false)
  })

  test('quick chat waits for a directory and preserves the prepared attachment after failure', async () => {
    await openDraft(false, '&quickStart')
    const project = '.pending-thread-controls .mission-editor-project-property'
    const notice = '.pending-composer-notice'
    const chooseDirectory = async () => {
      await click(project)
      await browser.click('[...document.querySelectorAll(".mission-editor-project-list .compact-option")].find(button => button.textContent.includes("rovai-ai"))')
    }
    const attach = name => browser.evaluate(`(() => {
      const data = new DataTransfer()
      data.items.add(new File(['附件'], ${JSON.stringify(name)}, { type: 'text/plain' }))
      const input = document.querySelector('form.composer input[type=file]')
      input.files = data.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
    const hold = () => browser.evaluate('__presence.controls.projectWriteGate = new Promise(resolve => window.releaseSwitch = resolve); true')
    await browser.wait(`document.querySelector('${project}')?.textContent.includes('快速对话')`)
    await click(editor)
    await browser.send('Input.insertText', { text: '确认新目录' })
    await attach('已有附件.txt')
    // The ready card renders the extension separately. Its remove action names the full file.
    await browser.wait(`Boolean(document.querySelector('.composer-attachment-strip .attachment-remove[aria-label="移除附件 已有附件.txt"]'))`)
    await browser.evaluate('__presence.pendingRequests.length = 0; __presence.controls.failNextProjectWrite = "inaccessible"')
    await hold()
    await chooseDirectory()
    await browser.wait(`!!document.querySelector('${send}')`)
    await click(send)
    await attach('等待的附件.txt')
    await browser.evaluate('window.releaseSwitch()')
    await browser.wait(`document.querySelector('${notice} > span')?.textContent === '无法访问所选项目，消息未发送。'`)
    assert.equal(await browser.evaluate(`document.querySelector('${project}').textContent`), '快速对话')
    assert.deepEqual(await browser.evaluate(`[...document.querySelectorAll('${notice} button')].map(button => button.textContent)`), ['重试', '选择其他项目'])
    await assertNoticeLayout()
    assert.deepEqual(await browser.evaluate('__presence.controls.preparedFiles'), ['已有附件.txt'])
    assert.equal(await browser.evaluate('document.querySelector("#camp-message").textContent'), '确认新目录')
    assert.equal(await browser.evaluate('!!document.querySelector(".prototype-toast")'), false)
    assert.equal(await browser.evaluate('__presence.pendingRequests.some(call => call.method === "thread.messages.send")'), false)
    await click(notice + ' button:last-child')
    await browser.wait('Boolean(document.querySelector(".mission-editor-project-list"))')
    await browser.key('Escape')
    await hold()
    await chooseDirectory()
    await click(send)
    assert.equal(await browser.evaluate('__presence.pendingRequests.some(call => call.method === "thread.messages.send")'), false)
    await browser.evaluate('window.releaseSwitch()')
    await browser.wait('__presence.pendingRequests.some(call => call.method === "thread.messages.send")')
    const writes = await browser.evaluate('__presence.pendingRequests.filter(call => ["threads.create", "thread.messages.send"].includes(call.method))')
    assert.deepEqual(writes.map(call => call.method), ['threads.create', 'threads.create', 'thread.messages.send'])
    assert.equal(writes[1].input.workspace.projectPath, '/prototype/rovai-ai')
    assert.equal(writes[2].input.draft.attachments.length, 1)
    assert.equal(writes[2].input.draft.body, '确认新目录')
  })

  test('adding a project default discards an empty picker and saves only the selected teammate', async () => {
    const heading = '.project-conversation-defaults-heading'
    const row = '.project-conversation-defaults-row:has([title="/prototype/rovai-ai"])'
    const value = row + ' .project-conversation-defaults-value'
    const remove = row + ' .project-conversation-defaults-remove'
    const search = '.pending-thread-picker input'
    const url = pathToFileURL(join(root, 'rovai-teammate-presence.html'))
    const open = async suffix => {
      url.search = 'projectDefaults' + suffix
      await browser.send('Page.navigate', { url: url.href })
      await browser.wait(`location.href === ${JSON.stringify(url.href)} && Boolean(window.__projectDefaultWrites)`)
    }
    const expectBlankPicker = async () => {
      await browser.wait(`document.querySelector('${value}')?.getAttribute('aria-expanded') === 'true'
        && document.activeElement === document.querySelector('${search}')`)
      assert.equal(await browser.evaluate(`document.querySelector('${value}').textContent`), '选择队员')
      assert.equal(await browser.evaluate('Boolean(document.querySelector(\'.pending-thread-check[aria-pressed="true"]\'))'), false)
      assert.equal(await browser.evaluate(`document.querySelector('${heading} > span').textContent`), '1 个')
      assert.equal(await browser.evaluate(`Boolean(document.querySelector('${remove}'))`), false)
    }
    const cancel = async () => {
      await browser.key('Escape')
      await browser.wait(`!document.querySelector('${row}') && !document.querySelector('.pending-thread-picker')`)
      assert.deepEqual(await browser.evaluate('__projectDefaultWrites'), [])
    }
    const add = async () => {
      await click('.project-conversation-defaults-add')
      await click('.pending-thread-default-menu [role="menuitem"]')
      await expectBlankPicker()
    }
    await browser.send('Emulation.setFocusEmulationEnabled', { enabled: true })
    await open('')
    await click(heading)
    await add()
    await browser.key('Enter')
    await expectBlankPicker()
    await cancel()
    await add()
    await browser.click('[...document.querySelectorAll(".pending-thread-person .compact-option")].find(button => button.querySelector("strong").textContent === "阿澈")')
    await browser.wait(`Boolean(document.querySelector('${remove}')) && !document.querySelector('.pending-thread-picker')`)
    assert.match(await browser.evaluate(`document.querySelector('${value}').textContent`), /阿澈/)
    assert.equal(await browser.evaluate(`document.querySelector('${heading} > span').textContent`), '2 个')
    assert.deepEqual(await browser.evaluate('__projectDefaultWrites'), [{
      projectPath: '/prototype/rovai-ai',
      roster: { memberAgentIds: ['presence-member-1'], defaultLeadAgentId: 'presence-member-1' }
    }])
    await browser.wait(`document.querySelector('${row} .project-defaults-undo').getBoundingClientRect().top >= document.querySelector('${value}').getBoundingClientRect().bottom`)
    await click(row + ' .project-defaults-undo')
    await browser.wait(`!document.querySelector('${row}')`)
    assert.deepEqual(await browser.evaluate('__projectDefaultWrites.at(-1)'), { projectPath: '/prototype/rovai-ai', roster: null })
    const saved = '.project-conversation-defaults-row:has([title="/prototype/rovai-docs"])'
    await click(saved + ' .project-conversation-defaults-value')
    await browser.send('Input.insertText', { text: 'luoke' })
    await browser.key('Enter')
    await browser.wait(`!!document.querySelector('${saved} .project-defaults-undo')`)
    await click(saved + ' .project-defaults-undo')
    assert.deepEqual(await browser.evaluate('__projectDefaultWrites.at(-1).roster'), {
      memberAgentIds: ['presence-member-0', 'presence-member-1'], defaultLeadAgentId: 'presence-member-1'
    })
    assert.equal(await browser.evaluate(`!!document.querySelector('${saved} .project-defaults-undo')`), false)
    await open('&focusProject')
    await expectBlankPicker()
    await cancel()
  })
})

test('one-on-one desktop header keeps the task count, preview actions and directory clear of the invite button',
  { timeout: 45_000, skip: !chromeInstalled && 'Chrome is not installed' }, async t => {
    const root = await mkdtemp(join(tmpdir(), 'rovai-desktop-thread-header-'))
    t.after(() => rm(root, { recursive: true, force: true }))
    await promisify(execFile)(process.execPath, [resolve(import.meta.dirname, '../fixtures/run-presence/build.mjs'), root])
    await verifyDesktopThreadHeader(root, chrome)
  })

test('public group queue status appears only while the recipient waits for an earlier Run', { timeout: 45_000 }, async t => {
  if (!chromeInstalled) {
    t.skip('Chrome is not installed')
    return
  }
  const root = await mkdtemp(join(tmpdir(), 'rovai-queue-status-'))
  let browser
  try {
    await promisify(execFile)(process.execPath, [resolve(import.meta.dirname, '../fixtures/run-presence/build.mjs'), root])
    browser = await launchAcceptanceBrowser({ executable: chrome,
      args: ['--headless=new', `--user-data-dir=${join(root, 'profile')}`, '--no-first-run',
        '--disable-background-networking', '--remote-debugging-port=0', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), 'about:blank'] })
    await browser.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 920, deviceScaleFactor: 1, mobile: false })
    const page = pathToFileURL(join(root, 'rovai-teammate-presence.html'))
    page.search = 'pure=1&scenario=queue_status&stage=0'
    await browser.send('Page.navigate', { url: page.href })
    const select = selector => `document.querySelector(${JSON.stringify(selector)})`
    const text = selector => browser.evaluate(`${select(selector)}?.textContent ?? null`)
    const receipt = id => `[data-message-id="${id}"] .user-message-receipt`
    const queue = index => `[data-delivery-queue-agent-id="presence-member-${index}"] .execution-run-status`
    const executionEntry = '.camp-detail-entry[data-detail="execution"]'
    await browser.wait(`!!window.__presence && !!${select(executionEntry)}`)
    await browser.click(select(executionEntry))
    const railAlice = '.run-pulse-inspector button[data-agent-id="presence-member-0"]'
    await browser.wait(`!!${select(railAlice)}`)
    assert.equal(await browser.evaluate(`${select(railAlice)}.getAttribute('aria-label')`), '打开爱丽丝的执行过程')
    assert.equal(await browser.evaluate(`${select(railAlice)}.querySelector('.run-pulse-chip-state') === null`), true)

    await browser.click(select('.camp-detail-popover .execution-placement-button'))
    const moveBottom = '.execution-placement-option[data-placement="bottom"]'
    await browser.wait(`!!${select(moveBottom)}`)
    await browser.click(select(moveBottom))
    const overview = '.run-pulse-bottom .run-pulse-overview-chip'
    await browser.wait(`!!${select(overview)}`)
    await browser.click(select(overview))
    await browser.wait(`!!${select(queue(0))}`)

    assert.equal(await text(receipt('queue-request')), null)
    assert.equal(await text(queue(0)), '')
    assert.equal(await browser.evaluate(`${select(queue(0))}.getAttribute('title')`), null)
    const alice = '.run-pulse-bottom button[data-agent-id="presence-member-0"]'
    assert.equal(await browser.evaluate(`${select(alice)}.getAttribute('aria-label')`), '打开爱丽丝的执行过程')
    assert.equal(await browser.evaluate(`${select(alice)}.querySelector('.run-pulse-chip-state svg') === null`), true)

    await browser.evaluate('__presence.setStage(1)')
    const starting = '[data-agent-run-id="queue-current"] .execution-run-status'
    await browser.wait(`${select(starting)}?.textContent === '启动中…'`)
    assert.equal(await text(queue(0)), null)
    assert.equal(await text(receipt('queue-request')), null)

    await browser.evaluate('__presence.setStage(2)')
    await browser.wait(`${select(receipt('queue-followup'))}?.textContent === '排队中'`)
    assert.equal(await text(queue(0)), '排队中')
    assert.equal(await browser.evaluate(`${select(queue(0))}.title`), '等待上一轮完成')
    assert.match(await browser.evaluate(`${select(alice)}.getAttribute('aria-label')`), /执行中/)

    await browser.evaluate('__presence.setStage(3)')
    const mixed = receipt('queue-mixed')
    await browser.wait(`${select(mixed)}?.textContent === '排队中 1'`)
    assert.equal(await text(queue(0)), '排队中')
    assert.equal(await text(queue(1)), '')
    await browser.click(select(mixed))
    await browser.wait('document.querySelectorAll(".user-message-receipt-recipient").length === 2')
    assert.deepEqual(await browser.evaluate(`Array.from(document.querySelectorAll('.user-message-receipt-recipient'), row => ({
      name: row.querySelector('strong').textContent, status: row.querySelector('small')?.textContent ?? null
    }))`), [{ name: '爱丽丝', status: '排队中' }, { name: '奥黛丽', status: null }])

    const out = process.env.ROVAI_PRESENCE_UI_OUTPUT
    if (out) await mkdir(out, { recursive: true })
    for (const theme of ['day', 'night', 'horizon', 'classic-red', 'ember']) {
      await browser.evaluate(`__presence.setTheme('${theme}')`)
      await browser.wait(`document.documentElement.dataset.themeId === '${theme}'`)
      assert.equal(await text(mixed), '排队中 1')
      assert.equal(await browser.evaluate('document.documentElement.scrollWidth > innerWidth'), false)
      if (out && (theme === 'day' || theme === 'night')) {
        await browser.evaluate(`Promise.all(document.getAnimations()
          .filter(animation => Number.isFinite(animation.effect?.getComputedTiming().endTime))
          .map(animation => animation.finished.catch(() => undefined)))`)
        await browser.capture(join(out, `queue-status-${theme}.png`))
      }
    }
    assert.deepEqual(browser.errors, [])
  } finally {
    await browser?.close()
    await rm(root, { recursive: true, force: true })
  }
})

test('production conversation presence matches the continuous execution bar and durable retry recovery', {timeout:180_000}, async t => {
if (!chromeInstalled) {
  t.skip('Chrome is not installed; conversation presence acceptance did not run')
  return
}
const root = process.env.ROVAI_PRESENCE_UI_FIXTURE ?? await mkdtemp(join(tmpdir(), 'rovai-run-presence-'))
const out = process.env.ROVAI_PRESENCE_UI_OUTPUT ?? join(root, 'screenshots')
await promisify(execFile)(process.execPath, [resolve(import.meta.dirname, '../fixtures/run-presence/build.mjs'), root])
await mkdir(out, { recursive:true })
const native = await launchAcceptanceBrowser({executable:chrome,
  args:['--headless=new',`--user-data-dir=${join(root,'profile')}`,'--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-crash-reporter','--disable-breakpad','--remote-debugging-port=0',...(process.platform==='linux'?['--no-sandbox']:[]),'about:blank']})
await native.send('Emulation.setFocusEmulationEnabled',{enabled:true})
const b = {...native,
  click:selector=>native.click(`document.querySelector(${JSON.stringify(selector)})`),
  async key(key) {const code=key===' '?'Space':key;await native.send('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode:key==='Enter'?13:key===' '?32:key==='Tab'?9:27,...(key==='Enter'?{text:'\r',unmodifiedText:'\r'}:{})});await native.send('Input.dispatchKeyEvent',{type:'keyUp',key,code})}
}, report = { scenarios:[], interactions:[], viewports:[] }
const settle = () => pause(220)
const stage = async n => { await b.evaluate(`__presence.setStage(${n})`); await settle() }
const scenario = async (name,n) => { await b.evaluate(`__presence.setScenario(${JSON.stringify(name)});__presence.setStage(${n})`); await settle() }
const rest = async () => { await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:4,y:4});await b.evaluate('document.activeElement?.blur()');await settle() }
const row = '[data-presence-run="run-alice"]'
const mainReceipt = '[data-message-id="request-main"] .user-message-receipt'
const mainReceiptLabel = () => b.evaluate(`document.querySelector('${mainReceipt}')?.textContent ?? null`)
const stopGeometry = () => b.evaluate(`(() => {
  const bubble=document.querySelector('.run-presence-stop-confirmation');
  const rect=e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]};
  const question=bubble.querySelector('h2'),buttons=[...bubble.querySelectorAll('button')];
  return {rect:rect(bubble),buttons:buttons.map(rect),text:buttons.map(e=>e.innerText),
    question:question.textContent,font:getComputedStyle(question).fontSize,weight:getComputedStyle(question).fontWeight,
    overflow:bubble.scrollWidth>bubble.clientWidth||document.documentElement.scrollWidth>innerWidth,
    inside:bubble.getBoundingClientRect().left>=0&&bubble.getBoundingClientRect().right<=innerWidth&&bubble.getBoundingClientRect().bottom<=innerHeight,
    spinner:!!bubble.querySelector('.run-presence-stop-busy'),busy:bubble.getAttribute('aria-busy')};
})()`)
const identity = () => b.evaluate(`(() => {
  const row = document.querySelector('${row}')
  const previous = [...document.querySelectorAll('[data-message-id]')]
    .filter(message => message.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).at(-1)
  return { continuation: row.dataset.continuation, avatar: !!row.querySelector('.member-avatar'),
    after: previous?.dataset.messageId, gap: previous ? row.getBoundingClientRect().top - previous.getBoundingClientRect().bottom : null }
})()`)
try {
  await b.send('Page.navigate',{url:pathToFileURL(join(root,'rovai-teammate-presence.html')).href})
  await b.wait('!!window.__presence && !!document.querySelector(".composer-box")')
  for (const [name,total] of Object.entries({stream:5,parallel:5,single:5,interleaved:6,same_member:5,followup:6,failed:3,silent:3})) {
    for(let n=0;n<total;n++) {
      await scenario(name,n)
      const result=await b.evaluate('__presence.verify()')
      for(const key of ['allMessagesPresent','messagesInOrder','uniqueMessages','slotsAreNotMessages','queuedRunsAreStarting','noSuccessfulRows','uniqueRuns','anchoredOrder','independentActivityRows','compactRows','identityMatchesRun','textOnlyPreviews','resumeOnlyOnTerminal']) assert.equal(result[key],true,`${name}/${n}/${key}`)
      assert.equal(result.overflow,false)
      report.scenarios.push({name,stage:n,...result})
    }
    console.log(`PASS ${name}: ${total} stages`)
  }

  // The anchor rail must leave the shared center line intact, including across the wide-window breakpoint.
  await scenario('followup', 3)
  await b.wait('!!document.querySelector(".conversation-anchor-nav")')
  for (const width of [2560, 1800, 1799, 1440]) {
    await b.send('Emulation.setDeviceMetricsOverride', { width, height: 920, deviceScaleFactor: 1, mobile: false })
    await settle()
    const deltas = await b.evaluate(`(() => {
      const box = document.querySelector('#camp-message').closest('.composer-box').getBoundingClientRect()
      const list = document.querySelector('.camp-timeline')
      const rect = selector => list.querySelector(selector).getBoundingClientRect()
      const offsets = selector => [rect(selector).left - box.left, rect(selector).right - box.right]
      return [box.width - 790, rect('.timeline-track').width - 874,
        rect('.conversation-bubble.agent .agent-message-content').left - box.left,
        rect('.conversation-bubble.user .message-bubble').right - box.right,
        ...offsets('.run-source-reference'), ...offsets('.run-presence-line'), list.scrollWidth - list.clientWidth]
    })()`)
    assert.ok(deltas.every(value => Math.abs(value) <= 1), `${width}px: bubble, source and execution bar offsets: ${deltas}`)
  }

  await verifyRunSources(b, out, report)

  // Run identity uses the same profile card and frozen model disclosure as messages.
  await scenario('stream',1)
  const avatarTrigger = `${row} .message-author-avatar-trigger`
  const nameTrigger = `${row} .message-author-name-trigger`
  const modelTrigger = `${row} .thread-model-summary`
  const profileCard = '.mention-profile-popover'
  await b.click(avatarTrigger); await settle()
  assert.match(await b.evaluate(`document.querySelector('${profileCard}').textContent`),/爱丽丝/)
  assert.equal(await b.evaluate(`document.querySelector('${avatarTrigger}').getAttribute('aria-expanded')`),'true')
  assert.equal(await b.evaluate('!!document.querySelector(".camp-detail-popover:not([hidden])")'),false)
  assert.equal(await b.evaluate(`document.querySelector('${profileCard}').getAttribute('aria-modal')`), 'false')
  assert.equal(await b.evaluate(`!!document.querySelector('${profileCard} .member-portrait')`), false)
  assert.equal(await b.evaluate(`document.querySelector('${profileCard} .identity-card-more').open`), false)
  assert.equal(await b.evaluate(`Boolean(document.querySelector('.identity-card-more').compareDocumentPosition(document.querySelector('.identity-card-runtime')) & Node.DOCUMENT_POSITION_FOLLOWING)`), true, 'Optional identity fields precede the low-emphasis runtime footer')
  await b.click('.identity-card-more summary'); await settle()
  assert.equal(await b.evaluate(`document.querySelector('${profileCard} .identity-card-more').open`), true)
  await b.capture(join(out,'run-member-card-expanded.png'))
  await b.click('.identity-card-more summary'); await settle()
  await b.capture(join(out,'run-member-card.png')); await b.key('Escape'); await settle()
  assert.equal(await b.evaluate(`document.activeElement.matches('${avatarTrigger}')`),true)
  await b.key(' '); await settle()
  assert.equal(await b.evaluate(`document.activeElement.closest('${profileCard}') !== null`),true)
  await b.click('[contenteditable=true]'); await settle()
  assert.equal(await b.evaluate(`!!document.querySelector('${profileCard}')`),false)
  await b.evaluate(`document.querySelector('${nameTrigger}').focus()`); await b.key('Enter'); await settle()
  assert.equal(await b.evaluate(`document.activeElement.closest('${profileCard}') !== null`),true)
  // Profile intentionally uses today's defaults; the running model stays frozen.
  assert.match(await b.evaluate(`document.querySelector('${profileCard} .identity-card-runtime').textContent`),/智能体默认/)
  await b.key('Escape'); await settle()
  assert.equal(await b.evaluate(`document.activeElement.matches('${nameTrigger}')`),true)
  await b.evaluate(`__presence.setIdentityFields(${JSON.stringify({ displayName: '很长的队员名称爱丽丝'.repeat(3), teamRole: '负责跨端产品体验和方案验证的队员'.repeat(3), professionalResponsibilities: '保持职责全文可读。'.repeat(200), personalityTraits: ['细致', '好奇'], workingPrinciples: '先确认事实，再提出方案。'.repeat(20), growthTopic: '持续改善表达。'.repeat(20), runtimeConfiguration: null, runtimeReadiness: { status: 'runtime_not_configured', blockers: [] } })})`)
  await b.click(avatarTrigger); await settle()
  assert.match(await b.evaluate(`document.querySelector('${profileCard} .identity-card-runtime').textContent`), /未配置/)
  for (const [width, height] of [[1440,920], [375,812], [844,390]]) for (const theme of ['day','night']) {
    await b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await b.evaluate(`__presence.setTheme('${theme}')`); await settle()
    const geometry = await b.evaluate(`(() => {
      const panel = document.querySelector('${profileCard}'), inner = panel.querySelector('.mention-profile-popover-inner');
      const r = panel.getBoundingClientRect(); return { inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
        horizontalOverflow: inner.scrollWidth > inner.clientWidth, scrollable: inner.scrollHeight > inner.clientHeight,
        closeHeight: panel.querySelector('.identity-card-close').getBoundingClientRect().height };
    })()`)
    assert.equal(geometry.inside, true); assert.equal(geometry.horizontalOverflow, false); assert.equal(geometry.scrollable, true)
    if (width === 375) assert.ok(geometry.closeHeight >= 44)
    await b.capture(join(out, `identity-long-${theme}-${width}.png`))
  }
  await b.click('.identity-card-close'); await settle()
  assert.equal(await b.evaluate(`document.activeElement.matches('${avatarTrigger}')`),true)
  await b.evaluate(`__presence.setIdentityFields({professionalResponsibilities:'',personalityTraits:[],workingPrinciples:'',growthTopic:''})`)
  await b.click(avatarTrigger); await settle()
  assert.equal(await b.evaluate(`!!document.querySelector('.identity-card-responsibilities') || !!document.querySelector('.identity-card-more')`), false, 'Empty identity fields leave no placeholders')
  assert.ok(await b.evaluate(`!!document.querySelector('.identity-card-runtime')`))
  await b.key('Escape'); await settle()
  await b.evaluate('__presence.setIdentityFields({}); __presence.setTheme("day")')
  await b.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 920, deviceScaleFactor: 1, mobile: false }); await settle()
  assert.equal(await b.evaluate(`document.querySelector('${modelTrigger}').textContent`),'frozen-run-model · high')
  await b.click(modelTrigger); await settle()
  const modelFields = () => b.evaluate('document.querySelector(".thread-model-fields").textContent')
  assert.match(await modelFields(),/Codex.*模型frozen-run-model.*推理强度high/s)
  await b.capture(join(out,'run-model-card.png')); await b.key('Escape'); await settle()
  assert.equal(await b.evaluate(`document.activeElement.matches('${modelTrigger}')`),true)
  for (const [record,summary,field] of [
    [{adapterKind:'claude-code-cli',modelId:'claude-run-model',reasoningEffort:'max'},'claude-run-model · max','思考强度max'],
    [{adapterKind:'pi',modelId:'pi-run-model',reasoningEffort:'medium'},'pi-run-model · medium','思考强度medium'],
    [{adapterKind:'minimax-code-cli',modelId:'minimax-run-model',reasoningEffort:'high'},'minimax-run-model · high','思考强度high'],
    [{adapterKind:'minimax-code-cli',modelId:'minimax-run-model',reasoningEffort:null},'minimax-run-model','模型minimax-run-model'],
    [{adapterKind:'codex-cli',modelId:null,reasoningEffort:null},'智能体默认','模型智能体默认'],
    [{adapterKind:'codex-cli',modelId:'observed-model',reasoningEffort:null},'observed-model','模型observed-model'],
    [{modelId:'legacy-observed'},'legacy-observed','模型legacy-observed'],
    [null,null,null],
    [undefined,null,null]
  ]) {
    await b.evaluate(`__presence.setRunModel(${JSON.stringify(record)})`); await settle()
    if (summary === null) {
      assert.equal(await b.evaluate(`!!document.querySelector('${modelTrigger}')`),false,'Unrecorded models have no trigger')
      assert.equal(await b.evaluate('!!document.querySelector(".thread-model-popover")'),false,'Unrecorded models have no disclosure')
      continue
    }
    assert.equal(await b.evaluate(`document.querySelector('${modelTrigger}').textContent`),summary)
    await b.click(modelTrigger); await settle()
    assert.ok((await modelFields()).includes(field))
    if (record?.adapterKind === 'minimax-code-cli' && record.reasoningEffort) await b.capture(join(out,'minimax-run-model-card.png'))
    await b.key('Escape'); await settle()
  }
  const historyMessage = '[data-message-id="history-alice"]'
  const historyModelTrigger = `${historyMessage} .message-model-summary`
  for (const [record,summary] of [
    [null,null],
    [undefined,null],
    [{modelId:'legacy-history-model'},'legacy-history-model'],
    [{adapterKind:'codex-cli',modelId:null,reasoningEffort:null},'智能体默认']
  ]) {
    await b.evaluate(`__presence.setHistoryModel(${JSON.stringify(record)})`); await settle()
    assert.equal(await b.evaluate(`!!document.querySelector('${historyMessage}')`),true,'The historical message stays mounted')
    if (summary === null) assert.equal(await b.evaluate(`!!document.querySelector('${historyModelTrigger}')`),false)
    else assert.equal(await b.evaluate(`document.querySelector('${historyModelTrigger}').textContent`),summary)
    assert.equal(await b.evaluate('!!document.querySelector(".thread-model-popover")'),false)
  }
  for (const [membership,presence] of [['active','removed'],['left','present']]) {
    await b.evaluate(`__presence.setMemberAvailability('${membership}','${presence}')`); await settle()
    assert.equal(await b.evaluate(`document.querySelectorAll('${row} .message-author-trigger').length`),0)
    assert.equal(await b.evaluate(`!!document.querySelector('${row} .member-avatar')`),true)
  }
  await scenario('stream',2)
  assert.equal(await b.evaluate(`document.querySelectorAll('${row} .bubble-meta, ${row} .message-author-trigger').length`),0)
  report.interactions.push('Run avatar/name open the shared profile card; keyboard focus restores; model disclosure uses frozen Run facts across adapters/default/legacy/missing records; removed/left members stay static; continuation omits duplicate identity')

  // Explicit DOM expectations: do not use the projector itself as the oracle.
  const followupOrder = () => b.evaluate(`Array.from(document.querySelectorAll('[data-message-id],[data-presence-run],.member-joined-card,.run-file-changes-card')).map(e => e.dataset.messageId ?? (e.dataset.presenceRun ? 'run-presence:'+e.dataset.presenceRun : e.classList.contains('member-joined-card') ? 'joined' : 'files'))`)
  const fixedStart = ['history-user','history-alice','request-main','followup-1','followup-2','reply-alice','joined','files','run-presence:run-alice-next','followup-peer']
  await scenario('followup',3)
  assert.deepEqual(await followupOrder(),fixedStart)
  assert.equal(await b.evaluate(`document.querySelector('[data-presence-run="run-alice-next"]').dataset.continuation`),'false')
  assert.equal(await b.evaluate(`document.querySelectorAll('[data-message-output-id="reply-alice"] .run-result-stack > article').length`),2)
  await b.evaluate('__presence.resync()'); await settle()
  assert.deepEqual(await followupOrder(),fixedStart)
  await b.capture(join(out,'followup-start-after-output-group.png'))
  await stage(4)
  assert.deepEqual(await followupOrder(),[...fixedStart.filter(id=>!id.startsWith('run-presence:')),'reply-followup','run-presence:run-alice-next'])
  assert.equal(await b.evaluate(`document.querySelector('[data-presence-run="run-alice-next"]').dataset.continuation`),'true')
  await b.capture(join(out,'followup-own-publication.png'))
  report.interactions.push('queued follow-up starts after the previous reply, joined and Files Changed cards; later peer message and resync preserve position; only its own publication advances it')

  // A real incremental evidence stream, not a CSS animation of a completed body.
  await scenario('stream',0)
  await b.evaluate('window.savedRow=document.querySelector(".conversation-run-presence");window.savedMessageIds=__presence.getState().snapshot.messages.map(m=>m.id)')
  const sample=()=>b.evaluate(`(() => {const e=document.querySelector('.run-presence-preview'),row=e.closest('.conversation-run-presence'),run=__presence.getState().snapshot.executionEvidence.filter(e=>e.agentRunId==='run-alice').at(-1),range=document.createRange();range.setStart(e.firstChild,0);range.setEnd(e.firstChild,1);return {text:e.textContent,raw:run.payload.delta,height:row.getBoundingClientRect().height,top:row.getBoundingClientRect().top,scroll:e.scrollLeft,firstCharacterLeft:range.getBoundingClientRect().left,stopLeft:row.querySelector('.run-presence-stop').getBoundingClientRect().left,ellipsis:getComputedStyle(e).textOverflow,sameNode:row===window.savedRow,ids:__presence.getState().snapshot.messages.map(m=>m.id)}})()`)
  const first=await sample();await b.capture(join(out,'stream-start.png'));await pause(600);const second=await sample()
  assert.ok(second.text.length>first.text.length)
  assert.ok(second.raw.length>first.raw.length)
  assert.equal(second.text,second.raw.split(/\r\n?|\n/).findLast(line=>line.trim()).trim())
  assert.equal(first.height,second.height);assert.equal(first.top,second.top);assert.equal(second.sameNode,true);assert.deepEqual(second.ids,first.ids)
  await b.wait('document.querySelector(".run-presence-preview").scrollWidth>document.querySelector(".run-presence-preview").clientWidth')
  const overflow=await sample();assert.equal(overflow.height,first.height);assert.equal(overflow.top,first.top)
  assert.equal(overflow.scroll,0);assert.equal(overflow.ellipsis,'ellipsis');assert.equal(overflow.firstCharacterLeft,first.firstCharacterLeft);assert.equal(overflow.stopLeft,first.stopLeft)
  await pause(350);const laterOverflow=await sample();assert.ok(laterOverflow.text.length>overflow.text.length);assert.equal(laterOverflow.scroll,0);assert.equal(laterOverflow.firstCharacterLeft,first.firstCharacterLeft);assert.equal(laterOverflow.stopLeft,first.stopLeft)
  await b.capture(join(out,'stream-overflow.png'))
  report.interactions.push({streaming:'growing evidence; single-line ellipsis preserves beginning, first character and Stop position; no horizontal scrolling or vertical jump',samples:[first.text.length,second.text.length,overflow.text.length,laterOverflow.text.length],lineHeight:first.height})

  await scenario('stream',0)
  await b.click('.run-presence-open');await settle()
  assert.match(await b.evaluate('document.querySelector(".camp-detail-popover").innerText'),/执行/)
  const beforeDetail=await b.evaluate('document.querySelector(".camp-detail-popover").innerText')
  await pause(450)
  assert.notEqual(await b.evaluate('document.querySelector(".camp-detail-popover").innerText'),beforeDetail)
  await b.capture(join(out,'stream-detail.png'));await b.key('Escape');await settle()
  report.interactions.push('full production Run detail receives the same incremental narration')

  await scenario('stream',0)
  const lineGeometry = () => b.evaluate('(() => {const r=document.querySelector(".run-presence-line").getBoundingClientRect(),s=document.querySelector(".run-presence-stop").getBoundingClientRect();return [r.x,r.y,r.height,s.x,s.y]})()')
  const geometry = await lineGeometry()
  for (const [source, expected] of [['第一行正在输出','第一行正在输出'],['第一行正在输出\n','第一行正在输出'],
    ['第一行正在输出\n第二','第二'],['第一行正在输出\n第二行继续','第二行继续'],
    ['第一行正在输出\r\n第二行继续\r\n\r\n第三行','第三行']]) {
    await b.evaluate('__presence.showNarration(' + JSON.stringify(source) + ')'); await settle()
    assert.equal(await b.evaluate('document.querySelector(".run-presence-preview").textContent'),expected)
    assert.deepEqual(await lineGeometry(),geometry)
  }
  assert.equal(await b.evaluate('document.querySelectorAll(".run-presence-spinner").length'),1)
  assert.equal(await b.evaluate('document.querySelectorAll(".run-presence-guide, .run-presence-preview .running-text-highlight").length'),0)
  assert.equal(await b.evaluate('getComputedStyle(document.querySelector(".run-presence-spinner svg")).animationName'),'camp-marker-spin')
  assert.equal(await b.evaluate('getComputedStyle(document.querySelector(".run-presence-spinner svg")).animationDuration'),'0.9s')
  await b.click('.run-presence-open'); await settle()
  const complete = await b.evaluate('document.querySelector(".camp-detail-popover").textContent')
  for (const text of ['第一行正在输出','第二行继续','第三行']) assert.ok(complete.includes(text))
  await b.key('Escape'); await settle()
  report.interactions.push('original LF/CRLF and blank lines advance narration in the same fixed row; the activity circle replaces RunningText; details preserve the complete source')

  await b.evaluate('__presence.showStartupStatus("runtime_initializing")'); await settle()
  const startupGeometry = await lineGeometry()
  assert.equal(await b.evaluate('document.querySelector(".run-presence-preview").textContent'),'启动中…')
  await b.evaluate('__presence.showStartupStatus(null)'); await settle()
  assert.match(await b.evaluate('document.querySelector(".run-presence-preview").textContent'),/^爱丽丝(?:正在为你推进|正在推进这项任务|正与你一起推进)…$/)
  assert.deepEqual(await lineGeometry(),startupGeometry)
  report.interactions.push('authoritative initialization changes to accepted-request fallback in the same row')
  const chineseCopy = await b.evaluate('document.querySelector(".run-presence-preview").textContent')
  const durationBefore = await b.evaluate('document.querySelector(".run-presence-time").dateTime')
  const timePosition = await b.evaluate('document.querySelector(".run-presence-time").getBoundingClientRect().x')
  await b.evaluate('__presence.resync()'); await pause(1100)
  assert.equal(await b.evaluate('document.querySelector(".run-presence-preview").textContent'),chineseCopy)
  assert.notEqual(await b.evaluate('document.querySelector(".run-presence-time").dateTime'),durationBefore)
  await b.click('.run-presence-time'); await settle()
  assert.equal(await b.evaluate('document.querySelector(".camp-detail-popover [data-agent-run-id=run-alice]")?.getAttribute("data-agent-run-id")'), 'run-alice')
  await b.key('Escape'); await settle()
  assert.equal(await b.evaluate('document.querySelector(".run-presence-time").getBoundingClientRect().x'),timePosition)
  assert.equal(await b.evaluate('getComputedStyle(document.querySelector(".run-presence-time")).textDecorationLine'),'none')
  await b.evaluate('__presence.setLanguage("en")'); await settle()
  assert.match(await b.evaluate('document.querySelector(".run-presence-preview").textContent'),/^爱丽丝 is (?:moving this forward|working on this task|working through this with you)…$/)
  assert.match(await b.evaluate('document.querySelector(".run-presence-time").textContent'),/Running for .*s$/)
  await b.evaluate('__presence.setLanguage("zh-CN")'); await settle()
  assert.equal(await b.evaluate('document.querySelector(".run-presence-preview").textContent'),chineseCopy)
  report.interactions.push('time updates from Run start, opens that exact card and stays fixed on hover; fallback choice survives refresh and language switching')


  await scenario('stream',1)
  const activeCommand = await b.evaluate('document.querySelector(".run-presence-preview").textContent')
  assert.match(activeCommand,/rg -n/)
  await b.evaluate('__presence.showStartupStatus("runtime_initializing",true)'); await settle()
  assert.equal(await b.evaluate('document.querySelector(".run-presence-preview").textContent'),activeCommand)
  await b.capture(join(out,'command-before-input-ack.png'))
  await b.evaluate('__presence.showStartupStatus(null,true)'); await settle()
  assert.equal(await b.evaluate('document.querySelector(".run-presence-preview").textContent'),activeCommand)
  report.interactions.push('current-epoch command remains visible before and after a delayed input ACK')

  const openContext = async () => {
    const point = await b.evaluate('(() => {const r=document.querySelector(".run-presence-open").getBoundingClientRect();return {x:r.x+80,y:r.y+r.height/2}})()')
    await b.send('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'right',clickCount:1})
    await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'right',clickCount:1})
    await b.wait('!!document.querySelector(".run-presence-menu")')
  }
  await openContext()
  assert.deepEqual(await b.evaluate('Array.from(document.querySelectorAll(".run-presence-menu [role=menuitem]")).map(e=>e.textContent)'),['查看执行过程'])
  assert.equal(await b.evaluate('Array.from(document.querySelectorAll(".camp-detail-popover,.run-presence-stop-confirmation")).some(e=>e.getClientRects().length>0)'),false)
  await b.capture(join(out,'motion-context-day.png'))
  await b.key('Escape'); await settle()
  assert.equal(await b.evaluate('document.activeElement.matches(".run-presence-open")'),true)
  await b.send('Input.dispatchKeyEvent',{type:'keyDown',key:'F10',code:'F10',windowsVirtualKeyCode:121,modifiers:8})
  await b.send('Input.dispatchKeyEvent',{type:'keyUp',key:'F10',code:'F10',windowsVirtualKeyCode:121,modifiers:8})
  await b.wait('!!document.querySelector(".run-presence-menu")')
  await b.click('.run-presence-menu [role=menuitem]'); await settle()
  assert.ok(await b.evaluate('document.querySelectorAll(".camp-detail-popover .running-text-highlight").length'))
  assert.equal(await b.evaluate('Array.from(document.querySelectorAll(".camp-detail-popover .running-text-highlight")).every(e=>getComputedStyle(e).animationDuration==="4.8s")'),true)
  await b.key('Escape'); await settle()
  report.interactions.push('right click and Shift+F10 open the details action without a motion-settings shortcut, Escape restores row focus; left/detail action remains Run-specific and RunCard shares 4.8s')

  await b.click('[contenteditable=true]'); await b.send('Input.insertText',{text:'返回后继续写这条草稿'}); await settle()
  const motionDraft = await b.evaluate('document.querySelector("[contenteditable=true]").textContent')
  await b.click('.sidebar-settings-entry button')
  await b.wait('!!document.querySelector("#appearance-motion")')
  assert.deepEqual(await b.evaluate('Array.from(document.querySelector("#appearance-motion").options).map(o=>o.text)'),['跟随系统','始终减少'])
  assert.equal(await b.evaluate('!!document.querySelector("#appearance-motion")'),true)
  await b.capture(join(out,'motion-settings-focus.png'))
  await b.evaluate('(() => {const e=document.querySelector("#appearance-motion");e.value="reduce";e.dispatchEvent(new Event("change",{bubbles:true}))})()')
  await b.wait('document.documentElement.dataset.motionPreference === "reduce"')
  await b.click('.settings-sidebar-back'); await settle()
  assert.equal(await b.evaluate('document.querySelector("[contenteditable=true]").textContent'),motionDraft)
  assert.equal(await b.evaluate('document.querySelectorAll(".run-presence-preview .running-text-highlight").length'),0)
  assert.equal(await b.evaluate('getComputedStyle(document.querySelector(".run-presence-spinner svg")).animationName'),'camp-marker-spin')
  await b.click('.run-presence-open'); await settle()
  assert.equal(await b.evaluate('Array.from(document.querySelectorAll(".camp-detail-popover .running-text-highlight")).every(e=>getComputedStyle(e).display==="none")'),true)
  await b.key('Escape'); await settle()
  await b.click('.sidebar-settings-entry button')
  await b.wait('!!document.querySelector("#appearance-motion")')
  await b.evaluate('(() => {const e=document.querySelector("#appearance-motion");e.value="system";e.dispatchEvent(new Event("change",{bubbles:true}))})()')
  await b.wait('document.documentElement.dataset.motionPreference === "system"')
  await b.click('.settings-sidebar-back'); await settle()
  assert.equal(await b.evaluate('getComputedStyle(document.querySelector(".run-presence-spinner svg")).animationDuration'),'0.9s')
  report.interactions.push('ordinary settings still reduce RunCard highlights and preserve the draft; the conversation activity spinner is independent of the setting')

  // A stays below its own reply while B speaks; only another A send moves A.
  await scenario('interleaved',2)
  let before=await identity();assert.equal(before.continuation,'true');assert.equal(before.avatar,false);assert.equal(before.after,'reply-alice')
  await b.evaluate(`window.savedRow=document.querySelector('${row}');document.querySelector('${row} .run-presence-open').focus()`)
  await b.capture(join(out,'same-run-continuation.png'))
  await stage(3)
  let after=await identity();assert.equal(after.continuation,'true');assert.equal(after.avatar,false);assert.equal(after.after,'reply-alice');assert.equal(after.gap,before.gap)
  assert.equal(await b.evaluate(`document.querySelector('${row}')===window.savedRow`),true)
  assert.equal(await b.evaluate(`document.activeElement===document.querySelector('${row} .run-presence-open')`),true)
  await rest();await b.capture(join(out,'other-member-interrupts.png'))
  await b.evaluate('document.querySelector("[data-presence-run=run-alice] .run-presence-open").focus()')
  await stage(4)
  after=await identity();assert.equal(after.avatar,false);assert.equal(after.continuation,'true');assert.equal(after.after,'reply-alice-2')
  assert.equal(await b.evaluate('document.querySelector("[data-presence-run=run-alice]")===window.savedRow'),true)
  assert.equal(await b.evaluate('document.activeElement===document.querySelector("[data-presence-run=run-alice] .run-presence-open")'),true)
  await b.capture(join(out,'same-run-replies-again.png'))
  await stage(5);assert.equal(await b.evaluate('document.querySelectorAll(".conversation-run-presence").length'),0)
  report.interactions.push('A reply → B message → A reply: own anchor stays until next own send; live DOM and focus preserved')

  await scenario('same_member',1);assert.equal((await identity()).avatar,false)
  await stage(2);assert.equal((await identity()).avatar,false);assert.equal((await identity()).after,'reply-alice')
  await b.capture(join(out,'same-member-other-run.png'))
  await stage(3);assert.equal((await identity()).avatar,false)
  report.interactions.push('identity continuity uses Run ID, not member identity')

  await scenario('parallel',0);assert.equal(await b.evaluate('document.querySelectorAll(".conversation-run-presence").length'),0)
  await stage(1);assert.equal(await b.evaluate('__presence.getState().snapshot.agentRuns.some(r=>r.status==="queued")'),true)
  assert.equal(await b.evaluate('document.querySelectorAll(".conversation-run-presence").length'),2)
  assert.equal(await b.evaluate('document.querySelector("[data-presence-state=queued] .run-presence-preview").textContent'),'启动中…')
  const alwaysVisible = await b.evaluate("matchMedia('(max-width: 760px), (hover: none), (pointer: coarse)').matches")
  if (!alwaysVisible) {
    const gaps = await b.evaluate(`Array.from(document.querySelectorAll('.timeline-virtual-row'), node => getComputedStyle(node).paddingTop)`)
    assert.deepEqual(gaps, ['0px', '32px', '24px', '32px', '32px'], 'Independent parallel Runs use the same gap as separate authors')
  }
  await stage(2)
  assert.deepEqual(await b.evaluate('Array.from(document.querySelectorAll(".conversation-run-presence")).map(e=>[e.dataset.presenceRun,e.dataset.continuation])'),[['run-alice','false'],['run-audrey','true']])
  await b.capture(join(out,'parallel-live-tail.png'))
  await scenario('followup',2);assert.equal(await b.evaluate('document.querySelectorAll(".conversation-run-presence").length'),1);assert.equal((await identity()).after,'request-main')
  await scenario('silent',2);assert.equal(await b.evaluate('document.querySelectorAll(".conversation-run-presence").length'),0)
  report.interactions.push('unclaimed inputs occupy no space; created Runs show startup; parallel rows retain individual anchors; silent completion leaves no completion row')

  // Older actions stay reachable across the gap without displacing the next author.
  await scenario('interleaved',3);await rest()
  const actions=()=>b.evaluate(`Array.from(document.querySelectorAll('.public-agent-message .message-actions,.agent-message-output>.message-actions')).map(e=>({id:e.closest('[data-message-id]')?.dataset.messageId||e.parentElement.dataset.messageOutputId,opacity:getComputedStyle(e).opacity,pointer:getComputedStyle(e).pointerEvents,persistent:e.classList.contains('is-persistent')}))`)
  const proposal = await actions()
  assert.deepEqual(proposal.filter(e => e.opacity === '1').map(e => e.id),
    alwaysVisible ? ['history-alice', 'reply-alice', 'reply-review'] : ['reply-review'])
  await b.evaluate('__presence.setProposal(false)');await rest();assert.deepEqual(await actions(),proposal)
  await b.evaluate('__presence.setProposal(true)');await rest()
  if (!alwaysVisible) {
    assert.equal(await b.evaluate(`document.querySelector('[data-message-id="history-user"] .message-action-line').offsetHeight`), 0)
    // The live Run directly below reply-alice has a 4px continuation gap.
    assert.equal(await b.evaluate(`getComputedStyle(document.querySelector('[data-message-id="reply-alice"]').closest('.timeline-virtual-row').nextElementSibling).paddingTop`), '4px')
    for (const id of ['reply-alice', 'reply-review']) {
      assert.equal(await b.evaluate(`getComputedStyle(document.querySelector('[data-message-id="${id}"] .message-actions')).position`), 'static', id)
    }
    for (const [id, button] of [['history-user', '.message-copy-button'], ['history-alice', '.message-reply-button']]) {
      const message = `[data-message-id="${id}"]`
      const geometry = () => b.evaluate(`(() => {
        const message = document.querySelector('${message}')
        const actions = message.querySelector('.message-actions')
        const bubble = message.querySelector('.message-bubble, .final-copy').getBoundingClientRect()
        const next = message.closest('.timeline-virtual-row').nextElementSibling
        const target = message.querySelector('${button}').getBoundingClientRect()
        return { position: getComputedStyle(actions).position, gap: getComputedStyle(next).paddingTop,
          start: bubble.bottom - 6, x: target.left + target.width / 2, y: target.top + target.height / 2,
          end: target.bottom, next: next.firstElementChild.getBoundingClientRect().top }
      })()`)
      const before = await geometry()
      assert.equal(before.position, 'absolute', id)
      assert.equal(before.gap, '32px', id)
      for (let y = before.start; y < before.y; y += 2) {
        await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: before.x, y })
      }
      await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: before.x, y: before.y })
      await settle()
      const after = await geometry()
      assert.equal(after.next, before.next, id)
      assert.ok(after.end <= after.next + 1, id)
      assert.equal(await b.evaluate(`document.elementFromPoint(${after.x}, ${after.y})?.closest('${button}') === document.querySelector('${message} ${button}')`), true, id)
      await rest()
    }
  }
  const point=await b.evaluate(`(() => {const r=document.querySelector('[data-message-id=reply-alice] .message-bubble,[data-message-id=reply-alice] .final-copy').getBoundingClientRect();return {x:r.left+15,y:r.top+10}})()`)
  await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',...point});await settle();assert.equal((await actions()).find(e=>e.id==='reply-alice').opacity,'1')
  await rest();assert.equal((await actions()).find(e=>e.id==='reply-alice').opacity,alwaysVisible ? '1' : '0')
  await b.evaluate('document.querySelector("[data-message-id=reply-alice] .message-copy-button").focus()');await settle();assert.equal((await actions()).find(e=>e.id==='reply-alice').opacity,'1')
  await rest();report.interactions.push({copyReplyVisibility:'actions match the input device and remain accessible by keyboard',actions:proposal})

  await b.evaluate('__presence.showExportCase()'); await settle()
  assert.equal(await b.evaluate(`(() => {
    const message = document.querySelector('[data-message-id="export-code"]')
    return !!message.querySelector('.message-attachments') &&
      getComputedStyle(message.querySelector('.message-actions')).position !== 'absolute'
  })()`), true, 'Attachments keep the actions below their content')

  const verifyActionHover = async action => {
    const stop = action === 'stop'
    const button = `${row} .run-presence-${stop ? 'stop' : 'resume'}`
    const hover = async selector => {
      const point = await b.evaluate(`(() => {
        const r = document.querySelector('${selector}').getBoundingClientRect()
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
      })()`)
      await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point })
      await settle()
      assert.ok(await b.evaluate(`document.querySelector('${selector}').matches(':hover')`), selector)
    }
    const colors = () => b.evaluate(`(() => {
      const button = document.querySelector('${button}')
      const style = getComputedStyle(button)
      const line = getComputedStyle(button.closest('.run-presence-line'))
      const probe = document.createElement('span')
      document.body.append(probe)
      const color = token => { probe.style.color = 'var(' + token + ')'; return getComputedStyle(probe).color }
      probe.style.boxShadow = 'inset 0 0 0 1px var(--line-strong)'
      const result = {
        line: [line.backgroundColor, line.borderColor],
        button: [style.color, style.backgroundColor, style.boxShadow],
        rest: [color('--execution-running-surface'), color('--line')],
        open: [color('--neutral-hover'), color('--line-strong')],
        ink: color('--ink'), muted: color('--muted'), raised: color('--surface-raised'),
        danger: color('--danger'), dangerSoft: color('--danger-soft'), outline: getComputedStyle(probe).boxShadow
      }
      probe.remove()
      return result
    })()`)
    for (const theme of ['day', 'night', 'horizon', 'classic-red', 'ember']) {
      await b.evaluate(`__presence.setTheme('${theme}')`)
      await b.wait(`document.documentElement.dataset.themeId === '${theme}'`)
      await rest()
      const idle = await colors()
      const label = `${action}/${theme}`
      assert.deepEqual(idle.line, idle.rest, label)
      assert.deepEqual(idle.button, [stop ? idle.ink : idle.muted, 'rgba(0, 0, 0, 0)', 'none'], label)
      await hover(button)
      const over = await colors()
      assert.deepEqual(over.line, idle.line, `${label} leaves the execution bar at rest`)
      assert.deepEqual(over.button, stop
        ? [idle.danger, idle.dangerSoft, 'none']
        : [idle.ink, idle.raised, idle.outline], label)
      await b.capture(join(out, `${action}-hover-${theme}.png`))
      if (stop) {
        await hover(`${row} .run-presence-open`)
        assert.deepEqual((await colors()).line, idle.open, `Open area highlights the bar in ${theme}`)
      }
      await rest()
      assert.deepEqual(await colors(), idle, label)
    }
    await b.evaluate("__presence.setTheme('day')"); await rest()
  }

  // V2's lightweight Stop requires confirmation; cancel/Escape are harmless.
  await scenario('parallel',2);await rest()
  assert.equal(await b.evaluate(`getComputedStyle(document.querySelector('${row} .run-presence-stop')).opacity`),'1')
  await verifyActionHover('stop')
  const publishedBeforeStop=await b.evaluate('__presence.getState().snapshot.messages.map(m=>m.id)')
  await b.click(`${row} .run-presence-stop`);await settle()
  assert.equal(await b.evaluate('document.querySelector(".run-presence-stop-question").textContent'),'停止爱丽丝的执行？')
  assert.equal(await b.evaluate('document.activeElement.matches(".run-presence-stop-confirmation .quiet-button")'),true)
  assert.equal(await b.evaluate('getComputedStyle(document.body).pointerEvents'), 'auto')
  assert.deepEqual(await b.evaluate('__presence.getState().snapshot.agentRuns.map(r=>r.status)'),['running','running'])
  await b.capture(join(out,'stop-confirm.png'))
  await b.click('.run-presence-stop-confirmation .quiet-button');await settle()
  assert.equal(await b.evaluate('!!document.querySelector(".run-presence-stop-confirmation")'),false)
  assert.equal(await b.evaluate(`document.activeElement===document.querySelector('${row} .run-presence-stop')`),false)
  assert.deepEqual(await b.evaluate('__presence.getState().snapshot.agentRuns.map(r=>r.status)'),['running','running'])
  await b.evaluate(`document.querySelector('${row} .run-presence-stop').focus()`);await b.key('Enter');await settle();assert.equal(await b.evaluate('!!document.querySelector(".run-presence-stop-confirmation")'),true)
  await b.key('Escape');await settle()
  assert.equal(await b.evaluate('!!document.querySelector(".run-presence-stop-confirmation")'),false)
  assert.deepEqual(await b.evaluate('__presence.getState().snapshot.agentRuns.map(r=>r.status)'),['running','running'])
  await b.click(`${row} .run-presence-stop`);await b.click('.run-presence-stop-confirmation .danger-button');await settle()
  assert.deepEqual(await b.evaluate('__presence.getState().snapshot.agentRuns.map(r=>[r.id,r.status])'),[['run-alice','cancelled'],['run-audrey','running']])
  assert.deepEqual(await b.evaluate('__presence.getState().snapshot.messages.map(m=>m.id)'),publishedBeforeStop)
  assert.equal(await b.evaluate(`document.querySelector('${row}').dataset.presenceState`),'cancelled')
  await scenario('single',2)
  await b.evaluate(`document.querySelector('${row} .run-presence-stop').focus()`);await b.key('Enter');await settle()
  await b.evaluate('document.querySelector(".run-presence-stop-confirmation .danger-button").focus()');await b.key('Enter');await settle()
  assert.equal(await b.evaluate('__presence.getState().snapshot.agentRuns[0].status'),'cancelled')
  await stage(4)
  assert.deepEqual(await b.evaluate('__presence.getState().snapshot.messages.filter(m=>m.sourceAgentRunId==="run-alice").map(m=>m.id)'),['reply-alice'])
  await scenario('single',3);await b.click(`${row} .run-presence-stop`);await stage(4)
  assert.equal(await b.evaluate('!!document.querySelector(".run-presence-stop-confirmation")'),false)
  assert.equal(await b.evaluate('__presence.getState().snapshot.agentRuns[0].status'),'succeeded')
  report.interactions.push('Anchored text confirmation with a shared console Stop glyph and neutral resting color; cancel/Escape close without stopping or stealing focus; mouse/keyboard confirmation stops only its Run; published replies remain; natural completion dismisses stale confirmation')

  await scenario('parallel',2); await b.click(`${row} .run-presence-stop`); await settle()
  await b.key('Enter'); await settle()
  assert.equal(await b.evaluate('!!document.querySelector(".run-presence-stop-confirmation")'),false)
  assert.deepEqual(await b.evaluate('__presence.getState().snapshot.agentRuns.map(r=>r.status)'),['running','running'])
  await b.click(`${row} .run-presence-stop`); await settle(); await b.key('Tab')
  assert.equal(await b.evaluate('document.activeElement.matches(".run-presence-stop-confirmation .danger-button")'),true)
  await b.key('Tab'); await settle()
  assert.equal(await b.evaluate('!!document.querySelector(".run-presence-stop-confirmation")'),false)
  await b.click(`${row} .run-presence-stop`); await b.click('[contenteditable=true]'); await settle()
  assert.equal(await b.evaluate('!!document.querySelector(".run-presence-stop-confirmation")'),false)
  assert.equal(await b.evaluate('document.activeElement.isContentEditable'),true)
  await b.send('Input.insertText',{text:'确认期间保留的草稿'})
  const stopDraft=await b.evaluate('document.querySelector("[contenteditable=true]").textContent')
  await b.click(`${row} .run-presence-stop`); await b.click('.run-presence-stop-confirmation .danger-button'); await settle()
  assert.equal(await b.evaluate('document.querySelector("[contenteditable=true]").textContent'),stopDraft)
  report.interactions.push('Enter defaults to Cancel; Tab leaves the non-modal confirmation; clicking the composer closes it and continues typing; stopping preserves the draft')

  for (const theme of ['day','night']) {
    await scenario('parallel',2); await b.evaluate(`__presence.setTheme('${theme}')`)
    await b.click(`${row} .run-presence-stop`); await settle()
    const normal=await stopGeometry()
    assert.deepEqual(normal.text,['取消','停止']); assert.equal(normal.font,'13px'); assert.equal(normal.weight,'400')
    assert.equal(normal.rect[3],58); assert.equal(normal.buttons[0][2],normal.buttons[1][2]); assert.ok(normal.buttons[1][2]<50)
    assert.equal(normal.overflow,false); assert.equal(normal.inside,true)
    await b.capture(join(out,`stop-text-${theme}.png`))
    await b.evaluate('__presence.controls.holdStop=true'); await b.click('.run-presence-stop-confirmation .danger-button'); await settle()
    const busy=await stopGeometry()
    assert.deepEqual(busy.rect,normal.rect); assert.deepEqual(busy.buttons,normal.buttons)
    assert.equal(busy.spinner,true); assert.equal(busy.busy,'true')
    assert.equal(await b.evaluate('getComputedStyle(document.querySelector(".run-presence-stop-label")).visibility'),'hidden')
    assert.equal(await b.evaluate('getComputedStyle(document.querySelector(".run-presence-stop-confirmation .danger-button")).opacity'),'1')
    assert.equal(await b.evaluate('document.querySelector(".run-presence-stop-confirmation .danger-button").getAttribute("aria-label")'),'正在提交停止请求…')
    await b.capture(join(out,`stop-text-busy-${theme}.png`))
    await b.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
    assert.equal(await b.evaluate('getComputedStyle(document.querySelector(".run-presence-stop-busy svg")).animationName'),'none')
    await b.send('Emulation.setEmulatedMedia',{features:[]})
    await b.evaluate('document.documentElement.dataset.motionPreference="reduce"')
    assert.equal(await b.evaluate('getComputedStyle(document.querySelector(".run-presence-stop-busy svg")).animationName'),'none')
    await b.evaluate('document.documentElement.dataset.motionPreference="system";__presence.controls.stopError=true;__presence.controls.holdStop=false')
    await b.wait('!!document.querySelector(".run-presence-stop-error")')
    assert.equal(await b.evaluate('!!document.querySelector(".run-presence-stop-busy")'),false)
    await b.capture(join(out,`stop-text-error-${theme}.png`))
    await b.evaluate('__presence.controls.stopError=false'); await b.click('.run-presence-stop-confirmation .quiet-button')
    report.interactions.push({stopConfirmation:theme,normal,busy})
  }
  await b.evaluate('__presence.setLanguage("en");__presence.setMemberName("AlexandriaWithAnExtremelyLongUnbrokenDisplayNameForLayoutReview")')
  await b.click(`${row} .run-presence-stop`); await settle()
  const english=await stopGeometry()
  assert.match(english.question,/^Stop Alexandria.*run\?$/); assert.deepEqual(english.text,['Cancel','Stop'])
  assert.equal(english.overflow,false); assert.equal(english.inside,true)
  await b.capture(join(out,'stop-text-english-long.png')); await b.key('Escape'); await settle()
  await b.evaluate('__presence.setLanguage("zh-CN");__presence.setMemberName("爱丽丝");__presence.setTheme("day")')

  // A pending request may outlive the anchor's visibility. After a failed
  // request, the ordinary offscreen dismissal rule must become active again.
  await scenario('single',2); await b.click(`${row} .run-presence-stop`); await settle()
  await b.evaluate(`document.querySelector('${row} .run-presence-stop').style.cssText='position:fixed;left:1390px;top:20px'`); await settle()
  assert.equal(await b.evaluate('document.querySelector(".run-presence-stop-confirmation").dataset.side'),'bottom')
  assert.equal((await stopGeometry()).inside,true)
  await b.evaluate(`document.querySelector('${row} .run-presence-stop').style.top='-100px'`)
  await b.wait('!document.querySelector(".run-presence-stop-confirmation")')
  await scenario('single',2); await b.click(`${row} .run-presence-stop`)
  await b.evaluate('__presence.controls.holdStop=true'); await b.click('.run-presence-stop-confirmation .danger-button')
  await b.evaluate(`document.querySelector('${row} .run-presence-stop').style.cssText='position:fixed;left:1390px;top:-100px'`); await settle()
  assert.equal(await b.evaluate('!!document.querySelector(".run-presence-stop-confirmation")'),true)
  await b.evaluate('__presence.controls.stopError=true;__presence.controls.holdStop=false')
  await b.wait('!document.querySelector(".run-presence-stop-confirmation")')
  assert.equal(await b.evaluate('__presence.getState().snapshot.agentRuns[0].status'),'running')
  await b.evaluate('__presence.controls.stopError=false')
  report.interactions.push('confirmation flips at the window edge and closes when its anchor leaves view; pending requests remain protected and restore offscreen dismissal after failure')

  // The existing Run detail retains the same Stop behavior.
  await scenario('parallel',2);await b.click(`${row} .run-presence-open`);await settle()
  assert.equal(await b.evaluate('!!document.querySelector(".camp-detail-popover button[title=停止本次执行]")'),true)
  await b.click('.camp-detail-popover button[title="停止本次执行"]');await settle()
  assert.deepEqual(await b.evaluate('__presence.getState().snapshot.agentRuns.map(r=>[r.id,r.status])'),[['run-alice','cancelled'],['run-audrey','running']])
  assert.equal(await b.evaluate(`document.querySelector('${row}').dataset.presenceState`),'cancelled')
  await b.key('Escape');await settle();report.interactions.push('existing Run detail stops only the selected Run; a static stopped row remains')

  // Both manual and App-exit cancellations survive re-entry/reload, then yield to continuation.
  for (const cancelReasonCode of ['user_requested_agent_run_stop', 'app_shutdown_cancel_all']) {
    await scenario('single',2)
    await b.evaluate('__presence.controls.persistServer=true;__presence.controls.holdDispatch=true')
    if (cancelReasonCode === 'user_requested_agent_run_stop') {
      await b.click(`${row} .run-presence-stop`); await b.click('.run-presence-stop-confirmation .danger-button')
    } else {
      await b.evaluate(`__presence.stop('run-alice',${JSON.stringify(cancelReasonCode)})`)
    }
    await settle()
    const stoppedTime = await b.evaluate(`document.querySelector('${row} time').dateTime`)
    const stoppedMessages = await b.evaluate('__presence.getState().snapshot.messages.map(m=>m.id)')
    const stoppedThread = await b.evaluate('__presence.getState().snapshot.thread.id')
    const assertStopped = async () => {
      const status = cancelReasonCode === 'app_shutdown_cancel_all' ? '已停止 · 应用已退出' : '已停止'
      assert.equal(await b.evaluate(`document.querySelector('${row} .run-presence-preview').textContent`),status)
      assert.equal(await b.evaluate(`document.querySelector('${row} time').dateTime`),stoppedTime)
      assert.equal(await b.evaluate(`document.querySelector('${row} .run-presence-resume').textContent`),'继续')
      assert.equal(await b.evaluate(`document.querySelector('${row} .run-presence-resume').title`),'继续')
      assert.equal(await b.evaluate(`document.querySelector('${row} .run-presence-resume path').getAttribute('d')`),'m8 5 11 7-11 7Z')
      assert.equal(await b.evaluate(`!!document.querySelector('${row} .run-presence-spinner, ${row} .run-presence-stop, [data-interrupted-run-id="run-alice"]')`),false)
      assert.deepEqual(await b.evaluate('__presence.getState().snapshot.messages.map(m=>m.id)'),stoppedMessages)
    }
    await assertStopped()
    if (cancelReasonCode === 'user_requested_agent_run_stop') await verifyActionHover('continue')
    const screenshotPrefix = cancelReasonCode === 'app_shutdown_cancel_all' ? 'app-exit' : 'stopped'
    await b.capture(join(out,`${screenshotPrefix}-retained-day.png`))
    await b.evaluate('__presence.setTheme("night")'); await settle()
    await b.capture(join(out,`${screenshotPrefix}-retained-night.png`))
    await b.evaluate('__presence.setTheme("day")')
    await b.click('[data-thread-id="demo-thread-0"] button'); await settle()
    await b.evaluate('__presence.controls.holdEntrySnapshot=true')
    await b.click(`[data-thread-id="${stoppedThread}"] button`)
    await b.wait('!!document.querySelector("[data-message-id=request-main]")')
    assert.equal(await b.evaluate(`!!document.querySelector('${row}, [data-interrupted-run-id="run-alice"]')`), false)
    assert.equal(await mainReceiptLabel(), null)
    await b.evaluate('__presence.controls.holdEntrySnapshot=false;__presence.setStage(2)')
    await b.wait(`!!document.querySelector('${row}')`)
    await assertStopped()
    assert.equal(await mainReceiptLabel(), null)
    await b.evaluate('window.__presenceReloadPending = true'); await b.send('Page.reload')
    await b.wait('!window.__presenceReloadPending && !!window.__presence && !!document.querySelector(".composer-box")')
    await assertStopped()
    await b.evaluate('__presence.controls.continuationMode="response-lost";__presence.controls.holdContinuationProjection=true')
    await b.click('.run-presence-resume')
    await b.wait('document.querySelector(".run-presence-resume")?.getAttribute("aria-busy") !== "true"')
    await assertStopped()
    assert.equal(await b.evaluate('document.querySelector(".run-presence-resume").getAttribute("aria-label")'),'继续')
    assert.match(await b.evaluate('document.querySelector(".prototype-toast").textContent'),/连接暂时不可用/)
    await b.evaluate('__presence.controls.holdContinue=true;document.querySelector(".run-presence-resume").focus()')
    await b.key('Enter')
    assert.equal(await b.evaluate('document.querySelector(".run-presence-resume").disabled'),true)
    assert.equal(await b.evaluate('document.querySelector(".run-presence-resume").getAttribute("aria-busy")'),'true')
    assert.equal(await b.evaluate('document.querySelector(".run-presence-resume").textContent'),'继续')
    await b.evaluate('__presence.controls.holdContinue=false')
    await b.wait('!document.querySelector(".run-presence-resume")')
    assert.equal(await b.evaluate('__presence.getState().snapshot.agentRuns[0].status'),'cancelled')
    assert.equal(await b.evaluate('__presence.getState().snapshot.agentRuns[0].hasAcceptedContinuation'),false)
    assert.equal(await b.evaluate('!!document.querySelector("[data-interrupted-run-id=run-alice]")'),cancelReasonCode === 'user_requested_agent_run_stop')
    assert.equal(await b.evaluate('document.querySelectorAll(".conversation-run-presence").length'),0)
    const stoppedAttempts = await b.evaluate('__presence.controls.continueAttempts.slice(-2)')
    assert.equal(stoppedAttempts[0].commandId,stoppedAttempts[1].commandId)
    await b.evaluate('__presence.controls.holdContinuationProjection=false;__presence.controls.continuationMode="normal";__presence.setStage(2)')
    assert.equal(await b.evaluate('__presence.getState().snapshot.agentRuns[0].hasAcceptedContinuation'),true)
    await b.evaluate('window.__presenceReloadPending = true'); await b.send('Page.reload')
    await b.wait('!window.__presenceReloadPending && !!window.__presence && !!document.querySelector(".composer-box")')
    assert.equal(await b.evaluate('document.querySelectorAll(".conversation-run-presence").length'),0)
    assert.equal(await b.evaluate('__presence.getState().snapshot.messageDeliveries.filter(d=>d.id.startsWith("retry-delivery-")).length'),1)
    await b.evaluate('__presence.controls.holdDispatch=false')
    await b.wait('document.querySelector(".conversation-run-presence")?.dataset.presenceState === "running"')
    const resumedRun = await b.evaluate('document.querySelector(".conversation-run-presence").dataset.presenceRun')
    assert.notEqual(resumedRun,'run-alice')
    await b.wait(`__presence.getState().snapshot.agentRuns.find(r=>r.id==='${resumedRun}').status==='succeeded'`)
    assert.equal(await b.evaluate('document.querySelectorAll(".conversation-run-presence").length'),0)
    report.interactions.push(`${cancelReasonCode} retains its stopped label, elapsed time and Continue action through navigation and reload. Only a manual stop leaves an interruption marker. A pending submission disables Continue, and an accepted continuation produces one successor.`)
  }

  await scenario('failed',2)
  assert.equal(await mainReceiptLabel(),null)
  assert.equal(await b.evaluate('document.querySelector(".run-presence-line").querySelectorAll("button").length'),2)
  assert.equal(await b.evaluate('document.querySelector(".run-presence-resume").getAttribute("aria-label")'),'重试')
  assert.equal(await b.evaluate('document.querySelector(".run-presence-resume path").getAttribute("d")'),'M16.5 4.5v5h-5M16.5 9.5a6.5 6.5 0 1 0-1.8 5')
  assert.equal(await b.evaluate('document.querySelector(".run-presence-resume").textContent'),'重试')
  await verifyActionHover('retry')
  assert.equal(await b.evaluate('Array.from(document.querySelectorAll("button")).some(e=>e.textContent.includes("重新发送"))'),false)
  await b.capture(join(out,'failed.png'));await b.click('.run-presence-open');await settle()
  assert.match(await b.evaluate('document.querySelector(".camp-detail-popover").innerText'),/连接中断/)
  await b.key('Escape');await settle()
  await b.click('[contenteditable=true]');await b.send('Input.insertText',{text:'保留未发送的补充说明'})
  const beforeRetry=await b.evaluate('({messages:__presence.getState().snapshot.messages.map(m=>m.id),source:__presence.getState().snapshot.agentRuns[0],draft:document.querySelector("[contenteditable=true]").textContent})')
  await b.evaluate('__presence.controls.holdContinue=true')
  await b.click('.run-presence-resume')
  assert.equal(await b.evaluate('document.querySelector(".run-presence-resume").disabled'),true)
  assert.equal(await b.evaluate('document.querySelector(".run-presence-resume").getAttribute("aria-busy")'),'true')
  assert.equal(await b.evaluate('document.querySelector(".run-presence-resume").getAttribute("aria-label")'),'重试')
  await b.evaluate('document.querySelector(".run-presence-resume").click()')
  assert.deepEqual(await b.evaluate('__presence.getState().snapshot.messages.map(m=>m.id)'),beforeRetry.messages)
  assert.equal(await b.evaluate('document.querySelectorAll(".conversation-run-presence").length'),1)
  assert.equal(await b.evaluate('document.querySelector(".conversation-run-presence").dataset.presenceState'),'failed')
  await b.capture(join(out,'retry-pending.png'))
  await b.evaluate('__presence.controls.holdContinue=false')
  await b.wait('__presence.getState().snapshot.prototypeRetries["run-alice"]?.status==="started"')
  const retryRunId=await b.evaluate('__presence.getState().snapshot.prototypeRetries["run-alice"].runId')
  const retryRuns=await b.evaluate('__presence.getState().snapshot.agentRuns')
  assert.equal(retryRuns.length,2);assert.equal(retryRuns[0].status,'failed')
  assert.deepEqual(retryRuns[1].inputMessageIds,beforeRetry.source.inputMessageIds)
  assert.equal(retryRuns[1].inputSummary,beforeRetry.source.inputSummary)
  assert.equal(retryRuns[1].agentId,beforeRetry.source.agentId)
  assert.equal(await b.evaluate('document.querySelectorAll(".conversation-run-presence").length'),1)
  assert.equal(await b.evaluate('document.querySelector(".conversation-run-presence").dataset.presenceRun'),retryRunId)
  assert.equal(await mainReceiptLabel(),null)
  await b.click('.conversation-run-presence .run-presence-open'); await settle()
  assert.equal(await b.evaluate('document.querySelector(".execution-drawer [data-agent-run-id][aria-current=step]")?.dataset.agentRunId'),retryRunId)
  await b.key('Escape'); await settle()
  assert.deepEqual(await b.evaluate('__presence.getState().snapshot.messages.map(m=>m.id)'),beforeRetry.messages)
  assert.equal(await b.evaluate('document.querySelector("[contenteditable=true]").textContent'),beforeRetry.draft)
  await b.capture(join(out,'retry-running.png'))
  await b.wait(`__presence.getState().snapshot.agentRuns.find(r=>r.id==='${retryRunId}').status==='succeeded'`)
  assert.equal(await b.evaluate('document.querySelectorAll(".conversation-run-presence").length'),0)
  assert.equal(await b.evaluate('__presence.getState().snapshot.agentRuns[0].status'),'failed')
  assert.equal(await mainReceiptLabel(),null)
  assert.deepEqual(await b.evaluate('__presence.getState().snapshot.messages.slice(0,-1).map(m=>m.id)'),beforeRetry.messages)
  assert.equal(await b.evaluate('__presence.getState().snapshot.messages.at(-1).sourceAgentRunId'),retryRunId)
  report.interactions.push('inline Retry: disabled while pending; no queued placeholder or duplicate user message; original inputs and draft retained; one fresh Run; failure history retained; success appends a reply and removes live row')

  // Hold the scheduler between accepted Delivery and successor Run. Re-entry
  // creates a fresh production component; reload also loses all module state.
  await scenario('failed',2)
  await b.evaluate('__presence.controls.holdDispatch=true;__presence.controls.persistServer=true')
  await b.click('.run-presence-resume'); await b.wait('!document.querySelector(".run-presence-resume")')
  const waiting = () => b.evaluate(`({runs:__presence.getState().snapshot.agentRuns.map(r=>({id:r.id,status:r.status,accepted:r.hasAcceptedContinuation})),deliveries:__presence.getState().snapshot.messageDeliveries.filter(d=>d.id.startsWith("retry-delivery-")).map(d=>({id:d.id,status:d.status,target:d.targetAgentRunId}))})`)
  const accepted = await waiting()
  assert.deepEqual(accepted.runs,[{id:'run-alice',status:'failed',accepted:true}])
  assert.equal(accepted.deliveries.length,1);assert.equal(accepted.deliveries[0].status,'waiting');assert.equal(accepted.deliveries[0].target,null)
  for (const theme of ['day','night','horizon','classic-red','ember']) {
    await b.evaluate(`__presence.setTheme('${theme}')`); await settle()
    assert.equal(await mainReceiptLabel(),null)
    assert.equal(await b.evaluate('document.documentElement.scrollWidth>innerWidth'),false)
    await b.capture(join(out,`retry-receipt-waiting-${theme}.png`))
  }
  await b.evaluate('__presence.setTheme("day")')
  const homeThread = await b.evaluate('__presence.getState().snapshot.thread.id')
  await b.click('[data-thread-id="demo-thread-0"] button'); await settle()
  assert.equal(await b.evaluate('document.querySelectorAll("[data-message-id]").length'),0)
  await b.evaluate('__presence.controls.holdEntrySnapshot=true')
  await b.click(`[data-thread-id="${homeThread}"] button`); await settle()
  assert.equal(await b.evaluate('document.querySelectorAll(".conversation-run-presence").length'),0)
  await b.evaluate('__presence.controls.holdEntrySnapshot=false;__presence.setStage(2)'); await settle()
  assert.equal(await b.evaluate('document.querySelectorAll(".conversation-run-presence").length'),0)
  assert.deepEqual(await waiting(),accepted)
  await b.evaluate('window.__presenceReloadPending = true')
  await b.send('Page.reload')
  await b.wait('!window.__presenceReloadPending && !!window.__presence && !!document.querySelector(".composer-box")')
  assert.equal(await b.evaluate('document.querySelectorAll(".conversation-run-presence").length'),0)
  assert.deepEqual(await waiting(),accepted)
  assert.equal(await mainReceiptLabel(),null)
  await b.capture(join(out,'accepted-retry-after-reload.png'))
  await b.evaluate('__presence.controls.holdDispatch=false')
  await b.wait('document.querySelector(".conversation-run-presence")?.dataset.presenceState === "running"')
  const successor = await b.evaluate('document.querySelector(".conversation-run-presence").dataset.presenceRun')
  assert.notEqual(successor,'run-alice')
  assert.equal(await mainReceiptLabel(),null)
  await b.evaluate(`__presence.failRun(${JSON.stringify(successor)});__presence.controls.holdDispatch=true`); await settle()
  assert.equal(await mainReceiptLabel(),null)
  assert.equal(await b.evaluate('document.querySelector(".conversation-run-presence").dataset.presenceRun'),successor)
  await b.click('.run-presence-resume'); await settle()
  assert.equal(await b.evaluate('__presence.controls.continueAttempts.at(-1).command.agentRunId'),successor)
  assert.equal(await b.evaluate('document.querySelectorAll(".conversation-run-presence").length'),0)
  assert.equal((await waiting()).deliveries.length,2)
  assert.equal(await mainReceiptLabel(),null)
  report.interactions.push('User receipts stay quiet while an accepted continuation is waiting for claim on an idle lane, including after reload and across all five themes')
  report.interactions.push('accepted Retry remains hidden while dispatch is held, through stale cached entry preview, sidebar navigation/remount and full reload; exactly one waiting Delivery; a failed successor retries only that new Run')

  // Two deliberate history clicks have separate receipts and share one ordinary wait.
  await scenario('failed',2); await b.evaluate('__presence.controls.holdDispatch=true')
  await b.evaluate('__presence.setRunCanContinue(false)')
  await b.wait('!!document.querySelector(".run-presence-open") && !document.querySelector(".run-presence-resume")')
  await b.click('.run-presence-open'); await settle()
  assert.equal(await b.evaluate('!!document.querySelector(".camp-detail-popover .execution-continue")'), false)
  await b.evaluate('__presence.setRunCanContinue(true)')
  await b.wait('!!document.querySelector(".run-presence-resume") && !!document.querySelector(".camp-detail-popover .execution-continue")')
  const historyAttempts = await b.evaluate('__presence.controls.continueAttempts.length')
  for (let i=0;i<2;i++) { await b.click('.camp-detail-popover button[title="重试"]'); await settle() }
  const authorized = await b.evaluate(`__presence.controls.continueAttempts.slice(${historyAttempts})`)
  assert.equal(authorized.length,2);assert.notEqual(authorized[0].commandId,authorized[1].commandId)
  assert.equal((await waiting()).deliveries.length,1)
  await b.key('Escape'); await settle()
  await b.click('[data-thread-id="demo-thread-0"] button'); await settle()
  await b.click(`[data-thread-id="${homeThread}"] button`); await settle()
  assert.equal(await b.evaluate('document.querySelectorAll(".conversation-run-presence").length'),0)
  report.interactions.push('history RunCard accepts two explicit retries while the input is waiting, reuses its delivery, and keeps the handled failure out of the conversation')

  // Retrying from either view shares the same accepted continuation and stop semantics.
  await scenario('failed',2);await b.click('.run-presence-open');await settle()
  await b.click('.camp-detail-popover button[title="重试"]');await b.key('Escape');await settle()
  await b.wait('__presence.getState().snapshot.prototypeRetries["run-alice"]?.status==="started"')
  const stoppedRetryId=await b.evaluate('__presence.getState().snapshot.prototypeRetries["run-alice"].runId')
  await b.click('.run-presence-stop');await b.click('.run-presence-stop-confirmation .danger-button');await settle()
  await pause(3300)
  assert.equal(await b.evaluate(`__presence.getState().snapshot.agentRuns.find(r=>r.id==='${stoppedRetryId}').status`),'cancelled')
  assert.equal(await b.evaluate(`__presence.getState().snapshot.messages.some(m=>m.sourceAgentRunId==='${stoppedRetryId}')`),false)
  await scenario('failed',2);await b.evaluate('__presence.controls.holdContinue=true;document.querySelector(".run-presence-resume").focus()');await b.key('Enter')
  assert.equal(await b.evaluate('document.querySelector(".run-presence-resume").disabled'),true)
  await b.evaluate('__presence.controls.holdContinue=false');await b.wait('!document.querySelector(".run-presence-resume")');await scenario('silent',2);await pause(1300)
  assert.equal(await b.evaluate('__presence.getState().snapshot.agentRuns.some(r=>r.id.startsWith("retry-run-"))'),false)
  report.interactions.push('Run detail continuation shares retry state; confirmed stop prevents retry output; keyboard retry works; changing scenario cancels pending simulation')

  await scenario('failed',2);await b.evaluate('__presence.controls.continuationMode="reject"')
  const rejectionCount=await b.evaluate('__presence.controls.continueAttempts.length')
  await b.click('.run-presence-resume');await settle()
  assert.equal(await b.evaluate('document.querySelector(".run-presence-resume").disabled'),false)
  assert.match(await b.evaluate('document.querySelector(".prototype-toast").textContent'),/无法继续/)
  await b.evaluate('__presence.controls.continuationMode="response-lost";__presence.controls.holdContinuationProjection=true;__presence.controls.holdDispatch=true')
  await b.click('.run-presence-resume');await b.wait('document.querySelector(".run-presence-resume")?.getAttribute("aria-label") === "重试" && !document.querySelector(".run-presence-resume").disabled')
  await b.click('.run-presence-resume');await b.wait('!document.querySelector(".run-presence-resume")')
  const recovered=await b.evaluate('__presence.controls.continueAttempts.slice(-2)')
  assert.equal(recovered[0].commandId,recovered[1].commandId)
  assert.equal(recovered[0].command.agentRunId,'run-alice')
  assert.equal(await b.evaluate('__presence.controls.continueAttempts.length'),rejectionCount+3)
  await b.evaluate('__presence.controls.continuationMode="normal"')
  await scenario('single',2);await b.evaluate('__presence.controls.holdStop=true')
  const stopCount=await b.evaluate('__presence.controls.stopAttempts.length')
  await b.click('.run-presence-stop');await b.click('.run-presence-stop-confirmation .danger-button')
  assert.equal(await b.evaluate('document.querySelector(".run-presence-stop-confirmation .danger-button").disabled'),true)
  await b.evaluate('document.querySelector(".run-presence-stop-confirmation .danger-button").click()')
  await b.key('Escape');assert.equal(await b.evaluate('!!document.querySelector(".run-presence-stop-confirmation")'),true)
  assert.equal(await b.evaluate('__presence.controls.stopAttempts.length'),stopCount+1)
  assert.equal(await b.evaluate('document.querySelectorAll(\"[data-presence-run=run-alice] .run-presence-spinner\").length'),0,'stop submission pauses the activity spinner')
  assert.deepEqual(await b.evaluate('__presence.controls.stopAttempts.at(-1)'),await b.evaluate('({id:"run-alice",version:__presence.getState().snapshot.agentRuns[0].version})'))
  await b.evaluate('__presence.controls.stopError=true;__presence.controls.holdStop=false')
  await b.wait('!document.querySelector(".run-presence-stop-confirmation .danger-button").disabled')
  assert.match(await b.evaluate('document.querySelector(".run-presence-stop-error[role=alert]").textContent'),/停止请求未成功/)
  assert.equal(await b.evaluate('!!document.querySelector(".run-presence-stop-busy")'),false)
  assert.equal(await b.evaluate('__presence.getState().snapshot.agentRuns[0].status'),'running')
  await b.evaluate('__presence.controls.stopError=false');await b.click('.run-presence-stop-confirmation .danger-button');await settle()
  assert.equal(await b.evaluate('__presence.getState().snapshot.agentRuns[0].status'),'cancelled')
  report.interactions.push('rejection retains Retry; lost receipt reconciles the same commandId; stop passes exact Run/version, blocks repeated submissions and recovers from failure')

  await scenario('stream',0);await b.click('[contenteditable=true]')
  await b.send('Input.insertText',{text:'@奥黛丽 看看运行中的占位。'});await pause(600)
  const draft=await b.evaluate('document.querySelector("[contenteditable=true]").textContent')
  await b.click('.prototype-compare');await settle();assert.equal(await b.evaluate('document.querySelector("[contenteditable=true]").textContent'),draft)
  await b.click('.prototype-compare');await b.click('[aria-label="切换夜间主题"]');await settle()
  assert.equal(await b.evaluate('document.querySelector("[contenteditable=true]").textContent'),draft)
  await b.click('[aria-label="收起导航侧栏"]');await settle();assert.equal(await b.evaluate('document.querySelector("[contenteditable=true]").textContent'),draft)
  await b.click('[aria-label="展开导航侧栏"]');await b.click('[contenteditable=true]');await b.key('Enter')
  await b.wait('document.querySelector("[contenteditable=true]").textContent.trim()===""')
  await b.wait('__presence.getState().snapshot.messages.some(m=>m.id.startsWith("local-")&&m.authorType==="agent")')
  assert.equal((await b.evaluate('__presence.verify()')).anchoredOrder,true)
  report.interactions.push('streaming, themes, comparison and navigation preserve draft; only successful own messages advance each live row')

  for(const theme of ['day','night']) {
    await b.evaluate(`__presence.setTheme('${theme}')`)
    for(const [width,height] of [[1040,700],[1440,920],[2560,1440]]) {
      await b.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false})
      await scenario('stream',1)
      const layout=await b.evaluate(`(() => {const rail=document.querySelector('.unified-sidebar').getBoundingClientRect(),head=document.querySelector('.camp-topbar').getBoundingClientRect(),bar=document.querySelector('.prototype-control-bar').getBoundingClientRect(),composer=document.querySelector('.composer-box').getBoundingClientRect(),line=document.querySelector('.run-presence-open');return {rail:rail.width,header:head.height,overflow:document.documentElement.scrollWidth>innerWidth,composerVisible:composer.bottom<=bar.top,lineHeight:line.closest('.run-presence-line').getBoundingClientRect().height,controls:line.querySelectorAll('button').length,viewport:[innerWidth,innerHeight]}})()`)
      assert.equal(layout.rail,270);assert.equal(layout.header,38);assert.equal(layout.overflow,false);assert.equal(layout.composerVisible,true);assert.equal(layout.lineHeight,44)
      report.viewports.push({theme,...layout});await b.capture(join(out,`${theme}-${width}x${height}.png`))
      await b.evaluate('__presence.setMemberName("负责会话与视觉验收的爱丽丝")')
      await b.click('.run-presence-stop'); await settle()
      const confirmation=await stopGeometry()
      assert.equal(confirmation.overflow,false); assert.equal(confirmation.inside,true)
      assert.equal(confirmation.question,'停止负责会话与视觉验收的爱丽丝的执行？')
      await b.capture(join(out,`stop-text-long-${theme}-${width}.png`))
      await b.key('Escape'); await b.evaluate('__presence.setMemberName("爱丽丝")')
    }
  }
  const checkInlineActions = async () => {
    const visible = await b.evaluate(`['history-user', 'history-alice'].every(id => {
      const actions = document.querySelector('[data-message-id="' + id + '"] .message-actions')
      if (!actions) return false
      const style = getComputedStyle(actions)
      return style.position !== 'absolute' && style.opacity === '1' && style.pointerEvents === 'auto'
    })`)
    assert.equal(visible, true, 'Compact and touch layouts keep both sets of actions visible and in flow')
  }
  for (const [width,height] of [[520,350],[720,460]]) {
    await b.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:2,mobile:false,screenWidth:width*2,screenHeight:height*2})
    await scenario('stream',1)
    await b.evaluate(`__presence.setRunModel({adapterKind:'claude-code-cli',modelId:'long-provider-model-'.repeat(8),reasoningEffort:'max'})`); await settle()
    const zoom=await b.evaluate(`(() => {const timeline=document.querySelector('.camp-timeline'),row=document.querySelector('.run-presence-line'),stop=row.querySelector('.run-presence-stop'),r=row.getBoundingClientRect(),s=stop.getBoundingClientRect();return {overflow:document.documentElement.scrollWidth>innerWidth,timelineOverflow:timeline.scrollWidth>timeline.clientWidth+1,lineHeight:r.height,inside:s.left>=r.left&&s.right<=r.right+1,stopWidth:s.width}})()`)
    assert.equal(zoom.overflow,false);assert.equal(zoom.timelineOverflow,false);assert.equal(zoom.lineHeight,42);assert.equal(zoom.inside,true);assert.equal(zoom.stopWidth,28)
    await checkInlineActions()
    await b.capture(join(out,`zoom-200-${width*2}x${height*2}.png`))
    report.interactions.push({zoom200Equivalent:[width,height],...zoom})
    await b.click('.run-presence-stop'); await settle()
    const confirmation=await stopGeometry()
    assert.equal(confirmation.overflow,false); assert.equal(confirmation.inside,true)
    await b.capture(join(out,`stop-text-zoom-${width*2}.png`)); await b.key('Escape')
  }
  await b.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1})
  await settle()
  assert.equal(await b.evaluate('matchMedia("(pointer:coarse)").matches'),true)
  await checkInlineActions()
  assert.equal(await b.evaluate('document.querySelector(".run-presence-line").getBoundingClientRect().height'),48)
  assert.equal(await b.evaluate('document.querySelector(".run-presence-stop").getBoundingClientRect().width'),44)
  await b.click('.run-presence-stop'); await settle()
  assert.equal((await stopGeometry()).buttons.every(rect=>rect[3]===44),true)
  await b.key('Escape'); await settle()
  const touchPoint = await b.evaluate('(() => {const r=document.querySelector(".run-presence-open").getBoundingClientRect();return {x:r.x+60,y:r.y+r.height/2}})()')
  await b.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touchPoint]})
  await b.wait('!!document.querySelector(".run-presence-menu")')
  await b.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); await settle()
  assert.equal(await b.evaluate('!!document.querySelector(".run-presence-menu")'),true)
  assert.equal(await b.evaluate('!!document.querySelector("#appearance-motion")'),false)
  await b.key('Escape'); await settle()
  await b.send('Emulation.setTouchEmulationEnabled',{enabled:false})
  report.interactions.push('coarse pointers retain a single line and 44px Stop target; long press opens the menu without selecting on release')
  await b.send('Emulation.setDeviceMetricsOverride',{width:1440,height:920,deviceScaleFactor:1,mobile:false})
  await scenario('stream',0);await b.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await settle()
  assert.equal(await b.evaluate('document.querySelectorAll(".run-presence-preview .running-text-highlight").length'),0)
  const reducedBefore=await b.evaluate('document.querySelector(".run-presence-preview").textContent');await pause(300)
  assert.notEqual(await b.evaluate('document.querySelector(".run-presence-preview").textContent'),reducedBefore)
  assert.equal(await b.evaluate('getComputedStyle(document.querySelector(".run-presence-spinner svg")).animationName'),'camp-marker-spin')
  report.interactions.push('the compact spinner and streamed text keep updating independently of reduced motion')
  await b.send('Emulation.setEmulatedMedia',{features:[{name:'forced-colors',value:'active'}]});await settle()
  assert.equal(await b.evaluate('matchMedia("(prefers-reduced-motion: reduce)").matches'),false)
  assert.equal(await b.evaluate('document.querySelectorAll(".run-presence-preview .running-text-highlight").length'),0)
  assert.equal(await b.evaluate('getComputedStyle(document.querySelector(".run-presence-spinner svg")).animationName'),'none')
  await b.evaluate('document.documentElement.dataset.motionPreference="reduce"'); await settle()
  assert.equal(await b.evaluate('getComputedStyle(document.querySelector(".run-presence-spinner svg")).animationName'),'none')
  await b.evaluate('document.documentElement.dataset.motionPreference="system"')
  await b.send('Emulation.setEmulatedMedia',{features:[]});await settle()
  report.interactions.push('forced colors retain a static, legible activity glyph with either motion preference')
  await b.capture(join(out,'night-stream.png'))
  await b.click('[aria-label="设计说明与源码依据"]');await settle();await b.capture(join(out,'notes.png'));await b.key('Escape')

  // Real Thread open projections omit Evidence. Re-entry must restore the tail
  // from the same bounded block API as the drawer, before any new live event.
  const windowedUrl=pathToFileURL(join(root,'rovai-teammate-presence.html'));windowedUrl.search='windowed=1&scenario=stream&stage=1'
  await b.send('Page.navigate',{url:windowedUrl.href})
  await b.wait('!!window.__presence && document.querySelector(".run-presence-open")?.dataset.previewKind === "command"')
  assert.match(await b.evaluate('document.querySelector(".run-presence-preview").textContent'),/rg -n/)
  const reads=await b.evaluate('__presence.controls.executionReads')
  assert.ok(reads.some(r=>r.method==='agentRunExecution.page'&&r.limit===1&&r.projection==='blocks'))
  assert.equal(reads.some(r=>r.method==='agentRunEvidence.getContent'),false)
  await b.evaluate('__presence.controls.liveEvidence=true')
  await stage(3)
  await b.wait('document.querySelector(".run-presence-open")?.dataset.previewKind === "narration"')
  const restoredBody=await b.evaluate('document.querySelector(".run-presence-preview").textContent')
  await b.wait(`document.querySelector('.run-presence-preview').textContent.length > ${restoredBody.length}`)
  assert.equal(await b.evaluate('document.querySelector(".run-presence-preview").scrollLeft'),0)
  assert.equal(await b.evaluate('__presence.controls.executionReads.some(r=>r.method==="agentRunEvidence.getContent")'),false)
  await b.capture(join(out,'reentered-stream.png'))
  report.interactions.push('lightweight Thread re-entry restores the latest command through a one-block page, then follows streaming block changes without reading full blobs')

  const initialPages='__presence.controls.executionReads.filter(r=>r.method==="agentRunExecution.page"&&r.beforeSequence===null).length'
  const changeReads='__presence.controls.executionReads.filter(r=>r.method==="agentRunExecution.changes").length'
  windowedUrl.search='windowed=1&scenario=stream&stage=1&executionRead=fail'
  await b.send('Page.navigate',{url:windowedUrl.href})
  await b.wait(`!!window.__presence && ${initialPages} === 1 && document.querySelector('.run-presence-open')?.dataset.previewKind === 'status'`)
  await pause(500)
  assert.equal(await b.evaluate(initialPages),1,'a failed initial read does not poll itself')
  assert.equal(await b.evaluate('document.querySelectorAll(".run-presence-resume").length'),0,'read errors are not Run failures')
  await b.evaluate('__presence.resync()') // No new live evidence or Run scalar change.
  await b.wait('document.querySelector(".run-presence-open")?.dataset.previewKind === "command"')
  assert.equal(await b.evaluate(initialPages),2)
  assert.match(await b.evaluate('document.querySelector(".run-presence-preview").textContent'),/rg -n/)
  report.interactions.push('initial tail page failure recovers in place on connection resync with unchanged Run data; no polling or task-failure UI')

  for (const liveEvidence of [false,true]) {
    windowedUrl.search='windowed=1&scenario=stream&stage=1&executionRead=hold'
    await b.send('Page.navigate',{url:windowedUrl.href})
    await b.wait(`!!window.__presence && ${initialPages} === 1`)
    await b.evaluate(`__presence.controls.holdExecutionChanges=true; __presence.controls.liveEvidence=${liveEvidence}; __presence.setStage(3); __presence.getState().streamPaused=true`)
    await pause(500) // The update reaches refresh while the captured command page is still pending.
    if(liveEvidence) await b.wait('document.querySelector(".run-presence-open")?.dataset.previewKind === "narration"')
    const liveBody=await b.evaluate('document.querySelector(".run-presence-preview").textContent')
    await b.evaluate('__presence.controls.holdExecutionPage=false')
    await b.wait(`${changeReads} === 1`)
    await settle()
    if(liveEvidence) assert.equal(await b.evaluate('document.querySelector(".run-presence-preview").textContent'),liveBody,'late initial page must not regress newer live narration')
    else assert.equal(await b.evaluate('document.querySelector(".run-presence-open").dataset.previewKind'),'command')
    await b.evaluate('__presence.controls.holdExecutionChanges=false')
    await b.wait('document.querySelector(".run-presence-open")?.dataset.previewKind === "narration"')
    assert.equal(await b.evaluate(initialPages),1)
    assert.equal(await b.evaluate(changeReads),1,'one trailing refresh catches up without another notification')
  }
  report.interactions.push('slow initial page retains its invalidation and catches up once; newer live narration stays visible while both page and trailing changes are delayed')
  // Exercise the actual card through startup, evidence, Stop submission and its
  // terminal snapshot, including Web's evidence-only invalidation path.
  for (const windowed of [false, true]) {
    const url = pathToFileURL(join(root,'rovai-teammate-presence.html'))
    url.search = `scenario=stream&stage=1&startup=queued${windowed ? '&windowed=1' : ''}`
    await b.send('Page.navigate',{url:url.href})
    await b.wait('!!window.__presence && !!document.querySelector(".run-presence-open")')
    await b.click('.run-presence-open'); await settle()
    const card = '.camp-detail-popover [data-agent-run-id="run-alice"]'
    const cardState = () => b.evaluate(`(() => {
      const card=document.querySelector('${card}'),text=card.querySelector('.execution-run-status'),style=getComputedStyle(text)
      return { text:text.textContent,height:card.getBoundingClientRect().height,
        font:[style.fontFamily,style.fontSize,style.fontWeight],
        stop:!!card.querySelector('.execution-run-operations button.is-danger'),
        timeline:!!card.querySelector(':scope > .execution-process-node svg') }
    })()`)
    const queued = await cardState()
    assert.equal(queued.text,'启动中…'); assert.equal(queued.stop,true); assert.equal(queued.timeline,true)
    await b.evaluate('__presence.showStartupStatus("runtime_initializing",false,"running")'); await settle()
    assert.deepEqual(await cardState(),queued,'Run creation and Runtime initialization use one card presentation')
    await b.capture(join(out,`card-starting-${windowed ? 'web' : 'desktop'}.png`))
    await b.evaluate('__presence.setStage(1); __presence.showStartupStatus("runtime_initializing",true); __presence.resync()')
    await b.wait(`!!document.querySelector('${card} .tool-activity-group') && !document.querySelector('${card} .execution-run-status')`)
    assert.ok((await b.evaluate(`document.querySelector('${card}').innerText`)).includes('rg -n'))
    await b.evaluate('__presence.controls.holdStop=true')
    await b.click(`${card} .execution-run-operations button.is-danger`)
    await b.wait(`document.querySelector('${card} .execution-run-status')?.textContent === '正在停止…'`)
    for (const theme of ['day','night']) {
      await b.evaluate(`__presence.setTheme('${theme}')`); await settle()
      const rect = await b.evaluate(`document.querySelector('${card}').getBoundingClientRect().toJSON()`)
      await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:rect.x+rect.width-25,y:rect.y+23})
      const stopped = await cardState()
      assert.equal(stopped.stop,false); assert.deepEqual(stopped.font,queued.font); assert.equal(stopped.timeline,true)
      const content = await b.evaluate(`document.querySelector('${card}').innerText`)
      assert.equal(content.split('正在停止…').length-1,1)
      assert.ok(content.includes('rg -n'))
      assert.equal(await b.evaluate(`!!document.querySelector('${card} .process-action.cancelling')`),false)
      await b.capture(join(out,`card-stopping-${windowed ? 'web' : 'desktop'}-${theme}.png`))
    }
    await b.evaluate('__presence.controls.holdStop=false')
    await b.wait(`document.querySelector('${card} .execution-run-status')?.textContent === '已停止'`)
    assert.equal(await b.evaluate(`!!document.querySelector('${card} .execution-process-node.state-stopped svg > circle') && !!document.querySelector('${card} .execution-process-node.state-stopped svg > rect')`), true)
    assert.deepEqual((await cardState()).font,queued.font)
    assert.equal(await b.evaluate(`document.querySelector('${card}').innerText.includes('正在停止')`),false)
  }
  report.interactions.push('created and initializing Runs share a card; current evidence replaces startup in event and windowed views; Stop hides its hover action, keeps command content, then shows the terminal state with consistent typography and timeline icons')
  const oneOnOneUrl = pathToFileURL(join(root, 'rovai-teammate-presence.html'))
  oneOnOneUrl.search = 'oneOnOne&scenario=same_member&stage=4&pure=1'
  await b.send('Page.navigate', { url: oneOnOneUrl.href })
  await b.wait('document.querySelectorAll(".one-on-one-worked").length === 2')
  assert.deepEqual(await b.evaluate(`Array.from(document.querySelectorAll('.one-on-one-worked'),
    button => button.closest('[data-message-id]').dataset.messageId)`), ['reply-alice-other', 'reply-alice-2'])
  const plainRound = '[data-message-id="reply-alice-other"] .one-on-one-worked'
  await b.evaluate(`document.querySelector(${JSON.stringify(plainRound)}).focus()`)
  await b.click(plainRound)
  await b.wait(`Boolean(document.querySelector('.camp-detail-popover [data-agent-run-id="run-alice-other"]')?.getClientRects().length)`)
  await b.key('Escape')
  await b.click('.camp-topbar .one-on-one-invite-entry button')
  await b.wait('!!document.querySelector(".camp-member-dialog input[type=search]")')
  await b.key('Escape')
  report.interactions.push('each completed one-on-one round opens execution from its last reply and the title bar opens the existing invitation dialog')

  const question = '[data-message-id="history-user"] .message-bubble'
  const defaultPrefix = question + ' .default-recipient-mention-prefix'
  const authoredMention = '[data-message-id="request-main"] .message-bubble .message-mention-token'
  const readText = selector => b.evaluate(`document.querySelector(${JSON.stringify(selector)}).textContent`)
  const questionText = await readText(question)
  assert.equal(await b.evaluate(`Boolean(document.querySelector(${JSON.stringify(defaultPrefix)}))`), false)
  assert.equal(await readText(authoredMention), '@爱丽丝')
  await b.evaluate('__presence.upgradeThread()')
  await b.wait(`document.querySelector(${JSON.stringify(defaultPrefix)})?.textContent.trim() === '@爱丽丝'`)
  assert.equal(await readText(question), `@爱丽丝 ${questionText}`)
  assert.equal(await readText(authoredMention), '@爱丽丝')
  report.interactions.push('the same question gains its default recipient prefix after upgrading to a group; authored mentions stay visible')

  const stoppedFollowupOrder = () => b.evaluate(`Array.from(document.querySelectorAll(
    '.timeline-track [data-message-id="next-input"], .timeline-track [data-message-id="next-reply"], .timeline-track .task-event-card, .timeline-track .run-file-changes-card, .timeline-track [data-interrupted-run-id], .timeline-track [data-presence-run]'
  )).map(e => e.dataset.messageId ?? e.dataset.presenceRun ?? (e.dataset.interruptedRunId ? 'interrupted:' + e.dataset.interruptedRunId : e.matches('.task-event-card') ? 'task' : 'files'))`)
  for (const surface of ['desktop', 'mobile-web']) {
    await b.send('Emulation.setDeviceMetricsOverride', { width: surface === 'desktop' ? 1040 : 390, height: 820, deviceScaleFactor: 1, mobile: false })
    const page = pathToFileURL(join(root, 'rovai-teammate-presence.html'))
    page.search = 'pure=1&scenario=stopped_followup&stage=1' + (surface === 'mobile-web' ? '&mobile=1' : '')
    await b.send('Page.navigate', { url: page.href })
    await b.wait(`!!window.__presence && !!document.querySelector('[data-message-id="next-input"]')
      && !!document.querySelector('.timeline-track .task-event-card')
      && !!document.querySelector('[data-presence-run="run-alice"][data-presence-state="cancelled"]')`)
    assert.deepEqual(await stoppedFollowupOrder(), ['next-input', 'task', 'files', 'run-alice'])
    await stage(2)
    const afterStop = ['next-input', 'task', 'files', 'interrupted:run-alice']
    assert.deepEqual(await stoppedFollowupOrder(), [...afterStop, 'run-next'])
    await b.capture(join(out, 'stopped-followup-' + surface + '.png'))
    await stage(3)
    assert.deepEqual(await stoppedFollowupOrder(), [...afterStop, 'next-reply', 'run-next'])
  }
  report.interactions.push('desktop and mobile Web keep the stopped output and interruption above the next execution row and its reply')

  await b.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 920, deviceScaleFactor: 1, mobile: false })
  await b.send('Page.navigate',{url:pathToFileURL(join(root,'rovai-teammate-presence.html')).href})
  await b.wait('!!window.__presence && !!document.querySelector(".composer-box")')

  assert.deepEqual(b.errors,[])
  Object.assign(report,{result:'passed',errors:b.errors})
  await verifyRunStatus(b, root, out)
  report.interactions.push('R5 receipt stages, automatic wait and pending Pi request, five theme contrasts, neutral recovery across three surfaces, recovery failure and 390px historical card')
  await writeFile(join(out,'verification.json'),JSON.stringify(report,null,2))
  console.log(JSON.stringify({result:report.result,states:report.scenarios.length,viewports:report.viewports.length,interactions:report.interactions},null,2))
} catch(error) {
  await b.capture(join(out,'failure.png'))
  console.error(JSON.stringify({error:typeof error==='object'?{message:error.message,code:error.code}:String(error),stack:error.stack,body:await b.evaluate('document.body.innerText'),errors:b.errors},null,2));throw error
} finally {await b.close();await rm(root,{recursive:true,force:true})}
})

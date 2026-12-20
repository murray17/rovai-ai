import assert from 'node:assert/strict'
import test from 'node:test'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchAcceptanceBrowser, pause } from './host-web-browser.mjs'

async function openSteerFixture() {
  const root = process.env.ROVAI_STEER_UI_OUTPUT ?? await mkdtemp(join(tmpdir(), 'rovai-steer-ui-'))
  await mkdir(root, { recursive: true })
  await promisify(execFile)(process.execPath, [resolve('scripts/fixtures/run-presence/build.mjs'), root])
  const chrome = process.env.ROVAI_TEST_CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  const browser = await launchAcceptanceBrowser({ executable: chrome, args: ['--headless=new', `--user-data-dir=${await mkdtemp(join(root, 'browser-'))}`, '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--remote-debugging-port=0', 'about:blank'] })
  const click = selector => browser.click(`document.querySelector(${JSON.stringify(selector)})`)
  return {root, browser, click}
}

test('production composer uses Core per-target eligibility and honest receipt labels', { timeout: 120_000 }, async () => {
  const {root, browser, click} = await openSteerFixture()
  const closeMenu = () => browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  const report = []
  try {
    const noteCases = {
      note: { draft: 'empty', copy: null },
      'note-attachment': { draft: 'attachment', copy: '补充说明.txt' },
      'note-body': { draft: 'ready', copy: '采用这条更正。' }
    }
    for (const kind of ['empty', 'attachment', ...Object.keys(noteCases), 'idle', 'other-member', 'ready', 'mixed', 'incompatible', 'not-ready', 'unknown', 'accepted', 'queued', 'ended']) {
      // Each case has its own draft-client cache, including the single-recipient cases.
      await browser.evaluate('try { localStorage.clear(); sessionStorage.clear() } catch {} delete window.__presence')
      await browser.send('Page.navigate', { url: pathToFileURL(join(root, 'rovai-teammate-presence.html')).href + `?pure=1&case=${kind}` })
      await browser.wait('!!window.__presence && !!document.querySelector(".composer-box")')
      const noteCase = noteCases[kind]
      await browser.evaluate(`__presence.showSteerCase('${noteCase?.draft ?? kind}')`); await pause(300)
      if (noteCase) {
        await browser.evaluate(`(() => {
          const source = document.querySelector('[data-message-quote-body="history-alice"]')
          source.scrollIntoView({block: 'center'})
          const range = document.createRange()
          range.selectNodeContents(source)
          const selection = getSelection()
          selection.removeAllRanges()
          selection.addRange(range)
        })()`)
        await browser.wait('!!document.querySelector(".message-quote-selection-toolbar > button")')
        await click('.message-quote-selection-toolbar > button')
        await browser.wait('document.activeElement.matches(".message-quote-note-pill textarea")')
        // Once an excerpt is present, an attachment alone does not replace a question or note.
        assert.equal(await browser.evaluate('!!document.querySelector(".steer-send-choice")'), kind === 'note-body', kind)
        await browser.send('Input.insertText', { text: '只解释这段，不提交。' })
        await browser.wait('!!document.querySelector(".steer-send-choice")')
        if (kind === 'note') {
          await pause(180)
          await browser.capture(join(root, 'quote-edit.png'))
        }
        // Submit with focus still in the textarea. The outgoing request must contain this edit.
        await click('.composer:not(.single-chat-composer) .composer-actions .composer-primary-action')
        await browser.wait('!!document.querySelector(".message-quotes.is-history .message-quotes-trigger")')
        const saved = await browser.evaluate('__presence.getState().snapshot.messages.at(-1)')
        assert.equal(saved.body, kind === 'note-body' ? '采用这条更正。' : '')
        assert.equal(saved.quotes[0].userNote, '只解释这段，不提交。')
        assert.equal(saved.quotes[0].version, 2)
        const row = `[data-message-id="${saved.id}"]`
        const inRow = selector => browser.evaluate(`!!document.querySelector('${row} ${selector}')`)
        assert.ok(await inRow('.message-quotes-trigger'))
        assert.equal(await inRow('.message-bubble'), kind === 'note-body', kind)
        assert.equal(await browser.evaluate(`document.querySelector('${row}').textContent.includes('只解释这段，不提交。')`), false)
        assert.ok(await inRow('.message-select-button'))
        assert.ok(await inRow('.message-withdraw-button'))
        assert.ok(await inRow('.user-message-receipt'))
        assert.equal(await inRow('.message-copy-button'), noteCase.copy !== null, kind)
        if (noteCase.copy !== null) {
          await browser.evaluate(`Object.defineProperty(navigator, 'clipboard', {
            configurable: true, value: {writeText: async text => { window.copiedText = text }}
          })`)
          await click(row + ' .message-copy-button')
          await browser.wait('typeof window.copiedText === "string"')
          assert.equal(await browser.evaluate('window.copiedText'), noteCase.copy)
        } else {
          await browser.capture(join(root, 'quote-sent.png'))
          await click(row + ' .message-quotes-trigger')
          await browser.wait('document.querySelector(".message-quotes-popover .message-quote-note-text")?.textContent === "只解释这段，不提交。"')
        }
        continue
      }
      const eligible = ['attachment', 'ready', 'not-ready', 'mixed', 'accepted'].includes(kind)
      assert.equal(await browser.evaluate('!!document.querySelector(".steer-send-choice")'), eligible, kind)
      const actionLabel = await browser.evaluate('document.querySelector(".composer:not(.single-chat-composer) .composer-actions .composer-primary-action").getAttribute("aria-label")')
      assert.equal(actionLabel, eligible ? kind === 'mixed' ? '优先插话' : '插话'
        : ['empty','idle','other-member','ended'].includes(kind) ? '发送消息' : '排队发送', kind)
      let rows = []
      if (eligible) {
        await click('.steer-send-choice'); await pause(100)
        rows = await browser.evaluate('[...document.querySelectorAll(".steer-recipient-plan")].map(e=>e.innerText)')
        if (kind === 'mixed') {
          assert.equal(rows.length, 3)
          assert.match(rows[0], /插话/); assert.match(rows[1], /排队/); assert.match(rows[2], /发送/)
          assert.match(rows[1], /版本.*回执要求/)
        }
        await closeMenu(); await pause(100)
      } else if (kind === 'incompatible') {
        assert.match(await browser.evaluate('document.querySelector(".steer-send-action").title'), /版本.*回执要求/)
      }
      for (const theme of ['day', 'night']) {
        await browser.evaluate(`__presence.setTheme('${theme}')`)
        await browser.send('Emulation.setDeviceMetricsOverride', { width: 1040, height: 760, deviceScaleFactor: 1, mobile: false }); await pause(100)
        assert.equal(await browser.evaluate('document.documentElement.scrollWidth > innerWidth'), false)
        await browser.capture(join(root, `${kind}-${theme}.png`))
      }
      if (kind === 'ready') {
        // The same mounted composer returns to ordinary send without a toast or lost draft.
        await browser.evaluate('__presence.finishSteerRuns()'); await pause(100)
        assert.equal(await browser.evaluate('!!document.querySelector(".steer-send-choice")'), false)
        assert.equal(await browser.evaluate('document.querySelector(".composer:not(.single-chat-composer) .composer-actions .composer-primary-action").getAttribute("aria-label")'), '发送消息')
      }
      if (kind === 'empty') {
        // Typing and clearing use the live editor; the same active Run is unchanged.
        await browser.evaluate('document.querySelector("#camp-message").focus()')
        await browser.send('Input.insertText', { text: '这条更正' })
        await browser.wait('!!document.querySelector(".steer-send-choice")')
        await browser.evaluate(`(() => { const e = document.querySelector('#camp-message'); const r = document.createRange(); r.selectNodeContents(e); const s = getSelection(); s.removeAllRanges(); s.addRange(r); e.focus() })()`)
        await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 })
        await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 })
        await browser.wait('!document.querySelector(".steer-send-choice")')
        assert.equal(await browser.evaluate('document.querySelector(".composer:not(.single-chat-composer) .composer-actions .composer-primary-action").getAttribute("aria-label")'), '发送消息')
        await click('#camp-message')
        await browser.send('Input.insertText', { text: '@' })
        await browser.send('Input.insertText', { text: '奥黛丽' })
        await browser.wait('[...document.querySelectorAll("button[role=option]")].some(e => e.textContent.includes("奥黛丽"))')
        await browser.click('[...document.querySelectorAll("button[role=option]")].find(e => e.textContent.includes("奥黛丽"))')
        await pause(100)
        assert.equal(await browser.evaluate('document.querySelector(".composer:not(.single-chat-composer) .composer-actions .composer-primary-action").getAttribute("aria-label")'), '发送消息', 'live mention immediately replaces the busy default lead')
        await browser.capture(join(root, 'live-mention.png'))
        await browser.send('Input.insertText', { text: '请核对。 @' })
        await browser.wait('[...document.querySelectorAll("button[role=option]")].some(e => e.textContent.includes("所有队员"))')
        await browser.click('[...document.querySelectorAll("button[role=option]")].find(e => e.textContent.includes("所有队员"))')
        await pause(100)
        assert.equal(await browser.evaluate('document.querySelector(".composer:not(.single-chat-composer) .composer-actions .composer-primary-action").getAttribute("aria-label")'), '优先插话', 'all-members overrides the individual mention immediately')
        await browser.evaluate(`(() => { const e = document.querySelector('#camp-message'); const r = document.createRange(); r.selectNodeContents(e); const s = getSelection(); s.removeAllRanges(); s.addRange(r); e.focus() })()`)
        await browser.send('Input.insertText', { text: '恢复发给队长' })
        await pause(100)
        assert.equal(await browser.evaluate('document.querySelector(".composer:not(.single-chat-composer) .composer-actions .composer-primary-action").getAttribute("aria-label")'), '插话', 'removing all recipient atoms immediately restores the default target')
      }
      if (['empty', 'attachment', 'idle', 'other-member', 'ready', 'not-ready'].includes(kind)) { report.push({ kind, actionLabel }); continue }
      const selector = '[data-message-id="steer-example"] .user-message-receipt'
      const summary = await browser.evaluate(`document.querySelector('${selector}').innerText`)
      assert.match(summary, kind === 'unknown' ? /未确认送达/ : kind === 'queued' ? /排队中/ : /已收到/)
      if (kind === 'mixed') assert.equal(summary, '插话 · 已收到 1 · 排队中 1 · 未确认送达 1')
      assert.equal(await browser.evaluate('!!document.querySelector("[data-message-id=steer-example] .message-withdraw-button")'), kind === 'queued')
      await click(selector); await pause(100)
      const receipt = await browser.evaluate('document.querySelector(".user-message-receipt-menu").innerText')
      if (kind !== 'queued') assert.match(receipt, kind === 'unknown' ? /未确认送达/ : /已收到/)
      assert.equal(receipt.includes('撤回消息'), false, 'withdrawal belongs to the message actions')
      assert.doesNotMatch(receipt, /已消费|已加入当前执行/)
      await browser.capture(join(root, `${kind}-receipt.png`))
      report.push({ kind, actionLabel, rows, summary, receipt })
      await closeMenu()
    }
    const receiptCases = [
      { routes: ['steer'], label: '插话 · 爱丽丝已收到', appearance: 'is-confirmed' },
      { routes: ['steer-pending'], label: '插话 · 待发送', appearance: 'is-queued' },
      { routes: ['steer-sending'], label: '插话 · 发送中', appearance: 'is-sending' },
      { routes: ['steer', 'steer-pending', 'steer-sending'], label: '插话 · 已收到 1 · 发送中 1 · 待发送 1', appearance: 'is-sending' },
      { routes: ['steer', 'steer-sending', 'waiting'], label: '插话 · 已收到 1 · 发送中 1 · 排队中 1', appearance: 'is-sending' },
      { routes: ['running', 'running'], label: null },
      { routes: ['steer', 'running'], label: '插话 · 已收到 1', appearance: 'is-confirmed' },
      { routes: ['failed'], label: null },
      { routes: ['cancelled'], label: null },
      { routes: ['cancelled-before-run'], label: '已停止', appearance: 'is-stopped' },
      { routes: ['cancelled', 'cancelled'], label: null },
      { routes: ['cancelled', 'failed'], label: null },
      { routes: ['cancelled', 'running'], label: null },
      { routes: ['cancelled', 'succeeded'], label: null },
      { routes: ['steer-cancelled'], label: '插话 · 爱丽丝已收到', appearance: 'is-confirmed' },
      { routes: ['unknown-cancelled'], label: '插话 · 未确认送达', appearance: 'is-unknown' },
      { routes: ['unknown-noncodex'], label: '插话 · 未确认送达', appearance: 'is-unknown' },
      { routes: ['steer', 'failed'], label: '插话 · 已收到 1', appearance: 'is-confirmed' },
      { routes: ['steer', 'cancelled'], label: '插话 · 已收到 1', appearance: 'is-confirmed' },
      { routes: ['steer-failed', 'failed-before-run', 'cancelled-before-run', 'unknown'], label: '插话 · 已收到 1 · 未确认送达 1 · 已停止 1 · 执行失败 1', appearance: 'is-unknown' },
      { routes: ['steer', 'running', 'waiting', 'failed'], label: '插话 · 已收到 1 · 排队中 1', appearance: 'is-queued' },
      { routes: ['running', 'waiting'], label: '排队中 1', appearance: 'is-queued' },
      { routes: ['steer', 'running', 'waiting', 'unknown'], label: '插话 · 已收到 1 · 排队中 1 · 未确认送达 1', appearance: 'is-unknown' },
      { routes: ['waiting', 'waiting'], label: '排队中 2', appearance: 'is-queued' }
    ]
    const receiptSelector = '[data-message-id="receipt-example"] .user-message-receipt'
    const receiptGeometry = () => browser.evaluate(`(() => {
      const m = document.querySelector('[data-message-id="receipt-example"]');
      const r = m.querySelector('.user-message-receipt').getBoundingClientRect();
      const c = m.querySelector('.message-copy-button').getBoundingClientRect();
      return { left:r.left, right:r.right, y:r.y, copyRight:c.right,
        bubbleRight:m.querySelector('.message-bubble').getBoundingClientRect().right,
        receiptOpacity:getComputedStyle(m.querySelector('.user-message-receipt')).opacity,
        copyOpacity:getComputedStyle(m.querySelector('.message-actions')).opacity };
    })()`)
    for (const theme of ['day', 'night']) {
      await browser.evaluate(`__presence.setTheme('${theme}')`)
      for (const width of [1440, 1040]) {
        await browser.send('Emulation.setDeviceMetricsOverride', { width, height: 920, deviceScaleFactor: 1, mobile: false })
        for (const { routes, label, appearance } of receiptCases) {
          await browser.evaluate(`__presence.showReceiptCase(${JSON.stringify(routes)})`)
          await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 10, y: 10 }); await pause(180)
          assert.equal(await browser.evaluate(`document.querySelector('${receiptSelector}')?.textContent ?? null`), label, routes.join(','))
          if (label === null) continue
          assert.equal(await browser.evaluate(`document.querySelector('${receiptSelector}').classList.contains('${appearance}')`), true, 'the icon reflects all targets')
          assert.equal(await browser.evaluate(`document.querySelector('${receiptSelector}').getAttribute('aria-label')`), `查看消息处理状态，${label}`)
          if (appearance === 'is-stopped') {
            assert.equal(await browser.evaluate(`!!document.querySelector('${receiptSelector} > svg > circle') && !!document.querySelector('${receiptSelector} > svg > rect')`), true, 'stopped uses the shared circle-and-square status glyph')
          }
          if (label.includes('执行失败')) {
            assert.equal(await browser.evaluate(`(() => {const r=document.querySelector('${receiptSelector}');return getComputedStyle(r.querySelector('.user-message-receipt-failure')).color !== getComputedStyle(r).color})()`), true, 'only the failure segment uses the danger color')
          }
          const before = await receiptGeometry()
          assert.equal(before.copyOpacity, '0')
          assert.equal(before.receiptOpacity, '1')
          assert.ok(before.copyRight < before.left, 'copy precedes the unified receipt')
          assert.ok(Math.abs(before.right - before.bubbleRight) < 1, 'receipt owns the bubble right edge')
          assert.equal(await browser.evaluate('document.documentElement.scrollWidth > innerWidth'), false)
          const point = await browser.evaluate(`(() => { const r=document.querySelector('${receiptSelector}').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2} })()`)
          await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point })
          await browser.wait(`getComputedStyle(document.querySelector('[data-message-id="receipt-example"] .message-actions')).opacity === '1'`, 1000)
          const hovered = await receiptGeometry()
          assert.equal(hovered.copyOpacity, '1'); assert.equal(hovered.receiptOpacity, '1')
          assert.deepEqual([hovered.left, hovered.right, hovered.y], [before.left, before.right, before.y], 'hover never shifts receipt')
          if (routes.length === 2 && routes[0] === 'steer') await browser.capture(join(root, `receipt-mixed-${routes[1]}-${theme}-${width}.png`))
          if (routes[0] === 'cancelled') await browser.capture(join(root, `receipt-stopped-${routes.join('-')}-${theme}-${width}.png`))
          await click(receiptSelector); await pause(60)
          const detail = await browser.evaluate('document.querySelector(".user-message-receipt-menu").innerText')
          if (routes.includes('unknown-cancelled') || routes.includes('unknown-noncodex')) {
            const buttons = await browser.evaluate('Array.from(document.querySelectorAll(".user-message-receipt-recipient button"), el => el.textContent)')
            assert.deepEqual(buttons, routes.includes('unknown-cancelled') ? ['核对结果', '查看执行'] : ['查看执行'])
            if (routes.includes('unknown-cancelled')) {
              await click('.user-message-receipt-recipient button')
              await browser.wait('document.querySelector(".user-message-receipt-menu [role=status]")?.textContent === "暂未确认送达"')
            }
          }
          if (routes.some(route => ['steer', 'steer-failed', 'steer-cancelled'].includes(route))) assert.match(detail, /已收到/)
          if (routes.includes('steer-pending')) assert.match(detail, /待发送/)
          if (routes.includes('steer-sending')) assert.match(detail, /发送中/)
          if (routes.includes('running')) assert.match(detail, /执行中/)
          if (routes.some(route => route.startsWith('unknown'))) assert.match(detail, /未确认送达/)
          if (routes.some(route => route.startsWith('failed'))) assert.match(detail, /执行失败/)
          if (routes.some(route => route.startsWith('cancelled'))) assert.match(detail, /已停止/)
          assert.equal(detail.includes('撤回消息'), false)
          assert.equal(await browser.evaluate('document.querySelectorAll(".user-message-receipt-recipient").length'), routes.length)
          await closeMenu(); await pause(60)
          report.push({ kind: 'receipt', theme, width, routes, label, before, hovered, detail })
        }
      }
    }
    await browser.evaluate('__presence.showReceiptCase(["steer", "running"])'); await pause(120)
    await browser.evaluate('document.querySelector("[data-message-id=receipt-example] .message-copy-button").focus()')
    await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
    await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
    assert.equal(await browser.evaluate('document.activeElement === document.querySelector("[data-message-id=receipt-example] .message-select-button")'), true)
    await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
    await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
    assert.equal(await browser.evaluate(`document.activeElement === document.querySelector('${receiptSelector}')`), true)
    await browser.key('Enter'); await browser.wait('!!document.querySelector(".user-message-receipt-menu")'); await closeMenu()
    await click('[data-message-id=receipt-example] .message-copy-button')
    await browser.wait('document.querySelector("[data-message-id=receipt-example] .message-copy-button").getAttribute("aria-label") === "已复制这条消息"')
    assert.equal(await browser.evaluate(`document.querySelector('${receiptSelector}').textContent`), '插话 · 已收到 1')
    await browser.evaluate('__presence.showReceiptCase(["steer", "running"], true)'); await pause(120)
    assert.equal(await browser.evaluate(`document.querySelector('${receiptSelector}').textContent`), '插话 · 已收到 1')
    await browser.evaluate('__presence.showReceiptCase(["running"], true)'); await pause(120)
    assert.equal(await browser.evaluate(`!!document.querySelector('${receiptSelector}')`), false)
    await browser.evaluate('__presence.setLanguage("en"); __presence.showReceiptCase(["steer-sending", "steer-sending"])')
    await browser.wait(`document.querySelector('${receiptSelector}')?.textContent === 'Steer · Sending 2'`)
    await browser.evaluate('__presence.showReceiptCase(["cancelled-before-run", "failed-before-run"])')
    await browser.wait(`document.querySelector('${receiptSelector}')?.textContent === 'Stopped 1 · Execution failed 1'`)
    await browser.evaluate('__presence.showReceiptCase(["cancelled-before-run"])')
    await browser.wait(`document.querySelector('${receiptSelector}')?.textContent === 'Stopped'`)
    await browser.evaluate('__presence.setLanguage("zh-CN")')
    await browser.wait(`document.querySelector('${receiptSelector}')?.textContent === '已停止'`)
    // Real ThreadWorkspace + command disclosure, including a source outside the loaded message window.
    await browser.evaluate('__presence.showSteerTimeline(true)'); await pause(180)
    await click('.run-presence-open')
    await browser.wait('!!document.querySelector(".run-input-row")')
    await pause(250)
    const row = '.run-input-row'
    assert.equal(await browser.evaluate(`document.querySelector('${row}').closest('.tool-activity-group') === null`), true)
    assert.equal(await browser.evaluate(`document.querySelector('${row} > summary').getBoundingClientRect().height`), 28)
    assert.equal(await browser.evaluate('document.querySelectorAll(".tool-group-summary").length'), 2)
    assert.equal(await browser.evaluate(`document.querySelector('${row}').querySelectorAll('button').length`), 0)
    await browser.evaluate(`window.savedInputRow = document.querySelector('${row}'); document.querySelector('${row} > summary').focus()`)
    await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
    await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
    await browser.wait('!!document.querySelector(".run-input-row [role=region]")')
    assert.equal(await browser.evaluate(`document.querySelector('${row} [role=region]').textContent.endsWith('正文末尾。')`), true)
    assert.deepEqual(await browser.evaluate(`Array.from(document.querySelectorAll('${row} button')).map(e => e.getAttribute('aria-label'))`), ['查看原消息'])
    assert.equal(await browser.evaluate(`document.querySelector('${row}').textContent.includes('补充说明.txt')`), false)
    assert.equal(await browser.evaluate('__presence.controls.executionReads.some(r => r.method === "thread.messages.around" && r.messageId === "steer-example")'), true)
    await browser.evaluate(`document.querySelector('${row} [role=region]').focus()`)
    await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'End', code: 'End', windowsVirtualKeyCode: 35 })
    await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'End', code: 'End', windowsVirtualKeyCode: 35 })
    assert.equal(await browser.evaluate(`document.querySelector('${row} [role=region]').scrollTop > 0`), true)
    await browser.key('Escape')
    assert.equal(await browser.evaluate(`document.activeElement === document.querySelector('${row} > summary')`), true)
    for (const [status, word, exceptional] of [
      ['pending', '待发送', false], ['sending', '发送中', false], ['accepted', '已收到', false],
      ['delivery_unknown', '未确认送达', true], ['not_accepted', '未送达', true], ['queued', '已转为排队', true]
    ]) {
      await browser.evaluate(`__presence.updateSteerTimeline('${status}')`); await pause(80)
      const statusTitle = await browser.evaluate(`document.querySelector('${row} .tool-call-title').textContent`)
      assert.ok(statusTitle.startsWith(exceptional ? `插话 · ${word} · 采用这条更正。` : '插话 · 采用这条更正。'))
      assert.equal(await browser.evaluate(`document.querySelector('${row} .tool-call-state').title`), word)
      assert.equal(await browser.evaluate(`document.querySelector('${row}') === window.savedInputRow`), true)
      assert.equal(await browser.evaluate(`document.querySelector('${row}').open`), true)
      assert.equal(await browser.evaluate('document.querySelectorAll(".tool-group-summary").length'), 2)
    }
    assert.match(await browser.evaluate(`document.querySelector('${row} > summary').textContent`), /已转为排队/)
    for (const theme of ['day', 'night']) {
      await browser.evaluate(`__presence.setTheme('${theme}')`)
      await browser.send('Emulation.setDeviceMetricsOverride', { width: 1040, height: 760, deviceScaleFactor: 1, mobile: false }); await pause(80)
      assert.equal(await browser.evaluate('document.documentElement.scrollWidth > innerWidth'), false)
      await browser.capture(join(root, `run-input-${theme}.png`))
    }
    await click('.run-input-source')
    await browser.wait('document.activeElement?.getAttribute("data-message-id") === "steer-example"')
    assert.equal(await browser.evaluate('document.querySelector(".run-input-row")?.getClientRects().length ?? 0'), 0, 'source navigation closes the covering execution inspector')
    await click('.run-presence-open')
    await browser.wait('!!document.querySelector(".run-input-row")')
    if (!await browser.evaluate('document.querySelector(".run-input-row").open')) await click('.run-input-row > summary')
    await browser.wait('!!document.querySelector(".run-input-row [role=region]")')
    await browser.evaluate('window.savedInputRow = document.querySelector(".run-input-row"); __presence.deleteSteerTimelineSource()')
    await browser.wait('document.querySelector(".run-input-row > summary")?.textContent.includes("原消息已删除")')
    assert.equal(await browser.evaluate('document.querySelector(".run-input-row") === window.savedInputRow'), true)
    assert.equal(await browser.evaluate('!!document.querySelector(".run-input-row [role=region], .run-input-source")'), false)
    assert.equal(await browser.evaluate('document.querySelector(".run-input-row").textContent.includes("采用这条更正")'), false)
    assert.equal(await browser.evaluate('__presence.getState().snapshot.agentRuns[0].status'), 'running')
    report.push({ kind: 'run-input', rowHeight: 28, retainedAfterReceipt: true, historySource: true, onlyOriginalMessageLink: true, keyboard: true, redactedWhileOpen: true })
    assert.deepEqual(browser.errors, [])
    await writeFile(join(root, 'report.json'), JSON.stringify(report, null, 2))
    console.log(`Steer UI evidence: ${root}`)
  } finally { await browser.close() }
})

test('execution input locates User and Agent sources by ID in loaded messages and history', async () => {
  const {root, browser, click} = await openSteerFixture()
  const selectAll = { key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: process.platform === 'darwin' ? 4 : 2 }
  try {
    for (const [older, agent] of [[false, false], [true, false], [false, true], [true, true]]) {
      await browser.send('Page.navigate', { url: pathToFileURL(join(root, 'rovai-teammate-presence.html')).href + `?pure=1&source=${older}-${agent}` })
      await browser.wait('!!window.__presence && !!document.querySelector(".composer-box")')
      await browser.evaluate(`__presence.showSteerTimeline(${older}, ${agent})`)
      await click('.run-presence-open')
      await browser.wait('!!document.querySelector(".run-input-row")')
      assert.match(await browser.evaluate('document.querySelector(".run-input-row > summary").getAttribute("aria-label")'), /^插话，/)
      await click('.run-input-row > summary')
      await browser.wait('!!document.querySelector(".run-input-source")')
      await click('.run-input-row [role=region]')
      await browser.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...selectAll, commands: ['selectAll'] })
      await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', ...selectAll })
      assert.equal(await browser.evaluate('getSelection().toString() === document.querySelector(".run-input-row [role=region]").textContent'), true,
        'Select all stays inside the expanded steer message')
      await click('.run-input-source')
      await browser.wait('document.activeElement?.getAttribute("data-message-id") === "steer-example"')
    }

    await browser.send('Page.navigate', { url: pathToFileURL(join(root, 'rovai-teammate-presence.html')).href + '?pure=1&source=unavailable' })
    await browser.wait('!!window.__presence && !!document.querySelector(".composer-box")')
    await browser.evaluate('__presence.showSteerTimeline(true, true)')
    await click('.run-presence-open')
    await browser.wait('!!document.querySelector(".run-input-row")')
    await browser.evaluate('__presence.controls.failNextSourceRead = true')
    await click('.run-input-row > summary')
    await browser.wait('document.querySelector(".run-input-row .tool-result-state")?.textContent === "原消息不可用"')
    await browser.evaluate('__presence.controls.failNextSourceRead = true')
    await click('.run-input-source')
    await browser.wait('document.querySelector(".composer-reply-status")?.textContent.trim() === "原消息不可用"')
    assert.deepEqual(browser.errors, [])
  } finally { await browser.close() }
})

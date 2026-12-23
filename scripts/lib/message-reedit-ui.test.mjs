import assert from 'node:assert/strict'
import test from 'node:test'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFile, writeFile, mkdtemp, rm, mkdir } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { createServer } from 'node:http'
import { launchAcceptanceBrowser, pause } from './host-web-browser.mjs'

test('message editing and withdrawn text recovery use production composer interactions', { timeout: 120_000 }, async () => {
  const out = resolve(process.env.ROVAI_REEDIT_OUTPUT ?? 'docs/prototypes/withdraw-reedit-v4')
  await mkdir(out, { recursive: true })
  await promisify(execFile)(process.execPath, [resolve('scripts/fixtures/message-reedit/build.mjs'), out])
  const html = await readFile(join(out, 'rovai-withdraw-reedit.html'))
  const server = createServer((request, response) => {
    if (request.url === '/favicon.ico') { response.writeHead(204); response.end(); return }
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); response.end(html)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${server.address().port}/`
  const profile = await mkdtemp(join(out, 'browser-'))
  const b = await launchAcceptanceBrowser({ executable: process.env.ROVAI_TEST_CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args: ['--headless=new', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-popup-blocking', '--remote-debugging-port=0', 'about:blank'] })
  const checks = []
  const click = selector => b.click(`document.querySelector(${JSON.stringify(selector)})`)
  const text = () => b.evaluate('document.querySelector(".structured-mention-editor").innerText')
  const state = () => b.evaluate('window.__withdrawReview.get()')
  const count = () => b.evaluate('document.querySelectorAll(".message-reedit-action").length')
  const capture = name => b.capture(join(out, name + '.png'))
  const scenario = async name => { await b.evaluate(`window.__withdrawReview.scenario(${JSON.stringify(name)})`); await pause(250) }
  const check = async (name, run) => { await run(); checks.push(name); console.log('PASS ' + name) }
  const withdraw = async () => {
    await click('[aria-label="撤回这条消息"]'); await click('[aria-label="确认撤回消息"]'); await pause(550)
  }
  const key = async (key, code) => {
    await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: code })
    await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: code }); await pause(120)
  }
  const original = '把重新编辑入口放在撤回提示旁。\n输入框已有内容时，先确认替换，取消保留草稿。'
  const existing = '还有一点：历史撤回消息没有原文时，不显示重新编辑入口。'
  try {
    await b.send('Page.navigate', { url }); await b.wait('!!window.__withdrawReview?.editorRef?.current'); await pause(650)
    await check('Existing draft requires confirmation; cancel leaves it untouched', async () => {
      assert.equal(await count(), 1); assert.equal(await text(), existing)
      await capture('01-ready')
      await click('.message-reedit-action'); await pause(160)
      assert.equal(await text(), existing)
      await capture('02-replace-confirmation')
      await click('.message-reedit-dialog .quiet-button'); await pause(160)
      assert.equal(await text(), existing)
    })
    await check('Confirmed replacement restores only authored text and survives expiry as a draft', async () => {
      const before = (await state()).messages
      await click('.message-reedit-action'); await click('.message-reedit-dialog .primary-button'); await pause(200)
      assert.equal(await text(), original)
      assert.deepEqual((await state()).messages, before)
      assert.equal(await b.evaluate('document.querySelectorAll(".structured-mention-editor [data-composer-atom=member]").length'), 0)
      await capture('03-restored')
      await b.evaluate('window.__withdrawReview.advance(120000)'); await pause(100)
      assert.equal(await count(), 0); assert.equal(await text(), original)
      await b.evaluate('window.__withdrawReview.editorRef.current.flush()')
      await b.send('Page.reload'); await b.wait('!!window.__withdrawReview?.editorRef?.current'); await pause(500)
      assert.equal(await count(), 0); assert.equal(await text(), original)
    })
    await check('An empty editor fills directly; resend gets a display-only default recipient', async () => {
      await scenario('empty'); await click('.message-reedit-action'); await pause(150)
      assert.equal(await text(), original)
      assert.equal(await b.evaluate('!!document.querySelector(".message-reedit-dialog")'), false)
      await click('.composer-primary-action.is-send:not(:disabled)'); await pause(450)
      const sent = (await state()).messages.at(-1)
      assert.equal(sent.body, original); assert.equal(sent.addressMode, 'default')
      assert.equal(await b.evaluate(`document.querySelectorAll('[data-message-id="${sent.id}"] .default-recipient-mention-prefix').length`), 1)
    })
    await check('Leaving waits for the original send and a lost receipt keeps the draft in place', async () => {
      for (const accepted of [true, false]) {
        await scenario('pending')
        const before = await state()
        await b.evaluate('window.__withdrawReview.holdSend()')
        await click('.composer-primary-action.is-send:not(:disabled)')
        await b.wait('window.__withdrawReview.get().busy')
        await b.evaluate('window.leaving = window.__withdrawReview.navigation.push({kind:"camp",threadId:"rvcamp_01m5kph2p7e40bbftscc7jy7aq"}); true')
        assert.equal((await state()).currentId, before.currentId)
        await b.evaluate('window.__withdrawReview.finishSend(' + accepted + ')')
        assert.equal(await b.evaluate('window.leaving'), accepted)
        const after = await state()
        assert.equal(after.messages.length, before.messages.length + Number(accepted))
        if (!accepted) {
          assert.equal(after.currentId, before.currentId)
          assert.equal(await text(), existing)
        }
      }
    })
    await check('Explicit mentions retain their identity on replacement', async () => {
      await scenario('explicit'); await click('.message-reedit-action'); await click('.message-reedit-dialog .primary-button'); await pause(160)
      assert.equal(await text(), '@爱丽丝 ' + original)
      assert.equal(await b.evaluate('document.querySelectorAll(".structured-mention-editor [data-composer-atom=member]").length'), 1)
    })
    await check('Restart keeps the original deadline; a confirmation crossing it cannot replace the draft', async () => {
      await scenario('withdrawn'); await b.evaluate('window.__withdrawReview.advance(60000)')
      await b.send('Page.reload'); await b.wait('!!window.__withdrawReview?.editorRef?.current'); await pause(300)
      assert.equal(await count(), 1)
      await b.evaluate('window.__withdrawReview.advance(58000)')
      await click('.message-reedit-action'); await b.evaluate('window.__withdrawReview.advance(7000)')
      await click('.message-reedit-dialog .primary-button'); await pause(100)
      assert.equal(await text(), existing)
      assert.match(await b.evaluate('document.querySelector(".message-reedit-dialog [role=alert]").innerText'), /已过期/)
      await capture('04-expired-confirmation')
      await click('.message-reedit-dialog .quiet-button')
    })
    await check('Withdrawal is accepted even when initial/ready storage or projection refresh fails', async () => {
      for (const name of ['storage-failure', 'ready-storage-failure', 'refresh-failure']) {
        await scenario(name)
        if (name === 'storage-failure') {
          await click('[aria-label="撤回这条消息"]')
          assert.match(await b.evaluate('document.querySelector(".message-withdraw-dialog").textContent'), /队员领取前可以撤回。/)
          assert.equal((await state()).note, '')
          await b.evaluate(`(() => {
            window.withdrawExit = null
            const dialog = document.querySelector('.message-withdraw-dialog')
            const observer = new MutationObserver(() => {
              if (dialog.dataset.state !== 'closed') return
              window.withdrawExit = {
                title: dialog.querySelector('.app-dialog-title').textContent,
                button: dialog.querySelector('.danger-button').textContent,
                duration: getComputedStyle(dialog).animationDuration
              }
              observer.disconnect()
            })
            observer.observe(dialog, { attributes: true, attributeFilter: ['data-state'] })
          })()`)
          await click('[aria-label="确认撤回消息"]')
          await b.wait('window.withdrawExit !== null')
          assert.deepEqual(await b.evaluate('window.withdrawExit'), {
            title: '撤回这条消息？', button: '撤回', duration: '0.11s'
          })
          await b.wait('!document.querySelector(".message-withdraw-dialog")')
        } else {
          await withdraw()
        }
        assert.equal((await state()).messages[3].withdrawn, true, name)
        assert.equal(await count(), name === 'refresh-failure' ? 1 : 0, name)
        assert.equal(await text(), existing)
        await b.wait('!document.querySelector(".message-withdraw-dialog, .app-dialog-overlay.app-dialog-exits")')
        await capture(name)
      }
    })
    await check('Definite rejection discards the copy; a lost receipt is reconciled with the old request', async () => {
      for (const [name, message, available] of [
        ['failure', '队员已开始处理这条消息，无法撤回。', false],
        ['elsewhere', '这条消息已撤回。', false],
        ['stale', '这条消息刚刚有变化。', true]
      ]) {
        await scenario(name); await withdraw()
        await b.wait('!document.querySelector(".message-withdraw-dialog")')
        assert.equal((await state()).note, message)
        assert.equal(await count(), 0)
        assert.equal(await b.evaluate('!!document.querySelector(`[aria-label="撤回这条消息"]`)'), available)
      }
      await scenario('unknown'); await withdraw()
      assert.equal(await count(), 0)
      await click('.message-withdraw-dialog [aria-label="取消"]')
      await b.evaluate('window.__withdrawReview.recover()'); await pause(250)
      assert.equal(await count(), 1)
    })
    await check('Background confirmation closes an open withdrawal dialog and preserves the draft', async () => {
      await scenario('unknown'); await withdraw()
      assert.match(await b.evaluate('document.querySelector(".message-withdraw-dialog [role=alert]").textContent'), /撤回结果尚未确认/)
      await b.evaluate('window.__withdrawReview.recover()')
      await b.wait('!!document.querySelector(".message-reedit-action")')
      await b.wait('!document.querySelector(".message-withdraw-dialog")')
      assert.equal((await state()).messages[3].withdrawn, true)
      assert.equal(await text(), existing)
    })
    await check('A refreshed message closes only its own withdrawal dialog', async () => {
      await scenario('unknown'); await withdraw()
      await b.evaluate('window.__withdrawReview.projectWithdrawal("reedit-message-1")')
      assert.equal(await b.evaluate('document.querySelector(".message-withdraw-dialog")?.dataset.state'), 'open')
      await b.evaluate('window.__withdrawReview.projectWithdrawal("reedit-message-4")')
      await b.wait('!document.querySelector(".message-withdraw-dialog")')
      assert.equal(await count(), 0)
    })
    await check('Withdrawal and expiry leave an existing arrow-key history round unchanged', async () => {
      await scenario('pending'); await b.evaluate('window.__withdrawReview.editorRef.current.focus("start")')
      await key('ArrowUp', 38); assert.equal(await text(), original)
      await withdraw(); assert.equal(await text(), original)
      await b.evaluate('window.__withdrawReview.advance(120000)'); assert.equal(await text(), original)
      await b.evaluate('window.__withdrawReview.editorRef.current.focus("start")'); await key('Escape', 27)
      assert.equal(await text(), existing)
      await key('ArrowUp', 38)
      assert.equal(await text(), '撤回以后，我希望能接着修改消息，输入框里正在写的内容也要保留。')
    })
    await check('Cancel preserves a history preview; confirmed reedit adopts an ordinary draft', async () => {
      await scenario('pending'); await b.evaluate('window.__withdrawReview.editorRef.current.focus("start")')
      await key('ArrowUp', 38); await withdraw()
      await click('.message-reedit-action'); await click('.message-reedit-dialog .quiet-button')
      assert.equal(await text(), original)
      await b.evaluate('window.__withdrawReview.editorRef.current.focus("start")'); await key('Escape', 27)
      assert.equal(await text(), existing)
      await key('ArrowUp', 38)
      await click('.message-reedit-action'); await click('.message-reedit-dialog .primary-button'); await pause(150)
      assert.equal(await text(), original)
      await key('Escape', 27)
      assert.equal(await text(), original)
      await b.evaluate('window.__withdrawReview.editorRef.current.flush()')
      await b.send('Page.reload'); await b.wait('!!window.__withdrawReview?.editorRef?.current'); await pause(300)
      assert.equal(await text(), original)
    })
    await check('Another window deleting a copy updates this window through storage events', async () => {
      await scenario('withdrawn')
      await b.evaluate('window.__other = window.open(location.href, "reedit-other"); true')
      await b.wait('!!window.__other?.__withdrawReview?.editorRef?.current')
      await b.evaluate('window.__other.__withdrawReview.reeditStore.deleteThread("rvcamp_01m5kph2p7e40bbftscc7jy7ap")')
      await b.wait('document.querySelectorAll(".message-reedit-action").length === 0')
      await b.evaluate('window.__other.close(); true')
    })
    await check('Inline edit uses the current roster for the default recipient hint', async () => {
      const message = '[data-message-id="reedit-message-1"]'
      const cases = [
        { fixture: 'edit-one-on-one', visible: false },
        { fixture: 'edit-one-on-one-away', visible: true },
        { fixture: 'edit-one-on-one-away', visible: true, invite: true },
        { fixture: 'edit-group', visible: true }
      ]
      for (const { fixture, visible, invite } of cases) {
        await scenario(fixture)
        if (invite) {
          await b.evaluate(`window.__withdrawReview.editorRef.current.setDocument({
            version: 2,
            segments: [
              { kind: 'atom', atom: { type: 'member', agentId: 'reedit-review-member-1' } },
              { kind: 'text', text: ' 草稿待发送' }
            ]
          }, 'end')`)
          await b.wait('!!document.querySelector(\'.recipient-rail-trigger[aria-label*="发送时邀请奥黛丽"]\')')
        }
        // Reveal this row's hover actions before moving into the inter-message gap.
        const point = await b.evaluate(`(() => {
          const r = document.querySelector('${message} .message-bubble').getBoundingClientRect()
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
        })()`)
        await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point })
        await b.wait(`getComputedStyle(document.querySelector('${message} .message-actions')).pointerEvents === 'auto'`)
        if (fixture === 'edit-group') {
          await click(message + ' .message-more-button')
          await b.click('[...document.querySelectorAll(".message-action-menu [role=menuitem]")].find(item => item.textContent === "编辑")')
        } else {
          await click(message + ' .message-edit-button')
        }
        await b.wait('!!document.querySelector(\'[aria-label="编辑消息正文"]\')')
        assert.equal(
          await b.evaluate('!!document.querySelector(".revision-default-recipient")'),
          visible,
          invite ? 'A draft invitation does not make the current Thread recipient available' : fixture
        )
      }
    })
    await check('Day/night preserve blue un-underlined actions and compact layout', async () => {
      for (const theme of ['day', 'night']) {
        await scenario('withdrawn'); await b.evaluate(`window.__withdrawReview.setTheme('${theme}')`); await pause(150)
        assert.equal(await b.evaluate('getComputedStyle(document.querySelector(".message-reedit-action")).textDecorationLine'), 'none')
        await b.send('Emulation.setDeviceMetricsOverride', { width: 1040, height: 700, deviceScaleFactor: 1, mobile: false }); await pause(150)
        assert.equal(await b.evaluate('document.documentElement.scrollWidth > innerWidth'), false)
        assert.equal(await b.evaluate('!!document.querySelector(".withdrawn-message-event .message-more-button")'), false)
        assert.equal(await b.evaluate('getComputedStyle(document.querySelector(".withdrawn-message-event time")).paddingTop'), '2px')
        await capture(`05-${theme}`)
      }
      assert.deepEqual(b.errors, [])
    })
  } catch (error) { await capture('failure').catch(() => {}); throw error }
  finally {
    await writeFile(join(out, 'verification.json'), JSON.stringify({ checks, errors: b.errors, at: new Date().toISOString() }, null, 2))
    await b.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await rm(profile, { recursive: true, force: true })
  }
})

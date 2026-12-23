import test from 'node:test'
import assert from 'node:assert/strict'
import { access, mkdtemp, rm, mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { launchAcceptanceBrowser } from './host-web-browser.mjs'

const root = resolve(import.meta.dirname, '../..')
const chrome = process.env.ROVAI_BROWSER_PATH ?? (process.platform === 'darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  : process.platform === 'win32' ? join(process.env.PROGRAMFILES ?? 'C:\\Program Files', 'Google/Chrome/Application/chrome.exe') : '/usr/bin/google-chrome')

test('public message widths follow their own content and recover on resize/replacement', { timeout: 90_000 }, async t => {
  if (!await access(chrome).then(() => true, () => false)) { t.skip('Chrome not installed'); return }
  const temporary = await mkdtemp(join(tmpdir(), 'rovai-agent-message-width-'))
  let browser
  t.after(async () => { await browser?.close(); await rm(temporary, { recursive: true, force: true }) })
  await promisify(execFile)(process.execPath, ['scripts/fixtures/agent-message-width/build.mjs', join(temporary, 'page')], { cwd: root })
  const b = await launchAcceptanceBrowser({ executable: chrome, args: [
    '--headless=new', `--user-data-dir=${join(temporary, 'profile')}`, '--remote-debugging-port=0',
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    ...(process.platform === 'linux' ? ['--no-sandbox'] : []), 'about:blank'
  ] })
  browser = b
  const settle = () => b.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 100))))')
  const viewport = async width => { await b.send('Emulation.setDeviceMetricsOverride', { width, height: 920, deviceScaleFactor: 1, mobile: false }); await settle() }
  await b.send('Page.navigate', { url: pathToFileURL(join(temporary, 'page/index.html')).href })
  await b.wait('window.widthFixture && document.querySelector(".agent-message-content")?.style.getPropertyValue("--agent-message-artifact-width")')
  await viewport(2560)
  const read = () => b.evaluate(`(() => Object.fromEntries([...document.querySelectorAll('[data-fixture-id]')].map(row => {
    const bubble=row.querySelector('.agent-message-content'), p=row.querySelector('.safe-markdown p');
    const table=row.querySelector('.markdown-table-scroll'), pre=row.querySelector('pre');
    return [row.dataset.fixtureId,{ bubble:bubble.getBoundingClientRect().width, text:p.getBoundingClientRect().width,
      right:bubble.getBoundingClientRect().right, pane:row.closest('.timeline-scroll').getBoundingClientRect().right,
      tableScroll:table ? table.scrollWidth-table.clientWidth : 0, codeScroll:pre ? pre.scrollWidth-pre.clientWidth : 0,
      rowHeight:row.querySelector('tr')?.getBoundingClientRect().height ?? 0 }]
  })))()`)
  const assertTableTextFits = async () => {
    const overflow = await b.evaluate(`(() => [...document.querySelectorAll('[data-fixture-id="middle"] :is(th, td)')].flatMap((cell, index) => {
      const bounds = cell.getBoundingClientRect(), walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT), issues = [];
      while (walker.nextNode()) {
        if (!walker.currentNode.textContent.trim()) continue;
        const range = document.createRange(); range.selectNodeContents(walker.currentNode);
        for (const rect of range.getClientRects()) {
          if (rect.left < bounds.left - 1 || rect.right > bounds.right + 1) issues.push(index);
        }
      }
      return issues;
    }))()`)
    assert.deepEqual(overflow, [], 'table text must stay inside its own cell')
  }
  const change = async (scene, quoted = true) => {
    await b.evaluate(`widthFixture.setMiddle(${JSON.stringify(scene)}); widthFixture.setQuote(${quoted})`)
    await settle()
    const rows = await read()
    assert.ok(Math.abs(rows.middle.bubble - rows.middle.text - 26) < 1, `${scene}: text follows bubble`)
    assert.ok(rows.middle.right <= rows.middle.pane + 1, `${scene}: stays inside conversation`)
    assert.equal(rows.before.bubble, rows.after.bubble, `${scene}: siblings independent`)
    return rows.middle
  }
  const wide = (await read()).middle
  assert.equal(wide.text, 764)
  const quoted = await change('prose')
  assert.equal(quoted.bubble, wide.bubble)
  assert.equal((await change('smallTable')).bubble, wide.bubble)
  assert.equal((await change('shortCode')).bubble, wide.bubble)
  const table = await change('wideTable')
  assert.ok(table.text > 764)
  assert.ok(table.text <= 930)
  await b.evaluate('widthFixture.setAttachments(true)')
  assert.equal((await change('wideTable')).bubble, table.bubble, 'attachments cannot reapply the old prose clamp')
  assert.equal((await change('prose')).text, 764)
  await b.evaluate('widthFixture.setAttachments(false)')
  const huge = await change('hugeTable')
  assert.ok(huge.text <= 930)
  assert.equal(huge.tableScroll, 0, 'long tokens wrap instead of forcing a wider table')
  assert.ok(await b.evaluate(`(() => {
    const cell = document.querySelector('[data-fixture-id="middle"] tbody td:last-child'), range = document.createRange();
    range.selectNodeContents(cell);
    return new Set([...range.getClientRects()].map(rect => rect.top)).size > 1;
  })()`), 'the continuous identifier uses multiple lines')
  await assertTableTextFits()
  const code = await change('longCode')
  assert.equal(code.text, 930)
  assert.ok(code.codeScroll > 0)
  // A preview can narrow the conversation while the window still allows wider code.
  for (const pane of [965, 420]) {
    await b.evaluate(`document.documentElement.style.setProperty("--fixture-pane-width", "${pane}px")`)
    assert.ok((await change('longCode')).codeScroll > 0)
    assert.equal(await b.evaluate(`(() => {
      const list = document.querySelector('.camp-timeline')
      return list.scrollWidth - list.clientWidth
    })()`), 0, `${pane}px: long code scrolls inside its bubble`)
  }
  await b.evaluate('document.documentElement.style.removeProperty("--fixture-pane-width")')
  assert.equal((await change('shortCode')).bubble, wide.bubble, 'wide code replacement shrinks')
  assert.equal((await change('smallTable')).bubble, wide.bubble, 'wide table replacement shrinks')
  assert.ok((await change('short')).bubble < 300, 'quote cannot stretch a short response')
  await b.evaluate('widthFixture.setMention(true)')
  assert.equal((await change('prose')).text, 764, 'structured-message bubble follows same policy')
  await viewport(1440)
  const compact = await change('prose')
  assert.ok(compact.text > 600 && compact.text < 650)
  await viewport(2560)
  assert.equal((await change('prose')).text, 764)
  await viewport(1440)
  assert.equal((await change('prose')).text, compact.text)
  await viewport(1040)
  await change('hugeTable')
  await b.evaluate('document.documentElement.style.setProperty("--fixture-pane-width", "420px")')
  const narrow = await change('wideTable')
  assert.ok(narrow.tableScroll > 0)
  assert.ok(narrow.rowHeight < 60)
  await b.evaluate('document.documentElement.dataset.theme="night"; document.documentElement.style.setProperty("--chat-font-size", "16px")')
  await change('longCode')
  await b.evaluate('document.documentElement.style.removeProperty("--fixture-pane-width"); document.documentElement.style.removeProperty("--chat-font-size")')
  await viewport(2560)
  await change('wideTable')
  if (process.env.ROVAI_MESSAGE_WIDTH_EVIDENCE) {
    await mkdir(process.env.ROVAI_MESSAGE_WIDTH_EVIDENCE, { recursive: true })
    await b.capture(join(process.env.ROVAI_MESSAGE_WIDTH_EVIDENCE, 'night-wide.png'))
    await b.evaluate('document.documentElement.dataset.theme="day"')
    await settle()
    await b.capture(join(process.env.ROVAI_MESSAGE_WIDTH_EVIDENCE, 'day-wide.png'))
  }
  // Long URL segments wrap inside their cells without painting over a neighbor.
  for (const theme of ['day', 'night', 'horizon', 'classic-red', 'ember']) {
    await b.evaluate(`document.documentElement.dataset.themeId=${JSON.stringify(theme)}; document.documentElement.dataset.theme=${JSON.stringify(['night', 'ember'].includes(theme) ? 'night' : 'day')}`)
    for (const width of [1040, 1440, 2560]) {
      await viewport(width)
      const address = await change('addressTable', false)
      assert.equal(address.tableScroll, 0, 'three-column address tables fit a desktop reading area')
      await assertTableTextFits()
    }
  }
  await b.evaluate('document.documentElement.style.setProperty("--fixture-pane-width", "420px")')
  assert.ok((await change('addressTable', false)).tableScroll > 0, 'narrow panes scroll the complete table')
  await assertTableTextFits()
  await b.evaluate('document.documentElement.style.removeProperty("--fixture-pane-width"); document.documentElement.style.zoom="2"')
  await viewport(1040)
  await settle()
  await assertTableTextFits()
  await b.evaluate('document.documentElement.style.zoom="1"')
  await viewport(1440)
  for (const theme of ['day', 'night']) {
    await b.evaluate(`document.documentElement.dataset.themeId=${JSON.stringify(theme)}; document.documentElement.dataset.theme=${JSON.stringify(theme)}`)
    await settle()
    if (process.env.ROVAI_MESSAGE_WIDTH_EVIDENCE) await b.capture(join(process.env.ROVAI_MESSAGE_WIDTH_EVIDENCE, `${theme}-address.png`))
  }
  assert.deepEqual(b.errors, [])
})

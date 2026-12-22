import assert from 'node:assert/strict'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchAcceptanceBrowser } from './host-web-browser.mjs'

export async function verifyDesktopThreadHeader(root, executable) {
  const browser = await launchAcceptanceBrowser({ executable, args: ['--headless=new', '--no-first-run',
    '--disable-background-networking', '--remote-debugging-port=0', '--user-data-dir=' + join(root, 'profile'),
    ...(process.platform === 'linux' ? ['--no-sandbox'] : []), 'about:blank'] })
  const resize = width => browser.send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: false })
  const click = selector => browser.click('document.querySelector(' + JSON.stringify('.camp-topbar ' + selector) + ')')
  const preview = '.file-preview-toggle[aria-controls="file-preview-pane"]'
  const directory = '.project-files-fixed-controls .project-files-toggle'
  const check = async (state, expectedPadding, taskCount = null) => {
    const result = await browser.evaluate(`(() => {
      const bar = document.querySelector('.camp-topbar')
      const tabs = bar.querySelector('.file-preview-tabs')
      const track = tabs || bar.querySelector('.topbar-conversation-context')
      const buttons = [...bar.querySelectorAll('.file-preview-toggle-group button, .project-files-fixed-controls button')]
      const count = bar.querySelector('[data-detail-slot="tasks"] small')
      const targets = tabs || !count ? buttons : [count, ...buttons]
      const covered = targets.filter(el => {
        const r = el.getBoundingClientRect()
        return !r.width || !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      }).map(el => el === count ? 'task count' : el.ariaLabel || el.className)
      const boxes = targets.map(el => el.getBoundingClientRect()).sort((a, b) => a.left - b.left)
      return { covered, overlap: boxes.some((r, i) => i > 0 && boxes[i - 1].right > r.left),
        taskCount: tabs ? null : count?.textContent,
        padding: parseFloat(getComputedStyle(track).paddingRight) }
    })()`)
    assert.deepEqual(result, { covered: [], overlap: false, taskCount, padding: expectedPadding }, state)
  }
  try {
    for (const files of [true, false]) {
      const url = pathToFileURL(join(root, 'rovai-teammate-presence.html'))
      url.search = 'pure=1&oneOnOne&scenario=stopped_followup&stage=2&' + (files ? 'projectFiles' : 'quickStart')
      await resize(1280)
      await browser.send('Page.navigate', { url: url.href })
      await browser.wait('location.href===' + JSON.stringify(url.href) + ' && !!document.querySelector(".camp-topbar .one-on-one-invite-entry") && !!document.querySelector(".camp-topbar [data-detail-slot=tasks] small")')
      assert.equal(await browser.evaluate('!!document.querySelector(".camp-topbar.has-project-files")'), files)
      await check('closed preview at 1280px', files ? 130 : 94, '1')
      await click(preview)
      await browser.wait('!!document.querySelector(".camp-topbar .file-preview-expand-toggle")')
      await check('split preview at 1280px', files ? 208 : 184)
      await click('.file-preview-expand-toggle')
      await browser.wait('!!document.querySelector(".camp-topbar.file-preview-expanded")')
      await click('.file-preview-expand-toggle')
      await resize(860)
      await browser.wait('!!document.querySelector(".camp-topbar.file-preview-compact .file-preview-find-trigger")')
      await check('compact preview at 860px', files ? 172 : 184)
      await resize(1600)
      await browser.wait('!!document.querySelector(".camp-topbar .file-preview-expand-toggle")')
      if (files) {
        await click(directory)
        await browser.wait('!!document.querySelector(".camp-topbar.project-files-inline")')
        await check('inline directory has its own column', 98)
        await click(directory)
        await browser.wait('!document.querySelector(".camp-topbar.project-files-inline")')
      }
      await check('split preview at 1600px', files ? 208 : 184)
      await browser.evaluate('__presence.upgradeThread()')
      await browser.wait('!document.querySelector(".camp-topbar .one-on-one-invite-entry, .camp-topbar[data-thread-upgraded]")')
      await check('group preview after upgrade', files ? 172 : 148)
      await click(preview)
      await browser.wait('!document.querySelector(".camp-topbar.has-file-preview")')
      await check('group header after upgrade', files ? 94 : 58, '1')
    }
    assert.deepEqual(browser.errors, [])
  } finally {
    await browser.close()
  }
}

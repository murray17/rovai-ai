const assert = require('node:assert/strict')

module.exports = async function projectArchive({ run, waitFor: waitForExpression, click }) {
  const waitFor = (expression, message) => waitForExpression(`Boolean(${expression})`, message)
  const qa = 'window.missionQA'
  const chat = 'fixture-project-camp-0'
  const chatRow = `[data-thread-id="${chat}"] .camp-nav-open`
  const archiveItem = '.sidebar-action-menu [role=menuitem]:has([data-navigation-icon=archive])'
  const dialog = '.camp-action-dialog'
  const confirm = dialog + ' .conversation-primary-button'
  const find = selector => `document.querySelector(${JSON.stringify(selector)})`
  const calls = method => `${qa}.calls.filter(call => call.method === ${JSON.stringify(method)})`
  const writes = calls('threads.archive.project')
  const openMenu = async (project = 'rovai-ai') => {
    await click(`[data-sidebar-menu-target="project:directory:/workspace/${project}"]`)
    await waitFor(find(archiveItem), 'Project archive menu item missing')
  }
  const openConfirmation = async () => {
    await openMenu()
    await click(archiveItem)
    await waitFor(find(confirm), 'Confirmation did not open')
  }
  const toast = label => waitFor(`document.querySelector('.app-toast-message')?.textContent === ${JSON.stringify(label)}`, label)

  await waitFor(find(chatRow), 'Project chat did not load')
  await openMenu('sample-1')
  assert.equal(await run(find(archiveItem) + ".getAttribute('aria-disabled')"), 'true')
  await run("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))")
  await waitFor('!' + find(archiveItem), 'Menu did not dismiss')
  await click(chatRow)
  await waitFor("document.getElementById('camp-message')?.isContentEditable", 'Chat editor did not open')
  await run("document.getElementById('camp-message').focus(); document.execCommand('insertText', false, '归档前的草稿')")
  await openConfirmation()
  assert.match(await run(find(dialog) + '.innerText'), /归档“rovai-ai”中的会话？/)
  assert.match(await run(find(dialog) + '.innerText'), /将归档 1 个会话。/)
  assert.equal(await run('document.activeElement.textContent'), '取消')
  assert.equal(await run(calls('threads.archive.projectCount') + '.length'), 1)
  await click(dialog + ' .quiet-button')
  await waitFor('!' + find(dialog), 'Cancel did not dismiss')
  assert.equal(await run(writes + '.length'), 0)

  await openConfirmation()
  await run(`window.originalDraftWrite = Storage.prototype.setItem
    Storage.prototype.setItem = function(key, value) {
      if (key === 'rovai.camp-composer-draft.v1:${chat}') {
        window.blockedDraftSave = true
        throw new Error('fixture draft save failed')
      }
      return window.originalDraftWrite.call(this, key, value)
    }; void 0`)
  await click(confirm)
  await waitFor(`window.blockedDraftSave && ${find(confirm)}?.disabled === false`, 'Failed leave must keep confirmation available')
  assert.equal(await run(writes + '.length'), 0)
  await run(`Storage.prototype.setItem = window.originalDraftWrite; ${qa}.holdProjectArchive()`)
  await click(confirm)
  await waitFor(writes + '.length === 1', 'Archive command did not reach transport')
  assert.equal(await run(writes + '[0].savedDraft'), '归档前的草稿')
  assert.equal(await run(`[...document.querySelectorAll('${dialog} button')].every(button => button.disabled)`), true)
  assert.equal(await run(find(confirm) + ".getAttribute('aria-busy')"), 'true')
  assert.equal(await run("!!document.getElementById('camp-message')"), true)
  await run(qa + '.releaseProjectArchive()')
  await toast('已归档 1 个会话')
  assert.equal(await run("!!document.querySelector('.app-toast:not(.is-success) .app-toast-glyph .navigation-icon')"), true)
  await waitFor('!' + find(dialog) + ' && !' + find(chatRow), 'Archive did not remove the chat')
  assert.equal(await run("!!document.querySelector('.compose-content')"), true)
  await click('.app-toast-action:nth-of-type(1)')
  await toast('已取消归档')
  assert.equal(await run("!!document.querySelector('.app-toast.is-success .app-toast-glyph svg circle + path')"), true)
  assert.deepEqual(await run(calls('threads.unarchive.batch') + '[0].p.command.threadIds'), [chat])

  // Warm the cache, leave the chat, and receive the same all-scope event from another client.
  await waitFor(find(chatRow), 'Undo did not restore the chat')
  await click(chatRow)
  await waitFor("document.getElementById('camp-message')?.isContentEditable", 'Restored chat did not reopen')
  await run(qa + ".openPage({ kind: 'missions' })")
  await run(qa + '.setProjectChatArchived(true)')
  await waitFor('!' + find(chatRow), 'External invalidation did not refresh navigation')
  const opens = qa + ".calls.filter(call => ['threads.open', 'threads.enter'].includes(call.method)).length"
  const before = await run(opens)
  await run(`${qa}.holdThreadOpen(); void ${qa}.openStoredLink('${chat}')`)
  await waitFor(`${opens} > ${before}`, 'History did not re-read the archived chat')
  assert.equal(await run("!!document.getElementById('camp-message')"), false)
  await run(qa + '.releaseThreadOpen()')
  await waitFor(find('.compose-content'), 'Archived link did not return to new conversation')
  await openMenu()
  await click(archiveItem)
  await toast('没有可归档的会话')
  assert.equal(await run('!!' + find(dialog)), false)
  assert.equal(await run(writes + '.length'), 1)

  await run(qa + '.setProjectChatArchived(false)')
  await openConfirmation()
  await run(qa + '.setProjectChatArchived(true)')
  await click(confirm)
  await waitFor(writes + '.length === 2 && !' + find(dialog), 'An empty receipt did not finish the action')
  assert.equal(await run("document.querySelector('.app-toast-message')?.textContent === '已归档 1 个会话'"), false)

  await run(qa + '.setProjectChatArchived(false)')
  await openConfirmation()
  await run(qa + ".failNextArchive('transport')")
  await click(confirm)
  await toast('归档失败：fixture connection lost')
  assert.equal(await run(find(confirm) + '.disabled'), false)
  assert.equal(await run('!!' + find(chatRow)), true)
  await click(confirm)
  await toast('已归档 1 个会话')
  await waitFor('!' + find(dialog), 'Confirmation did not finish closing before View')
  await click('.app-toast-action:nth-of-type(2)')
  await waitFor(find('.archive-row'), 'View did not open archive settings')
  assert.equal(await run(find('#archive-tab-chat') + ".getAttribute('aria-selected')"), 'true')
  assert.match(await run(find('.archive-filters .mission-filter') + '.textContent'), /rovai-ai/)
  await run(qa + ".openPage({ kind: 'missions' })")
  await waitFor('!' + find('.archive-settings'), 'Archive settings did not close')
  await run(qa + ".openPage({ kind: 'settings', section: 'archive' })")
  await waitFor(find('.archive-row'), 'History did not reopen archive settings')
  assert.equal(await run('!!' + find('.archive-filters .mission-clear-filters')), false)
  return ['registered menus', 'count before confirmation', 'leave before commit', 'receipt undo',
    'external archive clears warm visits', 'one-visit project filter']
}

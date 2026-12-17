const assert = require('node:assert/strict')
const { mkdirSync, writeFileSync } = require('node:fs')
const { dirname, isAbsolute, join } = require('node:path')
const { app, BrowserWindow } = require('electron')
const [renderer, userData] = process.argv.slice(2)
assert(isAbsolute(renderer) && isAbsolute(userData))
mkdirSync(userData, { recursive: true })
app.setPath('userData', userData)
app.setPath('sessionData', join(userData, 'session'))
let stage = 'startup', window
const makeWindow = () => new BrowserWindow({ show: process.platform === 'linux', width: 1440, height: 920, useContentSize: true,
  webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false } })
app.whenReady().then(async () => {
  window = makeWindow()
  const run = expression => window.webContents.executeJavaScript(expression, true)
  const wait = async expression => {
    const until = Date.now() + 10_000
    while (Date.now() < until) { if (await run(expression)) return; await new Promise(resolve => setTimeout(resolve, 30)) }
    throw new Error(`Timed out at ${stage}: ${expression}`)
  }
  const settle = () => new Promise(resolve => setTimeout(resolve, 180))
  const click = async selector => {
    const point = await run(`(() => { const e=document.querySelector(${JSON.stringify(selector)}); if(!e) throw new Error('Missing '+${JSON.stringify(selector)}); const r=e.getBoundingClientRect(); return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)} })()`)
    window.webContents.sendInputEvent({type:'mouseMove',...point})
    for (const type of ['mouseDown', 'mouseUp']) window.webContents.sendInputEvent({type,...point,button:'left',clickCount:1})
    await settle()
  }
  const type = async text => {
    await wait('document.querySelector(".structured-mention-editor")?.getAttribute("contenteditable") === "true"')
    await click('.structured-mention-editor')
    for (const type of ['keyDown', 'keyUp']) window.webContents.sendInputEvent({type,keyCode:'a',modifiers:[process.platform === 'darwin' ? 'meta' : 'control']})
    await settle()
    for (const type of ['keyDown', 'keyUp']) window.webContents.sendInputEvent({type,keyCode:'Backspace'})
    await settle()
    if (text) await window.webContents.insertText(text)
    await settle()
  }
  if (process.argv[4] === 'group' || process.argv[4] === 'one_on_one') {
    await require('./quote-send.cjs')({ window, renderer, run, wait, click, shape: process.argv[4] })
    app.exit(0)
    return
  }
  if (process.argv[4] === 'default-undo') {
    await require('./default-undo.cjs')({ window, renderer, run, wait, click })
    app.exit(0)
    return
  }
  const open = id => click(`[data-thread-id="${id}"] .camp-nav-open`)
  const openFromProfile = async (agentId = 'review-member-0') => {
    await click('.rail-button[aria-label="队员"]')
    await wait(`!!document.querySelector('[data-member-select="${agentId}"]')`)
    await click(`[data-member-select="${agentId}"]`)
    const name = await run(`window.memberCreationQA.profiles.find(agent => agent.agentId === ${JSON.stringify(agentId)}).displayName`)
    const action = `.member-profile-tools button[aria-label=${JSON.stringify('发消息给' + name)}]`
    await wait(`document.querySelector(${JSON.stringify(action)})?.getBoundingClientRect().width > 0`)
    await click(action)
  }
  const input = 'document.querySelector(".structured-mention-editor")?.innerText.trim()'
  const editorId = "document.querySelector('#camp-message')?.dataset.threadId"
  const focused = "document.activeElement?.matches('#camp-message[contenteditable=true]')"
  const verifyNewDraft = async (agentId, projectPath, previousIds) => {
    await wait(`${focused} && !!${editorId} && !${JSON.stringify(previousIds)}.includes(${editorId})`)
    const id = await run(editorId)
    const { thread, members } = await run(`window.memberCreationQA.threads.get(${JSON.stringify(id)})`)
    assert.equal(thread.activationState, 'pending')
    assert.equal(thread.projectBindingKind, projectPath ? 'directory' : 'quick_chat')
    assert.equal(thread.projectPath, projectPath ?? '')
    assert.equal(thread.defaultLeadAgentId, agentId)
    assert.deepEqual(members.map(member => member.agentId), [agentId])
    assert.equal(await run(input), '')
    assert.equal(await run("document.querySelectorAll('#camp-message [data-composer-atom]').length"), 0)
    return id
  }
  await window.loadFile(renderer, { query: { flow: 'pending' } })
  await wait('!!document.querySelector(".rail-button[aria-label=新对话]")')
  for (const [destination, enter, leave] of [
    ['settings', '.sidebar-settings-main', '.settings-sidebar-back'],
    ['members', '.rail-button[aria-label="队员"]', 'button[aria-label="后退"]']
  ]) {
    stage = `empty draft → ${destination} → home`
    await click('.rail-button[aria-label="新对话"]')
    await wait(`${input} === ''`)
    const dismissed = await run('[...window.memberCreationQA.threads.keys()].at(-1)')
    assert.ok(dismissed)
    await click(enter)
    await wait(`!window.memberCreationQA.threads.has(${JSON.stringify(dismissed)})`)
    await click(leave)
    await wait('!!document.querySelector(".quick-chat-workspace")')
    assert.ok(await run(`window.memberCreationQA.calls.some(call => call.method === 'threads.enter' && call.params.command.threadId === ${JSON.stringify(dismissed)})`))
    assert.equal(await run('document.querySelectorAll(".app-toast, .settings-sidebar-back").length'), 0)
  }
  const newChat = '.rail-button[aria-label="新对话"]'
  const lead = await run('window.memberCreationQA.profiles[0]')
  const teammate = await run('window.memberCreationQA.profiles[1]')
  const presence = id => `window.memberCreationQA.pendingPresence.has(${JSON.stringify(id)})`
  const saved = id => `JSON.parse(localStorage.getItem(${JSON.stringify('rovai.camp-composer-draft.v1:' + id)}))`
  const row = id => `.camp-nav-row[data-thread-id="${id}"]`
  const at = id => `${editorId} === ${JSON.stringify(id)}`
  const opens = id => run(`window.memberCreationQA.calls.filter(c => ['threads.open','threads.enter'].includes(c.method) && (c.params.command ?? c.params).threadId === ${JSON.stringify(id)}).length`)

  stage = 'repeated new conversation focuses the meaningful draft'
  await click(newChat)
  await wait(focused)
  const first = await run(editorId)
  await type('第一份未发送草稿')
  await wait(presence(first))
  const reads = await opens(first)
  await click(newChat)
  await wait(`${at(first)} && ${input} === '第一份未发送草稿' && ${focused}`)
  assert.equal(await opens(first), reads)
  assert.equal(await run('document.querySelectorAll(".camp-nav-row").length'), 0)

  stage = 'untouched AI prefill yields to the existing quick chat draft'
  await click('.rail-button[aria-label="队员"]')
  await click('.member-add-split > button:first-child')
  await wait(`${editorId} && !(${at(first)}) && ${input}.includes('帮我添加')`)
  const prefill = await run(editorId)
  await click(newChat)
  await wait(`${at(first)} && !window.memberCreationQA.threads.has(${JSON.stringify(prefill)})`)
  const second = await run(`window.memberCreationQA.seedOlderDraft(${JSON.stringify(first)})`)
  await run('window.memberCreationQA.checkpoint()')

  stage = 'two historical drafts are recovered in edit order across reload'
  await window.loadFile(renderer, { query: { flow: 'pending' } })
  await wait('!!document.querySelector(".rail-button[aria-label=新对话]")')
  await click(newChat)
  await wait(`${at(first)} && ${input} === '第一份未发送草稿'`)
  stage = 'rejected first send retains input'
  await run('window.memberCreationQA.rejectSend()')
  await click('.composer-primary-action.is-send')
  await wait('!!document.querySelector(".app-toast")')
  await click('.app-toast .icon-button')
  await wait('!document.querySelector(".composer-primary-action.is-send").disabled')
  assert.equal(await run(input), '第一份未发送草稿')
  assert.equal(await run('window.memberCreationQA.pendingPresence.size'), 2)
  stage = 'accepted first send reveals the active row and makes the older draft recoverable'
  await click('.composer-primary-action.is-send')
  await wait(`!(${presence(first)}) && !!document.querySelector(${JSON.stringify(row(first))})`)
  const section = '.navigation-projects .navigation-section-toggle'
  await click(section)
  await wait(`document.querySelector('${section}').getAttribute('aria-expanded') === 'false'`)
  await click(newChat)
  await wait(`${at(second)} && ${input}.includes('更早的草稿') && ${focused}`)
  assert.equal(await run(`document.querySelector('${section}').getAttribute('aria-expanded')`), 'false')
  await click(section)
  await wait(`!!document.querySelector(${JSON.stringify(row(first))})`)
  assert.equal(await run(`!!document.querySelector(${JSON.stringify(row(second))})`), false)

  stage = 'team reuses the draft and its member card changes the roster in place'
  await click('.rail-button[aria-label="团队"]')
  await wait('!!document.querySelector(".team-list-row")')
  await click('.team-list-row[title="团队甲"]')
  await click('.team-start-button')
  await wait(`${at(second)} && ${saved(second)}?.pendingRoster?.team?.teamId === 'team-0'`)
  const teamRoster = await run(`${saved(second)}.pendingRoster`)
  assert.deepEqual(teamRoster.memberAgentIds, [lead.agentId, teammate.agentId])
  assert.equal(teamRoster.defaultLeadAgentId, lead.agentId)
  assert.equal(teamRoster.team.expectedVersion, 1)
  const teamReads = await opens(second)
  await click('#camp-message [data-composer-atom]')
  const cardAction = '.mention-profile-popover.is-positioned .identity-card-message'
  await wait(`!!document.querySelector('${cardAction}')`)
  await click(cardAction)
  await wait(`${at(second)} && ${saved(second)}.pendingRoster.memberAgentIds.length === 1 && ${focused}`)
  assert.deepEqual(await run(`${saved(second)}.pendingRoster.memberAgentIds`), [lead.agentId])
  assert.equal(await opens(second), teamReads)
  const original = await run(saved(second))

  stage = 'cached target read failure preserves the profile page and the saved recipients'
  await run(`window.memberCreationQA.failOpen(${JSON.stringify(second)})`)
  await openFromProfile(teammate.agentId)
  await wait('!!document.querySelector(".app-toast")')
  assert.ok(await run('!!document.querySelector(".member-profile-tools") && !document.querySelector("#camp-message")'))
  assert.deepEqual(await run(`${saved(second)}.pendingRoster.memberAgentIds`), [lead.agentId])
  await click('.app-toast .icon-button')
  await run('window.memberCreationQA.failOpen(null)')
  // An older default roster can still contain an already typed mention.
  await run(`(() => { const key = ${JSON.stringify('rovai.camp-composer-draft.v1:' + second)};
    const draft = JSON.parse(localStorage.getItem(key)); draft.pendingRoster.explicit = false;
    localStorage.setItem(key, JSON.stringify(draft)); })()`)

  stage = 'profile retarget preserves the old mention and offers to add its recipient'
  await click(`.member-profile-tools button[aria-label="发消息给${teammate.displayName}"]`)
  await wait(`${at(second)} && ${focused} && ${saved(second)}.pendingRoster.defaultLeadAgentId === ${JSON.stringify(teammate.agentId)}`)
  const retargeted = await run(saved(second))
  for (const field of ['content', 'attachments', 'quotes', 'replyIntent']) assert.deepEqual(retargeted[field], original[field])
  assert.equal(retargeted.attachments[0].displayName, 'draft.txt')
  assert.equal(retargeted.quotes[0].text, '保留的引用')
  assert.deepEqual(await run(`${saved(second)}.pendingRoster.memberAgentIds`), [teammate.agentId])
  await wait(`document.querySelector('.pending-composer-notice span')?.textContent === ${JSON.stringify(lead.displayName + '还没加入这次对话。请加入，或删除对该队员的提及。')}`)
  assert.equal(await run('document.querySelector(".pending-composer-notice button").textContent'), '加入对话')
  assert.equal(await run('document.querySelector(".composer-primary-action.is-send").disabled'), true)
  await run('window.memberCreationQA.checkpoint()')

  stage = 'window recreation retains the manually selected recipient'
  const previous = window
  window = makeWindow()
  await window.loadFile(renderer, { query: { flow: 'pending' } })
  previous.destroy()
  await wait('!!document.querySelector(".rail-button[aria-label=新对话]")')
  await click(newChat)
  await wait(`${at(second)} && ${input}.includes('更早的草稿') && !!document.querySelector('.pending-composer-notice button')`)
  assert.equal(await run('document.querySelector(".conversation-people-name").textContent'), teammate.displayName)
  assert.ok((await run('document.querySelector(".pending-composer-notice").textContent')).includes(lead.displayName))
  writeFileSync(join(dirname(userData), 'pending-draft-day.png'), (await window.webContents.capturePage()).toPNG())
  window.setContentSize(1040, 700)
  await run('window.memberCreationQA.theme("night")')
  await settle()
  assert.equal(await run('document.documentElement.scrollWidth > innerWidth'), false)
  writeFileSync(join(dirname(userData), 'pending-draft-night.png'), (await window.webContents.capturePage()).toPNG())
  stage = 'the existing add action resolves the removed mention'
  await click('.pending-composer-notice button')
  await wait('!document.querySelector(".composer-primary-action.is-send").disabled')
  stage = 'clearing input drops the draft on leave'
  await type('')
  assert.ok(await run(presence(second)))
  await click('.message-quotes-trigger')
  await wait('!!document.querySelector(".message-quote-remove")')
  await click('.message-quote-remove')
  await click('.attachment-remove')
  await wait(`!(${presence(second)})`)
  await click('.rail-button[aria-label="队员"]')
  await wait(`!window.memberCreationQA.threads.has(${JSON.stringify(second)})`)
  await openFromProfile()
  const quickDraft = await verifyNewDraft(lead.agentId, null, [first, second])
  await type('快速对话草稿')
  await wait(presence(quickDraft))
  stage = 'a member card in a project creates a blank draft there even with a matching quick-chat draft'
  await run('window.memberCreationQA.checkpoint()')
  await window.loadFile(renderer, { query: { flow: 'pending', projectGroup: '1' } })
  const group = await run("Array.from(window.memberCreationQA.threads.values()).find(({thread}) => thread.projectBindingKind === 'directory').thread")
  const clickMemberCard = async () => {
    const author = `.message-author-avatar-trigger[data-agent-id="${lead.agentId}"]`
    await wait(`!!document.querySelector(${JSON.stringify(author)})`)
    await click(author)
    const action = '.mention-profile-popover.is-positioned .identity-card-message'
    await wait(`!!document.querySelector(${JSON.stringify(action)})`)
    await click(action)
  }
  const openFromCard = async () => { await open(group.id); await clickMemberCard() }
  await wait(`!!document.querySelector('[data-thread-id="${group.id}"] .camp-nav-open')`)
  await openFromCard()
  const projectDraft = await verifyNewDraft(lead.agentId, group.projectPath, [group.id, first, second, quickDraft])
  await window.webContents.insertText('项目里的单人草稿')
  await wait(`${input} === '项目里的单人草稿' && ${presence(projectDraft)}`)
  stage = 'card and profile both reopen the project draft with editable focus and intact content'
  const projectEntry = () => run(`document.querySelector('.group-create-button[aria-label="在“rovai-workspace”中新建对话"]').click()`)
  for (const enter of [projectEntry, openFromCard, openFromProfile]) {
    await enter()
    await wait(`${editorId} === ${JSON.stringify(projectDraft)} && ${input} === '项目里的单人草稿' && ${focused}`)
    assert.equal(await run("document.querySelectorAll('#camp-message [data-composer-atom]').length"), 0)
  }
  stage = 'a source composer save failure preserves the source and target'
  await openFromProfile(teammate.agentId)
  await wait(`${at(projectDraft)} && ${saved(projectDraft)}.pendingRoster.defaultLeadAgentId === ${JSON.stringify(teammate.agentId)}`)
  const targetBefore = await run(saved(projectDraft))
  await open(group.id)
  await wait(at(group.id))
  await run(`(() => {
    const originalSet = Storage.prototype.setItem;
    const sourceKey = ${JSON.stringify('rovai.camp-composer-draft.v1:' + group.id)};
    window.memberCreationQA.failedSourceWrites = 0;
    Storage.prototype.setItem = function(key, value) {
      if (key === sourceKey) {
        window.memberCreationQA.failedSourceWrites++;
        throw new Error('Fixture source draft save failed');
      }
      return originalSet.call(this, key, value);
    };
    window.memberCreationQA.restoreWrites = () => { Storage.prototype.setItem = originalSet; };
  })()`)
  await type('来源页尚未保存')
  const readsBeforeLeave = await opens(projectDraft)
  await clickMemberCard()
  await wait('window.memberCreationQA.failedSourceWrites > 0')
  assert.equal(await run(editorId), group.id)
  assert.equal(await run(input), '来源页尚未保存')
  assert.deepEqual(await run(saved(projectDraft)), targetBefore)
  assert.equal(await opens(projectDraft), readsBeforeLeave)
  await run('window.memberCreationQA.restoreWrites()')
  await type('')
  stage = 'first send applies the changed roster to the original Thread'
  await openFromProfile(teammate.agentId)
  await wait(`${at(projectDraft)} && !document.querySelector('.composer-primary-action.is-send').disabled`)
  await click('.composer-primary-action.is-send')
  await wait(`window.memberCreationQA.threads.get(${JSON.stringify(projectDraft)}).thread.activationState === 'active'`)
  assert.deepEqual(await run(`window.memberCreationQA.threads.get(${JSON.stringify(projectDraft)}).members.map(member => member.agentId)`), [teammate.agentId])
  await open(first)
  await openFromProfile()

  await wait(`${editorId} === ${JSON.stringify(quickDraft)} && ${input} === '快速对话草稿' && ${focused}`)
  assert.deepEqual(await run('window.memberCreationQA.errors'), [])
  stage = 'unconfigured member profile opens a draft and explains how to send'
  await run('window.memberCreationQA.checkpoint()')
  await window.loadFile(renderer, { query: { flow: 'pending', unconfigured: '1' } })
  await wait('!!document.querySelector(".rail-button[aria-label=新对话]")')
  await openFromProfile(teammate.agentId)
  await wait(`document.querySelector('.pending-composer-notice')?.textContent.includes(${JSON.stringify(teammate.displayName + '还没配置智能体')})`)
  await wait(focused)
  await type('写好后再配置')
  assert.equal(await run('document.querySelector(".pending-composer-notice button").textContent'), '配置智能体')
  assert.equal(await run('document.querySelector(".composer-primary-action.is-send").disabled'), true)
  assert.equal(await run(input), '写好后再配置')
  console.log(JSON.stringify({ok:true,cases:['blank discard and history', 'single draft and focus', 'AI prefill yields to quick chat draft', 'historical drafts recovered in edit order', 'first send failure and success', 'hidden row and collapsed group', 'team reuse and in-place member card', 'cached open and source save failures', 'mention retained and recipient added explicitly', 'window recreation and clear', 'project and quick chat isolation', 'unconfigured member', 'day/night layout']}))
  app.exit(0)
}).catch(async error => { console.error(stage, error); if (window && !window.isDestroyed()) console.error(await window.webContents.executeJavaScript('JSON.stringify({calls:window.memberCreationQA.calls.slice(-20), presence:[...window.memberCreationQA.pendingPresence], errors:window.memberCreationQA.errors, focus:document.activeElement?.outerHTML.slice(0,200), id:document.querySelector("#camp-message")?.dataset.threadId, roster:JSON.parse(localStorage.getItem("rovai.camp-composer-draft.v1:"+document.querySelector("#camp-message")?.dataset.threadId))?.pendingRoster, input:document.querySelector(".structured-mention-editor")?.innerText, rows:document.querySelectorAll(".camp-nav-row").length, alerts:[...document.querySelectorAll("[role=alert]")].map(e=>e.innerText)})')); app.exit(1) })

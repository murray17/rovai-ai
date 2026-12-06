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
  stage = 'empty one-click stays hidden'
  await click('.rail-button[aria-label="新对话"]')
  await wait('!!document.querySelector(".structured-mention-editor")')
  assert.equal(await run('document.querySelectorAll(".camp-draft-badge").length'), 0)
  const first = await run('[...window.memberCreationQA.threads.keys()].at(-1)')
  await type('第一份未发送草稿')
  await wait('document.querySelectorAll(".camp-draft-badge").length === 1')
  stage = 'independent drafts in the same group'
  await click('.rail-button[aria-label="新对话"]')
  await wait(`${input} === ''`)
  const second = await run('[...window.memberCreationQA.threads.keys()].at(-1)')
  assert.notEqual(first, second)
  await type('第二份未发送草稿')
  await wait('document.querySelectorAll(".camp-draft-badge").length === 2')
  stage = 'profile reuses the most recently edited solo draft'
  await openFromProfile()
  await wait(`${input} === '第二份未发送草稿'`)
  await open(first)
  await wait(`${input} === '第一份未发送草稿'`)
  stage = 'Renderer refresh restores drafts'
  await run('window.memberCreationQA.checkpoint()')
  await window.loadFile(renderer, { query: { flow: 'pending' } })
  await wait('document.querySelectorAll(".camp-draft-badge").length === 2')
  await open(first)
  await wait(`${input} === '第一份未发送草稿'`)
  stage = 'rejected first send retains input'
  await run('window.memberCreationQA.rejectSend()')
  await click('.composer-primary-action.is-send')
  await wait('!!document.querySelector(".app-toast")')
  await click('.app-toast .icon-button')
  await wait('!document.querySelector(".composer-primary-action.is-send").disabled')
  assert.equal(await run(input), '第一份未发送草稿')
  assert.equal(await run('document.querySelectorAll(".camp-draft-badge").length'), 2)
  stage = 'accepted first send clears sent snapshot'
  await click('.composer-primary-action.is-send')
  await wait('document.querySelectorAll(".camp-draft-badge").length === 1')
  await wait(`${input} === ''`)
  stage = 'profile reopens the unsent draft when an active one-on-one also exists'
  const lead = await run('window.memberCreationQA.profiles[0]')
  assert.equal(await run(`window.memberCreationQA.threads.get(${JSON.stringify(first)}).thread.activationState`), 'active')
  await openFromProfile()
  await wait(`${editorId} === ${JSON.stringify(second)} && ${input} === '第二份未发送草稿' && ${focused}`)
  stage = 'change the solo recipient of the remaining draft'
  const teammate = await run('window.memberCreationQA.profiles[1]')
  await click('.pending-thread-people')
  await window.webContents.insertText(teammate.displayName)
  await wait('!!document.querySelector("[data-enter-target]")')
  await click('[data-enter-target]')
  await wait(`JSON.parse(localStorage.getItem('rovai.camp-composer-draft.v1:' + ${JSON.stringify(second)}))?.pendingRoster?.defaultLeadAgentId === ${JSON.stringify(teammate.agentId)}`)
  stage = 'profile creates a blank solo draft after its previous recipient changes'
  await openFromProfile()
  const quickDraft = await verifyNewDraft(lead.agentId, null, [first, second])
  await window.webContents.insertText('快速对话草稿')
  await wait(`${input} === '快速对话草稿' && document.querySelectorAll(".camp-draft-badge").length === 2`)
  await run('window.memberCreationQA.checkpoint()')
  stage = 'window recreation preserves remaining draft'
  const previous = window
  window = makeWindow()
  await window.loadFile(renderer, { query: { flow: 'pending' } })
  previous.destroy()
  await wait('document.querySelectorAll(".camp-draft-badge").length === 2')
  await open(second)
  await wait(`${input} === '第二份未发送草稿'`)
  assert.equal(await run('document.querySelector(".conversation-people-name").textContent'), teammate.displayName)
  assert.ok((await run('document.querySelector("#camp-message").getAttribute("aria-label")')).includes(teammate.displayName))
  writeFileSync(join(dirname(userData), 'pending-draft-day.png'), (await window.webContents.capturePage()).toPNG())
  window.setContentSize(1040, 700)
  await run('window.memberCreationQA.theme("night")')
  await settle()
  assert.equal(await run('document.documentElement.scrollWidth > innerWidth'), false)
  writeFileSync(join(dirname(userData), 'pending-draft-night.png'), (await window.webContents.capturePage()).toPNG())
  stage = 'clearing input removes draft entry'
  await type('')
  await wait('document.querySelectorAll(".camp-draft-badge").length === 1')
  await click('.rail-button[aria-label="队员"]')
  await wait(`!window.memberCreationQA.threads.has(${JSON.stringify(second)})`)
  await open(first)
  await wait(`${input} === ''`)
  stage = 'a member card in a project creates a blank draft there even with a matching quick-chat draft'
  await run('window.memberCreationQA.checkpoint()')
  await window.loadFile(renderer, { query: { flow: 'pending', projectGroup: '1' } })
  const group = await run("Array.from(window.memberCreationQA.threads.values()).find(({thread}) => thread.projectBindingKind === 'directory').thread")
  const openFromCard = async () => {
    await open(group.id)
    const author = `.message-author-avatar-trigger[data-agent-id="${lead.agentId}"]`
    await wait(`!!document.querySelector(${JSON.stringify(author)})`)
    await click(author)
    const action = '.mention-profile-popover.is-positioned .identity-card-message'
    await wait(`!!document.querySelector(${JSON.stringify(action)})`)
    await click(action)
  }
  await wait(`!!document.querySelector('[data-thread-id="${group.id}"] .camp-nav-open')`)
  await openFromCard()
  const projectDraft = await verifyNewDraft(lead.agentId, group.projectPath, [group.id, first, second, quickDraft])
  await window.webContents.insertText('项目里的单人草稿')
  await wait(`${input} === '项目里的单人草稿' && document.querySelectorAll(".camp-draft-badge").length === 2`)
  stage = 'card and profile both reopen the project draft with editable focus and intact content'
  for (const enter of [openFromCard, openFromProfile]) {
    await enter()
    await wait(`${editorId} === ${JSON.stringify(projectDraft)} && ${input} === '项目里的单人草稿' && ${focused}`)
    assert.equal(await run("document.querySelectorAll('#camp-message [data-composer-atom]').length"), 0)
  }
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
  console.log(JSON.stringify({ok:true,cases:['empty draft returns from settings and member history','empty hidden','multiple same-group drafts','profile reopens recent solo draft alongside active one-on-one','changing recipient creates blank focused draft','card and profile respect project and quick chat','card opens new draft without source reference','switch restore','Renderer refresh','rejected first send','accepted first send','window recreation restores the edited recipient','unconfigured profile draft','clear and discard','day/night minimum width']}))
  app.exit(0)
}).catch(async error => { console.error(stage, error); if (window && !window.isDestroyed()) console.error(await window.webContents.executeJavaScript('JSON.stringify({calls:window.memberCreationQA.calls.slice(-20), presence:[...window.memberCreationQA.pendingPresence], errors:window.memberCreationQA.errors, input:document.querySelector(".structured-mention-editor")?.innerText, rows:document.querySelectorAll(".camp-nav-row").length, alerts:[...document.querySelectorAll("[role=alert]")].map(e=>e.innerText)})')); app.exit(1) })

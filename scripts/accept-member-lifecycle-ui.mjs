import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { installControlledMemberRuntime } from './lib/controlled-member-runtime.mjs'
import { acceptMembers, editor, element, menuItem, row } from './lib/member-acceptance.mjs'

const role = editor + 'input[id$="-teamRole"]'
const projectName = '队员验收'
const message = '保留这条会话记录'

await acceptMembers('lifecycle', async (launch, dataDir) => {
  const ids = await launch(checkFreshMembers)
  await installControlledMemberRuntime(dataDir, ids)
  const projectPath = join(dirname(dataDir), projectName)
  await mkdir(projectPath)
  const threadId = await launch(async page => {
    const profiles = await page.ask('members.list')
    assert.equal(profiles[0].agentId, 'agent_2')
    assert.equal(profiles.find(profile => profile.agentId === 'agent_3').teamRole, '夜班巡查')
    assert.ok(profiles.every(profile => profile.runtimeConfiguration?.adapterKind === 'codex-cli'))
    const threadId = await publishConversation(page, projectPath)
    await checkMembership(page, threadId)
    await checkRuntime(page)
    await checkRemoval(page, threadId)
    return threadId
  })
  const db = new DatabaseSync(join(dataDir, 'rovai.sqlite'), { readOnly: true })
  try {
    const historical = db.prepare(`SELECT profile_status, removed_at, display_name, avatar_ref, selected_runtime_adapter_kind
      FROM agent_profile WHERE id = ?`).get('agent_4')
    assert.equal(historical.profile_status, 'removed')
    assert.ok(historical.removed_at)
    assert.equal(historical.display_name, '小兔')
    assert.equal(historical.avatar_ref, 'rovai://member-avatar/builtin/qilu/v1')
    assert.equal(historical.selected_runtime_adapter_kind, 'codex-cli')
  } finally {
    db.close()
  }
  await launch(async ({ ask, members, wait }) => {
    await members()
    await wait(`!${element(row('agent_4'))} && Boolean(${element(row('agent_2'))})`)
    const profiles = await ask('members.list')
    assert.ok(!profiles.some(profile => profile.agentId === 'agent_4'))
    const snapshot = await ask('threads.snapshot', { threadId })
    assert.ok(snapshot.messages.some(item => item.body === message))
    assert.equal(snapshot.thread.defaultLeadAgentId, 'agent_2')
  })
  return ['fresh unconfigured roster', 'keyboard resizing and reorder', 'all palettes and accessibility',
    'draft guard and identity save', 'leave and rejoin', 'message selection and copy focus',
    'invitation, removal and re-invitation', 'runtime clear preserves presence', 'historical identity, lead succession and restart']
})

async function checkFreshMembers(page) {
  const { ask, wait, press, select, members, send, fill, evaluate, theme, choose, key } = page
  const profiles = await ask('members.list')
  assert.equal(profiles.length, 4)
  assert.ok(profiles.every(profile => profile.presence === 'present' && profile.runtimeConfiguration === null
    && profile.runtimeReadiness.status === 'runtime_not_configured'))
  await wait("document.body.innerText.includes('还没有可用的队员') && document.body.innerText.includes('前往队员')")
  await members()
  await select('agent_1')
  await checkLayout(page)

  const splitter = element('.member-roster-resizer')
  await evaluate(`${splitter}.focus()`)
  const width = await evaluate(`Number(${splitter}.ariaValueNow)`)
  await key('ArrowRight')
  await wait(`Number(${splitter}.ariaValueNow) > ${width}`)
  await key('Enter')
  await wait(`Boolean(${element('.member-sidebar.is-collapsed')})`)
  await key('ArrowRight')
  await wait(`!${element('.member-sidebar.is-collapsed')}`)
  await key('Home')
  await wait(`Number(${splitter}.ariaValueNow) === ${width}`)
  await select('agent_2')
  await evaluate(`${element(row('agent_2'))}.focus()`)
  for (const type of ['keyDown', 'keyUp']) {
    await send('Input.dispatchKeyEvent', { type, key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38, modifiers: 1 })
  }
  await wait(`${element('.member-sidebar-select')}.dataset.memberSelect === 'agent_2'`)
  await press('[data-member-id="agent_3"] .member-runtime-shortcut')
  await wait(`${element(row('agent_3'))}.ariaCurrent === 'true' && Boolean(${element(editor + '.member-runtime-picker')})`)

  await fill(role, '夜班巡查')
  await theme('night')
  assert.equal(await evaluate(`${element(role)}.value`), '夜班巡查')
  await press('.unified-sidebar button[aria-label="新对话"]')
  await wait(`Boolean(${element('#member-leave-description')})`)
  await key('Escape')
  await wait(`!${element('#member-leave-description')} && ${element(role)}.value === '夜班巡查'`)
  await press(editor + 'button[aria-label="保存队员信息"]')
  await wait(`${element(row('agent_3'))}.ariaLabel.includes('夜班巡查') && !${element('.member-editor-unsaved-mark')}`)
  await press(editor + 'button[aria-label="管理 咕咕"]')
  await choose('暂时离队')
  await wait(`Boolean(${element('.presence-away ' + row('agent_3'))})`)
  await press(editor + 'button[aria-label="管理 咕咕"]')
  const rejoin = menuItem('归队')
  await wait(`Boolean(${rejoin})`)
  await evaluate(`${rejoin}.focus()`)
  await key('Enter')
  await wait(`Boolean(${element('.presence-present ' + row('agent_3'))})`)
  assert.equal((await ask('members.get', { agentId: 'agent_3' })).presence, 'present')
  return profiles.map(profile => profile.agentId)
}

async function checkLayout({ send, theme, wait, capture }) {
  const fits = `document.documentElement.scrollWidth <= innerWidth &&
    [...document.querySelectorAll('.members-view,.member-sidebar,.member-editor-page:not([hidden])')]
      .every(e => e.scrollWidth <= e.clientWidth + 1)`
  for (const palette of ['day', 'night', 'horizon', 'classic-red', 'ember']) {
    await theme(palette)
    for (const [width, height] of [[1440, 920], [1040, 700]]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
      await wait(`innerWidth === ${width} && ${fits}`)
      await capture(`roster-${palette}-${width}`)
    }
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 920, deviceScaleFactor: 1, mobile: false })
  await send('Emulation.setEmulatedMedia', { features: [
    { name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'forced-colors', value: 'active' }
  ] })
  await wait(`matchMedia('(prefers-reduced-motion: reduce)').matches && matchMedia('(forced-colors: active)').matches && ${fits}`)
  await capture('roster-accessibility')
  await send('Emulation.setEmulatedMedia', { features: [] })
  await theme('day')
}

async function publishConversation({ ask, press, wait, evaluate, capture }, projectPath) {
  const created = await ask('threads.create', {
    commandId: randomUUID(), name: projectName, workspace: { projectPath, name: projectName },
    memberAgentIds: ['agent_1'], defaultLeadAgentId: 'agent_1', collaborationMode: 'peer', activationState: 'pending'
  })
  assert.equal(created.status, 'applied', JSON.stringify(created))
  const { threadId } = created.payload
  const { commandResult } = await ask('thread.messages.send', {
    commandId: randomUUID(), threadId, content: { version: 2, segments: [{ kind: 'text', text: message }] },
    sourceAttachments: [], quotes: [], replyToThreadMessageId: null, execution: null
  })
  assert.equal(commandResult.status, 'applied', JSON.stringify(commandResult))
  const project = `[data-group="directory:${projectPath}"] .project-select-row`
  await wait(`Boolean(${element(project)})`)
  if (!await evaluate(`${element(project)}.ariaExpanded === 'true'`)) await press(project)
  await press(`[data-thread-id="${threadId}"] .camp-nav-open`)
  const bubble = element('.conversation-bubble.user')
  await wait(`${bubble}?.textContent.includes(${JSON.stringify(message)})`)
  // The real button writes to the system clipboard. Verify keyboard access without invoking it.
  assert.equal(await evaluate(`(() => {
    const article = ${bubble}
    const button = article.querySelector('.message-copy-button')
    button.focus()
    return getComputedStyle(article).userSelect === 'text' && document.activeElement === button
      && button.ariaLabel === '复制这条消息' && button.getBoundingClientRect().width > 0
  })()`), true)
  await wait(`getComputedStyle(${bubble}.querySelector('.message-actions')).opacity === '1'`)
  await capture('message-copy-focus')
  return threadId
}

async function checkMembership(page, threadId) {
  const { press, wait, evaluate, ask, click, send, key, capture } = page
  const snapshot = () => ask('threads.snapshot', { threadId })
  const before = await snapshot()
  assert.equal(before.thread.defaultLeadAgentId, 'agent_1')
  assert.equal(before.members.length, 1)
  const last = await ask('threads.members.removalPreview', { threadId, agentId: 'agent_1' })
  assert.equal(last.remainingMemberCount, 0)
  assert.equal(last.removable, true)
  const invite = async name => {
    await press('button[aria-label="邀请队员"], .camp-members-panel:not([hidden]) .camp-add-member-button')
    const candidate = `.camp-member-candidate-row input[aria-label="选择${name}"]`
    await wait(`Boolean(${element(candidate)})`)
    assert.doesNotMatch(await evaluate(`${element('.camp-member-dialog')}.innerText`), /重新加入|已离开成员|恢复旧工作/)
    await press(candidate)
    await press('.camp-member-dialog .primary-button')
    await wait(`!${element('.camp-member-dialog')}`)
    assert.equal(await evaluate(`Boolean(${element('.app-toast')})`), false, 'Invitation must be silent')
  }
  await invite('芝士')
  const added = await snapshot()
  const cheese = state => state.members.find(member => member.agentId === 'agent_2')
  assert.equal(added.thread.membershipGeneration, before.thread.membershipGeneration + 1)
  assert.equal(cheese(added).membershipStatus, 'active')
  const roster = `[...document.querySelectorAll('.camp-detail-entry')].find(e => e.textContent.includes('队员'))`
  await wait(`Boolean(${roster})`)
  await click(roster)
  const actions = '.camp-member-action-button[aria-label="芝士的队员操作"]'
  await press(actions)
  const details = `[...document.querySelectorAll('.camp-member-menu-item')].find(item => item.textContent.includes('模型信息'))`
  await wait(`Boolean(${details})`)
  await click(details)
  await wait(`Boolean(${element('.camp-inspector-runtime-detail')})`)
  await press(actions)
  await press('.camp-member-menu-item.is-danger')
  await wait(`Boolean(${element('.camp-member-removal-dialog .danger-button:enabled')})`)
  assert.equal(await evaluate(`${element('.camp-member-removal-dialog')}.innerText.includes('队长职责')`), false)
  await capture('remove-from-conversation')
  await press('.camp-member-removal-dialog .danger-button')
  await wait(`!${element('.camp-member-removal-dialog')} && !${element(actions)}`)
  assert.equal(await evaluate(`Boolean(${element('.app-toast')})`), false, 'Removal must be silent')
  const removed = await snapshot()
  assert.equal(removed.thread.membershipGeneration, added.thread.membershipGeneration + 1)
  await invite('芝士')
  const readded = await snapshot()
  assert.equal(readded.thread.membershipGeneration, removed.thread.membershipGeneration + 1)
  assert.equal(cheese(readded).membershipStatus, 'active')
  assert.ok(cheese(readded).version > cheese(added).version)

  await invite('小兔')
  await press('#camp-message')
  await send('Input.insertText', { text: '@' })
  await wait(`[...document.querySelectorAll('.structured-mention-menu [role=option]')].some(e => e.textContent.includes('叮叮'))`)
  await capture('member-mentions')
  await send('Input.insertText', { text: '叮叮' })
  await wait(`document.querySelector('.structured-mention-menu [role=option]')?.textContent.includes('叮叮')`)
  await key('Enter')
  await wait(`document.querySelector('#camp-message .member-mention[data-agent-id="agent_1"]')?.textContent.includes('叮叮')`)
  await key('Backspace')
}

async function checkRuntime({ members, select, wait, press, ask, click, evaluate }) {
  await members()
  await select('agent_3')
  const picker = editor + '[data-member-runtime-select]'
  const clear = `[...document.querySelectorAll('.member-runtime-menu-item')].find(item => item.textContent.trim() === '暂不配置')`
  await press(picker)
  await wait(`Boolean(${clear})`)
  await click(clear)
  await press(editor + 'button[aria-label="保存运行配置"]')
  await wait(`!${element(row('agent_3') + ' .member-editor-unsaved-mark')} && ${element(picker)}.textContent.includes('暂不配置')`)
  const cleared = await ask('members.get', { agentId: 'agent_3' })
  assert.equal(cleared.runtimeConfiguration, null)
  assert.equal(cleared.presence, 'present')
  assert.ok(await evaluate(`${element(row('agent_3'))}.ariaLabel.includes('夜班巡查')`))
}

async function checkRemoval({ members, select, press, choose, wait, fill, ask, command, capture, send }, threadId) {
  await select('agent_4')
  await press(editor + 'button[aria-label="管理 小兔"]')
  await choose('永久移除队员')
  await fill('.app-dialog-confirm-field input', '小兔')
  await capture('permanent-removal')
  await press('[role=dialog] .danger-button')
  await wait(`!${element(row('agent_4'))} && !${element('.app-dialog-confirm-field')}`)
  const snapshot = () => ask('threads.snapshot', { threadId })
  const historical = (await snapshot()).members.find(member => member.agentId === 'agent_4')
  assert.equal(historical.profilePresence, 'removed')
  assert.equal(historical.displayName, '小兔')
  assert.equal(historical.avatarRef, 'rovai://member-avatar/builtin/qilu/v1')

  const setPresence = async (agentId, presence) => {
    const member = await ask('members.get', { agentId })
    await command('members.presence.set', { agentId, presence, expectedVersion: member.version })
  }
  await setPresence('agent_2', 'away')
  await setPresence('agent_1', 'away')
  // Opening a conversation reconciles its lead. Reading a snapshot alone does not.
  const reopen = async () => {
    await press(`[data-thread-id="${threadId}"] .camp-nav-open`)
    await wait(`${element('.conversation-bubble.user')}?.textContent.includes(${JSON.stringify(message)})`)
    return snapshot()
  }
  assert.equal((await reopen()).thread.defaultLeadAgentId, null)
  await press('#camp-message')
  await send('Input.insertText', { text: '没有在队队员时的草稿' })
  await members()
  await setPresence('agent_2', 'present')
  assert.equal((await reopen()).thread.defaultLeadAgentId, 'agent_2')
  await wait(`${element('#camp-message')}?.textContent.includes('没有在队队员时的草稿')`)
}

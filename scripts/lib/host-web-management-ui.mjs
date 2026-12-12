import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// Extends the existing actual Desktop/Web seam with production management
// actions. Native requests only observe outcomes; no Runtime is configured.
export async function exerciseBrowserManagement({ web, read, fixture, capture, openCamp, threadId }) {
  const button = (label, scope = 'document') => `[...${scope}.querySelectorAll('button')].find(e=>e.getClientRects().length>0 && e.textContent.trim()===${JSON.stringify(label)})`
  const click = async label => { await web.wait(`Boolean(${button(label)}) && !(${button(label)}).disabled`); await web.click(button(label)) }
  const fill = async (selector, text) => {
    await web.wait(`document.querySelector(${JSON.stringify(selector)})!==null`)
    await web.click(`document.querySelector(${JSON.stringify(selector)})`)
    await web.evaluate(`document.querySelector(${JSON.stringify(selector)}).select()`)
    await web.send('Input.insertText', { text })
  }
  await click('新增')
  await fill('.memory-body-field textarea', 'Browser-created shared memory fixture.')
  await fill('.memory-body-field input', 'browser-fixture')
  await click('保存记忆')
  await web.wait(`document.querySelector('.app-dialog')===null`)
  const memory = (await read('memory.list')).memories.find(item => item.currentBody === 'Browser-created shared memory fixture.')
  assert.ok(memory, 'browser memory creation must persist in Core')
  await click('修订')
  await fill('.memory-body-field textarea', 'Browser-revised shared memory fixture.')
  await click('保存修订')
  await web.wait(`document.querySelector('.app-dialog')===null`)
  assert.equal((await read('memory.list')).memories.find(item=>item.id===memory.id).currentBody, 'Browser-revised shared memory fixture.')
  await web.click(`document.querySelector('.memory-more-button')`)
  await web.click(`[...document.querySelectorAll('.memory-actions-menu [role=menuitem]')].find(e => e.textContent.trim() === '停止沿用')`)
  await web.wait(`Boolean(${button('重新沿用')})`)
  assert.equal((await read('memory.list')).memories.find(item=>item.id===memory.id).lifecycle, 'retired')
  await capture('web-memory-management.png')
  await web.click(`document.querySelector('.settings-sidebar-back')`)

  await web.click(`document.querySelector('.rail-button[aria-label="队员"]')`)
  const member = (await read('members.list')).find(item=>item.presence==='present')
  const memberButton = `document.querySelector('[data-member-select="${member.agentId}"]')`
  await web.wait(`Boolean(${memberButton})`)
  await web.click(memberButton)
  const avatar = `document.querySelector('.member-avatar-trigger')`
  await web.wait(`Boolean(${avatar}?.querySelector('img')?.naturalWidth)`)
  await web.click(avatar)
  await web.send('Page.setInterceptFileChooserDialog', { enabled: true })
  const avatarPath = join(fixture, 'browser-avatar.png')
  const png = await web.evaluate(`(()=>{const c=document.createElement('canvas');c.width=320;c.height=400;const context=c.getContext('2d');context.fillStyle='#327e92';context.fillRect(0,0,320,400);return c.toDataURL('image/png').split(',')[1]})()`)
  await writeFile(avatarPath, Buffer.from(png, 'base64'))
  await click('上传头像')
  await web.wait(`document.querySelector('body > input[type=file]')!==null`)
  await web.setFiles('body > input[type=file]', [avatarPath])
  await click('确认头像')
  await web.wait(`document.querySelector('[aria-label="保存队员信息"]:not(:disabled)')!==null`)
  await web.click(`document.querySelector('[aria-label="保存队员信息"]')`)
  await web.wait(`document.querySelector('[aria-label="保存队员信息"]').disabled`)
  let updatedMember
  for (let attempt = 0; attempt < 50; attempt++) {
    updatedMember = (await read('members.list')).find(item=>item.agentId===member.agentId)
    if (updatedMember?.avatarRef && updatedMember.avatarRef !== member.avatarRef) break
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.ok(updatedMember, 'managed member remains available after profile save')
  assert.notEqual(updatedMember.avatarRef, member.avatarRef, 'browser crop/upload/profile save must persist the managed avatar')
  assert.ok(updatedMember.avatarRef)
  await web.wait(`Boolean(${avatar}?.querySelector('img[src^="blob:"]')?.naturalWidth)`)
  await capture('web-member-avatar.png')

  await exerciseBrowserMemberPresence({ web, read, member, capture })

  await web.click(`document.querySelector('.rail-button[aria-label="定时任务"]')`)
  await click('新建')
  await fill('.automation-name-input', 'Browser management fixture')
  await fill('.automation-prompt-input', 'Isolated future schedule; do not run during acceptance.')
  await web.click(`document.querySelector('[aria-label="重复频率"]')`)
  await web.click(`[...document.querySelectorAll('[role=menuitemradio]')].find(e=>e.textContent==='自定义')`)
  // Annual future tick; close immediately after saving. No Run is created.
  const future = new Date(Date.now() + 7 * 86400_000)
  await fill('[aria-label="5 段 Cron 表达式"]', `0 0 ${future.getDate()} ${future.getMonth()+1} *`)
  await click('保存')
  await web.wait(`document.querySelector('[aria-label="Browser management fixture的操作"]')!==null`)
  const automation = (await read('automations.list', { status: 'all', limit: 50 })).automations.find(item=>item.name==='Browser management fixture')
  assert.ok(automation)
  const runSwitch = `[...document.querySelectorAll('.automation-run-switch')].find(e => e.getClientRects().length)`
  await web.wait(`(${runSwitch})?.ariaChecked === 'true' && !(${runSwitch}).disabled`)
  await web.click(runSwitch)
  await web.wait(`(${runSwitch})?.ariaChecked === 'false' && !(${runSwitch}).disabled`)
  assert.equal((await read('automations.get', { automationId: automation.automationId })).enabled, false)
  await capture('web-automation-management.png')

  await web.click(`document.querySelector('.sidebar-settings-main')`)
  await web.click(`[...document.querySelectorAll('.settings-sidebar-menu button')].find(e=>e.textContent==='MCP')`)
  await web.wait(`document.querySelector('[aria-label="添加配置"]:not(:disabled)')!==null`)
  await web.click(`document.querySelector('[aria-label="添加配置"]')`)
  await fill('[aria-label="MCP 配置 JSON"]', JSON.stringify({ mcpServers: { 'browser-fixture': { command: '/usr/bin/true', args: [] } } }, null, 2))
  await click('添加 MCP')
  await web.wait(`[...document.querySelectorAll('.capability-detail-heading h2')].some(e=>e.getClientRects().length>0 && e.textContent==='browser-fixture')`)
  assert.ok((await read('mcp.config.get')).servers.some(item=>item.name==='browser-fixture'))
  await capture('web-mcp-management.png')

  await web.click(`[...document.querySelectorAll('.settings-sidebar-menu button')].find(e=>e.textContent.trim()==='Skills')`)
  await web.wait(`document.querySelector('.settings-panel-skills .rebuilt-skills-detail')?.innerText.includes('Browser skill content')`)
  assert.ok((await read('nativeSkills.list', { adapterKind: 'codex-cli', refresh: false })).skills.some(item => item.name === 'browser-fixture'))
  await capture('web-skill-management.png')
  await web.click(`[...document.querySelectorAll('.settings-sidebar-menu button')].find(e=>e.textContent.trim()==='工具箱')`)
  const membership = `[...document.querySelectorAll('.rebuilt-toolbox-member')].find(row => row.querySelector('strong')?.textContent === ${JSON.stringify(member.displayName)})?.querySelector('input')`
  await web.wait(`(${membership})?.disabled === false`)
  for (const assigned of [true, false]) {
    await web.click(membership)
    await web.wait(`(${membership}).checked === ${assigned} && !(${membership}).disabled`)
    const campfire = (await read('toolbox.list')).find(item => item.name === 'campfire')
    assert.equal(campfire.memberIds.includes(member.agentId), assigned)
  }
  await web.click(`document.querySelector('.settings-sidebar-back')`)
  await openCamp()
  await web.click(`document.querySelector('button[data-detail="tasks"]')`)
  await web.wait(`document.querySelector('.task-new-button:not(:disabled)')!==null`)
  await web.click(`document.querySelector('.task-new-button')`)
  await fill('.task-editor input', 'Browser-created durable task')
  await web.evaluate(`(()=>{const select=document.querySelector('.task-editor select');select.value=${JSON.stringify(member.agentId)};select.dispatchEvent(new Event('change',{bubbles:true}))})()`)
  await web.click(`document.querySelector('.task-submit')`)
  await web.wait(`document.querySelector('.task-editor-dialog')===null`)
  await web.wait(`document.querySelector('[aria-label="打开任务：Browser-created durable task"]')!==null`)
  const tasks = async () => (await read('threads.open', { threadId, traceId: crypto.randomUUID() })).tasks
  const created = (await tasks()).find(task => task.title === 'Browser-created durable task')
  assert.equal(created.assigneeAgentId, member.agentId)
  await web.click(`document.querySelector('[aria-label="打开任务：Browser-created durable task"]')`)
  await web.wait(`[...document.querySelectorAll('.task-detail-actions button')].some(e=>e.getClientRects().length>0 && e.textContent==='编辑' && !e.disabled)`)
  await web.click(`[...document.querySelectorAll('.task-detail-actions button')].find(e=>e.textContent==='编辑')`)
  await fill('.task-editor input', 'Browser-updated durable task')
  await web.click(`document.querySelector('.task-submit')`)
  await web.wait(`document.querySelector('.task-editor-dialog')===null`)
  await web.wait(`document.querySelector('.task-detail h3')?.textContent==='Browser-updated durable task'`)
  const readTask = async () => (await tasks()).find(task => task.taskId === created.taskId)
  assert.equal((await readTask()).title, 'Browser-updated durable task')
  await web.click(`document.querySelector('.task-cancel-action')`)
  await fill('.task-cancel-dialog textarea', 'Isolated acceptance complete.')
  await web.click(`document.querySelector('.task-cancel-dialog .danger-button')`)
  await web.wait(`document.querySelector('.task-cancel-dialog')===null`)
  await web.wait(`document.querySelector('.task-detail-status.state-cancelled')!==null`)
  const cancelled = await readTask()
  assert.equal(cancelled.status, 'cancelled')
  assert.equal(cancelled.cancelReason, 'Isolated acceptance complete.')
  await capture('web-task-management.png')
  await web.click(`document.querySelector('[aria-label="收起会话详情"]')`)
}

export async function exerciseBrowserMemberPresence({ web, read, member, capture }) {
  for (const [label, presence] of [['暂时离队', 'away'], ['归队', 'present']]) {
    await web.wait(`document.querySelector('[aria-label="管理 ${member.displayName}"]:not(:disabled)')!==null`)
    await web.click(`document.querySelector('[aria-label="管理 ${member.displayName}"]')`)
    const action = `[...document.querySelectorAll('[role=menuitem]')].find(e=>e.textContent.trim()===${JSON.stringify(label)})`
    await web.wait(`Boolean(${action})`)
    await web.click(action)
    await web.wait(`Boolean(document.querySelector('.presence-${presence} [data-member-select="${member.agentId}"]'))`)
    assert.equal((await read('members.get', { agentId: member.agentId })).presence, presence, 'browser member action must persist in the shared Core')
    await capture(`web-member-${presence}.png`)
  }
}

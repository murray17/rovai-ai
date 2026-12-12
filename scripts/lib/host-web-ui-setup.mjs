import assert from 'node:assert/strict'

// Actual production UI setup. The injected HTTP reader observes durable results;
// it never creates profiles, sets Runtime permissions or creates the Camp.
export async function configureBrowserCamp({ browser, read, workspace }) {
  const profiles = await read('members.list')
  const member = profiles.find(profile => profile.presence === 'present')
  assert.ok(member)
  assert.ok(!member.runtimeConfiguration, 'fresh Host must begin without a configured member')
  await openRuntimeSettings(browser, 'Codex CLI')
  const installation = (await read('runtime.installations.list')).find(item => item.adapterKind === 'codex-cli')
  assert.ok(installation?.memberRuntimeDefaults, 'UI Runtime check did not produce usable Codex defaults')
  await browser.click(`document.querySelector('.settings-sidebar-back')`)
  await browser.click(`document.querySelector('.rail-button[aria-label="队员"]')`)
  const memberButton = `[...document.querySelectorAll('.member-sidebar-select')].find(e=>e.getAttribute('aria-label')?.startsWith(${JSON.stringify(member.displayName + '，')}))`
  await browser.wait(`${memberButton}!==undefined`)
  await browser.click(memberButton)
  await selectMemberRuntime(browser, 'Codex CLI')
  await configureAcceptancePermissions(browser, 'codex-cli')
  const configured = await saveMemberRuntime(browser, read, member.agentId, 'codex-cli')
  await browser.click(`[...document.querySelectorAll('[aria-label="选择工作目录"]')].find(element=>element.getClientRects().length>0 && !element.disabled)`)
  await browser.wait(`document.querySelector('[aria-label="输入完整路径"]:not(:disabled)')!==null`)
  await browser.click(`document.querySelector('[aria-label="输入完整路径"]')`)
  await browser.wait(`document.querySelector('#host-workspace-path:not(:disabled)')!==null && !document.querySelector('.web-workspace-list[aria-busy=true]')`)
  await browser.click(`document.querySelector('#host-workspace-path')`)
  await browser.evaluate(`document.querySelector('#host-workspace-path').select()`)
  await browser.send('Input.insertText', { text: workspace })
  await browser.click(`[...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='前往')`)
  await browser.wait(`document.querySelector('[role=dialog] .primary-button:not(:disabled)')!==null`)
  await browser.click(`document.querySelector('[role=dialog] .primary-button')`)
  await browser.wait(`document.querySelector('.web-workspace-picker')===null`)
  await browser.click(`document.querySelector('.rail-button[aria-label="新对话"]')`)
  const people = `document.querySelector('.pending-thread-people:not(:disabled)')`
  await browser.wait(`Boolean(${people})`)
  await browser.click(people)
  const name = JSON.stringify(configured.displayName)
  const option = `[...document.querySelectorAll('.pending-thread-person .compact-option:not(:disabled)')]
    .find(button => button.querySelector('strong')?.textContent === ${name})`
  await browser.wait(`Boolean(${option})`)
  await browser.click(option)
  await browser.wait(`!document.querySelector('.pending-thread-picker')
    && ${people}?.querySelector('.conversation-people-name')?.textContent === ${name}
    && Boolean(document.querySelector('#camp-message[contenteditable=true]')?.dataset.threadId)`)
  const threadId = await browser.evaluate(`document.querySelector('#camp-message').dataset.threadId`)
  const snapshot = await read('threads.open', { threadId, traceId: crypto.randomUUID() })
  assert.equal(snapshot.thread.projectPath, workspace)
  assert.equal(snapshot.thread.activationState, 'pending')
  return { threadId, member: configured }
}

export async function openRuntimeSettings(browser, runtimeLabel) {
  const entry = `document.querySelector('.sidebar-settings-main')`
  await browser.wait(`Boolean(${entry})`)
  await browser.click(entry)
  await browser.click(`[...document.querySelectorAll('.settings-sidebar-menu button')]
    .find(button => button.querySelector('strong')?.textContent === '智能体')`)
  await browser.wait(`Boolean(document.querySelector('.runtime-product-row'))`)
  if (!runtimeLabel) return
  const row = `[...document.querySelectorAll('.runtime-product-row')]
    .find(item => item.querySelector('strong')?.textContent === ${JSON.stringify(runtimeLabel)})`
  const check = `${row}?.querySelector('.runtime-product-check:not(.runtime-guide-trigger):not(:disabled)')`
  await browser.wait(`Boolean(${check})`)
  await browser.click(check)
  await browser.wait(`Boolean(${check}) && Boolean(${row}?.querySelector('.runtime-product-status.status-available'))`, 125_000)
}

export async function selectMemberRuntime(browser, runtimeLabel) {
  const picker = `document.querySelector('.member-runtime-picker:not(:disabled)')`
  await browser.wait(`Boolean(${picker})`)
  await browser.click(picker)
  const option = `[...document.querySelectorAll('.member-runtime-menu-item:not([data-disabled])')]
    .find(item => item.querySelector('strong')?.textContent === ${JSON.stringify(runtimeLabel)})`
  await browser.wait(`Boolean(${option})`)
  await browser.click(option)
  await browser.wait(`${picker}?.textContent.trim() === ${JSON.stringify(runtimeLabel)}`)
}

export async function configureAcceptancePermissions(browser, kind) {
  async function select(label, value) {
    const trigger = `document.querySelector('.member-runtime-parameters button[aria-label^="${label}，"]')`
    await browser.wait(`${trigger} && !(${trigger}).disabled`)
    await browser.click(trigger)
    const option = `[...document.querySelectorAll('.runtime-parameter-picker-menu [role=menuitemradio]')]
      .find(e => e.querySelector('strong')?.textContent === ${JSON.stringify(value)})`
    await browser.wait(`Boolean(${option})`)
    await browser.click(option)
    await browser.wait(`${trigger}?.getAttribute('aria-label').split('，')[1] === ${JSON.stringify(value)}`)
  }
  if (kind === 'codex-cli') {
    await select('文件系统访问', 'workspace-write')
    await select('审批策略', 'on-request')
  } else if (kind === 'antigravity-app') {
    await select('执行模式', 'accept-edits')
    await select('终端沙箱', 'on')
    const toggle = `document.querySelector('.member-runtime-parameters input[aria-label="自动通过权限请求"]')`
    await browser.wait(`${toggle}?.disabled === false`)
    if (await browser.evaluate(`${toggle}.checked`)) await browser.click(toggle)
    await browser.wait(`${toggle}?.checked === false`)
  }
}

export async function saveMemberRuntime(browser, read, agentId, kind) {
  const save = `document.querySelector('[aria-label="保存运行配置"]')`
  await browser.wait(`${save}?.disabled === false`)
  await browser.click(save)
  await browser.wait(`${save}?.disabled === true && ${save}.getAttribute('aria-busy') === 'false'
    && document.querySelector('.member-runtime-form .member-editor-save-status')?.textContent === ''`)
  const configured = (await read('members.list')).find(profile => profile.agentId === agentId)
  assert.equal(configured.runtimeConfiguration?.adapterKind, kind)
  if (kind === 'codex-cli') {
    assert.equal(configured.runtimeConfiguration.permissions.values.sandbox_mode, 'workspace-write')
    assert.equal(configured.runtimeConfiguration.permissions.values.approval_policy, 'on-request')
  }
  return configured
}

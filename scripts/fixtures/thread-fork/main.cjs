const { app, BrowserWindow } = require('electron')
const assert = require('node:assert/strict')
const { mkdir, writeFile } = require('node:fs/promises')
const { join } = require('node:path')
app.setPath('userData', process.argv[3])
app.commandLine.appendSwitch('disable-background-networking')
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

function contrastRatio(foreground, background) {
  const luminance = color => {
    assert.match(color, /^(rgb\(|color\(srgb )/, `Expected computed sRGB color, got ${color}`)
    const scale = color.startsWith('rgb(') ? 255 : 1
    const [r, g, b] = color.match(/[\d.]+/g).slice(0, 3).map(value => {
      const channel = Number(value) / scale
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const [dark, light] = [luminance(foreground), luminance(background)].sort((a, b) => a - b)
  return (light + 0.05) / (dark + 0.05)
}

app.whenReady().then(async () => {
  const window = new BrowserWindow({ width: 1440, height: 920, useContentSize: true, show: process.platform === 'linux', webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false } })
  const errors=[]
  window.webContents.on('console-message', (_event, _level, message) => { if(message.includes('Uncaught'))errors.push(message) })
  const run = async expression => {
    try { return await window.webContents.executeJavaScript(expression, true) }
    catch (error) { throw new Error(`Renderer evaluation failed: ${expression}`, {cause:error}) }
  }
  const wait = async expression => {
    for(let i=0;i<160;i++) { if(await run(expression))return;await pause(50) }
    throw new Error(`Timed out: ${expression}\n${await run('document.body.innerText.slice(-2500)')}`)
  }
  const click = async expression => {
    const point=await run(`(()=>{const e=${expression};if(!e)throw Error('Missing target');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`)
    window.webContents.sendInputEvent({type:'mouseMove',...point});await pause(40)
    window.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...point})
    window.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...point});await pause(60)
  }
  const key=async (keyCode,modifiers=[])=>{window.webContents.sendInputEvent({type:'keyDown',keyCode,modifiers});if(keyCode==='Return')window.webContents.sendInputEvent({type:'char',keyCode:'\r',modifiers});window.webContents.sendInputEvent({type:'keyUp',keyCode,modifiers});await pause(60)}
  const active=()=>run('document.querySelector(".camp-nav-open[aria-current=page]")?.closest("[data-thread-id]")?.dataset.threadId')
  const row=id=>click(`document.querySelector('[data-thread-id="${id}"] .camp-nav-open')`)
  const menu = async () => {
    await click('document.querySelector("[data-message-id=review-message-2] .message-more-button")')
    await wait('!!document.querySelector(".message-action-menu")')
    await run('Promise.all(document.querySelector(".message-action-menu").getAnimations().map(animation => animation.finished)).then(() => true)')
  }
  const select=()=>click('document.querySelector(".message-action-menu [role=menuitem]")')
  const fork=async()=>{await run('forkQA.hold()');await menu();await select();await wait('!!document.querySelector(".app-toast-spinner")')}
  const quiet=()=>wait('!document.querySelector(".app-toast")')
  const count=()=>run('forkQA.calls.filter(c=>c.method==="threads.fork").length')
  const openThreadMenu = async id => {
    const selector = `[data-thread-id="${id}"] .camp-nav-open`
    await run('document.querySelector(' + JSON.stringify(selector) + ').focus()')
    await key('F10', ['shift'])
    await wait('!!document.querySelector(".sidebar-action-menu:not(.message-action-menu)")')
  }
  const navAction = async (id, label) => {
    await openThreadMenu(id)
    await click('Array.from(document.querySelectorAll(".sidebar-action-menu-item")).find(item => item.textContent.trim() === ' + JSON.stringify(label) + ')')
  }
  const fillRename = async title => {
    await run('document.getElementById("rename-camp-title").focus(); document.getElementById("rename-camp-title").select()')
    await window.webContents.insertText(title)
  }
  const renameCallCount = () => run('forkQA.calls.filter(call => call.method === "threads.rename").length')
  const checkBusyColors = async button => {
    for (const theme of ['day', 'night', 'horizon', 'classic-red', 'ember']) {
      await run(`forkQA.theme(${JSON.stringify(theme)})`)
      const { actual, expected } = await run(`(() => {
        const spinner = ${button}.querySelector('.busy-label-spinner svg')
        const sample = document.createElement('span')
        sample.style.color = 'var(--muted)'
        document.body.append(sample)
        const expected = getComputedStyle(sample).color
        sample.remove()
        return { actual: getComputedStyle(spinner).color, expected }
      })()`)
      assert.equal(actual, expected, theme)
    }
    await run('forkQA.theme("day")')
  }
  const screenshots=[]
  const output=process.argv[4]
  try {
    await window.loadFile(process.argv[2])
    const preferencesError = '.thread-preferences-feedback'
    await wait(`document.querySelector("${preferencesError} [role=alert]")?.textContent.includes("会话设置暂时无法读取。")`)
    assert.equal(await active(), 'source')
    assert.equal(await run('forkQA.generalPreferenceReads()'), 2)
    assert.equal(await run('document.querySelector(".error-banner") === null && !document.body.textContent.includes("Host preference unavailable")'), true)
    window.setContentSize(375, 812)
    await wait('innerWidth === 375 && document.documentElement.dataset.mobileWeb === "true"')
    await run('forkQA.theme("night"); forkQA.language("en")')
    await wait('document.querySelector(".thread-preferences-feedback [role=alert]")?.textContent === "Conversation settings are temporarily unavailable."')
    assert.equal(await run(`(() => {
      const bounds = document.querySelector("${preferencesError} button").getBoundingClientRect()
      return bounds.height >= 44 && bounds.width >= 44 && bounds.left >= 0 && bounds.right <= innerWidth && bounds.bottom <= innerHeight
    })()`), true)
    await run('forkQA.theme("day"); forkQA.language("zh-CN")')
    window.setContentSize(1440, 920)
    await wait('innerWidth === 1440 && document.documentElement.dataset.mobileWeb === undefined')
    const threadReadsBeforePreferenceRetry = await run('forkQA.calls.filter(call => ["threads.open", "threads.enter"].includes(call.method)).length')
    await run(`window.preferencesRetryButton = document.querySelector("${preferencesError} button"); preferencesRetryButton.focus()`)
    await key('Return')
    await wait('forkQA.generalPreferenceReads() === 3 && preferencesRetryButton.getAttribute("aria-disabled") === "true"')
    await key('Return')
    assert.equal(await run('document.activeElement === preferencesRetryButton && forkQA.generalPreferenceReads() === 3'), true)
    await run('forkQA.finishPreferenceRetry()')
    await wait('!!document.querySelector("[data-message-id=review-message-2] .message-more-button")')
    assert.equal(await active(), 'source')
    assert.equal(await run(`document.querySelector("${preferencesError}")`), null)
    assert.equal(await run('forkQA.calls.filter(call => ["threads.open", "threads.enter"].includes(call.method)).length'), threadReadsBeforePreferenceRetry)
    // The real open failure retries its original destination and keeps the independent language notice.
    await run('forkQA.showPersistentToasts(); forkQA.rejectOpen("other", "full_core_unavailable")')
    await wait('!!document.querySelector(".app-toast[role=status]")')
    const existsBeforeOpenFailure = await run('forkQA.calls.filter(call => call.method === "threads.exists").length')
    await row('other')
    const startupFailure = "Array.from(document.querySelectorAll('.app-toast[role=alert]')).find(toast => toast.textContent.includes('没能打开「另一个会话 B」。Rovai 还在启动'))"
    await wait('Boolean(' + startupFailure + ')')
    assert.equal(await active(), 'source')
    assert.equal(await run('forkQA.calls.filter(call => call.method === "threads.exists").length'), existsBeforeOpenFailure)
    await run('forkQA.rejectOpen("other", "core_request_timeout")')
    await click('(' + startupFailure + ').querySelector(".app-toast-action")')
    const openFailure = "Array.from(document.querySelectorAll('.app-toast[role=alert]')).find(toast => toast.textContent.includes('没能打开「另一个会话 B」，Rovai 暂时没有响应。'))"
    await wait(`Boolean(${openFailure})`)
    assert.equal(await active(), 'source')
    await run(`window.openFailureNodes = {
      viewport: document.querySelector('.app-toast-viewport'),
      language: document.querySelector('.app-toast[role=status]')
    }; (${openFailure}).querySelector('.app-toast-action').focus()`)
    await key('Return')
    await wait('(document.querySelector(".camp-nav-open[aria-current=page]")?.closest("[data-thread-id]")?.dataset.threadId) === "other"')
    assert.equal(await run('openFailureNodes.viewport === document.querySelector(".app-toast-viewport") && openFailureNodes.language === document.querySelector(".app-toast[role=status]")'), true)
    await run('forkQA.clearToasts()')
    await quiet()
    await row('source')

    await run('forkQA.showLeadCandidate()')
    const leadCandidate = 'document.querySelector(' + JSON.stringify('.camp-member-action-button[aria-label="木瓦的队员操作"]') + ')'
    await click('document.querySelector(' + JSON.stringify('.camp-detail-entry[data-detail="members"]') + ')')
    await wait(`Boolean(${leadCandidate})`)
    await run('forkQA.rejectCommand("threads.changeDefaultLead", "fixture.unmapped_rejection")')
    await click(leadCandidate)
    await wait('!!document.querySelector(".camp-member-menu-item")')
    await click('Array.from(document.querySelectorAll(".camp-member-menu-item")).find(item => item.textContent.trim() === "设为队长")')
    await wait('document.querySelector(".error-banner strong")?.textContent === "更换默认队长未完成"')
    assert.equal(await run('document.querySelector(".error-banner strong + span").textContent'), '请重试。')
    await click('document.querySelector(".error-banner [aria-label=关闭错误]")')
    if (!await run('Boolean(' + leadCandidate + ')')) {
      await click('document.querySelector(' + JSON.stringify('.camp-detail-entry[data-detail="members"]') + ')')
    }
    await wait(`Boolean(${leadCandidate})`)
    await click(leadCandidate)
    await wait('!!document.querySelector(".camp-member-menu-item")')
    await click('Array.from(document.querySelectorAll(".camp-member-menu-item")).find(item => item.textContent.trim() === "设为队长")')
    await wait('document.querySelector(".app-toast[role=status]")?.textContent.includes("木瓦已不在当前会话，队长没有更换。")')
    await wait(`!${leadCandidate}`)
    assert.equal(await run('document.querySelector(".error-banner")'), null)
    await click('document.querySelector(".app-toast-close")')
    await key('Escape')
    await quiet()

    // Validate the real Rename form before sending, then preserve its draft on a Core rejection.
    await navAction('other', '重命名')
    await wait('document.activeElement.id === "rename-camp-title"')
    const beforeRename = await renameCallCount()
    await fillRename('😀'.repeat(81))
    await wait('document.querySelector("#rename-camp-error")?.textContent === "对话名称最多 80 个字符。"')
    assert.equal(await run('document.getElementById("rename-camp-title").getAttribute("aria-invalid")'), 'true')
    assert.equal(await run('document.getElementById("rename-camp-title").getAttribute("aria-describedby")'), 'rename-camp-error')
    assert.equal(await run('document.querySelector(".camp-action-dialog .compact-field-meta span").textContent'), '81 / 80')
    assert.equal(await run('document.querySelector(".camp-action-dialog button[type=submit]").disabled'), true)
    await key('Return')
    assert.equal(await renameCallCount(), beforeRename)
    await fillRename('  ' + '😀'.repeat(80) + '  ')
    await wait('document.querySelector(".camp-action-dialog button[type=submit]")?.disabled === false')
    await run('forkQA.rejectCommand("threads.rename", "camp.name_too_long")')
    await key('Return')
    await wait('document.querySelector(".camp-action-dialog [role=alert]")?.textContent === "对话名称最多 80 个字符。"')
    assert.equal(await renameCallCount(), beforeRename + 1)
    assert.equal(await run('forkQA.calls.filter(call => call.method === "threads.rename").at(-1).params.command.title'), '😀'.repeat(80))
    assert.equal(await run('document.getElementById("rename-camp-title").value'), '  ' + '😀'.repeat(80) + '  ')
    assert.equal(await run('document.querySelector(".error-banner")'), null)
    await fillRename('  改名后的会话   B  ')
    await key('Return')
    await wait('!document.querySelector(".camp-action-dialog")')
    await wait('document.querySelector(\'[data-thread-id="other"] .camp-nav-open\')?.textContent.includes("改名后的会话 B")')
    assert.equal(await renameCallCount(), beforeRename + 2)

    await run('forkQA.addConversation("peer-deleted", "即将被删除的会话")')
    await wait('!!document.querySelector(\'[data-thread-id="peer-deleted"]\')')
    await navAction('peer-deleted', '重命名')
    await run('forkQA.rejectCommand("threads.rename", "camp.not_found")')
    await key('Return')
    await wait('document.querySelector(".app-toast[role=status]")?.textContent.includes("这个会话已被删除。")')
    await wait('!document.querySelector(".camp-action-dialog, [data-thread-id=peer-deleted]")')
    await click('document.querySelector(".app-toast-close")')

    await navAction('other', '删除')
    const deleteButton = 'document.querySelector(".camp-action-dialog .danger-button")'
    const deleteWidth = await run(`${deleteButton}.offsetWidth`)
    await run('forkQA.rejectCommand("threads.delete", "camp.workspace_cleanup_pending", true)')
    await click(deleteButton)
    await wait(`getComputedStyle(${deleteButton}.querySelector('.busy-label-spinner')).opacity === '1'`)
    assert.equal(await run(`${deleteButton}.offsetWidth`), deleteWidth)
    await checkBusyColors(deleteButton)
    window.webContents.debugger.attach('1.3')
    await window.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }]
    })
    assert.equal(await run(`getComputedStyle(${deleteButton}.querySelector('.busy-label-spinner svg')).animationName`), 'none')
    await window.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [] })
    window.webContents.debugger.detach()
    await run('forkQA.releaseRejectedCommand()')
    await wait('document.querySelector(".camp-action-dialog [role=alert]")?.textContent === "工作区正在清理，请稍后重试。"')
    assert.equal(await run('document.querySelector(".error-banner")'), null)
    assert.equal(await run('document.body.textContent.includes("Raw command rejection")'), false)
    await key('Escape')
    await wait('!document.querySelector(".camp-action-dialog")')
    assert.equal(await run('!!document.querySelector(\'[data-thread-id="other"]\')'), true)

    await run('forkQA.showDeletionIssue("fixture-deletion"); forkQA.rejectCommand("threads.retryDeletion", "camp.deletion_not_found")')
    await wait('document.querySelector(".app-toast[role=alert]")?.textContent.includes("删除未完成，请重试。")')
    await click('document.querySelector(".app-toast[role=alert] .app-toast-action")')
    await wait('document.querySelector(".app-toast[role=status]")?.textContent.includes("找不到这次删除的记录。")')
    assert.equal(await run('document.querySelector(".app-toast[role=status] .app-toast-action")'), null)
    await click('document.querySelector(".app-toast-close")')

    // Two deterministic conflicts leave the error visible even after Composer takes focus.
    for (const theme of ['day', 'night', 'horizon', 'classic-red', 'ember']) {
      await run(`forkQA.theme(${JSON.stringify(theme)}); forkQA.showStopRun(2)`)
      await wait('!!document.querySelector(".run-presence-stop")')
      const before = await run('forkQA.calls.filter(call => call.method === "agentRuns.cancel").length')
      await click('document.querySelector(".run-presence-stop")')
      await wait('!!document.querySelector(".run-presence-stop-confirmation .danger-button")')
      await click('document.querySelector(".run-presence-stop-confirmation .danger-button")')
      await wait('document.querySelector(".error-banner strong")?.textContent === "停止未完成"')
      await click('document.querySelector(".camp-workspace form.composer [contenteditable=true]")')
      const state = await run(`(() => {
        const banner = document.querySelector('.error-banner')
        const main = banner.closest('main')
        const bounds = banner.getBoundingClientRect()
        const requests = forkQA.calls.filter(call => call.method === 'agentRuns.cancel').slice(${before})
        return {
          message: banner.querySelector('span:not(.error-icon)').textContent,
          visible: bounds.top >= main.getBoundingClientRect().top && bounds.bottom <= main.getBoundingClientRect().bottom,
          focused: document.activeElement?.getAttribute('contenteditable'),
          scrollTop: main.scrollTop,
          ids: requests.map(call => call.params.commandId),
          versions: requests.map(call => call.params.command.expectedVersion)
        }
      })()`)
      assert.equal(state.message, '执行状态刚刚更新，请再点一次停止。')
      assert.equal(state.visible, true)
      assert.equal(state.focused, 'true')
      assert.equal(state.scrollTop, 0)
      assert.equal(new Set(state.ids).size, 2)
      assert.deepEqual(state.versions, [1, 2])
      const screenshot = `stop-conflict-${theme}.png`
      await mkdir(output, { recursive: true })
      await writeFile(join(output, screenshot), (await window.webContents.capturePage()).toPNG())
      screenshots.push(screenshot)
      await click('document.querySelector(".error-banner [aria-label=关闭错误]")')
      await run('forkQA.clearStopRun()')
      await wait('!document.querySelector(".run-presence-stop")')
    }
    await run('forkQA.theme("day")')
    // Quick completion never flashes a loading toast. Visible loading lasts 600ms
    // while the actual copy/navigation can complete independently.
    await run('forkQA.trackLoading()');await menu();await select()
    await wait('(document.querySelector(".camp-nav-open[aria-current=page]")?.closest("[data-thread-id]")?.dataset.threadId??"").startsWith("copy-")')
    await pause(250);assert.deepEqual(await run('forkQA.loadingEvents'),[]);await quiet()
    const modelCopy=await active()
    const copiedAgentId=await run(`forkQA.threads.get(${JSON.stringify(modelCopy)}).messages.find(m=>m.authorType==='agent').id`)
    const copiedMessage=`[data-message-id="${copiedAgentId}"]`
    for(const record of ['null','undefined']) {
      await run(`forkQA.threads.get(${JSON.stringify(modelCopy)}).messages.filter(m=>m.authorType==='agent').forEach(m=>{m.runtimeModel=${record}})`)
      await row('other');await row(modelCopy)
      await wait(`!!document.querySelector(${JSON.stringify(copiedMessage)})`)
      assert.equal(await active(),modelCopy)
      assert.equal(await run(`!!document.querySelector(${JSON.stringify(`${copiedMessage} .message-model-summary`)})`),false)
      assert.equal(await run('!!document.querySelector(".thread-model-popover")'),false)
    }
    await row('source');await run('forkQA.trackLoading()');await fork();await run('forkQA.release()')
    await wait('(document.querySelector(".camp-nav-open[aria-current=page]")?.closest("[data-thread-id]")?.dataset.threadId??"").startsWith("copy-")')
    assert(await run('!!document.querySelector(".app-toast-spinner")'))
    await quiet()
    const loadingTiming=await run('forkQA.loadingEvents')
    assert.equal(loadingTiming.length,2);assert.equal(loadingTiming[0].visible,true);assert.equal(loadingTiming[1].visible,false)
    assert(loadingTiming[1].time-loadingTiming[0].time>=575,JSON.stringify(loadingTiming))
    await row('source')
    // Real mounted Composer continues to accept editing while the command waits.
    await fork();await openThreadMenu('source');
    assert(await run('[...document.querySelectorAll(".sidebar-action-menu-item")].some(e=>e.textContent.trim()==="分叉"&&e.hasAttribute("data-disabled"))'));await key('Escape');await click('document.querySelector("[contenteditable=true]")');await window.webContents.insertText('保留源草稿')
    await run('forkQA.release()');await wait('document.querySelector(".camp-nav-open[aria-current=page]")?.closest("[data-thread-id]")?.dataset.threadId.startsWith("copy-")')
    assert.equal(await run('document.querySelector("[contenteditable=true]").textContent'),'')
    await quiet()
    // Exercise the real ThreadWorkspace locator with the normalized API shape:
    // one copied source is navigable; the omitted source retains text and author.
    const quotedCopy=await active()
    const copiedQuoteTarget=await run(`forkQA.threads.get(${JSON.stringify(quotedCopy)}).messages[0].id`)
    await click('document.querySelector(".message-quotes-trigger")');await wait('!!document.querySelector(".message-quotes-popover")')
    assert.deepEqual(await run('[...document.querySelectorAll(".message-quote-jump")].map(e=>e.getAttribute("aria-disabled"))'),['false','true'])
    assert.equal(await run('document.querySelector(".message-quotes-trigger .message-quotes-authors").textContent'),'引用作者快照')
    assert(!(await run('document.querySelector(".message-quotes-popover").textContent')).includes('引用作者快照'))
    await click('document.querySelectorAll(".message-quote-jump")[1]')
    assert.equal(await active(),quotedCopy)
    assert((await run('document.querySelector(".message-quotes-popover").textContent')).includes('范围外仍保留的选文'))
    assert.equal(await run('!!document.querySelector(".message-quotes-popover-footer [role=alert]")'),false)
    await mkdir(output,{recursive:true});await writeFile(join(output,'quotes-after-fork.png'),(await window.webContents.capturePage()).toPNG());screenshots.push('quotes-after-fork.png')
    await click('document.querySelectorAll(".message-quote-jump")[0]')
    await wait(`document.activeElement?.getAttribute('data-message-quote-body')===${JSON.stringify(copiedQuoteTarget)}`)
    assert.equal(await run('document.activeElement.getAttribute("data-quote-owner")'),`thread:${quotedCopy}`)
    assert.equal(await run('!!document.querySelector(".message-quote-error")'),false);await key('Escape')
    await row('source');await wait('document.querySelector("[contenteditable=true]")?.textContent==="保留源草稿"')
    const userRow = '[data-message-id=review-message-1]'
    const openUserMenu = async () => {
      // The floating toolbar only accepts pointer events on hover or focus.
      const trigger = `document.querySelector('${userRow} .message-more-button')`
      await run(`${trigger}.focus()`)
      await click(trigger)
    }
    await openUserMenu()
    await wait('!!document.querySelector(".message-action-menu [role=separator]")')
    const userMenu = await run(`[...document.querySelectorAll('.message-action-menu [role=menuitem]')].map(item => ({
      label: item.textContent.trim(), icon: Boolean(item.querySelector('.sidebar-action-menu-icon')), danger: item.classList.contains('danger')
    }))`)
    assert.deepEqual(userMenu[0], { label: '编辑', icon: true, danger: false })
    assert.deepEqual(userMenu.at(-1), { label: '删除', icon: true, danger: true })
    await select()
    await wait(`!!document.querySelector('${userRow} .message-surface > .message-bubble > .revision-editor')`)
    const editing = await run(`(() => {
      const row = document.querySelector('${userRow}')
      const editor = row.querySelector('.revision-editor')
      const save = editor.querySelector('button[type=submit]')
      const time = row.querySelector('.message-action-time')
      const more = row.querySelector('.message-more-button .more-icon')
      const recipient = editor.querySelector('.revision-default-recipient')
      const probe = document.createElement('span')
      probe.style.color = 'var(--faint)'
      recipient.append(probe)
      const matchesRecipientColor = getComputedStyle(recipient).color === getComputedStyle(probe).color
      probe.remove()
      return {
        actions: !!row.querySelector('.message-action-line .message-copy-button'),
        timePadding: getComputedStyle(time).paddingTop,
        moreWidth: more.getBoundingClientRect().width,
        moreFill: getComputedStyle(more).fill === getComputedStyle(more).color,
        saveHeight: save.getBoundingClientRect().height,
        saveFont: getComputedStyle(save).fontSize,
        bubbleBorder: getComputedStyle(editor.parentElement).borderTopWidth,
        recipientBetweenEditorAndActions:
          editor.querySelector('.structured-mention-composer').getBoundingClientRect().bottom <= recipient.getBoundingClientRect().top &&
          recipient.getBoundingClientRect().bottom <= editor.querySelector('.revision-editor-actions').getBoundingClientRect().top,
        recipientFont: getComputedStyle(recipient).fontSize,
        recipientText: recipient.textContent,
        matchesRecipientColor
      }
    })()`)
    assert.deepEqual(editing, { actions: true, timePadding: '1px', moreWidth: 15, moreFill: true,
      saveHeight: 28, saveFont: '11.5px', bubbleBorder: '1px',
      recipientBetweenEditorAndActions: true, recipientFont: '11px', recipientText: '默认由队长 @洛可 接收', matchesRecipientColor: true })
    await click(`document.querySelector('${userRow} .revision-editor .quiet-button')`)
    await wait('!document.querySelector(".revision-editor")')
    assert.equal(await run('document.querySelector("[contenteditable=true]").textContent'), '保留源草稿')
    await openUserMenu()
    await wait('!!document.querySelector(".message-action-menu")')
    await select()
    await wait(`!!document.querySelector('${userRow} .revision-editor [contenteditable=true]')`)
    await click(`document.querySelector('${userRow} .revision-editor [contenteditable=true]')`)
    await window.webContents.insertText(' 更新')
    await mkdir(output, { recursive: true })
    await writeFile(join(output, 'inline-message-editor.png'), (await window.webContents.capturePage()).toPNG())
    screenshots.push('inline-message-editor.png')
    const saveSelector = `${userRow} .revision-editor button[type=submit]`
    const save = `document.querySelector('${saveSelector}')`
    const saveSpinner = `${save}.querySelector('.busy-label-spinner')`
    const editorCancel = `document.querySelector('${userRow} .revision-editor-actions .quiet-button')`
    const measureSave = () => run(`(() => {
      const save = ${save}
      const cancel = ${editorCancel}
      const bounds = save.getBoundingClientRect()
      const { color, backgroundColor, opacity } = getComputedStyle(save)
      return { x: bounds.x, width: bounds.width, cancelX: cancel.getBoundingClientRect().x,
        color, backgroundColor, opacity, label: save.textContent.trim() }
    })()`)
    const readySave = await measureSave()
    assert.equal(readySave.label, '保存')
    await run('forkQA.holdEdit()')
    await click(save)
    await wait(`forkQA.editPending() && ${save}.getAttribute('aria-busy') === 'true'`)
    assert.equal(await run(`${save}.disabled && ${editorCancel}.disabled`), true)
    assert.deepEqual(await measureSave(), readySave, 'Busy keeps the pressed button and its peer in place')
    assert.deepEqual(await run(`[
      getComputedStyle(${save}.querySelector('.busy-label-content')).transitionDelay,
      getComputedStyle(${saveSpinner}).transitionDelay,
      getComputedStyle(${editorCancel}).transitionDelay
    ]`), ['0.15s', '0.15s', '0.15s'])
    await wait(`getComputedStyle(${saveSpinner}).opacity === '1'`)
    assert.equal(await run(`getComputedStyle(${saveSpinner}.querySelector('svg')).width`), '14px')
    await checkBusyColors(save)
    await run('forkQA.releaseEdit(false)')
    await wait(`!!document.querySelector('${userRow} .revision-editor [role=alert]') && !${save}.disabled`)
    assert.equal(await run(`${save}.textContent.trim()`), '保存')
    assert.equal(await run(`getComputedStyle(${save}.querySelector('.busy-label-content')).opacity`), '1')
    assert.match(await run(`document.querySelector('${userRow} .revision-editor [contenteditable=true]').textContent`), /更新/)
    assert.equal(await run('!!document.querySelector(".public-message-edited")'), false)

    await run('forkQA.holdEdit()')
    await click(save)
    await wait('forkQA.editPending()')
    await run('forkQA.releaseEdit(true)')
    await wait('!document.querySelector(".revision-editor") && !!document.querySelector(".public-message-edited")')
    await wait('!document.documentElement.classList.contains("message-edit-transition")')
    assert.equal(await run(`document.querySelector('${userRow} .message-bubble').style.viewTransitionName`), '')
    assert.equal(await run('forkQA.calls.find(c => c.method === "thread.messages.edit").params.command.expectedContentRevision'), 1)
    assert.match(await run(`document.querySelector('${userRow} .message-bubble').textContent`), /更新/)
    await run('forkQA.language("en")')
    await wait('document.querySelector(".public-message-edited")?.textContent === "(edited)"')
    assert.deepEqual(await run(`(() => {
      const styles = getComputedStyle(document.querySelector('.public-message-edited'))
      return [styles.fontSize, styles.fontWeight, styles.marginInlineStart]
    })()`), ['11px', '400', '2.42px'])
    await run('forkQA.language("zh-CN")')
    const initialRequests=await count()
    await fork();await row('other');await run('forkQA.release()');await quiet()
    assert.equal(await active(),'other');assert.equal(await count(),initialRequests+1)
    await row('source');await fork();await row('other');await row('source');await run('forkQA.release()');await quiet()
    assert.equal(await active(),'source')
    assert.equal(await run('!!document.querySelector(".app-toast-action")'),false)
    // Known-target open failures stay quiet. The ordinary sidebar still opens
    // that copy once its full projection is available, with no repeated fork.
    await run('forkQA.failOpen()');await fork();await run('forkQA.release()');await quiet()
    assert.equal(await active(),'source')
    const failedTarget=await run('[...forkQA.receipts.values()].at(-1).payload.threadId'),attempts=await count()
    await run('forkQA.failOpen(false)')
    if(!await run(`!!document.querySelector('[data-thread-id="${failedTarget}"] .camp-nav-open')`))await click('document.querySelector(".show-more-camps")')
    await wait(`!!document.querySelector('[data-thread-id="${failedTarget}"] .camp-nav-open')`);await row(failedTarget)
    await wait(`document.querySelector('.camp-nav-open[aria-current=page]')?.closest('[data-thread-id]')?.dataset.threadId===${JSON.stringify(failedTarget)}`)
    assert.equal(await count(),attempts)
    // Draft persistence failure does not repeat the copy or introduce feedback.
    await row('source');await run('forkQA.failDraft()');await click('document.querySelector("[contenteditable=true]")');await window.webContents.insertText(' 尚未保存')
    await fork();await run('forkQA.release()');await quiet();assert.equal(await active(),'source')
    const afterSaveFailure=await count();await run('forkQA.failDraft(false)');await pause(100);assert.equal(await count(),afterSaveFailure)
    if(await run('!!document.querySelector(".error-banner")'))await click('document.querySelector(".error-banner .icon-button")')
    // An uncertain command keeps one explicit retry; receipt recovery does not
    // create another copy or restore the removed completion/opening prompt.
    await run('forkQA.lose()');await menu();await select();await wait('document.querySelector(".app-toast")?.textContent.includes("尚未确认")')
    await mkdir(output,{recursive:true});await writeFile(join(output,'fork-unknown-retry.png'),(await window.webContents.capturePage()).toPNG());screenshots.push('fork-unknown-retry.png')
    const uncertainAttempts=await count();await pause(3300)
    assert(await run('document.querySelector(".app-toast")?.textContent.includes("尚未确认")'))
    await click('document.querySelector(".app-toast-action")');await quiet()
    assert.equal(await count(),uncertainAttempts)
    await row('source');await run('forkQA.lose()');await menu();await select();await wait('document.querySelector(".app-toast")?.textContent.includes("尚未确认")')
    const attemptsBeforeExpiry = await count()
    await quiet()
    await menu()
    assert.equal(await run('document.querySelector(".message-action-menu [role=menuitem]").getAttribute("aria-disabled")'), null)
    await select()
    await quiet()
    assert.equal(await count(), attemptsBeforeExpiry, 'reopening the original entry reconciles the original request')
    await row('source');await run('forkQA.lose()');await menu();await select();await wait('document.querySelector(".app-toast")?.textContent.includes("尚未确认")')
    const copies=await run('forkQA.receipts.size');await window.webContents.reload()
    await wait('!!document.querySelector("[data-message-id=review-message-2]") && forkQA.calls.some(c=>c.method==="commands.reconcile")');await quiet()
    assert.equal(await count(),0);assert.equal(await run('forkQA.receipts.size'),copies)
    // Known deleted targets stay quiet; rejected commands auto-dismiss normally.
    await run('forkQA.dropTarget()');await menu();await select();await quiet();assert.equal(await active(),'source')
    const deletedAttempts=await count();await pause(250);assert.equal(await count(),deletedAttempts)
    await run('forkQA.reject()');await menu();await select();await wait('document.querySelector(".app-toast")?.textContent.includes("无法从这里分叉")')
    await quiet();assert.equal(await active(),'source')
    // The actual attachment queue retains newer navigation intent, even A→B→A.
    await run('forkQA.addAttachment()');await wait('forkQA.attachmentPending()');await fork();await run('forkQA.release()');await pause(120)
    await row('other');await row('source');await run('forkQA.releaseAttachment()');await quiet();assert.equal(await active(),'source')
    // Production Radix menus and AppToast across the agreed visual matrix.
    const geometry=[]
    await mkdir(output,{recursive:true})
    for(const language of ['zh-CN','en'])for(const theme of ['day','night','horizon','classic-red','ember'])for(const size of [[1040,700],[1440,920],[2560,1440]]) {
      window.setContentSize(...size);await run(`forkQA.language(${JSON.stringify(language)});forkQA.theme(${JSON.stringify(theme)})`);await pause(80)
      assert.deepEqual(await run('[innerWidth,innerHeight]'),size)
      await wait('!!document.querySelector(".public-agent-message.joins-next-message .message-actions.has-fork")')
      window.webContents.sendInputEvent({ type: 'mouseMove', x: 3, y: 3 })
      await run('document.activeElement?.blur()')
      await pause(140)
      const grouped = await run(`(() => {
        const row = document.querySelector('.public-agent-message.joins-next-message')
        const actions = row.querySelector('.message-actions.has-fork')
        const box = row.querySelector('[data-message-quote-body]').getBoundingClientRect()
        const rect = actions.getBoundingClientRect()
        const style = getComputedStyle(actions)
        return { position: style.position, inside: rect.top < box.bottom, visible: style.opacity === '1' }
      })()`)
      assert.equal(grouped.position, 'absolute')
      assert.equal(grouped.inside, true)
      assert.equal(grouped.visible, false)
      await menu()
      const measured=await run(`(()=>{const m=document.querySelector('.message-action-menu'),r=m.getBoundingClientRect(),items=[...m.querySelectorAll('[role=menuitem]')];return {labels:items.map(i=>i.textContent),width:r.width,inside:r.x>=0&&r.right<=innerWidth&&r.y>=0&&r.bottom<=innerHeight,minWidth:getComputedStyle(m).minWidth,items:items.map(i=>{const icon=i.querySelector('svg').getBoundingClientRect(),span=i.querySelector('span').getBoundingClientRect();return {icon:icon.width,delta:Math.abs(icon.y+icon.height/2-span.y-span.height/2)}})}})()`)
      assert.deepEqual(measured.labels,language==='en'?['Fork chat from here','Select messages','Delete']:['从此处分叉','多选','删除']);assert(measured.inside);assert.equal(measured.minWidth,'0px');assert(measured.items.every(i=>i.icon===16&&i.delta<1),JSON.stringify(measured))
      const name=`${language}-${theme}-${size.join('x')}.png`;await writeFile(join(output,name),(await window.webContents.capturePage()).toPNG());screenshots.push(name);geometry.push({language,theme,size,grouped,...measured});await key('Escape')
      await openThreadMenu('source');await pause(140)
      const labels=await run('[...document.querySelectorAll(".sidebar-action-menu:not(.message-action-menu) [role=menuitem]")].map(e=>e.textContent.trim())')
      assert(labels.includes(language==='en'?'Fork':'分叉')&&labels.includes(language==='en'?'Export':'导出'))
      const sidebar=`sidebar-${name}`;await writeFile(join(output,sidebar),(await window.webContents.capturePage()).toPNG());screenshots.push(sidebar);await key('Escape')
    }
    // 200% page zoom, keyboard trigger and reduced motion remain real browser behavior.
    window.setContentSize(1440,920);window.webContents.setZoomFactor(2);await pause(100)
    await run('document.querySelector("[data-message-id=review-message-2] .message-more-button").focus()');await key('Return');await wait('!!document.querySelector(".message-action-menu")');await pause(140)
    assert(await run('(()=>{const r=document.querySelector(".message-action-menu").getBoundingClientRect();return r.right<=innerWidth&&r.bottom<=innerHeight})()'))
    await writeFile(join(output,'zoom-200-keyboard.png'),(await window.webContents.capturePage()).toPNG());screenshots.push('zoom-200-keyboard.png');await key('Escape');window.webContents.setZoomFactor(1);await wait('innerWidth>1000');await pause(200)
    await run('forkQA.hold()');await menu();await select();await wait('!!document.querySelector(".app-toast-spinner")')
    const center=await run('(()=>{const r=document.querySelector(".app-toast").getBoundingClientRect(),a=document.querySelector(".navigation-shell").getBoundingClientRect();return Math.abs(r.x+r.width/2-a.x-a.width/2)})()');assert(center<1)
    await click('document.querySelector(".navigation-chrome-controls > .navigation-collapse-button")');await pause(180)
    assert(await run('(()=>{const r=document.querySelector(".app-toast").getBoundingClientRect();return Math.abs(r.x+r.width/2-innerWidth/2)<1})()'))
    window.setContentSize(1040,700);await pause(120);assert(await run('(()=>{const r=document.querySelector(".app-toast").getBoundingClientRect();return Math.abs(r.x+r.width/2-innerWidth/2)<1})()'))
    await window.webContents.debugger.attach('1.3');await window.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:true});await window.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
    assert.equal(await run('getComputedStyle(document.querySelector(".app-toast-spinner")).animationName'),'none')
    await window.webContents.debugger.sendCommand('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1})
    const point=await run('(()=>{const e=document.querySelector("[data-message-id=review-message-2] .message-more-button");e.scrollIntoView({block:"center"});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()')
    await window.webContents.debugger.sendCommand('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,id:0,radiusX:2,radiusY:2,force:1}]})
    await window.webContents.debugger.sendCommand('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await wait('!!document.querySelector(".message-action-menu")');await key('Escape')
    await writeFile(join(output,'loading-reduced-motion.png'),(await window.webContents.capturePage()).toPNG());screenshots.push('loading-reduced-motion.png')
    await window.webContents.debugger.sendCommand('Emulation.setTouchEmulationEnabled',{enabled:false})
    await click('document.querySelector(".app-toast-close")')
    await quiet()
    await run('forkQA.release()');await pause(100)
    await quiet()
    // Shared production portals stack independent owners and clean up in StrictMode.
    const toastGeometry=[]
    const dangerButton = `document.querySelector('.app-toast.is-danger .app-toast-action')`
    const measureDangerContrast = async (state, match) => {
      await wait(`${dangerButton}.matches(${JSON.stringify(match)})
        && ${dangerButton}.getAnimations().every(animation => animation.playState !== 'running')`)
      const { color, background } = await run(`(() => {
        const style = getComputedStyle(${dangerButton});
        return { color: style.color, background: style.backgroundColor };
      })()`)
      const ratio = contrastRatio(color, background)
      assert(ratio >= 4.5, `Danger action ${state} contrast is ${ratio.toFixed(2)}:1`)
      return ratio
    }
    for(const language of ['zh-CN','en'])for(const theme of ['day','night','horizon','classic-red','ember']) {
      window.setContentSize(1040,700)
      window.webContents.sendInputEvent({ type: 'mouseMove', x: 1, y: 100 })
      await run(`forkQA.language(${JSON.stringify(language)});forkQA.theme(${JSON.stringify(theme)})`)
      await run('forkQA.showToasts()')
      await wait('document.querySelectorAll(".app-toast").length===2')
      const measured = await run(`(() => {
        const host = document.querySelector('.app-toast-viewport');
        const shell = document.querySelector('.app-shell');
        const bounds = shell.getBoundingClientRect();
        const sampleColors = (color, background) => {
          const sample = document.createElement('div');
          sample.style.color = color;
          sample.style.backgroundColor = background;
          shell.append(sample);
          const style = getComputedStyle(sample);
          const colors = { color: style.color, background: style.backgroundColor };
          sample.remove();
          return colors;
        };
        const colors = {
          surface: sampleColors('var(--ink)', 'var(--surface-raised)'),
          primary: sampleColors('var(--conversation-action-contrast)', 'var(--conversation-action)'),
          secondary: sampleColors('var(--ink)', 'var(--surface-muted)'),
          danger: sampleColors('var(--danger)', 'color-mix(in srgb, var(--danger) 7%, var(--surface-raised))')
        };
        const rows = [...host.querySelectorAll('.app-toast')].map(toast => {
          const boundsOf = element => element.getBoundingClientRect();
          const box = boundsOf(toast);
          const message = boundsOf(toast.querySelector('.app-toast-message'));
          const close = toast.querySelector('.app-toast-close');
          const closeBox = boundsOf(close);
          const centerY = rect => rect.y + rect.height / 2;
          const centerX = rect => rect.x + rect.width / 2;
          const hit = (element, x, y) => element.contains(document.elementFromPoint(x, y));
          const verticalHit = (element, rect) => hit(element, centerX(rect), rect.top - 0.5)
            && hit(element, centerX(rect), rect.bottom + 0.5);
          const style = getComputedStyle(toast);
          const actions = [...toast.querySelectorAll('.app-toast-action')].map(action => {
            const actionBox = boundsOf(action);
            const actionStyle = getComputedStyle(action);
            return {
              aligned: Math.max(Math.abs(centerY(message) - centerY(actionBox)), Math.abs(centerY(closeBox) - centerY(actionBox))),
              height: actionBox.height,
              width: actionBox.width,
              hitArea: verticalHit(action, actionBox),
              borderWidth: actionStyle.borderTopWidth,
              borderColor: actionStyle.borderTopColor,
              colors: { color: actionStyle.color, background: actionStyle.backgroundColor }
            };
          });
          return {
            top: box.top, bottom: box.bottom, height: box.height,
            center: Math.abs(box.x + box.width / 2 - bounds.x - bounds.width / 2),
            inside: box.left >= bounds.left && box.right <= bounds.right,
            actions, appRegion: style.getPropertyValue('-webkit-app-region'),
            closeWidth: closeBox.width, closeHeight: closeBox.height, svg: !!close.querySelector('svg'), closeText: close.textContent,
            closeHitArea: verticalHit(close, closeBox) && hit(close, closeBox.left - 0.5, centerY(closeBox))
              && hit(close, closeBox.right + 0.5, centerY(closeBox)),
            role: toast.getAttribute('role'), live: toast.getAttribute('aria-live'),
            color: style.color, background: style.backgroundColor, pointer: style.pointerEvents
          };
        });
        return {
          hosts: document.querySelectorAll('.app-toast-viewport').length, parent: host.parentElement === shell,
          top: rows[0].top - bounds.top, gap: rows[1].top - rows[0].bottom, rows, colors,
          pointer: getComputedStyle(host).pointerEvents
        };
      })()`)
      assert.equal(measured.hosts,1);assert(measured.parent);assert.equal(measured.top,58);assert.equal(measured.gap,8);assert.equal(measured.pointer,'none')
      assert(measured.rows.every(r=>r.center<1&&r.inside&&r.height===40&&r.closeWidth===26&&r.closeHeight===26&&r.closeHitArea&&r.svg&&r.closeText===''&&r.pointer==='auto'&&r.appRegion==='no-drag'),JSON.stringify(measured))
      const actions = measured.rows.flatMap(row => row.actions.map(action => ({ ...action, role: row.role })))
      assert(actions.every(action => action.aligned < 1 && action.height === 26 && action.width >= 28 && action.hitArea
        && action.borderWidth === '1px' && action.borderColor === 'rgba(0, 0, 0, 0)'), JSON.stringify(measured))
      assert.deepEqual(measured.rows[0].actions.map(action => action.colors), [measured.colors.primary, measured.colors.secondary])
      assert.deepEqual(measured.rows[1].actions.map(action => action.colors), [measured.colors.danger])
      assert.equal(measured.rows[0].role,'status');assert.equal(measured.rows[0].live,'polite');assert.equal(measured.rows[1].role,'alert');assert.equal(measured.rows[1].live,'assertive')
      assert.equal(measured.rows[0].color,measured.colors.surface.color);assert.equal(measured.rows[0].background,measured.colors.surface.background);assert.equal(measured.rows[1].color,measured.colors.danger.color)
      const dangerContrast = { rest: await measureDangerContrast('rest', ':not(:hover, :active, :focus-visible)') }
      for (const [index, action] of actions.entries()) {
        const button = `document.querySelectorAll('.app-toast-action')[${index}]`
        const point = await run(`(() => {
          const bounds = ${button}.getBoundingClientRect();
          return { x: Math.round(bounds.x + bounds.width / 2), y: Math.round(bounds.y + bounds.height / 2) };
        })()`)
        window.webContents.sendInputEvent({ type: 'mouseMove', ...point })
        if (action.role === 'alert') dangerContrast.hover = await measureDangerContrast('hover', ':hover')
        window.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...point })
        try {
          await wait(`${button}.matches(':active')`)
          assert.equal(await run(`getComputedStyle(${button}).transform`), 'none')
          if (action.role === 'alert') dangerContrast.pressed = await measureDangerContrast('pressed', ':active')
        } finally {
          window.webContents.sendInputEvent({ type: 'mouseMove', x: 1, y: 100 })
          window.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, x: 1, y: 100 })
        }
      }
      await run(`document.querySelector('.app-toast.is-danger .app-toast-action').focus()`);await key('Tab');await key('Tab',['shift'])
      assert.equal(await run(`document.activeElement===document.querySelector('.app-toast.is-danger .app-toast-action')`),true)
      dangerContrast.focus = await measureDangerContrast('focus', ':focus-visible:not(:hover)')
      const name=`toast-${language}-${theme}.png`;await writeFile(join(output,name),(await window.webContents.capturePage()).toPNG());screenshots.push(name);toastGeometry.push({language,theme,...measured,dangerContrast})
      await key('Return')
      await wait('document.querySelectorAll(".app-toast").length===1')
      await click(`document.querySelector('.app-toast-action + .app-toast-action')`);await wait('!document.querySelector(".app-toast-viewport")')
      assert.deepEqual(await run('forkQA.probeActions'),['close:danger','retry','close:neutral','view'])
    }
    const reducedMotion = { name: 'prefers-reduced-motion', value: 'reduce' }
    const forcedColorBorders = []
    await window.webContents.debugger.sendCommand('Page.enable')
    for (const scheme of ['light', 'dark']) {
      await window.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [
        reducedMotion, { name: 'forced-colors', value: 'active' }, { name: 'prefers-color-scheme', value: scheme }
      ] })
      await run('forkQA.showToasts()')
      await wait('document.querySelectorAll(".app-toast").length === 2 && matchMedia("(forced-colors: active)").matches')
      const borders = await run(`[...document.querySelectorAll('.app-toast-action')].map(button => {
        const style = getComputedStyle(button);
        return {
          width: style.borderTopWidth, style: style.borderTopStyle, color: style.borderTopColor,
          background: style.backgroundColor, surface: getComputedStyle(button.closest('.app-toast')).backgroundColor
        };
      })`)
      assert(borders.length > 0)
      for (const border of borders) {
        assert.equal(border.width, '1px')
        assert.equal(border.style, 'solid')
        assert(contrastRatio(border.color, border.background) >= 3, JSON.stringify(border))
        assert(contrastRatio(border.color, border.surface) >= 3, JSON.stringify(border))
      }
      const name = `toast-forced-colors-${scheme}.png`
      await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
      const { data } = await window.webContents.debugger.sendCommand('Page.captureScreenshot', { format: 'png' })
      await writeFile(join(output, name), Buffer.from(data, 'base64'))
      screenshots.push(name)
      forcedColorBorders.push({ scheme, borders })
      await run('forkQA.clearToasts()')
      await quiet()
    }
    await window.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [reducedMotion] })
    window.webContents.setZoomFactor(2)
    await run(`forkQA.showToasts('A long conversation title '.repeat(8))`)
    await wait('document.querySelectorAll(".app-toast").length===2')
    const zoomed=await run(`[...document.querySelectorAll('.app-toast')].every(t=>{const r=t.getBoundingClientRect(),m=t.querySelector('.app-toast-message'),a=t.querySelector('.app-toast-action').getBoundingClientRect();return r.left>=16&&r.right<=innerWidth-16&&m.scrollWidth<=m.clientWidth+1&&Math.abs(r.y+r.height/2-a.y-a.height/2)<1})`)
    assert(zoomed)
    await writeFile(join(output,'toast-zoom-200-long.png'),(await window.webContents.capturePage()).toPNG());screenshots.push('toast-zoom-200-long.png')
    await run('forkQA.clearToasts()');await wait('!document.querySelector(".app-toast-viewport")');window.webContents.setZoomFactor(1)
    window.webContents.sendInputEvent({ type: 'mouseMove', x: 1, y: 100 })
    await run('forkQA.showTimedToasts()')
    await wait('document.querySelectorAll(".app-toast").length===2')
    await wait('forkQA.probeActions.includes("close:plain")')
    assert.deepEqual(await run('forkQA.probeActions'), ['close:plain'])
    await run('document.querySelector(".app-toast[role=alert] .app-toast-close").focus()')
    await pause(2100)
    assert.deepEqual(await run('forkQA.probeActions'), ['close:plain'], 'keyboard focus pauses the clock')
    const errorPoint = await run(`(() => {
      const bounds = document.querySelector('.app-toast[role=alert]').getBoundingClientRect()
      return { x: Math.round(bounds.x + bounds.width / 2), y: Math.round(bounds.y + bounds.height / 2) }
    })()`)
    window.webContents.sendInputEvent({ type: 'mouseMove', ...errorPoint })
    await wait('document.querySelector(".app-toast[role=alert]").matches(":hover")')
    await run('document.activeElement.blur()')
    await pause(2100)
    assert.deepEqual(await run('forkQA.probeActions'), ['close:plain'], 'hover still pauses after blur')
    window.webContents.sendInputEvent({ type: 'mouseMove', x: 1, y: 100 })
    await pause(400)
    assert.deepEqual(await run('forkQA.probeActions'), ['close:plain'], 'leaving resumes the remaining time')
    await quiet()
    assert.deepEqual(await run('forkQA.probeActions'), ['close:plain', 'close:error'])

    await run('forkQA.showPersistentToasts()')
    await wait('document.querySelectorAll(".app-toast").length===2')
    await pause(5500)
    assert.equal(await run('document.querySelectorAll(".app-toast").length'), 2)
    assert.deepEqual(await run('forkQA.probeActions'), [])
    assert.equal(await run('document.querySelectorAll(".app-toast[role=status] button").length'), 1)
    assert.equal(await run('document.querySelectorAll(".app-toast[role=alert] button").length'), 1)
    assert.equal(await run('document.querySelector(".app-toast[role=status] .app-toast-close") === null'), true)

    await run(`(() => {
      const viewport = document.querySelector('.app-toast-viewport');
      window.toastFixture = { viewport, shell: viewport.parentElement, messages: [...viewport.children] };
      viewport.remove();
    })()`)
    const retained = `document.querySelector('.app-toast-viewport') === toastFixture.viewport
      && toastFixture.messages.every((toast, index) => toast === toastFixture.viewport.children[index])`
    await wait(`${retained} && toastFixture.viewport.parentElement === toastFixture.shell`)
    await run(`toastFixture.shell.classList.remove('app-shell'); toastFixture.viewport.remove()`)
    await wait(`${retained} && toastFixture.viewport.parentElement === document.body`)
    await run(`(() => {
      const wrapper = document.createElement('div');
      toastFixture.replacement = document.createElement('div');
      toastFixture.replacement.className = 'app-shell';
      wrapper.append(toastFixture.replacement);
      document.body.append(wrapper);
    })()`)
    await wait(`${retained} && toastFixture.viewport.parentElement === toastFixture.replacement`)
    await run('toastFixture.replacement.parentElement.hidden = true')
    await wait(`${retained} && toastFixture.viewport.parentElement === document.body`)
    await run(`toastFixture.shell.classList.add('app-shell'); toastFixture.replacement.parentElement.remove()`)
    await wait(`${retained} && toastFixture.viewport.parentElement === toastFixture.shell`)
    const retryButton = `document.querySelector('.app-toast[role=status] .app-toast-action')`
    await run(`toastFixture.retry = ${retryButton}; toastFixture.retry.focus()`)
    await key('Return')
    await wait(`forkQA.languageReads() === 2 && ${retryButton}.getAttribute('aria-disabled') === 'true'
      && ${retryButton}.closest('.app-toast').getAttribute('aria-busy') === 'true'
      && !!document.querySelector('.app-toast-spinner')`)
    assert.equal(await run(`document.activeElement === toastFixture.retry && ${retryButton} === toastFixture.retry`), true)
    await key('Return')
    await run('toastFixture.retry.click()')
    assert.equal(await run('forkQA.languageReads()'), 2)
    await run('forkQA.finishLanguageRead(false)')
    await wait(`!${retryButton}.hasAttribute('aria-disabled') && !document.querySelector('.app-toast-spinner')`)
    assert.equal(await run(`document.activeElement === toastFixture.retry && ${retryButton} === toastFixture.retry`), true)
    assert.equal(await run(retained), true)
    await key('Return')
    await wait('forkQA.languageReads() === 3')
    await run('forkQA.finishLanguageRead(true)')
    await wait('document.querySelector(".app-toast[role=status]") === null')
    await click(`document.querySelector('.app-toast[role=alert] .app-toast-close')`)
    await quiet()
    assert.deepEqual(await run('forkQA.probeActions'), ['close:until-closed'])
    await run('forkQA.clearToasts()')
    await wait('!document.querySelector(".app-toast-viewport")')
    await run('forkQA.showPersistentToasts()')
    await wait('document.querySelector(".app-toast-viewport") === toastFixture.viewport')
    await run('forkQA.clearToasts()')
    await wait('!document.querySelector(".app-toast-viewport")')

    assert.deepEqual(await run('forkQA.errors'),[]);assert.deepEqual(errors,[])
    const report={ok:true,channel:'automatic_acceptance',adapter:'controlled transport; real BusinessApp/Composer/Radix/AppToast',userData:process.argv[3],core:false,runtime:false,geometry,toastGeometry,forcedColorBorders,loadingTiming,screenshots,verified:['Web preference failure recovers in the original Thread by keyboard','open timeout preserves current page and language notice through retry','unavailable default lead refreshes the roster and sends neutral feedback','one stop version retry and visible feedback in five themes','editing during fork','empty copy Composer','copied quote locates the current Thread message','source-less quote retains text and captured author','source draft preserved','A→B','A→B→A','no completion prompt after leaving source','no opening-failure prompt','ordinary sidebar opens known copy without refork','deleted target stays quiet','fork rejection auto-dismisses','quick fork never flashes loading','visible fork loading lasts at least 600ms without delaying navigation','async attachment save and newer navigation','draft save failure','lost response and refresh receipt','same-author grouped actions float above the bubble on hover','five themes','Chinese/English','three window sizes','200% keyboard menu','native touch menu','App-centered loading across sidebar/resize','reduced motion','shared toast stack and StrictMode cleanup','solid primary, tonal secondary and danger actions','SVG close and no movement while pressed','28px hit areas','danger text contrast in all interaction states','visible forced-color borders','persistent toasts stay until closed or resolved','language re-read preserves focus on failure and clears on success','retained portal follows replacement and hidden shells','hover and focus pause the remaining time','inline editor stays in the message bubble with its actions','toast keyboard actions','200% zoom long message containment','neutral/danger colors in five palettes']}
    await writeFile(join(output,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({ok:true,output,verified:report.verified}));app.exit(0)
  }catch(error){console.error(error.stack??error);console.error(await run('JSON.stringify(forkQA.calls.slice(-12))').catch(()=>''));app.exit(1)}
})

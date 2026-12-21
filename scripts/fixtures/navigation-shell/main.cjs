const assert = require('node:assert/strict')
const { mkdirSync, writeFileSync } = require('node:fs')
const { isAbsolute, join, dirname } = require('node:path')
const { app, BrowserWindow } = require('electron')
const [renderer, userData] = process.argv.slice(2)
assert(isAbsolute(renderer) && isAbsolute(userData))
mkdirSync(userData, { recursive: true })
app.setPath('userData', userData)
app.setPath('sessionData', join(userData, 'session'))
app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: process.platform === 'linux' || process.platform === 'win32', width: 1040, height: 700, useContentSize: true, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false } })
  const run = async code => {
    try { return await window.webContents.executeJavaScript(code, true) }
    catch (error) { throw new Error('Navigation fixture evaluation failed: ' + code.slice(0, 240), { cause: error }) }
  }
  const settle = () => run('window.navigationTest.settle()')
  const frame = () => run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
  const width = () => run('document.querySelector(".unified-sidebar").getBoundingClientRect().width')
  const checkSearchAlignment = async (expectedRight, scrolls) => {
    const layout = await run(`(() => {
      const list = document.querySelector('.navigation-scroll')
      const right = selector => document.querySelector(selector).getBoundingClientRect().right
      return { search: right('.rail-search-button'), primary: right('.new-conversation-button'),
        scrolls: list.scrollHeight > list.clientHeight, gutter: list.offsetWidth - list.clientWidth }
    })()`)
    assert.equal(layout.scrolls, scrolls, 'Fixture covers the expected list overflow state')
    assert.equal(layout.primary, expectedRight)
    assert.equal(layout.search, layout.primary, 'Search aligns with the primary navigation rows')
    if (!scrolls) assert.equal(layout.gutter, 0, 'Short lists keep their full width')
  }
  const point = selector => run(`(() => {const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+Math.min(350,r.height/2))}})()`)
  let mousePressed = false
  const mouse = (type, p) => {
    if (type === 'mouseDown') mousePressed = true
    if (type === 'mouseUp') mousePressed = false
    window.webContents.sendInputEvent({ type, ...p, button: 'left', clickCount: 1, modifiers: mousePressed ? ['leftButtonDown'] : [] })
  }
  const key = async (keyCode, modifiers = []) => { window.webContents.sendInputEvent({type:'keyDown',keyCode,modifiers}); window.webContents.sendInputEvent({type:'keyUp',keyCode,modifiers}); await settle() }
  const drag = async (delta, release = true) => { const p=await point('.navigation-resize-handle'); mouse('mouseMove',p); mouse('mouseDown',p); await settle(); const end={...p,x:p.x+delta}; mouse('mouseMove',end); await frame(); if(release) {mouse('mouseUp',end);await settle()} return {start:p,end} }
  const click = async selector => {const p=await point(selector);mouse('mouseMove',p);mouse('mouseDown',p);mouse('mouseUp',p);await settle()}
  const newConversation = '.navigation-new-conversation-button'
  const checkNewConversation = async (title, host) => {
    const layout = await run(`(() => {
      const button = document.querySelector('${host} ${newConversation}')
      const rect = button.getBoundingClientRect()
      const pen = button.querySelector('svg')
      const panel = document.querySelector('${host} .navigation-collapse-button svg')
      const glyphHeight = svg => svg.getBBox().height * svg.getScreenCTM().d
      return { label: button.getAttribute('aria-label'), title: button.title,
        icon: pen.dataset.navigationIcon, width: rect.width, iconSize: pen.getBoundingClientRect().height,
        stroke: parseFloat(getComputedStyle(pen).strokeWidth),
        sameHeight: Math.abs(glyphHeight(pen) - glyphHeight(panel)) < 0.1,
        gap: rect.left - button.previousElementSibling.getBoundingClientRect().right }
    })()`)
    assert.deepEqual(layout, { label: '新对话', title, icon: 'square-pen', width: 30, iconSize: 14, stroke: 2.05, sameHeight: true, gap: 8 })
    const before = await run('window.navigationTest.actions.length')
    await click(newConversation)
    assert.deepEqual(await run(`window.navigationTest.actions.slice(${before})`), ['new-chat'])
    assert.equal(await width(), 0)
  }
  const capture = async name => writeFileSync(join(dirname(userData),name+'.png'),(await window.webContents.capturePage()).toPNG())
  try {
    await window.loadFile(renderer); await settle()
    await run(`window.pointerEvents=[];for(const type of ['pointerdown','pointermove','pointerup','gotpointercapture','lostpointercapture','pointercancel'])document.addEventListener(type,e=>window.pointerEvents.push({type,x:e.clientX,buttons:e.buttons,primary:e.isPrimary,target:e.target.className}),true)`)
    const desktopPinned = await run(`(()=>{
      const pinned=document.querySelector('.pinned-navigation > .camp-nav-row')
      const ordinary=document.querySelector('[data-thread-id="rvcamp_01h47kvsy5fk1shh6w1g60eec1"]')
      const open=pinned?.querySelector('.camp-nav-open')
      const icon=pinned?.querySelector('.pinned-camp-icon')
      const status=pinned?.querySelector('.camp-status-slot')
      const ordinaryStatus=ordinary?.querySelector('.camp-status-cluster')
      const cluster=pinned?.querySelector('.camp-status-cluster')
      const unread=status?.querySelector('.camp-unread-dot')
      const title=pinned?.querySelector('.truncate')?.getBoundingClientRect()
      const ordinaryTitle=ordinary?.querySelector('.truncate')?.getBoundingClientRect()
      if(!pinned||!ordinary||!open||!icon||!status||!ordinaryStatus||!unread||!title||!ordinaryTitle)return null
      const iconRect=icon.getBoundingClientRect(),statusRect=status.getBoundingClientRect()
      const ordinaryStatusRect=ordinaryStatus.getBoundingClientRect(),unreadRect=unread.getBoundingClientRect()
      return {
        iconDisplay:getComputedStyle(icon).display,
        iconWidth:iconRect.width,
        iconHidden:icon.getAttribute('aria-hidden'),
        statusWidth:statusRect.width,
        statusHeight:statusRect.height,
        statusKind:cluster.dataset.status,
        ordinaryStatusKind:ordinaryStatus.dataset.status,
        statusCenterDelta:Math.abs(cluster.getBoundingClientRect().right-ordinaryStatusRect.right),
        unreadWidth:unreadRect.width,
        unreadCenterDelta:Math.hypot((statusRect.left+statusRect.width/2)-(unreadRect.left+unreadRect.width/2),(statusRect.top+statusRect.height/2)-(unreadRect.top+unreadRect.height/2)),
        leadingMarkers:document.querySelectorAll('#global-navigation .camp-marker-slot').length,
        openPosition:getComputedStyle(open).position,
        rowLabel:open.getAttribute('aria-label'),
        titleDelta:Math.abs(title.left-ordinaryTitle.left)
      }
    })()`)
    assert.ok(desktopPinned, 'Desktop pinned and ordinary conversation rows are visible')
    assert.ok(['flex','inline-flex'].includes(desktopPinned.iconDisplay),'Desktop pinned conversation shows its bubble icon')
    assert.equal(desktopPinned.iconWidth,17,'Desktop bubble icon uses the shared navigation glyph slot')
    assert.equal(desktopPinned.iconHidden,'true','Visible row text keeps the decorative bubble out of the accessibility tree')
    assert.equal(desktopPinned.statusWidth,12,'Desktop status slot is 12px wide')
    assert.equal(desktopPinned.statusHeight,12,'Desktop status slot is 12px high')
    assert.equal(desktopPinned.statusKind,'unread','Desktop unread state uses the trailing slot')
    assert.equal(desktopPinned.ordinaryStatusKind,'none','Desktop idle state preserves an empty trailing slot')
    assert.ok(desktopPinned.statusCenterDelta<1,'Desktop status slots share one trailing axis')
    assert.equal(desktopPinned.unreadWidth,7,'Desktop unread dot stays 7px inside the status slot')
    assert.ok(desktopPinned.unreadCenterDelta<1,'Desktop unread dot is centered inside the status slot')
    assert.equal(desktopPinned.leadingMarkers,0,'Desktop navigation has no leading status marker')
    assert.equal(desktopPinned.openPosition,'relative','Desktop row keeps its stable positioning context')
    assert.equal(desktopPinned.rowLabel,'置顶对话，有新回复')
    assert.ok(desktopPinned.titleDelta<1,'Desktop pinned and project conversation titles share one text baseline')
    await capture('desktop-pinned-conversation-day')
    const pinnedSection = '.pinned-navigation .navigation-section-toggle'
    const projectsSection = '.navigation-projects .navigation-section-toggle'
    const isExpanded = selector => run(`document.querySelector(${JSON.stringify(selector)}).getAttribute('aria-expanded') === 'true'`)
    for (const selector of [pinnedSection, projectsSection]) {
      await click(selector)
      assert.equal(await isExpanded(selector), false)
    }
    assert.equal(await run("document.querySelectorAll('.pinned-navigation .camp-nav-row, .navigation-projects .camp-nav-group').length"), 0)
    assert.equal(await run("document.querySelector('.navigation-projects .section-create-button')?.disabled"), false)
    mouse('mouseMove', { x: 650, y: 80 }); await settle()
    assert.equal(await run("getComputedStyle(document.querySelector('.section-create-button')).opacity"), '0', 'A pointer click on the heading does not leave the plus visible')
    await new Promise(resolve => { window.webContents.once('did-finish-load', resolve); window.reload() }); await settle()
    for (const selector of [pinnedSection, projectsSection]) {
      assert.equal(await isExpanded(selector), false, 'Reload preserves each section preference')
      await click(selector)
      assert.equal(await isExpanded(selector), true)
    }
    const runningSelector='[data-thread-id="rvcamp_01h47kvsy5fk1shh6w1g60eec2"]'
    const status = selector => run(`(() => {
      const row=document.querySelector(${JSON.stringify(selector)}),open=row.querySelector('.camp-nav-open'),cluster=row.querySelector('.camp-status-cluster'),menu=row.querySelector('.camp-row-actions'),title=row.querySelector('.truncate'),spinner=row.querySelector('.camp-loading-spinner');
      return {status:cluster.dataset.status,visibility:getComputedStyle(cluster).visibility,menuOpacity:getComputedStyle(menu).opacity,
        rowHeight:row.getBoundingClientRect().height,titleX:title.getBoundingClientRect().x,titleWidth:title.getBoundingClientRect().width,
        rowRight:row.getBoundingClientRect().right,menuRight:menu.getBoundingClientRect().right,
        color:spinner&&getComputedStyle(spinner).borderTopColor,slots:cluster.children.length,label:open.getAttribute('aria-label')}
    })()`)
    const moveAway = async () => {await click('textarea');await settle()}
    const context = async selector => {
      const p=await point(selector)
      window.webContents.sendInputEvent({type:'mouseMove',...p})
      window.webContents.sendInputEvent({type:'mouseDown',...p,button:'right',clickCount:1})
      window.webContents.sendInputEvent({type:'mouseUp',...p,button:'right',clickCount:1})
      await settle();return p
    }
    const menuLabels=()=>run('[...document.querySelectorAll(".sidebar-action-menu-item")].map(item=>item.textContent.trim())')
    const selectItem = async text => {
      const p=await run(`(() => {const item=[...document.querySelectorAll('.sidebar-action-menu-item')].find(item=>item.textContent.trim()===${JSON.stringify(text)});const r=item.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`)
      mouse('mouseMove',p);mouse('mouseDown',p);mouse('mouseUp',p);await settle()
    }
    const qa = 'window.navigationTest'
    const ordinaryId = 'rvcamp_01h47kvsy5fk1shh6w1g60eec1'
    const ordinaryRow = `[data-thread-id="${ordinaryId}"]`
    const quickChat = '[data-group="quick-chat"]'
    const project = '[data-group="directory:/fixture/rovai-ai"]'
    await run(`${qa}.setDraft(true)`); await settle()
    assert.equal(await run(`document.querySelector('${ordinaryRow}') !== null`), false)
    await run(`${qa}.setDraft(false)`); await settle()

    await click(pinnedSection)
    await run(`${qa}.setPinSaveFailed(true)`); await settle()
    await click(ordinaryRow + ' .camp-row-action:first-child')
    assert.equal(await isExpanded(pinnedSection), false)
    await run(`${qa}.setPinSaveFailed(false)`); await settle()
    await click(ordinaryRow + ' .camp-row-action:first-child')
    assert.equal(await isExpanded(pinnedSection), true)
    await click(projectsSection)
    await click(ordinaryRow + ' .camp-row-action:first-child')
    assert.equal(await isExpanded(projectsSection), true, 'Unpinning a Quick Chat reveals Projects')
    assert.equal(await run(`!!document.querySelector('${quickChat} ${ordinaryRow}')`), true)
    await context(project + ' .project-select-row'); await selectItem('置顶项目')
    await click(runningSelector + ' .camp-row-action:first-child')
    await click(projectsSection)
    await click(runningSelector + ' .camp-row-action:first-child')
    assert.equal(await isExpanded(projectsSection), false)
    assert.equal(await run(`!!document.querySelector('.pinned-navigation ${project} ${runningSelector}')`), true)
    await context(project + ' .project-select-row'); await selectItem('取消置顶项目')
    assert.equal(await isExpanded(projectsSection), true)
    await run(`${qa}.visit('rvcamp_01h47kvsy5fk1shh6w1g60eec0')`); await settle()
    await click(pinnedSection)
    assert.equal(await run(`document.querySelector('${pinnedSection}').getAttribute('aria-description')`), '所选会话：置顶对话')
    assert.equal(await run("document.querySelectorAll('#global-navigation [aria-current=page]').length"), 1)
    await run(`${qa}.visit('${ordinaryId}')`); await settle()
    await run(`${qa}.visit('rvcamp_01h47kvsy5fk1shh6w1g60eec0')`); await settle()
    assert.equal(await isExpanded(pinnedSection), true, 'Revisiting an individually pinned conversation reveals its section')
    await new Promise(resolve => { window.webContents.once('did-finish-load', resolve); window.reload() }); await settle()
    await moveAway()
    const defaultStatus=await status(runningSelector)
    assert.equal(defaultStatus.status,'loading-unread')
    assert.equal(defaultStatus.slots,2,'Running and unread have independent status slots')
    assert.equal(defaultStatus.visibility,'visible')
    assert.equal(defaultStatus.menuOpacity,'0')
    assert.equal(defaultStatus.rowHeight,28)
    assert.equal(defaultStatus.color,'rgb(122, 125, 128)','The running ring is neutral gray in Day')
    assert.equal(await run('getComputedStyle(document.querySelector(".selected .camp-row-actions")).opacity'),'0','Selected rows keep actions hidden by default')
    assert.equal(await run('getComputedStyle(document.querySelector(".group-create-button")).opacity'),'0','Project creation stays hidden by default')
    const quickChatHeading = '[data-group="quick-chat"] .project-heading-row'
    const toggleQuickChat = async () => {
      await run(`document.querySelector(${JSON.stringify(quickChatHeading + ' .project-select-row')}).click()`)
      await settle()
    }
    await toggleQuickChat()
    assert.equal(await run(`!!document.querySelector('${quickChatHeading} .camp-status-cluster')`), false,
      'The independently pinned unread Thread is excluded from collapsed Quick Chat')
    const pinnedSelector = '.pinned-navigation > .camp-nav-row.selected'
    const rowStyle = (selector, property) => run(`getComputedStyle(document.querySelector(${JSON.stringify(selector)}))[${JSON.stringify(property)}]`)
    assert.notEqual(await rowStyle(pinnedSelector, 'backgroundColor'), 'rgba(0, 0, 0, 0)')
    assert.notEqual(await rowStyle(quickChatHeading, 'backgroundColor'), await rowStyle(pinnedSelector, 'backgroundColor'),
      'Folding the original group of a separately pinned Thread preserves a single selection fill')
    window.webContents.debugger.attach('1.3')
    try {
      await window.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] })
      await frame()
      assert.equal(await rowStyle(pinnedSelector, 'outlineStyle'), 'solid')
      assert.equal(await rowStyle(quickChatHeading, 'outlineStyle'), 'none', 'High contrast marks only the independently pinned Thread')
    } finally {
      await window.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [] })
      window.webContents.debugger.detach()
    }
    await toggleQuickChat()
    await capture('sidecar-v3-default-day')
    const hoverPoint=await point(runningSelector);mouse('mouseMove',hoverPoint);await settle()
    const hoverStatus=await status(runningSelector)
    assert.equal(hoverStatus.visibility,'hidden')
    assert.equal(hoverStatus.menuOpacity,'1')
    assert.equal(defaultStatus.titleWidth-hoverStatus.titleWidth,14,'Two shortcut buttons take 58px instead of the two status slots’ 44px')
    assert.equal(hoverStatus.titleX,defaultStatus.titleX)
    assert.equal(hoverStatus.rowRight-hoverStatus.menuRight,1,'Shortcuts are at the far right')
    await capture('sidecar-v3-hover')
    const second = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false } })
    await second.loadFile(renderer)
    await second.webContents.executeJavaScript('window.navigationTest.settle()', true)
    const other = source => second.webContents.executeJavaScript(source, true)
    await require('./project-folder-order.cjs')({ run, other, mouse, key, frame, settle, point, context, selectItem })
    second.destroy()
    const opensBefore=await run('window.navigationTest.actions.length')
    const p=await context(runningSelector)
    assert.deepEqual(await menuLabels(),['置顶','标记已读','重命名','复制会话链接','归档','删除'])
    assert.equal(await run('window.navigationTest.actions.length'),opensBefore,'Right click never opens a Thread')
    const popup=await run('(()=>{const r=document.querySelector(".sidebar-action-menu").getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom}})()')
    assert.ok(Math.abs(popup.x - p.x) < 2 && Math.min(Math.abs(popup.y - p.y), Math.abs(popup.bottom - p.y)) < 2,
      `Context menu follows the pointer on either side of the anchor: ${JSON.stringify({ popup, pointer: p })}`)
    assert.ok(popup.right<=1032&&popup.bottom<=692,'Menu fits inside window bounds')
    await capture('sidecar-v3-thread-menu')
    await selectItem('标记已读');await moveAway()
    assert.equal((await status(runningSelector)).status,'loading','Mark read preserves running')
    await context(runningSelector);await selectItem('标记未读');await moveAway()
    assert.equal((await status(runningSelector)).status,'loading-unread')
    await run('window.navigationTest.setRunning(false)');await settle();await moveAway()
    assert.equal((await status(runningSelector)).status,'unread','Run completion preserves manual unread')
    await new Promise(resolve=>{window.webContents.once('did-finish-load',resolve);window.reload()});await settle();await moveAway()
    assert.equal(await run('window.navigationTest.threadReadStates.rvcamp_01h47kvsy5fk1shh6w1g60eec2.manualUnread'),true,'Manual unread survives reload')
    await run(`document.querySelector(${JSON.stringify(runningSelector+' .camp-nav-open')}).focus()`);await key('F10',['shift'])
    assert.equal(await run('Boolean(document.querySelector(".sidebar-action-menu"))'),true,'Keyboard shares the same menu')
    await key('Escape')
    assert.equal(await run('document.activeElement.className'),'camp-nav-open','Escape restores row focus')
    await context(runningSelector)
    await click('textarea')
    assert.equal(await run('Boolean(document.querySelector(".sidebar-action-menu"))'),false,'Outside pointer dismisses the menu')
    assert.equal(await run('document.activeElement.className === "camp-nav-open"'),false,'A later pointer dismissal never reuses Escape focus restoration')
    await click('textarea')
    assert.equal(await run('document.activeElement.tagName'),'TEXTAREA','The composer keeps its normal focus after dismissal')
    for (const selector of ['.camp-nav-open', '.camp-row-action:first-child', '.camp-row-action:last-child']) {
      const target = runningSelector + ' ' + selector
      for (const keyName of ['F10', 'ContextMenu']) {
        await run(`document.querySelector(${JSON.stringify(target)}).focus()`)
        if (keyName === 'F10') await key('F10',['shift'])
        else {
          window.webContents.debugger.attach('1.3')
          try {
            for (const type of ['keyDown','keyUp']) await window.webContents.debugger.sendCommand('Input.dispatchKeyEvent',
              { type, key:'ContextMenu', code:'ContextMenu', windowsVirtualKeyCode:93 })
          } finally { window.webContents.debugger.detach() }
          await settle()
        }
        assert.ok((await menuLabels()).includes('归档'), `${keyName} opens the full menu from ${selector}`)
        await key('Escape')
        assert.equal(await run(`document.activeElement === document.querySelector(${JSON.stringify(target)})`),true)
      }
    }
    await click(runningSelector+' .camp-nav-open')
    assert.equal(await run('window.navigationTest.actions.at(-1)'),'open-thread','Closing context menus leaves the next click usable')
    const projectSelector='[data-group="directory:/fixture/rovai-ai"] .project-heading-row'
    const expanded=await run(`document.querySelector(${JSON.stringify(projectSelector)}).dataset.expanded`)
    await run(`document.querySelector(${JSON.stringify(projectSelector+' button')}).focus()`);await key('F10',['shift'])
    assert.equal(await run('Boolean(document.querySelector(".sidebar-action-menu"))'),true,'Project keyboard opens the same menu')
    await key('Escape')
    assert.equal(await run(`document.activeElement === document.querySelector(${JSON.stringify(projectSelector+' button')})`),true,'Escape restores the original Project row')
    await context(projectSelector)
    assert.equal(await run(`document.querySelector(${JSON.stringify(projectSelector)}).dataset.expanded`),expanded,'Right click never folds a Project')
    assert.deepEqual(await menuLabels(),['新建对话','置顶项目','重命名','在文件资源管理器中显示','复制项目路径','移除项目'])
    await selectItem('在文件资源管理器中显示')
    assert.equal(await run('window.navigationTest.actions.at(-1)'),'reveal:/fixture/rovai-ai')
    await run('window.navigationTest.setPlatform("darwin")');await settle();await context(projectSelector)
    assert.ok((await menuLabels()).includes('在 Finder 中显示'))
    await capture('sidecar-v3-project-menu');await key('Escape')
    await context(projectSelector);await selectItem('复制项目路径')
    assert.ok(await run('window.navigationTest.actions.includes("clipboard:/fixture/rovai-ai")'),'Copy keeps the exact project path')
    await context(projectSelector);await selectItem('新建对话')
    assert.equal(await run('window.navigationTest.actions.at(-1)'),'new-chat')
    assert.equal(await run(`document.querySelector(${JSON.stringify(projectSelector)}).dataset.expanded`),expanded)
    await context(runningSelector)
    await run('document.querySelector(".navigation-scroll").dispatchEvent(new Event("scroll"))');await settle()
    assert.equal(await run('Boolean(document.querySelector(".sidebar-action-menu"))'),false,'Scrolling closes the menu')
    await run('document.documentElement.dataset.theme="night"');await moveAway()
    assert.equal((await status(runningSelector)).color,'rgb(162, 166, 170)','The running ring is neutral gray in Night')
    await capture('sidecar-v3-default-night')
    await run('document.documentElement.dataset.theme="day";window.navigationTest.setPlatform("win32")');await moveAway()
    // Check actual text clipping after resize and content changes, including the action reveal.
    const label = selector => run(`(() => {
      const e=document.querySelector(${JSON.stringify(selector)}), r=e.getBoundingClientRect(), c=getComputedStyle(e);
      return {text:e.textContent,title:e.title,overflow:e.dataset.overflow,mask:c.maskImage,filter:c.filter,left:r.left,right:r.right,width:r.width};
    })()`)
    const projectLabel=projectSelector+' .navigation-title', runningLabel=runningSelector+' .navigation-title'
    const shortLabel='[data-thread-id="rvcamp_01h47kvsy5fk1shh6w1g60eec1"] .navigation-title'
    assert.equal((await label(shortLabel)).mask,'none','Short conversation names stay clear')
    await run('window.navigationTest.setLongLabels(true)');await moveAway()
    const projectRest=await label(projectLabel)
    assert.equal(projectRest.overflow,'true')
    assert.notEqual(projectRest.mask,'none')
    assert.equal(projectRest.filter,'none','The fade never blurs glyphs')
    assert.equal(projectRest.title,projectRest.text,'The full project name remains accessible')
    assert.equal((await label(runningLabel)).overflow,'true')
    const projectBounds=await run(`document.querySelector(${JSON.stringify(projectSelector)}).getBoundingClientRect().right`)
    assert.equal(projectBounds-projectRest.right,8,'Hidden project actions reserve no title slots')
    mouse('mouseMove',await point(projectSelector));await settle()
    const projectHover=await label(projectLabel)
    assert.equal(projectRest.width-projectHover.width,44,'Project actions release their width when hidden')
    assert.equal(projectRest.left,projectHover.left,'Action reveal keeps the title baseline stable')
    await moveAway()
    const shortRest=await label(shortLabel)
    mouse('mouseMove',await point('[data-thread-id="rvcamp_01h47kvsy5fk1shh6w1g60eec1"]'));await settle()
    assert.equal(shortRest.width-(await label(shortLabel)).width,50,'An icon-free conversation uses the hidden action space')
    await moveAway();await capture('navigation-title-fade-day')
    await run("document.querySelector('.new-conversation-button').focus()")
    await key('Tab', ['shift'])
    assert.equal(await run("document.activeElement.matches('.unified-brand > .rail-search-button')"), true)
    await click('.rail-search-button')
    const searchTitle='.command-palette-item .navigation-title[title^="会话长标题"]'
    const searchProject='.command-palette-project .navigation-title[title^="Rovai AI"]'
    assert.equal((await label(searchTitle)).overflow,'true')
    assert.notEqual((await label(searchTitle)).mask,'none')
    assert.notEqual((await label(searchProject)).mask,'none')
    await capture('navigation-title-fade-search');await key('Escape')
    await run('document.documentElement.dataset.theme="night"');await moveAway();await capture('navigation-title-fade-night')
    assert.notEqual((await label(runningLabel)).mask,'none')
    await run('document.documentElement.dataset.theme="day";window.navigationTest.setLongLabels(false)');await moveAway()
    assert.equal((await label(projectLabel)).mask,'none','A renamed short project clears its old overflow mask')
    window.setContentSize(1440, 920); await settle()
    await drag(600); assert.equal(await width(), 520)
    await drag(-250); assert.equal(await width(), 270)
    window.setContentSize(1040, 700); await settle()
    assert.equal(await width(),270)
    await checkSearchAlignment(259, false)
    assert.equal(await run('document.querySelector(".windows-application-menu-item").getBoundingClientRect().left > document.querySelector(".navigation-collapse-button").getBoundingClientRect().right'),true)
    const initialRenders=await run('window.navigationTest.renders()')
    await run('document.querySelector("textarea").value="保留输入草稿"')
    await drag(80)
    assert.equal(await width(),350)
    assert.equal(await run('window.navigationTest.renders()'),initialRenders)
    await click('.navigation-collapse-button');assert.equal(await width(),0)
    assert.equal(await run('document.querySelector("main").getBoundingClientRect().x'),0)
    assert.equal(await run('document.querySelector(".unified-sidebar").inert'),true)
    await checkNewConversation('新对话（Ctrl+N）', '.navigation-windows-control')
    assert.ok(await run('document.querySelector(".navigation-new-conversation-button").getBoundingClientRect().right < document.querySelector(".windows-application-menu-item").getBoundingClientRect().left'))
    await capture('windows-collapsed')
    await key('K',['control'])
    assert.equal(await run('Boolean(document.querySelector(".command-palette"))'),true, 'Collapsed navigation keeps Camp search available')
    await key('Escape')
    await click('.navigation-collapse-button');assert.equal(await width(),350)
    assert.equal(await run('document.querySelector(".navigation-new-conversation-button")'), null)
    assert.equal(await run('document.querySelector("textarea").value'),'保留输入草稿')
    await drag(-150);assert.equal(await width(),200)
    await checkSearchAlignment(189, false)
    await moveAway();await capture('sidecar-v3-compact')
    assert.equal((await status(runningSelector)).slots,2,'Compact layout retains both facts')
    await drag(-20);assert.equal(await width(),200, 'Release in the detent keeps the minimum')
    await pause(400);assert.equal(await width(),200, 'An early release cannot fold later')
    const gesture=await drag(-100,false)
    await pause(400);assert.equal(await width(),0, 'Further travel folds while held, without requiring release')
    // Reverse one captured gesture back across the threshold, including its starting point.
    mouse('mouseMove',gesture.start);await settle();assert.equal(await width(),200)
    mouse('mouseMove',gesture.end);await pause(400);await frame();assert.equal(await width(),0)
    await key('Escape');mouse('mouseUp',gesture.end);await settle();assert.equal(await width(),200)
    const fold=await drag(-100,false);mouse('mouseUp',fold.end)
    await pause(220);await frame();assert.equal(await width(),0, 'Immediate release beyond the threshold folds without rebound')
    await drag(260);assert.equal(await width(),260)
    const finalOnly=await drag(0,false)
    mouse('mouseUp',{x:finalOnly.start.x+40,y:finalOnly.start.y});await frame()
    assert.equal(await width(),300, 'Release commits the final coordinate without a matching move event')
    const releaseFold=await drag(0,false)
    mouse('mouseUp',{x:releaseFold.start.x-170,y:releaseFold.start.y})
    await pause(220);await frame();assert.equal(await width(),0, 'The release coordinate alone can confirm a fold')
    await drag(260);assert.equal(await width(),260)
    await run('document.querySelector(".navigation-resize-handle").focus()')
    await key('Home');assert.equal(await width(),200)
    await key('Left');assert.equal(await width(),0)
    await key('Right');assert.equal(await width(),200)
    await key('End');assert.equal(await width(),440)
    await key('Space');assert.equal(await run('Boolean(document.querySelector("[role=menu]"))'),true)
    await key('Escape')
    await click('.navigation-collapse-button')
    await new Promise(resolve => {window.webContents.once('did-finish-load',resolve);window.reload()});await settle()
    assert.equal(await width(),0)
    await click('.navigation-collapse-button');assert.equal(await width(),440)
    await run('window.navigationTest.setSettings(true)');await settle()
    await click('.navigation-collapse-button');assert.equal(await width(),0)
    assert.equal(await run('document.querySelector(".navigation-new-conversation-button")'), null, 'Windows settings omit New Conversation')
    await run('window.navigationTest.setPlatform("darwin");document.documentElement.dataset.theme="night"');await settle()
    assert.equal(await run('document.querySelector(".navigation-collapse-button").getBoundingClientRect().x'),82)
    assert.equal(await run('document.querySelector("main").getBoundingClientRect().y >= 50'),true)
    await capture('mac-layout-night-collapsed')
    assert.equal(await run('document.querySelector(".navigation-resize-handle")'),null, 'Mac settings must not expose resizing, even while collapsed')
    assert.equal(await run('document.querySelectorAll(".navigation-history-button").length'),0)
    assert.equal(await run('document.querySelector(".navigation-new-conversation-button")'), null)
    await click('.navigation-collapse-button'); assert.equal(await width(),270)
    assert.equal(await run('document.querySelector(".navigation-collapse-button")'),null, 'Expanded Mac settings expose no layout or history buttons')
    await run('window.navigationTest.setSettings(false)');await settle()
    assert.equal(await width(),440, 'Mac settings preserve the ordinary rail width')
    await capture('desktop-pinned-conversation-night')
    await run('window.navigationTest.navigation.reset({kind:"quick_chat"});window.navigationTest.navigation.push({kind:"camp",threadId:"A"})');await settle()
    await run('window.navigationTest.navigation.push({kind:"camp",threadId:"B"})');await settle()
    assert.equal(await run(`(() => {
      const right = selector => document.querySelector(selector).getBoundingClientRect().right
      return right('.navigation-history-controls') === right('.rail-search-button')
    })()`), true, 'Expanded Mac history aligns with search')
    assert.equal(await run('document.querySelector("[aria-label=后退]").disabled'),false)
    assert.equal(await run('document.querySelector("[aria-label=前进]").disabled'),true)
    await click('[aria-label=后退]')
    assert.equal(await run('window.navigationTest.target.threadId'),'A')
    assert.equal(await run('document.querySelector("[aria-label=前进]").disabled'),false)
    await key(']', ['meta'])
    assert.equal(await run('window.navigationTest.target.threadId'),'B')
    await run('document.querySelector("textarea").focus()')
    await key('[', ['meta'])
    assert.equal(await run('window.navigationTest.target.threadId'),'B', 'Editor-consumed primary keys must not navigate')
    const sideButtonDefaults=await run('document.querySelector("textarea").blur();(()=>{const mouseup=new MouseEvent("mouseup",{button:3,bubbles:true,cancelable:true});const auxclick=new MouseEvent("auxclick",{button:3,bubbles:true,cancelable:true});window.dispatchEvent(mouseup);window.dispatchEvent(auxclick);return {mouseup:mouseup.defaultPrevented,auxclick:auxclick.defaultPrevented}})()');await settle()
    assert.deepEqual(sideButtonDefaults,{mouseup:false,auxclick:false},'Renderer side-button events retain their default behavior')
    assert.equal(await run('window.navigationTest.target.threadId'),'B', 'Renderer side-button mouseup does not navigate')
    await click('.navigation-collapse-button')
    assert.equal(await run(`(() => {
      const history = document.querySelector('.navigation-history-controls').getBoundingClientRect()
      const collapse = document.querySelector('.navigation-chrome-controls > .navigation-collapse-button').getBoundingClientRect()
      return history.left - collapse.right
    })()`), 8, 'Collapsed Mac history stays next to the sidebar toggle')
    await checkNewConversation('新对话（⌘N）', '.navigation-macos-control')
    await click('[aria-label=后退]')
    assert.equal(await run('window.navigationTest.target.threadId'),'A')
    await click('[aria-label=前进]')
    await key('[', ['meta'])
    assert.equal(await run('window.navigationTest.target.threadId'),'A', 'Collapsed history is still reachable by shortcut')
    await capture('mac-navigation-collapsed')
    await click('.navigation-collapse-button')
    await run('document.documentElement.dataset.theme="day"');await settle()
    await capture('mac-navigation-expanded')
    await run('window.navigationTest.setPlatform("win32")');await settle()
    await key(']', ['control']); await key(']', ['control'])
    assert.equal(await run('window.navigationTest.target.threadId'),'B', 'Windows uses the platform primary modifier')
    await run('window.dispatchEvent(new MouseEvent("mouseup",{button:3,bubbles:true,cancelable:true}))');await settle()
    assert.equal(await run('window.navigationTest.target.threadId'),'B', 'Windows Renderer side-button mouseup does not navigate')
    await run('window.navigationTest.setPlatform("darwin");window.navigationTest.hostNavigation("back")');await settle()
    assert.equal(await run('window.navigationTest.target.threadId'),'A', 'Native Mac swipe navigation remains available')
    await run('window.navigationTest.setPlatform("win32")');await settle()
    assert.equal(await run('window.navigationTest.hostListenerCount()'),1, 'Rerenders and page switches keep one input subscription')
    await run('document.addEventListener("keydown",event=>event.preventDefault(),{once:true});document.body.dispatchEvent(new KeyboardEvent("keydown",{key:"[",ctrlKey:true,bubbles:true,cancelable:true}))');await settle()
    assert.equal(await run('window.navigationTest.target.threadId'),'A', 'Already consumed key events cannot navigate')
    await new Promise(resolve => {window.webContents.once('did-finish-load',resolve);window.reload()});await settle()
    assert.equal(await run('window.navigationTest.navigation.getSnapshot().entries.length'),1, 'History never persists with the layout preference')
    assert.equal(await run('document.querySelector("[aria-label=后退]").disabled'),true)
    for (const platform of ['darwin', 'win32']) {
      await run(`window.navigationTest.setBrowser(true);window.navigationTest.setPlatform(${JSON.stringify(platform)})`);await settle()
      assert.equal(await run('document.querySelectorAll(".navigation-browser-control button").length'),3, 'Ordinary Web pages keep their controls')
      await run('window.navigationTest.setSettings(true)');await settle()
      assert.equal(await width(),270)
      assert.equal(await run('document.querySelectorAll(".navigation-browser-control button, .navigation-resize-handle").length'),0, 'Web settings use the fixed macOS settings layout on every client platform')
      await run('window.navigationTest.setSettings(false)');await settle();assert.equal(await width(),440)
      await click('.navigation-collapse-button');assert.equal(await width(),0)
      await checkNewConversation('新对话', '.navigation-browser-control')
      assert.ok(await run('document.querySelector(".navigation-new-conversation-button").getBoundingClientRect().right < document.querySelector(".context-breadcrumb").getBoundingClientRect().left'))
      await run('window.navigationTest.setSettings(true)');await settle()
      assert.equal(await width(),270, 'Web settings always reveal categories without an expand control')
      assert.equal(await run('document.querySelector(".unified-brand").getBoundingClientRect().top'),0, 'Brand moves to the top without the native drag spacer')
      assert.equal(await run('document.querySelectorAll(".navigation-browser-control button").length'),0)
      await run('window.navigationTest.setSettings(false)');await settle();assert.equal(await width(),0, 'Leaving settings preserves the ordinary collapsed preference')
      await click('.navigation-collapse-button');assert.equal(await width(),440)
      await context(projectSelector)
      assert.ok(!(await menuLabels()).some(label=>label.includes('Finder')||label.includes('文件管理器')),'Remote Web offers no native reveal action')
      await key('Escape')
    }
    await run('window.navigationTest.setBrowser(false);window.navigationTest.setPlatform("win32")');await settle()
    await run('window.navigationTest.setDisabled(true)');await settle()
    assert.equal(await run('document.querySelector(".navigation-collapse-button").disabled'),true)
    assert.equal(await run('document.querySelector(".navigation-resize-handle").tabIndex'),-1)
    await run('window.navigationTest.setDisabled(false);window.navigationTest.startPagination()');await settle()
    const groupSelector = key => `[data-group="${key}"]`
    const groupRows = key => run(`document.querySelectorAll(${JSON.stringify(groupSelector(key)+' [data-thread-id]')}).length`)
    const groupClick = async (key, selector) => {
      const target = groupSelector(key) + ' ' + selector
      await run(`document.querySelector(${JSON.stringify(target)}).scrollIntoView({block:'center'})`);await settle()
      await click(target)
    }
    const ordinaryKey = 'directory:/fixture/rovai-ai'
    // The first ordinary row still carries the manual unread mark set before reload.
    const ordinaryTitle = 'rovai-ai，1 个在等你，1 个执行失败，1 个会话有新回复，1 个会话已标记未读'
    const quickTitle = '快速对话，1 个会话有新的单聊回复'
    const groups = {
      [ordinaryKey]: { name: 'rovai-ai', folded: [ordinaryTitle, ordinaryTitle + '，正在运行', 'approval'], rows: ['approval', 'failure'] },
      'directory:/fixture/pinned': { name: '置顶项目', folded: ['置顶项目', '置顶项目，正在运行', 'loading'], rows: ['loading', 'none'] },
      'quick-chat': { name: '快速对话', folded: [quickTitle, quickTitle, 'unread'], rows: ['unread', 'none'] }
    }
    const keys = Object.keys(groups)
    const heading = key => run(`(() => {
      const button = document.querySelector(${JSON.stringify(groupSelector(key) + ' .project-select-row')})
      const cluster = button.querySelector('.camp-status-cluster')
      const mark = cluster?.querySelector('.camp-loading-spinner') ? 'loading'
        : cluster?.querySelector('.camp-unread-dot') ? 'unread' : cluster?.querySelector('[data-attention]')?.dataset.attention
      return [button.title, button.getAttribute('aria-label'), cluster ? mark ?? 'empty' : null]
    })()`)
    const checkExpanded = async key => {
      assert.deepEqual(await heading(key), [groups[key].name, null, null], 'Expanded heading shows only the group name')
      const more = groupSelector(key) + ' .show-more-camps'
      assert.equal(await run(`document.querySelector(${JSON.stringify(more)}).textContent`), '查看更多')
      assert.equal(await run(`!!document.querySelector(${JSON.stringify(more+' .camp-status-cluster')})`), false)
    }
    const checkRevealed = async key => {
      await checkExpanded(key)
      const marks = await run(`[...document.querySelectorAll(${JSON.stringify(groupSelector(key)+' .camp-nav-open')})]
        .slice(5, 7).map(row => row.querySelector('[data-attention]')?.dataset.attention
          ?? row.querySelector('.camp-status-cluster').dataset.status)`)
      assert.deepEqual(marks, groups[key].rows, 'Show more exposes status on the sixth and seventh rows')
    }
    await run('document.querySelector("textarea").value="分页切换时保留的草稿"')
    for (const key of keys) {
      assert.equal(await groupRows(key),5)
      await checkExpanded(key)
      await groupClick(key,'.show-more-camps')
      assert.equal(await groupRows(key),15)
      await checkRevealed(key)
    }
    for (const [index,key] of keys.entries()) {
      await groupClick(key,'.project-select-row')
      assert.equal(await groupRows(key),0,'Clicking the Project row still folds its children')
      assert.deepEqual(await heading(key), groups[key].folded)
      assert.equal(await run(`window.navigationTest.paginationLimits[${JSON.stringify(key)}]`),5,'Folding a Project resets its pagination immediately')
      for (const untouched of keys.slice(index+1)) {
        assert.equal(await groupRows(untouched),15,'Folding one group preserves the other expanded windows')
      }
      await run('window.navigationTest.revisePaginationTitles();window.navigationTest.paginationReads.length=0')
      await groupClick(key,'.project-select-row')
      assert.equal(await groupRows(key),5,'Reopening ordinary/pinned Projects and Quick Chat starts at five')
      await checkExpanded(key)
      const reads=await run('window.navigationTest.paginationReads')
      assert.equal(reads.length,1,'Reopening re-reads the first page')
      assert.deepEqual(reads[0].groupKeys,[key],'Only the reopened group is read')
      assert.equal(reads[0].groupLimits[key],5)
      assert.equal(await run(`document.querySelector(${JSON.stringify(groupSelector(key)+' .navigation-title[title^="分页"]')}).textContent`),`分页 ${index+1} · 1`,'Reopening replaces the cached titles with the current first page')
    }
    await groupClick(ordinaryKey,'.show-more-camps')
    await run('window.navigationTest.paginationReads.length=0')
    await click('.navigation-collapse-button');await click('.navigation-collapse-button')
    assert.equal(await groupRows(ordinaryKey),15,'Hiding the entire rail preserves the pagination window')
    assert.equal(await run('window.navigationTest.paginationReads.length'),0)
    assert.equal(await run('document.querySelector("textarea").value'),'分页切换时保留的草稿')
    assert.equal(await run('document.querySelector(".selected").dataset.threadId'),'rvcamp_01h47kvsy5fk1shh6w1g60eec2','Pagination leaves the current Thread selected')
    await groupClick(ordinaryKey,'.project-select-row');await groupClick(ordinaryKey,'.project-select-row')
    for (const fail of [false,true]) {
      await run('window.navigationTest.holdPaginationRead()')
      await groupClick(ordinaryKey,'.show-more-camps')
      assert.equal(await groupRows(ordinaryKey),5,'A pending expansion keeps the current five visible')
      await groupClick(ordinaryKey,'.project-select-row')
      await groupClick(ordinaryKey,'.project-select-row')
      assert.equal(await groupRows(ordinaryKey),5,'A quick fold/reopen cannot restore the pending expansion')
      await run(`window.navigationTest.releasePaginationRead(${fail})`);await settle()
      assert.equal(await groupRows(ordinaryKey),5,'Late success and failure cannot restore an obsolete expansion')
      assert.equal(await run(`document.querySelector(${JSON.stringify(groupSelector(ordinaryKey)+' .show-more-camps')}).disabled`),false,'The first page remains expandable after the old read settles')
    }
    assert.deepEqual(await run('window.navigationTest.paginationErrors'),[],'Obsolete read failures stay fenced')
    for (const [railWidth, right] of [[270, 259], [200, 189]]) {
      const currentWidth = await width()
      if (currentWidth !== railWidth) await drag(railWidth - currentWidth)
      await checkSearchAlignment(right, true)
    }
    window.setContentSize(390, 844)
    await run('window.navigationTest.setBrowser(true)'); await settle()
    assert.equal(await run(`!!document.querySelector('.mobile-conversation-drawer .project-select-row')`), true)
    assert.equal(await groupRows(ordinaryKey), 5)
    await checkExpanded(ordinaryKey)
    await groupClick(ordinaryKey,'.project-select-row')
    assert.deepEqual(await heading(ordinaryKey), groups[ordinaryKey].folded)
    await groupClick(ordinaryKey,'.project-select-row')
    await groupClick(ordinaryKey,'.show-more-camps')
    assert.equal(await groupRows(ordinaryKey),10)
    await checkRevealed(ordinaryKey)
    console.log(JSON.stringify({ok:true,checks:'Desktop pinned conversation icon/alignment/trailing status slot, pointer threshold/reversal/cancellation, full collapse/inert, keyboard/menu, storage, unchanged content renders, draft retention, Windows/menu, macOS/Web fixed settings and collapsed recovery, memory-only shared history, keyboard navigation, ignored Renderer side buttons, native Mac swipe, input consumption and history reset, Project pagination reset/freshness/late-result fencing and whole-rail state retention'}))
    window.destroy();app.quit()
  } catch(error) {console.error(error);console.error(await run('JSON.stringify({events:window.pointerEvents?.slice(-30),shell:document.querySelector(".navigation-shell").outerHTML.slice(0,300)})'));await capture('failure');app.exit(1)}
}).catch(error=>{console.error(error);app.exit(1)})

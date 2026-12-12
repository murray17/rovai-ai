import assert from 'node:assert/strict'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import {
  assertUserDataIsIsolated,
  seedCompletedOnboardingForAcceptance
} from './lib/dev-desktop.mjs'
import { acceptancePage } from './lib/host-web-browser.mjs'
import { openRuntimeSettings, saveMemberRuntime, selectMemberRuntime } from './lib/host-web-ui-setup.mjs'
import {
  capture, connectCdp, evaluate, replaceCampComposerText, request, waitForExpression, waitForSelector, waitForTarget
} from './lib/desktop-cdp.mjs'

const appPath = process.argv[2]
const outputPrefix = process.argv[3] ?? '/tmp/rovai-desktop'
const port = Number(process.env.ROVAI_DEBUG_PORT ?? 9333)
const captureWidth = Number(process.env.ROVAI_CAPTURE_WIDTH ?? 1440)
const captureHeight = Number(process.env.ROVAI_CAPTURE_HEIGHT ?? 920)
const captureScale = Number(process.env.ROVAI_CAPTURE_SCALE ?? 1)
const captureTheme = process.env.ROVAI_CAPTURE_THEME ?? null
const expectedCaptureTheme = captureTheme === 'day' || captureTheme === 'night'
  ? captureTheme
  : null
const reducedMotion = process.env.ROVAI_REDUCED_MOTION === '1'
const targetRuntimeKind = process.env.ROVAI_CAPTURE_RUNTIME_KIND ?? null
const targetRuntimeLabel = targetRuntimeKind && ({
  'codex-cli': 'Codex CLI',
  'opencode-cli': 'OpenCode',
  'copilot-cli': 'GitHub Copilot',
  'claude-code-cli': 'Claude Code',
  'antigravity-app': 'Antigravity'
})[targetRuntimeKind]
if (!appPath) throw new Error('Usage: node scripts/capture-desktop.mjs <Rovai AI.app> [output-prefix]')
const userDataDirectory = assertUserDataIsIsolated(process.env.ROVAI_CAPTURE_USER_DATA_DIR)
seedCompletedOnboardingForAcceptance(userDataDirectory)
if (targetRuntimeKind && !targetRuntimeLabel) throw new Error(`Unknown ROVAI_CAPTURE_RUNTIME_KIND: ${targetRuntimeKind}`)
if (captureTheme && !['system', 'day', 'night'].includes(captureTheme)) {
  throw new Error(`Unknown ROVAI_CAPTURE_THEME: ${captureTheme}`)
}
if (!Number.isFinite(captureScale) || captureScale < 1) {
  throw new Error(`Unknown ROVAI_CAPTURE_SCALE: ${captureScale}`)
}

const executable = join(appPath, 'Contents', 'MacOS', 'Rovai AI')
const launchArguments = [
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${userDataDirectory}`
]
const app = spawn(executable, launchArguments, {
  stdio: ['ignore', 'ignore', 'pipe'],
  env: { ...process.env, ROVAI_ALLOW_ISOLATED_INSTANCE: '1' }
})
const stderr = []
app.stderr.on('data', (chunk) => stderr.push(String(chunk)))

try {
  const target = await waitForTarget(port, stderr, 15_000)
  const cdp = await connectCdp(target.webSocketDebuggerUrl)
  await cdp.send('Page.bringToFront')
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: Math.floor(captureWidth / captureScale),
    height: Math.floor(captureHeight / captureScale),
    deviceScaleFactor: captureScale,
    mobile: false
  })
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{
      name: 'prefers-reduced-motion',
      value: reducedMotion ? 'reduce' : 'no-preference'
    }]
  })
  await waitForAppReady(cdp, 45_000)
  if (captureTheme) {
    await cdp.send('Runtime.evaluate', {
      expression: `window.rovai.appearance.setPreference(${JSON.stringify(captureTheme)})`,
      awaitPromise: true,
      returnByValue: true
    })
    await waitForExpression(cdp, expectedCaptureTheme
      ? `document.documentElement.dataset.theme === ${JSON.stringify(expectedCaptureTheme)}`
      : `['day', 'night'].includes(document.documentElement.dataset.theme)`, 5_000)
  }
  await waitForSelector(cdp, '.new-conversation-workspace', 10_000)
  const defaultQuickChat = await cdp.send('Runtime.evaluate', {
    expression: `({
      quickChatWorkspace: Boolean(document.querySelector('.new-conversation-workspace.quick-chat-workspace')),
      composer: Boolean(document.querySelector('.new-conversation-workspace textarea')),
      projectChoice: [...document.querySelectorAll('.new-conversation-workspace button')]
        .some((button) => button.textContent?.includes('选择项目')),
      intakeBoundary: document.querySelector('.new-conversation-workspace')?.textContent?.includes('INTAKE BOUNDARY'),
      brand: document.querySelector('.rail-logo strong')?.textContent?.trim(),
      brandSubtitle: Boolean(document.querySelector('.rail-logo small')),
      coreHealthEntry: Boolean(document.querySelector('.core-health-link')),
      lastProjectGroup: document.querySelector('.navigation-projects > .camp-nav-group:last-child')?.dataset.group,
      theme: document.documentElement.dataset.theme,
      horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth
    })`,
    returnByValue: true
  })
  const defaultQuickChatState = defaultQuickChat.result?.result?.value
  if (!defaultQuickChatState?.quickChatWorkspace
      || defaultQuickChatState?.composer
      || defaultQuickChatState?.projectChoice
      || defaultQuickChatState?.intakeBoundary
      || defaultQuickChatState?.brand !== 'Rovai AI'
      || defaultQuickChatState?.brandSubtitle
      || defaultQuickChatState?.coreHealthEntry
      || defaultQuickChatState?.lastProjectGroup !== 'quick-chat'
      || defaultQuickChatState?.horizontalOverflow
      || (expectedCaptureTheme && defaultQuickChatState?.theme !== expectedCaptureTheme)
      || (captureTheme === 'system'
        && !['day', 'night'].includes(defaultQuickChatState?.theme))) {
    throw new Error(`Packaged App did not open simplified Quick Chat by default: ${JSON.stringify(defaultQuickChatState)}`)
  }
  await capture(cdp, `${outputPrefix}-home.png`)
  if (process.env.ROVAI_CAPTURE_ASSERT_EMPTY_ON_START === '1') {
    const navigationState = await cdp.send('Runtime.evaluate', {
      expression: `({
        threads: document.querySelectorAll('.camp-nav-row').length,
        projects: document.querySelectorAll('.navigation-projects .camp-nav-group:not([data-group="quick-chat"])').length,
        quickChatEmpty: document.querySelector('.camp-nav-group[data-group="quick-chat"]')?.textContent?.includes('还没有对话')
      })`,
      returnByValue: true
    })
    const navigation = navigationState.result?.result?.value
    if (navigation?.threads !== 0 || navigation?.projects !== 0 || navigation?.quickChatEmpty !== true) {
      throw new Error(`Packaged App restart restored a deleted Camp or Project group: ${JSON.stringify(navigation)}`)
    }
  }

  let memberRuntimeSaveMs = null
  let capturedMentions = false
  let capturedCampWorkspace = false
  let capturedEmptyCamp = false
  let capturedPermanentDelete = false

  const page = acceptancePage(cdp)
  const read = (method, params) => request(cdp, method, params)
  const members = await read('members.list')
  const member = members.find(profile => profile.presence === 'present')
  assert.ok(member, 'A present member is required for Desktop acceptance')
  const openMember = async () => {
    await page.click(`document.querySelector('.unified-primary-nav button[aria-label="队员"]')`)
    const selector = `[...document.querySelectorAll('.member-sidebar-select')]
      .find(button => button.getAttribute('aria-label').startsWith(${JSON.stringify(member.displayName + '，')}))`
    await page.wait(`Boolean(${selector})`)
    await page.click(selector)
    await waitForSelector(cdp, '.member-identity-form')
  }
  await openMember()
  const roster = await evaluate(cdp, `({
    selected: document.querySelectorAll('.member-sidebar-select[aria-current=true]').length,
    count: document.querySelectorAll('.member-sidebar-select').length
  })`)
  assert.equal(roster.selected, 1)
  assert.equal(roster.count, members.filter(profile => profile.presence !== 'removed').length)
  await capture(cdp, `${outputPrefix}-members.png`)
  await evaluate(cdp, `document.querySelector('.member-identity-form').scrollIntoView({ block: 'start' })`)
  await capture(cdp, `${outputPrefix}-member-detail.png`)

  await openRuntimeSettings(page, targetRuntimeLabel)
  await capture(cdp, `${outputPrefix}-runtime-diagnostics.png`)
  await page.click(`document.querySelector('.settings-sidebar-back')`)
  if (targetRuntimeLabel) {
    await openMember()
    await selectMemberRuntime(page, targetRuntimeLabel)
    await capture(cdp, `${outputPrefix}-member-runtime-selected.png`)
    if (targetRuntimeKind === 'antigravity-app') {
      await page.wait(`document.querySelector('input[aria-label="自动通过权限请求"]')?.checked === false`)
    }
    const startedAt = Date.now()
    const configured = await saveMemberRuntime(page, read, member.agentId, targetRuntimeKind)
    memberRuntimeSaveMs = Date.now() - startedAt
    if (targetRuntimeKind === 'antigravity-app') {
      const { values } = configured.runtimeConfiguration.permissions
      assert.equal(values.mode, 'accept-edits')
      assert.equal(values.sandbox, 'on')
      assert.equal(values.dangerously_skip_permissions, 'off')
    }
    assert.equal(configured.runtimeReadiness.status, 'ready')
    await capture(cdp, `${outputPrefix}-member-configured.png`)
  }

  await waitForSelector(cdp, '.unified-primary-nav button[aria-label="新对话"]:not(:disabled)')
  await evaluate(cdp, `document.querySelector('.unified-primary-nav button[aria-label="新对话"]').click()`)
  await waitForSelector(cdp, '.pending-thread-controls .pending-thread-people:not(:disabled)', 30_000)
  await waitForSelector(cdp, '#camp-message[contenteditable=true][data-thread-id]')
  const tray = await evaluate(cdp, `(() => {
    const controls = document.querySelector('.pending-thread-controls')
    const threadId = document.querySelector('#camp-message').dataset.threadId
    const buttons = ['.mission-editor-project-property', '.pending-thread-people']
    return {
      threadId,
      height: controls.getBoundingClientRect().height,
      chevrons: buttons.every(selector => controls.querySelector(selector + ' svg.dialog-glyph')),
      inSidebar: [...document.querySelectorAll('.camp-nav-row')].some(row => row.dataset.threadId === threadId),
      horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth
    }
  })()`)
  if (!tray.threadId || tray.height < 40 || !tray.chevrons || tray.inSidebar || tray.horizontalOverflow) {
    throw new Error(`Invalid new conversation controls: ${JSON.stringify(tray)}`)
  }
  await capture(cdp, `${outputPrefix}-new-conversation.png`)
  const people = `document.querySelector('.pending-thread-people')`
  if (process.env.ROVAI_CAPTURE_MENTIONS === '1') {
    await evaluate(cdp, `${people}.click()`)
    await waitForSelector(cdp, '.pending-thread-person')
    const members = await evaluate(cdp, `(() => {
      const options = [...document.querySelectorAll('.pending-thread-person')]
      return {
        count: options.length,
        selected: options.filter(option => option.querySelector('.pending-thread-check[aria-pressed=true]')).length,
        avatars: ${people}.querySelectorAll('.pending-thread-avatars > *').length,
        team: Boolean(${people}.querySelector('.pending-thread-team-icon')),
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth
      }
    })()`)
    const expected = Number(process.env.ROVAI_CAPTURE_EXPECT_MENTION_COUNT ?? 0)
    if ((expected > 0 && members.count !== expected)
        || (!members.team && members.avatars !== Math.min(members.selected, 3))
        || members.horizontalOverflow) {
      throw new Error(`Inconsistent participant picker: ${JSON.stringify(members)}`)
    }
    await capture(cdp, `${outputPrefix}-mention-menu.png`)
    await evaluate(cdp, `${people}.click()`)
    await waitForExpression(cdp, `!document.querySelector('.pending-thread-picker')`)
    await capture(cdp, `${outputPrefix}-mentions.png`)
    capturedMentions = true
  }
  if (process.env.ROVAI_CAPTURE_SEND_CAMP === '1') {
    if (await evaluate(cdp, `${people}.querySelector('.conversation-people-name').textContent === '请选择'`)) {
      await evaluate(cdp, `${people}.click()`)
      const available = '.pending-thread-person .compact-option:not(:disabled)'
      await waitForSelector(cdp, available)
      await evaluate(cdp, `document.querySelector(${JSON.stringify(available)}).click()`)
      await waitForExpression(cdp, `!document.querySelector('.pending-thread-picker')`)
    }
    await waitForExpression(cdp, `Boolean(document.querySelector('.pending-thread-welcome'))
      && !document.querySelector('.conversation-bubble')
      && !document.querySelector('#camp-message').textContent.trim()`)
    await capture(cdp, `${outputPrefix}-camp-empty.png`)
    capturedEmptyCamp = true
    await replaceCampComposerText(
      cdp,
      '验证配置式创建 Camp，并回复 APP_INTAKE_OK。不要调用工具。'
    )
    await waitForSelector(cdp, '.composer button[type="submit"]:not(:disabled)')
    await evaluate(cdp, `document.querySelector('#camp-message').closest('form').requestSubmit()`)
    await waitForExpression(cdp, `!document.querySelector('.pending-thread-controls')
      && document.querySelector('.camp-nav-row.selected')?.dataset.threadId === ${JSON.stringify(tray.threadId)}
      && document.querySelector('.camp-timeline .conversation-bubble.user')?.textContent.includes('APP_INTAKE_OK')
      && Boolean(document.querySelector('.topbar h1')?.textContent.trim())`, 30_000)
    await capture(cdp, `${outputPrefix}-camp.png`)
    capturedCampWorkspace = true
    if (process.env.ROVAI_CAPTURE_CAMP_MANAGEMENT === '1') {
      const selected = `document.querySelector('.camp-nav-row.selected')?.dataset.threadId === ${JSON.stringify(tray.threadId)}`
      const openAction = async label => {
        assert.ok(await page.evaluate(selected), 'The selected conversation changed during acceptance')
        await page.click(`document.querySelector('.camp-nav-row.selected .camp-menu-trigger')`)
        const item = `[...document.querySelectorAll('.sidebar-action-menu-item')]
          .find(button => button.textContent.trim() === ${JSON.stringify(label)})`
        await page.wait(`Boolean(${item})`)
        await page.click(item)
      }
      await openAction('删除')
      await waitForSelector(cdp, '.camp-action-dialog .danger-button')
      await capture(cdp, `${outputPrefix}-delete-confirmation.png`)
      await page.click(`document.querySelector('.camp-action-dialog .quiet-button')`)
      await page.wait(`!document.querySelector('.camp-action-dialog') && ${selected}`)

      await openAction('重命名')
      await waitForSelector(cdp, '#rename-camp-title', 5_000)
      await cdp.send('Runtime.evaluate', {
        expression: `(() => {
          const input = document.querySelector('#rename-camp-title')
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
          setter?.call(input, '导航与 Camp 管理验收')
          input?.dispatchEvent(new Event('input', { bubbles: true }))
          input?.form?.requestSubmit()
        })()`,
        returnByValue: true
      })
      await waitForExpression(cdp, `document.querySelector('.topbar h1')?.textContent === '导航与 Camp 管理验收'`, 5_000)
      await capture(cdp, `${outputPrefix}-renamed.png`)

      if (process.env.ROVAI_CAPTURE_DELETE_AFTER_RUN === '1') {
        await page.wait(`!document.querySelector('.camp-execution-entry[data-running=true]')`, 120_000)
        await openAction('删除')
        await waitForSelector(cdp, '.camp-action-dialog .danger-button:not(:disabled)')
        assert.ok(await page.evaluate(selected))
        await page.click(`document.querySelector('.camp-action-dialog .danger-button')`)
        await page.wait(`!document.querySelector('.camp-action-dialog') && !document.querySelector('.camp-nav-row.selected')`, 30_000)
        await waitForSelector(cdp, '.new-conversation-workspace.quick-chat-workspace', 5_000)
        const emptyNavigation = await cdp.send('Runtime.evaluate', {
          expression: `({
            threads: document.querySelectorAll('.camp-nav-row').length,
            projects: document.querySelectorAll('.navigation-projects .camp-nav-group:not([data-group="quick-chat"])').length
          })`,
          returnByValue: true
        })
        const empty = emptyNavigation.result?.result?.value
        if (empty?.threads !== 0 || empty?.projects !== 0) {
          throw new Error(`Deleting the last Camp left navigation state behind: ${JSON.stringify(empty)}`)
        }
        await capture(cdp, `${outputPrefix}-deleted.png`)
        capturedPermanentDelete = true
      }
    }
  }
  cdp.close()
  process.stdout.write(`${outputPrefix}-home.png\n`)
  process.stdout.write(`${outputPrefix}-members.png\n${outputPrefix}-member-detail.png\n${outputPrefix}-runtime-diagnostics.png\n`)
  if (memberRuntimeSaveMs !== null) {
    process.stdout.write(`${outputPrefix}-member-runtime-selected.png\n${outputPrefix}-member-configured.png\n`)
    process.stdout.write(`member-runtime-save-ms: ${memberRuntimeSaveMs}\n`)
  }
  process.stdout.write(`${outputPrefix}-new-conversation.png\n`)
  if (capturedMentions) process.stdout.write(`${outputPrefix}-mentions.png\n`)
  if (capturedMentions) process.stdout.write(`${outputPrefix}-mention-menu.png\n`)
  if (capturedEmptyCamp) process.stdout.write(`${outputPrefix}-camp-empty.png\n`)
  if (capturedCampWorkspace) process.stdout.write(`${outputPrefix}-camp.png\n`)
  if (capturedCampWorkspace && process.env.ROVAI_CAPTURE_CAMP_MANAGEMENT === '1') {
    process.stdout.write(`${outputPrefix}-delete-confirmation.png\n`)
    process.stdout.write(`${outputPrefix}-renamed.png\n`)
  }
  if (capturedPermanentDelete) process.stdout.write(`${outputPrefix}-deleted.png\n`)
} finally {
  app.kill('SIGTERM')
  await Promise.race([
    new Promise((resolveClose) => app.once('close', resolveClose)),
    wait(2_000)
  ])
  if (app.exitCode === null) app.kill('SIGKILL')
}

async function waitForAppReady(cdp, timeoutMs) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeoutMs) {
    const state = await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        const button = document.querySelector('.unified-primary-nav button[aria-label="新对话"]')
        return Boolean(button && !button.disabled)
      })()`,
      returnByValue: true
    })
    if (state.result?.result?.value) return
    await wait(150)
  }
  throw new Error(`Rovai-ai did not become ready within ${timeoutMs}ms. ${stderr.join('')}`)
}

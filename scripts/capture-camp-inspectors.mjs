import assert from 'node:assert/strict'
import { assertUserDataIsIsolated } from './lib/dev-desktop.mjs'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import {
  capture, composerDraftExpression, connectCdp, evaluate, readComposerDraft, replaceCampComposerText,
  request, waitForExpression, waitForTarget, terminateChild
} from './lib/desktop-cdp.mjs'

const appPath = process.argv[2]
const outputPrefix = process.argv[3] ?? '/tmp/rovai-camp-inspectors'
const userDataDir = assertUserDataIsIsolated(process.env.ROVAI_CAPTURE_USER_DATA_DIR)
const port = Number(process.env.ROVAI_DEBUG_PORT ?? 0)
const width = Number(process.env.ROVAI_CAPTURE_WIDTH ?? 1440)
const height = Number(process.env.ROVAI_CAPTURE_HEIGHT ?? 920)
const zoomFactor = Number(process.env.ROVAI_CAPTURE_ZOOM_FACTOR ?? 1)
const theme = process.env.ROVAI_CAPTURE_THEME ?? null
const expectedTheme = theme === 'day' || theme === 'night' ? theme : null
const relaxed = process.env.ROVAI_CAPTURE_RELAXED === '1'
const expectsComposerAttachments =
  process.env.ROVAI_CAPTURE_EXPECT_COMPOSER_ATTACHMENTS !== undefined
const expectsTimelineAttachments =
  process.env.ROVAI_CAPTURE_EXPECT_TIMELINE_ATTACHMENTS !== undefined
const expectedComposerAttachments = Number(
  process.env.ROVAI_CAPTURE_EXPECT_COMPOSER_ATTACHMENTS ?? 0
)
const expectedTimelineAttachments = Number(
  process.env.ROVAI_CAPTURE_EXPECT_TIMELINE_ATTACHMENTS ?? 0
)
const captureAttachmentLightbox =
  process.env.ROVAI_CAPTURE_ATTACHMENT_LIGHTBOX === '1'
const previewAttachmentId =
  process.env.ROVAI_CAPTURE_PREVIEW_ATTACHMENT_ID ?? null
const exerciseAttachmentInputs =
  process.env.ROVAI_CAPTURE_EXERCISE_ATTACHMENT_INPUTS === '1'
const attachmentCampId =
  process.env.ROVAI_CAPTURE_CAMP_ID ?? null

if (!appPath) {
  throw new Error('Usage: ROVAI_CAPTURE_USER_DATA_DIR=<data> node scripts/capture-camp-inspectors.mjs <Rovai AI.app> [output-prefix]')
}
if (theme && !['system', 'day', 'night'].includes(theme)) {
  throw new Error(`Unknown ROVAI_CAPTURE_THEME: ${theme}`)
}
if (!Number.isFinite(zoomFactor) || zoomFactor <= 0) {
  throw new Error(`Invalid ROVAI_CAPTURE_ZOOM_FACTOR: ${zoomFactor}`)
}

const executable = join(appPath, 'Contents', 'MacOS', 'Rovai AI')
const app = spawn(executable, [
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${userDataDir}`
], {
  stdio: ['ignore', 'ignore', 'pipe'],
  env: { ...process.env, ROVAI_ALLOW_ISOLATED_INSTANCE: '1' }
})
const stderr = []
app.stderr.on('data', (chunk) => stderr.push(String(chunk)))

try {
  const target = await waitForTarget(port, stderr, 15_000)
  const cdp = await connectCdp(target.webSocketDebuggerUrl)
  await cdp.send('Page.bringToFront')
  const cssWidth = Math.round(width / zoomFactor)
  const cssHeight = Math.round(height / zoomFactor)
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: cssWidth,
    height: cssHeight,
    deviceScaleFactor: zoomFactor,
    mobile: false,
    screenWidth: width,
    screenHeight: height
  })
  await waitForExpression(
    cdp,
    `window.innerWidth === ${cssWidth}
      && window.innerHeight === ${cssHeight}
      && Math.abs(window.devicePixelRatio - ${zoomFactor}) < 0.01`,
    5_000
  )
  if (theme) {
    await cdp.send('Runtime.evaluate', {
      expression: `window.rovai.appearance.setPreference(${JSON.stringify(theme)})`,
      awaitPromise: true,
      returnByValue: true
    })
    await waitForExpression(cdp, expectedTheme
      ? `document.documentElement.dataset.theme === ${JSON.stringify(expectedTheme)}`
      : `['day', 'night'].includes(document.documentElement.dataset.theme)`, 5_000)
  }
  const targetRow = attachmentCampId
    ? `[...document.querySelectorAll('.camp-nav-row')].find(row => row.dataset.threadId === ${JSON.stringify(attachmentCampId)})`
    : `document.querySelector('.camp-nav-row')`
  await waitForExpression(cdp, `Boolean(${targetRow})`, 45_000)
  const threadId = await evaluate(cdp, `${targetRow}.dataset.threadId`)
  const openThread = async () => {
    const id = JSON.stringify(threadId)
    await evaluate(cdp, `[...document.querySelectorAll('.camp-nav-row')]
      .find(row => row.dataset.threadId === ${id}).querySelector('.camp-nav-open').click()`)
    await waitForExpression(cdp, `document.querySelector('#camp-message')?.dataset.threadId === ${id}`, 30_000)
  }
  await openThread()
  const activeDetail = `document.querySelector('.camp-detail-entry[aria-expanded=true]')?.dataset.detail ?? null`
  const checkLayout = async () => {
    const layout = await evaluate(cdp, `(() => {
      const timeline = document.querySelector('.camp-timeline')
      const track = timeline.querySelector('.timeline-track').getBoundingClientRect()
      const composer = document.querySelector('#camp-message').closest('.composer-box').getBoundingClientRect()
      const padding = getComputedStyle(timeline)
      const available = timeline.clientWidth - parseFloat(padding.paddingLeft) - parseFloat(padding.paddingRight)
      const firstAllowed = timeline.getBoundingClientRect().left + timeline.clientLeft + parseFloat(padding.paddingLeft)
      const centered = (composer.left + composer.right - track.width) / 2
      const copy = document.querySelector('.conversation-bubble .message-copy-button')
      return {
        aligned: Math.abs(track.left - Math.max(centered, firstAllowed)) <= 1
          && Math.abs(track.width - Math.min(available, composer.width + 84)) <= 1,
        copyInsideContent: !copy || Boolean(copy.closest('.message-surface')),
        copyInMetadata: Boolean(document.querySelector('.bubble-meta .message-copy-button')),
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth
      }
    })()`)
    assert.ok(layout.aligned && layout.copyInsideContent && !layout.copyInMetadata && !layout.horizontalOverflow,
      `Thread layout failed: ${JSON.stringify(layout)}`)
  }
  const openDetail = async detail => {
    const selector = JSON.stringify(`.camp-detail-entry[data-detail="${detail}"]`)
    await evaluate(cdp, `(() => {
      const button = document.querySelector(${selector})
      button.focus()
      if (document.activeElement !== button) throw new Error('Thread detail entry is not focusable')
      if (button.getAttribute('aria-expanded') !== 'true') button.click()
    })()`)
    await waitForExpression(cdp, `document.querySelector(${selector}).getAttribute('aria-expanded') === 'true'
      && document.querySelector('.camp-detail-popover:not([hidden])')?.dataset.detail === ${JSON.stringify(detail)}`)
    await checkLayout()
  }
  const open = await evaluate(cdp, activeDetail)
  if (open) await evaluate(cdp, `document.querySelector('.camp-detail-entry[aria-expanded=true]').click()`)
  await waitForExpression(cdp, `!document.querySelector('.camp-detail-popover:not([hidden])')`)
  await checkLayout()
  await capture(cdp, `${outputPrefix}-inspector-hidden.png`)

  const hasPending = await evaluate(cdp, `Boolean(document.querySelector('.pending-header-entry'))`)
  if (hasPending) {
    await evaluate(cdp, `document.querySelector('.approval-dock-collapse[aria-expanded=true]')?.click()`)
    await waitForExpression(cdp, `Boolean(document.querySelector('.approval-dock.is-collapsed'))`)
    await evaluate(cdp, `document.querySelector('.pending-header-entry').click()`)
    await waitForExpression(cdp, `document.querySelector('.approval-dock-collapse')?.getAttribute('aria-expanded') === 'true'
      && document.activeElement?.matches('.approval-dock [data-approval-summary]')`)
    assert.equal(await evaluate(cdp, activeDetail), null)
    await capture(cdp, `${outputPrefix}-approval-focus.png`)
  }
  if (previewAttachmentId) {
    const draft = await readComposerDraft(cdp, threadId)
    const locator = { threadId, attachmentRefId: previewAttachmentId }
    if (draft.attachments.some(item => item.id === previewAttachmentId)) {
      locator.owner = 'composer'
    } else {
      const snapshot = await request(cdp, 'threads.snapshot', { threadId })
      const message = snapshot.messages.find(message => message.attachments.some(item => item.id === previewAttachmentId))
      assert.ok(message, 'Attachment is missing from the selected Thread')
      Object.assign(locator, { owner: 'message', messageId: message.id })
    }
    const preview = await evaluate(cdp, `window.rovai.composerAttachments.preview(${JSON.stringify(locator)})`, true)
    assert.ok(preview, 'Thread attachment preview IPC failed')
  }
  if (expectedComposerAttachments > 0) {
    await waitForExpression(
      cdp,
      `document.querySelectorAll('.composer-attachment-strip .attachment-card').length === ${expectedComposerAttachments}`,
      30_000
    )
    await waitForExpression(
      cdp,
      `document.querySelectorAll('.composer-attachment-strip .attachment-card img').length > 0`,
      30_000
    )
  }
  if (expectedTimelineAttachments > 0) {
    await waitForExpression(
      cdp,
      `document.querySelectorAll('.message-attachments .attachment-card, .message-attachments .image-tile').length === ${expectedTimelineAttachments}`,
      30_000
    )
    if (captureAttachmentLightbox) {
      await waitForExpression(
        cdp,
        `document.querySelectorAll('.message-attachments .attachment-card img, .message-attachments .image-tile img').length > 0`,
        30_000
      )
    }
  }
  const inspectAttachments = () => evaluate(cdp, `({
    composerAttachments: document.querySelectorAll('.composer-attachment-strip .attachment-card').length,
    timelineAttachments: document.querySelectorAll('.message-attachments .attachment-card, .message-attachments .image-tile').length,
    composerImages: document.querySelectorAll('.composer-attachment-strip .attachment-card img').length,
    leakedAbsolutePath: ['/camp-attachments/', '/Users/'].some(path => document.querySelector('.camp-workspace').textContent.includes(path))
  })`)
  let attachments = await inspectAttachments()
  if (attachments?.leakedAbsolutePath
      || (expectsComposerAttachments
        && attachments?.composerAttachments !== expectedComposerAttachments)
      || (expectsTimelineAttachments
        && attachments?.timelineAttachments !== expectedTimelineAttachments)) {
    throw new Error(`Camp attachment acceptance failed: ${JSON.stringify(attachments)}`)
  }
  if (captureAttachmentLightbox) {
    const openedLightbox = await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        const trigger = document.querySelector('.message-attachments .image-tile-preview, button[aria-label^="预览附件"]')
        trigger?.focus()
        trigger?.click()
        return Boolean(trigger)
      })()`,
      returnByValue: true
    })
    if (!openedLightbox.result?.result?.value) {
      throw new Error('Camp attachment image preview was not keyboard reachable')
    }
    await waitForExpression(cdp, `Boolean(document.querySelector('.attachment-lightbox img'))`, 5_000)
    await capture(cdp, `${outputPrefix}-attachment-lightbox.png`)
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' })
    await waitForExpression(cdp, `!document.querySelector('.attachment-lightbox')`, 5_000)
  }
  if (exerciseAttachmentInputs) {
    const inputExercise = await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        const composer = document.querySelector('.composer')
        const editor = document.querySelector('#camp-message')
        if (!composer
            || !editor
            || editor.getAttribute('contenteditable') !== 'true') return { started: false }

        const ordinaryClipboard = new DataTransfer()
        ordinaryClipboard.setData('text/plain', '普通文字粘贴')
        const ordinaryPaste = new ClipboardEvent('paste', {
          clipboardData: ordinaryClipboard,
          bubbles: true,
          cancelable: true
        })
        const ordinaryPasteHandled = !editor.dispatchEvent(ordinaryPaste)

        const pngBase64 =
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
        const pngBytes = Uint8Array.from(atob(pngBase64), (character) => character.charCodeAt(0))
        const dropData = new DataTransfer()
        dropData.items.add(new File(['drag-one'], '拖入说明.txt', { type: 'text/plain' }))
        dropData.items.add(new File([pngBytes], '拖入截图.png', { type: 'image/png' }))
        composer.dispatchEvent(new DragEvent('dragenter', {
          dataTransfer: dropData,
          bubbles: true,
          cancelable: true
        }))
        composer.dispatchEvent(new DragEvent('drop', {
          dataTransfer: dropData,
          bubbles: true,
          cancelable: true
        }))

        const pasteData = new DataTransfer()
        pasteData.items.add(new File(['paste-one'], '粘贴日志.txt', { type: 'text/plain' }))
        editor.dispatchEvent(new ClipboardEvent('paste', {
          clipboardData: pasteData,
          bubbles: true,
          cancelable: true
        }))
        return { started: true, ordinaryPasteHandled }
      })()`,
      returnByValue: true
    })
    const exercise = inputExercise.result?.result?.value
    if (!exercise?.started || !exercise?.ordinaryPasteHandled) {
      throw new Error(`Camp attachment input exercise did not start: ${JSON.stringify(exercise)}`)
    }
    const finalComposerCount = attachments.composerAttachments + 3
    const finalComposerImageCount = (attachments?.composerImages ?? 0) + 1
    await waitForExpression(
      cdp,
      `document.querySelectorAll('.composer-attachment-strip .attachment-card').length === ${finalComposerCount}
        && !document.querySelector('.attachment-preparing, .attachment-error')`,
      45_000
    )
    await waitForExpression(
      cdp,
      `document.querySelectorAll('.composer-attachment-strip .attachment-card img').length >= ${finalComposerImageCount}`,
      30_000
    )
    const body = await evaluate(cdp, `document.querySelector('#camp-message').textContent`)
    await replaceCampComposerText(cdp, '')
    await waitForExpression(cdp, `Boolean(document.querySelector('.composer button[type="submit"]:not(:disabled)'))`)
    await replaceCampComposerText(cdp, body)
    await waitForExpression(cdp, `(() => {
      const draft = ${composerDraftExpression(threadId)}
      return draft.body === ${JSON.stringify(body)} && draft.attachments.length === ${finalComposerCount}
    })()`)
    const before = await readComposerDraft(cdp, threadId)
    const { commandResult } = await request(cdp, 'thread.messages.send', {
      commandId: crypto.randomUUID(), threadId,
      content: { version: 2, segments: [] },
      sourceAttachments: [], quotes: [], replyToThreadMessageId: null, execution: null
    })
    assert.equal(commandResult.status, 'rejected')
    assert.equal(commandResult.code, 'camp_message.empty_body')
    assert.deepEqual(await readComposerDraft(cdp, threadId), before)

    await evaluate(cdp, `document.querySelector('.unified-primary-nav button[aria-label="队员"]').click()`)
    await waitForExpression(cdp, `document.querySelector('.members-workspace')?.getClientRects().length > 0`)
    await openThread()
    await waitForExpression(cdp, `document.querySelector('#camp-message')?.textContent === ${JSON.stringify(body)}
      && document.querySelectorAll('.composer-attachment-strip .attachment-card').length === ${finalComposerCount}
      && document.querySelectorAll('.composer-attachment-strip .attachment-card img').length >= ${finalComposerImageCount}`, 30_000)
    attachments = {
      ...await inspectAttachments(),
      dragAndPasteAccepted: true,
      ordinaryTextPastePreserved: true,
      attachmentOnlySendEnabled: true,
      rejectedSendRetainedDraft: true,
      navigationRestoredDraft: true
    }
  }
  await capture(cdp, `${outputPrefix}-activity.png`)
  const details = await evaluate(cdp, `[...document.querySelectorAll('.camp-detail-entry')].map(button => button.dataset.detail)`)
  const result = {
    threadId, details, ...attachments, approvalRouting: { present: hasPending, summaryFocused: hasPending },
    ...await evaluate(cdp, `({
      theme: document.documentElement.dataset.theme,
      viewport: { width: window.innerWidth, height: window.innerHeight }
    })`)
  }
  assert.ok(!attachments.leakedAbsolutePath, 'Thread exposed an absolute attachment path')
  if (expectedTheme) assert.equal(result.theme, expectedTheme)
  if (theme === 'system') assert.ok(['day', 'night'].includes(result.theme))
  if (!relaxed) assert.ok(details.includes('members'), 'Strict inspection needs a group Thread')
  if (details.includes('members')) {
    await openDetail('members')
    const rows = '.camp-members-panel .camp-inspector-member-row'
    await waitForExpression(cdp, `Boolean(document.querySelector('.camp-members-panel:not([hidden]) .camp-members-summary'))`)
    result.members = await evaluate(cdp, `document.querySelectorAll(${JSON.stringify(rows)}).length`)
    if (!relaxed) {
      assert.ok(result.members >= 2, 'Changing the lead requires two members')
      const candidate = await evaluate(cdp, `(() => {
        const row = [...document.querySelectorAll('${rows}:not(.is-away)')]
          .find(row => !row.querySelector('.camp-inspector-member-name small'))
        if (!row) return null
        const button = row.querySelector('.camp-member-action-button')
        button.focus()
        button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
        return row.querySelector('.camp-inspector-member-name strong').textContent
      })()`)
      assert.ok(candidate, 'No eligible alternate lead was available')
      await waitForExpression(cdp, `Boolean(document.querySelector('.camp-member-menu'))`)
      await capture(cdp, `${outputPrefix}-members-lead-menu.png`)
      await evaluate(cdp, `[...document.querySelectorAll('.camp-member-menu-item:not([data-disabled])')]
        .find(item => item.querySelector('strong')?.textContent === '设为队长').click()`)
      await waitForExpression(cdp, `[...document.querySelectorAll('.camp-inspector-member-name')]
        .some(name => name.querySelector('strong')?.textContent === ${JSON.stringify(candidate)}
          && name.querySelector('small')?.textContent === '队长')`, 15_000)
      result.leadChanged = true
    }
    await capture(cdp, `${outputPrefix}-members.png`)
  }
  if (details.includes('tasks')) {
    await openDetail('tasks')
    await waitForExpression(cdp, `Boolean(document.querySelector('.task-panel-scroll:not([hidden])'))`)
    result.tasks = await evaluate(cdp, `document.querySelectorAll('.task-list-row').length`)
    await capture(cdp, `${outputPrefix}-tasks.png`)
  }
  cdp.close()
  console.log(JSON.stringify({ ok: true, ...result }, null, 2))
  for (const suffix of ['activity', 'inspector-hidden', details.includes('members') && 'members',
    details.includes('tasks') && 'tasks', result.leadChanged && 'members-lead-menu',
    captureAttachmentLightbox && 'attachment-lightbox', hasPending && 'approval-focus']) {
    if (suffix) console.log(`${outputPrefix}-${suffix}.png`)
  }
} finally {
  await terminateChild(app)
}

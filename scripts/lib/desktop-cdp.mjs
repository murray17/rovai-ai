import { writeFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'

// A fixed port can belong to another test. Only trust the browser endpoint
// announced by this child, including its per-launch browser id.
export async function waitForTarget(requestedPort, stderr, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs
  const readLog = typeof stderr === 'function' ? stderr : () => stderr.join('')
  while (Date.now() < deadline) {
    const log = readLog()
    const match = log.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:(\d+)\/devtools\/browser\/[\w-]+)\s/)
    if (!match) {
      if (/failed to bind|cannot start http server|bind\(\) failed/i.test(log)) {
        throw new Error(`DevTools could not bind port ${requestedPort}`)
      }
      await wait(100)
      continue
    }
    const port = Number(match[2])
    if (requestedPort !== 0 && requestedPort !== port) throw new Error(`Unexpected DevTools port ${port}`)
    // Enumerate over the browser-specific socket. An HTTP /json lookup could
    // return another child's page if this process exited and the port was reused.
    const browser = await connectCdp(match[1], { timeoutMs: Math.max(1, deadline - Date.now()) })
    try {
      do {
        const { result } = await browser.send('Target.getTargets')
        const page = result.targetInfos.find(target => target.type === 'page')
        if (page) {
          if (!/^[\w-]+$/.test(page.targetId ?? '')) throw new Error('Invalid DevTools page id')
          const webSocketDebuggerUrl = `ws://127.0.0.1:${port}/devtools/page/${page.targetId}`
          return { ...page, port, webSocketDebuggerUrl }
        }
        await wait(100)
      } while (Date.now() < deadline)
    } finally {
      browser.close()
    }
    break
  }
  throw new Error(`DevTools target did not appear. ${readLog().slice(-2000)}`)
}

export async function connectCdp(url, { onEvent, timeoutMs } = {}) {
  const socket = new WebSocket(url)
  const pending = new Map()
  let nextId = 1
  await new Promise((resolveOpen, rejectOpen) => {
    const timer = timeoutMs && setTimeout(() => {
      rejectOpen(new Error('CDP connection timed out'))
      socket.close()
    }, timeoutMs)
    socket.addEventListener('open', () => { clearTimeout(timer); resolveOpen() }, { once: true })
    socket.addEventListener('error', () => { clearTimeout(timer); rejectOpen(new Error('CDP connection failed')) }, { once: true })
  })
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data))
    if (!message.id) {
      onEvent?.(message)
      return
    }
    const request = pending.get(message.id)
    if (!request) return
    pending.delete(message.id)
    clearTimeout(request.timer)
    if (message.error) request.reject(new Error(message.error.message))
    else request.resolve(message)
  })
  socket.addEventListener('close', () => {
    for (const request of pending.values()) {
      clearTimeout(request.timer)
      request.reject(new Error('CDP connection closed'))
    }
    pending.clear()
  })
  return {
    send(method, params = {}) {
      return new Promise((resolveSend, rejectSend) => {
        if (socket.readyState !== WebSocket.OPEN) {
          rejectSend(new Error('CDP connection is not open'))
          return
        }
        const id = nextId++
        socket.send(JSON.stringify({ id, method, params }))
        const timer = timeoutMs && setTimeout(() => {
          pending.delete(id)
          rejectSend(new Error(`CDP ${method} timed out`))
        }, timeoutMs)
        pending.set(id, { resolve: resolveSend, reject: rejectSend, timer })
      })
    },
    close() {
      socket.close()
    }
  }
}

export async function evaluate(cdp, expression, awaitPromise = false) {
  const response = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise,
    returnByValue: true
  })
  if (response.result?.exceptionDetails) {
    throw new Error(response.result.exceptionDetails.exception?.description
      ?? response.result.exceptionDetails.text
      ?? `Evaluation failed: ${expression}`)
  }
  return response.result?.result?.value
}

export const composerDraftStoragePrefix = 'rovai.camp-composer-draft.v1:'

export function storedComposerDraftExpression(threadId) {
  const key = JSON.stringify(composerDraftStoragePrefix + threadId)
  return `(() => {
    const session = typeof sessionStorage !== 'undefined' && JSON.parse(sessionStorage.getItem('rovai.web.session.v1'))
    if (!session) return localStorage.getItem(${key})
    const scope = [session.origin, session.ownerId, session.editor.clientId].join('/')
    return sessionStorage.getItem('rovai.web:' + encodeURIComponent(scope) + ':' + ${key})
  })()`
}

export function composerDraftExpression(threadId) {
  // Public Thread drafts are client-local. An absent storage row is the persisted empty draft.
  return `(() => {
    const encoded = ${storedComposerDraftExpression(threadId)}
    if (!encoded) return {
      threadId: ${JSON.stringify(threadId)}, body: '', content: { version: 2, segments: [] },
      quotes: [], attachments: [], replyIntent: null, continuationIntent: null
    }
    const draft = JSON.parse(encoded)
    return {
      ...draft,
      threadId: draft.threadId ?? draft.campId,
      replyIntent: draft.replyIntent && {
        ...draft.replyIntent,
        replyToThreadMessageId: draft.replyIntent.replyToThreadMessageId ?? draft.replyIntent.replyToCampMessageId
      },
      continuationIntent: draft.continuationIntent && {
        ...draft.continuationIntent,
        sourceThreadMessageId: draft.continuationIntent.sourceThreadMessageId ?? draft.continuationIntent.sourceCampMessageId
      }
    }
  })()`
}

export function readComposerDraft(cdp, threadId) {
  return evaluate(cdp, composerDraftExpression(threadId))
}

export async function replaceCampComposerText(cdp, text) {
  const selected = await evaluate(cdp, `(() => {
    const editor = document.querySelector('#camp-message[contenteditable=true]:not([aria-disabled=true])')
    if (!editor) return false
    editor.focus()
    window.getSelection().selectAllChildren(editor)
    return document.activeElement === editor
  })()`)
  if (!selected) throw new Error('Structured Thread composer was not editable')
  if (text) {
    await cdp.send('Input.insertText', { text })
  } else {
    for (const type of ['keyDown', 'keyUp']) {
      await cdp.send('Input.dispatchKeyEvent', { type, key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 })
    }
  }
  await waitForExpression(cdp, `document.querySelector('#camp-message')?.textContent === ${JSON.stringify(text)}`, 5_000)
}

export async function capture(cdp, path) {
  const result = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: false,
    fromSurface: true
  })
  await writeFile(path, Buffer.from(result.result.data, 'base64'))
}

export async function request(cdp, method, params = {}) {
  return evaluate(cdp,
    `window.rovai.request(${JSON.stringify(method)}, ${JSON.stringify(params)})`, true)
}

export async function waitForExpression(cdp, expression, timeoutMs = 10_000, awaitPromise = false) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeoutMs) {
    if (await evaluate(cdp, expression, awaitPromise)) return
    await wait(100)
  }
  if (await evaluate(cdp, expression, awaitPromise)) return
  throw new Error(`Expression did not become true within ${timeoutMs}ms: ${expression}`)
}

export async function waitForSelector(cdp, selector, timeoutMs = 10_000) {
  await waitForExpression(cdp, `Boolean(document.querySelector(${JSON.stringify(selector)}))`, timeoutMs)
}

export async function openSettingsSection(cdp, label) {
  const entry = `[...document.querySelectorAll('.settings-sidebar-menu button')]
    .find(button => button.textContent.trim() === ${JSON.stringify(label)})`
  if (!await evaluate(cdp, `Boolean(${entry})`)) {
    await waitForSelector(cdp, '.unified-sidebar-footer .sidebar-settings-main')
    await evaluate(cdp, `document.querySelector('.unified-sidebar-footer .sidebar-settings-main').click()`)
    await waitForExpression(cdp, `Boolean(${entry})`)
  }
  const focused = await evaluate(cdp, `(() => {
    const button = ${entry}
    button.focus()
    button.click()
    return document.activeElement === button
  })()`)
  if (!focused) throw new Error(`${label} settings entry is not keyboard focusable`)
}

export async function setTheme(cdp, preference) {
  await evaluate(cdp, `window.rovai.appearance.setPreference(${JSON.stringify(preference)})`, true)
  const expectedTheme = preference === 'night' ? 'night' : 'day'
  await waitForExpression(cdp,
    `document.documentElement.dataset.theme === ${JSON.stringify(expectedTheme)}`)
}

export async function closeApp({ cdp, child }, timeoutMs = 5_000) {
  try {
    await Promise.race([cdp.send('Browser.close'), wait(1_000, undefined, { ref: false })])
  } catch {
    // The isolated App may already have exited.
  }
  cdp.close()
  // An available or reused port says nothing about this process's exit.
  if (await exited(child, timeoutMs)) return
  await terminateChild(child)
  throw new Error('Isolated App did not close gracefully')
}

function exited(child, timeoutMs) {
  if (child.exitCode !== null || child.signalCode !== null) return true
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      child.off('exit', done)
      resolve(false)
    }, timeoutMs)
    function done() {
      clearTimeout(timer)
      resolve(true)
    }
    child.once('exit', done)
  })
}

export async function terminateChild(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  child.kill('SIGTERM')
  if (await exited(child, 3_000)) return
  child.kill('SIGKILL')
  if (!await exited(child, 3_000)) throw new Error('Isolated App did not exit')
}

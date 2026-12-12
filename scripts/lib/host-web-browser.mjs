import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { connectCdp, evaluate as evaluateCdp } from './desktop-cdp.mjs'
import { assertBrowserLaunchAvailable } from './electron-sandbox-capability.mjs'

export const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

// Each caller supplies an isolated profile. This helper owns the process it starts.
export async function launchAcceptanceBrowser({ executable, args, env = process.env }) {
  assertBrowserLaunchAvailable()
  const child = spawn(executable, args, { env, stdio: ['ignore', 'pipe', 'pipe'] })
  // Crashpad may inherit stderr beyond Chrome's lifetime. Wait for our process,
  // then close the log pipes instead of waiting indefinitely for that descendant.
  let launchError
  const closed = new Promise(resolve => {
    child.once('exit', resolve)
    child.once('error', error => { launchError = error; resolve() })
  })
  let log = ''
  const collect = chunk => { log = (log + chunk).slice(-65_000) }
  child.stdout.on('data', collect)
  child.stderr.on('data', collect)
  let cdp
  const close = async () => {
    if (cdp) void cdp.send('Browser.close').catch(() => child.kill('SIGTERM'))
    else child.kill('SIGTERM')
    const timer = setTimeout(() => child.kill('SIGKILL'), 15_000)
    try { await closed } finally { clearTimeout(timer); cdp?.close(); child.stdout.destroy(); child.stderr.destroy() }
  }
  try {
    let port
    for (let i = 0; i < 450; i++) {
      port = log.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/)?.[1]
      if (port) break
      if (launchError) throw launchError
      if (child.exitCode !== null || child.signalCode !== null) throw Error(log.slice(-2000))
      await pause(100)
    }
    assert.ok(port, log.slice(-2000))
    let target
    for (let i = 0; i < 100; i++) {
      target = (await fetch(`http://127.0.0.1:${port}/json`).then(r => r.json())).find(t => t.type === 'page')
      if (target) break
      await pause(100)
    }
    assert.ok(target)
    const errors = []
    const responses = []
    const fileChoosers = []
    const protocolListeners = new Set()
    const onEvent = message => {
      for (const listener of protocolListeners) listener(message)
      if (message.method === 'Runtime.exceptionThrown') {
        errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text)
      }
      if (message.method === 'Page.fileChooserOpened') fileChoosers.push(message.params)
      if (message.method === 'Network.responseReceived') {
        const { response, requestId } = message.params
        const path = new URL(response.url).pathname
        if (path.startsWith('/api/')) responses.push({ requestId, path: path.startsWith('/api/v1/downloads/') ? '/api/v1/downloads/[redacted]' : path, status: response.status })
      }
    }
    cdp = await connectCdp(target.webSocketDebuggerUrl, { onEvent, timeoutMs: 20_000 })
    const page = acceptancePage(cdp, errors)
    await page.send('Page.enable')
    await page.send('Runtime.enable')
    await page.send('Network.enable')
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 920, deviceScaleFactor: 1, mobile: false })
    return {
      ...page, responses, fileChoosers, close,
      onProtocolEvent(listener) { protocolListeners.add(listener); return () => protocolListeners.delete(listener) }
    }
  } catch (error) {
    await close()
    throw error
  }
}

export function acceptancePage(cdp, errors = []) {
  const send = async (method, params) => (await cdp.send(method, params)).result
  const evaluate = expression => evaluateCdp(cdp, expression, true)
  return {
    send, evaluate, errors,
    async key(key) {
      const params = { key, code: key, windowsVirtualKeyCode: { Enter: 13, Escape: 27, Backspace: 8 }[key] }
      await send('Input.dispatchKeyEvent', { type: 'keyDown', ...params })
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...params })
    },
    async click(expression, button = 'left') {
      let point = await evaluate(`(() => { const e = ${expression}; if (!e) throw Error('Click target missing: ' + ${JSON.stringify(expression)}); e.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 } })()`)
      // Native pointers enter the target before pressing. This also reveals
      // production hover controls whose pointer-events are otherwise disabled.
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point })
      await evaluate('new Promise(resolve => requestAnimationFrame(() => resolve(true)))')
      // Panel expansion can move a target after scrolling. Press its settled
      // location rather than the pre-layout position of another control.
      for (let attempt = 0; attempt < 10; attempt++) {
        await pause(50)
        const next = await evaluate(`(()=>{const r=(${expression}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`)
        const settled = Math.abs(next.x-point.x)<1 && Math.abs(next.y-point.y)<1
        point = next
        if (settled) break
      }
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button, clickCount: 1 })
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button, clickCount: 1 })
    },
    async wait(expression, timeout = 12_000) {
      const deadline = Date.now() + timeout
      while (Date.now() < deadline) {
        try { if (await evaluate(expression)) return }
        catch (error) {
          // A reload replaces CDP's execution context before the new document
          // is ready. Retry only that transition, never application failures.
          if (!/Execution context was destroyed|Cannot find context|Inspected target navigated or closed/.test(error?.message ?? String(error))) throw error
        }
        if (errors.length) throw Error(errors.join('\n'))
        await pause(100)
      }
      throw Error(`Timed out: ${expression}\n${await evaluate('document.body.innerText.slice(-4000)')}`)
    },
    async setFiles(selector, files) {
      const { root } = await send('DOM.getDocument')
      const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector })
      assert.ok(nodeId, `Missing file input: ${selector}`)
      await send('DOM.setFileInputFiles', { nodeId, files })
    },
    async capture(path) {
      const reply = await send('Page.captureScreenshot', { format: 'png' })
      await writeFile(path, Buffer.from(reply.data, 'base64'))
    }
  }
}

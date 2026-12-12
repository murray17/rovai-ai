import assert from 'node:assert/strict'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { preserveClipboard } from './desktop-acceptance.mjs'
import { composerDraftExpression, connectCdp, waitForTarget } from './desktop-cdp.mjs'

test('CDP only selects a page from the browser announced by this child', async t => {
  const original = globalThis.WebSocket
  t.after(() => { globalThis.WebSocket = original })
  const browser = 'ws://127.0.0.1:41001/devtools/browser/fixture'
  let owner = browser
  let targetId = 'first'
  const sockets = []
  globalThis.WebSocket = class extends EventTarget {
    static OPEN = 1
    readyState = 1
    constructor(url) {
      super()
      assert.equal(url, browser)
      sockets.push(this)
      queueMicrotask(() => this.dispatchEvent(new Event(url === owner ? 'open' : 'error')))
    }
    send(message) {
      const { id, method } = JSON.parse(message)
      assert.equal(method, 'Target.getTargets')
      // Another process now serves HTTP on this port. The existing socket
      // still belongs to the child and must be the sole source of page IDs.
      owner = browser + '-replacement'
      const targetInfos = [{ type: 'worker' }, { type: 'page', targetId }]
      queueMicrotask(() => this.dispatchEvent(new MessageEvent('message', {
        data: JSON.stringify({ id, result: { targetInfos } })
      })))
    }
    close() { this.readyState = 3 }
  }
  await assert.rejects(waitForTarget(9471, ['Failed to bind: Address already in use']), /could not bind/)
  const log = ['DevTools listening on ', browser, '\n']
  await assert.rejects(waitForTarget(9471, log), /Unexpected DevTools port/)
  assert.equal(sockets.length, 0)
  const target = await waitForTarget(0, log)
  assert.equal(target.port, 41001)
  assert.equal(target.webSocketDebuggerUrl, 'ws://127.0.0.1:41001/devtools/page/first')
  assert.equal(sockets[0].readyState, 3)
  await assert.rejects(waitForTarget(41001, log), /connection failed/)
  owner = browser
  targetId = '../other'
  await assert.rejects(waitForTarget(41001, log), /Invalid DevTools page id/)
  assert.equal(sockets.at(-1).readyState, 3)
})

test('CDP routes replies by id, forwards events and settles all calls on disconnect', async t => {
  let socket
  const original = globalThis.WebSocket
  t.after(() => { globalThis.WebSocket = original })
  globalThis.WebSocket = class extends EventTarget {
    static OPEN = 1
    readyState = 1
    sent = []
    constructor() {
      super()
      socket = this
      queueMicrotask(() => this.dispatchEvent(new Event('open')))
    }
    send(message) { this.sent.push(JSON.parse(message)) }
    receive(message) { this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) })) }
    close() {
      this.readyState = 3
      this.dispatchEvent(new Event('close'))
    }
  }

  const events = []
  const cdp = await connectCdp('ws://fixture', { onEvent: event => events.push(event), timeoutMs: 50 })
  const first = cdp.send('Page.enable')
  const second = cdp.send('Runtime.evaluate', { expression: '1' })
  assert.deepEqual(socket.sent[1], { id: 2, method: 'Runtime.evaluate', params: { expression: '1' } })
  socket.receive({ method: 'Page.loadEventFired' })
  socket.receive({ id: 2, result: { value: 1 } })
  socket.receive({ id: 1, error: { message: 'denied' } })
  assert.deepEqual(await second, { id: 2, result: { value: 1 } })
  await assert.rejects(first, /denied/)
  assert.deepEqual(events, [{ method: 'Page.loadEventFired' }])
  await assert.rejects(cdp.send('Page.enable'), /timed out/)
  const pending = ['Page.enable', 'Runtime.enable'].map(method => assert.rejects(cdp.send(method), /closed/))
  cdp.close()
  await Promise.all(pending)
  await assert.rejects(cdp.send('Page.enable'), /not open/)
})

function fakePasteboard() {
  let current = { changeCount: 0, items: [] }
  return {
    copy(text, extra = []) {
      const data = Buffer.from(text).toString('base64')
      current = { changeCount: current.changeCount + 1, items: [[{ type: 'public.utf8-plain-text', data }], ...extra] }
      return current.items
    },
    exchange(snapshot) {
      if (!snapshot) return current
      if (snapshot.changeCount !== current.changeCount) return false
      current = { ...snapshot, changeCount: snapshot.changeCount + 1 }
      return true
    }
  }
}

test('clipboard restores the most recent user copy with every flavor even after a failed action', async () => {
  const board = fakePasteboard()
  const clipboard = await preserveClipboard(board.exchange)
  await clipboard.write('one', () => board.copy('one'))
  const latest = board.copy('新的内容', [[{ type: 'public.png', data: 'AP8=' }, { type: 'custom', data: 'AA==' }]])
  await clipboard.write('two', () => board.copy('two'))
  await assert.rejects(clipboard.write('three', () => {
    board.copy('three')
    throw new Error('action failed')
  }), /action failed/)
  assert.equal(await clipboard.restore(), true)
  assert.deepEqual(await clipboard.readItems(), latest)
})

test('clipboard leaves later user copies intact, even with the same text', async () => {
  const board = fakePasteboard()
  const clipboard = await preserveClipboard(board.exchange)
  await clipboard.write('test', () => board.copy('test'))
  const same = board.copy('test')
  assert.equal(await clipboard.restore(), false)
  assert.deepEqual(await clipboard.readItems(), same)
  const different = await clipboard.write('test', () => board.copy('user'))
  assert.equal(await clipboard.restore(), false)
  assert.deepEqual(await clipboard.readItems(), different)
})

test('clipboard keeps a same-text user copy made before the action finishes', async () => {
  const board = fakePasteboard()
  board.copy('initial')
  const clipboard = await preserveClipboard(board.exchange)
  const userCopy = await clipboard.write('123', () => {
    board.copy('123')
    return board.copy('123', [[{ type: 'public.rtf', data: 'MTIz' }]])
  })
  assert.equal(await clipboard.restore(), false)
  assert.deepEqual(await clipboard.readItems(), userCopy)
  await clipboard.write('next', () => board.copy('next'))
  assert.equal(await clipboard.restore(), true)
  assert.deepEqual(await clipboard.readItems(), userCopy)
})

test('draft checks read only the requested local thread and map stored reply and continuation ids', () => {
  const read = id => runInNewContext(composerDraftExpression(id), {
    localStorage: { getItem: key => key === 'rovai.camp-composer-draft.v1:a' ? JSON.stringify({
      campId: 'a', body: 'text', replyIntent: { replyToCampMessageId: 'r' },
      continuationIntent: { sourceCampMessageId: 'c' }
    }) : null }
  })
  const draft = read('a')
  assert.equal(draft.threadId, 'a')
  assert.equal(draft.replyIntent.replyToThreadMessageId, 'r')
  assert.equal(draft.continuationIntent.sourceThreadMessageId, 'c')
  assert.equal(read('b').body, '')
  assert.equal(read('b').attachments.length, 0)
})

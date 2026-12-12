import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import activate from '../../crates/rovai-core/src/pi/managed-host.ts'

test('Pi uses the current binding for each prompt and can continue without usage metrics', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'rovai-pi-extension-'))
  const file = join(root, 'binding.json')
  const previous = process.env.ROVAI_PI_HOST_BINDING_FILE
  t.after(() => {
    if (previous === undefined) delete process.env.ROVAI_PI_HOST_BINDING_FILE
    else process.env.ROVAI_PI_HOST_BINDING_FILE = previous
    rmSync(root, { recursive: true, force: true })
  })
  process.env.ROVAI_PI_HOST_BINDING_FILE = file
  const host = { extensionVersion: 'rovai-pi-host-v8', hostInstanceId: 'host', hostBindingGeneration: 2 }
  const run = { agentRunId: 'run', executionEpoch: 3, nativeBindingId: 'binding', nativeBindingGeneration: 4 }
  const bind = (bootstrap) => writeFileSync(file, JSON.stringify({
    ...host, ...run, schemaVersion: 3, expectedNativeSessionId: 'session', bootstrap,
    bootstrapPayloadDigest: createHash('sha256').update(bootstrap).digest('hex')
  }), { mode: 0o600 })

  const handlers = new Map()
  const updates = []
  const sessionFile = join(root, 'session.jsonl')
  const ctx = {
    sessionManager: {
      getSessionFile: () => sessionFile, getSessionId: () => 'session', getCwd: () => root
    },
    ui: { setStatus: (key, text) => updates.push([key, JSON.parse(text)]) },
    model: { provider: 'provider', id: 'model' },
    getContextUsage: () => ({ tokens: 32, contextWindow: 100, content: 'private' })
  }
  bind('first')
  activate({ on: (event, handler) => handlers.set(event, handler) })
  assert.deepEqual([...handlers.keys()].sort(), ['before_agent_start', 'session_compact', 'session_start', 'turn_end'])
  await handlers.get('session_start')({}, ctx)
  assert.deepEqual(updates.pop(), ['rovai-managed-session-state', {
    ...host, schemaVersion: 3, sessionId: 'session', sessionFile, cwd: root
  }])
  const prompt = () => handlers.get('before_agent_start')({ systemPrompt: 'native' }, ctx)
  assert.deepEqual(await prompt(), { systemPrompt: 'native\n\nfirst' })
  for (const event of ['turn_end', 'session_compact']) {
    await handlers.get(event)({}, ctx)
    assert.deepEqual(updates.pop(), ['rovai-managed-context-usage', {
      ...host, ...run, schemaVersion: 1, sessionId: 'session', provider: 'provider',
      modelId: 'model', usedTokens: 32, windowTokens: 100
    }])
  }
  ctx.getContextUsage = () => { throw new Error('metrics unavailable') }
  await handlers.get('turn_end')({}, ctx)
  bind('next')
  assert.deepEqual(await prompt(), { systemPrompt: 'native\n\nnext' })
  assert.deepEqual(updates, [])
})

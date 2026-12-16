import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import react from '@vitejs/plugin-react'
import electron from 'electron'
import { build } from 'vite'
import { admitElectronIntegrationTest } from './electron-sandbox-capability.mjs'
const root = resolve(import.meta.dirname, '../..')
const source = join(root, 'scripts/fixtures/member-creation')
for (const [name, entry, flow] of [
  ['AI teammate creation uses the ordinary draft, send, navigation and member surfaces', 'main.cjs'],
  ['Pending conversation drafts survive switching, refresh and window recreation', 'pending-draft-main.cjs'],
  ['BusinessApp sends annotated excerpts without a body in group threads', 'pending-draft-main.cjs', 'group'],
  ['BusinessApp sends annotated excerpts without a body in one-on-one threads', 'pending-draft-main.cjs', 'one_on_one'],
  ['Saving and undoing conversation defaults restores the selected scope', 'pending-draft-main.cjs', 'default-undo'],
  ['Team creation preserves save receipts and late initial selection', 'renderer-regression-main.cjs', 'teams'],
  ['Published user images keep their first frame and read the source only on a cache miss', 'renderer-regression-main.cjs', 'user-images'],
  ['Runtime environment settings guard app navigation and preserve hidden drafts', 'environment-main.cjs']
]) test(name, { timeout: 180_000 }, async t => {
  if (!admitElectronIntegrationTest(t)) return
  const fixture = await mkdtemp(join(tmpdir(), 'rovai-member-creation-test-'))
  let child, closed, passed = false
  try {
    await build({ configFile: false, root: source, base: './', logLevel: 'error', plugins: [react()],
      define: flow === 'teams' ? { 'process.env.NODE_ENV': '"development"' } : undefined,
      resolve: { alias: { '@contracts': join(root, 'packages/contracts/src/index.ts') } }, build: { outDir: join(fixture, 'renderer'), minify: false } })
    const env = { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true' }
    delete env.ELECTRON_RUN_AS_NODE
    console.log(`Automatic acceptance userData: ${join(fixture, 'user-data')}; memory adapter only, no Core, Skill Library or Runtime`)
    child = spawn(electron, [join(source, entry), join(fixture, 'renderer/index.html'), join(fixture, 'user-data'), ...(flow ? [flow] : []), ...(process.platform === 'linux' ? ['--no-sandbox'] : [])], { env, stdio: ['ignore', 'pipe', 'pipe'] })
    closed = once(child, 'close')
    let output = ''
    child.stdout.on('data', chunk => { output += chunk })
    child.stderr.on('data', chunk => { output += chunk })
    const timer = setTimeout(() => child.kill('SIGKILL'), 150_000)
    let code
    try { [code] = await closed } finally { clearTimeout(timer) }
    assert.equal(code, 0, output)
    console.log(output.split('\n').filter(line => line.startsWith('{')).join('\n'))
    passed = true
  } finally {
    if (child && child.exitCode === null && child.signalCode === null) { child.kill('SIGKILL'); await closed }
    if (!passed || process.env.ROVAI_KEEP_MEMBER_CREATION_FIXTURE === '1') console.log(`Member creation fixture: ${fixture}`)
    else await rm(fixture, { recursive: true, force: true })
  }
})

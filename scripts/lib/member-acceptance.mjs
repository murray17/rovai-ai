import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { assertUserDataIsIsolated, seedCompletedOnboardingForAcceptance } from './dev-desktop.mjs'
import { launchAcceptanceBrowser } from './host-web-browser.mjs'
import { removeEphemeralRuntimeCampFilesRoot } from './runtime-camp-files-root.mjs'

export const editor = '.member-editor-page:not([hidden]) '
export const element = selector => `document.querySelector(${JSON.stringify(selector)})`
export const row = id => `[data-member-select="${id}"]`
export const menuItem = label =>
  `[...document.querySelectorAll('.member-editor-menu-item')].find(item => item.textContent.trim() === ${JSON.stringify(label)})`

export async function acceptMembers(suite, verify) {
  const prefix = `ROVAI_MEMBER_${suite.toUpperCase()}_ACCEPT_`
  const app = resolve(process.argv[2] ?? join(import.meta.dirname, '../../dist/mac-arm64/Rovai AI.app'))
  const supplied = process.env[prefix + 'DATA_DIR']
  const directory = assertUserDataIsIsolated(supplied ?? await mkdtemp(join(tmpdir(), `rovai-member-${suite}-`)))
  await mkdir(directory, { recursive: true, mode: 0o700 })
  const root = await realpath(directory)
  assert.deepEqual(await readdir(root), [], 'Member acceptance requires an empty isolated directory')
  const dataDir = join(root, 'user-data')
  const output = process.env[prefix + 'OUTPUT_DIR'] ?? await mkdtemp(join(tmpdir(), `rovai-${suite}-captures-`))
  const outputDir = assertUserDataIsIsolated(output)
  await mkdir(outputDir, { recursive: true, mode: 0o700 })
  const port = process.env[prefix + 'DEBUG_PORT'] ?? 0
  const env = {
    ...process.env, ROVAI_ALLOW_ISOLATED_INSTANCE: '1', ROVAI_DISABLE_AUTO_UPDATE_CHECKS: '1',
    CODEX_HOME: join(dataDir, 'codex-home')
  }
  delete env.ELECTRON_RUN_AS_NODE
  console.log(JSON.stringify({ channel: 'automatic_acceptance', dataDir, skills: join(dataDir, 'managed-skill-library'), outputDir }))
  seedCompletedOnboardingForAcceptance(dataDir)

  // Every restart uses the same private profile and a newly identified browser.
  async function launch(check) {
    const page = await launchAcceptanceBrowser({
      executable: join(app, 'Contents/MacOS/Rovai AI'),
      args: [`--user-data-dir=${dataDir}`, `--remote-debugging-port=${port}`], env
    })
    const { evaluate, wait, click, send } = page
    const ask = (method, params = {}) => evaluate(`window.rovai.request(${JSON.stringify(method)}, ${JSON.stringify(params)})
      .catch(error => { throw Error(${JSON.stringify(method)} + ': ' + JSON.stringify(error)) })`)
    const command = async (method, command) => {
      const result = await ask(method, { commandId: randomUUID(), command })
      assert.equal(result.status, 'applied', JSON.stringify(result))
      return result
    }
    const press = async selector => {
      const target = element(selector)
      await wait(`${target}?.getClientRects().length && !${target}.disabled`)
      await click(target)
    }
    const fill = async (selector, text) => {
      await press(selector)
      await evaluate(`${element(selector)}.select()`)
      await send('Input.insertText', { text })
      await wait(`${element(selector)}.value === ${JSON.stringify(text)}`)
    }
    const theme = async preference => {
      await evaluate(`window.rovai.appearance.setPreference(${JSON.stringify(preference)})`)
      await wait(`document.documentElement.dataset.themeId === ${JSON.stringify(preference)}`)
    }
    const members = async () => {
      await press('.unified-sidebar button[aria-label="队员"]')
      await wait(`Boolean(${element('.member-sidebar-select')})`)
    }
    const select = async id => {
      await press(row(id))
      await wait(`${element(row(id))}?.getAttribute('aria-current') === 'true' && Boolean(${element(editor + '.member-identity-form')})`)
    }
    const choose = async label => {
      await wait(`Boolean(${menuItem(label)})`)
      await click(menuItem(label))
    }
    const capture = name => page.capture(join(outputDir, `${name}.png`))
    try {
      await wait(`window.rovai?.supervisor.getSnapshot().then(s => ['ready', 'blocked'].includes(s.fullCoreState))`, 45_000)
      const state = await evaluate('window.rovai.supervisor.getSnapshot()')
      assert.equal(state.fullCoreState, 'ready', JSON.stringify(state.lastError))
      assert.equal((await ask('app.info')).dataDir, dataDir)
      await send('Emulation.setFocusEmulationEnabled', { enabled: true })
      await wait("document.querySelector('.unified-sidebar') && !document.querySelector('.startup-loading-canvas')")
      const value = await check({ ...page, ask, command, press, fill, theme, members, select, choose, capture })
      assert.deepEqual(page.errors, [])
      return value
    } catch (error) {
      await capture('failure').catch(() => {})
      throw error
    } finally {
      await page.close()
    }
  }

  const verified = await verify(launch, dataDir)
  const report = { ok: true, app, outputDir, verified }
  await writeFile(join(outputDir, `member-${suite}-acceptance.json`), JSON.stringify(report, null, 2))
  if (!supplied) {
    await removeEphemeralRuntimeCampFilesRoot(dataDir)
    await rm(root, { recursive: true, force: true })
  }
  console.log(JSON.stringify(report))
}

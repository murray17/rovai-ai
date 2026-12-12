import assert from 'node:assert/strict'
import { rename, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { installControlledMemberRuntime } from './lib/controlled-member-runtime.mjs'
import { acceptMembers, editor, element, row } from './lib/member-acceptance.mjs'

const displayName = '自定义像素伙伴'
const builtins = ['luoke', 'muwa', 'mianzhi', 'qilu']

await acceptMembers('avatar', async (launch, dataDir) => {
  const { agentId, avatarRef, orphan } = await launch(async page => {
    const { ask, members, select, press, choose, fill, wait, theme, capture } = page
    await theme('day')
    await members()
    const profiles = await ask('members.list')
    for (const [index, role] of builtins.entries()) {
      const id = `agent_${index + 1}`
      assert.equal(profiles.find(profile => profile.agentId === id)?.avatarRef, `rovai://member-avatar/builtin/${role}/v1`)
      await wait(`${element(row(id) + ' img')}?.naturalWidth > 0`)
    }
    await capture('builtin-day')
    await press('button[aria-label="选择添加方式"]')
    await choose('手动创建')
    await fill(editor + '.member-identity-form input', displayName)
    await press(editor + 'button[aria-label="创建队员"]')
    await wait(`Boolean(${element(`.member-sidebar-select[aria-label^="${displayName}，"]`)})`)
    const created = (await ask('members.list')).find(profile => profile.displayName === displayName)
    assert.match(created.agentId, /^agent_[1-9]\d*$/)
    assert.ok(!Object.hasOwn(created, 'handle'))
    assert.equal(created.avatarRef, null)

    await select(created.agentId)
    await press(editor + '.member-avatar-trigger')
    await press('.avatar-picker-preset-toggle[aria-expanded="false"]')
    await wait(`${element('.member-editor-avatar-option[aria-label="叮叮"] img')}?.naturalWidth > 0`)
    await capture('avatar-presets')
    await press('.member-editor-avatar-option[aria-label="叮叮"]')
    await press(editor + 'button[aria-label="保存队员信息"]')
    await wait(`${element(editor + 'button[aria-label="保存队员信息"]')}.disabled && !${element(row(created.agentId) + ' .member-editor-unsaved-mark')}`)
    const preset = await ask('members.get', { agentId: created.agentId })
    assert.equal(preset.avatarRef, 'rovai://member-avatar/builtin/luoke/v1')
    assert.equal(preset.displayName, displayName)
    assert.equal((await ask('members.get', { agentId: 'agent_1' })).displayName, '叮叮')

    const avatarRef = await saveImage(page, '#39777a')
    await page.command('members.avatar.set', { agentId: preset.agentId, expectedVersion: preset.version, avatarRef })
    return { agentId: preset.agentId, avatarRef, orphan: await saveImage(page, '#74628f') }
  })

  await installControlledMemberRuntime(dataDir, [agentId])
  await launch(async ({ ask, theme, send, wait, press, capture, key, members, select, choose }) => {
    const saved = await ask('members.get', { agentId })
    assert.equal(saved.displayName, displayName)
    assert.equal(saved.avatarRef, avatarRef)
    assert.equal(saved.runtimeConfiguration.adapterKind, 'codex-cli')
    assert.deepEqual(saved.runtimeReadiness.blockers, [])
    await press('.unified-sidebar button[aria-label="新对话"]')
    await press('.pending-thread-people')
    await wait(`[...document.querySelectorAll('.pending-thread-person .compact-option:enabled')]
      .find(button => button.querySelector('strong')?.textContent === ${JSON.stringify(displayName)})
      ?.querySelector('img[src^="blob:"]')?.naturalWidth > 0`)
    await capture('managed-new-conversation')
    await key('Escape')
    await members()
    await select(agentId)
    await theme('night')
    await send('Emulation.setDeviceMetricsOverride', { width: 1040, height: 700, deviceScaleFactor: 1, mobile: false })
    await wait(`${element(editor + '.member-avatar-trigger img[src^="blob:"]')}?.naturalWidth > 0
      && document.documentElement.scrollWidth <= innerWidth`)
    await capture('managed-night-compact')
    await press(editor + `button[aria-label="管理 ${displayName}"]`)
    await choose('暂时离队')
    await wait(`Boolean(${element('.presence-away ' + row(agentId))})`)
  })

  // Only move the new fixture's source, while the App is closed.
  const asset = ref => join(dataDir, 'member-avatars', ref.split('/').at(-1))
  for (const directory of [asset(avatarRef), asset(orphan)]) {
    assert.equal((await stat(directory)).mode & 0o777, 0o700)
    for (const file of ['source.png', 'manifest.json']) {
      assert.equal((await stat(join(directory, file))).mode & 0o777, 0o600)
    }
  }
  const source = join(asset(avatarRef), 'source.png')
  await rename(source, source + '.missing')
  try {
    await launch(async ({ ask, members, select, wait, capture }) => {
      const saved = await ask('members.get', { agentId })
      assert.equal(saved.presence, 'away')
      assert.equal(saved.avatarRef, avatarRef)
      await members()
      await select(agentId)
      await wait(`${element(editor + '.member-avatar-trigger .member-avatar-fallback')}?.textContent === '自'
        && !${element(editor + '.member-avatar--loading')}`)
      await capture('missing-avatar-fallback')
    })
  } finally {
    await rename(source + '.missing', source)
  }
  return ['builtin images', 'independent identity and preset saves', 'managed image IPC and restart',
    'new conversation picker', 'away and unused assets retained', 'missing source fallback']
})

async function saveImage({ evaluate }, color) {
  const ref = await evaluate(`(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 512
    const context = canvas.getContext('2d')
    context.fillStyle = ${JSON.stringify(color)}
    context.fillRect(0, 0, 512, 512)
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    const saved = await window.rovai.memberAvatars.save({
      kind: 'image', source: new Uint8Array(await blob.arrayBuffer()),
      sourceWidth: 512, sourceHeight: 512, crop: { centerX: 0.5, centerY: 0.5, size: 0.72 }
    })
    const icon = await window.rovai.memberAvatars.read(saved.avatarRef, 'icon')
    if (!icon?.bytes.length) throw Error('Managed avatar unreadable')
    return saved.avatarRef
  })()`)
  assert.match(ref, /^rovai:\/\/member-avatar\/managed\/[0-9a-f-]+$/)
  return ref
}

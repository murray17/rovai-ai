import assert from 'node:assert/strict'
import test from 'node:test'
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assertMacosIcon, verifyAdhocMacosApp } from './macos-app-verification.mjs'

function block(type, body) {
  const header = Buffer.alloc(8)
  header.write(type)
  header.writeUInt32BE(8 + body.length, 4)
  return Buffer.concat([header, body])
}

// Four single-colour ARGB planes, run-length encoded in runs of 128 pixels.
function smallIcon(type, size) {
  const planes = Buffer.alloc(size * size * 4 / 128 * 2, Buffer.from([0xfd, 0xff]))
  return block(type, Buffer.concat([Buffer.from('ARGB'), planes]))
}

const icon16 = smallIcon('ic04', 16)
const icon32 = smallIcon('ic05', 32)
const png = Buffer.from('89504e470d0a1a0a', 'hex')

function icns(...blocks) {
  return block('icns', Buffer.concat(blocks))
}

test('checks the small 1x icon payloads, even when the Retina icon uses PNG', (context) => {
  const app = mkdtempSync(join(tmpdir(), 'rovai-icon-'))
  context.after(() => rmSync(app, { recursive: true, force: true }))
  const resources = join(app, 'Contents', 'Resources')
  mkdirSync(resources, { recursive: true })
  function check(data) {
    writeFileSync(join(resources, 'Brand.icns'), data)
    assertMacosIcon(app, { run: () => 'Brand' })
  }

  check(icns(icon16, icon32, block('ic11', png)))
  assert.throws(() => assertMacosIcon(app, { run: () => '../Brand' }), /Invalid CFBundleIconFile/)
  assert.throws(() => check(block('fake', Buffer.concat([icon16, icon32]))), /Invalid ICNS header/)
  for (const type of ['icp4', 'icp5', 'icp6']) {
    assert.throws(() => check(icns(icon16, icon32, block(type, png))), /Unsupported small ICNS block/)
  }
  assert.throws(() => check(icns(icon32)), /Missing ICNS blocks ic04/)
  assert.throws(() => check(icns(icon16)), /Missing ICNS blocks ic05/)
  assert.throws(() => check(icns(block('ic04', png), icon32)), /Expected ARGB data.*ic04/)
  assert.throws(() => check(icns(icon16, block('ic05', png))), /Expected ARGB data.*ic05/)
  assert.throws(() => check(icns(icon16, block('ic05', Buffer.from('ARGB')))), /Expected ARGB data/)
  assert.throws(() => check(icns(icon16, icon32).subarray(0, -1)), /Invalid ICNS header/)
  assert.throws(() => check(icns(icon16, icon32.subarray(0, -1))), /Invalid ICNS block length/)
  assert.throws(() => check(icns(icon16, icon32, Buffer.alloc(8))), /Invalid ICNS block length/)
  assert.throws(() => check(icns(icon16, icon32, Buffer.alloc(3))), /Truncated ICNS block header/)
})

test('verifies an ad-hoc App, Host, and CLI without the standalone Core executable', (context) => {
  const root = mkdtempSync(join(tmpdir(), 'rovai-adhoc-verification-'))
  context.after(() => rmSync(root, { recursive: true, force: true }))
  const appPath = join(root, 'Rovai AI.app')
  const appBinary = join(appPath, 'Contents', 'MacOS', 'Rovai AI')
  const resources = join(appPath, 'Contents', 'Resources', 'bin')

  mkdirSync(join(appPath, 'Contents', 'MacOS'), { recursive: true })
  mkdirSync(resources, { recursive: true })
  writeFileSync(join(root, 'package.json'), JSON.stringify({
    build: {
      productName: 'Rovai AI',
      mac: {}
    }
  }))
  for (const binary of [appBinary, join(resources, 'rovai-host'), join(resources, 'rovai')]) {
    writeFileSync(binary, 'binary')
  }
  const iconPath = join(appPath, 'Contents', 'Resources', 'icon.icns')
  writeFileSync(iconPath, icns(icon16, icon32))
  const verify = () => verifyAdhocMacosApp(appPath, 'arm64', {
    root,
    run(command, args) {
      if (command === '/usr/bin/lipo') return 'arm64'
      if (command === '/usr/bin/plutil' && args[1] === 'CFBundleIdentifier') return 'ai.rovai.desktop'
      if (command === '/usr/bin/plutil' && args[1] === 'CFBundleIconFile') return 'icon.icns'
      if (command === '/usr/bin/codesign' && args[0] === '--verify') return ''
      if (command === '/usr/bin/codesign' && args.includes('--verbose=4')) {
        return 'Identifier=fixture\nSignature=adhoc\nTeamIdentifier=not set'
      }
      if (command === '/usr/bin/codesign' && args.includes('-r-')) {
        return '# designated => cdhash H"1234"'
      }
      throw new Error(`unexpected command: ${command} ${args.join(' ')}`)
    }
  })

  assert.deepEqual(verify(), {
    appPath,
    architecture: 'arm64',
    signature: 'ad-hoc'
  })
  writeFileSync(iconPath, icns(block('icp4', png), icon32))
  assert.throws(verify, /Unsupported small ICNS block icp4/)
})

test('rejects any packaged DingTalk DWS artifact', (context) => {
  const root = mkdtempSync(join(tmpdir(), 'rovai-dws-verification-'))
  context.after(() => rmSync(root, { recursive: true, force: true }))
  const appPath = join(root, 'Rovai AI.app')
  const appBinary = join(appPath, 'Contents', 'MacOS', 'Rovai AI')
  const resources = join(appPath, 'Contents', 'Resources', 'bin')

  mkdirSync(join(appPath, 'Contents', 'MacOS'), { recursive: true })
  mkdirSync(resources, { recursive: true })
  writeFileSync(join(root, 'package.json'), JSON.stringify({
    build: {
      productName: 'Rovai AI',
      mac: {}
    }
  }))
  for (const binary of [
    appBinary,
    join(resources, 'rovai-host'),
    join(resources, 'rovai')
  ]) {
    writeFileSync(binary, 'tampered-binary')
  }
  writeFileSync(join(resources, 'dws.gz'), 'forbidden-helper')

  assert.throws(() => verifyAdhocMacosApp(appPath, 'arm64', {
    root,
    run(command, args) {
      if (command === '/usr/bin/lipo') return 'arm64'
      if (command === '/usr/bin/plutil') return 'ai.rovai.desktop'
      if (command === '/usr/bin/codesign' && args[0] === '--verify') return ''
      if (command === '/usr/bin/codesign' && args.includes('--verbose=4')) {
        return 'Identifier=fixture\nSignature=adhoc\nTeamIdentifier=not set'
      }
      if (command === '/usr/bin/codesign' && args.includes('-r-')) {
        return '# designated => cdhash H"1234"'
      }
      throw new Error(`unexpected command: ${command} ${args.join(' ')}`)
    }
  }), /DingTalk DWS must not be packaged/)
})

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const packageMetadata = JSON.parse(readFileSync(
  new URL('../../../../package.json', import.meta.url),
  'utf8'
))

describe('desktop package metadata', () => {
  it('ships dedicated small Windows shell icons alongside the large app icon', () => {
    const { win, mac } = packageMetadata.build
    expect(win.icon).not.toBe(mac.icon)
    const ico = readFileSync(new URL(`../../../../${win.icon}`, import.meta.url))
    expect(ico.readUInt32LE(0)).toBe(0x00010000)
    const sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, index) =>
      ico[6 + index * 16] || 256
    )
    expect(sizes).toEqual(expect.arrayContaining([16, 24, 32, 48, 256]))
  })

  it('keeps the visible brand separate from Electron helper bundle identity', () => {
    expect(packageMetadata.productName).toBe('Rovai AI')
    expect(packageMetadata.version).toBe('0.5.26')
    expect(packageMetadata.build.productName).toBe('Rovai AI')
    expect(packageMetadata.build.mac.executableName).toBeUndefined()
    expect(packageMetadata.build.win.executableName).toBe('Rovai-ai')
    expect(packageMetadata.build.mac.artifactName).toBe('Rovai-AI-${version}-${arch}.${ext}')
    expect(packageMetadata.build.win.artifactName).toBe('Rovai-AI-${version}-${arch}.${ext}')
    expect(packageMetadata.build.mac.extendInfo.CFBundleDisplayName).toBe('Rovai AI')
    expect(packageMetadata.build.mac.extendInfo.CFBundleName).toBeUndefined()
  })

  it('packages GitHub update metadata and a macOS zip beside the install DMG', () => {
    expect(packageMetadata.build.publish).toEqual([{
      provider: 'github',
      owner: 'murray17',
      repo: 'rovai-ai',
      releaseType: 'release'
    }])
    expect(packageMetadata.build.mac.target).toEqual(['dir', 'dmg', 'zip'])
    expect(packageMetadata.scripts['dist:mac:release:arm64']).toContain('--mac dmg zip')
    expect(packageMetadata.scripts['dist:mac:release:x64']).toContain('--mac dmg zip')
  })

  it('keeps local ad-hoc installation separate from Developer ID releases', () => {
    const localDailyCommand = packageMetadata.scripts['package:mac:daily']
    expect(localDailyCommand).toContain('CSC_IDENTITY_AUTO_DISCOVERY=false')
    expect(localDailyCommand).toContain('identity=-')
    expect(localDailyCommand).not.toContain('Rovai Release Signing')
    expect(localDailyCommand).not.toContain('forceCodeSigning')
    expect(localDailyCommand).toContain('scripts/verify-macos-app.mjs arm64')

    const developerIdReleaseCommands = [
      packageMetadata.scripts['dist:mac:release:arm64'],
      packageMetadata.scripts['dist:mac:release:x64']
    ]
    for (const command of developerIdReleaseCommands) {
      expect(command).toContain('-c.forceCodeSigning=true')
      expect(command).toContain('-c.mac.notarize=true')
      expect(command).not.toContain('Rovai Release Signing')
      expect(command).not.toContain('identity=-')
    }
    expect(packageMetadata.scripts['install:mac:daily']).toContain(
      'scripts/install-macos-daily.mjs'
    )
    expect(packageMetadata.scripts['package:mac:unsigned']).toContain('identity=-')
    expect(packageMetadata.scripts['package:mac']).toContain('identity=-')
  })

  it('does not build or package a native open-panel prewarmer', () => {
    expect(packageMetadata.scripts).not.toHaveProperty('native:build:macos')
    expect(packageMetadata.scripts.dev).not.toContain('native:build:macos')
    expect(packageMetadata.scripts['build:desktop']).not.toContain('native:build:macos')
    expect(packageMetadata.build.mac.extraResources.map(({ to }: { to: string }) => to)).toEqual([
      'bin/rovai-host',
      'bin/rovai',
      'web-ui',
      'skills'
    ])
  })

  it('packages only Rovai-owned target-specific sidecars', () => {
    expect(packageMetadata.build.mac.extraResources).toEqual([
      { from: 'resources/bin/macos-${arch}/rovai-host', to: 'bin/rovai-host' },
      {
        from: 'resources/bin/macos-${arch}/rovai',
        to: 'bin/rovai'
      },
      { from: 'out/web', to: 'web-ui' },
      { from: 'skills', to: 'skills' }
    ])
    expect(packageMetadata.build.win.extraResources).toEqual([
      { from: 'resources/bin/windows-x64/rovai-host.exe', to: 'bin/rovai-host.exe' },
      {
        from: 'resources/bin/windows-x64/rovai.exe',
        to: 'bin/rovai.exe'
      },
      { from: 'out/web', to: 'web-ui' },
      { from: 'build/windows-quit-for-update-v1', to: 'windows-quit-for-update-v1' },
      { from: 'skills', to: 'skills' }
    ])
    expect(packageMetadata.build).not.toHaveProperty('extraResources')
    expect(packageMetadata.build.mac.binaries).toEqual([
      'Contents/Resources/bin/rovai-host',
      'Contents/Resources/bin/rovai'
    ])
    expect(JSON.stringify(packageMetadata.build)).not.toMatch(/dws/iu)
    expect(Object.keys(packageMetadata.scripts).some((name) => name.startsWith('dws:'))).toBe(false)
    expect(packageMetadata.scripts.dev).not.toContain('dws')
    expect(packageMetadata.scripts.build).not.toContain('dws')
    expect(Object.keys(packageMetadata.scripts).some((name) => name.startsWith('legal:'))).toBe(false)
    expect(packageMetadata.scripts.test).not.toContain('legal:')
    expect(packageMetadata.scripts['package:mac:unsigned']).not.toContain('legal:')
    expect(packageMetadata.scripts['package:mac']).not.toContain('legal:')
    expect(packageMetadata.scripts['dist:mac']).not.toContain('legal:')
    expect(packageMetadata.scripts['dist:mac:release:arm64']).toContain(
      'pnpm build:macos:arm64'
    )
    expect(packageMetadata.scripts['build:macos:arm64']).not.toContain('dws')
    expect(packageMetadata.scripts['dist:mac:release:arm64']).not.toContain('legal:')
    expect(packageMetadata.scripts['dist:mac:release:x64']).toContain(
      'pnpm build:macos:x64'
    )
    expect(packageMetadata.scripts['build:macos:x64']).not.toContain('dws')
    expect(packageMetadata.scripts['dist:mac:release:x64']).not.toContain('legal:')
    expect(packageMetadata.scripts['package:windows:x64']).toContain('pnpm build:windows:x64')
    expect(packageMetadata.scripts['build:windows:x64']).not.toContain('dws')
    expect(packageMetadata.scripts['dist:windows:x64']).toContain('scripts/package-windows.mjs nsis')
    expect(packageMetadata.scripts['dist:windows:release:x64']).toContain('--require-signed')
    expect(packageMetadata.scripts['package:windows:x64']).not.toContain('legal:')
    expect(packageMetadata.scripts['dist:windows:x64']).not.toContain('legal:')
    expect(packageMetadata.scripts['dist:windows:release:x64']).not.toContain('legal:')
  })
})

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import {
  MACOS_SIGNING_POLICY,
  assertAdhocMacosSignature
} from './macos-signing-policy.mjs'

const EXPECTED_ARCHITECTURES = Object.freeze({
  arm64: 'arm64',
  x64: 'x86_64'
})

function defaultRun(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8' })
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim()
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(`${basename(command)} failed (${result.status}): ${output}`)
  }
  return output
}

export function assertMacosIcon(appPath, { run = defaultRun, root = process.cwd() } = {}) {
  const icon = run('/usr/bin/plutil', [
    '-extract', 'CFBundleIconFile', 'raw', '-o', '-', join(appPath, 'Contents', 'Info.plist')
  ], root)
  if (!icon || basename(icon) !== icon || icon === '.' || icon === '..') {
    throw new Error(`Invalid CFBundleIconFile in ${appPath}: ${icon}`)
  }
  const path = join(appPath, 'Contents', 'Resources', icon.endsWith('.icns') ? icon : `${icon}.icns`)
  const data = readFileSync(path)
  if (data.length < 8 || data.toString('latin1', 0, 4) !== 'icns' || data.readUInt32BE(4) !== data.length) {
    throw new Error(`Invalid ICNS header or file length: ${path}`)
  }

  // PNGs in the legacy slots render as noise at 1x. The 2x slots may still look correct.
  const missing = new Set(['ic04', 'ic05'])
  for (let offset = 8; offset < data.length;) {
    if (offset + 8 > data.length) throw new Error(`Truncated ICNS block header at ${offset}: ${path}`)
    const type = data.toString('latin1', offset, offset + 4)
    const length = data.readUInt32BE(offset + 4)
    if (length < 8 || offset + length > data.length) {
      throw new Error(`Invalid ICNS block length for ${type} at ${offset}: ${path}`)
    }
    if (type === 'icp4' || type === 'icp5' || type === 'icp6') {
      throw new Error(`Unsupported small ICNS block ${type}: ${path}`)
    }
    if (type === 'ic04' || type === 'ic05') {
      if (length <= 12 || data.toString('latin1', offset + 8, offset + 12) !== 'ARGB') {
        throw new Error(`Expected ARGB data in ICNS block ${type}: ${path}`)
      }
      missing.delete(type)
    }
    offset += length
  }
  if (missing.size) throw new Error(`Missing ICNS blocks ${[...missing].join(', ')}: ${path}`)
}

export function verifyAdhocMacosApp(appPath, arch, options = {}) {
  const expectedArchitecture = EXPECTED_ARCHITECTURES[arch]
  if (!expectedArchitecture) throw new Error(`unsupported macOS architecture: ${arch}`)

  const root = resolve(options.root ?? process.cwd())
  const resolvedAppPath = resolve(appPath)
  const run = options.run ?? defaultRun
  const packageMetadata = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const productName = packageMetadata.build.productName
  const executableName = packageMetadata.build.mac.executableName ?? productName
  const targets = [
    {
      label: 'App',
      path: resolvedAppPath,
      binaryPath: join(resolvedAppPath, 'Contents', 'MacOS', executableName),
      deep: true
    },
    {
      label: 'rovai-host',
      path: join(resolvedAppPath, 'Contents', 'Resources', 'bin', 'rovai-host'),
      binaryPath: join(resolvedAppPath, 'Contents', 'Resources', 'bin', 'rovai-host')
    },
    {
      label: 'rovai',
      path: join(resolvedAppPath, 'Contents', 'Resources', 'bin', 'rovai'),
      binaryPath: join(resolvedAppPath, 'Contents', 'Resources', 'bin', 'rovai')
    }
  ]

  for (const target of targets) {
    if (!existsSync(target.binaryPath)) {
      throw new Error(`${target.label} binary is missing: ${target.binaryPath}`)
    }
    const verifyArgs = ['--verify']
    if (target.deep) verifyArgs.push('--deep')
    verifyArgs.push('--strict', '--verbose=2', target.path)
    run('/usr/bin/codesign', verifyArgs, root)

    const architectures = run('/usr/bin/lipo', ['-archs', target.binaryPath], root)
      .split(/\s+/)
      .filter(Boolean)
    if (architectures.length !== 1 || architectures[0] !== expectedArchitecture) {
      throw new Error(
        `${target.label} architecture is ${architectures.join(' ')}, expected only ${expectedArchitecture}`
      )
    }

    const details = run('/usr/bin/codesign', ['-d', '--verbose=4', target.path], root)
    const requirementOutput = run('/usr/bin/codesign', ['-d', '-r-', target.path], root)
    const designatedRequirement = requirementOutput
      .split('\n')
      .map((line) => line.trim().replace(/^#\s*/, ''))
      .find((line) => line.startsWith('designated =>'))
    if (!designatedRequirement) {
      throw new Error(`${target.label} has no designated requirement`)
    }
    assertAdhocMacosSignature(target.label, {
      details,
      designatedRequirement
    })
  }

  for (const name of ['dws', 'dws.gz', 'dws.exe']) {
    const forbiddenPath = join(resolvedAppPath, 'Contents', 'Resources', 'bin', name)
    if (existsSync(forbiddenPath)) {
      throw new Error(`DingTalk DWS must not be packaged: ${forbiddenPath}`)
    }
  }

  const bundleId = run('/usr/bin/plutil', [
    '-extract',
    'CFBundleIdentifier',
    'raw',
    '-o',
    '-',
    join(resolvedAppPath, 'Contents', 'Info.plist')
  ], root)
  if (bundleId !== MACOS_SIGNING_POLICY.appId) {
    throw new Error(`Bundle ID is ${bundleId}, expected ${MACOS_SIGNING_POLICY.appId}`)
  }
  assertMacosIcon(resolvedAppPath, { root, run })

  return {
    appPath: resolvedAppPath,
    architecture: arch,
    signature: 'ad-hoc'
  }
}

import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parse } from 'yaml'
import { verifyMacZipBlockmap } from './lib/macos-zip-blockmap.mjs'

const [mac, windows, output] = process.argv.slice(2)
const version = '0.5.18'
const source = process.env.ROVAI_RELEASE_SOURCE
assert.match(source, /^[a-f0-9]{40}$/)
const prefix = 'Rovai-AI-' + version + '-'
const archs = ['arm64', 'x64']
const macArchives = archs.flatMap(arch => ['dmg', 'zip', 'zip.blockmap'].map(ext => prefix + arch + '.' + ext))
const windowsInstaller = prefix + 'x64.exe'
const windowsIndex = windowsInstaller + '.blockmap'
const bundledNotes = (await readFile('build/release-notes.md', 'utf8')).trim()
const json = async path => JSON.parse(await readFile(path, 'utf8'))
const sha256 = data => createHash('sha256').update(data).digest('hex')

async function fingerprint(path) {
  const sha = createHash('sha256')
  const sha512 = createHash('sha512')
  for await (const chunk of createReadStream(path)) {
    sha.update(chunk)
    sha512.update(chunk)
  }
  const file = await stat(path)
  assert.ok(file.isFile() && file.size > 0, path)
  return { size: file.size, sha256: sha.digest('hex'), sha512: sha512.digest('base64') }
}

const artifacts = [
  [mac, [...macArchives, 'latest-mac.yml']],
  [windows, [windowsInstaller, windowsIndex, 'latest.yml']]
]
const files = Object.fromEntries(await Promise.all(artifacts.flatMap(([directory, names]) => names.map(async name => (
  [name, await fingerprint(join(directory, name))]
)))))

for (const [directory, name, installers] of [
  [mac, 'latest-mac.yml', archs.map(arch => prefix + arch + '.zip')],
  [windows, 'latest.yml', [windowsInstaller]]
]) {
  const info = parse(await readFile(join(directory, name), 'utf8'))
  assert.equal(info.version, version, name)
  assert.equal(info.releaseNotes.trim(), bundledNotes, name)
  assert.deepEqual(info.files.map(item => item.url).sort(), installers.sort())
  for (const item of info.files) {
    assert.equal(item.sha512, files[item.url].sha512, item.url)
    assert.equal(item.size, files[item.url].size, item.url)
  }
  assert.equal(info.sha512, files[info.path].sha512, name)
}

await Promise.all(archs.map(async arch => {
  const report = await readFile(join(mac, 'signing-report-' + arch + '.txt'), 'utf8')
  assert.match(report, /^Result: passed$/m)
  assert.ok(report.includes('Architecture: ' + arch + '\n'))
  const zip = prefix + arch + '.zip'
  const index = zip + '.blockmap'
  const map = await verifyMacZipBlockmap(join(mac, zip))
  assert.equal(map.zipSha512, files[zip].sha512)
  assert.equal(map.blockmapSize, files[index].size)
  assert.equal(map.blockmapSha256, files[index].sha256)
  assert.ok(report.includes(index + ': ' + map.blockmapSize + ' bytes, SHA-256 ' + map.blockmapSha256))
}))

const report = await readFile(join(windows, 'windows-verification-report.txt'), 'utf8')
const win = await json(join(windows, 'windows-release-manifest.json'))
assert.match(report, /^Result: passed\r?$/m)
assert.deepEqual(win.source, { commit: source, dirty: false })
assert.equal(win.package.version, version)
assert.equal(win.package.productName, 'Rovai AI')
assert.equal(win.target.arch, 'x64')
assert.equal(win.packagedCoreSmoke.healthCheck, true)
assert.equal(win.locks.packageJsonSha256, sha256(await readFile('package.json')))
assert.equal(win.locks.pnpmLockSha256, sha256(await readFile('pnpm-lock.yaml')))
for (const [name, record] of [
  [windowsInstaller, win.files.installer],
  [windowsIndex, win.files.updater.blockmap],
  ['latest.yml', win.files.updater.updateInfo]
]) {
  assert.equal(record.sha256, files[name].sha256, name)
  assert.equal(record.bytes, files[name].size, name)
}

await mkdir(output, { recursive: true })
for (const [directory, name] of [[mac, 'latest-mac.yml'], [windows, 'latest.yml'], [windows, windowsIndex]]) {
  await copyFile(join(directory, name), join(output, name))
}
await writeFile(join(output, 'desktop-evidence.json'), JSON.stringify({ version, source, files }, null, 2) + '\n')
console.log('Verified release notes, both macOS ZIPs and blockmaps, and the Windows installer provenance.')

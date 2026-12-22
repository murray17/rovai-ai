import { createHash, randomUUID } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { closeSync, createReadStream, existsSync, openSync, realpathSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { seedCompletedOnboardingForAcceptance } from './lib/dev-desktop.mjs'

if (process.platform !== 'win32' || process.arch !== 'x64') {
  throw new Error('Windows installer acceptance requires a native Windows x64 host')
}

const root = resolve(import.meta.dirname, '..')
const packageMetadata = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const executableName = packageMetadata.build.win.executableName ?? packageMetadata.build.productName
const installer = join(
  root,
  'dist',
  packageMetadata.build.win.artifactName
    .replaceAll('${productName}', packageMetadata.build.productName)
    .replaceAll('${name}', packageMetadata.name)
    .replaceAll('${version}', packageMetadata.version)
    .replaceAll('${arch}', 'x64')
    .replaceAll('${ext}', 'exe')
)
if (!existsSync(installer)) throw new Error(`Windows installer is missing: ${installer}`)
const baselineInstaller = process.env.ROVAI_WINDOWS_UPGRADE_BASE_INSTALLER
  ? resolve(process.env.ROVAI_WINDOWS_UPGRADE_BASE_INSTALLER)
  : installer
if (!existsSync(baselineInstaller)) {
  throw new Error(`Windows upgrade baseline installer is missing: ${baselineInstaller}`)
}
const crossVersionUpgrade = baselineInstaller.toLocaleLowerCase() !== installer.toLocaleLowerCase()
const verifiedManifest = JSON.parse(await readFile(join(root, 'dist', 'windows-release-manifest.json'), 'utf8'))
if (verifiedManifest.source.commit !== process.env.ROVAI_RELEASE_SOURCE || verifiedManifest.source.dirty
    || verifiedManifest.package.version !== packageMetadata.version || verifiedManifest.target.arch !== 'x64'
    || verifiedManifest.files.installer.sha256 !== await sha256(installer)) {
  throw new Error('The candidate installer does not match the verified official release build')
}


const preexisting = installedRovaiEntries()
if (preexisting.length > 0) {
  throw new Error(`refusing to replace an existing Rovai installation: ${JSON.stringify(preexisting)}`)
}

const programRoot = join(process.env.LOCALAPPDATA ?? '', 'Programs')
const installCandidates = [
  join(programRoot, packageMetadata.build.productName),
  join(programRoot, packageMetadata.name),
  join(programRoot, 'Rovai AI')
]
if (installCandidates.some((candidate) => existsSync(candidate))) {
  throw new Error('refusing to replace a pre-existing Rovai program directory')
}

// GitHub's Windows TEMP may use an 8.3 alias, which is not the canonical instance path.
const fixtureRoot = realpathSync.native(await mkdtemp(join(process.env.RUNNER_TEMP ?? tmpdir(), 'rovai-windows-install-accept-')))
const outputRoot = join(root, 'dist', 'windows-installation-acceptance')
const reportPath = join(outputRoot, 'installation-report.json')
await mkdir(outputRoot, { recursive: true })
const report = {
  schemaVersion: 2,
  installer,
  baselineInstaller,
  crossVersionUpgrade,
  fixtureRoot,
  outputRoot,
  cleanInstall: false,
  upgrade: false,
  runningAppUpgrade: null,
  newProtocolUpgrade: null,
  defaultUninstallRetainedData: false,
  installedFiles: {},
  result: 'running'
}
let installDirectory = null
let runningUpgradeApp = null

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    ...options
  })
  if (result.error) throw result.error
  if (result.status !== 0) {
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim()
    throw new Error(`${basename(command)} failed (${result.status}): ${output}`)
  }
  return `${result.stdout ?? ''}${result.stderr ?? ''}`.trim()
}

function installedRovaiEntries() {
  const script = [
    "$entries = Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -ErrorAction SilentlyContinue",
    "$entries = @($entries | Where-Object { $_.DisplayName -like '*Rovai*' } | Select-Object DisplayName, DisplayVersion, InstallLocation, UninstallString)",
    '$entries | ConvertTo-Json -Compress'
  ].join('; ')
  const output = run('powershell.exe', [
    '-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script
  ], { env: windowsPowerShellEnvironment() })
  if (!output) return []
  const parsed = JSON.parse(output)
  return Array.isArray(parsed) ? parsed : [parsed]
}

function windowsPowerShellEnvironment(overrides = {}) {
  const environment = { ...process.env, ...overrides }
  for (const key of Object.keys(environment)) {
    if (key.toLowerCase() === 'psmodulepath') delete environment[key]
  }
  return environment
}

async function sha256(path) {
  const hash = createHash('sha256')
  await new Promise((resolveHash, rejectHash) => {
    createReadStream(path)
      .on('data', (chunk) => hash.update(chunk))
      .once('error', rejectHash)
      .once('end', resolveHash)
  })
  return hash.digest('hex')
}

async function locateInstallation() {
  const registryDirectory = installedRovaiEntries()
    .map((entry) => entry.InstallLocation)
    .find((value) => typeof value === 'string' && value.length > 0)
  const candidates = registryDirectory ? [registryDirectory, ...installCandidates] : installCandidates
  return candidates.find((candidate) => (
    existsSync(join(candidate, `${executableName}.exe`))
  )) ?? null
}

async function installedFileEvidence(directory, { compareWithCurrentPayload = true } = {}) {
  // Old baseline installers predate Host; the current payload always ships Host.
  const hostName = compareWithCurrentPayload
    || existsSync(join(directory, 'resources', 'bin', 'rovai-host.exe'))
    ? 'rovai-host.exe'
    : 'rovai-core.exe'
  const files = {
    app: join(directory, `${executableName}.exe`),
    core: join(directory, 'resources', 'bin', hostName),
    cli: join(directory, 'resources', 'bin', 'rovai.exe')
  }
  const evidence = {}
  for (const [name, path] of Object.entries(files)) {
    if (!existsSync(path)) throw new Error(`installed ${name} is missing: ${path}`)
    const installedHash = await sha256(path)
    const unpackedHash = compareWithCurrentPayload ? verifiedManifest.files[name === 'core' ? 'host' : name].sha256 : null
    if (compareWithCurrentPayload && !/^[a-f0-9]{64}$/.test(unpackedHash)) {
      throw new Error(`verified payload has no digest for ${name}`)
    }
    if (unpackedHash && installedHash !== unpackedHash) {
      throw new Error(`installed ${name} differs from verified unpacked payload`)
    }
    evidence[name] = { path, bytes: (await stat(path)).size, sha256: installedHash }
  }
  const version = run(files.cli, ['--version'])
  const expectedVersion = compareWithCurrentPayload
    ? `rovai ${packageMetadata.version} contract-v${verifiedManifest.packagedCoreSmoke.builtinToolContractVersion} ipc-v${verifiedManifest.packagedCoreSmoke.builtinToolIpcProtocolVersion}`
    : 'rovai 0.5.25 contract-v50 ipc-v3'
  if (version !== expectedVersion) throw new Error(`Unexpected installed CLI: ${version}`)
  return evidence
}

async function waitForUninstall(directory, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (!existsSync(join(directory, `${executableName}.exe`))
        && installedRovaiEntries().length === 0) return
    await new Promise((resolveWait) => setTimeout(resolveWait, 200))
  }
  throw new Error('per-user uninstall did not finish within the acceptance timeout')
}

function launchRunningUpgradeApp(executable, dataRoot, logPath) {
  const binDirectory = join(dirname(executable), 'resources', 'bin')
  const host = join(binDirectory, 'rovai-host.exe')
  const preparer = existsSync(host) ? host : join(binDirectory, 'rovai-core.exe')
  run(preparer, ['--prepare-windows-data-root', dataRoot])
  const logHandle = openSync(logPath, 'w')
  try {
    const child = spawn(executable, ['--remote-debugging-port=0', `--user-data-dir=${dataRoot}`], {
      cwd: dirname(executable),
      env: {
        ...process.env,
        ROVAI_ALLOW_ISOLATED_INSTANCE: '1',
        ROVAI_WINDOWS_INSTALLER_ACCEPTANCE_DATA_ROOT: dataRoot,
        ROVAI_DISABLE_AUTO_UPDATE_CHECKS: '1'
      },
      stdio: ['ignore', logHandle, logHandle]
    })
    return { child, logPath }
  } finally {
    closeSync(logHandle)
  }
}

async function waitForMainWindow(processId, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs
  const script = [
    '$process = Get-Process -Id ([int]$env:ROVAI_ACCEPT_PID) -ErrorAction SilentlyContinue',
    'if ($null -ne $process -and $process.MainWindowHandle -ne 0) { exit 0 }',
    'exit 1'
  ].join('; ')
  while (Date.now() < deadline) {
    if (!processExists(processId)) throw new Error('installed App exited before creating its main window')
    const result = spawnSync('powershell.exe', [
      '-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script
    ], {
      cwd: root,
      env: windowsPowerShellEnvironment({ ROVAI_ACCEPT_PID: String(processId) }),
      windowsHide: true,
      stdio: 'ignore'
    })
    if (!result.error && result.status === 0) return
    await delay(250)
  }
  throw new Error('installed App did not create a main window before the upgrade timeout')
}

async function waitForExpectedProcessTree(parentPid, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs
  let descendants = []
  while (Date.now() < deadline) {
    descendants = descendantProcessIds(parentPid)
    if (descendants.length >= 3) return descendants
    if (!processExists(parentPid)) throw new Error('installed App exited before its process tree was ready')
    await delay(250)
  }
  throw new Error(`installed App did not own the expected process tree: ${descendants.join(', ')}`)
}

function descendantProcessIds(parentPid) {
  const discovered = []
  const queue = [parentPid]
  while (queue.length > 0) {
    const parent = queue.shift()
    const result = spawnSync('powershell.exe', [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Get-CimInstance Win32_Process -Filter 'ParentProcessId = ${parent}' | Select-Object -ExpandProperty ProcessId`
    ], {
      cwd: root,
      encoding: 'utf8',
      env: windowsPowerShellEnvironment(),
      windowsHide: true
    })
    if (result.error) throw result.error
    if (result.status !== 0) {
      throw new Error(`could not inspect App process tree: ${combinedOutput(result)}`)
    }
    const children = String(result.stdout ?? '')
      .split(/\s+/u)
      .filter(Boolean)
      .map(Number)
      .filter(Number.isFinite)
    for (const child of children) {
      if (discovered.includes(child)) continue
      discovered.push(child)
      queue.push(child)
    }
  }
  return discovered
}

async function waitForProcessesExited(processIds, timeoutMs = 8_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (processIds.every((processId) => !processExists(processId))) return
    await delay(50)
  }
  const remaining = processIds.filter(processExists)
  throw new Error(`running-App upgrade left processes alive: ${remaining.join(', ')}`)
}

function processExists(processId) {
  try {
    process.kill(processId, 0)
    return true
  } catch (error) {
    if (error?.code === 'ESRCH') return false
    throw error
  }
}

function parseShutdownResult(log) {
  const prefix = '[rovai-core] controlled shutdown result '
  const line = log.split(/\r?\n/u).findLast((candidate) => candidate.includes(prefix))
  if (!line) return null
  try {
    return JSON.parse(line.slice(line.indexOf(prefix) + prefix.length))
  } catch {
    return null
  }
}

function stopProcessTree(processId) {
  if (!processId || !processExists(processId)) return
  spawnSync('taskkill.exe', ['/PID', String(processId), '/T', '/F'], {
    windowsHide: true,
    stdio: 'ignore'
  })
}

function combinedOutput(result) {
  return `${result.stdout ?? ''}${result.stderr ?? ''}`.trim()
}

function delay(milliseconds) {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds))
}

function installedCliVersion(directory) {
  const output = run(join(directory, 'resources', 'bin', 'rovai.exe'), ['--version'])
  const version = output.match(/^rovai (\d+\.\d+\.\d+) /u)?.[1]
  if (!version) throw new Error(`Could not read the installed CLI version: ${output}`)
  return version
}

async function observeReadyCore(websocket, expression) {
  const socket = new WebSocket(websocket)
  try {
    return await new Promise((resolveObserved, rejectObserved) => {
      const timeout = setTimeout(() => rejectObserved(new Error('Timed out checking the installed Core')), expression ? 25_000 : 3_000)
      const finish = (callback, value) => { clearTimeout(timeout); callback(value) }
      socket.addEventListener('open', () => socket.send(JSON.stringify({
        id: 1, method: 'Runtime.evaluate', params: {
          expression: expression ?? `(async () => {
            if (!window.rovai?.supervisor) return { url: location.href };
            const snapshot = await window.rovai.supervisor.getSnapshot();
            if (snapshot.fullCoreState !== 'ready') return { snapshot, text: document.body.innerText.slice(0, 500) };
            try {
              const health = await window.rovai.request('health.check', {});
              return { snapshot, version: health.core.version };
            } catch (error) {
              return { snapshot, error: String(error) };
            }
          })()`,
          returnByValue: true, awaitPromise: true
        }
      })), { once: true })
      socket.addEventListener('error', () => finish(rejectObserved, new Error('Cannot attach to the local test window')), { once: true })
      socket.addEventListener('message', event => {
        const result = JSON.parse(String(event.data))
        if (result.id === 1) finish(resolveObserved, result.result?.result?.value ?? result.result?.exceptionDetails)
      })
    })
  } finally {
    socket.close()
  }
}

async function waitForReadyCore(child, logPath, appVersion) {
  const deadline = Date.now() + 65_000
  let observation = null
  while (Date.now() < deadline) {
    if (!processExists(child.pid)) throw new Error('App exited before Core became ready')
    const log = await readFile(logPath, 'utf8')
    const port = log.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/u)?.[1]
    if (port) {
      const pages = await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(3_000) })
        .then(response => response.json()).catch(() => [])
      for (const page of pages) {
        if (page.type !== 'page' || !page.webSocketDebuggerUrl?.startsWith('ws://127.0.0.1:')) continue
        const observed = await observeReadyCore(page.webSocketDebuggerUrl).catch(error => ({ error: String(error) }))
        if (observed?.version === appVersion) return page.webSocketDebuggerUrl
        if (observed) observation = observed
      }
    }
    await delay(250)
  }
  throw new Error(`Installed core ${appVersion} did not report ready. ${JSON.stringify(observation)}
${(await readFile(logPath, 'utf8')).slice(-1800)}`)
}

let pasteFixture
async function verifyPasteUpgrade(websocket, installedVersion, dataRoot) {
  const invoke = async (expression) => {
    const value = await observeReadyCore(websocket, expression)
    if (!value || value.exception || value.text === 'Uncaught (in promise)') {
      throw new Error('Pasted-text fixture failed: ' + JSON.stringify(value))
    }
    return value
  }
  const text = 'Testing long paste on Windows. '.repeat(500)
  const prepare = async (threadId) => {
    const entry = await invoke(`window.rovai.composerAttachments.preparePastedText(
      ${JSON.stringify(threadId)}, new File([${JSON.stringify(text)}], 'upgrade.txt', { type: 'text/plain' })
    )`)
    if (!entry.id || !entry.sourcePath || entry.generatedBy !== 'long_text_paste') {
      throw new Error('Invalid pasted text attachment: ' + JSON.stringify(entry))
    }
    const path = realpathSync.native(entry.sourcePath)
    const base = realpathSync.native(dataRoot)
    if (!path.toLowerCase().startsWith(base.toLowerCase() + '\\')
        || basename(dirname(path)) !== threadId || basename(dirname(dirname(path))) !== 'attachments'
        || await readFile(path, 'utf8') !== text) throw new Error('Unexpected generated paste path or contents')
    return { threadId, id: entry.id, path }
  }
  const discard = async ({ threadId, id, path }) => {
    if (await readFile(path, 'utf8') !== text) throw new Error('Paste contents did not survive the upgrade')
    const outcome = await invoke(`window.rovai.composerAttachments.removePastedText(${JSON.stringify(threadId)}, ${JSON.stringify(id)})`)
    if (outcome !== 'deleted' || existsSync(path)) throw new Error('Failed to remove the unsent paste: ' + JSON.stringify(outcome))
  }
  if (installedVersion === '0.5.25') {
    const workspace = join(fixtureRoot, 'paste-workspace')
    await mkdir(workspace)
    const result = await invoke(`(async () => {
      const request = (method, params) => window.rovai.request(method, params ?? {});
      const roster = await request('threads.creationPreflight');
      const project = await request('workspaces.inspect', {path: ${JSON.stringify(workspace)}});
      return request('threads.create', {
        commandId: ${JSON.stringify(randomUUID())}, name: 'Windows paste acceptance',
        workspace: {projectPath: project.projectPath}, memberAgentIds: roster.presentMembers.map(it => it.agentId),
        defaultLeadAgentId: roster.initialLeadAgentId, collaborationMode: 'peer'
      });
    })()`)
    if (result.status !== 'applied' || !result.payload?.threadId) throw new Error('Paste thread setup failed: ' + JSON.stringify(result))
    pasteFixture = await prepare(result.payload.threadId)
    console.log('Prepared an unsent v0.5.25 long paste in the isolated profile')
  } else {
    if (installedVersion !== '0.5.26' || !pasteFixture) throw new Error('Missing baseline paste')
    await discard(pasteFixture)
    const fresh = await prepare(pasteFixture.threadId)
    if (dirname(fresh.path) !== dirname(pasteFixture.path)) throw new Error('Windows attachment folder unexpectedly changed')
    await discard(fresh)
    report.pastedTextDraftUpgrade = true
    console.log('Verified v0.5.25 paste retention and removal and new v0.5.26 paste creation and removal')
  }
}

async function exerciseRunningAppUpgrade(label, dataRoot, closeBehavior) {
  const userData = join(dataRoot, 'Electron', 'User Data')
  await writeFile(join(userData, 'window-close.json'), JSON.stringify({ schemaVersion: 1, behavior: closeBehavior }))

  const logPath = join(outputRoot, label + '.log')
  runningUpgradeApp = launchRunningUpgradeApp(join(installDirectory, executableName + '.exe'), dataRoot, logPath)
  await waitForMainWindow(runningUpgradeApp.child.pid)
  const childPids = await waitForExpectedProcessTree(runningUpgradeApp.child.pid)
  const liveProcessIds = [runningUpgradeApp.child.pid, ...childPids]
  const installedVersion = installedCliVersion(installDirectory)
  const websocket = await waitForReadyCore(runningUpgradeApp.child, logPath, installedVersion)
  await verifyPasteUpgrade(websocket, installedVersion, dataRoot)
  console.log(`Verified v${installedVersion} ready with close behavior ${closeBehavior}`)
  const upgradeStartedAt = Date.now()
  run(installer, ['/S'], {
    env: {
      ...process.env,
      ROVAI_ALLOW_ISOLATED_INSTANCE: '1',
      ROVAI_WINDOWS_INSTALLER_ACCEPTANCE_DATA_ROOT: dataRoot
    }
  })
  const elapsedMs = Date.now() - upgradeStartedAt
  console.log(`Installer exited after ${elapsedMs} ms for v${installedVersion}`)
  await waitForProcessesExited(liveProcessIds)
  const shutdownResult = parseShutdownResult(await readFile(logPath, 'utf8'))
  if (shutdownResult?.forcedSignal !== null || shutdownResult?.report?.status !== 'completed') {
    throw new Error(`Running-App upgrade did not observe a natural Planned Shutdown: ${JSON.stringify(shutdownResult)}`)
  }
  runningUpgradeApp = null
  return {
    baselineVersion: installedVersion,
    processCount: liveProcessIds.length,
    elapsedMs,
    shutdownStatus: shutdownResult.report.status,
    forcedSignal: shutdownResult.forcedSignal
  }
}

try {
  run(baselineInstaller, ['/S'])
  installDirectory = await locateInstallation()
  if (!installDirectory) throw new Error('clean install did not create the expected per-user program directory')
  const baselineVersion = installedCliVersion(installDirectory)
  if (!crossVersionUpgrade || baselineVersion !== '0.5.25') {
    throw new Error(`Public v0.5.25 baseline did not install: ${baselineVersion}`)
  }
  report.baselineVersion = baselineVersion
  report.installedFiles = await installedFileEvidence(installDirectory, {
    compareWithCurrentPayload: !crossVersionUpgrade
  })
  report.cleanInstall = true

  const dataRoot = join(fixtureRoot, 'running-upgrade-data-root')
  const host = join(installDirectory, 'resources', 'bin', 'rovai-host.exe')
  run(host, ['--prepare-windows-data-root', dataRoot])
  seedCompletedOnboardingForAcceptance(join(dataRoot, 'Electron', 'User Data'))
  const retainedFile = join(dataRoot, 'Electron', 'User Data', 'installer-retention-check.txt')
  const retainedData = 'Rovai v0.5.25 isolated installer acceptance'
  await writeFile(retainedFile, retainedData)
  report.runningAppUpgrade = await exerciseRunningAppUpgrade('running-v0525-upgrade', dataRoot, 'tray')
  const upgradedDirectory = await locateInstallation()
  if (upgradedDirectory !== installDirectory) throw new Error('Upgrade changed the per-user install directory')
  report.installedFiles = await installedFileEvidence(installDirectory)
  report.upgradedVersion = installedCliVersion(installDirectory)
  if (report.upgradedVersion !== '0.5.26') {
    throw new Error(`The candidate installer did not install v0.5.26: ${report.upgradedVersion}`)
  }
  if (await readFile(retainedFile, 'utf8') !== retainedData) {
    throw new Error('Upgrade changed the isolated application data')
  }
  report.upgrade = true

  const marker = join(installDirectory, 'resources', 'windows-quit-for-update-v1')
  if (!existsSync(marker)) throw new Error('Candidate package did not install the update-quit marker')
  report.newProtocolUpgrade = await exerciseRunningAppUpgrade('running-v0526-upgrade', dataRoot, 'tray')
  await installedFileEvidence(installDirectory)

  const uninstallers = (await readdir(installDirectory))
    .filter((name) => /^Uninstall .+\.exe$/i.test(name))
  if (uninstallers.length !== 1) throw new Error(`expected one uninstaller, found ${uninstallers.length}`)
  run(join(installDirectory, uninstallers[0]), ['/currentuser', '/S'])
  await waitForUninstall(installDirectory)
  if (existsSync(join(installDirectory, `${executableName}.exe`))) {
    throw new Error('default uninstall left the application executable installed')
  }
  if (installedRovaiEntries().length > 0) throw new Error('default uninstall left its HKCU uninstall registration')
  if (await readFile(retainedFile, 'utf8') !== retainedData) throw new Error('Default uninstall removed the isolated application data')
  report.defaultUninstallRetainedData = true
  report.result = 'passed'
} catch (error) {
  report.result = 'failed'
  report.error = error instanceof Error ? error.stack ?? error.message : String(error)
  process.exitCode = 1
} finally {
  if (runningUpgradeApp?.child?.pid) {
    stopProcessTree(runningUpgradeApp.child.pid)
    await waitForProcessesExited([runningUpgradeApp.child.pid], 5_000).catch(() => undefined)
    runningUpgradeApp = null
  }
  if (installDirectory && existsSync(installDirectory)) {
    const remaining = await readdir(installDirectory).catch(() => [])
    const uninstaller = remaining.find((name) => /^Uninstall .+\.exe$/i.test(name))
    if (uninstaller) {
      spawnSync(join(installDirectory, uninstaller), ['/currentuser', '/S'])
      await waitForUninstall(installDirectory).catch(() => undefined)
    }
  }
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
  if (report.result === 'passed') await rm(fixtureRoot, { recursive: true, force: true })
}

if (process.exitCode) console.error(`Windows installation acceptance failed; report: ${reportPath}`)
else console.log(`Windows installation acceptance passed; report: ${reportPath}`)

import { EventEmitter } from 'node:events'
import { parseUpdateInfo } from 'electron-updater/out/providers/Provider'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AppUpdatesService,
  CHECK_INTERVAL_MS,
  createAppUpdatesServiceFailOpen,
  FIRST_CHECK_DELAY_MS,
  FIRST_RETRY_DELAY_MS,
  type DesktopAutoUpdater
} from './app-updates'
import { currentReleaseFromBundledSources, type BundledReleaseMetadata } from '../shared/app-current-release'

const NOW = new Date('2026-08-24T08:00:00.000Z')

class FakeUpdater extends EventEmitter {
  autoDownload = true
  autoInstallOnAppQuit = true
  autoRunAppAfterInstall = false
  allowPrerelease = true
  checkForUpdates = vi.fn<() => Promise<unknown>>(async () => ({}))
  downloadUpdate = vi.fn<() => Promise<readonly string[]>>(async () => ['/tmp/update.zip'])
  quitAndInstall = vi.fn<(isSilent?: boolean, isForceRunAfter?: boolean) => void>()
}

function service(
  updater: FakeUpdater | null,
  options: {
    now?: () => Date
    isPackaged?: boolean
    nextPromptId?: () => string
    scheduleTimer?: (callback: () => void, delayMs: number) => ReturnType<typeof setTimeout>
    clearTimer?: (timer: ReturnType<typeof setTimeout>) => void
    warn?: (message: string) => void
    bundledReleaseNotes?: string
    bundledReleaseMetadata?: BundledReleaseMetadata
  } = {}
): AppUpdatesService {
  return new AppUpdatesService({
    currentVersion: () => '0.0.2',
    bundledReleaseNotes: options.bundledReleaseNotes ?? '# Rovai AI v0.0.2\n\n- Installed release',
    bundledReleaseMetadata: options.bundledReleaseMetadata,
    isPackaged: () => options.isPackaged ?? true,
    updater: updater as unknown as DesktopAutoUpdater | null,
    now: options.now ?? (() => NOW),
    nextPromptId: options.nextPromptId,
    scheduleTimer: options.scheduleTimer,
    clearTimer: options.clearTimer,
    warn: options.warn
  })
}

function emitAvailable(updater: FakeUpdater, overrides: Record<string, unknown> = {}): void {
  updater.emit('update-available', {
    version: '0.0.3',
    releaseName: 'Calmer updates',
    releaseDate: '2026-08-25T09:30:00Z',
    releaseNotes: '## Fixed\n\n- Reliable download',
    ...overrides
  })
}

describe('AppUpdatesService', () => {
  it('falls back to an unavailable service when updater binding throws', async () => {
    const updater = new FakeUpdater()
    const reportFailure = vi.fn()
    Object.defineProperty(updater, 'autoDownload', {
      configurable: true,
      get: () => true,
      set: () => { throw new Error('native updater binding failed') }
    })

    const updates = createAppUpdatesServiceFailOpen({
      currentVersion: () => '0.0.2',
      isPackaged: () => true,
      updater: updater as unknown as DesktopAutoUpdater,
      now: () => NOW
    }, reportFailure)

    expect(reportFailure).toHaveBeenCalledOnce()
    expect(reportFailure.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      message: 'native updater binding failed'
    }))
    expect(updates.startAutomaticChecks()).toBe(false)
    await expect(updates.check()).resolves.toMatchObject({
      status: 'check_failed',
      failureReason: 'updater_unavailable',
      availableRelease: null
    })
  })

  it('keeps downloading and installation user-controlled', () => {
    const updater = new FakeUpdater()
    const updates = service(updater)

    expect(updates.get()).toEqual({
      currentVersion: '0.0.2',
      currentRelease: {
        version: '0.0.2',
        releaseName: 'Rovai AI v0.0.2',
        releaseDate: null,
        releaseNotes: '# Rovai AI v0.0.2\n\n- Installed release'
      },
      status: 'idle',
      availableRelease: null,
      lastCheckSource: null,
      checkedAt: null,
      lastSuccessfulCheckAt: null,
      downloadPercent: null,
      transferredBytes: null,
      totalBytes: null,
      bytesPerSecond: null,
      failureReason: null,
      pendingPrompt: null
    })
    expect(updater.checkForUpdates).not.toHaveBeenCalled()
    expect(updater.autoDownload).toBe(false)
    expect(updater.autoInstallOnAppQuit).toBe(false)
    expect(updater.autoRunAppAfterInstall).toBe(true)
    expect(updater.allowPrerelease).toBe(false)
  })

  it('shows the matching bundled release date offline and after an up-to-date check', async () => {
    const updater = new FakeUpdater()
    const releaseDate = '2026-08-24T08:00:00.000Z'
    const updates = service(updater, {
      bundledReleaseMetadata: { version: '0.0.2', releaseDate }
    })

    expect(updates.get().currentRelease?.releaseDate).toBe(releaseDate)
    updater.checkForUpdates.mockImplementation(async () => {
      updater.emit('update-not-available', { version: '0.0.2' })
      return {}
    })
    await updates.check()
    expect(updates.get().currentRelease?.releaseDate).toBe(releaseDate)
  })

  it('does not attach a stale or malformed bundled date to another version', () => {
    const notes = '# Rovai AI v0.0.2\n\n- Installed release'
    expect(currentReleaseFromBundledSources('0.0.2', notes, {
      version: '0.0.1', releaseDate: '2026-08-24T08:00:00.000Z'
    }).releaseDate).toBeNull()
    expect(currentReleaseFromBundledSources('0.0.2', notes, {
      version: '0.0.2', releaseDate: '2026-02-30T08:00:00.000Z'
    }).releaseDate).toBeNull()
  })

  it('keeps manual checks on the page without creating a global prompt', async () => {
    const updater = new FakeUpdater()
    const updates = service(updater)
    updater.checkForUpdates.mockImplementation(async () => {
      emitAvailable(updater)
      return {}
    })

    await expect(updates.check()).resolves.toMatchObject({
      status: 'available',
      lastCheckSource: 'manual',
      availableRelease: {
        version: '0.0.3',
        releaseName: 'Calmer updates',
        releaseDate: '2026-08-25T09:30:00.000Z',
        releaseNotes: '## Fixed\n\n- Reliable download'
      },
      pendingPrompt: null,
      downloadPercent: null
    })
    expect(updater.downloadUpdate).not.toHaveBeenCalled()
  })

  it.each([
    '2026-09-28T17:42:42.751Z',
    "'2026-09-28T17:42:42.751Z'"
  ])('preserves the candidate date parsed from a manifest: %s', async (yamlDate) => {
    const updater = new FakeUpdater()
    const installedDate = '2026-08-24T08:00:00.000Z'
    const updates = service(updater, {
      bundledReleaseMetadata: { version: '0.0.2', releaseDate: installedDate }
    })
    const info = parseUpdateInfo(
      `version: 0.4.1\nreleaseDate: ${yamlDate}\n`,
      'latest-mac.yml',
      new URL('https://example.invalid/latest-mac.yml')
    )
    updater.checkForUpdates.mockImplementation(async () => {
      updater.emit('update-available', info)
      return {}
    })

    await expect(updates.check()).resolves.toMatchObject({
      status: 'available',
      currentRelease: { releaseDate: installedDate },
      availableRelease: { version: '0.4.1', releaseDate: '2026-09-28T17:42:42.751Z' }
    })
  })

  it.each([new Date(NaN), 'invalid date', null, undefined, 123, { releaseDate: NOW }])(
    'keeps invalid candidate dates unavailable: %s',
    (releaseDate) => {
      const updater = new FakeUpdater()
      const updates = service(updater)
      emitAvailable(updater, { releaseDate })

      expect(updates.get()).toMatchObject({
        status: 'available',
        availableRelease: { version: '0.0.3', releaseDate: null }
      })
    }
  )

  it('starts once after the first window load, then reschedules from completion', async () => {
    const updater = new FakeUpdater()
    const timers: Array<{ callback: () => void; delayMs: number }> = []
    const updates = service(updater, {
      nextPromptId: () => 'prompt-startup',
      scheduleTimer: (callback, delayMs) => {
        timers.push({ callback, delayMs })
        return timers.length as unknown as ReturnType<typeof setTimeout>
      }
    })
    updater.checkForUpdates.mockImplementation(async () => {
      emitAvailable(updater)
      return {}
    })

    expect(updates.startAutomaticChecks()).toBe(true)
    expect(updates.startAutomaticChecks()).toBe(false)
    expect(timers).toHaveLength(1)
    expect(timers[0].delayMs).toBe(FIRST_CHECK_DELAY_MS)

    timers[0].callback()
    await vi.waitFor(() => expect(updater.checkForUpdates).toHaveBeenCalledOnce())
    await vi.waitFor(() => expect(timers).toHaveLength(2))
    expect(updates.get()).toMatchObject({
      status: 'available',
      lastCheckSource: 'startup',
      pendingPrompt: { id: 'prompt-startup', version: '0.0.3' }
    })
    expect(timers[1].delayMs).toBe(CHECK_INTERVAL_MS)
  })

  it('coalesces manual and automatic participants without losing prompt semantics', async () => {
    const updater = new FakeUpdater()
    let resolveCheck!: (value: unknown) => void
    updater.checkForUpdates.mockImplementation(() => new Promise((resolve) => {
      resolveCheck = resolve
    }))
    const updates = service(updater, { nextPromptId: () => 'prompt-coalesced' })

    const manual = updates.check('manual')
    const automatic = updates.check('interval')
    expect(manual).toBe(automatic)
    expect(updater.checkForUpdates).toHaveBeenCalledOnce()

    emitAvailable(updater)
    resolveCheck({})
    await expect(manual).resolves.toMatchObject({
      lastCheckSource: 'interval',
      pendingPrompt: { id: 'prompt-coalesced', version: '0.0.3' }
    })
  })

  it('dismisses one exact prompt and creates a new id on the next automatic round', async () => {
    const updater = new FakeUpdater()
    const promptIds = ['prompt-1', 'prompt-2']
    const updates = service(updater, { nextPromptId: () => promptIds.shift() ?? 'unexpected' })
    updater.checkForUpdates.mockImplementation(async () => {
      emitAvailable(updater)
      return {}
    })

    await updates.check('startup')
    expect(updates.dismissPrompt('wrong-id')).toBe(false)
    expect(updates.dismissPrompt('prompt-1')).toBe(true)
    expect(updates.get().pendingPrompt).toBeNull()

    await updates.check('interval')
    expect(updates.get().pendingPrompt).toEqual({ id: 'prompt-2', version: '0.0.3' })
  })

  it('preserves the last valid release when a later check fails', async () => {
    const updater = new FakeUpdater()
    const updates = service(updater)
    updater.checkForUpdates.mockImplementationOnce(async () => {
      emitAvailable(updater)
      return {}
    })
    await updates.check()

    updater.checkForUpdates.mockRejectedValueOnce(new Error('connect ETIMEDOUT'))
    await expect(updates.check()).resolves.toMatchObject({
      status: 'check_failed',
      failureReason: 'network',
      availableRelease: { version: '0.0.3' },
      lastSuccessfulCheckAt: NOW.toISOString()
    })
  })

  it('normalizes bounded release-note arrays without passing unknown values through', async () => {
    const updater = new FakeUpdater()
    const updates = service(updater)
    updater.checkForUpdates.mockImplementation(async () => {
      emitAvailable(updater, {
        releaseNotes: [
          { version: '0.0.3', note: 'First note' },
          { version: '<script>', note: 'Second note' },
          { version: '0.0.1', note: { unsafe: true } },
          'unknown'
        ]
      })
      return {}
    })

    await updates.check()
    expect(updates.get().availableRelease?.releaseNotes).toBe(
      '## v0.0.3\n\nFirst note\n\nSecond note'
    )
  })

  it('coalesces downloads, publishes progress, and waits for explicit install', async () => {
    const updater = new FakeUpdater()
    let resolveDownload!: (value: readonly string[]) => void
    updater.checkForUpdates.mockImplementation(async () => {
      emitAvailable(updater)
      return {}
    })
    updater.downloadUpdate.mockImplementation(() => new Promise((resolve) => {
      resolveDownload = resolve
    }))
    const updates = service(updater)
    await updates.check()

    const first = updates.download()
    const second = updates.download()
    expect(first).toBe(second)
    await vi.waitFor(() => expect(updater.downloadUpdate).toHaveBeenCalledOnce())
    expect(updates.get()).toMatchObject({ status: 'downloading', downloadPercent: 0 })

    updater.emit('download-progress', {
      percent: 42.34,
      transferred: 42_340_000,
      total: 100_000_000,
      bytesPerSecond: 5_000_000
    })
    expect(updates.get()).toMatchObject({
      downloadPercent: 42.3,
      transferredBytes: 42_340_000,
      totalBytes: 100_000_000,
      bytesPerSecond: 5_000_000
    })

    updater.emit('update-downloaded', { version: '0.0.3' })
    resolveDownload(['/tmp/update.zip'])
    await expect(first).resolves.toMatchObject({
      status: 'ready_to_install',
      downloadPercent: 100,
      transferredBytes: 100_000_000
    })
    expect(updater.quitAndInstall).not.toHaveBeenCalled()
  })

  it('settles one download failure once and retries the download directly', async () => {
    const updater = new FakeUpdater()
    const observed: string[] = []
    const updates = service(updater)
    updates.onChanged((snapshot) => observed.push(`${snapshot.status}:${snapshot.failureReason}`))
    updater.checkForUpdates.mockImplementation(async () => {
      emitAvailable(updater)
      return {}
    })
    updater.downloadUpdate
      .mockImplementationOnce(async () => {
        updater.emit('error', new Error('download connection reset'))
        throw new Error('download connection reset')
      })
      .mockImplementationOnce(async () => ['/tmp/update.zip'])
    await updates.check()

    await expect(updates.download()).resolves.toMatchObject({
      status: 'download_failed',
      failureReason: 'download_failed',
      availableRelease: { version: '0.0.3' }
    })
    expect(observed.filter((entry) => entry === 'download_failed:download_failed')).toHaveLength(1)

    await expect(updates.download()).resolves.toMatchObject({ status: 'ready_to_install' })
    expect(updater.downloadUpdate).toHaveBeenCalledTimes(2)
    expect(updater.checkForUpdates).toHaveBeenCalledOnce()
  })

  it('clears stale release and prompt facts after an up-to-date result', async () => {
    const updater = new FakeUpdater()
    const updates = service(updater, { nextPromptId: () => 'prompt-1' })
    updater.checkForUpdates.mockImplementationOnce(async () => {
      emitAvailable(updater)
      return {}
    })
    await updates.check('startup')

    updater.checkForUpdates.mockImplementationOnce(async () => {
      updater.emit('update-not-available', { version: '0.0.2' })
      return {}
    })
    await expect(updates.check()).resolves.toMatchObject({
      status: 'up_to_date',
      availableRelease: null,
      currentRelease: { version: '0.0.2', releaseNotes: '# Rovai AI v0.0.2\n\n- Installed release' },
      pendingPrompt: null,
      lastSuccessfulCheckAt: NOW.toISOString()
    })
  })

  it('does not present bundled notes from a different installed version', () => {
    const updates = service(null, { bundledReleaseNotes: '# Rovai AI v0.0.1\n\n- Older release' })
    expect(updates.get()).toMatchObject({
      currentVersion: '0.0.2',
      currentRelease: { version: '0.0.2', releaseNotes: null },
      availableRelease: null
    })
  })

  it('keeps unavailable and invalid providers recoverable without blocking startup', async () => {
    await expect(service(null).check()).resolves.toMatchObject({
      status: 'check_failed',
      failureReason: 'updater_unavailable'
    })

    const unpackagedUpdater = new FakeUpdater()
    await expect(service(unpackagedUpdater, { isPackaged: false }).check()).resolves.toMatchObject({
      status: 'check_failed',
      failureReason: 'updater_unavailable'
    })
    expect(unpackagedUpdater.checkForUpdates).not.toHaveBeenCalled()

    const invalidUpdater = new FakeUpdater()
    invalidUpdater.checkForUpdates.mockImplementation(async () => {
      invalidUpdater.emit('update-available', { version: '<script>' })
      return {}
    })
    await expect(service(invalidUpdater).check()).resolves.toMatchObject({
      status: 'check_failed',
      failureReason: 'invalid_release'
    })

    const prereleaseUpdater = new FakeUpdater()
    prereleaseUpdater.checkForUpdates.mockImplementation(async () => {
      emitAvailable(prereleaseUpdater, { version: '0.0.3-beta.1' })
      return {}
    })
    await expect(service(prereleaseUpdater).check()).resolves.toMatchObject({
      status: 'check_failed',
      failureReason: 'invalid_release',
      availableRelease: null
    })
  })

  it('triggers installation once and leaves a synchronously failed App retryable', async () => {
    const updater = new FakeUpdater()
    const updates = service(updater)
    updater.checkForUpdates.mockImplementation(async () => {
      emitAvailable(updater)
      return {}
    })
    await updates.check()
    await updates.download()

    expect(updates.install()).toBe(true)
    expect(updates.install()).toBe(true)
    expect(updater.quitAndInstall).toHaveBeenCalledOnce()
    expect(updater.quitAndInstall).toHaveBeenCalledWith(true, true)

    const failingUpdater = new FakeUpdater()
    const failing = service(failingUpdater)
    failingUpdater.checkForUpdates.mockImplementation(async () => {
      emitAvailable(failingUpdater)
      return {}
    })
    failingUpdater.quitAndInstall.mockImplementation(() => {
      throw new Error('installer unavailable')
    })
    await failing.check()
    await failing.download()

    expect(failing.install()).toBe(false)
    expect(failing.get()).toMatchObject({
      status: 'install_failed',
      failureReason: 'install_failed',
      availableRelease: { version: '0.0.3' }
    })
    expect(failing.install()).toBe(false)
    expect(failingUpdater.quitAndInstall).toHaveBeenCalledTimes(2)
  })

  it('keeps a failed staged install retryable when an interval check fires', async () => {
    const updater = new FakeUpdater()
    const updates = service(updater)
    updater.checkForUpdates.mockImplementation(async () => {
      emitAvailable(updater)
      return {}
    })
    updater.quitAndInstall.mockImplementation(() => {
      throw new Error('installer unavailable')
    })

    await updates.check()
    await updates.download()
    expect(updates.install()).toBe(false)
    expect(updates.get()).toMatchObject({
      status: 'install_failed',
      availableRelease: { version: '0.0.3' }
    })

    await expect(updates.check('interval')).resolves.toMatchObject({
      status: 'install_failed',
      availableRelease: { version: '0.0.3' }
    })
    expect(updater.checkForUpdates).toHaveBeenCalledOnce()
    expect(updates.install()).toBe(false)
    expect(updater.quitAndInstall).toHaveBeenCalledTimes(2)
    expect(updater.downloadUpdate).toHaveBeenCalledOnce()
  })
})

describe('checking for updates after download', () => {
  beforeEach(() => { vi.useFakeTimers({ now: NOW }) })
  afterEach(() => { vi.useRealTimers() })

  function fixture() {
    const updater = new FakeUpdater()
    const updates = service(updater, { now: () => new Date(), warn: vi.fn() })
    const statuses: string[] = []
    updates.onChanged(({ status }) => statuses.push(status))

    function respondWith(result: string | Error | null, waitFor?: Promise<void>) {
      updater.checkForUpdates.mockImplementation(async () => {
        updater.emit('checking-for-update')
        if (waitFor) await waitFor
        if (result instanceof Error) {
          // The provider both emits the tagged check error and rejects its Promise.
          updater.emit('error', result, `Cannot check for updates: ${result.message}`)
          throw result
        }
        if (result === null) updater.emit('update-not-available', { version: '0.0.2' })
        else emitAvailable(updater, { version: result })
        return {}
      })
    }

    async function download(version = '0.0.3') {
      respondWith(version)
      await updates.check()
      await expect(updates.download()).resolves.toMatchObject({ status: 'ready_to_install' })
      statuses.length = 0
    }

    function startBackgroundCheck(result: string | Error | null) {
      let finish!: () => void
      respondWith(result, new Promise<void>((resolve) => { finish = resolve }))
      const check = updates.check('interval')
      expect(updates.get().status).toBe('ready_to_install')
      return { check, finish }
    }

    return { updater, updates, statuses, respondWith, download, startBackgroundCheck }
  }

  it('keeps the install action visible without prompting again for the same release', async () => {
    const { updates, statuses, download } = fixture()
    await download()
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS)
    const now = new Date().toISOString()

    await expect(updates.check('interval')).resolves.toMatchObject({
      status: 'ready_to_install',
      downloadPercent: 100,
      failureReason: null,
      pendingPrompt: null,
      lastCheckSource: 'interval',
      checkedAt: now,
      lastSuccessfulCheckAt: now
    })
    expect(new Set(statuses)).toEqual(new Set(['ready_to_install']))
    expect(updates.install()).toBe(true)
  })

  it('requires an explicit download of the replacement before enabling installation', async () => {
    const { updater, updates, respondWith, download } = fixture()
    await download()
    respondWith('0.0.4')
    await expect(updates.check('interval')).resolves.toMatchObject({
      status: 'available',
      availableRelease: { version: '0.0.4' },
      pendingPrompt: { version: '0.0.4' },
      downloadPercent: null
    })
    expect(updater.downloadUpdate).toHaveBeenCalledOnce()
    expect(updates.install()).toBe(false)
    await expect(updates.download()).resolves.toMatchObject({
      status: 'ready_to_install',
      availableRelease: { version: '0.0.4' },
      pendingPrompt: null
    })
    expect(updater.downloadUpdate).toHaveBeenCalledTimes(2)
    expect(updater.quitAndInstall).not.toHaveBeenCalled()
    expect(updates.install()).toBe(true)
  })

  it('withdraws the install action when the channel has no update', async () => {
    const { updates, respondWith, download } = fixture()
    await download()
    respondWith(null)
    await expect(updates.check('interval')).resolves.toMatchObject({
      status: 'up_to_date', availableRelease: null, pendingPrompt: null, downloadPercent: null
    })
    expect(updates.install()).toBe(false)
  })

  it.each(['interval', 'manual'] as const)('keeps the download on a failed %s check', async (source) => {
    const { updates, statuses, respondWith, download } = fixture()
    await download()
    const lastSuccessfulCheckAt = updates.get().lastSuccessfulCheckAt
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS)
    respondWith(new Error('net::ERR_INTERNET_DISCONNECTED'))

    await expect(updates.check(source)).resolves.toMatchObject({
      status: 'ready_to_install',
      availableRelease: { version: '0.0.3' },
      failureReason: 'network',
      lastSuccessfulCheckAt,
      checkedAt: new Date().toISOString(),
      pendingPrompt: null
    })
    expect(statuses.includes('checking')).toBe(source === 'manual')
    expect(statuses).not.toContain('install_failed')
    expect(statuses).not.toContain('check_failed')
    expect(updates.install()).toBe(true)
  })

  it('keeps the verified download if the next release is malformed', async () => {
    const { updates, respondWith, download } = fixture()
    await download()
    respondWith('not-a-version')
    await expect(updates.check('interval')).resolves.toMatchObject({
      status: 'ready_to_install', failureReason: 'invalid_release', availableRelease: { version: '0.0.3' }
    })
    expect(updates.install()).toBe(true)
  })

  it('shows progress when a manual check joins a background recheck', async () => {
    const { updates, download, startBackgroundCheck } = fixture()
    await download()
    const { check, finish } = startBackgroundCheck('0.0.3')
    expect(updates.check('manual')).toBe(check)
    expect(updates.get().status).toBe('checking')
    finish()
    await expect(check).resolves.toMatchObject({
      status: 'ready_to_install', failureReason: null, lastCheckSource: 'interval'
    })
  })

  it.each([
    ['another release', '0.0.4'],
    ['a network error', new Error('net::ERR_FAILED')],
    ['no update', null]
  ] as const)('ignores a late check reporting %s during installation', async (_, result) => {
    const { updater, updates, download, startBackgroundCheck } = fixture()
    await download()
    const { check, finish } = startBackgroundCheck(result)
    expect(updates.install()).toBe(true)
    finish()
    await expect(check).resolves.toMatchObject({
      status: 'installing', availableRelease: { version: '0.0.3' }, pendingPrompt: null
    })
    updater.emit('error', new Error('installer unavailable'))
    expect(updates.get().status).toBe('install_failed')
  })

  it('backs off from one minute to six hours and resets after a successful automatic check', async () => {
    const { updater, updates, respondWith } = fixture()
    respondWith(new Error('net::ERR_NETWORK_CHANGED'))
    updates.startAutomaticChecks()
    await vi.advanceTimersByTimeAsync(FIRST_CHECK_DELAY_MS)
    expect(updater.checkForUpdates).toHaveBeenCalledOnce()

    const minutes = [1, 2, 4, 8, 16, 32, 64, 128, 256, 360, 360]
    for (const [index, delay] of minutes.entries()) {
      await vi.advanceTimersByTimeAsync(delay * 60_000 - 1)
      expect(updater.checkForUpdates).toHaveBeenCalledTimes(index + 1)
      if (index === minutes.length - 1) respondWith('0.0.3')
      await vi.advanceTimersByTimeAsync(1)
      expect(updater.checkForUpdates).toHaveBeenCalledTimes(index + 2)
    }
    expect(updates.get().pendingPrompt?.version).toBe('0.0.3')

    respondWith(new Error('net::ERR_NETWORK_CHANGED'))
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS - 1)
    expect(updates.get().status).toBe('available')
    await vi.advanceTimersByTimeAsync(1)
    expect(updates.get().status).toBe('check_failed')
    respondWith('0.0.4')
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_DELAY_MS)
    expect(updates.get().pendingPrompt?.version).toBe('0.0.4')
  })

  it('retries one minute after an overdue check fails with a pending download', async () => {
    const { updates, respondWith } = fixture()
    respondWith('0.0.3')
    updates.startAutomaticChecks()
    await vi.advanceTimersByTimeAsync(FIRST_CHECK_DELAY_MS)
    await updates.download()
    // Simulate a timer delivered three days later. Real wake-up timing needs a packaged App.
    vi.setSystemTime(NOW.getTime() + 3 * 86_400_000 - CHECK_INTERVAL_MS)
    respondWith(new Error('net::ERR_INTERNET_DISCONNECTED'))
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS)
    expect(updates.get()).toMatchObject({ status: 'ready_to_install', failureReason: 'network' })

    respondWith('0.0.4')
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_DELAY_MS - 1)
    expect(updates.get().status).toBe('ready_to_install')
    await vi.advanceTimersByTimeAsync(1)
    expect(updates.get()).toMatchObject({
      status: 'available', availableRelease: { version: '0.0.4' }, pendingPrompt: { version: '0.0.4' }
    })
  })

  it.each(['0.0.3', '0.0.4', null])('keeps installation retryable after a late result of %s', async result => {
    const { updater, updates, download, startBackgroundCheck } = fixture()
    await download()
    const { check, finish } = startBackgroundCheck(result)
    expect(updates.install()).toBe(true)
    updater.emit('error', new Error('installer unavailable'))
    finish()
    await expect(check).resolves.toMatchObject({
      status: 'install_failed', availableRelease: { version: '0.0.3' }, pendingPrompt: null
    })
    expect(updates.install()).toBe(true)
  })

  it('records the replacement check start and completion independently of the old download', async () => {
    const { updates, download, startBackgroundCheck } = fixture()
    await download()
    await vi.advanceTimersByTimeAsync(3 * 86_400_000)
    const checkedAt = new Date().toISOString()
    const { check, finish } = startBackgroundCheck('0.0.4')
    await vi.advanceTimersByTimeAsync(92_000)
    finish()
    await check
    await expect(updates.download()).resolves.toMatchObject({
      status: 'ready_to_install', checkedAt, lastSuccessfulCheckAt: new Date().toISOString()
    })
  })

  it('follows an older channel release that still updates the installed version', async () => {
    const { updates, download, respondWith } = fixture()
    await download('0.0.4')
    respondWith('0.0.3')
    await expect(updates.check('interval')).resolves.toMatchObject({
      status: 'available', availableRelease: { version: '0.0.3' }
    })
  })

  it('recognizes Electron network errors without suggesting a manual install', async () => {
    const { updates, respondWith } = fixture()
    for (const code of [
      'INTERNET_DISCONNECTED', 'NAME_NOT_RESOLVED', 'CONNECTION_REFUSED', 'CONNECTION_RESET',
      'CONNECTION_CLOSED', 'CONNECTION_TIMED_OUT', 'ADDRESS_UNREACHABLE', 'PROXY_CONNECTION_FAILED',
      'NETWORK_CHANGED'
    ]) {
      respondWith(new Error(`net::ERR_${code}`))
      await expect(updates.check()).resolves.toMatchObject({ status: 'check_failed', failureReason: 'network' })
    }
  })
})

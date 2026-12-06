import { describe, expect, it, vi } from 'vitest'
import type { HostWebStartInput, HostWebStatus } from '@contracts'
import { DesktopRemoteAccess } from './remote-access'

function fixture(autoStart = false) {
  const preferences = { autoStart, port: 8888 }
  let live: HostWebStatus = { enabled: false }
  const start = vi.fn(async ({ listen }: HostWebStartInput) => {
    live = { enabled: true, listen }
    return { ...live, administratorToken: 'fixture' }
  })
  const owner = new DesktopRemoteAccess({
    preferences: () => preferences, prepare: async () => {}, start, changed: () => {},
    status: async () => live, stop: async () => (live = { enabled: false })
  })
  const ready = (generation: number) => owner.observe({ generation, fullCoreState: 'ready' })
  const crash = (generation: number) => {
    live = { enabled: false }
    owner.observe({ generation, fullCoreState: 'crashed' })
  }
  return { preferences, start, owner, ready, crash, status: () => owner.describe(live) }
}

describe('Desktop remote access', () => {
  it('uses startup preferences once, and an actual successful binding on subsequent Core generations', async () => {
    const f = fixture(true)
    f.owner.observe({ generation: 1, fullCoreState: 'blocked' })
    f.ready(2)
    f.ready(2)
    await vi.waitFor(() => expect(f.status().enabled).toBe(true))
    expect(f.start).toHaveBeenCalledTimes(1)
    expect(f.start).toHaveBeenCalledWith({ listen: '0.0.0.0:8888', allowInsecureLan: true })
    f.preferences.port = 8891
    f.preferences.autoStart = false
    f.crash(2)
    f.ready(3)
    await vi.waitFor(() => expect(f.status().enabled).toBe(true))
    expect(f.status().listen).toBe('0.0.0.0:8888')
    await f.owner.stop()
    f.preferences.autoStart = true
    f.crash(3)
    f.ready(4)
    expect(f.start).toHaveBeenCalledTimes(2)
    expect(f.status().enabled).toBe(false)
  })

  it('recovers a manually opened binding with its original scope, reports a failure and accepts a new manual start', async () => {
    const f = fixture()
    const requested = { listen: '127.0.0.1:0', allowInsecureLan: false, publicOrigin: 'https://example.test' }
    f.ready(1)
    f.start.mockResolvedValueOnce({ enabled: true, listen: '127.0.0.1:8888', administratorToken: 'fixture' })
    await f.owner.start(requested)
    f.crash(1)
    f.start.mockRejectedValueOnce(new Error('Port in use'))
    f.ready(2)
    await vi.waitFor(() => expect(f.status().recovery?.error).toBe('Port in use'))
    expect(f.start).toHaveBeenLastCalledWith({ ...requested, listen: '127.0.0.1:8888' })
    await f.owner.start({ ...requested, listen: '127.0.0.1:8891' })
    expect(f.status().recovery).toBeNull()
    expect(f.status().listen).toBe('127.0.0.1:8891')
  })

  it('cancels a queued close and discards the previous generation’s late start reply', async () => {
    const f = fixture(true)
    let finish!: () => void
    const waiting = new Promise<void>(resolve => { finish = resolve })
    f.start.mockImplementationOnce(async input => {
      await waiting
      return { enabled: true, listen: input.listen, administratorToken: 'fixture' }
    })
    f.ready(1)
    await vi.waitFor(() => expect(f.start).toHaveBeenCalledTimes(1))
    const close = f.owner.stop()
    f.crash(1)
    f.ready(2)
    const rejected = expect(close).rejects.toThrow('unavailable')
    finish()
    await rejected
    f.crash(2)
    f.ready(3)
    expect(f.start).toHaveBeenCalledTimes(1)
    expect(f.status()).toMatchObject({ enabled: false, recovery: null })
  })
})

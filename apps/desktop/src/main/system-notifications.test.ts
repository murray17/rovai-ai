import { EventEmitter } from 'node:events'
import type { NativeImage } from 'electron'
import { expect, it, vi } from 'vitest'
import { DESKTOP_APP_ID, notificationSettingsUrl, SystemNotifications } from './system-notifications'

const input = { id: 'signal', title: 'Rovai', body: '' }
function image(methods: Partial<NativeImage> = {}): NativeImage {
  return { isEmpty: () => false, ...methods } as NativeImage
}

function fixture(platform: NodeJS.Platform = 'darwin') {
  const create = vi.fn(() => Object.assign(new EventEmitter(), { show: vi.fn() }))
  const supported = vi.fn(() => true)
  const focused = vi.fn(() => false)
  const icon = image()
  const resize = vi.fn(() => icon)
  const crop = vi.fn(() => image({ resize }))
  const loadAppIcon = vi.fn(() => image({ crop }))
  const notifications = new SystemNotifications({ create, supported, focused, platform, loadAppIcon })
  return { notifications, create, supported, focused, loadAppIcon, crop, resize, icon, activate: vi.fn() }
}

it('uses the bundled logo only for Windows notifications and ignores icons supplied over IPC', () => {
  const message = { ...input, icon: 'untrusted.png' }
  const windows = fixture('win32')
  windows.notifications.show(message, windows.activate)
  expect(windows.crop).toHaveBeenCalledExactlyOnceWith({ x: 96, y: 96, width: 832, height: 832 })
  expect(windows.resize).toHaveBeenCalledExactlyOnceWith({ width: 192, height: 192, quality: 'best' })
  expect(windows.create).toHaveBeenCalledWith({ title: input.title, body: input.body, icon: windows.icon })
  windows.notifications.show({ ...message, id: 'another' }, windows.activate)
  expect(windows.loadAppIcon).toHaveBeenCalledOnce()
  expect(windows.create).toHaveBeenCalledTimes(2)

  const mac = fixture('darwin')
  mac.notifications.show(message, mac.activate)
  expect(mac.create).toHaveBeenCalledWith({ title: input.title, body: input.body })
  expect(mac.loadAppIcon).not.toHaveBeenCalled()
})

it.each(['empty', 'error'])('keeps the Windows notification clickable on logo load failure (%s)', failure => {
  const { notifications, loadAppIcon, create, activate } = fixture('win32')
  loadAppIcon.mockImplementationOnce(() => {
    if (failure === 'error') throw new Error('missing icon')
    return image({ isEmpty: () => true })
  })
  notifications.show(input, activate)
  expect(create).toHaveBeenCalledWith({ title: input.title, body: input.body })
  const banner = create.mock.results[0].value
  expect(banner.show).toHaveBeenCalledOnce()
  banner.emit('click')
  expect(activate).toHaveBeenCalledExactlyOnceWith(input.id)
})

it('validates IPC, prepares once, and ignores focused or unsupported hosts', () => {
  const { notifications, create, supported, focused, activate } = fixture()
  notifications.prepare()
  notifications.prepare()
  for (const invalid of [null, {}, { id: '' }, { title: '' }, { body: null },
    { id: 'x'.repeat(257) }, { title: '中'.repeat(201) }, { body: 'x'.repeat(501) }]) {
    notifications.show(invalid && Object.keys(invalid).length ? { ...input, ...invalid } : invalid, activate)
  }
  expect(supported).toHaveBeenCalledTimes(1)
  supported.mockReturnValueOnce(false)
  notifications.show(input, activate)
  focused.mockReturnValueOnce(true)
  notifications.show(input, activate)
  expect(create).not.toHaveBeenCalled()
  notifications.show(input, activate)
  expect(create).toHaveBeenCalledTimes(1)
  expect(notificationSettingsUrl('darwin')).toContain(DESKTOP_APP_ID)
  expect(notificationSettingsUrl('win32')).toBe('ms-settings:notifications')
})

it('deduplicates across requests and keeps a closed banner clickable exactly once', () => {
  const { notifications, create, activate } = fixture()
  notifications.show(input, activate)
  notifications.show(input, activate)
  const banner = create.mock.results[0].value
  expect(banner.show).toHaveBeenCalledOnce()
  banner.emit('close')
  expect(activate).not.toHaveBeenCalled()
  banner.emit('click')
  banner.emit('click')
  expect(activate).toHaveBeenCalledExactlyOnceWith('signal')
  notifications.show(input, activate)
  expect(create).toHaveBeenCalledTimes(1)
})

it('evicts the oldest live handler and sent ID at the limit and tolerates a rejected banner', () => {
  const { notifications, create, activate } = fixture()
  for (let id = 0; id <= 1000; id++) notifications.show({ ...input, id: String(id) }, activate)
  expect(create.mock.results[0].value.listenerCount('click')).toBe(0)
  expect(create.mock.results[1].value.listenerCount('click')).toBe(1)
  create.mockImplementationOnce(() => { throw new Error('disabled') })
  notifications.show({ ...input, id: '0' }, activate)
  expect(create).toHaveBeenCalledTimes(1002)
  expect(activate).not.toHaveBeenCalled()
})

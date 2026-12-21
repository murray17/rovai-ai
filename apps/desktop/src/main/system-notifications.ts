import type { SystemNotificationApi } from '@contracts'
import type { NativeImage } from 'electron'

type Input = Parameters<SystemNotificationApi['show']>[0]
interface Banner {
  once(event: 'click', listener: () => void): unknown
  removeListener(event: 'click', listener: () => void): unknown
  show(): void
}

function valid(input: unknown): input is Input {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false
  const { id, title, body } = input as Partial<Input>
  return typeof id === 'string' && !!id.trim() && id.length <= 256
    && typeof title === 'string' && !!title.trim() && Array.from(title).length <= 200
    && typeof body === 'string' && Array.from(body).length <= 500
}

export const DESKTOP_APP_ID = 'ai.rovai.desktop'

export function notificationSettingsUrl(platform: string): string | null {
  if (platform === 'darwin') return `x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=${DESKTOP_APP_ID}`
  return platform === 'win32' ? 'ms-settings:notifications' : null
}

export class SystemNotifications {
  private readonly sent = new Set<string>()
  // Windows still routes Action Center clicks after the banner's close event.
  private readonly live = new Map<string, { banner: Banner; click: () => void }>()
  private prepared = false
  private windowsIcon?: NativeImage

  constructor(private readonly host: {
    platform: NodeJS.Platform
    loadAppIcon(): NativeImage
    supported(): boolean
    focused(): boolean
    create(options: { title: string; body: string; icon?: NativeImage }): Banner
  }) {}

  prepare(): void {
    if (this.prepared) return
    this.prepared = true
    this.host.supported()
  }

  show(input: unknown, activate: (id: string) => void): void {
    if (!valid(input) || !this.host.supported() || this.sent.has(input.id) || this.host.focused()) return
    const { id, title, body } = input
    this.sent.add(id)
    if (this.sent.size > 1000) this.sent.delete(this.sent.values().next().value!)
    try {
      const icon = this.host.platform === 'win32' ? this.getWindowsIcon() : undefined
      const banner = this.host.create(icon ? { title, body, icon } : { title, body })
      const click = (): void => {
        if (!this.live.delete(id)) return
        activate(id)
      }
      // The ID window may advance faster than live references after clicks.
      this.release(id)
      this.live.set(id, { banner, click })
      if (this.live.size > 1000) this.release(this.live.keys().next().value!)
      banner.once('click', click)
      banner.show()
    } catch {
      this.release(id)
    }
  }

  private getWindowsIcon(): NativeImage | undefined {
    if (this.windowsIcon) return this.windowsIcon
    try {
      const source = this.host.loadAppIcon()
      if (source.isEmpty()) return
      // Trim the carrier's transparent margins in build/icon.svg, then cover 48 DIP at 400% scale.
      const icon = source.crop({ x: 96, y: 96, width: 832, height: 832 })
        .resize({ width: 192, height: 192, quality: 'best' })
      if (!icon.isEmpty()) this.windowsIcon = icon
    } catch {
      // Windows can still display the notification with its default application icon.
    }
    return this.windowsIcon
  }

  private release(id: string): void {
    const entry = this.live.get(id)
    if (!entry) return
    entry.banner.removeListener('click', entry.click)
    this.live.delete(id)
  }
}

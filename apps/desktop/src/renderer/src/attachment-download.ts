import type { LocalAttachmentAvailability, LocalAttachmentOwnerLocator } from '@contracts'
import { ATTACHMENT_SAVED_COPY_LIMIT, attachmentOwnerLocatorKey } from '../../shared/attachment-saved-copy'
import type { ThreadClient } from './camp-client'

export interface AttachmentDownloadResult {
  availability: LocalAttachmentAvailability
  error: string | null
  notice: 'saved' | 'started' | null
}

// Requests survive virtual row unmounts. Keep only recent successful save markers for the window.
const pending = new WeakMap<ThreadClient, Map<string, Promise<AttachmentDownloadResult>>>()
const saved = new WeakMap<ThreadClient, Map<string, true>>()
const listeners = new Set<() => void>()

function notify(): void {
  for (const listener of listeners) listener()
}

export function subscribeAttachmentDownloads(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function attachmentSaveState(client: ThreadClient, locator: LocalAttachmentOwnerLocator): 'saving' | 'saved' | 'none' {
  const key = attachmentOwnerLocatorKey(locator)
  if (pending.get(client)?.has(key)) return 'saving'
  return saved.get(client)?.has(key) ? 'saved' : 'none'
}

export function forgetSavedAttachmentCopy(client: ThreadClient, locator: LocalAttachmentOwnerLocator): void {
  if (saved.get(client)?.delete(attachmentOwnerLocatorKey(locator))) notify()
}

export function pendingAttachmentDownload(client: ThreadClient, locator: LocalAttachmentOwnerLocator): Promise<AttachmentDownloadResult> | undefined {
  return pending.get(client)?.get(attachmentOwnerLocatorKey(locator))
}

export function startAttachmentDownload(client: ThreadClient, locator: LocalAttachmentOwnerLocator): Promise<AttachmentDownloadResult> {
  const identity = attachmentOwnerLocatorKey(locator)
  let requests = pending.get(client)
  if (!requests) { requests = new Map(); pending.set(client, requests) }
  const existing = requests.get(identity)
  if (existing) return existing
  const request = (async (): Promise<AttachmentDownloadResult> => {
    if (client.attachments.kind === 'native') {
      if (!client.attachments.save) throw new Error('Attachment saving is unavailable')
      const result = await client.attachments.save(locator)
      return { availability: result.availability, error: result.error, notice: result.saved ? 'saved' : null }
    }
    const result = await client.attachments.download(locator)
    return { availability: result.availability, error: result.error, notice: result.opened ? 'started' : null }
  })()
  requests.set(identity, request)
  const finish = (): void => {
    requests.delete(identity)
    notify()
  }
  void request.then(result => {
    if (result.notice === 'saved') {
      let markers = saved.get(client)
      if (!markers) {
        markers = new Map()
        saved.set(client, markers)
      }
      markers.delete(identity)
      markers.set(identity, true)
      if (markers.size > ATTACHMENT_SAVED_COPY_LIMIT) markers.delete(markers.keys().next().value!)
    }
    finish()
  }, finish)
  notify()
  return request
}

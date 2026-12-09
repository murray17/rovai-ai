import type { LocalAttachmentOwnerLocator } from '@contracts'

export const ATTACHMENT_SAVED_COPY_LIMIT = 64

export function attachmentOwnerLocatorKey(locator: LocalAttachmentOwnerLocator): string {
  return JSON.stringify(Object.entries(locator).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))
}

import { lstat } from 'node:fs/promises'
import type { AttachmentSavedCopyRevealResult } from '@contracts'
import { ATTACHMENT_SAVED_COPY_LIMIT } from '../shared/attachment-saved-copy'

interface SavedCopy {
  path: string
}

interface WindowSavedCopies {
  remember(key: string, path: string): void
  get(key: string): SavedCopy | undefined
  forget(key: string): void
}

export function createSavedCopies(limit = ATTACHMENT_SAVED_COPY_LIMIT) {
  const windows = new Map<number, Map<string, SavedCopy>>()

  return {
    forWindow(windowId: number): WindowSavedCopies {
      const copies = windows.get(windowId) ?? new Map<string, SavedCopy>()
      windows.set(windowId, copies)
      return {
        remember(key: string, path: string): void {
          // A save from an earlier document may finish after the window was cleared.
          if (windows.get(windowId) !== copies) return
          copies.delete(key)
          copies.set(key, { path })
          if (copies.size > limit) copies.delete(copies.keys().next().value!)
        },
        get: (key: string) => copies.get(key),
        forget: (key: string) => copies.delete(key)
      }
    },
    clear(windowId: number): void {
      windows.get(windowId)?.clear()
      windows.delete(windowId)
    }
  }
}

export async function revealSavedCopy(
  copies: WindowSavedCopies,
  key: string,
  show: (path: string) => void
): Promise<AttachmentSavedCopyRevealResult> {
  for (;;) {
    const copy = copies.get(key)
    if (!copy) return { revealed: false, error: 'no_record' }
    try {
      await lstat(copy.path)
    } catch (error) {
      if (copies.get(key) !== copy) continue
      const code = (error as NodeJS.ErrnoException).code
      if (code !== 'ENOENT' && code !== 'ENOTDIR') return { revealed: false, error: 'reveal_failed' }
      copies.forget(key)
      return { revealed: false, error: 'missing' }
    }
    if (copies.get(key) !== copy) continue
    try {
      show(copy.path)
      return { revealed: true, error: null }
    } catch {
      return { revealed: false, error: 'reveal_failed' }
    }
  }
}

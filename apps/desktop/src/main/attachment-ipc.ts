import type { IpcMain } from 'electron'
import type { ThreadAttachmentRootMethod } from './core-client'
import { isAttachmentId } from './attachment-desktop'
import { createPastedTextAttachment, type LocalComposerAttachmentRegistry } from './local-composer-attachments'

export const MAX_COMPOSER_ATTACHMENT_BYTES = 25 * 1024 * 1024

export function requireIpcString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 1024) {
    throw new Error(`${label} 无效。`)
  }
  return value
}

export function registerPastedTextIpc(
  ipcMain: Pick<IpcMain, 'handle'>,
  core: { request(method: ThreadAttachmentRootMethod, params: { threadId: string }): Promise<string> },
  localComposerAttachments: LocalComposerAttachmentRegistry
): void {
  ipcMain.handle(
    'rovai:composer-attachment-prepare-pasted-text',
    async (_event, threadId: unknown, displayName: unknown, input: unknown) => {
      const resolvedThreadId = requireIpcString(threadId, 'Thread ID')
      const name = requireIpcString(displayName, '附件名称')
      if (!name.endsWith('.txt') || Array.from(name).length > 120
        || !(input instanceof Uint8Array) || input.byteLength > MAX_COMPOSER_ATTACHMENT_BYTES) {
        throw new Error('附件无效或超过 25 MiB。')
      }
      const root = await core.request('host.thread.prepareAttachmentOutputRoot', { threadId: resolvedThreadId })
      return createPastedTextAttachment(localComposerAttachments, resolvedThreadId, root, name, input)
    }
  )

  ipcMain.handle(
    'rovai:composer-attachment-remove-pasted-text',
    async (_event, threadId: unknown, attachmentRefId: unknown) => {
      const resolvedThreadId = requireIpcString(threadId, 'Thread ID')
      if (!isAttachmentId(attachmentRefId)) throw new Error('Composer 附件清理范围无效。')
      return localComposerAttachments.removePastedText(resolvedThreadId, attachmentRefId, () =>
        core.request('host.thread.attachmentOutputRoot', { threadId: resolvedThreadId })
      )
    }
  )
}

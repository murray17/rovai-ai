import { describe, expect, it, vi } from 'vitest'
import type { LocalAttachmentOwnerLocator } from '@contracts'
import {
  attachmentSaveState, forgetSavedAttachmentCopy, startAttachmentDownload, subscribeAttachmentDownloads
} from './attachment-download'
import type { ThreadClient } from './camp-client'

function locator(attachmentRefId: string): LocalAttachmentOwnerLocator {
  return { owner: 'message', threadId: 'thread', messageId: 'message', attachmentRefId }
}

const success = { saved: true, error: null, availability: 'available' } as const
const failure = { ...success, saved: false, error: 'save_failed' } as const
const cancelled = { ...success, saved: false } as const
function nativeClient() {
  const save = vi.fn().mockResolvedValue(success)
  return { save, client: { attachments: { kind: 'native', save } } as unknown as ThreadClient }
}

describe('attachment save markers', () => {
  it('notifies subscribers at start and finish and keeps the success after unsubscribe', async () => {
    const { client, save } = nativeClient()
    const attachment = locator('file')
    const states: string[] = []
    const unsubscribe = subscribeAttachmentDownloads(() => states.push(attachmentSaveState(client, attachment)))

    const pending = startAttachmentDownload(client, attachment)
    expect(startAttachmentDownload(client, { attachmentRefId: 'file', messageId: 'message', threadId: 'thread', owner: 'message' })).toBe(pending)
    expect(save).toHaveBeenCalledTimes(1)
    expect(attachmentSaveState(client, attachment)).toBe('saving')
    await pending
    expect(states).toEqual(['saving', 'saved'])
    unsubscribe()
    await startAttachmentDownload(client, locator('next'))
    expect(states).toEqual(['saving', 'saved'])
    expect(attachmentSaveState(client, attachment)).toBe('saved')
  })

  it('persists only the most recent 64 successes for the exact client and locator', async () => {
    const { client, save } = nativeClient()
    const first = locator('0')
    const second = locator('1')
    for (let index = 0; index < 64; index++) await startAttachmentDownload(client, locator(String(index)))
    expect(attachmentSaveState(nativeClient().client, first)).toBe('none')
    expect(attachmentSaveState(client, { ...first, threadId: 'other-thread' })).toBe('none')
    await startAttachmentDownload(client, first)
    expect(attachmentSaveState(client, second)).toBe('saved')

    save.mockResolvedValueOnce(cancelled).mockResolvedValueOnce(failure)
    await startAttachmentDownload(client, second)
    await startAttachmentDownload(client, second)
    expect(attachmentSaveState(client, second)).toBe('saved')
    await startAttachmentDownload(client, locator('64'))
    expect(attachmentSaveState(client, second)).toBe('none')
    expect(attachmentSaveState(client, first)).toBe('saved')

    const notify = vi.fn()
    const unsubscribe = subscribeAttachmentDownloads(notify)
    forgetSavedAttachmentCopy(client, first)
    unsubscribe()
    expect(notify).toHaveBeenCalledTimes(1)
    expect(attachmentSaveState(client, first)).toBe('none')
  })

  it('releases errors and never marks a Web download as saved', async () => {
    const { client, save } = nativeClient()
    const web = { attachments: { kind: 'download', download: async () => ({ opened: true, error: null, availability: 'available' }) } } as unknown as ThreadClient
    const attachment = locator('file')
    await startAttachmentDownload(web, attachment)
    expect(attachmentSaveState(web, attachment)).toBe('none')

    save.mockRejectedValueOnce(new Error('bridge unavailable'))
    await expect(startAttachmentDownload(client, attachment)).rejects.toThrow('bridge unavailable')
    expect(attachmentSaveState(client, attachment)).toBe('none')
    await startAttachmentDownload(client, attachment)
    expect(attachmentSaveState(client, attachment)).toBe('saved')
  })
})

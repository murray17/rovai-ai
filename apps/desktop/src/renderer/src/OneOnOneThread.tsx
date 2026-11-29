import { useEffect, useRef, useState } from 'react'
import type { MessageDeliveryView, OneOnOnePendingInputView, StoredCommandResult, ThreadComposerDraftView, ThreadMessageView, ThreadSnapshot } from '@contracts'
import type { ThreadClient } from './camp-client'
import { clearLocalThreadComposerDraft, saveLocalThreadComposerDraft, type LocalThreadComposerDraft } from './camp-composer-local-store'
import { uiAttribute } from './interface-language'
import './one-on-one-thread.css'

export function useOneOnOneUpgrade(thread: ThreadSnapshot['thread'] | undefined): boolean {
  const [upgradedId, setUpgradedId] = useState<string | null>(null)
  const id = thread?.id
  const shape = thread?.conversationShape
  const active = thread?.activationState === 'active'
  const previous = useRef({ id, shape, active })
  useEffect(() => {
    const old = previous.current
    previous.current = { id, shape, active }
    if (id && old.id === id && old.active && old.shape === 'one_on_one' && shape === 'group') {
      setUpgradedId(id)
      const timer = window.setTimeout(() => setUpgradedId(null), 940)
      return () => window.clearTimeout(timer)
    }
    setUpgradedId(null)
    return undefined
  }, [id, shape, active])
  return Boolean(id && upgradedId === id)
}

export function InviteMemberIcon(): React.JSX.Element {
  return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="8" cy="7" r="3" /><path d="M2.8 16c.7-2.5 2.7-3.9 5.2-3.9s4.5 1.4 5.2 3.9M15.5 6.5v5M13 9h5" />
  </svg>
}

export function OneOnOneSteerNote({ message, deliveries }: {
  message: ThreadMessageView
  deliveries: readonly MessageDeliveryView[]
}): React.JSX.Element | null {
  if (!message.submittedAsSteer) return null
  if (deliveries.some(delivery => delivery.inputDeliveryStatus === 'delivery_unknown')) {
    return <span className="one-on-one-steer-note" data-status="unknown">{uiAttribute('未确认送达')}</span>
  }
  if (deliveries.some(delivery => delivery.requestedMode !== 'steer' && delivery.status === 'waiting')) {
    return <span className="one-on-one-steer-note">{uiAttribute('这一轮结束后处理')}</span>
  }
  return null
}

export async function settleQueuedInputReturn(
  client: Pick<ThreadClient, 'request'>,
  saved: LocalThreadComposerDraft
): Promise<ThreadComposerDraftView | null> {
  const { queueReturn, ...draft } = saved
  if (!queueReturn) return draft
  const { commandId, pendingInputId, expectedRevision } = queueReturn
  const result = await client.request<StoredCommandResult>('singleChat.pendingInputs.edit', {
    commandId,
    command: { threadId: draft.threadId, pendingInputId, expectedRevision, action: { type: 'return_to_composer' } }
  })
  if (result.status === 'rejected') {
    clearLocalThreadComposerDraft(draft.threadId)
    return null
  }
  saveLocalThreadComposerDraft(draft)
  return draft
}

export function OneOnOneQueue({ items, canEdit, busy, onEdit, onDelete }: {
  items: readonly OneOnOnePendingInputView[]
  canEdit: boolean
  busy: boolean
  onEdit(item: OneOnOnePendingInputView): void
  onDelete(item: OneOnOnePendingInputView): void
}): React.JSX.Element | null {
  if (!items.length) return null
  return <section className="composer-tray one-on-one-queue" aria-label={uiAttribute('排队中的消息')}>
    {items.map(item => {
      const text = item.body.trim() || item.attachments.map(attachment => attachment.displayName).join(', ')
      return <div key={item.id} className="one-on-one-queue-row" data-pending-input={item.id}
        title={item.lastAttemptErrorCode ? uiAttribute('此消息需要编辑后重新发送') : uiAttribute('这一轮结束后发送')}>
        <span className="one-on-one-queue-text">{text}</span>
        <button type="button" aria-label={uiAttribute('编辑排队中的消息')} title={uiAttribute('移回输入框编辑')}
          disabled={!canEdit || busy} onClick={() => onEdit(item)}>
          <QueueEditIcon />
        </button>
        <button type="button" aria-label={uiAttribute('删除排队中的消息')} title={uiAttribute('删除')}
          disabled={busy} onClick={() => onDelete(item)}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 4.5 7 7m0-7-7 7" /></svg>
        </button>
      </div>
    })}
  </section>
}

export function QueueEditIcon(): React.JSX.Element {
  return <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="m3.2 11.9.7-3.2 6.8-6.8a1.25 1.25 0 0 1 1.8 0l1.6 1.6a1.25 1.25 0 0 1 0 1.8L6.3 12l-3.1.7Z" /><path d="m9.8 2.8 3.4 3.4" />
  </svg>
}

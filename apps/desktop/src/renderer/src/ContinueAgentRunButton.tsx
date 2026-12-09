import { SpinnerGlyph } from './ExecutionStatusGlyph'
import { useRef, useState } from 'react'
import type { StoredCommandResult } from '@contracts'
import { newCommandId } from '../../shared/command-id'
import { DialogControlIcon } from './AppDialog'
import { useThreadClient, type ThreadClient } from './camp-client'
import { uiAttribute } from './interface-language'

type Submission = {
  commandId: string
  response?: Promise<StoredCommandResult>
}
// Keep unresolved identity when the drawer unmounts. Two views of the same
// source share an in-flight request; a later deliberate click gets a new ID.
const unresolved = new WeakMap<ThreadClient, Map<string, Submission>>()

/** Submission state belongs to this action, never to the terminal source Run. */
export function ContinueAgentRunButton({ threadId, agentRunId, onError, appearance = 'icon', failed = false, onApplied }: {
  threadId: string
  agentRunId: string
  onError: (message: string) => void
  appearance?: 'icon' | 'retry' | 'continue'
  failed?: boolean
  onApplied?: () => void
}): React.JSX.Element {
  const client = useThreadClient()
  const requests = unresolved.get(client) ?? new Map<string, Submission>()
  unresolved.set(client, requests)
  const requestKey = `${threadId}:${agentRunId}`
  const submitting = useRef(false)
  const [busy, setBusy] = useState(false)
  const [uncertain, setUncertain] = useState(() => requests.has(requestKey))

  const submit = async (): Promise<void> => {
    if (submitting.current) return
    submitting.current = true
    setBusy(true)
    const request = requests.get(requestKey) ?? { commandId: newCommandId() }
    requests.set(requestKey, request)
    try {
      request.response ??= client.request<StoredCommandResult>('agentRuns.continue', {
        commandId: request.commandId,
        command: { threadId, agentRunId }
      })
      const result = await request.response
      if (requests.get(requestKey) === request) requests.delete(requestKey)
      setUncertain(false)
      if (result.status === 'rejected') onError(uiAttribute('当前执行无法继续，请刷新后查看。'))
      else if (result.status === 'applied') onApplied?.()
    } catch {
      request.response = undefined
      // Transport failure is not proof of rejection. The next click reconciles
      // this exact authorization; it must not create a second request.
      setUncertain(true)
      onError(uiAttribute(appearance !== 'icon' ? '连接暂时不可用，请稍后重试。' : '未确认提交结果，请再次点击核对。'))
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  const iconOnly = appearance === 'icon'
  const retry = appearance === 'retry' || (iconOnly && failed)
  const action = retry ? '重试' : iconOnly ? '继续执行' : '继续'
  const label = uiAttribute(iconOnly && busy ? '正在提交' : iconOnly && uncertain ? '确认提交结果' : action)
  const refreshIcon = retry || (iconOnly && (busy || uncertain))
  return <button className={iconOnly ? 'execution-continue' : 'run-presence-resume'} type="button" title={label}
    aria-label={label} aria-busy={busy || undefined} disabled={busy}
    onClick={() => void submit()}>
    {busy && !iconOnly ? <SpinnerGlyph /> : refreshIcon ? <DialogControlIcon name="refresh" />
      : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="m8 5 11 7-11 7Z" /></svg>}
    {!iconOnly && <span>{label}</span>}
  </button>
}

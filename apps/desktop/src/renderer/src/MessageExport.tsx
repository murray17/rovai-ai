import { BusyLabel } from './BusyLabel'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import type { ThreadMessageView } from '@contracts'
import { AppDialogBody, AppDialogContent, AppDialogFooter, AppDialogHeader } from './AppDialog'
import { useImagePreviewSession, useThreadClient } from './camp-client'
import { acquireExportImage, type GalleryImage } from './ImageGallery'
import { CurrentUserAvatar } from './CurrentUserProfile'
import { MemberAvatar } from './MemberAvatar'
import { UiText, uiAttribute } from './interface-language'
import { writeClipboardPNG, writeClipboardText } from './clipboard'
import { CopyIcon } from './CopyIcon'
import { formatByteSize } from './ui-model'
import { AgentArtifactIcon, classifyAttachmentDisplay } from './attachment-presentation'
import { MessageExportContext } from './message-export-context'
import { PUBLIC_MESSAGE_GROUP_HEIGHT } from './public-message-grouping'
import {
  defaultMessageExportOptions, defaultMessageExportTitle, downloadMessageExport, exportableMessages, exportDocumentPNG,
  exportEntryShowsTime, exportFilename, MessageExportError, messageExportMarkdown, snapshotExportDocument, standaloneExportHTML, toggleExportSelection,
  type MessageExportEntry, type MessageExportFormat, type MessageExportOptions
} from './message-export'
import './message-export.css'

export function ExportGlyph(): React.JSX.Element {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M5 15v5h14v-5" /></svg>
}
export function MessageSelectGlyph(): React.JSX.Element {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M13 5h8M13 12h8M13 19h8m-18-2 2 2 4-4M3 7l2 2 4-4" /></svg>
}
export function MessageSelectButton({ onSelect }: { onSelect(): void }): React.JSX.Element {
  return <button className="message-select-button" type="button" title={uiAttribute('多选消息')} aria-label={uiAttribute('多选消息')} onClick={onSelect}>
    <MessageSelectGlyph />
  </button>
}
export function useMessageExport(threadId: string, messages: readonly ThreadMessageView[]) {
  const eligible = useMemo(() => exportableMessages(messages), [messages])
  const [state, setState] = useState<{ threadId: string; ids: Set<string>; anchor: string | null; selecting: boolean }>({ threadId, ids: new Set(), anchor: null, selecting: false })
  const [preview, setPreview] = useState<{ threadId: string; entries: MessageExportEntry[] } | null>(null)
  const selectionTrigger = useRef<HTMLElement | null>(null)
  useEffect(() => {
    setState(s => s.threadId === threadId ? s : { threadId, ids: new Set(), anchor: null, selecting: false })
    setPreview(p => p?.threadId === threadId ? p : null)
  }, [threadId])
  const selecting = state.threadId === threadId && state.selecting
  const selected = new Set(eligible.filter(m => state.threadId === threadId && state.ids.has(m.id)).map(m => m.id))
  const cancel = () => {
    setState({ threadId, ids: new Set(), anchor: null, selecting: false })
    requestAnimationFrame(() => { if (selectionTrigger.current?.isConnected) selectionTrigger.current.focus() })
  }
  useEffect(() => {
    if (selecting) document.querySelector<HTMLInputElement>('.message-export-check input:checked, .message-export-check input')?.focus()
  }, [selecting])
  useEffect(() => {
    if (!selecting || preview?.threadId === threadId) return
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('[role="dialog"][data-state="open"]')) { event.preventDefault(); cancel() }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [selecting, threadId, preview])
  return { eligible, selected, selecting, entries: preview?.threadId === threadId ? preview.entries : null, cancel,
    start: (id?: string) => {
      selectionTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      window.getSelection()?.removeAllRanges()
      setState({ threadId, ids: new Set(id ? [id] : []), anchor: id ?? null, selecting: true })
    },
    toggle: (id: string, range: boolean) => setState(s => ({ threadId, ids: toggleExportSelection(selected, eligible, id, s.threadId === threadId ? s.anchor : null, range), anchor: id, selecting: true })),
    all: () => setState({ threadId, ids: selected.size === eligible.length ? new Set() : new Set(eligible.map(m => m.id)), anchor: null, selecting: true }),
    clear: () => setState({ threadId, ids: new Set(), anchor: null, selecting: true }),
    open: (entries: MessageExportEntry[]) => { if (entries.length) setPreview({ threadId, entries }) },
    close: () => setPreview(null)
  }
}
export function MessageSelectionDock({ selection, onExport }: { selection: ReturnType<typeof useMessageExport>; onExport(): void }): React.JSX.Element | null {
  if (!selection.selecting) return null
  return <div className="message-selection-dock" role="region" aria-label={uiAttribute('多选消息操作')}>
    <div className="message-selection-dock-inner">
      <strong aria-live="polite">{uiAttribute('已选 {0} 条', String(selection.selected.size))}</strong>
      <div className="message-selection-actions"><button type="button" onClick={selection.all}>{selection.selected.size === selection.eligible.length ? uiAttribute('取消全选') : uiAttribute('全选已加载')}</button>
        <button type="button" onClick={selection.clear} disabled={!selection.selected.size}><UiText zh="清空" /></button>
        <span className="message-selection-spacer" /><button type="button" onClick={selection.cancel}><UiText zh="取消" /></button>
        <button className="primary-button" type="button" disabled={!selection.selected.size} onClick={onExport}><ExportGlyph /><UiText zh="导出" /></button>
      </div>
    </div>
  </div>
}
function ExportAttachment({ threadId, message, attachment, runtime = false }: {
  runtime?: boolean; threadId: string; message: ThreadMessageView; attachment: ThreadMessageView['attachments'][number]
}): React.JSX.Element {
  const client = useThreadClient(), [image, setImage] = useState<string | null>(null), [pending, setPending] = useState(attachment.previewKind === 'image')
  const reuseUserPreview = !runtime && (message.authorType === 'user' || message.authorType === 'external_principal')
  useEffect(() => {
    if (attachment.previewKind !== 'image') return
    let active = true
    let release: (() => void) | undefined
    const source: GalleryImage = runtime
      ? { kind: 'runtime', threadId, image: { id: attachment.id, displayName: attachment.displayName, mediaType: attachment.mediaType ?? 'image/png', byteSize: attachment.byteSize ?? 0 } }
      : { kind: 'attachment', threadId, locator: { owner: 'message', threadId, messageId: message.id, attachmentRefId: attachment.id }, image: attachment }
    void acquireExportImage(source, client, reuseUserPreview).then(preview => {
      if (!preview) return
      if (!active) { preview.release(); return }
      release = preview.release
      setImage(preview.url)
    }).catch(() => undefined).finally(() => { if (active) setPending(false) })
    return () => { active = false; release?.() }
  }, [client, threadId, message.id, attachment.id, attachment.previewKind, runtime, reuseUserPreview])
  return <div className="message-export-attachment" data-export-pending={pending}>
    {image ? <img className="message-export-image" src={image} alt={attachment.displayName} onError={() => setImage(null)} />
      : <AgentArtifactIcon type={classifyAttachmentDisplay(attachment).agentDisplayType} />}
    <span><strong>{attachment.displayName}</strong><small>{attachment.mediaType ?? attachment.kind}{attachment.byteSize !== null ? ' · ' + formatByteSize(attachment.byteSize) : ''}
      {attachment.previewKind === 'image' && !pending && !image && <> · <UiText zh="原图不可用" /></>}</small></span>
  </div>
}
export function MessageExportDialog({ threadId, title: sourceTitle, entries, renderBody, onClose, conversation }: {
  threadId: string; title: string; entries: MessageExportEntry[] | null
  renderBody(message: ThreadMessageView): ReactNode; onClose(): void
  conversation?: { status: 'loading' | 'ready' | 'error'; onRetry(): void }
}): React.JSX.Element {
  const imageSession = useImagePreviewSession()
  const [format, setFormat] = useState<MessageExportFormat>('html')
  const [settings, setSettings] = useState<Record<MessageExportFormat, MessageExportOptions>>(() => ({ html: defaultMessageExportOptions('html'), png: defaultMessageExportOptions('png'), markdown: defaultMessageExportOptions('markdown') }))
  const [customTitle, setCustomTitle] = useState<string | null>(null)
  const defaultTitle = defaultMessageExportTitle(sourceTitle, conversation ? 'conversation' : 'selected')
  const title = customTitle ?? defaultTitle
  const [renaming, setRenaming] = useState(false), [error, setError] = useState<string | null>(null)
  const [operation, setOperation] = useState<'copy' | 'download' | null>(null)
  const busy = operation === 'download'
  const [manualCopy, setManualCopy] = useState<string | null>(null), [zoom, setZoom] = useState<string | null>(null), [copied, setCopied] = useState(false)
  const trigger = useRef<HTMLElement | null>(null)
  const reader = useRef<HTMLElement>(null), controller = useRef<AbortController | null>(null), options = settings[format]
  const loading = conversation?.status === 'loading'
  const unavailable = !!conversation && (conversation.status !== 'ready' || !entries?.length)
  const [showSpinner, setShowSpinner] = useState(false)
  useEffect(() => {
    setShowSpinner(false)
    if (!loading) return
    const timer = setTimeout(() => setShowSpinner(true), 350)
    return () => clearTimeout(timer)
  }, [loading])
  const shortMessages = useExportMessageLayout(reader, conversation ? imageSession : null, entries, format, options)
  // Closing a selection preview keeps this component mounted. Invalidate both the
  // in-flight snapshot and its feedback whenever the visible export changes.
  useLayoutEffect(() => {
    setOperation(null); setCopied(false); setError(null); setManualCopy(null); setZoom(null)
    return () => { controller.current?.abort(); controller.current = null }
  }, [entries, conversation?.status, imageSession, format, options, title])
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1800)
    return () => window.clearTimeout(timer)
  }, [copied])
  useEffect(() => {
    reader.current?.querySelectorAll<HTMLElement>('button:not(.markdown-code-copy), a:not([href^="https://"]):not([href^="http://"])').forEach(node => { node.tabIndex = -1 })
  }, [entries, format, options, imageSession])
  const name = title.trim() || defaultTitle
  const markdown = entries ? messageExportMarkdown(name, entries, options) : ''
  const close = () => { if (!busy) onClose() }
  const perform = async (action: 'copy' | 'download') => {
    if (controller.current || unavailable || !entries?.length) return
    const doc = reader.current
    const control = new AbortController()
    controller.current = control
    const { signal } = control
    setOperation(action); setCopied(false); setError(null); setManualCopy(null)
    const render = async (): Promise<Blob> => {
      if (format === 'markdown') return new Blob([markdown], { type: 'text/markdown;charset=utf-8' })
      if (!doc) throw new Error('export_reader_unavailable')
      const snapshot = await snapshotExportDocument(doc, signal, format)
      signal.throwIfAborted()
      if (format === 'html') return new Blob([standaloneExportHTML(name, snapshot)], { type: 'text/html;charset=utf-8' })
      const png = await exportDocumentPNG(snapshot)
      signal.throwIfAborted()
      return png
    }
    try {
      if (action === 'download') {
        const blob = await render()
        if (!signal.aborted) downloadMessageExport(blob, exportFilename(name, format))
        return
      }
      if (format === 'png') await writeClipboardPNG(render)
      else if (!await writeClipboardText(markdown)) {
        if (!signal.aborted) { setManualCopy(markdown); setError(uiAttribute('复制失败，请手动复制。')) }
        return
      }
      if (!signal.aborted) setCopied(true)
    } catch (error) {
      if (!signal.aborted) {
        control.abort()
        setError(error instanceof MessageExportError ? error.message : action === 'copy'
          ? uiAttribute('未能复制图片，请重试或下载 PNG。') : uiAttribute('导出失败，请重试。'))
      }
    } finally {
      if (controller.current === control) {
        controller.current = null
        setOperation(null)
      }
    }
  }
  return <Dialog.Root key={imageSession} open={imageSession !== null && (!!conversation || entries !== null)} onOpenChange={open => { if (!open) close() }}><Dialog.Portal>
    <Dialog.Overlay className="dialog-overlay app-dialog-overlay" />
    <AppDialogContent className="message-export-dialog" width="wide"
      onOpenAutoFocus={() => {
        trigger.current = conversation
          ? [...document.querySelectorAll<HTMLElement>(`[data-thread-id="${CSS.escape(threadId)}"] .camp-nav-open`)].find(node => node.getClientRects().length > 0) ?? null
          : document.activeElement instanceof HTMLElement ? document.activeElement : null
      }}
      onCloseAutoFocus={event => { event.preventDefault(); const element = trigger.current; requestAnimationFrame(() => { if (element?.isConnected) element.focus() }) }}
      onEscapeKeyDown={event => { if (busy || zoom) { event.preventDefault(); if (zoom) setZoom(null) } }} onInteractOutside={event => { if (busy) event.preventDefault() }}>
      <AppDialogHeader title={uiAttribute('导出预览')} description={uiAttribute('预览并导出选中的消息')} hideDescription closeDisabled={busy} />
      <AppDialogBody className="message-export-body">
        <div className="message-export-title-row">{renaming ? <input autoFocus value={title} maxLength={100} aria-label={uiAttribute('导出标题')} disabled={busy} onChange={e => setCustomTitle(e.target.value)} onBlur={() => setRenaming(false)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); setRenaming(false) } }} />
          : <button type="button" className="message-export-title" aria-label={uiAttribute('修改导出标题')} disabled={busy} onClick={() => setRenaming(true)}><span>{name}</span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="m15 4 5 5M4 20l5-1L20 8a2 2 0 0 0-5-5L4 15z" /></svg></button>}</div>
        <div className="message-export-formats" role="group" aria-label={uiAttribute('导出格式')}>
          {(['png', 'html', 'markdown'] as const).map(f => <button key={f} type="button" aria-pressed={f === format} disabled={busy} onClick={() => setFormat(f)}>{f === 'png' ? uiAttribute('图片 PNG') : f === 'html' ? uiAttribute('网页 HTML') : 'Markdown'}</button>)}
        </div>
        <div className="message-export-options" role="group" aria-label={uiAttribute('包含信息')}>
          {(['avatars', 'authors', 'times', 'recipients'] as const).filter(k => !(k === 'avatars' && format === 'markdown')).map(k => <label key={k}><input type="checkbox" checked={options[k]} disabled={busy} onChange={e => setSettings(s => ({ ...s, [format]: { ...s[format], [k]: e.target.checked } }))} />{uiAttribute({ avatars: '头像', authors: '作者', times: '时间', recipients: '发送对象' }[k])}</label>)}
        </div>
        <div className="message-export-preview" tabIndex={0} aria-label={uiAttribute('导出内容预览')} aria-busy={loading || undefined}>
          {unavailable ? <div className="message-export-read-state">
            {loading ? showSpinner && <span className="message-export-read-spinner" role="progressbar" aria-label={uiAttribute('读取会话历史')} />
              : conversation?.status === 'error' ? <><p role="alert"><UiText zh="无法读取会话，请重试。" /></p><button type="button" className="quiet-button" onClick={conversation.onRetry}><UiText zh="重试" /></button></>
                : <p role="status"><UiText zh="没有可导出的消息" /></p>}
          </div> : format === 'markdown' ? <pre className="message-export-markdown">{markdown}</pre> : <MessageExportContext.Provider value={true}>
            <article ref={reader} className="message-export-document" data-export-format={format}><h2>{name}</h2>
              {entries?.map((e, index) => <section className={`message-export-entry${e.message.authorType === 'agent' ? '' : ' is-user'}${options.avatars ? ' has-avatar' : ''}`} key={e.message.id} data-export-message-id={e.message.id}>
                {options.avatars && (e.message.authorType === 'user'
                  ? <CurrentUserAvatar profile={{ displayName: e.author, avatarDataUrl: e.avatarDataUrl ?? null }} className="local-message-avatar" />
                  : <MemberAvatar agentId={e.message.authorId} avatarRef={e.avatarRef} displayName={e.author} size="list" decorative />)}
                <div className="message-export-stack"><div className="message-export-meta">{options.authors && <strong>{e.author}</strong>}{options.times && (exportEntryShowsTime(e, entries[index + 1]) || (!!conversation && !shortMessages.has(e.message.id))) && <time>{new Date(e.message.createdAt).toLocaleString()}</time>}</div>
                  <div className="message-export-bubble" onClickCapture={event => {
                    const target = event.target as Element
                    if (format !== 'html' || (!target.closest('.markdown-code-copy') && !target.closest('a[href^="https://"],a[href^="http://"]'))) { event.preventDefault(); event.stopPropagation() }
                  }}>
                    {e.reply && <blockquote>{e.reply}</blockquote>}{renderBody(e.message)}
                  </div>
                  {e.message.attachments.map(a => <div key={a.id} onClick={event => { const im = (event.target as Element).closest('img'); if (im && format === 'html') setZoom(im.src) }}><ExportAttachment threadId={threadId} message={e.message} attachment={a} /></div>)}
                  {e.runtimeImages?.map(a => <div key={a.id} onClick={event => { const im = (event.target as Element).closest('img'); if (im && format === 'html') setZoom(im.src) }}><ExportAttachment runtime threadId={threadId} message={e.message} attachment={{ ...a, kind: 'file', fileCount: null, availability: 'available', previewKind: 'image' }} /></div>)}
                  {options.recipients && e.recipients.length > 0 && <div className="message-export-recipients"><UiText zh="发送给" /> {e.recipients.map(n => '@' + n).join('、')}</div>}
                </div>
              </section>)}
            </article>
          </MessageExportContext.Provider>}
        </div>
        {manualCopy && <textarea className="message-export-manual-copy" readOnly value={manualCopy} onFocus={e => e.currentTarget.select()} aria-label={uiAttribute('请选择并复制文本')} />}
        {error && <p className="message-export-error" role="alert">{error}</p>}
      </AppDialogBody>
      <AppDialogFooter leading={<button type="button" className="quiet-button" disabled={busy} onClick={close}><UiText zh={conversation ? '关闭' : '返回调整'} /></button>}>
        <button type="button" className="quiet-button message-export-copy" disabled={!!operation || unavailable}
          aria-busy={operation === 'copy'} onClick={() => void perform('copy')}>
          <BusyLabel busy={operation === 'copy'}><CopyIcon copied={copied} />
            {copied ? uiAttribute('已复制') : format === 'png' ? uiAttribute('复制图片') : uiAttribute('复制文本')}
          </BusyLabel>
        </button>
        <button type="button" className="primary-button" disabled={!!operation || unavailable} aria-busy={busy} onClick={() => void perform('download')}>
          <BusyLabel busy={busy}><ExportGlyph />{uiAttribute('下载 {0}', format === 'markdown' ? 'Markdown' : format.toUpperCase())}</BusyLabel>
        </button>
      </AppDialogFooter>
      <Dialog.Root open={zoom !== null} onOpenChange={open => { if (!open) setZoom(null) }}><Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay app-dialog-overlay" />
        <Dialog.Content className="message-export-zoom" aria-describedby={undefined}>
          <Dialog.Title className="sr-only"><UiText zh="放大图片" /></Dialog.Title>
          <Dialog.Close asChild><button type="button" aria-label={uiAttribute('关闭图片')}><img src={zoom ?? undefined} alt={uiAttribute('放大图片')} /></button></Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal></Dialog.Root>
    </AppDialogContent>
  </Dialog.Portal></Dialog.Root>
}

/** Complete exports have no browsing DOM. Measure their content using the shared grouping height rule. */
function useExportMessageLayout(reader: RefObject<HTMLElement | null>, imageSession: number | null, entries: MessageExportEntry[] | null,
  format: MessageExportFormat, options: MessageExportOptions): ReadonlySet<string> {
  const [short, setShort] = useState<Set<string>>(() => new Set())
  useLayoutEffect(() => {
    const root = reader.current
    if (imageSession === null || !root) return
    let active = true
    const measure = () => {
      if (!active) return
      const next = new Set<string>()
      root.querySelectorAll<HTMLElement>('[data-export-message-id]').forEach(entry => {
        const bubble = entry.querySelector('.message-export-bubble'), stack = entry.querySelector('.message-export-stack')
        if (!bubble || !stack || entry.querySelector('[data-export-pending="true"]') || [...entry.querySelectorAll('img')].some(img => !img.complete)) return
        if (stack.getBoundingClientRect().bottom - bubble.getBoundingClientRect().top < PUBLIC_MESSAGE_GROUP_HEIGHT) next.add(entry.dataset.exportMessageId!)
      })
      setShort(previous => previous.size === next.size && [...next].every(id => previous.has(id)) ? previous : next)
    }
    const resize = new ResizeObserver(measure)
    root.querySelectorAll('.message-export-stack').forEach(node => resize.observe(node))
    root.addEventListener('load', measure, true); root.addEventListener('error', measure, true)
    void document.fonts.ready.then(measure)
    measure()
    return () => { active = false; resize.disconnect(); root.removeEventListener('load', measure, true); root.removeEventListener('error', measure, true) }
  }, [reader, imageSession, entries, format, options])
  return short
}

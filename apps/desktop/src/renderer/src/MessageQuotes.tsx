import { BusyLabel } from './BusyLabel'
import { useEffect, useId, useLayoutEffect, useRef, useState, type JSX, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import * as Popover from '@radix-ui/react-popover'
import type { MessageQuoteSelection, MessageQuoteSnapshot } from '@contracts'
import { shouldSendComposerKey } from '../../shared/shortcuts'
import { readMessageQuoteSelection } from './message-quote-selection'
import type { QuoteEditor } from './quote-notes'
import { readErrorMessage } from './error-message'
import { UiText, uiAttribute } from './interface-language'

export function quoteErrorMessage(error: unknown): string {
  const text = readErrorMessage(error)
  if (text.includes('limit_exceeded')) return uiAttribute("选文与批注合计最多 12,000 字，请缩短内容。")
  if (text.includes('source_unavailable') || text.includes('owner_mismatch')) return uiAttribute("原消息暂不可用，已保留已有引用。")
  if (text.includes('question_required')) return uiAttribute("请填写问题或添加批注。")
  if (text.includes('draft_changed')) return uiAttribute("草稿已更新，请重试；已有问题和引用已保留。")
  return uiAttribute("引用操作未完成，请重试。")
}
function QuoteGlyph(): JSX.Element {
  return <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
    <path d="M6.8 5.6c0-1.4-.9-2.3-2.2-2.3s-2.3.9-2.3 2.3.9 2.2 2.2 2.2h.3C4.6 9.3 3.8 10.1 2.5 10.7v1.5c2.7-1 4.3-3.2 4.3-6.6Zm7 0c0-1.4-.9-2.3-2.2-2.3s-2.3.9-2.3 2.3.9 2.2 2.2 2.2h.3c-.2 1.5-1 2.3-2.3 2.9v1.5c2.7-1 4.3-3.2 4.3-6.6Z" />
  </svg>
}
function ExpandGlyph(): JSX.Element {
  return <svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m5.5 6.5 2.5 2.5 2.5-2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
}

function sendShortcut(platform: NodeJS.Platform): string {
  return platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter'
}

function noteKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>, editor: QuoteEditor, id: string, close: () => void): void {
  event.stopPropagation()
  const key = event.nativeEvent
  if (key.isComposing || key.keyCode === 229 || key.key !== 'Enter' || key.shiftKey) return
  event.preventDefault()
  if (!key.repeat) editor.finish(id, shouldSendComposerKey(key, editor.platform, 'primary-enter'), close)
}

function NoteConfirm({ editor, disabled, onConfirm }: {
  editor: QuoteEditor
  disabled: boolean
  onConfirm(send: boolean): void
}): JSX.Element {
  const id = useId()
  const mac = editor.platform === 'darwin'
  const [held, setHeld] = useState(false)
  useEffect(() => {
    const update = (event: KeyboardEvent): void => setHeld(!event.altKey && !event.shiftKey &&
      (mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey))
    const reset = (): void => setHeld(false)
    window.addEventListener('keydown', update, true)
    window.addEventListener('keyup', update, true)
    window.addEventListener('blur', reset)
    return () => {
      window.removeEventListener('keydown', update, true)
      window.removeEventListener('keyup', update, true)
      window.removeEventListener('blur', reset)
    }
  }, [mac])
  const send = held && editor.canSend
  return <>
    <button type="button" className={send ? 'message-quote-note-confirm will-send' : 'message-quote-note-confirm'}
      disabled={disabled} aria-label={send ? uiAttribute('发送') : uiAttribute('添加')}
      aria-keyshortcuts={send ? sendShortcut(editor.platform) : 'Enter'} aria-describedby={id}
      onPointerDown={event => event.preventDefault()} onClick={() => onConfirm(send)}>
      {send
        ? <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M10 15.5v-11M5.5 9 10 4.5 14.5 9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
        : <svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m3.5 8.3 3 3 6-6.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>}
    </button>
    <div id={id} role="tooltip" className="message-quote-shortcuts">
      <span><UiText zh="添加" /><kbd>{mac ? '↵' : 'Enter'}</kbd></span>
      <span aria-disabled={!editor.canSend}><UiText zh="发送" /><kbd>{mac ? '⌘ ↵' : 'Ctrl + Enter'}</kbd></span>
    </div>
  </>
}

type QuoteProps = {
  editor?: QuoteEditor
  quotes: MessageQuoteSnapshot[]
  onReveal(quote: MessageQuoteSnapshot): void | Promise<void>
  onRemove?(id: string): Promise<unknown>
  disabled?: boolean
  history?: boolean
}

export function MessageQuotes({ quotes, editor, onReveal, onRemove, disabled = false, history = false }: QuoteProps): JSX.Element | null {
  const notes = editor?.notes
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const bubble = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const suppressFocusOpen = useRef(false)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const cancelTimer = (): void => { clearTimeout(timer.current) }
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (!quotes.length) { clearTimeout(timer.current); setOpen(false); setError(null) }
  }, [quotes.length])
  const close = (): void => { cancelTimer(); setOpen(false) }
  const leave = (): void => {
    cancelTimer()
    timer.current = setTimeout(() => {
      if (!bubble.current?.contains(document.activeElement)) setOpen(false)
    }, 220)
  }
  const blur = (next: EventTarget | null): void => {
    if (!(next instanceof Node) || (!trigger.current?.contains(next) && !bubble.current?.contains(next))) leave()
  }
  const escape = (): void => {
    close()
    suppressFocusOpen.current = document.activeElement !== trigger.current
    trigger.current?.focus({ preventScroll: true })
  }
  const enterRows = (): void => {
    cancelTimer(); setOpen(true)
    requestAnimationFrame(() => requestAnimationFrame(() => bubble.current?.querySelector<HTMLButtonElement>('.message-quote-jump')?.focus()))
  }
  const remove = async (ids: string[], retainFocus: boolean): Promise<void> => {
    if (!onRemove || disabled || busy) return
    setBusy(true); setError(null)
    try {
      // Each removal uses the revision returned by the preceding one. The
      // keyed trigger is detached if the user switches drafts during the batch.
      for (const id of ids) {
        if (!trigger.current) return
        await onRemove(id)
        notes?.cancel(id)
      }
      if (ids.length === quotes.length) {
        close()
        requestAnimationFrame(() => editor?.focus())
      } else if (retainFocus) {
        const index = quotes.findIndex(quote => quote.quoteId === ids[0])
        requestAnimationFrame(() => {
          const rows = bubble.current?.querySelectorAll<HTMLButtonElement>('.message-quote-jump')
          if (rows?.length) rows[Math.min(index, rows.length - 1)]?.focus()
        })
      }
    } catch (nextError) { setError(quoteErrorMessage(nextError)) }
    finally { setBusy(false) }
  }
  const reveal = async (quote: MessageQuoteSnapshot): Promise<void> => {
    setError(null)
    try { await onReveal(quote); close() }
    catch { setError(uiAttribute('原消息暂不可用，已保留引用选文。')) }
  }
  if (!quotes.length) return null
  const names = [...new Set(quotes.map(quote => quote.authorAtCapture?.displayName).filter(Boolean))]
  const authors = names.join('、')
  const removeAll = onRemove && quotes.length > 1
  return <div className={`message-quotes${history ? ' is-history' : ''}`} data-quote-exclude>
    <Popover.Root open={open} onOpenChange={(next) => { cancelTimer(); setOpen(next) }} modal={false}>
      <div className="message-quotes-row" aria-label={uiAttribute("已引用 {0} 段", String(quotes.length))}>
        <Popover.Anchor asChild><button
          ref={trigger} type="button" className="message-quotes-trigger"
          onPointerEnter={(event) => {
            if (event.pointerType === 'touch') return
            cancelTimer(); timer.current = setTimeout(() => setOpen(true), 160)
          }}
          onPointerLeave={leave}
          onFocus={() => { if (suppressFocusOpen.current) suppressFocusOpen.current = false; else { cancelTimer(); setOpen(true) } }}
          onBlur={(event) => blur(event.relatedTarget)}
          onClick={() => { cancelTimer(); setOpen(true) }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') { event.preventDefault(); escape() }
            if (event.key === 'ArrowDown' || (event.key === 'Tab' && !event.shiftKey && open)) { event.preventDefault(); enterRows() }
          }}
          aria-label={authors ? uiAttribute("{0} {1} 段引用，来自{2}", String(history ? uiAttribute("查看") : uiAttribute("管理")), String(quotes.length), String(authors)) : uiAttribute("引用 · {0} 段", String(quotes.length))}
          aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined}
        >
          <QuoteGlyph /><span className="message-quotes-label"><UiText zh={"引用 "} />{quotes.length}<UiText zh={" 段"} /></span>
          {authors && <span className="message-quotes-authors">{authors}</span>}<ExpandGlyph />
        </button></Popover.Anchor>
      </div>
      <Popover.Portal>
        <Popover.Content ref={bubble} id={id} className="message-quotes-popover" side="top" align={history ? 'end' : 'start'} sideOffset={7} collisionPadding={12}
          aria-label={uiAttribute("引用 · {0} 段", String(quotes.length))} data-quote-exclude
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onInteractOutside={(event) => {
            const target = event.detail.originalEvent.target
            if (target instanceof Node && trigger.current?.contains(target)) event.preventDefault()
          }}
          onEscapeKeyDown={(event) => {
            event.preventDefault()
            if (event.isComposing || event.keyCode === 229) return
            const input = event.target instanceof HTMLTextAreaElement ? event.target : document.activeElement
            const id = input instanceof HTMLTextAreaElement ? input.dataset.quoteId : undefined
            if (id && editor) {
              editor.notes.cancel(id)
              close()
              editor.focus()
            } else escape()
          }}
          onPointerEnter={cancelTimer} onPointerLeave={leave} onFocusCapture={cancelTimer}
          onBlur={(event) => blur(event.relatedTarget)}
        >
          <div className="message-quotes-popover-body">
            {quotes.map((quote, index) => <div className="message-quote-entry" key={quote.quoteId}>
              <div className="message-quote-entry-main">
                <button type="button" className="message-quote-jump" aria-disabled={!quote.source} onClick={(event) => {
                  if (!quote.source) return
                  const selection = window.getSelection()
                  if (selection && !selection.isCollapsed && event.currentTarget.contains(selection.anchorNode)) return
                  void reveal(quote)
                }} aria-label={quote.source && quote.authorAtCapture ? uiAttribute("定位第 {0} 段引用，来自{1}", String(index + 1), String(quote.authorAtCapture?.displayName ?? '')) : uiAttribute("第 {0} 段引用", String(index + 1))}>
                  <span className="message-quote-entry-number" aria-hidden="true">{index + 1}.</span>
                  <span className="message-quote-full-text">{names.length > 1 && quote.authorAtCapture &&
                    <strong>{quote.authorAtCapture.displayName}{uiAttribute('：')}</strong>}{quote.text}</span>
                </button>
                {history && quote.userNote && <p className="message-quote-note-text">{quote.userNote}</p>}
                {editor && <textarea className="message-quote-note-input" data-quote-id={quote.quoteId}
                  aria-label={uiAttribute('第 {0} 段批注', String(index + 1))} placeholder={uiAttribute('添加批注')}
                  rows={1} disabled={disabled || busy} value={editor.notes.effective(quote)}
                  onChange={event => editor.notes.change(quote.quoteId, event.currentTarget.value)}
                  onBlur={() => { void editor.blur(quote.quoteId).catch(() => undefined) }}
                  aria-keyshortcuts={sendShortcut(editor.platform)}
                  onKeyDown={event => noteKeyDown(event, editor, quote.quoteId, close)} />}
              </div>
              {onRemove && <button type="button" className="message-quote-remove" disabled={disabled || busy}
                onClick={event => void remove([quote.quoteId], event.detail === 0)} aria-label={uiAttribute("移除第 {0} 段引用", String(index + 1))}>
                <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" aria-hidden="true"><path d="m3 3 6 6M9 3 3 9" /></svg>
              </button>}
            </div>)}
          </div>
          {(error || removeAll) && <div className="message-quotes-popover-footer">
            {error && <p role="alert">{error}</p>}
            {removeAll && <button type="button" className="message-quotes-remove-all" disabled={disabled || busy}
              onClick={() => void remove(quotes.map(quote => quote.quoteId), false)}><UiText zh="移除全部" /></button>}
          </div>}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
    {notes?.error && <div className="message-quote-error" role="alert">{quoteErrorMessage(notes.error)}</div>}
    {error && !open && <div className="message-quote-error" role="alert">{error}</div>}
  </div>
}

type Candidate = NonNullable<ReturnType<typeof readMessageQuoteSelection>>
export function MessageQuoteSelectionToolbar({ ownerKey, messages, disabled, onAdd, editor: noteEditor }: {
  editor: QuoteEditor
  ownerKey: string
  messages: { id: string; body: string; authorType: string }[]
  disabled: boolean
  onAdd(selection: MessageQuoteSelection): Promise<void | string | undefined>
}): JSX.Element | null {
  const { notes } = noteEditor
  const [candidate, setCandidate] = useState<Candidate | null>(null)
  const [position, setPosition] = useState({ x: 0, y: 0 })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const latest = useRef({ messages, onAdd, disabled })
  latest.current = { messages, onAdd, disabled }
  const dismissed = useRef<Range | null>(null)
  const [editor, setEditor] = useState<{ id: string; range: Range; owner: string } | null>(null)
  const [multiline, setMultiline] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const editingCurrentQuote = editor && editor.owner === ownerKey && notes.has(editor.id)
  useLayoutEffect(() => {
    if (!editor) return
    if (!editingCurrentQuote) { setEditor(null); return }
    const highlight = typeof Highlight !== 'undefined' && CSS.highlights
      ? new Highlight(editor.range) : null
    if (highlight) CSS.highlights.set('rovai-quote-note', highlight)
    window.getSelection()?.removeAllRanges()
    panel.current?.querySelector('textarea')?.focus({ preventScroll: true })
    const place = (): void => {
      const node = panel.current
      if (!node) return
      const viewport = window.visualViewport
      const width = viewport?.width ?? window.innerWidth
      const height = viewport?.height ?? window.innerHeight
      const top = viewport?.offsetTop ?? 0
      const left = viewport?.offsetLeft ?? 0
      const rect = editor.range.getBoundingClientRect()
      const anchor = rect.width ? rect.bottom + 7 : position.y
      const x = Math.max(left + 8, Math.min(left + width - node.offsetWidth - 8, position.x - 34))
      const y = Math.max(top + 8, Math.min(top + height - node.offsetHeight - 8, anchor))
      node.style.left = `${x}px`
      node.style.top = `${y}px`
      const tip = node.querySelector<HTMLElement>('.message-quote-shortcuts')
      const button = node.querySelector<HTMLElement>('.message-quote-note-confirm')
      if (tip && button) {
        const center = button.offsetLeft + button.offsetWidth / 2
        tip.style.left = `${Math.min(center - tip.offsetWidth / 2, left + width - x - tip.offsetWidth - 8)}px`
        tip.style.top = `${y + node.offsetHeight + tip.offsetHeight + 15 <= top + height ? node.offsetHeight + 7 : -tip.offsetHeight - 7}px`
      }
    }
    place()
    const resize = new ResizeObserver(place)
    if (panel.current) resize.observe(panel.current)
    window.visualViewport?.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      resize.disconnect()
      window.visualViewport?.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      if (highlight && CSS.highlights.get('rovai-quote-note') === highlight) CSS.highlights.delete('rovai-quote-note')
    }
  }, [editor, editingCurrentQuote, position])
  useEffect(() => {
    if (editor) return
    let dragging = false
    let frame = 0
    const same = (range: Range | null, other: Range): boolean => Boolean(range && range.startContainer === other.startContainer && range.startOffset === other.startOffset && range.endContainer === other.endContainer && range.endOffset === other.endOffset)
    const dismiss = (): void => {
      const selection = window.getSelection()
      dismissed.current = readMessageQuoteSelection(selection, ownerKey, (id) => latest.current.messages.find((message) => message.id === id))?.range
        ?? (selection?.rangeCount === 1 ? selection.getRangeAt(0).cloneRange() : null)
      setCandidate(null); setError(null)
    }
    const update = (): void => {
      window.cancelAnimationFrame(frame)
      frame = window.requestAnimationFrame(() => {
        if (dragging || latest.current.disabled) { setCandidate(null); return }
        const next = readMessageQuoteSelection(window.getSelection(), ownerKey, (id) => latest.current.messages.find((message) => message.id === id))
        if (!next || same(dismissed.current, next.range)) { setCandidate(null); return }
        // A native block selection can append a zero-area caret rect at the message boundary.
        const rect = [...next.range.getClientRects()].filter(({ width, height }) => width > 0 && height > 0).at(-1)
          ?? next.range.getBoundingClientRect()
        const viewport = next.root.closest('.conversation-timeline, .single-chat-viewport')?.getBoundingClientRect()
        if (!rect.width || rect.bottom < Math.max(0, viewport?.top ?? 0) || rect.top > Math.min(window.innerHeight, viewport?.bottom ?? window.innerHeight)) { setCandidate(null); return }
        setPosition({ x: Math.max(8, Math.min(window.innerWidth - 100, rect.right - 50)), y: Math.max(8, Math.min(window.innerHeight - 44, rect.bottom + 7)) })
        setCandidate(next); setError(null)
      })
    }
    const down = (event: PointerEvent): void => {
      const target = event.target instanceof Element ? event.target : null
      if (target?.closest('.message-quote-selection-toolbar')) return
      const root = target?.closest<HTMLElement>('[data-message-quote-body]')
      if (root?.dataset.quoteOwner === ownerKey && !target?.closest('button, input, textarea, [data-quote-exclude]')) {
        dragging = true; dismissed.current = null; setCandidate(null); setError(null)
      } else dismiss()
    }
    const up = (): void => { if (dragging) { dragging = false; update() } }
    const key = (event: KeyboardEvent): void => { if (event.key === 'Escape') dismiss() }
    const focus = (event: FocusEvent): void => { if (!(event.target instanceof Element) || !event.target.closest('.message-quote-selection-toolbar')) dismiss() }
    document.addEventListener('selectionchange', update)
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('pointerup', up, true)
    document.addEventListener('copy', dismiss, true)
    document.addEventListener('contextmenu', dismiss, true)
    document.addEventListener('focusin', focus, true)
    document.addEventListener('keydown', key, true)
    document.addEventListener('scroll', update, true)
    window.addEventListener('blur', dismiss)
    window.addEventListener('rovai-dismiss-message-quote', dismiss)
    return () => {
      window.cancelAnimationFrame(frame)
      document.removeEventListener('selectionchange', update)
      document.removeEventListener('pointerdown', down, true)
      document.removeEventListener('pointerup', up, true)
      document.removeEventListener('copy', dismiss, true)
      document.removeEventListener('contextmenu', dismiss, true)
      document.removeEventListener('focusin', focus, true)
      document.removeEventListener('keydown', key, true)
      document.removeEventListener('scroll', update, true)
      window.removeEventListener('blur', dismiss)
      window.removeEventListener('rovai-dismiss-message-quote', dismiss)
      setCandidate(null); dismissed.current = null
    }
  }, [ownerKey, editor])
  if (editor && editingCurrentQuote) {
    const close = (): void => setEditor(current => current === editor ? null : current)
    return createPortal(<div ref={panel} className="message-quote-selection-toolbar" data-quote-exclude
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          void noteEditor.blur(editor.id).then(() => {
            if (!notes.dirty(editor.id) && !panel.current?.contains(document.activeElement)) close()
          }, () => undefined)
        }
      }}>
      <div className={multiline ? 'message-quote-note-pill is-multiline' : 'message-quote-note-pill'}>
        <textarea aria-label={uiAttribute('批注')} placeholder={uiAttribute('添加批注')} rows={1}
          aria-keyshortcuts={sendShortcut(noteEditor.platform)}
          value={notes.value(editor.id)} readOnly={disabled}
          onChange={event => {
            const value = event.currentTarget.value
            notes.change(editor.id, value)
            setMultiline(Boolean(value) && (multiline || value.includes('\n') || event.currentTarget.scrollHeight > 34))
          }}
          onKeyDown={event => {
            if (event.key === 'Escape') {
              event.stopPropagation()
              if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
              event.preventDefault()
              notes.cancel(editor.id)
              close()
              noteEditor.focus()
            } else if (!disabled) noteKeyDown(event, noteEditor, editor.id, close)
          }} />
        <NoteConfirm editor={noteEditor} disabled={disabled} onConfirm={send => noteEditor.finish(editor.id, send, close)} />
      </div>
      {notes.error && <div className="message-quote-selection-error" role="alert">{quoteErrorMessage(notes.error)}</div>}
    </div>, document.body)
  }
  if (!candidate || disabled) return null
  return createPortal(<div className="message-quote-selection-toolbar" style={{ left: position.x, top: position.y }}>
    <button type="button" disabled={busy} aria-busy={busy} onPointerDown={(event) => event.preventDefault()} onClick={() => {
      if (busy || !candidate.root.isConnected || candidate.root.dataset.quoteOwner !== ownerKey) return
      setBusy(true); setError(null)
      const range = candidate.range.cloneRange()
      void latest.current.onAdd(candidate.selection).then((id) => {
        dismissed.current = range; setCandidate(null)
        if (id) {
          setMultiline(false)
          setEditor({ id, range, owner: ownerKey })
        }
      }).catch((nextError: unknown) => setError(quoteErrorMessage(nextError))).finally(() => setBusy(false))
    }}>
      <BusyLabel busy={busy}><QuoteGlyph />{uiAttribute("引用")}</BusyLabel>
    </button>
    {error && <div className="message-quote-selection-error" role="alert">{error}</div>}
  </div>, document.body)
}

import { useLayoutEffect, useMemo, useReducer, useRef } from 'react'
import type { MessageQuoteAction, MessageQuoteSnapshot } from '@contracts'
import type { ThreadClient } from './camp-client'

type NoteAction = Extract<MessageQuoteAction, { type: 'set_user_note' }>

export function normalizeUserNote(text: string): string {
  // Match Rust str::trim, including U+0085.
  const whitespace = /\p{White_Space}/u
  let start = 0
  let end = text.length
  while (start < end && whitespace.test(text[start])) start++
  while (end > start && whitespace.test(text[end - 1])) end--
  return text.slice(start, end)
}

export function quotesWithinLimit(quotes: MessageQuoteSnapshot[]): boolean {
  let size = 0
  for (const quote of quotes) {
    for (const text of [quote.text, quote.userNote ?? '']) {
      for (const _ of text) if (++size > 12_000) return false
    }
  }
  return true
}

export function checkedQuotes(quotes: MessageQuoteSnapshot[]): MessageQuoteSnapshot[] {
  if (!quotesWithinLimit(quotes)) throw new Error('quote.limit_exceeded')
  return quotes
}

export function updateUserNote(quotes: MessageQuoteSnapshot[], action: NoteAction): MessageQuoteSnapshot[] {
  const index = quotes.findIndex(q => q.quoteId === action.quoteId)
  if (index === -1) throw new Error('quote.not_found')
  const { userNote: previous, ...quote } = quotes[index]
  const userNote = normalizeUserNote(action.userNote)
  const next = [...quotes]
  next[index] = userNote ? { ...quote, version: 2, userNote } : { ...quote, version: 1 }
  return checkedQuotes(next)
}

type Edit = { value: string; saving?: Promise<void>; error?: Error }

// Both editors share the same unsaved text. Blur and submit can occur during the
// same click, so submit must be able to join an in-flight save synchronously.
export function useQuoteNotes(
  owner: string,
  quotes: MessageQuoteSnapshot[],
  mutate: (action: NoteAction) => Promise<unknown>
) {
  const edits = useMemo(() => new Map<string, Edit>(), [owner])
  const [, refresh] = useReducer((n: number) => n + 1, 0)
  function change(id: string, value: string): void {
    edits.set(id, { value })
    refresh()
  }
  function cancel(id: string): void {
    if (edits.delete(id)) refresh()
  }
  function save(id: string): Promise<void> {
    const edit = edits.get(id)
    if (!edit) return Promise.resolve()
    if (edit.saving) return edit.saving
    const userNote = normalizeUserNote(edit.value)
    edit.error = undefined
    edit.saving = mutate({ type: 'set_user_note', quoteId: id, userNote }).then(() => {
      if (edits.get(id) === edit) cancel(id)
    }).catch((error: unknown) => {
      edit.saving = undefined
      edit.error = error instanceof Error ? error : new Error('quote.save_failed')
      refresh()
      throw error
    })
    return edit.saving
  }
  const effective = (quote: MessageQuoteSnapshot): string =>
    edits.get(quote.quoteId)?.value ?? quote.userNote ?? ''
  return {
    owner, change, cancel, save, effective,
    has: (id: string) => quotes.some(q => q.quoteId === id),
    dirty: (id: string) => edits.has(id),
    value: (id: string) => edits.get(id)?.value ?? quotes.find(q => q.quoteId === id)?.userNote ?? '',
    error: quotes.map(q => edits.get(q.quoteId)?.error).find(Boolean),
    count: quotes.filter(q => normalizeUserNote(effective(q))).length,
    // Both the toolbar and the list render the failed edit with its retry hint.
    // A failed blur must not be retried implicitly by the same submit click.
    flush: async (): Promise<boolean> => {
      if (quotes.some(q => edits.get(q.quoteId)?.error)) return false
      try {
        await Promise.all(quotes.map(q => save(q.quoteId)))
        return !quotes.some(q => edits.has(q.quoteId))
      } catch {
        return false
      }
    }
  }
}

export type QuoteNotes = ReturnType<typeof useQuoteNotes>

type QuoteEditorOptions = {
  notes: QuoteNotes
  client: Pick<ThreadClient, 'platform'>
  onFocus(): void
  onSend?: () => void
}

// Both note inputs share one pending action. A save can outlive its editor,
// conversation or send eligibility (notably while a private draft is in flight).
export function useQuoteEditor(options: QuoteEditorOptions) {
  const current = useRef<QuoteEditorOptions | null>(null)
  const pending = useRef(0)
  useLayoutEffect(() => {
    current.current = options
    return () => { current.current = null }
  })
  const focus = (): void => {
    if (current.current?.notes.owner === options.notes.owner && !matchMedia('(pointer: coarse)').matches) {
      current.current.onFocus()
    }
  }
  const blur = (id: string): Promise<void> => {
    // Returning to this input before a slow save resolves must not revive a send.
    pending.current++
    return options.notes.save(id)
  }
  const finish = (id: string, send: boolean, close: () => void): void => {
    const action = ++pending.current
    const target = document.activeElement
    void options.notes.save(id).then(() => {
      const latest = current.current
      if (action !== pending.current || latest?.notes.owner !== options.notes.owner
        || !latest.notes.has(id) || latest.notes.dirty(id) || !target?.isConnected || document.activeElement !== target) return
      close()
      if (send && options.onSend && latest.onSend) latest.onSend()
      else focus()
    }, () => undefined) // The edit, focus and retry hint stay in place on failure.
  }
  return {
    notes: options.notes,
    // The desktop client reads the preload bridge. Only open editors need it.
    get platform() { return options.client.platform },
    canSend: !!options.onSend,
    focus,
    blur,
    finish
  }
}

export type QuoteEditor = ReturnType<typeof useQuoteEditor>

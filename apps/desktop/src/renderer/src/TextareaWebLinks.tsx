import { useEffect, useRef, useState, type RefObject } from 'react'
import { projectWebLinkRanges } from './safe-markdown-model'
import { WebLinkActions } from './WebLinkActions'
import { openWebLink, WebLinkFeedback, WEB_LINK_COPY_FAILED } from './WebLink'
import { writeClipboardText } from './clipboard'
import { useUiText } from './interface-language'
import { isWebLinkMenuKey, WebLinkContextMenu, type WebLinkMenuPosition } from './WebLinkContextMenu'

type TextareaLink = { source: string; target: string; x: number; y: number }

/** Native textarea keeps its own editing, selection, and undo behavior. Read the
 * caret after a click; no mirror, text replacement, or input-time parsing. */
export function TextareaWebLinks({ inputRef, value, enabled }: {
  inputRef: RefObject<HTMLTextAreaElement | null>
  value: string
  enabled: boolean
}): React.JSX.Element {
  const t = useUiText()
  const [active, setActive] = useState<TextareaLink | null>(null)
  const [menu, setMenu] = useState<(TextareaLink & WebLinkMenuPosition) | null>(null)
  const activeRef = useRef(active)
  activeRef.current = active
  const composing = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const anchor = useRef({ getBoundingClientRect: () => new DOMRect(activeRef.current?.x ?? 0, activeRef.current?.y ?? 0) })
  useEffect(() => { setActive(null); setMenu(null) }, [value, enabled])
  useEffect(() => {
    const input = inputRef.current
    if (!input || !enabled) return
    const close = (): void => { setActive(null); setMenu(null) }
    let down: { x: number; y: number } | null = null
    let dragged = false
    const pointerDown = (event: PointerEvent): void => {
      close(); down = { x: event.clientX, y: event.clientY }; dragged = false
    }
    const pointerMove = (event: PointerEvent): void => {
      if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 4) { dragged = true; close() }
    }
    const cancel = (): void => { down = null; dragged = true; close() }
    const scrolled = (event: Event): void => {
      if (!(event.target instanceof Element && event.target.closest('.web-link-context-menu'))) close()
    }
    const targetAt = (offset: number) => projectWebLinkRanges(input.value).find(link => link.start < offset && offset < link.end)
    const click = (event: MouseEvent): void => {
      down = null
      if (event.button !== 0 || event.detail > 1 || dragged || composing.current || input.disabled
        || input.selectionStart !== input.selectionEnd) return
      const source = input.value
      // Blank/padding clicks can place the native caret at either URL endpoint.
      // Conservatively activate only positions strictly inside the URL.
      const link = targetAt(input.selectionStart)
      if (!link) return
      const mac = window.rovai?.platform === 'darwin' || /Mac|iPhone|iPad/u.test(navigator.platform)
      if (mac ? event.metaKey : event.ctrlKey) { event.preventDefault(); openWebLink(link.target, setError) }
      else setActive({ source, target: link.target, x: event.clientX, y: event.clientY })
    }
    const contextMenu = (event: MouseEvent): void => {
      if (composing.current || input.disabled) return
      // Right-click can leave the native selection on a different word.
      const caret = input.ownerDocument.caretPositionFromPoint?.(event.clientX, event.clientY)
      if (caret?.offsetNode !== input) return
      const bounds = caret.getClientRect()
      if (bounds && (event.clientY < bounds.top || event.clientY > bounds.bottom
        || Math.abs(event.clientX - bounds.left) > parseFloat(getComputedStyle(input).fontSize))) return
      const link = targetAt(caret.offset)
      if (!link) return
      event.preventDefault()
      event.stopPropagation()
      setActive(null)
      setMenu({ source: input.value, target: link.target, origin: input, x: event.clientX, y: event.clientY })
    }
    const keydown = (event: KeyboardEvent): void => {
      if (isWebLinkMenuKey(event) && !composing.current && !input.disabled && input.selectionStart === input.selectionEnd) {
        const link = targetAt(input.selectionStart)
        if (!link) return
        event.preventDefault()
        event.stopPropagation()
        setActive(null)
        const bounds = input.getBoundingClientRect()
        setMenu({ source: input.value, target: link.target, origin: input, x: bounds.left, y: bounds.bottom })
        return
      }
      if (event.key === 'Escape' && activeRef.current) { event.preventDefault(); event.stopPropagation(); close() }
      else if (!['Tab', 'Shift', 'Control', 'Meta', 'Alt'].includes(event.key)) close()
    }
    const compositionStart = (): void => { composing.current = true; close() }
    const compositionEnd = (): void => { composing.current = false }
    input.addEventListener('pointerdown', pointerDown)
    input.addEventListener('pointercancel', cancel)
    input.addEventListener('click', click)
    input.addEventListener('contextmenu', contextMenu)
    input.addEventListener('beforeinput', close, true)
    input.addEventListener('input', close, true)
    input.addEventListener('keydown', keydown, true)
    input.addEventListener('compositionstart', compositionStart)
    input.addEventListener('compositionend', compositionEnd)
    window.addEventListener('pointermove', pointerMove)
    window.addEventListener('scroll', scrolled, true)
    window.addEventListener('resize', close)
    return () => {
      composing.current = false
      input.removeEventListener('pointerdown', pointerDown)
      input.removeEventListener('pointercancel', cancel)
      input.removeEventListener('click', click)
      input.removeEventListener('contextmenu', contextMenu)
      input.removeEventListener('beforeinput', close, true)
      input.removeEventListener('input', close, true)
      input.removeEventListener('keydown', keydown, true)
      input.removeEventListener('compositionstart', compositionStart)
      input.removeEventListener('compositionend', compositionEnd)
      window.removeEventListener('pointermove', pointerMove)
      window.removeEventListener('scroll', scrolled, true)
      window.removeEventListener('resize', close)
    }
  }, [inputRef, enabled])
  const currentTarget = (candidate: TextareaLink | null): string | null => enabled && !composing.current && !inputRef.current?.disabled
    && candidate?.source === inputRef.current?.value ? candidate?.target ?? null : null
  const open = (candidate: TextareaLink | null): void => {
    const target = currentTarget(candidate)
    if (target) openWebLink(target, setError)
    else setActive(null)
  }
  const copy = async (candidate: TextareaLink | null): Promise<void> => {
    const target = currentTarget(candidate), input = inputRef.current
    if (!target || !input) { setActive(null); return }
    const source = input.value, focused = document.activeElement === input
    const { selectionStart, selectionEnd, selectionDirection } = input
    const copied = await writeClipboardText(target)
    if (input.value !== source || !input.isConnected) return
    if (focused && document.activeElement === document.body) {
      input.focus({ preventScroll: true }); input.setSelectionRange(selectionStart, selectionEnd, selectionDirection)
    }
    if (!copied) setError(t(WEB_LINK_COPY_FAILED))
  }
  return <>
    <WebLinkActions target={active?.target ?? null} anchor={anchor} onClose={() => setActive(null)}
      onOpen={() => open(active)} onCopy={() => { void copy(active) }} />
    <WebLinkContextMenu position={menu} onClose={() => setMenu(null)}
      onOpen={() => open(menu)} onCopy={() => { void copy(menu) }} />
    <WebLinkFeedback message={error} onClose={() => setError(null)} />
  </>
}

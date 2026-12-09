import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useEffect, useRef, useState } from 'react'
import { registerComposerWebLinks, type ComposerWebLink } from './composer-web-links'
import { openWebLink, WebLinkFeedback, WEB_LINK_COPY_FAILED } from './WebLink'
import { WebLinkActions } from './WebLinkActions'
import { writeClipboardText } from './clipboard'
import { useUiText } from './interface-language'
import { isWebLinkMenuKey, WebLinkContextMenu, type WebLinkMenuPosition } from './WebLinkContextMenu'

function sameLink(left: ComposerWebLink, right: ComposerWebLink): boolean {
  return left.start === right.start && left.end === right.end && left.literal === right.literal && left.target === right.target
}

export function ComposerWebLinksPlugin(): React.JSX.Element {
  const [editor] = useLexicalComposerContext()
  const t = useUiText()
  const [active, setActive] = useState<ComposerWebLink | null>(null)
  const [menu, setMenu] = useState<(WebLinkMenuPosition & { link: ComposerWebLink }) | null>(null)
  const activeRef = useRef(active)
  activeRef.current = active
  const [error, setError] = useState<string | null>(null)
  const [portalHost, setPortalHost] = useState<HTMLElement | null>(null)
  const indexRef = useRef<ReturnType<typeof registerComposerWebLinks> | null>(null)
  const anchor = useRef({ getBoundingClientRect: () => {
    const link = activeRef.current
    if (!link) return new DOMRect()
    const range = link.range.toString() === link.literal
      ? link.range : indexRef.current?.current().find(item => sameLink(item, link))?.range
    return range?.getBoundingClientRect() ?? new DOMRect()
  } })

  useEffect(() => {
    const close = (): void => { setActive(null); setMenu(null) }
    const index = registerComposerWebLinks(editor, close)
    indexRef.current = index
    let removeRootListeners = (): void => {}
    const unregister = editor.registerRootListener(root => {
      removeRootListeners()
      close()
      // Keep link actions inside the dialog's focus and pointer boundary, outside
      // the writing plane that clips the description's scrollable content.
      setPortalHost(root?.closest<HTMLElement>('[role="dialog"]') ?? null)
      if (!root) return
      let down: { x: number; y: number } | null = null
      let dragged = false
      const pointerDown = (event: PointerEvent): void => {
        close()
        down = { x: event.clientX, y: event.clientY }; dragged = false
      }
      const pointerMove = (event: PointerEvent): void => {
        if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 4) {
          dragged = true; close()
        }
      }
      const cancel = (): void => { down = null; dragged = true; close() }
      const scrolled = (event: Event): void => {
        if (!(event.target instanceof Element && event.target.closest('.web-link-context-menu'))) close()
      }
      const linkAtPointer = (event: MouseEvent): ComposerWebLink | undefined => {
        const span = event.target instanceof Element && event.target.closest('.composer-web-link')
        return index.current().find(link => (
          span && span.contains(link.range.startContainer)
          || [...link.range.getClientRects()].some(box => (
            event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom))
        ))
      }
      const click = (event: MouseEvent): void => {
        down = null
        if (event.button !== 0 || event.detail > 1 || dragged || !editor.isEditable() || editor.isComposing()) return
        if (!window.getSelection()?.isCollapsed) return
        const link = linkAtPointer(event)
        if (!link) return
        const mac = window.rovai?.platform === 'darwin' || /Mac|iPhone|iPad/u.test(navigator.platform)
        if (mac ? event.metaKey : event.ctrlKey) {
          event.preventDefault()
          openWebLink(link.target, setError)
        } else setActive(link)
      }
      const contextMenu = (event: MouseEvent): void => {
        if (!editor.isEditable() || editor.isComposing()) return
        const link = linkAtPointer(event)
        if (!link) return
        event.preventDefault()
        event.stopPropagation()
        setActive(null)
        setMenu({ link, origin: root, x: event.clientX, y: event.clientY })
      }
      const keydown = (event: KeyboardEvent): void => {
        if (isWebLinkMenuKey(event) && editor.isEditable() && !editor.isComposing()) {
          const selection = root.ownerDocument.getSelection()
          const node = selection?.anchorNode
          const link = node && root.contains(node) && selection.isCollapsed
            ? index.current().find(link => link.range.comparePoint(node, selection.anchorOffset) === 0)
            : undefined
          if (!link) return
          event.preventDefault()
          event.stopPropagation()
          setActive(null)
          const box = link.range.getBoundingClientRect()
          setMenu({ link, origin: root, x: box.left, y: box.bottom })
          return
        }
        if (event.key === 'Escape' && activeRef.current) {
          event.preventDefault(); event.stopPropagation(); close()
        } else if (!['Tab', 'Shift', 'Control', 'Meta', 'Alt'].includes(event.key)) close()
      }
      root.addEventListener('pointerdown', pointerDown)
      root.addEventListener('click', click)
      root.addEventListener('contextmenu', contextMenu)
      root.addEventListener('beforeinput', close, true)
      root.addEventListener('compositionstart', close, true)
      root.addEventListener('keydown', keydown, true)
      root.addEventListener('pointercancel', cancel)
      window.addEventListener('pointermove', pointerMove)
      window.addEventListener('scroll', scrolled, true)
      window.addEventListener('resize', close)
      removeRootListeners = () => {
        root.removeEventListener('pointerdown', pointerDown)
        root.removeEventListener('click', click)
        root.removeEventListener('contextmenu', contextMenu)
        root.removeEventListener('beforeinput', close, true)
        root.removeEventListener('compositionstart', close, true)
        root.removeEventListener('keydown', keydown, true)
        root.removeEventListener('pointercancel', cancel)
        window.removeEventListener('pointermove', pointerMove)
        window.removeEventListener('scroll', scrolled, true)
        window.removeEventListener('resize', close)
      }
    })
    return () => { unregister(); removeRootListeners(); index.destroy(); indexRef.current = null }
  }, [editor])

  const currentLink = (candidate: ComposerWebLink | null | undefined): ComposerWebLink | undefined =>
    candidate && editor.isEditable() && !editor.isComposing()
      ? indexRef.current?.current().find(link => sameLink(candidate, link)) : undefined
  const open = (candidate: ComposerWebLink | null | undefined): void => {
    const link = currentLink(candidate)
    if (link) openWebLink(link.target, setError)
    else setActive(null)
  }
  const copy = async (candidate: ComposerWebLink | null | undefined): Promise<void> => {
    const link = currentLink(candidate)
    if (!link) { setActive(null); return }
    const root = editor.getRootElement()
    const focused = document.activeElement
    const selection = window.getSelection()
    const range = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null
    const copied = await writeClipboardText(link.target)
    if (!currentLink(link)) return
    // The existing clipboard fallback temporarily selects a textarea. Restore
    // only that displaced editor selection, never focus stolen by later input.
    if (focused === root && document.activeElement === document.body && range?.startContainer.isConnected) {
      root?.focus({ preventScroll: true })
      selection?.removeAllRanges(); selection?.addRange(range)
    }
    if (!copied) setError(t(WEB_LINK_COPY_FAILED))
  }
  return <>
    <WebLinkActions target={active?.target ?? null} anchor={anchor} portalContainer={portalHost} onClose={() => setActive(null)}
      onOpen={() => open(active)} onCopy={() => { void copy(active) }} />
    <WebLinkContextMenu position={menu} portalContainer={portalHost} onClose={() => setMenu(null)}
      onOpen={() => open(menu?.link)} onCopy={() => { void copy(menu?.link) }} />
    <WebLinkFeedback message={error} onClose={() => setError(null)} />
  </>
}

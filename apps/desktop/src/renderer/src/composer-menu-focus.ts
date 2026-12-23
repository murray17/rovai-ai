import { useRef, type ComponentProps } from 'react'
import type * as DropdownMenu from '@radix-ui/react-dropdown-menu'

/**
 * Menus next to the composer hand the caret back to it when they close; the button never keeps focus.
 * Use with `modal={false}`, so the press that closes the menu also reaches what is under the pointer.
 * Without `restore` (touch screens, where focusing the composer would raise the keyboard) Radix keeps its default.
 */
export function useComposerMenuFocus(restore?: () => void): Pick<ComponentProps<typeof DropdownMenu.Content>, 'onCloseAutoFocus' | 'onInteractOutside'> {
  const outside = useRef(false)
  if (!restore) return {}
  return {
    onInteractOutside(event) {
      outside.current = true
      const press = event.detail.originalEvent
      // Focus already went somewhere else, for example into a second menu.
      if (!(press instanceof PointerEvent)) return
      const popup = event.target instanceof Element ? event.target.closest('[aria-haspopup]') : null
      // The press may also open another menu, focus another control or start a text selection. All of them win over the composer.
      const settle = (): void => { window.setTimeout(() => {
        const active = document.activeElement
        // Tab order tells a control from a container that merely accepts focus, such as a message bubble.
        const taken = popup?.getAttribute('aria-expanded') === 'true'
          || (active instanceof HTMLElement && active !== popup && (active.isContentEditable || active.tabIndex >= 0)
            && !active.closest('[role="menu"][data-state="closed"]'))
        if (!taken && (document.getSelection()?.isCollapsed ?? true)) restore()
      }) }
      // Radix reports a touch with its click, after the release.
      if (press.pointerType === 'touch') { settle(); return }
      const release = new AbortController()
      window.addEventListener('pointerup', () => { release.abort(); settle() }, { signal: release.signal })
      window.addEventListener('pointercancel', () => release.abort(), { signal: release.signal })
    },
    onCloseAutoFocus(event) {
      event.preventDefault()
      if (!outside.current) restore()
      outside.current = false
    }
  }
}

import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import * as Popover from '@radix-ui/react-popover'
import {
  COMMAND_PRIORITY_CRITICAL,
  HISTORY_PUSH_TAG,
  KEY_ARROW_DOWN_COMMAND,
  KEY_ARROW_UP_COMMAND,
  KEY_ENTER_COMMAND,
  KEY_ESCAPE_COMMAND,
  KEY_TAB_COMMAND
} from 'lexical'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
  type ReactNode
} from 'react'
import { createPortal } from 'react-dom'
import { $findComposerTriggerMatch, type ComposerTriggerMatch } from './composer-trigger'

interface ComposerTypeaheadRenderState {
  selectedIndex: number
  setHighlightedIndex(index: number): void
  selectIndex(index: number): void
}

export interface ComposerTypeaheadPluginProps {
  match: ComposerTriggerMatch | null
  memberOnly?: boolean
  menuAnchor?: 'editor' | 'caret'
  selectionScope?: string
  optionCount: number
  optionKeys?: readonly string[]
  getOptionState(match: ComposerTriggerMatch): ComposerTypeaheadOptionState
  onMatchChange(match: ComposerTriggerMatch | null): void
  onSelect(index: number, match: ComposerTriggerMatch): boolean
  onCycleCategory?(direction: 1 | -1): void
  renderMenu(state: ComposerTypeaheadRenderState): ReactNode
}

export interface ComposerTypeaheadOptionState {
  catalogStatus: 'loading' | 'ready' | 'error'
  optionCount: number
}

export type ComposerTypeaheadEnterAction = 'pass' | 'consume' | 'select'

export function composerTypeaheadEnterAction(
  state: ComposerTypeaheadOptionState
): ComposerTypeaheadEnterAction {
  if (state.catalogStatus === 'loading') return 'consume'
  if (state.catalogStatus === 'ready' && state.optionCount > 0) return 'select'
  return 'pass'
}

/** One bounded selection listener and one keyboard owner for both @ and /. */
export function ComposerTypeaheadPlugin({
  match,
  memberOnly = false,
  menuAnchor = 'editor',
  selectionScope,
  optionCount,
  optionKeys,
  getOptionState,
  onMatchChange,
  onSelect,
  onCycleCategory,
  renderMenu
}: ComposerTypeaheadPluginProps): JSX.Element | null {
  const [editor] = useLexicalComposerContext()
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [portalHost, setPortalHost] = useState<HTMLElement | null>(null)
  const caretAnchor = useMemo(() => ({ current: {
    get contextElement() { return editor.getRootElement() ?? undefined },
    getBoundingClientRect() {
      const root = editor.getRootElement()
      const selection = root?.ownerDocument.getSelection()
      if (root && selection?.rangeCount && root.contains(selection.anchorNode)) {
        const range = selection.getRangeAt(0).cloneRange()
        range.collapse(false)
        const bounds = range.getBoundingClientRect()
        if (bounds.height) return bounds
      }
      return root?.getBoundingClientRect() ?? new DOMRect()
    }
  } }), [editor])
  const selectedIdentity = useRef<string | null>(null)
  const selectedIndexRef = useRef(selectedIndex)
  const dismissedMatch = useRef<ComposerTriggerMatch | null>(null)
  const memberOnlyRef = useRef(memberOnly)
  memberOnlyRef.current = memberOnly
  const findMatch = useCallback(() => {
    const found = $findComposerTriggerMatch(editor)
    if (found && composerTriggerMatchesEqual(dismissedMatch.current, found)) return null
    dismissedMatch.current = null
    return memberOnlyRef.current && found?.kind !== 'member' ? null : found
  }, [editor])
  const current = useRef({ match, optionCount, getOptionState, onMatchChange, onSelect, onCycleCategory })
  current.current = { match, optionCount, getOptionState, onMatchChange, onSelect, onCycleCategory }
  selectedIndexRef.current = selectedIndex

  const close = useCallback(() => {
    dismissedMatch.current = current.current.match
    current.current.onMatchChange(null)
  }, [])
  const selectIndex = useCallback((index: number) => {
    const state = current.current
    if (editor.isComposing()) return
    editor.update(() => {
      const freshMatch = findMatch()
      if (!freshMatch) return
      const optionState = state.getOptionState(freshMatch)
      if (composerTypeaheadEnterAction(optionState) !== 'select') return
      const boundedIndex = Math.max(0, Math.min(index, optionState.optionCount - 1))
      if (state.onSelect(boundedIndex, freshMatch)) close()
    }, { tag: HISTORY_PUSH_TAG })
  }, [close, editor, findMatch])

  useEffect(() => editor.registerRootListener((root) => {
    // Stay inside the modal's focus/scroll boundary, outside its clipped writing plane.
    // The Composer's menu hangs on the visible frame, so both share one width.
    setPortalHost(root?.closest<HTMLElement>(menuAnchor === 'caret' ? '[role="dialog"]' : '.composer-box')
      ?? root?.parentElement ?? null)
  }), [editor, menuAnchor])

  // Replies, quotes, attachments and long drafts push the frame up; keep the menu below the top of the conversation.
  const menuOpen = match !== null
  useLayoutEffect(() => {
    if (!menuOpen || !portalHost?.classList.contains('composer-box')) return
    const stage = portalHost.closest('.camp-workspace')?.querySelector('.camp-conversation-stage')
    if (!stage) return
    const input = portalHost.querySelector<HTMLElement>(':scope > .composer-input')
    const minimumMenuHeight = 96
    const revealCaret = (): void => {
      const root = editor.getRootElement()
      const scroller = input && input.scrollHeight > input.clientHeight ? input : root
      if (!root || !scroller || scroller.scrollHeight <= scroller.clientHeight || root.ownerDocument.activeElement !== root) return
      const caret = caretAnchor.current.getBoundingClientRect()
      const bounds = scroller.getBoundingClientRect()
      if (caret.bottom > bounds.bottom) scroller.scrollTop += Math.ceil(caret.bottom - bounds.bottom)
      else if (caret.top < bounds.top) scroller.scrollTop -= Math.ceil(bounds.top - caret.top)
    }
    const fit = (): void => {
      // Leave 8px below the header and 6px above the frame.
      const room = Math.floor(portalHost.getBoundingClientRect().top - stage.getBoundingClientRect().top - 14)
      // A reply, attachment and draft share a single scroller when there is no room
      // for an option. Its height plus the room above stays stable during reflow.
      if (input && room <= minimumMenuHeight) {
        const limit = Math.ceil(input.getBoundingClientRect().height + room - minimumMenuHeight)
        input.style.setProperty('--composer-menu-input-limit', `${Math.max(42, limit)}px`)
      } else {
        input?.style.removeProperty('--composer-menu-input-limit')
      }
      input?.classList.toggle('is-menu-constrained', room <= minimumMenuHeight)
      portalHost.style.setProperty('--composer-menu-room', `${Math.max(minimumMenuHeight, room)}px`)
      // Zoom can shrink a multiline editor without a new input event to reveal the trigger.
      revealCaret()
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(portalHost)
    observer.observe(stage)
    return () => {
      observer.disconnect()
      portalHost.style.removeProperty('--composer-menu-room')
      input?.style.removeProperty('--composer-menu-input-limit')
      if (!input?.classList.contains('is-menu-constrained')) return
      input.classList.remove('is-menu-constrained')
      // The editor scrolls on its own again and restarts at the top.
      revealCaret()
    }
  }, [caretAnchor, editor, menuOpen, portalHost])

  useEffect(() => editor.registerEditableListener((editable) => {
    if (!editable) close()
  }), [close, editor, findMatch])

  useEffect(() => editor.registerUpdateListener(({ editorState }) => {
    if (editor.isComposing()) return
    const next = editorState.read(findMatch)
    const previous = current.current.match
    if (composerTriggerMatchesEqual(previous, next)) return
    current.current.onMatchChange(next)
  }), [editor, findMatch])

  useEffect(() => {
    const unregister = [
      editor.registerCommand(KEY_ARROW_DOWN_COMMAND, (event) => {
        const state = current.current
        if (!state.match || editor.isComposing()) return false
        event?.preventDefault()
        if (state.optionCount > 0) {
          setSelectedIndex((index) => (index + 1) % state.optionCount)
        }
        return true
      }, COMMAND_PRIORITY_CRITICAL),
      editor.registerCommand(KEY_ARROW_UP_COMMAND, (event) => {
        const state = current.current
        if (!state.match || editor.isComposing()) return false
        event?.preventDefault()
        if (state.optionCount > 0) {
          setSelectedIndex((index) => (index - 1 + state.optionCount) % state.optionCount)
        }
        return true
      }, COMMAND_PRIORITY_CRITICAL),
      editor.registerCommand(KEY_ENTER_COMMAND, (event) => {
        const state = current.current
        if (editor.isComposing() || event?.isComposing || event?.shiftKey) return false
        const freshMatch = findMatch()
        if (!freshMatch) return false
        const optionState = state.getOptionState(freshMatch)
        const action = composerTypeaheadEnterAction(optionState)
        if (action === 'pass') return false
        event?.preventDefault()
        if (action === 'select') {
          const index = Math.max(
            0,
            Math.min(selectedIndexRef.current, optionState.optionCount - 1)
          )
          if (state.onSelect(index, freshMatch)) close()
        }
        return true
      }, COMMAND_PRIORITY_CRITICAL),
      editor.registerCommand(KEY_TAB_COMMAND, (event) => {
        if (editor.isComposing() || event?.isComposing) return false
        const state = current.current
        const freshMatch = findMatch()
        if (!freshMatch) return false
        if (freshMatch.kind === 'member' && state.onCycleCategory) {
          event?.preventDefault()
          state.onCycleCategory(event?.shiftKey ? -1 : 1)
          return true
        }
        const optionState = state.getOptionState(freshMatch)
        const action = composerTypeaheadEnterAction(optionState)
        if (action === 'pass') return false
        event?.preventDefault()
        if (action === 'select') {
          const index = Math.max(
            0,
            Math.min(selectedIndexRef.current, optionState.optionCount - 1)
          )
          if (state.onSelect(index, freshMatch)) close()
        }
        return true
      }, COMMAND_PRIORITY_CRITICAL),
      editor.registerCommand(KEY_ESCAPE_COMMAND, (event) => {
        if (!current.current.match) return false
        event?.preventDefault()
        close()
        return true
      }, COMMAND_PRIORITY_CRITICAL)
    ]
    return () => unregister.forEach((cleanup) => cleanup())
  }, [close, editor, findMatch])

  useLayoutEffect(() => {
    if (!optionKeys) { setSelectedIndex(index => optionCount === 0 ? 0 : Math.min(index, optionCount - 1)); return }
    const index = selectedIdentity.current ? optionKeys.indexOf(selectedIdentity.current) : -1
    setSelectedIndex(index >= 0 ? index : 0)
    if (index < 0) selectedIdentity.current = optionKeys[0] ?? null
  }, [optionKeys, optionCount])

  useLayoutEffect(() => {
    selectedIdentity.current = null; setSelectedIndex(0)
  }, [match?.kind, match?.nodeKey, match?.fromOffset, match?.query, selectionScope])
  useLayoutEffect(() => { selectedIdentity.current = optionKeys?.[selectedIndex] ?? null }, [selectedIndex])

  useLayoutEffect(() => {
    const root = editor.getRootElement()
    if (!root) return
    const menuId = root.getAttribute('aria-controls')
    const menu = match && menuId ? root.ownerDocument.getElementById(menuId) : null
    const selected = menu?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]')
    if (menu && selected?.id) {
      root.setAttribute('aria-activedescendant', selected.id)
      // Only scroll the list; scrollIntoView also moves clipped dialog/editor ancestors.
      const scroller = menu.classList.contains('ref-options') ? menu : menu.closest<HTMLElement>('.mention-menu') ?? menu
      const bounds = selected.getBoundingClientRect()
      const top = scroller.getBoundingClientRect().top + scroller.clientTop
      if (menu.dataset.managedScroll !== 'true') {
        if (bounds.top < top) scroller.scrollTop += bounds.top - top
        else if (bounds.bottom > top + scroller.clientHeight) scroller.scrollTop += bounds.bottom - top - scroller.clientHeight
      }
    } else {
      root.removeAttribute('aria-activedescendant')
    }
    return () => root.removeAttribute('aria-activedescendant')
  }, [editor, match, optionCount, portalHost, selectedIndex])

  if (!match || !portalHost) return null
  const menu = renderMenu({ selectedIndex, setHighlightedIndex: index => { selectedIdentity.current = optionKeys?.[index] ?? null; setSelectedIndex(index) }, selectIndex })
  return createPortal(menuAnchor === 'caret'
    ? <Popover.Root open onOpenChange={(open) => { if (!open) close() }}>
        <Popover.Anchor virtualRef={caretAnchor} />
        <Popover.Content asChild className="composer-caret-menu" side="bottom" align="start"
          sideOffset={7} collisionPadding={12} updatePositionStrategy="always" hideWhenDetached
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onInteractOutside={(event) => {
            if (editor.getRootElement()?.contains(event.target as Node)) event.preventDefault()
          }}
          onEscapeKeyDown={(event) => { event.preventDefault(); close() }}>
          {menu}
        </Popover.Content>
      </Popover.Root>
    : menu, portalHost)
}

function composerTriggerMatchesEqual(
  left: ComposerTriggerMatch | null,
  right: ComposerTriggerMatch | null
): boolean {
  return left === right || Boolean(
    left
      && right
      && left.kind === right.kind
      && left.query === right.query
      && left.nodeKey === right.nodeKey
      && left.fromOffset === right.fromOffset
      && left.toOffset === right.toOffset
  )
}

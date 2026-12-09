import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { useRef } from 'react'
import { createPortal } from 'react-dom'
import { useUiText } from './interface-language'

export type WebLinkMenuPosition = { x: number; y: number; origin: HTMLElement }

export function isWebLinkMenuKey(event: { key: string; shiftKey: boolean }): boolean {
  return event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')
}

export function WebLinkContextMenu({ position, portalContainer, onClose, onOpen, onCopy }: {
  position: WebLinkMenuPosition | null
  portalContainer?: HTMLElement | null
  onClose(): void
  onOpen(): void
  onCopy(): void
}): React.JSX.Element {
  const t = useUiText()
  const focusOrigin = useRef<HTMLElement | null>(null)
  if (position) focusOrigin.current = position.origin
  return <DropdownMenu.Root open={position !== null} onOpenChange={open => { if (!open) onClose() }} modal={false}>
    {position && createPortal(<DropdownMenu.Trigger asChild>
      <span className="attachment-context-anchor" aria-hidden="true" style={{ left: position.x, top: position.y }} />
    </DropdownMenu.Trigger>, position.origin.ownerDocument.body)}
    <DropdownMenu.Portal container={portalContainer}>
      <DropdownMenu.Content className="attachment-context-menu web-link-context-menu" aria-label={t('链接操作')}
        align="start" side="right" sideOffset={4} collisionPadding={8} loop
        data-quote-exclude data-file-find-exclude
        onKeyDown={event => event.stopPropagation()}
        onInteractOutside={() => { focusOrigin.current = null }}
        onCloseAutoFocus={event => {
          event.preventDefault()
          focusOrigin.current?.focus({ preventScroll: true })
          focusOrigin.current = null
        }}>
        <DropdownMenu.Item className="attachment-context-menu-item" onSelect={onOpen}>
          <svg className="attachment-menu-icon" viewBox="0 0 18 18" aria-hidden="true">
            <path d="M10 3.5h4.5V8m0-4.5-6 6M12.5 10.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3" />
          </svg>
          <span>{t('打开链接')}</span>
        </DropdownMenu.Item>
        <DropdownMenu.Item className="attachment-context-menu-item" onSelect={onCopy}>
          <svg className="attachment-menu-icon" viewBox="0 0 18 18" aria-hidden="true">
            <g transform="rotate(-45 9 9)">
              <path d="M7.6 6.2H5.4a2.8 2.8 0 0 0 0 5.6h2.2m2.8-5.6h2.2a2.8 2.8 0 0 1 0 5.6h-2.2M6.6 9h4.8" />
            </g>
          </svg>
          <span>{t('复制链接')}</span>
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  </DropdownMenu.Root>
}

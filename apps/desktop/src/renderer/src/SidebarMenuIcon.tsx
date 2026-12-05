import { useId, type JSX } from 'react'
import { ForkIcon } from './ForkIcon'
import { FOLDER_PATH, FOLDER_REVEAL_ARROW_PATH, NavigationIcon } from './NavigationIcon'

export type SidebarMenuIconKind = 'pin' | 'edit' | 'copy' | 'trash' | 'remove' | 'square-pen' | 'reveal' | 'read' | 'unread' | 'export' | 'fork' | 'archive' | 'move-up' | 'move-down' | 'users'

export function SidebarMenuIcon({ kind, filled = false }: {
  kind: SidebarMenuIconKind
  filled?: boolean
}): JSX.Element {
  const maskId = useId()
  if (kind === 'archive' || kind === 'square-pen' || kind === 'users') return <NavigationIcon name={kind} />
  if (kind === 'move-up' || kind === 'move-down') return <svg className="sidebar-action-menu-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={kind === 'move-up' ? 'M12 19V5m-6 6 6-6 6 6' : 'M12 5v14m-6-6 6 6 6-6'} /></svg>
  if (kind === 'fork') return <ForkIcon className="sidebar-action-menu-icon" />
  if (kind === 'export') return <svg className="sidebar-action-menu-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M5 15v5h14v-5" /></svg>
  if (kind === 'reveal') return <svg className="sidebar-action-menu-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={FOLDER_PATH} /><path d={FOLDER_REVEAL_ARROW_PATH} /></svg>
  if (kind === 'read') return <svg className="sidebar-action-menu-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m3 9 9-6 9 6v10H3ZM3 9l9 6 9-6" /></svg>
  if (kind === 'unread') return <svg className="sidebar-action-menu-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /><circle cx="20" cy="5" r="3" fill="currentColor" stroke="var(--surface-raised)" strokeWidth="1.8" /></svg>
  if (kind === 'edit') {
    return <svg className="sidebar-action-menu-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 19 3.8-.8L18 9l-3-3-9.2 9.2Z" /><path d="m13.8 7.2 3 3" /></svg>
  }
  if (kind === 'trash') {
    return <svg className="sidebar-action-menu-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M9 7V4h6v3m2 0-1 13H8L7 7m3 4v5m4-5v5" /></svg>
  }
  if (kind === 'copy') {
    return <svg className="sidebar-action-menu-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2" /><path d="M16 6V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h1" /></svg>
  }
  if (kind === 'remove') {
    return <svg className="sidebar-action-menu-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6.5h14v11H5z" /><path d="M9 12h6" /></svg>
  }
  return (
    <svg className="sidebar-action-menu-icon pin-icon" viewBox="0 0 24 24" aria-hidden="true">
      {filled && <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
        <rect width="24" height="24" fill="white" stroke="none" />
        <path d="m2 5 17 17" stroke="black" strokeWidth="3.2" />
      </mask>}
      <g mask={filled ? `url(#${maskId})` : undefined}>
        <g transform="rotate(45 12 12)">
          <path d="M12 17v5" />
          <path d="M9 10.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.8a2 2 0 0 0-1.1-1.8l-1.8-.9a2 2 0 0 1-1.1-1.8V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1Z" />
        </g>
      </g>
      {filled && <path d="m2 5 17 17" />}
    </svg>
  )
}

export function MoreMenuIcon(): JSX.Element {
  return <svg className="more-icon" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="19" cy="12" r="1.5" />
  </svg>
}

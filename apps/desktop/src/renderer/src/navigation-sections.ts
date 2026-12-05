import { useMemo, useSyncExternalStore } from 'react'

export type NavigationSection = 'pinned' | 'projects'
const key = 'rovai.navigation-sections.v1'
let memoryFallback: string | undefined

export function parseNavigationSections(raw: string | null): Set<NavigationSection> {
  try {
    const value: unknown = JSON.parse(raw ?? '[]')
    if (Array.isArray(value) && value.every(section => section === 'pinned' || section === 'projects')) {
      return new Set(value)
    }
  } catch { /* An invalid preference starts with both sections open. */ }
  return new Set()
}

function read(): string | null {
  try { return memoryFallback ?? window.localStorage.getItem(key) }
  catch { return memoryFallback ?? null }
}

function subscribe(notify: () => void): () => void {
  const onStorage = (event: StorageEvent) => { if (event.key === key || event.key === null) notify() }
  window.addEventListener('storage', onStorage)
  window.addEventListener(key, notify)
  return () => {
    window.removeEventListener('storage', onStorage)
    window.removeEventListener(key, notify)
  }
}

export function useCollapsedNavigationSections(): ReadonlySet<NavigationSection> {
  const raw = useSyncExternalStore(subscribe, read, () => null)
  return useMemo(() => parseNavigationSections(raw), [raw])
}

export function setNavigationSectionCollapsed(section: NavigationSection, collapsed: boolean): void {
  const sections = parseNavigationSections(read())
  if (sections.has(section) === collapsed) return
  if (collapsed) sections.add(section)
  else sections.delete(section)
  const raw = JSON.stringify([...sections])
  try { window.localStorage.setItem(key, raw); memoryFallback = undefined }
  catch { memoryFallback = raw }
  window.dispatchEvent(new Event(key))
}

import type { ThreadClient } from './camp-client'

export function subscribeAutomationRefresh(client: ThreadClient, refresh: () => void): () => void {
  const unsubscribe = client.onEvent?.(event => { if (event.method === 'automations.updated') refresh() })
  const reconnected = client.onInvalidated?.(refresh)
  const onVisible = (): void => { if (document.visibilityState === 'visible') refresh() }
  document.addEventListener('visibilitychange', onVisible)
  refresh()
  return () => {
    document.removeEventListener('visibilitychange', onVisible)
    unsubscribe?.()
    reconnected?.()
  }
}

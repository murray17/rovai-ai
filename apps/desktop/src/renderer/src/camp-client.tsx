import { MemoryCapabilityProvider } from './MemoryCapabilityProvider'
import { TaskCapabilityProvider } from './TaskCapabilityProvider'
import { uiAttribute } from './interface-language'
import { createContext, useContext, type ReactNode } from 'react'
import type { RovaiApi } from '@contracts'
import { desktopThreadClient } from './desktop-camp-client'
import type { WithdrawalRequest } from './message-reedit-store'
import type { WithdrawalResult } from './message-withdrawal'

/** Dependencies of the existing Thread UI, not a public HTTP operation allowlist.
 * Remote adapters must authorize each operation and resource at the Host boundary.
 * Native startup, credentials, window controls and supervisor are intentionally absent.
 */
export interface EditingRecovery { get(identity: string): unknown; set(identity: string, value: unknown): void }

export type ThreadClient = Pick<RovaiApi,
  'request' | 'singleChatAttachments' | 'platform'
> & {
  missionAttachments: RovaiApi['missionAttachments'] | null
  composerAttachments: Omit<RovaiApi['composerAttachments'], 'preview'> & {
    preview(locator: import('@contracts').LocalAttachmentOwnerLocator): Promise<Omit<import('@contracts').AttachmentPreviewResult, 'preview'> & {
      preview: import('@contracts').AttachmentPreview | { blob: Blob } | null
    }>
  }
  editingRecovery?: EditingRecovery
  restoreLegacyDrafts?(threadId?: string): Promise<void>
  /** Web owns a per-editor store. Desktop uses the local Electron profile. */
  composerStorage?: import('./camp-composer-local-store').ComposerStorage
  /** Reuse the global connection state; native-answer actions cannot run while disconnected. */
  connection?: { subscribe(listener: () => void): () => void; getSnapshot(): boolean }
  /** Stable local profile/Host/Owner scope; absence disables withdrawn-text persistence. */
  reeditScope?: string
  /** Web may resolve the original Promise through receipt lookup; preserve that provenance. */
  withdrawMessage?: (request: WithdrawalRequest) => Promise<WithdrawalResult>
  /** Explicit resource/platform dependencies of the shared management pages. */
  exportMonitoring: (filter: import('@contracts').MonitoringFilter) => Promise<{ exported: boolean; path?: string }>
  revealMonitoringExport: RovaiApi['revealMonitoringExport'] | null
  exportDiagnostics: () => Promise<{ exported: boolean; path?: string }>
  revealDiagnosticsExport: RovaiApi['revealDiagnosticsExport'] | null
  memberAvatars: RovaiApi['memberAvatars']
  selectSkillImportDirectory: RovaiApi['selectSkillImportDirectory']
  selectRuntimeExecutable: RovaiApi['selectRuntimeExecutable'] | null
  revealMcpConfig: RovaiApi['revealMcpConfig'] | null
  channels: (Pick<RovaiApi['channels'], 'get' | 'onChanged' | 'publishMemberBot' | 'retryMemberBot' | 'selectPublicationApprover'> & {
    native: Pick<RovaiApi['channels'], 'connect' | 'disconnect' | 'cancelQrAttempt' | 'refreshLoginQr'> | null
  }) | null
  onEvent?: RovaiApi['onEvent']
  /** Authorized invalidation signal; it is deliberately not a CoreEvent. */
  onInvalidated?: (listener: (change?: import('@contracts').ThreadReadInvalidation) => void) => () => void
  /** Optional host shortcut; browsers retain their own tab/window shortcuts. */
  onClosePreviewRequested?: RovaiApi['windowControls']['onCloseTabRequested']
  attachmentLocation?: (locator: import('@contracts').LocalAttachmentOwnerLocator) => Promise<{ path: string; location: 'local' | 'server' } | null>
  attachments: (Pick<RovaiApi['attachments'], 'open' | 'reveal'> & Partial<Pick<RovaiApi['attachments'], 'save' | 'revealSavedCopy'>> & { kind: 'native' }) | {
    kind: 'download'
    download: RovaiApi['attachments']['open']
  }
}

const ThreadClientContext = createContext<ThreadClient | null>(null)
// Web keeps the editor mounted across login while its image views belong to one authenticated session.
const ImagePreviewSessionContext = createContext<number | null>(0)

export function ThreadClientProvider({ client, imagePreviewSession = 0, children }: {
  // Stable for one Host/Owner/editor scope. Authentication renewal changes the
  // transport generation, not this object or the mounted Composer.
  client: ThreadClient
  imagePreviewSession?: number | null
  children: ReactNode
}): React.JSX.Element {
  return <ThreadClientContext.Provider value={client}>
    <ImagePreviewSessionContext.Provider value={imagePreviewSession}>
      <TaskCapabilityProvider client={client}><MemoryCapabilityProvider client={client}>{children}</MemoryCapabilityProvider></TaskCapabilityProvider>
    </ImagePreviewSessionContext.Provider>
  </ThreadClientContext.Provider>
}

export function useImagePreviewSession(): number | null { return useContext(ImagePreviewSessionContext) }

export function useThreadClient(): ThreadClient {
  // Existing Desktop mounts retain their real bridge. Browser/review mounts must
  // inject a client; no global window.rovai shim or empty-result fallback is created.
  const client = useContext(ThreadClientContext)
  if (client) return client
  if (typeof window === 'undefined' || window.rovai) return desktopThreadClient
  throw new Error(uiAttribute('共享页面缺少 ThreadClientProvider；浏览器不能使用 Desktop 默认适配。'))
}

export function useEditingRecovery(): EditingRecovery | undefined { return useContext(ThreadClientContext)?.editingRecovery }

/** Optional for standalone pending-surface fixtures and pre-auth shells. */
export function useThreadConnection(): ThreadClient['connection'] { return useContext(ThreadClientContext)?.connection }

import * as Dialog from '@radix-ui/react-dialog'
import { AppDialogContent, AppDialogFooter, AppDialogHeader } from '../../desktop/src/renderer/src/AppDialog'
import { legacyDraftRecovery } from './composer-storage'
import { browserAuthStorage } from './auth-storage'
import { acquireTabRecovery } from './tab-recovery'
import { takeLoginTicket } from './login-ticket'
import { StrictMode, useEffect, useMemo, useState, useRef } from 'react'
import { RemoteConnectionStatus } from '../../desktop/src/renderer/src/RemoteConnectionStatus'
import { HostWorkspacePicker } from './HostWorkspacePicker'
import { WebLogin } from './WebLogin'
import { WebConnectionRecovery } from './WebConnectionRecovery'
import '../../desktop/src/renderer/src/remote-connection.css'
import { browserGeneralPreferences } from './general-preferences'
import { createLoginLanguagePreferences } from './login-language'
import { observeInterfaceLanguage, useUiText } from '../../desktop/src/renderer/src/interface-language'
import { LanguagePreferenceReadNotice } from '../../desktop/src/renderer/src/LanguagePreferenceControl'
import type { InterfaceLanguageApi, WorkspaceSelection } from '@contracts'
import { createRoot } from 'react-dom/client'
import { AppToast, type AppToastValue } from '../../desktop/src/renderer/src/AppToast'
import { BusinessApp } from '../../desktop/src/renderer/src/BusinessApp'
import { releaseClientImageCache } from '../../desktop/src/renderer/src/ImageGallery'
import { ThreadClientProvider } from '../../desktop/src/renderer/src/camp-client'
import { CurrentUserProfileProvider } from '../../desktop/src/renderer/src/CurrentUserProfile'
import { ConsoleClient, type ConnectionState } from './client'
import { UploadStatus } from './UploadStatus'
import { createThreadAdapter, browserPlatform } from './camp-adapter'
import '../../desktop/src/renderer/src/styles.css'
import '../../desktop/src/renderer/src/member-editor.css'
import './styles.css'
import './mobile.css'

const transport = new ConsoleClient(window.location.origin, fetch, sessionStorage, browserAuthStorage(window.location.origin))
const entryKind = document.querySelector<HTMLMetaElement>('meta[name="rovai-host-kind"]')?.content
const hostKind = entryKind === 'desktop' || entryKind === 'server' ? entryKind : null
document.documentElement.dataset.platform = browserPlatform()
document.documentElement.dataset.rovaiSurface = 'web'
const loginTheme = matchMedia('(prefers-color-scheme: dark)')
function applyLoginTheme(): void {
  document.documentElement.dataset.theme = loginTheme.matches ? 'night' : 'day'
  document.documentElement.style.colorScheme = loginTheme.matches ? 'dark' : 'light'
}
applyLoginTheme()
let startupScanning = false
let retryStartup: (() => Promise<boolean>) | null = null
const recovery = (async () => {
  // Synchronous fragment removal happens before the first await. StrictMode
  // remounts subscribe to this one promise, never redeem the ticket twice.
  let ticket: string | null = null
  let ticketError: unknown
  try { ticket = takeLoginTicket(); startupScanning = ticket !== null } catch (error) { ticketError = error }
  const owner = await acquireTabRecovery()
  let restored = false
  try { restored = await transport.restore(owner.fork, owner.assert, ticket === null && !ticketError) }
  catch (error) {
    if (ticket === null && !ticketError) retryStartup = () => transport.restore(owner.fork, owner.assert)
    throw error
  }
  if (ticketError) throw ticketError
  if (ticket !== null) {
    try { await transport.loginTicket(ticket) } finally { ticket = null }
    return true
  }
  return restored
})()

const loginPreferences = createLoginLanguagePreferences(browserGeneralPreferences(null))
const loginLanguageApi = loginPreferences.api

function WebEntry() {
  const t = useUiText()
  const [workspaceChoice, setWorkspaceChoice] = useState<{ resolve(value: WorkspaceSelection | null): void } | null>(null)
  const selectWorkspace = async (): Promise<WorkspaceSelection | null> => {
    return new Promise(resolve => setWorkspaceChoice({ resolve }))
  }
  const finishWorkspace = (value: WorkspaceSelection | null): void => { workspaceChoice?.resolve(value); setWorkspaceChoice(null) }
  const [adapter, setAdapter] = useState<ReturnType<typeof createThreadAdapter> | null>(null)
  const [authenticated, setAuthenticated] = useState(false)
  const [authGeneration, setAuthGeneration] = useState(0)
  const [busy, setBusy] = useState(false)
  const [scanning, setScanning] = useState(startupScanning)
  const [restoring, setRestoring] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [restoreDrafts, setRestoreDrafts] = useState<(() => void) | null>(null)
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null)
  const [connection, setConnection] = useState<ConnectionState>('connecting')
  const adapterRef = useRef<ReturnType<typeof createThreadAdapter> | null>(null)
  const preparing = useRef<Promise<void> | null>(null)
  const openWorkspace = (): Promise<void> => {
    if (adapterRef.current) return Promise.resolve()
    if (preparing.current) return preparing.current
    const next = createThreadAdapter(transport, selectWorkspace)
    preparing.current = (async () => {
      // An explicit login-page choice transfers once; passive detection never replaces a saved owner preference.
      try { await loginPreferences.transferTo(next.environment.preferences.generalPreferences) }
      catch { setError('语言偏好未能保存，请重试。') }
      try {
        const restore = await legacyDraftRecovery(next.environment.client)
        setRestoreDrafts(() => restore)
      } catch { setError('旧版草稿暂时无法读取，请刷新后重试。') }
      adapterRef.current = next
      setAdapter(next)
    })().finally(() => { preparing.current = null })
    return preparing.current
  }
  const languageApi = adapter?.environment.preferences.generalPreferences ?? loginLanguageApi
  const [readyLanguageApi, setReadyLanguageApi] = useState<InterfaceLanguageApi | null>(null)
  useEffect(() => observeInterfaceLanguage(languageApi, () => setReadyLanguageApi(languageApi)), [languageApi])
  useEffect(() => {
    // Once mounted, BusinessApp owns the scoped appearance, including re-login.
    if (adapter) return
    loginTheme.addEventListener('change', applyLoginTheme)
    return () => loginTheme.removeEventListener('change', applyLoginTheme)
  }, [adapter])
  useEffect(() => transport.onAuthenticationChanged(() => {
    const isAuthenticated = transport.authenticated
    setAuthenticated(isAuthenticated)
    if (!isAuthenticated) {
      if (adapterRef.current) releaseClientImageCache(adapterRef.current.environment.client)
      setRecoveryNotice(null)
    }
    setAuthGeneration(value => value + 1)
  }), [])
  useEffect(() => {
    if (!authenticated) return
    return transport.subscribe(change => adapter?.invalidate(change), setConnection)
  }, [authenticated, authGeneration, adapter])
  useEffect(() => {
    let cancelled = false
    void recovery.then(async restored => {
      if (cancelled) return
      if (restored && transport.authenticated) {
        await openWorkspace()
        setAuthenticated(true)
      }
    }).catch(e => { if (!cancelled) setError(e instanceof TypeError ? '暂时无法连接，网络恢复后会重试。' : e instanceof Error ? e.message : '恢复失败，请重试。') })
      .finally(() => { if (!cancelled) { setRestoring(false); setScanning(false) } })
    return () => { cancelled = true }
  }, [])
  useEffect(() => {
    if (restoring || authenticated) return
    let active = true, pending = false
    const retry = async (): Promise<void> => {
      if (!retryStartup || pending || document.visibilityState !== 'visible') return
      pending = true
      try {
        const restored = await retryStartup()
        retryStartup = null
        if (active && restored && transport.authenticated) {
          await openWorkspace()
          setAuthenticated(true); setError(null)
        }
      } catch { /* Keep credentials and the visible connection error for retry. */ }
      finally { pending = false }
    }
    const timer = setInterval(() => { void retry() }, 30_000)
    const online = (): void => { void retry() }
    window.addEventListener('online', online)
    return () => { active = false; clearInterval(timer); window.removeEventListener('online', online) }
  }, [restoring, authenticated])
  useEffect(() => transport.onRecovered(() => adapter?.invalidate()), [adapter])
  useEffect(() => {
    if (!authenticated) return
    const renew = (): void => {
      if (document.visibilityState === 'visible') void transport.renewIfNeeded().catch(() => undefined)
    }
    renew()
    const timer = setInterval(renew, 60_000)
    window.addEventListener('online', renew)
    document.addEventListener('visibilitychange', renew)
    return () => { clearInterval(timer); window.removeEventListener('online', renew); document.removeEventListener('visibilitychange', renew) }
  }, [authenticated])
  useEffect(() => {
    let active = true
    const scanned = (): void => {
      let ticket: string | null
      try { ticket = takeLoginTicket() } catch (e) { setError(e instanceof Error ? e.message : '扫码登录失败。'); return }
      if (ticket === null) return
      setBusy(true); setScanning(true); setError(null)
      // Same-document scans reuse this tab's verified editor. Copied tabs were
      // already separated by startup recovery before this handler can sign in.
      void recovery.catch(() => false).then(() => transport.loginTicket(ticket!)).then(async () => {
        if (!active) return
        await openWorkspace(); setAuthenticated(true)
      }).catch(e => { if (active) setError(e instanceof Error ? e.message : '扫码登录失败。') })
        .finally(() => { ticket = null; if (active) { setBusy(false); setScanning(false) } })
    }
    window.addEventListener('hashchange', scanned)
    return () => { active = false; window.removeEventListener('hashchange', scanned) }
  }, [])
  const login = async (token: string): Promise<void> => {
    if (busy || restoring) return
    setBusy(true); setError(null)
    retryStartup = null
    try {
      await transport.login(token)
      await openWorkspace()
      setAuthenticated(true)
    } catch (e) { setError(e instanceof TypeError ? '暂时无法连接，请检查网络后重试。' : e instanceof Error ? e.message : '登录失败，请重试。') }
    finally { setBusy(false) }
  }
  const current = adapter
  const errorMessage = authenticated && error ? t(error) : null
  const noticeMessage = authenticated && recoveryNotice ? t(recoveryNotice) : null
  const errorToast = useMemo<AppToastValue | null>(() => errorMessage === null ? null : {
    message: errorMessage,
    tone: 'danger',
    persistence: 'until-closed'
  }, [errorMessage])
  const recoveryToast = useMemo<AppToastValue | null>(() => noticeMessage === null ? null : {
    message: noticeMessage,
    tone: 'neutral',
    persistence: 'until-closed'
  }, [noticeMessage])
  if (readyLanguageApi !== languageApi || (restoring && !current)) return <div className="language-bootstrap" aria-busy="true" />
  return <>
    <LanguagePreferenceReadNotice />
    <WebConnectionRecovery transport={transport} enabled={authenticated} onNotice={setRecoveryNotice}>
      {authenticated && restoreDrafts && <Dialog.Root open onOpenChange={() => setRestoreDrafts(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay app-dialog-overlay" />
          <AppDialogContent>
            <AppDialogHeader hideClose title={t('恢复旧版草稿？')}
              description={t('此浏览器保存了旧版会话草稿。恢复后仅在这个标签页中可用。选择暂不恢复会保留原稿。')} />
            <AppDialogFooter>
              <button type="button" className="quiet-button" onClick={() => setRestoreDrafts(null)}>{t('暂不恢复')}</button>
              <button type="button" className="primary-button" onClick={() => {
                try { restoreDrafts() }
                catch { setError('未能恢复全部草稿。未恢复的原稿已保留，请刷新后重试。') }
                setRestoreDrafts(null)
              }}>{t('恢复到当前标签页')}</button>
            </AppDialogFooter>
          </AppDialogContent>
        </Dialog.Portal>
      </Dialog.Root>}
      {current && !restoreDrafts && <div className="web-authenticated-shell" hidden={!authenticated} inert={!authenticated}><ThreadClientProvider client={current.environment.client} imagePreviewSession={authenticated ? authGeneration : null}>
        <CurrentUserProfileProvider api={current.profile}>
          <BusinessApp environment={current.environment} remoteConnection={<RemoteConnectionStatus origin={transport.origin} state={authenticated ? connection : 'expired'} onLogout={() => { setError(null); void transport.logout().catch(e => setError(e instanceof Error ? e.message : '退出未完成，请重试。')) }} />} />
        </CurrentUserProfileProvider>
      </ThreadClientProvider></div>}
      {authenticated && <UploadStatus transport={transport} />}
      {errorToast && <AppToast toast={errorToast} onClose={() => setError(null)} />}
      {recoveryToast && <AppToast toast={recoveryToast} onClose={() => setRecoveryNotice(null)} />}
      {workspaceChoice && <HostWorkspacePicker transport={transport} onSelect={finishWorkspace} />}
    </WebConnectionRecovery>
    {!authenticated && <WebLogin languageApi={languageApi} hostKind={hostKind}
      status={scanning ? 'scanning' : restoring ? 'restoring' : busy ? 'submitting' : null}
      error={error} onLogin={token => { void login(token) }} />}
  </>
}

createRoot(document.getElementById('root')!).render(<StrictMode><WebEntry /></StrictMode>)

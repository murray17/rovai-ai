import { NavigationIcon } from './NavigationIcon'
import { BusyLabel } from './BusyLabel'
import { MemberEnvironmentEditor, useMemberEnvironment } from './MemberEnvironmentEditor'
import type { MemberEnvironmentEdit } from './member-environment'
import { MobileBack, useMobileLayout } from './MobileLayout'
import { assertApplied, commandCodeLabel, submitMemberRuntimeConfiguration } from './member-runtime-commands'
import { newCommandId } from '../../shared/command-id'
import { useThreadClient } from './camp-client'
import { CurrentUserProfileEditor, CurrentUserRosterEntry } from './CurrentUserProfileEditor'
import { readErrorMessage } from './error-message'
import {
  Activity,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode
} from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import * as Menu from '@radix-ui/react-dropdown-menu'
import type {
  AdapterInstallation,
  AdapterKind,
  AgentProfile,
  RuntimeStatus,
  HostPlatformKey,
  MemberRemovalPreview,
  ProductRuntimeAvailability,
  RuntimePlatformAdmission,
  StoredCommandResult
} from '@contracts'
import { parseControlledMemberAvatarRef } from '@contracts'
import { MemberAvatar } from './MemberAvatar'
import {
  AppDialogBody,
  AppDialogContent,
  AppDialogFact,
  AppDialogFactGrid,
  AppDialogFooter,
  AppDialogHeader,
  DialogControlIcon
} from './AppDialog'
import { localizeExecutionEngineTerms } from './product-copy'
import { SettingsPageHeader } from './SettingsPageHeader'
import { RuntimeStartupSettings, type RuntimeStartupLeaveGuard } from './RuntimeStartupSettings'
import { RuntimeInstallationGuide } from './RuntimeInstallationGuide'
import { runtimeInstallGuide } from './runtime-install-guide'
import { invalidateManagedAvatarObjectUrl } from './managed-avatar-cache'
import {
  MemberRuntimeParameters,
  runtimeDraftForMember,
  runtimeEditorInstallation,
  type MemberRuntimeDraft
} from './MemberRuntimeParameters'
import {
  memberRuntimePresentation,
  runtimePlatformAdmissionAllowsUse,
  runtimePlatformAdmissionFor,
  runtimeProductPresentation
} from './runtime-status'
import {
  openRuntimeModelCatalog,
  requestProductRuntimeCheck,
  runtimeCheckFeedback,
  type RuntimeCheckFeedbackMessage
} from './runtime-check'
import { RuntimeFailureNotice } from './RuntimeFailureNotice'
import {
  type PendingRuntimeSubmission,
  persistedRuntimeChangeDisposition,
  persistedRuntimeConfigurationKey,
  submittedRuntimeConfigurationKey
} from './member-runtime-conflict'
import type { MemberWorkspaceTab } from './MemberSidebar'
import {
  VISIBLE_PRODUCT_RUNTIMES,
  visibleProductRuntimes,
  PRODUCT_RUNTIME_LOGOS,
  adapterLabel
} from './runtime-products'
import { MemberRuntimePicker } from './MemberRuntimePicker'
import { MemberRuntimeApplyDialog, RuntimeApplyIcon, type RuntimeApplySource } from './MemberRuntimeApplyDialog'
import type { RuntimeApplyEditorState } from './member-runtime-apply'

import { MemberSidebar } from './MemberSidebar'
import { MemberRosterLayout } from './MemberRosterLayout'
import {
  MemberIdentityEditor,
  type MemberIdentityEditorHandle
} from './MemberIdentityEditor'
import { saveMemberIdentity } from './member-identity-save'
import type { IdentityDraft } from './member-identity-draft'
import { UiText, uiAttribute } from './interface-language'
export { hasDuplicateMemberDisplayName } from './member-identity-draft'

type MembersViewProps = {
  agents: AgentProfile[]
  topNotices?: ReactNode
  installations: AdapterInstallation[]
  runtimeAvailability: ProductRuntimeAvailability[]
  hostPlatform?: HostPlatformKey | null
  runtimePlatformAdmission?: RuntimePlatformAdmission[]
  runtimeDiscoveryPending: boolean
  selectedAgentId: string | null
  activeTab: MemberWorkspaceTab
  runtimeFocusRequest: number
  onSelectedAgentChange(agentId: string, tab: MemberWorkspaceTab): void
  onTabChange(tab: MemberWorkspaceTab): void
  onReload(): Promise<void>
  onProfileCommitted?(profile: AgentProfile): void
  onOpenRuntimeSettings(): void
  onEditCommonEnvironment?(kind: AdapterKind, member: AgentProfile): void
  onCreateWithAI?(): Promise<boolean>
  onMessageMember?(agentId: string): void
}

type GuardedTransition = {
  action(): void | Promise<void>
  resolve(continued: boolean): void
}

export type MembersViewHandle = {
  requestTransition(
    action: () => void | Promise<void>
  ): Promise<boolean>
  requestCreate(trigger: HTMLButtonElement): void
  showSelectedMember(): void
}

type MemberEditorHandle = { discard(): void }
const PERSONAL_EDITOR_KEY = 'current-user-profile'

export const MembersView = forwardRef<MembersViewHandle, MembersViewProps>(
  function MembersView(props, ref) {
    const { agents, selectedAgentId, onSelectedAgentChange } = props
    const mobile = useMobileLayout()
    const [mobileDetail, setMobileDetail] = useState(props.activeTab === 'runtime')
    const [visited, setVisited] = useState<string[]>([])
    const [hasNewDraft, setHasNewDraft] = useState(false)
    const [creating, setCreating] = useState(false)
    const [creatingWithAI, setCreatingWithAI] = useState(false)
    const [personalSelected, setPersonalSelected] = useState(false)
    const [personalVisited, setPersonalVisited] = useState(false)
    const creatingRef = useRef(creating)
    creatingRef.current = creating
    const [runtimeFocus, setRuntimeFocus] = useState(0)
    const [states, setStates] = useState<
      Record<string, RuntimeApplyEditorState & { dirty: boolean }>
    >({})
    const [applySource, setApplySource] = useState<RuntimeApplySource | null>(null)
    const [applyingRuntime, setApplyingRuntime] = useState(false)
    const applyingRuntimeRef = useRef(false)
    const updateApplyingRuntime = useCallback((value: boolean): void => {
      applyingRuntimeRef.current = value
      setApplyingRuntime(value)
    }, [])
    const [pending, setPending] = useState<GuardedTransition | null>(null)
    const pendingRef = useRef<GuardedTransition | null>(null)
    const editors = useRef(new Map<string, MemberEditorHandle>())
    const liveMembers = agents.filter(
      (agent) => agent.presence !== 'removed' && agent.removedAt === null
    )
    const ids = [
      ...new Set([...visited, ...(selectedAgentId ? [selectedAgentId] : [])])
    ].filter((id) => liveMembers.some((agent) => agent.agentId === id))
    useEffect(() => {
      setPersonalSelected(false)
      if (selectedAgentId)
        setVisited((current) =>
          current.includes(selectedAgentId)
            ? current
            : [...current, selectedAgentId]
        )
    }, [selectedAgentId])
    const activeStates = Object.entries(states)
      .filter(([id]) =>
        id === PERSONAL_EDITOR_KEY ? personalVisited : id === 'new-member'
          ? hasNewDraft
          : liveMembers.some((agent) => agent.agentId === id)
      )
      .map(([, state]) => state)
    const dirty = hasNewDraft || activeStates.some((state) => state.dirty)
    const busy = applyingRuntime || activeStates.some((state) => state.busy)
    const stateRef = useRef({ dirty, busy })
    stateRef.current = { dirty, busy }
    const showSelectedMember = (): void => {
      setCreating(false)
      setPersonalSelected(false)
    }
    const select = (
      id: string,
      tab: MemberWorkspaceTab,
      focusRuntime = false
    ): void => {
      setMobileDetail(true)
      showSelectedMember()
      onSelectedAgentChange(id, tab)
      if (focusRuntime) setRuntimeFocus((value) => value + 1)
    }
    const create = (): void => {
      setMobileDetail(true)
      setPersonalSelected(false)
      setHasNewDraft(true)
      setCreating(true)
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLInputElement>(
            '.member-editor-page:not([hidden]) .member-identity-form input'
          )
          ?.focus()
      )
    }
    const updateState = useCallback(
      (id: string, dirty: boolean, busy: boolean, runtimeDirty = false): void => {
        setStates((current) =>
          current[id]?.dirty === dirty && current[id]?.busy === busy && current[id]?.runtimeDirty === runtimeDirty
            ? current
            : { ...current, [id]: { dirty, busy, runtimeDirty } }
        )
      },
      []
    )
    const updatePersonalState = useCallback((dirty: boolean, busy: boolean): void => {
      updateState(PERSONAL_EDITOR_KEY, dirty, busy)
    }, [updateState])
    const requestTransition = useCallback(
      (
        action: () => void | Promise<void>
      ): Promise<boolean> => {
        if (stateRef.current.busy || applyingRuntimeRef.current || pendingRef.current)
          return Promise.resolve(false)
        if (!stateRef.current.dirty)
          return Promise.resolve()
            .then(action)
            .then(() => true)
        return new Promise((resolve) => {
          const next = { action, resolve }
          pendingRef.current = next
          setPending(next)
        })
      },
      []
    )
    useImperativeHandle(ref, () => ({
      requestTransition,
      requestCreate: create,
      showSelectedMember
    }))
    useEffect(() => {
      const guard = (event: BeforeUnloadEvent): void => {
        if (stateRef.current.dirty || stateRef.current.busy || applyingRuntimeRef.current) {
          event.preventDefault()
          event.returnValue = ''
        }
      }
      window.addEventListener('beforeunload', guard)
      return () => {
        window.removeEventListener('beforeunload', guard)
        pendingRef.current?.resolve(false)
      }
    }, [])
    const continueEditing = (): void => {
      const value = pendingRef.current
      pendingRef.current = null
      setPending(null)
      value?.resolve(false)
    }
    const discardAndContinue = async (): Promise<void> => {
      const value = pendingRef.current
      if (!value || busy) return
      pendingRef.current = null
      setPending(null)
      editors.current.forEach((editor) => editor.discard())
      setHasNewDraft(false)
      setCreating(false)
      try {
        await value.action()
        value.resolve(true)
      } catch {
        value.resolve(false)
      }
    }
    const openRuntimeApply = (agent: AgentProfile): void => {
      if (!agent.runtimeConfiguration || stateRef.current.busy || applyingRuntimeRef.current) return
      setApplySource(structuredClone({ ...agent, runtimeConfiguration: agent.runtimeConfiguration }))
    }
    return (
      <>
        <MemberRosterLayout>
          <MemberSidebar
            agents={agents}
            runtimeAvailability={props.runtimeAvailability}
            hostPlatform={props.hostPlatform}
            runtimePlatformAdmission={props.runtimePlatformAdmission}
            runtimeDiscoveryPending={props.runtimeDiscoveryPending}
            personalEntry={<CurrentUserRosterEntry
              dirty={states[PERSONAL_EDITOR_KEY]?.dirty ?? false}
              selected={personalSelected}
              onSelect={() => { setMobileDetail(true); setPersonalVisited(true); setPersonalSelected(true) }}
            />}
            selectedAgentId={creating || personalSelected ? null : selectedAgentId}
            dirtyAgentIds={
              new Set(
                Object.entries(states)
                  .filter(([, value]) => value.dirty)
                  .map(([id]) => id)
              )
            }
            onSelect={select}
            creating={creatingWithAI}
            onCreate={() => {
              if (creatingWithAI) return
              void requestTransition(async () => {
                setCreatingWithAI(true)
                try { if (!await props.onCreateWithAI?.()) create() }
                finally { setCreatingWithAI(false) }
              })
            }}
            onManualCreate={create}
            onReload={props.onReload}
          />
          {hasNewDraft && (
            <button
              type="button"
              className={`member-editor-draft-row ${creating && !personalSelected ? 'is-selected' : ''}`}
              aria-label={uiAttribute("继续编辑新队员草稿")}
              aria-current={creating && !personalSelected ? 'true' : undefined}
              onClick={create}
            >
              <MemberAvatar
                agentId="new-member"
                avatarRef={null}
                displayName={uiAttribute("新队员")}
                size="list"
                decorative
              />
              <span><UiText zh={"新队员草稿"} /><small><UiText zh={"尚未创建"} /></small>
              </span>
            </button>
          )}
        </MemberRosterLayout>
        <section className="members-view member-editor-view" data-mobile-detail={mobile && mobileDetail || undefined}>
          {mobile && <div className="mobile-member-back"><MobileBack label={uiAttribute("返回队员列表")} onClick={() => setMobileDetail(false)} /><span><UiText zh={"队员"} /></span></div>}
          {personalVisited && <div className="member-editor-page personal-editor-page" hidden={!personalSelected}>
            {props.topNotices}
            <CurrentUserProfileEditor
              onStateChange={updatePersonalState}
              ref={(value) => {
                if (value) editors.current.set(PERSONAL_EDITOR_KEY, value)
                else editors.current.delete(PERSONAL_EDITOR_KEY)
              }}
            />
          </div>}
          {ids.map((id) => (
            <div
              key={id}
              className="member-editor-page"
              hidden={personalSelected || creating || selectedAgentId !== id}
            >
              <MemberEditor
                {...props}
                selectedAgentId={id}
                active={!personalSelected && !creating && selectedAgentId === id}
                runtimeFocusRequest={props.runtimeFocusRequest + runtimeFocus}
                ref={(value) => {
                  if (value) editors.current.set(id, value)
                  else editors.current.delete(id)
                }}
                onStateChange={updateState}
                onApplyRuntime={openRuntimeApply}
                onCreated={(profile) => select(profile.agentId, 'identity')}
                onDiscardNew={() => undefined}
              />
            </div>
          ))}
          {hasNewDraft && (
            <div className="member-editor-page" hidden={personalSelected || !creating}>
              <MemberEditor
                {...props}
                selectedAgentId={null}
                active={!personalSelected && creating}
                ref={(value) => {
                  if (value) editors.current.set('new-member', value)
                  else editors.current.delete('new-member')
                }}
                onStateChange={updateState}
                onApplyRuntime={openRuntimeApply}
                onCreated={(profile) => {
                  setHasNewDraft(false)
                  if (creatingRef.current) select(profile.agentId, 'identity')
                }}
                onDiscardNew={() => {
                  setHasNewDraft(false)
                  setCreating(false)
                }}
              />
            </div>
          )}
          {!personalSelected && !creating && !ids.includes(selectedAgentId ?? '') && (
            <div className="member-editor-empty">
              {props.topNotices}
              <h1><UiText zh={"建立第一位队员"} /></h1>
              <p><UiText zh={"从名称和职责开始，运行配置可以稍后补充。"} /></p>
              <button
                className="member-editor-primary"
                type="button"
                onClick={create}
              ><UiText zh={"新增队员"} /></button>
            </div>
          )}
        </section>
        <Dialog.Root
          open={pending !== null}
          onOpenChange={(open) => !open && continueEditing()}
        >
          <Dialog.Portal>
            <Dialog.Overlay className="dialog-overlay app-dialog-overlay" />
            <AppDialogContent
              className="member-leave-dialog"
              tone="attention"
              aria-describedby="member-leave-description"
            >
              <AppDialogHeader
                title={uiAttribute("放弃未保存的更改？")}
                description={uiAttribute("个人资料、队员信息或运行配置尚未保存，离开后这些修改将丢失。")}
                descriptionId="member-leave-description"
                icon="warning"
                closeLabel={uiAttribute("继续编辑")}
              />
              <AppDialogFooter>
                <button
                  className="quiet-button"
                  type="button"
                  autoFocus
                  data-dialog-autofocus
                  onClick={continueEditing}
                ><UiText zh={"继续编辑"} /></button>
                <button
                  className="danger-button"
                  type="button"
                  disabled={busy}
                  onClick={() => void discardAndContinue()}
                ><UiText zh={"放弃更改"} /></button>
              </AppDialogFooter>
            </AppDialogContent>
          </Dialog.Portal>
        </Dialog.Root>
        {applySource && <MemberRuntimeApplyDialog
          source={applySource} agents={agents} installations={props.installations} editorStates={states}
          environment={{ hostPlatform: props.hostPlatform ?? null, admissions: props.runtimePlatformAdmission ?? [] }}
          onBusyChange={updateApplyingRuntime} onReload={props.onReload} onProfileCommitted={props.onProfileCommitted}
          onClose={() => setApplySource(null)}
        />}
      </>
    )
  }
)

const MemberEditor = forwardRef<
  MemberEditorHandle,
  MembersViewProps & {
    active: boolean
    onStateChange(id: string, dirty: boolean, busy: boolean, runtimeDirty: boolean): void
    onApplyRuntime(agent: AgentProfile): void
    onCreated(profile: AgentProfile): void
    onDiscardNew(): void
  }
>(function MemberEditor(
  {
    agents,
    topNotices,
    installations,
    runtimeAvailability,
    hostPlatform = null,
    runtimePlatformAdmission = [],
    runtimeDiscoveryPending,
    selectedAgentId,
    activeTab,
    active,
    runtimeFocusRequest,
    onTabChange,
    onReload,
    onProfileCommitted,
    onOpenRuntimeSettings,
    onEditCommonEnvironment,
    onMessageMember,
    onStateChange,
    onApplyRuntime,
    onCreated,
    onDiscardNew
  },
  ref
) {
  const client = useThreadClient()
  const activeRef = useRef(active)
  activeRef.current = active
  const authoritative =
    agents.find((agent) => agent.agentId === selectedAgentId) ?? null
  const [accepted, setAccepted] = useState<AgentProfile | null>(null)
  const selectedAgent =
    accepted && (!authoritative || accepted.version > authoritative.version)
      ? accepted
      : authoritative
  const [removal, setRemoval] = useState<{
    preview: MemberRemovalPreview
    displayName: string
    confirmationName: string
  } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [identityDirty, setIdentityDirty] = useState(false)
  const [runtimeDirty, setRuntimeDirty] = useState(false)
  const [draftAvatar, setDraftAvatar] = useState(
    selectedAgent?.avatarRef ?? null
  )
  const identityRef = useRef<MemberIdentityEditorHandle>(null)
  const runtimeRef = useRef<MemberRuntimeFormHandle>(null)
  const pageRef = useRef<HTMLDivElement>(null)
  useImperativeHandle(ref, () => ({
    discard: () => {
      identityRef.current?.discard()
      runtimeRef.current?.discard()
    }
  }))
  useEffect(() => {
    onStateChange(
      selectedAgentId ?? 'new-member',
      identityDirty || runtimeDirty,
      busy !== null,
      runtimeDirty
    )
  }, [selectedAgentId, identityDirty, runtimeDirty, busy, onStateChange])
  const openRuntime = (): void => {
    onTabChange('runtime')
    requestAnimationFrame(() => {
      const control = pageRef.current?.querySelector<HTMLButtonElement>(
        '[data-member-runtime-select]'
      )
      control?.scrollIntoView({ block: 'center' })
      control?.focus({ preventScroll: true })
    })
  }
  useEffect(() => {
    if (!active) return
    if (activeTab === 'runtime') openRuntime()
    else pageRef.current?.scrollTo({ top: 0 })
  }, [active, runtimeFocusRequest])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 3200)
    return () => clearTimeout(timer)
  }, [notice])
  const runCommand = async (
    busyKey: string,
    method:
      | 'members.create'
      | 'members.update'
      | 'members.avatar.set'
      | 'members.runtime.set'
      | 'members.runtime.clear'
      | 'members.presence.set'
      | 'members.remove'
      | 'members.reorder',
    command: unknown,
    appliedReloadFailurePrefix?: string
  ): Promise<StoredCommandResult> => {
    setBusy(busyKey)
    setError(null)
    try {
      const result = method === 'members.runtime.set'
        ? await submitMemberRuntimeConfiguration(command as { adapterKind: AdapterKind }, client.request)
        : await client.request<StoredCommandResult>(method, {
          commandId: newCommandId(),
          command
        })
      assertApplied(result)
      const version = result.payload.version
      if (selectedAgent && typeof version === 'number') {
        const next = { ...selectedAgent, version }
        if (method === 'members.runtime.clear') next.runtimeConfiguration = null
        if (method === 'members.runtime.set') {
          const input = command as {
            adapterKind: AdapterKind
            model: import('@contracts').ModelSelection
            permissions: import('@contracts').AdapterPermissionConfig
          }
          next.runtimeConfiguration = {
            adapterKind: input.adapterKind,
            model: input.model,
            permissions: input.permissions
          }
        }
        if (method === 'members.presence.set')
          next.presence = (command as { presence: 'present' | 'away' }).presence
        setAccepted(next)
      }
      try {
        await onReload()
      } catch (reloadError) {
        if (!appliedReloadFailurePrefix) throw reloadError
        setError(`${appliedReloadFailurePrefix}：${errorMessage(reloadError)}`)
      }
      return result
    } catch (nextError) {
      if (!busyKey.startsWith('runtime')) setError(errorMessage(nextError))
      throw nextError
    } finally {
      setBusy(null)
    }
  }

  const closeRemovalDialog = (): void => setRemoval(null)
  const saveRuntime = async (
    adapterKind: AdapterKind,
    draft: MemberRuntimeDraft | null,
    environment?: MemberEnvironmentEdit
  ): Promise<void> => {
    if (!selectedAgent) return
    await runCommand(
      'runtime',
      'members.runtime.set',
      {
        agentId: selectedAgent.agentId,
        expectedVersion: selectedAgent.version,
        adapterKind,
        ...(environment ? { environment } : {}),
        ...(draft
          ? {
              model: draft.model,
              permissions: draft.permissions
            }
          : {})
      },
      uiAttribute('运行配置已保存，但页面未能重新载入最新值')
    )
  }

  const clearRuntime = async (): Promise<void> => {
    if (!selectedAgent) return
    await runCommand(
      'runtime-clear',
      'members.runtime.clear',
      {
        agentId: selectedAgent.agentId,
        expectedVersion: selectedAgent.version
      },
      uiAttribute('运行配置已清除，但页面未能重新载入最新值')
    )
  }

  const changePresence = async (
    presence: 'present' | 'away'
  ): Promise<void> => {
    if (!selectedAgent) return
    await runCommand(`presence-${presence}`, 'members.presence.set', {
      agentId: selectedAgent.agentId,
      expectedVersion: selectedAgent.version,
      presence
    })
    setNotice(
      presence === 'present'
        ? uiAttribute("{0} 已归队。", String(selectedAgent.displayName))
        : uiAttribute("{0} 已暂离。", String(selectedAgent.displayName))
    )
  }

  const previewRemoval = async (): Promise<void> => {
    if (!selectedAgent) return
    setBusy('remove-preview')
    setError(null)
    try {
      const preview = await client.request<MemberRemovalPreview>(
        'members.removalPreview',
        {
          agentId: selectedAgent.agentId
        }
      )
      if (activeRef.current)
        setRemoval({
          preview,
          displayName: preview.displayName,
          confirmationName: ''
        })
    } catch (nextError) {
      setError(errorMessage(nextError))
    } finally {
      setBusy(null)
    }
  }

  const confirmRemoval = async (): Promise<void> => {
    if (!removal || busy || !removal.preview.removable || removal.confirmationName !== removal.displayName) return
    await runCommand('remove', 'members.remove', {
      agentId: removal.preview.agentId,
      expectedVersion: removal.preview.version,
      confirmationName: removal.confirmationName
    })
    setNotice(uiAttribute("{0} 已移除，历史身份与记录继续保留。", String(removal.displayName)))
    setRemoval(null)
  }

  const refreshRemovalPreview = async (): Promise<void> => {
    if (!removal || busy) return
    const agentId = removal.preview.agentId
    setBusy('remove-preview')
    setError(null)
    try {
      const preview = await client.request<MemberRemovalPreview>('members.removalPreview', { agentId })
      setRemoval((current) => current?.preview.agentId === agentId ? {
        preview,
        displayName: preview.displayName,
        confirmationName: current.displayName === preview.displayName ? current.confirmationName : ''
      } : current)
    } catch (nextError) {
      setError(errorMessage(nextError))
    } finally {
      setBusy(null)
    }
  }

  const saveIdentity = async (
    draft: IdentityDraft,
    avatarRef: string | null,
    onCommitted: (profile: AgentProfile) => void
  ): Promise<AgentProfile> => {
    setBusy('identity')
    setError(null)
    try {
      const profile = await saveMemberIdentity({
        agent: selectedAgent,
        draft,
        avatarRef,
        request: (method, command) =>
          client.request<StoredCommandResult>(method, {
            commandId: newCommandId(),
            command
          }),
        onCommitted: (profile) => {
          const next = selectedAgent
            ? profile
            : {
                ...profile,
                memberOrder:
                  Math.max(-1, ...agents.map((agent) => agent.memberOrder)) + 1
              }
          onCommitted(next)
          setAccepted(next)
          onProfileCommitted?.(next)
        }
      })
      if (
        selectedAgent?.avatarRef &&
        selectedAgent.avatarRef !== profile.avatarRef &&
        parseControlledMemberAvatarRef(selectedAgent.avatarRef)?.kind ===
          'managed'
      )
        await invalidateManagedAvatarObjectUrl(selectedAgent.avatarRef, undefined, client.memberAvatars.read)
      try {
        await onReload()
      } catch (issue) {
        setNotice(uiAttribute("队员信息已保存，列表暂未刷新：{0}", String(errorMessage(issue))))
      }
      if (!selectedAgentId) onCreated(profile)
      return profile
    } catch (issue) {
      void onReload().catch(() => undefined)
      throw issue
    } finally {
      setBusy(null)
    }
  }
  return (
    <>
      <div className="member-detail-scroll" ref={pageRef}>
        <div className="member-detail-page">
          {selectedAgent ? (
            <MemberDetailHeader
              agent={{ ...selectedAgent, avatarRef: draftAvatar }}
              busy={busy}
              onEditAvatar={trigger => identityRef.current?.openAvatar(trigger)}
              onPresence={changePresence}
              onMessage={onMessageMember ? () => onMessageMember(selectedAgent.agentId) : undefined}
              onRemove={() => void previewRemoval()}
            />
          ) : (
            <header className="member-detail-header member-editor-member-header member-profile-hero">
              <div className="member-profile-main">
                <button className="member-avatar-trigger" type="button" aria-label={uiAttribute('更换头像')} onClick={event => identityRef.current?.openAvatar(event.currentTarget)}>
                  <MemberAvatar agentId="new-member" avatarRef={draftAvatar} displayName={uiAttribute('新队员')} size="profile" decorative className="member-detail-avatar" />
                </button>
                <div className="member-profile-copy">
                  <div className="member-profile-title"><h1>{uiAttribute('新增队员')}</h1></div>
                  <p className="member-profile-role">{uiAttribute('设置这位队员的长期身份')}</p>
                  <div className="member-profile-avatar-actions">
                    <button className="member-editor-image-button" type="button" onClick={event => identityRef.current?.openAvatar(event.currentTarget)}>{uiAttribute('更换头像')}</button>
                  </div>
                </div>
              </div>
            </header>
          )}
          {notice && (
            <p className="member-editor-inline-notice" role="status">
              {notice}
            </p>
          )}
          {topNotices}
          {error && (
            <div className="inline-error" role="alert">
              {error}
            </div>
          )}
          <MemberIdentityEditor
            ref={identityRef}
            agent={selectedAgent}
            agents={agents}
            busy={busy !== null}
            onDirtyChange={setIdentityDirty}
            onAvatarChange={setDraftAvatar}
            onDiscardNew={onDiscardNew}
            onSubmit={saveIdentity}
          />
          <section
            className="member-editor-section member-editor-runtime"
            aria-label={uiAttribute("运行配置")}
          >
            <div className="member-editor-section-heading">
              <h2><UiText zh={"运行配置"} /></h2>

            </div>
            {selectedAgent ? (
              <MemberRuntimeForm
                ref={runtimeRef}
                active={active}
                agent={selectedAgent}
                installations={installations}
                runtimeAvailability={runtimeAvailability}
                hostPlatform={hostPlatform}
                runtimePlatformAdmission={runtimePlatformAdmission}
                runtimeDiscoveryPending={runtimeDiscoveryPending}
                busy={busy}
                onDirtyChange={setRuntimeDirty}
                onSave={saveRuntime}
                onClear={clearRuntime}
                onReload={onReload}
                onOpenRuntimeSettings={onOpenRuntimeSettings}
                onEditCommonEnvironment={onEditCommonEnvironment}
                onApplyToOthers={onApplyRuntime}
              />
            ) : (
              <p className="member-editor-new-runtime"><UiText zh={"创建队员后，可在这里选择智能体、模型与权限。"} /></p>
            )}
          </section>
        </div>
      </div>
      <Dialog.Root
        open={removal !== null}
        onOpenChange={(open) =>
          !open && busy !== 'remove' && closeRemovalDialog()
        }
      >
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay app-dialog-overlay" />
          <AppDialogContent
            tone="danger"
            aria-describedby="remove-member-description"
          >
            <AppDialogHeader
              title={uiAttribute("永久移除“{0}”？", String(removal?.displayName ?? uiAttribute('队员')))}
              description={uiAttribute("移除后将不能继续参与协作；历史身份与记录保留。")}
              descriptionId="remove-member-description"
              icon="user"
              kicker={uiAttribute("需要名称确认")}
              closeDisabled={busy === 'remove'}
            />
            {removal && (
              <>
                <AppDialogBody>
                  {error && (
                    <div className="inline-error" role="alert">
                      {error}
                    </div>
                  )}
                  <AppDialogFactGrid>
                    <AppDialogFact label={uiAttribute("当前会话")}>
                      {removal.preview.currentThreadMembershipCount}<UiText zh={" 个"} /></AppDialogFact>
                    {removal.preview.openAssignedTaskCount !== undefined && <AppDialogFact label={uiAttribute("未完成任务")}>
                      {removal.preview.openAssignedTaskCount}<UiText zh={" 个将释放"} /></AppDialogFact>}
                    <AppDialogFact label={uiAttribute("会话将变空")}>
                      {removal.preview.soleMemberThreadCount}<UiText zh={" 个"} /></AppDialogFact>
                  </AppDialogFactGrid>
                  {removal.preview.affectedThreads.length > 0 && (
                    <div className="member-removal-threads" aria-label={uiAttribute('受影响的会话')}>
                      {removal.preview.affectedThreads.map((thread) => (
                        <div key={thread.threadId}>
                          <span>{thread.title || uiAttribute('未命名会话')}</span>
                          <small>{thread.remainingMemberCount === 0
                            ? uiAttribute('将暂无队员')
                            : thread.wasDefaultLead
                              ? thread.nextDefaultLeadDisplayName
                                ? uiAttribute('队长交给{0}', thread.nextDefaultLeadDisplayName)
                                : uiAttribute('队员均暂离')
                              : uiAttribute('移出此会话')}</small>
                        </div>
                      ))}
                    </div>
                  )}
                  {removal.preview.nonTerminalAgentRunCount > 0 && (
                    <div
                      className="inline-error app-dialog-blocker"
                      role="alert"
                    ><UiText zh={"仍有 "} />{removal.preview.nonTerminalAgentRunCount}{' '}<UiText zh={"个未结束的执行，当前不能移除。"} /></div>
                  )}
                  <label className="field-label app-dialog-confirm-field"><span><UiText zh={"输入 "} /><code>{removal.displayName}</code><UiText zh={" 以确认"} /></span><input
                      value={removal.confirmationName}
                      onChange={(event) =>
                        setRemoval({
                          ...removal,
                          confirmationName: event.target.value
                        })
                      }
                      autoFocus
                      data-dialog-autofocus
                      autoComplete="off"
                    />
                    <small><UiText zh={"区分大小写"} /></small>
                  </label>
                </AppDialogBody>
                <AppDialogFooter>
                  {(!removal.preview.removable || error) && (
                    <button className="quiet-button" type="button" disabled={busy !== null} aria-busy={busy === 'remove-preview'}
                      onClick={() => void refreshRemovalPreview()}>
                      <BusyLabel busy={busy === 'remove-preview'}>{uiAttribute('重新读取影响')}</BusyLabel>
                    </button>
                  )}
                  <Dialog.Close
                    className="quiet-button"
                    type="button"
                    disabled={busy === 'remove'}
                  ><UiText zh={"取消"} /></Dialog.Close>
                  <button
                    className="danger-button"
                    type="button"
                    disabled={
                      !removal.preview.removable ||
                      removal.confirmationName !== removal.displayName ||
                      busy !== null
                    }
                    aria-busy={busy === 'remove'}
                    onClick={() => void confirmRemoval().catch(() => undefined)}
                  >
                    <BusyLabel busy={busy === 'remove'}>{uiAttribute("永久移除队员")}</BusyLabel>
                  </button>
                </AppDialogFooter>
              </>
            )}
          </AppDialogContent>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
})

export function memberIdentityTargetAgent(
  mode: 'create' | 'edit' | null,
  selectedAgent: AgentProfile | null
): AgentProfile | null {
  return mode === 'edit' ? selectedAgent : null
}

function MemberDetailHeader({
  agent,
  busy,
  onEditAvatar,
  onPresence,
  onMessage,
  onRemove
}: {
  agent: AgentProfile
  busy: string | null
  onEditAvatar(trigger: HTMLButtonElement): void
  onMessage?(): void
  onPresence(presence: 'present' | 'away'): Promise<void>
  onRemove(trigger: HTMLButtonElement): void
}): React.JSX.Element {
  const menuTriggerRef = useRef<HTMLButtonElement>(null)
  const editAvatarAfterMenu = useRef(false)
  return (
    <header className="member-detail-header member-editor-member-header member-profile-hero">
      <div className="member-profile-main">
        <button className="member-avatar-trigger" type="button" aria-label={uiAttribute('更换头像')} disabled={busy !== null} onClick={event => onEditAvatar(event.currentTarget)}>
          <MemberAvatar agentId={agent.agentId} avatarRef={agent.avatarRef} displayName={agent.displayName} size="profile" decorative className="member-detail-avatar" />
        </button>
        <div className="member-profile-copy">
          <div className="member-profile-title"><h1>{agent.displayName}</h1><span className={`member-presence-label presence-${agent.presence}`}>{memberPresenceLabel(agent.presence)}</span></div>
          <p className="member-profile-role">{agent.teamRole || uiAttribute('团队角色未设置')}</p>
          <div className="member-profile-avatar-actions">
            <button className="member-editor-image-button" type="button" disabled={busy !== null} onClick={event => onEditAvatar(event.currentTarget)}>{uiAttribute('更换头像')}</button>
          </div>
        </div>
      </div>
      <div className="member-profile-tools">
        {onMessage && agent.presence === 'present' && <button type="button" className="member-editor-icon-button"
          disabled={busy !== null} title={uiAttribute('发消息给{0}', agent.displayName)} aria-label={uiAttribute('发消息给{0}', agent.displayName)}
          onClick={onMessage}>
          <span className="member-message-glyph" aria-hidden="true"><NavigationIcon name="messages" /></span>
        </button>}
        <Menu.Root>
          <Menu.Trigger asChild>
            <button
              ref={menuTriggerRef}
              className="member-editor-icon-button"
              type="button"
              aria-label={uiAttribute("管理 {0}", String(agent.displayName))}
              disabled={busy !== null}
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <circle cx="4.5" cy="10" r="1.3" />
                <circle cx="10" cy="10" r="1.3" />
                <circle cx="15.5" cy="10" r="1.3" />
              </svg>
            </button>
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content
              className="member-editor-menu"
              align="end"
              sideOffset={6}
              onCloseAutoFocus={event => {
                if (!editAvatarAfterMenu.current) return
                editAvatarAfterMenu.current = false
                event.preventDefault()
                if (menuTriggerRef.current) onEditAvatar(menuTriggerRef.current)
              }}
            >
              <Menu.Item
                className="member-editor-menu-item"
                onSelect={() => { editAvatarAfterMenu.current = true }}
              ><UiText zh={"更换头像"} /></Menu.Item>
              <Menu.Item
                className="member-editor-menu-item"
                onSelect={() =>
                  void onPresence(
                    agent.presence === 'present' ? 'away' : 'present'
                  ).catch(() => undefined)
                }
              >
                {agent.presence === 'present' ? uiAttribute("暂时离队") : uiAttribute("归队")}
              </Menu.Item>
              <Menu.Separator className="member-editor-menu-separator" />
              <Menu.Item
                className="member-editor-menu-item member-editor-menu-danger"
                onSelect={() =>
                  onRemove(menuTriggerRef.current as HTMLButtonElement)
                }
              ><UiText zh={"永久移除队员"} /></Menu.Item>
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>
      </div>
    </header>
  )
}

const HOST_PLATFORM_LABELS: Record<HostPlatformKey, string> = {
  'macos-arm64': 'macOS Apple Silicon',
  'macos-x64': 'macOS Intel',
  'windows-x64': 'Windows x64',
  'linux-x64': 'Linux x64 Server'
}

export type MemberRuntimeFormHandle = {
  discard(): void
}

type MemberRuntimeEditorState = {
  selectedKind: AdapterKind | ''
  draft: MemberRuntimeDraft | null
}

export const MemberRuntimeForm = forwardRef<
  MemberRuntimeFormHandle,
  {
    active?: boolean
    agent: AgentProfile
    installations: AdapterInstallation[]
    runtimeAvailability: ProductRuntimeAvailability[]
    hostPlatform?: HostPlatformKey | null
    runtimePlatformAdmission?: RuntimePlatformAdmission[]
    runtimeDiscoveryPending?: boolean
    busy: string | null
    onDirtyChange?(dirty: boolean): void
    onSave(
      adapterKind: AdapterKind,
      draft: MemberRuntimeDraft | null,
      environment?: MemberEnvironmentEdit
    ): Promise<void>
    onClear(): Promise<void>
    onReload(): Promise<void>
    onOpenRuntimeSettings(): void
    onEditCommonEnvironment?(kind: AdapterKind, member: AgentProfile): void
    onApplyToOthers?(agent: AgentProfile): void
  }
>(function MemberRuntimeForm(
  {
    active = true,
    agent,
    installations,
    runtimeAvailability,
    hostPlatform = null,
    runtimePlatformAdmission = [],
    runtimeDiscoveryPending = false,
    busy,
    onDirtyChange,
    onSave,
    onClear,
    onReload,
    onOpenRuntimeSettings,
    onEditCommonEnvironment,
    onApplyToOthers
  },
  ref
): React.JSX.Element {
  const client = useThreadClient()
  const runtimeSelectId = useId()
  const initialStateRef = useRef<MemberRuntimeEditorState | null>(null)
  if (!initialStateRef.current)
    initialStateRef.current = runtimeEditorState(agent, installations)
  const [selectedKind, setSelectedKind] = useState<AdapterKind | ''>(
    initialStateRef.current.selectedKind
  )
  const [draft, setDraft] = useState<MemberRuntimeDraft | null>(
    initialStateRef.current.draft
  )
  const [baselineStateKey, setBaselineStateKey] = useState(() =>
    runtimeEditorStateKey(initialStateRef.current as MemberRuntimeEditorState)
  )
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [conflict, setConflict] = useState(false)
  const agentIdRef = useRef(agent.agentId)
  const persistedRuntimeKeyRef = useRef(persistedRuntimeKey(agent))
  const pendingSubmissionRef = useRef<PendingRuntimeSubmission | null>(null)
  const submittingRef = useRef(false)
  const [submitting, setSubmitting] = useState(false)
  const currentStateKey = runtimeEditorStateKey({ selectedKind, draft })
  const environment = useMemberEnvironment(agent.agentId, selectedKind, agent.version, draft?.model, hostPlatform === 'windows-x64', active)
  const dirty = currentStateKey !== baselineStateKey || environment.dirty
  const availability =
    runtimeAvailability.find((item) => item.runtimeKind === selectedKind) ??
    null
  const selectedAdmission = selectedKind
    ? runtimePlatformAdmissionFor(
        hostPlatform,
        runtimePlatformAdmission,
        selectedKind
      )
    : null
  const persistedAdmission = agent.runtimeConfiguration
    ? runtimePlatformAdmissionFor(
        hostPlatform,
        runtimePlatformAdmission,
        agent.runtimeConfiguration.adapterKind
      )
    : null
  const installation = useMemo(
    () =>
      selectedKind
        ? runtimeEditorInstallation(installations, selectedKind)
        : null,
    [installations, selectedKind]
  )
  const runtimeMutationAdmission = selectedKind
    ? selectedAdmission
    : persistedAdmission
  const persistedRuntimeLocked =
    agent.runtimeConfiguration !== null &&
    (!VISIBLE_PRODUCT_RUNTIMES.includes(agent.runtimeConfiguration.adapterKind) ||
      (hostPlatform !== null &&
        !runtimePlatformAdmissionAllowsUse(persistedAdmission)))
  const runtimeMutationAllowed =
    !persistedRuntimeLocked &&
    (hostPlatform === null ||
      (!selectedKind && agent.runtimeConfiguration === null) ||
      runtimePlatformAdmissionAllowsUse(runtimeMutationAdmission))
  const canSave =
    dirty &&
    !conflict &&
    (!selectedKind || !environment.loading) &&
    (!selectedKind || draft !== null) &&
    runtimeMutationAllowed
  const runtimeStatus = memberRuntimePresentation(
    agent,
    selectedKind || null,
    availability,
    runtimeDiscoveryPending,
    selectedAdmission,
    hostPlatform !== null
  )
  const reportedVersion = availability?.reportedVersion?.trim() || null

  const resetFromAgent = useCallback((resetEnvironment = true): void => {
    if (resetEnvironment) environment.reset()
    const next = runtimeEditorState(agent, installations)
    setSelectedKind(next.selectedKind)
    setDraft(next.draft)
    setBaselineStateKey(runtimeEditorStateKey(next))
    setSubmitError(null)
    setConflict(false)
    agentIdRef.current = agent.agentId
    persistedRuntimeKeyRef.current = persistedRuntimeKey(agent)
    pendingSubmissionRef.current = null
  }, [agent, installations])

  useImperativeHandle(ref, () => ({ discard: resetFromAgent }), [
    resetFromAgent
  ])

  useEffect(() => {
    onDirtyChange?.(dirty)
  }, [dirty, onDirtyChange])

  useEffect(() => {
    const nextPersistedKey = persistedRuntimeKey(agent)
    if (agentIdRef.current !== agent.agentId) {
      resetFromAgent()
      return
    }
    const disposition = persistedRuntimeChangeDisposition({
      previousPersistedKey: persistedRuntimeKeyRef.current,
      nextPersistedKey,
      currentVersion: agent.version,
      pendingSubmission: pendingSubmissionRef.current,
      currentEditorStateKey: currentStateKey,
      dirty
    })
    if (disposition === 'unchanged') return
    persistedRuntimeKeyRef.current = nextPersistedKey
    if (disposition === 'saved_submission') {
      resetFromAgent(false)
      return
    }
    if (disposition === 'saved_submission_with_newer_draft') {
      const submittedEditorStateKey =
        pendingSubmissionRef.current?.editorStateKey
      pendingSubmissionRef.current = null
      if (submittedEditorStateKey) setBaselineStateKey(submittedEditorStateKey)
      setConflict(false)
      setSubmitError(null)
      return
    }
    if (disposition === 'external_conflict') {
      pendingSubmissionRef.current = null
      setConflict(true)
      setSubmitError(null)
      return
    }
    resetFromAgent()
  }, [agent, currentStateKey, dirty, resetFromAgent])

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (!canSave || (busy !== null || submitting) || submittingRef.current) return
    setSubmitError(null)
    let environmentEdit: MemberEnvironmentEdit | undefined
    try {
      if (selectedKind) environmentEdit = environment.edit()
    } catch {
      // Environment validation is already shown beside the editor.
      return
    }
    submittingRef.current = true
    setSubmitting(true)
    const pendingSubmission: PendingRuntimeSubmission = {
      baseVersion: agent.version,
      persistedKey: submittedRuntimeConfigurationKey(selectedKind, draft),
      editorStateKey: currentStateKey
    }
    pendingSubmissionRef.current = pendingSubmission
    try {
      if (selectedKind) {
        await onSave(selectedKind, draft, environmentEdit)
        await environment.savedSuccessfully()
      } else {
        await onClear()
      }
      setBaselineStateKey(currentStateKey)
      setConflict(false)
      setSubmitError(null)
    } catch (nextError) {
      if (pendingSubmissionRef.current === pendingSubmission) {
        pendingSubmissionRef.current = null
      }
      setSubmitError(errorMessage(nextError))
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  return (
    <section className="member-runtime-section">
      <form
        className="member-runtime-form"
        onSubmit={(event) => void submit(event)}
      >
        <div className="member-editor-runtime-primary">
          <MemberRuntimePicker
            id={runtimeSelectId}
            runtimeKinds={visibleProductRuntimes(hostPlatform, runtimePlatformAdmission)}
            value={selectedKind}
            disabled={(busy !== null || submitting) || persistedRuntimeLocked}
            isDisabled={(kind) =>
              hostPlatform !== null &&
              !runtimePlatformAdmissionAllowsUse(
                runtimePlatformAdmissionFor(
                  hostPlatform,
                  runtimePlatformAdmission,
                  kind
                )
              )
            }
            onChange={(nextKind) => {
              setSelectedKind(nextKind)
              const nextInstallation = nextKind
                ? runtimeEditorInstallation(installations, nextKind)
                : null
              setDraft(
                nextKind
                  ? runtimeDraftForMember(
                      agent,
                      nextKind,
                      nextInstallation,
                      false
                    )
                  : null
              )
              setSubmitError(null)
            }}
          />

          {(runtimeStatus.status !== 'available' || reportedVersion) && <div
            className={`member-editor-runtime-health-wrap status-${runtimeStatus.status}`}
            role="status"
            aria-live="polite"
          >
            <div className="member-editor-runtime-health">
              {runtimeStatus.status !== 'available' && <span
                className={`member-editor-runtime-status status-${runtimeStatus.status}`}
              >
                <i aria-hidden="true" />
                {runtimeStatus.label}
              </span>}
              {reportedVersion && <code>{reportedVersion}</code>}
            </div>
            {runtimeStatus.status !== 'available' && runtimeStatus.detail && (
              <small className="runtime-status-detail">
                {runtimeStatus.detail}
              </small>
            )}
            {selectedKind &&
              (runtimeStatus.status === 'not_installed' ||
                runtimeStatus.status === 'authentication_required' ||
                runtimeStatus.status === 'version_unsupported' ||
                runtimeStatus.status === 'unavailable') && (
                <div className="runtime-installation-action">
                  <button
                    className="quiet-button"
                    type="button"
                    onClick={onOpenRuntimeSettings}
                  ><UiText zh={"前往智能体"} /></button>
                </div>
              )}
          </div>}
        </div>

        {selectedKind && (
          <MemberRuntimeParameters
            inline
            active={active}
            adapterKind={selectedKind}
            installation={installation}
            draft={draft}
            disabled={(busy !== null || submitting) || !runtimeMutationAllowed}
            onOpenModelCatalog={(target) => openRuntimeModelCatalog(selectedKind, client.request, true, target)}
            onChange={(nextDraft) => {
              setDraft(nextDraft)
              setSubmitError(null)
            }}
          />
        )}

        {selectedKind && <MemberEnvironmentEditor environment={environment} disabled={(busy !== null || submitting) || !runtimeMutationAllowed} onEditCommon={onEditCommonEnvironment ? () => onEditCommonEnvironment(selectedKind, agent) : undefined}/> }

        {conflict && (
          <div className="member-runtime-conflict" role="alert">
            <strong><UiText zh={"运行配置已在其他操作中更新"} /></strong>
            <span><UiText zh={"当前草稿没有被覆盖。重新读取会放弃这份草稿，并载入最新保存值。"} /></span>
            <button
              className="quiet-button"
              type="button"
              onClick={() => resetFromAgent()}
            ><UiText zh={"重新读取已保存配置"} /></button>
          </div>
        )}
        {submitError && (
          <div className="inline-error" role="alert">
            {submitError}
            {submitError === commandCodeLabel('runtime_model_catalog_refresh_required') && (
              <button className="quiet-button" type="submit" disabled={!canSave || (busy !== null || submitting)}><UiText zh={"重试"} /></button>
            )}
          </div>
        )}
        <div className={`member-editor-save-row${onApplyToOthers ? ' runtime-apply-save-row' : ''}`}>
          {onApplyToOthers && <button type="button" className="quiet-button runtime-apply-entry" data-apply-entry={agent.agentId}
            disabled={dirty || conflict || (busy !== null || submitting) || !runtimeMutationAllowed || !agent.runtimeConfiguration}
            title={dirty ? uiAttribute('请先保存当前运行配置') : undefined}
            onClick={() => onApplyToOthers(agent)}>
            <span><UiText zh="应用到其他队员" /></span><RuntimeApplyIcon/>
          </button>}
          <span
            className={`member-editor-save-status ${dirty ? 'is-dirty' : ''}`}
          >
            {!runtimeMutationAllowed
              ? uiAttribute("当前平台仅可查看这份配置")
              : dirty
                ? uiAttribute("有未保存更改")
                : ''}
          </span>
          <div>
            <button
              className="member-editor-cancel"
              type="button"
              disabled={!dirty || (busy !== null || submitting)}
              onClick={() => resetFromAgent()}
            ><UiText zh={"放弃更改"} /></button>
            <button
              className="member-editor-primary member-editor-save"
              aria-label={uiAttribute("保存运行配置")}
              disabled={!canSave || (busy !== null || submitting)}
              aria-busy={busy === 'runtime' || busy === 'runtime-clear'}
            >
              <BusyLabel busy={busy === 'runtime' || busy === 'runtime-clear'}>
                <DialogControlIcon name="save" />
                {uiAttribute("保存")}
              </BusyLabel>
            </button>
          </div>
        </div>
      </form>
    </section>
  )
})

function runtimeEditorState(
  agent: AgentProfile,
  installations: AdapterInstallation[]
): MemberRuntimeEditorState {
  const selectedKind = agent.runtimeConfiguration?.adapterKind ?? ''
  if (!selectedKind) return { selectedKind: '', draft: null }
  const installation = runtimeEditorInstallation(installations, selectedKind)
  return {
    selectedKind,
    draft: runtimeDraftForMember(agent, selectedKind, installation, true)
  }
}

function runtimeEditorStateKey(state: MemberRuntimeEditorState): string {
  return JSON.stringify(state)
}

function persistedRuntimeKey(agent: AgentProfile): string {
  return persistedRuntimeConfigurationKey(agent.runtimeConfiguration)
}

export function RuntimeInstallationsPanel({
  health,
  readFailed = false,
  commonEnvironmentReturn,
  active = true,
  onLeaveGuardChange,
  onReload
}: {
  health: RuntimeStatus | null
  readFailed?: boolean
  installations: AdapterInstallation[]
  commonEnvironmentReturn?: { kind: AdapterKind; memberName: string; onBack(): void }
  active?: boolean
  onLeaveGuardChange?(guard: RuntimeStartupLeaveGuard | null): void
  onReload(): Promise<void>
}): React.JSX.Element {
  const client = useThreadClient()
  const [settingsRuntime, setSettingsRuntime] = useState<AdapterKind | null>(commonEnvironmentReturn?.kind ?? null)
  const [checkingKinds, setCheckingKinds] = useState<Set<AdapterKind>>(new Set())
  const pendingChecks = useRef(new Set<AdapterKind>())
  const [rescanning, setRescanning] = useState(false)
  const rescanPending = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<{ runtimeKind: AdapterKind; mode: 'install' | 'login' } | null>(null)
  const [checkFeedback, setCheckFeedback] = useState<Partial<Record<AdapterKind, RuntimeCheckFeedbackMessage>>>({})
  const guideId = useId()
  const availability = health?.runtimeAvailability ?? []
  const hasEnabledRuntime =
    health?.runtimePlatformAdmission.some(
      (row) =>
        row.platform === health.hostPlatform &&
        runtimePlatformAdmissionAllowsUse(row)
    ) ?? false

  const checkProduct = async (runtimeKind: AdapterKind): Promise<void> => {
    if (pendingChecks.current.has(runtimeKind)) return
    pendingChecks.current.add(runtimeKind)
    setCheckingKinds(new Set(pendingChecks.current))
    setCheckFeedback(current => ({ ...current, [runtimeKind]: undefined }))
    try {
      try {
        const result = await requestProductRuntimeCheck(runtimeKind, client.request)
        if (result.outcome === 'deferred') throw new Error(uiAttribute('检查未完成，程序或启动设置已变化，请重新检查。'))
        if (!result.ready) setCheckFeedback(current => ({ ...current, [runtimeKind]: {
          kind: 'check_failed', message: uiAttribute('本次检查未通过，请查看当前状态；保留的历史结果不代表本次检查通过。')
        } }))
      } finally {
        await onReload()
      }
    } catch (nextError) {
      setCheckFeedback(current => ({ ...current, [runtimeKind]: { kind: 'request_error', message: errorMessage(nextError) } }))
    } finally {
      pendingChecks.current.delete(runtimeKind)
      setCheckingKinds(new Set(pendingChecks.current))
    }
  }

  const rescan = async (): Promise<void> => {
    if (rescanPending.current) return
    rescanPending.current = true
    setRescanning(true)
    setError(null)
    try {
      await client.request('runtime.discovery.rescan', {
        interactiveShell: true
      })
      await onReload()
    } catch (nextError) {
      setError(errorMessage(nextError))
    } finally {
      rescanPending.current = false
      setRescanning(false)
    }
  }

  if (settingsRuntime) return <RuntimeStartupSettings key={settingsRuntime} runtimeKind={settingsRuntime} health={health} active={active} onLeaveGuardChange={onLeaveGuardChange}
    backLabel={commonEnvironmentReturn ? uiAttribute('返回 {0} 的队员配置', commonEnvironmentReturn.memberName) : undefined}
    onBack={() => { if (commonEnvironmentReturn) commonEnvironmentReturn.onBack(); else setSettingsRuntime(null); void onReload() }} />

  return (
    <Activity mode={active ? 'visible' : 'hidden'}>
      <SettingsPageHeader
        eyebrow="Settings / Agents"
        title={uiAttribute("智能体")}
        description={uiAttribute("安装并检查队员使用的智能体。")}
        aside={
          <button
            className="quiet-button"
            disabled={rescanning || (health !== null && !hasEnabledRuntime)}
            aria-busy={rescanning}
            onClick={() => void rescan()}
          >
            <BusyLabel busy={rescanning}>
              {health === null || hasEnabledRuntime
                ? uiAttribute("重新检测")
                : uiAttribute("当前平台尚无可检测的智能体")}
            </BusyLabel>
          </button>
        }
      />
      <section className="section-block runtime-installations">
        <div className="section-heading">
          <div>
            <h2><UiText zh={"智能体目录"} /></h2>
          </div>
          {health && <span className="runtime-catalog-platform"><UiText zh={"当前平台："} />{HOST_PLATFORM_LABELS[health.hostPlatform]}</span>}
        </div>

        <div className="runtime-product-list">
          {visibleProductRuntimes(health?.hostPlatform ?? null, health?.runtimePlatformAdmission ?? []).map((runtimeKind) => {
            const item = availability.find(
              (candidate) => candidate.runtimeKind === runtimeKind
            )
            const admission = runtimePlatformAdmissionFor(
              health?.hostPlatform ?? null,
              health?.runtimePlatformAdmission ?? [],
              runtimeKind
            )
            const presentation = runtimeProductPresentation(
              admission,
              item ?? null,
              health === null && !readFailed
            )
            const version = item?.reportedVersion?.trim() || null
            const allowed = runtimePlatformAdmissionAllowsUse(admission)
            const subtitle = allowed ? version : health ? presentation.detail : null
            const guide = allowed ? runtimeInstallGuide(runtimeKind, health?.hostPlatform ?? null) : null
            const mode = presentation.status === 'not_installed' ? 'install'
              : presentation.status === 'authentication_required' ? 'login' : null
            const isOpen = guide !== null && expanded?.runtimeKind === runtimeKind
            // A stale server snapshot must not lock retry after this row's request
            // settles. The badge still presents server state; Core coalesces checks.
            const checking = checkingKinds.has(runtimeKind)
            const { versionFailure, message: feedbackMessage } = runtimeCheckFeedback(item, checkFeedback[runtimeKind])
            const feedback = feedbackMessage ? (
              <p className="runtime-guide-feedback is-error" role="alert">
                {feedbackMessage}
              </p>
            ) : null
            return (
              <article key={runtimeKind} className="runtime-product-row">
                <span className="runtime-product-logo" aria-hidden="true">
                  <img src={PRODUCT_RUNTIME_LOGOS[runtimeKind]} alt="" />
                </span>
                <div className="runtime-product-copy">
                  <strong>{adapterLabel(runtimeKind)}</strong>
                  {subtitle && <small title={subtitle}>{subtitle}</small>}
                </div>
                <span
                  className={`runtime-snapshot-badge runtime-product-status status-${presentation.status}`}
                >
                  {presentation.label}
                </span>
                {guide && (mode || isOpen) ? <button
                  type="button" className="quiet-button runtime-product-check runtime-guide-trigger"
                  aria-label={`${adapterLabel(runtimeKind)} ${isOpen ? uiAttribute("收起指南") : mode === 'login' ? uiAttribute("登录指南") : uiAttribute("安装指南")}`}
                  aria-expanded={isOpen} aria-controls={isOpen ? `${guideId}-${runtimeKind}` : undefined}
                  onClick={() => setExpanded(isOpen ? null : { runtimeKind, mode: mode ?? 'install' })}
                >
                  {isOpen ? uiAttribute("收起") : mode === 'login' ? uiAttribute("登录指南") : uiAttribute("安装指南")}<DialogControlIcon name="chevron" />
                </button> : <button type="button" className="quiet-button runtime-product-check" disabled={checking || !allowed} aria-busy={checking} onClick={() => void checkProduct(runtimeKind)}>
                  <BusyLabel busy={checking}>{allowed ? uiAttribute("检查状态") : uiAttribute("不可检查")}<DialogControlIcon name="refresh" /></BusyLabel>
                </button>}
                <button type="button" className="quiet-button runtime-product-settings" aria-label={uiAttribute("{0} 启动设置", String(adapterLabel(runtimeKind)))}
                  title={uiAttribute("启动设置")} disabled={checking || !allowed} onClick={() => setSettingsRuntime(runtimeKind)}><DialogControlIcon name="settings" /></button>
                {item?.failure && !versionFailure && <RuntimeFailureNotice failure={item.failure} />}
                {isOpen && guide && expanded ? <RuntimeInstallationGuide
                  id={`${guideId}-${runtimeKind}`} label={adapterLabel(runtimeKind)} guide={guide}
                  mode={expanded.mode} busy={checking} checking={checking} feedback={feedback}
                  onCheck={() => void checkProduct(runtimeKind)}
                /> : feedback}
              </article>
            )
          })}
        </div>
        {error && (
          <div className="inline-error" role="alert">
            {error}
          </div>
        )}
      </section>
    </Activity>
  )
}

function memberPresenceLabel(presence: AgentProfile['presence']): string {
  return { present:uiAttribute("在队"), away:uiAttribute("暂离"), removed:uiAttribute("已移除") }[presence]
}

function runtimeSnapshotSummary(installation: AdapterInstallation): string {
  const snapshot = installation.snapshot
  if (!installation.enabled) return uiAttribute("该安装已停用")
  if (!snapshot) return uiAttribute("尚未探测能力")
  if (snapshot.staleAt) return uiAttribute("成功快照已失效，请重新检查")
  if (installation.lastProbeAttempt?.status === 'failed') {
    return installation.lastProbeAttempt.failureClass === 'transient'
      ?uiAttribute("最近刷新失败，仍保留上次成功快照")
      :uiAttribute("最近检查失败，请查看诊断")
  }
  return uiAttribute("{0} 个模型 · {1} 个权限字段", String(reportedModelCount(installation)), String(snapshot.permissionOptions.length))
}

function reportedModelCount(installation: AdapterInstallation): number {
  return (
    installation.snapshot?.models.filter(
      (model) => !model.id.endsWith('://runtime-default')
    ).length ?? 0
  )
}

function formatTimestamp(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString('zh-CN', { hour12: false })
}

function errorMessage(error: unknown): string {
  return localizeExecutionEngineTerms(readErrorMessage(error))
}

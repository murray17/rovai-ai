import type { ComposerDocument, MemberComposerAtom } from '@contracts'
import {
  $getNodeByKey,
  $getRoot,
  $isTextNode,
  $nodesOfType,
  HISTORIC_TAG,
  type EditorState,
  type LexicalEditor,
  type LexicalNode,
  type NodeKey,
  type UpdateListenerPayload
} from 'lexical'
import { $isComposerAtomNode, ComposerAtomNode } from './ComposerAtomNode'
import { editorStateToComposerDocument } from './composer-editor-state'
import { memberRecipients, type ComposerLocalStatus } from './composer-document'

export const COMPOSER_DRAFT_DEBOUNCE_MS = 350
export const COMPOSER_DRAFT_MAX_WAIT_MS = 1_500
export const COMPOSER_DRAFT_RETRY_DELAYS_MS = [500, 1_500] as const

export const ROVAI_ATOM_PRESENTATION_TAG = 'rovai:atom-presentation'
export const ROVAI_LINK_PRESENTATION_TAG = 'rovai:link-presentation'
export const ROVAI_COMPOSER_INITIALIZE_TAG = 'rovai:composer-initialize'
export const ROVAI_COMPOSER_REPLACE_TAG = 'rovai:composer-replace'
export const ROVAI_INPUT_HISTORY_PREVIEW_TAG = 'rovai:input-history-preview'

export interface ComposerPersistContext {
  localVersion: number
}

export interface ComposerFlushResult<Draft = unknown> {
  document: ComposerDocument
  localVersion: number
  savedVersion: number
  draft: Draft | null
}

export interface ComposerDraftSyncBindings<Draft = unknown> {
  persist?: (document: ComposerDocument, context: ComposerPersistContext) => Promise<void>
  waitForAuthority?: () => Promise<void>
  currentDraft?: () => Draft | null
  atomIsAvailable(node: ComposerAtomNode): boolean
  onLocalDocumentChange?: (document: ComposerDocument) => void
  onEffectiveDocumentChange?: (document: ComposerDocument) => void
  onSaved?: (localVersion: number, document: ComposerDocument) => void
  onStatusChange?: (status: ComposerLocalStatus) => void
  onDirtyChange?: (dirty: boolean) => void
  onPersistenceErrorChange?: (error: Error | null) => void
}

export type ComposerDraftPersistenceStatus =
  | { state: 'saved' }
  | { state: 'dirty' }
  | { state: 'saving' }
  | { state: 'error'; error: Error }

export class StaleComposerSyncEpochError extends Error {
  constructor() {
    super('Composer persistence operation belongs to a stale editing epoch.')
    this.name = 'StaleComposerSyncEpochError'
  }
}

interface NodeContribution {
  content: number
  explicitRecipient: number
  allMembers: number
  unavailableAtom: number
  member: MemberComposerAtom | null
}

type AtomAvailabilityBinding = Pick<ComposerDraftSyncBindings<never>, 'atomIsAvailable'>

const EMPTY_CONTRIBUTION: NodeContribution = {
  content: 0,
  explicitRecipient: 0,
  allMembers: 0,
  unavailableAtom: 0,
  member: null
}

export class ComposerDraftSync<Draft = unknown> {
  readonly editor: LexicalEditor
  private bindings: ComposerDraftSyncBindings<Draft>
  private latestEditorState: EditorState
  private previewEditorState: EditorState | null = null
  private localVersion = 0
  private savedVersion = 0
  private epoch = 0
  private dirty = false
  private debounceTimer: ReturnType<typeof setTimeout> | null = null
  private maxWaitTimer: ReturnType<typeof setTimeout> | null = null
  private retryTimer: ReturnType<typeof setTimeout> | null = null
  private retryAttempt = 0
  private inFlight: { epoch: number; promise: Promise<void> } | null = null
  private persistenceStatus: ComposerDraftPersistenceStatus = { state: 'saved' }
  private persistenceError: Error | null = null
  private contributions = new Map<NodeKey, NodeContribution>()
  private totals: NodeContribution = { ...EMPTY_CONTRIBUTION }
  private lastStatus: ComposerLocalStatus | null = null

  constructor(
    editor: LexicalEditor,
    editorState: EditorState,
    bindings: ComposerDraftSyncBindings<Draft>
  ) {
    this.editor = editor
    this.latestEditorState = editorState
    this.bindings = bindings
    this.rebuildContributions(editorState)
  }

  updateBindings(bindings: ComposerDraftSyncBindings<Draft>): void {
    this.bindings = bindings
    this.refreshAtomAvailability()
  }

  acceptAuthoritativeState(editorState: EditorState): void {
    this.clearTimers()
    this.epoch += 1
    this.latestEditorState = editorState
    this.previewEditorState = null
    this.localVersion = 0
    this.savedVersion = 0
    this.inFlight = null
    this.retryAttempt = 0
    this.setDirty(false)
    this.setPersistenceStatus({ state: 'saved' })
    this.setPersistenceError(null)
    this.rebuildContributions(editorState)
    this.bindings.onEffectiveDocumentChange?.(editorStateToComposerDocument(editorState))
  }

  handleEditorUpdate(payload: UpdateListenerPayload): void {
    if (payload.tags.has(ROVAI_INPUT_HISTORY_PREVIEW_TAG)) {
      this.previewEditorState = payload.editorState
      this.rebuildContributions(payload.editorState)
      this.bindings.onEffectiveDocumentChange?.(editorStateToComposerDocument(payload.editorState))
      return
    }
    const linkPresentation = payload.tags.has(ROVAI_LINK_PRESENTATION_TAG)
    if (this.previewEditorState && (linkPresentation || payload.tags.has(ROVAI_ATOM_PRESENTATION_TAG)
      || (payload.dirtyLeaves.size === 0 && payload.dirtyElements.size === 0))) {
      this.previewEditorState = payload.editorState
      this.rebuildContributions(payload.editorState)
      return
    }
    this.latestEditorState = payload.editorState
    if (linkPresentation) {
      this.rebuildContributions(payload.editorState)
      return
    }
    if (
      payload.tags.has(ROVAI_ATOM_PRESENTATION_TAG)
      || payload.tags.has(ROVAI_COMPOSER_INITIALIZE_TAG)
      || payload.tags.has(ROVAI_COMPOSER_REPLACE_TAG)
    ) return
    if (payload.dirtyLeaves.size === 0 && payload.dirtyElements.size === 0) return

    this.previewEditorState = null
    if (payload.tags.has(HISTORIC_TAG)) this.rebuildContributions(payload.editorState)
    else this.applyDirtyLeaves(payload.editorState, payload.dirtyLeaves, payload.dirtyElements.size > 0)
    this.localVersion += 1
    if (this.bindings.onLocalDocumentChange || this.bindings.onEffectiveDocumentChange) {
      const document = editorStateToComposerDocument(payload.editorState)
      try { this.bindings.onLocalDocumentChange?.(document) }
      catch (error) { this.setPersistenceError(error instanceof Error ? error : new Error(String(error))) }
      this.bindings.onEffectiveDocumentChange?.(document)
    }
    this.retryAttempt = 0
    this.clearRetryTimer()
    this.setDirty(true)
    this.setPersistenceStatus({ state: 'dirty' })
    if (this.bindings.persist) this.scheduleSave()
  }

  /** Preview changes status only; timers, retries and flush keep the real draft. */
  restoreHistoryDraft(): void {
    this.previewEditorState = null
    this.rebuildContributions(this.latestEditorState)
    this.bindings.onEffectiveDocumentChange?.(editorStateToComposerDocument(this.latestEditorState))
  }

  adoptHistoryPreview(): void {
    const preview = this.previewEditorState
    if (!preview) return
    this.previewEditorState = null
    this.restoreLocalState(preview)
    this.bindings.onLocalDocumentChange?.(editorStateToComposerDocument(preview))
  }

  restoreLocalState(editorState: EditorState): void {
    this.latestEditorState = editorState
    this.localVersion += 1
    this.setDirty(true)
    this.rebuildContributions(editorState)
    this.setPersistenceStatus({ state: 'dirty' })
    this.bindings.onEffectiveDocumentChange?.(editorStateToComposerDocument(editorState))
    if (this.bindings.persist) this.scheduleSave()
  }

  getLocalVersion(): number {
    return this.localVersion
  }

  isDirty(): boolean {
    return this.dirty
  }

  getSavedVersion(): number {
    return this.savedVersion
  }

  getPersistenceStatus(): ComposerDraftPersistenceStatus {
    return this.persistenceStatus
  }

  getStatus(): ComposerLocalStatus {
    return this.statusFromTotals()
  }

  async flush(): Promise<ComposerFlushResult<Draft>> {
    this.clearTimers()
    const targetVersion = this.localVersion
    const targetEditorState = this.latestEditorState
    const targetEpoch = this.epoch
    const document = editorStateToComposerDocument(targetEditorState)
    if (this.bindings.persist) {
      const preceding = this.inFlight?.epoch === targetEpoch ? this.inFlight.promise : null
      if (preceding) await preceding.catch(() => undefined)
      this.assertEpoch(targetEpoch)
      if (this.savedVersion < targetVersion) {
        await this.startSave(targetEpoch, targetVersion, document, false)
      }
      this.assertEpoch(targetEpoch)
    }
    await this.bindings.waitForAuthority?.()
    this.assertEpoch(targetEpoch)
    return {
      document,
      localVersion: targetVersion,
      savedVersion: this.savedVersion,
      draft: this.bindings.currentDraft?.() ?? null
    }
  }

  destroy(): void {
    this.clearTimers()
    this.epoch += 1
    this.inFlight = null
  }

  private scheduleSave(): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer)
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null
      if (this.maxWaitTimer) clearTimeout(this.maxWaitTimer)
      this.maxWaitTimer = null
      void this.saveLatest().catch(() => undefined)
    }, COMPOSER_DRAFT_DEBOUNCE_MS)
    if (!this.maxWaitTimer) {
      this.maxWaitTimer = setTimeout(() => {
        this.maxWaitTimer = null
        if (this.debounceTimer) {
          clearTimeout(this.debounceTimer)
          this.debounceTimer = null
        }
        void this.saveLatest().catch(() => undefined)
      }, COMPOSER_DRAFT_MAX_WAIT_MS)
    }
  }

  private async saveLatest(): Promise<void> {
    if (!this.bindings.persist) return
    const existing = this.inFlight?.epoch === this.epoch ? this.inFlight.promise : null
    if (existing) return existing
    if (this.savedVersion >= this.localVersion) return
    return this.startSave(
      this.epoch,
      this.localVersion,
      editorStateToComposerDocument(this.latestEditorState),
      true
    )
  }

  private startSave(
    epoch: number,
    version: number,
    document: ComposerDocument,
    allowRetry: boolean
  ): Promise<void> {
    const persist = this.bindings.persist
    if (!persist) return Promise.resolve()
    const existing = this.inFlight?.epoch === epoch ? this.inFlight.promise : null
    if (existing) return existing
    this.setPersistenceStatus({ state: 'saving' })
    const operation = persist(document, { localVersion: version })
      .then(() => {
        if (epoch !== this.epoch) return
        this.savedVersion = Math.max(this.savedVersion, version)
        this.retryAttempt = 0
        this.setPersistenceError(null)
        this.bindings.onSaved?.(version, document)
        const clean = this.localVersion === version
        if (clean) this.setDirty(false)
        this.setPersistenceStatus(clean ? { state: 'saved' } : { state: 'dirty' })
      }, (error: unknown) => {
        if (epoch !== this.epoch) return
        const normalized = error instanceof Error ? error : new Error(String(error))
        this.setDirty(true)
        this.setPersistenceStatus({ state: 'error', error: normalized })
        if (allowRetry) this.scheduleRetry(epoch)
        throw error
      })
      .finally(() => {
        if (this.inFlight?.promise !== operation) return
        this.inFlight = null
        if (epoch !== this.epoch) return
        if (this.localVersion > version && this.bindings.persist) {
          void this.startSave(
            epoch,
            this.localVersion,
            editorStateToComposerDocument(this.latestEditorState),
            true
          ).catch(() => undefined)
        }
      })
    this.inFlight = { epoch, promise: operation }
    return operation
  }

  private scheduleRetry(epoch: number): void {
    if (this.retryTimer || epoch !== this.epoch) return
    const delay = COMPOSER_DRAFT_RETRY_DELAYS_MS[this.retryAttempt]
    if (delay === undefined) return
    this.retryAttempt += 1
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null
      if (epoch !== this.epoch) return
      void this.saveLatest().catch(() => undefined)
    }, delay)
  }

  private clearTimers(): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer)
    if (this.maxWaitTimer) clearTimeout(this.maxWaitTimer)
    this.debounceTimer = null
    this.maxWaitTimer = null
    this.clearRetryTimer()
  }

  private clearRetryTimer(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.retryTimer = null
  }

  private setDirty(dirty: boolean): void {
    if (this.dirty === dirty) return
    this.dirty = dirty
    this.bindings.onDirtyChange?.(dirty)
  }

  private setPersistenceStatus(status: ComposerDraftPersistenceStatus): void {
    if (
      this.persistenceStatus.state === status.state
      && (status.state !== 'error'
        || (this.persistenceStatus.state === 'error'
          && this.persistenceStatus.error === status.error))
    ) return
    this.persistenceStatus = status
    if (status.state === 'error') this.setPersistenceError(status.error)
  }

  private setPersistenceError(error: Error | null): void {
    if (this.persistenceError === error) return
    this.persistenceError = error
    this.bindings.onPersistenceErrorChange?.(error)
  }

  private assertEpoch(epoch: number): void {
    if (epoch !== this.epoch) throw new StaleComposerSyncEpochError()
  }

  private rebuildContributions(editorState: EditorState): void {
    this.contributions.clear()
    this.totals = { ...EMPTY_CONTRIBUTION }
    editorState.read(() => {
      for (const node of $getRoot().getAllTextNodes()) {
        this.replaceContribution(node.getKey(), contributionForNode(node, this.bindings))
      }
      for (const node of $nodesOfType(ComposerAtomNode)) {
        this.replaceContribution(node.getKey(), contributionForNode(node, this.bindings))
      }
    })
    this.emitStatusIfChanged()
  }

  private applyDirtyLeaves(
    editorState: EditorState,
    dirtyLeaves: ReadonlySet<NodeKey>,
    structureChanged: boolean
  ): void {
    editorState.read(() => {
      for (const key of dirtyLeaves) {
        const node = $getNodeByKey(key)
        this.replaceContribution(
          key,
          node && ($isTextNode(node) || $isComposerAtomNode(node))
            ? contributionForNode(node, this.bindings)
            : null
        )
      }
      // Lexical marks the parent element dirty when a leaf is removed; the
      // removed leaf does not have to appear in dirtyLeaves.
      if (structureChanged) {
        for (const key of this.contributions.keys()) {
          if (!$getNodeByKey(key)) this.replaceContribution(key, null)
        }
      }
    })
    this.emitStatusIfChanged()
  }

  private refreshAtomAvailability(): void {
    const state = this.previewEditorState ?? this.latestEditorState
    state.read(() => {
      for (const key of this.contributions.keys()) {
        const node = $getNodeByKey(key)
        if ($isComposerAtomNode(node)) {
          this.replaceContribution(key, contributionForNode(node, this.bindings))
        }
      }
    })
    this.emitStatusIfChanged()
  }

  private replaceContribution(key: NodeKey, next: NodeContribution | null): void {
    const previous = this.contributions.get(key)
    if (previous) {
      this.totals.content -= previous.content
      this.totals.explicitRecipient -= previous.explicitRecipient
      this.totals.allMembers -= previous.allMembers
      this.totals.unavailableAtom -= previous.unavailableAtom
    }
    if (!next) {
      this.contributions.delete(key)
      return
    }
    this.contributions.set(key, next)
    this.totals.content += next.content
    this.totals.explicitRecipient += next.explicitRecipient
    this.totals.allMembers += next.allMembers
    this.totals.unavailableAtom += next.unavailableAtom
  }

  private statusFromTotals(): ComposerLocalStatus {
    return {
      hasContent: this.totals.content > 0,
      hasExplicitRecipient: this.totals.explicitRecipient > 0,
      hasUnavailableAtom: this.totals.unavailableAtom > 0,
      ...memberRecipients(
        [...this.contributions.values()].flatMap(({ member }) => member ? [member] : []),
        this.totals.allMembers > 0
      )
    }
  }

  private emitStatusIfChanged(): void {
    const status = this.statusFromTotals()
    if (
      this.lastStatus?.hasContent === status.hasContent
      && this.lastStatus.hasExplicitRecipient === status.hasExplicitRecipient
      && this.lastStatus.hasAllMembers === status.hasAllMembers
      && this.lastStatus.hasUnavailableAtom === status.hasUnavailableAtom
      && this.lastStatus.receivingMemberAgentIds.length === status.receivingMemberAgentIds.length
      && this.lastStatus.receivingMemberAgentIds.every((id, index) => id === status.receivingMemberAgentIds[index])
      && this.lastStatus.memberAgentIds.length === status.memberAgentIds.length
      && this.lastStatus.memberAgentIds.every((id, index) => id === status.memberAgentIds[index])
    ) return
    this.lastStatus = status
    this.bindings.onStatusChange?.(status)
  }
}

function contributionForNode(
  node: LexicalNode,
  bindings: AtomAvailabilityBinding
): NodeContribution {
  if ($isComposerAtomNode(node)) {
    const atom = node.getAtom()
    const type = atom.type
    const recipient = type === 'member' || type === 'all_members'
    return {
      content: recipient || type === 'skill' || type === 'project_file_reference' ? 1 : 0,
      explicitRecipient: recipient ? 1 : 0,
      allMembers: type === 'all_members' ? 1 : 0,
      unavailableAtom: bindings.atomIsAvailable(node) ? 0 : 1,
      member: atom.type === 'member' ? atom : null
    }
  }
  if (!$isTextNode(node)) return EMPTY_CONTRIBUTION
  return {
    content: node.getTextContent().trim().length > 0 ? 1 : 0,
    explicitRecipient: 0,
    allMembers: 0,
    unavailableAtom: 0,
    member: null
  }
}

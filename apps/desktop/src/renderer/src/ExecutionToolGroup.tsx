import { useThreadClient } from './camp-client'
import { ExecutionContentContext, ExecutionVirtualList, useExecutionRetainedState } from './ExecutionVirtualList'
import { createContext, useContext, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type JSX, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react'
import type { AgentRunExecutionBlock, AgentRunExecutionEvidenceView, AgentRunView, CanonicalRuntimeActivityView } from '@contracts'
import { useExecutionGroupWindow } from './useExecutionGroupWindow'
import { RunningText } from './RunningText'
import { ExecutionStatusGlyph } from './ExecutionStatusGlyph'
import { useOptionalFilePreview } from './file-preview-context'
import { selectPreviewContents } from './file-preview-selection'
import { exactMutationDiffLines, inlineDiffLines } from './file-changes-presentation'
import { openAgentRunActivityFilePreview, runFileOperationEvidencePath } from './agent-run-file-preview'
import { readErrorMessage } from './error-message'
import {
  activityStatusForAgentRun,
  executionEvidenceResultText,
  runtimeCompactionDetailText,
  runtimeCompactionIsExpandable,
  runtimeCompactionTitle,
  selectCompleteExecutionEvidence,
  buildLiveExecutionProgress,
  liveRuntimeEventFromExecutionEvidence,
  type ActivityIconKind,
  type LiveExecutionProgress,
  type RuntimeCompactionDisplayItem,
  type RuntimeDiagnostic
} from './ui-model'
import {
  runtimeCompactionActivityStatus,
  toolActivityGroupPresentation,
  type ToolProgressItem
} from './execution-tool-grouping'
import { UiText, uiAttribute, useUiText } from './interface-language'
import { executionStepToolDescription, fileOperationVerb, localizedExecutionStepTitle } from './execution-step-language'

/** Keep group disclosure choices when paging changes the first item of a group. */
export const ExecutionToolGroupStateContext = createContext<{
  expanded: ReadonlySet<string>
  change(keys: string[], expanded: boolean): void
} | null>(null)

export type PresentableExecutionEvidence = AgentRunExecutionEvidenceView & {
  kind: Exclude<AgentRunExecutionEvidenceView['kind'], 'reasoning_summary'>
}

export function isPresentableExecutionEvidence(
  evidence: AgentRunExecutionEvidenceView
): evidence is PresentableExecutionEvidence {
  return evidence.kind !== 'reasoning_summary'
}

export function selectCompletePresentableExecutionEvidence(
  evidence: AgentRunExecutionEvidenceView[]
): ReturnType<typeof selectCompleteExecutionEvidence<PresentableExecutionEvidence>> & {
  byFileOperationToolId: Map<string, PresentableExecutionEvidence>
} {
  // Deferred payloads, permanently bounded output and Canonical diffs need their
  // exact Evidence identity even when the saved result projection is already inline.
  const presentable = evidence.filter(isPresentableExecutionEvidence)
  const selected = selectCompleteExecutionEvidence(presentable.filter((item) =>
    item.isTruncated || item.outputTruncated === true || item.canonical?.diffProjection != null
      || runFileOperationEvidencePath(item) !== null
  ))
  // A later bounded tool result may be preferred for output display. Keep the
  // terminal file-operation Evidence separately so its path still has an identity.
  const byFileOperationToolId = selectCompleteExecutionEvidence(
    presentable.filter((item) => runFileOperationEvidencePath(item) !== null)
  ).byToolId
  return { ...selected, byFileOperationToolId }
}

type ToolResultLoadStatus = 'idle' | 'loading' | 'ready' | 'empty' | 'failed'

interface ToolResultViewState {
  evidenceId: string | null
  evidenceVersion?: string
  status: ToolResultLoadStatus
  text: string
  errorDetail: string | null
}

export function ToolOutputTruncationNotice({ visible }: { visible: boolean }): JSX.Element | null {
  return visible
    ? <p className="tool-result-truncation-note" role="note"><UiText zh={"结果过长，部分内容已省略。"} /></p>
    : null
}

export function handleToolResultKeyDown(
  event: ReactKeyboardEvent<HTMLPreElement>,
  summary: HTMLElement | null
): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    summary?.focus({ preventScroll: true })
    return
  }

  const result = event.currentTarget
  const lineHeight = Number.parseFloat(window.getComputedStyle(result).lineHeight) || 16
  const page = Math.max(lineHeight * 4, result.clientHeight * 0.85)
  let nextScrollTop: number | null = null
  switch (event.key) {
    case 'ArrowDown':
      nextScrollTop = result.scrollTop + lineHeight
      break
    case 'ArrowUp':
      nextScrollTop = result.scrollTop - lineHeight
      break
    case 'PageDown':
      nextScrollTop = result.scrollTop + page
      break
    case 'PageUp':
      nextScrollTop = result.scrollTop - page
      break
    case ' ':
      nextScrollTop = result.scrollTop + (event.shiftKey ? -page : page)
      break
    case 'Home':
      nextScrollTop = 0
      break
    case 'End':
      nextScrollTop = result.scrollHeight
      break
    default:
      selectPreviewContents(event, result)
      return
  }
  event.preventDefault()
  const maximum = Math.max(0, result.scrollHeight - result.clientHeight)
  result.scrollTop = Math.min(maximum, Math.max(0, nextScrollTop))
}

function ToolCallDetail({
  threadId,
  detail,
  completeEvidence,
  expanded,
  resultKey,
  title,
  summaryRef,
  inputOnly = false
}: {
  threadId: string
  detail: string
  completeEvidence?: PresentableExecutionEvidence
  expanded: boolean
  resultKey: string
  title: string
  summaryRef: RefObject<HTMLElement | null>
  inputOnly?: boolean
}): JSX.Element {
  const t = useUiText()
  const client = useThreadClient()
  const evidenceId = completeEvidence?.id ?? null
  const evidenceVersion = `${evidenceId}:${completeEvidence?.revision ?? 0}:${completeEvidence?.changeSequence ?? 0}`
  const outputWasTruncated = !inputOnly && completeEvidence?.outputTruncated === true
  const resultLabel = outputWasTruncated ? t('结果') : t('完整结果')
  const [result, setResult] = useExecutionRetainedState<ToolResultViewState>(`result:${resultKey}:${evidenceId}`, () => ({
    evidenceId,
    status: evidenceId ? 'idle' : 'ready',
    text: evidenceId ? '' : detail,
    errorDetail: null
  }))
  const requestSequence = useRef(0)
  const previousEvidenceId = useRef(evidenceId)
  const restoreFocusAfterLoad = useRef(false)
  const resultRef = useRef<HTMLPreElement>(null)
  const retryRef = useRef<HTMLButtonElement>(null)
  const scrollHelpId = useId()

  useEffect(() => {
    requestSequence.current += 1
    if (previousEvidenceId.current === evidenceId) return
    previousEvidenceId.current = evidenceId
    requestSequence.current += 1
    restoreFocusAfterLoad.current = false
    setResult((current) => ({
      evidenceId,
      status: evidenceId ? 'idle' : 'ready',
      // The same command may acquire deferred evidence after inline content.
      // Keep its text node mounted while that first full result is loading.
      text: evidenceId ? (current.evidenceId === null ? current.text : '') : detail,
      errorDetail: null
    }))
  }, [evidenceId, evidenceVersion])

  useEffect(() => {
    if (evidenceId !== null) return
    setResult((current) => current.text === detail && current.status === 'ready'
      ? current
      : { evidenceId: null, status: 'ready', text: detail, errorDetail: null })
  }, [detail, evidenceId])

  useEffect(() => () => {
    requestSequence.current += 1
  }, [])

  const loadCompleteResult = useCallback(async (restoreFocus: boolean): Promise<void> => {
    if (!completeEvidence) return
    const sequence = ++requestSequence.current
    restoreFocusAfterLoad.current = restoreFocus
    setResult((current) => ({
      evidenceId: completeEvidence.id,
      evidenceVersion,
      status: 'loading',
      text: current.evidenceId === completeEvidence.id ? current.text : '',
      errorDetail: null
    }))
    try {
      const response = await client.request<{ payload: unknown }>(
        'agentRunEvidence.getContent',
        { threadId, evidenceId: completeEvidence.id }
      )
      const fullText = executionEvidenceResultText(
        completeEvidence.eventType,
        response.payload,
        completeEvidence.canonical
      )
      if (requestSequence.current !== sequence) return
      setResult({
        evidenceId: completeEvidence.id,
        evidenceVersion,
        status: fullText === null ? 'empty' : 'ready',
        text: fullText ?? '',
        errorDetail: null
      })
    } catch (error) {
      if (requestSequence.current !== sequence) return
      setResult((current) => ({
        evidenceId: completeEvidence.id,
        evidenceVersion,
        status: 'failed',
        text: current.evidenceId === completeEvidence.id ? current.text : '',
        errorDetail: readErrorMessage(error, '').trim()
      }))
    }
  }, [client, threadId, completeEvidence, evidenceVersion])

  useEffect(() => {
    if (
      expanded
      && completeEvidence
      && result.evidenceId === completeEvidence.id
      && (result.status === 'idle' || result.evidenceVersion !== evidenceVersion)
    ) {
      void loadCompleteResult(false)
    }
  }, [completeEvidence, expanded, loadCompleteResult, result.evidenceId, result.evidenceVersion, result.status, evidenceVersion])

  useLayoutEffect(() => {
    if (!restoreFocusAfterLoad.current) return undefined
    const target = result.status === 'ready'
      ? resultRef.current
      : result.status === 'empty'
        ? summaryRef.current
      : result.status === 'failed'
        ? retryRef.current
        : null
    if (!target) return undefined
    restoreFocusAfterLoad.current = false
    const frame = window.requestAnimationFrame(() => target.focus({ preventScroll: true }))
    return () => window.cancelAnimationFrame(frame)
  }, [result.status])

  const idleMessage = outputWasTruncated ? t('展开后读取结果。') : t('展开后读取完整结果。')
  const loadingMessage = outputWasTruncated ? t('正在读取结果…') : t('正在读取完整结果…')
  const failedHeading = outputWasTruncated ? t('未能读取结果') : t('未能读取完整结果')
  const failedDetail = result.errorDetail
    ? outputWasTruncated
      ? t('读取结果失败：{0}', result.errorDetail)
      : t('读取完整结果失败：{0}', result.errorDetail)
    : outputWasTruncated
      ? t('读取结果失败：未知错误')
      : t('读取完整结果失败：未知错误')
  const scrollHelp = inputOnly
    ? t('入参区域获得焦点后，可使用方向键、Page Up、Page Down、空格、Home 和 End 滚动；按 Escape 返回对应指令行。')
    : t('结果区域获得焦点后，可使用方向键、Page Up、Page Down、空格、Home 和 End 滚动；按 Escape 返回对应指令行。')

  return (
    <div className="tool-call-detail" aria-busy={result.status === 'loading'}>
      {(result.status === 'ready' || result.text.length > 0) && (
        <>
          <span className="sr-only" id={scrollHelpId}>{scrollHelp}</span>
          <pre
            ref={resultRef}
            className="tool-call-result-scroll"
            data-tool-result-key={resultKey}
            tabIndex={0}
            role="region"
            aria-label={t("{0}的{1}，可滚动", title, inputOnly ? t('入参') : resultLabel)}
            aria-describedby={scrollHelpId}
            onKeyDown={(event) => handleToolResultKeyDown(event, summaryRef.current)}
          >
            {result.text}
          </pre>
          <ToolOutputTruncationNotice visible={outputWasTruncated} />
        </>
      )}
      {result.status === 'idle' && (
        <div className="tool-result-state" role="status">
          <span>{idleMessage}</span>
        </div>
      )}
      {result.status === 'loading' && (
        <div className="tool-result-state" role="status" aria-live="polite">
          <span className="tool-result-spinner" aria-hidden="true" />
          <span>{loadingMessage}</span>
        </div>
      )}
      {result.status === 'empty' && (
        <div className="tool-result-state" role="status"><UiText zh={"没有可展示的公开结果。"} /></div>
      )}
      {result.status === 'failed' && (
        <div className="tool-result-state is-error" role="alert">
          <span className="tool-result-state-copy">
            <strong>{failedHeading}</strong>
            <span>{failedDetail}</span>
          </span>
          <button
            ref={retryRef}
            className="quiet-button compact tool-result-retry"
            type="button"
            onClick={() => void loadCompleteResult(true)}
          ><UiText zh={"重试"} /></button>
        </div>
      )}
    </div>
  )
}

export type ToolCallStep = Extract<LiveExecutionProgress['items'][number], { kind: 'tool' }>['step']

export function ModifiedFileRow({ threadId, change, semanticKind, completeEvidence, itemKey, onFileOpenError }: {
  threadId: string
  change: NonNullable<ToolCallStep['fileChanges']>[number]
  semanticKind: ToolCallStep['fileChangeSemantics']
  completeEvidence?: PresentableExecutionEvidence
  itemKey?: string
  onFileOpenError(message: string): void
}): JSX.Element {
  const t = useUiText()
  const client = useThreadClient()
  const filePreview = useOptionalFilePreview()
  const [expanded, setExpanded] = useExecutionRetainedState(`file-expanded:${itemKey ?? change.path}`, false)
  const diffId = useId()
  const [loadedDiff, setLoadedDiff] = useExecutionRetainedState<{ evidenceId: string; diff: string } | null>(`diff:${itemKey ?? change.path}:${completeEvidence?.id}`, null)
  const [diffError, setDiffError] = useState(false)
  const [retry, setRetry] = useState(0)
  const deferred = Boolean(completeEvidence && !change.diff)
  const diff = deferred
    ? loadedDiff && loadedDiff.evidenceId === completeEvidence?.id ? loadedDiff.diff : null
    : change.diff
  useEffect(() => {
    if (!expanded || !deferred || !completeEvidence || diff !== null) return undefined
    let disposed = false
    setDiffError(false)
    void client.request<{ canonical?: CanonicalRuntimeActivityView | null }>(
      'agentRunEvidence.getContent', { threadId, evidenceId: completeEvidence.id }
    ).then(response => {
      const entry = response.canonical?.diffProjection?.entries?.find(item => item.path === change.path)
      if (!entry) throw new Error(uiAttribute('文件差异不可用'))
      if (!disposed) setLoadedDiff({ evidenceId: completeEvidence.id, diff: entry.diff })
    }).catch(() => { if (!disposed) setDiffError(true) })
    return () => { disposed = true }
  }, [client, expanded, deferred, threadId, completeEvidence?.id, change.path, diff, retry])
  const fileName = change.path.split('/').filter(Boolean).at(-1) ?? change.path
  const verb = change.changeKind === 'add' ? t('新增') : t('编辑')
  const reportedMutation = semanticKind === 'reported_mutation'
  const fragmentDiff = semanticKind === 'exact_mutation' || reportedMutation
  const lines = useMemo(
    () => !expanded || diff === null ? [] : fragmentDiff ? exactMutationDiffLines(diff) : inlineDiffLines(diff),
    [diff, fragmentDiff, expanded]
  )
  const openFile = async (): Promise<void> => {
    await openAgentRunActivityFilePreview({
      filePreview,
      threadId,
      evidence: completeEvidence,
      path: change.path,
      allowLegacyWorkspaceFallback: true,
      onError: onFileOpenError
    })
  }
  return (
    <details
      className={`process-action modified-file-row${expanded ? ' is-expanded' : ''}`}
      open={expanded}
      data-execution-item-key={itemKey}
      data-activity-domain="file"
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary
        className="modified-file-summary"
        aria-controls={diffId}
        aria-expanded={expanded}
        aria-label={uiAttribute("{0} {1}，新增 {2} 行，删除 {3} 行", String(verb), String(change.path), String(change.additions), String(change.deletions))}
      >
        <ToolCallIcon iconKind="file-write" />
        <span className="modified-file-title">
          <span>{verb}</span>
          <button
            className="tool-file-link"
            type="button"
            aria-label={uiAttribute("打开文件预览：{0}", String(change.path))}
            title={uiAttribute("{0} · 打开文件预览", String(change.path))}
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              void openFile()
            }}
          >
            {fileName}
          </button>
        </span>
        <span className="modified-file-stats" aria-hidden="true">
          <span className="diff-addition">+{change.additions}</span>
          <span className="diff-deletion">−{change.deletions}</span>
        </span>
        <span
          className="tool-call-disclosure-slot"
          aria-hidden="true"
          title={uiAttribute("{0}文件差异", String(expanded ? uiAttribute("收起") : uiAttribute("展开")))}
        >
          <svg viewBox="0 0 16 16" focusable="false">
            <path d="m4.75 6.25 3.25 3.5 3.25-3.5" />
          </svg>
        </span>
      </summary>
      <div
        id={diffId}
        className={`modified-file-diff${fragmentDiff ? ' is-exact-mutation' : ''}`}
        tabIndex={expanded ? 0 : -1}
        hidden={!expanded}
        aria-label={uiAttribute("{0} 的{1}", String(change.path), String(reportedMutation ? uiAttribute("补丁片段") : fragmentDiff ? uiAttribute("修改片段") : uiAttribute("文件差异")))}
      >
          {expanded && reportedMutation && <div className="modified-file-diff-line is-metadata" title={uiAttribute('已执行补丁的原生修改片段，匹配时可能调整；增删统计来自补丁。')}><code><UiText zh="补丁片段" /></code></div>}
          {expanded && diff === null && (diffError
            ? <div role="status"><UiText zh={"文件差异读取失败。"} /><button className="quiet-button compact" type="button" onClick={() => setRetry(value => value + 1)}><UiText zh={"重试"} /></button></div>
            : <div role="status"><UiText zh={"正在读取文件差异…"} /></div>)}
          {lines.map((line, index) => fragmentDiff
            ? (
                <div className={`modified-file-diff-line is-${line.kind}`} key={`${index}:${line.text}`}>
                  <span aria-hidden="true">{line.kind === 'addition' ? '+' : '-'}</span>
                  <code>{line.text || ' '}</code>
                </div>
              )
            : line.kind === 'hunk' || line.kind === 'metadata'
            ? (
                <div className={`modified-file-diff-line is-${line.kind}`} key={`${index}:${line.text}`}>
                  <code>{line.text}</code>
                </div>
              )
            : (
                <div className={`modified-file-diff-line is-${line.kind}`} key={`${index}:${line.text}`}>
                  <span aria-hidden="true">{line.kind === 'addition' ? '+' : line.kind === 'deletion' ? '−' : ''}</span>
                  <span aria-hidden="true">{line.oldLine ?? ''}</span>
                  <span aria-hidden="true">{line.newLine ?? ''}</span>
                  <code>{line.text || ' '}</code>
                </div>
              ))}
      </div>
    </details>
  )
}

export function FileOperationRow({ threadId, step, runStatus, completeEvidence, onFileOpenError }: {
  threadId: string
  step: ToolCallStep & { fileOperation: NonNullable<ToolCallStep['fileOperation']> }
  runStatus: AgentRunView['status']
  completeEvidence?: PresentableExecutionEvidence
  onFileOpenError(message: string): void
}): JSX.Element {
  const t = useUiText()
  const filePreview = useOptionalFilePreview()
  const { operationKind, path } = step.fileOperation
  const fileName = path.split(/[\\/]/u).filter(Boolean).at(-1) ?? path
  const verb = fileOperationVerb(step.fileOperation, t)
  const status = activityStatusForAgentRun(step.status, runStatus)
  const openFile = async (): Promise<void> => {
    await openAgentRunActivityFilePreview({
      filePreview, threadId, evidence: completeEvidence, path, onError: onFileOpenError
    })
  }
  return (
    <div
      className={`process-action tool-call-summary tool-call-static file-operation-row status-${status}`}
      data-execution-item-key={`tool:${step.id}`}
      data-activity-domain="file"
      role="group"
      aria-label={t('{0} {1}，{2}', verb, path, toolCallStatusLabel(status, t))}
    >
      <ToolCallIcon iconKind={operationKind === 'read' ? 'file-read' : 'file-write'} />
      <span className="tool-call-title file-operation-title">
        <span>{verb}</span>
        <button
          className="tool-file-link"
          type="button"
          aria-label={uiAttribute("打开文件预览：{0}", String(path))}
          title={uiAttribute("{0} · 打开文件预览", String(path))}
          onClick={() => void openFile()}
        >
          {fileName}
        </button>
      </span>
      <ToolCallState status={status} />
    </div>
  )
}

export function ToolCallRow({
  threadId,
  step,
  runId,
  runStatus,
  completeEvidence,
  onFileOpenError
}: {
  threadId: string
  step: ToolCallStep
  runId: string
  runStatus: AgentRunView['status']
  completeEvidence?: PresentableExecutionEvidence
  onFileOpenError(message: string): void
}): JSX.Element {
  const t = useUiText()
  const filePreview = useOptionalFilePreview()
  const [expanded, setExpanded] = useExecutionRetainedState(`tool-expanded:${runId}:${step.id}`, false)
  const [activated, setActivated] = useExecutionRetainedState(`tool-activated:${runId}:${step.id}`, false)
  const summaryRef = useRef<HTMLElement>(null)
  const status = activityStatusForAgentRun(step.status, runStatus)
  const publicTitle = localizedExecutionStepTitle(step, false, t)
  const hoverTitle = (executionStepToolDescription(step) ? step.publicCommand : null) ?? publicTitle
  const inputOnly = step.builtinOperation !== undefined && step.detailOperationId === undefined
  const hasDetail = Boolean(step.detail) || (!inputOnly && completeEvidence !== undefined)
  const openReadFile = async (path: string): Promise<void> => {
    if (!filePreview) {
      onFileOpenError(uiAttribute('无法打开该文件'))
      return
    }
    const outcome = await filePreview.open(
      { kind: 'camp_workspace', threadId, rawReference: path },
      undefined,
      undefined,
      { commitOnSuccess: true, previewOnly: true }
    )
    if (outcome.kind !== 'preview' && outcome.kind !== 'preview_error') onFileOpenError(uiAttribute('无法打开该文件'))
  }
  const readSummary = step.shellReadSummary
  const readFileLink = (path: string, label: string): JSX.Element => (
    <button
      className="tool-file-link shell-read-file-link"
      type="button"
      aria-label={uiAttribute("打开文件预览：{0}", String(path))}
      title={uiAttribute("{0} · 打开文件预览", String(path))}
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        void openReadFile(path)
      }}
    >
      {label}
    </button>
  )
  const summary = (
    <>
      <ToolCallIcon iconKind={step.iconKind} />
      <span className="command-copy">
      {readSummary ? (
        <span className="tool-call-title shell-read-summary-copy">
          <span className="shell-read-summary-title"><UiText zh={"阅读"} /></span>
          <span className="shell-read-file-list" role="list" aria-label={uiAttribute("阅读的文件")}>
            {readSummary.paths.map((path, index) => (
              <span role="listitem" key={path}>
                {index > 0 && <span className="shell-read-file-separator" aria-hidden="true">{t('，')}</span>}
                {readFileLink(path, readSummary.displayPaths[index])}
              </span>
            ))}
          </span>
        </span>
      ) : (
        <span className="tool-call-title" title={hoverTitle}>{publicTitle}</span>
      )}
      {hasDetail && <CommandExpandCue />}
      </span>
      <ToolCallState status={status} />
    </>
  )

  if (!hasDetail) {
    return (
      <div
        className={`process-action tool-call-summary tool-call-static status-${status}${readSummary ? ' has-shell-read-summary' : ''}`}
        data-execution-item-key={`tool:${step.id}`}
        data-activity-domain={step.activityDomain}
      >
        {summary}
      </div>
    )
  }

  return (
    <details
      className={`process-action tool-call-disclosure status-${status}`}
      open={expanded}
      data-execution-item-key={`tool:${step.id}`}
      data-activity-domain={step.activityDomain}
      onToggle={(event) => {
        const nextExpanded = event.currentTarget.open
        setExpanded(nextExpanded)
        if (nextExpanded) setActivated(true)
      }}
    >
      <summary ref={summaryRef} aria-expanded={expanded} className={`tool-call-summary${readSummary ? ' has-shell-read-summary' : ''}`}>{summary}</summary>
      {activated && (
        <ToolCallDetail
          threadId={threadId}
          detail={step.detail}
          completeEvidence={inputOnly ? undefined : completeEvidence}
          inputOnly={inputOnly}
          expanded={expanded}
          resultKey={`${runId}:${step.id}`}
          title={publicTitle}
          summaryRef={summaryRef}
        />
      )}
    </details>
  )
}

export function CommandExpandCue(): JSX.Element {
  return <span className="command-expand-cue" aria-hidden="true">
    <svg viewBox="0 0 16 16" focusable="false"><path d="m6 4 4 4-4 4" /></svg>
  </span>
}

function CompactionEventIcon(): JSX.Element {
  return (
    <span className="tool-call-icon" data-icon-domain="compaction" aria-hidden="true">
      <svg viewBox="0 0 16 16" focusable="false">
        <path d="M3 2.5h10M3 13.5h10" />
        <path d="M8 3.75v3M6.25 5.25 8 7l1.75-1.75" />
        <path d="M8 12.25v-3M6.25 10.75 8 9l1.75 1.75" />
      </svg>
    </span>
  )
}

export function CompactionEventRow({
  threadId,
  compaction,
  runId,
  runStatus,
  completeEvidence
}: {
  threadId: string
  compaction: RuntimeCompactionDisplayItem
  runId: string
  runStatus: AgentRunView['status']
  completeEvidence?: PresentableExecutionEvidence
}): JSX.Element {
  const translate = useUiText()
  const [expanded, setExpanded] = useExecutionRetainedState(`compaction-expanded:${runId}:${compaction.id}`, false)
  const [activated, setActivated] = useExecutionRetainedState(`compaction-activated:${runId}:${compaction.id}`, false)
  const summaryRef = useRef<HTMLElement>(null)
  const title = runtimeCompactionTitle(compaction, translate)
  const detail = runtimeCompactionDetailText(compaction, translate) ?? ''
  const expandable = runtimeCompactionIsExpandable(compaction)
  const status = runtimeCompactionActivityStatus(compaction, runStatus)
  const summary = (
    <>
      <CompactionEventIcon />
      <span className="command-copy">
        <RunningText className="tool-call-title" active={status === 'running' && runStatus !== 'waiting' && !expanded} text={title} />
        {expandable && <CommandExpandCue />}
      </span>
      <ToolCallState status={status} />
    </>
  )

  if (!expandable) {
    return (
      <div data-execution-item-key={`compaction:${compaction.id}`} className={`process-action tool-call-summary tool-call-static compaction-event status-${status}`}>
        {summary}
      </div>
    )
  }

  return (
    <details
      className={`process-action tool-call-disclosure compaction-event status-${status}`}
      data-execution-item-key={`compaction:${compaction.id}`}
      open={expanded}
      onToggle={(event) => {
        const nextExpanded = event.currentTarget.open
        setExpanded(nextExpanded)
        if (nextExpanded) setActivated(true)
      }}
    >
      <summary ref={summaryRef} aria-expanded={expanded} className="tool-call-summary">{summary}</summary>
      {activated && (
        <ToolCallDetail
          threadId={threadId}
          detail={detail}
          completeEvidence={completeEvidence}
          expanded={expanded}
          resultKey={`${runId}:compaction:${compaction.id}`}
          title={title}
          summaryRef={summaryRef}
        />
      )}
    </details>
  )
}

function ToolActivityGroupIcon(): JSX.Element {
  return (
    <span className="tool-group-icon" aria-hidden="true">
      <svg viewBox="0 0 16 16" focusable="false">
        <circle cx="2.25" cy="4" r="0.65" />
        <circle cx="2.25" cy="8" r="0.65" />
        <circle cx="2.25" cy="12" r="0.65" />
        <path d="M5 4h8M5 8h8M5 12h8" />
      </svg>
    </span>
  )
}

function ToolActivityGroupState({ status, label }: { status: string; label: string }): JSX.Element {
  return (
    <span
      className={`tool-group-state status-${status}`}
      role="img"
      aria-label={label}
      title={label}
    >
      <ExecutionStatusGlyph status={status} />
    </span>
  )
}

export function ToolActivityGroup({
  threadId,
  items,
  liveTail,
  cancelling,
  runId,
  runStatus,
  completeEvidence,
  block,
  onFileOpenError
}: {
  threadId: string
  items: ToolProgressItem[]
  liveTail: boolean
  cancelling: boolean
  runId: string
  runStatus: AgentRunView['status']
  completeEvidence: {
    byToolId: Map<string, PresentableExecutionEvidence>
    byFileOperationToolId?: Map<string, PresentableExecutionEvidence>
  }
  block?: AgentRunExecutionBlock
  onFileOpenError(message: string): void
}): JSX.Element {
  const t = useUiText()
  const [localExpanded, setLocalExpanded] = useState(false)
  const groupState = useContext(ExecutionToolGroupStateContext)
  const retained = useContext(ExecutionContentContext)
  const root = useRef<HTMLDetailsElement>(null)
  const groupKeys = block ? [`${runId}:block:${block.key}`] : items.map(item => `${runId}:${item.key}`)
  const expanded = groupKeys.some(key => retained?.get<boolean>(`group:${key}`)) || (groupState ? groupKeys.some(key => groupState.expanded.has(key)) : localExpanded)
  const setExpanded = (value: boolean): void => {
    for (const key of groupKeys) retained?.set(`group:${key}`, value)
    if (groupState) groupState.change(groupKeys, value)
    else setLocalExpanded(value)
  }
  const childWindow = useExecutionGroupWindow(block, threadId, runId, expanded, liveTail, root)
  const childEvidence = childWindow.window?.state.evidence
  const childItems = useMemo(() => childEvidence
    ? buildLiveExecutionProgress(childEvidence.map(liveRuntimeEventFromExecutionEvidence), runId, { includePublicResults: false })
        .items.filter((item): item is ToolProgressItem => item.kind === 'tool')
    : items, [childEvidence, items, runId])
  const childCompleteEvidence = useMemo(() => childEvidence
    ? selectCompletePresentableExecutionEvidence(childEvidence) : completeEvidence, [childEvidence, completeEvidence])
  const settledPresentation = toolActivityGroupPresentation(
    items, runStatus, liveTail,
    count => count === 1 ? t('已完成 1 个步骤') : t('已完成 {0} 个步骤', count),
    {
      translateLabel: t,
      currentTitle: step => localizedExecutionStepTitle(step, true, t),
      activeAccessibleLabel: (primary, title) => t('{0}：{1}', primary, title)
    },
    block
  )
  // A local stop submission must not replace completed steps or the current command.
  const nonTerminal = runStatus === 'queued' || runStatus === 'running' || runStatus === 'waiting'
  const stopping = cancelling && nonTerminal
  const presentation = settledPresentation
  const active = presentation.status === 'running' || presentation.status === 'waiting'
  return (
    <details ref={root} className={`tool-activity-group status-${presentation.status}${stopping ? ' is-stopping' : ''}`} open={expanded}
      data-execution-item-key={block?.key ?? items[0]?.key}
      data-execution-group-sequence={block?.sequence}
      data-execution-group-loaded={childEvidence?.length}
      data-execution-item-keys={items.map(item => item.key).join(' ')}
      onToggle={event => { if (event.target === event.currentTarget) setExpanded(event.currentTarget.open) }}
    >
      <summary
        className="tool-group-summary"
        aria-label={presentation.accessibleLabel}
        aria-expanded={expanded}
        aria-live="polite"
        aria-atomic="true"
      >
        {active && presentation.currentIconKind ? <ToolCallIcon iconKind={presentation.currentIconKind} /> : <ToolActivityGroupIcon />}
        {active ? <span className="tool-group-copy tool-group-command-copy" aria-hidden="true">
          <RunningText className="tool-group-current" active={presentation.status === 'running' && !expanded && !stopping}
            text={presentation.status === 'waiting' ? `${presentation.primary} · ${presentation.currentTitle}` : presentation.currentTitle ?? presentation.primary} />
          <CommandExpandCue />
        </span> : <span className="tool-group-copy" aria-hidden="true">
          <span className="tool-group-line">
            <strong>{presentation.primary}</strong>
            {presentation.currentTitle && (
              <>
                <span className="tool-group-separator">·</span>
                <span className="tool-group-current" title={presentation.currentTitle}>
                  {presentation.currentTitle}
                </span>
              </>
            )}
            {presentation.countLabel && (
              <>
                <span className="tool-group-separator">·</span>
                <span className="tool-group-count">{presentation.countLabel}</span>
              </>
            )}
          </span>
        </span>}
        {active
          ? <ToolActivityGroupState status={presentation.status} label={presentation.statusLabel} />
          : <span className="tool-group-disclosure" aria-hidden="true">
          <svg viewBox="0 0 16 16" focusable="false">
            <path d="m4.75 6.25 3.25 3.5 3.25-3.5" />
          </svg>
        </span>}
      </summary>
      {expanded && <div className="tool-group-items">
        {block && (childWindow.window?.state.hasEarlier || !childWindow.window?.state.initialized
          || (childWindow.window.direction !== 'newer' && (childWindow.window.loading || childWindow.window.error))) &&
          <ExecutionHistoryBoundary sentinelRef={childWindow.before} loading={Boolean(childWindow.window?.loading)} error={childWindow.window?.error}
            onRetry={() => void childWindow.move('retry')} />}
        <ExecutionVirtualList items={childItems} enabled={Boolean(retained)} gap={1} onVisible={visible => {
          const ids = new Set(visible.map(item => item.step.id))
          const sequences = (childEvidence ?? []).filter(item => ids.has(item.canonical?.operationId ?? item.id)).map(item => item.sequence)
          if (sequences.length) childWindow.window?.setViewport(Math.min(...sequences), Math.max(...sequences))
        }}>{(item) => {
          const step = item.step
          if (step.fileChanges?.length) {
            return step.fileChanges.map((change, index) => (
              <ModifiedFileRow
                threadId={threadId}
                change={change}
                completeEvidence={childCompleteEvidence.byToolId.get(step.id)}
                itemKey={`${item.key}:file:${index}`}
                key={`${item.key}:file:${index}:${change.path}`}
                onFileOpenError={onFileOpenError}
                semanticKind={step.fileChangeSemantics}
              />
            ))
          }
          if (step.fileOperation) {
            return (
              <FileOperationRow
                key={item.key}
                threadId={threadId}
                step={step as ToolCallStep & { fileOperation: NonNullable<ToolCallStep['fileOperation']> }}
                runStatus={runStatus}
                completeEvidence={childCompleteEvidence.byFileOperationToolId?.get(step.id)}
                onFileOpenError={onFileOpenError}
              />
            )
          }
          return (
            <ToolCallRow
              key={item.key}
              threadId={threadId}
              step={step}
              runId={runId}
              runStatus={runStatus}
              completeEvidence={childCompleteEvidence.byToolId.get(step.detailOperationId ?? step.id)}
              onFileOpenError={onFileOpenError}
            />
          )
        }}</ExecutionVirtualList>
        {block && (childWindow.window?.state.hasNewer || (childWindow.window?.direction === 'newer' && (childWindow.window.loading || childWindow.window.error))) &&
          <ExecutionHistoryBoundary sentinelRef={childWindow.after} loading={Boolean(childWindow.window?.loading)} error={childWindow.window?.error}
            onRetry={() => void childWindow.move('retry')} />}
      </div>}
    </details>
  )
}

export function ExecutionHistoryBoundary({ sentinelRef, loading, error, loadingLabel = '正在加载…', onRetry }: {
  sentinelRef?: RefObject<HTMLDivElement | null>
  loading: boolean
  error?: string | null
  loadingLabel?: string
  onRetry(): void
}): JSX.Element | null {
  if (!loading && !error) {
    return sentinelRef ? <div ref={sentinelRef} className="execution-group-sentinel" aria-hidden="true" /> : null
  }
  return <div ref={sentinelRef} className={`camp-history-loader execution-history-loader${sentinelRef ? ' execution-group-loader' : ''}${error ? ' is-error' : ''}`}
    role={error ? 'alert' : 'status'} aria-atomic="true">
    {error && <>
      <span><UiText zh={"执行记录暂时没有加载"} /></span>
      {!sentinelRef && <span className="camp-history-separator" aria-hidden="true">·</span>}
    </>}
    <button className="camp-history-text-button" type="button" disabled={loading} onClick={onRetry}>
      {loading ? <><span className="camp-history-spinner" aria-hidden="true" /><UiText zh={loadingLabel} /></>
        : <UiText zh={"重试"} />}
    </button>
  </div>
}

export function RuntimeRetryNotice({ diagnostic }: {
  diagnostic: RuntimeDiagnostic
}): JSX.Element {
  const t = useUiText()
  const retryTiming = diagnostic.retryAfterSeconds === 0
    ? t('正在立即重试')
    : t('将在 {0} 秒后重试', diagnostic.retryAfterSeconds)
  return (
    <section
      className="runtime-retry-notice"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      aria-label={t('Claude Code API 暂时不可用')}
    >
      <strong><UiText zh={"Claude Code API 暂时不可用"} /></strong>
      <p>
        {retryTiming}{t('（第 {0}/{1} 次）。本次执行尚未结束，可继续等待或停止执行。', diagnostic.attempt, diagnostic.maxAttempts)}</p>
    </section>
  )
}

export function ToolCallIcon({ iconKind }: { iconKind: ActivityIconKind }): JSX.Element {
  const icon = ({
    agent: (
      <>
        <rect x="3" y="4.5" width="10" height="8" rx="2" />
        <path d="M8 4.5V2M1.5 7v3M14.5 7v3M6 10h4" />
        <path d="M5.5 7.5h.01M10.5 7.5h.01" strokeWidth="2" />
      </>
    ),
    terminal: (
      <>
        <rect x="1.75" y="2.25" width="12.5" height="11.5" rx="2" />
        <path d="M4.25 6 6.1 7.8 4.25 9.6M8 10h3.2" />
      </>
    ),
    file: (
      <>
        <path d="M4 1.75h5.1L12.5 5v9.25H4z" />
        <path d="M9 1.9V5h3.2M6 8h4.4M6 10.5h3.3" />
      </>
    ),
    'file-read': (
      <>
        <path d="M2.25 3.25c1.85-.6 3.45-.35 5.75.85v9.05c-2.3-1.2-3.9-1.45-5.75-.85z" />
        <path d="M13.75 3.25c-1.85-.6-3.45-.35-5.75.85v9.05c2.3-1.2 3.9-1.45 5.75-.85zM8 4.1v9.05" />
      </>
    ),
    'file-write': (
      <>
        <path d="m3 11.55-.45 2 2-.45 7.55-7.55-1.55-1.55z" />
        <path d="m9.75 4.8 1.55 1.55M3.1 11.45l1.55 1.55M9.9 3.85l.85-.85a1.1 1.1 0 0 1 1.55 0l.7.7a1.1 1.1 0 0 1 0 1.55l-.85.85" />
      </>
    ),
    web: (
      <>
        <circle cx="8" cy="8" r="5.75" />
        <path d="M2.5 8h11M8 2.25c1.45 1.55 2.15 3.45 2.15 5.75S9.45 12.2 8 13.75M8 2.25C6.55 3.8 5.85 5.7 5.85 8s.7 4.2 2.15 5.75" />
      </>
    ),
    runtime: (
      <>
        <rect x="3.15" y="3.15" width="9.7" height="9.7" rx="1.45" />
        <rect x="5.5" y="5.5" width="5" height="5" rx=".75" />
        <path d="M5.25 1.5v1.65M8 1.5v1.65M10.75 1.5v1.65M5.25 12.85v1.65M8 12.85v1.65M10.75 12.85v1.65M1.5 5.25h1.65M1.5 8h1.65M1.5 10.75h1.65M12.85 5.25h1.65M12.85 8h1.65M12.85 10.75h1.65" />
      </>
    ),
    rovai: (
      <>
        <path
          d="M8 1.25 8.78 4.8 11.84 5.82 8.78 6.84 8 10.39 7.22 6.84 4.16 5.82 7.22 4.8 8 1.25Z"
          fill="currentColor"
          stroke="none"
        />
        <path d="M2 14.03Q8 10.7 14 14.03" strokeWidth="1.4" />
      </>
    ),
    tool: (
      <>
        <path d="M9.65 2.35a3.15 3.15 0 0 0-3.2 3.85L2.8 9.85a1.85 1.85 0 0 0 2.62 2.62l3.65-3.65a3.15 3.15 0 0 0 3.85-3.2L10.8 7.74l-2.5-.45-.45-2.5z" />
        <path d="M4.2 11.05h.01" />
      </>
    ),
    unknown: (
      <>
        <circle cx="8" cy="8" r="5.75" />
        <path d="M6.45 6.1a1.75 1.75 0 1 1 2.45 1.6c-.6.28-.9.72-.9 1.3M8 11.3h.01" />
      </>
    )
  } satisfies Record<ActivityIconKind, JSX.Element>)[iconKind]
  return (
    <span className="tool-call-icon" data-icon-domain={iconKind} aria-hidden="true">
      <svg viewBox="0 0 16 16" focusable="false">{icon}</svg>
    </span>
  )
}

function ToolCallState({ status }: { status: string }): JSX.Element {
  const t = useUiText()
  const label = toolCallStatusLabel(status, t)
  return (
    <span
      className={`tool-call-state status-${status}`}
      role="img"
      aria-label={label}
      title={label}
    >
      <ExecutionStatusGlyph status={status} />
    </span>
  )
}

function toolCallStatusLabel(status: string, t: ReturnType<typeof useUiText>): string {
  const label = ({
    running: '执行中',
    completed: '成功',
    failed: '失败',
    waiting: '等待审批',
    stopped: '已停止',
    skipped: '未执行',
    recorded: '结果未知'
  } as Record<string, string>)[status] ?? status
  return t(label)
}

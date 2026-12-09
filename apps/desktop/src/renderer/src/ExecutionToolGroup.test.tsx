import { languageTestApi } from './interface-language-test-api'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentRunExecutionEvidenceView, AgentRunView, GeneralPreferencesApi, InterfaceLanguage } from '@contracts'
import {
  CompactionEventRow,
  ExecutionHistoryBoundary,
  ExecutionToolGroupStateContext,
  RuntimeRetryNotice,
  ToolActivityGroup,
  ToolCallRow,
  ToolOutputTruncationNotice,
  selectCompletePresentableExecutionEvidence
} from './ExecutionToolGroup'
import type { ToolProgressItem } from './execution-tool-grouping'
import { runtimeCompactionDetailText, runtimeCompactionTitle, type ActivityIconKind, type RuntimeCompactionDisplayItem } from './ui-model'
import { openAgentRunActivityFilePreview } from './agent-run-file-preview'
import { changeInterfaceLanguage, translateUi } from './interface-language'
import { DEFAULT_GENERAL_PREFERENCES } from '../../shared/general-preferences-model'

const tool = (id: string, iconKind: ActivityIconKind, status: ToolProgressItem['step']['status']): ToolProgressItem => ({
  kind: 'tool', key: `tool:${id}`, step: {
    id, iconKind, status, title: `指令 ${id}`, publicCommand: null, publicResult: null,
    detail: `指令 ${id} 结果`, activityDomain: 'shell', toolName: null, credibility: 'runtime_structured'
  }
})
const renderGroup = (items: ToolProgressItem[], expanded = false, liveTail = false,
  runStatus: AgentRunView['status'] = 'running', cancelling = false) => renderToStaticMarkup(
  <ExecutionToolGroupStateContext.Provider value={{
    expanded: new Set(expanded ? items.map(item => `run:${item.key}`) : []), change() {}
  }}>
    <ToolActivityGroup items={items} runId="run" runStatus={runStatus} threadId="camp" liveTail={liveTail}
      cancelling={cancelling} completeEvidence={{ byToolId: new Map() }} onFileOpenError={() => {}} />
  </ExecutionToolGroupStateContext.Provider>
)

describe('execution history boundaries', () => {
  it.each(['group', 'run'] as const)('only exposes loading and retry feedback at a %s boundary', scope => {
    const group = scope === 'group'
    const loadingLabel = group ? '正在加载…' : '正在加载执行记录…'
    const render = (loading: boolean, error?: string) => renderToStaticMarkup(
      <ExecutionHistoryBoundary sentinelRef={group ? { current: null } : undefined} loading={loading}
        error={error} loadingLabel={loadingLabel} onRetry={() => {}} />
    )
    const idle = render(false)
    expect(idle).toBe(group ? '<div class="execution-group-sentinel" aria-hidden="true"></div>' : '')
    const loading = render(true)
    expect(loading).toContain('role="status"')
    expect(loading).toContain(loadingLabel)
    expect(loading).not.toContain('已载入')
    const failed = render(false, '读取失败')
    expect(failed).toContain('role="alert"')
    expect(failed).toContain('执行记录暂时没有加载')
    expect(failed).toMatch(/<button[^>]*>重试<\/button>/)
    expect(failed).not.toContain('已载入')
  })
})

describe('localized execution summaries', () => {
  const preferences = languageTestApi

  afterEach(async () => { await changeInterfaceLanguage(preferences, 'zh-CN') })

  it.each([1, 2, 128])('translates the visible and accessible summary with count %i', async count => {
    await changeInterfaceLanguage(preferences, 'en')
    const items = Array.from({ length: count }, (_, index) => tool(String(index), 'terminal', 'completed'))
    const label = `Completed ${count} ${count === 1 ? 'step' : 'steps'}`
    const english = renderGroup(items)
    expect(english).toContain(`<strong>${label}</strong>`)
    expect(english).toContain(`aria-label="${label}"`)
    expect(english).not.toContain('已完成')

    await changeInterfaceLanguage(preferences, 'zh-CN')
    const chinese = renderGroup(items)
    expect(chinese).toContain(`<strong>已完成 ${count} 个步骤</strong>`)
    expect(chinese).toContain(`aria-label="已完成 ${count} 个步骤"`)
  })

  it('summarizes all settled steps and shows their results when expanded', async () => {
    await changeInterfaceLanguage(preferences, 'en')
    const items = [
      tool('done', 'terminal', 'completed'),
      tool('failed', 'terminal', 'failed'),
      tool('stopped', 'terminal', 'stopped')
    ]
    const markup = renderGroup(items, false, false, 'cancelled')
    expect(markup).toContain('<strong>Completed 3 steps</strong>')
    expect(markup).toContain('aria-label="Completed 3 steps"')

    const expanded = renderGroup(items, true, false, 'cancelled')
    expect(expanded).toContain('class="tool-call-state status-failed" role="img" aria-label="Failed"')
    expect(expanded).toContain('class="tool-call-state status-stopped" role="img" aria-label="Stopped"')
  })

  it('keeps active and live-tail commands instead of showing a completed count', async () => {
    await changeInterfaceLanguage(preferences, 'en')
    for (const status of ['running', 'waiting', 'completed'] as const) {
      const item = tool('current', 'terminal', status)
      item.step.title = '等待审批'
      const markup = renderGroup([item], false, true)
      expect(markup).toMatch(/<span>[^<]*等待审批<\/span>/)
      expect(markup).not.toContain('Completed 1 step')
    }
  })

  it('shows the current purpose on a collapsed group and the original command on the tool row hover', async () => {
    await changeInterfaceLanguage(preferences, 'en')
    const item = tool('current', 'terminal', 'running')
    item.step.publicCommand = 'pwd'
    item.step.detail = '$ pwd\n/workspace'
    expect(renderGroup([item])).toContain('aria-label="Running: pwd"')

    item.step.toolDescription = 'Show the current directory'
    const collapsed = renderGroup([item])
    expect(collapsed).toContain('aria-label="Running: Show the current directory"')
    const expanded = renderGroup([item], true)
    expect(expanded).toContain('title="pwd">Show the current directory</span>')
  })

  it('translates typed Read and Edit activity summaries, rows, and status hints', async () => {
    await changeInterfaceLanguage(preferences, 'en')
    const read = tool('read', 'file-read', 'running')
    read.step.activityDomain = 'file'
    read.step.title = '阅读 README.md'
    read.step.currentInstruction = '阅读 README.md'
    read.step.fileOperation = { operationKind: 'read', path: 'docs/README.md' }
    const reading = renderGroup([read], true)
    expect(reading).toContain('aria-label="Running: Read README.md"')
    expect(reading).toContain('aria-label="Read docs/README.md, Running"')
    expect(reading).toContain('title="Running"')
    expect(reading).not.toContain('阅读')

    const edit = tool('edit', 'file-write', 'waiting')
    edit.step.activityDomain = 'file'
    edit.step.title = '编辑 settings.ts'
    edit.step.currentInstruction = '编辑 settings.ts'
    edit.step.fileOperation = { operationKind: 'write', changeKind: 'update', path: 'src/settings.ts' }
    const editing = renderGroup([edit], true, false, 'waiting')
    expect(editing).toContain('aria-label="Waiting for approval: Edit settings.ts"')
    expect(editing).toContain('aria-label="Edit src/settings.ts, Waiting for approval"')
    expect(editing).not.toContain('编辑')
  })

  it('translates Renderer summaries while preserving Runtime instructions and file names', async () => {
    await changeInterfaceLanguage(preferences, 'en')
    const shellRead = tool('shell-read', 'file-read', 'running')
    shellRead.step.title = '阅读 a.ts，b.ts'
    shellRead.step.shellReadSummary = {
      title: '阅读 a.ts，b.ts', paths: ['src/a.ts', 'src/b.ts'], displayPaths: ['a.ts', 'b.ts']
    }
    const reading = renderGroup([shellRead], true)
    expect(reading).toContain('aria-label="Running: Read a.ts, b.ts"')
    expect(reading).toContain('Files being read')
    expect(reading).not.toContain('a.ts，b.ts')

    const generic = tool('generic', 'terminal', 'running')
    generic.step.title = '终端操作'
    expect(renderGroup([generic])).toContain('aria-label="Running: Terminal action"')
    const runtime = tool('runtime', 'tool', 'running')
    runtime.step.title = '模型原文'
    runtime.step.currentInstruction = 'Runtime 原文'
    expect(renderGroup([runtime])).toContain('aria-label="Running: Runtime 原文"')
    expect(renderGroup([runtime])).not.toContain('Terminal action')
  })

  it('preserves the command while stopping and translates retry notices', async () => {
    await changeInterfaceLanguage(preferences, 'en')
    const stopping = renderGroup([tool('active', 'terminal', 'running')], false, false, 'running', true)
    expect(stopping).toContain('aria-label="Running: 指令 active"')
    expect(stopping).not.toContain('Stopping')
    expect(stopping).not.toContain('正在停止')
    const retry = renderToStaticMarkup(<RuntimeRetryNotice diagnostic={{
      id: 'retry', code: 'runtime_api_retrying', status: 'retrying',
      attempt: 2, maxAttempts: 4, retryAfterSeconds: 5
    }} />)
    expect(retry).toContain('Retrying in 5 seconds (attempt 2/4). This run is still active.')
    expect(retry).not.toContain('次）')
  })

  it('localizes compaction phases and metrics while preserving the runtime summary', async () => {
    const compaction: RuntimeCompactionDisplayItem = {
      id: 'compact', phase: 'started', completionEvidence: null,
      adapterKind: 'codex-cli',
      tokens: { before: 128_420, after: 61_208, current: 61_208, contextWindow: 200_000, usagePercent: 30.6 },
      messages: { compacted: 37 }, elapsedMs: 1_420,
      summaryText: '用户原文 · keep as written'
    }
    const english = (chinese: string): string => translateUi('en', chinese)
    await changeInterfaceLanguage(preferences, 'en')
    const markup = renderToStaticMarkup(<CompactionEventRow threadId="camp" runId="run" runStatus="running" compaction={compaction} />)
    expect(markup).toContain('Compacting context · Codex · 128.4K → 61.2K')
    expect(markup).not.toContain('正在压缩会话上下文')
    expect(runtimeCompactionTitle({ ...compaction, phase: 'imminent' }, english)).toContain('Preparing to compact context')
    expect(runtimeCompactionTitle({ ...compaction, phase: 'completed' }, english)).toContain('Context compaction')
    expect(runtimeCompactionTitle({ ...compaction, phase: 'completed', completionEvidence: 'post_compaction_boundary' }, english))
      .toContain('Using compacted context')
    expect(runtimeCompactionDetailText(compaction, english)).toBe([
      'Before: 128,420 tokens',
      'After: 61,208 tokens',
      'Current: 61,208 tokens',
      'Context window: 200,000 tokens',
      'Reduced by: 67,212 tokens · 52.3%',
      'Context used: 30.6%',
      'Messages compacted: 37',
      'Duration: 1.42 s',
      '',
      'Conversation summary',
      '',
      '用户原文 · keep as written'
    ].join('\n'))

    await changeInterfaceLanguage(preferences, 'zh-CN')
    expect(renderToStaticMarkup(<CompactionEventRow threadId="camp" runId="run" runStatus="running" compaction={compaction} />))
      .toContain('正在压缩会话上下文')
  })
})

describe('command disclosure presentation', () => {
  it('states permanent Tool output loss without offering a full-result recovery path', () => {
    const markup = renderToStaticMarkup(<ToolOutputTruncationNotice visible />)
    expect(markup).toContain('结果过长，部分内容已省略。')
    expect(markup).not.toContain('读取完整结果')
    expect(renderToStaticMarkup(<ToolOutputTruncationNotice visible={false} />)).toBe('')
  })

  it('keeps bounded inline output addressable for the saved-result detail notice', () => {
    const evidence = {
      id: 'bounded-output', agentRunId: 'run', executionEpoch: 1, sequence: 1,
      eventType: 'activity.completed', kind: 'command', phase: 'completed', payload: {},
      contentBlobId: null, contentByteCount: 8_000, isTruncated: false,
      outputTruncated: true, occurredAt: '2026-09-22T00:00:00Z',
      canonical: {
        operationId: 'command-1', classifierVersion: 'activity-v4', activityDomain: 'shell',
        semanticKind: 'shell.execute', toolName: null, presentationHint: null, phase: 'terminal',
        outcome: 'succeeded', sourceAuthority: 'runtime', credibility: 'runtime_structured',
        coverageLevel: 'fine_grained', sourceEvidenceIds: ['bounded-output'],
        firstEvidenceSequence: 1, lastEvidenceSequence: 1, revision: 1
      }
    } satisfies AgentRunExecutionEvidenceView
    expect(selectCompletePresentableExecutionEvidence([evidence]).byToolId.get('command-1')?.id)
      .toBe('bounded-output')
  })

  it.each(['succeeded', 'failed', 'cancelled'] as const)(
    'gives the authoritative %s Run priority over a retained cancellation flag', runStatus => {
      const completed = renderGroup([tool('done', 'terminal', 'completed')], true, false, runStatus, true)
      const unfinished = renderGroup([tool('active', 'terminal', 'running')], true, false, runStatus, true)
      expect(completed).not.toContain('正在停止')
      expect(unfinished).not.toContain('等待执行结束')
      expect(completed).toContain('tool-call-state status-completed')
      if (runStatus === 'cancelled') expect(unfinished).toContain('tool-call-state status-stopped')
    }
  )
  it('preserves active and completed step summaries while stopping', () => {
    const active = renderGroup([tool('active', 'terminal', 'running')], false, false, 'running', true)
    expect(active).toContain('is-stopping')
    expect(active).toContain('执行中：指令 active')
    expect(active).not.toContain('正在停止')
    expect(active).not.toContain('running-text is-active')
    const completed = renderGroup([tool('done', 'terminal', 'completed')], true, false, 'running', true)
    expect(completed).toContain('tool-call-state status-completed')
    expect(completed).not.toContain('正在停止')
  })
  it('routes a non-truncated canonical Command Diff through its exact Run activity evidence', async () => {
    const evidence = {
      id: 'diff-evidence',
      agentRunId: 'direct-camp-run',
      executionEpoch: 1,
      sequence: 1,
      eventType: 'activity.completed',
      kind: 'file_change',
      phase: 'completed',
      payload: {},
      contentBlobId: null,
      contentByteCount: 512,
      isTruncated: false,
      occurredAt: '2026-09-19T00:00:00Z',
      canonical: {
        operationId: 'edit-mission',
        classifierVersion: 'activity-v4',
        activityDomain: 'file',
        semanticKind: 'file.write',
        toolName: 'apply_patch',
        presentationHint: null,
        phase: 'terminal',
        outcome: 'succeeded',
        sourceAuthority: 'runtime',
        credibility: 'runtime_structured',
        coverageLevel: 'fine_grained',
        sourceEvidenceIds: ['diff-evidence'],
        firstEvidenceSequence: 1,
        lastEvidenceSequence: 1,
        revision: 1,
        diffProjection: {
          schemaVersion: 1,
          source: 'runtime_reported',
          revision: 1,
          sourceEvidenceIds: ['diff-evidence'],
          status: 'available',
          semanticKind: 'unified_diff_snapshot',
          entries: [{
            path: 'crates/rovai-core/src/application/mission.rs',
            changeKind: 'update',
            additions: 1,
            deletions: 1,
            diff: '@@ -1 +1 @@\n-old\n+new\n'
          }]
        }
      }
    } satisfies AgentRunExecutionEvidenceView
    const selected = selectCompletePresentableExecutionEvidence([evidence])
    const open = vi.fn().mockResolvedValue({ kind: 'preview', tabId: 'mission-file' })

    await expect(openAgentRunActivityFilePreview({
      filePreview: { open },
      threadId: 'mission-camp',
      evidence: selected.byToolId.get('edit-mission'),
      path: 'crates/rovai-core/src/application/mission.rs',
      onError: vi.fn()
    })).resolves.toBe(true)

    expect(open).toHaveBeenCalledWith({
      kind: 'run_activity_file',
      threadId: 'mission-camp',
      agentRunId: 'direct-camp-run',
      executionEpoch: 1,
      evidenceId: 'diff-evidence',
      rawReference: 'crates/rovai-core/src/application/mission.rs'
    }, undefined, { fileName: 'crates/rovai-core/src/application/mission.rs' }, {
      commitOnSuccess: true,
      previewOnly: true
    })
  })

  it('keeps a non-truncated operation-only file Evidence available to its Command row', () => {
    const evidence = {
      id: 'write-evidence',
      agentRunId: 'direct-camp-run',
      executionEpoch: 1,
      sequence: 1,
      eventType: 'runtime.action',
      kind: 'tool_call',
      phase: 'completed',
      payload: {
        runtimeFileOperation: {
          schemaVersion: 2, status: 'available', operationKind: 'write',
          path: 'docs/versions/v1.69/proposal.md'
        }
      },
      contentBlobId: null,
      contentByteCount: 512,
      isTruncated: false,
      occurredAt: '2026-09-24T00:00:00Z',
      canonical: {
        operationId: 'write-proposal',
        classifierVersion: 'activity-v4',
        activityDomain: 'file',
        semanticKind: 'file.write',
        toolName: 'Write',
        presentationHint: null,
        phase: 'terminal',
        outcome: 'succeeded',
        sourceAuthority: 'runtime',
        credibility: 'runtime_structured',
        coverageLevel: 'fine_grained',
        sourceEvidenceIds: ['write-evidence'],
        firstEvidenceSequence: 1,
        lastEvidenceSequence: 1,
        revision: 1
      }
    } satisfies AgentRunExecutionEvidenceView
    const laterOutput = {
      ...evidence,
      id: 'write-output',
      sequence: 2,
      payload: {},
      isTruncated: true
    } satisfies AgentRunExecutionEvidenceView
    const selected = selectCompletePresentableExecutionEvidence([evidence, laterOutput])
    expect(selected.byToolId.get('write-proposal')).toBe(laterOutput)
    expect(selected.byFileOperationToolId.get('write-proposal')).toBe(evidence)
  })

  it.each(['terminal', 'file-read', 'file-write', 'web'] as ActivityIconKind[])(
    'selects the same %s instruction for both the current title and icon', icon => {
      const markup = renderGroup([tool('old', 'terminal', 'completed'), tool('current', icon, 'running'), tool('later', 'unknown', 'completed')])
      expect(markup).toContain(`data-icon-domain="${icon}"`)
      expect(markup).toContain('data-text="指令 current"')
      expect(markup).not.toContain('<strong>执行中</strong>')
      expect(markup).not.toContain('tool-group-disclosure')
      expect(markup).not.toContain('tool-group-items')
    }
  )
  it('stops the group highlight on expansion and keeps child commands and results static', () => {
    const markup = renderGroup([tool('current', 'web', 'running')], true)
    expect(markup).not.toContain('running-text-highlight')
    expect(markup).toContain('command-expand-cue')
    const runningGlyph = markup.match(/class="tool-call-state status-running"[^>]*>([\s\S]*?)<\/svg>/)?.[1]
    expect(runningGlyph?.match(/<circle /g)).toHaveLength(1)
    expect(runningGlyph).toContain('<path ')
    expect(markup).not.toContain('tool-call-disclosure-slot')
  })
  it('keeps waiting, failed and stopped states static, and restores the completed group icon/count', () => {
    for (const status of ['waiting', 'failed', 'stopped', 'recorded', 'skipped'] as const) {
      expect(renderGroup([tool('current', 'terminal', status)])).not.toContain('running-text-highlight')
    }
    const settled = renderGroup([tool('one', 'file-read', 'completed'), tool('two', 'web', 'completed')])
    expect(settled).toContain('已完成 2 个步骤')
    expect(settled).toContain('tool-group-icon')
    expect(settled).toContain('tool-group-disclosure')
    expect(settled).not.toContain('tool-group-state')
    const provisional = renderGroup([tool('one', 'file-read', 'completed')], false, true)
    expect(provisional).toContain('data-icon-domain="file-read"')
    expect(provisional).toContain('data-text="指令 one"')
  })
  it('omits expansion cues on commands without detail and retains independent read-file buttons', () => {
    const step = { ...tool('read', 'file-read', 'completed').step, detail: '',
      shellReadSummary: { title: '阅读 a.ts，b.ts', paths: ['src/a.ts', 'src/b.ts'], displayPaths: ['a.ts', 'b.ts'] } }
    const markup = renderToStaticMarkup(<ToolCallRow threadId="camp" step={step} runId="run" runStatus="running" onFileOpenError={() => {}} />)
    expect(markup).not.toContain('command-expand-cue')
    expect(markup.match(/class="tool-file-link shell-read-file-link"/g)).toHaveLength(2)
    expect(markup).toContain('打开文件预览：src/a.ts')
  })
  it('highlights only an active Compact and never infers completion from a finished Run', () => {
    for (const runStatus of ['running', 'waiting', 'succeeded', 'failed', 'cancelled'] as const) {
      const markup = renderToStaticMarkup(<CompactionEventRow threadId="camp" runId="run" runStatus={runStatus}
        compaction={{ id: 'compact', phase: 'started', completionEvidence: null, adapterKind: 'codex-cli', tokens: {}, messages: {}, summaryText: null }} />)
      expect(markup.includes('running-text-highlight')).toBe(runStatus === 'running')
      expect(markup).not.toContain('status-completed')
      expect(markup).not.toContain('command-expand-cue')
      expect(markup).toContain('data-icon-domain="compaction"')
    }
  })
})

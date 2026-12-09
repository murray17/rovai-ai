import { describe, expect, it } from 'vitest'
import type { ExecutionProgressItem } from './ui-model'
import {
  executionHasActiveCompaction,
  groupConsecutiveToolItems,
  runtimeCompactionActivityStatus,
  toolActivityGroupHasActiveTool,
  toolActivityGroupPresentation,
  type ToolProgressItem
} from './execution-tool-grouping'
import { activityStatusForAgentRun } from './ui-model'

function tool(
  id: string,
  status: ToolProgressItem['step']['status'] = 'completed'
): ToolProgressItem {
  return {
    key: `tool:${id}`,
    kind: 'tool',
    step: {
      id,
      title: `指令 ${id}`,
      publicCommand: null,
      publicResult: `结果 ${id}`,
      detail: `结果 ${id}`,
      status,
      activityDomain: 'shell',
      iconKind: 'terminal',
      toolName: null,
      credibility: 'runtime_structured'
    }
  }
}

describe('execution Tool grouping', () => {
  it('groups only maximal consecutive Tool items and keeps a stable first-item key', () => {
    const items: ExecutionProgressItem[] = [
      tool('one'),
      tool('two'),
      { key: 'narration:one', kind: 'narration', body: '检查完成。' },
      tool('three'),
      {
        key: 'plan',
        kind: 'plan',
        explanation: '下一步',
        plan: [{ step: '验证', status: 'inProgress' }]
      },
      tool('four'),
      tool('five')
    ]

    const grouped = groupConsecutiveToolItems(items)
    expect(grouped.map((item) => item.kind)).toEqual([
      'toolGroup', 'narration', 'toolGroup', 'plan', 'toolGroup'
    ])
    expect(grouped[0]).toMatchObject({
      key: 'tool-group:tool:one',
      items: [{ step: { id: 'one' } }, { step: { id: 'two' } }]
    })
    expect(groupConsecutiveToolItems([tool('one')])[0].key).toBe(grouped[0].key)
  })

  it('uses a Compaction item as a root boundary without counting it as a Tool operation', () => {
    const grouped = groupConsecutiveToolItems([
      tool('one'),
      tool('two'),
      {
        key: 'compaction:compact-1',
        kind: 'compaction',
        compaction: {
          id: 'compact-1',
          adapterKind: 'codex-cli',
          phase: 'completed',
          completionEvidence: 'native_terminal',
          tokens: {},
          messages: {},
          summaryText: null
        }
      },
      tool('three')
    ])

    expect(grouped.map((item) => item.kind)).toEqual([
      'toolGroup', 'compaction', 'toolGroup'
    ])
    const groups = grouped.filter((item) => item.kind === 'toolGroup')
    expect(toolActivityGroupPresentation(groups[0].items, 'succeeded').primary)
      .toBe('已完成 2 个步骤')
    expect(toolActivityGroupPresentation(groups[1].items, 'succeeded').primary)
      .toBe('已完成 1 个步骤')
  })

  it('keeps imminent Compaction neutral and treats only started as active', () => {
    const compaction = (phase: 'imminent' | 'started' | 'completed'): ExecutionProgressItem => ({
      key: `compaction:${phase}`,
      kind: 'compaction',
      compaction: {
        id: phase,
        adapterKind: 'cursor-agent',
        phase,
        completionEvidence: phase === 'imminent' ? 'pre_compaction_only' : null,
        tokens: {},
        messages: {},
        summaryText: null
      }
    })
    const imminent = compaction('imminent')
    const started = compaction('started')
    const completed = compaction('completed')

    if (imminent.kind !== 'compaction' || started.kind !== 'compaction' || completed.kind !== 'compaction') {
      throw new Error('test fixture must contain Compaction items')
    }
    expect(runtimeCompactionActivityStatus(imminent.compaction, 'running')).toBe('recorded')
    expect(runtimeCompactionActivityStatus(started.compaction, 'running')).toBe('running')
    expect(runtimeCompactionActivityStatus(started.compaction, 'cancelled')).toBe('recorded')
    expect(runtimeCompactionActivityStatus(completed.compaction, 'running')).toBe('completed')
    expect(executionHasActiveCompaction([imminent])).toBe(false)
    expect(executionHasActiveCompaction([imminent, started])).toBe(true)
    expect(executionHasActiveCompaction([completed])).toBe(false)
  })

  it('keeps FileChange Activities inside the Tool group without counting presentation rows as operations', () => {
    const fileChange = tool('files')
    fileChange.step.fileChanges = [{
      path: 'src/app.ts',
      changeKind: 'update',
      additions: 2,
      deletions: 1,
      diff: '@@ -1 +1,2 @@\n-old\n+new\n+next\n'
    }, {
      path: 'src/styles.css',
      changeKind: 'update',
      additions: 1,
      deletions: 1,
      diff: '@@ -1 +1 @@\n-red\n+green\n'
    }]

    const grouped = groupConsecutiveToolItems([fileChange, tool('verify')])

    expect(grouped).toMatchObject([{
      kind: 'toolGroup',
      items: [
        { step: { id: 'files', fileChanges: [{ path: 'src/app.ts' }, { path: 'src/styles.css' }] } },
        { step: { id: 'verify' } }
      ]
    }])
    expect(toolActivityGroupPresentation(
      grouped[0].kind === 'toolGroup' ? grouped[0].items : [],
      'succeeded'
    )).toMatchObject({
      primary: '已完成 2 个步骤',
      accessibleLabel: '已完成 2 个步骤'
    })
  })

  it('counts a Web search in the same operation group as other Tools', () => {
    const webSearch = tool('web-search')
    webSearch.step.title = 'Web 搜索'
    webSearch.step.activityDomain = 'tool'
    webSearch.step.iconKind = 'web'
    webSearch.step.toolName = 'WebSearch'

    const grouped = groupConsecutiveToolItems([tool('command'), webSearch])

    expect(grouped).toMatchObject([{
      kind: 'toolGroup',
      items: [
        { step: { id: 'command', iconKind: 'terminal' } },
        { step: { id: 'web-search', title: 'Web 搜索', iconKind: 'web' } }
      ]
    }])
    expect(toolActivityGroupPresentation(
      grouped[0].kind === 'toolGroup' ? grouped[0].items : [],
      'succeeded'
    )).toMatchObject({
      primary: '已完成 2 个步骤',
      accessibleLabel: '已完成 2 个步骤'
    })
  })

  it('shows only the last active Tool while an operation is in progress', () => {
    const presentation = toolActivityGroupPresentation([
      tool('one'),
      tool('two', 'running'),
      tool('three', 'waiting')
    ], 'waiting')

    expect(presentation).toEqual({
      status: 'waiting',
      statusLabel: '等待审批',
      primary: '等待审批',
      currentTitle: '指令 three',
      currentIconKind: 'terminal',
      countLabel: null,
      accessibleLabel: '等待审批：指令 three'
    })

    expect(toolActivityGroupPresentation([
      tool('one', 'failed'),
      tool('two', 'running')
    ], 'running')).toMatchObject({
      status: 'running',
      statusLabel: '执行中',
      countLabel: null
    })

    expect(toolActivityGroupPresentation([
      tool('one'),
      tool('two'),
      tool('three'),
      tool('four', 'failed'),
      tool('five', 'running')
    ], 'running')).toMatchObject({
      primary: '执行中',
      currentTitle: '指令 five',
      countLabel: null,
      accessibleLabel: '执行中：指令 five'
    })

    expect(toolActivityGroupPresentation([
      tool('one', 'recorded'),
      tool('two', 'running')
    ], 'running')).toMatchObject({
      countLabel: null,
      accessibleLabel: '执行中：指令 two'
    })
  })

  it('uses the concrete public instruction instead of a generic Tool row title', () => {
    const fileOperation = tool('file', 'running')
    fileOperation.step.title = '文件操作'
    fileOperation.step.currentInstruction = '修改 settings.ts'
    fileOperation.step.activityDomain = 'file'
    fileOperation.step.iconKind = 'file'

    expect(toolActivityGroupPresentation([fileOperation], 'running')).toMatchObject({
      primary: '执行中',
      currentTitle: '修改 settings.ts',
      accessibleLabel: '执行中：修改 settings.ts'
    })
  })

  it('uses the completed step summary for settled groups with mixed outcomes', () => {
    expect(toolActivityGroupPresentation([
      tool('one'),
      tool('two', 'failed'),
      tool('three', 'stopped')
    ], 'failed')).toMatchObject({
      status: 'completed',
      statusLabel: '含成功操作',
      primary: '已完成 3 个步骤',
      countLabel: null,
      accessibleLabel: '已完成 3 个步骤'
    })

    expect(toolActivityGroupPresentation([
      tool('one', 'recorded')
    ], 'succeeded')).toMatchObject({
      status: 'recorded',
      statusLabel: '已记录',
      primary: '已完成 1 个步骤',
      countLabel: null
    })
  })

  it('keeps a settled trailing Tool group active until the running Run reaches a real boundary', () => {
    expect(toolActivityGroupPresentation([
      tool('one'),
      tool('two', 'failed'),
      tool('three')
    ], 'running', true)).toEqual({
      status: 'running',
      statusLabel: '执行中',
      primary: '执行中',
      currentTitle: '指令 three',
      currentIconKind: 'terminal',
      countLabel: null,
      accessibleLabel: '执行中：指令 three'
    })

    expect(toolActivityGroupPresentation([
      tool('one', 'recorded')
    ], 'running', true)).toMatchObject({
      status: 'running',
      primary: '执行中',
      currentTitle: '指令 one',
      countLabel: null,
      accessibleLabel: '执行中：指令 one'
    })

    expect(toolActivityGroupPresentation([
      tool('one')
    ], 'succeeded', true)).toMatchObject({
      status: 'completed',
      primary: '已完成 1 个步骤',
      countLabel: null
    })
  })

  it('uses danger only when every Tool failed and keeps other no-success outcomes neutral', () => {
    expect(toolActivityGroupPresentation([
      tool('one', 'failed')
    ], 'failed')).toMatchObject({
      status: 'failed',
      statusLabel: '全部失败',
      primary: '已完成 1 个步骤',
      countLabel: null
    })

    expect(toolActivityGroupPresentation([
      tool('one', 'failed'),
      tool('two', 'stopped')
    ], 'failed')).toMatchObject({
      status: 'stopped',
      statusLabel: '已停止，含失败操作',
      primary: '已完成 2 个步骤',
      countLabel: null
    })
  })

  it('settles unfinished Tools after every terminal Run without inventing their results', () => {
    for (const activityStatus of ['running', 'waiting'] as const) {
      const items = [tool('one', activityStatus)]
      for (const runStatus of ['queued', 'running', 'waiting'] as const) {
        expect(toolActivityGroupHasActiveTool(items, runStatus)).toBe(true)
        expect(activityStatusForAgentRun(activityStatus, runStatus)).toBe(activityStatus)
      }
      for (const runStatus of ['succeeded', 'failed', 'cancelled'] as const) {
        const expected = runStatus === 'cancelled' ? 'stopped' : 'recorded'
        expect(toolActivityGroupHasActiveTool(items, runStatus)).toBe(false)
        expect(activityStatusForAgentRun(activityStatus, runStatus)).toBe(expected)
        expect(toolActivityGroupPresentation(items, runStatus, true)).toMatchObject({
          status: expected,
          statusLabel: runStatus === 'cancelled' ? '已停止' : '已记录',
          countLabel: null
        })
        for (const settled of ['completed', 'failed', 'stopped', 'skipped', 'recorded'] as const) {
          expect(activityStatusForAgentRun(settled, runStatus)).toBe(settled)
        }
      }
    }
  })

  it('counts skipped and unknown results as settled steps', () => {
    expect(toolActivityGroupPresentation([
      tool('success'), tool('skip', 'skipped'), tool('unknown', 'recorded')
    ], 'succeeded').primary).toBe('已完成 3 个步骤')
  })

  it('uses the parent Run outcome when counting unfinished tools in a paged group', () => {
    const items = [tool('visible running tool', 'running')]
    const aggregate = { toolCount: 3, counts: { completed: 1, failed: 0, stopped: 0, recorded: 0, running: 1, waiting: 1 } }
    const noSuccess = { ...aggregate, counts: { ...aggregate.counts, completed: 0, recorded: 1 } }
    expect(toolActivityGroupPresentation(items, 'cancelled', false, undefined, {}, aggregate))
      .toMatchObject({ status: 'completed', statusLabel: '含成功操作', primary: '已完成 3 个步骤' })
    expect(toolActivityGroupPresentation(items, 'cancelled', false, undefined, {}, noSuccess))
      .toMatchObject({ status: 'stopped', statusLabel: '已停止', primary: '已完成 3 个步骤' })
    expect(toolActivityGroupPresentation(items, 'failed', false, undefined, {}, noSuccess))
      .toMatchObject({ status: 'recorded', statusLabel: '已记录', primary: '已完成 3 个步骤' })
  })
})

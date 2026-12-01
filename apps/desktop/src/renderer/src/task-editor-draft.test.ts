import { describe, expect, it } from 'vitest'
import { taskEditorUpdate, taskEditorValues } from './task-editor-draft'

const original = taskEditorValues({
  title: '初稿', description: '周一交付', status: 'pending',
  assigneeAgentId: null, blockedReason: null, completionSummary: null
})
const titleEdit = { ...original, title: '定稿' }
const descriptionEdit = { ...original, description: '周三交付' }

describe('task edits from independent windows', () => {
  it('keeps independent edits in either save order', () => {
    for (const [first, second] of [[titleEdit, descriptionEdit], [descriptionEdit, titleEdit]]) {
      const stored = taskEditorUpdate(first, original, original).effective
      const { patch, effective } = taskEditorUpdate(second, stored, original)
      expect(Object.keys(patch)).toEqual([second === titleEdit ? 'title' : 'description'])
      expect(effective).toEqual({ ...titleEdit, description: '周三交付' })
    }
  })

  it('preserves a recovered form but only sends fields edited again when its baseline is missing', () => {
    const current = { ...descriptionEdit, assigneeAgentId: 'another-member' }
    expect(taskEditorUpdate(titleEdit, current, null).patch).toEqual({})
    expect(taskEditorUpdate(titleEdit, current, null, ['title'])).toEqual({
      patch: { title: '定稿' }, effective: { ...current, title: '定稿' }
    })
  })

  it('preserves a concurrently changed status and reason on a title-only submission', () => {
    const current = { ...original, status: 'blocked' as const, assigneeAgentId: 'member', blockedReason: '等待审批' }
    expect(taskEditorUpdate(titleEdit, current, original)).toEqual({
      patch: { title: '定稿' }, effective: { ...current, title: '定稿' }
    })
  })
})

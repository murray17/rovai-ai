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

  it('submits the visible title of a legacy draft without further edits', () => {
    expect(taskEditorUpdate(titleEdit, original, null)).toEqual({
      patch: { title: '定稿' }, effective: titleEdit
    })
    expect(taskEditorUpdate(original, original, null).patch).toEqual({})
  })

  it('compares the recovered form with the task at reopen and preserves later edits to other fields', () => {
    const atReopen = descriptionEdit
    const atSave = { ...atReopen, assigneeAgentId: 'another-member' }
    expect(taskEditorUpdate(titleEdit, atSave, atReopen)).toEqual({
      patch: { title: '定稿', description: '周一交付' },
      effective: { ...titleEdit, assigneeAgentId: 'another-member' }
    })
  })

  it('preserves a concurrently changed status and reason on a title-only submission', () => {
    const current = { ...original, status: 'blocked' as const, assigneeAgentId: 'member', blockedReason: '等待审批' }
    expect(taskEditorUpdate(titleEdit, current, original)).toEqual({
      patch: { title: '定稿' }, effective: { ...current, title: '定稿' }
    })
  })
})

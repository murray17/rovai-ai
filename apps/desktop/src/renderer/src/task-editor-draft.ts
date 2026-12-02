import type { TaskView } from '@contracts'

export function taskEditorValues(task: Pick<TaskView, 'title' | 'description' | 'status' | 'assigneeAgentId' | 'blockedReason' | 'completionSummary'>) {
  return {
    title: task.title, description: task.description, status: task.status,
    assigneeAgentId: task.assigneeAgentId ?? '', blockedReason: task.blockedReason ?? '',
    completionSummary: task.completionSummary ?? ''
  }
}

export type TaskEditorValues = ReturnType<typeof taskEditorValues>

export function taskEditorUpdate(
  input: TaskEditorValues, current: TaskEditorValues, base: TaskEditorValues | null
) {
  const baseline = base ?? current
  const changed = (field: keyof TaskEditorValues): boolean => input[field].trim() !== baseline[field].trim()
  const effective = { ...current }
  if (changed('title')) effective.title = input.title.trim()
  if (changed('description')) effective.description = input.description.trim()
  if (changed('status')) effective.status = input.status
  if (changed('assigneeAgentId')) effective.assigneeAgentId = input.assigneeAgentId
  if (effective.status === 'blocked' && changed('blockedReason')) effective.blockedReason = input.blockedReason.trim()
  if (effective.status === 'completed' && changed('completionSummary')) effective.completionSummary = input.completionSummary.trim()
  const patch = {
    ...(effective.title !== current.title && { title: effective.title }),
    ...(effective.description !== current.description && { description: effective.description }),
    ...(effective.status !== current.status && { status: effective.status }),
    ...(effective.assigneeAgentId !== current.assigneeAgentId && { assignee: effective.assigneeAgentId
      ? { operation: 'assign' as const, agentId: effective.assigneeAgentId } : { operation: 'clear' as const } }),
    ...(effective.blockedReason !== current.blockedReason && { blockedReason: effective.blockedReason }),
    ...(effective.completionSummary !== current.completionSummary && { completionSummary: effective.completionSummary })
  }
  return { patch, effective }
}

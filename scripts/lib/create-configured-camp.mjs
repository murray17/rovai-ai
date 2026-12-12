import { setTimeout as delay } from 'node:timers/promises'

export async function createConfiguredCampAndSend(request, input) {
  const preflight = await request('threads.creationPreflight')
  if (!preflight.admissible || !preflight.initialLeadAgentId) {
    throw new Error(`Camp creation preflight failed: ${JSON.stringify(preflight)}`)
  }

  const memberAgentIds = input.memberAgentIds
    ?? preflight.presentMembers.map((member) => member.agentId)
  const defaultLeadAgentId = input.defaultLeadAgentId
    ?? preflight.initialLeadAgentId
  const createResult = await request('threads.create', {
    commandId: `${input.commandId}:camp`,
    name: input.name ?? null,
    workspace: input.workspace
      ? { projectPath: input.workspace.projectPath }
      : null,
    memberAgentIds,
    defaultLeadAgentId,
    collaborationMode: 'peer'
  })
  const threadId = createResult.payload?.threadId
  if (createResult.status !== 'applied' || !threadId) {
    throw new Error(`Configured Camp creation failed: ${JSON.stringify(createResult)}`)
  }

  return sendExistingCampMessage(request, threadId, input.body, input.purpose, input)
}

/**
 * @param {{ commandId?: string, address?: { mode: string, agentIds?: string[] }, sourceAttachments?: object[] }} [options]
 */
export async function sendExistingCampMessage(request, threadId, body, purpose, options = {}) {
  const { commandId = crypto.randomUUID(), address = { mode: 'default' }, sourceAttachments = [] } = options
  const { commandResult } = await request('thread.messages.send', {
    commandId,
    threadId,
    content: composerDocumentForAddress(address, body),
    sourceAttachments,
    quotes: [],
    replyToThreadMessageId: null,
    execution: purpose === null ? null : { taskId: null, purpose, completionRole: 'required' }
  })
  const payload = { ...commandResult.payload, threadId }
  if (commandResult.status === 'accepted' && payload.deliveryIds?.length) {
    payload.agentRunIds = await dispatchedRuns(request, threadId, payload.deliveryIds)
  }
  return { ...commandResult, payload }
}

// Core returns delivery IDs before the scheduler claims them. Track only this send.
async function dispatchedRuns(request, threadId, deliveryIds) {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    const { messageDeliveries } = await request('threads.snapshot', { threadId })
    const deliveries = deliveryIds.map(id => messageDeliveries.find(item => item.id === id))
    const failed = deliveries.find(item => item && !item.targetAgentRunId && ['failed', 'cancelled'].includes(item.status))
    if (failed) throw new Error(`Delivery ${failed.id} failed before dispatch: ${failed.failureCode ?? failed.status}`)
    if (deliveries.every(item => item?.targetAgentRunId)) {
      return [...new Set(deliveries.map(item => item.targetAgentRunId))]
    }
    await delay(200)
  }
  throw new Error(`Timed out waiting for Run dispatch in ${threadId}: ${deliveryIds.join(', ')}`)
}

export function acceptedRun({ status, code, payload }) {
  const { threadId, agentRunIds } = payload
  if (status !== 'accepted' || !agentRunIds?.length) {
    throw new Error(`No Run dispatched in ${threadId}: ${code}`)
  }
  return { threadId, agentRunId: agentRunIds[0], agentRunIds }
}

export async function requestRunCancellation(request, threadId, run) {
  const cancel = expectedVersion => request('agentRuns.cancel', {
    commandId: crypto.randomUUID(),
    command: { threadId, agentRunId: run.id, expectedVersion }
  })
  let result = await cancel(run.version)
  if (result.code === 'command.version_conflict') {
    result = await cancel(result.payload.currentVersion)
  }
  if (result.status === 'rejected') throw new Error(`Cannot cancel Run ${run.id}: ${result.code}`)
  return result
}

export function composerDocumentForAddress(address, body) {
  if (address.mode === 'broadcast') {
    return {
      version: 2,
      segments: [
        { kind: 'atom', atom: { type: 'all_members' } },
        { kind: 'text', text: ` ${body}` }
      ]
    }
  }
  if (address.mode === 'explicit') {
    return {
      version: 2,
      segments: [
        ...address.agentIds.flatMap((agentId, index) => [
          { kind: 'atom', atom: { type: 'member', agentId } },
          { kind: 'text', text: index === address.agentIds.length - 1 ? ` ${body}` : ' ' }
        ])
      ]
    }
  }
  return { version: 2, segments: [{ kind: 'text', text: body }] }
}

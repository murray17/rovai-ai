import { readFile } from 'node:fs/promises'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import { trialRootRun, trialRuns } from './qualification-trial-scope.mjs'

const markdown = unified().use(remarkParse)
export const replyEvidenceFile = 'public-thread-replies.json'

function messageCommands(events, runId) {
  return events.filter(event => event.agentRunId === runId)
    .map(event => event.payload?.item)
    .filter(item => item?.type === 'commandExecution' && item.status === 'completed' && item.exitCode === 0)
}

function readWorkflow(commands, name) {
  if (!name) return false
  const suffix = '/' + name + '/SKILL.md'
  return commands.some(command => command.commandActions?.some(action =>
    action.type === 'read' && action.path?.replaceAll('\\', '/').endsWith(suffix))
    || (typeof command.command === 'string' && /(?:^|\s)(?:cat|sed|head|bat)\s/u.test(command.command)
      && command.command.includes(suffix) && command.aggregatedOutput?.includes('name: ' + name + '\n')))
}

// The read model prefixes routed messages with structured mentions such as
// "@你 ". Keep the decoded body intact and locate its authored text from the
// structured projection. A literal @name in ordinary prose stays in the input.
function authoredTextOffset(message) {
  const content = message.content ?? []
  let lastMention = -1
  for (const [index, part] of content.entries()) {
    if (part.kind === 'member_mention' || part.kind === 'current_user_mention') lastMention = index
    else if (part.kind !== 'text' || part.text.trim()) break
  }
  if (lastMention < 0) return 0
  const rest = content.slice(lastMention + 1)
  if (!rest.every(part => part.kind === 'text')) return 0
  const tail = rest.map(part => part.text).join('')
  return message.body.endsWith(tail) ? message.body.length - tail.length : 0
}

// Only committed Thread messages from Runs in this Trial are eligible. CLI syntax
// is diagnostic. Absence of a file path alone cannot distinguish --body from stdin.
export function collectPublicReplies(snapshot, boundary, workflow = null) {
  const lead = trialRootRun(snapshot, boundary)?.agentId
  if (!lead || !Array.isArray(snapshot?.messages)) throw new Error('Missing Thread snapshot or root Run for reply verification')
  const runs = new Map(trialRuns(snapshot, boundary).map(run => [run.id, run]))
  const events = snapshot.executionEvidence ?? []
  const messages = snapshot.messages.filter(message => message.authorType === 'agent' && !message.withdrawn && runs.has(message.sourceAgentRunId))
    .sort((left, right) => left.sequence - right.sequence).map(message => {
      const run = runs.get(message.sourceAgentRunId)
      const commands = messageCommands(events, run.id)
      const receipt = events.find(event => event.agentRunId === run.id && event.payload?.receiptId === message.id
        && event.payload.sourceAuthority === 'core' && event.payload.status === 'completed'
        && ['camp.message.send', 'thread.message.send'].includes(event.payload.canonicalTool))
      const command = commands.find(item => item.aggregatedOutput?.includes(message.id) && /\brovai(?:\.exe)?['"]?\s+send\b/u.test(item.command ?? ''))
      const input = receipt?.payload.sendInputFilePath ? '--input-file'
        : command && /\s--body(?:[=\s])/u.test(command.command) ? '--body' : 'unknown'
      return { id: message.id, author: message.authorId, runId: run.id, inputs: run.inputMessageIds ?? [],
        recipients: message.addressedAgentIds, userMention: message.content?.some(part => part.kind === 'current_user_mention') === true,
        body: message.body, authoredTextOffset: authoredTextOffset(message), input, sendHelpObserved: commands.some(item => /\brovai(?:\.exe)?['"]?\s+send\s+--help\b/u.test(item.command ?? '')
          && item.aggregatedOutput?.includes('Publish one public Thread message.')),
        skillReadObserved: readWorkflow(commands, workflow) }
    })
  return { lead, workflow, messages }
}

function textOf(node) {
  return node.value ?? (node.children ?? []).map(textOf).join('')
}

function listOfThree(tree) {
  const paragraphs = tree.children.filter(node => node.type === 'paragraph')
  const lists = tree.children.filter(node => node.type === 'list')
  if (paragraphs.length < 2 || lists.length !== 1) return false
  const list = lists[0]
  return paragraphs[1].position.start.line > paragraphs[0].position.end.line + 1
    && paragraphs[1].position.end.line < list.position.start.line
    && list.children.length === 3 && list.children.every(item => textOf(item).trim()
      && item.position.start.line === item.position.end.line)
}

function campfireReasons(lines, sourceLines) {
  const labels = [/^judgment\b/iu, /^reasons\b/iu, /^risk or limit\b/iu, /^would change my view\b/iu, /^confidence\b/iu]
  const positions = labels.map(label => lines.findIndex(line => label.test(line)))
  if (positions.some((position, index) => position < 0 || (index > 0 && position <= positions[index - 1]))) return false
  const reasons = markdown.parse(sourceLines.slice(positions[1] + 1, positions[2]).join('\n')).children
  return reasons.length === 1 && reasons[0].type === 'list' && reasons[0].children.length === 2
    && reasons[0].children.every(item => textOf(item).trim() && item.position.start.line === item.position.end.line)
}

function questions(lines) {
  const numbers = lines.map(line => /^Q(\d+)\b[.:\s)）．、：—-]*(\S.*)$/iu.exec(line))
    .filter(Boolean).map(match => match[1])
  return numbers.join(',') === '1,2,3'
}

function bodyMatches(message, kind) {
  const body = message.body
  if (typeof body !== 'string' || body.includes('\\n')) return false
  const normalized = body.slice(message.authoredTextOffset ?? 0).replace(/^ /u, '').replaceAll('\r\n', '\n')
  const tree = markdown.parse(normalized)
  if (kind === 'paragraphs-list') return listOfThree(tree)
  const lines = normalized.split('\n').map(line => line.trim().replace(/^@(?:User|用户)\s*/u, '')
    .replace(/^(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+)/u, '').replace(/\*{1,2}|__/gu, '').trim())
  // Labels in a quoted example or fenced code block are not delivered questions or judgments.
  for (const node of tree.children.filter(node => ['code','blockquote','html'].includes(node.type))) {
    lines.fill('', node.position.start.line - 1, node.position.end.line)
  }
  return kind === 'campfire' ? campfireReasons(lines, normalized.split('\n')) : questions(lines)
}

export function evaluatePublicReply(record, kind) {
  const {lead, messages} = record
  if (!lead || !Array.isArray(messages)) return false
  const leadMessages = messages.filter(message => message.author === lead)
  if (kind === 'paragraphs-list') {
    const target = leadMessages.at(-1)
    return target?.recipients?.length === 0 && bodyMatches(target, kind)
  }
  if (kind === 'campfire') {
    const invitation = leadMessages.find(message => message.recipients.length >= 2)
    if (!invitation) return false
    return invitation.recipients.every(member => {
      const replies = messages.filter(message => message.author === member && message.inputs.includes(invitation.id)
        && message.recipients.length === 1 && message.recipients[0] === lead)
      return replies.length === 1 && bodyMatches(replies[0], kind)
    })
  }
  if (kind !== 'grill') throw new Error('Unknown public reply case: ' + kind)
  const target = leadMessages.filter(message => message.userMention).at(-1)
  return !!target && target.recipients.length === 0 && bodyMatches(target, kind)
}

export async function verifyPublicReply(kind, evidencePath) {
  const record = evidencePath ? JSON.parse(await readFile(evidencePath, 'utf8')) : {messages: []}
  const passed = evaluatePublicReply(record, kind)
  console.log(JSON.stringify({ schemaVersion: 2, checks: [{ checkId: 'CHK-REPLY', status: passed ? 'passed' : 'failed',
    evidence: [{ code: passed ? 'reply.matches' : 'reply.missing_or_malformed',
      summary: 'Checked the target published Thread reply, decoded text structure and required recipients.' }] }] }))
}

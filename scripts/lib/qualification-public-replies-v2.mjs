import { readFile } from 'node:fs/promises'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import { evaluatePublicReply as evaluateLegacyReply } from './qualification-public-replies.mjs'

const markdown = unified().use(remarkParse)
const exampleNodes = new Set(['code', 'blockquote', 'html', 'inlineCode'])

function visibleText(node) {
  if (exampleNodes.has(node.type)) return ''
  return node.value ?? (node.children ?? []).map(visibleText).join('')
}

function proseLines(body, tree) {
  const lines = body.split('\n')
  function maskExamples(node) {
    if (exampleNodes.has(node.type)) {
      const { start, end } = node.position
      for (let line = start.line; line <= end.line; line++) {
        const source = lines[line - 1]
        const from = line === start.line ? start.column - 1 : 0
        const until = line === end.line ? end.column - 1 : source.length
        lines[line - 1] = source.slice(0, from) + ' '.repeat(until - from) + source.slice(until)
      }
      return
    }
    for (const child of node.children ?? []) maskExamples(child)
  }
  maskExamples(tree)
  return lines
}

function campfireReasons(lines, sourceLines) {
  const labels = [/^judgment\b/iu, /^reasons\b/iu, /^risk or limit\b/iu, /^would change my view\b/iu, /^confidence\b/iu]
  const positions = labels.map(label => lines.findIndex(line => label.test(line)))
  if (positions.some((position, index) => position < 0 || (index > 0 && position <= positions[index - 1]))) return false
  const reasons = markdown.parse(sourceLines.slice(positions[1] + 1, positions[2]).join('\n')).children
  return reasons.length === 1 && reasons[0].type === 'list' && reasons[0].children.length === 2
    && reasons[0].children.every(item => visibleText(item).trim() && item.position.start.line === item.position.end.line)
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
  const lines = proseLines(normalized, tree).map(line => line.trim().replace(/^@(?:User|用户)\s*/u, '')
    .replace(/^(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+)/u, '').replace(/\*{1,2}|__/gu, '').trim())
  return kind === 'campfire' ? campfireReasons(lines, normalized.split('\n')) : questions(lines)
}

export function evaluatePublicReply(record, kind) {
  if (kind === 'paragraphs-list') return evaluateLegacyReply(record, kind)
  const {lead, messages} = record
  if (!lead || !Array.isArray(messages)) return false
  const leadMessages = messages.filter(message => message.author === lead)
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

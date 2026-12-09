export function fakeCodexAcceptanceRuntime() {
  return `#!/usr/bin/env node
import readline from 'node:readline'

const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity })
const nativeThreadId = 'thread-structured-skill-acceptance-' + process.pid
let turnOrdinal = 0
const send = (message) => process.stdout.write(JSON.stringify(message) + '\\n')

for await (const line of lines) {
  if (!line.trim()) continue
  const message = JSON.parse(line)
  if (message.id === undefined) continue
  const method = message.method
  if (method === 'initialize') {
    send({ jsonrpc: '2.0', id: message.id, result: { serverInfo: { name: 'rovai-acceptance', version: '1' } } })
    continue
  }
  if (method === 'config/read') {
    send({ jsonrpc: '2.0', id: message.id, result: { config: { mcp_servers: {} }, layers: [] } })
    continue
  }
  if (method === 'thread/start' || method === 'thread/resume') {
    const threadId = message.params?.threadId ?? nativeThreadId
    send({ jsonrpc: '2.0', id: message.id, result: { thread: { id: threadId }, instructionSources: [] } })
    continue
  }
  if (method === 'turn/start') {
    turnOrdinal += 1
    const threadId = message.params?.threadId ?? nativeThreadId
    const turnId = 'turn-structured-skill-' + turnOrdinal
    const item = {
      id: 'message-structured-skill-' + turnOrdinal,
      type: 'agentMessage',
      status: 'completed',
      text: 'Structured Skill context acceptance completed.'
    }
    send({ jsonrpc: '2.0', id: message.id, result: { turn: { id: turnId } } })
    setTimeout(() => {
      send({ method: 'turn/started', params: { threadId, turn: { id: turnId, status: 'inProgress', items: [] } } })
      send({ method: 'item/completed', params: { threadId, turnId, item } })
      send({ method: 'turn/completed', params: { threadId, turn: { id: turnId, status: 'completed', items: [item] } } })
    }, 1000)
    continue
  }
  send({ jsonrpc: '2.0', id: message.id, result: {} })
}
`
}

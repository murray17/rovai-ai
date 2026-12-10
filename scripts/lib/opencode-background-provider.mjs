import { createServer } from 'node:http'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const completionRule = '- Do not background required finite commands or native subagents. If a tool backgrounds them, collect results and complete authorized follow-up before your final response. Do not assume background completion will resume your work.'
export const backgroundDelayMs = 6_000

export async function startOpenCodeBackgroundProvider(fixtureRoot, projectRoot) {
  const home = join(fixtureRoot, 'native-home')
  await mkdir(home)
  const started = join(projectRoot, 'background-started')
  const result = join(projectRoot, 'background-result')
  await writeFile(join(projectRoot, 'acp-background.cjs'), [
    "const fs = require('node:fs')",
    `fs.writeFileSync(${JSON.stringify(started)}, String(process.pid))`,
    `setTimeout(() => fs.writeFileSync(${JSON.stringify(result)}, 'finished'), ${backgroundDelayMs})`
  ].join('\n'))

  const requests = []
  let firstPromptRuleCount
  const server = createServer(async (request, response) => {
    requests.push(Date.now())
    try {
      let raw = ''
      for await (const chunk of request) raw += chunk
      const { messages, tools, model } = JSON.parse(raw)
      const textOf = ({ content } = {}) => typeof content === 'string'
        ? content : (content ?? []).map(part => part.text ?? '').join('\n')
      const lastUser = textOf(messages.findLast(message => message.role === 'user'))
      const toolReturned = messages.at(-1).role === 'tool'
      let answer = 'ROVAI_OPENCODE_ACP_OK'
      let shell
      if (!tools?.length) {
        answer = 'OpenCode acceptance'
      } else {
        firstPromptRuleCount ??= messages.flatMap(message => textOf(message).split('\n'))
          .filter(line => line === completionRule).length
        if (lastUser.includes('REAP_RESUMED')) {
          answer = 'REAP_RESUMED'
        } else if (lastUser.includes('REAP_BACKGROUND')) {
          answer = 'REAP_BACKGROUND'
          if (toolReturned) {
            // Let the command prove it actually started before the root prompt can end.
            const deadline = Date.now() + backgroundDelayMs
            while (true) {
              try {
                await readFile(started)
                break
              } catch (error) {
                if (error.code !== 'ENOENT' || Date.now() >= deadline) throw error
              }
              await delay(20)
            }
          } else {
            shell = { command: 'node ./acp-background.cjs', description: 'Start delayed fixture', background: true }
          }
        } else if (lastUser.includes('ROVAI_OPENCODE_CLI_PRINTF_OK')) {
          answer = 'ACP_COMMAND_OUTPUT_OK'
          if (!toolReturned) shell = { command: 'echo ROVAI_OPENCODE_CLI_PRINTF_OK', description: 'Foreground marker' }
        }
      }
      const id = crypto.randomUUID()
      const delta = shell
        ? { role: 'assistant', tool_calls: [{ index: 0, id, type: 'function', function: { name: 'shell', arguments: JSON.stringify(shell) } }] }
        : { role: 'assistant', content: answer }
      const chunk = (delta, finish_reason) => 'data: ' + JSON.stringify({
        id, object: 'chat.completion.chunk', created: 1, model, choices: [{ index: 0, delta, finish_reason }]
      }) + '\n\n'
      response.writeHead(200, { 'content-type': 'text/event-stream' })
      response.end(chunk(delta, null) + chunk({}, shell ? 'tool_calls' : 'stop') + 'data: [DONE]\n\n')
    } catch (error) {
      response.writeHead(500)
      response.end(String(error))
    }
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const model = 'local/fixture'
  const config = {
    model, small_model: model, enabled_providers: ['local'],
    provider: { local: {
      npm: '@ai-sdk/openai-compatible', name: 'Local fixture', env: [],
      options: { baseURL: `http://127.0.0.1:${server.address().port}/v1`, apiKey: 'fixture' },
      models: { fixture: { name: 'Fixture', tool_call: true, limit: { context: 200000, output: 2048 } } }
    } }
  }
  return {
    started, result, requests,
    get firstPromptRuleCount() { return firstPromptRuleCount },
    environment: {
      ...Object.fromEntries(['PATH', 'SHELL', 'TMPDIR', 'TMP', 'TEMP', 'SystemRoot', 'COMSPEC', 'PATHEXT', 'ROVAI_OPENCODE_BIN']
        .filter(key => process.env[key]).map(key => [key, process.env[key]])),
      ...(process.platform === 'win32' ? { APPDATA: join(home, 'Roaming'), LOCALAPPDATA: join(home, 'Local') } : {}),
      HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: join(home, 'config'), XDG_DATA_HOME: join(home, 'data'),
      XDG_STATE_HOME: join(home, 'state'), XDG_CACHE_HOME: join(home, 'cache'),
      OPENCODE_DISABLE_MODELS_FETCH: '1', OPENCODE_CONFIG_CONTENT: JSON.stringify(config)
    },
    close: () => new Promise(resolve => server.close(resolve))
  }
}

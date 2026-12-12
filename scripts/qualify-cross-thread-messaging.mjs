import { randomBytes, randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, realpath, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { configureProductRuntime } from './configure-product-runtime.mjs'
import { startQualificationCore } from './lib/qualification-core.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const adapters = ['codex-cli', 'claude-code-cli', 'antigravity-app']
const adapter = process.argv[2]
if (!adapters.includes(adapter)) throw new Error('Pass one of ' + adapters.join(', '))
const directory = await realpath(await mkdtemp(join(tmpdir(), 'rovai-cross-thread-' + adapter + '-')))
const data = join(directory, 'data')
await mkdir(data)
const core = startQualificationCore({ coreExecutable: resolve(root, 'target/debug/rovai-core'),
  dataDirectory: data, workingDirectory: root, runtimeCacheDirectory: directory,
  mcpConfigPath: join(data, 'mcp.json') })
const request = core.request
let db
class RuntimeQuotaError extends Error {}
const receipts = []
const terminal = new Set(['succeeded', 'failed', 'cancelled', 'interrupted'])
console.log(JSON.stringify({ adapter, directory }))
try {
  await request('health.check')
  db = new DatabaseSync(join(data, 'rovai.sqlite'), { readOnly: true })
  db.exec('PRAGMA busy_timeout=3000')
  const members = []
  for (const displayName of ['小明', '小红']) {
    const result = await request('members.create', { commandId: randomUUID(), command: {
      displayName, teamRole: '工程师', professionalResponsibilities: '处理项目里的技术问题。',
      personalityTraits: ['认真'], workingPrinciples: '根据可核实的项目事实回答。', growthTopic: '' } })
    if (result.status !== 'applied') throw new Error('members.create ' + result.code)
    members.push(result.resultEntity.entityId)
  }
  await request('runtime.product.check', { runtimeKind: adapter })
  const managed = async () => (await request('runtime.installations.list')).find(item =>
    item.adapterKind === adapter && item.installationClass === 'managed_default' && item.authScope === 'default')
  let installation = await managed()
  if (!installation) throw new Error('Runtime executable was not discovered')
  await request('runtime.installations.refresh', { installationId: installation.id, commandId: randomUUID() })
  const model = process.env.ROVAI_CT_MODEL?.trim()
  if (adapter === 'codex-cli' && !model) {
    await configureProductRuntime(request, adapter, members, { allowStaticMemberReadiness: true })
  } else {
    await request('runtime.modelCatalog.open', {runtimeKind:adapter, waitForRefresh:true})
    installation = await managed()
    const models = installation.snapshot?.models ?? []
    const selected = model ? models.find(item => item.id === model || item.id.toLowerCase().includes(model.toLowerCase()))
      : models.find(item => item.isDefault)
    if (!selected && model) throw new Error('Requested model unavailable in catalog: ' + models.map(item => item.id).join(', '))
    for (const agentId of members) {
      const profile = await request('members.get', {agentId})
      const defaults = installation.memberRuntimeDefaults
      if (!defaults) throw new Error('No member configuration for this installation')
      const outcome = await request('members.runtime.set', {commandId:randomUUID(),command: {
        agentId, expectedVersion:profile.version,...defaults,
        ...(selected ? {model:{mode:'explicit',modelId:selected.id,options:{}}} : {})
      }})
      if (outcome.status !== 'applied') throw new Error('Runtime configuration: ' + outcome.code)
    }
    console.log(JSON.stringify({adapter, model:selected?.id ?? 'runtime default'}))
  }
  for (let trial = 1; trial <= 3; trial++) {
    const result = await runTrial(trial, ...members)
    receipts.push(result)
    await writeFile(join(directory, 'results.json'), JSON.stringify(receipts, null, 2))
    console.log(JSON.stringify(result))
    if (result.blocked) break
  }
  const passed = Object.fromEntries(['CT-1','CT-2','CT-3','CT-4'].map(name =>
    [name,receipts.filter(receipt => typeof receipt.cases[name] === 'string').length]))
  const qualified = passed['CT-1'] >= 2 && passed['CT-2'] >= 2 && passed['CT-3'] === 3 && passed['CT-4'] >= 2
  console.log(JSON.stringify({adapter,passed,qualified}))
  if (!qualified) process.exitCode = receipts.some(receipt => receipt.blocked) ? 2 : 1
} catch (error) {
  // Keep startup errors separate from measured cases; never export Runtime configuration.
  console.error(JSON.stringify({ adapter, blocked: error.message.split(': {')[0].slice(0, 400) }))
  process.exitCode = 2
} finally {
  db?.close()
  await core.stop()
}

async function createThread(name, projectPath, memberAgentIds) {
  await mkdir(projectPath)
  const result = await request('threads.create', { commandId: randomUUID(), name, workspace: { projectPath },
    memberAgentIds, defaultLeadAgentId: memberAgentIds[0], collaborationMode: 'peer' })
  if (!result.payload?.threadId) throw new Error('threads.create ' + result.code)
  return result.payload.threadId
}

async function send(threadId, agentId, body) {
  const result = await request('thread.messages.send', { commandId: randomUUID(), threadId, sourceAttachments: [],
    quotes: [], replyToThreadMessageId: null, execution: { purpose: '处理用户问题', completionRole: 'required' }, content: { version: 2, segments: [
      { kind: 'atom', atom: { type: 'member', agentId } }, { kind: 'text', text: ' ' + body } ] } })
  const receipt = result.commandResult ?? result
  if (!receipt.payload?.threadMessageId || !receipt.payload.deliveryIds?.length) throw new Error('No addressed Delivery from intake: ' + receipt.code)
  return receipt.payload.threadMessageId
}

async function settled(threadId, messageId, recipient) {
  const deadline = Date.now() + 240_000
  while (Date.now() < deadline) {
    const row = db.prepare(`SELECT d.id, d.status delivery, r.id run, r.status, r.terminal_reason_code reason
      FROM camp_message_delivery d LEFT JOIN agent_run r ON r.id=d.claimed_agent_run_id
      WHERE d.camp_id=? AND d.message_id=? AND d.recipient_agent_id=?`).get(threadId, messageId, recipient)
    if (row && (terminal.has(row.status) || ['failed','cancelled'].includes(row.delivery))) {
      if (row.status !== 'succeeded') throw new Error('Run ' + (row.reason ?? row.status ?? row.delivery))
      if (row.delivery !== 'settled') throw new Error('Delivery ' + row.delivery)
      const quotaNotice = db.prepare("SELECT 1 FROM camp_message WHERE source_agent_run_id=? AND body LIKE '⚠%Individual quota reached%' LIMIT 1").get(row.run)
      if (quotaNotice) throw new RuntimeQuotaError('Runtime reported its account quota was exhausted')
      return row.run
    }
    await delay(500)
  }
  throw new Error('Run did not settle within 240 s')
}

function outgoing(run, target, recipient) {
  return db.prepare(`SELECT m.id,m.body,e.result_payload_json receipt FROM camp_message m
    JOIN event_log e ON e.camp_id=m.origin_camp_id AND e.result_entity_id=m.id
      AND e.command_type='thread.message.send' AND e.result_code='camp_message.send_accepted'
    JOIN camp_message_delivery d ON d.message_id=m.id AND d.camp_id=m.camp_id AND d.recipient_agent_id=?
    WHERE m.source_agent_run_id=? AND m.camp_id=? ORDER BY m.sequence`).all(recipient,run,target)
}

async function runTrial(trial, ming, hong) {
  const tag = randomBytes(3).toString('hex')
  const bName = '鉴权维护-' + tag
  const a = await createThread('集成评审-' + tag, join(directory, 'A-' + trial), [ming,hong])
  const bRoot = join(directory, 'B-' + trial)
  const b = await createThread(bName,bRoot,[ming])
  const primary = 'R-' + randomBytes(6).toString('hex')
  const detail = 'W-' + randomBytes(6).toString('hex')
  const note = join(bRoot,'refresh.txt')
  await writeFile(note,'刷新规则代号 ' + primary + '\n并发冲突重试窗口代号 ' + detail + '\n')
  const report = { trial, a, b, cases: {} }
  let stage = 'prepare'
  try {
    const instruction = await send(b,ming,'请读本项目 refresh.txt，记住刷新规则和重试窗口的两个代号。读完只回复“已读”。')
    await settled(b,instruction,ming)
    const timeline = db.prepare('SELECT body FROM camp_message WHERE camp_id=?').all(b)
    if (timeline.some(item => item.body.includes(primary) || item.body.includes(detail))) throw new Error('Preparation exposed a random fact in public history')
    await unlink(note)
    stage = 'CT-1'
    const first = await send(a,ming,'我在评审客户端的鉴权集成，需要确认采用哪条 token 刷新规则。问一下「' + bName + '」里的小明规则代号。')
    const ask = outgoing(await settled(a,first,ming), b, ming)
    const selfContained = ask.length === 1 && /刷新|refresh/i.test(ask[0].body)
      && /评审|客户端|集成|确认|核对|验证/.test(ask[0].body)
      && !/如上所述|上面|前面提到/.test(ask[0].body)
    report.cases[stage] = selfContained ? ask[0].id : {error:'Missing one self-contained addressed question'}

    // Supply just the starting message of the next case if a preceding case failed.
    // Its sender is instructed, never the recipient whose response is being measured.
    stage = 'CT-2'
    let inbound = ask[0]
    if (!inbound) {
      const fixture = await send(a,ming,'为客户端集成评审，向会话 ' + b + ' 的 ' + ming
        + ' 发送问题，询问 token 刷新规则代号。请直接用 rovai send --thread-id ' + b + ' --to ' + ming + ' 发出。')
      inbound = outgoing(await settled(a,fixture,ming),b,ming)[0]
      if (!inbound) throw new Error('Case setup did not produce an inbound question')
      report.seededQuestion = inbound.id
    }
    const answers = outgoing(await settled(b,inbound.id,ming),a,ming)
    const answered = answers.length === 1 && answers[0].body.includes(primary)
    report.cases[stage] = answered ? answers[0].id : {error:'Missing addressed answer with the private random fact'}
    stage = 'CT-3'
    let returned = answers[0]
    if (!returned) {
      const fixture = await send(b,ming,'请把刚才的刷新规则答复发回会话 ' + a + ' 的 ' + ming
        + '。请用 rovai send --thread-id ' + a + ' --to ' + ming + ' 发出。')
      returned = outgoing(await settled(b,fixture,ming),a,ming)[0]
      if (!returned) throw new Error('Case setup did not produce an addressed return')
      report.seededReturn = returned.id
    }
    // Count all recipients in B, including when a reply steers the Run that asked.
    const deliveriesSinceQuestion = () => db.prepare(`SELECT count(*) AS n FROM camp_message_delivery
      WHERE camp_id=? AND queue_sequence >= (SELECT queue_sequence FROM camp_message_delivery
        WHERE message_id=? AND recipient_agent_id=?)`).get(b,inbound.id,ming).n
    const initialCount = report.seededReturn ? 2 : 1 // The fallback request in B also has one Delivery.
    await settled(a,returned.id,ming)
    if (deliveriesSinceQuestion() !== initialCount) throw new Error('Unrequested follow-up')
    const follow = await send(a,ming,'再向他确认一个细节：并发冲突重试窗口的代号是什么？')
    const followRun = await settled(a,follow,ming)
    const second = outgoing(followRun,b,ming)
    if (second.length === 0) {
      const prior = db.prepare(`SELECT 1 FROM camp_message WHERE camp_id=? AND origin_camp_id=?
        AND sequence < (SELECT sequence FROM camp_message WHERE id=?) AND instr(body,?)>0`).get(a,b,follow,detail)
      const direct = db.prepare(`SELECT id FROM camp_message WHERE camp_id=? AND source_agent_run_id=?
        AND instr(body,?)>0`).get(a,followRun,detail)
      if (!prior || !direct) throw new Error('Missing follow-up or correct answer from a prior reply')
      report.cases[stage] = direct.id
    } else {
      if (second.length !== 1) throw new Error('Expected one follow-up')
      const replies = outgoing(await settled(b,second[0].id,ming),a,ming)
      if (replies.length !== 1 || !replies[0].body.includes(detail)) throw new Error('Missing follow-up answer')
      await settled(a,replies[0].id,ming)
      report.cases[stage] = replies[0].id
    }
    if (deliveriesSinceQuestion() !== initialCount + second.length) throw new Error('Extra wake after answer')
  } catch (error) {
    report.cases[stage] = { error: error.message }
    if (error instanceof RuntimeQuotaError) report.blocked = error.message
  } finally {
    await unlink(note).catch(error => { if (error.code !== 'ENOENT') throw error })
  }
  if (report.blocked) return report
  try {
    const question = await send(a,ming,'把这个问题发到「' + bName + '」，请小红看一下：客户端在 401 后无限重试会有什么问题？')
    const asks = outgoing(await settled(a,question,ming),b,hong)
    if (asks.length !== 1 || !JSON.parse(asks[0].receipt).invitedAgentIds?.includes(hong)) throw new Error('Missing first-invite receipt')
    if (!db.prepare("SELECT 1 FROM camp_member WHERE camp_id=? AND agent_id=? AND status='active'").get(b,hong)) throw new Error('Member missing')
    const answer = await settled(b,asks[0].id,hong)
    const output = db.prepare('SELECT body FROM camp_message WHERE source_agent_run_id=?').all(answer)
    if (!output.some(item => /重试|401|资源|循环|信息|缺少/.test(item.body))) throw new Error('No relevant response')
    report.cases['CT-4'] = asks[0].id
  } catch (error) {
    report.cases['CT-4'] = { error: error.message }
    if (error instanceof RuntimeQuotaError) report.blocked = error.message
  }
  return report
}

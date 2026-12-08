---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: proposed
revision: 4
last_updated: 2026-12-08
---

# 队员定向消息投递失败时通知原发送者 R4

**队员 A 发给队员 B 的消息，这条消息对应的投递最终失败时，Core 以系统身份回复原消息，并只投递给 A。** A 空闲就由这条投递唤醒，正忙就排到下一轮。通知写清哪位队员、哪条消息、已知失败原因。

- 只用现有能力：系统身份消息、`camp_message_delivery` 队列、`source_operation_id` 唯一索引。不加表，不加迁移。
- 不新增界面样式。会话里按现有系统消息显示，署名「系统」。
- 模型输入的字段结构不变。新增的只有通知正文模板和它的触发条件，前后对照见 §5。
- 分支 `rovai/a2a-failure-notice`，基线 `main@d788d7660`。

## R4 修订

Codex R3 复审确认产品规则，指出两处写法不准，均已核实：

- **§3.1 改回复用现有发表流程。** R3 说 `queue_camp_message_and_runs` 自己做寻址、要求在席，这是错的：在席检查在调用方的寻址解析里，helper 接收已解析的 `AddressResolution`。正常发表还会推进公屏尾水位、写引用和提及索引、入队后追加带 `deliveryIds` 的 `camp_message.sent`，提交后发消息变更通知；自己写一遍容易漏。改为按活跃成员资格确定 A，构造只含 A 的目标后调用这个 helper。
- **§5 不承诺只有两处会变。** 通知因预算排到下一批时，A 本轮的 `historyHint` 也会变；提示变长还可能按现有容量规则少带一条 `SELF_ACTIVE_TASKS`，或少领一条消息。条件改写为"通知可见但未选入本轮"，适用于任何成员。

## R3 修订

Codex R2 复审 3 条，均已对照代码核实，只改措辞和条件：

- **结果未知不只在重启后出现。** Core 运行中 Runtime 退出时，`reconcile_runtime_loss` 也会写 `accepted_input_outcome_unknown`（`runtime.rs:5064`）。原因码排除不变，措辞从"重启后"改为"结果未知"；§2 表头改为"结果已知"，避免读成其余失败都能证明没有副作用。
- **"用户随时能叫停"不准确。** 普通 Stop 只停当前 Run，不取消还没领取的投递（[精确 Stop](../../architecture/agent-run-recovery.md#5-精确-stop)），已排队的通知仍会被领取。归档会取消该会话待派发的投递（[归档与停止执行](../../contracts/thread-archive-v1.md#归档与停止执行)）。§1 的取舍照旧，只改写现有控制边界。
- **暂离时要能入队。** 自动化在调用发表流程前做寻址，要求收件人在席，会拒绝暂离的 A。通知不走这层寻址，按活跃成员资格入队，在席只作为领取条件（R4 修正了 §3.1 的具体写法）。

另按复审意见，§5 给出其他成员 `historyHint` 的精确前后值，并收窄"明确不变"；真实 Runtime 验收写明通过条件（§7）。

## R2 修订

Codex R1 评审 4 条，逐条对照代码核实：

- **结果未知的失败可能已经执行：成立，改为不通知。** `accepted_input_outcome_unknown` 表示输入可能已被 Runtime 接受（[恢复规则](../../architecture/agent-run-recovery.md#3-accepted--unknown-的自动失败收口)），写 "failed" 会诱导发送者把可能已生效的操作再做一遍。用户在界面上能看到执行状态。所以直接排除这个原因码，不为它另写一套措辞（§2）。§4 因此少一个触发点。
- **持续失败、持续改派会不断唤醒：不改。** 这是 R1 已经写明、用户确认过的取舍（§1）。每次唤醒都要发送者读到失败原因后主动再派一次，每次改派都是会话里看得见的消息。为假设中的循环加上"失败链"计数，需要新的状态和归属规则，第一版不做。
- **公屏通知会影响其他队员的 `historyHint`：成立，补一句说明，不另做对照。** 通知是一条公开消息，C 下一轮的 `historyHint` 可能从 "All visible messages…" 变成 "There are additional visible messages…"。A 发给 B 的普通消息本来就会造成同样的变化，规则和预算都不变（§5 明确不变）。
- **入队和领取条件要写清：成立，补一节。** 通知投递是普通投递，领取条件、FIFO 和批次预算全部沿用现有规则，不新增特例（§3.3）。§1 第 2 条的"同时读到两条"改为"按现有批次规则，可能同批"。

验收改为运行中失败，覆盖本次事故的结算路径；插话准备失败和结果未知用单测覆盖（§7）。决定编号因主干已占用 D114，改为 [D115](decisions.md#v1-72-d115)。

## 0. 现状

在会话 `rvcamp_01m8n5vx91eg0bbx2qre8k1z5c`（2026-12-08，UTC）里：

| 时间 | 事件 | 投递结果 |
| --- | --- | --- |
| 02:31:09 | 响子在 #51 把「本期开票税额」派给惠 | 02:31:13 `failed`，`runtime_quota_exceeded` |
| 02:31:14 | 响子这一轮结束 | |
| 02:32:24 | 用户 #52「你改完推到 master 部署」，响子回复「药师寺惠改完后提交给我审核」 | |
| 02:47:44 | 响子在 #55 让惠停手 | 02:47:46 `failed`，`runtime_quota_exceeded` |
| 03:05:28 | 用户追问后，响子才查 `rovai thread runs`，并说「失败原因从 runs 看不到」 | |

失败原因在 Core 里一直都有：`camp_message_delivery.failure_code` 和 `agent_run.last_error_code` 都是 `runtime_quota_exceeded`，`last_error_details_ref` 里还有原始报错 `Model usage has reached personal quota limit`。问题是发送者没有任何途径知道。#61 里响子说"以后派完先查 runs"，这只是 Agent 的口头承诺，靠不住。

## 1. 规则

1. 队员发给另一位队员的定向消息，对应投递最终失败，且没有待执行的自动重试时，Core 给原发送者发一条系统通知，写清哪位队员、哪条原消息、已知失败原因。
2. 通知走现有队列。#51 和 #55 都在响子领取前失败时，按现有批次规则可能同批读到。如果她已经领取了 #51 的失败通知，#55 才失败，那就再唤醒她一轮。不等几秒凑批，也不把两条正文拼成一条。
3. 同一条投递只通知一次。系统通知自身投递失败时，到此结束。

**明确取舍**：响子收到「额度不足」后仍然重新派给惠，新投递又失败时，她会再次被唤醒。第一版接受这个行为，不加刹车。Core 负责把失败说清楚，是否改派由响子结合用户指令决定。

现有的控制边界：普通 Stop 只停当前这一轮，不取消已经排队的通知；归档会话会取消该会话所有待派发的投递。

## 2. 什么算"最终失败"

投递进入 `status='failed'`，并且同时满足以下条件，才生成通知：

| 条件 | 判断方式 | 不满足时 |
| --- | --- | --- |
| 来源是消息 | `delivery.source_kind = 'message'` | 续跑等非消息投递不通知 |
| 原消息由队员自己发出 | `camp_message.origin_kind = 'agent'` | 用户、自动化、渠道和系统发出的不通知。不看 `author_type`：自动化可以用队员的名义发消息（`author_type='agent'`、`origin_kind='automation'`，`collaboration.rs` 的 `UserThreadMessageSource::Automation`），只看作者会把没派过活的队员叫起来。用户看界面上的执行状态即可；通知自己是 `origin_kind='system'`，它失败时也因此到此结束 |
| 发送者不是收件人 | `camp_message.author_id <> delivery.recipient_agent_id` | 不通知 |
| 失败是终态 | `failure_code IS NOT 'input_delivery_unknown'`（`failure_code` 为空也通知） | 插话结果未知的投递，之后可能回到 `waiting`（`steer.rs:396`），也可能改为 `settled`（`context.rs:3140`），所以不通知 |
| 结果已知 | `failure_code IS NOT 'accepted_input_outcome_unknown'` | 输入可能已被 Runtime 接受、结果对不上账：运行中 Runtime 退出（`action.rs` 的 `reconcile_runtime_loss`），或重启后发现执行丢失（`runtime.rs` 的 `settle_lost_agent_run_in_tx`、`db.rs` 恢复流程）。消息可能已经执行，说 "failed" 会诱导重做，所以不通知 |
| 会话未归档，发送者仍是活跃成员且未申请退出 | 写系统消息之前，在同一事务里检查 | 不通知。现有写入流程是先写消息、后入队，入队时才发现归档会留下一条没投递的系统消息；非成员时入队还会报错，把原来的失败结算一起回滚 |

**自动重试**：现在会话里的批量投递没有自动重试，生产代码从不递增 `automatic_retry_count`。所以"没有待执行的自动重试"目前等价于"投递已进入终态 `failed`"。这一条写进规则，是为了以后加自动重试时，只在最后一次失败后通知。

`cancelled` 不通知，比如收件人被移出、消息被撤回、用户停止。这些是有意结束，不是投递失败。

## 3. 通知内容

### 3.1 存储

| 字段 | 值 |
| --- | --- |
| `author_type` / `author_id` | `system` / `delivery-failure` |
| `origin_kind` | `system`（`CHECK` 已允许） |
| `reply_to_camp_message_id` | 原消息 id |
| `address_mode` / `addressed_agent_ids_json` / `effective_recipient_ids_json` | `explicit` / `[发送者]` / `[发送者]` |
| `source_operation_id` | `delivery-failure:<失败投递 id>`。已有唯一索引 `camp_message_source_operation_unique`，同一条投递重复结算时直接跳过 |
| 投递 | 给发送者入队一条普通 `camp_message_delivery`（`requested_mode='start'`） |

写入顺序：

1. 按 `source_operation_id` 查一次，已存在就跳过，不靠唯一约束报错来去重。
2. 按 §2 检查会话未归档、发送者是活跃成员且未申请退出。不检查在席。
3. 构造只含 A 的 `AddressResolution`，调用现有发表流程 `queue_camp_message_and_runs`：`message_author = system / delivery-failure`，`origin_kind = system`，`reply_to_camp_message_id = 原消息`，`command_id = source_operation_id`，并传入 `execution: Some(...)`（只有这样才会建投递，`collaboration.rs:4541`）。公屏尾水位、引用与提及索引、入队、带 `deliveryIds` 的 `camp_message.sent` 都由它完成。
4. 这个 helper 不写 `effective_recipient_ids_json`（现有自动化消息都是 `[]`），通知要显式写成 `[发送者]`。
5. 事务提交后要发消息变更通知（`thread.messages.changed`），已打开的回复链才会刷新。通知由按事务装配的 `message_changes::MessageChanges` 收集，目前装在命令网关（`command.rs`）、`channel.rs` 和 `thread_pending_input.rs`。三个触发点所在的事务都要确认装了它：领取时失败（`insert_batch_run`）和插话准备失败（`fail_preparation`）各自直接提交事务，`settle_run_deliveries` 的各个调用方也要逐个核对，缺的补上。

### 3.2 正文模板

```text
Message #{原消息 sequence} to {收件人显示名} failed ({failure_code}). No automatic retry is scheduled.
```

- 用英文。按 [Agent 指令英文化](model-context-change-agent-english.md)，进入 Agent 上下文的产品文字用英文，只有用户内容保持原语言；收件人显示名属于用户内容，原样写入。系统发出的 Mission 启动正文 `Start the current Mission.`（`collaboration.rs:3863`）是同类先例，界面上同样显示英文。
- **说消息失败，不说 Run 失败。** 插话准备失败时，失败的是这条消息的投递，收件人正在执行的 Run 不受影响（`application/steer.rs` 的 `dispatch_active_input`："Preparation errors belong to this source, never to the ongoing Run."）。同一个模板能覆盖 §4 的三个触发点。
- **正文写原消息号。** 系统消息卡片只显示「系统」、时间和正文，不渲染回复引用（`ThreadWorkspace.tsx:6602`）。没有消息号的话，同一位队员的两条失败通知正文完全相同。模型输入里每条消息都带 `sequence`，发送者能直接对上原消息。`anchorMessageId` 照常保留。
- `{failure_code}` 直接写原因码，比如 `runtime_quota_exceeded`。Core 没有现成的英文原因短句，不为本功能新建词表。没有 `failure_code` 时写 `reason not provided`。
- 不引用原消息内容，不附原始报错全文。

本次事故按此生成的两条通知：

```text
Message #51 to 药师寺惠 failed (runtime_quota_exceeded). No automatic retry is scheduled.
Message #55 to 药师寺惠 failed (runtime_quota_exceeded). No automatic retry is scheduled.
```

### 3.3 投递与领取

通知投递和发送者收到的其他消息一样排队，不新增特例：

- 发送者正在执行：排到下一轮。
- 发送者暂离（`profile_status` 不是 `present`）：照常入队，投递保持 `waiting`，回到在席后领取。在席只是领取条件（`delivery_queue.rs` 的领取查询），不是入队条件。
- 领取时失败，比如共享工作区不可用：通知投递按现有规则失败。通知自己是 `origin_kind='system'`，不会再派生通知；会话里仍能看到这条系统消息。
- 同批与否、批次预算：沿用现有 FIFO 和预算规则。

## 4. 触发点

在同一事务里，投递改成 `failed` 之后调用同一个函数 `notify_failed_delivery_sender(tx, delivery_id, now)`：

| 位置 | 场景 |
| --- | --- |
| `delivery_queue.rs::insert_batch_run` 带 `error_code` 时直接把投递写成 `failed` | 起跑前就失败：`workspace_unavailable`、`runtime_configuration_invalid`、`context_payload_too_large` |
| `delivery_queue.rs::settle_run_deliveries` | 执行以 `failed` 结束。本次事故走这里 |
| `steer.rs::fail_preparation` | 插话输入准备失败 |

不接的两处：`steer.rs::settle_execution` 写 `input_delivery_unknown`，以及 `db.rs` 恢复流程写 `accepted_input_outcome_unknown`，原因见 §2。运行中 Runtime 退出、重启后执行丢失，也会经 `settle_run_deliveries` 写入 `accepted_input_outcome_unknown`，由 §2 的原因码条件统一排除。

## 5. 模型输入对照

### 变更前

发送者的 `[RUN_INPUT].messages[]` 里不会出现投递失败的信息。

### 变更后

失败通知以系统消息的形式进入发送者的 `[RUN_INPUT].messages[]`。字段沿用现有系统发送者投影（`message_sender.rs:52`），不新增字段。以下为关键字段节选，实际投影还会按现有规则带上 `mentions` 等字段：

```json
{
  "messageId": "<通知 id>",
  "sequence": 62,
  "senderType": "system",
  "senderId": "system",
  "senderName": null,
  "body": "Message #51 to 药师寺惠 failed (runtime_quota_exceeded). No automatic retry is scheduled.",
  "anchorMessageId": "<原消息 id>"
}
```

通知是一条公开消息。任何成员（包括 A 自己）下一次领取时，只要这条通知可见但未选入本轮，就会按现有规则影响 `RUN_FACTS.historyHint`（[Run Facts v11](../../contracts/run-facts-v11.md#historyhint)）。典型情况：其他成员 C 和失败的 B 不会领取通知；A 的通知因批次预算排到下一批时，A 本轮也属于这种情况。

上次接受边界为 `P`，`P` 之后除这条通知外，没有其他本轮未选入的公开消息时：

| `P` | 变更前 | 变更后 |
| --- | --- | --- |
| `P > 0` | `All visible messages after sequence {P} are in RUN_INPUT or were written by you.` | `There are additional visible messages after sequence {P} beyond RUN_INPUT and messages written by you.` |
| `P = 0` | `All visible messages in this Thread are in RUN_INPUT or were written by you.` | `There are additional visible messages in this Thread beyond RUN_INPUT and messages written by you.` |

`P` 之后本来就有另一条可见、未选入本轮、且不是本人写的消息时（比如 A 发给 B 的原消息之于 C），提示不变。本人写的消息不计入。同一 Thread 的单聊、投递合同升版见[独立说明](model-context-change-delivery-failure-notice.md)。

提示变长后，按现有容量规则（`context/claim.rs`），本批可能少带一条 `SELF_ACTIVE_TASKS`，或少领一条消息。这是现有预算机制对任何公开消息的同样反应，本提案不改预算规则。

### 明确不变

- Bootstrap 和 Charter 不变，不修改 Charter 里"不轮询执行状态"的说法。
- 不新增 section 或字段。消息字段、排序、截断、`historyHint` 选择规则和批次预算规则都不变。
- 上面列出的变化，都是现有规则对"多了一条公开系统消息"的反应，不是新规则。

按[模型上下文变更治理](../../development/model-context-change-governance.md)，本节的独立说明见 [model-context-change-delivery-failure-notice.md](model-context-change-delivery-failure-notice.md)，二次确认记录在那里。

## 6. 不保证的边界

- 发送者在失败前已退出会话，或会话已归档：不通知。
- 结果未知（`accepted_input_outcome_unknown`，运行中 Runtime 退出或重启后执行丢失）：不通知，用户在界面上看执行状态。
- 同一位收件人连续多次失败：每条投递各通知一次，不合并。
- 发送者处理通知时又把活派给同一个失败的队员：按 §1 的取舍，可能再收到通知。
- 界面上这条系统消息显示英文正文，与 Mission 启动消息一致，不做本地化。
- `rovai thread runs` 不显示失败原因：与本提案无关，另作小修。

## 7. 测试与验收

Rust 单测（`delivery_queue.rs` 现有 Fixture）：

1. 队员 → 队员的投递在 `settle_run_deliveries` 里失败：生成一条系统消息，回复原消息，只给发送者入队一条投递，正文与 §3.2 模板逐字一致。
2. 领取时直接失败：同上。
3. 同一投递重复结算：只有一条通知。
4. 原消息不是 `origin_kind='agent'`：用户、系统、自动化都不通知，自动化以队员名义发的消息也不通知。
5. `input_delivery_unknown`、`accepted_input_outcome_unknown`：不通知。后者沿用现有的运行中 Runtime 丢失测试场景。
6. 插话准备失败（`steer.rs::fail_preparation`）：通知发送者，收件人正在执行的 Run 不受影响。
7. 通知自身的投递失败：不再产生通知。
8. 发送者已离开或已申请退出、会话已归档：不写系统消息，原来的失败结算正常提交。
9. 没有 `failure_code` 时括号里写 `reason not provided`。
10. B 失败时 A 处于暂离：照常入队；A 回到在席后领取，恰好收到一条通知。

真实 Runtime 验收（隔离 `userData`）：

- 让收件人队员在执行中失败（比如给它的 Runtime 配一个无效的 API Key，Run 起来后调用模型时才被拒绝），走 `settle_run_deliveries`，与本次事故同一条路径。发送者派活后结束当前轮。通过条件：B 的 Run 确实已启动；原投递写入了 §2 认可的失败码；用户不再发言，A 被自动唤醒，她实际收到的 `[RUN_INPUT]` 含原消息号、失败队员和原因。之后她是向用户说明还是直接改派，都算通过。
- 发送者正在执行时收件人失败：通知排到下一轮，不打断当前轮。

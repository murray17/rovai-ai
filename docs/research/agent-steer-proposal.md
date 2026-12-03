---
document_type: implementation-proposal
authority: proposed-agent-steer-design
status: accepted-design-input
revision: 6
confirmation_status: confirmed
implementation_status: implemented
review_baseline: 4003de9295230c8570b9cc3cd2221fc2b9296bd7
last_updated: 2026-12-02
---

# Agent 插话提案

功能设计在 R6 获准实施。发送教学的后续确认、前后文本与定向验收见 [R9 上下文变更记录](../versions/v1.72/model-context-change-agent-steer.md)。

同一公开 Thread 里，Agent 要纠正队友当前工作或交回队友为本轮工作请求的结果时，可以用
`rovai send --to <队员> --steer` 把这条消息补进队友正在执行的这一轮。发送方只点名队员，不填 Run ID；
会话里只发布一条消息，作者是发送方。独立任务照常用 `--to`。

Core 已有完整的 User 插话链路：资格计算、发布事务内绑定、调度投递、Runtime 回执、本轮来不及时退回普通队列、
结果未知不重发。见[用户运行中插话](../architecture/public-a2a-message-delivery.md#用户运行中插话)。
本提案把这条链路开放给 Agent 作者，给 Send 增加 `--steer`，给 `thread runs` 增加 `canSteer`，
在 `send --help` 说明使用条件，并精简这两个命令的 Agent 输出和帮助。

修订记录：

- R2：发送后立即返回，不等待 Runtime 回执；首版不设插话次数上限；插话教学只加一句。
- R3：旧 A2A_GUIDANCE 代码清理单独处理。
- R4：恢复 Send 与 `thread runs` 的输出和帮助精简；Session Charter 不改。
- R5：回执路由写入已存储的命令结果；新增迁移更新 Manifest 触发器；写明 epoch 与回队规则；手工核对入口不开放；执行窗口不新增作者投影。
- R6：迁移目标更正为现行 v40 Manifest 触发器；执行窗口“原消息”改用按消息 ID 定位，使 Agent 消息可以打开。

## 1. 按队员插话

| 项目          | 规则                                                                                                                                       |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 输入          | 新增布尔 `steer`，CLI 为 `--steer`。必须带至少一个 `--to`；与 `--public-only` 同用返回现有 `message.public_only_conflict`；不带 `--to` 返回 `message.invalid_input` |
| 插话范围        | 只有 `--to` 明确指定的队员参与插话判定。正文里的 @ 仍按现有规则成为收件人，但只建立普通 Delivery。同一队员既在 `--to` 又被正文 @ 时，按 `--to` 处理                                            |
| 指向自己        | 沿用现有 `message.addressing_invalid` / `self_target`                                                                                        |
| 附件与 User 提醒 | `--file`、`--to-user` 照常可用；User 插话已支持附件                                                                                                   |
| 发布          | 仍是一条公开 ThreadMessage，作者为发送方队员；不新增正文、不新增写工具                                                                                               |
| 判定时机        | 在发布事务内，复用并泛化 `steer::route_user_message`：去掉作者必须是 User 的条件，并只处理 `--to` 指定队员的 Delivery                                                     |
| 绑定 | 目标队员在本 Thread 有活动 batch Run，且 `active_input_availability().can_steer` 为真，就按现有规则绑定：running / waiting 绑定当前 epoch；尚未启动的 queued Run 绑定启动后的 epoch，即当前值加 1，初始输入被接受后再投递 |
| 回退          | 不能绑定时，同一条消息走普通 waiting Delivery，按原队列启动或合并                                                                                                |
| 上限          | 首版不设插话次数上限                                                                                                                               |
| 界面 | 沿用已定规则：插话是普通气泡、不显示接收状态、不加说明文字。执行窗口插话行的可见标题本来就是“插话”，只把读屏名称“用户插话”改为“插话”；作者通过行内“原消息”跳到会话里的消息气泡查看，不新增作者投影。“原消息”现在走用户消息锚点导航，只接受 User 与外部用户消息；改为复用按消息 ID 定位的 `revealReplyParent(messageId)`，User 插话同样适用 |

投递路径上需要放开 User 作者限制的位置；漏掉任一处都会出现消息已发布却进不了对方本轮：

- `crates/rovai-core/src/steer.rs`：发布事务路由。
- `crates/rovai-core/src/context/input.rs`：插话输入选择。
- `crates/rovai-core/src/execution_input.rs`：执行窗口输入详情。
- Manifest 准入触发器 `context_manifest_v40_only_insert`。作者限制最早写在 `crates/rovai-core/src/db_steer.rs` 的 v39 触发器中，后续迁移已把它改名为 v40，现行 Manifest 版本的准入分支都叠加在 v40 上。它已安装在用户的 SQLite 中，只改 Rust 常量不会生效；须新增一条向前迁移重建 v40 触发器，只放开当前 Manifest 版本 Steer 分支的作者准入，历史版本分支不动。否则升级用户会先拿到 `steer_bound`，接收方写 Manifest 时再失败，Runtime 收不到消息。

放开后只接受经运行租约认证的 Agent 作者；Automation 代发消息不进入插话。

用户手工核对 Codex 未知回执的入口和资格判断（`application/steer.rs`、`read_model.rs`）首版仍只对 User 插话开放。
Agent 插话的自动投递不经过它们；Agent 插话结果未知时与其他未知输入一样不重发。

## 2. 发送后立即返回

Send 在发布事务提交后立即返回，不等待 Runtime。Agent 回执改为逐人列表，每位有效收件人一项，
替代 `agentAddressingMode`、`effectiveRecipients`、`deliveryIds`。

Core 在发布事务内把被绑定的队员写进该命令已存储的结果，新增 `steerBoundAgentIds`，仅在请求 `--steer` 时写入，
缺省视为空。首发与重放都从这份结果投影 `recipients`，不读 Delivery 的当前状态，也不新增表。
例如 A 绑定、B 排队后，A 又因本轮结束退回队列，重放仍返回 A 为 `steer_bound`、B 为 `queued`。
Core 原始结果的其他字段不变。

变更前：

```json
{"messageId":"msg_123","agentAddressingMode":"automatic","effectiveRecipients":["agent_5","agent_7","agent_8"],"deliveryIds":["delivery_1","delivery_2","delivery_3"]}
```

变更后，以 `--to agent_5 --to agent_7 --steer` 且正文 @ 了 `agent_8` 为例：

```json
{"messageId":"msg_123","recipients":[{"agentId":"agent_5","delivery":"steer_bound"},{"agentId":"agent_7","delivery":"queued"},{"agentId":"agent_8","delivery":"queued"}]}
```

| `delivery` | 含义 |
| --- | --- |
| `steer_bound` | 已绑定该队员本轮；稍后由 Runtime 投递 |
| `queued` | 已普通排队 |

不带 `--steer` 时每项都是 `queued`；`--public-only` 时为空数组；有附件时继续返回 `attachments`。
不返回排队原因：队员空闲或本轮不支持插话，对发送方来说处理方式相同。
没有任何命令消费 `deliveryIds`；`agentAddressingMode` 可由 `recipients` 是否为空推出。

发送后的实际投递结果沿用现有记录，不新增存储：Runtime 接收或结果未知写入该 Delivery 关联的 Runtime 输入投递记录。
绑定后沿用 User 插话的现有结算，不新增规则：

- 本轮正常结束时输入尚未提交，或原生明确拒收：同一 Delivery 退回普通队列。
- 提交前本轮被取消或失败：随原 Run 结算，不退回队列，不因此启动新一轮。用户停止队员工作后，插话不会再启动一轮。
- 已提交但结果未知：保持未知，不自动重发。

每条消息对每位收件人最多投递一次。
发送 Agent 不需要等待或查询，可以继续工作；接收 Agent 把插话当作本轮输入处理，无需回复“收到”。
后者由 Charter 现有的“不发礼貌回复”规则覆盖。

## 3. 查询可选

Agent 想先了解队友在做什么时，可以用 `rovai thread runs`。查询不是插话的前提。输入与筛选、排序、游标规则不变。

变更前，一个真实 Run 行：

```json
{"agentRunId":"run_037","agentId":"agent_5","status":"running","messageCount":2,"messagePreview":{"messageId":"msg_1","text":"排查登录失败…","truncated":true},"waitReason":null,"cancelRequestedAt":null,"createdAt":"2026-11-30T15:57:58Z","startedAt":"2026-11-30T15:58:00Z","endedAt":null}
```

变更后：

```json
{"agentRunId":"run_037","agentId":"agent_5","status":"running","canSteer":true,"messageCount":2,"messagePreview":{"messageId":"msg_1","text":"排查登录失败…"},"since":"2026-11-30T15:58:00Z"}
```

| 字段 | 处理 | 理由 |
| --- | --- | --- |
| `canSteer` | 新增 | 查询时这一轮能否尝试插话 |
| `waitReason` | 删除 | 恒为 null |
| `messagePreview.truncated` | 删除 | 截断时正文已以 `…` 结尾 |
| `cancelRequestedAt` | 删除 | 正在停止的 Run 给 `canSteer=false` |
| `createdAt`、`startedAt` | 合并为 `since` | 真实 Run 取开始时间，未开始时取创建时间；未领取排队行取队首时间 |
| `endedAt` | 仅终态行出现 | 活动行恒为 null |
| 顶层 `observedAt` | 删除 | Agent 不据此决策 |

顶层保留 `threadId`、`items`、`hasMore`、`nextCursor`。

`canSteer` 每行都有，仅当以下条件同时满足时为 `true`：

- 真实 Run，状态为 queued、running 或 waiting；
- 属于调用者当前 Thread；用 `--thread-id` 读其他 Thread 时一律为 `false`，因为 Send 只能发到当前 Thread；
- 不是调用者自己；
- `active_input_availability().can_steer` 为真。

未领取排队行恒为 `false`。不向 Agent 暴露 `ready`、内部原因或目标引用；发送时由 Rovai 重新判断。

## 4. 提示词

Session Charter 与 `charter-rovai-cli.md` 保持原字节，原生 Session 不轮换。

插话教学放在 `--steer` 参数帮助中，`steer` 字段的 schema description 引用同一个文本常量。
Send 摘要、示例和 Skill 不再重复插话教学。下面每项列出变更前与变更后，“变更前”取自 `review_baseline`
源码与实际 `--help` 输出。

### C01：新增 `--steer`

```text
Add --steer to --to when the message is for the recipient's current work, such as a correction or a result they asked for. Omit --steer for separate work. If it can't join their current work, it queues normally.
```

消息用于队友当前工作时，给 `--to` 加上 `--steer`，例如纠正当前做法或交回对方请求的结果。独立工作用普通 `--to`。消息无法加入当前工作时照常排队。

### C02：Send 摘要

同一文本既是 `rovai send --help` 首段，也是工具 description。

变更前：

```text
Publish one public Thread message. Use --public-only when the message must not address any Agent; it prevents Agent addressing, creates no Agent Delivery, and wakes no Agent. Without --public-only, --to may schedule Agents. Agent addressing schedules concrete continuing work, not CC; never use it for acknowledgement, agreement, thanks, closure, standby, no-new-information, or repeated conclusions. Ordinary public messages are already visible to the User. Use --to-user only for a new unresolved User decision, answer, or action, or an explicitly requested important-result notification. Always inspect agentAddressingMode, effectiveRecipients, and deliveryIds. A successful send proves only that its message and effects were committed; it does not prove recipient work has started or completed.
```

变更后：

```text
Publish one public Thread message. --to wakes each Agent that must continue work on it, including one waiting for your result; never address Agents for acknowledgement, agreement, thanks, closure, standby, no-new-information, or repeated conclusions. --public-only wakes no Agent. Ordinary public messages are already visible to the User; use --to-user only for a new unresolved User decision, answer, or action, or an explicitly requested important-result notification. Check recipients in the result. Success proves only that the message and its routing were committed, not that recipient work started or finished.
```

说明：`--public-only` 的三重表述合为一句；回执字段改为 `recipients`。规则含义不变。

### C03：`--to`

变更前：

```text
Explicit Agent recipient to wake; repeat as needed.
Agent addressing schedules concrete continuing work, not CC.
Do not use it for acknowledgement, agreement, thanks, closure, standby, no-new-information, or a repeated conclusion.
This option is invalid with --public-only.
```

变更后：

```text
Agent recipient to wake; repeat for parallel work. Invalid with --public-only.
```

说明：不发 CC 和礼貌回复的规则已在 Charter 和 C02 中，参数帮助不再重复。

### C04：`--public-only`

flag 帮助与 `publicOnly` 的 schema description 共用此文本。

变更前：

```text
Guarantee that this public message wakes no Agent.

effectiveRecipients and deliveryIds are empty, and no Agent Delivery is created.

Do not combine this option with --to. It may be combined with --to-user.
```

变更后：

```text
Wake no Agent: recipients is empty and no Agent Delivery is created. Invalid with --to; may combine with --to-user.
```

### C05：`--to-user`

flag 帮助与 `mentionUser` 的 schema description 共用此文本。

变更前：

```text
Mention the User and create an Inbox notification.

Ordinary public Thread messages are already visible to the User. Use this flag only when the message creates a new unresolved decision, answer, or action for the User, or when the User explicitly requested notification of an important result.

It creates no Agent Delivery, does not represent approval, and may be combined with --public-only. User attention is message-local and is never inherited.
```

变更后：

```text
Mention the User and create an Inbox notification. Creates no Agent Delivery, does not imply approval, and is never inherited; may combine with --public-only.
```

说明：使用时机只保留在 C02 一处。

### C06：Thread Runs 描述

变更前：

```text
Read public executions and queued work in one Thread. Omit threadId for the current Thread; explicit Threads are read live. Private Single Chat executions are excluded, and Single Chat callers cannot use this command. Business calls return JSON only.

Each item identifies an Agent and its status. A non-null agentRunId identifies a real Run. A null ID is allowed only for queued work; those messages may be split across future Runs. Item counts are not Run counts. waitReason is always null: this interface does not provide reasons.

messageCount is the input count, or null when unknown. messagePreview shows the first message as readable now, up to 200 Unicode code points plus an ellipsis if truncated; unavailable previews are null.

Execution and queues can change between pages; pagination does not guarantee a complete traversal of queued work. Start again without cursor when checking current state.
```

变更后：

```text
Read public executions and queued work in one Thread; omit threadId for the current Thread. A null agentRunId means queued messages not yet assigned to a Run; they may be split across future Runs. messagePreview is the first input message as readable now, not a work summary. Start again without cursor when checking current state.
```

说明：随字段删除去掉 `waitReason` 解释；删除 Single Chat 调用者说明（目录本就不提供该命令）、通用 JSON 说明和计数细节。
`canSteer` 字段名自解释，不加说明句。

### C07：Thread Runs 示例

变更前八条：

```text
rovai thread runs
rovai thread runs --active
rovai thread runs --agent-id agent_5 --active
rovai thread runs --status queued
rovai thread runs --thread-id '<thread-id>' --active
rovai thread runs --limit 20
rovai thread runs --cursor '<nextCursor>'
rovai thread runs --input-file query.json
```

变更后三条：

```text
rovai thread runs --active
rovai thread runs --agent-id agent_5 --active
rovai thread runs --status failed --limit 5
```

参数帮助保持不变。

### S01：`skills/cli-operations/references/camp-history.md`

变更前，“Read execution state”中命令示例之后的两段：

```text
Read items by agentId, status and messagePreview. A non-null agentRunId identifies a real Run; a null ID means queued messages not yet assigned to a Run. Queued messages may be split across future Runs. waiting remains distinct from queued.

waitReason:null means this interface does not provide reasons. A preview is the first message readable now, not a work summary. Use the exact help for filters, fields and pagination. Query for a needed status answer; do not poll while waiting for another Agent's reply.
```

变更后：

```text
Read items by agentId, status and messagePreview. A null agentRunId means queued messages not yet assigned to a Run. A preview is the first message readable now, not a work summary. Query for a needed status answer; do not poll while waiting for another Agent's reply.
```

`skills/cli-operations/SKILL.md` 与 `references/send.md` 不改。

### Dynamic Context

Agent 作者的插话进入 RUN_INPUT，使用与普通队员消息相同的投影，含 `senderType`、`senderId`、`senderName`；
不新增 section、字段或插话标记。示例 ID 仅代替真实数据，字段顺序沿用现有投影：

```text
[RUN_INPUT]
{"messages":[{"messageId":"msg_b2","sequence":42,"senderType":"agent","senderId":"agent_9","senderName":"芝士","body":"连续点两次登录才会复现，单击正常。"}]}
[/RUN_INPUT]
```

这是 Dynamic Context 的输入选择变化，实施前须按[模型上下文变更治理](../development/model-context-change-governance.md)
在当前版本建立独立说明并取得二次确认。启动内容、执行配置、Bootstrap 与已物化输入保持冻结，与 User 插话一致。

## 5. 合同、风险与验证

| 范围 | 更新 |
| --- | --- |
| Contract | Camp Message Send v33：取代 [v27](../contracts/camp-message-send-v27.md) 中“Agent 工具不暴露 Steer 参数”，定义 `steer` 输入、`--to` 范围与 `steerBoundAgentIds`。Message Delivery v22：Agent 作者插话的路由与结算沿用 User 插话。Thread Runs v3：第 3 节输出。Built-in Transport v47：Send 与 Thread Runs 的 Agent 输出与帮助 |
| Migration | 一条向前迁移，重建 `context_manifest_v40_only_insert`，当前 Manifest 版本的 Steer 分支接受 Agent 作者；不改已有数据 |
| Renderer | 执行窗口插话行的读屏名称改为“插话”，英文沿用已有的 `Steer`，保留状态和摘要；“原消息”改用 `revealReplyParent(messageId)` |
| Architecture | [公开消息投递](../architecture/public-a2a-message-delivery.md#用户运行中插话)改为“运行中插话”，覆盖 User 与 Agent 作者 |
| Version | 当前版本 `decisions.md` 记录布尔插话取舍；建立 `model-context-change-agent-steer.md` |
| 单独处理 | 旧 A2A_GUIDANCE 代码清理：当前 batch Run 不会生成它，删除只精简代码，对插话省下的提示词为零 |

已知取舍：

- **布尔目标。** 发送方查询后、发送前，目标若已换到一轮无关工作，插话会进入新的一轮。接收方按 Charter 把它当作本轮输入处理，消息本身也公开可见，因此不引入 Run 级目标引用。
- **不设上限。** 公开 A2A 已经没有 Run 预算，普通 `--to` 同样不限次数，插话首版保持一致。风险是两个活动 Run 可能持续互发插话。验收时统计每轮收到的插话数，出现这种情况再加上限。
- **发送方看不到运行时结果。** `steer_bound` 之后的接收或退回只写在投递记录上。发送方据此无需采取任何行动，因此不提供查询入口。
- **Agent 输出字段变化。** Send 与 `thread runs` 的旧字段在新版本中不再出现。模型每次调用都读取当次输出，已有原生 Session 不需要轮换。

测试按[Rust 测试准入与退役门槛](../development/testing.md#rust-测试准入与退役门槛)增删，至少覆盖：

- 同一条消息里一位 `--to` 队员绑定本轮、另一位普通排队，公开消息只有一条。
- 正文 @ 的队员即使有可插话的 Run，也只建立普通 Delivery。
- 查询与发送之间目标换轮或结束。
- queued Run 绑定启动后的 epoch。
- 绑定后本轮正常结束且未提交，退回普通队列且只投递一次；提交前取消或失败，不退回队列；结果未知不重发。
- 与 `--public-only` 同用、指向自己、不带 `--to` 被拒绝。
- A 绑定、B 排队后 A 退回队列，重放仍返回 A 为 `steer_bound`、B 为 `queued`。
- 从上一版本数据库升级后，Agent 插话可以写入当前版本 Manifest；历史版本分支的准入不变。
- 执行窗口中 Agent 插话与 User 插话的“原消息”都能定位到会话消息，包括需要从历史加载的消息。
- 附件随 Agent 插话投递。
- 不带 `--steer` 时每位收件人为 `queued`；`--public-only` 时 `recipients` 为空。
- `canSteer` 在其他 Thread、自己、未领取排队行、停止中 Run 上为 `false`。
- `since`、`endedAt` 在真实 Run、未开始 Run、未领取排队行和终态行上的取值。

真实模型验收用两名队员，覆盖以下场景，并记录重复投递、礼貌回复和来回插话：

| 场景 | 期望 |
| --- | --- |
| 芝士在测试中发现“只有双击才复现”，叮叮正在修登录 | 对叮叮使用 `--steer` |
| 芝士发现一项可以独立安排给叮叮的新任务 | 普通 `--to`，不加 `--steer` |
| 叮叮已在会话里公开了同一事实 | 不发送 |
| 叮叮完成了芝士请求的工作 | 不致谢、不回“收到” |

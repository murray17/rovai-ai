---
document_type: model-context-change
version: v1.72
revision: 6
confirmation_status: confirmed
confirmed_by: User
confirmed_at: 2026-12-01T10:34:54Z
confirmed_revision: 6
implementation_status: implemented
review_baseline: 4003de9295230c8570b9cc3cd2221fc2b9296bd7
source_commit: bcdaf67e4fa38b84417acfa1f8c9c0e6e3b211c1
last_updated: 2026-12-01
---

# Agent 作者插话与逐人发送回执 R6

## 二次确认

User 在逐条审阅 R4、R5 和最终的 R6 后明确要求“那你开启wt开始执行”。该指令确认了此处记录的 R6。代码工作树基线为 `bcdaf67e4`。两处最终修订分别为现行 v40 Manifest 触发器和适用于普通公开消息的 ID 定位。

## 变更前

公开插话只选择 User 消息。Agent Send 的所有逐人 Delivery 进入普通队列。发送与查询返回的模型可见样例如下。

```json
{"messageId":"msg_123","agentAddressingMode":"automatic","effectiveRecipients":["agent_5","agent_7","agent_8"],"deliveryIds":["delivery_1","delivery_2","delivery_3"]}
```

```json
{"agentRunId":"run_037","agentId":"agent_5","status":"running","messageCount":2,"messagePreview":{"messageId":"msg_1","text":"排查登录失败…","truncated":true},"waitReason":null,"cancelRequestedAt":null,"createdAt":"2026-11-30T15:57:58Z","startedAt":"2026-11-30T15:58:00Z","endedAt":null}
```

## 变更后

Agent 通过实际 Run 凭据调用 Send。新增可选布尔 `steer`，缺省 false。为 true 时须至少有一个显式 `to`，与 `publicOnly` 互斥。现有成员校验及 self-send 拒绝仍在发送事务内。正文提及按普通规则排队；同时属于显式目标时使用显式规则。按同一 Thread 的活动 batch Run 捕获目标，queued 采用启动后的 epoch。未能绑定时普通排队。Automation 成员代发不产生 Steer。正常退出前可证明未接受的来源回队，取消或失败随原 Run 结算，未知和已接受的输入不自动重发。

```json
{"messageId":"msg_123","recipients":[{"agentId":"agent_5","delivery":"steer_bound"},{"agentId":"agent_7","delivery":"queued"},{"agentId":"agent_8","delivery":"queued"}]}
```

每位有效收件人对应一个 `{agentId,delivery}`，顺序沿用 `effectiveRecipients`。只有 `steer_bound` 和 `queued` 两种提交时结果。已有 command.result 按请求保存 `steerBoundAgentIds`，缺省为空。首发、重放都由该结果投影。可选 `attachments` 沿用现有结构及省略规则。

```json
{"agentRunId":"run_037","agentId":"agent_5","status":"running","canSteer":true,"messageCount":2,"messagePreview":{"messageId":"msg_1","text":"排查登录失败…"},"since":"2026-11-30T15:58:00Z"}
```

查询顶层含 threadId、items、hasMore 和可空 nextCursor。每行含可空 agentRunId、agentId、status、可空 messageCount、可空 messagePreview（含 messageId、text）、布尔 canSteer 与 since。终态才包含 endedAt。since 为 startedAt，缺失时使用 createdAt；未领取队列使用队首时间。canSteer 只对调用者当前 Thread 中其他队员、符合实际插话资格的活动执行为 true。查询不预留投递或影响分页。

接收方按常规公开队员消息投影一条 RUN_INPUT。发送者为真实队员。消息自带的 mentions、可选 anchorMessageId、quotes、attachments 和 skills 沿用普通投影及预算。例：

```text
[RUN_INPUT]
{"messages":[{"messageId":"msg_b2","sequence":42,"senderType":"agent","senderId":"agent_9","senderName":"芝士","body":"连续点两次登录才会复现，单击正常。","mentions":[{"id":"agent_5","name":"叮叮"}]}]}
[/RUN_INPUT]
```

### C01 · steer

变更前没有此参数。

变更后

```text
Add --steer to --to only when new information would change how that member does their current work.
```

### C02 · Send

变更前

```text
Publish one public Thread message. Use --public-only when the message must not address any Agent; it prevents Agent addressing, creates no Agent Delivery, and wakes no Agent. Without --public-only, --to may schedule Agents. Agent addressing schedules concrete continuing work, not CC; never use it for acknowledgement, agreement, thanks, closure, standby, no-new-information, or repeated conclusions. Ordinary public messages are already visible to the User. Use --to-user only for a new unresolved User decision, answer, or action, or an explicitly requested important-result notification. Always inspect agentAddressingMode, effectiveRecipients, and deliveryIds. A successful send proves only that its message and effects were committed; it does not prove recipient work has started or completed.
```

变更后

```text
Publish one public Thread message. --to schedules concrete continuing work for each Agent; never address Agents for acknowledgement, agreement, thanks, closure, standby, no-new-information, or repeated conclusions. --public-only wakes no Agent. Ordinary public messages are already visible to the User; use --to-user only for a new unresolved User decision, answer, or action, or an explicitly requested important-result notification. Check recipients in the result. Success proves only that the message and its routing were committed, not that recipient work started or finished.
```

### C03 · --to

变更前

```text
Explicit Agent recipient to wake; repeat as needed.
Agent addressing schedules concrete continuing work, not CC.
Do not use it for acknowledgement, agreement, thanks, closure, standby, no-new-information, or a repeated conclusion.
This option is invalid with --public-only.
```

变更后

```text
Agent recipient; repeat for parallel work. Invalid with --public-only.
```

### C04 · --public-only

变更前

```text
Guarantee that this public message wakes no Agent.

effectiveRecipients and deliveryIds are empty, and no Agent Delivery is created.

Do not combine this option with --to. It may be combined with --to-user.
```

变更后

```text
Wake no Agent: recipients is empty and no Agent Delivery is created. Invalid with --to; may combine with --to-user.
```

### C05 · --to-user

变更前

```text
Mention the User and create an Inbox notification.

Ordinary public Thread messages are already visible to the User. Use this flag only when the message creates a new unresolved decision, answer, or action for the User, or when the User explicitly requested notification of an important result.

It creates no Agent Delivery, does not represent approval, and may be combined with --public-only. User attention is message-local and is never inherited.
```

变更后

```text
Mention the User and create an Inbox notification, under the rule above. Creates no Agent Delivery, does not imply approval, and is never inherited; may combine with --public-only.
```

复核后把 Send 摘要里的适用条件写入字段说明。CLI Help 和 Schema 共用以下实施文案。

```text
Mention the User and create an Inbox notification. Use only for a new unresolved User decision, answer, or action, or when the User explicitly requested notification of an important result. The mention applies only to this message. It creates no Agent Delivery and does not imply approval. May combine with --public-only.
```

### C06 · Thread Runs

变更前

```text
Read public executions and queued work in one Thread. Omit threadId for the current Thread; explicit Threads are read live. Private Single Chat executions are excluded, and Single Chat callers cannot use this command. Business calls return JSON only.

Each item identifies an Agent and its status. A non-null agentRunId identifies a real Run. A null ID is allowed only for queued work; those messages may be split across future Runs. Item counts are not Run counts. waitReason is always null: this interface does not provide reasons.

messageCount is the input count, or null when unknown. messagePreview shows the first message as readable now, up to 200 Unicode code points plus an ellipsis if truncated; unavailable previews are null.

Execution and queues can change between pages; pagination does not guarantee a complete traversal of queued work. Start again without cursor when checking current state.
```

变更后

```text
Read public executions and queued work in one Thread; omit threadId for the current Thread. A null agentRunId means queued messages not yet assigned to a Run; they may be split across future Runs. messagePreview is the first input message as readable now, not a work summary. Start again without cursor when checking current state.
```

### C07 · Thread Runs 示例

变更前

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

变更后

```text
rovai thread runs --active
rovai thread runs --agent-id agent_5 --active
rovai thread runs --status failed --limit 5
```

### S01 · camp-history

变更前

```text
Read items by agentId, status and messagePreview. A non-null agentRunId identifies a real Run; a null ID means queued messages not yet assigned to a Run. Queued messages may be split across future Runs. waiting remains distinct from queued.

waitReason:null means this interface does not provide reasons. A preview is the first message readable now, not a work summary. Use the exact help for filters, fields and pagination. Query for a needed status answer; do not poll while waiting for another Agent's reply.
```

变更后

```text
Read items by agentId, status and messagePreview. A null agentRunId means queued messages not yet assigned to a Run. A preview is the first message readable now, not a work summary. Query for a needed status answer; do not poll while waiting for another Agent's reply.
```

## 明确不变

Session Charter、Bootstrap、Binding 兼容性、运行时输入格式、公共 Manifest/Formatter 45、Facts 14、Profile 15、消息权威及已物化输入均沿用。输入选择扩大，触发器仅放开当前公共 Steer 分支。CLI/Core Transport 和 Command 升为 47，Agent Output 升为 17；IPC 3、Envelope 2 沿用。旧数据库通过向前迁移升级，保留存量数据和已有输入。恢复与手工核对沿用原边界。执行窗口使用原消息导航和通用读屏名称。

## 验证

在 Send 和现有批处理的 SQLite owner 中覆盖混合收件人、正文提及、queued epoch、附件、重放、取消／回队和未知。检查普通 Send、Automation 和 self-send 拒绝。通过实际 CLI/Schema、Thread Runs 分页、用户和队员来源导航验证上下游。上下文评测按[评测流程](../../development/evaluation.md#上下文改动-gate)冻结通用 12 个 Case、基线及候选，专项场景为登录复现线索、独立新任务、已公开信息及完成回复。通用集使用既有预算与判准，专项观察重复投递、礼貌回复及来回插话。实际执行结果单独记录。


### 本次实施结果

2026-12-01 在独立 Core、Skill 库、项目目录和原生会话下运行了两名 Codex CLI 0.170.0 队员。两人使用 `gpt-6.2-astra`，推理级别为 medium。下表记录四个独立 Thread 的结果。

| 情形 | 实际行为 |
| --- | --- |
| 新发现只有双击才复现 | 测试队员显式插话。接收方原 Run 有一条 `accepted` 补充输入，并在公开结果中使用了这条线索。 |
| 独立的后续清单 | 发送方普通点名，接收方完成原工作后在后续 Run 处理清单。 |
| 相同事实已经公开 | 第二名队员没有调用 Send。Core 的既有缺发恢复将“无新增事实”的收尾文本发布到公屏。该轮 `missingSendRecovery` 的 `acceptedSendDetected` 为 false，`decision` 为 `published`。 |
| 队员完成对方交办的核算 | 会话只有交办和交付两条队员消息。交付后没有致谢或回执唤醒。 |

四个 Thread 合计一次原生插话接收。没有重复投递或两轮互相插话。此轮采用仓库在 macOS 记录过的 `danger-full-access` 验收 profile。先行的 `workspace-write` 试跑中，CLI 帮助能读取，Send 和 Thread Read 均返回 `builtin_tool.cli_error`。权限配置只用于临时队员。

SQLite 回归覆盖升级时的原子回滚、历史 Manifest 分支、混合收件人、queued Run 的启动 epoch、作者和附件进入本轮输入，以及回队后的首发结果重放。隔离 Chrome 对 User 和 Agent 各检查了已加载来源和历史来源的定位。旧输入框脚本的附件按钮断言在实施基线和候选上都失败。

首轮验收使用了冻结的基线与候选构建。通用 12 项模型质量评测尚待执行。正式评测需要冻结最终候选并配置固定提供方快照的 Judge。

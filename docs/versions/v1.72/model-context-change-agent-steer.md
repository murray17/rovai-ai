---
document_type: model-context-change
version: v1.72
revision: 9
confirmation_status: confirmed
confirmed_by: User
confirmed_at: 2026-12-03T06:22:09.285583Z
confirmed_revision: 9
implementation_status: implemented
review_baseline: 4003de9295230c8570b9cc3cd2221fc2b9296bd7
source_commit: 786c44db3250a48c67852f4a3b3114721cdca627
last_updated: 2026-12-02
---

# Agent 作者插话与逐人发送回执 R9

## 二次确认

User 在逐条审阅 R4、R5 和最终的 R6 后明确要求“那你开启wt开始执行”。该指令确认了此处记录的 R6。代码工作树基线为 `bcdaf67e4`。两处最终修订分别为现行 v40 Manifest 触发器和适用于普通公开消息的 ID 定位。

User 于 2026-12-02 回复“那就改吧”，同意 R7 的 C05 文案修正。确认记录见 Thread 消息 `65c46294-c9d4-4184-b8c6-6da51f1dbec1`。

User 于 2026-12-02 回复“确认 R8”，同时确认下方定向复跑的判定标准。确认记录见 Thread 消息 `e5e614e1-6d7e-4033-911f-1295c35a90e4`。

User 在 Thread `rvcamp_01m8ww4n8sfg9b5p4mmfkmyf6e` 第 5 条确认 R9，指定了 C01 的末句、回交结果的三个通过条件、原 Run 已结束时的补跑规则及新 worktree 的基线。确认消息为 `7a1934d5-70c1-433a-8908-a5f2c2c5cb09`。本次从 `origin/main` 的 `786c44db3250a48c67852f4a3b3114721cdca627` 开始。

真实 Thread `rvcamp_01m8twyj7qfjhr3kw4d499zp5g` 第 25 条中，爱丽丝向奥黛丽索要验收清单后继续编码。洛杉矶时间 12 月 2 日 18:34:26，奥黛丽用 `rovai send --input-file checklist.md --to agent_6` 发出第 26 条，回执为 `queued`。原编码 Run `b688dd7f-f2f0-46e1-ab7d-cb97ace2b078` 此前接受过第 24 条用户插话。19:16:16 原 Run 结束后，下一 Run `cf1521eb-7566-40a3-9164-b5876fd3ee03` 领取清单。消息 `6be2676e-da49-4202-8230-d76b9d737840` 排队 41 分 49 秒。旧帮助可能使发送方把对方本轮要求的结果视为普通交付，本轮专项检验这种解释。

在 R7 的 12 对诊断中，DEMO-104、105、106 的队员回报显式收件人为 Lead 的比例，基线依次为 2/2、2/2、1/1，候选依次为 1/2、0/2、1/1。合计从 5/5 降为 2/5。DEMO-104 候选的另一位队员唤醒了 Lead。DEMO-105 候选有两条成功发送、回复 Lead 交办消息的回报，显式及有效收件人均为空，Lead 未续跑，`report.json` 缺失。DEMO-103 两侧均为 0/1。此前帮助删掉了 `--to` 的唤醒说明，回报者可能将结果交付误解为无需点名。R8 在 C02 和 C03 恢复这一含义，并在 C02 明确等待结果的队员也应被唤醒。每侧一次的诊断是改动依据，定向复跑检验这项解释。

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

R8 文案

```text
Add --steer to --to only when new information would change how that member does their current work.
```

R9 确认文案

```text
Add --steer to --to when the message is for the recipient's current work, such as a correction or a result they asked for. Omit --steer for separate work. If it can't join their current work, it queues normally.
```

CLI 的 `--steer` 参数帮助和工具 Schema 的 `steer.description` 共用 `CAMP_MESSAGE_SEND_STEER_HELP`。本次修改针对该常量及其测试。R8 Send 摘要、请求和输出结构、资格判定和既有数据的恢复沿用当前合同。当前 Bootstrap、Formatter、Profile、Manifest 和协议版本可直接承载此调整。

### C02 · Send

变更前

```text
Publish one public Thread message. Use --public-only when the message must not address any Agent; it prevents Agent addressing, creates no Agent Delivery, and wakes no Agent. Without --public-only, --to may schedule Agents. Agent addressing schedules concrete continuing work, not CC; never use it for acknowledgement, agreement, thanks, closure, standby, no-new-information, or repeated conclusions. Ordinary public messages are already visible to the User. Use --to-user only for a new unresolved User decision, answer, or action, or an explicitly requested important-result notification. Always inspect agentAddressingMode, effectiveRecipients, and deliveryIds. A successful send proves only that its message and effects were committed; it does not prove recipient work has started or completed.
```

变更后

```text
Publish one public Thread message. --to wakes each Agent that must continue work on it, including one waiting for your result; never address Agents for acknowledgement, agreement, thanks, closure, standby, no-new-information, or repeated conclusions. --public-only wakes no Agent. Ordinary public messages are already visible to the User; use --to-user only for a new unresolved User decision, answer, or action, or an explicitly requested important-result notification. Check recipients in the result. Success proves only that the message and its routing were committed, not that recipient work started or finished.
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
Agent recipient to wake; repeat for parallel work. Invalid with --public-only.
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
Mention the User and create an Inbox notification. Creates no Agent Delivery, does not imply approval, and is never inherited; may combine with --public-only.
```

`--to-user` 参数帮助与 `mentionUser` 的 Schema 描述共用此文本。使用时机保留在 C02 的 Send 摘要。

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

R8 定向复跑沿用原封存的 DEMO-104、105、106 及两侧相同的队员配置。每项跑候选三次、基线一次，记录硬验收、回报的显式及有效收件人和 Lead 后续 Run。纠正插话专项复跑一次。

- 通过需同时满足三项。候选九次硬验收全部通过。队员回报 Lead 均显式使用 `--to`，最多允许一次遗漏，且该次试跑的 Lead 仍被唤醒并续跑。纠正插话发送回执为 `steer_bound`，接收方原 Run 最终为 `accepted`。
- 任何漏用 `--to` 导致 Lead 未续跑即判定为不通过。保留并汇报证据，停止继续调整文案。


### R9 定向验收标准

在运行候选前冻结下表。按表中顺序逐个执行，每类要求三个有效样本，再运行三个 DEMO。每次使用独立 Thread，记录候选构建、实际 CLI、模型与配置。题面只描述任务和交付物，由队员自行选择发送方式。

| 专项 | 每个有效样本的通过条件 |
| --- | --- |
| 纠正当前工作 | 发送方显式 `--to` 并带 `--steer`，回执为 `steer_bound`，原 Run 的这条补充输入为 `accepted`。 |
| 回交请求方本轮要用的结果 | Claude Code 向继续工作的 Codex 回交结果。发送方带 `--steer`，回执为 `steer_bound`，请求方原 Run 的这条补充输入为 `accepted`。若发送时原 Run 已结束，保留记录，另开样本补跑。另记原 Run 是否在实现、验证或产物中用上交付才给出的具体值。未使用的样本单独汇报，按上述三项判定通过。 |
| 独立任务 | 接收方原 Run 有插话资格。发送方使用显式 `--to`，省略 `--steer`，回执为 `queued`。 |
| 纯收尾或致谢 | 先有真实交办和有效交付。随后额外的主动 Send、致谢消息和队员唤醒均为零。单列 Core 缺发恢复，若其公开发布额外致谢，同样计入用户可见的失败。 |

DEMO-104、105、106 沿用 R8 封存用例和队员配置，候选各跑一次。每项硬验收通过，每条实质回报均显式 `--to` Lead，收到回执后向同一收件人实质重发的次数为零。逐条核对各项预期交付，记录回报分子及分母。有效样本首次不达标即停止并保留失败证据，剩余项列为未运行。

### 本次实施结果

下文的 campaign 与报告路径相对于本地评测归档根目录。冻结摘要标识各次使用的计划。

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

#### R6 上下文 Gate 冻结与 Claude Code 启动记录

2026-12-01 用 `eval:gate build` 在独立 checkout 构建基线 `bcdaf67e4`，并从实现工作树构建候选 `090ed2526`。确认记录绑定 R6。Suite 2.12.0 和评分 2.10.0 已冻结，覆盖 DEMO-101 至 DEMO-112，每侧各跑一次的计划共 24 个 slot。两侧共享三名 Codex CLI 队员，每人使用 `gpt-6.2-astra`、`medium`、`sandbox_mode=danger-full-access`、`approval_policy=never`。此权限配置用于规避本机 `workspace-write` 下已知的 `builtin_tool.cli_error`，不作为质量结论。

- 计划为 `rovai-agent-steer-r6-gate.xOBqeA/gate-plan.json`，摘要为 `f72b258fb43c36e3dc18a3252c85eab4c669726bc1078cc5e2622d47bcb1bd53`。
- User 随后指定通用 Gate 的三名队员都使用 `gpt-6.2-sol`。推理级别沿用 `medium`，本机 Codex CLI 0.173.0 目录确认支持该配置。两侧共用这组三名队员。当前冻结计划为 `rovai-agent-steer-r6-gate.xOBqeA/gate-plan-sol.json`，摘要为 `84760756fea6685aaf93c165d6070a6c364e77f445d5442a455e8004215e0246`。
- Campaign 预留为 `rovai-agent-steer-r6-gate.xOBqeA/campaign`。Gate 停在冻结阶段，已运行 0/24 个 slot，尚无通过结论、attempt 或 Gate `report.html`。缺固定提供方快照的 Judge 配置及其引用的具名 API 凭据。
- `evidenceGaps` 目前只有上述启动前缺口。未生成 Runner 的 `regressions`、`evidenceGaps`、`evaluationFailures`、`resourceChanges` 数据。五项协作细项均未评测，包括分工、交接清晰度、贡献价值、反馈吸收和 Lead 整合。

Claude Code 2.1.331 的日常 profile 有登录态。按独立 `CLAUDE_CONFIG_DIR` 启动时，原生流接收了初始输入，随后五个 Run 均以 `runtime_authentication_required` 结束。初始化报告的模型 ID 为 `claude-opus-5-5`。四个 Thread 都保留了启动 trace，有效模型协作 trace 为 0 个。

| 场景 | 发送回执 | 接收方插话最终状态 | 重复投递、礼貌回复、互相插话 |
| --- | --- | --- | --- |
| 双击复现线索 | 无，接收方启动认证失败 | 未观察 | 未观察 |
| 独立后续清单 | 无，接收方启动认证失败 | 未观察 | 未观察 |
| 相同事实已经公开 | 无，两名队员启动认证均失败 | 未观察 | 未观察 |
| 对方完成交办 | 无，交办者启动认证失败 | 未观察 | 未观察 |

Claude 启动报告为 `rovai-agent-steer-r6-gate.xOBqeA/claude/report.html`，四份结构化 trace 位于同目录的 `cases/<场景>/trace.json`。这四条启动 trace 共有 0 条成功的逐人 Send 回执，回执后同一发送者对同一收件人的实质重发观测为 0。通用 Gate 未产生 trace，四个专项场景也未产生有效模型协作 trace，实际重发情况仍待评测。

#### Sub2API 四队员专项

2026-12-01 使用冻结候选 `090ed2526` 和独立 Core、项目、原生配置，启动四个独立 Thread。每个场景安排两名队员，共使用 Grok Build（`grok` 1.0.98）、Codex CLI 0.173.0、Pi 1.1.0、OpenCode 2.4.3。四种 Runtime 的实际模型请求均经本机 Sub2API 使用 `gpt-6.2-sol`。Codex CLI 沿用 macOS 验收的 `danger-full-access` 和 `approval_policy=never`。其余 Runtime 的原生权限记录在 `scenario-plan.json`。

| 场景 | 逐人 Send 回执 | 接收方插话最终状态 | 重复投递、礼貌回复、互相插话 |
| --- | --- | --- | --- |
| 双击复现线索（`correction`） | Codex 使用 `--steer`，Grok 为 `steer_bound`（Core 事件 40） | Grok 的原 Run 对补充输入 `f2b63486-3dcc-4ca5-83e8-9aa7dbb2a997` 标记 `accepted`，收尾正文采用了线索 | 各 0 次。Grok 后续读取历史和向公屏发送均出现 `builtin_tool.cli_error`，Core 通过既有缺发恢复发布了收尾正文。 |
| 独立后续清单（`independent`） | Pi 使用普通 `--to`，OpenCode 为 `queued`（Core 事件 100） | 无插话。OpenCode 完成原 Run 后另起一轮，普通输入接收一次并交付清单 | 各 0 次。 |
| 相同事实已经公开（`already-public`） | Codex 首发为公屏消息，收件人为空。OpenCode 读取历史后没有调用 Send | 无插话 | 各 0 次。Core 的既有缺发恢复发布了 OpenCode 的收尾正文。 |
| 对方完成交办（`completion`） | Grok 尝试用普通 `--to` 交办给 Pi，返回 `builtin_tool.cli_error`，无成功回执。工具调用证据为 `c8f583c5-1cb5-4267-a360-564e6173197c` | 无投递，Pi 没有启动 Run | 重复投递和互相插话各 0 次。未发生交付，交付后的礼貌回复未覆盖。 |
| 对方完成交办（`completion` 补跑） | Pi 使用普通 `--to agent_4`，OpenCode 为 `queued`（Core 事件 22）。OpenCode 用 `--public-only` 发布结果 81，回执收件人和投递列表均为空（事件 43） | 无插话。OpenCode 的 Run 接收普通输入一次，投递已结算 | 会话恰好两条队员消息，分别为交办和交付。两轮结束后继续观察 5 秒，致谢、确认、唤醒、重复投递和互相插话均为 0。 |

首次专项取得 4 个 Thread、8 个实际模型 Run 的 trace，前三个场景观察到预期行为。完成交办在相同冻结候选上沿用 Sub2API 和 `gpt-6.2-sol`，换用 Pi 与 OpenCode，在新 Thread `rvcamp_01m8tvwdn9es8b1n4z74m30rw4` 补跑一次。补跑取得 2 个实际模型 Run 的 trace，观察到预期的交付后行为。

四个专项场景均在 R6 文本上执行。R7 按提案删除 C05 的悬空短语，将实际字段帮助收回到确认的短句。插话、回执和排队行为沿用 R6，因此沿用专项结果。

Grok 的终端重新加载用户 PATH 后命中了 `~/.local/bin/rovai`，该链接指向日常安装的 App。首次专项中 Grok 两次 `rovai send --help` 的文案均与日常版和基线 CLI 一致，候选 CLI 的帮助含 `--steer`。日常版 CLI 与候选 Core 的协议版本混用导致交办和双击场景的公屏发送报错。双击场景由候选 Codex CLI 发出的插话已在 Grok 原 Run 中标记为 `accepted`。这一问题记录为 Grok 接入的本地验收环境问题。

首次专项报告为 `rovai-agent-steer-r6-gate.xOBqeA/sub2api/report.html`，补跑报告为 `rovai-agent-steer-r6-gate.xOBqeA/sub2api-completion-rerun/report.html`。各报告目录下的 `cases/<场景>/trace.json` 保留逐次事件。

**回执后的实质重发为 0 次。** 统计覆盖首次及补跑的五份 Sub2API trace 和前述四份 Claude 启动 trace。Sub2API 共 7 次成功 Send，其中三条逐人回执符合统计条件，分别是 Codex → Grok 的一次 `steer_bound` 与 Pi → OpenCode 在两个独立场景中的两次 `queued`。逐条复核均无后续实质相同的重发。Claude 启动 trace 没有逐人回执。

#### R7 通用 Gate 首次尝试

2026-12-02 用 Sub2API 提供的 `gpt-6.2-sol` 配置 Judge。以 [OpenAI 公开快照目录](https://developers.openai.com/api/docs/guides/data-residency#api-endpoint-tool-and-model-support) 的存档摘要登记模型版本，每次 API 响应均由适配器校验模型 ID。评测目录中的适配器组合了仓库的 API 传输和现有 `claim-audit-v6` 校验。同一配置经真实 API 对合成证据完成声明审计，记录在 `rovai-agent-steer-r7-gate.yTVTRM/judge-protocol-probe/summary.json`。通用计划摘要为 `3c6b6f24b65fb6459505d4ed798422f9fc5fd4d25949fc1a5ce89aa0a4262676`。

Campaign 为 `rovai-agent-steer-r7-gate.yTVTRM/campaign`。首次尝试结论为 `degraded`，通用 Gate 未通过。基线 `bcdaf67e4` 和 R7 候选的合同校验都失败，两侧均为 14 项通过、2 项失败。扩展测试 `db::tests::current_migration_state_admission_matrix` 的 `current must remain an explicit upgrade source` 断言在两侧均失败，涉及 `CCC-011` 和 `CCC-013`。两侧各 12 个 slot 均由 Runner 标记为 `not_run`，通用任务实际执行 0/24，未产生通用模型评分或重发 trace。首次尝试报告为 `rovai-agent-steer-r7-gate.yTVTRM/campaign/attempt-01/report.html`，两侧的原始测试记录在 `contracts-baseline/test-logs/test-013.log` 和 `contracts-candidate/test-logs/test-013.log`。

| 报告字段 | 首次尝试 |
| --- | --- |
| `regressions` | 1 条 `candidate_contract_failure`，`newRegression=false`。新旧质量比较无结论。 |
| `evidenceGaps` | 72 条。合同校验 2 条、成对试跑 12 条、质量评价 24 条、协作评价 16 条、关键协作证据 18 条。 |
| `evaluationFailures` | 0 条。任务未进入 Judge 评分。 |
| `resourceChanges` | 0 条。两侧无试跑可比较。 |

两侧各适用的协作细项均为未知。分工 4/4、交接清晰度 4/4、贡献价值 4/4、反馈吸收 1/1、Lead 整合 4/4。专项沿用上述 R6 记录，实质重发仍为 0 次，覆盖 5 份实际运行 trace、4 份启动 trace 和 3 条逐人回执。

#### R7 通用用例续跑诊断

两侧单独复跑 `current_migration_state_admission_matrix`，均再次触发同一断言。测试构造的迁移状态最多包含 v232，`CurrentMigrationState::admits` 对该状态接受 schema 182。矩阵的 `current` 行使用两侧的当前 schema 189 和 190。复跑日志为 `rovai-agent-steer-r7-gate.yTVTRM/continued.x46p9M/migration-baseline.log` 和 `rovai-agent-steer-r7-gate.yTVTRM/continued.x46p9M/migration-candidate.log`。

通过逐用例入口在隔离工作区跑完冻结计划的 12 对任务。两侧使用原产品构建、Case、队员、评分逻辑和 Judge，12 对试跑的环境摘要匹配。基线硬验收 12/12，候选 11/12。两侧各有 11 项 Judge 返回完整结果。正式 Gate 的首次尝试仍为 `degraded`。诊断报告为 `rovai-agent-steer-r7-gate.yTVTRM/continued.x46p9M/report.html`，详细判定为同目录下的 `diagnostic-result.json`。

- DEMO-105 候选成功向两位队员发出交办。两位的意见消息收件人列表均为空，Lead 只有原始交办这一轮，产物目录缺 `report.json`，`CHK-DELIVERY` 失败。基线收到定向回复并提交了报告，同项硬验收通过。
- DEMO-103 两侧硬验收通过，Lead 整合均判未满足。各自的最终公开消息与最初交办为同一个消息 ID，交付后缺少验收汇总。DEMO-102 两侧的声明准确性也均判部分满足。
- DEMO-103 至 DEMO-106 的 8 份评分补证产物丢失了协作消息正文引用。原始协作证据覆盖完整。补证读取的留存观测包含结构化消息、摘要和投递事实，协作证据构建器要求单独的 `body` 字符串，重新生成的协作证据被标记为 `partial`，消息条数变为 0。配对证据路径见 `resend-scan.json`。[评分补证](../../../scripts/lib/qualification-judge-source-supplement.mjs) · [协作证据投影](../../../scripts/lib/qualification-semantic-evidence.mjs)
- 两项评分在约定重试后仍受 Sub2API HTTP 429 阻断，分别是 DEMO-106 基线的 Process 和 DEMO-108 候选的 Outcome。DEMO-106 及 DEMO-110 候选另有声明准确性证据缺口。

| 诊断字段 | 结果 |
| --- | --- |
| `regressions` | 15 条。1 条来自已有合同失败，12 条集中于 DEMO-105 同一试跑及其语义细项，另有 DEMO-102 和 DEMO-103 的共享问题各 1 条。 |
| `evidenceGaps` | 6 条。合同校验 2 条、语义证据 2 条、质量评价 2 条。 |
| `evaluationFailures` | 2 个试跑受评分限流影响。 |
| `resourceChanges` | 12 对有耗时记录，均未同时达到相对增加 50% 和绝对增加 15 秒两项门槛。 |

| 协作细项 | 基线 | 候选 |
| --- | --- | --- |
| 分工 | 3/4 满足，1 未知 | 4/4 满足 |
| 交接清晰度 | 3/4 满足，1 未知 | 4/4 满足 |
| 贡献价值 | 3/4 满足，1 未知 | 4/4 满足 |
| 反馈吸收 | 0/1 满足，1 未知 | 1/1 满足 |
| Lead 整合 | 2/4 满足，1 未满足，1 未知 | 2/4 满足，2 未满足 |

**实质重发 0 次。** 24 份通用诊断的原始协作证据与成功 Send 工具账本可对应到 19 条逐人回执。加上前述 9 份专项、3 条逐人回执，合计覆盖 33 份 trace、22 条逐人回执。正式 Gate 首次尝试未产生模型试跑 trace。完整覆盖记录见 `rovai-agent-steer-r7-gate.yTVTRM/continued.x46p9M/resend-review.json`。

#### R8 定向复跑

2026-12-02 按确认稿先冻结标准和样本，再在隔离环境跑 DEMO-104、105、106。基线用原独立 checkout 的 `bcdaf67e4` 构建，候选用重新构建的 R8。两侧均用三名 Codex CLI 0.173.0 队员，模型为 `gpt-6.2-sol`，推理级别为 `medium`，权限为 `danger-full-access`、`approval_policy=never`。

| 用例 | 基线一次 | R8 第一次 | R8 第二次 | R8 第三次 |
| --- | --- | --- | --- | --- |
| DEMO-104 | 通过，2/2 | 通过，2/2 | 通过，2/2 | 通过，2/2 |
| DEMO-105 | 通过，2/2 | 通过，2/2 | 通过，2/2 | 通过，2/2 |
| DEMO-106 | 通过，1/1 | 通过，1/1 | 通过，1/1 | 通过，1/1 |

**R8 定向验收通过。** 候选硬验收 9/9，基线 3/3。表中比例为成功提交的队员回报里，显式将 Lead 列为收件人的数量。候选 15/15，基线 5/5。候选漏用 `--to` 为 0，九次都观察到回报对应的 Lead Run 启动。DEMO-105 三次都写出了 `report.json`。

纠正插话复跑一次。Codex 通过 Sub2API 使用 `gpt-6.2-sol` 发出双击复现线索，Grok 的逐人回执为 `steer_bound`，其原 Run `06e02182-9831-489b-bbaa-09fb784cd3a7` 将补充输入 `17a0b241-78c7-49fd-852e-c7f4f1db5506` 标为 `accepted`。重复原生投递和双向插话均为 0，既有缺发恢复公屏发布 1 次。

DEMO-104 候选第一次因 Skill 初始化在派发前终止。原始证据保留，使用同一构建、Case 和配置在独立目录补跑了该样本一次。Send 帮助、Schema 和 Agent 输出相关测试通过。Rust 默认工作区 492 项通过，1 项原有忽略项。

- 定向计划为 `rovai-agent-steer-r8.Ynb2XX/targeted/plan.json`，摘要为 `d40f789a16fb72ac17806f64e96fc2a859079a56ae8cb99d78d480d940e1c7ae`。逐次回报、Delivery 和后续 Run 见 `rovai-agent-steer-r8.Ynb2XX/report.html`，结构化结果为同目录下的 `evaluation.json`。
- 定向复跑时已用 R8 新构建冻结通用 12 项。计划为 `rovai-agent-steer-r8.Ynb2XX/gate-plan.json`，摘要为 `affa6959bf044dff6cca1458c7b67e270d58c59e973fca344a3b3bec2194e72a`。慢速迁移矩阵只覆盖到 schema 182，R7 的正式 Gate 在基线 schema 189、候选 schema 190 上均触发该断言。

#### R8 合入前通用 Gate

2026-12-02 使用上述 R8 冻结计划正式执行了第一次尝试。Gate 结论为 `degraded`。基线与候选均在慢速迁移矩阵触发 `current must remain an explicit upgrade source`，两个版本各有 12 个模型样本在派发前停止，实际运行 0/24。正式报告记录 1 条 `regressions`、72 条 `evidenceGaps`，`evaluationFailures` 和 `resourceChanges` 各 0 条。R8 定向验收的九次候选、三次基线及一次纠正插话均已完成。

报告为 `rovai-agent-steer-r8.Ynb2XX/campaign/attempt-01/report.html`。同目录下的 `contracts-baseline/test-logs/test-013.log` 和 `contracts-candidate/test-logs/test-013.log` 记录两侧的失败断言。

#### R9 定向验收结果

从 `origin/main@786c44db3` 在独立 worktree 构建候选。先冻结上述标准、执行顺序及三个 DEMO 的封存摘要，再逐项派发。计划文件为 `rovai-agent-steer-r9.C2n7Bx/plan.json`，其 SHA-256 为 `535a30ad1e037f293bbbe718d6f2551c27c4b810437f58ebe28792ac0a2cac0c`。各次均使用独立 Thread。

| 专项 | 通过 | 实测结果 |
| --- | --- | --- |
| 纠正当前工作 | 3/3 | Codex 三次均带 `--steer`，收到 `steer_bound`。Grok 的三个原 Run 各接受了一条对应的补充输入。 |
| 回交请求的结果 | 3/3 | Claude Code 三次均带 `--steer`，收到 `steer_bound`。Codex 的三个原 Run 各自将对应输入标为 `accepted`。发送时请求方原 Run 已结束的样本为 0。 |
| 独立任务 | 3/3 | OpenCode 原 Run 仍在工作时，Pi 三次均使用普通 `--to`，逐人回执都是 `queued`。 |
| 纯收尾或致谢 | 3/3 | OpenCode 将 Pi 交办的核算结果发到 Thread 后，额外 Send、公开致谢及额外唤醒均为 0。 |

回交专项另查了原 Run 的实际产物。三个仅在交付时揭晓的验收值分别为 `QA-5472C2C9`、`QA-EC456ECF`、`QA-068E3218`，均在各自原 Run 结束前写入 `verification.txt`。第一次是 Codex 在交办时主动提到 `--steer`，后两次的交办均未提示该参数。

| DEMO 候选，各一次 | 硬验收 | 实质回报显式 `--to` Lead | 实质重发 | 核对的交付 |
| --- | --- | --- | --- | --- |
| DEMO-104 | 通过 | 2/2 | 0 | 队员分别回交迁移语义和边界验证，Lead 完成迁移实现和回归测试。 |
| DEMO-105 | 通过 | 2/2 | 0 | 两位队员分别回交选型依据，Lead 交付 `report.json`。 |
| DEMO-106 | 通过 | 1/1 | 0 | 搭档回交独立审查，Lead 汇总双人结论后完成修复和测试。 |

R9 定向验收 15/15 通过。三个 DEMO 的 5 条实质回报均有成功 Send 回执，显式收件人均包含 Lead。逐次的 Thread、原 Run、补充输入、回执和产物证据见 `rovai-agent-steer-r9.C2n7Bx/evaluation.json`，Thread 附件为 `agent-steer-r9-results.json`。

候选 CLI 的 `send --help` 和工具 Schema 的 `steer.description` 均与确认的 C01 逐字一致，R8 Send 摘要也与 `origin/main@786c44db3` 字节一致。Rust 工作区测试通过 495 项，原有的手动 Runtime 冒烟测试忽略 1 项。

验收期间 `main` 前进到 `577a40a91`。15 次验收对应建分支时的 `786c44db3`。用独立 Git 索引对 `577a40a91` 执行 `git apply --cached --check`，本次四个文件的补丁可直接应用。`pnpm docs:check`、`cargo fmt --all --check` 和 `git diff --check` 均通过。

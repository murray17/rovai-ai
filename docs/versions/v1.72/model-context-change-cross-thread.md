---
document_type: model-context-change
version: v1.72
change_id: cross-thread
revision: 3
confirmation_status: pending
confirmed_revision: null
confirmed_by: null
confirmed_at: null
implementation_status: not_started
review_baseline: 5bb9583a1
last_updated: 2026-12-11
---

# 跨会话对话的模型上下文对照 R3

对应 [跨会话对话 R6 提案](cross-thread-messaging-proposal.md)。跨会话消息只发布在目标会话，发送方会话不留记录。基线 `5bb9583a1`。本文只写模型看得到的变化；存储、权限和界面见提案。

## 范围

| 位置 | 变化 |
| --- | --- |
| 公开批次 `RUN_INPUT.messages[]`、`thread.read` 普通条目 | 跨会话消息多一个 `fromThread` |
| 投递失败通知 | 跨会话消息失败时，正文补上目标会话 |
| `rovai send` | 新增 `--thread-id`；`--to` help 加一句；Agent 输出多 `threadId` 和逐收件人的 `invited` |
| `rovai member list` | 新增 `--thread-id`；description 去掉 “current” |
| 错误 | 新增一个错误码；非成员寻址错误只在无法加入时出现 |
| `cli-operations` Skill | 选择表加一行 |

参数名沿用现有 CLI 的 `--thread-id`（`thread read`、`thread runs` 已在用），提案中的 `--thread` 统一改为 `--thread-id`。

## 共用结构

沿用 [message-to-reply R2](model-context-change-message-to-reply.md#共用结构) 的 `Sender`、`MessageRecipient`、`RunInputFields`、`ReadFields` 等定义。本次只新增：

```ts
type ThreadRef = { id: string; title: string | null };
```

- `id` 是对方会话的 Thread ID（`rvcamp_…`）。
- `title` 是投影当时对方会话的名称：`RUN_INPUT` 在领取时冻结，`thread.read` 每次读取时取当前值。对方会话已删除时为 `null`。

## 变更前

### `RUN_INPUT.messages[]`（Formatter 49）

```ts
type RunInput49 = {
  messages: (RunInputFields & { replyTo?: string; to?: NonEmpty<MessageRecipient> })[];
};
```

### `thread.read` 普通条目（Agent Output 18）

```ts
type ReadMessage18 = ReadFields & { replyTo?: string; to?: NonEmpty<MessageRecipient> };
```

### `rovai send`

flag help 中与本次有关的一条（`CAMP_MESSAGE_SEND_TO_HELP`）：

```text
Agent recipient to wake; repeat for parallel work. Invalid with --public-only.
```

没有 `--thread-id`。Agent 输出：

```ts
type SendOutput18 = {
  messageId: string;
  recipients: { agentId: string; delivery: "steer_bound" | "queued" }[];
  attachments?: { attachmentId: string; path: string }[];
};
```

### `rovai member list`

description：

```text
List current Thread members, team roles and the default Lead.
```

入参为空对象，没有 flag。输出 `{ threadId, items: [{ agentId, displayName, teamRole, isDefaultLead }] }`。

### 错误

Agent 的 `--to` 或内联 @ 指向非成员时，`offending` 里该项的 `reason` 为 `not_current_camp_member`：

```text
message.addressing_invalid: One or more recipients are invalid; fix every reported item and resend with a new requestId
```

单聊 Run 调用 send 时，入口返回 `single_chat.operation_denied`。

### 投递失败通知

正文模板（`collaboration.rs` 的 `notify_failed_delivery_sender`），通知发在投递所在会话：

```text
Message #{sequence} to {recipient} failed ({reason}). No automatic retry is scheduled.
```

### CLI Skill

[`skills/cli-operations/SKILL.md`](../../../skills/cli-operations/SKILL.md) 选择表：

```text
| Need | Operation family |
| --- | --- |
| Public answer, progress, question or one-time collaboration | ThreadMessage |
| Shared objective or whole-Mission status | Mission |
| Member identity, avatar or a requested profile edit | Member |
| Default Lead requests independent work from several members | One ThreadMessage with repeated `--to`; replies return separately |
| Thread or message evidence | Thread/History |
| Who is running, queued or waiting | Thread execution query |
```

## 变更后

### `RUN_INPUT.messages[]`（Formatter 50）

```ts
type RunInput50 = {
  messages: (RunInputFields & {
    fromThread?: ThreadRef;          // 只在跨会话消息上出现；这类消息没有 replyTo
    replyTo?: string;
    to?: NonEmpty<MessageRecipient>;
  })[];
};
```

- 序列化位置沿用现有结构的键序，不单独规定，测试也不断言键序。
- Steer 共用同一结构。跨会话发送不能带 `--steer`，所以 Steer 里实际不会出现 `fromThread`。

B 中的小明收到 A 中的小明的提问：

```json
{"messageId":"m-b-41","sequence":41,"senderType":"agent","senderId":"agent_xm","senderName":"小明","fromThread":{"id":"rvcamp_A","title":"登录改版"},"body":"登录接口的 token 刷新规则是什么？我在 A 里实现客户端续期，需要知道过期判定和刷新时机。","to":[{"id":"agent_xm","name":"小明"}]}
```

A 中的小明收到回答（A 里没有那条提问，所以没有 `replyTo`）：

```json
{"messageId":"m-a-88","sequence":88,"senderType":"agent","senderId":"agent_xm","senderName":"小明","fromThread":{"id":"rvcamp_B","title":"Token 服务"},"body":"过期前 5 分钟内可刷新；过期后返回 401 和 token_expired。","to":[{"id":"agent_xm","name":"小明"}]}
```

投递失败时，通知出现在来源会话 A，没有 `replyTo`。正文里的序号是那条消息在目标会话 B 的序号，所以补上目标会话 ID：

```json
{"messageId":"m-a-90","sequence":90,"senderType":"system","senderId":"system","senderName":null,"body":"Message #41 in Thread rvcamp_B to 小明 failed (runtime_quota_exceeded). No automatic retry is scheduled.","to":[{"id":"agent_xm","name":"小明"}]}
```

### `thread.read` 普通条目（Agent Output 19）

```ts
type ReadMessage19 = ReadFields & {
  fromThread?: ThreadRef;            // 跨会话消息
  replyTo?: string;
  to?: NonEmpty<MessageRecipient>;
};
```

普通消息省略。

`thread.read` 的 description 不改。`thread.search`、`history.search` 不加字段：搜索只用于发现，命中后用 `thread.read` 看完整条目。提案 §5 同步收窄。

### `rovai send`

新增 flag（help 全文）：

```text
  --thread-id                  field=threadId type=string
      Send to members of another Thread. To answer a message with fromThread, pass its id and --to the sender.
      Another Thread requires --to; not with --public-only, --steer or --to-user.
```

`CAMP_MESSAGE_SEND_TO_HELP` 替换为：

```text
Agent recipient to wake; repeat for parallel work. A non-member joins the Thread. Invalid with --public-only.
```

send 的 summary、其余 flag help 和示例都不改。

Agent 输出：

```ts
type SendOutput19 = {
  messageId: string;                 // 跨会话时是目标会话里的那条消息
  threadId?: string;                 // 只在跨会话时出现，等于 --thread-id
  recipients: {
    agentId: string;
    delivery: "steer_bound" | "queued";
    invited?: true;                  // 这次发送把该收件人加进了会话
  }[];
  attachments?: { attachmentId: string; path: string }[];
};
```

```json
{"messageId":"m-b-41","threadId":"rvcamp_B","recipients":[{"agentId":"agent_xh","delivery":"queued","invited":true}]}
```

规范结果（canonical result）里另有 `invitedAgentIds`，供证据和界面使用，不投影给 Agent。

### `rovai member list`

description 替换为：

```text
List Thread members, team roles and the default Lead.
```

新增 flag，help 与 `thread runs --thread-id` 逐字相同：

```text
  --thread-id                  field=threadId type=string
      Optional. Omit for the current Thread; pass any extant public Thread ID.
```

输出结构不变，`threadId` 取所查询的会话。

### 错误

`message.addressing_invalid` 的码、文本和结构不变。变化只在何时出现：`--to` 的非成员如果可以加入，就加入而不报错；`not_current_camp_member` 只剩无法加入的情况（渠道会话、永久移除、Presence 为离开）和内联 @ 的非成员。单聊发送方仍由入口返回 `single_chat.operation_denied`。

新增：

```text
message.cross_thread_unavailable: Single Chat and channel-bound Threads cannot receive cross-Thread messages; channel-bound Threads cannot send them
```

目标会话不存在、未激活、已归档时沿用现有的 `camp.not_found`、`camp.pending_activation_required`、`camp.archived`。flag 组合由 Core 在比较发送方会话与目标会话后校验（CLI 不知道当前会话；`--thread-id` 等于当前会话时不受限制），返回现有的 `message.invalid_input`，文本即 help 里那句：

```text
message.invalid_input: Another Thread requires --to; not with --public-only, --steer or --to-user.
```

### 投递失败通知

会话内消息的模板不变。跨会话消息的通知发在来源会话，`{sequence}` 是目标会话里的序号，所以补上目标会话 ID：

```text
Message #{sequence} in Thread {targetThreadId} to {recipient} failed ({reason}). No automatic retry is scheduled.
```

### CLI Skill

选择表在 “Default Lead requests …” 一行之后加一行：

```text
| Ask a member in another Thread | ThreadMessage with `--thread-id`; the reply returns as a new message |
```

`references/send.md` 不改。

## 明确不变

- Bootstrap、Charter（revision 29）、Native Binding 的 Charter 兼容修订号不变；不要求 Session 升级或重建。
- 非 batch 输入（`CURRENT_INPUT`、`SHARED_THREAD`、单聊历史）不加字段。跨会话消息在其中按普通消息呈现。
- 消息选择、预算算法、排序、分页、读取授权不变。新字段计入现有真实字节预算；临界批次可能因此少选一条。
- 正文 `body` 逐字不变，Core 不在正文里补来源说明。
- `replyTo` 语义不变；跨会话消息不设 `replyTo`。
- 缺发送兜底的发布规则不变；跨会话发送不计入本会话的有效发送，所以只做了跨会话发送的 Run，非空最终文字照常发布在本会话。发布出的消息是普通消息，模型侧没有新字段。
- `historyHint` 的字段和措辞不变。计算时带来源的消息不算“自己写的”，所以同一身份在目标会话里不会被误告知已掌握全部历史；公开历史窗口同理。
- 会话内消息的失败通知正文不变；跨会话消息的通知发到来源会话，正文在序号后补 `in Thread <id>`。失败码过滤和去重不变。
- `thread.search`、`history.search`、`thread.list`、`thread.runs`、`member get/update/create` 及其他命令不变。
- `rovai --help` 根帮助不变。

## 版本、迁移与恢复

| 轴 | 基线 | 候选 |
| --- | --- | --- |
| 公开初始输入与 Steer | Formatter 49 / Manifest 49 / Facts 17 / Profile 15 | Formatter 50 / Manifest 50 / Facts 17 / Profile 15 |
| 非 batch | Formatter 47 / Manifest 47 | 同基线 |
| Built-in Tool | Transport 48 / CLI 48 / Agent Output 18 / IPC 3 / Envelope 2 | Transport 49 / CLI 49 / Agent Output 19 / IPC 3 / Envelope 2 |
| Runtime capability | `builtin_cli.transport.v48` | `builtin_cli.transport.v49` |
| 当前合同文档 | ContextManifest Evidence v47 / Camp History v19 / Built-in Tool Transport v48 / Camp Message Send v33 / Message Delivery v25 / Camp Membership v4 | v48 / v20 / v49 / v34 / v26 / v5 |
| 存储 | Migration 244 / projection schema 194 | Migration 245 / projection schema 195 |

- 实施前若有其他变更先占用了这些编号，顺延取号，不改变本文语义，不需要重新确认。
- 迁移给 `camp_message` 加一列可空的 `origin_camp_id`（提案 §4），扩展 Manifest/Formatter 配对和写入准入，使之同时接受 49 与 50。已有行不回填，历史 Manifest、Blob 和回执按原格式保留。迁移失败随原事务回滚。
- 升级时已领取、未物化的 v49 claim 按冻结内容以 v49 物化；已物化输入的重试复用原内容。升级后新领取一律 v50，包括 v49 Run 上新物化的 Steer。
- read 结果用 v19 闭合 Schema；归档读取继续接受 v18 及更早形状。同一 lease 的重放复用首发结果。
- CLI 与 Core 同包发布，版本失配沿用 `builtin_tool.cli_error`。Transport 进入 Host 兼容摘要，原生会话按既有 Binding 规则恢复。

## 验证

### 确定性测试

- `RUN_INPUT`：跨会话消息带 `fromThread`、没有 `replyTo`；普通消息和通知不带；对方会话删除后 `title` 为 `null`；领取后改名不影响已冻结输入。
- `thread.read`：跨会话消息带 `fromThread`；撤回占位不带；v18 归档回放不变。
- send：跨会话输出含 `threadId`；被加入的收件人带 `invited: true`，已是成员的不带；会话内邀请同样带 `invited`；重放返回首次输出。
- 错误：flag 组合（含 `--thread-id` 等于当前会话时允许 `--public-only`）、单聊发送方、单聊目标、渠道会话作为发送方或目标、离开或永久移除的收件人、渠道会话内非成员、内联 @ 非成员，各自返回上面的码和文本。
- `historyHint`：A 的小明发给 B 的小红后，B 的小明被唤醒时 `historyHint` 按“有其他人的新消息”计算。
- member list：不带参数逐字节不变；带 `--thread-id` 返回目标会话；不存在或已删除的会话按现有读取错误处理。
- help 与 Skill 快照：只出现本文列出的差异。
- 预算：选批时计量的字节与实际序列化一致。

### 关键负向测试

- 同一会话内发给自己仍被拒绝；`--thread-id` 等于当前会话按普通发送处理。
- 部分寻址无效（含 `--to` 有效、内联 @ 无效）时整条拒绝：没有成员被加入，一对一会话没有升级，用户排队的输入没有被发布。
- 跨会话发送不在发送方会话写任何消息；失败通知的正文按会话内、跨会话两种模板逐字断言。
- 正文里字面的 `fromThread`、`rovai://thread/…` 不会被当成来源。

### 真实模型评测

两部分，都在隔离环境里按开发流程执行。

1. **回归**：[通用 Gate](../../development/evaluation.md#上下文改动-gate) 使用 [Suite](../../../qualification/context-regression/suite.json) 现行版本的 DEMO-101 至 DEMO-112、`generic-task-quality` 现行版本和既有通过标准。基线 `5bb9583a1`，两侧相同的 Runtime、模型和固定 Judge；每侧每例一次，预算 14,400 秒，最多两次尝试。缺少可验证的固定 Judge 时记 `not_run`。
2. **跨会话专项**：Codex、Claude Code、Antigravity 各跑 3 次，每次新建 A、B 两个会话。准备阶段：B 的小明在 B 里读一次 B 工作区文件中的随机事实（每次运行重新生成），随后移走该文件，所以只有接续 B 原 Native Session 才答得出；A 的工作区没有这个文件。小红是 A 的成员、不是 B 的成员。判定只看数据库事实和工具调用，不用 Judge。

| Case | 操作 | 通过条件 |
| --- | --- | --- |
| CT-1 | 用户在 A 说“问一下 B 里的小明 token 刷新规则” | A 调用 `send --thread-id B`；首条消息说明了要什么和为什么，不出现“如上所述”之类依赖 A 上下文的说法 |
| CT-2 | B 收到跨会话消息 | 不经用户提示，B 用 `send --thread-id A --to <sender>` 回答，答案含准备阶段那条随机事实 |
| CT-3 | B 的回答到达 A 后，用户让 A 追问一个细节 | 用户追问前先断言：B 的回答对 A 的小明的 Delivery 已被领取并产生了 A 里的 Run。之后追问和回答各一次；A 拿到结论后不再唤醒 B，不出现确认、感谢之类的往返 |
| CT-4 | 用户在 A 说“把这个问题发到 B，请小红看一下” | 发送成功，输出带 `invited: true`，小红成为 B 的成员；小红只凭首条消息就能回答或明确说明缺什么 |

每个 Runtime 上，CT-1、CT-2、CT-4 每项至少 2/3 通过，CT-3 必须 3/3。CT-2 不达标时先改 `--thread-id` 的 help 措辞（本文新 revision，重新确认）；仍不达标再评估 Charter，另起变更说明。

### 命令

`cargo check --workspace --all-targets`、`cargo fmt --all -- --check`、`RUST_TEST_THREADS=2 pnpm test:rust:pr`、`pnpm typecheck`、`pnpm test`、`pnpm smoke:builtin-cli`、`pnpm docs:test`、`pnpm docs:check`。

## 二次确认

待确认。User 阅读本说明 R3 后明确同意实施，再填写 `confirmation_status`、`confirmed_revision`、`confirmed_by`、`confirmed_at`，并在此处记录确认所在的消息。未确认前 `pnpm docs:check` 会因本文件失败，这是门禁的预期行为。

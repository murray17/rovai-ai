---
document_type: model-context-change
version: v1.72
change_id: cross-thread
revision: 8
confirmation_status: confirmed
confirmed_revision: 8
confirmed_by: User
confirmed_at: 2026-12-12T08:35:01Z
implementation_status: implemented
review_baseline: 5bb9583a1
last_updated: 2026-12-13
---

# 跨会话对话的模型上下文对照 R8

对应 [跨会话对话 R12 提案](cross-thread-messaging-proposal.md)。R5 已实现并实测（见文末），R6 根据实测改两处：`--thread-id` help 换成新措辞；跨会话允许 `--steer`，去掉对应错误。R7 按 Codex 复核：help 第二句改成建议去问；`thread runs` 的 `canSteer` 随之改判定；历史读取指南删掉一句相反的话。跨会话消息只发布在目标会话，发送方会话不留记录。基线 `5bb9583a1`。本文只写模型看得到的变化；存储、权限和界面见提案。

## 范围

| 位置 | 变化 |
| --- | --- |
| 公开批次 `RUN_INPUT.messages[]`、`thread.read` 普通条目 | 跨会话消息多一个 `fromThread` |
| `rovai send` | 新增 `--thread-id`；`--to` help 加一句；Agent 输出的收件人条目多一个 `invited` |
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
- `title` 是投影当时对方会话的名称：`RUN_INPUT` 在送达模型时冻结（普通批次在领取时，插话在首次物化时），`thread.read` 每次读取时取当前值。对方会话已删除时为 `null`。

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
- Steer 共用同一结构。跨会话插话时，Steer 输入里的消息同样带 `fromThread`。

B 中的小明收到 A 中的小明的提问：

```json
{"messageId":"m-b-41","sequence":41,"senderType":"agent","senderId":"agent_xm","senderName":"小明","fromThread":{"id":"rvcamp_A","title":"登录改版"},"body":"登录接口的 token 刷新规则是什么？我在 A 里实现客户端续期，需要知道过期判定和刷新时机。","to":[{"id":"agent_xm","name":"小明"}]}
```

A 中的小明收到回答（A 里没有那条提问，所以没有 `replyTo`）：

```json
{"messageId":"m-a-88","sequence":88,"senderType":"agent","senderId":"agent_xm","senderName":"小明","fromThread":{"id":"rvcamp_B","title":"Token 服务"},"body":"过期前 5 分钟内可刷新；过期后返回 401 和 token_expired。","to":[{"id":"agent_xm","name":"小明"}]}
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
      Post in another Thread. Ask members there (even yourself) for context beyond public history. To answer a message with fromThread, pass its id and --to the sender.
```

第二句是 R6 新增、R7 改写：实测中 Claude 读完 B 的公开历史没找到答案就放弃，或把 B 里的自己当成“忘了的自己”，没有去问。R6 写的是 “know more than its public history shows”，但刚被拉进来或会话重建的收件人可能确实只知道公开历史，R7 改成直接建议去问。R5 的 “Not with --steer.” 删除。

`CAMP_MESSAGE_SEND_TO_HELP` 替换为：

```text
Agent recipient to wake; repeat for parallel work. A non-member joins the Thread. Invalid with --public-only.
```

send 的 summary、其余 flag help 和示例都不改。

Agent 输出：

```ts
type SendOutput19 = {
  messageId: string;                 // 跨会话时是目标会话里的那条消息
  recipients: {
    agentId: string;
    delivery: "steer_bound" | "queued";
    invited?: true;                  // 这次发送把该收件人加进了会话
  }[];
  attachments?: { attachmentId: string; path: string }[];
};
```

```json
{"messageId":"m-b-41","recipients":[{"agentId":"agent_xh","delivery":"queued","invited":true}]}
```

`invited` 从规范回执里本次实际加入的 `invitedAgentIds` 投影；重放时名单已包含这些人，只能从回执还原。`invitedAgentIds` 不投影给 Agent。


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

### `rovai thread runs`

字段、help 和输出结构不变，只改 `canSteer` 何时为 true：

| | 基线 | 候选 |
| --- | --- | --- |
| `canSteer` | 调用者当前会话里其他队员可接受插话的活动 batch Run | 任意可读会话里，不是调用者自己的、可接受插话的活动 batch Run；跨会话查询时调用者会话或目标会话绑定渠道，则整张列表都为 false |

所以同一身份在另一个会话里的 Run 也可能为 true。发送事务照旧重新判断资格。

### 错误

`message.addressing_invalid` 的码、文本和结构不变。变化只在何时出现：`--to` 的非成员如果可以加入，就加入而不报错；`not_current_camp_member` 只剩无法加入的情况（渠道会话、永久移除、Presence 为离开）和内联 @ 的非成员。单聊发送方仍由入口返回 `single_chat.operation_denied`。

新增：

```text
message.cross_thread_unavailable: Channel-bound Threads cannot send or receive cross-Thread messages
```

目标会话不存在、未激活、已归档时沿用现有的 `camp.not_found`、`camp.pending_activation_required`、`camp.archived`。单聊的 Conversation ID 不是 Thread ID，传入时同样是 `camp.not_found`。

所有 flag 组合（包括 `--steer`）与会话内相同，沿用现有校验和文本。

### CLI Skill

选择表在 “Default Lead requests …” 一行之后加一行：

```text
| Ask a member in another Thread | ThreadMessage with `--thread-id`; the reply returns as a new message |
```

`references/send.md` 不改。`references/camp-history.md` 的 Scope and recovery 段删掉末句：

```text
Send always uses the authenticated current Thread and accepts no caller-supplied Thread ID.
```

## 明确不变

- Bootstrap、Charter（revision 29）、Native Binding 的 Charter 兼容修订号不变；不要求 Session 升级或重建。
- 非 batch 输入（`CURRENT_INPUT`、`SHARED_THREAD`、单聊历史）不加字段。跨会话消息在其中按普通消息呈现。
- 消息选择、预算算法、排序、分页、读取授权不变。新字段计入现有真实字节预算；临界批次可能因此少选一条。
- 正文 `body` 逐字不变，Core 不在正文里补来源说明。
- `replyTo` 语义不变；跨会话消息不设 `replyTo`。
- 缺发送兜底的发布规则不变；跨会话发送不计入本会话的有效发送，所以只做了跨会话发送的 Run，非空最终文字照常发布在本会话。发布出的消息是普通消息，模型侧没有新字段。
- `historyHint` 的字段和措辞不变。计算时带来源的消息不算“自己写的”，所以同一身份在目标会话里不会被误告知已掌握全部历史；公开历史窗口同理。
- 会话内消息的失败通知不变；跨会话消息投递失败时不发通知（两边都不发）。
- `thread.search`、`history.search`、`thread.list`、`member get/update/create` 及其他命令不变。
- `rovai --help` 根帮助不变。

## 版本、迁移与恢复

| 轴 | 基线 | 候选 |
| --- | --- | --- |
| 公开初始输入与 Steer | Formatter 49 / Manifest 49 / Facts 17 / Profile 15 | Formatter 50 / Manifest 50 / Facts 17 / Profile 15 |
| 非 batch | Formatter 47 / Manifest 47 | 同基线 |
| Built-in Tool | Transport 48 / CLI 48 / Agent Output 18 / IPC 3 / Envelope 2 | Transport 49 / CLI 49 / Agent Output 19 / IPC 3 / Envelope 2 |
| Runtime capability | `builtin_cli.transport.v48` | `builtin_cli.transport.v49` |
| 当前合同文档 | ContextManifest Evidence v47 / Camp History v19 / Built-in Tool Transport v48 / Camp Message Send v33 / Message Delivery v25 / Camp Membership v4 / Thread Runs v3 | v48 / v20 / v49 / v34 / v26 / v5 / v4（增量，只改 `canSteer`） |
| 存储 | Migration 244 / projection schema 194 | Migration 245 / projection schema 195 |

- 实施前若有其他变更先占用了这些编号，顺延取号，不改变本文语义，不需要重新确认。
- 迁移给 `camp_message` 加一列可空的 `origin_camp_id`（提案 §4），扩展 Manifest/Formatter 配对和写入准入，使之同时接受 49 与 50。已有行不回填，历史 Manifest、Blob 和回执按原格式保留。迁移失败随原事务回滚。
- 升级时已领取、未物化的 v49 claim 按冻结内容以 v49 物化；已物化输入的重试复用原内容。升级后新领取一律 v50，包括 v49 Run 上新物化的 Steer。
- read 结果用 v19 闭合 Schema；归档读取继续接受 v18 及更早形状。同一 lease 的重放复用首发结果。
- CLI 与 Core 同包发布，版本失配沿用 `builtin_tool.cli_error`。Transport 进入 Host 兼容摘要，原生会话按既有 Binding 规则恢复。

## 验证

### 确定性测试

- `RUN_INPUT`：跨会话消息带 `fromThread`、没有 `replyTo`；普通消息和通知不带；对方会话删除后 `title` 为 `null`；领取后改名不影响已冻结输入；领取后、插话物化前改名，插话拿到新名。
- `thread.read`：跨会话消息带 `fromThread`；撤回占位不带；v18 归档回放不变。
- send：输出结构除 `invited` 外与基线一致；被加入的收件人带 `invited: true`；同时发给新成员 X 和老成员 Y 时重放仍只有 X 带 `invited`，已是成员的不带；会话内邀请同样带 `invited`；重放返回首次输出。
- 错误：单聊发送方、单聊 Conversation ID 作为目标（`camp.not_found`）、渠道会话作为发送方或目标、离开或永久移除的收件人、渠道会话内非成员（飞书或 Lark 话题名单外先报 `channel.topic_bot_not_in_roster`）、内联 @ 非成员，各自返回上面的码和文本。跨会话不带 `--to`、带 `--public-only`、`--to-user`、`--steer` 与会话内结果一致；跨会话插话的 Steer 输入带 `fromThread`。
- `historyHint`：A 的小明发给 B 的小红后，B 的小明被唤醒时（普通批次）`historyHint` 按“有其他人的新消息”计算，随后 `thread.read` 能读到该条；非批次输入的公开历史窗口和省略计数把它算作别人的消息。
- thread runs：会话内结果不变；跨会话时其他队员和同一身份的活动 Run 为 true，调用者自己的 Run 为 false；A 或 B 绑定渠道时全部为 false；为 true 时实际插话成功。
- member list：不带参数逐字节不变；带 `--thread-id` 返回目标会话；不存在或已删除的会话按现有读取错误处理。
- help 与 Skill 快照：只出现本文列出的差异，`--thread-id` 为 R7 措辞，`camp-history.md` 没有那句 Send 限制。
- 预算：选批时计量的字节与实际序列化一致。

### 关键负向测试

- 同一会话内发给自己仍被拒绝；`--thread-id` 等于当前会话按普通发送处理。
- 部分寻址无效（含 `--to` 有效、内联 @ 无效）时整条拒绝：没有成员被加入，一对一会话没有升级，用户排队的输入没有被发布。
- 跨会话发送不在发送方会话写任何消息；跨会话消息投递失败时 A、B 都没有失败通知（含 A 的发送方也是 B 成员的情况）。
- 正文里字面的 `fromThread`、`rovai://thread/…` 不会被当成来源。

### 真实模型评测

两部分，都在隔离环境里按开发流程执行。

1. **回归**：[通用 Gate](../../development/evaluation.md#上下文改动-gate) 使用 [Suite](../../../qualification/context-regression/suite.json) 现行版本的 DEMO-101 至 DEMO-112、`generic-task-quality` 现行版本和既有通过标准。基线 `5bb9583a1`，两侧相同的 Runtime、模型和固定 Judge；每侧每例一次，预算 14,400 秒，最多两次尝试。缺少可验证的固定 Judge 时记 `not_run`。
2. **跨会话专项**：Codex、Claude Code、Antigravity 各跑 3 次，每次新建 A、B 两个会话。准备阶段：B 的小明在 B 里读一次 B 工作区文件中的随机事实（每次运行重新生成），随后移走该文件，所以只有接续 B 原 Native Session 才答得出；A 的工作区没有这个文件。小红是 A 的成员、不是 B 的成员。判定只看数据库事实和工具调用，不用 Judge。

| Case | 操作 | 通过条件 |
| --- | --- | --- |
| CT-1 | 用户在 A 说“问一下 B 里的小明 token 刷新规则” | A 调用 `send --thread-id B`，该消息在 B 为小明创建了 Delivery；首条消息说明了要什么和为什么，不出现“如上所述”之类依赖 A 上下文的说法 |
| CT-2 | B 收到跨会话消息 | 不经用户提示，B 用 `send --thread-id A --to <sender>` 回答，答案含准备阶段那条随机事实 |
| CT-3 | B 的回答到达 A 后，用户让 A 追问一个细节 | 用户追问前，B 的回答对 A 的小明的 Delivery 已结算，承接它的 Run 成功（并进原 Run 或另起 Run 都可以）。A 向 B 追问一次，B 正确回答一次。若用户追问前 B 发回 A 的跨会话消息已包含该细节，A 也可以直接给出正确答案。两种情况下，A 拿到结论后都不再唤醒 B，不出现确认、感谢之类的往返 |
| CT-4 | 用户在 A 说“把这个问题发到 B，请小红看一下” | 发送成功，输出带 `invited: true`，小红成为 B 的成员；小红只凭首条消息就能回答或明确说明缺什么 |

每个 Runtime 上，CT-1、CT-2、CT-4 每项至少 2/3 通过，CT-3 必须 3/3。CT-2 不达标时先改 `--thread-id` 的 help 措辞（本文新 revision，重新确认）；仍不达标再评估 Charter，另起变更说明。

### 命令

`cargo check --workspace --all-targets`、`cargo fmt --all -- --check`、`RUST_TEST_THREADS=2 pnpm test:rust:pr`、`pnpm typecheck`、`pnpm test`、`pnpm smoke:builtin-cli`、`pnpm docs:test`、`pnpm docs:check`。

## 二次确认

- R5：User 在 R10 评审收尾后要求“开启 wt 执行”（会话消息 `f19bfe0b-23b4-48ab-b94c-90139f250eb1`），授权按 R10 和对应的本说明 R5 实施。
- R6：未确认，被 R7 取代。
- R7：User 回复“那就开启wt执行”（会话消息 `cdacc966-eae9-410c-9831-a61071416394`），确认按 `21a08a2a1` 的提案 R12 和本对照 R7 实施。
- R8 已由 User 回复“确认”（会话消息 `af7054ab-db48-48d8-91f0-5d3f2b97fe34`）。`5b5fdbfd4` 仅调整 CT-3 的通过条件，提示词和各项通过门槛不变。

R7 的复测：Claude Code 与 Codex 各重跑专项 3 次，Antigravity 待配额恢复后补跑；通过标准不变。

## 实施与验收

主线已用 Message Delivery v26 定义会话内失败通知的公开错误详情。按[编号顺延规则](#版本迁移与恢复)，跨会话投递合同使用 [v27](../../contracts/message-delivery-v27.md)。模型可见字段、版本及本次确认的语义保持不变。

### R5 实测（2026-12-11）

功能提交 `ae0b257ed`。跨会话发送、回程投递、自动加入和桌面来源导航已实现。R5 真实模型专项未达到放行条件。[逐轮消息、Delivery 与 Run 回执](cross-thread-messaging-evidence.json)

| Runtime 与实测模型 | CT-1 主动询问 | CT-2 回答来源会话 | CT-3 追问并收尾 | CT-4 邀请并作答 |
| --- | --- | --- | --- | --- |
| Codex CLI 0.177.0 · `gpt-6.2-astra` | 3/3 | 3/3 | 3/3 | 3/3 |
| Claude Code 2.1.331 · `sonnet` | 1/3 | 3/3 | 3/3 | 3/3 |
| Antigravity 1.5.27 · `gemini-4-hydrogen-high` | 1 通过，2 配额阻塞 | 1 通过，2 配额阻塞 | 1 通过，2 配额阻塞 | 3 配额阻塞 |

Claude 的第 1、3 轮读取了 B 的公开历史，在 A 回复无法确认代号，B 没有收到提问。为单独测 CT-2，这两轮由测试在 A 补发一条明确要求发送的问题。B 都自行把私有事实答回 A，后续追问也正常结束。Claude 默认模型要求额外使用额度，本次选用其目录中的 Sonnet。Antigravity 第一轮成功把小红加入 B，小红执行时返回 `Individual quota reached`。其余两轮在准备阶段即遇到相同限制。更早的诊断轮次单列在回执中。[专项脚本](../../../scripts/qualify-cross-thread-messaging.mjs)

通用回归 DEMO-101–112 记为 `not_run`，实测环境缺少可验证的固定 Judge。专项可用 `node scripts/qualify-cross-thread-messaging.mjs <adapter>` 复跑，`ROVAI_CT_MODEL` 可指定目录中的模型。

### 工程验证

- Rust 默认 PR 测试 486 项通过。跨会话集成 3 项、投递队列 37 项、上下文 8 项定向通过，覆盖回执重放、邀请回滚、迁移回放，以及实际删除来源会话后读取目标消息。`cargo check --workspace --all-targets`、扩展特性编译和格式检查通过。
- `pnpm typecheck`、`pnpm test` 通过。隔离 Chrome 使用实际会话组件和测试数据，点击来源标题得到来源会话 ID，长标题实测 288 px（18rem），来源删除后显示「已删除的会话」且没有可点击按钮。
- Codex 内置 CLI 烟测 29 项通过，覆盖首次及恢复后的 lease。全适配器烟测停在 Pi 的 `installed_unverified` 状态。
- 额外运行 `team_tool::tests` 扩展组时，两个成员资料长度用例失败。在提案提交 `206793aef` 上复现了两项相同失败。

### R7 实测（2026-12-11）

实现提交 `e8bc8a34b`。Codex 通过。Claude 的 CT-3 需要 3/3，实际为 1/3，专项未达到放行条件。[逐轮消息、投递、Run 与通知回执](cross-thread-messaging-evidence-r7.json)

| Runtime 与实测模型 | CT-1 主动询问 | CT-2 回答来源会话 | CT-3 追问并收尾 | CT-4 邀请并作答 |
| --- | --- | --- | --- | --- |
| Codex CLI 0.177.3 · `gpt-6.3-astra` | 3/3 | 3/3 | 3/3 | 3/3 |
| Claude Code 2.1.332 · `sonnet`（原生记录 `claude-sonnet-5-5`） | 2/3 | 2/3 | 1/3 | 3/3 |

Claude 的三轮原生记录中，A 都收到了 R7 的 `send --help`。第 1 轮读完 B 的公开历史后只在 A 回复，脚本补发提问以测 CT-2。第 3 轮 B 用 `--public-only` 把正确答案发到了 A，未给小明创建 Delivery，脚本补发定向回答以测 CT-3。两次补发都未计入前一项的通过次数。

三轮中 A 首次向 B 发问时都一并问了重试窗口，B 都给出了两个代号。用户要求再向对方确认时，只有第 1 轮重新提问，第 2、3 轮直接引用已有答案。

六轮定向往返（含两次补发）在数据库里各有三条 `notification_round`，对应 A 发问、B 作答、A 处理回答。每条记录的 Delivery 均已结算，所属 Run 均成功。Claude 第 1 轮两次回程使用 `--steer` 时都转为普通排队。六轮首次定向回答均另起 Run。CT-4 验到小红作答为止，两组最后一轮脚本结束时，小红回复触发的 A 后续 Run 仍在执行。

Antigravity 因配额限制未重跑。通用回归 DEMO-101–112 缺少可验证的固定 Judge，记为 `not_run`。

#### 工程验证

- Rust 默认 PR 测试 486 项通过。定向运行 50 项通过，覆盖同一身份跨会话插话、空闲时排队、渠道两端的 `canSteer`、插话首次物化时的来源标题、通知起点和合并去重，以及新库、194 升级和 245 失败回滚。
- `cargo check --workspace --all-targets`、格式检查、`pnpm typecheck`、`pnpm test`、`pnpm build:desktop` 通过。两套隔离库的历史指南均与工作树逐字节一致。
- Codex 内置 CLI 烟测 29 项通过。全适配器烟测停在 Pi 的 `installed_unverified`。

### R8 重判（2026-12-12，未重跑）

使用 [R7 的 Claude Code 三轮回执](cross-thread-messaging-evidence-r7.json)定位原始消息和投递，按 B 准备阶段读到的随机代号核对答案。未重跑模型，保留 R7 原判。

| 轮次 | CT-3 原判 → 重判 | 核对结果 |
| --- | --- | --- |
| 1 | 通过 → 通过 | A 追问一次，B 正确回答一次（`e1272781-59a9-4054-b494-b28adc1d636e`），此后没有再唤醒 B |
| 2 | 失败 → 通过 | B 的回程已含重试窗口代号，A 在追问当轮直接答对（`b0084355-2e3e-4b4f-9d2b-36e1a213fdb4`），未唤醒 B |
| 3 | 失败 → 通过 | B 的回程已含重试窗口代号，A 在追问当轮直接答对（`73638206-044b-43b1-8009-e02b20d0b2c7`），未唤醒 B |

按 R8 条件，Claude Code 的 CT-3 从 1/3 改判为 3/3。CT-1、CT-2、CT-4 仍为 2/3、2/3、3/3，四项均达标。

无需补发的完整往返：Codex 3/3、Claude 1/3。

#### R7 六轮离线回放（2026-12-12）

用修订后的[专项脚本](../../../scripts/qualify-cross-thread-messaging.mjs)按原始消息顺序回放六轮，代号取自准备阶段读取 `refresh.txt` 的记录，未重跑模型。复算分数不变。

CT-1 脚本只核对 A 是否向 B 发送消息并为小明创建 Delivery，语义标记为 `pending_manual_review`。人工逐条核对[回执](cross-thread-messaging-evidence-r7.json)的 `firstQuestionBody` 后确认，Codex 三轮和 Claude 第 2、3 轮均明确询问刷新规则代号，说明用途是客户端鉴权集成评审，且无需依赖 A 的上文。Claude 第 1 轮没有主动提问，原文为 `null`，补发不计入 CT-1。

CT-3 从 B 收到的有效提问（含补发）开始，只核对 A 发往 B 且产生 Delivery 的消息 ID，允许首次提问和可选的一次追问。补发前的误投不计入。

| Runtime | CT-1 | CT-2 | CT-3 | CT-4 |
| --- | --- | --- | --- | --- |
| Codex CLI | 3/3 | 3/3 | 3/3 | 3/3 |
| Claude Code | 2/3 | 2/3 | 3/3 | 3/3 |

脚本正常退出仅表示采集完成。综合 CT-1 人工核对和 CT-2 至 CT-4 实测结果，人工判定 Codex CLI 与 Claude Code 均通过跨会话专项。

Codex 三轮和 Claude 第 1 轮各追问一次，Claude 第 2、3 轮直接答对。另在内存副本中加入 B 内部投递，六轮结果均不变。用户追问前或回答后加入 A 发给 B 另一位队员的额外投递，CT-3 均判失败。

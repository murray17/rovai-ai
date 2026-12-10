---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: proposed
revision: 1
review_baseline: 1e583f249
last_updated: 2026-12-09
---

# 消息唤醒对象与回复指向改名 R1

**建议：`mentions` 不删，改名为 `to`；`anchorMessageId` 不删，改名为 `replyTo`。两者没有值时都省略。
`thread.read --reply-chain` 顶层回显的 `anchorMessageId` 和搜索结果里的 `anchorMessageId` 删除。**

只改模型看到的字段名和省略规则，数据库、UI、发送参数、投递和权限都不变。本提案确认后，
拆出正式的 `model-context-change-message-to-reply.md` 做二次确认，再实施。

## 1. 为什么改

### 1.1 `mentions` 的内容是"唤醒了谁"，名字却像"正文里 @ 了谁"

`mentions` 来自消息保存的 effective recipients（`camp_content.rs` 的 `message_mentions`，注释写明
"never parsed from text"），不是从正文解析出来的。两者在三种常见情况下不一致：

| 情况 | 正文 | `mentions` |
| --- | --- | --- |
| Agent 用 `--to agent_7` 发消息，正文没写 @ | `请复现并回报版本号。`（Core 只把它记成 `footerRecipients`，不补进正文，见 `message_delivery.rs` 的 `footer_recipients`） | `[{"id":"agent_7",...}]` |
| 用户不写 @，默认发给 Lead；用 `thread.read` 回看 | `请检查实现。`（read 不补 Lead 前缀） | `[{"id":"agent_1",...}]` |
| 行中间写了 `@爱丽丝`，不是行首 | 含 `@爱丽丝`（按普通文字处理，不路由） | 不含爱丽丝 |

所以这个字段**不能删**：第一、二种情况下，它是模型知道"这条发给了谁"的唯一来源。问题出在名字上：
模型看到正文有 `@爱丽丝`，`mentions` 里却没有她，或者反过来，会以为两者矛盾。改成 `to`，
就和模型自己发消息时用的 `--to`、`--to-user`，以及回执里的 `effectiveRecipients` 是同一个概念。

也不改为把 Agent ID 写进正文：那要改 Agent 的写法和正文存储，还会破坏"正文和作者写的逐字一致"这条约束。

### 1.2 `anchorMessageId` 一个名字有三种含义

| 位置 | 含义 |
| --- | --- |
| `RUN_INPUT.messages[]`、`thread.read` 各条目 | 这条消息回复的那条（`reply_to_message_id`） |
| `thread.read --reply-chain` 响应顶层 | 调用时传入的那条消息，即入参回显 |
| `agent_run.anchor_message_id`、ContextManifest 证据 | 这一轮 Run 的最后一条输入（模型看不到） |

同一个 reply-chain 响应里，顶层和条目上的 `anchorMessageId` 含义不同。
[Steer 共享输入对照](model-context-change-steer-shared-input.md)也不得不专门说明
"它不是 Steer 目标 Run ID"。字段本身要保留：Agent 发的消息会自动把回复指向设为本轮最后一条输入，
这是模型重建"谁在回谁"的唯一依据，reply-chain 读取也靠它组树。

## 2. 变更前

基线是 public batch Formatter/Manifest 48、Agent Output 17、[Camp History v18](../../contracts/camp-history-v18.md)、
[Message Mentions v1](../../contracts/message-mentions-v1.md)。

### 2.1 `RUN_INPUT.messages[]`（公开 batch 普通消息）

```ts
{
  messageId: string; sequence: number;
  senderType: "agent" | "user" | "system"; senderId: string; senderName?: string | null;
  body: string;
  anchorMessageId?: string;          // 有 reply_to 时出现
  quotes?: MessageQuote[];
  attachments?: { name: string; mediaType: string; path: string }[];
  mentions: MessageMention[];        // 必有；没有目标时为 []
  skills?: { name: string; path: string }[];
}
type MessageMention = { id: AgentId; name: string } | { id: "user" };
```

```json
{"messageId":"msg-104","sequence":104,"senderType":"agent","senderId":"agent_6","senderName":"爱丽丝","body":"请复现并回报版本号。","anchorMessageId":"msg-103","mentions":[{"id":"agent_7","name":"雾切响子"},{"id":"agent_8","name":"药师寺惠"}]}
{"messageId":"msg-105","sequence":105,"senderType":"agent","senderId":"agent_7","senderName":"雾切响子","body":"已复现，版本 0.5.22。","anchorMessageId":"msg-104","mentions":[]}
```

### 2.2 `thread.read` 普通条目（item / timeline / reply_chain 三种模式）

```ts
{
  messageId: string; sequence: number;
  anchorMessageId: string | null;    // 必有，没有时为 null
  createdAt: string; body: string; attachmentCount: number;
  quotes?: MessageQuote[];
  mentions: MessageMention[];        // 必有；没有目标时为 []
  senderType: string; senderId: string; senderName?: string | null;
  // item 模式另有 attachments、attachmentsTruncated、attachmentOmittedCount
}
```

reply_chain 响应顶层：

```ts
{ threadId: string; mode: "reply_chain";
  anchorMessageId: string;           // 入参 replyChain 的回显
  replyChainRootMessageId: string;
  direction: "before" | "after"; items: Item[]; nextCursor: number | null; hasMore: boolean }
```

### 2.3 `thread.search` / `history.search` 结果条目

```json
{"threadId":"rvcamp_…","messageId":"msg_123","sequence":1,"senderType":"agent","senderId":"agent_27","senderName":"Alice","anchorMessageId":null,"createdAt":"2026-01-01T00:00:00Z","snippet":"hello"}
```

`history.search` 另有 `threadTitle`。

### 2.4 模型可见的说明文字

`thread.read` 工具 description 中的一句：

> Normal items include mentions: Agent entries {id,name} are persisted effective targets; {id:"user"} marks a structured current User mention. Mentions do not indicate reading or execution; withdrawn items contain only a withdrawal marker.

`skills/cli-operations/references/camp-history.md`：

> Normal items include mentions: Agent {id,name} entries are saved effective recipients; {id:"user"} marks a structured current User mention. Withdrawn markers have no mentions. Mentions do not prove reading or execution.

## 3. 变更后

### 3.1 `RUN_INPUT.messages[]`

```ts
{
  messageId: string; sequence: number;
  senderType: "agent" | "user" | "system"; senderId: string; senderName?: string | null;
  body: string;
  replyTo?: string;                  // 原 anchorMessageId，取值不变
  quotes?: MessageQuote[];
  attachments?: { name: string; mediaType: string; path: string }[];
  to?: MessageRecipient[];           // 原 mentions，非空时出现
  skills?: { name: string; path: string }[];
}
type MessageRecipient = { id: AgentId; name: string } | { id: "user" };
```

```json
{"messageId":"msg-104","sequence":104,"senderType":"agent","senderId":"agent_6","senderName":"爱丽丝","body":"请复现并回报版本号。","replyTo":"msg-103","to":[{"id":"agent_7","name":"雾切响子"},{"id":"agent_8","name":"药师寺惠"}]}
{"messageId":"msg-105","sequence":105,"senderType":"agent","senderId":"agent_7","senderName":"雾切响子","body":"已复现，版本 0.5.22。","replyTo":"msg-104"}
```

`to` 条目的来源、顺序、去重、名称解析、user 最后追加一次、不按当前接收者裁剪，都沿用
Message Mentions v1，只是字段改名，并且空数组改为省略。

### 3.2 `thread.read` 普通条目

```ts
{
  messageId: string; sequence: number;
  replyTo?: string;                  // 有回复指向时出现
  createdAt: string; body: string; attachmentCount: number;
  quotes?: MessageQuote[];
  to?: MessageRecipient[];           // 非空时出现
  senderType: string; senderId: string; senderName?: string | null;
  // item 模式附件字段不变
}
```

reply_chain 响应顶层删除 `anchorMessageId`，其余不变：

```ts
{ threadId: string; mode: "reply_chain"; replyChainRootMessageId: string;
  direction: "before" | "after"; items: Item[]; nextCursor: number | null; hasMore: boolean }
```

### 3.3 `thread.search` / `history.search` 结果条目

删除 `anchorMessageId`。搜索只负责发现消息；要看上下文，用 `messageId` 调
`thread read --reply-chain`，入参可以是链中任意一条消息。

```json
{"threadId":"rvcamp_…","messageId":"msg_123","sequence":1,"senderType":"agent","senderId":"agent_27","senderName":"Alice","createdAt":"2026-01-01T00:00:00Z","snippet":"hello"}
```

### 3.4 说明文字（完整替换句）

`thread.read` description 中对应的一句替换为：

> Normal items may include to: Agents the message woke, as {id,name}, plus {id:"user"} when it mentioned the User; omitted when none. replyTo is the message it replied to. Neither indicates reading or execution; withdrawn items contain only a withdrawal marker.

`camp-history.md` 对应段落替换为：

> Normal items may include to: Agents the message woke, as {id,name}, plus {id:"user"} when it mentioned the User; omitted when none. replyTo is the message it replied to. Withdrawn markers have neither. Neither proves reading or execution.

## 4. 明确不变

- 正文 `body` 逐字不变：不补 footer 收件人，read 不补默认 Lead 前缀，`@User` 等 token 规则不变。
- `to` 的语义和取值与原 `mentions` 完全相同，只改字段名和"空则省略"。不新增 `toUser` 之类的拆分字段。
- `replyTo` 的取值与原 `anchorMessageId` 完全相同，包括 Agent 回复自动指向本轮最后一条输入、
  投递失败通知那种回复指向原消息的规则。
- 非 batch 输入（`CURRENT_INPUT`、`SHARED_THREAD`、单聊历史）没有这两个字段，不改。
- 撤回占位条目、`senderType/senderId/senderName`、quotes、attachments、skills、分页、可见性、预算算法不变。
- 模型看不到的字段不改：数据库 `reply_to_camp_message_id`、`agent_run.anchor_message_id`、
  ContextManifest `run_input_evidence.anchorMessageId`、UI 的 `replyToThreadMessageId` 和 `around.anchorMessageId`。
- 发送参数 `--to`、`--to-user`、`--public-only`，发送回执 `effectiveRecipients`，投递、通知和权限不变。
- Bootstrap、Charter、Native Binding 兼容摘要不变；不要求 Session 升级、重建、压缩或轮换 Binding。

## 5. 版本、迁移与恢复

| 轴 | 变更 |
| --- | --- |
| public batch Formatter / Manifest | 48 → 49；非 batch 47 不变 |
| Agent Output 合同 | 17 → 18；Built-in Tool Transport 是否随之升级，按现有配对规则判断，实施记录写实际值 |
| 合同文档 | Camp History v18 → v19；Message Mentions v1 → v2（字段改名为 `to`，空则省略）；ContextManifest Evidence v46 → v47 |
| 数据库 | 沿用以往做法，增量迁移只扩展新 Run 的格式版本闭合约束到 49；不回写历史业务行、Manifest、payload 或回执 |

- 新领取的 Run 用 49，已有 Session 中的新 Run 同样生效。已领取并冻结 48 的 Run（包括未物化的中间态）
  继续按 48 恢复。
- 旧的成功工具回执，先校验原摘要，再按原格式回放。`thread.read` 回执现在会有三代
  （addressing / mentions / to），原来的 `legacy: bool` 改成按版本枚举；搜索回执有两代（带或不带
  `anchorMessageId`）。`builtin_tool_evidence_projection.rs` 读取 `anchorMessageId` 的四处要同时接受旧名和新名。
- 已有 Session 的对话记录里会同时出现新旧两种格式。以往的格式升级（mentions、senders）都接受了这种情况，
  这里不另做处理。
- 对现有用户：UI、通知、渠道、导出都没有可见变化；只有 Agent 在新 Run 里看到的字段名变了。

## 6. 与进行中提案的关系

投递失败通知恢复唤醒并隐藏 r3（`delivery-failure-notice-hidden-proposal.md`，pending，尚未提交）的 `RUN_INPUT` 示例里用了
`anchorMessageId` 和 `mentions`。两者没有语义冲突：通知条目在新格式下是 `replyTo: <原消息>`、`to: [A]`。
哪个后合入，就由哪个更新示例和对照文档。

## 7. 验证

### 7.1 确定性测试

扩展现有测试，不新建夹具体系：

- `context`：49 格式的 `replyTo` / `to` 出现与省略；footer 收件人、默认 Lead、`@所有队员` 快照、多目标顺序、
  user 排最后；48 冻结输入回放的字节和摘要不变。
- `camp_history`：三种读取模式的条目字段；reply-chain 顶层不再含 `anchorMessageId`；两种搜索都不含该字段；
  撤回占位不变。
- `team_tool_catalog`：闭合 Schema 拒绝新旧字段混用（如同时有 `to` 和 `mentions`）、拒绝 `to: []`、
  拒绝 `replyTo: null`。
- `builtin_tool_cli_output`：Agent Output 18 的 golden；17 及更早回执按原格式回放；`to` 的 ID 唯一、
  user 无 name 且排最后，这些校验照原逻辑迁移到新字段名。
- `builtin_tool_evidence_projection`：新旧回执都能投影出回复指向。
- `delivery_queue`：claim 估算和最终 `RUN_INPUT` 用同一序列化；省略空 `to` 后实际字节数与摘要一致。
- 迁移：扩展现有 migration owner，覆盖约束扩展、回滚和历史证据保留。

门禁：`cargo check --workspace --all-targets`、`cargo fmt --all -- --check`、`RUST_TEST_THREADS=2 pnpm test:rust:pr`、
`pnpm typecheck`、`pnpm test`、`pnpm docs:test`、`pnpm docs:check`。

### 7.2 关键负向测试

- 正文里有 `@爱丽丝`（行中间、不路由）时，`to` 里不应出现爱丽丝。
- `--public-only` 消息不应有 `to`；`--public-only --to-user` 只有 `[{"id":"user"}]`。
- 用户新起的消息（没有回复指向）不应有 `replyTo`；用户在界面上回复某条消息时，`replyTo` 等于那条消息的 ID。
- 旧 Run 的冻结输入里不应出现 `to` / `replyTo`；新 Run 里不应出现 `mentions` / `anchorMessageId`。

### 7.3 真实模型 Gate

改动涉及 `RUN_INPUT` 字段、模型可见工具输出和核心 Skill 文本，按
[上下文改动 Gate](../../development/evaluation.md#上下文改动-gate) 跑 12 个通用 Case（DEMO-101–112）：
同一固定 Judge、新旧产品各执行一次对照，单 campaign 最多两次，预算 14400 秒。通过标准沿用通用集现有标准，
重点看回复对象和唤醒对象是否判断正确。没有可用的冻结 Judge 配置时，记为 not_run，不用单元测试代替。

## 8. 不保证的边界

- 已有 Session 的对话记录里新旧格式并存，不为此补发说明或强制压缩。
- 外部工具如果直接解析 Agent Output 并依赖 `anchorMessageId` / `mentions`，需要按版本号切换；
  仓库内没有这样的消费者。

## 9. 二次确认

本文是 R1 提案，尚未确认。确认后，按第 2、3 节拆出 `model-context-change-message-to-reply.md`
（含完整前后对照，`confirmation_status: confirmed`），再开始实施。确认之前不改实现、Schema 或当前合同。

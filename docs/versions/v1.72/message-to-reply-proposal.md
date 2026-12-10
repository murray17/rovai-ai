---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: proposed
revision: 3
review_baseline: 5b020c7e9
last_updated: 2026-12-09
---

# 消息有效收件人与回复父消息改名 R3

**建议：`mentions` 不删，改名为 `to`；`anchorMessageId` 不删，改名为 `replyTo`。两者没有值时都省略。
`thread.read --reply-chain` 顶层回显的 `anchorMessageId` 和搜索结果里的 `anchorMessageId` 删除。**

只改模型看到的字段名和省略规则，数据库、UI、发送参数、投递和权限都不变。本提案确认后，
拆出正式的 `model-context-change-message-to-reply.md` 做二次确认，再实施。

## 1. 为什么改

### 1.1 `mentions` 的内容是"有效收件人"，名字却像"正文里 @ 了谁"

`mentions` 来自消息保存的有效收件人（`camp_content.rs` 的 `message_mentions`，注释写明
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
| `RUN_INPUT.messages[]`、`thread.read` 各条目 | Core 为这条消息保存的回复父消息（`reply_to_camp_message_id`） |
| `thread.read --reply-chain` 响应顶层 | 调用时传入的那条消息，即入参回显 |
| `agent_run.anchor_message_id`、发送回执、ContextManifest 证据 | 这一轮 Run 初始输入的最后一条（模型看不到） |

同一个 reply-chain 响应里，顶层和条目上的 `anchorMessageId` 含义不同。
[Steer 共享输入对照](model-context-change-steer-shared-input.md)也不得不专门说明
"它不是 Steer 目标 Run ID"。

条目上的字段本身要保留：Agent 发的消息会自动把回复父消息设为本轮初始输入的最后一条
（之后到达的 Steer 不改变它），这是模型重建"谁在回谁"的依据，reply-chain 读取也靠它组树。

## 2. 变更前

基线：public batch Formatter/Manifest 48（Run Facts 17、Delivery Profile 15），Transport/CLI 47，
Agent Output 17，IPC 3，Envelope 2，[Camp History v18](../../contracts/camp-history-v18.md)，
[Message Mentions v1](../../contracts/message-mentions-v1.md)，
[ContextManifest Evidence v46](../../contracts/context-manifest-evidence-v46.md)。

以下 `Sender` 是现行三种封闭形态，2、3 节共用，本次不改：

```ts
type Sender =
  | { senderType: "agent";  senderId: AgentId;  senderName: string | null }
  | { senderType: "user";   senderId: "user" }                 // 没有 senderName
  | { senderType: "system"; senderId: "system"; senderName: string | null };
type MessageMention = { id: AgentId; name: string } | { id: "user" };
```

### 2.1 `RUN_INPUT.messages[]`（公开 batch 普通消息，初始输入与 Steer 共用此结构）

```ts
Sender & {
  messageId: string; sequence: number;
  body: string;
  edited?: true;                     // 仅初始普通批次领取时，内容修订号 > 1 才出现；Steer 省略
  anchorMessageId?: string;          // 有回复父消息时出现
  quotes?: MessageQuote[];
  attachments?: { name: string; mediaType: string; path: string }[];
  mentions: MessageMention[];        // 必有；没有目标时为 []
  skills?: { name: string; path: string }[];
}
```

```json
{"messageId":"msg-104","sequence":104,"senderType":"agent","senderId":"agent_6","senderName":"爱丽丝","body":"请复现并回报版本号。","anchorMessageId":"msg-103","mentions":[{"id":"agent_7","name":"雾切响子"},{"id":"agent_8","name":"药师寺惠"}]}
{"messageId":"msg-105","sequence":105,"senderType":"agent","senderId":"agent_7","senderName":"雾切响子","body":"已复现，版本 0.5.22。","anchorMessageId":"msg-104","mentions":[]}
```

### 2.2 `thread.read` 普通条目（item / timeline / reply_chain 三种模式）

```ts
Sender & {
  messageId: string; sequence: number;
  anchorMessageId: string | null;    // 必有，没有时为 null
  createdAt: string; body: string; attachmentCount: number;
  quotes?: MessageQuote[];
  mentions: MessageMention[];        // 必有；没有目标时为 []
  // item 模式另有 attachments、attachmentsTruncated、attachmentOmittedCount
}
// 撤回占位：{ messageId, sequence, withdrawn: true, displayText: "Message withdrawn" }
```

reply_chain 响应顶层：

```ts
{ threadId: string; mode: "reply_chain";
  anchorMessageId: string;           // 入参 replyChain 的回显
  replyChainRootMessageId: string;
  direction: "before" | "after"; items: Item[]; nextCursor: number | null; hasMore: boolean }
```

### 2.3 `thread.search` / `history.search`

```ts
{ results: (Sender & {
    threadId: string; messageId: string; sequence: number;
    anchorMessageId: string | null;  // 必有
    createdAt: string; snippet: string;
    quotes?: MessageQuote[];
    threadTitle: string;             // 仅 history.search，必有
  })[];                              // thread.search 最多 20 条，history.search 最多 30 条
  truncated: boolean }
```

```json
{"results":[{"threadId":"rvcamp_…","messageId":"msg_123","sequence":1,"senderType":"agent","senderId":"agent_27","senderName":"Alice","anchorMessageId":null,"createdAt":"2026-01-01T00:00:00Z","snippet":"hello"}],"truncated":false}
```

### 2.4 模型可见的说明文字

`thread.read` 工具 description 中的一句：

> Normal items include mentions: Agent entries {id,name} are persisted effective targets; {id:"user"} marks a structured current User mention. Mentions do not indicate reading or execution; withdrawn items contain only a withdrawal marker.

`skills/cli-operations/references/camp-history.md`：

> Normal items include mentions: Agent {id,name} entries are saved effective recipients; {id:"user"} marks a structured current User mention. Withdrawn markers have no mentions. Mentions do not prove reading or execution.

## 3. 变更后

`Sender` 不变。`MessageMention` 改名为 `MessageRecipient`，结构不变：

```ts
type MessageRecipient = { id: AgentId; name: string } | { id: "user" };
```

### 3.1 `RUN_INPUT.messages[]`

```ts
Sender & {
  messageId: string; sequence: number;
  body: string;
  edited?: true;                     // 规则不变
  replyTo?: string;                  // 原 anchorMessageId，取值不变
  quotes?: MessageQuote[];
  attachments?: { name: string; mediaType: string; path: string }[];
  to?: MessageRecipient[];           // 原 mentions，非空时出现
  skills?: { name: string; path: string }[];
}
```

```json
{"messageId":"msg-104","sequence":104,"senderType":"agent","senderId":"agent_6","senderName":"爱丽丝","body":"请复现并回报版本号。","replyTo":"msg-103","to":[{"id":"agent_7","name":"雾切响子"},{"id":"agent_8","name":"药师寺惠"}]}
{"messageId":"msg-105","sequence":105,"senderType":"agent","senderId":"agent_7","senderName":"雾切响子","body":"已复现，版本 0.5.22。","replyTo":"msg-104"}
```

`to` 条目的来源、顺序、去重、名称解析、user 最后追加一次、不按当前接收者裁剪，都沿用
Message Mentions v1，只是字段改名，并且空数组改为省略。这修订了 Mentions v1"必有、空时为 `[]`"
这一条；[V1.72-D19](decisions.md#v1-72-d19) 的"共用一套投影、格式按冻结版本选择"不变。

### 3.2 `thread.read` 普通条目

```ts
Sender & {
  messageId: string; sequence: number;
  replyTo?: string;                  // 有回复父消息时出现
  createdAt: string; body: string; attachmentCount: number;
  quotes?: MessageQuote[];
  to?: MessageRecipient[];           // 非空时出现
  // item 模式附件字段不变；撤回占位不变
}
```

reply_chain 响应顶层删除 `anchorMessageId`，其余不变：

```ts
{ threadId: string; mode: "reply_chain"; replyChainRootMessageId: string;
  direction: "before" | "after"; items: Item[]; nextCursor: number | null; hasMore: boolean }
```

### 3.3 `thread.search` / `history.search`

结果条目删除 `anchorMessageId`，其余与 2.3 相同：

```json
{"results":[{"threadId":"rvcamp_…","messageId":"msg_123","sequence":1,"senderType":"agent","senderId":"agent_27","senderName":"Alice","createdAt":"2026-01-01T00:00:00Z","snippet":"hello"}],"truncated":false}
```

搜索只负责发现消息。要看命中消息所在的回复链，用命中项的两个 ID：
`rovai thread read --thread-id <threadId> --reply-chain <messageId>`。

### 3.4 说明文字（完整替换句）

`thread.read` description 中对应的一句替换为：

> Normal items may include to: effective Agent recipients as {id,name}, plus {id:"user"} when the User was mentioned; omitted when none. replyTo is the saved parent message ID. Neither indicates reading or execution; withdrawn items contain only a withdrawal marker.

`camp-history.md` 对应段落替换为：

> Normal items may include to: effective Agent recipients as {id,name}, plus {id:"user"} when the User was mentioned; omitted when none. replyTo is the saved parent message ID. Withdrawn markers have neither. Neither proves reading or execution.

同一文件"When the Thread is unknown"一段末尾补一句：

> To open a hit's reply chain, pass both IDs: `rovai thread read --thread-id <threadId> --reply-chain <messageId>`.

## 4. 明确不变

- 正文 `body` 逐字不变：不补 footer 收件人，read 不补默认 Lead 前缀，`@User` 等 token 规则不变。
- `to` 的语义和取值与原 `mentions` 完全相同，只改字段名和"空则省略"。不新增 `toUser` 之类的拆分字段。
- `replyTo` 的取值与原 `anchorMessageId` 完全相同，包括自动发送沿用本轮初始输入锚点、
  投递失败通知那种回复指向原消息的规则。
- 非 batch 输入（`CURRENT_INPUT`、`SHARED_THREAD`、单聊历史）没有这两个字段，不改。
- 撤回占位条目、`Sender`、`edited`、quotes、attachments、skills、分页、可见性、预算算法不变。
- 模型看不到的字段不改：数据库 `reply_to_camp_message_id`、`agent_run.anchor_message_id`、
  发送回执和事件里的 `anchorMessageId`、ContextManifest `run_input_evidence.anchorMessageId`、
  UI 的 `replyToThreadMessageId` 和 `around.anchorMessageId`。
- 发送参数 `--to`、`--to-user`、`--public-only`，发送成功输出，投递、通知和权限不变。
- Bootstrap、Charter、Native Binding 兼容摘要不变；不要求 Session 升级、重建、压缩或轮换 Binding。

## 5. 版本、迁移与恢复

| 轴 | 变更 |
| --- | --- |
| public batch Formatter / Manifest | 48 → 49；48 和 49 都配 Run Facts 17、Delivery Profile 15；非 batch 47 不变 |
| Transport / CLI Command | 47 → 48，能力标记 `builtin_cli.transport.v48`；IPC 3、Envelope 2 不变 |
| Agent Output | 17 → 18 |
| 合同文档 | Built-in Tool Transport v48、Camp History v19、Message Mentions v2（字段改名为 `to`，空则省略）、ContextManifest Evidence v47 |
| 数据库 | 一个增量迁移，把 Manifest、Profile 配对、RunInput 与附件授权的写入准入扩展到 49；不回写历史业务行、Manifest、payload 或回执 |

**冻结规则沿用 Evidence v46，按每次输入定版本，不按 Run：**

- 升级前已领取的公开 claim，即使还没物化，也按领取时冻结的 48 首次物化；已物化的重试复用原 Blob。
- 同一个旧 Run 上，升级后才首次物化的 Steer 独立使用 49。
- `context.rs` 的 `run_facts_schema_version` 现在用"最新 batch 版本"常量映射到 Facts 17，
  常量改成 49 后要显式写成 `48 | 49 => 17`，否则 48 会落到旧分支。

**CLI 与 Core 配套：** 沿用每次 Agent Output 升级都同步升级 Transport 的做法（v46 对应 Agent Output 16，
v47 对应 17）。CLI 与 Core 同包发布。走上下文文件的 Runtime，CLI 发 IPC 前比对文件里的 Transport 版本，
不一致时返回现有的 `builtin_tool.cli_error`。Hermes 的原生会话请求不带 Transport 版本，靠固定安装入口
`~/.local/bin/rovai` 指向同包 CLI，App 更新即换成新 CLI，不另加版本检查。Codex/ACP 的 Host 兼容摘要
包含 Transport 版本，所以升级后 Host 会被替换一次，并恢复原 Native Session，和以往每次升级 Transport 一样；
这与 Native Binding 兼容摘要无关，后者不变。

**工具回执与证据：**

- 当前封闭 Schema 只接受新格式。同一请求的重试按首发回执原样回放，旧成功回执按其原 Schema 校验后回放。
  `thread.read` 回执由此有三代（addressing / mentions / to），原来的 `legacy: bool` 改成按代区分；
  搜索回执在现有几代之外多一代（带 `anchorMessageId` 的 sender 版）。
- `builtin_tool_evidence_projection.rs` 的内部证据键名不变：read 条目的父消息从 `replyTo`（新）
  或 `anchorMessageId`（旧）取值。新的 reply-chain 顶层和搜索结果没有这个字段，证据里就不记录。
  已归档的证据不改写。
- 接受一处损失：入参证据只保留请求摘要，不保留 `replyChain` 原值，所以新 reply-chain 读取的测量导出里，
  `anchorMessageId` 会从实际 ID 变成 `null`。测量脚本照常运行，不改；需要时可用 `replyChainRootMessageId`
  和条目的 `replyTo` 还原回复链。

**对现有用户：** UI、通知、渠道、导出都没有可见变化；只有 Agent 在新输入里看到的字段名变了。

## 6. 与投递失败通知 R4 的关系

[投递失败通知恢复唤醒并隐藏 R4](model-context-change-hidden-delivery-failure-notice.md)已合入 main（PR #1265），
没有改变本方案涉及的任何版本轴。它的对照用了 `anchorMessageId` 和 `mentions`，与本方案没有语义冲突。

R4 让回复父消息多了一条取值规则：本轮最后一条输入是通知时，A 的回复指向通知对应的原消息，
原消息已删除时不带父消息（`message_delivery.rs` 的 `resolve_public_reply_anchor`）。本方案只改字段名，
这条规则照旧，新格式下表现为 `replyTo` 是原消息 ID 或省略。

本方案实施时，把通知相关测试里的字段名改成新名。R4 已确认的 v48 对照保持原样；
通知在 v49 下的样例记在本方案的正式对照里：

```json
{"messageId":"<通知 ID>","sequence":3,"senderType":"system","senderId":"system","senderName":null,"body":"Message #2 to Bob failed (runtime_quota_exceeded). No automatic retry is scheduled.","replyTo":"<原消息 ID>","to":[{"id":"agent_1","name":"Alice"}]}
```

通知自身的其他行为（A 的后续回复指回原消息、read/search 隐藏通知）由 R4 自己的测试负责，本方案只改这些测试里的字段名。

## 7. 验证

### 7.1 确定性测试

扩展现有测试，不新建夹具体系：

- `context`：49 格式的 `replyTo` / `to` 出现与省略；footer 收件人、默认 Lead、`@所有队员` 快照、多目标顺序、
  user 排最后；48 已领取未物化的 claim 按 48 物化；旧 Run 上新物化的 Steer 用 49；48 已冻结输入回放的字节和摘要不变；
  48、49 都映射到 Facts 17。
- `camp_history`：三种读取模式的条目字段；reply-chain 顶层不再含 `anchorMessageId`；两种搜索都不含该字段；
  撤回占位不变。
- `team_tool_catalog`：闭合 Schema 拒绝新旧字段混用（如同时有 `to` 和 `mentions`）、拒绝 `to: []`、
  拒绝 `replyTo: null`。
- `builtin_tool_cli_output`：Agent Output 18 的 golden；新增一代 v18 形状的 read / 搜索回放用例（含空结果）；
  现有旧格式回放测试保留；`to` 的 ID 唯一、user 无 name 且排最后，这些校验照原逻辑迁移到新字段名。
- `builtin_tool_evidence_projection`：新旧 read 回执都能投影出父消息。
- `delivery_queue`：claim 估算和最终 `RUN_INPUT` 用同一序列化；省略空 `to` 后实际字节数与摘要一致。
- 迁移：扩展现有 migration owner，覆盖写入准入扩展、回滚和历史证据保留。
- `scripts/smoke-builtin-cli.mjs`：先把两条已过时的 Send help 断言（`--to schedules concrete continuing work`、
  `Add --steer to --to only when new information`）同步成 `camp_message_send_teaching.rs` 的现行文案，
  否则脚本在 help 步骤就退出；再把两处 `.mentions` 断言（Agent 收件人、User 提醒）改成 `.to`。

门禁：`cargo check --workspace --all-targets`、`cargo fmt --all -- --check`、`RUST_TEST_THREADS=2 pnpm test:rust:pr`、
`pnpm typecheck`、`pnpm test`、`pnpm smoke:builtin-cli`、`pnpm docs:test`、`pnpm docs:check`。

### 7.2 关键负向测试

- 正文里有 `@爱丽丝`（行中间、不路由）时，`to` 里不应出现爱丽丝。
- `--public-only` 消息不应有 Agent 收件人；`--public-only --to-user`，或 `--public-only` 加行首有效的 `@User`，
  都只有 `to: [{"id":"user"}]`。
- 用户新起的消息（没有回复父消息）不应有 `replyTo`；用户在界面上回复某条消息时，`replyTo` 等于那条消息的 ID。
- 49 的输入和 Agent Output 18 里不应出现 `mentions` / `anchorMessageId`；48 冻结输入里不应出现 `to` / `replyTo`。

### 7.3 真实模型 Gate

改动涉及 `RUN_INPUT` 字段、模型可见工具输出和 `cli-operations` 文本，按
[上下文改动 Gate](../../development/evaluation.md#上下文改动-gate) 跑通用集 DEMO-101–112：
Suite 2.15.0、评分 2.10.0；按该流程冻结 Judge 和两侧 Runtime/模型配置，冻结内容写进实施记录；
单 campaign 最多两次，预算 14400 秒。
通过标准沿用通用集现有标准。不为新旧格式切换另建专项 Case：切换对每个 Session 只发生一次，
字段含义由 7.1 的确定性测试覆盖。没有可用的冻结 Judge 配置时，记为 not_run，不用单元测试代替。

## 8. 不保证的边界

- 已有 Session 的对话记录里会同时出现新旧格式，不为此补发说明或强制压缩。
- 字段变短后，批次字节预算临界处可能多选入一条消息，这一轮的回复父消息也会随之变成新的最后一条。
  这是预算算法的正常结果，接受，不单独加测试。
- 外部工具如果直接解析 Agent Output 并依赖 `anchorMessageId` / `mentions`，需要按 Transport 版本切换；
  仓库内的消费者（CLI smoke、测量脚本）已在 5、7 节处理。

## 9. 评审处理

### R1 评审处理

| 意见 | 处理 |
| --- | --- |
| CLI/Core 配套版本 | 采纳。按惯例写定 Transport 48、Agent Output 18，并说明 Host 替换（§5） |
| 前后对照不完整 | 采纳。补 `edited`、三种 Sender、搜索完整形状（§2、§3） |
| 按每次输入定 48/49、Facts 映射 | 采纳。照 Evidence v46 现有规则写明，补 Facts 映射的实现注意点（§5） |
| 回执、证据、测量的边界 | 采纳，按最简处理：证据键名不变、新结果缺字段就不记，测量脚本不改（§5） |
| 文案"有效收件人""回复父消息" | 采纳（§1、§3.4） |
| CLI smoke 消费 `.mentions` | 采纳（§7.1） |
| 跨 Thread 从搜索进回复链 | 采纳，补命令和 Skill 一句（§3.3、§3.4） |
| 通知 R4 | 采纳，补 v49 样例；R4 自身行为不纳入本方案验收（§6） |
| 为新旧格式切换另建 Gate 专项 Case | 不采纳。切换每个 Session 只发生一次，确定性测试已覆盖字段含义（§7.3） |
| 预算临界处 48/49 对照测试 | 不采纳。接受这个结果，写进不保证的边界（§8） |
| Hermes 单列 CLI/Core 配套验收 | 不采纳。本方案不改 Hermes 的请求路径，输出投影和其他 Runtime 是同一份代码；配套靠同包发布（§5，R3 修正了描述） |

### R2 评审处理

| 意见 | 处理 |
| --- | --- |
| 版本拒绝和 Hermes 配套写错 | 采纳。改为：上下文文件路径在发 IPC 前比对版本、失败走 `builtin_tool.cli_error`；Hermes 靠固定入口指向同包 CLI（§5） |
| smoke 在 help 步骤就退出 | 采纳。先同步两条过时的 help 断言，再迁 `.mentions`（§7.1） |
| 删顶层回显后，测量导出丢查询锚点 | 采纳为"接受损失并注明"，不为此改入参证据投影（§5） |
| `edited` 只在初始普通批次生成 | 采纳（§2.1、§3.1） |
| 写定 Gate 版本 | 采纳。DEMO-101–112、Suite 2.15.0、评分 2.10.0（§7.3） |
| §6 以合入后的 R4 为准 | R2 之后已更新（`d7c5f9bcb`） |

## 10. 二次确认

本文是 R3 提案，尚未确认。确认后，按第 2、3 节拆出 `model-context-change-message-to-reply.md`
（含完整前后对照，`confirmation_status: confirmed`），再开始实施。确认之前不改实现、Schema 或当前合同。

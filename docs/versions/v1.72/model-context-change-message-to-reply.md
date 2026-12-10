---
document_type: model-context-change
version: v1.72
change_id: message-to-reply
revision: 2
confirmation_status: confirmed
confirmed_revision: 2
confirmed_by: User
confirmed_at: 2026-12-10T08:12:12Z
implementation_status: implemented
review_baseline: 5b020c7e9
last_updated: 2026-12-10
---

# 消息有效收件人与回复父消息的模型上下文对照 R2

对应 [R3 提案](message-to-reply-proposal.md)。基线 `5b020c7e9` 已包含
[投递失败通知 R4](model-context-change-hidden-delivery-failure-notice.md)。

## 共用结构

以下类型描述两个版本的 JSON 对象，问号表示键可以省略。正常历史条目、发送者变体和撤回占位采用封闭结构。

```ts
type Sender =
  | { senderType: "agent"; senderId: string; senderName: string | null }
  | { senderType: "user"; senderId: "user" }
  | { senderType: "system"; senderId: "system"; senderName: string | null };

type MessageRecipient =
  | { id: AgentId; name: string }
  | { id: "user"; name?: never };
type ModelQuote = { kind: "message_excerpt"; text: string };
type MessageKey = { messageId: string; sequence: number };
type RunInputFields = Sender & MessageKey & {
  body: string;
  edited?: true;
  quotes?: ModelQuote[];
  attachments?: { name: string; mediaType: string; path: string }[];
  skills?: { name: string; path: string }[];
};

type ReadFields = Sender & MessageKey & {
  body: string;
  createdAt: string;
  attachmentCount: number;
  quotes?: ModelQuote[];
};
type ReadAttachment = {
  attachmentId: string;
  name: string;
  kind: string;
  fileCount: number | null;
  mediaType: string | null;
  byteSize: number | null;
  path?: string;
};
type ItemAttachments = {
  attachments: ReadAttachment[];
  attachmentsTruncated: boolean;
  attachmentOmittedCount: number;
};
type Withdrawn = MessageKey & {
  withdrawn: true;
  displayText: "Message withdrawn";
};
type ReadItem<T> = { threadId: string; mode: "item"; items: [(T & ItemAttachments) | Withdrawn] };
type ReadPage<T> = {
  threadId: string;
  direction: "before" | "after";
  items: (T | Withdrawn)[];
  nextCursor: number | null;
  hasMore: boolean;
};

type SearchFields = Sender & MessageKey & {
  threadId: string;
  createdAt: string;
  snippet: string;
  quotes?: ModelQuote[];
};
type SearchResponse<T> = { results: T[]; truncated: boolean };
```

- `sequence` 为正整数。历史输出的 `createdAt` 沿用现有日期格式，附件数量及非空的字节数为非负整数。
- 初始普通批次领取时，只有内容修订号大于 1 才写入 `edited: true`。Steer 省略 `edited`。
  `quotes`、输入附件和 Skill 链接在有内容时才写入。
- `thread.read` 的 item 模式返回一个元素。正常 item 必须含三个附件字段，`attachments` 最多十项，
  `path` 只在解析可用路径时提供。timeline 和 reply-chain 最多一百项。撤回条目使用单独的 `Withdrawn` 结构。
- `thread.search` 最多二十条，`history.search` 最多三十条。后者的每个结果必有 `threadTitle`。
  `snippet` 最多 200 个字符，`truncated` 按结果数和响应大小预算计算。
- Agent 收件人使用 Core 保存的有效目标，保留顺序并按 canonical Agent ID 去重。名称解析沿用现有规则，
  历史目标可以来自已离开成员。结构化当前 User 提及追加一次 `{"id":"user"}`，位于 Agent 项之后。
  普通正文、代码和引用中的字面 `@` 不生成收件人项。正常 read 的数组最多十七项。

## 变更前

```ts
type RunInput48 = {
  messages: (RunInputFields & { anchorMessageId?: string; mentions: MessageRecipient[] })[];
};
type ReadMessage17 = ReadFields & { anchorMessageId: string | null; mentions: MessageRecipient[] };
type ThreadRead17 =
  | ReadItem<ReadMessage17>
  | (ReadPage<ReadMessage17> & { mode: "timeline" })
  | (ReadPage<ReadMessage17> & {
      mode: "reply_chain";
      anchorMessageId: string;
      replyChainRootMessageId: string;
    });
type SearchHit17 = SearchFields & { anchorMessageId: string | null };
type ThreadSearch17 = SearchResponse<SearchHit17>;
type HistorySearch17 = SearchResponse<SearchHit17 & { threadTitle: string }>;
```

`RUN_INPUT` 与正常 read 的 `mentions` 必填，无目标时为 `[]`。条目上的 `anchorMessageId` 来自保存的
回复父消息。公开批次省略没有父消息的键，read 和 search 必填并用 `null` 表示没有父消息。
reply-chain 响应顶层的 `anchorMessageId` 回显本次调用的 `replyChain`。

### `thread.read` 工具说明

```text
Read published messages from one public Thread using its live state, including an explicit historical Thread. Target membership is not a read permission. Default: newest 20 messages; limit 1-100. before N reads sequence < N; after N reads sequence > N, oldest first. Both return ascending order. before and after are mutually exclusive. after 0 starts at the oldest visible message. While hasMore, pass nextCursor with the same flag. Use messageId for one message or replyChain for a reply chain. messageId cannot combine with replyChain, before, after or limit. Normal items include mentions: Agent entries {id,name} are persisted effective targets; {id:"user"} marks a structured current User mention. Mentions do not indicate reading or execution; withdrawn items contain only a withdrawal marker. IDs and cursors never bypass visibility.
```

### CLI Skill

```text
Normal items include mentions: Agent {id,name} entries are saved effective recipients; {id:"user"} marks a structured current User mention. Withdrawn markers have no mentions. Mentions do not prove reading or execution.

When the Thread is unknown, use history search to obtain threadId and messageId, then read that pair. Once the Thread is known, search there if needed. A message ID alone does not search across Threads.
```

## 变更后

```ts
type NonEmpty<T> = [T, ...T[]];
type RunInput49 = {
  messages: (RunInputFields & { replyTo?: string; to?: NonEmpty<MessageRecipient> })[];
};
type ReadMessage18 = ReadFields & { replyTo?: string; to?: NonEmpty<MessageRecipient> };
type ThreadRead18 =
  | ReadItem<ReadMessage18>
  | (ReadPage<ReadMessage18> & { mode: "timeline" })
  | (ReadPage<ReadMessage18> & { mode: "reply_chain"; replyChainRootMessageId: string });
type ThreadSearch18 = SearchResponse<SearchFields>;
type HistorySearch18 = SearchResponse<SearchFields & { threadTitle: string }>;
```

公开批次与普通 read 从原有来源生成 `to` 和 `replyTo`。无收件人时省略 `to`，无父消息时省略
`replyTo`。撤回占位继续使用 `Withdrawn`。reply-chain 顶层移除调用回显，search 结果条目移除父消息字段。
跨 Thread 从搜索命中项读取回复链，使用该项的 `threadId` 和 `messageId`。

普通公开 Run 的回复父消息从初始 Run 锚点解析。ContextManifest 的输入证据锚点记录当次输入末条，
后续 Steer 各自记录。若初始 Run 锚点是隐藏通知，Send 回执记录仍可读的原消息 ID，原消息不可用时为
`null`。实际消息的 `replyTo` 分别为原消息 ID 或省略。

例如，通知单独唤醒原发送者时，v49 的完整 `RUN_INPUT` 为：

```json
{
  "messages": [
    {
      "messageId": "<通知 ID>",
      "sequence": 3,
      "senderType": "system",
      "senderId": "system",
      "senderName": null,
      "body": "Message #2 to Bob failed (runtime_quota_exceeded). No automatic retry is scheduled.",
      "replyTo": "<原消息 ID>",
      "to": [{"id": "agent_1", "name": "Alice"}]
    }
  ]
}
```

### `thread.read` 工具说明

```text
Read published messages from one public Thread using its live state, including an explicit historical Thread. Target membership is not a read permission. Default: newest 20 messages; limit 1-100. before N reads sequence < N; after N reads sequence > N, oldest first. Both return ascending order. before and after are mutually exclusive. after 0 starts at the oldest visible message. While hasMore, pass nextCursor with the same flag. Use messageId for one message or replyChain for a reply chain. messageId cannot combine with replyChain, before, after or limit. Items may include to (recipients; {id:"user"} is the User) and replyTo (parent message ID); neither proves reading or action. IDs and cursors never bypass visibility.
```

### CLI Skill

删除 [camp-history.md](../../../skills/cli-operations/references/camp-history.md) 中以 `Normal items include mentions` 开头的段落。
相邻的历史搜索段落保留全文：

```text
When the Thread is unknown, use history search to obtain threadId and messageId, then read that pair. Once the Thread is known, search there if needed. A message ID alone does not search across Threads.
```

## 明确不变

- Bootstrap、Charter、Native Binding 兼容摘要、其他 Dynamic Context 区段及非 batch 输入沿用当前合同。
  正文、默认收件人前缀、发送者、编辑标记、引用、附件、Skill 链接与撤回占位沿用各入口的现有投影。
- 消息选择、读取授权、排序、分页和预算算法沿用当前规则。实际序列化变短时，临界批次可能多选入一条消息，
  该 Run 的初始输入锚点也随之改变。搜索响应在大小预算临界处同样以当前 JSON 长度判断裁剪。
- Send 参数、成功输出、投递资格、通知、存储回复关系、桌面/UI 会话数据、渠道和会话导出沿用当前合同。
  已合入的 R4 两条回复发表路径与公开隐藏规则继续由 [Message Delivery v25](../../contracts/message-delivery-v25.md) 定义。
- `agent_run.anchor_message_id`、ContextManifest 输入证据和 Send 回执各自沿用现有含义。工具证据先验原始
  摘要。正常 read 条目的父消息继续写到原证据键 `anchorMessageId`，取当前的 `replyTo` 或历史的
  `anchorMessageId`。Send 继续提供自己的回执父消息。
- 新 reply-chain 顶层及 search 命中项移除原字段后，新证据省略对应的结果字段。入参证据保留已投影的
  查询参数和摘要，未保存 `replyChain` 原值。新测量导出保留链根和返回消息 ID，查询锚点序列化为 `null`。
  逐条父消息 ID 由原始 read 结果提供，测量脚本继续沿用当前投影。旧归档证据原样保留。

## 版本、迁移与恢复

| 轴 | 基线 | 候选 |
| --- | --- | --- |
| 公开初始输入与 Steer | Formatter 48 / Manifest 48 / Facts 17 / Profile 15 | Formatter 49 / Manifest 49 / Facts 17 / Profile 15 |
| 非 batch | Formatter 47 / Manifest 47 / Facts 16 / Profile 16 | 同基线 |
| Built-in Tool | Transport 47 / CLI 47 / Agent Output 17 / IPC 3 / Envelope 2 | Transport 48 / CLI 48 / Agent Output 18 / IPC 3 / Envelope 2 |
| Runtime capability | `builtin_cli.transport.v47` | `builtin_cli.transport.v48` |
| 当前合同文档 | ContextManifest Evidence v46 / Camp History v18 / Message Mentions v1 / Built-in Tool Transport v47 | ContextManifest Evidence v47 / Camp History v19 / Message Mentions v2 / Built-in Tool Transport v48 |
| 存储 | Migration 243 / projection schema 193 | Migration 244 / projection schema 194 |

- 迁移扩展 Manifest 与 Profile 配对、RunInput、初始与 Steer 的写入准入及附件授权约束。历史行、冻结
  Manifest、原 Blob 及回执按各自格式保留。迁移失败通过原事务回滚。
- 已领取的 v48 初始 claim 按冻结的行与 claim JSON 首次物化。已物化的初始输入或 Steer 重试复用
  原冻结内容。升级后首次物化的 Steer 采用 v49，包括目标 Run 的初始输入为 v48 的情况。版本准入
  和 Facts 映射同时识别 48 与 49。
- 当前 read/search 结果用 v18 闭合 Schema。活动 lease 的同一请求仍复用首发结果。归档读取采用原有的
  兼容校验，保留 `addressing`、旧作者形态、`mentions` 与旧 `searchIncomplete` 分支，并接受
  此次退役的 v17 read/search 形状。历史数据按记录的形状保留。
- CLI 与 Core 同包发布。普通文件上下文在 IPC 派发前比对版本，失配使用 `builtin_tool.cli_error`。
  Hermes 沿用同包 CLI 的固定安装入口。包括 Transport 的 Host 兼容摘要随版本更新，原生会话按既有
  Binding 规则恢复。

## 验证

- 按 R3 既定范围扩展现有 context、history、catalog、CLI output 与 evidence 夹具。检查 `to` / `replyTo`
  的存在与省略、排序、User 项与闭合 Schema。保留现有历史回放，核对 v17 回放和 v18 当前结果。
- 验证 v48 未物化 claim、已冻结输入重试、旧 Run 接受新 v49 Steer。验证初始与 Steer 的 Facts/Profile
  配对、附件准入、迁移回滚，以及选批时计量与实际输入一致。R4 夹具沿用现有通知资格与可见性断言，
  更新当次输入的字段名。
- 负向检查覆盖无寻址的字面 `@`、`--public-only` 与结构化 User 提及、`to: []`、`replyTo: null`、
  字段混用、无父消息、撤回条目及新搜索无父消息字段。CLI smoke 先同步两条 Send help 的基线断言，
  然后迁移两条 read 的收件人断言。
- 执行 `cargo check --workspace --all-targets`、`cargo fmt --all -- --check`、
  `RUST_TEST_THREADS=2 pnpm test:rust:pr`、`pnpm typecheck`、`pnpm test`、`pnpm smoke:builtin-cli`、
  `pnpm docs:test`、`pnpm docs:check`。真实 Runtime 在隔离环境中按开发流程验收。
- [通用 Gate](../../development/evaluation.md#上下文改动-gate) 使用
  [Suite 2.15.0](../../../qualification/context-regression/suite.json) 的 DEMO-101 至 DEMO-112、
  `generic-task-quality@2.10.0` 和既有通过标准。冻结基线 `5b020c7e9`、实现候选、两侧相同的队员
  Runtime/模型配置及固定 Judge。每侧每例一次，每次 campaign 预算 14,400 秒，最多保留两次尝试。
  缺少可验证的固定 Judge 时，正式 Gate 记录 `not_run`，与确定性结果分别留证。

## 二次确认

User 收到本说明 R2 后，在 Thread 第 11 条消息回复「那你开始wt执行吧」
（消息 ID `4c67cbb5-9ae9-442d-af55-fa7b2f319baf`），确认在原 worktree 实施 R2。

## 实施结果

公开初始输入和 Steer 使用 Formatter／Manifest 49，历史工具使用 Agent Output 18。CLI 与 Core
配套使用 Transport 48。迁移 244 将数据库投影 schema 从 193 升至 194。

`pnpm test:rust:pr` 通过 497 项。`cargo check --workspace --all-targets`、`cargo fmt --all -- --check`、
`pnpm typecheck`、`pnpm test`、`pnpm docs:test` 和 `pnpm docs:check` 通过。

专项 Rust 测试通过 13 项，覆盖迁移失败回滚、领取后尚未物化的 v48 输入、旧 Run 接收 v49 Steer、
冻结内容重读和投递失败通知。相关测试还检查了历史查询的读取范围、分叉后保留的收件人以及搜索条目的字段。
CLI DTO 和内部证据的测试分别校验新输出、v17 回执重放及父消息证据。

隔离自动验收以 Codex CLI 0.173.0 运行 `pnpm smoke:builtin-cli`，29 项操作均有执行证据。
验收先显式刷新安装能力快照，检查 Transport 48，随后验证历史收件人读取、新旧 lease 隔离及
同一 Native Session 恢复。其余 Runtime 本轮未执行这项 smoke。

正式通用 Gate 为 `not_run`。本环境未配置具备可追溯固定快照的 Judge，未启动 DEMO-101 至 DEMO-112 的正式对照。

---
document_type: model-context-change
version: v1.72
change_id: channel-group-guests
revision: 2
proposal_revision: 6
confirmation_status: confirmed
confirmed_by: User
confirmed_revision: 2
confirmed_at: 2026-12-14
confirmation_message_id: 0b670812-267b-4eec-9c00-77d0c4c9b9a0
authority: confirmed-model-input-change-statement
implementation_status: in_progress
review_baseline: e4f0d1ec9a0e65201b647c333f3c8b33461360f2
last_updated: 2026-12-16
---

# 飞书和 Lark 群成员的模型身份 R2

对应群成员申请 R6 和[实施方案](channel-group-guests-implementation.md)。每条已发布消息分别标明作者，让队员能在混合输入中区分 Owner 和群成员。R2 明确按群授权、姓名读取与冻结时机，以及申请移除、跨话题、归档删除后的可见性。模型字段只表达消息来源。

## 变更前

[Message Senders v1](../../contracts/message-senders-v1.md) 的发送者投影适用于下表中的普通消息。基线只接收渠道 Owner。若直接开放群成员入口，现有 [SenderNames::project](../../../crates/rovai-core/src/message_sender.rs) 会把所有 `external_principal` 都标成 `user/user`。

| 输入或工具 | 投影位置 |
| --- | --- |
| 公开批次初始输入、Steer | `RUN_INPUT.messages[]` |
| 公开历史 | `SHARED_THREAD` 中实际入选的普通消息，包括来源消息、引用闭包及最近消息 |
| `thread.read` | timeline、item、reply_chain 的普通条目 |
| `thread.search`、`history.search` | 各自的 `results[]` |

以下类型列出**完整身份字段**。共用投影把 Sender 字段平铺在原消息对象上。非批次 direct 的 `CURRENT_INPUT.source` 是独立对象，由 [project_direct_current_input_source](../../../crates/rovai-core/src/context.rs) 构造。所有列出的键均必填，每个变体只允许自己的键。

```ts
type SenderBefore =
  | { senderType: "user"; senderId: "user" }
  | { senderType: "agent"; senderId: string; senderName: string | null }
  | { senderType: "system"; senderId: "system"; senderName: string | null };

type DirectSourceBefore =
  | { type: "user" }
  | { type: "external_principal"; provider: string; displayName: string };
```

本地用户和渠道 Owner 的共用投影均省略 `senderName`。队员沿用作者 ID，姓名取保留的 Profile，缺失时为 null。系统名称目前为 null。direct 的本地用户只有 type，渠道 Owner 另带非空渠道名和显示名。

## 变更后

共用投影和 direct 各增加一种形态。其余变体沿用上文。以飞书群成员林晓为例，共用入口得到 `{"senderType":"channel_member","senderId":"p_17","senderName":"林晓"}`，direct 得到 `{"type":"channel_member","provider":"feishu","displayName":"林晓"}`。

```ts
type SenderAfter =
  | SenderBefore
  | { senderType: "channel_member"; senderId: string; senderName: string };

type DirectSourceAfter =
  | DirectSourceBefore
  | { type: "channel_member"; provider: "feishu" | "lark"; displayName: string };
```

- 群成员的三个键均为非空字符串，姓名不能为 null 或省略。共用投影不增加 provider，direct 不增加 senderId。示例中的 `p_17` 表示 Core 创建的不透明 Principal ID，不限定 ID 的文本前缀。
- 对每条 `external_principal` 消息，从保存的作者 ID 和所属渠道的主体记录区分已核验的 Owner 与群成员。Owner 仍走原分支。群成员按同一渠道、租户和已核验的 `union_id` 归并，跨 Bot、跨话题、同租户跨群使用同一内部 ID。授权仍按群隔离。不同人的同名、缺名不能合并。身份冲突在准入前拒绝，不能降级成 Owner。
- 作者类别不查询当前授权，也不依赖发卡 App、姓名、当前绑定或最近发言人。`approved` 改为 `removed`、换绑或重新申请都不重写历史作者。删除话题按原有读取边界处理，不能从申请或聚合重建历史。
- 发申请卡的 send 尝试才可分页取名，重试可再读。成功投递结算时保存显示名，读取失败、未找到或空白均用「群成员」。入站、卡片回调、模型组装和历史工具不向平台查名。后续申请卡可能刷新同一 Principal 的显示名。正常消息不能用占位名覆盖已保存的姓名。
- 公开初始批次在领取时取名，Steer 在首次物化时取名。选中的公开历史及新工具读取使用该次投影时的名字。仅为需要的作者查本地数据，同一投影复用结果，预算与最终序列化共用该值。已冻结的输入、投递和工具回执保留当时的字节，不因改名重算。
- [工具输出 Schema](../../../crates/rovai-core/src/team_tool_catalog.rs) 为三个读取工具的普通消息新增封闭变体。`senderId` 取主体 ID，不能写成常量 `"channel_member"`。拒绝缺键、空名、与 `authorType/authorId` 混用、给 user 增加姓名。撤回占位不含 sender 字段。

下面的 `RUN_INPUT` 包含同一批次的 Owner 和群成员各一条消息。两条消息均无回复、引用、附件、Skill、编辑标记或跨会话来源。

```json
{
  "messages": [
    {"messageId":"m1","sequence":1,"senderType":"user","senderId":"user","body":"先看测试。","to":[{"id":"agent_1","name":"洛可"}]},
    {"messageId":"m2","sequence":2,"senderType":"channel_member","senderId":"p_17","senderName":"林晓","body":"请查失败原因。","to":[{"id":"agent_1","name":"洛可"}]}
  ]
}
```

### 进入模型的条件

申请、按钮、授权名单、`held_json` 和传输聚合不作为模型输入或历史消息来源。申请中的每条消息要经原绑定准入并发布，才按现有选择规则进入对应会话。批准 A 和 B 两个话题的同一份申请，不会合并两边的输入。归档或删除 A 后再批准，只保留 B 的有效消息。已获授权的后续消息仍须通过原会话准入。

拒绝、冷却、过期、未绑定、外租户或身份不成立时，不为该输入创建 ThreadMessage、Delivery 或 Run。七天内仍保留的传输数据不得通过模型投影、读取或搜索暴露。移除授权不撤回已排队的工作。

## 明确不变

- 本地用户、渠道 Owner、钉钉、队员、系统和一对一专用结构保持。A2A 作者仍是发信队员。正文、引用及引用作者、附件、Skill、`to`、`replyTo`、`fromThread`、时间、片段、撤回占位和分页按各入口原合同。空收件人及无回复父消息时继续省略相应字段。
- 不向模型新增平台的 open_id、union_id、user_id、租户、群、App、外部消息 ID 或回调凭据。模型字段不参与认证、寻址、权限判断或卡片处理。`--to-user` 仅指 Owner。提问人的提醒由渠道投递生成，模型不增加发给群成员的命令。
- [Bootstrap、Charter 和原生绑定兼容输入](../../../crates/rovai-core/src/context_contract.rs)保持。无新增提示词、区段或顺序变化。Run Facts、FIFO、可见范围、选择、截断和预算算法不变。新增字段计入现有真实字节预算和完整摘要，临界时能容纳的消息可能减少。相同内容且无群成员时，发送者投影保持逐字节一致。

## 版本、迁移与恢复

| 版本轴 | 基线 | 新输入或新调用 |
| --- | --- | --- |
| 公开初始和首次物化的 Steer，Formatter / Manifest / Facts / Profile | 50 / 50 / 17 / 15 | 52 / 52 / 17 / 15 |
| 非批次，Formatter / Manifest / Facts / Profile | 47 / 47 / 16 / 16 | 51 / 51 / 16 / 16 |
| [Message Senders](../../contracts/message-senders-v1.md) / [Camp History](../../contracts/camp-history-v20.md) / [ContextManifest Evidence](../../contracts/context-manifest-evidence-v48.md) | 1 / 20 / 48 | 2 / 21 / 49 |
| [Agent Output](../../../crates/rovai-core/src/builtin_tool_transport.rs) | 19 | 20 |
| [Transport / CLI / IPC / Envelope](../../contracts/builtin-tool-transport-v49.md) | 49 / 49 / 3 / 2 | 49 / 49 / 3 / 2 |

运输、工具入参和能力 `builtin_cli.transport.v49` 不变。新输出合同与旧回放 Schema 分开。本工作树采用 Migration 246、projection schema 196，扩展 Formatter、Manifest、Facts、投递证据及数据库约束的合法配对。明确保留旧公开 50 与非批次 47 的解析和写入条件，禁止跨版本混配。并行变更占号时顺延并记录实际版本，语义变更另行确认。

已有作者、绑定、摘要和原始 Blob 不回填，不重建 Session。升级前已领取的公开批次按冻结版本首次物化。已物化的输入、Steer、重试和同一工具调用的重放使用原字节、原摘要和对应版本。升级后新领取的公开批次和首次物化的 Steer 使用新版，包括旧 Run 上的新 Steer。非批次新输入和新工具调用同理。迁移失败整体回滚。

## 验证

按[测试准入规则](../../development/testing.md#rust-测试准入与退役门槛)优先扩展现有测试。以下是实施后的验收计划。

1. 在隔离数据库运行 `cargo test --locked -p rovai-core --lib --features slow-tests -- channel:: context:: camp_history:: builtin_tool_cli_output::`。逐入口对照 Owner、同名不同人、缺名、同人跨 Bot、飞书与 Lark 隔离、混合初始批次和插话。校验 direct 的两个渠道值、三个工具的封闭输出和反例。
2. 验证跨话题同一卡、批准前不可见、拒绝和过期后搜不到、删 A 留 B、移除后历史作者不变。新申请改名后，新的搜索可更新姓名，旧输入和回执的摘要必须保持。核对平台 ID 不泄露、不同输入版本的预算边界、旧 claim 恢复和 Session 续用。
3. 运行 `pnpm test:rust:pr`、`pnpm typecheck`、`pnpm docs:check`。飞书和 Lark 的真实租户证据分别记录。
4. 按[模型评测流程](../../development/evaluation.md#上下文改动-gate)冻结 [Suite 2.15.0](../../../qualification/context-regression/suite.json) 的 DEMO-101 至 DEMO-112 和评分 `generic-task-quality@2.10.0`。基线取页首提交，候选取实施后的冻结构建。两侧同组三名队员、同 Runtime、模型、权限和固定 Judge，每侧每例一次。每次 campaign 14,400 秒，最多并行两例，Judge 2,400 秒，最多两次尝试。专项测试与正式 Gate 都通过、没有新增回归且证据完整才算通过，缺失证据单列。

## 工作树验证

2026-12-16 同步 v0.5.25 时，选文批注已使用上表原定的迁移、部分输入版本和输出版本。按 R2 的顺延规则，保留原确认对照，实际版本如下。新增作者的 senderId 取 Core 生成的 `rvcgm_` 内部 ID。已有选文批注的正文、结构化引用和回放保持原语义。

| 版本轴 | v0.5.25 | 群成员授权 |
| --- | --- | --- |
| 公开批次与新 Steer，Formatter / Manifest / Facts / Profile | 51 / 51 / 17 / 15 | 53 / 53 / 17 / 15 |
| 非批次，Formatter / Manifest / Facts / Profile | 52 / 52 / 16 / 16 | 54 / 54 / 16 / 16 |
| [发送者](../../contracts/message-senders-v2.md) / [历史](../../contracts/camp-history-v22.md) / [证据](../../contracts/context-manifest-evidence-v50.md) | 1 / 21 / 49 | 2 / 22 / 50 |
| Agent Output | 20 | 21 |
| [Transport / CLI / IPC / Envelope](../../contracts/builtin-tool-transport-v50.md) | 50 / 50 / 3 / 2 | 50 / 50 / 3 / 2 |
| [迁移与投影版本](../../contracts/channel-storage-v4.md) | 246 / 196 | 247 / 197 |

定向测试覆盖 SenderNames、direct 的两个渠道值、thread.read 三种模式、两类搜索、工具输出约束和旧输入恢复。详见[本地验证记录](channel-group-guests-implementation.md#本地实施与验证)。本地通过不代表完成 DEMO-101 至 DEMO-112 的两侧真实模型评测。

## 二次确认

User 在收到 R6 复审结果、两份完整文档链接及 R2 待二次确认的提示（消息 `31eb6e68-3dbe-4bd1-9e76-f7ab4bd1550f`）后，于 2026-12-14 回复“没问题就执行？在wt中编码”（消息见页首）。复审已通过，按本次交付的 R2 在独立工作树实施。后续语义变化递增 revision 并重新确认。

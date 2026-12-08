---
document_type: model-context-change
version: v1.72
change_id: delivery-failure-notice
revision: 2
confirmation_status: confirmed
confirmed_revision: 2
confirmed_by: User
confirmed_at: 2026-12-08T10:25:05Z
implementation_status: implemented
review_baseline: d788d7660
last_updated: 2026-12-08
---

# 投递失败通知：模型输入对照 r2

队员 A 发给队员 B 的定向消息，对应投递最终失败时，Core 以系统身份回复原消息，只投递给 A。本文件只记录这件事对模型输入的影响。r2 按 Codex 复审补了同一 Thread 的单聊、收紧了 `historyHint` 条件、写明 Message Delivery 合同要升版。产品规则、写入流程和触发点见 [R4 提案](delivery-failure-notice-proposal.md)，决定见 [D115](decisions.md#v1-72-d115)。

## 基线与依据

| 项目 | 内容 |
| --- | --- |
| 源码基线 | `main@d788d7660` |
| 分支 / Worktree | `rovai/a2a-failure-notice` / `/Users/murray.xue/VSCodeProjects/opensource/rovai-ai-a2a-failure-notice` |
| 产品规则 | R4 提案，Codex R3 复审已确认产品规则 |
| 现行合同 | [Run Facts v12](../../contracts/run-facts-v12.md)（继承 v11 的 `historyHint` 选择规则）、[ContextManifest Evidence v46](../../contracts/context-manifest-evidence-v46.md)、[Message Delivery v22](../../contracts/message-delivery-v22.md)、[Camp Message Send v33](../../contracts/camp-message-send-v33.md) |
| 代码依据 | 模型消息投影 `context.rs::model_batch_message`；系统发送者投影 `message_sender.rs`；`mentions` 由 `camp_content.rs::message_mentions` 按 `effective_recipient_ids_json` 生成；`historyHint` 判断 `delivery_queue.rs::has_additional_public_messages` |

## 变更前

**A 的 `[RUN_INPUT]`。** 投递失败不产生任何消息，A 的输入里没有失败信息。本次事故中，响子在 #51 派活后，下一轮由用户 #52 触发，ContextManifest 记录她的 `RUN_INPUT` 只有这一条（`camp_message_boundary_sequence = 52`）。以下为节选，只列与本变更有关的字段：

```json
{
  "messages": [
    {
      "messageId": "e1d6ec8f-23ae-425c-ac14-cbcb7f57a71e",
      "sequence": 52,
      "senderType": "user",
      "senderId": "user",
      "body": "@雾切响子 就是这个问题，你改完推到master部署"
    }
  ]
}
```

**其他成员的 `RUN_FACTS.historyHint`。** 按 Run Facts v11 的四句基础提示选择，投递失败不影响它。

## 变更后

### A 的 `[RUN_INPUT].messages[]`

多一条系统消息。字段全部来自现有投影，不新增字段。`anchorMessageId` 和 `mentions` 也是现有字段：现有系统消息（如自动化消息）不回复任何消息、实际收件人为空，所以过去模型看到的是没有 `anchorMessageId`、`mentions` 为 `[]`；通知是第一种既回复原消息、又写了收件人的系统消息，这两个字段才有实际值。

```json
{
  "messageId": "<通知 id>",
  "sequence": 52,
  "senderType": "system",
  "senderId": "system",
  "senderName": null,
  "body": "Message #51 to 药师寺惠 failed (runtime_quota_exceeded). No automatic retry is scheduled.",
  "anchorMessageId": "<#51 的 messageId>",
  "mentions": [{"id": "agent_7", "name": "雾切响子"}]
}
```

- `senderType` / `senderId` / `senderName`：系统发送者投影固定为 `system` / `system` / `null`。
- `anchorMessageId`：通知回复原消息，沿用现有回复投影。
- `mentions`：由通知的 `effective_recipient_ids_json = [A]` 生成。现有自动化消息这一列是 `[]`，所以通知写入必须显式写成 `[A]`，否则这里会是 `[]`。
- 不出现 `quotes`、`attachments`、`mentionsCurrentUser`：通知没有引用和附件，也不提及用户。

正文模板全文：

```text
Message #{原消息 sequence} to {收件人显示名} failed ({failure_code}). No automatic retry is scheduled.
```

- `{原消息 sequence}`：原消息的 `camp_message.sequence`。
- `{收件人显示名}`：B 当前的显示名，用户内容，按原语言写入。
- `{failure_code}`：投递上的原因码原文；为空时写 `reason not provided`。

本次事故中，响子 #51 那一轮 02:31:14 结束，通知已在队列里，她会立即被唤醒，这一轮的 `RUN_INPUT` 只有上面这条通知。#52 之后的用户消息顺延一个序号。

**不生成通知的失败**（原因码）：`input_delivery_unknown`、`accepted_input_outcome_unknown`。原消息不是 `origin_kind='agent'`、发送者已不是活跃成员或会话已归档，也不生成通知。

### `RUN_FACTS.historyHint`

任何成员（包括 A）下一次领取时，只要这条通知可见、但未选入本轮，就会按现有规则影响 `historyHint`。典型情况：B 和其他成员不领取通知；A 的通知因批次预算排到下一批时，A 本轮也属于这种情况。

上次接受边界为 `P`，`P` 之后除这条通知外没有其他本轮未选入的公开消息时：

| `P` | 变更前 | 变更后 |
| --- | --- | --- |
| `P > 0` | `All visible messages after sequence {P} are in RUN_INPUT or were written by you.` | `There are additional visible messages after sequence {P} beyond RUN_INPUT and messages written by you.` |
| `P = 0` | `All visible messages in this Thread are in RUN_INPUT or were written by you.` | `There are additional visible messages in this Thread beyond RUN_INPUT and messages written by you.` |

`P` 之后本来就有另一条可见、未选入本轮、且不是本人写的消息时，提示不变。本人写的消息不计入：比如 A 的通知排到下一批时，A 自己发的 #51 不会让提示保持原样。

### 同一 Thread 的单聊

通知是公开消息。用户与 C 在同一 Thread 开单聊时，如果通知落在单聊的新公屏窗口内、且装得进预算，C 会在 `SHARED_THREAD.recentMessages[]` 里看到它，形状按现有公屏消息投影。C 不会因此被唤醒。

| | 变更前 | 变更后 |
| --- | --- | --- |
| C 单聊的 `SHARED_THREAD.recentMessages[]` | 没有失败信息 | 按现有窗口和预算，可能多一条上面这条系统消息 |

### 容量连带

`historyHint` 变长后，按现有容量规则（`context/claim.rs`），本批可能少带一条 `SELF_ACTIVE_TASKS`，或少领一条消息。这是现有预算机制对任何公开消息的同样反应。

## 明确不变

- Bootstrap、`SESSION_CHARTER`、`MEMBER_IDENTITY`、Memory Entrypoint 不变。不修改 Charter 里"不轮询执行状态"的说法。
- 不新增 section、JSON 字段或字段省略规则。消息排序、截断、`historyHint` 选择规则和批次预算规则不变。
- 以上变化都是现有规则对"会话里多了一条投递给 A 的公开系统消息"的反应。
- 用户输入、队员身份、历史与引用保持原语言，旧记录不改写。

## 版本轴与兼容

- 模型格式不升版：Run Facts、ContextManifest Evidence、formatter、profile、manifest 版本号都不变（`PUBLIC_CAMP_BATCH_CONTEXT_MANIFEST_VERSION` 保持 48）。
- 投递合同要升版：合格失败会新增一条系统消息和一条投递，是新的终态行为。实现时新建 Message Delivery v23 记录这条规则（继承 v22），Camp Message Send 不变。
- 不加表、不加迁移。已冻结的 Bootstrap、Binding、Manifest 和恢复输入都不失效。
- 只对上线后新发生的投递失败生效，不为历史失败补发通知。

## 验证

Rust 单测（`delivery_queue.rs` 现有 Fixture）：

1. 队员 → 队员的投递在 `settle_run_deliveries` 里失败：A 下一轮的 `RUN_INPUT` 含上面这条消息，`body` 与模板逐字一致，`senderType = system`，`anchorMessageId` 指向原消息，`mentions = [A]`。
2. 领取时失败、插话准备失败：同上；插话准备失败时 B 正在执行的 Run 不受影响。
3. `input_delivery_unknown`、`accepted_input_outcome_unknown`、原消息非 `origin_kind='agent'`、发送者离开或申请退出、会话归档：不生成通知，A 的输入不变，原失败结算正常提交。
4. 同一投递重复结算：只有一条通知；通知自身投递失败：不再派生。
5. 没有 `failure_code`：括号里写 `reason not provided`。
6. C 的 `P` 之后只有这条通知未选入时，`historyHint` 为上表"变更后"；已有别人写的其他未选入消息时，提示不变；A 的通知排到下一批时，A 自己的 #51 不会让提示保持原样。
7. A 暂离时 B 失败：通知照常入队，A 回到在席后恰好收到一条。
8. 用户与 C 开同一 Thread 的单聊，通知在新公屏窗口内时出现在 `SHARED_THREAD.recentMessages[]`，C 不被唤醒。

真实 Runtime 验收（隔离 `userData`）：让 B 在执行中失败（Run 已启动后才被拒绝），A 派活后结束当前轮。通过条件：B 的 Run 确实已启动；原投递写入 §2 认可的失败码；用户不再发言，A 被自动唤醒，ContextManifest 记录的 `RUN_INPUT` 含原消息号、失败队员和原因。

## 二次确认

用户在复审 r2 后，于 Thread 第 11 条消息回复「那你开始执行，开启wt」（消息 ID `0a40dd16-0331-4a5f-92a2-50c5f13d2cb9`），授权按 R4 与本说明 r2 实施。

## 实施与验证记录

Core 在领取、Run 结算和插话准备的失败事务内复用公屏发表。通知的实体、实际收件人和等待投递随原失败一起提交。现行投递行为归 [Message Delivery v23](../../contracts/message-delivery-v23.md)。公开批次通知使用 `anchorMessageId` 与 `mentions`，单聊公屏增量以 `replyToMessageId` 指向同一原消息。Formatter、Manifest 与 Profile 沿用现行配对，存量数据无需迁移。

- `cargo test --locked -p rovai-core --lib --features extended-tests delivery_failure_notice` 的 5 项通过。现有 Delivery Fixture 同时核对持久化、提交后事件和实际冻结输入，覆盖暂离、去重、失败入口、插话隔离、未知结果和公屏增量。这些跨事务行为需要 SQLite Fixture；仅比较正文无法证明 A 会领取。
- `cargo test --locked --workspace` 通过。启用 `extended-tests` 的 `delivery_queue::tests::` 共 36 项通过（含上述 5 项）。`cargo check --locked --workspace` 和 `pnpm docs:check` 通过。
- macOS 自动验收使用本机 Kilo 7.8.27、Debug Core 和本地测试 Provider。两次 B 均在实际启动后收到配额拒绝，Core 以 `runtime_terminal` 写入 `runtime_quota_exceeded`。A 空闲时由通知启动，A 正忙时通知先保持 waiting，再由后续 Run 领取。两个场景的 Kilo 请求都包含实际 `RUN_INPUT`，且只有初始用户消息。消息变更事件在提交后发出。
- 本次隔离验收报告与夹具位于 `/private/tmp/rovai-delivery-notice.ySvG2aFP/`。其中 Core SHA-256 为 `37bbb846556b0d25249b2c00dd37a922e6c0d2973a51a811001c3522752dbd5f`。本地 Provider 用来控制终态和读取实际提示，不作为模型行为质量评测。

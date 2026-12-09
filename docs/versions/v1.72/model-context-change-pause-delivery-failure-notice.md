---
document_type: model-context-change
version: v1.72
change_id: pause-delivery-failure-notice
revision: 1
confirmation_status: confirmed
confirmed_revision: 1
confirmed_by: User
confirmed_at: 2026-12-09T14:26:16Z
implementation_status: implemented
review_baseline: 2bfa2bccf86bd0f18cfb76c8cee00c2ac121858a
last_updated: 2026-12-09
---

# 暂停队员投递失败通知的模型输入对照 r1

暂停 [D115](decisions.md#v1-72-d115) 的新通知。覆盖队员定向投递在领取预检、Run 结算和插话准备时发生的最终失败。现行行为见 [Message Delivery v23](../../contracts/message-delivery-v23.md)及 [D115 原模型输入对照](model-context-change-delivery-failure-notice.md)。

## 变更前

队员 A 的定向消息 #2 发给 Bob。Bob 的 Run 以 `runtime_quota_exceeded` 终结，原投递写入 `failed` 和失败码。满足 v23 资格时，Core 同一事务发表 #3 系统回复，并给 A 创建一条 `requested_mode='start'` 的 waiting Delivery。A 空闲且在席时可被该投递单独唤醒，忙碌或暂离时由既有队列稍后领取。

在该通知单独触发 A 的 Run 时，完整 `RUN_INPUT` 形状如下。尖括号值是相应消息 ID。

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
      "anchorMessageId": "<原消息 ID>",
      "mentions": [{"id": "agent_1", "name": "Alice"}]
    }
  ]
}
```

正文模板为 `Message #{原消息 sequence} to {收件人显示名} failed ({failure_code}). No automatic retry is scheduled.`。失败码为空时使用 `reason not provided`。此消息没有引用、附件和用户提及，省略 `quotes`、`attachments`、`mentionsCurrentUser`。与普通输入同批时，通知是 `messages` 内的一个元素。

同一 Thread 的单聊按公屏窗口和预算，可能在 `SHARED_THREAD.recentMessages[]` 带入下列完整元素。单聊由其自身输入触发。

```json
{
  "messageId": "<通知 ID>",
  "sequence": 3,
  "senderType": "system",
  "senderId": "system",
  "senderName": null,
  "replyToMessageId": "<原消息 ID>",
  "body": "Message #2 to Bob failed (runtime_quota_exceeded). No automatic retry is scheduled."
}
```

## 变更后

暂停生效于新构建启动后执行的失败结算。Core 把原投递结算为 `failed` 并记录原失败码，跳过发表 D115 回复和创建给 A 的 Delivery。通知入口使用默认关闭的编译期常量守卫。

- 上例在没有其他输入时，Core 不为 A 创建后继 Run，因此没有该轮 `RUN_INPUT`。
- A 在收到其他正常输入后创建 Run 时，`RUN_INPUT.messages[]` 按原规则保留所有获选的实际输入，省去上例那条 D115 元素及其全部字段。失败结算本身也不占用下一个公开消息 sequence。
- 同一 Thread 的单聊继续投影窗口内的公开消息。新失败没有可进入 `SHARED_THREAD.recentMessages[]` 的 D115 元素。

### `RUN_FACTS.historyHint` 前后对照

令 `P` 为收件人上次接受的公屏边界。在领取的上界内，若此前只有 D115 新通知符合「可见、本人以外的作者、未选入本轮、sequence 大于 `P`」，这条通知消失会改变提示。仍有其它消息满足条件时，继续选择表中的长句。

| 边界 | 变更前 | 变更后 |
| --- | --- | --- |
| `P > 0` | `There are additional visible messages after sequence {P} beyond RUN_INPUT and messages written by you.` | `All visible messages after sequence {P} are in RUN_INPUT or were written by you.` |
| `P = 0` | `There are additional visible messages in this Thread beyond RUN_INPUT and messages written by you.` | `All visible messages in this Thread are in RUN_INPUT or were written by you.` |

提示按既有预算计入容量。省下的字节可能让同一轮容纳额外本来符合条件的材料。

## 明确不变

- Bootstrap、Charter、身份、Memory Entrypoint，以及现有 section、字段和省略规则继续沿用各自合同。历史、输入选择、排序、预算、`historyHint` 的判断式和证据投影仍使用现有实现。
- 预检、Run 与插话按各自路径记录失败，原来的 Run 和 Delivery 状态、失败码、取消、未知结果处理和重试准入仍由既有结算逻辑负责。Automation 及其他独立来源继续按自身规则发表系统消息。
- 用户原消息、已提交的公开历史、已排队或已冻结的输入、恢复 locator 和证据继续通过各自原版本读取或恢复。

## 版本轴与兼容

投递终态语义进入 Message Delivery v24，继承 v23 中与停发兼容的规则和存量通知语义。现行 Architecture 及 v1.72 决定和概览同步记录暂停。[Run Facts v12](../../contracts/run-facts-v12.md)、[ContextManifest Evidence v46](../../contracts/context-manifest-evidence-v46.md)、[Context Delivery Profile](../../contracts/context-delivery-profile-v15.md)和 formatter 使用现行版本轴，公开 batch 与 Steer 的 Manifest 仍为 48。

无需迁移或失效。已发表通知留在公开历史中，已入队通知仍可在 A 可领取时被处理，已冻结或已分发的通知继续通过原路径恢复。将来恢复开关时只覆盖此后新结算的合格失败，暂停期间的终态不补发。

## 验证

1. 对照基线与候选的 SQLite fixture。复用 `delivery_queue.rs` 的终态、预检和插话准备 owner。每条路径断言原投递的终态和失败码，且候选无新的 `delivery-failure:<原 Delivery ID>` 消息或等待投递。检查 A 在席且空闲时无只由终态驱动的后继 Run，B 正在执行的 Run 在插话准备失败场景继续运行。
2. 使用现有上下文 fixture 让普通输入启动 A 及同一 Thread 的单聊。对照 `RUN_INPUT`、`SHARED_THREAD.recentMessages[]`，以及通知是本轮唯一额外可见消息时的 `historyHint`。保留真实接受后丢失时的 `accepted_input_outcome_unknown` 回归。用一条已有 D115 通知的 fixture 验证存量排队与投影。
3. 使用 `cargo test --locked -p rovai-core --lib --features extended-tests delivery_queue::tests::`、`pnpm docs:check` 和 PR 门禁。合并后以 `package:mac:daily` 构建，完成隔离启动和签名门禁，再以 `install:mac:daily` 提升到本机日常目录。

## 二次确认

用户在查看 r1 后于 Thread 第 5 条消息回复「确认」（消息 ID `8a6f7b30-dac7-4d61-820b-1c44e0969f6c`），授权按 r1 实施。

## 实施与验证记录

新行为由 [Message Delivery v24](../../contracts/message-delivery-v24.md)记录。Core 在三个入口共用的通知函数中关闭新增通知，存量继续走原有领取和投影。数据库和模型格式沿用现行版本。

- 基线 `2bfa2bccf` 运行原有 5 项 `delivery_failure_notice` 测试，全部通过。
- 候选的 `delivery_queue::tests::` 共 36 项通过。复用 5 个通知相关测试 owner 核对三个失败入口、正常后继输入和单聊公屏、已有通知的领取和投影、结果未知的结算。候选保留原预检投递的 waiting 事件顺序断言。
- `cargo fmt --all --check`、`pnpm test:rust:pr`、`pnpm docs:check` 和 `pnpm build:desktop` 通过。

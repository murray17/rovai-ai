---
document_type: model-context-change
version: v1.72
change_id: hidden-delivery-failure-notice
revision: 4
confirmation_status: confirmed
confirmed_revision: 4
confirmed_by: User
confirmed_at: 2026-12-10T06:43:41Z
implementation_status: in_progress
review_baseline: 1e583f249
last_updated: 2026-12-09
---

# 队员投递失败通知恢复唤醒并隐藏：模型输入对照 r4

对应 [R4 提案](delivery-failure-notice-hidden-proposal.md)。基线是暂停后的现状（[Message Delivery v24](../../contracts/message-delivery-v24.md)）。D115 原对照见 [r2](model-context-change-delivery-failure-notice.md)，暂停对照见 [r1](model-context-change-pause-delivery-failure-notice.md)。

下文例子：队员 A（Alice）在 #2 把活派给 Bob，Bob 的 Run 以 `runtime_quota_exceeded` 失败。另一位队员 C 也在这个 Thread 里。

## 变更前

- 原投递写入 `failed` 和失败码，Core 不发表通知，也不给 A 建投递。A 没有其他输入时不会开新一轮。
- A 因其他输入开新一轮时，`RUN_INPUT.messages[]` 只有那些实际输入。
- 暂停基线按现有规则读取公开内容。正式发行版 `v0.5.22` 默认关闭 D115，没有由该版本生成的新通知。
- `rovai thread runs` 的队列与实际 Run 由普通输入产生。恢复后的对照见下文的混排示例。

## 变更后

### A 的 `RUN_INPUT`

通知单独唤醒 A 时，完整 `RUN_INPUT` 如下，与 D115 r2 相同。尖括号值是相应消息 ID。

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

正文模板为 `Message #{原消息 sequence} to {收件人显示名} failed ({failure_code}). No automatic retry is scheduled.`，失败码为空时写 `reason not provided`。省略 `quotes`、`attachments`、`mentionsCurrentUser`。和普通输入同批时，通知是 `messages` 中按队列顺序排列的一个元素，按现有批次预算计入容量。

### A 这一轮发出的回复

通知是本轮最后一条输入时，A 的显式 `send` 和 Runtime 自动发表的公屏回复都把原消息存为 `reply_to`。A 用显式 `send` 定向回复 C 时，C 的 `RUN_INPUT` 元素使用以下字段值。

| 字段 | 值 |
| --- | --- |
| `anchorMessageId` | `<原消息 ID>` |

通知已领取后用户删除了原消息时，A 的回复省略 `reply_to`，C 收到显式定向回复时也省略 `anchorMessageId`。Runtime 自动发表只产生公屏回复，由该消息的 `reply_to` 与引用入口验证。其余输入沿用本轮原有锚点规则。

### 其他队员和单聊

- 单聊 `SHARED_THREAD.recentMessages[]` 不包含通知，省略计数也不计它。与变更前相同。
- `rovai thread read`、`rovai thread search`、`rovai history search` 的结果不包含通知，按 `--message-id <通知 ID>` 读取时当作不存在。与变更前相同。

### `rovai thread runs` 的公开执行查询

A 正忙，10:00:04 收到普通消息。候选在 10:00:03 已给 A 排入一条失败通知，所以通知在队首。下面是以 `status=queued` 查询同一 Thread 中 A 的前后对照，尖括号值为两侧各自的实际 ID。

暂停基线仅有普通消息排队。

```json
{
  "threadId": "<Thread ID>",
  "items": [
    {
      "agentRunId": null,
      "agentId": "agent_1",
      "status": "queued",
      "messageCount": 1,
      "messagePreview": {"messageId": "<普通消息 ID>", "text": "Please confirm the ETA."},
      "since": "2026-12-09T10:00:04+00:00",
      "canSteer": false
    }
  ],
  "hasMore": false,
  "nextCursor": null
}
```

候选按实际队首计算时间，计入两条输入。通知的正文和 ID 都从预览中省略。

```json
{
  "threadId": "<Thread ID>",
  "items": [
    {
      "agentRunId": null,
      "agentId": "agent_1",
      "status": "queued",
      "messageCount": 2,
      "messagePreview": null,
      "since": "2026-12-09T10:00:03+00:00",
      "canSteer": false
    }
  ],
  "hasMore": false,
  "nextCursor": null
}
```

仅有通知排队时，基线的 `items` 为空，候选出现一条 `messageCount: 1`、`messagePreview: null` 的排队记录。领取批次后，真实 Run 按现有筛选和分页显示，`messageCount` 是实际输入数。通知为该批次的首条输入时，预览仍为空。普通输入为首条时，预览沿用该消息的既有投影和冻结正文规则。

### `RUN_FACTS.historyHint`

判断"`P` 之后是否还有本轮未选入、非本人写的可见消息"时，通知不计入，对所有成员都是这样，包括通知因批次预算排到下一批时的 A 自己。所以在相同 `P` 下，句式选择与变更前相同：

| 边界 | 变更前 | 变更后 |
| --- | --- | --- |
| `P > 0`，`P` 之后除通知外没有其他候选 | `All visible messages after sequence {P} are in RUN_INPUT or were written by you.` | 相同 |
| `P = 0`，同上 | `All visible messages in this Thread are in RUN_INPUT or were written by you.` | 相同 |

通知仍占用序号，Run 实际记录的 `P` 可能落在某条通知的序号上，句中 `{P}` 的数值因此可能和变更前不同；句式选择规则不变。

这一点和 D115 原行为不同：D115 下通知会让上表变成 `There are additional visible messages …` 的长句。

## 明确不变

- Bootstrap、Charter、身份、Memory Entrypoint，所有 section、字段和省略规则不变。
- `RUN_INPUT` 的字段结构、排序、批次预算、`historyHint` 的两种句子不变。
- `agent_run.anchor_message_id`、ContextManifest 和投递证据仍指向通知本身。
- D115 的通知资格、去重、触发点和"通知自身失败不再通知"不变。

## 版本轴与兼容

投递语义进入 Message Delivery v25，恢复通知并定义可见范围和回复锚点规则。[Run Facts v12](../../contracts/run-facts-v12.md)、[Camp History v18](../../contracts/camp-history-v18.md)、[Thread Runs v3](../../contracts/thread-runs-v3.md) 的字段沿用当前合同，由 v25 定义内部通知的可见性。ContextManifest、Context Delivery Profile 和 formatter 版本轴不变。

正式发行版升级无需迁移、失效或补发。v25 只为恢复后新结算的合格失败创建通知。预发布环境已有等待投递按普通 FIFO 领取，冻结输入按原路径恢复，旧回复关系不回填。新可见性规则按通知的作者类型和 ID 识别。

## 验证

1. `delivery_queue.rs` 夹具验证三个触发点生成通知并只给 A 入队。A 的 `RUN_INPUT` 与上文 JSON 一致，同批时按队列顺序出现。
2. 通知为最后一条输入时，A 显式发给 C 的回复在 C 的 `RUN_INPUT` 中携带原消息 `anchorMessageId`。自动发表的公屏回复用已存 `reply_to` 验证。两条路径都覆盖普通输入为最后一条，以及原消息已被删除。
3. 单聊 `SHARED_THREAD` 和省略计数、`rovai thread read`、`rovai thread search`、`rovai history search`、`historyHint` 排除通知，包括通知因预算排到下一批的情况。第三位队员在领取前后查询 `rovai thread runs`，核对真实条数、首条为通知时预览为空、首条为普通消息时预览正确。
4. 结果未知（`accepted_input_outcome_unknown`）时验证无新通知。
5. 运行 `cargo test --locked -p rovai-core --lib --features extended-tests delivery_queue::tests::`、受影响模块的定向测试、`pnpm docs:check` 和 PR 门禁。隔离 `userData` 的真实 Runtime 验收见提案 §7。

### 通用上下文评测

按[上下文改动 Gate](../../development/evaluation.md#上下文改动-gate)执行 [Suite 2.15.0](../../../qualification/context-regression/suite.json) 中 DEMO-101 至 DEMO-112，使用评分 2.10.0。暂停基线为 `1e583f249`，候选为实现完成后的冻结提交。每侧每例运行一次，共 24 个试跑。

- 两侧各用同一组三名 Codex CLI 队员，采用 `gpt-6.2-sol` 和 `medium`。冻结前核验实际 Runtime 版本、队员权限和可验证的固定快照 Judge，同一计划用于两侧。
- 单次 campaign 上限 14,400 秒，最多并行 2 个 Case，每次 Judge 上限 2,400 秒。沿用通用流程最多两次 campaign 尝试，保留失败与缺证条目。
- 通过条件为正式 Gate 通过、证据完整、候选无新增回归，且本节专项断言和提案的真实 Runtime 验收均通过。PR 前保留冻结计划和成对报告。

## 二次确认

User 在收到 R4 提案和模型输入对照后，于本 Thread 第 7 条消息回复「没问题 确认」（消息 ID `0f51e831-b604-4378-b3db-d47674e7b5d1`），确认按 r4 实施，包括通用上下文评测。

## 实施证据

候选 `81f2a98cf` 实现 [Message Delivery v25](../../contracts/message-delivery-v25.md) 和 [Camp Open Projection v36](../../contracts/camp-open-projection-v36.md)。数据库无需迁移。快照 wire schema 为 37，ContextManifest 和 Formatter 均为 48，Context Delivery Profile 为 15。

- `pnpm test:rust:pr` 通过 496 项。投递、Run 查询、分叉、渠道标题、历史与快照的定向 Rust 测试通过。`pnpm typecheck`、`pnpm docs:check` 和 Desktop、Host Web 构建通过。Vitest 通过 3,559 项。完整 `pnpm test` 的 Product Contract Fingerprint 测试仍有一处基线失败。投影 schema 实际值为 193，断言期望 191，两侧结果一致。
- 隔离会话中，Claude Code 在无效 API Key 下启动后失败。分别验证了空闲和忙碌的 Codex 发送者被唤醒、通知从公开投影中隐藏、A 定向发送时 C 的冻结输入引用原消息，以及 A 未显式发送时 Runtime 补发回复引用原消息。Host Web 中通知排队时没有对应卡片，A 开始执行后的来源可定位原消息。Desktop 和 Host Web 的回复详情均显示原消息与 A 的回复，回复计数排除通知。
- 基线 `1e583f249` 和候选各通过 16 项确定性合同检查。通用集在两侧各完成 12 个真实试跑，24 个 `HardOutcome` 全部通过，68 项专项规则通过。执行诊断计划摘要为 `9c65bc608194a20577150c12b854615de5200123498669758aec127767298eef`。跑测环境缺少可验证的固定快照 Judge，语义评价和完整的新旧比较仍待正式 Gate。诊断结论为 `insufficient`。

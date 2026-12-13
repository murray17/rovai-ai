---
document_type: model-context-change
version: v1.72
change_id: delivery-failure-notice-error-detail
revision: 1
confirmation_status: confirmed
confirmed_revision: 1
confirmed_by: User
confirmed_at: 2026-12-13
implementation_status: implemented
review_baseline: 97eba5daf
last_updated: 2026-12-13
---

# 队员投递失败通知附上报错原文：模型输入对照 r1

对应 [R1 提案](delivery-failure-notice-error-detail-proposal.md)。基线是 [Message Delivery v25](../../contracts/message-delivery-v25.md#失败通知) 和 [D118](decisions.md#v1-72-d118) 之后的字段格式（`replyTo`、`to`）。

下文例子：队员 A（Alice）在 #2 把活派给 Bob。Bob 的 Run 以 `runtime_prompt_runtime_error` 失败，Run 的 `public_runtime_failure_json` 为：

```json
{"origin": "runtime", "code": "runtime_prompt_runtime_error", "detail": "You have exceeded your monthly quota\n(Request ID: R-1)", "retryable": false}
```

## 变更前

通知单独唤醒 A 时，A 的 `RUN_INPUT`：

```json
{
  "messages": [
    {
      "messageId": "<通知 ID>",
      "sequence": 3,
      "senderType": "system",
      "senderId": "system",
      "senderName": null,
      "body": "Message #2 to Bob failed (runtime_prompt_runtime_error). No automatic retry is scheduled.",
      "replyTo": "<原消息 ID>",
      "to": [{"id": "agent_1", "name": "Alice"}]
    }
  ]
}
```

正文模板：`Message #{原消息 sequence} to {收件人显示名} failed ({failure_code}). No automatic retry is scheduled.`。失败码为空时写 `reason not provided`。正文不含报错原文。

## 变更后

同一场景下 A 的 `RUN_INPUT`：

```json
{
  "messages": [
    {
      "messageId": "<通知 ID>",
      "sequence": 3,
      "senderType": "system",
      "senderId": "system",
      "senderName": null,
      "body": "Message #2 to Bob failed (runtime_prompt_runtime_error): You have exceeded your monthly quota (Request ID: R-1)",
      "replyTo": "<原消息 ID>",
      "to": [{"id": "agent_1", "name": "Alice"}]
    }
  ]
}
```

只有 `body` 改变。正文模板：

| 情况 | 正文 |
| --- | --- |
| 有原文 | `Message #{原消息 sequence} to {收件人显示名} failed ({failure_code}): {原文}` |
| 无原文 | `Message #{原消息 sequence} to {收件人显示名} failed ({failure_code}).` |

失败码为空时仍写 `reason not provided`。

**原文的取得条件**：失败投递的 `claimed_agent_run_id` 指向的 Run 状态为 `failed`，其 `public_runtime_failure_json.origin` 不是 `rovai`，并且 `detail` 非空。

**原文的处理**：`\n` 换成空格；超过 500 字符时截断为 499 个字符加 `…`。不做其他改写。

各触发点的结果：

| 触发点 | 正文 |
| --- | --- |
| 执行以失败结束（`settle_run_deliveries`） | 有原文时附上 |
| 领取前失败（`insert_batch_run`），包括 `context_payload_too_large` | 无原文 |
| 插话准备失败（`fail_preparation`） | 无原文 |

## 明确不变

- 通知的资格、去重、入队、领取、批次预算，以及对用户和其他队员的隐藏范围，都按 [v25](../../contracts/message-delivery-v25.md#失败通知) 不变。
- `RUN_INPUT` 元素的字段、顺序和省略规则不变；`replyTo`、`to` 不变。
- `historyHint`、`SHARED_THREAD` 不受影响，因为通知本来就被排除在外。
- Bootstrap、Charter、工具说明不变。
- 失败码归类规则（`runtime_failure.rs`）、`public_runtime_failure_json` 的生成和清洗规则不变。
- `last_error_details_ref` 不进入模型输入。

## 版本轴

- Message Delivery 升 v26，继承 v25，只替换失败通知的正文规则。
- 正文是发表时写入 `camp_message.body` 的消息内容。AgentRun Formatter、ContextManifest、Context Delivery Profile 的版本不变。

## 迁移与兼容

- 不加迁移。升级前已经生成的通知保留旧正文；已排队或已冻结的输入按存下的正文投递。
- 升级后新结算的失败按新模板生成。

## 验证

- 正文拼接纯函数的表驱动单测：无原文、单行、多行换成空格、超过 500 字符截断为 500 且以 `…` 结尾、失败码为空。
- `delivery_failure_notice_reaches_its_sender_after_they_return`：`RUN_INPUT` 与上文"变更后"逐字一致；`error_detail`（`last_error_details_ref`）的内容不出现在正文里。
- 负向测试：`context_payload_too_large`（`origin=rovai`）和插话准备失败的正文都没有原文。
- 真实 Runtime 验收：A 的 ContextManifest 中通知正文与模板逐字一致，原文和 B 的失败 Run 卡片上显示的报错一致。

## 二次确认

2026-12-13，用户在提供 R1、对照文档及排除 `rovai` 的条件并完成复审后，明确要求在该 worktree 实施、提 PR 并合入 main。确认范围为上述 revision 1。

## 实施与验证记录

已按 [Message Delivery v26](../../contracts/message-delivery-v26.md#失败通知) 实施。正文在发表时写入，无数据库迁移、历史回填或旧输入失效。两侧实测公开批次的 Formatter 和 ContextManifest 均为 49，Delivery Profile 为 15，Run Facts 为 17。

同一批输入中只有通知正文发生变化。通知仍排除在公开历史判断以外。正文长度会影响现有字节预算下能装入的任务数和消息数。若后续公开消息因此改在下一批领取，`historyHint` 仍按实际入选结果计算。

### 自动验收

2026-12-13 在基线 `97eba5daf` 与本次实现上分别启动独立的 Core、Skill 目录、MCP 配置和 Claude Code CLI 2.1.332。两个队员均使用本地模拟服务。Alice 通过 `rovai send` 给 Bob 派活，服务对 Bob 返回带额度原因的 HTTP 400。两侧均只生成一条内部通知，Alice 被唤醒并完成后续 Run，公开时间线均未显示通知。下表用 Bob 代替夹具中的显示名。

| 构建 | Alice 的 ContextManifest 中的通知正文 |
| --- | --- |
| 基线 | `Message #2 to Bob failed (runtime_terminal_failure). No automatic retry is scheduled.` |
| 本次实现 | `Message #2 to Bob failed (runtime_terminal_failure): API Error: 400 You have exceeded your monthly quota (Request ID: R-1)` |

两侧分别核对了入库正文、`RUN_INPUT`、回复父消息及发送者实际请求。新版请求包含额度原因，旧版请求不含。该对照验证 Runtime 投递，未评测真实模型是否会减少重试，也未运行通用 12 例模型评测。

### Rust 回归

正文的 Unicode 长度、换行和空值处理由 `collaboration.rs` 的表驱动单测独立验证。旧模板遇到多行诊断时不含任何详情。这些边界无需重复创建数据库。查询条件、事务、隐藏范围与冻结输入复用 `delivery_queue.rs` 现有夹具，覆盖四种允许的来源、`rovai`、插话及内部诊断隔离。

- `cargo test --locked -p rovai-core --lib --features extended-tests delivery_failure_notice` 通过 6 项。
- `cargo test --locked -p rovai-core --lib --features extended-tests delivery_queue::tests::` 通过 23 项。
- `cargo fmt --all --check`、`cargo check --locked --workspace`、`pnpm test:rust:pr` 和 `pnpm docs:check` 通过。

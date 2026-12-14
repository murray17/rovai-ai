---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: implemented
revision: 1
last_updated: 2026-12-13
---

# 队员投递失败通知附上 Runtime 报错原文 R1

**失败通知在失败码后面附上收件人 Run 的公开错误详情，删掉 "No automatic retry is scheduled."。** 详情取自 `public_runtime_failure_json.detail`，将换行换成空格，最多保留 500 个字符。不新增脱敏、标注或词表。

- 资格、去重、入队、隐藏范围、回复锚点全部沿用 [Message Delivery v25](../../contracts/message-delivery-v25.md#失败通知)，只改正文模板。
- 不加表，不加迁移。已经存下的通知正文不变。
- 模型输入前后对照见 [model-context-change-delivery-failure-notice-error-detail.md](model-context-change-delivery-failure-notice-error-detail.md)。
- 分支 `rovai/delivery-failure-error-detail`，基线 `main@97eba5daf`。

## 0. 现状

2026-12-13 的一次队员协作中，用户同时提及 Alice 和 Bob。Bob 的 Run 失败。Alice 在 #12 给 Bob 派活，收到失败通知后又派了一次，第二次收到通知后停止。下文使用示例名和虚构的请求 ID。

三次失败的 Run 都记录了同一个原因：

```text
public_runtime_failure_json.detail = "You have exceeded your monthly quota (Request ID: …)"
public_runtime_failure_json.retryable = false
```

投递的 `failure_code` 是通用的 `runtime_prompt_runtime_error`，Alice 只收到下面这条通知。

```text
Message #12 to Bob failed (runtime_prompt_runtime_error). No automatic retry is scheduled.
```

只看失败码，Alice 无法判断额度已经用完。附上公开详情可帮助发送者判断是否值得重试，也能覆盖尚未归类的其他报错，例如 `runtime_turn_failed` 下的用量限制。

## 1. 规则

1. 失败投递领取过的 Run 已经以 `failed` 结束，`public_runtime_failure_json` 的 `origin` 不是 `rovai`，并且 `detail` 非空时，正文附上这段 `detail`。
2. 原文只做两步处理：`\n` 换成空格；超过 500 字符时截断，末尾为 `…`，总长不超过 500。
3. 拿不到原文时，正文只到失败码为止。
4. 所有正文都去掉 "No automatic retry is scheduled."。

### 正文模板

| | 模板 |
| --- | --- |
| 变更前 | `Message #{sequence} to {收件人显示名} failed ({failure_code}). No automatic retry is scheduled.` |
| 变更后，有原文 | `Message #{sequence} to {收件人显示名} failed ({failure_code}): {原文}` |
| 变更后，无原文 | `Message #{sequence} to {收件人显示名} failed ({failure_code}).` |

失败码为空时仍写 `reason not provided`。

上例按新模板生成的通知为

```text
Message #12 to Bob failed (runtime_prompt_runtime_error): You have exceeded your monthly quota (Request ID: R-1)
```

## 2. 原文从哪里取

`notify_failed_delivery_sender`（`collaboration.rs`）在原查询中加入以下左连接。

```sql
LEFT JOIN agent_run AS run
       ON run.id = delivery.claimed_agent_run_id
      AND run.status = 'failed'
      AND json_extract(run.public_runtime_failure_json, '$.origin') IS NOT 'rovai'
-- 取 json_extract(run.public_runtime_failure_json, '$.detail')
```

各个条件的理由：

| 条件 | 理由 |
| --- | --- |
| 用 `public_runtime_failure_json.detail`，不用 `last_error_details_ref` | 复用失败 Run 卡片使用的公开详情。常规 Runtime 输出在写入时经 `sanitize_public_runtime_error` 处理，最多 4 行、2048 字符。通知不从内部诊断或卡片的备用摘要取值 |
| `run.status = 'failed'` | 插话准备失败时，`claimed_agent_run_id` 指向收件人正在执行的 Run，这次失败和那个 Run 无关（`steer.rs` 的 `fail_preparation`）。只取已失败的 Run，就不会把别的执行结果写进通知 |
| `origin` 不是 `rovai` | 排除 `context_payload_too_large` 等面向用户的指引。保留 `runtime`、`compatibility`、`environment`、`unknown` 的公开详情，包括适配层生成的诊断。按 [Runtime Launch v103](../../contracts/runtime-launch-and-verification-v103.md#codex-会话被占用)，Codex 会话占用只提供 `native_session_in_use`，不附内部错误 |

三个触发点上的结果：

| 触发点 | Run 状态 | 原文 |
| --- | --- | --- |
| `settle_run_deliveries`，执行以失败结束 | `settle_failed_agent_run_in_tx` 先写 Run 的 `failed` 和 `public_runtime_failure_json`，再结算投递（`runtime.rs:4630`、`runtime.rs:4713`）。派发失败的路径同理（`runtime.rs:3934`、`runtime.rs:3998`） | 符合 §1 时附上 |
| `insert_batch_run` 领取前失败 | Run 直接插入为 `failed`。只有 `context_payload_too_large` 带 `origin=rovai` 的失败视图 | 无 |
| `fail_preparation` 插话准备失败 | 正在执行的 Run 不是 `failed` | 无 |

2026-12-13 只读复核历史样本。按通知资格筛选队员互投、会话及成员状态，统计时保留已通知的 2 条，共 21 条。只取 `runtime` 可覆盖 18 条。排除 `rovai` 可覆盖 20 条，增加的两条分别来自 `unknown` 和 `compatibility`。余下 1 条为 `runtime_configuration_invalid`。原统计的 191 条混入了用户消息、续跑等其他来源。此处只比较历史样本，不补发通知。

## 3. 为什么删掉 "No automatic retry is scheduled."

按 D115，只有不存在待执行的自动重试时才发通知。每次都带这句话容易让发送者把注意力放在谁来重试上。删除固定句，让发送者结合失败原因和用户指令决定下一步。调度规则保持不变。

## 4. 实现

| 位置 | 改动 |
| --- | --- |
| `collaboration.rs` `notify_failed_delivery_sender` | 查询按 §2 加左连接并取 `detail`；正文按 §1 拼接 |
| 同一文件新增一个纯函数 | 输入失败码和可选原文，输出正文的 `failed (…)` 部分，负责换行替换和截断。截断复用 `runtime_failure.rs` 的 `truncate_chars`，改为 `pub(crate)` |

其他代码不改。正文在发表时写入 `camp_message.body`；已排队的通知和冻结输入沿用原来的正文。

## 5. 模型输入对照

见 [独立说明](model-context-change-delivery-failure-notice-error-detail.md)。字段结构不变，只有通知元素的 `body` 改变。

## 6. 不保证的边界

- 公开详情可能来自 Runtime、适配层或本机环境，内容可能包含操作建议。Core 不翻译。
- 500 字符截断可能截掉长报错里靠后的有用部分。历史样本中有 197 条带详情的失败 Run，包含全部来源。最长 1843 字符，超过 500 的 2 条，多行的 5 条，192 条在 300 字符以内。
- Runtime 报了原文但失败码归错（例如本次的 `runtime_prompt_runtime_error`），通知仍按原样写这个失败码。补充失败码归类规则另作小修，不在本提案内。
- Runtime 把额度错误当作正常回复发出、Run 以 `succeeded` 结束时，根本不会产生通知。这属于对应 Adapter 的问题，不在本提案内。
- 升级前已经生成的通知保留旧正文。

## 7. 测试与验收

按 [Rust 测试准入](../../development/testing.md#rust-测试准入与退役门槛)，优先扩展现有 owner：

1. 新纯函数用一个表驱动单测覆盖：无原文、单行原文、多行原文换成空格、超过 500 字符截断为 500 且以 `…` 结尾、失败码为空。
2. `delivery_failure_notice_reaches_its_sender_after_they_return`：`FailAgentRunCommand` 增加 `origin=runtime` 的 `failure`，`detail` 为两行文字，断言 `RUN_INPUT` 的 `body` 是拼接后的单行正文；`error_detail` 继续用 `Private provider diagnostic`，并断言它不出现在正文里。
3. `delivery_failure_notice_from_preflight_uses_the_same_queue_without_recursing`：覆盖 `context_payload_too_large`（`origin=rovai`、带中文 `detail`）领取前失败，断言正文只到失败码为止。
4. `delivery_failure_notice_for_steer_does_not_end_or_interrupt_either_run`：断言插话准备失败的正文没有原文。
5. 其余断言旧正文的测试只更新期望字符串。

真实 Runtime 验收（隔离 `userData`）：A 派活给 B，B 的 Runtime 返回带可读原文的失败（比如额度用完，或者无效 API Key）。通过条件：A 被唤醒，A 的 ContextManifest 中通知正文与 §1 模板逐字一致，详情与 B 的失败 Run 公开详情按 §1 处理后的结果一致。

## 8. 实施记录

[Message Delivery v26](../../contracts/message-delivery-v26.md#失败通知) 定义新正文。[D127](decisions.md#v1-72-d127) 记录取舍，实际结果见[模型输入对照与验证](model-context-change-delivery-failure-notice-error-detail.md#实施与验证记录)。

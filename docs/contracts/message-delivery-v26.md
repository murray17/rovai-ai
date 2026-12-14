---
document_type: protocol-contract
contract: message-delivery-v26
authority: public-message-delivery-failure-notice-body
status: accepted
version: 26
source_version: v1.72
last_updated: 2026-12-13
---

# Message Delivery v26

继承 [v25](message-delivery-v25.md#失败通知) 的通知资格、去重、排队、可见范围和回复锚点。本版只替换新通知的正文。

## 失败通知

Core 发表通知时，按投递的 `claimed_agent_run_id` 读取领取它的 Run。仅当 Run 已 `failed`、`public_runtime_failure_json.origin` 不为 `rovai` 且 `detail` 有非空白文本时，附上这份公开详情。其余情况只写失败码。不得回退到 `summary`、`last_error_details_ref` 或原始日志。

| 情况 | 正文模板 |
| --- | --- |
| 有详情 | `Message #{sequence} to {recipient} failed ({code}): {detail}` |
| 无详情 | `Message #{sequence} to {recipient} failed ({code}).` |

`sequence` 为原消息序号，`recipient` 为收件人当前显示名，`code` 为投递的 `failure_code`，缺失或为空时写 `reason not provided`。详情中的每个换行符 `\n` 替换为一个空格。超过 500 个 Unicode 标量时取前 499 个并附 `…`。限制仅作用于详情。两个模板都省去原来的自动重试提示。

正文随系统消息一次写入。已发表的通知、已排队的投递和冻结输入沿用原文，无需迁移或补发。见[模型输入对照 R1](../versions/v1.72/model-context-change-delivery-failure-notice-error-detail.md)。

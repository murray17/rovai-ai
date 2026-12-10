---
document_type: protocol-contract
contract: camp-open-projection-v36
status: accepted
version: 36
source_version: v1.72
last_updated: 2026-12-09
---

# Camp Open Projection v36

继承 [v35](camp-open-projection-v35.md)。

## 内部投递通知

首屏、完整快照、历史分页和消息定位应用 [Message Delivery v25](message-delivery-v25.md#失败通知) 的可见性规则。消息和投递各自的集合与覆盖计数使用相同准入条件。回复详情遍历完整链以定位执行，正文、分页与回复数使用可见节点。

Run 的 `inputMessageIds` 和 `anchorMessageId` 记录实际输入。含内部通知的 Run 返回可选的 `sourceMessageIds`，按输入顺序和锚点顺序把通知换为其原消息 ID，再去重。原消息已删除时，用其 ID 和 `inputPreviews` 中的 `deleted` 状态呈现不可定位来源。展示标题取首个展示来源的 `inputSummary`。缺省字段沿用既有来源投影，空数组表示没有可展示的来源。删除确认、真实输入判断和回执关联使用实际输入 ID。该字段为向后兼容的增量，快照的 wire schema 版本保持原值。

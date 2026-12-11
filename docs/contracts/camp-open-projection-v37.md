---
document_type: protocol-contract
contract: camp-open-projection-v37
status: accepted
version: 37
source_version: v1.72
last_updated: 2026-12-11
---

# Camp Open Projection v37

继承 [v36](camp-open-projection-v36.md)。

公开消息新增可选的 `fromThread`。共用历史读取的来源 ID 与实时标题。作者行展示可进入的来源会话；来源删除时标题为 `null`，展示「已删除的会话」。目标会话的作者行和投递列表只展示本会话的 Run 信息。其余字段、覆盖计数和快照 wire 版本沿用 v36。[历史合同](camp-history-v20.md)

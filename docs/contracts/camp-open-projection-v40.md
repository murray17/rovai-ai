---
document_type: protocol-contract
contract: camp-open-projection-v40
status: accepted
version: 40
source_version: v1.72
last_updated: 2026-12-20
---

# Camp Open Projection v40

继承 [v39](camp-open-projection-v39.md)。

公开消息的结构化正文按 [Camp Message Send v36](camp-message-send-v36.md) 原样带出 `member_mention.mentionOnly`。快照与增量读取均保留每一处标记。只有实际接收者进入 `addressedAgentIds`，显示正文仍包含全部提及。旧消息不补字段，不改写历史投递。本次未改变快照的 `schemaVersion`。

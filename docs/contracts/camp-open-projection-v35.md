---
document_type: protocol-contract
contract: camp-open-projection-v35
status: accepted
version: 35
source_version: v1.72
last_updated: 2026-12-03
---

# Camp Open Projection v35

继承 [v34](camp-open-projection-v34.md)。

## 队员回复的执行入口

在群聊和一对一的公开时间线中，首屏、完整快照、历史分页和消息定位都可在队员消息上返回 `replyRun`。
Core 按 `sourceAgentRunId` 查找同一 Thread 中已成功、失败或取消的 Run，再取整个 Thread 中该 Run 序号最大的、未 tombstone 的队员消息。只有窗口包含这条消息时，才在它上面附带摘要。

摘要沿用 `id`、`status`、`lastReplyMessageId`、`createdAt` 和可空的 `startedAt`、`endedAt`。
消息读取时计算摘要，适用于已有群聊记录。字段缺省时界面省略执行入口。点击入口沿用现有 Run 详情读取；消息快照与分页的 wire schema 版本保持原值。

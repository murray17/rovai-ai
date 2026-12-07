---
document_type: protocol-contract
contract: run-process-detail-surface-v66
authority: conversation-run-presence-surface
status: accepted
version: 66
source_version: v1.72
last_updated: 2026-12-06
---

# Run Process Detail Surface v66

继承 [v65](run-process-detail-surface-v65.md)。本版调整删除输入后保留停止行时对插话的判断。

- 投递集合完整时，若 Core 返回的投递中有 `requestedMode=steer` 且 `targetAgentRunId` 为该 Run 的记录，
  保留符合既有展示资格的停止行。来源消息在较早的分页中也适用。删除插话后，Core 会从后续投递快照中排除其记录。
- `coverage.messageDeliveries.complete=false` 时沿用现有停止行保留资格。已载入的插话仍可用于一对一会话的执行行定位。

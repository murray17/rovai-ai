---
document_type: protocol-contract
contract: run-process-detail-surface-v65
authority: conversation-run-presence-surface
status: accepted
version: 65
source_version: v1.72
last_updated: 2026-12-06
---

# Run Process Detail Surface v65

继承 [v64](run-process-detail-surface-v64.md)。本版为 [v59](run-process-detail-surface-v59.md) 的停止行保留规则增加删除输入的例外。

- 先用全部公开 Run 选定每位队员最新的一次执行，再判断是否收起。主聊天收起 `status=cancelled` 且
  `cancelReasonCode=message_input_deleted` 的执行行，前提是 `inputMessageIds` 非空、每条输入的
  `inputPreviews[id].deleted` 均为 true、当前投递集合覆盖完整，而且该 Run 没有仍可见的插话绑定。
- 可见插话对应 `requestedMode=steer`、`targetAgentRunId` 为该 Run 的投递，来源消息已载入且未删除或撤回。
  `coverage.messageDeliveries.complete=false` 时沿用现有停止行保留资格。完整快照的投递集合视为完整。
- Desktop 和 Host Web 的群聊与一对一共用此规则。公开回复、图片、附件和文件变更卡各自保留，群聊执行历史
  仍使用已载入的 Run。一对一可通过末条公开答复上的执行入口查看对应过程。

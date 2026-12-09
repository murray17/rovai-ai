---
document_type: protocol-contract
contract: run-process-detail-surface-v68
authority: conversation-run-presence-surface
status: accepted
version: 68
source_version: v1.72
last_updated: 2026-12-09
---

# Run Process Detail Surface v68

继承 [v67](run-process-detail-surface-v67.md)。本版恢复会话、执行台和公开执行快照的步骤组摘要文案。

## 步骤摘要

步骤组收口后统一显示「已完成 N 个步骤」。N 是组内可见逻辑操作的总数，涵盖成功、失败、已停止、未执行及结果未知的步骤。展开后的 Tool 行显示各步骤结果。
父 Run 已取消时，组状态聚合将仍在运行或等待的步骤计为已停止，与展开后的逐步状态一致。

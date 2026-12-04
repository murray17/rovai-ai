---
document_type: protocol-contract
contract: run-process-detail-surface-v64
authority: conversation-run-presence-surface
status: accepted
version: 64
source_version: v1.72
last_updated: 2026-12-04
---

# Run Process Detail Surface v64

继承 [v63](run-process-detail-surface-v63.md)。公开会话继续按 [v53 的消息序号](run-process-detail-surface-v53.md#初始位置与公开回复)定位执行行。本版补充消息之间、首条消息之前及末条消息之后的局部展示顺序。

- 回复和其附属卡片占据原位。执行行紧接自己的回复或产物时，与完整输出组一起展示。失败或停止后保留的状态行也遵循这条规则。「你已中断」随原执行的公开结果展示。
- 相邻的独立执行行和无回复产物组按 Core 记录的时间升序排列。产物组取所属 Run 的 `endedAt`，独立执行行取 `startedAt`，尚未开始时取 `createdAt`。同一时刻先排产物组，同类按 Run ID 排列。
- 消息、任务卡、历史整轮停止记录及其他独立于此排序的时间线项划分区间。缺少有效排序时间的项也保留原位。每个区间单独排序，保留原始时间戳的小数秒精度。

Desktop 和 Host Web 共用此投影。顺序取自已有 Run 视图，重新打开会话和载入历史使用同一规则。

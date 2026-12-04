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
- 同一消息区间内，独立执行行按 `startedAt` 排，尚未开始时取 `createdAt`。无回复产物组取所属 Run 的 `endedAt`。任务卡、历史整轮停止记录和无执行来源的入队卡按各自的时间线 `createdAt` 参与升序排列。比较保留小数秒精度。
- 同一时刻，先按原有顺序展示这些独立事件卡，再展示产物组，最后展示独立执行行。并列的产物组或并列的执行行各自按 Run ID 排列。缺少有效时间的项保留原位，两侧各自排序。
- 启动锚点尚未载入时，执行行留在首条已载入公开消息之前，和该消息之前的独立项按同一规则排序。载入锚点后，按原冻结序号定位。

Desktop 和 Host Web 共用此投影。顺序取自已有 Run 视图，重新打开会话和载入历史使用同一规则。

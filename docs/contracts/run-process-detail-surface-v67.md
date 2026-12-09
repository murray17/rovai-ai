---
document_type: protocol-contract
contract: run-process-detail-surface-v67
authority: conversation-run-presence-surface
status: accepted
version: 67
source_version: v1.72
last_updated: 2026-12-07
---

# Run Process Detail Surface v67

本版统一会话与执行台的停止、失败和步骤摘要。执行行排序、保留资格与投递证据沿用 [v66](run-process-detail-surface-v66.md)。

## 停止、失败与恢复入口

- 已取消的 Run 显示常规字重的「已停止」。手动停止只显示状态。退出应用、定时任务超时和需要用户交互时，分别附上「应用已退出」「超过 1 小时」「后台无法等你确认」。
- 退出采用 `cancelReasonCode` 的 `app_shutdown_cancel_all` 或 `planned_shutdown_cancelled`、旧 `terminalReasonCode` 的 `planned_shutdown_cancelled`，以及定时任务取消原因 `interrupted`。定时任务的 `timeout`、`interaction_required` 各自对应超时和后台交互。
- 失败显示强调字重的「执行失败」及可读原因。停止用圆圈内实心方块，失败用带叉圆圈。两种形状供执行行、执行过程、回执、头像角标和定时任务历史共用。
- 具备资格时，会话执行行右侧显示图标和文字「继续」或「重试」。按钮按文字自然占宽，耗时位于独立的详情点击区。提交期间保留文字与尺寸，动作图标切换为忙碌状态并禁用重复提交。
- 执行台使用图标按钮，失败用循环箭头「重试」，取消用播放图标「继续执行」，正在核对回执时显示「确认提交结果」。执行台的停止入口称为「停止本次执行」。
- 手动停止的历史标记显示 12px 停止图标和「已停止」，并打开该次执行的详情。仅同一 Run 的行保留时才去掉重复标记。历史整轮停止事件由已载入执行的原因过滤，`timeout`、`interaction_required` 或 `interrupted` 的自动停止省略「你已在…后停止」。

## 步骤摘要

全部步骤成功时显示「已完成 N 个步骤」。其他终态显示步骤总数，并附上已停止和失败的数量。对于父 Run 已取消的组，聚合中的运行中、等待中计入已停止，与展开后的逐步状态一致。总量依据组内可见逻辑操作，适用于会话、执行台和公开执行快照。

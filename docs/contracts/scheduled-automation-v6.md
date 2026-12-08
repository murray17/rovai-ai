---
document_type: contract
contract: scheduled-automation-v6
status: accepted
target_version: v1.72
last_updated: 2026-12-07
---

# Scheduled Automation v6

本版定义执行记录的停止原因投影。定义、标题、调度和通知语义沿用 [v5](scheduled-automation-v5.md)。

## 读取投影

当 occurrence 为 `failed / execution_failed`，查询通过触发 Delivery 的 `claimed_agent_run_id` 查到关联 Run。旧按轮派发使用该 occurrence 的 `root_agent_run_id`。

| 关联的已取消 Run 的原因 | `AutomationRunSummary.reason` |
| --- | --- |
| `user_requested_agent_run_stop` 或 `camp_turn_cancelled` | `stopped` |
| `app_shutdown_cancel_all` 或 `planned_shutdown_cancelled` | `interrupted` |

其余情况按 occurrence 的已存储原因读取。执行历史、定义查询的 `lastRun` 和新生成的定义回执共用该投影。Agent 工具透传查询结果。状态、分页和通知聚合由 occurrence 及其通知记录给出。结算与渠道通知直接使用 occurrence 的持久原因。

## 历史显示

执行历史复用 Run 状态图形。已完成且通知正常时以勾标识，完整状态在可访问名称与标题中可读。通知失败以「已完成 · 通知失败」保留执行成功事实。手动停止显示「已停止」，后台停止附原因。时间、状态和短原因同行展示，窄栏可省略短原因并把状态与对话图标换到下一行。 [Automation 工作区](../ui/components/automation-workspace.md)

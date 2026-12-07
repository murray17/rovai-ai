---
document_type: contract
contract: scheduled-automation-v6
status: accepted
target_version: v1.72
last_updated: 2026-12-07
---

# Scheduled Automation v6

本版定义用户侧执行历史的停止原因。定义、标题、调度和通知语义沿用 [v5](scheduled-automation-v5.md)。

## 读取投影

当 occurrence 为 `failed / execution_failed`，用户侧的列表、详情 `lastRun` 与执行历史通过触发 Delivery 的 `claimed_agent_run_id` 查到关联 Run。旧按轮派发使用该 occurrence 的 `root_agent_run_id`。

| 关联的已取消 Run 的原因 | 用户侧 `AutomationRunSummary.reason` |
| --- | --- |
| `user_requested_agent_run_stop` 或 `camp_turn_cancelled` | `stopped` |
| `app_shutdown_cancel_all` 或 `planned_shutdown_cancelled` | `interrupted` |

其余情况按 occurrence 的已存储原因读取。状态、分页和通知聚合继续由 occurrence 及其通知记录给出。原始原因供结算、通知、Agent 工具和持久化命令回执使用。Renderer 把历史读取和定义保存回执分开合并。

## 历史显示

执行历史复用 Run 状态图形。已完成且通知正常时以勾标识，完整状态在可访问名称与标题中可读。通知失败以「已完成 · 通知失败」保留执行成功事实。手动停止显示「已停止」，后台停止附原因。时间、状态和短原因同行展示，窄栏可省略短原因并把状态与对话图标换到下一行。 [Automation 工作区](../ui/components/automation-workspace.md)

---
document_type: interface-contract
contract: execution-evaluation
version: 17
authority: context-regression-and-daily-trace-evaluation
status: accepted
source_version: v1.72
last_updated: 2026-12-10
---

# Execution Evaluation v17

继承 [v16](execution-evaluation-v16.md)。日报 Trace 使用 schemaVersion 2 与 metrics.definitionVersion 3。新的采集定义独立计算趋势比较键。历史统计与已登记的分析继续按原版本读取。

## 运行总体

在一个只读快照中，窗口总体涵盖结束边界前创建、并且在起始边界尚未结束的保留运行。结束时间恰好等于起始边界也纳入。新运行通过直接会话 ID 定位，旧运行通过轮次定位。自动化执行优先由会话 ID 关联，历史轮次保存的自动化执行 ID 提供后备归属。运行、工具与当前投递共用会话范围。尚未认领的投递按自身会话筛选。

顶层 `population.retainedRunsInWindow` 为过滤前的运行数。`selected` 使用实际导出运行行数。缺少会话 ID 的运行计入 `withoutThread`。有会话的运行先检查允许范围 `outsideThreadScope`，再检查显式排除 `excludedByThread`，最后检查自动化排除 `excludedByAutomation`。每项只计一次。`unaccounted` 为总数减上述五项。归属冲突且无法由当前自动化执行消解时，计入差额。日报核验差额、计数总和及运行明细长度。差额为正时记录实际漏采数，统计状态为 unavailable，后续准备可重试。全部运行有明确排除原因时，实际入选数可以为零。分析输入通过 `coverage.runPopulation` 提供这组计数。

## 当前交接与事件覆盖

当前投递源为 `camp_message_delivery`。消息作者为 agent、user、system 时，分别导出 `public_a2a`、`user_message`、`system_message`。续接导出为 `continuation`。仅队员消息的投递计入 A2A。waiting 映射 pending，claimed 映射 running，终态采用队列原值。等待认领时 `waitCondition` 为 queued，认领后使用目标运行的等待原因。消息关联只使用键、作者类型和来源运行 ID。队列没有的历史轮次、阶段、边、根运行、重试代数和派发尝试数均为 null。

`dispatchDisposition` 为 dispatch。失败率仍为当日接纳群组中 failed/(failed+settled)，终态覆盖计入 cancelled。原始 `facts.deliveryEvents` 和 `metrics.a2a.eventsInWindow` 为 null，`coverage.deliveryHistory` 为 `current_row_state_only`。失败事件样本组的 eligible 和 omitted 为 null，selected 为 0。旧 Trace 带有真实事件数组时仍按其原口径取样。[导出接口](user-automation-v8.md)

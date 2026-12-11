---
document_type: interface-contract
contract: user-automation
version: 8
authority: desktop-user-automation-and-evaluation-host
status: accepted
source_version: v1.72
last_updated: 2026-12-10
---

# User Automation v8

继承 [v7](user-automation-v7.md)。现有 `trace.export` 和 Core `executionTrace.export` 返回 Trace schemaVersion 2。顶层新增运行总体对账，当前投递事件历史为 null。归属、状态映射、采集异常和旧 Trace 兼容方式见 [Execution Evaluation v17](execution-evaluation-v17.md)。

原始导出继续限制为每类最多 5,000 行、整包最多 3 MiB。超限时返回 `trace_export_limit_exceeded`。授权、窗口、目标目录与显式过滤参数沿用既有接口。

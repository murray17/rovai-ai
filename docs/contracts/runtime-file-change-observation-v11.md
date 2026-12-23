---
document_type: contract
contract: runtime-file-change-observation
version: v11
status: accepted
source_version: v1.72
last_updated: 2026-12-23
---

# Runtime File Change Observation v11

继承 [v10](runtime-file-change-observation-v10.md)。本版只替换 v1、v6 和 v9 中启动和周期维护补录终态文件变化的约定。证据准入、来源水位、文件过滤、授权、存储格式与公开字段不变。

## 生成与恢复

- Core 在单个 Run 结束并确认文件事件已收完后生成卡片。取消或失败时无法确认收取完成，保留缺失状态，不提前写入 `no_changes`。
- Core 启动和周期维护均不遍历历史 Run 补卡。退出、中断或首次写入失败可能缺少卡片，不影响 Run 结果、消息或项目文件。缺卡不能证明没有发生文件改动。
- 迟到的有效文件证据仍使旧结果失效。已授权的 `agentRunFileChanges.get` 只重算指定 Run 和 execution epoch。重算失败保留已有的可读结果并标记 `isStale`。没有卡片时，重开会话不触发补录。
- 升级无数据库迁移，不重写历史卡片。已有卡片、详情和文件标识按原规则读取。

---
document_type: protocol-contract
contract: notification-episode-v15
status: accepted
version: 15
source_version: v1.72
last_updated: 2026-12-20
---

# Notification Episode v15

继承 [v14](notification-episode-v14.md) 的读取、确认和投递规则。只增加一次升级处置，Inbox 和 changes 的 `schemaVersion` 保持 11。

## 迁移 249

投影版本从 198 升至 199。以本库迁移 248 的 `schema_migration.applied_at` 为侧栏首次显示普通失败和单聊回复的边界。
直接从更早版本升级时先完成 248。按 UTC 时刻比较，只有 `occurred_at` 严格早于边界才可确认。同一秒及之后的记录保留。
无法解析时间或边界晚于迁移时间时保留未读。缺少必需的版本回执仍按[数据库准入规则](../architecture/availability-first-runtime.md#migration-switch)处理。

范围取自 [threadAttention 的有效来源](notification-episode-v14.md#读取与事件边界)，在会话聚合、最新单聊选择和 1,000 行限制之前筛选。
只处理当前用户未确认、未解决、未清除且来源有效的 `turn_failed`、`turn_incomplete`、`single_chat_reply`。
排除带 `interruption_kind` 的记录、未激活或归档及删除中的会话、结束或来源身份不匹配的单聊回复。

同一事务以迁移时间写入 `notification_occurrence_disposition.acknowledged_at` 和 `updated_at`。
沿用确认触发器更新 Episode、Journal 和事件，保留原 Occurrence，不补发提醒。完成记录 249 和投影版本一起提交。
回滚后从 248 重试。已完成的库不重复确认，新库直接写入 249。

入口和会话行见 [Current User Attention v12](current-user-attention-v12.md)。

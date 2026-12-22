---
document_type: protocol-contract
contract: notification-episode-v16
status: accepted
version: 16
source_version: v1.72
last_updated: 2026-12-21
---

# Notification Episode v16

继承 [v15](notification-episode-v15.md)，仅替代 [v9](notification-episode-v9.md#projection-and-actions) 中公屏本轮完成的动作选择规则。
Inbox 和 changes 的 `schemaVersion` 保持 11，沿用现有动作与字段。无数据库迁移，不补发历史提醒。

## 本轮完成

Core 读取 `round_completed` 时，使用该 Occurrence 在结算时记录的 `source_message_id` 和 `agent_run_id`。
Inbox 主动作和增量提醒动作遵循同一规则。

| 读取时的来源 | `kind` | `messageId` |
| --- | --- | --- |
| 同一会话中的来源消息仍存在，未删除且未撤回 | `open_camp_message` | 来源消息 ID |
| 没有来源消息，或消息已删除、撤回或不可用 | `open_agent_run` | `null` |

两种动作的 `agentRunId` 都指向结算 Run，继续用于可见来源判断。消息作者和结算 Run 的队员可以不同。
正文为空的消息仍可定位。[预览](notification-episode-v14.md#预览)不参与动作选择或确认。

点击通知时按投递时确定的动作导航。若通知发出后才删除来源消息，只提示原消息不可用。
保留原 Occurrence 的确认身份和先确认后导航的顺序。其他语义、去重规则与[升级处置](notification-episode-v15.md#迁移-249)不变。

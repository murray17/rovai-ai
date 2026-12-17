---
document_type: protocol-contract
contract: notification-episode-v14
status: accepted
version: 14
source_version: v1.72
last_updated: 2026-12-16
---

# Notification Episode v14

继承 [v13](notification-episode-v13.md) 未被本版更新的规则。Inbox 和 changes 的 wire `schemaVersion` 保持 **11**。
变化限于增量中可省略的预览和独立的只读方法。旧客户端忽略新字段，新客户端遇到缺失或空预览使用通用文案。
本版不改变 Journal 游标、恢复基线、支配规则、可见来源确认或偏好字段。

## 预览

`NotificationHeadsUpSignal.preview?: { messageId: string, authorDisplayName: string | null, summary: string } | null` 只在可投递的增量上生成。
`round_completed` 的 `messageId` 取该 Occurrence 的 `source_message_id`，由 Round 结算时确定最后可见的队员消息。
读取同一 Thread 的当前结构化正文及作者显示名，按提及摘要的规则生成纯文本。
`single_chat_reply` 的 `messageId` 取 `source_id`，校验它是原 Run 的最终消息，且 Conversation、Thread、Run 与队员身份一致，取原单聊正文。
超过 160 个 Unicode 标量时保留前 159 个并加省略号。正文为空、来源不匹配、删除或撤回时无预览。
历史 `turn_completed` 和其他语义无预览。预览不进入 Journal 和持久 Episode，不参与导航或确认。
Renderer 只用公屏预览的 `messageId` 匹配已准入的 `user_mention.action.messageId`。缺少 ID 时仍显示可用摘要，跳过这项去重。

## 读取与事件边界

`notifications.threadAttention` 无参数，以独立只读事务返回当前用户的会话数组。每个会话最多一行，按最近的有效来源排序，最多 1,000 行。

```ts
interface NotificationThreadAttention {
  threadId: string
  groupKey: string | null
  missionId: string | null
  pendingApproval: boolean
  pendingQuestion: boolean
  unreadFailure: boolean
  unreadSingleChat: NotificationSingleChatSource | null
}
```

目录分组使用 `directory:` 加项目路径，快速对话和使命的 `groupKey` 为空，使命另带 `missionId`。
仅包含已激活、未归档、未处于删除中的会话。四项全部为空或假时省略该行。先过滤和汇总，再截取上限。

- 审批看当前用户的 pending 状态。问题与 `nativeInteractions.notifications` 共用有效来源判定，排除已过期问题。两者不以是否看过提醒判断。
- 失败和单聊回复只计算未确认、未清除、未解决且来源可用的事项。已结束的单聊不参与。普通失败包括 `turn_failed` 和 `turn_incomplete`，排除带有 `interruption_kind` 的记录。中断继续走 `threadInterruptions` 和原确认边界。
- 单聊有多条未读时返回准入序号最大的原单聊身份。正文可见后按现有精确确认规则更新，下一次读取自然返回其余最新未读。
- 通知、原生问题和导航刷新触发重读。30 秒恢复轮询覆盖无事件的到期变化，与提醒开关独立。显示和关闭系统通知均不写入已读。点击沿用源动作和已有确认规则。

## 审批升级

Migration 248 将 projection schema 197 升至 198。仅重建新增审批和状态转回 pending 的两个准入触发器。
新增、同会话计数和聚合都按 `COALESCE(agent_run.camp_id, camp_turn.camp_id)` 选择 Thread，允许没有 Turn 的公屏 Run。
沿用审批资格校验、零到非零代次及恢复规则，不回填历史提醒，不改变偏好。

展示及可访问名称见 [Current User Attention v11](current-user-attention-v11.md) 和[提醒组件](../ui/components/notification-center.md)。

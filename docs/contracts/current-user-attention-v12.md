---
document_type: contract
name: Current User Attention
version: v12
status: accepted
source_version: v1.72
last_updated: 2026-12-20
---

# Current User Attention v12

继承 [v11](current-user-attention-v11.md) 的会话行、分组、优先级和可见确认规则。以下两点在桌面、Web 和手机端一致。

## 使命板入口

只在使命会话有待审批或待回答事项时显示手形。同一使命同时有两项时只算一个等待。
失败和未读仍各自按使命去重，未读包括已加载使命的 `hasUnread` 与会话的 `unreadSingleChat`。
入口保留最高优先级图标，悬停文字和可访问名称仍列出各类数量。

仅处于“需要你”列不会产生入口或卡片标记。使命状态转换仍按原通知偏好产生 `mission_needs_you` 提醒。

## 首次升级

[迁移 249](notification-episode-v15.md#迁移-249) 一次性确认引入侧栏标记前遗留的普通失败与单聊回复。
执行中断、手动未读、公屏回复水位、审批及问题不受影响。此后打开会话仍须实际看到失败终态或单聊最终正文才能按可见来源确认。

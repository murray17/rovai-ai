---
document_type: protocol-contract
contract: run-process-detail-surface-v61
authority: conversation-run-presence-surface
status: accepted
version: 61
source_version: v1.72
last_updated: 2026-11-30
---

# Run Process Detail Surface v61

继承 [v60](run-process-detail-surface-v60.md) 的执行行、执行卡、终态、插话和继续资格。多人会话普通投递的排队状态使用本节规则。

待领取的普通公开投递在 `status=waiting` 时检查本会话同一收件队员的 Run。存在 `queued`、`running` 或 `waiting` 的非单聊 Run 时，这条投递在等待上一轮。带 `waitCondition` 的旧公开待领取投递继续显示排队状态。

- 气泡回执只汇总确实排队的普通投递。空闲队员尚未领取时省去状态词和计数。汇总为空时省去回执，混合回执的详情仍列出每位有投递事实的收件人。
- 执行台保留待领取消息卡及输入操作。实际排队显示“排队中”。同一队员有未结束的公开 Run 时提示“等待上一轮完成”。空闲待领取时卡片状态位留空。领取后，`queued` 和初始化 Run 使用“启动中…”。
- 队员入口优先展示当前 Run 的状态。空闲待领取时入口状态位留空，读屏名称保留队员和打开执行过程的动作。

一对一会话、单聊与渠道卡片适用原展示规则。已绑定插话见 [Message Delivery v21](message-delivery-v21.md)。

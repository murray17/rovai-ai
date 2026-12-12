---
document_type: protocol-contract
contract: notification-episode-v13
status: accepted
version: 13
source_version: v1.72
last_updated: 2026-12-11
---

# Notification Episode v13

继承 [v12](notification-episode-v12.md)。

「本轮完成」只按所属会话的 Run 与本会话投递结算。在其他会话排队的 Delivery 由目标会话结算，来源会话完成本轮时即可提醒。

轮次优先取用户或外部主体消息的最小 ID。缺少这类消息时，取本轮 `origin_camp_id` 非空的消息的最小 ID。回程回答另起 Run 时可产生新提醒，插话并入原 Run 时沿用原轮次。同一消息给一人插话、给另一人排队时，各自所在轮次分别结算。

---
document_type: protocol-contract
contract: message-delivery-v27
authority: public-message-delivery-cross-thread
status: accepted
version: 27
source_version: v1.72
last_updated: 2026-12-13
---

# Message Delivery v27

继承 [v26](message-delivery-v26.md)。会话内的投递失败通知沿用该版的[正文与可见范围](message-delivery-v26.md#失败通知)。

跨会话发送仅在目标会话为有效 Agent 收件人创建普通 Delivery。领取、排队、原生会话接续和配置失败结算沿用普通调度，同一身份可在两个会话间收发。在目标会话的执行记录查看投递失败。只有本会话发送才产生原发送者的内部失败通知。[发送合同](camp-message-send-v34.md)

---
document_type: protocol-contract
contract: message-delivery
version: 21
status: accepted
authority: public-message-delivery-route-reconciliation
source_version: v1.72
last_updated: 2026-11-30
---

# Message Delivery v21

继承 [Message Delivery v20](message-delivery-v20.md) 的路由、投递阶段、插话回执与核对资格。

插话退回普通队列后，投递按 `requestedMode=start` 对应的普通消息排队规则显示。多人会话的回执和执行台依 [Run Process Detail Surface v61](run-process-detail-surface-v61.md) 判断排队状态。

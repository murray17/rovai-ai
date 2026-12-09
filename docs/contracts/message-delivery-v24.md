---
document_type: protocol-contract
contract: message-delivery-v24
authority: public-message-delivery-failure-notice-pause
status: accepted
version: 24
source_version: v1.72
last_updated: 2026-12-09
---

# Message Delivery v24

继承 [v23](message-delivery-v23.md)，暂停为新的最终失败生成队员通知。

## 失败通知

领取预检、Run 结算和插话准备按既有规则写入原 Delivery 的 `failed` 状态及失败码。暂停期间，Core 跳过发表 D115 系统回复及给原发送者创建 waiting Delivery 的动作。

此前按 v23 发表的系统回复仍属于公开历史。已有 waiting Delivery 按普通 FIFO 领取，已冻结或分发的输入按原版本恢复。暂停期间写入的失败终态无需迁移。恢复后仅为此后新结算的合格失败生成通知。

[模型输入和投递前后对照](../versions/v1.72/model-context-change-pause-delivery-failure-notice.md)

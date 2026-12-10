---
document_type: protocol-contract
contract: message-delivery-v25
authority: public-message-delivery-failure-notice-visibility
status: accepted
version: 25
source_version: v1.72
last_updated: 2026-12-09
---

# Message Delivery v25

继承 [v24](message-delivery-v24.md)，以下规则替换失败通知一节。

## 失败通知

Core 在领取预检、Run 结算或插话准备事务中按 [v23](message-delivery-v23.md#失败通知) 的资格、正文和去重规则生成内部系统消息。消息的作者身份为 `system` / `delivery-failure`。独立的 `requested_mode='start'` Delivery 仅向原发送者排队，按普通 FIFO 和批次预算领取，进入该发送者的 `RUN_INPUT`。

内部消息从公开时间线、投递列表及其覆盖计数、回复详情的消息和计数、会话分叉、队员历史和搜索、`SHARED_THREAD` 及其省略统计、`historyHint` 的额外消息判断中排除。队员的 `thread runs` 保留实际执行、排队及输入数量。实际队首或首条输入为内部通知时，`messagePreview` 为 `null`。历史活动仍由已有发表事件更新。

Run 锚点、实际输入和投递证据记录真实通知。公开回复的写入锚点为通知时，显式发送和 Runtime 自动发表都解析到同一 Thread 内仍可读的原消息。原消息不可用时省略回复锚点。用户展开执行时，由 [Camp Open Projection v36](camp-open-projection-v36.md) 提供可公开定位的来源。

暂停期间的终态无需迁移、失效或补发。恢复后仅为新结算的合格失败创建通知。已有等待投递沿用 FIFO，冻结输入沿用原恢复路径，旧回复关系不回填。

[确认的模型输入前后对照](../versions/v1.72/model-context-change-hidden-delivery-failure-notice.md)

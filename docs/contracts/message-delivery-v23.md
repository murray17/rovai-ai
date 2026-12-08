---
document_type: protocol-contract
contract: message-delivery-v23
authority: public-message-delivery-failure-notice
status: accepted
version: 23
source_version: v1.72
last_updated: 2026-12-08
---

# Message Delivery v23

继承 [v22](message-delivery-v22.md)。本版补充队员定向消息的失败结算。

## 失败通知

消息 Delivery 在领取、执行结算或插话准备中转为 `failed`，且无待执行的自动重试时，Core 在结算事务中发表一条公开系统回复，并只给原发送者创建一条 `requested_mode='start'` 的 waiting Delivery。原消息的 `origin_kind` 须为 `agent`，原发送者和收件人须为不同队员。原发送者须仍是活跃成员且未申请退出，会话须仍可写且未归档。

系统回复以 `delivery-failure:<失败 Delivery ID>` 作为唯一来源键。回复锚点是原消息，实际收件人只有原发送者。正文包含原消息 sequence、失败收件人的显示名和失败码。没有失败码时使用 `reason not provided`。完整正文模板见[已确认的模型输入说明](../versions/v1.72/model-context-change-delivery-failure-notice.md#变更后)。

`input_delivery_unknown` 和 `accepted_input_outcome_unknown` 保留原证据并跳过通知。取消、通知本身失败、旧失败记录或同一投递重复结算也跳过。新的队员发送会建立自己的 Delivery，仍可独立产生通知。

通知沿普通 FIFO 与领取预算推进。暂离时可入队，回到在席后才可领取。执行中的发送者在后续批次接收通知。系统回复遵循公屏历史与模型上下文的现有选择规则。

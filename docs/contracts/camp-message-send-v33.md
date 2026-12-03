---
document_type: protocol-contract
contract: camp-message-send-v33
authority: public-thread-message-send
status: accepted
version: 33
source_version: v1.72
last_updated: 2026-12-02
---

# Camp Message Send v33

继承 [v32](camp-message-send-v32.md)。本版取代 [v27](camp-message-send-v27.md) 对队员插话参数的限制。

当队员正在等待结果以继续工作时，用 `--to` 指定并唤醒该队员。如果消息用于其当前工作，例如纠正正在采用的做法或交回对方请求的结果，给 `--to` 加上 `--steer`。独立工作使用普通 `--to`。发送时没有可绑定的目标 Run，该收件人的投递按普通消息排队。Send 摘要与参数帮助见[已确认的上下文变更](../versions/v1.72/model-context-change-agent-steer.md)中的 C01 至 C03。

经当前 Run 授权的队员可用 `rovai send --to <agentId> --steer`。布尔输入 `steer` 默认关闭，打开时需要至少一个显式收件人。与 `publicOnly` 同用返回 `message.public_only_conflict`，缺少 `to` 返回 `message.invalid_input`。自身目标沿用 `message.addressing_invalid` 的 `self_target`。附件和用户提醒可以与插话一起发送。

同一发布事务只创建一条公开消息。仅对显式目标尝试绑定活动 Run，仅由正文提及的队员照常排队。同一队员同时出现在两处时只有一条 Delivery。首发在已有命令结果中记录 `steerBoundAgentIds`。首发与重放均按已保存的 `effectiveRecipients` 顺序生成逐人回执，旧命令缺少绑定列表时各收件人均为 `queued`。后续运行时结果按 [Delivery v22](message-delivery-v22.md) 结算。

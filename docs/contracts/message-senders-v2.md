---
document_type: protocol-contract
contract: message-senders-v2
status: accepted
version: 2
source_version: v1.72
last_updated: 2026-12-14
---

# Message Senders v2

继承 [v1](message-senders-v1.md)。

公开 RUN_INPUT、Steer、SHARED_THREAD 普通消息及 [Camp History v21](camp-history-v21.md) 逐条区分渠道 Owner 与群成员。Owner 仍为 `user/user` 并省略 senderName。群成员的完整发送者字段为 `{"senderType":"channel_member","senderId":"p_17","senderName":"林晓"}`。senderId 为内部 Principal ID，senderName 为非空姓名或「群成员」。同名不合并，移除授权不改变作者。

非批次 direct 的 CURRENT_INPUT.source 使用 `{"type":"channel_member","provider":"feishu","displayName":"林晓"}`，provider 也可为 lark。既有变体不变。不增加原始平台身份、寻址操作或授权能力。

输入领取或首次物化时在原事务从本地取名，跟随原证据冻结。新读取可取得新姓名，已保存的回执和输入按原字节恢复。见[模型变更 R2](../versions/v1.72/model-context-change-channel-group-guests.md)。

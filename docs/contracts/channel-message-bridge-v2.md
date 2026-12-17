---
document_type: protocol-contract
contract: channel-message-bridge-v2
status: accepted
version: 2
source_version: v1.72
last_updated: 2026-12-14
---

# Channel Message Bridge v2

继承 [v1](channel-message-bridge-v1.md)。

群成员申请及回复提醒遵循 [Feishu Channel v18](feishu-channel-v18.md) 和 [Lark Channel v2](lark-channel-v2.md)。未批准消息只在 [Core 申请表](channel-storage-v4.md) 暂存，原聚合传输记录保留。批准后按原绑定移交统一准入，入队消息进入既有附件和发布流程。拒绝、冷却、过期、关闭绑定丢弃的消息不下载附件。

执行台的 trigger 新增可选 channelMember。群成员的公开作者类型为 channel_member，使用其显示名。Owner 保持「你」，A2A 保持发信队员。

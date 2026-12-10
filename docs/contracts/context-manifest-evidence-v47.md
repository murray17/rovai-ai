---
document_type: protocol-contract
contract: context-manifest-evidence-v47
status: accepted
version: 47
source_version: v1.72
last_updated: 2026-12-10
---

# ContextManifest Evidence v47

继承 [v46](context-manifest-evidence-v46.md) 的选择、预算、冻结与接受边界。

| 输入 | Formatter | Manifest | Run Facts schema | Delivery Profile |
| --- | --- | --- | --- | --- |
| 非 batch，包括首次冻结的旧 `message_delivery` | 47 | 47 | 16 | 16 |
| 存量公开初始 claim 与已冻结的 Steer | 48 | 48 | 17 | 15 |
| 新公开初始输入与首次物化的 Steer | 49 | 49 | 17 | 15 |

v49 正常公开输入的可选 `replyTo` 是保存的回复父消息 ID。可选 `to` 遵循
[Message Mentions v2](message-mentions-v2.md)。无值时省略相应字段。输入证据的 `anchorMessageId`
仍记录当次输入的最后一条消息，继续用于原有证据和恢复边界。

Migration 244 将 projection schema 193 升至 194，扩展版本配对、RunInput、初始输入与 Steer 的准入
及附件授权。旧初始 claim 按领取时冻结的格式首次物化，已冻结输入复用原 Blob。旧 Run 上升级后才首次
物化的 Steer 独立使用 v49。版本与兼容对照见[已确认 R2](../versions/v1.72/model-context-change-message-to-reply.md)。

---
document_type: protocol-contract
contract: single-chat-v10
status: accepted
version: 10
source_version: v1.72
last_updated: 2026-12-15
---

# Single Chat v10

继承 [v9](single-chat-v9.md)。私聊草稿按 revision 接受 [Message Quotes v3](message-quotes-v3.md) 的 `set_user_note`。发送、排队、撤回编辑与重新发布保留对应快照。最近一次保存成功后用最新 revision 提交，允许仅批注发送。

当轮 `CURRENT_INPUT.message` 按 [ContextManifest Evidence v49](context-manifest-evidence-v49.md) 补入批注行。`single_chat.history` 按 [Built-in Tool Transport v50](builtin-tool-transport-v50.md) 返回结构化批注。

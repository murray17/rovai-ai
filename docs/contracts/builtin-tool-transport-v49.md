---
document_type: protocol-contract
contract: builtin-tool-transport-v49
authority: builtin-tool-transport
status: accepted
version: 49
source_version: v1.72
last_updated: 2026-12-11
---

# Built-in Tool Transport v49

继承 [v48](builtin-tool-transport-v48.md)。

Transport 与 CLI Command 为 49，能力为 `builtin_cli.transport.v49`，Agent Output 为 19。IPC 3 与 Envelope 2 继续适用。

`send` 和 `member list` 接受可选 `threadId`。跨会话插话由 Core 返回 `message.invalid_input`。任一端绑定渠道时返回 `message.cross_thread_unavailable`。发送回执按首次记录的 `invitedAgentIds` 对实际加入的收件人加 `invited: true`。历史回执沿用其已有字段。正常公开历史条目可带来源会话。[发送合同](camp-message-send-v34.md) · [历史合同](camp-history-v20.md)

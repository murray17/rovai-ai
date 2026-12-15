---
document_type: protocol-contract
contract: camp-history-v21
status: accepted
version: 21
source_version: v1.72
last_updated: 2026-12-15
---

# Camp History v21

继承 [v20](camp-history-v20.md)。`SHARED_THREAD`、`thread.read`、`thread.search` 及 `history.search` 在可见消息的 `quotes[]` 中返回 [Message Quotes v3](message-quotes-v3.md) 的可选 `userNote`。每条历史记录只返回已存正文与对应选文。历史批注不产生当轮请求行。

---
document_type: protocol-contract
contract: camp-history-v19
authority: public-camp-history-read-scope
status: accepted
version: 19
source_version: v1.72
last_updated: 2026-12-10
---

# Camp History v19

继承 [v18](camp-history-v18.md) 的读取范围、可见性、分页、排序和大小预算。新的正常 `thread.read`
条目使用可选的 `replyTo` 和 `to`。`replyTo` 是保存的直接回复父消息 ID，有值时写入。
`to` 按 [Message Mentions v2](message-mentions-v2.md) 写入。撤回占位沿用 `messageId`、`sequence`、
`withdrawn: true` 和 `displayText: "Message withdrawn"`。

回复链响应顶层包含 `threadId`、`mode: "reply_chain"`、`replyChainRootMessageId`、`direction`、
`items`、`nextCursor` 和 `hasMore`。定位与翻页继续使用请求中的 `replyChain` 和相应游标。
`thread.search` 与 `history.search` 的新成功结果仍为 `results` 和 `truncated`，条目省去 `anchorMessageId`。
搜索命中项的 `threadId` 和 `messageId` 可用于读取该消息或定位其回复链。

存档输出按 [Transport v48](builtin-tool-transport-v48.md) 保留原形态。新回复链测量保留所返回的消息 ID
和链根，查询锚点 `anchorMessageId` 为 `null`。规则与示例见[已确认的前后对照](../versions/v1.72/model-context-change-message-to-reply.md)。

---
document_type: protocol-contract
contract: camp-history-v22
status: accepted
version: 22
source_version: v1.72
last_updated: 2026-12-16
---

# Camp History v22

继承 [v21](camp-history-v21.md)。

Agent Output 21 为 thread.read 的三种读取模式和 thread.search、history.search 的普通消息新增 [channel_member](message-senders-v2.md) 封闭变体。必填非空 senderId、senderName，禁止混入旧 authorType 或 authorId。撤回占位维持旧形状。

只有经批准并已发布的普通消息可以进入历史。暂存和传输聚合不参与查询。权限、可见性、分页及原工具回执的恢复不变。[Transport 和 CLI](builtin-tool-transport-v50.md) 保持 50，IPC 3，Envelope 2。

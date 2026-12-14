---
document_type: protocol-contract
contract: camp-history-v20
authority: public-camp-history-read-scope
status: accepted
version: 20
source_version: v1.72
last_updated: 2026-12-11
---

# Camp History v20

继承 [v19](camp-history-v19.md)。

正常公开 `thread.read` 条目仅在跨会话入站时附带 `fromThread: {id, title}`。标题取读取时的来源会话标题；来源会话删除后保留 ID，标题为 `null`。回复链、分页和精确读取共用同一条目投影。撤回占位及搜索结果继续使用原有形状。

目标会话里，同一 Agent 从其他会话传入的消息计入额外公开历史。

---
document_type: contract
contract: navigation-search
status: accepted
version: v2
last_updated: 2026-12-06
---

# Navigation Search v2

继承 [v1](navigation-search-v1.md) 的请求、游标、匹配、提示与事务水位。线上 `schemaVersion` 仍为 1。

`navigation.search` 和 `navigation.searchMessages` 只在已激活且未归档、未进入删除流程的目标中匹配。名称、完整会话 ID、项目提示和公开消息使用相同条件。有本客户端 presence 的 Pending 草稿通过普通草稿入口按 ID 找回。使命沿用已有搜索与准入规则。

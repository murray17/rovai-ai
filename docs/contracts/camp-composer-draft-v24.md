---
document_type: protocol-contract
contract: camp-composer-draft-v24
status: accepted
version: 24
source_version: v1.72
last_updated: 2026-12-03
---

# Camp Composer Draft v24

继承 [v23](camp-composer-draft-v23.md)。本版只替换 v23 中队员资料页的查找顺序，其余规则不变。

队员资料页和会话内队员卡片的「发消息」按来源会话的项目或快速对话范围查找。打开本客户端最近编辑、有效名单恰好只有该队员的一份草稿；没有则新建只含该队员的空白草稿。不再打开已激活的一对一会话，也不把来源会话写入新草稿的输入。Core 的 `navigation.findCamp` 不再接受 `oneOnOneAgentId`。

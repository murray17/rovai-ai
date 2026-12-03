---
document_type: protocol-contract
contract: camp-composer-draft-v23
status: accepted
version: 23
source_version: v1.72
last_updated: 2026-12-02
---

# Camp Composer Draft v23

继承 [v22](camp-composer-draft-v22.md)。

有输入的普通 Pending 草稿随本机快照保存可选的 `pendingRoster`，包含成员 ID、默认队长、是否手选，以及选中团队时的 ID 和预期版本。打开草稿时恢复这些值，首发前才向 Core 写入有变化的名单。名单本身不计作草稿输入。旧草稿缺少这组字段时使用会话名册。

队员资料页按当前项目或快速对话范围查找。先打开已有的一对一会话，其次打开本客户端最近编辑、有效名单恰好只有该队员的一份草稿，最后才新建。

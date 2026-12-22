---
document_type: protocol-contract
contract: camp-composer-draft-v29
status: accepted
version: 29
source_version: v1.72
last_updated: 2026-12-20
---

# Camp Composer Draft v29

继承 [v28](camp-composer-draft-v28.md)。

## 提及与接收者

本地公开会话的 `ComposerDocument` 仍用版本 2。Member Atom 新增可选的 `mentionOnly?: true`。缺省时该处提及参与收件人计算。只改此字段也算正文编辑，比较、克隆、撤销、保存、失败恢复与提交快照均保留其值。旧数据无需改写。

按 [Camp Message Send v36](camp-message-send-v36.md) 逐人计算。取消或恢复勾选同时修改此人的所有 Member Atom。新插入的普通提及可以让同一个人重新接收。广播期间保留每处标记，移除广播后原选择重新生效。

有成员提及但没有接收者时，保留正文，禁用发送。用户可以勾选一人或新增普通提及。任何成员提及或广播都阻止补入上一条接收者。预览、提交、乐观消息和下一稿延续使用同一份收件人规则。只有已发表消息的唯一非队长显式接收者可成为延续对象。

点回复或补选时，清除这次选中的队员在正文里的所有标记，句首已有该队员时也要处理。回复队员时，[历史预览](input-history-v4.md)和[撤回回填](message-reedit-v4.md)在显示前对副本做同样处理。后续保存、发送按可见草稿计算，不能再清除标记。

复制、剪切输入框选区和复制已发消息时，写出的结构化内容省略标记。粘贴得到普通提及。内部恢复仍保留标记。

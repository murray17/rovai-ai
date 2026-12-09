---
document_type: protocol-contract
contract: camp-composer-draft-v24
status: accepted
version: 24
source_version: v1.72
last_updated: 2026-12-06
---

# Camp Composer Draft v24

继承 [v23](camp-composer-draft-v23.md)，替换其中队员资料页的查找顺序。

提及队员或所有队员即构成本轮输入，只有会话或使命引用、只有空白时仍为空输入。

会话内队员卡片和队员资料页的「发消息」共用草稿入口。卡片使用来源会话所在的项目，资料页使用当前项目。快速对话是独立范围。

在对应范围内打开本客户端最近编辑、尚未首发且有效名单恰好只有目标队员的草稿，保留已有内容。找不到时新建空白草稿，只选这名队员为成员和默认队长。打开后聚焦输入框。两个入口都不跳转到已激活的一对一会话，也不向输入框写入来源会话引用。

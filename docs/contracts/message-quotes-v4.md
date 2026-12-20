---
document_type: interface-contract
contract: message-quotes
status: accepted
version: 4
authority: immutable-message-excerpts
last_updated: 2026-12-19
---

# Message Quotes v4

继承 [v3](message-quotes-v3.md)，只替换历史消息的界面呈现规则。快照版本、发送校验、存储、模型输入和读取工具投影不变。

历史消息和回复详情在正文前提供[引用标签](../ui/components/conversation-composer.md#多段消息选文引用)。展开后按保存顺序显示选文和对应批注，来源缺失时两者仍可阅读。只发批注时不为默认收件人另建正文气泡。

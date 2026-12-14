---
document_type: protocol-contract
contract: thread-reference-v4
status: accepted
version: 4
source_version: v1.72
last_updated: 2026-12-13
---

# Thread Reference v4

继承 [v3](thread-reference-v3.md)，只替换 [v1](thread-reference-v1.md) 中「链接不会被升级成引用」的规则。决定见 [D129](../versions/v1.72/decisions.md#v1-72-d129)。

## 粘贴单个引用链接

提供引用候选的公开 Composer 在粘贴时，如果剪贴板纯文本去掉首尾空白后**恰好是一个**下列链接，就在光标处插入对应的会话或使命引用 Atom，结果与 @ 选择相同：

- `rovai://thread/<id>` 或 `rovai://mission/<id>`；
- 单个 Markdown 链接 `[标签](rovai://thread/<id>)` 或 `[标签](rovai://mission/<id>)`。

ID 必须合法，校验沿用 v1 的身份规则。`labelFallback` 依次取 Markdown 标签、剪贴板 HTML 中指向同一链接的锚文本，都没有时不设。

其余情况保持 v1：普通文本、混在其他文字中的链接、多个链接、来源正文，以及已经在草稿里的文字，都不会升级成引用。私聊和使命描述照旧不提供引用。

## 消息正文中的引用链接

消息正文 Markdown 中合法的 `rovai://thread/<id>`、`rovai://mission/<id>` 链接，只是显示为引用标记并可打开。消息内容、正文投影、选文引用（[Message Quotes v2](message-quotes-v2.md)）和模型输入都不变。

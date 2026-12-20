---
document_type: architecture
authority: message-quote-ownership-and-projection
status: accepted
last_updated: 2026-12-19
---

# 消息选文引用

[Message Quotes v4](../contracts/message-quotes-v4.md)拥有字段和可测试边界。选文与 Reply/路由仍然分离。

Renderer 在单条消息正文内提取选中的可见纯文本，保留 HTML 换行、表格分隔与代码空白，
排除操作、附件和引用卡片。仅提交 text 和可选 messageId，不维护原始正文对照、范围或跨端投影协议。
Core 直接保存 text；可选来源与作者只用于 UI 提示，查不到原消息不影响捕获。

引用由 Draft、Pending/edit 或发布消息拥有，不是正文 Atom，也不建立可读取来源仓库。
既有 mutation coordinator、私聊 revision、排队/编辑事务及迟到 ACK 隔离继续生效。
保存、发送、Context 和历史读取都检查承载消息的权限与可见性。来源消息的可见性不影响已保存选文的使用。

每段选文可以带一条用户批注。编辑按 quoteId 定位，提交前等待失焦或焦点内的写入完成。批注保存失败时保留编辑值并阻止提交。只写批注即可发送。正文、选文与批注分别保存。

Context 与消息读取工具的引用项包含 kind=message_excerpt、text 和可选的 userNote。选文与批注合计计入引用预算。当轮请求按选文序号补入批注行。读取历史时只返回保存的正文和结构化引用。
引用不触发来源父链、派发或 Skill。旧记录的新请求读取已保存文字；已冻结输入由现有恢复入口
复用原字节与证据，Runtime adapter 不重建引用。无历史重算、批量修复或兼容投影算法。

Renderer 在草稿和历史中复用[引用标签](../ui/components/conversation-composer.md#多段消息选文引用)。历史标签展开后逐段只读显示选文和对应批注。来源存在时尝试跳转并聚焦当前会话消息，不做摘要匹配、
字符定位或行高亮。无来源、原文变化和跳转失败只影响导航，选文保持可读、可保存、可发送。

SafeMarkdown 沿用 react-markdown，按 rehype-raw → rehype-sanitize 默认 schema 清洗，随后生成
可信 Mention、前缀与文件链接间距。未知标签按库默认规则处理，代码与转义保持字面值。
用户普通 Text 和结构化 Thread/Mission 标题按实际显示选择；整条复制仍使用原有正文。

---
document_type: protocol-contract
contract: camp-composer-draft-v27
status: accepted
version: 27
source_version: v1.72
last_updated: 2026-12-15
---

# Camp Composer Draft v27

继承 [v26](camp-composer-draft-v26.md)。草稿接受 [Message Quotes v3](message-quotes-v3.md) 的 `set_user_note`。找不到目标时返回 `quote.not_found`。移除引用同时移除其批注，清空批注保留选文。

提交前保存仍在编辑的批注。失焦与提交同时发生时等待同一次写入，保存失败或草稿冲突时保留编辑值并停止发送。恢复草稿校验快照版本与总字数，不能静默丢弃批注。

公共本机草稿含 v2 引用时，存储层写入 `content.quoteSnapshotVersion: 2`，使旧客户端按不兼容文档保护原稿并提示升级。新客户端读取时先移除标记再校验正文。清空最后一条批注后保存时省略标记。这个标记只存在于本机存储。

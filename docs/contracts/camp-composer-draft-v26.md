---
document_type: protocol-contract
contract: camp-composer-draft-v26
status: accepted
version: 26
source_version: v1.72
last_updated: 2026-12-14
---

# Camp Composer Draft v26

继承 [v25](camp-composer-draft-v25.md)。本版只调整长粘贴的写入准备和升级期间的移除行为。路径与删除归属见 [Camp Attachment v14](camp-attachment-v14.md)。

## 长粘贴

- Desktop Main 创建长粘贴前调用 `host.thread.prepareAttachmentOutputRoot({threadId})`。Core 校验会话存在且未进入删除流程，准备目录后返回绝对路径。移除时沿用 `host.thread.attachmentOutputRoot({threadId})`，只查询路径。两个入口都只供 Host 使用。
- Web 继续通过已验证编辑端的 `host.upload.pastedTextRoot` 准备目录。绑定新上传时仍要求生成文件位于当前 Thread 文件目录内。升级时已绑定的回执可以恢复，尚未绑定的旧路径可能需要重新粘贴。
- 已登记草稿按原 Source Ref 恢复和发送。移除时，如果文件在当前目录以外，返回 `retained`，保留原文件。Web 只撤销该编辑端的草稿登记。移除本身不会创建目录。Windows Desktop 新旧目录相同，继续按原保护和删除规则处理。
- 已进入发送流程的文件仍受原有保护。普通上传、短粘贴、编辑端身份及发布校验保持原规则。

---
document_type: protocol-contract
contract: file-preview-v29
status: accepted
version: 29
source_version: v1.72
last_updated: 2026-12-13
---

# File Preview v29

继承 [v28](file-preview-v28.md)。

跨会话消息中的相对文件链接以来源 Run 的实际执行目录为依据。来源会话已[受理删除](camp-permanent-deletion-v4.md#2-删除准入-fence)、来源 Run 已删除或复制会话后缺少来源 Run 时，预览返回现有的无法打开状态，避免误开目标项目里的同名文件。

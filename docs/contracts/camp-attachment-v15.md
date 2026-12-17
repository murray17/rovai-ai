---
document_type: interface-contract
contract: camp-attachment
version: 15
status: accepted
authority: live-source-attachment-download
last_updated: 2026-12-17
---

# Camp Attachment v15

继承 [v14](camp-attachment-v14.md)。本版扩展 Thread 文件目录的写入来源，替换渠道入站的落盘文件名规则。Source Ref、读取授权、Runtime 权限和历史视图保持原约定。

## Thread 文件目录

macOS / Linux 日常 Desktop 采用 `<Home>/.rovai/attachments/<threadId>/`。使用显式 Skill 目录的实例（含 Windows Desktop、隔离 Desktop 和各平台 Server）采用 `<data_dir>/attachments/<threadId>/`。在写入时确认会话存在且未开始删除，按需准备目录。创建会话、启动 Run 或读取已有路径均无需准备该目录。

| 来源 | 目录内的相对路径 |
| --- | --- |
| Desktop、Web 长粘贴 | `<uuid>.txt` |
| Web 普通上传 | `<uuid>/<安全文件名>` |
| 渠道入站 | `<provider>/<请求 ID 的 SHA-256>/<序号>/<安全文件名>` |

Web 每次准备使用新 UUID v4。渠道按原有请求和序号隔开同名文件，下载成功后写入安全名，不再额外添加 `file-`。跨版本重试部分完成的下载时，已写的旧文件保留，新消息引用新路径。已完成的消息不改写。

## 安全文件名

Web 普通上传和渠道入站使用同一规则。先按 `normalize_display_name` 将控制字符、路径分隔符、冒号和双向格式控制符替换成下划线，去除首尾空格和点，裁去首尾空白，截取前 120 个 Unicode 码点。再将 `< > " | ? *` 各替换成下划线。空名、`.` 和 `..` 不可落盘。

超过 255 个 UTF-8 字节时，在字符边界截短主名。最后一个点起至末尾不超过 16 字节（含点）时才保留该后缀，更长的后缀与主名一起截短。此前按码点截断已经丢失的后缀不还原。Windows 保留名不另行改写，写入失败由上传或下载入口报告。

Web 显示名沿用浏览器原名，渠道显示名沿用 `normalize_display_name` 的结果。读取和模型输入中的路径均以已登记的 `sourcePath` 为准。

## 生命周期

写入和清理拒绝父路径中的符号链接。失败或重放副本见 [Host Web v13](host-web-v13.md#失败与回执)。普通上传没有长粘贴的草稿删除资格。永久删除 Thread 时清理整个所属目录，分叉或其他会话中仍引用该路径的附件会随之失效。保留 v14 的历史目录清理范围，不沿 Source Ref 删除外部文件。旧 Web 临时文件不搬迁，不保证仍可用。Desktop 本机文件保留原路径。

取舍见 [D134](../versions/v1.72/decisions.md#v1-72-d134)。

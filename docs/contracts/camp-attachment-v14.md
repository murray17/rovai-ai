---
document_type: interface-contract
contract: camp-attachment
version: 14
status: accepted
authority: live-source-attachment-download
last_updated: 2026-12-14
---

# Camp Attachment v14

继承 [v13](camp-attachment-v13.md)。本版替换 [v10](camp-attachment-v10.md#默认输出目录) 的默认输出位置、Runtime 授权和对应的删除范围。文件发布、读取和下载仍按原记录与归属校验。

## Thread 文件目录

| 实例 | 长粘贴文本和渠道入站文件的位置 |
| --- | --- |
| macOS / Linux 日常 Desktop，使用 `--use-default-skill-library` | `<Home>/.rovai/attachments/<threadId>/` |
| 显式 `--skill-library-root` 的实例，含显式 userData、Windows Desktop、独立 Host 和各平台 Server | `<data_dir>/attachments/<threadId>/` |

Core 依据既有启动选择推导根。macOS / Linux 先解析已存在的 Home 或 data_dir 的真实路径，Windows 沿用传入的 data_dir 字符串。只拼接下级路径。启动时无需创建、解析或扫描附件目录。Desktop 启动、恢复和重试固定使用同一模式。

[历史视图根准入](camp-published-attachment-view-v1.md#1-root布局与准入)要求显式传入 `--runtime-camp-files-root`，禁止为该根推断共享 Home。该限制只管历史视图根，日常 Desktop 的 Thread 文件目录按上表推导。新文件不写入历史实例目录。新建 Thread 和 Run 准入均不检查或准备附件目录。

## 写入与删除

长粘贴和渠道入站下载在写入时检查 Thread 存在，且尚未进入删除流程。渠道继续校验来源、活动状态及下载任务，沿用各渠道子目录与命名规则。写入和清理都拒绝父路径中的符号链接。粘贴草稿见 [Composer Draft v26](camp-composer-draft-v26.md)。

已登记的 Source Ref 继续按原路径访问。升级不移动旧文件，不改写现有引用。永久删除会话时，原清理日志还负责清理 `<runtime-camp-files-root 的父目录>/attachments/<threadId>/`，与新目录相同时只清理一次。直接根据配置路径定位旧目录，即使从未建立历史视图也能清理。清理不会沿外部引用删除文件。

[Runtime 启动 v104](runtime-launch-and-verification-v104.md) 规定额外目录授权和 Host 复用。取舍见 [D130](../versions/v1.72/decisions.md#v1-72-d130)。

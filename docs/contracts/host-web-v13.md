---
document_type: protocol-contract
contract: host-web-v13
status: accepted
version: 13
source_version: v1.72
last_updated: 2026-12-17
---

# Host Web v13

继承 [v12](host-web-v12.md)，浏览器 `protocolVersion` 保持 7。Desktop 托管的 Web 和独立 Server 使用相同的上传流程。本版替换 [v2](host-web-v2.md#workspaces-uploads-and-resources) 的任意 multipart 字段顺序、私有系统临时文件和新上传由 OS 清理的约定，替换 [v7](host-web-v7.md) 的临时写入位置及 [v9](host-web-v9.md#生成文本上传) 的 `host.upload.pastedTextRoot`。历史回执按原路径读取。

## 上传准备

`POST /api/v1/uploads` 先传一个 `intent`，再传一个 `file`。缺失、重复、未知字段或文件先到返回 400 `invalid_upload`。文件先到时不准备目录。请求头中的命令 ID 仍须在绑定前与 intent 一致。

Host 将已验证的 Web 编辑身份及 UploadIntent 交给内部 `host.upload.prepare`。该方法不开放给浏览器，不接受客户端指定的落盘路径，不保留旧方法名。Core 校验 intent、会话和长粘贴的声明大小，按 [Camp Attachment v15](camp-attachment-v15.md) 准备 Thread 文件目录。

| Core 结果 | Host 行为 |
| --- | --- |
| `{"path":"<绝对路径>"}` | 检查 Thread 文件目录及上级，普通上传独占创建最后一级 UUID 目录，再以 `create_new` 写入，Unix 文件权限 `0600`。长粘贴直接在 Thread 目录创建文件。 |
| `{"path":null}` | 会话不存在或已进入删除流程。返回 409 `draft_changed`，不创建目录或文件，不清除此前同一命令可能已提交绑定的状态。 |
| 准备出错、结果缺失或结构无效 | 返回 400 `invalid_upload`。数据库、目录访问或 I/O 失败不能证明会话已删除。 |

每次准备使用新的 UUID。公开会话、一对一会话及待发送输入均采用普通上传路径。长粘贴采用 [Composer Draft v28](camp-composer-draft-v28.md) 的路径。保持四个上传并发、普通文件 30 MiB、长粘贴 25 MiB、流式 SHA-256、实际大小校验、超时和请求总额限制。路径不参与命令摘要。

## 失败与回执

Host 只清理本次创建成功的对象。绑定前中断、超限、摘要不符、会话失效、已确认未绑定或命令重放产生的重复副本均按此规则处理。删除前从文件的直接父目录开始向上拒绝符号链接，检查失败则保留。先删文件，再尝试删除本次创建的空 UUID 目录，不递归删除。长粘贴不删除 Thread 目录。

提交绑定后沿用原回执核对规则。结果未知保留文件，重放复用原引用。`uploads/reconcile` 优先查询 Core，查无回执时只有能确认未提交绑定的已结束尝试才返回 `unbound`，其余为 `unknown`。重试收到 `draft_changed` 时客户端可直接结算。

普通上传成功后，移除引用、发送失败或退出均保留文件。永久删除会话清理其 Thread 文件目录。旧临时文件不迁移，也不纳入新目录的清理。

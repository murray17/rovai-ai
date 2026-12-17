---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: accepted
revision: 5
confirmation_status: confirmed
last_updated: 2026-12-17
---

# Web 上传的附件改存 Thread 文件目录 R5

**浏览器上传的文件改为写入该会话的 Thread 文件目录 `<Thread 文件目录>/<uuid>/<安全文件名>`，不再写入系统临时目录。目标路径由 Core 给出，与长粘贴共用一个准备方法；`<uuid>/` 由 Host 写入前创建。文件跟随会话生命周期：系统清理临时目录不再影响它，永久删除会话时一并清理。旧文件不搬，旧路径不改。**

- 分支 `worktree-web-upload-thread-files`，基线 `main@7e668e324`。下文行号以此为准，实施前用 `rg` 重新定位。
- 变更范围：Host 的 Web 上传接收（`rovai-web`）、Core 的上传准备方法、Thread 文件的安全文件名，以及相关合同与验收脚本。不改数据库，不改 Desktop 本地附件，不改长粘贴与渠道入站的目录布局。
- Thread 文件目录的位置沿用 [D130](decisions.md#v1-72-d130)，见 [Camp Attachment v14](../../contracts/camp-attachment-v14.md#thread-文件目录)。
- 模型输入前后对照见[模型输入对照 r4](model-context-change-web-upload-thread-files.md)，用户已于 2026-12-16 确认 R5 与 r4，Windows 保留名维持不处理。

## 修订记录

R5（2026-12-16）根据第三轮评审修订：

- **会话已不在时，准备方法返回 `{"path": null}`，不再返回错误码（2.2）。** Core 的普通错误到 Host 只剩 `CORE_REQUEST_FAILED`，区分不出 `camp.not_found`。直接在结果里表达，数据库或 I/O 失败仍走错误，不会误判成 409。
- **返回 409 时不改上传尝试的状态（2.2）。** R4 写了「记为未绑定」，但尝试按请求头的 commandId 建档，请求头与 intent 的比对要等到接收完成之后，改状态可能写错别的命令，也会抹掉此前绑定结果未知的状态。客户端收到 `draft_changed` 就会结算，不依赖核对结果是 `unbound`，所以不改状态，也不调整校验顺序。
- **删除前的检查从 `<uuid>/` 本身开始（2.3）。**
- **说准文件名规则的效果（2.1）。** 先截 120 码点可能丢扩展名，这与现在相同；只有进入字节截短的名称才保证保留扩展名。旧版能否写入超长名称取决于文件系统，macOS 上可以写入，单段限 255 字节的文件系统（如 ext4）上会失败。
- **验证补上 HTML 预览验收脚本（7）。**

R4（2026-12-16）根据第二轮评审修订：

- **`<uuid>/` 改回由 Host 创建（2.2）。** R2 让 Core 在准备时创建，Host 被取消、没收到准备结果时，空目录无人清理。改为 Core 只返回路径，Host 先检查已存在的 Thread 文件目录及其上级，再以 `create_dir` 创建这一级。Host 没走到这一步，就不会留下目录。
- **安全文件名只去前缀，不改截断（2.1）。** R3 改了截断规则，渠道的落盘名和显示名会因此分叉，模型输入的变化也难以说清。改为沿用现有处理（含 120 码点截断），只去掉 `file-`。只有处理后仍超过 255 字节、以前必然写入失败的名称，才按字节截短并保留扩展名。渠道的显示名不变。处理结果为 `.` 或 `..` 时拒绝。
- **清理只删本次创建的对象，删除前复查上级路径（2.3）。** 文件只在 `create_new` 成功后、`<uuid>/` 只在 `create_dir` 成功后才归本次请求清理；删除前复用写入时的 symlink 检查，失败就不删。
- **准备时发现会话已删除，返回 409 `draft_changed`（2.2）。** 原来绑定被明确拒绝时返回 409，客户端会结算。提前到准备阶段失败后，如果返回 400 `invalid_upload`，恢复重试时客户端不会结算，页面会停在离线状态。长粘贴现在就有这个问题，一并修好。
- 渠道跨升级重试一行改写，不再说两份内容相同（3）。

未采纳：

- **另起任务等待准备结果、接管空目录。** 改由 Host 创建 `<uuid>/` 后，Core 准备阶段不再创建它，这个问题随之消失。
- **打开文件期间被取消，也要有人接收最终结果。** 最坏情况是 `<uuid>/` 里留下一个空文件，目录因此不被删除，随会话删除清理。写进第 8 节。
- **跨升级重试时复用旧的 `file-` 文件。** 只在升级前某次下载部分失败、升级后才重试时出现。这条消息还没交给队员，旧文件一般不会被改动。重试按新文件名重新下载即可，不加兼容分支。
- **渠道补测「目标已是目录」。** 只有文件名为 `.` 或 `..` 时，目标才可能是目录，2.1 已拒绝这两种名称，并补了单测。

R3（2026-12-16）：

- **文件名不再加 `file-` 前缀，Web 上传和渠道入站都去掉（2.1）。** 这个前缀来自渠道入站首版（`907317acb`），提交和合同都没有说明用途，代码也没有依赖。各来源本来就分在不同子目录：长粘贴在 Thread 文件目录下的 `<uuid>.txt`，渠道在 `<provider>/<请求哈希>/<序号>/`，Web 上传在 `<uuid>/`，Desktop 本机文件不复制。同名文件靠子目录隔开，前缀不起作用。去掉后，Agent 和用户看到的就是原名。两处共用同一条安全文件名规则，不再保留渠道单独加前缀的例外。
- 示例的 data_dir 改为默认的 `~/.rovai-server`，并说明 `~` 是运行 Server 的系统用户的 Home。

R2（2026-12-16）根据第一轮评审修订：

- **`<uuid>/` 目录改由 Core 创建（2.2）。** R1 让 Host 创建，但 Host 现有的父路径检查要求路径已存在，检查尚未创建的目录会报 ENOENT。改由 Core 在准备时创建 Thread 目录和这一级，Host 只检查已存在的父路径并写文件。
- **清理只删本次文件，再删空目录（2.3）。** 不再递归删除 `<uuid>/`。
- **安全文件名按字节限长并保留扩展名（2.1）。** 现有规则截取前 120 个码点，长中文名会超过单段 255 字节的上限而写入失败，截断还会丢掉扩展名。渠道入站共用这条规则，一并修好。
- **模型输入对照拆成独立文件，并补全**：投影后的 `mediaType` 是 `application/octet-stream` 而不是 `null`，补上一对一会话的 `SHARED_THREAD` 与 `CURRENT_INPUT.attachments`。
- **补齐文档同步清单（6）**，补充分叉会话共享路径（3）和删除会话与上传并发的边界（8）。
- 去掉 R1 中 Windows 保留名的边界：加了 `file-` 前缀后，`CON` 落盘为 `file-CON`，不会失败。

## 1. 现状与问题

### 1.1 各来源的附件存在哪

| 来源 | 写入方 | 位置 | 生命周期 |
| --- | --- | --- | --- |
| Desktop 选择本机文件 | 不写入，引用原路径 | 用户自己的文件 | 由用户管理 |
| Desktop / Web 长粘贴 | Rovai | Thread 文件目录 `<uuid>.txt` | 跟随会话 |
| 渠道入站文件 | Rovai | Thread 文件目录 `<provider>/<sha256>/<序号>/file-<名称>` | 跟随会话 |
| **Web 上传文件、图片** | Rovai（Host） | `<temp_dir>/rovai-web-upload-<64 位 hex>/source` | **由操作系统决定** |

Web 上传的路径来自 [uploads.rs:107](../../../crates/rovai-web/src/uploads.rs#L107) 的 `std::env::temp_dir()`。Linux 在未设置 `TMPDIR` 时为 `/tmp`，macOS 为 `/var/folders/…/T/`。Core 的 [`web_upload::bind`](../../../crates/rovai-core/src/web_upload.rs#L205) 把这个路径原样登记为 Source Ref，之后发送消息、Agent 读取、历史打开都直接使用该路径，不会转存。仓库里除创建处以外，没有任何代码引用 `rovai-web-upload`，所以永久删除会话也不会清理它。

这里的 Web 上传包括 Server 的网页端，以及 Desktop 开启 Web 访问后从手机或其他电脑上传的文件。

### 1.2 问题

1. **历史附件和 Agent 都会读不到文件。** 系统清理临时目录后（重启、`/tmp` 为内存盘、systemd-tmpfiles 或 macOS 按时间清理），消息还在，附件却打不开，Agent 按消息里的路径也读不到。2026-12-16 在一台长期运行的 Linux Server 上，查到一份 10 月 16 日通过 Web 上传的 6.3 MB HTML 已经丢失。该机 `TMPDIR` 未设置，`PrivateTmp=no`。
2. **不跟随会话删除。** 删除会话不会清理这些文件，它们只能等系统来清。
3. **和其他来源不一致。** 长粘贴和渠道入站已经存进 Thread 文件目录，只剩 Web 上传例外。
4. **文件名是 `source`，没有扩展名。** 模型能从 `attachments[].name` 看到原名，但 Agent 用工具读取时，很多工具按扩展名判断类型（PDF、图片等）。

### 1.3 原规则为什么用临时目录

[统一 Host 架构](../../architecture/unified-rust-host.md)规定「普通上传由 Core 接受后，OS 决定临时文件寿命」，沿用 [V1.40-D01](../v1.40/decisions.md#v1-40-d01) 的弱引用语义：Rovai 只登记路径，不接管文件。

这条语义放在 Desktop 上成立，因为 Desktop 引用的是用户自己的文件，文件在哪、何时删除由用户决定。Web 上传不同：Server 上的这份副本是 Rovai 自己生成的，用户看不到，也管不了，原件还在用户自己的设备上。这类文件的归属和长粘贴、渠道入站相同，都是 Rovai 写入的会话文件，应当一样跟随会话管理。本提案只改变 Rovai 自己写入的副本放在哪里，不改变弱引用语义本身：外部文件仍然只登记路径。

## 2. 规则

### 2.1 存放位置

```text
<Thread 文件目录>/<uuid>/<安全文件名>
```

Server 的 Thread 文件目录默认为 `~/.rovai-server/attachments/<threadId>/`，`~` 是运行 Server 的系统用户的 Home。例如以 `rovai` 用户运行时为 `/home/rovai/.rovai-server/attachments/<threadId>/`。指定 `--data-dir` 时随之改变。

改后 Thread 文件目录下各来源的位置：

```text
<Thread 文件目录>/
├── <uuid>.txt                      长粘贴（不变）
├── <provider>/<请求哈希>/<序号>/<安全文件名>   渠道入站（去掉前缀）
└── <uuid>/<安全文件名>               Web 上传（新增）
```

- **Thread 文件目录**沿用 D130：macOS / Linux 日常 Desktop 为 `~/.rovai/attachments/<threadId>/`，其他实例（含各平台 Server）为 `<data_dir>/attachments/<threadId>/`。
- **`<uuid>`** 由 Core 每次准备时新生成（UUID v4），**不使用 `commandId`**。同一 `commandId` 的重放会再次接收文件；如果路径由 `commandId` 决定，重放失败时的清理会删掉已绑定的原文件。每次生成新路径，重放的副本按现有规则单独清理，与长粘贴每次生成新 `<uuid>.txt` 一致。
- 子目录名是 UUID，不会和长粘贴的 `<uuid>.txt` 文件，或渠道的 `<provider>` 目录冲突。
- **安全文件名**与渠道入站共用一个函数，沿用渠道现有处理（[inbound_attachments.rs:298](../../../crates/rovai-core/src/channel/inbound_attachments.rs#L298)）：先经 `normalize_display_name`（[local_attachment_snapshot.rs:1059](../../../crates/rovai-core/src/local_attachment_snapshot.rs#L1059)），把控制字符、`/`、`\`、`:` 和双向控制符替换成 `_`，去掉首尾的空格和点，截取前 120 个码点；再把 `< > " | ? *` 替换成 `_`。只改三处：
  - **不加 `file-` 前缀。** 原规则落盘为 `file-<名称>`，改后直接用处理后的名称。
  - **仍超过 255 字节时截短。** 处理后的名称超过 255 字节（例如 86 个以上中文字符）时，保留扩展名（最后一个 `.` 及其后部分，含这个点不超过 16 字节；更长的后缀并入主名一起截短），按字符边界截短主名，使整段不超过 255 字节。255 字节以内的名称不受影响。以前这类名称在单段限 255 字节的文件系统（如 Linux 常见的 ext4）上写入失败，在 macOS 上能写入。
  - 120 码点截断照旧发生在前，超过 120 码点的名称可能丢掉扩展名，与现在相同。进入字节截短时，只保留截断后仍存在、且符合上述长度的扩展名。
  - **结果为 `.` 或 `..` 时拒绝。** 去掉前缀后，这两个名称会指向目录本身或上级目录。例如首尾是全角空格、中间是一个点的名称，处理后就是 `.`。Web 上传返回 400 `invalid_upload`，渠道按下载失败处理。
  - 显示名不变：Web 上传仍用浏览器给出的原名，渠道仍用 `normalize_display_name` 处理后的名称。路径末段和显示名可能不同，例如 `a?.pdf` 落盘为 `a_.pdf`，与现在只差前缀。
  - 渠道下载时的临时文件 `<uuid>.part` 与最终文件在同一个 `<序号>/` 目录里。最终文件名来自用户的原名，与随机 uuid 加 `.part` 重名的可能可以忽略，不另做处理。

### 2.2 写入流程

- **准备方法合并。** Core 的 `host.upload.pastedTextRoot` 改为 `host.upload.prepare`，接受所有上传目标，返回 `{ "path": "<目标文件绝对路径>" }`：
  - 两者都先通过 `prepare_attachment_output_root`（[storage_layout.rs:205](../../../crates/rovai-core/src/storage_layout.rs#L205)）确认会话存在且未进入删除流程，按需创建 Thread 文件目录。已进入删除流程时拒绝，不重建目录。
  - 长粘贴：返回 `<Thread 文件目录>/<uuid>.txt`，与现在 Host 自己拼出的路径相同；继续检查 25 MiB 上限。
  - 其他目标（公开会话、一对一、一对一待发送输入）：返回 `<Thread 文件目录>/<uuid>/<安全文件名>`，不创建 `<uuid>/`。
  - 会话不存在或已进入删除流程时，返回 `{ "path": null }`，不报错。现有检查本来就把两种情况合在一条查询里（`deletion_operation_id IS NULL`），不再细分。数据库、I/O 等其他失败仍作为错误返回。
- **Host 不再自己拼路径。** Host 对已存在的 Thread 文件目录及其上级沿用现有的逐级 symlink 检查（[uploads.rs:144](../../../crates/rovai-web/src/uploads.rs#L144)）。普通上传再以 `create_dir`（不递归）创建 `<uuid>/`。最后以 0600 `create_new` 写入文件。
- **准备时会话已不存在，返回 409 `draft_changed`。** Host 收到 `path: null` 时返回 409 `draft_changed`，与绑定被明确拒绝时的返回码相同（[uploads.rs:466](../../../crates/rovai-web/src/uploads.rs#L466)）。不改上传尝试的状态：尝试按请求头建档，此时请求头与 intent 还没比对；之前若有绑定结果未知的尝试，也应保持未知。客户端收到 `draft_changed` 会结算这次上传，即使在恢复重试中也是如此（[client.ts:905](../../../apps/web/src/client.ts#L905)）；而恢复重试时收到 `invalid_upload`、核对结果仍为 `unknown` 的，不会结算，页面会停在离线状态（首次提交收到 400，或重试后核对为 `unbound`，都会结算）。长粘贴共用此处理。其他准备失败仍返回 400 `invalid_upload`。
- **权限与长粘贴相同。** `<uuid>/` 沿用普通的目录创建方式，Windows 上不另外设置私有 ACL，与长粘贴、渠道入站一致。
- **intent 必须在 file 之前。** 写文件前需要知道会话，所以 multipart 先到 `file` 时返回 400 `invalid_upload`。长粘贴本来就有这项要求（[Host Web v9](../../contracts/host-web-v9.md)）。生产客户端从第一版起一直先发 intent（`b62752dd9`，2026-09-12，[client.ts:863](../../../apps/web/src/client.ts#L863)），所以不影响已打开的旧标签页。
- 上限、并发数、流式哈希、摘要校验、回执与 reconcile 都不变。

### 2.3 失败清理

清理时机不变，只是清理对象从临时目录换成新路径。Host 只清理本次请求创建成功的对象：文件在 `create_new` 成功后才归本次请求，`<uuid>/` 在 `create_dir` 成功后才归本次请求。

| 情况 | 长粘贴 | 普通上传 |
| --- | --- | --- |
| 绑定前中断、超限、摘要不符、会话失效、重放的重复副本、Core 明确未绑定 | 删除该文件（不变） | 删除该文件，再删除 `<uuid>/`（仅当为空） |
| 已提交绑定、结果未知 | 保留，等回执（不变） | 保留，等回执 |

- 删除前复用写入时的 symlink 检查，但从 `<uuid>/` 本身开始逐级向上检查（长粘贴从 Thread 文件目录开始）。检查失败就不删除，留到永久删除会话时由现有清理处理。
- 不递归删除目录。`<uuid>/` 里如果出现了其他文件，目录保留，留到永久删除会话时清理。

### 2.4 绑定与之后的生命周期

- `web_upload::bind` 不改。普通上传的 Source Ref 指向新路径。Core 不校验普通上传的路径，与现在相同（普通上传在 Core 里没有删除权限，只有长粘贴登记了删除资格）。
- 从草稿移除普通上传：不删文件，与现在相同，文件留到永久删除会话时清理。不为普通上传新增登记表。
- 发送失败、登出、退出：不删文件，与现在相同。
- 永久删除会话：整个 Thread 文件目录被删除，包括 Web 上传（现有清理逻辑，不改）。
- 删除单条消息、结束一对一会话：不删文件，与长粘贴、渠道附件相同。

### 2.5 明确不变

- 长粘贴的目录布局、`web_pasted_text_attachment` 登记、移除与发送保护。
- 渠道入站的目录布局、下载流程和显示名。落盘文件名按 2.1 去掉 `file-` 前缀。
- Desktop 本地附件。
- 30 MiB 上限、并发 4、上传恢复与回执语义。
- Runtime 授权：Thread 文件目录不交给 Runtime（D130），本提案不改。

## 3. 对现有用户的影响

| 场景 | 升级后 |
| --- | --- |
| 升级前上传、仍在临时目录的文件 | 不搬，Source Ref 不改，仍按原路径读取，以后仍可能被系统清理。 |
| 升级前已被系统清掉的文件 | 无法恢复，历史附件继续显示为失效。 |
| 升级后的新上传 | 写入 Thread 文件目录，Server 重启或系统清理临时目录都不影响。 |
| 升级瞬间正在上传 | 已绑定的按原回执恢复，文件仍在临时目录。未绑定的需要重新上传。 |
| 已打开的旧标签页 | 旧前端也先发 intent，可以照常上传。 |
| 磁盘占用 | Web 上传改占数据目录。从草稿移除但没发出去的上传会留到删除会话时清理。以前它们留在临时目录，也不会被 Rovai 删除。 |
| `/tmp` 为内存盘的 Linux | 大文件不再占内存。 |
| Desktop 的 Web 访问 | 从手机等设备上传的文件进入 `~/.rovai/attachments/<threadId>/`，与本机长粘贴同处。 |
| 分叉会话、跨会话引用 | 分叉共享原路径（[Thread Fork v1](../../contracts/thread-fork-v1.md)）。永久删除原会话后，分叉里的这些 Web 附件随之失效，与长粘贴、渠道附件现在的行为相同。以前同样的附件会被系统清理，只是时机不定。 |
| 受限权限的成员 | 与 D130 相同：Thread 文件目录不在额外授权范围内，非 bypass 的 Claude Code 等可能要求授权。原来的临时目录同样不在授权范围内，体验不变。 |
| 渠道入站的新文件 | 落盘名从 `file-报告.pdf` 变为 `报告.pdf`，显示名不变。旧文件和旧路径不动。处理后在 251–255 字节之间的名称，以前在单段限 255 字节的文件系统上写入失败，现在可以写入。超过 255 字节的名称按 2.1 截短。 |
| 升级前部分下载、升级后才重试的渠道消息 | 重试时重新下载到不带前缀的文件名，消息引用这份新下载的文件。旧的 `file-` 文件留在目录里，随会话删除一起清理。这条消息此前没有交给队员。 |
| 恢复重试时会话已被永久删除 | 返回 409，客户端结算这次上传，页面恢复正常。以前在绑定阶段才被拒绝，结果相同。 |

## 4. 模型上下文

本提案**触发**[模型上下文变更治理](../../development/model-context-change-governance.md)。完整前后对照见[模型输入对照 r4](model-context-change-web-upload-thread-files.md)。开发者明确确认该 revision 之前，不改实现和现行合同。

概要：Web 上传附件在公开会话 `RUN_INPUT`、一对一会话 `SHARED_THREAD` 与 `CURRENT_INPUT.attachments` 中的路径改变，长度也改变。渠道入站新文件的路径去掉 `file-` 前缀。领取的选择与预算算法不变，但入选结果可能因此变化。

## 5. 实现要点

- **Core**
  - [web_upload.rs:265](../../../crates/rovai-core/src/web_upload.rs#L265) 的 `pasted_text_root` 改为 `prepare`，按 2.2 返回完整文件路径，只创建 Thread 文件目录。会话不存在或正在删除时返回 `{ "path": null }`。
  - [application.rs:8756](../../../crates/rovai-core/src/application.rs#L8756) 的方法名改为 `host.upload.prepare`。Host 与 Core 同包发布，不保留旧方法名。
  - 把渠道入站的安全文件名抽成共用函数，按 2.1 去掉 `file-` 前缀，补上超过 255 字节时的截短和 `.`、`..` 的拒绝。渠道入站的 `target` 改用该函数的结果，显示名仍用 `normalize_display_name` 的结果。`normalize_display_name` 本身不改。
  - 模块注释「Ordinary uploads keep their source lifetime」改为说明普通上传跟随会话目录。
- **Host**（[uploads.rs](../../../crates/rovai-web/src/uploads.rs)）
  - 删除 `TemporaryUpload::create` 与 `temp_dir()`。`receive` 在 intent 缺失时直接失败（[uploads.rs:346](../../../crates/rovai-web/src/uploads.rs#L346) 的 file 分支）。
  - 普通上传先检查 Thread 文件目录的上级，再创建 `<uuid>/`，最后写文件。
  - `TemporaryUpload` 记录本次创建成功的文件和 `<uuid>/`。`Drop` 按 2.3 复查上级路径后，删除文件，再删除空目录。`retain` 语义不变。
  - 准备返回 `path: null` 时按 2.2 返回 409，不改上传尝试的状态。
- 数据库和前端都不改。

## 6. 文档同步

以下均在开发者确认模型输入对照之后进行。

- **Host Web v13**：普通上传写入 Thread 文件目录；intent 必须先于 file；准备方法改名为 `host.upload.prepare`。明示替换 v2 的「Either multipart field order is accepted」「private OS temporary file」、[v7](../../contracts/host-web-v7.md) 的「逐块写临时文件」和 [v9](../../contracts/host-web-v9.md) 的 `host.upload.pastedTextRoot`。
- **Camp Attachment v15**：Thread 文件目录的用途加入 Web 上传，写明各来源的子目录（2.1 的目录树）和安全文件名规则，包括渠道入站不再加前缀。
- **Composer Draft v28**：继承 v27，替换 [v26](../../contracts/camp-composer-draft-v26.md) 中长粘贴通过 `host.upload.pastedTextRoot` 准备目录的说法。
- **架构**：[统一 Host 架构](../../architecture/unified-rust-host.md)第 99、104 行，[Composer 架构](../../architecture/camp-composer-draft.md)第 105 行，[附件架构](../../architecture/camp-published-attachment-view.md)第 19 行的流程图（Web upload 不再经过临时 source）及准备范围。
- **Server 指南**：[server-preview.md](../../development/server-preview.md)第 107 行「普通外部上传仍沿用原临时文件规则」改为新位置。
- **决定**：新增 D134（R5 原拟用 D132，集成时主线已分配该编号），确认后翻为 accepted，同步[当前权威导航](../../decisions/CURRENT.md)。

## 7. 验证

- **Rust 单测**
  - `prepare`：长粘贴返回 `<root>/<uuid>.txt`；普通上传返回 `<root>/<uuid>/<安全名>`，且不创建 `<uuid>/`；两次调用路径不同；会话已进入删除流程或不存在时返回 `path: null`，且不建目录。
  - 安全文件名：255 字节以内的名称等于原规则去掉 `file-`；超长名称带 17 字节后缀时，后缀并入主名截短；86 个「中」加 `.pdf`（262 字节）时结果不超过 255 字节且以 `.pdf` 结尾；121 个 `a` 加 `.pdf` 时结果与原规则去掉前缀相同（先截 120 码点）；处理结果为 `.` 或 `..` 时拒绝。
  - `prepare` 在会话不存在、正在删除时返回 `path: null`；跨 Core → Host 的实际响应中，Host 据此返回 409，数据库失败时仍为 400。
  - 渠道入站：扩展现有用例 `inbound_attachments_gate_atomic_admission_and_survive_retry_without_duplicate_messages`，断言落盘文件名为原名、不带 `file-`。
- **Host HTTP**（扩展 [host-web.test.mjs](../../../scripts/lib/host-web.test.mjs)，不新建平行测试）
  - 原来用 `TMPDIR` 下的 `rovai-web-upload-*` 观察暂存文件（第 357 行），改为观察 `<dataDir>/attachments/<threadId>/` 下的 UUID 子目录；同时断言 `TMPDIR` 下不再出现 `rovai-web-upload-*`。
  - 绑定成功后 `sourcePath` 位于 Thread 文件目录，文件名等于按 2.1 处理后的安全文件名。
  - 中断、超限、摘要不符、重复 file 字段：不留文件和子目录。
  - 第 405 行「file-before-intent remains supported」改为断言返回 400 且不留文件；第 386–392 行先发 file 的中断用例改为先发 intent。
  - 重放：先发 intent 的重放返回 200，只清理重放副本，已绑定的原文件仍在。
  - 恢复、打开、读取上传文件照常通过；永久删除会话后，该上传的子目录被清理。
  - 向已永久删除的会话上传（普通上传和长粘贴各一次）：返回 409 `draft_changed`，不留文件和目录。
  - 同一 commandId 先前绑定结果未知、本次准备返回 409：`uploads/reconcile` 查无回执时仍为 `unknown`。
- **HTML 预览验收**（[host-web-html.test.mjs](../../../scripts/lib/host-web-html.test.mjs)）：第 73、191、240 行从 `TMPDIR` 下的 `rovai-web-upload-*/source` 定位上传文件，改为从 Thread 文件目录下的 `<uuid>/<安全文件名>` 定位；同级 CSS 写到同一个 `<uuid>/` 目录；等待取消清理的条件改为观察 `<uuid>/` 子目录。第 240 行取消前，等目标文件已有字节再取消，避开第 8 节所述打开文件期间的取消窗口。第 257 行重传成功后的计数同步调整。
- **隔离验收**（按[隔离流程](../../development/local-workflow.md)）
  - 隔离 Server 或 Desktop Web 访问下，用浏览器上传一个 PDF 和一张图片，发送。清空隔离 `TMPDIR` 并重启 Host 后，历史附件仍能打开和下载。
  - 默认权限下，Codex 与 Claude Code 能读出上传文件的内容。PDF 由 Agent 以自己的方式读取，记录结果即可。
  - 升级验收：在同一 data_dir 下，先用基线版本上传一个文件，再升级。旧附件仍按原临时路径可读，新上传进入新目录。删除会话时，新目录被清理，旧临时文件不受影响。

## 8. 不保证的边界

- **删除会话与上传并发。** 准备成功后、绑定前，会话在另一处被永久删除时，绑定会被拒绝（`camp.deletion_in_progress`）。Host 现在把这种拒绝当作完成，返回 `200 {"draft":null}`，界面上不出现附件。这是现有行为，本提案不改：用户此时正在删除整个会话，副本留在 Thread 文件目录内，随这次删除一起清理。以前同样的副本会留在临时目录里，等系统清理。
- 从草稿移除但未发送的上传会占用磁盘，直到会话被永久删除。
- Windows 保留名（如 `CON.txt`、`NUL.pdf`）在 Windows 上会写入失败，上传或渠道下载报错，需改名重发。以前渠道靠 `file-` 前缀避开了这类名字，这类文件名极少，不单独处理。
- 打开文件期间请求被取消时，文件可能已创建而 Host 不知道。此时 `<uuid>/` 里留下一个空文件，目录不被删除，随会话删除一起清理。
- 清理时只复查上级路径，不追踪 inode、不复核文件归属。能替换数据目录的进程本来就能改动其中任何文件。

## 9. 不做

- 不搬迁临时目录里的旧文件，不改写消息、草稿、Native Session 历史里的旧路径。
- 不为普通上传新增登记表或「移除即删除」。
- 不加后台清理任务，不清理 `/tmp` 里的旧 `rovai-web-upload-*`。
- 不改 Desktop 本地附件的弱引用语义。
- 不在提示词里告诉 Agent 新位置。

## 10. 实施与验收

2026-12-17，基于 `7e668e324` 完成 R5 和[模型输入对照 r4](model-context-change-web-upload-thread-files.md#实际验证结果)。取舍见 [D134](decisions.md#v1-72-d134)。同步了 [Host Web v13](../../contracts/host-web-v13.md)、[Camp Attachment v15](../../contracts/camp-attachment-v15.md)、[Composer Draft v28](../../contracts/camp-composer-draft-v28.md)、架构、开发指南和[当前权威导航](../../decisions/CURRENT.md)。浏览器协议仍为 7，未修改前端、数据库结构、Runtime 权限或提示词。

### 实施

- Core 用 `host.upload.prepare` 统一返回目标路径，只按需创建 Thread 根目录。共享查询区分会话缺失和操作失败，上传之外的调用者保留既有错误语义。Web 和渠道共用落盘名函数，显示名各沿原规则。
- Host 要求先收到 `intent`。检查已有父路径、独占创建 UUID 子目录、打开文件和记录归属在同一阻塞任务内完成。这样请求在打开期间取消时，任务仍能按最终的创建结果清理。失败清理从文件的直接父目录向上复查，只删本次文件和空子目录。绑定结果未知时保留副本。
- 旧路径不搬迁。普通上传从草稿移除后仍占空间，永久删除原会话会使共享同一源文件的分叉引用失效。第 8 节的准备后删除竞态与 Windows 保留名取舍维持原状。

### 第 7 节验收结果

macOS arm64，使用隔离的 Desktop 托管 Web、独立 Chrome 配置和合成文件。每组使用独立的 data_dir、Skill、MCP 和临时目录。升级前后在同一组内复用 data_dir。

| 场景 | 实测结果 |
| --- | --- |
| Core 准备 | 同一命令两次得到不同目标。普通文件只准备根目录，长粘贴直接返回根目录下的 UUID 文本路径，声明超过 25 MiB 被拒绝。会话缺失或正在删除返回空路径，不建目录。查询失败单独报错。 |
| 安全文件名与渠道 | 120 码点、UTF-8 边界、含点 16 和 17 字节后缀、非法字符、空名与点目录均通过。86 个“中”加 `.pdf` 实际上传保留完整显示名，落盘为 83 个“中”加 `.pdf`。飞书、钉钉入站重试用例验证图片与文档无附加前缀，模型引用指向落盘文件。另跑了 Lark 入站归属与投影用例。 |
| Host HTTP | `file` 先到返回 400，无新副本。普通上传使用 UUID v4 子目录和 `0600` 文件。30 MiB 正好可传。中断、超限、摘要不符、重复文件字段均无残留。另在写入中放入同级文件再中断，该文件及目录保留，仅半成品被删除。隔离 `TMPDIR` 未出现 `rovai-web-upload-*`。 |
| 重放、恢复和删除 | 遵守字段顺序的重放返回 200，只保留原件。恢复、打开、读取和长粘贴移除与发送保护通过。永久删除完成后目录消失。普通上传与长粘贴在删除中和删除后均返回 409 `draft_changed`。同一命令先前可能已绑定、回执又已删除时，重试后核对仍为 `unknown`。隔离库临时令准备查询失败，真实 HTTP 返回 400 `invalid_upload`。 |
| HTML 预览 | Chrome 打开 UUID 子目录内的 `interactive.html`，加载同级 CSS，修改后下载到当前内容。等目标文件已有字节再取消，重传后共 3 个成功目录，原半成品目录已消失。 |
| 浏览器与真实 Runtime | 默认权限下 Codex CLI 0.177.3、Claude Code 2.1.332 各读出一份 PDF 和一张 PNG 的随机码。两者都调用了 `pdftotext`。清空隔离 `TMPDIR`、重启 Host 后，四个历史附件均能打开、读取和下载，读取与下载的 SHA-256 均匹配原件。另验证了一对一直接发送和排队转正。 |
| 同目录升级 | 基线 Host 上传并发送 `old.txt` 后换成本次构建。旧附件仍可从原临时路径打开、读取和下载，新上传 `new?.txt` 写入新目录的 `new_.txt`，两份内容均匹配。永久删除会话清理新目录，旧临时文件保持原样。 |

### 回归与测试归属

- `pnpm test:rust:pr` 通过 263 项。下列定向命令通过 10 项，和工作区有重叠，另覆盖旧长粘贴、符号链接父路径、历史输入重放、预算、超限与脱敏。
- `pnpm test:host-web` 通过 13 项，`pnpm test:host-web-html` 通过 1 项，两组均无跳过。`pnpm exec vitest run apps/web/src/client-recovery.test.ts` 通过 20 项。
- `pnpm build:web`、`pnpm typecheck`、`cargo fmt --all -- --check`、`pnpm docs:check` 和 `git diff --check` 通过。

```sh
cargo test --locked -p rovai-core --features slow-tests --lib -- \
  web_upload:: thread_file_names_preserve inbound_attachments_gate_atomic \
  thread_file_writes_and_cleanup_refuse wrong_provider_hosts_are_rejected \
  sanitizes_runtime_errors_without_exposing_paths claimed_legacy_batch_keeps_its_format \
  public_history_budget_is_shared oversized_first_input_keeps_context_payload_too_large_failure
```

新增两项 Rust 用例的最小验证命令为 `cargo test --locked -p rovai-core --lib -- web_upload::tests::prepare_only thread_file_names_preserve`。未停用或移除既有测试。

| 合同归属 | 旧实现无法满足的输入 | 独立验收理由 |
| --- | --- | --- |
| [上传准备](../../../crates/rovai-core/src/web_upload.rs) | 普通上传的完整路径、同一命令重放、会话删除与查询失败的区分 | 原用例只负责移除旧长粘贴登记。用临时 SQLite 和目录同时观察删除标记、查询错误和建目录副作用，纯路径函数无法证明三者的关系。 |
| [Thread 文件名](../../../crates/rovai-core/src/local_attachment_snapshot.rs) | 多字节超长名称、长后缀、规范化后仅剩点的名称 | 旧渠道测试验证下载和消息准入。显示名与落盘名的双重边界由一张纯函数输入表覆盖，渠道继续扩展原有用例。 |

本轮未在 Windows 或 Linux 原生运行，未连接真实渠道租户。Windows 保留名不做特殊处理。

### 合入主线时的复核

2026-12-17，集成 `main@c6dc2d170`。主线已为群成员授权、桌面通知分配 D132、D133，上传决定改用 [D134](decisions.md#v1-72-d134)。主线的模型输入版本变化见[对照 r4 的集成记录](model-context-change-web-upload-thread-files.md#合入主线时的版本核对)。

- `pnpm test:rust:pr` 通过 264 项。上述定向命令增加 `single_chat_materializes_conversation_input context_contract::tests:: group_guest_requires_one_authoritative_card` 后通过 13 项。Desktop 构建、类型检查、格式检查和文档检查通过。
- `pnpm test:host-web` 通过 13 项。`apps/web/src/client.test.ts` 和 `apps/web/src/client-recovery.test.ts` 共通过 55 项。
- Chrome 复跑发现，点击取消时原上传可能已绑定。HTML 验收按回执分别检查两种结果。未绑定时先等原目录消失，再检查重传文件。已绑定时重新选择原文件必须复用原目录。两种结果均核对完整内容和最终目录数。修订后 `pnpm test:host-web-html` 连续三次通过未绑定路径。另在隔离页面延迟交付 Host 的真实 200 回调，验证已绑定路径通过。

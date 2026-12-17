---
document_type: model-context-change
version: v1.72
change_id: web-upload-thread-files
revision: 4
confirmation_status: confirmed
confirmed_revision: 4
confirmed_by: User（看过 r4 全文与 Codex 第四轮复核后明确确认，Windows 保留名维持不处理）
confirmed_at: 2026-12-16
implementation_status: implemented
review_baseline: 7e668e324
last_updated: 2026-12-17
---

# Web 上传改存 Thread 文件目录：模型输入对照 r4

对应 [R5 提案](web-upload-thread-files-proposal.md)。只记录模型能看到的变化，存储与实现见提案。

r4 相对 r3：渠道路径的变化按新旧末段实际字节差描述，不再一律写少 5 字节；旧版能否写入超长名称取决于文件系统；列出改后不再投递的名称；Web 的验证改为断言处理后的安全文件名。

r3 相对 r2：渠道入站只去掉 `file-` 前缀，不再改截断规则，显示名不变；更正第 4 条和预算的描述。

r2 相对 r1：文件名去掉 `file-` 前缀，渠道入站同样去掉（见下文第 4 条）；示例改用默认 data_dir。

下文例子：Linux Server 以 `rovai` 用户运行，data_dir 为默认的 `~/.rovai-server`，即 `/home/rovai/.rovai-server`（25 字节），`TMPDIR` 未设置。会话 `rvcamp_01m9…`（33 字节），通过浏览器上传 `task-capability-review.html`（27 字节）。

## 变更前

**1. 消息附件元素。** 公开会话的 `RUN_INPUT`（含插话）和一对一会话 `SHARED_THREAD` 中，入选消息的 `attachments` 元素为：

```json
{"name": "task-capability-review.html", "mediaType": "application/octet-stream", "path": "/tmp/rovai-web-upload-<64 位 hex>/source"}
```

Source Ref 没有媒体类型时，投影为 `application/octet-stream`（[context.rs:5773](../../../crates/rovai-core/src/context.rs#L5773)）。PNG、JPEG、WebP 上传按文件头识别为对应类型。

**2. 一对一会话的当前输入。** 一对一会话和待发送输入转正时，`CURRENT_INPUT.attachments` 是路径字符串数组（[context.rs:6268](../../../crates/rovai-core/src/context.rs#L6268)）：

```json
"attachments": ["/tmp/rovai-web-upload-<64 位 hex>/source"]
```

路径固定 93 字节，与文件名无关。

**3. Claude Code 报错。** 公开失败详情按通用规则把临时目录替换为 `<temp>`（[runtime_failure.rs:466](../../../crates/rovai-core/src/runtime_failure.rs#L466)）：

```text
Permission denied: <temp>/rovai-web-upload-<64 位 hex>/source
```

**4. 渠道入站文件。** 飞书、Lark、钉钉收到的文件，附件元素为：

```json
{"name": "<显示名>", "mediaType": "…", "path": "<Thread 文件目录>/<provider>/<请求哈希>/<序号>/file-<安全名>"}
```

- `<显示名>` 是 `normalize_display_name` 的结果（截取前 120 个码点）。
- `<安全名>` 是显示名再把 `< > " | ? *` 替换成 `_`，例如 `a?.pdf` 的路径末段为 `file-a_.pdf`。
- 路径末段 `file-<安全名>` 超过文件系统的单段上限时写入失败，这条消息不会交给队员。单段限 255 字节的文件系统（如 ext4）上会失败；macOS 上更长的名称也能写入。

## 变更后

**1. 消息附件元素：**

```json
{"name": "task-capability-review.html", "mediaType": "application/octet-stream", "path": "/home/rovai/.rovai-server/attachments/rvcamp_01m9…/<uuid>/task-capability-review.html"}
```

**2. 一对一会话的当前输入：**

```json
"attachments": ["/home/rovai/.rovai-server/attachments/rvcamp_01m9…/<uuid>/task-capability-review.html"]
```

- 路径长度为 `len(data_dir) + 84 + 文件名字节数`，文件名为处理后的原名，不超过 255 字节（提案 2.1）。本例从 93 字节变为 136 字节。
- macOS / Linux 日常 Desktop 开启 Web 访问时，前缀为 `<Home>/.rovai/attachments/`；其他实例按 D130 为 `<data_dir>/attachments/`。
- `name` 和 `mediaType` 不变。
- 只影响升级后的新上传。旧消息的路径来自已存的 Source Ref，保持原值。

**3. Claude Code 报错。** data_dir 在 Home 下时按通用 Home 规则替换：

```text
Permission denied: <home>/.rovai-server/attachments/rvcamp_01m9…/<uuid>/task-capability-review.html
```

不在 Home 下且未命中其他通用脱敏规则的 data_dir 以原文出现，与 D130 相同。

**4. 渠道入站文件：**

```json
{"name": "<显示名>", "mediaType": "…", "path": "<Thread 文件目录>/<provider>/<请求哈希>/<序号>/<安全名>"}
```

- `name`、`mediaType` 和目录层级不变。路径末段按新旧实际结果计算，分三种情况：
  - **`<安全名>` 不超过 255 字节（绝大多数文件）**：末段只去掉 `file-`，路径少 5 字节。例如 `a?.pdf` 的末段从 `file-a_.pdf` 变为 `a_.pdf`。
  - **`<安全名>` 超过 255 字节**：保留截断后仍存在、含末点不超过 16 字节的扩展名（更长的后缀并入主名），按字符边界截短主名，末段不超过 255 字节，与旧末段的差值取决于名称。例如 86 个「中」加 `.pdf`，旧末段 267 字节，新末段 253 字节，路径少 14 字节。
  - **以前在单段限 255 字节的文件系统上写入失败的**（`<安全名>` 超过 250 字节）：现在能写入，这条消息首次交给队员。macOS 上这类名称以前就能写入，按前两条分档：251–255 字节的少 5 字节，超过 255 字节的按实际差值计算。
- 改后不再投递的名称：
  - `<安全名>` 为 `.` 或 `..`，以前加上前缀能写入，现在按下载失败处理；
  - Windows 保留名（如 `CON.txt`）在 Windows 上，以前加上前缀能写入，现在写入失败。
- 旧渠道文件的路径保持原值。

**对预算的影响。** 领取的选择、排序和字节预算算法不变，预算按序列化后的实际字节计算。每条 Web 上传附件的路径变化为 `len(data_dir) - 9 + 文件名字节数` 字节，本例多 43 字节。渠道附件按新旧末段的实际字节差计算，绝大多数少 5 字节，超长名称可能更多。一次领取的入选结果可能因此变化。入选结果变化时，`historyHint` 随之变化（[claim.rs:190](../../../crates/rovai-core/src/context/claim.rs#L190)）。首条输入本身超过预算时，沿用现有的 `context_payload_too_large`（[delivery_queue.rs:791](../../../crates/rovai-core/src/delivery_queue.rs#L791)）。路径最多增加几百字节，相对 262144 字节的预算，正常消息不会因此触发。

## 明确不变

- Bootstrap、Charter、成员身份、工具说明不变，不提示 Agent 新的文件位置。
- `RUN_FACTS` 不含该目录，不变。
- 附件元素的字段、顺序和省略规则不变，`CURRENT_INPUT.attachments` 仍是路径字符串数组。
- 长粘贴、Desktop 本地附件的路径不变。渠道入站的目录层级不变。
- 领取的选择、排序与预算算法，`historyHint` 的生成规则，`context_payload_too_large` 的判定规则都不变。
- 队员投递失败通知的资格、模板和截断规则不变。

## 版本轴

AgentRun Formatter、ContextManifest、Context Delivery Profile、Run Facts 的版本都不变。路径是消息数据，报错原文是 Run 的公开失败详情，都不是格式变化。

## 迁移与兼容

- 不加迁移，不改写已存消息、草稿和 Source Ref 的路径。
- 已排队或已冻结的输入按存下的内容投递。
- 不重建旧的 Native Session，不补发 Bootstrap。

## 验证

- 浏览器上传后发送到公开会话，`RUN_INPUT` 的 `attachments[].path` 为 `<data_dir>/attachments/<threadId>/<uuid>/<安全文件名>`，末段等于按提案 2.1 处理后的结果；`mediaType` 与升级前相同。
- 一对一会话和待发送输入转正时，`CURRENT_INPUT.attachments` 中为新路径。
- 渠道入站的新文件：`name` 与升级前相同；`<安全名>` 不超过 255 字节时，路径等于升级前的路径去掉 `file-`；超过时末段不超过 255 字节并保留扩展名。
- 升级前的旧消息路径（Web 上传与渠道）保持原值。
- 负向：`TMPDIR` 下不出现 `rovai-web-upload-*`；长粘贴路径仍为 `<Thread 文件目录>/<uuid>.txt`。
- 真实 Runtime 验收：ContextManifest 中的附件路径与新目录一致，Formatter、ContextManifest、Delivery Profile 的版本号与升级前相同。

## 二次确认

2026-12-16，用户看过 r4 前后对照，并收到 Codex 第四轮复核（未发现 P1）后明确确认 r4。用户同时决定 Windows 保留名（如 `CON.txt`）按简洁优先维持不处理，即第 4 条所列「改后不再投递的名称」保持不变。实施按 R5 提案与本对照 r4 进行。

## 实际验证结果

2026-12-17，按已确认的 r4 完成实施。基线 `7e668e324`。在 macOS 隔离 Web 会话中核对了四次真实 Run 的消息引用、ContextManifest 和冻结输入。存储与回归命令见 [R5 实施与验收](web-upload-thread-files-proposal.md#10-实施与验收)。

| 输入 | Formatter | ContextManifest | Delivery Profile | Run Facts Schema |
| --- | --- | --- | --- | --- |
| 公开会话，两次批量输入 | 51 | 51 | 15 | 17 |
| 一对一，直接发送与待发送输入转正 | 52 | 52 | 16 | 16 |

以上版本与基线一致。Bootstrap Formatter 保持 6，Session Charter 保持 29。`context_contract.rs`、`context_delivery.rs`、上下文投影、领取和预算实现均未修改。没有数据库迁移、旧消息重写、历史输入重建或新目录授权。

1. **公开消息。** 浏览器分别向 Codex CLI 和 Claude Code 发送 PDF 与 PNG。四个 `RUN_INPUT.messages[].attachments` 元素的 `path` 与 Source Ref、清单 `attachment_refs_json` 一致，均为 `<data_dir>/attachments/<threadId>/<uuid>/<安全文件名>`。`name` 保留原名，PDF 为 `application/octet-stream`，PNG 为 `image/png`。两个 `RUN_FACTS` 均不含附件路径。
2. **一对一。** Codex 首次收到的 `SHARED_THREAD.recentMessages` 中，公开消息的两个附件与原 `RUN_INPUT` 一致。直接发送的 `direct.txt` 和返回 `single_chat.pending_input_queued` 后转正的 `queued.txt` 各自出现在 `CURRENT_INPUT.attachments` 中，均为仅含一个路径的字符串数组，逐项等于私聊消息 Source Ref。第二次没有新的共享内容，按原规则省略 `SHARED_THREAD`。这两次输入均省略空的 `RUN_FACTS`。私聊本地来源沿用冻结输入中的路径，清单的 `attachment_refs_json` 均为空数组。
3. **报错与预算。** Rust 回归验证 Home 下的附件路径按 `<home>` 脱敏、旧版已领取输入保留原格式、历史预算与首条输入过大仍按既有规则处理。两次公开 Run 均成功，未人为制造真实 Claude Code 权限错误。
4. **渠道。** 飞书、钉钉的入站与重试测试核对显示名、无附加 `file-` 的路径末段及投影。Lark 的入站归属和附件投影通过。macOS 本地写入并读回新旧末段，251 字节安全名由 256 降到 251 字节，86 个“中”加 `.pdf` 由 267 降到 253 字节，120 个“中”由 365 降到 255 字节。差值按实际字节计算。旧渠道兼容另用基线库构造 `feishu/<请求哈希>/0/file-legacy.txt` 历史引用，升级后已存引用逐字节一致，打开、读取与下载通过。该项使用隔离样本，未连接渠道租户。

| 真实 Run | 结果 |
| --- | --- |
| Codex CLI 0.177.3，`7e8209ea-d99d-4154-9054-5bee9f2feb38` | PDF `390930`，PNG `217954`，均与合成文件匹配。 |
| Claude Code 2.1.332，`c86ec484-b084-4b05-ab34-46f3f8940fa5` | PDF `304852`，PNG `745481`，均与合成文件匹配。 |
| Codex 直接发送，`194c2413-7db6-47a2-9dde-9d3b8fbd3c23` | 文本随机码 `259378` 匹配。 |
| Codex 排队转正，`cd33ab5a-4d80-47f6-ba07-c8e6ba9eaf3c` | 文本随机码 `711052` 匹配。 |

随机码仅写入合成文件，发送正文不含答案。两种 Runtime 均按默认权限读取，没有额外授权。新上传未生成 `rovai-web-upload-*` 临时目录，长粘贴保持 `<Thread 文件目录>/<uuid>.txt`。基线 Web 历史附件在同库升级后仍按原临时路径读取，系统日后清理该路径仍会使旧引用失效。

### 合入主线时的版本核对

2026-12-17，集成 `main@c6dc2d170`。上表保留基线 `7e668e324` 上四次真实 Run 的实测值。并行合入的[群成员作者变更](../../contracts/context-manifest-evidence-v50.md)已将公开批次的 Formatter / ContextManifest 提升到 53 / 53，一对一提升到 54 / 54。Delivery Profile 与 Run Facts Schema 保持上表数值。本次上传改动与该主线相比没有调整版本、投影和预算代码。集成后通过了版本常量、一对一输入物化、渠道附件投影、旧版领取重放及预算回归，未重新调用外部模型。

---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: accepted
revision: 5
confirmation_status: confirmed
last_updated: 2026-12-14
---

# Thread 文件目录去掉实例哈希，不再交给 Agent R5

**macOS / Linux 日常 App 的 Thread 文件目录改为固定的 `~/.rovai/attachments/<threadId>/`，其他实例改为 `<data_dir>/attachments/<threadId>/`，由 Core 按启动模式自行推导，不新增启动参数。这个目录只存 Rovai 自己写入的文件，在写入时按需创建，不再作为额外可写目录交给 Runtime，也不参与 Host 复用判断。旧目录里的文件原地不动，所有旧路径继续有效。**

- 分支 `worktree-thread-files-root-proposal`，基线 `main@9c3dc7cd2`。下文行号以此为准，实施前用 `rg` 重新定位。
- 变更范围：Core 的 Thread 文件目录推导、创建与删除，Runtime 启动参数与兼容性 digest，以及 Desktop 创建长粘贴时改调准备方法。
- 用户已确认（2026-12-13）：
  - 目录全局固定，不需要实例哈希；
  - 目录不再交给 Agent；
  - 旧文件不搬、不改库，接受新旧两处并存。
- 用户已在本机手动删除 2023 个非日常实例目录，不属于本提案的实施内容。

## 修订记录

R5（2026-12-14）根据第四轮评审修订，不恢复 `--thread-files-root`：

- **不对尚未创建的附件目录做 canonicalize。** macOS / Linux 先把已存在的 Home 或 data_dir 解析成真实路径，再拼 `attachments`，否则经过软链接的路径（如 macOS 的 `/tmp`、`/var`）会被逐级 symlink 检查拒绝。Windows 用 `--data-dir` 原值，与旧推导的路径字符串完全一致，不会出现 `\\?\` 前缀导致的比较失败。目录不存在不影响启动。
- **Desktop 在创建 CoreClient 时就确定 Skill Library 参数。** 现在初始化异常后的恢复路径调用无参的 `core.start()`，隔离实例会退回 `--use-default-skill-library`，误用日常 Skill Library。这是现有问题，R4 之后还会让它误用日常附件根。在构造时确定即可同时修好两者，不需要恢复独立参数。
- **Server 在所有平台（包括 Windows）都会变更目录**，表格已注明。
- **验收**：默认权限下，新旧附件都能被 Agent 实际读到，作为通过标准；Windows Desktop 增加旧草稿移除验收。
- 模型输入对照升到 r3：Claude 报错里的 Home 仍被通用规则替换为 `<home>`。

R4（2026-12-14）：

- **去掉 R3 新增的 `--thread-files-root` 启动参数。** R3 的交叉校验规定，每种启动模式只允许一个附件根，这个参数因此没有可选值，是多余的。改由 Core 按已有的 Skill Library 参数推导（见 2.1）。Desktop、脚本、Server 都不用改启动方式；也不存在传错值的可能，交叉校验随之去掉。
- **Server 和 `rovai-host` 的新目录同样去掉实例哈希**，改为 `<data_dir>/attachments`，处理方式与 Desktop 相同。兼容性评估见 2.1。

R3（2026-12-14）根据第二轮评审修订：

- **按需创建拆成"查询"和"准备"两步。** 移除草稿只查询路径，不创建目录。
- **Core 交叉校验附件根与启动模式。** `~/.rovai/attachments` 只能与 `--use-default-skill-library` 搭配使用，`<data_dir>/attachments` 只能与 `--skill-library-root` 搭配使用。复制数据库会让 threadId 相同，因此隔离不能只靠 threadId 唯一。
- **改为触发模型上下文治理。** 前后对照见[模型输入对照 r1](model-context-change-thread-files-root.md)。
- **第 3 节补充**受限权限下读取新附件的影响，并把几处过于绝对的描述改准确。
- **改升级验收的做法：** 在隔离环境里用旧版本造数据，保持 HOME 和 userData 不变，再升级；同时覆盖旧实例只有 `attachments` 的情况。

R2（2026-12-14）根据评审意见修订：

- **撤回 R1 对执行记录过滤的删除。** 这条过滤针对的是 Run tmp，不是 Thread 文件目录，R1 判断错了。
- **撤回 R1 对 runtime-files 根的迁移，以及相应的准入改动。** runtime-files 根只在写历史附件视图时才会懒创建，新实例本来就不会生成这个目录，不需要迁移。
- **新增：Thread 文件目录按需创建。** 老会话升级后，还没运行就先粘贴长文本时，不会因为目录不存在而失败。
- **新增：** Run 不再准备 Thread 文件目录；Web 旧粘贴草稿的移除改为按 `retained` 处理；Core 限制 `--thread-files-root` 只能取两个位置。
- **修正：** "每个老会话多重启一次 Host"的说法不成立，因为升级本来就会重启 App。

## 1. 现状与问题

### 1.1 目录从哪来

macOS 上 Desktop 用 `SHA-256(域前缀 + canonical userData 路径)` 派生实例 key，拼出
`~/.rovai/instances/v1-<64 位 hex>/runtime-files`（[core-client.ts:190](../../../apps/desktop/src/main/core-client.ts#L190)），
通过 `--runtime-camp-files-root` 交给 Core。

Thread 文件目录取 runtime-files 根的父目录，再拼 `attachments/<threadId>`（[storage_layout.rs:155](../../../crates/rovai-core/src/storage_layout.rs#L155)）。
所以日常 App 的实际路径是：

```text
~/.rovai/instances/v1-ea1b03…（共 67 个字符）/attachments/rvcamp_…/
```

runtime-files 根本身是可选的：Core 准入时不创建它（[camp_attachment_view.rs:353](../../../crates/rovai-core/src/camp_attachment_view.rs#L353)），只在写历史附件视图时才懒创建。
因此新实例在 Home 下只会留下 `attachments`。2026-12-14 本机新出现的 8 个实例目录都只有 `attachments`，可以印证这一点。

Windows Desktop 的 Thread 文件目录是 `<data_dir>\attachments\<threadId>`，没有实例哈希。

### 1.2 谁在用这个目录

| 用途 | 写入方 | 位置 |
| --- | --- | --- |
| Desktop 长粘贴文本存为 `.txt` | Rovai | [index.ts:2147](../../../apps/desktop/src/main/index.ts#L2147)、[local-composer-attachments.ts:401](../../../apps/desktop/src/main/local-composer-attachments.ts#L401) |
| Web 长粘贴文本存为 `.txt` | Rovai | [web_upload.rs:264](../../../crates/rovai-core/src/web_upload.rs#L264)、[uploads.rs:126](../../../crates/rovai-web/src/uploads.rs#L126) |
| 渠道（飞书、Lark、钉钉）入站附件下载 | Rovai | [inbound_attachments.rs:274](../../../crates/rovai-core/src/channel/inbound_attachments.rs#L274) |
| Agent 的交互稿、构建产物、trace 等 | Agent | 经由下面的可写目录授权 |

Desktop 和 Web 写长粘贴文本前，都假定目录已经存在。这个目录是新建会话时创建的。

交给 Runtime 的方式：

| Runtime | 授权方式 | 兼容性 digest / 复用条件 |
| --- | --- | --- |
| Codex | `thread/start`、`thread/resume` 的 `runtimeWorkspaceRoots`（[codex.rs:1319](../../../crates/rovai-core/src/codex.rs#L1319)） | `attachmentOutputRoot`（[codex.rs:1751](../../../crates/rovai-core/src/codex.rs#L1751)） |
| Claude Code | 启动参数 `--add-dir`（[claude.rs:700](../../../crates/rovai-core/src/claude.rs#L700)）；启动前检查目录存在（[claude.rs:544](../../../crates/rovai-core/src/claude.rs#L544)） | 随 Host 启动参数 |
| ACP 类 | `--add-dir` 与 `additionalDirectories`（[acp.rs:9473](../../../crates/rovai-core/src/acp.rs#L9473)） | `attachmentOutputRoot`（[acp.rs:8103](../../../crates/rovai-core/src/acp.rs#L8103)）；复用时还直接比较目录（[acp.rs:7837](../../../crates/rovai-core/src/acp.rs#L7837)） |
| Pi | 不授权 | 参数存在但未使用（[pi.rs:347](../../../crates/rovai-core/src/pi.rs#L347)） |

每次 Run 准入时，都会先准备这个目录（`verified_camp_runtime_authorization`）。目录不可写时，连纯文本对话也会失败。

现行 ContextManifest 不再把该目录写进模型输入，只有 manifest ≤ 45 的旧冻结输入重放时还会渲染
`attachmentOutputRoot`（[context.rs:4258](../../../crates/rovai-core/src/context.rs#L4258)）。

### 1.3 问题

1. **路径长。** 67 个字符的实例段会出现在 Agent 回复、执行记录和用户看到的文件路径里。
2. **显式 userData 的实例永久残留。** 开发、验收、测试实例的临时 userData 删掉之后，Home 下的 `attachments` 还在。
   2026-12-13 在一台日常机器上查到 2024 个实例目录，只有 1 个属于日常 App。路径规则同时存在于
   Desktop 和验收、smoke 脚本（[runtime-camp-files-root.mjs](../../../scripts/lib/runtime-camp-files-root.mjs)）。
3. **交给 Agent 的价值很低。**
   - 所有 Runtime 的成员默认权限都是全放开，例如 Codex 是 `danger-full-access` + `never`（[agent_runtime_adapter.rs:839](../../../crates/rovai-core/src/agent_runtime_adapter.rs#L839)），本来就能读写任意位置。
   - `rovai send --files` 接受任意路径（[team_tool.rs:4736](../../../crates/rovai-core/src/team_tool.rs#L4736)），交付不依赖这个目录。
   - 交给 Agent 却要付出代价：Runtime 启动参数、兼容性 digest、Host 复用比较、Claude Code 启动前检查、Run 准入都要跟着这个目录走。

实例哈希原本用于让共用 `~/.rovai` 的多个实例互不干扰。正常情况下 threadId 是以 UUIDv7 编码的 TypeID，
删除会话也只删自己那个 threadId 的目录（[storage_layout.rs:206](../../../crates/rovai-core/src/storage_layout.rs#L206)），不扫描整个目录。
唯一的例外是复制数据库：副本里的 threadId 和原库相同。所以只有日常 App 使用共享根，其他实例一律放在自己的数据目录里，由 Core 按启动模式推导（见 2.1）。这样不需要实例哈希。

## 2. 规则

### 2.1 目录布局

Core 根据已有的 Skill Library 启动参数（[application.rs:29596](../../../crates/rovai-core/src/application.rs#L29596)）推导新目录的根，不新增参数：

| Skill Library 参数 | 实际使用方 | 新 Thread 文件目录 |
| --- | --- | --- |
| `--use-default-skill-library` | 只有 macOS / Linux 日常 Desktop | `<解析后的 Home>/.rovai/attachments/<threadId>/` |
| `--skill-library-root` | 显式 userData（dev、验收、测试）、Windows Desktop、Server、`rovai-host` | `<data_dir>/attachments/<threadId>/` |

- macOS / Linux：先把已存在的 Home 或 data_dir 解析为真实路径，再拼 `attachments`。现有的写入和删除会逐级拒绝 symlink，旧推导也是基于解析后的 Home，所以必须先解析。
- Windows：用 `--data-dir` 原值拼接，保持与旧推导相同的路径字符串。
- 三者都不对 `attachments` 及以下尚未创建的部分做 canonicalize，目录不存在不影响启动，首次写入时创建（见 2.2）。

旧 Thread 文件目录仍按现在的规则，由 `--runtime-camp-files-root` 推导为 `<runtime-files 根的父目录>/attachments/<threadId>/`，只用于读取和清理。它只是一个路径字符串，不要求目录存在。

各实例的结果：

| 实例 | 新目录 | 旧目录 | 新旧是否相同 |
| --- | --- | --- | --- |
| macOS / Linux 日常 Desktop | `~/.rovai/attachments/…` | `~/.rovai/instances/<哈希>/attachments/…` | 不同 |
| macOS / Linux 显式 userData | `<userData>/attachments/…` | `~/.rovai/instances/<哈希>/attachments/…` | 不同 |
| Windows Desktop | `<data_dir>\attachments\…` | `<data_dir>\attachments\…` | 相同。Desktop 用同一个 `dataDirectory` 原值拼 `--data-dir` 和 runtime-files 根（[core-client.ts:195](../../../apps/desktop/src/main/core-client.ts#L195)），新旧路径字符串一致 |
| Server（所有平台，默认 data_dir 为 `~/.rovai-server`） | `~/.rovai-server/attachments/…` | `~/.rovai-server/instances/<哈希>/attachments/…` | 不同 |
| `rovai-host`（data_dir 由 `prepare` 指定） | `<data_dir>/attachments/…` | `~/.rovai/instances/<哈希>/attachments/…`（Unix） | 不同 |

- **隔离**：共享根只对 `--use-default-skill-library` 开放，而仓库里只有日常 Desktop 会带这个参数。隔离实例即使复制了日常数据库，附件也只会落在自己的 data_dir 里，删除测试会话不会碰到日常 App 的目录。附件根没有可配置的入口，也就不存在配错的情况。
- **runtime-files 根不变。** `--runtime-camp-files-root` 的值、准入规则和懒创建行为都不动。

兼容性评估：

- **Core 读取 Home。** 现行合同规定"Core 不读取 HOME 自行推断"，原意是防止 Core 自己推出一个多实例共享的 runtime-files 根。新规则只让日常模式使用 Home 下的共享根，隔离实例永远落在自己的 data_dir，这个原意仍然成立。macOS 的 runtime-files 准入本来也在读 Home（[camp_attachment_view.rs:318](../../../crates/rovai-core/src/camp_attachment_view.rs#L318)）。合同只需补一条：Thread 文件目录例外。Home 取 Core 进程的 Home 并解析为真实路径，日常 Desktop 下与 Electron 的 Home 一致。
- **Server 与 `rovai-host`。** 数据目录不变，Server 仍在 `~/.rovai-server`，与 Desktop 的 `~/.rovai` 互不相关。已有安装的新入站文件写入 `<data_dir>/attachments`，旧文件原地保留，删除会话时新旧两处一起清理，与 Desktop 相同。Server 首次准入只拦截 `instances`、`rovai.sqlite` 等既有条目（[storage_layout.rs:43](../../../crates/rovai-core/src/storage_layout.rs#L43)），不包括 `attachments`，新目录不会触发旧布局拦截。`rovai-host prepare` 输出的启动参数不变。
- **Windows Desktop。** 新旧目录和路径字符串都相同。因为 Windows 用 `--data-dir` 原值，不会出现 `C:\…` 与 `\\?\C:\…` 两种写法，Desktop 移除草稿时的字符串比较（[local-composer-attachments.ts:162](../../../apps/desktop/src/main/local-composer-attachments.ts#L162)）不受影响。升级验收覆盖旧草稿移除。
- **Windows Server。** Server 的 runtime-files 根在所有平台都带实例哈希（[storage_layout.rs:144](../../../crates/rovai-core/src/storage_layout.rs#L144)），所以 Windows Server 也会换到 `<data_dir>\attachments`，处理方式同其他 Server。
- **Server 与 `rovai-host` 直接构造 `CoreConfig`**，都选择显式 Skill Library，落在 data_dir 方案。
- **启动脚本。** 验收和 smoke 脚本本来就传 `--skill-library-root`，自动落到 data_dir 内，无需修改。

### 2.2 按需创建

- 新建会话时不再预先创建 Thread 文件目录。
- 查询和准备分开：
  - **查询**只返回路径，不创建目录。Desktop 移除长粘贴草稿使用查询（[index.ts:2157](../../../apps/desktop/src/main/index.ts#L2157)），现有的 `host.thread.attachmentOutputRoot` 保持这个语义。
  - **准备**由 Core 确认会话存在、未进入删除流程后创建目录，再返回路径。只有真正写文件的三处使用准备：Desktop 创建长粘贴（[index.ts:2147](../../../apps/desktop/src/main/index.ts#L2147)，改调新的准备方法）、Web 长粘贴（`host.upload.pastedTextRoot`）、渠道入站下载。
- 创建时继续拒绝 symlink 父路径。

### 2.3 不再交给 Agent

- Codex：`runtimeWorkspaceRoots` 只保留执行目录和 Run tmp；兼容性 digest 去掉 `attachmentOutputRoot`，`schemaVersion` 加 1。
- Claude Code：去掉该目录的 `--add-dir` 和启动前存在性检查；故障信息脱敏表去掉 `<attachment-root>`（[claude.rs:1269](../../../crates/rovai-core/src/claude.rs#L1269)）。这些路径在消息里本来就以原文出现，没有必要只在报错里遮掉。这会改变队员投递失败通知中的报错原文，见[模型输入对照](model-context-change-thread-files-root.md)。
- ACP 类：`--add-dir` 与 `additionalDirectories` 只保留 Run tmp；兼容性 digest 去掉 `attachmentOutputRoot`；Host 复用不再比较该目录。
- Pi：删除未使用的参数。
- Run 准入不再准备 Thread 文件目录。目录不可写时，纯文本对话和无附件的定时任务照常执行。
- Run tmp 的授权和执行记录对 Run tmp 的过滤都保持不变。

### 2.4 删除会话与移除草稿

- 删除会话时清理新旧两处，两处相同时只删一次。其他规则不变：拒绝 symlink 父路径，不跟随 Source Ref 去删除其他位置的文件。

以下两条只影响新旧目录不同的实例（macOS / Linux Desktop、Server）。Windows Desktop 的新旧目录相同，仍按原规则删除文件。

- Desktop 移除长粘贴草稿：只查询路径。路径不在新目录下时，按现有规则返回 `retained`（[local-composer-attachments.ts:162](../../../apps/desktop/src/main/local-composer-attachments.ts#L162)），无需修改。
- Web 移除长粘贴草稿：路径不在新目录下时，不删除文件，只删除草稿记录，返回 `retained`。现在的实现会直接报错（[web_upload.rs:359](../../../crates/rovai-core/src/web_upload.rs#L359)），导致升级前的 Web 草稿移除不掉。

### 2.5 实例哈希的保留范围

实例哈希只出现在 `--runtime-camp-files-root` 的路径里，用来定位历史附件视图和旧 Thread 文件目录。
新粘贴和渠道入站文件不再写入带实例哈希的目录。历史视图沿用原恢复规则。

## 3. 已有会话会怎样

| 场景 | 升级后行为 |
| --- | --- |
| 已有会话的下一次 Run | 升级本来就会重启 App 和所有 Host，兼容性 digest 的变化不会带来额外重启。本次变更本身不触发 Native Session 重建或 Bootstrap 补发；已有的恢复失败、压缩后补发等机制照常生效。 |
| 已有会话里 Agent 记得旧目录，继续往里写 | 默认全放开权限下照常写入成功，文件仍可用 `rovai send` 发送。执行记录的显示规则不变。 |
| 同上，但成员权限已调严 | 旧目录不再单独授权。若当前权限不允许写入，Runtime 可能请求授权或拒绝写入。Agent 可能改写到别处，也可能直接报错结束，取决于 Agent 自己。 |
| 成员权限已调严，收到升级后的新粘贴或渠道附件 | 新目录不在额外授权范围内。Codex 的 `workspace-write` 不限制读，不受影响；非 bypass 模式的 Claude Code 等读项目外路径需要权限的 Runtime，可能读不到文件，失败会显示在执行记录里。这是取消额外授权的功能取舍，旧目录里的附件同样适用。 |
| 旧消息、旧附件、Source Ref、执行记录里的路径 | 文件不移动，路径全部有效，库里的记录不改写。 |
| Codex、Claude Code 自己的会话历史里的旧路径 | 仍然有效。 |
| 打开老会话，没发消息就先粘贴长文本 | 按需创建新目录，写入成功。 |
| 已有会话之后的新入站文件（粘贴、渠道附件） | 写入新目录。同一会话的文件因此分在新旧两处。 |
| 升级前未发送的长粘贴草稿 | 发送正常，因为 Source Ref 按实际路径读取。新旧目录不同的实例上移除时，Desktop 和 Web 都返回 `retained`，不会为此创建新目录，旧文件留到会话删除时一起清理。Windows Desktop 新旧目录相同，按原规则删除。 |
| 升级瞬间正在上传的 Web 长粘贴 | 已绑定成功的，通过原有回执恢复（[uploads.rs:381](../../../crates/rovai-web/src/uploads.rs#L381)）。还没绑定的，绑定校验以新目录为准，可能需要重新粘贴。 |
| manifest ≤ 45 的旧冻结输入重放 | 继续按旧推导渲染 `attachmentOutputRoot`，字节不变。 |
| 删除旧会话 | 新旧两处一起清理。 |
| 旧实例目录 | Rovai 不再往里写入，但 Agent 仍可能根据历史上下文继续写入。随旧会话删除逐步变小。用户可以自行删除，删掉后，旧消息里的这些文件会显示为失效。 |

## 4. 模型上下文治理

本提案**触发**[模型上下文变更治理](../../development/model-context-change-governance.md)，前后对照与二次确认见[模型输入对照 r3](model-context-change-thread-files-root.md)。模型能看到的变化有两处：

- 新附件路径变短。macOS 日常 App 每条路径少 78 字节。在固定的字节预算下，一次领取可能多装入消息或 Task。
- Claude Code 报错里不再把 Thread 文件目录替换成 `<attachment-root>`。这类报错可能经由队员投递失败通知，进入其他队员的 `RUN_INPUT`。

Bootstrap、ContextManifest、Formatter、Profile 的版本都不变，不需要迁移历史输入，也不需要重建旧的 Native Session。

## 5. 实现要点

- **Desktop 长粘贴**：创建长粘贴（[index.ts:2147](../../../apps/desktop/src/main/index.ts#L2147)）改调准备方法；移除继续调查询。选址和启动参数都不改。
- **Core 推导**：启动时按 Skill Library 参数和 2.1 的平台规则得到新目录的根，供下面的存储函数使用。
- **Desktop 启动模式**：Skill Library 参数（以及同属启动模式的 MCP 配置路径）改在创建 CoreClient 时确定，正常启动、初始化异常后的恢复（[index.ts:1218](../../../apps/desktop/src/main/index.ts#L1218)）和重试共用，不再依赖 `core.start()` 是否传了选项。
- **存储**：[storage_layout.rs](../../../crates/rovai-core/src/storage_layout.rs)
  - `camp_attachment_output_root`、`resolve_attachment_output_root` 和 `prepare_attachment_output_root` 基于新根，移除 `ThreadOutputDirectory`；
  - 拆成查询（只算路径）和准备（检查会话未进入删除流程后创建目录）两个入口；Desktop 创建长粘贴改调准备，移除继续调查询；
  - 旧推导函数保留，只给删除清理和 manifest ≤ 45 重放使用。
- **建会话**：去掉预先创建目录的步骤。
- **Runtime**：按 2.3 修改 `codex.rs`、`claude.rs`、`acp.rs`、`pi.rs`，以及 [application.rs](../../../crates/rovai-core/src/application.rs) 中 Run 准入和构造 `attachment_access_root` 的调用点。
- **删除清理**：[camp_attachment_view.rs:1837](../../../crates/rovai-core/src/camp_attachment_view.rs#L1837) 等调用点改为清理新旧两处。
- **Web 草稿移除**：[web_upload.rs:339](../../../crates/rovai-core/src/web_upload.rs#L339) 按 2.4 修改。

## 6. 文档同步

- [附件 v14](../../contracts/camp-attachment-v14.md) 明确日常 Home 的推导范围和旧文件清理规则。历史视图 v1 的显式根准入继续适用。
- [草稿 v26](../../contracts/camp-composer-draft-v26.md) 约定准备、查询和移除。[Runtime 启动 v104](../../contracts/runtime-launch-and-verification-v104.md) 约定权限、启动与兼容性。
- [基础不变量](../../architecture/foundational-invariants.md)、[附件架构](../../architecture/camp-published-attachment-view.md)和[决定 D130](decisions.md#v1-72-d130)已同步。

## 7. 验证

- **Rust 单测**
  - Codex / ACP 兼容性 digest 不再随 Thread 文件目录变化；Host 复用不比较该目录。
  - Codex `runtimeWorkspaceRoots`、Claude Code 与 ACP 启动参数中不含 Thread 文件目录，仍含 Run tmp。
  - Thread 文件目录不可写时，纯文本 Run 正常完成。
  - 三个写入方在目录不存在时按需创建；会话已进入删除流程时拒绝，不重建目录。
  - 推导：`--use-default-skill-library` 得到 `<Home>/.rovai/attachments`，`--skill-library-root` 得到 `<data_dir>/attachments`；隔离模式即使数据库里有与日常相同的 threadId，删除也只碰自己 data_dir 内的目录。
  - Server：新目录为 `<data_dir>/attachments`，首次准入不因此判为旧布局；删除会话清理新旧两处。
  - 查询不创建目录：目录不存在时移除旧草稿返回 `retained`，且没有新建目录。
  - 删除会话同时清理新旧两处；两处相同时不报错。
  - Web 移除旧位置的粘贴草稿返回 `retained`，草稿记录被删除，文件保留。
  - manifest ≤ 45 的冻结输入重放字节与升级前一致。
- **Desktop 单测**：创建长粘贴调用准备方法，移除只调用查询。
- **隔离验收**（按[隔离流程](../../development/local-workflow.md)）：
  - 显式 userData 跑完整一轮后，`~/.rovai/instances` 和 `~/.rovai/attachments` 下都没有新增目录；
  - Windows Desktop 跑一轮，附件路径字符串与升级前相同；用旧版本留下一条未发送的长粘贴草稿，升级后移除，文件被删除；
  - 升级验收不复制 userData，因为复制后实例哈希会变，而 Source Ref 仍指向原目录，测不出真实情况。做法：在隔离的 HOME 和 userData 下用旧版本创建会话、粘贴长文本、收一个附件，再保持 HOME 和 userData 路径不变，升级到新版本，按以下顺序检查：
    1. 打开老会话，先移除一条未发送的旧粘贴草稿，确认没有创建新目录；
    2. 先粘贴长文本，再发送；
    3. 继续对话；
    4. 打开旧附件；
    5. 删除会话，确认新旧两处都被清理。
  - 样本中要包含一个只有 `attachments`、没有 `runtime-files` 的旧实例，这是目前最常见的历史形态。
  - **Agent 实际读取附件（发布门槛）。** 用同一成员、同一权限，在升级前后对比：

    | 场景 | 要求 |
    | --- | --- |
    | 默认权限，读升级后的新粘贴 | 必须读到内容 |
    | 默认权限，读升级前的历史附件 | 必须读到内容 |
    | 受限权限（如非 bypass 的 Claude Code），读新旧附件 | 记录是否出现授权请求或读取失败，写进实施记录 |

    渠道附件与长粘贴都只是消息里的一条文件路径，读取方式相同，不单独做渠道实机验收。
  - Desktop 初始化异常后的恢复路径启动隔离实例，Core 收到的是 `--skill-library-root`。
  - macOS 上用 `mktemp -d` 得到的 userData（经过 `/var` 软链接）启动隔离实例，长粘贴能正常创建和移除。
  - 现有两条假设"建会话时附件目录已存在"的验收脚本，改为在首次写入后再检查目录。
- **负向检查**：新 Thread 文件目录的父路径是 symlink 时，写入和删除都要拒绝。

## 8. 不做

- 不搬迁旧文件，不改写库里、消息里和 Native Session 历史里的旧路径。
- 不改 runtime-files 根的位置和准入。
- 保留 Windows Desktop 的目录布局和所有平台现有的启动参数。
- 不改执行记录对 Run tmp 的过滤。
- 不在提示词里告诉 Agent 新的输出位置。

## 9. 实施与验收

2026-12-14，按 R5 与[模型输入对照 r3](model-context-change-thread-files-root.md)实施。没有新增 CLI 参数或数据库迁移。验收使用 macOS 隔离目录、独立浏览器配置和合成数据。日常模式使用临时 Home 模拟，未启动日常 App。

| 场景 | 结果 |
| --- | --- |
| 原地升级 | 在同一 Home 和 userData 下先运行 `9c3dc7cd2` 的 Host / Core，再替换为本次构建。显式 userData、默认 Skill Library、使用 `rovai-server paths` 推导的独立 Server 布局三组均通过。旧实例只有 `attachments`，没有 `runtime-files`。 |
| 客户端草稿 | Desktop 的实际附件登记模块与 Web HTTP 分别移除旧草稿，结果为 `retained`，旧文件仍在且未创建新根。旧草稿可发，首次长粘贴可写，新草稿可删。重启后核对五份已发文件的消息引用与原文件内容。永久删除会话清理两处目录，迟到的准备请求被拒绝。 |
| 原生路径 | `mktemp -d` 产生的 `/var/folders/…` 可通过已解析的 data_dir 正常写入、移除。父目录被替换为软链接时写入与删除均被拒绝。 |
| 浏览器 | 隔离 Chrome 通过 Host / Web 实测。短粘贴不创建目录，已有会话和待发送草稿的长粘贴均能刷新恢复、查看和移除。空草稿离开后清理。仅附件提交后可重新下载，刷新不会恢复已发送草稿。 |
| Agent 默认权限 | Codex CLI 0.177.3 和 Claude Code 2.1.332 在原会话、原成员下均读出升级前的文件。升级后再次投递历史附件、旧草稿和新粘贴，均能返回文件末尾三个随机码。两次 Run 的 conversationId 相同。 |
| 受限权限 | Claude Code `acceptEdits` 在升级前和升级后读取历史、新文件时均要求授权。测试在授权提示处取消，未授予额外权限。 |
| 纯文本 | 以普通文件占用 `<data_dir>/attachments`，准备附件目录失败，真实 Codex 纯文本 Run 正常完成并返回指定文本。 |
| 自动回归 | `pnpm test:rust:pr` 通过 261 项。两组全特性定向回归通过 107 和 52 项，3 项手动 Runtime 用例按既有设置跳过。覆盖渠道入站与迟到回调、同路径清理、双目录删除恢复、Server 布局、Runtime 目录与兼容摘要、旧清单重放。测试集有重叠。 |
| Desktop 和 Host | CoreClient、附件登记模块通过 35 项，2 项 Windows 专用用例跳过。Host Web、Server 入口与安装、平台路径脚本通过 11 项，跳过 1 项。`pnpm typecheck`、`pnpm build:web` 通过。 |
| 平台编译检查 | macOS 上通过 `cargo check --workspace --all-targets --all-features`。使用 Zig 编译 C 依赖，`x86_64-pc-windows-msvc` 和 `x86_64-unknown-linux-gnu` 两个目标均通过 `cargo check --workspace --all-targets`，未链接或运行目标平台程序。 |

Windows Desktop 的原路径与旧草稿删除、Windows Server 和 Linux 的原生升级仍需对应平台验证。本轮没有运行真实渠道租户、安装版 Desktop 原地替换或用户日常数据库。

### 评审后补充验证

2026-12-14，核对 `10f3ab3c7` 的测试边界并补齐以下场景。补充测试和 Desktop IPC 处理函数的提取不改变 R5 与模型输入对照 r3 的语义。

- **同一会话 ID 的隔离。** [Core 启动验收](../../../scripts/lib/core-startup-availability.test.mjs)在临时 Home 下用 `--use-default-skill-library` 启动日常模式，创建会话并写文件。关闭 Core 后只复制测试数据库，改用另一 data_dir 和显式 `--skill-library-root` 启动。在相同会话 ID 下写入同名、不同内容的文件。等删除日志确认整个清理操作完成后，检查隔离目录已删除、日常文件内容未变。这项用例专门验证复制后的隔离，与保持原路径的升级验收分开。
- **Desktop IPC。** [Main 测试](../../../apps/desktop/src/main/local-composer-attachments.test.ts)调用实际注册的两个处理函数。创建只发一次 `host.thread.prepareAttachmentOutputRoot`，移除只发一次 `host.thread.attachmentOutputRoot`。复用实际附件登记模块并检查删除结果。
- **Server 首次启动。** 扩展 `standalone_runtime_root_preserves_native_layout_without_eager_attachment_storage`，确认首次准入时已有 `attachments` 仍能建立 Server 布局且保留原内容。全新目录仍不预建 `attachments`。
- **Web 验收入口。** 待发送草稿通过「新对话」恢复。原脚本按标题在最近会话中查找这类草稿会超时。修订后的脚本核对恢复前后的会话 ID 和预览正文。

#### Rust 测试归属与清单

基线中的 `application::tests::new_channel_camp_is_materialized_before_runtime_dispatch` 要求分派前建目录。R5 撤销该前置条件，首版实现将其改写为 `new_channel_camp_only_materializes_output_for_a_write`。复审后拆解该测试，取消在测试里手工补写 `threadCreated` 的步骤。

| 验证点 | 当前负责的测试与理由 |
| --- | --- |
| 渠道创建、按需写入与迟到下载 | 扩展 `channel::tests::inbound_attachments_gate_atomic_admission_and_survive_retry_without_duplicate_messages`。直接核对渠道创建后、下载前目录不存在，下载完成后原文件和消息投影指向新目录。跨会话准入仍由 `agent_run_attachment_admission_is_camp_scoped_without_a_generation_gate` 验证。 |
| 旧草稿只撤销登记 | `web_upload::tests::removing_a_legacy_paste_releases_only_the_web_registration` 使用隔离 SQLite 和真实编辑端。只有同时检查外键登记、保留的文件与未创建的新根，才能发现撤销登记时误删或意外建目录。 |
| 父路径是符号链接 | `camp_attachment_view::tests::thread_file_writes_and_cleanup_refuse_a_symlink_parent` 复用已有会话夹具，单独核对写入和删除被拒、链接目标保留。此前的清理日志用例验证提交恢复及末级链接，无法覆盖父目录被替换。 |
| Claude Code 授权 | `claude::tests::claude_launch_grants_only_run_tmp_as_an_additional_directory` 复用模拟 CLI，由子进程检查只有一个 `--add-dir` 且值等于 `ROVAI_RUN_TMP`。原有启动文件生命周期测试无法从文件内容识别多余参数。 |

macOS `rovai-core --lib --all-features -- --list` 与 `10f3ab3c7` 的清单对比为 683 → 685。移除上述混合用例，新增 Web、符号链接和 Claude Code 三条独立用例，其余为扩展已有用例。Rust 工作区默认测试通过 261 项，定向回归通过 19 项。Desktop 五个测试文件通过 67 项，跳过 2 项 Windows 专用用例。Core 启动与隔离回归 2 项通过。类型检查、桌面构建和文档检查均通过。Windows、Linux 本轮均通过 `cargo check --workspace --all-targets --all-features` 跨目标编译检查，原生升级验收仍未完成。

本轮定向复跑命令如下。启动验收使用刚构建的 Core 和临时数据。完整套件命令为 `pnpm test:rust:full`，本轮未执行。详见[测试指引](../../development/testing.md#pr-快速门禁与手动完整验证)。

```sh
cargo test -p rovai-core --lib --all-features -- --list
cargo test -p rovai-core --lib --all-features -- storage_layout:: web_upload:: thread_file_writes_and_cleanup camp_delete_cleanup inbound_attachments_gate source_ref_dispatch agent_run_attachment_admission_is_camp_scoped claude::tests::
pnpm exec vitest run apps/desktop/src/main/attachment-*.test.ts apps/desktop/src/main/core-client.test.ts apps/desktop/src/main/local-composer-attachments.test.ts
cargo build --locked --workspace --bins
node --test --test-name-pattern='copied instance|Thread output directories' scripts/lib/core-startup-availability.test.mjs
pnpm test:rust:pr
pnpm typecheck
pnpm build:desktop
pnpm docs:check
```

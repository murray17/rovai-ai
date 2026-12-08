---
document_type: implementation-record
version: v1.72
authority: implementation-evidence
---

# v1.72 文件、附件与预览验收记录

各节中的协议版本、结果与限制均对应当次构建。本版范围及其他主题见[实施与验收](implementation-plan.md)。

| 专项 | 证据 |
| --- | --- |
| 引用 | [文件引用](project-file-reference-implementation.md)、[目录引用](project-directory-reference-implementation.md)、[引用投影精简](model-context-change-reference-projection-simplification.md) |
| 预览与附件 | [Web 粘贴附件](web-pasted-text-implementation.md)、[Mermaid 审阅](markdown-mermaid.md)、[Markdown 阅读位置恢复](markdown-reading-restore-proposal.md) |

## 会话文件下载合入（2026-11-16）

User sequence 12 已授权创建到 `main` 的 PR 并合并，继续复用 `rovai/agent-file-download` 与原 worktree。
合入前同步 `origin/main@2a54e98e59485b108b6a45106ff260f1e9a7e512`；四处文档日期／相邻章节冲突保留双方内容，
当前路由同时指向 Runtime Launch v97 与 Camp Attachment v13，业务代码无冲突。
按新基线复跑类型检查、默认 Node/Vitest、默认 Rust workspace、桌面构建、真实桥接、下载 UI 和通用文档门禁；
PR 的 `CI / gate` 另复跑真实 Linux 取消／替换窗口并保留提交关联的报告。
检查通过后合入并清理该干净 worktree；精确 PR、合入 SHA、验收结果与清理状态以 GitHub 和最终交接为准。
本地默认回归发现主干产品合同指纹测试仍期待 schema 174，而主干 DB 已为 175；仅将该既有断言同步到当前权威值，
保留其余字段与不可用证据断言，生产协议不作改动。合入 PR 为 [#1100](https://github.com/murray17/rovai-ai/pull/1100)。

## 会话文件下载评审修复（2026-11-16）

复用 `rovai/agent-file-download` 与原 worktree。合并 `origin/main@855a3c2a7a4a3827ff3308a540e38a7dc8cbac1b`，
合并提交 `80a1e37ac`；只有本版总览的相邻章节发生内容冲突，保留下载章节与主干最新输入性能章节。

- Linux 保存选项显式请求覆盖确认；真实 GTK 窗口验收分别取消和确认对已编辑文件的覆盖。
- 二次授权后源删除／父路径变化按 `missing` 呈现，源访问拒绝与类型变化分别归入 `unreadable`／`kind_changed`；目标写入失败保持独立。
- 默认文件名独立规范化，覆盖 Windows 设备保留名、空名称和超长 Unicode；不改写原附件显示名。
- 下载中的虚拟行卸载后，按客户端和 exact owner 保留同一请求；重新挂载保持忙碌。生产 `TimelineVirtualList` 的 160 行夹具验证滚出／返回、整表卸载／返回、终态重试和重复点击。
- `CI / gate` 增加生产下载 UI 与真实 Linux 覆盖窗口验收；报告携带 `GITHUB_SHA`，截图与 JSON 作为 `attachment-download-<sha>` artifact 保存。
  使用现有 workflow_dispatch 在功能分支触发远端验收，无需创建 PR；结果以该提交关联的 CI run 为准。

复跑命令：`pnpm typecheck`、`VITEST_MAX_WORKERS=2 pnpm test`、`pnpm test:rust:pr`、`pnpm build:desktop`、
`pnpm test:desktop-bridge`、`pnpm test:attachment-download-ui`、`pnpm docs:test`、`pnpm docs:check`、
`DOCS_BASE_REF=855a3c2a7a4a3827ff3308a540e38a7dc8cbac1b pnpm docs:check:ci`。
Linux 原生覆盖使用 `xvfb-run -a dbus-run-session -- pnpm test:attachment-save-linux`；macOS 上该项跳过不计为通过。
所有 App/浏览器夹具使用独立临时 profile，不启动 Core 或 Runtime，不指向日常 userData。

主干同步后的 macOS 本地记录：类型检查、桌面构建、真实 contextBridge、下载 UI／虚拟列表和文档门禁通过；
完整 Vitest 为 280 文件、3340 项通过（2 项既有跳过），Node 回归 388 项通过（2 项平台跳过），默认 Rust workspace 回归通过。
Linux 原生覆盖确认不使用本地跳过记录证明；远端结果保存在提交关联的 `CI / gate` 日志和 artifact 中。
首次远端执行 `43852076068` 在桌面悬浮断言失败：Linux 无头浏览器启用了无悬浮设备的常显样式。
CI 改用独立 Xvfb 的有窗口 Chrome，并校验／记录 `hover:hover` 和 `pointer:fine`；触屏场景仍独立启用模拟后验收。
第二轮 `43852964274` 的全部 Renderer 行为断言通过，退出清理发生 `ENOTEMPTY`；沿用现有浏览器夹具的有限目录清理重试。
原生窗口驱动未取得辅助功能树，夹具显式启用 Chromium 辅助功能桥接并保留失败窗口截图；不改变生产 App 的辅助功能设置。
第三轮 `43853998756` 的 Renderer 门禁通过；截图确认原生 GTK 保存窗口可见，但 Electron 的 AT-SPI 树没有包含该窗口。
原生驱动改用独占 Xvfb display 上的 X11 真实键盘，校验保存窗口的子模态确认出现、响应前目标字节不变和最终取消／替换结果。
移除无效的辅助功能桥接设置与依赖，保留截图和窗口属性作为可核查证据。
X11 驱动遵守 Chromium 保存窗口的 500ms 输入保护期，使用 GTK 的保存助记键；文件名输入框的 Enter 不作为保存按钮替代。
真实执行 `43856634484` 随后复现 Electron 43.1.1／Chromium 150 的 GTK 3 保存接受响应绕过覆盖提示，虽已显式传入该选项。
Main 对 Linux 已有目标增加原生替换确认，默认与关闭均取消；确认后才重新授权与复制。其他 Linux 后端可能多一次确认，
当前优先保证既有目标覆盖的明确授权；macOS／Windows 保存流程保持。原生验收同时覆盖生产确认选项与实际窗口操作。
Main 兜底后重新执行以上完整本地回归通过；保存 owner 为 20 项，确认取消不写入、确认期间源消失不覆盖目标、新目标不额外提示。
源码核对：[Electron 43 Linux 设置传递](https://github.com/electron/electron/blob/v43.1.1/shell/browser/ui/file_dialog_linux.cc)、
[Chromium 150 GTK 接受响应](https://github.com/chromium/chromium/blob/150.0.7871.114/ui/gtk/select_file_dialog_linux_gtk.cc)。

API 依据：[Electron 保存窗口](https://www.electronjs.org/docs/latest/api/dialog/)、
[Windows 文件命名](https://learn.microsoft.com/en-us/windows/win32/fileio/naming-a-file)。

## 会话文件下载（2026-11-15）

- 基线为 `70aab893810b03e8f45b7281efa7bceb3452ef5c`。
- 文件行使用 32px 独立动作与主题 `--ink`，悬浮／键盘时显示，触屏命中区 44px；下载不触发预览，既有右键操作保持。
- Desktop 新增原生保存桥接，系统窗口确认后重验 owner，以字节流暂存并替换选定目标；取消不写入，失败保留目标和原文件。
  Web 复用既有 exact-owner 下载链路。没有 Rust/Core、数据库或模型输入改动。
- 验证归属：`attachment-save.test.ts` 的 5 项回归覆盖真实二进制文件、当前源重检、取消、失效、符号链接、目标写入失败、临时文件归属与原文件保护；
  `pnpm test:desktop-bridge` 覆盖真实隔离 contextBridge；`pnpm test:attachment-download-ui` 挂载生产卡片验证鼠标、键盘、取消／重试、迟到结果、主题和触屏。
- 验证通过：`pnpm typecheck`、`pnpm build:desktop`、`pnpm test:desktop-bridge`、`pnpm test:attachment-download-ui`、
  `VITEST_MAX_WORKERS=2 pnpm test`、`pnpm test:rust:pr`、`pnpm docs:test`、`pnpm docs:check` 与以以上 base SHA 运行的 `pnpm docs:check:ci`。
  默认高并发完整测试首轮出现既有文件监听超时，限制并发后的完整回归通过；未修改或禁用该测试。
- 自查后让保存沿用已有 Source Ref 符号链接解析，实际持有最终普通文件句柄；最后定向回归验证保存失败不会清理未取得归属的临时名称。
  隔离 Chrome/ContextBridge 验收未启动 Core 或 Runtime，已查看明暗主题截图；未将这些结果等同 Windows 真机保存窗口或日常安装版验收。

## 项目文件引用（2026-11-07，功能分支验收）

主功能经 [PR #1028](https://github.com/murray17/rovai-ai/pull/1028) 合入。本次验证记录不证明安装交接完成。同名文件、特殊路径与 Mission 工作副本另有 Codex／Claude 六次真实读取；两个准备任务单列。[复杂定位](project-file-reference-identity-evidence.json) · [延迟界面验证](project-file-reference-review-ui-evidence.json)

独立分支 `rovai/project-file-references` 已从 `55a83f8` 建立，并核对 origin/main 相同。
[R1 模型输入说明](model-context-change-project-file-reference.md)已获 User sequence 21 二次确认；
正式实现、迁移及恢复已接通，Desktop／Web 真实界面通过。独立[实施记录](project-file-reference-implementation.md#实际实现与验收)
拥有工作目录、模块与逐项结果。六项文件读取通过；User sequence 37 已取消专属任务询问规则及验收。
sequence 26 的三个前端边界已修复，延迟真实响应的界面验证通过；复杂定位的六次真实读取及两个准备任务通过。
详见同一实施记录和独立[复杂定位证据](project-file-reference-identity-evidence.json)，不增加文件专属的任务询问规则。

## 原路径附件显示名（2026-10-21）

- 基线为 `2773f3bc3`。
- Source Ref 读写与观察入口保留通过展示文本检查的原名，允许它与 `normalize_display_name` 生成的安全落盘名称不同。路径、身份、owner 授权与文件有效性规则不变。
- Contract 升为 [v11](../../contracts/camp-attachment-v11.md)，同步当前架构和导航。
  无字段或模型输入结构变更、数据库迁移或新增版本决定。
- 扩展已有 Rust owner：`source_ref_json_is_closed_and_pathless_view_is_stable` 负责名称输入矩阵、
  序列化/恢复与展示；`resolver_returns_exact_stored_paths_for_files_and_directories` 负责原路径与
  Core/Agent 观察；`source_path_message_bypasses_managed_attachment_publication` 负责 Desktop 原始
  显示名实际发布、持久化与 Runtime 路径。未新增、删除或禁用 Rust 测试函数。
- 扩展已有 Desktop registry 恢复测试，确认带冒号显示名在重启恢复后保留 ID 和真实路径。
- 渠道入站复用原有有界 MIME 探测，直接传递既有展示标签，避免将带 `file-` 前缀的实际文件名
  当成显示名检查。原渠道原子准入 owner 增加 120 码点标签，确认安全落盘名称和 MIME 识别保持。

修复前附件模块的两项新增 case 分别复现“显示名被替换”和原始 normalized 报错；修复后该模块
5 项测试全部通过。Desktop registry 13 项、`pnpm typecheck`、`pnpm test`（Vitest 2816 项）、
`pnpm build:desktop` 与使用真实 base 的 `pnpm docs:check:ci` 已通过。
最终代码的默认 Rust workspace 回归通过：474 项通过、1 项既有 ignored。实际发布
（`slow-tests`）、渠道原子准入（`extended-tests`）与旧安全文件名清洗三个定向 owner 均通过。
规范与需求两个独立静态审查均无发现；未启动日常 App 或调用真实模型。

`pnpm test:rust:extended` 的 Core 扩展套件完成：1015 项通过、8 项既有 ignored、6 项失败，
命令以 101 退出。六项失败均为主干既有问题：

- `every_acp_adapter_uses_terminal_runtime_action_output_not_command_delta`：实际 ACP 数量为 15，
  旧断言为 14。
- `v103_adds_trae_delivery_without_overriding_custom_skill_assignments`、
  `v104_adds_cursor_catalog_and_delivery_without_expanding_custom_skills`、
  `v105_adds_kimi_catalog_and_delivery_without_expanding_custom_skills` 与
  `v107_adds_grok_catalog_and_preserves_runtime_and_skill_rows`：旧迁移夹具的 Skill `group_key`
  CHECK 约束失败。
- `active_inputs_preserve_initial_context_and_unsubmitted_sources`：开头的 Runtime 能力矩阵断言
  实际为 true、预期为 false，尚未进入上下文或附件部分。

独立 detached worktree 在未修改的基线 `2773f3bc3` 编译并定向运行这六项，全部复现同样失败。
相关测试、AdapterKind 与 Steer 定义未改动。保留失败记录，扩展层不记为全绿；本次没有改写或跳过无关断言。

## 单次长文本粘贴转附件（2026-10-20）

复用分支 `rovai/long-text-paste-attachment` 与同级 worktree `rovai-ai-long-text-paste`，本轮合入 main 基线
`85a57b3c7`，保留原分支历史。按 User 确认的五条范围，采用单向发送保护，不增加发送关联或清理框架。

- 普通文本 paste 使用可选 Desktop 能力；10,000／10,001 按码点分流，文件／图片／合法内部结构优先。
  原正文及选区保留，显示名避开当前 ready/preparing 项；计数准入放在既有附件串行准备队列中。
- Main 通过本机 Host/Core 读取 Thread 输出目录，直接写 UUID `.txt`。原登记增补生成来源和单向发送标记；
  只对最终发送快照中的生成附件先持久保存保护再转发发布，物理删除复用同一队列。已移除附件不连带保护，
  本次无附件也不解除更早标记。未承担恢复或清理责任后释放登记，其他附件仍按原缓存规则。
- 明确本机保存完成点，随后 Pending presence 失败不回填。未接纳先追加到原编辑器最新内容，再尝试清理已准备文件；
  回填沿用既有保存、重试与离开保护，失败时不重读旧快照覆盖新增输入。创建阶段尚未返回登记身份时的异常残留
  留到 Thread 删除，不另设恢复或清理任务。
- 用户移除先成功保存新草稿，再异步删除未保护生成文件；已保护文件仅移除引用。清理失败不回滚草稿、不锁住编辑。
  发送成功先保存后续草稿再 discard；保存失败保留文件与登记。纯附件 Pending 离开也等待已有 presence 确认。
- 普通弹窗零消息 Active 保留；一键 Pending 沿用空草稿隐藏／离开／启动清理。启动清理补齐同 Thread 输出目录，
  复用既有删除通知释放 Main 登记。没有目录扫描、定时任务、引用计数或新建垃圾回收器。

验证 owner：Main registry 定向测试覆盖完整 UTF-8、重启恢复、Thread 隔离、外部文件、单向保护、删除与发送串行、
登记写入失败、unlink 失败、最终附件快照范围与缓存裁剪豁免。原生产 Composer Electron 夹具覆盖阈值、选区、HTML／文件／图片／内部
复制、快速粘贴、数量上限、延迟失败期间编辑，以及两种状态下的空正文附件发送、移除顺序和发送后清空失败。
界面使用临时 userData 与独立 Skill Library，不连接日常 App。

Rust 继续扩展既有 `application::tests::source_path_message_bypasses_managed_attachment_publication` owner：
使用 Pending 首条纯附件发布、Thread 目录的完整 Unicode 文件，验证 Active 激活、消息 source ref、运行附件路径
解析与逐字读取，同时保留“不走 legacy managed publication”的原断言；不新增平行 Rust fixture。最小命令为
`cargo test -p rovai-core --lib --features slow-tests source_path_message_bypasses_managed_attachment_publication`。
现有 Core 启动进程夹具新增目录生命周期场景，证明 root RPC、空 Pending 重启清理、带 presence 的 Pending 保留、
零消息 Active 保留与离开时受保护 discard；领域单元测试不能证明启动器是否实际接上文件清理。

验证：`pnpm typecheck`、`pnpm build:desktop`、`pnpm test` 通过；完整回归包含 247 个 Vitest 文件／2,812 项，
后续 Node 357 项通过、2 项平台专属跳过。补充最终附件快照边界后，Main registry 的 11 项定向测试与生产
Composer 隔离 Electron 场景再次通过，证明移除项不进入请求、无附件发送不连带删除或保护其他文件。
`pnpm test:composer-input` 的 3 个生产输入套件与 `pnpm test:desktop-bridge` 的真实 preload/contextBridge
验证通过；人工核对长粘贴的日夜主题截图，沿用原附件卡片和短提示。

`pnpm test:rust:pr` 474 项通过、1 项既有 ignored；上述 slow Rust owner 和 Core 真实启动目录场景均通过。
文档 10 项测试、普通及基于 `85a57b3c7` 的 diff-aware 文档门禁、Rust 格式与 diff 检查通过。
证据覆盖真实 Core 发布与运行附件解析，不声称已经让外部模型实际读取；没有安装日常 App。

保持 v1.72。当前长期规范升级为 [Composer Draft v17](../../contracts/camp-composer-draft-v17.md)，
Architecture、UI、合同索引、文档入口与 [V1.72-D53](decisions.md#v1-72-d53) 同步。
不改变模型上下文字段、Runtime 启动协议或其他附件入口，Runtime Activity、Runtime compatibility、Root README 无需改动。

后续按 User 对固定提交 `035902a5e` 的复核，在同一分支完成局部修正：
空附件发送在读取登记和入队前返回；最终发送清单中的相同 `sourcePath` 能保护另一 Thread 的原生成登记，
附件 ID 匹配仍限定 Thread。Preload 在读取完整缓冲区前检查现有 25 MiB 上限，Main 最终校验保留。
明确保存完成点不变，协调器不重复发布已接纳的同一快照，Active 的 onChange 跳过该已成功保存对象的重复写入。
没有增加常驻任务、发送关联、去重、引用计数或新存储系统；真实文件和少量失败残留仍承担原有存储成本。
同路径复用只限制草稿移除时的物理删除，不改变所属 Thread 删除（含空 Pending 清理）的目录寿命。
后续验证：27 项定向测试、生产 preload/contextBridge 及隔离生产 Composer 回归通过，覆盖空发送绕过阻塞清理、
跨 Thread 路径保护与 ID 隔离、超限时零字节读取／零 IPC、正常添加与保留正文时移除各一次快照保存。
既有清空后的草稿重读保持原样，没有把独立重读的空快照写入算作本次接纳重复通知。
`pnpm typecheck`、`pnpm build:desktop` 和 `pnpm test` 通过（247 个 Vitest 文件／2,816 项，
Node 357 通过／2 项平台跳过）；文档 10 项测试、普通及基于 `035902a5e` 的 diff-aware 门禁通过。
本轮未修改 Rust，不重复运行既有 Rust 回归；没有测量整机内存或磁盘占用，也没有更新日常 App。

### 内部纯正文复制修正（2026-10-21）

基线为 `527582452`。
User 实测输入框复制的纯正文也带私有 MIME，导致此前合法内部格式整体豁免了长文本阈值。
只调整生产 Clipboard Extension 的 paste 分流：恢复后仍含 Member、All Members 或 Skill Atom 时保留
结构化优先级；其余内部文档用自身完整正文判断 10,000 码点阈值，普通 `@名字`、`/skill` 字符不构成 Atom。
既有文件优先级、短文本插入、选区、未启用回调的入口及异步回填保持原路径，不增加持久字段或后台机制。

新增场景先在旧代码复现失败，再在隔离 Electron 的生产 Composer 中通过；使用编辑器自身 Copy 产生私有 MIME，
验证纯正文回贴生成附件且不覆盖选区。补齐边界、Unicode／空白全文、内外文本不一致、三种 Atom 保留，
并用内部纯文本覆盖既有延迟失败期间继续输入的回填场景。夹具隔离 userData 和 Skill Library，不启动 Core／Runtime。
初始基线上的 `pnpm typecheck`、`pnpm build:desktop`、`pnpm test` 通过（249 个 Vitest 文件／2,832 项，
Node 357 通过／2 项平台跳过），生产 Composer 回归通过。当前规范升级为
[Composer Draft v18](../../contracts/camp-composer-draft-v18.md)，复制 wire format 和 v17 的附件生命周期不变。

同步语言设置主线 `94a1d843c` 后再次通过 `pnpm typecheck`、`pnpm build:desktop`、`pnpm test`
（251 个 Vitest 文件／2,847 项，Node 357 通过／2 项平台跳过）、`pnpm test:composer-input` 的 3 个生产输入套件，
以及基于该 main SHA 的 diff-aware 文档门禁。默认 `pnpm test:rust:pr` 474 项通过、1 项既有 ignored；
本次及合入的语言更新均未修改 Rust。日常 App 未在本轮安装或重启。

## 文件预览自动刷新（2026-10-18）

基于 `682f6bf58` 按 User 批复实施，主要改动位于共享 `file-preview-controller.ts`：300ms 末尾防抖、
重新显示统一检查、首次读取后的更新检查和刷新结束后的合并补刷。继续使用原有忙碌状态、更新版本、请求代次
与刷新错误；读取前检查可见性，冷恢复等待期间切走也保持冷态。失败后的重复通知只保留更新标记，
明确重试或重新显示才再尝试。关闭、淘汰和 session 换代清理任务，迟到候选沿原代次规则释放。

句柄已回收的缓存以候选恢复；分页记录可见行号，用既有 `resolveLine`、`readPage` 在新内容中定位，
缩短时回落到最后有效行，重新建立分页位置与缓存。HTML 继续等待原就绪条件再切换，仅处理打开文件自身变化。
未增加刷新服务、通用任务队列、文件版本协议、文本对齐、依赖追踪或界面设置。

测试归入原四组，扩展既有 resources、Desktop service、Web adapter 和 Electron 预览夹具：

- 共享控制器验证当前更新、后台重新显示、连续修改串行收敛、失败与关闭；包含首次加载、HTML 等待、
  防抖及资源接线期间切走、句柄淘汰、分页新偏移和缩短回落。五个相关测试文件合计 **130 项通过**。
- Desktop service 通过真实磁盘保存与 watcher 通知读取新候选；Web adapter 验证现有轮询通知和候选读取接线。
- 隔离 Electron 夹具实际显示更新后的文本、PNG 和 HTML，并验证非首页滚动行号刷新及缩短回落；
  复用原分栏、标签与阅读交互回归，不启动 Core/Runtime，不使用日常 userData。

当前合同按既有冻结规则新增 v22，并同步架构、UI 与当前导航；不改写历史合同语义。

最终 `pnpm typecheck`、`pnpm build:desktop`（含 Web 构建）、`pnpm test:file-preview-layout` 与带基线的
`pnpm docs:check:ci` 通过。`pnpm test` 为 Vitest **2780 项通过**、后续脚本 **357 项通过、2 项既有 Windows 跳过**；
`pnpm test:rust:pr` 为默认 workspace **474 项通过、1 项既有忽略**。并行验证曾出现渠道与评测的两项等待超时，
对应 86 项定向复跑及最终全量均通过，未调整超时或测试准入。差异检查与改动界面的机械设计检查通过。

评审修正（2026-10-18）：临时标签交给系统应用后，回退入口检查恢复显示的标签；分页快照未采样到
可见行号时保存当前页 `startLine`，覆盖普通加载及预加载，保留首次目标高亮；自动刷新复用
`pageRequests` 等待翻页完成，再沿原调度补刷，避免请求代次提前使用户翻页失效。
生产改动只在原共享控制器，未增加状态或调度机制。新增四个复现用例在修复前均失败，修复后通过；
关联五个测试文件 **134 项通过**，类型检查通过。本轮完整 `pnpm test` 为 Vitest **2784 项通过**、
后续脚本 **357 项通过、2 项既有 Windows 跳过**；默认 Rust workspace **474 项通过、1 项既有忽略**。
本轮带基线的文档门禁与差异检查通过。

## 文件传输主线集成（2026-10-18）

按 User seq29 创建 PR 并合入 main，先整合 `25c49c6b3`，再整合期间新进入主线的 `dba014d0c` 和 `1dc593088`。
保留主线 Task 能力、MiniMax Runtime 更新和 Web 登录协议 5；文件传输合同改为继承主线 v6 的
Host Web v7，决策使用 V1.72-D52，避免覆盖主线已占用的合同和决策编号。相关登录夹具同步协议 5，
旧协议拒绝断言仍保留。未增加传输机制或调整已确认布局。

首次主线集成后 `pnpm typecheck`、Host/Web 构建、Rust 格式检查、完整 `pnpm test` 通过：
247 个 Vitest 文件、2764 项；Node 脚本 356 项通过、2 项平台跳过。真实 Host 文件传输、托管渠道、
Chrome HTML/图片原生下载及上传取消 owner 通过。Rust 默认工作区 474 项通过、1 项既有 ignored；
整合 MiniMax 更新后的 native usage owner 另行通过。最终合并检查及完整结果登记在 PR #800。

整合术语清理后再次通过 TypeScript、完整 `pnpm test`（246 个文件、2750 项；Node 357 项通过、2 项平台跳过）、
Host 构建和真实文件传输 HTTP owner。该 HTTP 测试首次停在旧 `Camp` 错误文案断言，更新为主线已采用的
`Thread` 后通过；只调整测试预期，未修改生产错误路径。以最终主线 `1dc593088` 为基线的文档门禁通过。

完整移动端 owner 为 1 通过、4 失败，未记为全绿。隔离构建 `25c49c6b3` 的 Web 界面后，使用同一 Host
和登录协议 5 重跑，在相同位置复现导航 CSS、已变更导航选择器、横屏执行区高度和设置页选择器四处失败。
这些检查发生在文件传输之外；保留原断言，不扩展本轮布局修改。对照使用临时源码和独立浏览器数据，
完成后清理临时源码；此前的多标签草稿与跨平台未验证范围仍按原记录保留。

## 文件下载准入后直接传输（2026-10-18）

按 User seq27 从 `ce11c2c4f` 继续，保留该提交的冷标签与回收边界修复。此次明确调整旧行为合同，
不把前端三行修复当作下载链路简化完成：

- `downloads.rs` 删除两秒授权轮询、Core 业务事件订阅/缺口恢复、Session/Core 活动流撤销监听、
  `Flow::Checking/Ready` 暂停协调，以及下载摘要、尾块留存、最终重开/状态/来源校验。
- 申请只验证来源并打开检查元数据；GET/HEAD 校验短期票据、Session、安全打开和独立大小额度后直接传输。
  `resources.rs` 删除下载专用来源重验对象与预览摘要扫描；可选旧 expectedGeneration 字段只作 wire 兼容，
  不提供严格模式，不改变预览读取自身的版本约束。
- 保留安全无跟随打开、64 KiB 块、单槽背压、并发与空闲额度、取消/断开释放和安全中断日志。
  下载当前内容，不保证旧预览或快照；Session 撤销阻止新准入，业务来源失效阻止新申请，已准入流不主动撤销。
- 不修改 Renderer 布局、下载入口或上传恢复，不新增管理模块、UI 步骤、状态机或存储。
  同步 Host Web v7、统一 Host 架构、D52、UI 与用户指南，历史验收记录保留为当时行为的证据。

测试退役说明：删除 `downloads::tests::event_gaps_revalidate_before_releasing_bytes_and_keep_explicit_revocations`，
其事件暂停/持续撤销合同与生产路径在同一补丁退出。`rovai-web --lib` 可执行测试由 12 项变为 11 项，其他 owner 保留。
继任边界由既有 `scripts/lib/host-web.test.mjs` HTTP owner 扩展，不新建 Rust/进程 fixture：验证来源准入、
当前文件/长度、超预览预算、链接替换拒绝、独立额度、取消释放、短读中断，以及退出/删除后的准入与传输边界。
既有 `host-web-html.test.mjs` 浏览器 owner 改验旧预览下载当前 HTML 且保留预览，局部失败通过原按钮重试恢复。
最小命令为 `cargo test -p rovai-web --lib`、`pnpm test:host-web`、`pnpm test:host-web-html`；
全量使用 `pnpm test:rust:pr`、`VITEST_MAX_WORKERS=2 pnpm test`，文档门禁以 `ce11c2c4f` 为基线。

验收：`cargo test -p rovai-web --lib` 11 项通过，Host 构建与 `pnpm typecheck` 通过。
`pnpm test:rust:pr` 为 474 项通过、0 失败、1 项既有 ignored；相对基线只退役上述已退出合同的一项测试。
`VITEST_MAX_WORKERS=2 pnpm test` 通过：247 个 Vitest 文件、2756 项；Node 脚本 355 项通过、2 项既有平台跳过，
文档和 Skill 检查及以 `ce11c2c4f` 为基线的通用文档门禁通过。
真实 Host HTTP owner 与时钟 owner 独立复跑 2 项通过；最终 HTTP owner 再验传输中追加只发送
原声明长度、截断报短读失败、退出/删除不中断已准入流，来源、Session、链接替换和下载额度仍在准入边界生效。
`pnpm test:host-web-html` 通过，含当前 HTML 原字节下载且不刷新旧预览、文件暂缺后的原按钮重试、
移动视口反馈归属、图片和普通 patch 下载及上传取消。浏览器首轮因测试预期的缺失文件文案不匹配失败，
按现有客户端文案修正断言后通过，未改生产文案或界面。

`pnpm test:host-web` 不记为全绿：多标签 owner 及其独立复跑均在新标签等待 `.camp-nav-open` 时失败，
发生在下载操作之前，与下述已登记的默认视口/导航选择器问题一致；本轮未改该测试或扩展界面范围。
最初整套运行的时钟用例被提前终止，上述独立完整复跑确认其通过。自动验收均使用 macOS 的隔离数据、
Skill Library、MCP 与 Chrome profile，不使用日常 App 或真实模型；Linux/Windows 原生及实体手机仍未验证。

## 文件下载冷标签与回收边界（2026-10-18）

按 User seq25 独立核对 `26564a2fa`，继续在 `rovai/web-file-transfers` 做局部修复：

- 菜单下载移除前置标签激活，直接调用既有 `download`；冷标签按已有来源申请，不启动预览恢复或切走当前文件。
  保留原能力判断和请求代次，不交换调用顺序、不新增等待、重试或下载状态。
- `evict` 与 `evictBytes` 更换预览代次时同步清除临时下载状态；保留文本正文、保留 HTML 页面两条路径均可再次下载。
  旧申请结果仍由原代次校验丢弃，不覆盖后续申请，也不阻止预览资源回收。

生产修改仅菜单删一行、两处回收各补一行；布局、Host 协议、来源授权、版本校验与流式传输均沿用现有实现。
原资源测试覆盖冷标签按来源下载、两种回收及旧结果迟到；原 Renderer 自动验收增加真实右键菜单首次点击。
修复前，两种回收用例均因残留 `preparing` 失败，真实菜单点击用例因下载申请为零失败；修复后上述用例通过。
相关资源与标签测试共 42 项通过，`pnpm typecheck` 和 `pnpm test:file-preview-layout` 通过。
Renderer 自动验收运行于 macOS 的隔离 Electron 夹具，下载 API 使用受控替身，不将其视为新的 Host 端到端或跨平台传输验收。
`pnpm build:desktop` 通过。首次全量测试与构建并行时，既有 `evaluation-host.test.ts` 两项等待后台任务结束超时；
构建结束后该文件 5 项独立复核通过，未修改相关代码、断言或超时。随后 `VITEST_MAX_WORKERS=2 pnpm test`
通过：247 个 Vitest 文件、2756 项，以及 355 项 Node 测试、2 项既有平台跳过；文档及 Skill 检查通过。
`pnpm test:rust:pr` 为 475 项通过、1 项既有 ignored；以 `26564a2fa` 为基线的通用文档门禁通过。

## 文件下载可用性收尾（2026-10-18）

按 User seq23 从 `rovai/web-file-transfers` 的 `787ea974a` 继续，保持 56px 文件行、图标、日夜主题与现有传输链路。
本轮修改限于 Renderer 反馈、下载入口能力及 Web 正文读取错误分类：

- 下载按钮的忙碌状态与结果归入既有文件标签，替换原按钮局部状态和菜单独立反馈；工具栏、菜单、恢复页
  共用 `canDownloadFile` 和 `download`。错误放回所属面板，隐藏、切换或关闭后不覆盖其他页面；迟到结果不激活标签。
  刷新／重新打开用既有请求代次排除旧反馈。成功只有无障碍状态；图片反馈同样留在灯箱内。
- `#readResponse` 接收原调用方的取消信号，成功及错误响应的正文读取使用与发送阶段一致的分类。
  主动取消不报离线；内部恢复超时、真实读流故障仍报连接不可用，旧连接结果受原 generation 约束。
  取消重选核对时清理本次进度，原 commandId、未知绑定及 Core 回执不丢失。
- 差异比较态不提供下载；磁盘上的 `.diff`／`.patch` 是有真实来源的普通文件，按来源及服务端能力下载原字节。
  不增加前端权限系统、下载管理器、轮询或协议；Host、数据库及文件生命周期保持原实现。

验证：`pnpm typecheck`、`pnpm build:desktop` 通过。`pnpm test` 为 247 个 Vitest 文件、2753 项通过，
Node 脚本 355 项通过、2 项既有平台跳过；文档及 Skill 检查通过。扩展原 ConsoleClient owner 覆盖
上传请求／成功正文／错误正文取消，以及核对正文时主动取消、超时、无主动取消的 AbortError 和连接替换；
原预览资源 owner 覆盖同一申请防重复、迟到反馈、跨会话及已关闭标签。
`test:file-preview-layout`、`test:host-web-recovery`、`test:host-web-recovery-live` 和 `test:host-web-html` 通过；
真实 Host 的手机视口验证错误归属、切换隐藏、收起与刷新、不支持预览时菜单下载、普通 patch 下载及图片无成功浮层，
下载保留逐字节比对和不创建整文件 Blob 的断言。Rust 本轮无改动，未重复执行其测试。
自动验收使用隔离数据、Skill Library、MCP 与 Chrome profile；Linux/Windows 原生及实体手机仍未实测。

## 文件查看与下载交互落地（2026-10-18）

沿用 `rovai/web-file-transfers` 工作树；合并主线 `80d11450b` 的断线恢复后，将已确认的 A 方案接入正式组件。
会话卡片整行打开、Agent 文件列表每行 56px，下载只位于查看界面；Diff/Patch 不提供下载，图片不新增可见标题。
HTML 预览／源码与下载统一图标，图片灯箱提供复制及浏览器原图下载／本机保存，手机触区为 44×44px。
文件恢复页和图片解码失败灯箱仍可按有效来源下载；文件已变化保留结构化错误，提供刷新预览入口。

复用既有下载、预览、上传恢复 owner，不新增平台或状态机。与主线合并时保留统一断线恢复入口，上传仍使用
原 commandId 和 Core 回执；刷新丢失字节先恢复连接再重选，摘要阶段断线释放本地进度记录。

真实 Host 验收发现并修正合并边界：主动取消上传只保留原操作的未知回执，不将健康页面切入全页断线恢复；
真正断线仍走统一恢复。既有 ConsoleClient owner 增加取消后仍可正常请求、原回执未丢失的用例。
同步协议测试的 schema 断言到本次合入主线的 155，保留其余指纹及兼容性断言。

验收结果（均在隔离数据及浏览器配置中运行，不使用日常 App 数据）：

- `pnpm typecheck`、`pnpm build:desktop` 通过；最后的取消修复重新执行 `pnpm build:web` 通过。
- `pnpm test`：Vitest 247 文件、2745 项通过；Node 脚本 355 项通过、2 项既有平台跳过；文档与 Skill 检查通过。
- `pnpm test:rust:pr`：475 passed、0 failed、1 个既有 ignored；本轮未新增 Rust 测试函数。
- `pnpm test:file-preview-layout`、`pnpm test:html-preview`（5 项）、`pnpm test:host-web-recovery`、
  `pnpm test:host-web-recovery-live` 与 `pnpm test:host-web-html` 全部通过。
  真实 Host 覆盖 HTML 交互／源码、二进制下载、同页重登后下载、图片解码失败仍下载、Diff 无下载、上传超限／取消／重选；
  HTML、二进制及图片下载逐字节比对，确认新下载未额外创建整文件 Blob。
- 正式组件视觉夹具验证日夜主题、桌面及 375px 手机视口：文件列表 56px，图标桌面 32px、手机 44px；
  文件变化提示可刷新，图片灯箱无新增标题，超预览预算仍有下载。未将夹具 HTML 通道用于正式实现。

仅 macOS 隔离环境和浏览器响应式视口，不代替 Linux/Windows 原生或实体手机验收。

## 文件传输审查收尾（2026-10-17）

针对 `208343138` 的固定提交审查，继续在 `rovai/web-file-transfers` 实施。独立核对后的处理：

- 确认重登回归：下载句柄改用已有的已证明编辑身份边界，再由 Core 重验来源；新票据只绑定新 Session，
  保留所见版本校验，另一个编辑身份仍被拒绝。没有增加前端句柄恢复机制。
- 确认阻塞扫描许可缺口：准备摘要和安全打开把许可交给实际阻塞操作，取消 HTTP 不提前释放；
  最终打开也保留活动许可，Body 取消与 worker 并发退出按已取消处理。
- 调整 Lagged 策略：暂停正文放行，建立新订阅窗口并核对当前来源；新缺口再核对，明确撤销仍终止。
  来源重验合并为一个循环；两秒兜底仍覆盖 Core 之外的路径变化和既有非统一撤销路径，不直接删除。
- 完成票据在缓存紧张时先回收，保留空闲重试；单独表达不可回收的票据容量，避免暗含小文件下载次数限制。
- 中断记录非凭证操作标识、阶段、安全错误码和交给 HTTP 的字节数，不记录 URL、票据、来源或路径。
- 上传多 Map 的维护风险成立，但没有发现本轮必须修复的新状态错误；本轮不重写原 commandId/回执恢复。

测试归属：扩展既有 content scan owner，以受控阻塞操作证明取消后许可仍被占用；既有 HTTP owner 覆盖
同编辑身份重登/跨身份拒绝/旧票据撤销/所见版本、20 次顺序下载及日志字段。新增一个低成本内存 owner
`event_gaps_revalidate_before_releasing_bytes_and_keep_explicit_revocations`，负责广播缺口、重验中的再次缺口、
字节门及明确撤销；这些时序不是原解析/分页测试的职责，不引入 SQLite/Core fixture。
最小命令：`cargo test -p rovai-web --lib`（12 项通过），Host HTTP owner 与
`pnpm test:host-web-html`（含设置退出、同页重登、原预览下载）通过；Web client/adapter 32 项及 TypeScript 通过。
最终 `pnpm test:rust:staged` 路由至完整 `cargo test --workspace` 并通过；Host/Web 构建、
`pnpm docs:test` 及以 `c69a97fbf` 为基线的 `pnpm docs:check:ci` 通过。工具链的 rust-objcopy
缺少 libLLVM 警告未阻断构建和测试；既有多标签草稿基线问题仍按下述记录处理。

交互稿由真实 ThreadNavigation、AppHeader、ThreadWorkspace、AttachmentCard、ImageGallery、FilePreviewProvider/Pane
和生产 CSS 编译成独立 HTML，模拟下载结果，不连接 Host、不传真实文件。保留 Porcelain Day / Steel Night，覆盖
桌面、手机、准备中、交给浏览器、文件变化、来源失效、不能预览及图片附件下载。原型源码按本地规则放在忽略目录，
交付 HTML 与截图独立提供；它是交互评审材料，不能替代上述真实 Host 验收。
本轮仍在 macOS arm64 隔离环境验证；Linux/Windows 原生与实体手机资格没有因此增加。

## 浏览器文件传输（2026-10-17）

独立分支实现 [Host Web v7](../../contracts/host-web-v7.md)：上传 30 MiB 与独立预览预算，
下载专用短期能力、背压、最终块校验、权限撤销和浏览器原生下载；恢复沿用 Core command receipt。
没有新 Rust 测试 fixture；扩展既有 HTTP Host owner 验证传输 seam，前端 transport owner 验证地址/代次/取消。

验证基线 `c69a97fbf`，工作分支 `rovai/web-file-transfers`。本机 macOS arm64：

- TypeScript、`pnpm test`（246 个 Vitest 文件／2,730 项，脚本 355 通过／2 项平台跳过）、
  Rust 默认工作区（473 通过／1 项既有忽略）、收尾 `rovai-web` 11 项、Desktop/Web 构建通过。
- 既有 Host HTTP owner 扩展并通过：30 MiB 精确边界及附加信息、取消后未绑定清理、私有来源拒绝、
  33 MiB 文件、64 MiB 背压／中途变化、空文件、独立额度、HEAD／Range、所见版本、退出及 Desktop 删除 Camp 撤销。
- 隔离 Chrome 使用生产界面验证原生 HTML／二进制下载、零下载 Blob、390px 直接入口、超限保留正文与附件、
  上传进度／取消／重选。未知上传重选和刷新恢复在 transport owner 中核对原 intent，避免第二个来源。
- Host 渠道和定时任务回归通过。`test:host-web` 的多标签用例未通过：新 CDP 标签默认 756px，桌面导航选择器失效；
  统一测试视口后进一步发现新标签复用了旧正文。独立构建基线 Web 也复现后者，当前本地 Composer store 仍按 Camp
  使用共享 localStorage。本次保留原测试判据，不把该套件记为全绿；跨标签草稿隔离需另行修复。

文档按通用治理门禁验证。本次没有真实模型调用、Linux/Windows 原生运行或实体手机验收，不推断这些平台已实测。

## Send 正文文件输入

按 User 消息 19 确认的 [r5](model-context-change-send-input-file.md)实施：Send 文件按现有 Schema
识别完整请求，否则保留 UTF-8 原文作为正文；只有正文文件可与发送参数组合。同步精简 Bootstrap、
Send help、根 help 和 cli-operations。正文文件目录不受新增限制，Skill interface 元数据保持原样。

方案基线为 `33f180460`，产品源码基线为 `70c9214bf47a677d018a7f2448583d6ec3422d22`。以下是代码与确定性验证的结果。

### 测试准入

新增两个 CLI 单元 owner：`send_file_input_preserves_text_and_complete_schema_requests` 拥有新文件分流、
原文保留、完整字段与参数冲突；`send_file_reader_accepts_only_regular_utf8_text_and_removes_one_bom`
拥有普通文件、编码和 BOM 准入。修复前原始正文文件不能发送，非法类型可能被普通 serde struct 接受；
现有 help owner 只有一个合法 JSON 文件案例，无法保护这些新边界。最低层临时文件夹具即可验证，
无需 SQLite 或真实 Runtime。更新教学、版本与 Charter owner。旧空正文 owner 扩展并改名为
`public_send_rejects_empty_and_oversized_bodies_without_publishing`，保留原空白拒绝并加入 ASCII/中文/emoji
超限与数据库消息数量不变；没有删除或永久禁用可执行测试。新增 CLI 进程边界 owner
`scripts/lib/send-file-input.test.mjs` 复用生产 CLI 和本地 IPC 夹具，验证 stdin/FIFO/零 IPC，
不能被纯 parser 代替；不把它误报为真实模型或 Core 发布验证。

最小命令：`cargo test -p rovai-core --bin rovai send_file_` 和 `pnpm test:send-input-file`。

### 验证结果

| 验证 | 结果 |
| --- | --- |
| `cargo test --workspace` | 465 通过，1 个既有 ignored；含 31 项 CLI 测试及新增两个 owner |
| 最后修改后 `cargo test -p rovai-core --bin rovai` | 31 通过 |
| `cargo test -p rovai-core --features extended-tests --lib context::tests::` | 9 通过 |
| `cargo check --workspace` / `cargo fmt --all --check` / `git diff --check` | 全部通过 |
| `--features slow-tests --lib` 的 8 个定向 owner | Charter 全文、冻结 Bootstrap、补发冻结、正文空白/字节超限零发布、publicOnly 寻址、原子发布/重放、User 通知、纯附件；全部通过 |
| `pnpm test:send-input-file` | 独立 CLI 进程及本地 IPC 验证通过；有外层 5 秒退出上限，未启动 App、Core 或真实 Runtime |
| Full check 接入 | `full` scope 的 `Rust full` job 显式执行 `pnpm test:send-input-file` 一次；本地命令及 YAML/前置工具顺序检查通过，尚未执行远端完整 workflow |
| 真实 Core / 原生 Codex 专项 | 基线旧 JSON → 候选恢复旧 JSON 并读新帮助 → 正文文件；3 次 Run、3 条消息，逐字读回、原 Native Binding 与冻结 Bootstrap 保留，使用脚本 Provider，详见[证据](../../research/send-input-file/README.md) |
| `pnpm skills:check` / `pnpm skills:test` | 12 个 Skill 校验、3 项治理测试通过 |
| `pnpm docs:test` / `pnpm docs:check` / 带真实 base 的 `pnpm docs:check:ci` | 10 项治理测试、版本与决定/链接门禁通过 |
| 完整教学对照 | 五组前后文本和九个基线源码摘要核对；新二进制 Send/root help 与 r5 全文逐字一致，其余 29 个命令 help 与当前 v36 CLI 逐字一致；Send reference、Schema、索引描述与 interface 元数据未改 |

慢速 Charter owner 首次运行发现一条旧断言仍要求 Bootstrap 出现 `--input-file`，已按确认文本修正并重跑通过。
IPC 夹具初次错误读取了请求的 `requestId` 而非既有 wire `request_id`，修正夹具后通过；生产 wire 未修改。

真实模型 12 Case Gate 缺少本次可用的冻结 team/模型和真实 Judge 配置，尚未执行。旧 Session
恢复、读取新帮助再发送已补原生 Codex + 真实 Core 的脚本驱动验收；不能据此宣称真实模型会自行
选择正确用法，或不会重复发送、循环查询帮助。真实模型连续发送、已学习新帮助后的旧版回滚、
其他 Runtime 与 Windows 真机专项仍未运行。默认 Node/Rust 回归和自动 PR gate 不包含 CLI 进程测试，
它由手动 Full check 稳定调用，不把其他入口通过当作该项通过。
旧 `smoke:builtin-cli` 仍有与本次无关的 Gather/Principal 过时断言；本次只同步相关输入教学断言，
检查脚本语法，不宣称该历史 Smoke 整体通过。

## 文件预览读取复用（2026-10-18）

三项优化的验证基线为 `35cbc308dba33d02031bb21f93fa3b217bbf9b73`。

- Desktop 在现有 handle 中增加一条最近成功定位记录，只有相同 offset 命中才复用行号；原读取前后校验保持。
- Web 在现有 Analysis 保存大小和原始修改时间。分页/定位从块行号选定区间读取；属性变化、缺失匹配 Analysis、
  短读直接失败，不重新分析或全文哈希回退；其他读取继续完整摘要。没有全文字节缓存。
- 共享 reload 在 HTML 资源预留前确认同一文件及两端既有版本字段；仅健康、有内容和句柄的自动刷新可短路。
  候选由既有 finally 释放，只消费开始水位，手动/错误/无句柄恢复完整加载。

当前规范由 [File Preview v23](../../contracts/file-preview-v23.md)、[Host Web v8](../../contracts/host-web-v8.md)
和对应架构拥有。旧已接受合同冻结，新增继承条款并更新现有导航；没有新增公开字段、协议版本、依赖、调度或重试系统。

效果计数都在现有测试夹具中，不建立基准测试框架：

| 场景 | 修改前 | 修改后 |
| --- | --- | --- |
| Desktop 第 524289 行，3.5 MiB 前缀 | 定位 3.5 MiB，分页再次读 3.5 MiB 前缀及 256 KiB 正文 | 定位一次，随后只读 256 KiB 正文 |
| Web 2165539 字节文件，第 250000 行 | 候选、定位、分页三次全文扫描/摘要，共 6496617 字节 | 候选 2165539 字节/1 次摘要，定位 65536 字节/0 次，分页 308200 字节/0 次 |
| 慢 HTML 的同版本重复通知 | 同一个新版本准备两次 HTML | 准备一次；补刷仅取得并释放同版本候选 |

Desktop 与 HTML 修改前由本 Thread 的临时夹具复现；Web 修改前依据原 scanner 三次完整读取路径，
修改后均由实际读盘字节和摘要/HTML 准备计数断言。分页读取包含块内前缀和最多三个 UTF-8 边界字节。

Rust 扩展既有 `resources::content::tests` owner 并按当前合同改名，没有新增或删除测试函数；
只替换已退出的“同候选分页必须拒绝等属性改写”断言。保留并扩展完整读取摘要拒绝、原始时间精度、
读中变化、UTF-8 跨块、长行、缩短和空文件；Host 集成同步接口约定。
共享控制器继续保留后台不读、失败不重试与迟到结果释放，并补同版本、水位推进、文件身份、摘要差异和强制恢复。

验证已通过：类型检查，五个相关 TypeScript 文件的 144 项测试，Web 读取 owner 定向测试，
完整 `pnpm test`（246 个 Vitest 文件／2793 项，脚本 357 passed／2 个既有平台 skip），
默认 Rust workspace（474 passed／1 个既有 ignored），Desktop/Web 构建，以及
现有 Host HTTP 集成 `node --test --test-name-pattern='Desktop and Web share' scripts/lib/host-web.test.mjs`。
Host 验收使用独立临时 data、Skill Library 与 MCP 路径，不启动模型。
`pnpm docs:test`、`pnpm docs:check`、以上述真实 base 为输入的 `docs:check:ci` 与 `git diff --check` 通过。

## Send 输入文件退出文件变化卡片（2026-10-19）

User 在本轮确认按实际 Send 输入路径过滤，并授权独立 worktree、PR 与 main 合入。
来源通过内部 IPC 绑定到已认证 Run/epoch，写入现有 Evidence JSON；无 SQL migration。过滤发生在原有终态
归约后，覆盖 snapshot/fallback、项目内外路径、多个 Send、统计与空卡片；成功来源推进原有失效水位。

新增纯归约 owner `successful_send_sources_filter_snapshot_and_operation_files_with_exact_paths`：原实现不能
消费成功 Send 来源；既有 managed-output owner 只处理 ingress unavailable，不能拥有“已准入文件被成功
业务来源排除”的不同语义。最小命令为 `cargo test -p rovai-core --lib --features extended-tests successful_send_sources`。
持久化／迟到／重启扩展现有 `terminal_runs_in_a_non_git_directory_project_independent_replayable_cards`，
复用其 SQLite fixture，因为纯归约不能证明 JSON 保存和水位恢复。CLI 来源扩展既有 `send_file_` 和
`send-file-input.test.mjs` owner；replay 来源绑定扩展既有 Built-in lease owner。

验证通过：`cargo check --workspace`、`cargo fmt --all --check`、
`cargo test -p rovai-core --lib --features extended-tests agent_run_file_change::`（22 passed）、
`cargo test -p rovai-core --bin rovai send_file_`（2 passed）、`pnpm test:send-input-file`（1 passed）、
`pnpm test:rust:pr`（474 passed，1 项既有手动 Runtime smoke ignored）、`pnpm typecheck`、
`pnpm test`（Vitest 2,798 passed；组合脚本 357 passed、2 项平台相关 skip）及文档治理门禁。
新增断言在首次验证时修正了 snapshot／operation 输出顺序假设及 macOS 临时目录 cwd 别名，未改变生产
路径身份规则。未启动真实 Runtime、模型或 Renderer；本项不宣称真实 Session 或 UI 点击验收。

## 紧凑文件卡片与粘贴内容前缀（2026-10-21）

- 基线为 `caf66a6ea`。
- 所有文件卡片最大宽度 224px；粘贴内容显示有界原文前缀及中英文类型标签。图片、原文件名、预览和移除流程保持。
- [Camp Attachment v12](../../contracts/camp-attachment-v12.md) 仅增加可选展示前缀。复用现有登记、草稿、发送快照和 Source Ref JSON；不新增迁移或后台读取。
- 扩展既有 Rust owner `source_ref_json_is_closed_and_pathless_view_is_stable`：旧记录兼容、前缀边界和序列化／投影；`source_path_message_bypasses_managed_attachment_publication`：实际发布持久化、全文读取保持。新字段在修改前会被 closed JSON 拒绝。没有新增、删除或禁用 Rust 测试函数。
- 最小 Rust 验证：`cargo test -p rovai-core --lib source_ref_json_is_closed_and_pathless_view_is_stable`；发布 seam 使用 `cargo test -p rovai-core --features slow-tests --lib source_path_message_bypasses_managed_attachment_publication`。沿用原有 fixture，不新建数据库测试。

验证结果：`pnpm typecheck`、`pnpm build:desktop`、`DOCS_BASE_REF=caf66a6eac581a62cb242b0c4037f60cb6855ed5 pnpm docs:check:ci` 通过。
`pnpm test` 最终完整通过：252 个 Vitest 文件／2854 项、Node 357 项通过／2 项平台跳过。此前并行构建时出现既有配置读取、评测子进程等超时；隔离复验与最终默认命令均通过，未修改其测试或超时配置。
`pnpm test:rust:pr` 默认 workspace 474 项通过／1 项既有 ignored；两个既有 Source Ref／实际发布 owner 定向通过。
`pnpm test:composer-input` 三项通过；最终共享卡片夹具额外验证中英文／日夜主题、恢复、纯附件发送与队员文件列表的实际宽度，截图人工复核通过。未启动日常 App、改动其数据或调用真实模型。

### Agent 文件列表宽度恢复（2026-10-21）

基线为 `c0f8a0df7309913f63f8e12c1fa41badd2e90950`。
恢复 PR #856 之前的 620px 列表上限和整行宽度，解除 Agent 文件区对用户 224px 上限的依赖；
用户文件卡片和长粘贴内容前缀保持。同步当前 UI、附件合同与版本概览；不改变数据、模型上下文或发布版本。

`pnpm typecheck` 通过；`pnpm test` 完整通过 252 个 Vitest 文件／2854 项与 Node 357 项／2 项平台跳过。
首次全量的既有钉钉文件交付用例等待超时，定向复验和完整重跑均通过，未修改该测试或超时配置。
`pnpm test:composer-input` 三项通过：既有生产夹具验证中英文、日夜主题、用户卡片 224px、
Agent 列表 620px 上限及 200px 窄容器收缩，截图人工复核通过。验收使用隔离 Electron，无 Core 或真实 Runtime。
基于上述基线运行通用文档门禁；源码布局评估与机械扫描未发现本次恢复的阻断问题。

## 轻量文件编辑（2026-10-29）

新增 Host `file_edit` 写入逻辑、Desktop/Web 文件适配、窗口编辑状态和 CodeMirror 编辑视图；UI 仅增加源码切换、圆点和路径行保存图标。
基线为 `4d274ad0a`。
Rust 写入单测 3 项通过；`pnpm test:rust:pr` 共 480 passed / 1 既有 ignored。完整 Vitest 为 3029 passed / 2 既有 skipped。
窗口草稿回归覆盖提交 A／继续输入 B、迟到读取、结果未知核对、版本冲突、失败关闭和同文件多标签关闭后继续保存。
Desktop/Web 前端构建与 TypeScript 检查通过；真实 preload 和原生窗口关闭夹具通过。
现有 Host/Web 集成 owner 在隔离工作区调用 Desktop admission 和 Web HTTP 两条真实链路并完成磁盘回读；
覆盖句柄归属、BOM/CRLF、JSON 转义后的请求大小、外部冲突、明确覆盖和删除后拒绝重建，无真实 Runtime。
V13 继续以模拟目录承载浏览交互，复用生产编辑组件；人工检查中英文、浅色/深色、720px 窄窗、草稿与撤销保留、
Markdown 保存后预览刷新、关闭确认和冲突取消。生产目录服务不由此次交互稿推导为已交付。
当前仅验证 macOS 开发产物，不代表 Windows/Linux 发行包或压缩体积已验收。
按 User 既有偏好提交并推送原分支，保留 worktree 待后续评审，不自动创建 PR。

### V14 实测后的四项修订（2026-10-29，User seq37）

基线为 `8d8aa769e`。交互仍使用既有字体、图标、路径行、草稿、撤销和关闭确认。

1. 模拟保存等待后重新读取 Map 当前条目，再比较版本和写入；外部修改／删除不能让旧对象返回假成功。
2. 目录只由自身展开状态控制。宽窗打开目录不打开预览、不创建虚拟标签；收起 sidecar、关闭最后一个文件都保留目录状态。
   这条最新批复取代先前“目录入口同时打开 sidecar／打开文件占位标签”和“关闭目录来源标签联动关闭目录”的交互；
   窄窗选文件后收起抽屉继续保留。删除原型中的虚拟标签与目录标签归属逻辑，不增加目录框架。
3. 生产编辑状态核对未知保存结果时区分提交内容、保存前基线、真正外部变化；基线未变只恢复手动重试，不弹冲突、不自动重写。
4. 生产编辑内容读取成功后才记已加载状态；临时失败保留预览，现有错误行提示“无法载入编辑内容／重试”，同版本可重试。
   真正不支持编辑保持只读；不增加权限选择界面。

验收继续分别记录原型与真实 Host：原型覆盖等待中的外部变化、目录独立显隐、核对三分支、首次编辑读取失败恢复；
现有 `host-web` 隔离 owner 补 Desktop/Web 保存与外部变化交错，以及 HTML 源码真实写入后重新取得预览内容。
不能以 HTML 内存 Map 或占位预览接口替代真实文件系统验收。目录服务仍不由本次原型推导为已经上线。

验证结果：

- 编辑 store 定向回归 13 项通过，其中新增 6 项覆盖未知保存三分支、覆盖保存的基线及首次读取失败；
  连同预览资源、HTML 生命周期和 Web 预览生成共 84 项通过。原有 A/B 输入竞态、草稿与关闭保护继续通过。
- `host-web` 既有隔离 owner 通过；真实 Desktop 保存请求在传输等待期间发生外部磁盘修改，Host 返回冲突且原内容保留。
  Desktop/Web 均实际保存 HTML 并回读，由生产 `onSaved` 回调自动发起候选刷新，分别核验 HTTP 页面和 Web 生成文档内容；
  HTML ready 提交由测试驱动，未将该集成断言当成真实浏览器像素验收。
- V15 模拟用例通过等待期间的 Map 替换、删除拒绝、重开回读及原有浏览状态检查；变换后的 TypeScript 无诊断。
- 实际 Safari 检查中文宽窗：两个入口互相开关、仅目录打开、sidecar 隐藏后目录保留、最后标签关闭后目录保留；
  首次编辑读取失败提示与重试恢复、离线未写入核对不弹冲突、保留草稿并手动重试成功。
  英文深色 720px 检查目录抽屉、选文件自动关闭、固定入口和原有源码／预览图标；截图与源码随 V15 交付。
- `pnpm typecheck`、Desktop/Web 构建通过，无新增依赖。文档测试 10 项通过，并执行当前文档门禁。
  Rust 生产代码未变，未重复全 Rust 套件；不推导 Windows/Linux 安装包、包体增量、崩溃恢复或外部进程强互斥。

### 连续保存后的预览补刷（2026-10-29，User seq41）

基线为 `ae7914205`。
共享 controller 按文件合并“保存后待刷新”标记，当前刷新结束后读取最新已保存内容；关闭、淘汰与释放时清理。
不更改布局、保存协议或编辑状态。新增一个 A→B→C 回归：延迟 HTML A，保存 B、输入 C，再完成 A；
最终模拟磁盘／预览／保存基线均为 B，草稿 C、CodeMirror 光标、撤销历史及编辑滚动位置保留。
已有迟到候选清理用例同时验证关闭、淘汰、冷却和释放后不会触发残留补刷。
该用例在旧 controller 上因缺少第二次刷新失败，修复后通过；文件预览、编辑状态和 Web HTML 相关 85 项测试通过。
`pnpm typecheck`、Desktop/Web 构建及文档治理单测 10 项通过。
`pnpm docs:check`、以 `ae7914205` 为 base 的 `pnpm docs:check:ci` 通过。
`pnpm test:rust:pr` 首轮 Core 433 通过、1 忽略，Runtime 子进程清理用例因
`runtime_probe_stdout_cleanup_timed_out` 失败；保留首轮结果，不记为全量一次通过。
单独重跑 `runtime_probe_process::tests::` 5 项通过，原 workspace 测试二进制复跑该模块同样通过；
`cargo test --workspace --exclude rovai-core` 补跑其余包通过。本轮未改 Rust 代码或测试。
本轮使用受控文件接口与 HTML 就绪回执验证共享 controller；没有新增浏览器或真实 Host 的端到端验收。

### 文件编辑主线交付（2026-11-01，User seq67）

复用原 worktree 与 `rovai/project-files-prototype`，合入 main `7fe673050`；用户明确要求 PR 合并与本机 App 安装。
范围为当前项目文本编辑、手动保存、未保存保护和连续保存后的预览补刷；生产目录服务仍未接入，历史 Diff 仍只读。
冲突合并保留主线 Thread 术语和文档导航，编辑决定改用未占用的 D71。CodeMirror commands 按实际 Renderer 用途声明为
devDependency，避免在编译后的前端之外重复携带 npm 包；不升级其他依赖。

合入后的本地验证：TypeScript、Desktop/Web 构建、文档治理通过；Vitest 3036 通过、2 既有跳过，Node 主套件
365 通过、2 平台跳过。默认 Rust workspace 480 通过、0 失败、1 既有 ignored，包含共享写入的 3 个 owner。
这些 owner 分别拥有格式与摘要冲突、不可回写来源拒绝、大小与同 Host 并发；先前没有写入合同，使用临时普通文件
而不是数据库/模型夹具；最小命令为 `cargo test -p rovai-core --lib file_edit::tests::`。
真实 preload 和原生关窗 owner 通过。隔离 Host/Web owner 经 Desktop admission 与 Web HTTP 完成真实磁盘保存、
外部冲突、明确覆盖、删除拒绝以及 HTML 候选内容回读，无模型或日常数据访问。

原生布局 owner 的旧断言分别依赖复制按钮加入前的表格 scroll 宽度、14px 文件图标和手写旧表格 DOM；
调整为测量完整表格 frame、区分 16px 类型图标与 14px 操作图标，并复用生产 SafeMarkdown。
只读夹具明确返回编辑不可用，不把缺少模拟方法误报为产品读取故障；没有为通过测试修改生产布局。
修订后的完整原生预览 owner 通过，覆盖阅读状态、窄窗、主题、File Change、查找与自动刷新。
macOS arm64 日常安装使用专用打包/验签门和非终止安装交接；实际安装结果及打包 App 隔离验收记录随本次交付保存。
本轮不据此推导 Windows/Linux、原用户数据副本或崩溃恢复验收。

## File Change 单行详情（2026-11-23）

会话卡片显示变更文件数和文件名。详情使用 40px 单行工具栏，窄栏通过文件路径选择器切换，
宽栏在文件列表中显示各文件统计。按第二轮设计稿确认的样式，标准差异和局部片段都从正文开始，
多次修改按时序用细线分隔。仅有路径的文件在阅读区显示唯一的“打开当前文件”按钮。
交互规则见[文件预览](../../ui/components/file-preview.md)。

`pnpm test:file-preview-layout` 在隔离 Electron 窗口通过，覆盖 420px 分栏、360px 英文单文件、
宽栏深色模式、32 个文件的键盘筛选、跨文件查找及打开当前文件后恢复阅读位置。
混合记录另在 360px 预览实测三段代码和两条分隔线，以及只记录路径时按钮文字可见、按 Enter 打开普通文件、切回原文件选择。
`pnpm typecheck`、`pnpm build:desktop` 和 `pnpm test` 通过。

## 项目目录浏览（2026-11-01）

补齐原交互稿尚未接入生产的目录树、Host 搜索与普通变化刷新。双入口共用独立目录开关，文件沿用现有阅读与编辑。
当前规范为 [File Preview v26](../../contracts/file-preview-v26.md)，取舍见 [D73](decisions.md#v1-72-d73)。
目录与 sidecar 独立收起，窄窗使用临时抽屉；不增加文件管理、索引或工作副本选择。

可用性收尾采用一次有界列目录、前端本地分批显示、可逆路径定位；移除逐文件登记和只读事件导致的刷新。
界面对齐 V15 的固定双入口、中性表面、紧凑行号和快速搜索；普通只读 Markdown 链接保留源码/预览切换。
验证扩展既有 3 项 Rust 目录 owner、Store、主题与真实 Electron 布局/目录 owner；Desktop/Web Host 保存联调沿用原测试。
本轮原生 UI 与打包验收范围为 macOS arm64；Linux 的事件种类回归不等同 Linux/Windows 整机验收。

## HTML 内部诊断 CSP 归因

保留作品安全策略，预览器只将当前内部诊断请求的明确 CSP 拒绝转为中性诊断不可用，并停止该文档的无效重试。
作者脚本、资源和业务策略错误继续可见，页面交互与文档状态不受辅助诊断影响。范围见
[File Preview v21](../../contracts/file-preview-v21.md)；真实浏览器回归覆盖严格 CSP、混合错误、导航及既有断流恢复。
本地 `pnpm test:html-preview` 的 5 项浏览器／Electron 测试通过；严格 CSP 只出现一次内部拦截且作品问题数为零，
混合场景保留 4 项真实错误。TypeScript、完整 `pnpm test`、默认 feature Rust workspace、桌面构建及通用文档门禁通过。

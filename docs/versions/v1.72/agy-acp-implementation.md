---
document_type: implementation-record
version: v1.72
last_updated: 2026-12-10
---

# Antigravity ACP 实施与验证

本分支基于主线 1e583f249，旧 print 升级样本由 09c4f606e 的 Core 创建。使用官方 agy 1.5.27 的 macOS arm64 二进制，SHA-256 为 55432efe2bd326182fcdba1d7492a31e2e5b10ce8282beee6e3951e25131ffd3。原生和 Core 夹具使用独立 HOME、原生数据与工作区，模型响应由本机 Gemini 兼容端点提供。匿名探针可初始化，session/new 返回 -32000。真实 Google 登录和付费模型未在本次验收中使用。

## 原生 P0

| 项 | 观察 | 实施选择 |
| --- | --- | --- |
| Steer | 1.5.27 的原 prompt 流出活动文本后发送同 Session 追加 prompt。原 prompt 先给 end_turn，随后追加文本到达 Provider，追加 prompt 再给 end_turn。 | 复用 Kilo 使用的聚合终态路径。ACP v1 的版本准入为 1.5.27 起的稳定 1.x。版本边界由共享 Steer 门禁测试覆盖。 |
| Compact | 手动 /compact 有 end_turn，本次没有收到独立压缩完成事件。自动阈值未观察。 | 保持 `Disabled`。 |
| 文件 | write 和 edit 的 completed update 携带标准 content diff。新增有 newText，替换的 oldText/newText 包含未改动的首尾行。 | 复用标准 Diff。 |
| 生图 | 受控 Provider 的工具集合未观察到生图工具及其图片归属。 | 退役旧 print 按 conversation/step 回读原生生图的路径。历史已保存的生成图可继续展示；新 ACP Run 可用 `rovai send --file` 显式分享图片。 |
| 原生续接 | 新 ACP ID 可在新 Host 上 resume。旧 print 如果把已回收的 Run tmp 记为首个工作区，resume 和 load 会沿用该目录，导致 Shell 失败。session/fork 接收同一个旧 ID，保留历史，并用当前工作区执行命令。缺失 ID 的 resume 为 -32603，load 为 -32002 且无结构化资源标识。 | 新 ACP Session 走共享精确恢复。旧 print 在输入投递前尝试一次原生历史迁移。fork 不可用或失败时，尚未开始投递的 Run 复用共享单次新建路径。 |
| 权限 | ACP 启动拒绝 --mode，但报告 accept-edits 和 plan。plan + sandbox 的写入会请求原生批准，拒绝后目标文件不存在。macOS 原生沙箱限制 CLI 读取 Run 私有上下文和连接本地 IPC，旧 print 同样受此限制。 | mode 随 Session，两个布尔开关随进程。原生请求在终端沙箱外执行时，审批说明明确显示其范围。 |
| MCP | 两个同名 HTTP server 分别完成握手。调用同名工具时实际使用 ACP 注入的端点。 | RovaiWins，使用 --process-per-session。 |
| 用量 | prompt 终态回报 inputTokens、cachedReadTokens、cachedWriteTokens、outputTokens、thoughtTokens、totalTokens。夹具输入 39 含 5 缓存，原生按 34 与 5 上报。outputTokens 已包含 reasoning。 | 共享 prompt 用量映射。插话请求的终态用量在汇总时并入原请求。usage_update 的 used/size 作为会话 gauge。 |
| 思考档位 | 官方 1.5.27 隔离探针中，`agy models` 与 `availableModels` 均列出带后缀的模型 ID。ACP `thought_level` 随当前模型更新：Gemini 3.1 Pro 回报 low/high，Gemini 3.8 Flash 回报 low/medium/high。显式选择 `gemini-3.1-pro-high` 回报基础模型 `gemini-3.1-pro` 和档位 high。 | 完整检测与刷新都读取 ACP `availableModels`，不再调用 `agy models`。两处 ID 相同，旧配置继续有效。目录没有逐模型档位字段，产品沿用同一个模型选择器。 |
| 后台 | 原生工具仍含 schedule 和子代理，当前没有已验证的后台关闭策略。 | 成功后回收 Host，继续持久 Session。 |
| 取消后自动续跑 | macOS arm64、官方 1.5.27 原生取证中，`run_command` 已转后台时，Core 取消并回收 Host。精确 `session/resume` 后，AGY 写入 NORMAL 优先级的系统通知，说明服务重启已停止后台任务并要求恢复工作。没有新的 `session/prompt`，AGY 就自行发起了一轮。前台命令被取消、后台命令自然结束两个对照均未触发。 | 仅 AGY 的 Ready 路由处理这类会话输出。首次输出触发一次 `session/cancel` 并记录 Host 诊断。空闲输出直接丢弃，空闲审批回复 `cancelled`。 |
| 自起轮再次取消 | 同一 macOS 取证中，向自起轮发送 `session/cancel` 会终止它的命令。未收到该轮的 prompt 终态，其后发送的显式 prompt 正常完成。Windows x64 的隔离直连样本也观察到，首段文本后再次取消会中断受控 Provider 流，AGY 未发送该轮的 `stopReason`。 | 原生 Session 可继续接收下一轮。Core 不等待自起轮终态。 |
| 自动恢复开关 | macOS 取证未发现 1.5.27 公开提供关闭中断会话恢复的启动参数、设置或环境变量。Windows 同版本的顶层帮助、ACP 帮助及公开 CLI 设置中也未列出这样的开关。 | 沿用现有 `agy acp --process-per-session` 启动参数。[官方 ACP 参数](https://antigravity.google/docs/ide/extensions/acp/) · [官方 CLI 参考](https://antigravity.google/docs/cli/reference/) |

配置与协议参考见 [Google Antigravity ACP](https://antigravity.google/docs/ide/extensions/acp/)、[Gemini API 自定义端点](https://antigravity.google/docs/cli/install?authuser=2&hl=pl)、[ACP Session Setup](https://agentclientprotocol.com/protocol/v1/session-setup)及 [Antigravity CLI 沙箱](https://antigravity.google/docs/sandbox/?tab=cli#cli-permissions-integration)。

## 实施矩阵

| 能力轴 | 接入 | 证据边界 |
| --- | --- | --- |
| Auth / Provider / Model | 原生凭据，保留默认模型，目录取 ACP Session | Verified：受控 Provider。NotObserved：真实 Google 登录与付费模型。 |
| Host / Fleet / LRU | 共享 Fleet，终态后回收 worker | 本版使用每轮回收，后继按精确 Session ID 恢复。 |
| Native Session / Continuation | ACP Session 精确恢复，旧 print 原生迁移 | 新 ACP 会话跨 Core 重启仍用同一 ID。旧会话的模型历史、Rovai Binding 与受理水位沿迁移路径保留。 |
| Bootstrap / Context | FirstPayload 的同一原文和水位 | 载体与证据范围见[模型输入说明](model-context-change-agy-acp.md)。 |
| Compaction | Disabled | NotObserved：可准入的原生压缩完成信号。 |
| Skills | Core 只读发现 AGY 已有的项目与用户 Skill，项目目录加入共享祖先扫描。Toolbox 从共享受管根通过 Bootstrap 索引与显式消息链接暴露。 | 当前 Run 不向项目目录写入 Skill。未验选中 Skill 后的真实调用。[现行 Skills 架构](../../architecture/skills.md) |
| External MCP | 共享 additive projection | Verified：HTTP 注入及原生同名优先级。 |
| Tool / Action / Output | 共享 lifecycle 和终态 Diff | Verified：write、edit 与 shell 的结构化终态。 |
| Narration / Final / Missing-Send | 共享 prompt 终态及 CLI 优先 | 标准终态参与结算，首轮 CLI 发言经 Core 验证。 |
| Permission / Approval / Workspace | 原生审批与只读保护 | Verified：选择和拒批后零写入。 |
| Built-in rovai CLI | 共享租约与 IPC | 烟测显式配置 `sandbox=on`、`dangerously_skip_permissions=off`。使用原生单次审批后，CLI 发送成功。拒绝同类请求时无 CLI 发言。 |
| Usage / Cache / Cost | 终态 prompt 用量，插话用量并入本轮，资源量按 gauge | Verified：计数桶与受控 Provider 下的原生 Steer 汇总。NotObserved：真实账号的用量与费用。 |
| Retry / Queue / Cancel / Cleanup | 共享状态机与 Host 回收 | Core 验证 Steer 同 Run 结算、取消后阻止迟到写入和旧进程回收。Windows 后继 Run 在同一 Session 可成功结束，但仍观测到旧轮输出进入新 Run。 |
| Ready / Version / Platform | 四个平台 Preview | macOS arm64 和 Windows x64 均有 1.5.27 原生证据。Windows 后台取消的输出归属验收失败。其他平台 NotObserved。 |

## Core 验收

Rovai 给 AGY 新队员的预填值是 `accept-edits`、`sandbox=off`、`dangerously_skip_permissions=on`。此处的沙箱审批用例显式采用开启沙箱并保留审批的配置。

此前 macOS arm64 的普通 ACP 与旧 print 升级两次 smoke 均通过。升级验收先用 09c4f606e 的 Core 创建并完成一次 print Run，再用当前 Core 打开同一份隔离数据。首条消息直接进入 ACP，安装刷新在该轮结束后验证。Provider 仍收到旧模型历史，Rovai Binding ID 和代次延续，首条 ACP 输入沿原水位续聊。Shell 与内置 `rovai send` 在新原生 Session 上执行成功，后继 Run 用该 Session 冷恢复。原取消用例对单次获批的 Shell 写入进行中断，检查命令已经启动并且后续写入未发生。

旧历史缺失用例在修复前复现 `session/fork` 返回 `-32002` 后首轮失败。修复后首轮新建 Session 并成功运行，Binding 代次递增一次，记录原生会话连续性丢失。原 Thread 消息仍可读取，后继 Run 精确恢复新 ACP ID。另用 1.5.27 的 ACP 代理仅隐藏初始化的 fork 能力，确认 Core 直接走 `session/new` 回退，未发送 `session/fork`。

同一隔离 HOME 下，完整检测与强制刷新的 ACP 目录均包含旧 `agy models` 的 25 个 ID。Core 以旧的 `gemini-3.1-pro-high` 发起任务。代理将原生成功的 mode 响应置为空对象，任务和拒批用例仍通过。受控 Provider 下，原生 CLI 在一次 Steer 中分别报告 49 和 98 token，Core 对同一 Run 汇总为 147。两个到达顺序另由确定性测试覆盖。

运行 `ROVAI_ANTIGRAVITY_BIN=/absolute/path/to/agy pnpm smoke:antigravity-runtime`。升级用例另外设置 `ROVAI_AGY_BASELINE_CORE`，指向 09c4f606e 的 Core 可执行文件，其同目录需有该基线构建的 `rovai` CLI。设置 `ROVAI_AGY_LEGACY_HISTORY_MISSING=1` 可在隔离样本内移走旧 AGY 历史，验证单次新建、连续性事件与后继精确恢复。

### Windows x64 后台取消复验

2026-12-10，在 Windows 10 Pro 22H2 x64（19045.6466）上，用官方 AGY 1.5.27、实际 Core 和本机受控 Gemini Provider 复验。ACP Host 对 AGY 恢复使用兼容的 Windows 可执行路径。共享 Diff 路径解析接受 `/X:/` 和 `/X:\` 开头的盘符路径。中文和空格目录下，首轮 bundled `rovai.exe` 经命名管道只发布一次，命令 stdout 可见，write/edit 的完整前后正文与持久化一致。

后台取消用例将 `WaitMsBeforeAsync` 设为 1000 ms。夹具同时收到 `run_command` 的工具返回并看到实际子进程启动标记，随后由 Core 取消。受控 Provider 用不同文本标识自动恢复和后继业务输入。验收检查公开消息、本轮事件、持久化执行证据和迟到文件。原命令已终止，原定 15 秒的写入在 16 秒后仍未发生。两个 AGY 进程、PowerShell 和命令子进程均已退出。

在一个 Ready 样本中，AGY front 依次记录了 `session/resume`、一次 `session/cancel` 和新 `session/prompt`，后两条分别在 16:47:25.131 和 16:47:25.418（UTC+8）。另一个样本中，front 在 16:44:47.749 已收到新 `session/prompt`，Provider 在 16:44:47.923 才送出旧轮标记，16:44:47.976 收到新输入。后继 Run `b5369f96cbd4` 与上一轮的原生 Session 摘要相同，终态为 succeeded，公开回复同时包含 `AGY_CORE_RECOVERED_OUTPUT` 与 `AGY_CORE_SUCCESSOR_OUTPUT`。该 Host 的空闲取消诊断数为 0。按用户决定保留 Ready 修复，旧输出归属仍记失败。

加入 [R3 Charter 规则](model-context-change-agy-acp.md) 后，Windows 主 smoke 的 17 项中 16 项通过。Provider 在普通会话首轮看到了完整规则一次。后继 Run `f78cd22f02d7` 的原生 Session 摘要仍为 `bcfb6795909c`，其唯一公开回复为 `AGY_CORE_RECOVERED_OUTPUTAGY_CORE_SUCCESSOR_OUTPUT`。新规则提供模型指引，后台取消后的输出归属仍是产品验收失败项。分配 HTTP MCP 后实际调用投影端点，撤回后调用原生端点。独立命名管道、旧 print 迁移及 fork 失败新建用例均通过。

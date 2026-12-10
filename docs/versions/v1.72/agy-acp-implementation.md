---
document_type: implementation-record
version: v1.72
last_updated: 2026-12-09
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
| Retry / Queue / Cancel / Cleanup | 共享状态机与 Host 回收 | Core 验证 Steer 后同 Run 结算、取消时终止 Shell、同 Session 后继成功。 |
| Ready / Version / Platform | 四个平台 Preview | 原生证据限 macOS arm64 1.5.27，其他平台 NotObserved。 |

## Core 验收

Rovai 给 AGY 新队员的预填值是 `accept-edits`、`sandbox=off`、`dangerously_skip_permissions=on`。此处的沙箱审批用例显式采用开启沙箱并保留审批的配置。

普通 ACP 与旧 print 升级两次 smoke 均通过。升级验收先用 09c4f606e 的 Core 创建并完成一次 print Run，再用当前 Core 打开同一份隔离数据。首条消息直接进入 ACP，安装刷新在该轮结束后验证。Provider 仍收到旧模型历史，Rovai Binding ID 和代次延续，首条 ACP 输入沿原水位续聊。Shell 与内置 `rovai send` 在新原生 Session 上执行成功，后继 Run 用该 Session 冷恢复。取消用例对单次获批的 Shell 写入进行中断，检查命令已经启动并且后续写入未发生。

旧历史缺失用例在修复前复现 `session/fork` 返回 `-32002` 后首轮失败。修复后首轮新建 Session 并成功运行，Binding 代次递增一次，记录原生会话连续性丢失。原 Thread 消息仍可读取，后继 Run 精确恢复新 ACP ID。另用 1.5.27 的 ACP 代理仅隐藏初始化的 fork 能力，确认 Core 直接走 `session/new` 回退，未发送 `session/fork`。

同一隔离 HOME 下，完整检测与强制刷新的 ACP 目录均包含旧 `agy models` 的 25 个 ID。Core 以旧的 `gemini-3.1-pro-high` 发起任务。代理将原生成功的 mode 响应置为空对象，任务和拒批用例仍通过。受控 Provider 下，原生 CLI 在一次 Steer 中分别报告 49 和 98 token，Core 对同一 Run 汇总为 147。两个到达顺序另由确定性测试覆盖。

运行 `ROVAI_ANTIGRAVITY_BIN=/absolute/path/to/agy pnpm smoke:antigravity-runtime`。升级用例另外设置 `ROVAI_AGY_BASELINE_CORE`，指向 09c4f606e 的 Core 可执行文件，其同目录需有该基线构建的 `rovai` CLI。设置 `ROVAI_AGY_LEGACY_HISTORY_MISSING=1` 可在隔离样本内移走旧 AGY 历史，验证单次新建、连续性事件与后继精确恢复。

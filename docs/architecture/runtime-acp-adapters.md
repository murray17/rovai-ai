---
document_type: architecture
architecture: runtime-acp-adapters
authority: runtime-product-acp-integration
status: accepted
last_updated: 2026-12-17
---

# 共享 ACP 的 Runtime 适配

以下规则限定共享 ACP Host 在各产品上的启动、恢复、MCP 与观测行为。选择产品或判断本机可执行性查[Runtime 准入与产品目录](runtime-catalog-boundaries.md)。DeepSeek Harness 与 MiniMax 的目标模型流程见[按模型读取与执行](runtime-model-adapters.md)。

[Antigravity](#antigravity-执行边界) · [Command Code](#command-code-acp-实施边界) · [Cline](#cline-实施边界) · [Cursor](#cursor-agent-当前边界) · [Goose](#goose-官方-acp) · [Hermes](#hermes-受管-acp) · [Kilo](#kilo-官方-acp) · [Kimi](#kimi-code-当前边界) · [Grok](#grok-build-当前边界) · [OpenCode](#opencode-v2-后台命令) · [Qoder](#qoder-原生后台子代理) · [TRAE](#trae-cli-cn-当前边界)

## Antigravity 执行边界

Antigravity 使用官方 ACP v1，Core 启动每 Session 独立的原生 worker，发送共享 FirstPayload，并以原生 Session、prompt 与当前 Run 的归属处理事件。外部 MCP 使用当前 Run 的共享投影。进程成功或取消后由 Fleet 回收，后继以完整原生 ID 续接。明确无法恢复且尚未投递时至多新建一次。权限的 sandbox 与 skip flags 在进程启动时落实，业务输入前通过 ACP 设置 Session mode。模型目录与执行使用同一 ACP Session 列表。

macOS 沙箱限制子命令访问内置 CLI 的私有 IPC。原生要求在沙箱外执行时，现有审批显示该范围，并按原生选项回传本次决定。

对已确认的旧 print 会话，Adapter 在首条 ACP 业务输入前调用原生 `session/fork`。历史迁入当前工作区，源会话仍可读取。Core 核对原 ID、Binding 和未投递状态，在迁移成功后更新原生 Session ID，并沿用该 Binding 的已受理水位。fork 不可用或未取得有效新 ID 时，尚未开始投递的 Run 复用共享路径新建一次 Session，并记录原生会话连续性丢失。

旧 print 的执行与终态规则见[历史 print 合同](../contracts/runtime-launch-and-verification-v64.md#antigravity-整轮执行时限)。本版取舍及目标机覆盖见[实施记录](../versions/v1.72/agy-acp-implementation.md)。

## Command Code ACP 实施边界

官方 `command-code-cli` 最低 1.88.0，使用用户原生 HOME、官方 Mod、标准 ACP 和共享 Fleet。按作用域、成员、Binding ID 和 canonical cwd 复用健康空闲 Host，按精确 Session ID 续接，冷启动才验证入口和指纹。显式禁用或删除安装仍阻止获取。目录、程序指纹和外部原生配置变化不自动换 Session。实际启动设置或有效的 MCP 分配变动定向退役 Host，忙碌进程先完成 Run；重复且无变化的保存不退役。

每 Host 一个 Mod，初始化一次校验 revision、nonce 和 PID 并删除 ready 文件。每次发送先经 ACP `/rovai-bootstrap` 交付该 Run 冻结的完整正文，官方 `appendSystemPrompt({state})` 将其追加至原生 System，user 只有动态输入。控制失败停止准备，控制回复不产生业务终态或用量。同 Run 重试用原冻结字节，后继 Run 使用新身份。Mod 在 `onSessionStart` 过滤 `ask_user_question`，原生 Skills 在 user/project 的 `.commandcode/skills`、`.agents/skills` 原址发现。

MCP 在 `session/new|load|resume.mcpServers` 投递，原生同名优先。1.88 默认工作目录直接传 command/args，不同 cwd 使用既有 launcher，wire 边界转义 env/header 一次。恢复不预查 Session 列表。原生 1.88 可能接受不存在的 ID，不能保证历史完整；认证和网络错误仍上报。显式选模用原生 ACP 目录 ID，包含 Provider 前缀与碰撞别名。Windows 的含空格 MCP 可执行路径／复杂 argv 遵循上游限制。拒绝写入后若原生未返回最终文字，按缺失最终输出处理。

macOS arm64/x64、Windows x64 和 Linux x64 分别为 Preview。[平台准入](../runtime-compatibility.md#平台准入)、[启动与恢复合同](../contracts/runtime-launch-and-verification-v72.md)、[1.88 验收](../versions/v1.72/command-code-native-simplification.md)

## Cline 实施边界

Cline 四个平台均未开放发现、检查、设置、引导、队员选择或运行。保留既有身份、配置、历史和证据。已测 3.0.70 的普通 CLI 能压缩，上游 ACP 尚未提供原生压缩配置。[目标版本验收](../research/cline-runtime/acp-retirement-2026-10-08.md)、[暂停准入决定](../versions/v1.72/decisions.md#v1-72-d31)

保留的实现仅使用官方 `cline --acp` 和共享 Client/Host/Fleet。认证与刷新由原安装拥有，必要的静态 Key 参数只做 BYOK 适配。初始化后冻结的 Bootstrap 经原生 System Rule 提供，user 只有动态输入。安装不消费 ACP mcpServers 时使用 Host 私有原生配置，同名项只投递一次。只读观察仅保留原生数值，apply_patch/editor 的成功只报告 mutation，命令失败时不扫描文件补造 Diff。

冷恢复按原生声明 load/resume，重放隔离后才提交新输入。旧 Native Hub Binding 通过不兼容替换推进 generation，保留公开与原生历史，不搬运隐含上下文或重发输入。已确认归属的旧进程可经通用账本回收。[官方 ACP 合同](../contracts/runtime-launch-and-verification-v54.md#cline-official-acp)

## Cursor Agent 当前边界

`cursor-agent` 复用 ACP v1 Host，并依赖 Cursor vendor extensions。产品优先解析 `cursor-agent`；兼容别名
`agent` 必须先通过 Cursor build identity 校验，避免与 Grok Build 等同名程序碰撞。Host 使用
`<resolved-executable> acp`，initialize 后有界调用 `authenticate(cursor_login)`，再建立 `session/new`。

`cursor/ask_question` 与 `cursor/create_plan` 只能进入唯一 Active Prompt；当前分别返回 skipped/rejected。
三个已知 private notification 保持私有，未知 Cursor request 返回 Method not found。External MCP、cold
continuation、Missing-Send、Usage、Bootstrap Compaction detector 和细粒度 Activity 都没有真实资格证据，保持禁用或
run-level。执行台展示不为 Cursor 修改启动环境、创建配置 Overlay 或追加 Hook；Cursor 当前没有 Compaction 展示入口，
该观测范围不能作为真实 Cursor AgentRun 资格证据。
Cursor Host 完成 Run 后停止，不跨 Run 延伸未证明的进程状态。

Cursor 的原生 Skill 路径由[发现实现](../../crates/rovai-core/src/native_skills.rs)声明，加载和调用尚无产品资格证据。当前所有平台均未准入，设置与普通执行入口不提供 Cursor；既有身份用于历史读取。[隔离探测的覆盖范围](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-08-22-cursor-agent-20260811-e8db854-隔离探测与未准入记录)。

## Goose 官方 ACP

官方 `goose acp` 使用共享 ACP、Binding、Fleet 和审批。执行及探测在子进程设置 `GOOSE_DISABLE_SESSION_NAMING=true`，省去辅助标题请求。一个 Binding 对应一个 Host，精确 `session/load` 的回放与业务输入隔离，普通完成与确认取消可 Warm。原生 keyed System append 每轮替换冻结 Bootstrap，普通 prompt 只发动态输入；子代理和摘要有自己的 System。edit 使用成功 before/after，write 仅凭同路径的显式 Created 回执生成新增 Diff。

完整目录直接读官方 Provider inventory/defaults，无需创建 Session。显式强刷在总期限内等待 started 或 already-refreshing 的项结束再读取，部分成功保留有效结果，全部失败或超时保留旧目录。目标参数按需查询，显式 Provider 经 `_meta.provider` 在新建 Session 时传入；仅目标查询传 `_meta.enabledExtensions: []`。目标成功只更新该模型，按精确 ID 在剩余期限内尽力删除临时会话。未指定模型沿用新建或恢复会话中的原生选择。

每轮投递当前 MCP 分配，精确恢复后在一个短期限内尽力移除已撤销的 Rovai 项，原生扩展保留。本地超时只诊断，重分配先回收旧 Host 再精确恢复；保存不主动停止 Host。不同 cwd 使用 bundled Rovai 入口。按派发前的原生累计通知基线归并用量，逐消息补 cache。原生权限、认证与配置由 Goose 拥有。[启动与目录合同](../contracts/runtime-launch-and-verification-v97.md)、[接入验收](../versions/v1.72/goose-acp-implementation.md)

## Hermes 受管 ACP

Hermes（`hermes-cli`）在 macOS arm64/x64、Windows x64、Linux x64 均按 `enabled` 开放。用户界面显示实际机器状态；该准入不宣称四个平台均已完成资格验收。
设置、引导、成员/Skills 菜单和监控筛选复用 Core Admission，仅在已准入主机提供 Hermes；未准入主机不保留占位。
共享准入继续限制普通发现、检查、配置和执行，不删除既有记录。
平台状态见[准入矩阵](../runtime-compatibility.md#平台准入)。保留的共享 ACP 实现直接启动官方入口，
使用用户原生 `~/.hermes` 与精确 Session resume；无私有 Home、启动器或专用 Gateway。
Fleet 只拥有 ACP 客户端根进程，原生共享执行端不随 Run 回收。

原生配置启用 `clarify` 后，官方 ACP 的选择题及开放题权限卡片进入共享问卷不支持处理，
不创建执行审批、不代选答案；已识别的损坏问卷也不回落授权。后继输入沿原 Session 继续。

模型的普通 CLI 调用通过原生逻辑 Session 定位唯一 Conversation/活动 Run，并复用现有 lease、
Router、回复和回执。按调用时归属，不追溯旧后台程序最初属于哪轮。
FirstPayload 只保留首次及真实规则更新，不进行压缩补发。未确认的 MCP 撤销、原生工具终止和
增强详情不声明成功；未知输入不自动重放。具体合同见
[Hermes Managed Runtime v1](../contracts/hermes-managed-runtime-v1.md)，理由见
[原生会话定位决定](../versions/v1.72/decisions.md#v1-72-d67)。

## Kilo 官方 ACP

Kilo 官方 ACP 在 Thread、成员、Native Binding 及适用配置内复用共享 Host。MCP 保存后，下一 Run 获取时才比较投影并在不兼容时回收旧进程，精确恢复原 Session ID。Bootstrap 经原生 instructions reader 在原有规则顺序内投递，用户插件与 pure 模式保留。权限只在正式进程设置 `KILO_PERMISSION={"*":"allow"}` 作为进程默认，原生决定最终值；健康检查与目录不传该变量。

原生环境关闭后台子代理，前台 task 经共享 normalizer 投影，未独立观察子会话工具时只展示实际报告。文件结果使用共享 Diff；不同 cwd 的 MCP 使用 bundled CLI 私有启动模式。成功 Steer、已确认收尾的取消可经共享 Fleet 复用；异常、未知、超时或退役则回收。进程隔离与实际回收分别确认，缺少 handle 不能写 cleanup ACK。[活动投影](../contracts/run-process-detail-surface-v58.md)

完整目录通过一次官方 `models --verbose` 读取模型及 variants，不创建 ACP Session 逐项扫描。CLI 未报告的默认模型或强度保持未知，实际 Run 交给 ACP。健康检查既不读取模型目录也不推进目录成功时间。Linux x64 上的版本检查、目录读取和 ACP 启动请求分别有独立时限，取消时限保持不变。

macOS arm64、macOS x64、Windows x64 和 Linux x64 均已通过平台验收。macOS x64 按维护者确认采用[本次 arm64 验收结论](../research/kilo-runtime/README.md#macos-平台验收)。[Kilo 启动合同](../contracts/runtime-launch-and-verification-v87.md)、[逐平台准入](../runtime-compatibility.md#platform-admission)、[目录验证](../versions/v1.72/kilo-bulk-models-probe.md)

## Kimi Code 当前边界

Kimi 通过 `kimi acp` 和共享 ACP Host。Provider、凭据与默认模型由官方 `config.toml` 及原生环境拥有。正式运行、普通检查与目录查询均保留原生 HOME 和可选的 `KIMI_CODE_HOME`；Core 不读写或迁移旧专属 env 文件，私有值不进入 Evidence、数据库或公开命令。Probe 只隔离 cwd，不把测试 Session 写入正式 Binding。[官方配置合同](../contracts/runtime-launch-and-verification-v56.md)

Kimi 使用标准 Client Terminal 的 `local_bridged`，通过 create/output/wait/kill/release 执行 Shell，具备资格的版本使用 4 MiB 输出限制。健康、静止且兼容摘要完全相同的 Host 才进入 Warm LRU。冷恢复优先精确 `session/resume`，无该能力才经隔离回放的 `session/load`；返回 ID 必须相同。旧 v22 私有 Home 不自动迁移或删除，旧 Binding 不可见时最多一次 continuity-lost 替换。[终端边界](runtime-host-execution.md#acp-client-terminal-边界)、[0.38.0 arm64 验收](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-08-24-kimi-code-0380-acp-client-terminal-macos-arm64-产品-smoke)

ACP 普通文本原样进入执行证据和最终文字，不能凭 `<think>` 标签推断私有推理。MCP 按 `AdditivePerRun / RovaiWins` 经标准 new/resume/load 参数追加，解析后的 Server 集合参与 Host 兼容，Run-local 证据 digest 不参与。压缩完成仅按关联的活动 Prompt 生命周期和 idle/detached 精确完成帧尽力识别，异步命令公告仅作私有 metadata。原生 Skill 原址发现，数值用量由监控的 Session JSONL 路径读取。[原生 Skills](skills.md)、[数值来源](runtime-monitoring.md)

macOS arm64/x64 与 Windows x64 各有独立资格记录，Linux x64 为 Preview。arm64 的真实 Shell 和清理证据、Intel Mac 的发布确认及 Windows 目标机证据分别适用。[平台证据](../runtime-compatibility.md)

## Grok Build 当前边界

Grok 使用 `grok --permission-mode <effective> --no-auto-update agent --no-leader [--plugin-dir <private-root>] stdio`。BYOK 优先已广告的 `xai.api_key`，无 overlay 时只接受经原生广告的非交互默认、`cached_token` 或 `xai.api_key`。模型来自真实 Session，显式选模走 `session/set_model`。

官方 `$GROK_HOME/config.toml` 拥有模型、Provider 和凭据引用。私有 `.env` 仅注入官方全局 API key 或 TOML 的 `env_key/env_http_headers` 所引用的值，兼容官方 `api_key`。正式运行与普通 Probe 均继承原生 Home，Probe 使用临时 cwd，原生初始化可能联网或落盘。

最低版本 1.0.0。低于门槛为 `light_failed`，普通检查只验证必要认证、初始化及当前模型。冷续接只用精确 `session/resume`，目标失败按合同最多一次 fresh fallback。new/resume 均传原 cwd 与 `additionalDirectories=[]`，1.0.70 拒绝非空附加目录；规则仅在创建时经 `_meta.rules` 传入。[Session 参数](../contracts/runtime-launch-and-verification-v74.md#grok-cwd-only-session-参数)、[Grok 1.0 验收范围](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#grok-build--100-当前支持合同)

External MCP 策略为 `AdditivePerRun / NativeWinsSkip`。ACP 忽略 mcpServers 的入口通过 Host 私有临时 Plugin 追加，用 `grok inspect --json` 识别原生命名，冲突保留原生。集合参与 Host 兼容，Plugin 随 Host 清理。普通 ACP 文本原样投影；按 Session 和 prompt ID 归属 `turn_completed` 的 token 并去重，费用不从 token 推算。macOS arm64/x64 与 Windows x64 各有资格证据，Linux x64 为 Preview。[监控来源](runtime-monitoring.md)、[逐平台证据](../../qualification/runtime-platform/)

## OpenCode V2 后台命令

OpenCode V2 的工具调用结束后，命令仍可能在后台运行。ACP Host 收到已知根会话的后台命令回执后，持续保留这一标记。Run 结束时，仍有活动子会话或带有该标记的 Host 由 Fleet 回收，避免后台结果在 Run 外再次唤醒原会话。取舍见 [V1.72-D120](../versions/v1.72/decisions.md#v1-72-d120)，实测见[回收验收](../versions/v1.72/opencode-background-reap-proposal.md#6-实施与验收)。

## Qoder 原生后台子代理

Rovai 启动 Qoder ACP 时，在环境合并后设置 `QODER_ENABLE_AGENT_SESSIONS=0`，保留原生同步 Agent。
不写用户配置，不修改 Bootstrap、工具结果或 Session 绑定；仅 Host 兼容摘要记录固定策略，旧 Host 按现有机制重建。
该开关限制 Agent 后台会话、命名队友及 `/subtask`，不代替 Bash 后台命令策略，也不新增异步续跑。
版本与真实调用覆盖范围见[同步子代理验收](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-11-01-qoder-同步子代理启动策略)。

## TRAE CLI CN 当前边界

TRAE 使用 `traecli acp serve`。新队员默认 `bypass_permissions`，也可选 `default`。静态发现支持保存与尝试执行，主动 ACP 检查仅供诊断。任务在真实 Session 验证权限模式、协议及显式模型选项，成功后在同一 Host 发送输入。显式模型使用完整原生选择 ID。[TRAE 模型合同](../contracts/runtime-launch-and-verification-v99.md#trae-显式选模)

IdleWarm 命中直接复用原 Session。冷恢复要求入口指纹、安装及协议、Host 配置、workspace、访问隔离、模型和权限兼容。首选已验证的 `session/resume`；0.120.52 未通过 exact-ID Resume 探测，转用 `session/load`。精确路由在请求前进入 LoadingReplay，重放的文本、工具、审批和用量均隔离，只有匹配成功 response 才放行当前 prompt。共享读取器按单帧限额（默认 64 MiB，可配置）持续消费，无累积字节门槛，恢复有 120 秒期限。

只有原生明确拒绝目标或恢复能力不可用且尚未投递输入时，最多一次 `session/new`。成功才替换持久化 ID，否则保留旧目标；网络、认证、超时或本地读取容量失败只清理 Host。accepted 或 unknown 输入不重发。不使用 AUTO resume、原生文件或最近 Session 扫描。

MCP 按每 Run 冻结的定义经 new 追加，解析后的 Server 集合、cwd、权限和 Session 进入 Host 兼容，Run-local 文件的 digest 不进入。正式 Bootstrap 使用首包 Charter，用户与项目 Skills 在原址发现。没有可靠结构化压缩完成信号，detector 为 Disabled。Missing-Send 依赖 zero-send、accepted-send suppression、tool→final 三项专项证据。[TRAE 初始准入](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#trae-cli-cn-v083-准入记录)、[上下文补发](native-session-bootstrap-redelivery.md)

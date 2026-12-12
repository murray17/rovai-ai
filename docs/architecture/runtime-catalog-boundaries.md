---
document_type: architecture
architecture: runtime-catalog-boundaries
authority: runtime-catalog-and-preview-boundaries
status: accepted
last_updated: 2026-12-12
---

# Runtime 目录、准入与机器状态

[平台准入](#四层权威) · [安装与验证](#安装发现与真实-host-验证) · [模型缓存](#模型目录缓存与执行事实) · [失败归属](#内部诊断与公开-runtime-failure)

按产品查[兼容表](../runtime-compatibility.md#runtime-compatibility-matrix)，按运行方式查[宿主与权限](runtime-host-execution.md)、
[共享 ACP](runtime-acp-adapters.md)、[按模型适配](runtime-model-adapters.md)或[原生协议](runtime-native-adapters.md)。
字段见[运行合同](../contracts/README.md#智能体与执行)，实测范围见[逐平台证据](../research/README.md#runtime-实测与准入)。

## 四层权威

| 决策 | 权威 | 影响范围 |
| --- | --- | --- |
| 这是哪个产品 | 封闭的 [AdapterKind](../../crates/rovai-core/src/agent_profile.rs) 与 Adapter Registry | 稳定 wire 身份、适配器接口和历史数据 |
| 该平台可以用吗 | [Rust Registry](../../crates/rovai-core/src/agent_runtime_adapter.rs) 的 AdapterKind × HostPlatformKey 矩阵 | 发现、诊断、Installation/Migration、队员选择与执行准入 |
| 这台机器的程序是什么状态 | Core 的发现、入口身份与有界验证结果 | 安装、浅检、Ready、登录、兼容、瞬时故障及已有版本的展示 |
| 设置页可展示什么 | Renderer 读准入与机器投影，静态 Preview 只拥有名称、图标及禁用呈现 | 设置、引导、队员、Skills 和用量筛选没有独立的可执行名单 |

`enabled`、`qualified`、`preview` 均进入可用性检查。`not_qualified` 和 `unsupported` 阻止发现、检查、安装和执行。
可读取旧配置并编辑无关字段，修改 Runtime 或重存默认值时重新准入。各入口的[具体约束](../contracts/runtime-platform-admission-v3.md#3-admission-effects)以平台合同为准。

## 可执行准入

新产品一起交付稳定 wire identity、发现和安装/迁移 kind、按用途的启动及诊断策略、冻结模型/权限/Session/MCP/cwd 的执行适配器，以及成员、设置、诊断和测试投影。运行证据覆盖输入与终态、Action/Approval、Tool ID、活动、取消与清理。图标、版本输出和单次 initialize 成功均不足以开放产品。

逐平台分别核实发现、身份、认证、首轮运行、会话续接、Built-in Tool、审批、取消、终态、进程清理和计划退出。维护者依目标机验收记录晋升对应行，保存实测版本、能力和已知限制。TypeScript 消费 Core 的准入状态与原因。[平台准入合同](../contracts/runtime-platform-admission-v3.md)

## Preview 呈现与晋升

Core 的 `preview` 允许在批准的平台范围内使用。资格缺口留在诊断和验收记录。普通界面显示机器状态、已报告的版本和可处理的错误，版本未知时只显示产品名。主机平台显示在目录标题处。

设置页的静态占位只包含名称、图标和禁用状态，键盘与辅助技术同样不可操作。它没有 Installation，也不进入检查、配置、队员选择或诊断。
产品获准后移除占位，注册 AdapterKind 与逐平台准入。当前没有此类占位行。

## 安装发现与真实 Host 验证

| 操作 | 读取与写入 | 对运行的影响 |
| --- | --- | --- |
| 启动或重新扫描 | 启动静态解析入口、平台、可执行条件及稳定指纹，不运行程序。手动 rescan 对每个选定入口有界读取版本。macOS/Linux 使用有界登录 shell 的 PATH，Windows 从 Registry/PATH 取得入口并校验 npm/pnpm 包装的目标包身份。 | 发现安装可保存配置并尝试运行。未知版本或既有失败不等于登录或协议失败。某些 Adapter 的明确最低版本仍按其合同执行。 |
| 单项主动检查 | 只查所选 Runtime，刷新搜索环境，按既有 Check Manager 的期限验证，前后核对目标身份，失败回收测试进程。 | 结果供诊断。历史 Ready 不能代替真实 Host 握手。 |
| 正式 Run | Scheduler 校验工作区、平台与目标，Fleet 获取兼容 Host，冷建才复核磁盘入口。按 Adapter 所需的原生握手验证协议、权限及显式模型/参数，随后同 Host 发送正文。 | 磁盘升级不改写运行中身份，输入接受未知不重放。修复环境后可用新任务重试。 |
| 按需更新安装版本 | 任务正常执行后按 Runtime 当前选择重新解析入口，有界读取、十分钟限频，不阻塞输入。自动失败只记日志，手动等待同次读取可得到具体错误。 | 同路径且非空指纹匹配才沿用已知版本。静态空值不清除旧值，身份改变不展示旧版。实际尝试顺序和入口代次隔离迟到结果。仅更新安装信息，不替换 Warm、变更 Binding 或覆盖 Run 的实际版本。 |

Codex 普通 Run 在原生执行中处理认证与工作区，不在新建或恢复 Thread 前主动读取账号。完整健康检查才调用 `account/read(refreshToken: false)` 核对账号或免认证 Provider。[发现与执行的不同要求](../contracts/runtime-launch-and-verification-v100.md)

静态发现、检查和发布目录使用同一入口身份证据；保存的路径与变量在刷新时保留。OpenCode 的 V1/V2 由所选程序和兼容健康 Host 或有界版本读取确定。无法确定必要配置、正文前握手冲突时停止；普通补丁更新不自动丢弃 Session。V2 的 build/plan 与全局有序权限末尾拒绝 question，V1 按其原生规则处理，自定义 Agent 仍可有自己的规则。问卷策略只进入 Host 兼容。[OpenCode 代际与协议](../versions/v1.72/opencode-v1-v2-implementation.md)、[Windows 包身份](../contracts/runtime-launch-and-verification-v74.md#windows-标准包装入口的包身份)、[版本刷新边界](../contracts/runtime-launch-and-verification-v97.md)

### Machine Ready 与 Adapter 行为证据

机器检查只证明特定入口在特定条件下通过了对应 Probe。TRAE 的正式 Session 仍须确认所选权限和显式模型，默认模型不等待完整目录。行为验收按 Adapter、版本与平台独立记录，不在每个任务前重复执行有副作用的工具。

## 模型目录缓存与执行事实

**目录归属与刷新。** 目录供 Picker 和主动诊断，沿用 60 秒/24 小时缓存界限。只有安装、程序入口或有效运行环境真实变化才失效，启动时重新编号的搜索环境 generation 不构成变化。健康 `stale_at`、失败或静态版本补写不推进或清空同身份目录的成功时间。失败保留上次成功数据，Superseded 不提交错身份结果。逐项过滤坏条目和合并重复模型 ID，局部 Provider 异常保留其余可用项。

可见参数页、菜单打开与主动刷新共用有界 Check Manager。模型与强度共用加载状态，隐藏页与普通任务不触发读取。Codex、Claude、CodeBuddy 与 Pi 使用同一目录响应。页面重入、目标/身份变化或用户重试才触发后续请求；目录更新不自行循环。强刷 `forceRefresh=true` 绕过普通缓存，不升级健康检查或先清目录。未启动的同目标请求可合并为强刷，已经启动的普通读取不能吞掉后到的强刷。DSH、MiniMax 的 `cacheOnly=true` 只返回本地状态。DSH 手动刷新先读完整目录，再按所选目标补参数，目标失败仍可用目录。[按目标参数读取](runtime-model-adapters.md)、[Goose inventory](runtime-acp-adapters.md#goose-官方-acp)

**配置与运行。** Core 原子保存显式模型、原生选项和静态权限。目录缺失、过期或未列出配置不阻止保存与执行；界面保留已保存值，初次无目录提供原生默认和手工 ID。默认 sentinel 仅用于审计和冻结。Host 把显式选择原样交给原生协议，不能交付或原生拒绝时明确失败，不从目录推断、替换或补默认值。[配置与缓存合同](../contracts/runtime-launch-and-verification-v74.md)

**实际模型。** 采用 `runtime_default` 的 Run 只从本 Thread/Session 原生结构化字段记录首个实际模型，按 execution epoch 只写一次。配置、catalog default、Usage 或自由文本不能补推；未观察到时继续表达运行时默认，不反写成员或目录。

## 内部诊断与公开 Runtime failure

Run 失败或支持显式检查失败投影的 Runtime 可以发布 RuntimeFailureView。公开内容仅有 Runtime 身份、origin/phase、稳定 code、脱敏且有界的 summary/detail 与 retryable。原始 stderr、error chain、退出状态、字节数和 digest 留在内部，Prompt、用户消息与原始工具 I/O 不公开。

ACP 只从匹配 Prompt 的错误提取安全数字 JSON-RPC code、有限 message；Provider detail 只接受字符串 error.data 或其 error/details/message 白名单字段。CodeBuddy 的匹配 refusal 可解码原生 `_meta["codebuddy.ai/errorMessage"]` 的同一封装。统一清洗路径、凭据、控制字符及长度，其他对象不透传。若接受已获证明，retryable 必须为 false，避免重放。[公开错误合同](../contracts/runtime-launch-and-verification-v76.md)

Copilot 以 `end_turn` 结束 Prompt 时，如果主代理最终正文以本 Prompt 最后一条根 `session.error` 的完整回显结尾，Core 按 Prompt 错误结算，错误正文留在执行过程里。[Copilot 原生 Prompt 错误](../contracts/runtime-launch-and-verification-v101.md#copilot-原生-prompt-错误)

原生明确错误归 runtime，协议/参数/格式归 compatibility，本机程序、cwd、权限及附件目录归 environment。明确的 Core 状态、持久化或配置生成错误才归 rovai，证据不足归 unknown。Renderer 直接展示 Core 投影。显式 Probe 可保存失败，浅检的瞬时版本读取失败仅作内部诊断，不覆盖 last-known-good。[诊断与历史读取](../contracts/runtime-launch-and-verification-v55.md)

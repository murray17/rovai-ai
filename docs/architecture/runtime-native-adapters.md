---
document_type: architecture
architecture: runtime-native-adapters
authority: native-runtime-host-and-protocol-policies
status: accepted
last_updated: 2026-12-01
---

# 原生 CLI 与非 ACP 协议的宿主边界

这些产品的原生启动、数据目录和输入协议决定宿主可观察和恢复的范围。共享发现与准入见[Runtime 准入与产品目录](runtime-catalog-boundaries.md)，权限及原生交互见[宿主边界](runtime-host-execution.md)。

## Antigravity 执行边界

Antigravity 使用官方 ACP v1，Core 启动每 Session 独立的原生 worker，发送共享 FirstPayload，并以原生 Session、prompt 与当前 Run 的归属处理事件。外部 MCP 使用当前 Run 的共享投影。进程成功或取消后由 Fleet 回收，后继以完整原生 ID 续接。明确无法恢复且尚未投递时至多新建一次。权限的 sandbox 与 skip flags 在进程启动时落实，业务输入前通过 ACP 设置 Session mode。模型目录与执行使用同一 ACP Session 列表。

macOS 沙箱限制子命令访问内置 CLI 的私有 IPC。原生要求在沙箱外执行时，现有审批显示该范围，并按原生选项回传本次决定。

对已确认的旧 print 会话，Adapter 在首条 ACP 业务输入前调用原生 `session/fork`。历史迁入当前工作区，源会话仍可读取。Core 核对原 ID、Binding 和未投递状态，在迁移成功后更新原生 Session ID，并沿用该 Binding 的已受理水位。fork 不可用或未取得有效新 ID 时，尚未开始投递的 Run 复用共享路径新建一次 Session，并记录原生会话连续性丢失。

旧 print 的执行与终态规则见[历史 print 合同](../contracts/runtime-launch-and-verification-v64.md#antigravity-整轮执行时限)。本版取舍及目标机覆盖见[实施记录](../versions/v1.72/agy-acp-implementation.md)。

## Claude Code 与 Codex 原生配置

启动设置持有可执行路径和通用变量，队员环境由私有入口管理。原生 CLI 读取自己的地址、Key、连接方式、账号和模型设置；Rovai 不把这些内容读入表单或主动改写。只读连接摘要、凭据来源引用和脱敏保护旧快照、Host 与 Binding 兼容。模型选择使用原生能力，无编辑器白名单或强度 fallback。[原生配置合同](../contracts/runtime-launch-and-verification-v59.md)

## Claude Code 原生模型目录

使用选中的 CLI，经 stream-json 双向控制发送无 Prompt `list_models`。仅匹配 request_id 的明确不支持错误可回退一次 `initialize.models`，两者共用 30 秒期限。超时、退出、认证及策略错误直接失败。Probe 继承原生环境与 active PATH，使用 `--no-session-persistence`，不附加模型、权限、settings 或 Provider 覆盖。

共享 reader 限制单个未完成帧，默认 64 MiB，可用 `ROVAI_RUNTIME_PROBE_MAX_FRAME_BYTES` 配置。已解析帧即时释放，stderr 持续有界消费，超限报告本地容量错误。该约束也适用于复用读取器的 ACP、Codex 模型与初始化及原生配置查询。

`value` 是精确选择 ID，显示名、说明和原生 runtimeMetadata 各自保存。参数仅来自原生 effort levels；`system.init` 的当前模型是 Run 观察。旧 help 目录缺少模型证据，不能作选择或 LKG，已保存队员配置可继续使用。刷新失败保留已成功的原生目录且不推进成功时间。正式运行传显式 `--model/--effort`，缺省则交给原生，不能传递的键或非字符串须明确报错。[模型目录与配置合同](../contracts/runtime-launch-and-verification-v49.md)

## 受管执行的原生自动记忆

Rovai 启动的 Claude Code 与 Codex 在子进程中关闭原生自动记忆，保留 Rovai Memory、已有原生会话及项目工程规则。Claude 将 `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1` 同时合入私有临时 settings 与最终子进程环境，保留 Fast 三态，敏感载荷不放入命令行。Codex 在 App-Server 设置 `features.memories=false`、`memories.generate_memories=false`、`memories.use_memories=false`。Thread start/resume 仍可追加 MCP，旧 Thread 历史不追溯修改。

固定策略只进入 Host 兼容摘要，旧 Host 在安全边界退役，原 Thread/Session ID 可恢复。用户原生配置不变，Rovai 外的 CLI 不受影响。参数拒绝、配置加载失败或已证实的上层策略冲突按实际结果报告，不撤销覆盖重试或清空 Binding。未知版本不增设每 Run 探测或生产门禁。[已测平台、版本及未验证项](../runtime-compatibility.md#2026-10-10-关闭原生自动记忆)

## Pi Coding Agent 当前边界

Pi 使用独立 `pi-jsonl-rpc-v1` 而非 ACP，最低 0.84.4。正式 Host 继承官方 `PI_CODING_AGENT_DIR`、认证、Provider 与默认模型，以 `pi --mode rpc --no-themes --approve --extension <rovai-pi-host-v8>` 启动。approve 仅表示信任当前项目。保留原生扩展、工具、Skills、Context 与用户设置；扩展启动错误明确失败，不以禁用扩展兜底。

### Session、模型与进程

目录在临时环境通过 Check Manager 读取，只按安装、入口指纹与有效环境归属使用。可归属的 Provider 注册错误保留旧目录并报告失败，内部未暴露的错误保持未知；刷新或切模不自动清除已填强度。正式执行从 `get_available_models` 取得选择，激活 Session 后用 `get_state` 比较 Provider/原生模型，真正切模才调用 setter。显式 thinking_level 严格回读；缺省则保留当前模型状态或接受切模后的原生默认。

一个 resident Host 串行服务多 Session。复用范围是 Thread、成员、当前会话及 canonical workspace，不含 Prompt、模型、Bootstrap、Skills 或 MCP 分配。共享 Fleet 对同 Run/epoch singleflight，锁外启动和回收，创建与提交分别 fence，waiter 离开不取消操作。冷恢复只用 Core 私有 canonical session file，切换后核对 full ID/file/cwd，公开面只暴露不可逆 digest。仅精确定位丢失可最多一次替换，RPC、Host、绑定或选模错误直接失败。普通检查使用独立 probe session 目录，验证初始身份/扩展/模型后清理，不演练恢复。

Windows 将能安全表示的 canonical 本地 cwd 转为普通盘符路径供 Pi 启动。需保留 verbatim 的长路径、特殊文件、UNC/device 明确拒绝；Thread、Fleet、Session 校验仍用原 canonical identity。进程失败不进入 LRU。

### 输入、工具与完成

受管扩展在 `before_agent_start` 将冻结 Bootstrap 追加在该处的原生 System Prompt 之后，验证结构和摘要，失败只诊断。真正接受输入以当前 owner 的首个 `agent_start` 为准，Prompt RPC 往返或被更早 hook 消费的消息不能产生虚假 started。后加载扩展可改写实际载荷。压缩保留 System，无需重投。老 Receipt 仅作历史读取，新 Run 不依赖它。

Dynamic Context 原样作为 `prompt.message`，不解释 TUI Slash；仅由已授权 ContextManifest refs 提供有序的原字节和 MIME 到 `prompt.images`。Pi 自主管理 Built-in/Extension Tool、工作区信任与 Skills。Rovai 不增加工具审批或 sandbox；原生问答由[原生交互](runtime-host-execution.md#原生提问边界)处理。External MCP 固定 Unsupported，既有分配保留供切换 Runtime 时使用，Pi 不读取定义、不启动代理、不把分配纳入复用。未映射的扩展交互返回 cancelled/denied。

`abort` 走 pending RPC correlation，超时后的合法迟到响应仍消费。可恢复的单条坏帧记录脱敏诊断，持续 framing/response identity/binding identity 冲突才 poison Host。`agent_settled` 是唯一成功边界，token 取终态 assistant 的 `message_end.message.usage`，缺失 reasoning/cost 保持未知。扩展还通过原生 `ctx.getContextUsage()` 私下报告当前上下文的数值，Core 核对 Host、Run、Session、绑定与实际模型；上下文占用不能替代该轮 token 用量。[Pi 宿主版本](../../crates/rovai-core/src/pi.rs)、[数值观测](runtime-monitoring.md)Web Search、Thread Fast 保持未开放。macOS arm64/x64 与 Windows x64 Qualified，Linux x64 Preview。[Pi 运行合同](../contracts/runtime-launch-and-verification-v55.md)、[逐平台证据](../runtime-compatibility.md)

## 官方 ZCode 当前边界

独立 Node.js 执行官方 App 内未修改的内核，身份指纹同时绑定 bundle 内核及 Node；同名社区 CLI 不参与发现。Core 将原生 NDJSON 的 Session/Input/Turn/Tool 与 callback 对接既有 Host/Fleet。Unix 用 pipe-owned companion 回收 detached Bash，Windows 用原子 Job 空集证明退出。存在原生后台任务的 Host 保留原 Session/成员关联，不跨成员复用或空闲回收；后台结果归原 Run 已登记的证据。普通 Probe 继承原生 HOME，仅隔离临时 cwd/socket，不发送生成请求。

新版内核以 `config/provider/zcode-builtin.json` 识别 Provider Registry，经 `workspace/readPresentation` 读取，创建传 ModelSelection，切换用 `session/setModel`。旧版保留只读 runtimeModel、App config 的 family 选择及 `workspace/updateProviderRegistry`。官方内核拥有配置和凭据。目前可独立验收的新版路径是 personal Provider Config 的 BYOK；Start Plan 账号同步、临时人机验证、刷新及 Team Plan 动态凭据未接入。无消息 Probe 不证明生成，原生失败不触发断线恢复。旧个人 Coding Plan 签名凭据由官方内核处理，Start Plan 的验证回调给出明确操作指引。

图片沿授权路径交原生 Read，只作读取活动。配置变化 fence Host 与 Binding。原生用户/项目 MCP 优先级先确定，再叠加当前 Rovai 分配；warm resume 不刷新集合，变化时替换 Host。create/resume 均传 `toolDenylist: ["AskUserQuestion"]`，只影响 Host 兼容，不修改用户配置或绑定。[启动与进程合同](../contracts/runtime-launch-and-verification-v44.md)、[问卷策略](../contracts/runtime-launch-and-verification-v67.md)

Windows x64 与 macOS arm64 Qualified，各用平台专属证据；macOS x64 与 Linux x64 可执行 Preview。平台晋升不证明其余能力已验收。[接入范围](../versions/v1.57/implementation-plan.md)

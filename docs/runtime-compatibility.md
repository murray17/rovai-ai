---
document_type: runtime-compatibility-register
authority: runtime-compatibility-and-evidence-routing
last_updated: 2026-12-01
---

# Agent Runtime 兼容性与验证

Core 按产品和宿主平台决定能否发现、配置与执行 Runtime。先查普通运行的版本和协议，再查目标平台的开放状态。本机安装、登录和模型可用性由实际检查和原生执行确认。[Core 产品目录](../crates/rovai-core/src/agent_profile.rs) · [平台准入实现](../crates/rovai-core/src/agent_runtime_adapter.rs)

<a id="runtime-compatibility-matrix"></a>

## Runtime 兼容表

“未设”表示 Core 没有为普通执行设置统一的数字版本下限。仍须满足该行的协议、平台准入和原生能力要求。Steer 是向正在运行的 AgentRun 追加输入，表中门槛仅适用于这个操作，要求稳定版本、匹配的协议及已接受的活动输入。未列 Steer 的产品尚无此入口。[Steer 版本与协议范围](../crates/rovai-core/src/steer.rs)

| Runtime | 普通运行最低版本 | 执行协议 | 主要限制及单项能力门槛 |
| --- | --- | --- | --- |
| [Antigravity](architecture/runtime-native-adapters.md#antigravity-执行边界) | 未设 | 官方 ACP v1 | 使用原生 Session 和共享 Fleet。每轮回收 Host，Steer 仅开放已验证的 1.5.27。 [实测范围](versions/v1.72/agy-acp-implementation.md) |
| [Claude Code](architecture/runtime-native-adapters.md#claude-code-原生模型目录) | 未设 | 双向 Stream JSON（print） | 目录按 request ID 匹配。外部 MCP 从 1.0.44 起；Steer 要求 2.1.83 起的 2.x。 |
| [Cline](architecture/runtime-acp-adapters.md#cline-实施边界) | 未设 | 官方 ACP v1 | 四个平台均未开放普通执行。保留历史身份与官方 ACP 实现；已测 3.0.70 的 ACP 缺少所需的原生压缩配置。 |
| [CodeBuddy CLI](contracts/runtime-launch-and-verification-v74.md#codebuddy-原生档位) | 未设 | ACP v1 | 显式模型随进程启动，思考档位以该模型报告的 `thought_level` 为准。Steer 从 2.109.1 起，无主版本上限。 |
| [Codex CLI](contracts/runtime-launch-and-verification-v100.md) | 未设 | App Server v2 | 普通执行由原生处理认证，完整健康检查才预查账号。Steer 要求 0.162.1 起的 0.x；0.163.0 起原生开关可同时关闭同步与异步问卷。 |
| [Command Code](architecture/runtime-acp-adapters.md#command-code-acp-实施边界) | 1.88.0 稳定版 | 官方 ACP v1 与 System Mod | 正式执行使用用户原生 HOME，冻结的系统正文由 Mod 追加。用精确 ID 尝试恢复；原生接受该 ID 不能证明历史完整。 |
| [Cursor Agent](architecture/runtime-acp-adapters.md#cursor-agent-当前边界) | 未设 | ACP v1 与 Cursor 扩展 | 四个平台均未开放普通执行。别名 `agent` 必须验证 Cursor 身份；冷续接、MCP 等能力仍缺少产品资格证据。 |
| [DeepSeek Harness](architecture/runtime-model-adapters.md#deepseek-harness-acp) | 0.1.5-rc.2 | ACP v1（`dsh --profile acp`） | 原生与 Web 模型按来源区分。原生 Session 有进程锁，先确认旧 Host 退出，才能精确恢复同一 Session。 |
| [GitHub Copilot CLI](contracts/runtime-launch-and-verification-v65.md) | 未设 | ACP v1 | 正式启动禁用原生问卷，外部 MCP 从 0.0.370 起。 |
| [Goose](architecture/runtime-acp-adapters.md#goose-官方-acp) | 未设 | 官方 ACP v1 | 每个 Binding 独占 Host，load 回放与新输入隔离。模型清单使用原生 Provider inventory；Steer 要求 1.59.0 起的 1.x。 |
| [Grok Build](architecture/runtime-acp-adapters.md#grok-build-当前边界) | 1.0.0 | ACP v1 | 使用官方 Provider 配置，冷续接只用精确 resume，同名 MCP 优先保留原生配置。Steer 要求 1.0.14 起的 1.x。 |
| [Hermes Agent](architecture/runtime-acp-adapters.md#hermes-受管-acp) | 0.22.4 | 官方 ACP v1 | 使用原生 Home 和共享 Gateway，调用归属由当时唯一的活动 Run 决定。Steer 要求 0.22.4 起的 0.x；已知版本低于 0.22.6 时不能设置显式推理强度。 |
| [Kilo](architecture/runtime-acp-adapters.md#kilo-官方-acp) | 未设 | 官方 ACP v1 | 按 Thread、队员、Binding 与有效配置复用 Host，模型目录由官方 CLI 一次读取。Steer 要求 7.8.27 起的 7.x。 |
| [Kimi Code](architecture/runtime-acp-adapters.md#kimi-code-当前边界) | 未设 | ACP v1 与 Client Terminal | 使用原生 Home 和官方 Provider 配置，本地 Shell 走标准 ACP Client Terminal。冷续接优先精确 resume，无该能力时才走隔离回放的 load。 |
| [Kiro CLI](architecture/builtin-tool-runtime.md) | 未设 | ACP v1 | MCP 配置随 Run 冻结，原生 Session 持锁；终态前回收 Host，后继重新取得会话。Steer 要求 2.21.1 起的 2.x。 |
| [MiniMax Code](architecture/runtime-model-adapters.md#minimax-code-acp-实施边界) | 未设 | ACP v1（`mcode acp`） | 基础目录只读初始 Session，目标参数查询最多选模一次。Steer 要求 0.6.12 起的 0.x；回执不明时保留未知，不重发。 |
| [OpenCode](versions/v1.72/opencode-v1-v2-implementation.md) | 未设具体小版本，仅识别 1.x、2.x | ACP v1 | 按所选程序的主代确定启动和权限配置；无法判代就停止初始化。Steer 要求 2.2.7 起的 2.x 及完整可解析的版本身份。 |
| [Pi Coding Agent](architecture/runtime-native-adapters.md#pi-coding-agent-当前边界) | 0.84.4 | JSONL RPC v1 与受管扩展 | 通过私有 Session 文件精确恢复。Pi 保留原生工具和权限，Rovai 不向 Pi 投递外部 MCP。Steer 接受 0.99.0 起的 0.x 及 1.x。 |
| [Qoder CLI](architecture/runtime-acp-adapters.md#qoder-原生后台子代理) | 未设 | ACP v1 | 正式进程关闭后台 Agent 会话并保留同步子代理；该开关不控制 Bash 后台命令。 |
| [Qwen Code](contracts/runtime-launch-and-verification-v66.md) | 未设 | ACP v1 | 正式 Host 排除 `ask_user_question`，普通工具审批继续使用原生模式。Steer 要求 0.18.4 起的 0.x。 |
| [TRAE CLI CN](architecture/runtime-acp-adapters.md#trae-cli-cn-当前边界) | 未设 | ACP v1 | 真实 Session 确认权限与显式模型。冷恢复按能力精确 resume 或隔离 load 回放，输入接受状态不明时不重发。Steer 要求 0.207.1 起的 0.x。 |
| [ZCode](architecture/runtime-native-adapters.md#官方-zcode-当前边界) | 官方内核 0.16.5 | 原生 App Server v1（NDJSON） | 使用官方应用内核和独立 Node。桌面 App 与内核各有版本号。Steer 要求 0.16.5 起的 0.x 内核。 |

普通运行下限分别由 [Pi 与 Grok](../crates/rovai-core/src/agent_runtime_adapter.rs)、[Command Code](../crates/rovai-core/src/command_code_acp.rs)、[DSH](../crates/rovai-core/src/dsh.rs)、[Hermes](../crates/rovai-core/src/hermes.rs) 和 [ZCode](../crates/rovai-core/src/zcode.rs) 的版本判定维护。Claude 与 Copilot 的外部 MCP 在已知低版本上禁用，未知版本由原生启动验证。[外部 MCP 版本判定](../crates/rovai-core/src/mcp_projection.rs)

<a id="platform-admission"></a>

## 平台准入

| 智能体 | macOS arm64 | macOS x64 | Windows x64 | Linux x64 |
| --- | --- | --- | --- | --- |
| Codex CLI、Claude Code、Pi、OpenCode、GitHub Copilot、Kiro、Qoder、CodeBuddy、Qwen Code、TRAE CLI、Kimi Code、Grok Build | qualified | qualified | qualified | preview |
| Antigravity | preview | not_qualified | not_qualified | not_qualified |
| DeepSeek Harness | qualified | qualified | qualified | qualified |
| MiniMax Code | preview | qualified | qualified | qualified |
| ZCode | qualified | preview | qualified | preview |
| Goose、Kilo | preview | preview | qualified | preview |
| Hermes Agent | enabled | enabled | enabled | enabled |
| Command Code | preview | preview | preview | preview |
| Cline、Cursor Agent | not_qualified | not_qualified | not_qualified | not_qualified |

`qualified` 表示目标平台已经通过相应资格验证。`enabled` 是维护者开放的普通使用范围，`preview` 是带缺失资格原因的测试范围。`not_qualified` 阻止该平台的发现和执行。设置、已有配置与运行前检查的完整规则见[平台准入合同](contracts/runtime-platform-admission-v3.md)。

## 按问题找证据

| 开发问题 | 证据 |
| --- | --- |
| 某次平台晋升的依据 | 查[逐平台资格记录](../qualification/runtime-platform/)。早期 macOS 组合另查[固定版本的实测清单](#早期版本的实测)与版本决定，如 [Kimi macOS x64](versions/v1.27/decisions.md#v1-27-d09)。维护者确认记录可能没有目标机 CLI 版本，见 [MiniMax macOS x64](../qualification/runtime-platform/macos-x64-minimax-code-v1.json)。 |
| 某个工具、权限、Skill 或 MCP 是否工作 | [智能体专题与原生实测](research/README.md#runtime-实测与准入)、[活动映射与文件证据](runtime-activity/registry.md)。按协议 fixture、受控端点或真实模型区分结果 |
| 复用 Host 或重启后能否继续原生会话 | [生产 Core 与真实模型冷恢复](research/acp-history-restore-real-llm-2026-11-16.md)、[测试与复现命令](development/testing.md#真实-runtime-smoke) |
| 接入新平台或更新支持范围 | [接入与准入清单](development/runtime-integration-checklist.md)。以目标机证据更新相应资格行，补齐专题记录和本页平台表 |

## 早期版本的实测

下面的记录按当时的 CLI、系统、输入与失败条件解释。可从固定 Git 版本查阅完整原文。[历史兼容性清单](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md)

| 主题 | 对应构建的原始记录 |
| --- | --- |
| 原生问卷、文件与图片 | <a id="2026-11-23-codex-原生问卷"></a>[Codex 提问开关](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-11-23-codex-原生问卷) · <a id="2026-08-31-runtime-图片观察边界"></a>[图片观察](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-08-31-runtime-图片观察边界) |
| 模型、目录与版本 | <a id="2026-11-11-按需版本刷新与真实模型验收"></a>[按需版本刷新](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-11-11-按需版本刷新与真实模型验收) · <a id="2026-10-10-kimi-code-211-官方-provider-配置"></a>[Kimi 2.1.1 Provider](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-10-10-kimi-code-211-官方-provider-配置) · <a id="2026-08-22-cursor-agent-20260811-e8db854-隔离探测与未准入记录"></a>[Cursor 隔离探测](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-08-22-cursor-agent-20260811-e8db854-隔离探测与未准入记录) |
| 工具、MCP 与子代理 | <a id="2026-11-01-qoder-同步子代理启动策略"></a>[Qoder 同步子代理](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-11-01-qoder-同步子代理启动策略) · <a id="2026-11-01-kiro-登录后子代理与-zcode-限流后补验"></a>[Kiro 与 ZCode](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-11-01-kiro-登录后子代理与-zcode-限流后补验) · <a id="2026-11-04-dsh-原生-mcp-生命周期接口兼容"></a>[DSH 原生 MCP](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-11-04-dsh-原生-mcp-生命周期接口兼容) · <a id="2026-10-10-关闭原生自动记忆"></a>[原生自动记忆](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-10-10-关闭原生自动记忆) |
| 原生协议与审批 | <a id="trae-cli-cn-v083-准入记录"></a>[TRAE 0.83](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#trae-cli-cn-v083-准入记录) · <a id="grok-build-macos-arm64-初始-02118-接入证据历史"></a>[Grok 0.2.118](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#grok-build-macos-arm64-初始-02118-接入证据历史) · <a id="grok-build--100-当前支持合同"></a>[Grok 1.0 系列](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#grok-build--100-当前支持合同) · <a id="2026-08-24-kimi-code-0380-acp-client-terminal-macos-arm64-产品-smoke"></a>[Kimi 0.38.0 Terminal](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-08-24-kimi-code-0380-acp-client-terminal-macos-arm64-产品-smoke) |
| 输入确认与批准 | <a id="antigravity-one-shot-输入确认"></a>[Antigravity 单次进程输入确认](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#antigravity-one-shot-输入确认) · <a id="claude-code-原生双向审批2026-09-30"></a>[Claude 双向审批](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#claude-code-原生双向审批2026-09-30) |

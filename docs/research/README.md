---
document_type: research-index
authority: research-routing
last_updated: 2026-12-12
---

# 调研与实测

## Runtime 实测与准入

查产品身份读 [Core AdapterKind](../../crates/rovai-core/src/agent_profile.rs)，查某个宿主能否发现、选择或执行该智能体读 [Core 平台准入矩阵](../../crates/rovai-core/src/agent_runtime_adapter.rs)和[平台资格文件](../../qualification/runtime-platform/)。本机是否已安装、已登录或 Ready 是另一项检查。设计、协议与复核方法分别见 [Runtime 架构](../architecture/runtime-catalog-boundaries.md)、[合同索引](../contracts/README.md)和[接入清单](../development/runtime-integration-checklist.md)。

| 要核对的证据 | 入口 |
| --- | --- |
| 各智能体的接线、已验证版本和已知缺口 | [Cline](cline-runtime/README.md) · [Command Code](command-code-runtime/README.md) · [Cursor Agent](cursor-agent-runtime-research.md) · [DeepSeek Harness](deepseek-harness-runtime/README.md) · [Goose](goose-runtime/README.md) · [Grok Build](grok-build-runtime-research.md) · [Hermes](hermes-runtime/README.md) · [Kilo](kilo-runtime/README.md) · [Kimi Code](kimi-code-runtime-research.md) · [MiniMax Code](minimax-code-runtime/README.md) · [Pi](pi-runtime-research.md) · [TRAE CLI](trae-cli-runtime/README.md) · [ZCode](zcode-runtime.md) |
| 跨智能体会话恢复、升级与可用性 | [ACP 真实模型冷恢复](acp-history-restore-real-llm-2026-11-16.md)、[按需安装版本刷新](runtime-on-demand-version-2026-11-11.evidence.json)、[Pi 原地升级](pi-in-place-upgrade-2026-11-11.evidence.json) |
| Token、上下文窗口、Steer、原生子代理 | [运行监控与插话实测](runtime-monitoring/README.md)、[子代理消息来源](runtime-subagents-2026-10-31/README.md)、[活动映射目录](../runtime-activity/registry.md#adapter-catalog) |
| 原生问卷、原生记忆与成员环境 | [各 Runtime 问卷验证](../versions/v1.72/native-questionnaire-verification.md)、[原生自动记忆](native-auto-memory/verification-2026-10-10.md)、[队员环境变量](member-runtime-environment-acceptance.md) |
| Shell 工具是否提供原生用途说明 | [22 个适配器的字段与实测](tool-call-description/README.md)，其中 12 个有原生说明的实测正例 |
| CLI 文件输入与原生模型交互 | [Send 文件输入](send-input-file/README.md)、[Pi 思考强度](pi-thinking-level-2026-10-10/README.md) |
| 查历史资格、固定版本 Smoke 或早期失败 | [早期版本的实测](#早期版本的实测)按当时的构建解释。当前支持情况见[平台准入](../runtime-compatibility.md#平台准入) |

MiniMax Code 首轮[0.6.12 脱敏记录](minimax-code-runtime/verification-2026-10-16.json)分别记录受控执行、真实账号尝试及其失败。后续[配置、压缩和问卷复核](minimax-code-runtime/followup-2026-10-16.md)与[文件、空结果和用量修复验证](minimax-code-runtime/review-fixes-2026-10-17.md)各自标注模型来源及范围。

## 早期版本的实测

按当时的 CLI、操作系统、输入与失败条件查[原始记录](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md)。

| 主题 | 对应构建的原始记录 |
| --- | --- |
| 原生问卷、文件与图片 | [Codex 提问开关](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-11-23-codex-原生问卷) · [图片观察](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-08-31-runtime-图片观察边界) |
| 模型、目录与版本 | [按需版本刷新](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-11-11-按需版本刷新与真实模型验收) · [Kimi 2.1.1 Provider](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-10-10-kimi-code-211-官方-provider-配置) · [Cursor 隔离探测](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-08-22-cursor-agent-20260811-e8db854-隔离探测与未准入记录) |
| 工具、MCP 与子代理 | [Qoder 同步子代理](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-11-01-qoder-同步子代理启动策略) · [Kiro 与 ZCode](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-11-01-kiro-登录后子代理与-zcode-限流后补验) · [DSH 原生 MCP](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-11-04-dsh-原生-mcp-生命周期接口兼容) · [原生自动记忆](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-10-10-关闭原生自动记忆) |
| 原生协议与审批 | [TRAE 0.83](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#trae-cli-cn-v083-准入记录) · [Grok 0.2.118](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#grok-build-macos-arm64-初始-02118-接入证据历史) · [Grok 1.0 系列](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#grok-build--100-当前支持合同) · [Kimi 0.38.0 Terminal](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-08-24-kimi-code-0380-acp-client-terminal-macos-arm64-产品-smoke) |
| 输入确认与批准 | [Antigravity 单次进程输入确认](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#antigravity-one-shot-输入确认) · [Claude 双向审批](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#claude-code-原生双向审批2026-09-30) |

退役测试的历史证据见[Command Code / Cline 数值通道](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/development/testing.md?plain=1#L889-L934)、[Cline Hub 认证与退役](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/development/testing.md?plain=1#L786-L888)、[执行指标与测速退役](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/development/testing.md?plain=1#L1828-L1880)。

## 产品与开发研究

| 问题 | 调研与现行入口 |
| --- | --- |
| 队员向正在执行的队友插话 | [设计提案与寻址规则](agent-steer-proposal.md) |
| 会话 Task 能力与界面 | [经确认的 R4 输入与开关方案](../versions/v1.72/model-context-change-task-capability.md)、[四页原型的验证范围](task-capability-ui.md)、[实施与 Gate 状态](../versions/v1.72/task-capability-implementation.md) |
| 主动读取、搜索与撤回 | [读取与 claim 的取舍](../versions/v1.69/decisions.md#v1-69-d01)、[公共历史不变量](../architecture/foundational-invariants.md#context-public-history) |
| 长期记忆、上下文与评测 | [记忆与队员成长的实现及待验证设想](agent-governance-vision.md)、[双轨评测的实测与缺口](context-evaluation-and-trace-analysis.md)、[现行评测流程](../development/evaluation.md) |
| 钉钉登录与开发者会话 | [登录协议观察](dingtalk-login-protocol.md)、[隔离实测](dingtalk-web-session-probe.md)、[渠道架构](../architecture/dingtalk-channel.md) |

## 证据的适用范围

研究可记录上游协议、可复现观察、候选设计和未通过项。术语 `proposed`、`pre-implementation` 与 `accepted-design-input` 描述方案状态；`implemented` 表示已有实现。平台的 `qualified` 只覆盖证据指定的版本、能力与宿主，`not_qualified` 表示该平台尚未通过准入。

维护报告时写清测试版本、平台、走过的产品路径、真实模型或受控端点，以及失败或未验证的条件。后续证据改变结论时更新专题入口，保留旧结论的基线与出处。报告只发布支持结论所需的脱敏证据；凭据、私有 Prompt、逐字会话和个人路径放在仓库外。探测可使用合成标记。

---
document_type: research-index
authority: research-routing
last_updated: 2026-12-01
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
| CLI 文件输入与原生模型交互 | [Send 文件输入](send-input-file/README.md)、[Pi 思考强度](pi-thinking-level-2026-10-10/README.md) |
| 查历史资格、固定版本 Smoke 或早期失败 | [兼容性原始清单](../runtime-compatibility.md)。其原始字节用于 [macOS 资格证据摘要](../../crates/rovai-core/src/runtime_platform_admission.rs)；其中带“当前”的早期结论按各节的测试版本解读 |

## 产品与开发研究

| 问题 | 调研与现行入口 |
| --- | --- |
| 会话 Task 能力与界面 | [开关设计](task-capability-switch.md)、[界面方案](task-capability-ui.md)、[实施与 Gate 状态](../versions/v1.72/task-capability-implementation.md) |
| 主动读取、搜索与撤回 | [读取与 claim 的取舍](../versions/v1.69/decisions.md#v1-69-d01)、[公共历史不变量](../architecture/foundational-invariants.md#context-public-history) |
| 长期记忆、上下文与评测 | [治理愿景](agent-governance-vision.md)、[双轨评测研究](context-evaluation-and-trace-analysis.md)、[现行评测流程](../development/evaluation.md) |
| 钉钉登录与开发者会话 | [登录协议观察](dingtalk-login-protocol.md)、[隔离实测](dingtalk-web-session-probe.md)、[渠道架构](../architecture/dingtalk-channel.md) |

## 证据的适用范围

研究可记录上游协议、可复现观察、候选设计和未通过项。术语 `proposed`、`pre-implementation` 与 `accepted-design-input` 描述方案状态；`implemented` 表示已有实现。平台的 `qualified` 只覆盖证据指定的版本、能力与宿主，`not_qualified` 表示该平台尚未通过准入。

维护报告时写清测试版本、平台、走过的产品路径、真实模型或受控端点，以及失败或未验证的条件。后续证据改变结论时更新专题入口，保留旧结论的基线与出处。报告只发布支持结论所需的脱敏证据；凭据、私有 Prompt、逐字会话和个人路径放在仓库外。探测可使用合成标记。

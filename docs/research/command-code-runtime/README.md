---
document_type: runtime-research
runtime: command-code-cli
authority: research-evidence-only
status: implemented-preview
last_updated: 2026-12-01
---

# Command Code 接入与验收

Rovai 使用官方稳定版 1.88.0 起的 ACP、原生 HOME 和官方 Mod。macOS arm64、macOS x64、Windows x64、Linux x64 均为 `preview`。成员选择和执行由 Core 逐平台裁决。原生配置、历史及登录由 CLI 管理。实现入口与边界见 [Command Code 架构](../../architecture/runtime-catalog-boundaries.md#command-code-acp-实施边界)和 [Core Adapter](../../../crates/rovai-core/src/command_code_acp.rs)。

| 要核对的行为 | 证据与适用范围 |
| --- | --- |
| Linux 真实执行与恢复 | Ubuntu x64、1.88.0、Sub2API 的真实 Core 和 WebUI 验证覆盖会话恢复、审批、文件、命令、Skills、stdio/HTTP MCP 与原生压缩。非零命令状态、辅助请求用量及子代理等限制随报告保留。[Linux 验收](linux-acceptance-2026-10-25.md) |
| Windows、macOS 与共享实现 | 保存的显式模型 ID、Mod 投递、原生配置、MCP 优先级、取消及各平台验证见[实施与平台记录](../../versions/v1.72/command-code-native-simplification.md)。[Windows 1.88.0 脱敏样本](windows-preview-2026-10-25.evidence.json)记录该目标机的单独结果。Intel 入口开放与目标机实测分别记账 |
| 较早版本的原生差异 | [1.74/1.79 的 ACP 选模](model-selection-2026-10-09.md)、[MCP 对照](mcp-delivery-ab-2026-10-06.md)用于解释对应版本。已退役的 headless 路径留有 [1.65.2 原生 BYOK](real-byok-smoke-2026-09-25.md)和[早期能力矩阵](parity-matrix.md) |

1.65.2 的 headless CLI 在每轮结束后退出。新进程按完整 UUID 恢复并复述标记，手动压缩后也能恢复。该次使用 `--no-skills`，没有经过 Camp、Core 投递或 MCP 分配。原生 `dont-ask` 允许读文件，拒绝写文件和命令；非零命令和模拟相同文字的成功命令都可产生 `Exit code: 7`。1.66.0 的隔离对照另测了权限和取消，1.79.1 只复测模型恢复。[1.65.2 真实 BYOK](real-byok-smoke-2026-09-25.md) · [headless 恢复对照](headless-resume-2026-10-09.md)

11 月的跨 ACP 恢复验收在测试机上未发现 Command Code，可复核该轮的准备条件。[跨 Runtime 冷恢复](../acp-history-restore-real-llm-2026-11-16.md)

[早期调查原文与来源](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/research/command-code-runtime/README.md)

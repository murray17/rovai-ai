---
document_type: runtime-research
runtime: minimax-code-cli
authority: research-evidence-only
status: implemented
last_updated: 2026-12-01
---

# MiniMax Code 接入与对照

对象为官方 `@minimax-ai/code` 的 `mcode`。Rovai 复用共享 ACP Host/Fleet，原生进程权限与 Session 工作模式分别设置。文件变更使用同一工具调用的结构化结果，缺少前像的覆盖写入只保留能证明的文件操作。[MiniMax Code 架构](../../architecture/runtime-catalog-boundaries.md#minimax-code-acp-实施边界)

| 平台 | 产品准入与证据 |
| --- | --- |
| macOS arm64 | `preview`。0.6.12 的[开发 App 实测](live-acceptance-2026-10-16.md)和[能力对照](full-parity-2026-10-16.md)列出通过与失败项。脚本模型经原生 CLI 的文件测试与真实账号测试分开记录 |
| macOS x64 | `qualified` 来自[维护者目标平台确认](../../../qualification/runtime-platform/macos-x64-minimax-code-v1.json)。本次确认未取得 Intel CLI 版本、逐项日志或额外模型会话 |
| Windows x64 | `qualified`。目标机、权限、冷恢复、原生命令与限定项见[Windows 验收](windows-qualification-2026-10-18.md) |
| Linux x64 | `qualified`。发行版、执行环境及未覆盖组合见[Linux 验收](linux-qualification-2026-10-18.md) |

| 复核问题 | 实测入口 |
| --- | --- |
| 问卷识别、取消和后继输入 | [原生策略](questionnaire-policy-2026-10-17.md)、[取消矩阵](questionnaire-cancellation-2026-10-17.md)、[续接](continuation-2026-10-17.md) |
| 成功写入、路径和 Diff | [原生文件对照与失败边界](full-parity-2026-10-16.md)、[脱敏结果](full-parity-2026-10-16.evidence.json) |
| ACP 真实模型冷恢复 | macOS arm64、0.6.12 在 11 月的跨 ACP 测试中通过 `session/resume`，恢复后保留原 Session 与回复上下文。[跨 ACP 实测](../acp-history-restore-real-llm-2026-11-16.md) |

[初次调查、完整来源与当时的候选矩阵](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/research/minimax-code-runtime/README.md)

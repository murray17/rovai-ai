---
document_type: runtime-research
runtime: kimi-code-cli
authority: research-evidence-only
status: implemented
last_updated: 2026-12-01
---

# Kimi Code 接入与验收

Kimi 通过官方 `kimi acp` 接入共享 ACP Host/Fleet。运行使用原生配置与账号；模型、权限与继续执行能力按真实 Session 核验。macOS arm64、macOS x64 和 Windows x64 开放为 `qualified`，Linux x64 开放为 Preview。[Kimi 架构](../architecture/runtime-catalog-boundaries.md#kimi-code-当前边界) · [平台矩阵](../../crates/rovai-core/src/agent_runtime_adapter.rs)

| 被测版本 | 观察与限制 |
| --- | --- |
| 0.32.0，macOS arm64、MiniMax M3 | Core 实测覆盖正常执行、权限允许与拒绝、取消、命令输出、冷恢复、stdio/HTTP MCP 和 bundled CLI。观察到的功能与逐平台证据见[v1.27 验收](../versions/v1.27/implementation-plan.md) |
| 0.38.0、0.40.1 | ACP Client Terminal 和文件操作分别有独立实测。[Terminal 实测](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-08-24-kimi-code-0380-acp-client-terminal-macos-arm64-产品-smoke) · [文件操作矩阵](../versions/v1.52/runtime-acceptance.md) |
| 2.1.1 | macOS arm64 上的正式 CLI 在隔离 Home 读取官方 TOML，新建并精确恢复 Session。该轮使用测试凭据且未发送 Prompt。[Provider 配置验收](../versions/v1.72/acceptance-catalog.md#2026-10-10-kimi-官方-provider-配置) |
| 2.5.2，macOS arm64 | 11 月跨 ACP 验收在 seed 准备阶段收到无活动 Prompt 的文件读取请求，随后超时取消。该轮未进入冷恢复，保留 `delivery_unknown`。[逐项结果](acp-history-restore-real-llm-2026-11-16.md) |

[早期调查原文与来源](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/research/kimi-code-runtime-research.md)

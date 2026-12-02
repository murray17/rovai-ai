---
document_type: runtime-research
runtime: deepseek-harness
authority: research-evidence-only
status: implemented
last_updated: 2026-12-01
---

# DeepSeek Harness 接入与验收

产品入口是官方 `dsh --profile acp`。Core 通过共享 Host/Fleet 管理会话，模型、Provider 和参数取自原生 ACP 配置。macOS arm64、macOS x64、Windows x64、Linux x64 各有独立资格记录。[DSH 架构](../../architecture/runtime-catalog-boundaries.md#deepseek-harness-acp) · [逐平台资格证据](../../../qualification/runtime-platform/)

| 验证问题 | 证据与适用范围 |
| --- | --- |
| 原生 14 项能力与平台准入 | [0.1.5-rc.2 ACP 矩阵](acp-0.1.5-parity.md)覆盖固定发布包的 Session、Bootstrap、Skills、权限、原生压缩和实际执行。不同宿主的证明绑定各自的资格文件。其中 [Intel Mac](../../../qualification/runtime-platform/macos-x64-deepseek-harness-v1.json) 依据维护者在目标机的确认，未记录 OS build 或可执行文件指纹 |
| 写文件与 Diff | [新增文件证据](acp-0.1.5-create-diff-evidence.json)区分显式 `before: null`、空文件和缺失前像。原生结果与同一 ToolCall 无法对应时保留路径级观察 |
| Provider 工具参数、MCP | [Responses 工具兼容](responses-tools-2026-10-04.md)记录 0.1.5-rc.3 的实际模型结果。11 月的[原生 MCP 生命周期记录](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-11-04-dsh-原生-mcp-生命周期接口兼容)单独给出可用接口与失败条件 |
| 跨 Core 重启的会话恢复 | 0.2.1-alpha.1 在 macOS arm64 上通过真实模型 seed、Warm、冷恢复并保留原 Session。[11 月 ACP 恢复验收](../acp-history-restore-real-llm-2026-11-16.md) |

升级时按命令入口、原生模型选项、协议与目标平台复核；普通可用性检查的通过只覆盖该次 Probe。

[早期调查原文与来源](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/research/deepseek-harness-runtime/README.md)

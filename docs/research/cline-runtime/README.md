---
document_type: runtime-research
runtime: cline-cli
authority: research-evidence-only
status: deferred
last_updated: 2026-12-01
---

# Cline 接入与验收

Core 保留 `cline-cli` identity、官方 `cline --acp` 与既有数据。全部宿主平台为 `not_qualified`，普通设置、成员选择和执行入口均受平台准入限制。原生 Hub 和启动 shim 的试验结果只适用于各自的试验路径。[Cline 架构](../../architecture/runtime-catalog-boundaries.md#cline-实施边界) · [Core Adapter](../../../crates/rovai-core/src/cline.rs)

| 验证问题 | 可复核结论 |
| --- | --- |
| 账号、BYOK、Warm 与冷恢复 | 3.0.70 的打包 App 在账号与 BYOK 两种配置下均完成首次、Warm、精确冷恢复。Homebrew 3.0.3 曾广告 load 能力，但实际调用返回 `-32601`。[3.0.70 验收](latest-acp-2026-10-08.md) · [3.0.3 验收](acp-retirement-2026-10-08.md) |
| ACP 自动压缩与溢出恢复 | 3.0.65 实测遇到 overflow，3.0.70 的 ACP 配置未交付原生自动压缩；后者未另跑长上下文实测。普通 CLI 与注入 shim 的结果有各自前提。[原生负例](native-compaction-2026-10-07.md) · [shim 对照](acp-compaction-shim-2026-10-07.md) |
| 现行准入与多平台证据 | 11 月 macOS arm64 测试机已装 3.0.74，生产准入阻止执行，该轮没有模型调用。重新开放需补齐正式 ACP 路径的能力证据及目标平台验证。[冷恢复记录](../acp-history-restore-real-llm-2026-11-16.md) · [准入清单](../../development/runtime-integration-checklist.md) |
| 退役路径 | [官方入口与安装差异](installed-acp-entrypoint-2026-10-07.md)、[Native Hub 验证](native-hub-2026-10-07.md)及 [Hub 实施记录](hub-adapter-implementation.md)保留当时实验条件 |

3.0.65 的[打包 App 发送记录](app-send-verification-2026-10-04.md)可核对消息与工具事件。[3.0.65–3.0.68 源码对照](upstream-compaction-version-audit-2026-10-07.md)检查了 ACP 的压缩配置；该对照没有逐个安装新版本。

[早期调查原文与来源](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/research/cline-runtime/README.md)

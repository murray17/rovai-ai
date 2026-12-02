---
document_type: runtime-research
runtime: grok-build
authority: research-evidence-only
status: implemented
last_updated: 2026-12-01
---

# Grok Build 接入与验收

产品使用 Grok Build 官方 ACP。1.0.0 起的接线在兼容的 Warm Session 上继续，冷恢复使用精确 `session/resume`。新建与恢复均发送空的 `additionalDirectories`，创建时的 rules 仅随新 Session 投递。普通检查与真实恢复的验证范围分别见[Grok 架构](../architecture/runtime-catalog-boundaries.md#grok-build-当前边界)。

| 验证问题 | 证据与适用范围 |
| --- | --- |
| 平台资格与原生模型 | 1.0.5 的 macOS arm64、macOS x64、Windows x64 分别绑定[平台资格文件](../../qualification/runtime-platform/)，Linux x64 开放为 Preview。账号与 BYOK 的实测前提、文件操作等各项限制见[v1.28 验收](../versions/v1.28/implementation-plan.md) |
| 协议和版本差异 | 0.2.118 的 `session/load` 与 MCP 证据仅适用于旧接线。[原生初次接入记录](../../qualification/runtime-platform/macos-arm64-grok-build-v1.json)。1.0.70 的非空目录参数被原生拒绝，见[后续协议实测](../contracts/runtime-launch-and-verification-v74.md#grok-cwd-only-session-参数) |
| 文件操作 | 1.0.13 首次运行完成了文件操作，同版本立即复跑时工具不可用。读取、新增、编辑非空文件及编辑空文件四项最终均为 `failed`，维持回退。[v1.52 文件矩阵](../versions/v1.52/runtime-acceptance.md) |
| 冷恢复 | 1.0.77 的 macOS arm64 生产 Core 在重启后以相同 Session 成功完成真实模型回复。[跨 ACP 恢复记录](acp-history-restore-real-llm-2026-11-16.md) |

[早期调查原文与来源](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/research/grok-build-runtime-research.md)

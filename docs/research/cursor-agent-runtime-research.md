---
document_type: runtime-research
runtime: cursor-agent
authority: research-evidence-only
status: not_qualified
last_updated: 2026-12-01
---

# Cursor Agent 接入与未准入边界

Core 保留 `cursor-agent` 的身份、ACP Adapter 和历史读取。所有平台为 `not_qualified`，正常发现、成员选择及 AgentRun 均不开放。命令优先使用 `cursor-agent`；兼容别名 `agent` 必须通过 Cursor 构建身份校验。[Cursor 架构](../architecture/runtime-catalog-boundaries.md#cursor-agent-当前边界) · [平台矩阵实现](../../crates/rovai-core/src/agent_runtime_adapter.rs)

| 被测条件 | 结果 |
| --- | --- |
| 2025.09.18-7ae6800，本机入口 | 没有 ACP 子命令 |
| 2026.08.11-e8db854，隔离安装 | `agent acp` 完成 initialize。认证未在 15 秒内完成，跳过认证时 `session/new` 返回 Authentication required。该轮没有模型请求、工具调用或用户登录操作。[原生 Probe](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-08-22-cursor-agent-20260811-e8db854-隔离探测与未准入记录) |
| 11 月 macOS arm64，生产 Core | 在平台准入处阻止运行。该轮没有 seed、Warm 或 cold 模型回复。[跨 ACP 恢复实测](acp-history-restore-real-llm-2026-11-16.md) |

重新评估时应先取得能创建认证 Session 的目标机证据，再分别验证精确恢复、权限与取消、私有请求的响应、工具生命周期和逐 Run MCP。已有协议 fixture 的范围见[活动映射目录](../runtime-activity/registry.md#adapter-catalog)。

[早期调查原文与来源](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/research/cursor-agent-runtime-research.md)

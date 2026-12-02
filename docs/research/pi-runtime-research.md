---
document_type: runtime-research
runtime: pi
authority: research-evidence-only
status: implemented
last_updated: 2026-12-01
---

# Pi 接入与验收

Pi Coding Agent 使用官方 JSONL RPC 与受管扩展。恢复时用 Core 保存的精确 Session 文件，并核对 ID 与工作目录。Pi 使用原生工具和权限语义；Rovai 的审批、沙箱选项及 External MCP 投递均不适用于该路径。macOS arm64、macOS x64 和 Windows x64 各自有资格证据，Linux x64 开放为 Preview。[Pi 架构](../architecture/runtime-catalog-boundaries.md#pi-coding-agent-当前边界) · [Core Adapter](../../crates/rovai-core/src/pi.rs) · [平台证据](../../qualification/runtime-platform/)

| 验证问题 | 证据与适用范围 |
| --- | --- |
| 原生输入、工具与会话恢复 | [0.84.4 接入矩阵](pi-runtime-reintegration-parity-matrix.md)保留当时实测。[v1.48 决定与实施](../versions/v1.48/README.md)记录后续原生执行、Rovai Approval/Receipt 退役及 `agent_start` 准入 |
| 思考强度与原生回显 | [0.84.4 思考强度对照](pi-thinking-level-2026-10-10/README.md)区分显式档位、恢复后的选择和原生收窄 |
| CLI 原地升级与运行连续性 | macOS arm64 上 1.1.0 → 1.5.2 的空闲和执行中升级均完成续聊。安装版本刷新、既有 Host 实际版本与新进程冷恢复分别记录。[升级证据](pi-in-place-upgrade-2026-11-11.evidence.json) |
| 原生交互与渠道 | [Pi 原生交互实施](../versions/v1.72/pi-native-interactions-implementation.md)和[渠道验收](../versions/v1.72/pi-native-channel-interactions.md)记录原生问答的适用流程 |

[早期调查原文与来源](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/research/pi-runtime-research.md)

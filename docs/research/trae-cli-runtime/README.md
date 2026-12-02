---
document_type: runtime-research
runtime: trae-cn-cli
authority: research-evidence-only
status: implemented
last_updated: 2026-12-01
---

# TRAE CLI 接入与验收

中国版 `traecli acp serve` 通过共享 ACP Host/Fleet 执行。入口发现与任务启动分开，真实 Session 提供模型和权限选项。显式选模保留原生组合 ID，只有首选方法返回 ACP `-32601` 时才用配置选项回退。[TRAE 架构](../../architecture/runtime-catalog-boundaries.md#trae-cli-cn-当前边界) · [v99 引入的选模条款](../../contracts/runtime-launch-and-verification-v99.md#trae-显式选模)

| 能力 | 证据与边界 |
| --- | --- |
| ACP 握手、目录与历史恢复 | 0.120.52 的[原生 Probe](probe/README.md)和[结构化快照](probe/capability-snapshot.json)记录异步目录、精确 ID、Skill 发现与权限。该构建的冷恢复证据为 `session/load`。0.209.1 在 macOS arm64 的生产 Core 已验证 `session/resume`、相同 Session 与当前输入仅投递一次。[跨 ACP 实测](../acp-history-restore-real-llm-2026-11-16.md) |
| 显式模型与档位 | 0.216.0 和 0.217.0 的原生配置项拒绝组合 ID，0.209.1 接受。生产路径的 0.216.0 与 0.209.1 验证及尚未定位的首个受影响版本见[组合模型验收](../../versions/v1.72/acceptance-catalog.md#trae-组合模型选择2026-11-29) |
| 用户插话与附件 | 0.207.1 的连续输入、普通队列、附件、停止与结束竞态见[逐版本复核](../runtime-monitoring/steer-version-followup-2026-10-15.md) |
| 命令输出与文件 | 大小写命令字段、稀疏终态和已知非零退出差异见[活动映射目录](../../runtime-activity/registry.md#adapter-catalog)；原生文件结果见[按版本核验的文件矩阵](../../versions/v1.52/runtime-acceptance.md) |

新测试按[接入清单](../../development/runtime-integration-checklist.md)选择要验证的能力。压缩、原生 Skill 发现、模型实际读取和端到端执行分别取证。

[早期调查原文与来源](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/research/trae-cli-runtime/README.md)

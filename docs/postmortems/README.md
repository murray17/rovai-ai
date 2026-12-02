---
document_type: postmortem-index
authority: incident-history
last_updated: 2026-12-01
---

# 事故复盘

每份签字原文保留调查时的环境、证据、修复及未决事项。维护相同路径时，按下表查现行规则和可重查的测试条件。后续发布与实施进度见[版本索引](../versions/README.md)。

## 事故索引

| 事故与签字原文 | 当前设计或兼容边界 | 回归入口与证据 |
| --- | --- | --- |
| [DSH 模型不可见、思考档位错配、迟到目录覆盖新值](2026-10-09-dsh-model-configuration-and-reasoning.md) | [DSH 的原生目录与目标模型参数](../architecture/runtime-catalog-boundaries.md#deepseek-harness-acp) | [模型目录回归](../../scripts/smoke-dsh-model-configuration.mjs)及[已测平台与未覆盖项](2026-10-09-dsh-model-configuration-and-reasoning.md#验证矩阵) |
| [Windows Claude Code 已回复，后继 Run 仍排队](2026-10-09-windows-claude-queue-cleanup-stall.md) | [进程清理](../contracts/managed-runtime-process-v2.md)和[取消结算](../contracts/cancellation-settlement-v2.md) | [Job 清理与第二条消息实际执行的对照](2026-10-09-windows-claude-queue-cleanup-stall.md#验证结果与未覆盖项) |
| [渠道空轮询永久写库，升级再复制整库](2026-08-31-channel-poll-receipt-storage-growth.md) | [渠道 Host 维护](../contracts/channel-host-maintenance-v6.md)与[数据库升级准入](../architecture/availability-first-runtime.md#migration-switch) | [空 tick、清理与升级的复发判据](2026-08-31-channel-poll-receipt-storage-growth.md#复发判据) |
| [剪切后输入串入已删除的内容](2026-08-27-composer-cut-stale-dom-duplicate-input.md) | [会话输入组件](../ui/components/conversation-composer.md#thread-composer) | [打包界面剪切用例](../../scripts/accept-structured-mentions-ui.mjs)使用 `--cut-only`；[复发判据](2026-08-27-composer-cut-stale-dom-duplicate-input.md#复发判据) |
| [附件发布等待活跃 Run，阻断 A2A](2026-08-27-camp-attachment-publication-blocked-a2a.md) | [原路径发布与历史附件读取](../architecture/camp-published-attachment-view.md)和[投递准入](../architecture/public-a2a-message-delivery.md#delivery-first-调度) | [活跃 Run 期间的发布、投递与失败样例](2026-08-27-camp-attachment-publication-blocked-a2a.md#复发判据) |
| [行尾换行后中文输入法首字符落错位置](2026-08-26-composer-ime-trailing-newline-caret-host.md) | [会话输入组件](../ui/components/conversation-composer.md#thread-composer) | [Chromium 行尾字符用例](../../scripts/accept-structured-mentions-ui.mjs)使用 `--ime-newline-only`；[系统输入法验证的边界](2026-08-26-composer-ime-trailing-newline-caret-host.md#分析范围与证据状态) |
| [Gather 完成投递的因果关系不可见](2026-08-26-gather-completion-causal-handoff-not-visible.md) | [当前公共消息与目标 Delivery](../architecture/public-a2a-message-delivery.md)；[退役 Gather 的历史读取](../architecture/durable-gather-barrier.md) | [旧 completion、普通回复与显示事件的判据](2026-08-26-gather-completion-causal-handoff-not-visible.md#复发判据) |
| [Windows Codex 发现错误与验收环境串用](2026-08-26-windows-codex-runtime-discovery-and-acceptance-isolation.md) | [Runtime 安装身份](../architecture/foundational-invariants.md#runtime-catalog-installation)和[隔离开发流程](../development/local-workflow.md) | [入口解析与临时验收根的判据](2026-08-26-windows-codex-runtime-discovery-and-acceptance-isolation.md#复发判据) |
| [命令输出增量拖慢会话打开与恢复](2026-08-25-codex-command-output-delta-camp-open-amplification.md) | [执行窗口读取](../architecture/camp-open-read-path.md#execution-window-flow)和[证据投影](../architecture/foundational-invariants.md#evidence-canonical-activity) | [长输出、首屏与恢复的复发判据](2026-08-25-codex-command-output-delta-camp-open-amplification.md#复发判据) |
| [已回滚的旧附件清理持续阻断 Run](2026-08-25-rolled-back-camp-cleanup-writer-intent.md) | [历史 Attachment View 的恢复边界](../architecture/camp-published-attachment-view.md#历史兼容) | [清理事务回归](../../crates/rovai-core/src/camp_attachment_view.rs)与[旧记录的复发判据](2026-08-25-rolled-back-camp-cleanup-writer-intent.md#复发判据) |
| [Codex 原生 MCP 与 Rovai 的同名配置阻断启动](2026-08-05-codex-mcp-configuration-collision.md) | [外部 MCP 配置与投影](../architecture/foundational-invariants.md#skills-external-mcp) | [原生配置参与启动的历史对照](2026-08-05-codex-mcp-configuration-collision.md#解决与恢复)和[复发判据](2026-08-05-codex-mcp-configuration-collision.md#复发判据) |

## 受理队员的小结

复盘正文使用中文，代码和协议标识保留原文。每位实际负责调查与交付的队员在标题后、`## 摘要` 前署名，用自己的语气写 2–4 句，说明直接结论、根因及主要修复方向或适用边界。事实与不确定性以正文证据为准，避免归咎个人。翻译或排版维护沿用原有小结、事实、数值、链接与措施状态。

```md
> **<队员名>的小结：** <小结>
```

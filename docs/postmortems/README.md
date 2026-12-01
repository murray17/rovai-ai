---
document_type: postmortem-index
authority: incident-history
last_updated: 2026-12-01
---

# 事故复盘

复盘记录调查当时的证据、触发条件、系统性根因和可验证的纠正措施。表中状态属于该次调查。长期约束归[架构与合同](../README.md)，后续交付状态归[版本记录](../versions/README.md)。

## 受理队员的小结

复盘正文使用中文，代码和协议标识保留原文。每位实际负责调查与交付的队员在标题后、`## 摘要` 前署名，用自己的语气写 2–4 句，说明直接结论、根因及主要修复方向或适用边界。事实与不确定性以正文证据为准，避免归咎个人。翻译或排版维护沿用原有小结、事实、数值、链接与措施状态。

```md
> **<队员名>的小结：** <小结>
```

## 事故索引

| 事故日期 | 事故 | 复盘时状态 |
|---|---|---|
| 2026-10-09—10 | [DSH 模型配置不可见、思考档位错配与加载结果被覆盖](2026-10-09-dsh-model-configuration-and-reasoning.md) | 已确认缺陷已修复并纳入 v0.4.7；安装版 Windows 交互与独立来源重选问题继续跟踪 |
| 2026-10-09 | [Windows Claude Code 回复完成后，后继 Run 长期排队](2026-10-09-windows-claude-queue-cleanup-stall.md) | 已确认缺陷已修复并纳入 v0.4.7；补充平台与模型覆盖待跟踪 |
| 2026-08-31 | [渠道轮询回调永久写库导致磁盘持续占用，升级路径放大为整库复制](2026-08-31-channel-poll-receipt-storage-growth.md) | 主链修复在 channel 分支完成；历史数据治理与合入 main 待跟踪 |
| 2026-08-27 | [Camp Composer 剪切事务未托管导致原生输入快照串接](2026-08-27-composer-cut-stale-dom-duplicate-input.md) | 主路径修复已合入；CI 门禁、属性名对齐与补充场景覆盖待跟踪 |
| 2026-08-27 | [Camp 附件发布等待活跃 AgentRun，阻断带附件 A2A](2026-08-27-camp-attachment-publication-blocked-a2a.md) | 主链修复已实现；完整隔离与合并门禁仍在收口 |
| 2026-08-26 | [Camp Composer 行尾换行破坏中文输入法首字符组合](2026-08-26-composer-ime-trailing-newline-caret-host.md) | 已关闭；继续跟踪自动化覆盖 |
| 2026-08-26 | [Gather 完成投递缺少公开因果展示，导致 A2A 调度误判](2026-08-26-gather-completion-causal-handoff-not-visible.md) | 事实调查已关闭；展示改进待跟踪 |
| 2026-08-26 | [Windows Codex Runtime 发现与验收隔离缺口](2026-08-26-windows-codex-runtime-discovery-and-acceptance-isolation.md) | 已关闭；继续跟踪后续措施 |
| 2026-08-25 | [Codex 命令输出增量放大阻断 Camp 打开与恢复](2026-08-25-codex-command-output-delta-camp-open-amplification.md) | 已关闭；继续跟踪后续措施 |
| 2026-08-25 | [已回滚的 Camp 清理写入意图阻断 AgentRun 准入](2026-08-25-rolled-back-camp-cleanup-writer-intent.md) | 已关闭；继续跟踪后续措施 |
| 2026-08-05 | [Codex MCP 配置冲突与 AgentRun 启动失败](2026-08-05-codex-mcp-configuration-collision.md) | 已关闭；继续跟踪后续措施 |

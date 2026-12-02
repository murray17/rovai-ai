---
document_type: research-index
authority: runtime-monitoring-research-routing
last_updated: 2026-12-01
---

# 运行监控与插话实测

修改当前指标、归属或读取行为，先查[运行监控架构](../../architecture/runtime-monitoring.md)与[当前合同](../../contracts/README.md)。下面按验证问题选择记录。用量归属于 Run、Session 或 Provider 的哪一层，取决于原生来源和该轮的对照条件。

| 要核对的现象 | 对应记录 |
| --- | --- |
| 执行卡各 Token 桶能否相加、与原生输出是否一致 | [11 月运行卡总量核对](runcard-token-total-audit-2026-11-15.md)、[原生用量与 Context](native-usage-context-verification-2026-09-30.md)、[窗口分子分母](native-context-ratio-verification-2026-10-01.md) |
| 原生没有提供字段、时机不同或缺少当前轮归属 | [跨 Runtime 逐字段复核](missing-fields-verification-2026-10-03.md)、[Kiro 与字段审计](kiro-and-field-audit-2026-10-03.md)、[来源补全](native-source-completion-2026-10-03.md)、[原生格式兼容](native-format-compatibility-2026-10-02.md) |
| 运行中显示、隐藏或刷新后是否取到正确数据 | [读取生命周期](execution-metrics-refresh-verification-2026-10-01.md)、[Context 可用性](live-context-usability-2026-10-04.md)、[实际 App 验证](all-runtime-app-verification-2026-10-03.md)、[写入与刷新分区](flush-partition-verification-2026-10-03.md) |
| 中途插话是否送入同一 Run | [产品路径与失败对照](steer-hardening-2026-10-15.md)、[版本复核与 TRAE](steer-version-followup-2026-10-15.md)、[低版本差异](steer-low-versions-2026-10-15.md)、[排队与回执](steer-queued-receipts-2026-10-15.md)。更新的 Kilo、Hermes 等证据从[智能体专题](../README.md#runtime-实测与准入)进入 |
| 冷恢复、原生历史缺失、身份与上下文保留 | [历史删除对照](native-session-resume-2026-10-12.md)、[生产 Core 与真实模型逐项结果](../acp-history-restore-real-llm-2026-11-16.md) |
| Command Code 与 Cline 的不同入口、工具、窗口或用量 | [Command Code](../command-code-runtime/README.md)、[Cline](../cline-runtime/README.md)、[两者的历史矩阵](command-cline-checklist-2026-10-05.md)、[故障恢复](command-cline-fault-recovery-2026-10-05.md)、[窗口补采](command-cline-context-window-2026-10-05.md) |
| 追溯早期测速或指标方案 | [v0.96 的采集性审计原文](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/research/runtime-monitoring/README.md)、[历史输出测速](observable-output-v3-verification-2026-09-30.md)。这些样本保留当时探针与统计口径 |

首批[Steer 原生探针和 Core 用例](steer-2026-10-14.md)分别标记协议和产品路径。[跨协议对照](steer-complete-2026-10-14.md)中的 Kimi REST、Copilot SDK、OpenCode HTTP 只证明相应通道。[合入前回归](steer-release-review-2026-10-15.md)另有迁移、等待态和打包重启用例。

固定输入和脱敏数值保存在[fixtures](fixtures/)及各报告旁的 JSON。比较不同版本前，先核对快照、模型来源、原生字段含义、是否经过产品路径与当时的未验证项。

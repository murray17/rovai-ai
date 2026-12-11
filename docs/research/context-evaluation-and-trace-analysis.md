---
document_type: research
authority: context-evaluation-and-trace-analysis-research
last_updated: 2026-12-02
---

# 双轨评测与每日 Trace 分析

| 要回答的问题 | 证据与解释 |
| --- | --- |
| 候选改动有没有使行为退化？ | Gate 在隔离环境运行冻结的任务、配置和版本。硬性产物由规则核验，固定标准的 Judge 分别评价过程与结果。判断退化需有可比的基线与候选。[执行评测合同](../contracts/execution-evaluation-v17.md) · [回归任务集](../../qualification/context-regression/README.md) |
| 当前版本在一组任务上表现如何？ | 每周回归运行冻结任务，逐项报告硬性验收、质量、协作、采集缺口与评测器故障。缺少某项证据时保留未知。汇总覆盖率与任务通过率分别计算。[评测架构](../architecture/execution-evaluation.md) · [运行与判读](../development/evaluation.md) |
| 日常运行出现了什么问题？ | Core 只读导出指定范围内的存量事实，日报固定本地日期窗口与排除项。程序汇总 Run、A2A 和已观察工具的结果，模型引用这些指标作解释。历史来源、逐 Run 构建或精确记忆计数不足时会标注缺口。[Trace 导出](../../crates/rovai-core/src/execution_trace.rs) · [每日核验](../development/evaluation.md#每日数据与分析核验) |

## 仓库中可复核的结果

- **2026-10-30，指标采集。** 同一组 12 个任务完成三轮真实执行。最后一轮采齐 112/112 项质量指标、17/17 项协作指标，硬性产物通过 11/12，质量为 95.8333/100。该记录验证单个版本的采集完整性，保留了实际任务失败。用于判断两版差异时，仍需单独的配对执行。[v1.72 验收记录](../versions/v1.72/evaluation-metric-coverage.md#最终真实验证2026-10-30)
- **2026-09-04 至 09-10，每日 Trace。** 七天存量记录完成独立复算，最后一天另有真实模型分析。范围是 Asia/Shanghai 窗口内保留下来的记录，开发和 Smoke 来源未完整区分，记忆计数与部分模型身份仍未知。[每日 Trace 实测](../versions/v1.58/daily-trace-results.md)
- **2026-09-11，早期通用集。** 12 个 Case 各运行一次，重评了已有执行证据，保留原始失败与评分版本。该次评价使用与十月不同的评分配置，两个分数不可直接比较。[冻结配置与结果](../versions/v1.58/evaluation-complete-results.md)

早期调研保存了实现前的字段盘点、候选指标、样本取舍和 Judge 偏差依据。追溯这些选择可读[固定提交中的原始调研](https://github.com/murray17/rovai-ai/blob/7e6d10910ea208cef36cc436260381a458404c07/docs/research/context-evaluation-and-trace-analysis.md)。

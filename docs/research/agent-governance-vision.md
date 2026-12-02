---
document_type: research-index
authority: agent-governance-research-routing
last_updated: 2026-12-02
---

# 记忆、上下文、文档与队员成长

| 研究问题 | 当前实现与适用范围 |
| --- | --- |
| 哪些经验能成为长期记忆？ | Agent 查阅完整、适用的 Scope 后提议新增或修订。Core 检查授权，Companion 和定向 Relationship 可直接生效，Hearth 候选须经用户审核。实例关闭时保留已有数据与待审项。[记忆架构](../architecture/online-memory-capture.md) · [Memory Capture](../contracts/memory-capture-v3.md) |
| 哪些上下文改动需要实际评测？ | 共享上下文或核心 CLI Skill 变更走通用任务集，局部 Skill 走对应专项集。每日 Trace 分析已有运行，Gate 和每周回归在隔离环境执行任务。[模型上下文变更治理](../development/model-context-change-governance.md) · [双轨评测的实测与缺口](context-evaluation-and-trace-analysis.md) |
| 开发时依据哪份文档？ | 术语、组件职责、协议字段、版本范围与决定理由各有归属。模型上下文的修改另有确认门槛。[文档导航与冲突处理](../README.md#权威性与冲突处理) · [决定与版本治理](../decisions/README.md) |
| 经验如何影响队员的工作准则？ | 队员资料已有工作准则和成长课题。创建身份时，Member Studio 默认留空，用户提供原文或明确要求生成时才填入。Memory Skill 处理记忆的选择和提报。把一条记忆提升为现有队员准则仍是研究提案。[成员资料](../ui/components/member-identity.md#队员配置页) · [身份生成规则](../../skills/member-studio/references/identity-generation.md) · [Memory Skill](../../skills/memory-stewardship/SKILL.md) |

## 尚待验证的设想

- **记忆计数。** 日报的 `bodyReads` 和 `formalRevisions` 仍为 `null`，状态为 `unavailable`。原提案按成功返回正文的逻辑读取和实际发布的修订计数，排除搜索、整 Scope 查看、初次创建、未批准候选和重复回放。读取频率只能用来挑选值得核对的记忆。[Core 导出](../../crates/rovai-core/src/execution_trace.rs)
- **从记忆提炼准则。** 原提案要求先核对来源记忆及版本、目标队员、已有准则和适用范围，向用户展示差异与拟生效全文，内容有变化就重新确认。它还要求保留撤回依据。评估这种做法能否改善行为，需要独立任务证据。[原始研究与被保留的设想](https://github.com/murray17/rovai-ai/blob/05c159882ae3a1106db67b6524e2dfe7dc792f78/docs/research/agent-governance-vision.md)

---
document_type: runtime-activity-maintenance-index
authority: runtime-activity-registry-process
last_updated: 2026-12-02
---

# Runtime Activity Mapping 维护指南

[映射目录](registry.md)记录每个 Adapter 如何将原生事件映射为 Canonical Runtime Activity。活动的字段与粒度取决于可归属的结构化证据。[架构不变量](../architecture/foundational-invariants.md#evidence-canonical-activity)

| 要修改或核对的内容 | 入口 |
| --- | --- |
| Adapter identity、协议族与基线 coverage | [Adapter catalog](registry.md#adapter-catalog)、[Core 分类器与描述符](../../crates/rovai-core/src/runtime_activity_mapping.rs) |
| 原生事件、归一化、持久化与版本切换 | 对应 Runtime normalizer、[Execution Evidence](../../crates/rovai-core/src/execution_evidence.rs)、[classifier cutover](registry.md#classifier-cutover) |
| 执行台呈现 | [UI 投影](../../apps/desktop/src/renderer/src/ui-model.ts)、[执行工具组](../../apps/desktop/src/renderer/src/ExecutionToolGroup.tsx) |
| 版本、平台与真实 smoke | [现行兼容表与开放平台](../runtime-compatibility.md)、[目标构建的实测证据](../research/README.md#runtime-实测与准入) |

## 每次映射变更的原子交付

- 同步 Core 映射与目录中的协议行，标明工具名来自 Core Catalog、原生结构化字段或仅用于展示的 hint。
- 用正例、unknown 例和 started → terminal fixture 验证分类。live 与恢复读取应产出相同的 Canonical shape，Renderer 不得从 title、command、Provider 或 Runtime 名重分类。
- 记录 fixture、smoke、截图的实际覆盖。缺少真实 smoke 时保留该项的未验证状态。

## 变更等级

| 变更 | 处理 |
| --- | --- |
| 仅 Renderer 本地化文案 | 保持 classifier 版本 |
| 同一结构化字段新增分类语义 | 升级 classifier，加 fixture；说明新 operation 切换或历史并行 reprojection 的选择、Data Contract 与 Migration、进行中 operation 的版本固定、Read Side 兼容及回填策略 |
| operationId 来源或 Evidence 分组改变 | 同步当前 Architecture、Contract 和当前版本的决定理由 |
| 新增 Runtime | 先以 `unknown` / `run_level` 接入，凭验证过的结构化证据提高粒度。未报告行为保持未知 |

## 防漂移门禁

Core 单测检查 `AdapterKind::ALL` 在实现和 Registry 中各出现一次。发布验收以机器可读结果比对显示名、coverage、工具标签与来源身份。发现文档与代码不符时记录双方位置并同步修正。

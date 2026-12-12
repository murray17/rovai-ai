---
document_type: decision-governance
authority: version-decision-governance
last_updated: 2026-12-12
---

# 版本决策治理

按主题查当前规范与理由，从 [CURRENT.md](CURRENT.md) 进入。版本 `decisions.md` 记录当时的选择、理由和替代方案；实施遵循对应的当前 Architecture、Contract 或其他权威文档。两者表述冲突时，按[文档导航的冲突规则](../README.md#权威性与冲突处理)处理。

## 决定准入

以下三项同时成立，才记录版本决定。

- 改变选择会带来显著的迁移、兼容、安全、数据、协议或组织成本。
- 代码与当前规范不足以解释为什么作出该选择。
- 当时存在可行的替代方案，且有明确约束影响了取舍。

## 文档模型

从[版本索引](../versions/README.md)解析唯一 `current_version`。同一版本的决定共用一份 `decisions.md`，没有符合准入条件的决定时可省略。每个决定有版本内递增、唯一、不可复用的稳定 ID，例如 `V1.11-D01`。禁止新增编号 ADR 文件或 `ADR-NNNN` ID。

章节记录背景、选择、后果与被拒方案。字段表、状态机与可测试行为归合同，组件与数据流归架构，术语归 `CONTEXT.md`，交互归 UI，开发流程归 Development。实施步骤、验证进度和发布范围归版本记录。

## 当前规范同步

决定改变长期语义时，在同一变更更新拥有该规则的文档，使开发者仅阅读当前权威即可实施。新增或修改当前决定时，将对应的权威章节和理由纳入 [CURRENT.md](CURRENT.md)。

## 历史勘误

版本转为 `historical` 后冻结决定正文。链接和元数据可以修正。事实更正在文件末尾追加 `## 历史勘误：<日期与主题>`，写明原表述、修正及依据。评审时对照 Git 差异核实原文得到保留。当前语义变化时在当前版本记录新决定，并同步当前权威。

## 按旧 ADR 编号查找

[编号映射](LEGACY-MAP.md)将 `ADR-NNNN` 指向来源版本和决定正文。复核迁移时的原文、替代与退役依据，可查当时提交的[迁移清单](https://github.com/murray17/rovai-ai/blob/d48df3303d891714cb9526c2b1d4360cf83bf183/docs/decisions/ADR-MIGRATION-MANIFEST.json)和[权威覆盖表](https://github.com/murray17/rovai-ai/blob/d48df3303d891714cb9526c2b1d4360cf83bf183/docs/decisions/AUTHORITY-COVERAGE.md)。

## 自动治理

文档改动在本地与 CI 运行 `pnpm docs:check`，核对 Markdown 本地链接和锚点、版本决定 ID 与标题、版本指针与生命周期，以及合同和勘误是否漏收或重复收录。对于[模型上下文变更](../development/model-context-change-governance.md)，还核对说明的签署人、确认日期、确认版本及必填章节是否有内容。修改检查器时另跑 `pnpm docs:test`。

评审负责判断决定是否达到准入门槛、规范与理由是否同步、版本切换是否逐项核实影响，以及历史修改是否符合勘误规则。检查器使用通用规则，不按功能、版本或 Skill 添加例外。

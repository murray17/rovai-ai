---
document_type: decision-governance
authority: version-decision-governance
last_updated: 2026-12-01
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

版本转为 `historical` 后冻结决定正文。允许修复链接与元数据；事实更正在文件末尾追加 `## 历史勘误：<日期与主题>`，写明原表述、修正、保留原文的理由及可复核依据。当前语义有变化时在当前版本记录新决定，并同步当前权威。

## 数字 ADR clean break

| 查找目标 | 入口与约束 |
| --- | --- |
| 按旧 ID 找来源版本与决定正文 | [Legacy Map](LEGACY-MAP.md) 指向历史版本的 `decisions.md#adr-NNNN`。不保留逐 ADR stub 或旧文件 URL |
| 查迁移时的规范如何落到当前权威 | [Authority Coverage](AUTHORITY-COVERAGE.md) 映射到具体章节。`resolution_source` 固定引用一次性迁移裁决 |
| 核对原文与迁移结果 | [Migration Manifest](ADR-MIGRATION-MANIFEST.json) 固定原路径、完整元数据与正文、hash、目标文件及锚点。原文件形态可从迁移基线和 Git 历史追溯 |

Manifest 是不可扩充的一次性基线。历史 ADR block 在既定规范化后须与基线等价，仅 Markdown 链接目标可修复；保留标签、标题、正文和原 hash。勘误写在 block 外。

## 自动治理

```bash
pnpm docs:test
pnpm docs:check
DOCS_BASE_REF="$(git rev-parse origin/main)" pnpm docs:check:ci
```

示例以已同步的 `origin/main` 为目标。验证特定 PR 时，用该 PR 的实际 base SHA；`CI / gate` 以它检查历史决定冻结。通用检查涵盖版本指针与决定元数据、版本内 ID、数字 ADR 禁增、迁移基线与正文等价、Legacy Map、覆盖状态与固定裁决、权威文件类型和 fragment、CURRENT 路由以及全仓 Markdown 本地链接。合并到主线后不自动重复运行该门禁。

决定准入与规范内核的完整性由人工审阅。禁止增加功能、版本或 Skill 专属例外，或用关键词、行数代替语义判断。

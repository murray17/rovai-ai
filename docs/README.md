---
document_type: documentation-index
authority: documentation-routing
last_updated: 2026-12-12
---

# Rovai AI 文档导航

## 按任务读取

先选任务，再读相关章节。检索命中旧合同时，从[当前协议](contracts/README.md#当前协议)核对该条款是否仍有效。追溯当时的范围、决定和验收时再打开对应版本。

| 开发问题 | 从哪里开始 |
| --- | --- |
| 理解产品、术语或系统全貌 | [产品定位](../PRODUCT.md)、[领域词汇](../CONTEXT.md)、[架构图解](architecture/system-views.md) |
| 修改组件职责、控制流、存储或跨组件边界 | [架构索引](architecture/README.md)按主题选文档。多个主题共用的规则见[基础不变量](architecture/foundational-invariants.md) |
| 修改协议、字段、权限、错误、幂等或恢复 | 从[合同索引](contracts/README.md)查当前协议。恢复旧数据时按对象适用的版本读取 |
| 修改 Renderer 页面、组件或交互 | 先读 [DESIGN.md](../DESIGN.md) 与 [UI 索引](ui/README.md)，再读目标组件、主题和页面 brief |
| 修改 Bootstrap、Dynamic Context、模型可见输入、相关证据或版本 | 先执行[模型上下文变更治理](development/model-context-change-governance.md)的独立说明与二次确认要求。设计边界见 [Bootstrap](architecture/foundational-invariants.md#context-session-bootstrap) 和 [ContextManifest](architecture/foundational-invariants.md#context-manifest-run-facts) |
| 查 Runtime 的最低版本、协议、已知限制或平台状态 | [Runtime 兼容表](runtime-compatibility.md#runtime-compatibility-matrix)与[平台准入矩阵](runtime-compatibility.md#platform-admission) |
| 接入或升级 Runtime、修改事件映射 | [Runtime 架构](architecture/runtime-catalog-boundaries.md)、[接入与平台准入](development/runtime-integration-checklist.md)、[活动映射维护](runtime-activity/README.md) |
| 本地开发、测试、评测、构建或发布 | [开发者指南](development/README.md)。启动 App、Core 或真实 Runtime 前读[隔离流程](development/local-workflow.md)。创建或清理 worktree 读[生命周期规则](development/worktrees.md) |
| 判断当前版本目标、范围、进度或切换版本 | [版本索引](versions/README.md)的唯一 `current` 行指向概览和实施记录。切换时执行该索引的检查清单 |
| 查设计理由、记录重要取舍 | [当前决定导航](decisions/CURRENT.md)按主题链接权威与理由。新决定的准入、编号和历史勘误见[决定治理](decisions/README.md) |
| 追溯旧版本、协议或决定 | 按[版本号](versions/README.md#版本索引)、[协议族与勘误](contracts/history.md)或[旧 ADR 编号](decisions/LEGACY-MAP.md)查原文 |
| 查实际行为或历史故障 | [Runtime 实测与准入](research/README.md#runtime-实测与准入)、[专题调研](research/README.md#产品与开发研究)、[事故复盘](postmortems/README.md)。核对记录对应的版本、平台和验证方式 |
| 使用产品或查看界面示例 | [用户指南](guides/README.md)与[产品展示](product-showcase.md) |

## 查找当前命令

先在 [package.json](../package.json) 的 `scripts` 和[开发者指南](development/README.md)里查。按改动选[日常验证](development/testing.md#日常-commit-验证)，文档检查用 `pnpm docs:check`。例如，查队员相关验收可以运行 `rg -n 'member-|队员' package.json docs/development`。

`docs/versions/` 中的验收记录（`authority: implementation-evidence`）描述当时的构建。即使位于当前版本，复跑时也要核对现行入口。追溯旧结果时才使用记录中的提交、命令和环境。

## 权威性与冲突处理

按问题选择权威。共享术语归 `CONTEXT.md`，组件职责与控制流归当前 Architecture，字段、授权、错误与恢复语义归当前 Contract。范围和进度以[当前版本](versions/README.md)为准。

版本决定解释选择及其代价。决定、调研或历史版本与当前 Architecture 或 Contract 冲突时，按当前规范开发。Architecture 与 Contract 之间出现冲突，应定位两个条款，按上述分工确认规则归属，并在同一改动中对齐。

判断功能是否已实现，查代码、Migration、测试或可复现验收。实现与规范不一致时，记录双方位置、实测差异及修正范围；版本决定的 `accepted` 只说明选择获准。

## 文档维护

长期文档写当前规则、适用条件和兼容边界。实测结果归版本或专题证据。更新受影响的索引、链接与锚点后运行 `pnpm docs:check`。检查范围与评审责任见[文档治理](decisions/README.md#自动治理)。

## 本地原型

`docs/prototypes/` 是 Git 忽略的本机交互稿、截图和评审素材。构建、测试与当前文档不得依赖它存在，也不强制提交。确认后的交互规则写入 UI 合同或 surface brief，验收结果写入版本记录。历史原型链接固定到当时提交。制作要求见[交互稿](development/coding-agent-ui-workflow.md#交互稿)。

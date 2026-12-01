---
document_type: documentation-index
authority: documentation-routing
last_updated: 2026-12-01
---

# Rovai AI 文档导航

## 按任务读取

| 开发问题 | 从哪里开始 |
| --- | --- |
| 理解产品、术语或系统全貌 | [产品定位](../PRODUCT.md)、[领域词汇](../CONTEXT.md)、[架构图解](architecture/system-views.md) |
| 修改组件职责、控制流、存储或跨组件边界 | [架构索引](architecture/README.md)按主题选文档。多个主题共用的规则见[基础不变量](architecture/foundational-invariants.md) |
| 修改协议、字段、权限、错误、幂等或恢复 | 从[合同索引](contracts/README.md)选当前协议。处理旧数据或特定版本时，另读它明确继承或保留的合同 |
| 修改 Renderer 页面、组件或交互 | 先读 [DESIGN.md](../DESIGN.md) 与 [UI 索引](ui/README.md)，再读目标组件、主题和页面 brief |
| 修改 Bootstrap、Dynamic Context、模型可见输入、相关证据或版本 | 先执行[模型上下文变更治理](development/model-context-change-governance.md)的独立说明与二次确认要求。设计边界见 [Bootstrap](architecture/foundational-invariants.md#context-session-bootstrap) 和 [ContextManifest](architecture/foundational-invariants.md#context-manifest-run-facts) |
| 接入或升级 Runtime、修改事件映射 | [Runtime 架构](architecture/runtime-catalog-boundaries.md)、[接入与平台准入](development/runtime-integration-checklist.md)、[活动映射维护](runtime-activity/README.md) |
| 本地开发、测试、评测、构建或发布 | [开发者指南](development/README.md)。启动 App、Core 或真实 Runtime 前读[隔离流程](development/local-workflow.md)。创建或清理 worktree 读[生命周期规则](development/worktrees.md) |
| 判断当前版本目标、范围、进度或切换版本 | [版本索引](versions/README.md)的唯一 `current` 行指向概览和实施记录。切换时执行该索引的检查清单 |
| 查设计理由、记录重要取舍 | [当前决定导航](decisions/CURRENT.md)按主题链接权威与理由。新决定的准入、编号和历史勘误见[决定治理](decisions/README.md) |
| 查实际行为或历史故障 | [Runtime 实测与准入](research/README.md#runtime-实测与准入)、[专题调研](research/README.md#产品与开发研究)、[事故复盘](postmortems/README.md)。核对记录对应的版本、平台和验证方式 |
| 使用产品或查看界面示例 | [用户指南](guides/README.md)与[产品展示](product-showcase.md) |

## 权威性与冲突处理

每条长期规则在上表对应的文档维护，索引只保留查找所需的主题和链接。`CONTEXT.md` 负责简短定义，字段与算法归对应合同或架构。版本概览拥有交付范围与进度，版本决定解释取舍，已冻结的历史版本只用于追溯。

规范说明应有行为。判断是否已实现，要核对代码、Migration、测试或可复现验收。发现实现与规范、Architecture 与 Contract 不一致时，指出对应位置、缺失证据和本次修复范围，并在拥有该规则的文档同步修正。

## 文档维护

更新受影响的入口和 fragment。长期文档写当前规则、适用条件与仍需支持的兼容边界；实测结果归版本或专题证据。Architecture、Contract、Version Decision、版本文档和路由变更都运行[通用文档门禁](decisions/README.md#自动治理)。

## 本地原型

`docs/prototypes/` 是 Git 忽略的本机交互稿、截图和评审素材。构建、测试与当前文档不得依赖它存在，也不强制提交。确认后的交互规则写入 UI 合同或 surface brief，验收结果写入版本记录。历史原型链接固定到当时提交。

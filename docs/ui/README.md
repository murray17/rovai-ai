---
document_type: ui-style-index
authority: renderer-ui-routing
status: accepted
design_direction: porcelain-day-steel-night
target_version: cross-version
last_updated: 2026-12-12
---

# Rovai AI UI 规范

先读 [DESIGN.md](../../DESIGN.md)，再按任务选择组件、页面和平台规则。

## 主题

[五套配色与模式](themes/README.md#配色) · [Token 对照](themes/tokens.md) · [外观与阅读偏好](themes/README.md#外观与阅读偏好) · [新增或修改主题](themes/README.md#新增或修改主题)

## 复杂组件

[会话](components/README.md#会话) · [导航与工作区](components/README.md#导航与工作区) · [设置与渠道](components/README.md#设置与渠道)

[组件索引](components/README.md)列出交互规则与生产代码。跨组件任务先区分操作范围。

| 操作 | 入口 |
|---|---|
| 创建 | [新对话托盘](surfaces/new-conversation.md)、[草稿查找](../contracts/camp-composer-draft-v25.md#草稿查找)、[新使命表单](components/mission-board.md#新建与编辑) |
| 查找 | [跨会话搜索](components/app-shell-navigation.md#会话搜索)、[会话内查找](components/conversation-reading.md#当前会话查找)、[文件内查找](components/file-viewers.md#文件区域内查找) |
| 文件 | [起草时添加](components/conversation-composer.md#composer-附件)、[消息图片](components/conversation-messages.md#runtime-图片与消息图片)、[执行变更](components/execution-tools.md#runtime-终态文件变更与-agentrun-文件变化)、[预览](components/file-viewers.md#路径与-viewer) |

## 页面局部 Brief

- [队员工作区](surfaces/member-workspace.md)
- [记忆工作区](surfaces/memory-workspace.md)
- [设置工作区](surfaces/settings-workspace.md)
- [运行监控](surfaces/runtime-monitoring.md)
- [新对话托盘](surfaces/new-conversation.md)

Brief 只补充页面信息优先级、构图与局部约束。没有匹配 brief 时读取现有组件与测试，不创建空占位。

## Web、Mobile 与平台

- [Web 连接恢复](host-web-connection-recovery.md)
- [远程连接设置](host-remote-connection.md)
- [Desktop/Web 对照与验收](host-web-parity.md)
- [Mobile WebUI](host-web-mobile.md)
- [Windows 展示与交互差异](windows-interaction-delta.md)

平台规则只拥有窗口、输入、系统主题和本机能力差异，不建立另一套产品结构。

## QA 与工作流

- [全部配色覆盖矩阵](qa/theme-matrix.md)
- [无障碍基线](qa/accessibility.md)
- [生产组件与系统交互夹具](../development/testing-renderer.md#按改动选择夹具)
- [打包 App、隔离数据与截图](../development/ui-acceptance.md)
- [Coding Agent UI 与设计文档工作流](../development/coding-agent-ui-workflow.md)

修改 UI 后按[最小验证矩阵](../development/local-workflow.md#最小验证矩阵)执行检查。
原型按[本地原型规则](../README.md#本地原型)保存；不能替代生产组件验收。

## 权威边界

基础控件遵循 [DESIGN.md](../../DESIGN.md#components)。领域和恢复行为按[权威分工](../README.md#权威性与冲突处理)核对，
涉及旧版条款时查[合同继承规则](../contracts/README.md#生命周期)。实施状态以代码、测试与[版本验收](../versions/README.md)为准。

## Runtime 平台路由

设置、引导、队员选择和 CLI 共用 Core [平台准入](../contracts/runtime-platform-admission-v3.md#3-admission-effects)。普通界面按[呈现规则](../architecture/runtime-catalog-boundaries.md#preview-呈现与晋升)显示机器状态，不展示 Preview、测试、实验或资格缺口提示。

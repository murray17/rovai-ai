---
document_type: ui-component-index
authority: renderer-component-routing
status: accepted
last_updated: 2026-12-01
---

# Rovai AI 复杂 UI 组件

本目录只保存跨版本、Rovai AI 特有且无法由基础视觉语法充分表达的呈现合同。Button、Input、
Dialog、Popover 等基础原子遵守根目录 [`DESIGN.md`](../../../DESIGN.md)，不在这里逐个复制。

| 组件合同 | 适用范围 |
|---|---|
| [Team 工作区](team-workspace.md) | 团队创建模板、指引、名册、Custom/Team 默认配置和新对话选择 |
| [App Shell 与统一侧栏](app-shell-navigation.md) | 一级导航、Project/Thread 投影、Quick Chat、设置入口和窗口布局 |
| [操作反馈](operation-feedback.md) | 操作文案、页面落点、会话重试与后台读取反馈 |
| [快捷键设置](shortcut-settings.md) | Desktop 本机快捷键、按键和侧键录制、冲突替换与发送方式 |
| [MCP 设置](capability-settings.md) | 列表/详情、JSON 导入、编辑与队员范围选择 |
| [Skills、工具箱与会话选择](skills-settings.md) | 原生只读页、逐队员配置与会话 `/` 候选 |
| [Mission 使命板](mission-board.md) | 桌面使命导航、卡片、抽屉、会话板、交付与活动 |
| [Automation 工作区](automation-workspace.md) | 定时任务一级入口、模板、自动保存、计划字段、运行/通知状态与结果会话入口 |
| [Desktop Bootstrap Shell](bootstrap-shell.md) | Full Core ready 前的 authority 状态、重试、诊断、本机主题与偏好降级；不挂载业务空态 |
| [Thread 会话工作区](conversation-workspace.md) | 会话内单聊、地图、成员、详情与顶栏 |
| [消息阅读与导出](conversation-reading.md) | 阅读宽度、历史分页、回到最新、查找、回复详情与导出 |
| [消息、图片与操作](conversation-messages.md) | 作者与时间、A2A 投递、复制/编辑/撤回、消息附件与安全 Markdown |
| [Composer 与发送](conversation-composer.md) | 草稿、附件、回复、选文、继续与运行中插话 |
| [Thread 执行交互](conversation-execution.md) | 执行台、通知定位、文件变更、Task、Approval、Stop 和队员占位 |
| [Thread 文件预览区](file-preview.md) | 共享顶栏、文件 Tabs、相对路径行、多类型 Viewer、外部更新、刷新、响应式替换与平台投影 |
| [首次训练与“初次集结”](first-run-onboarding.md) | Full Core ready 后的三页 mandatory gate、Runtime/模型选择、断点恢复与真实 Quick Chat 的 Desktop-local starter |
| [结构化 Mention 与 Composer Atom](structured-mentions.md) | 结构化纯文本边界、Member/Skill Atom、局部 Typeahead、IME、Popover、Clipboard、键盘与历史消息投影 |
| [应用内提醒与会话未读](notification-center.md) | 暂时隐藏持久中心后的轻量 heads-up、Thread 未读点、exact AgentRun/ThreadTurn/消息可见确认与错误恢复 |
| [队员身份与图像](member-identity.md) | stable identity color、portrait/icon、身份入口和降级行为 |
| [渠道设置](channel-settings.md) | 飞书/Lark/钉钉 Provider Tab、Owner 本机的 Developer Identity/OAuth、队员 Bot 发布与审批、官方应用管理链接、登录与重试、局域网执行台设置 |
| [渠道消息卡与只读执行台](channel-cards.md) | 群项目选择、永久正文、临时执行卡与只读网页 |
| [会话区文件与文件夹拖放](conversation-drop-zone.md) | Drop target、Drag feedback、文件/目录引用附件卡和响应式边界 |

组件文档拥有结构、信息层级、状态呈现、键盘与焦点行为；领域对象、命令、事务和恢复语义仍由
对应当前 Architecture/Contract 拥有。完整主题值只在 [`themes/`](../themes/README.md) 定义。

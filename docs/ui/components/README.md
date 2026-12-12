---
document_type: ui-component-index
authority: renderer-component-routing
status: accepted
last_updated: 2026-12-12
---

# Rovai AI 复杂 UI 组件

[会话](#会话) · [导航与工作区](#导航与工作区) · [设置与渠道](#设置与渠道) · [测试夹具](../../development/testing-renderer.md#按改动选择夹具)

组件合同定义呈现和交互。实现列列出优先查阅的生产文件或函数。基础控件见 [DESIGN.md](../../../DESIGN.md#components)，页面构图见[页面指引](../README.md#页面局部-brief)。

## 会话

| 组件合同 | 按任务定位 | 实现入口 |
|---|---|---|
| [工作区](conversation-workspace.md) | [空态](conversation-workspace.md#空-thread-欢迎状态)、[地图](conversation-workspace.md#常规会话与世界地图)、[一对一](conversation-workspace.md#一对一会话)、[单聊](conversation-workspace.md#thread-内单聊)、[分叉](conversation-workspace.md#thread-分叉)、[成员](conversation-workspace.md#thread-队员管理)、[详情](conversation-workspace.md#thread-详情浮层) | [ThreadWorkspace](../../../apps/desktop/src/renderer/src/ThreadWorkspace.tsx) |
| [阅读与导出](conversation-reading.md) | [历史](conversation-reading.md#打开与渐进历史)、[定位](conversation-reading.md#用户消息锚点)、[查找](conversation-reading.md#当前会话查找)、[回复详情](conversation-reading.md#回复详情)、[导出](conversation-reading.md#消息导出) | [ThreadWorkspace](../../../apps/desktop/src/renderer/src/ThreadWorkspace.tsx)、[MessageExport](../../../apps/desktop/src/renderer/src/MessageExport.tsx) |
| [消息](conversation-messages.md) | [投递](conversation-messages.md#a2a-会话消息)、[复制](conversation-messages.md#消息操作与时间)、[编辑与撤回](conversation-messages.md#用户气泡编辑与撤回)、[系统消息](conversation-messages.md#系统消息)、[图片](conversation-messages.md#runtime-图片与消息图片)、[安全文本](conversation-messages.md#原始-html-与字面文本) | [ThreadWorkspace](../../../apps/desktop/src/renderer/src/ThreadWorkspace.tsx)、[ThreadMessageEditor](../../../apps/desktop/src/renderer/src/ThreadMessageEditor.tsx) |
| [输入与发送](conversation-composer.md) | [草稿](conversation-composer.md#草稿读取与提交)、[接收者](conversation-composer.md#接收者提示与邀请)、[附件](conversation-composer.md#composer-附件)、[回复](conversation-composer.md#消息回复与父引用)、[引用](conversation-composer.md#多段消息选文引用)、[继续](conversation-composer.md#用户主动继续执行)、[插话](conversation-composer.md#运行中插话) | [ThreadWorkspace](../../../apps/desktop/src/renderer/src/ThreadWorkspace.tsx) |
| [Mention 与 Atom](structured-mentions.md) | [队员](structured-mentions.md#member-typeahead)、[Skill](structured-mentions.md#skill-typeahead)、[输入法](structured-mentions.md#ime-与键盘)、[剪贴板](structured-mentions.md#clipboard)、[文件](structured-mentions.md#项目文件与目录候选)、[历史](structured-mentions.md#current-user-mention-与历史消息) | [StructuredMentionComposer](../../../apps/desktop/src/renderer/src/StructuredMentionComposer.tsx) |
| [拖放](conversation-drop-zone.md) | [拖放反馈](conversation-drop-zone.md#drag-feedback)、[文件与目录卡](conversation-drop-zone.md#source-reference-cards) | [attachment-drop](../../../apps/desktop/src/renderer/src/attachment-drop.ts) |
| [执行台](conversation-execution.md) | [自动打开](conversation-execution.md#自动打开与初次定位)、[通知定位](conversation-execution.md#通知浮层与-agentrun-精确定位)、[用量](conversation-execution.md#耗时用量与上下文)、[任务与审批](conversation-execution.md#taskapproval-与停止)、[停止](conversation-execution.md#停止与终态)、[执行行](conversation-execution.md#会话中的队员占位) | [ExecutionDrawer](../../../apps/desktop/src/renderer/src/ThreadWorkspace.tsx)、[ConversationRunPresence](../../../apps/desktop/src/renderer/src/ConversationRunPresence.tsx) |
| [工具与文件变更](execution-tools.md) | [分组](execution-tools.md#toolcompact-与过程分组)、[Shell](execution-tools.md#shell-命令与结果)、[文件证据](execution-tools.md#runtime-终态文件变更与-agentrun-文件变化)、[原生子代理](execution-tools.md#原生子代理-command) | [ExecutionToolGroup](../../../apps/desktop/src/renderer/src/ExecutionToolGroup.tsx)、[FileChangesPreview](../../../apps/desktop/src/renderer/src/FileChangesPreview.tsx) |
| [文件预览区](file-preview.md) | [目录](file-preview.md#项目文件目录)、[标签](file-preview.md#文件-tabs)、[刷新](file-preview.md#更新与错误)、[下载](file-preview.md#浏览器文件下载) | [FilePreviewPane](../../../apps/desktop/src/renderer/src/FilePreviewPane.tsx) |
| [文件阅读与编辑](file-viewers.md) | [类型](file-viewers.md#路径与-viewer)、[图表](file-viewers.md#markdown-图表阅读)、[HTML](file-viewers.md#html-运行反馈)、[查找](file-viewers.md#文件区域内查找)、[编辑](file-viewers.md#轻量文本编辑) | [HtmlFileViewer](../../../apps/desktop/src/renderer/src/HtmlFileViewer.tsx)、[FilePreviewFind](../../../apps/desktop/src/renderer/src/FilePreviewFind.tsx)、[EditableCodeViewer](../../../apps/desktop/src/renderer/src/EditableCodeViewer.tsx) |

## 导航与工作区

| 组件合同 | 按任务定位 | 实现入口 |
|---|---|---|
| [启动](bootstrap-shell.md) | [加载与恢复](bootstrap-shell.md#structure)、[降级](bootstrap-shell.md#full-core-feature-degradation) | [BootstrapShell](../../../apps/desktop/src/renderer/src/BusinessApp.tsx) |
| [首次设置](first-run-onboarding.md) | [三步引导](first-run-onboarding.md#结构)、[智能体](first-run-onboarding.md#runtime-状态)、[初次集结](first-run-onboarding.md#第四页) | [OnboardingFlow](../../../apps/desktop/src/renderer/src/OnboardingFlow.tsx) |
| [侧栏](app-shell-navigation.md) | [调宽](app-shell-navigation.md#调宽与完全折叠)、[项目与置顶](app-shell-navigation.md#项目置顶与排序)、[会话菜单](app-shell-navigation.md#会话行菜单与未读)、[搜索](app-shell-navigation.md#会话搜索)、[快速对话](app-shell-navigation.md#quick-chat-与-project-分组)、[返回](app-shell-navigation.md#设置与返回) | [NavigationShell](../../../apps/desktop/src/renderer/src/NavigationShell.tsx)、[ThreadNavigation](../../../apps/desktop/src/renderer/src/ThreadNavigation.tsx) |
| [操作反馈](operation-feedback.md) | [会话操作](operation-feedback.md#会话操作)、[后台读取](operation-feedback.md#后台读取) | [operation-failure](../../../apps/desktop/src/renderer/src/operation-failure.ts) |
| [提醒](notification-center.md) | [卡片](notification-center.md#卡片与单聊)、[未读](notification-center.md#会话未读点)、[可见确认](notification-center.md#精确可见确认与错误) | [NotificationAttentionController](../../../apps/desktop/src/renderer/src/NotificationAttentionController.tsx) |
| [队员](member-identity.md) | [头像](member-identity.md#队员身份与图像)、[排序](member-identity.md#添加队员与名册排序)、[配置](member-identity.md#队员配置页)、[移除](member-identity.md#永久移除影响)、[个人资料](member-identity.md#当前用户个人资料) | [MemberManagement](../../../apps/desktop/src/renderer/src/MemberManagement.tsx)、[MemberAvatar](../../../apps/desktop/src/renderer/src/MemberAvatar.tsx) |
| [团队](team-workspace.md) | 创建、指引、名册和默认配置 | [TeamWorkspace](../../../apps/desktop/src/renderer/src/TeamWorkspace.tsx) |
| [使命板](mission-board.md) | [创建](mission-board.md#新建与编辑)、[会话抽屉](mission-board.md#会话抽屉)、[交付](mission-board.md#活动与交付)、[清理](mission-board.md#工作树清理与失败恢复) | [MissionBoard](../../../apps/desktop/src/renderer/src/MissionBoard.tsx) |
| [定时任务](automation-workspace.md) | [模板与自动保存](automation-workspace.md#创建与编辑)、[运行和结果](automation-workspace.md#状态与结果) | [AutomationWorkspace](../../../apps/desktop/src/renderer/src/AutomationWorkspace.tsx) |

## 设置与渠道

| 组件合同 | 按任务定位 | 实现入口 |
|---|---|---|
| [快捷键](shortcut-settings.md) | 录制、冲突替换与发送方式 | [ShortcutSettings](../../../apps/desktop/src/renderer/src/ShortcutSettings.tsx) |
| [MCP](capability-settings.md) | [列表](capability-settings.md#列表与布局)、[编辑与导入](capability-settings.md#编辑与导入)、[验证](capability-settings.md#验证) | [McpSettings](../../../apps/desktop/src/renderer/src/McpSettings.tsx) |
| [Skills 与工具箱](skills-settings.md) | [原生来源](skills-settings.md#skills只读原生来源)、[队员配置](skills-settings.md#工具箱逐队员配置)、[会话候选](skills-settings.md#紧凑候选呈现) | [RebuiltSkillsSettings](../../../apps/desktop/src/renderer/src/RebuiltSkillsSettings.tsx) |
| [渠道账号](channel-settings.md) | [授权](channel-settings.md#渠道连接与-oauth)、[队员 Bot](channel-settings.md#队员-bot)、[发布](channel-settings.md#发布与继续核对)、[诊断](channel-settings.md#owner-identity-与绑定诊断)、[局域网](channel-settings.md#局域网执行台设置) | [ChannelSettings](../../../apps/desktop/src/renderer/src/ChannelSettings.tsx) |
| [渠道消息](channel-cards.md) | [群项目](channel-cards.md#首次项目选择)、[正文卡](channel-cards.md#飞书永久正文卡)、[执行卡](channel-cards.md#飞书执行卡)、[只读执行台](channel-cards.md#执行台阅读) | [feishu-card](../../../apps/desktop/src/shared/execution-presentation/feishu-card.ts)、[只读页](../../../apps/desktop/src/execution-web/main.tsx) |

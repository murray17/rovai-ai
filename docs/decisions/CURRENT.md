---
document_type: current-decision-navigation
authority: current-authority-and-rationale-routing
last_updated: 2026-11-30
---

# 当前规范与决定理由导航

侧栏补显当前会话、启动恢复和就近滚动见 [App Shell 导航](../ui/components/app-shell-navigation.md#导航投影新鲜度)。窗口与定位的取舍见 [V1.72-D92](../versions/v1.72/decisions.md#v1-72-d92)。

操作失败的文案与恢复归[操作反馈](../ui/components/operation-feedback.md)，共享决定见 [V1.72-D91](../versions/v1.72/decisions.md#v1-72-d91)。

导航搜索：[Navigation Search v1](../contracts/navigation-search-v1.md)、[App Shell 导航](../ui/components/app-shell-navigation.md#会话搜索)。
名称与正文合并、分页和只读调度的取舍见 [V1.72-D90](../versions/v1.72/decisions.md#v1-72-d90)。

公开执行列表的直接会话归属：[Camp Open Projection v32](../contracts/camp-open-projection-v33.md)、[Thread Runs v2](../contracts/thread-runs-v2.md)、
[Thread Open Read Path](../architecture/camp-open-read-path.md#enter-and-refresh-flow)；取消旧公开卡片兼容、
保留原始数据与当前单聊的取舍见 [V1.72-D75](../versions/v1.72/decisions.md#v1-72-d75)。

原生子代理平铺 command：[Surface v62](../contracts/run-process-detail-surface-v62.md)、[会话组件](../ui/components/conversation-workspace.md)；
状态归本次调用与匿名文本过滤的取舍见 [V1.72-D72](../versions/v1.72/decisions.md#v1-72-d72)。

可选存储与单个 Runtime 的故障范围：[Availability-first Runtime](../architecture/availability-first-runtime.md#optional-startup-boundary)、[Runtime 设置](../contracts/runtime-launch-and-verification-v74.md#本机配置的局部故障)、[附件](../contracts/camp-attachment-v12.md#历史存储的故障范围)及 [MCP 快照](../contracts/input-snapshot-storage-v1.md#mcp-snapshot-storage-layout)；保留残留、继续服务的选择见 [V1.72-D70](../versions/v1.72/decisions.md#v1-72-d70)。

历史进程清理与启动可用性：[Availability-first Runtime](../architecture/availability-first-runtime.md#optional-startup-boundary)、
[Managed Process](../contracts/managed-runtime-process-v2.md#macos-acp-descendants)、[Run recovery](../architecture/agent-run-recovery.md#4-cleanuplane-与-execution-root)；
一次后台尝试与当前任务所有权边界见 [V1.72-D69](../versions/v1.72/decisions.md#v1-72-d69)。

Team 创建模板与启动指引：[Team Templates v1](../contracts/team-templates-v1.md)、[Bootstrap v6](../contracts/native-session-bootstrap-v6.md)、[架构](../architecture/team-management.md)；理由见 [V1.72-D57](../versions/v1.72/decisions.md#v1-72-d57)。

会话 Task 能力：[Task v6](../contracts/durable-task-v6.md)、[Manifest v43/v44](../contracts/context-manifest-evidence-v44.md)、[Shortcuts v2](../contracts/desktop-shortcuts-v2.md)；理由见 [V1.72-D51](../versions/v1.72/decisions.md#v1-72-d51)。

队员单文件头像当前规范：[Member Avatar v4](../contracts/member-avatar-v4.md)、[队员身份 UI](../ui/components/member-identity.md)；取舍见 [V1.72-D42](../versions/v1.72/decisions.md#v1-72-d42)。

成员路由与职责扩容当前规范：[Collaboration State v4](../contracts/collaboration-state-v4.md)、
[Built-in Transport v46](../contracts/builtin-tool-transport-v46.md)、[ContextManifest v34](../contracts/context-manifest-evidence-v34.md)；
分层与保持 resume 的取舍见 [V1.72-D40](../versions/v1.72/decisions.md#v1-72-d40)。


内部减重当前规范：[输入快照/数据库准入](../contracts/input-snapshot-storage-v1.md)、[Built-in Tool Transport v46](../contracts/builtin-tool-transport-v46.md)、[Domain Command Result v2](../contracts/domain-command-result-v2.md)；取舍见 [V1.72-D38](../versions/v1.72/decisions.md#v1-72-d38)。

Send 正文文件与旧调用兼容：当前规范为 [Built-in Tool Transport v46](../contracts/builtin-tool-transport-v46.md)和
[Built-in 运输不变量](../architecture/foundational-invariants.md#skills-builtin-transport)；单入口与精简教学的取舍见
[V1.72-D33](../versions/v1.72/decisions.md#v1-72-d33)。

User 命名与旧 Session 恢复：当前规范为 [User Naming v1](../contracts/user-naming-v1.md)、[Built-in Tool Transport v34](../contracts/builtin-tool-transport-v34.md)；理由见 [V1.72-D08](../versions/v1.72/decisions.md#v1-72-d08)。

公开 Thread 命名与无 Session 轮换：当前规范为 [Thread Naming v1](../contracts/thread-naming-v1.md)、[ContextManifest v32](../contracts/context-manifest-evidence-v32.md)、[Built-in Tool Transport v33](../contracts/builtin-tool-transport-v33.md)；理由见 [V1.72-D07](../versions/v1.72/decisions.md#v1-72-d07)。

结果 Judge 来源材料当前规范：[Semantic Judge Views v12](../contracts/semantic-judge-views-v12.md)；理由：[V1.58-D02](../versions/v1.58/decisions.md#v1-58-d02)、[V1.58-D03](../versions/v1.58/decisions.md#v1-58-d03)、[V1.58-D04](../versions/v1.58/decisions.md#v1-58-d04)。

本页先连接当前规范，再连接形成这些边界的重要理由。历史版本决定不证明代码已经实现；实现状态仍需检查代码、Migration、测试和当前版本验收。

完整规范内核迁移对应关系见[当前决策权威覆盖](AUTHORITY-COVERAGE.md)，旧数字 ID 查找见[迁移映射](LEGACY-MAP.md)。

选文引用与 HTML 当前边界：[Message Quotes v2](../contracts/message-quotes-v2.md)、[架构](../architecture/message-quotes.md)、[已确认变更](../versions/v1.72/model-context-change-html-quotes-simple.md)。

模型目录兼容与原生配置接受：当前规范为 [Runtime Launch v74](../contracts/runtime-launch-and-verification-v74.md)
及[目录边界](../architecture/runtime-catalog-boundaries.md#模型目录缓存与执行事实)；实施和验证见
[当前版本记录](../versions/v1.72/implementation-plan.md#模型目录兼容与原生执行2026-10-29)。

MiniMax 按需参数读取：[Runtime Launch v77](../contracts/runtime-launch-and-verification-v77.md)、
[目录边界](../architecture/runtime-catalog-boundaries.md#minimax-按目标参数发现)；取舍见
[V1.72-D76](../versions/v1.72/decisions.md#v1-72-d76)。

CodeBuddy 原生失败详情与 RunCard 展示：[Runtime Launch v76](../contracts/runtime-launch-and-verification-v76.md)、
[公开 Runtime failure](../architecture/runtime-catalog-boundaries.md#内部诊断与公开-runtime-failure)。

- Kilo 官方 ACP：[Runtime Catalog](../architecture/runtime-catalog-boundaries.md#kilo-官方-acp)、[Launch v87](../contracts/runtime-launch-and-verification-v87.md)；单 Binding/instructions 见 [D77](../versions/v1.72/decisions.md#v1-72-d77)，原生配置合并修正见 [D78](../versions/v1.72/decisions.md#v1-72-d78)，前台策略、文件与 Steer 见 [D79](../versions/v1.72/decisions.md#v1-72-d79)，依赖/取消/投影边界收尾见 [D80](../versions/v1.72/decisions.md#v1-72-d80)，成功 Steer 复用见 [D81](../versions/v1.72/decisions.md#v1-72-d81)，原生权限／MCP／取消简化见 [D82](../versions/v1.72/decisions.md#v1-72-d82)，Apple Intel Preview 范围见 [Platform Admission](../contracts/runtime-platform-admission-v2.md#kilo-macos-preview)与 [D83](../versions/v1.72/decisions.md#v1-72-d83)。
  Linux x64 Preview 范围见 [Platform Admission](../contracts/runtime-platform-admission-v2.md#kilo-linux-preview)与
  [D84](../versions/v1.72/decisions.md#v1-72-d84)。
  Windows x64 资格见 [Platform Admission](../contracts/runtime-platform-admission-v2.md#kilo-windows-x64-qualification)与
  [D85](../versions/v1.72/decisions.md#v1-72-d85)。

Goose 原生接入的当前边界：[Runtime Launch v97](../contracts/runtime-launch-and-verification-v97.md)、
[Runtime Catalog](../architecture/runtime-catalog-boundaries.md#goose-官方-acp)、
[Platform Admission](../contracts/runtime-platform-admission-v2.md#goose-macos-arm64-preview)；
采用原生扩展与接受 Preview 差异的理由见 [V1.72-D86](../versions/v1.72/decisions.md#v1-72-d86)。
Linux x64 的 [Preview 范围](../contracts/runtime-platform-admission-v2.md#goose-linux-x64-preview)
和目标机实测取舍见 [V1.72-D88](../versions/v1.72/decisions.md#v1-72-d88)。
Windows x64 资格见 [Platform Admission](../contracts/runtime-platform-admission-v2.md#goose-windows-x64-qualification)与
[V1.72-D87](../versions/v1.72/decisions.md#v1-72-d87)。

## Public Thread 消息与多输入 AgentRun

- 原生成功与文字发布分离：[Runtime Launch v75](../contracts/runtime-launch-and-verification-v75.md)、
  [Missing-Send v4](../contracts/missing-send-recovery-publication-v4.md)。局部问卷取消保留诊断，随后有效成功不被覆盖；
  空 final 不产生消息或新模型调用，运行与队列照常完成。

- Thread read 正向增量分页：[History v18](../contracts/camp-history-v18.md)；已确认输入与提示词前后对照见 [实施方案](../versions/v1.72/model-context-change-thread-read-after.md)。

- 对话与使命引用：[Thread Reference v2](../contracts/thread-reference-v3.md)、[Composer 架构](../architecture/camp-composer-draft.md)；理由见 [V1.72-D58](../versions/v1.72/decisions.md#v1-72-d58)。

- Claude 受管执行回执与启动期待插话：[Delivery v21](../contracts/message-delivery-v21.md)；取舍见 [V1.72-D49](../versions/v1.72/decisions.md#v1-72-d49)。
- 模型发送者统一：[Message Senders v1](../contracts/message-senders-v1.md)、[History v18](../contracts/camp-history-v18.md)、[Manifest v43/v44](../contracts/context-manifest-evidence-v44.md)；确认与验证见 [R2](../versions/v1.72/model-context-change-message-senders.md)。
- 模型 Mention 统一：[Message Mentions v1](../contracts/message-mentions-v1.md)、[ContextManifest v34](../contracts/context-manifest-evidence-v34.md)、[Camp History v18](../contracts/camp-history-v18.md)；仅合并两处元数据、按 Run 冻结的取舍见 [V1.72-D19](../versions/v1.72/decisions.md#v1-72-d19)。

- 当前主链：[Public Thread Message/Delivery 架构](../architecture/public-a2a-message-delivery.md)、
  [Message Delivery v15](../contracts/message-delivery-v15.md)、[Camp Message Send v23](../contracts/camp-message-send-v23.md)；
  Delivery-first 与 CampTurn/Gather clean break 理由：[V1.60-D01](../versions/v1.60/decisions.md#v1-60-d01)、
  [V1.60-D02](../versions/v1.60/decisions.md#v1-60-d02)；单一事件唤醒 claim owner 与固定全局兜底理由：
  [V1.60-D06](../versions/v1.60/decisions.md#v1-60-d06)。Thread Read 直接请求合同与旧模式 clean break 理由：
  [V1.60-D07](../versions/v1.60/decisions.md#v1-60-d07)；首次目标路由与存量 waiting 自愈理由：
  [V1.60-D11](../versions/v1.60/decisions.md#v1-60-d11)。默认路由在 Agent 自动上下文中显式呈现冻结接收者、
  同时保持用户原文与路由权威分离的理由：[V1.61-D03](../versions/v1.61/decisions.md#v1-61-d03)。
- 撤回与 Desktop-local Composer：[Camp Composer Draft v21](../contracts/camp-composer-draft-v22.md)、
  [Camp History v10](../contracts/camp-history-v10.md)；理由：[V1.69-D01](../versions/v1.69/decisions.md#v1-69-d01)、[V1.60-D03](../versions/v1.60/decisions.md#v1-60-d03)、
  [V1.60-D08](../versions/v1.60/decisions.md#v1-60-d08)、
  [V1.60-D10](../versions/v1.60/decisions.md#v1-60-d10)。
- User 公共/单聊输入历史：[Input History v2](../contracts/input-history-v3.md)；
  从现有消息提取本轮固定内容、预览保留原稿与同步导航的实现边界见[本版实施记录](../versions/v1.72/input-history-implementation.md)。
- 多输入 Context 与完整运输：[ContextManifest v32](../contracts/context-manifest-evidence-v32.md)、
  [Profile 11](../contracts/context-delivery-profile-v11.md)、[Run Facts v7](../contracts/run-facts-v7.md)、
  [Built-in Transport v33](../contracts/builtin-tool-transport-v33.md)；理由：
  [V1.60-D04](../versions/v1.60/decisions.md#v1-60-d04) 与
  [V1.68-D01](../versions/v1.68/decisions.md#v1-68-d01)。
- Channel/Automation 复用普通消息：[Channel Message Bridge v1](../contracts/channel-message-bridge-v1.md)、
  [Scheduled Automation v5](../contracts/scheduled-automation-v5.md)；理由：
  [V1.60-D05](../versions/v1.60/decisions.md#v1-60-d05)。
- Delivery-first 终态注意力：[Notification Episode v12](../contracts/notification-episode-v12.md)、
  [Current User Attention v10](../contracts/current-user-attention-v10.md)；理由：
  [V1.60-D09](../versions/v1.60/decisions.md#v1-60-d09)、[V1.71-D01](../versions/v1.71/decisions.md#v1-71-d01)。

## Linux Server 发布基线

- 当前规范：[统一 Host](../architecture/unified-rust-host.md#命令事件与兼容性)、[Runtime Platform Admission v2](../contracts/runtime-platform-admission-v2.md)、[Server 验收](../development/server-preview.md#linux-的两个验收-gate)。
- 理由来源：[V1.59-D06](../versions/v1.59/decisions.md#v1-59-d06)。

## Core data 与 Read Side

- 命令结果单份正文与事件双读：[Domain Command Result v1](../contracts/domain-command-result-v1.md)、
  [命令/Read Side 不变量](../architecture/foundational-invariants.md#core-command-transaction)与
  [schema 95 原位升级](../architecture/availability-first-runtime.md#migration-switch)；理由：
  [V1.53-D06](../versions/v1.53/decisions.md#v1-53-d06)。

- 工具分类与图片迁移汇合：[原位升级](../architecture/availability-first-runtime.md#migration-switch)、[Runtime File Change Observation v3](../contracts/runtime-file-change-observation-v3.md#canonical-与读取兼容)；理由：[V1.53-D03](../versions/v1.53/decisions.md#v1-53-d03)。

- Execution Evidence 生命周期、独立变更水位、私有思考边界与普通输出预算当前规范：[Run Process Detail Surface v62](../contracts/run-process-detail-surface-v62.md)、[Camp Open Projection v32](../contracts/camp-open-projection-v33.md)、[Single Chat v9](../contracts/single-chat-v9.md)与[Evidence 不变量](../architecture/foundational-invariants.md#evidence-usage)；统一记录与变更游标理由：[V1.64-D01](../versions/v1.64/decisions.md#v1-64-d01)，分离内容引用和定向回收理由：[V1.64-D02](../versions/v1.64/decisions.md#v1-64-d02)，永久有界输出理由：[V1.66-D01](../versions/v1.66/decisions.md#v1-66-d01)。主线块与组内游标理由见 [V1.72-D10](../versions/v1.72/decisions.md#v1-72-d10)，读取职责见 [Thread Open Read Path](../architecture/camp-open-read-path.md#run-主线与展开组读取)。历史正文块选择见 [V1.53-D02](../versions/v1.53/decisions.md#v1-53-d02)，既有维护降频见 [V1.62-D05](../versions/v1.62/decisions.md#v1-62-d05)。

- Thread 队员 Fast 当前规范：[Camp Member Fast v3](../contracts/camp-member-fast-v3.md)、[Runtime 边界](../architecture/runtime-catalog-boundaries.md#thread-队员-fast-边界)、[Usage v12](../contracts/runtime-usage-monitoring-v12.md)；理由：[V1.72-D13](../versions/v1.72/decisions.md#v1-72-d13)。

- 启动分层补充规范：[可选功能门禁](../contracts/desktop-runtime-availability-v2.md#7-authority-ready-and-optional-subsystem-gates)、[Windows Bootstrap assessment](../contracts/desktop-runtime-availability-v2.md#8-windows-pre-ready-bootstrap-assessment)；理由：[V1.31-D05](../versions/v1.31/decisions.md#v1-31-d05)、[V1.31-D06](../versions/v1.31/decisions.md#v1-31-d06)。
- 渠道/main 数据迁移汇合：[Channel/Main Schema Join v2](../contracts/channel-main-schema-join-v2.md)、[原位升级与旧 switch 恢复](../architecture/availability-first-runtime.md#migration-switch)；理由：[V1.36-D06](../versions/v1.36/decisions.md#v1-36-d06)、[V1.36-D07](../versions/v1.36/decisions.md#v1-36-d07)。
- 数据库单连接启动、逐事务恢复与普通可用权限：[Availability v3](../contracts/desktop-runtime-availability-v3.md#数据库启动与有界重试)；理由：[V1.72-D68](../versions/v1.72/decisions.md#v1-72-d68)。

- 当前规范：[Desktop 可用性与权威准入](../architecture/foundational-invariants.md#desktop-authority-admission)、[Availability-first Runtime](../architecture/availability-first-runtime.md)、[Desktop Runtime Availability v3](../contracts/desktop-runtime-availability-v3.md)、[基础 Core 不变量](../architecture/foundational-invariants.md#core-command-transaction)、[通知架构](../architecture/notification-episodes.md)、[Notification Episode v12](../contracts/notification-episode-v12.md)。
- 理由来源：[v0.02](../versions/v0.02/decisions.md)、[v0.06](../versions/v0.06/decisions.md)、[v0.28](../versions/v0.28/decisions.md)、[v0.71](../versions/v0.71/decisions.md)、[V1.31-D01](../versions/v1.31/decisions.md#v1-31-d01)、[V1.31-D02](../versions/v1.31/decisions.md#v1-31-d02)、[V1.31-D03](../versions/v1.31/decisions.md#v1-31-d03)。

## Thread、Workspace 与 Attachments

- 一对一会话见[会话激活](../architecture/camp-activation-lifecycle.md#一对一会话)和[会话工作区](../ui/components/conversation-workspace.md#一对一会话)，取舍见 [V1.72-D97](../versions/v1.72/decisions.md#v1-72-d97)。

- 普通一键草稿恢复当前规范：[Pending Camp Activation v5](../contracts/pending-camp-activation-v5.md)、[Composer Draft v20](../contracts/camp-composer-draft-v22.md)、[Thread Activation](../architecture/camp-activation-lifecycle.md)；本机内容与 Core presence 的取舍见 [V1.72-D11](../versions/v1.72/decisions.md#v1-72-d11)。

- Runtime 图片当前规范：[Runtime 图片架构](../architecture/runtime-images.md)、[Runtime Images v5](../contracts/runtime-images-v5.md)、[Camp Open Projection v32](../contracts/camp-open-projection-v33.md)、[统一图片展示](../ui/components/conversation-workspace.md#runtime-图片与消息图片)；原生生图闭合集与历史 fail-closed 理由：[V1.53-D01](../versions/v1.53/decisions.md#v1-53-d01)，混合生命周期与不自动发布的理由：[V1.37-D01](../versions/v1.37/decisions.md#v1-37-d01)。

- 当前规范：[Thread/Composer 基础不变量](../architecture/foundational-invariants.md#camp-lifecycle)、[Thread Identity](../architecture/camp-identity.md)、[Camp Identity v1](../contracts/camp-identity-v1.md)、[动态 Thread 队员关系](../architecture/dynamic-camp-membership.md)、[Camp Membership v4](../contracts/camp-membership-v4.md)、[Thread Activation](../architecture/camp-activation-lifecycle.md)、[Pending Camp Activation v5](../contracts/pending-camp-activation-v5.md)、[Public Thread Composer](../architecture/camp-composer-draft.md)、[Camp Composer Draft v21](../contracts/camp-composer-draft-v22.md)、[结构化 Mention 与 Atom](../ui/components/structured-mentions.md)、[Thread Open](../architecture/camp-open-read-path.md)、[Camp Open Projection v32](../contracts/camp-open-projection-v33.md)、[Thread Attachments](../architecture/camp-published-attachment-view.md)、[Camp Attachment v13](../contracts/camp-attachment-v13.md)、[Camp Published Attachment View v4（legacy v1）](../contracts/camp-published-attachment-view-v4.md)、[Thread 永久删除](../architecture/camp-deletion.md)、[Camp Permanent Deletion v4](../contracts/camp-permanent-deletion-v4.md)、[Runtime File Change Observation](../architecture/runtime-file-change-observation.md)、[Runtime File Change Observation v6](../contracts/runtime-file-change-observation-v6.md)、[First-run](../architecture/first-run-onboarding.md)及[First-run Onboarding v6](../contracts/first-run-onboarding-v6.md)。Files Changed 来源水位与重算理由见 [V1.64-D03](../versions/v1.64/decisions.md#v1-64-d03)。
- 理由来源：[v0.22](../versions/v0.22/decisions.md)、[v0.23](../versions/v0.23/decisions.md)、[v0.25](../versions/v0.25/decisions.md)、[v0.43](../versions/v0.43/decisions.md)、[v0.77](../versions/v0.77/decisions.md)、[v0.80](../versions/v0.80/decisions.md)、[v0.97](../versions/v0.97/decisions.md)、[v1.00](../versions/v1.00/decisions.md)、[v1.10](../versions/v1.10/decisions.md)、[V1.15-D01](../versions/v1.15/decisions.md#v1-15-d01)、[V1.15-D04](../versions/v1.15/decisions.md#v1-15-d04)、[V1.15-D06](../versions/v1.15/decisions.md#v1-15-d06)、[V1.16-D01](../versions/v1.16/decisions.md#v1-16-d01)、[V1.17-D01](../versions/v1.17/decisions.md#v1-17-d01)、[V1.19-D01](../versions/v1.19/decisions.md#v1-19-d01)、[V1.19-D02](../versions/v1.19/decisions.md#v1-19-d02)、[V1.20-D01](../versions/v1.20/decisions.md#v1-20-d01)、[V1.27-D08](../versions/v1.27/decisions.md#v1-27-d08)、[V1.28-D10](../versions/v1.28/decisions.md#v1-28-d10)、[V1.29-D01](../versions/v1.29/decisions.md#v1-29-d01)、[V1.29-D04](../versions/v1.29/decisions.md#v1-29-d04)、[V1.29-D06](../versions/v1.29/decisions.md#v1-29-d06)、[V1.29-D08](../versions/v1.29/decisions.md#v1-29-d08)、[V1.29-D09](../versions/v1.29/decisions.md#v1-29-d09)、[V1.31-D04](../versions/v1.31/decisions.md#v1-31-d04)、[V1.40-D01](../versions/v1.40/decisions.md#v1-40-d01)、[V1.43-D01](../versions/v1.43/decisions.md#v1-43-d01)、[V1.43-D02](../versions/v1.43/decisions.md#v1-43-d02)、[V1.58-D06](../versions/v1.58/decisions.md#v1-58-d06)、[V1.65-D01](../versions/v1.65/decisions.md#v1-65-d01)及[V1.65-D02](../versions/v1.65/decisions.md#v1-65-d02)。

## Thread 文件预览

- 项目目录与独立入口：[File Preview v27](../contracts/file-preview-v28.md)、[项目目录浏览](../architecture/file-preview.md#项目目录浏览)；取舍见 [V1.72-D73](../versions/v1.72/decisions.md#v1-72-d73)、[V1.72-D74](../versions/v1.72/decisions.md#v1-72-d74)。v26 继承下列阅读与编辑契约。

- 当前规范：[File Preview Architecture](../architecture/file-preview.md)、[File Preview v24](../contracts/file-preview-v24.md)、[Thread 文件预览区](../ui/components/file-preview.md)及[Thread 会话工作区](../ui/components/conversation-workspace.md)；版本化 projection 原位刷新与旧响应 fence 理由见 [V1.64-D03](../versions/v1.64/decisions.md#v1-64-d03)。
- 窗口保留与刷新取舍：[V1.59-D07](../versions/v1.59/decisions.md#v1-59-d07)。
- HTML 运行环境理由：[V1.58-D07](../versions/v1.58/decisions.md#v1-58-d07)。
- 理由来源：[V1.30-D01–D06](../versions/v1.30/decisions.md#v1-30-d01)、[V1.37-D04](../versions/v1.37/decisions.md#v1-37-d04)、[V1.40-D01](../versions/v1.40/decisions.md#v1-40-d01)、[V1.42-D01](../versions/v1.42/decisions.md#v1-42-d01)、[V1.51-D01](../versions/v1.51/decisions.md#v1-51-d01)、[V1.51-D02](../versions/v1.51/decisions.md#v1-51-d02)、[V1.52-D01](../versions/v1.52/decisions.md#v1-52-d01)及[V1.55-D01](../versions/v1.55/decisions.md#v1-55-d01)；[V1.30-D07](../versions/v1.30/decisions.md#v1-30-d07) 的选区方案与 [V1.39-D05](../versions/v1.39/decisions.md#v1-39-d05) 的 inline-code 存在性探测已被替代。

## Channels 与 External Principals

- 内部调度合同：[Channel Host Maintenance v6](../contracts/channel-host-maintenance-v6.md)；Core 领域表拥有 outstanding 真源，Main 使用事件快路径与仅在有工作时存在的十分钟恢复 watchdog；Delivery 领取和 Run 生命周期可唤醒休眠 Host，live Runtime 事件只跟随当前执行卡 Run。普通群仅在有效 @ 与确认绑定时查名单，派发使用本地成员，见 [V1.72-D96](../versions/v1.72/decisions.md#v1-72-d96)。按需调度选择理由见 [V1.37-D07](../versions/v1.37/decisions.md#v1-37-d07)。
- 当前规范：[Channel Message Bridge v1](../contracts/channel-message-bridge-v1.md)、[Channel Storage v3](../contracts/channel-storage-v3.md)、[飞书渠道架构](../architecture/feishu-channel.md)、[Feishu Channel v17](../contracts/feishu-channel-v17.md)、[Lark 渠道架构](../architecture/lark-channel.md)、[Lark Channel v1](../contracts/lark-channel-v1.md)、[钉钉渠道架构](../architecture/dingtalk-channel.md)、[DingTalk Channel v14](../contracts/dingtalk-channel-v14.md)、[Camp Membership v4](../contracts/camp-membership-v4.md)、[ContextManifest Evidence v30](../contracts/context-manifest-evidence-v30.md)和[渠道设置](../ui/components/channel-settings.md)。
- 飞书理由来源：[V1.35-D01（已由 D09 取代）](../versions/v1.35/decisions.md#v1-35-d01)、[V1.35-D02](../versions/v1.35/decisions.md#v1-35-d02)、[V1.35-D03（Topic root structural-parent 部分已由 V1.37-D06 取代）](../versions/v1.35/decisions.md#v1-35-d03)、[V1.35-D04（话题扩张部分已由 D15 取代）](../versions/v1.35/decisions.md#v1-35-d04)、[V1.35-D05](../versions/v1.35/decisions.md#v1-35-d05)、[V1.35-D06](../versions/v1.35/decisions.md#v1-35-d06)、[V1.35-D07](../versions/v1.35/decisions.md#v1-35-d07)、[V1.35-D08](../versions/v1.35/decisions.md#v1-35-d08)、[V1.35-D09（私聊投递部分已由 D12 取代）](../versions/v1.35/decisions.md#v1-35-d09)、[V1.35-D10](../versions/v1.35/decisions.md#v1-35-d10)、[V1.35-D11](../versions/v1.35/decisions.md#v1-35-d11)、[V1.35-D12](../versions/v1.35/decisions.md#v1-35-d12)、[V1.35-D13（终态展示与 view state 已由 D16 取代）](../versions/v1.35/decisions.md#v1-35-d13)、[V1.35-D14（命令展示与 callback 已由 D16 取代）](../versions/v1.35/decisions.md#v1-35-d14)、[V1.35-D15](../versions/v1.35/decisions.md#v1-35-d15)、[V1.35-D16（执行卡正文/分页已由 V1.37-D05 取代）](../versions/v1.35/decisions.md#v1-35-d16)、[V1.37-D05](../versions/v1.37/decisions.md#v1-37-d05)、[V1.37-D06](../versions/v1.37/decisions.md#v1-37-d06)、[V1.37-D08](../versions/v1.37/decisions.md#v1-37-d08)及[V1.37-D10](../versions/v1.37/decisions.md#v1-37-d10)。
- 钉钉与共享渠道存储理由来源：[V1.36-D01（存储由 D04、OAuth 控制面由 D05 取代）](../versions/v1.36/decisions.md#v1-36-d01)、[V1.36-D02](../versions/v1.36/decisions.md#v1-36-d02)、[V1.36-D03](../versions/v1.36/decisions.md#v1-36-d03)、[V1.36-D04](../versions/v1.36/decisions.md#v1-36-d04)、[V1.36-D05](../versions/v1.36/decisions.md#v1-36-d05)、[V1.37-D09](../versions/v1.37/decisions.md#v1-37-d09)、[V1.37-D10](../versions/v1.37/decisions.md#v1-37-d10)、[V1.37-D11（群目标 ID 相等假设已由 D12 取代）](../versions/v1.37/decisions.md#v1-37-d11)、[V1.37-D12](../versions/v1.37/decisions.md#v1-37-d12)、[V1.37-D13](../versions/v1.37/decisions.md#v1-37-d13)、[V1.37-D14](../versions/v1.37/decisions.md#v1-37-d14)、[V1.37-D15](../versions/v1.37/decisions.md#v1-37-d15)、[V1.38-D01](../versions/v1.38/decisions.md#v1-38-d01)和[V1.38-D02](../versions/v1.38/decisions.md#v1-38-d02)。
- Lark 独立 provider、克隆表族、参数化飞书实现与按请求名推导 Host actor 的理由：[V1.72-D01](../versions/v1.72/decisions.md#v1-72-d01)；
  入站附件复用持久队列、以独立 Host 完成请求结算的理由：[V1.72-D03](../versions/v1.72/decisions.md#v1-72-d03)。
- 钉钉入站按平台返回的签名链接下载、终态失败撤回排队卡的理由：[V1.72-D04](../versions/v1.72/decisions.md#v1-72-d04)。

## Member identity

- 当前规范：[成员身份与生命周期](../architecture/foundational-invariants.md#member-identity)、[动态 Thread 队员关系](../architecture/dynamic-camp-membership.md)、[Camp Membership v4](../contracts/camp-membership-v4.md)、[Collaboration State v4](../contracts/collaboration-state-v4.md)、[`CONTEXT.md`](../../CONTEXT.md)。 影响详情不可用时的移出确认见 [V1.72-D95](../versions/v1.72/decisions.md#v1-72-d95)。 零成员会话与显式邀请恢复的理由见 [V1.72-D39](../versions/v1.72/decisions.md#v1-72-d39)。
- 理由来源：[v0.14](../versions/v0.14/decisions.md)、[v0.15](../versions/v0.15/decisions.md)、[v0.16](../versions/v0.16/decisions.md)、[v0.27](../versions/v0.27/decisions.md)、[v0.50](../versions/v0.50/decisions.md)、[V1.29-D02](../versions/v1.29/decisions.md#v1-29-d02)、[V1.29-D03](../versions/v1.29/decisions.md#v1-29-d03)。

## Collaboration、Task 与 Message Delivery

- 文件引用、临时正文与三渠道提示：[Send v27](../contracts/camp-message-send-v27.md#agent-文件引用与发送教学)与[已确认 R3](../versions/v1.72/model-context-change-send-file-guidance.md)；沿用旧 Binding 的冻结 Bootstrap，无新增 Version Decision。

- User Steer：[公开投递架构](../architecture/public-a2a-message-delivery.md#用户运行中插话)、[Send v28](../contracts/camp-message-send-v31.md)、[Delivery v21](../contracts/message-delivery-v21.md)、[Manifest v43/v44](../contracts/context-manifest-evidence-v44.md) 和 [Profile 15/16](../contracts/context-delivery-profile-v15.md)；复用取舍见 [V1.72-D48](../versions/v1.72/decisions.md#v1-72-d48)。

- 当前规范：[协作与消息基础不变量](../architecture/foundational-invariants.md#collaboration-admission)、[动态 Thread 队员关系](../architecture/dynamic-camp-membership.md)、[Public Thread Message/Delivery](../architecture/public-a2a-message-delivery.md)、[Durable Task v6](../contracts/durable-task-v6.md)、[Camp Message Send v23](../contracts/camp-message-send-v23.md)、[Message Delivery v15](../contracts/message-delivery-v15.md)和[Camp History v10](../contracts/camp-history-v10.md)。主动查询与撤回边界理由见 [V1.69-D01](../versions/v1.69/decisions.md#v1-69-d01)；Task 去版本化与模型投影清理理由见 [V1.67-D01](../versions/v1.67/decisions.md#v1-67-d01)；正文收敛理由见 [V1.63-D01](../versions/v1.63/decisions.md#v1-63-d01)，协议 clean break 见 [V1.63-D02](../versions/v1.63/decisions.md#v1-63-d02)。Gather 只保留[历史解释](../architecture/durable-gather-barrier.md)。
- 理由来源：[v0.15](../versions/v0.15/decisions.md)、[v0.45](../versions/v0.45/decisions.md)、[v0.47](../versions/v0.47/decisions.md)、[v0.54](../versions/v0.54/decisions.md)、[v0.59](../versions/v0.59/decisions.md)、[v0.62](../versions/v0.62/decisions.md)、[v0.67](../versions/v0.67/decisions.md)、[v0.89](../versions/v0.89/decisions.md)、[v0.90](../versions/v0.90/decisions.md)、[v1.06](../versions/v1.06/decisions.md)、[v1.07](../versions/v1.07/decisions.md)、[v1.14](../versions/v1.14/decisions.md)、[V1.19-D02](../versions/v1.19/decisions.md#v1-19-d02)、[V1.29-D01](../versions/v1.29/decisions.md#v1-29-d01)、[V1.29-D02](../versions/v1.29/decisions.md#v1-29-d02)、[V1.29-D05](../versions/v1.29/decisions.md#v1-29-d05)、[V1.29-D06](../versions/v1.29/decisions.md#v1-29-d06)及[V1.37-D03](../versions/v1.37/decisions.md#v1-37-d03)。

## Windows Web 凭据可用性

- 当前行为：[Host Web v4](../contracts/host-web-v4.md#windows-web-凭据可用性)、[Windows Private Storage v2](../contracts/windows-private-storage-v2.md#windows-web-credential-exception)。
- 目录信任与额外加固不阻断的取舍：[V1.72-D34](../versions/v1.72/decisions.md#v1-72-d34)。

## Mission

- 稳定身份与原子入队的理由：[V1.72-D18](../versions/v1.72/decisions.md#v1-72-d18)。

- 当前规范：[Mission 架构](../architecture/missions.md)、[Mission v12](../contracts/mission-v12.md)、[使命板 UI](../ui/components/mission-board.md)、[ContextManifest v32](../contracts/context-manifest-evidence-v32.md)及 [`CONTEXT.md`](../../CONTEXT.md)。
- 复用 Thread、preparing 才创建持久工作区、固定基准与无模型业务版本的理由：[V1.59-D11](../versions/v1.59/decisions.md#v1-59-d11)；稳定公开编号、无历史正文与 accepted 投递水位的理由：[V1.59-D12](../versions/v1.59/decisions.md#v1-59-d12)；附件原路径读取的初始理由：[V1.59-D13](../versions/v1.59/decisions.md#v1-59-d13)；删除默认保留与最小双检查点的原始理由：[V1.59-D14](../versions/v1.59/decisions.md#v1-59-d14)；内部 ID 贯通 Agent/模型、UI 展示编号、全局发现和当前 Mission 写入边界的理由：[V1.61-D01](../versions/v1.61/decisions.md#v1-61-d01)；状态操作与消息发布解耦的当前理由：[V1.62-D01](../versions/v1.62/decisions.md#v1-62-d01)；持久清理意图、后台执行与先删使命的当前理由：[V1.62-D02](../versions/v1.62/decisions.md#v1-62-d02)；状态列独立纵向滚动与拖拽边缘滚动的理由：[V1.62-D03](../versions/v1.62/decisions.md#v1-62-d03)；受管分支与实时 checkout 分离、分支不作为执行门禁的理由：[V1.62-D04](../versions/v1.62/decisions.md#v1-62-d04)。

## Single Chat

- 当前规范：[Single Chat Architecture](../architecture/single-chat.md)、[Single Chat v9](../contracts/single-chat-v9.md)、[AgentRun Recovery](../architecture/agent-run-recovery.md)和[Thread 内单聊 UI](../ui/components/conversation-workspace.md#thread-内单聊)。
- 复用现有执行体系、固定私有路由与封闭 Built-in policy 的理由：[V1.50-D01](../versions/v1.50/decisions.md#v1-50-d01)。
- 重启取消当前回复、显式结束和无 successor cleanup fence 的理由：[V1.50-D02](../versions/v1.50/decisions.md#v1-50-d02)。
- 复用公共弱持久 Source Ref、不维护 Single Chat 附件内容仓库的理由：[V1.50-D03](../versions/v1.50/decisions.md#v1-50-d03)；Run 前宿主重检后原路径投影的当前理由：[V1.58-D06](../versions/v1.58/decisions.md#v1-58-d06)。
- 运行中输入进入 Conversation-local FIFO、失效队首阻塞并可修复的理由：[V1.50-D04](../versions/v1.50/decisions.md#v1-50-d04)。
- policy version 2 只增加 Mission 全局读取并冻结 version 1 历史 allowlist 的理由：[V1.61-D02](../versions/v1.61/decisions.md#v1-61-d02)。

## Runtime execution 与 Security

- Codex 普通新建、恢复与完整健康检查的账号读取边界见 [Runtime Launch v100](../contracts/runtime-launch-and-verification-v100.md#codex-正式运行与完整健康检查)。
- 当前规范：[Runtime 基础不变量](../architecture/foundational-invariants.md#runtime-catalog-installation)、[Runtime Catalog](../architecture/runtime-catalog-boundaries.md)、[AgentRun Recovery](../architecture/agent-run-recovery.md)、[Network Interruption Recovery v2](../contracts/network-interruption-recovery-v2.md)、[Planned Shutdown](../architecture/planned-shutdown.md)、[Planned Shutdown v8](../contracts/planned-shutdown-v8.md)、[Thread Published Attachment View](../architecture/camp-published-attachment-view.md)、[Windows Platform](../architecture/windows-desktop-platform.md)、[ACP Client Terminal v3](../contracts/acp-client-terminal-v3.md)、[Runtime Launch and Verification v71](../contracts/runtime-launch-and-verification-v71.md)、[Runtime Platform Admission v2](../contracts/runtime-platform-admission-v2.md)和[Managed Runtime Process v2](../contracts/managed-runtime-process-v2.md)。
- Claude Code `--print` 的原生双向控制、请求与工具 ID 绑定及审批回填理由：[V1.72-D06](../versions/v1.72/decisions.md#v1-72-d06)；当前边界见[Runtime Launch v71](../contracts/runtime-launch-and-verification-v71.md)和[Built-in Tool Runtime](../architecture/builtin-tool-runtime.md#claude-code-权限审批回调)。
- Windows 以本次 Job 的当前活跃数归零解除后继执行门禁、将可信原生终态与清理分别结算的理由：[V1.72-D20](../versions/v1.72/decisions.md#v1-72-d20)；当前边界见[Managed Runtime Process v2](../contracts/managed-runtime-process-v2.md#4-ownership-and-termination)、[Windows Platform](../architecture/windows-desktop-platform.md#3-managed-processes-and-shutdown)及[Thread 会话工作区](../ui/components/conversation-workspace.md#public-thread-当前边界)。
- 同一 Core generation 内采用固定退避、只有明确未接收的 ACP 输入才由 Rovai 接管，并让 native retry 与 Rovai 保持单一 owner 的理由：[V1.53-D04](../versions/v1.53/decisions.md#v1-53-d04)。
- Runtime 安装缺失只进入 Availability、optional subsystem 只覆盖 Adapter 自有初始化的当前边界与理由：
  [V1.53-D07](../versions/v1.53/decisions.md#v1-53-d07)。
- 当前 Cursor identity、同名 `agent` 碰撞与未准入策略的理由：[V1.26-D01](../versions/v1.26/decisions.md#v1-26-d01)。
- 当前 Kimi 官方 Provider 配置理由：[V1.72-D32](../versions/v1.72/decisions.md#v1-72-d32)；历史私有 env 隔离理由：[V1.27-D01](../versions/v1.27/decisions.md#v1-27-d01)；Built-in fixture 修正与 macOS arm64 准入理由：[V1.27-D03](../versions/v1.27/decisions.md#v1-27-d03)；warm Host、External MCP 与 async catalog 边界理由：[V1.27-D04](../versions/v1.27/decisions.md#v1-27-d04)；Kimi 原生完成帧的初始 idle ACP 准入理由：[V1.27-D05](../versions/v1.27/decisions.md#v1-27-d05)；正式 AgentRun 继承用户原生 Home、Probe 独立隔离的理由：[V1.27-D06](../versions/v1.27/decisions.md#v1-27-d06)；Active Prompt lifecycle correlation 与 blocked 保留 pending 的当前理由：[V1.27-D07](../versions/v1.27/decisions.md#v1-27-d07)；macOS x64 独立平台验收后的准入理由：[V1.27-D09](../versions/v1.27/decisions.md#v1-27-d09)；ACP error/activity 输入确认与防重放理由：[V1.27-D10](../versions/v1.27/decisions.md#v1-27-d10)；AgentRun 审计时间与预算时间分域理由：[V1.27-D11](../versions/v1.27/decisions.md#v1-27-d11)；Runtime-specific ACP Client Terminal policy 与通用本地 Bridge 的理由：[V1.27-D12](../versions/v1.27/decisions.md#v1-27-d12)。
- 当前 Grok 官方 config/Home/auth 边界理由：[V1.28-D01](../versions/v1.28/decisions.md#v1-28-d01)；Kimi/Grok generic ACP agent-text 与逐平台准入理由：[V1.28-D02](../versions/v1.28/decisions.md#v1-28-d02)；External MCP 私有 Plugin 追加理由：[V1.28-D03](../versions/v1.28/decisions.md#v1-28-d03)；历史 load-only 取舍：[V1.28-D04](../versions/v1.28/decisions.md#v1-28-d04)；Grok native rules 与 structured compaction redelivery 理由：[V1.28-D05](../versions/v1.28/decisions.md#v1-28-d05)；`>= 1.0.0` 与标准 ACP resume clean break 理由：[V1.28-D06](../versions/v1.28/decisions.md#v1-28-d06)。
- 当前 macOS Runtime Files 稳定卷 identity 与 schema-1 私有根 rekey 理由：[V1.28-D07](../versions/v1.28/decisions.md#v1-28-d07)。
- 当前 Pi 独立 JSONL optional subsystem 与资格分离理由：[V1.39-D01](../versions/v1.39/decisions.md#v1-39-d01)，其中
  “缺安装即 subsystem degraded”的旧后果已由 [V1.53-D07](../versions/v1.53/decisions.md#v1-53-d07)局部替代；
  串行多 Session Resident Host、exact resume 与 locator 隐私理由：[V1.39-D02](../versions/v1.39/decisions.md#v1-39-d02)；历史三平台 Preview 与 disclosure 理由：[V1.39-D06](../versions/v1.39/decisions.md#v1-39-d06)，当前三平台独立 evidence 晋升与移除实验性披露理由：[V1.49-D02](../versions/v1.49/decisions.md#v1-49-d02)；ACP derived child 最终请求上下文解析理由：[V1.39-D08](../versions/v1.39/decisions.md#v1-39-d08)；Pi External MCP Unsupported、Assignment 静默保留与 bridge 删除理由：[V1.39-D09](../versions/v1.39/decisions.md#v1-39-d09)；Pi 原生能力的初始理由：[V1.39-D10](../versions/v1.39/decisions.md#v1-39-d10)。单一原生启动、普通 Prompt、结构化图片与精确 resume 分类理由见 [V1.44-D01](../versions/v1.44/decisions.md#v1-44-d01)；公共 Fleet 锁外并发启动与 Starting fencing 理由见 [V1.44-D02](../versions/v1.44/decisions.md#v1-44-d02)；Fleet-owned Startup/Stop operation 与锁外 reap 理由见 [V1.45-D04](../versions/v1.45/decisions.md#v1-45-d04)。v35 的 Receipt/Approval 条款现为历史；当前 `--approve` project trust、v7 薄扩展、原生 Tool、无 active Receipt 与 `agent_start` admission 理由见 [V1.48-D01](../versions/v1.48/decisions.md#v1-48-d01)。
- 当前 Published Attachment View startup rebuild failure 的 Thread-local fail-closed 边界理由：[V1.28-D08](../versions/v1.28/decisions.md#v1-28-d08)。
- 当前零附件 Thread 的空集 controlled rebuild completion 与 root receipt 更新理由：[V1.28-D09](../versions/v1.28/decisions.md#v1-28-d09)。
- 当前已成功发布附件的当前可读性局部降级、Thread 继续运行与自动恢复理由：[V1.28-D10](../versions/v1.28/decisions.md#v1-28-d10)。
- 当前 Windows Runtime PATH hydration、entrypoint closed set 与 command-shim identity 理由：[V1.28-D11](../versions/v1.28/decisions.md#v1-28-d11)。
- 当前 ACP Client FS/Terminal 无第二层文件或 Shell 授权、无 execution-root containment，以及自动模式
  permission compatibility allow 的理由：[V1.29-D11](../versions/v1.29/decisions.md#v1-29-d11)。
- 当前退出即取消全部 AgentRun、关闭准入后快速结算与 400ms 冷启动反馈理由：[V1.29-D07](../versions/v1.29/decisions.md#v1-29-d07)。
- 退出前持久保存 public Composer Draft 的旧理由见 [V1.49-D01](../versions/v1.49/decisions.md#v1-49-d01)；该 public-Thread 部分已由 [V1.60-D03](../versions/v1.60/decisions.md#v1-60-d03) 的 Renderer-local clean break 替代。
- 理由来源：[v0.16](../versions/v0.16/decisions.md)、[v0.17](../versions/v0.17/decisions.md)、[v0.19](../versions/v0.19/decisions.md)、[v0.20](../versions/v0.20/decisions.md)、[v0.58](../versions/v0.58/decisions.md)、[v0.64](../versions/v0.64/decisions.md)、[v0.66](../versions/v0.66/decisions.md)、[v1.01](../versions/v1.01/decisions.md)、[v1.03](../versions/v1.03/decisions.md)、[v1.04](../versions/v1.04/decisions.md)、[v1.05](../versions/v1.05/decisions.md)、[v1.11](../versions/v1.11/decisions.md)、[v1.12](../versions/v1.12/decisions.md)、[v1.13](../versions/v1.13/decisions.md)、[V1.15-D04](../versions/v1.15/decisions.md#v1-15-d04)、[V1.15-D06](../versions/v1.15/decisions.md#v1-15-d06)、[V1.17-D02](../versions/v1.17/decisions.md#v1-17-d02)、[V1.19-D01](../versions/v1.19/decisions.md#v1-19-d01)、[V1.20-D02](../versions/v1.20/decisions.md#v1-20-d02)、[V1.21-D03](../versions/v1.21/decisions.md#v1-21-d03)、[V1.22-D01](../versions/v1.22/decisions.md#v1-22-d01)、[V1.24-D01](../versions/v1.24/decisions.md#v1-24-d01)。

## Session、Context 与 Bootstrap

- claim 快照与完整预算使用 [Profile 15/16](../contracts/context-delivery-profile-v15.md) 和 [Manifest v45](../contracts/context-manifest-evidence-v45.md)。取舍见 [V1.72-D41](../versions/v1.72/decisions.md#v1-72-d41)。

- 当前上下文规则见 [Context 基础不变量](../architecture/foundational-invariants.md#context-session-bootstrap)、[Native Session Bootstrap Redelivery](../architecture/native-session-bootstrap-redelivery.md)、[Skills 来源与链接](../architecture/skills.md)、[Run Facts v11](../contracts/run-facts-v11.md) 和 [Skills Rebuild v2](../contracts/skills-rebuild-v2.md)。投影技术字段清理理由见 [V1.67-D01](../versions/v1.67/decisions.md#v1-67-d01)，公开历史按需读取理由见 [V1.68-D01](../versions/v1.68/decisions.md#v1-68-d01)。
- 理由来源：[v0.21](../versions/v0.21/decisions.md)、[v0.35](../versions/v0.35/decisions.md)、[v0.44](../versions/v0.44/decisions.md)、[v0.48](../versions/v0.48/decisions.md)、[v0.50](../versions/v0.50/decisions.md)、[v0.52](../versions/v0.52/decisions.md)、[v0.54](../versions/v0.54/decisions.md)、[v0.89](../versions/v0.89/decisions.md)、[v0.90](../versions/v0.90/decisions.md)、[v0.94](../versions/v0.94/decisions.md)、[v0.98](../versions/v0.98/decisions.md)、[v1.07](../versions/v1.07/decisions.md)、[V1.15-D03](../versions/v1.15/decisions.md#v1-15-d03)、[V1.15-D04](../versions/v1.15/decisions.md#v1-15-d04)、[V1.15-D06](../versions/v1.15/decisions.md#v1-15-d06)、[V1.28-D05](../versions/v1.28/decisions.md#v1-28-d05)。
- Pi managed system prompt 与 `native_system_prompt_preserved` 的初始理由见 [V1.39-D03](../versions/v1.39/decisions.md#v1-39-d03)、[V1.39-D10](../versions/v1.39/decisions.md#v1-39-d10)及已确认的[模型上下文 revision 3](../versions/v1.39/model-context-change-pi-managed-system-prompt.md)；其中 Receipt 准入已由 [V1.48-D01](../versions/v1.48/decisions.md#v1-48-d01) 退役。普通 Prompt 不解释 Slash、图片走独立结构化通道的当前边界见[模型上下文 revision 1](../versions/v1.44/model-context-change-pi-native-prompt.md)。

## Memory

- 当前规范：[Memory 基础不变量](../architecture/foundational-invariants.md#memory-lifecycle)、[Online Memory Capture](../architecture/online-memory-capture.md)、[Memory Capture v3](../contracts/memory-capture-v3.md)、[Memory Capability v1](../contracts/memory-capability-v1.md)。
- 理由来源：[v0.10](../versions/v0.10/decisions.md)、[v0.21](../versions/v0.21/decisions.md)、[v0.73](../versions/v0.73/decisions.md)、[v0.78](../versions/v0.78/decisions.md)。

## Skills、MCP 与 Built-ins

当前 Skills 来源与模型冻结的取舍见 [V1.70-D01](../versions/v1.70/decisions.md#v1-70-d01) 和 [V1.70-D02](../versions/v1.70/decisions.md#v1-70-d02)；旧项目入口改为显式清理的理由见 [V1.70-D03](../versions/v1.70/decisions.md#v1-70-d03)，Windows 固定官方名称和无 observation 副本的准入见 [V1.70-D04](../versions/v1.70/decisions.md#v1-70-d04)与[V1.70-D05](../versions/v1.70/decisions.md#v1-70-d05)。旧 Library/项目投递仅作为历史恢复与用户显式处理的证据。

- 当前规范：[Skill/MCP 基础不变量](../architecture/foundational-invariants.md#skills-builtin-transport)、[Built-in Tool Runtime](../architecture/builtin-tool-runtime.md)、[Skills 架构](../architecture/skills.md)、[Skills Rebuild v2](../contracts/skills-rebuild-v2.md)、[Diagnostics Center v2](../contracts/diagnostics-center-v2.md)、[Built-in Tool Transport v32](../contracts/builtin-tool-transport-v32.md)、[Windows Skill Projection v2](../contracts/windows-skill-projection-v2.md)、[Skill Content Preview v1](../contracts/skill-content-preview-v1.md)和[Capability settings](../ui/components/capability-settings.md)。
- 理由来源：[v0.06](../versions/v0.06/decisions.md)、[v0.09](../versions/v0.09/decisions.md)、[v0.31](../versions/v0.31/decisions.md)、[v0.37](../versions/v0.37/decisions.md)、[v0.42](../versions/v0.42/decisions.md)、[v0.43](../versions/v0.43/decisions.md)、[v0.58](../versions/v0.58/decisions.md)、[v0.67](../versions/v0.67/decisions.md)、[v0.82](../versions/v0.82/decisions.md)、[v0.85](../versions/v0.85/decisions.md)、[v0.91](../versions/v0.91/decisions.md)、[v0.92](../versions/v0.92/decisions.md)、[v0.93](../versions/v0.93/decisions.md)、[v1.05](../versions/v1.05/decisions.md)、[v1.07](../versions/v1.07/decisions.md)、[v1.14](../versions/v1.14/decisions.md)、[V1.17-D02](../versions/v1.17/decisions.md#v1-17-d02)、[V1.19-D01](../versions/v1.19/decisions.md#v1-19-d01)、[V1.19-D02](../versions/v1.19/decisions.md#v1-19-d02)、[V1.21-D01](../versions/v1.21/decisions.md#v1-21-d01)、[V1.27-D04](../versions/v1.27/decisions.md#v1-27-d04)、[V1.28-D03](../versions/v1.28/decisions.md#v1-28-d03)。
- Pi `.pi/skills` 只由原生 ResourceLoader 发现、Rovai 不追加路径或验证 catalog 的理由：[V1.44-D01](../versions/v1.44/decisions.md#v1-44-d01)；当前 Pi External MCP Unsupported 与旧 bridge clean removal 理由：[V1.39-D09](../versions/v1.39/decisions.md#v1-39-d09)。

## User Automation 与 Diagnostic Trial

- 当前 CLI 防误调用与移除 macOS Runtime 外层沙箱理由：[V1.58-D05](../versions/v1.58/decisions.md#v1-58-d05)，替代 V1.21-D03 的 OS denial 选择；进程合同见 [Managed Runtime Process v2](../contracts/managed-runtime-process-v2.md)。
- 当前规范：[User Automation 不变量](../architecture/foundational-invariants.md#user-automation-trial)、[Workspace 与动态 Git 不变量](../architecture/foundational-invariants.md#camp-workspace)、[User Automation Architecture](../architecture/user-automation.md)和[User Automation v5](../contracts/user-automation-v5.md)。
- 理由来源：[V1.21-D01](../versions/v1.21/decisions.md#v1-21-d01)、[V1.21-D02](../versions/v1.21/decisions.md#v1-21-d02)、[V1.21-D03](../versions/v1.21/decisions.md#v1-21-d03)、[V1.21-D04](../versions/v1.21/decisions.md#v1-21-d04)及[V1.53-D05](../versions/v1.53/decisions.md#v1-53-d05)。

## Scheduled Automation

- 当前规范：[Scheduled Automation 不变量](../architecture/foundational-invariants.md#scheduled-automation)、[Scheduled Automation Architecture](../architecture/scheduled-automation.md)、[Scheduled Automation v5](../contracts/scheduled-automation-v5.md)、[Automation 工作区](../ui/components/automation-workspace.md)和[Built-in Tool Transport v32](../contracts/builtin-tool-transport-v32.md)。
- 原子领取、新 Thread 派发与不可恢复重派发的理由：[V1.54-D01](../versions/v1.54/decisions.md#v1-54-d01)；执行和渠道通知分离的理由：[V1.54-D02](../versions/v1.54/decisions.md#v1-54-d02)。

## Evidence、Runtime Activity 与 Usage

- 业务与辅助收尾边界：[统一 Rust Host](../architecture/unified-rust-host.md#组件和唯一权威)、[Usage v12](../contracts/runtime-usage-monitoring-v12.md)；理由：[V1.72-D36](../versions/v1.72/decisions.md#v1-72-d36)。
- 当前规范：[Evidence/Activity 基础不变量](../architecture/foundational-invariants.md#evidence-canonical-activity)、[Runtime File Change Observation](../architecture/runtime-file-change-observation.md)、[Runtime File Change Observation v10](../contracts/runtime-file-change-observation-v10.md)、[Run Process Detail Surface v62](../contracts/run-process-detail-surface-v62.md)、[Runtime Monitoring](../architecture/runtime-monitoring.md)、[Runtime Usage Monitoring v12](../contracts/runtime-usage-monitoring-v12.md)、[Runtime Execution Metrics v8](../contracts/runtime-execution-metrics-v8.md)、[Runtime Activity Registry](../runtime-activity/registry.md)。生命周期、Blob 与文件投影理由分别见 [V1.64-D01](../versions/v1.64/decisions.md#v1-64-d01)、[V1.64-D02](../versions/v1.64/decisions.md#v1-64-d02)与 [V1.64-D03](../versions/v1.64/decisions.md#v1-64-d03)；补丁片段的来源区别见 [V1.72-D24](../versions/v1.72/decisions.md#v1-72-d24)；普通输出永久有界理由见 [V1.66-D01](../versions/v1.66/decisions.md#v1-66-d01)。 Shell 原生用途说明理由见 [V1.72-D98](../versions/v1.72/decisions.md#v1-72-d98)。
- Pi 成功 edit 的 path-bound 原生 patch、activity-v4 cutover、Migration 147 与历史 classifier 冻结理由：[V1.55-D02](../versions/v1.55/decisions.md#v1-55-d02)。
- 理由来源：[v0.17](../versions/v0.17/decisions.md)、[v0.41](../versions/v0.41/decisions.md)、[v0.96](../versions/v0.96/decisions.md)、[v0.99](../versions/v0.99/decisions.md)、[V1.28-D12](../versions/v1.28/decisions.md#v1-28-d12)、[V1.29-D08](../versions/v1.29/decisions.md#v1-29-d08)、[V1.29-D09](../versions/v1.29/decisions.md#v1-29-d09)、[V1.29-D14](../versions/v1.29/decisions.md#v1-29-d14)。
- Pi terminal assistant model-call Usage、原生 Action lifecycle 与 `agent_start` admission 的当前字段边界由 [Runtime Launch v71](../contracts/runtime-launch-and-verification-v71.md)继承并收敛，接入理由见 [V1.39-D01](../versions/v1.39/decisions.md#v1-39-d01)和[V1.48-D01](../versions/v1.48/decisions.md#v1-48-d01)。

## Qualification 与 Benchmark

- 当前规范：[Qualification/Benchmark 基础不变量](../architecture/foundational-invariants.md#qualification-evidence)、[Benchmark Protocol](../architecture/benchmark-protocol.md)、[Benchmark Protocol v3](../contracts/benchmark-protocol-v3.md)、[Semantic Judge Views v1](../contracts/semantic-judge-views-v1.md)、[Tool Interaction Measurement v2](../contracts/tool-interaction-measurement-v2.md)、[Paired Collaboration Experiment v1](../contracts/paired-collaboration-experiment-v1.md)。
- 理由来源：[v0.31](../versions/v0.31/decisions.md)、[v0.34](../versions/v0.34/decisions.md)、[v0.36](../versions/v0.36/decisions.md)、[v0.53](../versions/v0.53/decisions.md)、[v0.55](../versions/v0.55/decisions.md)、[v0.68](../versions/v0.68/decisions.md)。

## Product 与 Renderer

- 当前规范：[产品/Renderer 基础不变量](../architecture/foundational-invariants.md#product-execution-surface)、[Availability-first Runtime](../architecture/availability-first-runtime.md)、[Bootstrap Shell](../ui/components/bootstrap-shell.md)、[Desktop Navigation Refresh](../architecture/desktop-navigation-refresh.md)、[UI 规范](../ui/README.md)、[Thread 会话工作区](../ui/components/conversation-workspace.md)、[Run Process Detail Surface v62](../contracts/run-process-detail-surface-v62.md)、[Desktop App Updates](../architecture/desktop-app-updates.md)和[App Update v8](../contracts/app-update-v8.md)。
- 理由来源：[v0.11](../versions/v0.11/decisions.md)、[v0.24](../versions/v0.24/decisions.md)、[v0.55](../versions/v0.55/decisions.md)、[v0.58](../versions/v0.58/decisions.md)、[v0.84](../versions/v0.84/decisions.md)、[v1.12](../versions/v1.12/decisions.md)、[v1.13](../versions/v1.13/decisions.md)、[V1.15-D01](../versions/v1.15/decisions.md#v1-15-d01)、[V1.15-D02](../versions/v1.15/decisions.md#v1-15-d02)、[V1.15-D05](../versions/v1.15/decisions.md#v1-15-d05)、[V1.18-D01](../versions/v1.18/decisions.md#v1-18-d01)、[V1.20-D02](../versions/v1.20/decisions.md#v1-20-d02)、[V1.28-D12](../versions/v1.28/decisions.md#v1-28-d12)、[V1.28-D13](../versions/v1.28/decisions.md#v1-28-d13)、[V1.29-D10](../versions/v1.29/decisions.md#v1-29-d10)、[V1.29-D12](../versions/v1.29/decisions.md#v1-29-d12)、[V1.29-D14](../versions/v1.29/decisions.md#v1-29-d14)、[V1.31-D01](../versions/v1.31/decisions.md#v1-31-d01)、[V1.31-D04](../versions/v1.31/decisions.md#v1-31-d04)、[V1.41-D01](../versions/v1.41/decisions.md#v1-41-d01)。

## 文档治理

- 当前规范：[版本决策治理](README.md)、[文档导航](../README.md)、[版本生命周期](../versions/README.md)。
- 当前决定：[V1.11-D01：当前权威收敛与数字 ADR clean break](../versions/v1.11/decisions.md#v1-11-d01)、[V1.11-D02：局部替代归一与一次性迁移条款退役](../versions/v1.11/decisions.md#v1-11-d02)。

## 外部附件 CLI 入口

- 当前规范：[Camp Attachment v13](../contracts/camp-attachment-v13.md)、[Camp Message Send v23](../contracts/camp-message-send-v23.md)、[Built-in Tool Transport v32](../contracts/builtin-tool-transport-v32.md)及[附件架构](../architecture/camp-published-attachment-view.md)。新增 Agent 文件统一原路径登记；旧 snapshot 仅服务历史记录读取。
- 主要理由：[V1.32-D01](../versions/v1.32/decisions.md#v1-32-d01)：由 CLI 以 Runtime 权限适配外部路径，该历史选择由 V1.59-D08 的原路径引用决定替代。

## Thread 连续消息

- 当前规范：[Camp Composer Draft v21](../contracts/camp-composer-draft-v22.md)与[Public Thread Composer 架构](../architecture/camp-composer-draft.md)。旧 Core Pending/Draft/恢复合同仅解释历史；clean break 理由见 [V1.60-D03](../versions/v1.60/decisions.md#v1-60-d03)，本机恢复理由见 [V1.60-D08](../versions/v1.60/decisions.md#v1-60-d08)。
- 队外 Mention 的发送前邀请、逐人结果与非原子恢复：[Public Thread Composer](../architecture/camp-composer-draft.md#发送)、[结构化 Mention](../ui/components/structured-mentions.md#member-typeahead)；理由见 [V1.72-D05](../versions/v1.72/decisions.md#v1-72-d05)。 Pending 首条原子邀请由 [Pending v5](../contracts/pending-camp-activation-v5.md)与[Send v26](../contracts/camp-message-send-v26.md)拥有，理由见 [V1.72-D17](../versions/v1.72/decisions.md#v1-72-d17)。

- [V1.56-D01](../versions/v1.56/decisions.md#v1-56-d01)：选文快照独立于 Reply 与派发。

- 长粘贴生成文件的 Thread 归属与单向发送保护：[Composer Draft v20](../contracts/camp-composer-draft-v22.md)、[Public Composer](../architecture/camp-composer-draft.md#长粘贴生成文件)；取舍见 [V1.72-D53](../versions/v1.72/decisions.md#v1-72-d53)。

## 取消事务与 Runtime 清理

- 当前规范：[Cancellation Settlement v2](../contracts/cancellation-settlement-v2.md)、[Accepted Input Recovery v9](../contracts/accepted-input-recovery-v9.md)、[Camp Membership v4](../contracts/camp-membership-v4.md)、[Channel Storage v3](../contracts/channel-storage-v3.md)和[Runtime 恢复与关闭](../architecture/foundational-invariants.md#runtime-recovery-shutdown)。
- 理由：[V1.37-D02](../versions/v1.37/decisions.md#v1-37-d02)。


## 官方 ZCode 接入

- 当前规范：[Runtime Catalog](../architecture/runtime-catalog-boundaries.md#官方-zcode-当前边界)、[Runtime Launch v71](../contracts/runtime-launch-and-verification-v71.md)、[Runtime Platform Admission v2](../contracts/runtime-platform-admission-v2.md)、[File Change v10](../contracts/runtime-file-change-observation-v10.md)。
- 理由：[V1.57-D01](../versions/v1.57/decisions.md#v1-57-d01)、[V1.57-D02](../versions/v1.57/decisions.md#v1-57-d02)。

## 双轨执行评测

- 当前规范：[双轨执行评测](../architecture/execution-evaluation.md)、[Execution Evaluation v14](../contracts/execution-evaluation-v14.md)、[User Automation v5](../contracts/user-automation-v5.md)与[操作指南](../development/evaluation.md)。
- 理由来源：[V1.58-D01](../versions/v1.58/decisions.md#v1-58-d01)。

## 统一 Host 与 Web

- 当前规范：[统一 Rust Host](../architecture/unified-rust-host.md)、[原生 Server 数据与分发](../architecture/unified-rust-host.md#原生-server-数据与分发)、[Host Lifecycle v2](../contracts/host-lifecycle-v2.md)、[Host Web v10](../contracts/host-web-v11.md)与[Server 开发预览](../development/server-preview.md)。Task 旧 payload reconciliation clean break 理由见 [V1.63-D02](../versions/v1.63/decisions.md#v1-63-d02)。
- 浏览器文件传输：[Host Web v10](../contracts/host-web-v11.md)、[统一 Host 用户文件](../architecture/unified-rust-host.md#草稿与用户文件)；采用独立短期能力、准入后直接流式发送与浏览器下载管理器的取舍见 [V1.72-D52](../versions/v1.72/decisions.md#v1-72-d52)。
- 理由来源：[V1.59-D01](../versions/v1.59/decisions.md#v1-59-d01)、[V1.59-D02](../versions/v1.59/decisions.md#v1-59-d02)。

- 新对话默认队伍归属：[Host Web v2](../contracts/host-web-v2.md#shared-creation-preferences)、[Thread Activation](../architecture/camp-activation-lifecycle.md#component-authority)；理由见 [V1.59-D03](../versions/v1.59/decisions.md#v1-59-d03)。
- Web HTML 附件预览：[统一 Host 的用户文件](../architecture/unified-rust-host.md#草稿与用户文件)、[Host Web v2](../contracts/host-web-v2.md)、[文件查看器](../ui/components/file-preview.md)；可信同来源与原生存储取舍见 [V1.59-D09](../versions/v1.59/decisions.md#v1-59-d09)，初始方案见 [V1.59-D04](../versions/v1.59/decisions.md#v1-59-d04)。

- 长期登录与普通 Session 续期：[Host Web v2](../contracts/host-web-v2.md#session-lifetime-and-renewal)、[统一 Host 身份与控制面](../architecture/unified-rust-host.md#身份与控制面)；理由见 [V1.59-D05](../versions/v1.59/decisions.md#v1-59-d05)。

- 当前 Agent 附件原路径发布、默认输出与归属理由：[V1.59-D08](../versions/v1.59/decisions.md#v1-59-d08)。

- DeepSeek Harness ACP 接入：[Runtime Catalog Boundaries](../architecture/runtime-catalog-boundaries.md#deepseek-harness-acp)、[平台准入](../contracts/runtime-platform-admission-v2.md#deepseek-harness-增量准入)；理由：[V1.59-D10](../versions/v1.59/decisions.md#v1-59-d10)；Web 补充与原生迁移期间的 Patch 隔离见 [V1.72-D21](../versions/v1.72/decisions.md#v1-72-d21)。

当前侧栏范围读取、Thread 摘要与完整快照恢复的取舍见 [V1.72-D02](../versions/v1.72/decisions.md#v1-72-d02)；
当前权威为 [Desktop Navigation Refresh](../architecture/desktop-navigation-refresh.md) 与
[Navigation Read v1](../contracts/navigation-read-v1.md)。

## AI 创建队员

- 当前规范：[Member Creation Flow v1](../contracts/member-creation-flow-v1.md)、[Pending Camp Activation v5](../contracts/pending-camp-activation-v5.md)、[Thread Activation](../architecture/camp-activation-lifecycle.md#ai-队员创建)、[队员身份与图像](../ui/components/member-identity.md#添加队员与名册排序)。
- 独立静态回执及窗口内草稿的取舍：[V1.72-D09](../versions/v1.72/decisions.md#v1-72-d09)。

Command Code 的旧 headless `first_payload` 差异由 [V1.72-D22](../versions/v1.72/decisions.md#v1-72-d22) 记录；[完整 revision 4](../versions/v1.72/model-context-change-command-code.md)保留原确认，运行时范围由 [Runtime Catalog Boundaries](../architecture/runtime-catalog-boundaries.md#command-code-研究接入边界) 拥有。

Cline 的旧 macOS arm64 开发预览由 [V1.72-D23](../versions/v1.72/decisions.md#v1-72-d23) 记录；因 ACP 自动压缩缺口暂缓公开的理由见 [V1.72-D31](../versions/v1.72/decisions.md#v1-72-d31)。当前范围由 [Cline 实施边界](../architecture/runtime-catalog-boundaries.md#cline-实施边界)与 [Runtime Platform Admission v2](../contracts/runtime-platform-admission-v2.md)拥有。

Command Code 官方 ACP、System 门禁及此前的 macOS arm64 Preview 由 [V1.72-D25](../versions/v1.72/decisions.md#v1-72-d25)
记录；当前范围由 [Command Code ACP 边界](../architecture/runtime-catalog-boundaries.md#command-code-acp-实施边界)
及 [revision 5 输入说明](../versions/v1.72/model-context-change-command-code-acp.md)拥有。User 105 曾暂停公开，
保留 ACP 并删除 headless 实验代码；2026-10-25 macOS 两架构及 Windows x64 开放 Preview 的理由见
[V1.72-D60](../versions/v1.72/decisions.md#v1-72-d60)，当前准入见
[Runtime Platform Admission v2](../contracts/runtime-platform-admission-v2.md#8-command-code-macos-preview)。
Linux 目标机验收后的 Preview 开放与已接受非零退出差异见
[V1.72-D61](../versions/v1.72/decisions.md#v1-72-d61)及[当前准入](../contracts/runtime-platform-admission-v2.md#9-command-code-linux-preview)。


macOS ACP detached 后代与 Core 重启回收当前规范见
[Managed Runtime Process v2](../contracts/managed-runtime-process-v2.md#macos-acp-descendants)，
内核身份、私有 ledger 和不增加常驻代理的取舍见 [V1.72-D26](../versions/v1.72/decisions.md#v1-72-d26)。

Runtime 基础 PATH 采集与主动检查刷新当前规范见 [Runtime Launch v74](../contracts/runtime-launch-and-verification-v74.md)
及 [Runtime Catalog Boundaries](../architecture/runtime-catalog-boundaries.md#安装发现与真实-host-验证)；这是既有发现流程的局部修复，无新增 Version Decision。

Command 原生 HOME、官方 Mod、ACP MCP 与 Binding 身份复用的当前取舍见 [V1.72-D59](../versions/v1.72/decisions.md#v1-72-d59)，字段合同见 [Runtime Launch and Verification v72](../contracts/runtime-launch-and-verification-v72.md)。

Cline 正常 System Rule 与此前 Command 原生 MCP 文件方案由 [V1.72-D27](../versions/v1.72/decisions.md#v1-72-d27)记录；当前交付边界由 [Runtime Catalog Boundaries](../architecture/runtime-catalog-boundaries.md)及 [Cline System 输入说明](../versions/v1.72/model-context-change-cline-system.md)拥有。


Cline 唯一官方 ACP 与 Native Hub 退役见 [V1.72-D30](../versions/v1.72/decisions.md#v1-72-d30)；
当前权威为 [Cline 实施边界](../architecture/runtime-catalog-boundaries.md#cline-实施边界)、
[Runtime Launch v54](../contracts/runtime-launch-and-verification-v54.md#cline-official-acp)与
[ACP 输入说明](../versions/v1.72/model-context-change-cline-acp.md)。D25/D26 保存此前方案理由，不能作为当前后端。

- 安装发现与真实 Host 验证的解耦理由：[V1.72-D12](../versions/v1.72/decisions.md#v1-72-d12)；当前规范：[Runtime Launch v71](../contracts/runtime-launch-and-verification-v71.md)。

自定义 API 编辑按 User 要求退出，当前边界见 [Runtime Launch v71](../contracts/runtime-launch-and-verification-v71.md)；已退出编辑器的历史取舍见 [V1.72-D14](../versions/v1.72/decisions.md#v1-72-d14)，保存切换及移除运行覆盖的取舍见 [V1.72-D15](../versions/v1.72/decisions.md#v1-72-d15)。

## 用户主动继续执行

- 当前规范：[AgentRun Continuation v5](../contracts/agent-run-continuation-v5.md)、[Camp Message Send v25](../contracts/camp-message-send-v25.md)、[AgentRun Recovery](../architecture/agent-run-recovery.md)、[Run Process Detail Surface v62](../contracts/run-process-detail-surface-v62.md)。
- 公开会话回执与执行状态的分工见 [V1.72-D93](../versions/v1.72/decisions.md#v1-72-d93)。
- 理由：[V1.72-D16](../versions/v1.72/decisions.md#v1-72-d16)：新授权接入唯一 lane，原业务输入复用与旧投递不重放分开，允许同一来源多次独立执行。

Cline 认证交还原生、撤销 D25 后续的专属认证独占与强制 cold：
[V1.72-D29](../versions/v1.72/decisions.md#v1-72-d29)，当前合同为
[Runtime Launch v54](../contracts/runtime-launch-and-verification-v54.md#cline-official-acp)。

队员环境的进程启动语义与快照退役：当前规范为 [Runtime Launch v71](../contracts/runtime-launch-and-verification-v71.md)
及[本机启动设置](../architecture/runtime-catalog-boundaries.md#本机启动设置)，取舍见
[V1.72-D35](../versions/v1.72/decisions.md#v1-72-d35)。

同类 CLI 优先恢复与 Adapter 证据限定降级：当前规范为 [Runtime Launch v71](../contracts/runtime-launch-and-verification-v71.md)
和 [Session continuity](../architecture/foundational-invariants.md#session-continuity-与-bootstrap)，取舍见
[V1.72-D37](../versions/v1.72/decisions.md#v1-72-d37)。
v62 移除原生会话重建提示和展示查询，保留恢复及审计行为。

- 执行记录保存与删除回收：[Execution Record Storage v3](../contracts/execution-record-storage-v3.md)；理由见 [V1.72-D43](../versions/v1.72/decisions.md#v1-72-d43)。

- 实时目录与独立正文边界：[Camp History v18](../contracts/camp-history-v18.md)；理由见 [V1.72-D44](../versions/v1.72/decisions.md#v1-72-d44)。

- 新操作与活动统一保存的理由见 [V1.72-D45](../versions/v1.72/decisions.md#v1-72-d45)，当前权威为 [Execution Record Storage v3](../contracts/execution-record-storage-v3.md)。
- 新操作预览预算与结果摘要分离的理由见 [V1.72-D46](../versions/v1.72/decisions.md#v1-72-d46)，当前权威为 [Execution Record Storage v3](../contracts/execution-record-storage-v3.md)。

- Steer 合并、版本资格与碰撞迁移：[Manifest v43/v44](../contracts/context-manifest-evidence-v44.md)、[Delivery v21](../contracts/message-delivery-v21.md)；理由见 [V1.72-D47](../versions/v1.72/decisions.md#v1-72-d47)。


MiniMax Code 的 ACP、Host 与精确恢复边界由[当前架构](../architecture/runtime-catalog-boundaries.md#minimax-code-acp-实施边界)
拥有；启动系统提示与开发 Preview 的取舍见 [V1.72-D50](../versions/v1.72/decisions.md#v1-72-d50)。

- 执行中断提醒（App 退出/确认执行丢失）：[Notification Episode v12](../contracts/notification-episode-v12.md)、[Current User Attention v10](../contracts/current-user-attention-v10.md)、[通知架构](../architecture/notification-episodes.md#执行中断提醒)；理由：[V1.72-D55](../versions/v1.72/decisions.md#v1-72-d55)。

环境 JSON 直接显示、标量转字符串与简化限制的理由：[V1.72-D56](../versions/v1.72/decisions.md#v1-72-d56)；
当前规范：[Runtime Launch v71](../contracts/runtime-launch-and-verification-v71.md)。

## Hermes 进程所有权

当前规范：[Hermes Runtime](../contracts/hermes-managed-runtime-v1.md)、
[Runtime Catalog](../architecture/runtime-catalog-boundaries.md#hermes-受管-acp)、
[内置工具运输](../contracts/builtin-tool-transport-v43.md)、[Managed Process](../contracts/managed-runtime-process-v2.md)。
原生 Home、共享 Gateway 与调用时活动 Run 的取舍见 [V1.72-D67](../versions/v1.72/decisions.md#v1-72-d67)。
Hermes 初始/真实更新的 user 层规则与取消压缩补发见 [R2](../versions/v1.72/model-context-change-hermes-first-input.md)
和 [补发边界](../architecture/native-session-bootstrap-redelivery.md#hermes-完成通知与下一普通输入)。
D62–D66 保留历史理由，其私有启动/补发/维护路径不再是当前规范。

轻量文件编辑当前规范：[File Preview v24](../contracts/file-preview-v24.md)、[编辑架构](../architecture/file-preview.md#轻量文本编辑)；取舍见 [V1.72-D71](../versions/v1.72/decisions.md#v1-72-d71)。

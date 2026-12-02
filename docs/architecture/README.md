---
document_type: architecture-index
authority: long-lived-architecture-routing
last_updated: 2026-12-01
---

# 长期系统架构

按变更涉及的组件选择专题。字段、错误与兼容版本查[合同索引](../contracts/README.md)，设计取舍查[决定导航](../decisions/CURRENT.md)，实施与验收查[版本索引](../versions/README.md)。

<!-- architecture-index:begin -->

## 系统与主机

| 专题 | 适用问题 |
| --- | --- |
| [系统图解](system-views.md) | 身份、协作、上下文、工具与单次 AgentRun 的生命周期 |
| [基础不变量](foundational-invariants.md) | 跨组件共享的权威、身份、事务与投影边界 |
| [统一 Rust Host](unified-rust-host.md) | Desktop、Server 与 Web 共用的运行层、身份、文件与数据根 |
| [启动与数据库可用性](availability-first-runtime.md) | Bootstrap、Core 准入、数据目录互斥、原位迁移与恢复 |
| [Windows Desktop](windows-desktop-platform.md) | 窗口、进程树、私有存储、安装与平台验证 |
| [首次使用](first-run-onboarding.md) | 首次安装判定、可恢复配置、队员创建与桌面引导 |
| [桌面更新](desktop-app-updates.md) | 检查、下载、安装及受控退出 |
| [诊断中心](diagnostics-center.md) | 只读诊断、显式修复、复检与导出 |

## 会话、成员与任务

| 专题 | 适用问题 |
| --- | --- |
| [Thread 身份](camp-identity.md) | ThreadId 的生成、持久化、路径与 Native Session 身份 |
| [Thread 创建与激活](camp-activation-lifecycle.md) | Pending 草稿、客户端 presence、首消息事务与一对一会话 |
| [成员关系](dynamic-camp-membership.md) | 入队、移出、成员代次、来源绑定与并发变更 |
| [Team 管理](team-management.md) | Thread/Mission 创建预设、默认队伍与启动指引 |
| [Mission](missions.md) | 独立业务状态、启动、访问、持久工作区与累计 Git Diff |
| [单聊](single-chat.md) | Thread 内的私有会话、独立路由、工具权限、FIFO 与结束 |
| [Thread 删除](camp-deletion.md) | 异步受理、写入门禁、清理交接与失败恢复 |

## 消息、附件与读取

| 专题 | 适用问题 |
| --- | --- |
| [公开消息与 Delivery](public-a2a-message-delivery.md) | 发布、按接收者排队、领取为多输入 Run、执行中插话与停止 |
| [公共 Composer](camp-composer-draft.md) | 本机草稿、发送、失败保留、长粘贴与附件归属 |
| [消息选文引用](message-quotes.md) | 选文快照、来源隔离与模型输入投影 |
| [Thread 打开与读取](camp-open-read-path.md) | 快速打开、增量刷新、分页、会话内定位与执行明细 |
| [桌面导航刷新](desktop-navigation-refresh.md) | 范围失效、侧栏读取、完整快照与窗口可见性 |
| [附件与原路径引用](camp-published-attachment-view.md) | 用户与 Agent 文件、默认输出、所有权与历史 Managed/View 恢复 |
| [文件预览](file-preview.md) | 预览来源、项目目录、编辑、授权与资源生命周期 |
| [Runtime 图片](runtime-images.md) | 图片观察、原生生图、公屏展示与显式文件交付 |

## Runtime、工具与上下文

| 专题 | 适用问题 |
| --- | --- |
| [Runtime 目录与准入](runtime-catalog-boundaries.md) | 四层权威、逐平台准入、机器发现、模型目录与失败投影 |
| [Runtime 宿主与交互](runtime-host-execution.md) | 环境继承、原生权限与问答、ACP 终端及队员 Fast |
| [共享 ACP 产品适配](runtime-acp-adapters.md) | Cline、Command Code、Cursor、Goose、Grok、Hermes、Kilo、Kimi、Qoder 与 TRAE 的启动及恢复 |
| [DSH 与 MiniMax](runtime-model-adapters.md) | 按目标模型读取参数、来源校验、会话锁、权限及证据 |
| [原生 CLI 与协议](runtime-native-adapters.md) | Antigravity、Claude、Codex、Pi 与 ZCode 的原生配置、输入、恢复和观测 |
| [AgentRun 恢复](agent-run-recovery.md) | 输入是否已接受、隔离证明、清理与精确停止 |
| [计划退出](planned-shutdown.md) | 停止接收工作、取消、监督与分层退出期限 |
| [内置工具运行时](builtin-tool-runtime.md) | Agent CLI、Core Router、Run 授权、外部 MCP 与结果运输 |
| [Bootstrap 补发](native-session-bootstrap-redelivery.md) | 原生上下文压缩观察、Session 补发、输入确认与水位 |
| [Skills 来源与投递](skills.md) | 工具箱、Harness 原生来源、消息选择、Run 冻结与旧投影清理 |
| [Memory](online-memory-capture.md) | 捕获、Scope、读写授权、Review、发布及遗忘 |

## 渠道、自动化与观测

| 专题 | 适用问题 |
| --- | --- |
| [飞书](feishu-channel.md) | 开发者会话、Bot、外部身份、入站聚合、执行卡与出站 |
| [Lark](lark-channel.md) | 独立 Provider 的 Host 身份、表族、可信域与租户准入 |
| [钉钉](dingtalk-channel.md) | Web Session、独立应用机器人、入站聚合、状态卡与文件交付 |
| [定时自动化](scheduled-automation.md) | 本地计划、Occurrence、Delivery 领取与渠道通知 |
| [用户自动化](user-automation.md) | 用户 CLI、本机 IPC、Thread 导航、Diagnostic Trial 与导出 |
| [通知](notification-episodes.md) | 整轮完成、来源状态、通知投影与确认 |
| [运行监控](runtime-monitoring.md) | Usage 采集、归并、持久化与执行台读取 |
| [文件变化观测](runtime-file-change-observation.md) | Runtime 报告的文件操作、Diff 归约、迟到证据与授权读取 |
| [执行评测](execution-evaluation.md) | 真实任务、周期回归与只读 Trace 分析 |
| [Benchmark 协议](benchmark-protocol.md) | 评测执行、Judge、工具使用、证据与配对实验 |

## 历史兼容

| 专题 | 适用问题 |
| --- | --- |
| [持久 Gather Barrier](durable-gather-barrier.md) | 冻结的 Barrier 与 completion 记录 |
| [Skill Projection Reconciliation](skill-projection-reconciliation.md) | 旧 Library、项目投递、历史 Run 审计与清理 |
| [Structured Run Input Skill Links](structured-current-input-skill-links.md) | 旧 Library/Exposure 的 Picker、SkillMention 与消息链接 |
<!-- architecture-index:end -->

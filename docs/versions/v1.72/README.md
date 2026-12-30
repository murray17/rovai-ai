---
document_type: version-overview
version: v1.72
lifecycle: current
authority: version-scope-and-status
design_status: confirmed
implementation_status: in_progress
model_context_change: true
last_updated: 2026-12-30
---

# v1.72 · Lark 独立渠道

[飞书与 Lark 群成员申请](channel-group-guests-implementation.md)默认关闭，开启后按群逐人授权，涉及[模型身份 R2](model-context-change-channel-group-guests.md)和[存储迁移 247](../../contracts/channel-storage-v4.md)。真实租户和模型评测分别验收。

前一版本为 [v1.71](../v1.71/README.md)。本版交付 Lark 独立渠道，并包含会话、队员、Runtime、存储和桌面/Web 的并行改动。

## 当前状态

**实施中。** Lark 的 Core、Main、Desktop 和 Web 已完成 S1–S5 自动化验收。S6 真实租户资格仍待逐项取证。维护者已报告扫码、Bot 发布、私聊与群聊、多 Bot、文件收发、飞书共存及重启成功。失败隔离、拒绝分支及完整逐项证据仍有缺口，Renderer 保留未验收提示，对外支持范围遵守能力 Gate。[自动化验收](implementation-plan.md#实施切片) · [真实租户证据](lark-tenant-qualification.md#gate-汇总)

## 目标与边界

Lark 有独立账号、Bot、Host、表族、可信域与请求身份。飞书和 Lark 复用参数化领域逻辑，同一队员可在两边分别发布 Bot。入站资源沿共享持久队列下载，由所属渠道 Host 结算。查职责读[Lark 架构](../../architecture/lark-channel.md)，查请求、存储、迁移与资格读[Lark 合同](../../contracts/lark-channel-v1.md)，查方案取舍读[渠道隔离](decisions.md#v1-72-d01)和[附件交付](decisions.md#v1-72-d03)。

## 本版交付与证据

| 要核对的内容 | 入口 |
| --- | --- |
| 实施范围、命令、样本、平台和未覆盖场景 | [按主题查验收](implementation-plan.md#验收矩阵) |
| 会话删除与工作区清理 | [删除合同](../../contracts/camp-permanent-deletion-v5.md)、[决定 D142](decisions.md#v1-72-d142)、[升级验收](acceptance-threads.md#thread-deletion-recovery) |
| 会话输入框与消息对齐 | [对齐提案](composer-width-proposal.md)、[决定 D140](decisions.md#v1-72-d140)、[验收记录](acceptance-threads.md#composer-width) |
| 提及队员并选择谁接收 | [发送时邀请验收](acceptance-threads.md#invite-recipients)、[R5 提案](mention-only-recipients-proposal.md#r5-本轮改动)、[R5 续发与回复验收](acceptance-threads.md#续发与回复接收者2026-12-22)、[草稿合同 v31](../../contracts/camp-composer-draft-v31.md)、[发送时邀请](decisions.md#v1-72-d143)、[R4 验收](acceptance-threads.md#提及与接收者2026-12-20)、[决定 D137](decisions.md#v1-72-d137)、[发送合同](../../contracts/camp-message-send-v36.md) |
| 选文逐段批注与仅批注发送 | [批注快捷发送与移除验收](acceptance-threads.md#引用批注发送与移除2026-12-22)、[模型输入 R3 与验收](model-context-change-quote-notes.md)、[决定 D131](decisions.md#v1-72-d131)、[选文合同](../../contracts/message-quotes-v4.md) |
| 每个项目一份草稿 | [R3 规则与验收](single-draft-proposal.md)、[决定 D111](decisions.md#v1-72-d111)、[Composer 合同](../../contracts/camp-composer-draft-v25.md) |
| 网页版旧草稿自动迁入当前标签页 | [实施与测试](web-legacy-draft-auto-move-proposal.md)、[决定 D125](decisions.md#v1-72-d125)、[标签页草稿](../../ui/host-web-connection-recovery.md#标签页草稿) |
| 会话、消息与团队 | [会话与投递](acceptance-threads.md)、[一对一与旧数据清理](acceptance-threads.md#一对一会话和内部构建清理)、[Team](team-management-implementation.md)、[Mission](mission-team-implementation.md) |
| Web 上传附件改存 Thread 文件目录 | [R5 实施与验收](web-upload-thread-files-proposal.md#10-实施与验收)、[模型输入对照 r4](model-context-change-web-upload-thread-files.md#实际验证结果)、[决定 D134](decisions.md#v1-72-d134)。已实施，macOS 浏览器、原地升级及 Codex CLI、Claude Code 真实读取通过。 |
| Thread 文件目录与老会话升级 | [R5 方案及验收](thread-files-root-proposal.md#9-实施与验收)、[模型输入对照 r3](model-context-change-thread-files-root.md)、[决定 D130](decisions.md#v1-72-d130)。已完成 macOS 隔离升级与真实 Runtime 读取，Windows 和 Linux 未做原生升级验收。 |
| 复制会话链接与引用直接打开 | [R2 方案与验收](thread-link-copy-proposal.md)、[决定 D129](decisions.md#v1-72-d129)、[Thread Reference v4](../../contracts/thread-reference-v4.md)。桌面与手机 Web（390×844 触屏模拟）均已验证日间和夜间配色。 |
| 跨会话发送与自动加入 | [R12 方案](cross-thread-messaging-proposal.md)、[发送](../../contracts/camp-message-send-v34.md)与[投递](../../contracts/message-delivery-v27.md)、[对照 R8 与实测](model-context-change-cross-thread.md#实施与验收)、[决定 D128](decisions.md#v1-72-d128) |
| 定时任务新建的会话 | 新会话使用一对一形态，已有会话保持原样。[决定 D139](decisions.md#v1-72-d139)、[验收记录](acceptance-threads.md#定时任务新会话2026-12-22) |
| 队员运行中插话 | [发布与投递](../../contracts/camp-message-send-v33.md)、[按收件人插话的取舍](decisions.md#v1-72-d100)、[R8 上下文与定向验收](model-context-change-agent-steer.md#r8-定向复跑) |
| 队员定向投递失败唤醒与内部通知 | [投递合同 v26](../../contracts/message-delivery-v26.md)、[可见范围](model-context-change-hidden-delivery-failure-notice.md)、[错误详情与验证](model-context-change-delivery-failure-notice-error-detail.md)、[D115](decisions.md#v1-72-d115)、[D127](decisions.md#v1-72-d127) |
| 模型消息的有效收件人与回复父消息 | [R2 前后对照与验证](model-context-change-message-to-reply.md)、[决定 D118](decisions.md#v1-72-d118) |
| 导航、模型配置、运行与文件 | [界面与平台](acceptance-shell.md)、[队员配置](acceptance-catalog.md)、[执行状态](acceptance-execution.md)、[文件交互](acceptance-files.md) |
| macOS 内置工具 socket | [选址、回退和实施验收](builtin-socket-user-temp-proposal.md#9-实施与验证) |
| <a id="工具调用原生说明"></a>命令执行标题与原生说明 | [桌面与登录后 Host Web 的展示规则](../../contracts/run-process-detail-surface-v62.md)、[命令回退与渠道边界](decisions.md#v1-72-d98)、[R7 提案与验收](tool-call-description-proposal.md)、[22 个适配器的取值与实测范围](../../research/tool-call-description/README.md) |
| 侧栏分区、会话快捷操作与项目状态 | [R4 实施验证](sidebar-section-collapse-proposal.md#10-实施验证)、[导航读取合同](../../contracts/navigation-read-v4.md)、[分区与状态取舍](decisions.md#v1-72-d108) |
| 侧栏图钉钉帽与悬停色 | [R2 实施与验收](sidebar-pin-hover-proposal.md#7-实施与验收) |
| Host 项目清单 | [Desktop 与手机 Web 验收](acceptance-shell.md#host-项目清单) · [导航读取合同](../../contracts/navigation-read-v4.md) · [决定 D117](decisions.md#v1-72-d117) |
| 新对话默认设置与撤销 | [R2 实施结果](default-undo-proposal.md#9-实施结果) |
| 命令详情的滚动与全选 | [方案 A 与验收记录](command-detail-scroll-proposal.md)、[原生滚动的取舍](decisions.md#v1-72-d102) |
| 运行卡片分页、转圈与回复入口 | [R1 提案与实测](run-card-polish-proposal.md#实测结果)、[取舍](decisions.md#v1-72-d106) |
| 下载更新后继续检查新版本 | [第 2 版提案](update-recheck-proposal.md)、[App Update v9](../../contracts/app-update-v9.md)、[桌面验收记录](acceptance-shell.md#下载更新后继续检查新版本)。自动重试与手动检查已实现，签名包跨版本升级和合盖过夜待验收。 |
| 桌面系统通知与会话标记 | [R7 方案和验收范围](system-notification-proposal.md)、[决定 D133](decisions.md#v1-72-d133)。已接入桌面与 Web，macOS 签名包已验证横幅去重和点击，Windows 升级与通知点击待验收。 |
| 本轮完成定位回复 | [R3 提案](round-completed-open-message-proposal.md)、[通知合同 v16](../../contracts/notification-episode-v16.md)、[阅读与执行入口的取舍 D138](decisions.md#v1-72-d138) |
| 会话响应和文件变更 | 发送、历史查询和技能导入缩短持锁时间。使命与任务通知按项读取。[文件卡片生成与恢复](../../contracts/runtime-file-change-observation-v11.md)、[取消全历史补录](decisions.md#v1-72-d141)、[使命列表刷新](../../architecture/desktop-navigation-refresh.md#post-commit-invalidation-flow) |
| 侧栏旧标记与使命板入口 | [迁移 249 与本地验证](attention-marks-noise-proposal.md)、[通知合同 v15](../../contracts/notification-episode-v15.md)、[注意力合同 v12](../../contracts/current-user-attention-v12.md)、[决定 D135](decisions.md#v1-72-d135) |
| 项目与快速对话标题 | [展开时只在会话行显示状态](expanded-group-status-proposal.md)、[注意力合同 v13](../../contracts/current-user-attention-v13.md)、[决定 D136](decisions.md#v1-72-d136)。已通过桌面与手机抽屉隔离验收。 |
| 使命卡项目名与标签 | [描边标签与两行折叠方案](mission-card-tags-proposal.md)、[使命板组件规范](../../ui/components/mission-board.md#卡片菜单与状态) |
| 会话区间距、执行条与工作区排版 | [R1 实施与验证](workspace-polish-proposal.md#实施与验证)、[决定 D126](decisions.md#v1-72-d126) |
| 中断标记与后续执行行 | [R2 实施记录](run-row-order.md)、[排序取舍](decisions.md#v1-72-d107) |
| 删除触发消息后收起执行行 | [R3 实施验证](delete-input-run-collapse-proposal.md#8-实施验证)、[执行展示合同](../../contracts/run-process-detail-surface-v66.md) |
| 会话、执行台和定时任务的停止状态 | [R3 实施验证](run-status-automation-ui-proposal.md#11-实施验证)、[决定 D113](decisions.md#v1-72-d113) |
| Antigravity 转入共享 ACP | [实施与取证](agy-acp-implementation.md)、[模型输入对照](model-context-change-agy-acp.md)、[D119](decisions.md#v1-72-d119) |
| OpenCode 后台命令回收 | [Host 回收与验收](opencode-background-reap-proposal.md#6-实施与验收)、[Charter R1](model-context-change-opencode-background-rule.md)、[D120](decisions.md#v1-72-d120) |
| 原生后台完成规则覆盖全部 Adapter | [Charter R3 与实机验收](model-context-change-background-rule-all-adapters.md#实施与验收)、[Runtime Launch v102](../../contracts/runtime-launch-and-verification-v102.md)、[D122](decisions.md#v1-72-d122) |
| 原生协议、目标机和版本差异 | [适配器验收](acceptance-adapters.md)、[平台准入 v3](../../contracts/runtime-platform-admission-v3.md)、[资格记录与公开字段的取舍](decisions.md#v1-72-d99)、[智能体实测与准入](../../research/README.md#runtime-实测与准入) |
| <a id="操作反馈"></a>操作反馈与读取失败 | [反馈验收](acceptance-shell.md#操作反馈)、[读取失败结果](ui-upgrade-read-failures-proposal.md#6-实施结果) |
| <a id="操作提示精简-r5"></a>提示、分段选项与强制颜色 | [R5 验收范围](ui-upgrade-hints-proposal.md#6-测试与验收) |
| <a id="主干与-preview-数据合流2026-10-08"></a>同号迁移和分支来源 | [2026-10-08 主干与 Preview 合流记录](acceptance-storage.md#主干与-preview-数据合流2026-10-08)、[存储与运行指标](acceptance-storage.md) |
| 已确认的模型输入变更 | 各专题保留前后对照、revision、二次确认和验证范围。Agent 英文化的[确认记录](model-context-change-agent-english.md)附 9 项 Skill、30 份 Markdown 的逐份全文对照。[发送正文与工作流 R2](model-context-change-send-body-guidance.md)记录帮助和工作流示例的改动。[临时正文清理 R1](model-context-change-send-input-file-cleanup.md)限定发送成功后应清理的文件。[发送附件 R1](model-context-change-send-file-keep.md#实施与验收结果)提醒队员保留原文件，Copilot 专项和固定 Judge 评审待补。[Copilot 服务生命周期 R1](model-context-change-copilot-service-lifecycle.md)记录专属 Charter 与真实模型对照。[已有会话普通续聊 R3](model-context-change-first-payload-bootstrap-delivery.md)记录完整引导投递时机与升级恢复。[确认要求](../../development/model-context-change-governance.md) |
| 每轮模型上下文去重 | [R5 前后合同与实施记录](model-context-change-per-run-context-dedup.md)、[决定 D112](decisions.md#v1-72-d112) |
| 取舍与替代方案 | 按 [V1.72 决定 ID](decisions.md) 查理由，按[合同索引](../../contracts/README.md)查现行协议 |

部分并行交付只有定向验收。Bootstrap 领取预算、成员路由与记忆开关的通用模型 Gate，以及可选启动的 Windows、原始用户数据与安装路径验收，以各自记录的覆盖范围为准。[领取预算](model-context-change-bootstrap-claim-budget.md) · [成员路由](model-context-change-member-routing.md) · [记忆开关](model-context-change-memory-capability.md) · [可选启动](optional-startup-availability.md)

## 跨版本文档影响

| 范围 | 结论 | 证据或理由 |
| --- | --- | --- |
| Version lifecycle | 已更新 | [v1.71 概览](../v1.71/README.md)已冻结，本概览和[实施计划](implementation-plan.md)的状态与[版本索引](../README.md)一致。 |
| Decisions | 已更新 | [版本决定](decisions.md)记录 Lark 分离、附件及其他交付的取舍。[当前理由导航](../../decisions/CURRENT.md)连接长期规范。 |
| Contracts | 已更新 | [Lark Channel](../../contracts/lark-channel-v1.md)和[Feishu Channel](../../contracts/feishu-channel-v17.md)划分身份、请求与可信域。[Camp Message Send v32](../../contracts/camp-message-send-v32.md)定义公开一对一输入的受理、撤改与发表。[Message Delivery v26](../../contracts/message-delivery-v26.md#失败通知) 定义会话内失败通知的公开错误详情，[v27](../../contracts/message-delivery-v27.md)限定跨会话的投递和通知范围。[ContextManifest v47](../../contracts/context-manifest-evidence-v47.md)和[历史读取 v19](../../contracts/camp-history-v19.md)记录 `to` 与 `replyTo`。[输入 v48](../../contracts/context-manifest-evidence-v48.md)和[历史读取 v20](../../contracts/camp-history-v20.md)补充 `fromThread`。[Runtime Launch v102](../../contracts/runtime-launch-and-verification-v102.md)定义全部 Adapter 的后台完成规则与 Charter 修订号。[Host Web v13](../../contracts/host-web-v13.md)、[Camp Attachment v15](../../contracts/camp-attachment-v15.md)和[Composer Draft v28](../../contracts/camp-composer-draft-v28.md)规定上传路径与清理。其他协议见[合同索引](../../contracts/README.md)。 |
| Architecture | 已更新 | [Lark](../../architecture/lark-channel.md)和[飞书](../../architecture/feishu-channel.md)分别拥有渠道边界，[侧栏读取](../../architecture/desktop-navigation-refresh.md)和[Skills 来源](../../architecture/skills.md)拥有各自的读取策略。[公开消息与 Delivery](../../architecture/public-a2a-message-delivery.md)记录失败结算、内部通知的调度和模型公开输入的版本。[统一 Host](../../architecture/unified-rust-host.md)、[附件](../../architecture/camp-published-attachment-view.md)和[输入框](../../architecture/camp-composer-draft.md)同步了 Web 上传的准备与生命周期。 |
| UI | 已更新 | [渠道设置](../../ui/components/channel-settings.md)覆盖渠道身份和资格提示，[侧栏](../../ui/components/app-shell-navigation.md)与[会话工作区](../../ui/components/conversation-workspace.md)覆盖导航和消息交互。 |
| Runtime Activity | 已更新 | Lark 渠道沿用既有活动语义，并行接入的 Goose、Kilo 等适配器已进入[活动映射目录](../../runtime-activity/registry.md)。 |
| Runtime compatibility | 已更新 | [Runtime 兼容表](../../runtime-compatibility.md)列出普通运行的最低版本、协议、限制和平台准入，并连接各项验收记录。 |
| Documentation routing | 已更新 | [文档导航](../../README.md)、[架构索引](../../architecture/README.md)和[合同索引](../../contracts/README.md)提供渠道及并行交付的现行入口。 |
| Root README | 确认无需更新 | Lark 仍缺逐项真实租户证据，符合[能力 Gate](../../contracts/lark-channel-v1.md#8-能力-gate)的对外说明边界。 |

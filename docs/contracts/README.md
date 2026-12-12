---
document_type: contracts-index
authority: protocol-contract-routing
last_updated: 2026-12-12
---

# 长期接口合同

按下表查找字段、授权、错误、幂等与兼容行为。涉及多个组件时从[架构索引](../architecture/README.md)查职责，取舍见[决定导航](../decisions/CURRENT.md)。

## 生命周期

- 已接受的合同冻结语义。修订字段、wire shape、错误、幂等或投递行为时创建下一版，把旧版移到[历史索引](history.md)。原文件只作错字、链接、元数据或等义表达修正。
- 每份版本合同和勘误只收录一次。当前表的「合同」列和历史表的「版本与勘误」列是索引入口，范围说明中的引用不计入。
- 从当前入口开始读。增量合同仅替换明示范围，其余规则沿正文的继承链接读取。持久对象和冻结输入按各自适用版本恢复。`accepted` 表示该版语义获确认，实施状态需另查代码或验收证据。
- 跨版本 [JSON Schema catalog](schemas/README.md) 固定原始字节摘要。新增跨版本 schema 时更新本目录的 catalog，历史 Version schema catalog 保持冻结。

## 当前协议

[主机与平台](#主机与平台) · [对话、任务与消息](#对话任务与消息) · [智能体与执行](#智能体与执行) · [队员、记忆与设置](#队员记忆与设置) · [渠道](#渠道) · [评测](#评测)

### 主机与平台

| 合同 | 范围 |
| --- | --- |
| [App Update v8](app-update-v8.md) | 检查、下载和安装更新，发布准入、语言选择与展示 |
| [Desktop Runtime Availability v3](desktop-runtime-availability-v3.md) | 启动画布、Core 准入、SQLite 打开、原位迁移与有界重试 |
| [Desktop Shortcuts v2](desktop-shortcuts-v2.md) | 桌面快捷键的配置、冲突处理与分发 |
| [Diagnostics Center v2](diagnostics-center-v2.md) | 只读诊断、可执行修复范围、显式清理与复检 |
| [File Preview v28](file-preview-v28.md) | 预览来源、授权、编辑、项目目录、搜索与变化失效 |
| [Host Lifecycle v2](host-lifecycle-v2.md) | Desktop 与原生 Server 数据根、进程所有权、WebUI 配套与受控停止 |
| [Host Web v12](host-web-v12.md) | Web 会话、Host 协议、业务读写、文件传输及项目引用 |
| [Interface Language v2](interface-language-v2.md) | 本机语言偏好、系统语言解析、迁移与失败恢复 |
| [Network Interruption Recovery v2](network-interruption-recovery-v2.md) | 网络中断分类、原生与 Rovai 的重试归属、退避与唤醒 |
| [Planned Shutdown v8](planned-shutdown-v8.md) | 退出准入、取消、监督、分层期限与本机草稿恢复 |
| [Windows Private Storage v2](windows-private-storage-v2.md) | 私有数据目录、访问权限、凭据及精确资源暴露 |
| [Windows Skill Projection v2](windows-skill-projection-v2.md) | Windows 历史 Skill 副本的检测与显式清理 |
| [Windows Window Close v1](windows-window-close-v1.md) | Windows 主窗口关闭选择、记忆、本机设置与托盘生命周期；明确退出复用 Planned Shutdown |

### 对话、任务与消息

| 合同 | 范围 |
| --- | --- |
| [Camp Attachment v13](camp-attachment-v13.md) | 用户和 Agent 文件来源、历史受管附件、当前读取、下载与归属校验 |
| [Camp Composer Draft v25](camp-composer-draft-v25.md) | 公共会话本机草稿、附件与引用、粘贴、发送与失败恢复 |
| [Camp Conversation Find v1](camp-conversation-find-v1.md) | Desktop 与 Web 当前 Thread 的公开正文的 exact count、单命中 traversal、Unicode scalar offset 与有界 around-window 定位 |
| [Camp History v19](camp-history-v19.md) | Model/CLI 的 Thread 历史读取、回复指向、搜索、分页与撤回边界 |
| [Camp Identity v1](camp-identity-v1.md) | 唯一 `rvcamp_` UUIDv7/Crockford 主键、strict boundary、SQLite/JSON/path 使用与 Native Session identity 分离 |
| [Camp Member Fast v3](camp-member-fast-v3.md) | Camp/member/保存绑定代次的三态偏好直接保存、执行冻结、原生参数与本次运行观察 |
| [Camp Membership v4](camp-membership-v4.md) | 加入、移出、成员版本校验、名册与队长交接 |
| [Camp Message Send v33](camp-message-send-v33.md) | 公开消息、一对一待发送输入、显式队员插话与逐人发送回执 |
| [Camp Open Projection v36](camp-open-projection-v36.md) | 会话公开信息、执行和成员投影，以及内部通知对应的执行来源 |
| [Camp Permanent Deletion v4](camp-permanent-deletion-v4.md) | 全 Runtime 状态异步受理；Camp marker 到既有 cleanup journal 的可靠交接、崩溃恢复、单一重试 UI 与聚合 SQL 边界 |
| [Camp Published Attachment View v4（仅历史记录兼容）](camp-published-attachment-view-v4.md) | 已发布的历史 Authority/View 的完整性、恢复与可读性 |
| [Durable Task v6](durable-task-v6.md) | 会话 Task 的生命周期、能力和持久状态 |
| [Input History v3](input-history-v3.md) | 已发送输入的历史、草稿恢复与项目引用 |
| [Message Delivery v25](message-delivery-v25.md) | 多目标投递、执行中插话、恢复及队员内部失败通知 |
| [Message Mentions v2](message-mentions-v2.md) | 公开 batch 输入和 read 共用的有效收件人投影 `to` |
| [Message Quotes v2](message-quotes-v2.md) | 直接保存选文、可选来源与统一 kind/text 模型输入 |
| [Message Reedit v3](message-reedit-v3.md) | 撤回后恢复正文与项目引用、草稿归属与期限 |
| [Message Senders v1](message-senders-v1.md) | 模型发送者统一，按需解析 Profile 当前名称及原输入/结果回放；内部身份不变 |
| [Mission v14](mission-v14.md) | Mission 身份、成员、状态、读写范围、持久工作区、清理与 Git Diff |
| [Navigation Read v4](navigation-read-v4.md) | 单会话、单分组、完整摘要快照，观察水位内已读确认与局部失效 |
| [Navigation Search v2](navigation-search-v2.md) | 名称与公开消息、客户端提示、正文续扫和可见性 |
| [Pending Camp Activation v6](pending-camp-activation-v6.md) | User 首条输入原子邀请、激活与发布，拒绝回滚及幂等并发 |
| [Project File Reference v2](project-file-reference-v2.md) | 项目文件与文件夹引用的类型、路径和解析 |
| [Single Chat v9](single-chat-v9.md) | 私有会话、工具策略、FIFO、输入与恢复 |
| [Thread Archive v1](thread-archive-v1.md) | 规定会话与使命归档、停止执行、手动恢复、按 ID 分页和普通删除 |
| [Thread Fork v1](thread-fork-v1.md) | 公开历史的原子副本、应用作用域回执与前台导航恢复；[内部失败通知](message-delivery-v25.md#失败通知)不复制 |
| [Thread Naming v1](thread-naming-v1.md) | Thread 公开名称、接口别名、存储与既有 Session 身份 |
| [Thread Reference v3](thread-reference-v3.md) | 对话/使命身份、用户目录、首次发布标题与弱引用正文投影 |
| [Thread Replies v1](thread-replies-v1.md) | 单回复锚点形成平铺链，完整链分页与只读缓存 |
| [Thread Runs v3](thread-runs-v3.md) | 公开 Run、队列预览和相对调用者的插话资格；预览遵守[内部通知可见性](message-delivery-v25.md#失败通知) |

### 智能体与执行

| 合同 | 范围 |
| --- | --- |
| [Accepted Input Recovery v9](accepted-input-recovery-v9.md) | 常驻 ACP 普通取消确认收尾后共用 Fleet Warm；Reusable 隔离证明与 Reaped 回收证明分开，原输入与所有权限制保持 |
| [ACP Client Terminal v3](acp-client-terminal-v3.md) | ACP 派生进程、能力协商、工作目录与生命周期 |
| [AgentRun Continuation v5](agent-run-continuation-v5.md) | 用户主动继续执行的请求、来源和接收者 |
| [Built-in Tool Agent Output Projection v1](builtin-tool-agent-output-projection-v1.md) | Core 完成后 Agent projection/schema drift 的安全 `output_contract_mismatch`、非重试 recovery 与 private local diagnostic |
| [Built-in Tool Transport v48](builtin-tool-transport-v48.md) | Agent CLI 与 Core 的传输、授权、当前输出 Schema 与历史回放 |
| [Cancellation Settlement v2](cancellation-settlement-v2.md) | 取消 Run 统一为 cancelled；效果证据保留但不产生公共待确认提示，清理与后续调度边界不变 |
| [Collaboration State v4](collaboration-state-v4.md) | peers 恰好 ID、名称、团队角色，职责不参与协作摘要 |
| [Context Delivery Profile v15 / v16](context-delivery-profile-v15.md) | 选择模型材料、输入预算及既有输入的原版本恢复；公开 Profile 15，非 batch 16 |
| [ContextManifest Evidence v47](context-manifest-evidence-v47.md) | 冻结模型输入、证据与版本配对。新公开 batch 与 Steer 为 49，非 batch 为 47 |
| [Execution Record Storage v3](execution-record-storage-v3.md) | 操作与活动存储、结果摘要、输出预算及按引用回收 |
| [Hermes Managed Runtime v1](hermes-managed-runtime-v1.md) | 官方 ACP、原生 Home、会话定位 CLI、user 层规则及共享 Gateway 边界 |
| [Input Snapshot Storage v1](input-snapshot-storage-v1.md) | 最终输入、恢复所需材料及持久化结构准入 |
| [Managed Runtime Process v2](managed-runtime-process-v2.md) | 进程启动、私有身份、POSIX 进程组、Windows Job 与后代回收 |
| [Missing-Send Recovery Publication v4](missing-send-recovery-publication-v4.md) | 原生终态与公开结果的关系、候选文本去重与缺发送恢复 |
| [Native Interactions v1](native-interactions-v1.md) | Pi 四类对话、共用待处理区域、原路回答及运行内去重／期限／停止边界 |
| [Native Session Bootstrap v6](native-session-bootstrap-v6.md) | 冻结启动说明、成员身份、可选 TEAM_GUIDANCE 与历史恢复 |
| [Run Facts v12](run-facts-v12.md) | 模型可见运行事实、公开批次 historyHint、内部 schema 与冻结恢复 |
| [Run Process Detail Surface v68](run-process-detail-surface-v68.md) | 执行状态、过程块、证据分页、步骤摘要与会话执行行 |
| [Runtime Execution Metrics v8](runtime-execution-metrics-v8.md) | 执行台与 Run 卡片的用量、估速、耗时及观察范围 |
| [Runtime File Change Observation v10](runtime-file-change-observation-v10.md) | 单次 Run 文件证据、净差异归约、Review 与退化读取 |
| [Runtime Images v5](runtime-images-v5.md) | 原生图片观察、受管资产、公屏来源与显式交付 |
| [Runtime Launch and Verification v102](runtime-launch-and-verification-v102.md) | 各 Runtime 的发现、检查、配置、启动、会话复用与故障边界 |
| [Runtime Platform Admission v3](runtime-platform-admission-v3.md) | Runtime × Host 的准入状态、原因、消费规则与目标机验收 |
| [Runtime Usage Monitoring v12](runtime-usage-monitoring-v12.md) | 用量来源与覆盖、采集、去重、持久化及 Core 读投影 |

### 队员、记忆与设置

| 合同 | 范围 |
| --- | --- |
| [Current User Attention v10](current-user-attention-v10.md) | 用户注意力、会话展示、观察水位与已读确认 |
| [Current User Profile v1](current-user-profile-v1.md) | Desktop 本地名称/头像、原子保存、历史作者与结构化提及投影；不改变 Core identity、正文或模型上下文 |
| [Domain Command Result v2](domain-command-result-v2.md) | 命令结果的持久化、身份校验与重放 |
| [First-run Onboarding v7](first-run-onboarding-v7.md) | 首次安装状态、配置语言、进度恢复与 Runtime 配置复制 |
| [Member Avatar v4](member-avatar-v4.md) | 内置头像裁切使用 Agent 读取的同一 packaged icon；受管头像继续使用源图与原取景 |
| [Member Creation Flow v1](member-creation-flow-v1.md) | AI 优先入口、可用协助者、原子静态入队回执与配置链接 |
| [Memory Capture v3](memory-capture-v3.md) | 按 Scope 捕获、读取、变更与复核；修订身份、容量和投影限制 |
| [Notification Episode v12](notification-episode-v12.md) | 通知产生、聚合、呈现与确认 |
| [Rovai Memory Capability v1](memory-capability-v1.md) | Core 实例总开关、默认开启、Agent/用户业务停用、实时读回放、提交回执保留及发现/通知同步 |
| [Scheduled Automation v6](scheduled-automation-v6.md) | 定时规则、Occurrence、原子领取、标题冻结、通知与历史停止原因 |
| [Skills Rebuild v3](skills-rebuild-v3.md) | Skill 来源、队员选择、投递及旧项目副本的显式清理 |
| [Team Templates v2](team-templates-v2.md) | Thread/Mission 创建预设、独立 Custom 默认值与不可变指引 |
| [User Automation v7](user-automation-v7.md) | 用户 CLI 运输、成员代发、命令回执与 Diagnostic Trial 边界 |
| [User Naming v1](user-naming-v1.md) | User 的主称呼、结构化提及及冻结 Session 的兼容边界 |

### 渠道

| 合同 | 范围 |
| --- | --- |
| [Channel Camp Naming v1](channel-camp-naming-v1.md) | 飞书、Lark、钉钉的 Thread 命名、绑定来源与界面前缀 |
| [Channel Host Maintenance v6](channel-host-maintenance-v6.md) | 群名单按需读取、派发、Host 唤醒与维护 |
| [Channel Message Bridge v1](channel-message-bridge-v1.md) | 入站在消息与 Delivery 提交后完成；Channel-bound Camp 的 Agent 公共消息默认创建独立 outbox |
| [Channel Storage v3](channel-storage-v3.md) | 凭据、渠道持久化、重试抑制与回执 |
| [Channel/Main Schema Join v2](channel-main-schema-join-v2.md) | 渠道存储与主库迁移的来源识别、版本汇合、回执与恢复 |
| [DingTalk Channel v14](dingtalk-channel-v14.md) | Web Session、群聊／私聊、执行卡、文件出站、失败与租户验收 |
| [Feishu Channel v17](feishu-channel-v17.md) | 飞书身份与域、入站规范化、出站执行卡与凭据 |
| [Lark Channel v1](lark-channel-v1.md) | Lark 身份、Host 请求、表族、可信域、入站附件与租户验收 |

### 评测

| 合同 | 范围 |
| --- | --- |
| [Benchmark Protocol v3](benchmark-protocol-v3.md) | 版本化 Run 信封、Product/Environment fingerprint、五层 Evidence、Adapter/derived projection、逐轴比较资格与 disclosure |
| [Execution Evaluation v16](execution-evaluation-v16.md) | 真实任务、Trace、Judge 与回归证据的准入、采集及完整性 |
| [Paired Collaboration Experiment v1](paired-collaboration-experiment-v1.md) | Team/Solo pre-registration、fresh arms、typed resources 与 outcome-conditioned paired comparison |
| [Semantic Judge Views v12](semantic-judge-views-v12.md) | 逐项 Judge 输入、可观察性、声明佐证及评分 |
| [Tool Interaction Measurement v2](tool-interaction-measurement-v2.md) | 工具机会、Runtime 兼容、可观察调用、读回与 Judge 证据 |

## 历史与兼容版本

按协议族和版本查[历史合同与勘误](history.md)。

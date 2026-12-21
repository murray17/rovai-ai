---
document_type: architecture
architecture: feishu-channel
authority: feishu-channel-component-and-authority-boundaries
status: accepted
last_updated: 2026-12-21
---

# 飞书渠道架构

## Pi 原生交互

Main 直接生成 Card JSON 2.0 问答卡并处理 SDK 回调；Core 继续拥有当前 Pi 请求、Owner/渠道/Run 校验与
原生回复。问答使用既有 ChannelDelivery Outbox 的独立 carrier，不进入执行卡或普通聊天，不要求用户配置模板。
每条原生请求独立展示、独立回复；不根据工具调用、选项文案或先后顺序推断两题关系，不复用上一题卡片展示
下一题。当前请求的状态结算与回调按请求串行，明确失败保留客户端表单，不增加答案重放或确认握手。
完成后仍由 Outbox 更新原卡为只读问题/答案，Core 在原投递 payload 中保留所需的两段有限展示文本；
完整问题和完整答案不进入 Outbox，不增加问卷存储或普通回答消息。Lark 复用同一路径；钉钉消费同一有限预览，
其通用模板的展示限制见 [Native Interactions v1](../contracts/native-interactions-v1.md#钉钉只读结果卡)。
精确接口与状态见 [Native Interactions v1](../contracts/native-interactions-v1.md#渠道投影与答复)。

## 入站资源下载与 Agent 附件

飞书消息中的图片、文件和富文本图片先归一化为资源描述，随现有多 Bot 聚合持久化。Core 完成对话绑定后，将
请求保留在现有 FIFO，附件未就绪时不发布消息或派发 Agent。Host 从 tick 取得下载任务，通过官方消息资源接口
读取字节；网络工作在最多两个后台任务中执行，不阻塞执行卡更新和其他消息维护。

下载暂存只由 Host 持有。Core 在正常 Command Gateway 内检查 Request、绑定、重试代次和对话删除状态，再将文件
按需写入 [Thread 文件目录](camp-published-attachment-view.md#默认输出与-runtime)并记录 Source Ref。准备齐全后，现有 Collaboration seam 一次发布消息和 Delivery，
后续 Context、图片预览、历史读取和 Thread 删除使用已有附件机制。Core 不持有飞书凭据，Host 不直接写数据库。

资源、重试与准备结果存放在既有 aggregate JSON；不引入第二条消息队列或独立资产生命周期。单条失败有明确提示，
不会让 Agent 只收到文字继续执行。字段和支持范围见
[Channel Message Bridge v1](../contracts/channel-message-bridge-v1.md#inbound-attachments)。

字段、状态和恢复合同见 [Feishu Channel v18](../contracts/feishu-channel-v18.md)，当前异步入站/外发语义见
[Channel Message Bridge v2](../contracts/channel-message-bridge-v2.md)，credential 与 Developer Session 持久化见
[Channel Storage v4](../contracts/channel-storage-v4.md)，模型输入证据见
[ContextManifest Evidence v50](../contracts/context-manifest-evidence-v50.md)，取舍理由见
[v1.35 决策记录](../versions/v1.35/decisions.md)。

## 组件与权威

```text
Renderer 渠道设置
  └─ typed Preload API
       └─ Electron Main / Feishu Channel Host
          ├─ Developer Session Adapter：临时登录、身份回读、Cookie jar、控制台 bootstrap
          ├─ OpenPlatformApiClient：同源控制台创建、配置、发布与回读
          ├─ Member Bot Provisioner：身份复核与发布状态机
          ├─ SQLite Channel Store Client：Session/credential 批量读取与原子命令
          ├─ 每 App WebSocket
          ├─ 入站规范化、群 Bot roster 观测
          ├─ ExecutionViewService：全局 LAN HTTP/SSE、内存 Token hash 与只读投影
          └─ 领取并发送 Core ChannelDelivery
                         │
                         ▼
                    Rust Core
          ├─ Developer Identity / Session / Credential / Publication Intent
          ├─ Feishu Owner / per-App identity
          ├─ Project Catalog / conversation binding generation
          ├─ PendingCampBinding / frozen message FIFO
          ├─ ExternalPrincipal
          ├─ multi-Bot aggregate / durable inbound receipt FIFO
          ├─ Thread、membership 与统一 admission
          ├─ Execution Web scope 复核与 exact AgentRun cancel
          └─ durable ChannelDelivery outbox
```

Rust Core 是 Owner identity、项目目录投影、渠道会话/执行范围、Thread、消息、Delivery、Run、成员关系、排队和 Outbox 的
唯一持久权威。
Electron Main 与 Rust Core 共同位于渠道秘密边界：Main 拥有需要网络的 Feishu Host 与运行期 Cookie/Secret，Core 在
`rovai.sqlite` 中拥有明文持久 credential/Session。Renderer 只获得设置投影与 Owner 操作，不获得 App
Secret、原始 `userId`、Session Cookie、Host 恢复游标或内部路由事实。

`ExternalPrincipal` 表达消息作者、上下文来源和回复目标。即使它代表已验证 Feishu Owner，也不是 `local_user`，不能
连接账号、发布 Bot、维护路径或执行任何 Owner 命令。项目卡 callback 只能批准对应的绑定。Owner 可逐人允许同租户成员在已绑定的群里 @ 队员。群成员不获得项目管理、执行控制或审批权限。

## 开发者会话与队员发布

“连接飞书账号”在一次性 Electron Session 中经独立协议适配器请求初始化与串行状态轮询，本地生成二维码，
完成可信跨域交接后从开放平台 HTTP HTML 被动解析
`userId + userName + tenantId + tenantName + brand` 与 CSRF，并收集受限飞书域 Cookie。
正常登录、恢复与管理前检查均不创建 BrowserWindow，不执行远端脚本，不观察画布、图片变化或页面文字。
身份字段共享归一化器，优先级、必需字段和别名由 [Feishu Channel v16](../contracts/feishu-channel-v16.md) 拥有，品牌与可信域由 v17 收窄。它不创建 App、不产生 App
ID/Secret，也不启动 Bot。身份与 Cookie 在登录期间只留在临时 Session；Main 随后调用
`channels.feishu.account.commitConnection`，由 Core 在一个 SQLite 事务中同时写入 connected account 与
`channel_developer_sessions`。缺少任一身份字段、identity mismatch、previous account version conflict 或 SQLite 失败都不能
进入 connected。

事务成功后临时 Session 才成为当前内存 Session 并清理旧 partition；明确未提交或被拒绝时只丢弃临时 Session，既有 SQLite row 和旧内存
Session 均保持不变。本地事务期间禁止扫码取消与重复连接；回执不明确时保留 pending，以同一 commandId 回放核对结果，
不可把通信失败当作事务回滚。激活完成前界面不关闭。持久层没有 confirm/rollback 文件，也不访问系统凭据库。启动与 refresh 从 SQLite 恢复 Cookie，并用
Developer Session revision CAS 保存远端刷新；断开/过期在 Core 同一事务删除 Session row 与更新账号状态。隔离验收只依赖
不同 `userData`/SQLite，不改变 `app.setName(APP_NAME)`，也没有 Keychain namespace。

启动恢复 published Bot 和消息 worker。设置页显示本地上次验证时间。连接、发布、修改配置或恢复凭据时再验证网页身份，暂时无法访问时保留 Session。

普通队员发布先创建持久 `MemberBotPublicationIntent`，再要求当前 Web Session 仍属于 intent 冻结的
`userId + tenantId`。`FeishuWebSessionMemberBotProvisioner` 通过统一 Session HTTP 层请求开放平台 HTML，
只在 Main 中被动提取 `csrfToken + apiOrigin`；后续请求使用该 Session 的 Chromium 网络栈和 Cookie policy，不组装、记录或
返回 Cookie header。`apiOrigin` 取每跳校验后的最终可信站点，支持 `open.feishu.cn` 与 `open.larkoffice.com`，两者均为飞书；`open.larksuite.com` 属于独立的
[Lark 渠道](lark-channel.md)，在飞书 Host 中按不可信站点拒绝。保存 origin 并在恢复与 API 中复用，不按名称包含 lark 判断品牌。API
路径只允许 `/developers/`，相似域、跨源 URL 和身份漂移均在创建前拒绝。

HTTP 层统一拥有手动重定向、显式 finalUrl、Session Cookie policy、正文读取上限与单请求期限；登录上下文另外拥有
独立总期限和 attempt/generation fence。单请求默认 15 秒；扫码 5 分钟、交接 30 秒、身份读取 20 秒、整体 10 分钟，串行轮询间隔 1.5 秒，均可配置。
不同站点之间只发导航 GET，不复制登录头或原始 Cookie；Cookie 的域、路径、有效期、host-only 与安全属性完整保存。
提交前本地等待、请求或阶段超时进入 awaiting_refresh，保留 Dialog 供用户点击二维码区域刷新；不显示超时错误。
远端确认过期显示独立 expired 刷新态；交互要求与协议变化仍明确提示，无隐藏浏览器或文字匹配 fallback。

`OpenPlatformApiClient` 先上传受控队员头像，再以固定 `developer_console` 模板和 publication intent correlation 调用
`manifest/upsert_by_template`。只有上游明确拒绝模板且能够证明没有创建应用，才调用一次 self-build create；transport、
timeout、408/409/429/5xx、缺少 ClientID、Session 失效或任何 commit 结果不明都 fail closed，不能 fallback 再创建。
模板或受限 fallback 返回 App ID 后，Provisioner 必须 await Main 把 exact ID 持久推进为 `app_created`；该 durable
barrier 完成前不能读取 Secret、启用 Bot、配置能力或创建版本。

App ID 冻结后，client 读取 App Secret、启用 Bot、请求 event WebSocket mode，并创建或复用 `1.0.0` activation
version，先确认它 published。之后统一配置 tenant scopes、receive/roster events 与 `card.action.trigger` callback：先并行
读取 Scope/Event/Callback/Manifest，一次计算差异，按确定顺序提交所有必要 mutation，Manifest 最多读写一次；mutation
之间不做传播等待。全部写入完成后，三类在线状态共享一个 120 秒 deadline，每轮并行回读，单项瞬态读取失败不会重放写入。
任一配置发生变化时，从当前 published version 递增 patch，创建或复用 exact 下一版本并发布；全部无变化时复用现有
版本。头像与兼容元数据可以继续写 manifest；Scope 使用在线 catalog 把名称映射为 App identity ID，再经 scope update
写入；在线 `callbackMode=4` 与 `card.action.trigger` 都是必需条件。最后一次共享 convergence 生成仅限同一 Provisioner
操作使用的可信配置状态；没有后续配置 mutation 时，final verify 复用它并只回读 robot、version 和需要核验的头像/
Manifest。重启恢复或 App/requirements 不匹配时仍完整回读 scope/event/callback。Manifest 字段不能自证配置完成。在线配置验证通过后，
Main 通过 `publicationIntent.storeCredential` 在同一 SQLite 事务写入独立 credential 并推进 intent，再由 Core upsert exact
frozen Bot、建立并回读 Bot WebSocket identity，最后
完成 intent。普通发布流程经 Session HTTP 完成，不创建浏览器窗口或打开飞书“创建飞书智能体应用 / 立即创建”确认页，也不向 Renderer 产生二维码。
Provisioner 与 Channel Host 共用单调时钟计时上下文，记录从 Session、创建、配置、发布、核验、Owner 解析到真实
WebSocket handshake 的阶段与总耗时；日志只含白名单分类和 App digest，失败也记录，秘密与原始外部身份不进入样本。

队员与飞书 App 的一对一身份不是 Renderer 按钮约定，而是 Core publication 状态机不变量。首次远端创建取得 App ID
后，intent 永久冻结 `agentId + accountId + remoteAppId`，并在首次写入后冻结 `credentialRef`；新 intent 不能越过已有冻结身份，Bot 写入只能
承接同一 intent 的 `version_published`，`connection_verified/completed` 又必须回指 exact published Bot。已有 Bot 的
Core 写路径只更新连接回读、显示字段和 lifecycle status，不更新 App、账号或 credential identity，也不存在换绑命令。

Rovai 不提供 Bot 管理、停用、关闭、删除或换绑命令。已发布行只提供官方开放平台应用详情入口；远端应用的停用、
删除和其他治理由 Owner 在飞书开放平台完成。历史数据库中的 `disabled` 仅作为历史读取状态保留：Owner 连接原开发者
账号后，可以把同一 completed intent 重新推进到 `session_verified`，由 console reconciliation 核对原 App、重读
Secret、配置并验证后回到 `completed`；状态机中的 `app_created` 在这条路径表示原 App 已确认。新 intent 和第二次
create App 均不可用于恢复。发布状态为 `published` 时再次调用普通 publish 直接拒绝；凭据丢失的显式 retry 也只核对
同一 App。

头像来源与 `AgentProfile.avatarRef` 使用同一受控身份：内置引用由 Main 读取打包内对应 `icon-192.png`，managed 引用
通过既有 `MemberAvatarAssetService` 校验 manifest、大小、尺寸和 SHA-256 后读取 icon rendition。Main 不接收 Renderer
路径，也不把绝对路径传给飞书。`avatarRef=null` 才使用打包内 Rovai App icon 作为明确 fallback；非空引用未知、缺失或
损坏时在任何 console mutation 前失败，不能静默把一名已有头像的队员发布成 Rovai 公共图标。

版本发布以 detail read-back 为最终 authority，而不是 commit/release 的单次 HTTP 结果。release 一旦发出便不得在同一
attempt 重复提交；除取消和 Developer Session 失效外，即使该请求返回 HTTP/rejected/transport failure，也继续在原
deadline 内回读同一 App 与 Version。回读为 published 时收敛成功，为 rejected 时失败；直到 deadline 仍未收敛才保留
原 release failure。这样覆盖个人版租户中“release 返回 400、版本实际已发布”的幂等冲突或短暂竞态，同时不重复发布。

开放平台 console API 和页面 bootstrap 是版本敏感、未公开稳定合同的 Adapter 边界。它被限制在独立 client 中，使用
exact origin/path、严格响应结构、秘密不出 Main、创建后 read-back verification 和 fail-closed error mapping；页面或
协议变化不得降级为确认页或 SDK 注册。模板到 self-build 的唯一 fallback 只接受已分类的明确 non-creation rejection；
创建结果不明时绝不进入第二条 mutation。真实租户仍须回归“连接不增 App、普通发布不弹平台确认、
在线 Scope/Event 状态完整且能建立长连接并实际收到消息”。

旧的 `/oauth/v1/app/registration + verification_uri_complete + showRegistrationConfirmation + pollRegistration`
兼容协议已经从 Provisioner、Developer Session、typed API、IPC 与 Renderer 全部移除。console 发布失败只返回可诊断
错误，不得打开注册确认页或要求队员再次扫码。只有 create mutation 结果不确定且没有可信冻结 App ID 时，intent 进入
`failed_unknown_remote_state`，自动重建被锁住。App ID 已 durable freeze 后，Secret、配置、版本、credential、upsert
或 WebSocket 失败都进入 `failed_recoverable`，即使 credential 尚未写入；Main 启动时只从持久 intent 判断可恢复/待人工
核对，不从 Renderer 状态推断。

当 `failed_recoverable` 或历史 unknown intent 已冻结 `remoteAppId` 时，Owner 再次点击普通“发布”是显式
reconciliation，而不是新的 create attempt。
Host 复核同一 Developer Identity，先对冻结 App 读取 Secret、版本列表/detail、在线 Bot/Scope/Event/Callback 状态与
manifest 头像元数据；不得创建 App 或改变 App ID。
若最新 published 仍为初始 `1.0.0` 且队员有可用受控头像，reconciliation 会把同一头像上传到同一 App、
重放幂等 manifest 配置，并创建或复用 `1.0.1` 头像修复版本后发布与回读。若 `1.0.1` 已 published，则只回读验证，
不重复上传或发布。头像已正确但在线消息权限、事件或模式不完整时，reconciliation 在同一 App 配置后使用下一 patch
版本发布；readiness 已完整时保持只读。完成证明后才保存 credential、Core upsert 并验证 WebSocket，让同一 intent 从
`failed_recoverable | failed_unknown_remote_state` 进入 `credentials_read` 后继续完成；Core 拒绝更换 App ID。头像读取、
远端核对或连接失败时保持 `failed_recoverable`；只有缺少可信 App ID 的 create outcome unknown 继续锁住，不允许创建第二个 App。

## Bot 连接恢复

Host 的 `BotConnection` module 保留 stable LarkChannel，管理首连尝试、timer、故障分类与停止；SDK
拥有成功建立后的同一 WSClient 重连循环。只有原 transport 已结束才交接重试责任。HTTP sender、附件下载
与 safety cache 独立于 WS 是否在线；一个 Bot 的网络等待不阻塞 Host 启动、维护或 Core 代次切换。
关闭使用永久生命周期 token，旧 socket/endpoint/identity 回包不能复活连接。SDK 通过单轮失败事件报告真实
下一次计划；Host 不轮询 SDK 状态，也不把普通 handler error 当成断线。

Core 的 `memberBot.observeConnection` 是身份补写的窄入口，不重写 Owner 或发布时间；同 App 不同非空
Bot open ID 拒绝为配置终态。首连恢复后的 exact 最新 intent 可只在本地完成连接验证与收尾。
历史 Owner 未验证时保持入站连接，暂缓身份观测及 intent 收尾；可信 Owner 入站补验证后继续。传输 ready
结束 Host watchdog；Core 确认失败不能伪装成断网，也不能关闭已在线的传输。
精确准入、失败及 delivery 限制见 [Feishu Channel v17 §5](../contracts/feishu-channel-v17.md#5-连接观测与恢复)，
实施与验证见[连接恢复记录](../versions/v1.72/feishu-ws-recovery.md)。Lark 使用同一 module 和独立 Provider 实例。

<a id="owner-only-入站与会话执行范围"></a>
## Owner 核验、群成员准入与会话执行范围

连接开发者账号时 Core 建立 canonical Feishu Owner。每个 Bot 发布或同 App reconciliation 完成在线配置后，
Provisioner 在再次证明同一 Developer Identity 后，用该 App credential 调用 Application v6 get，并以
`user_id_type=open_id` 读取不可变 `creator_id`。由于 App 创建与 durable freeze 都发生在已证明的 Developer Session
中，该 `creator_id` 就是当前 App 作用域的 `ownerOpenId`；可信 Main Host 在 Bot upsert 的同一 Core 事务冻结
`(account_id, app_id, owner_open_id digest)`。
Owner 解析失败时发布不完成；已创建 App 保持冻结，只能原地 reconciliation，不得创建第二个 App。

新 intent 首次 durable `completed` 后，Main 复用刚激活的 Bot SDK client，以该 App 已冻结的 `ownerOpenId` 发送一张
无操作的私聊欢迎卡；provider `uuid` 从 publication intent 稳定派生。发送失败不回滚 published Bot，completed
credential/连接恢复不补发，也不新增欢迎消息 Outbox 或 receipt。

稳定入站只以本地 `(app_id, open_id)` 证明 Owner，不依赖每条消息的远程身份请求。事件携带的 `user_id` 与
`union_id` 只用于补充 identity、跨 App 归并和冲突检查，不得把首个发送者提升为 Owner，也不存在 Owner
手工核验步骤或 Renderer 状态。Core 无冻结映射或发现冲突时按连接异常 fail closed。
开放平台 Developer Identity 的 `tenantId` 与消息 envelope 的 `tenant_key` 是不同命名空间，不能互相做相等校验。首条
消息由 frozen App 下的 `(app_id, open_id)` 建立信任后，Core 把事件 `tenant_key` 冻结在 canonical
ExternalPrincipal；后续 App/identity/tenant key 任一冲突都 fail closed。
后续事件即使携带 `union_id` 或 tenant `user_id`，也只能用于补充归并和冲突检查，不能替代已冻结的
`(app_id, open_id)`。Owner 仍以 ExternalPrincipal 写入。非 Owner 私聊只允许一次节流提示。未绑定、跨租户或身份无法确定的群成员不进入聚合。

飞书和 Lark 共用 Core 的 `GROUP_GUESTS_ENABLED` 发布开关，当前默认关闭，仅 Owner 可以发起新消息。Main 从 [Host 快照](../contracts/feishu-channel-v18.md)读取开关，界面不提供切换入口。关闭期间，已获授权的群成员也无法提交新消息，会话不展示授权名单。历史消息仍显示原作者。

开关开启后，对于已有活动绑定的群，Core 在 observation 之前按 provider、事件租户和 union_id 归并群成员。Core 生成的群成员 Principal 使用独立的 `rvcgm_` 命名空间。原消息只存内部作者，模型和界面根据这个稳定身份投影姓名，移除授权不改历史。Owner 判定仍以冻结的身份表为准。

Host 发申请卡时按发卡 App 的 open_id 分页取名，发送重试允许重读。Core 在成功结算时写姓名，缺失则用「群成员」。普通入站、模型组装与历史读取不向平台查名。

Core 只从已有的 directory Thread 投影 stable Project Catalog，渠道不得另建 ProjectBinding 目录。卡片只得到 opaque project ID 和 display name，canonical path 始终留在 Core。目录失效或项目退出
当前事实源会标记 unavailable/archived；旧卡点击必须 fail closed。Thread 一旦创建即冻结当时的
`project_binding_kind + project_path`，项目目录变化不能自动改派。

渠道会话 identity 按场景冻结：

- 私聊：`provider + tenant + chat + receiving app`；首次 Owner 消息自动创建 Quick Chat binding generation/Thread；
- 普通群：`provider + tenant + chat`；首次 Owner 显式 mention 选择项目或开始 Quick Chat，此后一个长期 Thread；
- 话题：`provider + tenant + chat + canonical topic`；每个话题独立选择项目或 Quick Chat，并拥有独立 Thread。

这里的“话题”只指父群本身 `chat_mode=topic` 的独立话题群中的 canonical topic。普通群
`chat_mode=group` 内从单条消息开启的 thread 不受支持：事件携带非空 `thread_id` 时，Host 在 observation 前静默停止，
不得把它降级为普通群消息、创建 Topic identity 或向该 thread 投递。独立话题群的 canonical topic 同时使用可回复的根
消息锚点：根消息取自身 `message_id`，话题内回复取 `root_id`；`thread_id` 不得作为飞书 Reply API 的 `message_id`。

精确 `/new` 只在 Owner 私聊中是控制命令。它要求当前没有 collecting aggregate 或尚未完成 publication admission 的入站行，关闭 active
generation，保留旧 Thread，并立即创建新 Quick Chat Thread；控制文本不进入 ThreadMessage、Delivery、Run 或模型。群和话题
不解释 `/new`，也没有 rebind/change-project 命令。

普通群/话题首次 finalize 时创建 `PendingCampBinding`，把原始 Structured Content、targets 和 canonical-first
acknowledgement App 冻结到 FIFO；此时没有 ThreadMessage/Delivery/Run。同一会话后续 Owner mention 复用同一 pending row，
不重复发卡。frozen Bot 把唯一项目卡发回原群或原 Topic；卡片只公开可控的项目显示名，不公开 canonical path。
callback 只信 envelope 的 operator identity 与 clicked message ID，并以 App-scoped Owner open ID、authoritative picker
message ID、nonce、version、expiry、frozen App 和 CAS 防 non-owner、双击与重放。所有 roster/project 前置检查通过后，
同一事务创建 immutable binding/Thread、消费 pending，再把 frozen messages 按 FIFO 提升到统一 admission；随后才通过
durable delivery 异步撤回卡片。项目失效时 Core 保留 pending、轮换 nonce/version 并更新原卡。

Owner 也可在同一张卡选择“开始快速对话”，即使本机没有可用项目。它不是取消或跳过绑定：Core 使用自己受管的
Quick Chat 目录，在同一 resolved 事务建立无 Project Catalog ID 的 binding/Thread，仍完成全部 Owner、卡片和 roster
检查，并提升相同的 frozen FIFO。群/话题继续复用该 Thread，后续不能通过项目选择换绑；私聊及钉钉入口不变。
Migration 132 只放宽 resolved pending 的项目可空约束，保留全部历史字段、行与 FK 引用，其他状态约束不变。

## 入站、聚合与串行准入

Host 转交已验证 Owner 的私聊和显式 @ 队员的群消息。已绑定的群或话题也可转交符合[群成员申请条件](../contracts/feishu-channel-v18.md)的消息。echo、
未 mention 群消息、未知 Bot、群内 `/new` 和不完整 topic identity 在 observation 前停止。多个 App 可能收到同一飞书消息，因此 Core 先写
`collecting` aggregate：

当前消息正文的唯一 authority 是 Lark SDK 已完成单 locale、typed element 与 mention 解析的
`NormalizedMessage.content`。Main 只再删除本轮冻结 target 中尚未由 SDK 删除的受管 Bot mention occurrence；
raw event 继续服务 identity 与诊断，但不得被第二套递归字符串遍历器重新解释成正文。这样每个接收 App 为同一
multi-Bot 消息提交完全相同的 body，Structured mention 仍只由 Core 根据 canonical targets 构造。

```text
observation 1 ─┐
observation 2 ─┼─ canonical payload equality
observation N ─┘
                     │
        canonical mentions complete
             OR all expected Apps observed
                     │
                     ▼
                  finalize
```

第一条 observation 永远不触发 admission、PendingCampBinding 或卡片；finalize 是独立命令。只有完整 canonical mention
映射才能按顺序冻结第一个受管 Bot 为 `acknowledgementAppId`。不同 App 对同一 canonical message 的冻结
payload 不一致时失败，缺少完整映射或预期 observation 时在三秒窗口后 fail closed。聚合只服务 transport
dedup/aggregation，并在终态七天后清理；external message ID 不成为 Thread History 或 reply identity。

Finalize 先重查 Owner、exact binding、项目、已发布 Bot 和群 roster。p2p 自动建立/复用 Quick Chat 后写入一个
durable inbound receipt 行；未绑定 group/topic 只写 PendingCampBinding FIFO。Binding FIFO 只串行 publication admission，
不等待 Agent 执行或外部回复。提升复用与本地用户发送相同的 `CollaborationService` 原子 seam，一次性创建唯一
ThreadMessage 和每目标 waiting Delivery，并立即完成本次入站接收；Scheduler 之后按普通队列 claim 才创建 AgentRun。
永久目标或授权错误终结该入站行并产生 attention delivery。任何 Channel 命令新建 Thread 时，Main 必须在释放数据库锁前
materialize 空的 Published Attachment View，避免首次 claim 与 Thread 文件视图创建竞态。

## 外部引用与模型输入

飞书 `parent_id` 只有在表达可引用的直接父消息时才触发一次当前读取。独立话题群中
`parent_id == canonical topic root_id` 是 structural parent，只证明消息属于该 Topic；Host 不读取 root，也不创建
`ExternalQuote`。p2p/group 的 parent，以及 Topic 中 `parent_id != root_id` 的非 root parent，继续读取一次并创建
`ExternalQuote`。这只取代历史 V1.35-D03 把 Topic structural parent 也当引用的部分；普通 group thread 仍在
observation 前拒绝。

真正读取引用时，Host 对 `text | post` 复用锁定 Lark SDK normalizer，并保留原文 mention；`post` 只选择一个
locale、只按 typed element schema 渲染，不能递归收集 `tag`、identity 或所有 locale 字符串。读取失败使用确定性
不可读取文本。被引用消息不单独进入 Thread，飞书来源 ThreadMessage 的 `replyToThreadMessageId` 始终为空，也不维护
`externalMessageId -> ThreadMessageId` 投影。

Core Context projector 把 ExternalQuote 通过标准 agent-facing projection 放入对应 `RUN_INPUT.messages[]` 项，并以
内部 `author_type=external_principal` 保留来源身份；公开模型消息按 [Message Senders v2](../contracts/message-senders-v2.md) 把 Owner 投影为 `user/user`，把已发布的群成员消息投影为 `channel_member`。Host 没有 prompt override，Agent 不接触 open ID、
union ID、tenant key、chat ID 或 external message ID。

## 群成员申请与授权

聚合完成且目标确定后，Core 检查群授权。未获允许的成员在群内共享一份申请。申请只保存按绑定冻结的消息，不阻塞已允许的人和 Owner。发卡位置固定在创建申请的群或话题。Owner 允许后，各项回到原绑定的队列，附件才允许下载。归档或删除受理只清本绑定。删除时保留关闭的绑定，原卡可以继续服务其他话题。

授权按群长期有效，换绑项目后仍有效。被允许的人可调用这个群所有已绑定会话中的队员。执行沿用队员已有的 Runtime、工具和本机文件权限，可能读取项目外文件及其他会话的公开消息，公开回复和附件全群可见。名单移除只影响新请求。详细状态和回收规则见 [Channel Storage v4](../contracts/channel-storage-v4.md)。

## Bot roster 与 Thread membership

普通群 Thread 首次创建使用本地已知在群的全部已发布 Bot。成功的名单结果与进出群通知通过现有 `camp.member.add/remove`、`feishu` source binding 和 reconciliation generation 同步线程成员。

独立话题群的父群 roster 是其全部 Topic Thread 的动态默认协作队员池。新 Topic Thread 首次创建时使用当前全部
present/published Rovai Bot 建立 membership，但首条消息仍只为明确 mention 的 targets 创建 waiting Delivery；因此“本轮
初始目标”和“Thread 可协作队员”是两个独立集合。父群新增 Bot 后，进群通知或成功的名单结果通过同一 membership source 把它加入新旧
Topic Thread；移出 Bot 后，从下一次 AgentRun 起不得再以它为目标，历史消息、历史 Run、Thread 和冻结项目不变。

普通群只有有效 @ 入站和确认项目绑定或快速对话会查父群名单。Host 先提交原消息，Core 要求刷新时再逐个对已发布 Bot 调用 `isInChat`，同群共用在途读取。成功结果写入，失败项保留上次状态。收到消息的 Bot 直接记为在群。整轮失败最多退避重试一次，然后用本地名单继续。绑定群的进出通知即时更新该 Bot 和线程成员。

桌面输入、转派、排队开工和重试直接使用本地成员。话题父群仍按既有代次投影。名单允许短时过期，下一条 @ 或进出通知会校正。离线漏收退群时，此前的转派可能在本地执行一次，群回复按普通发送失败处理。群名与群类型共用一次查询，设置页仅显示本地状态。[Channel Host Maintenance v7](../contracts/channel-host-maintenance-v7.md)


## 输出、恢复与秘密

共享 Host tick 按 [Channel Host Maintenance v7](../contracts/channel-host-maintenance-v7.md) 使用直接参数与响应，
不生成 commandId 或永久 poll 回执；超时、投影、FIFO 提升和 delivery 领取仍原子提交。Main 按需调度，由入站、状态变更卡片、Bot/roster 和 settlement 显式唤醒；active 状态下只有 Run started/terminal 与
当前 `opening | active | terminal_pending` 执行卡对应的 live Runtime event 进入事件快路径，其他 Run 和事件忽略。
Core 返回 provider-scoped `hasOutstandingWork`，只有为真时才保留十分钟 one-shot watchdog，为假立即休眠。终态另有
跨过 900ms quiet window 的 one-shot，短重试按 `availableAt` 唤醒。启动恢复先执行 Core tick，不先扫描全部历史群；
普通群从待恢复的 @ 入站按需读取名单，话题群的投递可依照既有代次要求读取父群。事件丢失仍依靠持久领域事实和 watchdog 恢复，真实入站、绑定、
admission 与 delivery settlement 的防重不变；历史 tick 回执不清理。

`project_selection` 是唯一不依赖普通 inbound receipt 的 delivery：它关联 exact PendingCampBinding，使用冻结的
acknowledgement App 直接发送到原群或原 Topic。payload 只有会话显示名、opaque 项目选项、nonce/version 与
`send | update | recall` operation，以及只用于 presentation 兼容恢复的 `cardRevision`；重启、重试和后续 pending 消息都复用同一 pending authority 与 Bot。当前 pending
version 对应 sent send/update 行的 external message ID 是唯一权威卡；Core 提交后即失权，recall 失败不会重新开放。Host
tick 会把旧 private picker 先失权并排入 recall，再在原 conversation 生成 replacement picker；当前 version 的旧
`cardRevision` 若已有 external message ID，则轮换 version/nonce 并原位更新到当前 revision；若未落地的 `send` 以
`format_error` 且无 external message ID 终结，则只轮换并重发一次。当前 revision 的同类失败不自动重发，避免持久错误形成循环。

Core 只从已提交公开 ThreadMessage、Managed Attachment authority、AgentRun 公共 Evidence 和请求状态生成
`ChannelDelivery`。Outbox 使用 priority、lease、attempt、退避和稳定 dedupe key；Main 发送成功后回写外部消息 ID，
网络错误不会回滚 ThreadMessage。queue ack 只在真正排队时出现，admission 后删除或 recall，不替换为“已开始”。
Agent 永久输出使用实际作者 Agent 的已发布 Bot；作者 Bot 不可用时不冒充其他队员，而是生成独立 attention。
产品不提供 AgentRun 业务重试或 decline 操作面；Run 失败不回滚已完成的入站接收，也不阻塞同一 Binding 的后续 publication。

入站 Request 直接领取的 Run，以及这些 Run 通过公开 A2A 消息触发的后续 Run，沿同一 Thread 的消息来源与 Delivery 链
归属到该 Request 的渠道会话，并各有一个 Core-owned execution console identity。Request 已完成也不截断这条链；
Host 由后续 Delivery batch 领取、Run 启动和终态事件唤醒，以投递执行卡及待发正文。飞书 Card 2.0 只承担状态入口。收起态只显示 Owner callback“显示最近输出”、直接 `open_url`“打开执行台”和 Owner callback
“停止执行”。终态移除停止入口。最近输出只在 Main 的 per-message 内存状态中展开最后 30 个公开正文/安全 command；
正文直接显示，每条 command 使用默认收起的 Card 2.0 原生面板，标题为状态符号与 `$` 安全 command。command 标题按约
72 个显示列保留首尾，面板只显示最多两行既有安全 `publicResult`；Main 不从 raw Evidence 或工具输入生成结果。最近输出
无分页，并继续受 50-element/24 KiB 卡片预算约束，超限从最旧项淘汰。Main 重启恢复收起。所有 upsert、callback 与
recall 共用 per-card 串行队列。

动作区只有“打开执行台”使用蓝色 `primary` 层级；最近输出保持默认样式，停止保持危险样式。按钮都填满等权列，
`column_set.flex_mode=stretch` 让宽端保持同行、手机或其他窄端由飞书客户端将每列拉伸成独占整行。Host 不维护按设备
分叉的卡片 JSON。最近输出内的安全 Command 继续使用默认收起的原生折叠面板，不受动作区布局变化影响。

“打开执行台”不进入 Host callback，也不识别飞书操作者。Main 仅在卡片第一次发送且 `ExecutionViewService` ready 时，
把当时的私有 LAN IPv4、全局用户端口与新随机 Token 拼成固定 URL；卡片后续更新只复用该字符串。IP/端口变化不扫描、
补发或改写旧卡，服务恢复也不补按钮。能够取得链接、访问该局域网且 Token 仍有效的人均可查看，因此该入口不是
Owner-only 权限面。

`ExecutionViewService` 是 Desktop Main 唯一的全局 HTTP/SSE listener。缺少设置文件时默认开启、默认端口 8765；
有效持久设置始终优先，设置内容无效或不可读取时失败关闭。默认开启只表达配置意图；Main 只有从权威渠道设置快照
确认至少一个渠道 Bot 当前为 `published` 才允许绑定。没有已发布 Bot 时不解析网卡或创建 server；首个 Bot 发布后自动
尝试监听，最后一个退出已发布状态时关闭 listener、终止流并撤销内存 Grant。服务自动选择 RFC1918 IPv4，只接受设置页
显式选择的 1024–65535 端口，不自动漂移。Token 明文只出现在 URL fragment 与页面内存；Main 只保存
hash 和冻结的 `ChannelConversation/App/Thread/Agent/focusRun/maxRunCreatedAt` scope。服务关闭、卡片 recall 或 Main 重启会
撤销内存 grant；不建立持久 Capability/撤销领域。

浏览器先取当前 snapshot，再以 Fetch Streaming 建立 SSE。Main 每次都把冻结 scope 交给 Core，Core 复核 focus Run、
渠道/App、Thread、队员、成员关系和历史上界，并只返回同 Thread/队员且不晚于 focus Run 的公开投影。Main 继续复用 shared
execution grouping 与 result projector，把公开正文和连续操作组投影为页面所需的最小 shape；reasoning、完整工具输入、
原始 patch、任意文件、终端/写入/审批能力、Cookie、Token 和敏感环境变量不跨出进程边界。网页使用当前双主题与连续时间线，
外部触发者固定显示“你”；AgentRun、连续操作组和每个 Command 使用独立嵌套 disclosure，文件变化逐文件展开，不提供分页。

“显示最近输出”和“停止执行”仍通过 callback envelope 的 operator、冻结 App 与 authoritative external message 做
Owner 校验。停止命令还校验 exact AgentRun 仍可取消，Core 只结算这一条 Run；Main 不直接操作 Runtime 或扩大到整轮。
SDK event ID 继续承担 callback 防重。可响应故障返回安全 Toast；Host 或设备离线时
不承诺自定义飞书提示。

Core 既有 `terminal_pending / terminal_sealed` 与不可变 terminal snapshot 用于安全读取和历史兼容。v10 飞书卡不提供双层折叠或终态分页。钉钉只消费共享的安全 command 标签，不消费飞书折叠结果。同一 ChannelConversation
中同一队员的后继 Run 真正开始后，Host 撤回其更早且已封存的执行卡；旧 Run 仍在执行时保留停止入口，待它封存后撤回。
排队未领取的 Run 和新 root request admission 均不触发执行卡撤回。Core 等待在途更新，并把 target revoked 当作幂等成功；
执行卡不是 ThreadMessage，也不参与请求业务 settlement。

公开 Agent 正文新建无标题 Card 2.0，不覆盖控制台、queue ack 或其他正文。正文下方的“发送给”行只消费 Core 从公共
ThreadMessage 冻结的 `effective_recipient_ids_json` 提取的有序 A2A 接收对象及 Structured CurrentUserMention；
旧消息的未发送投递仍可从历史 MessageDelivery 恢复。多个原生 @ 用空格分隔。飞书专用正文从
Structured Content 排除 CurrentUserMention，不改写源消息、Renderer/Agent Context，不按字面 `@你` 删除文字。
卡片顶部的回复摘要只沿 ThreadMessage 的 `reply_to_camp_message_id` 读取同 Thread 的直接父消息，最多 3 行/240 个 Unicode
字符，不读取 Human body cache 或嵌套 ExternalQuote，也不从 Topic root 推断关系；引用作者与摘要按静态文本转义，不触发 @。
无关系不显示，父消息不可用只显示占位。Owner 名称只在 canonical Principal 与作者 Bot 账号匹配时使用该账号名称。
原生 Bot ID 来自与作者同账号的已发布绑定，Owner ID 来自原 Principal 在发送 App 下的映射；缺失时显示静态名称，
不猜身份。正文中的原始 `<at>` 标签不获得通知能力。提及只展示/通知，不参与 A2A dispatch 或创建新 Run。
长正文按 24KB 卡片预算完整拆分，每片仍回复同一 Topic root，仅第一张显示回复摘要，只有最后一张展示接收对象；Main 使用同 Bot SDK client
发送 interactive，并以 delivery/分片稳定 UUID 覆盖飞书一小时内的重试去重。旧未发送 delivery 在 claim 内升级投影，
已发送卡不回填；钉钉保持原输出格式。详细恢复及字段见 [Feishu Channel v6](../contracts/feishu-channel-v6.md#4-永久公开正文与接收对象)。
公开 ThreadMessage 的 available
Managed Attachment v2 引用逐个生成原生 image/file delivery：Main 发送前经 Core 重新解析 authority，并在读取后复核
字节数与 digest；正文先终态，附件按 ordinal 依次发送且独立重试。单个附件最终失败只追加 attention，不重放正文或
已成功附件。请求 settlement 只等待 terminal Turn 与永久正文、附件、attention；queue ack、控制台及 recall 不阻塞 FIFO。

Core Snapshot 保存 pending aggregate、transport conversation 和 delivery 恢复事实，Main 启动后恢复所有 published
Bot 长连接、过期 lease、collecting finalize 与 Outbox。Renderer snapshot 在 Main 中剥离这些 Host-only 字段。
Main 的 `ChannelHostLifecycle` 等待 Supervisor 的 Core authority 与请求能力同时就绪后启动 Host；同 generation
不重复启动，authority 丢失后停止，新的 ready generation 恢复同一 SQLite 绑定和凭据。shutdown 后禁止重启 Host。
Host 为连接阶段、SDK policy reject、归一化 message 和 Rovai handler 接受/拒绝记录结构化诊断；所有 App/message/chat
identity 都先摘要，消息正文与外部用户 ID 不进入日志。当前 SDK 在执行 mention 策略前归一化消息，且没有归一化前的 raw-event hook。如果平台投递未 @ 的合并转发，SDK 原生展开可能先读取一次消息详情。该回调不触发群资料或名单查询。
每个 App Secret 只以稳定 credential ref 关联 Bot。Developer Session Cookie jar 和 App Secret 明文存于同一个
`rovai.sqlite`，只允许 Core/Main 读取；Renderer、日志、Agent Context 和诊断输出仍不得获得 raw payload。Main 启动时通过
一次 `channels.credentials.listPublished` 批量加载所有 Provider 的 published Bot credential，并把运行期对象分发给各 Host；
普通收发与重连不逐 Bot 查询。旧 `.bin` 不读取、不解密，只允许 Main 按严格已知文件名 best-effort 删除。断开账号只删除
Developer Session；已发布 Bot credential 与 WebSocket 生命周期保持独立。

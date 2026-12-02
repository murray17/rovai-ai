---
document_type: architecture
architecture: dingtalk-channel
authority: dingtalk-channel-component-and-authority-boundaries
status: accepted
last_updated: 2026-11-08
---

# 钉钉渠道架构

Pi 原生问答完成后，既有 Outbox 更新原卡，消费 Core 保存的问题与首次成功答案的有限预览。
公共正文与操作者私有提示使用相同结果文本，避免清理错误时退回仅有“已发送”。继续使用现有官方 Form 模板，
其描述最多两行，不能视为与飞书/Lark 相同的多行展示。精确行为见
[Native Interactions v1](../contracts/native-interactions-v1.md#钉钉只读结果卡)。

字段、状态、Renderer 管理入口和恢复合同见 [DingTalk Channel v14](../contracts/dingtalk-channel-v14.md)，当前异步入站/外发语义见
[Channel Message Bridge v1](../contracts/channel-message-bridge-v1.md)，credential 与 Developer Session 持久化见
[Channel Storage v3](../contracts/channel-storage-v3.md)，共享 Thread admission、membership 与
模型输入分别继续由 provider-neutral 渠道核心、
[Camp Membership v4](../contracts/camp-membership-v4.md)和
[ContextManifest Evidence v45](../contracts/context-manifest-evidence-v45.md)拥有。取舍理由见
[v1.36 决策记录](../versions/v1.36/decisions.md)和
[V1.37-D09](../versions/v1.37/decisions.md#v1-37-d09)、
[V1.37-D10](../versions/v1.37/decisions.md#v1-37-d10)、
[V1.37-D11](../versions/v1.37/decisions.md#v1-37-d11)、
[V1.37-D12](../versions/v1.37/decisions.md#v1-37-d12)、
[V1.37-D13](../versions/v1.37/decisions.md#v1-37-d13)、
[V1.37-D14](../versions/v1.37/decisions.md#v1-37-d14)、
[V1.37-D15](../versions/v1.37/decisions.md#v1-37-d15)、
[V1.38-D01](../versions/v1.38/decisions.md#v1-38-d01)与
[V1.38-D02](../versions/v1.38/decisions.md#v1-38-d02)。

## 组件与权威

Pi 问答接入既有 App/Stream 与 ChannelDelivery，不引入 DWS、个人 OAuth 或专属问卷服务。
Core 复用 [Native Interactions v1](../contracts/native-interactions-v1.md#渠道投影与答复)的 Owner、卡片、Run/epoch
与答案校验；Main 只转换平台卡片/回调。每条原生请求独立创建 outTrackId，不将后续 input 关联到旧选项或
刷新旧卡展示新题。单选使用官方 Form 的平铺 `CHECKBOX_GROUP`。模板适用企业范围和真实客户端表单仍需独立验收，
当前候选及限制见[渠道实施记录](../versions/v1.72/pi-native-channel-interactions.md)。

```text
Renderer 渠道设置
  └─ typed Preload API
       └─ Electron Main / ChannelSettingsCoordinator
          ├─ Feishu Channel Host（既有）
          └─ DingTalk Channel Host
             ├─ Developer Web Session / staged Cookie jar / 官方 SSO
             ├─ closed Console API Gateway / PNG multipart
             ├─ Member Bot Provisioner
             ├─ SQLite Channel Store Client：Session/credential 原子提交与批量读取
             ├─ 每 App dingtalk-stream Client
             ├─ App-only Open API：roster、Markdown、媒体上传、图片/文件、AI 卡片与 Robot recall
             ├─ inbound/card normalization
             ├─ 共享 ExecutionViewService：固定 LAN URL / 内存 Token / SSE
             └─ durable ChannelDelivery worker
                              │
                              ▼
                         Rust Core
             ├─ provider-specific account/session/credential/publication/Bot identity
             ├─ provider-neutral Bot/Owner directory
             ├─ ExternalPrincipal / ExternalQuote
             ├─ conversation binding / PendingCampBinding
             ├─ durable inbound receipt FIFO
             ├─ unified atomic Thread admission / membership
             └─ execution console / ChannelDelivery outbox
```

Renderer 只呈现 Provider snapshot 和显式 Owner 动作。它不接触控制台 Cookie/Token、AppSecret、Session 原文、控制面输出、
transport conversation 或 pending aggregate。Main 拥有外部网络和运行期秘密；Core 在 `rovai.sqlite` 中拥有明文持久
Session/credential 以及业务 identity、项目/Thread、admission、
membership 与 Outbox。DingTalk Host 不直接创建 ThreadMessage、Delivery 或 AgentRun。

## Developer Web Session 与控制台 API

Main 的 `DingTalkLoginProtocol` 从后台入口获取本次认证上下文，经独立 Login Transport 初始化二维码、串行查询结构化状态，
本地生成 QR PNG 并完成平台 SSO。普通扫码不创建浏览器页面、不导出 Canvas 或匹配文案/CSS；请求与 Cookie 共用非持久 Session。
协议调查与实测限制见[登录协议调查](../research/dingtalk-login-protocol.md)。
只有结构化结果要求额外交互时，同 Session、无 preload/Node 的 sandbox `WebContentsView` 嵌入 Dialog 内容区；
Renderer 只传可见矩形，不获得页面或 Session 控制权，不自动替用户选择企业。
不打开系统浏览器或独立可见登录窗口。取消、完成和父窗口退出会清理页面及隐藏 host；取消是无告警的 no-op。
`/baseInfo` 的 `corpId + staffId` 仍是 Owner 身份。
Rovai 不需要预注册 OAuth Client、loopback、设备授权、token broker、第三方 Client Secret 或用户 Chrome Profile。
平台 SSO 的 OAuth 页面只是平台自身的登录实现，不是 Rovai 的另一条授权链。

`ElectronDingTalkDeveloperSessionService` 拥有非 persist Cookie jar、staged 账号切换、身份串行校验和 SQLite revision/CAS。
接口扫码使用同一个 API jar 完成身份确认；额外交互/浏览器续接后将允许字段/域名校验的 Snapshot 恢复到 API-only jar，
核验身份后接管。每个异步步骤受当前 attempt/generation 和独立请求、扫码、交接、身份、整体期限约束；
先投影 inspecting_identity，再查询 `/baseInfo`。corpId/staffId 必填，名称取首个有效展示别名，可为空但不放宽绑定归属。
Cookie schema 2 保存
session、host-only 与原始安全/过期属性，不延长有效期。旧 schema-1 OAuth Profile 保留到显式重连成功后原子替换，
不得将其伪造为 Cookie 或用于 OAuth 请求。

`DingTalkDeveloperGateway` 只允许 reviewed operation/argument，经固定 `open-dev.dingtalk.com` 的内部 console API
创建和配置应用。Cookie 中的 access_token 按官方网页协议解码一次、编码一次进入 query；CSRF 与 Cookie 仍在同一个
Main jar 内。所有完整 URL、Cookie、Secret、response body 与远端错误文本均不得进入公开错误、日志、Renderer 或命令行。
头像为 Main 受管 PNG，使用封闭 multipart 上传，不把文件路径/Secret 传入 Renderer。
未知 wire shape、redirect、超长响应、timeout 与取消均有明确边界；不自动重放 mutation，不回退 OAuth/MCP。
控制台内部协议存在漂移风险，不能把它表述为公开 OpenAPI 稳定承诺。Gateway 仍是 Main Adapter，不是 Core domain API。

Desktop 包只携带 Rovai 自己的 Core 与 CLI sidecar，不含第三方钉钉可执行文件、压缩载荷、许可证资源、版本/SHA allowlist、
重签排除或子进程协议。macOS 打包门禁会拒绝出现 `dws`、`dws.gz` 或 `dws.exe`；Windows extraResources 同样只列 Rovai
sidecar。Stream 从始至终由 Main 内的 `dingtalk-stream` SDK 直接连接，不经过本地转发进程。

切换账号时旧 Session 保持有效：Main 在独立 staged jar 完成新登录并读取完整
`corpId/userId/userName/corpName`，再调用 `channels.dingtalk.account.commitConnection`，由单一 SQLite 事务同时替换当前
Developer Session 与 connected account。Core 失败时只丢弃 staged jar，旧 SQLite/内存 Session 均不变。Cookie 轮换
通过 Session revision CAS 保存；失败的轮换结果暂存在 Main，下次先回读 revision 并补存，不能覆盖新账号或复活断开状态。
执行需要开发者身份的操作时，从 SQLite 恢复同一 Cookie Snapshot；明确登录拒绝时先允许官方 SSO 在隐藏窗口续接，不承诺固定有效天数，也没有 Rovai refresh token。
断网、timeout、未知响应和 SQLite 失败保留 Session；本地加载失败必须可重试，不缓存成未登录。
只有明确没有 Session、SSO 无法续接的登录失效或身份漂移时才按 account/version expire。断开/明确过期仍在 Core 同一事务
删除当前 Provider Session 并更新账号状态，不关闭、迁移或删除已发布 Bot。显式连接/断开或 Host stop 使在途的开发者身份验证失效。

## 队员应用发布

一个 Agent 对应一个 immutable 内部应用机器人：

```text
agentId
  ↔ publicationIntentId
  ↔ unifiedAppId
  ↔ appKey
  ↔ robotCode
  ↔ credentialRef
```

新建应用描述使用与飞书一致的 `Rovai AI Teammate · <teamRole>`，无角色时回退为“协作者”；钉钉控制台可按既有
字符白名单把中点规范化为空格。completed credential 恢复仍是同一 App 的只读恢复，不为了更新描述修改或重建远端应用。

发布前复核 Web Session 与 intent 冻结的 `corpId + userId digest`。只创建普通 `appType:2` 企业内部应用，不套用 AI 模板。
创建前提交 durable account_verified fence，重启时该状态缺失 App ID 就停止自动创建；取得 `unifiedAppId` 后，必须在读取
Secret 或任何后续 mutation 前由 Core durable freeze。冻结回执失败仍保留已知 App ID，失败事务携带该 ID，不重新创建。
后续读取现代 App credential、经 console 上传队员头像、先开启 bot 能力再配置 Stream Robot、加入
`qyapi_robot_sendmsg`、`qyapi_chat_manage`、`Card.Instance.Write`、`Card.Streaming.Write`，再冻结初始 draft ID、提交
Owner-only 可见范围的 1.0.0、按远端 approval mode 显式选择审批人或发布、回读冻结版本 release status，再启动 Stream
并创建官方 AI 卡片模板实例。每一步推进持久 publication intent，重启或失败只能从同一 App 恢复。
App credential 与 `credentials_read` 必须通过 `channels.dingtalk.publicationIntent.storeCredential` 在同一 SQLite 事务提交；
不能先写 Main 文件再单独推进 intent，也不能在后续失败时换 App。

completed intent 不替代本地 credential 可用性检查。重试先读取 exact ref；缺失时只以原账号和原 App 的 completed resume
路径回读 Secret/Robot/版本，由 Core 核对 exact published binding 后补写 SQLite。该事务保持 completed 和发布水位，
不重开发布、不改变 Bot identity；恢复失败后仍可重试同一 App，不创建应用或新版本。

Gateway 规范化 console 的数字模式/状态、grouped scopes 和无 data 的成功响应，不在上层猜测字段。
没有额外 business event code 时只使用 SDK Robot/Card topics；未验证事件订阅保持关闭。
`DING_BPMS + requiredApproval:false` 映射 `NO_APPROVAL` 可直接发布；`SELECT_APPROVER` 必须把远端候选人投影到 Rovai Dialog，由 Owner 明确选择后继续；`AUTO`
按远端事实处理。提交审批后若状态仍为 audit/review，intent 停在 `awaiting_approval`，不是失败。publish 请求超时或返回
错误时先读冻结 version status；已 release 就收敛成功，不能重复发布。App current version 自动进入新 INIT draft 不等于发布失败。
不自动确认敏感权限，不扩大可见范围。只有 create outcome unknown 且没有任何可信 App ID
进入永久自动重建锁；一旦 identity 已冻结，所有失败都只能恢复原 App。

首次发布在 durable `completed` 之后，用刚建立的 App Open API 向已确认 Owner `userId` 发送一张无操作的私聊欢迎卡；
`outTrackId` 从 publication intent 稳定派生。该通知失败不改变发布事实，completed credential/Stream 恢复也不补发，
因此不增加独立 Outbox、receipt 或应用重建路径。

## Stream、卡片与输出

每个 published App 独立建立一个 `dingtalk-stream` Client，只订阅 SDK 的 Robot/Card topic。callback handler 先以当前
message ID 返回成功 ACK，再把 JSON parse、identity validation 和 Core admission 放入 microtask；慢业务不能占用 ACK
窗口。SDK connect() 即使失败也可能 resolve，readiness 必须检查 connected，不能依赖 registered；并发启动共享同一次
有界连接检查。连接失败/超时会从 registry 删除 client 并断开，stop/替换后的迟到 callback 不进 Core，其他 App 不受影响；App credential 在启动时经共享批量查询从 SQLite 进入
Main 内存，运行期不逐消息读取。

Open API 只接受 `appKey/appSecret` 换取短期 access token。群 roster、群/私聊 Markdown 和卡片操作都使用
固定 API origin 与有界 timeout。AI 卡固定使用钉钉内置通用模板 `382e4302-551d-4880-bf29-a30acfab2e71.schema`，
用户无需选择、创建或发布模板；
群聊永久正文使用 `POST /v1.0/robot/groupMessages/send`，私聊使用
`POST /v1.0/robot/oToMessages/batchSend`。群接口只提交其公开 schema 中的 `robotCode`、`openConversationId`、
`msgKey` 与 `msgParam`；不把不受支持的 `atUserIds` 伪装成原生提醒，正文中的 `@你` 只保留公开文本语义。
`callbackType=STREAM`、`supportForward=false`。项目卡、“显示最近输出”和“停止执行”的 callback 仍须由 Core 校验
exact App、Owner userId、outTrackId、nonce/version 或 AgentRun；卡片 payload 不能直接改变项目或执行状态。
模板动态按钮使用官方 `msgButtons`：callback 以 `text/color/id/request` 表达，URL 入口以
`text/color/url/iosUrl` 表达。真实通用卡片 callback 的 `content.cardPrivateData.actionIds` 是模板内部节点 ID，不会回传
`msgButtons[].id` 中的业务 action；选中按钮文本位于 `content.cardPrivateData.params.text`。Main 只提取有界按钮文本与
exact `appKey/outTrackId`，Core 再从当前权威项目卡 delivery 或 execution console 恢复唯一 action，最后仍由原业务命令
校验 Owner、卡片实例、nonce/version 或 Run 状态。按钮文本本身不是授权。旧的 versioned action id parser 仅作兼容；
自造 `title/action` 对象即使创建 API 返回成功也不会被客户端渲染。

AI Card 投递同时产生两种身份：稳定 `outTrackId` 只用于卡片更新和 callback authority，投递 result 的 `carrierId`
只用于 Robot message recall。Main 将两者分别结算为 `externalUpdateMessageId` 与
`externalDeliveryMessageId`；Core 的 execution console 只保存前者为当前外部卡片，recall claim 从同一 console 最近一次
成功初始投递恢复后者。排队卡没有更新身份，其 recall claim 只暴露 carrier。不得把 outTrack 猜成 processQueryKey，
也不得在 carrier 缺失时更新一条结束文案冒充撤回。

卡片创建时若取得 LAN URL，才显示“打开执行台”，链接指向限定范围的只读视图。卡片不使用 streaming/page callback。
每个 Run 的 Main 内存状态冻结首次创建时的 LAN URL、最近输出开关、最新公开 source 和卡片摘要，delivery/callback/终态按 Run 串行。
执行中另有“最近输出”和“停止”入口，终态移除“停止”。收起时公开 Evidence 变化不更新卡。打开入口是直接 URL action，不做 Owner callback；最近输出最多 30 条，
安全 shell command 使用状态符号、`$` 与约 72 显示列的首尾截断。内置 AI 模板只提供整个输出区的展开状态，Main 不模拟
逐 command 折叠，也不投影 command result。停止只调用 DingTalk Host 的 exact-run Core 命令。共享 `ExecutionViewService` 用 immutable scope 向 Core 读取
同 Thread/队员、不晚于 focus Run 的公开历史并以 SSE 更新，不提供写入口。正式 Agent 输出仍是新的 Markdown 消息；有语义
父消息时，Core 冻结同 Thread、较早且未删除父消息的有界摘要，Main 以 blockquote 明示“回复”，但不声称 native reply。
网络失败只结算 Outbox，不回滚 Core 消息。超长正文不得在一个 delivery 内分片发送；只有每片拥有独立 durable Outbox、
顺序和重试身份后才开放。

Agent 显式附件复用同一 durable Outbox 和 Core 的 `desktopOpenTarget` 授权读取：Main 仅对 managed 文件核对大小与摘要，
Source Ref 以精确消息归属取回本地文件；图片走 App 媒体上传和 `sampleImageMsg`，平台列出的六种普通文件格式走
OAPI multipart 媒体上传和 `sampleFile`。群与私聊沿用当前 Bot 的 Robot OpenAPI 目标，成功后只保存平台返回的
`processQueryKey`；失败交给 Core 已有的有界重试或附件提示。HTTP 状态与本地传输错误类型决定 retryable，
不通过错误文案猜测。Robot send 没有已采用的客户端幂等键，响应丢失后重试可能重复投递；真实租户验证前，
不能把 fixture 通过表述为平台文件收发验收。

同一 ChannelConversation 中同一队员的后继 Run 被领取并开始后，更早且已封存的执行卡使用按 group/p2p 选择的
Robot recall API 与持久 carrier identity 真正撤回，成功后撤销内存 URL grant。不得用“此执行记录已结束”文案替代撤回。
旧 Run 仍在执行时保留卡片与 Owner-only exact-run 停止按钮，待它封存后再撤回；其他队员的卡片互不影响。
只有真正进入 FIFO 的请求发送排队 AI Card，admission 后使用同样的 carrier identity 撤回，不更新为“已开始”或结束占位。
排队未领取的 Run 与新 root request admission 均不触发执行卡撤回；最新 Run 的终态卡在同队员后继 Run 开始前仍可见。

## Core 复用与入站准入

Migration 122 为钉钉增加 account/publication/Bot/Owner identity 表，同时建立 provider-neutral directory view；Migration
123 把旧发布意图的 helper 模式无损迁移为 `direct_open_platform`；Migration 150 允许账号展示名为 NULL，
保持身份约束、已有关系、触发器及原子回滚。共享渠道
对象始终携带 `provider=dingtalk`，因此不会与飞书的 app、tenant、conversation 或 roster namespace 相撞。

入站顺序固定为：

```text
Stream callback fast ACK
→ normalize exact appKey / robotCode / corpId / senderStaffId / msgId
→ classify p2p/group, ignore opaque openConvThreadId/openThreadId, reject explicit group topic identity
→ require exact Stream binding + matching robotCode + isInAtList
→ Core verify Owner from appKey + userId digest
→ p2p exact /new OR every receiving group App immediately observes into one durable incomplete aggregate
→ 3-second callback collection, then replay the ordered observed set as canonical complete
→ finalize (on roster_sync_required, reconcile that group and retry finalize once)
→ PendingCampBinding or existing binding FIFO
→ shared attachment download/import readiness (when resources exist)
→ CollaborationService atomic external-channel admission
→ ThreadMessage + target Delivery(ies); inbound receipt completed
→ unified Scheduler claim → AgentRun
```

私聊按 receiving App 建 Quick Chat；精确 `/new` 只旋转该私聊 Thread，不创建触发消息或 Run。同组织内部群通过“添加机器人”
安装的 App Bot 才属于支持的群入口；普通成员形态的钉钉普通群/外部群不会投递 Robot Stream callback，Main 不通过成员
账号或轮询旁路读取。支持群的首次有效消息在原群发送
一张项目卡，可选择 opaque project ID 或直接建立 Quick Chat，随后处理原消息；绑定不可换绑。Owner 仍是 ExternalPrincipal，不获得本机
`local_user` 权限。reply 只冻结为本次消息的 ExternalQuote，引用附件只保留摘要；本条消息中的资源进入共享附件链路。

群 callback 由 exact credential-bound App Stream、已校验的 `robotCode` 与 `isInAtList=true` 共同证明 receiving Bot。
`chatbotUserId` 与 `atUsers[].dingtalkId` 都是 opaque provider identity，真实 callback 可能使用不同编码，二者不得再做
相等判断；普通成员 mention 也不得推导 Agent target。多 Rovai Bot 由多个独立 App Stream 的真实接收事实证明，每份
callback 立即合并到同一 SQLite aggregate，目标按首次持久观察顺序冻结，首观察 App 唯一负责 acknowledgement 与项目卡。
Main 正常存活时在 3 秒后提交完整集合；Main 重启错过定时器时，Core 在 deadline 后以非空且相等的 expected/observed
集合自动封口。两条路径都只能产生一个 durable inbound receipt、一个 ThreadMessage 与有序目标 Delivery 集；迟到 callback 不重复发布。
私聊不依赖 `isInAtList` 或 mention identity，继续直接进入 Quick Chat。

附件状态、重试、Core 文件导入与 FIFO 复用 [Channel Message Bridge v1](../contracts/channel-message-bridge-v1.md#inbound-attachments)。
钉钉适配器从 `richText` 提取用户正文，图片按原节点位置作为附件资源；Core 发布 ThreadMessage 时清理
目标 Bot 的文本 `@`，保留结构化 MemberMention，多 Bot 共同摘要仍使用清理前的标准化正文。
附件用首观察 Bot 的 `downloadCode` 和 `robotCode` 换取 HTTPS 下载地址，
不向存储地址传递 App token。多 Bot 的 grant 不进入共同内容摘要，原接收 Bot 与资源授权保持绑定。
同一消息全部附件就绪前不发布 ThreadMessage 或 Agent Delivery；终止失败由正常 attention 路径提示用户重新发送。

读取成功时，群名单使用远端机器人列表与本机已发布钉钉 Bot 的交集，通过既有 membership generation 和 source binding 同步。读取失败时保留本地名单，实际收到群消息的 Bot 视为在群。

<a id="当前-feature-gate"></a>
## 当前管理入口与能力 Gate

Renderer 渠道设置已开放钉钉管理入口：Snapshot 中的飞书、钉钉 Provider 都进入同一可选择 Tab、连接、账号与队员 Bot
管理路径。入口可见不扩大 Provider 能力，未具备平台证据的子能力仍按下表分别关闭。

| 能力 | 当前状态 | 解除条件 |
| --- | --- | --- |
| Owner 私聊 | enabled | 真实租户 Web Session、Stream 与回复验收 |
| Owner 同组织内部群显式 `@` | enabled；Bot 必须由群“添加机器人”入口安装，普通成员形态的普通群/外部群不产生 Stream callback | 真实群 roster、项目卡和输出验收 |
| 同消息直接多 Bot | enabled；多个 exact Stream callback durable 合并为一个根请求和有序多个 AgentRun，正常 3 秒封口，重启后按 SQLite deadline 恢复；Renderer 可管理对应 Bot | packaged 桌面端/手机端真实多 Bot callback 与顺序证据继续作为能力验收，不关闭整个管理入口 |
| 话题/Thread | disabled；`openConvThreadId / openThreadId` 是普通 callback 可能携带的不透明路由元数据，不作为 Topic 证明；只有明确 `threadId / topicId / topicKey` 才拒绝 | 独立话题群与消息 thread identity、roster、Thread mapping 证据 |
| 入站附件 | 已接入共享下载/Source Ref 准入；支持图片、富文本图文与私聊 file/audio/video；群 Bot 仍不接收普通文件/音频/视频 | 隔离自动回归覆盖；真实租户下载授权、桌面/手机消息类型矩阵仍需验收 |
| 出站附件 | 原生上传及投递已接入：图片和 `xlsx/pdf/zip/rar/doc/docx`；其他格式明确失败；不借用 custom webhook schema | 真实 Internal App Robot 群/私聊的上传授权、消息身份、桌面/手机文件呈现与响应丢失恢复仍需验收 |
| AI 状态卡 | enabled；平台内置通用卡片无需用户模板；项目刷新、最近输出展开/收起已在真实桌面客户端验收，停止、固定 URL、排队卡及 execution/queue Robot recall 已接入 | 手机真实投递、URL fragment、SSE、撤回与停止终态矩阵 |

不得通过宽松 parser、普通群 fallback、fabricated message success，或仅因 Renderer 管理入口已开放就绕过这些能力 gate。

## 恢复与秘密

共享 Host tick 按 [Channel Host Maintenance v6](../contracts/channel-host-maintenance-v6.md) 使用无 commandId 的直接
维护请求，不写永久 poll 回执。原事务、FIFO、delivery lease/重试及真实结算命令的永久幂等保留，飞书与钉钉复用
provider-scoped outstanding 判定和按需调度。钉钉将事件、入站和 settlement 的唤醒合并，
只有 Core 仍报告未收口工作时才保留十分钟 one-shot watchdog。

Core 在同一个 SQLite 保存 account、Developer Session、Bot credential、publication intent、Bot identity、conversation/
binding、roster、request、console 和 Outbox；Main 只保留运行期 `appKey/appSecret/robotCode` 与 Cookie jar。启动恢复所有
published Bot Stream。纯重连使用已有凭据。普通群仅在有效 @ 入站和确认绑定时查目标群。恢复入站和多 Bot 聚合先提交 Core，收到刷新要求后用一个 Bot 读全群。有效空数组表示未发现群机器人，缺少名单字段表示读取失败。当前 Bot 未安装（`chatbotNotInstall`）或缺少接口权限（`Forbidden.AccessDenied.AccessTokenPermissionDenied`）时，同轮换下一个。限流、网络和服务端错误直接退避。全部失败时入站最多等一次重试，然后用本地名单继续。实际收件 Bot 直接记为在群。确认绑定读取失败时保留原卡，提示稍后再点。

桌面输入、转派、排队开工与重试按本地成员派发。绑定群如有明确的进出群通知便即时更新对应成员。钉钉无法可靠提供这类通知，名单可能过期，以下一条 @ 消息或可用通知校正。若退群后、下一条 @ 前发生转派，机器人可能在本地执行一次，群回复按普通发送失败处理。

DingTalk Snapshot 另外只投影 inbound collecting/ready/overdue 与 Card create/update/recall/failed 计数，用于判断链路阶段；
不暴露正文、附件内容、tenant/chat/App/Agent/Owner identity、credential、URL、token 或远端响应。计数不参与 admission。

## Core authority 与渠道启动

渠道 Host 生命周期由 Main 的 `ChannelHostLifecycle` 与 Supervisor authority 对齐：只在 Core ready 且业务请求能力
可用后启动，每个 generation 一次；authority 丢失后串行停止，后续 generation 恢复后重新加载同一 SQLite 凭据。
旧启动的迟到结果先清理。App shutdown 后禁止启动渠道 Host。Windows 尚未准入 data root 时不创建替代路径或渠道存储。

## References

- [DingTalk Channel v14](../contracts/dingtalk-channel-v14.md)
- [Channel Storage v3](../contracts/channel-storage-v3.md)
- [Camp Membership v3](../contracts/camp-membership-v3.md)
- [渠道设置](../ui/components/channel-settings.md)
- [v1.36 决策记录](../versions/v1.36/decisions.md)
- [V1.37-D09](../versions/v1.37/decisions.md#v1-37-d09)
- [V1.37-D10](../versions/v1.37/decisions.md#v1-37-d10)
- [V1.37-D11](../versions/v1.37/decisions.md#v1-37-d11)
- [V1.37-D12](../versions/v1.37/decisions.md#v1-37-d12)
- [V1.37-D13](../versions/v1.37/decisions.md#v1-37-d13)
- [V1.37-D14](../versions/v1.37/decisions.md#v1-37-d14)
- [V1.37-D15](../versions/v1.37/decisions.md#v1-37-d15)
- [V1.38-D01](../versions/v1.38/decisions.md#v1-38-d01)
- [V1.38-D02](../versions/v1.38/decisions.md#v1-38-d02)

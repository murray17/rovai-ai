---
document_type: ui-component
component: channel-settings
authority: channel-settings-presentation-and-interaction
status: accepted
last_updated: 2026-12-01
---

# 渠道设置

Owner 在桌面维护渠道账号和队员 Bot。每个 Provider 的连接、应用和发布记录相互独立，同一队员可以分别发布。
群首次项目选择和公共回复、执行卡见[渠道消息卡](channel-cards.md)；渠道设置不列项目或绑定会话。

## 页面结构

复用 `SettingsPageHeader`，显示 `Settings / Channels` 与标题“渠道”。页头之后依次呈现Provider 页签、所选账号及连接动作、按队员顺序排列的 Bot 行、默认折叠的“局域网执行台”。窄窗口的行纵向排列。沿用[设置工作区](../surfaces/settings-workspace.md)的语义 Token、头像、按钮和 Dialog。

只显示 typed Snapshot 提供的 Provider，按飞书、Lark、钉钉排列，各用打包的品牌图标。只有钉钉时直接选中钉钉。Host 暂不可用仍可查看页签，禁用连接与发布并显示原因。平台能力依真实投影呈现，不模拟未提供的原生 @、回复、附件或折叠。

| Provider | 未连接主动作 | 登录 Dialog 与说明 |
|---|---|---|
| 飞书 | 登录开放平台 | 登录飞书开放平台 |
| Lark | 登录开放平台 | 登录 Lark 开放平台。在[真实租户验收](../../contracts/lark-channel-v1.md#8-能力-gate)完成前，以普通说明显示“Lark 支持尚未完成真实租户验收”，操作仍可用。Lark 与相邻汉字留空格。 |
| 钉钉 | 连接钉钉 | 内置二维码，需要额外交互时显示受沙箱保护的官方页面。 |

## Desktop 与 Web 操作能力

| 部署 | 开放范围 |
|---|---|
| Desktop | 账号连接、切换、断开、Bot 发布和局域网执行台。 |
| Desktop 托管 Web | 同一设置页显示账号、Bot、发布进度、重试和审批候选。说明“渠道由运行此服务的 Rovai Desktop 管理。连接、切换账号和重新登录，请在该电脑的桌面应用中完成；已有账号的 Bot 发布和重试可以在此操作。”不显示本机账号动作、登录二维码或执行台配置。 |
| 独立 Server | 正常导航隐藏渠道，遗留入口显示“独立 Server 当前不支持飞书／钉钉渠道。渠道功能请使用 Rovai Desktop。” |

部署能力取自已认证 Host。Cookie、AppSecret、credential、控制面原文和项目绝对路径不进入 Renderer。Web 定时读取授权范围内的发布进度，读取失败保留已知记录并标记实时状态未知；切页、关闭或退出会话不取消发布。

<a id="渠道连接与二维码"></a>
## 渠道连接与 OAuth

账号摘要显示最近成功验证网页身份的本地时间。打开设置读取已存账号、连接状态和运行期校验结果：登录有效、登录已失效、暂不可用或待校验；数据库存在账号不等于登录校验通过。连接行右侧只保留“管理连接”文字按钮与展开箭头。
菜单依次提供“切换账号”和“断开连接”，后者用分隔线与危险色区分，并说明“退出开发者账号，保留已发布 Bot”。
按钮文字与 16px 箭头垂直居中，间距 6px；展开时箭头旋转，减少动效偏好下不播放过渡。
账号、企业和 email 过长时换行，窄窗口将账号与操作依次下移，不裁切必要身份信息。

飞书未连接时主动作是“登录开放平台”。连接行只展示真实 `userName`、
`tenantName`、可选 email 与所属 Provider 名称（飞书或 Lark），不显示 controller App 或“平台 Owner/企业”占位值。说明必须明确：
连接只决定以后发布的目标，切换不会迁移或停用已发布 Bot。点击“切换账号”后，当前账号在新二维码成功完成前继续
有效；取消或失败关闭 Dialog 后仍显示原账号，不得降级为“登录已过期”。只有切换成功才展示新账号。

飞书账号二维码使用 modal Dialog，标题“登录飞书开放平台”，并明确“本次不会创建应用、读取 App Secret 或发布 Bot”。
主进程依次投影“正在准备二维码”“请使用飞书扫码”“已扫码，请在手机上确认”“正在建立登录会话”
（`completing_login`）和“正在读取账号与企业信息”；允许跳过未观察到的阶段，不允许倒退。
`onQrReady` 只更新图像，已扫码后收起二维码并展示确认进度。没有服务端明确有效期时，`expiresAt` 为空，
不展示本地 `waitUntil` 或默认等待分钟数；服务端确实提供有效期时才可展示二维码到期时间。

提交前关闭必须取消 exact attempt，迟到状态不再更新或打开 UI。普通取消为 quiet no-op，Dialog 立即关闭，
不形成 failed state、页面 alert 或 toast；“关闭”、取消按钮和 Escape 都应可用。Main 确认二维码过期后，移除旧码，
在原二维码区域显示“二维码已过期 / 点击刷新”的按钮，保留区域尺寸并支持键盘操作；刷新创建新 attempt。
本地等待、请求或登录阶段超时后保留 Dialog，进入 `awaiting_refresh`，二维码区域显示“点击刷新”，正文提示“请刷新二维码后继续扫码。”；
不出现超时错误、页面 alert 或 toast，不关闭 Dialog，不自动生成新码。该状态不宣称服务端二维码已过期；已过期才展示过期标签。
刷新开启独立的新尝试，旧响应不能改回状态。服务端拒绝、额外交互、身份解析和本地保存失败仍分别提示，提交阶段的保护不变。
账号登录是唯一的扫码流程；队员发布不增加兼容扫码或平台 registration 入口。

账号登录在 preparing 前展示 `loading_local_session`（“正在读取 Rovai 本地渠道数据…”）。Main 开始本地事务时进入
`saving_local_session`（“正在保存连接”）；该阶段在 Main 和 Renderer 同时锁定取消、关闭、Escape 和重复连接。
只有本地提交及会话激活完成才显示“已连接”并关闭 Dialog。结果不明确时保持保护态，以 `commitUncertain` 展示具体原因
和“核对保存结果”动作，核对原事务而非重新扫码；明确保存失败保留原连接。
页面不得显示 Cookie、CSRF、flowKey、原始身份对象、系统安全存储或原始异常。登录错误在 Main 与 Renderer 使用同一份
中文文案映射，不显示 `unknown` 或猜测服务器进度。
连接行统一说明“开发者账号会话 · 保存在 Rovai 本地数据库”。

钉钉未连接时主动作是“连接钉钉”。任一 Provider 的 Session 失效时，保留快照仍提供的账号身份，标记“登录已失效”，
右侧直接提供“重新连接”，不藏入管理菜单。连接或断开进行中禁用操作；断开期间原账号旁显示“断开中…”，失败后恢复可操作状态。
切换 Provider、账号身份、连接状态或 Host 可用性时关闭旧菜单，恢复后不自动重开。登录复用内置
QR Dialog，二维码由 Main 接口取得完整内容后本地生成，仅在额外交互时嵌入 sandbox 原生官方页；Renderer 不获得 Web Session。
扫码完成后显示“正在建立钉钉开发者登录会话”，开始身份查询前显示“正在读取钉钉账号与企业身份”；图像更新不得倒退阶段。
服务端未提供可靠有效期时不显示二维码到期倒计时。确认身份后名称缺失显示“钉钉用户”“当前企业”，占位不写回账号。

## 队员 Bot

只列出 `presence=present` 的 AgentProfile。状态文案固定对应：

| 状态 | 展示 | 动作 |
| --- | --- | --- |
| unpublished | 未发布 | 发布 |
| provisioning | 发布中 | 禁用当前行 |
| published | 已发布 | 当前 Provider 管理（官方应用详情链接） |
| failed，已有 App ID | 需处理 | 继续核对同一 App |
| failed，无 App ID | 需处理 / 远端创建结果待核对 | 安全失败可重试；true unknown 不提供重建入口 |
| disabled（历史数据状态） | 已停用 | 重新发布同一 App |

正常已发布行不打开 Rovai 管理 Dialog，也不提供停用命令；连接终态保留上述“继续核对”。各 Provider 的管理动作是带可访问名称的外部链接，使用 Main
从该 Bot 绑定账号与冻结 App ID 生成的精确 `managementUrl`，以 `_blank + noreferrer noopener` 交给 Electron 在系统
浏览器打开。链接不依赖当前 Developer Session 的连接状态；Renderer 不拼接或接受任意 URL。关闭、停用、删除等
远端应用治理只在官方开放平台完成。

群名单读取遇到明确权限或凭据错误时，在对应 Bot 名称下显示原因，之后成功读取时清除。

### 发布与继续核对

普通发布不得进入 QR Dialog。点击列表“发布”先打开独立确认 Dialog，展示现有 `MemberAvatar`、队员名称/职责、
应用说明、当前开发者账号和租户；“确认发布”后在同一 Dialog 逐步展示八个进行中阶段。主文案固定为：

1. “正在校验发布账号…”；
2. 首次发布“正在创建独立应用…”，恢复时“正在核对已绑定应用…”；
3. “正在启用应用…”；
4. “正在读取并提交配置…”；
5. “正在等待配置生效…”；
6. “正在发布最终配置…”；
7. “正在确认 Bot 与版本…”；
8. “正在建立 Bot 长连接…”；

完成文案为“发布完成”。配置阶段说明 Rovai 正在读取当前配置并提交所需权限、事件与回调变更；等待阶段须说明平台控制面可能需要时间；
最终核验只描述 Bot、发布版本和应用资料，不声称重新读取已经由同次 convergence 证明的权限与事件。在线配置核验与真正 WebSocket connect 不得合并成
同一阶段。若配置没有 mutation，可以跳过第 6 阶段，但不得伪造一次最终版本发布。普通发布不得打开平台应用创建确认
窗口。Session 失效/身份漂移时显示“重新连接飞书”并停止发布，不存在其他发布流程。

若上次发布已冻结 App ID 并失败，Owner 再次点击“继续核对”沿用同一 Dialog 与进度语言，后台核对
并接管该 App；不显示新的创建确认，也不生成第二个 App。初始版本已发布但头像仍是旧 Rovai icon 时，同一流程可以显示
配置与发布阶段，把当前队员头像作为 `1.0.1` 修复版本发布到原 App；修复版本已 published 时只核对而不重复 mutation。
成功后依次进入在线配置核验、长连接与完成；失败继续显示原 App ID、可恢复说明和“继续核对”。只有 create 结果不明且
没有可信 App ID 时显示“远端创建结果待核对”，并隐藏重建入口。人类可行动说明是主要错误文案，固定 failure code 只在
终态作为次级诊断信息展示。

未发布行的身份说明固定为“发布后沿用队员身份”，不再解释名称和图标的内部配置方式。首次发布完成后，由新 Bot
主动向 exact Owner 私聊发送“`<队员名> · 已发布`”欢迎卡；渠道页只显示正常已发布状态，不为欢迎卡增加进度、重试或
错误状态。欢迎卡失败不得把该行改回“需处理”。

重新发布 Dialog 必须显示已经冻结的 App ID，明确“不会创建或换绑其他应用”；进度中的创建阶段改为“正在核对已绑定应用…”。Renderer
头像显示复用 `MemberAvatar`；发布前 Main 从受控 `avatarRef` 按 [Member Avatar v1](../../contracts/member-avatar-v1.md)
导出方形静态 PNG，GIF 使用第一张完整合成帧。同次发布及重试冻结导出内容，渠道页不解析或接收本机路径。
非空引用无法安全读取时发布失败，本地头像不变；更换头像不自动同步已发布 Bot。

### 连接进度与故障

队员行保留持久发布文字，仅在自动重连或已观察到离线时显示其旁边的 15px 断链图标；不常驻连接说明。
断链使用 24px viewBox、1.7px 圆端点描边，不表达信号强度。在线、首次连接中、运行期未知以及在线但本地确认未完成时
均不显示图标；具体连接问题通过悬浮提示表达。
Host 负责的故障持续 60 秒，或 SDK 至少一轮实际失败后，图标使用 attention Token；首轮等待期间保持 muted，
不能提前发出持续故障提醒。恢复后图标消失，不产生全局通知或原始异常弹窗。

断链图标支持鼠标悬浮、键盘聚焦与点击查看同一个简短提示，Escape、移出且未聚焦、失焦、外部点击或滚动可关闭。
Tooltip 通过 Portal 展示并避开视口边缘，不被表格裁切；按钮的可访问名称包含队员与状态，不依赖颜色或原生 title，
不用 aria-describedby 重复关联同一句原因。普通网络、握手、限频等可恢复失败合并提示“连接不畅，正在重连”；
达到持续故障提醒条件后，提示“连接暂不可用，请检查网络或代理”，不分别暴露内部重试阶段或本地保存过程。

需要人处理的终态保留“继续核对”。身份冲突、IP 白名单等具体原因进入 Tooltip，不用额外行内段落。
历史品牌迁移的提示说明当前连接已停用，继续隐藏无效的核对动作。网络错误不要求重新登录。
首次发布仅连接阶段失败时，原 Dialog 保留“Bot 已发布，正在重连。”进度，不叠加失败 alert；允许关闭并隐藏重复提交。
连接恢复后本地收尾更新原 Dialog；窗口仍打开时，completed 只保留“完成”关闭动作，关闭 Dialog 不停止连接维护。

## Owner identity 与绑定诊断

Owner identity 是入站安全边界，不是 Owner 需要处理的产品状态。Renderer 不展示“Owner 身份待核验”、核验按钮或任何
per-App identity 状态。已连接 Developer Identity 已确定 canonical Owner；首条携带匹配 tenant user identity 的可靠
message/callback envelope 会在同一入站流程自动记录 App-scoped identity 并继续处理。映射缺失或冲突时由 Host/Core
内部 fail closed，不能把用户名、群管理员身份或卡片 payload 当成 Owner 证据。

群首次触发、Owner 权限、选择失效与回执见[首次项目选择](channel-cards.md#首次项目选择)。

<a id="飞书永久正文卡"></a><a id="飞书执行卡"></a>外部卡片的[永久正文](channel-cards.md#飞书永久正文卡)与[执行状态和操作](channel-cards.md#飞书执行卡)由渠道消息卡合同规定。

## 局域网执行台设置

“局域网执行台”位于渠道页所有连接、发布与诊断内容之后，使用原生 `details/summary`，每次进入页面默认折叠。
摘要只显示名称、一句“在同一网络中查看公开执行记录”和真实状态；展开后按现有设置行语法依次显示启用 Switch、
端口、ready 时的当前地址、固定旧链接警告和一个保存按钮。端口输入使用数字键盘、`1024..65535`，完成输入并失焦后
才显示行内错误；保存期间禁用按钮。状态必须以文字表达，不只依赖颜色。

缺少本地设置文件的首次使用默认开启，Switch 必须显示为开启并选择端口 8765；有效的已保存选择始终优先，
不得把用户保存的关闭状态重新打开。设置文件内容无效、无法解析或无法读取时失败关闭，并通过真实状态呈现降级；
没有当前已发布渠道 Bot 时不开放端口，摘要以中性状态显示“等待 Bot 发布 · 8765”；首个 Bot 发布后自动尝试监听，
最后一个退出已发布状态时自动关闭。端口冲突或没有私有局域网地址时保留开启选择，同时显示对应不可用状态。
详情仍默认折叠，不增加确认框或迁移提示。

执行卡打开的独立网页见[执行台阅读](channel-cards.md#执行台阅读)。

## 状态、错误与键盘

- 首次读取使用页面内 status；无 Snapshot 时提供重试；已有 Snapshot 刷新失败保留旧内容并显示 alert；
- 所有异步操作使用稳定 busy key，防止双击；失败后恢复原动作；
- 连接、断开、发布、重试、审批和二维码操作的失败归属发起它的 Provider，只在该 Provider 的页签与发布 Dialog 显示；
  切换页签不得显示其他 Provider 的操作错误。Snapshot 读取失败影响全部 Provider，仍在所有页签显示；
- Dialog 使用 Radix focus trap、Escape/关闭、可见 label、描述和 footer actions；
- 连接菜单支持 Enter/Space/向下方向键打开、方向键选择、Escape/点击外部关闭，取消不触发渠道操作；菜单关闭不强制重新聚焦入口；
- 状态不仅靠颜色，始终有文本；loading/failed 通过 `role=status/alert` 公布；
- 飞书、Lark 与钉钉 Provider Tab 都使用原生 button/Tab、`aria-selected` 与可见焦点；Host 不可用只禁用下游动作，不禁用 Tab；
- Tab 顺序按页面视觉顺序，链接和按钮均可键盘操作，焦点不因 Snapshot 更新跳到页面起点。

## References

- [全局设计系统](../../../DESIGN.md)
- [设置工作区 brief](../surfaces/settings-workspace.md)
- [Feishu Channel v17](../../contracts/feishu-channel-v17.md)
- [飞书渠道架构](../../architecture/feishu-channel.md)
- [Lark Channel v1](../../contracts/lark-channel-v1.md)
- [Lark 渠道架构](../../architecture/lark-channel.md)
- [DingTalk Channel v14](../../contracts/dingtalk-channel-v14.md)
- [钉钉渠道架构](../../architecture/dingtalk-channel.md)

---
document_type: implementation-proposal
version: v1.72
authority: proposed-ui-upgrade-hints
status: accepted
revision: 5
last_updated: 2026-12-01
---

# UI 升级第三批：提示精简 R5

起因：撤回消息被拒时，确认框仍写「所有接收队员尚未领取，可直接撤回。」，下方却是 Core 的英文原文
「The message has crossed an Agent recognition boundary」。顺着这一处排查后发现，界面上的无效提示、冗余提示可以分成六类，
本文逐类收口。原则是可用性和简洁优先：能删的不留，必须留的说清楚，不为提示新增机制。

- 基线：`origin/main@2921f6f5a`，分支 `rovai/ui-upgrade-r3`。下文行号以基线为准，实施前用 `rg` 重新定位。
- 本机交互稿：`docs/prototypes/ui-upgrade-r3-20261201/`（Git 忽略，只作效果参考，不是验收依据）。

## R1 → R2

评审确认方向，补四处可用性问题和三处文案；修法都取最简单的一种：

- 文件编辑「保存中关闭」不再改成自动等待后关闭，保留现有提示（避免保存期间新输入的内容随关闭丢失），移出 F 清单（2.6）；
- 撤回确认框说明改为「队员领取前可以撤回。」；另一窗口已撤回给中性提示；消息刚有变化时说明变化，入口按刷新后的状态显示（2.1）；
- 记忆库读取失败与保存、操作失败分开：读取失败在原处重试，保存失败只在编辑框里说明并保留输入；团队删除失败的兜底为「团队未删除。」（2.2、2.3）；
- 发送结果未知时提示「发送结果待确认，请先查看对话。」，不诱导再次发送（2.6）；
- 提醒页保留「正在查看的对话不弹提醒。」；运行监控保留「— 表示未提供」与「执行成本可能含估算。」两条读数说明（2.4）；
- Thread 按[命名约定](../../contracts/thread-naming-v1.md)叫「对话」，成本口径的 Session 叫「智能体会话」（2.5）。

设置页其余标题副句按 R1 改写保留，不整体删除。

## R2 → R3

- 提醒「标记已读」撤出 F 清单：现状先补读、再请用户点一次，按点击时已知的范围提交，不会误清点击后才到的提醒（2.6）；
- 记忆保存成功后的列表刷新失败归入读取失败卡片，「重试」只重读，保存请求始终只有一次（2.3）；
- 任务旧草稿缺少编辑前内容时，以恢复时的当前任务为基准，保留已填内容，用户核对后可直接保存（2.6）。
- 撤回统一为「按刷新后的状态显示撤回入口」，`message.withdraw_stale` 只说明「这条消息刚刚有变化。」（2.1）；
- 定时任务 `automation.member_unavailable` 改为「所选队员不可用，请重新选择。」（2.2）；
- 图片导出沿用现有等待，超时文案改为「图片加载超时，请重试导出。」（2.6）。

## R3 → R4

R3 已实施（`9cad4f2db`、`eaac40132`）。R4 只补一项待评审：其余分段选项按 R2 规格对齐（2.8），并删去已无组件使用的旧选项样式。

## R4 → R5

- 选中线从内阴影改为真实的 1px 边框（未选项透明边框占位）：设置页 `box-shadow: none!important`（`settings-workspace.css:1402`）不再清掉选中边界；
  R2 的三组一并改用边框，全部八组共用一套规则；
- 强制颜色模式下选项用系统色，选中边框为 `Highlight`，聚焦加文字下划线；
- 手机：记忆范围允许收缩、长标签换行、收窄内边距，390px 与 320px 宽都四等分并保持 44px；外观预览页签和命名位置补到 44px。

## 1. 规则（规范性）

### A 不显示后台原文

[操作反馈合同](../../ui/components/operation-feedback.md)已要求「错误码与后端原文留在诊断里，界面使用当前语言」，
但 Renderer 仍有多处在拒绝回执里优先取 `payload.message`（Core 的英文开发者文本），或把错误码拼进文案。规则：

- 拒绝回执只按 `code` 选文案：认识的码用共享中文文案，其余显示**该操作自己的中文兜底**（如「撤回未完成。」「消息未发送。」）；
- 不显示 `payload.message`、`payload.detail` 或错误码本身；
- 新增 `rejectionMessage(code, fallback)`（放在 `operation-failure.ts`，内部先查 `sharedRejectionMessage`），所有拒绝回执经它取文案。

### B 提示跟着状态走

状态变了，提示要随之改变或消失，不能留下与事实相反的话。

### C 同一原因只说一次

同一个失败在同一屏只出现一处；读取失败用 R2 的读取失败卡片，放在内容原本的位置。

### D 页面说明写用途，不复述、不解释实现

- 设置页标题下保留一句话，写清这页能做什么，不复述标题、不用术语；已经清楚的不改；
- 去掉复述控件本身、解释实现细节的段落；
- 说明后果、限制和读数含义的文字保留（删除确认、渠道在 Server 上的限制、快捷键操作说明、字号的适用范围、提醒为何不弹、空值与估算的含义等）。

### E 中文界面不用内部术语

Composer、Thread、Host、AgentRun、Provider、Run、Session 等内部叫法换成界面已有的词：输入框、对话（Thread 的中文名，见[命名约定](../../contracts/thread-naming-v1.md)）、运行 Rovai 的电脑、执行、服务商、智能体会话（成本口径里智能体自己的会话）。
诊断页面向排查，Core、SQLite 等用语保留；使命中的 Worktree、分支等 Git 概念保留。

### F 不让用户替程序做事

程序自己的瞬时状态（正在插入、正在保存、正在切换），不提示「请稍后再试」「请重新打开」：
能等的等完成后自动继续，不能等的在这段时间把对应操作置为不可用。真正需要用户动手的提示保留。

## 2. 改动

### 2.1 撤回被拒（A、B、C）

| 位置 | 改动 |
|---|---|
| `message-withdrawal.ts:59` | 拒绝时抛出新的 `WithdrawalRejectedError`（同文件导出），并刷新该会话快照，撤回入口按刷新后的状态显示 |
| `ThreadWorkspace.tsx:5070` | 捕获 `WithdrawalRejectedError`（带 `code`）时关闭确认框：`message.withdrawn` 用中性提示，其余用 `notifyError`；连接类失败仍在确认框内显示并可重试 |
| `ThreadWorkspace.tsx:7375` | 确认框说明「所有接收队员尚未领取，可直接撤回。」改为「队员领取前可以撤回。」，不在打开时提前承诺结果 |
| `BusinessApp.tsx:4363` | 撤回的兜底为「撤回未完成。」 |
| `operation-failure.ts:102` 共享文案 | `message.withdraw_too_late`「队员已开始处理这条消息，无法撤回。」、`message.withdrawn`「这条消息已撤回。」、`message.withdraw_stale`「这条消息刚刚有变化。」、`message.withdraw_ineligible`「这条消息不能撤回。」 |
| `message-withdrawal.ts:31` | 删除撤回**之前**的「未能保存恢复内容，本次撤回后无法重新编辑。」；撤回成功后已有「已撤回，本次无法重新编辑。」（`:62`），只提示这一次 |

### 2.2 拒绝回执改用 `rejectionMessage`（A）

| 位置 | 现状 | 兜底文案 |
|---|---|---|
| `BusinessApp.tsx:5821` `commandFailureMessage` | `payload.message`，再退到「操作未完成：{code}」 | 增加 `fallback` 参数，默认「操作未完成。」；调用处：加入队员「队员未加入。」、新建会话「会话未创建。」、清除草稿「草稿未清除。」、发送「消息未发送。」、撤回「撤回未完成。」 |
| `SingleChatPanel.tsx:298` `resultMessage` | 先取 `payload.message`，导致其下已写好的中文分支（如「这位队员的智能体暂不可用。」）从不生效 | 去掉 `payload.message`；末尾兜底「操作未完成。」 |
| `MemoryLibrary.tsx:1408` | `payload.message` 或 code | 「记忆未保存。」；共享文案补 `memory.secret_rejected`「记忆里不能保存密码、密钥等凭据。」、`memory.duplicate`「已有一条相同的记忆。」 |
| `automation-workspace-model.ts:116` | `payload.message` | 先查共享文案，其余保持原分支；共享文案补 `automation.active_run`「任务正在运行，结束后再修改时间限制。」、`automation.member_unavailable`「所选队员不可用，请重新选择。」 |
| `AutomationWorkspace.tsx:394`、`:419` | `payload.message` | 「任务未能开始。」「任务删除失败。」 |
| `TeamWorkspace.tsx:110` | `payload.message ?? code`（保存与删除共用） | 按操作区分：保存「团队未保存。」，删除「团队未删除。」 |
| `ThreadMessageEditor.tsx:210` | `payload.message` | 「保存失败，请重试。」 |
| `member-identity-save.ts:44` | `payload.message` 或「保存未完成：{code}」 | 「保存未完成。」 |
| `member-runtime-commands.ts:53` | 「{操作}：{payload.message}」 | 只用 `commandCodeLabel(code)` |
| `MemberSidebar.tsx:409` | `payload.message`/`detail` 或「排序未完成：{code}」 | 「排序未完成。」 |
| `onboarding-provisioning.ts:297` | `payload.message` 或「{操作}未完成：{code}」 | 「{操作}未完成。」 |
| `thread-fork.ts:54` | `payload.message ?? code` | 「分叉未完成。」 |
| 共享文案 | — | 补 `camp_message.empty_body`「请填写这次的问题后再发送。」、`quote.question_required`「引用消息时请写上你的问题。」 |

`operation-failure-guard.test.ts:114` 的遗留清单随之从 32 条缩到 10 条；`:150` 删去 `TeamWorkspace.tsx` 一条，定时任务与记忆库的列表读取错误统一通过按操作和错误码选择文案的入口（见 2.3）。
剩余 10 条（使命、会话分叉的 `String(error)` 等）不在本批，清单保持守卫作用。
主进程 `channel-settings.ts:3007` 的同类回退由渠道合同另行处理，不在本批。

### 2.3 读取失败只说一次（B、C）

| 位置 | 改动 |
|---|---|
| 定时任务 `AutomationWorkspace.tsx:492`、`:529` | 列表读取失败不再出现「操作未完成」横幅；列表位置显示读取失败卡片（`automation-list-message read-failure`，原因 + 「重试」），替代「任务列表暂时不可用。」。横幅只用于保存、冲突、操作失败 |
| 记忆库 `MemoryLibrary.tsx:201`、`:243-280`、`:816` | 新增 `readError`，只由读取记忆库设置；读取失败显示读取失败卡片（`read-failure`），「重试」重读记忆库。原 `error` 只承载保存与操作失败：编辑框打开时只在编辑框内显示（`:1305`，保留输入和保存按钮），页面横幅不重复；关闭编辑框时清除；页面横幅保留「操作未完成」标题，按钮改为「关闭」（原「重试」只会重读列表） |
| 记忆库 `MemoryLibrary.tsx:357` | 保存或操作成功后的列表刷新失败写入 `readError`（读取失败卡片，「重试」只重读），不再进入操作失败横幅；保存只提交一次 |
| 记忆库 `MemoryLibrary.tsx:349`、`:833` | `loading` 改看 `readError`；读取失败卡片出现时不再显示列表里的「暂时无法读取记忆。」 |
| 记忆库 `MemoryLibrary.tsx:920` | 列表未读到时，详情区不显示图标和「选择一条记忆查看详情」 |
| 工具箱 `RebuiltSkillsSettings.tsx:237` | 读取失败时详情区不再显示「工具箱暂不可读，请从列表区重试。」 |
| 智能体 `BusinessApp.tsx:5485`、`MemberManagement.tsx:1596`、`:1603` | 给 `RuntimeInstallationsPanel` 传 `readFailed`；读取失败后各行不再是「正在检查…」，而是「暂时无法确认」，且不在每行重复准入说明 |

### 2.4 页面说明（D）

| 页面 | 现状 | 建议 |
|---|---|---|
| 智能体 | 管理本机智能体，只需安装你准备使用的。 | 安装并检查队员使用的智能体。 |
| 工具箱 | 为队员配置多人协作常用的 Skills 与工具。 | 为队员勾选协作时可用的 Skills。 |
| 外观 | 调整 Rovai AI 的界面主题、文字大小与阅读体验。 | 主题、字号与阅读疏密。 |
| 提醒 | 设置需要显示临时浮层的提醒。 | 选择哪些事情会弹出提醒。 |
| 运行监控 | 汇总智能体实际报告的 Token、Cache 与成本；未报告字段显示为未知。 | 各智能体的 Token 用量与成本；— 表示未提供。 |
| 诊断与修复 | 检查运行环境并处理可安全修复的问题。 | 检查运行环境，修复可以自动处理的问题。 |
| 归档 | 已归档的会话和使命保留全部消息与附件，取消归档后回到原来的位置。 | 归档内容完整保留，取消归档即可恢复。 |
| 远程连接（Web） | 查看当前浏览器连接，管理本页的登录状态。 | 这个浏览器的连接与登录。 |

通用、关于与更新、Desktop 远程连接、渠道、Skills、定时任务、使命板的说明不变。另删：

- 外观：「调整时即时预览」（`AppearanceSettings.tsx:166`）、阅读疏密行的「调整正文行距与段落间距」、「默认字号：会话 13 · 文档 15 · 代码 14 px」；
- 提醒：「正在查看的会话保持安静；重新开启提醒时不补弹旧消息。」（`NotificationSettings.tsx:270`）缩为「正在查看的对话不弹提醒。」，解释开关已开却没弹窗的原因；
- 运行监控：各节说明「24 小时按小时汇总…」「最多展示用量最高的 10 组…」，以及加载态的「汇总已保存的 Run Summary 与小时数据。」；对账一节的「Provider 聚合账单…」改为「执行成本可能含估算。」（Codex 等执行成本来自价目表估算，见[运行监控架构](../../architecture/runtime-monitoring.md#sparse-and-grain-rules)）；
- 渠道：本机时的「本机管理」/「宿主 Desktop 管理」角标（与说明重复）；
- 定时任务：模板标题旁的「选择后可在任务页继续调整」（`AutomationWorkspace.tsx:541`）。

### 2.5 内部术语（E）

| 位置 | 现状 | 建议 |
|---|---|---|
| `RuntimeMonitoring.tsx:365` 筛选 | Provider | 服务商 |
| `RuntimeMonitoring.tsx:375` 成本选项 | Model Call / Turn / Run / Session | 模型调用 / 轮次 / 执行 / 智能体会话 |
| `RuntimeMonitoring.tsx:485`、`:513-517` | 智能体 / Provider / 模型；Provider 成本对账；Run 最佳可用成本；Provider 对账成本；差额（Provider − Run） | 智能体 / 服务商 / 模型；服务商成本对账；执行成本；服务商账单；差额（账单 − 执行） |
| `RuntimeMonitoring.tsx:533` | 新 AgentRun 纳管后会显示在这里。 | 队员开始执行后会显示在这里。 |
| `ThreadWorkspace.tsx:3094` | Composer 正在提交变更，请稍后再离开当前会话。 | 等待当前发送或收件人更新完成后继续离开（见 2.6）。 |
| `ThreadWorkspace.tsx:3663`、`:4595` | Composer Draft 尚未就绪。 | 收件人未更新。／消息未发送。 |
| `ThreadWorkspace.tsx:4637` | 消息未被当前 Thread 接受。 | 消息未被当前对话接受。 |
| `StructuredMentionComposer.tsx:603` | 当前 Host 不支持文件引用，请升级后恢复此草稿 | 当前版本不支持文件引用，请升级后恢复此草稿 |
| `StructuredMentionComposer.tsx:768` | Host 草稿已变化，本标签页的未保存编辑仍保留，暂未覆盖当前草稿。 | 草稿在别处有更新，这里未保存的编辑仍保留，暂未覆盖。 |
| `AutomationEditor.tsx:207` | 此 Host 未提供渠道通知 | 当前服务未提供渠道通知 |
| `RemoteConnectionStatus.tsx:8` | 可直接选择 Host 有权访问的工作目录。关闭浏览器不会中止 Host 上的执行。 | 可直接选择运行 Rovai 的电脑上的工作目录。关闭浏览器不会中止执行。 |
| `onboarding-provisioning.ts:244` | 快速对话已创建，但返回的 Thread ID 不完整。 | 快速对话已创建，但暂时无法打开。 |
| `AppearanceSettings.tsx:177` 文档预览示例 | 在 Thread 中与队员一起完成任务。… | 在对话中与队员一起完成任务。… |

### 2.6 不让用户替程序做事（F）

逐处处置如下；「等待」指在原调用里等待该内部状态结束后继续原操作，「禁用」指该状态期间对应控件不可用、不弹提示。

| 位置 | 现状提示 | 处置 |
|---|---|---|
| `StructuredMentionComposer.tsx:788` | 文件引用尚未插入完成，请稍后发送 | 插入期间发送按钮和发送快捷键均不可用，完成后恢复 |
| `message-export.ts:135` | 图片仍在加载，请稍后重试。 | 现有导出已等待最多 10 秒（`:156`），只改超时文案为「图片加载超时，请重试导出。」 |
| `SingleChatPanel.tsx:1278` | 输入框正在处理变更，请稍后再试。 | 禁用：发送、附件准备、引用处理期间「移回输入框」不可用 |
| `SingleChatPanel.tsx:1521` | 消息正在移回输入框，请稍后再试。 | 禁用：移回期间引用操作不可用 |
| `SingleChatPanel.tsx:1224` | 正在离开当前会话，请稍后再编辑待发送消息。 | 禁用：离开期间不响应编辑，不提示 |
| `ThreadWorkspace.tsx:3094` | （见 2.5）消息正在发送… | 等待：发送完成后继续离开；失败才提示 |
| `BusinessApp.tsx:3519` | 当前页面尚未完成切换，请稍后重试。 | 等待：切换完成后再处理通知跳转 |
| `BusinessApp.tsx:2381` | 较早消息数据不兼容，请重新打开会话。 | 文案改为「较早的消息暂时无法加载。」，并保留「重试」入口重读该页 |
| `ThreadWorkspace.tsx:12485` | 编辑草稿已失效，请重新打开任务。 | 有编辑前记录时按字段提交本地改动。旧草稿缺少记录时以恢复时的当前任务为基准，保留已填内容，用户核对后可直接保存 |
| `BusinessApp.tsx:4469` | “初次集结”已保存，请重新打开会话。 | 提示「“初次集结”已保存，会话暂未打开。」，「重试」按已保存的标识打开同一会话 |
| `BusinessApp.tsx:4288` | 消息提交结果暂时不可用，请稍后重试。 | 改为「发送结果待确认，请先查看对话。」：再点发送会创建新请求，结果由现有发送恢复流程核对 |

每处实施前确认调用方是否已在该状态下禁用了入口；已禁用的只删提示，不再加等待。
保留不改：文件编辑「正在保存，请稍后关闭」（`file-edit-store.ts:206`），自动等待后关闭会丢掉保存期间新输入的内容；提醒「提醒状态尚未加载，请稍后重试。」（`thread-interruption-attention.tsx:108`），自动继续可能把等待期间新到的提醒一并标为已读。两处现有提示准确且可执行。

### 2.7 其它

- 提醒页计数拼接（`NotificationSettings.tsx:336`）改为整句模板「{0} / {1} 项已开启」「{0} / {1} 项已保留」，修复英文「5 / 5 itemsEnabled」。
- 所有新增中文文案补 `locales/en.json`。

### 2.8 分段选项补齐（R5）

R2 统一了界面语言、阅读疏密和定时任务筛选。仍有五组分段选项未对齐：

| 位置 | 现状 | 对齐后 |
|---|---|---|
| 记忆 · 范围（`memory-workspace.css:81-83`） | 选项 31px，圆角 7/5，选中灰底且加粗 | 轨道内边距 3px、圆角 6px。选项高 28px、字号 12px、圆角 4px。选中时使用抬升表面和 1px 实线边框，字重不变 |
| Skills · 阅读 / 源码（`styles.css` `.capability-view-modes`） | 26px、11px，圆角 7/5，选中白底加投影 | 同上，去掉投影 |
| 定时任务 · 命名位置（`automation-naming.css:8-13`） | 圆角 7/5，选中灰底 | 同上 |
| 外观 · 阅读预览页签（`AppearanceSettings.css:58-61`） | 无轨道，11px，选中灰底 | 同上 |
| 关于与更新 · 版本日志页签（`settings-workspace.css` `.about-release-tabs`） | 无轨道，32px、11.5px，选中灰底且加粗 | 同上 |

- 选中项用真实的 1px `--line` 边框（未选项透明边框占位，尺寸不跳动），不用内阴影；R2 的界面语言、阅读疏密、定时任务筛选一并改为边框，八组共用一套规则。
- 键盘焦点不加外框：改底色；已选项聚焦时边框改为 `--line-strong`。
- 强制颜色模式：选项 `forced-color-adjust: none` 并使用系统色，选中边框 `Highlight`，聚焦加文字下划线。
- 记忆页把通用颜色变量映射到自己的无彩色变量，规则直接复用。
- 手机（`data-mobile-web`）：记忆范围整行四等分、44px，允许收缩和换行；外观预览页签、命名位置选项 44px。
- 记忆读取失败卡片与下方选项之间留 14px。
- 带下划线的页面级标签页（队员页、归档、使命抽屉）是另一种模式，不改。
- 删除已无组件使用的 `.memory-governance-tabs`、`.memory-tabs`、`.memory-tabs-stat`、`.capability-tabs`、`.skill-import-tabs` 及相应的手机样式。记忆页回归继续检查旧导航已移除。

下列 CSS 给出各状态的对应规则。生产实现集中在[共享样式](../../../apps/desktop/src/renderer/src/styles.css)，手机点击区域和标签换行由[移动样式](../../../apps/web/src/mobile.css)负责。

```css
/* Every segmented choice shares one spec: a subtle track, 28px segments, and a selected segment drawn with a real
   1px border so focus styles and forced colors cannot erase it. Focus changes the surface, never adds an outline.
   Memory remaps these tokens to its neutral family. */
:root :is(.general-language-options, .automation-filter-tabs) { display: inline-flex; flex-wrap: wrap; }
:root :is(.general-language-options, .settings-panel-appearance .appearance-settings-page .segments, .automation-filter-tabs, .memory-workspace .memory-scope-tabs, .capability-view-modes, .automation-naming-segments, .settings-panel-appearance .appearance-settings-page .preview-tabs, .about-release-tabs) { gap: 0; padding: 3px; border-radius: 6px; background: var(--surface-subtle); }
:root :is(.general-language-options label, .settings-panel-appearance .appearance-settings-page .segments label, .automation-filter-tabs button, .memory-workspace .memory-scope-tabs button, .capability-view-modes button, .automation-naming-segments span, .settings-panel-appearance .appearance-settings-page .preview-tabs button, .about-release-tabs button) { min-height: 28px; height: auto; padding: 2px 9px; border: 1px solid transparent; border-radius: 4px; color: var(--muted); background: transparent; box-shadow: none; font-size: 12px; font-weight: 400; line-height: 20px; }
:root :is(.general-language-options label:hover, .settings-panel-appearance .appearance-settings-page .segments label:hover, .automation-filter-tabs button:hover, .memory-workspace .memory-scope-tabs button:hover, .capability-view-modes button:hover, .automation-naming-segments span:hover, .settings-panel-appearance .appearance-settings-page .preview-tabs button:hover, .about-release-tabs button:hover) { color: var(--ink); background: transparent; }
:root :is(.general-language-options label.selected, .settings-panel-appearance .appearance-settings-page .segments label:has(input:checked), .automation-filter-tabs button[aria-pressed="true"], .memory-workspace .memory-scope-tabs button.active, .capability-view-modes button[aria-pressed="true"], .automation-naming-segments input:checked + span, .settings-panel-appearance .appearance-settings-page .preview-tabs button[aria-selected="true"], .about-release-tabs button[aria-selected="true"]) { border-color: var(--line); color: var(--ink); background: var(--surface-raised); box-shadow: none; font-weight: 400; }
:root :is(.general-language-options label:has(input:focus-visible), .settings-panel-appearance .appearance-settings-page .segments label:has(input:focus-visible), .automation-filter-tabs button:focus-visible, .memory-workspace .memory-scope-tabs button:focus-visible, .capability-view-modes button:focus-visible, .automation-naming-segments label:has(input:focus-visible) span, .settings-panel-appearance .appearance-settings-page .preview-tabs button:focus-visible, .about-release-tabs button:focus-visible) { outline: none; color: var(--ink); background: var(--surface-hover); }
:root :is(.general-language-options label.selected:has(input:focus-visible), .settings-panel-appearance .appearance-settings-page .segments label:has(input:checked:focus-visible), .automation-filter-tabs button[aria-pressed="true"]:focus-visible, .memory-workspace .memory-scope-tabs button.active:focus-visible, .capability-view-modes button[aria-pressed="true"]:focus-visible, .automation-naming-segments label:has(input:checked:focus-visible) span, .settings-panel-appearance .appearance-settings-page .preview-tabs button[aria-selected="true"]:focus-visible, .about-release-tabs button[aria-selected="true"]:focus-visible) { border-color: var(--line-strong); background: var(--surface-hover); }
@media (forced-colors: active) {
  :root :is(.general-language-options label, .settings-panel-appearance .appearance-settings-page .segments label, .automation-filter-tabs button, .memory-workspace .memory-scope-tabs button, .capability-view-modes button, .automation-naming-segments span, .settings-panel-appearance .appearance-settings-page .preview-tabs button, .about-release-tabs button) { forced-color-adjust: none; --ink: CanvasText; --surface-hover: Canvas; --line-strong: Highlight; border-color: Canvas; color: CanvasText; background: Canvas; }
  :root :is(.general-language-options label.selected, .settings-panel-appearance .appearance-settings-page .segments label:has(input:checked), .automation-filter-tabs button[aria-pressed="true"], .memory-workspace .memory-scope-tabs button.active, .capability-view-modes button[aria-pressed="true"], .automation-naming-segments input:checked + span, .settings-panel-appearance .appearance-settings-page .preview-tabs button[aria-selected="true"], .about-release-tabs button[aria-selected="true"]) { border-color: Highlight; color: CanvasText; background: Canvas; }
  :root :is(.general-language-options label:has(input:focus-visible), .settings-panel-appearance .appearance-settings-page .segments label:has(input:focus-visible), .automation-filter-tabs button:focus-visible, .memory-workspace .memory-scope-tabs button:focus-visible, .capability-view-modes button:focus-visible, .automation-naming-segments label:has(input:focus-visible) span, .settings-panel-appearance .appearance-settings-page .preview-tabs button:focus-visible, .about-release-tabs button:focus-visible) { text-decoration: underline; }
}
/* Phones: equal segments at touch height; long labels wrap instead of squeezing their neighbours. */
:root[data-mobile-web="true"] .memory-workspace .memory-scope-tabs { display: flex; width: 100%; }
:root[data-mobile-web="true"] .memory-workspace .memory-scope-tabs button { flex: 1 1 0; min-width: 0; min-height: 44px; justify-content: center; padding-inline: 4px; white-space: normal; text-align: center; line-height: 16px; }
:root[data-mobile-web="true"] :is(.settings-panel-appearance .appearance-settings-page .preview-tabs button, .automation-naming-segments span, .automation-filter-tabs button) { min-height: 44px; }
:root .memory-workspace .memory-error.read-failure { margin-bottom: 14px; }
```

## 3. 文档

- [操作反馈](../../ui/components/operation-feedback.md)：
  - 开头补一句：拒绝回执只按错误码选文案，未知码用该操作的中文兜底；
  - 「会话操作」表增加「撤回消息」行（被拒时关闭确认框并说明原因，连接失败在框内重试）；
  - 「后台读取」把定时任务、记忆库加入读取失败卡片清单，并写明同一读取失败只呈现一处。
- [运行监控界面说明](../../ui/surfaces/runtime-monitoring.md)：页面说明句改为「各智能体的 Token 用量与成本；— 表示未提供。」，对账一节注明「执行成本可能含估算。」；筛选与成本选项使用中文名称，Session 为「智能体会话」。
- `DESIGN.md` Components 增加一条：设置页标题下一句写用途；中文界面不用内部术语。
- [分段控件规范](../../../DESIGN.md#components)覆盖八组分段选项及其桌面、移动和强制颜色样式。

## 4. 不改的范围

- 「……，请重试。」与「重试」按钮并存的措辞；删除确认等说明后果的文字；诊断页的排查用语；使命里的 Git 概念。
- 运行监控表头 Input、Output、Cache Read、Cache Write（行业通用计量名）。
- 主进程渠道回退文案、使命与会话分叉剩余的 10 条遗留回退。

## 5. 对现有用户的影响

只改界面文案与提示呈现，数据、偏好和协议不变。可感知变化：失败时看到的是中文原因而不是英文或代码；
撤回被拒时确认框直接关闭并说明原因；定时任务、记忆库读取失败只出现一张卡片，记忆保存失败只在编辑框里说明；发送结果未知时提示先查看对话；设置页说明更短；
运行监控的筛选与成本选项改为中文；部分「请稍后再试」类提示不再出现，对应操作在等待后自动完成或暂时不可用。

旧任务草稿缺少编辑前记录时，直接保存会提交表单与恢复时任务之间的差异。如果另一窗口在恢复前已改过同一字段，保存后以表单中看到的值为准。

## 6. 测试与验收

- 更新：`operation-failure-guard.test.ts` 遗留清单（32 → 10）与原始读取清单（删去 `TeamWorkspace.tsx` 一条）。
- 补断言：
  - 撤回被拒（`message.withdraw_too_late`）时确认框关闭、出现中文提示、无英文原文，会话刷新后不再提供「撤回」；`message.withdrawn` 为中性提示；`message.withdraw_stale` 提示「这条消息刚刚有变化。」，撤回入口按刷新后的状态显示；撤回前不再出现「未能保存恢复内容…」；确认框说明为「队员领取前可以撤回。」；
  - 每个 2.2 位置在收到带英文 `payload.message` 的拒绝时显示中文（共享文案或兜底），不含英文原文和错误码；
  - 定时任务、记忆库列表读取失败时只有一张读取失败卡片，「重试」重读成功后消失；记忆库详情区不邀请选择；
  - 记忆保存被拒时错误只在编辑框内，输入与保存按钮保留，页面没有第二处提示；关闭编辑框后提示清除；
  - 记忆保存成功但随后刷新失败时，显示「记忆已保存」与一张读取失败卡片，没有「操作未完成」；点「重试」只重读列表，不重复提交；
  - 提醒状态未加载时点「标记已读」仍提示稍后重试；此后到达的新提醒保留蓝点；
  - 窗口 A 改标题、窗口 B 改说明，两边保存后两处修改都保留。恢复缺少编辑前记录的旧草稿时，若只有标题与恢复时的任务不同，直接点「保存」只提交草稿里的标题。
  - 图片导出超时提示「图片加载超时，请重试导出。」；
  - 团队删除被拒显示「团队未删除。」；
  - 发送回执缺失时提示「发送结果待确认，请先查看对话。」，不自动重发；
  - 文件编辑保存中点关闭仍提示「正在保存，请稍后关闭」，保存期间新输入的内容不丢；
  - 智能体读取失败后各行显示「暂时无法确认」；
  - 英文提醒页计数为「5 / 5 enabled」；
  - R5：八组分段选项轨道 3px / 6px、选项 28px / 12px / 4px；选中项为 1px 实线 `--line` 边框；已选项聚焦后边框为 `--line-strong`、底色变化、无外框（外观预览与版本日志在设置页内同样成立）；
  - R5：强制颜色模式下选中项边框与其他选项可区分；
  - R5：手机 390px、320px 宽时英文记忆范围四项等宽、44px、文字不截断；外观预览页签与命名位置选项 44px。
- 复核：`scripts/fixtures/settings-workspace/main.cjs:212` 断言的「正在检查…」来自服务端快照（有快照、仍在检查），本改动不影响，实施后确认仍通过；
  `scripts/accept-notification-ui.mjs:533` 的中文计数「2 / 2 项已开启」不变。
- 回归：`pnpm typecheck`、`npx vitest run apps/desktop apps/web`、`pnpm test:settings-workspace`、`pnpm test:capability-workspace`、
  `pnpm test:automation-list`、`pnpm test:release-notes-ui`、`node --test scripts/lib/memory-workspace.test.mjs`、`node --test scripts/lib/mission-board.test.mjs`、`pnpm docs:check`。
- 本批已登记在 [v1.72 版本概览](README.md#操作提示精简-r5)。

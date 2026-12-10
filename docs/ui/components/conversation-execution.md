---
document_type: ui-component-contract
authority: renderer-thread-execution
status: accepted
last_updated: 2026-12-04
---

# Thread 执行交互

会话中执行台、Task、审批、停止及队员占位按本页实现。消息、转发、插话与 Composer 见[会话工作区](conversation-workspace.md)。

| 目标 | 入口 |
|---|---|
| 执行台、通知与文件证据 | [Thread 执行过程](#thread-执行过程)、[通知定位](#通知浮层与-agentrun-精确定位)、[终态文件变更](#runtime-终态文件变更与-agentrun-文件变化) |
| 卡片与用户动作 | [Task、Approval 与停止](#taskapproval-与停止)、[消息区占位](#会话中的队员占位)、[Run Card 插话行](conversation-workspace.md#run-card-中的插话) |
| 子代理 | [原生子代理 command](#原生子代理-command) |
| 核对执行控件的早期视觉回归 | [2026-09-15 生产组件截图、主题与夹具](../../assets/execution-controls/README.md) |

## Thread 执行过程

底部、详情浮层与右侧标签中的执行台使用同一背景：外壳、队员入口区、详情操作栏、所有状态的 Run 卡片及其标题与空白区域均使用
`--execution-surface`，具体色值由[主题合同](../themes/README.md)拥有。
日间、夜间、朝霞与绯夜沿用原会话底色值，晨雾使用中性白执行台，与轻暖会话阅读区分离。
“会话 / 地图”视图按钮仍使用原有 `--brand-soft`。选中态、状态形状、
边框、焦点及工具结果的专用 Evidence 底色保持各自语义，不用背景分层改变执行状态或交互。
详情操作栏与运行卡片将弱提示文字局部提升到 `--muted`，保证日夜主题的文字对比度，不改变历史 Run 与会话区文字层级。
Runtime narration 与 plan explanation 的 SafeMarkdown 在底部和浮层复用会话正文的 [Mist Gray 代码分层](conversation-workspace.md#mist-gray-code)；Tool 行、
Shell 结果、Diff 与其他结构化 Evidence 继续使用各自专用样式，不因承载位置改变。

同一 Thread 中每个曾有 AgentRun 的队员只保留一个 Agent 过程入口。按需详情 surface 以时间顺序展示
该 Agent 的独立 Run stage、状态、收件人与证据；这只是 Renderer grouping，不创建 Process
领域对象，也不合并 AgentRun。

每个 Run 的“协作”只显示 `public_a2a` 且 `sourceAgentRunId` 精确匹配该 Run 的收件人；不能从接收方
Run、target parent、return target 或同一 ThreadTurn 推断发送归属。投递来源由
[Camp Open Projection v14](../../contracts/camp-open-projection-v14.md#public-a2a-投递来源)提供；缺少来源时不展示猜测结果。
同一队员的多次消息或重试按 `recipientAgentId` 去重，按首次消息时间、消息 ID 和消息内 canonical position
保留稳定顺序，不随投递状态变化重排；底层投递、失败和恢复事实不合并、不修改。

标签显示“协作”，悬浮提示为“本次执行向这些队员发送了消息。”，行的可访问名称为“本次执行的消息接收队员”。
对象仅以 24px 头像展示，焦点槽位 28px、间距 4px。底部和浮层共用单行布局，
按实际可用宽度为 `+N` 预留完整位置；不换行、不横滑、不裁掉半个头像。Hover 或键盘 Focus 显示完整姓名，
`+N` 是可操作入口，以非模态名单展示其余头像与完整姓名，缺失头像使用既有身份回退。Escape 先收起姓名提示
或名单，不连带收起执行详情；名单关闭后焦点回到入口。没有公开投递对象时隐藏整行。

### 承载位置与选择保持

首次安装或旧偏好没有位置字段时，执行台默认由详情浮层承载（`inspector`）；已保存的合法 `right`、`bottom` 或
`inspector` 选择保持不变。执行台的单个位置图标打开“右侧 / 浮层 / 底部”菜单，当前项有勾选；最后一次成功的
显式选择作为本机安装级偏好跨 Thread、页面切换和应用重启生效，不新增 Settings 默认项。提交中控件不可重复
触发；写成功后才移动，失败时保持原位置并在控件附近提供可重试错误。Thread workspace 必须在偏好解析后以
正确位置挂载，不得先显示另一个位置再跳转。

浮层的位置控件固定在“执行”标题栏右侧，和收起按钮并列；有无记录时使用同一套菜单。
没有执行记录时，浮层中央仅显示“暂无执行记录”，不提供独立“移到底部”按钮。
空记录移到底部或右侧后保留轻量位置控件，可以切回浮层；真正尚未激活的草稿继续隐藏执行入口与位置控件。
有记录时底部、右侧的位置控件仍在原有轨道中，详情与头像交互保持不变。

显式移到详情浮层时，底部和右侧执行内容完全移除，标题栏增加首个“执行”入口，并自动打开执行浮层。
默认采用浮层不等于默认展开；仍遵循下文 running Run 进入与精确导航规则。浮层最大宽 440px，受当前会话阅读区宽高约束，不挤占会话或文件预览。
移到右侧时，“执行”成为文件预览同级标签，共用当前分栏比例；切换执行、Mission 活动或文件不得改变右侧宽度。
移到底部后顶部执行入口消失、浮层和右侧标签收起，横向队员过程入口下方打开可调高度详情，并保留最后使用的
“任务 / 队员”基础选择。位置偏好只拥有承载位置，不根据窗口宽度自动改变。
当前窗口按 Thread 有界保存上次选中的队员 Tab 或总览，不保存具体 Run、Drawer 开合、历史开合、Tool 全文或滚动位置。
返回或主动打开执行页时恢复仍有可显示过程的队员，否则回退总览；直接激活已恢复的右侧执行标签也遵守同一规则。
进入或重新打开有执行过程的执行页时补齐有效选择；没有记录时保留原空态。
用户显式关闭详情清空 selection 后，即使回复执行等承载区仍可见，也不得立即补选或随快照刷新重新选中。
这次关闭意图只在当前可见承载区有效；再次显式选择、重新显示或切换到另一可见承载区、重新进入 Thread 后可正常恢复 Tab。
隐藏执行页、底部已收起详情及首次无 running Run 的进入保持原开合规则。
Tab 恢复后，Run 选择、当前区与历史区展示继续沿用现有逻辑，不恢复旧 Drawer 状态，不改写位置偏好。
显式队员／总览选择和精确 Run 导航优先于记住的 Tab。

三个位置共享当前 Agent 与精确 Run selection、Evidence load 和状态投影，不允许同时存在多套过程列表
或详情。位置切换通过稳定 host 移动同一个已挂载 Drawer DOM，保留 disclosure、加载状态、
Drawer/结果阅读位置与 DOM identity，不得条件卸载后重建。底部入口保持横向，显示头像、最多两行
队员名称和带形状的状态标记，不显示“当前正在执行”等状态文案。浮层内“执行台”和执行人数、队员总数
保持同行；队员入口改为单行、不换行的头像轨道，按固定成员顺序排列，不随执行状态重排。
头像右下角以不同形状表达运行、等待、完成、失败等状态；选中项使用 `--brand-soft` 和
`--control-line`。Hover 或键盘 Focus 显示“队员名称 · 当前状态”Tooltip；完整姓名、模型与执行状态
继续由下方详情 Header 展示，可访问名称保留完整身份与状态。

头像轨道隐藏传统滚动条，仅在对应方向存在隐藏内容时显示渐隐与左右箭头。箭头每次移动四个头像位置
（38px 按钮 + 6px 间距，共 176px，末端按剩余距离收敛），不按整页翻动；鼠标纵向滚轮转为横向滑动，
触控板横向手势保留原生滚动。`← / → / Home / End` 移动焦点，`Enter / Space` 打开过程。
外部精确导航必须把目标头像滚入可见区域，包括重复定位同一队员；滚动仅作用于轨道，不移动公共时间线。
切换队员、后台状态刷新或浮层收起重开不重置轨道位置，不跨 Thread 保存轨道滚动。
浮层和右侧标签的详情占据剩余高度并独立滚动，不显示高度把手；
底部详情继续保留鼠标、键盘调高与 Main Window Session 内高度偏好。拖到动态最小高度时先保持最小高度，继续向下拖过 64px 即以 160ms 收起详情，保留底部执行入口；无需松手或停留，减少动态效果时省去动画。按住反向拉回 24px 可恢复并继续调整，未越过阈值时松手保持最小高度；快速松手按最终位置提交。取消或折叠不覆盖此前的稳定高度；正常松手、原生输入中断与键盘调整保存高度。Escape 恢复拖动前布局；指针取消、捕获丢失、失焦或尺寸变化按最后观测位置结束。

### 队员总览与 Run 摘要

“总览”入口打开全部队员的执行总览：三种位置的入口和详情统一使用四格聚合图标，承载为 6px 圆角方块，
不模拟人物头像；底部入口为 24px，侧面入口与详情为 30px，详情的“总览”文字与图标垂直居中。单队员
与总览均把 non-terminal Run 留在当前区，terminal Run 按新到旧进入默认收起的“执行历史”；历史标题只显示
历史总数，不增加失败待处理汇总。收起卡片显示触发消息摘要、状态或耗时及常驻的展开/停止动作；只有总览卡片重复队员头像。
展开后直接显示过程正文，不重复元数据。队员 Header 保留身份、Runtime、模型与 Fast，移除 Run 总数和冗余统计。
尚未被 Scheduler claim、没有 `targetAgentRunId` 的 waiting MessageDelivery 按接收队员合为一个 Delivery-backed
待处理消息卡，即使该队员尚无 AgentRun 也进入执行台当前区和队员入口。该卡只允许展开、查看输入和定位原消息。
Delivery 被 claim 或离开 waiting 后，由真实 Run 或终态投递事实接管。队员入口优先展示未结束 Run 的状态，其次承接 waiting Delivery。
多人会话中，空闲待领取时队员入口的状态位和朗读状态词都留空，终态记录仍可在执行历史中查看。
带 `waitCondition` 的旧公开待领取投递适用排队状态。一对一会话适用原展示规则。
用户和 Agent 作者都使用同一队列投影，用户消息缺少 `sourceAgentRunId` 时仍可展示卡片。

queued Run 与初始化 Run 使用同一张启动卡，已有过程后继续展示原卡。任一 Run 或 Delivery-backed 卡含多条不同来源消息时，卡头显示独立于展开按钮的
可点击层数图标；点击打开同一输入清单，`Escape` 关闭并把焦点还给层数按钮。计数使用来源 ID，不依赖正文是否载入。
Run 含内部失败通知时，来源引用、标题和输入清单使用 [Camp Open Projection v36](../../contracts/camp-open-projection-v36.md#内部投递通知)
的展示来源；消息仍可读时点击定位原消息。单卡停止只作用 exact Run；执行台不提供消息撤回。

卡头为最小 46px 的标题区域，摘要使用随 Run 返回的 `inputSummary`，与聊天区已载入消息页无关；
保留来源措辞、归一空白并最多 240 个 Unicode scalar，超出以 `…` 结尾。纯附件使用附件名，显式不可用来源
回退 purpose；加载历史消息不替换标题。使用 12.5px/600 字重及单行省略；标题按钮具有 heading 语义。
展开时标题和原有操作只在本卡范围内吸顶，滚过本卡后退出，不复制全局标题或脱离所属 Run 的停止按钮。
Desktop 与宽屏 Web 的展开正文首尾、主要过程项间距及相邻 Run 间距统一使用 8px，运行中切到终态时不得改变
这组密度；Mobile 继续由独立 mobile stylesheet 拥有其触控行高与紧凑过程间距，不继承该桌面调整。
运行中卡片默认在右侧显示 live 耗时；仅卡片标题行 hover 或标题内 `:focus-visible` 时，
在固定尾部槽内将耗时切换为折叠／展开与红色终止按钮。正文 hover 不触发，鼠标移出标题恢复耗时，不挤动标题。
折叠／展开保留 1px 边框、抬升面底色和 5px 圆角；终止始终使用 danger/danger-soft，禁用时仍保留危险色。
粗指针或无 hover 环境同时展示耗时与操作。非运行状态保留原有静态操作，不套用 hover 切换。
滚动容器为键盘焦点留出标题安全区，不改变跟随最新、折叠、输入清单或 exact Run 停止语义。
总览中的队员头像固定为 20×20px，不随 flex 收缩拉伸。左侧状态节点与卡头首行垂直居中并跟随本卡标题，
展开与停止操作距卡片右边保留 9px。字段与验收边界见
[Run Process Detail Surface v47](../../contracts/run-process-detail-surface-v47.md)。

执行浮层入口、右侧标签和底部标题共用 24×24 心跳路径与 1.65 描边。排队和待发送的回执用时钟，插话发送中用对话图标。

### 自动打开与初次定位

“设置 → 通用 → 会话”的“自动打开执行台”默认关闭。关闭时，发送、延迟入队后的 Run 发布及
进入／恢复含 running Run 的会话均不自动展开或改变执行队员／Run 选择；不保留待补跳意图。
用户已打开的执行台继续更新当前内容，不因关闭该偏好而收起。手动入口、快捷键、位置切换与精确通知定位
不受该偏好影响；按 Thread 记住的队员／总览 Tab 仅在可见执行页或主动打开时恢复。Mobile 始终手动打开。
开启该偏好后，Desktop 与宽屏 Web 遵循以下两类自动规则及其保护边界；切换开关本身不触发补开。

打开过程入口时，先定位最新 running，其次最新 non-terminal，最后最新 terminal Run。开启自动打开时，用户显式
发送成功且未在查看 non-terminal Run 时，按 Core 有序回执打开首个 Run 的精确 stage，但不夺走
Composer 焦点。若用户正在可见的“任务”Tab 新建任务，Renderer 消费本次自动聚焦请求但不切走表单，
离开表单后也不补跳；仅浏览任务、编辑既有任务或查看队员仍按回执自动打开执行。不可见的旧 Run
selection 不算“正在查看 non-terminal Run”。从其他 Thread、一级页面或应用启动/恢复进入当前 Thread 时，若
权威 snapshot 含 running Run，则按原规则自动打开执行，恢复当前窗口记住的有效队员／总览 Tab；
没有有效选择时使用总览，并以 `createdAt + id` 最新的 running Run 作为精确 focused Run 展开。
恢复队员 Tab 时沿用该队员的既有 Run 优先级，不保留上次具体 Run；
`inspector` placement 激活首个“执行”
入口，`right` placement 打开右侧“执行”标签，底部 placement 直接展开
Drawer，均不移动 DOM 键盘焦点。Mission 的活动标签继续保留，已可见的文件或活动页优先遵循下述保护。
打开后执行阅读区定位到最新指令，并在用户停留底部时跟随新增指令。没有 running Run 时不自动
打开；`queued`、`waiting`、`recovery_blocked` 与 terminal 均不具备资格。用户已经停留在同一 workspace 时，
后台 A2A、Runtime 事件、refresh 或后续状态变化不得自动打开、切换或抢焦点。

`right` placement 下，当前共享预览 Pane 可见且选中普通文件、File Change 或 Mission 活动时，
发送后的 Run 自动聚焦与进入／返回 Thread 的自动打开均保留当前 Tab、Pane、阅读位置和键盘焦点。
保护依据是当前可见选择，不依据 DOM 焦点、文件加载状态或后台是否还留有文件标签。
被保护的发送请求和本次进入请求直接消费；Run 晚到、关闭文件或收起 Pane 后不补跳。
仅有隐藏标签、空预览或当前已选执行时，继续原自动打开规则。显式执行入口、位置切换与执行通知定位
仍可切到执行；`bottom`、`inspector` 及 Mobile 的既有规则不变。

使命完整会话和使命抽屉的 `MissionHeader` 右侧执行优先同样受“自动打开执行台”控制；关闭时，不得因
running Run 自动切换到右侧执行标签。使命活动的既有默认打开和用户主动查看执行仍保留。

使命板上的 Mission 抽屉在 `bottom` placement 下是进入与提交后自动聚焦的例外：已有 running Run 或本抽屉
新提交消息产生 Run 时，底部队员入口继续显示真实状态，但不自动选中队员或展开 Drawer。用户显式点击总览或
队员入口后仍打开同一个详情。普通 Thread、完整 Mission 会话及其他 placement 继续遵循上述规则。

### 通知浮层与 AgentRun 精确定位

Rovai 窗口可见且有焦点、当前 surface 是普通 Thread 或 Mission 会话（含使命板抽屉）时，同 Thread 的完成、失败、
未完成、Mention 与审批都不弹临时浮层；切到其他 Thread、其他一级页面或应用失焦后恢复正常。静默只撤下瞬时卡片，
不把屏幕外消息、Run 或审批伪标为已读，也不清除侧栏未读事实；精确来源进入真实可见视口后才确认。

AgentRun 通知定位必须先显示目标承载位置，再选择成员、展开并聚焦 exact Run。`right` placement 在页面关闭或
正在显示其他文件标签时显式打开“执行”标签；紧凑布局不得以“让出会话阅读区”为由关闭该目标页。三个 placement
的定位与可见来源扫描都以移动同一执行 DOM 的稳定 Portal 为边界，不能只查询会话根节点；右侧 Run 只有在其 stage
与执行视口相交时才进入 `agentRunIds`。定位成功由目标实际获得 DOM 焦点证明，缺失或不可见继续走可恢复失败反馈。

聚焦 live Run 且用户停留详情底部时可跟随最新输出；手动上滚后暂停，回到底部恢复。该跟随
不能滚动公共消息时间线。Drawer 空间不足时收缩、滚动或变为摘要，不能遮住 Approval Dock、
Composer 或唯一 Stop。

仅开启自动打开时，本工作区显式提交后入队的消息，在真正发布时沿用发送后的精确定位规则；上一轮被取消同样适用。
Renderer 以公开消息和 Delivery ID 跟踪刚提交输入；Scheduler claim 后按返回的真实 Run 展开并恢复详情底部跟随，
不创建 pending-input 占位，也不夺走 Composer 焦点。
删除待发送消息、无执行发布或离开 Thread 会消费或丢弃意图；其他窗口的发送和后台新 Run 不触发该行为。

### 领取、排队与原始过程

单聊的发送确认前显示“准备中…”。多人会话的待领取消息卡按 [Surface v63](../../contracts/run-process-detail-surface-v63.md) 展示排队状态。Run 排队显示“启动中…”；开始处理但尚未输出时，未收到明确 phase 显示“执行中”，收到 `thinking` phase 显示“思考中”。正文、计划、工具或 final 到达即移除初始等待提示。执行台与单聊在最新阅读窗口再次收到根 `thinking` phase 时，若 Run 仍运行、没有活动压缩或 final，在正文、计划或 Tool 后均显示一条瞬时思考提示。活动 Tool 保留真实运行状态，可与根思考并列；已结算尾组收口。Codex/Copilot 的已准入原生短标题直接替换“思考中”，缺失或无效时回退；新正文、计划、根 Tool、等待／停止或 Run 终态到来时撤下，不留下历史思考条目。折叠与 Mobile 使用相同标题规则，详见 [Run Process Detail Surface v47](../../contracts/run-process-detail-surface-v47.md)。
Runtime 的 private thought/reasoning 文本不进入 Renderer state、搜索、缓存或 disclosure；仅消费不含思考正文的
`thinking | executing` phase 与独立准入的短标题来切换上述反馈，并把 phase edge 作为匿名公开正文的分段边界。
Thread 执行卡片的普通等待提示与正文共用字号、行高和文字起点，加载图标放在提示文字后；底部、桌面浮层和手机端切入首行正文时不改变卡片位置或单行高度。
Run 卡片保留原有状态优先级：启动/停止时显示对应状态，运行中只显示 live 耗时，已有用量也不显示 Token 入口。终态卡片摘要的 Token 总量只使用 Core 的 `displayTotalTokens`，有数值时显示一个可点击的千进制 `xxK`，至多一位小数，显式零为 `0K`；成功、失败、取消共用数值准入，不根据分项、结算或完整性重算。终态无值时不显示 Token 数字，使用原有时钟入口；迟到有效投影到达后更新。有数值时用量入口替代时钟，点击保留原有 Input Token、Output Token、Cache Read、Cache Write 和执行耗时明细；缺失字段显示 `—`。卡片摘要不回退分项，不增加完整性标签、“部分”、`≥` 或 `≈`；明细复用已有投影，不重算总量或发起额外查询。原生指标与旧 Run 边界见 [Runtime Execution Metrics v8](../../contracts/runtime-execution-metrics-v8.md)。执行台标题右侧的弱化圆环默认并排显示一位小数百分比，与气泡保持一致（未知为 `—`），读取当前队员 Thread Conversation 的原生 Session 上下文；切换同一会话的 Run 卡片不改变圆环归属。气泡只显示 `used / window` 和比例，单有窗口不显示 `0%`；只有可信原生比例时显示该比例，数量仍为 `— / —`，不反推 used 或窗口。来源、栅栏和字段语义见 [Runtime Execution Metrics v5](../../contracts/runtime-execution-metrics-v5.md)。
上下文圆环填充与百分比共用中性前景色：默认使用 `--muted`，悬浮或气泡展开时使用 `--ink`；
Run 状态与占用比例不触发圆环状态色。所有已注册配色使用同一规则。
需要审批、网络恢复、重试或停止时继续显示明确状态。非终态过程不显示耗时总结，非聚焦执行摘要在已有输出且没有思考反馈时显示“执行中”。成功后才显示“工作了 {时长}”
并自动折叠过程；失败保留明确失败摘要及可操作错误，取消保持停止语义。正文或工具首次到达、单条工具返回、步骤组
收口都不能触发整轮耗时总结。关闭 Run 后卸载详情；再次打开读取最新窗口。组跨页按稳定操作身份保留展开意图。

已加载的正文片段与计划说明完整呈现，不按固定字符数只保留末尾；后续输出追加时不得裁掉正文开头或
破坏已有 Markdown 结构。实时投影与历史 Evidence 回读、底部与 Inspector 共用此规则；这不改变 Evidence
分页、显式截断标记或 Managed Blob 的存储与读取边界。

Task related execution、停止结果和世界地图入口在右侧承载时必须显示 Inspector、激活“执行”并打开
精确 Agent/Run。关闭详情只清除当前 selection，保留上次 Tab、位置和队员入口；隐藏 Inspector 只改变可见性，再次
显示时保留“执行”Tab、Agent 与 Run。位置切换后焦点进入另一位置的对应切换控件；底部详情关闭/Escape
优先返回仍连接的真实过程入口，无法返回时落到当前位置切换控件。浮层内 Escape 在子菜单和工具结果
处理后关闭整个浮层，焦点按会话详情浮层规则恢复到原输入位置，保留 Agent/Run selection、已展开记录与滚动位置。

### Tool、Compact 与过程分组

命令、文件操作及其失败作为可展开 Tool Call 留在对应 Run stage。已读取 Evidence 中的 Tool chronology
按窗口呈现。往上滚动自动读取更早记录，向下滚动恢复已读缓存。运行卡片与工具组在读取时显示加载提示，失败时提供原位重试。工具组空闲时仅保留 1px 哨兵，拖动滚动条到可见边界也能继续读取。“回到最新”采用最新缓存并跳转；首次展开执行中 Run 时，首屏与完整正文
异步到达后仍定位到最新。历史阅读期间后台只更新最新缓存，不替换当前窗口或抢滚动位置。缓存预算见
[Camp Open v24](../../contracts/camp-open-projection-v24.md)，不把未加载部分当作不存在。Built-in Tool 有唯一已确认
Shell 载体时，标题使用完整命令的单行预览，展开显示 `$ command` 与下一行原始 JSON／文本输出，保留正文参数
和多行输入，沿用 Shell Evidence 的按条惰性读取。Core 操作身份、图标和状态保持不变；不新增入参存储。
缺少可靠关联时回退对应 `rovai` CLI 名称和同一 operation 的 Core 公共 `canonicalInput`，省略投影辅助事实和
由消息面拥有的 Send 正文或历史 Gather 正文；没有可显示入参时为无箭头静态行，不借用其他调用的结果。
纯 CLI Shell 的完整成功返回值与其生命周期内唯一 Core 调用精确匹配时，折叠到 Built-in 行；单记录生命周期
改用同 Run、同 epoch、紧邻序号和精确结果 digest 证明关联。混合命令、帮助、
提前失败或不确定关联保留。底层 Evidence 和 Canonical 身份不变。完整规则见
[Run Process Detail Surface v47](../../contracts/run-process-detail-surface-v47.md)。

新 operation 的 started/progress/terminal 按稳定 Evidence ID 合并为一行；Renderer 只接受更高
`revision/changeSequence`，不以记录数量或固定展示 `sequence` 判断内容是否变化。终态后的输入补齐、结果更新和
冲突仍在原位置刷新，保留 disclosure 展开、当前选择与阅读锚点；历史无版本 Evidence 继续使用兼容路径。

同一 Run 内最大连续的 Tool items 默认收成一条可展开组摘要；收起时只挂载摘要，展开后才挂载子行，文件 Diff 在文件行展开后读取和解析；narration、plan 与 diagnostic 都会截断
分组，不能跨 Run 或跨队员合并。有 running 操作时，活动组只显示当前指令；waiting 保留“等待审批 · 当前操作”，
running 和 waiting 摘要都省略累计数。普通 Shell 按[原生用途说明](#shell-原生用途说明)选择当前标题；File 使用可靠的阅读／编辑文件名或多文件数量，Web 搜索使用 typed query，其他操作使用非通用 Runtime title/toolName；
没有具体值时回退稳定 Tool 行标题，不从 raw input/output 猜测。当前 Tool 已结算但尾组尚未收口时，继续显示
“<最近一条指令>”。步骤组收口后统一显示「已完成 N 个步骤」。
已取消的 Run 将聚合中仍在运行或等待的步骤计为已停止。组摘要统计该组完整的可见逻辑操作，展开后的 Tool 行显示各步结果。
主线和组内分别维护已载入范围，分页使用同一组摘要。
`N` 按去重后的可见逻辑操作计数。同一 Built-in 与已关联 Shell 载体计一步，started/result/delta 和一个 Activity 的多文件行不重复计数。
精确计数语义见 [Run Process Detail Surface v68](../../contracts/run-process-detail-surface-v68.md#步骤摘要)。

Runtime Compaction 作为独立的根级 process item 截断前后 Tool 分组。组摘要的步骤数只统计 Tool。
它复用普通 command 的桌面 28px 行、最右侧状态 icon、文字后展开提示与结果文本框，并保留独立压缩 SVG；同一
`compactionId` 的 started/completed 在当前 Run 原位更新。只有明确 token 字段或非空 summary 才可展开；message count、
elapsed、Runtime/事件/Session identity、trigger 与 phase 单独存在时保持无箭头、不可点击的静态单行。summary 的完整内容
沿用本地 Managed Blob 惰性读取，不投影到渠道、局域网执行台、世界地图或公开 Evidence。精确归属、协议和失败关闭边界见
[Run Process Detail Surface v34](../../contracts/run-process-detail-surface-v34.md)。
独立图标沿用普通 command 的 muted 色，不使用品牌色。`imminent` 是一次性 `recorded` 记录，不压掉 Run 尚未输出时的“思考中”；只有
非终态 Run 的 `started` 显示 running 状态并暂停重复的底部进行中提示，`completed` 使用完成状态。

当已投影的最后一个 process item 是 Tool 组且父 Run 仍为 running 时，该尾组在当前 Tool 已结算后继续保持
provisional 活动态，显示“<最近一条指令>”，也不在下方追加普通等待提示；收到根 `thinking` phase 时，已结算组显示“已完成 x 个步骤”，下方由瞬时思考反馈接替；仍有活动 Tool 时保留其真实状态，并可同时显示根思考反馈。此处活动态表达父 Run
仍在运行，不改写上一条 Tool 的真实终态；下一条连续 Tool 到达后只在同一组原位替换为新指令。
narration、plan、diagnostic、`thinking` phase、waiting/cancelling 或 Run 终态才构成真实收口边界。该规则按 process/Run 事实
判断，不使用时间防抖。
组 summary 的左侧 16px 图标与摘要文字共享中心线；活动组的图标与文字从同一条当前操作选择，使用已有
Terminal、File Read、File Write、Web 等图标。运行时最右端只有状态 icon；收起组在悬停或键盘聚焦时，
文字后的预留槽显示 `>`，展开后原位转为向下并保持可见，移开指针或焦点也不消失，出现时不挤动文字。
组收口后恢复分组图标、步骤摘要与最右端上下展开箭头，
不重复显示终态状态 icon。底部和窄 Inspector 使用同一结构。

执行台收起且运行的组摘要、收起且压缩中的 Compact、思考中与启动中文字共用 RunningText，以 4.8 秒一轮从左到右依次高亮。
高亮只覆盖静止的文字，不移动文字或闪烁背景；展开组或 Compact 后停止该行高亮，子指令及结果正文保持静态。
完成、失败、等待、停止和结果未知保持静态；减少动态效果或 forced-colors 时关闭文字高亮，状态事实仍保留。

用户展开后保持展开，新 Tool 与组终态只原位更新，不自动收起或抢焦点。展开组每页读取 24 项 Tool 元数据，近边界自动续接并保留手动入口，与主线共用 Run 滚动容器；
截断后的结果仍须再展开精确 Tool；结果 region 在首次展开前不进入 DOM，Managed Blob 也不提前读取。普通输出超过
7.5 KiB 时在结果下显示“结果过长，部分内容已省略。”，并将读取文案改为“结果”，不提供全文恢复
暗示；结构化 diff、Files Changed、输入与附件仍使用各自入口。收起组时卸载其后代 DOM，底部与 Inspector 移动同一 Drawer DOM 时保留组、Tool 与已经读取的结果状态。

#### Shell 原生用途说明

在桌面与已登录的 Host Web，已可见的普通 Shell 步骤优先显示同一次调用的非空 `toolDescription`；工具行、活动组头、会话执行行和世界地图共用这一规则。说明不改变运行中步骤的可见性。缺少说明时使用命令预览；没有公开命令时沿用该步骤的标题回退。内置操作及其关联步骤、阅读摘要、文件操作和 Diff 行保持各自标题。

工具行悬停显示命令预览，展开后读取完整命令及已保存的输出。活动组头悬停显示组头文字。会话执行行用正文字体显示说明，用代码字体显示命令或阅读摘要。地图按纯文本限长展示说明。审批区保留原始请求；LAN 只读执行台快照与 SSE、飞书实时卡和纯文本时间线继续使用命令投影。说明的采集、规整和证据预览预算见 [Run Process Detail Surface v62](../../contracts/run-process-detail-surface-v62.md#shell-原生用途说明)。

`activity-v3` 的 Tool 行由 Renderer 生成中文界面文案，Core 不生成本地化默认标题或 Codex `commandActions` 中文标题。命令预览去掉外层 Shell `-c/-lc` 包装，保留参数、Node inline/heredoc 代码开头、全部子命令及
`&&`、`||`、`|`、`;`、`&`。参数值不进行敏感内容扫描或替换；当前 `rovai send` 与历史 `rovai gather` 证据中的正文参数和静态 stdin 内容保留原值。标题值不做固定字符截断，由名称轨在真实
宽度内单行视觉省略；完整命令值仍可通过 `title` 与辅助技术读取。普通 Shell 既无可用说明也无公开 command 时，使用
非通用 title/toolName 与“终端操作”。available typed read 显示 `阅读 <basename>`；typed write operation 或
文件 Diff 明确 add 时显示 `新增 <basename>`，update、path-only write 或无法可靠区分时显示
`编辑 <basename>`，否则使用 toolName/title/“文件操作”；`tool.web.search` 固定为“Web 搜索”，普通 Tool
使用 canonical toolName/title/“工具调用”，Runtime 与 Unknown 使用对应中文 fallback。命令展示只改变
presentation，不得参与 identity 或 lifecycle 合并；ACP 仅由 Adapter 白名单的 command shape 在原生 kind
缺失时证明 execute。渠道卡片不读取活动组的当前标题。

Tool 与 Compact 行使用 `16px 类型图标 / 可缩略名称与行内展开提示 / 20px 状态轨`，已有状态 icon 移至最右端，
不新增重复 icon。可展开行在文字后预留 `>` 提示槽；悬停和键盘聚焦时出现，单条展开后转为向下并保持可见。
无详情行不显示展开提示。触摸设备常显可用提示、行点击区域至少 44px；桌面仍为 28px，并提供可见键盘焦点。
窄视口仍显示“移到浮层／移到底部”文字及原方向图标。
类型图标收敛为 Terminal、File Read、File Write、Web、Tool、Rovai、Runtime 和 Unknown 统一 16px 单色 SVG，不代表状态。
Rovai 图标使用四向星与弧形地平线及 `--rail-logo` 色，只由 Core Catalog 验证后的
`sourceAuthority=core + credibility=core_verified + toolName` 选择；Shell command 即使以 `rovai` 开头也仍用
Terminal 图标，Web semantic kind 优先用 Web 图标。
Tool 行尾状态同时用形状和颜色表达：执行中为 35% 不透明度的中性底圈加四分之一段旋转弧线，等待审批为圆形内暂停线，成功为带勾
圆形，失败为带叉圆形，停止为圆形内实心方块，跳过为带横线圆形，结果未知为圆形内信息标记。排队时钟只用于
存在排队事实的 Run，取消等待终态时沿用同一转圈。Tool 子行、底部执行台、Inspector 头像角标、
Run 时间线、消息回执、定时任务历史与单聊工具行复用同一状态组件。forced-colors 保留形状，reduced-motion 下显示静态弧线。
普通 Tool 行省略“已完成”文字；状态须通过 `aria-label` 与 `title` 可读取。取消请求等待终态时状态
容器保持透明，不出现覆盖整轨的色条；不可展开静态行不提供整行 hover。

一个 Shell Activity 含多条确定的纯读取动作时，折叠摘要按完整路径去重，但仍保持一个可展开命令项。优先使用
现有结构化命令动作；结构化动作不可用时，只补充识别由引号外分号连接的
`sed -n '起始行,结束行p' <直接路径>`。所有段都满足该形式且至少两段时才准入；明确非读取动作、管道、重定向、
变量展开、命令替换、反引号、换行分隔、`sed -i`、混合命令或其他未支持语法继续显示原 Shell。不同读取区间
的同一完整路径只列一次并保留首次顺序；同名不同路径使用最短可区分路径。一个不同文件显示 `阅读 <文件>`，
多个显示 `阅读 <文件一>，<文件二>`，文件名以中文逗号分隔并横向单行排列，空间不足时只省略文件名。展开后保留完整原命令、输出与整次状态；该摘要不拆分 Activity/Evidence、
不改变步骤计数，也不参与权限或安全判断。

### Shell 命令与结果

Shell command Tool disclosure 展开后第一行显示 `$ ` 加完整 command；存在完整公开 output 时从第二行
连续显示，不插入“命令 / 输出”标签或空白分隔行。两者的数据来源不得互相替代；Claude/ACP terminal
Evidence 自带 command，不依赖 Renderer 回看 started event。除没有可靠 Shell 关联、仅显示入参的 Built-in 外，其他 Tool
disclosure 在原位完整呈现已取得的公开结果，无额外的展示截断或复制按钮。本地已有全文时
直接展示；截断 Evidence/Managed Blob 只在用户展开精确 Tool 行后读取。读取成功但没有公开文本时，
原位显示“没有可展示的公开结果。”，不误报读取失败或提供重试。读取中、真实读取错误与“重试”都留在该
disclosure，重试成功后焦点进入结果区域，若仍无公开文本则返回对应 summary。全文置于固定最大高度的可聚焦
`role=region` 中，超出后内部滚动；Arrow、Page Up/Down、Space、Home/End 可滚动，Escape 只返回
对应 summary。焦点在结果区、插话正文或审批请求原文内时，⌘A / Ctrl+A 只选中该区域的全文。
指针悬停在结果区、插话正文或内联文件 diff 上时，纵向滚动沿用浏览器原生手势。内层到顶或底后，
下一次继续向外的滑动可带动执行卡。审批请求原文以相同方式带动待处理 Dock。

Web 搜索 disclosure 只有在 `runtimeSearchOperation.status=available` 且 Canonical semantic 同时为
`tool.web.search` 时，才在第一行以 `搜索 ` 紧接 typed 公共 query；多项 query 以中文逗号按原顺序连接。存在
公开结果时从下一行连续显示，不插入“搜索词 / 结果”标签或空白分隔行。query 原样展示，不做敏感词过滤或去重，历史 Evidence 缺失 typed
projection 时不显示空占位。Web 搜索仍是 Tool item，计入所在连续组的步骤数，组内使用 Web 图标；
Shell、Web、Built-in 和普通 Tool detail 统一使用现有 Shell 详情底色与 2px 左外边距，同时保留各自内容、
内边距、字号和换行；不增加标签、分隔线或额外空行。详情填满当前内容轨道，移除旧的 52px 右侧预留；保留 2px 左外边距、结果/加载底色、字号、圆角和阴影。
底部和 Inspector 复用同一行为。用户展开或收起 command／Compact 时，summary 保留点击前的屏幕纵坐标；
加载切换到结果、错误或重试结果仍原位，不自动追到最新。内容较少的底部执行台保留点击时的外壳高度，
必要的末尾阅读空间避免收起时浏览器夹紧 scrollTop；既有用户高度调整仍优先。生产窗口与实测高度虚拟列表
共同保留该行，不靠扩大外壳解决详情宽度。用户滚轮、触摸或键盘滚动立即解除该点击锚点，继续自由阅读；
显式“回到最新”解除锚点并恢复既有跟随。文件预览按钮保留样式和点击预览，点击不展开 command。
仍不显示
standalone raw Evidence、Envelope JSON 或独立
“查看完整工具调用”。精确合同见
[Run Process Detail Surface v34](../../contracts/run-process-detail-surface-v34.md)。

### Runtime 终态文件变更与 AgentRun 文件变化

只有 [Runtime File Change Observation v10](../../contracts/runtime-file-change-observation-v10.md)准入的可靠
Evidence 才进入文件操作呈现。成功 read 的可靠单路径显示为不可展开的 `阅读 <basename>`；成功 write 的可靠
单路径显示 `编辑 <basename>`。有完整 before/after、unified snapshot、exact mutation 或已准入 reported mutation 时，每个文件作为同一
Canonical Activity 的 presentation row，明确 add 显示“新增”，其他显示“编辑”；没有可靠内容时不显示
`+A −D` 或空 disclosure。read 只属于过程事实，永不进入 AgentRun `Files Changed`。

当前 Runtime Host 的精确 `ROVAI_RUN_TMP` 是 Rovai 可重置的临时交付区，不是用户文件面。其目录内的 HTML、
图片或其他中间产物不显示为 `修改 <basename>`，也不进入 `Files Changed`；mixed 事件只展示其余普通文件。
已经持久化的历史卡片不重算。临时文件经 `rovai send --file` 发布后，附件由独立的 Thread Attachment UI 呈现。

同 Run/epoch 成功 Send 的 `--input-file` 来源由 Core 在生成 Files Changed 时精确排除，卡片与详情统计保持
一致；全部过滤后不显示卡片。来源可位于任意目录，`--file` 附件不因交付被过滤；原始执行文件行和 Command Diff
保持。界面直接消费已过滤的投影，旧无来源记录不回填。字段与恢复规则见[成功发送输入文件排除](../../contracts/runtime-file-change-observation-v9.md#成功发送输入文件排除)。

#### 文件操作与变更来源

文件操作使用阅读文件或笔形 16px 图标。动作词和文件名始终横向单行排列，之间固定保留 5px 间距；空间不足时仅文件名显示省略号，动作词与状态保持完整，完整路径保留在 title 与可访问名称中。执行抽屉与其他执行面使用同一布局。文件名以虚线底线按钮展示。canonical diff 修改文件行优先用 exact Run Activity Evidence 授权，并以来源 AgentRun
的 `executionRoot` 解析；无 Diff 的终态 Read/Write 行使用同一 Run Activity 来源，以该 Evidence 已准入的
文件操作路径校验并按 Run 根解析。历史 Run 缺少有效执行根时才回退 Thread 项目，缺少 Evidence identity 的历史 Diff presentation
保留当前 Thread workspace 兼容回退。鼠标或键盘点击后，来源校验与首屏读取成功时提交普通文件预览；
打不开时进入[预览失败页](file-preview.md#更新与错误)，不重复弹全局提示，也不覆盖其他文件的可读内容。写入行有 Diff 时，除文件名预览链接外，动作文字、图标、统计、空白和右侧箭头都属于同一个
可展开摘要，提供 hover/focus 反馈并控制原有 Diff；键盘可聚焦摘要并用 Enter/Space 切换。文件预览与
Diff 展开互不触发。展开后的代码宽度不得撑大执行抽屉、WebUI 或 MobileUI；长行只在 Diff 容器内部横向滚动。缺少可靠路径
不制造链接，缺少 Diff 不制造展开入口。

Renderer 不显示 `apply_patch` 父行或“编辑了 N 个文件”聚合层，不从 Tool 显示名、output、命令文本或当前文件
推测变化，也不为逐文件行创建新的 Activity identity。文件行留在现有“已完成 x 个步骤”集合内，集合计数仍按
Canonical Activity 计算。每行复用既有 File Tool 图标，顶格占满现有 Tool list 横条，不增加结构缩进。

Claude Code `Edit` 的 exact mutation 展开只显示 `− oldText / + newText` 片段，不显示 `@@`、旧/新文件行号或
推测上下文。同一文件连续 Edit 在 Command View 中仍按各 Tool 时序分别显示；Write、NotebookEdit、ApplyPatch、
失败/缺失 result 与 `replace_all=true` 保持普通 Tool Activity。

Cline 已确认成功的 Update 补丁或 editor 替换保留为 `reported_mutation`。Command 展开时显示“补丁片段”，
提示原生匹配可能调整文本、统计来自补丁。历史 Review 直接呈现同一份增删正文。
失败、未知语法、创建/移动/删除等未准入内容保持原有文件行回退。

每个 terminal `agentRunId + executionEpoch` 可以在对应 Run 的会话位置追加一张独立卡片，标题固定为
`Files Changed`。卡片位于来源 Run 最后一条公开消息后的结果区域；同 Run 有入队卡片时，顺序固定为
“最后一条公开回复 → 入队卡片 → Files Changed”。没有公开消息时才以完成时间定位。并行 Run 分别产生卡片，
不共享、不覆盖，也不会因相邻完成而视觉归属到其他队员。移除明确的 `runtime_diff_no_changes` 后，每个文件只要
仍有一个或多个可靠 Diff，就按既有归约显示逐文件 `+A −D`；同文件的 path-only operation 只保留在时序和
operation count 中，不阻止可靠 Diff 参与统计。只有所有文件都有可靠统计时，卡片显示
`N 个文件 · +A −D`；任一文件只有 operation-only 时，整张卡片回退为 `N 个文件 · M 次修改`。

Run 已成功、失败或取消但没有公开消息时，图片、入队卡片与文件变化按精确 `agentRunId` 组成运行产物区域，
直接使用该 `AgentRun.agentId` 显示队员头像和姓名。同 Run 的多个 epoch 共用一次作者头，图片排在文件卡之前；
不同 Run 保持各自作者和归属。头像、姓名沿用公开消息的人物信息卡资格与缺失头像回退，离队或移除队员保持静态。
该区域不创建 ThreadMessage、不合成正文，也不提供消息复制或回复；来源 Run 未加载时保留文件卡，不猜测作者。

仅当 Run 为 `cancelled` 且 `cancelReasonCode = user_requested_agent_run_stop` 时，在该 Run 最后一条公开
回复及全部产物之后显示一次“已停止”。既无公开回复、也无实际产物时，不新增产物区、队员头像或中断行；
中断状态仍可在执行台查看。标记只补充既有内容，不为取消事件合成空的输出区域。
标记采用居中的 12px 共用停止图标与 11.5px 中性文字，距上方内容 8px，点击高度至少 24px。
它与结果列共用 620px 上限、42px 缩进及窄容器回流规则。点击或键盘激活打开精确来源 Run 的执行详情，并沿用
执行台承载位置与关闭行为。后续 Run、其他队员和多个 epoch 共用按源 Run 定位的规则。仅已终态的手动停止使用历史标记。

入队卡片仅在其明确来源 Run 终态后出现，同 Run 的多张入队卡片按创建时间、创建 ID 排序，并始终排在
Files Changed 之前。两类卡片共用宽度不超过 620px、左缩进 42px 的结果列，距回复 14px、卡片间距 12px；
会话容器不超过 480px 时取消缩进，占满内容列，保留现有 MobileUI 外侧留白。
静态回执、旧记录兼容及缺失 Run 的回退由 [Member Creation Flow v1](../../contracts/member-creation-flow-v1.md) 拥有。

入队卡片在左侧内容区显示“新队员已入队”、姓名、角色、职责和填色性格标签，肖像位于右侧。
姓名为 24px / 600，职责使用正文色，角色与创建信息使用次级文字色。主体使用 `--surface`，
独立页脚使用 `--home-surface`，边框与页脚分隔线使用 `--line`；MobileUI 沿用这些 Token 的既有映射。
桌面肖像为 132×165px；会话容器不超过 480px 时改为 90×112.5px、姓名 22px，文字允许换行。
页脚仅保留创建者、时间和“配置智能体”入口，右侧使用 14px SVG 折线箭头，窄栏触控高度至少 44px。
配置入口仍打开现有队员运行配置，不在卡片内读取或展示队员的当前配置状态。

#### 文件列表与差异阅读

文件行按“目录/文件名”连续展示，目录与分隔符保持次级灰色，文件名保持主文字色。display root 根目录文件只显示文件名，
不补“当前目录”。宽度不足时优先从目录右侧按完整目录段省略，例如 `/xxx/.../CONTEXT.md`，文件名优先保留；
极窄时先隐藏目录，文件名自身仍超宽才省略。宽度恢复后还原完整目录，完整路径保留在 title 与文件行可访问名称中。
display root 内文件使用相对路径，
Runtime 明确报告的 root 外文件使用规范化绝对路径。卡片默认显示三行，更多文件由“再显示 N 个文件 / 收起文件”在原位切换；不增加行间分隔。
卡片保持细线轮廓，标题图标为 20px 单色 SVG、24px 占位，不加图标底块。
卡片含可靠差异时，header 右侧是无内边框、非品牌色且没有箭头的轻量“查看变化”文字入口，hover 提升文字对比；点击 header
进入[文件预览区](file-preview.md#file-change-标签页)的 `File Change·文件名` 标签页，并优先保留仍可审查的历史选择，
否则选择第一个可审查文件。点击有可靠差异的文件行进入同一 Review 并预选该文件。点击 operation-only 文件行直接以
既有 `run_evidence / open_current` 来源打开普通当前文件 Tab；根外绝对路径仍指向证据报告的文件，而非 Thread 项目内同名文件。
整张卡片都没有可靠差异时，header 文案改为“查看文件”
并打开第一项当前文件；具体文件仍由对应行精确选择。当前文件来源校验或首屏读取失败时进入同一文件预览区的
失败页，不启动系统应用；缺少可用证据身份、不能形成文件请求时沿用现有安全提示。
卡片不显示时间、“已保存”、Git 状态、参与运行或
底部 metadata。

Review 与普通文件共用预览区和标签栏，正常双栏中保留左侧会话、Composer 与审批信息。
宽预览内部使用文件列表与 Evidence 阅读面；选中项使用中性整行底色与细边框，不加左侧竖线。
窄预览的路径、当前文件统计和“打开当前文件”共用单行工具栏。多文件时点击路径即可搜索、滚动或用键盘选择文件。
完整净差异显示 unified diff 及可靠 hunk、旧/新行号。精确替换和原生补丁只显示增删符号及正文。
多次修改保留操作总数，按发生顺序展示有差异的代码块，相邻块用细线分开。
在已打开的混合 Review 中选中仅有路径的文件时，阅读区中央显示文件图标和“打开当前文件”按钮。
卡片上的 operation-only 入口直接打开当前文件。“打开当前文件”通过既有来源校验打开普通文件 Tab，历史 Review 保留原
选择和阅读位置；关闭预览或在单 Pane 模式返回时恢复原会话，不默认跳转系统编辑器。

卡片只读取 AgentRun/epoch 的版本化 projection 与受管 detail blob，不读取当前 workspace 或重新执行 Git。来源水位
推进后，`complete` 与 `no_changes` 都会失效并只重算该 Run/epoch；合法迟到事实可以让旧 `no_changes` 生成卡片，
也可以让既有卡片原位更新。卡片与 detail 使用同一 projection revision，Renderer 拒绝旧异步响应；已打开 Review
保留文件选择、展开、查找、滚动和 Pane 状态，失败时保留上一份明确标为待更新的可读内容并允许重试。没有可靠
Evidence 的 Run 不生成卡片；Review 也只读取同一 projection/detail，不补造行号或 diff。Git 与非 Git
项目行为一致。执行台不增加共享 workspace observation，
底部/右侧 placement、会话连接轨、Tool list 宽度和其他既有视觉结构保持不变。

### 模型、用量与终态错误

使用“智能体默认”的 Run 在既有 `.execution-run-meta` 中保持一个模型字段：尚无可信观测时显示
“模型 智能体默认”，首次 Runtime-native 观测到达后原位收敛为“模型 {modelId} · 默认”。固定模型
不增加额外模型字段；运行中后续换模不覆盖首值。长 ID 使用等宽单行省略并允许键盘聚焦取得完整 title，底部和
Inspector 复用同一语义。刷新不得自动打开执行台、改变 Run selection、移动焦点或创建 Toast/时间线消息。

当权威 AgentRun 已取消时，该 Run 中仍为 running 的 Tool Call 停止所有运行动画，并以中性图形和
“已停止”作为主状态。该展示只表达父 Run 已失去继续执行权，不改写子活动的 Canonical phase/outcome，
也不删除底层 Input/Action 审计；业务取消本身不产生外部效果待确认提示。明确 canonical cancelled 的 Tool Call
同样显示“已停止”，其他非取消路径独立投影的待确认提示仍保留。精确合同见
[Run Process Detail Surface v34](../../contracts/run-process-detail-surface-v34.md)。

当前非终态 Claude Code Run 收到安全 `runtime_api_retrying` Evidence 时，在精确 Run 过程内显示 attention
notice：“Claude Code API 暂时不可用”，并显示最新重试次数、等待秒数和“本次执行尚未结束，可继续等待或
停止执行”。同一 diagnostic 只显示最新 attempt，底部“正在处理”同步改为等待 Claude Code 自动重试。
该状态仍是 running，不产生 Tool、Toast、消息或终态 failure；Run 终态后隐藏旧 notice，真实失败继续使用
下述 Runtime failure 边界。Renderer 只接受固定 code/status 与有界数字，不展示 raw stderr、API body、
凭证、用户名或绝对路径。精确合同见
[Run Process Detail Surface v34](../../contracts/run-process-detail-surface-v34.md)。

同一 App/Core generation 内，权威 Run 为 `waiting/network_recovery` 时显示 attention 状态“连接中断，等待恢复”，
并说明只有在确认当前输入未被接收后才会自动重试；新 epoch 已进入正式恢复但 Input 尚未 accepted 时显示“正在恢复”／
“正在恢复连接”。`waiting/network_recovery_blocked` 显示 danger 状态“需要处理”和无 spinner 的“自动恢复已停止”，
说明安全条件已变化且不会自动重发，并保留普通 Run“停止”入口。Renderer 的 `online` 和 Electron system resume 只
唤醒 Core 安全检查，不直接发送输入；页面切换、窗口最小化和 Renderer 未产生 signal 不停止 Core timer。只有当前
恢复 epoch 的 Runtime Input accepted 后才清除过期网络提示，单纯连接或 Session 建立不能显示任务已经恢复。精确合同见
[Network Interruption Recovery v2](../../contracts/network-interruption-recovery-v2.md)。

failed AgentRun 的公开 `failure` 必须在对应 Run stage 显示 Core 已脱敏并限长的 Runtime 原始错误文本；
非空 `detail` 优先，否则回退 `summary`。错误位于本次 Run 的执行记录末尾，作为运行中断原因；即使没有
任何 Execution Evidence 也默认展开并直接显示，不能被空详情逻辑隐藏。AgentRun 不增加 Runtime 名称或
`origin` 标题，不翻译错误文本，所有 `origin` 统一使用 danger
错误底色；成员管理等非 AgentRun surface 继续使用各自既有标题与语义色。Renderer 不读取或展示原始
stderr、私有日志、内部 error chain 或 digest，也不从公开文本重新猜归因。

内部 accepted/outcome-unknown 在主界面显示普通红色失败，不显示“结果待确认”、spinner、“恢复中”或
“结束此运行”。诊断证据保留 Runtime 已接受、最终结果无法确认且原请求不会自动重发的真实类型；
Renderer 不确认成功、不重发正文，也不提供用户强制放行入口。

## Task、Approval 与停止

“设置 → 通用 → 会话”在世界地图下方提供默认关闭的“会话任务”开关，说明为“在所有会话中提供任务面板和队员任务工具；关闭不删除已有任务记录。”沿用既有行和 switch，不新增弹窗；只锁定保存中的本行，失败显示行内重试。

关闭或 Host 能力未知时，不渲染任务入口、面板、时间线卡片、计数、详情及新建/编辑 Dialog；已打开任务界面收起。仅焦点位于被移除任务控件时恢复 Composer 焦点，消息草稿、阅读位置及其他浮层不受影响。历史任务数据仍保留，关闭期间不能新读取或更新，但已开始的执行继续。重新开启恢复管理，不根据执行结果自动补写任务状态。事实边界由 [Durable Task v6](../../contracts/durable-task-v6.md)拥有。


每个 Task 在创建位置只显示一张读取当前五态文案、标题和负责人的实时卡。Inspector list/detail
负责发现和完整责任审计，Agent 过程负责执行事实；Task 取消不等于 AgentRun 或 ThreadTurn 取消。

执行审批和 Pi 原生问答位于 Composer 正上方的唯一非模态待处理 Dock。Header 用中性列表图标、“待处理”和总数，
Dock 内以队列计数和上一项／下一项导航呈现多项请求，保留 Runtime 原生选项、范围和决定身份。
Header/通知摘要只展开、定位并聚焦 Dock，不改变执行台位置或 Run selection，不强制切换详情内容；浮层按外部焦点规则收起。Approval 不进入消息时间线。

Desktop / 宽屏 Web 的 Dock 与 Composer 输入框同宽并对齐；窄会话列和 Mobile 继续跟随 Composer 的内缩轨道。单行顶栏显示当前请求摘要、
当前队员与 Runtime、队列导航和收起入口；命令与请求 JSON 原样展示，达到内容高度上限后局部滚动。
选项使用紧凑内容宽度按钮，严格保留 Runtime 的原始顺序、原生标签和 `optionId`，默认不显示内部 `consequence`，
也不通过翻译或术语替换改写 Runtime 文案。ACP 缺少有效 `name` / `label` 时直接展示 `optionId`；
Codex 无原生显示标签的决定由 Adapter 提供固定英文标签，响应值和作用域不变。
Core 管理动作的“拒绝 / 允许一次”属于应用文案，按钮文字、title 和无障碍名称跟随界面语言。
Claude stdio 不返回标签，Adapter 使用 CLI 2.1.280 已核实的原生 `No` / `Yes` / `Yes, and don’t ask again for: …`
模板，不随界面语言翻译；历史 Claude 两个旧中文 host 标签仅展示为原生英文，不修改冻结 ID 或响应。
Claude 的记忆选项只显示含规则范围的完整原生按钮标签，不额外显示保存 destination 或配置文件说明。
所有选项按内容宽度尽量同行排列，空间不足时自然换行，不为记忆项强制预留整行；长标签完整换行，
手机按钮至少为 44px 触控区域。规则与 suppression 边界见
[Runtime Launch v46](../../contracts/runtime-launch-and-verification-v46.md)。其他 Runtime 的内部 consequence 不展示。

审批保留橙色顶部；问答使用中性顶部和“等待回答”，不显示需要回答／需要确认等标签。Dock 使用中性边框，不增加左侧橙线或浮层阴影。原始 JSON 的底色与执行台 command
结果框共用 `--shell-result-canvas`，使用 11.5px 等宽文字，保留空白与局部滚动；请求区可由键盘聚焦和滚动。
审批按钮保留原生标签与顺序，使用淡中性边框、500 字重和明确的按下／提交中状态；跳过、否及次要审批按钮使用白底深色文字。
手机的上下标题、44px 控件、选项换行与可视高度适配见 [Mobile WebUI](../host-web-mobile.md#对话与执行)。

翻页保持刚触发的导航按钮焦点。边界按钮使用 `aria-disabled`，仍可保持焦点但触发无操作。
顶栏定位以及当前审批结束后接续下一项时只聚焦请求摘要；初次显示和普通刷新不主动聚焦决策按钮。
Reason 仅在空白归一化后与动作摘要完全相同或自身为空时隐藏，不作语义推断。其余原文默认两行预览，
超出时提供“展开全文 / 收起全文”，状态按审批 ID 隔离。容器宽度变化（含详情/文件区显隐与调整）时重新
计算溢出，不重置该审批的展开状态；完整说明始终可读，不因压缩而永久丢失。

Pi 的 confirm 使用“跳过／否／是”，select 使用完整选项行并点击即提交，不使用单选圆点或额外提交；
input 为单行、editor 为保留预填的多行输入，填写后提交。跳过按 canSkip 显示。不按文案添加自由输入，
只有后续真实 input 到达才显示文本框。审批仍调用审批接口；问答不受自动审批、bypass 或记住规则影响。
协议由 [Native Interactions v1](../../contracts/native-interactions-v1.md)拥有。

仅有一组上一项／下一项和数量；箭头与数字垂直对齐。底部抽屉展开时向下箭头表示收起，收起时向上箭头表示展开。
切换和收起不提交、不跳过；新请求追加并保留正在填写的请求及焦点，不按同一 Run 推断接续或自动切换到新题。按请求保存草稿，页面刷新后只恢复 Core
仍有效请求的草稿，结束后清除，不跨设备同步。保存和清理均按公屏 `threadId + public` 或私聊
`threadId + conversationId` 隔离，各面板不清理其他范围。原生超时移除卡片和数量，不保留常驻失效卡片。
原生问答发送成功、跳过或返回已处理时安静移出待处理列表，不弹成功 Toast；提交时发现过期或失效仍提示原因。
已确认发送失败时卡片内显示“提交失败，内容已保留”，恢复原按钮，不增加重试按钮；结果未知时保留草稿并禁用提交。
Web 发送前拒绝属于普通失败，不显示结果待核对；不同问题不因同类操作的未结提交互相锁住。
断线复用全局连接恢复，卡片不增加连接弹窗。无快捷键小字提示，不重复放置停止任务入口。

public Composer 不提供 ThreadTurn 或整轮停止。执行台保留既有 AgentRun Stop，
只停止当前聚焦 Run；底部和 Inspector 复用同一个直接停止入口与状态。
停止等待只覆盖 IPC 提交阶段，Run Card 文案为“正在停止…”；Applied 后立即显示 Core 返回的实际终态并刷新。
既有 cancel_requested_at 或 Runtime 清理未完成不产生停止 spinner；取消 Run 显示“已停止”并清除旧外部效果提示，
底层发送与 Action 证据不因此删除。
Run 卡片与步骤组均以权威终态优先：即使取消标记尚存，终态也不得被“正在停止 · 等待执行结束”覆盖；
已完成步骤保持完成；取消 Run 中仍为 running/waiting 的工具显示已停止，成功或失败 Run 中这些未收齐
结果的工具显示中性的“结果未知”，不显示转圈或待审批状态。该规则只收口本轮展示，不修改底层 Evidence、
伪造工具成功／失败或断言原生后台进程已退出；迟到的明确结果仍在原行更新，保留展开状态。
消息区占位按下节提供确认停止，Header、Task 卡和 Composer 不增加 Run-local 入口。accepted/unknown 只显示普通红色失败，
不与普通 Stop 同时出现。Run-local 请求不创建 Thread 时间线消息；新 public Thread 不生成 Turn-level 停止消息，
历史停止占位只按已有记录只读展示。精确资格、required/optional 后果与不确定态见
[Run Process Detail Surface v34](../../contracts/run-process-detail-surface-v34.md)。

## 会话中的队员占位

Core 领取完整输入后确认 `context_payload_too_large` 时，对应执行行显示“输入内容过大 · 查看详情”，
不加行下提示。点击打开原执行详情，即使没有 execution evidence 也显示持久化的安全失败原因；
文件附件或拆分发送的恢复建议只放在详情内。原消息完整保留，该错误行不因后续普通执行消失。
此类失败不提供原样重试／继续按钮；Composer 不估算最终输入预算、不提前拒绝发送。

公开会话执行条使用浅灰整行、独立转圈与无底停止图标。其余会话界面沿用生产样式。
每个 Run 尚未发送自己的公开消息时，固定在 Core 领取本次输入时的公开消息末尾；自己的消息成功进入公开时间线后，
按最高公开 sequence 接到该 Run 最新消息及其附属产物之后。其他队员、同一队员的另一个 Run、追加输入、
发送失败或尚未提交的乐观消息不移动它。公开消息按序号排列。
初始位置使用 Core 冻结的 `publicTailSequenceAtStart`；轻量重入和分页使用同一边界，不拉到当前最新消息末尾。
新执行行也必须越过锚点回复所属 Run 的入队、图片和 Files Changed 卡片，保持完整输出组。
同一轮紧接回复或产物的状态行与该组一起展示。相邻的无回复产物组按结束时间、独立执行行按开始时间排列。
例如用户先发后续消息，再停止尚未回复但已改文件的队员，顺序为「后续消息 → Files Changed → 你已中断 → 新执行行」。
同一消息区间内，任务卡按各自的创建时间排列。中断前创建的排在中断之前，新执行开始后创建的排在新执行之后。历史整轮停止记录也按事件发生时间参与排序。缺少有效时间的项保留原位。并列时间、分页和启动时间回退见 [Run Process Detail Surface v66](../../contracts/run-process-detail-surface-v66.md)。
缺少启动序号的旧 Run 沿用输入锚点，没有输入锚点时才按开始时间恢复。同一 Run 紧接自己的消息或产物时省去重复身份，
同一位置的其他 Run 按开始时间和 ID 稳定排列，各自显示身份；已创建的 queued Run 显示启动占位，
尚未形成 Run 的 Delivery、未开始的等待和私有单聊不占位。

独立执行行的头像与姓名复用消息头的队员卡片入口，支持点击与键盘打开；离开、删除或无法解析的队员
保持静态身份。姓名旁显示本次 Run 记录的可点击“模型 · 强度”，复用消息模型浮层，不回退到队员当前配置。
模型记录缺失时不显示模型摘要入口；默认且未观察显示“智能体默认”，强度只在有记录时展示。
紧接同一 Run 输出组时一并省略重复头像、姓名和模型，新 Run 仍展示自己的身份。

进展上方沿用消息引用样式展示本次 Run 的第一条原始输入，多个输入以数量入口展开列表。
来源按 `inputMessageIds` 的记录顺序去重，始终独立于执行行位置和最新进展；用户与队员消息均可定位。
点击引用滚动并聚焦原消息，保留草稿，不给消息正文添加描边或高亮；回到底部统一使用现有的
“回到最新”向下按钮，界面没有“返回执行位置”入口。选择列表项后将焦点交给原消息，Escape 则回到数量入口；
执行条和来源控件保留键盘操作的可见焦点。可见消息直接定位，较早消息只在点击后读取一个有界窗口；切群、其他导航或新定位
使迟到读取失效。纯附件显示文件名，旧记录无来源 ID 显示“来源未记录”，撤回／不存在显示
“原消息不可用”；读取失败可以重试，不拿附近消息补位。此入口不改变消息 Footer、复制／回复动作或执行控制。

正文与命令复用执行台投影。原文当前行逐字更新；原文开始下一行后，在同一个物理行切到下一行继续显示。
末尾换行或空行暂时保留上一非空行，整行高度不变；没有原始换行的长文本静态省略，不按标点、字数或宽度分段。
运行中左侧以 900ms 一轮的中性小圆环表示活动，执行条正文不使用 RunningText。停止提交、等待及失败使用静态状态图形；
命令保留既有工具图标。转圈独立于系统 reduced-motion 和外观“减少动态效果”，forced-colors 下保留静态图形；
该例外只作用于执行条，不改变执行台 RunningText 或其他界面的动态设置。
执行条为 42px 高的浅灰完整单行，无分段、竖线或侧标；沿用现有 690px 内容轨道。
右侧显示由真实 `startedAt` 计算的蓝灰色耗时，无下划线；活跃执行按秒更新，终态使用 `endedAt`，
缺少或无效的时间不显示，时钟回拨钳制到零。正文和时间共用对应 Run 详情入口，原文完整保留。
右键、长按或 Shift+F10 / ContextMenu 只提供“查看执行过程”；Esc 关闭菜单并归还执行行焦点。
queued 与初始化 `runtime_initializing` 统一显示“启动中…”，不显示耗时；当前 Run、当前 executionEpoch
已有非空正文、计划或工具活动就显示实际内容。旧轮次、缺失轮次、其他 Run、空白正文和原生阶段元数据不能覆盖启动反馈。
真实输入受理清除此状态后，无可见内容时优先显示合法原生思考短标题，否则从“{队员}正在为你推进…”、
“{队员}正在推进这项任务…”、“{队员}正与你一起推进…”中选择处理文案。每个 Run 的处理文案独立、等概率
随机抽取，允许连续重复，不按 Run ID 推算或按顺序轮播。Renderer 临时保留最近的选项，计时、快照更新、
重挂载和语言切换不重新抽取；完整页面重载可重新随机。中英文使用同一选项，队员姓名作为数据插值，不翻译 Runtime 原文。
公开回复、晚到回执及远程恢复不把已有当前活动退回启动提示；停止、等待及失败各用原状态反馈，不按计时猜测阶段。
停止图标与执行台共用，28px 点击区常驻、默认中性色与透明背景；悬浮整行或键盘焦点进入时出现浅红底，
时间与停止按钮的位置保持不变。粗指针下整行 48px、停止点击区 44px。点击后在入口旁显示非模态确认气泡，
完整问句为“停止{队员}的执行？”，操作为“取消 / 停止”；常规姓名单行，长姓名自动换行，短后缀不拆开。
问句 13px 常规字重，动作 12.5px、32px 高，粗指针扩展为 44px；沿用主题浮层 Token。
停止按钮按正常文字决定宽度，不为提交文案预留位置；提交时在原位置显示小转圈并禁用重复操作，
保持气泡与按钮尺寸。减少动态效果时保留静态忙碌图形和可访问状态。失败在气泡内提示并恢复操作，可原位重试。
默认焦点在取消；取消、Esc 和点外部不提交，Tab 可以离开，关闭不自动抢回入口焦点，输入框仍可继续输入。
气泡跟随入口定位、避开窗口边缘；非提交状态入口离屏即收起。确认只停止对应 Run，保留已发送消息与草稿；
自然结束后占位和确认一起移除，不增加执行完成行。

自动恢复期间，执行行、头像栏及执行卡节点均用中性色转圈。只有“需要你处理”使用提醒色暂停图标。
失败显示“执行失败”及可读原因，符合重试资格时显示刷新图标和“重试”。取消行以常规字重显示“已停止”、最终耗时及符合资格的播放图标和“继续”。
执行行与执行卡都保留具体停止原因，例如“已停止 · 应用已退出”。若失败详情在本卡内，且没有具体原因短语，状态位只写“执行失败”。

App 退出取消与手动停止使用相同的保留规则。因删除输入而取消的执行，若其已领取的输入全部删除、投递集合
覆盖完整且没有插话绑定到该执行，主聊天收起停止行。已绑定的插话即使在较早的分页中，也会保留停止行。
群聊的执行历史仍可查看已载入的记录。
继续入口沿用 Core 投影的资格。
手动停止的历史标记显示“已停止”，保留条期间由执行行承载同一次停止状态。
会话的继续／重试按钮按文字自然占宽，与耗时分属独立的点击区域。执行台的图标按钮按状态显示“继续执行”或“重试”。
提交期间原位显示忙碌图形并禁用重复提交。
原输入全部按同版本在原队员队列中等待时，Core 返回 `hasAcceptedContinuation`，执行条收起。切群或刷新使用同一投影。

切群缓存预览为符合准入条件的失败／停止行保留结果，最新投影就绪后显示。回执和历史中断标记在此期间也遵循同一归属。
网络回执丢失时保留普通继续／重试入口，内部复用同一请求，
不增加“结果未知”交互。新 Run 开始再展示，再失败时重试新 Run；执行台历史记录仍可主动多次继续执行。
新 Run 不改变原消息与草稿。仅每位队员最新且尚未受理续做的公开取消或 batch 失败可保留占位，
私有单聊和正常成功不保留。输入过大拒绝继续保留在原输入位置，不提供原输入重试。
已发消息的复制／回复按钮、分组、文件与图片不变；桌面静止时仍只有最新一条队员消息的复制／回复常驻。
桌面行高 42px，停止与继续／重试操作高 28px，粗指针扩展为 48px 行高、44px 目标。精确边界见 [Run Process Detail Surface v67](../../contracts/run-process-detail-surface-v67.md)。

## 原生子代理 command

主／子工具与根正文共用同一个执行列表及连续工具组。子代理独立正文不混入根正文；真实工具返回在该调用的普通详情中保留。
机器人图标只表达 Core 已准入的 agent 工具类型；复用现有单文本区、summary、状态、重试和键盘滚动，不增加专属详情、标签或面板。
完整身份、状态、排序、匿名文字边界与更新规则由 [Run Process Detail Surface v63](../../contracts/run-process-detail-surface-v63.md) 拥有。

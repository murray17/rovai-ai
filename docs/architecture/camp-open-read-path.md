---
document_type: architecture
architecture: camp-open-read-path
authority: desktop-camp-enter-and-progressive-read-boundaries
status: accepted
last_updated: 2026-12-15
---

# Thread Open Read Path 架构

字段与窗口见 [Camp Open Projection](../contracts/camp-open-projection-v35.md)与
[Camp Conversation Find v1](../contracts/camp-conversation-find-v1.md)。本架构把“进入会话”、
“继续阅读”、“查找完整当前会话”和“检查运行详情”分成用途明确的接口，同时保持 SQLite Read Side
为唯一权威。

## 回复链独立读取

回复详情由 [Thread Replies v1](../contracts/thread-replies-v1.md) 拥有独立的按需读取与有界正文缓存。
它不扩大 Thread Open 的消息或 Evidence 窗口，不以 Run inputs 合并话题；索引遍历仅涉及单链身份，
分页不等于固定遍历成本。失效复用现有通知，执行过程继续使用既有 Run 窗口。

## Component authority

| Component | Responsibility |
| --- | --- |
| Main Window Session | 只冻结并返回本地恢复目标与设置位置；不等待 Core，也不保证目标领域数据已经加载 |
| Renderer startup controller | 快照返回后立即显示候选目标的一级页面框架；候选 Thread 与 committed Thread 分离，只有 enter 成功才提交权威 Thread 内容 |
| Renderer enter controller | 生成 trace/command ID、selection generation 与 high-water fence；应用内缓存未命中时保留当前 surface，投影到达后原子 commit 目标 Thread/项目并完成 meaningful paint，再确认可见来源并仅更新目标导航行 |
| Electron Main bridge | allowlist typed method、记录不含内容的 IPC roundtrip/response bytes；不组装或缓存领域投影 |
| Core request ingress | 持续接收请求；`threads.open` 与可能纯读的 `threads.enter` 进入有界双 worker 读取队列，有顺序要求的命令与需修复的 enter 交给原 FIFO worker；执行窗口 page/changes 继续复用既有独立派发任务，不建立优先级调度器或第二套 RPC |
| Core Thread enter module | 在共享 Database mutex 内判断 activation state、原 Envelope receipt 和 Lead；Pending 与有效新 User enter 直接读取投影，旧回执、冲突、非 User 或需修复状态回到原命令路径并重新判断，必要时 reconcile 后再读；缺失或 rejected 时 fail closed；不执行取消或文本维护 |
| Core Thread open read model | 在单一 SQLite transaction 中组装业务首屏投影、空 Execution Evidence、有界业务 coverage 与 high-water；保留已返回 Run 的定向原始 Evidence 计数和独立 change watermark，不计算 Thread-wide Evidence 总数；不读取 event_log 或 Context Manifest/Action history，不执行业务 SQL 或 Blob/文件写入 |
| Thread message history read | 以 stable sequence cursor 读取 earlier page；不回放 event 构造第二真源 |
| Thread conversation find read | 扫描当前 Thread 公开 user/agent 正文投影，返回 exact total 与一个选中命中；不改变 Agent-facing discovery search，也不返回完整结果集 |
| Run detail read | 可见展开的 Run 使用逻辑操作窗口与相邻页预取，单条展开复用 content 接口；大 Evidence 正文继续按需读取，不随普通 Thread open 挂载 |
| Full Thread snapshot | 兼容、诊断与定向测试面；保持纯读，但不服务普通 open/refresh |

## Enter and refresh flow

公开 Run 列表、Run coverage 与文件变更卡片直接通过 `agent_run.camp_id` 的会话索引选择运行，
再按 Run 身份读取关联记录；不通过旧 CampTurn 回退归属，不扫描其他 Thread 的 Run/文件变更投影。
只由旧 Turn 关联的公开执行卡片退出这些列表，原始数据与消息正文保留；不增加 Migration 或历史回填。
当前单聊的 Turn 归属和定向 Run 详情、诊断继续由原接口拥有。精确范围见
[公开执行归属](../contracts/camp-open-projection-v32.md#公开执行列表的会话归属)。

service 读取投影时不执行取消修复或文本定稿。退役两阶段取消协议留下的持久中间态在 Full Core 启动时、
通用 execution/input/delivery recovery 之前一次性使用统一 settlement 收口；它只匹配精确取消意图和未完成关联状态，
后续启动跳过已结算项。ReadModel 另对 #153 已写入的精确取消失败形状做只读兼容：有 cancel intent、无 Runtime terminal source 的
`failed/accepted_input_outcome_unknown` 公开为 cancelled 且无外部效果提示。它不更新原行或底层 evidence，
也不匹配普通 Recovery Blocker resolution。

Open 仅读取当前 Thread 的业务表。它及其嵌套 loader、CTE、view 不得访问 `event_log`；消息专用
`load_open_messages()` 复用正文、附件和 presentation hydration，但不查询 publication event sequence。
附件 hydration 对 source refs、Managed v2 和 legacy rows 统一返回无路径 View 与
`availability = unknown`；Open、earlier、around、thread 和 timeline 不为可用性访问文件系统。
消息模型信息按当前返回窗口的消息 ID 一次性关联已有 source Run 冻结配置，检查 Thread 与作者身份；
只投影 adapter、model、effort，不复制持久数据，也不依赖独立的 96 Run 窗口。分页与 around 使用相同 hydration，
缺失记录不回退到当前 AgentProfile，且不扩大消息窗口或访问事件／证据历史。
`throughGlobalSequence` 仍从 `event_sequence` singleton 读取，不通过事件表求最大值。移除 timeline 与其
exact count 后，打开成本不随其他 Thread 的事件历史增长；执行详情改由独立窗口读取，完整历史仍可按需访问。

Open 既不精确计算也不公开 Thread-wide 原始 Evidence coverage。最多 96 个返回
Run 仍包含各自的 `executionEvidenceCount` 和 `executionEvidenceChangeSequence`，两者从 `agent_run_id`
定向获得；前者是原始行数，后者是新 Evidence INSERT/UPDATE 的单调水位。Renderer 只用后者失效增量窗口；
原位更新时行数可以不变，因而计数不得再充当 revision。
历史 Run 水位保持 0 且不回填，初始 page 与旧 refresh-ID 兼容读取仍可用；原始计数不是全 Thread 合计，
也不被最多 96 个 Run 的局部求和代替。因此打开 Thread A 的 SQL
VM 工作量不得随 Thread B 的 Evidence 历史规模增长。

Run 标题由 ReadModel 按所返回 Run 的首条输入或历史触发关系定向取得，作为有界 `inputSummary`
随 Run 返回。它复用当前消息正文渲染与附件 metadata，不依赖首屏 20 条聊天消息、不扩大历史窗口、
不回填持久副本。Renderer 直接使用该摘要，因此重启、缓存淘汰和聊天分页不会让旧 Run 丢失标题。

此边界只约束投影读取，不撤销已执行 Active reconciliation 的 command receipt，也不修改完整
`camp_snapshot()`、显式 History/Find、Navigation 或 `events.subscribe` 的审计与 invalidation 语义。
Migration 168 只增加新水位字段并保留历史默认值；无需清理旧数据、回填历史 Evidence 或给旧 event 查询补索引。

普通 enter 的纯读路径与后台 open 可独立于无关的有序请求执行。两个读取 worker 共用一条有界队列；enter 的纯读判定和投影
在同一次 Database mutex 持有期间完成，无法确认纯读时把原请求送回 FIFO，由既有命令处理重新校验回执和
Lead。明确依赖某次写入的读取仍在该写入回执后发起。会话打开继续使用同一 Database mutex，
分流只消除不占数据库锁的 FIFO 等待。搜索请求的独立只读连接见 [Navigation Search v2](../contracts/navigation-search-v2.md)。

取消、成功与失败的普通终态继续由 Domain Command Gateway 在业务事务提交后收尾文本；受控关闭和
planned-shutdown 的直提交流程在自己的提交后调用同一入口，不在 Adapter 回调重复实现。若业务与回执已提交、
文本定稿失败，原 block 保留单调到期时间，Core 按最早 `retry_not_before` 安排一次性重试；无失败时不设
重试 timer，尚未到期不扫描 Run/Thread。成功复用 block event 更新执行台，失败有界退避；重试绝不重放业务。
该进程内状态不承诺跨重启恢复尚未持久化的正文。

```text
app click / notification target
  -> Renderer threads.enter(traceId, commandId, threadId)
  -> cache miss keeps the current surface; no target route is committed yet
  -> Core reads authoritative activation state
       -> Pending: skip reconciliation
       -> Active: replay prior receipt or validate current Lead; reconcile only when needed
  -> Core read transaction + bounded business collections + per-returned-Run evidence count/change water + throughGlobalSequence
  -> Main parses typed response
  -> Renderer atomically commits target Thread ID + project + recent Thread surface
  -> next meaningful paint
  -> background target row read / observed campViewed / authoritative row update

cold startup
  -> Renderer shows the shared startup canvas from its first frame
  -> Main Window Session returns a frozen local target
  -> Renderer mounts the target route shell beneath the shared startup canvas
  -> Renderer queues threads.enter ahead of Overview/preferences/runtime health
  -> Core activation-aware enter + bounded business collections + per-returned-Run evidence count/change water
  -> Renderer restores the target and fades the canvas after meaningful content is ready
     (new Thread locations are recorded only for Active Threads; older saved Pending IDs can still open)
  -> background navigation / campViewed / project restore

Core event invalidates active Thread
  -> coalesced Renderer threads.open(traceId, threadId)
  -> accept only non-regressing high-water
  -> preserve explicitly loaded earlier message pages
```

Core 在可靠终态持久化后发出的 `agent_run.terminal` 必须使 Renderer 重新读取当前 Thread 的权威投影；
Renderer 不得从通知 payload 推导终态，也不得等待用户重进 Thread 才收敛。当前通知未必携带 `threadId`，因此
Renderer 可以对当前 Thread 做一次有界的额外 refresh；通知明确携带其他 Thread ID 时不得刷新当前 Thread。
`agent_run.runtime_model_observed` 与其他 Run projection 变化共用上述 invalidation/refresh 路径，但必须精确匹配
当前 Thread。它只使 `AgentRunView.runtimeModel` 从默认未观察态收敛到首个可信模型，不进入 timeline、
ThreadMessage 或 Run detail Evidence，也不自动打开执行台或改变当前 selection。

同一 Thread 的 event-driven refresh 只允许一个 `threads.open` 在途；在途期间到达的一个或多个 invalidation
合并为 dirty 状态，并在当前读取完成后至多追加一次 trailing refresh。不能只复用旧 Promise 后丢弃新的
invalidation，因为后一个终态可能在首个 read transaction 开始后才持久化。trailing refresh 期间再次变脏时，
按同一规则继续到安静点；Thread 切换与 high-water fence 仍负责拒绝旧 Thread 或倒退投影。发送消息、重命名
Thread 和更换 Default Lead 后的纯视图刷新也由同一 coordinator 合并，避免并行提交重复 `threads.open`；
未知命令结果所需的定向确认读取不在该合并规则内。

当前 Thread 的 `threads.open` coordinator 与全局 Navigation coordinator 是两个用途不同的 seam：前者维护已打开
会话的完整内容和 high-water，后者按 Core post-commit invalidation 的范围重读目标行或分组。终态事件可以同时
使二者失效，但不得让当前 Thread refresh 代替后台 Thread marker 收敛，也不得为每个 Thread 建立 Navigation timer。
全局合并、失败退避、可见性与 20 秒安全刷新见
[Desktop Navigation Refresh](desktop-navigation-refresh.md)。

Navigation 正常刷新直接读取 camp 的活动/完成摘要，无需聚合历史事件。活动摘要在发布/终态事务中更新，
仅升级时一次回填。普通 enter/open 不全局失效、不触发侧栏完整读取或使命/技能目录查询；初次启动、未知
范围和完整性恢复仍可读取摘要完整快照。已读只确认已正式展示水位以内的新完成内容，回执返回目标行；
重复确认不写入。可见通知来源确认仍遵守 [通知合同及其继承条款](../contracts/notification-episode-v12.md)。

缓存只保存最近的 Thread 业务投影；collection 保持有界，执行详情将实测高度虚拟列表与跨 Thread 保留的有界数据缓存分开。cache hit 可立即
恢复阅读面，但仍由 high-water refresh 验证；cache miss 不把
当前 Snapshot 清空，也不提前切换 route。普通请求在 400 ms 内不呈现 loading，超过预算只在目标导航行
显示非阻塞进度。schema mismatch、Core restart、Thread mismatch 或 sequence regression 使缓存失效。
Renderer 不通过 event replay 补齐权威对象。

## 队员创建回执

Snapshot/Open 在同一读事务内按当前 Thread 索引读取 `member_creation` 的静态身份快照。它不读取当前队员状态、
不回放工具 Evidence 或 `event_log`，不扩大消息/Run 窗口。`thread.memberCreated` 只提示重读当前会话；
重开以表为准。卡片链接交给现有队员页处理实时状态。字段与原子边界见
[Member Creation Flow v1](../contracts/member-creation-flow-v1.md)。

## 用户消息目录与定位窗口

进入 Thread 时先取得并展示正文首屏，再由页面独立读取完整用户目录；同一有效目录请求合并，不在激活／恢复时预取。
Core 仅选择直接 reply 到目标用户消息的首条有效队员回复，悬浮／聚焦后才读取一个摘要，不使用 Run／Turn 推断。
目录标题与回复摘要共用格式化逻辑。正文为空时先取按引用顺序拼接的用户批注，再回退到附件名和选文。详见[全会话导航合同](../contracts/camp-open-projection-v38.md)。
预览只在该条回复的主键读取中关联作者 Profile 的 ID、当前姓名与头像引用，并与摘要材料同事务返回；
完整目录不携带身份或图片，图片仍由既有受管头像入口惰性读取。头像引用变化只使访问过的预览失效，不刷新目录。
正文保持原有连续分页。Renderer 的锚点局部模块持有目录、访问过的预览与单个可替换定位窗口；不把 around 消息
回填到正常正文 coverage。只在展示层按 ID/版本合并；读取窗口与真实 next-row 边界证明缺口，分页入口和自动加载
均留在正常连续区间之前。已有通知、引用、查找读取不扩展成统一窗口框架。

公共时间线超过 100 个结构项后，`TimelineVirtualList` 按视口与缓冲区调用行渲染，消息关联的产物仍在同一测量行。
稳定 ID、高度缓存和可见消息锚点管理挂载与滚动；向上分页、宽度变化及异步尺寸变化保留阅读位置，只有原本跟随
最新内容时跟随尾部。焦点、原生选区和展开入口所需的行单独保留，释放交互状态后卸载；缓存按时间线生命周期回收。
消息已在数据中但离屏时，搜索、来源、回复和通知定位先挂载目标再走原滚动／聚焦链路，无需再次读取 around。
真实可见来源仍按视口相交计算，缓冲区与保留项不代表已读；复制／导出继续使用消息数据。

目录材料和水位在同一读事务取得，释放共享 Database 锁后再格式化；直接回复通过 reply 等值前缀组合索引定位。
旧目录可继续显示，resync／相关失效立即撤销缓存定位可信度，最新有效目录才恢复；缓存点击不主动清除承载目标的窗口。

实际消息写入在同步事务作用域收集最小变化提示，提交成功后沿既有 Host output / Web SSE 发送；无关命令不反查事件范围。
标题目录只响应用户可导航状态与名称变化，Agent 回复使已访问预览失效。提交后提示和读取水位仅负责新旧响应隔离，不把全局执行事件当作目录版本。

## Execution window flow

可见展开的 Run 在首屏后读取一页 `agentRunExecution.page`，按详情高度估算页大小，并预取相邻更早一页。
用户滚到边界或主动点击才继续加载；预取不挂载 DOM，也不递归读完整 Run。操作开始/完成按稳定身份合并，
较早但仍运行的操作由最新页补充，不影响历史 cursor。完整输出和文件 Diff 在单条展开后读取。

`agentRunExecution.page/changes` 不等待无关的有序 Core request 返回，也不以前一轮 `threads.enter/open` 响应
作为前置条件。Core 的输入读取与有序 FIFO worker 分离，执行窗口沿既有独立派发路径直接进入读取；Thread
投影和执行窗口都在离开数据库临界区后再序列化响应。因此，无需数据库事务的慢准备或响应组装不能把冷展开
压在队尾。该边界不伪造数据库并发：运行中活动文本仍由原 `Database` 对象叠加，page/changes 与写入、Thread
投影继续竞争同一个数据库 mutex；只有测量证明这里仍是主要等待时，才另行评估终态只读连接。

Renderer 保留连续已加载区间，用实测高度占位虚拟化视口外内容；长工具组内部同样虚拟化。首屏 12–48 项，
历史页 64 项；只有用户接近未加载边界才读下一批。正文在可见行中读取，命中缓存或在途请求则复用。
运行中通过 `agentRunExecution.changes` 按独立 `changeSequence` 水位追加/更新逻辑项，同时刷新任何原地变化的
生命周期记录；固定展示 `sequence`、Evidence 行数和 `executionEvidenceCount` 都不能充当更新游标。
增量合并不改变历史 cursor，不把可见内容裁回最新一页。Thread 切换只卸载订阅与 DOM，保留有界 session 缓存；
切回先显示最新缓存，再补齐变化。虚拟高度调整与翻页保留锚点，初始跟随意图等异步内容到达后完成。
预算、淘汰后按需恢复和字段由 Thread Open v24 拥有。

## Run 主线与展开组读取

执行详情沿用已有 page/changes 派发与 Thread/Run 归属验证。Core 的 execution_window blocks 模块从既有
Evidence/Canonical operation index 在读取事务中计算块边界、完整组计数与代表项；无新增表或后台投影维护。
Renderer 的 ExecutionWindow 拥有主线块游标，ExecutionGroupWindow 拥有单组子窗口，公开输出仍由既有
content cache 与精确详情请求拥有。两个窗口同用 Run 原生滚动容器，缓存、展开、内容和 DOM 窗口分别有界。

### Renderer 实时执行订阅

Desktop 公开执行增量由 transport-scoped `RunLiveEvents` 按 Thread、Run、execution epoch 定向合批，
不进入 BusinessApp 的整页正文状态。只有挂载的执行预览、Run 卡或活动地图订阅对应运行；
无关运行不积累界面正文。重复或过期增量保持快照引用，多个可见区域共享同一运行的订阅与 32ms 合批。
最后一个订阅释放时清理该运行与计时器；预览仅保留有界尾部，不拥有完整事实。
单行摘要从当前可用执行投影中取最后一个非空原文行，保留行头，超宽部分由样式静态省略；
同一行持续增长时不采用滑动尾部窗口。可见性按完整可用叙述判断，避免截断语法后显示原本隐藏的内容。
纯文字使用快速判断；带标记、实体或转义的输入仍经过既有 Markdown／HTML 清理规则。
实时存储的既有预算与详情窗口补读规则继续生效，摘要不拥有完整事实。

收到终态时先提交已到达的本地批次，再结束该 epoch 的实时接纳；不等待完整记录补读才呈现终态。
关闭重开、失效和重连仍由现有 ExecutionWindow page/changes 与内容读取恢复，Core 保持唯一持久真源。
Web 保持授权 invalidation 与既有窗口补读，不把 SSE 失效解释成原始 Core 正文事件。

Renderer 的历史几何观察因历史数据变化、历史内交互、滚动、真实尺寸变化及显式定位推进；Composer 自身的光标事件
不驱动历史重测。消息正文直接呈现，不按长度增加加载占位。时间线的 `ensureMounted` 等待目标行和显式标记为
`data-timeline-pending` 的内容完成，并在目标移除或组件卸载时结束等待；不新增 Core 协议或读取真源。
显式挂载支持 AbortSignal 取消，取消返回空目标并清理待挂载项。搜索返回由局部取消句柄持有，
发送、回到最新、滚动和新的显式定位优先；取消同时结束目标挂载与最终偏移恢复，不覆盖新的跟随状态。

薄索引保留全 Run 元数据扫描与有序候选索引成本，折叠组传输量与子项数脱钩；不把这项优化声称为常数时间数据库查询。初次短内容
有界自动补齐，失败原位恢复，历史阅读锚点优先于后台更新。协议和预算见
[Run Process Detail Surface v43](../contracts/run-process-detail-surface-v43.md)，取舍见
[V1.72-D10](../versions/v1.72/decisions.md#v1-72-d10)。

## Complete conversation find flow

```text
Command/Ctrl+F in mounted ThreadWorkspace
  -> map view switches to the existing conversation surface
  -> Renderer thread.messages.find(threadId, query, selectedIndex?, visibleAnchor?)
  -> Core exact scan in an independent read-only snapshot outside the main queue
  -> response contains total + one target only
  -> target missing from loaded message data
       -> Renderer thread.messages.around(threadId, messageId)
       -> merge bounded anchored window without changing open coverage
  -> ensure target row is mounted in the viewport window
  -> center target, keep find input focused, highlight visible body occurrences
```

导航搜索的消息结果带 Thread ID、查询和消息 ID 进入。只有正式目标工作区消费意图，
以消息 ID 为 anchor 查找。原消息失去匹配时，按查找合同选取可用落点并提示。使命桌面沿用使命入口，Mobile 整页展示。

Find 不属于 Thread enter meaningful-paint 依赖，也不得预取完整历史。Renderer 的本地高亮只消费已挂载
公开正文节点；exact total、顺序和目标由 Core 响应拥有。查询、Thread 或 request generation 已变化时，
旧 find/around 响应必须丢弃。关闭查找恢复打开前阅读位置与焦点，不修改 Draft、Inspector、Approval、
执行台或领域已读状态。

冷启动 route shell 只证明恢复目标已确定，不证明 Thread 存在；Active Thread 也不保证 Default Lead 已 reconcile。
它不得设置
`activeThreadId`、触发 `campViewed`、提交下次恢复位置或启用 Notification navigation。Thread、Members 与
Memory 仍分别拥有读取与错误状态，但冷启动可见反馈共用不透明整窗品牌画布：从 Renderer 首帧起只显示品牌标记，
真实目标提交后淡出。Main Window Session、Thread、Members 或 Memory 的冷启动读取失败进入独立整窗恢复面；该呈现变化
不授予权威查询、route commit、已读或恢复位置写入能力。应用已就绪后的普通切换继续使用各自的局部反馈。

## Failure boundaries

- Active enter reconcile/read 或 Pending enter read 失败：保留原 surface 并显示非阻塞错误，不展示未取得
  权威投影的新 Thread；
- 从团队或队员入口带名单打开草稿时，来源页通过离开保护后等待正式读取，不先提交缓存预览。本机草稿载入后，托盘应用一次名单。目标读取失败时保留来源页与原名单。
- 冷启动 enter 失败：调用一次 `threads.exists`；只有明确为 false 才回到 Quick Chat，true 或存在性检查失败
  都保留候选 shell 并允许重试，不分页扫描 Navigation groups；
- 首屏后项目导航恢复失败：已打开 Thread 保持可用，在导航 surface 报错，不回退快速对话；
- earlier page 失败：保留已加载消息和滚动位置，原位允许重试；
- detail 失败：只影响对应 Drawer/Inspector，不覆盖会话与 Draft；
- 快速 A→B 切换：旧 generation、旧 Thread 或倒退 high-water 响应一律丢弃。

## References

- [Core 受管内容不变量](foundational-invariants.md#core-managed-content)
- [协作与执行准入不变量](foundational-invariants.md#collaboration-admission)
- [Camp Open Projection](../contracts/camp-open-projection-v35.md)
- [Camp Conversation Find v1](../contracts/camp-conversation-find-v1.md)
- [Desktop Navigation Refresh](desktop-navigation-refresh.md)

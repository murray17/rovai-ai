---
document_type: ui-component-contract
authority: renderer-execution-tools
status: accepted
last_updated: 2026-12-13
---

# 执行台工具、命令与文件变更

[工具分组](#toolcompact-与过程分组) · [原生用途](#shell-原生用途说明) · [命令与结果](#shell-命令与结果) · [文件变更](#runtime-终态文件变更与-agentrun-文件变化) · [差异阅读](#文件列表与差异阅读) · [子代理](#原生子代理-command)

卡片、定位、审批与停止见[执行台](conversation-execution.md)。本页规定单个 Run 内的操作如何分组、展开和展示文件证据。

## Tool、Compact 与过程分组

命令、文件操作及其失败作为可展开 Tool Call 留在对应 Run stage。已读取 Evidence 中的 Tool chronology
按窗口呈现。往上滚动自动读取更早记录，向下滚动恢复已读缓存。运行卡片与工具组在读取时显示加载提示，失败时提供原位重试。工具组空闲时仅保留 1px 哨兵，拖动滚动条到可见边界也能继续读取。“回到最新”采用最新缓存并跳转；首次展开执行中 Run 时，首屏与完整正文
异步到达后仍定位到最新。历史阅读期间后台只更新最新缓存，不替换当前窗口或抢滚动位置。[主线与工具组缓存预算](../../contracts/run-process-detail-surface-v43.md#主线页和增量)及[滚动补页](../../contracts/run-process-detail-surface-v63.md)按读取范围执行，保留未加载状态。

Built-in Tool 有唯一已确认
Shell 载体时，标题使用完整命令的单行预览，展开显示 `$ command` 与下一行原始 JSON／文本输出，保留正文参数
和多行输入，沿用 Shell Evidence 的按条惰性读取。Core 操作身份、图标和状态保持不变；不新增入参存储。
缺少可靠关联时回退对应 `rovai` CLI 名称和同一 operation 的 Core 公共 `canonicalInput`，省略投影辅助事实和
由消息面拥有的 Send 正文或历史 Gather 正文；没有可显示入参时为无箭头静态行，不借用其他调用的结果。
纯 CLI Shell 的完整成功返回值与其生命周期内唯一 Core 调用精确匹配时，折叠到 Built-in 行；单记录生命周期
改用同 Run、同 epoch、紧邻序号和精确结果 digest 证明关联。混合命令、帮助、
提前失败或不确定关联保留。底层 Evidence 和 Canonical 身份不变。见[单记录中的 CLI 载体关联](../../contracts/run-process-detail-surface-v42.md#built-in-cli-载体在单记录生命周期中的关联)。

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
沿用本地 Managed Blob 惰性读取，不投影到渠道、局域网执行台、世界地图或公开 Evidence。归属与读取规则见[压缩事件](../../contracts/run-process-detail-surface-v29.md#本地展示事件)。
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

### Shell 原生用途说明

在桌面与已登录的 Host Web，已可见的普通 Shell 步骤优先显示同一次调用的非空 `toolDescription`；工具行、活动组头、会话执行行和世界地图共用这一规则。说明不改变运行中步骤的可见性。缺少说明时使用命令预览；没有公开命令时沿用该步骤的标题回退。内置操作及其关联步骤、阅读摘要、文件操作和 Diff 行保持各自标题。

工具行悬停显示命令预览，展开后读取完整命令及已保存的输出。活动组头悬停显示组头文字。会话执行行保留活动或状态标记，省去工具图标。说明使用正文字体，命令、阅读与编辑摘要及工具名使用代码字体。执行台工具行的图标规则保持不变。地图按纯文本限长展示说明。审批区保留原始请求；LAN 只读执行台快照与 SSE、飞书实时卡和纯文本时间线继续使用命令投影。说明的采集、规整和证据预览预算见 [Run Process Detail Surface v62](../../contracts/run-process-detail-surface-v62.md#shell-原生用途说明)。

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

## Shell 命令与结果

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
“查看完整工具调用”。见[执行内容](../../contracts/run-process-detail-surface-v34.md#执行内容)。

## Runtime 终态文件变更与 AgentRun 文件变化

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

### 文件操作与变更来源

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

### 文件列表与差异阅读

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

## 原生子代理 command

主／子工具与根正文共用同一个执行列表及连续工具组。子代理独立正文不混入根正文；真实工具返回在该调用的普通详情中保留。
机器人图标只表达 Core 已准入的 agent 工具类型；复用现有单文本区、summary、状态、重试和键盘滚动，不增加专属详情、标签或面板。
身份、状态与排序见[子代理执行主线](../../contracts/run-process-detail-surface-v58.md#一条执行主线)。

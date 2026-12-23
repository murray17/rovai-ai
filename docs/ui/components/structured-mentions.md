---
document_type: ui-component-contract
authority: renderer-composer-atoms-and-structured-mentions
status: accepted
last_updated: 2026-12-23
---

# 结构化 Mention 与 Composer Atom

[队员](#member-typeahead) · [Skill](#skill-typeahead) · [输入法与键盘](#ime-与键盘) · [剪贴板](#clipboard) · [公开引用](#公开引用候选) · [文件与目录](#项目文件与目录候选)

<a id="不得回退的交互合同"></a>

## 产品边界

Composer 是结构化纯文本输入框，不是富文本、Markdown 或通用文档编辑器。`# title`、`**bold**`、
`- list`、`[link](url)` 都保留为普通字符；不提供 heading、文本样式、代码、引用、列表、表格、链接、
Markdown shortcut、HTML 富文本粘贴、Block 拖拽或协同文档编辑。

普通文本与不可拆分 Atom 是仅有的业务 primitive。Member、All Members、Skill、Thread Reference、Mission Reference 和 Project File Reference 共用同一种 Atom 交互与
DOM 形态，但 identity、候选来源、激活行为和发送校验保持强类型。

## Atom 呈现与身份

可解析 Member Atom 在 Composer 与历史消息中默认显示为无底色、无边框的蓝色行内文字；Hover、选中或
信息卡打开时只使用既有 8% mention feedback。Skill 使用既有 Skill 行内语言。unavailable 状态保留可见标签，
通过弱化样式和明确状态反馈表达，不消失、不变回可编辑文字。

每个 Composer Atom 是 identity-only inline DecoratorNode，只对应一个 `contentEditable=false` span DOM；
原有 Atom 的 `decorate()` 返回 null，文件 Atom 使用 Lexical 原生 decoration 复用 ProjectFileIcon 与短标签组件，
不得挂载独立 React Root、额外 Portal 或 Catalog 订阅。Atom 内没有独立可聚焦按钮，光标不能
进入其中，键盘可以 NodeSelection，Backspace/Delete 一次删除整个 Atom。普通字符落在 Atom 前后的独立 TextNode。

Member 的唯一身份是 `agentId`，显示名称/头像从当前 Thread 成员或可邀请的队员资料解析；改名只刷新显示。
不可解析时保留 identity 和 fallback label，不按同名成员重新绑定。已离队但资料仍在的队员可以作为待邀请对象；
资料离线、已移除或身份缺失时按不可用显示。Skill 的唯一身份是 `skillId`，`nameAtSend` 保留发送时
语义/显示快照；当前描述、图标和来源不进入 Draft。Catalog 展示刷新不产生 dirty、Draft save 或 undo item。

## Member Typeahead

`@`、`@a`、`@alice` 只在折叠光标、普通 TextNode、非 composition，且 `@` 位于文本开头或允许分隔符之后时
打开。Member 与 Skill 共用一个 Trigger Plugin 和一个 Editor update listener；查询不得跨 Atom、换行或 Paragraph，
从当前 TextNode 的 caret 位置只分配光标左侧最多 128 个字符。方向键移动候选，Enter 选择，Esc 关闭；菜单消费
按键时不得触发发送。公开四类别 `@` 面板中的 Tab/Shift+Tab 切换类别，Enter 选择；其他面板仍用 Enter/Tab 选择。
按键的归属不读取 React `menuOpen` 或渲染后的候选数组，而由 Typeahead 的 Lexical
critical-priority command 从当前 selection 同步重算 trigger：Catalog loading 时消费按键但不选择，ready 且有候选时
选择当前项。公开引用菜单的加载、错误、部分零结果和旧查询状态消费 Enter，不发送残留查询；完整空结果沿用既有普通文字行为。
当前候选必须保持在滚动区域内，并通过稳定 option ID 与编辑器的 `aria-activedescendant` 对应；
Member 与 Skill 菜单共享这项焦点同步，菜单关闭后移除该关联。

`@` 空查询先显示 `@所有队员` 和当前 Thread 可接收的队员，再显示“邀请其他队员”入口；该入口在长名册中仍须
处于可见候选上限内。邀请层和按名称／角色／智能体查询的队外候选，与会话内邀请弹窗共用新建对话的可用性规则：
资料为 `present`、已配置智能体，且 Runtime 为 `ready | light_ready | installed_unverified`；未配置或需要处理的队员不作为邀请候选。
进入邀请层后显示返回入口和符合此规则的队员。输入查询时按名称、团队角色或当前配置的智能体产品查找，
当前 Thread 成员排在可邀请队员之前；队外候选标明邀请状态。普通 Member 候选主行显示当前名称，副行显示
团队角色；团队角色为空时显示“团队角色未设置”。副行不得使用所有候选共享的占位文案。
All Members 候选继续显示广播说明，范围仍是发送时 Thread 中的全部可接收队员。

会话与使命描述候选保持头像与两行紧凑布局：左侧为名称和团队角色，右侧只显示已有智能体产品图标。
图标为独立详情入口，点击不选择队员；浮层显示智能体名称和当前配置的模型，并提供提及该队员的动作。
姓名和头像区域仍直接选择队员，方向键与 Enter/Tab 的选择行为保持不变。关闭详情后保留输入位置；
点到其他目标时不抢回焦点。手机图标入口至少 44px，不依赖悬停才能获取名称与模型。
模型复用已有目录显示名，目录缺失时保留配置 ID；原生默认策略显示“智能体默认”，不推断实际运行模型。
悬浮标题及候选可访问名称包含完整智能体与模型。资料未载入和未配置智能体使用空的中性虚线方框，详情分别
显示对应状态，不伪造模型。候选按可提及资格过滤，候选行省略“可用”圆点；队外“邀请／待邀请”位于图标左侧，
在整行内垂直居中。姓名、状态与图标共用整行高亮；广播、邀请与返回入口占满行宽，不预留空图标列。
姓名、角色和智能体配置更新时按当前查询重算候选；仅模型目录、图标等展示刷新不改变匹配与排序。
候选刷新不改变已插入 Atom 的身份或发送语义。

队员名字和团队角色分别匹配：保留原文按顺序字符模糊匹配，对含汉字的字段
增加汉语拼音匹配；两字段不拼接。匹配副本执行 NFKC 与小写转换，支持简繁体、全拼、首字母、每音节前缀、
汉字/拼音混输以及 `ü/v`。可以从任意汉字开始，忽略候选中的普通空格，但不跳过实际汉字：
`zhs → 张三`、`lisi → 爱丽丝`、`aili → 爱 丽丝`、`uisj → UI 设计师` 有效，
`ili`、`aisi` 不匹配“爱丽丝”的拼音；原文 `爱丝 → 爱丽丝` 仍有效。多音字接受锁定词库的读音，
不增加英文译名或其他语言转写。空格容错不扩展触发语法，`@ai li` 不构成一次队员查询。

该匹配仅用于队员名字/角色，在公屏、Pending 草稿及使命描述复用；对话标题、使命标题和 Skill 保留原文字
搜索。候选资格、队内优先、数量上限和邀请流程不变；同名/同音队员按各自 `agentId` 保留，已提及的队员仍可
再次选择。规范化不改写编辑器原文、query 或替换范围，拼音不进入 Atom 的 identity 或 fallback label。

智能体查询依据队员的 `runtimeKind`，正式产品名复用产品目录，并兼容 `codex`、`claude`、`copilot`、
`opencode`、`kiro`／`kiro-cli`、`qoder`／`qodercli`、`codebuddy`、`qwen`、`trae`、`kimi`、
`minimax`／`mcode`、`hermes`、`grok`、`deepseek`／`dsh`、`command`／`commandcode`／`cmdc`、
`zcode`、`antigravity`／`agy`、`pi` 等短名。
匹配副本使用 NFKC、小写，并忽略空格、连字符和下划线；支持完整与前缀匹配，不做字符跳跃或任意子串匹配。
例如 `@com`、`@cmdc` 返回 Command Code 队员，`@mcode` 返回 MiniMax Code 队员，`@agy` 返回 Antigravity 队员。
范围沿用当前产品开放范围与队员可提及／邀请资格；模型名和可变展示标签不作为产品归属。
OpenCode 配置 Claude 模型时仍按 OpenCode 查找，不因此命中 Claude Code。

先保证当前 Thread 队员在可邀请队员之前，再在各自范围内依次按：姓名完整、姓名前缀、智能体完整、
智能体前缀、姓名其他模糊、团队角色排序。同一级保留原名册顺序，截取候选上限前完成排序；
同一 `agentId` 只保留优先级最高的一项。同名不同身份仍分别保留。姓名完整包含全拼和首字母的全名匹配；
从名字开头连续命中的拼音属于前缀，从中间汉字开始的拼音和原文字跳跃属于其他模糊匹配。
例如同在会话的皮皮与 PI 队员，`@pi` 先列皮皮，再列其他 PI 队员；选中后仍插入具体 Member Atom。
空查询、广播、邀请入口及各层候选上限沿用原规则，不增加智能体分组、聚合收件人或新的 Atom 类型。

选择 Member/All Members 后，匹配查询被一个 Atom 替换。右侧已有空白时复用；否则插入一个普通空格，并把
光标放在空格之后。查询或显示文本都不构成 identity。

队内外 Member Atom 共用正文结构，重复提及逐处保留。已激活会话按正文 `agentId` 去重，最后一次提及移除时取消待邀请。
[邀请提示与发送](conversation-composer.md#接收者提示与邀请)按会话状态区分。

普通 Pending 草稿提供相同候选和 Atom。有效队外提及按托盘勾选规则更新本地人选，发送前提交托盘配置。
队外提及与手动勾选共用名单保存路径。重新打开草稿时恢复保存的名单，编辑期间的路由刷新保留当前选择。
从正文删除 @ 后，已加入的人留在托盘。从托盘移除该队员时，保留的 @ 显示为不可用，重新打开草稿也保留这次移除。
发送区提示“{0}还没加入这次对话。请加入，或删除对该队员的提及。”，其中 {0} 是队员名。用户可以点「加入对话」或删除正文里的提及。队员的智能体需要配置时，发送区显示相应的配置入口。
队员提及和「@所有队员」可单独发送，也可与会话或使命引用一起发送。消息按提及的队员投递。
首发失败保留完整输入，本机恢复的提及按最新资料解析。草稿界面见[新对话托盘](../surfaces/new-conversation.md)。
已选队外队员的配置或可用性失效时，正文 Atom 保留姓名并标为不可用，发送前使用最新资料重验；
邀请弹窗同步移除失效的待选项。此限制只约束新邀请，已有成员的提及仍按 membership 与 Presence 判断。

## Skill Typeahead

`/`、`/rev`、`/review` 只在文本开头、空白、换行、中文标点或明确允许的命令边界之后打开，并与 Member 查询使用
同一个 128 字符 suffix matcher。`https://example.com/a/b`、`src/components/a/b.ts` 和 `word/review` 不触发。
查询接受 Unicode 字母、数字、下划线和连字符，例如 `/Native_Name`、`/中文`；含空格的名称可用名称片段检索。
先按名称与描述筛选，再展示前 50 项，因此未进入空查询前 50 项的候选仍可按名称搜索后选择。

输入、粘贴、删除及原生输入同步后按折叠光标判断；斜杠可出现在 `，。！？；：、` 后，查询不可跨空白、斜杠、@ 或 Atom。替换选区用编辑后的光标，选区形成、光标离开或查询失效就关闭。方向键移动并保持所选行可见，Enter/Tab 选择，Shift+Enter 换行，Esc 关闭。IME 合成时不提交。

选择后用持有 `skillId` 与 `nameAtSend` 的 Atom 替换当前 `/query`，显示为 `/<skill-name>`，遵循尾随空格规则。`/review` 只是查询/显示形式，
不是 Skill identity。Skill 不可用时保留 Atom，发送前由 Core 返回明确错误或既定降级结果；Composer 不重绑
同名 Skill。替换只作用于查询，已有尾随空白复用；一次删除整个 Atom。手写、粘贴和旧草稿中的同名字面文本仍为 Text。

## IME 与键盘

中文、日文、韩文 composition 期间，Typeahead 暂停更新，Atom 不插入，EditorState 不替换，Enter 不发送，
也不执行 DOM selection 恢复。compositionend 后基于最终普通文本重新计算查询。

- Enter：Typeahead 先同步决定是否消费；单独键盘选中的会话／使命 Atom 直接打开目标会话或使命，文件 Atom 打开文件预览；其余非 Shift、非 composition、Composer 非空且允许发送时提交；
- Tab/Shift+Tab：公开 `@` 面板按当前可见的队员、文件、会话、使命类别循环／反向切换；快速对话跳过文件，
  保持查询和编辑器焦点，loading/empty 时同样生效；
  Escape 关闭后恢复普通 Tab 导航。Skills、单类别面板与私聊保持既有选择方式；
- Shift+Enter：插入 LineBreak，领域文档导出为 Text 中的 `\n`；
- Escape：候选/链接菜单优先；输入历史浏览时恢复原结构化草稿并消费事件，其余沿用 Atom 激活态关闭；
- Arrow Up/Down：Typeahead 优先；会话输入在文档绝对起点用 Up 回看，浏览中在绝对终点用 Down 前进。
  回看置于起点，前进置于终点；Down 越过最新项恢复草稿。有选区、修饰键或 IME 时保持原行为，
  非浏览中的 Down 不接管。见 [Input History v4](../../contracts/input-history-v4.md)；
  Mission 等非会话编辑器保持原行为；
- Backspace/Delete：普通文本遵循原生 Lexical 行为，Atom 整体删除；绝对起点保留 `onBackspaceAtStart`；
- Undo/Redo：覆盖输入、删除、粘贴、换行、Atom 插入/删除和选区替换；Catalog 与保存状态不进入历史。

<a id="锚定人物信息卡"></a>

## Atom 激活与人物信息卡

点击 Member Atom 时，编辑器从 DOM 定位 Lexical node，读取 `agentId` 并调用 Member 激活入口；点击 Skill Atom
读取 `skillId` 并调用 Skill 详情入口。激活只改变 presentation，不修改 `ComposerDocument`。

Member 人物信息卡保持非模态，默认宽 376px，采用单列：紧凑头像、名称、团队角色与 Presence 对齐；正文优先展示专业职责，
智能体、模型和思考强度保留但降低强调。性格底色、工作准则与成长课题在默认收起的“更多设定”中，
更多设定排在运行配置之前，性格以普通文字排列；运行配置作为低强调度页脚，模型与强度紧凑并列。
空字段不占位。它不是队员页链接、Dialog 或全局 Toast。长内容在视口内滚动，手机关闭点击区至少 44px。
同时提供“发消息”和“关闭”时，两个按钮在卡头右侧各占一列，间距 8px。桌面按钮为 28px 方形，
窗口宽度不超过 767px 或使用粗指针时，两个点击区均为 44px 方形。只提供“关闭”时沿用单按钮布局。
正常配置时智能体一栏只显示产品名称（例如 `Codex CLI`）；未配置或异常时才附加必要状态。
点击外部或 Esc 关闭，Popover 不设 focus trap；拖选文本不得误触打开。Atom 本身不进入独立 tab 顺序；需要
键盘激活时由编辑器 command 统一处理。

已移除或不可解析队员按可见 fallback 静态显示，不能打开人物卡。待邀请队员的 Atom 保持静态并显示发送时
加入的可访问名称；队员头像和显示名在身份可操作时可复用
同一卡片，降级规则一致。

## Reply 与 Continuation

[接收者行](conversation-composer.md#接收者提示与邀请)允许按队员切换是否接收。取消后该队员的所有 Member Atom 保留身份并写入 `mentionOnly`。输入框里同一人的所有提及按最终接收状态显示，只被提到的人使用 `--muted`、字重 500。再插入同一人的普通提及后，该队员恢复接收。广播暂时忽略标记。已发消息的提及保持原有样式。

回复当前可寻址队员时，在句首插入或复用对应的 Member Atom，恢复此人接收。原作者失效时保留引用并要求显式补选，选中谁就恢复谁接收。随后可在接收者行取消原作者或补选的人，至少留一人接收。父引用独立保留，保存和发送均遵循当前正文。

“继续发给”仍只投影最近 accepted user message 的唯一非 Lead 显式接收者。Desktop 把 intent 写入同一 Thread-local
snapshot，并在发送前物化 canonical Member Atom；对象失效时阻断并要求显式换人。用户手动改址后，即使删除全部 Member
Atom，也不从同一来源自动生成。

## Clipboard

复制或剪切选区、复制已发消息时，写出的结构化内容移除 `mentionOnly`。粘贴后是普通提及。未保存编辑的恢复保留原标记。

Composer 选区 Copy/Cut 同时写：

- `text/plain`：Member 使用当前名称或 fallback、All Members 为 `@所有队员`、Skill 为 `/<nameAtSend>`、
  文件为完整可读项目相对路径，LineBreak 为 `\n`；
- `application/x-rovai-composer+json`：选区对应的 `ComposerDocument` V2，不是 Lexical JSON；RangeSelection 与
  键盘选中的 Atom NodeSelection 都必须产生对应投影；
- `text/html`：仅兼容可见文本，不拥有 identity。

粘贴时文件优先交给附件入口。没有文件时优先读取私有 MIME，严格校验 version、closed Segment/Atom shape 和
identity；成员和 Skill 沿既有 Catalog 恢复。文件保留 Atom，同根跨对话由目标服务重新确认；失败保留路径并要求重选，不能静默降成文字。
内部整条消息的私有 HTML 也可携带文件身份，缺少必填完整回退标签时按无效私有格式处理。恢复后仍包含任何实际
Atom 的内容优先按结构化粘贴。仅含文字的内部文档使用文档自身的完整正文，
同样参与下面的长文本阈值判断；不能因带私有 MIME 而豁免，也不被并行的 `text/plain` 截短或替换。
没有合法私有格式时，提供引用候选的公屏输入框识别 `text/plain` 中的单个会话或使命链接。
去除首尾空白后，整段必须是合法的 `rovai://thread/<id>`、`rovai://mission/<id>` 或对应的单个 Markdown 链接。
在光标处插入引用 Atom 和空格，与 `@` 选择一致。回退标题优先取反转义后的 Markdown 标签，其次取剪贴板 HTML
中 `href` 完全相同的锚文本，均无则不设。混有其他文字、多个链接或不合法的 ID 时沿用原粘贴行为。
私聊和使命描述仍粘贴文字。普通粘贴使用 `text/plain`，缺少纯文本时从 HTML 提取可见文字。

仅公屏消息输入框（已有与新建 Thread）通过调用方可选回调启用单次长文本附件化；使命描述和单聊不启用。
只在 paste 的普通文本分支对本次最终纯文本按 Unicode 码点计数：不超过 10,000 时正常插入，超过时
将完整 UTF-8 内容写为 `.txt`，保留空格、Tab 和换行。文件名从 `粘贴内容-1.txt`（英文 `Pasted-text-1.txt`）起，仅避开当前已添加和
待准备附件的显示名；Main 在所属 Thread 输出目录写入 UUID 文件，沿用原附件卡片、预览、草稿与发送。转换成功不改正文，
包括已有选区；成功后只显示附件卡片，不追加成功提示。无正文占位符或永久保存承诺。

长文本附件在既有串行准备队列内按最新草稿数量检查加入后的附件上限。原文保留到原草稿接纳结果明确：
未接纳时，在该准备任务结束前追加到原编辑器当前正文末尾，移除本次被回填替代的失败附件卡并轻提示；
已接纳后发生本地保存、Pending presence 或发送错误时沿用既有错误处理，不重复回填。Pending 本地保存成功
即已接纳，不能把后续 presence 拒绝当作未接纳。回填不表示持久保存成功，后续保存失败继续保留编辑器与错误。
发送按钮禁用和离开前等待沿用原行为，不记忆一次点击并自动发送。不增加位置追踪、跨 Thread 后台恢复、
自动重试、累计正文检测、输入预算预判或选中文本转换。

移除未进入发送流程的生成附件，先成功保存移除后的本机草稿，再等待异步删除并清登记。曾进入发送流程的
文件只移除引用，保留到会话删除。清理失败用轻提示说明，允许继续编辑；外部文件和发送成功后的源文件不删除。
发送成功后先保存新草稿，再释放旧登记，保存失败保留恢复能力。零消息的 Active Thread 不按 Pending 清理。
普通 Pending 仍有附件时保留草稿。存储、保护和失败边界见 [Composer Draft v25](../../contracts/camp-composer-draft-v25.md)。

不得从纯文本 `@Alice`、`/review-code` 或外部 HTML 的 `data-reference-id`、`data-atom-type`、`data-skill-id`
猜测 identity。整条历史用户消息的专用复制入口继续保留文件链接原始 target，不因显示 label 丢失路径。

Draft 自动保存失败时 Composer 保留内容与 dirty 状态，显示可恢复的保存错误；当前 epoch 内可有限退避重试，发送
和任何会卸载或替换当前 Thread Composer 的普通导航必须通过显式 flush 确认持久化后继续。普通 dirty/saving/saved 不提升到 Workspace，保存状态反馈不进入
EditorState 或 undo history。正文 autosave 回执不刷新整个 Workspace；批量附件只在批次开始前 flush 一次正文。

Draft 加载失败显示原位“草稿无法加载”和重新加载入口；此时正文、附件、Reply/Continuation 与发送全部禁用，不能
用可编辑的空 Draft 替代错误。ContentEditable 关闭浏览器 spellcheck。发送和本地路由 mutation 在第一个异步等待前
同步锁定 Lexical；路由变更在解锁前回写编辑器，确认发送成功后才用新本机草稿替换已发送快照。
失败保留现有正文并恢复交互；未知结果按原 commandId 核对。

<a id="current-user-mention"></a>

## Current User Mention 与历史消息

群聊中，默认路由的本地用户或 External Principal 历史消息可由 Renderer 根据消息冻结的唯一
`addressedAgentId`，在可见正文前派生一个 Member Mention。它复用本节的行内色彩、人物卡和不可用降级，
但使用 `data-quote-exclude` 与用户原文边界隔离：不是 Structured Content，不改变复制、引用定位、搜索、
`thread.read` 或 Agent 路由。显式 Member Mention 仍只来自权威 Structured Content，不得从正文或显示前缀反推身份。

发送受理后，本机临时展示的结构化 Member Mention 若尚无名册行，可以按同一 `agentId` 的现有、未移除队员资料
保留姓名；资料为 `present` 或 `away` 都不抹去该身份的姓名。静态提示“正在同步队员名册”，不提前开放人物卡、
不补造成员行或改变发送资格。该展示补充只从仍待
投影的已受理消息派生，名册到达后收敛回成员状态；明确离队或资料已移除的名册行仍按不可用显示。
正文、复制、历史回复预览和消息导航摘要共用这份临时名称解析，不从普通文本猜测身份。

Current User Mention 从 Desktop 当前个人资料解析名称；保存后历史结构化 `@你` 立即显示为新名称。
普通文本、代码和外部引用中的同名字面字符不替换。作者栏、复制投影和历史回复预览的当前资料规则见
[Current User Profile v1](../../contracts/current-user-profile-v1.md)，不改变 Core 的 Agent 上下文投影。

只有 Core Structured Content 能生成历史消息中的 `@当前用户`（包括 Agent 通过 `--to-user` 寻址）。它与 Member Mention 使用相同行内色彩语言，
点击或聚焦后按 Enter/Space 打开当前用户资料卡；可访问名称包含当前显示名称。它不是 Composer V2 Atom。
会话中的本人消息头像打开同一卡片。没有提供人物卡动作的只读投影不进入 Tab 顺序，使用“提及当前用户：{显示名称}”可访问名称。卡片宽 240px，仅显示 160px 圆形头像和名称，不显示“个人资料”文案；
保存资料后，已打开卡片同步刷新。点击外部或 Escape 关闭；键盘打开时焦点进入卡片，Escape 将焦点返回触发点。
沿用队员信息卡的视口避让和单卡片互斥，选中文字时不因点击误打开。

Agent 消息中的 Current User Mention 可为前缀，也可位于任意已解析位置；全部从当前用户资料读取昵称，
保留所在位置及周围 sanitized GFM。前缀继续复用既有呈现；非前缀和重复提及通过来源无碰撞的内部占位与可信 UI 绑定，
碰撞检查覆盖完整原始文本及独立于块语法的实体解码视图，缩进区域也显示真实昵称。
正文中的 Member Mention 同样在原位置绑定可信 UI，与 Current User Mention 同时出现时各自保留交互。
只按结构化内容显示提及，不从正文里的名字或收件人列表推断。显示名不参与 Markdown 解析，不能注入链接、标题、代码或表格结构。

## 公开引用候选

项目对话的公开 `@` 面板为队员／文件／会话／使命四个 30px 标签。快速对话只显示队员／会话／使命。
不显示“全部”、额外标题或键盘操作说明。

会话输入框的 `@` 和 `/` 菜单与外框左右对齐，在外框上方留 6px，沿用外框的边框、圆角与阴影。
桌面端 `@` 面板最高 482px 或视口高度的 65%，`/` 面板最高 355px 或视口高度的 53%，各取较小值。
两者都根据输入框上方的可用高度调整，避免覆盖顶栏。高倍缩放下若回复、附件和多行草稿挤占候选区，
回复、附件和草稿临时共用一个滚动区域，给菜单留出 96px 并保持输入光标可见。
按 Esc 或删除触发字符关闭菜单后，输入区恢复原高度，光标仍在可视范围内。
一对一会话打开菜单时隐藏排队条。
手机端沿用原高度限制。编辑已发消息时，候选菜单仍定位在编辑框内。

成员保持既有头像、角色、Runtime 和邀请图标。裸 `@` 优先当前队员；各来源独立检索，每次只显示当前 Tab，
路径或扩展名查询优先文件。单一来源失败不妨碍切换其他类别。手动类别固定本次触发，
异步结果不得改变已移动到的候选身份。文件类别仅在 Host 能力支持且当前对话关联项目目录时提供；
快速对话隐藏文件类别，鼠标和键盘分类导航使用同一组可见类别。已关联项目但根不可用时保留文件入口并反馈重试，
完整空结果与不完整结果分别处理。
不完整文件结果始终提示缩小范围，包括零条结果，不推断文件不存在。

文件候选为图标、主行文件名与辅助相对目录，完整路径进入可访问名称，不显示内部 ID。
空查询只列根目录可引用文件，非空独立 scope 搜索；显示有界结果，内部滚动，不承诺分页或总数。
选中文件直接插入并回到编辑，不自动预览或播放加载动画。来源确认尚未完成时暂禁发送；
候选、文件树和预览动作从首次异步操作起共用这一提交检查，覆盖鼠标、键盘及直接表单提交，不能发送残留查询词。
正常草稿保存仍可进行，不先锁定编辑器再等待依赖可编辑状态的插入。草稿及历史标签默认为文件名，
同名时按当前引用集合补最短可区分目录，优先保留文件名和测试扩展名；完整路径保存在身份字段中。
文件点击／键盘激活打开已有预览，右键、Shift+F10 或长按打开完整路径及重选／移除操作。
文件树和预览共用“引用到输入框”，不替换既有正文。文件仅表达处理对象，不参与成员路由。

明确的根／文件业务错误显示引用不可用；连接中断显示连接失败并保留身份；不符合契约的响应显示文件服务异常，
不伪装为文件删除或网络错误。Core 发送拒绝优先于此前发起的后台检查；旧成功响应不能解除拒绝状态，
仅拒绝之后发起的新检查可重新确认可用性。可用性更新不改正文、身份或撤销历史。

对话和使命候选为 32px 单行：既有无底色图标、左标题、右项目，两者独立省略。不显示时间、状态、编号、
总数或最近条数提示。同名项仍按稳定 ID 选择。初始和每次追加最多 8 条；“加载更多”为无分隔线的弱文字，
重复加载被禁止，追加保留滚动位置，结束隐藏。面板最高 min(482px,65vh)，内部滚动，超过 40 条窗口化；
键盘当前项必须挂载且可见，50 条之后仍可选择。

引用 Atom 共用现有输入法、撤销/重做、光标、删除、剪贴板与恢复机制，前置对应对话/使命图标。
根节点采用保留文字基线的行内布局，最大宽度统一为 `min(18rem, calc(100% - 1rem))`，百分比来自所在容器，
不代表当前行剩余宽度。只有独立标题子节点单行省略；图标与不可用标记始终可见。短标题保持既有行高，
整个 Atom 可换行、选择和删除，完整 label/identity 不变。历史引用使用相同规则，不增加分端宽度或通用 Atom 框架。

草稿按稳定 ID 显示当前解析标题，不可用时保留回退标题。历史正文使用 `titleAtSend`，来源改名不覆盖历史标题。
无障碍名称包含完整标题，图标不重复朗读。点击引用或单独键盘选中引用 Atom 后按 Enter 直接打开目标会话或使命。
历史按钮保留原生键盘激活。返回原会话时保留草稿。移除引用用退格或删除键，重选时删除后再输入 `@`。
对话／使命整条复制保留 Markdown 定位链接；文件整条复制同时携带结构化身份和完整可读路径。
选文沿用当前 quote_text 的可见文字快照，不夹带 URI、不写入视觉省略号，也不重算旧快照或 URI 偏移。
手动点击或 Tab 切类别固定本次查询，搜索响应不覆盖选择。
私聊和使命描述不提供引用候选。内容与事务权威见 [Thread Reference v4](../../contracts/thread-reference-v4.md)。

## 项目文件与目录候选

四个 @ Tab 各自显示候选，不合并为跨类别分组；手动类别在本次触发期间保持。候选使用类型图标、
名称、灰色父目录的同一行连续左排，根层没有父目录说明。面板尺寸遵循[公开引用候选](#公开引用候选)。
文件/目录桌面行高 32px，Web 手机至少 44px。文件名、扩展及 test/spec 差异优先保留。
目录候选、草稿和已发送短标签都不追加 /；完整定位与身份保存在原字段中。目录激活定位现有文件树，
文件激活继续预览；选择本身不自动预览、不额外确认、不人为延时。
文件／目录详情沿用同一个弹层。正常状态仅打开、重新选择和移除；明确不可用时隐藏打开，
网络／协议异常或可恢复的业务失效才提供重试。目录使用文件夹图标及“打开目录”，文件使用“打开预览”。
完整路径仍显示在详情，不向用户展示内部错误码或根身份。

## Authority and regression

| 层级 | 权威入口 |
| --- | --- |
| public Composer 本地所有权、发送快照、失败保留与退出边界 | [Camp Composer Draft v25](../../contracts/camp-composer-draft-v25.md)与[Pending Camp Activation v6](../../contracts/pending-camp-activation-v6.md) |
| Lexical/React/Core 所有权、局部编辑、同步与 replacement | [Composer 架构](../../architecture/camp-composer-draft.md) |
| Reply/Continuation 来源、物化与无 fallback | [Composer Draft 不变量](../../architecture/foundational-invariants.md#camp-composer) |
| Renderer 视觉、Typeahead、Popover、IME、键盘与 Clipboard | 本文 |
| 自动化与打包 App 回归 | [结构化 Mention 门禁](../../development/ui-acceptance.md#结构化-mention-门禁) |

改为富文本/Markdown编辑、全局角色 Toast、页面跳转、模态 Dialog、每 Atom React Root 或其他信息架构属于产品
变更，必须同步更新本文、当前 Contracts/Architecture、Renderer 测试和真实 App 验收。

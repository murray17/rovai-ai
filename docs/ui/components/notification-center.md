---
document_type: ui-component
authority: notification-attention-presentation
status: accepted
target_version: cross-version
last_updated: 2026-12-21
---

# 系统通知、应用内提醒与会话未读

桌面端由系统展示后台通知，Web 端保留应用内卡片。两端均展示会话标记。Core Notification Episode 保存历史与确认；界面没有持久通知中心、品牌行铃铛或全局未读总数。


## 桌面系统通知

系统通知总开关说明为“Rovai 在前台时不弹通知。”，旁边的“系统设置”打开系统通知偏好。
桌面端前台所有提醒均静默，后台投递系统通知，失败时保留侧栏标记，不补卡片。
系统通知标题只使用会话名，单聊正文写“与洛可单聊：回复开头”，无摘要时写“洛可在单聊中回复了你”。
点击恢复窗口并使用原动作，横幅显示、关闭和超时均不写已读。

## 应用内提醒

设置侧栏使用用户语言“提醒”。总开关下按“会话 / 使命 / 任务”分开：会话包含待审批与回答、提到你、
本轮完成、单聊回复、执行失败；使命包含使命需要你、使命状态变更；任务包含任务状态变更。
任务状态默认关闭，预选已完成、受阻、已取消；使命状态默认开启且只选已完成。各状态筛选内联展开，
总开关或分类关闭时保留选择，保存失败回读当前值并允许重试。宽屏会话组占左侧两行，使命和任务各占右侧一组；
窄屏依次堆叠。普通队员消息没有浮层类别。

会话任务关闭或 Host 能力未知时，整组任务提醒不渲染，既有偏好保留；内存中待展示的任务提醒撤下。重新开启从当前变更水位开始，不补弹关闭期间或历史任务提醒。旧任务通知导航退回对应会话，不尝试打开已隐藏的任务详情。

本轮完成等待该消息引发的全部关联分支与投递成功，单聊回复独立控制。使命需要你只来自实际状态转换；
只有显式 sourceMessageId 才显示该消息正文，没有关联时只显示使命名和“需要你”。任务受阻不等同用户待办。
使命需要你与同消息提及、使命完成与同关联轮完成，在两类都开启时优先保留使命卡片；不靠正文猜测重复。

启动或 reload 先建立当前 Journal high-water，不补弹历史。运行中只有新的 exact `headsUpSignal` 可加入
内存队列。Web 同时最多显示一条，同来源同轮的新高优先级 signal 原地更新，并保留其他精确 Occurrence。浮层标题、摘要、点击和精确确认全部
使用 signal，不读取 Episode 当前 primary semantic/action 替代。内部 `open_camp` action 在界面统一呈现
为“打开会话”，不得暴露领域对象名。

当前普通或 Mission Thread workspace 可见且窗口有焦点时，同 Thread 的全部 signal 不加入临时队列；进入该 Thread
前已排队的同 Thread 项也撤下且离开后不重放。该 quiet scope 不写 acknowledgement，精确来源尚未可见时持久未读
仍保留。Web 应用失焦、隐藏或在后台时，队列可以接收新 signal，但浮层隐藏且剩余 8 秒计时暂停；重新获得前台注意
后先收敛失效与可见来源，再显示当前一条。Hover、focus 和动作提交期间暂停剩余时间，不重置。关闭或超时只移除本次临时呈现，不
acknowledge、不 clear。关闭当前卡片后的剩余项以“还有 N 条提醒 / 查看下一条”轻入口按需推进，不跳转到已隐藏的通知中心。

队列 signal 由 Journal 的 exact acknowledgement、Clear revision、source resolved 或 Episode remove invalidation 失效；当前 Thread quiet scope 或精确内容已读也会抑制并撤下临时呈现。
resolved Approval 的旧 pending signal 必须删除，即使该 Occurrence 仍未确认；reset/重新建立 baseline
直接清空队列，不从历史或 Episode 推荐动作恢复。

原生待回答复用上述浮层、队列和一个“待审批与回答”开关；文案为“{队员}在等你回答”，英文为
“{member} is waiting for your answer”。来源保留原单聊身份；点开原问题，关闭提醒不跳过问题。
启动/刷新不补弹旧请求，作答、到期和失效撤下对应提醒，具体来源边界见
[Native Interactions](../../contracts/native-interactions-v1.md#应用内待回答提醒)。

小点沿用主题 `--conversation-unread`，等待图标使用 `--conversation-waiting`，执行失败使用 `--danger`。
问答卡片和文字仍保持既有中性色，不增加类型标签或成功 Toast。

## 卡片与单聊

Web 卡片宽 340px，只展示“会话来源 + 一条信息”，正文最多两行。公屏采用含渠道来源的会话名；单聊采用
“会话名 · 与成员单聊”，优先保留私有来源标识，完整来源可悬停查看。没有重复类型标题、时间或技术页脚。
本轮完成在系统通知和 Web 卡片中都使用“洛可：最后一条消息的开头”。缺少作者名时写“队员”，无预览或旧 Turn 使用“本轮已完成”。
同一条公屏消息已经触发“提到你”时，省去重复的完成提醒，保留侧栏蓝点。关闭“提到你”后仍可单独接收“本轮完成”。
Web 单聊卡片显示回复开头，缺失时使用“洛可已回复”。提及显示作者及消息，将“@你”替换为当前资料名，无正文时显示“洛可提到了你”，无作者时显示“有人提到了你”。
摘要上限 160 个 Unicode 标量，去除常见 Markdown 标记和链接地址，保留标题、文件名及路径，换行压成空格。
两类失败均为“本轮执行失败”。使命与会话同名时省去重复名称，问题正文仍只来自显式来源。
点击桌面横幅或 Web 卡片中的“本轮完成”，打开会话并短暂高亮本轮最后一条队员消息。高亮结束后仍可继续阅读。
无预览但消息可读时也定位到消息。只收起遮住时间线的面板，保留并排显示的面板。消息定位不主动打开执行台，
进入会话时其他运行中执行的自动打开规则不变。
生成提醒时没有可读消息，使用 `open_agent_run` 打开结算 Run。投递后消息被删除则只提示原消息不可用。
历史 ThreadTurn 继续使用 `open_camp_turn`。

临时浮层沿用 Thread 的 quiet scope；公屏与每段单聊分别判断精确已读。
单聊沿用[应用内提醒](#应用内提醒)中的相应偏好。点击原始 Conversation / Run 或审批详情，绝不创建 successor；关闭、超时和查看下一条
都不代表已读或批准。

## 会话未读点

Thread 与使命行以非撤回 Agent 消息首次发布水位判断新回复；Run 终态本身不生成新回复。
Thread 行优先显示等待和失败图标，其他未读共用小点。整行悬停和读屏名称说明来源。Desktop / 宽屏 Web 的点位、运行状态并列和操作入口遵循
[App Shell 导航](app-shell-navigation.md)，Mobile 的尺寸与状态优先级遵循 [Mobile WebUI](../host-web-mobile.md#对话与执行)。
状态布局不改变未读事实。

Thread Snapshot 加载、后台刷新、停留在设置/记忆/队员页或应用失焦都不能消除小点。只有目标 Thread 已是
当前“会话”页面、Snapshot identity 匹配、文档可见且窗口拥有焦点时，Renderer 才提交该 Thread 的
`navigation.campViewed`；失败保持小点并有界重试。打开 Thread 后无需再点击某个“查看本轮”按钮。

Thread 行未读点与 Notification Episode acknowledgement 是两条独立 seam：前者表示会话导航需要注意，
后者仍需精确消息/本轮/审批来源真实进入可见视口后确认。不得用 Thread 级 viewed 顺带批量确认屏幕外
Occurrence。

## 精确可见确认与错误

会话区只在前台“会话”视图采集当前时间线视口内的 `messageId/threadTurnId`、实际展开且进入执行视口的
`agentRunId` 和可见 pending `approvalId`。Core 只确认已观察 Journal 边界内匹配的 Active Attention；普通打开会话因此可以自然
读掉已经看到的来源，但屏幕外历史与稍后新到达的来源保持未读。

通知与浮层动作先持久化其 exact acknowledgement，再导航。目标就是当前打开的会话时同样定位到来源。保存失败保留注意力；
保存成功但定位失败不恢复未读，也不提示，会话已经打开。打不开来源时只说明原因，不附加“已标记为已读”等确认状态，
也不在已隐藏 surface 中留下孤立行内错误。

## 视觉与无障碍

浮层使用当前主题的 raised surface、`--line-strong` 边界和开放行，遵循 [DESIGN.md](../../../DESIGN.md#elevation--depth)。
长会话名和 CJK/emoji 摘要允许收缩/换行；支持键盘操作、`aria-live=polite`、reduced motion、
最小窗口与 200% zoom，出现和更新都不得抢走当前键盘焦点。

## References

- [Notification Episode v16](../../contracts/notification-episode-v16.md)
- [Current User Attention v13](../../contracts/current-user-attention-v13.md)
- [App Shell 与统一侧栏](app-shell-navigation.md)
- [DESIGN.md](../../../DESIGN.md)

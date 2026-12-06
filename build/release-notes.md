# Rovai AI v0.5.20

<!-- lang:zh-CN -->

感谢 @arschlochnop 提出在执行记录里显示命令用途的建议，以及 @liuqiong0319 反馈执行详情的滚动和全选问题。

- 【界面】**执行记录会显示命令的用途。** 桌面端和登录后的网页版会优先显示智能体提供的说明。将鼠标移到工具行上可预览原命令，展开后可查看完整命令和已保存的输出。
- 【修复】**修复执行详情的滚动和全选。** 命令输出、插话正文、文件差异和审批详情滚到边缘后，可以接着滚动外层。命令输出、插话正文或审批原文获得焦点后，按 `⌘A` 或 `Ctrl+A` 只会全选当前区域。
- 【功能】**队员可以向正在执行的队友插话。** 在公开会话中，队员可以把纠正信息或对方正在等的结果送进本轮执行。对方当前无法接收时，消息会正常排队。执行卡上的「原消息」可以跳回对应发言。
- 【修复】**新对话草稿会保留选好的队员和 `@` 提及。** 重新打开草稿时会恢复队员和队长。输入 `@` 后停顿再选中的队员，也会保存到收件人名单里。
- 【交互】**未发送的草稿不再显示在侧栏，点「新对话」即可继续。**
- 【交互】**从队员页发消息，可以接着写上次的草稿。** 点击队员卡片或资料页的「发消息」，会打开同一项目最近编辑的草稿，并将收件人换成这位队员。找不到时会打开新的单人草稿，输入框自动获得焦点。
- 【交互】**发送首条消息前，可以确认谁会收到。** 空白页会提示默认接收者，发送前会检查实际收件人的智能体是否可用。选人支持拼音搜索，按回车前会显示将选中哪一项，读屏也会播报。
- 【修复】**新对话切换项目失败时会保留已填内容。** 可以在提示条重试或另选项目。在设置里整组替换项目的默认队员后，也可以从对应的项目行撤销。
- 【修复】**一对一会话的发送按钮会准确提示是否排队。** 有消息等待领取、任务正在执行或已有待发送内容时，按钮会显示「排队发送」。
- 【性能】**减少已有会话续聊时重复发送的初始化内容。** Copilot、OpenCode、ZCode、Kiro 等 11 个智能体继续原会话时，应用升级或 Skills 列表变化无需随下一条消息重发整份初始化说明。
- 【性能】**定时任务列表和执行历史随状态变化刷新。** 任务或通知状态更新、连接恢复或回到页面时会自动同步，减少后台轮询。
- 【修复】**修复 Claude Code 处理工具审批后可能中断的问题。** 批准或拒绝工具请求后，重复回执不会打断本轮执行。
- 【交互】**补充队员发送多行消息的说明。** 发送段落、列表和代码块时，可以按提示用文本文件保留原有换行。
- 【交互】**补充 Copilot 对临时服务的处理说明。** 新会话会提示 Copilot 在本轮结束前关闭临时服务，并独立启动后续仍要使用的服务。

---

<!-- lang:en -->

Thanks to @arschlochnop for suggesting that execution history show what commands do, and to @liuqiong0319 for reporting the scrolling and Select All issues in execution details.

- **Execution history shows what a command is for.** The desktop app and signed-in web app display the description supplied by the agent when available. Hover over a tool row to preview the original command, or expand it to see the full command and saved output.
- **Fixed scrolling and Select All in execution details.** Once command output, an interjection, a file diff, or approval details reach the end of their scroll area, scrolling continues in the surrounding panel. With command output, an interjection, or an approval request focused, `⌘A` or `Ctrl+A` selects only that area.
- **Agents can send follow-ups to teammates who are already working.** In a shared conversation, agents can send a correction or return a result to the recipient’s current run. If the run cannot accept it, delivery queues normally. Select Original message in the execution card to jump to the conversation.
- **New conversation drafts retain selected members and `@` mentions.** Reopening a draft restores its members and lead. A teammate selected after pausing at `@` is saved to the recipient list.
- **Unsent drafts no longer appear in the sidebar. Select New chat to continue your draft.**
- **Message a teammate and pick up where you left off.** The Message button on a member card or profile opens the most recently edited draft in the same project and selects that teammate as its recipient. When there is no draft, it opens a new one and focuses the composer.
- **See who will receive the first message.** An empty conversation shows its default recipient. The composer checks agent availability for the people receiving the message. Member search accepts Pinyin and shows what Enter will select, with screen-reader announcements.
- **Project switch failures preserve the draft.** Retry the switch or select another project from the same notice. Replacing a project’s default group in Settings can also be undone from the corresponding project row.
- **One-to-one conversations show when a message will be queued.** The button reads Queue message while a delivery is waiting, a task is running, or unsent messages are already queued.
- **Continuing a session sends less repeated setup context.** For 11 agents including Copilot, OpenCode, ZCode, and Kiro, an app upgrade or a change to the Skills list no longer resends the full setup instructions on the next message in an established session.
- **Scheduled tasks and run history refresh when their state changes.** The view syncs after task or notification updates, when the connection recovers, and when you return to the page, reducing background polling.
- **Fixed Claude Code runs ending unexpectedly after tool approval.** Duplicate permission replies no longer interrupt the run after a tool request is approved or denied.
- **Clarified how agents send multiline messages.** The send help explains how to use a text file to preserve line breaks in paragraphs, lists, and code blocks.
- **Added guidance for Copilot when it starts services.** New sessions tell Copilot to close temporary services before finishing and to start services separately when later turns still need them.

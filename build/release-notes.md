# Rovai AI v0.5.27

<!-- lang:zh-CN -->

感谢 @liuqiong0319 提出在引用批注框中使用快捷键发送消息的建议。

- 【功能】**多人会话支持指定消息接收者。** 同时 @ 多位队员时，可在输入框上方勾选本条消息的接收者，其余队员仅保留正文中的提及。
- 【功能】**支持单独邀请队员加入会话。** 通过 @ 邀请新队员时，可选择是否同时向其发送本条消息。接收者正在执行任务时，可选择插话或排队发送。
- 【功能】**支持更改回复消息的接收者。** 回复时可取消勾选原作者，指定其他队员处理，保留原有回复关系。
- 【交互】**完善连续消息的接收者设置。** 可在上一位接收者与队长之间切换，接收者选择随会话草稿保存。
- 【功能】**引用批注支持快捷发送。** 在批注框内使用 `⌘ + Enter`（macOS）或 `Ctrl + Enter`（Windows）即可保存批注并发送整条消息，主输入框同步支持该快捷键。
- 【交互】**完善多段引用的展示与管理。** 引用内容按顺序编号，涉及多位作者时逐段显示署名，支持一键移除全部引用。
- 【功能】**定时任务统一创建一对一会话。** 适用于定时触发和手动运行，执行期间支持插话和排队发送，已有会话不受影响。
- 【交互】**调整「本轮完成」通知的跳转逻辑。** 点击通知后优先定位并高亮本轮最后一条队员回复，无回复时打开对应的执行记录。
- 【性能】**优化会话与使命列表的读取性能。** 减少历史执行记录的重复查询，取消使命列表的定时轮询，缩短系统通知跳转时的等待时间。
- 【性能】**优化消息发送与 Skill 导入性能。** 减少数据库占用，降低文件下载和导入过程对其他操作的影响。
- 【性能】**调整文件变更记录的生成机制。** 在执行结束时生成文件变更卡片，减少应用启动及后台运行期间对历史记录的扫描。
- 【修复】**修复部分会话永久删除失败的问题。** 自动恢复此前中断的删除任务，清理失败的 Git 工作区可在使命板查看详情并重新清理。
- 【修复】**修复队员消息中部分 @ 提及未正确显示的问题。** 支持跨段落、重复提及及多位队员同时出现的场景。
- 【界面】**优化会话区域布局。** 统一消息、输入框、执行面板及候选菜单的宽度与对齐方式，改善高倍缩放下的输入体验。
- 【修复】**修复一对一会话顶栏的布局问题。** 解决文件目录按钮遮挡任务数量、查找及文件预览操作的问题。

---

<!-- lang:en -->

Thanks to @liuqiong0319 for suggesting a keyboard shortcut to send messages directly from the quote annotation field.

- **Choose who receives a group message.** When you mention several teammates, select the recipients above the message box. Other teammates remain mentioned in the text.
- **Invite teammates without sending them the current message.** When you invite someone with an @mention, you can choose whether they also receive the message. If a recipient is already working, you can send a follow-up immediately or queue it.
- **Change who receives a reply.** Deselect the original author and choose another teammate while keeping the reply linked to the original message.
- **Switch between the previous recipient and the team lead.** Your choice is saved with the conversation draft.
- **Send a message directly from a quote annotation.** Press `⌘ + Enter` on macOS or `Ctrl + Enter` on Windows to save the annotation and send the entire message. The same shortcut works in the main message box.
- **Review and remove multiple quotes.** Quoted passages are numbered in order and show individual author names when they come from different people. You can remove all quotes from a draft at once.
- **Scheduled tasks now start one-on-one conversations.** This applies to scheduled and manual runs. You can send a follow-up during a run or queue it. Existing conversations are unchanged.
- **Open the last reply from a completion notification.** Clicking the notification takes you to the last teammate reply in that round and highlights it. If there is no reply, the run details open instead.
- **Load conversations and missions more efficiently.** Rovai looks up fewer past runs and refreshes the mission list when it changes. This reduces delays when opening a conversation from a system notification.
- **Reduce delays when sending messages and importing Skills.** File downloads and staging during an import no longer hold up other database operations.
- **Generate file change summaries when a run ends.** Rovai no longer scans past runs for missing summaries at startup or during routine background work.
- **Fixed failures when permanently deleting conversations.** Interrupted deletions resume automatically. If a Git worktree cannot be removed, you can review the details and retry cleanup from the mission board.
- **Fixed missing @mentions in teammate messages.** Mentions now appear in the correct place across paragraphs, including repeated mentions and messages that mention several teammates.
- **Improved the conversation layout.** Messages, the message box, run details and suggestion menus align more consistently, and the cursor stays visible at higher zoom levels.
- **Fixed overlapping controls in one-on-one conversations.** The project folder button no longer covers the task count, search or file preview controls in the title bar.

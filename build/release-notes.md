# Rovai AI v0.5.22

<!-- lang:zh-CN -->

感谢 @hyede 在 Issue #1244 中反馈手机网页版看不到桌面端已有项目和会话的问题，也感谢 @liuqiong0319 建议让输入框和消息里的网址可以通过右键菜单打开或复制。

- 【功能】**桌面端和网页版共用项目清单。** 连接同一个 Host 时，项目的添加、重命名、移除和普通排序会同步。手机上也能看到桌面端已有的项目和会话。清单读取失败时，可在侧栏直接重试。
- 【功能】**桌面端保存附件后，可以直接定位副本。** 保存队员发来的文件后，点文件卡片上的文件夹按钮，即可在系统文件管理器中找到最近保存的副本。右键菜单也提供「另存为…」和「显示原文件」。
- 【修复】**恢复只输入 `@队员` 就能发送消息。** `@所有队员` 也可以单独发送，或与会话、使命引用一起发送。消息按提及的队员投递。
- 【界面】**自己连续发送的短消息会分组显示。** 一对一和多人会话都会省去重复的头像和署名。图片和文件的操作按钮仍在对应消息下方。
- 【交互】**输入框和消息里的网址可以右键打开或复制。** 单独粘贴一个网址时会自动留出分隔空格。撤销、重做，以及在链接旁确认或取消中文输入时，链接样式都会正确显示。
- 【交互】**统一会话、执行台和定时任务的停止与失败提示。** 界面会显示应用退出、任务超时等具体原因，并在可恢复时提供「继续」或「重试」。执行停止后，组内仍在运行或等待的步骤会标为「已停止」。定时任务历史在窄栏里可以换行，触屏点击区域也更大。
- 【交互】**删除触发消息前，会提示哪些队员将停止执行。** 删除后，没有剩余输入或关联插话的停止记录会收起。已发出的回复和文件变更仍可查看，关联插话的执行记录翻页后也能找到。
- 【修复】**Markdown 预览刷新后会保留阅读位置。** 切换标签再回来也能恢复原来的位置，同时修复了带表格的预览可能被裁切的问题。
- 【性能】**减少每轮执行重复发送的工具箱说明。** 队员常用的工具箱技能随会话初始化提供，临时选用的技能随当前消息发送。
- 【界面】**统一设置页的表单宽度和入口样式。** 团队与 MCP 页的标题位置对齐，使命板和记忆的新增按钮采用一致样式。运行监控暂无数据时也可以切换时间范围。
- 【修复】**记忆复核时间有改动时才可保存。** 如果记忆已在别处更新，页面会提示「记忆已有更新」。

---

<!-- lang:en -->

Thanks to @hyede for reporting in Issue #1244 that existing desktop projects and conversations were missing on mobile web, and to @liuqiong0319 for suggesting right-click actions to open or copy URLs in the composer and messages.

- **Desktop and web share a project list.** When connected to the same Host, adding, renaming, removing, and reordering regular projects are synchronized. Existing desktop projects and conversations also appear on mobile web. If the list fails to load, retry from the sidebar.
- **Find saved attachments from the desktop app.** After saving a teammate’s file, use the folder button on the file card to reveal the latest saved copy in the system file manager. The context menu also offers Save as and Show original file.
- **Send a message containing just an `@` mention.** Individual mentions and `@all` can be sent on their own or with conversation or mission references. The message goes to the teammates mentioned.
- **Consecutive short messages from you are grouped.** One-to-one and group conversations show fewer repeated avatars and names. File and image actions remain beneath their own messages.
- **Right-click a URL to open or copy it.** This works in the composer and in messages. Pasting a single URL inserts separating spaces. Link styling also survives undo, redo, and confirming or cancelling Chinese input next to a link.
- **Consistent stop and failure states across conversations, the execution console, and scheduled tasks.** Where applicable, the UI shows a reason such as app shutdown or timeout, with Continue or Retry available for recoverable runs. When a run stops, its running or waiting steps are marked Stopped. Scheduled-task history wraps in narrow panes and has larger touch targets.
- **Before deleting a message that triggered a run, see who will stop.** After deletion, stopped rows with no remaining input or linked follow-up collapse. Published replies and file changes remain available, and a stopped run with a linked follow-up can still be found when loading older messages.
- **Markdown previews restore your reading position.** The position is restored after a refresh or when you switch away and back. The fix also prevents previews with tables from being clipped.
- **Less repeated toolbox guidance in each run.** Teammates receive their regularly configured toolbox skills as part of session setup. Skills selected for a message are sent with that message.
- **Consistent settings layout and entry buttons.** Teams and MCP headings align, and the Mission and Memory create buttons use the same style. The time-range selector remains available when monitoring has no data.
- **Save memory review times when they change.** If the memory was updated elsewhere, the page displays a clear conflict message.

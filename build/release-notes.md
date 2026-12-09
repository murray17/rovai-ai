# Rovai AI v0.5.21

<!-- lang:zh-CN -->

感谢 @hyede 在 Issue #1225 中反馈桌面端重启后需要重新开启远程访问，以及通过 frp 访问失败的问题。

- 【交互】**从「新对话」继续未发送的草稿。** 每个项目和快速对话分别找回最近编辑的草稿，首条消息发送成功后才会出现在侧栏。旧版留下的多份草稿，发出或清空当前一份后，可再次点击「新对话」找回下一份。
- 【交互】**从队员或团队入口打开草稿时，会切换到所选收件人。** 草稿中的正文、附件、引用和回复对象会保留。如果草稿仍提及未加入的队员，可以在发送区直接把该队员加入对话。
- 【功能】**桌面端支持启动时自动开启远程访问。** 在「设置 → 远程连接」中可保存端口并开启自启。应用运行期间如果后台 Core 重启，也会恢复此前开启的访问地址和端口。
- 【功能】**支持通过 HTTPS 反向代理访问。** 桌面端托管的网页和独立 Server 都可以通过自有域名登录，无需在 Rovai 中另行登记域名。通过 Nginx 等代理访问时，工作区也能收到实时更新。
- 【功能】**支持按项目批量归档会话。** 在项目菜单选择「归档会话」，确认前会显示数量，包括侧栏尚未加载的会话。归档会停止其中正在进行的执行。完成后可撤销本次归档，或直接查看该项目的归档列表。
- 【交互】**新对话可直接保存默认队员或团队。** 输入框上方可分别选择项目和队员。选好后，点名单旁的「设为默认」，可保存到当前项目或所有项目。覆盖原有默认后，可在成功提示中撤销。
- 【交互】**侧栏的「置顶」和「项目」可以分别收起。** 折叠后的项目和快速对话仍会显示未读和运行状态。桌面端的会话行也增加了置顶和归档快捷按钮。
- 【交互】**调整手机网页版的项目入口。** 可从「对话」旁的文件夹选择项目目录，也可长按项目名称，从菜单直接新建该项目下的对话。
- 【交互】**执行记录滚到边缘时会自动加载更多。** 长执行记录和展开的工具组都支持自动补页，读取失败时可在原处重试。
- 【交互】**多人会话可从队员回复打开对应的执行过程。** 每轮执行的最后一条队员回复会显示入口，已有会话的历史消息也适用。
- 【修复】**修复中断执行后，文件变更与新执行的显示顺序。** 上一轮的文件变更和「你已中断」会跟随原执行显示，任务卡和后续执行按发生顺序排列。
- 【界面】**统一桌面端和网页版的加载图标。** 执行状态、诊断和网页重连等位置采用一致的圆弧样式，多人会话的回复按钮改为弯箭头。

---

<!-- lang:en -->

Thanks to @hyede for reporting in Issue #1225 that remote access had to be re-enabled after restarting the desktop app and that access through frp failed.

- **Continue an unsent draft from New chat.** Each project and Quick Chat reopen their most recently edited local draft. Conversations appear in the sidebar after the first message is sent. If you have several older drafts, use New chat again after sending or clearing the current draft to recover the next one.
- **Opening a draft from a member or team selects that recipient.** The draft retains its text, attachments, quotes, and reply target. If it mentions a member who is outside the conversation, you can add that member from the composer.
- **The desktop app can enable remote access on startup.** Save the port and enable Start automatically in Settings → Remote access. If the background Core restarts while the app is open, it restores the active address and port.
- **Access Rovai through an HTTPS reverse proxy.** Both the desktop-hosted web app and standalone Server can sign in through your own HTTPS domain without registering it in Rovai. Live workspace updates also work through proxies such as Nginx.
- **Archive conversations by project.** The project menu shows how many conversations will be archived, including those outside the loaded sidebar page. Archiving stops active runs in those conversations. You can undo the batch or open the archive filtered to that project.
- **Save a default team or set of members from New chat.** Choose the project and members above the composer. Use Set as default beside the member list to save for this project or all projects. The success notice offers Undo when a previous default was replaced.
- **Collapse Pinned and Projects independently.** Collapsed projects and Quick Chat still show unread and running indicators. Desktop conversation rows now provide pin and archive shortcuts.
- **Project actions are easier to reach on mobile web.** Use the folder button beside Chats to choose a project directory. Long-press a project name and select New chat to start a conversation in that project.
- **Execution history loads more as you scroll.** Long runs and expanded tool groups load more entries when you reach their edges. You can retry a failed load in place.
- **Open an execution from a teammate’s reply in a group conversation.** Each run’s final teammate reply has an execution shortcut, including replies already in conversation history.
- **Fixed the order of file changes and new runs after a stop.** The previous run’s file changes and stop marker stay with that run. Task cards and later runs follow chronological order.
- **Consistent loading indicators on desktop and web.** Execution, diagnostics, and web reconnection share the same spinner style. Group replies use a curved-arrow button.

# Rovai AI v0.5.18

<!-- lang:zh-CN -->

这次新增一对一会话。新建对话会直接打开输入框，发送前可以选项目和队员，也可以给不同项目设置各自的默认队员。

- 【功能】**新增一对一会话。** 新建时选择一位队员即可开始。也可以从队员页或队员卡片点「发消息」，打开同一项目下和该队员最近的一对一会话。一对一消息里只显示手动输入的 `@`。
- 【功能】**一对一会话可以转为多人会话。** 通过顶栏的邀请按钮或输入 `@` 加入其他队员，原有消息和正在进行的执行会保留，排队消息按原顺序转入多人会话。
- 【交互】**新建对话直接进入输入框。** 首次发送前，可以在输入框上方切换项目、搜索团队或队员。切换时保留已写内容。切换项目失败时，草稿会回到原项目，可以继续编辑和发送。
- 【功能】**支持为不同项目设置默认队员。** 可以从项目菜单或「设置 → 通用 → 新对话」选择队员或团队。新对话优先使用项目默认，其次使用通用默认，两处都没有可用选择时，会预选队员列表中第一位可用队员。
- 【交互】**AI 协助新建队员时，编辑过的请求可以保存为草稿。** 修改预填内容后，草稿会显示在侧栏，切换会话或重新打开应用后可以接着写。
- 【功能】**一对一会话支持插话和排队。** 队员忙碌时，可以把消息排到下一轮。支持插话的队员也可以在当前轮接收补充。排队消息可以删除，也可以连同 `@`、引用和附件一起移回空输入框修改。
- 【功能】**从一对一回复旁查看执行过程。** 每轮结束后，最后一条回复旁会显示执行入口，翻看历史时也能打开。还可以从自己发出的消息分叉会话。
- 【界面】**调整会话顶栏和侧栏图标。** 一对一会话的标题旁显示队员头像，多人会话可以点击标题旁的文件夹图标开关项目目录。侧栏「队员」和「团队」分别使用单人、多人图标，macOS 收起侧栏后仍可前进和后退。
- 【修复】**修复 TRAE 选定模型后可能无法开始执行的问题。** 新建或继续会话时会应用已选的模型和推理档位，也兼容仍使用旧配置接口的 TRAE 版本。
- 【修复】**改进 Windows 安装包升级时的退出流程。** 安装器可以通知支持该机制的版本正常退出，包括收进托盘的应用。较早的版本会在确认安装时显示手动退出说明。

---

<!-- lang:en -->

This release adds one-on-one conversations. New conversations open directly in the composer, where you can choose a project and participants before sending. Each project can also have its own default participants.

- [Feature] **Start a one-on-one conversation.** Choose one teammate when starting a conversation, or select Message on their profile or teammate card to open your most recent one-on-one in the current project. Messages show the mentions you enter.
- [Feature] **Invite others to a one-on-one conversation.** Use the title bar's invite button or type `@` to add teammates. The conversation keeps its history and ongoing work, and carries queued messages over in order.
- [Interaction] **Start a new conversation directly in the composer.** Choose the project and search for teams or teammates above the input. Your text stays in the draft. If a project switch fails, you can keep editing and send from the original project.
- [Feature] **Set default participants by project.** Choose a teammate or team from the project menu or Settings → General → New Conversation. A new conversation uses the project default first, then the general default, then the first available teammate in the list.
- [Interaction] **Keep drafts when using AI to add a teammate.** Once you edit the suggested request, the draft appears in the sidebar. You can return to it after switching conversations or reopening the app.
- [Feature] **Steer or queue messages in a one-on-one.** Queue a message for the next turn while a teammate is busy, or add it to the current turn when steering is supported. You can remove a queued message or move it back into an empty composer with its mentions, quotes, and attachments.
- [Feature] **Open execution details from one-on-one replies.** Each completed turn has an execution shortcut beside its final reply, including when you revisit older messages. You can also fork a conversation from a message you sent.
- [Interface] **Updated conversation headers and sidebar icons.** One-on-one titles show the teammate's avatar. In group conversations, click the folder icon to toggle project files. Members and Teams use different sidebar icons, and macOS keeps Back and Forward available when the sidebar is collapsed.
- [Fix] **Fix TRAE startup failures after selecting a model.** New and resumed conversations apply the chosen model and reasoning effort, including with TRAE versions that use the older configuration interface.
- [Fix] **Improve how the Windows installer closes the app during an upgrade.** The installer can ask supported versions to exit normally, including from the system tray. Older versions show manual exit instructions at installation confirmation.

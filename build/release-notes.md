# Rovai AI v0.5.19

<!-- lang:zh-CN -->

这版调整了新对话选人和多人会话的排队提示，也修复了几个容易打断操作的问题，包括跨窗口编辑任务、消息撤回和页面读取失败。

- 【交互】**新对话草稿可以用 `@` 直接选队员。** 选中的队员会立即出现在输入框上方的参与名单里，发送前可以调整。首条消息会按正文中的 `@` 投递。
- 【性能】**减少消息投递耗时，排队状态按队员显示。** 队员领取消息时省去一次全量历史事件扫描。多人会话中，接收队员的上一轮尚未结束时才显示「排队中」，新一轮开始启动后显示「启动中…」。
- 【修复】**消息撤回后，确认框会跟随结果更新。** 回执一时未到时可以留在确认框等待，后台确认撤回成功后会自动关闭。消息已被队员领取时，会直接提示原因。
- 【修复】**在不同窗口编辑同一个会话任务，可保留各自的字段改动。** 例如一个窗口改标题，另一个窗口改负责人，两处修改都能保存。打开旧任务草稿时，也会保留已经填写的内容。
- 【修复】**手机端编辑定时任务时，可以在详情页重试读取。** 遇到版本冲突且重新读取失败时，详情页会显示「重试」，保留当前草稿。已保存的记忆如果刷新列表失败，点击「重试」也只会重新读取列表。
- 【交互】**发送中的会话切换可以接着完成。** 发送期间切换会话，会等发送成功后继续。页面正在切换时点击通知，也会等当前切换结束再跳转。
- 【界面】**统一页面读取失败提示。** 团队、智能体、MCP、Skills、记忆、定时任务等页面会在原处显示失败原因和「重试」。团队页确认列表为空后才显示「创建第一个团队」。常见操作失败提示也会跟随界面语言。
- 【修复】**MCP 刷新失败后可以直接重试。** 刷新失败时保留配置和编辑草稿。重新读取成功，或保存、删除后拿到最新配置时，会清除旧的读取错误。
- 【界面】**调整桌面侧栏和文件夹图标。** 主入口、会话列表和设置用分隔线区分。项目、文件预览、附件和 Skill 目录统一使用开合文件夹图标，拖入文件时的提示也会随主题变化。
- 【界面】**统一下拉菜单和分段选项。** 模型、运行参数、默认队长和定时任务的单选菜单统一对齐方式与选中标记。界面语言、记忆范围等八组选项统一了选中和键盘焦点样式。手机网页版的记忆范围选项等宽，长标签可以换行。
- 【界面】**调整快速对话空白页和一对一编辑提示。** 没有可用队员时，快速对话页会突出「前往队员」按钮，并提供「查看智能体」入口。一对一会话中队员可用时，编辑已发消息会省去默认接收人提示。
- 【界面】**运行监控会标明执行成本可能含估算。** 说明显示在汇总金额旁，缺少服务商账单时也能看到。
- 【性能】**减少 Codex 启动时的账号查询。** 新建或继续会话时省去一次账号查询。Codex 在实际执行中处理认证，登录错误会显示在执行详情里。
- 【修复】**修复 ZCode 使用新版供应商配置时的启动问题。** 使用 Provider Registry 的 ZCode 可以按原生配置里的默认供应商和模型启动，也可以继续原有会话。
- 【修复】**修复 Grok Build 因无关环境变量而启动失败的问题。** 环境文件按 Grok Build 实际引用的变量校验，配置有误时会指出对应行。
- 【修复】**兼容旧版快捷键配置。** 读取旧配置时，如果 `⌘S` 或 `Ctrl+S` 空闲，会补为「保存文件」的快捷键。已有自定义绑定优先。

---

<!-- lang:en -->

This release makes it easier to choose participants in a new conversation and see which group messages are queued. It also fixes interruptions when editing tasks in multiple windows, withdrawing messages, and retrying failed loads.

- [Interaction] **Use `@` to pick teammates in a new conversation draft.** The teammate appears immediately in the participant list above the composer, where you can adjust the selection before sending. The first message is delivered according to the mentions in its text.
- [Performance] **Deliver messages faster and show queue status per teammate.** Claiming a message skips a scan of the full event history. In a group conversation, a message appears as Queued when the recipient's previous turn is still open. It shows Starting… when the new turn starts.
- [Fix] **Keep the withdrawal dialog in sync with the result.** If the receipt is delayed, you can wait in the dialog. It closes when the withdrawal is confirmed. If the teammate has already claimed the message, Rovai shows why the withdrawal was rejected.
- [Fix] **Keep edits to different fields of a conversation task across windows.** For example, changing the title in one window and the assignee in another preserves both edits. Reopening an older task draft retains the values you entered.
- [Fix] **Retry loading a scheduled task from its details on mobile.** If reloading after a version conflict fails, Retry appears in the details and keeps your draft. If a memory was saved and the list refresh fails, Retry only reloads the list.
- [Interaction] **Complete a conversation switch after a message finishes sending.** A switch requested while sending continues after the send succeeds. Notifications opened during a page transition wait for that transition to finish.
- [Interface] **Use consistent load error messages and Retry buttons.** Teams, Agents, MCP, Skills, Memory, Scheduled Tasks, and other pages show the reason and Retry where the failure happened. Teams shows Create your first team once it has loaded an empty list. Common operation errors follow the interface language.
- [Fix] **Retry a failed MCP refresh in place.** Refresh failures retain your configuration and draft. A successful reload, save, or delete that returns the current configuration clears the old load error.
- [Interface] **Update the desktop sidebar and folder icons.** Dividers separate the main entries, conversation list, and Settings. Projects, file preview, attachments, and Skill folders use a consistent set of open and closed folder icons. File drop hints follow the current theme.
- [Interface] **Align dropdowns and segmented controls.** Single-choice menus for models, runtime parameters, default leads, and scheduled tasks share alignment and selection marks. Eight groups of controls, including Interface Language and Memory Scope, share selection and keyboard focus styles. On mobile web, Memory Scope options have equal widths and wrap long labels.
- [Interface] **Refine the Quick Chat empty screen and one-on-one editing.** If no teammate is available, Quick Chat highlights Go to Teammates and offers View Agents. When the teammate is available in a one-on-one conversation, editing a sent message omits the default recipient hint.
- [Interface] **Label estimated execution costs in Usage Monitoring.** The note appears beside the summary amount even when provider billing data is unavailable.
- [Performance] **Reduce account checks when starting Codex.** Starting or continuing a conversation skips one account lookup. Codex handles authentication during execution, and sign-in errors appear in the execution details.
- [Fix] **Fix ZCode startup with the new provider configuration.** ZCode using the Provider Registry starts with its native default provider and model and can resume existing conversations.
- [Fix] **Fix Grok Build startup failures caused by unrelated environment entries.** Grok Build validates the variables it references and identifies the applicable lines when configuration is invalid.
- [Fix] **Read older shortcut configurations.** Save File receives `⌘S` or `Ctrl+S` when the chord is available. Existing custom shortcuts take priority.

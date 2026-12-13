# Rovai AI v0.5.23

<!-- lang:zh-CN -->

感谢 @liuqiong0319 反馈 GitHub Copilot 将模型请求错误作为正常消息回复的问题。

- 【功能】**Antigravity 改用官方 ACP 接入。** 支持执行中插话、外部 MCP、原生操作审批、命令输出和文件变更预览。支持 macOS、Windows 和 Linux，插话功能需要 1.5.27 及以上的稳定 1.x 版本。
- 【功能】**队员之间的消息投递失败后，会自动通知发送方。** 发送方可以获知哪条消息未送达，以及额度耗尽等具体失败原因，便于调整后续安排。通知仅对发送方可见，后续回复仍关联原消息。
- 【功能】**网页版支持多标签页独立编辑草稿。** 同一个会话在不同标签页中可以分别编辑，刷新页面后保留当前输入。升级后自动恢复旧版草稿，已有新稿的会话会跳过恢复。
- 【优化】**改善智能体对消息收件人和回复关系的识别。** 明确区分消息实际发给了谁、回复了哪条消息，减少多人协作时对正文中 `@` 内容的误解。
- 【优化】**完善智能体处理后台任务的规则。** 提醒智能体在结束本轮回复前，收齐任务所需的后台命令和子代理执行结果，减少任务尚未完成就提前结束回复的情况。
- 【性能】**加快侧栏项目会话列表的读取。** 按项目加载会话时，只查询对应项目的数据，减少其他项目和大量历史会话对加载速度的影响。
- 【性能】**优化首次启动时的数据库初始化。** 全新安装直接创建当前版本的数据库结构，省去逐个执行历史版本升级的过程。
- 【修复】**修复 GitHub Copilot 将模型请求错误当作正常回复的问题。** 遇到模型不可用、额度耗尽等情况时，执行状态会正确显示为失败，错误信息也不会作为队员回复发到公屏。
- 【修复】**完善 Codex 会话被占用时的提示。** 当队员的原生会话正在 Codex App 或其他客户端中打开时，界面会提示具体原因。退出占用程序后，点击「重试」即可继续原会话。
- 【修复】**修复 OpenCode V2 执行结束后，后台命令仍在运行的问题。** 本轮执行结束时会清理相关进程，下一轮仍可续接原生会话。
- 【修复】**修复局域网访问网页版时的部分操作异常。** 解决通过 HTTP 访问时无法将工具箱技能分配给队员，以及 Skills 页面无法复制路径和诊断信息的问题。
- 【优化】**减少 macOS 反复启动后残留的临时目录。** 内置工具优先使用系统提供的用户临时目录，正常退出后自动清理相关文件。
- 【界面】**优化会话区的消息排版。** 调整正文行高、消息间距和历史消息操作按钮的显示方式，减少多余留白。移除队员转交消息时连接线末端的圆点，避免与未读提醒混淆。
- 【交互】**简化会话执行条的显示。** 移除工具图标，突出当前操作和耗时。鼠标悬停在「停止」「继续」「重试」按钮上时，仅高亮对应按钮。
- 【界面】**调整使命板、队员、团队和通用设置的布局。** 缩短使命看板空列的背景区域，保留整列拖放操作。优化队员资料、团队成员信息和设置项的排版，调整「启动后打开」选项的选中样式。
- 【界面】**调整 Windows 顶部菜单栏的高度和字体。** 增大菜单操作区域，优化不同缩放比例下的按钮布局、悬停和键盘焦点样式。
- 【界面】**调整侧栏置顶图标和悬停效果。** 简化项目与会话的图钉样式，进一步区分鼠标悬停与当前选中状态。

---

<!-- lang:en -->

Thanks to @liuqiong0319 for reporting that GitHub Copilot was sending model request errors as regular replies.

- **Antigravity now uses the official ACP integration.** On macOS, Windows, and Linux, you can steer a running task, use external MCP servers, approve actions through native prompts, and review command output and file changes. Steering requires a stable 1.x release of Antigravity, starting with 1.5.27.
- **Teammates now get a private notice when a message fails to reach another teammate.** The notice identifies the message and explains the failure, such as an exhausted quota. Follow-up replies stay linked to the original message.
- **Each browser tab keeps its own draft.** You can edit different drafts for the same conversation and refresh a tab without losing your text. After an upgrade, the web app restores older drafts only for conversations without a newer draft.
- **Agents can better identify recipients and replies.** They receive explicit information about who a message was sent to and which message it answers, reducing confusion over `@` mentions in the text.
- **Agents get clearer instructions for background work.** They are prompted to collect the results of required background commands and subagents before finishing a response.
- **Project conversations load faster in the sidebar.** Opening a project now queries only its conversations, reducing the impact of large histories in other projects.
- **New installations initialize the database faster.** Rovai creates the current schema directly and skips historical migrations.
- **GitHub Copilot request errors no longer appear as teammate replies.** When a model is unavailable or a quota runs out, the execution is marked as failed and the error stays out of the shared conversation.
- **Codex now explains when a session is in use.** If the Codex app or another client has the teammate’s native session open, close that client and select Retry to resume the same session.
- **OpenCode V2 cleans up background commands when a turn ends.** The next turn can still resume the native session.
- **Fixed two issues with the web app over HTTP on a local network.** You can now assign toolbox skills to teammates and copy paths and diagnostic details from the Skills page.
- **Fewer temporary directories accumulate on macOS.** Built-in tools prefer the system’s per-user temporary directory and remove their temporary files on normal exit.
- **Adjusted message spacing and line height.** Actions on older messages take up less space. Handoff lines no longer end in a dot that could be mistaken for an unread indicator.
- **Simplified the execution bar.** Removing tool icons gives more space to the current action and elapsed time. Hovering over Stop, Continue, or Retry highlights only that button.
- **Refined the mission board, teammate profiles, team details, and general settings.** Empty columns have shorter backgrounds while the entire column remains a drop target. The selected startup option is easier to see.
- **Adjusted the Windows menu bar height and typography.** Menu items have larger click targets and more consistent hover and keyboard focus indicators across display scales.
- **Simplified sidebar pins for projects and conversations.** Hovering over an item is now easier to distinguish from selecting it.

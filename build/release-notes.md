# Rovai AI v0.5.26

<!-- lang:zh-CN -->

感谢 @hyede 在 Issue #1243 中反馈容易错过审批和任务完成提醒的问题。

- 【功能】**桌面端支持系统通知。** macOS 和 Windows 下，Rovai 在后台运行时，待审批、待回答、执行完成等消息可通过系统通知提醒，点击通知即可进入对应会话。
- 【交互】**完善任务完成通知。** 通知中显示队员名称和最后一条回复的摘要，同一条消息已通过「提到你」提醒时，不再重复发送完成通知。
- 【界面】**侧栏增加会话状态标记。** 等待审批或回答时显示手形图标，执行失败时显示感叹号。项目和快速对话折叠后汇总会话状态，展开后分别显示在对应会话旁。
- 【交互】**单聊新增未读提醒。** 收到新回复后显示未读标记，打开单聊时优先定位到最近有未读消息的队员，阅读过程中不会自动切换。
- 【交互】**已发送的引用和批注支持折叠。** 多段选文和批注收纳在同一个引用标签中，展开后可逐段查看，点击选文可跳转至原消息。
- 【界面】**优化使命卡片的标签展示。** 看板和手机端将项目名与使命编号并排显示，标签最多展示两行，优先显示符合筛选条件的标签，其余收纳至「+N」。
- 【修复】**修复网页版上传的附件可能丢失的问题。** 新上传的附件随会话保存在对应文件目录中，避免临时目录清理后无法查看历史附件。
- 【修复】**修复部分公屏审批请求缺少提醒的问题。** 同时避免升级后将历史执行失败和已处理的单聊回复重新标记为待处理。
- 【修复】**修复部分绑定外部渠道的会话无法永久删除的问题。**
- 【修复】**修复 macOS 下应用小图标出现彩色条纹的问题。**

---

<!-- lang:en -->

Thanks to @hyede for pointing out in Issue #1243 how easy it was to miss approval requests and task completion alerts.

- **Get system notifications on macOS and Windows.** When Rovai is in the background, it can notify you about approval requests, questions and completed tasks. Click a notification to open the conversation.
- **See who finished a task and what they said.** Completion notifications show the teammate’s name and a preview of their last reply. If you already received a mention for the same message, Rovai skips the second alert.
- **See which conversations need attention in the sidebar.** A hand marks pending approvals and questions. An exclamation mark indicates a failed run. Collapsed projects and Quick Chats show a summary. Expand a group to see the status beside each conversation.
- **Find unread private replies.** Opening private chats takes you to the teammate with the most recent unread reply. New messages show an unread indicator without switching away from the chat you are reading.
- **Collapse quotes and notes in sent messages.** Expand a single tag to review each passage with its note. Click a passage to jump to the original message.
- **See matching tags first on mission cards.** On the board and on mobile, the project name appears beside the mission number. Tags take up to two lines, with matches first and a “+N” count for the rest.
- **Keep web uploads available in conversation history.** New attachments are saved with the conversation so that clearing temporary files no longer removes them.
- **Fixed missing alerts for some approval requests in shared conversations.** Upgrading also avoids flagging past failures and previously handled private replies for attention again.
- **Fixed an issue that prevented permanent deletion of some conversations linked to external channels.**
- **Fixed colored stripes on small versions of the macOS app icon.**

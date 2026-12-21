---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: implemented
revision: 7
review_baseline: 5f26b55a5
last_updated: 2026-12-20
---

# 桌面端提醒改用系统通知，侧栏补全标记

2026-12-20 的[侧栏修订](attention-marks-noise-proposal.md)更新第 5.2、6、8 节。[分组标题方案](expanded-group-status-proposal.md)进一步替换第 5.2 节的分组汇总规则。
当前规则见[注意力合同 v13](../../contracts/current-user-attention-v13.md)和[通知合同 v15](../../contracts/notification-episode-v15.md)。

- **桌面端不再弹应用内卡片。**
  - Rovai 不在前台时，发 macOS / Windows 系统通知。
  - Rovai 在前台时什么都不弹，靠侧栏行上的标记。
  - 系统通知发不出去（未授权、被系统设置关掉）时，也只留侧栏标记。
- **侧栏补上现在没有的三类标记。**
  - 等你审批、等你回答：手形图标。
  - 执行失败：感叹号图标。
  - 单聊回复：并入蓝点。
  - 代表多个会话的入口（「使命板」入口、折叠的项目分组）只显示最紧急的一个标记，数量写在悬停文字里。
- **文案改为更具体的写法。**「本轮完成」显示「洛可：最后一条消息的开头」，「单聊回复」显示回复的开头，「提到你」显示原文。
- **Web 端仍弹卡片**，只换新文案。
- **顺带修好公屏审批没有提醒的问题**：现在的公屏审批完全不产生提醒。用一步迁移重建两个触发器，不改表结构（第 4.1 节）。
- 通知合同升为 v14，侧栏标记合同升为 Current User Attention v11。

## R7 修订

R1–R6 已实施。R7 只改「本轮完成」：

- **正文去掉「本轮完成 · 」前缀**，改为「洛可：最后一条消息的开头」；没有 preview 时仍是「本轮已完成」（第 3 节）。
  通知只在一轮结束时才发，这几个字没有信息量，还会在 macOS 两行的横幅里挤掉正文。
- **同一条消息不再提醒两次。**一轮的最后一条消息提到用户时，现在「提到你」和「本轮完成」会各发一条。
  去掉前缀后两条一字不差，所以改为只发「提到你」（第 4.1、4.4 节）。

## R6 修订

R5 评审已关闭 4 项（审批触发器、中断查询分开、使命「需要你」、`#b35800`）。剩下 6 条的处理：

- **单聊找不到下一位未读队员**：`unreadSingleChatReply` 从布尔值改为可空的 `NotificationSingleChatSource`，即最近一条未确认的单聊回复（第 4.1 节、第 5.1 节）。
- **会留下清不掉的标记**：查询先排除已归档、删除中、已清除的会话，已结束的单聊和不可用的来源；带中断类型的失败仍走中断蓝点，不计入普通失败（第 4.1 节）。
- **升级前的审批**：启动恢复会取消遗留审批，改写为「只显示恢复后仍在等的审批」（第 6 节）。
- **只看到执行摘要就清掉单聊蓝点**：成功的单聊回复只由最终正文进入屏幕来确认（第 5.1 节）。
- **问题过期后手形不消失**：Core 查询时排除已过期的问题；Renderer 沿用现有的 30 秒恢复轮询重读，不新增计时器（第 4.1 节）。
- **不采纳**：折叠分组对分页外会话的手动未读和中断汇总，是现有汇总逻辑本来就有的限制，不是本提案引入的，写进第 7 节。

## R5 修订

R4 评审的 6 条意见都核对了代码，处理如下：

- **公屏审批没有提醒**：属实，而且是生产里已经存在的问题。现在的公屏 Run 已经不写 `camp_turn_id`（`delivery_queue.rs`），
  但「待审批」的两个触发器（新增、转回待审批）还在通过 `camp_turn` 关联会话，所以公屏审批从来没有产生过提醒，现在也没有卡片。
  改成和会话读取审批（`read_model.rs`）相同的规则 `COALESCE(agent_run.camp_id, camp_turn.camp_id)`，旧数据照样能对上（第 4.1 节）。
- **放宽查询会失败**：中断查询强制使用只覆盖中断的部分索引。所以原查询不动，新类别另写一个查询（第 4.1 节）。
- **打开公屏就清掉没看的单聊回复**：不再在打开会话时确认，改为复用 Core 现有的"内容显示在屏幕上才确认"机制（`acknowledgeVisibleSources`）。
  失败的 Run 和单聊回复真的出现在屏幕上才消标记。单聊的入口补一个蓝点（第 5.1 节）。
- **折叠分组和分页外的会话、使命会话漏标**：不改分组汇总和使命查询，改为 Core 一次返回"所有有标记的会话"，每行带分组和使命，
  Renderer 自己汇总（第 4.1 节、第 5.2 节）。
- **使命「需要你」没有提示**：计入「使命板」入口的"等你"，用已加载的使命列表来算（第 5.2 节）。
- **浅色主题对比度不够**：浅色主题改用 `#b35800`，在三套浅色主题的侧栏、选中行、卡片上都达标，图标和卡片文字共用这一个颜色（第 5.3 节）。

## R4 修订

R3 的评审意见（快速点击、卡片闪一下、前台例外的说明）提出后，用户重新确定了方向：桌面端完全不要卡片；前台和发不出系统通知时，都靠侧栏标记。
为此对照了几个同类产品，结论是：「等你」用图标，和「未读」圆点分开。所以本版做了以下改动：

- 删掉桌面端的卡片退回路径，以及只为它服务的机制：`cardFallback`、Main 回报结果、`show` 之后再等 1.5 秒。
  R3 评审第 2、3 条因此不再适用。
- 第 1 条（刚弹出就点）保留修法：发通知之前先登记，Main 只负责发出去，不回报结果（第 4.4 节）。
- 新增第 5 节「侧栏标记」，以及 Core 的会话级状态（第 4.1 节）、Current User Attention v11。
- 设置页的说明「Rovai 在前台时不弹通知。」现在和实际行为一致了。

## 1. 现状

- 提醒只有应用内卡片（`NotificationAttentionController.tsx` 的 `NotificationHeadsUp`）。
  窗口失焦或不可见时，提醒留在内存队列里，用户回到 Rovai 才显示卡片。
- 侧栏蓝点（[Current User Attention v10](../../contracts/current-user-attention-v10.md)）只包含三种：新回复、手动标为未读、执行中断（App 退出和执行丢失）。
  等你审批、等你回答、单聊回复、普通执行失败从来不进蓝点，只靠卡片提醒。
- Electron Main 只转发通知相关的 Core 方法，不发系统通知。

## 2. 规则

| 端 | 时机 | 处理 |
|---|---|---|
| 桌面 | 当前 Rovai 窗口在前台 | 不弹任何东西；侧栏标记照第 5 节 |
| 桌面 | 当前窗口不在前台 | 交给 Main 发系统通知；侧栏标记同样更新 |
| 桌面 | 系统通知发不出去 | 不补卡片，只留侧栏标记 |
| Web | 任何时候 | 照现在弹卡片，用第 3 节的新文案 |

准入规则照旧：`shouldShowHeadsUp`、同会话免打扰、支配去重。各类型的开关现在控制的是是否发系统通知，侧栏标记不受开关影响。

## 3. 文案

标题是会话名（`formatThreadTitle`），正文按下表。系统通知和 Web 卡片用同一套文案；只有「单聊」的写法按显示位置区分。

| 类型 | 设置项 | 现在的卡片正文 | 改为 |
|---|---|---|---|
| `native_interaction_pending` | 待审批与回答 | 洛可在等你回答 | 不变 |
| `approval_pending` | 待审批与回答 | 有操作等待你审批 | 不变 |
| `user_mention` | 提到你 | 消息摘要（其中提到用户写作「@你」）；无摘要时「有消息明确提到你」；来源不可用时「原消息来源不可用」 | 「洛可：@用户名 第 3 步要不要先备份？」（消息原文，@ 后写用户资料里的名字，同会话里）；无摘要或来源不可用时「洛可提到了你」；没有作者名时「有人提到了你」 |
| `round_completed` | 本轮完成 | 本轮已完成 | 「洛可：最后一条消息的开头」，没有作者名时「队员：开头」；没有 preview 时「本轮已完成」；同一条消息已提醒过「提到你」时不提醒（第 4.4 节） |
| `turn_completed`（旧数据） | 本轮完成 | 本轮已完成 | 不变 |
| `single_chat_reply` | 单聊回复 | 洛可已回复（标题带「 · 与洛可单聊」） | Web 卡片：回复的开头，没有时「洛可已回复」。系统通知：「与洛可单聊：开头」，没有时「洛可在单聊中回复了你」 |
| `turn_failed` / `turn_incomplete` | 执行未完成 → **执行失败** | 本轮执行失败，请查看详情 / 本轮未完成，请查看详情 | 都改为「本轮执行失败」 |
| `mission_needs_you` | 使命需要你 | 使命「X」需要你；有问题时「使命「X」需要你：问题」 | X 与会话名相同时：「需要你」/「需要你：问题」；不同时保持原句 |
| `mission_status_changed` | 使命状态变更 | 使命「X」已完成（等状态） | X 与会话名相同时「使命已完成」；不同时保持原句 |
| `task_status_changed` | 任务状态变更 | 任务「X」受阻（等状态） | 不变（任务名和会话名不同） |
| `run_stopped` | — | 不提醒 | 不变 |

改动理由：

- 「本轮已完成」不告诉用户结果。最后一条消息的开头通常就是结论，用户看通知就能决定要不要切回来。
  不再加「本轮完成 · 」前缀：通知只在一轮结束时发，前缀没有信息量。最后一条消息正好提到用户时，只发「提到你」。
- 「请查看详情」：点击就是查看，这几个字没有信息量，在系统横幅里还会挤掉前面的内容。
- 「未完成」读起来像是还在进行。用户主动停止和正常退出都不会提醒（`run_stopped`），剩下的未完成都是执行异常，统一叫「失败」更好懂。
- 「原消息来源不可用」读起来像报错，提醒的核心只是「谁提到了你」。`NotificationMentionView` 已带 `authorDisplayName`，现在的卡片没用上。
- 使命会话的标题就是使命名（`mission.rs` 改使命名时同步 `camp.title`），标题和正文重复了同一个名字。
- 系统横幅的标题只有一行，长会话名后面再接「 · 与洛可单聊」会被截掉，所以系统通知的标题只放会话名。

新增的中文文案要补 `locales/en.json`。

### 3.1 摘要的长度和格式

- 摘要最多 160 字，超出时取前 159 字加「…」（`bounded_message_summary`，「提到你」和 `preview` 共用）。
- 显示时还会再截：Web 卡片正文最多 2 行（生产 CSS `-webkit-line-clamp: 2`，约 45 个汉字）；系统横幅由系统截断，
  大致是 macOS 约 2 行（展开后可看更多）、Windows 约 3 行。
- 摘要是纯文本投影，里面仍有 Markdown、`[标题](rovai://…)` 引用和「@你」。显示前由 `notificationPlainText` 处理：
  1. 开头是「@你 」时先拆下来，最后拼回「@」加 `currentUserDisplayName(profile)` 再加一个空格；资料名为空时保留「@你」。
  2. 剩下的部分逐行去掉行首的标题、列表、引用符号；引用和链接只留标题；去掉成对的 `**`、`~~`、行内代码反引号和代码块围栏。
  3. 截断恰好落在链接中间时（`[标题](rovai://…` 没有右括号），只留标题再加「…」。
  4. 换行压成一个空格；正文中间的「@你」也换成资料名。
  5. 不碰单个的 `_`、`~`、`*`，以免把 `file_name.ts`、`~/Library` 改坏，所以不复用 `campWorldMapPlainText`。

## 4. 实现

### 4.1 Core

**完成提醒带最后一条消息**：`NotificationHeadsUpSignal` 新增可缺省、可为 `null` 的 `preview: { messageId: string; authorDisplayName: string | null; summary: string }`。
`messageId` 是 R7 新增，取 Occurrence 的 `source_message_id`（单聊取 `source_id`），供第 4.4 节去重。合入主线时，跨会话消息已使用 v13，本提案的预览和会话标记纳入 v14。

- `round_completed`：Occurrence 的 `source_message_id`，即 Round 触发器选出的最后一条可见队员消息。
  沿用「提到你」读 `structured_content_json` 的方式，经 `render_current_plain_text` 和 `bounded_message_summary` 生成；作者取当前显示名。
- `single_chat_reply`：Occurrence 的 `source_id`（`final_conversation_message_id`）。核对它属于原 Conversation、原 Run 和原 Agent 后，
  取 `conversation_message.body`，再截断。
- 其他语义（包括旧数据的 `turn_completed`）不填。来源消息已删除、已撤回或正文为空时为 `null`。只在可投递的增量信号上生成。

**公屏审批的提醒**：迁移 248 将投影版本从 197 升到 198，重建 `notification_approval_pending_insert` 和「转回待审批」这两个触发器。
关联会话的方式从 `JOIN camp_turn … camp_turn.camp_id` 改为 `LEFT JOIN camp_turn`，再取 `COALESCE(agent_run.camp_id, camp_turn.camp_id)`，
和 `read_model.rs` 读取会话审批的规则一致；同一会话的待审批计数也按这个规则统计。只重建触发器，不改表结构，也不补发历史提醒。

**会话标记**：新增查询 `notifications.threadAttention`，一次返回所有当前有标记的会话（上限 1,000 行，实际通常只有几行）。
现有的 `threadInterruptions`（中断蓝点）保持不变。

```ts
interface NotificationThreadAttention {
  threadId: string
  groupKey: string | null               // 侧栏分组；快速对话和使命会话为 null
  missionId: string | null
  pendingApproval: boolean              // 有 pending 的审批
  pendingQuestion: boolean              // 有待回答的原生交互（和 nativeInteractions.notifications 同一来源）
  unreadFailure: boolean                // 有未确认的 turn_failed / turn_incomplete
  unreadSingleChat: NotificationSingleChatSource | null  // 最近一条未确认的 single_chat_reply 来自哪个单聊、哪位队员
}
```

- 只返回至少有一项为真或非空的会话。
- 汇总和截取上限之前，先排除：已归档、正在删除的会话；已清除的提醒；已结束的单聊；来源已不可用的提醒（沿用中断查询的 `AVAILABLE_SOURCE` 条件）。
- `unreadFailure` 只算 `interruption_kind` 为空的失败；App 退出、执行丢失照旧由 `threadInterruptions` 的中断蓝点负责。
- `unreadSingleChat` 有多条未确认回复时，取准入序号最大的那条。
- `pendingQuestion` 排除 `expiresAt` 已过的问题。
- 失败和单聊回复用单独的查询：先按会话找 Episode，再找 Occurrence，用现有的两条索引；不复用中断查询的部分索引。
- 审批和回答看的是状态：审批处理掉、问题回答或过期后就不再返回。
- 失败和单聊回复靠现有的 `acknowledgeVisibleSources` 确认：失败的 Run 或单聊回复显示在屏幕上时确认（`notification.rs` 已按 `agent_run` / `single_chat_message` 来源处理）。不新增确认入口，也不在打开会话时确认。
- 查询结果在 `notification_episode.changed`、`agent_run.interaction_changed`、导航刷新，以及现有的 30 秒恢复轮询时重读。
  问题过期没有单独的事件，所以最多 30 秒后手形消失。这个读取和提醒总开关无关，总开关关掉时也照常进行。

**合同**：

- 新增 Notification Episode v14（`docs/contracts/notification-episode-v14.md`），继承 [v13](../../contracts/notification-episode-v13.md)。
  加入 `preview`、`threadAttention` 查询和审批触发器的会话规则；wire `schemaVersion` 保持 11，先例见 [v5](../../contracts/notification-episode-v5.md)。
  旧 Renderer 会忽略新字段，也不会调用新查询；新 Renderer 读到缺字段时，按原句处理。
- 新增 Current User Attention v11（`docs/contracts/current-user-attention-v11.md`），继承 v10，写入第 5 节的标记组成和优先级。

### 4.2 Preload 与环境

- `RovaiApi` 新增 `systemNotifications`，`BusinessEnvironment.desktop` 的 `Pick` 加上它。Web 不提供。

  ```ts
  interface SystemNotificationApi {
    prepare(): Promise<void>
    show(input: { id: string; title: string; body: string }): Promise<void>
    openSettings(): Promise<void>
    onActivate(listener: (id: string) => void): () => void
  }
  ```

- IPC 通道：`rovai:system-notification-prepare`、`-show`、`-open-settings`，以及推送给窗口的 `rovai:system-notification-activate`。

### 4.3 Main

新增 `apps/desktop/src/main/system-notifications.ts`：

- `show`：
  1. 校验输入：`id` 1–256 字符，`title` 1–200，`body` 0–500。不合格的直接忽略。
  2. `Notification.isSupported()` 为假时忽略。
  3. 同一 `id` 已经发过就忽略，用来合并多个窗口的重复请求；内存里保留最近 1,000 个。
  4. 任意 Rovai 窗口在前台（`BrowserWindow.getFocusedWindow()` 不为空）时忽略。
  5. 创建 `new Notification({ title, body })` 并调用 `show()`。系统拒绝、发送失败都不用处理，侧栏标记照常出现。
- 引用：一直持有 `Notification` 对象，收到 `close` 也不释放，因为 Windows 横幅消失后通知还在通知中心，释放后可能收不到点击。
  只在 `click` 之后释放，或者超过 1,000 个时从最早的开始淘汰。
- 点击：恢复并聚焦发出请求的窗口（复用 `restoreMainWindow`）；该窗口已销毁时改用主窗口，都没有就只激活 App。然后向该窗口发送 `activate(id)`。
- `prepare`：只调用一次 `Notification.isSupported()`。macOS 上它会创建通知模块并向系统申请授权
  （Electron 43 `NotificationPresenterMac` 构造时调用 `requestAuthorizationWithOptions`）。系统只问一次。
- `openSettings`：
  - macOS：`shell.openExternal('x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=ai.rovai.desktop')`
  - Windows：`shell.openExternal('ms-settings:notifications')`
- Windows：启动时尽早调用 `app.setAppUserModelId('ai.rovai.desktop')`，和 `package.json` 的 `appId`、NSIS 开始菜单快捷方式一致。

Main 不保存通知数据、偏好或游标，只有上面两个内存集合。

### 4.4 Renderer：提醒分派

在 `NotificationAttentionController` 内部，以下只在有 `systemNotifications` 时生效：

- 不渲染卡片：`currentHeadsUp` 和溢出计数在桌面端恒为空。原生交互的提醒也是这样，它走的是 `reconcileNativeInteractionHeadsUp`，不经过 `shouldShowHeadsUp`。
- 新增一个 effect，监听 `headsUpState`。对每条不在 `dispatched`（标识取 `acknowledgementId ?? actionId`）里的条目：
  1. 先放进 `dispatched`，再从队列移除。
  2. 如果窗口不在前台：先把条目记进 `systemEntries`（标识 → 条目，上限 200），再调用 `show`。先登记，所以横幅刚出现就点也能找到。
- `onActivate(id)`：在 `systemEntries` 找到条目后取出，调用现有的 `openAction(episode, signal.action)`，只调用一次，和原来点卡片走同一条路径。
  找不到就什么也不做，窗口已经被 Main 带到前台。系统通知的显示和关闭都不确认已读。
- `prepare()`：偏好读取成功且 `headsUpEnabled` 为真、窗口在前台时调用一次；用户在设置里打开总开关时再调用一次。
- 去重（R7）：控制器记住最近通过提醒开关和静默判断的 `user_mention` 的 `action.messageId`（上限 200，桌面端和 Web 共用规则）。
  `round_completed` 的 `preview.messageId` 在其中时，直接丢弃，不进队列也不发系统通知；侧栏蓝点不受影响。
  提到用户的消息在本轮进行中就已写入，「提到你」总是先到，所以只需挡住后到的「本轮完成」。
- 纯函数 `systemNotificationText(entry, firstRunThreadId, currentUserName)` 和 `notificationPlainText(value, currentUserName)`，规则见第 3 节。
  `notificationHeadsUpPresentation` 新增 `threadTitle`、`currentUserName` 两个参数；Web 卡片从 `useCurrentUserProfile()` 取名字。

### 4.5 设置页

`NotificationSettings` 在 `environment.desktop?.systemNotifications` 存在时：

- 总开关标题「应用内提醒」改为「系统通知」，说明改为「Rovai 在前台时不弹通知。」，aria-label 同步改。
- 总开关旁加 `quiet-button compact` 按钮「系统设置」，调用 `openSettings()`。

两端都改：分类开关「执行未完成」改名「执行失败」，说明改为「公共会话或单聊执行失败时提醒」。偏好字段仍是 `turnIncompleteHeadsUpEnabled`。
Web 端设置页的总开关不变。总开关仍是 Core 的同一个 `headsUpEnabled`，两端共用。

## 5. 侧栏标记

桌面端和 Web 端都改，因为标记和弹不弹提醒无关。

### 5.1 会话行

每行只显示一个状态标记，放在现有的状态格里（`--nav-status-slot`），优先级从高到低：

| 优先级 | 状态 | 标记 | 消失时机 | 悬停 / 读屏 |
|---|---|---|---|---|
| 1 | 等你审批（`pendingApproval`）或等你回答（`pendingQuestion`） | 手形图标，`--conversation-waiting`，代替运行环 | 审批处理、问题回答或过期后自动消失 | 「等你审批」或「等你回答」 |
| 2 | 执行失败（`unreadFailure`） | 感叹号圆圈图标，`--danger` | 失败的 Run 显示在屏幕上后消失 | 「有执行失败」 |
| 3 | 新回复、手动未读、执行中断、单聊回复（`unreadSingleChat` 非空） | 现有的蓝点 | 照现有规则；单聊回复在那条回复显示在屏幕上后消失 | 现有文字加「有新的单聊回复」 |

- 运行环：等你时不显示；其他情况照旧和蓝点并排。
- 审批和回答共用一个图标，是因为它们都表示队员停下来等你、紧急程度一样；区别写在悬停文字里。
- 失败用图标而不是红点，是因为形状和圆点不同，在「绯夜」主题（未读点本身是红色 `#ef5555`）里也不会和未读混淆。
- **单聊入口**：会话有未读单聊回复（`unreadSingleChat` 非空）时，会话顶栏现有的「单聊」按钮右上角带一个蓝点。
  手动打开单聊面板时，优先选中 `unreadSingleChat` 指向的最近未读单聊。面板开着时不自动切换，点击通知时优先使用原通知目标。
  看完一位队员的回复后，下次打开面板会落到下一位还有未读的队员。
- **单聊回复何时算看过**：成功的回复只在最终正文进入屏幕时才上报可见；执行过程的终态摘要不再为成功回复上报。失败仍由终态摘要上报。

### 5.2 代表多个会话的入口

「使命板」入口和折叠的分组标题只显示最紧急的一个标记，优先级同 5.1。数量写在悬停文字和读屏文字里。

- 数据来自 `threadAttention`，按 `groupKey` / `missionId` 汇总，所以分页外、没加载的会话也算在内。
- 项目和「快速对话」折叠时汇总整组，扣除单独置顶的会话。展开时只在会话行显示标记，标题和「查看更多」都不提示分页外的状态。
- 「使命板」入口的「等你」只统计有待审批或待回答事项的使命。同一使命只计一次。仅处于「需要你」列时，入口和卡片都不增加标记。

例如：

- 「使命板 · 2 个在等你，1 个执行失败，3 个使命有未读回复」
- 「示例项目 05，1 个在等你，1 个执行失败」

使命板页面里，每张卡片底部现有的「● 未读」（`MissionBoard.tsx` 的 `.mission-unread-message`）改为显示这张卡最紧急的一个状态，
优先级同 5.1：「等你审批」「等你回答」「执行失败」或「未读」。位置、字号、间距都不变，只是把 8px 圆点换成 12px 图标、颜色换成对应的令牌。
每张卡只显示一个。

**入口标记对齐**：「使命板」入口比会话行宽 12px，因为会话列表给滚动条留了位置，所以入口标记比下面会话行的状态列偏右 13.5px。
这是现有问题，入口的蓝点也一样。改为让入口上的蓝点和新图标都以「入口右边缘往左 26px」为中心
（8px 状态列内缩 + 12px 滚动条位置 + 半个 12px 状态格），和会话行、折叠分组的标记在同一条竖线上。

### 5.3 新令牌

新增 `--conversation-waiting`，和 `--conversation-unread` 并列：

- 浅色配色（日间、晨雾、朝霞）：`#b35800`。在侧栏底色上 4.31–4.49:1，选中行 3.91–4.10:1，卡片白底 4.87:1。
  图标（要求 3:1）和卡片上 11px 的文字（要求 4.5:1）都能用这一个颜色。
- 深色配色（夜间、绯夜）：`#ff9f0a`。侧栏、选中行、卡片上 5.79–8.86:1。

`--attention`（`#8a6226`）是给浅底上的文字用的，缩成图标会发褐，所以不复用。
`theme-tokens.test.ts` 为每套配色补断言：`--conversation-waiting` 对 `--rail`、`--surface-selected` 不低于 3:1，对卡片底色不低于 4.5:1。

## 6. 对老用户的影响

| 用户 | 升级后 |
|---|---|
| 所有桌面用户 | 不再弹应用内卡片。在 Rovai 里，等你审批 / 回答、单聊回复、执行失败第一次出现在侧栏上 |
| 总开关原本关闭 | 没有系统通知，也不弹授权询问；侧栏标记照样有 |
| macOS，总开关开着 | 第一次启动时系统问一次是否允许通知。允许：Rovai 不在前台时收到系统通知。不允许或没理会：只有侧栏标记 |
| Windows，总开关开着 | 不询问。Rovai 不在前台时收到系统通知；在系统里关掉了 Rovai 通知时，只有侧栏标记 |
| 所有桌面用户 | 提醒正文（包括单聊回复和提到你的原文）会进入系统通知中心。锁屏和共享屏幕时是否显示，由系统的通知预览设置决定 |
| Web / 手机 | 照样弹卡片，文案按第 3 节；侧栏标记按第 5 节，设置项改名 |
| 有公屏审批的用户 | 公屏审批第一次会产生提醒（以前触发器对不上，一直没有） |

偏好值沿用 Core 现有字段，不改表结构。迁移 248 重建两个审批触发器。升级不补发历史提醒，侧栏只为启动恢复后仍在等的审批显示审批手形（遗留的 intercepted 审批会在恢复时被取消）。
迁移 249 一次性确认在本库 248 回执之前发生且仍符合标记条件的普通失败和单聊回复。保留执行中断及从 248 起收到的未读。

## 7. 不保证的边界

- macOS 关掉所有窗口后 Renderer 已销毁，不会发系统通知；重新打开窗口后，侧栏标记由 Core 状态恢复。App 退出期间不发。
- macOS 关窗后重新打开，新 Renderer 没有旧的 `systemEntries`，点击通知中心里的旧通知只会把 Rovai 带到前台，不跳转。
- Round 完成后点开时，定位到结算的那个 Run，不一定是预览里那条消息的作者；两者都在同一会话末尾。
- 来源已经处理（例如审批已完成）时，系统通知中心里的旧通知不会被撤回；点击后沿用现有的退化导航。
- 使命提醒的支配去重只保证同一批增量。提及和本轮完成按消息 ID 跨批去重，重建基线或超过最近 200 条后不保证。
- 勿扰 / 专注模式下通知是否弹出，由系统决定。
- 消息里本来就手打了「@你」这几个字时，也会被换成用户名。
- 摘要只处理常见 Markdown；表格、HTML 等少见写法按原样显示。
- 本轮完成、任务状态变化如果没有产生公屏消息，侧栏不保证有蓝点；Rovai 不在前台时仍有系统通知。
- `threadAttention` 超过 1,000 行时只返回最新的 1,000 个会话。
- 折叠分组对分页外会话的手动未读和执行中断，沿用现有汇总（只看已加载的行），本提案不改。
- 原生问题过期后，手形最多 30 秒后消失。

## 8. 测试

- Core：
  - `preview` 在 Round 和单聊下的取值；会话、Run 或 Agent 不匹配时、消息删除 / 撤回 / 为空时为 `null`；超过 160 字截断。
  - 迁移后，没有 `camp_turn_id` 的公屏 Run 产生审批时，生成 `approval_pending` 提醒和对应的增量；旧 Turn 的审批照样对得上。
  - `threadAttention`：四种状态、`groupKey` / `missionId`；失败和单聊回复经 `acknowledgeVisibleSources` 确认后不再返回，打开会话本身不确认；
    同一会话两个单聊各有回复时，只看到其中一个，`unreadSingleChat` 指向另一个；审批处理后不再返回；查询计划使用现有索引（`EXPLAIN QUERY PLAN`）。
  - 排除条件：归档、删除中、已清除、单聊已结束、来源不可用；带中断类型的失败不计入 `unreadFailure`；过期问题不计入 `pendingQuestion`。
- `systemNotificationText`、`notificationHeadsUpPresentation`：覆盖第 3 节每一行。
- 去重：先收到某条消息的 `user_mention`，再收到 `preview.messageId` 相同的 `round_completed` 时，只发一条；`messageId` 不同时两条都发。
  只开启「本轮完成」时，最后一条消息提到用户也应收到完成提醒。
- `notificationPlainText`：
  - 开头「@你 ## 结果」；链接和 `rovai://` 引用；截断在链接中间；`**` / `~~` / 行内代码 / 列表和标题符号。
  - `~/Library` 和 `file_name.ts` 原样保留；资料名为空时保留「@你」；换行压成空格。
- 分派纯函数（输入：有无桥、前台与否；输出：丢弃 / 登记并发送），并断言桌面端没有可显示的卡片。
- 点击：先登记再调用 `show`；`activate` 只触发一次 `openAction`；找不到时不报错。
- Main：重复 `id`、上限淘汰、有窗口在前台、空输入和超长输入、`close` 后仍持有引用。
- 侧栏验证行标记的优先级、读屏文字和折叠分组对分页外会话的汇总。展开后标题不带汇总。仅有「需要你」的使命不增加等待数，有审批或问题时按使命去重。等待时隐藏运行环，每张使命卡片只显示一个标记。另验顶栏「单聊」按钮的蓝点。
- 单聊面板：打开时切到未读的单聊、面板开着时不切；成功回复只由最终正文上报可见，展开执行过程不会提前确认。
- 总开关关闭、不切页面时，30 秒轮询仍会重读 `threadAttention`。
- 主题：见第 5.3 节。
- 更新现有用例里的旧文案。不新增浏览器级测试。

## 9. 验收

- `pnpm typecheck`，以及上面涉及文件的 vitest。
- **macOS 正式签名包**（ad-hoc 签名的日常包和开发包收不到系统通知），用全新的系统用户或先在系统设置里移除 Rovai：
  1. 总开关开着时启动，系统弹出一次授权询问；退出后再启动，不再询问。
  2. 允许后切到别的程序，让另一个会话本轮完成：弹出横幅，正文为「队员名：开头」；点击后 Rovai 回到前台并打开该会话。
  3. 横幅刚出现就立刻点：仍能打开该会话，而且只打开一次。
  4. 在 Rovai 里看别的会话时：本轮完成、审批、回答、单聊回复、执行失败都不弹任何东西，侧栏按第 5 节出现对应标记；
     处理审批后手形消失；该失败实际显示在屏幕上后感叹号消失（同一队员后续成功时公屏会隐藏旧失败，需要展开执行历史看到那一条）。
  5. 在系统设置里关掉 Rovai 通知后重复第 2 步：没有横幅，侧栏标记照常。
  6. 设置页的「系统设置」按钮能打开 Rovai 的通知设置。
- **Windows NSIS 安装包**：
  1. 先装旧版，分别从运行中的任务栏图标和开始菜单快捷方式固定 Rovai，再原位升级。用旧的固定项冷启动、再从托盘恢复：窗口归在同一个固定图标下，没有出现重复图标。
  2. 关到托盘后完成一轮：右下角弹出通知，显示「Rovai AI」和图标；点击后恢复窗口并打开该会话。
  3. 横幅自己消失后，从通知中心点开同一条：仍能打开该会话。
- **Web**：前台照样弹卡片，文案按第 3 节，侧栏标记按第 5 节。
- 真实 Runtime（升级后的库）：
  1. 跑一轮完成，提醒显示最后一条消息的开头；单聊回复显示回复的开头。
  2. 公屏出现审批：后台时弹横幅，侧栏是手形，处理后手形消失。
  3. 同一会话 A、B 两个队员先后在单聊里回复：打开会话只看公屏时，蓝点还在，「单聊」按钮也有蓝点；
     打开单聊落到最近未读的一位，看完关掉再打开，落到另一位；两个都看完后蓝点消失。
  4. 后台会话的最后一条公屏消息提到用户，整轮结束后只收到一次「提到你」，会话蓝点仍在。另跑一轮，先提到用户，再发一条不同的消息，应分别收到提及和完成提醒。
- `pnpm docs:check`

## 10. 文档

确认后更新：

- [通知架构](../../architecture/notification-episodes.md)：Main 新增系统通知投影（只有内存中的去重集合和通知引用）；桌面端不再有卡片；`threadAttention` 查询；审批触发器的会话规则。
- [通知组件规则](../../ui/components/notification-center.md)：桌面端规则、Web 卡片、新文案。
- 侧栏规则（`docs/ui/components/app-shell-navigation.md`）：第 5 节的标记、优先级和汇总。
- 新建 `docs/contracts/notification-episode-v14.md`、`docs/contracts/current-user-attention-v11.md`，并更新合同索引。
- 本版 `decisions.md` 新增一条决定，说明桌面提醒改用系统通知、前台靠侧栏标记，并给出第 6 节的影响。
  v0.28 当时为了做应用内通知中心撤下了系统通知方案；这次不恢复当年撤下的权限引导页、测试通知和跨进程点击重绑。

---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: implemented
revision: 3
review_baseline: 94117c17b
last_updated: 2026-12-21
---

# 点开「本轮完成」时定位到回复

「本轮完成」的横幅显示「洛可：回复开头」，点开后打开的却是执行台，用户还得回到会话里找这条回复。

用户点它是想把回复看完。执行台适合看进度和排查问题，不适合作为「完成」的落点。
同一条消息如果提到了用户，弹出的是「提到你」，点开就定位到这条消息。两种提醒应该去同一个地方。

[系统通知提案](system-notification-proposal.md#7-不保证的边界) §7 把「点开定位到结算的 Run，不一定是预览消息的作者」列为已知边界。本提案取消这条边界。

## 1. 改动

| 本轮的最后一条队员消息 | 点开后 |
| --- | --- |
| 可读 | 打开会话，定位并短暂高亮这条消息，高亮结束后消息仍留在会话里；不主动打开执行台 |
| 没有，或在生成提醒时已删除、已撤回 | 与现在相同，打开执行台并定位到结算的 Run |

桌面系统通知和 Web 卡片一起生效，包括手机 Web。

不变的部分：

- 哪些情况会提醒、横幅文案、与「提到你」和使命完成的去重。
- 未读点、已读确认、前台静默。
- 失败、审批、单聊、使命、任务提醒的落点。
- 执行台本身，以及进入会话时已有的自动打开规则。会话里还有别的执行在运行时，执行台仍可能按该规则打开。

## 2. 实现

### 2.1 Core：决定落点

只改 `action_for_occurrence`（`crates/rovai-core/src/notification.rs`）中的 `RoundCompleted` 分支：

```rust
NotificationSemantic::RoundCompleted => {
    // 正文只在消息未删除、未撤回时存在。
    let message_id = occurrence
        .source_message_id
        .clone()
        .filter(|_| occurrence.structured_content_json.is_some());
    let kind = if message_id.is_some() {
        NotificationActionKind::OpenCampMessage
    } else {
        NotificationActionKind::OpenAgentRun
    };
    action_view(
        episode,
        kind,
        occurrence.source_available,
        None,
        occurrence.agent_run_id.clone(),
        message_id,
        None,
        acknowledgement_id,
        &occurrence.id,
    )
}
```

- **`agentRunId` 必须保留。** Renderer 的 `filterVisibleNotificationHeadsUp` 靠它判断本轮的执行是否已经可见，并撤下 Web 卡片。只传 `messageId` 会让这条判断失效。
- **判断依据是 `source_message_id`，不是 `preview`。** 正文为空的消息没有预览，但仍可定位。合同中「预览不参与导航」继续成立。
- **没有迁移，也没有新字段。** 动作在读取时计算，wire `schemaVersion` 保持 11。

### 2.2 Renderer：复用「跳到引用的消息」

通知现有的消息定位有两个问题，「提到你」也受影响：

- **会误判失败。** `navigateFromNotification` 打开会话后立刻查 DOM，查不到就报错。会话超过 100 行时，屏幕外的消息没有渲染；目标就是当前会话时，新加载的消息也还没渲染。
- **旧消息会消失。** 不在当前快照里的消息靠 `notificationAnchor` 临时补入。定位一完成，`notificationFocus` 清空，这些消息也跟着被移除。

`ThreadWorkspace` 的 `revealThreadMessage` 已经处理了这两种情况：加载目标附近的消息并保留到离开会话，停止跟随最新消息，挂载目标行，再滚动定位。通知改用它：

1. `revealThreadMessage` 增加一个可选参数 `notification`。为真时，定位到目标后加上现有的 `notification-focus-target` 高亮；定位失败时不显示「引用的消息当前不可用」。返回类型仍是 `Promise<void>`，现有调用方都不用改。
2. `camp_message` 焦点不再走逐帧查找，改为等待 `revealThreadMessage` 结束，再调用 `onNotificationFocusPresented` 结束这次焦点，成功或失败都一样。
   - 每个 `requestId` 只启动一次。
   - 等 `conversationView` 已是 `conversation` 再启动。切换视图会触发 `cancelReplyReveal`，提前启动会被取消。
   - 时间线被面板完全遮住时先让它露出来，并排显示的面板保留：
     - 文件预览：`camp_message` 焦点改传给 `RevealConversation` 的 `navigationActive`。它已经会收起窄窗预览，并把全屏预览还原为并排。
     - 回复详情：启动时如果 `.timeline-pane` 没有可见区域（`getClientRects().length === 0`，与搜索跳转的判断相同），传 `fromDetails: true`，由 `revealThreadMessage` 关闭详情后再定位。
3. `navigateFromNotification` 删掉打开会话后的 DOM 检查和对应的「原消息未能呈现」提示。`thread.messages.around` 的可用性检查保留，消息已删除时仍在打开会话前说明原因。
4. 通知不再传 `anchoredMessages`。如果继续传，`revealThreadMessage` 会认为消息已经加载，不再自己保留，旧消息仍会消失。`anchoredMessages` 没有其他调用方，连同 `campSnapshotWithAnchoredMessages` 一起删除。

`missionSource` 也使用 `camp_message` 焦点，会一起改用这条路径。

「原消息已删除或暂时不可用」和「原执行已删除或暂时不可用」两条提示，去掉后半句「通知仍保留在“全部”列表中」，中英文都改。生产界面没有这个列表。

### 2.3 不做

- 不改「先确认已读，再导航」的顺序。会话已打开但没能定位时，仍按现行规则不提示、不恢复未读。
- 不新增定位状态机、重试、加载提示或超时配置，也不改 `NotificationPresentationCoordinator`。
- 不改执行、审批、任务、使命和单聊的定位方式。
- 不把 `around` 的结果传给 `revealThreadMessage`。只有消息不在当前快照里时才会多读一次，换来的是不增加跨组件的数据通道。1.5 秒等待超时只结束通知焦点，不取消定位。用户滚动、切换会话或点了另一条通知时，`cancelReplyReveal` 已经会让迟到的结果失效。
- 不补「中间消息尚未加载」的缺口标记。目标回复比最新消息早约 40 条以上时，附近的消息与最新一页之间会有一段没加载，界面没有提示。引用跳转和搜索跳转现在也是这样，应当三处一起改，另开提案。

## 3. 对老用户的影响

- 升级后，新的「本轮完成」提醒点开会看到回复，不再打开执行台。想看过程需要自己打开执行台。
- 不改设置，不补发历史提醒。
- 提醒发出后消息才被删除时，点开会提示「原消息已删除或暂时不可用」，与「提到你」一致，不再改为打开执行台。
- 「提到你」和使命来源消息也会受益：旧消息定位后不再消失。

## 4. 测试

**Rust**：扩展现有的 `round_notification_preview_uses_only_visible_structured_text`，不新增用例。

- 该用例现在断言 `round.action.message_id.is_none()`，需要替换。消息可读时，断言动作为 `OpenCampMessage`，`message_id` 为 `final`，`agent_run_id` 为 `run-round`。
- 消息删除后，断言动作为 `OpenAgentRun`，`message_id` 为空，`agent_run_id` 不变。

**Renderer**：`NotificationAttentionController.test.ts`

- 「round completion after a mention」的夹具改用 `open_camp_message`，同时带 `messageId` 和 `agentRunId`，原有去重断言不变。
- 补一条断言：`round_completed` 使用 `open_camp_message` 时，对应 `agentRunId` 可见仍会撤下卡片。

`App.test.ts`：删除 `campSnapshotWithAnchoredMessages` 的断言，保留执行锚点的断言。

长会话定位依赖真实布局，放在下面的验收里，不为它新建测试夹具。

## 5. 验收

1. 桌面切到后台，让一个会话完成一轮。点击横幅，会话定位到横幅里的那条回复，作者一致，执行台没有因此打开。
2. 在超过 100 行的会话里滚到很上面，切到后台等一轮完成，再点击横幅。会话定位到新回复，没有报错。
3. 收到横幅后先不点，等该会话又多出 20 条以上消息，切到别的会话再点。会话定位到旧回复，高亮结束后仍能阅读和上下滚动。
4. 在同一会话里分别全屏打开文件预览、全屏打开回复详情，切到后台等一轮完成再点击横幅。时间线露出来并定位到回复。并排显示时，面板保持打开。
5. 让一轮完成但队员没有发消息。横幅为「本轮已完成」，点击后打开执行台。
6. 收到横幅后删除那条回复再点击，只提示「原消息已删除或暂时不可用」。
7. 在 Web 停留在另一个会话，点击「本轮完成」卡片，结果与第 1 项相同。手机宽度下再看一次。
8. 「提到你」、点击引用跳到原消息，以及在回复详情里点击引用，仍然正常。
9. 运行 `pnpm typecheck` 和 `pnpm docs:check`。

## 6. 文档

- 新增 Notification Episode v16，继承 v15，写明本轮完成的动作规则，替代 [v9](../../contracts/notification-episode-v9.md#projection-and-actions) 中由 `open_agent_run` 标识本轮完成的规定。v14 的预览规则和 v15 的升级处置不变。同步更新现行引用和[合同历史](../../contracts/history.md)。
- [提醒组件](../../ui/components/notification-center.md#卡片与单聊)：补充本轮完成定位到回复，没有可读回复时打开执行记录。
- [通知架构](../../architecture/notification-episodes.md#公屏与单聊注意力)：补充同样的落点规则，说明公屏消息定位与引用跳转共用一条路径。
- [系统通知提案](system-notification-proposal.md#7-不保证的边界) §7：删除「Round 完成后点开时，定位到结算的那个 Run」这条边界。
- 在 v1.72 的 `decisions.md` 新增一条决定，编号取落地时的下一个可用编号，并更新 [CURRENT](../../decisions/CURRENT.md) 中的通知条目。

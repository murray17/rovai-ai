---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: proposed
revision: 4
last_updated: 2026-12-09
---

# 队员投递失败通知：保留唤醒，隐藏系统消息 R4

**队员 A 发给队员 B 的定向消息最终投递失败时，Core 照 D115 生成内部通知，只投递给 A 并按现有队列唤醒。用户的聊天界面、回复详情和其他队员读到的共享历史都不出现这条通知。A 之后的回复直接引用原消息。**

- 恢复 [D115](decisions.md#v1-72-d115) 的通知生成，资格、正文、去重和入队规则沿用 [D115 原提案](delivery-failure-notice-proposal.md) §2–§4。
- 新增三件事：按一个统一条件从展示和共享历史中排除通知；队员回复的 `reply_to` 写入时跨过通知；Run 视图另给一份只供展示的来源列表。
- 不加表，不加迁移，不新增通知卡片、合并窗口或唤醒机制。
- 模型输入前后对照见 [model-context-change-hidden-delivery-failure-notice.md](model-context-change-hidden-delivery-failure-notice.md)。

## R4 修订

- 会话分叉在选取原消息时排除通知，避免已离队的 A 仅凭通知收件人身份进入副本名册。
- `rovai thread runs` 保留实际 Run 和排队条数。通知位于队首或成为已领取批次的首条输入时，`messagePreview` 为 `null`。模型输入对照补入通知与普通消息混排的实例。
- 自动发表用公屏消息验证回复锚点。发给 C 的显式定向回复用 C 的 `RUN_INPUT` 验证。
- 恢复上下文改动 Gate 的 12 个通用 Case，具体基线、通过条件和预算见[模型输入对照](model-context-change-hidden-delivery-failure-notice.md#通用上下文评测)。

## R3 修订

Codex 实施前复审 5 条，对照 `main@1e583f249` 核实后：

- **接受：Runtime 自动发表也会挂到通知下面。** 队员没调用 `send` 时，最终输出由 `runtime.rs:5611` 的 `persist_recipient_free_agent_publication` 发表，直接把 Run 锚点写进 `reply_to`（调用处 `runtime.rs:3810`、`runtime.rs:5562`）。这是常见路径。两条写入路径共用 §4 的锚点解析。
- **接受：投递计数要和投递列表一致。** `load_camp_open_counts`（`read_model.rs:2009`）单独统计投递，R2 只过滤了列表，`coverage.messageDeliveries.complete` 会误报。同一条件也用于这个计数。
- **部分接受：`rovai thread runs` 的消息预览。** 预览正文统一经过 `camp_history.rs:882` 的 `visible_message_bodies`，在这里加同一条件，领取前后其他队员都看不到通知正文。排队条数和 Run 行照常显示，那是真实的执行状态，不改。
- **历史活动时间。** 历史活动由数据库触发器维护。通知导致的时间变化纳入 §6 的取舍。
- **正式发行升级边界。** v25 对正式发行版的升级采用当前通知规则，原 `queued_before_pause` 夹具的暂离与返回覆盖由恢复后的 D115 实际投递测试接管。

## R2 修订

外部评审 4 条，均对照 `main@1e583f249` 核实成立：

- **Run 来源不能改写 `inputMessageIds`。** 它不只是展示字段：删除确认（`conversation-run-presence.ts:37`）、回执归属（`ThreadWorkspace.tsx:846`）和"输入已删除"判断（`conversation-run-presence.ts:18`）都按真实输入判断。改为 Core 另给一个只供展示的 `sourceMessageIds`（§5.3）。
- **队员搜索漏了。** `rovai thread search`、`rovai history search` 共用 `camp_history.rs:967` 的 `scan_thread_messages`，与 `thread read` 一起过滤。
- **A 忙时的排队卡漏了。** 排队卡来自 `read_model.rs:2956` 的投递投影，通知的等待投递在这里排除。
- **主时间线的计数和边界漏了。** `load_camp_open_counts`（`read_model.rs:1997`）、`message_coverage` 和 `around` 的下一条边界用同一条件。
- **用户能单独删除队员消息**（`message_mutation.rs:80`），R1 §6 写错了。原消息已删除时，A 的回复不设 `reply_to`（§4）。

## 0. 背景

D115 于 2026-12-08 合入主线，2026-12-09 暂停（[Message Delivery v24](../../contracts/message-delivery-v24.md)）。暂停的原因是聊天里多出一个「系统」气泡，用户只需要发送者在失败后被唤醒。

本地 Git 标签中，唯一包含 D115 提交 `6ad4c4299` 的正式版本 `v0.5.22` 已关闭通知。正式发行升级无需迁移通知数据。预发布数据沿用通用 FIFO 和冻结输入恢复，已存的公屏回复关系不做回填。

## 1. 规则

1. **只给原发送者处理。** 通知照常落库，只给 A 建一条 `requested_mode='start'` 的投递，进入 A 的 `RUN_INPUT`。A 空闲就开一轮，正忙就排到下一轮，不插话。
2. **公开读取和分叉都排除通知。** 主时间线、排队卡、回复详情、队员的 `rovai thread read`、两个搜索命令和 `rovai thread runs` 的消息预览、同一 Thread 单聊的 `SHARED_THREAD`、会话分叉，以及 `historyHint` 的其他可见消息判断，都以公开可见的消息为准。
3. **执行诊断保留真实来源。** `agent_run.anchor_message_id`、投递记录、ContextManifest 继续指向通知本身。
4. **回复写入时指向原消息。** A 在这一轮里发出的公开消息，如果按现有规则会把通知当作 `reply_to`，就改存通知所回复的原消息。
5. 其他沿用：每条失败投递通知一次，通知自身失败不再通知，按现有队列自然合批。可见消息的序号可以不连续，界面不留空位，也不重新编号。

## 2. 识别条件

统一用 `author_type = 'system' AND author_id = 'delivery-failure'` 识别。通知由 `ActorRef::System { component_id: "delivery-failure" }` 发表，`collaboration.rs:6166` 把它映射成这两个字段。

在 Core 里定义一个 SQL 片段常量，各读取处共用；不用 `tombstoned_at`，也不新建消息权限系统。已有先例：`camp_fork.rs:165` 用同样方式排除 `author_id='approval'`。

## 3. 通知生成

删掉 `collaboration.rs` 里的 `DELIVERY_FAILURE_NOTICE_ENABLED` 守卫，`notify_failed_delivery_sender` 恢复为 D115 R4 的实现。三个触发点、资格条件、正文模板和 `effective_recipient_ids_json = [发送者]` 都不变。

## 4. 回复关系

队员公开消息的 `reply_to` 不是队员自己选的，而是取本轮 Run 的锚点。有两条写入路径：显式发送走 `message_delivery.rs:2203` 的 `load_run_reply_anchor`；没调用 `send` 时，Runtime 自动发表最终输出，走 `runtime.rs:5611` 的 `persist_recipient_free_agent_publication`。batch Run 的锚点是本轮最后一条输入（`delivery_queue.rs:621`），所以通知是本轮最后一条输入时，A 的回复会挂到通知下面。

两条路径共用一个函数解析已选锚点。锚点为通知时，只有通知的原消息属于同一 Thread 且仍可读，才写入原消息 ID。原消息已删除或不可读时，A 仍可发表该回复，`reply_to` 为空。普通锚点沿用各自路径的准入规则。

不在领取时把 Run 锚点直接改成原消息：`context.rs:5054` 要求 batch Run 的锚点必须等于 `RUN_INPUT` 最后一条消息，而且第 3 条规则要保留真实来源。

## 5. 隐藏范围

### 5.1 需要修改

| 位置 | 改法 |
| --- | --- |
| 主时间线读取（`read_model.rs` 的打开、分页、`around`、按 id 读取） | 可见消息列表、消息总数和投递总数（`load_camp_open_counts`）、`message_coverage` 的省略判断、分页，以及 `around` 的下一条可见消息边界，都用同一条件排除通知。按 id 读取时当作不存在。消息变更推送只带 id，渲染端重新读取时自然拿不到，不用另改推送 |
| 排队卡（`read_model.rs:2956` `load_message_deliveries`） | 排除通知的投递。A 正忙时不出现排队卡，真实投递照常排队；渲染端的排队数量来自这份列表，投递总数按上一行同步排除 |
| 回复详情（`read_model/replies.rs:43` `REPLY_CHAIN_SQL`） | 通知行的 `visible` 置为 false。回复数和分页不计入它，遍历照常经过它，后面的正常回复仍能读到。通知行保留在 `identities` 里（`replies.rs:91`），由它触发的 Run 仍能在回复详情里定位 |
| Run 来源展示 | 见 §5.3 |
| 渠道执行面板标题（`channel.rs:1585` 一带对触发消息的 join） | 触发消息是通知时，改用原消息作标题，不把通知正文当标题 |
| 队员历史读取与搜索（`camp_history.rs`：`rovai thread read`，以及共用 `scan_thread_messages` 的 `rovai thread search`、`rovai history search`） | 排除通知，按 `--message-id` 读取时当作不存在 |
| `rovai thread runs` 的消息预览（`camp_history.rs:882` `visible_message_bodies`） | 按实际队首或已领取批次的首条输入选预览。首条为通知时返回 `messagePreview: null`。排队与 Run 的 `messageCount` 均统计实际输入 |
| 公开会话分叉（`camp_fork.rs:158`） | 在选取待复制消息时用同一条件排除通知，再从剩余消息收集历史成员 |
| 单聊 `SHARED_THREAD`（`context.rs:5655` `load_recent_public_messages`、`context.rs:6076` `omitted_public_messages`） | 排除通知，也不计入省略数。公开 batch 本来就不注入 `SHARED_THREAD`（`context.rs:1231`） |
| `historyHint`（`delivery_queue.rs:824` `has_additional_public_messages`） | 排除通知 |
| 队员回复锚点（`message_delivery.rs:2203`、`runtime.rs:5611`） | 见 §4 |

### 5.2 现有行为已满足，只核对

| 位置 | 依据 |
| --- | --- |
| 导航搜索、会话内查找 | `read_model.rs:56` 的 `PUBLIC_SEARCH_MESSAGE` 只收 `user`、`agent`、`external_principal` |
| 侧栏活动排序 | `db_navigation_summary.sql:16` 只用 `user`、`external_principal` 的消息更新活动序号。通知唤醒的那轮执行完成后，照常按执行结果显示未读 |
| 会话导出 | 走主时间线同一套分页接口，随 5.1 第一行一起排除；引用关系由 §4 保证指向原消息 |
| Host Web | 复用桌面组件和同一套 Core 读取接口，纳入验收 |
| Run 在时间线里的位置 | 按领取时的公屏尾部找锚点（`conversation-run-presence.ts:144`），通知不可见时挂在前一条可见消息后面 |

### 5.3 Run 来源展示

`AgentRunView` 的 `inputMessageIds`、`anchorMessageId` 和 `inputPreviews` 的现有键保持真实值，删除确认、回执归属和"输入已删除"判断继续用它们。

Core 在同一处投影（`read_model.rs:3422–3551`）新增只供展示的 `sourceMessageIds`：按 `inputMessageIds`、`anchorMessageId` 的顺序，把通知换成它回复的原消息，去重。`inputSummary` 按 `sourceMessageIds` 的第一条计算；`inputPreviews` 为换上去的原消息补一条预览，原消息已删除时标 `deleted`。

渲染端只改三个展示入口，有 `sourceMessageIds` 时用它，并且不再追加 `anchorMessageId`：

- 时间线执行条的来源引用（`ConversationRunSource.tsx:24`）
- 执行台来源列表 `executionRunInputMessageIds`（`ThreadWorkspace.tsx:7888`）
- 执行标题和摘要 `executionMessageSummary`（`ThreadWorkspace.tsx:7915`）及其上方取首条消息的函数

## 6. 不保证的边界

- 用户看不到 A 为什么被唤醒，只看到原消息的投递失败状态和 A 随后的执行。这正是本次要的效果。
- 可见消息序号会跳过通知占用的号。
- A 用 `rovai thread read --message-id <通知 id>` 回读通知时读不到；通知正文已经在它的 `RUN_INPUT` 里。
- 通知唤醒 A 后用户删除了原消息：A 继续处理这条通知，回复不带引用（§4）。删除确认不会说"A 会停止处理"，因为 A 的实际输入是通知，这与后台的停止规则一致。
- 暂停期间的失败不补发通知。
- 其他队员可通过 `rovai thread runs` 看到 A 的实际执行或排队及输入数量。
- 通知会刷新 `history_activity_at`。`rovai thread list` 和归档列表的最近活动时间可能晚于最后一条可见消息，这个差异可持续到下一条公开消息。

## 7. 测试与验收

Rust 回归复用 Delivery、公开读取、Run 和会话分叉的现有测试夹具。恢复 `6ad4c4299` 中的通知测试，用正常生成的通知覆盖暂停期夹具仍适用的断言，再按[测试退役规则](../../development/testing.md#删除合并或改写测试)收口：

1. 三个触发点照 D115 生成通知，只给 A 入队。A 暂离时保持排队，回到在席后领取一次，`RUN_INPUT` 元素与对照文档逐字一致。
2. 主时间线分页、`around`、按 id 读取都不返回通知；总数和覆盖判断不计通知，可见消息全部加载后不再显示"有更早消息"；回复详情的回复数和分页不计通知，通知之后的正常回复仍能翻到；由通知触发的 Run 仍出现在 `runAnchorMessageIds`。
3. Run 视图：`inputMessageIds`、`anchorMessageId` 保持通知 id；`sourceMessageIds` 换成原消息，同一批里同时有原消息时只保留一条；`inputSummary` 是原消息摘要。
4. 通知是本轮最后一条输入时，A 显式发送和 Runtime 自动发表的消息 `reply_to` 都为原消息；最后一条是用户消息时不变；通知已领取后用户删除原消息，A 两条路径都能发表，`reply_to` 为空。
5. `rovai thread read`、`rovai thread search`、`rovai history search`、单聊 `SHARED_THREAD` 和省略计数、`historyHint` 都排除通知。第三位队员在通知领取前后通过 `rovai thread runs` 读取真实条数。队首或批次首条为通知时预览为空，即使随后还有普通消息。普通消息排在首位时保留其预览。
6. 渠道执行面板标题使用原消息。
7. 会话快照的投递列表和投递总数都不含通知的投递，`coverage.messageDeliveries.complete` 为真。
8. 渲染端单测：三个展示入口使用 `sourceMessageIds`，执行台来源数量不多出通知；删除原消息时的确认不包含正在处理通知的 A。
9. 公开会话分叉保留可见消息。原消息已删、A 已离队且仅通知引用 A 时，副本既不复制该通知，也不增加由它引入的 Left 成员关系。

真实 Runtime 验收（隔离 `userData`）：

- A 派活给 B，B 的 Runtime 配无效 API Key，在执行中失败。通过条件：A 被自动唤醒；桌面和 Host Web 的聊天、回复详情里都没有系统气泡；A 执行条上方的来源引用、执行台来源列表和 A 回复的引用都指向原消息，点击打开原消息；原消息的回复数不包含通知。
- A 正在执行时 B 失败：执行台没有通知的排队卡；A 当前轮结束后开新一轮，来源显示原消息。
- 用显式定向回复核对 C 接收的 `anchorMessageId`，用 Runtime 自动发表的公屏回复核对 `reply_to` 和引用导航。
- 按[通用上下文评测](model-context-change-hidden-delivery-failure-notice.md#通用上下文评测)完成暂停基线和候选的成对评测。

## 8. 实施时同步的文档

[Message Delivery](../../contracts/README.md) v25 定义通知资格、公开可见性、回复锚点和恢复边界。[Camp Open Projection](../../contracts/camp-open-projection-v35.md) 的后继合同记录新增的展示字段及计数。[Thread Runs](../../contracts/thread-runs-v3.md)、[Thread Fork](../../contracts/thread-fork-v1.md) 当前入口指向通知的可见性规则。同步[公开消息失败通知](../../architecture/public-a2a-message-delivery.md#队员消息失败通知)、[D115](decisions.md#v1-72-d115)、[当前理由导航](../../decisions/CURRENT.md)和[版本概览](README.md)。

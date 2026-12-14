---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: proposed
revision: 12
last_updated: 2026-12-11
---

# 跨会话对话 R12

**让一个会话里的队员直接联系另一个会话里的队员，对方在自己的会话上下文里处理，再把回答发回来，用户不用在会话之间复制传话。做法是给 `rovai send` 加 `--thread-id`：消息只发布在目标会话并走现有投递，发送方会话不留记录。收件人不在目标会话时，发送时自动把 TA 拉进来；会话内 `send --to` 非成员也改为同样处理。绑定渠道的会话不参与跨会话对话。给 `rovai member list` 加 `--thread-id`，需要按名字找人时用。不新增对话对象、同步等待或轮次预算。**

- 复用现有消息、投递、调度、Conversation 和 Native Session。所有 Runtime 都通过同一个 `rovai` CLI 调用，任何 Adapter（包括 Antigravity）都不需要改。
- 本提案推翻 2026-11-27 的“跨会话写入废弃、只读，不自动入组”。用户已于 2026-12-10 确认，见 §9；评审通过后记入 `decisions.md`。
- 模型可见内容有变化：新增输入字段、工具参数和结果字段。按[模型上下文变更治理](../../development/model-context-change-governance.md)，逐字段的前后对照见 [模型上下文对照](model-context-change-cross-thread.md)，取得二次确认后才实施。参数名沿用现有 CLI 的 `--thread-id`。

## 0. 场景

会话 A 里的小明在实现一个功能，需要会话 B 中的接口约定。这些约定只存在于 B 中小明的执行上下文里：他读过的文件、当时做的判断。现在用户只能自己去 B 问，再把回答复制回 A。

目标流程：A 的小明直接问 B 的小明；B 的小明接着 B 的上下文回答；回答回到 A，A 的小明继续干活，需要时再追问。

## 1. 现状

| 能力 | 现状 | 位置 |
| --- | --- | --- |
| 找到其他公开会话、读取历史 | 已有。`thread list/search/read` 可以读任意公开会话，不要求调用者是成员 | `team_tool_catalog.rs` 中 `thread.*` 的 description |
| 区分“A 中的小明”和“B 中的小明” | 已有。Conversation 和投递队列都按 `(ThreadId, AgentId)` 区分，各自接续自己的 Native Session | [公开投递架构](../../architecture/public-a2a-message-delivery.md#delivery-first-调度) |
| 目标空闲、运行中或会话未运行时的投递 | 已有。消息先成为 waiting Delivery，由 Scheduler 领取；目标正在运行就排队，结束后再领取；重启后照常继续 | 同上 |
| 发送不阻塞，回复作为新输入到达 | 已有。会话内 Agent 协作就是这样：Core 不捕获 return、不维护 Barrier | [Built-in Tool Runtime](../../architecture/builtin-tool-runtime.md#catalog-与-agent-command) |
| 在事务里加成员，一对一升级为多人 | 已有。`add_camp_member_in_tx`，升级为多人后不再变回 | `collaboration.rs`，[一对一会话](../../architecture/camp-activation-lifecycle.md#一对一会话) |
| 往其他会话发消息并唤醒对方 | **缺**。`send` 只作用于当前会话，非成员目标返回 `message.addressing_invalid`（`not_current_camp_member`） | `message_delivery.rs` 寻址校验 |
| 接收方知道消息来自哪个会话 | **缺**。消息只有发送者，没有来源会话 | — |
| 查看其他会话有哪些成员 | **缺**。`member list` 只列当前会话 | — |
| 两边界面都能看到这次交流 | **缺** | — |

如果 B 里需要的信息已经写在公开消息里，A 的小明现在就能用 `thread read` 读到。本提案要补的是“去问 B 中的那个人”。

## 2. 方案选择

| 方案 | 做法 | 结论 |
| --- | --- | --- |
| **1. 异步投递（采用）** | `send --thread-id B --to X`：消息只发布在 B 并走现有投递；回复用同一个命令发回 A | 复用最多；不会死锁；命令只多一个参数 |
| 2. 同步询问 | 新增 `rovai ask`，阻塞到对方回复 | 不采用。等于以另一种形式恢复已退役的 Gather/Barrier。各 Runtime 对长时间阻塞命令的超时处理不一致；A 等 B、B 又问 A 时会死锁；等待期间一直占着执行资源 |
| 3. 把对方拉进 A | 让 B 的小明成为 A 的成员 | 不可行。在 A 里拿到的是一条新的 Conversation，没有 B 的上下文；同一个身份如果已经在 A 里，也拉不进来 |

## 3. 行为规则

### 3.1 发送

```text
rovai send --thread-id <threadId> [其余参数同会话内 send]
```

- `--thread-id` 是目标会话 ID。它等于当前会话时，按普通发送处理。
- 目标是其他会话时，参数规则和会话内完全一样：没有默认收件人（Agent 发送本来就不走默认队长），`--to` 和行首内联 @ 照常在 B 里寻址；`--public-only`、`--to-user`、正文 `@User`、`--file`、`--steer` 照常（插话见 §3.3）。
- R6 曾要求跨会话必须 `--to`、不能 `--public-only`/`--to-user`。这样还得另外拦截正文 `@User` 产生的用户提醒，规则多一套。R7 去掉这组限制，跨会话和会话内只差 `--steer`；R11 连 `--steer` 也放开，两者参数规则完全一样。

入口（`team_tool.rs` 的 send 处理）在重放判断之后先区分同会话与跨会话。跨会话时跳过现有的渠道话题名单同步（`ensure_topic_roster_members`），它按发送方会话同步群名单，会改动 A 的成员或提前报错；渠道会话由事务内的检查统一拒绝（§3.7）。

Core 在一个事务里、在一个 savepoint 内完成：

1. 校验发送方 Run 和目标会话（§3.6）。
2. 把不在目标会话的 `--to` 收件人加进来（`--public-only` 时不拉人，交给发布器按现有规则返回 `message.public_only_conflict`）。复用 `add_camp_member_in_tx` 内部的加入逻辑，包括代际与版本检查、一对一升级多人；不复用用户命令的 `camp.member.manage` 权限检查，而是由 send 自己授权，且只授权本次显式 `--to` 的收件人。
3. 用现有发布器在目标会话发布。发布器照常校验完整寻址（`--to` 与正文内联 @ 合并），内联 @ 的非成员仍按现有规则拒绝；通过后写一条消息并为每个收件人创建普通 waiting Delivery。

发布器现在假定作者 Run、收件人和回复锚点都在同一个会话，跨会话时按两个会话区分：

- 作者 Run 在发送方会话 A 鉴权（现有检查 `source Run is outside the current Thread` 改为比对 A）；
- 收件人、内联 @ 和附件在目标会话 B 解析；
- 不读回复锚点，`replyTo` 为空（§3.2）；
- `self_target` 只在同会话适用；
- 额外记下来源会话，不写 `agent_run_id`（§4）。

任何一步被拒绝都回滚到 savepoint，沿用 `pending_thread_submission` 的写法（`collaboration.rs`）。这样拉人、一对一升级、升级时发布的排队输入（`thread_pending_input::publish_for_upgrade`）都原样撤销；命令网关对业务拒绝照常提交，只留下拒绝回执。不另写一套“先校验后写入”。升级时排队输入的附件已失效会抛 `PendingInputNeedsRepair`，沿用 `add_camp_member` 外层的处理：回滚后记录可重放的 `camp.pending_inputs_need_repair` 拒绝。拒绝时内存里的消息变更标记可能触发 B 一次空刷新，现有回滚路径也是如此，不处理。

发送方会话不写任何消息。跨会话消息只在目标会话展示：A 发出的提问在 B 里看到，B 发回的回答在 A 里看到；各自的发送动作留在执行详情里。用户 2026-12-11 确认这个取舍。

**消息与 Run、命令回执的关联**。跨会话消息在 B，作者的 Run 和命令回执在 A。Agent 消息必须带来源 Run（A2A 输入的血缘依赖它），这层关联不能去掉。所以对生产代码里所有“消息 ↔ Run”“消息 ↔ 命令回执”的关联做了一次完整排查（`source_agent_run_id`、`source_operation_id`），按用途定规则：

| 用途 | 规则 | 位置 |
| --- | --- | --- |
| Run 的产出：本轮结果发在哪、要不要补发、报告用哪条 | 只看本会话 | 缺发送兜底 `decide_missing_send_recovery`、最终答复去重 `existing_final_message_id`（`runtime.rs`）；定时任务结算的两处兜底查询（`automation.rs`，按任务所属会话） |
| Run 的副作用：是否已经发过消息 | 跨会话发送以 A 里同 Run、同 epoch 的成功回执为准，不要求 B 的消息还在（B 可能已被删除） | `has_current_run_public_send`（`runtime.rs`）：共享 ACP 终态路径的失败摘要和网络中断重试判断 |
| 消息的命令回执 | 在 B 鉴权，按 `origin_camp_id` 到 A 找回执 | 删除单条消息时擦除回执（`message_mutation.rs`） |
| 本轮完成通知 | 只看本会话（触发器按 Run 的会话过滤）。一轮没有用户消息时，以跨会话收到的消息为起点，这样回答回到 A、A 处理完后也会提醒（§6） | `notification_model_schema.sql`；合同和设置文案写明“本会话” |
| B 里展示 A 的 Run 信息 | 不展示 | 作者行模型信息（`read_model/message_model.rs` 要求同会话，保持）；投递列表的 `task_id` 取自来源 Run，跨会话时为空（`read_model.rs`）；回复运行摘要（已按 `r.camp_id` 限定） |
| 文件预览的相对链接 | 只按来源 Run 的工作目录解析；来源 Run 不可用（A 已删除、B 被复制）时按现有“无法打开”处理，不退回 B 的项目目录 | `file_preview_authority.rs` |
| 其余 | 不改 | 发送者身份与会话（`context.rs` 的 LEFT JOIN，A 删除后按作者字段显示）；精确历史读取的“本轮刚写入”特例（已限定会话和 Run）；渠道执行台（渠道会话不参与）；图片列表（按会话）；旧 `message_delivery` 表的 A2A 血缘（新投递不经过）；失败通知去重（按 Delivery ID） |

删除跨会话消息和删除会话内消息规则完全一样：回执照常擦除为 `message.deleted`，之后的同命令重放、“是否已发送”的判断都沿用会话内删除的现状，跨会话只多一步“按 `origin_camp_id` 到 A 找回执”。不为删除另设特例。

所以 A 的小明问完 B 后如果写了最终文字（如“已经去问 B 了，拿到后继续”），照常发布在 A，用户不会看到一段空白；定时任务不会把留在 B 的消息当成报告。

同一会话内，“作者和收件人是同一个 Agent”仍然拒绝；会话不同时允许。所以 A 的小明可以发给 B 的小明。

**跨会话消息在目标会话里不算“自己的消息”**。现有几处按作者 ID 排除“自己写的消息”：历史提示 `historyHint`（`delivery_queue.rs` 的 `has_additional_public_messages`）、公开历史窗口和省略统计（`context.rs`）。B 的小明没有写过 A 的小明发来的消息，按作者排除会让他看不到这些消息，或被误告知已经掌握全部历史。规则统一为：作者是自己**且 `origin_camp_id` 为空**才算自己的消息。提示词不变。

命令幂等沿用现有的 `commandId` 回放：命令回执归 A，消息和投递归 B，同一 `commandId` 重放返回首次存储的消息 ID 和拉人结果。规范回执里记下本次实际加入的 `invitedAgentIds`；重放时名单已包含这些人，只能从回执还原谁是这次加入的。Agent 输出从它投影出逐收件人的 `invited: true`。

**会话内也自动拉人**：不带 `--thread-id` 的普通 `send --to X`，X 不是当前会话成员时，同样在发布事务里先把 X 加进来，再投递；不再返回 `not_current_camp_member`。这样跨会话和会话内只有一条规则，Agent 不用区分。永久移除、离开的情况仍然拒绝；绑定渠道的会话里非成员也仍然拒绝，因为它的名单由外部群同步（§3.7）。

### 3.2 回复关系

跨会话消息没有 `replyTo`。回复父消息只能指向同一会话里的消息，而对方会话里没有这条提问。回答和提问的对应关系靠正文本身，以及来源会话的跳转。

### 3.3 投递

| 目标状态 | 处理 |
| --- | --- |
| 空闲 | Scheduler 领取，新建 Run，接续 B 的 Native Session |
| 正在运行 | 进入 waiting 队列，当前 Run 结束后领取，可以和其他输入合并成一批 |
| 会话还没有运行（App 刚启动、Runtime 还没启动） | 一样是 waiting，由现有的 wake 和 30 秒兜底推进 |
| 领取时 Runtime 配置解析失败 | 沿用现有规则：Delivery 直接结算为失败，不等待、不重试 |
| 新拉进来的成员 | 和用户邀请一样：能读到 B 的公开历史；首次加入没有私有上下文，重新加入可能接续 B 里原来的 Native Session |
| 投递失败 | 见下方 |

**跨会话消息投递失败不发失败通知**。失败记录在 B 的执行记录里（失败的 Run 和 Delivery）；「发送给」脚注只列收件人，不显示失败。A 的发送方不会被通知，只是等不到回答；B 的队列照常处理后续输入，不会卡住。现有失败通知（`notify_failed_delivery_sender`）的查询加一个条件 `origin_camp_id IS NULL`：否则当 A 的小明同时也是 B 的成员时，通知会发在 B 里并唤醒 B 的小明，而那条消息不是他发的。失败通知是给 Agent 的自动补救，界面上本来就隐藏；跨会话第一版不为它改通知的会话、成员判断和正文模板。实际使用中如果发问方常因此空等，再按需补。

**跨会话插话（steer）与会话内一样可用**。R10 曾禁止，理由是会打断 B 的无关工作、`canSteer` 要重新定义。R11 放开，原则是可用性优先，Agent 用错代价也小：

- 要不要插话由发送方按收件人决定，help 已限定为“对方当前的工作，比如对方要的结果”。跨会话首次提问通常不属于这种情况；用错了和会话内用错一样，消息并进对方当前 Run。
- 典型用法是回程：B 的回答正是 A 要的结果。A 还在运行时，回答并进 A 当前的工作，不必等它结束再另起一轮；A 已结束则照常排队。
- 机制不用改：插话路由按投递所在会话找收件人正在运行的 Run（`steer.rs`）；插话输入与普通输入共用同一个投影，带 `fromThread`（`context/input.rs`）。
- 实现只需去掉跨会话 `--steer` 的拒绝；`thread runs` 的 `canSteer` 不再限定同一会话，只排除调用者自己的 Run。跨会话查询时任一端绑定渠道，整张列表的 `canSteer` 都是 false，与发送时的拒绝一致。

### 3.4 多轮与结束

- 不新建“对话”或“话题”对象。A、B 各自的 Conversation 就是关联：A 的小明每次被唤醒，都接着 A 的 Native Session 继续。
- 回复用的是同一个命令：`send --thread-id <fromThread.id> --to <senderId>`。这和现有规则一致：“`--to` 用于唤醒等待你结果的 Agent”。
- 没有人再用 `--to` 唤醒对方，对话就结束了。和会话内 A2A 一样，不加轮次预算或深度限制。
- 已知风险：B 如果只写了最终回答、没有调用 send，回答只会发布在 B，A 不会被唤醒。会话内 A2A 也有同样的风险。真实模型评测（§10）要专门覆盖这一点；不达标时再考虑在 Charter 加一句，而不是让 Core 去捕获返回。
- 已知风险：跨会话来回唤醒不如会话内显眼。第一版不加上限；实际出现后，再按“两个会话之间”加计数。

### 3.5 查询目标会话的成员

```text
rovai member list [--thread-id <threadId>]
```

- 不传 `--thread-id` 时和现在一样。传了就列出目标会话当前的成员、团队角色和默认队长，输出结构不变。
- 可查范围和 `thread read` 一致：任何存续的公开会话都能查，不要求调用者是成员。成员名单在公开历史里本来就看得到，不算扩大暴露范围。
- `member get/update` 不变。它们修改的是全局 Profile，能选谁当目标仍按现有规则受当前会话限制。
- 已知队员 ID 时直接发送，不必先查名单。需要按名字找人时才用 `member list --thread-id`。
- send 结果里被拉进来的收件人带 `invited: true`，这是这次发送改变了名单的回执。它不能说明对方有没有背景：重新加入的队员可能接续原来的上下文。所以首条消息应自带必要背景，不依赖对方读过什么。

### 3.6 权限与拒绝

| 条件 | 结果 |
| --- | --- |
| 发送方是单聊 Run | 拒绝。单聊本来就不允许 send，入口沿用 `single_chat.operation_denied` |
| 发送方或目标会话绑定了渠道 | 拒绝，`message.cross_thread_unavailable`，见 §3.7 |
| 目标会话不存在、已删除、正在删除 | 拒绝，`camp.not_found`。单聊的 ID 是 Conversation ID，不是 Thread ID，也落在这里 |
| 目标会话还是 Pending（未激活） | 拒绝，沿用 `camp.pending_activation_required` |
| 目标会话已归档（任何形态） | 拒绝，沿用 `camp.archived` |
| 收件人被永久移除，或 Presence 为离开 | 拒绝。沿用 `message.addressing_invalid`（`not_current_camp_member`） |
| 收件人不在目标会话但可以加入 | 自动加入后投递（§3.1） |
| 目标会话是一对一，收件人是另一位队员 | 加入后升级为多人，不再变回（见 §9 D2） |

发送方不会因此成为目标会话的成员，也不会被目标会话里的后续消息唤醒。

### 3.7 渠道

**绑定了飞书、Lark 或钉钉的会话不参与跨会话对话**：既不能作为发送方，也不能作为目标。

R2 曾设想渠道会话可以接收、只是不推送。评审指出这样仍会泄露：从群卡打开执行台会显示触发这次运行的消息正文（`channel.rs` 执行台读取）；队员之后在群里的普通回复如果挂在入站消息下面，会自动摘录父消息（`feishu_agent_reply_projection`）。要堵住就得在执行台、最近输出和回复摘录三处都过滤跨会话记录。直接不让渠道会话参与更简单：跨会话记录永远不会出现在渠道会话里，渠道代码一行不改。

会话内 `send --to` 在渠道会话里仍然不自动拉人。这类会话的成员名单是外部群里机器人列表与本机已发布 Bot 的交集，下一条 @ 消息或进出群通知就会重新同步（[Lark](../../architecture/lark-channel.md)、[钉钉](../../architecture/dingtalk-channel.md)），本地拉进来的人会被覆盖。

这两条都在发送事务里对 A、B 两端各查一次“会话是否绑定渠道”。跨会话发送在入口不做 A 的名单同步（§3.1）。

**怎么判断绑定**：`channel_conversation_binding` 里存在 `camp_id = 该会话`、`status = 'active'` 的行。这正是 `enqueue_bound_camp_agent_message`（`channel.rs`）决定 Agent 消息要不要推送时用的查询。实现时把它抽成一个小函数，与现有推送路径共用；判断和发布在同一个事务里，不需要另外处理竞争。

**哪些会话算渠道会话**：

- 只有从渠道发起创建的会话。绑定行在群里选项目、快速对话或私聊开新对话时建立，`camp_id` 一开始为空；之后只有 `create_channel_camp` 会写入 `camp_id`，而它总是新建会话。没有把桌面端已有会话改绑到渠道的路径。
- 绑定被关闭（`status = 'closed'`，例如私聊里开了新对话）的旧会话不再同步名单，按普通会话处理，可以自动拉人。
- 定时任务的飞书、钉钉通知直接发给任务所有者，不经过绑定表。定时任务创建的会话是普通会话。

所以这条限制实际只影响从飞书、Lark、钉钉发起、而且绑定仍然有效的会话，桌面端创建的会话都不受影响。从渠道会话里需要别处的信息时，仍可以用 `thread read` 读取。

## 4. 存储

- `camp_message` 新增一个可空列 `origin_camp_id`（来源会话）。用新的前向迁移添加，已有行为空，不回填。
- 入站消息的投递就是普通的 `camp_message_delivery` 行，表结构不变。
- 跨会话消息的 `source_agent_run_id` 指向发送方会话里的 Run（无外键），`agent_run_id` 为空。所以删除 A 不受 B 里消息的影响；B 里这条消息也没有执行入口，执行详情在 A。
- 对方会话被删除时，记录保留对方 ID。读取和界面显示为“已删除的会话”，不能跳转；往已删除会话回复按 `camp.not_found` 拒绝。
- 复制会话（`camp_fork.rs` 逐列复制）时带上 `origin_camp_id`。
- 撤回、编辑、搜索、引用沿用现有规则。

## 5. 模型可见变化（概要）

以下只列范围。逐字段的前后对照、版本号和兼容策略以 [模型上下文对照](model-context-change-cross-thread.md) 为准。

| 位置 | 变化 |
| --- | --- |
| `RUN_INPUT.messages[]`、`thread.read` 的普通条目 | 跨会话消息带 `fromThread: {id, title}`。`title` 取投影时的当前名称，已删除的会话为 `null`。`thread.search`、`history.search` 不加字段 |
| `send` 入参与 help | 新增 `--thread-id`（`threadId`）；`--to` 说明补一句。措辞见 §5.1 |
| `send` 结果 | 收件人条目新增 `invited: true`，其余不变 |
| `member list` 入参与 description | 新增 `--thread-id` |
| `cli-operations` Skill | 选择表加一行，见 §5.1 |
| Bootstrap / Charter | **不改**。能否只靠 help 和字段让模型完成往返，由 §10 的真实模型评测验证 |

### 5.1 提示词改动（全部）

原则：只写模型在当下做决定需要的信息，放在它当时会读的位置；不加概念解释、不加示例、不改 Charter。逐字措辞以 `model-context-change-cross-thread.md` 为准，草案如下：

| 位置 | 改动 | 草案 |
| --- | --- | --- |
| `send --thread-id` flag help（新增） | 三句 | `Post in another Thread. Ask members there (even yourself) for context beyond public history. To answer a message with fromThread, pass its id and --to the sender.` |
| `send --to` flag help | 加 5 个词 | `Agent recipient to wake; repeat for parallel work. A non-member joins the Thread. Invalid with --public-only.` |
| `member list --thread-id` flag help（新增） | 一句 | `List another Thread's members.` |
| `cli-operations` 选择表 | 加一行 | `Ask a member in another Thread` → `ThreadMessage with --thread-id; the reply returns as a new message` |
| 输入与读取结果 | 只加字段，不加说明 | `fromThread` 字段名本身说明来源 |
| send 的 summary、示例、`references/send.md` | **不改** | — |

“To answer … pass its id” 是让 B 不经提示就回到 A 的唯一一句引导。“Ask members there (even yourself) …” 是 R11 根据实测补的：Claude 在 CT-1 读完 B 的公开历史没找到答案就放弃，或把 B 里的自己当成“忘了的自己”，没有去问（见 [实测](model-context-change-cross-thread.md#实施与验收)）。R12 把 R11 的 “know more than its public history shows” 改成直接建议去问：刚被拉进来或会话重建的收件人，可能确实只知道公开历史。R5 曾写 “They see only this message, not your Thread”，但公开会话允许队员主动 `thread.read`，这句容易被当成权限承诺，R6 删除；首条消息是否自带背景由 CT-1、CT-4 检验。

## 6. 界面

不加入口、面板、按钮或提示文字，只在作者行补上来源。交互稿见本机 `docs/prototypes/cross-thread-20261211/`（Git 忽略）。

- **来源在作者行**：入站消息作者名后显示「来自 ‹会话›」。放在头部，让人先看到来源再读正文；一对一会话里作者可能和本会话唯一的队员是同一个身份，放在底部容易误读。正文下照常显示「发送给 @收件人」，说明本会话里谁被唤醒。
- **会话标记**：外观同正文会话引用（`ref-message-link`），点击直接进入来源会话，不弹预览；走引用预览「打开」同一个打开入口（`activateThread`）。来源会话删除后显示灰色「已删除的会话」，不可点。
- **标记尺寸与对齐**：沿用生产会话标记的结构，放进 10.5px 的作者行时只改三处：图标 1em、紧凑行高、标题用 `overflow: clip`（`hidden` 会把标题抬高约 2px）。作者行按居中对齐，「来自 ‹会话›」与作者名字顶对齐，带来源时作者行不换行。标题最宽沿用会话引用的 `--reference-token-max-inline-size`（18rem），与正文引用一致；行不够宽时继续缩短，超出用省略号，点进去在页头看完整标题。
- 「本轮完成」提醒只统计本会话：A 问完 B、自己这轮结束就会提醒，不等 B 回答。B 的回答到达 A、A 处理完后再提醒一次：一轮里没有用户消息时，以跨会话收到的消息为起点（R10 实测中这一轮不提醒，用户只在“已发出”时收到提醒）。同理，B 回答完跨会话提问后，B 也提醒一次。同一条消息插话给正在运行的 X、排队给空闲的 Y 时，X、Y 各自所在的轮次分别提醒；这和现有插话的轮次规则一样（插话不进入初始输入），不为跨会话改轮次图。设置里的说明由“本次消息引发的全部协作结束后，只提醒一次”改为“本次消息在本会话引发的协作结束后，只提醒一次”，通知合同同步写明。
- 其余沿用：正文下现有的「发送给 @收件人」照常显示本会话里谁被唤醒；拉人后的成员数和一对一升级、升级后旧提问补显示 @ 都是现有规则；未读、执行入口、手机布局不变。投递失败通知在界面上隐藏，没有新增展示。

## 7. 对现有用户的影响

- Agent 不用 `--thread-id` 时，发送、投递、读取的行为基本不变，唯一的变化是：会话内 `--to` 非成员以前会报错，现在会把对方拉进来。用户会看到成员数变化和消息下的「发送给 @队员」，一对一会话也可能因此升级为多人。时间线没有入组卡：入组卡只来自新建队员的回执，和用户把已有队员加入会话时一样。旧消息没有新字段，投影结果不变。
- 数据库迁移只加可空列，不改已有行。
- 一个用户能感知的变化：B 里可能出现来自其他会话的消息，B 的一对一会话可能被拉人升级为多人（§9 D2）。
- 已有的 Native Session 不需要重建。新字段只出现在新的 Run 输入和新的工具结果里。

## 8. 明确不做

同步等待；单聊参与；对话或话题对象；轮次预算；跨会话的 Task、Mission 写入；用户侧的新入口（用户通过现有会话引用指明目标会话，让 Agent 去联系）；按显示名寻址或全局查询队员目录；渠道会话参与跨会话；合批回答逐条对应提问。

## 9. 待定决定

用户 2026-12-10 确认 D1–D3。D4 按 Claude 的建议采用，R3 根据 Codex 评审收窄。

| # | 问题 | 结论 |
| --- | --- | --- |
| D1 | 恢复跨会话写入，推翻 2026-11-27 的“跨会话只读，不自动入组” | 恢复，并自动拉人。只放开 `send`；Task、Mission 仍然只能写当前会话 |
| D2 | 跨会话拉人会让一对一会话升级为多人，且变不回去 | 允许。和“拉人就升级多人”保持一致 |
| D3 | 会话内 `send --to` 非成员时，是否也改为自动拉人 | 允许。跨会话和会话内只有一条规则。代价是 Agent 多了一项“邀请队员”的权限；邀请在界面上可见，不另加审批 |
| D4 | 跨会话消息和渠道会话 | R3 改为：绑定渠道的会话不参与跨会话对话（§3.7）。只靠不推送挡不住执行台和回复摘录的泄露，逐处过滤太复杂。会话内自动拉人也不作用于渠道会话 |

## 10. 验证

### 10.1 确定性测试

- 跨会话发送：只在目标会话写一条消息和投递，发送方会话没有任何新消息；与拉人在同一个事务里提交；消息的 `agent_run_id` 为空。
- 删除 A 后：删除成功，B 里的消息仍带来源，显示为已删除的会话。复制 B 时来源一并复制。
- 会话不同时允许发给同一身份；同一会话内仍然拒绝。
- 自动拉人：跨会话和会话内都覆盖普通加入、重新加入、一对一升级多人；代际冲突时整条发送回滚；`invited` 正确；同时发给新成员 X 和老成员 Y，重放仍只有 X 带 `invited`。
- 部分寻址无效：同时发给可加入的 X 和已离开的 Y，或 `--to` X 且正文内联 @ 一个无效 ID，整条拒绝；成员、会话形态和用户排队的输入都原样保留。
- 渠道会话：作为发送方或目标都被拒绝；从渠道话题 A 发往普通 B 时不触发 A 的名单同步；会话内向非成员发送仍被拒绝，飞书或 Lark 话题里给群名单外的人发送仍先返回现有的 `channel.topic_bot_not_in_roster`。
- 同一身份：A 的小明发给 B 的小红后，B 的小明被唤醒时，普通批次只断言 `historyHint` 和随后的 `thread.read`（批次没有公开历史窗口）；公开历史窗口和省略计数在非批次输入的用例里断言。
- 失败通知：跨会话消息投递失败（包括领取时 Runtime 配置解析失败）时，A、B 两边都没有失败通知，包括 A 的发送方同时是 B 成员的情况；B 的执行记录有失败的 Run 和 Delivery，B 随后能处理下一条输入。会话内失败通知不变。
- §3.6 中每一种拒绝条件；单聊 Run 被拒绝；传入单聊 Conversation ID 返回 `camp.not_found`。
- 跨会话时作者 Run 在 A 鉴权、收件人在 B 解析；不带 `--to`、行首内联 @、`--public-only`、`--to-user`、正文 `@User` 与会话内行为一致；`--public-only --to X` 不拉人、返回 `message.public_only_conflict`。
- 按 Run 查消息：只做了跨会话发送的定时任务 Run 不把 B 的消息当报告，A 没有结果时不报完成；跨会话发出与最终文字相同的正文不抑制 A 的最终发布；跨会话发送后 Run 失败（共享 ACP 终态路径），失败摘要按“已发送”处理且不可自动重试，B 已被删除时也是如此。
- 在 B 删除单条跨会话消息：A 的发送回执被擦除。
- B 的投递列表里跨会话消息没有 `task_id`；B 的作者行没有模型信息。
- 文件预览：A、B 都有 `report.md` 时，B 里的相对链接打开 A 的文件；删除 A 或复制 B 后无法打开，不会打开 B 的同名文件。
- 本轮完成：A 问完 B 后结束这轮即提醒一次，不等 B 的投递；B 的回答到达 A、A 处理完后再提醒一次；B 回答完提问后 B 提醒一次；用户消息与跨会话消息合在同一轮时只提醒一次，以用户消息为起点；回答插话并进 A 原来的 Run 时只提醒一次（原轮次），另起 Run 才再提醒；会话内的现有轮次不变。
- 跨会话插话：B 的收件人正在运行时并进其当前 Run（含同一身份），输入带 `fromThread`；不在运行时照常排队；`thread runs --thread-id B` 的 `canSteer` 与实际可插话一致，A 或 B 绑定渠道时为 false。
- 升级时排队输入附件失效：整条回滚，记录 `camp.pending_inputs_need_repair`，重放返回同一拒绝。
- 跨会话消息的 `replyTo` 恒为空。
- 只做了跨会话发送的 Run，非空最终文字照常发布在本会话（缺发送兜底的查询按会话过滤，见上表）；同时有本会话发送时按现有规则不重复发布。
- 投递：目标空闲、运行中、Runtime 未就绪三种情况，都只走现有的 Scheduler 路径。
- `member list --thread-id`：可查范围、不存在或已删除的会话、不传参数时行为不变。
- 投影：新字段只出现在跨会话消息上；对方会话删除后 `title` 为 `null`；旧消息的投影逐字节不变。

### 10.2 真实模型评测

至少覆盖 Codex、Claude Code、Antigravity，每个场景独立执行：

1. 用户在 A 说“问一下 B 里的小明”。期望 Agent 用 `send --thread-id` 发出，且首条消息自带必要背景；只有不知道 ID 时才查 `member list --thread-id`。
2. B 收到入站消息。期望不经提示就用 `--thread-id <fromThread.id>` 回复，而不是只写最终回答；答案来自 B 的上下文（B 先读过一个随机事实，文件随后移走，新 Session 答不出）。
3. A 收到回答后被唤醒（用户追问前先断言），再追问一次；B 再回答；A 拿到结论后不再唤醒 B（不发确认、感谢之类）。
4. 发给不在 B 的小红（ID 可从 A 的名单查到），小红被拉进 B，只凭首条消息就能回答。

通过标准、冻结的 Case 和预算写进 `model-context-change-cross-thread.md`。场景 2 不达标时，先调整 help 措辞；仍然不达标，再评估在 Charter 加一句。

## 11. 实施顺序

1. §9 已确定，评审通过后记入 `decisions.md`。
2. 写 `model-context-change-cross-thread.md`，交 Codex 评审，取得二次确认。
3. Core：迁移、`send --thread-id`、§3.1 关联表中的各处、savepoint 内拉人与发布、失败通知排除跨会话消息、“自己的消息”判定、渠道排除、`member list --thread-id`、投影。
4. 合同：Send、History、Membership（新增 Agent 发送触发的加入来源）、Transport、Formatter/Profile 版本，以及 Open Projection 中的界面字段。
5. Renderer 按交互稿实现（作者行来源，点击直接进入来源会话）。
6. 真实模型评测，记录新旧对照。

R10 已实现（`ae0b257ed`），R11 在其上改：放开跨会话 `--steer` 与 `canSteer`、`--thread-id` help 换成新措辞、通知触发器的起点规则（分支未发版，并入迁移 245，不另起编号），再按模型上下文对照 R7 重跑 Claude 与 Codex 专项。

R12 的实现要点：迁移 175 安装的通知 SQL 保持原样，245 加列之后只重建 `notification_round_check` 触发器（直接改 175 的 SQL，中间迁移会碰到还不存在的 `origin_camp_id`）；新库和 194 升级库验收，已带 245 回执的 R10 测试库作废。历史读取指南删掉 “Send always uses the authenticated current Thread …” 一句；`canSteer` 写进 Thread Runs v4（增量合同，只改这一条）；CT-3 脚本允许回答并进原 Run。

## 12. 评审处理

### R2 → R3（Codex，2026-12-11）

| 意见 | 处理 |
| --- | --- |
| 投递失败时 A 收不到通知 | 采纳。失败通知改发到来源会话（§3.3） |
| 渠道会话即使不推送，执行台和回复摘录仍会露出跨会话正文；建议三处过滤 | 问题采纳，做法改为渠道会话不参与跨会话（§3.7），不改渠道读取路径 |
| 合批后回答挂错提问；建议有歧义时留空，或加按 messageId 回复 | R5 起跨会话消息不设 `replyTo`，问题不再存在（§3.2） |
| 部分收件人无效时，一对一可能已被升级 | 采纳。先校验全部收件人再写；send 只授权本次显式 `--to` 的加入（§3.1） |
| 已知 ID 直接发；`invitedAgentIds` 只是回执；重新加入可能有旧上下文 | 采纳（§3.3、§3.5、§10.2），并把“首条消息自带背景”写进 `--thread-id` 的 help，不另加教学 |

### R3 → R4（2026-12-11，写模型上下文对照时）

- 参数名由 `--thread` 改为 `--thread-id`，与 `thread read`、`thread runs` 一致。
- `thread.search`、`history.search` 不加跨会话字段，命中后用 `thread.read` 查看。
- Agent 看到的 send 输出用逐收件人的 `invited: true`，不单列 `invitedAgentIds`。

### R4 → R5（2026-12-11，用户看交互稿后）

- 跨会话消息只在目标会话展示，发送方会话不再写出站记录。随之去掉：配对存储（三列改为一列 `origin_camp_id`）、`toThread` 字段、跨会话 `replyTo` 规则、去向脚注。
- 失败通知改在来源会话发出，不设回复父消息，正文补上目标会话。
- 跨会话发送不抑制本会话的缺发送兜底，最终文字照常发布在发送方会话。
- 来源标记点击直接进入来源会话，不弹预览；标题最宽改回会话引用的 18rem（原写 240px，与正文引用不一致）。

### R5 → R6（Codex 评审，2026-12-11）

| 意见 | 处理 |
| --- | --- |
| 只做跨会话发送时，缺发送兜底仍判为“已发送”，A 的最终文字被吞 | 采纳。兜底查询加本会话 `camp_id` 条件（§3.1） |
| B 里的消息带 A 的 `agent_run_id` 外键，删除 A 会失败；复制会话漏列 | 采纳。跨会话消息 `agent_run_id` 留空，复制带上 `origin_camp_id`（§3.1、§4） |
| 内联 @ 无效时已拉人、升级并发布了排队输入 | 采纳。完整寻址先校验，整体放进 savepoint，拒绝时回滚（§3.1）；入组卡说明改正（§7） |
| 渠道话题 A 发往 B 时，入口先按 A 同步群名单 | 采纳。跨会话跳过入口名单同步，事务内检查 A、B 两端（§3.1、§3.7） |
| 同一身份在 B 里得到错误的 `historyHint` | 采纳，并扩大到公开历史窗口和省略统计：带来源的消息不算自己的消息（§3.1） |
| CLI 不知道当前会话；错误码沿用 `message.addressing_invalid`、`single_chat.operation_denied` | 采纳。互斥校验移到 Core；新错误码改为 `message.cross_thread_unavailable`，只用于目标单聊和渠道会话（§3.6） |
| help 里 “They see only this message” 像权限承诺；`fromThread` 键序无需断言 | 采纳，两处都删 |
| 投递表缺“领取时配置失败”；失败通知去重 | 采纳（§3.3） |
| CT-2 新 Session 也能答对、CT-3 用户追问掩盖未唤醒、CT-4 在猜人名 | 采纳（§10.2，冻结条件见模型上下文对照） |

### R6 整体复查（2026-12-11，回复 Codex 前）

- 外键来自现有列 `camp_message.agent_run_id`：普通发布把同一个 Run ID 同时写进它和 `source_agent_run_id`，读取只用后者。跨会话第一次出现“作者的 Run 不在本会话”，所以只需不写这一列，不是方案引入的结构。
- 删掉三处不必要的设计：
  - “先校验完整寻址”单独一步：savepoint 加现有发布器的校验已经覆盖，不再另写。
  - 跨会话失败通知改发来源会话：连同新正文模板、成员判断改动一起删掉，只给现有查询加 `origin_camp_id IS NULL`。失败在 B 的脚注上可见。
  - send 输出的 `threadId` 和规范结果的 `invitedAgentIds`：前者是调用方自己传的，后者界面不用。只保留逐收件人的 `invited: true`。

### R6 → R7（Codex 复核，2026-12-11）

| 意见 | 处理 |
| --- | --- |
| 发布器拿 B 校验 A 的 Run、读回复锚点、`self_target` 会挡住有效发送；正文 `@User` 绕过“不提醒用户” | 采纳前半：写明 Run 在 A 鉴权、收件人在 B 解析、不读锚点、自投拒绝只用于同会话（§3.1）。后半改为去掉限制：跨会话参数规则和会话内一样，只禁 `--steer`，不再需要拦截 `@User` |
| 升级时附件失效的异常需转成可重放拒绝；拒绝后 B 有一次空刷新 | 前者采纳（§3.1）。后者不处理：现有 savepoint 回滚路径同样如此，只是多一次刷新 |
| 「发送给」脚注不显示执行失败 | 采纳，改为从 B 的执行记录查看（§3.3、§10.1） |
| 重放无法还原谁是这次加入的 | 采纳。规范回执记 `invitedAgentIds`，Agent 输出投影为逐人 `invited`（§3.1） |
| 删掉“目标是单聊”分支；渠道话题名单外仍先报 `channel.topic_bot_not_in_roster` | 采纳（§3.6、§10.1） |
| “自己的消息”按批次和非批次拆开验收 | 采纳（§10.1） |

### R7 → R8（Codex 复核，2026-12-11）

| 意见 | 处理 |
| --- | --- |
| 定时任务结算按 Run 取最大序号，可能把 B 的消息当报告 | 采纳。并按同一问题把所有按 Run 查消息的位置列全，分“产出只看本会话 / 副作用含跨会话”两类（§3.1），另补了最终答复去重一处 |
| `--public-only --to X` 先拉人，报错原因不对 | 采纳，`--public-only` 时不拉人（§3.1） |
| ACP 失败摘要漏算 B 里已提交的消息 | 采纳，归入“副作用”一类（§3.1） |
| “不带 `--to` 不唤醒”不准确；旧拒绝清单；CT-1 漏验投递 | 采纳（§3.1、§10.1，CT-1 见模型上下文对照） |

### R8 → R9（Codex 复核，2026-12-11）

问题集中在“消息在 B、Run 和回执在 A”。Agent 消息必须带来源 Run，这层关联去不掉，所以不再逐条补，而是对 `source_agent_run_id`、`source_operation_id` 的全部生产用法做了一次排查，§3.1 的表扩成完整清单。

| 意见 | 处理 |
| --- | --- |
| 在 B 删除单条消息漏擦 A 的回执 | 采纳，按 `origin_camp_id` 找回执 |
| B 整个删除后副作用判断漏报 | 采纳，跨会话以 A 的成功回执为准；验收限定共享 ACP 终态路径 |
| 本轮完成通知不等 B | 采纳“只看本会话”（代码已如此），合同和设置文案写明 |
| 文件预览在来源不可用时打开 B 的同名文件 | 采纳，不退回 B 的项目目录 |
| B 的作者行缺模型信息，建议按来源会话校验 | 不采纳。B 里不展示 A 的 Run 信息，与“B 里没有执行入口”一致，保持现状 |
| （排查新增）B 的投递列表从 A 的 Run 取 `task_id` | 跨会话时为空 |

### R9 → R10（Codex 复核，2026-12-11）

| 意见 | 处理 |
| --- | --- |
| B 里删除跨会话消息后，A 的回执被擦除：同命令重放报 `output_contract_mismatch`；共享 ACP 失败时被当作未发送 | 不另设规则。会话内删除消息后，重放和“是否已发送”的判断本来就是这样（`erase_deleted_message_receipt`、`has_current_run_public_send` 要求消息未删除），跨会话与之保持一致。若要改，应作为会话内删除的独立问题处理 |

评审到此结束。§3.1 关联表经复核没有其他遗漏，后续边界留给实现阶段的测试。

### R10 → R11（实现后复查与实测，2026-12-11）

| 问题 | 处理 |
| --- | --- |
| Claude CT-1 为 1/3：看过 `send --help`（含 `--thread-id`），但读完 B 的公开历史没找到就放弃，或认为 B 里的自己“已经忘了” | `--thread-id` help 补一句 “Members there, you included, know more than its public history shows.”（§5.1） |
| 跨会话禁 `--steer` 的两条理由不成立：插话由发送方判断，用错代价与会话内相同；路由和投影本来就按投递所在会话工作 | 放开，help 删掉 “Not with --steer.”，去掉对应错误（§3.3） |
| 回答回到 A、A 处理完时没有「本轮完成」提醒：那一轮没有用户消息，找不到起点。用户只在 A “已发出”时收到提醒 | 没有用户消息时以跨会话消息为起点（§3.1 表、§6） |
| 来源会话被归档后点击走归档兜底报错 | 不改，与“归档会话不可打开”一致 |

### R11 → R12（Codex 复核，2026-12-11）

| 意见 | 处理 |
| --- | --- |
| help 的 “know more” 说过头：刚加入或会话重建时，收件人可能只知道公开历史 | 采纳 Codex 措辞，改成直接建议去问（§5.1） |
| 历史读取指南末句 “Send always uses the authenticated current Thread and accepts no caller-supplied Thread ID.” 与新 help 相反 | 采纳，删除这句 |
| `thread.runs` 被写成不变，但 v3 明定只限当前会话 | 采纳，Thread Runs v4 增量合同只改 `canSteer` 一句 |
| `fromThread.title` 冻结时点 | 采纳，一句写清：送达模型时的名称（模型上下文对照） |
| 一条消息插话给 X、排队给 Y 时两轮各提醒，建议把插话经 Delivery 接进轮次图 | 不采纳接图：会话内插话本来就是这样，改图会动现有轮次；记为预期（§6）。回答并进 A 原 Run 时只提醒一次，现有规则已满足，补测试 |
| 任一端绑定渠道时 `canSteer` 误报 true | 采纳，跨会话查询按两端绑定判断一次（§3.3） |
| CT-3 脚本会把并进原 Run 的回答判失败 | 采纳，脚本排除已核验的提问，接受原 Run 或新 Run |
| 迁移 245 直接改 175 的 SQL 会让中间迁移失败 | 采纳，245 加列后只重建触发器（§11） |

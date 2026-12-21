---
document_type: implementation-plan
version: v1.72
authority: version-implementation-and-acceptance
status: in_progress
revision: 2
proposal_revision: 6
review_baseline: e4f0d1ec9a0e65201b647c333f3c8b33461360f2
last_updated: 2026-12-21
---

# 飞书与 Lark 群成员申请实施方案

**R6 已通过本地验证，群成员申请默认关闭。** 真实租户和正式模型评测仍待验收。

[Core](../../../crates/rovai-core/src/channel.rs) 的 `GROUP_GUESTS_ENABLED` 同时控制飞书和 Lark。关闭期间，只有 Owner 的新消息可以进入会话。停止处理仍在聚合的群成员消息、申请卡投递和审批点击，保留历史授权和消息。已经通过授权并进入队列的请求按原流程完成。进行[真机验证](#真机验证清单)时，在隔离构建中将该常量设为 `true` 并重新构建 Core。

开启后，在 Owner 已绑定项目或快速对话的群中，Owner 可以逐人允许同租户群成员 @队员。授权、申请和拒绝冷却由全群共享。每条消息仍只发往它到达时的原会话。申请人不获得 Owner 的控制能力。模型输入及用户确认见[群成员模型身份 R2](model-context-change-channel-group-guests.md#二次确认)。

评审稿为 `rovai-ai-channel-guests-proposal` 工作区的 `docs/versions/v1.72/channel-group-guests-proposal.md`，基线 `854d0d0a3`，R6 文件 SHA-256 为 `cb87d14d3b2d779c146b6054b5ac878a6613c756c691b1475554aa2bee9c3835`。发卡位置按 §3.1，迁移按 §6.2，交互按 §13。下文列出与当前代码的衔接方式，不依赖本机交互稿或另一工作区才能实施。

## 1. 群内操作

普通群直接在群内发卡，话题群在首条申请消息所在话题发卡。沿用项目卡位置，不引用首条消息。蓝色标题「群成员申请」，正文只有一行。

> @Owner @申请人 想在本群使用队员。

只有「允许」「拒绝」两个等宽按钮。允许为主按钮，手机沿用 Card 2.0 窄屏排列。不加说明、计数或二次弹窗。非 Owner 点击只返回私有「无权限」提示。追加消息、清除某个话题、重启或换绑均不改变原卡位置和发卡 Bot。

| 事件 | 同一写事务内的结果 | 卡片反馈 |
| --- | --- | --- |
| 首次有效 @ | 新建 pending，暂存第一条消息，排一条 send | 群内或原话题发一张卡 |
| 同一人再次有效 @ | 有效期内按顺序追加到同一申请，保留创建时间和卡片版本 | 不再发卡 |
| Owner 允许 | pending → approved，依次把可用项移交原绑定准入，清空暂存，排撤回 | 「已允许，正在处理消息」 |
| Owner 拒绝 | pending → denied，清空暂存，记录拒绝时间，排更新 | 「已拒绝」，原卡只读，灰色标题，正文「@申请人 未获允许在本群使用队员。」 |
| 创建满 24 小时 | 仅 pending → expired，清空暂存，无冷却 | 未点击不更新。Owner 点已过期的原卡才提示并原位更新为「申请已失效」，去掉按钮 |
| 面板移除 | 精确匹配当前 approved 行并改为 removed | 全群名单刷新，下次有效 @ 重新申请，已排队或执行的工作继续 |

已允许的人可请求该群所有已绑定话题的全部队员，包括以后新绑定、换绑的会话。授权持续到移除。申请后离群不取消已暂存的请求。队员沿用现有 Runtime、文件和工具权限，可能读取项目外文件和其他公开会话，公开回复和附件全群可见。项目选择、私聊 `/new`、停止执行、最近输出、Pi 问答和执行审批仍只认 Owner。私聊、钉钉及跨会话发信边界不变。

## 2. 入站与身份

1. [Main Host](../../../apps/desktop/src/main/channel-settings.ts) 保留回声、未知 Bot、普通群 thread、群内控制命令等停止条件。区分已验证 Owner、已确定非 Owner、身份无法验证。Owner 沿原路径。身份冲突或无法验证时停止。非 Owner 私聊保留节流提示。
2. 群成员必须明确 @ 已发布的受管 Bot。按 provider、租户、群和准确话题匹配已有 active 绑定，检查已冻结租户、发送者的 `union_id` 与接收 App 的 `open_id`。无绑定、仅有项目选择卡、租户不符、缺身份或目标均静默停止。父群其他话题的绑定不能替代当前话题。归档和删除中的会话拒绝新输入。
3. [Core](../../../crates/rovai-core/src/channel.rs) 从请求名确定 Host，复核以上事实。飞书和 Lark 使用各自的 Owner 身份表。通过核验后，在计算 observation 摘要前以 `(provider, tenant_key, union_id)` 查找或创建 `external_principal`，新主体用不透明内部 ID 和占位名「群成员」。按接收 App 保存 `open_id` 映射，冲突拒绝。普通入站不能用占位名覆盖已读姓名。多 Bot 共同使用一个 Principal 和聚合。
4. 复用原有群名单过滤、聚合完成条件和精确绑定检查。Bot 在群检查与读取成员姓名是两件事。待审批分流发生在 finalize 得到最终目标、正文和 acknowledgement App 之后，普通请求创建之前。暂存不创建 ThreadMessage、队员 Delivery、Run 或附件下载，不占用绑定的准入队列。Owner 和已获授权的人继续正常准入。

## 3. 单表和事务

仅新增 `channel_guest_request`。每次新申请使用新 ID。按 `(provider, tenant_key, chat_id, principal_id)` 建条件唯一索引，限定 `state IN ('pending', 'approved')`。一条 approved 就是该人的群授权。终态行保留用于原卡识别，移除不删除历史行。状态机、幂等和群范围由 Core 的写事务维护。

- 入站先查 approved，再查同一人同一群最近一次 denied 的 `updated_at`。拒绝后未满 24 小时，聚合记失败，静默结束。卡片重试、旧按钮及姓名变化都不能重置该时间。满 24 小时即允许重新申请。
- 对 pending 以 `created_at` 计算 24 小时，统一用 UTC 时刻比较。到期先转 expired 并释放唯一索引，再建新申请。追加、移除某话题的暂存项不轮换 nonce、卡片 version 或延期。创建或追加、标记 aggregate 为 finalized 和首次排卡原子提交。重复 finalize 依赖聚合终态去重。
- `held_json` 是有序数组。每项包含 `aggregateId`、`channelBindingId`、`ackAppId`、`structuredContent`、`addressedAgentIds`、`createdAt`。后者取聚合首次观察时间，按该时间、聚合 ID 排序，以免多 Bot 聚合先后完成时打乱到达顺序。过滤保留相对顺序。仅 pending 可有内容，清除最后一个话题后允许 pending 持有 `[]`。没有暂存项时批准仍建立群授权。其余状态一律写 `[]`。
- 提升时按冻结的绑定 ID 查原 active 绑定，不追随换绑。逐项跳过关闭、缺失、归档、删除中的会话，其他话题照常处理。按原目标和正文创建普通请求，不从旧聚合重算被过滤的队员。附件仍由[原聚合的资源描述](../../contracts/channel-message-bridge-v1.md#inbound-attachments)和普通队列负责。已离群的目标 Bot、附件失败和同绑定排队沿用统一准入。数据库错误回滚整笔操作，不能只放行其中几条又留下原申请。
- 拒绝、失效、冷却丢弃和按绑定清理均不改写聚合原文。申请内的副本按上述规则清理，传输聚合的正文及附件描述按现有七天保留规则回收。空闲不专门唤醒，实际回收可能延后。现有聚合回收 SQL 无需增加暂存外键或扫描 JSON。

## 4. 卡片投递与回调

### 迁移和路由

[迁移 247](../../../crates/rovai-core/src/db_channel_native.rs) 将投影版本从 196 升到 197，重建 [channel_delivery](../../../crates/rovai-core/src/db_schema.sql)，不加列。更新种类 CHECK 和关联对象 CHECK。种类列表和 `channel_binding_id` 分支都加入 `guest_request`，普通 `request_id` 分支限定 `delivery_kind NOT IN ('project_selection', 'guest_request')`。保留原行、索引、触发器和互斥约束，校验外键、新库同构和失败回滚。

申请卡只填首条消息的 `channel_binding_id`，不填普通请求、项目选择、执行台或来源消息关联。申请 ID 放在私有 payload 的 `requestId`。操作为 `send`、`update` 或 `recall`，沿用项目卡的展示修订和投递去重机制。按申请 ID、展示修订与操作去重。每份申请只接受原 send 结算的卡片 ID。申请表的 version 表示卡片操作资格，不能因追加消息而使唯一一张卡失效。

若首条消息的 acknowledgement App 是实际收件目标，优先用它。否则按稳定目标顺序选择首个实际收件且有申请人映射的 Bot。建申请时固定发卡 App 和位置。每条暂存项仍保留自身准入用的 `ackAppId`。

投递凭首条消息的绑定定位渠道和会话。[发卡模块](../../../apps/desktop/src/main/feishu-guest-card.ts)负责核对发卡身份、读取姓名和构造卡片。

- 发送时由 Core 提供该 App 下的申请人和 Owner 身份。Owner 尚未在该 App 发言时可能只有摘要。沿用[发布器](../../../apps/desktop/src/main/feishu-member-bot-provisioner.ts)读取该 App 的创建者 ID，与冻结摘要核对后使用。身份不可核验时不得冒用另一 App 的 ID 或让群成员代替 Owner。
- 只有 Main 执行申请卡 send 时，按发卡 App 的 `open_id` 分页读成员，找到即停。读取失败或未找到用「群成员」，照常发卡。重试可重读。收消息、点击、更新、撤回均不读取，Main 不缓存，Core 不记「是否读过」。结算命令增加可选姓名，仅接受匹配 Host、申请、App 和当前发送尝试的结果。发卡成功时一并保存权威卡片 ID 和主体显示名。旧尝试和失效申请的迟到结果不能覆盖新姓名。
- 现有领取结果的 `updateMessageId` 和 `recipientOpenId` 不会为新种类自动赋值。更新或撤回时由 Core 从原卡成功发送记录取出外部卡片 ID，放入受信投递 payload。Main 按操作直接处理，不能用普通群消息或话题根代替目标卡。以上原始身份和卡片 ID 仅在渠道边界内使用。

### 状态与时序

先验证 Host、发卡 App、同群申请 ID、Owner 操作人、已成功发送的权威卡片 ID、nonce 和原卡版本。点击早于发卡结算时不放行，允许结算后重新点击。以原卡指向的申请行和状态做条件更新，不能只查这个人的最新申请。

- pending 且未到期才可批准或拒绝。Owner 对已处理的原卡再次操作时提示「申请已处理」。到期的 pending 和已由 tick 清理的 expired 都可对原卡幂等提示失效、排只读更新。approved、denied、removed 的旧卡一律不改状态和时间。双击、迟到结果、重复投递均不能重开申请。
- 在[渠道 tick](../../../crates/rovai-core/src/channel.rs) 内，**先让到期申请失效，再领取投递**。终止过期申请尚未发出的 send，保留已发卡凭据和终态 update、recall。发送途中到期的成功回执可登记外部卡片 ID，以便点击时校验，不能恢复按钮权限或主动更新。未到期发送失败沿用现有退避。仅有未决申请不维持 watchdog。
- tick 之外，新消息追加前、处理按钮时也检查到期时间。已过期但无人点击的卡片可以继续显示按钮。审批结果以数据库为准，撤回或更新失败不回滚授权、延长冷却或再次执行原消息。

## 5. 归档、删除与换绑

[归档与恢复](../../../crates/rovai-core/src/thread_archive.rs)已调用 `stop_pending_inbound`。在该函数中按精确绑定筛除同群每份 pending 的对应数组项。单条和项目批量归档共用逻辑。恢复不会重新加入旧项。

[永久删除](../../contracts/camp-permanent-deletion-v4.md)有两个事务。本次在删除受理和物理清理两个阶段分别接入。

1. [删除受理](../../../crates/rovai-core/src/camp_deletion.rs)在首次写删除标记的同一事务停止该绑定的未发布输入，复用上述清理，区分删除和归档原因。此后新的观察、提升和发布均遵守删除标记。不能等到后台物理删除才筛除暂存。
2. 后台 `commit_business_delete` 在[删除业务聚合](../../../crates/rovai-core/src/collaboration.rs)的消息、Run 和 Thread 前，清除该绑定的普通投递、渠道请求及已解决的项目选择关联。**保留原绑定行**，置 `status='closed'`、`closed_at`、`camp_id=NULL`，保留原会话及代次。物理删除绑定会级联删除申请卡。关闭后只借它定位原卡，不再准入消息。后续绑定使用新代次。

例：话题 A 首发，随后 B 追加，删除 A 后 B 仍能通过同一张卡获准。卡片更新和撤回仍去 A 的原位置。A 的旧消息不能进入新绑定。若批准先提交，沿用已入队消息的归档或删除流程。

## 6. 投影和验收

[模型对照 R2](model-context-change-channel-group-guests.md)定义作者字段、证据、恢复及评测。Core、界面与工具按已保存的作者识别群成员，移除授权不改历史。桌面、托管 Web 和手机共用队员面板，按群列出 approved，空时隐藏。每行菜单只有「移除」，由用户身份按当前会话导出的群和精确申请 ID 操作。旧窗口不能删除新授权。同群各话题同步刷新。

群成员消息在左侧，显示中性首字头像、姓名和左对齐操作行。Owner 仍在右侧显示「你」。导出、引用、执行台按真实作者显示。

发信时 `mentionPrincipal` 仍只指 Owner。新增的 `guestRecipients` 数组只收集本 Run 直接输入的群成员，按首次出现顺序依 Principal 去重。每项为 `{ displayName: string, openId: string | null }`。没有群成员时省略该字段，转派不继承。显示顺序为队员、显式提醒的 Owner、提问人。用回复 App 下的 `openId`，缺失时转义 `displayName` 后按文本显示。旧投递缺字段时原样重放。

| 范围 | 实施后的关键断言 |
| --- | --- |
| 准入 | 双 Bot 同消息只追加一次。首选 App 未收件时切换。非同租户、身份冲突、无绑定、未提及不建申请。Owner 不受暂存阻塞 |
| 群与期限 | A、B 一卡，C 已绑定即可使用。第 23 小时拒绝，第 25 小时点旧卡，跨话题冷却仍到第 47 小时结束。到期新申请不受旧卡影响。移除后重申请，旧窗口移除无效 |
| 删除和恢复 | A 归档再恢复、删除受理与批准竞争、删 A 再换绑、清空全部暂存、离线 25 小时重启、过期后点击、迟到发送成功、七天回收与外键检查 |
| 升级和投递 | 已发布库原行、索引、约束和回滚。错误关联拒绝。关闭绑定后仍可领取、结算和更新原卡。附件批准前不下载，批准后按原目标及队列处理 |
| 界面和租户 | 取名分页、缺名与重试，混合提问人、同名、跨 App、转派和 Owner 提醒。按[隔离 UI 验收](../../development/ui-acceptance.md#独立-ui-验收)验证桌面和手机。飞书双账号实测，Lark 按[独立资格](../../contracts/lark-channel-v1.md#8-能力-gate)取证 |

已同步[基础不变量](../../architecture/foundational-invariants.md)、[飞书](../../architecture/feishu-channel.md)与 [Lark](../../architecture/lark-channel.md) 架构、渠道准入和存储合同、[Host 名单查询](../../contracts/channel-host-maintenance-v7.md)、[消息桥](../../contracts/channel-message-bridge-v2.md)及模型合同。更新[卡片](../../ui/components/channel-cards.md)、[会话消息](../../ui/components/conversation-messages.md)、[队员面板](../../ui/components/conversation-workspace.md#thread-队员管理)、[版本决定](decisions.md)和相关索引。

## PR 说明

除 R6 的按群授权外，合并时需要说明两项会影响已有会话的行为。

- **永久删除已绑定会话。** 主线会受理删除，但现存的渠道绑定可导致后台删除事务回滚。现在受理时先停止该绑定未发布的输入，业务删除事务清掉普通渠道请求、投递和已解决的项目选择关联，关闭绑定并置空 `camp_id`。保留绑定代次和原申请卡路由，以便处理同群其他话题的申请。重新绑定时创建新代次。该清理也适用于没有群申请的渠道会话。
- **回复卡显式提醒 Owner。** 飞书与 Lark 的 `agent_output` 统一按发信 App 所属账号查 Owner。即使群成员发起请求，正文中的「@你」也只提醒 Owner。经绑定直接发出的群回复可能没有关联的渠道请求，之前此时只显示字面 `@Owner`。现在若发送 App 有 Owner 的 `open_id`，会真正 @ 到 Owner。缺少映射仍显示字面 `@Owner`。没有显式提醒时不会因此增加 Owner 通知。提问人的提醒另行计算，钉钉保持原行为。

### 主线删除复现

2026-12-14 核对本地 `main`、`origin/main` 和远端 `refs/heads/main`，均为 `854d0d0a34426b101520e69291250eaa0c9306a0`。临时解包该提交，只在 [camp_deletion.rs 的既有测试](../../../crates/rovai-core/src/camp_deletion.rs)加入对照输入与失败断言，生产代码和 Schema 保持主线版本。两组均启用 SQLite 外键，各自新建隔离的快速对话，均无渠道请求或投递。绑定组额外插入飞书话题与一行活动绑定。

| 数据库 | 删除受理与准备 | `commit_business_delete` 结果 |
| --- | --- | --- |
| 主线，未绑定 | 成功 | 删除成功 |
| 主线，已绑定 | 成功 | SQLite 扩展错误码 787，`FOREIGN KEY constraint failed`。删除标记和 active 绑定仍在，未产生 `camp.deleted` |
| 主线，仅在上述测试库关闭绑定并清空 `camp_id` | 复用原操作与清理记录 | 重试成功 |
| R6 工作树，未绑定及已绑定 | 均成功 | 会话均已删除，绑定组留下关闭且脱离会话的原代次，外键检查无异常。重放和重复删除均返回原操作 ID |

在工作树复跑 `cargo test --locked -p rovai-core --lib -- accepted_receipt_and_operation_survive_the_camp_aggregate`。该测试覆盖受理、准备交接和业务提交。另用 `group_guest_requires_one_authoritative_card_and_keeps_each_topic_binding` 验证有实际请求与跨话题申请时的清理、提醒和卡片路由。

### 真机验证清单

以下项目在飞书和 Lark 各自使用隔离实例、指定测试群、Owner 和第二个同租户账号执行。两端均未进行真实租户验证。证据遵守[脱敏规则](lark-tenant-qualification.md#证据安全规则)，只保留必要截图和判断结果。

| 操作 | 需要核对的结果 | 飞书 | Lark |
| --- | --- | --- | --- |
| 申请人在已绑定普通群 @ 队员，Owner 允许 | 申请卡原生 @Owner 和 @申请人，两个姓名在客户端正确显示。会话消息和名单中显示从成员列表读到的姓名 | 未验证 | 未验证 |
| 申请人在已绑定话题 A、B 分别 @ 队员 | A 内仅一张卡，B 不另发。批准后消息各自回到原话题 | 未验证 | 未验证 |
| 非 Owner 点击，Owner 点击，再点已处理的原卡 | 依次核对无权限、允许或拒绝结果及「申请已处理」。在 Main 诊断 `[feishu.bot.guest_request.callback]` 或 `[lark.bot.guest_request.callback]` 记录 `hasOperatorUnionId` 的实际布尔值。缺该字段仍须校验发卡 App 的 Owner 身份 | 未验证 | 未验证 |
| 跨 Bot 回复，另发没有入站请求且显式提醒 Owner 的群回复 | 提问人与 Owner 分别按发信 App 的映射提醒。缺映射时退回文本。跨 App 使用 union_id 的客户端能力待实测 | 未验证 | 未验证 |
| 从另一话题移除后重新申请并拒绝 | 移除对全群生效，拒绝后 24 小时内两话题均静默 | 未验证 | 未验证 |

## 本地实施与验证

本次工作位于 `rovai/channel-group-guests`，版本决定见 [D132](decisions.md#v1-72-d132)。[Core](../../../crates/rovai-core/src/channel/guests.rs)负责身份、群级申请、原卡校验、暂存提升和移除。Main 在发送申请卡时读取姓名，点击只提交受信事件中的操作人和卡片 ID。界面通过 `channelGuests` 显示当前名单，通过每条消息的 `channelMember` 显示历史作者。

按 [Rust 测试准入规则](../../development/testing.md#rust-测试准入与退役门槛)，群申请有独立于项目选择的持久状态和跨话题事务，新增一个隔离数据库用例 `group_guest_requires_one_authoritative_card_and_keeps_each_topic_binding`。既有迁移、作者、历史查询、输出投影和重放测试在原用例扩展。

### 与 v0.5.25 一起验证

2026-12-16 同步主线 `7e668e324`，保留选文批注使用的迁移 246 及公开 51、非批次 52。[群成员输入](model-context-change-channel-group-guests.md#工作树验证)顺延为公开 53、非批次 54。迁移 247 在 196 上执行，失败时原批注约束和版本记录保持。用既有迁移测试核对单条 246 回执、失败回滚与新库同构。用 `claimed_legacy_batch_keeps_its_format_after_context_upgrades` 核对升级前领取的带批注消息，首次执行仍按 51 生成，原始提及、正文、批注和重放摘要保持。

本次 `pnpm test:rust:pr` 通过 261 项。下方 Rust 定向命令增加 `message_quote::` 后通过 103 项。Vitest 通过 3597 项，跳过 2 项。类型检查、桌面构建、产品合同测试、格式和文档检查均通过。Vite 仍提示部分产物超过 500 kB。

### 早期工作树验证

以下为对齐 v0.5.25 之前的本地结果。

| 本地检查 | 结果 |
| --- | --- |
| `pnpm test:rust:pr` | 工作区 261 项通过 |
| `cargo test --locked -p rovai-core --lib --features slow-tests -- channel:: context:: context_contract:: camp_history:: builtin_tool_cli_output:: builtin_tool_transport:: db:: delivery_queue:: camp_deletion::` | 102 项通过。范围与工作区有重叠 |
| `pnpm exec vitest run --maxWorkers=4` | 293 个文件，3594 项通过，2 项跳过 |
| `pnpm test:host-web` | 隔离 Host 与 Web 13 项通过，包含 Chrome 标签页和会话隔离 |
| `pnpm typecheck`、`pnpm build:web`、`pnpm build:execution-web` | 通过。Vite 提示部分现有构建产物超过 500 kB |
| `node --test scripts/benchmark/protocol/product-contract.test.mjs`、`cargo fmt --all --check`、`git diff --check`、`pnpm docs:check` | 通过 |

数据库用例覆盖跨 App 同一人、一次双 Bot 入站、发卡 App 回退、A/B 追加一张卡、Owner 独立准入、结算前点击、非 Owner、重放、移除、重新申请、跨话题冷却、离线过期、关闭绑定后原卡路由和迟到结算。永久删除验证实际调用 `delete_camp_aggregate` 后原话题仍可投卡，保留另一个话题的消息，外键检查通过。回复验证同名不同人、当前 App 缺映射、Owner 独立提醒、已接收的 Steer 和下游转派。[Host 测试](../../../apps/desktop/src/main/channel-settings.test.ts)用飞书和 Lark 模拟连接检查姓名回执、双人提及、普通群与话题发卡位置、回调字段和诊断脱敏。

隔离 Chrome 挂载生产 AppHeader 和 ThreadWorkspace，使用测试快照和本地操作回调。窗口为 1040×700、1440×920、2560×1440 和 390×844。按[主题矩阵](../../ui/qa/theme-matrix.md)核对五套配色和两种状态，共 40 组。手机通过顶栏菜单进入队员面板，点击第二个同名成员下的「移除」只传回该人的授权 ID。Porcelain Day 和 Steel Night 共 16 张截图及 report.json 保存在本地忽略目录 `out/channel-guests-ui-Td7PhZ/`。

尚待真实飞书双账号、Lark 租户、跨 App 提及能力和正式模型回归评测。缺当前 App 的 open_id 时按 R6 显示字面姓名。未向真实群发卡，未做发布验收。

## 实施前复核记录

- 实施工作区 `rovai/channel-group-guests` 基线见页首。原记录中锁定依赖安装、类型检查、61 项定向 Rust 测试、7 个文件 236 项 Vitest 均通过，仅覆盖已有功能。旧稿加入前文档检查通过，独立模型说明待确认时版本检查会拒绝。
- R6 评审使用提案基线的完整 SQLite Schema、§6.1 原文和按 §6.2 调整的投递约束，在内存库核对唯一索引、错误关联、按绑定过滤、过期发送、第八天回收、关闭绑定后的领取、结算路由与外键。模拟验证不代表新代码已实现。
- 交互稿在隔离 Chrome 下复核 32 项，含手机截图存在性。申请卡只有正文和两个按钮。未运行产品端到端、真实租户或真实模型验收。

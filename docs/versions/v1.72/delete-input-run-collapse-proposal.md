---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: implemented
revision: 3
last_updated: 2026-12-06
---

# 删除触发消息后收起执行行 R3

后续分页修正见 [执行展示合同 v66](../../contracts/run-process-detail-surface-v66.md)。当前实现按投递快照判断是否绑定插话，较早分页中的插话也能保留停止行。

**用户删掉某次执行领取的全部输入、Core 因此停止这次执行时，主聊天不再显示这次执行的执行行。**
已经发出的回复、图片、附件和文件变更卡照常保留。群聊仍可从「执行」查看这次执行；一对一没有独立的执行入口，收起后与被新执行替换的旧停止行一样不再可点。
删除确认框在消息正被队员处理时说明后果，删除后不再另行提示。只改 Renderer，不改 Core、数据库、接口和存储格式。

- 分支 `rovai/delete-run-collapse`，基线 `main@5cac3b7b5`。
- 交互稿：`docs/prototypes/delete-run-collapse-20261206/index.html`（Git 忽略，存放在主检出目录）。共 5 个场景：无产物、已改文件、已发回复、同一轮 A、B、手机。
  桌面日夜两套各 28 帧，手机 16 张截图。画面由生产 `BusinessApp` 渲染，删除走真实的「⋯ → 删除 → 确认」，夹具按 `message_mutation.rs` 的删除逻辑结算。
  建议侧补丁在同目录 `capture/apply-proposal.mjs`，可作为实现参照；补丁用 `globalThis.__protoDelrun` 开关，正式实现不需要开关。补丁未包含 §1.1 第 4 条的插话判断。

## R3 修订

- 投递窗口被截断时不收起（§1.1 第 4 条、§6）：首屏投递有上限，缺了插话绑定会误收起。
- 插话绑定的推导抽成纯函数并单测，覆盖截断；真实验收先确认插话已送达再删（§2.1、§4、§5）。
- 确认框按队员判断；一对一补“末条答复仍可打开执行”；§6 的分页说法改为侧栏现有提示；§7 补合同历史索引。

## R2 修订

- 收起条件加第 4 条：这次 Run 还绑定着没删的插话时保留执行行（§1.1）。
- 连删 A、B 按 B 是否已被新 Run 领取分成两种时序（§1.2）。夹具第二次删除只更新活动 Run 的问题已修正，Core 按消息本身给出 `deleted`，不存在这个问题。
- 确认框统一为“以最近收到的快照为准”，名单按 `agentId` 去重、按界面语言连接（§1.3）。
- 收窄历史承诺：执行历史只能看到原输入已删除和“已停止”，不说明停止原因；读的是已载入的 Run（§1.3、§2.1）。
- 写明一对一收起后没有执行入口，**不为此新增入口**（§1.4）。
- 落地清单补执行展示合同的后继版本（§7）。

## 0. 现状

- 会话执行行保留每位队员**最近一次**已取消的执行，不看取消原因（[`eligibleConversationRuns`](../../../apps/desktop/src/renderer/src/conversation-run-presence.ts)）。
  [执行行规则](../../ui/components/conversation-execution.md)和 [v59 合同](../../contracts/run-process-detail-surface-v59.md)写明所有取消原因使用相同的保留规则。
- 用户删除一条消息时，Core 在同一事务里取消所有以它为输入（`agent_run_input`）、且仍在排队或执行中的 Run，取消原因为 `message_input_deleted`。
  同一 Run 里没删的其他输入重新排队给同一队员；已经送进这次 Run 的插话不重新排队（[`reschedule`](../../../crates/rovai-core/src/message_mutation.rs)）。
- Run 的读模型按输入逐条给出 `inputPreviews[id].deleted`，只取决于消息是否已删除，与当前加载到哪一页无关（[`load_run_input_previews`](../../../crates/rovai-core/src/read_model.rs)）。Renderer 每次整体换上 Core 返回的 `agentRuns`，已结束的旧 Run 也会拿到新的删除标记。
- 输入里有已删除消息的 Run，Core 不允许“继续执行”（[`eligible_source`](../../../crates/rovai-core/src/run_continuation.rs)），所以这行没有可点的继续操作。
- 插话按队员区分：同一条消息可以给甲作插话、给乙作普通输入。只有作为普通输入的那一份会写入 `agent_run_input`、出现在 `inputMessageIds` 里，并在删除时停止对应 Run。
- 一对一标题栏没有群聊的「执行」入口（[`ThreadDetailPopover`](../../../apps/desktop/src/renderer/src/ThreadDetailPopover.tsx)），停止行是这次执行唯一的入口；被同一队员的新执行替换后，旧执行同样没有入口。
- 结果：删掉唯一的触发消息后，消息消失了，聊天里却留下「原消息已删除 · 已停止 · 2分 01秒」。
  已经发出回复的，回复下方还会再挂一行，和回复自己的“回复 原消息已删除”重复。
- 删除确认框只写“这条消息将被永久删除。”（`ThreadWorkspace.tsx` 的删除弹窗），没说队员会停下。

## 1. 规则

### 1.1 收起条件

一次 Run 同时满足以下四条，就不进入会话时间线：

1. `status === 'cancelled'`；
2. `cancelReasonCode === 'message_input_deleted'`；
3. `inputMessageIds` 非空，且每一条的 `inputPreviews[id]?.deleted === true`；
4. 没有仍可见的插话绑定到这次 Run：`messageDeliveries` 里不存在 `requestedMode === 'steer'`、`targetAgentRunId === run.id`、消息仍在且未撤回的投递。
   当前投递不完整（`openCoverage?.messageDeliveries.complete === false`）时无法确认，一律不收起；没有 `openCoverage` 的完整快照视为完整。

不满足任何一条的照旧显示，包括用户点停止、App 退出取消、执行失败、预算耗尽，同一 Run 里还有没删的输入，以及还有没删的插话。
第 4 条的原因：插话不会重新排队，收起后用户看得到自己的插话，却看不到它为什么没人处理。

### 1.2 各情况的表现

“执行历史”指群聊「执行」里该队员的记录，一对一见 §1.4。

| 删除时的情况 | 主聊天 | 执行历史 |
| --- | --- | --- |
| 还没有公开回复，也没有产物 | 消息和执行行一起消失 | 保留这次执行，输入显示“原消息已删除”，状态“已停止” |
| 队员已经改了文件 | 只留 Files Changed 卡，可以点开检查 | 同上 |
| 队员已经发了回复、图片或附件 | 已发内容留在原处；回复的“回复 原消息已删除”来源提示照旧（Core 下发 `replyParentDeleted`，现有能力） | 同上 |
| A 启动执行，B 作为插话送达，删 A | 执行行保留（第 4 条），B 不会被重新处理 | 保留 |
| 同一 Run 领取了 A、B，只删了 A | 执行行保留：B 还在，用户需要知道这次为什么停了。B 被新 Run 领取后，旧行按“同一队员只显示最近一次”的现有规则被替换 | 两次执行都保留 |
| 只删 A 后，趁 B 还在排队再删 B | 旧 Run 的输入已全部删除，不显示；B 的排队被取消，没有新 Run | 1 条 |
| 只删 A 后，等 B 被新 Run 领取再删 B | 两次 Run 的输入都已全部删除，均不显示 | 2 条 |

### 1.3 删除确认框

1. 按队员判断：在当前会话的 Run 里找 `status` 为 `queued`、`running` 或 `waiting`，`invocationKind !== 'single_chat'`，且 `inputMessageIds` 包含这条消息的。
   同一条消息给甲作插话、给乙作普通输入时，只有乙的 Run 会停止，确认框只写乙；只作插话时不提示。
2. 找到时，说明换成“删除后，{队员}会停止处理这条消息。”。名单先按 `agentId` 去重、保持 Run 顺序，再取显示名，用现有的 `join(uiAttribute('、'))` 连接。没找到时仍是“这条消息将被永久删除。”
3. 点击「删除」前，说明由最近收到的 `snapshot.agentRuns` 算出，随队员领取或结束而变化。
   提交和关闭动画期间保留最后显示的说明，提交失败后恢复跟随快照。
4. 这是替换原来那一句说明，不增加新的段落或提示。标题、按钮和失败处理不变。
5. 删除成功后不弹 Toast：执行行消失本身就是反馈。

### 1.4 一对一

一对一收起后，没有回复和产物的那次执行不再有入口，这和被新执行替换的旧停止行一致：用户主动删了消息，队员也没留下任何结果，没有需要回看的内容。
改过文件的仍有 Files Changed 卡；发过回复的回复照旧，有公开末条答复的 Run 仍可从答复的执行图标直接打开。**不为此新增执行入口**，也不在一对一里保留例外。

## 2. 实现

### 2.1 `conversation-run-presence.ts`

新增并导出：

```ts
/** Core stopped this Run because the user deleted every input it had claimed. */
export function isDeletedInputRun(run: AgentRunView): boolean {
  const inputs = run.inputMessageIds ?? []
  return run.status === 'cancelled' && run.cancelReasonCode === 'message_input_deleted'
    && inputs.length > 0 && inputs.every(id => run.inputPreviews?.[id]?.deleted === true)
}
```

`eligibleConversationRuns` 和 `conversationRunPresenceTimeline` 各加一个可选参数 `steeredRunIds?: ReadonlySet<string> | null`，筛选条件末尾加：

```ts
&& !(isDeletedInputRun(run) && steeredRunIds != null && !steeredRunIds.has(run.id))
```

绑定的推导抽成同文件的纯函数：

```ts
/** Runs still holding a visible steer; null when the delivery window is truncated and bindings may be missing. */
export function steeredRunIds(deliveries, visibleMessageById, deliveriesComplete: boolean): ReadonlySet<string> | null
```

判断与现有 `steerInputByRun` 相同（`requestedMode === 'steer'`、有 `targetAgentRunId`、消息可见且未撤回），区别只是群聊也算。`ThreadWorkspace.tsx` 以 `snapshot.messageDeliveries`、`visibleMessageById` 和 `openCoverage?.messageDeliveries.complete !== false` 调用后传入；不改 `steerInputByRun` 本身，群聊执行行的位置不变。

传 `null` 或不传时一律不收起，截断和其他调用方都走保守路径。

**顺序必须如此**：`latestByAgent` 仍用全部公开 Run 计算，排除只作用于最后的筛选。如果先把这次 Run 过滤掉再算“最近一次”，同一队员更早的一次失败或停止会变成“最近一次”，重新出现在聊天里。

其余不用改：

- `resultRowByRunId` 只为通过筛选的 Run 预留，收起的 Run 不预留。它的输入都已删除，不存在需要显示回执的用户消息。
- Files Changed、图片和成员加入卡是独立的时间线项，不依赖执行行，位置不变。
- 群聊的执行侧栏和执行历史读当前已载入的 `agentRuns`，不经过这层筛选。
- 回复详情（`ReplyDetails.tsx`）只传运行中和等待中的 Run，不受影响。
- Host Web 和手机共用同一个时间线组件，同时生效。

### 2.2 删除确认框（`ThreadWorkspace.tsx`）

- 按 §1.3 计算队员，替换删除弹窗 `AppDialogHeader` 的 `description`。队员名取 `memberById`，缺失时回退 `agentId`。
- 选人抽成纯函数 `activeRunAgentIdsForInput(runs, messageId): string[]`（放在 `conversation-run-presence.ts`），返回去重后的 `agentId`，取名和连接留在组件里。

### 2.3 文案

新增 `删除后，{0}会停止处理这条消息。`，补 `locales/en.json`：`If you delete it, {0} will stop working on this message.`

## 3. 对现有用户的影响

- 升级后，已有会话里符合 §1.1 的停止行在下次打开时消失，执行历史不变。数据和接口不变，可以随时回退。
- 用户停止、App 退出、执行失败的执行行，以及「继续执行」「重试」入口都不受影响。

## 4. 测试点

Renderer（`conversation-run-presence.test.ts`）：

1. 已取消、原因为 `message_input_deleted`、唯一输入已删除：没有 `run_presence` 项，`resultRowByRunId` 不含该 Run。
2. 同上，但两条输入里只删了一条：执行行保留。
3. 原因为 `user_requested_agent_run_stop`，输入已删除：执行行保留。
4. `inputMessageIds` 为空（旧记录）：执行行保留。
5. 同一队员先有一次失败的 batch Run，后有一次满足条件的 Run：两次都不显示。这条用来防止 §2.1 的顺序写反。
6. 满足条件的 Run 有自己的公开回复和 Files Changed：回复和卡片都在，后面没有 `run_presence`。
7. A、B 场景：旧 Run 已取消、原因为 `message_input_deleted`，但 B 未删，执行行保留；B 的新 Run 开始后只显示新 Run。
8. `steeredRunIds` 纯函数：从群聊和一对一的投递各推出一例绑定；插话消息已删除或已撤回时不算；投递不完整时返回 `null`。
   筛选：满足前三条、传入完整的空集合时收起；Run 在集合里，或传入 `null`（截断），执行行保留。
9. 连删 A、B 两种时序：B 仍在排队时只有原 Run，两条输入都已删除，不显示；B 已被新 Run 领取时两次 Run 都不显示。

确认框：

10. `activeRunAgentIdsForInput`：排队、执行中、等待中的公开 Run 包含该消息时返回队员；已结束的 Run、单聊 Run、不包含该消息的 Run 不返回；同一队员多次只返回一次。

不涉及 Rust 和迁移。

## 5. 验收

按[本地工作流](../../development/local-workflow.md)用 `pnpm dev` 和真实 Runtime：

1. 群聊里让队员修改 `src/app.ts`，在执行中删除唯一的触发消息。确认框显示“删除后，{队员}会停止处理这条消息。”
2. 删除后刷新：Files Changed 卡仍可打开，聊天里没有孤立的「已停止」；打开「执行」→ 该队员，执行历史里能找到这次执行，状态“已停止”。
3. 让队员先发一条回复 A 的公开进展，趁同一次执行仍在进行时删 A：回复保留并带“回复 原消息已删除”，下方没有停止行。执行已结束时删除不会走取消，不算这一步。
4. 连续发两条消息让同一次执行领取，只删第一条：执行行保留，第二条被新执行领取后旧行被替换。
5. 一对一里发 A，执行中再发 B（插话），等执行过程显示 B 已送达后删 A：停止行保留。
6. 手动停止一次执行：「已停止」行和「继续执行」照旧。

## 6. 不保证的边界

- 没有 `agent_run_input` 记录的旧 Run（`inputMessageIds` 为空）不收起，保持现状。
- 删 A 后插话 B 不会重新排队，这是 Core 现状，本提案不改，只保证停止行还在。
- 执行历史不说明停止原因：先手动停止再删消息，同样显示“原消息已删除 · 已停止”。
- 群聊执行历史只含当前快照已载入的 Run（普通打开最多 96 个），更早的执行由侧栏现有的“更早执行尚未载入”提示。
- 首屏投递超过上限（200 条）的长会话不收起，仍显示这类停止行；消息翻页只补消息，要等后续快照报告投递完整时才重新判断。这是为不误藏插话付出的代价。
- 删除前已打开的执行过程沿用现有行为：被删输入显示“原消息已删除”。

## 7. 落地时同步的文档

- 执行展示合同：在 [v64](../../contracts/run-process-detail-surface-v64.md) 之后新增后继版本，写明 §1.1 的例外（其余取消原因仍按 v59 统一保留），更新[合同索引](../../contracts/README.md)对应行，把 v64 归入[合同历史索引](../../contracts/history.md)，并把 UI 文档和[决定导航](../../decisions/CURRENT.md)「公开会话执行行与无回复产物」里指向现行合同的引用改到新版本。
- [会话执行行](../../ui/components/conversation-execution.md)：“保留与继续入口不按取消原因筛选”后补同一例外。
- [会话消息](../../ui/components/conversation-messages.md)：在“删除沿用简短确认”处补充：消息正被队员处理时，确认说明写明哪位队员会停止。
- 实施后在 [v1.72 概览](README.md#本版交付与证据)补一行入口。
- 不形成 `decisions.md` 条目：只改 Renderer 的展示筛选，随时可回退，不满足[决定准入](../../decisions/README.md#决定准入)。

## 8. 实施验证

使用 `pnpm dev` 的隔离 macOS 开发版、Codex CLI 0.173.0 和临时 Git 项目。删除通过生产界面的消息操作与确认框完成。

- 在群聊中，队员修改 `src/app.ts` 并发出引用 A 的阶段回复。Run 仍执行时删除 A，确认框提示会停止处理的队员。
  刷新后停止行已收起，文件差异可以打开，回复显示「原消息已删除」。执行历史保留该 Run，显示「已停止」与已删输入。
- 同一批次领取 A、B 后删除 A，旧停止行保留。B 被新 Run 单独领取后，新执行行替换旧行。
  手动停止 B 的 Run 后，主聊天显示「已停止」和「继续执行」。
- 在一对一中确认 B 的插话投递已被同一 Run 接收，再删除普通输入 A。B 与停止行仍可见，Core 保留接收回执。
  随后删除 B，确认框使用默认删除说明，主聊天收起停止行，Core 仍返回同一条执行记录。

`pnpm typecheck`、`pnpm test`、`pnpm test:run-presence-ui` 和 `pnpm docs:check` 通过。
两种连删时序、投递窗口截断及旧执行行误复现由 Renderer 单测覆盖。

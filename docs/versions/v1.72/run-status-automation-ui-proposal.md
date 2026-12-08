---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: implemented
revision: 3
last_updated: 2026-12-07
---

# 停止与失败的统一表达、定时任务页整理 R3

**同一次执行，在会话、执行台、定时任务里用同一个图标、同一个词。**

- **「已停止」**：执行被有意结束，可能是用户按了停止、应用退出、超过 1 小时，或后台没法等用户确认。
- **「执行失败」**：执行出了问题。
- **原因**：只有停止不是用户自己按的，才在「·」后面写原因。
- **定时任务页**：去掉重复的状态文字和多余的底色。

改动以 Renderer 为主。Core 只在定时任务执行记录的读取查询里多推导一个原因，不改数据库、不加迁移。

- 分支 `rovai/run-status-ui`，基线 `main@e4f747774`。
- 交互稿：`docs/prototypes/ui-review-20261207/index.html`（Git 忽略，存放在主检出目录）。
  - 共 4 个场景，日间、夜间各 20 帧：
    - 停止执行（执行中／确认停止／停止后／执行台／之后）
    - 执行失败
    - 定时任务超时
    - 定时任务详情（总览／详情顶部／执行历史）
  - 会话画面由生产 `BusinessApp` 渲染，停止走真实的「■ → 停止」，夹具按 Core 的停止逻辑结算。定时任务画面由生产 `AutomationWorkspace` 渲染。
  - 建议侧的补丁在同目录 `capture/apply-proposal.mjs`，可作为实现参照。补丁里用 `globalThis.__protoUi` 做开关，正式实现不需要开关。
  - 补丁里的两处简化，正式实现时按下文做：
    - 「超过 1 小时」在补丁里直接写死（见 §2.1）。
    - Core 推导出的 `stopped` 原因，在补丁里由夹具直接给出（见 §3）。

## R3 修订

Codex R2 复审的 4 条都已核实成立，各改一处：

- **点耗时会误触「继续」**：写字的按钮宽度随文案变化，R2 却给它留了固定 76px 的绝对定位空位，英文下会盖住耗时。
  改为写字的按钮回到行内布局，`.run-presence-line` 本来就是 flex，这样详情入口和按钮各占各的区域（§2.1 第 4 条）。
- **从「新建」或模板进入时仍受筛选限制**：筛选的重置从「打开已有任务」挪到「离开总览」这个状态变化上，所有进入详情的入口都覆盖（§2.4）。
- **英文窄栏历史重叠**：历史行允许换行，放不下时右侧状态折到第二行并靠右（§2.2 第 5 条）。
- **v1.54 旧入口停止的记录仍显示失败**：旧输入框停止写的是 `camp_turn_cancelled`。§3 把它和 `user_requested_agent_run_stop` 一起认作用户停止。
  通知中断分类（`db_notification_interruption.rs`）里已经这样归类，这里保持一致。

## R2 修订

Codex R1 评审的 5 条都已对照代码核实成立，修法都不扩大范围：

- **用户停止后，定时任务历史仍是「执行失败」**：现在的定时任务通过触发投递关联执行，`camp_turn_id` 为空，R1 的查询匹配不到。改为按 `COALESCE(触发投递.claimed_agent_run_id, root_agent_run_id)` 找到这一次的执行（§3）。
  这样只看这一次的根执行，原来 §7「同一轮里一个失败、一个被停止」这条边界也就不存在了。
- **⌘Q 退出后仍显示失败**：漏了退出时写入的原因 `app_shutdown_cancel_all` 和 `planned_shutdown_cancelled`，它们落在执行的 `cancelReasonCode` 上，`terminalReasonCode` 为空。
  会话里按这两个原因写「应用已退出」（§2.1 第 2 条）；定时任务历史在 §3 里推导为 `interrupted`。
- **详情页搜索被看不见的筛选限制**：从总览打开任务时，把筛选重置为「全部」，搜索词保留（§2.4）。
- **窄屏历史没有状态文字**：删掉 ≤620px 下隐藏 `.automation-history-state` 的规则，短原因先省略（§2.2）。
- **执行台折叠摘要漏计已停止的步骤**：Core 给的分组计数是原始状态。执行被取消时，把其中的执行中和等待中计为已停止，与展开后逐行的显示一致（§2.1 第 6 条）。

另外，核实时确认现在的投递式派发在超时和需要审批时，只取消执行本身，不取消这一轮，所以新数据不会再出现「你已在…后停止」。§2.1 第 8 条只为修正老线程里的历史记录，仍保留。

## 0. 现状

### 0.1 图标与文字

- 状态图标由共用组件 [`ExecutionStatusGlyph`](../../../apps/desktop/src/renderer/src/ExecutionStatusGlyph.tsx) 绘制，工具行、消息回执、执行台、头像角标、执行行都用它。
  - **停止**：圆圈里一个 4×4 的方块（viewBox 16）。在 14px 下方块只有约 3.5px，看起来像单选圆点。
  - **失败**：菱形加叉。它是这套图标里唯一不是圆圈的，14px 下像个装饰花纹。
- 执行行的状态文字（[`agentRunStatus`](../../../apps/desktop/src/shared/execution-presentation/index.ts)）：
  - 取消一律写「已停止」，只有 `terminalReasonCode = planned_shutdown_cancelled` 时补「· 应用已退出」。
  - `.run-presence-label` 一律加粗，所以中性的「已停止」比执行中那一行还显眼。
- 定时任务超时或需要审批时，Core 取消执行，执行的 `cancelReasonCode` 是 `timeout` 或 `interaction_required`，会话里只写「已停止」，和用户自己停的分不开。
  - 现在的投递式派发只取消这一次的执行（`automation.rs` 的投递结算）。
  - 旧的按轮派发（`cancel_automation_camp_turn_in_tx`）还会给这一轮写上 `cancelRequestedAt`，于是老线程里会显示 [`StopOutcomeEvent`](../../../apps/desktop/src/renderer/src/ThreadWorkspace.tsx)「你已在 60分4秒后停止」，可用户根本没按停止。
- 应用退出时，Core 给执行写的取消原因是 `app_shutdown_cancel_all`（⌘Q 的受控退出）或 `planned_shutdown_cancelled`，`terminalReasonCode` 为空。`agentRunStatus` 只认 `terminalReasonCode`，所以这些执行在会话里也只写「已停止」。
- 每个定时任务都有时限，默认 1 小时：`automation.runtime_timeout_seconds DEFAULT 3600`。新建任务时不写这个值，界面上也没有这项设置；内部评测工具只会把它设成 3600 或 null。
- 停止过的执行有了后续执行之后，结果下方会挂一行「■ 你已中断」（`RunInterruptionMarker`）。它用的是一个 6px 小方块和另一套词。

### 0.2 按钮与执行台

- 会话执行行右侧的继续和重试都只有图标（▷ / ↻），按[执行行规则](../../ui/components/conversation-execution.md)不显示文字。
- 执行台用 `ContinueAgentRunButton` 的 `icon` 外观：
  - 不分停止还是失败，一律显示 ↻，提示文字写「继续执行」。
  - 停止按钮的提示写「终止本次执行」，别处都叫「停止」。
- 停止或失败的执行，步骤组的摘要仍写「已完成 N 个步骤」（[`toolActivityGroupPresentation`](../../../apps/desktop/src/shared/execution-presentation/tool-grouping.ts)）。其中的 N 把停止、失败的步骤也算了进去。

### 0.3 定时任务页

- **执行历史的图标和用词**：
  - 用的是 `AutomationGlyph` 复制出来的另一套图标，失败也是菱形，执行中是时钟。全局里时钟表示排队。
  - 用词是「运行中 / 运行成功 / 运行失败」，会话里同样的状态叫「执行中 / 已完成 / 执行失败」。
- **用户停掉定时任务的执行，会被记成失败**：
  - 用户在定时任务的会话里停掉执行，Core 按 [scheduled-automation v1 §4](../../contracts/scheduled-automation-v1.md) 结算为 `failed(reason=execution_failed)`，历史里显示红色「运行失败 · 运行对话执行失败」。
  - 超时、应用退出也都显示成红色「运行失败」。同一次执行在会话里却是灰色「已停止」。
- **执行历史的行**：
  - 每条两行、52px，同一个状态说三遍：图标、时间下的小字、右侧标签。
  - 每条右侧还有一个对话图标，24 条里重复 24 次。
  - 底部「更早的执行记录」是这一列唯一带边框的按钮。
- **详情表单**：
  - 有三种排法：运行时间是带边框的面板；「下次 … · 本地时间」浮在面板下面；对话命名和通知到渠道是带行首图标的无边框行，外加一句「由当前队员的渠道 Bot 发送结果」。
  - 顶栏写「详情 · 已保存」，「详情」两个字没有信息量。
- **详情左侧的窄列**：
  - 上下 140px 里叠了四种容器：灰底「新建」、白底带框的搜索、灰轨白块的筛选、灰底的选中行，另外还有每行一个黑色开关。
  - 夜间筛选的灰轨几乎看不见。
- **侧栏**：在非会话页面会同时高亮当前入口和「新对话会落到的项目」（`highlightedProjectKey` 默认取 `currentProjectKey`），看起来像两处都被选中。
- **总览**：三个模板图标各用一种底色，「新版更新说明」用的是提醒色，只是装饰。标题下有一句说明「安排一次，按时执行。」。

## 1. 规则

| 情况 | 词 | 原因（「·」后） | 图标 |
| --- | --- | --- | --- |
| 用户按停止（`user_requested_agent_run_stop`） | 已停止 | 不写 | 停止 |
| 应用退出（执行的 `cancelReasonCode` 或 `terminalReasonCode` 为 `app_shutdown_cancel_all` / `planned_shutdown_cancelled`，或定时任务的 `interrupted`） | 已停止 | 应用已退出 | 停止 |
| 定时任务超时（`timeout`） | 已停止 | 超过 1 小时 | 停止 |
| 定时任务需要审批或输入（`interaction_required`） | 已停止 | 后台无法等你确认 | 停止 |
| 执行出错 | 执行失败 | 沿用现有可读原因 | 失败 |

- 用户自己停的不写原因：这就是「已停止」的默认含义，写成「由你停止」会把「停止」说两遍。
- 其他取消原因保持现状，包括删除输入后收起执行行的规则。

## 2. Renderer 改动

### 2.1 会话里的执行状态

1. **图标**（`ExecutionStatusGlyph`，所有引用一起变）：
   - `stopped`：内方块改为 `x=5.4 y=5.4 width=5.2 height=5.2 rx=.8`。
   - `failed`：改为圆圈 `r=5.2` 加叉 `m6.2 6.2 3.6 3.6m0-3.6-3.6 3.6`。
   - forced-colors 和 reduced-motion 的规则不变。
2. **原因**（`agentRunStatus` 的 cancelled 分支）：
   - `cancelReasonCode` 为 `timeout` 时写「超过 1 小时」，为 `interaction_required` 时写「后台无法等你确认」。
   - `cancelReasonCode` 为 `app_shutdown_cancel_all`、`planned_shutdown_cancelled`、`interrupted`，或 `terminalReasonCode` 为 `planned_shutdown_cancelled` 时，写「应用已退出」。
   - 原因表放在 `agentRunStatus` 旁边，写成一个常量映射。
   - 「1 小时」直接写在文案里：现在所有能触发超时的任务，时限都是 3600 秒（§0.1）。以后如果开放时限设置，再由 Core 带上秒数。
3. **字重**：`.run-presence-open.is-status .run-presence-label` 改为 400。失败行（`is-error`）保持加粗、标红。
4. **会话执行行的继续和重试**（`ContinueAgentRunButton` 的 `continue` / `retry` 外观）：
   - 改成图标加文字：「▷ 继续」「↻ 重试」，按钮放在原来的位置，`aria-label` 与可见文字一致。
   - 样式和执行中那一行的停止按钮一样：没有底色，灰色文字，悬停才出 `--surface-hover` 底色并变成正文色。12px，字重 400。
   - 写字的按钮不再绝对定位：`position: static; flex: none; margin-right: 7px`，放在 `.run-presence-line`（本来就是 flex）的行内。这时 `.run-presence-open` 右侧留白恢复成普通的 14px，不再为按钮预留固定宽度。
   - 这样中英文下，耗时和按钮各占各的区域，点耗时只会打开执行详情。执行中那一行的停止按钮不变。
   - 提交期间沿用现有的忙碌图形和禁用状态。
5. **执行台**（`icon` 外观）：
   - 新增可选参数 `failed?: boolean`，`ThreadWorkspace` 传 `run.status === 'failed'`。
   - 失败时显示 ↻、标题「重试」；否则显示 ▷、标题「继续执行」。
   - 执行台停止按钮的标题和可访问名称改为「停止本次执行」「停止{0}的本次执行」。
6. **步骤摘要**（`toolActivityGroupPresentation`）：
   - 全部成功才写「已完成 N 个步骤」。
   - 否则写「N 个步骤」，再按需接「· M 个已停止」「· K 个失败」。
   - 使用 Core 的分组计数（`aggregate.counts`）时，如果执行被取消（`runStatus === 'cancelled'`），把 `running + waiting` 也算进已停止。这和 `activityStatusForAgentRun` 逐行的换算一致；成功或失败的执行不做这个换算。
   - 主进程的公开执行快照共用这个函数，会一起变。
7. **之后的标记**（`RunInterruptionMarker`）：
   - 图标换成 `<ExecutionStatusGlyph status="stopped" />`（12px），文字改「已停止」。可访问名称改为「已停止，查看{0}的本次执行」。
   - 什么时候出现、出现在哪里都不变，仍只用于用户停止。
8. **停止事件**（`ThreadWorkspace` 里 `stopEvents` 的筛选）：
   - 如果这一轮里有执行的 `cancelReasonCode` 属于 `timeout | interaction_required | interrupted`，就不生成「你已在…后停止」，原因由执行行来写。
   - 只用已载入的 `agentRuns` 判断，不新增读取。
   - 新数据不会触发这条，只修老线程里旧的按轮派发留下的记录（见 §0.1）。

### 2.2 定时任务执行历史（`AutomationEditor` 的 `RunHistory`、`automation-workspace-model.ts`）

1. **图标**：改用 `ExecutionStatusGlyph`。
   - 执行中和正在停止用 `SpinnerGlyph`，带旋转。
   - `completed`、`skipped` 照原状态取图标。
   - `failed` 的原因属于 `stopped | timeout | interaction_required | interrupted` 时用停止图标，其他用失败图标。
   - 颜色按现有的 tone 取。之后历史不再引用 `AutomationGlyph` 里的 `check / failed / skip / clock`。
2. **用词**（`runStatus`）：

   | 记录 | 右侧标签 | 时间后的短原因 |
   | --- | --- | --- |
   | running | 执行中 | — |
   | cancelling | 正在停止… | — |
   | completed | （不写，只有绿勾） | — |
   | completed + 通知失败或部分失败 | 已完成 · 通知失败 | — |
   | skipped / overlap | 已跳过 | 上一次还没结束 |
   | skipped / missed | 已跳过 | 应用退出或休眠时错过 |
   | failed / stopped | 已停止 | — |
   | failed / interrupted | 已停止 | 应用已退出 |
   | failed / timeout | 已停止 | 超过 1 小时 |
   | failed / interaction_required | 已停止 | 后台无法等你确认 |
   | failed / no_result | 执行失败 | 没有发布结果 |
   | failed / runtime_not_ready | 执行失败 | 队员的智能体不可用 |
   | failed / 其他 | 执行失败 | — |

   - 「已停止」用中性的 tone（`idle`）。
   - `aria-label` 和 `title` 仍包含完整状态，已完成的记录也一样。
   - 没写明的原因按 `run.reason` 原样显示，和现在一样。
3. **行**：
   - 一条一行，排列为「图标、时间、短原因、右侧标签」。最小高度 36px，`pointer: coarse` 时为 44px。
   - 对话图标 `.automation-history-open` 只在悬停或 `:focus-visible` 时显示，整行仍可点。
   - 没有对话的行（跳过）在行尾补一个 17px 的空位，让右侧标签对齐。
4. **更早的记录**：底部按钮改成列表末尾一行灰色文字「更早的记录」。
   - 左边和时间对齐，没有边框，悬停时出底色。最小高度与历史行一致。
   - 加载中仍写「正在读取…」，每页 20 条和读取逻辑都不变。
5. **窄屏**：
   - 删掉 `@media (max-width: 620px)` 里的 `.automation-history-state { display: none; }`，右侧状态始终显示。
   - 历史行设为 `flex-wrap: wrap`，右侧状态保持 `margin-left: auto`、不换行。放得下时是一行；放不下（比如英文 `Completed · Notification failed` 在 320px 详情栏里）时，状态折到第二行并靠右，不和时间重叠。
   - 时间后的短原因可以省略（`text-overflow: ellipsis`）。

### 2.3 定时任务详情表单

1. **下次执行**：成为运行时间面板的最后一行，排法是「下次执行 ⋯ 12月8日 09:00」。删掉面板下方的「下次 … · 本地时间」。
2. **命名与通知**：
   - 对话命名和通知到渠道放进一个和运行时间同样样式的面板：同样的边框、底色和 48px 行高。
   - 去掉行首图标 `.automation-channel-symbol`，标签字重改为 400。
   - 删掉「由当前队员的渠道 Bot 发送结果」。
3. **顶栏**：已有任务只显示保存状态，删掉「详情」两个字和前面的圆点。新建任务仍写「新建」。

### 2.4 底色与列表

1. **详情左侧的窄列**（`!overview`）：
   - 「新建」改成标题旁一个纯图标的「+」按钮（`automation-icon-button`，28px，`aria-label`「新建定时任务」），点了照旧打开创建方式的选择。
   - 不渲染「全部 / 开启 / 关闭」筛选，筛选只留在总览。
   - 离开总览时（`overview` 从 true 变为 false，包括打开任务、新建、选模板），如果筛选不是「全部」，就派发 `changeList({ type: 'criteria', filter: 'all', query })`，保留搜索词。
   - 写成一个依赖 `overview` 的 effect，不分别改各个入口。这样详情侧的搜索总能覆盖全部任务；回到总览时筛选显示为「全部」。
   - 每行不再渲染开关和行尾标签，第二行统一说明怎么跑：
     - 按时执行的写时间。
     - 手动的写「手动触发」。
     - 只跑一次且已过期的写「计划已结束」。
     - 已关闭的写「已关闭 · 每天 09:00」。
   - 已关闭和已结束的任务整行变灰：标题用灰色、字重 500，头像透明度 .6。
2. **侧栏**：`ThreadNavigation` 在 `view` 不是 `compose` 或 `camp` 时，把 `highlightedProjectKey` 设为 null，只高亮当前入口。这条影响队员、团队、使命板、定时任务、记忆、设置等所有非会话页面。
3. **模板图标**：三张卡片统一用 `--surface-subtle` 底色、`--muted` 颜色。
4. **说明句**：总览删掉「安排一次，按时执行。」。

## 3. Core：推导「已停止」原因

在 `load_automation_runs` 的查询里推导，不写库。这一次的执行按 `COALESCE(触发投递.claimed_agent_run_id, root_agent_run_id)` 定位：现在的投递式派发走前者，旧的按轮派发走后者。

```sql
-- 内层 SELECT 补上 trigger_delivery_id、root_agent_run_id
LEFT JOIN camp_message_delivery AS trigger_delivery ON trigger_delivery.id = run.trigger_delivery_id
LEFT JOIN agent_run AS target ON target.id = COALESCE(trigger_delivery.claimed_agent_run_id, run.root_agent_run_id)
...
CASE
  WHEN run.status = 'failed' AND run.reason = 'execution_failed' AND target.status = 'cancelled'
       AND target.cancel_reason_code IN ('user_requested_agent_run_stop', 'camp_turn_cancelled') THEN 'stopped'
  WHEN run.status = 'failed' AND run.reason = 'execution_failed' AND target.status = 'cancelled'
       AND target.cancel_reason_code IN ('app_shutdown_cancel_all', 'planned_shutdown_cancelled') THEN 'interrupted'
  ELSE run.reason
END AS reason
```

- 现有的通知聚合仍按 `run.id` 分组；新加的两个 LEFT JOIN 每行最多匹配一条，不影响分组结果。
- 执行历史与定义的 `lastRun` 共用这个读取函数，列表、详情和新生成的定义回执采用同一投影。Agent 工具透传读取结果，沿用现有接口。
- **为什么不加新的存储原因**：`automation_run.reason` 有 CHECK 约束，加值就得重建表、做迁移；用推导的方式，已发版的历史记录也会一起显示正确。
- **合同**：`AutomationRunSummary.reason` 仍是字符串，新增可能的值 `stopped`，写入 scheduled-automation v6。`interrupted` 本来就有。
- 任务结算与渠道通知直接使用 occurrence 的持久原因。用户停止仍按失败发送通知（见 §7）。

## 4. 文案

新增（同时补 `locales/en.json`）：

| 中文 | English |
| --- | --- |
| 继续 | Continue |
| 超过 1 小时 | Over 1 hour |
| 后台无法等你确认 | Can't wait for you in background |
| 停止本次执行 | Stop this execution |
| 停止{0}的本次执行 | Stop {0}'s execution |
| {0} 个步骤 | {0} steps |
| {0} 个已停止 | {0} stopped |
| {0} 个失败 | {0} failed |
| 已关闭 | Off |
| 更早的记录 | Earlier |
| 新建定时任务 | New scheduled task |
| 已停止，查看{0}的本次执行 | Stopped, view {0}'s execution |
| 执行中 / 已完成 / 执行失败 / 已完成 · 通知失败 | 复用已有词条，没有的补上 |
| 上一次还没结束 / 应用退出或休眠时错过 / 没有发布结果 / 队员的智能体不可用 / 应用已退出 | 同上 |

可以删掉的旧词条：
- 「你已中断」
- 「运行成功」「运行失败」「运行中」
- 「更早的执行记录」
- 「终止本次执行」「终止{0}的本次执行」
- 历史里那几句长原因，如「运行超过后台时限，已停止。」

删之前先全局搜索确认没有其他引用。

## 5. 测试

- **纯函数单测**：
  - `agentRunStatus` 对四种取消原因给出的原因文字。
  - `runStatus` 覆盖 §2.2 表格的每一行。
  - `toolActivityGroupPresentation` 覆盖全部完成，以及含停止、含失败的摘要；再加一条：有 `aggregate`、执行已取消、计数里还有 `running` 时，摘要计为已停止。
  - `agentRunStatus` 对 `app_shutdown_cancel_all` 写「应用已退出」。
  - 详情窄列第二行的文字：抽成 `compactPlanLine(task, plan)` 再测。
  - 停止事件的筛选：抽成纯函数，测 `timeout` 时不生成、用户停止时照常生成。
- **Rust 单测**（用现有的定时任务测试夹具）：
  - 投递式派发：手动运行后停止这次执行，`load_automation_runs` 返回 `stopped`；受控退出（`app_shutdown_cancel_all`）后返回 `interrupted`。
  - 旧的按轮派发：`root_agent_run_id` 被用户停止时返回 `stopped`，原因是 `camp_turn_cancelled`（v1.54 输入框停止）时也返回 `stopped`。
  - 被 `timeout` 取消时仍返回 `timeout`；其他 `execution_failed` 不受影响。
- **组件测试**：只改已有用例里的文案和结构断言，不新增浏览器级测试。
- **截图验收补两项**：英文界面停止行点耗时只打开执行详情；英文界面把详情栏拖到最窄（320px），看通知失败那一行。
- **验收**：按[独立 UI 验收](../../development/ui-acceptance.md#独立-ui-验收)截两种配色，对照交互稿的四个场景。
  - 定时任务超时可以用内部命令 `automations.configureTimeLimit`（要求本地用户身份）临时设成 60 秒来复现，然后恢复。不要指向日常 userData。

## 6. 对现有用户的影响

- 升级后，图标、文字和按钮马上换成新样子，数据和接口都不变，可以随时回退。
- 已发版的定时任务历史里，用户停掉的那些记录会从红色「运行失败」变成灰色「已停止」。超时、应用退出、需要审批的记录也会变成灰色「已停止」，并带上原因。
- 详情页不能再按开启 / 关闭筛选，也不能在窄列里直接开关其他任务，要回总览操作。从总览打开任务后，筛选会回到「全部」。
- 应用退出被停的执行，会话里会补上「· 应用已退出」。以前只有极少数路径能显示这句话。
- 侧栏在非会话页面不再高亮项目。新对话仍然落到原来的项目，只是不再显示这个高亮。

## 7. 不保证的边界

- **停止事件**：只看已载入的执行。如果这一轮的执行不在当前快照里，仍会显示「你已在…后停止」。
- **推导「已停止」**：只看这一次的根执行。根执行正常结束、但它转交出去的子执行被用户停止时，历史仍按存储的原因显示。
- **渠道通知**：用户停掉定时任务的执行，渠道通知仍按失败发送，本次不改。
- **时限文案**：「超过 1 小时」依赖默认时限。评测工具设的值也是 3600，所以现在不会说错。

## 8. 文档落地

- **新增合同**：
  - `docs/contracts/run-process-detail-surface-v67.md`：继承 v66，写 §2.1 的图标、原因、字重、按钮文字、执行台图标、步骤摘要、标记文字、停止事件筛选。
  - `docs/contracts/scheduled-automation-v6.md`：继承 v5，写 §3 推导出的 `stopped` 原因，以及历史的用词和行结构。
- **更新** `docs/ui/components/conversation-execution.md`：
  - 第 287 行图标描述（失败改为圆圈加叉）。
  - 第 228 行「已完成 x 个步骤」。
  - 第 384–389 行和第 611 行「你已中断」。
  - 第 604–612 行继续和重试的展示。特别是「继续／重试不显示按钮文字」这条要推翻，改为显示图标加文字。
- **更新** `docs/ui/components/automation-workspace.md`：第 82–83 行的核心标签，以及历史行、窄列、表单、模板图标的描述。
- **更新** `docs/ui/components/app-shell-navigation.md`：非会话页面不高亮项目。
- **决策和索引**：
  - 在 `decisions.md` 新增一条：停止与失败的分界，以及用户停止不写原因。
  - `README.md` 补一行索引。
- 跑 `pnpm docs:check`。

## 9. 不改

- 停止确认框。
- 总览的任务行（仍保留开关和「手动触发」）、总览的筛选、「新建」填充按钮。
- 队员和项目选择、执行内容输入框。
- 设置项名称「运行时间」「运行项目」「自动运行」。
- 飞书卡片的状态用词（`agentRunPresentation`）。
- 定时任务的时限设置：不新增。
- 详情页的「运行一次」：不新增，仍从列表行的 ⋯ 菜单进入。

## 10. 简化约束（评审和实现都按这一节）

这一节写的是**明确不做**的事。评审意见如果要求做下面这些，先比较做与不做时用户看到的结果；结果一样就不做，写进 §7。

1. **「已停止」原因不落库**：不给 `automation_run.reason` 加值，不重建表，不加迁移，不回填历史记录。只在 §3 的读取查询里推导。
2. **不给这一轮加停止原因字段**：「你已在…后停止」只按已载入执行的 `cancelReasonCode` 过滤（§2.1 第 8 条）。不改 Core 的 Turn 投影，不新增读取。
3. **时限不进合同**：「超过 1 小时」直接写在文案里。不给执行或执行记录加时限秒数字段，不新增时限设置。
4. **不留旧行为的兼容分支**：
   - 不保留「继续／重试只显示图标」的开关或旧样式。
   - 不为旧客户端保留「已完成 N 个步骤」的旧算法。
   - 「你已中断」的词条确认没有引用后直接删。
5. **不加功能开关**：交互稿里的 `globalThis.__protoUi` 只是原型用的，正式代码里不要出现。
6. **不扩大范围**：
   - 不改渠道通知（§7）、飞书卡片用词、总览的任务行和筛选。
   - 不新增「运行一次」入口。
   - 不为详情窄列失去的筛选和开关补别的入口，要用回总览。
7. **测试只到纯函数和 Rust 单测**（§5）：不新增浏览器级或端到端测试。截图验收只做一轮，两种配色各截一遍。
8. **边界情况写进 §7，不改代码**：只有构造特殊顺序或极端条件才会出现、后果只是一句文案不准的情况，一律这样处理。§7 已列的几条不再加处理逻辑。

## 11. 实施验证

R3 复审没有发现新的 P1。窄栏历史给日期保留自然宽度，状态和对话图标一起换行。非会话页收起默认目标项目的底色、强调文字和当前标记，保留最近会话及折叠时的分组标记。执行历史、定义读取和新生成的定义回执共用 Core 的原因投影。

使用独立 Chrome profile 和生产 Renderer 内存夹具各采集一轮 Porcelain Day、Steel Night，共 18 张截图。夹具用与交互稿相同的场景数据，浏览器时区设为 Asia/Shanghai。Core 的关联和结算由 SQLite 定向单测覆盖。

- 手动确认停止后，会话显示「已停止」和「继续」，执行台显示「2 个步骤 · 1 个已停止」。下一轮后可以从「已停止」标记再打开这次执行。
- 执行失败显示带叉圆圈和「重试」。定时任务超时显示「已停止 · 超过 1 小时」，省略旧的整轮停止事件。
- 定时任务总览保留筛选和行操作。已有任务、新建、模板三个入口进入详情时恢复到「全部」。历史覆盖通知失败、手动停止、超时、退出和无结果。
- 英文耗时点击打开对应执行详情，继续请求数保持为零。英文详情实拖至 320px 后，通知失败标签及对话图标比时间低 22px，均在历史行内。
- 独立 Chrome 在 375px 竖屏和 667px 横屏模拟粗指针。历史行和「更早的记录」实测为 44px，点击后从 20 条加载到 24 条。桌面细指针下两处实测为 36px。

`pnpm typecheck`、`pnpm build:desktop`、`pnpm docs:check` 和 `cargo fmt --all --check` 通过。Vitest 通过 3572 项，2 项跳过。`pnpm test:rust:pr` 通过 495 项，1 项忽略。定时任务列表与分栏、导航、会话执行行、执行台和继续回执的现有交互测试通过。

Rust 表驱动用例在现有 SQLite 夹具中实际结算，断言新旧两种关联在执行历史和 `lastRun` 中给出同一推导原因。超时用例验证读取结果。`cargo test -p rovai-core --features extended-tests --lib automation::tests::` 通过 11 项。

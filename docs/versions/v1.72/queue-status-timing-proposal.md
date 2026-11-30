---
document_type: implementation-proposal
version: v1.72
authority: proposed-queue-status-timing
status: accepted
revision: 1
confirmation_status: confirmed
last_updated: 2026-11-30
---

# “排队中”出现时机提案 R1

起因：在多人会话里给空闲队员发消息，气泡回执和执行台都会先闪约 1 秒“排队中”，但这条消息其实没有排队。
User 确认：**保留“排队中”这三个字，只改它什么时候出现**。气泡和执行台一起改。
前置：[投递领取延迟修复](delivery-claim-latency-proposal.md)已在同一工作区完成，尚未合入。User 决定（sequence 20）不等合入，直接在同一工作区接着实施本提案。
基线：`main@d4965ea42`。行号以此为准，实施前用 `rg` 重新定位。

## 0. 现状

- 回执（`ThreadWorkspace.tsx` 约 8986）：普通收件人只要“有投递、没有 Run”，就计为“排队中”。
- 排队卡（`executionDeliveryQueuePresentation`，约 7417）：`blocked` 已经区分是否真的在等，但无论如何 `label` 都写“排队中”，`blocked` 只影响图标。
- 队员入口（`runPulseProcessState`，约 7459）：有 waiting 投递、没有未结束的 Run 时显示“排队中”。
- 普通投递的 `waitCondition` 在快照里固定为 `NULL`（`read_model.rs` 约 3003），不能拿它判断普通消息是否在等。
- Core 只在同一队员的会话里没有未结束的 Run 时才领取投递（`delivery_queue.rs` 的 `eligible_lane`）。
  所以“投递 waiting，且同一队员在本会话有未结束的非单聊 Run”时，这条消息一定在等上一轮。

## 1. 规则

本规则只适用于多人会话的普通消息。一对一会话、插话回执、单聊和渠道卡片沿用现有规则。

| 情况 | 气泡回执 | 执行台排队卡 | 队员入口 |
| --- | --- | --- | --- |
| 队员空闲，消息刚提交，还没有 Run | 不计入；所有收件人都属于这种情况时，不显示回执 | 保留消息卡，状态位留空 | 状态留空，不回退显示上一轮的终态 |
| 同一队员在本会话的上一轮还没结束，这条消息在等 | “排队中”，多人时沿用现有计数，只计实际在等的队员 | “排队中”，悬停提示沿用“等待上一轮完成” | 由未结束的 Run 显示其状态（现有优先级不变） |
| Run 已建立 | 沿用现状 | 由 Run 接管，`queued` 与初始化显示“启动中…” | 沿用现状 |

- **“在等”的判定**：投递 `status === 'waiting'`、`requestedMode !== 'steer'`，并且同一收件队员在本会话有 `NON_TERMINAL_RUNS` 中的 Run（`invocationKind !== 'single_chat'`），
  或者投递的 `waitCondition != null`（保留现有排队卡对旧公开投递的兼容）。
- 气泡不加队员名字，不做延迟显示。想知道是谁在等，点开回执下拉查看，下拉里每个人的状态词同样按上表来。
- 插话退回普通队列后（`requestedMode` 已是 `start`），按普通消息处理：在等就显示“排队中”，不在等就不显示。

## 2. 改动

### 2.1 共用判定（`ThreadWorkspace.tsx`）

新增一个纯函数，供回执、排队卡和队员入口共用，避免三处各写一套：

```ts
export function deliveryWaitsForPreviousRun(
  delivery: MessageDeliveryView,
  runs: readonly AgentRunView[]
): boolean
```

`executionDeliveryQueuePresentation` 的 `blocked` 改用这个函数计算，`detail` 保持“等待上一轮完成”。

### 2.2 气泡回执（`UserMessageDeliveryReceipt`，约 8940–9010）

- 普通收件人没有 Run、投递未结束时：在等则 `word = '排队中'` 并计入；不在等则不计入（`counted = false`），下拉中该收件人不显示状态词。
- `counts` 为空时照常 `return null`，不新增 DOM。

### 2.3 执行台排队卡（`renderDeliveryQueueBatch`，约 8638）

- `blocked` 为 false 时，`.execution-run-status` 不渲染文字，也不设 `title`；卡片、摘要、层数和展开按钮保留。
- `executionDeliveryQueuePresentation` 返回的 `label` 在不阻塞时为空串，阻塞时为“排队中”。图标和 `status-preparing / status-queued` 类名保持现状。

### 2.4 队员入口（`runPulseProcessState`，约 7444）

只有 waiting 投递、没有未结束 Run 时：阻塞则返回“排队中”（`shape: 'queued'`）；不阻塞则返回空标签，不回退显示 `preferredAgentProcessRun` 的终态。读屏文本同样不读出状态词。

## 3. 文档

- 新建 `docs/contracts/run-process-detail-surface-v61.md`，继承 v60，只改两条：
  回执“尚未开始的普通排队”仅在收件人确实等待上一轮时计入；排队卡与队员入口只在等待时显示“排队中”，空闲刚提交时状态位留空。
- `message-delivery-v20.md` 中“退回普通队列后使用‘排队中’”与新规则不一致。按[合同生命周期](../../contracts/README.md#生命周期)，
  新建 `message-delivery-v21.md`，继承 v20，只把这句改为“退回普通队列后按普通消息的排队规则显示”。
- 同步合同索引、`docs/decisions/CURRENT.md` 中指向这两份合同的当前入口，以及
  [Thread 会话工作区](../../ui/components/conversation-workspace.md)第 35、816、895、1706–1707 行附近的对应描述。
- 运行[通用文档门禁](../../decisions/README.md#自动治理)。

## 4. 测试

- 更新 `ThreadWorkspace.delivery-receipts.test.ts`：
  - 单人空闲、无 Run → 不渲染回执；
  - 单人，同一队员有未结束的 Run → “排队中”；
  - 两人，一人在等、一人空闲 → “排队中 1”；
  - 插话退回队列且对方空闲 → 不渲染回执；
  - 插话回执的现有用例保持通过。
- 为 `executionDeliveryQueuePresentation` / `deliveryWaitsForPreviousRun` 补上阻塞与不阻塞两种情况，包括单聊 Run 不计入。
- `pnpm --filter desktop test` 中受影响的测试文件、`pnpm typecheck`、`pnpm lint`。

## 5. 验收

按[独立 UI 验收](../../development/ui-acceptance.md#独立-ui-验收)用隔离数据目录进行：

- 给空闲队员发消息：气泡下始终没有回执；执行台从无状态的消息卡直接过渡到“启动中…”，期间不出现“排队中”。
- 队员执行中再发一条：气泡显示“排队中”；执行台排队卡显示“排队中”，悬停显示“等待上一轮完成”。
- 同时 @ 两人，一人执行中：回执“排队中 1”，下拉中只有在等的那人显示“排队中”。
- 日夜主题各截一张执行台与回执的图，附在第 6 节。

## 6. 实施结果

实现在基于 `main@d4965ea42` 的当前工作区。气泡、待领取消息卡和队员入口共用普通投递的等待判定。队员空闲时，待领取消息卡保留输入操作，队员入口保留可访问名称。新合同入口为 [Surface v61](../../contracts/run-process-detail-surface-v61.md) 和 [Delivery v21](../../contracts/message-delivery-v21.md)。

| 命令 | 结果 |
| --- | --- |
| `pnpm exec vitest run apps/desktop/src/renderer/src/App.test.ts apps/desktop/src/renderer/src/ThreadWorkspace.delivery-receipts.test.ts apps/desktop/src/renderer/src/ThreadNavigationPagination.test.ts` | 238 项通过 |
| `node --test scripts/lib/run-presence.test.mjs` | 6 项通过，覆盖排队、执行台和续做 |
| `pnpm typecheck`、`git diff --check` | 通过 |
| `pnpm docs:test` | 10 项通过 |
| `pnpm docs:check`、`DOCS_BASE_REF=d4965ea42efd54742f52fda250a58dd38a7fb6a4 pnpm docs:check:ci` | 在干净基线加本次文档的副本中通过。原工作区的 `docs:check` 报告 `docs/prototypes/` 内已有的 204 个链接错误 |
| `pnpm --filter desktop test` | 退出 0，未执行用例。定向 Renderer 验证使用根目录 Vitest |
| `pnpm lint` | 返回 `Command "lint" not found` |
| `pnpm test:steer-ui` | 附件插话按钮断言失败，干净基线 `d4965ea42` 同样复现。定向测试通过插话回执及退回普通队列场景 |

隔离 Chrome 使用生产 Renderer 和合成投递快照。在 `1440×920` 测试空闲待领取到“启动中…”的切换、忙时“排队中”及悬停提示、多收件人汇总和下拉详情。五套配色通过同一组混合收件人断言。

截图中的爱丽丝还在执行上一轮，奥黛丽空闲。气泡显示“排队中 1”。下拉只显示爱丽丝的排队状态，奥黛丽的执行卡与队员入口状态位留空。

```sh
ROVAI_PRESENCE_UI_OUTPUT=/absolute/evidence-dir \
  node --test --test-name-pattern='public group queue status' scripts/lib/run-presence.test.mjs
```

![日间主题的混合投递回执和执行台](queue-status-timing-evidence/queue-status-day.png)

![夜间主题的混合投递回执和执行台](queue-status-timing-evidence/queue-status-night.png)

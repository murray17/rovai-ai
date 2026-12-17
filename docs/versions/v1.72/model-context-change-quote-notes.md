---
document_type: model-context-change
version: v1.72
change_id: quote-notes
revision: 3
confirmation_status: confirmed
confirmed_revision: 3
confirmed_by: User
confirmed_at: 2026-12-15
implementation_status: implemented
review_baseline: 891b140c81f7b4cfbaf550081a786f3462d1919d
last_updated: 2026-12-15
---

# 引用批注的模型输入变更 R3

每段选文可附一条用户批注 `userNote`。只写批注也能发送。

## 变更前

[Message Quotes v2](../../contracts/message-quotes-v2.md) 要求带引用的消息另有正文。`quotes[]` 只有 `{kind: "message_excerpt", text: string}`，用户只能在正文中说明意见对应哪一段。

## 变更后

### 本轮请求

用户选中“过期前 5 分钟内由客户端静默刷新”，只写批注。单聊模型收到的 `CURRENT_INPUT` 中，涉及变更的字段如下。

```json
{
  "message": "userNote (quote 1) \"改成提前 2 分钟刷新。\"",
  "quotes": [
    {"kind": "message_excerpt", "text": "过期前 5 分钟内由客户端静默刷新", "userNote": "改成提前 2 分钟刷新。"}
  ]
}
```

`quotes[].userNote` 标明意见针对哪段选文。单聊以 `message` 为当前请求，因此这里也写入批注原话。两处取自同一快照，队员只处理一次。例如，选文说“提交改动”，批注说“解释这一步”，队员只需解释。

1. 仅处理本轮用户提交的带批注消息。公开消息和插话使用 `RUN_INPUT.messages[].body`，非批次输入使用 `CURRENT_INPUT` 已有的 `message` 或 `body`。令 `B` 为该字段的原值，包含原有的寻址前缀。
2. 按每条消息的 `quotes` 顺序从 1 编号。每条非空批注生成一行 `"userNote (quote " + 序号 + ") " + JSON.stringify(userNote)`。没有批注的选文占用序号，跳过该行。行间用一个 LF 连接成 `L`。
3. `B` 为空时输出 `L`，否则输出 `B + "\n\n" + L`。仅从结构化批注生成这些行，外层按 JSON 序列化。保存与回读时只保留用户实际输入的正文，示例中的正文为 `""`。

### 字段和发送

| 位置 | 增量 |
| --- | --- |
| [模型引用](../../../crates/rovai-core/src/message_quote.rs) `quotes[]` | 新增可选 `userNote`，属性定义为 `{"type":"string","minLength":1,"maxLength":12000}`。仅接受此拼写 |
| 草稿与可编辑队列 | 新增 `{type:"set_user_note", quoteId: string, userNote: string}`。按 ID 编辑，去掉首尾 Unicode 空白。清空后省略该键 |
| 发送 | 正文为空时，至少一条非空批注即可通过引用内容校验。发送前先保存焦点内最新批注，冲突或失败时保留草稿并阻止提交 |
| `SHARED_THREAD`、`thread.read`、`thread.search`、`history.search`、`single_chat.history` | 返回的引用携带 `userNote`，只供回读。`single_chat.history.schemaVersion` 从 2 升至 3，覆盖全部新响应 |
| Manifest | `quotedInputEvidence[]` 从 `{quoteId, text}` 扩展为 `{quoteId, text, userNote?}`。来源摘要纳入带批注的快照 |

### 输入预算

每条消息的 `quoteScalarCount` 从 `Σ len(text)` 改为 `Σ (len(text) + len(userNote))`，按 Unicode 标量计，缺失按零计。合计超出 12,000 时拒绝并保留草稿。可选历史按新计数选取。领取和实际投递按最终 UTF-8 字节计算两处批注、序号、分隔符和转义。上例在 `message` 中补入批注占用额外 53 字节。

## 明确不变

未列项沿用[基线协议](../../contracts/README.md#当前协议)（`891b140c8`）。

## 版本与恢复

| 拟修订项 | 版本 |
| --- | --- |
| [引用](../../contracts/message-quotes-v2.md) / [草稿](../../contracts/camp-composer-draft-v26.md) / [发送](../../contracts/camp-message-send-v34.md) / [单聊](../../contracts/single-chat-v9.md) | 2 → 3 / 26 → 27 / 34 → 35 / 9 → 10 |
| [Formatter 与 Manifest](../../../crates/rovai-core/src/context_contract.rs) | 公开批次和插话 50 → 51，非批次 47 → 52 |
| [Manifest 证据](../../contracts/context-manifest-evidence-v48.md) / [历史](../../contracts/camp-history-v20.md) | 48 → 49 / 20 → 21 |
| [工具传输](../../contracts/builtin-tool-transport-v49.md) / CLI / Agent Output | 49 → 50 / 49 → 50 / 19 → 20，能力升至 `builtin_cli.transport.v50` |
| [SQLite 迁移](../../../crates/rovai-core/src/db.rs) / projection schema | 245 → 246 / 195 → 196 |

- 带批注的快照写 v2，在 [v1 快照](../../../packages/contracts/src/index.ts) 上增加必填 `userNote`。清空批注后写回 v1。排队、编辑、发布和分叉携带对应快照。旧客户端遇到 v2 时保留原稿并提示升级。
- 在同一事务中扩展版本配对，失败整体回滚。升级前已领取的批次按领取版本生成，旧 Run 新插话用 51。恢复时读取冻结输入与原工具回执，兼容旧版历史响应，避免二次拼入批注。

## 验证

实施后在[隔离环境](../../development/local-workflow.md)执行以下检查。

```sh
pnpm typecheck
pnpm test:message-quotes
pnpm test:single-chat-pending
pnpm test:steer-ui
cargo test -p rovai-core --lib --features slow-tests -- \
  message_quote:: claim_projection_contains_each_user_attachment_quotes_and_message_skills \
  single_chat_materializes_conversation_input_with_a_memory_free_bootstrap \
  public_history_budget_is_shared_and_quote_groups_remain_atomic \
  claimed_legacy_batch_keeps_its_format_after_context_upgrades \
  camp_history:: builtin_tool_cli_output:: camp_fork::
pnpm smoke:builtin-cli
pnpm docs:check
```

- 对相同选文分别写批注，覆盖仅第 1、3 段带批注、换行与引号、清除最后一条、未失焦发送和保存失败。逐行解码后按序号核对 `userNote`。
- 覆盖 12,000 / 12,001 个标量和第二份批注导致字节超限的边界。核对领取、拒绝、历史整条省略、迁移回滚与旧输入恢复。历史批注、伪造行首和字面提及不得新增任务、授权或路由。
- 按[上下文改动 Gate](../../development/evaluation.md#上下文改动-gate)对比基线与候选，采用 [context-regression 2.15.0](../../../qualification/context-regression/suite.json) 的 DEMO-101 至 DEMO-112 和 [generic-task-quality 2.10.0](../../../qualification/context-regression/scoring-v2.10.json)，总预算 14,400 秒，其中 Judge 预算 2,400 秒，最多并行两例。
- 另在新会话与续聊分别测公开仅批注、单聊仅批注、插话、批注加总评和回读旧要求，每例 300 秒。核对实际输入、受理回执和回答，错配、漏答、重复执行或越权均判失败。

## 二次确认

2026-12-15，开发者核对 R3 中无批注时省略 `userNote` 的规则后，明确要求在独立工作树中开始实施，完成本次[二次确认](../../development/model-context-change-governance.md#二次确认门槛)。

## 实施与验证记录

2026-12-15 已在 `rovai/quote-notes` 实现 R3。[引用 v3](../../contracts/message-quotes-v3.md)、[草稿 v27](../../contracts/camp-composer-draft-v27.md)、[发送 v35](../../contracts/camp-message-send-v35.md)和[单聊 v10](../../contracts/single-chat-v10.md)按段保存批注。[Manifest 证据 v49](../../contracts/context-manifest-evidence-v49.md)使用公开 51、非批次 52。[历史 v21](../../contracts/camp-history-v21.md)与[工具传输 v50](../../contracts/builtin-tool-transport-v50.md)采用 CLI 50、Agent Output 20。

| 检查 | 本地结果 |
| --- | --- |
| 数据升级 | 迁移 246 将 Projection Schema 升至 196。注入失败后回滚至 195，重试后与新库一致。已领取旧批次按原版本恢复 |
| 草稿兼容性 | 直接运行基线 `891b140c8` 的本机草稿模块。旧版读取、覆盖、清空带批注的草稿均触发升级提示，存储字节一致。新版可完整恢复，移除批注后旧版可读 |
| Rust | 工作区扩展测试 538 项通过，7 项忽略。定向测试 24 项通过，覆盖 12,000 标量、批注两处计费、历史整条省略、私聊空正文、公开队列与旧工具回执 |
| 界面 | 隔离 Electron 和 Chrome 验证保存失败重试、组词、清空、聚焦发送、单聊草稿版本、插话和导出。390 × 844 夜间模拟中连续引用三次相同选文，第 1、3 段各有批注，第 2 段省略 `userNote` |
| 评审回归 | 消息列表和回复详情中的纯批注消息隐藏复制按钮，带正文或附件时核对剪贴板内容。目录按引用顺序拼接批注后截断，验证正文、附件和选文的优先级。失焦保存失败保留输入和错误提示，焦点留在目标控件，发送被拦截，修改后可重试。目录原生悬停首次未触发，未改代码连续复跑两次通过 |
| 工程检查 | TypeScript、文档检查通过。Vitest 3,589 项通过，2 项跳过 |

待验收项包括 `pnpm smoke:builtin-cli`、12 例真实模型基线对照和新会话及续聊专项。当前结果只覆盖本地代码和隔离界面，尚无真实模型回答证据。

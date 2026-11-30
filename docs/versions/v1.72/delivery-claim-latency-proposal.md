---
document_type: implementation-proposal
version: v1.72
authority: proposed-delivery-claim-latency
status: accepted
revision: 1
confirmation_status: confirmed
last_updated: 2026-11-30
---

# 投递领取延迟修复提案 R1

起因：消息发出后，回执上的“排队中”即使队员空闲也会停留约 1 秒。User 要求可用性优先，功能尽量简洁。
基线：`main@d4965ea42`。下文行号以此为准，实施前用 `rg` 重新定位。

## 0. 现状（实测）

- 日常库最近 40 条投递，从入队到被领取（`camp_message_delivery.created_at → claimed_at`）分成两档：约 0.1 秒和约 1.0 秒（偶尔 1.8–2.3 秒）。
  这些投递发出时，收件队员都没有在执行。
- 一次 0.963 秒的领取期间对 `rovai-host` 采样 852 次，其中 691 次落在
  `process_agent_run_scheduler → collect_delivery_batch_dispatch_candidates → sqlite3_step → pread`。
  同期另一次 0.085 秒的领取，采样里没有出现这条查询。
- 根因查询：`SELECT COALESCE(MAX(global_sequence), 0) FROM event_log`。`event_global_sequence_unique` 是部分索引
  （`WHERE global_sequence IS NOT NULL`），查询没写这个条件，用不上索引，只能全表扫描。
  在日常库（3.5 GB，`event_log` 31 万行）上只读实测：原查询缓存未命中时 0.82 秒，命中时 0.06 秒；加上条件后走覆盖索引，约 0 秒，结果相同。
- 扫描期间调度器握着 Core 的数据库锁，所以同一时段的界面读请求和“已读确认”也会延后约 1 秒。

## 1. 改动

### 1.1 领取投递：删除查询（`crates/rovai-core/src/application.rs` 约 15019–15045）

`event_boundary` 只有一个用途：领取结束后，用 UNION 分支查找新写入的 `agent_run.continuation_cancelled` 事件，再找出需要刷新的会话。
这个事件的写入方已经在 `a6358ce46`（2026-11-19，Requeue run retries as ordinary deliveries in message order）中删除。
现在全仓库只剩这一处读取它，日常库里也没有这类事件。旧库就算留着老事件，序号也都小于 `event_boundary`，这个分支永远不会命中。
这个值也不参与选队员、排顺序、合批或防重复执行。

改法：

- 删掉 `event_boundary` 的 `MAX(global_sequence)` 查询。
- 刷新会话的查询只保留 Run 分支：

```sql
SELECT DISTINCT camp_id FROM agent_run
WHERE id IN (SELECT value FROM json_each(?1)) AND camp_id IS NOT NULL
```

- 参数只传 `serde_json::to_string(&runs)?`。`changed_camps` 的收集和随后的 `delivery_batch.claimed` 刷新通知保持不变。

不采用只补 `WHERE` 的方案：那样虽然消除了扫描，但每批投递仍会执行两条没有用处的查询。

### 1.2 准备执行上下文：保留查询，补条件（`crates/rovai-core/src/context.rs` 约 8359）

`capture_history_body_boundary` 把当时的事件序号写进执行的上下文记录，作为跨会话历史搜索的上限，这个值仍然有用。只改 SQL：

```sql
SELECT COALESCE(MAX(global_sequence), 0)
FROM event_log
WHERE global_sequence IS NOT NULL
```

`MAX` 本来就会忽略 NULL，空表、全是 NULL、数字与 NULL 混合三种情况下结果都不变。
不改读 `event_sequence.last_sequence`：它记录的是已经分配过的最大序号，而事件会被清理，这里需要的是现存事件中的最大序号，两者不一定相同。

### 1.3 不在本次范围

`memory.rs`、`memory_capability.rs`、`db_memory_capability.rs`、`db.rs` 迁移和测试代码里还有同类写法，它们不在消息发送或执行启动的热路径上，本次不改。
回执和执行台“排队中”的文案调整（之前讨论的方案 A）另行决定。

## 2. 测试

- 1.2：在 `context.rs` 的测试模块中新增一条测试，对 `capture_history_body_boundary` 使用的 SQL 执行 `EXPLAIN QUERY PLAN`，
  断言查询计划包含 `event_global_sequence_unique`，防止以后去掉条件又退回全表扫描。新增前先遵守
  [Rust 测试准入与退役门槛](../../development/testing.md#rust-测试准入与退役门槛)；如果现有测试能承载这条断言，就加到现有测试里。
- 1.1：不新增测试。运行现有的投递领取与 `delivery_batch.claimed` 刷新相关测试，确认通知照常发出。
- 本地执行 `cargo test -p rovai-core` 中受影响的模块，以及 `cargo clippy -p rovai-core`。

## 3. 验收

- 用开发构建（按 [本地工作流](../../development/local-workflow.md) 隔离数据目录）连续给空闲队员发 5 条消息，每条间隔 30 秒以上，
  `created_at → claimed_at` 均不超过 0.2 秒。
- 刷新行为不变：领取后，执行台和导航能看到新执行，不需要手动刷新。
- 历史搜索边界不变：执行上下文记录里的边界值与修改前的语义一致。

## 4. 实施结果

改动位于基于 `main@d4965ea42` 的当前工作区。领取后从本批新建的 Run 找到需要刷新的会话。准备上下文时通过部分索引读取现存事件的最大序号。查询计划断言加入了已有的跨会话历史边界用例。

以下 Rust 命令通过 9 项，覆盖 FIFO 领取、普通重投、刷新作用域、Mission 工作区准备和跨会话历史。

```sh
cargo test -p rovai-core --features slow-tests --lib -- \
  legacy_directory_stays_frozen_and_new_runs_use_live_activity \
  current_history_reads_live_state_without_id_guessing \
  cross_camp_read_uses_live_public_history_not_the_frozen_catalog \
  navigation_invalidation_ waiting_deliveries_create_no_run_until_fifo_batch_claim \
  user_continuation_reuses_waiting_inputs_and_claims_in_message_order \
  message_mutations_regroup_ordinary_retries_and_preserve_frozen_inputs \
  late_mission_preparation_cannot_erase_camp_deletion_cleanup_owner --test-threads=3
```

`cargo fmt --all --check`、`cargo clippy -p rovai-core -p rovai-host` 与 `pnpm docs:test` 通过。以下 Renderer 命令分别通过 235 项和 1 项，覆盖导航刷新、投递回执、执行出现和续做。

```sh
pnpm exec vitest run apps/desktop/src/renderer/src/App.test.ts \
  apps/desktop/src/renderer/src/ThreadNavigationPagination.test.ts \
  apps/desktop/src/renderer/src/ThreadWorkspace.delivery-receipts.test.ts
node --test --test-name-pattern='production conversation presence' scripts/lib/run-presence.test.mjs
```

自动验收使用 Debug `rovai-host`、约 132 MiB 的隔离数据库（32,768 条合成事件）及本地模拟 Codex Runtime。5 次公开消息投递均在队员空闲时发出，发送间隔约 31 秒。

| 投递 | `created_at` 到 `claimed_at` |
| --- | ---: |
| 1 | 33 ms |
| 2 | 48 ms |
| 3 | 60 ms |
| 4 | 40 ms |
| 5 | 31 ms |

每条投递都发出对应会话范围的 `delivery_batch.claimed` 通知。收到通知后，执行查询可读取新 Run，导航查询可读取对应会话。5 个 Run 均完成，各自记录的历史搜索上限与上下文记录写入前的最大事件序号一致。空表、全 NULL、数字与 NULL 混合三组查询结果也逐一核对相等。

---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: implemented
revision: 2
last_updated: 2026-12-05
---

# 项目级归档 R2

**建议：在侧栏项目菜单加一项「归档会话」，二次确认后一次归档该项目下全部普通会话，使命不动。**
Core 新增一条批量归档命令和一条批量取消归档命令，逐条复用现有单会话归档的事务逻辑。
不改 schema，不加一级入口，不改归档页。

- 分支 `rovai/project-archive`，基线 `main@a5ed0a7b4`。
- 交互稿：`docs/prototypes/project-archive-20261205/index.html`（Git 忽略，存放在主检出目录）。
  画面由生产 `BusinessApp` 渲染，建议侧补丁在同目录 `capture/apply-proposal.mjs`，夹具按 §3 语义实现了三个接口，可作为实现参照；
  补丁里组件之间用 `globalThis` 钩子连接，正式实现用 props。
- R2 处理了 Codex 对 R1 的协议评审（1 项 P1、4 项 P2），处理结果见 §9。

## 1. 参照：Codex app

- Codex 桌面端在项目菜单提供 **Archive chats**，一次归档该项目的全部会话；归档后项目留在侧栏，显示为空。
- Codex 的已知问题（[openai/codex#40667](https://github.com/openai/codex/issues/40667)）：之后移除这个空项目，会清掉已归档会话的项目归属。
  Rovai 的「从侧栏移除」只隐藏项目注册，不改 `camp.project_path`，归档页仍按原项目分组，所以没有这个问题。

## 2. 行为

| 项 | 规则 |
| --- | --- |
| 入口 | 已注册项目（含置顶项目）的「管理项目」菜单。放在「从侧栏移除」之前，与它同一分隔组。「快速对话」不支持整组归档 |
| 范围 | 该目录下全部 **Active、未归档、未进入删除流程、不属于使命** 的会话，包括侧栏还没分页加载出来的会话 |
| 置顶会话 | 一并归档。置顶记录保留，归档期间不显示，取消归档后回到原位置（现有单条行为） |
| 未发出的新会话草稿（Pending） | 跳过，留在侧栏。Pending 本来就不能归档（`camp.archive_requires_active`） |
| 使命 | 不动，使命板不变 |
| 执行 | 与单条归档一致：取消每个会话中 queued / running / waiting 的 Run、活动 Turn 和待派发 Delivery，停止渠道待处理入站 |
| 项目本身 | 保留在侧栏，组内显示现有空态「还没有对话」。要隐藏项目由用户再点「从侧栏移除」 |
| 菜单可用性 | 组内普通会话数为 0 时置灰（用导航快照现有的 `totalCount`，不另查） |

### 2.1 交互流程

1. 用户点「归档会话」后，先用 `threads.archive.projectCount`（§3.2）读出准确数量，再弹**二次确认**（与 Codex 一致）。
   读取只走一条带索引的 `COUNT`，不显示加载态；读取失败时按现有方式提示错误，不弹确认框；数量为 0 时提示「没有可归档的会话」，不弹确认框。
   确认框复用「从侧栏移除」的 `AppDialog` 结构：
   - 标题「归档“{项目名}”中的会话？」，说明「将归档 {N} 个会话。」；
   - 按钮「取消」（默认焦点）和「归档」。「归档」用普通主按钮，不用 `danger-button`：归档可以撤销，不是破坏性操作；
   - 提交期间「归档」显示 `BusyLabel`，两个按钮都禁用。成功后关闭；失败时保持打开，并按第 5 步提示错误。
   - 数量不用侧栏的 `totalCount`：它含 Pending 草稿，可能比实际多。
2. 确认后，如果当前打开的会话属于该项目，先走现有离开流程（`leaveActiveThread`，保存本机草稿），再提交命令。
   成功后的落点与单条归档相同：回到新建页。
3. 成功且归档数 > 0 时弹 Toast「已归档 N 个会话」，带两个操作：
   - **撤销**：用回执里的 `threadIds` 调批量取消归档，成功后提示「已取消归档」；
   - **查看**：进入「设置 → 归档」，类型选「对话」，项目筛选选中该项目。项目筛选只是这次跳转的初始状态，不写进导航历史；
     刷新或前进后退回到归档页时不带筛选。
4. 归档数为 0（并发下别处已经归档完）时不弹 Toast，侧栏照常刷新。
5. 失败时提示「归档失败：{原因}」。整条命令在一个事务里，失败不会出现部分归档。

其他窗口和 Web 端靠 `navigation.invalidated` 刷新。当前打开的会话被别处归档时，按现有流程离开工作区并提示。

## 3. Core

### 3.1 抽出单条逻辑

把 `thread_archive::change` 事务闭包里「改一条」的部分抽成
`fn set_archived(tx, thread_id, archive: bool, now, envelope) -> Result<bool>`，内容不变：
`stop_pending_inbound` → 写 `archived_at` → 归档时 `cancel_camp_work_in_transaction` → `append_domain_event(camp.archived / camp.unarchived)`。
单条命令和下面两条批量命令都调用它，单条命令的外部行为不变。

### 3.2 `threads.archive.project`

- 命令类型 `camp.archive_project`。封装沿用 `{ commandId, command }`，`command = { projectPath }`，`deny_unknown_fields`。
- 只接受 User actor，否则返回 `camp.archive_user_required`（沿用现有码）。
- 在同一个网关事务内选出目标，按 ID 升序逐条调用 `set_archived`，所有记录共用同一个 `archivedAt`：

  ```sql
  SELECT id FROM camp
  WHERE project_binding_kind = 'directory' AND project_path = ?1
    AND activation_state = 'active' AND archived_at IS NULL
    AND deletion_operation_id IS NULL
    AND NOT EXISTS (SELECT 1 FROM mission WHERE mission.camp_id = camp.id)
  ORDER BY id
  ```

  条件与导航的 `GROUP_KEY` / `ORDINARY_THREAD` 一致；不加 `CLIENT_VISIBLE` 里的草稿分支，因为 Pending 本来就要跳过。
- 返回 `applied`，payload 为 `{ projectPath, archivedAt, threadIds }`。没有匹配时 `threadIds: []`、`archivedAt: null`，仍是 `applied`。
  不要求项目已注册：路径匹配不到会话就是空结果。
- 相同 `commandId` 重放返回原回执，包括原 `threadIds`。
- 不设数量上限。耗时见 §3.6。
- 同时提供只读的 `threads.archive.projectCount({ projectPath }) → { count }`，与命令共用上面的筛选条件（抽成一个函数），走有界读队列。
  在 `request_uses_independent_read_queue` 里登记它的 Core 名 `camps.archive.projectCount`（见 §3.5），不排在写入后面。它只供确认框显示数量；确认后命令重新选取，二者之间被别处改动时以回执为准。

### 3.3 `threads.unarchive.batch`

- 命令类型 `camp.unarchive_batch`，`command = { threadIds: string[] }`，至少 1 个；去重后按 ID 升序处理。
- 每条调用 `set_archived(false)`。不存在、删除中或已经未归档的**跳过，不让整批失败**；Pending 不可能出现在归档回执里，不单独处理。
- 返回 `{ threadIds }`，只列实际改变的会话。
- 不限制必须来自同一个项目。目前只有撤销会调用它，不额外校验。

### 3.4 通知

两条命令在非重放、`threadIds` 非空时各发**一次**：

```json
{ "method": "navigation.invalidated",
  "params": { "reason": "threads.archive_changed", "scope": "all", "throughGlobalSequence": <n> } }
```

- 不带 `threadId`：`shouldRefreshActiveThreadForCoreEvent` 对不带 `threadId` 的事件会刷新当前会话，打开中的会话因此发现 `archivedAt` 并离开。
- 归档页（`invalidatesArchiveRecords`）、引用候选（`useReferencePicker`）和 `thread_reference` 都按 `reason` 匹配，不用改。
- 使命不受影响，不发 `missions.invalidated`。

### 3.5 路由

- 公开名 `threads.archive.project`、`threads.archive.projectCount`、`threads.unarchive.batch`；
  Core 通过 `thread_compat::stored_host_method` 收到的是 `camps.archive.project`、`camps.archive.projectCount`、`camps.unarchive.batch`，
  在 `application.rs` 现有 `"camps.archive" | "camps.unarchive" | "camps.archive.list"` 分支旁边加分发。
- 三个方法都要登记的位置：
  - Desktop main 的方法白名单（`apps/desktop/src/main/index.ts`）；
  - `packages/contracts` 的方法联合类型；
  - Web 客户端的 `WEB_OPERATIONS`（`apps/web/src/client.ts`）。Web 和 Desktop 共用 `BusinessApp`，不登记的话浏览器在发请求前就会拒绝；
  - `rovai-web/src/operations.rs` 的公开名和 Core 名两处映射。
- 两条写命令另外照现有写命令的惯例登记断线回执核对，读数量不登记：
  - Web 的 `RECONCILABLE_COMMANDS`；
  - Core `web_commands::reconcile` 的 `user!` 分支（`camps.archive.project`、`camps.unarchive.batch`）。

### 3.6 耗时（2026-12-05 实测）

在 `/tmp` 的代码副本里加一次性基准测试（不进仓库）：`seeded_runtime_database_owned`（生产同款 SQLite 设置）、release 构建，
同项目 N 个会话，另放 3000 个其他项目的会话。

| 会话数 | 现有单条命令逐个调用 | 提案：一个事务 |
| --- | --- | --- |
| 110 | 0.20–0.33 s | 0.12 s |
| 520 | 0.98–1.16 s | 0.55 s |
| 2020 | 3.7–3.8 s | 2.3 s |

- 每个会话约 1.1 ms，线性增长；选取和提交都在 3 ms 以内（走索引）。
- 时间主要花在两步：`cancel_camp_work_in_transaction`（约 0.5 ms，没有执行也要跑三条语句）和 `append_domain_event`（约 0.6 ms）。
- 常见项目（几十到两百个会话）在 0.25 s 以内，感觉不到等待。极端的两千个约 2.3 s，期间界面反应（交互稿「提交中」一帧）：
  - 确认框留着，「归档」显示转圈，「取消」和 × 不可点；遮罩挡住窗口其余部分，背后仍是原会话，侧栏不变；
  - 其他窗口和 Web 端的读写都要等这次事务：独立读队列只是不排在写入队列后面，读取仍要拿同一把数据库锁。
    侧栏刷新、打开会话、发消息、执行事件最多晚约 2 s，之后一次补上；
  - 完成后确认框关闭、落到新建页、侧栏刷新、弹 Toast。
- 没测到真正取消执行的开销：基准里的 Run 在测试环境下未保持活动状态。实际项目里同时在跑的会话很少，影响可忽略。
- 不做优化：常见规模感知不到。如果以后要压缩，最直接的是先一次查出有活动执行的会话，只对它们调用取消，可省约一半时间。

## 4. Renderer

- `ThreadNavigation.tsx` 的项目菜单加一项 `archive-threads`（图标 `archive`，文案「归档会话」）。
  点击后先读 `threads.archive.projectCount`，再打开确认框：在现有 `action` 状态上加一种 `{ kind: 'archive_project', project, count }`，
  复用「从侧栏移除」的 Dialog、`actionBusy` 和 `confirmProjectRemoval` 的写法。确认后通过新的 `onArchiveProjectThreads(project): Promise<boolean>` 回调交给 `BusinessApp`，
  返回 `true` 才关闭确认框；返回 `false` 或抛错都保持打开（抛错时按 `confirmProjectRemoval` 现有方式 `onError`）。
- `BusinessApp` 新增 `archiveProjectThreads(project)`，结构照搬 `changeArchive`：
  - 用 `project.projectPath` 作为写锁 key，防止连点；
  - 当前会话属于该项目时，先 `leaveActiveThread(apply)`，并在提交期间把它的 ID 放进 `archiveWrites`；直接返回 `leaveActiveThread` 的结果。
    它在草稿保存失败或 `apply` 抛错时已经提示过错误并返回 `false`，这里不再重复提示。不在该项目时直接 `await apply()` 后返回 `true`。
    否则 Core 的失效通知会先到，`setThreadSnapshot` 会按「在别处被归档」处理，多出一条「该会话已归档…」提示（见 `BusinessApp.setThreadSnapshot` 对 `archiveWrites` 的判断，与单条归档同理）；
  - 成功后弹 Toast。会话快照缓存由下面的通知处理统一清理，这里不单独删；
  - 撤销调用 `threads.unarchive.batch`，复用 `showUnarchivedToast` 的提示文案。
  - 「查看」照 `projectDefaultsFocus` 的写法：先设一个只在内存里的 `archiveProjectFocus = { projectKey, request }`，
    再 `desktopNavigation.push({ kind: 'settings', section: 'archive' })`。导航目标和历史校验都不改。
- `BusinessApp` 的 Core 通知处理：收到归档变更事件时，带 `threadId` 的照旧按 ID 删缓存；**不带 `threadId` 的清空 `campSnapshotCache`**。
  这样别的窗口做了项目级归档后，本窗口「后退」到已归档会话时不会先显示旧的缓存预览。
- `ArchiveSettings` 增加可选的初始项目筛选 `initialProjects`，只用于「查看」跳转，组件 `key` 带上 `archiveProjectFocus.request`。不改现有列表逻辑。
- 文案：`归档会话`、`归档“{0}”中的会话？`、`将归档 {0} 个会话。`、`没有可归档的会话`、`已归档 {0} 个会话`。

## 5. 测试点

Rust（`thread_archive.rs`，同一个测试里覆盖）：
1. 同一目录下 2 个普通会话 + 1 个使命 + 1 个 Pending + 1 个已归档 + 另一目录的 1 个会话：只归档那 2 个，`threadIds` 有序，`archivedAt` 相同；
2. 被归档会话的活动 Run 变为 cancelled，另一目录的 Run 不变（沿用现有 `archive_cancels_only_this_threads_work_at_commit` 的夹具，加一个同项目会话）；
3. 重放返回原 `threadIds`；再发一条新命令返回空列表；
4. 批量取消归档：含一个已删除 ID 和一个重复 ID，只返回实际恢复的会话，整批不失败；
5. 用第 1 条的数据调 `threads.archive.projectCount` 得 2，与命令回执的 `threadIds` 数量一致。

Renderer：
6. 项目菜单在 `totalCount = 0` 时置灰；
7. 点菜单项只读数量、打开确认框（显示该数量），不发命令；点「取消」不发命令；点「归档」后才发命令；数量为 0 时不打开确认框；
8. 当前会话属于该项目时先离开再提交（mock client 断言调用顺序）；回调返回 `false` 时确认框保持打开；
9. 收到不带 `threadId` 的归档变更事件后，会话快照缓存被清空。

Web：
10. 在现有 `camp-adapter` 测试里断言三个新方法能到达 transport。

无需迁移测试。

## 6. 已定事项（2026-12-05 用户确认）

1. **需要二次确认**，与 Codex 一致；说明只写将归档的数量（2026-12-05 用户追加，不写执行停止、使命影响等）。做法见第 2.1 节第 1 步。确认之后仍保留 Toast 的「撤销」。
   撤销能恢复会话，但被取消的 Run 不会恢复（单条归档也是这样）。
2. **「快速对话」不支持整组归档。**
3. **菜单文案用「归档会话」**，对应 Codex 的 Archive chats。

## 7. 不保证的边界

- 命令提交后才创建的会话不在本次范围内，留在侧栏。
- 撤销时如果某个会话已在归档页被删除或单独取消归档，会被跳过，Toast 仍显示「已取消归档」。
- 菜单是否置灰按 `totalCount` 判断，它含 Pending 草稿。项目里只剩草稿时菜单仍可点，点后提示「没有可归档的会话」。
- 确认框打开后别处又新建或归档了会话，确认框里的数量不会刷新，Toast 显示实际归档数。
- 大项目提交期间，其他窗口和 Web 端的读写会等到事务结束（§3.6），不为此改调度。
- 从「查看」进入归档页后刷新，项目筛选不保留。

## 8. 落地时同步的文档

- [Thread Archive v1](../../contracts/thread-archive-v1.md)：补「项目级归档」一节（两条命令、范围、回执、通知）。
- [设置工作区 brief](../../ui/surfaces/settings-workspace.md)：如果需要，补归档页的初始项目筛选。
- 不形成 `decisions.md` 条目：沿用已有归档语义，没有新的重要取舍。

## 9. R1 评审处理（2026-12-05）

| 评审项 | 处理 | 位置 |
| --- | --- | --- |
| P1 Web 客户端拒绝三个新方法 | 采纳：登记到 `WEB_OPERATIONS`，加适配器测试 | §3.5、§5 第 10 条 |
| P2 归档失败时确认框关闭 | 采纳问题，修法从简：回调返回 `leaveActiveThread` 的布尔结果，`false` 不关框；错误沿用现有提示，不在框内另做错误区 | §4、§5 第 8 条 |
| P2 「查看」进入后刷新丢页面和历史 | 采纳问题，修法从简：项目筛选不进导航历史，改用内存里的一次性状态（同 `projectDefaultsFocus`）；不扩展历史校验和目的地比较 | §2.1 第 3 步、§4、§7 |
| P2 别处批量归档后后退先显示旧缓存 | 采纳：不带 `threadId` 的归档变更清空快照缓存；本窗口也靠这条清理，去掉原先按回执逐个删 | §4、§5 第 9 条 |
| P2 Web 断线后拿不到整批撤销 | 采纳：两条写命令按现有写命令惯例登记回执核对，不加新机制 | §3.5 |
| §3.6 读取不等写入的说法 | 采纳更正：读取也要拿同一把数据库锁，归入 §7 | §3.6、§7 |

## 10. 实施结果（2026-12-05）

- Desktop 和 Web 已接通三个公开方法。确认框读取准确数量，提交时 Core 在同一事务中重新选取目标。撤销使用原回执里的会话 ID。接口、回执和通知已写入 [Thread Archive v1](../../contracts/thread-archive-v1.md#项目级归档)。
- 当前项目的会话在提交前保存草稿。保存或归档失败后确认框保留，成功时按实际归档数提示。「查看」为本次访问选中项目，离开归档页后再次进入时恢复默认筛选。
- 批量归档和撤销用一条全局通知清空会话快照缓存。离开会话页后，历史返回也从此缓存查找预览，避免在正式读取完成前显示已归档的旧内容。
- Rust 复用了现有归档事务测试，覆盖 §5 第 1–5 项。隔离 Core RPC 验证了归档和撤销各发一次通知，两条命令均可找回原回执，重放和空结果不发通知。
- Electron 通过生产 Renderer 验证了 §5 第 6–9 项、提交中按钮状态、撤销和一次性筛选。Web 适配器通过 §5 第 10 项，并覆盖两条写命令丢失响应后取回原回执。
- 回归检查使用 `cargo test --workspace`、`pnpm test` 和 `pnpm test:mission-board`。类型、构建和文档检查分别使用 `pnpm typecheck`、`pnpm build:desktop` 和 `pnpm docs:check`。

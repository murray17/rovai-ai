---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: accepted
revision: 3
last_updated: 2026-12-06
---

# 每个项目一份草稿 R3

**普通会话的未发送草稿不进侧栏。在同一项目里，「新对话」和队员「发消息」都回到这个项目的那一份草稿，没有才新建。历史上攒下的多份草稿不做专门处理，由同一条查找规则逐份带出。**

用户在 2026-12-06 提出：草稿是“我正在写的那一份”，同一个项目不应该有好几份，也不需要在侧栏里列出来。实施前，在草稿里打过字再点「新对话」，会另开一份，旧的那份带着「草稿」标签留在侧栏。本提案推翻 [V1.72-D11](decisions.md#v1-72-d11) 的“同一项目可有多份草稿”，并调整 [V1.72-D105](decisions.md#v1-72-d105) 的查找条件。使命不在本提案范围内。可用性和简洁性优先：不加迁移，不在 Core 加唯一约束，不为历史数据写专门分支。R1、R2 评审处置见 §7、§8。

## 0. 实施前的行为

- 「新对话」每次都新建 Pending Thread（[`requestNewConversation`](../../../apps/desktop/src/renderer/src/BusinessApp.tsx)），没有查找已有草稿这一步。项目行的 ✎、手机长按「新建对话」（`onCreateInProject`）以及团队页「新对话」也一样。
- 离开草稿时，没有内容的空草稿会被 `threads.discardPending` 删掉。有内容的草稿（正文、附件、引用、回复对象任一不为空，见 `hasPendingThreadDraftInput`）保存在本机，Core 写入客户端 presence。未改动过的 AI 创建队员预填不写本机，也不写 presence。
- 侧栏、分组计数和搜索都使用 `CLIENT_VISIBLE`（[`read_model/navigation.rs`](../../../crates/rovai-core/src/read_model/navigation.rs)）。这个条件会列出本客户端有 presence 的草稿，侧栏给它们加灰色「草稿」标签，并提供只含「标记未读」「复制会话 ID」「删除」的菜单。按 ID 读取（`navigation.threads`）也使用同一个条件。分组只要有一条会话，侧栏就会把当前打开的行追加进去（[`navigationGroupWindow`](../../../apps/desktop/src/renderer/src/ThreadNavigation.tsx)）。
- 队员「发消息」（`openMemberConversation`）先 flush 当前草稿，然后用 [`findPendingMemberDraft`](../../../apps/desktop/src/renderer/src/pending-thread-draft.ts) 在同一范围内找“最近编辑、有效名单恰好只有 X”的草稿，找不到就新建。它不跳转到已激活的一对一会话（[Composer Draft v24](../../contracts/camp-composer-draft-v24.md)）。
- 启动恢复位置只记录侧栏里能找到的草稿（`pendingDraftIsNavigable`）。

## 1. 规则

### 1.1 草稿的范围与可见性

1. **范围**：目录项目和快速对话各自是一个范围，按客户端区分。不同客户端（Desktop、Web、手机）的草稿互不可见，这一点和现在一样。
2. **项目的草稿**：本客户端、该范围内、Core 仍为 Pending、未归档且本机有内容的 Thread。同一范围里有多份时，取最近编辑的一份（本机草稿的 `updatedAt`，缺失时用 `lastActivityAt`，再相同则按 ID 排序）。查找逻辑沿用 `findPendingMemberDraft`，只去掉名单条件。首发已经成功的会话在 Core 里已是 Active，不会被找到。
3. **侧栏不显示草稿**：分组列表、分组计数、项目汇总和导航搜索只返回 Active Thread。侧栏追加当前打开的行时，只追加 Active 行。删除侧栏的「草稿」标签和 Pending 菜单分支。
4. **按 ID 读取不变**：`navigation.threads` 照常返回本客户端有 presence 的草稿。草稿查找和当前打开行的刷新都依赖这个读取。
5. **打开草稿时**：草稿没有选中的会话行，打开时不触发滚动或展开。项目行和收起的分区仍按现有规则跟随当前项目高亮。
6. **启动恢复**：不再把草稿写成恢复位置。删掉 `pendingDraftIsNavigable` 这个分支。
7. **删除草稿**：清空内容后离开，沿用现有的空草稿丢弃。不再提供其他删除入口。

### 1.2 入口

所有入口先 flush 当前草稿（沿用 `threadWorkspaceRef.current?.flushPendingDraft()`），然后查找该范围的草稿。

| 入口 | 范围 | 有草稿时 | 没有草稿时 |
| --- | --- | --- | --- |
| 「新对话」（顶部按钮、快捷键、手机抽屉）、项目 ✎、长按「新建对话」 | 当前项目，或入口所在的项目 | 打开草稿，名单不变 | 按默认设置新建（现状） |
| 团队页「新对话」(团队 T) | 当前项目 | 打开草稿，名单换成 T | 新建，名单为 T（现状） |
| 队员「发消息」(X) | 沿用 D105：卡片用来源会话的项目，资料页用当前项目 | 打开草稿，名单换成只有 X | 新建，名单只有 X（现状） |
| AI 创建队员 | 快速对话 | 不变，总是新建带预填的草稿 | 同左 |

1. **找到的就是当前打开的草稿**：不重新打开，只聚焦输入框，需要时原地换名单。
2. **没有找到就新建**：包括当前停在空草稿或未改动的预填页的情况。原页按现有规则在离开时丢弃。不另设“停在原页”的规则。
3. **换名单**：效果和用户在选人气泡里点 X 的名字（或选中团队 T）完全一样，调用托盘的 `changeRoster`，写入 `pendingRoster`（`explicit: true`）。正文、附件、引用和回复对象不动。名单和默认不同时，「设为默认」照常出现。
   - 目标是当前打开的草稿：通过 `ThreadWorkspace` handle 新增的 `setPendingRoster(roster)` 调用 `changeRoster`。
   - 目标没有打开：名单作为 `activateThread` 的选项传入，同时带上已有的 `stayOnOpenFailure: true`，不先显示缓存快照，等 Core 读取成功才切换页面。打开前不写任何东西，本机草稿载入完成（`draftLoadState` 变为 `ready`）后，托盘调用一次 `changeRoster`。打开失败或来源页离开失败时，用户留在原页，目标草稿保持原样。目标已经不是 Pending 时，托盘不会挂载，名单自然不生效。
   - 正文里已有 @Y 而 Y 不在新名单中时，和用户在托盘里手动去掉一位被 @ 的人一样。发送区提示“Y还没加入这次对话。请加入，或删除对该队员的提及。”，并给出「加入对话」按钮。
4. **AI 创建队员保持不变**：它的预填引导句是这个入口的全部用途，复用已有草稿会覆盖用户写的正文。用户改过预填之后，它就成为快速对话里最近编辑的那份草稿。
5. **查找失败**：`navigation.threads` 读取失败时，沿用现在「发消息」的处理方式：显示 `thread.open` 错误，不新建。本机草稿无法解析（`UnsupportedComposerDocumentError`）时跳过这一份，和现在一样。

### 1.3 历史草稿

不写专门的处理。升级后：

1. 所有草稿都从侧栏消失，包括历史草稿，内容都还在本机。
2. 入口打开最近编辑的那份。这份发出或清空之后，下一次打开次新的一份，直到只剩一份或者没有。

不采用的做法：
- **历史草稿继续在侧栏显示**：要区分新旧草稿，需要专门的标记和分支。
- **每个项目只保留最近一份，其余删除**：会丢掉用户写过的内容。
- **合并多份草稿的正文**：合出来的内容没法直接用，逻辑也复杂。

## 2. 实现

### 2.1 Core

1. 在 `read_model/navigation.rs` 增加列表条件 `camp.activation_state = 'active'`，加到 `load_navigation_group`、`navigation_group_count`、`load_navigation_groups` 的 `visible` 和 `navigation_search.rs` 的列表查询里。`load_navigation_rows`（按 ID 读取）继续只用 `CLIENT_VISIBLE`。
2. 不加迁移，不改表结构，不改 presence、`threads.discardPending` 或启动清理。presence 仍然负责保护有内容的草稿不被清理，并让按 ID 读取能返回它。
3. 线上 `schemaVersion` 不变，只是列表里不再出现 `activationState: "pending"` 的行。

### 2.2 Renderer

1. `pending-thread-draft.ts`：`findPendingMemberDraft` 改名为 `findProjectDraft(client, projectPath)`，删掉名单过滤和每份草稿的 `threads.open` 调用。
2. `BusinessApp.tsx`：新增一个 `openProjectDraft(scope, roster?)`。它负责 flush 当前草稿、查找草稿，然后原地聚焦、打开草稿或新建。「新对话」、`onCreateInProject`、团队页「新对话」和 `openMemberConversation` 都改为调用它，新建分支沿用各自现有的 `createThread` 参数。
3. `activateThread` 增加一个名单选项，经快照交给 `PendingThreadControls`。带名单打开时同时传 `stayOnOpenFailure: true`。本机草稿载入完成后，托盘调用一次 `changeRoster`。`ThreadWorkspace` 的 handle 增加 `setPendingRoster(roster)`，用于原地换名单。
4. `ThreadNavigation.tsx`：`navigationGroupWindow` 追加当前行时加上 `activeRow.activationState === 'active'` 的条件。删除 Pending 菜单分支和「草稿」标签。
5. `BusinessApp.tsx`：`visitThreadId` 在 Pending 时为 `null`，打开草稿不触发自动定位。删除 `pendingDraftIsNavigable`，Pending 一律不提交恢复位置。

### 2.3 文档

- `decisions.md` 新增 V1.72-D111，推翻 D11 的多份草稿，并调整 D105 的查找条件。
- 合同：
  - 新增 Pending Camp Activation v6：继承 v5，替换 v4 的 “Each click creates an independent Thread ID; a project may contain multiple unsent drafts” 和 Pending 进入导航的规则。
  - 新增 Camp Composer Draft v25：替换 v24 的查找顺序。
  - 新增 Navigation Read v3：列表和计数只返回 Active，按 ID 读取不变。
  - 新增 Navigation Search v2：替换 [v1](../../contracts/navigation-search-v1.md) 中“返回本客户端可见的 Pending”这一条。
  - 同步更新[合同索引](../../contracts/README.md)和[当前决定导航](../../decisions/CURRENT.md)。
- 架构与界面说明：更新 `camp-activation-lifecycle.md` 的 Invariants、`foundational-invariants.md` 和 [`camp-composer-draft.md`](../../architecture/camp-composer-draft.md) 中“同一项目可有多份”的表述，[`camp-open-read-path.md`](../../architecture/camp-open-read-path.md) 中冷启动恢复草稿的说明，以及 `app-shell-navigation.md`、`conversation-workspace.md` 中有关草稿行和「发消息」的描述。

## 3. 对现有用户的影响

- 升级后侧栏里的「草稿」行全部消失，内容没有丢。用户通过「新对话」或「发消息」回到草稿。发布说明要写一句：“未发送的草稿不再显示在侧栏，点「新对话」即可继续”。
- 同一项目里存过多份草稿的用户，发出一份后再点「新对话」，可能看到一份更早的草稿，而不是空白页。每份旧草稿最多出现一次，不要的话清空即可。
- 习惯从侧栏菜单「删除」草稿的用户，改为清空后离开。

## 4. 不保证的边界

1. 在托盘里把草稿换到一个已经有草稿的项目，这个项目会暂时有两份草稿。入口打开最近编辑的那份，另一份之后再出现。不为此加冲突处理。
2. AI 创建队员改过预填之后，快速对话里可能有两份草稿，处理方式同上。
3. 不同客户端各有各的草稿，不合并，也不提示。
4. 草稿没有选中的会话行，位置靠页面本身（无标题的托盘页）辨认，和现在的空草稿一样。项目行或收起的分区可能按当前项目高亮。不给「新对话」按钮加激活态。
5. 在只改了名单、没打字的空草稿上点「新对话」：同范围还有一份有内容的草稿时，打开那份；查找落空时，换成一份按默认名单新建的空草稿，名单改动不保留。后者和现状一样。
6. 升级前已把某份草稿记为恢复位置的用户，启动时会照常打开那份草稿。这正是用户离开时所在的位置。之后打开任何 Active 会话就会更新恢复位置，草稿发出或丢弃后按现有规则回退。不为此加启动分支。
7. 尚未完成旧项目登记的老用户，如果某个目录只有草稿、没有 Active 会话，这个目录不会被登记进项目列表。重新添加该目录后，入口照常能找回草稿。
8. 本机草稿格式不兼容（比如从新版本降级）时，查找会跳过它，入口新建空白草稿，和现在的「发消息」一样。

## 5. 测试

只改现有用例的断言，不新增 Rust 测试 owner（见 [Rust 测试准入](../../development/testing.md#rust-测试准入与退役门槛)）。

- Rust：
  - `pending_thread_draft::pending_draft_presence_survives_restart_and_fences_cleanup_until_clear_or_activation`：两份草稿有 presence 时，`navigation_snapshot` 不再列出它们（原断言 `total_count == 2`）。改为断言按 ID 读取对本客户端返回两份，对 Web 客户端不返回。命令：`cargo test -p rovai-core --lib pending_draft_presence_survives_restart`。
  - `navigation_search::navigation_names_and_messages_share_thread_visibility`：本客户端的期望结果去掉 `pending`。命令：`cargo test -p rovai-core --lib --features extended-tests navigation_names_and_messages_share_thread_visibility`。
- Vitest：
  - `pending-thread-draft.test.ts` 中“reuses the most recently edited visible solo draft”改为不看名单，取最近编辑的一份。
  - `navigationGroupWindow` 的现有用例补一条：当前行是 Pending 时不追加。
- 隔离 Electron（`pnpm test:member-creation`，`pending-draft-main.cjs`）：
  1. 新对话输入文字，再点「新对话」：回到同一份草稿，Thread ID 不变。展开含 Active 会话的同一分组，等刷新完成后，侧栏里没有这份草稿。
  2. 同一项目预置两份草稿：入口打开较新的一份；发出后再点「新对话」，打开较旧的一份。
  3. 草稿打开时对 X 点「发消息」：同一份草稿，名单换成 X，正文保留。草稿没打开时从资料页点「发消息」：结果相同。原稿 @Y 时，发送区出现“Y还没加入这次对话”的提示和「加入对话」按钮。
  4. 先打开过目标草稿（让它有缓存快照），再从资料页点「发消息」，并模拟目标读取失败：留在资料页，目标草稿的名单仍是原值。来源页保存失败时结果相同。
  5. 未改动的 AI 创建队员预填页点「新对话」：打开快速对话已有的草稿。
  6. 「项目」分区收起时打开草稿：分区保持收起。

## 6. 不做

- 不在 Core 加“每项目一份”的约束或迁移。
- 不改 AI 创建队员的入口。
- 不给草稿页加侧栏高亮或「新对话」按钮激活态。
- 不为历史草稿、旧恢复位置、未登记项目和不兼容草稿写专门分支。
- 不改使命。

## 7. R1 评审处置

| # | 评审意见 | 处置 |
| --- | --- | --- |
| 1 | 按 ID 刷新取回草稿，侧栏把它追加进分组并高亮 | 采纳。`navigationGroupWindow` 只追加 Active 行（§1.1 第 3 条、§2.2 第 4 条），验收场景 1 覆盖 |
| 2 | 换成只有 X 后，原稿的 @Y 让发送按钮禁用 | 沿用 `pendingRecipientIssue` 和现有加入操作。发送区提示 Y 还没加入这次对话，并提供「加入对话」按钮，和手动在托盘去掉被 @ 的人一致（§1.2 第 3 条），验收场景 3 覆盖 |
| 3 | 先写名单再打开，打开失败时名单也被改掉 | 采纳。名单随 `activateThread` 传入，草稿载入后再由托盘写入（§1.2 第 3 条），验收场景 4 覆盖 |
| 4 | 原地复用会停在未改动的预填页，或停在刚首发成功的会话 | 换成更简单的修法。删掉“当前是空草稿就停在原页”的规则，没找到就新建（§1.2 第 2 条）。未改动的预填没有本机草稿，首发成功的会话在 Core 已是 Active，查找都不会命中，不需要预填状态和首发回执两个排除判断。验收场景 5 覆盖 |
| 5 | 旧恢复位置是草稿时，启动仍会打开它 | 不改。打开的是用户离开时所在的草稿，不是错误，记入 §4 第 6 条 |
| 6 | 只有草稿的未登记目录会消失；不兼容草稿被静默跳过 | 不改。两者都需要旧版本或降级这些前提，前者重新添加目录即可找回，后者和现在的「发消息」一致。记入 §4 第 7、8 条，不为历史数据加分支 |
| — | 文档清单漏了 Navigation Search v1、Composer 架构、冷启动读取、合同索引和当前决定导航 | 采纳（§2.3） |
| — | Rust 命令写法错误 | 采纳，分开运行，搜索用例加 `extended-tests`（§5） |

## 8. R2 评审处置

| # | 评审意见 | 处置 |
| --- | --- | --- |
| 1 | `activateThread` 默认先显示缓存快照并挂载托盘，此时写名单，读取失败后名单已被改 | 采纳。带名单打开时复用已有的 `stayOnOpenFailure: true`，本机草稿载入完成后写一次名单（§1.2 第 3 条、§2.2 第 3 条）。验收场景 4 先制造缓存再模拟读取失败 |
| 2 | 不追加草稿行，项目行和收起分区仍可能高亮 | 采纳措辞，不改代码（§1.1 第 5 条、§4 第 4 条） |
| 3 | §4 第 5 条缺前提 | 采纳（§4 第 5 条） |

## 9. 实施与验收

2026-12-06，R3 已在 `rovai/single-draft` 实施。[D111](decisions.md#v1-72-d111) 记录采纳决定，中英文用户说明见[发布说明](../../../build/release-notes.md)。

| 验证 | 结果 |
| --- | --- |
| `pnpm test:rust:pr` 和 §5 两条定向 Rust 命令 | 工作区通过。按 ID 重启找回两份草稿、另一客户端隔离、项目汇总与分页清零、名称与消息搜索过滤均通过。 |
| `pnpm exec vitest run` | 291 个文件通过，3,524 项通过，2 项跳过。草稿排序、时间回退、名单无关、格式不兼容和侧栏补行均有断言。 |
| `pnpm test:member-creation` | 6 组通过，使用临时 Electron 用户目录和内存传输。覆盖 §5 的 6 个场景，以及来源页保存失败、窗口重建、切换名单后保留 @、引用和附件、在原 Thread 按新名单首发。 |
| `pnpm test:navigation-shell` | 使用原生输入验证侧栏。分组已有 Active 行时，按 ID 读到的当前 Pending 草稿仍然隐藏。 |
| `pnpm typecheck`、`pnpm build:desktop`、`cargo fmt --all --check`、`pnpm docs:check` | 通过。 |

另行运行的 `pnpm test:startup-presentation` 在“主页面收起侧栏后只显示展开按钮”处失败。在未改动的基线 `5cac3b7b5` 上运行同一启动套件，复现了相同断言。

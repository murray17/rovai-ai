---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: accepted
revision: 4
last_updated: 2026-12-05
---

# 侧栏分区收起、会话行操作与项目状态提案 R4

用户对照 Codex App 的侧栏，提出「置顶」「项目」两个分区也要能点击收起。逐帧看稿时又定下几项：会话行悬停直接给「置顶」「归档」两个按钮，折叠的项目要像会话行一样显示未读和运行状态，统一几处偏粗的图标，并放宽侧栏的最大宽度。下文均为用户在 2026-12-05 逐帧确认过的结果。交互稿（Git 忽略、仅本机）：`docs/prototypes/sidebar-section-collapse-20261205/index.html`，共 8 个场景，日夜各一套，共 116 帧。画面采自 `8ed7b06dc`，由生产 `BusinessApp` 在夹具里渲染，建议一侧打了 `capture/apply-proposal.mjs` 补丁。评审处置见 §7（R1）、§8（R2）和 §9（R3）。

## 0. 现状

- 「置顶」「项目」只是 12px 的静态小标题，只能逐个折叠 Project。[分区标题](../../../apps/desktop/src/renderer/src/ThreadNavigation.tsx) · [侧栏规则](../../ui/components/app-shell-navigation.md#项目置顶与排序)
- 会话行悬停只显示 `···`，置顶和归档都要先开菜单再选。菜单已支持右键、长按、Shift+F10 和 ContextMenu 键（`useNavigationPressMenu`）。草稿（`pending`）的菜单只有「标记未读」「复制会话 ID」「删除」。归档成功后有「已归档 · 撤销 · 查看」提示。
- Project 行没有任何状态，折叠后里面有新回复或正在运行都看不出来。Core 的分组只返回 `totalCount` 和前 N 条会话。Run 状态变化和查看回执发出的是单行失效（`scope: "camp"`），Renderer 只重读那一行。Agent 在运行中途发的公开回复只发 `thread.messages.changed`，侧栏不处理这个事件，会话行的蓝点要等下一次导航读取才出现。[导航读取合同](../../contracts/navigation-read-v1.md#read-scopes) · [失效范围](../../../crates/rovai-core/src/application.rs) · [刷新器](../../../apps/desktop/src/renderer/src/navigation-window-reader.ts)
- 「项目」的 `＋` 是 17px 的全角文字字形，比旁边 1.7 描边的 ✎ 粗一圈。`···` 的圆点半径为 1.8。置顶图钉的针头是窄梯形，15px 下比 🗄 局促。
- 侧栏可调宽度为 200–420px（`NAVIGATION_MAX_WIDTH`），并给内容区保留 600px。

## 1. 规则

### 1.1 分区收起

1. 「置顶」「项目」标题整行是一个 `button`，带 `aria-expanded`，点一下收起或展开整个分区。字号、颜色和位置不变，悬停或键盘焦点时文字变为 `--ink`。
2. 展开时，箭头 ⌄ 只在悬停或键盘可见焦点时出现。收起后 › 常驻。箭头 12px、1.7 描边，紧跟在文字后面，收起时旋转 −90°，减少动态效果时不做过渡。
3. 「项目」的 `＋` 是独立的兄弟按钮，不放在标题按钮里，点它不会触发收起。收起后悬停照样可以添加工作目录。`＋` 只在悬停或键盘可见焦点（`:has(:focus-visible)`）时显示，原来的 `:focus-within` 会让鼠标点完标题后 `＋` 一直显示。
4. 「快速对话」属于「项目」分区，随分区一起收起，空状态文案也一起隐藏。
5. 收起只是不渲染分区内容。各 Project 的展开状态、「查看更多」的条数和在途读取都保持不变，刷新照常进行。「置顶读取失败，重试」不随分区收起。
6. 收起状态是本机布局偏好，键为 `rovai.navigation-sections.v1`，值为 `["pinned"|"projects"]` 数组，读取失败按全部展开处理。重新打开 App 后保持收起状态，但 §1.2 的自动定位仍会展开分区。手机抽屉和 Web 用同一套逻辑。
7. 「项目」收起时用 `＋` 添加工作目录，目录保存成功后展开该目录所在的分区（目录已是置顶项目时展开「置顶」）。取消或失败时保留原状态。`openProject` 改为返回是否保存成功。

### 1.2 选中承接与自动定位

1. 所选普通会话所在的分区被收起时，由分区标题承接选中底色（`--surface-selected`，同 Project 行的 `data-highlighted`），标题按钮的 `aria-description` 为「所选会话：<标题>」。所在分区的判定：单独置顶的会话或所属 Project 已置顶，属于「置顶」，其余属于「项目」。同一侧栏仍至多一项标为当前页。手机抽屉不承接，沿用透明项目行。
2. 进入会话的那一刻（点击、后退/前进、搜索、启动恢复），如果它所在的分区是收起的，先展开分区，再沿用现有规则展开所在 Project 并就近滚动。这一步只在 `activeRowReveal` 为 `pending` 时执行，用户之后手动收起不会被撤回。单独置顶的会话原本不触发自动定位，现在它所在的「置顶」收起时也要展开。
3. 置顶或取消置顶**保存成功后**，按最终归属展开目标分区，并写回偏好：
   - 置顶会话或置顶 Project：展开「置顶」。
   - 取消置顶会话：所属 Project 仍是置顶的，展开「置顶」，否则展开「项目」。
   - 取消置顶 Project：展开「项目」。

   保存失败不改变分区状态。实现上 `toggleNavigationPin` 改为返回是否保存成功，失败分支仍只显示错误。

### 1.3 会话行悬停操作

1. 桌面精细指针（`(hover: hover) and (pointer: fine)`）下，可归档的会话行（`activationState === 'active'` 且未归档）在悬停、键盘可见焦点进入该行或菜单打开时，行末显示两个 26px 按钮：「置顶 / 取消置顶」「归档」，不再显示 `···`。选中的会话同样只在这些情况下显示，不常驻。
2. 草稿（`pending`）不显示置顶、归档快捷按钮，保留原有的悬停 `···` 和完整菜单（标记未读、复制会话 ID、删除）。
3. `···` 保留在 DOM 里，用 `visibility: hidden` 隐藏，作为键盘打开菜单时的定位锚点。完整菜单走右键、长按、Shift+F10 和 ContextMenu 键，内容不变，仍含「置顶」「归档」。
4. 行主按钮和两个新按钮共用同一个键盘菜单入口（Shift+F10、ContextMenu 键），菜单都从行末锚点打开，Esc 回到原焦点。
5. 归档立即执行，沿用现有的「已归档 · 撤销 · 查看」提示，不加确认。
6. 有未读或运行状态时，不悬停显示状态簇。悬停、焦点或菜单打开时隐藏状态簇，显示按钮（沿用现行规则）。
7. 按钮只在悬停的那一行占位：标题尾部内边距由 32px 扩到 58px，平时不占位，标题宽度和现在一样。
8. 粗指针宽屏和手机抽屉保持现状，不在本提案范围内。

### 1.4 图标

1. **置顶**：斜置图钉，即标准圆顶图钉以中心旋转 45°。15px、1.7 描边、灰色（`--muted`），和 🗄 同色同大。行上按钮、会话菜单「置顶」、项目菜单「置顶项目」统一使用。
2. **取消置顶**：同一斜钉，加一道从针颈穿过、不旋转的斜杠（`m2 5 17 17`）。图钉在斜杠经过处留 3.2px 的缝，针头保持完整，仍为灰色。悬停按钮表达的是动作，「已置顶」由所在分区和标题左侧的对话图标表达，不用深色或实心表示状态。
3. **`＋`**：改为 `NavigationIcon` 的 `plus`（`M12 5v14M5 12h14`），15px、1.7 描边，和 ✎ 同大同粗。
4. **`···`**：`MoreMenuIcon` 的圆点半径 1.8 → 1.5，项目行与会话消息上的 `···` 同时生效。

### 1.5 Project 行状态

1. 折叠的 Project 和「快速对话」在行末显示分组状态：有未读显示 7px 蓝点（`--conversation-unread`），有运行显示中性运行环，两者都有时并列。槽位、间距、尾部内边距（32px / 44px）与会话行相同。展开时不显示，由会话行各自显示。
2. 悬停、键盘可见焦点或菜单打开时隐藏状态。Project 显示 `···` ✎，「快速对话」只有 ✎。离开后恢复。
3. 「单独置顶的会话不计入所属 Project」，未读和运行都按这一条处理。这样展开 Project 后，看到的子行与折叠时的状态一致。
4. **Core** 为每个分组返回两个计数，口径与逐行推导相同：
   - `unreadThreadCount`：组内可见普通会话中，`latestCompletionGlobalSequence > lastSeenGlobalSequence` 的会话数。
   - `runningThreadCount`：组内有 `queued`、`running`、`waiting` Run 的会话数，含经 `camp_turn` 关联的旧 Run。

   同一会话可以同时计入两项。
5. **Renderer** 在「已加载行」上合并本机状态。「已加载行」指本组原始前缀、当前可见的单独置顶行（`pinnedThreads`，已过滤归档）和当前补显行，按 Thread ID 去重。已归档的置顶摘要虽为撤销归档而保留，但不参与扣除。
   - 未读数：从 Core 未读数中扣除这样的已加载行——Core 判为未读，并且被本机「标记已读」覆盖或已单独置顶。差值大于 0，或者某条未单独置顶的已加载行有 `manualUnread` 或未查看的执行中断，即为未读。
   - 运行数：从 Core 运行数中扣除 `marker === 'loading'` 的单独置顶已加载行，差值大于 0 即为运行中。
6. Core 缺少这两个字段时（旧 Core），只按已加载行计算。`0` 是有效结果，不触发回退。
7. 刷新：Core 发来的单行失效（`scope: "camp"`，包括 Run 状态变化、查看回执、投递认领）在 Renderer 改为按所属组刷新。`navigation-window-reader` 的 `invalidate` 中，这类事件改走现有的 `groupThreads` 路径，重读该行、该组窗口和计数，只改一行。串行、水位与版本比较沿用现有协调器，不新增机制，20 秒全量轮询仍作兜底。Core 在 `MessageChanges::commit` 成功后，为本批每个有消息变更的 Thread 追加一条单行导航失效（`reason: "thread.messages.changed"`，`scope: "camp"`），不看 `indexChanged`。Agent 公开回复记录的是 `indexChanged = false`，这样运行中途的回复也会进入同一组刷新。`message_changes::record` 共 11 处调用，都是实际的消息写入，没有高频路径，编辑、撤回多出的一次组刷新可以接受。这同时修正了会话行蓝点迟到的现有问题。
8. 读屏：项目行的可访问名称按来源追加状态，文案沿用会话行：「已标记未读」「有新回复」「有未查看的执行中断」「正在运行」。只有回复水位确实未读时，才播报「有新回复」。

### 1.6 侧栏宽度

`NAVIGATION_MAX_WIDTH` 420 → 520。`navigationMaxWidth` 仍为 `min(上限, 视口 − 600)`，最小窗口 1040px 时上限为 440。默认 270px、最小 200px、双击复位、键盘调宽和拖拽折叠都不变。已保存的宽度不受影响。

## 2. 逐处改动

| 位置 | 改动 |
| --- | --- |
| `crates/rovai-core/src/read_model.rs`、`read_model/navigation.rs` | 两种分组结构增加 `unread_thread_count`、`running_thread_count`（camelCase 输出）。`load_navigation_groups` 的分组计数查询 `LEFT JOIN camp_view_state`，在同一 `GROUP BY` 里加 `SUM(camp.navigation_completion_sequence > COALESCE(v.last_seen_global_sequence, 0))`。运行数从活跃 Run 侧取：把 `load_rows` 里两条 `agent_run` 路径改写为按 `{GROUP_KEY}` 统计 `COUNT(DISTINCT camp.id)`，并加上请求的 `groupKeys` 过滤与同样的可见性、普通会话条件。都在现有事务里完成，不读 `event_log`。`navigation.groupCamps` 和 `schemaVersion`（仍为 4）不变。 |
| `packages/contracts/src/index.ts` | 两个分组类型增加可选的 `unreadThreadCount?: number`、`runningThreadCount?: number`。 |
| `docs/contracts/navigation-read-v2.md`（新） | 以 v1 为基础，写明两个字段的口径、可选性和 Renderer 合并规则（§1.5），线上 `schemaVersion` 保持 4。按[合同升版规则](../../contracts/README.md)更新当前与历史索引，v1 标为 superseded。 |
| `crates/rovai-core/src/message_changes.rs` | `commit` 发送 `thread.messages.changed` 时，对本批每个 Thread 追加 `navigation.invalidated`（单行，见 §1.5 第 7 条），不新增字段。 |
| `navigation-window-reader.ts` | `invalidate` 中 `scope === 'camp'` 改为 `pending.groupThreads.add(threadId)` 并刷新（§1.5 第 7 条）。 |
| `BusinessApp.tsx` | `toggleNavigationPin` 与 `openProject` 返回 `Promise<boolean>`（是否保存成功）。 |
| `ThreadNavigation.tsx` | 分区收起状态与偏好读写，标题按钮，承接（`activeSection` / `sectionHighlighted`），`activeRowReveal` 先展开分区，`togglePin` 成功后按 §1.2 第 3 条展开。`ThreadRow` 的两个悬停按钮，`onKeyDown` 接 `pressMenu.rowProps.onKeyDown`。`ThreadGroup` 的状态簇与可访问名称，按 §1.5 合并已加载行。置顶读取错误移到收起条件外。 |
| `styles.css` | 标题按钮、箭头、承接底色、`＋` 显示条件。会话行按钮放在精细指针媒体查询内（含 `···` 隐藏与 58px 内边距）。Project 状态簇与悬停隐藏。 |
| `SidebarMenuIcon.tsx` | `pin` 改为斜钉，`filled` 时画取消置顶。遮罩 id 用 `useId`，放在所有提前返回之前。`MoreMenuIcon` 圆点 r 1.5。 |
| `NavigationIcon.tsx` | 新增 `plus` 和 `chevron-down`。 |
| `navigation-layout.ts`、`navigation-layout.test.ts` | 上限 520，测试里的 420 期望同步更新。 |
| `docs/ui/components/app-shell-navigation.md` | 按 §1 更新「统一侧栏结构」「调宽与完全折叠」「项目、置顶与排序」「会话行、菜单与未读」。 |

## 3. 对现有用户的影响

- 首次升级时所有分区都是展开的，看到的列表和现在一样。
- 桌面会话行悬停时的 `···` 换成两个按钮，右键菜单内容不变。触屏和手机不变。
- Project 行只在折叠时多出状态显示。
- Run 状态变化和查看回执改为刷新整组：每次多读该组 5 条和计数，走的都是现有的组读取路径。
- 远程 Host 的 Core 较旧时，Project 状态只按已加载行计算，不会报错。
- 侧栏可以拖得更宽，已保存的宽度不变。

## 4. 不保证的边界

- 「标记未读」和执行中断提醒只存在本机或通知模块里，只计入已加载的行。会话在加载窗口之外时，折叠的 Project 不会因为它亮蓝点。
- 「标记已读」的扣除同样只覆盖已加载的行。被标记已读的会话之后掉出窗口、Core 的查看水位又没推进时，折叠的 Project 仍显示蓝点，直到打开该会话或它回到窗口内。
- 单行回执和所属组刷新之间，项目状态可能短暂显示上一次结果。
- 项目汇总覆盖当前页之后的会话，展开后可能还要点「查看更多」才能找到对应行。
- 「置顶」「项目」分区标题收起后，不显示分组状态汇总，本轮不做。

## 5. 测试点

- **Core**：并入 `navigation.rs` 现有的 extended 用例，不新增测试文件。
  - 造未读、已读、运行、同一会话既运行又未读、经 `camp_turn` 关联的旧 Run、归档与删除受理各一，分别断言两个计数。逐行 `marker` 优先返回 `loading`，所以「既运行又未读」要单独断言查看水位。
  - 在现有查询成本测试里加一条：其他项目有大量活跃 Run 时，只请求目标组也只统计目标组，且不读 `event_log`。
- **Renderer 单测**：
  - 分区偏好解析，非法值回退为全部展开。
  - 承接分区判定：单独置顶、置顶 Project 内的会话、普通会话、快速对话。
  - Project 状态合并：按 ID 去重；扣除本机已读覆盖和单独置顶的行；已归档的置顶摘要不扣除（同组 A、B 各有未读，置顶 A 后归档 A，项目仍为未读）；`manualUnread` 与中断计入；缺字段时回退，`0` 不回退。
  - `scope: "camp"` 失效会读取所属组。
  - Core：走真实的 Agent 公开发送路径，原消息事件保留 `indexChanged = false`，断言同一次提交发出该 Thread 的单行导航失效。
  - `navigationMaxWidth` 新上限。
- **`pnpm test:navigation-shell`**：
  - 收起和展开，偏好跨重载保持；后退进入收起分区时自动展开。
  - 置顶成功后展开目标分区；保存失败不展开；会话与所属 Project 都置顶时，取消会话置顶仍留在「置顶」。
  - `＋` 鼠标点击后不常显；「项目」收起时添加目录成功会展开，取消不展开。
  - 草稿行悬停仍显示 `···`，菜单可删除。
  - 会话行悬停按钮；在行主按钮、「置顶」「归档」三个焦点位置分别用 Shift+F10 和 ContextMenu 键打开菜单。
  - 拖到 520px。

## 6. 验收

按[独立 UI 验收](../../development/ui-acceptance.md#独立-ui-验收)，在 1440×920 与 1040×700 下，日夜两套主题对照交互稿逐场景核对：

1. 收起置顶：悬停 ⌄、收起后 › 常驻、重新打开 App 后保持。
2. 收起项目：`＋` 与箭头互不干扰，快速对话随之收起。
3. 选中承接与定位：标题承接底色，后退时自动展开。
4. 收起时置顶：点 📌 后「置顶」自动展开。
5. 图标粗细：放大比较 `＋`、`···` 与 ✎、🗄。
6. 会话行操作：置顶行显示斜钉加斜杠，右键菜单完整，归档后出现提示。
7. 侧栏最宽：520px，长标题，内容区完整。
8. 通知与悬停：未读会话与折叠的 Project 在悬停时隐藏状态、显示按钮。另验收：在未加载的第六条会话上开始 Run、Agent 运行中途用 `rovai send --public-only` 发进度（Run 仍在运行、轮询尚未发生时，项目同时显示运行环和蓝点）、打开最后一条未读会话后，折叠 Project 的状态都能及时更新；置顶 A 后归档 A，同组 B 的未读仍让项目亮蓝点。

## 7. R1 评审问题与处置

| 问题 | 处置 |
| --- | --- |
| v1 合同已冻结，升 schema 5 会让旧客户端拒绝快照 | 新建 Navigation Read v2，字段可选，线上 `schemaVersion` 保持 4（§2）。 |
| 「手机照旧常显 ···」与现状不符；快速对话行末只有新建按钮 | 改为粗指针与手机保持现状，不做移动端改动（§1.3 第 8 条）。快速对话悬停只显示 ✎（§1.5 第 2 条）。 |
| 读屏一律播报「有新回复」会误报 | 按来源播报（§1.5 第 8 条）。 |
| P1：只更新快照，折叠 Project 的状态不会随 Run 变化和查看回执刷新 | 单行失效改走所属组刷新，只改一行。串行与防迟到沿用现有协调器的水位、版本比较，不新增机制（§1.5 第 7 条）。 |
| 「已加载」需按 Thread ID 去重；单独置顶的会话仍计入原项目 | 按 ID 去重。单独置顶的会话不计入所属 Project，未读和运行一致处理，运行状态也随之改为计数（§1.5 第 3–5 条）。 |
| 新按钮获焦时菜单键无效 | 三个焦点位置共用键盘菜单入口（§1.3 第 4 条），并分别验收。 |
| 保存失败时仅凭 `await` 会误展开；会话与所属 Project 同时置顶时取消会话置顶仍在「置顶」 | `toggleNavigationPin` 返回是否成功，并按最终归属展开（§1.2 第 3 条）。 |
| 草稿有置顶按钮但完整菜单没有 | 草稿不显示悬停按钮，与现有菜单一致，不新增草稿置顶能力（§1.3 第 2 条）。 |
| 补 Core 测试：同一会话既运行又未读；只读目标组 | 已列入 §5。 |

## 8. R2 评审问题与处置

| 问题 | 处置 |
| --- | --- |
| 运行中途的公开回复只发 `thread.messages.changed`，侧栏零次读取，项目蓝点迟到 | Core 在 `MessageChanges::commit` 为新增消息的 Thread 追加单行导航失效，复用 R2 的组刷新（§1.5 第 7 条）。 |
| 归档置顶会话后，按原始置顶摘要扣除会误扣同组另一条未读 | 只用已过滤归档的 `pinnedThreads` 扣除（§1.5 第 5 条），并列入测试与验收。 |
| 草稿实际有菜单（标记未读、复制 ID、删除） | 草稿只是不显示快捷按钮，保留原有 `···` 与菜单（§0、§1.3 第 2 条）。 |
| 「项目」收起时添加目录成功，新目录不可见 | 保存成功后展开所在分区，取消或失败不变（§1.1 第 7 条）。 |
| 组刷新前的短暂旧状态；汇总覆盖分页之后的会话 | 写入 §4，沿用现有刷新与分页。 |

## 9. R3 评审问题与处置

| 问题 | 处置 |
| --- | --- |
| Agent 公开回复记录 `indexChanged = false`，按 R3 的条件不会发导航失效 | 去掉条件：本批每个有消息变更的 Thread 都发单行导航失效，不新增「是否新增公开消息」字段（§1.5 第 7 条）。回归用例走真实 Agent 公开发送路径（§5），界面验收见 §6 第 8 条。 |

## 10. 实施验证

2026-12-05 在 macOS 完成以下检查。

- Core 的真实 Agent 公开发送用例验证了 `indexChanged = false` 的消息事件和同一 Thread 的导航失效一起发出。对照组增加 2,000 个会话、1,000 个活跃 Run 后，目标单行与单组读取分别执行 299 和 2,548 个 SQLite 虚拟机步骤。测试同时禁止读取 50,000 条历史事件所在的表。
- Electron 原生输入覆盖分区偏好重载、进入所选会话、保存置顶的成功和失败、草稿菜单删除，以及从三个焦点位置打开完整菜单后用 Esc 返回。宽窗口实际拖到 520px。打包 App 通过隔离的 Renderer→Core IPC、分页、归档菜单和粗指针操作验收。
- 生产 BusinessApp 搭配可控 Core 夹具，在 1440×920 和 1040×700 的日夜主题各跑一次 §6。第六条未加载会话运行中收到公开回复后，折叠项目同时显示蓝点和运行环，查看回执清掉蓝点。同组 A、B 均未读时，单独置顶并归档 A 后，B 的蓝点继续显示。窄窗口的侧栏上限为 440px，给内容区保留 600px。
- 在隔离的打包 App 中，用受控 ACP 上游保持第六条会话的 Run 活跃，通过实际的 `rovai send --public-only` 发送公开进度。两次从发送信号到折叠项目同时显示蓝点与运行环分别为 205ms、207ms。Renderer 收到 `indexChanged = false` 的消息事件和同一 Thread 的 `scope: "camp"` 失效。展开「查看更多」并打开第六条，再折叠项目，只余运行环。

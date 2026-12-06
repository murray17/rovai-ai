---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: accepted
revision: 2
last_updated: 2026-12-06
---

# 设为默认可撤销 R2

**新对话托盘保存默认后弹绿色 Toast。可以完整恢复的保存提供「撤销」，首次写入全局自定义组合只显示保存成功。**
「已取消归档」Toast 同时改用绿色。只改 Renderer，不改 Core、存储格式和接口。

- 分支 `rovai/default-undo`，基线 `main@6e6e93b57`。
- 交互稿：`docs/prototypes/default-undo-20261205/index.html`（Git 忽略，存放在主检出目录）。
  画面由生产 `BusinessApp` 渲染，建议侧补丁在同目录 `capture/apply-proposal.mjs`，可作为实现参照；补丁用 `globalThis.__protoDefaultUndo` 开关，正式实现不需要开关。
  补丁的全局写回和项目旧值读取与本文不同，以本文 §3.1 为准。
- R2 处理了 R1 协议评审（§7），处理结果见 §8。

## 1. 问题

现在点「所有项目」立即生效，没有确认也没有撤销（`BusinessApp.tsx` 的 `onSaveDefault`）：

1. 全局默认被覆盖，原来的队员组合或团队没有任何地方能找回；
2. 如果当前选了项目，还会删掉这个项目自己的默认（`saveProjectDefault(path, null)`），界面上看不出来。

「只用于 {项目}」同样直接覆盖该项目原来的默认。

## 2. 行为

| 项 | 规则 |
| --- | --- |
| 触发 | 「只用于 {项目}」「所有项目」保存**成功**后弹 Toast；保存失败沿用现有错误提示，不弹 |
| 二次确认 | 选择范围即确认保存 |
| Toast 文案 | 「已设为所有项目的默认 · 撤销」；「已设为 {项目} 的默认 · 撤销」 |
| 不带撤销的例外 | 「所有项目」写入的是自定义队员组合，且保存前全局没有自定义组合（新装后首次设置）：Toast 只显示「已设为所有项目的默认」，没有「撤销」。Core 没有把组合写回空值的接口，撤销会是假的成功（2026-12-06 用户确认） |
| 撤销：所有项目 | 全局默认写回保存前的值；当前选了项目时，该项目原来的默认也写回（原来没有就保持没有） |
| 撤销：只用于 | 该项目的默认写回保存前的值（原来没有就删除） |
| 撤销成功 | Toast「已恢复原来的默认」 |
| 撤销失败 | 沿用 `showOperationError('preferences.save', …)` |
| 撤销有效期 | 只跟随这条 Toast：5 秒自动消失、手动关闭、被下一条 Toast 顶掉后不能再撤销。切会话、切页面不会提前关闭它 |
| 旧值保存位置 | 只在撤销回调的闭包里，不写文件、不写数据库 |
| 托盘 | 现有「★ 已设为默认」不变；撤销后当前选择不再等于默认，「☆ 设为默认」照常重新出现 |

### 2.1 绿色 Toast

- `AppToast` 的 `tone` 增加 `'success'`，样式与现有 `is-danger` 对称：边框、文字、关闭按钮用 `--success`，底色混入 `--success-soft`；
  第一个按钮浅绿底，第二个按钮绿字透明底。
- `icon` 增加 `'success'`：15px 圆圈对勾，颜色 `--success`。带图标时文字加粗沿用现有 `.app-toast-glyph + .app-toast-message`。
- 使用绿色的 Toast（2026-12-06 用户确认）：
  - 本提案的三条：「已设为所有项目的默认」「已设为 {项目} 的默认」「已恢复原来的默认」；
  - 「已取消归档」（`showUnarchivedToast`），图标从 `archive` 换成圆圈对勾。
- 不改：「已归档」「已归档 N 个会话」（保持白底、归档图标）、「已提交删除」、提醒类和部分成功的提示、页面内「已复制」「已保存」小字。

## 3. 实现

### 3.1 `BusinessApp`

在 `onSaveDefault` 外包一层（交互稿补丁里叫 `saveDefaultWithUndo`），现有保存逻辑不动：

1. 保存前记下 `generalPreferences`（取 `newConversationTeamId`、`newConversationDefaults`），以及该项目的旧值。
   项目旧值用 `readProjectConversationDefaults()[path]` 现读，不用内存里的 `projectConversationDefaults`：其他标签页可能已经改过；
2. 调原保存逻辑；返回 `false` 时直接返回；
3. 成功后 `setToast({ tone: 'success', icon: 'success', actions: [撤销] })`；属于 §2「不带撤销的例外」时不带 `actions`。

撤销回调：

- 全局（仅「所有项目」）只还原这次保存实际改动的字段。Core 的写入语义：`setDefaults` 写组合并清空团队，`setTeam` 只写团队（`creation_preferences.rs`）：
  - 这次保存的是团队（调了 `setNewConversationTeam`）：只调 `setNewConversationTeam(原团队 ?? null)`，组合没被动过，不写；
  - 这次保存的是自定义组合（调了 `setNewConversationDefaults`）：先 `setNewConversationDefaults(原组合)`，原来有团队再 `setNewConversationTeam(原团队)`。
    原组合为空的情况已按例外不提供撤销；
  - 用最后一次返回的快照 `setGeneralPreferences`。
- 项目：当前有项目路径时调用现有 `saveProjectDefault(path, 原值 ?? null)`。
- 成功后 `setToast({ message: '已恢复原来的默认', tone: 'success', icon: 'success' })`。

撤销直接写回旧值，不比较当前值（2026-12-06 用户确认，见 §5）。

### 3.2 `AppToast` 与样式

- `AppToast.tsx`：`tone` 和 `icon` 的类型各加 `'success'`；`className` 加 `is-success`；`icon === 'success'` 时渲染圆圈对勾 SVG，其余图标照旧走 `NavigationIcon`。
- `styles.css`：在 `.app-toast.is-danger` 旁边加 `is-success` 规则。第二个按钮的规则要写成
  `.app-toast.is-success .app-toast-action + .app-toast-action`，否则会被现有 `.app-toast .app-toast-action + .app-toast-action` 覆盖成灰底（交互稿里遇到过）。
- `showUnarchivedToast`：`tone: 'success', icon: 'success'`。

### 3.3 文案

新增：`已设为所有项目的默认`、`已恢复原来的默认`，补 `locales/en.json`。`已设为 {0} 的默认` 已有。

## 4. 测试点

Renderer：

1. 「所有项目」保存组合，原全局为组合、项目有团队默认：撤销只调用 `setNewConversationDefaults(原组合)`，项目默认恢复为原团队；Toast「已恢复原来的默认」；
2. 「所有项目」保存团队乙，原全局为组合 + 团队甲：撤销只调用 `setNewConversationTeam(甲)`，不写组合；
3. 「所有项目」保存组合，原全局为组合 + 团队甲：撤销按「组合、团队甲」顺序调用；
4. 「所有项目」保存组合，原全局没有组合：Toast 没有「撤销」；
5. 「只用于 {项目}」，存储里该项目原来没有默认（内存里有旧值）：撤销后该项目默认被删除，全局未被写入；
6. 保存失败：不弹带「撤销」的 Toast；
7. `AppToast` 的 `tone: 'success'` 渲染 `is-success` 和圆圈对勾；「已取消归档」使用该语气。

不涉及 Rust 和迁移。

## 5. 不保证的边界

- Toast 还在时在别处（设置页、其他窗口）又改了全局或同一项目的默认，再点撤销，会覆盖成保存前的旧值。
- 撤销写回的原组合里有队员已离开时，Core 拒绝写入，按撤销失败提示。
- 其他标签页改了项目默认后，本页托盘和下次新建可能仍按本页内存里的旧值显示（现有行为，与撤销无关，不在本提案处理）。
- `newConversationDefaultsRequireConfirmation` 原为 `true` 时，保存和撤销都会把它写成 `false`（现有写入语义），撤销不恢复它。
- 撤销只在当前窗口的这条 Toast 上；重启或 Toast 消失后不能撤销。

## 6. 落地时同步的文档

- 在 [App Shell 通用操作提示](../../ui/components/app-shell-navigation.md#通用操作提示)补充成功语气，在[新对话托盘 brief](../../ui/surfaces/new-conversation-dialog.md)补充保存和撤销的反馈。
- 不形成 `decisions.md` 条目。

## 7. R1 协议评审

2026-12-06 对照基线 `6e6e93b57` 核对 §2–§4。下表记录 R1 评审时的建议，R2 的决定见 §8。

| 优先级与位置 | 复现路径和可见结果 | 建议修订与 Renderer 回归 |
| --- | --- | --- |
| P1 · §2 撤销成功、§3.1 全局写回、§4.1 | 全局团队和组合均为空，项目继承全局。首次新建选中爱丽丝，改选叮叮，保存到「所有项目」并撤销。Toast 显示「已恢复原来的默认」，下次新建仍选中叮叮。清空团队会保留刚设置的自定义组合。[Core 写入语义](../../../crates/rovai-core/src/creation_preferences.rs) | §5 已记录空组合无法写回。建议旧组合为空且这次写入全局自定义组合时，只显示保存成功。该例外需要用户确认。用例应断言下次新建实际选中的队员。 |
| P2 · §3.1 取项目旧值、§4.3 | A 页记住项目默认“文档小组”，B 页先把同一项目改为奥黛丽。之后 A 保存叮叮并撤销，下次新建回到文档小组。若 B 已删掉覆盖，A 保存「所有项目」后托盘仍可显示「设为默认」，下次仍选文档小组。[项目状态与保存入口](../../../apps/desktop/src/renderer/src/BusinessApp.tsx) | 保存前从 `readProjectConversationDefaults()` 取该路径的值。清除已不存在的条目时也用读到的结果刷新项目状态。覆盖在本次保存前已改好，以及已清除两种情形。 |
| P2 · §3.1 全局写回、§4.2 | 先保存自定义组合，再选团队甲。只属于旧组合的队员离开后，从托盘把可用的团队乙设为全局默认并撤销。R1 首先重写旧组合，Core 因队员已离开而拒绝。用户看到保存错误，下次新建仍用团队乙。[组合可用性](../../../crates/rovai-core/src/teams.rs) · [团队与组合的写入条件](../../../crates/rovai-core/src/creation_preferences.rs) | 保存团队只改了团队字段，撤销时只还原团队。保存自定义组合才按“组合、团队”顺序写回。§4.2 同时断言原团队和原组合，另覆盖旧组合已有离开队员的团队切换。 |

前两项用独立 Chrome profile 运行交互稿的生产 Renderer 构建复核。首次保存用例给夹具传入空全局偏好和空项目覆盖。双标签页用例在 B 的真实托盘将奥黛丽设为项目默认，关闭提示和 B 页，再从 A 保存、撤销并新建对话。另用已清除项目覆盖的夹具验证 A 页保存全局后的托盘和下次新建。第三项按 Core 对 `setDefaults` 的成员校验及 `setTeam` 保留组合的行为核对。

§2.1 与 §3.2 的成功色、圆圈对勾和第二个按钮的选择器可沿用交互稿。§3.3 的项目文案和「撤销」已有英文，需补全局保存及恢复两条。现有 Toast 对操作按钮计时 5 秒，悬停或键盘焦点在提示内时暂停。跨页面保留沿用同一条 Toast。

## 8. R1 评审处理（2026-12-06）

| 评审项 | 处理 | 位置 |
| --- | --- | --- |
| P1 首次设置全局组合误报恢复成功 | 采纳例外：这种情况 Toast 不带「撤销」（用户确认）。不加清空接口 | §2 表格、§3.1 第 3 步、§4 第 4 条 |
| P2 旧标签页恢复错误的项目默认 | 部分采纳：撤销用的项目旧值改为保存前从存储现读。「清除已不存在的条目时同步内存」不采纳：这是多标签页间项目默认不同步的既有问题，修这一处也解决不了，列入 §5 | §3.1 第 1 步、§4 第 5 条、§5 |
| P2 换团队时多写旧组合挡住撤销 | 采纳：只还原这次保存改动的字段（保存团队只还原团队，保存组合才写回组合再写团队） | §3.1、§4 第 2–3 条、§5 |

## 9. 实施结果

`BusinessApp` 在保存前读取该项目的存储值。Toast 的撤销回调保留原项目默认、全局自定义组合及团队。保存团队后只还原团队，保存组合后先写回原组合，原先选了团队才继续写回团队。首次写入全局自定义组合只显示保存成功。

保存和恢复默认、取消归档均使用带圆圈对勾的成功 Toast。单条及批量归档使用原有归档图标与操作。中英文案已同步。

2026-12-06 在 macOS 完成以下验证。

- 独立 Electron Renderer 通过生产托盘执行 §4 第 1–6 项，核对偏好接口的调用与顺序、项目存储、下次新建的队员及中英文回执。首次全局组合只有保存回执，保存失败显示原有错误提示。运行入口为 `pnpm test:member-creation`。[托盘回归](../../../scripts/fixtures/member-creation/default-undo.cjs)
- §4 第 7 项覆盖单条和批量归档的往返。两种归档提示均保留归档图标，撤销归档后的成功提示带圆圈对勾，单条恢复的「查看」仍能打开原记录。[单条归档回归](../../../scripts/fixtures/mission-board/main.cjs) · [项目归档回归](../../../scripts/fixtures/mission-board/project-archive.cjs)
- 独立 Chrome 渲染双按钮的生产 `AppToast`。五套配色下，对勾均为 15×15px，第二个按钮普通态的实际底色均为全透明，悬停时显示浅绿底。
- `pnpm docs:check`、`pnpm test`、`pnpm typecheck` 均通过。`pnpm test` 的 Vitest 部分通过 290 个文件、3,520 条用例；Vitest 和末尾的 Node 测试各跳过两条 Windows 专项用例。

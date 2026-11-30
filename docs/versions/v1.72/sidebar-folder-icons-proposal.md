---
document_type: implementation-proposal
version: v1.72
authority: proposed-sidebar-hierarchy-and-folder-icons
status: accepted
revision: 3
last_updated: 2026-11-30
---

# 侧栏层级、文件夹图标与拖入配色提案 R3

起因：侧栏「新对话 / 队员…」一级入口和下面的对话列表分不清，文件夹图标难看；顺带发现全 App 有 9 种文件夹画法，
拖入文件的接收态固定用钢蓝，不跟随主题。本文给出规则、逐处改动、不改的范围、对现有用户的影响和验证结果。
实现已在工作区完成。R2 修复首轮评审，R3 修复复审的 1 个 P1 和 1 个 P2，见第 8 节。

- 基线：`main@d4965ea42`。下文行号以基线加本提案改动为准，复核前用文中的 `rg` 重新定位。
- 本机交互稿 `docs/prototypes/sidebar-hierarchy-20261129/`（Git 忽略，只作效果参考，不是验收依据）。

## 0. 现状（实测）

| 项 | 现状 | 位置 |
| --- | --- | --- |
| 一级入口 vs 分区标题 | 「新对话」等 14px/500，「置顶」「项目」也是 14px/500 同色，看起来像又多两个入口 | `styles.css` `.rail-label`、`.navigation-section-title > span` |
| 分隔线 | 一级入口与列表之间没有；「置顶」与「项目」之间反而有一条 | `.unified-primary-nav`、`.pinned-navigation` |
| 列表字号 | 项目 12.5px，会话 12px（低于 DESIGN.md 正文 12.5–13px） | `.project-select-row`、`.camp-nav-open` |
| 文件夹画法 | 9 种：侧栏（带灰填充）、`NavigationIcon` folder-open、Phosphor 实心描边（`ProjectFolderIcon`）、新使命选择器（旧侧栏图）、定时任务直角简笔、对话框 20px 网格两种简笔、Skill 树简笔、资源图标、附件卡、拖入插图、Finder 菜单图标 | `rg -n "folder" apps/desktop/src/renderer/src --glob '*.tsx'` |
| 「项目」语义 | 使命卡片、筛选、归档分组用「打开」态表示项目本身，侧栏收起时用「合上」态，含义不一 | `MissionBoard.tsx`、`ArchiveSettings.tsx` |
| 拖入接收态 | 虚线框、底色、提示卡图标框与文件夹填充写死 `--brand`（Porcelain Day 为 `#526f88`），所有配色都发蓝/发品牌色；合同要求「不将 Steel 固定为所有配色的接收态颜色」 | `styles.css` `.conversation-drop-*`、`.single-chat-drop-layer` |
| Windows「在 Finder 中显示」 | 项目菜单为「在文件管理器中显示 / Reveal in File Manager」，附件、文件预览、诊断为「在文件资源管理器中显示」 | `ThreadNavigation.tsx` `projectNavigationMenuLabels`、`renderer-platform.ts` |

## 1. 规则（规范性）

### 1.1 侧栏层级

- 桌面侧栏分三段：一级入口 / 会话列表 / 底部设置。一级入口下方 1px `--line`，与底部分隔线对称；去掉「置顶」与「项目」之间的线。
- 一级入口：行高 32px、间距 1px，13px/500 `--ink` 文字，图标 `--muted`，悬浮或选中时图标随文字加深（与手机端一致）。
- 「置顶」「项目」分区标题：12px/500 `--muted`，行高 30px。
- 项目行 13px/550；会话行 12.5px/400；28px 行高、24px 子级缩进、状态槽不变。
- 已写入 [App Shell 合同 · 统一侧栏结构](../../ui/components/app-shell-navigation.md#统一侧栏结构)。

### 1.2 文件夹

- 全 App 只有一套几何：`NavigationIcon.tsx` 导出 `FOLDER_PATH`（合上：页签 + 前沿线）和 `FOLDER_OPEN_PATH`（打开：同一页签 + 倾斜前片），两者均为自绘，无第三方许可。
  1.7 描边、`currentColor`、无填充，按控件尺寸缩放；其他图标系统（对话框 20px 网格、自动化、Skill 树、资源图标）引用同一常量。
- 合上 = 项目本身：项目名前的标识（使命卡片标签、项目筛选、新使命/定时任务项目选择、归档分组、设置里的项目默认、侧栏收起的项目）。
- 打开 = 展开或浏览目录：侧栏展开的项目、会话标题旁目录入口、右上目录按钮、「打开文件」标签、目录树文件夹（[file-preview 合同](../../ui/components/file-preview.md)
  要求这四处共用一个展开式图标，仍由 `ProjectFolderIcon` 一个组件承担）；Skill 树文件夹随展开状态切换；手机端「选择工作目录」按钮。
- 只有静态标记、没有浏览动作的位置用合上态：没有目录入口的会话标题（如快速对话）由 `ProjectFolderIcon closed` 渲染。
  远程 Web「选择项目目录」的子目录行点击即继续浏览，用打开态。
- 附件就绪卡与已发送卡（`UserFileIcon`）、附件右键「打开目录」用同一几何；「在 Finder / 文件资源管理器中显示」
  在侧栏、附件、图片右键菜单统一为 `FOLDER_PATH` 加 `FOLDER_REVEAL_ARROW_PATH`。
- 拖入插图、目录附件卡和用户文件图标保留浅色填充，只换轮廓；插图的文件夹填充不透明，不露出后层纸张。
- 合上态不用 Lucide `folder`：其页签在 12–14px 只剩约 1.7px，读成圆角框（像卡片或文件）；交互稿 R3 起改为加深页签并加前沿线。
- 已写入 [DESIGN.md · Components · Folders](../../../DESIGN.md#components)。

### 1.3 拖入接收态

- 接收层虚线框 `color-mix(--conversation-focus 60%, --line-strong)`，底色 `color-mix(--conversation-focus-soft 45%, transparent)`；
  单聊浮窗同族（底色混 `--inspector-surface`），拖入边框 `--conversation-focus`。与拖入时 Composer 的 `--conversation-focus` 边框同族。
- 虚线框非文本对比度（Chrome 计算色与合成底色，主会话 / 单聊）：Porcelain Day 4.70 / 4.54，Steel Night 5.89 / 5.55，
  晨雾 3.20 / 3.20，朝霞 4.58 / 4.42，绯夜 4.04 / 3.56，均达到 3:1（WCAG 1.4.11）；复审在实际时间线上测得晨雾 3.21 / 3.16。R1 的 45% 在晨雾只有 2.6。
- 提示卡图标框：边框 `color-mix(--conversation-focus 22%, --line)`、底 `--surface-muted`、图标 `--conversation-action-ink`，
  文件夹填充 `color-mix(--conversation-focus 8%, --surface-raised)`（不透明）。
- 目录附件卡与用户文件图标填充 `color-mix(--conversation-focus-soft 80%, transparent)`；附件准备中/操作中的转圈顶色 `--conversation-route-accent`（与侧栏运行环一致）。

### 1.4 项目菜单文案

- 「新对话默认队员…」去掉省略号为「新对话默认队员」，英文 `Default teammates for new chats`；功能、入口和跳转不变。
- 「在 Finder 中显示」：macOS 不变；Windows 改用共享的 `revealInFileManagerLabel`，即「在文件资源管理器中显示」，英文统一为 `Reveal in File Explorer`
  （同时影响附件、文件预览、诊断的英文）；Web 与独立 Server 不提供此项（现状即如此）。

## 2. 逐处改动

| 文件 | 改动 |
| --- | --- |
| `NavigationIcon.tsx:31-37, 62-65` | 新增自绘 `FOLDER_PATH` / `FOLDER_OPEN_PATH` 常量与 `folder` 图标名；`folder-open` 改用常量 |
| `ThreadNavigation.tsx:103` | Windows 菜单文案改用 `revealInFileManagerLabel(platform)` |
| `ThreadNavigation.tsx:1159` | 「新对话默认队员」去省略号 |
| `ThreadNavigation.tsx:1214-1215` | 侧栏项目文件夹改用两常量，删除灰色填充路径 |
| `NavigationIcon.tsx:33` | `FOLDER_REVEAL_ARROW_PATH`（定位动作的箭头） |
| `ProjectFileIcon.tsx:5-7` | `ProjectFolderIcon` 由 Phosphor 填充路径改为 `FOLDER_OPEN_PATH` 描边；`closed` 时用 `FOLDER_PATH` |
| `AppHeader.tsx:114` | 没有目录入口的静态标题传 `closed` |
| `ThreadReferenceMenu.tsx:78` · `ProjectFileReferenceActions.tsx:24` | 目录引用候选和详情标题使用合上态；打开目录的可交互引用及目录行使用打开态 |
| `apps/web/src/HostWorkspacePicker.tsx:155` | 可继续浏览的子目录行改为 `<NavigationIcon name="folder-open" />` |
| `attachment-presentation.tsx:117` | 就绪/已发送卡的 `UserFileIcon` 文件夹改用 `FOLDER_PATH` |
| `AttachmentCard.tsx:554, 567-569` · `ImageContextMenu.tsx:14` | 「打开目录」用 `FOLDER_OPEN_PATH`；「定位」统一为文件夹 + 箭头（18px 网格描边换算保持 1.45 视觉粗细） |
| `MissionBoard.tsx:538, 551, 579, 725` · `ArchiveSettings.tsx:205, 254` · `MissionDefinitionEditor.tsx:234` · `ProjectConversationDefaults.tsx:61` | `folder-open` → `folder`（项目本身） |
| `NewConversationDialog.tsx:619` | `WorkspaceIcon` 项目分支改为 `<NavigationIcon name="folder" />` |
| `AutomationControls.tsx:25` | `folder` 改用 `FOLDER_PATH` |
| `AppDialog.tsx:148, 175` | 20px 网格的 `folder` 以嵌套 `<svg viewBox="0 0 24 24" strokeWidth={1.8}>` 引用 `FOLDER_PATH`，视觉描边约 1.5 |
| `SkillFileNavigation.tsx:38-43, 208` | `folder` / `folder-open` 改用常量，展开时显示打开态 |
| `FilePreviewTabIcon.tsx:13` | 资源 `folder` 改用 `FOLDER_PATH`（`translate(2.4 2.4) scale(.8)`，描边 1.9） |
| `AttachmentCard.tsx:34` | 目录附件卡改为单条 `FOLDER_PATH`（保留 `.fill`） |
| `ThreadWorkspace.tsx:7259` | 拖入插图的文件夹改为 `FOLDER_PATH`（`translate(3.5 9) scale(.95)`），纸张不变 |
| `SidebarMenuIcon.tsx:15` | Finder 菜单图标改为 `FOLDER_PATH` + 向外箭头 |
| `styles.css:285-303, 488-502, 557-567, 667-673` | 1.1 侧栏层级；删除 `.project-folder-glyph .folder-fill` |
| `styles.css:1532-1533, 4922, 4951, 4965, 4999-5008` | 1.3 拖入接收态、插图不透明填充、用户文件图标填充与附件转圈 |
| `styles.css:6748`（删除） | 废弃的 `.new-camp-project-folder-icon` 规则 |
| `apps/web/src/mobile.css:562-566` | 手机抽屉保持原值：一级入口无分隔线、下外距 12px、文字 14px、选中图标 `--muted`、置顶区下内距 12px |
| `locales/en.json:226, 3606, 4589` | `Reveal in File Explorer`；删除未用的 `Reveal in File Manager`；默认队员英文 |
| `THIRD_PARTY_NOTICES.md` §10（删除）· 删除 `legal/licenses/phosphor-icons/` | Phosphor 不再使用，界面中不再有第三方文件夹图形 |
| `DESIGN.md`、`docs/ui/components/app-shell-navigation.md` | 1.1、1.2、1.4 规则 |
| 测试 | `FilePreviewTabIcon.test.ts:9` 文件夹标记；`scripts/accept-sidebar-ui.mjs:450` 字号断言 12 / 13 / 12.5px；`scripts/fixtures/navigation-shell/main.cjs:212-213` Windows 菜单文案 |

## 3. 不改的范围

- 附件卡 hover、右键打开态（`button.attachment-open:hover`、`.attachment-card[data-context-open]`）和队员列表拖拽排序线仍用 `--brand`，不属于拖入流程。
- 英文版原有用词：归档页标签「Thread 2 / Mission 0」（内部术语、单数）、侧栏「Team」（页面管理多个团队）。均为全局词条，待单独决定。
- 手机抽屉的一级入口字号、间距、选中图标色与置顶区间距保持基线值；侧栏调宽/折叠、行高与状态槽几何不变；Web/Server 不增加「在 Finder 中显示」。
- `AppDialog` 20px 网格的嵌套 `<svg>` 写法保留（评审确认可用，未要求修改）。

## 4. 对现有用户的影响

- 纯视觉与文案，无数据、偏好或协议变化，无迁移。
- 可感知变化：侧栏更紧凑、分区标题变小；使命板、归档、选择器里项目前的图标由打开态变为合上态；拖入不再发蓝；
  Windows 菜单文案与英文 `Reveal in File Explorer` 变化；项目菜单「新对话默认队员」去掉省略号。

## 5. 验证

| 命令 | 结果 |
| --- | --- |
| `pnpm typecheck` | 通过 |
| Vitest `apps/desktop apps/web` | 收尾分支 3419 通过 / 2 跳过 |
| `pnpm test:rust:pr` | 通过 |
| `pnpm test:navigation-shell` | 通过 |
| `pnpm test:project-files` | 通过（目录入口时标题、目录按钮、打开文件标签、目录行同一路径） |
| `node --test scripts/lib/run-presence.test.mjs` | 5 通过 |
| `node --test scripts/lib/single-chat-panel.test.mjs` | 8 通过 |
| 手机抽屉（真实 Host，360／390／430px 竖屏与 844×390 横屏） | 一级标签 14px、一级入口下外距 12px、无分隔线、选中图标 `--muted`、置顶区下内距 12px、项目图标触区 44×48px，与基线一致（复审确认） |
| `node --test scripts/lib/host-web-mobile.test.mjs` | 3 通过 / 4 失败，基线相同（旧间距断言、列表状态节点、横屏执行区高度、Server 更新来源选择器），由复审在真实 Host 上测得 |
| `pnpm package:mac --publish never` | 隔离 worktree 的 macOS arm64 打包通过 |
| 打包 App 定向验收 | 收尾构建复测通过。两种视口下，一级、分区、项目、会话字号分别为 13／12／13／12.5px，分隔线、28px 会话行、项目开合图标和菜单文案均符合预期，且无横向溢出。[1440×920 日间](evidence/sidebar-hierarchy-day.png) · [1040×700 夜间](evidence/sidebar-hierarchy-night.png) |
| `pnpm accept:sidebar-ui` | 初次合入按 §9 采用上面的打包定向验收。后续将项目长标题会话显式标为未读，补齐其 12×12px 尾部状态槽，并按当前交互更新脚本。macOS arm64 打包 App 的默认全套通过，覆盖 1440×920 日间、1040×700 夜间及重启后的未读状态、菜单与项目移除恢复。8 次删除受理样本的 p95 为 214.59ms，上限为 250ms |

补充检查：文件引用阅读锚点夹具在 `d4965ea42` 和候选均于「保留原有草稿」断言失败。目录候选、详情和实际浏览由真实 Host 的定向复核覆盖。

## 6. 复审状态

R1–R3 的 P1、P2 均已关闭，目录引用开合态由复审补修（`6e1b3fffa`）。按第 9 节完成收尾，验收结果见第 5 节。

## 7. 验收

- 第 5 节记录干净检出的验证结果（`host-web-mobile` 与基线一致）。打包后运行 `pnpm accept:sidebar-ui`，若脚本需调整数据播种或断言语义，按第 9 节的定向验收收尾。
- 评审通过后本文改为 `status: accepted`，并在 [v1.72 版本概览](README.md) 登记。

## 8. R2 评审修复

| 评审项 | 修复 |
| --- | --- |
| P1 Lucide 许可未随构建分发 | R2 曾随 Web 产物附许可全文；R3 改为自绘打开态，彻底不用 Lucide（见下） |
| P2 晨雾拖入边界 2.61 / 2.57 | 虚线混色 45% → 60%，五套配色均达到 3:1（§1.3） |
| P2 目录附件就绪后回到旧图与品牌底色 | `UserFileIcon`、附件右键「打开目录 / 定位」、图片右键「定位」改用共享几何；用户文件图标填充改主题 token |
| P2 选择器与静态标题开合态反了 | 远程 Web 子目录行用打开态；无目录入口的会话标题用合上态 |
| P2 桌面层级样式改到手机抽屉 | `mobile.css` 保持基线值（§2） |
| P2 插图纸张描边穿过文件夹 | 文件夹填充改为不透明 |
| P2 验收依赖本机路径 | 删除绝对路径；交互稿只作参考，验收只用仓库内命令 |

### R3 复审修复

| 复审项 | 修复 |
| --- | --- |
| P1 远程 Web 拿不到许可（`/licenses/*.txt` 无路由） | 打开态改为自绘（与合上态同一页签），删除 Lucide 许可文件与分发副本；界面不再含第三方文件夹图形，无需分发许可 |
| P2 附件定位图标描边被 class 覆盖（0.97px） | `strokeWidth={1.9}` 移到子路径分组。Chromium 实测附件 1.27px，图片菜单 1.29px |
| P2 目录引用列表和详情标题使用打开态 | 复审补齐两处合上态。真实 Host 验证目录候选插入引用、详情标题与「打开目录」交互 |

## 9. 收尾执行

按顺序做完即可合入。第 1 步是基线脚本漂移，与本提案行为无关，单独提交。

1. **修复 `scripts/accept-sidebar-ui.mjs` 的接入方式**（只改接入，不改断言）
   - 7 处旧接口换成当前 Renderer 接口：`camps.creationPreflight`（2 处）→ `threads.creationPreflight`，
     `camps.create` → `threads.create`，`camps.rename` → `threads.rename`，`camps.delete` → `threads.delete`，
     `camps.snapshot`（2 处）→ `threads.snapshot`。入参和返回字段以 `packages/contracts/src/index.ts` 为准，字段名不同时就地对齐。
   - `createFixtureCamps` 在建项目对话前登记项目，写法同 `scripts/accept-message-export.mjs:54`：
     `window.rovai.navigationPreferences.registerProjects([workspace.projectPath], false)`。
   - 提交信息：`Repair sidebar acceptance fixture for thread RPCs`。
2. **打包并跑完整验收**：`pnpm package:mac --publish never`，然后 `pnpm accept:sidebar-ui`。把结果写进第 5 节 `accept:sidebar-ui` 一行。
   - 若第 1 步超出机械替换（例如还要改数据播种或断言语义），停下，不在本提案里扩展；以第 5 节已通过的打包定向验收为准继续第 3 步，
     并在第 5 节注明脚本修复另行处理。
3. **定稿**：front matter `status: accepted`；在 [v1.72 版本概览](README.md)「侧栏补显当前会话」之后加一节：

   ```markdown
   ## 侧栏层级与文件夹图标

   侧栏分为一级入口、会话列表和设置三段，分区标题降为小标题。全 App 文件夹统一为自绘的合上／打开两态，拖入接收态跟随主题。
   规则见 [App Shell 合同](../../ui/components/app-shell-navigation.md#统一侧栏结构)与 [DESIGN.md](../../../DESIGN.md#components)，
   改动与验收见[实施提案](sidebar-folder-icons-proposal.md)。
   ```
4. **提交 PR**：`rovai/sidebar-folder-icons` → `main`，跑文档门禁（`pnpm docs:check`）后合入。

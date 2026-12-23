---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: accepted
revision: 1
review_baseline: 04016a928
last_updated: 2026-12-22
---

# 消息和输入框对齐，候选菜单与输入框同宽

输入框、气泡、执行行和批准面板共用一个宽度 790px，头像放到两侧。`@`、`/` 菜单挂在输入框上方，与它同宽。
`@` 菜单里的「对话」改叫「会话」。

只改 Renderer 的样式、菜单挂载位置和三条文案，不改 Core、数据库、接口和草稿格式。用户已批准，见 [§9](#9-确认记录)。

试验材料在 `docs/prototypes/composer-width-20261222/`（Git 忽略，存放在主检出目录）：`index.html` 是用户确认的交互稿，
`trial.patch` 是照本文写好的完整改动，含一部分测试，可以直接套用。补丁和本文不一致时以本文为准。

## 1. 现象

数字都相对输入框，单位 px。示例会话里你的消息满 4 条，左侧有消息导航。

| | 宽窗口（≥1800）现状 | 普通窗口（1440）现状 | 改后 |
|---|---|---|---|
| 输入框宽 | 1040 | 790 | 790 |
| 执行行 | 左缩 59，右短 292 | 左缩 59，右短 42 | 两边对齐 |
| 你的气泡 | 右短 26 | 右短 26 | 右边对齐 |
| 批准面板 | 每侧多出 200 | 每侧多出 125 | 两边对齐 |
| `@`、`/` 菜单 | 宽 480 和 650，压住输入框 5 | 相同 | 两边对齐，在输入框上方 6 |

原因有两个。输入框按「头像加气泡」整列对齐，所以总比气泡宽。执行行、批准面板和菜单又各写各的宽度，其中几处被后加载的样式盖掉。

## 2. 规则

1. **同一个宽度。** 输入框、排满的气泡、执行行（含上方引用原消息的那一行）、批准面板、恢复面板、多选操作条和使命简介卡，
   上限都是 790px，左右对齐。所有窗口一样，宽窗口不再加宽。
2. **头像在外面。** 两侧各留 42px 放头像，消息列共 874px。
3. **只有放不下的内容向右伸。** 窗口 ≥1800px 时，长代码和宽表格让所在气泡向右伸，内容最宽 930px，且不超出会话区。
   普通窗口仍在框内滚动。
4. **窄窗口逐步退回现状。** 会话区放不下 874px 时，先收掉头像对面的空位，再退回现在的排法。执行行右边跟你的气泡对齐，并且不比现状窄。
5. **左侧消息导航不挤消息。** 平时消息和输入框同一条中线，导航快碰到消息时才把消息推开。
6. **菜单挂在输入框外框上。** 边框、圆角和阴影与输入框相同。高度上限 `@` 482px、`/` 355px，同时不超过输入框上方的剩余空间，不盖住顶栏。
   一对一有排队消息时，菜单打开期间隐藏被盖住的排队条。
7. **改名。** `@` 菜单的分类名、输入框提示和「当前会话未关联项目」都用「会话」。英文只有分类名变化，从 Chat 变成 Thread。
8. **手机上消息和执行行不变。** 菜单同样与输入框对齐、留 6px，高度上限不变，分类名跟着改。

## 3. 改动

行号以评审基线为准。文件在 `apps/desktop/src/renderer/src/`，`theme.css` 在 `packages/ui/src/`。

| 文件 | 改动 |
|---|---|
| `theme.css:224` | `--conversation-composer-width` 改为 `790px`，新增 `--conversation-avatar-gutter: 42px`，删除 `--conversation-wide-width`。宽度只在这里定义一次 |
| `styles.css:2810`、`7883`、`7914` | `.timeline-scroll` 的左右内边距改用变量 `--timeline-gutter`，值仍是 27 / 14 / 12px，供导航的推开公式使用 |
| `styles.css:2827`、`2938`、`3166` | 消息列、气泡和导航推开的规则，见下方代码。两类气泡的 `.message-body` 同时写 `width: 100%; max-width: none` |
| `styles.css:4119` | 「已停止」横线的边距改为 `16px var(--conversation-row-inset) 8px var(--conversation-avatar-gutter)` |
| `styles.css:4608`、`7885` | 恢复面板的 790px 改用同一个变量 |
| `styles.css:5230–5241` | 删掉宽窗口的加宽规则，只留 `.message-surface` 和 `.final-copy` 两条 |
| `styles.css:9221` | 宽窗口正文上限改为 790 − 26 = 764px；气泡的 `max-width` 允许向右越过，越过的量不超过会话区右边的剩余空间 |
| `conversation-run-presence.css:7`、`13` | 引用原消息的那一行去掉 690px 上限；会话里的 `.run-presence-line` 写 `max-width: none`；执行行加右内边距，见下方代码 |
| `mission.css:79`、`412`、`478` | 使命简介卡去掉 `width: 100%`，左右边距和「开始使命」一起用 `--conversation-row-inset` |
| `mission.css:132`、`135` | 抽屉的 22px 内边距改用 `--timeline-gutter`；删掉抽屉里消息列的 `width: 100%` |
| `one-on-one-thread.css:4–9` | 删掉两处宽度覆盖；菜单打开时，给它盖住的 `.one-on-one-queue` 加 `visibility: hidden` |
| `message-export.css:18` | 去掉 `1040px` 回退值 |
| `thread-reference.css:119` 之后 | `.composer-box` 里的两个菜单左右各 `-1px`、`width: auto`、圆角继承、阴影用 `--shadow-composer`；桌面限高取 `482px / 65vh`、`355px / 53vh` 与 `--composer-menu-room` 的较小值 |
| `ComposerTypeaheadPlugin.tsx:125` | 菜单挂到最近的 `.composer-box`，找不到时仍挂在编辑框的父元素。菜单打开期间，用 `ResizeObserver` 把「输入框顶边到会话区顶边的距离 − 14px」写进 `--composer-menu-room`，最小 96px，关闭时移除 |
| `ThreadReferenceMenu.tsx:11`、`85`，`ThreadWorkspace.tsx:7306–7307` | 改名 |
| `locales/en.json:4472`、`4653`、`4654` | 三个键改名，英文值不变。分类名用已有的「会话」键 |

```css
.timeline-track {
  /* 头像对面的空位；会话区放不下时减到 0 */
  --conversation-row-inset: max(0px, calc((100% - var(--conversation-composer-width)) / 2));
  width: min(calc(var(--conversation-composer-width) + 2 * var(--conversation-avatar-gutter)), 100%);
}
.conversation-bubble:is(.agent, .runtime-image-supplement) { width: 100%; max-width: none; padding-right: var(--conversation-row-inset); }
.conversation-bubble:is(.user, .external_principal) { width: 100%; max-width: none; padding-left: var(--conversation-row-inset); }

.camp-conversation-stage:has(> .conversation-anchor-nav) > .camp-timeline > .timeline-track {
  margin-left: max(0px, calc((100% + var(--timeline-gutter) - 60px - var(--conversation-composer-width)) / 2 - var(--conversation-avatar-gutter)));
}

.conversation-bubble.agent.conversation-run-presence {
  padding-right: clamp(0px, calc(100% - 690px - var(--conversation-avatar-gutter)), var(--conversation-avatar-gutter));
}
```

容易出错的地方：

- `styles.css` 在组件样式之后加载，同级选择器以它为准。菜单限高的选择器要高一级，否则实际生效的仍是 280px 和 360px。
- `--conversation-row-inset` 里的 `100%` 在使用处才计算，只能用在与消息列同宽的行上。
- `.run-presence-line` 的 690px 基础上限要保留，回复详情面板还在用。
- 编辑已发消息时，菜单仍挂在编辑框上，原来 380 / 480 / 650px 的宽度规则要留给它。

## 4. 不改

- 消息的字号、内边距、颜色和头像，普通窗口的长回复宽度。
- 任务卡、文件变更卡、入队卡和中断标记，仍是 620px。
- 编辑已发消息的输入框、使命描述、单聊，以及新对话首页的排版。
- 菜单的候选、顺序、键盘操作和引用数据。
- 「新对话」「快速对话」「对话名称」等其他叫法。

## 5. 代价

- 宽窗口的长回复正文从 780px 减到 764px。
- 宽窗口的长代码会越过输入框右边，最多 166px。
- 动作很短时，执行行的文字和耗时之间更空。`@` 菜单里的智能体图标离名字更远。
- 展开侧栏并有左侧消息导航时，窗口窄于约 1290px 就放不下两侧头像，气泡和输入框会错开，越窄错开越多。1040px 时与现状相同。

## 6. 测试

**补丁里已改好的断言**：`App.test.ts` 的两处输入框提示；`theme-tokens.test.ts` 的宽度规则；`agent-message-width.test.mjs` 的正文宽度和右边界
（测试页面同时补上产品里的 `conversation-pane` 容器）；`smoke-thread-references.mjs`、`smoke-thread-reference-layout.mjs`、
`accept-project-file-references.mjs`、`composer-invitations/member-search.cjs` 的分类名。

**实施时还要改的断言**，都在 `scripts/`，需要真实 App 才能核对：

| 位置 | 改成 |
|---|---|
| `accept-project-file-references.mjs:155` | 菜单宽度等于 `.composer-box` 宽度，不再写死 480 |
| `accept-structured-mentions-ui.mjs:681`、`696` | 输入框上限 1040 / 1041 改为 790 / 791 |
| `capture-camp-inspectors.mjs:110–111` | 保留中线对齐；消息列比输入框最多宽 84px |
| `accept-runtime-activity-ui.mjs:783–870` | 2560 和 1799 两档都改成输入框 790px、消息列 874px、变量 `790px`。这里写的 1440px 与基线实际的 1040px 已经不符；`messageBodyWidth` 和 `narrativeWidth` 两条按新宽度重定 |

**新增回归**：1040×700 的 200% 缩放加多行草稿，`@`、`/` 菜单都不越过顶栏。现状会盖住顶栏。

**运行**：`pnpm typecheck`、`pnpm test`、`pnpm test:composer-input`、`pnpm test:run-presence-ui`、`pnpm test:message-export-ui`、
`pnpm test:message-anchors`、`pnpm test:approval-dock`、`pnpm test:file-preview-layout`、`pnpm test:camp-open-projection`、
`pnpm test:camp-fast-layout`、`pnpm test:mission-board`，以及 `agent-message-width.test.mjs` 和两个 `smoke-thread-reference*` 脚本。

**基线上已有的失败**，不是本次引起：

- `camp-open-projection.test.mjs` 有 4 条：刷新后保留阅读位置、执行窗口分页、图片菜单复制、公共消息分组。
- `mission-board.test.mjs` 有 1 条：`Snapshot refresh must not replay source positioning`。
- `message-reedit-ui.test.mjs` 在第 242 行超时。
- `composer-invitations.test.mjs` 偶发超时，停在 `mention-recipients.cjs:69`。它会用到剪贴板，要单独跑。

## 7. 验收

日间和夜间各查一遍，数字允许 ±1px。会话里有左侧消息导航：

| 窗口宽 | 输入框 | 执行行 | 排满的队员气泡 | 你的气泡右边 | 批准面板 |
|---|---|---|---|---|---|
| 2560、1920、1440 | 790 | 对齐 | 左边对齐；宽窗口的长代码向右伸 | 对齐 | 对齐 |
| 1230 | 790 | 左缩 30，右伸 4 | 左缩 30，右伸 17 | 右伸 4 | 对齐 |
| 1160 | 790 | 左缩 65，右短 32 | 左缩 65，右伸 11 | 右短 32 | 对齐 |
| 1040 | 741 | 与现状相同 | 与现状相同 | 与现状相同 | 对齐 |

- [ ] 菜单：与输入框两边对齐，间距 6px。上下、回车、Esc、切标签与现状一致。1040×700 带回复、附件和多行草稿，以及 200% 缩放时不越过顶栏。
- [ ] 一对一：输入框有排队消息时打开菜单，不露出排队条。
- [ ] 执行：正在执行、等待批准、被停止三种状态。窗口 ≥1440px 时，执行行、面板和「已停止」横线都与输入框对齐。
- [ ] 使命：完整页，以及收起右侧面板的抽屉。窗口 ≥1160px 时，简介卡和「开始使命」与输入框对齐；1040px 与现状相同。
- [ ] 其他：打开文件预览、多选导出、编辑已发消息，均无横向溢出。
- [ ] 手机 390px 和窄浏览器 720px：消息、执行行与现状相同；菜单与输入框两边对齐，间距 6px。

## 8. 文档

| 位置 | 改动 |
|---|---|
| [阅读列与消息排版](../../ui/components/conversation-reading.md#阅读列与消息排版) | 写入 §2 第 1–5 条，替换「时间线与 Composer 常规上限 790px，宽窗口 1040px」和「正文放宽到 780px」 |
| [执行行](../../ui/components/conversation-execution.md#执行行的进展与操作) | 「沿用 690px 内容轨道」改为与 Composer 同宽并对齐，窄窗口按 §2 第 4 条 |
| [结构化 Mention](../../ui/components/structured-mentions.md#公开引用候选) | `@` 分类名「对话」改成「会话」；「桌面面板宽 480px」改为 §2 第 6 条 |
| [主题 token](../../ui/themes/tokens.md) | 删掉 `--conversation-wide-width`，`--conversation-composer-width` 改为 `790px`，增加 `--conversation-avatar-gutter`；删掉末尾「1800px 时扩至 1440px」 |
| [配色矩阵](../../ui/qa/theme-matrix.md#viewport-and-environment-matrix) | 2560×1440 一条改为气泡、执行行、Dock 与 Composer 对齐，上限 790px |
| [Project File Reference v2](../../contracts/project-file-reference-v2.md#数据与显示) | 「桌面宽度 480px」改为链接到结构化 Mention。只是界面尺寸，不升合同版本 |
| [Thread Reference v3](../../contracts/thread-reference-v3.md) | v4 仍沿用这份的分类名，「对话」改成「会话」，属等义修正 |
| [用户指南](../../guides/operations.md#引用项目文件与文件夹) | `@` 分类名改成「会话」 |
| [版本概览](README.md)、[决定](decisions.md)、[决定导航](../../decisions/CURRENT.md) | 登记本提案和下面的决定 |

决定草稿，编号在合入时取下一个空闲值，写本文时是 D140：

> **输入框对齐气泡，宽窗口不再加宽**
>
> v0.56 和 v0.58 让宽窗口的会话列和输入框加宽到 1040px。输入框按「头像加气泡」整列对齐，始终比消息宽，执行行、批准面板和候选菜单也对不齐。
> 改为输入框、气泡、执行行和面板共用 790px，头像放在外侧，所有窗口一样。只有放不下的长代码和宽表格向右伸。
>
> 没有选另外两种做法。长代码也收在 790px 内滚动，阅读长代码更费力。输入框加宽到 956px、消息宽度不变，输入框和菜单会更空。
> 接受的代价是宽窗口长回复正文从 780px 减到 764px，长代码最多越过输入框右边 166px。

## 9. 确认记录

- 2026-12-22，Thread `rvcamp_01maent2g8e59rgsyrg1sxyvyn`：
  - sequence 5：`@` 菜单的「对话」改为「会话」。
  - sequence 7：三个方案里选 A，即输入框对齐气泡、长代码向右伸。
  - sequence 11：同意执行行延伸到输入框右边，并要求写提案交给爱丽丝实施（消息 `044eae51-f3cb-492d-be0f-4d8ee88aa830`）。
- 使命简介卡对齐、200% 缩放时菜单不盖顶栏，这两处交互稿里没有画，是按同一规则补上的。

补丁套在评审基线的临时副本上，已经核对：

- 用生产组件在 Chrome 里量过 §7 的全部窗口宽度和场景，结果与 §7 一致。夜间只量了消息行、执行行和面板，与日间相同；菜单没有在夜间单独量。
- `tsc --noEmit` 0 错误；`apps/desktop/src/renderer` 和 `packages` 的 vitest 2148 条全过。
- §6「运行」里的界面测试，除 `message-anchors` 外都跑过，只剩上面列出的基线已有失败。两个 `smoke-thread-reference*` 脚本 34 项和 55 项全过。

没有核对：`message-anchors`、`accept-*` 和 `capture-*` 脚本、打包 App、Windows 和真机手机。

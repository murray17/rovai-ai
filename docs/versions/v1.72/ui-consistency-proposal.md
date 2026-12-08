---
document_type: implementation-proposal
version: v1.72
authority: proposed-ui-consistency-part-two
status: proposed
revision: 1
confirmation_status: confirmed
last_updated: 2026-12-08
---

# 跨页面一致性（第二部分）R1

UI 审查第二部分：设置页栏宽、新建入口强调、空状态。三项都是样式和少量标记调整，不涉及 Core、合同或数据。

- 交互稿：`docs/prototypes/ui-consistency-20261208/index.html`（Git 忽略，在主检出目录）。画面直接取自打包 App 和隔离数据；
  建议侧是同一页面注入 `capture/proposal.css` 后冻结。`proposal.css` 就是本文三节的样式原型。
- 基线：`main@e6020d649`。下文行号以此为准，实施前用 `rg` 重新定位。
- 用户已确认：设置页**保持居中**，只统一栏宽（初版的「全部靠左」已撤回）。

## 1. 设置页：统一栏宽为 980，保持居中

**现状**：各分区都居中，但栏宽不同，标题落在 330／336／360／366／410 五个位置，切分区时内容左右跳。

| 栏宽 | 分区 |
|---|---|
| 880 | 通用、快捷键、远程连接、关于与更新 |
| 980 | 外观、提醒 |
| 1040 | 归档、智能体、渠道、运行监控、诊断与修复 |

另有一个原因：短页面没有滚动条，居中位置比长页面偏右 6px（提醒、归档、运行监控）。

**改法**：表单和表格类分区统一使用 `styles.css:5271` 已有的基础栏宽 `.settings-panel > * { max-width: 980px; margin: 0 auto }`。
做法是**删掉单页覆盖**，不新增宽度规则：

- `settings-workspace.css:127-130`：`.general-settings` 的 880。
- `settings-workspace.css:1324`：`.about-updates-settings` 的 880。
- `settings-workspace.css:1546`：`.runtime-startup-page` 的 1040（智能体启动页；其中最宽 800 的表单不变）。
- `archive-settings.css:3`：归档的 1040。
- `styles.css:5129`（诊断）、`styles.css:5274`（运行监控）、`styles.css:5431`（`.general-settings`）的 1040。
- `styles.css:5783-5792` 那组 1040：只删其中 runtime、channels、monitoring、diagnostics、about 这几项；
  skills、mcp 两项属于工作台，保持原样。

设置面板再加一条 `scrollbar-gutter: stable`，加在 `settings-workspace.css:60` 那条非工作台面板规则里，用来固定预留滚动条位置。

**不变的**：
- 记忆、Skills、工具箱、MCP 是「列表 + 详情」工作台，宽度和布局不动；MCP 首次添加页的引导块仍居中。
- 外观页仍是 980。不用 880 的原因：外观页的容器查询在 900 以下会换布局。

**结果**：12 个表单和表格类分区的标题在任意窗口宽度下都对齐（1440 宽时 x=360）。

## 2. 新建入口用浅色调

**现状**：同样是页头的新建入口，「新使命」和记忆的「新增」是黑色实心，定时任务的「新建」是浅色调。
`styles.css:1245-1246` 已有一条让记忆「新增」用浅色调的规则，但被 `memory-workspace.css:72-74` 覆盖了。

**改法**（DESIGN.md › Buttons：创建入口用浅色调）：
- **记忆**：`memory-workspace.css:72` 的选择器去掉 `.memory-header-actions .primary-button`；
  `:74` 的 hover 规则限定到 `.memory-detail-actions`。这样 `styles.css:1245-1246` 的浅色调自然生效。
  Memory 的 `--surface-muted` 有自己的无彩色取值，不用另配颜色。
- **使命板**：`.mission-new-entry`（`mission.css:403`）改为和定时任务「新建」相同的浅色调：
  `color: var(--ink)`、`background: var(--surface-muted)`，hover 用 `var(--neutral-hover)`。
  空看板里的「新使命」按钮（`MissionBoard.tsx:569`）补上 `mission-new-entry` 类。
- **不要改 `.mission-new` 本身**：它也用在「开始使命」（`MissionBoard.tsx:728`），那里必须保持主按钮。

**不变的**：弹窗里的提交按钮（「新建」「保存记忆」）、记忆详情的「修订」、「开始使命」都仍是实心主按钮。

## 3. 空状态

- **团队首屏与 MCP 首屏同高**：两者用的是同一个引导块 `.mcp-first-connection`。
  - 现状：团队外层 `.team-first-workspace`（`Teams.css:86`）是垂直居中，标题在 y≈430；MCP 靠上，标题在 y≈190。
  - 改法：外层改为 `align-items: flex-start; padding-top: 24px`，引导块原有的 `margin-top: clamp(48px, 12vh, 150px)` 自然生效，和 MCP 同高。
- **运行监控没有数据时和归档一样**：
  - 现状：`RuntimeMonitoring.tsx:533` 是灰底框、圆点和两行字。
  - 改法：删掉圆点 `<span>` 和第二句「队员开始执行后会显示在这里。」。
    `styles.css:5290-5298` 的 `.monitoring-state.is-empty` 去掉底色和最小高度，`padding: 52px 16px`；
    标题用 muted 色、13px、常规字重，和 `archive-settings.css:84` 的归档空态一致。
  - 筛选保留，换个时间范围可能就有数据。部分数据、出错、过期等其他状态不动。

## 4. 不做（评审和实现都按这一节）

1. 不改主页面（使命板、定时任务总览）的宽度和边距。
2. 不改工作台页面（记忆、Skills、工具箱、MCP）的布局。
3. 不新增宽度变量、布局组件或设置页框架，只删覆盖、改已有规则。
4. 团队空态的两个入口不改。有默认队员时会出现第二个入口，列表是对的。
5. 使命板窄窗口的横向滚动不改，CSS 注释写明这是设计。
6. 不新增浏览器端到端测试。验收用一轮截图。

## 5. 文档同步

- `docs/ui/surfaces/settings-workspace.md`：`:36`、`:53`、`:132`、`:301` 的 1040 和 `:342` 的 880，统一改为「共用 980 居中栏宽」，并写明预留滚动条位置。
- `docs/ui/components/shortcut-settings.md:11`：1040 改为 980。
- `docs/ui/surfaces/memory-workspace.md:16,22`：「Add 用主按钮」改为浅色调，Revise 仍是主按钮。
- `docs/ui/components/mission-board.md:12`：「新使命」改为浅色调创建入口，「开始使命」仍是主按钮。
- `docs/ui/components/team-workspace.md:12`：补一句空态与 MCP 同高、靠上。
- `docs/ui/surfaces/runtime-monitoring.md`：全局空态写为单行「暂无运行数据」。
- 在 `decisions.md` 记一条：设置页统一 980 居中；新建入口用浅色调。注明前者推翻了各页 880／1040 的单独设定。

## 6. 验收

- 隔离数据的打包 App（或现有设置夹具），Porcelain Day 和 Steel Night：
  - 12 个表单和表格类分区在 `1040×700`、`1440×920`、`2560×1440` 下标题 x 一致，并且没有横向溢出。
  - 外观页布局和现在相同。
  - 智能体、渠道、诊断、运行监控在 980 下排列正常。
- 使命板页头和空看板的「新使命」、记忆「新增」是浅色调；「开始使命」「修订」仍是实心。
- 团队首屏与 MCP 首屏的标题高度一致；运行监控空态是一行灰字，筛选可用。
- `pnpm typecheck`、受影响的 Vitest、`pnpm docs:check`。

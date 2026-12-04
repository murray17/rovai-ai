---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: accepted
revision: 1
confirmation_status: confirmed
last_updated: 2026-12-03
---

# 运行卡片打磨：分页、转圈、群聊执行入口、回复图标 R1

用户在 2026-12-03 看过交互稿，确认以下四项。第 4 项回复图标在四个候选里选 **A 弯箭头**。

交互稿：`docs/prototypes/run-card-polish-20261203/index.html`。该目录被 Git 忽略，只在本机。
四个场景都由生产 `BusinessApp` 在 `main@899075f0a` 上渲染。"建议"一侧是同一份构建加上
`capture/apply-proposal.mjs` 和 `capture/proposal.css` 后的结果，两个文件就是本提案的最小改法样例。

原则：可用性和简洁优先。每项只改到用户能看到差别为止。不新增状态、设置、文案或新的数据通道。
发现需要额外机制时，先写进第 6 节"不保证的边界"，不要直接加代码。

## 1. 分页：去掉空闲时的"↑ 加载更早记录"

### 现状

运行卡片顶部显示「↑ 加载更早记录 · 已载入 N 项」，长工具组（超过 24 条）顶部也有「↑ 加载更早记录」。
其实往上滚已经会自动加载，按钮只是兜底，但用户会以为必须点。"已载入 N 项"对用户没有意义。

自动加载的位置：
- 运行级：`useExecutionWindow.ts` 的 scroll、wheel 和按键监听，以及首屏补齐。
- 工具组级：`useExecutionGroupWindow.ts` 的 wheel、touchmove 和按键监听，以及 `IntersectionObserver`。

### 改法

- **工具组级** `ExecutionToolGroup.tsx` · `ExecutionGroupBoundary`：
  - 不在加载、也没有错误时，只渲染带 `ref={root}` 的空元素，`aria-hidden`，高度 1px。
  - `IntersectionObserver` 和 wheel 判断照旧观察这个元素。
  - 加载中、失败时的渲染保持现状：「◌ 正在加载…」，以及「执行记录暂时没有加载 · 重试」。
  - 向下方向的「↓ 加载更多」按同一规则处理。
- **运行级** `ThreadWorkspace.tsx`，在 `process-content` 内部：
  - 加载行只在 `earlierLoading || earlierLoadError` 时渲染。
  - 删除"已载入 N 项"：`camp-history-count`，以及它前面的分隔点。
- **补一个死角**：去掉按钮以后，工具组连续自动读 3 页后只响应滚轮、触控和方向键，拖动滚动条到顶部不会再加载。
  - 在 `useExecutionGroupWindow` 的阅读监听里加 `scroll`，用 `scrollTop` 的变化判断方向。
  - 判断规则与 wheel 相同：向上滚并且顶部哨兵可见时读 earlier，向下同理读 newer。
  - 运行级已经有 scroll 监听，不用改。

### 不变

- 分页页大小、`automaticPages` 上限、读取协议、滚动锚点都不变。
- 会话时间线的「加载更早消息 · 已显示 N / M 条」不在本次范围。

## 2. 转圈：全应用一种

### 现状

- 共有 34 处转圈，用了 20 多个 `@keyframes`。
- 转速从 650ms 到 1.8s 不等，颜色有 `--info` 蓝、品牌色、墨色、灰色。
- 执行台的进行中（工具行、组头、左侧节点、头像角标）是蓝色弧线加圆心点。
- 会话执行行是灰色、没有圆心点，1.8 秒一圈；侧栏是 2px 的蓝色 CSS 圆环，700ms 一圈。

### 规则

- **形状**：淡色圆圈（35% 不透明）加四分之一段弧，线宽约 1.5px，不要圆心点。
- **速度**：900ms 一圈，匀速。
- **颜色**：正在转的一律 `--muted`；停下以后才用状态色，完成绿、失败红、等待琥珀不变。
  蓝色继续用于不转的状态徽章、任务圆点等。
- **尺寸**：各处保留现有尺寸，只统一以上三点。
- **减少动态效果**：各处保持现有行为，本次不改。

### 改法

1. `styles.css` 只保留一个 `@keyframes`（建议沿用 `camp-marker-spin`），删除其余的同义 keyframes。
2. CSS 圆环类统一为 `border: 1.5px solid color-mix(in srgb, currentColor 35%, transparent); border-top-color: currentColor; color: var(--muted)`，再加 900ms 动画。
   - 涉及：`camp-loading-spinner`、`task-dot.camp-marker-loading`、`camp-history-spinner`、`single-chat-spinner`、
     `apply-spinner`、`mission-cleanup-spinner`、`message-export-read-spinner`、`about-update-spinner`、
     `file-preview-loading i`，以及其余同类。
   - 可以抽一个共享类，也可以逐条改值，取改动少的那种。
3. SVG 弧形转圈统一为 900ms，进行中颜色改为 `--muted`。
   - 涉及：`ExecutionStatusGlyph` 的 `running`/`cancelling`、`BusyLabel`、`run-presence-spinner`、`app-toast-spinner`，以及其余同类。
   - 颜色改动的位置：`.tool-call-state.status-running`、`.tool-group-state.status-running`、`.run-pulse-chip-state.state-running`、
     `.execution-process-node.state-running`、`.run-presence-status.is-info`（运行中）。
4. `ExecutionStatusGlyph` 的 `running` 删掉圆心点，即 `<circle r="1.15">`。删掉后它和 `cancelling` 同形。
   - 停止中靠颜色和 `is-stopping` 区分的规则照旧。
   - `styles.css` 里隐藏 `circle:last-of-type` 的那条规则随之删除。
5. 会话执行行在运行中改为转动：`run-presence-status.is-info` 原来是静止图标，现在与执行台一致。

清单用 `rg "animation:[^;]*(spin|turn)"` 复核，`apps/web/src/styles.css` 的 `web-login-spinner` 也算在内。
状态点、进度条、骨架屏这类不转的元素不在范围内。

## 3. 群聊里队员回复的执行入口

### 现状

一对一会话里，每次运行的最后一条回复下方有执行图标，悬停显示「工作了 X · 查看执行过程」，点击打开这次运行。
群聊里运行结束后就没有入口了，只能从标题栏「执行」进入总览再找。

原因：Core 的 `read_model.rs` · `attach_reply_run_summaries` 写了 `if !one_on_one { return Ok(()) }`；
界面 `ThreadWorkspace.tsx` 的 `worked` 判断也要求 `oneOnOne &&`。

### 改法

- **Core**：去掉 `one_on_one` 判断，群聊消息同样附带 `replyRun`。
  - 取值规则不变：作者是队员、带 `sourceAgentRunId`，只放在该运行最后一条回复上。
  - 函数的 `one_on_one` 参数若不再使用，一并删除。
- **界面**：`worked` 去掉 `oneOnOne &&`，复用 `one-on-one-worked` 按钮和 `openReplyRun`，不新增样式和文案。
  - 位置和一对一相同：复制之后。
  - 最新一条队员回复的操作行常显，其他回复悬停时显示，规则照旧。
- **文档**：在当前合同和会话工作区文档里，把"一对一回复的执行入口"改成"队员回复的执行入口"。
  - 先在 `docs/contracts/` 里找到 `replyRun` 所在的合同。如果合同版本需要升级，按治理规则升版。

### 不变

- 运行中、失败、取消的会话执行行（run presence）规则不变。
- 一对一会话没有回复按钮，这一点也不变。

## 4. 回复图标换成 A 弯箭头

### 现状

`ThreadWorkspace.tsx` 里的 `MessageReplyIcon` 是线框气泡加三个点（10 月 27 日选定的 B1）。
它紧挨着「⋯ 更多」，看起来像两个"更多"；同一个气泡在标题栏又代表「单聊」。

### 改法

只替换 SVG 路径，换成 Lucide `reply`（ISC 许可）：

```tsx
<svg viewBox="0 0 24 24" aria-hidden="true">
  <path d="M20 18v-2a4 4 0 0 0-4-4H4" />
  <path d="m9 17-5-5 5-5" />
</svg>
```

- 尺寸、线宽、颜色沿用 `.message-reply-button svg`：17px、1.55、`--faint`，悬停 `--brand-ink`。
- 按钮位置、`title="回复"`、`aria-label`、键盘行为都不变。
- 许可原文已存放在 `docs/prototypes/reply-icon-research-20261028/sources/lucide-LICENSE.txt`。
  如果仓库对第三方图标有登记要求（如 NOTICE 或第三方许可清单），照现有做法登记。

## 5. 测试与验收

### 测试

只加能防回归的，不为样式写快照。

- **分页**：
  - `ExecutionToolGroup` 的组件测试：空闲时边界没有按钮和文字，但哨兵元素存在；加载中和失败时文案不变。
  - 运行级加载行：空闲时不渲染，加载中和失败时渲染，并且没有"已载入"。
  - 工具组的 scroll 方向判断，补一条单测。
- **群聊入口**：
  - Core 现有的 `camp_open_tests` 加一条：群聊消息带 `replyRun`，并且只在最后一条回复上。
  - 界面加一条：群聊里的队员回复渲染出 `one-on-one-worked`。
- **转圈和图标**：各改一处现有断言。
  - 删掉圆心点后，`ExecutionStatusGlyph` 的相关测试同步更新。
  - 回复图标不加测试。

### 验收

- 交互稿逐场景对照，Porcelain Day 和 Steel Night 都要看：
  - 「分页」看 4 帧；
  - 「转圈」看整屏和两个放大视图；
  - 「队员回复」看 3 帧；
  - 「回复图标」看 A。
- 用 `pnpm dev` 实测：
  - 长运行往上滚能自动加载；
  - 工具组展开后，拖滚动条到顶部也能加载；
  - 群聊里点回复下方的执行图标，能打开对应的运行。

### 实测结果

2026-12-03 在 macOS 的隔离 `pnpm dev` 实例中使用两名队员的合成群聊，执行记录由本次构建的 Core 读取。

- 点击队员的末条回复下方的执行图标，执行台选中了该回复的来源 Run。同轮较早的回复没有入口。
- 在 100 条记录的运行中向上滚动，最早可读序号从 83 变为 71。
- 展开含 200 条命令的活动工具组后，首批和三次自动补页共读入 96 条。用鼠标把滚动条拖离顶部再拖回后，看到了第 45 条命令，早于拖动前的第 105 条。

Porcelain Day 和 Steel Night 均已逐帧对照 R1，包括执行台与侧栏的转圈放大视图。末条回复的跨页判定由 `camp_open_slow_tests` 覆盖。现行规则见[队员回复投影](../../contracts/camp-open-projection-v35.md)和[执行过程合同](../../contracts/run-process-detail-surface-v63.md)。

## 6. 不保证的边界

- 读取一直失败时只显示「重试」，不做自动重试。
- 用户用拖滚动条、滚轮、键盘之外的方式滚到顶部（例如程序跳转），不保证立即加载。到下一次滚动时会补上。
- 群聊里早于本次改动的历史消息，读取时同样会算出 `replyRun`，不需要迁移。
- 这次不处理飞书卡片、局域网只读控制台和 SSE 输出里的转圈和回复图标。
- 超长工具组两端同时有未读记录时，共用本次读取的加载和失败提示。

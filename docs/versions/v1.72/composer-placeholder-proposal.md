---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: implemented
revision: 1
review_baseline: 5f26b55a5
last_updated: 2026-12-13
---

# 发消息输入框的占位文字统一调浅

会话输入框（含一对一、新对话）和单聊输入框的占位文字，统一改用
`color-mix(in srgb, var(--faint) 50%, var(--input))`。桌面端和手机端用同一条规则。
改动只涉及 Renderer 和 Web 的 CSS，不改文案、字号和位置。

## 1. 现象

在评审基线上，四处发消息输入框的占位文字各用一种颜色：

| 输入框 | 规则位置 | 颜色 |
|---|---|---|
| 会话输入框（桌面） | `styles.css` 第 4983 行，桌面媒体查询内 `.conversation-controls:where(:not(:has(.pending-thread-controls)))` 下的 `.structured-mention-placeholder` | `--muted` |
| 新对话输入框（桌面） | 同上规则排除了 `.pending-thread-controls`，落到第 4865 行的基础规则 | `--faint` |
| 单聊输入框 | `styles.css` 第 1639 行 `.single-chat-composer textarea::placeholder` | `--faint` |
| 手机端（所有结构化输入框） | `apps/web/src/mobile.css` 第 192 行 `html[data-mobile-web="true"] .structured-mention-placeholder` | `color-mix(in srgb, var(--faint) 75%, var(--conversation-surface))` |

会话输入框的 `--muted` 是 [工作区打磨 R1 §1.4](workspace-polish-proposal.md#14-输入框与发送按钮) 引入的。
它和输入框上方的「默认由队长 @洛可 接收」、消息时间用同一个颜色，空输入框看起来像已经写了内容。
单聊面板和会话输入框同屏时，两个框的占位文字也一深一浅。

## 2. 改动

### 2.1 颜色

占位文字颜色为 `color-mix(in srgb, var(--faint) 50%, var(--input))`，`opacity: 1`。两个发消息输入框的底色都是 `--input`。

评审基线各配色的对比度（占位文字对输入框底色）：

| 配色 | 现状会话框 | 现状单聊框 | 改后 |
|---|---|---|---|
| Porcelain Day | 5.5 | 4.7 | 2.0 |
| Steel Night | 7.7 | 5.8 | 2.5 |
| 晨雾 | 5.6 | 5.2 | 2.0 |
| 朝霞 | 6.1 | 5.7 | 2.1 |
| 绯夜 | 7.9 | 6.5 | 2.7 |

占位文字只是提示，输入后立即消失，所以有意低于正文对比度。这个值不加进 `theme-tokens.test.ts` 的 `expectTextContrast` 配对。

### 2.2 CSS

1. **新增一条规则**，放在 `styles.css` 第 4865 行基础 `.structured-mention-placeholder` 规则之后：

   ```css
   .conversation-controls .structured-mention-placeholder,
   .single-chat-composer textarea::placeholder { color: color-mix(in srgb, var(--faint) 50%, var(--input)); opacity: 1; }
   ```

   `.conversation-controls` 同时包住会话输入框和新对话输入框（`PendingThreadControls` 也渲染在其中），一对一会话也使用这个输入框。

2. **删除** `styles.css` 第 4983 行的 `.structured-mention-placeholder { color: var(--muted); }`。同一嵌套块里的 `.composer-box` 和发送按钮规则保持不变。

3. **删除** `styles.css` 第 1639 行的 `.single-chat-composer textarea::placeholder { color: var(--faint); opacity: 1; }`，由第 1 条接管。

4. **`apps/web/src/mobile.css` 第 192 行**去掉 `color: …` 声明，保留 `top / right / left / font-size`。
   手机端的发消息输入框由第 1 条覆盖，和桌面一致。

### 2.3 文档

`docs/ui/components/conversation-composer.md` 的「Thread Composer」一节，在「鼠标点击 Composer 任意位置……」一段末尾补一句：

> 会话输入框（含新对话）和单聊输入框的占位文字统一使用 `color-mix(in srgb, var(--faint) 50%, var(--input))`，桌面和手机相同。

`workspace-polish-proposal.md` 是已实施的历史提案，不修改。

## 3. 不改

- 其他用到 `.structured-mention-placeholder` 的地方继续用基础规则的 `--faint`，包括使命描述编辑器（`mission.css` 第 1006 行只调位置和字号）。
  手机端去掉 `color` 后，使命描述的占位文字会从 75% 混色变成 `--faint`，和桌面相同。
- 全局 `input::placeholder, textarea::placeholder`（`styles.css` 第 59 行），以及搜索框、设置页、记忆页、定时任务等输入框的占位文字。
- 编辑已发送消息的 `ThreadMessageEditor` 没有占位文字，不涉及。
- 文案、字号、位置、主题 token、Core 和接口都不变。

## 4. 测试

在 `apps/desktop/src/renderer/src/theme-tokens.test.ts` 现有读取 `styles.css` 的用例里补三条断言：

1. `styles.css` 匹配
   `/\.conversation-controls \.structured-mention-placeholder,\s*\.single-chat-composer textarea::placeholder\s*\{[^}]*color:\s*color-mix\(in srgb, var\(--faint\) 50%, var\(--input\)\)/`。
2. `styles.css` 不再包含 `.structured-mention-placeholder { color: var(--muted); }`，也不再包含单独的 `.single-chat-composer textarea::placeholder { color: var(--faint)`。
3. 读取 `apps/web/src/mobile.css`，按现有测试读取 CSS 的方式实现。断言 `html[data-mobile-web="true"] .structured-mention-placeholder` 规则体内不含 `color:`。

不新增浏览器级测试。

## 5. 验收

- `pnpm typecheck`
- `pnpm exec vitest run apps/desktop/src/renderer/src/theme-tokens.test.ts apps/desktop/src/renderer/src/StructuredMentionComposer.test.ts`
- 按[隔离 UI 验收流程](../../development/ui-acceptance.md#独立-ui-验收)，在 Porcelain Day 和 Steel Night 下截图并检查四处：
  桌面会话输入框、桌面新对话输入框、桌面单聊输入框（和会话输入框同屏）、手机 Web 会话输入框。
  确认四处占位文字颜色一致，且比输入框上方的接收者提示浅。
- `pnpm docs:check`

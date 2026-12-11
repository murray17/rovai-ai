---
document_type: implementation-proposal
version: v1.72
authority: proposed-ui-details-part-three
status: implemented
revision: 2
confirmation_status: confirmed
last_updated: 2026-12-08
---

# 会话与细节（第三部分）R2

UI 审查第三部分，共四项：连续的「你」的消息、顶栏零计数、未配置智能体占位图标、首次引导对齐。
全部是 Renderer 的样式和少量标记调整，不涉及 Core、合同或数据。

- 交互稿：`docs/prototypes/ui-details-20261208/index.html`（Git 忽略，在主检出目录）。
  - 画面取自打包 App 和生产组件夹具。
  - 建议侧由 `capture/apply-proposal.mjs` 打补丁，补丁由 `globalThis.__protoUi` 控制。
  - 这份补丁就是本文的实现原型，实施时**去掉开关、直接改**，不保留 `html[data-proto-proposal]` 前缀。
- 基线：`main@d44022a46`。下文行号以此为准，实施前用 `rg` 重新定位。
- 已在 PR #1251（`012e37160`）实施。
- 用户已确认：
  - 所有自己发出的消息都可以编辑（steer 送达的除外），分组不改变编辑、撤回、删除的入口。
  - 一对一和多人会话使用同一套分组规则。

## 1. 连续的「你」的消息按队员的规则分组

**现状**：队员连续发的短消息会合成一组；「你」连发几条时，每条都重复「你」、头像和时间，中间还隔着一整行操作。
长会话里连发两三条很常见，间距约 62px，读起来很散。

### 1.1 分组规则

`public-message-grouping.ts:10` 的 `samePublicMessageSegment` 在开头加一个用户分支：

```ts
if (previous.authorType === 'user' && next.authorType === 'user') {
  if (previous.authorId !== next.authorId) return false
  const before = new Date(previous.createdAt), after = new Date(next.createdAt)
  const interval = after.getTime() - before.getTime()
  return interval >= 0 && interval <= PUBLIC_MESSAGE_GROUP_INTERVAL_MS && before.toDateString() === after.toDateString()
}
```

- 规则与队员一致：同一作者、同一天、相邻间隔不超过 5 分钟、前一条内容高度小于 320px。
- 不要求同一 Turn，因为用户消息本来就不按执行归属。
- 只认 `authorType === 'user'`。渠道入站的 `external_principal` 不并组。
- 其他作者类型的判断不变。

**高度测量**：量内容区，包括引用、图片、文件和气泡，不含操作行和回执。

- `usePublicMessageLayout.ts:51` 的选择器加上 `.conversation-bubble.user .message-surface`。
- 「你」的 `.message-surface` 里依次是引用、附件（`ThreadWorkspace.tsx:6522`）、气泡，最后是 `.message-action-line`（`:10881`）。
  内容的底边就是操作行的顶边：
  ```ts
  const actionLine = surface.closest('.conversation-bubble.user') ? surface.querySelector<HTMLElement>(':scope > .message-action-line') : null
  const bottom = footer?.classList.contains('message-delivery-footer') ? footer.getBoundingClientRect().bottom
    : actionLine ? actionLine.getBoundingClientRect().top : bounds.bottom
  ```
- 只有附件、没有正文的消息照样能量到。
- 图片未加载完时保留身份，这条现有判断（`:57-58`）对附件同样生效。
- 队员的转交 footer 分支不变。

**导出**：`ConversationExport.tsx:38`、`ThreadWorkspace.tsx:5759` 复用同一个函数，所以导出 HTML／PNG 的「组内只有末条显示时间」会自动覆盖用户消息。
这符合 `conversation-reading.md:224` 的既有规则，不需要另改。
`conversation-export-reader.ts:119` 只看带 `sourceAgentRunId` 的消息，不受影响。

### 1.2 样式（`styles.css`，放在 `:3626-3628` 队员分组规则之后）

```css
.conversation-bubble.user.is-group-continuation > .message-author-avatar-trigger { visibility: hidden; }
.conversation-bubble.user.is-group-continuation > .message-body > .bubble-meta { display: none; }
.timeline-virtual-row > .conversation-bubble.user.is-group-continuation { margin-top: 0; }
.timeline-virtual-row > .conversation-bubble.user.joins-next-message { margin-bottom: 0; }
@media (min-width: 761px) and (pointer: fine) {
  .conversation-bubble.user.joins-next-message:not(:has(.revision-editor)) .message-surface { position: relative; }
  .conversation-bubble.user.joins-next-message:not(:has(.revision-editor)) .message-action-line > .message-actions {
    position: absolute; z-index: 4; top: 0; right: 100%; width: auto; min-height: 0; margin: 0 6px 0 0; padding: 2px;
    border: 1px solid var(--line-strong); border-radius: 6px; background: var(--surface-raised); transform: none;
  }
  .conversation-bubble.user.joins-next-message:not(:has(.revision-editor)) .message-action-line:not(:has(> :not(.message-actions))) {
    height: 0; min-height: 0; margin: 0;
  }
}
```

**后续消息**：省去头像（保留头像列，左轴不动）和「你 · 时间」这一行。只有组末保留时间，这一点现有的 `joinsNextMessage` 逻辑已经处理。

**间距**：组内统一 8px，只定义一处。

- 虚拟列表外：现有同作者规则已经折叠成 8px。
- 虚拟列表内（多于 100 行）：行本身有 8px 的 padding，所以组内消息自身的 margin 清零。

**组首和中间消息的快捷操作**：

- 和队员组相同（参考 `:3629-3643`），悬停或键盘聚焦时，出现同样的凸起小工具条。
- 位置不同：队员正文是整栏宽，工具条放在右上缘；「你」的气泡贴着文字，工具条放在**气泡左侧外面，和气泡顶部齐平**，不压正文。
- 内容沿用原来的操作：
  - 一对一：复制、编辑（铅笔）、多选、「···」（分叉）。
  - 多人：复制、多选、「···」（编辑、撤回、删除、分叉）。
  - 现有显隐规则（`:3815-3825`）照常生效，包括菜单打开时常亮。

**回执不算快捷操作**：

- 「排队中」「未确认送达」等仍留在正文下方，带回执的消息保留这一行。
- 只剩快捷操作的行收起为 0 高度，例如一对一没有回执的情况。

**编辑中不浮起**：三条桌面规则都带 `:not(:has(.revision-editor))`，包括浮起和收起。

- 正在编辑的那条回到原来的底部操作行，时间、复制、更多都在编辑框下方，符合 `conversation-messages.md:98`「编辑期间保留气泡下方的时间、复制和更多操作」。
- 编辑时时间也会显示（`ThreadWorkspace.tsx:6319`）。

**窄窗口和粗指针**：不浮起，每条保留自己的底部操作行。头像和名字照样省去。

## 2. 顶栏计数为 0 时不显示

**现状**：新会话顶栏是「执行 0 · 单聊 0」，0 没有信息量，读起来像出错。

**改法**：只在计数大于 0 时渲染 `<small>`，非零计数的位置和样式不变。

- `ThreadDetailPopover.tsx:52`：`{!running && executionCount > 0 && <small>{executionCount}</small>}`
- `ThreadDetailPopover.tsx:141`：`{count > 0 && <small>{count}</small>}`
- `SingleChatPanel.tsx:1694`：`{conversations.length > 0 && <small>{conversations.length}</small>}`

入口的可访问名称如果拼接了数字，也一起检查，0 时不要读出「0」。

## 3. 未配置智能体的占位图标改为空的虚线方框

**现状**：`MemberRuntimePicker.tsx:45-46` 是方框里一条横线。在队员列表和 @ 菜单里，它像一个「移除」按钮。

**改法**：仍是中性占位（`structured-mentions.md:62`），改画一个空的虚线方框。把那两行换成：

```tsx
<rect x="3.5" y="3.5" width="13" height="13" rx="3.5" strokeDasharray="2.6 2.2" />
```

颜色、尺寸和 `strokeWidth` 都不变。用到这个图标的地方（队员页、@ 菜单、运行时选择）会一起变。

## 4. 首次引导第 2、3 步的内容区和标题左缘对齐

**现状**：在 1080px 的页面里，第 2 步（队员，940）和第 3 步（智能体，1000）的内容区都用 `margin: … auto 0` 居中。
1440 窗口下，它们比页面标题分别右移 70px 和 40px。

**改法**：`styles.css:5625` 改为 `margin: 28px 0 0`，`styles.css:5654` 改为 `margin: 22px 0 0`。

- 最大宽度、网格列和响应式规则（`:8434-8435`、`:9540`、`member-editor.css:1260/1303`）都不动。
- 1040 窗口下，第 3 步本来就已对齐，改后保持不变。

## 5. 不做（评审和实现都按这一节）

1. 不改编辑、撤回、删除、分叉的入口规则，也不改 `message_mutation.rs`。分组只改位置和显示。
2. 不给用户消息加 Turn、执行归属等新的分组条件，不加「展开组」之类的新交互。
3. 不新增常量和布局组件。320px 和 5 分钟沿用 `public-message-grouping.ts` 里的现有常量。
4. 下列项已核对，属于文档里的明确决定，不改：
   - 「会话／地图」切换。
   - 浮层底部「Esc 收起」。
   - 单聊「结束」。
   - 渠道身份说明。
   - 诊断「无需修复」。
   - 智能体「检查状态」。
   - 快速对话的「最近对话」。
   - 运行监控的「—」。
   - @ 菜单的键盘提示。
   - 侧栏「选择工作目录后…」。
   - 引导第 3 步的说明。
5. 不新增浏览器端到端测试。

## 6. 文档同步

- `docs/ui/components/conversation-messages.md:126-140`「连续队员消息与作者」：
  - 改名为「连续消息与作者」。
  - 补一段「你」的规则：同作者、同一天、≤5 分钟、前一条内容 <320px，不要求同一 Turn。
  - 补高度口径：引用、附件和气泡一起量。
  - 补快捷操作的位置：气泡左侧外面，与顶部齐平。
  - 补两条：回执留在正文下方；编辑中不浮起。
- `docs/ui/components/conversation-workspace.md:149-150`：补「计数为 0 时不显示数字」。
- `docs/ui/components/structured-mentions.md:62`：中性占位图标写明「空的虚线方框」。
- `docs/ui/components/first-run-onboarding.md`：队员页、智能体页写明「内容区与页面标题左缘对齐」。
- 在 `decisions.md` 记一条：
  - 「你」的连续消息按队员规则分组，组内快捷操作浮在气泡左侧。
  - 顶栏零计数不显示。

## 7. 验收

- **单元测试**：`public-message-grouping.test.ts` 补以下几例。
  - 用户↔用户：同作者 5 分钟内并组。
  - 跨日或超过 5 分钟不并组。
  - 作者不同不并组。
  - 用户↔队员不并组。
  - `external_principal` 不并组。
- **截图**：隔离数据的打包 App，Porcelain Day 和 Steel Night，1440×920。
  - 长会话（多于 100 行，走虚拟列表）：连续两条「你」组内间距是 8px，后一条没有头像和「你 · 时间」。
    悬停组首时，工具条在气泡左侧外面，顶部齐平，有「···」。
  - 少于 100 行的会话：组内间距同样是 8px。
  - 多人会话排队中：组首保留「排队中」，并且在正文下方；「···」里有编辑和撤回。
  - 一对一：组首没有空的操作行，工具条里有编辑（铅笔）。
  - 编辑组首消息：时间、复制、更多都在编辑框下方，没有浮起的工具条；保存或取消后恢复。
  - 带附件的「你」：附件加正文高于 320px 时，下一条保留身份；只有附件的消息也能参与分组。
  - 窄窗口（≤760）：每条保留底部操作行。
  - 新会话顶栏：「执行 · 单聊」没有 0；有执行后显示数字。
  - 队员页和 @ 菜单：未配置智能体显示虚线方框。
  - 首次引导第 2、3 步（1440 和 1040）：内容区左缘等于标题左缘。
  - 导出整个会话（HTML）：连续的「你」只在末条显示时间。
- **门禁**：`pnpm typecheck`、受影响的 Vitest、`pnpm docs:check`。

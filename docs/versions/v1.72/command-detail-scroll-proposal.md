---
document_type: implementation-proposal
version: v1.72
authority: proposed-command-detail-scroll-selection
status: accepted
revision: 1
confirmation_status: confirmed
last_updated: 2026-12-02
---

# 执行卡 Command 详情：滚动传递与 ⌘A R1

起因：执行卡里展开的命令结果有两个问题。

1. 在结果区内按 ⌘A 会选中整页，而不是只选中这条命令。
2. 结果区滚到底或顶后，再滚也带不动外层执行卡。

User 体验交互稿后选定 **方案 A：原生锁定**。结果区到达边缘后，**下一次**滑动交给执行卡，与 macOS 及 Chrome、Safari 的默认行为一致。
放弃的方案有两个：B 在同一次手势内由脚本把剩余滚动量接力给执行卡；C 取消内层滚动区。双击选词不在本次范围（User 决定不处理）。

- 交互稿：`docs/prototypes/command-detail-selection-20261202/index.html`（Git 忽略，存放在主检出目录）。
  画面由生产 `BusinessApp` 在夹具中渲染，提供现状、A、B 三组对比，均有 Porcelain Day 与 Steel Night。A 一侧不注入任何滚动脚本，行为完全来自生产 CSS。
- 基线：`main@786c44db3`。下文行号以此为准，实施前用文中的 `rg` 重新定位。

## 0. 现状（实测）

| 现象 | 位置 | 原因 |
| --- | --- | --- |
| 结果区获得焦点后按 ⌘A，选中 3734 字（整页），这条命令只有 978 字 | `ExecutionToolGroup.tsx:86` `handleToolResultKeyDown` | 只处理滚动键和 Escape，⌘A 走浏览器默认的整页全选 |
| 结果区到底后执行卡永远不动 | `styles.css:4359` `.tool-call-result-scroll` | `overscroll-behavior: contain` 阻断滚动传递 |
| 文件修改 diff 同上 | `styles.css:4342` `.modified-file-diff` | 同上 |
| 审批区命令预览同上；⌘A 也是整页 | `styles.css:4415` `.approval-dock-scroll > pre`；`ThreadWorkspace.tsx:10261` | 同上；`pre` 没有键盘处理 |

验证数据（`verify.mjs`，使用 `Input.synthesizeScrollGesture` 合成带手势阶段的滑动，近似触控板）：现状下两次滑动，执行卡都停在 0px；
方案 A 第一次滑 300px 时执行卡 0px，第二次滑 150px 时执行卡 150px。

## 1. 规则（规范性）

1. **滚动传递**：嵌在可滚动内容流里、自身有最大高度的纵向滚动区，使用浏览器默认的 `overscroll-behavior: auto`。
   内层到达边缘后，由浏览器在下一次滚动手势把滚动交给外层。不写 wheel 监听，也不在同一手势内接力。
2. **⌘A / Ctrl+A**：可聚焦的只读滚动区（`pre[tabindex][role=region]`）获得焦点时，⌘A 只选中该区域的全部文本；
   焦点不在这类区域时保持系统默认。复用 `file-preview-selection.ts` 的 `isPreviewSelectAll` / `selectPreviewContents`，
   与文件预览、Patch、文件修改 Review 的行为一致。
3. **可选提示**：命令结果区使用 `cursor: text`，与上方“点击展开”的 summary 行区分开。
4. **保留 `contain` 的地方**（不得改动）：
   - 文件预览的面板级滚动区（`.file-preview-markdown`、`.file-preview-patch-document`、CodeMirror）：外层没有可接手的滚动容器，`contain` 用于防止窗口回弹。
   - 正文代码块与表格的 `overscroll-behavior-x: contain`：防止触控板横滑触发后退。
   - 输入框 `.structured-mention-editor`，以及 @ 菜单、待发送队列、收件人列表等浮层：滚到头不应带动后面的页面。
   - 执行抽屉 `.execution-drawer-body` 等页面级滚动区。
5. 现有键盘滚动（Arrow、Page Up/Down、Space、Home/End）与 Escape 返回 summary 的行为不变。

## 2. 改动清单

### 2.1 CSS（`apps/desktop/src/renderer/src/styles.css`）

```sh
rg -n '^\.(tool-call-result-scroll|modified-file-diff) \{|^\.approval-dock-scroll > pre \{' apps/desktop/src/renderer/src/styles.css
```

| 选择器 | 改动 |
| --- | --- |
| `.tool-call-result-scroll`（:4359） | 删除 `overscroll-behavior: contain;`，增加 `cursor: text;` |
| `.modified-file-diff`（:4342） | 删除 `overscroll-behavior: contain;` |
| `.approval-dock-scroll > pre`（:4415） | 删除 `overscroll-behavior: contain;` |

只删除声明，不写 `overscroll-behavior: auto`，回到浏览器默认值即可。`.markdown-mermaid-source`（:9736）已经是默认值，无需改动。

### 2.2 ⌘A（`ExecutionToolGroup.tsx`）

在 `handleToolResultKeyDown` 开头、处理 Escape 之前加入：

```ts
import { isPreviewSelectAll, selectPreviewContents } from './file-preview-selection'

export function handleToolResultKeyDown(event, summary) {
  if (isPreviewSelectAll(event)) {
    selectPreviewContents(event, event.currentTarget)
    return
  }
  // 原有 Escape 与滚动键处理保持不变
}
```

`RunInputRow.tsx:67`（插话正文）复用同一个函数，会自动获得相同行为，符合规则 2。

### 2.3 审批区命令预览（`ThreadWorkspace.tsx`）

```sh
rg -n "完整审批请求，可滚动" apps/desktop/src/renderer/src/ThreadWorkspace.tsx
```

给这个 `pre` 加上 `onKeyDown={(event) => selectPreviewContents(event, event.currentTarget)}`。不接入 `handleToolResultKeyDown`，
因为审批区的 Escape 与滚动键语义不同，本次不改。

### 2.4 文档

- `docs/ui/components/conversation-execution.md`「Shell 命令与结果」：在“全文置于固定最大高度的可聚焦 `role=region` 中……Escape 只返回对应 summary”之后补充：
  到达边缘后，下一次滚动交给外层执行卡（浏览器默认滚动传递，不做同一手势接力）；焦点在区域内时 ⌘A/Ctrl+A 只选中该区域。
  文件修改 diff 与审批区命令预览适用同一滚动规则。
- `docs/versions/v1.72/decisions.md`：新增下一个可用编号的决定，标题如“嵌套只读滚动区使用原生滚动传递，⌘A 限定在聚焦区域”。
  写明理由：与系统一致、读到末尾时不被带走、实现只需 CSS。写明放弃同一手势接力的理由：与 macOS 手感不一致；220px 的区域轻轻一甩就会带走执行卡；需要非被动 wheel 监听。
  关联本提案与交互稿。
- `docs/versions/v1.72/README.md`：在合适的专题行加上本提案链接。
- 运行 `pnpm docs:check`。

## 3. 测试

| 测试 | 断言 |
| --- | --- |
| `theme-tokens.test.ts`（:569 附近） | `.tool-call-result-scroll`、`.modified-file-diff`、`.approval-dock-scroll > pre` 的规则块里不含 `overscroll-behavior`；`.tool-call-result-scroll` 含 `cursor: text`。保留 `:599` 对 `.structured-mention-editor` 的 `contain` 断言 |
| `ExecutionToolGroup.test.tsx` 或新增 `file-preview-selection` 单测 | `handleToolResultKeyDown` 收到 ⌘A（macOS）和 Ctrl+A 时 `preventDefault`，选区等于该 `pre` 的全部文本；带 Shift 或 Alt、输入法组合中时不拦截；Escape 与 PageDown 行为不回归 |
| 审批区 | 聚焦审批 `pre` 后按 ⌘A，选区只包含该 `pre` |

新增或修改 Rust 测试不在本次范围。前端测试按 [最小验证矩阵](../../development/local-workflow.md#最小验证矩阵) 选择。

## 4. 验收

1. 在 `pnpm dev` 隔离环境中打开一个已结束且带长输出的 Run（输出超过 220px），展开命令：
   - 指针悬停在结果区上，用触控板滑到底。第一次滑动时执行卡不动，再滑一次执行卡开始滚动。向上同理。
   - 单击结果区后按 ⌘A，只选中 `$ command` 与输出。点击结果区外的消息正文后按 ⌘A，仍为系统默认。
   - 方向键、Page Up/Down、Home/End、Escape 行为不变。
2. 文件修改 diff、审批区命令预览、插话正文重复第 1 步。
3. 回归：文件预览滚到底不带动窗口；输入框滚到底不带动消息列表；@ 菜单滚到底不带动页面。
4. Porcelain Day 与 Steel Night 各截一张展开状态的截图（[独立 UI 验收](../../development/ui-acceptance.md#独立-ui-验收)）。
5. 结果回填到本文「5. 实施结果」。

## 5. 实施结果

方案 A 已在 `main@786c44db3` 的独立 worktree 实施。命令结果、插话正文、内联文件 diff 与审批请求原文使用浏览器原生纵向滚动。命令结果、插话正文和审批原文复用文件预览的选区逻辑，聚焦后可用 ⌘A / Ctrl+A 选中该区域全文。交互约定与选择理由见 [Shell 命令与结果](../../ui/components/conversation-execution.md#shell-命令与结果)和 [V1.72-D102](decisions.md#v1-72-d102)。

### 交互验收

macOS 的隔离 `pnpm dev` 使用已结束 Run 的测试数据。桌面读取真实 Core 和 SQLite 中的 22 条执行记录。验收用 Chromium 分阶段手势输入，在鼠标只悬停时分别向下、向上滚动。下表记录外层的滚动位置，单位为 CSS 像素。

| 内层与外层 | 向下，起点 → 第一手势 → 第二手势 | 向上，起点 → 第一手势 → 第二手势 |
| --- | --- | --- |
| 命令结果 → 执行卡，Porcelain Day 和 Steel Night | 0 → 0 → 100 | 298 → 298 → 198 |
| 文件 diff → 执行卡，44 行差异 | 62 → 62 → 102 | 62 → 62 → 22 |
| 插话正文 → 执行卡，Chrome 生产组件夹具 | 6 → 6 → 46 | 106 → 106 → 66 |
| 审批 JSON → 待处理 Dock，Chrome 生产组件夹具 | 43 → 43 → 83 | 43 → 43 → 3 |

命令区内两种快捷键均选中全部 1060 个字符，选区两端都在同一条命令内。点击会话正文后，⌘A 恢复整页的 2525 字选区。End、Home、方向键、空格和 Page Down 可滚动结果，Escape 将焦点还给保持展开的命令行。Electron 命令夹具还检查了带 Shift、Alt 和输入法组合状态的按键。日间和夜间各保存了一张 1440 × 920 的展开截图，随本次 Thread 交付。手势由自动化输入生成。

### 回归检查

- `pnpm typecheck`、`pnpm docs:check`、命令与审批 Electron 夹具通过。Chrome 的插话来源定向用例覆盖用户和队员、当前窗口和历史消息四种组合。
- Chrome 使用生产 CSS 和长内容构造可滚动的内外两层。在 Markdown 与补丁文件预览、输入框、@ 菜单的上下边缘连续滑动两次，外层位移均为 0。Mermaid 源码在第二次滑动时带动外层。
- 全量 `pnpm test` 的 Vitest 有 3507 项通过、2 项跳过。Node 阶段的产品合同指纹断言仍期望数据库 schema 为 190，基线实际为 191。两项独立集成检查也在原基线复现了失败。插话套件的附件场景未显示发送选项，文件预览布局套件未等到首发按钮可用。

---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: implemented
revision: 2
last_updated: 2026-12-08
---

# Markdown 预览恢复阅读位置时滚错容器 R2

**保存和恢复阅读位置共用实际阅读容器，Markdown 表格用 `position: relative` 为读屏提示提供定位参照。**
只改 Renderer，不新增存储、契约字段或界面元素。阅读位置只保存在 Renderer 内存里，不用迁移。

R2 相对 R1 的修改（根据 Codex 评审和隔离 Chrome 实测）：
- 第 1、2 节写清什么时候会恢复：文件内容原地替换时触发，正文重新挂载时也触发。同一 Thread 内切换普通标签不会触发恢复；
- 第 4 节更正：旧版没有表格时，原地刷新本来就不会回到顶部；被改写的旧快照无法还原，但重启后就会清空；
- 第 5 节不用 jsdom（仓库没有安装），改为扩展现有的 `pnpm test:file-preview-layout`；
- 第 6 节补一步验收：保留快照，只重建正文。

## 1. 问题

用户本机 0.5.21：右侧打开 `document-model.md`，预览面板占满窗口高度，但正文只出现在面板顶部约 200px，
最下面一行被截掉一半，下面整片空白。

复现步骤：打开一份中后部有表格的 Markdown，往下滚，然后在外部修改文件，触发自动刷新。
刷新后正文可见高度从 1232px 掉到 200px。

隔离 Chrome 用生产代码的 `ReadingPanel`、Markdown 组件和 CSS 复现：带表格的样本里，外层可滚动距离为 1738px。

## 2. 原因

两个缺陷叠在一起。

**什么时候会恢复：** `ReadingPanel` 的恢复写在 `useLayoutEffect(..., [content])` 里，有两种触发方式：

- 文件内容原地替换（外部改动后自动刷新），正文节点保留；
- 正文重新挂载时仍有阅读快照，例如预览被缓存淘汰后重新加载。

同一 Thread 内切换普通标签时，面板只是隐藏（`FilePreviewPane.tsx:537` 的 `hidden`），正文节点还在，不会触发恢复。

**缺陷 A：选错恢复目标。** 恢复逻辑（`apps/desktop/src/renderer/src/FilePreviewPane.tsx:494`）：

```ts
const body = node.querySelector<HTMLElement>('.file-preview-markdown, .file-preview-content, .agent-run-file-review-scroll, .mission-activity-document')
```

`querySelector` 遇到选择器列表时，返回文档顺序里第一个匹配的元素，跟列表里的书写顺序无关。
`.file-preview-markdown`（第 267 行）在 `.file-preview-content`（第 432 行）里面，所以每次命中的都是外层。
`a67a795bc` 把已有的 Markdown 滚动层 `.file-preview-markdown` 加入了选择器列表，外层仍然先匹配。

外层 `.file-preview-content` 是 `overflow: hidden`（`styles.css:1997`），平时内容不溢出，设置 `scrollTop` 会被钳成 0。
所以没有表格时，原地刷新不受影响（正文节点自己保留了滚动位置）；只有正文重新挂载时，正文得不到恢复，会回到顶部。

保存逻辑在第 508 行，也把 `.file-preview-content` 列为保存来源。外层一旦被滚动，它的偏移会写进同一个 `scrollTop`。

**缺陷 B：表格让外层也能滚动。** `MarkdownTableFrame.tsx:55` 里有一个读屏用的 `<span className="sr-only">`，
样式是 `position: absolute`（`styles.css:2327`）。从它往上，第一个设了定位的祖先是 `.file-preview-content`（`position: relative`），
中间的 `.markdown-table-frame`、`.file-preview-markdown` 都没有定位。所以 span 按它在长文档里的原始位置挂到外层，
外层的可滚动高度被撑大。`overflow: hidden` 只是不显示滚动条，代码设置 `scrollTop` 仍然生效。

A 和 B 同时出现时：保存下来的正文偏移（例如 1000px）被写到外层，整个正文框跟着上移 1000px。
正文框本身只有一屏高，上移后面板里只剩顶部一截，下面是空白。

## 3. 改法

### 3.1 去掉 `.file-preview-content` 这个滚动目标（必改，修复缺陷 A）

`FilePreviewPane.tsx` 的保存和恢复共用同一份选择器列表，匹配 `.file-preview-markdown`、
`.agent-run-file-review-scroll` 和 `.mission-activity-document`。

为什么直接删、不改成按优先级查找：

- `.file-preview-content` 是 `overflow: hidden`，正常情况下用户无法滚动它，所以它不该是阅读位置的来源或目标。
  它原本是 Markdown 加独立滚动层之前的滚动容器，现在只剩历史遗留。
- 剩下三个类分属不同标签类型：文件标签是 `.file-preview-markdown`，文件变更标签是 `.agent-run-file-review-scroll`，
  任务动态标签是 `.mission-activity-document`。它们互不嵌套，同一个 `ReadingPanel` 里最多命中一个，
  按文档顺序取第一个就是对的。
- 代码文件用 `.cm-scroller`，图片用 `.file-preview-image-*`，都走各自的分支，不受这次修改影响。

`FilePreviewFind.tsx:229/239` 也用到 `.file-preview-content`，但那里只是测量位置、观察尺寸，不设置滚动，**不改**。

### 3.2 让表格的读屏文本留在表格框内（一行 CSS，修复缺陷 B）

`styles.css:3728` 的 `.markdown-table-frame` 加上 `position: relative`。

`sr-only` 改为以表格框为定位参照，留在 `.file-preview-markdown` 的滚动内容里，外层不会再出现可滚动高度。
会话消息里的表格共用这个组件，同样受益。表格框内的复制按钮和错误提示都不是绝对定位，加这一行不改变外观。

只改 3.1 就能消除这次的空白。3.2 去掉的是“外层能被滚动”这个前提，避免以后别的代码（例如 `scrollIntoView`）
再滚到外层。只要一行，建议一起改。

## 4. 对现有用户的影响

- 修复前：带表格的 Markdown，在原地刷新或重新挂载后可能出现大片空白。没有表格时，原地刷新正常，重新挂载后回到顶部。
- 修复后：两种情况都停在原来的阅读位置，不再出现空白。
- 旧快照：旧版刷新时把正文的偏移（例如 2100px）写到外层，浏览器钳到 1738px，外层的滚动事件随即用 1738px 改写快照。
  被改写的位置无法反推，本次不尝试还原。快照只在 Renderer 内存里（`file-preview-session.ts` 的 `FilePreviewSessionStore`），
  升级后重启就会清空，不用迁移。

## 5. 测试

`pnpm test:file-preview-layout` 在隔离 Electron 里挂载生产预览。夹具分别打开带表格和纯文本的长 Markdown，
滚到文档中段，模拟文件更新通知并读取新内容。定向运行使用 `ROVAI_FILE_PREVIEW_CASE=markdown-reading`。

1. 自动刷新后显示新内容，正文 `scrollTop` 保持原值。
2. 切换标签再返回时保留位置。调用夹具的 `rebuildPreview()` 重建正文后，也恢复到原偏移。
3. 每一步外层容器 `scrollTop === 0`，`scrollHeight === clientHeight`，正文可见高度等于容器高度。

## 6. 验收

按[独立 UI 验收流程](../../development/ui-acceptance.md#独立-ui-验收)，用 `pnpm dev` 启动隔离环境（不要使用日常 `userData`）：

1. 打开一份约 1/2 处有表格、总长超过 3 屏的 Markdown，滚到表格下方。
2. 在外部编辑器里修改这个文件并保存，先确认预览里已经显示出新内容，再检查：正文停在原来的位置并占满面板，不出现空白。
3. 切换普通标签再返回，正文保留位置。保留阅读快照并重建正文时，使用第 5 节的 `rebuildPreview()` 验证。
4. 另取一份没有表格的 Markdown 重复第 1–3 步，第 3 步不应回到顶部。
5. 回归：代码文件、图片、文件变更标签切换时，阅读位置照旧保留。

隔离夹具使用 `ROVAI_KEEP_FILE_PREVIEW_FIXTURE=1` 时保留刷新前、刷新后和重建后的截图。

## 7. 不保证的边界

- Markdown 内容大幅变化（例如中间删掉一半）后，按像素恢复可能落到不同的段落。本次不改成按行或按标题恢复。
- 补丁预览 `.file-preview-patch-document` 现在本来就不保存阅读位置，不在本次范围内。

## 8. 实施结果

以 `040885be8` 的生产 Renderer 做隔离 Electron 对照。旧版在带表格样本刷新时滚动了外层容器 `467px`，
在纯文本样本重建时把正文位置从 `1682px` 丢回顶部。修复后，两份样本在刷新、切换标签和重建时都保留正文偏移，
外层滚动量为 `0`，正文占满预览。已保存表格自动刷新和纯文本重建的修复前后截图。

Markdown 定向回归、代码与 Diff 标签的滚动回归、图片阅读回归及共享表格复制通过。完整文件预览布局套件在基线与
修复分支均停在既有的首次执行提交用例。文件引用导航套件在两边均停在关开预览后的会话草稿断言。

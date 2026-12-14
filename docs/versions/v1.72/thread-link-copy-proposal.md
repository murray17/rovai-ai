---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: accepted
revision: 2
confirmation_status: confirmed
last_updated: 2026-12-13
---

# 复制会话链接与引用直接打开 R2

侧栏菜单原有「复制会话 ID」，复制出来的裸 ID 粘到哪里都只是一串文字。本提案把它改为「复制会话链接」，
复制内容为 `rovai://thread/<id>`。这个链接粘到输入框里变成会话引用，粘到搜索框能按 ID 找到会话，
队员消息里同样的 Markdown 链接也渲染成可以点的引用。

同时简化引用的点击：输入框和消息正文里的会话、使命引用，点击后直接进入目标，不再弹出预览浮层。
浮层里的「移除引用」「重新选择」「打开」随之删除。

只改 Renderer、测试和 UI 文档，另出 [Thread Reference v4](../../contracts/thread-reference-v4.md)，为粘贴单个引用链接开例外。不改 Core、数据库、接口、消息格式和模型输入。
实施基线为 `9a777121b`，决定见 [D129](decisions.md#v1-72-d129)。用户已在交互稿上确认全部交互（2026-12-13）。

## 0. 原则

1. 所有链接识别都走同一个纯函数（§1）；不合法的 ID 一律按现状处理，不报错、不提示。
2. 不新增菜单项、入口、提示文字、Toast 或设置。菜单只改一项文案。
3. 引用的标记外观、尺寸、可用性展示保持现状，只改点击结果。
4. 文件引用（文件、目录）的详情浮层不在本提案范围内，保持现状。

## 1. 链接解析

位置：`apps/desktop/src/renderer/src/thread-reference.ts`。

新增 `parseReferenceLink(text: string): { kind: 'thread' | 'mission'; id: string; label?: string } | null`，规则如下：

- 先去掉首尾空白，整段必须**恰好是**下列两种形式之一：
  - 裸链接：`rovai://thread/<id>` 或 `rovai://mission/<id>`。
  - 单个 Markdown 链接：`[标签](rovai://thread/<id>)` 或 `[标签](rovai://mission/<id>)`。标签反转义后作为 `label`。
- `<id>` 使用现有校验：会话用 `isThreadId`，使命用 `validReferenceAtom` 里的同一正则（顺手抽成常量共用）。
- 其他情况一律返回 `null`，包括链接前后还有文字、有多个链接、协议大小写不符、带查询串或片段。

## 2. 复制会话链接

位置：`ThreadNavigation.tsx`、`locales/en.json`。

- `campNavigationMenuLabels` 第 4 项改为「复制会话链接」（英文 `Copy thread link`）。位置、图标（`copy`）、`key` 的语义不变，桌面和手机共用这一套菜单。
- `copyThreadIdToClipboard` 改为 `copyThreadLinkToClipboard(thread)`，调用
  `writeClipboardText(link, html)`：
  - `text/plain`：`rovai://thread/<id>`
  - `text/html`：`<a href="rovai://thread/<id>">标题</a>`。标题取导航行当前显示的标题（`formatThreadTitle`），做 HTML 转义。
- 失败文案改为「无法复制会话链接，请重试。」（英文 `Failed to copy thread link. Please try again.`），删除旧的两条 ID 文案。
- 成功时仍然不显示 Toast（现有规则）。

## 3. 粘贴成引用

位置：`RovaiComposerExtension.ts` 的 `PASTE_COMMAND`。

在现有分支里，「输入框自有剪贴板格式」和「结构化消息 HTML」两条优先路径之后、`$insertPastedWebLink` 之前加一步：

- 只在提供引用候选的输入框里生效，也就是 `@` 能选会话、使命的那些输入框；单聊和使命描述照旧粘贴文字。实现时用与引用候选相同的判断，不另造开关。
- 剪贴板纯文本经 `parseReferenceLink` 解析成功时，在光标处插入对应的 `thread_reference` / `mission_reference` Atom，后面跟一个空格，和用 `@` 选中后的结果一致。
- Atom 的 `labelFallback` 按以下顺序取值：Markdown 标签 → 剪贴板 HTML 中 `href` 与该链接完全相同的 `<a>` 的文字 → 不设。不设时由现有的 `threadReferences.resolve` 显示当前标题。
- 解析失败时走原路径，行为与现在完全一样。

这条规则就是 [Thread Reference v4](../../contracts/thread-reference-v4.md#粘贴单个引用链接) 新开的例外，其余文字和链接仍不升级成引用。发送规则不变：只有引用、没有文字和提及时，仍按空输入处理。

## 4. 消息里的会话、使命链接

位置：`SafeMarkdown.tsx`。

现状：`rehype-sanitize` 会去掉 `rovai:` 协议，`a` 分支把非网页链接渲染成 `markdown-inert-link`（灰色等宽、不可点）。队员写的 `[标题](rovai://thread/<id>)` 因此不可点。

改为：

- 在 remark 阶段（与 `remarkFileLinks` 同处）把 `parseReferenceLink` 认出的链接改写为内部片段，例如 `#rovai-reference=<kind>:<id>`，让它通过清洗。做法与文件引用的 `FILE_REFERENCE_FRAGMENT` 相同。这里对单个 link 节点的 `url` 做解析，不要求整段文字。
- `a` 分支遇到该片段时渲染 `InlineThreadReference`，传入 `{ kind: 'thread_reference', threadId, titleAtSend }` 或使命对应的 segment。`titleAtSend` 取链接文字（`markdownHeadingText(children).trim()`），为空时用 ID。
- 渲染结果与用户消息里的引用完全相同：同一组件、同一样式。复制和选文引用沿用该组件的现有行为：选文按 [Message Quotes v2](../../contracts/message-quotes-v2.md) 只取可见文字（标题），与改动前的灰色文字相同，模型输入不变。不为此新增任何处理。
- 不合法的 ID 保持现状（inert）。网页链接、文件链接、标题锚点的分支不变。

## 5. 点击引用直接进入

位置：`ThreadReferencePreview.tsx`、`StructuredMentionComposer.tsx`、`BusinessApp.tsx`，以及引用预览的样式和文案。

- `ThreadReferencePreviewProvider` 只保留对外提供的 `open(reference)`，直接调用现有的 `onOpen`。可以改名为 `ThreadReferenceOpenProvider`，Popover、`threadReferences.resolve` 读取、`opening` 状态全部删除。
- `InlineThreadReference`：点击时如果没有选中文字，调用 `open(reference)`。没有 Provider 的场景（导出等）保持非按钮 `span`。
- 输入框里的会话、使命 Atom：点击或在单独键盘选中时按 Enter，调用 `open(reference)`。`remove`、`replace`、`restoreFocus` 这几个参数删掉。移除用退格键；重选就是删掉后再 `@`。
- 跨会话作者行的「来自 ‹会话›」本来就直接打开，改用同一个 `open`，删掉它自己单独拿 `onOpen` 的 context。
- 打开失败：
  - 会话：沿用 `activateThread` 和导航层现有的处理，不新增提示。
  - 使命：沿用 `onOpen` 抛出「引用不可用」时 `notifyError` 的现有提示。
  - 实现时按现有入口（侧栏、搜索）打开已删除会话的行为核对，保持一致即可。
- 草稿：输入框内容按会话保存，跳走后回来仍在。交互稿已在夹具里验证，实现时不需要额外处理。
- 删除不再使用的样式（`.ref-popover*`、`.ref-meta`、`.ref-unavailable-text`、`.ref-popover-actions`、`.ref-text-button` 中仅供浮层使用的部分）和文案（「引用详情」「移除引用」「重新选择」「读取中…」「暂时无法读取」等）。删除前先确认这些没有别处在用，尤其不能删到文件详情浮层的。

## 6. 搜索框与归档筛选取 ID

位置：`camp-navigation-search.ts`、`thread-archive.ts`。

- 导航搜索 `search(input)`：去掉首尾空白后，如果 `parseReferenceLink` 得到会话链接，用该 ID 作为 `query`。输入框照样显示用户粘贴的原文，其后走现有的 ID 查询（不搜正文、空结果显示「没有找到这个会话。」）。使命链接不做特殊处理。
- 归档页筛选 `archiveView`：同样从会话链接里取出 ID 再匹配。
- 裸 ID 照旧能搜，不受影响。

## 7. 不做

- 不把 `rovai://` 注册为系统协议（在浏览器或外部应用里点链接拉起 App）。
- 不给使命加「复制链接」入口。
- 不改发送规则、模型输入、Core 的引用投影和 `rovai send --thread-id` 的参数。队员看到的会话引用本来就是 `[标题](rovai://thread/<id>)`。
- 链接混在一段文字里粘贴时不转换。

## 8. 测试

都用纯函数或现有的 Renderer 单测，不新增浏览器级测试。

- `parseReferenceLink`：裸链接、Markdown 链接、首尾空白、反转义标签、非法 ID、前后有文字、两个链接、`http` 链接、使命链接。
- 复制：`copyThreadLinkToClipboard` 写入的 text 和 html（标题含 `<`、`&`、`"`）；菜单文案。
- 粘贴：会话链接、使命链接、Markdown 链接、HTML 带标题、不支持引用的输入框、链接混在文字中。前三种生成 Atom 且 `labelFallback` 正确，后两种保持原文。
- Markdown：会话、使命链接渲染成 `ref-message-link` 按钮，`data-quote-reference-source` 正确；非法 ID 仍是 `markdown-inert-link`；网页和文件链接不变。
- 点击：消息引用、输入框 Atom（点击和 Enter）都调用 `onOpen`，不渲染浮层；选中文字时点击不打开。
- 搜索与归档：会话链接和裸 ID 都按 ID 命中；使命链接、链接后带文字按普通文本处理。
- 更新或删除现有断言引用浮层的用例：`App.test.ts` 中相关断言、`scripts/fixtures/thread-references` 与 `scripts/smoke-thread-references.mjs`、`scripts/accept-sidebar-ui.mjs` 中的「复制会话 ID」。

## 9. 文档

- 合同：v4 已登记到 `docs/contracts/README.md` 当前表，v3 移到 `history.md`，`structured-mentions.md` 和 `camp-composer-draft.md` 已改链 v4。实施完成后把 v4 和 D129 一起改为 accepted。
- `docs/ui/components/app-shell-navigation.md`：会话菜单第 74–79 行改为「复制会话链接」，并写明复制内容（text 和 html）；搜索一节补一句「粘贴会话链接按 ID 查找」。
- `docs/ui/host-web-mobile.md` 第 51 行：菜单项名称。
- `docs/ui/components/structured-mentions.md`：第 130 行 Enter 改为直接打开；第 286–293 行删去引用详情、移除/重选的规则，改为「点击或 Enter 直接打开目标；移除用删除键」；补充粘贴会话或使命链接生成 Atom 的规则。第 303 行的文件详情不动。
- `docs/ui/components/conversation-messages.md`「文字、网页链接与代码」一节：补充会话、使命链接渲染为引用标记、点击直接打开。

## 10. 验收

按 [本地开发工作流](../../development/local-workflow.md) 用 `pnpm dev` 和隔离数据目录：

1. 侧栏右键会话，菜单第 4 项为「复制会话链接」；复制后在另一个会话的输入框里，在文字中间粘贴，出现带标题的会话引用，可以发送。
2. 在输入框外的编辑器里粘贴，得到 `rovai://thread/<id>` 纯文本；把这段纯文本粘回输入框，得到会话引用，并显示当前标题。
3. 让队员回复一条包含会话链接的消息，链接显示为引用标记，点击直接进入该会话。
4. 点击输入框里的引用直接进入目标会话；按 ← 返回后，草稿仍在。
5. 搜索框分别粘贴链接和裸 ID，都能直接找到该会话。
6. 手机 Web（390×844）：长按会话行复制链接，重复 1、3、5。

截图按 [独立 UI 验收](../../development/ui-acceptance.md#独立-ui-验收) 采集，覆盖日间和夜间配色。

## 11. 交互稿

本机 Git 忽略目录 `docs/prototypes/thread-link-copy-20261213/index.html`，包括 7 个场景，每个场景有现状和建议两侧，另附手机截图。
提案补丁 `capture/apply-proposal.mjs` 可作为改动清单的参考，但实现以本文为准。
交互稿里只转换裸链接；粘贴单个 Markdown 链接、使命链接以及第 5 节删除浮层，是本文补充的规则。

## 修订

- R2：Codex 评审指出两处冲突。粘贴转引用与 Thread Reference v1「链接不升级成引用」冲突，为此新增 v4，只为粘贴单个链接开例外。§4 原文「引用时还原成 Markdown 链接」写错了，选文只取可见文字，现已改正，行为不变。

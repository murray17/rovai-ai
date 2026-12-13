---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: implemented
revision: 1
review_baseline: c371a9b7c
last_updated: 2026-12-13
---

# 网页版旧草稿自动迁入当前标签页，去掉升级弹窗

**升级后第一次打开网页版时，页面直接把这个浏览器里的旧版共享草稿迁入当前标签页，不弹窗、不提示。迁入失败时原稿留在原处，下次打开页面自动重试。**

## 1. 现状

PR #1288（`09e7999ce`）把网页版草稿从浏览器共享的 `localStorage` 改为按标签页隔离的 `sessionStorage`。旧草稿没有编辑身份，现在由用户在弹窗里决定去留：

| 位置 | 行为 |
| --- | --- |
| `apps/web/src/composer-storage.ts` 的 `legacyDraftRecovery` | 页面加载时找出当前账号可访问会话的旧草稿，返回一个迁入函数，等用户点击后才执行 |
| `apps/web/src/main.tsx` | 弹出「恢复旧版草稿？」，用户选择之前整个界面不渲染 |
| 选「暂不恢复」 | 原稿保留但界面看不到，之后每次打开页面都会再弹 |
| 读取或写入失败 | 显示两条报错之一 |

问题：用户要回答一个看不懂的技术问题（「恢复后仅在这个标签页中可用」），不选就用不了 App，选「暂不恢复」会被反复打扰。

## 2. 改法

### 2.1 迁入改为直接执行

`legacyDraftRecovery` 改名为 `moveLegacyDrafts`，直接完成迁入，返回 `Promise<void>`：

1. 枚举 `localStorage` 中的旧草稿，沿用 `localComposerDraftIds(legacy)`。
2. 跳过当前标签页已有该会话草稿的条目；跳过读不出或格式不兼容的条目，沿用现有 `loadLocalThreadComposerDraft` 校验，`UnsupportedComposerDocumentError` 同样跳过。
3. 没有候选时直接返回，不发请求。
4. 用 `navigation.threads` 筛出当前账号可访问的会话，其余原样保留。
5. 逐条写入标签页存储，写入成功后删除 `localStorage` 原稿。写入抛错时停止，已迁入的不回滚，未迁入的原稿保留。

删除闭包和点击前后的二次比对（`legacy.getItem(key) !== raw`）。二次比对只为覆盖等待用户点击期间原稿被改的情况，直接执行后不再需要。

### 2.2 页面加载

`main.tsx` 的 `openWorkspace` 在现有位置（`setAdapter` 之前，第一个输入框挂载之前）`await moveLegacyDrafts(client)`。抛错直接忽略，不调用 `setError`。

删除 `restoreDrafts` 状态、整段弹窗、外壳上的 `!restoreDrafts` 渲染条件，以及不再使用的 `Dialog`、`AppDialog*` 导入。

### 2.3 文案

`apps/desktop/src/renderer/src/locales/en.json` 删除以下 6 条：

- 「恢复旧版草稿？」
- 「此浏览器保存了旧版会话草稿。恢复后仅在这个标签页中可用。选择暂不恢复会保留原稿。」
- 「暂不恢复」
- 「恢复到当前标签页」
- 「旧版草稿暂时无法读取，请刷新后重试。」
- 「未能恢复全部草稿。未恢复的原稿已保留，请刷新后重试。」

### 2.4 文档

- `docs/ui/host-web-connection-recovery.md`「标签页草稿」第二段改为：旧版浏览器草稿没有编辑身份。页面加载时自动迁入当前标签页，只迁当前账号可访问的会话，跳过本标签页已有新稿的会话。写入成功后才删除原稿，失败时原稿保留，下次加载重试。无弹窗、无提示。
- `docs/architecture/unified-rust-host.md` 中「旧版共享草稿由用户选择恢复」改为「旧版共享草稿在页面加载时自动迁入当前标签页」，链接不变。
- 实施时在本版 `decisions.md` 记一条决定，`README.md` 交付表加一行。

## 3. 用户看到的变化

| 场景 | 现在 | 改后 |
| --- | --- | --- |
| 升级后第一次打开网页版 | 弹窗，选择后才能用 | 直接进入，打开会话时旧草稿已在输入框 |
| 选「暂不恢复」之后 | 每次打开页面都再弹 | 不再有这个选择 |
| 读取或写入失败 | 显示报错 | 无提示，原稿保留，下次打开页面重试 |
| 没有旧草稿的用户 | 无变化 | 无变化，也不多发请求 |

桌面端、Core 和新草稿的标签页隔离规则都不变。

## 4. 不保证的边界

- **升级时开着多个网页标签页**：旧版所有标签页共用一份草稿，升级后只能归一个标签页，即最先加载新版页面的那个。其他标签页里同一会话的输入框为空。
- **迁入后关闭该标签页**：草稿随标签页消失。这是现行标签页隔离规则，本提案不改。
- **同一浏览器里的其他账号**：它们的旧草稿不迁也不删，等该账号登录时再迁入。

## 5. 不做

- 不改成「打开某个会话时才迁入该会话的旧草稿」。那样「新对话」查找草稿时必须同时扫描旧存储，才能找回未激活会话的旧草稿，复杂度与 PR #1290 中已删除的桌面旧草稿搬运同类，收益只落在多标签页同时升级这一边界。
- 不加任何提示、入口或设置项。

## 6. 测试

- `apps/web/src/composer-storage.test.ts`：「only moves an explicitly accepted, readable legacy draft and never overwrites newer input」改为直接迁入，保留现有断言：不可访问会话、损坏和未来格式的原稿不动；标签页已有新稿时不覆盖，原稿保留；写入失败时原稿保留。新增一条：没有旧草稿时 `request` 未被调用。
- `scripts/lib/host-web-sessions.test.mjs`：「legacy drafts stay intact until explicitly restored to this tab」改为：写入旧草稿，刷新页面，确认页面上没有 `.app-dialog`，打开会话后输入框显示旧草稿，`localStorage` 里的原稿已删除。`validation.json` 的字段不变。

---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: implemented
revision: 1
confirmation_status: confirmed
last_updated: 2026-12-09
---

# 文件卡片：保存后定位 R1

**建议：在桌面端保存成功后，队员文件行右侧的下载箭头换成文件夹按钮，点击后在系统文件管理器里定位刚保存的文件。“另存为…”放进右键菜单。记录只保存在内存里，每个窗口最多 64 条。**

- 分支 `rovai/attachment-saved-reveal`，基线 `main@68d96b77e`。下文行号以此为准，实施前用 `rg` 重新定位。
- 只改 Desktop 原生端。Web 端、Core、数据库、消息和 Runtime 输入都不变。
- 用户已确认：
  - 采用简化方案：不引入记录 ID；保存结果不新增字段；渲染层只多一个“已保存”标记。
  - 每个窗口最多保留 64 个附件的最近成功保存记录（规则见 §3）。

## 1. 交互

| 状态 | 右侧图标 | 点击 | title／可访问名称 |
| --- | --- | --- | --- |
| 没有保存记录 | 下载箭头 | 打开系统保存窗口 | 下载文件 |
| 保存窗口已打开或正在写入 | 转圈，禁用 | — | 准备下载… |
| **已保存** | **文件夹（带定位箭头）** | **定位上次保存的文件** | **在 Finder 中显示已保存的文件** |
| 首次保存失败 | 重试 | 重新保存 | 下载失败，点击重试 |

- Windows 文案为“在文件资源管理器中显示已保存的文件”，Linux 为“显示已保存文件所在位置”。
- 保存成功后只换图标，**不自动打开**文件管理器。
- 按钮的显示时机、尺寸和命中区不变，规则见 [conversation-messages.md](../../ui/components/conversation-messages.md) 中“队员普通文件行右侧提供独立下载按钮”那一段。已保存状态也不常驻显示。
- 文件夹图标复用 `AttachmentRevealGlyph` 用到的 `FOLDER_PATH` 和 `FOLDER_REVEAL_ARROW_PATH`，和菜单里的“显示”保持同一套视觉语言。

**右键菜单**（仅限显示下载按钮的 Desktop 原生队员文件行）：

- 新增 **“另存为…”**：始终显示，和点击下载箭头走同一个保存流程。
- 原有的“在 Finder 中显示”在这类行里改为 **“在 Finder 中显示原文件”**，和右侧按钮定位的已保存文件区分开。其他卡片的文案不变。

**反馈**：

| 场景 | 处理 |
| --- | --- |
| 已保存后再次另存为：成功 | 更新记录，继续显示文件夹 |
| 已保存后再次另存为：取消 | 不做任何处理 |
| 另存为时源文件不可用 | 更新卡片的文件状态。Toast 提示“此附件当前不可用”。保留已有的定位入口。 |
| 已保存后再次另存为：其他失败 | 保留文件夹按钮。Toast 提示“另存为失败，请重试”。 |
| 从菜单首次另存为：其他失败 | Toast 提示“另存为失败，请重试”。 |
| 定位时文件已不存在 | 恢复下载箭头；Toast 提示“已保存的文件已移动或删除，请重新保存” |
| 定位时记录已被淘汰或清空 | 恢复下载箭头；Toast 提示“定位记录已失效，请重新保存”（文件其实还在，**不能**说成已删除） |
| 文件还在，但系统定位失败 | 保留文件夹按钮；Toast 提示“无法在 Finder 中显示已保存的文件”（按平台换文案） |

定位失败时不改为定位原文件。

## 2. 实现

### 2.1 合同

文件：`packages/contracts/src/index.ts`，`AttachmentSaveResult` 在第 1769 行附近，`RovaiApi.attachments` 在第 4975 行附近。

```ts
export interface AttachmentSavedCopyRevealResult {
  revealed: boolean
  error: 'no_record' | 'missing' | 'reveal_failed' | null
}

attachments: {
  // 现有 open / reveal / save 不变
  revealSavedCopy(locator: LocalAttachmentOwnerLocator): Promise<AttachmentSavedCopyRevealResult>
}
```

`AttachmentSaveResult` **保持不变**。结果里仍然不包含任何路径。

### 2.2 主进程

**记录表**：新建 `apps/desktop/src/main/attachment-saved-copies.ts`。

```ts
export function createSavedCopies(limit = 64) {
  const windows = new Map<number, Map<string, string>>()   // webContentsId → (locatorKey → 目标路径)
  return {
    remember(windowId, key, path) { /* delete 后 set，挪到最新；size > limit 时删掉第一个 key */ },
    get(windowId, key), forget(windowId, key), clear(windowId)
  }
}
export function savedCopyKey(locator: LocalAttachmentOwnerLocator): string  // 按字段排序后序列化，与渲染层的 key 规则一致
export async function revealSavedCopy(copies, windowId, key, show: (path: string) => void): Promise<AttachmentSavedCopyRevealResult>
//  没有记录                      → no_record
//  lstat 返回 ENOENT/ENOTDIR     → forget，返回 missing
//  其他异常                      → reveal_failed（保留记录）
//  文件存在                      → show(path)，返回 revealed
```

**保存时记录**：`apps/desktop/src/main/index.ts:2444` 的 `rovai:attachment-save`。

- `saveDesktopAttachment` **不改**。在 handler 里，用 `chooseDestination` 的闭包记下用户选择的路径。
- `result.saved === true` 且 `!event.sender.isDestroyed()` 时，执行 `remember(event.sender.id, key, destination)`。
- 用户保存到原文件本身时也照常记录，`copyAttachmentFile` 已经会直接返回。

**定位**：新增 IPC `rovai:attachment-reveal-saved-copy`。

- 先 `requireAttachmentOwnerLocator(value)`，再调用 `revealSavedCopy(copies, event.sender.id, key, shell.showItemInFolder)`。
- 渲染层只传 locator。

**清理**：在窗口创建处（`index.ts:957` 附近，与 `will-navigate` 相邻），使用已有的 `webContentsId`：

- `window.webContents.on('destroyed', …)` → `clear(webContentsId)`。
- `window.webContents.on('did-start-navigation', d => d.isMainFrame && !d.isSameDocument && clear(webContentsId))`，覆盖刷新和重新加载。

**预加载**：在 `apps/desktop/src/preload/index.ts:550` 附近，增加 `revealSavedCopy(locator)`，内容是 `ipcRenderer.invoke` 调用。

### 2.3 渲染层

**客户端类型**：

- `camp-client.tsx:50`：把 `Partial<Pick<…, 'save'>>` 扩展为 `'save' | 'revealSavedCopy'`。
- `desktop-camp-client.ts:38`：接上 `revealSavedCopy`。

**共享状态**：`attachment-download.ts`，在现有 `pending` 表旁边增加。

```ts
const saved = new WeakMap<ThreadClient, Map<string, true>>()    // 每个客户端最多 64 条，淘汰规则同主进程
const listeners = new Set<() => void>()

export function attachmentSaveState(client, locator): 'saving' | 'saved' | 'none'   // 返回原始值，可以直接给 useSyncExternalStore 用
export function subscribeAttachmentDownloads(listener): () => void
export function forgetSavedAttachmentCopy(client, locator): void
```

- `startAttachmentDownload` 在请求开始和结束时各通知一次 `listeners`。原生端 `result.saved` 为真时写入 `saved`，同时触发通知。
- 文件顶部的注释“settled results never become a second cache”改为：“只保留窗口内最近一次成功保存的标记，不保留路径”。

**按钮**：`AttachmentCard.tsx:489` 的 `AttachmentDownloadButton`。

- 用 `useSyncExternalStore(subscribeAttachmentDownloads, () => attachmentSaveState(client, locator))` 读出 `saving / saved / none`。保留现有本地 `error` 状态，只用于“首次失败 → 重试”。
- 图标判断顺序：`saving` → 转圈；`saved` → 文件夹；`error` → 重试；其余 → 下载。
- `saved` 时点击调用 `client.attachments.revealSavedCopy(locator)`，结果按 §1 的反馈表处理。`missing` 和 `no_record` 都要调用 `forgetSavedAttachmentCopy`。
- 新增 `onNotify` 属性，从卡片传入，用于 §1 中的 Toast。
- 定位没有忙碌状态，不需要转圈，也不禁用按钮。

**菜单**：`AttachmentCard.tsx:419` 附近。

- 当 `downloadable && client.attachments.kind === 'native'` 时，在“使用系统应用打开”之前插入“另存为…”。
- 点击后调用 `startAttachmentDownload(client, locator)`，失败时 `onNotify`。按钮通过订阅自动进入转圈，再切换到文件夹。
- 同样的条件下，`revealLabel` 改为“…显示原文件”的版本。

已挂载、记录却被第 65 次保存淘汰的卡片，会通过订阅自动恢复为下载箭头。主进程和渲染层的记录偶尔对不上时（例如同一窗口切换了客户端），由 `no_record` 兜底。

## 3. 记录的生命周期与上限

- 只保存在内存中，不写入数据库、配置、`localStorage` 或消息。
- 主进程按 `webContents` 记录，渲染层按客户端记录，**各自最多 64 条**。
- 同一个附件再次保存成功，只更新路径和顺序，仍然只占一条。
- 第 65 个不同附件保存成功时，淘汰最早一次成功保存的记录。定位操作**不影响**淘汰顺序。
- 刷新窗口、关闭窗口或退出应用后清空。没有定时过期机制。
- 淘汰和清空都只影响快捷定位：不删除磁盘上的文件，也不限制继续保存。

## 4. 文档同步

| 文件 | 改动 |
| --- | --- |
| `docs/contracts/camp-attachment-v13.md` | 在 Desktop 保存副本一节补充 `revealSavedCopy` 的结果和 §3 的规则。第 51 行“不缓存终态”改为“在窗口内保留最近一次成功保存的标记，每个窗口最多 64 条”。在原版本内修订，更新 `last_updated` |
| `docs/ui/components/conversation-messages.md:234-238` | 补充已保存后显示文件夹、点击定位、“另存为…”菜单项，以及 §1 的失败反馈 |
| `docs/versions/v1.72/implementation-plan.md` | 实施完成后，在“实施切片”表中增加一行，链接到本文的验收记录 |

完成后运行 `pnpm docs:check`。

## 5. 测试

| 文件 | 覆盖 |
| --- | --- |
| `attachment-saved-copies.test.ts`（新建） | 同一附件更新顺序；第 65 个附件淘汰最早的记录；按窗口隔离；`clear`；`revealSavedCopy` 的四种结果（使用临时目录，验证 `missing` 后记录被删除） |
| `attachment-save.test.ts` | 现有用例保持通过（`saveDesktopAttachment` 不改） |
| `AttachmentCard.test.ts` | 保存成功后切换为文件夹，title 正确；有保存记录时再次失败，仍显示文件夹；`missing` 和 `no_record` 恢复下载并给出对应文案；Web 客户端不出现文件夹和“另存为…” |
| 渲染层 `attachment-download` | 卸载期间保存完成，重新挂载后显示文件夹；客户端之间隔离；渲染层 64 条上限 |

不新增 Rust 测试。

## 6. 验收

1. **首次保存**：成功后显示文件夹，点击后定位到用户选择的位置（包括改过的文件名）；取消后恢复下载箭头；失败后显示重试，不会出现文件夹。
2. **重复另存为**（从菜单）：成功后定位到新位置；取消或失败后，仍定位上一次保存的文件。
3. **滚动或切换会话**后返回，状态仍在；保存期间离开卡片，结果也能正确显示。
4. **文件被移走后点击**：恢复下载箭头，提示文件已移动或删除。
5. **连续保存 65 个不同附件**：最早那张卡片恢复下载箭头，它保存在磁盘上的文件仍在。
6. **刷新窗口或重启应用**：所有卡片恢复下载箭头，磁盘上的文件不受影响。

UI 截图验收按 [独立 UI 验收](../../development/ui-acceptance.md#独立-ui-验收) 进行，启动方式遵循 [local-workflow](../../development/local-workflow.md)，使用 `pnpm dev` 和隔离的 `userData`。

## 7. 实施验证

Main 与 Renderer 共享 locator 序列化规则和 64 条上限。窗口清理后，尚在写盘的保存操作不能把记录带回新页面。
检查保存目标期间收到同一附件的新保存记录时，读取最新记录后再结算定位。Windows 收到托盘时窗口仍存活，销毁窗口时清空。

| 命令 | 结果 |
| --- | --- |
| `pnpm typecheck`、`pnpm build:desktop`、`pnpm docs:check` | 通过 |
| `pnpm exec vitest run` | 291 个测试文件通过，3,559 个用例通过，2 个跳过。覆盖窗口隔离、记录淘汰、并发保存、定位返回和卡片标记。 |
| `ROVAI_REQUIRE_ELECTRON_INTEGRATION=1 pnpm test:desktop-bridge` | 真实 preload/contextBridge 回归通过，核对保存和定位 IPC 的参数与结果。基线中的项目改名测试改用当前的 `preferences.projects.rename`。 |
| `ROVAI_ATTACHMENT_DOWNLOAD_ARTIFACTS=<隔离输出目录> pnpm test:attachment-download-ui` | macOS Chrome 生产组件夹具通过。覆盖首次保存、取消、重试、另存为、定位反馈、虚拟行卸载后恢复、Web 下载、五套主题和 44 px 触屏命中区。 |
| `ROVAI_DEV_USER_DATA_DIR=<隔离目录> pnpm dev` | macOS 开发版通过。用真实系统保存窗口验证改名、取消、首次失败后重试及重复另存为。Finder 选中两次保存的目标。切换对话保留定位，移动文件后恢复下载箭头并提示。 |

在同一开发版中给保存窗口提供受控目标，连续保存 65 个不同附件，验证 Main 与 Renderer 同时淘汰最早记录，磁盘副本仍可读取。
刷新窗口和重启应用后再次核对记录已清空、已保存文件仍在。截图随 Thread 结果提交。本次原生系统验收覆盖 macOS。

评审补测通过 `pnpm test:attachment-download-ui` 验证另存为时源文件不可用的卡片状态及 Toast，覆盖已有定位入口、恢复源后成功保存和切换客户端后丢弃旧结果。

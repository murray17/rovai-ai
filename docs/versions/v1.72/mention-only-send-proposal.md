---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: implemented
revision: 2
last_updated: 2026-12-08
---

# 只 @队员 也能发送 R2

**建议：恢复只 @队员（或 @所有队员）、没有其他文字也能发送。Core 和输入框都把队员提及算作本轮输入。**
只有会话/使命引用、只有空白的消息仍然不能发。

- 分支 `rovai/mention-only-send`，基线 `main@b6db5ce61`。
- R2 处理了 R1 协议评审，见 §6。本次恢复 11 月 7 日之前的行为。

## 1. 来历

| 时间 | 提交 | 变化 |
| --- | --- | --- |
| 10-22 | `6bdccf66c` 引用会话与使命 | Core 只拒绝「含会话/使命引用，但没有文字和附件」的消息。只 @队员 可以发：正文渲染成「@爱丽丝」，不为空 |
| 11-07 | `4c3b5d330` 项目文件引用（v0.5.10 起生效；目录引用是次日 `8ee4b9d5e` 加入的） | 把上面的检查改成通用的「必须有实际输入」，只认文字、文件/目录引用、Skill、附件。同一提交里，输入框的 `hasContent` 也从「任何 Atom 都算」改成只认 Skill 和文件引用。只 @队员 从此发不出去 |
| 12-01 | `9cad4f2db` | 给 `camp_message.empty_body` 补了界面文案「请填写这次的问题后再发送。」 |
| 12-03 | `52b85ee09` | 新对话（Pending）输入框只有收件人提及时，在发送按钮旁提示「输入消息或添加附件后即可发送。」 |

11-07 的收紧是有意的：当时的[实施计划](project-file-reference-implementation.md)写明旧版可以接受纯成员提及，要求前端与 Core 统一视为空输入。
`decisions.md` 里没有这项取舍。2026-12-06 用户要求恢复：只 @队员 也要能发。

## 2. 行为

| 消息内容 | 现在 | 改后 |
| --- | --- | --- |
| 只有 @队员 / @所有队员 | 发送按钮不可用；新对话提示「输入消息或添加附件后即可发送。」；Core 拒绝 `camp_message.empty_body` | 可以发送，按提及的队员寻址 |
| @队员 + 会话/使命引用，没有文字 | 不能发 | 可以发（队员提及算输入，简化规则，不再单独区分；见 §5） |
| 只有会话/使命引用 | 不能发 | 不变，仍不能发 |
| 只有空白 | 不能发 | 不变 |
| 文字、文件/目录引用、Skill、附件 | 能发 | 不变 |

编辑已发送消息（`ThreadMessageEditor`）沿用同一个 `hasContent`，只剩 @队员 时也能保存。外部渠道入站（`collaboration.rs` 的 `External channel message must contain a visible body`）不动。

## 3. 实现

### 3.1 Core

`crates/rovai-core/src/collaboration.rs` 的 `load_structured_content_submission`：`actual_input` 的匹配加上
`StructuredThreadMessageSegment::MemberMention { .. }` 和 `AllMembersMention`。后面的 `body.trim().is_empty()` 检查不变。

### 3.2 Renderer

- `composer-document.ts` 的本地状态：`member`、`all_members` Atom 也把 `hasContent` 置为真。
- `composer-draft-sync.ts` 的 `NodeContribution`：`content` 对 `member`、`all_members` 也记 1。
- `ThreadWorkspace.tsx`：
  - 删除 `needsMessageContent` 和「输入消息或添加附件后即可发送。」提示，`aria-describedby` 只保留收件人问题；`locales/en.json` 删除对应条目；
  - 删除 `submitMessage` 里按钮检查之后的那段引用校验（「请补充本轮内容」，约 4 行）。否则「@队员 + 引用」按钮亮了也发不出去。
    纯引用和空白仍由输入框的 `hasContent` 与 Core 拦截。

### 3.3 文档

- 合同（历史版本不改）：
  - `project-file-reference-v2.md:65` 删去「纯空白或只有成员仍为空」里的「只有成员」；
  - `camp-composer-draft-v24.md`、`thread-reference-v3.md` 各补一句：队员和所有队员提及构成本轮输入；纯引用或纯空白仍为空。
- `docs/ui/components/structured-mentions.md:105` 删去「只有收件人提及时，发送按钮旁提示输入消息或添加附件。」
- 不形成 `decisions.md` 条目：恢复 11-07 之前的行为。

## 4. 测试点

Rust（按 [Rust 测试准入规则](../../development/testing.md#rust-测试准入与退役门槛)，优先扩展 `collaboration.rs` 现有的 `empty_camp_message_requires_at_least_one_ready_attachment`）：

1. 只有 MemberMention：发送成功，按该队员寻址；只有 AllMembersMention：发送成功；
2. 只有空白、只有会话引用：仍返回 `camp_message.empty_body`。

Renderer：

3. 已有会话和新对话的输入框里只插入 @队员：发送按钮可用，不显示「输入消息或添加附件后即可发送。」；
4. 「@爱丽丝 + 会话引用」「@所有队员 + 使命引用」不填文字：实际发送成功，核对消息内容和收件人；
5. `project-file-reference.test.ts:48` 中 `all_members` 的 `hasContent` 断言改为真；`scripts/accept-structured-mentions-ui.mjs` 里依赖那条提示的断言改为断言可发送。

Rust 用例在 `slow-tests` 下，需要运行 `cargo test -p rovai-core --features slow-tests empty_camp_message_requires_at_least_one_ready_attachment`。

## 5. 不保证的边界

- 「@队员 + 会话引用、没有文字」在 10-22 的规则下不能发，改后可以发。为了规则简单（队员提及就是输入），不再单独区分。
- 只 @队员 发出的消息，队员收到的正文就是「@名字」，由队员自己决定如何回应。

## 6. R1 评审处理（2026-12-06）

| 评审项 | 处理 | 位置 |
| --- | --- | --- |
| P1 「@队员 + 引用」按钮亮了仍发不出去 | 采纳：删掉 `submitMessage` 里重复的引用校验，不新增判断 | §3.2、§4 第 4 条 |
| §1 历史结论 | 采纳：11-07 的收紧是实施计划里有意写下的，改为「恢复 11 月 7 日前的行为」 | §1 |
| 现行合同 v24、v3 | 采纳，各补一句 | §3.3 |
| Vitest 断言、Rust slow-tests | 采纳 | §4 |

## 7. 实施结果（2026-12-06）

Core、输入器和草稿同步均已将队员提及和所有队员提及计入本轮输入。提交时的重复引用校验、发送按钮旁的补充内容提示及对应英文已删除。三个现行合同和结构化提及 UI 规范已按 §3.3 更新。

| 隔离桌面 App 实际发送的内容 | 从 Core 回读的结果 |
| --- | --- |
| 新对话只选 `@芝士`，重开草稿后发送 | 消息只含队员提及和输入器分隔空格，只投递给芝士 |
| `@爱丽丝` 加会话引用 | 消息保留所选会话的 ID 和标题，只投递给爱丽丝 |
| `@所有队员` 加使命引用 | 消息保留所选使命的 ID 和标题，广播给会话内三名队员，各有一条投递记录 |

已有会话只插入队员提及时，发送按钮可用。浏览器专项验证了纯空白、纯会话引用和纯使命引用按 Enter 都不会产生消息。桌面验收使用真实 Core 和隔离的模拟 Runtime。

`cargo test -p rovai-core`、`pnpm test`、`pnpm typecheck` 和 `pnpm docs:check` 均通过。按 §4 启用 `slow-tests` 后，指定的 Rust 用例也通过，覆盖纯提及的两种寻址，以及纯空白、纯会话引用的 `camp_message.empty_body`。

额外运行 `scripts/smoke-thread-references.mjs` 时，基线 `b6db5ce61` 和本分支均在第 38 行等待搜索加载提示处超时。纯引用的发送断言已在同一浏览器夹具中单独验证。

## 8. 主线复验（2026-12-08）

同步 `origin/main@01e0e92fb` 后，发送条件写入 [Composer Draft v25](../../contracts/camp-composer-draft-v25.md#发送条件)。主线的「加入对话」提示仍用于草稿中不可用的队员提及。

`cargo fmt --all --check`、`pnpm test:rust:pr`、Rust slow-tests 定向用例、`pnpm typecheck`、`pnpm docs:check` 和 `pnpm build:desktop` 通过。
`pnpm test` 的 Vitest 阶段通过 3,550 项，跳过 2 项。Node 阶段的 Product Contract Fingerprint 测试仍期望数据库 schema 191，当前为 193。同一测试在主线也报相同错误。

在 macOS arm64 隔离打包 App 中运行 `pnpm accept:structured-mentions-ui --draft-mention-roster-only` 通过。使用本次构建的 Debug Core 和模拟 Runtime，从 Core 回读 §7 的三种消息及逐人投递。只有空白、会话引用或使命引用时，发送按钮不可用，按 Enter 也没有创建消息。

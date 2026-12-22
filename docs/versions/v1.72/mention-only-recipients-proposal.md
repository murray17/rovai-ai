---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: proposed
revision: 4
review_baseline: 279fc8f39
last_updated: 2026-12-20
---

# @ 了但不接收：输入框上方的接收者行

**建议：输入框上方原有的「接收者路由」行改为任何情况都显示，并可以点开查看接收者。@ 了两位及以上队员时，可以在这一行的列表里取消某人的勾。取消后，他在正文里仍是 @，但这条消息不发给他。**

例：「@爱丽丝 改版已经合进去了，你让 @雾切响子 跑一遍登录回归」。这条只该交给爱丽丝，雾切只是被提到。现在两人都会收到，雾切会先跑一遍，接着又收到爱丽丝的转交，同一件事做两遍。

- 只改本地输入框（桌面和 Web 共用 Renderer），不改队员发出的消息和渠道入站消息。
- 数据：Member Atom 和 `member_mention` 片段增加可选字段 `mentionOnly`，写在已有的 JSON 里，**不加迁移、不改表**。先例见 [Composer Draft v22](../../contracts/camp-composer-draft-v22.md) 的 `targetKind`。
- 不支持「没有人接收」：至少要有一位队员接收。删 @ 后一个接收者都不剩时，那一行显示「选择接收者 ⌄」，选好之前不能发送（§2.5）。
- 模型看到的内容完全不变，只是被取消的人不会收到这条投递（§6）。
- 交互稿：`docs/prototypes/mention-only-20261217/`，r21，提案页顶部选「甲 + 丙」（§9）。
- R2–R4 处理了 Codex 对 R1–R3 的评审，见 §11。

## 1. 现状

| 位置 | 现在的做法 |
| --- | --- |
| Core 寻址 | `collaboration.rs` 的 `load_structured_content_submission`：有 `AllMembersMention` 就广播；没有 @ 走默认队长；否则正文里每个 `MemberMention` 都是显式收件人（`member_mention_ids`）。测试 `inline_mentions_are_the_only_addressing_authority` 固定了这一点 |
| 编辑已发送消息 | `message_mutation.rs` 用同一个 `load_structured_content_submission` 和 `resolve_address`，按新正文重新算收件人，改写 `addressed_agent_ids_json` |
| 继续发给 | `camp_attachment.rs` 的 `latest_continuation_candidate` 读上一条的 `addressed_agent_ids_json`。只发给一位非队长时，下一条默认继续发给他；草稿里有显式 @ 时不出现（`has_explicit_recipient`） |
| 输入框上方那一行 | `ThreadWorkspace.tsx` 的 `composer-route-rail`：没 @ 时写「默认由队长 @X 接收」，继续发给时写「继续发给 @X ×」。@ 了人以后这一行**不显示** |
| 发送按钮 ⌄（插话/排队） | `ComposerDeliveryAction.tsx` 的 `deliveryPlans`：按 @ 的人（或默认队长）每人一个计划，`steerTargets` 从这里来。提交时（`ThreadWorkspace.tsx` 的 `submitMessage`）也用它重新算一遍 |
| 前端自己推算的收件人 | 发出后的下一稿是否「继续发给」（`camp-composer-local-store.ts` 的 `nextLocalThreadComposerDraftAfterSend`、`materializeLocalContinuation`，都用 `explicitRecipientIds`），以及乐观消息的 `addressedAgentIds`（`BusinessApp.tsx` 里构造乐观消息的函数）。这几处都把正文里的**全部** @ 当成收件人 |

所以「只提到、不交给」必须写进正文的 @ 片段，不能只放在发送命令上：如果只放在命令上，编辑消息、撤回到草稿、输入历史恢复以后，雾切又会变回收件人。

同理，前端凡是推算收件人的地方，都要和 Core 用同一条规则（§3.1），否则会出现：A（非队长）+ B（只提到）发出后，Core 只发给了 A，前端却认为有两位收件人，下一稿不「继续发给 A」，而是回到默认队长。

## 2. 行为

### 2.1 上方那一行

沿用现有说法，只把 `@名字` 换成 16px 叠放头像。外面不写名字，避免头像里的字和名字重复；悬停头像显示名字。整行只有一个可点控件（结尾的 ⌄），不再有 ×。

| 情况 | 显示 | 点开的列表 |
| --- | --- | --- |
| 没 @ 人 | ↪ 默认由队长 (爱) 接收 ⌄ | 爱丽丝 · 队长 ✓ |
| 继续发给（上一条只发给了雾切） | ↪ 继续发给 (雾) ⌄ | 雾切响子 ✓；爱丽丝 · 队长（未勾）。点队长 = 现在的 × （`dismissContinuation`），列表关闭 |
| @ 一人 | ↪ 由 (爱) 接收 ⌄ | 爱丽丝 ✓ |
| @ 两人及以上（不同队员） | ↪ 由 (爱)(雾) 接收 ⌄（只列接收的人） | 每个被 @ 的人一行，可以取消或恢复勾，列表不关 |
| @所有队员 | ↪ 由所有队员 (…) 接收 ⌄ | 与 Core 广播的范围一致：在队、未申请离开、资料状态为 present 的队员，都不能取消 |

- 整句（箭头、文字、头像、⌄）是同一个按钮。点击区域：桌面至少 28px 高，手机至少 44px 高。
- 头像：16px，重叠 5px，带 1.5px 会话背景色描边，最多显示 4 个，再多就显示 +N。手机上 20px，重叠 6px。
- 列表：用现有 `sidebar-action-menu` 和 `sidebar-action-menu-item`，每行是 Radix `DropdownMenu.CheckboxItem`，内容依次是 20px 头像、名字、备注、✓。
  - 取消勾的行：头像透明度 0.4，名字用 `--muted`，备注写「不接收」。
  - 例外：「继续发给」列表里未选中的队长行保持正常亮度，只是没有 ✓，以免看起来像不能选。
  - 手机上列表宽 `calc(100vw - 24px)`，每行高 48px。
- 取消勾的人：从上方那一行的头像里去掉；输入框正文里他的 @ 变成 `--muted`、字重 500。同一个人的所有 @ 都按他最终是否接收来显示（§3.1），不会一个灰一个不灰。**发出去的消息里 @ 颜色不变。**
- 无障碍：触发按钮 aria-label 为「由{接收者名字，以、分隔}接收，查看接收者」，整行 aria-label 为「接收者」。

### 2.2 最后一位接收者

用户选了「甲 + 丙」，不弹 toast，也不出现任何文字：

- **甲**：只剩一位接收者时，他那一行的 ✓ 用 `--faint`，悬停不变底色。这包括 @ 一人、默认队长，以及 @ 多人时取消到只剩一人；@所有队员时每一行都这样显示。
- **丙**：点这一行，勾不变，这一行左右轻晃一次（320ms，最大位移 3px）。每点一次重新晃。`prefers-reduced-motion` 时不晃。
- 读屏：这一行带 `aria-description`「至少要有一位队员接收」。只给读屏用，界面上不显示。
- 「继续发给」列表的选项是二选一，不用甲、丙：雾切的 ✓ 正常显示，点她不做任何事。

### 2.3 什么时候还是现在的样子

以下情况不显示新的接收者行，沿用现有显示：

- 新对话（`pendingConfig`）、一对一会话、「发送时邀请」行、草稿还没加载完、回复某条消息（`replyIntent`）。
- 需要修复的回复或继续发给（`continuationRepairRequired`，以及 `recipientRecoveryAction` 出现时）。

这些情况都不能取消勾选。

回复时的规则只有一条：**点回复、补选接收者的那一刻，被选中的人恢复接收；之后正文怎么改，就按正文里看得到的样子算。** 不在保存时暗中改标记，所以输入框里看到的灰色 @，和实际发给谁始终一致。

- 用一个纯函数「让某队员接收」，去掉这位队员所有 @ 上的标记，其他人的标记不动。
- `prependRecipient` 对它放到句首的那位队员调用这个函数。开始回复、补选回复对象、补选继续发给的人，这三处都经过它。补选时恢复的是**本次选中的人**，不是 `replyIntent.author`：回复已暂离的 D 时选了 B，就恢复 B，D 仍只是引用的作者。
- 回复队员时，有两处会把别的正文放进输入框，要在放进去**之前**对回复对象调用同一个函数：
  - 按 ↑ 调出历史稿（`ComposerInputHistoryPlugin` 写入预览之前）。改的是预览副本，所以颜色、插话/排队计划和回车发出去的是同一份；按 Esc 仍恢复原来的草稿。
  - 撤回后「重新编辑」回填（`restoreWithdrawnText`）。回填只替换正文、保留当前回复，回填的正文当初未必是在回复这个人。
- 回复时手动删掉 @，删到一个接收者都不剩，按 §2.5 处理。

### 2.4 插话 / 排队

仍然在发送按钮旁现有的 ⌄ 里，只对会接收的人生效。`deliveryPlans` 排除 mention-only 的队员。

### 2.5 删 @ 后一个接收者都不剩

例：「@A 请让 @B 跑回归」，B 已取消。删掉 @A 后，正文只剩只被提到的 B。

- 标记不动，不自动恢复任何人。否则结果会取决于操作顺序：先删 A 再加 C，会发给 C 和 B；先加 C 再删 A，只发给 C。两次正文一样，用户也都没动过 B。
- 上方那一行原位显示「↪ 选择接收者 ⌄」，没有头像。点开是同一个列表，被 @ 的人都没打勾，勾上谁就交给谁。
- 补一个新的 @ 也行：新打的 @ 没有标记，这个人就是接收者，那一行自动恢复。
- 这段时间可以继续输入。发送按钮不可用，和正文为空时一样，不加提示文字。
- 原地编辑已发送的消息（`ThreadMessageEditor`）没有接收者行。编辑后一个接收者都不剩时，保存按钮不可用。即使绕过前端，Core 也会以 `camp_message.empty_explicit_address` 拒绝。
- 回复时也会出现。例：回复 A，草稿里 B 已取消，再删掉 @A。这时「选择接收者」优先于 §2.3 的回复显示，列表里只能勾入，不会替用户补人。
- 回复对象已暂离、正在要求补选接收者时（`recipientSelectionRequired`），仍用现有的补选界面。补选经过 `prependRecipient`，选好后至少有一人接收（§2.3）。
- 有 @所有队员 时也不会出现，因为按广播处理。

## 3. 数据

### 3.1 字段

- `ComposerAtom::Member` 和 TS 的 `MemberComposerAtom` 增加 `mentionOnly?: true`。
- `StructuredThreadMessageSegment::MemberMention` 和 TS 的 `{ kind: 'member_mention' }` 增加 `mentionOnly?: true`。
- 规则：
  - Rust 侧用 `#[serde(default, rename = "mentionOnly", skip_serializing_if = "is_false")]`。
  - 缺省为 false，false 时不写出。所以旧草稿、旧消息、旧冻结输入都不改写，它们的 `content_digest` 也不变。带标记的新消息，摘要会包含这个标记，按现有规则计算。
  - `composer_document_to_content` 和 `composer_document_from_content` 双向保留这个字段。
- 「谁接收」按**队员**计算：只要某个队员至少有一个**没有**标记的 @，他就接收。Renderer 取消或恢复勾时，改的是这位队员在正文里的**全部** @。之后再新打一个 @ 他，就等于重新交给他。
- 正文里一个接收者都不剩时，不自动去掉标记，按 §2.5 处理。
- 有 @所有队员 时不动标记，Core 直接忽略标记、按广播处理。删掉 @所有队员 后，原来的选择恢复生效。
- `deny_unknown_fields` 不动。代价是旧版 App 读不了带这个字段的草稿或消息，和 `targetKind` 的情况相同。

### 3.2 Core 寻址（`load_structured_content_submission`）

```text
有 AllMembersMention            → Broadcast（忽略 mentionOnly）
没有 MemberMention              → Default（不变）
接收者 = 至少有一个未标记 @ 的队员（按首次出现排序、去重）
接收者为空                      → 拒绝 camp_message.empty_explicit_address
否则                            → Explicit { agent_ids: 接收者 }
```

- `member_mention_ids` 的语义不变，仍然是正文里提到的全部队员。另加一个只返回接收者的函数，寻址时用它。
- 以下几处继续用 `member_mention_ids`，也就是说被提到但不接收的人照样要校验：
  - 有效性校验：每个 @ 都必须是当前成员，否则 `mention_target_unavailable`。
  - 显示名解析、`render_plain_text`。
  - `generated_camp_name`。
  - 新对话自动邀请（`invite_pending_thread_mentions`）。界面上新对话不提供取消勾，所以这条路径实际不会遇到标记。
- `has_explicit_recipient`（`camp_attachment.rs`）**不改**，仍然是「有任意 @ 或 @所有队员」。它只用来判断旧草稿的继续发给是否需要补选，和前端 `materializeLocalContinuation` 一样看有没有 @。只有 @ 都被取消的草稿才会受影响，这时由 §2.5 让用户选择接收者，不再弹出补选继续发给。
- 编辑消息（`message_mutation.rs`）走同一个函数，不需要另外改。

### 3.3 不改的地方

- 队员发出的消息（`message_delivery.rs` 的 `structured_content_from_inline_addressing`）和渠道入站（`channel.rs`）不产生这个字段。
- 渠道入站的 `addressed_agent_ids == member_mention_ids` 校验保持不变。
- `camp_message_mention` 索引仍按 `addressed_agent_ids_json` 写，所以不包含只被提到的人。现在只有测试读这张表。
- 使命描述（`mission_description.rs`）用的是另一套类型，不受影响。

## 4. Renderer

| 文件 | 改动 |
| --- | --- |
| `packages/contracts/src/index.ts` | 两个类型加 `mentionOnly?: true` |
| `ComposerAtomNode.ts` | Member 节点序列化、反序列化 `mentionOnly`。DOM 加 `data-mention-only`，CSS 用它把输入框里的 @ 变灰 |
| `composer-document.ts` | 本地状态在 `memberAgentIds` 之外，再给出 `receivingMemberAgentIds`（按 §3.1 的规则）。另加「设置某队员是否接收」，改这位队员的全部 Atom。**`validateComposerDocument`、`cloneComposerAtom`、`composerAtomsEqual` 以及与 Contracts 的双向转换都要认识 `mentionOnly`**。现在它们会丢掉这个字段：只给 B 加标记时，比较结果是「两稿相等」，一次也不会保存 |
| 共用的接收者函数 | 在 `composer-document.ts` 导出 `receivingMemberIds(content)`，规则与 Core 相同。下表凡是推算收件人的地方都改用它 |
| `composer-draft-sync.ts` | 标记的变化算作草稿改动，按现有防抖保存 |
| `ComposerDeliveryAction.tsx` | `deliveryPlans` 的预览和提交时的重算都改用接收者。本地预览覆盖草稿时，要带上 `mentionOnly`，不能只拼 `agentId`。被取消的人不出现在插话/排队计划和 `steerTargets` 里 |
| `camp-composer-local-store.ts` | `nextLocalThreadComposerDraftAfterSend` 改用接收者，判断下一稿是否「继续发给」时，和 Core 的 `latest_continuation_candidate` 结论一致。`materializeLocalContinuation` 保持现状，仍然看正文里有没有任何 @：有 @ 就不补上一次的收件人，§2.5 的状态下也一样 |
| `BusinessApp.tsx` 乐观消息 | `addressMode`、`addressedAgentIds` 改用接收者。这个结果也会作为发送回执的 `addressedAgentIds`，传给下一稿 |
| `ThreadWorkspace.tsx` | 用新组件替换 §2.3 以外情况下的 `composer-route-rail` 内容。继续发给的列表里，点队长调用现有的 `dismissContinuation`。`prependRecipient` 让放到句首的人接收，`restoreWithdrawnText` 回填前让回复对象接收（§2.3）。一个接收者都不剩时显示「选择接收者」，包括回复时，发送按钮不可用（§2.5） |
| `ComposerInputHistoryPlugin.tsx` | 回复队员时，历史稿写入预览前让回复对象接收（§2.3）。需要从 `ThreadWorkspace` 传入当前回复对象 |
| `ThreadMessageEditor.tsx` | 一个接收者都不剩时保存按钮不可用（§2.5） |
| 新组件（如 `ComposerRecipientRail.tsx` + CSS） | §2.1、§2.2 的行和列表。可以照抄交互稿的 `capture/proto-mention-only.tsx` / `.css`，但**只保留 both 模式**，去掉 `?lock=`、`note` 和整套原型状态 |
| `message-reedit-store.ts`、`input-history.ts` | 恢复时保留 `mentionOnly`（来自 §3.1 的双向转换）|
| 剪贴板 | 只在**写入剪贴板**时丢弃 `mentionOnly`：输入框的复制、剪切（`RovaiComposerExtension.ts` 的 `writeSelection`），以及复制已发送消息（`structured-message-clipboard.ts`）。粘贴后就是普通的 @。`parseComposerClipboardDocument` 不改，因为未保存编辑的恢复（`StructuredMentionComposer.tsx`）也用它，在那里必须保留标记 |
| `message-export.ts` | 不需要改 |
| 文案 | 「默认由队长」「继续发给」「由」「由所有队员」「接收」「接收者」「队长」「不接收」「选择接收者」「由{0}接收，查看接收者」。英文条目按现有 `locales/en.json` 补齐。删除不再使用的「取消继续发给 {0}」「取消继续发送」 |

已发送消息的显示不变：@ 的颜色不变，也不标出谁没接收。

## 5. 合同

| 合同 | 新版本 | 内容 |
| --- | --- | --- |
| Camp Composer Draft | v29 | Member Atom 增加可选 `mentionOnly`；按队员计算是否接收；一个接收者都不剩时不能发送、不自动恢复；有 @所有队员 时保留标记、不生效；点回复、补选时被选中的人恢复接收，回复时 ↑ 历史稿和撤回回填的正文进入输入框前让回复对象接收；写入剪贴板时丢弃标记 |
| Camp Message Send | v36 | `member_mention` 增加可选 `mentionOnly`；寻址规则见 §3.2；全部被标记时拒绝 `camp_message.empty_explicit_address` |
| Camp Open Projection | v40 | structured content 原样带出 `mentionOnly`，旧消息不改写 |
| Input History | v4 | 恢复时保留 `mentionOnly` |
| Message Reedit | v4 | 编辑时保留 `mentionOnly`，并按 v36 重新算收件人；一个接收者都不剩时不能保存 |

决定写进 `decisions.md`，在 Codex 评审通过后新增一条，状态先写 proposed。

## 6. 模型可见变化

- 正文（`render_plain_text`）不变，仍然是「@爱丽丝 …你让 @雾切响子 …」。
- 本地输入框发出的消息，`effective_recipient_ids_json` 现在一直是 `[]`，写入的 INSERT 没有这一列。RUN_INPUT 和 `thread.read` 的收件人（`to`）读的是这一列，所以模型本来就看不到用户消息发给了谁。本提案不改这一点，模型看到的内容完全不变。
- 唯一的变化是投递：雾切不再收到这条消息，也不会因为它开始执行。她之后读会话历史（`thread.read`），仍能看到这条公开消息，和现在一样。
- 提示词和投影规则都不改，不需要 `model-context-change-*.md`。带标记的消息，内容摘要会包含这个标记，证据仍按现有规则记录（§3.1）。

「用户消息不带 `to`」是现在就有的情况，和本功能无关。要不要补上，应该另起一个提案，按模型上下文治理单独评估，不放进本提案。

## 7. 对现有用户的影响

- 旧草稿和旧消息没有这个字段，行为与现在相同。
- 没有 @ 人、只 @ 一人、继续发给的路由完全不变，只是上方那一行换成头像，并且能点开。
- 继续发给的 × 换成列表里的「队长」一行，功能相同。
- 发出后编辑消息、只改勾选，也走现有的编辑规则：正在处理这条消息的 Run 会被中止，然后按新的收件人重新排队。例如 A、B 都在处理，取消 B 后，A 会重跑，B 不再收到这条消息。
- 回退到旧版 App 后，如果草稿或消息里有 `mentionOnly`，旧版会因为 `deny_unknown_fields` 读取失败，和 `targetKind` 当时一样。我们不支持降级，这里只是如实写明。

## 8. 验证

### 8.1 Core（按 [Rust 测试准入](../../development/testing.md#rust-测试准入与退役门槛)，优先扩写现有测试）

- 扩写 `inline_mentions_are_the_only_addressing_authority`，覆盖以下情况：
  - 爱丽丝 + 雾切（mentionOnly）→ 只给爱丽丝建 Delivery；
  - 同一位队员一个 @ 有标记、一个没有 → 他接收；
  - 全部有标记 → `camp_message.empty_explicit_address`，不写任何行；
  - @所有队员 + 标记 → 广播；
  - 只被提到的人不是成员 → 仍然报 `mention_target_unavailable`。
- 编辑消息：只改标记也算内容变化。给雾切加上或去掉标记后，`addressed_agent_ids_json` 跟着变，并由现有的 `reschedule` 处理投递：旧目标的投递取消，新目标入队，已领取的输入保持原样。
- 编辑时 Run 正在执行：A、B 都在处理，原地编辑只取消 B。验证持有这条输入的活跃 Run 被中止，A 重新排队并重跑，B 不再收到这条输入，旧的冻结输入快照不变。
- 往返转换：`composer_document_from_content(composer_document_to_content(x)) == x` 保留标记；没有标记的旧 JSON 序列化结果逐字节不变。
- 继续发给：上一条「爱丽丝（非队长）+ 雾切（标记）」，下一条草稿的继续发给对象是爱丽丝。如果爱丽丝是队长，按现有规则不出现。
- `has_explicit_recipient` 行为不变：草稿里只有带标记的 @ 时，仍然不要求补选继续发给。

### 8.2 Renderer

- `composer-document`：接收者计算；切换勾时改动该队员的全部 Atom；清理规则。
- `receivingMemberIds` 与 Core 规则一致。`deliveryPlans`（预览和提交）排除只被提到的人。
- 发出「A（非队长）+ B（标记）」后：乐观消息的 `addressedAgentIds` 是 [A]，下一稿「继续发给 A」。
- 回复时，看到的和发出去的一致：
  - 点回复 B，B 原来的标记被去掉。分 B 已在句首、B 不在句首两种；
  - 先点回复 B，再按 ↑ 调出「只给 A、只提到 B」的历史稿：预览里 B 不是灰色，插话/排队计划含 B，回车发给 A、B；按 Esc 恢复原稿；
  - 回复 B 时撤回一条「只给 A、只提到 B」的消息再回填：B 接收；
  - 草稿「@B @A」、B 已取消，回复已暂离的 D 并补选 B：发给 B、A，D 仍是引用作者；
  - 回复 A、B 已取消，删掉 @A：显示「选择接收者」，发送不可用。
- 一个接收者都不剩（§2.5）：
  - 取消 B 后删掉 A：那一行显示「选择接收者」，发送按钮不可用，B 的标记还在；
  - 「先删 A 再加 C」和「先加 C 再删 A」都只发给 C；
  - 此时草稿不会补上「继续发给」；
  - 原地编辑删到一个接收者都不剩时，保存按钮不可用；
  - 加上再删掉 @所有队员，原来的选择还在。
- 保存：等草稿保存完 → 只取消 B → 立即回车。检查 Core 收到的最终正文带 B 的标记，并且只给 A 投递。
- 剪贴板：复制、剪切、复制已发送消息时去掉标记；未保存编辑恢复后标记还在。
- 编辑分两条路径验：原地编辑（`ThreadMessageEditor`），以及撤回到草稿再发送。两条都要保留标记，并按新标记重新计算收件人。输入历史恢复时保留标记。
- 接收者行的组件测试覆盖 §2.1 的五种情况：
  - 最后一位接收者的 ✓ 是淡色，点了勾不变，并带上晃动标记；
  - 继续发给列表里点队长会调用 `dismissContinuation`，未选中的队长行不变淡；
  - 一个接收者都不剩时显示「选择接收者」，勾上一人后恢复；
  - @所有队员列表只列在队、present 的成员。

### 8.3 界面验收

按[独立 UI 验收](../../development/ui-acceptance.md#独立-ui-验收)截图，对照交互稿 r21 的场景：

- 1 没 @ 人；
- 2、3 继续发给及点开；
- 4、5 一人及点开；
- 6、7、8 @ 两人、选谁接收、雾切不接收；
- 9 有人在忙；
- 10 发出后。

交互稿没有画「选择接收者」状态，这一状态按 §2.5 实现，验收时补截一张。

日夜两套配色都要截，外加 390×844 手机。

## 9. 交互稿

- 交互稿入口为 `docs/prototypes/mention-only-20261217/index.html`。原型目录由 Git 忽略，仅保存在本地工作树。
- 打开时选「提案」，「点最后一人时」选「甲 + 丙（推荐）」，也就是 `?side=new&lock=both`。
- 画面采自生产 Renderer 打补丁后的真实页面。原型实现在 `capture/proto-mention-only.tsx`、`capture/proto-mention-only.css`，接入点见 `capture/apply-proposal.mjs`。
- 原型里**只有界面**：取消勾只在前端过滤 `deliveryPlans`，没有写进草稿，也没有改 Core。正式实现以本提案 §3、§4 为准。

## 10. 明确不做

- 不自动判断「谁该接收」，比如只认行首的 @。
- 每人只有「接收 / 不接收」两种状态，不分插话、排队、不处理等多档。
- 新对话、一对一会话、回复消息时不提供取消勾。
- 队员和渠道发出的消息不支持只提到。
- 不支持零收件人。

## 11. 评审处理

### R1 → R2（Codex 评审，2026-12-20）

逐条在基线 `279fc8f39` 上核对过代码。

| Codex 意见 | 处理 |
| --- | --- |
| 删掉 @ 后会重新选中已取消的人，建议显示「选择接收者」，选好之前禁止发送 | **部分采纳**。问题属实：原来的「少于 2 人就清标记」规则在三人场景下会留下零接收者。改为只保留一条规则：一个接收者都不剩时去掉全部标记（§3.1）。**不加**「选择接收者」状态和禁发：上方那一行一直显示谁会接收，发送前就能看到；多一个状态，就多一种要解释的界面。@所有队员 时保留标记，这一点采纳，而且这样更简单 |
| 前端本地的续发和乐观回执把全部 @ 都算成收件人，建议让 Core 在回执里返回实际名单 | **采纳问题，换做法**。已确认 `explicitRecipientIds` 和乐观消息都数了全部 @。改为前端用一个共用的 `receivingMemberIds`，规则与 Core 相同（§4），不改发送回执协议 |
| 回复时，句首复用旧的 @ 会保留标记，句中新插的 @ 则没有标记 | **采纳**。`prependRecipient` 去掉回复对象的标记。同一个人的所有 @ 按最终是否接收来显示（§2.1、§2.3）。回复时仍不显示接收者行，和现在一样 |
| 原地编辑和撤回后再编辑是两条路径；只改标记也会触发重排投递；剪贴板去标记的位置要选对 | **采纳**，写进 §4 和 §8 |
| 用户消息的 `effective_recipient_ids_json` 一直是 `[]`，模型看不到 `to`，建议本提案在发送和编辑时补写，并走模型上下文治理 | **纠正 §6，不扩大范围**。我原来写「爱丽丝的上下文里收件人只有她自己」是错的：模型本来就看不到用户消息的收件人。这是现在就有的情况，和本功能无关；补上它会改变所有用户消息的模型输入，应另起提案。本提案的模型输入保持不变 |
| @所有队员 列表要和 Core 广播的范围一致 | **采纳**（§2.1） |
| 点击区域桌面 28px、手机 44px；「继续发给」里未选中的队长不要变淡；锁定原因要让读屏知道 | **采纳**（§2.1、§2.2）。读屏说明只用 `aria-description`，界面上不加文字 |

### R2 → R3（Codex 复核，2026-12-20）

| Codex 意见 | 处理 |
| --- | --- |
| 「一个接收者都不剩就去掉全部标记」会因操作顺序误投：先删 A 再加 C 会发给 C 和 B，先加 C 再删 A 只发给 C | **采纳，推翻 R2 的做法**。这是 R2 规则自己引入的问题，正文相同、结果却不同，比多一个状态更糟。改为标记不动，那一行原位显示「选择接收者 ⌄」，选好之前不能发送；原地编辑时不能保存（§2.5）。不弹窗，不加存储字段，也不加提示文字。`materializeLocalContinuation` 仍然看正文里有没有任何 @ |
| 回复时按 ↑ 换稿、撤回后回填，不会经过 `prependRecipient` | **采纳，收在一处**。去掉回复对象标记的处理，从 `prependRecipient` 移到草稿变更的 `update()`。撤回回填的草稿来自当时已发出的消息，本来就满足「回复对象接收」（§2.3） |
| 原地编辑改了收件人以后，空白的下一稿仍可能「继续发给」旧收件人，建议重算 | **不采纳**。现在用普通 @ 改收件人，编辑后也是这样。这是现有的编辑行为，和本功能无关，要改应另起提案 |
| 前端的校验、克隆、相等比较会丢掉新字段，导致只加标记时一次也不保存 | **采纳**。已在源码核实 `cloneComposerAtom` 和 `composerAtomsEqual` 只认 `agentId` 和 `labelFallback`。写进 §4，并加一条「等草稿保存完 → 只取消 B → 立即回车」的验收（§8.2） |
| §6 不要把「提示词没改」说成「所有证据值都一样」；被取消的人仍能从公开历史读到这条消息 | **采纳**（§3.1、§6） |
| 编辑时中止并重排 Run，要单独验证 | **采纳**（§7、§8.1）。这是现有的编辑规则，不改，只补测试，并在 §7 写明 |

### R3 → R4（Codex 复核，2026-12-20）

| Codex 意见 | 处理 |
| --- | --- |
| 回复时按 ↑ 预览历史稿不经过保存，预览里 B 是灰的，回车却发给 A、B；撤回回填保留当前回复，回填的正文当初未必在回复这个人 | **采纳**。已核实预览走 `ROVAI_INPUT_HISTORY_PREVIEW_TAG`，不经过 `update()`；回填只替换正文。R3 说「回填本来就没有回复对象的标记」是错的。改为在正文进入输入框之前处理，`update()` 不再暗中改标记（§2.3） |
| `has_explicit_recipient` 不用改，保留「有任意 @ 就不要求补选」 | **采纳**，Core 少改一处，并和前端 `materializeLocalContinuation` 一致。只有 @ 都被取消的草稿受影响，这时由「选择接收者」处理（§2.5、§3.2） |
| 草稿「@B @A」、B 已取消，回复已暂离的 D 并补选 B，现有逻辑复用句首 B，R3 只清 D 的标记，结果仍只发给 A | **采纳**。已核实 `prependRecipient` 在句首已是 B 时不插新 @。改为 `prependRecipient` 让本次选中的人接收（§2.3） |
| 回复时也能删到一个接收者都不剩，R3 的 §2.3 隐藏接收者行，§2.5 又说不会出现 | **采纳**。「选择接收者」优先于回复显示，只能勾入、不补人（§2.5） |

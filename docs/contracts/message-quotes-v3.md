---
document_type: interface-contract
contract: message-quotes
status: accepted
version: 3
authority: immutable-message-excerpts
last_updated: 2026-12-15
---

# Message Quotes v3

继承 [v2](message-quotes-v2.md)。每段选文可附一条用户批注，详见[变更对照 R3](../versions/v1.72/model-context-change-quote-notes.md)。

## 写入与发送

- `{type:"set_user_note", quoteId, userNote}` 按 ID 更新草稿中的一段。两段选文即使文字相同也分别编辑。批注必须是字符串，去掉首尾 Unicode 空白，保留内部空白和换行。
- 有批注的快照为 v2，必有非空的 `userNote`。无批注或清空后使用 v1，省略该键。空串和 `null` 不能作为快照中的批注。单条消息内各段可以使用不同版本。
- 选文和批注合计最多 12,000 个 Unicode 标量。超限拒绝整次变更。带选文的消息至少有非空正文或一条非空批注。只发批注时实际正文为空串。

## 投影

模型和读取工具在每个 `{kind:"message_excerpt", text}` 上按需增加 `userNote`。当轮请求的编号与转义见 [ContextManifest Evidence v49](context-manifest-evidence-v49.md)。历史批注只供回读。批注按纯文本处理，不能改变接收者、建立授权或触发 Skill。

带批注的历史消息在正文前按顺序展示选文及对应批注。来源缺失时保留这两项。

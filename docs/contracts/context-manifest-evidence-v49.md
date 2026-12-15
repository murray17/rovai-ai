---
document_type: protocol-contract
contract: context-manifest-evidence-v49
status: accepted
version: 49
source_version: v1.72
last_updated: 2026-12-15
---

# ContextManifest Evidence v49

继承 [v48](context-manifest-evidence-v48.md)。新公开批次及插话的 Formatter 和 Manifest 版本为 51，Run Facts 为 17，Delivery Profile 为 15。新非批次输入对应为 52、16、16。迁移 246 在同一事务内扩展版本配对并将 Projection Schema 升至 196。升级前已领取的批次按领取版本生成，旧 Run 的新插话使用 51。

每个 `quotedInputEvidence` 项在 `quoteId` 和 `text` 之外按需加入 `userNote`。来源摘要覆盖批注。模型 `quotes[]` 使用 [Message Quotes v3](message-quotes-v3.md)。

本轮用户输入按每条消息内的选文顺序从 1 编号。仅为带批注的段生成一行 `userNote (quote N) ` 加 JSON 字符串形式的批注，跳过的段仍占序号。行间用 LF 连接。将这些行追加到 `RUN_INPUT.messages[].body` 或 `CURRENT_INPUT` 的 `message` / `body`。原值非空时先加两个 LF。详见[编码示例](../versions/v1.72/model-context-change-quote-notes.md#本轮请求)。

历史窗口计入批注标量，超限按整条消息省略。领取和投递按最终 UTF-8 字节核算，包含结构化批注和请求中的转义行。恢复读取冻结输入，避免重复追加。

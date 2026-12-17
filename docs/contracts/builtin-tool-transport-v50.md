---
document_type: protocol-contract
contract: builtin-tool-transport-v50
status: accepted
version: 50
source_version: v1.72
last_updated: 2026-12-15
---

# Built-in Tool Transport v50

继承 [v49](builtin-tool-transport-v49.md)。传输与 CLI 命令版本为 50，Agent Output 为 20，Runtime 能力为 `builtin_cli.transport.v50`。

公开历史读取、搜索与 `single_chat.history` 输出中的每个引用对象可带 `userNote` 字符串，长度 1 至 12,000，详见 [Message Quotes v3](message-quotes-v3.md)。新 `single_chat.history` 成功响应均为 `schemaVersion: 3`，即使没有批注。旧版回执按原结果回放，版本 2 的引用不能含批注。

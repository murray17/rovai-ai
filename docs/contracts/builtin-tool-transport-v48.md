---
document_type: protocol-contract
contract: builtin-tool-transport-v48
authority: builtin-tool-transport
status: accepted
version: 48
source_version: v1.72
last_updated: 2026-12-10
---

# Built-in Tool Transport v48

继承 [v47](builtin-tool-transport-v47.md) 的操作、授权、IPC 3 与 Envelope 2。Transport 与 CLI Command
均为 48，能力标记为 `builtin_cli.transport.v48`，Agent Output 为 18。

CLI 对当前返回的 `thread.read`、`thread.search` 和 `history.search` 成功结果使用
[Camp History v19](camp-history-v19.md) 的封闭 Schema。活动 lease 内同一请求复用首发结果。
历史证据按原形态处理，包括读条目的 `addressing`、旧作者和 `mentions` 分支，以及搜索结果的
`searchIncomplete` 与原有 `anchorMessageId`。旧证据的摘要绑定继续沿用原记录。

CLI 与 Core 同包交付。文件上下文的版本在请求派发前检查，失配返回 `builtin_tool.cli_error`。
Hermes 沿用[固定 CLI 入口](hermes-managed-runtime-v1.md#内置-cli-的原生会话来源)。候选的工具帮助和
Skill 文案由[已确认的上下文对照](../versions/v1.72/model-context-change-message-to-reply.md)记录。

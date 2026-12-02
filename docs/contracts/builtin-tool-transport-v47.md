---
document_type: protocol-contract
contract: builtin-tool-transport-v47
authority: builtin-tool-transport
status: accepted
version: 47
source_version: v1.72
last_updated: 2026-12-01
---

# Built-in Tool Transport v47

继承 [v46](builtin-tool-transport-v46.md) 的操作、IPC 3 与 Envelope 2。Transport 和 CLI Command 升至 47，能力标记为 `builtin_cli.transport.v47`，Agent Output 为 17。

公开 Send 接受布尔 `steer`，CLI 为 `--steer`。成功输出含 `messageId` 与 `recipients`，有附件时另含 `attachments`。每位收件人只含 `agentId` 和 `delivery`，其值为 `steer_bound` 或 `queued`。公开无投递消息返回空数组。Core 的命令记录仍保存原始路由和 Delivery 标识，逐人结果的重放取自首发回执。见 [Send v32](camp-message-send-v32.md)。

`thread runs` 的当前成功输出见 [Thread Runs v3](thread-runs-v3.md)。两个操作的帮助与队员侧教学见[已确认的上下文变更](../versions/v1.72/model-context-change-agent-steer.md)。

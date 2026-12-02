---
document_type: protocol-contract
contract: camp-message-send-v32
status: accepted
version: 32
source_version: v1.72
last_updated: 2026-12-02
---

# Camp Message Send v32

继承 [v31](camp-message-send-v31.md)。以下条款适用于已激活的公开一对一 Thread。首发激活见 [Pending Camp Activation](pending-camp-activation-v5.md)，未提交的输入归[本机 Composer 草稿](camp-composer-draft-v22.md)。

## 一对一待发送输入

`thread.messages.send` 接受普通输入时，只有 `deliveryMode=start`（默认）且带有 `execution` 的请求进入以下判断。Core 先校验消息、附件、写入权限和收件人。

- 本 Thread 有 `queued`、`running` 或 `waiting` 的非私聊 Run、有 `waiting` Delivery，或已有待发送输入时，Core 按提交顺序保存输入。`commandResult.status` 为 `accepted`，`code` 为 `thread.pending_input_queued`，`payload` 为 `{ pendingInputId }`。用同一命令身份重试会得到原回执。
- 发表前，用户从 Thread 投影的 `pendingInputs` 读取托盘内容。队列为空时省略该字段。只有发表后才生成公开消息及 Delivery，Agent 历史和搜索也从此时起可见正文。入队回执不带 `threadMessageId`。
- 空闲且队列为空时，当次发送直接发表。多人会话沿用普通发表和投递。`deliveryMode=steer` 的插话由 [Message Delivery](message-delivery-v21.md) 路由。

## 撤改与发表

本地用户通过 `singleChat.pendingInputs.edit` 移除公开队列项。请求携带 `commandId` 和 `command`，后者包含 `threadId`、`pendingInputId`、`expectedRevision` 及 `action`。公开分支省略 `conversationId`。`action.type` 可为 `delete` 或 `return_to_composer`，均按 Thread、提交用户、条目及 revision 校验。成功时 `status=applied`、`code=thread.pending_input_removed`、`payload={}`。条目不匹配或已发表时返回 `single_chat.pending_input_changed`。

退回编辑需要空的本机 Composer。移除成功后，客户端从已读取的队列项恢复正文、结构化内容、引用、附件及回复锚点。重新发送时按当时状态决定直接发表或排到队尾。Thread 内的私有单聊使用 `singleChat.send`，并在编辑请求中携带 `conversationId`，按 [Single Chat](single-chat-v9.md) 管理自己的草稿与队列。

普通调度只处理未归档、未处于删除流程且已空闲的一对一 Thread。每次按 FIFO 发表队首，重新核对附件与收件人，原子写入公开消息、投递和引用并移除队列项。发表失败时保留队首及 `lastAttemptErrorCode`，后续项等待处理。

加入第二位队员时，在同一名册事务内将 Thread 转为多人并依序发表全部待发送输入。若输入需要修复，加入返回 `camp.pending_inputs_need_repair`，名册、形态、队列及此前在同一事务内发表的消息一起回滚。

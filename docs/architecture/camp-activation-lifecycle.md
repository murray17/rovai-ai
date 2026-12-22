---
document_type: architecture
authority: camp-activation-component-boundary
status: accepted
last_updated: 2026-12-22
---

# Thread Activation Lifecycle

## Component authority

| Component | Responsibility |
| --- | --- |
| Rust Host / Core | Stores shared default participants, Lead and the legacy one-click preference under the instance data root. See [Host Web v2](../contracts/host-web-v2.md#shared-creation-preferences). |
| Electron Main | Imports legacy creation preferences once through Core and adapts local presentation preferences; it does not store Thread activation or public Composer content. |
| Renderer | Opens a Pending Thread, owns its local participant selection and saves input locally by Thread ID. It acknowledges meaningful presence with Core after the local save. |
| Core collaboration service | Validates creation structure, persists Thread activation, guards pre-activation mutation/discard, and activates a Pending Thread in the first accepted public-message transaction. |
| Navigation / Read Model | Lists Active Threads in groups, totals, pages and search. Exact-ID reads also recover Pending Threads visible to the verified client. |
| SQLite startup recovery | Removes empty Pending Threads that have no client presence marker. |

## State flow

```text
new conversation
  -> flush current input and select the most recently edited local draft in the requested scope
  -> reopen its Composer and participant tray, or create a Pending Thread when no draft matches
     -> save meaningful input locally, then acknowledge Core client presence
          the next ordinary entry in this scope resumes the same Thread
     -> send rejected/failed: local input remains
     -> before first send: write changed tray configuration while Pending
     -> send accepted transaction:
          Active + camp.activated + ThreadMessage + waiting Deliveries + presence removal
     -> switch / refresh / close before send:
          the client can recover saved input through a new-conversation or recipient entry
          truly empty Pending Thread stays hidden and is eligible for guarded cleanup

active system/mission creation
  -> durable Thread following its existing lifecycle
```

The first accepted send is the only Pending-to-Active transition. It validates the one frozen local send snapshot and,
in one Core transaction, activates the Thread, publishes the message and creates target Deliveries. A rejection or
rollback leaves the Thread Pending and does not clear the mounted Renderer input. Core also accepts eligible
outsider Member Atoms in the first User command for clients that use the inline invitation contract.
A local savepoint rolls back tentative invitations on a business rejection before the gateway persists its receipt.
Shared membership writes own generation, lifetime
and member-added events; a second first-send contender sees the committed activation and follows Active admission.

Renderer navigation flushes the existing Composer save/attachment queue before unmounting. Ordinary Pending saves
persist the local snapshot before setting Core presence; a failed write or acknowledgement retains the editor and
blocks leave. Core stores no Composer content. Migration 183/schema 133 adds only the client presence table and an
activation trigger; the trigger's deletion rolls back with a failed first-send transaction.

## 一对一会话

`camp.conversation_shape` 控制产品界面和排队方式。历史会话默认是 `group`。新建 Pending Thread 选择单个队员时使用
`one_on_one`，选择团队或多个队员时使用 `group`。草稿里 @ 邀请等同于在托盘勾选队员。两者都立即更新本地人选，
改变团队阵容时去掉团队引用，转为自选。首发前用同一个 Thread ID 写入托盘配置，Core 在写入时核对 Pending 状态和版本。
首条消息按所选形态激活会话，按正文中的 @ 投递。选择多位队员时直接激活为多人对话。
没有可用队员时，空草稿的名册和队长可以为空。首发前必须选定队员，输入沿用原有本机草稿。

定时任务只指定一位队员。按计划触发或点击“立即运行”时，Core 直接创建已激活的 `one_on_one` 会话，
并在同一事务的 `camp.created` 事件中记录 `conversationShape`。已有会话保持原形态。

已激活的一对一会话加入第二位成员即成为多人会话。形态与名册、已排队消息的发布一起提交，之后始终按多人会话处理。
已有队员的 Conversation、原生会话绑定和当前 Run 继续使用。成员关系、上下文和公开消息沿用普通 Thread。
其他有权查阅公开 Thread 的队员可以按原规则读到公开历史。加入决定参与和投递。

## AI 队员创建

名册入口选择一位当前可用协助者后打开快速对话的普通 Pending Thread，并预填一条可编辑的请求。
首次编辑后沿用本机输入保存和 Core presence。用户发送时沿用普通首发激活流程。选择与状态边界见
[Member Creation Flow v1](../contracts/member-creation-flow-v1.md)及[Pending Camp Activation v6](../contracts/pending-camp-activation-v6.md)。

Member Studio 调用现有 AgentProfile Gateway，在同一创建事务中保存静态入队回执和最近成功协助者。
ReadModel 只读业务回执表，Renderer 只展示创建时身份；当前 Runtime、Presence 与资料存续由跳转后的队员页处理。
回执不成为消息或模型上下文，也不引入另一条身份创建权限路径。

## Invariants

- [Thread Fork](../contracts/thread-fork-v1.md) has a dedicated gateway transaction for copying published history into
  a new Active Thread. It reuses ordinary storage/read/execution boundaries without Pending activation or relaxed
  ordinary creation admission. It carries no execution state or parent/child relationship.

- A Pending Thread cannot have an accepted public message; its first accepted public send activates it atomically.
- Active never transitions back to Pending.
- Each directory and Quick Chat has a separate draft lookup on each client. It returns the newest meaningful Pending Thread. The Thread ID retains the input across participant and project changes.
- `threads.discardPending` and startup cleanup may delete an empty Pending Thread with no client marker or other domain facts, including after a project change.
- Main Window Session records new Thread locations only after activation. A previously saved Pending location can still be opened by ID.
- Single Chat's private Draft/Pending lifecycle is independent and unchanged.

## References

- [Thread lifecycle invariants](foundational-invariants.md#camp-lifecycle)
- [Pending Camp Activation v6](../contracts/pending-camp-activation-v6.md)
- [Camp Composer Draft v25](../contracts/camp-composer-draft-v25.md)

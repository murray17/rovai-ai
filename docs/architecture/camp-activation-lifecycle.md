---
document_type: architecture
authority: camp-activation-component-boundary
status: accepted
last_updated: 2026-11-28
---

# Thread Activation Lifecycle

## Component authority

| Component | Responsibility |
| --- | --- |
| Rust Host / Core | Stores the shared one-click preference and saved default member/Lead configuration under the instance data root; see [Host Web v2](../contracts/host-web-v2.md#shared-creation-preferences). |
| Electron Main | Imports legacy creation preferences once through Core and adapts local presentation preferences; it does not store Thread activation or public Composer content. |
| Renderer | Opens a Pending Thread for a new conversation and saves its input locally by Thread ID. It acknowledges meaningful presence with Core after the local save. AI member-creation drafts use a window-local overlay. |
| Core collaboration service | Validates creation structure, persists Thread activation, guards pre-activation mutation/discard, and activates a Pending Thread in the first accepted public-message transaction. |
| Navigation / Read Model | Lists Active Threads and Pending Threads marked for the verified client, including group totals/pages. Renderer may overlay meaningful AI member-creation drafts within one window. |
| SQLite startup recovery | Removes untouched empty Pending Threads only when no client presence marker exists. It never reconstructs public Composer input. |

## State flow

```text
new conversation
  -> threads.create(pending)
  -> current Renderer opens an empty local Composer
     -> save meaningful input locally, then acknowledge Core client presence
          draft row appears; repeated new entries retain separate Thread IDs
     -> send rejected/failed: local input remains
     -> send accepted transaction:
          invited members + Active + camp.activated + ThreadMessage + waiting Deliveries + presence removal
     -> switch / refresh / close before send:
          saved local input can be selected from the client's draft row
          truly empty Pending Thread stays hidden and is eligible for guarded cleanup

active system/mission creation
  -> durable Thread following its existing lifecycle
```

The first accepted send is the only Pending-to-Active transition. It validates the one frozen local send snapshot and,
in one Core transaction, activates the Thread, publishes the message and creates target Deliveries. A rejection or
rollback leaves the Thread Pending and does not clear the mounted Renderer input. User inline first input may
invite present outsider Member Atoms in that same transaction. A local savepoint also rolls back tentative invitations
on a business rejection before the gateway persists its receipt. Shared membership writes own generation, lifetime
and member-added events; a second first-send contender sees the committed activation and follows Active admission.

Renderer navigation flushes the existing Composer save/attachment queue before unmounting. Ordinary Pending saves
persist the local snapshot before setting Core presence; a failed write or acknowledgement retains the editor and
blocks leave. Core stores no Composer content. Migration 183/schema 133 adds only the client presence table and an
activation trigger; the trigger's deletion rolls back with a failed first-send transaction.

## 一对一会话

`camp.conversation_shape` 控制产品界面和排队方式。历史会话默认是 `group`。新建 Pending Thread 选择单个队员时使用
`one_on_one`，选择团队或多个队员时使用 `group`。可在首发前用同一个 Thread ID 调整项目和成员，Core 在写入时核对
Pending 状态和版本。首发同时 @ 邀请额外队员时，成员写入和形态切换一起提交。
没有可用默认时，空草稿的名册和队长可以为空。首发前必须选定队员，输入仍沿用原有本机草稿。

已激活的一对一会话加入第二位成员即成为多人会话。形态与名册、已排队消息的发布一起提交，之后始终按多人会话处理。
已有队员的 Conversation、原生会话绑定和当前 Run 继续使用。成员关系、上下文和公开消息沿用普通 Thread。
其他有权查阅公开 Thread 的队员可以按原规则读到公开历史。加入决定参与和投递。

## Invariants

- [Thread Fork](../contracts/thread-fork-v1.md) has a dedicated gateway transaction for copying published history into
  a new Active Thread. It reuses ordinary storage/read/execution boundaries without Pending activation or relaxed
  ordinary creation admission. It carries no execution state or parent/child relationship.

- A Pending Thread cannot have an accepted public message; its first accepted public send activates it atomically.
- Active never transitions back to Pending.
- Pending drafts are independently navigable on their originating client. The Thread ID owns the draft even when its project or participants change.
- `threads.discardPending` and startup cleanup may delete only an otherwise untouched empty Pending Thread with no client marker.
- Saved draft rows do not change Main Window Session's Active-only automatic restoration contract.
- Single Chat's private Draft/Pending lifecycle is independent and unchanged.

## References

- [Thread lifecycle invariants](foundational-invariants.md#camp-lifecycle)
- [Pending Camp Activation v5](../contracts/pending-camp-activation-v5.md)
- [Camp Composer Draft v18](../contracts/camp-composer-draft-v18.md)

## AI 队员创建

名册入口选择一位当前可用协助者后复用普通 Pending Thread。BusinessApp 持有这个入口创建的窗口内草稿 map；
有输入时仅合并到 Renderer 的侧栏投影，同窗口切换可恢复，刷新与退出不恢复。此入口不写本机 store 或 Core presence。
普通一键入口采用上方的持久保存流程；两者首条接受的发送都是唯一激活事务。选择与状态边界见
[Member Creation Flow v1](../contracts/member-creation-flow-v1.md)及[Pending Camp Activation v5](../contracts/pending-camp-activation-v5.md)。

Member Studio 调用现有 AgentProfile Gateway，在同一创建事务中保存静态入队回执和最近成功协助者。
ReadModel 只读业务回执表，Renderer 只展示创建时身份；当前 Runtime、Presence 与资料存续由跳转后的队员页处理。
回执不成为消息或模型上下文，也不引入另一条身份创建权限路径。

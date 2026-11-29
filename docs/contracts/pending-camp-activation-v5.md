---
document_type: protocol-contract
contract: pending-camp-activation-v5
authority: camp-first-input-atomic-member-invitations
status: accepted
version: 5
source_version: v1.72
last_updated: 2026-11-11
---

# Pending Camp Activation v5

[Thread Fork v1](thread-fork-v1.md) creates an ordinary Active Thread through its dedicated copy transaction.
It rejects Pending sources and does not relax the ordinary creation or first-input admission in this contract.

Inherits [v4](pending-camp-activation-v4.md)'s client-local snapshots, presence, navigation and cleanup.
A User's first inline `thread.messages.send` may now mention present AgentProfiles outside the Pending Thread.
The wire document and command receipt remain unchanged; ordinary membership commands still reject Pending Threads.

## Pending configuration

The `threads.create` request accepts `pendingThreadId` and its `expectedVersion` to adjust a Pending Thread's
workspace, participants and Lead. Core applies the ordinary creation roster checks and preserves the Thread ID and its
client-local input. The command rejects an Active or changed Thread. The Renderer keeps participant and Team choices
locally and submits changed choices once before the first send. A project change uses the same command with
`workspaceOnly: true` to update the binding used by file references and attachments. That write preserves the roster
and Team guidance. The configuration receipt includes `version` and `projectPath` for local updates. Configuration
does not emit `navigation.invalidated`.
Ordinary Pending Thread creation and reconfiguration may supply an empty roster and empty Lead when no
default can be used. The client can type and save its draft. First-message admission requires a selected Lead
before any invitation, activation or publication. First-message submission activates and publishes through
`thread.messages.send`.

## First-input invitations

The Renderer offers the existing outsider picker and derives pending invitations from Member Atom IDs in the current
local document. Selecting a candidate does not change membership. Removing the last occurrence cancels that invitation;
repeated occurrences remain in the content but invite once. No second invitation list or Core draft is persisted.
Pending send submits the frozen document directly; it does not call `threads.members.add`.

Inside the command's immediate transaction, Core admits invitations only for a User-authored inline submission while
the Thread is still Pending. It revalidates every mentioned identity, then applies ordinary membership lifetime,
default capability overrides, generation and member-added event writes. An unavailable current member is rejected,
not reactivated implicitly. Default Lead is preserved. Membership, activation, message, attachment/quote relationships,
waiting Deliveries and presence removal commit together. Broadcast resolves after invitations, including newly joined
members; ordinary text that happens to contain an @ name grants no invitation authority.

A business rejection rolls back tentative domain writes before the gateway stores its rejected receipt. An SQL error
rolls back the transaction, including activation's presence trigger. Neither outcome leaves partial invitations,
messages or Deliveries. The client retains its complete local draft. Runtime execution follows accepted publication;
a later Runtime failure does not reverse membership or publication.

An accepted publication also establishes activation before its refreshed membership projection reaches the Renderer.
The client stops Pending presence/discard operations on that transport, including after Composer remounts, while
continuing local saves. It preserves the accepted unique explicit non-Lead continuation using the frozen identity;
the old Pending roster cannot dismiss it. Follow-up publication still requires the refreshed, addressable membership.
This receipt cache neither grants membership nor changes the persisted local draft format.

## Replay and concurrent submission

Same command ID and payload replay the original receipt without repeating any effect. Changed payload with the same
ID is a conflict. Distinct submissions serialize on the existing transaction: after another first send activates the
Thread, a stale submission uses Active admission, so any still-outside mention is rejected without implicit invitation.
The client refreshes and can retry through ordinary Active add-then-send. It must not infer acceptance from a timeout.

Only User inline first input gains this authority. Agent, System, Automation, private chat and standalone membership
commands retain their existing admission. No schema migration, model-input field, bootstrap or native-session change.

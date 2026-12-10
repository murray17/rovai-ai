---
document_type: protocol-contract
contract: message-mentions
version: 2
authority: model-message-target-metadata
status: accepted
source_version: v1.72
last_updated: 2026-12-10
---

# Message Mentions v2

Public `RUN_INPUT.messages[]` in Formatter 49 and normal `thread.read` items in Agent Output 18 use `to`.
The field is a non-empty array of `{id: AgentId, name: string}` or `{id: "user"}` entries. Omit it when
there are no effective Agent recipients and no structured User attention.

Identity, ordering, deduplication and projection-time name resolution follow [Message Mentions v1](message-mentions-v1.md).
Every viewer gets the complete set of effective Agent targets. The optional User entry comes last. Routing, reading
and execution have their own evidence. The published body and sender retain their existing projections.

Formatter 48 and recorded Agent Output 17 retain `mentions` and its required empty-array form.
Versioned inputs and recorded outputs follow the [frozen-input contract](context-manifest-evidence-v47.md)
and [transport contract](builtin-tool-transport-v48.md).

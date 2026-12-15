---
document_type: protocol-contract
contract: camp-open-projection-v38
status: accepted
version: 38
source_version: v1.72
last_updated: 2026-12-14
---

# Camp Open Projection v38

继承 [v37](camp-open-projection-v37.md)。

ThreadSnapshot 与 ThreadOpenProjection 在已绑定群有授权时附带 `channelGuests`，每项有 requestId 和 displayName。无授权时省略。同群跨话题共享，客户端按最新快照整体替换。ThreadMessageView 的可选 `channelMember: true` 只标识群成员作者，保留 authorType、authorId 和 authorDisplayName。移除授权不改变已发布作者。新字段可省略，原快照版本保持。

桌面和托管 Web 的 `threads.guests.remove` 由本地用户提交 commandId 及 command，参数为 threadId 和 requestId。Core 由当前绑定确定群，仅移除同群同 ID 的有效授权。旧请求返回 channel.guest.stale，已排队任务继续。

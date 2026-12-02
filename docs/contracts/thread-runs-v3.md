---
document_type: protocol-contract
contract: thread-runs-v3
authority: public-thread-execution-query
status: accepted
version: 3
source_version: v1.72
last_updated: 2026-12-01
---

# Thread Runs v3

继承 [v2](thread-runs-v2.md) 的读取权限、筛选、创建时间排序、队列聚合与游标。顶层返回 `threadId`、`items`、`hasMore` 与 `nextCursor`。

每项包含 `agentRunId`、`agentId`、`status`、`canSteer`、`since`、`messageCount` 与 `messagePreview`。真实 Run 的 `since` 优先使用开始时间，尚未开始则使用创建时间。未领取的队列行使用队首时间，`agentRunId` 为 null。终态行另含 `endedAt`。预览可为 null，有内容时仅给 `messageId` 与 `text`，超出 200 个 Unicode 码点时追加省略号。

仅当目标是调用者当前 Thread 中其他队员可接受插话的实际活动 batch Run 时，`canSteer` 为 true。发送事务会重新判断资格。

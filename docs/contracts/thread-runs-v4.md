---
document_type: protocol-contract
contract: thread-runs-v4
authority: public-thread-execution-query
status: accepted
version: 4
source_version: v1.72
last_updated: 2026-12-11
---

# Thread Runs v4

继承 [v3](thread-runs-v3.md)，仅调整 `canSteer`。可读会话中能接受插话的活动 batch Run 返回 true，排除调用者自己的 Run。同一身份在其他会话的 Run 也可插话。跨会话查询时，任一端有活动渠道绑定，整页均为 false。

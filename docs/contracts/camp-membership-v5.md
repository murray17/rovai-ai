---
document_type: protocol-contract
contract: camp-membership-v5
authority: current-thread-membership-removal
status: accepted
version: 5
source_version: v1.72
last_updated: 2026-12-11
---

# Camp Membership v5

继承 [v4](camp-membership-v4.md)。

经公开会话 Run 授权的 Agent 发送可将显式 `--to` 的、状态为 present 的非成员加入目标会话。会话内及跨会话共用既有成员代际、成员事件、一对一升级和排队输入处理。发送者无需是目标会话的成员；只有显式收件人可以因此加入。内联提及、仅公开发送和绑定渠道会话沿用原有寻址规则。

`member list --thread-id <id>` 复用公开历史的目标会话读取范围，返回该目标的当前成员。不传参数时读取当前会话。

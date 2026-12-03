---
document_type: protocol-contract
contract: camp-open-projection-v34
status: accepted
version: 34
source_version: v1.72
last_updated: 2026-12-02
---

# Camp Open Projection v34

继承 [v33](camp-open-projection-v33.md)。

已激活的公开一对一会话在 `threads.open`、`threads.enter` 和完整快照顶层提供 `oneOnOneSendWouldQueue`。该布尔值与同一读事务的消息和执行状态一致。Core 复用普通发送的排队判断，覆盖等待领取的投递、进行中的执行和已有待发送项。其他会话形态省略该字段。

用户选择普通发送时，值为真显示「排队发送」，为假显示「发送」。显式插话继续使用所选执行的身份和资格。老 Host 省略字段时保留原按钮行为。正式提交由 Core 依提交时的状态再次判断。

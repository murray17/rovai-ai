---
document_type: protocol-contract
contract: channel-storage-v4
status: accepted
version: 4
source_version: v1.72
last_updated: 2026-12-14
---

# Channel Storage v4

继承 [v3](channel-storage-v3.md)。

Migration 246 在同一事务升级投递约束、[上下文版本](context-manifest-evidence-v49.md)，新增唯一一张表 `channel_guest_request`。每次申请新建一行，保留终态。provider、tenant_key、chat_id、principal_id 联合条件唯一索引覆盖 pending 和 approved。approved 即授权，移除为 removed。终态 held_json 为空数组。Core 在一个写事务内完成状态条件更新、消息移交或清空及原卡投递。

pending 的 held_json 按首次观察时间和聚合 ID 有序。每项含 aggregateId、channelBindingId、ackAppId、structuredContent、addressedAgentIds、createdAt。聚合完成一次只写一项。提升时用冻结值和原绑定，附件沿用原聚合资源描述。目标绑定不再活动、已归档或正在删除时跳过该项。清空全部暂存后仍可批准后续使用。聚合原文按七天传输保留规则回收。

创建满 24 小时，pending 转 expired。拒绝后从 denied 的 updated_at 单独计算 24 小时。追加与按绑定清理均不延期，不改变 nonce 或版本。新消息、回调、领取投递前执行相应判断。仅有 pending 不唤醒 Host。过期后停止未发的 send，保留已发送凭据和终态投递。

`channel_delivery` 重建时保留行、索引和触发器。guest_request 只允许关联建卡时的 channel_binding_id，禁止挂到普通 request_id、项目卡或执行台。payload 含 requestId、cardRevision、operation。send 保存校验身份和操作凭证，update 和 recall 精确指向成功发送的原卡。每次只对同一申请、修订和操作排一条投递。

归档、删除受理时清除该绑定的暂存项。永久删除前清理普通投递、已解决项目选择和普通请求。原绑定关闭并解除 camp_id，允许同群其他话题继续使用原卡。恢复归档不恢复暂存。

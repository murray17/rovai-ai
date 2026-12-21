---
document_type: protocol-contract
contract: channel-host-maintenance-v7
status: accepted
version: 7
source_version: v1.72
last_updated: 2026-12-21
---

# Channel Host Maintenance v7

继承 [v6](channel-host-maintenance-v6.md)。

飞书与 Lark 关闭群成员申请时，Host 不领取 `guest_request` 投递，未领取的申请卡也不维持轮询。原有过期清理照常执行。

开启时，飞书与 Lark 已绑定群的有效 @ 包含通过[群成员资格核验](feishu-channel-v18.md)的消息，和 Owner 的 @ 一样按需核验 Bot 在群状态。沿用 `requireFreshRoster`、`isInChat`、名单代次及失败退避。项目或快速会话绑定仍限 Owner。

只有申请卡 send 才用发卡 App 分页查群成员，按 open_id 匹配申请人即停。读失败或找不到时用「群成员」，继续发送。重试可重读，Main 无缓存，Core 不记读取次数。观察、点击、更新和撤回不查姓名。

沿用渠道 tick，回收租约后、领取投递前停止发送过期卡。只有未决申请时不新增唤醒。

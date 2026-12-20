---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: implemented
revision: 2
review_baseline: 6f499664b
last_updated: 2026-12-20
---

# 侧栏旧标记与使命板的等待计数

首次启用[会话标记](system-notification-proposal.md#5-侧栏标记)后，一个已有数据库里有 45 个会话显示失败，另有两个会话显示单聊蓝点。
使命板入口显示“4 个在等你”，实际没有待审批事项，四个使命都长期处于“需要你”列。

## 实施

R1 拟在迁移时统一确认所有未解决的失败和单聊回复。这样会把执行中断和两次升级之间的新消息一起确认。
R2 按库确定边界，具体取舍见 [D135](decisions.md#v1-72-d135)。

- [迁移 249](../../contracts/notification-episode-v15.md#迁移-249) 从 198 升至 199。只处理时间严格早于本库迁移 248 的普通失败、未完成和单聊回复。
  与 [Core 侧栏查询](../../../crates/rovai-core/src/notification_attention.rs)共用来源条件，在按会话取最新回复前确认全部符合条件的记录。保留执行中断、已清除或已处置的历史和不可用来源。
- [使命板计数](../../../apps/desktop/src/renderer/src/thread-attention.tsx)只在有待审批或待回答事项时增加等待数。按使命去重，失败、未读和优先级保持原规则。
  仍能在“需要你”列查看使命。状态转换提醒不变，见[注意力合同 v12](../../contracts/current-user-attention-v12.md)。

## 验证

2026-12-20，基于 `6f499664b` 的独立工作树。

| 场景 | 结果 |
| --- | --- |
| 日常库只读推演 | 在 schema 198 上按迁移条件筛出 66 条普通失败和 2 条单聊回复。用同一条只读查询排除候选记录再汇总，失败会话 45 → 0，未读单聊会话 2 → 0。另查到 4 个“需要你”使命，无待审批或使命公屏未读。推演未接入内存中的待回答问题。日常应用在运行，未复制或升级其数据库。 |
| 等量合成数据 | 在 SQLite 内存库用 248 的表、通知触发器和迁移 SQL 复现。失败会话 45 → 0，未读单聊会话 2 → 0，68 条确认对应 68 条日志。外键和完整性检查通过。 |
| 读取上限和异常时间 | 另造 1,200 条旧记录，全部确认并写入日志。边界时间无效或晚于迁移时，保留未读。 |
| 直接升级 | 247 → 249 后旧 Turn 失败消失，待审批仍在。新产生的无 Turn 失败出现，提交可见终态来源后消失。 |
| 分步升级与失败重试 | 248 → 249 保留边界同秒和其后的未读、两种中断及既有确认时间。让 249 回执写入失败，未读与通知序号回滚。重开成功，再开不重复确认。 |
| 使命入口 | 仅有“需要你”时，修改前测试读到“1 个在等你”，修改后图标和计数文字均为空。审批、问题、失败、未读和同使命去重通过。隔离 Electron 验证了同一使命清除未读后标记消失，再收到未读时蓝点恢复。 |

数据库回归由 [db::tests](../../../crates/rovai-core/src/db.rs) 负责。旧用例覆盖审批触发器升级与后续可见确认，未涉及已经运行过 248 的库。
新增用例需要真实 SQLite 事务、通知触发器与重开，验证回执失败时通知记录与序号一起回滚。最小命令为
`cargo test -p rovai-core --lib --features extended-tests sidebar_upgrade`。
直接升级和可见确认复用[原通知测试](../../../crates/rovai-core/src/notification.rs)，运行
`cargo test -p rovai-core --lib --features slow-tests notification_upgrade`。
入口回归运行 `pnpm exec vitest run apps/desktop/src/renderer/src/navigation-unread.test.ts`。

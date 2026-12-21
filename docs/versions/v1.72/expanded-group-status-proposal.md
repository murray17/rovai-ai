---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: implemented
revision: 2
review_baseline: 7f81f9ddf
last_updated: 2026-12-20
---

# 展开的项目标题不再汇总状态

侧栏默认展示前 5 个未置顶会话。按[原有规则](../../contracts/current-user-attention-v11.md#会话与入口)，
第 6 条及以后的未读会在展开的项目标题留下蓝点。即使眼前的会话全都已读，用户也要逐页查找才能解释这个蓝点。

## 展开与折叠

采用方案 B，适用于普通项目、置顶项目和快速对话。

| 分组状态 | 标题 | 会话行 |
| --- | --- | --- |
| 展开 | 只保留组名，悬停和读屏均不汇总 | 各行显示自己的标记。“查看更多”不带标记，翻页后新出现的行按原规则显示 |
| 折叠 | 汇总整组，扣除单独置顶的会话。等待优先，手形取代运行环 | 单独置顶的会话仍显示自己的标记 |

[ThreadNavigation 的 groupWindow](../../../apps/desktop/src/renderer/src/ThreadNavigation.tsx) 保留原来的分页和当前行补显。
只在分组折叠时调用 [navigationGroupStatus](../../../apps/desktop/src/renderer/src/navigation-unread.ts)，传入单独置顶的会话。
展开时传入空的 `status`，沿用 `ThreadGroup` 已有的组名和折叠按钮。没有新增读取、存储、排序或已读确认。

## 已知盲区

一个没有单独置顶、也未被选中补显的会话，可能在第 6 条以后开始等审批或等回答。
项目一直展开且该行尚未显示时，侧栏不会提示这次等待。折叠项目可以查看汇总，选择“查看更多”可以找到对应会话。

桌面在前台时不弹提醒。后台投递仍受通知开关、系统权限和签名条件限制，
[macOS 本地 ad-hoc 包](system-notification-proposal.md#8-测试)不能依赖系统通知提示。
使命板入口和 Web 端的提醒策略不变。[D136](decisions.md#v1-72-d136) 记录了接受这项取舍的理由。

## 验证

2026-12-20，在基线 `7f81f9ddf` 的独立工作树执行。使用隔离的 Renderer 夹具，不接入日常数据或真实 Runtime。

- [分页组件测试](../../../apps/desktop/src/renderer/src/ThreadNavigationPagination.test.ts)先复现标题出现“1 个会话有新回复”且读屏追加“正在运行”。修改后，普通项目、置顶项目、快速对话在展开时均只保留组名。
- [导航交互验收](../../../scripts/fixtures/navigation-shell/main.cjs)从首屏 5 条开始，桌面加载到 15 条，390 × 844 的手机抽屉加载到 10 条。第 6 条显示审批手形，第 7 条显示失败，展开标题始终没有状态。折叠后手形优先，读屏保留运行提示。重新展开后清除标题汇总。
- 另验了仅运行的置顶项目、分页外的单聊回复、手动未读和单独置顶的会话。独立置顶的未读不计入折叠的快速对话标题。

复跑命令为 `pnpm exec vitest run apps/desktop/src/renderer/src/ThreadNavigationPagination.test.ts` 和 `ROVAI_REQUIRE_ELECTRON_INTEGRATION=1 pnpm test:navigation-shell`。

---
document_type: contract
name: Current User Attention
version: v13
status: accepted
source_version: v1.72
last_updated: 2026-12-20
---

# Current User Attention v13

继承 [v12](current-user-attention-v12.md)。仅替换 [v11 的分组标题规则](current-user-attention-v11.md#会话与入口)。
桌面、Web 和手机抽屉对普通项目、置顶项目和快速对话使用同一规则。

## 分组标题

- 展开时，标题只显示组名。标题的图标、悬停文字和可访问名称均不汇总会话状态。
  未展示的行也不在“查看更多”上产生标记。加载下一页后，对应会话行显示自己的状态。
- 折叠时，标题汇总整组并扣除单独置顶的会话。等待优先于失败，失败优先于未读。
  等待时隐藏运行环。各类提醒的数量保留在悬停文字和可访问名称中，运行状态只在可访问名称中追加“正在运行”。
  手动未读与执行中断仍限于已加载的会话。

展开、折叠和翻页不确认提醒，不修改排序、置顶或当前会话补显。使命板入口、会话行和实际可见后的确认继续沿用原规则。

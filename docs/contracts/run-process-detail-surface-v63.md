---
document_type: protocol-contract
contract: run-process-detail-surface-v63
authority: conversation-run-presence-surface
status: accepted
version: 63
source_version: v1.72
last_updated: 2026-12-03
---

# Run Process Detail Surface v63

继承 [v62](run-process-detail-surface-v62.md)。桌面与 Host Web 的执行记录沿用既有页大小、窗口、滚动锚点和自动补页上限。

运行卡片与展开的工具组按阅读方向自动分页，拖动滚动条到可见的工具组边界也可加载。运行级分页行只在读取中或失败时出现。工具组的空闲边界保留 1px 哨兵。读取反馈使用已有加载文字，失败后可原位重试。

进行中和停止中的旋转图形使用中性色淡底圈与四分之一段弧，900ms 匀速一圈。各处沿用既有尺寸和减少动态效果的行为。终态与等待沿用各自的状态图形和颜色。队员回复上的执行入口见 [Camp Open Projection v35](camp-open-projection-v35.md#队员回复的执行入口)。

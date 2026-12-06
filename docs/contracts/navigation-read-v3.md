---
document_type: contract
contract: navigation-read
status: accepted
version: v3
last_updated: 2026-12-06
---

# Navigation Read v3

继承 [v2](navigation-read-v2.md) 的读取范围、事务水位、排序、置顶核对与分页。线上 `schemaVersion` 仍为 4。

分组窗口、分页、分组计数和项目汇总只包含未归档的 Active 普通会话。有本客户端 presence 的 Pending 草稿仍可由 `navigation.threads`（`navigation.camps`）按 ID 读取，其他客户端沿用各自原有的可见性。分组之外补入已打开的会话、渲染置顶行时，同样只显示 Active 行。

打开草稿不会选中会话行、自动展开或滚动侧栏。项目行和收起的分区沿用当前项目的高亮规则。新保存的会话恢复位置只记录 Active 会话。升级前已保存的草稿位置按原 Thread ID 恢复。名称和消息查找见 [Navigation Search v2](navigation-search-v2.md)。

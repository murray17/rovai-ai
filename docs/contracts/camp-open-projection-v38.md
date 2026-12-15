---
document_type: protocol-contract
contract: camp-open-projection-v38
status: accepted
version: 38
source_version: v1.72
last_updated: 2026-12-15
---

# Camp Open Projection v38

继承 [v37](camp-open-projection-v37.md)。更新 [v26 的用户消息目录](camp-open-projection-v26.md)与首条直接回复的摘要生成规则。

结构化正文为空或只有空白时，按引用顺序将所有非空 [`userNote`](message-quotes-v3.md) 用一个空格连接，跳过未批注的段落。没有批注时依次取附件名、引用选文、统一占位。选定文本后调用 `navigation_summary` 归一化空白，合计最多 240 个 Unicode 标量，超长时以 `…` 收尾。

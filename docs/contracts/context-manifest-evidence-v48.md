---
document_type: protocol-contract
contract: context-manifest-evidence-v48
status: accepted
version: 48
source_version: v1.72
last_updated: 2026-12-11
---

# ContextManifest Evidence v48

继承 [v47](context-manifest-evidence-v47.md)。

新公开批次首次领取与新的 Steer 输入使用 Formatter / Manifest 50、Run Facts 17、Delivery Profile 15。普通公开消息沿用原投影。跨会话消息加入 `fromThread: {id, title}`，在领取或首次物化时冻结当时的标题。非批次仍用 Formatter / Manifest 47，历史冻结的 48、49 输入按原版本重放。公开历史窗口和省略计数在目标会话保留同一 Agent 从其他会话发来的消息。

Migration 245 将 Projection Schema 194 升到 195，在原事务中准入新版本并给消息增加可空的来源 ID。历史消息及已冻结输入保留原值。

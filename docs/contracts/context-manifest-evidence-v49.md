---
document_type: protocol-contract
contract: context-manifest-evidence-v49
status: accepted
version: 49
source_version: v1.72
last_updated: 2026-12-14
---

# ContextManifest Evidence v49

继承 [v48](context-manifest-evidence-v48.md)。

新公开批次与首次物化的 Steer 使用 Formatter / Manifest 52、Run Facts 17、Profile 15。新非批次输入使用 51、16、16。变化限于[群成员作者](message-senders-v2.md)。选择、预算、摘要和证据边界不变，新增字段计入真实字节数。

Migration 246 将 Projection Schema 195 升为 196，保留旧版配对、旧公开 50 的领取及旧非批次 47 的恢复。已领取批次仍按原版物化，已存输入与回执沿用原字节。Bootstrap、Charter 和原生 Session 兼容输入保持。

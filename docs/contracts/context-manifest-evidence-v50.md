---
document_type: protocol-contract
contract: context-manifest-evidence-v50
status: accepted
version: 50
source_version: v1.72
last_updated: 2026-12-16
---

# ContextManifest Evidence v50

继承 [v49](context-manifest-evidence-v49.md)。

新公开批次与首次物化的 Steer 使用 Formatter / Manifest 53、Run Facts 17、Profile 15。新非批次输入使用 54、16、16。变化限于[群成员作者](message-senders-v2.md)。选择、预算、摘要和证据边界不变，新增字段计入真实字节数。

Migration 247 将 Projection Schema 196 升为 197，保留所有旧版配对，包括公开批次 51 和非批次 52 的选文批注。已领取批次仍按原版物化，已存输入与回执沿用原字节。Bootstrap、Charter 和原生 Session 兼容输入保持。

---
document_type: protocol-contract
contract: camp-message-send-v35
status: accepted
version: 35
source_version: v1.72
last_updated: 2026-12-15
---

# Camp Message Send v35

继承 [v34](camp-message-send-v34.md)。公开发送、一对一排队及插话按 [Message Quotes v3](message-quotes-v3.md) 校验选文。正文为空但有批注时可发送。只有选文时拒绝发送。带选文和附件却没有正文或批注时返回 `quote.question_required`。

发布、编辑、待发送输入恢复与分叉使用有序快照，按段保留批注。仅投递时生成[当轮请求行](context-manifest-evidence-v49.md)，消息正文保存用户填写的原值。

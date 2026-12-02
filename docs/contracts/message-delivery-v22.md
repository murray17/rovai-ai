---
document_type: protocol-contract
contract: message-delivery-v22
authority: public-message-delivery-route-reconciliation
status: accepted
version: 22
source_version: v1.72
last_updated: 2026-12-01
---

# Message Delivery v22

继承 [v21](message-delivery-v21.md)。User 可继续绑定发布时固定的 Run 与 epoch。队员的显式目标在同一 Thread 的发布事务中解析，按 [Send v32](camp-message-send-v32.md) 逐人绑定。运行中或等待中的 batch Run 使用当前 epoch，未启动的 queued Run 使用当前 epoch 加一。初始输入被接受后才可提交补充输入。缺少合格目标时保留同一条 waiting Delivery。

两种作者共用投递顺序、一次性 Manifest、原生回执与执行窗口记录。正常结束时仍未提交或明确拒收的输入退回普通队列，取消和失败随该 Run 结算，提交结果未知时保留证据并停止自动重发。人工核对继续只接受既有资格的 User 插话。迁移 240 仅放开当前 v45 Manifest 的 Steer 作者分支。

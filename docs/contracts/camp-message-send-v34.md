---
document_type: protocol-contract
contract: camp-message-send-v34
authority: public-thread-message-send
status: accepted
version: 34
source_version: v1.72
last_updated: 2026-12-11
---

# Camp Message Send v34

继承 [v33](camp-message-send-v33.md)。

队员可用 `rovai send --thread-id <id>` 异步发布到另一个公开会话。作者 Run 在来源会话鉴权，寻址、附件、用户提醒及投递在目标会话处理。消息只写入目标会话，保存 `origin_camp_id` 和 `source_agent_run_id`，`agent_run_id` 与回复父消息为空。来源和目标相同时沿用普通发送，包括插话与自身目标校验。

跨会话发送沿用会话内的参数规则。`--steer` 按显式收件人在目标会话中选择可接受插话的 Run，允许同一身份。任一端绑定渠道时拒绝跨会话发送。已归档、待激活、正在删除或不存在的目标沿用既有错误。可加入的显式收件人在发布事务内加入。完整寻址拒绝会回滚成员、会话升级和排队输入的发布。首发回执保存在来源会话，重放返回同一消息 ID 与首次实际加入的名单。单条消息删除沿用已有回执擦除规则。

本会话的最终文字去重、缺发送恢复与定时任务结算只读取本会话的公开消息。共享 ACP 终态沿用来源 Run 和 epoch 的已接受发布回执判断副作用。

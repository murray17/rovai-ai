---
document_type: protocol-contract
contract: camp-message-send-v36
status: accepted
version: 36
source_version: v1.72
last_updated: 2026-12-20
---

# Camp Message Send v36

继承 [v35](camp-message-send-v35.md)。

## 本地用户消息寻址

`member_mention` 新增可选的 `mentionOnly?: true`，与 [Member Atom](camp-composer-draft-v29.md) 双向保留。未设置时省略字段。旧正文的序列化与摘要不变，带标记的正文按实际结构计算摘要。

Core 校验所有提及的队员，包括只提到的人。不可用时仍拒绝 `mention_target_unavailable`。发送和原地编辑按以下顺序寻址。

1. 有 `all_members_mention` 时按原广播范围投递，忽略标记。
2. 没有成员提及时沿用默认寻址。
3. 其余情况按队员首次出现的顺序去重，至少有一处未标记提及的队员进入显式收件人名单。全部标记时拒绝 `camp_message.empty_explicit_address`。拒绝结果可按原命令重放，不产生消息、投递或运行。

只为实际接收者生成投递和插话目标。被提到的队员仍参与显示名解析、纯文本呈现、会话命名与自动邀请。消息仍在公开历史里可读。队员发送、渠道入站、回执格式及模型上下文规则不变。

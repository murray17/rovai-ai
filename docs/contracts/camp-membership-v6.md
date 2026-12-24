---
document_type: protocol-contract
contract: camp-membership-v6
status: accepted
version: 6
source_version: v1.72
last_updated: 2026-12-23
---

# Camp Membership v6

继承 [v5](camp-membership-v5.md)。本次只调整桌面与 Web 已激活公开会话的 Composer 行为，替换 [v3](camp-membership-v3.md) 对失效的自动接收者要求显式修复的规定。

- 正文提及决定邀请名单，取消接收仍加入会话。删除同一人的最后一个成员提及才取消对他的邀请。已在队的成员不重复邀请。
- 选择接收者和失效时的回退见[草稿 v31](camp-composer-draft-v31.md)。点击发送后若需额外邀请，先保留草稿，待名单更新后由用户再次提交。
- 继续按成员代次逐人加入，全部成功后再发消息。部分成功或后续发送失败保留已加入的成员和输入。加入本身不启动执行。
- 无人可接收时保留草稿和邀请或管理入口。名册恢复后仍由用户发送。Core 对明确提及的资格校验、一对一升级和排队输入处理沿用原规则。

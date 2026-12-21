---
document_type: protocol-contract
contract: feishu-channel-v18
status: accepted
version: 18
source_version: v1.72
last_updated: 2026-12-21
---

# Feishu Channel v18

继承 [v17](feishu-channel-v17.md)。

## 允许群成员使用队员

飞书和 Lark 的 Core 快照向 Host 提供布尔字段 `groupGuestsEnabled`，默认关闭。Main 仅在值为 `true` 时允许群成员进入下述流程。字段缺失或关闭时，Main 在读取群资料前停止，Core 独立拒绝非 Owner 入站和旧申请卡回调。Owner 收发不受影响。

私聊继续只接受 Owner。Owner 绑定项目或快速对话后，同租户成员在普通群或已绑定话题显式 @ 已发布队员 Bot，才可以申请。授权、申请、冷却都按 provider、冻结的事件租户、群、Principal 共享。授权持续到移除，跨话题、换绑和后续新增的绑定有效。群成员不能控制项目选择、执行卡、最近输出、Pi 问答或审批。钉钉规则保持。

Main 排除回声、未知 Bot、群内控制命令、普通群 thread、不完整话题及身份冲突。只有明确判为 non_owner，且同一租户、群和话题存在活动绑定时，群成员才进入观察。Core 从请求名认定 Host，复查绑定、删除、归档、发卡 App 的 Owner 身份以及发送者的 `union_id` 和 `open_id`。任何一项缺失都停止。在计算摘要前以 provider、tenant_key、union_id 找到唯一的内部 Principal。每个 App 分别保存 open_id，冲突停止。普通入站不覆盖姓名。

名单过滤和聚合完成后，已授权消息进入原准入队列。未授权时按[存储合同](channel-storage-v4.md)处理，暂存不生成 ThreadMessage、队员投递、Run 或附件下载。已拒绝且仍在冷却时静默丢弃。发卡优先选收到原消息的 acknowledgement App，否则取首个实际收件的目标 Bot。普通群直接发，话题群留在建申请的话题。另一话题追加不换卡。

## 可信卡片

Main 按发卡 App 的 open_id 在卡上提及双方。若 Owner 只有摘要，读取该 App 的 creator_id，校验与冻结摘要一致。取名按 [Host 合同](channel-host-maintenance-v7.md)。`deliveries.settle` 对本类卡携带 `guestCard`，包含 requestId、appId、attemptCount 和可选 displayName。只接受匹配的 Host、租约、发送尝试及申请。成功 send 需提供平台消息 ID。只在当前未失效的 send 结算时更新姓名。

`channels.feishu.guestRequest.resolve` 使用 Host 身份。按钮只带 kind、requestId、nonce、expectedVersion 和 action（approve 或 deny）。Host 从受信事件读取 cardMessageId、operatorOpenId 和可选 operatorUnionId，appId 来自本连接。Core 核对原卡发送记录、发卡 App、Owner 和申请版本。非 Owner 只收到私有「无权限」。结算前点击可稍后重试。Owner 重复点击已允许、已拒绝或已移除申请的原卡时返回 `channel.guest.processed`，仅提示「申请已处理」。

只有 pending 可允许或拒绝。允许逐条提升后清空并撤回原卡，拒绝清空并原位更新。已失效的原卡被 Owner 点击后才原位改为只读。旧卡不能影响后来申请或改写拒绝时间。终态卡更新失败不回滚决定。界面见[渠道卡片](../ui/components/channel-cards.md#群成员申请)。

## 回复

`mentionPrincipal` 仍只表示正文提及 Owner。所有队员回复均从发送 App 所属账号取 Owner 的 open_id，包括直接从绑定发出的群回复。缺少映射只显示文字 `@Owner`。未显式提醒时不增加 Owner 通知。直接输入含群成员的 Run 在发信时另加 `guestRecipients`，按首次出现的 Principal 去重。每项有 displayName 及可空 openId，后者只用回复 App 的映射。依次显示队员、显式提醒的 Owner、提问成员。缺映射则转义显示姓名。下游转派不继承，旧投递按冻结内容重放。

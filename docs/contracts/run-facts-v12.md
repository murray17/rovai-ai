---
document_type: protocol-contract
contract: run-facts-v12
status: accepted
version: 12
source_version: v1.72
last_updated: 2026-12-07
---

# Run Facts v12

继承 [Run Facts v11](run-facts-v11.md) 的历史提示选择与冻结规则。公开 batch 和 Steer 使用内部
Facts schema **17**。非 batch 使用 **16**。配对见 [ContextManifest Evidence v46](context-manifest-evidence-v46.md)。

| 输入 | `RUN_FACTS` |
| --- | --- |
| 公开初始输入和 Steer | 必有 `historyHint`。Mission、Session continuity 和 external effect 按各自条件出现。 |
| 非 batch | Mission、Task、Session continuity、external effect、Gather 和 Delegation 按各自条件出现。fact 引用列表为空时省略整段。 |

公开普通输入与 Steer 通过同一写入路径登记 `historyHint` 和 `history_hint` 引用。普通输入的编辑后缀
随实际入选消息冻结。Steer 使用基础提示。

`attachmentOutputRoot` 和 `attachment_output_root` 引用仅保留在历史格式。Core 继续使用
`attachments/<threadId>/` 保存粘贴文本与渠道入站附件。Runtime 目录授权、Codex Host 兼容摘要
和会话删除清理沿用[附件架构](../architecture/camp-published-attachment-view.md#默认输出与-runtime)。
R5 的前后对照与验证见[变更说明](../versions/v1.72/model-context-change-per-run-context-dedup.md)。

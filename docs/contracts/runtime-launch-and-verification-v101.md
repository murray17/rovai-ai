---
document_type: contract
name: Runtime Launch and Verification
version: v101
status: accepted
source_version: v1.72
last_updated: 2026-12-10
---

# Runtime Launch and Verification v101

继承 [v100](runtime-launch-and-verification-v100.md)。

## Copilot 原生 Prompt 错误

GitHub Copilot CLI 的 ACP 客户端订阅 `github.com/copilot/sessionEvent` 的 `session.error` 通知。Host 在 Prompt 进行中将通知转发给所属 Run。通知本身不能证明输入已受理。Session 空闲或 Prompt 已结束时，Host 将通知作为会话元数据丢弃。

Core 只记录当前 Prompt 主代理最后一条有效错误。错误帧须通过现有根输出检查，且 `data.message` 须为去空白后非空的字符串。Host 对完整 message 脱敏后再记录。子代理错误和无效通知均保留此前的记录。

原有 Prompt RPC 错误优先。Copilot 正常返回 `stopReason=end_turn` 时，若主代理最终正文以 `Error: {message}` 结尾，Core 将这次 Run 按 Prompt 错误结算。比较使用脱敏后的完整 message，忽略 message 两端和正文末尾的空白。正文沿用当前 Prompt 的助手文本收集器，同一回显可跨多个片段，回显前也可有其他文字。缺少匹配的原生错误或回显时，沿用原终态。

失败沿用现有分类与结算。内部诊断使用 Host 已脱敏的完整 message，公开失败视图 `RuntimeFailureView.detail` 经过既有公开清洗与长度限制。模型不可用对应 `runtime_model_unavailable`。本次 Prompt 已受理，原 Run 不具备手动重放或网络恢复资格。失败结算跳过公屏补发和单聊最终正文写入，此前显式发送的消息保留。

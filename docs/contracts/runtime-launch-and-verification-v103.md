---
document_type: contract
name: Runtime Launch and Verification
version: v103
status: accepted
source_version: v1.72
last_updated: 2026-12-13
---

# Runtime Launch and Verification v103

继承 [v102](runtime-launch-and-verification-v102.md)。

## Codex 会话被占用

Codex 恢复已绑定会话时，若 `thread/resume` 的错误链包含 `already has an active writer`，本次 Run 在发送输入前失败。公开失败码为 `native_session_in_use`，来源为 `runtime`，阶段为 `execution`，`retryable=true`。固定摘要提示用户退出占用会话的程序后点击「重试」。`detail` 为空，原生错误仅供内部诊断。

占用沿用[临时锁的恢复规则](runtime-launch-and-verification-v60.md#adapter-结论与一次降级)。恢复失败归为 `ambiguous`，保留原绑定，不新建替代会话，不轮询或自动重试。用户点击「重试」时沿用[原输入重投资格和会话选择](agent-run-continuation-v5.md)。

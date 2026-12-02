---
document_type: implementation-record
version: v1.72
status: implemented
revision: 3
last_updated: 2026-12-02
---

# Claude Code 审批回复回显修复 R3

## 故障与恢复

2026-12-02 10:14:08 和 10:54:51 UTC，Claude Code 2.1.331 的两个 Run 均在用户点击「允许一次」后报
`Claude Code returned an unknown control response ID`。两次审批分别等待约 61 秒和 7 秒，批准到 Run
失败仅隔 171 毫秒和 123 毫秒。两次执行发生在同一会话，用户在另一会话中报告了第一次失败。

两条 Action 的状态均为 `unknown`，错误为 `runtime_lost_after_dispatch`。宿主已投递批准决定，
工具的实际结果缺失。遇到这类历史 Run，先核对文件、目标系统或其他可观察效果，再决定是否重新发起。
已失败的 Run 保留 `retryable: false`。[权限结果结算](../../contracts/runtime-launch-and-verification-v45.md#claude-code-权限请求)

## 根因与修复

2026-09-30，`7f14abaea` 接入原生 stdio 审批，适配器只接受与 `initialize` 匹配的响应 ID。
10-14，`040980b71` 为 Steer 开启 `--replay-user-messages`，10-15 随 PR #765 进入主线，首个包含它的标签为
`v0.4.11`。该参数让 CLI 将 stdin 收到的用户消息回显到 stdout，Rovai 用原消息 UUID 确认本轮追加输入。
当时的 Claude Code 2.1.287 和本次的 2.1.331 也会回显宿主对 `can_use_tool` 的成功控制响应。
旧路由把回显的权限请求 ID 当成协议错误，stdout 读取随即终止。[Steer 回执](../../contracts/message-delivery-v14.md)

`ClaudeControl::route` 只处理本进程仍在等待的 `initialize` 回复。ID 匹配时立即校验握手结果和权限模式。
其他 `control_response` 一律忽略，包括缺少 `response`、缺少或无效的 `request_id`、未知 ID 和初始化结算后的重复回复。
忽略的帧不改变初始化状态。若一直收不到匹配回复，初始化会在 60 秒后超时。
审批仍按原始请求投递，工具效果由对应的 `tool_result` 结算。[控制路由](../../../crates/rovai-core/src/claude_control.rs)

## 验证

扩展既有 stdout 用例，读取写入 stdin 的两条真实回复，将用户批准与问卷自动拒绝逐行回送到模拟 stdout。
用例在关闭模拟 stdout 后先取 reader 结果，再等待 writer。旧路由在首条回显报出原错误；
修复后验证后续文本 `Continuation`、末次 `result=last` 和 `output_tokens=2`。控制路由用例验证无归属或缺少请求 ID 的回复被忽略，
初始化成功或失败后的重复回复也被忽略，已结算的状态保持原值。[回归测试](../../../crates/rovai-core/src/claude.rs)

```bash
cargo test -p rovai-core --lib --features extended-tests native_permissions_do_not_block_stdout_or_replace_the_last_result
cargo test -p rovai-core --lib incompatible_initialization_and_missing_tool_identity_never_admit_permission
```

macOS 隔离 Desktop 验收使用 Claude Code 2.1.331、`acceptEdits` 和本机回环模型夹具。
夹具指定同一条 Bash 命令，实际 CLI 发起权限请求，Desktop 点击原生选项，命令向临时 Thread 发布唯一标记。
四次 Run 在同一原生会话成功收尾。[验收入口](../../../scripts/accept-claude-permission.mjs)

| 操作 | 该 Run 的结果 |
| --- | --- |
| 允许一次 | Action 成功，Core 发送回执与标记消息匹配 |
| 拒绝 | Action 为 `not_executed`，发送回执与标记消息均为零 |
| 允许并记住 | Action 成功，标记已发布，所选规则写入隔离项目 |
| 再执行相同命令 | 新增审批数为零，Core 发送回执与新发布的标记消息匹配 |

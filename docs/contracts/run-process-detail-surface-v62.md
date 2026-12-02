---
document_type: protocol-contract
contract: run-process-detail-surface-v62
authority: conversation-run-presence-surface
status: accepted
version: 62
source_version: v1.72
last_updated: 2026-12-02
---

# Run Process Detail Surface v62

继承 [v61](run-process-detail-surface-v61.md) 的会话状态、排队、执行行和审批规则。

## Shell 原生用途说明

普通 Shell 工具调用的 `runtime.action` 可带 `toolDescription`。Claude Code 从完整 Bash 输入读取。
ACP 从配对补全后的普通工具通知读取执行类别、非空 `command` 和字符串 `description`。
Kiro 的输入缺少有效 `description` 时，读取同一通知的 `rawInput.__tool_use_purpose`。
仍缺类别时，可沿用同一调用此前记录的类别。DeepSeek 的 Bash 与 PowerShell 复用已有分类。
说明折为单行，清理控制字符，最多保留 200 个 Unicode 标量。执行证据按同一调用合并最新非空值。
格式 4 预览先保存命令，放不下整句说明时省略说明。

桌面与登录后的 Host Web 的工具行、活动组头、会话执行行和世界地图优先显示同一调用的说明，缺值则沿用
命令及既有标题回退。内置操作及关联步骤、阅读摘要、文件操作和 Diff 行使用各自标题。
工具行悬停显示命令预览，展开读取完整命令和已保存的输出。组头悬停显示组头文字。
会话执行行的说明用正文字体，命令和阅读摘要用代码字体。地图将说明作为纯文本限长显示。

审批区使用原始请求。LAN 只读执行台快照和 SSE、飞书实时卡和纯文本时间线沿用现有命令投影。
实施依据和兼容边界见 [R7](../versions/v1.72/tool-call-description-proposal.md) 与 [D98](../versions/v1.72/decisions.md#v1-72-d98)。

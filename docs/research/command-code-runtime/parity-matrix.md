---
document_type: runtime-research
runtime: command-code-cli
authority: research-evidence-only
status: historical-design-input
observed_version: 1.64.0, 1.65.2, 1.66.0
observed_platform: macos-arm64
last_updated: 2026-12-01
---

# Command Code headless 的原生能力与证据

这些 macOS arm64 测试使用每轮退出的 headless CLI。1.64.0 使用合成夹具，1.65.2 使用真实 BYOK，1.66.0 加入 Core 内部传输。生产 ACP 的版本、平台、权限与后续实测见[专题入口](README.md)。

| 问题 | 测试条件及结果 |
| --- | --- |
| 认证和显式模型 | 1.64.0 的 `--list-models` 可列出隔离配置的 BYOK，未登录的 headless 进程仍以代码 3 退出。1.65.2 的 `/v1/models` 没列出 `gpt-6-sol`，显式选择它后真实生成成功。[实测报告](real-byok-smoke-2026-09-25.md) |
| Warm、冷恢复与压缩 | 1.65.2 以完整 UUID 启动新进程，复述了前轮标记。同一原生 Session 手动压缩后，另启 CLI 也保留标记。测试没有经过 Core 重启、App Camp 或 Bootstrap 补发。[真实 BYOK Smoke](real-byok-smoke-2026-09-25.md) |
| 输入投递 | 1.64.0 的 fixture 观察到首次请求把 Bootstrap 与本轮内容发在普通 user 层，精确恢复时只发新内容。该探索对应[已确认的 revision 3](prompt-guidance-proposal.md)与[版本中保存的 revision 4](../../versions/v1.72/model-context-change-command-code.md)。 |
| MCP、Skills、权限 | 1.64.0 的两个隔离 Home 共享工作目录。一个 Home 可发现[私有 stdio MCP 夹具](fixtures/mcp_probe_server.py)并在 yolo 下调用，另一个看不到该工具。`dont-ask` 拒绝调用且服务无请求。1.65.2 真实 BYOK 关闭了 Skills；`dont-ask` 可读，写与命令均无副作用，`--yolo` 能完成二者。[首轮矩阵](https://github.com/murray17/rovai-ai/blob/88cf8516b5e2e57efedb70b0623eaf49942db0ee/docs/research/command-code-runtime/parity-matrix.md) · [真实权限对照](real-byok-smoke-2026-09-25.md) |
| 工具和命令 | 工具 ID 可关联开始与结束。1.65.2 原生非零退出仍报 `tool_completed` 及顶层成功；成功命令输出也能以 `Exit code: 7` 开头。1.66.0 对照另证实，单设 `--permission-mode yolo` 仍会阻挡写入。[命令反例](real-byok-smoke-2026-09-25.md) · [文件与窗口](../runtime-monitoring/command-cline-files-context-2026-10-04.md) |
| 文件变化与 Diff | 1.66.0 真实执行 read/edit/read，保持原 UUID。可归属的单次替换能报告改动片段；因原生允许模糊匹配，不能据此还原整份文件。该轮没有生成 Command Code 的 App 文件卡。[Diff 对照](../runtime-monitoring/command-cline-parity-2026-10-05.md) |
| 用量与 Context | 1.65.2 原生结果有四个 token 字段，未验证归属。1.66.0 经过内部传输恢复后，五次调用输入 69,309、输出 399、cache read 39,680、cache write 0，与原生结果一致；末次 Context used 14,721，窗口、比例和费用仍未知。[数值验收](../runtime-monitoring/command-cline-verification-2026-10-04.md) |

1.64.0 的产品 Binding、Camp 内发送、取消、审批、故障恢复和逐平台资格没有在该路径闭合。后来官方 ACP 1.74.1 的[独立十四轴矩阵](../runtime-monitoring/command-cline-checklist-2026-10-05.md)记录了当时仍失败的模型选择与 MCP 调用，1.88.0 的 [Linux 验收](linux-acceptance-2026-10-25.md)另行验证。

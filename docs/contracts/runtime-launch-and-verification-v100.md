---
document_type: contract
name: Runtime Launch and Verification
version: v100
status: accepted
source_version: v1.72
last_updated: 2026-11-30
---

# Runtime Launch and Verification v100

继承 [v99](runtime-launch-and-verification-v99.md)。

## Codex 正式运行与完整健康检查

普通 `codex-cli` AgentRun 新建或恢复原生 Thread 时省略 `account/read` 账号预查。
Codex 在原生执行中处理认证和工作区路由。

完整健康检查通过 `account/read(refreshToken: false)` 确认已有账号或原生提供商明确免于 OpenAI 认证。

---
document_type: contract
name: Runtime Launch and Verification
version: v100
status: accepted
source_version: v1.72
last_updated: 2026-11-29
---

# Runtime Launch and Verification v100

继承 [v99](runtime-launch-and-verification-v99.md)。

## TRAE 显式选模

当 `session/set_model` 返回结构化 ACP 错误码 `-32601` 时，Core 在同一 Session
调用一次 `session/set_config_option`，以 `model` 为 `configId`，原样传递已保存的模型 ID。
成功后继续应用用户显式选项。

回退前，Core 从本轮和 Host 缓存的快照删除 `models.currentModelId`，将 `configOptions` 置为
`null`。回包提供 `configOptions` 时采用原生回报。缺少选模后的原生模型证据时，上下文用量留空。

首选方法的其他错误和回退方法的错误均保留原生详情，沿 `runtime_launch_failed` 返回，
本轮停止在 `session/prompt` 之前。

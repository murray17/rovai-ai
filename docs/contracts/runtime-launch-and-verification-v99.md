---
document_type: contract
name: Runtime Launch and Verification
version: v99
status: accepted
source_version: v1.72
last_updated: 2026-11-29
---

# Runtime Launch and Verification v99

继承 [v98](runtime-launch-and-verification-v98.md)。

## TRAE 显式选模

对 `trae-cn-cli` 的显式模型选择，Core 在每轮准备 Session 时调用
`session/set_model`，将已保存的模型 ID 原样传给原生 Runtime。
新建、同 Host 复用和跨进程恢复均适用。原生 Runtime 解释组合 ID 中的模型与档位。

当 `session/set_model` 返回结构化 ACP 错误码 `-32601` 时，Core 在同一 Session
调用一次 `session/set_config_option`，以 `model` 为 `configId`，原样传递已保存的模型 ID。
随后按现有顺序通过 `session/set_config_option` 应用用户显式选项。
`runtime_default` 直接沿用原生 Session 选择。

首选方法成功后或发起回退前，Core 删除当前 Run 与 Host 缓存快照中的 `models.currentModelId`，
将 `configOptions` 置为 `null`。回退及后续选项的回包可填入原生 `configOptions`。
缺少选模后的原生模型证据时，本轮的上下文已用量与窗口留空。
输入、输出及总 Token 用量仍读取原生日志。
消息端的模型标签继续使用 Run 冻结的显式选择。

首选方法的其他错误和回退方法的错误均保留原生详情，沿 `runtime_launch_failed` 返回。
本轮停止在 `session/prompt` 之前，用户可修正配置后继续原会话。

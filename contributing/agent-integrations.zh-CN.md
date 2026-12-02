# 参与智能体 Runtime 接入

[English](agent-integrations.md) · [智能体接入指南](https://rovai.dev/zh/docs/agent-setup.html)

新增或修改 Adapter 前，先核对该 Runtime 普通运行的最低版本、执行协议、单项能力门槛和开放平台。[Runtime 兼容表](../docs/runtime-compatibility.md#runtime-compatibility-matrix) · [平台准入表](../docs/runtime-compatibility.md#platform-admission)

1. 在 [Core Registry](../crates/rovai-core/src/agent_runtime_adapter.rs) 找到 Adapter 及其平台策略。从 [Runtime 架构导航](../docs/architecture/runtime-catalog-boundaries.md) 查对应的宿主和产品规则。
2. 按[接入清单](../docs/development/runtime-integration-checklist.md)对照原生协议和既有 Adapter，记录认证、模型选择、权限、会话恢复和清理的实测结果。
3. 按[真实 Runtime 验证流程](../docs/development/testing.md#真实-runtime-smoke)在目标平台上验证。支持范围有变时，更新兼容表并链接对应版本的验收证据。

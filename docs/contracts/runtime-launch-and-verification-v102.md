---
document_type: contract
name: Runtime Launch and Verification
version: v102
status: accepted
source_version: v1.72
last_updated: 2026-12-10
---

# Runtime Launch and Verification v102

继承 [v101](runtime-launch-and-verification-v101.md)。

## 原生后台完成规则

各 Adapter 的普通会话和 Single Chat 在 `SESSION_CHARTER` 的用户指令行之后各包含一次以下完整规则行。

```text
- Do not background required finite commands or native subagents. If a tool backgrounds them, collect results and complete authorized follow-up before your final response. Do not assume background completion will resume your work.
```

Copilot 紧接着发送原有的服务生命周期规则。平台同伴等待、临时服务关闭和跨轮服务分离各自沿用原有约定。

此条款替代 [v70](runtime-launch-and-verification-v70.md#完成规则) 对其他 Runtime 章程原字节的限制、[v80](runtime-launch-and-verification-v80.md#原生后台子代理) 对 Kilo 追加 Charter 的限制，以及 [Single Chat v9](single-chat-v9.md) 对专用 Charter 原字节的限制。原生后台开关、Kilo 的工具 schema 和 Host 回收沿用各自合同。

Session Charter 修订号为 29，Binding 兼容修订号为 16。已冻结的请求按原字节恢复。新 Run 使用本轮 Bootstrap，各 Adapter 按现有投递方式发送。完整引导参与预留的公开批次按实际字节选取消息。[Bootstrap 版本轴](native-session-bootstrap-v6.md#版本轴) · [存量会话的生效时机](../versions/v1.72/model-context-change-background-rule-all-adapters.md#生效时机)

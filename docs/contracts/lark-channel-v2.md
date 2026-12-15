---
document_type: protocol-contract
contract: lark-channel-v2
status: accepted
version: 2
source_version: v1.72
last_updated: 2026-12-14
---

# Lark Channel v2

继承 [v1](lark-channel-v1.md)。

在 Lark 自己的 App、租户、身份和原有能力资格边界中继承 [Feishu Channel v18](feishu-channel-v18.md) 的群申请、授权、提问人和回调规则。独立方法 `channels.lark.guestRequest.resolve` 使用 lark-channel-host。飞书 Host、App 映射、授权或点击不能在此使用。拒绝和移除也不跨 provider。

共享[存储](channel-storage-v4.md)和[名单](channel-host-maintenance-v7.md)的结构与时序。真实租户证据按 [v1 §8](lark-channel-v1.md#8-能力-gate) 单列，飞书测试不能替代。

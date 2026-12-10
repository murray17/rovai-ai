---
document_type: model-context-change
version: v1.72
change_id: antigravity-acp-first-payload
revision: 2
confirmation_status: confirmed
confirmed_revision: 2
confirmed_by: User (Thread sequence 18, message 948de7e3-66a3-4236-9f70-905d949b0d2e)
confirmed_at: 2026-12-09
authority: confirmed-model-input-change-statement
implementation_status: implemented
last_updated: 2026-12-09
---

# Antigravity ACP 输入载体和工具暴露

## 变更前

Rovai 为 AGY 准备标准 FirstPayload 的冻结正文 X。按会话的既有受理水位，用完整 Bootstrap B 和本轮 Dynamic Context P 组装 X。首次投递是 B 加两个换行后接 P，普通续聊是现行共享续聊正文。

print runner 将 X 交给原生 --print 参数，或作为 print stream-json 的 user 文本。投递证据由旧 runner 的本轮启动和输入接受事件提供。外部 MCP 对 AGY 标为 Unsupported，Rovai 分配的 MCP 工具不会进入原生 Session。

## 变更后

首次、普通续聊及精确冷恢复均使用同一个共享 formatter 产生 X。ACP 序列化为 session/prompt 的 { "sessionId": "<精确原生 ID>", "prompt": [{"type":"text","text":"<X 原文>"}] }，按共享 request 与 Run/epoch 关联的受理证据推进水位。Bootstrap、Dynamic Context 和 Manifest 的字节摘要仍指向共享 formatter 的产物。macOS arm64 1.5.27 的 Steer 追加同 Session 的一个文本块，文本采用现行 Steer 送入内容。双方原生终态汇合后才结算 Run。

已启用、已分配且准入的外部 MCP 按现有 PreparedMcpProjection 冻结。Manifest 保存现有 mcpExposure 结构，ACP Session 创建、恢复和旧会话迁移的 mcpServers 使用该投影，同名时原生调用使用 Rovai 分配的定义。工具说明和返回值由原生 ACP 工具上下文提供。

R1 的旧 print fork 失败会在发送业务输入前结束本轮。R2 在 fork 不可用、报错或未确认有效新 ID 时，对尚未开始投递的 Run 走共享单次新建。新 Binding 的首个 `session/prompt` 发送现有 FirstPayload 的 B 加两个换行再接 P，原生模型历史不随新建恢复。原有 Thread 消息和冻结输入证据继续保存。已投递或结果未知时仍按共享防重放门禁拒绝替换。

## 明确不变

继续使用当前 Bootstrap v6、Context Delivery Profile、ContextManifest、正文预算及受理水位。B 的段序仍是 SESSION_CHARTER、MEMBER_IDENTITY、可选 TEAM_GUIDANCE、ROVAI_PLATFORM_SKILLS 和可选 MEMORY_ENTRYPOINT。P 沿当前 Dynamic Context 的结构、选择和预算。当前 Compact detector 保持 Disabled。

升级后新 Run 冻结 ACP 协议和新 Host 兼容摘要。确认来自 print 的精确旧 ID 由原生 session/fork 拷贝历史，沿原 Rovai Binding 和已受理水位续聊。后续 Run 恢复迁移后得到的 ACP ID。历史输入和证据按已有记录读取，旧协议已受理或结果未知的正文遵守原冻结恢复规则。

## 二次确认

User 在 Thread sequence 3 提供 R1 和外部 MCP 取舍，在 sequence 6 授权按评审后的载体与共享 MCP 投影执行。User 在 sequence 18 确认 R2 的 fork 失败回退，以一次原生上下文断开换取后继可继续执行，并沿用共享防重放门禁。

## 验证

- 用独立 HOME、Core 数据、Skill 和 MCP 根运行官方 AGY 1.5.27 与本机受控 Provider。从实际模型请求检查首轮引导、普通续聊以及 Steer 文本。
- 用旧 Core 生成 print 历史，升级后从实际模型请求核对历史仍可见，并确认同一 Rovai Binding 与后继冷恢复。
- 核对新增和撤销 MCP 分配时两个实际工具端点收到的调用。验收边界见[实施记录](agy-acp-implementation.md)。

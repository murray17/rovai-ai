---
document_type: model-context-change
version: v1.72
change_id: antigravity-acp-first-payload
revision: 3
confirmation_status: confirmed
confirmed_revision: 3
confirmed_by: User (Windows AGY acceptance chat, explicit R3 confirmation)
confirmed_at: 2026-12-10
authority: confirmed-model-input-change-statement
implementation_status: implemented
last_updated: 2026-12-10
---

# Antigravity ACP 输入载体和工具暴露

## 变更前

Rovai 为 AGY 准备标准 FirstPayload 的冻结正文 X。按会话的既有受理水位，用完整 Bootstrap B 和本轮 Dynamic Context P 组装 X。首次投递是 B 加两个换行后接 P，普通续聊是现行共享续聊正文。

print runner 将 X 交给原生 --print 参数，或作为 print stream-json 的 user 文本。投递证据由旧 runner 的本轮启动和输入接受事件提供。外部 MCP 对 AGY 标为 Unsupported，Rovai 分配的 MCP 工具不会进入原生 Session。

R3 以已实施的 R2 为基线。AGY 普通会话的 `SESSION_CHARTER` 在 `- Follow current user instructions;` 开头的行之后直接进入下一行的 `rovai thread read` 指引。Single Chat Charter 在其用户指令行之后直接进入 `- Do not infer missing content;` 所在行。两处均未携带现有的原生后台完成规则。

## 变更后

首次、普通续聊及精确冷恢复均使用同一个共享 formatter 产生 X。ACP 序列化为 session/prompt 的 { "sessionId": "<精确原生 ID>", "prompt": [{"type":"text","text":"<X 原文>"}] }，按共享 request 与 Run/epoch 关联的受理证据推进水位。Bootstrap、Dynamic Context 和 Manifest 的字节摘要仍指向共享 formatter 的产物。macOS arm64 1.5.27 的 Steer 追加同 Session 的一个文本块，文本采用现行 Steer 送入内容。双方原生终态汇合后才结算 Run。

已启用、已分配且准入的外部 MCP 按现有 PreparedMcpProjection 冻结。Manifest 保存现有 mcpExposure 结构，ACP Session 创建、恢复和旧会话迁移的 mcpServers 使用该投影，同名时原生调用使用 Rovai 分配的定义。工具说明和返回值由原生 ACP 工具上下文提供。

R1 的旧 print fork 失败会在发送业务输入前结束本轮。R2 在 fork 不可用、报错或未确认有效新 ID 时，对尚未开始投递的 Run 走共享单次新建。新 Binding 的首个 `session/prompt` 发送现有 FirstPayload 的 B 加两个换行再接 P，原生模型历史不随新建恢复。原有 Thread 消息和冻结输入证据继续保存。已投递或结果未知时仍按共享防重放门禁拒绝替换。

R3 为 AGY 普通会话和 Single Chat 的 `SESSION_CHARTER` 在上述用户指令行后各插入一个换行及以下完整一行，沿用 `NATIVE_BACKGROUND_COMPLETION_RULE` 的原文。

```text
- Do not background required finite commands or native subagents. If a tool backgrounds them, collect results and complete authorized follow-up before your final response. Do not assume background completion will resume your work.
```

载体是完整 Bootstrap B 中的 `SESSION_CHARTER`。需要完整交付时，ACP `session/prompt.params.prompt[0].text` 仍承载 `B + "\n\n" + P`。该规则引导模型在结束回复前收齐所需工作，原生启动参数和取消行为由运行时分别控制。

## 明确不变

继续使用当前 Bootstrap v6、Context Delivery Profile、ContextManifest、正文预算及受理水位。B 的段序仍是 SESSION_CHARTER、MEMBER_IDENTITY、可选 TEAM_GUIDANCE、ROVAI_PLATFORM_SKILLS 和可选 MEMORY_ENTRYPOINT。P 沿当前 Dynamic Context 的结构、选择和预算。当前 Compact detector 保持 Disabled。

升级后新 Run 冻结 ACP 协议和新 Host 兼容摘要。确认来自 print 的精确旧 ID 由原生 session/fork 拷贝历史，沿原 Rovai Binding 和已受理水位续聊。后续 Run 恢复迁移后得到的 ACP ID。历史输入和证据按已有记录读取，旧协议已受理或结果未知的正文遵守原冻结恢复规则。

R3 沿用既有按 Adapter 选择 Charter 规则的入口、Bootstrap v6、formatter、profile 和 Manifest 版本。新冻结的 AGY Bootstrap 摘要反映实际新增字节。既有绑定、水位和已冻结输入沿原规则恢复，普通续聊不单独重发 Charter。无需数据迁移。

## 二次确认

User 在 Thread sequence 3 提供 R1 和外部 MCP 取舍，在 sequence 6 授权按评审后的载体与共享 MCP 投影执行。User 在 sequence 18 确认 R2 的 fork 失败回退，以一次原生上下文断开换取后继可继续执行，并沿用共享防重放门禁。

R2 于 2026-12-09 由用户确认（消息 `948de7e3-66a3-4236-9f70-905d949b0d2e`）。2026-12-10，用户在 Windows AGY 验收对话中收到 R3 完整前后对照后，回复「确认按 R3 实施」。

## 验证

- 用独立 HOME、Core 数据、Skill 和 MCP 根运行官方 AGY 1.5.27 与本机受控 Provider。从实际模型请求检查首轮引导、普通续聊以及 Steer 文本。
- 用旧 Core 生成 print 历史，升级后从实际模型请求核对历史仍可见，并确认同一 Rovai Binding 与后继冷恢复。
- 核对新增和撤销 MCP 分配时两个实际工具端点收到的调用。验收边界见[实施记录](agy-acp-implementation.md)。
- R3 扩展 `context::slow_tests::session_charter_publishes_one_cli_only_builtin_contract` 的现有 Adapter 矩阵。按完整正文检查普通会话和 Single Chat 的插入位置、出现次数，以及其他 Adapter 的既有规则。Windows smoke 另查受控 Provider 实收的首轮 Charter。

2026-12-10，Windows x64 执行 `cargo test -p rovai-core --lib --features slow-tests session_charter_publishes_one_cli_only_builtin_contract`，该现有测试通过。实跑 Core 的普通会话首轮请求中，受控 Provider 收到完整规则一次。

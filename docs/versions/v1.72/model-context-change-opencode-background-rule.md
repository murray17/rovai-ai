---
document_type: model-context-change
version: v1.72
change_id: opencode-background-rule
revision: 1
confirmation_status: confirmed
confirmed_revision: 1
confirmed_by: User (OpenCode background chat, explicit R1 confirmation)
confirmed_at: 2026-12-10T14:28:57Z
authority: confirmed-model-input-change-statement
implementation_status: implemented
last_updated: 2026-12-10
---

# OpenCode 原生后台完成规则 · Revision 1

OpenCode V2 的后台工作会在 Run 结束后被回收，见[实施提案](opencode-background-reap-proposal.md)。本次让 OpenCode 使用 Claude Code、CodeBuddy 和 Antigravity 已在使用的同一条规则，引导模型在结束回复前完成需要的工作。

## 变更前

OpenCode 普通会话的 `SESSION_CHARTER` 中，以 `- Follow current user instructions;` 开头的行之后，紧接着就是 `rovai thread read` 指引行。Single Chat Charter 的用户指令行之后，紧接着是以 `- Do not infer missing content;` 开头的行。两处均不含原生后台完成规则。

## 变更后

OpenCode 普通会话和 Single Chat 的 `SESSION_CHARTER` 中，在上述用户指令行之后各插入一个换行及以下完整一行。正文与 `NATIVE_BACKGROUND_COMPLETION_RULE` 逐字相同。

```text
- Do not background required finite commands or native subagents. If a tool backgrounds them, collect results and complete authorized follow-up before your final response. Do not assume background completion will resume your work.
```

正文 33 个英文词。连同换行和列表前缀，每份受影响的 Charter 增加 231 个 UTF-8 字节。规则载体是完整 Bootstrap B 中的 `SESSION_CHARTER`，由 `build_session_charter` 按 Adapter 选择，实现上只是把 `AdapterKind::OpencodeCli` 加入现有名单。

## 明确不变

- Bootstrap v6、formatter、Context Delivery Profile、ContextManifest 版本及 Dynamic Context 均不变。规则文字与其他 Adapter 共用，不新增 OpenCode 专属文字。
- 其他 Adapter 的 Charter 不变。Kilo 是独立 Adapter，不受影响。
- 新冻结的 OpenCode Bootstrap 摘要反映新增的字节。已有 Binding、受理水位和已冻结输入沿原规则恢复，普通续聊不单独重发 Charter。无需数据迁移。

## 二次确认

2026-12-10，User 看过本 Revision 1 的规则全文及配套的 Host 回收说明后回复「确认」，授权按 R1 实施。

## 验证

- 扩展 `context::slow_tests::session_charter_publishes_one_cli_only_builtin_contract` 的现有 Adapter 矩阵，按完整正文检查 OpenCode 普通会话和 Single Chat 中规则的插入位置和出现次数，并确认其他 Adapter 的规则不变。
- V2 smoke 从受控 Provider 实际收到的首轮请求中，核对完整规则只出现一次。

## 实施与验证记录

v1.72 已将 `AdapterKind::OpencodeCli` 加入既有规则名单。Bootstrap v6 及既有 Binding 继续使用，已有数据无需迁移。

2026-12-10，`cargo test -p rovai-core --lib --features slow-tests session_charter_publishes_one_cli_only_builtin_contract` 通过。矩阵逐字比较所有 Adapter 的普通会话与 Single Chat 正文，并覆盖渠道和 Mission 组合。macOS arm64 上 OpenCode 2.4.3 的受控 Provider 首轮业务请求中，完整规则恰好出现一次。[真实运行记录](opencode-background-reap-proposal.md#6-实施与验收)

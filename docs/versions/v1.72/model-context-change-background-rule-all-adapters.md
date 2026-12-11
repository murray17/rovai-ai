---
document_type: model-context-change
version: v1.72
change_id: background-rule-all-adapters
revision: 3
confirmation_status: confirmed
confirmed_revision: 3
confirmed_by: User
confirmed_at: 2026-12-10
implementation_status: implemented
review_baseline: b002935fa
last_updated: 2026-12-10
---

# 原生后台完成规则推广到全部 Adapter · Revision 3

取舍见 [D122](decisions.md#v1-72-d122)。基线中只有 Claude Code、CodeBuddy、OpenCode 和 Antigravity 的 Charter 带原生后台完成规则，来源见 [Native Background Policy](model-context-change-native-background-policy.md)、[AGY ACP](model-context-change-agy-acp.md) 和 [OpenCode 规则](model-context-change-opencode-background-rule.md)。本次把同一条规则加到其余 18 个 Adapter，规则文字不变。

## 背景

原生回合结束后，后台结果不能保证再次唤醒模型，所以本轮必需的结果要在收尾前收齐。本机已安装的 Qoder、TRAE、Grok Build、Cline、Kimi、Pi、Qwen 和 Codex 中，都找到了后台参数或「后台完成后会通知你」一类的原生文字。模型据此先结束回复，必需的结果就可能落不到本轮。

这类风险与已有四个 Adapter 相同。逐个实测确认的成本较高，而规则只有一行，所以一次覆盖全部 Adapter。各 Runtime 现有的原生后台开关不在本次范围内。

## 规则文字

与 `NATIVE_BACKGROUND_COMPLETION_RULE` 逐字相同：

```text
Do not background required finite commands or native subagents. If a tool backgrounds them, collect results and complete authorized follow-up before your final response. Do not assume background completion will resume your work.
```

正文 228 个 UTF-8 字节。连同换行和列表前缀 `- `，每份新增规则的 Charter 增加 231 个字节。

## 变更前

| Adapter | 普通会话 `SESSION_CHARTER` | Single Chat Charter |
| --- | --- | --- |
| Claude Code、CodeBuddy、OpenCode、Antigravity | 以 `- Follow current user instructions;` 开头的行之后紧接规则行，再接 `- Use \`rovai thread read\`` 行 | 用户指令行之后紧接规则行，再接以 `- Do not infer missing content;` 开头的行 |
| Copilot | 用户指令行之后紧接 `COPILOT_SERVICE_LIFECYCLE_RULE` 行，再接 `rovai thread read` 行 | 用户指令行之后紧接 Copilot 规则行，再接 `- Do not infer missing content;` 行 |
| 其余 17 个：Codex、Pi、Kilo、Goose、Cline、Command Code、Kiro、Qoder、Qwen、TRAE、Cursor、Kimi、MiniMax、Hermes、Grok Build、DeepSeek Harness、ZCode | 用户指令行之后紧接 `rovai thread read` 行，不含任何后台规则 | 用户指令行之后紧接 `- Do not infer missing content;` 行，不含任何后台规则 |

## 变更后

全部 22 个 Adapter 的普通会话和 Single Chat 中，用户指令行之后紧接规则行。

| Adapter | 普通会话 | Single Chat |
| --- | --- | --- |
| Claude Code、CodeBuddy、OpenCode、Antigravity | 与变更前逐字节相同 | 与变更前逐字节相同 |
| 前一节所列 17 个 | 用户指令行 → 规则行 → `rovai thread read` 行 | 用户指令行 → 规则行 → `- Do not infer missing content;` 行 |
| Copilot | 用户指令行 → 规则行 → Copilot 规则行 → `rovai thread read` 行 | 用户指令行 → 规则行 → Copilot 规则行 → `- Do not infer missing content;` 行 |

共享规则约束本轮需要完成的有限命令和子代理。Copilot 服务规则保留原文，紧跟新增的共享规则，约束服务进程何时关闭、何时分离。[D103](decisions.md#v1-72-d103) 记录了附着在会话上的临时服务导致本轮迟迟不结束的实测问题。

渠道文件指引、Mission Contract、`BUILTIN_CLI_CHARTER` 及其余各行的内容和位置都不变。

## 明确不变

- 规则文字、插入位置及已有四个 Adapter 的 Charter 字节都不变。
- 原生后台开关不变。Claude Code、CodeBuddy 和 Kilo 的禁后台环境变量，以及 Qoder 的 `QODER_ENABLE_AGENT_SESSIONS=0`，都保持现状。其他 Adapter 也不新增开关。
- Host 回收与复用、ZCode 后台归属及 Copilot 服务规则的处理都不变。不新增后台跟踪、等待或唤醒。
- Bootstrap v6、formatter、Context Delivery Profile、ContextManifest 版本轴和 Dynamic Context 都不变。不新增 Adapter 专属文字。
- Context Delivery Profile 的格式、预算上限和选批算法不变。

## 合同、迁移与兼容

### 合同与版本号

- 发布 Runtime Launch and Verification v102，继承 v101。其中写明全部 Adapter 的普通会话和 Single Chat 都带这条规则，并点名取代以下三处限制：
  - [v70](../../contracts/runtime-launch-and-verification-v70.md) 中「其他 Runtime 的章程保持原字节」。
  - [v80](../../contracts/runtime-launch-and-verification-v80.md) 中 Kilo「不追加 Charter」。Kilo 的 `KILO_EXPERIMENTAL_BACKGROUND_SUBAGENTS=false`、不重写 task schema、不在 Core 模拟后台策略保持不变。
  - [Single Chat v9](../../contracts/single-chat-v9.md) 对专用 Charter 字节的限制。
- `SESSION_CHARTER_REVISION` 从 28 递增到 29，沿用 Copilot 服务规则的做法。`NATIVE_BINDING_CHARTER_COMPATIBILITY_REVISION` 保持 16，已有 Binding 不因本次失效。

### 生效时机

同一 Run 已冻结的请求按原字节恢复。新 Run 生成并冻结含规则的 Bootstrap，这只表示「本轮已生成」。模型何时「已收到」按投递方式区分：

| 投递方式 | 本次新增规则的 Adapter | 模型何时收到 |
| --- | --- | --- |
| NativeAppend | Codex、MiniMax | 新 Run 启动或恢复原生会话时，随本 Run 冻结的 Bootstrap 一起送达。例如 Codex 的 `developerInstructions` 在 thread start/resume 时传入 |
| NativeAppend（仅新建时注入） | Grok Build | 只在 `session/new` 时经 `_meta.rules` 注入完整 Bootstrap。复用旧会话和冷恢复 `session/resume` 都沿用创建时的规则，见 [v74](../../contracts/runtime-launch-and-verification-v74.md#grok-cwd-only-session-参数)。已有会话要等合格的压缩补发，由下一条尚未准备的输入携带本轮 Bootstrap，或等新 Session |
| ManagedSystemPrompt | Pi、DeepSeek Harness、Command Code、Cline（仅模板覆盖，四个平台目前都暂停运行）、Kilo、Goose | 新 Run 起，按各自通道追加到原生系统提示。Pi 在每次 `before_agent_start` 追加，Command Code 在每次发送前经 `/rovai-bootstrap` 交付 |
| 通用 FirstPayload | Copilot、ZCode、Kiro、Qoder、Qwen、TRAE、Cursor、Kimi | 新 Session 首轮，或本代尚无有效受理记录时随输入送出。已有受理记录的会话普通续聊不带新 Charter，要等下一次合格的压缩补发或新 Session |
| Hermes | Hermes | 按受理账本，在同一会话下一次普通输入时随摘要变化送出规则更新 |

### 消息预算

FirstPayload 或允许同包补发的 Adapter，领取时按冻结 Bootstrap 的实际字节预留空间，见 [Profile 13](../../contracts/context-delivery-profile-v13.md)。即使这次续聊最终不带 Bootstrap，可用消息预算也少 231 字节。临界批次可能少领一条消息，留到下一批。格式、预算上限和选批算法不变，实际入选的消息取决于字节数。

### 迁移

无需数据迁移。

## 实施建议

规则覆盖全部 Adapter 后，不再需要按 Adapter 名单选择。建议把规则行直接写进普通会话和 Single Chat 的基础文本，紧跟用户指令行。按 Adapter 的插入只保留 Copilot 一项，锚点改为规则行之后。最终产出以「变更后」一节为准。

## 验证

- 修改 `context::slow_tests::session_charter_publishes_one_cli_only_builtin_contract` 中现有的 Adapter 矩阵：全部 Adapter 的期望值都含规则行，Copilot 的期望顺序为规则行、Copilot 规则行。继续逐字比较所有 Adapter 普通会话和 Single Chat 的正文，覆盖渠道和 Mission 组合，并确认规则恰好出现一次。已有四个 Adapter 的 Charter 与变更前逐字节相同，也由这个矩阵证明。
- 更新并运行 `single_chat_contract_bytes_and_dynamic_section_order_are_exact`：Single Chat 模板摘要从 `sha256:dff3ce53…` 变为 `sha256:b05c2b53…`。`context_contract` 中的版本断言同步改为 29。不新增测试函数。
- 真实运行时抽查 Qwen 和 Copilot，各起一次新会话。核对首轮 `session/prompt` 实际送出的正文和对应的受理回执：共享规则恰好出现一次，Copilot 的两行顺序为规则行、Copilot 规则行。只看 Core 生成的 Bootstrap 不算通过。
- 不跑 12 个通用回归 Case。[真实任务 Gate](../../development/model-context-change-governance.md#真实任务-gate) 覆盖上下文选择与截断、模型可见工具输出和 Skill 注入。本次是 Charter 中已在四个 Adapter 上线的同一条规则，此前三次改动覆盖四个 Adapter，都没有跑这组 Case。

## 不保证的边界

规则只能约束模型自己可以选择的事。原生强制后台、又让模型不要等待的工具，规则压不过原生指令。例如 OpenCode 2.4.3 的子代理固定在后台运行，工具回执要求模型告知已启动并结束回复。2026-12-10 一次定时任务（Run `a3decd7c`）的 Charter 已含本规则，模型仍派发 3 个子代理后结束，子代理随 Host 回收停止。这类情况需要另外的结构性处理，不在本次范围内。

## 二次确认

R1 经评审后修订为 R2：区分各投递方式的生效时机，补充消息预算影响、v80 Kilo 条款、Charter 修订号、Single Chat 摘要测试和实机核对方式，并收窄背景描述。

R2 经评审后修订为 R3：Grok Build 单列，写明它只在新建会话时注入规则；Cline 标注暂停运行；更正此前改动次数；写明 Copilot 两行不合并。

2026-12-10，User 在本 Thread 第 5 条提交 R3 复核。第 6 条完成技术评审后，User 在第 7 条明确要求「开启wt执行」，授权在现有工作树按本 R3 实施。确认消息 ID 为 `664b344e-f879-4bf8-8115-e55cd9174b0b`。

## 实施与验收

2026-12-10，工作树 `rovai/background-rule-all` 落实 [Runtime Launch v102](../../contracts/runtime-launch-and-verification-v102.md)。普通会话和 Single Chat 基础模板均包含共享规则，只有 Copilot 额外插入服务规则。Charter 修订号为 29，Binding 兼容修订号为 16，无需数据迁移。

基线 `b002935fa` 和候选的生产 `build_session_charter` 函数使用相同输入离线对照。22 个 Adapter × 5 种调用 × 2 种渠道状态 × 2 种 Mission 状态共 440 组。已有规则的四个 Adapter 共 80 组字节完全相同，其余 360 组全部只增加指定位置的一行，各多 231 个 UTF-8 字节。Single Chat 资源的 SHA-256 为 `b05c2b53b1c520cbf1fe46eb34e46f0251ef3074b26f1e40bef297a186a8a01a`。

原有的全文矩阵、Single Chat 摘要和 Binding 版本断言三项全部通过。可在工作树根目录复跑：

```sh
cargo test --locked -p rovai-core --lib --features slow-tests -- \
  context::slow_tests::session_charter_publishes_one_cli_only_builtin_contract \
  context::slow_tests::single_chat_contract_bytes_and_dynamic_section_order_are_exact \
  context_contract::tests::binding_contract_rotates_existing_sessions_for_new_charter --exact
```

macOS arm64 实机抽查使用候选 Core、真实 CLI、各自独立的数据目录与原生 Home。本机 Provider 返回固定文字。两条新会话都记录了首个业务 `session/prompt` 原文和同请求 ID 的原生回执。按原生 Session ID 关联 Conversation、Run 和输入账本，两次 Run 均成功，Provider 均收到含共享规则的业务输入。

| Runtime 与会话 | 请求正文 UTF-8 字节 | 共享规则 / Copilot 服务规则次数 | 原生回执 / Core 受理 | 请求正文 SHA-256 |
| --- | ---: | --- | --- | --- |
| Qwen Code 0.29.1，普通会话 | 3,737 | 1 / 0 | `end_turn` / `accepted` | `0482ea9bd664bae3b58176d1c8be880850068727317cd1751358464563d2e702` |
| Copilot CLI 1.0.114，Single Chat | 3,773 | 1 / 1，共享规则紧接用户指令，服务规则紧接共享规则 | `end_turn` / `accepted` | `18f1801a5bad3bf75e2ab508ae1b6d3b102aa0878e24386db0046e9e9e7df3f8` |

Copilot 的采集脚本最初用公开 Thread 的 `camp_id` 查单聊 Run，漏掉了已成功的记录。复核直接从同一次原生请求、回执和对应 Conversation 下的受理记录取证，沿用原会话完成核对。本次验收范围为规则的生成、投递与受理。

仓库默认 Rust 回归 `pnpm test:rust:pr` 通过 486 项。`cargo fmt --all --check` 和 `pnpm docs:check` 通过。12 个通用模型行为用例按 R3 约定未运行。

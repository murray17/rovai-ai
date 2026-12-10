---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: accepted
revision: 4
last_updated: 2026-12-10
---

# Copilot 模型请求失败按失败结束 Run R4

**Copilot 的模型请求因模型不可用或额度用尽而失败时，ACP 可能仍以 `end_turn` 结束 Prompt，并把错误作为助手正文 `Error: …` 发出。此前 Rovai 会把 Run 记为成功，将错误发表为队员回复。R4 订阅 Copilot 原生的 `session.error` 事件。Prompt 以 `end_turn` 结束，且最终正文以主代理最后一条有效错误的回显 `Error: {message}` 结尾时，Run 按失败结束。**

- 只改 GitHub Copilot CLI，其他 ACP Runtime 不变。
- 是否失败由结构化事件决定，不按正文前缀判断。最终正文只用来确认这条错误就是本轮的结局。
- 失败沿用现有 Prompt RPC 错误路径：失败卡片、错误分类、不发表最终正文。不新增 UI、表或迁移，不改模型可见输入。

## R4 修订

Codex 复审认为 R3 的失败判定可以采用，用当前收集器离线回放确认：§0 两份样本、带 `Info:` 前缀、回显分片、带 `agentId` 的迟到子代理错误，都得到预期结果。另提 1 条 P1、2 处补充，核实后：

- **不接受：失败事件里的完整 `errorDetail`。** 这不是本提案新带来的。现有 RPC 错误同样把脱敏后的完整原文写入 `error_detail` 和 `agent_run.failed.errorDetail`，[合同 v8 §2](../../contracts/runtime-launch-and-verification-v8.md#2-内部诊断与公开-failure-分离) 也把 `error_detail` 归为内部诊断。执行台失败卡片读取 `RuntimeFailureView.detail`。旧事件的 `errorDetail` 仍可通过 `events.subscribe`、`agent-run watch` 及其导出的 `watch.jsonl` 读取。所有 Runtime 共用这条投影，单独跟进其与内部诊断合同的差异。
- **接受：§6 补一条漏判边界。** 如果转发时丢了子代理标记，迟到的子代理错误 B 会覆盖主错误 A，真正以 `Error: A` 结束的 Run 会漏判，结果与现在相同。
- **接受：`messageId` 的结论限定为已测样本。** 158 条历史 chunk 都来自 Copilot 1.0.79，加上 §0 两份 1.0.114 样本，没有一条带 ID。

## R3 修订

Codex 用现有正文收集器离线回放 R2 判定，给出三组反例和两处修正。对照代码与 Copilot 实录核实后：

- **接受，一行解决两组：子代理错误。** “子代理报错、主代理恢复”和“主请求报错后迟到一条子代理错误”，都因为子代理的错误帧被记录了。错误帧先过现有的 `is_root_output`（`runtime.rs:42`，识别 `agentId` 等子代理标记），不是根输出就忽略（§2.2）。Copilot 1.0.114 的事件定义规定子代理事件带 `agentId`。
- **接受：比对内容收紧为完整回显。** 条件 4 从“以 message 结尾”改为“以 `Error: {message}` 结尾”。主代理的正常回复恰好以这段文字结尾的情况，写进 §6。
- **不接受：带 `messageId` 的进度文字与匿名错误回显混合。** 在已测样本中，Copilot 的正文 chunk 均未携带 `messageId`。v0.64 的 Copilot 1.0.79 实录（`docs/versions/v0.64/evidence/copilot-native-turn-reconciliation-2026-08-12/`）共 158 条 chunk，§0 两份样本也是，没有一条带。这些样本中，收集器只收到匿名正文，未观察到这组混合。实录还显示 Copilot 会把 `Info: …` 这类提示也作为正文发出，错误回显前面可能接着别的文字，因此用“以…结尾”比对，不用整段相等，也不另加“错误帧之后单独核对回显”的状态。
- **只改表述：匹配与截断。** 比对始终用完整的、脱敏后的 message。存储与事件里的详情沿用现有 RPC 错误路径：脱敏后完整写入，只在公开卡片上截断。现有 RPC 错误的 `message` 本来就没有长度上限，这里不另设上限。R2 “超长时截断”的说法不准确，已改正（§2.2）。
- **接受：验收文案。** 失败卡片优先显示错误原文（`RuntimeFailureNotice.tsx:52`）。界面验收改为检查失败状态、原文和有没有新增错误回复；`runtime_model_unavailable` 由 Core 集成测试断言（§5）。
- “一定回显”限定为 1.0.114 的两份实测样本（§0）。

## R2 修订

Codex 评审 3 条 P1、3 条修正，对照 `main@eee84f86f` 与 Copilot 1.0.114 事件定义核实后：

- **接受问题，换更简单的做法：首条错误可能误判。** 子代理失败或限流自动换模型后，本轮仍可能正常完成。R1 只要出现过错误就判失败，确实会误判。不采用请求归属规则（`agentId`、`originatingMessageId`、`eligibleForAutoSwitch`），改为“最终正文以该错误 message 结尾”才判失败（§2.3）。本轮后来正常完成时，最终正文是正常回复，自然不判失败；§0 两份以错误结束的 1.0.114 样本都回显了这条 message。
- **接受：新订阅不能改变输入接受判定。** Host 会把这条通知算作 Prompt 活动（`acp.rs:3852`），使后续 RPC 拒绝不再算“未接受”，手动重试资格随之消失；空闲或 Prompt 结束后收到还会把 Host 判为协议违例（`acp.rs:3924`、`acp.rs:3972`）。改为：Prompt 进行中照常转发，但不算活动；空闲和结束后按会话元数据丢弃（§2.1）。
- **接受：错误原文要先脱敏。** 和 RPC 错误一样，先经过 Host 的 `redact_text`（`acp.rs:2994`）再写入。超长不再丢弃，按现有清洗路径截断（§2.2）。
- **不采用：Copilot 额度错误码的专用映射。** R1 往共享关键词里加 `quota_exceeded` 的改动也撤回，不改分类器。模型不可用已命中 `runtime_model_unavailable`；额度错误显示“GitHub Copilot CLI 未能完成运行”，详情就是原文 `You have exceeded your monthly quota`，用户能看懂。`retryable` 由“输入已接受”决定，本来就是 false，不受分类影响。
- **接受，并简化：停止用例。** 规则只在 `end_turn` 上生效，`cancelled` 路径完全没动，改用判定函数的单元测试覆盖，不搭停止事务的集成场景。
- **接受：模型不可用样本与投递失败通知的影响。** 已在本机复现模型不可用（§0）。公屏补发和单聊写入都在成功结算内部（`runtime.rs:5614`、`runtime.rs:5375`），失败结算两者都不会走到，一条集成测试即可证明；此前已显式发送的消息不受影响，沿用现状，不另加测试。投递失败通知的影响写进 §3。

## 0. 背景

用户报告：Copilot 队员选了 Claude Sonnet 5.5，会话里出现一条队员回复，正文是 `Error: Execution failed: Model "claude-sonnet-5.5" is not available.`。这次 Run 本该显示为失败。

2026-12-10 在本机用 Copilot CLI 1.0.114 直接驱动 `copilot --acp`，订阅 `session.error` 后复现了两种失败。

模型不可用（与用户报告相同）：

```text
github.com/copilot/sessionEvent  {"type":"session.error","data":{"errorType":"query",
    "message":"Execution failed: Model \"claude-opus-5\" is not available."}}
session/update                   agent_message_chunk "Error: Execution failed: Model \"claude-opus-5\" is not available."
github.com/copilot/sessionEvent  {"type":"session.idle", …}
session/prompt response          {"stopReason":"end_turn"}
```

额度用尽（Request ID 已省略）：

```text
github.com/copilot/sessionEvent  {"type":"assistant.turn_end", …}
github.com/copilot/sessionEvent  {"type":"session.error","data":{"errorType":"quota",
    "errorCode":"quota_exceeded","statusCode":402,"message":"You have exceeded your monthly quota (Request ID: …)", …}}
session/update                   agent_message_chunk "Error: You have exceeded your monthly quota (Request ID: …)"
github.com/copilot/sessionEvent  {"type":"session.idle", …}
session/prompt response          {"stopReason":"end_turn"}
```

不订阅时只有其中的正文和 `end_turn`。正文不带任何错误标记，与模型正常回复一段以 `Error:` 开头的文字无法区分。两份样本中，Copilot 都在错误帧之后把 `Error: ` 加原 message 作为正文回显；这是 1.0.114 的实测行为，不是协议保证。

## 1. 现状（`main@eee84f86f`）

- `initialize` 只订阅 `assistant.usage` 与 `assistant.intent`（`acp.rs:2298`）。
- Copilot 私有事件在 `application.rs:24586` 只取 intent 和 Usage，然后丢弃，不进 Evidence。
- `persist_acp_prompt_completion`（`application.rs:26040`）：`end_turn` 且没有 RPC 错误时判为成功（`application.rs:26482`），最终正文进入 `SucceedAgentRunCommand`，由公屏补发或单聊写入发表为队员回复。
- 已有的同类例外只有 CodeBuddy 的 `refusal` 错误封装（`acp.rs:1505`，[合同 v76](../../contracts/runtime-launch-and-verification-v76.md#codebuddy-prompt-result)）。

## 2. 方案

### 2.1 订阅与 Host 路由

`acp.rs:2298` 的事件列表加上 `session.error`：

```json
{"github.com/copilot": {"events": ["assistant.usage", "assistant.intent", "session.error"]}}
```

Host 路由对 Copilot 的 `github.com/copilot/sessionEvent` 且 `params.type == "session.error"` 的通知（下称错误帧）：

- Prompt 进行中：照常转发给 Run，但不设置 `prompt_activity_observed`（`acp.rs:3852`）。输入是否被接受仍只由其他证据决定。
- 空闲或 Prompt 已结束：加入 `is_idle_session_metadata`（`acp.rs:745`），按会话元数据丢弃，不判为协议违例。

### 2.2 按 Prompt 记录

`AcpPromptObservation`（`acp.rs:817`）新增 `copilot_session_error: Option<String>`。

`application.rs:24586` 的 Copilot 分支中，已有的 `matches_prompt_fence` 通过后，调用新方法 `AcpRuntime::observe_copilot_session_error(native_prompt_id, &params)`。满足以下条件才记录，后来的覆盖先来的：

- 当前 observation 的 `prompt_id` 等于 `native_prompt_id`；
- `params.type == "session.error"`；
- `crate::runtime::is_root_output(&params)` 为真，即不是子代理的错误；
- `params.data.message` 是去空白后非空的字符串。

记录前先经 `redact_text` 脱敏。只读 `message`，其他字段一概不读。记录和比对都用完整的 message，不截断。错误帧仍不进 Evidence 和 Renderer IPC。

### 2.3 结束时的判定

`persist_acp_prompt_completion` 计算 `response_error` 时，先保留现有 `params.error`。没有 RPC 错误时，下列条件全部满足，就把记录的 message 当作 RPC 错误：

1. Runtime 是 Copilot；
2. `stopReason == "end_turn"`；
3. 本 Prompt 记录过错误 message；
4. `final_agent_message` 去掉尾部空白后，以 `Error: {message}`（message 去掉首尾空白）结尾。

条件 4 判断错误是否就是本轮的结局。限流后自动换模型、本轮继续给出正常回复时，最终正文不以这段回显结尾，仍按成功处理。用“以…结尾”而不是整段相等，是因为回显前可能还有同一段里的其他文字，例如 Copilot 的 `Info: …` 提示。两边都是同一 `redact_text` 的输出，可以直接比较。

失败详情沿用现有 RPC 错误路径。内部诊断 `error_detail` 保存经 Host 脱敏的完整 message。公开失败视图 `RuntimeFailureView.detail` 经过 `sanitize_public_runtime_error` 清洗和限长。旧失败事件还携带 `errorDetail`，其读边界见 R4 修订。

条件写成纯函数，输入 Runtime、`stopReason`、记录的 message 和最终正文，返回是否失败。

之后全部走现有路径，不另写分支：

- `planned_outcome = Failed`，`base_error_code = runtime_prompt_runtime_error`；
- `public_runtime_failure_from_output` 清洗并分类，模型不可用得到 `runtime_model_unavailable`；
- `fail_agent_run` 不发表最终正文。

输入处置不变。Copilot 的 `session/prompt` 是成功响应，按现状记为输入已接受，所以和其他“接受后失败”的 Run 一样，原 Run 不允许手动重放，也不进入网络恢复。用户可更换模型后重新发送，或从失败卡片发起一次新的继续执行。

## 3. 不改什么与连带影响

- 其他 ACP Runtime。仓库里没有它们“错误以正文发出”的证据，大多数走 RPC 错误，已能正确判失败。今后发现时，按同样方式逐个接入各自的结构化信号。
- 不按正文 `Error:` 前缀判断失败，不过滤或改写 Runtime 输出。Run 过程里仍能看到 Copilot 原样输出的 `Error: …`。
- 不改错误分类器、输入处置、重试资格、网络恢复、失败卡片 UI，不加迁移，不改模型可见输入。
- 连带影响：这类 Run 现在是失败。如果它是在处理另一位队员的定向消息，Core 会按 [message-delivery v25](../../contracts/message-delivery-v25.md) 给原发送者生成投递失败通知。这是失败的 Run 本来就该有的行为，不另做处理。

## 4. 文档

生效规则见 [Runtime Launch and Verification v101](../../contracts/runtime-launch-and-verification-v101.md)。架构入口和决定理由分别见[公开 Runtime failure](../../architecture/runtime-catalog-boundaries.md#内部诊断与公开-runtime-failure) 和 [V1.72-D121](decisions.md#v1-72-d121)。

## 5. 测试与验收

按 [Rust 测试准入](../../development/testing.md#rust-测试准入与退役门槛)，矩阵放在最低层：

- **§2.3 判定函数**：一个表驱动单元测试，覆盖：
  - 最终正文为 `Error: {message}`，或前面还接着 `Info: …` → 失败；
  - 记录过错误但最终正文是正常回复（自动换模型）→ 成功；
  - 最终正文只以 message 结尾、没有 `Error: ` 前缀 → 成功；
  - 没有记录错误、只有 `Error:` 正文 → 成功；
  - `stopReason` 为 `cancelled` 或 `refusal` → 不判失败；
  - 非 Copilot Runtime → 不判失败。
- **§2.2 记录**：一个单元测试，覆盖其他 Prompt 或其他事件类型不记录、带 `agentId` 的子代理错误不记录（也不覆盖已记录的主代理错误）、空 message 不记录、后来的根错误覆盖先来的，以及含测试凭据的 message 记录后已脱敏。
- **§2.1 Host 路由**：在现有路由测试中加两种用例：Prompt 进行中，先发错误帧再以 RPC 错误拒绝，输入仍为未接受；空闲时收到错误帧，Host 不进入协议违例。
- **集成**：一个假 Copilot ACP 脚本依次发出错误帧、`Error: …` 正文、`end_turn`。Run 为失败，错误码为 `runtime_model_unavailable`，没有新增队员回复，失败事件与详情中不含测试凭据。
- 更新 `acp.rs:12035` 的 `initialize` capability 断言。

公屏补发与单聊写入都在成功结算内部（`runtime.rs:5537`、`runtime.rs:5328`），失败结算不经过两者，已核对代码。集成测试只验证共享的失败结算。

真实验收：按[隔离流程](../../development/local-workflow.md)用 `pnpm dev` 启动，让 Copilot 队员用一个账号不可用的模型，在群聊中发一条消息。Run 为失败，失败卡片显示原文 `Execution failed: Model … is not available.`，会话里没有新增 `Error: …` 队员回复。

## 6. 不保证的边界

- 如果 Copilot 报错后自动恢复，但主代理的最终回复恰好以 `Error: {同一 message}` 结尾，会被判为失败。
- 子代理识别依赖错误帧带 `agentId` 等标记。如果某版本经 ACP 转发时去掉了这类标记，子代理错误会被当作主代理错误记录：主代理最终正文恰好以它的回显结尾时会误判为失败；它迟到并覆盖了主错误 A 时，真正以 `Error: A` 结束的 Run 会漏判，结果与现在相同。
- `messageId` 的结论只基于已测样本（1.0.79 的 158 条历史 chunk、1.0.114 的两份样本）。
- 如果今后的 Copilot 给正文加上 `messageId`，并把错误回显与之前的正文混在一起，现有收集器拿不到最终正文，就不会判失败，与现在相同。
- 如果某个版本的 Copilot 只发 `session.error`、不回显正文，或回显内容不以 message 结尾，就不会判失败，与现在相同。
- 不支持该事件订阅的旧版 Copilot 不会发出 `session.error`，行为与现在相同。
- 失败 Run 的过程里仍会显示 Copilot 原样输出的 `Error: …`，与失败原因重复，不额外过滤。

## 实施与验收结果

2026-12-10，在独立的桌面开发实例与数据目录完成验收。

- 用 `cargo test -p rovai-core --lib copilot_session_error` 验证两项新增行为。Prompt 记录测试负责错误归属和脱敏，终态表驱动测试负责错误回显与恢复分支。既有 Host 路由和能力协商测试补充通知与订阅断言。它们可用 `cargo test -p rovai-core --features extended-tests --lib` 分别过滤 `prompt_error_after_activity` 和 `runtime_policy_negotiates_only_required_client_capabilities` 执行。
- 先运行 `pnpm core:build:debug`，再运行 `node scripts/accept-copilot-session-error.mjs`。受控 Copilot 发出含测试凭据的根错误，分两帧回显后返回 `end_turn`。Core 将 Run 结算为 `failed`，分类为 `runtime_model_unavailable`。失败详情中凭据替换为 `[redacted]`，失败事件中没有凭据，群聊新增队员消息数为 0。
- 在 `pnpm dev` 中使用真实 GitHub Copilot CLI 1.0.114。显式选择 `claude-opus-5` 会在会话配置阶段因模型未列入目录而被拒绝。为复现本提案处理的 Prompt 错误，将隔离队员设为 Runtime 默认，并在该队员的环境中设置 `COPILOT_MODEL=claude-opus-5`。
- 在群聊发送一条消息后，会话执行行显示“执行失败 · 模型不可用”。打开执行台，失败卡片显示 `Execution failed: Model "claude-opus-5" is not available.`。原生 `Error: …` 回显留在执行过程，群聊新增队员消息数为 0。失败事件的 `manualRetryAllowed` 和 `failure.retryable` 均为 `false`。界面“重试”通过 `agentRuns.continue` 发起后继 Run。

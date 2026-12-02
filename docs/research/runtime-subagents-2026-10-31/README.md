---
document_type: runtime-research
authority: research-evidence-only
status: investigated-with-explicit-gaps
observed_platform: macos-arm64
last_updated: 2026-10-31
---

# Native subagent：正文归属、command 与异步结果

2026-10-31 在 `be7cac82fd878219102c053cafd8d87f22e12024` 调查 Copilot 会话正文碎片，并比较 18 个 Runtime 的前后台委派。原生工具返回成功时，子任务可能仍在执行。最终报告可能随原工具返回、来自独立通知，或须再调用 `read_agent`、`TaskOutput`、`agent_output` 等工具读取。

Rovai 随后采用平铺普通 command、过滤独立子代理正文、单文本详情与机器人图标。产品规则及验收分别见 [Surface v58](../../contracts/run-process-detail-surface-v58.md) 和[版本实施记录](../../versions/v1.72/subagent-flat-execution.md)。

## 方法与证据边界

范围来自 `AdapterKind` 的 20 个实现，按用户要求排除 Cline、Cursor，共调查 **18 个 Runtime**。
累计 38 次 probe 尝试（含探针修正、失败与对照），不等于 38 次能力通过。
每个都尝试了真实原生协议调用；Pi 另加官方示例扩展对照。Kiro 受当前 shell 原生登录状态阻塞，Grok 受上游响应解析错误阻塞，
这两项不宣称 subagent 实测通过。Hermes 验证到后台 dispatch，未在观察窗口内获得 ACP 子任务结果。

- 通道是自动验收；只启动原生 CLI，在逐次 `mkdtemp` 的新 Git 工作区读一个无敏感信息的 fixture。
  未启动 Rovai App/Core，未修改日常 Electron `userData`、Rovai 数据库、成员或 Runtime 设置。
- 原生 CLI 使用本机已有账号、模型和配置；它们可能在自己的原生 HOME 写入本次新建 Session、日志与缓存。
  **这不是原生 HOME 完全隔离的验收**，也不是生产 Rovai Adapter 端到端验收。ZCode 最终有效探测另设了
  `ZCODE_DATA_BASE_DIR`，但其后台 output 路径仍由原生实现落在 `.zcode/cli/agents`。
- 请求子代理只读 `fixture.txt` 一次，返回唯一 marker；父代理不直接读文件。同步、后台、Copilot 双并发分别测试。
  模型并非严格测试程序：CodeBuddy 额外发送了内部成员消息，Antigravity 额外查询并读取本次子代理 transcript，
  Hermes 曾尝试不存在的 Skill。记录实际行为，不把 prompt 中的约束当作已通过的断言。
- 一般后台 probe 在父 prompt 返回后被动观察 20 秒；ZCode、Hermes 的补充探测观察 60 秒。
  有限窗口未收到结果，只证明该窗口中未见，不能证明 Runtime 永不发送。
- 原始 wire / stderr 仅保存在权限受限的本机临时目录，不入库到 Git，不发布认证信息、完整配置或 reasoning。
  [evidence.json](evidence.json)记录版本、样本摘要、事件形状、归属字段路径和 wire 摘要；IDs 被省略。
- [probe.mjs](probe.mjs)是收费真实生成的调查工具，不加入默认测试。`failed=false` 只表示 transport 调用结束，
  **不是 subagent 能力通过**。最终结论依据原生工具、归属、结果和生命周期分别判断。

曾有一轮 Codex probe 误把 child `turn/completed` 当作 root 完成，已修正为精确 root thread 匹配并重跑；
旧样本不作完成证据。ZCode 的初始失败来自 probe 未设置官方 Provider Config 路径、误带 `jsonrpc`、
使用旧 `workspace/readState` 或未回应 runtime preferences；修正后同步、后台都成功。它们不归因于产品缺陷。

## 逐 Runtime 实测

下表的“子工具”指本次原生 wire 是否暴露独立工具事件，**不等于 Rovai 已正确接纳全部事件**。
“无正文串入”指所测原生流形态，不是尚未执行的 App UI 验收。

| Runtime / 本机版本 | 实际启动方式与同步/异步 | 正文与归属证据 | 结果和子工具现状 |
| --- | --- | --- | --- |
| Copilot `1.0.105` | `task`；`agent_type`、`description`、`prompt`、`mode=sync/background`；双并发实际使用 background | ACP 文本完全匿名；子工具 `_meta["github.com/copilot"].agentId`；原生 journal 有 `parentToolCallId/messageId` | 同步 task 返回结果；后台先启动成功，后续 `read_agent` 返回结果；子 `view` 独立暴露 |
| Claude Code `2.1.308` | `Agent`；`subagent_type`、`run_in_background` | child message / tool 的顶层 `parent_tool_use_id`，另有 `agent_id` | 同步原 Agent tool_result；后台启动回执后有 `task_started/progress/updated/notification`，以 `tool_use_id/task_id` 关联；子 Read 暴露 |
| Codex `0.165.0` | 本版根事件为 `subAgentActivity(kind=started)`；另有 `collabAgentToolCall(tool=wait)` | 子文本、工具具有独立 `params.threadId`；主线程的完成活动携带 `agentThreadId` | root 完成与 child 完成分离；新 `subAgentActivity` 不能只按旧 collab 形态识别；Rovai 现有路由不向 root 转发未绑定的 child thread |
| OpenCode `2.2.0` | `name=subagent`、`kind=think`；`agent`、`background` | child 文本、工具均有 `_meta["opencode/child-session"]={id,parentID,depth,title}`；文本有 messageId | 同步原工具返回结果；后台 launch 已 completed，但 `rawOutput.metadata.status=running`；子 read 与文本继续到达，观察期未见原 launch 改为子任务终态 |
| Qwen Code `0.26.1` | `_meta.toolName=agent`；`subagent_type`、`run_in_background`，先通过 ToolSearch 获取工具 | 同步 child 文本/工具有 `_meta.parentToolCallId/subagentType/provenance`；后台另有 `_meta.backgroundTask/backgroundTurn` | 同步有 `subagentProgress` 更新；后台原工具返回 background，之后独立完成通知含 `taskId/toolUseId/status`；本次后台完成通知不含完整报告，child 工具也未独立暴露 |
| CodeBuddy `2.133.1` | `_meta["codebuddy.ai/toolName"]=Agent`；`run_in_background` | 同步 child 用 `_meta["codebuddy.ai/parentToolCallId"]`；后台 child 用 `_meta["codebuddy.ai/memberEvent"]`；messageId 不能单独保证 root/child 隔离 | 后台实际成为原生成员任务，经 SendMessage 返回，也可 TaskOutput 读到结果；子 Read/SendMessage 暴露；同一段子正文有重复发送现象 |
| Qoder `1.1.76` | `_meta.qoder.toolName=Agent`；`subagent_type`、`run_in_background` | 前台 child 文本在 ACP 中没有 parent/message 归属；不能依据邻近 Read 事件推断作者 | 前台子 Read 独立暴露、原 Agent 返回结果；后台 launch 返回 async 回执，观察期未见原 command 的结果替换；缺少身份的正文隔离仍有缺口 |
| Kimi `2.3.3` | `Agent`；`subagent_type`、`run_in_background` | 本次 child 正文作为工具结果，不另发 child agent_message_chunk | 前台原 Agent 返回 summary；后台返回 task_id/running，后续 `TaskOutput` 返回报告；未暴露独立子工具行 |
| TRAE CN `0.209.1` | `_meta.traex.type=subagent_control`、`action=spawn_agent`；background 控制 | meta 含 sender/parent/child thread、parentToolCallId；原生 child tool ID 有 subagent namespace | spawn 完成时可仍为 pending_init；后台另有 `subagent:…:lifecycle:…` 工具事件，rawOutput.type=subagent_completion；子执行工具暴露，可另见 close_agent |
| MiniMax Code `0.6.12` | `name=task`；`agent_name`、`run_in_background` | child 正文在原 task 或 task_output 结果中；`rawOutput.details` 提供 task_id、sub_session_id 等 | 前台原 task 的 details.status=succeeded/final_text；后台先 started，再 `task_output` 返回 succeeded；未暴露独立子工具 |
| Command Code `1.88.0` | `agent`；`subagent_type/run_in_background` | child 报告在工具结果中；不能把标题字符串单独当作结构化身份证明 | 前台 agent 结果；后台先返回 handle，后续 `agent_output` 取结果；本次没有独立子工具/child 正文流 |
| DeepSeek Harness `0.2.1-alpha.1` | `subagent`；`description/prompt/run_in_background` | 前台报告在工具结果中；后台 ACP 本次没有 child 身份/正文 | 同步结果通过；后台 launch 完成回执，随后主回复又出现，但观察期没有原 command 的最终子报告；未暴露子工具 |
| Hermes `0.22.4` | `delegate_task(tasks=[…])`；本机 ACP 顶层调用实际后台化，不因请求“同步”就变同步 | ACP title/content 暴露 dispatch，未带结构化 child 关联；原生返回 delegation_id/subagent_ids/live_transcripts | 已验证 dispatched/background；20 秒和补充 60 秒窗口均无 ACP 子报告。源码说明没有晚到结果 consumer 的 one-shot/cron 会 join；不能把另一运行模式当作 ACP 同步证据 |
| Pi `1.1.0` | 默认 RPC 无内建 subagent；显式 `-e` 加载官方示例后得到 `subagent`，支持单个/并行/链式参数 | 示例把 child messages 包在同一工具的 `partialResult.details.results`；不是 root message_update | 默认返回 unavailable；临时项目定义 + 官方示例真实委派成功，有 5 次 tool_execution_update 和最终结果；没有独立 child tool 行。只实测 single，不把源码的 parallel/chain 当实测 |
| ZCode `0.17.0` | app-server `Agent`；`subagent_type/run_in_background` | child tool 的 payload 有 `source=subagent`、agentId、childSessionId、parentToolCallId；本次没有独立 child text_delta | 同步 Agent 返回报告；后台原 Agent 回执后 `TaskOutput` 返回结构化 display.taskStatus/output；child Read 独立暴露。现有 ZCode background owner 机制另有专门通路 |
| Antigravity `agy 1.4.5` | `invoke_subagent(Role,TypeName)`；launch step 很快 DONE，底层 child 异步执行；`manage_subagents` 管理 | step_type 从 tool 变 subagent，subagent_info 给 child conversation_id/log_uri；主 stdout 不转发 child 正文 | child 通过内部消息回到 parent；主 stdout 的 system_message 不暴露该正文。本次精确 child transcript 证实读文件及回传，末段还出现原生安全过滤/重试；不宣称无异常或“原 command 含最终结果” |
| Kiro `2.21.1` | 本机 `kiro-cli acp` 在 initialize 前要求登录 | 无有效工具/文本样本 | 阻塞于未登录；官方说明有 subagents/delegate，但本机 wire 和同步/异步均未验证；没有替用户登录或改实验开关 |
| Grok Build `1.0.70` | ACP initialize/session 成功，prompt 未到工具调用便失败 | 原生报 `serialization error: unknown variant response.metadata` | 上游响应事件解析阻塞；官方源码有 spawn_subagent 等工具，不能据此宣称本机 subagent 行为通过 |

公开资料与实测互相校核：Claude 的[前后台 subagent](https://code.claude.com/docs/en/sub-agents)、
Qwen 的[Agent 工具](https://qwenlm.github.io/qwen-code-docs/en/developers/tools/task/)、
Qoder 的[subagent 配置](https://docs.qoder.com/cli/subagent)、CodeBuddy 的[sub-agents](https://www.codebuddy.ai/docs/cli/sub-agents)
均说明相关能力；精确事件字段以上述版本的 wire 为准。
Kiro 的[官方入口](https://kiro.dev/docs/cli/chat/subagents/)已重定向到新文档；Grok 的
[上游 subagent 文档](https://github.com/xai-org/grok-build/blob/main/crates/codegen/xai-grok-pager/docs/user-guide/16-subagents.md)
也不能代替当前机器上的成功调用。Codex 的[官方 app-server 文档](https://developers.openai.com/codex/app-server/)
与[subagent 文档](https://developers.openai.com/codex/subagents/)用于区分原生 thread 和工具生命周期。
ACP 的 [SubAgent ToolKind 讨论](https://github.com/orgs/agentclientprotocol/discussions/690)是协议建议/讨论，
不是当前所有实现已统一采用的合同；本次实际仍混用 other、think、execute 与各家 `_meta`。

## 指定 Copilot 会话的原因

前一 Thread 的诊断记录：目标 Run `ba31a093-13cf-4bed-85ab-cff3a7a86665`，3 个 child；
原生 11 条非空 assistant message（8 root、3 child）对应 Rovai 的 64 个匿名 block，其中 39 个不超过 25 字符。
第三份报告的 2,966 个字符与 24 个碎片按顺序拼接一致。这些是前次记录中的事实，不在本轮修改历史数据。

本轮新建同步、双并发 Session 的 raw ACP 进一步确认：

- `agent_message_chunk` 的 params、update、content 都没有 root/child 归属和 messageId；
- child 工具有 `_meta["github.com/copilot"].agentId`，但这个身份不能安全外推到相邻匿名文本；
- 精确本次原生 `session-state/<sessionId>/events.jsonl` 的 assistant.message、subagent.started/completed、
  tool 记录仍有 `parentToolCallId/messageId/toolCallId`。

因此不能用“最近启动的 Agent”“工具开始到结束之间的所有字”“短块合并”“文本相似度”归属正文。
同步、并发、后台 parent 都可能同时说话，都会击穿这种推断。

Qoder 的前台 child 正文也缺少归属字段，本轮没有取得与 Copilot journal 等价的证据。原始[基线代码检查及当时提出的 UI 方案](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/research/runtime-subagents-2026-10-31/README.md)记录了旧实现如何丢失 vendor 元数据、处理父轮结束后的消息及缓存详情。是否修复以[产品实施与验收记录](../../versions/v1.72/subagent-flat-execution.md)为准。

## 重放

每次命令产生新的临时 workspace，调用真实模型并可能计费；不是无副作用的单元测试。使用本机原生配置，
不修改模型/认证设置，不安装扩展。示例：

```sh
node docs/research/runtime-subagents-2026-10-31/probe.mjs copilot parallel
node docs/research/runtime-subagents-2026-10-31/probe.mjs claude background
node docs/research/runtime-subagents-2026-10-31/probe.mjs qwen background
SUBAGENT_PROBE_IDLE_MS=60000 node docs/research/runtime-subagents-2026-10-31/probe.mjs hermes background
```

Pi 对照通过 `SUBAGENT_PROBE_PI_EXTENSION=<本机官方示例 index.ts 的绝对路径>` 显式加载，脚本只在本次临时
workspace 建立 `.pi/agents/probe.md`，不修改用户扩展安装。ZCode 要按官方 App 安装提供
`ZCODE_BUILTIN_PROVIDER_CONFIG_FILE` 和已有 `ZCODE_PERSONAL_PROVIDER_CONFIG_FILE` 的精确绝对路径，
脚本以临时 `ZCODE_DATA_BASE_DIR` 创建新 Session，使用 0.17 的 Provider Registry 协议。

读取 console 中的 fixture 路径，再在本机检查 `summary.json`、`wire.jsonl` 和 `stderr.txt`。
原始文件可能含原生配置、任务正文与 reasoning，不能直接作为公开附件或提交到仓库。

## 本次交付校验

- `node --check probe.mjs` 通过；脱敏 JSON 解析与 18 个 Runtime / 38 次样本计数检查通过。
- `pnpm docs:test` 的 10 项治理测试通过。
- `pnpm docs:check` 和以 `be7cac82fd878219102c053cafd8d87f22e12024` 为 base 的
  `pnpm docs:check:ci` 在包含本次文件的干净临时 clone 中通过。
- 原工作区全量文档门禁仍被 Git 忽略的 `docs/prototypes/` 本地素材断链/仓库外链接阻塞；没有删除这些素材，
  没有给 checker 加例外。临时 clone 首次并行运行触发 pnpm 自动安装竞争，docs:test 入口失败一次，
  安装结束后重跑通过；这个失败不是文档测试断言失败。

本次 Git 交付仅包含报告、脱敏证据与调查脚本，未修改生产 Core/Renderer；没有 Rust 或 App UI 通过声明。

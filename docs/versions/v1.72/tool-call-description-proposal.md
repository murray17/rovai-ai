---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: proposed
revision: 2
last_updated: 2026-12-01
---

# 工具调用显示原生说明提案 R2

每条普通命令行只看这次调用的参数。有非空 `description` 就显示这句说明，没有就照常显示这条 `command`。同一轮里可以有的命令带说明、有的不带，也可以整轮都不带。展开后总能核对这次的原命令与输出。[带说明的 Bash 调用](../../research/tool-call-description/fixtures/claude.jsonl) · [省略说明的 Bash 调用](../../research/tool-call-description/fixtures/claude-omitted.jsonl)

基线为 `main@bcdaf67e4`。本稿待评审。现行执行面仍由 [Run Process Detail Surface v61](../../contracts/run-process-detail-surface-v61.md) 和[会话工作区](../../ui/components/conversation-workspace.md)约束。

## 0. 现状

- Claude Code 的 stream-json 由 `claude.rs` 消费。`public_claude_tool_input` 对 Bash 只返回命令字符串。正常的完整 assistant 工具块触发开始，user 工具结果按同一 ID 完成；结果路径也可以补发尚未记录的开始。`content_block_stop` 只清理流式块状态。现有 Claude Agent 的委派标题和权限请求的原因各有独立来源。
- ACP 在 `acp.rs` 观察工具，在 `application.rs::normalize_acp_event_with_completion` 生成公开的 `runtime.action`。普通执行的 `input` 是命令，原输入整体只留 digest。单次调用的早期与终态参数可以完全不同。ZCode 上游是原生 app-server，在 Core 桥接后复用这一段。
- `execution_evidence.rs::normalize_public_payload` 负责公开白名单。生命周期按 operation 合并输入、结果；格式 4 另存有预算的预览。桌面折叠组先由 Core 选出代表步骤，随后 Renderer 才计算组头。
- 文件读取与编辑已有独立事实来源，包括原生文件工具、受信位置和 Diff。Shell 的窄读文件识别只认满足现行条件的 Codex read 动作或多段严格的 `sed -n`。这两种现有标题仍有价值。[会话工作区](../../ui/components/conversation-workspace.md)

## 1. 规则

### 1.1 全部 22 个适配器的取值与回退

下表列出全部 22 个适配器各自从哪里取这一次命令的说明。字段可用时按 §1.3 显示，缺值或规整后为空时按原方式显示该命令。复合命令仍对应一次工具调用。

`U` 表示 `session/update.params.update`。表中“原生 execute”要求在普通 `tool_call` 或 `tool_call_update` 中由本帧显式报告，或由同一调用先前的普通帧显式报告且本帧未更改类别。仅从 `command` 键推断出的类别不满足此条件。取值时要求同一份完整、结构化的工具输入同时给出非空的公开命令和字符串说明。之后的稀疏更新由同一调用的 `toolCallId` 关联。

Copilot 的实测标题是用途句，Command Code 的实测标题是 `Shell: pwd`，两家都把真正的用途另放在 `rawInput.description`。对这两家，原生执行类别和实际命令足以决定行标题，缺少 `toolName` 也能显示。一个没有声明内部工具名、但完全满足此形态的执行调用按相同行为展示。在只有任务 ID、没有实际命令的执行管理操作中，沿用原工具标题。独立的授权请求、明确为 MCP 或委派的调用、文件参数和结果正文均沿用自己的呈现。

| 适配器 | 命令事件或来源 | 本次交付的行为 | 依据 |
| --- | --- | --- | --- |
| CodexCli | app-server `commandExecution` | 使用已有命令或 `commandActions` 文件事实。提权 `justification/reason` 只用于审批 | [实测](../../research/tool-call-description/fixtures/codex.jsonl) |
| Pi | RPC `tool_execution_start` 的 `bash` | 按 `args.command` 显示，模型参数中没有用途 | [实测](../../research/tool-call-description/fixtures/pi.jsonl) |
| OpencodeCli | ACP 原生 execute | 同一 `U.rawInput` 有 `command` 和 `description` 时取说明。1.14.19 的 Bash 源码及 ACP 转发支持此路径，1.18.30 与 2.3.2 的实测配置缺值时回退命令 | [1.14.19 工具定义](https://github.com/anomalyco/opencode/blob/92c005866b99240a63b11602f3ffb541f844c257/packages/opencode/src/tool/bash.ts) · [转发源码](https://github.com/anomalyco/opencode/blob/92c005866b99240a63b11602f3ffb541f844c257/packages/opencode/src/acp/agent.ts) · [1.x 实测](../../research/tool-call-description/fixtures/opencode-v1.jsonl) · [2.x 实测](../../research/tool-call-description/fixtures/opencode-v2.jsonl) |
| KiloCli | ACP 原生 execute | 从含命令的完整更新取 `U.rawInput.description`。初始可能只有 cwd，终态可省略参数 | [有值](../../research/tool-call-description/fixtures/kilo.jsonl) · [省略](../../research/tool-call-description/fixtures/kilo-omitted.jsonl) |
| GooseCli | ACP `developer.shell` | 模型参数只有命令和可选超时，使用已有命令标题 | [实测](../../research/tool-call-description/fixtures/goose.jsonl) |
| CopilotCli | ACP 原生 execute | 开始时同一 `U.rawInput` 有 `command`、`description`，显示后者。后续仅有输出或状态时保留该值 | [命令及读取对照](../../research/tool-call-description/fixtures/copilot.jsonl) |
| ClaudeCodeCli | 原生 `tool_use.name=Bash` | 完整工具块的 `input.command` 与 `input.description`，来自 `message.content[i]` 或含完整输入的 `event.content_block` | [正常](../../research/tool-call-description/fixtures/claude.jsonl) · [省略](../../research/tool-call-description/fixtures/claude-omitted.jsonl) |
| ClineCli | ACP `run_commands` | `commands[]` 无用途参数，沿用已有工具行 | [实测](../../research/tool-call-description/fixtures/cline.jsonl) |
| CommandCodeCli | ACP 原生 execute | 从同一 `U.rawInput` 的 `command`、`description` 取用途。动态标题、`cwd` 及具体工具名均不是取值条件。只有任务 ID 的输入回退 | [命令及读取对照](../../research/tool-call-description/fixtures/command-code.jsonl) |
| KiroCli | ACP 原生 execute，模型工具 `execute_bash` 的可选 `summary` | 若同一普通 `U.rawInput` 实际给出 `command` 和 `summary` 就显示说明，否则沿用原标题。已知文件工具也有 summary，仅在上述命令形态取值 | [schema，普通事件传输未核实](../../research/tool-call-description/README.md#kirocli) |
| QoderCli | `U._meta.qoder.toolName=Bash`、`kind=execute` | 初始 `U.rawInput.description`，随后可省略 | [实测](../../research/tool-call-description/fixtures/qoder.jsonl) |
| CodebuddyCli | `U._meta["codebuddy.ai/toolName"]=Bash` 且 `U._meta["codebuddy.ai/toolArgumentsComplete"]=true` | 只在完整普通工具通知取 `U.rawInput.description`，跳过此前片段及权限请求 | [完整标志](../../research/tool-call-description/fixtures/codebuddy.jsonl) · [省略](../../research/tool-call-description/fixtures/codebuddy-omitted.jsonl) |
| QwenCode | `U._meta.provenance=builtin` 且 `U._meta.toolName=run_shell_command` | 开始取 `U.rawInput.description`，完成可省略 | [实测](../../research/tool-call-description/fixtures/qwen.jsonl) |
| TraeCnCli | ACP 普通执行 | 显示命令，授权请求的 `rawInput.reason` 留在审批流程 | [实测](../../research/tool-call-description/fixtures/trae.jsonl) |
| CursorAgent | 产品入口为 ACP，本机版本未取得工具帧 | 沿用已有公开命令或工具标题，普通用途字段未核实 | [证据边界](../../research/tool-call-description/README.md#cursoragent) |
| KimiCodeCli | ACP 原生 execute | 取含命令的结构化更新 `U.rawInput.description`。忽略流式正文中的 JSON 片段及授权文本 | [完整更新](../../research/tool-call-description/fixtures/kimi.jsonl) · [省略](../../research/tool-call-description/fixtures/kimi-omitted.jsonl) |
| MinimaxCodeCli | 原生开场 `U.name=bash` 且 `kind=execute` | 沿用已有完整 JSON 解码，取 `U.rawInput.description`。本次更新和终态都有 | [实测](../../research/tool-call-description/fixtures/minimax.jsonl) |
| HermesCli | ACP `terminal` | 模型工具参数无用途，沿用命令。输出中的 `$ pwd` 属于回显 | [实测](../../research/tool-call-description/fixtures/hermes.jsonl) |
| GrokBuild | `U._meta["x.ai/tool"].namespace=grok_build` 且 `name=run_terminal_command` | 开场及带类型的更新可取 `U.rawInput.description`，不依赖后续输出 | [实测](../../research/tool-call-description/fixtures/grok.jsonl) |
| DeepseekHarness | 原生 `kind=other` 和固定工具名，由 `dsh::tool_kind` 将 bash、pwsh 识别为执行 | 在同一命令输入中取 `U.rawInput.description`。bash 有实测，pwsh 的映射与必填字段有源码及工具定义依据。提权 `justification` 另计 | [bash 实测](../../research/tool-call-description/fixtures/dsh.jsonl) · [pwsh 定义](https://www.npmjs.com/package/@deepseek-ai/dsh-tool-pwsh/v/0.2.1-alpha.1) · [分类源码](../../../crates/rovai-core/src/dsh.rs) |
| ZcodeApp | `model.streaming` 的 `payload.kind=tool_call,toolName=Bash` | 原生 `params.payload.input.description` 经现有桥得到 `U.rawInput.description`，原生结果无 input | [原生实测](../../research/tool-call-description/fixtures/zcode.jsonl) |
| AntigravityApp | 普通 `step_update` 的 `step_type=tool`、`run_command` | 若同一 `tool_info.parameters` 实际提供已公开的 `CommandLine` 和字符串 `toolSummary`，取说明。缺键或仅有 legacy 文本时沿用原标题 | [官方工具参数](https://antigravity.google/docs/hooks?tab=cli) · [当前命令适配](../../../crates/rovai-core/src/antigravity.rs) |

12 个适配器有真实普通命令正例。OpenCode 旧版有源码可追溯。Kiro 和 Antigravity 的工具定义已核实，表中对它们的普通事件匹配条件是拟议行为，实际字段传输仍未核实。所有回退均属于本次交付的验收范围。[逐项证据与版本](../../research/tool-call-description/evidence.json)

### 1.2 文本规整

在适配器公开字段之前统一处理一次，Renderer 按普通纯文本显示。接受 JSON 字符串。逐个 Unicode 标量先把 `char::is_whitespace()` 判为分隔符，再丢弃其余 C0、DEL、C1 控制字符。两个保留下来的非空白字符之间若有一个或多个分隔符，只插入一个 ASCII 空格。如此 CRLF、TAB、NEL、U+2028 和 U+2029 都不会把相邻词粘在一起。

去首尾空白，截取前 200 个标量（可用 `chars()`），若最后一位为空格再删除它。空串或非字符串省略键。计数含内部空格，组合用的标量也各算一个；不追加省略号。名称轨仍由 CSS 单行视觉省略。示例 `a\r\n\tb\u0085c\u2028d\u2029e` 得到 `a b c d e`，`a\u0000b\u007fc` 得到 `abc`。没有额外终端解释器，剩余可打印字符按字面展示。

### 1.3 行标题、等待和完整命令

桌面工具行、当前操作与 Inspector 使用相同规则。这个可选标题用于原本展示命令的普通 Shell 行。Core 内置操作、原生文件操作、可靠 Diff 和已有专用阅读行（`shellReadSummary`）各自沿用原有呈现。

1. **确实在等待授权**，显示该步骤的公开命令。此分支在 `shellReadSummary` 和用途之前，包括读文件样式的 `sed`。没有可展示的命令时用已有的中性工具名或“终端操作”；审批区仍以原请求展示可核对的参数。
2. **普通命令行**显示本次调用的非空 `toolDescription`，没有就直接显示原命令预览 `publicCommand`。只有步骤本身也没有可展示的公开命令时，才沿用既有的工具标题回退。
3. 在 `execution-step-language.ts` 和 `ExecutionToolGroup.tsx` 同时遵守等待分支，避免本地化或文件链接直接渲染出“阅读”。行上显示用途时，预览含命令时，名称轨 `title` 与辅助技术可另读原有完整公开命令预览。超出格式 4 预算时，命令字符串会整体省略；此时保留可展开入口，用户展开后沿用 `agentRunEvidence.getContent` 从原始公开 `input` 读全命令及输出，无须为每个折叠行预取大载体。等待授权时，已绑定审批的完整命令还可在审批区核对。

步骤等待只认明确的逐调用等待状态，或同一 Run、execution epoch、原生调用 ID 已可靠绑定且尚待决的 Approval。复用现有 Action 的 `native_item_id` 及适配器已有的权限 ID 配对；收到普通 ACP `pending`、Run 整体 waiting、或无法唯一对应步骤时，只由现有审批区显示请求，不把相邻步骤标成待批。已决／终态优先。对于仅 Run 变更而已绑定审批仍待决的路径，审批开启与解除都要刷新同一操作的投影，让开着和重开的工作区一致。模型用途对审批原因、授权选项和执行内容均无影响。[授权请求绑定](../../../crates/rovai-core/src/action.rs) · [Claude 原生审批](../../../crates/rovai-core/src/claude_permission.rs)

### 1.4 分组与折叠窗口

沿用同 Run 最大连续工具组、已有分隔符、计数和收口文案。一个组中取**最后一个 waiting**，否则取**最后一个 running**；都没有时沿用末项／已收口逻辑。Core `execution_window/blocks.rs::status` 和 Renderer `canonicalActivityStatus` 对未达终态的已证实等待先于泛化 started/progress。Core 的 `project` 在现有末项与必要 carrier 之外选出上述代表项；Renderer 的 `toolActivityGroupPresentation` 对同一组采用相同规则。用现有代表项数量即可，不必把整组传到前端。说明不参与身份、分组键、计数或权限。[Core 窗口](../../../crates/rovai-core/src/execution_window/blocks.rs) · [组头选择](../../../apps/desktop/src/shared/execution-presentation/tool-grouping.ts)

### 1.5 提取、公开、持久化与回放

- **一个可选字段**。`runtime.action` 顶层增加 `toolDescription?: string`；缺失时省略。保留 `input` 的命令字符串及当前 `title`、`currentInstruction` 原值。§1.1 匹配到普通命令输入时才输出其用途。Renderer 的行和组头在展示时选用它。
- **按调用保存**。每次新调用的说明初始为空。首次获得完整、规整后的非空值时只补这一次调用。同一调用的完成通知即使只发结果，也保留先前的说明。相邻命令各用自己的调用 ID，即使同一轮两次执行完全相同的命令，也各自取值。根和子调用沿用现有 operation 身份。
- **Claude**。复用 `ClaudeCodeStreamState.tool_inputs` 的同 ID 项为命令附带可选说明；保留原有公开输入形状。完整 assistant 工具块和含完整参数的 start 均可提供值，不解析 `input_json_delta`。在现有开始、结果和重放路径上取该项；若活跃步骤先缺值，完整参数到达时只补同一步。已终态的步骤只补输入并保留终态。`started_tools` 继续去重，无需新增“开始”或另建并行表。
- **ACP 与 ZCode 桥**。`public_acp_tool_description` 按适配器读取普通通知的原生类别或已知工具标识、参数完整标志及同一调用的已观察状态。对使用原生 execute 的来源保留上游显式报告的类别，不能把 Core 看到 command 后推断的类型当作原生类别。在现有 `observed_tools` 的同一项保存首次合格的公开值。开始／更新即可生成带用途的 `runtime.action`，终态缺键时由 `CompletedAcpAction` 补齐。授权请求和未完成片段不入库。
- **Antigravity**。在 `normalize_antigravity_tool_step` 既有的 run_command 与命令参数处理处分支取 §1.1 所列参数。在现有 started_tools／terminal_tools 去重前检查参数。同一步骤首次出现合格说明时补齐已有 Evidence，随后稀疏和重复状态均保留已取值。
- **Evidence**。`execution_evidence.rs::normalize_public_payload` 在 `runtime.action` 分支有有效字符串才插入该键。沿用生命周期 `fill_missing` 首值补全，重复／冲突的终态不得从结果覆盖已定用途。格式 4 的 `execution_evidence_storage.rs` 将该有界字段作为完整小字段排序并预留预算，保证大命令、大输出下的输入预览可用于列表。完整参数与结果继续使用现有载体，无新增表、列、迁移或回填。
- **读取与 Renderer**。`agentRunExecution.page/changes` 的预览以及按 ID 展开读回均保留该顶层值。`ExecutionStep.toolDescription` 只读公开字符串；在既有 revision/changeSequence 更新内同一 ID 用 `previous.toolDescription ?? incoming.toolDescription` 补齐。当预览因预算只剩已准入的用途和通用 Shell 标题时，`shouldDeferUnresolvedShellActivity` 不应隐藏已有用途的运行步骤。已持久化的旧 Evidence 原样回退。展开、当前选择和滚动位置仍由原 operation 管理。

### 1.6 各执行面与渠道边界

| 消费面 | 真实入口 | R2 的处理 |
| --- | --- | --- |
| 桌面 Thread、Inspector、复用相同工作区组件的浏览器入口 | `camp.open` 给空 execution_evidence；Renderer 再读 `agentRunExecution.page/changes` 的 blocks、组内页与 detail | 在实际加载的公开步骤上应用 §1.3；重开由原预览还原，camp.open 无须增加列表。折叠索引只取分类所需列，说明由选定项的预览返回 |
| 单聊 | `single_chat.rs` 从 `public_execution_evidence_for_agent_run` 读；`SingleChatPanel` 建立自己的进度列表 | 同样从公开 Evidence 读，验证单聊的实际入口 |
| LAN／渠道链接打开的 Web 执行台 | Core `channel.rs::execution_web_snapshot` → Main `execution-view-service.ts` → 浏览器 `execution-web/main.tsx`；行用 `executionPublicCommandTitle`，浏览器从快照只读标题与结果 | 继续传原命令标题与既有公开结果。构建组头时使用已有的 `currentTitle` 回调保留原命令优先级（含既有其他工具回退），避免默认桌面组头将用途带出。快照、SSE 及浏览器不添加此字段 |
| 飞书以及复用该投影的渠道 | Card 2.0 的“最近输出”走 `executionPublicCommandPreview`、`renderCommandPanel`；`renderTool` 是纯文本时间线的另一条路径 | 保留真实命令的 `$ command`、`apply_patch` 例外、现有显示列及结果行数。纯文本时间线也沿用原有标题策略。模型用途不进入对外卡片、渠道组头或结果 |

这项字段仅进入现有公开执行证据与读取它的工作区。其中可能含来自任务或路径的文本，截断不能消除这个特征。对外执行台继续履行其命令／结果契约。[Web 快照](../../../apps/desktop/src/main/execution-view-service.ts) · [渠道命令投影](../../../apps/desktop/src/shared/execution-presentation/public-result.ts) · [飞书卡片](../../../apps/desktop/src/shared/execution-presentation/feishu-card.ts) · [飞书渠道架构](../../architecture/feishu-channel.md)

## 2. 范围

保留现有 Shell 读写识别、文件事实和 Agent 委派标题。缺少模型输入时回退已有命令；多命令和多调用不生成自然语言汇总。实现只需来源判断、一个有界的可选公开值和明确的展示选择。模型上下文、ContextManifest、审批文案、Shell 解析和模型请求均沿用现行规则。

## 3. 文档同步（实施时）

- 评审通过并实施时制定 Run Process Detail Surface v62，继承 v61，写入 §1 的来源、优先级、等待语义、保留规则与渠道边界；同步合约导航和 CURRENT。[现行契约](../../contracts/run-process-detail-surface-v61.md) · [当前依据](../../decisions/CURRENT.md)
- 修改会话工作区中“当前操作……Shell 使用原 command”和“Shell 行……优先使用完整命令预览”两处，同时更新等待、组内代表项及完整命令的可访问性。原生文件、纯读摘要和外部命令标题各自保持原有依据。[会话工作区](../../ui/components/conversation-workspace.md)
- 此修订只更新研究与待审设计。D98 保持 `proposed`。届时按实际接受的内容更新状态及当前权威链接。[V1.72-D98](decisions.md#v1-72-d98)

## 4. 测试点（实施时）

| 路径 | 输入与断言 |
| --- | --- |
| 单次命令的可选说明 | 构造同一轮两个不同调用 ID 的 `pwd`。第一个带说明“查看当前目录”，第二个省略说明或只传空白。断言两行分别显示“查看当前目录”和 `pwd`。第一条的完成通知只发结果时仍显示自己的说明。另验证整轮都省略说明时每行显示各自原命令 |
| Claude 原生流 | 回放正常、无说明、多行三份 fixture。空 start、partial JSON、完整 assistant、stop、user result 只归一次调用。完整 assistant 在 stop 前后均能工作；覆盖仅有完整 assistant、结果补开始、重放、失败和终态后补输入。非 Bash（含 Monitor、Agent、Read）不生成此字段；审批原文与选项仍取既有请求 |
| ACP 与原生桥 | 回放所有有真实普通事件的适配器，ZCode 从原生帧经过桥。正例与稀疏终态按同一调用关联。验证 CodeBuddy 的完整标志、Kimi 的正文片段、MiniMax 独立权限 ID、Grok 命名空间及 DeepSeek 的授权理由。缺字段、明确非命令或已知为 MCP 的输入回退 |
| Copilot、Command Code | 分别回放本机两份 fixture。断言 `pwd` 的用途来自首帧 `rawInput.description`，终态保留，读取步骤不带用途。把 title 改成任意文本也不影响结果。另用构造输入覆盖有 description 但无 command、有 command 但无原生 execute、read 带同名字段、只有任务 ID 和单独授权帧，均回退 |
| 源码、schema 与回退 | OpenCode 1.14.19 按固定源码构造 execute 正例，另回放 1.18.30、2.3.2 两份缺值样本。Kiro、Antigravity 分别用有值、缺值及文件工具同名字段的构造输入验证条件读取，保留普通事件传输未核实的标记。DeepSeek pwsh 按发布定义验证。逐项验收 §1.1 的标题回退。Cursor 用无用途的构造输入验证，单列为兼容用例；所有构造输入都不计作原生实跑 |
| 文本边界 | 省略 missing/null/数值/对象/空白及纯控制串；CRLF、TAB、NEL、U+2028/2029 变词间空格，NUL/DEL/其余 C1 删除。检查 199、200、201 个标量、非 BMP、组合附标以及刚好截在空格；终端控制字符不会触发渲染。路径和故意与命令不符的说明按纯文本呈现 |
| 持久化与重开 | 经过公开白名单、格式 4 输入／结果预览、page、changes、组内页、detail、单聊逐段核验。用超过 16 KiB 的命令或输出和 200 标量说明，运行中的折叠列表仍读全说明且步骤可见，按需展开仍可取完整命令。重放、两个并发／子调用、相同命令不同 ID、旧版无字段各自独立 |
| 行与组头 | 对比一般执行、原生文件、严格多段 sed、内置与配对 carrier。等待的 sed 显示命令；有说明的活动行仍有完整命令 hover、可访问文本和展开详情。较早 waiting 与较晚 running 同组，覆盖 Core 折叠跨页、组内展开及审批解除；无可靠绑定的 Run 等待不指向任意步骤 |
| 真实消费面 | Thread 重开、Inspector、单聊共用标题规则；LAN 快照、SSE、组头、飞书实时卡和纯文本时间线均无用途泄入。核对外部真实 `$ command`、长命令、`apply_patch` 和结果。用一次有意误述的说明核对授权所见的仍是真实命令 |

## 5. 验收（实施后）

按隔离工作流让 Claude Code 执行串联命令、严格多文件读、需要授权的命令和失败命令。选一份先缺参数再补齐的 ACP 样本验证共享路径。日夜主题分别核对运行、等待授权、完成、重开，并检查折叠、展开和读屏名称。用同一 Run 比对桌面、单聊及外部投影。研究中的探针验证原生协议，本次文档评审不代表产品功能已上线。[本地工作流](../../development/local-workflow.md) · [独立 UI 验收](../../development/ui-acceptance.md)

<a id="r1-review"></a>

## 6. R1 评审问题与处置

位置按 R1 章节和基线源码定位。下列修订均为实施建议，未改变当前产品契约。

| 级别 | R1 位置／基线代码 | 问题 | R2 修法 |
| --- | --- | --- | --- |
| P1 | §1.1、§1.5；`acp.rs:6981`、`application.rs:25329` | 单凭 rawInput 会混入半成品或授权帧，强制依赖内置工具名又会漏掉真实执行。稀疏更新还可能清空用途 | §1.1 列全 22 个适配器。Copilot、Command Code 以显式 execute 与成对命令参数判定，§1.5 按同一调用保留首个合格值 |
| P1 | §1.5；`execution_evidence.rs:1248`、`execution_evidence_storage.rs:34` | R1 的后值覆盖与持久化输入的首值补齐不一致，格式 4 的预览预算与通用 Shell 延迟显示还会使重开后的标题或步骤丢失 | §1.5 统一首个完整非空值，在预览保留有界字段，测试实时、分页、增量与重开同值 |
| P1 | §1.3–1.4；`execution_window/blocks.rs:114,408`、`index.ts:2204`、`tool-grouping.ts:106` | started/progress 会盖过明确等待；折叠窗口可能只发较晚的 running；等待读取命令也会先命中读文件摘要 | §1.3–1.4 对已有绑定的等待优先显示命令，两端一致选最后 waiting，再选 running；审批无可靠绑定时留在审批区 |
| P1 | §1.6、§4；`execution-view-service.ts:523,541`、`feishu-card.ts:169,635` | R1 把纯文本帮助函数当作实时卡片入口，忽略独立 Web 快照。直接改共享标题可能对外发布说明，并把用途误标成 shell 命令 | §1.6 保留外部命令／结果契约，显式处理组头回调、实时卡和纯文本时间线；分别测试桌面、单聊与渠道入口 |
| P2 | §0、§1.5；`claude.rs:2025,2198,2232,2327` | “每次都有”与模型 schema 和省略实跑相矛盾；空的 start、完整 assistant、结果补开始、started 去重不能当作相同入口 | §0、§1.5 复用同一 ID 的输入项，接纳完整参数，省略、重复与终态晚补都有明确结果 |
| P2 | §1.2；R1 Rust 测试 3 | 先删除控制字符会把换行两侧粘连，200“字”也没给出边界和空格截断实例 | §1.2、§4 固定空白优先、剩余控制删除、标量计数和 Unicode 边界用例 |
| P2 | §1.3；`execution-step-language.ts:26`、`ExecutionToolGroup.tsx:545,578` | 直接改共享 getter 会被本地化或文件行绕过，也会把命令 hover 变成用途 | §1.3、§4 明确可见标题、原命令的可访问入口和文件行分支 |
| P2 | D98“当前权威”；会话工作区“当前操作”“Shell 行” | 待审提案被写成现行依据；现行工作区仍明确要求 Shell 显示命令 | D98 指回 v61 与工作区；§3 把 v62 和两处 UI 文档同步留到接受并实施时 |

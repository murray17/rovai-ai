---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: accepted
revision: 7
last_updated: 2026-12-02
---

# 工具调用显示原生说明提案 R7

桌面工具组收起时，组头就能看到当前命令的用途，展开后的工具行也显示同一句说明。比如同一轮两次运行 `pwd`，只有第一次传了“查看当前目录”，两次调用的标题就分别是“查看当前目录”和 `pwd`。展开工具行可核对它自己的命令和输出。[带说明的调用](../../research/tool-call-description/fixtures/claude.jsonl) · [省略说明的调用](../../research/tool-call-description/fixtures/claude-omitted.jsonl)

## 0. 现状

Claude Code 的 `public_claude_tool_input` 只公开 Bash 的命令字符串。ACP 也把命令存入 `runtime.action.input`，工具开始、补齐参数和完成可能分属不同事件。提案为同一调用增加一个可选的 `toolDescription`。调研基线为 `bcdaf67e4`，现行展示以 v61 为准。[Claude 适配](../../../crates/rovai-core/src/claude.rs) · [ACP 适配](../../../crates/rovai-core/src/acp.rs) · [现行契约](../../contracts/run-process-detail-surface-v61.md)

## 1. 规则

### 1.1 全部 22 个适配器的取值与回退

**ACP 共用一条规则。** 读取普通 `session/update` 的 `tool_call` 或 `tool_call_update` 经过现有适配与配对补全后的 `params.update`（下称 `U`）。执行类别为 `execute` 时，从 `U.rawInput` 读取字符串 `command` 和 `description`。命令去掉首尾空白后须非空，说明按 §1.2 规整。缺值时保留已有说明。

类别取处理后的 `U.kind`。仍缺类别时，沿用同一 `toolCallId` 最近一次记录的类别。DeepSeek 的 `kind=other` 时沿用 `dsh::tool_kind` 对 `bash`、`pwsh` 的执行分类。[ACP 调用观察](../../../crates/rovai-core/src/acp.rs) · [DeepSeek 分类](../../../crates/rovai-core/src/dsh.rs)

| 适配器 | 说明来源与实际边界 |
| --- | --- |
| ClaudeCodeCli | stream-json 的完整 Bash `tool_use` 同时含命令和 `message.content[i].input.description`。完整 `content_block_start` 也可取 `event.content_block.input.description`。 |
| KiloCli、CopilotCli、CommandCodeCli、QoderCli、CodebuddyCli、QwenCode、KimiCodeCli、MinimaxCodeCli、GrokBuild | 均有 `U.rawInput.description` 实测正例，共用上述规则。 |
| ZcodeApp | 原生 `model.streaming` 的 Bash `params.payload.input.description` 经现有桥映射为 `kind=execute` 和 `U.rawInput.description`，接入同一规则。[桥接代码](../../../crates/rovai-core/src/zcode/events.rs) |
| DeepseekHarness | 分类后读同一 `U.rawInput.description`。`bash` 有真实事件，`pwsh` 有工具定义和分类源码依据。 |
| OpencodeCli | 1.14.19 的源码把 Bash 输入转发到 `U.rawInput`，同一规则适用。实测 1.18.30、2.3.2 的配置缺少说明，显示命令。 |
| KiroCli、AntigravityApp、CursorAgent | 显示原命令或已有工具标题。Kiro 的 `summary`、Antigravity 的 `toolSummary` 仅在工具定义中核实，两者的普通事件传输和 Cursor 的 ACP 工具字段均未核实。 |
| CodexCli、Pi、GooseCli、ClineCli、TraeCnCli、HermesCli | 所测普通命令没有用途字段，沿用已有命令呈现。 |

MiniMax 第 1 帧给出 `execute`，第 2 帧才给出命令和说明。CodeBuddy 第 1 帧是 `other`，第 3 帧已有文本，第 4 帧才报告 `execute`。Grok 到第 2 帧才在 `U.kind` 报告 `execute`。这三份样本均可按同一规则取值。Command Code 的后续帧可沿用同一调用补齐的说明。[MiniMax](../../research/tool-call-description/fixtures/minimax.jsonl) · [CodeBuddy](../../research/tool-call-description/fixtures/codebuddy.jsonl) · [Grok](../../research/tool-call-description/fixtures/grok.jsonl) · [逐适配器证据](../../research/tool-call-description/README.md)

### 1.2 文本规整

只接受字符串。在 Core 按 Unicode 标量先将 `char::is_whitespace()` 识别为空白，再删除其余 C0、DEL、C1 控制字符。将词间连续空白折为一个 ASCII 空格，去首尾空白，截取前 200 个标量，再去掉截断产生的尾空格。空串省略字段。组合附标单独计数，截断不追加省略号。Renderer 按单行纯文本显示。

例如 `a\r\n\tb\u0085c\u2028d\u2029e` 得到 `a b c d e`，`a\u0000b\u007fc` 得到 `abc`。

### 1.3 桌面工具行、组头与原命令

桌面普通 Shell 步骤有本次调用的非空 `toolDescription` 就显示说明，缺值时沿用原命令及既有标题回退。运行中折叠组头和展开后的工具行共用此规则。内置操作及其关联步骤、`shellReadSummary` 阅读行、文件操作和 Diff 行沿用各自的标题。

工具行显示说明且有命令预览时，悬停提示 `title` 取该步骤的 `publicCommand`。活动组头的悬停沿用现状（可见文字），命令在展开后的工具行查看。展开工具行可按原路径读取完整命令和已保存的输出。审批区仍显示原始请求。[桌面工具组](../../../apps/desktop/src/renderer/src/ExecutionToolGroup.tsx)

会话执行行显示说明时用正文字体，显示命令和阅读摘要时仍用现有 `is-command` 代码字体。`runPresencePreview` 在 `localizedExecutionStepTitle` 实际返回说明时标出来源，`ConversationRunPresence` 据此不给预览文字加 `is-command`。[会话执行行](../../../apps/desktop/src/renderer/src/conversation-run-presence.ts) · [行样式](../../../apps/desktop/src/renderer/src/conversation-run-presence.css)

世界地图在实际显示说明时，只按纯文本截断这句说明，不拼接命令和输出，也不做 Markdown 文本处理。[地图摘要](../../../apps/desktop/src/renderer/src/camp-world-map-model.ts)

## 2. 提取、保存与展示

- **适配器。** Claude 在同一 `tool_use_id` 的 `tool_inputs` 上读完整 Bash 参数，忽略流式 JSON 片段。ACP 按 §1.1 从补全后的工具更新取说明。读到合格值时写入该帧的 `runtime.action.toolDescription`，缺值的帧不写这个键。
- **Evidence。** `normalize_public_payload` 在公开字段中接收说明。沿用现有生命周期合并，不加例外：和命令等其它字段一样，同一调用重报不同说明时以最近一次为准，缺值的帧不清除已有说明。格式 4 预览沿用普通字段优先级，`input` 先占预算，说明不会挤掉命令；说明复用 `input` 的整串写入判断，放不下就省略，标题回退原命令，不出现只剩 `…` 的说明。完整命令及结果继续从 `agentRunEvidence.getContent` 按需读取。[公开与生命周期](../../../crates/rovai-core/src/execution_evidence.rs) · [预览预算](../../../crates/rovai-core/src/execution_evidence_storage.rs)
- **Renderer。** 从 `agentRunExecution.page/changes` 和单聊 Evidence 填充 `ExecutionStep.toolDescription`。同一步按 `incoming.toolDescription ?? previous.toolDescription` 合并，与 `publicCommand` 相同。共享的 `shouldDeferUnresolvedShellActivity` 和 Core 的 `visible_tool` 不改：现有过滤已经隐藏的通用标题运行步骤（命令超出预览预算时）和现在一样，结束后才出现。可见标题只在桌面 `localizedExecutionStepTitle` 按 §1.3 选择，`active` 两种取值都适用。工具行、组头已有的 `currentTitle` 回调、会话执行行和世界地图都经过此函数。[桌面标题入口](../../../apps/desktop/src/renderer/src/execution-step-language.ts)

### 2.1 不保证的边界

以下情形都要靠构造序列或极端长度才出现，实测样本里没有。结果只会是显示同一调用的另一句原生说明，或者回退显示命令，不影响授权和执行，本项不为它们加机制：

- 同一调用多次重报不同说明（如 `A → B → A`），实时和重开可能显示不同的一句。
- 命令接近 16 KiB、说明放不进预览时，实时可能显示说明，重开显示命令。
- 首次完成后才补报、且省略 `kind` 的 ACP 帧，可能无法更新说明。

## 3. 对外执行面

登录后的 Host Web 复用桌面组件，与桌面一样显示说明。对外执行面指 LAN 只读执行台（Web 快照与 SSE）和飞书：Web 快照与 SSE 沿用默认组头和命令投影，飞书实时卡与纯文本时间线沿用现有输出。共享的 `executionStepPublicTitle` 和 `executionStepCurrentInstructionTitle` 保持现状。[Web 快照](../../../apps/desktop/src/main/execution-view-service.ts) · [飞书输出](../../../apps/desktop/src/shared/execution-presentation/feishu-card.ts)

## 4. 测试点（实施时）

1. **回放真实事件。** 25 份样本中 12 个适配器应能产生命令说明。经过 Claude 完整工具块和 ZCode 原生桥。MiniMax、CodeBuddy、Grok 的首次取值分别在各自正例的第 2、4、2 帧。Command Code 的完成帧可沿用补齐的说明。验收涵盖单独授权请求、处理后仍未识别为执行的工具、读文件和缺命令的输入，预期均无说明。[协议样本](../../research/tool-call-description/fixtures/)
2. **同一调用。** 重放正常、省略、多行的 Claude 样本。空 start 后收到完整参数可补值，终态只发结果仍保留说明。同轮两个 ID 都运行 `pwd`，只有一个带说明时分别展示。旧 Evidence 与 OpenCode 缺值样本显示原命令。
3. **文本边界。** 覆盖非字符串、纯空白、纯控制字符、§1.2 的两组例子，以及 199／200／201 个标量、非 BMP、组合附标和截在空格的情形。保留含路径及与命令不一致的说明作为纯文本用例。
4. **预览和重开。** 验证公开白名单、格式 4、分页、增量、组内行、单聊和重开都能显示同一说明。另用一条接近 16 KiB 的命令，确认带说明前后的命令预览一致，放不下的说明整体省略而不是只剩 `…`，展开能取回完整命令。[预览预算](../../../crates/rovai-core/src/execution_evidence_storage.rs)
5. **展示边界。** 用 `pwd` 带一条与命令不同的说明，分别检查桌面和对外输出。[对照样本](../../research/tool-call-description/fixtures/claude-multiline.jsonl)

   - 桌面默认收起的运行中组头和展开后的工具行都显示说明。悬停工具行能看到 `pwd`，展开能看到原命令和输出。省略说明时，两处标题都显示 `pwd`。
   - 会话执行行显示说明时为正文字体，显示 `pwd` 时为代码字体。带说明但识别为阅读摘要的步骤仍显示阅读标题和代码字体。
   - 世界地图显示说明原文（含 `log_dir` 这类字符），不拼接 `$ pwd` 和输出。
   - 对同一输入，对比改动前后的 Web 快照、SSE、飞书实时卡和纯文本时间线，输出一致。

## 5. 验收（实施后）

在隔离工作区用 Claude 执行各一条有说明和无说明的命令，展开核对两条命令，重开 Thread 核对标题。再回放 MiniMax 的分帧样本和 Command Code 的省略参数样本，核对同一调用的说明，并对照工作区、LAN 和飞书的输出。[本地隔离工作流](../../development/local-workflow.md)

2026-12-02 自动验收使用 Claude Code 2.1.331 和本机回环模型响应。隔离 Core 接收了两次 `pwd` 和一次 Read 的原生事件。运行中折叠组头显示用途，重启 Core 后展开的两行分别显示说明和 `pwd`，两条证据都可取回原命令与输出。同一批证据的飞书卡片与纯文本投影通过对照。MiniMax 第 2 帧取值、LAN 快照和 SSE 通过各自的回归测试。

当前展示规则见 [Run Process Detail Surface v62](../../contracts/run-process-detail-surface-v62.md)及[基础不变量](../../architecture/foundational-invariants.md#product-execution-surface)。D98 已获接受。[D98](decisions.md#v1-72-d98) · [会话执行交互](../../ui/components/conversation-execution.md#shell-原生用途说明) · [当前权威](../../decisions/CURRENT.md)

<a id="r1-review"></a>

## 6. R1 评审问题与处置

- **P1 · 来源与保存（R1 §1.1、§1.5）。** 私有工具名会漏掉正例，后续帧也会省略参数。按普通执行调用取首个有效说明，并保留在格式 4 预览。
- **P1 · 行、组头与渠道（R1 §1.3–§1.6）。** 修改共享标题会把模型文本带入对外输出。桌面在同一入口为行和折叠组头选择说明，Web 与飞书沿用共享标题，授权依据留在审批区。
- **P2 · 输入与文本（R1 §0、§1.2）。** Claude 可省略说明，换行两侧的词也可能粘连。分别回放有值和缺值事件，按 §1.2 处理空白与截断。
- **P2 · 文件行与文档（R1 §1.3、D98）。** 文件操作与命令已有各自标题。保留专用文件行，待实施时更新契约与 Shell 行文档。

## 7. R4 评审问题与处置

- **P1 · 运行步骤可见性（R4 §2）。** 两处 P1 都只发生在命令超出 16 KiB 预览、运行中被当作通用标题隐藏的情形，现在同样隐藏。R5 不改共享过滤和 Core `visible_tool`，对外输出因此不受影响；该步骤结束后照常显示说明。
- **P1 · 预览预算（R4 §2）。** 不给说明预留预算，沿用现有优先级，命令预览先于说明写入，不会被挤掉。
- **P2 · Web 入口与文档（R4 §3、§5）。** 区分 Host Web 与 LAN 只读执行台；实施时同步基础不变量的 Shell 标题规则。
- **P2 · 悬停与字体（R4 §1.3）。** 只改工具行悬停，组头悬停沿用现状，不需要额外传出组头选中的命令。字体按标题实际来源判断，阅读摘要保持代码字体。
- **P2 · 世界地图（R4 §1.3）。** 显示说明时按纯文本截断，不拼命令和输出。

## 8. R5 评审问题与处置

- **P1 · 重复终态覆盖首句说明（R5 §2）。** 不为说明在 Core 加例外。R6 取消“首值”规则，说明与命令等字段一样以同一调用最近一次非空值为准，实时与重开一致；25 份实测样本没有同一调用的说明冲突。
- **P2 · 说明只剩 `…`（R5 §2）。** 说明复用 `input` 的整串写入判断，优先级不变，放不下就省略。
- **P2 · 过滤范围与 D98（R5 §2、D98）。** “结束后才出现”限定为现有过滤已隐藏的通用标题步骤；D98 与版本概览同步到 R6。

## 9. R6 评审问题与处置

- **P1 · 重报序列与预算边界（R6 §2）。** 均为构造或极端边界，后果只是换一句原生说明或回退命令，列入 §2.1，不改 Core。
- **P2 · 完成后补报的类别（R6 §1.1）。** 同列入 §2.1。
- **P2 · 结构化调研的过期首值策略。** 已从 `evidence.json` 的 `displayScope` 删除。

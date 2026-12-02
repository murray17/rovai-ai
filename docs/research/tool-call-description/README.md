# 工具调用原生说明调研

| 智能体 | 协议 | 命令工具说明字段 | 其它工具说明字段 | 证据等级 | 版本 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| CodexCli | app-server v2 / JSON-RPC | 普通调用无；提权 justification | commandActions 为解析结果 | real-run / schema / source | 0.170.0 | 沿用原标题，审批理由专用 |
| Pi | Pi RPC / JSONL | 无 | 读／写／编辑／搜索无 | real-run / schema / source | 1.1.0 | 沿用原标题，结束省略 args |
| OpencodeCli | ACP | 1.14.19 源码 rawInput.description；两版实测缺值 | 文件／搜索无；子代理有 | real-run / schema / source | 2.3.2 / 1.18.30 | 按实际字段显示，旧版源码有字段，两版实测缺值 |
| KiloCli | ACP | rawInput.description? | 文件／搜索无；task 有 | real-run / schema | 7.8.27 | 按原生字段显示，按 execute 取完整更新 |
| GooseCli | ACP | 普通 shell 未见 | write／edit／tree 等无；其它扩展未核实 | real-run / schema / source | 1.60.1 | 沿用原标题，两次均用 shell |
| CopilotCli | ACP | rawInput.description | read 未见；旧版 task 有 | real-run | 1.0.114 | 按原生字段显示，按 execute、command、description 取值 |
| ClaudeCodeCli | stream-json | input.description? | Agent／Monitor／Workflow 有；文件／搜索无 | real-run / schema | 2.1.311 | 按原生字段显示，可省略，可与命令矛盾 |
| ClineCli | ACP | 未见；commands[] | 读／编辑／搜索无；submit 有结果摘要 | real-run / schema | 3.0.76 | 沿用原标题，命令是数组 |
| CommandCodeCli | ACP | rawInput.description? | 文件／搜索无；monitor_command 有 | real-run / schema / source | 1.88.5 | 按原生字段显示，按 execute、command、description 取值 |
| KiroCli | ACP | 模型 summary?；ACP 未核实 | fs_read／fs_write 有 summary?；grep／glob 无 | schema | 2.37.1 | 显示原命令，summary 仅在工具定义核实 |
| QoderCli | ACP | rawInput.description | Read 未见；子代理另计 | real-run | 1.1.81 | 按原生字段显示，开始有，后续省略 |
| CodebuddyCli | ACP | rawInput.description? | Read 未见；写／编辑／搜索定义无 | real-run / schema | 2.180.0 | 第 4 帧首次满足共享 ACP 规则 |
| QwenCode | ACP | rawInput.description? | 文件／搜索无 | real-run / schema | 0.28.0 | 按原生字段显示，开始有，完成省略 |
| TraeCnCli | ACP | 普通未见；授权 rawInput.reason | read 未见；其余未核实 | real-run | 0.217.0 | 沿用原标题，reason 仅在授权 |
| CursorAgent | ACP（产品目标） | 未核实 | 未核实 | unavailable | 2025.09.18-7ae6800 | 沿用原标题，ACP 工具字段未核实 |
| KimiCodeCli | ACP | rawInput.description? | 文件／搜索无；Agent／AgentSwarm 有 | real-run / schema | 2.6.3 | 按原生字段显示，按 execute 取结构化更新 |
| MinimaxCodeCli | ACP | rawInput.description? | 读／写／搜索无；task 有 | real-run / schema / source | 0.6.12 | 第 1 帧报告 execute，第 2、3 帧给出说明 |
| HermesCli | ACP | terminal 无 | 读／写／编辑／搜索定义无 | real-run / source | 0.23.0 | 沿用原标题，正文是命令回显 |
| GrokBuild | ACP | rawInput.description | read_file 未见 | real-run | 1.0.89 | 第 2 帧首次报告顶层 kind=execute |
| DeepseekHarness | ACP | rawInput.description 必填 | 读／写／编辑／搜索无；委派有 | real-run / schema / source | 0.2.1-alpha.1 | 按原生字段显示，bash 实测，pwsh 仅有定义 |
| ZcodeApp | ZCode app-server / NDJSON | payload.input.description? | 读／写／编辑／搜索无 | real-run / source / schema | 0.17.1 | 按原生字段显示，原生事件经桥接 |
| AntigravityApp | agy print / stream-json | 模型 toolSummary；事件未核实 | 官方文件／搜索工具表未列 | schema / source | 1.5.20 | 显示原命令，toolSummary 仅在工具定义核实 |

2026-12-01 在 macOS arm64 调查了基线 `bcdaf67e4` 的全部 22 个适配器。19 个取得原生工具事件，12 个在普通命令参数中实测到用途，全部纳入同一次交付。其余适配器也有明确的取值或回退行为。下方的 25 个 JSONL 共 188 条脱敏事件，可逐行喂给相应协议的解码器。证据等级按所支持的事实使用，必填性和工具身份均与是否实测到一条非空文本分开记录。[结构化证据、模型参数表与样本 SHA-256](evidence.json) · [适配器清单](../../../crates/rovai-core/src/agent_profile.rs)

## 取证方法与读表约定

先核对仓库的执行、问卷、usage fixture 和已有 Runtime 研究，再使用隔离 HOME、XDG、临时目录、user-data、Skill 库和一次性工作区直接与 CLI 通信。工作区里仅有内容为 `sample marker` 的 `sample.txt`。用临时配置连接可用的原生登录或提供方，进程对用户主目录、安装目录的写入受限。没有启动日常 Electron 实例或更改全局配置。版本取发布物、CLI 版本或原生 initialize.agentInfo。Command Code 和 OpenCode 1.x 使用临时目录中的官方发布物。[本地隔离工作流](../../development/local-workflow.md) · [既有测试样本](../../../crates/rovai-core/tests/fixtures) · [既有子代理调查](../runtime-subagents-2026-10-31/README.md)

最小任务是执行字面命令 `pwd`，再用原生工具读取 `sample.txt`，缺少文件工具时运行 `cat sample.txt`。重复轮次请模型在工具已提供相应参数时填写短句，另对 Claude 定向检查省略和多行。ACP 客户端逐行执行 initialize、session/new、session/prompt，记录工具通知及实际出现的权限请求。Pi 发送 RPC prompt，Codex 使用 thread/start、turn/start，ZCode 用原生会话协议，Claude 使用 stream-json 输出。文中的频率仅指对应轮次。

表中参数后的问号表示已核实可省略；未标问号的实测字段仍须以逐项必填性说明为准。表中的 `rawInput` 是普通 ACP `session/update.params.update.rawInput`。下文用 `U` 表示这层 update，`P` 表示授权请求的 `session/request_permission.params.toolCall`。初始通知、更新和终态可以只发部分字段。ACP 的 title 是面向人的必备初始标题，更新中的 title、kind、rawInput 等均可省略。只有结构化模型输入或明确的工具 schema 能证明用途来自模型。权限理由、工具注册说明、结果正文分别按原语义解释。[ACP 工具调用规范](https://agentclientprotocol.com/protocol/v1/tool-calls)

`real-run` 指真实 CLI 与模型会话的原生工具帧；`source` 指固定源码或发布实现；`schema` 指工具定义或 CLI 实际提供给模型的参数表；`unavailable` 表示当前不能核实。额外的 loopback 取样只读取模型请求的工具名、参数名和 required，不计入实跑。文件只保留与身份、输入和生命周期相关的事件及字段，按文件一致替换 ID 与私人路径，略去私有推理、对话、无关元数据及部分重复片段。缺少测试样本的阶段一律记为未核实。

长度按原始字段的 Unicode 标量计。常规正例都是 23–38 个标量的单行英文。本次另让 Claude 用 `pwd` 携带两行带路径的说明，第一行却说要读取文件，第二行带公开演示标记。由此可直接验证多行、路径以及命令与说明不一致。没有向模型提供真实秘密。各家的模型可在自由文本中写入路径或敏感内容；其它适配器的多行接受程度和服务端硬上限均未核实。200 个标量是拟议展示限额。[Claude 定向实测](fixtures/claude-multiline.jsonl)

## CodexCli

app-server v2 / JSON-RPC，版本 0.170.0。入口为 `codex app-server`。适配位置见 [codex.rs · normalize_event](../../../crates/rovai-core/src/codex.rs)。

**命令与阶段**　`exec_command → commandExecution`。item/started、item/completed 携带 params.item.command；增量为 item/commandExecution/outputDelta。扩大沙箱权限的模型参数是 exec_command.justification，可选的通知参数 item/commandExecution/requestApproval.params.reason 属审批协议。 本配置的模型 schema 没有普通用途字段。 正常完成仍有 command，没有用途；本轮未触发原生审批。

**其它工具与标题**　本轮通过 cat sample.txt 读文件。commandActions 是命令分类，fileChange 暴露变更，两者均无已核实的模型用途字段。 命令、解析出的读文件动作和审批 reason 各有自己的语义。

**证据与边界**　`real-run` / `schema` / `source`。没有可测的普通用途文本，长度、多行和内容边界未核实。 以本机 app-server generate-json-schema 生成的 v2/CommandExecutionRequestApprovalParams.json 及 ThreadItem 为准。 保留命令或已验证的文件事实。

证据见 [codex.jsonl](fixtures/codex.jsonl) · [官方 app-server 协议](https://developers.openai.com/codex/app-server/) · [exec_command.rs（固定提交）](https://github.com/openai/codex/blob/9873cba8ce6d14e650e12cdc0dddd159ae6613d7/codex-rs/core/src/tools/handlers/unified_exec/exec_command.rs)。

## Pi

Pi RPC / JSONL，版本 1.1.0。入口为 `pi --mode rpc`。适配位置见 [pi.rs · normalize_event](../../../crates/rovai-core/src/pi.rs)、[pi/host.rs](../../../crates/rovai-core/src/pi/host.rs)、[pi/managed-host.ts](../../../crates/rovai-core/src/pi/managed-host.ts)。

**命令与阶段**　`bash`。tool_execution_start.args.command；tool_execution_update 为输出，tool_execution_end 以相同 toolCallId 收口。 模型 bash schema 仅 command、timeout。 结束事件省略 args。

**其它工具与标题**　实测 read 的 args.path；本轮模型获得 bash/read/edit/write，已发布包的 grep/find 也没有逐调用说明参数。 工具定义的顶层 description 是静态文案；args 才是本次输入。

**证据与边界**　`real-run` / `schema` / `source`。没有可测的普通用途文本，长度、多行和内容边界未核实。 包内 dist/core/tools/{bash,read,edit,write,grep,find}.js。 当前版本的模型 Bash 参数没有用途。

证据见 [pi.jsonl](fixtures/pi.jsonl) · [@earendil-works/pi-coding-agent@1.1.0](https://www.npmjs.com/package/@earendil-works/pi-coding-agent/v/1.1.0) · [pi-runtime-research.md](../pi-runtime-research.md)。

## OpencodeCli

ACP，版本 2.3.2 / 1.18.30。入口为 `opencode acp`。适配位置见 [opencode_compat.rs](../../../crates/rovai-core/src/opencode_compat.rs)、[acp.rs · public_acp_shell_command](../../../crates/rovai-core/src/acp.rs)。

**命令与阶段**　实测的 2.3.2 使用 shell，1.18.30 使用 bash。普通开始可只有 cwd，更新给出 rawInput.command，这两版在本次配置的模型 schema 中均无 description，终态也省略 rawInput。1.14.19 的固定源码要求 Bash 输入含 description，ACP 将 bash 分类为 execute，并在 running、completed 和 error 更新中将 part.state.input 放入 rawInput。该版本的正向传递属于源码证据。

**其它工具与标题**　两版 read/edit/write/grep/glob 的已捕获 schema 无用途；2.x subagent.description、1.x task.description 是委派任务参数。 title 可从工具名变为命令或路径。

**证据与边界**　`real-run` / `schema` / `source`。两份实跑均无可测的用途字符串，长度、多行与内容边界未核实。这两份 fixture 按共享 ACP 规则都显示原命令。

证据见 [opencode-v2.jsonl](fixtures/opencode-v2.jsonl) · [opencode-v1.jsonl](fixtures/opencode-v1.jsonl) · [bash.ts（固定提交）](https://github.com/anomalyco/opencode/blob/92c005866b99240a63b11602f3ffb541f844c257/packages/opencode/src/tool/bash.ts) · [agent.ts（固定提交）](https://github.com/anomalyco/opencode/blob/92c005866b99240a63b11602f3ffb541f844c257/packages/opencode/src/acp/agent.ts)。

## KiloCli

ACP，版本 7.8.27。入口为 `kilo acp`。适配位置见 [kilo.rs · configure_command](../../../crates/rovai-core/src/kilo.rs)、[acp.rs](../../../crates/rovai-core/src/acp.rs)。

**命令与阶段**　`bash`。字段为 `params.update.rawInput.description`。开始只有 rawInput.cwd；in_progress 的 rawInput.command 和 description 可同时到达。 可选。两轮相同任务分别有、无说明，schema 仅要求 command。 终态省略 rawInput，title 可能改为说明。

**其它工具与标题**　read/edit/write/grep/glob 无该模型参数；task.description 为子代理必填项。 goal_report.reason 是目标状态理由。 固定开场工具名只认身份；后续 title 实测可为 pwd 或用途句。

**证据与边界**　`real-run` / `schema`。正例长度为 36 个标量。实测均为单行；上游硬上限、对多行的处理未核实。 同一调用显式报告 execute，完整更新给出命令与用途。

证据见 [kilo.jsonl](fixtures/kilo.jsonl) · [kilo-omitted.jsonl](fixtures/kilo-omitted.jsonl)。

## GooseCli

ACP，版本 1.60.1。入口为 `goose acp`。适配位置见 [goose.rs · enrich_tool_update](../../../crates/rovai-core/src/goose.rs)、[acp.rs](../../../crates/rovai-core/src/acp.rs)。

**命令与阶段**　`developer.shell`。两个开始都含 rawInput.command；更新／结果给出输出。 本轮两次 shell 都无用途。同版官方 developer 工具参数表列出 command 和可选 timeout_secs。 终态省略 rawInput。

**其它工具与标题**　本轮以 cat 读取样本。v1.60.1 的 developer 工具表中 write、edit、tree 和 read_image 都没有用途参数；其它扩展及搜索未核实。 shell · pwd 和 shell · cat sample.txt 均是工具名与命令的组合。

**证据与边界**　`real-run` / `schema` / `source`。没有可测的普通用途文本，长度、多行和内容边界未核实。 实测没有独立的用途字段。

证据见 [goose.jsonl](fixtures/goose.jsonl) · [native-probe-1.59.0-macos-arm64.json](../goose-runtime/native-probe-1.59.0-macos-arm64.json) · [hooks.md（固定提交）](https://github.com/aaif-goose/goose/blob/b4e789ef5fd0243415243d7dfd9113c91b517c3c/documentation/docs/guides/context-engineering/hooks.md)。

## CopilotCli

ACP，版本 1.0.114。入口为 `copilot --acp --stdio`。适配位置见 [health.rs · configure_acp_command](../../../crates/rovai-core/src/health.rs)、[acp.rs](../../../crates/rovai-core/src/acp.rs)。

**命令与阶段**　`原生 execute（帧未给出工具名）`。字段为 `params.update.rawInput.description`。tool_call/pending 的 rawInput 同时有 command 和 description；中间有输出更新。 本轮有；是否必填、审批阶段是否复述未核实。 后续及完成帧省略 rawInput。

**其它工具与标题**　实测 read 只有 rawInput.path；编辑、搜索未核实。已有 1.0.105 的 task.description 属委派任务。 本轮 title 与模型输入句相同，另一个 title 是 Viewing 加路径。

**证据与边界**　`real-run`。开始帧同时给出 `kind=execute`、`command=pwd` 和 24 个标量的 `description`，读取帧的 `kind=read`。这两个调用各有自己的 `toolCallId`，命令用途可保留到对应终态。多行和上游硬上限未核实。

证据见 [copilot.jsonl](fixtures/copilot.jsonl) · [既有子代理取证](../runtime-subagents-2026-10-31/README.md)。

## ClaudeCodeCli

stream-json，版本 2.1.311。入口为 `claude -p --output-format stream-json --verbose --include-partial-messages`。适配位置见 [claude.rs · public_claude_tool_input](../../../crates/rovai-core/src/claude.rs)、[claude.rs · claude_tool_started](../../../crates/rovai-core/src/claude.rs)、[claude_permission.rs](../../../crates/rovai-core/src/claude_permission.rs)。

**命令与阶段**　`Bash`。字段为 `message.content[i].input.description`。stream_event 的 event.type=content_block_start 时，event.content_block.input 可为 {}，input_json_delta.partial_json 是片段。完整 assistant.message.content[i].input 给出 command 和 description。本样本完整 assistant 在 content_block_stop 之前。控制请求的 control_request.request.input.description 已被适配器作为可选审批原因读取。 同版本实测有、无两种，模型 schema 仅要求 command。SDK 建议简单命令用短句，没有硬字符上限。 user.message.content[j] 的 tool_result 靠 tool_use_id 关联，不重发说明。

**其它工具与标题**　本轮 Read 只有文件参数；模型 Agent.description 为必填，现有委派标题已使用。标准 SDK 的 Read/Edit/Write/Grep/Glob 没有同类参数。 同一模型请求的 Monitor、Workflow 也有 description，SendMessage.summary 是消息摘要，均不在 Bash 白名单。 适配器把命令活动命名为 Bash。审批既有 reason 可取工具输入的 description。

**证据与边界**　`real-run` / `schema`。正例长度为 35、52 个标量。对照有换行、路径及与命令不符的措辞。 SDK 0.3.232 的 sdk-tools.d.ts/BashInput 与本机 CLI 实际提供给模型的参数表分开核对。 另两次对照均只执行 pwd。一轮按提示省略可选参数，另一轮按提示传两行说明，第一行声称读取 /workspace/sample.txt，第二行含公开的演示标记 DEMO_ONLY。这是真实协议里的定向反例。 使用完整 Bash 原生输入，命令、审批和子代理分别保留现有用途。

证据见 [claude.jsonl](fixtures/claude.jsonl) · [claude-multiline.jsonl](fixtures/claude-multiline.jsonl) · [claude-omitted.jsonl](fixtures/claude-omitted.jsonl) · [@anthropic-ai/claude-agent-sdk@0.3.232](https://www.npmjs.com/package/@anthropic-ai/claude-agent-sdk/v/0.3.232)。

## ClineCli

ACP，版本 3.0.76。入口为 `cline --acp`。适配位置见 [health.rs · configure_acp_command](../../../crates/rovai-core/src/health.rs)、[cline.rs · enrich_tool_update](../../../crates/rovai-core/src/cline.rs)、[acp.rs](../../../crates/rovai-core/src/acp.rs)。

**命令与阶段**　`run_commands`。先见 pending 的 tool_call_update，授权 params.toolCall.rawInput.commands，再见 tool_call 及完成。 3.0.76 附带 @cline/core 0.2.2 的 RunCommandsInputSchema 和兼容 union 只描述 commands，其结构化成员为 command/args，无用途字段。 完成帧省略 rawInput。

**其它工具与标题**　read_files 实测 files[].path；core/dist/extensions/tools/schemas.d.ts 的 ReadFilesInput、EditFileInput、ApplyPatchInput、SearchCodebaseInput 均无用途参数。SubmitInput.summary 属提交结果。 run_commands: pwd 和 read_files 加参数是显示标题。

**证据与边界**　`real-run` / `schema`。没有可测的普通用途文本，长度、多行和内容边界未核实。 保留原有命令数组／文件呈现。

证据见 [cline.jsonl](fixtures/cline.jsonl) · [cline@3.0.76](https://www.npmjs.com/package/cline/v/3.0.76) · [@cline/core@0.2.2](https://www.npmjs.com/package/@cline/core/v/0.2.2)。

## CommandCodeCli

ACP，版本 1.88.5。入口为 `command-code acp`。适配位置见 [health.rs · configure_acp_command](../../../crates/rovai-core/src/health.rs)、[command_code_acp.rs · enrich_tool_update](../../../crates/rovai-core/src/command_code_acp.rs)、[acp.rs](../../../crates/rovai-core/src/acp.rs)。

**命令与阶段**　`shell_command（在此 ACP 帧无独立名称）`。字段为 `params.update.rawInput.description`。开始的 rawInput 含 command、description、cwd；运行中随后只发输出／状态。 1.88.5 工具目录列为可选，建议 5–10 词。本次有值，授权复述未核实。 中间和完成帧省略 rawInput。

**其它工具与标题**　实测 read_file 只有 file_path。1.88.5 发布物 dist/bundled/command-code-knowledge/reference/tools.md 的 read_file、write_file、edit_file、glob、grep 均无用途参数；monitor_command 和 Windows powershell 接受可选 description，线上形态未核实。 Shell: pwd 和 Read: 路径是面向人的可变标题。

**证据与边界**　`real-run` / `schema` / `source`。开始帧的 `command=pwd` 对应 37 个标量的用途。1.88.5 的发布包将 shell_command、monitor_command、kill_shell 等都映射为 execute。拟议展示以同一对象里的命令和用途为准；只有任务 ID 的查询或终止操作沿用原标题。多行和上游硬上限未核实。

证据见 [command-code.jsonl](fixtures/command-code.jsonl) · [command-code@1.88.5](https://www.npmjs.com/package/command-code/v/1.88.5) · [旧版 headless 实测](../command-code-runtime/real-byok-smoke-2026-09-25.md)。

## KiroCli

ACP，版本 2.37.1。入口为 `kiro-cli acp --agent <managed-agent>`。适配位置见 [health.rs · configure_acp_command](../../../crates/rovai-core/src/health.rs)、[acp.rs](../../../crates/rovai-core/src/acp.rs)。

**命令与阶段**　`execute_bash`。字段为 `execute_bash.input_schema.properties.summary`。隔离登录未能得到工具帧；params.update.rawInput.summary、各阶段与授权请求均未核实。 schema 为 string，仅 command 必填。 未核实。

**其它工具与标题**　安装包 fs_read 的可选 summary 描述本批操作目的，fs_write.summary 描述变更或原因；grep/glob 的参数表无 summary。四者的 ACP 可见性未核实。 schema 中参数的静态说明不证明 ACP title 或任何逐调用的值。

**证据与边界**　`schema`。没有可测的普通用途文本，长度、多行和内容边界未核实。 本机 Kiro CLI.app/Contents/MacOS/kiro-cli-chat 中嵌入的工具字典，按工具名读 input_schema.properties 和 required。 `summary` 仅作模型参数记录。普通事件传输未核实，R3 显示原命令。

证据见 [Kiro 内置工具参考](https://kiro.dev/docs/cli/reference/built-in-tools/)。

## QoderCli

ACP，版本 1.1.81。入口为 `qodercli --acp`。适配位置见 [health.rs · configure_acp_command](../../../crates/rovai-core/src/health.rs)、[acp.rs](../../../crates/rovai-core/src/acp.rs)。

**命令与阶段**　`Bash`。字段为 `params.update.rawInput.description`。tool_call/pending 带 command、description、dir_path 等。 本轮有，必填性及授权阶段未核实。 in_progress 和完成不带 rawInput。

**其它工具与标题**　Read 有 file_path、分页等，没有用途；编辑、搜索未核实。历史子代理记录仅用于辨别不同工具。 命令标题实际为 pwd，Read 标题为 Read 加路径。

**证据与边界**　`real-run`。正例长度为 35 个标量。实测均为单行；上游硬上限、对多行的处理未核实。 原生私有元数据给出 Bash 身份。

证据见 [qoder.jsonl](fixtures/qoder.jsonl) · [既有子代理取证](../runtime-subagents-2026-10-31/README.md)。

## CodebuddyCli

ACP，版本 2.180.0。入口为 `codebuddy --acp`。适配位置见 [health.rs · configure_acp_command](../../../crates/rovai-core/src/health.rs)、[acp.rs](../../../crates/rovai-core/src/acp.rs)。

**命令与阶段**　`Bash`。字段为 `params.update.rawInput.description`。正例第 1 帧是 `other`。第 3 帧有 `command` 和 `description`，但省略 `kind`。同一 ID 的第 4 帧才报告 `execute`，并带参数完整标志。`session/request_permission.params.toolCall.rawInput` 可重复该句。 实测同版本两轮一有一无。已发布 Bash 定义把 description 标为 optional。 终态省略 rawInput。

**其它工具与标题**　Read 的完整参数为 file_path。发布包 dist/codebuddy.js 中 Write/Edit/Glob/Grep 的工具参数对象没有 description；历史样本记录了独立的 Agent 工具。 初始标题是 Bash，参数齐备时显示反引号包围的命令。

**证据与边界**　`real-run` / `schema`。正例长度为 36 个标量。实测均为单行；上游硬上限、对多行的处理未核实。 第 4 帧按共享 ACP 规则取值，私有完整标志仅作取证对照。

证据见 [codebuddy.jsonl](fixtures/codebuddy.jsonl) · [codebuddy-omitted.jsonl](fixtures/codebuddy-omitted.jsonl) · [既有子代理取证](../runtime-subagents-2026-10-31/README.md) · [@tencent-ai/codebuddy-code@2.180.0](https://www.npmjs.com/package/@tencent-ai/codebuddy-code/v/2.180.0)。

## QwenCode

ACP，版本 0.28.0。入口为 `qwen --acp`。适配位置见 [health.rs · configure_acp_command](../../../crates/rovai-core/src/health.rs)、[acp.rs](../../../crates/rovai-core/src/acp.rs)。

**命令与阶段**　`run_shell_command`。字段为 `params.update.rawInput.description`。开始／in_progress 的 tool_call 同时有 rawInput.command 与 description。 模型参数表仅要求 command，description 可选。 终态只保留身份和结果，省略 rawInput。

**其它工具与标题**　read_file、edit、write_file、glob、grep_search 的模型 schema 都没有逐调用用途字段。 title 组合命令、目录、超时和可选用途。

**证据与边界**　`real-run` / `schema`。正例长度为 35 个标量。实测均为单行；上游硬上限、对多行的处理未核实。 工具名与内置来源同时可验。

证据见 [qwen.jsonl](fixtures/qwen.jsonl)。

## TraeCnCli

ACP，版本 0.217.0。入口为 `traecli acp serve`。适配位置见 [health.rs · configure_acp_command](../../../crates/rovai-core/src/health.rs)、[acp.rs · public_acp_shell_command](../../../crates/rovai-core/src/acp.rs)。

**命令与阶段**　`原生 execute`。普通开始只带 command/cwd；沙箱执行失败后重试，session/request_permission.params.toolCall.rawInput.reason 给出审批理由并在 content[].content.text 复述。 本次普通帧均无用途字段；授权 reason 是否必填未核实。 完成帧不带 rawInput。

**其它工具与标题**　读文件传 file_path；编辑、搜索未核实。Core 兼容 Command 大写键，仅用于提取命令。 title 是命令，授权文本还可包含拟议的权限规则。

**证据与边界**　`real-run`。没有可测的普通用途文本，长度、多行和内容边界未核实。 审批理由不能充当普通命令的用途。

证据见 [trae.jsonl](fixtures/trae.jsonl) · [trae-cli-runtime](../trae-cli-runtime/README.md)。

## CursorAgent

ACP（产品目标），版本 2025.09.18-7ae6800。入口为 `cursor-agent acp`。适配位置见 [health.rs · configure_acp_command](../../../crates/rovai-core/src/health.rs)、[acp.rs](../../../crates/rovai-core/src/acp.rs)。

**命令与阶段**　`未核实`。本机对应 Cursor 的可执行文件帮助仅提供 print/stream-json；调用 acp 没有得到初始化或工具帧。 未核实。 未核实。

**其它工具与标题**　读、写、搜索均未核实。 没有本机 ACP 工具帧可用于区分标题来源。

**证据与边界**　`unavailable`。没有可测的普通用途文本，长度、多行和内容边界未核实。 仓库已有更新版本的 ACP 可行性研究；初始化或另一套 print 协议不能证明本次字段。 本机未取得产品消费的 ACP 工具帧，展示沿用现有公开命令或工具标题。

证据见 [cursor-agent-runtime-research.md](../cursor-agent-runtime-research.md)。

## KimiCodeCli

ACP，版本 2.6.3。入口为 `kimi acp`。适配位置见 [health.rs · configure_acp_command](../../../crates/rovai-core/src/health.rs)、[acp.rs](../../../crates/rovai-core/src/acp.rs)。

**命令与阶段**　`Bash`。字段为 `params.update.rawInput.description`。pending 无 rawInput；更新的 content[].content.text 可是渐进 JSON 片段，授权也可能带文本。in_progress 的结构化 rawInput 才有完整 command 和可选 description。 模型 schema 只要求 command；两轮一有一无。 完成帧省略 rawInput。

**其它工具与标题**　Read/Edit/Write/Grep/Glob 均无该模型参数；Agent.description 是委派必填参数。 AgentSwarm 也接受 description。 Bash 后的 Running: pwd 属动态显示标题，不能用作说明。

**证据与边界**　`real-run` / `schema`。正例长度为 37 个标量。实测均为单行；上游硬上限、对多行的处理未核实。 同一调用显式报告 execute，取结构化更新中的命令与用途。

证据见 [kimi.jsonl](fixtures/kimi.jsonl) · [kimi-omitted.jsonl](fixtures/kimi-omitted.jsonl) · [kimi-code-runtime-research.md](../kimi-code-runtime-research.md)。

## MinimaxCodeCli

ACP，版本 0.6.12。入口为 `mcode acp`。适配位置见 [health.rs · configure_acp_command](../../../crates/rovai-core/src/health.rs)、[acp.rs · enrich_paired_tool_message](../../../crates/rovai-core/src/acp.rs)。

**命令与阶段**　`bash`。字段为 `params.update.rawInput.description`。正例第 1 帧声明 `kind=execute`，没有 `rawInput`。同一调用的第 2、3 帧分别为 `in_progress`、`completed`，都传 `rawInput.command` 和 `description`，都省略 `kind`。Core 还支持该适配器完整 JSON 字符串形态及独立权限 ID。 0.6.12 发布物有多组 bash 定义：带说明的那组使用 R.Optional(R.String(...))，另两组只有 command/timeout。本次实测有值，不能推广到每种配置。 本次终态重发，不能要求每帧都有。

**其它工具与标题**　read 实测传 path。0.6.12 内置 read/write/grep/glob 多组 schema 均无用途参数，task 有 description；编辑工具此次未在模型请求或协议中核实。 开场 title=bash；身份可从独立 name 获得。

**证据与边界**　`real-run` / `schema` / `source`。正例长度为 38 个标量。实测均为单行；上游硬上限、对多行的处理未核实。 发布包 @minimax-ai/code 0.6.12 的 chunks/chunk-47KWM23C.js，按各组 name=bash、schema 和 description 对应的 Optional 定义核对。 共享 ACP 规则按该 ID 沿用已报告的类别，第 2 帧即可取值。

证据见 [minimax.jsonl](fixtures/minimax.jsonl) · [既有子代理取证](../runtime-subagents-2026-10-31/README.md) · [minimax-code-runtime](../minimax-code-runtime/README.md)。

## HermesCli

ACP，版本 0.23.0。入口为 `hermes acp`。适配位置见 [hermes.rs · configure_command](../../../crates/rovai-core/src/hermes.rs)、[acp.rs](../../../crates/rovai-core/src/acp.rs)。

**命令与阶段**　`terminal`。工具开始的 content[0].content.text 是 $ pwd；终态 content 为输出。普通开始和完成均未见 rawInput。 安装源码的 terminal 参数无用途；授权提示有独立风险说明。 无该参数可补。

**其它工具与标题**　实测 read_file: sample.txt；同版本 tools/file_tools.py 的 read_file、write_file、patch、search_files 参数均无逐调用用途。 terminal: pwd、read_file: sample.txt 均由工具名及实参得到。

**证据与边界**　`real-run` / `source`。没有可测的普通用途文本，长度、多行和内容边界未核实。 保持 Hermes 的既有标题和授权呈现。

证据见 [hermes.jsonl](fixtures/hermes.jsonl) · [terminal_tool.py（固定提交）](https://github.com/NousResearch/hermes-agent/blob/2bd378ed1b8d6bf2192cb26e0a55ff3091e6bd19/tools/terminal_tool.py) · [file_tools.py（固定提交）](https://github.com/NousResearch/hermes-agent/blob/2bd378ed1b8d6bf2192cb26e0a55ff3091e6bd19/tools/file_tools.py) · [permissions.py（固定提交）](https://github.com/NousResearch/hermes-agent/blob/2bd378ed1b8d6bf2192cb26e0a55ff3091e6bd19/acp_adapter/permissions.py)。

## GrokBuild

ACP，版本 1.0.89。入口为 `grok --no-auto-update agent --no-leader stdio`。适配位置见 [health.rs · configure_grok_acp_command](../../../crates/rovai-core/src/health.rs)、[acp.rs](../../../crates/rovai-core/src/acp.rs)。

**命令与阶段**　`run_terminal_command`。字段为 `params.update.rawInput.description`。第 1 帧带命令和说明，类别仅在私有元数据里。第 2 帧同时报告顶层 `kind=execute` 和两项输入，满足共享规则。其后是输出与状态。 本轮有，必填性和授权阶段未核实。 后续 in_progress 与终态省略 rawInput。

**其它工具与标题**　read_file 的参数是 target_file 及读取范围；编辑、搜索未核实。 Execute 加反引号命令、Run Command 标签均独立于模型的参数。

**证据与边界**　`real-run`。正例长度为 36 个标量。实测均为单行；上游硬上限、对多行的处理未核实。 样本中的命名空间与工具名可辅助核对来源。

证据见 [grok.jsonl](fixtures/grok.jsonl) · [grok-build-runtime-research.md](../grok-build-runtime-research.md)。

## DeepseekHarness

ACP，版本 0.2.1-alpha.1。入口为 `dsh --profile acp`。适配位置见 [dsh.rs · tool_kind](../../../crates/rovai-core/src/dsh.rs)、[acp.rs · public_acp_tool_kind](../../../crates/rovai-core/src/acp.rs)。

**命令与阶段**　`bash`。字段为 `params.update.rawInput.description`。开始含 rawInput.command/description；扩大沙箱范围另有 rawInput.justification。权限帧本次仅关联 toolCallId；两个 failed 终态均无用途。 已发布 Bash 工具要求非空 string，建议 5–10 词，未规定硬字符上限。 失败终态省略 rawInput。

**其它工具与标题**　read 实测只有 file_path 并成功。发布包 dsh-tool-fs 的 read/write/edit、dsh-tool-fs-search 的 glob/grep 和 dsh-tool-str-replace-editor 均没有逐调用用途参数；dsh-tool-subagent 的委派工具有 description。dsh-tool-pwsh 定义必填 description，当前无对应实际 ACP 工具帧。 固定 title 仅用于识别 bash；justification 描述需要扩大权限的原因。

**证据与边界**　`real-run` / `schema` / `source`。正例长度为 23 个标量。实测均为单行；上游硬上限、对多行的处理未核实。 lib/index.js 的 bash.parameters 与非空校验；本轮 pwd 因嵌套沙箱和随后的拒绝升级而两次失败。 bash 的普通开始即有说明，失败样本覆盖权限边界。相同提取路径适用于既有映射识别的 pwsh；其说明由已发布 schema 佐证，未实跑。

证据见 [dsh.jsonl](fixtures/dsh.jsonl) · [@deepseek-ai/dsh-tool-bash@0.2.1-alpha.1](https://www.npmjs.com/package/@deepseek-ai/dsh-tool-bash/v/0.2.1-alpha.1) · [deepseek-harness-runtime](../deepseek-harness-runtime/README.md) · [@deepseek-ai/dsh-tool-fs@0.2.1-alpha.1](https://www.npmjs.com/package/@deepseek-ai/dsh-tool-fs/v/0.2.1-alpha.1) · [@deepseek-ai/dsh-tool-fs-search@0.2.1-alpha.1](https://www.npmjs.com/package/@deepseek-ai/dsh-tool-fs-search/v/0.2.1-alpha.1) · [@deepseek-ai/dsh-tool-pwsh@0.2.1-alpha.1](https://www.npmjs.com/package/@deepseek-ai/dsh-tool-pwsh/v/0.2.1-alpha.1)。

## ZcodeApp

ZCode app-server / NDJSON，版本 0.17.1。入口为 `ZCode.app 内 glm/zcode.cjs app-server`。适配位置见 [zcode/events.rs · tool_update](../../../crates/rovai-core/src/zcode/events.rs)、[acp.rs](../../../crates/rovai-core/src/acp.rs)、[application.rs · normalize_acp_event_with_completion](../../../crates/rovai-core/src/application.rs)。

**命令与阶段**　`Bash`。字段为 `params.payload.input.description`。原生 model.streaming 工具调用含 input.command/description；tool.updated 的 result 只有结果。桥在同 ID 下从原工具生成 toolName、kind、rawInput。 本轮有。0.17.1 内置 zcode.cjs 的 Bash 参数定义为 description: string().optional()；授权阶段未核实。 上游结果无 input；桥接终态可重放原输入。

**其它工具与标题**　实测 Read.input.file_path；同一发布包 zcode.cjs 中 Read/Write/Edit/Glob/Grep 的工具参数对象分别有文件路径和读取范围、content、old_string/new_string、pattern 等，无 description。 桥把 title 设为工具名 Bash/Read。

**证据与边界**　`real-run` / `source` / `schema`。正例长度为 35 个标量。实测均为单行；上游硬上限、对多行的处理未核实。 本机 ZCode.app/Contents/Resources/glm/zcode.cjs，Bash 的 H.object 及相邻文件／搜索工具参数表。 Bash 通过现有桥映射到 `kind=execute`，其后使用共享 ACP 规则。

证据见 [zcode.jsonl](fixtures/zcode.jsonl)。

## AntigravityApp

agy print / stream-json，版本 1.5.20。入口为 `agy --print <prompt> --output-format stream-json`。适配位置见 [antigravity.rs · normalize_antigravity_tool_step](../../../crates/rovai-core/src/antigravity.rs)。

**命令与阶段**　`run_command`。字段为 `run_command.toolSummary`。现有 Core 消费 event=step_update、step_update.step_type=tool、tool_name、state 和 tool_info.parameters.CommandLine。隔离 print 未通过登录；tool_info.parameters.toolSummary 是否存在、在哪个状态以及授权形态均未核实。 官方文档列出参数；必填性和频率未核实。 未核实。

**其它工具与标题**　官方列表的 read_file/write_file/edit_file/search_web 未列同名参数；其它工具及实际事件未核实。 toolAction 和工具名称都不能代替模型的 toolSummary。

**证据与边界**　`schema` / `source`。没有可测的普通用途文本，长度、多行和内容边界未核实。 模型工具说明及本机发布二进制的参数提示只证明上游使用这个名称。 `toolSummary` 仅作模型参数记录。普通事件传输未核实，R3 显示原命令。

证据见 [Antigravity CLI Hooks 工具参考](https://antigravity.google/docs/hooks?tab=cli)。

## 全部适配器的展示结论

22 个适配器共用一条展示规则。每条普通命令只看本次调用的参数，有非空说明就显示说明，没有就照常显示该条原命令。同一轮的命令可以分别采用两种显示方式。12 个适配器已有带说明的实测样本。Copilot 与 Command Code 的普通通知均报告 `kind=execute`，同一 `rawInput` 同时带命令和说明，`toolCallId` 把开始和结果关联起来。缺少独立工具名不影响展示这条命令的用途。[Copilot 实测](fixtures/copilot.jsonl) · [Command Code 实测](fixtures/command-code.jsonl)

ACP 从配对补全后的工具更新取值。MiniMax、CodeBuddy、Grok 的正例分别在第 2、4、2 帧首次满足条件。Command Code 的后续帧沿用同一调用补齐的说明。ZCode 复用现有 Bash 桥，DeepSeek 使用 `dsh::tool_kind` 的 `bash`／`pwsh` 映射。OpenCode 1.14.19 有源码支持，1.18.30 和 2.3.2 的实测配置缺值，显示原命令。[MiniMax](fixtures/minimax.jsonl) · [CodeBuddy](fixtures/codebuddy.jsonl) · [Grok](fixtures/grok.jsonl)

九个适配器按现有命令或工具标题展示。Codex、Pi、Goose、Cline、TRAE、Hermes 的实测普通命令没有用途。Kiro 的 `summary` 和 Antigravity 的 `toolSummary` 仅核实到模型工具定义，Cursor 的 ACP 工具字段也未核实。[完整取值与回退规则](../../versions/v1.72/tool-call-description-proposal.md)

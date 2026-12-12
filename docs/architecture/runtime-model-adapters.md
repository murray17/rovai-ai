---
document_type: architecture
architecture: runtime-model-adapters
authority: dsh-and-minimax-native-session-policies
status: accepted
last_updated: 2026-12-12
---

# DeepSeek Harness 与 MiniMax 的模型和执行边界

DeepSeek Harness 与 MiniMax 都通过共享 Check Manager 按模型读取参数。缓存和显式选模的共同规则见[Runtime 准入与产品目录](runtime-catalog-boundaries.md)。两者的参数字段、模型身份和运行会话分别由各自的原生协议解释。

[DeepSeek Harness](#deepseek-harness-acp) · [MiniMax 执行](#minimax-code-acp-实施边界) · [MiniMax 参数](#minimax-按目标参数发现)

## DeepSeek Harness ACP

DSH 使用 `dsh --profile acp`，最低 0.1.5-rc.2，分别记录 CLI 版本和 ACP agentInfo 桥接版本。目录来自原生 grouped configOptions，保留 Provider/model 的不透明 ID。Probe 使用原生 Home 和临时 cwd，不发送模型请求。成功初始化不证明密钥余额或模型可生成。ACP composition 持有自己的默认模型，交互入口的 agent-default-model 设置独立。BYOK 使用原生 llm-pi-ai Provider 和 ACP profile patch。

### 模型参数与显式选模

`reasoning_effort` 只归所选 Provider + Model，`dshOptionsResolved` 区分未读取、有选项与确认无选项。无业务输入的临时 Session 只查目标，校验返回的 `selectedModelId`。按安装、模型原生 ID、来源以及配置、实际环境、程序身份缓存参数；临时 cwd 不参与。成功及确认无档位均有 60 秒新鲜期，缓存命中和失败不会延长。目录与目标结果在同一事务逐模型合并，发布前重验身份，不复活已删除的模型。

`cacheOnly=true` 只校验本地指纹，返回 `not_required/deferred`。选择或重入参数页先用同身份缓存，再按需读取。页面离开、目标或代次变化时隔离迟到结果，用户已修改的草稿保留；结果只影响能力。用户确认切换模型可清理不适用的草稿值。失败保留历史与当前选择，重试由用户触发。

业务输入前核验模型及来源，选中后以完整响应替换 Session configOptions，再设置并验证显式强度。缺席强度清除旧选项，明确不支持的显式值报告错误。跟随默认表示删除 override，复用时由原生选模恢复模型默认。解析模型表达式和映射归 DSH。[按模型读取与刷新](runtime-catalog-boundaries.md#模型目录缓存与执行事实)

### 模型来源与原生配置导入

Probe 与执行共用 `dsh/models.mjs`。目录由 `session/new.configOptions` 给出。允许从标准 Web Profile 的 base/web-app bundles 补充，原生用户配置以完整 Provider 为优先边界，内置目录条目不视为用户配置。遇到不透明表达式只停止相应块的补充；自定义 Web bundle 不参加补充。凭据与表达式始终由 DSH 解析。

新式 Settings 的原生导入先保留私有非覆盖备份，等待原生导入 promise 完成并核对模型部分，再在进程内经 `Entry.update` 合并补充与 Responses 兼容默认值。缺少可靠完成信号则保留原生路径并诊断；旧式 Settings 无需等待。禁止写 Profile 的 `loader.update`、预先覆盖原生配置、读取 `settings.yaml.imported` 充当活动配置或代替 DSH 搬迁。仅未显式设置 `compat.supportsStrictMode` 的 `openai-responses` Provider 使用 true 默认值，使普通工具发送 `strict: false`；显式配置保持优先。[Responses 工具验收](../research/deepseek-harness-runtime/responses-tools-2026-10-04.md)

显式 `dshSource=native/web` 与成员选择、冻结 Run 一起保存，旧无标记选择保留原生语义。执行重验来源后再验证模型。业务输入前 Web 补充失败可撤销一次补充，保留原生模型、兼容修正、权限及 Bootstrap；已失效的 Web 选择不能换同名原生路由。输入后认证、限流或超时不换路由。准备及目录发布前重验输入，已取得的 Host 按其配置指纹复用，Web 模型文件计入摘要，非模型设置与临时路径不触发重建。[原生与 Web 模型验收](../versions/v1.72/implementation-plan.md#dsh-native-web-models)

### Session、权限与观测

共享 Fleet 拥有租约、回收与停止。真实 MCP 定义、权限、cwd、原生配置摘要影响进程兼容，Run-local MCP evidence 与 Session 模型不参与。精确 resume 不走 load 或 additionalDirectories。原生 Session 有进程锁，不兼容的空闲 Host 确认退出后才能启动 replacement；活跃 Host 等当前 Run 完成，回收失败阻断替换，不降级为 fresh。

Host 私有文件按 Native Session 绑定完整冻结 Bootstrap。官方 systemPrompt 在每个模型步骤读取并校验 Session/SHA-256。子代理不继承成员身份，原生 compaction 保留 System。原生 Skills 使用用户和项目路径，MCP 经 new/resume 的 scoped stdio/HTTP 追加，stdio 从冻结 PATH 解析绝对命令，同名覆盖隐藏旧 Server 的全部工具。原生 `sandbox_mode/approval_policy` 分别生效，仅停用会覆盖二者的交互式 preset。Core 原样展示实际审批，不按工具名、只读状态或注解补造授权。

私有只读 observer 按 Session/call 一次性消费，缺失、身份不匹配或重复消费时停止 Host。只投影已知工具类型、路径、退出事实及原生 write/edit 的完整状态。write 的 before 可显式为 null 以证明新增，edit 两侧须为受限字符串；缺字段、超限或没有实际变化时退为路径活动。bash/pwsh、read/read_image、write、edit、glob/grep、web_search、web_fetch、skill 映射通用活动，未知名保留 unknown/other。[文件变化架构](runtime-file-change-observation.md)

ACP usage_update 仅反映上下文占用；原生 committed assistant、自动压缩的逐调用数值由 observer 按 Session/turn/seq 归属，空闲手动压缩不会归入下一 Run。分别保留 uncached input、cache read/write、output 与 reasoning，缺失值和费用保持未知。[DSH 逐项实测](../research/deepseek-harness-runtime/acp-0.1.5-parity.md)

四个平台分别保留[目标机资格记录](../../qualification/runtime-platform/)。macOS x64 的晋升依据是[维护者的目标机验收确认](../../qualification/runtime-platform/macos-x64-deepseek-harness-v1.json)。

## MiniMax Code ACP 实施边界

官方 `@minimax-ai/code` 的 `mcode acp` 复用共享 ACP/Fleet、精确 Session、冻结输入、审批和 Built-in CLI。macOS arm64 为 Preview，macOS x64 使用维护者目标机确认，Linux x64 与 Windows x64 各有独立的 Qualified 记录。[Intel Mac](../../qualification/runtime-platform/macos-x64-minimax-code-v1.json)、[Linux](../../qualification/runtime-platform/linux-x64-minimax-code-v1.json)、[Windows](../../qualification/runtime-platform/windows-x64-minimax-code-v1.json)

私有 `--append-system-prompt-file` 把 Bootstrap 追加到原生 System，Host 持有文件。相同内容继续复用，变化时换 Host 并恢复同一 Session。digest 只用于 Host 兼容。原生 System 独立于压缩的消息历史，Dynamic Context、Steer 与同 Run 恢复继续使用冻结字节。Windows 私有目录使用 DACL，模型可见 Skill 路径可去掉多余 verbatim 前缀，冻结身份保留。

精确 Provider、模型及 variant 组合原样传 `session/set_config_option` 并校验 ACK。进程级 `permissionMode` 参与 Host 兼容，会话级 `default/plan` 由原生解释；plan 和工作区选择不会改写显式权限。new/resume/load 均不传原生拒绝的 additionalDirectories。permission ID 与 tool-call ID 不同，在同一 Session/Prompt 内按完整输入和名称唯一匹配，歧义拒绝。问卷不广告 elicitation form，原生可 dismiss；`questionnaire:` 权限选项优先返回 cancelled。局部取消后匹配且无错误的 end_turn 仍可无最终文字成功。[权限与输出实测](../research/minimax-code-runtime/full-parity-2026-10-16.md)

运行中输入仅在冻结版本已验证且当前 Prompt 已接受时用 `mcode/session/steer(text, clientRequestId)`。原生 steered ACK 与当前 Run/epoch 匹配才确认，未知不重发。插话后退役 Host，后继恢复同一 Session。图片插话用授权路径，MiniMax 不提供 Fast。普通输出只取原生 content，文件变化仅消费成功 Write 的 Boolean created 与 Write/Edit 的结果 patch，缺少完整依据退为路径级操作。[文件证据合同](../contracts/runtime-file-change-observation-v8.md)

Usage 从冻结 data root 的原生 SQLite 获取，按 Session/cwd/root 和只读 journal baseline 排除旧消息、子会话、重复及中止占位；短 Run 或尾部未观测数值保持未知。Session 累计费用单独显示。Skills 原址发现 `.minimax/.claude/.codex/.agents`，MCP 经 ACP Session 追加。[MiniMax 接入与目标机覆盖](../research/minimax-code-runtime/README.md)

## MiniMax 按目标参数发现

MiniMax 基础目录只读取初始 Session，选模与业务 Prompt 均为零；用户选择具体模型时复用 DSH 的目标缓存、
共享 Check Manager、请求去重与界面代次隔离，不引入 DSH 来源或参数语义。原生 `thinkingEffort` 按精确模型 ID
观测，区分未读取、有选项与确认无选项。临时选模最多一次，初始已是目标则为零；目录默认始终保留初始观测。
参数成功观测在既有目录 metadata 逐模型合并，绑定 MiniMax 原生配置、安装与实际环境身份；
原生初始化状态保留，失败不更新成功时间或影响安装健康。正式执行与保存不增加发现门槛。
字段、完整响应判据及身份输入由 [Runtime Launch v77](../contracts/runtime-launch-and-verification-v77.md)拥有。

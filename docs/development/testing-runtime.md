---
document_type: development-guide
authority: runtime-verification-procedures
last_updated: 2026-12-01
---

# Runtime 探针与专项验收

使用官方 CLI 前遵守[运行隔离](local-workflow.md)与各入口的账户、授权和夹具要求。通用命令、选择器与证据范围见[测试指南](testing.md#真实-runtime-smoke)。按目标跳至[插话](#用户-steer-的-runtime-验收)、[MiniMax](#minimax-code-控制服务验收)、[Kilo](#kilo-官方-acp-验证归属)、[Goose](#goose)、[Claude](#claude-code-无-prompt-目录验证)、[Hermes](#hermes-首次输入与历史证据)或[原生用量](#原生执行指标-runtime-验收)。

## 用户 Steer 的 Runtime 验收

普通队列与运行中插话共用 `scripts/smoke-steer.mjs`。真实模型调用先满足
[本地工作流隔离规则](local-workflow.md)，并取得当前任务的真实 LLM 授权。Core 与配套 `rovai`
二进制必须放在同一目录，fixture 必须是新建空绝对路径；脚本打印独立 data、Skills、MCP、cache
和 workspace，并将目标 Runtime 的原生配置复制到 fixture 的私有目录。凭据不进入 JSON 报告。

```sh
node scripts/smoke-steer.mjs /absolute/empty-fixture /absolute/bin/rovai-core qwen-code
```

第三参数选择目标 Runtime，默认 `codex-cli`；支持的标识以[脚本入口](../../scripts/smoke-steer.mjs)为准。
可选第四参数 `steer-only` 仅验同轮文字与纯附件，`mixed-only` 仅验多队员混合投递，`cancel-only`
仅验取消后的副作用与后继 Run；默认顺序验证同轮输入、普通后继和多队员混合。混合场景额外调用
OpenCode 作为另一位忙碌接收者，路线按 Core 返回的冻结版本资格断言，不固定假设它不支持 Steer。
旧版普通排队使用下面的 `ineligible` 探针单独验证。Claude 使用本机显式配置的 API，报告记录其 endpoint
和模型供核对。单项通过不能覆盖其余场景的超时，失败报告也必须保留。

可选第五参数为目标原生程序绝对路径，保存独立的 Runtime startup 配置并核对安装入口，防止旧版
验收自动回退到本机新版。混合场景的 OpenCode 只复制配置、认证和模型选择，XDG 配置、数据、状态、
缓存均指向 fixture，不复制日常 Session／数据库；取消继承的 `OPENCODE_DB`。

CodeBuddy 的扩展层 `active_input_receipts_preserve_the_original_prompt_and_fence_late_sources` 验证专用 ACP 回执、方法缺失时回退、拒绝、迟到及错误 owner；`codebuddy_private_command_notification_is_narrow_idle_metadata` 验证空闲通知的范围。版本边界另用下面的生产探针。

历史版本使用 `scripts/probe-steer-version.mjs`，第四参数必须是已下载的官方历史包绝对入口：

```sh
node scripts/probe-steer-version.mjs /absolute/new-fixture /absolute/bin/rovai-core pi /absolute/historical/pi positive
```

第五参数 `positive` 验证三个独立 Thread 的同轮连续输入及逐消息 `RUN_INPUT` 引用；
`receipts` 在同样场景额外保留工具释放前最多 15 秒的回执观察，分别记录原生接收与最终结果；
没有及时回执不自动算作最终失败，也不把工具仍运行解释为未收到输入。
`boundaries` 验证待接收输入／首条回执后停止、普通续接、工具释放附近插话和失效目标；
`preflight` 仅运行当前生产准入；`ineligible` 验证普通执行可用、Steer 在原生写入前被 Core 排队，
随后普通后继成功且没有 Steer 输入行。每次使用不同的新目录。`ROVAI_STEER_PROBE_FILTER`
可按 case 名称子串只复查某个异常，必须保留原失败记录，不能把筛选后的通过当成全套通过。
脚本保存明确的 Runtime 启动路径并核对真实入口，避免自动发现回退到本机新版；不删除生产必传参数，
不绕过普通 Runtime 或 Steer 门槛。特殊原生配置可通过对应 Runtime 的 Home 环境变量指向隔离副本，
报告中必须注明差异。原生小文本探针与本脚本的生产 Builder／Adapter 验收分别记账。

`node --test scripts/lib/steer-race-outcome.test.mjs scripts/lib/steer-ui.test.mjs` 分别验证三种合法竞态结果及反例、生产 UI 的逐目标路线／原因和接收文案。

`report.json` 和 fixture 原生日志属于私有诊断，可能含本机路径、服务地址、上下文和原生错误；
不得直接作为公开附件。只导出版本、摘要、回执关联、case 结果与必要的脱敏错误，并清理本次复制的凭据。
有限次数通过只覆盖已执行的场景，不证明所有结束竞态或所有历史版本；边界未覆盖时使用“最早已测通过”，
不用“最低兼容”。产品证据见[Steer 收口报告](../research/runtime-monitoring/steer-hardening-2026-10-15.md)，
此前低版本边界见[低版本验证报告](../research/runtime-monitoring/steer-low-versions-2026-10-15.md)。

### Hermes 原生 Steer 边界探针

Hermes 0.22.4 的原生探针直接驱动官方 ACP。验证生产 Core、CLI 归属和排队时，使用本节的 Core smoke。

```sh
node scripts/probe-hermes-steer.mjs /absolute/official-v0.22.4-source /absolute/prepared-python
node scripts/probe-hermes-steer.mjs /absolute/official-v0.22.4-source /absolute/prepared-python --real-model
```

源码 checkout 须位于官方 tag `v0.22.4`，含原生 `install-stamp.json`；Python 须已具备该安装依赖。
脚本在新建临时目录克隆未修改源码，并建立隔离测试用户 Home、项目和原生 `.hermes`。
每个夹具仅有一个共享 Gateway；退出只停止夹具创建的 ACP 与 Gateway，不访问日常 Session。
默认通过 loopback Provider 验证正常插话、冷恢复、延迟终态、ACP 关闭后的后继执行及图片排队。
`--real-model` 需要当前任务的真实模型调用授权，只从本机现有配置读取 Responses Provider，
通过内存 relay 使用凭据；不向夹具文件写真实凭据，不修改日常配置。它验证两个原生任务的实际文件结果，
不重跑受控竞态。原始 `result.json` 与日志保留在私有夹具，只公开白名单脱敏摘要。
当前结果与缺口见[Hermes 实测](../research/hermes-runtime/README.md#0224-原生-acp-steer-实测2026-10-28)。

生产链路使用同样的未补丁官方源码与独立测试用户 Home，先构建本分支 Core 和 CLI：

```bash
cargo build -p rovai-core --bin rovai-core --bin rovai
node scripts/smoke-hermes-steer.mjs /absolute/official-v0.22.4-source /absolute/prepared-python
node scripts/smoke-hermes-steer.mjs /absolute/official-v0.22.4-source /absolute/prepared-python --real-model
```

默认受控 Provider 验证连续输入与文件引用、原 Session 冷恢复、延迟原终态后的原生后继与 CLI 归属、
普通队列、取消、丢失回执不重发和明确拒绝回队列。传输延迟/丢帧/拒绝只在验收代理中发生，不修改
上游或生产协议。真实模型模式只转发 Provider 字节，凭据只在 relay 内存；运行前须有模型使用授权。
最终证据与失败尝试保留在[Core Steer 验证](../research/hermes-runtime/README.md#core-steer-接通2026-10-28)。
`cargo test -p rovai-core --features extended-tests --lib active_input` 覆盖多请求终态的两种返回顺序、已接受后失败、拒绝、取消和未知。Hermes 缺少配置摘要时，仍要复核 Run/epoch/终态。

## MiniMax Code 控制服务验收

先构建配套 Core/CLI，再用实际安装入口运行：

```sh
cargo build -p rovai-core --bins
node scripts/smoke-minimax-runtime.mjs /absolute/path/to/mcode
node scripts/smoke-minimax-runtime.mjs /absolute/path/to/mcode --files-only
node scripts/smoke-minimax-runtime.mjs /absolute/path/to/mcode --completion-only --fixture-root /absolute/empty-fixture
node scripts/smoke-minimax-runtime.mjs /absolute/path/to/mcode --questionnaires-only --fixture-root /absolute/empty-fixture
```

脚本在新建隔离目录启动真实 mcode、生产 Core、确定性 loopback Provider 与 MCP fixture。
合成 API key 仅用于本地服务，不使用日常账户。覆盖普通 Host 复用、Core 重启同 Session、精确
缺失 Session 替换、系统层 Bootstrap、图片 Steer 到模型请求、MCP 调用/移除、allow/deny、
六类命令输出、零发送恢复和取消子进程。脚本模型不能替代真实账户、视觉理解或完整 First-Class
Golden Flows；短 Run 的异步 journal Usage 可能为空。结果留在打印的临时目录，原始 report
是私有诊断，只导出白名单摘要；本次数据目录及派生 Runtime Files Root 都不属于日常实例。
真实模型流程另用 `scripts/smoke-acp-runtime.mjs` 或 `scripts/smoke-steer.mjs` 的 `minimax-code-cli` 入口。
当前证据见[MiniMax 接入报告](../research/minimax-code-runtime/README.md)。

三个专项参数互斥，均使用隔离的真实 mcode 和本地 Provider。

| 参数 | 核对项目 |
| --- | --- |
| `--completion-only` | 分别断言发送后空 final、未发送且空 final、发送后原生错误及后继 Host 复用。Core 的慢速用例 `accepted_send_suppresses_missing_send_recovery_for_recipient_matrix` 检查已有回执时的结算。 |
| `--questionnaires-only` | 启用原生问卷，验证单选、多选、发送后问卷、default 权限、取消后的新指令、重启精确恢复与后继命令 allow/deny。问卷结算为 dismissed，答案和注入字段为空；原生正常结束时保留已发送消息，无正文不生成新消息。用直属子进程 PID 核对 Host；跨 Session 或并发 Fleet 需独立夹具。`approval_selects_the_exact_native_option_id` 验证 `questionnaire:` option 不会替用户作答。 |
| `--files-only` | 验证原生 Read/Write/Edit、绝对/相对及中文空格路径、新建/覆盖/空文件、编辑成功与失败。用原生 `details.patch` 和 `created` 校对文件变更，重启 Core 后读回；界面点击展开另走 Renderer 夹具。 |

协议层的审批终态须匹配同一 Session/Prompt。输出只取允许字段；patch 绑定路径，行数限定在 hunk 内，覆盖文件要有佐证。分别参照 `paired_tools_accept_permission_only_denial_without_crossing_session_or_prompt`、`acp_command_output_uses_standard_content_and_allowlisted_raw_fallbacks`、`pi_edit_patch_is_path_bound_normalized_and_counted_inside_hunks`、`opencode_write_uses_terminal_metadata_exists_only_with_a_corroborated_path` 和 `acp_tool_events_expose_only_the_public_command_and_payload_digests`。目录和 per-model effort 用 `grouped_acp_models_keep_opaque_provider_routes_and_reject_empty_catalogs`；用量检查 baseline、回放和身份不符，schema 155 验证目录迁移回滚和历史来源收敛。

```sh
cargo test -p rovai-core --lib --features extended-tests paired_tools_accept_permission_only_denial_without_crossing_session_or_prompt
cargo test -p rovai-core --lib --features extended-tests acp_command_output_uses_standard_content_and_allowlisted_raw_fallbacks
cargo test -p rovai-core --lib --features extended-tests native_
cargo test -p rovai-core --lib --features extended-tests runtime_catalog_migrations_preserve_rows_and_roll_back_with_their_receipts
```

## Kilo 官方 ACP 验证归属

以下用例覆盖 Kilo 的适配器默认值、上下文投递、平台支持、原生配置和用量。
`runtime_catalog_migrations_preserve_rows_and_roll_back_with_their_receipts` 同时覆盖 migration 223/schema 172→173
七个闭集表、触发器、行保留与事务失败回滚；旧 fixture 的 downgrade/upgrade 链要覆盖当前 marker。
`opencode_detector_plugin_is_additive_to_runtime_config` 覆盖 Kilo 原生 JSON5 保序、配置规则/plugin/pure 保留及 instructions 追加与去重；
正式进程默认值与工具级原生 allow/ask/deny 分别核对。权限规则以[当前 Kilo 架构](../architecture/runtime-acp-adapters.md#kilo-官方-acp)为准。

`opencode_metadata_excludes_old_pending_child_and_repeated_calls` 同时拥有 Kilo/OpenCode V1 的 SQLite
物理 cursor、32,768 条历史、延迟完成/重试、冷 baseline、只读查询工作量、候选预算及 Kilo 计费去重；
Session/cwd、子会话、稀疏数值与原生格式 witnesses 保留。大历史与真实索引必须使用 SQLite fixture，
不以纯 JSON parser 或 wall-clock 耗时断言替代。
最小定向入口为：

```sh
cargo test -p rovai-core --features extended-tests --lib runtime_catalog_migrations_preserve_rows_and_roll_back_with_their_receipts
cargo test -p rovai-core --features extended-tests --lib opencode_detector_plugin_is_additive_to_runtime_config
cargo test -p rovai-core --features extended-tests --lib opencode_metadata_excludes_old_pending_child_and_repeated_calls
```

默认 workspace、TypeScript/Renderer/Node 和跨边界 Desktop build 仍须通过。
用 `ROVAI_KILO_BIN` 指定官方 CLI 绝对路径。原生探针 `node scripts/probe-kilo-runtime.mjs` 也接受第一个位置参数；生产 Core 入口 `node scripts/smoke-kilo-runtime.mjs` 从环境变量取值。
Core smoke 使用系统临时根的独立 data/Skills/MCP、成员专属 XDG data 与 loopback Provider，
分别验证首次/warm/cold、原生审批、取消后继与共享部分采样；不使用日常配置或账户。
当前矩阵与真实证据见[实施记录](../versions/v1.72/kilo-acp-implementation.md)。

| 能力 | 验证入口与证据 |
|---|---|
| 配置、权限、MCP 与取消 | 使用同一官方 probe/Core smoke 核对 A→B→A、忙时保存、精确 Session、allow/ask/deny、取消与后继 CLI lease。分别记录原生已提交与 Core 已排队的补充输入。[复核](../versions/v1.72/kilo-acp-review-fixes.md)、[取消与权限](../versions/v1.72/kilo-simplification.md)。 |
| 文件与 Steer | 核对 write/read/edit、含空格与中文的 CLI 路径、待回执取消、正常后继与迟到终态。[文件与插话](../versions/v1.72/kilo-files-steer-verification.md)、[边界与隔离](../versions/v1.72/kilo-boundary-fixes.md)、[Host 复用](../versions/v1.72/kilo-steer-reuse.md)。 |
| 子代理显示 | 使用 `node --test scripts/lib/command-view.test.mjs` 与原 Core smoke 核对前台工具身份、截断与模型侧完整报告。[验收记录](../versions/v1.72/kilo-subagent-display.md)。 |
| 压缩与各模型参数 | 使用原生自动压缩、真实 summary 和压缩后普通请求；用 `cargo test -p rovai-core --features extended-tests --lib trae_completed_run_enters_lru_and_reuses_the_same_host_session` 验证根进程归属。模型目录探测须零生成，Renderer 复用 `scripts/lib/runtime-model-picker.test.mjs`。[压缩与参数](../versions/v1.72/kilo-auto-compaction-and-options.md)、[能力目录](../versions/v1.72/kilo-model-options.md)。 |

## Goose

用 `ROVAI_GOOSE_BIN` 指定官方程序绝对路径。[原生 probe](../../scripts/probe-goose-runtime.mjs) 使用 POSIX shell 夹具，只在 macOS/Linux 运行，也接受第一个位置参数。[Core smoke](../../scripts/smoke-goose-runtime.mjs) 从环境变量取值，使用新建 Core/data/Skills/MCP/Goose 根、同目录 Core/CLI 和本地受控 Provider。保留失败夹具，对外导出仅含白名单字段；真实账号和其他平台资格另行取证。

| 边界 | 执行与判定 |
|---|---|
| 目录与参数 | 建 Session 前验证 inventory/defaults、零生成；目标参数不重新列举目录。显式刷新覆盖 already-refreshing、局部失败、期限与重试。以 `refreshStatus=completed` 验证这次请求；已有缓存单独检查。 |
| 冷热 Session 与默认值 | Warm 和精确冷恢复保留已选 Provider/model/effort；同选择或 Runtime 默认的后继省略 setter，真正更换才设置。原生 `session-availability` 检查无默认 Provider 和显式 `_meta.provider`；Core 的 `ROVAI_GOOSE_SESSION_FAULTS=1` 验证查询与删除失败、不回包及结果分离。 |
| MCP 启动与撤回 | 验证八个候选的正常、拒绝、局部或全体超时、Host 真实退出和后继会话。整批预算单独测量，排除共享的历史回放等待。`ROVAI_GOOSE_SOFT_MCP_FAULTS=1` 用隔离 stdio relay、数据库写锁和真实迟到 remove 检查并发重新分配。 |
| 原生故障对照 | `ROVAI_GOOSE_PROBE_SCOPE=mcp-startup` 验证失联扩展冷恢复。`ROVAI_GOOSE_EXPECT_BOUNDED_MCP_LOAD=1` 对局部修补版本要求 load/prompt 成功，官方未修版本超时分别记录。`model-options` scope 与 `ROVAI_GOOSE_PROBE_MCP_FAULT=1` 对照参数查询、真实业务工具和零生成。 |
| 权限、Skills 与界面 | 原生 probe 核对三种权限模式的真实工具集合与历史保留，Core 验证用户级 `.agents/skills` 读取；两处目录选择 UI 共用 `pnpm test:runtime-model-picker`，Skills 用 `pnpm test:capability-workspace`。 |

确定性用例使用 `cargo test -p rovai-core --features extended-tests --lib <filter>`，分别过滤 `grouped_acp_models`、`runtime_parsers`、`runtime_catalog_migrations`、`projection_filters_assignment`、`member_permission_defaults`、`adapters_declare_their_skill_delivery_groups`、`real_acp_session_model_selection`、`acp_checks_keep_native_model_catalog_boundaries_without_lifecycle_rehearsals`。保存目标参数与目录时间、已删除模型隔离用 `--features slow-tests --lib target_catalog_updates_accumulate`。目录闭集迁移与已安装 Preview 来源需运行 slow/extended 对应 owner，并确认测试实际命中。集成时跑默认 workspace。

版本资格与产物见[Goose 实施记录](../versions/v1.72/goose-acp-implementation.md)。

## Claude Code 无 Prompt 目录验证

| 边界 | 回归入口与断言 |
| --- | --- |
| 审批转换 | `cargo test -p rovai-core --lib claude_permission::tests::` 区分 request_id/tool_use_id、原输入回填、缺失身份拒绝与相同命令的独立绑定。检查 updatedPermissions、四种 destination、suppression、无效建议、去重及响应摘要。 |
| 控制准入 | `cargo test -p rovai-core --lib incompatible_initialization_and_missing_tool_identity` 检查初始化错误、模式漂移、缺少 tool_use_id 时拒绝，无归属回复与重复初始化回复被忽略。 |
| 串行写入与关闭 | `cargo test -p rovai-core --features extended-tests --lib claude_control::tests::` 核对相同内容的独立请求 ID、NDJSON 回应顺序、取消/断线后迟到的允许和记忆响应。范围或目的地篡改、跨请求借用和 suppression 均应拒绝。暂停时钟验证即使长时间无输出，有未决审批或后台任务时 stdin 仍开放。两个任务终态均能移除对应任务；已发送 prompt、最后 result 与 session idle 都已观察到，且无活动 turn、任务或审批时才关闭。 |
| 控制与 stdout 并发 | `cargo test -p rovai-core --features extended-tests --lib native_permissions_do_not_block_stdout` 用内存 pipe 验证待审批时仍读文本，回送实际写出的允许与自动拒绝帧后，继续读取后续文本、末轮结果和用量。 |
| 授权投递 | `cargo test -p rovai-core --features slow-tests --lib native_request_resolution_is_the_exact_authorization_delivery_ack` 用 SQLite 验证 Codex/Claude 取消未决审批时由实际 Runtime actor 署名。 |

真实允许、拒绝、取消与 Core receipt 使用 `ROVAI_CLAUDE_APPROVAL_SMOKE=1 node scripts/smoke-claude-runtime.mjs`；
实际 Desktop 点击由 `node scripts/accept-claude-permission.mjs` 在独立 userData/Skill 文件目录/MCP 下验证。
允许一次、拒绝之后追加原生记忆点击，核对隔离项目的 settings 只保存选中规则，再执行相同命令验证无新增
Approval 且有对应 Run 的 Core send receipt 和 exact message；记忆按钮、scope 与 CLI 版本随证据保存。
模型 smoke 单独取证。

目录协议与进程生命周期由共享 Core library 的 `health::claude_catalog_tests` owner 验证，正常门禁使用临时
可执行夹具，不启动真实模型。安装版手工验证使用显式 ignored 测试：

```bash
cargo test -p rovai-core --features extended-tests --lib health::claude_catalog_tests::claude_catalog_real_runtime_smoke -- --ignored --nocapture
```

执行前遵守 [本地隔离流程](local-workflow.md)，确认实际 Claude 可执行入口与继承的配置；该命令只发送
初始化控制请求，不发送用户消息。原生初始化 hook 可按 Runtime 配置执行，认证与 Provider 配置不改写。
测试输出仅含 Runtime 版本和模型条目，不输出完整初始化账户响应。此目录证据不替代生成类 smoke。

## Hermes 首次输入与历史证据

`cargo test -p rovai-core --features slow-tests --lib hermes` 验证 Hermes 的首次输入和历史兼容。Context 测试 `hermes_rules_follow_accepted_inputs_and_ignore_retired_compaction_requirements` 核对完整 B 摘要、冻结正文、首次和重复输入、身份单独变化、prepared/unknown 恢复，以及旧 pending 记录不消费。迁移测试 `rules_migration_preserves_data_and_rolls_back_with_receipt` 验证 Migration 217 的 FK/nullable 字段和 receipt 原子性；目录迁移另从 schema 165 验证 Migration 216 和失败回滚。compaction 完成事件须按准入条件过滤，其他 Runtime 的 CLI outbox 仍正常。

`scripts/smoke-hermes-native-session.mjs` 用隔离用户 Home 验证真实原生请求和生产 Core。合成 usage 仅用于触发官方压缩。

同一入口追加 `--observations`，使用未补丁官方 ACP 与本地受控 Provider 比较每轮已报告计数和
终态 usage，覆盖另一客户端保持 Session、模型切换、Core 强杀后续轮、工具之后模型失败。
测试专用 stdio 记录器只保留字段名/数值/关联标识，不改 ACP 消息；不进入生产启动链。
额外原生客户端显式订阅标准压缩通知，并主动调用一次 `/compress`，只用于排除未订阅的解释，
不增加 Core Run 或生产隐藏命令。测试里的原生日志是验收依据，不是新的运行时采集通道。
现版的缺口、数字及失败尝试见[原生观测验证](../research/hermes-runtime/README.md#原生-acp-观测验证2026-10-25)；
此分支是版本行为刻画，若上游改变计数/通知语义，应重新核验断言，不能把旧限制永久固化为能力合同。

`cargo test -p rovai-core --features extended-tests --lib approval_selects_the_exact_native_option_id` 核对官方 `clarify` 选择题和开放题、字段缺失/冲突，以及普通审批和其他 Adapter 不误分类。终态用例验证问卷失败不能被 final/Send 掩盖，原生错误或取消优先。

上述原生 smoke 追加 `--questionnaires`，仅在一次性测试用户配置启用 clarify，验证真实官方提问、
精确取消回执、零 Approval、无用户答案、已发送消息保留，以及后继 Core 冷恢复原 Session。
它使用本地受控 Responses，不能替代真实模型或完整 Renderer 验收；与 `--observations` 分开运行。

用户明确授权真实模型后，同一入口追加 `--real-model <第二个模型 ID>`：

```sh
node scripts/smoke-hermes-native-session.mjs /absolute/official-source /absolute/prepared-python --real-model <second-model-id>
```

真实分支读取当前原生配置中的默认模型及 Responses Provider，使用一次性用户 Home、独立 Core data、
Skill 文件目录、MCP 文件和未修改的源码副本。测试 relay 原样转发真实模型响应，凭据只留在测试进程内，
不复制到 fixture；不生成工具调用或伪造模型回复。测试用 stdio observer 只记录 ACP 方法、Session、
模型/模式等白名单元数据，不改变消息。它不是生产代理、插件或 CLI wrapper。
两成员真实工具与 Send、原 Session 冷恢复、同值省略设置、目录外显式模型切换和固定 Skills 文件选择
使用生产 Core 入口验收。报告区分请求模型、原生设置、落盘文件与公开 Send 回执，不靠模型自报身份。
该分支不重跑压缩、取消、MCP 或平台矩阵；它不能替代默认受控分支的相应证据。
启动解释器也可能触发官方 bootstrap 的依赖准备，必须在已明确隔离的 Home/源码副本中执行，
不要为了检查依赖在日常 Home 导入 bootstrap。

## 原生执行指标 Runtime 验收

`cargo test -p rovai-core --lib monitoring::tests::runtime_parsers_emit_sparse_usage_without_antigravity_inference` 验证 DSH 精确 total、字段缺失、矛盾值与稀疏用量。`cargo test -p rovai-core --lib zcode::transport::tests::provider_failure_reaches_core_without_poisoning_the_host` 验证数值 Context、Session 栅栏与终态投递顺序。`node --test scripts/lib/dsh-host.test.mjs` 验证 bootstrap 数值白名单与内容隔离。实测报告逐项列出字段可用性。双方均为 null 只能证明缺值一致。

`node scripts/probe-runtime-execution-metrics.mjs <runtime-kind>` 创建独立 Core、bundled CLI、data-dir、
Skill 文件目录、MCP 和工作区，执行包含只读工具调用的原生用量／上下文任务，最长观察 8 分钟。
探针只保存原生字段形态、匿名身份、Token／Gauge 数值、观测时刻及持久化读回，不采集字符数量、
速度、正文、思考正文或内容哈希；`rendererVerified` 固定为 false，不能作为界面验收。

可选环境变量使用 `ROVAI_METRICS_` 前缀：`CORE` 指定 Core，`MODEL`／`MODEL_OPTIONS` 选择模型，
`PROMPT_FILE` 指定任务，`THINKING_LEVEL` 配置隔离 Pi／DSH 思考级别，`NATIVE_HOME` 选择复制到私有夹具的原生配置来源；Kimi 必须显式指定包含官方 `config.toml` 的目录。`RESUME=1` 在健康首 Run 后复用同一
Native Session 再执行一轮；`COLD_RESTART=1` 先关闭隔离 Core，再读回并核对持久化与同一绑定。
`GROK_COMPACT_AFTER_RESTART=1` 与 Grok 冷恢复一起验证原生压缩。日常 Runtime 配置保持只读。
证据导出只选 `evidence.json` 和 `native-shapes.jsonl`，不能打包含凭据的整个 fixture。

打包 App 的可重复入口：

```bash
ROVAI_RUNTIME_ACTIVITY_ACCEPT_METRICS_STREAM_ONLY=1 node scripts/accept-runtime-activity-ui.mjs <packaged-app>
ROVAI_RUNTIME_ACTIVITY_ACCEPT_METRICS_REAL=1 node scripts/accept-runtime-activity-ui.mjs <packaged-app>
```

第一项用合成 ACP 流验证途中打开、切历史 Run、运行耗时、终态、迟到 Usage 和私有标记不进入
数据库、Blob、文件、公开 IPC 或 Renderer。第二项使用 `scripts/fixtures/native-execution-metrics-task.txt`，
可以用 `ROVAI_METRICS_PROMPT_FILE` 覆盖任务，`ROVAI_METRICS_RUNTIME` 选择 Runtime，
`ROVAI_METRICS_VERIFY_USAGE=1` 核对落盘四项与气泡，`ROVAI_METRICS_VERIFY_CONTEXT=1` 核对
已证实的 Session 数值与圆环／气泡。两者均隔离 App/Core，CDP 请求有 30 秒超时，不结束日常 App。
`ROVAI_METRICS_VERIFY_LIVE_CONTEXT=1` 额外要求新 Run 仍在 running 时，当前 Session 的非零 used
已落盘且与 Renderer 气泡一致；取值 `used-only` 还要求 window/nativeRatio 保持 null、比例显示未知。
可搭配 `scripts/fixtures/native-live-context-task.txt` 的独立顺序工具调用与停顿；终态成功不能替代
运行中证据。仅启用该验收选项时增加测试端的范围读取，不改变产品轮询。
重启验收使用原隔离 fixture，核对 `monitoring.execution` 的四项／Session modelKey／代次，
不重新调用模型或修改数据库。原生字段历史证据见[原生 Usage 与 Context 核验](../research/runtime-monitoring/native-usage-context-verification-2026-09-30.md)。

---
document_type: development-guide
authority: runtime-regression-routing
last_updated: 2026-12-01
---

# Runtime 协议与生命周期回归

按目标选择现有测试。新增或退役测试时遵守 [Rust 准入规则](testing.md#rust-测试准入与退役门槛)；真实 CLI 和模型的验证另走[隔离探针](testing-runtime.md)。

| 改动 | 直接读取 |
|---|---|
| 发现、配置与目录 | [单项检查](#单项-runtime-检查减重)、[环境刷新](#主动检查的环境刷新)、[队员环境](#队员运行环境)、[只读连接配置](#原生配置与凭据) |
| Host 与 Session | [冷启动](#冷启动刷新不整类退役)、[原生恢复](#原生会话恢复)、[ACP 进程退出](#acp-主进程退出与继承管道) |
| 协议与具体 Runtime | [终态与回执](#acpclaude-与回执)、[DSH](#deepseek-harness-acp)、[Server](#codex-自定义-provider-与-server-runtime)、[Cline](#cline-官方-acp)、[Command Code](#command-code-原生-acp) |

## 检查、目录与启动

### 单项 Runtime 检查减重

安装与版本读取、目标模型目录和完整健康检查各自验证请求范围、去重和失败回执。使用独立 Core、SQLite、合成程序和可控制的阻塞点，保留替代入口、并行更新、失败来源与公开投影的对照。命令从仓库根目录运行。Check Manager 的集成测试在 macOS 与 Windows 编译，shim 指纹测试要求 Windows。

| 合同 | 测试与断言 |
|---|---|
| 单项与目录 | `cargo test -p rovai-core --features slow-tests --lib runtime_check_environment::tests::`。核对每次主动重扫读取版本、被动刷新零查询；允许无完整健康记录的目录请求，同用途合并，不用旧健康失败覆盖当前反馈。完整检查须在连接前独立提交版本，成功或失败均保留并行重扫的新版本；替代候选须通过完整准入才取代原入口。 |
| 指纹与程序替换 | 在 Windows 运行 `cargo test -p rovai-core --lib windows_command_shim_content_changes_compatibility_fingerprint`。程序身份探针用 `cargo test -p rovai-core --features extended-tests --lib identity_checked_probe`。同一 npm/pnpm shim 下检查实际程序身份，首次或升级只做一次哈希、未变不重算，途中替换时拒绝旧结果。 |
| 模型标识与历史字段 | `cargo test -p rovai-core --features extended-tests --lib grouped_acp_models` 和 `cargo test -p rovai-core --lib read_model::message_model::`。目标参数保留模型归属、原始键与冻结值；显示缺失信息时仍区分默认与实际观察。 |
| 原生命令目录 | `cargo test -p rovai-core --features slow-tests --lib minimax_check_and_catalog`。核对 MiniMax/Kilo 的目标参数，完整原生命令输出、空/损坏/失败后的有效旧缓存；Kilo 目录禁止降级为逐模型 ACP setter/扫描。 |
| 认证、Session 与界面 | 运行对应 health、Pi Host、ZCode、Grok/Kiro 和其他 Adapter owners。身份缓存仅用于可复用静态事实；保留真实认证失败、动态模型失败、Host 错误和正式恢复。界面运行 `pnpm test:runtime-model-picker`、相关 Vitest 和 typecheck，检查可见目标、隐藏区域、缓存与迟到响应。 |

### 冷启动刷新不整类退役

`cargo test -p rovai-core --features slow-tests --lib launch_version_uses_the_frozen_program` 验证替换 Qwen 程序后冷启动取得新指纹，同类 IdleWarm/Busy Host 仍可复用；初始化期间可补齐程序证据，之后不能改写。OpenCode 首次确定 V2 时沿用原 Binding ID。用合成 Host 固定 Fleet 时序。

慢速层 `runtime_configuration_writes_preserve_startups_and_retire_changed_command_hosts` 核对配置变化、入口缺失、Installation 禁用或删除的失效边界。扩展层的 Codex 用例 `run_local_changes_reuse_codex_host_and_host_change_reaps_old_writer` 与 ACP 用例 `trae_completed_run_enters_lru_and_reuses_the_same_host_session` 核对磁盘替换后 warm 路径沿用原进程，配置改变或 Host 退出后的 cold 路径重新准备。ZCode 的原生配置测试覆盖 warm 不读安装包、Provider 配置仍参与指纹，bundle-layout 测试验证 cold 资源。

### 主动检查的环境刷新

启动规则从[当前合同索引](../contracts/README.md#智能体与执行)选择 Runtime Launch；[v73](../contracts/runtime-launch-and-verification-v73.md)记录主动刷新环境的条款。
macOS/Windows 的 `runtime_check_environment::tests` 验证 Check Manager、保存 CAS 与正式状态/草稿隔离。使用可注入的
基础环境读取器、UUID 临时目录、私有 SQLite 和合成程序，不读取真实 Runtime 安装或账号。
它覆盖旧入口仍存在时主动检查刷新 PATH、未变输入不推进代次及独立检查继续执行、目录变化、原路径升级、
指定路径失效不回退、进程 PATH 不参与主程序选择、草稿/恢复自动不发布、
保存及新请求与旧探测交错、环境读取失败不沿用缓存。途中替换程序时用上表的 `identity_checked_probe` 拒绝旧结果。
恢复自动的回归在基础查找目录变化后预览并保存，直接断言保存后的正式路径与版本，不追加正式检查；
同时验证其他 Runtime 设置保留、CAS 拒绝和环境读取失败不发布、同配置重试幂等。
Shell capture 测试负责交互式登录参数、启动噪声、含空格 PATH、失败与超时清理。

```bash
cargo test -p rovai-core --lib --features slow-tests runtime_check_environment::tests
pnpm exec vitest run apps/desktop/src/renderer/src/runtime-check.test.ts
pnpm test:settings-workspace
```

Renderer 的隔离 Electron 夹具使用生产设置组件验证恢复自动、预览失败和离开后到达的旧结果。
测试中的 `userData` 与 Skill 文件目录均属于临时夹具，不启动真实 Core 或 Runtime。

## 轻量启动与 Host 复用

隔离进程夹具负责 Host 替换、冻结配置与 CLI lease；真实数据库调度入口负责 claim、Core 锁和配置生效时间。打开页面、读取状态和保存本地偏好均不得触发完整健康探测。

| 入口 | 验证边界 |
|---|---|
| `cargo test -p rovai-core --features slow-tests --lib agent_profile::`、`cargo test -p rovai-core --lib delivery_queue::` | 安装身份、调度与冻结；冷启动读当前程序，Warm 路径保持持有的 Host。 |
| `cargo test -p rovai-core --features slow-tests --lib application::tests::discovered_runtime_verification` | 文件解析及哈希期间数据库保持可读，复核身份变化时拒绝旧结果。 |
| `cargo test -p rovai-core --features extended-tests --lib codex::`、`cargo test -p rovai-core --lib antigravity::` | 正式进程收到的参数、错误、权限与正常结束。 |
| `cargo test -p rovai-core --features extended-tests --lib camp_fast::`、`ROVAI_FAST_CHECK_ONLY=1 pnpm test:camp-fast-layout` | Fast 偏好按绑定冻结、旧回执失效；打开和切换页面不产生资格请求，实际运行观测与偏好独立。 |

## DSH 逐模型能力缓存

`cargo test -p rovai-core --features slow-tests --lib target_catalog_updates_accumulate_capabilities_without_reviving_removed_routes` 核对逐模型目录的 SQLite 事务。读取 B 后保留 A，乱序成功时间、普通刷新与来源切换均不能复活已删除路由。`codex_catalog_waiters_share_refresh_without_satisfying_full_validation` 验证同用途请求合并，独立的完整检查仍执行。

`node scripts/smoke-dsh-model-availability.mjs` 使用合成凭据和本地接收服务验证原生调用数与配置变化。只在隔离数据库调旧成功时间验证 60 秒过期。`pnpm test:runtime-model-picker` 验证可见区域按需读取、默认模型零额外参数查询、历史展示与迟到响应。

## ACP、Claude 与回执

### Claude 收尾简化

用 `cargo test -p rovai-core --features extended-tests --lib claude` 覆盖原生 result、权限与插话回执两种先后顺序、EOF、用户停止、子进程树清理与迟到事件。没有 idle 时由真实进程退出结算；没有最终结果时保留失败，不能用前一次结果替代。识别到的问卷在本地拒绝，各自回执去重；后继输入、已经发送的消息和文件仍按正式边界处理。真实连续交互使用 `node scripts/smoke-claude-runtime.mjs` 的隔离 Core/Skill/MCP，要求观察终态。早期收尾计时与失效断言见[验收记录](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/development/testing.md?plain=1#L505-L535)。

### 全 Runtime 空成功结果

| 来源 | 核对边界 |
| --- | --- |
| Pi、ACP | `native_prompt_failure_is_retryable_only_when_input_was_not_accepted` 区分成功、拒绝、错误、取消和未知。`active_input_receipts_and_late_abort_keep_exact_rpc_correlation` 核对 Pi 末条 assistant 没有正文时清除旧进度。ACP 校验末条消息后缀、工具归属及问卷局部取消后的正文。 |
| Codex | `codex_native_terminal_controls_host_independently_of_business_delivery` 验证空 completed 成功但无空消息/final digest，同 Host 后继与迟到终态隔离；completed 带原生 error 时失败并退役 Host。 |
| Antigravity | `stream_json_projects_tool_lifecycle_and_command_output` 接受空白、null 或省略的 response，拒绝非法类型，保留结构化失败、超时和旧协议缺少结果。 |

用 `cargo test -p rovai-core --features slow-tests --lib <filter>` 分别运行上述测试和 `final_agent_message_uses_complete_assistant_suffix`。公开发布、Single Chat Pending FIFO 与审批选项另验有文字补发和无文字成功。MiniMax 的受控 Provider 验收见[专项探针](testing-runtime.md#minimax-code-控制服务验收)。

### CodeBuddy 原生失败详情

`cargo test -p rovai-core --features extended-tests --lib acp_rpc_error_keeps_only_allowlisted_bounded_fields` 核对 CodeBuddy refusal 的序列化、`data.details/message`、脱敏、非法/超限 metadata，以及成功、取消、其他 Runtime 和 TRAE 字符串/对象反例。同一入口运行 `prompt_error_after_activity` 验证接受输入后的错误结算。

`pnpm exec vitest run apps/desktop/src/renderer/src/RuntimeFailureNotice.test.ts` 核对 RunCard 的失败详情。上游版本比较另用官方程序及 loopback Provider，记录版本和平台。

### 补充输入未知后的独立新输入

`cargo test -p rovai-core --features extended-tests --lib active_input` 验证 A 提交后回执未知，B 仍以独立输入 ID 路由、物化、提交并得到 accepted。A 不得重发，错误 epoch 拒绝。核对首条 accepted 前等待、终态/取消后拒绝提交、明确未接收的输入回队列，以及 Adapter 控制通道已关闭的反例。

#### OpenCode 插话与官方版本

分别使用 `cargo test -p rovai-core --features extended-tests --lib <filter>` 运行：

| 用例 | 边界 |
| --- | --- |
| `steer_admission_uses_the_frozen_run_and_rejects_stale_or_unknown_capability` | 使用冻结 Run、Host 能力与官方版本判断资格。 |
| `steer_fault_recovery_never_replays_ambiguous_input_or_updates_a_successor` | 成功及重开保留 Session/Binding，同 Session 后继保持 FIFO，明确未接收回队列，accepted/unknown 不重发。 |
| `active_input_receipts_preserve_the_original_prompt_and_fence_late_sources` | 两种 reader 顺序、精确拒绝、原期限内收尾与及时停止。 |

[官方版本探针](testing-runtime.md#用户-steer-的-runtime-验收)分别使用 2.2.6（`ineligible`）和 2.2.7（`receipts` / `boundaries`）的绝对程序路径，XDG config/data/state/cache 独立，清除继承的 `OPENCODE_DB`。停止后检查原 Host 回收及 Rovai 零重投。已被原生接收的输入可能在同 Session 恢复后消费，需另记其后续效果。[OpenCode Steer 验收](../versions/v1.72/implementation-plan.md#opencode-steer-局部接入2026-11-10)

#### Hermes 模型和原生进程

| 验证入口 | 边界 |
| --- | --- |
| `cargo test -p rovai-core --lib hermes::`、`cargo test -p rovai-core --features extended-tests --lib grouped_acp_models` | 核对旧 ACP、字段形状、无目录值与 Provider 原生模型标识。 |
| `cargo test -p rovai-core --features extended-tests --lib real_acp_session_model_selection` | new/cold resume、同模型设置、切换后设置、通用默认映射、none、拒绝，以及缺回显/延后回显时仍能继续。 |
| `cargo test -p rovai-core --features slow-tests --lib hermes` | 入口、逻辑 Session、Ready、接受账本、compaction 准入、lease、CLI 单次派发及迁移/历史读取。 |
| `cargo test -p rovai-core --lib runtime_platform_admission::` | 平台矩阵的状态与原因。在 Windows 另运行 `windows_job_contains_an_immediate_grandchild_after_leader_exit`，核对整树 Job、连接根进程终止及 Drop 后共享服务存活。 |

`node scripts/smoke-hermes-reasoning-effort.mjs <official-source> <prepared-python>` 在隔离用户 Home/Profile/Gateway 用生产 Core/CLI 验证参数。加 `--legacy` 验证旧 ACP 未指定覆盖时可用、指定覆盖时不提交；`--real-model` 需要当前任务的真实 Provider 授权。原生 Session、首次输入与受控 Provider 用[Hermes 专项探针](testing-runtime.md#hermes-首次输入与历史证据)。实际版本和证据见[Hermes 实测](../research/hermes-runtime/README.md)与[首次输入实施记录](../versions/v1.72/hermes-first-input-implementation.md)。

## DeepSeek Harness ACP

| 回归入口 | 边界 |
| --- | --- |
| `cargo test -p rovai-core --lib dsh::tests::` | 首个 ACP rc 的真实程序版本，排除桥接器自报。Responses 工具默认值与 Provider/Model 显式配置的优先级，其他协议与私有字段不进入 patch，解析错误脱敏。原生 `profiles/acp/cordis.yml`、凭据与 settings 变化或不可读必须反映在启动判定。 |
| `cargo test -p rovai-core --lib frozen_permissions_preserve_native_values_without_rewriting_native_home` | 六种原生权限组合原样投影 `sandbox_mode/approval_policy`，保留 workspace access。 |
| `cargo test -p rovai-core --features extended-tests --lib dsh_catalog_migration` | schema 106→107 的 Adapter/Skill 闭集、既有数据、约束和重启；DDL/trigger/FK 与 receipt 同事务提交或回滚。 |
| `cargo test -p rovai-core --features extended-tests --lib warm_hosts_never_cross_camp_compatibility_keys` | 原生 Session 的锁与 replacement。Idle 和 Busy 都等待旧 Host 回收，活动 Run 不被抢占，回收失败阻断替换。 |
| `cargo test -p rovai-core --lib dsh_observation_is_exact_consumed_once`、`node --test scripts/lib/dsh-host.test.mjs` | observer 消费一次、Session 身份、非零退出与正文独立。write 显式 `before:null` 为新增，edit 双字符串为修改；字段缺失、edit null 或超限降到路径级。验证 Bootstrap/父子身份、完整 Server 遮蔽与 MCP 投影，仅采集允许的结构化字段。 |

构建 Debug Core/CLI 后，`node scripts/smoke-dsh-responses-tools.mjs` 用已安装 DSH 和本机受控 Responses 验证 wire `strict: false`、原生覆盖优先级、实际 shell 副作用和非法空理由拒绝。

`scripts/smoke-mcp-projection.mjs` 核对三组权限下合成 Approval 数均为零。`scripts/smoke-acp-runtime.mjs` 按最终 UTF-8 字节及 add `+1/-0`、edit `+1/-1`、空文件 edit `+1/-0` 核对文件矩阵。CLI、MCP 与模型验收的范围和隔离参数见 [DSH Parity Matrix](../research/deepseek-harness-runtime/acp-0.1.5-parity.md)。

## Codex 自定义 Provider 与 Server Runtime

| 入口 | 验证边界 |
| --- | --- |
| [进程回收用例](testing-core.md#续做可靠性回归) | Linux/macOS 上，父进程退出后仍须回收已捕获、调用过 `setsid` 的子进程，并让无关进程存活。 |
| `cargo test -p rovai-core --lib structured_runtime_failure_preserves_sanitized_provider_detail` | Unix 上核对 Antigravity 明确 ERROR 在 exit 0/1 时的语义与脱敏，无结构化终点保留进程失败。 |
| `cargo test -p rovai-core --features extended-tests --lib codebuddy_launch_preserves_native_default_and_explicit_model_selection` | CodeBuddy 启动参数省略 RuntimeDefault，只在显式模型时于 session/new 前传入 `--model`。 |
| `cargo test -p rovai-core --features extended-tests --lib codex_probe_requires_login_unless_native_provider_explicitly_waives_it` | 合成进程验证 `account/read` 登录、Provider 明确免登录、true、缺失、类型错误和 RPC 拒绝。返回空 capability schema 时，即使认证成功也不能发布 Ready。 |
| `cargo test -p rovai-core --lib zcode::tests::official_bundle_layouts_reject_launchers_and_missing_resources` | ZCode 验证 Linux 平面包布局、缺失 App 资源和 kernel symlink 越界；默认位置排除相对 Home。 |

`node scripts/smoke-server-runtime.mjs /absolute/server-package codex-cli /absolute/new-fixture` 是显式调用模型的
包内 HTTP 验收入口，也接受其他显式准入的 Linux Runtime。调用方须提供隔离 HOME 与私有原生 CLI 配置；脚本从新 data-dir
派生 Skills/MCP 根，验证工具的公开投影、warm/cold continuation 和运行中取消。结果保留源码提交，任何未闭合
断言均记失败，不能单独替代完整 Runtime 资格清单。

### Pi Windows 工作目录

`pi::host::tests::host_cwd_uses_safe_dos_spelling_and_rejects_extended_only_paths` 拥有 Pi 命令构造边界的
路径转换矩阵：规范化的本地英文/中文路径必须传为等价 DOS 写法；需要 verbatim 语义的路径必须明确失败。
另在原生进程验证默认 Session 目录命名。
Windows 定向命令为 `cargo test -p rovai-core --features extended-tests --lib pi::host::tests::`。

独立的 ignored `native_pi_host_starts_with_canonical_workspace` 使用真实 native Pi、Managed Process 和正式
Host 参数验证 canonical Quick Chat/中文目录上的 `get_state`，不指定 Session 目录、不调用模型，并回收进程。
运行前将 `ROVAI_PI_STARTUP_SMOKE_EXE` 指向官方 `pi.exe`，将 `ROVAI_PI_STARTUP_SMOKE_ROOT` 指向独立绝对
临时目录，`PI_CODING_AGENT_DIR` 必须等于该目录下的 `agent`；Home/AppData 也应隔离，不继承认证环境。
通过 `cargo test -p rovai-core --features extended-tests --lib pi::host::tests::native_pi_host_starts_with_canonical_workspace -- --exact --ignored`
显式执行。该 smoke 证明原生进程解释 cwd 的结果，不能由命令字段断言代替。

## 队员运行环境

`cargo test -p rovai-core --features extended-tests --lib member_environment::tests::` 验证私有版本 CAS、加密、短凭据脱敏、事务回滚和重开。`private_versions_preserve_credentials_and_new_launches_read_current_configuration` 核对新进程读取最新配置，删除队员覆盖后恢复 Host 值。`parallel_child_processes_inherit_their_cli_environment_without_changing_parent` 核对并行子进程、派生工具与父进程环境隔离。

| 入口（Core 扩展层） | 核对边界 |
| --- | --- |
| `warm_host_ignores_unreadable_environment_and_new_process_loads_latest` | Warm Host 不读损坏的新配置。新建读取创建前保存的值，单个新建失败不会阻断其他 Thread。 |
| `malformed_member_configuration_fails_its_lane_without_blocking_other_camps` | 坏队员配置仅结算自己的执行，其他 Thread 同批领取，已有原生 Session 无快照可续接。SQL 查询故障另由 `history_query_failure_rolls_back_every_claim_in_the_transaction` 要求整次事务回滚。 |
| `retirement_needs_no_old_ciphertext_or_key_and_preserves_member_configuration` | schema 142 的损坏快照、缺 key 可退役。业务与私有配置保留，密钥恢复后可读；191/192/193 的 receipt 和回滚均须验证。 |

`runtime_startup::tests` 负责变量输入规则，`runtime_fleet::tests` 负责工作目录、Thread/成员/Session 隔离。慢速层 `manual_native_session_restart_keeps_conversation_identity_and_generation` 与 `discovered_entry_configures_and_freezes_without_health_evidence` 分别验证绑定重置、旧绑定/默认 Host、未知摘要和原权限。

先构建 Core，再用 `node scripts/smoke-member-environment.mjs` 验证隔离 Host/data/Skills/MCP 上的私有 RPC。CLI 与凭据均为 fixture。`node scripts/smoke-member-environment-ui.mjs` 在生产组件验证保存回读、重置 CAS/活动任务拒绝、进程启动文案与双语移动布局。历史 schema 142→145 的双 Core 验收和当前 Adapter 验收分别见[原生会话恢复](#原生会话恢复)。

## 原生会话恢复

恢复按原生 Runtime、精确 Session ID、frozen Run 输入和实际接受回执判定；明确拒绝、已接受和结果未知须分别验证。旧历史回放不能生成当前轮事件。失败的新建保留原绑定，未知输入不得重投。Codex 普通发送的新建与恢复不触发账号预查；完整健康检查另验认证。用 `-- --list` 核对名称与 feature 后运行：

| 测试入口 | 边界 |
|---|---|
| `cargo test -p rovai-core --features extended-tests --lib history_restore_`、`cargo test -p rovai-core --features extended-tests --lib only_the_native_resume_rejection` | 长历史、明确拒绝与错误分类；使用隔离进程缩小容量验证超时、取消及正常恢复，不修改共享测试进程环境。 |
| `cargo test -p rovai-core --features slow-tests --lib codex_frozen_fast_and_model_selection_reach_native_requests`、`cargo test -p rovai-core --features extended-tests --lib codex_probe_requires_login_unless_native_provider_explicitly_waives_it` | Codex 普通执行与完整检查分离，MCP/config 错误不创建后继或投递业务输入。 |
| `cargo test -p rovai-core --features extended-tests --lib codebuddy_restore_verifies` | 只读实际启动环境中的精确文件；目录错误、缺失和截短 ID 不得跨成员、跨项目或跨世代接续。 |
| `cargo test -p rovai-core --features slow-tests --lib <filter>` | 按改动分别过滤 `resume`、`bootstrap`、`binding` 或具体 Adapter，验证旧记录与新 Run 的读写栅栏。 |

macOS/Linux 上，先构建当前 Core/CLI，运行 `node scripts/smoke-member-environment-upgrade.mjs --adapter-regressions` 验证受控协议。重现历史跨版本验收时，用 `node scripts/smoke-member-environment-upgrade.mjs /absolute/schema142/rovai-core /absolute/schema145/rovai-core` 启动两个历史 Core 及其同目录配套 CLI。脚本断言源 schema 142、目标 schema 145，使用隔离 Home、Skills、MCP 与模拟 Claude/Codex，核对相同 Native Session、绑定代次及新进程的 Host＋队员配置。核对 Pi 公共/单聊同 Host 与重开后的确切 ID、原生配置/模型、历史隔离、取消或未知的零重发。受控结果与[逐 Runtime 实测](../research/runtime-monitoring/native-session-resume-2026-10-12.md)分别记账。当时的失败输入与升级路径见[复核记录](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/development/testing.md?plain=1#L2082-L2157)。

## ACP 主进程退出与继承管道

用普通子进程构造 leader 退出、后代继续持有 stdout 的情形，验证有界回收和已经收到的最后响应。
`cargo test -p rovai-core --features extended-tests --lib leader_exit_reaps_inherited_pipes_and_preserves_buffered_response` 覆盖 ACP reader。`cargo test -p rovai-core --features extended-tests --lib startup_recovery_terminalizes_an_accepted_unknown_input_without_a_waiting_blocker` 覆盖崩溃与重开。审批/工具已接受时继续验证真实副作用和未知状态，不能把终止进程视为取消已确认。原生 Command Code 使用下节当前探针，早期测试与回收证据见[当时的复核记录](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/development/testing.md?plain=1#L1979-L2009)。

## Command Code 原生 ACP

平台与菜单选择分别由 `runtime_platform_admission`、`member_runtime_configuration_admits_native_runtime_defaults` 及 Runtime Picker 夹具覆盖，分别核验平台准入状态与原因、原生默认与 UI 投影。预期准入状态从[平台合同](../contracts/runtime-platform-admission-v3.md)读取。

Command Code 的生产路径通过官方 ACP 进程验证直接 Bootstrap、同 Session 复用与精确恢复。确定性用例覆盖配置/环境改变、MCP wire、历史隔离、进程归属和正文边界。

- `cargo test -p rovai-core --features slow-tests --lib command_code` 与 `cargo test -p rovai-core --features slow-tests --lib runtime_configuration_writes` 检查 Adapter 与 dispatcher。版本标签使用 `cargo test -p rovai-core --features slow-tests --lib version_gate_accepts_native_release_labels`；纯 wire 用例使用 `cargo test -p rovai-core --lib mcp_wire_uses_session_cwd_without_a_launcher_and_preserves_literals`。
- `cargo test -p rovai-core --features extended-tests --lib native_home_and_bootstrap_control` 与 Windows 原生 `cargo test -p rovai-core --features extended-tests --lib windows_bat_entrypoint_job_owns_the_complete_child_tree` 分别验证控制消息、进程所有权；`node --test scripts/lib/command-code-bootstrap.test.mjs` 验证 Mod。
- 真实 `isolated_command_code_acp_direct_bootstrap_and_cold_resume` 需显式传 `--ignored --nocapture`，以 `ROVAI_COMMAND_CODE_SMOKE_ROOT`、`ROVAI_COMMAND_CODE_SMOKE_EXECUTABLE` 指定一次性原生夹具与官方 CLI。默认 workspace 与文档门禁仍需运行。跨平台资格、真实模型与 MCP 另行验收。

逐项失败输入、替代测试、最小命令与固定版本的取证范围见[专项验收](../versions/v1.72/command-code-native-simplification.md)与[测试准入记录](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/development/testing.md?plain=1#L2243-L2357)。

## 原生配置与凭据

`cargo test -p rovai-core --features extended-tests --lib runtime_custom_api::` 验证只读凭据来源、摘要/凭据变化、脱敏、历史快照和原生文件不变。同层运行 `runtime_startup::` 验证封闭请求与旧字段拒绝。macOS/Windows 的配置保存与迟到结果运行 `cargo test -p rovai-core --features slow-tests --lib runtime_check_environment::tests::`。冻结与重绑定也使用慢速层。`pnpm test:settings-workspace` 验证保存一次请求、失败保留草稿及两种智能体的本机设置。[原生连接编辑退役记录](../versions/v1.72/implementation-plan.md#2026-10-07-移除自定义-api-配置)。

## Cline 官方 ACP

用 `cargo test -p rovai-core --features extended-tests --lib cline` 与 `node --test scripts/lib/cline-observer.test.mjs` 验证原生 Rule、冻结隔离、工具失败与文件 mutation 配对、认证指导和数值白名单。协议/恢复使用 `--features extended-tests --lib acp::tests::`；分类全表用 `slow-tests`。拒绝审批后只收到一次 pending→failed 的回归用 `cargo test -p rovai-core --features extended-tests --lib paired_tools_accept_permission_only_denial_without_crossing_session_or_prompt`；配套定向覆盖包含 `command_code_acp::tests::`、`cline::tests::` 与 `runtime_diff::tests::`。真实安装、打包 App 和旧 Hub 实验分开取证。[官方 ACP 验证与 Hub 退役记录](../research/cline-runtime/acp-retirement-2026-10-08.md)。

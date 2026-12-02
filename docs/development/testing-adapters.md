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

安装与版本读取、目标模型目录和完整健康检查各自验证请求范围、去重和失败回执。使用独立 Core、SQLite、合成程序和可控制的阻塞点，保留替代入口、并行更新、失败来源与公开投影的对照。以下命令从仓库根目录运行。

| 合同 | 测试与断言 |
|---|---|
| 单项与目录 | `cargo test -p rovai-core --features slow-tests --lib runtime_check_environment::tests::`。核对每次主动重扫读取版本、被动刷新零查询；允许无完整健康记录的目录请求，同用途合并，不用旧健康失败覆盖当前反馈。完整检查须在连接前独立提交版本，成功或失败均保留并行重扫的新版本；替代候选须通过完整准入才取代原入口。 |
| 指纹与程序替换 | `cargo test -p rovai-core --lib windows_command_shim_content_changes_compatibility_fingerprint` 与 `cargo test -p rovai-core --features extended-tests --lib identity_checked_probe`。同一 npm/pnpm shim 下检查实际程序身份，首次或升级只做一次哈希、未变不重算，途中替换时拒绝旧结果。 |
| 模型标识与历史字段 | `cargo test -p rovai-core --features extended-tests --lib grouped_acp_models` 和 `cargo test -p rovai-core --lib read_model::message_model::`。目标参数保留模型归属、原始键与冻结值；显示缺失信息时仍区分默认与实际观察。 |
| 原生命令目录 | `cargo test -p rovai-core --features slow-tests --lib minimax_check_and_catalog`。核对 MiniMax/Kilo 的目标参数，完整原生命令输出、空/损坏/失败后的有效旧缓存；Kilo 目录禁止降级为逐模型 ACP setter/扫描。 |
| 认证、Session 与界面 | 运行对应 health、Pi Host、ZCode、Grok/Kiro 和其他 Adapter owners。身份缓存仅用于可复用静态事实；保留真实认证失败、动态模型失败、Host 错误和正式恢复。界面运行 `pnpm test:runtime-model-picker`、相关 Vitest 和 typecheck，检查可见目标、隐藏区域、缓存与迟到响应。 |

以默认 workspace 和文档治理完成集成验证。逐项废弃断言、对应替代测试和复核依据见[变更时的测试记录](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/development/testing.md#L437-L504)。

### 冷启动刷新不整类退役

扩展既有 `launch_version_uses_the_frozen_program_without_blocking_ordinary_execution`：替换 Qwen
程序后，本次启动取得当前指纹，同时同类型的 IdleWarm 和 Busy Host 在释放后仍能实际 acquire 原进程。
使用现有 Fake Host 控制 Fleet 生命周期；不宣称是真实 CLI 升级验证。Command 原冷启动更新／缺失程序、
安装禁用与删除反例保留；配置失效继续由 `runtime_configuration_writes_preserve_startups_and_retire_changed_command_hosts` 拥有。
最小命令：`cargo test -p rovai-core --features extended-tests,slow-tests --lib launch_version_uses_the_frozen_program`。
同一 owner 现验证驻留 Adapter 的调度不读程序、冷启动补齐版本／指纹、实际 Host 身份在初始化阶段进入本轮，
离开初始化阶段后不可改写，并覆盖 OpenCode 首次确定 V2 后仍以原 Binding ID 绑定当前程序证据。
ZCode 原 native layers owner 覆盖不读取安装包仍可形成 warm 兼容摘要、用户 Provider 配置变化仍生效；
原 bundle-layout owner 继续验证 cold 所需资源。Codex 的 `run_local_changes_reuse_codex_host_and_host_change_reaps_old_writer` 与
ACP 的 `trae_completed_run_enters_lru_and_reuses_the_same_host_session` 原 owner 增加磁盘替换：warm 不调用
冷启动工厂、沿用原进程身份，配置改变或 Host 退出后的 cold 仍调用准备／拒绝路径。兼容摘要与 Pi 现有 owner
验证程序版本不再构成复用门槛；不新增真实模型调用或跨平台矩阵。

### 主动检查的环境刷新

启动规则从[当前合同索引](../contracts/README.md#智能体与执行)选择 Runtime Launch；[v73](../contracts/runtime-launch-and-verification-v73.md)记录主动刷新环境的条款。
`runtime_check_refresh_tests` 是 macOS/Windows Check Manager、保存 CAS、正式状态与草稿隔离的集成 owner：使用可注入的
基础环境读取器、UUID 临时目录、私有 SQLite 和合成程序，不读取真实 Runtime 安装或账号。
它覆盖旧入口仍存在时主动检查刷新 PATH、未变输入不推进代次及独立检查继续执行、目录变化、原路径升级、
指定路径失效不回退、进程 PATH 不参与主程序选择、草稿/恢复自动不发布、
保存及新请求与旧探测交错、环境读取失败不沿用缓存。程序替换继续复用既有 identity-checked probe owner。
恢复自动的回归在基础查找目录变化后预览并保存，直接断言保存后的正式路径与版本，不追加正式检查；
同时验证其他 Runtime 设置保留、CAS 拒绝和环境读取失败不发布、同配置重试幂等。
这些跨 manager/数据库的断言不能降为单独的发现函数测试；不新增第二套协议模拟或真实模型 Smoke。
Shell capture 测试负责交互式登录参数、启动噪声、含空格 PATH、失败与超时清理。

```bash
cargo test -p rovai-core --lib --features slow-tests runtime_check_environment::tests
pnpm exec vitest run apps/desktop/src/renderer/src/runtime-check.test.ts
pnpm test:settings-workspace
```

Renderer 复用生产设置组件和既有隔离 Electron fixture，增加恢复自动、失败预览及离开后迟到结果检查。
测试中的 `userData` 与 Skill 文件目录均属于临时夹具，不启动真实 Core 或 Runtime。

## 轻量启动与 Host 复用

隔离进程夹具负责 Host 替换、冻结配置与 CLI lease；真实数据库调度入口负责 claim、Core 锁和配置生效时间。打开页面、读取状态和保存本地偏好均不得触发完整健康探测。

| 入口 | 验证边界 |
|---|---|
| `cargo test -p rovai-core --features slow-tests --lib agent_profile::`、`cargo test -p rovai-core --lib delivery_queue::` | 安装身份、调度与冻结；冷启动读当前程序，Warm 路径保持持有的 Host。 |
| `cargo test -p rovai-core --features slow-tests --lib application::tests::discovered_runtime_verification` | 文件解析及哈希期间数据库保持可读，复核身份变化时拒绝旧结果。 |
| `cargo test -p rovai-core --features extended-tests --lib codex::`、`cargo test -p rovai-core --lib antigravity::` | 正式进程收到的参数、错误、权限与正常结束。 |
| `cargo test -p rovai-core --features extended-tests --lib camp_fast::`、`ROVAI_FAST_CHECK_ONLY=1 pnpm test:camp-fast-layout` | Fast 偏好按绑定冻结、旧回执失效；打开和切换页面不产生资格请求，实际运行观测与偏好独立。 |

具体夹具计数与原测试替代关系见[历史比对](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/development/testing.md#L2010-L2054)。

## DSH 逐模型能力缓存

新增 `agent_profile::slow_tests::target_catalog_updates_accumulate_capabilities_without_reviving_removed_routes`
拥有目录事务的逐模型累积、乱序成功时间、普通刷新、来源切换与删除边界。修复前读取 B 会覆盖 A；
已有 parser 与失败快照 owner 不经过目标目录和完整检查的共同写入位置，因此复用现有 SQLite fixture
新增这一独立 owner，保持 `slow-tests` 层。没有新增表或迁移测试。最小命令：
`cargo test -p rovai-core --features slow-tests --lib target_catalog_updates_accumulate_capabilities_without_reviving_removed_routes`。

现有 Core 检查队列 owner `codex_catalog_waiters_share_refresh_without_satisfying_full_validation` 验证其他
Runtime 的同用途合并与目录／完整检查隔离；DSH 原生计数和配置变更屏障进入既有
`scripts/smoke-dsh-model-availability.mjs`，使用合成凭据和本地接收服务。60 秒过期场景仅在隔离数据库
将对应成功时间调旧，不通过睡眠拖慢验收，不修改日常数据库。生产参数控件继续由
`node --test scripts/lib/runtime-model-picker.test.mjs` 验证可见区域按需读取目录、默认模型不额外查询逐模型参数、历史显示及迟到结果保护。

## ACP、Claude 与回执

### Claude 收尾简化

用 `cargo test -p rovai-core --features extended-tests --lib claude` 覆盖原生 result、权限与插话回执两种先后顺序、EOF、用户停止、子进程树清理与迟到事件。没有 idle 时由真实进程退出结算；没有最终结果时保留失败，不能用前一次结果替代。识别到的问卷在本地拒绝，各自回执去重；后继输入、已经发送的消息和文件仍按正式边界处理。真实连续交互使用 `node scripts/smoke-claude-runtime.mjs` 的隔离 Core/Skill/MCP，要求观察终态。早期收尾计时与失效断言见[验收记录](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/development/testing.md#L505-L535)。

### 全 Runtime 空成功结果

沿用既有用例 `native_prompt_failure_is_retryable_only_when_input_was_not_accepted`
覆盖 Pi／ACP 的原生成功、拒绝、错误、整轮取消与未知；Codex 的
`codex_native_terminal_controls_host_independently_of_business_delivery` 原空 completed case
改为成功，校验无空消息、无 final digest、同 Host 后继及迟到旧终态围栏。
同一 owner 保留携带原生 error 的 completed 为失败并退役 Host。
Pi 的 `active_input_receipts_and_late_abort_keep_exact_rpc_correlation` 增加最后 assistant 无正文时清除旧进度的断言。
Antigravity 的 `stream_json_projects_tool_lifecycle_and_command_output` 扩展为空白／null／省略 response 的
成功及非法类型拒绝，原结构化失败、超时和 legacy 缺少结果 owners 保留。
ACP suffix owner 继续覆盖工具归属、最终文字采集与问卷取消后的正文，不再测试已删除的整轮问卷否决状态。
共享公开发布、Single Chat Pending FIFO 和审批选项沿用现有 owners；补发已有文字与无文字成功分开断言。

最小命令为 `cargo test -p rovai-core --features slow-tests --lib native_prompt_failure`、
`cargo test -p rovai-core --features slow-tests --lib codex_native_terminal`、
`cargo test -p rovai-core --features slow-tests --lib antigravity::tests::` 及
`cargo test -p rovai-core --features slow-tests --lib final_agent_message_uses_complete_assistant_suffix`。
`smoke-minimax-runtime.mjs --completion-only`／`--questionnaires-only` 的受控 Provider 断言已同步新规则；
未执行这些入口时，不把协议夹具通过表述为真实 CLI 或模型验收。默认 workspace 仍需通过。

### CodeBuddy 原生失败详情

扩展 `acp_rpc_error_keeps_only_allowlisted_bounded_fields` 的既有解析矩阵，覆盖 CodeBuddy refusal 的
序列化错误、`data.details/message`、脱敏、非法或超限元数据及成功／取消／其他 Runtime 的反例。
原有 TRAE 字符串与对象错误、输入接受和错误结算 owners 保留。
Renderer 既有 `RuntimeFailureNotice` owner 覆盖 CodeBuddy 的 RunCard 详情展示；原生完整链路另以
两个官方 CodeBuddy 版本及 loopback Provider 验证，不调用外部模型，不冒充 Windows 真机验收。
最小命令：`cargo test -p rovai-core --features extended-tests --lib acp_rpc_error_keeps_only_allowlisted_bounded_fields`、
`cargo test -p rovai-core --features extended-tests --lib prompt_error_after_activity` 及
`pnpm exec vitest run apps/desktop/src/renderer/src/RuntimeFailureNotice.test.ts`。

### 补充输入未知后的独立新输入

扩展既有 `active_inputs_preserve_initial_context_and_unsubmitted_sources`：A 提交后回执未知，
B 仍以独立输入 ID 路由、物化、提交和 accepted，A 保持未知且无法再次 dispatch；错误 epoch 拒绝。
首条 accepted 前等待、真实终态／取消后的不可提交与未发送回队列反例继续保留。
Adapter 的关闭通道拒绝仍由既有 active-input／Claude control owners 覆盖，未增加 Runtime 探活用例。
最小命令：`cargo test -p rovai-core --features extended-tests,slow-tests --lib active_input`。

#### OpenCode 插话与官方版本

OpenCode Steer 扩展既有 `steer_admission_uses_the_frozen_run_and_rejects_stale_or_unknown_capability`、
`steer_fault_recovery_never_replays_ambiguous_input_or_updates_a_successor` 和
`active_input_receipts_preserve_the_original_prompt_and_fence_late_sources` owners。
原 SQL／ACP 进程夹具分别覆盖严格 2.2.7／2.x 冻结资格、Steer 后成功及重开保留 Session／Binding、
既有 cleanup 后同 Session FIFO、明确未接收回队列及 accepted／unknown 不重发，另覆盖 Host 能力、精确拒绝、
两种 reader 顺序和原期限内收尾／及时停止。Host 回收不要求 Session 轮换。
OpenCode 停止探针验证旧 Host 回收及 Rovai 不重投；原生已接收输入可在同 Session 恢复后消费，单独记录原生后续效果。
最小命令分别是 `cargo test -p rovai-core --features extended-tests --lib <owner名称>`，再运行默认 workspace。
复用版本探针的 OpenCode 入口必须分别指定官方 2.2.6（`ineligible`）和 2.2.7（`receipts`／`boundaries`）绝对程序路径，
XDG config/data/state/cache 均隔离，取消继承 `OPENCODE_DB`；不复制原生日常 Session 或数据库。
受控 ACP fixture 不等同官方 Runtime／真实模型验收；实际覆盖见[本版记录](../versions/v1.72/implementation-plan.md#opencode-steer-局部接入2026-11-10)。

#### Hermes 模型和原生进程

Hermes 思考强度扩展已有 `model_selection_matches_native_provider_forms_without_suffix_matching`、
`grouped_acp_models_keep_opaque_provider_routes_and_reject_empty_catalogs` 与
`real_acp_session_model_selection_respects_native_adapter_boundaries` owners。
纯函数覆盖已知旧 ACP、字段形状及无目录值；原有协议进程 fixture 覆盖 new/cold resume、同模型
设置、模型后设置、通用默认在适配器内转换为 default、none、拒绝、缺回显和延后回显不阻断。最小命令：
`cargo test -p rovai-core --lib hermes::`、
`cargo test -p rovai-core --features extended-tests --lib grouped_acp_models`、
`cargo test -p rovai-core --features extended-tests --lib real_acp_session_model_selection`。
官方端到端入口 `node scripts/smoke-hermes-reasoning-effort.mjs <official-source> <prepared-python>`
使用隔离用户 Home/Profile/Gateway 与生产 Core/CLI；追加 `--legacy` 验旧 ACP 无覆盖可用且有覆盖
不提交任务，追加 `--real-model` 使用已授权 Responses Provider。Provider 参数断言与 ACP observer
均仅存在于验收脚本，不进入生产执行。实际版本及覆盖见[Hermes 研究记录](../research/hermes-runtime/README.md)。

Hermes 入口/逻辑 Session、Ready、接受账本、compaction 禁用、lease、CLI 单次派发与 ManagedProcess
根进程清理均扩展原 owner；迁移/历史读取仍保留。原私有 Home controller、维护 CLI 与其专属测试
随生产路径删除，不保留失效的 smoke 入口。完整退役与 successor 见 [测试归属](../research/hermes-runtime/README.md#rust-测试归属)。
当前原生验证入口 `node scripts/smoke-hermes-native-session.mjs <official-source> <prepared-python>`
使用未补丁官方源码、共享测试用户 Home、预先启动 Gateway、隔离 Core/data/Skills/MCP 与受控 Provider。
最低 Rust 命令 `cargo test --workspace` 与 `cargo test -p rovai-core --features slow-tests,extended-tests --lib hermes`。
实际结果见 [实施记录](../versions/v1.72/hermes-first-input-implementation.md)，不等同真实付费模型或跨平台验收。

Hermes 全平台普通开放扩展既有 Admission 矩阵、诊断和 Renderer owners。
Windows 的 `managed_process::tests::windows_job_contains_an_immediate_grandchild_after_leader_exit`
同时覆盖连接根进程的归属、强制终止和 Drop 后共享服务仍存活；其原有整树 Job 断言保留。
最小命令为 `cargo test -p rovai-core --features extended-tests --lib runtime_platform_admission::`
及 `cargo test -p rovai-core --features extended-tests --lib managed_process::`，默认 workspace 仍须通过。

## DeepSeek Harness ACP

Responses 工具兼容由 `dsh::tests::responses_tool_defaults_preserve_native_overrides_and_private_settings`
拥有：此前显式 `openai-responses` 路由缺少兼容默认值，工具定义省略 `strict`；测试只用临时 settings，
覆盖默认投影、Provider / Model 显式开关不复制或改写、其他协议不投影、私有字段不进入 patch、解析错误脱敏。
既有权限 owner 不拥有 Provider 配置投影，因此增加这一个独立 owner；无需数据库或真实模型。
最小命令：`cargo test -p rovai-core --lib dsh::tests::`。
构建 Debug Core/CLI 后运行 `node scripts/smoke-dsh-responses-tools.mjs`，用已安装 DSH 与受控本机 Responses
端点验证实际 wire `strict: false`、原生 Provider / Model 覆盖优先级、真实 shell 副作用与非法空理由仍拒绝。
该 Smoke 自动隔离 Core data、Skills、MCP 与 DSH Home，不使用真实凭据或远端模型；模型行为仍需真实调用验证。

新增 owner 均使用临时目录，不读取真实凭据、不启动模型；最小命令为
`cargo test -p rovai-core --lib dsh` 和
`cargo test -p rovai-core --lib frozen_permissions_preserve_native_values_without_rewriting_native_home`。

- `dsh_version_requires_the_first_acp_release` 拥有 CLI 最低版本边界：旧 rc 与 ACP 自报桥接版本不能取得准入。
  既有版本 owner 依赖其他 Runtime 的版本语义，不能证明本包的首个 ACP rc。
- `dsh_native_configuration_fences_profile_and_credentials` 拥有原生配置变更 fence：此前遗漏
  `profiles/acp/cordis.yml`，更换该 composition 的模型路由可能继续复用旧 Host；使用临时文件覆盖
  profile/凭据/settings 变化、摘要稳定与不可读拒绝。已有权限 patch owner 不拥有配置输入摘要；
  最小命令为 `cargo test -p rovai-core --lib dsh_native_configuration`，无需真实进程或数据库。
- `dsh_observation_is_exact_consumed_once_and_never_infers_exit_from_text` 拥有官方 observer → ACP 的独立文件 seam：
  串 Session、重复消费、非零退出正文伪装成功、write 显式 `before:null` 转 add Diff、edit 双字符串转 update Diff，
  以及缺少 before、edit null 和大文件的路径级回退与缺失用量字段。
  纯 ACP fixture 没有 DSH 的一次性观测文件，因此使用临时文件而非数据库/真实进程；Shell、文件与 usage 共用同一 owner。
- `frozen_permissions_preserve_native_values_without_rewriting_native_home` 拥有六种原生参数组合：原生 preset 曾覆盖
  Host 参数并拒绝 full/ask、read-only/never；测试要求 `sandbox_mode`/`approval_policy` 原样进入 patch，Workspace
  access 不收窄或改名，并确认 bootstrap 不再携带自造 MCP guard 配置。
- `dsh_catalog_migration_preserves_rows_and_rolls_back_with_its_receipt` 拥有新增 v1.59/schema 106 → 107 入口：
  旧闭集拒绝新 Adapter/Skill，扩集须保留现有行/约束并与 receipt 原子回滚。SQLite 的 DDL、trigger 与 FK
  不能由字符串解析证明，因此采用一次隔离事务及重启验证；已有 migration owner 不覆盖这个 source schema。

共享 Fleet、ACP approval、Monitoring、quota 分类、闭集和历史升级继续扩展既有测试，不新增重复 owner。
`warm_hosts_never_cross_camp_compatibility_keys` 同时拥有 DSH native lock replacement：idle/busy 都必须等待确认回收，
busy Run 不被抢占，回收失败阻断 replacement。
`node --test scripts/lib/dsh-host.test.mjs` 拥有官方扩展点的 Bootstrap/父子身份、完整 Server 遮蔽、MCP
配置投影和最小结构化 observer 合同；它明确区分 write 的显式 null 与缺失 before，拒绝 edit null/超限状态，
断言没有 Core `tools/pre-execute` 安全层，且不保存其他完整工具输出。
`scripts/smoke-mcp-projection.mjs` 断言 DSH 三组权限下 synthetic Approval 为 0；
`scripts/smoke-acp-runtime.mjs` 的现有文件矩阵对最终 UTF-8 内容作逐字节、fail-closed 断言，并断言 add `+1/-0`、
edit `+1/-1`、空文件 edit `+1/-0`；内容不匹配时即使 Diff 正确也必须失败。缺失、类型错误、超限或不可信
状态仍由 owner fixture 断言为路径级回退。
真实验证入口与隔离参数见
[DSH Parity Matrix](../research/deepseek-harness-runtime/acp-0.1.5-parity.md)。受控模型只用于明确标注的协议和权限
实验，不替代真实模型/Built-in CLI 验收。

## Codex 自定义 Provider 与 Server Runtime

`managed_process::tests::cancellation_reaps_captured_detached_children_after_parent_exit` 拥有 Linux pidfd
取消回收边界：真实子进程 `setsid` 后，原父进程先退出，已捕获子进程仍须退出，另一个同 UID 对照进程须存活。
修复前仅 killpg 会留下该子进程。既有 Unix stdio/PID owner 没有后代重挂靠状态，纯 parser 不能证明内核身份和
信号语义，因此使用有握手、截止时间和清理的最小进程 fixture，不启动 Runtime/数据库。最小命令：
`cargo test -p rovai-core --lib managed_process`（Linux）。Antigravity 则扩展既有
`structured_runtime_failure_preserves_sanitized_provider_detail` 的 exit 0/1 输入矩阵，证明明确 ERROR 的语义和脱敏
不会被非零退出码吞掉；无结构化终点仍由既有 process failure owner 负责，不新增重复测试。

`acp::tests::codebuddy_launch_preserves_native_default_and_explicit_model_selection` 拥有 CodeBuddy 启动模型选择：
RuntimeDefault 不得作为 `--model` 原生参数，显式模型仍须在 session/new 前传入。修复前传入内部 sentinel
导致 BYOK 执行被拒绝。现有 launch owner 分别拥有 Kiro/Cursor 权限，未覆盖此模型边界；新 owner 仅检查命令
构造，不创建进程或数据库。最小命令：`cargo test -p rovai-core --features extended-tests --lib codebuddy_launch_preserves_native_default_and_explicit_model_selection`。

`health::tests::codex_probe_requires_login_unless_native_provider_explicitly_waives_it` 拥有 Codex 原生认证进程边界：
同一隔离 fixture 覆盖 OpenAI 登录成功、自定义 Provider 明确免登录，以及 true、缺失、类型错误、RPC 拒绝。
既有 ACP Native Home owner 使用另一协议，不能证明 `account/read` 的语义。fixture 不修改环境或读取真实凭据，
故意返回空 capability schema，确保认证通过不会自动变成 Ready。最小命令：
`cargo test -p rovai-core --features extended-tests --lib codex_probe_requires_login_unless_native_provider_explicitly_waives_it`。

既有 `zcode::tests::official_bundle_layouts_reject_launchers_and_missing_resources` 增补官方 Linux 平面布局、
缺失 App 资源和 kernel symlink 越界拒绝；同时检查 Linux 默认位置不纳入相对 Home，不新增重复 owner。
最小命令：`cargo test -p rovai-core --lib zcode::tests::official_bundle_layouts_reject_launchers_and_missing_resources`。

`node scripts/smoke-server-runtime.mjs /absolute/server-package codex-cli /absolute/new-fixture` 是显式调用模型的
包内 HTTP 验收入口，也接受其他显式准入的 Linux Runtime。调用方须提供隔离 HOME 与私有原生 CLI 配置；脚本从新 data-dir
派生 Skills/MCP 根，验证工具的公开投影、warm/cold continuation 和运行中取消。结果保留源码提交，任何未闭合
断言均记失败，不能单独替代完整 Runtime 资格清单。

### Pi Windows 工作目录

`pi::host::tests::host_cwd_uses_safe_dos_spelling_and_rejects_extended_only_paths` 拥有 Pi 命令构造边界的
路径转换矩阵：规范化的本地英文/中文路径必须传为等价 DOS 写法；需要 verbatim 语义的路径必须明确失败。
既有 argv/Session 参数测试不检查 cwd，因此不能覆盖 Issue #346 的默认 Session 目录命名回归。
Windows 定向命令为 `cargo test -p rovai-core --features extended-tests --lib pi::host::tests::`。

独立的 ignored `native_pi_host_starts_with_canonical_workspace` 使用真实 native Pi、Managed Process 和正式
Host 参数验证 canonical Quick Chat/中文目录上的 `get_state`，不指定 Session 目录、不调用模型，并回收进程。
运行前将 `ROVAI_PI_STARTUP_SMOKE_EXE` 指向官方 `pi.exe`，将 `ROVAI_PI_STARTUP_SMOKE_ROOT` 指向独立绝对
临时目录，`PI_CODING_AGENT_DIR` 必须等于该目录下的 `agent`；Home/AppData 也应隔离，不继承认证环境。
通过 `cargo test -p rovai-core --features extended-tests --lib pi::host::tests::native_pi_host_starts_with_canonical_workspace -- --exact --ignored`
显式执行。该 smoke 证明原生进程解释 cwd 的结果，不能由命令字段断言代替。

## 队员运行环境

2026-10-12 方案 A 改写既有 `member_environment::tests`：会话快照固定、缺快照拒绝和重置才生效
随生产机制退出，原 `private_versions_preserve_credentials_and_new_launches_read_current_configuration` 改为
`private_versions_preserve_credentials_and_new_launches_read_current_configuration`；原并行进程 owner
改为 `parallel_child_processes_inherit_their_cli_environment_without_changing_parent`。
保留私有版本 CAS、事务回滚、加密、遮蔽、短凭据脱敏、重开与并行隔离矩阵，增加派生工具继承父 CLI
环境和删除覆盖恢复 Host 的断言。旧 Agents 归档 owner 保留，191/192 的 receipt 回滚保留并扩展至 193。

新增三个 `extended-tests` regression owner，分别拥有不能由纯函数覆盖的事务/进程边界：

- `codex::tests::warm_host_ignores_unreadable_environment_and_new_process_loads_latest`：真实合成 CLI
  经 Fleet 的创建任务读取配置；Warm A 不读取已损坏的新配置，新建失败不阻断其他 Thread，创建前保存的新值被读取。
  既有 Host 兼容测试不读取私有数据库，不能证明解密依赖是否仍在 Warm 路径。
- `delivery_queue::tests::malformed_member_configuration_fails_its_lane_without_blocking_other_camps`：
  坏队员配置失败结算、其他 Thread 同批领取、已有原生 Session 无快照继续。既有 SQL 故障 owner
  `history_query_failure_rolls_back_every_claim_in_the_transaction` 继续要求整体回滚，防止吞掉数据库错误。
- `db::member_environment::tests::retirement_needs_no_old_ciphertext_or_key_and_preserves_member_configuration`：
  schema 142 损坏快照及缺 key 仍能退役；私有队员配置和业务数据保留，密钥恢复后原配置可读。

最小命令先 `cargo test -p rovai-core --features extended-tests --lib -- --list` 确认 owner，再以对应
模块或完整函数名过滤运行。`runtime_startup::tests` 继续负责变量输入规则；`runtime_fleet::tests`
继续负责同 Thread/成员/当前会话隔离和工作目录兼容；`codex::tests` 的未知输入/原生恢复 owner 不变。
原生绑定重置复验 slow owner `manual_native_session_restart_keeps_conversation_identity_and_generation`。
历史 v163 fixture 在重新 claim 前补齐 191/192/193，旧迁移数据保留与回滚断言不变。

完整私有 RPC seam 使用 `node scripts/smoke-member-environment.mjs`（先构建 Core）；Host 数据、
Skill 文件目录、MCP 全隔离，CLI 与凭据均为 fixture。`node scripts/smoke-member-environment-ui.mjs`
使用生产组件验证保存回读、重置 CAS/活动任务拒绝、进程启动文案与双语移动布局，不启动 Core 或真实 Runtime。

升级后原生续接使用 `node scripts/smoke-member-environment-upgrade.mjs /absolute/previous/rovai-core`
（可加第二个候选 Core 路径，默认 `target/debug/rovai-core`）。旧 Core 必须是 schema 142 且旁边具有其
配套 `rovai` CLI；候选 Core 从当前源码构建。该 owner 用两个实际版本的 Core 与模拟 Claude/Codex，
通过正式保存、发送、执行与重启路径生成旧绑定，默认 Host 同时具有可读取的原生连接。它检查升级后的
实际 `--resume`/`thread/resume` 携带旧 Session ID、绑定代次保持，以及进程读取当前 Host＋队员配置。
私有 RPC smoke 没有执行消息，单元/迁移测试只检查记录，均不能替代此跨版本进程边界。
无需真实账号或模型；数据、Home、Skill 文件目录与 MCP 均使用自动清理的临时目录。

摘要选择的输入矩阵扩展既有 `agent_profile::slow_tests::discovered_entry_configures_and_freezes_without_health_evidence`，
覆盖两种 Runtime 的旧绑定、默认 Host 绑定、未知摘要与原权限语义。
最小命令为 `cargo test -p rovai-core --lib --features slow-tests discovered_entry_configures_and_freezes_without_health_evidence`。

## 原生会话恢复

恢复按原生 Runtime、精确 Session ID、frozen Run 输入和实际接受回执判定；明确拒绝、已接受和结果未知须分别验证。旧历史回放不能生成当前轮事件。失败的新建保留原绑定，未知输入不得重投。Codex 普通发送的新建与恢复不触发账号预查；完整健康检查另验认证。用 `-- --list` 核对名称与 feature 后运行：

| 测试入口 | 边界 |
|---|---|
| `cargo test -p rovai-core --features extended-tests --lib history_restore_`、`cargo test -p rovai-core --features extended-tests --lib only_the_native_resume_rejection` | 长历史、明确拒绝与错误分类；使用隔离进程缩小容量验证超时、取消及正常恢复，不修改共享测试进程环境。 |
| `cargo test -p rovai-core --features slow-tests --lib codex_frozen_fast_and_model_selection_reach_native_requests`、`cargo test -p rovai-core --features extended-tests --lib codex_probe_requires_login_unless_native_provider_explicitly_waives_it` | Codex 普通执行与完整检查分离，MCP/config 错误不创建后继或投递业务输入。 |
| `cargo test -p rovai-core --features extended-tests --lib codebuddy_restore_verifies` | 只读实际启动环境中的精确文件；目录错误、缺失和截短 ID 不得跨成员、跨项目或跨世代接续。 |
| `cargo test -p rovai-core --features slow-tests --lib <filter>` | 按改动分别过滤 `resume`、`bootstrap`、`binding` 或具体 Adapter，验证旧记录与新 Run 的读写栅栏。 |

跨版本真正启动两个 Core 的验收运行 `node scripts/smoke-member-environment-upgrade.mjs /absolute/schema142/rovai-core /absolute/schema145/rovai-core`；`node scripts/smoke-member-environment-upgrade.mjs --adapter-regressions` 运行受控协议对照。核对 Pi 公共/单聊同 Host 与重开后的确切 ID、原生配置/模型、历史隔离、取消或未知的零重发。受控结果与[逐 Runtime 实测](../research/runtime-monitoring/native-session-resume-2026-10-12.md)分别记账。当时的失败输入与升级路径见[复核记录](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/development/testing.md#L2082-L2157)。

## ACP 主进程退出与继承管道

用普通子进程构造 leader 退出、后代继续持有 stdout 的情形，验证有界回收和已经收到的最后响应。
`cargo test -p rovai-core --features extended-tests --lib leader_exit_reaps_inherited_pipes_and_preserves_buffered_response` 覆盖 ACP reader。`cargo test -p rovai-core --features extended-tests --lib startup_recovery_terminalizes_an_accepted_unknown_input_without_a_waiting_blocker` 覆盖崩溃与重开。审批/工具已接受时继续验证真实副作用和未知状态，不能把终止进程视为取消已确认。原生 Command Code 使用下节当前探针，早期测试与回收证据见[当时的复核记录](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/development/testing.md#L1979-L2009)。

## Command Code 原生 ACP

平台与菜单选择分别由 `runtime_platform_admission`、`member_runtime_configuration_admits_native_runtime_defaults` 及 Runtime Picker 夹具覆盖，分别核验当前平台证据、原生默认与 UI 投影。预期准入状态从[平台合同](../contracts/runtime-platform-admission-v3.md)读取。

Command Code 的生产路径通过官方 ACP 进程验证直接 Bootstrap、同 Session 复用与精确恢复。确定性用例覆盖配置/环境改变、MCP wire、历史隔离、进程归属和正文边界。

- `cargo test -p rovai-core --features slow-tests --lib command_code` 与 `cargo test -p rovai-core --features slow-tests --lib runtime_configuration_writes` 检查 Adapter 与 dispatcher。版本标签使用 `cargo test -p rovai-core --features slow-tests --lib version_gate_accepts_native_release_labels`；纯 wire 用例使用 `cargo test -p rovai-core --lib mcp_wire_uses_session_cwd_without_a_launcher_and_preserves_literals`。
- `cargo test -p rovai-core --features extended-tests --lib native_home_and_bootstrap_control` 与 Windows 原生 `cargo test -p rovai-core --features extended-tests --lib windows_bat_entrypoint_job_owns_the_complete_child_tree` 分别验证控制消息、进程所有权；`node --test scripts/lib/command-code-bootstrap.test.mjs` 验证 Mod。
- 真实 `isolated_command_code_acp_direct_bootstrap_and_cold_resume` 需显式传 `--ignored --nocapture`，以 `ROVAI_COMMAND_CODE_SMOKE_ROOT`、`ROVAI_COMMAND_CODE_SMOKE_EXECUTABLE` 指定一次性原生夹具与官方 CLI。默认 workspace 与文档门禁仍需运行。跨平台资格、真实模型与 MCP 另行验收。

逐项失败输入、替代测试、最小命令与固定版本的取证范围见[专项验收](../versions/v1.72/command-code-native-simplification.md)与[测试准入记录](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/development/testing.md#L2243-L2357)。

## 原生配置与凭据

`cargo test -p rovai-core --features extended-tests --lib runtime_custom_api::` 验证只读凭据来源、摘要/凭据变化、脱敏、历史快照和原生文件不变。使用同一入口运行 `runtime_startup::`、`runtime_check_environment::tests::`，验证封闭请求、旧字段拒绝、配置保存与迟到结果。冻结和重绑定的对应测试需启用 `slow-tests`。`pnpm test:settings-workspace` 验证保存一次请求、失败保留草稿及两种智能体的本机设置。[原生连接编辑退役记录](../versions/v1.72/implementation-plan.md#2026-10-07-移除自定义-api-配置)。

## Cline 官方 ACP

用 `cargo test -p rovai-core --features extended-tests --lib cline` 与 `node --test scripts/lib/cline-observer.test.mjs` 验证原生 Rule、冻结隔离、工具失败与文件 mutation 配对、认证指导和数值白名单。协议/恢复使用 `--features extended-tests --lib acp::tests::`；分类全表用 `slow-tests`。拒绝审批后只收到一次 pending→failed 的回归用 `cargo test -p rovai-core --features extended-tests --lib paired_tools_accept_permission_only_denial_without_crossing_session_or_prompt`；配套定向覆盖包含 `command_code_acp::tests::`、`cline::tests::` 与 `runtime_diff::tests::`。真实安装、打包 App 和旧 Hub 实验分开取证。[官方 ACP 验证与 Hub 退役记录](../research/cline-runtime/acp-retirement-2026-10-08.md)。

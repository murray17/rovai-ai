---
document_type: implementation-record
version: v1.72
authority: implementation-evidence
---

# v1.72 Runtime 发现、模型与队员配置验收记录

各节中的协议版本、结果与限制均对应当次构建。本版范围及其他主题见[实施与验收](implementation-plan.md)。

| 专项 | 证据 |
| --- | --- |
| 队员配置 | [队员拼音搜索](member-pinyin-search-validation.md)、[共享环境](shared-environment-implementation.md)、[真实环境验收](../../research/member-runtime-environment-acceptance.md)、[身份说明](model-context-change-identity-guidance-3000.md)、[专业职责](model-context-change-professional-responsibilities-30000.md)、[头像读取](model-context-change-member-avatar-read.md)、[队员创建](model-context-change-member-studio.md) |
| Runtime 发现 | [探测可用性](runtime-probe-availability-verification.md)、[局部可用性检查](usability-check-simplification.md)、[原生连接](runtime-custom-api-verification.md) |

## TRAE 组合模型选择（2026-11-29）

受测的 TRAE 0.216.0 和 0.217.0 拒绝通过配置项提交组合 ID，0.209.1 接受。
首次出现拒绝的版本待定位。会话准备改用
[`session/set_model`](../../contracts/runtime-launch-and-verification-v99.md#trae-显式选模)。
已保存的模型 ID 可直接用于下一次执行。选模成功后，当前 Run 和 Host 缓存共同废弃旧模型快照。
该方法是受测 TRAE 版本保留的历史兼容接口，ACP schema 0.13.5 已移除这组实验 API。[ACP 变更记录](https://github.com/agentclientprotocol/agent-client-protocol/blob/main/CHANGELOG.md#0135---2026-06-01)

`session/set_model` 返回 `-32601` 时，Core 在同一 Session 回退到 `session/set_config_option`，沿用已保存的 ID。
回退回包可提供新的模型快照，其他选模错误沿现有失败路径返回。

- `trae_completed_run_enters_lru_and_reuses_the_same_host_session` 保留默认模型的两次目录读取，
  增加两轮显式用例，验证组合 ID 原样传递、第二轮准备前的 Host 缓存、强度选项顺序和回包中的实际模型。
- `real_acp_session_model_selection_respects_native_adapter_boundaries` 验证恢复会话后选模被拒时，
  错误保留原生详情并沿会话准备错误返回，原会话仍可识别。
  方法缺失的用例覆盖一次回退、原生快照更新、空回包及回退被拒时的原生错误。

验证命令为 `cargo test -p rovai-core --features extended-tests --lib acp::tests::`。

### 隔离真机验收

在 macOS arm64 使用独立 Core 数据、Skill 文件目录、MCP 配置和 `TRAE_HOME`。

- TRAE 0.216.0 同一数据库、队员和对话的新旧 Core 对照通过。基线 `4e9324767` 发送
  `session/set_config_option(model=glm-5.4/high)`，收到原生 metadata 解析错误，Run 以
  `runtime_launch_failed` 结束，Prompt 为零。修复版沿用保存值，原样发送
  `session/set_model(glm-5.4/high)`，一次 Prompt 后正常回复。
- 热复用保留 Host 与原生 Session。Core 退出后通过 `session/resume` 绑定同一原生 Session，
  重新应用选模并发送一次 Prompt。
- 从 `glm-5.4/high` 改为 `glm-5.4/low` 并发消息后，只读同一个
  `TRAE_HOME/cli/sessions/**/rollout-*.jsonl`。两轮的 `turn_context.payload.effort` 分别为 `high` 和 `low`。
- `glm-5.4/max/high` 收到选模确认并正常回复。切到跟随智能体默认后，协议只发送 Prompt。
- TRAE 0.209.1 的 macOS arm64 二进制与 sidecar 均通过官方 manifest 的 SHA-256 校验。
  修复版原样提交 `glm-5.3/high` 并在一次 Prompt 后正常回复。

## 安装版本刷新当前入口修正（2026-11-11）

基线为 `171f80bad4813b4f848ade4b33b91a5422ad954a`。
随后合入 `main@8bc31ecb3`；Rust 源码与已验收提交一致。
这是安装版本投影的局部修正，不涉及 Context、Bootstrap、Manifest 或 Renderer 格式。

### 问题与实现

Homebrew 将稳定入口从 2.2.6 转到 2.2.7 后，旧 Cellar 程序和旧 OpenCode Host 仍存在。
原后台请求只验证 Host 冻结的 canonical 路径，导致用户发起后续 Run 时，安装版本行仍被旧目录钉住。

`refresh_runtime_version_for_launch()` 在后台按当前 Runtime 的既有发现规则解析入口，
保留显式程序路径、手动／自定义归属与必要的缺失入口 fallback；选中后仍只执行一次适配器版本命令。
解析的新目标登记自身读取顺序，并通过原安装、搜索代次和文件身份围栏提交到既有版本行。
Manager 以当前安装目标和捕获环境判断自动限频／合并，不因 Warm Host 留有旧路径拒绝同一安装的请求。
入口读取失败继续计入十分钟间隔，自动失败不更新可用性，不在版本失败后改试其他程序副本。

没有 Fleet 获取／释放／清扫、Host 基线或退役调用变更；旧 Run 的版本不被安装投影更新覆盖。
当前入口确实改变时的既有身份处理保留。合同只增补 [Runtime Launch v89](../../contracts/runtime-launch-and-verification-v89.md)，
Architecture 当前入口同步；v88 及其 Pi 真实升级验收记录保持原范围。

### 验证归属

扩展现有 `manual_rescan_reads_versions_and_discards_replaced_version_responses`，新增 Rust 测试函数为零。
在原私有 Core／Check Manager／可计数合成程序 owner 内覆盖：自动 PATH 与显式稳定链接分别指向新目录、
旧程序保留、安装行更新、原 Warm Host 可复用、当前 Run 版本保留、后续旧 Host 请求共享新目标限频，
以及用户固定旧版本绝对路径时不自动改选。另覆盖新目标版本失败不回退副本、失败静默及解析后命中缓存不移动尝试时间。
扩展既有 `warm_compatibility_matches_process_inputs_across_acp_adapters`，在保留同路径 patch 用例的基础上，
增加 canonical 目录变化后的 OpenCode Host／Binding／Native Session 兼容性断言；ACP 生产生命周期代码不变。

修复前，相同回归稳定在等待安装版本更新处失败；修复后的最终相关 owners 为 40 passed。
默认 workspace 为 484 passed、1 ignored；TypeScript 与完整 `pnpm test` 通过，包含 Vitest 3274 passed／2 skipped、
Node 主测试组 377 passed／2 skipped，文档单测 10 passed，格式及文档差异门禁通过。
本轮是隔离合成程序与现有兼容性 owner 验证，没有将其表述为真实 OpenCode／LLM 的新版日常 App 验收。
同步主线后的首次 Node 全量重跑出现一项既有文件预览 watcher 一秒等待超时；该模块与主线字节一致，
单独复查 59 项及完整 Node 重跑均通过。未修改该模块或测试期限，原失败记录保留，不宣称其根因已修复。
最小命令：

```sh
cargo test -p rovai-core --features slow-tests,extended-tests --lib manual_rescan_reads_versions_and_discards_replaced_version_responses
cargo test --workspace
```

## 手动目录刷新并发与 DSH 语义收尾（2026-11-10）

- 基线为 `1efd3f7194236550e0d4e9c762120e7307990a74`。DSH 强制刷新读取完整目录，保留 #1058 的控件、缓存身份及 Run 边界。
- 先扩展原 Codex owner：以原提交锁及 Manager acknowledgement 确定普通 worker 已启动但尚未决定是否复用 Fresh，
  再发强刷及重复强刷。修复前第二个请求被合入普通任务、断言失败；修复后强刷排队且重复请求合并，最终仅一次原生 `model/list`。
  原 `runtime_check_activity_has_two_slots_and_one_terminal_owner` 同时覆盖目标进度归并时不能折入强刷，未增加 Rust 测试函数。
- 只收窄运行中任务的合并条件，保留未启动任务升级强刷的能力；删除运行后无效的布尔赋值。
  不增加共享原子状态、阶段事件、调度器或持久字段，普通 Run 不参与该流程。
- 原 Electron picker 回归先确认 DSH 手动刷新仍有一次 `cacheOnly`，且没有读取完整目录。
  修复后先发送无 `modelId` 的目录强刷，再走原目标入口，前端预读为零；Core 自行复用有效目标缓存。
  已成功目录立即供候选使用，后续参数补读失败也保留目录与用户选择；页面／目标和最终结果校验继续沿用原归属检查。
- 两条定向回归已完成失败到通过的验证；Codex 目录 owner 1 passed，原 Electron picker owner 1 passed，
  其中新增断言覆盖 DSH 先读目录、无缓存预读、目录成功但后续参数失败仍保留候选。
  类型检查、50 项相关单元、前端全量 3,251 passed / 2 skipped（275 文件）、Node 末组 377 passed / 2 平台 skipped、
  默认 Rust workspace 483 passed / 1 ignored 及 Desktop/Web 构建通过。
  主目录既有 ignored 原型含失效 Markdown 链接，因此同一通用文档门禁与 10 项文档单测在只含已提交文件的验证副本中通过，
  没有移动这些原型、放宽 checker 或增加例外。完整日志与交付结果保存在本轮验收资料中。

## 模型选择器 v3 交互稿落地（2026-11-09）

- 基线与提交为 `33979e07f76b2beea61cafdc13e3f155f38a62e6`、`961986390`。PR #1058 已合入并完成本机安装。包含 #1056、#1057 的健康检查解耦、身份隔离与重启代次修复。
- 模型菜单搜索框右侧固定清除与刷新位置，刷新原位转动、阻止重复点击并保持键盘焦点；删除状态条和独占重试行。
  首次无真实目录才显示中性加载占位，历史列表刷新保持搜索、选项和滚动；失败继续保留保存值、默认项和手工输入。
  自定义 ID 操作固定在滚动区外、默认项上方，显示标题、等宽 ID 与箭头；保持完整 ID 去重、IME 和键盘选择语义。
- 关联参数保留原下拉及加载指示，不加 DSH 参数刷新按钮；MiniMax 继续使用同款交互及既有逐模型补齐。
  原 `runtime.modelCatalog.open` 增加可选 `forceRefresh`，显式刷新绕过接口、worker 和 DSH 的 Fresh 短路，
  使用原请求队列与合并、身份校验、保存路径；`cacheOnly` 优先。标记只存在于请求生命周期，不增加持久字段或缓存。
- Rust 扩展现有 Codex 进程/数据库 owner：普通 Fresh 访问零原生读取，强制刷新实际取得新目录且不要求健康 Ready；
  前端原 picker owner 增补固定刷新、焦点、pending 去重与标记传递，并将旧重试操作迁到模型菜单。
  `runtime-check.test.ts` 覆盖 Codex、DSH、MiniMax 的刷新意图透传。没有新增 Rust 测试函数。
- `pnpm typecheck`、2 文件 / 50 项相关单元、隔离 Electron picker、Desktop/Web 构建及通用文档门禁通过。
  UTC 前端全量：275 文件、3,251 passed / 2 skipped；Node 末组 377 passed / 2 平台 skipped。
  默认 Rust workspace：483 passed / 1 ignored。正式生产组件及 CSS 的离线目录夹具复跑 v3 的 14 条交互路径，
  英文首次加载、刷新失败和手工选择检查通过；五主题、三尺寸、缩放、DSH 迟到响应均由既有 owner 覆盖。
- `--features slow-tests --lib catalog` 广筛为 45 passed / 4 failed / 1 ignored：Codex、Pi、MiniMax 目录 owners 通过；
  Claude 用例因并发环境中的 PATH 缺失系统命令失败，独立重跑 1 passed。
  其余为 v104/v105/v107 的旧迁移夹具分组 CHECK 约束失败；对照 main，该 DB 文件仅增加说明注释，
  这些迁移与测试未改动。本轮记录该额外范围的失败，不修改迁移或测试准入。
  未运行真实模型或使用日常数据验收；安装采用专用 daily 打包/验签门及独立 userData / Skill 目录启动验收。

## 模型目录与强度共享加载修复（2026-11-09）

基线为 `1d6a56920b6fceb4feda7b48e074ad887c8036fc`。该次验收覆盖目录读取与共享加载。Data Contract 为 v1.72 / schema 172。
环境代次记录只记录数字，目录清理移回已确认实际输入变化的分支；不增加字段、表或 Migration，接口和共享安装投影保持。
整理期间 main 合入 #1054，保留其普通 UI 轻量版本检查、独立目录读取、目标安装发现、身份复核和原生错误反馈。
本分支只补齐未覆盖的失效路径、共享 Renderer 生命周期与诊断目录提交，不恢复旧分支的重复解析或调度分支。
随后同步 #1055：启动设置页对未保存草稿使用 `runtime.startup.inspect` 的改动完整保留；
上游 `revalidateAfter` 修复由现有共享 `ensureCatalog` / `runtimeModelCatalogIsFresh` 承接，不恢复旧 `RuntimeModelPicker`。
保留上游受控时钟回归并合并原有共享加载、Pi、DSH 与隐藏页测试；文档同时保留原值展示规则。
本次同步不修改 Core、数据库或协议，原目录修复提交 `1ed54025a` 保留，不改写已推送历史。

当前语义由 [Runtime Catalog](../../architecture/runtime-catalog-boundaries.md#模型目录缓存与执行事实)、
[Runtime Launch v74](../../contracts/runtime-launch-and-verification-v74.md#用户界面)、
[队员配置](../../ui/components/member-identity.md)及[引导页](../../ui/components/first-run-onboarding.md)拥有。

- 目录读取和提交不要求历史健康 Ready，也不回退完整检查；目录 pending 不投影机器检查。
  同用途请求合并，排在完整检查后先复用它已经提交的有效目录。保存值原样保留，目录不改草稿和运行门槛。
- 删除健康 `stale_at` 与目录时间的比较；同身份的认证/健康失败保留目录。
  真正的程序/安装配置/有效环境变化，在既有失效路径里清空 `model_catalog_succeeded_at`，并继续拒绝旧身份写回。
  同身份版本、静态快照和健康补写保留自己的成功目录，完整诊断后续失败不丢弃已经取得的目录。
- Renderer 保持一个共享加载所有者；进入与打开列表时核对 `revalidateAfter`，同一观察的共享缓存状态优先，
  过期重入可重新读取。普通健康元数据不重启读取，真实成功时间清空时结束旧请求作用域。
  DSH 在 `cacheOnly` 返回后重新核对 pageActive、key 和 generation，再决定是否启动补读。
  目标补读结束复用既有 `runtime.availability.updated` 安装投影，其他队员可收到目录更新，不建立健康检查状态。
  引导页直接返回目录，安装投影独立刷新，投影失败不改写成功目录。
- MiniMax 保留原遍历与临时 Session，RPC 错误保留 code/data。
  本机官方 mcode 0.6.12 包的 `run-acp-command-MV4O4NBX.js` 静态源码确认：模型选择不在当前原生列表时
  返回 `-32602 / Model selection is not advertised.`，无附加 data。只跳过这类明确响应；方法、内部、
  其他参数错误、未知 data、断连和坏协议均使整轮失败并保留旧目录。没有运行该 CLI 或真实模型。

验证扩展既有 Rust owner，不增加测试函数：

- `health_failures_preserve_catalog_and_identity_changes_invalidate_it`（原 `failed_probe_keeps_the_last_successful_catalog_and_marks_it_stale`）：
  同身份认证失败仍可见，旧健康 stale 之后的新目录遇到配置变化仍失效；修改 Claude 后重开测试库并重记代次 1，Codex 目录仍保留，Codex 自身设置变化仍失效。
- `discovered_entry_configures_and_freezes_without_health_evidence`、`fingerprint_change_revokes_ready_but_retains_lkg_and_hides_old_attempt`：
  元数据穿插提交、当前程序替换与旧请求拒绝；保留历史 JSON 不等于有当前成功目录。
- `codex_catalog_waiters_share_refresh_without_satisfying_full_validation`：用途隔离、排队后复用、schema 失败保留目录及身份 fencing。
  同一 owner 继续验证目标补读通过既有安装事件发布、不创建健康证据。
- `minimax_check_and_catalog_keep_their_intent_and_complete_options`：明确模型拒绝、`-32603`、`-32601`、一般 `-32602`、未知 data 与传输/协议失败。
- `independent_checks_refresh_unchanged_inputs_and_join_same_target` 和
  `saved_configuration_and_new_check_cannot_join_or_be_overwritten_by_old_probe`：main 已将版本与目标同步请求统一为 `UserCheck`，本轮保持并补跑，
  保留同用途合并与旧配置拒绝；目录隔离继续由目录 owner 覆盖。

main 已将原 Ready 前置条件的 `health::tests::catalog_refresh_requires_current_full_acp_evidence` 与生产判断一起退役；
主动完整检查的能力校验仍保留，由以上目录/事务 owner 负责新边界。Renderer 复用参数单元与隔离 Electron picker owner，
覆盖 Fresh 已过期、同观察降为 Expired 后重入、健康元数据、真实失效、DSH 迟到缓存未命中；
`runtime-check.test.ts` 执行生产引导回调，验证投影 pending/失败均不延迟或拒绝目录成功。

原交付基线 `a8a60a41f` 的验证（`1ed54025a`）：

- `cargo test --workspace`：483 passed / 1 ignored；`agent_profile::slow_tests::`：32 passed。
- `application::runtime_check_environment::tests::`：10 passed，包含上述两条旧同步 owner 和 MiniMax owner。
  Codex 目录 owner（含目标安装事件）、Pi 独立观察 owner、MiniMax 错误矩阵和
  `catalog_refresh_skips_version_and_help` 均定向通过，均为非零用例；没有以默认层替代 slow-tests。
- `TZ=UTC pnpm test`：274 个 Vitest 文件，3,203 passed / 2 skipped；末组 Node 377 passed / 2 平台 skipped。
  干净基线的 Product Contract Fingerprint 断言与 schema 172 一致，未修改其测试或 schema 常量。
- 类型检查、隔离 Electron picker、Desktop/Web/只读执行页构建、macOS arm64 Core 三个 debug sidecar 构建通过。
  通用文档单测与治理门禁使用当时的真实 main base `a8a60a41f`；交付范围按相对该 main 的完整差异核对。

同步 #1055 后的定向回归：类型检查、参数与目录请求单元测试（2 文件 / 50 passed）、隔离 Picker（1 passed）及
隔离 Settings Workspace（1 passed）通过。受控时钟覆盖截止前复用、到期但 Core 仍投影 Fresh 时主动读取、
等待期间不重复、纯时间流逝与隐藏页不启动后台读取、过期后页面重入；启动检查只发送 `runtime.startup.inspect`，
携带未保存路径和环境草稿，不发送 `runtime.startup.check` 或保存全局状态。
通用文档门禁以当前真实 main base 执行；Core 源码相对原交付无变化，不重复声称执行了新一轮 Rust 全量测试。

按用户最新要求，候选区静默降级：失败或 deferred 保留同身份已有列表，首次没有目录时只显示原生默认项、
已保存模型/强度和手工模型 ID 输入，不显示目录错误、失败摘要或环境更新文字；保留原“重试”按钮，不新增入口。
删除已被替代的错误详情状态和 props，不修改全局错误函数、协议或原生诊断日志，也不隐藏保存/运行自身的失败。
扩展既有 Picker owner：普通 Error、可克隆 failure、无 message 对象、空目录、两个入口的 deferred 及 DSH 内部拒绝，
均验证静默列表、保存值不变、手填可用、原生默认可选、无额外自动读取。相关单元测试 3 文件 / 58 passed、类型检查及隔离 Picker 通过。

重启缓存回归修正：原 SQL 在 `generation 2 → 1` 时误清其他 Runtime 的目录，改动前已在既有
`health_failures_preserve_catalog_and_identity_changes_invalidate_it` 中复现“Claude 编辑后重启仍保留 Codex”断言失败。
`record_runtime_search_environment_generation` 恢复单纯记录；目录清理在 `refresh_runtime_check_environment` 的
`changed = !current.same_inputs(&search)` 分支执行。程序身份与按 Runtime 保存配置的原有失效规则继续保留。
同一 profile owner 覆盖重开数据库、代次回到 1、其他 Runtime 缓存保留及 Codex 自身配置变更失效；
既有 `fresh_formal_and_draft_checks_preserve_program_selection_and_private_state` 覆盖相同输入保留、真实 PATH 输入变更失效且选中程序不变。
新增回归均扩展既有 owner，Rust 测试函数净增 0。修复后的 profile 模块 32 passed，Renderer 58 项相关单元、
隔离 Picker、真实 Electron bridge、类型检查及 UTC 前端全量通过；Runtime 环境模块、workspace 与最终打包安装结果记录在本轮任务验收附件中。
本轮按用户要求安装到日常位置，采用非终止安装交接；当前会话进程保留，备份不删除，独立 userData/Skill 文件目录用于打包启动验收。

加载文案继续收口：移除模型与强度菜单的“正在读取可选项…”及对应文案 prop，pending 只沿用现有布尔状态与 aria-busy。
冷缓存等待期间直接保留原生默认项；有历史时继续展示历史，原值、选项、手工输入及读取生命周期保持。
此轮不修改 Core，沿用参数/目录单元测试与隔离 Picker owner 验证冷/热等待均无加载说明且菜单仍可操作。
类型检查、2 文件 / 50 项相关单元测试、隔离 Picker 与通用文档门禁通过；Core 与上一安装提交相同，不重复执行 Rust 全量回归。

相对当前 main 保留原目录修复、展示修订与一次 main 同步合并，完整差异为 21 个文件：Core 的 `agent_profile.rs`、`agent_runtime_adapter.rs`、
`application.rs`、`db.rs`、`runtime_check_environment.rs`、`health.rs` 与现有 `runtime_check_refresh_tests.rs`；Renderer 的
`MemberRuntimeParameters.tsx`、`RuntimeModelSearch.tsx`、`RuntimeParameterSelect.tsx`、`BusinessApp.tsx`、
英文文案及两个现有单元测试；两个 picker fixture 文件；本文及四份既有架构／合同／界面文档。

本轮验收使用临时数据库、受控原生协议夹具及独立 Electron userData，不修改日常 App 或叮叮目录；
不将这些结果表述为真实账号、真实 Run 并发或 Windows/Linux 实机验收。

## 队员智能体名称搜索（2026-11-09）

- 基线为 `1d6a56920b6fceb4feda7b48e074ad887c8036fc`。
- `member-mention-search.ts` 从现有产品目录生成搜索键，补齐已确认简称，依据当前 `runtimeKind` 匹配。
  产品名和查询使用 NFKC、小写并去除空格、连字符与下划线；只作完整／前缀匹配，模型和展示标签不参与归属。
- `member-search.ts` 保留姓名／角色原有模糊和拼音资格，额外区分完整、前缀与其他模糊匹配。
  Composer 先按当前会话／可邀请资格排序，再按确认的六级相关度稳定排序，按 `agentId` 去重后应用原候选配额。
  空查询、广播、邀请与具体 Member Atom 的插入、草稿和投递沿用原路径。
- 公屏、Pending 和使命描述复用同一搜索入口；没有 Core、Schema、模型输入或 Runtime 启动改动。
  当前交互规范同步至 [Member Typeahead](../../ui/components/structured-mentions.md#member-typeahead)，
  局部可逆选择不满足 Version Decision 的准入门槛。
- 定向 Vitest 两个文件 97 项、`pnpm typecheck` 与 `pnpm build:desktop` 通过。
  `TZ=UTC pnpm test`：274 个 Vitest 文件、3,243 passed / 2 skipped；Node 主套件 377 passed / 2 skipped，
  文档、Skills 和 Electron sandbox capability 门禁一并通过。
  `CARGO_BUILD_JOBS=4 pnpm test:rust:pr`：默认 workspace 483 passed / 1 ignored，无 Rust 输入改动。
- `pnpm test:composer-input` 三个 owner 全部通过：原生 Composer 49 个场景、Web 链接及公屏／Pending 邀请。
  原生场景验证 `@com`、皮皮与 PI 的排序、方向键／Enter 的实际选择和准确的 Member Atom；
  生产 ThreadWorkspace 验证公屏／Pending 的 `@cod`、`@CODEX`、在队优先和待邀请身份，使命描述验证同一智能体前缀。
  邀请夹具的 member-search report 共 18 项，包含 5 个智能体搜索场景，截图与 JSON 交付至本次 Thread 附件目录。
- 组合夹具首次停在已过时的默认分组／无选中 Tab 断言。使用上述基线 SHA 的 Composer 和姓名搜索源码进行
  Vite load 替换，在独立临时 userData／Skill Library 下复现同一断言；当前组件已为单类别 Tab 面板。
  本次仅将该夹具更新为现有规范的默认队员 Tab、三类别循环和自动标题类别，并等待真实标题候选返回；
  同时补齐本次智能体搜索场景，没有更改生产 Tab、分类或引用逻辑。
- 通用文档门禁使用上述真实 base SHA；`git diff --check` 通过。验收范围为本机 macOS 的生产组件夹具，
  使用独立临时 userData／Skill Library，不启动日常 App、Core 或真实模型；不宣称跨平台整机验收。

## Shell PATH 探测边界（2026-11-09）

- 基线为 `913b46095cd212f41019affa1844828c84527bf0`。Issue #1050 涉及 Shell 无换行启动输出。
- 生产改动仅在 `capture_shell_path_from` 的原 `printf` 格式前加入 `\n`，保持同一次输出。
  随机标记、`-ilc`、严格三行校验、原总期限、64 KiB 累计上限与管道／进程组清理保持。
  属于内部输出边界修正，不改变当前 Architecture／Contract 或模型输入，无需新增 Version Decision。
- 扩展既有 `shell_path_capture_uses_interactive_login_and_bounds_failures`，不新增 Rust 测试函数。
  合成 Shell 始终调用真实采集器；六种启动输出分别为无输出、带换行文本、无换行文本、ANSI、OSC、
  仅回车结尾，均核对准确的含空格 PATH；ANSI／OSC 等片段另核对实际输出字节。
  空 PATH 独立保留成功捕获及空路径分量语义。
- 保留原异常退出、缺标记、超限、超时和后台持有 stdout 用例，补空 stdout、开始有效而结束缺失／不匹配、
  完整探测块后异常退出。失败结果不得返回路径；原有界返回断言保留。
- 修复前在生产代码未改时执行该 owner：无换行普通文本、ANSI、OSC 和仅回车四种输入均为
  `Failed, paths=[]`，测试在运行全部场景及清理后统一报告失败；其余场景通过。
  最小命令：`cargo test -p rovai-core --lib runtime_discovery::tests::shell_path_capture_uses_interactive_login_and_bounds_failures -- --exact --nocapture`。
- 修复后同一 owner 通过：1 passed，覆盖 7 个成功输入和 10 个失败／资源边界场景。
  `pnpm test:rust:pr` 默认 workspace 为 483 passed / 1 ignored；`cargo fmt --all --check`、
  `pnpm typecheck` 与 `git diff --check` 通过。
- 完整 `pnpm test` 首轮在 `Pacific/Honolulu` 为 Vitest 3199 passed / 2 failed / 2 skipped，
  两项失败均为 `AboutUpdatesSettings` 固定 UTC 日期的断言：`2026-08-24T08:00Z` 在本机显示为 8 月 23 日。
  该测试与生产组件的 Git blob 均与基线一致。`TZ=UTC` 定向 31 项通过，再执行完整
  `TZ=UTC pnpm test`：274 个 Vitest 文件、3201 passed / 2 skipped；末组 Node 377 passed / 2 skipped，
  文档、Skills 与 sandbox capability 检查一并通过。未修改前端日期处理或测试断言。
  通用文档门禁使用上述真实 base SHA 复核最终记录。
- 安装包验收尚未执行。本机未安装 asdf，也未准备非默认 asdf 目录及旧安装包的隔离升级环境；
  Dock 冷启动、退出后重开、升级后重开、主动重新检测，以及 CLI 启动／完整能力检查均保持待验收。
  合成 Shell 回归不代表这些端到端结果；未启动日常或验收 App、Core、真实智能体和模型任务。
- 自动模式的已保存入口回退、发现失败状态写回继续单独跟踪，本次不修改；Issue #1050 保持打开。
  本轮交付按用户偏好提交并推送任务分支，后续复用此 worktree。

## 模型目录兼容与原生执行（2026-10-29）

现场 Copilot 1.0.105 的 ACP `session/new` 返回重复 `auto`；旧共享快照校验以重复 ID 拒绝整份目录。
共享归一化合并模型、参数与枚举，保留可用条目；缺少默认项不否定 Ready。目录失败保留已有有效缓存及
成功时间。明确模型与参数不再被目录过滤、补默认值或阻断，ACP/Codex/Pi/Antigravity/ZCode 复用原生
设置路径；MiniMax 的逐模型补充和 Pi Provider 异常局部处理。前端保留覆盖值并显示“尚未核对”。
本次不新增日志、审批、schema 或模型上下文。规则由 [Runtime Launch v74](../../contracts/runtime-launch-and-verification-v74.md) 拥有；属于可逆兼容修复，无需新增 Version Decision。

验证归属：扩展既有 Adapter 目录矩阵、AgentProfile 保存／缓存 owner、ACP/Codex/Pi 真实协议进程 fixture、
health 的目录／启动 owner 与 ZCode 内存协议 owner；不新增 Rust 测试函数。原“目录缺失或未枚举配置必须
失败”、Pi 单 Provider 失败清空目录、Renderer 自动删除覆盖值的断言随旧行为退役，以原生调用／拒绝和
保留用户意图断言替代。跨 Runtime 输入矩阵留在纯函数 owner，进程测试只证明原生协议传递。
Renderer 复用参数单测与隔离 Electron Picker fixture；不使用日常 userData，不启动模型 Prompt。

验证结果：

- `cargo test --workspace`：479 passed、1 个既有 ignored；`cargo fmt --all --check` 通过。
- `cargo test -p rovai-core --features slow-tests,extended-tests --lib` 的定向 owner：Adapter 目录矩阵、保存意图与缓存、
  Codex/ACP/Pi 原生传参、ZCode 目录外模型、Antigravity 无目录启动、ACP 健康与 MiniMax 目录检查均通过。
  ACP 进程 owner 独立运行通过，避免并发环境 fixture 临时 PATH 对 `env python3` 的干扰。
- `pnpm typecheck`、`MemberRuntimeParameters.test.ts`（35 passed）、`pnpm test:runtime-model-picker` 通过。
  隔离 Electron 验证失败抛错／空失败响应保留缓存、参数不清空、手填 ID、异步读取、Day/Night 和窗口缩放；
  复核真实生产组件截图，无布局改动。Impeccable detect 返回空问题列表。
- `pnpm docs:test`、`pnpm docs:check`、带固定 base 的 `pnpm docs:check:ci` 通过；新增生产日志扫描为空。
- 真实 Copilot CLI 1.0.105，经本分支构建的 `rovai-host`、全新隔离 data/Skills/MCP 查询：24 个唯一模型、
  `auto` 一项、`claude-opus-5.5` 保留 `low/medium/high/xhigh/max`。启动配置代次变更使首次请求 deferred，
  同一隔离实例重读 completed/fresh；第二次正常目录读取 not_required 且目录相同。查询约 3.5 秒，无 Prompt。
  隔离 Host 已关闭，临时数据与派生 Runtime files root 已清理，日常 App 配置未改。

真实原生验证只覆盖 Copilot 的目录查询；其他 Runtime 用确定性协议 fixture，未声称付费模型调用或跨平台实机验收。

提交 `9f10e14ae` 审查补修：既有目录矩阵复现 DSH 非对象 `_meta` 在写入 `dshSource` 时 panic；
既有 Codex 请求 owner 复现数字 `reasoning_effort` 被 `.as_str()` 静默省略。共享归一化现局部忽略异常
元数据，保留模型及重复条目的有效元数据；DSH 补充字段保留原元数据。提交 `61f9f701c` 同时加入了
Codex 键／类型提前报错；该拦截误拒绝系统 Fast 审计字段，已由下述可用性补修撤销，目录外值透传保持。
当时扩展原目录与请求 owner 的输入矩阵，没有新增 Rust 测试函数。
当时定向命令 `cargo test -p rovai-core --features slow-tests,extended-tests --lib -- agent_runtime_adapter::tests codex::tests`
通过 50 项，1 项既有真实 Runtime 手动测试保持 ignored；修复前两个回归 owner 均失败。

Fast 可用性补修按 User 最新取舍执行：移除 Codex 新增的键／类型启动拦截，字符串 `reasoning_effort`
原样映射到 `effort`。`serviceTier` 保持费用审计用途，发送仍只消费 `camp_fast`；开启、关闭、未设置
分别发送 `priority`、`default`、省略 `serviceTierForTurn`。所有共享目录归一化、DSH 元数据保留、缓存和
草稿保留修复不变；不新增日志、审批或目录白名单。未知键与非字符串参数的完整映射／错误呈现待后续
完善，本轮不作为交付门槛。

回归保留 DSH 异常元数据矩阵、目录外参数透传与原生 RPC 拒绝；撤销“异常输入必须提前拒绝”的断言。
新增唯一 Core 启动 owner `codex_frozen_fast_and_model_selection_reach_native_requests`：既有 Adapter
进程 fixture 直接调用 RPC，不能覆盖 Core 的启动前拦截，终态 owner 则只拥有退出／复用语义，因此不能
靠辅助函数或重复终态断言证明该回归。它复用现有隔离 Core／Run fixture，经过正式 Fast 保存与冻结、
完整配置持久化与加载、`launch_agent_run`，检查实际 `thread/start`、`turn/start` 请求；覆盖 Fast 三态
与默认／显式模型的六种组合，不调用真实模型。最小命令：
`cargo test -p rovai-core --features slow-tests,extended-tests --lib codex_frozen_fast_and_model_selection_reach_native_requests`。
该 owner 修复前在默认模型 + Fast 开启时复现 `serviceTier has no native parameter mapping`，修复后
六种组合全部通过；断言未设置时字段缺席，审计 `serviceTier` 不进入原生请求，目录外字符串完整传递。
测试专用 task-local CLI 路径使正式 Core 启动仍使用临时夹具，不修改共享构建目录或日常 CLI，发布构建不含此入口。
本轮复验：新增启动 owner 通过全部六种组合，Adapter/Codex 定向 50 passed / 1 个既有 ignored，
`cargo test --workspace` 479 passed / 1 个既有 ignored；格式、文档通用门禁通过，新增生产日志语句为零。

## Runtime PATH 与主动检查一致性（2026-10-26）

- 基线为 `db8cd6e34aa9e0348fa750020105acf8f04869fd`。
- Issue #891：启动复用公共采集策略，macOS/Linux 只采集交互式登录 shell PATH；主动单项检查总是先刷新。
  旧 `interactiveShell` 字段兼容接收，策略由 Core 决定。Windows、超时、输出处理、回退和候选排序沿用原实现。
- 环境输入比较、未变代次、发布时重读最新配置、结果围栏和检查合并保持；普通运行不逐消息重扫，
  不增加全局检查门禁或持久环境。额外变量继续由用户的通用／队员配置承接。
- 更新 [Runtime Launch v73](../../contracts/runtime-launch-and-verification-v73.md) 及当前 Architecture／路由；
  v64 已接受语义保留，由 v73 替代其检查复用规则。局部可逆修复，不新增 Version Decision。
- 扩展既有 shell capture 与 `runtime_check_environment::tests` owners，替换旧跳过刷新断言，
  保留原并发、配置保存、文件身份与草稿隔离；Rust 测试函数净增零。
- 定向验证通过：`runtime_check_environment::tests` 8 项、`runtime_discovery::` 12 项、
  `member_environment::tests` 4 项，以及 `launch_version_uses_the_frozen_program_without_blocking_ordinary_execution` 1 项。
  使用 `cargo test -p rovai-core --features slow-tests --lib runtime_check_environment::tests -- --list`
  确认 owner 已编译，再执行同一测试二进制的各过滤器。慢速刷新夹具默认线程栈发生溢出，
  设置 `RUST_MIN_STACK=33554432`、`--test-threads=2` 后 8 项全部通过；没有改变生产线程栈或测试断言。
- `pnpm test:rust:pr` 默认 workspace：477 passed / 1 ignored；`cargo check --workspace`、
  `cargo fmt --all --check`、`pnpm typecheck`、`pnpm docs:test`、`pnpm docs:check` 及以上述基线执行的
  `DOCS_BASE_REF=<base> pnpm docs:check:ci` 均通过。
- 完整 `pnpm test`：256 个 Vitest 文件、3005 passed / 2 skipped；末组脚本 358 passed / 2 skipped。
  首次执行的文件预览 watcher 用例等待通知超时，单独复跑和完整复跑均通过，未修改该功能。
- 验收只使用既有临时数据库与合成程序；未执行用户实际 asdf 安装、Dock 重启或真实模型任务，
  也不代表 Windows/Linux 真机验收。后续复用本 worktree；依用户偏好提交并推送任务分支，不自动创建 PR。
- 评审后补齐 shell 采集的总期限：原实现只限制主 shell 等待，退出后的 stdout reader join 可能被
  后台进程持有的管道拖住。采集函数改为非阻塞读取，进程退出与 EOF 共用原期限；失败时关闭管道并
  终止采集进程组，尚未回收的主进程交后台 wait，不让收尾继续阻塞调用方。保留原输出上限、标记解析及回退。
- 在原 `shell_path_capture_uses_interactive_login_and_bounds_failures` owner 内补入 shell 退出后
  后台进程持有 stdout 的成功／失败场景，以及缺失标记、输出超限；不增加测试函数或环境管理机制。
  修复前新增回归在 100 ms 期限下等待约 3.5 秒后错误返回 Captured。
- 用同一采集函数构建隔离探针，`HOME`／`ZDOTDIR` 指向本 worktree 的临时目录，`.zshrc` 运行
  `/bin/sleep 5 &`：`5d937a757` 返回 Captured / 5463 ms；修复后返回 TimedOut / 3000 ms，空结果交给原回退。
  探针没有启动 App、Core 或真实 Runtime，也没有修改日常 shell 配置。
- 追加修复复跑 `pnpm test:rust:pr`：477 passed / 1 ignored；`cargo check --workspace`、
  `cargo fmt --all --check`、`pnpm docs:test` 与 `pnpm docs:check` 通过。本次没有前端改动，未重复前端整套回归。
  最小复验为 `cargo test -p rovai-core --lib shell_path_capture_uses_interactive_login_and_bounds_failures`。

## 智能体已知版本保留（2026-10-15）

按 [Runtime Launch v64](../../contracts/runtime-launch-and-verification-v64.md) 修复正式版本投影：
静态发现没有重读版本时，以当前路径及非空 fingerprint 关联同一 Installation 的历史值，不再按搜索代次
切换版本来源。三条快照写入路径在程序 fingerprint 相同时保留已有非空版本，程序替换后清除旧值。
队员配置去掉本地 snapshot 回退，与设置目录统一消费 Core 的版本字段；执行准入和启动发现保持。

验证覆盖：

- 新增唯一纯投影 owner `runtime_versions_follow_program_identity_instead_of_search_generation`，覆盖静态发现、
  读取空值／失败、真实新版本、路径变化、指纹变化／缺失和搜索代次切换；原代码的同代次空值会丢失版本。
  现有 readiness owner 不拥有版本字段，因此单独建立最低成本的无进程矩阵。
- 扩展 `failed_probe_keeps_the_last_successful_catalog_and_marks_it_stale`，在原 SQLite fixture 中验证
  Command、managed 和 static 三条保存路径的空值保留与程序替换；没有新增平行数据库 fixture。
- 扩展 `discovered_runtime_verification_keeps_database_available_and_identity_after_restart`，通过真实隔离
  数据库重开与公开 health 投影验证版本恢复。持久化／重启链路不能只由纯函数证明；沿用原 fixture。
- 上述 owner，以及 `runtime_check_manager_rebinds_after_version_replacement_and_commits_ready`、
  `detected_entry_remains_launchable_after_an_explicit_diagnostic_failure`、
  `launch_version_uses_the_frozen_program_without_blocking_ordinary_execution` 的定向测试通过。
  命令为 `cargo test -p rovai-core --features slow-tests --lib <owner>`，每个筛选均实际运行一项。
- `App.test.ts` 既有平台矩阵同时渲染设置与队员表单，确认二者使用同一版本、未知时不复活原 snapshot。
  与 `runtime-check.test.ts`、`runtime-status.test.ts` 合计 211 项通过；`pnpm typecheck`、
  `pnpm build:desktop`、`cargo fmt --all --check` 通过。
- `pnpm test:rust:pr` 默认 workspace 回归通过。干净副本的 `pnpm test` 首轮 Vitest 为
  2715 通过、1 项语言目录扫描超过既有 5 秒预算；该文件单独重跑 2 项均通过，未改超时或测试内容。
  随后执行原脚本剩余 Node 阶段，355 通过、2 项 Windows 专用验证按原条件跳过。

以上为版本分支合并前记录。组合审查另补首次版本保存遗漏：实际读取成功后，认证／协议检查失败或
普通启动和静态发现也保存既有版本字段；无快照时保持 `installed_unverified`。程序升级后重置旧健康证据，
同程序只更新版本；保存失败不阻断普通启动。没有新增表、字段、探测或缓存服务。
扩展既有 `discovered_entry_configures_and_freezes_without_health_evidence` 的首次版本、空值、错路径、
旧指纹及升级矩阵；扩展 `runtime_check_manager_binds_stable_failure_to_rebound_fingerprint` 的检查失败／重启
公开投影；扩展 launch-version owner 的启动补存。原 launch owner 新断言在修复前为 None 对 Some 红测，
另以临时 SQLite trigger 注入版本缓存保存失败，普通 prepare／claim 仍成功。
既有 discovery／restart owner 从实际 versioned observation 入口保存，再验证重启和无版本发现保留值；
保留原本无健康快照重启、全局锁不跨文件等待的断言，不为静态版本增加探测。
不新增 Rust owner。最小命令为 `cargo test -p rovai-core --features slow-tests --lib <owner>`。

该独立分支此前没有真实模型调用或日常 App 安装。原主 checkout 的文档检查会扫描 Git 忽略的本地原型并报告旧坏链接；
提交内容的文档门禁在隔离的干净提交副本通过（包括真实 base SHA 的 diff-aware 检查），
不修改原型或添加 checker 例外。

## 队员头像简化（2026-10-14）

Mission `rvm_01a1390f1fc377028f1bae8eb8f78cf0`，分支 `rovai/mission/062`，基线 `3d4db22df`。
User 消息 27 授权按确认的 R8 实现并 PR 合入 main，解除此前仅设计稿限制。
实现覆盖队员配置、会话/Mission 身份卡、引导、欢迎区和历史入队回执；回执仍使用创建快照。
新 schema 3 只存 source 与取景，Desktop/Web/Agent 共用新路径；旧 schema 1/2 和旧确定性创建重试保持。
渠道冻结静态 PNG 到既有 Core data 的私有资源目录，无数据库迁移；身份、运行配置和模型上下文边界不变。
`member-studio` 只调整本任务明确授权的可选头像教学，不变更自动 Bootstrap、Skill description 或身份生成规范。

测试 owner：扩展 `member_avatar::tests` 原有 14 项，不新增或移除 Rust 测试；旧协议、恶意路径、损坏、
格式及幂等矩阵保持。渠道 resolver owner 增加持久冻结/并发/重启验证，UI 使用生产组件夹具，真实 GIF
seam 连接隔离 Core 与 Web adapter。原型内存模拟不是生产验收证据。

本机验证（macOS arm64，Apple M5 / 32 GiB）：

- TypeScript、完整 Vitest 243 个文件 / 2,669 项、Desktop/Web/Execution Web 构建通过。
- 队员页生产组件 22 组检查通过，包括上传后裁切、取消/坏图/晚到读取、确认失败重试、一次主保存清除 dirty，
  以及原有分区保存、部分成功、冲突、个人资料、移除与菜单。双主题、窄窗口、2K、缩放截图已检查。
- Chrome 生产会话 fixture 的 38 个状态及交互回归通过；身份卡覆盖鼠标/键盘、焦点恢复、非模态关闭、
  折叠/展开、当前与未配置 Runtime，以及 1440×920、375×812、844×390 的长资料与双主题截图。
- 真实隔离 Core + Web 图片 adapter 的 GIF 六组检查通过：动画预览/稳定 URL、单文件保真、保存/重选/刷新，
  以及 192/240 静态封面。静态非居中取景与 GIF 首帧局部画布、旧资产/replay、安全输入由 Rust owner 覆盖。
- 文档单元 10 项、普通与基线 `3d4db22df` 的 diff-aware 门禁、Skill 单元 3 项及 12 个 Skill 检查通过。

直接显示预算使用两组低字节但接近 3200 万累计像素的合成 GIF：512×512×120 帧（109,473 B）和
1024×1024×30 帧（57,213 B），40 ms/帧，三色轮换，12 个独立受管引用与 Blob URL 同时显示。
上传受 Core 完整校验；读取新资产核对 hash/结构/元数据，不再重复解码整段动画。
Electron 两组均 12/12 实际截图颜色变化，3 秒帧间隔 p95 分别 17.6 / 16.8 ms，无 >50 ms 主线程长任务；
Renderer 峰值工作集约 281 / 268 MiB。1024 组的 12 张首读至图片加载完成为 54 ms。
Chrome 在桌面和 375px 视口均 12/12 动画，p95 16.7–16.8 ms，无长任务；最大观测帧间隔 33.3 ms。
因此保留单边 1024、累计 3200 万像素、200 帧和 10 MiB 的联合预算，不按压缩文件大小单独准入。
这些结果证明本机桌面与浏览器渲染路径，不代表实体手机、Safari、Windows 或全部设备性能。

复现入口：生成指定画布/帧数/40ms 三色 GIF 后，以 `ROVAI_AVATAR_STRESS_GIF=<绝对 GIF 路径>`、
`ROVAI_MEMBER_AVATAR_FIXTURE_ROOT=<新建规范绝对目录>`、`ROVAI_KEEP_MEMBER_AVATAR_FIXTURE=1` 运行
`pnpm test:member-avatar-flow`；再运行 `node scripts/review-member-avatar-browser-budget.mjs <同一目录>`。
后者读取前者真实 Core 产生的受管结果，以独立 Chrome profile 验证相同生产组件和浏览器图片 adapter；
不声明真实远端 Host 或渠道账号验收。计时记录而不设机器相关的 CI 断言；实际动画、文件数、字节和导出为硬断言。
Rust `cargo test --workspace` 通过（471 项，1 项既有人工 smoke 忽略）；
`cargo test -p rovai-core --features extended-tests --lib -- member_avatar::tests member_profile_reads_and_patches_preserve_scope_atomicity_and_replay confirmed_user_input_can_create_one_idempotent_member_but_agent_input_cannot`
16 项通过，涵盖头像 codec/存储及 Agent 创建、修改、重放/回滚 seam。Rust 格式检查通过。

合并前按代码规范与 Mission/R8 需求分别独立审查，规范轴 4 项（3 P2、1 P3）、需求轴 2 项（P2）已全部修复并复核：
旧 GIF 确定性重放恢复规范化后的取景夹紧；钉钉空图不会冻结为不可恢复的发布快照，补图可在同一 intent 重试；
外部指定的验收目录一律保留；删除新增焦点外框；头像 Dialog 按 R8 返回实际入口的限定例外同步到上层规范；
读屏与视觉缩放倍率一致。修正后渠道 resolver/钉钉 79 项、扩展 Rust 16 项、队员页 22 组、TypeScript 及
diff-aware 文档门禁再次通过。未新增剩余审查发现；真实渠道账号、实体移动端和 Windows 不在本次执行证据内。

## 2026-10-10 Kimi 官方 Provider 配置

删除正式 ACP Host 与 Probe 的私有 env 注入、加载器和 `kimiProviderEnvironmentDigest`，
原生 Home、ACP 选模、权限、MCP 与 Session 恢复保持。指标验收脚本改用显式官方配置来源的隔离 Home。
没有数据迁移或模型上下文变更；旧文件不自动删除，官方配置不被 Rovai 改写。

测试退役：`kimi_provider_configuration_is_allowlisted_and_process_local`、
`kimi_provider_configuration_rejects_unknown_keys`、`kimi_provider_configuration_rejects_group_readable_secrets`
随唯一生产解析器和私有配置合同退出。未新增独立 Rust 测试；扩展既有
`acp_probes_keep_native_homes_without_prompting` 与 `kimi_stopped_host_inherits_native_home_and_exactly_resumes`，
分别验证默认/自定义原生 Home、旧文件两种入口被忽略、无变量注入、配置原样保留以及精确冷恢复。
这些 owner 需要隔离子进程证明环境继承，使用假凭据且不调用模型；修复前旧文件会触发拒绝或注入错误 Provider。
`warm_compatibility_matches_process_inputs_across_acp_adapters` 保留 MCP、Host 配置与 Session mode 边界。

验证：`pnpm test:rust:pr` 通过（463 passed、1 ignored）；`pnpm typecheck`、`pnpm test`
（239 个 Vitest 文件、2616 tests）、`pnpm docs:check:ci`、`cargo fmt --all --check` 与脚本语法检查通过。
Kimi、原生 Home Probe 与 Host compatibility 定向扩展 owner 通过；冷恢复 owner 移到
`acp/tests/native_home.rs`，在测试子进程中隔离环境，不放宽生产源码检查。
本机真实 Kimi 2.1.1 在隔离 Home 中读取官方 TOML 并完成新建、停止后精确恢复；配置保持不变，
未发送 Prompt 或使用真实凭据，结果不外推为模型生成验收。

扩展层的两个既有失败已在未修改的 `main`（`0baa26ebb018298156241d7cf0c86ad94fad4d77`）独立复现：

- `authority_migration::tests::macos_provenance_added_after_ticket_is_readmitted_without_losing_business_data`：
  `authority_contract_changed`，与 Kimi 修改无关。
- `channel::tests::pending_picker_upgrade_keeps_history_rolls_back_failure_and_reuses_the_old_card`：
  fixture 缺少 `last_delivery_sequence` 列，与 Kimi 修改无关。

`pnpm test:rust:extended` 执行中发现上述失败，完成主干对照后停止其余无关模块的扩展探索。
本次受影响的 Kimi、原生 Home 与 Host compatibility owner 均完成验证；完整扩展套件未跑完，
不报告全套通过。未修改或跳过两个失败 owner，也未放宽仓库门禁。

## 2026-10-10 Pi 目录观察与思考强度

按 User 修订实现三个边界：Pi 目录准入、调度、提交、读取独立于健康；目标 Session 激活后避免同模型重复选模；
目录只作有效观察且不破坏 Pi 已选模型/强度。复用原表与 metadata，无 schema 迁移、新缓存或 Provider 管理系统。
单一 Core 解析器输出 thinking_level，现有控件、配置摘要和 Run 历史消费；显式值由目标任务 Host 严格回读。

当前规范：[Runtime Launch v55](../../contracts/runtime-launch-and-verification-v55.md)、
[Runtime Catalog](../../architecture/runtime-native-adapters.md#pi-coding-agent-当前边界)、
[队员配置](../../ui/components/member-identity.md)。这是局部实现修正，未新增需要长期取舍治理的 Version Decision。

验收、两个新增 Rust owner 的准入理由、Pi 0.84.4 原生无生成对照、复现脚本和明确未测边界见
[Pi 思考强度验收](../../research/pi-thinking-level-2026-10-10/README.md)。默认 workspace 与定向 Rust、前端、Electron 交互、
typecheck 与桌面构建通过；扩展筛选中的两项既有失败已在独立基线构建复现，保留原样，不报告全套通过。

## 2026-10-02 AI 优先添加队员

Principal 确认实现并要求独立 worktree、PR 到 main 后合入。工作基线 `9028e5fb`，分支
`rovai/ai-first-member-creation`。本切片保留队员页右侧信息/Runtime 表单与离队资料；只调整名册入口、
直接排序、普通草稿会话的起步操作与静态成功卡片。合同与理由见
[Member Creation Flow v1](../../contracts/member-creation-flow-v1.md)和[V1.72-D09](decisions.md#v1-72-d09)。

实现采用单个可用协助者、窗口内草稿 overlay 和现有发送激活事务。Profile、静态回执及最近成功协助者在同一
Gateway 事务中提交；Migration 180/schema 130 增加两张业务表，不改模型上下文或 Skill。

测试准入：扩展现有 `team_tool` 的幂等创建 owner，覆盖回执失败导致 Profile 回滚、重试只出一张卡、改名/离队后快照
不变、Open 可读且不增加消息/会话成员。新增迁移测试独立拥有当时 schema 129→130 原子边界；不复制旧 migration owner。
Renderer 的纯函数覆盖可用性优先、回退和过滤后排序；Electron 使用 production BusinessApp 与隔离内存 transport，
不启动真实 Core/Runtime，不读取日用 userData/Skill Library。

已验证：

- `pnpm typecheck`、`cargo test --workspace`。
- 现有 member-create 扩展 owner 与新 Migration 180 owner。
- `node --test scripts/lib/member-editor.test.mjs`：19 项，含排序保存失败回退、键盘操作、分隔线、设置表单及桌面双主题。
- `pnpm test:member-creation`：14 项，含新空草稿、输入后侧栏、同窗口恢复、发送拒绝、普通激活、静态卡、离队配置跳转、
  无可用协助者手动降级、手机原生触摸拖拽、英文 starter/Return 换行与明暗卡片。
- 人工检查生产 fixture 的桌面入队卡、390px 英文名册及手机夜间入队卡，未见水平溢出或头像遮挡。

合并主线 `63225393` 后，本切片顺延为 Migration 180/schema 130、V1.72-D09；新旧 Migration 的完成准入逐级衔接。
`pnpm test` 全通过：226 个 Vitest 文件/2,431 项，Node 回归 328 通过、2 项平台跳过。`pnpm build:desktop`、
Typecheck、Rust format 与基于 `63225393` 的文档门禁通过。Open 的 3 项慢测试证明零 event-log 读取、
标题分页稳定与无关会话规模不扩大读取。最终 `cargo test --workspace` 为 439 通过、1 项人工 Runtime smoke 保持忽略。DB 扩展组 96 项中 95 项首轮通过；
旧 v99 fixture 降级时遇到主线新增的 `agent_v2` 约束，修复 test-only downgrade 后该用例单独复跑通过。
真实模型执行及实体手机软键盘尚未在本切片验收；
隔离 fixture 只证明交互和投影，不宣称模型端到端或发布安装完成。

## 2026-10-02 队员运行配置应用

Principal 确认交互稿后授权独立 worktree 实现、PR 到 main 并合入。工作基线 `91b315e9`，分支
`rovai/member-runtime-apply`。范围为队员设置中的“应用到其他队员”，不包含新手训练的配置复制。
沿用正式队员页、Dialog、主题和 Runtime 表单；中英文共用状态，手机使用可滚动底部面板和固定操作区。

入口只应用来源队员已保存的 Runtime、模型原生选项和权限；打开时冻结来源配置及目标版本，默认只选未配置队员。
已有配置显示替换前后摘要；目标 Runtime 草稿、保存中与平台只读配置不可选，身份草稿独立保留。
逐队员复用 `members.runtime.set` 和原有目录拒绝恢复，不新增批量命令或数据库结构。
仅有效 applied 回执记为保存成功，部分失败保留已完成项；结果未知先读回核对，不自动重放。
并发冲突重新读取并展示选择，用户复核后才使用新版本提交。提交期间保护关闭与页面导航。

本次是既有命令的可逆界面组合，无新增 Version Decision 准入事项。当前 Architecture、Contract、版本指针和
Runtime/Context 合同无需变化；稳定交互规则同步至 [Member Identity](../../ui/components/member-identity.md#应用运行配置到其他队员)。

已验证：

- `pnpm typecheck`；Runtime 批量恢复、既有单队员保存和语言目录共 21 项 Vitest 通过。
- `pnpm test:rust:pr`：439 项通过、1 项人工 Runtime smoke 维持忽略；没有修改、新增、删除或禁用 Rust 测试。
- `pnpm test:member-runtime-apply`：51 项检查通过，零 Renderer console error，覆盖真实按钮操作、草稿隔离、
  部分失败重试、未知回执读回、并发版本冲突、读取失败恢复和键盘焦点约束。
- 生产组件截图人工核验：桌面覆盖提示、375px 英文夜间、390px 中文日间与 200% 缩放；另外自动检查
  430px 手机、844×390 横屏及 1040/1440/2560 桌面视口、375px 超长队员名、搜索/空状态、两种主题和减少动态效果。
- `node --test scripts/lib/member-editor.test.mjs`：原有 19 项队员编辑验收通过。
- `pnpm test`：227 个 Vitest 文件、2438 项通过；随后 Node 回归 328 项通过、2 项平台跳过。
- `pnpm build:desktop`、文档普通门禁与基于真实 `91b315e9` 的 `pnpm docs:check:ci` 通过。

Electron 采用独立临时 userData/Skill Library 与显式内存 transport，不启动 Core/Runtime 或读取日用数据。
原生 fixture 字段保持原值；上述证据不代表真实模型执行、实体手机或已打包安装。首轮验收末项暴露 200% 缩放下
测试驱动的 CSS/DIP 坐标差，按 zoomFactor 修正点击坐标后全量通过，未以改动产品布局绕过该检查。
最终截图复核修正了短视口继承旧 `.dialog-actions` 背景的问题；新弹窗操作区保持本层背景，位置由固定 footer 管理。

## Claude Code 与 Codex 原生连接编辑

User 已确认原生配置复用、共享影响范围、两张简单表单及字段级冲突交互，并要求 worktree 实施后推送分支。
不重复保存 Key，不新增探活。按 [D15](decisions.md#v1-72-d15) 收窄为保存时原生切换、完整内存草稿与直接原生执行。
实施与验证统一见[验收记录](runtime-custom-api-verification.md)，
字段以 [Runtime Launch v48](../../contracts/runtime-launch-and-verification-v48.md) 为准。

## 2026-10-05 训练营默认 Runtime 配置复制

- 基线为 `cb33fdc0c6203340609e0ac435e09c2a1cfc7ba1`。
- 在所选成员配置后冻结其余未配置内置队员的版本与命令 ID，逐人保存同一 Runtime、模型参数及默认权限。
- Desktop onboarding 升级 schema 3；旧未完成进度保持检查点并补齐复制，所有完成来源继续终态、不补写。
- 未知结果复用原命令；已知拒绝才换命令重试；并发变更和移除跳过，完成准入要求复制计划全部收口。
- 同步 [First-run Onboarding v6](../../contracts/first-run-onboarding-v6.md)、Architecture、UI 与当前文档路由。
- 不新增 Rust/Core 行为或数据库表，不修改模型上下文；既有队员页手动应用入口保持独立。
- 验证已通过：`pnpm typecheck`、`pnpm test`（包含新增 14 项真实 Desktop 状态文件恢复测试，Node 汇总 334 通过 / 2 平台跳过）、`pnpm build:desktop`、`pnpm test:desktop-bridge`（真实隔离 Electron contextBridge）、`git diff --check` 及基于上述基线的 `pnpm docs:check:ci`。
- `pnpm test:rust:pr` 默认 workspace 回归：453 项通过，1 项既有忽略；使用本机 Rust 1.97.1，仅为该命令补充工具链 PATH。未新增、删除或改动 Rust 测试。恢复测试使用确定性 Core 命令账本，不冒充真实 Runtime 执行验收。

## 2026-10-05 Runtime 轻量启动

在独立 worktree 完成静态发现、配置/队列解耦、真实 Host 验证、初始化状态和具体失败展示。
未启动日常 App、未使用日常 Core 数据或真实账户 Runtime。自动化使用隔离 SQLite 和合成协议进程；
真实 CLI 登录、模型服务与跨平台兼容性不由这些夹具证明。

验证环境为 macOS arm64、Rust 1.97.1；工作分支 `rovai/runtime-launch-validation`，基线
`36a0e92cc28819b13a50198e2483bb8ab5c7ada2`。Spec 与 Standards 两轮静态审核已收口。

已通过：

- `pnpm typecheck`、`pnpm test`：Vitest 238 文件 / 2600 项通过；最后一组 Node 测试 334 通过、2 项平台跳过，文档/Skill/隔离 sandbox 检查通过。
- `pnpm test:rust:pr`：默认 workspace 共 453 通过、0 失败、1 项原人工 Runtime smoke 忽略。
- `pnpm build:desktop` 与 `cargo check --workspace --all-targets --features slow-tests`。
- Runtime 定向 owner 回归：359 通过、0 失败、6 项保留原人工环境忽略；真实 Host 验证、默认模型零目录、取消/替换零输入、错误投影及修复后新任务均通过。实际命令如下。
- `ROVAI_FAST_CHECK_ONLY=1 pnpm test:camp-fast-layout`：生产组件、隔离 Electron，零自动检查、手动重试、绑定与迟到响应围栏、共享偏好和原生输入通过。
- Impeccable detector 对修改的界面文件无发现。其 context 工具另报告 4 个既有 brief 的路径过期及未识别的 `desktop` 平台词汇；本切片未改这些仓库资料。
- `cargo fmt --all --check`、`git diff --check`、`pnpm docs:check` 与基于上述 SHA 的 `pnpm docs:check:ci`。

```bash
cargo test -p rovai-core --features slow-tests --lib -- \
  acp:: agent_profile:: antigravity:: camp_fast:: claude:: claude_control:: codex:: \
  context:: delivery_queue:: health:: pi:: runtime:: runtime_discovery:: \
  application::tests::runtime_check_manager application::runtime_check_environment:: \
  application::tests::availability_ application::tests::later_success \
  application::tests::detected_entry application::tests::trae_version \
  collaboration::slow_tests::multi_target_send
```

扩大验证的既有边界：

- `cargo test -p rovai-core --features slow-tests --lib` 初次完整运行未全绿；本切片相关失败经修正后按 owner 重跑。
  下列 4 项数据库/authority 测试在上述干净基线 worktree 独立复现相同失败，本切片保留原测试与迁移实现：
  `authority_migration::tests::macos_provenance_added_after_ticket_is_readmitted_without_losing_business_data`、
  `db::tests::database_contract_preflight_admits_current_and_rejects_future_store`、
  `db::tests::navigation_summary_migration_preserves_tables_backfills_and_rolls_back_with_events`、
  `db::thread_names::tests::thread_upgrade_preserves_existing_tables_and_rolls_back_on_receipt_failure`。
  分别涉及 macOS provenance 再验证、v183 预期值和 `pending_camp_draft_presence` 历史迁移 fixture。
- `cargo clippy -p rovai-core --all-targets --features slow-tests -- -D warnings` 剩余 10 项错误，与同命令的干净基线一致，
  位于 Pi host、CLI output、Context、execution window 和 monitoring；本次新增 lint 已修正，未添加抑制规则。
- 默认完整 `pnpm test:camp-fast-layout` 仍在旧执行过程 disclosure 的 `.open` 断言失败。
  未改生产代码的基线先暴露过期 `camps.members.fast.*` fixture 路由；仅将该 fixture 路由修正为已存在的
  `threads.members.fast.*` 后，复现相同 `.open` 失败。本次 Fast 定向模式通过不代表整套历史布局/Stop 验收通过。

未执行真实 CLI/账户、发布包或 Windows 实体验收。没有变更数据库 schema、提高权限或替换日常 App。

### 2026-10-06：身份读取与文件校验锁边界收尾

按 PR #642 的两项 P2 审查修复 `ff573057` 中残留的健康快照读取依赖和持锁同步哈希。
`verified_executable_identity` 仅绑定 Installation/路径/请求指纹；locator 保留当前安装的重新解析线索，
健康快照缺失、旧指纹或文件身份失效都不隐藏保存的 shim 路径，实际入口依赖仍须复核。
静态发现和 dispatch rebind 共用锁外 blocking worker，文件身份与指纹一致后才取数据库锁提交；
SQL 层只接收私有字段的验证结果。保留搜索环境代次、原子 Installation 更新及真实 Host 输入前验证。

针对性回归使用现有 owner 与隔离 fixture：48 项通过，覆盖新安装、旧快照升级、身份/路径拒绝、
Core 重开、静态扫描不启动 Runtime 和诊断重绑定。新增唯一 Core 锁边界 owner 通过阻塞线程池屏障验证
等待文件校验时仍能执行并行 SQL，不用大文件或 wall-clock 阈值推断性能。Codex 原真实 Host owner
另补并通过销毁 Host 后再次默认执行的场景，`--version` 挂起不影响两次实际协议初始化，且无模型目录请求。
这些是 Core 持久化/重新初始化与合成协议的分层证据，不是发布 App 或真实账户的重启验收。

Windows 既有 shim owner 在 `slow-tests` 下增加目标内容更新、npm platform package 从 hoisted 搬至 nested、
无快照/无文件身份下读取旧 locator 并重新解析的场景。本机不能执行 Windows 测试；尝试
`cargo check -p rovai-core --target x86_64-pc-windows-msvc --all-targets --features slow-tests`
停在 `ring` C 依赖缺少 Windows `assert.h`，未计为编译或测试通过。待 Windows 的最小验证命令为
`cargo test -p rovai-core --features slow-tests --lib runtime_discovery::windows_tests::resolved_npm_shim_content_change_invalidates_locator_identity_and_snapshot_key`。

`cargo check --workspace --all-targets --features slow-tests`、文档两道门禁和格式检查通过。
本轮重新执行 `pnpm test:rust:pr`：453 通过、0 失败、1 项原有人工 Runtime smoke 忽略。
Clippy 与首轮基线比较仍是原有 10 项错误，本切片没有新增 lint、抑制规则或全局健康机制。

## 2026-10-06 Fast 偏好直接应用

- 基线：`0baa74144ba52de257c98656e72b445c9bc43d4e`；分支 `rovai/fast-runtime-preference`。
- 现有偏好表支持首次事务写入，控制投影不读资格/健康；保存、绑定与 Run 冻结沿用原边界。
- 删除 Claude/Codex Fast 专用资格与额外子进程路径，保留通用诊断及真实 Host 的必要验证。
- 控件直接保存三态，原生反馈进入现有 Run Evidence；缺失字段为 unknown、禁用原因经过脱敏，不反写偏好。
- `pnpm test:rust:pr` 通过：workspace 451 项通过、1 项既有人工 Runtime smoke 忽略。
- `extended-tests` 定向 owner 通过：`camp_fast::` 2 项、`claude::` 33 项、`codex::` 22 项及 1 项原有忽略、
  `execution_evidence::tests::` 17 项、`runtime::tests::scheduler_rebinds_one_compatible_runtime_drift_and_preserves_initial_audit` 1 项。
  在既有 owner 中验证三态首次写入、新连接读取、真实进程的新建/恢复与显式模型参数、未知版本零资格子进程、
  明确关闭、拒绝单 Turn 参数后零重放，以及 Run 逻辑窗口可见的脱敏反馈。
- `pnpm test` 最终通过：Vitest 238 个文件、2601 项通过，后续 Node 脚本 334 项通过、2 项平台跳过。
  首轮飞书附件恢复测试超时；该文件独立 81 项通过后，完整命令重跑通过，未改动该模块。
- `pnpm check:rust`、`pnpm typecheck`、`pnpm build:desktop`、`cargo fmt --all --check`、`git diff --check`、
  `pnpm docs:test`、`pnpm docs:check` 及以上述基线运行的 `pnpm docs:check:ci` 通过。
- `ROVAI_FAST_CHECK_ONLY=1 pnpm test:camp-fast-layout` 通过，覆盖真实 Renderer 的双入口、三态、保存并发与迟到回执隔离、
  原生反馈不反写偏好、零资格请求；日夜截图已检查。完整 `pnpm test:camp-fast-layout` 仍在上轮已记录的
  执行 disclosure `.open` 旧断言失败，未修改或跳过该断言，不能算整套布局/Stop 验收通过。
- 未执行真实 CLI 账户、实体 Windows、实际计费或日常 App 安装验收；合成进程与隔离 Renderer 结果不替代这些验证。

## 2026-10-06 Fast 二态与初始化值

- 基线：`4099bc3843eb3b6bdbe51d9bb09c3df2fdc2d347`；分支 `rovai/fast-native-baseline`。
- 保留现有 Thread 队员偏好表、nullable override、绑定代次和 Run 冻结，不改成 Session 级存储。
  真实初始化值复用现有默认列，只用于控件显示；历史诊断 fingerprint 记录不充当原生默认。
- Codex 正常 start/resume 响应读取 `serviceTier`，Claude 正常 control initialize 读取
  `fast_mode_state`；缺失保持内部未知。两者不新增请求、子进程、配置文件解析或正文等待。
- Fast 控件恢复单按钮、固定文字和二态 ARIA，保存明确布尔值。已有选择优先于 baseline，
  保存期间仅初值刷新的投影不能丢掉回执；普通运行观察保持独立。
- 扩展既有 `camp_fast`、Claude/Codex 启动测试及隔离 Renderer owner，不增加框架或独立测试 owner。
  覆盖默认来源、历史诊断隔离、保存/重绑、缺字段继续输入、无额外 RPC/进程及新建/恢复参数。
- `pnpm typecheck`、`pnpm check:rust`、`pnpm build:desktop` 通过；`pnpm test` 包含文档/Skill 门禁，
  Vitest 2601 项通过，末轮 Node 334 项通过、2 项平台限定跳过。
  固定上述 base 的 `pnpm docs:check:ci` 通过。
- `pnpm test:rust:pr` 451 项通过、1 项真实 Runtime smoke 保持忽略；启用 `extended-tests` 的
  `camp_fast::` / `claude::` / `codex::` 定向回归分别通过 2 / 33 / 22 项，Codex 1 项真实 smoke 保持忽略。
- `ROVAI_FAST_CHECK_ONLY=1 pnpm test:camp-fast-layout` 通过，日夜截图已检查；验证二态、初始化值、
  明确关闭、双入口同步及保存期间迟到刷新。未增加或退役 Rust owner。
- 不执行真实账户计费、实体 Windows 或日常 App 安装验收；沿用上一节完整布局测试的已知限制。

## Member CLI 最小增量

- 工作分支 `rovai/member-cli`，复用独立 worktree；提示词 r1 的确认消息为 `d283c49e-6894-4274-a584-ce449b544d44`。
- 仅 list/get/update；封闭读取、事务内 PATCH、文字与资产引用原子提交，create 及 Single Chat allowlist 保持。
- 无持久字段扩展：现有创建快照支持同 Thread 原创建者；requestId 显式传递解决重启 CLI 的重放身份；现有复合资产保存与 Run tmp 生命周期复用。
- 内置 portrait 原先只在 renderer AVIF 包中，Core 无法读取或复用 PNG/JPEG 裁切流程；最小补充为同源 PNG 编译资源，不增加运行期解码依赖或资产服务。
- 最终集成基线 `5421fed778fcdd62f3b2c0e7f517a6e3e2b86c51`；同步上游仅解决版本概览文本冲突，保留并行工作的记录。
- `pnpm test:rust:pr`：454 项通过、1 项原有 Runtime smoke 忽略；`cargo fmt --all --check` 通过。
  定向回归全部通过：`member_` 18 项、租约生命周期 2 项、Bootstrap/冻结补发/新 Session 4 项。
- 重建 CLI 的根帮助与四项 member 帮助、Bootstrap 资源、cli-operations 正文均与 r1 逐字一致；
  独立 tmp 中的 stdin/输入文件封闭拒绝行为一致，不连接日常 Core。
- 文档测试 10 项、Skill 测试 3 项及 12 项 Skill 校验通过；`docs:check` 与以上述基线运行的 `docs:check:ci` 通过。
  Standards 与 Spec 独立复核的代码问题均已关闭，完整记录见[实施证据](model-context-change-member-cli.md#2026-10-06-实施与验收记录)。
- 真实任务 Gate：等待具体 Runtime/model 与固定快照 Judge 配置，尚未运行或声明通过；不沿用其他工作项的豁免。

- 复核修正：列表沿用 `member_order,id`；图片更新复用创建流程的请求绑定不可变资产。原 Run 源文件消失后先匹配既有领域回执，未提交请求仍拒绝；源文件存在时验证规范化内容，避免同路径换图被租约缓存吞掉。无新表或第二份请求结果。
- 后续复核修正：等价 source/crop/icon 保留原引用和版本；有持久回执时只验证准备资产，缺失或损坏不得重新发布该资产 ID。两项均在原 PATCH owner 中补回归。
- User 针对 `c069b3f5` 的追加复核确认两项 P2：Lead 为 null 时列表报错；相对图片路径在 Core cwd 下解析。
  扩展原 Member 与 CLI owner 后均先复现失败；修复使用 SQL `COALESCE` 与 CLI 三路共用出口的绝对路径转换，
  不自动任命 Lead，不提前检查图片是否仍存在。隔离的双进程 IPC 夹具在不同 cwd 各放一张不同内容的同名 PNG，
  直接参数、JSON 文件、stdin 修复前均选中接收端图片，修复后均选中调用者图片，请求 ID 保持一致。
  本夹具证明实际 CLI 的输入／IPC 边界，不冒充真实 Core/Runtime 或模型 Gate。
- 追加修复后：Member 18 项、CLI 29 项、默认 workspace 454 项通过，原有 1 项 Runtime smoke 仍忽略；
  格式、文档测试 10 项、文档治理及提示词／帮助逐字对照通过。没有新增或退役 Rust owner。

- 2026-10-07 按 User 追加要求统一文件语义，取代上一阶段的 CLI cwd 方案：CLI 保留原始
  `avatarFile`，Core 认证 Run 后使用现有 `agent_file_ingress_scope` 读取冻结的 `execution_root`。
  create/update 共用输入入口，绝对路径原样保留；与 Agent 附件共享纯路径 helper，既不 canonicalize
  也不提前检查文件存在性。头像仍即时导入 immutable asset，无新增字段、授权／幂等机制或附件记录。
- 定向验证：Member 18、CLI 29、附件 5 项通过，沿用原测试 owner。隔离 CLI IPC 夹具覆盖
  create/update × 直接参数／JSON 文件／stdin × 相对／绝对路径共 12 种组合，路径和命令身份原样传输；
  Core 入口与真实 SQLite fixture 的两个 owner 另在隔离子进程 cwd 下执行，同名 PNG 内容不同，
  最终导入的像素来自冻结 Run 根目录。此证据不等同于真实 Core/Runtime 端到端或模型 Gate。
  失效 epoch／缺失 workspace 拒绝、绝对路径不变、symlink 拒绝和缺失源回放均已覆盖。
  Bootstrap、Skill 与 CLI help 继续逐字符合已批准文本。
- 本轮最终默认 workspace 回归：454 项通过、1 项既有 Runtime smoke 忽略；格式、文档测试 10 项及
  diff-aware 文档治理通过。没有新增或退役 Rust owner；真实模型 Gate 仍待配置和验收。

- 2026-10-07：User 在已收到 Gate 缺口说明后，通过消息
  `10a0a3f7-2d2b-478f-bb99-6726b07d37cb` 再次明确要求“pr main merge”；据此推进本项交付，
  真实模型 Gate 保持未运行，不记为通过。已合入主线 `520320a8`；版本概览冲突保留 Member CLI
  与 Runtime 探测修复两段记录，未改动后者的实现或验收结论。
- 合入 `520320a8` 后最终验证：默认 workspace 454 项通过、1 项既有 Runtime smoke 忽略；
  扩展 Member 18 项、租约 2 项通过（均先确认非空清单）；重建 CLI 后 12 种文件输入组合、
  封闭输入拒绝与已批准 Bootstrap／Skill／help 逐字对照通过。格式、文档测试 10 项、Skill 测试 3 项、
  12 个 Skill 规范检查和以该 main SHA 为 base 的通用文档门禁通过。
- 独立复核：Spec 未关闭问题 0 项；Standards 的当前版本文档漂移修正并复核后，未关闭问题 0 项。
  复核与上述确定性检查不代表真实模型 Gate 通过；按已记录的 User 后续合并指令推进 PR。

## 2026-10-07 设置保存仅本地提交

基线 `3acf1f28`（已包含主线 `921e37e1`），工作分支 `rovai/local-settings-save`。
按 User 的保存流程说明新增 [Runtime Launch v51](../../contracts/runtime-launch-and-verification-v51.md)，
继承原生文件归属和安全写入；这是可逆的操作链调整，没有新增配置存储或架构决策。

- `runtime.startup.save` 移除 shell 捕获、程序扫描、全 Runtime discovery 和 Codex 模型元数据子进程。
  自动入口只使用已有发现或独立 Owner 读取确认的进程内记录；PATH 改变或入口未知时不猜测写入目标。
  这份可失效的入口记录不持久化、不拥有连接配置或凭据。模型文件使用已有原生目录或已包含的
  兼容默认结构，保留隐藏元数据、未知字段、字段 CAS、目录修订和凭据 Keep/Replace/Clear。
- 保存回执（包括冲突最新值）不携带完整 Key；表单从回执更新基线和完成状态，只保留编辑器已有的、
  来源及版本匹配的 Key 或本次替换值。移除父组件 reload 与保存触发的来源 observation，迟到读取不得
  覆盖已提交字段；同时选择来源与编辑连接时，只提交启动选择并保留尚未提交的连接草稿。
- 环境捕获及发现文件校验移至提交锁之外，发布时核对代次并合并最新配置；保存仅更新本地修订与失效标记。
  不重启或取消已有 Host/Run，后续执行继续使用原有配置快照兼容检查。

测试准入与退役：新增 slow owner
`application::runtime_check_environment::tests::local_saves_finish_while_environment_capture_is_held_and_never_launch_work`
独占“环境捕获尚未完成时保存仍可提交”的交错；修复前保存会等待同一提交锁，或补跑环境/CLI/发现。
已有 probe-race owner 的屏障发生在环境捕获之后，无法覆盖这一失败窗口；必须通过隔离 Core、SQLite 和
真实 RPC handler 验证锁与提交边界，纯函数测试不足。一个 owner 表驱动覆盖两种 Runtime 的 URL、Key、模型、
环境和程序选择，并核对旧快照失效、无发现发布、无额外捕获、回执脱敏和迟到刷新保留新配置。
最小命令：`cargo test -p rovai-core --features slow-tests --lib application::runtime_check_environment::tests::local_saves_finish_while_environment_capture_is_held_and_never_launch_work`。

扩展已有 `discovered_runtime_verification_keeps_database_available_and_identity_after_restart`，通过阻塞唯一
文件 worker 验证生产 discovery 发布既不占数据库锁，也不占保存提交锁。改写原环境读取失败 owner 为保存
不依赖失败 reader。删除 `native_resource::tests::selected_wrapper_reads_local_catalog_without_resource_fingerprints`：
其唯一生产路径（保存时启动 CLI 读取 bundled catalog）在本次退出，没有保留永久禁用测试。模型本地转换与
未知元数据保留继续由 `codex_catalog::tests` 及 `runtime_custom_api::tests` 拥有。新增一个、删除一个 Rust owner，
其他变化扩展原有 owner；前端在原 Electron fixture 验证请求计数、回执屏障、失败/冲突草稿及 Key 三态。

本轮验证（macOS arm64）：

| 命令 / owner | 结果 |
| --- | --- |
| `pnpm test:rust:pr` | workspace 455 项通过，1 项既有真实 Runtime smoke 按声明忽略；包含原生 fixture example 编译 |
| slow-tests 的 `application::runtime_check_environment::tests::` | 4 项通过，包含环境屏障、旧 probe 隔离、未知自动目标拒绝、独立读取后的入口复用和 PATH 改变后失效 |
| slow-tests 的 `runtime_custom_api::` | 4 个 owner 通过，覆盖配置格式、来源权限、凭据三态、字段冲突、未知字段、目录元数据和写入回退 |
| discovery 文件 worker 锁 owner / `runtime_fleet::tests::warm_hosts_never_cross_camp_compatibility_keys` | 各 1 项通过 |
| `pnpm test` | Vitest 238 文件、2,603 项通过；Node 主脚本集 334 项通过、2 项 Windows 用例在 macOS 跳过；文档、Skill、sandbox 子集均通过 |
| `pnpm typecheck`、`cargo fmt --all --check`、`git diff --check` | 通过 |
| `ROVAI_KEEP_CUSTOM_API_FIXTURE=1 node --test scripts/lib/runtime-custom-api-ui.test.mjs` | 隔离 Electron fixture 通过；人工查看窄屏与保存回执截图，原有日夜主题和表单布局保持 |
| `pnpm docs:test`、`pnpm docs:check`、`DOCS_BASE_REF=921e37e1 pnpm docs:check:ci` | 干净工作树通过；未修改主工作区被 Git 忽略的原型稿及其过期链接 |

JavaScript 全套与文档门禁在仅含受版本控制文件及本次补丁的临时工作树执行，复用既有依赖，关闭 pnpm 的
自动依赖安装；未删改依赖或为文档检查添加例外。Core/Rust 和 Electron 定向 fixture 在原工作区执行，
数据均来自临时目录。未运行真实 Provider/账号 smoke、Windows 原生验收或更换当前日常 App。

## 2026-10-07 智能体状态文案精简

- 按 User 要求，入口存在的状态显示为“可用”，删除执行验证说明与检查成功后的重复提示行；
  检查失败、延后及登录/安装入口保留。仅调整 Renderer 展示，不改变 Core 检查或启动语义。
- 基线为 `921e37e1`。
- TypeScript 检查、相关 Renderer 测试 54 项、桌面构建、文档治理及默认 Rust workspace 回归通过；
  Impeccable 机械检查无发现。沿用既有状态测试，没有新增 Rust 测试或界面测试文件。
- 生产目录组件在隔离 Electron 中通过日夜主题、1440×920、1040×700 与 200% 缩放检查：
  成功检测无提示行，失败/延后仍显示错误，成功重试清除旧错误，页面无横向溢出。
- 完整 `test:settings-workspace` 在进入未修改的连接编辑页时失败：夹具初始 `startup` 为空，
  `runtime.startup.observe` 返回 undefined，触发 `connectionReadError` 读取异常；本轮目录专项通过
  不代表完整设置页回归通过。截图及专项运行脚本保存在本次 Thread 的 `runtime-status-copy` 附件目录。

## 2026-10-07 移除自定义 API 配置

基线 `a5e202ab`，分支 `rovai/remove-custom-api`；已整合原本的本地保存修复及主线 `f67682c8`。
按 User 明确取消要求执行 [Runtime Launch v53](../../contracts/runtime-launch-and-verification-v53.md)。

- 移除 Claude/Codex 官方/API 单选、连接登录状态、URL、Key、模型映射及模型列表；普通启动设置保持。
- Core、Desktop 与 Web 均退出 `runtime.startup.observe`，封闭输入拒绝旧连接补丁和 `apiKey/customApi`。
- 删除原生写回、迁移、认证切换、目录生成及辅助账号/来源进程；没有修改用户已有文件或凭据。
- 原生 `model/list` 与能力继续拥有模型选择，移除编辑器的二次过滤；不实现此前取消的推理强度 fallback。
- 历史冻结快照解析、只读原生来源摘要、Host 兼容与输出脱敏保留；没有新增数据表或模型上下文。

Rust 退役清单（生产写路径与合同在同一改动退出）：

| 原 owner | 处理与保留边界 |
| --- | --- |
| `configuration_rejects_ambiguous_connections_and_preserves_optional_models` | 退出 API 表单校验；普通字段及旧请求拒绝由 `runtime_startup::tests::environment_validation_preserves_values_and_rejects_ambiguous_or_reserved_names` 拥有 |
| `native_editor_reads_without_writing_merges_fields_and_never_copies_credentials` | 替换为 `startup_saves_preserve_native_files_and_merge_only_local_preferences`，沿用 SQLite fixture 验证 CAS、合并、提交失败、隐藏旧凭据及原生文件不变 |
| `native_sources_keep_environment_references_and_replace_only_the_selected_connection` | 替换为 `native_sources_are_read_only_and_keep_secrets_out_of_snapshots`，保留文件/环境/命令/AWS/云认证来源、无执行读取、脱敏、解析错误、symlink 身份与冻结兼容；原生替换/迁移 case 随 writer 退出 |
| `native_catalog_preserves_internal_entries_and_unknown_ids_use_only_native_defaults` | 原生目录生成生产路径退出，不再为此功能生成目录 |
| Windows `windows_native_edits_preserve_acl_and_guard_publication` | 原生写回/ACL 发布生产路径退出；通用私有存储与 Windows 平台测试保留 |

上述模块可执行 owner 从跨平台合计 5 项收窄为 2 项；不是删除当前 Migration、权限、恢复或脱敏合同。
Core 阻塞环境读取、正式检查代次与本地保存 4 个 owner 原位保留；profile 冻结/重绑定 owner 保留。
API 专用 UI/CLI fixture 退役，启动页 UI 回归由既有 settings-workspace fixture 继续承担；更新其本地提交 mock，
并修正 About 页已更名的链接选择器，未改变 About 产品代码。

已完成的定向验证：

- `pnpm typecheck` 通过；启动草稿、队员参数、Main 白名单 3 个 Vitest 文件共 39 项通过。
- `runtime_custom_api::` 的 2 个保留 owner（extended-tests）、Core 环境与保存的 4 个 owner
  （slow-tests）、profile 冻结/重绑定 1 个 owner（slow-tests）均实际执行并通过。
- 完整 `test:settings-workspace` 通过；两种启动页均无 API 入口，保存只发送一次本地请求。
  独立 Electron fixture 使用 `/var/folders/pm/zmpfxggd0glcm8vx3p3y3mmr0000gq/T/rovai-settings-workspace-test-Yv9gdQ/user-data`，
  Skill Library 为其 `managed-skill-library/`，不启动 Core 或真实 Runtime。
  已检查日夜主题、1040×700 与 200% 截图，Impeccable 机械检查无发现。

完整回归与治理：

| 验证 | 结果 |
| --- | --- |
| `pnpm test:rust:pr` | workspace 453 项通过；1 项既有真实 Runtime smoke 按声明忽略 |
| `pnpm test` | Vitest 238 文件、2,602 项通过；Node 主脚本集 334 项通过、2 项 Windows 用例在 macOS 跳过；文档、Skill、sandbox 子集通过 |
| `pnpm docs:test`、`pnpm docs:check`、`DOCS_BASE_REF=f67682c8 pnpm docs:check:ci` | 通过，未增加治理例外 |
| `cargo fmt --all --check`、`git diff --check` | 通过 |

完整 JavaScript 与文档门禁使用提交 `9e09d4b1` 的隔离检出。本次未运行真实 Provider/账号 smoke 或 Windows 原生验收。

打包与非终止安装交接：

- `pnpm package:mac:daily` 通过，App/Core/Host/CLI 的 arm64 架构与 ad-hoc 签名门通过；安装代码为 `9e09d4b1`。
- 真实打包 App 在 `/private/tmp/rovai-remove-api-packaged-zqq2egic/user-data` 完成独立验收，
  Skill Library 为其 `managed-skill-library/`；核对实际数据库路径、两种启动页入口移除、
  普通环境变量本地保存、回执字段和旧 `apiKey` 输入拒绝。验收实例已关闭，没有启动真实 Provider Run。
- 安装到 `/Applications/Rovai AI.app`，源、暂存、最终目标三处安装验证通过。
  旧版备份为 `/Applications/Rovai AI.backup-before-remove-custom-api-20261007-9e09d4b1.app`，保留不删除。
- 日常 App/Helper/Host PID `39161/39165/39166/39167/39168` 安装后均存活，日常数据未改动。
  新版本已安装，当前会话仍运行旧版；退出后应从规范安装路径显式打开新版，不从备份启动。

## 队员环境按进程启动读取（2026-10-12）

按 User 方案 A 实施。领取/执行准备不再读取历史环境；现有 Fleet 创建分支携带私有配置读取来源，
创建 CLI 时组装一次内存映射，Warm 命中不读取配置。Codex/ACP/Pi 使用既有 native binding 身份限制
会话复用；Claude/Antigravity 在独立进程启动路径读取。派生工具进程保持 ManagedProcess 的父 CLI 环境。
新环境映射不序列化入 Run，不改变既有 Run 身份、执行代次或输入确认。Migration 193/schema 143
无需旧密钥/快照解密即退役两张历史环境表；队员配置与原生历史保留。

单队员配置解析失败接入现有 lane 失败结算，SQL/数据库错误仍返回外层。环境读取错误发生于新 CLI
创建，沿既有单 Run 失败路径展示；保存 env 不引入停止、重置或环境版本失效行为。
界面采用约定的一句进程启动说明，重置文案仅解释原生上下文重启。

测试归属、旧测试退役理由与命令见[测试指南](../../development/testing-adapters.md#队员运行环境)。
本机 macOS 验证结果：

- `pnpm test:rust:pr`：workspace 465 项通过，1 项已有人工测试忽略。
- `cargo test -p rovai-core --features extended-tests --lib` 按上述 owner、Codex/ACP/Pi/Claude/Antigravity、
  Fleet、Runtime startup、Delivery queue、迁移准入、v163/continuation 迁移过滤运行：212 项通过。
  加强后的 193 历史消息/原生 Session 保留案例通过；既有原生会话重置 slow owner 1 项通过。
- `cargo check --workspace`、`cargo fmt --all --check`、`pnpm typecheck` 通过；Vitest 242 文件、2639 项通过。
- `node scripts/smoke-member-environment.mjs` 与 `node scripts/smoke-member-environment-ui.mjs` 通过，
  覆盖 Core 私有接口、重启/加密/并发写保护和双语界面；数据、Skill Library 与 MCP 均使用临时目录。
- `pnpm docs:test`、`pnpm docs:check` 与基于 PR base 的 `pnpm docs:check:ci` 通过。

未安装或重启日用 App，未修改真实聊天数据库；未运行真实 Provider/模型或 Windows 真机验收。
UI 仅修改已确认文案；设计扫描提示的旧 surface 路径与平台元数据漂移不属于本次改动。

### 升级后原生绑定续接修正（2026-10-12）

已有 Session 的绑定摘要与当前安装、协议、Session 权限投影精确一致时，保持原先未纳入默认 Host
连接的身份；不为决定 Warm/续接资格读取队员 env 或历史环境。原先包含默认连接身份的绑定仍执行
连接兼容检查；未知摘要、安装与权限不兼容仍按既有规则处理。

从 PR 之前的 `7973c7ffd1b0a360dea02c936458fb69f591c11e` 构建 Core，使用正式私有配置与消息执行
建立 schema 142 的 Claude/Codex 原生绑定，再通过新 Core 重启升级至 schema 143。
`smoke-member-environment-upgrade.mjs` 在 `d8726819` 复现两者错误地发送 `start`/`thread/start`；
修复后实际发送 `--resume`/`thread/resume` 并携带原 ID，绑定身份/代次保持，前后两个 Run 均成功。
两次启动之间只改变 Host 继承值，队员配置未修改；新 CLI 收到当前 Host 值与原队员覆盖，证明未恢复旧环境。
此验收使用两个实际 Core 版本与合成原生 CLI，不代表真实 Provider 恢复成功率。

摘要/权限矩阵扩展原 `discovered_entry_configures_and_freezes_without_health_evidence` owner 并通过；
Rust 测试函数数量不变。最小命令、隔离目录和跨版本 fixture 归属见上述测试指南。

## 旧上传头像坐标统一（2026-10-15）

按 User 消息 61 实施[已确认方案](model-context-change-legacy-avatar-source.md)：仅 Agent get 统一源图与原取景，
不迁移旧资产，不改变 UI/渠道。契约为 Member Avatar v3、Transport/CLI 41、Agent Output 14。
默认 workspace 471 通过、1 原有 ignored；头像 14、成员读写 1、CLI 29 通过。
Claude Code/sub2api 新旧共 8 Run 完成，候选四场景满足标准；基线复现空取景导致首次误设后纠正。
通用 Gate 两版同样两项数据库断言失败，24 槽位未运行，不作通过声明；
详见[验证索引](legacy-avatar-source-verification.json)。本次 PR/合并已由消息 61 授权。

## 内置头像裁切坐标统一（2026-10-15）

User 消息 66（1f83dd0c-00c9-45ce-8711-34650afd5914）授权修复内置头像读取／修改底图不一致。
沿用使命 checkout，从 main `059ef5157` 实施；当前契约为 [Member Avatar v4](../../contracts/member-avatar-v4.md)。

- 修改前：get 返回 packaged icon，crop-only 更新却读取保留的大图；修改后：二者使用同一 packaged icon。
- 首次修改生成 schema 3 源图与取景，后续编辑不累积裁切；保留内置文件及旧大图，不迁移任何已有头像。
- 读取字段、文件选择、空值语义和所有提示词保持，不改变核心模型上下文或工具输出格式；这是写入底图选择的修复。
  Transport/CLI 41、Agent Output 14、IPC 3、Envelope 2 保持，不触发新的上下文替换、冻结基线或真实模型 Gate。
- 测试扩展既有 `member_avatar::tests::imports_four_by_five_image_with_lightweight_crop_and_deterministic_identity`：
  四个内置头像的非居中区域按像素验证，随后从受管结果恢复完整取景；替换原来只证明“大图仍保留”的错误预期。
  `team_tool::tests::member_profile_reads_and_patches_preserve_scope_atomicity_and_replay` 只拥有 get/update、引用提交及回放衔接，
  不复制像素矩阵。不新增或退役 Rust 测试函数。
- 最小验证为上述两个 owner（后者显式启用 `extended-tests`），再运行头像 owner、默认 workspace、格式及通用文档门禁。

验证：增强后的头像用例在修复前失败，明确得到 768×960 大图而非 get 返回的 192×192 头像；修复后
头像 owner 14 项通过，成员读写／幂等 owner 1 项通过。默认 `cargo test --workspace` 为 471 passed、
0 failed、1 既有 ignored；`cargo fmt --all --check`、`git diff --check`、文档测试 10 项及
`docs:check`、以 `059ef5157` 为 base 的 `docs:check:ci` 均通过。
没有启动 App/Core/真实模型进程或修改日常数据；此前通用模型 Gate 的既有失败记录不被本次测试替代。

## 撤回智能体检测简化（2026-10-18）

按 User seq17 要求，完整反向应用 PR #797 的合并提交 `7358905fcedfe52b8e28576c66b52f48e53f9096`，
恢复合入前的智能体管理界面和检测行为。回退在 `rovai/revert-runtime-detection-simplification` 独立 worktree
进行，基线为 `dc2863086c7ea397fd980e0c2e7735f80f6d08c2`；后续其他功能和业务数据不回滚。
31 个原变更文件的反向范围及增删行数逐项吻合；生产 `MemberManagement`、`RuntimeInstallationGuide` 和
`BusinessApp` 与 PR 合入前版本一致。没有新增表、迁移、缓存或替代实现。

测试退役依据：`independent_diagnostics_reuse_environment_and_same_target_check` 与
`supervisor_failure_belongs_only_to_the_captured_installation` 两个 slow owner 随其新增生产路径和合同一起撤回，
不以忽略或放宽断言保留。其余既有 owner 恢复原用例，保留程序选择、配置变更围栏、文件替换与本地保存等
原有检查；默认层没有新增或删除 owner。最低回归为 `pnpm test:rust:pr`、
`cargo test -p rovai-core --features slow-tests --lib application::runtime_check_environment::tests::`，
以及恢复后的静态发现与程序替换 owner。TypeScript、Vitest、桌面构建和文档门禁按当前开发规范执行。

## 智能体检测减重第一批（2026-10-18）

按 User seq25 从撤回后的实现逐项实施公共减重与 Codex，工作基线为
`9a5127ed8a26531808a61c62565c097cf498fd43`，使用独立 `rovai/runtime-check-weight` 分支。
保留“重新检测”“检查状态”的名称、位置、文案、状态映射、安装／登录引导、参数选择与平台准入。
本批不包含 MiniMax 参数工作移位、ZCode/Grok/Claude/Antigravity 的后续局部优化或冷启动顺序调整。
没有新增表、迁移、后台服务、持久字段、缓存体系、第二套 generation 或检查管理器。

### 删除或合并的工作

- 本批原规则为单项检查复用有效入口与搜索环境、无有效入口才补充搜索；2026-10-26 已由
  [Issue #891 修复](#runtime-path-与主动检查一致性2026-10-26)替代为主动单项检查总是先刷新。显式重新检测仍捕获一次环境。
  有效输入未变化时保留搜索 generation，同目标请求继续由既有 pending/active 队列合并。
- 静态发现直接复用已有文件身份，原生稳定文件完整哈希为未变 0 次、首次或升级 1 次。
  必要校验与手动版本补读均留在各 Runtime 工作任务，形成既有 `VerifiedDiscoveredRuntimeEntry` 后短提交；
  收集循环不再执行第二遍完整哈希或等待版本命令。正常候选成功时不构建保存路径的备用候选。
- 完整检查复用同轮入口指纹，移除 health 层重复完整哈希，保留结束前的身份复核。
  Windows shim、解释器和 ZCode bundle 依赖继续按原有规则校验，不套用普通原生程序的 0/1 计数。
- Codex 删除独立 `login status` 和第二个 app-server；一个临时进程依次完成初始化响应校验、
  `initialized` 通知、现有 Host 认证判定及分页模型读取。必要版本与 Schema 能力检查继续保留。
- 设置页改为行级 pending/error；完成后按钮与事件共用 `runtime.status.get` 和统一安装列表读取，
  一个在途 Promise 加补刷标记处理读取期间及补刷期间的新事件。取消这条路径对 Overview、导航、记忆、
  `health.check` 中 Git 探针的等待。

### 保留的正确性边界

自动启动发现和页面打开仍静态；手动重新检测只补读未知或新程序的有界版本，未变可信版本直接复用。
版本命令期间程序变化则丢弃该结果，后续显式重扫可读取新程序；未知版本不构成额外执行禁用条件。
静态结果不写完整 Ready，同一程序的检查失败不会被普通重扫清除。真实 Host、消息投递和权限行为不变。

合并及写回复用现有安装 ID/version、文件身份与 locator；路径消失／恢复只在实际变化时推进 version。
当前安装身份决定安装是否变化，健康快照决定旧 Ready／认证／能力是否有效，旧 F1 快照不会让已发现 F2
在检查开头再次推进版本。Supervisor 在数据库锁外观察文件，返回后复核原目标才写失败；无法证明归属的
错误只交给原请求。公开错误也按当前已记录指纹筛选，防止旧快照保留 F1 错误或隐藏 F2 的合法超时；
该读取只用现有数据库身份，不做文件 I/O。没有不断改变 active attempt 目标，也没有新失效层。

首次 Pi 目录请求从未知安装变成已建立安装时，后来的请求保守排队一次；已知同目标请求继续合并。
本批不为消除这个首次重复增加例外管理。

### 定向回归与 owner

复用 `runtime_check_refresh_tests` 的 Core／临时进程夹具，增加三个 slow owner：

- `independent_checks_reuse_environment_and_same_target_check`：原正式／草稿用例覆盖配置切换，不能证明
  同代次 A/B 独立结束、同目标合并及 F1 健康快照 → 静态 F2 → 检查 F2 的版本稳定。
- `supervisor_failure_belongs_only_to_the_captured_installation`：普通完成路径不经过 Supervisor 超时分支；
  该 owner 控制文件检查与数据库提交间的替换，验证旧错误归属、合法失败持久化及锁外文件检查。
- `manual_rescan_reuses_versions_and_discards_replaced_version_responses`：现有纯发现 owner 不拥有版本持久化，
  用同一临时程序验证被动发现零进程、重复重扫只补读一次、升级重读、检查失败保留及版本执行期间替换。

这些失败涉及现有管理器、数据库和子进程之间的时序，纯 helper 测试无法覆盖；全部沿用已有夹具与 slow 层，
没有新增默认层 owner 或测试框架。原发现 owner 补充 0/1 哈希计数，原发现提交 owner 补迟到缺失／恢复／升级；
Codex 原认证 owner 扩展为认证、通知、分页、Schema 分支和进程回收矩阵，原目录 owner 保留“目录成功不替代完整检查”。

最小相关命令：

```sh
cargo test -p rovai-core --features slow-tests --lib application::runtime_check_environment::tests::
cargo test -p rovai-core --features slow-tests --lib discovered_runtime_verification_keeps_database_available_and_identity_after_restart
cargo test -p rovai-core --features slow-tests --lib agent_profile::slow_tests::
cargo test -p rovai-core --features slow-tests --lib codex_catalog_waiters_share_refresh_without_satisfying_full_validation
cargo test -p rovai-core --features slow-tests --lib pi_catalog_observations_are_independent_of_health_and_fenced_by_identity
cargo test -p rovai-core --features slow-tests --lib runtime_check_task_ids_clear_activity_after_success_panic_abort_and_shutdown
cargo test -p rovai-core --features slow-tests --lib application::tests::runtime_check_manager_
cargo test -p rovai-core --features extended-tests --lib codex_probe_requires_login_unless_native_provider_explicitly_waives_it
cargo test -p rovai-core --features extended-tests --lib installed_catalog_discovery_runs_only_bounded_identity_commands
```

设置页专项使用生产 `RuntimeInstallationsPanel`，覆盖行级等待、错误隔离、按钮路由、启动设置和原有状态文案。
其 `onReload` 为夹具回调，因此不据此声称验证了真实 BusinessApp 全链路；生产接线另以源码核查确认只调用
Runtime 聚合及安装列表。刷新函数用受控 Promise 验证首读与补刷期间的连续事件，以及失败后的补刷／重试。
夹具中原已过期的环境编辑器、隐藏 Cline 和通知数量断言按当前页面纠正，不改生产界面。

### 验收结果与同机计时

本地定向 Rust 共 49 项通过，包含上述 owner、既有程序替换后的有界重试 owner 以及 32 项 managed 安装／快照
回归。默认 `cargo test --workspace` 为 474 passed、0 failed、1 个既有 ignored；类型检查、Web 构建及设置页
生产组件专项通过。完整 `pnpm test` 为 246 个 Vitest 文件／2784 项通过，Node owner 为 357 passed、2 个平台 skip。
提交前合入主线 `6554b12fffec44835843fc480c9b436e79540a2a` 的独立文件预览变更，继续运行类型、Node、
Web Rust 和差异文档门禁。最终错误归属修正后，7 项并发／环境 owner、32 项安装／快照 owner、
2 项错误投影 owner 再次通过；Web Rust 11 项通过。

同步主线后的完整 Vitest 为 2794 passed、1 failed：文件预览既有真实 watcher 用例等待通知超时。
该 owner 在本 worktree 单独复测 59 项通过，在未修改主线源码归档中也通过，但整套运行仍出现失败，
包括关闭 Vitest 缓存的一次运行。保留该本机验收限制，不改或跳过该测试，也不将其认定为已证明的基线失败。

计数与竞态结论：

| 验收 | 结果与证据范围 |
| --- | --- |
| 普通原生未变／首次／升级发现 | 既有发现夹具完整哈希计数分别 0／1／1，提交路径不再补一遍哈希；不是 Windows 多文件入口计数 |
| 版本补读 | 被动发现 0 命令；同一目标三次手动重扫只读一次版本；升级重读；命令期间替换的结果不入库 |
| Codex 直接启动 | 未复用版本的夹具为 3 次，可选 experimental Schema 分支 4 次；相对原流程 5／6 次，删除 login 与第二个 app-server；可信版本再少一次 |
| 并发与归属 | A 尚未结束时 B 已结束；同目标合并；同 generation 迟到扫描、路径缺失／恢复、F1 快照与 F2 安装、旧超时及异常均通过 |
| 刷新终态 | 首次读取、补刷期间连续事件均读到终态；检查后读取只接 Runtime 数据，生产接线源码核查无 Overview／导航／记忆／Git |
| 清理与功能 | Codex 临时进程回收、取消／panic／shutdown、目录请求不替代完整检查通过；参数、权限、默认模型及失效目录的原有测试保留 |

同一 macOS arm64 机器、相同现有登录及默认配置，以独立全新数据库／Skill Library／MCP／runtimeFilesRoot
启动改前 Debug Core（`9a5127ed8`）与改后 Debug Core，先等首次静态发现结束，再依次做三次重新检测、
三次 Codex 完整检查，每次分别读取 Runtime 与安装列表。前后 16 个已发现入口的路径及指纹逐项相同，
Codex 为 `0.162.1`；不向模型提交 Prompt。以下为 RPC 发出至回复耗时，单位 ms：

| 场景 | 改前 | 改后 |
| --- | --- | --- |
| 初始化后首次手动重新检测 | 7637 | 924（包含未知版本补读） |
| 后续两次重新检测 | 7631／6396 | 70／68（可信版本复用） |
| 三次重新检测后的数据读取 | 24／14／16 | 3／4／4 |
| 三次 Codex 完整检查 | 2285／2132／1736 | 2297／1940／2032 |
| 三次 Codex 检查后的数据读取 | 15／15／16 | 5／4／4 |
| 全新 Debug Core／数据库启动到首轮发现完成 | 13295 | 14765 |

改后最终复测日志中的首轮静态发现阶段为 4155 ms，首次手动发现阶段为 840 ms，重复发现阶段为 11／12 ms；
它们不含各自前置等待，不能替代上表总 RPC／启动耗时。改前没有相同发现阶段日志，不推算阶段提升。
数据读取的改前入口为 `health.check` 加安装列表，改后为 `runtime.status.get` 加安装列表，表示实际接线变化。

计时表使用最终错误投影修正后的重新构建。第一次改后样本的重新检测为 748／71／73 ms，Codex 为
3766／1986／2080 ms，冷启动为 12148 ms；同样保留该样本，不只选择更快的数据。
重复重新检测已明显减少等待；Codex 完整检查和冷启动耗时没有稳定下降，不能仅凭减少两次进程就宣称端到端提速。
首次版本补读、实际认证／网络／模型 RPC、Schema、完整检查的结束前文件复核及最后短读取仍需等待。
全新数据库与可选子系统初始化仍保留，首轮全量发现完成也不等于首个智能体可用或 UI 开始响应。
本轮没有测桌面真实点击到渲染总耗时，没有实测 Windows，亦未重跑整个 Rust 扩展／慢速集；这些边界不写成通过。


### PR #807 前端终态恢复补验（2026-10-19）

本次修订只涉及三处现有前端生产文件，不再改后端或后续智能体批次：

- 行操作锁只由本行实际 pending 请求持有。服务端徽标仍使用原状态映射；请求结束而最终读取失败时，旧 `checking` 快照不能继续禁用“检查状态”和“启动设置”，错误仍留在对应行，重复请求继续由 Core 合并。
- 共享安装列表改为复用已有 `createRuntimeRefresh`。该函数只增加返回最后一次读取结果的能力；Overview、成员与 Runtime 共享一个在途请求和补刷标记。终态刷新加入旧列表请求时，必须补读后才向所有等待者返回最后结果，补刷期间的新事件也按原规则处理。
- 按钮名称、位置、文案、状态映射、安装登录引导和平台准入不变；没有新增表、持久字段、缓存、队列或协调器。

定向验证：

- 现有设置页 Electron 夹具挂载生产 `RuntimeInstallationsPanel`：先显示真实组件的 checking 快照，结束本行请求，再令替代 `onReload` 失败；原行错误保留，检查与启动设置重新可用，点击原行能重新发起检查，另一行的错误不受影响。此项仍是受控回调的组件验证。
- 现有 `runtime-check.test.ts` 补充生产所用两个刷新函数的组合时序：较早安装列表尚未返回 → 检查完成 → Runtime 终态刷新 → 旧列表返回 → 再读新列表。验证新状态与新列表一致，先前列表等待者也收到最终列表；原有首轮、补刷期间连续事件及失败恢复用例继续通过。这不是完整 BusinessApp 挂载测试；生产接线另按源码及下述真实 App 核对。
- `pnpm typecheck`、定向 Vitest 191 项、`pnpm test:settings-workspace` 通过。完整 `pnpm test`：246 个文件 / 2796 项 Vitest 全通过；Node 357 passed、2 个既有 skipped。本次整套文件预览 watcher 用例通过，未对其做任何修改；上次超时记录保留。

真实 App 验收使用 `pnpm dev`、macOS arm64、独立全新 userData / Skill Library / MCP 配置、实际 Debug Core 与本机 Codex 0.162.1、Claude Code 2.1.287；没有发送 Prompt。计时从真实鼠标点击事件到本行按钮恢复后的第二个 animation frame：

| 操作 | 点击到恢复操作 | Core 检查 RPC | 结果 |
| --- | ---: | ---: | --- |
| Codex 普通检查 1 | 2096 ms | 2073 ms | 本行恢复；另一行检查和设置可操作 |
| Codex 普通检查 2 | 1998 ms | 1968 ms | 同上 |
| Codex 普通检查 3 | 2215 ms | 2194 ms | 同上 |
| Codex 检查期间点击 Claude 检查 | 1890 ms | 1866 ms | 两行独立结束 |
| Codex 最终读取故障注入 | 1894 ms | 1881 ms | 行内错误保留，检查与设置恢复 |
| 故障解除后原行重试 | 2124 ms | 2095 ms | 检查成功，行内错误清除 |

故障注入仅在验收进程内临时拦截 Renderer 的 `runtime.status.get` / `runtime.installations.list`：先收到 Core 真实 `checking: true` 快照，再拒绝后续读取；`runtime.product.check` 始终调用真实 Core。未向产品加入注入开关。截图确认原有页面内容与可操作入口。

各次检查 RPC 结束到该行恢复期间只发起 Runtime 状态和安装列表读取，没有等待 Overview、记忆或 Git 探针。全 App 在第三次检查期间另有既有导航、使命与通知轮询，与检查完成回调分开；最初把整个 App 期间都断言为“没有导航请求”过宽，因此按真实完成区间核对，未为此修改生产逻辑。

以上为开发版 App 的实际操作样本，没有旧版桌面点击到渲染对照，不能据此证明单项检查稳定提速，也不替代 Windows 或打包 Release 验收。主要等待仍在约 1.9–2.2 秒的完整检查 RPC；本次不继续扩展后端验证或增加性能平台。

## 单项检查必要工作减重（2026-10-19）

基于主线 `7000026f3ed148233591c00dcc44784525c0835e`，在独立 worktree 的
`rovai/runtime-check-simplify` 分支实施。没有恢复此前撤回的界面改动；“重新检测”“检查状态”、
页面布局／文案／状态映射、安装登录引导与平台准入保持。PR #807 的行级等待和 Runtime 刷新不重做。
当前边界同步到 [Runtime Launch v64](../../contracts/runtime-launch-and-verification-v64.md)。

### 删除与复用的实际工作

- MiniMax 普通检查保留 initialize、认证、一次必要 session/new、当前模型及目录一致性，删除逐模型
  set_config_option 和最后恢复；仅原 CatalogOpen 请求保留完整参数遍历。同一 Check Manager 的
  pending/active 用既有 trigger 区分 MiniMax 意图，同意图／同目标继续合并；首次目录回退仍传递目录意图。
- 健康成功与完整目录成功使用既有字段分别写入。普通检查保留同一有效身份／配置的完整目录和原时间；
  无完整目录只保存已读信息，不以健康成功时间回填 MiniMax 目录时间。现有 unavailable/invalidated
  使部分结果不参与已保存参数过滤，没有新增目录状态或持久字段。复用成功写入 helper 删除原重复 SQL。
- Pi 删除 new_session/get_state/switch_session/get_state 四次演练 RPC 及专用 locator 记录；
  Grok 删除 resume 与重复 set_model，Kiro 删除重复 set_model；同步收窄普通 Ready 要求，不伪造实测标志。
  ZCode 由明确 probe 入口跳过 subscribe/setMode；正式 new/resume 保持，未以有无 Prompt 判断。
- 将既有可信版本传给现有检查函数；成功、同身份、未失效能力快照可复用 Claude/Antigravity help 与
  Codex 普通 Schema 证据。动态认证、模型读取、最低版本/启动代际门槛仍保留。OpenCode 版本为空时沿
  既有代际门槛失败，不再运行第二遍版本命令。Codex 仍一个 app-server 完成通知、认证及模型分页，
  可选 Fast 缺证据时仍可单独导出 experimental Schema，失败不降级普通能力。
- 安装 ID/version、locator、文件身份与锁外复核沿已合入流程；正式运行、恢复、权限及模型应用未删改。
  没有新表、迁移、缓存体系、后台服务、检查模式、第二套代次、管理器或性能平台。

### 定向验收与计数

新增一个 MiniMax 集成 owner，使用现有 Core/DB/Check Manager 与临时协议进程；准入原因及旧测试要求
退役记录见 [Rust 测试准入](../../development/testing-adapters.md#单项-runtime-检查减重)。其他情况扩展原测试。

| 验收项 | 结果 |
| --- | --- |
| MiniMax 2/8 模型、检查先到/目录先到 | 普通检查模型设置 0、恢复 0；目录请求为 N+1；各 probe 仅一次 session/new、Prompt 0；pending/active 同类合并、异类不冒充完成 |
| 首次目录及参数保留 | 无健康快照时完整检查回退取得全部参数；部分结果 unavailable；完整目录内容/时间保留；失效后部分结果不复活旧目录；前端保存参数不被过滤 |
| Pi/Grok/Kiro/ZCode | 既有协议夹具计数分别删除 4/2/1/2 次 RPC，必要初始化成功；Grok/Kiro 当前模型缺失仍失败；Pi/ZCode 正式会话与 ACP 恢复测试保持 |
| 静态证据与版本 | 可信版本不运行版本命令，未知值仅一次；Claude 4→2、Antigravity 3→1 个直接进程；Codex 可信版本/普通 Schema 证据时 1 个 app-server，可选缺证据分支另加 1 个进程；动态认证/模型失败仍失败 |
| 安装变更/并发 | 既有环境、版本命令期间替换、Supervisor 旧失败归属、同 generation 安装变更用例通过；原安装 ID/version 与身份保护未绕开 |

进程/RPC 精确计数来自受控协议进程夹具与生产调用路径，不称为对真实 CLI 后代进程的采样计数。

已通过：默认 Rust workspace 474 passed、1 ignored；health 24 passed、3 ignored；OpenCode 空版本
定向用例；ACP 正式协议 67 passed、2 ignored；Pi Host 15 passed、1 ignored；ZCode transport 5 passed；
Adapter 25 passed；环境/管理器 8 passed；安装/快照 32 passed；最终 MiniMax 集成 owner；Renderer 参数
36 passed；类型检查、Debug App 构建、cargo fmt、差异空白检查，以及 docs:test/docs:check/docs:check:ci。
各集合有交叉，不将重复执行累加成总覆盖数。

### 同机真实 App 前后对比

使用同一 macOS arm64 与原生程序/账号配置，前后各运行隔离 `pnpm dev` Electron + Debug Core，
等待静态发现完成，再对每款依次执行首次检查和三次重复检查。Core RPC 包围真实 runtime.product.check；
UI 时间从真实鼠标点击事件到本行按钮恢复后的第二个 animation frame。前后安装列表的路径、指纹、
版本逐项相同；所有检查 Prompt 为 0。不是夹具耗时，也不是打包 Release 测试。

原生版本：MiniMax 0.6.12、Pi 1.1.0、Grok 1.0.50、Kiro 2.21.1、ZCode 0.16.9、Claude 2.1.287、
Antigravity 1.4.2、Codex 0.162.1。每格「UI / RPC」，单位 ms；超时样本保留：

| 智能体 | 阶段 | 首轮 | 重复 1 | 重复 2 | 重复 3 |
| --- | --- | ---: | ---: | ---: | ---: |
| MiniMax | 改前 | 1666 / 1619 | 1549 / 1510 | 1549 / 1509 | 1516 / 1481 |
| MiniMax | 改后 | 1649 / 1615 | 1433 / 1392 | 1416 / 1377 | 1400 / 1360 |
| Pi | 改前 | 766 / 720 | 501 / 482 | 516 / 487 | 616 / 589 |
| Pi | 改后 | 515 / 481 | 332 / 307 | 315 / 301 | 332 / 308 |
| Grok | 改前 | 749 / 716 | 766 / 739 | 749 / 715 | 749 / 716 |
| Grok | 改后 | 815 / 781 | 699 / 661 | 683 / 652 | 682 / 646 |
| Kiro | 改前 | 4285 / 4252 | 2017 / 1988 | 2050 / 2009 | 2050 / 2017 |
| Kiro | 改后 | 2334 / 2297 | 2067 / 2037 | 2084 / 2050 | 2117 / 2081 |
| ZCode | 改前 | 4469 / 4428 | 1400 / 1360 | 1400 / 1358 | 1400 / 1367 |
| ZCode | 改后 | 1400 / 1367 | 1067 / 1028 | 883 / 853 | 866 / 839 |
| Claude | 改前 | 1166 / 1134 | 933 / 892 | 932 / 902 | 916 / 890 |
| Claude | 改后 | 1149 / 1114 | 883 / 847 | 883 / 849 | 850 / 825 |
| Antigravity | 改前 | 9856 / 9813 | 31658 / 31616（超时） | 9939 / 9885 | 7145 / 7104 |
| Antigravity | 改后 | 5169 / 5133 | 6687 / 6658 | 6071 / 6041 | 5487 / 5456 |
| Codex | 改前 | 3301 / 3263 | 1867 / 1829 | 1834 / 1798 | 4853 / 4830 |
| Codex | 改后 | 2250 / 2219 | 1717 / 1682 | 1728 / 1684 | 2451 / 2416 |

三次重复 UI 中位数：MiniMax 1549→1416、Pi 516→332、Grok 749→683、Kiro 2050→2084、
ZCode 1400→883、Claude 932→883、Antigravity 9939→6071、Codex 1867→1728 ms。
MiniMax 确实取消了本机 7 模型原来的 8 次设置，但只减少约 0.13 秒；Kiro 没有观察到提速。
Antigravity 改前包含一次超时，Codex 也有波动，不能用三次样本宣称稳定网络性能收益。

本机额外验证 MiniMax：四次普通检查后目录仍 unavailable，目录首次请求用约 1410 ms 补全参数并成为
fresh；随后普通检查保留完整内容和目录成功时间、更新健康成功时间，按钮与启动设置可操作。额外操作的
animation-frame 监听等待超时，后续直接读取真实 RPC 完成和按钮状态确认功能；这次补验没有
混入上述计时样本。既有 TTL 后目录自然 stale，没有用健康检查刷新时间。参数保存和请求竞态使用上述
定向夹具验证，不将帧监听超时误记为 Core 超时。

首次指隔离数据库的首次健康检查，不代表 OS 冷启动或原生首次安装；前后顺序测试仍受原生缓存/网络影响。
本轮没有单独测程序升级耗时、Windows、打包 Release 或真实用户任务恢复，升级身份由已有定向测试覆盖。
认证/初始化/当前模型读取、进程回收、完整检查结束前文件复核及最终 Runtime 数据读取仍需等待；MiniMax
完整目录打开仍执行全参数读取。未压缩超时、提前结束等待或在后台继续原普通检查。验收 App 已受控退出，
独立 userData/Skill Library/MCP 未触及日常 App。完整计时 JSON、身份清单与截图随本次 Thread 附件交付。

## 单项检查末尾复核与 Codex Fast 导出减重（2026-10-19）

本次以 PR #812 的 `543ac8f63` 为对照，只补两项实际工作删减，保留前述 MiniMax、Pi、Grok、Kiro、
ZCode 等已完成的调整。没有再改协议范围、目录、Renderer 或界面，没有新增数据表、迁移、缓存、后台服务、
检查模式或管理层。

- 末尾 `verify_runtime_entry` 接收本轮 `VerifiedDiscoveredRuntimeEntry` 中与指纹成对验证的文件身份，
  直接使用既有 `verify_executable_integrity` 的 `Unchanged` 分支；保留执行条件、locator、安装 ID/version、
  搜索代次和替换后的旧结果拒收。I/O 仍在数据库锁外。Windows 命令包装入口沿用原依赖完整校验例外。
- 删除 Codex 为 Fast 单独执行的 `generate-json-schema --experimental`。普通 Schema 顺带提供的 Fast
  字段及同程序已有正向证据可以保留，缺字段不启动补证进程。必要普通 Schema、初始化响应校验、
  `initialized` 通知、原生认证、分页模型读取和清理保持。Fast 保存／冻结／真实参数下发没有改动。
- 只在原函数加起止时间日志：原生检查（含回收）、有界命令及回收、末尾复核、提交发布；不输出参数、
  原生认证内容或新增计时服务。异常提前退出不保证产生全部阶段日志，缺日志不能当作耗时为零。

### 工作量与回归

原有发现夹具的线程内计数覆盖：稳定普通入口首次／升级发现加末尾复核共 1 次完整哈希，未变的重复
发现加末尾复核共 0 次；替换文件时完整复核并拒收旧结果。Core 正常单候选检查在入口与末尾连接该规则，
深检继续消费同一指纹。此计数不概括 Windows 包装依赖、构造异常或候选替换／重试路径。

Codex 原进程夹具覆盖普通 Schema 有／无 Fast 字段、有效账号、明确无需 OpenAI 认证、缺认证字段、
错误 RPC、分页及清理：可信版本和普通静态证据有效时仅 1 个 app-server；Fast 专用导出均为 0。
首次且版本／普通静态证据均未知时仍为版本、app-server、普通 Schema 共 3 个直接进程。
真实运行的 Fast 偏好不以该标志准入；原 Fast 保存与参数映射用例通过。

沿用既有 owner，通过 Codex 进程、普通发现计数、环境／管理器 8 项、替换身份、进程回收 5 项、Fast 2 项、
安装持久化与数据库锁可用性、成功／失败 rebind，以及平台证据 5 项定向测试。
补跑时修正两处原 PR 的验证遗漏：版本命令替换夹具原先预置可信版本，已改为未知版本以真正触发替换；
兼容登记文档已在前一提交更新但摘要仍旧，按现有规则同步摘要，不更改任何平台准入名单。
最终 `cargo test --workspace` 为 474 passed、1 ignored；Debug App 构建、`cargo fmt`、差异空白检查、
`docs:test`（10 passed）和 `docs:check:ci` 通过。测试集合有交叉，不累计成覆盖总数。

### 真实 App 采样与范围

同一 macOS arm64、同一隔离开发版 `pnpm dev`、同一 userData／Skill Library／MCP、同一原生程序和账号
配置。前后版本、路径及指纹逐项相同：MiniMax 0.6.12、Kiro 2.21.1、Antigravity 1.4.2、Codex 0.162.1。
改前为 `543ac8f63` 加相同计时日志；测量期间没有并行运行本任务的编译或测试。每组第一轮单列，三次重复取中位数；
第一轮是已有健康快照的 App 启动后检查，不代表新安装／升级或冷数据库。

下表每格为「UI / RPC」，单位 ms。UI 从 DOM 点击事件到按钮恢复后的第二个 animation frame；RPC 包围
真实 `runtime.product.check`。改前使用自动鼠标点击，改后窗口可见后使用原生辅助功能点击。后者逐次确认
状态，调用间隔更长，不能把这组前后差值当作同节奏的 UI 性能因果结论。所有成功样本原样保留：

| 智能体 | 阶段 | 首轮 | 重复 1 | 重复 2 | 重复 3 |
| --- | --- | ---: | ---: | ---: | ---: |
| MiniMax Code | 改前自动点击 | 1781 / 1750 | 1556 / 1525 | 1614 / 1583 | 1565 / 1527 |
| MiniMax Code | 改后原生点击 | 2498 / 2457 | 1981 / 1945 | 2264 / 2218 | 2032 / 1996 |
| Kiro | 改前自动点击 | 4522 / 4487 | 2139 / 2109 | 2607 / 2573 | 2149 / 2120 |
| Kiro | 改后原生点击 | 2825 / 2788 | 2559 / 2515 | 2463 / 2409 | 2472 / 2433 |
| Antigravity | 改前自动点击 | 6639 / 6612 | 5107 / 5079 | 5531 / 5502 | 4206 / 4183 |
| Antigravity | 改后原生点击 | 6675 / 6626 | 5840 / 5782 | 3990 / 3938 | 6663 / 6624 |
| Codex CLI | 改前自动点击 | 3930 / 3899 | 1839 / 1811 | 1856 / 1830 | 1797 / 1761 |
| Codex CLI | 改后原生点击 | 4390 / 4346 | 3359 / 3308 | 3097 / 3058 | 7509 / 7434 |

改前→改后原生点击的 UI 中位数为 MiniMax 1565→2032、Kiro 2149→2472、Antigravity 5107→5840、
Codex 1839→3359 ms；本组没有证明 UI 总耗时改善，不能隐去这些样本或将后端时间替代它们。
改后采样最初有一次窗口隐藏：Core 已约 1679 ms 完成、按钮已恢复，但绘制帧计时未结束。保存原始记录，
不计入有效 UI 样本；可见窗口重新采集首轮加三次重复，没有修改生产加载逻辑或禁用后台限速。

为减少输入驱动和采样间隔对解释的干扰，另用相同 Desktop client 连续提交 Core 请求，每次完成后间隔
100 ms，首轮加三次重复；与改前自动连续点击的 RPC 时间对照。此组只测 Core RPC，**不作为点击到渲染
耗时**，不替换上面的 UI 数据；系统负载、原生缓存及动态服务没有被严格控制，三次小样本不证明稳定收益。

| 智能体 | 连续补测首轮 | 重复 1 | 重复 2 | 重复 3 | 改前 RPC 中位数 | 补测 RPC 中位数 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| MiniMax Code | 1519 | 1462 | 1452 | 1952 | 1527 | 1462 |
| Kiro | 2194 | 2245 | 1950 | 1930 | 2120 | 1950 |
| Antigravity | 5449 | 5590 | 3960 | 4293 | 5079 | 4293 |
| Codex CLI | 1685 | 1380 | 1251 | 1468 | 1811 | 1380 |

阶段中位数如下（ms），右侧使用连续 RPC 补测。原生检查包含启动、协议／模型读取和清理，不把它全称为
网络时间；清理已包含在该列中，不能再次相加：

| 智能体 | 原生检查（含清理）改前→补测 | 末尾复核改前→补测 | 提交发布改前→补测 |
| --- | ---: | ---: | ---: |
| MiniMax Code | 1505.346 → 1439.358 | 0.143 → 0.082 | 0.639 → 0.616 |
| Kiro | 1911.097 → 1929.708 | 184.937 → 0.080 | 0.588 → 0.512 |
| Antigravity | 4713.899 → 4267.418 | 343.254 → 0.105 | 0.498 → 0.881 |
| Codex CLI | 1336.462 → 1355.406 | 455.202 → 0.170 | 0.587 → 1.074 |

Codex 与 Kiro 连续 RPC 的差值基本对应移除的末尾完整哈希；MiniMax 的入口仅 274 字节，末尾原已不足
1 ms，不能把其约 65 ms 差值归因于哈希。Antigravity 的 `agy models` 原生命令仍在秒级波动，移除约
343 ms 文件校验并不能解释全部差值。各组清理为毫秒级，没有固定等待 2 秒；提交发布也只在毫秒级。

本机改前重复样本未触发 Fast 专用 Schema，不能把这组 Codex 节省归因于删除 experimental 导出，更不能
声称省去其 5 秒上限。缺 Fast 标志时零额外进程由受控夹具证明。

仍需等待真实初始化、认证、动态模型读取、进程回收和最终 Runtime 读取。未减少超时、提前结束转圈或让
原检查转入后台；没有继续删除 MiniMax／Kiro 会话步骤或增加预热。Windows 真机、打包 Release、首次安装／
升级耗时与真实任务未在本次复测；替换归属与 Fast 下发语义使用原定向测试。验收 App 已受控退出，日常 App
及数据未操作。完整原始计时、分段日志、无效窗口样本与安装身份清单随 Thread 附件交付。

## 安装版本按需刷新与 Host 生命周期解耦（2026-11-11）

User seq79 确认最终范围：保留实际目标的按需版本刷新，撤下 PR #1073 中所有版本驱动退役，不增加配置开关或 Pi 特例。
合同为继承 v87 的 [Runtime Launch v88](../../contracts/runtime-launch-and-verification-v88.md)。

- Core 保留原有 Check Manager、十分钟实际尝试间隔、手动共享与顺序围栏，成功和失败都计时；静态缓存不冒充实际读取。
  入口替换清理旧入口范围，切回相同路径也拒收原选择期间的迟到结果；不同有效环境保持各自归属。
- 本轮已有正式版本读取不追加自动查询。版本命令不作为 Run 的额外前置条件，自动失败不投影为不可用，草稿仍独立。
- 移除 `retire_changed_versions` 调用、仅供退役的 Host 版本基线/比较，以及获取、释放、清扫里的温和版本标志与后继等待/拒绝。
  Codex/Pi 真正启动时捕获的有效环境继续保存，以准确执行后续版本命令；现有最低版本和协议代际校验保留。
- 版本写回只更新安装信息，原有 Host 健康、取消、插话后关闭、故障清理、配置变化、TTL/LRU 与 Session 接续独立运行。
  安装版本不作为进程复用/Native Session 身份，不自动改变当前 Host/Run 的实际版本；原有完整配置审计 digest 不变。

### 验证归属

不新增 Rust 测试函数。原 `manual_rescan_reads_versions_and_discards_replaced_version_responses` owner 保留
版本保存、599/600 秒边界、迟到结果、环境/安装归属、失败静默和手动反馈、草稿隔离与入口替换/切回矩阵，
改验手动/后台版本发布后原健康 Host 仍可获取和释放，并由原 Sweep 独立处理。
原 Codex warm/cold 环境 owner 验证实际捕获环境继续保留。

仅与已删除版本退役机制有关的空闲/忙碌基线、软标志、关闭 gate 和比较矩阵随生产路径撤下；
这些用例没有独立当前合同。原 Fleet hard retirement、inflight shutdown、取消/回收确认、配置失效、原生后台与 LRU owners
完整保留；OpenCode 原代际/Steer 收尾 owners 保留，不能删除原有关闭条件来掩盖旧方案交互。

最小相关命令：

```sh
cargo test -p rovai-core --features slow-tests,extended-tests --lib -- runtime_fleet:: manual_rescan_reads_versions_and_discards_replaced_version_responses runtime_check_activity_has_two_slots runtime_discovery:: startup_settings:: warm_host_ignores_unreadable_environment opencode_host_keeps_prepared_generation active_input_receipts_preserve_the_original_prompt --quiet
cargo test --workspace
```

### Pi 真实原地升级

自动验收通道使用独立 Core/data/Skills/MCP、工作区、原生配置副本与 npm 安装目录。
固定选定入口和安装目录，使用官方 Pi 1.1.0→1.5.2；分别在空闲 Warm 和活动 Run 执行期间完成真实 npm 原地升级。
验收必须记录 Host ID/PID、Session、工具与上下文，并确认升级后仍使用旧进程，再经原有关闭和新版冷接续。
两组最终验收共 9 个真实模型 AgentRun 成功，旧进程在升级后继续完成 read、bash 搜索与文件追加，Host ID/PID 不变，
上下文标签和 Native Session 均保留。空闲组旧 PID 50617、忙碌组 50618；正常 Core 关闭后新版冷接续分别使用 51045、51220，
仍为原 Native Session。安装行已是 1.5.2 时，旧进程的 Run 仍准确记录 runtimeVersion 1.1.0，冷启动后才为 1.5.2。
实际替换的是同一 npm prefix 下的官方包；外层 cli.js/选定入口不变，真正 cli-runtime.js 的 SHA-256 已变。
忙碌组在真实 Bash 工具阻塞期间完成 npm 升级和轻量版本发布，再正常释放工具；没有提前切换新进程。

本次未观察到可归因于升级的功能故障，Pi 不增加退役特例。模型为现有 sub2api/gpt-6.1-sol，Core/Skills/MCP/原生 Home/安装均隔离。
两次初步尝试保留：一组模型未按要求复述标签；另一组脚本错误地要求稳定外层 shim 的内容变化。
澄清提示、改为核对实际模块后，使用新 Core/Session 独立重跑；不将这两次脚本判定归为升级故障或隐藏记录。
精确身份、工具证据、官方包来源与边界见[脱敏 Pi 证据](../../research/pi-in-place-upgrade-2026-11-11.evidence.json)。
正常关闭后六个已知测试 PID 均不存在，16 个复制配置文件已清理，未改全局安装/登录或日常 App。

相关 Rust owners 39 项及默认 workspace 首轮 484 passed、1 ignored；摘要同步后的 5 项准入证据 owner 通过，准入标记不变。
随后同步 main `a8391a5e8` 的 Kilo/usage 与 CJK 改动，将合同顺延为继承 v87 的 v88，保留主线 v85–v87 正文。
最终集成相关 owners 39 项、默认 workspace 484 passed、1 ignored，格式与三项文档门禁通过；两轴复核无新增问题。
Pi/Codex/Fleet 与真实验收候选执行代码相同；新增主线 Kilo/usage 分支未改变 Pi 接续路径，原生证据仍标识其冻结二进制。
本轮不重跑此前 19 种真实模型矩阵或整套扩展回归。

### 前期证据的适用范围

`f4143b0` / `cd96c777f` 的前期 19 种真实模型、79 次最终成功 AgentRun 与 4 组原生旧新版本证据保留在
[兼容记录](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/runtime-compatibility.md#2026-11-11-按需版本刷新与真实模型验收)及[脱敏证据](../../research/runtime-on-demand-version-2026-11-11.evidence.json)。
这些构建含已撤下的版本退役路径，不将其计作当前方案的换代资格或本轮重跑。
Qwen/TRAE 的首轮异常与补跑均保留，没有确认由版本刷新引起，也没有宣称根因已修复。

合入 Kilo 前，基线 `cb1c027e4` 的整套扩展 Core target 为 1023 passed、12 failed、8 ignored；
12 项数据库/准入、legacy Steer 和队员工具失败已在干净主线逐项复现。本轮不修改或跳过它们，也不冒充重跑全套扩展。

## MiniMax 参数按需读取（2026-11-10）

基线 main@6d51b19f2；工作分支 rovai/minimax-model-options-on-demand。实现与本机验收完成。

- 后端：health 的临时目标选择；Adapter 严格配置观测；application 共用目标队列；agent_profile 共用事务合并。
- 前端：MemberRuntimeParameters 复用 ensureCatalog，runtime-check 透传 MiniMax 目标，来源仍只属于 DSH。
- 原生边界：`node scripts/probe-minimax-model-options.mjs /absolute/path/to/mcode` 使用独立原生数据目录，
  先初始化、再确认临时选模不改配置与后继 Session 默认值；无业务 Prompt。追加 `--core /absolute/path/to/rovai-core`
  可通过生产 Core 验证目录、目标、缓存、默认标记和逐模型时间。macOS arm64 的 MiniMax Code 0.6.12／生产 Core 组合已通过。
  原生初始化可能更新的目录下载缓存不属于配置身份；实际配置、认证、程序与有效环境仍在探测前后复核。
- Rust 测试准入：扩展既有目录/解析/事务 owners，保留 DSH 矩阵；原扫描故障输入改为目标故障输入。
  新增 native_inputs owner 仅验证新身份输入的独立失效边界，Session 写入不使配置摘要失效，parser/DB 无法证明这点。
  最小命令：`cargo test -p rovai-core --lib runtime_model_options`。

验证结果：

- 生产 Manager／私有 DB／协议子进程 owner `minimax_check_and_catalog_keep_their_intent_and_target_options`：
  3／8 模型目录均零选模、零 Prompt；非初始目标一次选模；缓存与确认空复用、故障保留、并发去重、逐目标合并、
  配置在探测中变化后拒绝旧身份发布均通过。
- `target_catalog_updates_accumulate_capabilities_without_reviving_removed_routes`：DSH 与 MiniMax 共用矩阵通过；
  grouped ACP 解析 owner、原生身份输入 owner 与六项 DSH 原 owner 通过。原扫描 owner 改为目标 owner，
  旧分类、断线、协议异常与超时输入保留为目标失败矩阵；仅新增一项独立身份 seam 测试。
- `pnpm test:runtime-model-picker`：真实隔离 Electron；队员／引导页 MiniMax、DSH 原竞态矩阵、共享请求、
  迟到 A 不覆盖 B、确认空、失败草稿保留及目录新鲜但目标过期后的访问校验通过。
- `pnpm typecheck`、`pnpm build:desktop`、`pnpm test:rust:pr` 通过；Rust workspace 为 484 passed、1 ignored。
- `TZ=UTC pnpm test`：Vitest 3264 passed／2 skipped，后续 Node 矩阵通过。本机 Honolulu 时区运行时，
  未改动的 AboutUpdatesSettings 两个既有发布日期断言会落到前一天；本次没有修改该日期逻辑。
- `pnpm docs:check` 通过；文档单测随 `pnpm test` 通过。当前合同为 Runtime Launch v77，取舍为 V1.72-D76。

<a id="dsh-native-web-models"></a>
## 2026-10-09：DSH 原生 ACP 与 Web 模型配置兼容

范围收敛为一个模型准备入口，最低支持仍为 `0.1.5-rc.2`。迁移归 DSH，术语统一为
“DSH 原生迁移期间的 Patch 隔离”。普通 Web 的 llm-pi-ai 模型可受控补充，原生模型和权限、
Bootstrap、Session/Fleet 主路径保留；不建设配置平台、迁移数据库或持久化来源账本。

Probe 与 Host 注入相同插件，在原生初始化后准备完整配置并原位应用到 Loader 的内存 entry。
私有结果只含来源 ID、诊断、摘要与文件指纹；目录来自 ACP。变化检测覆盖 Web 模型设置，
发布前检查过期结果，失败时保留原生能力，显式失败选择不切换同名路由。

测试延伸既有 `dsh::tests`、`grouped_acp_models_keep_opaque_provider_routes_and_reject_empty_catalogs`
与 `scripts/lib/dsh-host.test.mjs` owner。Rust settings 转换的 Provider/Model 显式 true/false/null、
其他协议与空配置断言移到实际 JS 转换 owner；Rust 继续拥有命令私密性、文件不变、权限与摘要。
没有删除、合并或禁用 Rust owner。新增 JS owner 分别拥有 Provider 冲突、兼容默认与原生异步导入完成。

| 验收 | 证据与边界 |
| --- | --- |
| 最低版与旧共享版 | `smoke-dsh-model-configuration.mjs` 在 `0.1.5-rc.2`、`0.1.5-rc.3` 各完成 3 次本地 HTTP 请求，原路由、Provider/Model 显式兼容参数通过；旧版不等待迁移 |
| Profile 版补充 | `0.2.1-alpha.1` 普通 Web-only、原生冲突保留、不同 Provider 同名模型、坏 Web、补充拒绝、迁移后删除 Web、先 Web 后 ACP 等原生进程场景通过；端点、凭据与 strict 在接收端核验 |
| Core 主链 | `smoke-dsh-responses-tools.mjs` 检查、实际 Host、两轮工具调用/结果完成，包含缺省 strict、Provider/Model 显式关闭及原生参数拒绝；使用独立 data-dir、Skill Library、DSH Home 和本地服务 |
| 真实中转 | 仅一次模型请求：隔离复制当前 Web 的 `sub2api / gpt-6.1-sol`，原生选模后返回 `OK`；没有改动日常配置，不推广为其他中转站或所有模型资格 |
| 单元与命令 | 默认 workspace 通过；DSH 与 grouped ACP 定向 owner、JS 模型准备及 Bootstrap owner 通过 |
| 限制 | 其他真实中转服务、Windows/Linux 实机与 Renderer 点击不由本轮本地 HTTP 证据代替；不存在模型质量或所有 Web 专用插件可复用的承诺 |

可重复入口：`node scripts/smoke-dsh-model-configuration.mjs <DSH 安装包目录>`；
`node scripts/smoke-dsh-responses-tools.mjs`，或设置 `ROVAI_DSH_SMOKE_SOURCE=web` 验证 Web-only。
后者需先构建当前 worktree 的 Core/CLI；`ROVAI_DEEPSEEK_HARNESS_BIN` 可指定隔离安装的原生 DSH。
所有夹具只使用合成凭据，结束时回收自身进程与目录，日常 App 与 DSH 配置不参与。

#### 858e8295 后的两处可用性修复

先保留原生 Provider，再处理无法解析的同名 Web Provider；Web 整体故障不再用局部 nativeProviders
集合拒绝其他原生插件。沿用目录 runtime metadata 和现有成员/冻结选择 JSON，增加可选 dshSource
标记，区分同 ID 的原生与 Web 选择；不新增表，不改模型 ID、参数或提示词。
目录刷新不改写已有选择。准备完成与目录发布继续检查输入，后续显式选模只读取准备结果并校验路由，
配置更新由已有 Host 兼容性入口负责，活动 Run 与清理机制保持原行为。

扩展既有 JS Provider 冲突、Rust DSH 摘要/路由、grouped ACP 目录、成员无健康证据配置/冻结及 Renderer 选择 owner：
同名不透明 Web、显式禁用、非 pi 原生身份、同 ID 不同来源、主题变化与过期准备结果均在原矩阵中验证，
没有新增或删除 Rust owner。新增 smoke 入口
`node scripts/smoke-dsh-model-availability.mjs <DSH 安装包目录>` 使用隔离 Core/DSH 与本地 Responses/Messages 接收服务，
验证实际端点、合成凭据、来源保存与冻结、复用 Host 以及失效 Web 选择的零业务请求。
纯配置函数无法证明这些跨 Run 行为，因此由真实进程 smoke 单独拥有。
定向入口：`cargo test -p rovai-core --lib dsh::`；
`cargo test -p rovai-core --features extended-tests --lib grouped_acp_models_keep_opaque_provider_routes_and_reject_empty_catalogs`；
`cargo test -p rovai-core --features slow-tests --lib discovered_entry_configures_and_freezes_without_health_evidence`。
目录迟到结果的共享代次门禁沿用并运行
`cargo test -p rovai-core --features slow-tests --lib codex_catalog_waiters_share_refresh_without_satisfying_full_validation`；
DSH 输入在准备期间变化的检查由其摘要 owner 验证，两者不互相替代。

#### 按目标模型读取思考强度

目录只把当前 ACP 模型的选项绑定给该模型；目标选项通过既有目录入口按需读取。执行选中目标后
替换完整选项状态并校验显式值；DSH 未保存强度时冻结配置保持缺省，复用 Session 交由原生选模
恢复默认。Renderer 支持模型默认、读取中、无档位与失败重试，迟到响应不覆盖当前目标；主动换模
只修改草稿，刷新目录不删除保存值。最低版本、Web 配置准备、来源核验和 Cleanup 均保持。

扩展现有 grouped ACP 与 `model_option_validation_rejects_preserved_effort_after_catalog_refresh`
Rust owner，不新增或删除测试函数。真实协议与 HTTP 断言扩展上述两个 DSH smoke 入口；
`pnpm test:runtime-model-picker` 的生产组件夹具覆盖目标切换、迟到结果、失败重试与默认选择。

macOS arm64 隔离验证：`0.1.5-rc.2`、`0.1.5-rc.3` 和 `0.2.1-alpha.1` 均通过原生选项与
同 Session 默认恢复，分别接收 7、7、15 次本地 HTTP 请求。当前 Core + alpha.1 的 11 次本地
请求验证目标读取零正文、B 不继承 A 的 max、先选模再设置 xhigh、冻结配置缺省、未改配置时
Session 复用、无可选档位正常执行、无效 max 零正文及 Web reasoningEfforts 刷新保留保存值；
既有原生/失败 Web 路由与非模型设置 Host 复用场景仍通过。成员配置变更可能按既有 Binding
规则创建 Session，未新增重建路径；原生同 Session 的旧强度复位由三版本协议 smoke 直接验证。
这些证据不覆盖 Windows/Linux 实机、打包日常 App 或真实中转；付费请求为零。

#### 思考强度缓存与静默读取

能力继续存入现有模型目录 metadata，以安装/环境、模型/来源及复用的 DSH 配置摘要为有效性边界。
每个模型保存自己的成功时间和已确认状态（包括无档位）；60 秒内直接复用，过期时展示历史并按需刷新。
本地 `cacheOnly` 校验不启动 Runtime，同目标请求共用现有检查队列，完整刷新与目标读取在同一事务入口
累计能力。配置改变时旧结果不再确认有效；失败不改成功时间，删除模型不被历史能力重新加入。

默认模型不查询；具体模型立即选中，静默读取不阻塞保存。移除独立加载和无档位提示，确认无档位且无
显式旧值时隐藏控件。失败保留历史并提供重试；用户已修改或保存的选择不受迟到结果清理。
执行前原生校验、缺省强度、最低版本、模型准备、Host 兼容性与 Cleanup 保持原行为。

macOS arm64 验证结果：

| 验收 | 证据与边界 |
| --- | --- |
| 原生请求计数 | Core + `0.2.1-alpha.1` 的既有 availability smoke：本地缓存校验零探测，三个并发 B 请求只选模一次；A/B 返回命中缓存，确认空档位重复选择只探测一次；将隔离数据库中 B 的时间调旧 61 秒，并发重访只重新探测一次 |
| 失败及发布门禁 | 原生协议故障保留选项和成功时间；选模屏障期间修改 Web 配置，旧结果未发布；60 秒内配置变更也重新读取；普通目录刷新保留其他模型的能力与时间 |
| 执行保持 | 12 次本地 HTTP 请求核对端点与合成凭据；TTL 重新验证后复用业务 Host，默认强度不追加 ACP 设置，无效显式强度零正文；原生与失败 Web 路由回归继续通过 |
| Renderer | 生产组件夹具覆盖默认模型零查询、A/B 乱序、过期历史、空结果隐藏、失败重试、用户后续选值/保存不被迟到响应改写；Day/Night、1040/1440/2560 宽度、200% 缩放与键盘交互通过 |
| 兼容基线 | `0.1.5-rc.2`、`0.1.5-rc.3`、`0.2.1-alpha.1` 的既有原生协议 smoke 分别通过 7/7/15 次本地 HTTP 请求；Core 缓存端到端实测使用 alpha.1，不冒充三个版本完整 Core 矩阵 |
| 代码门禁 | 默认 Rust workspace 459 通过、1 个既有 ignore；新增事务 owner 与既有检查队列 owner 各 1 通过；Vitest 239 文件/2612 测试、类型检查、Desktop 构建、DSH JS owner 5 项通过 |

事务 owner 的准入理由与命令见[测试指南](../../development/testing-adapters.md#dsh-逐模型能力缓存)。
版本与决策治理门在当前受版本控制文件副本通过，比较基线 `3a83b2b7`；原工作目录中既有、未跟踪的
`docs/prototypes/` 原型断链使直接文档检查失败，未修改这些原型。没有新增缓存表、服务或定时扫描。
未实测 Windows、Linux、macOS x64、打包 App 及真实中转；付费请求为零。本轮只提交并推送
`rovai/dsh-web-models`，不创建 PR、合并、安装或修改日常 DSH 配置。

#### Windows DSH 能力指纹路径归一修复

Windows 探测路径经 `canonicalize()` 带有长路径前缀，提交目录使用去前缀路径；同一程序的两种写法
不能被当作配置变化。`model_options_context()` 在共同入口复用 `runtime_visible_path()` 归一真实路径，
命令环境观察、文件身份观察和指纹计算使用同一路径；真实文件、模型配置或环境变化仍使能力失效。
不修改首次检查状态机、Host 复用、权限、会话恢复或 Cleanup，不包含同 ID 模型来源切换的 UI 修复。

默认层回归 `cargo test -p rovai-core --lib dsh` 使用隔离 Home 与 task-local 环境，覆盖普通/长路径
指纹相等及程序、配置、环境变化失效。`scripts/smoke-dsh-model-availability.mjs` 为 Windows 使用
`.cmd` 记录入口，`ROVAI_DSH_SMOKE_CORE` 可指定本次构建 Core；既有隔离协议、合成凭据与本地
HTTP 场景验证首次完整检查、重复刷新和投递，无真实中转请求，不改日常 DSH 配置。

---
document_type: development-guide
authority: core-regression-routing
last_updated: 2026-12-13
---

# Core 状态与持久化回归

选择最接近改动的现有测试；准入与退役遵守 [Rust 测试政策](testing.md#rust-测试准入与退役门槛)。真实 Runtime 和打包产物另按[专项验收](testing-runtime.md)执行。

| 改动 | 直接读取 |
|---|---|
| 消息、队列、检索 | [重投与领取](#普通重投与领取顺序)、[Thread Fork](#公开输入与-thread-fork)、[搜索与迁移](#消息正文搜索与索引迁移)、[跨版本合流](#迁移与分支来源) |
| 命令、文件与字段 | [Member CLI](#member-cli)、[Thread 执行查询](#thread-执行查询)、[渠道附件](#渠道入站附件)、[Web 文件读取](#web-文件资源开销与一致性) |
| 启动、Task 与用量 | [可选功能启动](#core-可选功能启动回归)、[Task 开关](#会话-task-开关)、[Run 用量](#run-用量与读取) |

## 普通重投与领取顺序

`user_continuation_reuses_waiting_inputs_and_claims_in_message_order` 使用真实命令、迁移与调度验证
同队员等待项复用、部分重排、领取后再点、冻结历史，以及 231 转换和事务回滚。
`message_mutations_regroup_ordinary_retries_and_preserve_frozen_inputs` 验证改投、删除、历史附件、
重排和预算截断。
`continuation_checks_original_member_and_uses_ordinary_session` 继续覆盖成员和任务准入。
运行 `cargo test -p rovai-core --lib --features extended-tests continuation` 以及
`cargo test -p rovai-core --lib --features extended-tests message_mutations_regroup`。

## 公开输入与 Thread Fork

编辑、普通重投与插话的 SQLite 回归覆盖仅改附件、插话省略编辑标记、输入集合变化和领取预算把已编辑消息留到下一批。队列改动运行[重投与领取顺序](#普通重投与领取顺序)中的测试，并按需运行 `active_inputs_preserve_initial_context_and_unsubmitted_sources`（扩展层）和 `runtime_payload_capacity_selects_the_full_context_fifo_prefix_and_defaults_to_256_kib`（默认层）。v43 claim 的旧格式物化与迁移 232 回滚由[模型消息 Mention](#模型消息-mention)中的升级测试验证。

运行 `cargo test -p rovai-core --features extended-tests --lib camp_fork::`。专用批量复制路径要在同一事务中核对：

- 公开快照、复制白名单、引用及其副本内来源、撤回和历史检索。缺 mention 索引时仍能按冻结收件人查历史，再正常发送。
- 特殊成员、仅撤回消息的收件人、定时任务指令和内部事件的可见性，以及来源与锚点准入。
- 晚期失败的回滚、并发请求的幂等性、两端删除后的回执。

Renderer 的请求恢复和访问序列由 Vitest 与 `pnpm test:thread-fork` 覆盖。Electron 夹具使用独立 `userData`。

### 一对一排队

`cargo test -p rovai-core --lib one_on_one_queue_publishes_fifo` 用临时 SQLite 和受管附件验证普通 Thread 入队、加人后按序发表、附件缺失回滚。取消项对读取、搜索和事件不可见。移除唯一队员被拒绝，升级为多人后保留原生绑定，后续领取仍按 FIFO。

| 边界 | 入口 |
| --- | --- |
| 插话明确未接收 | 扩展层 `steer_fault_recovery_never_replays_ambiguous_input_or_updates_a_successor` 验证公开消息只保留一份，原投递返回普通队列。 |
| 升级 | 扩展层 `pending_input_migration_preserves_existing_camp_draft_and_reopens_idempotently` 验证旧单成员 Thread 升级为多人形态并可公开发送。[迁移 238 的内部数据库验收](../versions/v1.72/implementation-plan.md#一对一会话和内部构建清理) |
| CLI 与读取 | `--bin rovai` 的 `only_public_send_accepts_an_explicit_write_thread` 验证只有公开发送可显式指定写入会话。扩展层 `team_tool::tests::cross_thread_` 验证跨会话鉴权、渠道限制、入队回滚、回执重放与来源删除。慢速层 `camp_open_preserves_business_state_without_reading_event_history` 验证两种会话的首屏、翻页、定位与运行端模型，并在省略执行明细时保留一对一末条答复的运行摘要。 |

### 消息正文搜索与索引迁移

`db::tests::message_fts_retirement_is_atomic_and_keeps_message_data_across_reopens` 覆盖 Migration 229
的生产启动、已填充的 schema 178、回执齐全或缺失的 schema 176，以及重复启动。测试校验步骤顺序，分别在 228、229 失败后从已提交的 schema 177、178 继续，核对 DDL 和回执回滚。独立 SQLite 夹具保留主线 228 的投递索引，并验证消息索引和触发器退出。
最小命令为 `cargo test -p rovai-core --features extended-tests --lib message_fts_retirement`。

`camp_history::slow_tests` 校验两批之外的旧消息、有界排序和完整性。正文投影与 context index 测试覆盖回滚、引用、提及及撤回。运行
`cargo test -p rovai-core --features slow-tests --lib camp_history::`、
`cargo test -p rovai-core --features slow-tests --lib context_index::` 和
`cargo test -p rovai-core --bin rovai camp_help_teaches_default_and_explicit_single_camp_targets`。

运行 `cargo test -p rovai-core --features slow-tests --lib current_history_reads_live_state_without_id_guessing`。该测试固定 WAL 只读快照，通过正常发送入口提交新消息并比较旧快照与新查询的可见结果，再从编辑、删除入口验证搜索结果随正文变化。

## 续做可靠性回归

| 验证对象 | 入口和边界 |
| --- | --- |
| 进程回收 | 在 Linux/macOS 运行 `cargo test -p rovai-core --lib managed_process::tests::cancellation_reaps_captured_detached_children_after_parent_exit -- --exact`。根进程退出后，已捕获且脱离进程组的子进程须回收，无关进程继续存活。macOS 只有已确认整树退出时可接受 `killpg` 的 `EPERM`，不完整捕获仍失败。 |
| 恢复与领取 | 扩展层 `failed_session_replacement_retains_reference_without_reviving_old_binding` 在 claimed Run 的 SQLite 事务中核对替代启动失败后保留原引用、旧凭证失效及新会话不被覆盖。`continuation_checks_original_member_and_uses_ordinary_session` 验证可信失败、绑定/epoch/原生 turn 不符、unknown、取消、Task 关联与整批范围。 |
| 原生输入 | 扩展层 `stream_input_waits_for_exact_session_and_dispatch_authority` 用真实 pipe 验证明确缺失、身份冲突、门禁取消、调用方 abort 和放行后的原始字节。Claude 覆盖初始化失败、缺失会话和 stdin 中断；ACP 覆盖恢复成功后的配置 RPC 拒绝。 |

用 `cargo test -p rovai-core --features extended-tests --lib <filter>` 运行对应函数。需要验证真实模型、代理终止原生进程或重启时，查[续做可靠性验收](../versions/v1.72/continuation-reliability-verification.md)。

## Run 思考反馈

`cargo test -p rovai-core --lib runtime_thinking::tests::` 验证分片短标题的有界解析与清除，隔离 root、child、replay 和旧 item。

Claude/Pi 空思考块和 ACP 订阅协商扩展已有 Runtime owner（`--features extended-tests`）；标题不落库复用
`execution_text::slow_tests::text_blocks_preserve_interleaving_live_reads_and_shutdown_without_fragment_writes`
（`--features slow-tests`）。前端复用 `App.test.ts`、分页缓存和事件缓冲 owner；
`node --test scripts/lib/execution-state-transition.test.mjs` 验证真实浏览器布局、旧读取/旧 epoch 隔离与重连恢复。

显式真实模型验收：`node scripts/smoke-runtime-thinking.mjs codex-cli copilot-cli claude-code-cli pi`。
脚本使用独立 Core data-dir、Skill 文件目录与 Workspace，只保留 phase/标题长度和终态元数据。
Pi 默认未开启思考时可用 `ROVAI_THINKING_PI_MODEL` 指定该机器已配置的原生模型 ID，在隔离成员上设置
`thinking_level=high`；不修改全局配置。可选标题是否实际产生与原生 Runtime/模型有关，未观察到不能报告标题实测成功。

## Member CLI

用 `cargo test -p rovai-core --features extended-tests --lib member_` 验证生产 Run 和数据库事务。`member_profile_reads_and_patches_preserve_scope_atomicity_and_replay` 覆盖 PATCH 合并与版本、无 Lead 名单零写入、图片与资料原子提交、资产缺失不得重建。同图重试不增版本，同路径换图拒绝，来源消失时仍能重放持久回执。创建与编辑授权另查 `confirmed_user_input_can_create_one_idempotent_member_but_agent_input_cannot`。

创建与 PATCH 用冻结的 Run execution root 解析相对图片路径。夹具让 Thread workspace 和 execution root 中的同名文件内容不同，验证失效 epoch、缺失 workspace 和 symlink 拒绝，并保留绝对路径。`local_attachment_source::tests::resolver_returns_exact_stored_paths_for_files_and_directories` 单独核对路径。

`cargo test -p rovai-core --bin rovai direct_flags_and_input_file_are_mutually_exclusive` 验证直接参数与 JSON 文件互斥、相对及绝对路径原样传递。`member_studio` 验证封闭字段、null 和空 PATCH。租约轮换、临时文件删除和图片重取运行 `cargo test -p rovai-core --features extended-tests --lib builtin_tool_runtime::tests::`。

### GIF 队员头像

`cargo test -p rovai-core --lib member_avatar::` 验证 PNG 上传尾部和受管严格校验、GIF 长宽图与缩放取整后贴边的保存、读取和裁剪、PNG 渠道封面及超限拒绝。Codec 测试 `gif_crop_preserves_transparency_disposal_and_loop_semantics` 逐像素验证部分透明帧的 disposal，以及没有循环扩展时的播放行为。
创建路径复用 `confirmed_user_input_can_create_one_idempotent_member_but_agent_input_cannot`，在现有
PNG 成员创建/幂等矩阵中增加 Run 相对路径 GIF；认证与 Migration owner 不变。该 owner 需
`--features extended-tests`，不能用默认构建的同名过滤结果宣称已经执行。

Desktop/Web 的原始文件检查共用 `packages/contracts/src/member-avatar-image.ts`，原
`member-avatar-assets.test.ts` owner 覆盖标准循环扩展、逐位置截断、越界帧、元数据和浏览器 MIME
不可靠输入；UI 的静态图片与提交失败恢复继续由现有 avatar image/submit owner 负责。

`cargo build -p rovai-core --bin rovai-core` 后运行 `pnpm test:member-avatar-flow`：真实编辑器与
Web 序列化适配调用独立 Core，覆盖动画预览、调整取景不重建 Blob URL、超宽图规范化后
保存/重开/重新裁剪、页面刷新与渠道静态 PNG 首帧。夹具通过 Chromium 指定测试文件，不启动真实 Runtime；
userData、Skill 文件目录和 MCP 路径均为本次临时目录，成功后清理。可通过
`ROVAI_CORE_BINARY` 指定已构建 Core，`ROVAI_KEEP_MEMBER_AVATAR_FIXTURE=1` 保留验收数据。

## Thread 执行查询

`cargo test -p rovai-core --lib thread_runs::tests::` 验证输入和游标约束、空值、状态、过滤范围及 Unicode 预览的 200 码点边界。

`cargo test -p rovai-core --features extended-tests --lib thread_runs::read_tests::` 在隔离 SQLite 上核对公共 Run、动态队列与冻结输入的联合读取。覆盖私有候选排除、历史归属、计数独立于可见性、来源缺失、逻辑状态、游标条目消失和只读事务。

`candidate_pages_bound_materialization_and_use_thread_indexes` 用 5 万条目标 Run、5 万条其他 Thread Run 和 2,000 条 waiting Delivery 验证只物化一页加一条，检查混合时间格式、纳秒、同刻身份排序、深页游标、完整聚合计数及 Thread/turn/队列索引。此上限只约束候选物化，用查询计划核对索引，不以耗时推断排序或计数复杂度。历史 collection 由 `execution_evidence` 验证 inline/blob 原始字节、digest 和 receipt，当前 CLI 另验严格 Schema。

## Thread Open 业务读取边界

`read_model::camp_open_slow_tests` 拥有 Open 的完整 SQLite 读取边界：authorizer 拒绝任何直接或间接
`event_log` 读取后，带附件、Task、Run、Delivery、Approval 和活动 Evidence 的投影仍须成功。历史事件
`camp_id = NULL`、`task_id` 非空是保留的兼容输入。固定业务状态下分别加入 5 万、50 万、500 万无关事件，
验证投影不变、watermark 前进和 SQL VM 步数不变；5 次读取只用于报告耗时分布，不断言易波动的毫秒阈值。

两类用例共用隔离的 `OwnedTestDatabase`。按 Run ID 比较完整字段，分别核对 Open 的活动优先顺序及完整 Snapshot 的排序。运行

```bash
cargo test -p rovai-core --features slow-tests --lib camp_open_slow_tests:: -- --nocapture
pnpm test:camp-open-projection
```

Electron 回归使用生产 adapter、ThreadWorkspace 与 CSS，验证空事件下的三类卡片、Task 业务原因、已加载
旧页与 DOM 阅读锚点，以及后台新消息不抢位置。排序/时钟回拨输入矩阵由既有 `App.test.ts` owner 负责。
夹具创建临时绝对 `userData`，不启动 Core 或 Runtime，不访问日常数据；`ROVAI_KEEP_CAMP_OPEN_FIXTURE=1`
保留测量和双主题截图。手动 Full check 的 Linux job 使用 `xvfb-run -a pnpm test:camp-open-projection`。这些分别是数据库边界
和生产组件组合测试，不冒充已安装 App 的真实会话端到端耗时。

## 作者、环境与输入

Web 长粘贴按 Host HTTP、浏览器适配和恢复分别验收。命令见
[Web 长粘贴实施记录](../versions/v1.72/web-pasted-text-implementation.md#验证归属)。

通用环境配置验证环境合并、启动设置事务、检测环境与 Renderer。命令见
[通用配置实施记录](../versions/v1.72/shared-environment-implementation.md#验证归属)。

退出提醒使用通知事务、Thread 确认与批量查询规模测试，验证手动停止退出候选及按 Thread 展示确认。
夹具与命令见[中断注意力验收](../versions/v1.72/interruption-attention-validation.md#验证边界与-owner)。

Send 文件输入改动先运行 `cargo test -p rovai-core --bin rovai send_file_`，再运行
`pnpm test:send-input-file`。后者构建当前 CLI，以隔离临时目录和本地 IPC 夹具验证请求传递、
业务拒绝不降级、输入失败零 IPC、继承 stdin 不阻塞和 Unix FIFO/设备/权限拒绝；不启动 Core 或模型。
Core 的正文、寻址与发布合同继续由 `team_tool::tests` 拥有，真实 Session 行为单独验收。
该进程测试接入手动 `Full check` 的 `full` scope，由 `Rust full` job 准备 Node/pnpm 后显式执行一次。
`pnpm test`、`cargo test --workspace` 和自动 PR `CI / gate` 不包含它；这些入口通过不能替代该项结果。

`cargo test -p rovai-core --features slow-tests --lib user_automation_` 用 SQLite 验证外部 CLI 成员代发。公开作者为 agent、审计为 User，无 source Run；同一 commandId 更换发送者返回首个结果，拒绝零副作用，批处理 `RUN_INPUT` 保留 agent 来源。

`pnpm exec vitest run apps/desktop/src/main/user-automation.test.ts` 验证 Main 转交、非法输入零 Core 调用、普通和成员发送的缺省预算、null/省略字段、重放及未知回执失败。回执 fixture 应提供 Core 的消息、sequence 和 Delivery。`cargo test -p rovai-core --bin rovai automation_trial_` 核对 peer 创建、wait/no-wait、Delivery/缺失能力与回执兼容拒绝。Unix 子进程只连接受控 IPC；使用有受管标记和空导出目录的临时夹具，避免写入真实 journal。

### 模型消息 Mention

| 入口 | 验证边界 |
| --- | --- |
| `cargo test -p rovai-core --lib model_mention_tests` | 保存目标的顺序、去重、正文之外的显式目标、离队目标和一次名称投影。 |
| `cargo test -p rovai-core --features slow-tests --lib claimed_legacy_batch_keeps_its_format_after_context_upgrades` | 已领取且未物化的 Run 在升级后使用原格式，重试字节和摘要一致。 |
| `cargo test -p rovai-core --features slow-tests --lib claimed_legacy_batch_keeps_its_format_after_context_upgrades` | 按已领取的版本重放冻结输入，核对提及和发送者格式。 |

改动波及公开输出时，另核对作者、三种 read 模式、旧回执、封闭 Schema、输入大小和非 batch 字段。

## 渠道入站附件

`cargo test -p rovai-core --features extended-tests --lib channel::tests::` 核对飞书、Lark 与钉钉的持久附件队列。覆盖 ready、retry、failed、deleted、folder、20＋2/FIFO 以及下载候选和完成请求的 Provider 隔离。钉钉两 Bot 收到同一图文、返回不同 downloadCode 时，队列冻结首观察 Bot 的 grant，绑定选择和下载完成后仅派发一次。

飞书/Lark 用 `wrong_provider_hosts_are_rejected_by_every_lark_capable_handler` 验证同 Provider 的观察、下载候选、正确 Host 完成、错误 Host 拒绝与 Thread Source Ref。`member_bot_app_binding_is_immutable_across_legacy_disabled_reactivation` 核对填空、no-op、显示名更新、身份冲突、版本 CAS 与 Owner/发布时间。对 disabled、绑定不符和 Owner 空 digest，快照与连接观测应给出一致结论。

Main 夹具覆盖官方 picture/richText/file/audio/video 字段、飞书/Lark 流式下载和临时文件清理、钉钉 Open API grant 兑换、独立 CDN 不带 token、取消与丢失 grant、文件夹失败和 receiving Bot 选择。SDK 异步错误需要真实 ws 子进程。租户收发与权限另行记录。[连接与 Host 验收](../versions/v1.72/feishu-ws-recovery.md)

## 文件、平台与启动

### Linux Server ABI 与原生 OS

`node --test scripts/lib/linux-server-abi.test.mjs` 拥有 ELF 导入版本的解析和兼容拒绝矩阵；构建必须检查实际包内
所有 ELF。`scripts/smoke-linux-server.py` 拥有同归档、普通用户、无开发工具 PATH 的 Server OS seam，
不调用 Runtime。Ubuntu 两个原生 runner 与 Debian 12 独立 VM 运行同一包，发布草稿依赖这些 gate。
`runtime_platform_admission::tests` 验证每个 Runtime × 平台恰有一行，逐平台核对状态、拒绝原因、实际准入效果及完整 wire 形状。Linux 的资格和 Preview 范围单独断言。最小 Rust 验证为 `cargo test -p rovai-core --lib runtime_platform_admission::tests::`。

### Web 文件资源开销与一致性

`rovai-web::resources::content::tests::candidate_analysis_bounds_paging_and_preserves_other_digest_checks` 拥有候选完整
分析、分页/定位的读取量与摘要次数、原始修改时间检查、UTF-8 跨块、长行及缩短/空文件的有效位置。
计数和读取中变化注入仅在文件夹具中启用。同一候选分页/定位时，等大小等修改时间的改写仍可继续读取。新候选、完整正文和父 generation 另验摘要。运行 `cargo test -p rovai-web resources::content::tests::`。

既有 `host-web.test.mjs` owner 验证上述属性校验与 generation 接线，并保留认证字节、其他读取的摘要拒绝、
上传取消/拒绝/重放清理与构建缓存边界。Node SQLite fixture 使用有界 busy timeout。
`file-preview-service.test.ts` 在真实文件描述符上计数，验证紧接定位的分页只读正文，其他偏移和其他句柄仍定位。
`file-preview-resources.test.ts` 验证同版本 HTML 只准备一次、摘要不同继续读取、手动/错误/无句柄恢复及新通知水位。
`camp-adapter.test.ts` 和 `file-digest.test.ts` 继续验证通知接线、Host 确认后的本地图片复用及浏览器摘要缓冲上限。
手机实际 Host 用例检查上传后无原图回传、刷新后恢复 Host 读取；Run 文案由既有执行组件场景验证。
`node scripts/measure-host-web-resources.mjs` 对独立 Host 执行 20 MiB / 80 页固定工作量，断言内容与行号一致并记录计时；
`--legacy-json` 可对旧 Host 记录 Base64 膨胀并核对解码后的原始字节。可用 `ROVAI_HOST_BIN` / `ROVAI_WEB_UI` 选择包内产物。

### Core 可选功能启动回归

Headless Host 的进程准入与 Unix 受控停止使用 `pnpm test:host-startup`；精确边界见
[Host Lifecycle v2](../contracts/host-lifecycle-v2.md)。Windows console 停止另做原生验收；该测试不调用模型，
不代替完整 Headless 执行、审批或平台安全验证。

涉及 `run_core()` ready 边界、可选初始化或功能重试时，运行：

```bash
pnpm test:core-startup
```

该入口构建真实 Core，在独立 data-dir/Skill 文件目录/MCP config/Runtime Files Root 中注入可选存储故障，验证
authority ready、业务 RPC 可达和同进程重试；另验证 mandatory recovery 失败为结构化拒绝而不是 crash 或 false ready。
不启动真实 Runtime 或调用模型。进程边界由本地专项命令验证。PR 的 Rust 检查只执行 fmt 和 compile。手动 [Full check](../../.github/workflows/full-check.yml) 的 Windows job 运行启动用例子集及原生 DACL/helper/identity 检查，`windows-bootstrap.test.ts` 验证组装。改动还涉及完整桌面挂载和恢复时，在遵守[本地工作流](local-workflow.md)后运行隔离
`pnpm accept:bootstrap-shell-ui`，不能用 macOS 打包结果代替 Windows 原生验收。

### Weekly 无时间上限

- `cargo test -p rovai-core --lib owner_time_limit_is_frozen_per_occurrence` 在隔离数据库用显式时间验证有限与无限时限、配置在 occurrence 冻结、到期和重启恢复。
- 扩展层 `public_send_atomically_persists_one_message_and_canonical_deliveries` 核对两种时限都能登记、派发 A2A 并幂等重放。

### 原路径 Agent 附件

发送使用 `cargo test -p rovai-core --features extended-tests --lib attachment_send_keeps_source_path` 及 `cargo test -p rovai-core --bin rovai` 验证当前路径、无托管复制和正式命令入口。Host/Web 用 `node --test scripts/lib/host-web-html.test.mjs scripts/lib/host-web.test.mjs`。旧 CLI staging 和重试快照的测试已随生产路径退役；完整旧测试名与依据见[当时的退役记录](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/development/testing.md?plain=1#L1802-L1827)。

## 会话 Task 开关

默认关闭，使用现有 SQLite task、设置、续做与迁移夹具。验证开关不改变既有 Task 历史，关闭时禁止后续任务操作与任务注入，普通发送继续；开启后保留正确的读写边界。既有输入与已接受事实不随开关改写。CLI 验证禁用命令的错误与 Task 输入范围，并保持其他命令可用。

```bash
cargo test -p rovai-core --lib --features slow-tests task
cargo test -p rovai-core --lib --features slow-tests continuation_checks_original_member_and_uses_ordinary_session
cargo test -p rovai-core --bin rovai
```

`pnpm test:send-input-file` 单独验证正文文件输入、lease 投影缺失/损坏和版本不兼容、关闭时拒绝及帮助零 IPC；开关、历史版本与 UI 验收的范围见[Task 实施记录](../versions/v1.72/task-capability-implementation.md)。

## Run 用量与读取

`usage_core_semantics_preserve_unknown_zero_and_partial_buckets` 和 `cumulative_checkpoint_dedupes_resets_resume_and_late_terminal_batches` 验证同一调用稀疏补齐、包含子项的 total、reset、resume 与失败重试。覆盖 OpenCode V2 只补 reasoning 的输入，矛盾字段不影响其他 Run。MiniMax 的 error/aborted 有正消费可采，全零占位、user、未知 stopReason、缺 usage、负数及隐私 canary 必须排除。

| 归属 | 核对内容 |
| --- | --- |
| 原生 reader → buffer/checkpoint | JSONL 自然追加稀疏、补齐和重复事件。SQLite 排除历史，使用 32,768 行夹具验证物理后缀查询。`SQLITE_STMTSTATUS_RUN` 检查完整、缺字段、失败且有正消费的各千条调用均只查一次。首次可信采样后退出，无新信号的旧行更新保留已知量。 |
| 迁移与显示 | `usage_migration_preserves_totals_and_tolerates_absent_optional_storage` 核对 Migration 226 回滚、缺少可选存储、NULL 与零值。Renderer 与隔离 Electron 使用 Core 投影核验迟到刷新、状态和五主题。[用量样本与核查记录](../research/runtime-monitoring/runcard-token-total-audit-2026-11-15.md) |
| 批量读取 | `cargo test -p rovai-core --lib execution_usage_batch_keeps_requested_scope` 核对跨 Thread/旧 collection 拒绝、顺序、空范围、缺失与零、参数化查询。终态 batch 才有通知资格。 |

### 原生用量与上下文

按来源验证原生数值。parser、文件/SQLite cursor、持久 checkpoint、Renderer 和原生模型各自证明所经过的边界。必须区分缺失与零、整轮累计与单调用、Context 占用与窗口；子调用、历史重放和迟到旧绑定不得使当前轮重复计入。

| 来源 | 定向入口与证据 |
|---|---|
| 私有 DTO、JSONL、SQLite | `cargo test -p rovai-core --features extended-tests --lib native_usage::tests::`。原始数值字段的格式、最小文件/数据库夹具分别验证历史排除、偏移、半行与替换、冷热采样和同一调用去重。 |
| 聚合和持久化 | `cargo test -p rovai-core --features extended-tests --lib monitoring::tests::`。检查冻结模型、确认前后的归属、重开、迟到值与比例/数量独立。 |
| Claude、Pi 与模型映射 | 同一命令分别过滤 `root_call_usage_is_numeric_and_context_pairs_latest_call_with_its_model`、`numeric_context_rejects_content_and_stale_run_host_session_or_binding`、`grouped_acp_models`。覆盖根调用、比例分母缺失、原生 ID/epoch 和模型别名，排除私有正文。 |
| 读取与显示 | `pnpm test:execution-metrics-ui` 验证范围读取、可见性、稳定引用和迟到结果；[原生指标与打包 App 验收](testing-runtime.md#原生执行指标-runtime-验收)区分真实 CLI 与受控 ACP。 |

打包 App 的 `ROVAI_METRICS_VERIFY_WINDOW_REUSE=1` 检查同一 Session 跨两轮；`ROVAI_METRICS_MIN_LIVE_UPDATES=2` 要求至少两个不同的非终态更新。`ROVAI_METRICS_HELD_FINAL=1` 仅是受控 ACP，覆盖 used-only、下降与旧数值返回；`ROVAI_METRICS_VERIFY_VISIBILITY=1` 验证隐藏后重读。`ROVAI_INTERNAL_CONTEXT_ACCEPTANCE_TRACE=1` 只在隔离实例输出数字/身份/时间白名单。区分原生返回、Core 接收、提交、数据库读回及 Renderer 采样时刻。逐字段样本、失败对照与既有测试归属见[数值核验](../research/runtime-monitoring/native-context-ratio-verification-2026-10-01.md)、[原生边界](../research/runtime-monitoring/native-boundaries-verification-2026-10-01.md)及[原始测试记录](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/development/testing.md?plain=1#L1881-L1955)。

## 迁移与分支来源

[直接升级](../architecture/availability-first-runtime.md#migration-switch)覆盖首个 Desktop 发布版 0.0.1（schema 61、完成记录 106）及之后的已发布库。新库只写当前完成记录，旧库按已提交的位置继续。修改早期迁移时，用相应发布标签在隔离目录生成数据库，写入会话和消息后通过正式准入路径直接升级，重开并核对内容、完成记录和外键。

```bash
cargo test -p rovai-core --features extended-tests --lib database_admission::tests::
cargo test -p rovai-core --features extended-tests --lib authority_migration::tests::
cargo test -p rovai-core --features extended-tests --lib db::
```

- `database_admission` 用生产入口验证空目录初始化、重开和低于下限的库原样保留。`current_schema_contains_required_contract_objects` 核对唯一完成记录、读写约束和升级前后的结构。
- `authority_migration` 负责最低版本原位升级、单步失败回滚、进程中断后续跑和旧切换恢复。校验既有业务数据、主文件身份与已完成的步骤，并将升级结果与新库的表、索引、触发器和视图定义逐一对照。
- `db` 的模块测试负责支持范围内的变更，包括编号分支、历史记录稀疏、部分结构拒绝、冻结输入及外键。修改建库 SQL 时，用发布源码创建来源库，在独立临时目录升级和重开。对照表、索引、触发器、视图、初始值和用户记录，排除各库独立生成的 ID 与时间。

### 大样本专项验证

日常回归保留跨批次目录初始化、三种文件证据格式和多页执行记录。需要测量查询开销时，在仓库根目录执行对应命令。报告写到新临时目录，耗时仅供对照。

```bash
probe_dir="$(mktemp -d)"
ROVAI_DIRECTORY_PROBE_OUTPUT="$probe_dir/directory.json" cargo test -p rovai-core --features slow-tests --lib legacy_directory_stays_frozen_and_new_runs_use_live_activity
ROVAI_FILE_AUTHORITY_PROBE_OUTPUT="$probe_dir/files.json" cargo test -p rovai-core --features extended-tests --lib run_activity_file_uses_the_exact_evidence_and_mission_worktree
ROVAI_EXECUTION_WINDOW_PROBE=1 cargo test -p rovai-core --features slow-tests --lib execution_evidence_is_counted_in_snapshot_and_paged_by_agent_run -- --nocapture
```

三项分别使用 12 万条消息、768 条文件差异和 1 万条已结束命令。生成[安装包升级样本](../../scripts/smoke-storage-app-upgrade.mjs)时，`ROVAI_STORAGE_UPGRADE_FIXTURE` 也会启用完整文件差异数据。

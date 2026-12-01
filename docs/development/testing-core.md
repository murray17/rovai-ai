---
document_type: development-guide
authority: core-regression-routing
last_updated: 2026-12-01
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
重排和预算截断。两个场景分别替换原续做独立授权断言与按来源换会话的断言。
`continuation_checks_original_member_and_uses_ordinary_session` 继续覆盖成员和任务准入。
运行 `cargo test -p rovai-core --lib --features extended-tests continuation` 以及
`cargo test -p rovai-core --lib --features extended-tests message_mutations_regroup`。

## 公开输入与 Thread Fork

公共输入编辑标记复用 `message_mutations_regroup_ordinary_retries_and_preserve_frozen_inputs`、
`user_continuation_reuses_waiting_inputs_and_claims_in_message_order` 和
`active_inputs_preserve_initial_context_and_unsubmitted_sources` 的 Rust SQLite owners。
覆盖只改附件、普通重投、插话不带标记以及消息集合变化时提示的省略。
旧 v43 claim 物化及迁移 232 回滚扩展 `claimed_legacy_batch_keeps_its_format_after_context_upgrades`。
领取预算沿用 `runtime_payload_capacity_selects_the_full_context_fifo_prefix_and_defaults_to_256_kib`，
覆盖唯一已编辑消息留在下一批。

Thread Fork 的三个新 `camp_fork::tests` owners 分别拥有：公开快照／引用规范化和副本内来源、复制白名单、
撤回索引、reference 历史搜索、无 mention 索引时的冻结收件人历史 mentions 与后继普通发送；
特殊成员、仅撤回消息收件人不补历史成员、定时任务系统指令及内部事件可见性与源／锚点准入；
晚期回滚、并发幂等及双端删除后回执。普通创建、发送或网关测试不能证明专用批量复制路径及其跨表无副作用。
矩阵放入同一 owner，不重复建立独立 happy-path 测试；SQLite 是验证事务与 INSERT producer 边界的最低可行层。
全部属于 `extended-tests`，最小命令为 `cargo test -p rovai-core --features extended-tests --lib camp_fork::`；
默认 workspace 回归仍须通过。生产 Renderer 的请求恢复、访问序号由现有 Vitest owner 与
`node --test scripts/lib/thread-fork.test.mjs` 的独立 Electron `userData` fixture 验证；后者不启动 Core 或模型。

### 一对一排队

普通 Thread 的入队、加人发表及回滚由 `one_on_one_queue_publishes_fifo_and_upgrade_rolls_back_if_an_attachment_is_missing`
负责。扩展同一套临时 SQLite 与受管文件夹具，覆盖取消的队列项在 `thread.read`、搜索和事件流中不可见，
拒绝移除唯一队员、升级后不降级、原生绑定保留和升级后按序批量领取。较低层的用例无法覆盖这些命令事务、
读取投影、FIFO 领取和 Session 绑定间的关系。最低命令为 `cargo test -p rovai-core --lib one_on_one_queue_publishes_fifo`。

- `steer_fault_recovery_never_replays_ambiguous_input_or_updates_a_successor` 加入一对一明确未接收用例。插话经
  正常发送入口公开，原消息保留一份，原投递回到普通队列。使用 `--features extended-tests --lib`。
- `pending_input_migration_preserves_existing_camp_draft_and_reopens_idempotently` 验证普通旧库中的单成员 Thread
  升级后为多人形态，仍能正常公开发消息。复用旧库迁移夹具，使用 `--features extended-tests --lib`。
  迁移 238 对内部数据库的验证见[实施记录](../versions/v1.72/implementation-plan.md#一对一会话和内部构建清理)。
- `public_send_help_has_no_agent_supplied_camp_scope` 覆盖公开消息、任务和使命的写入命令拒绝跨 Thread 目标字段。
  使用 `--bin rovai`。`camp_open_preserves_business_state_without_reading_event_history` 验证群聊和一对一的
  首屏、翻页和定位均保留运行端模型信息。一对一的末条答复带运行摘要，以上读取均跳过执行明细。
  使用 `--features slow-tests --lib`。Carrier 的既有 CLI
  解析矩阵继续拥有执行详情的分组规则。

### 消息正文搜索与索引迁移

`db::tests::message_fts_retirement_is_atomic_and_keeps_message_data_across_reopens` 覆盖 Migration 229
的生产启动、已填充的 schema 178、回执齐全或缺失的 schema 176，以及重复启动。测试校验两个协调步骤的顺序，分别在 228、229 失败后从已提交的 schema 177、178 继续，核对 DDL 和回执回滚。回执齐全的升级还验证原有的 Migration 116 协调逻辑。独立 SQLite 夹具保留主线 228 的投递索引，并验证消息索引和触发器退出。
最小命令为 `cargo test -p rovai-core --features extended-tests --lib message_fts_retirement`。

继任搜索测试在原 `camp_history::slow_tests` 校验两批之外的旧消息、有界排序和完整性，并复用原有的
正文投影、提及、引用和撤回 owners。当前 reprojection 与 context index 测试保留正文回滚、引用和提及断言，
移除随旧表退出的 FTS 断言。定向命令为
`cargo test -p rovai-core --features slow-tests --lib camp_history::`、
`cargo test -p rovai-core --features slow-tests --lib context_index::` 和
`cargo test -p rovai-core --bin rovai camp_help_teaches_default_and_explicit_single_camp_targets`。
除 Migration 229 的重启 owner 外沿用现有测试函数。

运行 `cargo test -p rovai-core --features slow-tests --lib current_history_reads_live_state_without_id_guessing`。该测试固定 WAL 只读快照，通过正常发送入口提交新消息并比较旧快照与新查询的可见结果，再从编辑、删除入口验证搜索结果随正文变化。

## 续做可靠性回归

复用 `managed_process::tests::cancellation_reaps_captured_detached_children_after_parent_exit`，将既有 Linux
owner 扩展到 macOS，证明捕获后脱离进程组的子进程被回收、无关进程仍存活。Claude 既有初始化失败和
stdin 中断 owner 增加缺失会话、投递门禁取消；ACP 模型目录 owner 增加恢复成功后的配置 RPC 拒绝。
`delivery_queue::tests::continuation_checks_original_member_and_uses_ordinary_session` 增加可信失败终态和
binding/epoch/native turn 不匹配矩阵；既有 unknown、取消、Task 关联和整批范围断言保留。

新增 `runtime::tests::failed_session_replacement_retains_reference_without_reviving_old_binding` 拥有替代启动
失败后的持久引用恢复：修复前旧引用清空；须同时验证凭证不复活、旧 epoch/unknown 不准入和新会话不覆盖。
已有会话选择 owner 不拥有凭证轮换事务，故复用最小 claimed-run SQLite fixture，纯函数不足以证明该 seam。
新增 `antigravity::tests::stream_input_waits_for_exact_session_and_dispatch_authority` 拥有真实 pipe 的初始化／
输入边界；输出 parser owner 无法证明输入尚未发送，覆盖明确缺失、非缺失身份冲突、门禁取消、调用方 abort
和释放后原始字节。使用本地受控子进程，不访问模型或真实用户数据，属于扩展层。

macOS `killpg` 的已退出进程组修正扩展既有
`managed_process::tests::cancellation_reaps_captured_detached_children_after_parent_exit`，不新增独立 owner：
复用原真实后代 fixture，检查活跃树、根退出但 detached child 仍活跃、整树确认退出后的 `EPERM`，
以及其他错误和不完整捕获仍拒绝放行；无关进程存活断言保留。旧错误策略在确认整树退出的正向输入上失败。
最小命令为 `cargo test -p rovai-core --lib managed_process::tests::cancellation_reaps_captured_detached_children_after_parent_exit -- --exact`；
随后运行整个 `managed_process`、`antigravity::tests::` 和默认 workspace。未删除、禁用或放宽现有测试。

最小命令：`cargo test -p rovai-core --features extended-tests --lib` 后分别过滤以上 owner，以及
`managed_process::`、`claude::`、`antigravity::`、`acp::`、`planned_shutdown::`、`continuation_`。
真实模型、透明代理终止原生进程和隔离数据目录的验收单列于
[续做可靠性验收](../versions/v1.72/continuation-reliability-verification.md)，不以协议夹具替代真实结果。

## Run 思考反馈

`runtime_thinking::tests` 拥有两个纯状态 owner：分片短标题的有界解析与清除，以及 root/child/replay/旧 item
隔离。修复前仅有无文本 phase 推导，既有 owner 没有原生标题解析状态；因此新增最低成本单元测试，
不新增数据库夹具。最小命令为 `cargo test -p rovai-core --lib runtime_thinking::tests::`。

Claude/Pi 空思考块和 ACP 订阅协商扩展已有 Runtime owner（`--features extended-tests`）；标题不落库复用
`execution_text::slow_tests::text_blocks_preserve_interleaving_live_reads_and_shutdown_without_fragment_writes`
（`--features slow-tests`）。前端复用 `App.test.ts`、分页缓存和事件缓冲 owner；
`node --test scripts/lib/execution-state-transition.test.mjs` 验证真实浏览器布局、旧读取/旧 epoch 隔离与重连恢复。

显式真实模型验收：`node scripts/smoke-runtime-thinking.mjs codex-cli copilot-cli claude-code-cli pi`。
脚本使用独立 Core data-dir、Skill 文件目录与 Workspace，只保留 phase/标题长度和终态元数据。
Pi 默认未开启思考时可用 `ROVAI_THINKING_PI_MODEL` 指定该机器已配置的原生模型 ID，在隔离成员上设置
`thinking_level=high`；不修改全局配置。可选标题是否实际产生与原生 Runtime/模型有关，未观察到不能报告标题实测成功。

## Member CLI

复用 `team_tool::tests` 的真实 Run/数据库 fixture。新增扩展 owner
`member_profile_reads_and_patches_preserve_scope_atomicity_and_replay`：既有创建 owner 不拥有
全局 PATCH 的事务合并、版本、图文原子提交及输出路径边界；修复前这三个操作不存在。
创建后编辑与原创建者/跨 Thread 限制扩展既有
`confirmed_user_input_can_create_one_idempotent_member_but_agent_input_cannot`，不新增数据库 fixture。
图片矩阵扩展 `member_avatar::tests::imports_four_by_five_image_with_lightweight_crop_and_deterministic_identity`；
封闭输入和 null/空 PATCH 扩展既有 `member_studio` schema owner。
PATCH owner 同时覆盖相同图片的新请求无版本变化、源文件消失后的持久回放、同路径换图冲突，
以及已提交资产缺失时不得重建其 ID。Run tmp 轮换删除与图片重取扩展既有
`builtin_tool_runtime::tests::lease_rotates_fences_and_replays_exact_request`。
无 Lead 的名单与零写入扩展原 PATCH owner。CLI 的
`direct_flags_and_input_file_are_mutually_exclusive` 覆盖 create/update 直接参数与 JSON 文件保持原始
相对／绝对路径。原创建与 PATCH owner 覆盖认证 Run 的文件入口：冻结 execution root 与 Thread
workspace 不同、同名图片内容不同、失效 epoch／缺失 workspace 拒绝、缺失源仍能解析和回放、
绝对路径原样保留、symlink 仍由 importer 拒绝。附件 helper 的等价性扩展
`local_attachment_source::tests::resolver_returns_exact_stored_paths_for_files_and_directories`。
修复前 update 在 CLI cwd 解析、create 在 Core cwd 解析；沿用已有
数据库 fixture 验证冻结 Run 的权威，纯路径测试不能证明该 SQL 归属。

最小验证：先 `cargo test -p rovai-core --features extended-tests --lib member_ -- --list` 确认 owner 非零，
再执行同命令去掉 `-- --list`；租约 owner 使用
`cargo test -p rovai-core --features extended-tests --lib builtin_tool_runtime::tests::`，
同样先核对清单；默认 workspace 回归仍执行 `pnpm test:rust:pr`。

### GIF 队员头像

复用 `member_avatar::tests` 的 import/read、recrop、结构解析与资源限制 owner，增加 PNG 上传尾部
与受管严格校验、GIF 长宽图及缩放取整后贴边取景的保存/读取/再次裁剪、PNG 渠道封面及超限拒绝。
新增最低成本纯 codec owner `gif_crop_preserves_transparency_disposal_and_loop_semantics`：修复前透明
部分帧会留下残影、无循环扩展会变为无限循环；现有持久化 owner 只检查整帧颜色，不拥有部分帧
disposal 的逐像素状态转换，因此不用完整数据库或重复文件夹具验证此矩阵。最小命令为
`cargo test -p rovai-core --lib member_avatar::`。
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

`thread_runs::tests` 拥有新的输入/游标封闭边界与 Unicode 预览语义；现有 owner 没有执行游标或该截断约定，
故用两个纯函数测试覆盖空值、过滤绑定、状态和 200 码点边界。最小命令为 `cargo test -p rovai-core --lib thread_runs::tests::`。
`thread_runs::read_tests` 拥有公共 Run/动态队列/冻结输入的 SQL 读取 seam；用最小隔离 SQLite 表验证私有候选排除、
历史归属、计数不依赖可见性、缺失来源、逻辑状态、游标条目消失和无写入。纯函数不能证明 JOIN、聚合或事务读取，
现有 claim owner 也不拥有该查询；最小命令为 `cargo test -p rovai-core --features extended-tests --lib thread_runs::read_tests::`。
其中 `candidate_pages_bound_materialization_and_use_thread_indexes` 复用该夹具，独立拥有长历史查询的候选读取上限与索引访问：
5 万条目标 Run、5 万条其他 Thread Run 和 2,000 条 waiting Delivery 下，SQL 只返回本页加一条；
同时验证混合时间格式、纳秒与同刻身份排序、深页游标和完整聚合计数。修复前单页会物化全部 50,002 个候选，
原可见性测试的小数据集不能证明这个成本边界。执行计划断言只验证现有 Thread/turn/队列索引的访问，
不声称时间排序或完整等待计数是 O(limit)；不依赖耗时阈值，最小验证命令沿用该 read_tests owner。
消息 addressing、实时历史范围、Single Chat、Bootstrap 和 Skill 升级复用现有 owner，不另建等价 fixture。
历史 collection 结果沿用 `execution_evidence` 的既有持久化 owner，验证 inline/blob 原始字节、digest、receipt
与当前 CLI 的严格 Schema 分离；不放宽新结果合同。

## Thread Open 业务读取边界

`read_model::camp_open_slow_tests` 拥有 Open 的完整 SQLite 读取边界：authorizer 拒绝任何直接或间接
`event_log` 读取后，带附件、Task、Run、Delivery、Approval 和活动 Evidence 的投影仍须成功。历史事件
`camp_id = NULL`、`task_id` 非空是保留的兼容输入。固定业务状态下分别加入 5 万、50 万、500 万无关事件，
验证投影不变、watermark 前进和 SQL VM 步数不变；5 次读取只用于报告耗时分布，不断言易波动的毫秒阈值。

这两个 owner 分别约束禁止越界读取与无关历史规模隔离；原有分页/完整 Snapshot 测试没有 SQL 授权边界，
不能证明嵌套 hydration 不访问事件表，纯函数测试也无法覆盖该事务 seam。共享 `OwnedTestDatabase` fixture
并在退出时清理，不访问日常数据库。Run 对象按 ID 比较完整字段，分别保留 Open 的活动优先顺序与
完整 Snapshot 的原有排序。最小命令：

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

Web 长粘贴扩展既有 Host HTTP 与浏览器适配/恢复 owners；schema 161→162 的 DDL 失败回滚
无法由 HTTP 测试证明，新增一个复用 schema-only fixture 的迁移 owner。准入与最小命令见
[Web 长粘贴实施记录](../versions/v1.72/web-pasted-text-implementation.md#验证归属)。

通用环境配置扩展既有环境合并、启动设置事务、检测环境和 Renderer owner；仅 schema 160→161 的
新增表事务增加独立 owner，覆盖无 key 升级、失败回滚和旧凭据保留。准入理由、fixture 边界及最小命令见
[通用配置实施记录](../versions/v1.72/shared-environment-implementation.md#验证归属)。

退出提醒使用通知事务、Thread 确认与批量查询规模测试，验证已有 schema 160、手动停止退出候选及按 Thread 展示确认。
修复前失败输入、fixture 成本及最小命令见[中断注意力验收](../versions/v1.72/interruption-attention-validation.md#验证边界与-owner)。
已存在的单聊终态、retention 和 Portal owner 原地扩展，不新增等价覆盖。

Send 文件输入改动先运行 `cargo test -p rovai-core --bin rovai send_file_`，再运行
`pnpm test:send-input-file`。后者构建当前 CLI，以隔离临时目录和本地 IPC 夹具验证请求传递、
业务拒绝不降级、输入失败零 IPC、继承 stdin 不阻塞和 Unix FIFO/设备/权限拒绝；不启动 Core 或模型。
Core 的正文、寻址与发布合同继续由 `team_tool::tests` 拥有，真实 Session 行为单独验收。
该进程测试接入手动 `Full check` 的 `full` scope，由 `Rust full` job 准备 Node/pnpm 后显式执行一次。
`pnpm test`、`cargo test --workspace` 和自动 PR `CI / gate` 不包含它；这些入口通过不能替代该项结果。

外部 CLI 成员代发扩展既有 `user_automation_send_is_atomic_idempotent_and_never_persists_staging_draft`
和 `user_automation_rejection_is_replayable_without_message_run_or_draft_effects`。
原 SQLite fixture 继续拥有原子发布、幂等与拒绝零副作用，同时核对 User 审计与 agent 公共作者分离、
无 source Run、同 commandId 更换发送者仍返回首个结果，以及正式批处理 `RUN_INPUT` 投影的 agent 来源。
Main dispatcher 传递沿用既有 User Automation 测试；模型投影和持久化边界不能仅由参数 parser 证明。
最小命令为 `cargo test -p rovai-core --features slow-tests --lib user_automation_` 和
`pnpm exec vitest run apps/desktop/src/main/user-automation.test.ts`，再运行默认 workspace 回归。

缺省预算／Delivery 回执兼容继续扩展同一 Main owner，覆盖普通和成员发送各自的对象、null 与字段省略，
并保留非法输入零 Core 调用、重放字段和未知回执失败。旧 Run mock 由真实 Core 的消息／sequence／Delivery
shape 替代，不能仅用已过时的即时 Run 回执证明发送成功。CLI 现有 Trial admission owner
`automation_trial_keeps_peer_creation_and_requires_the_run_receipt` 同时保留 peer 创建准入与回执兼容拒绝，
Unix 子进程连接私有假 IPC，只允许 status，覆盖 wait/no-wait 与 Delivery/缺失能力，并核对空导出目录。
夹具保留受管标记，既有导出目录保证回归失败也不会进入真实 journal 写入；不启动 Core 或模型。
最小命令为 `cargo test -p rovai-core --bin rovai automation_trial_`。

### 模型消息 Mention

`camp_content::model_mention_tests` 拥有保存目标的顺序、去重与一次投影名称复用。此前只有正文渲染 owner，
无法发现正文之外的显式目标丢失或离队目标被过滤；使用三行 profile 的内存 SQLite，不创建完整 Core。
`context::slow_tests::claimed_legacy_batch_keeps_its_format_after_context_upgrades` 拥有已领取、未物化 Run 的升级恢复，
单纯 formatter 断言不能证明数据库新约束允许旧版本物化；复用既有 Run fixture，检查重试字节和摘要。
`db::message_mentions::tests` 拥有 schema 136 → 137 的 DDL 回滚和冻结证据保留；纯投影测试无法证明事务原子性。
其余作者、三种 read 模式、旧回执、封闭 Schema、输入大小和非 batch 字段扩展既有 owner，不删除或停用测试。

最小命令为 `cargo test -p rovai-core --lib model_mention_tests`、
`cargo test -p rovai-core --features slow-tests --lib claimed_legacy_batch_keeps_its_format_after_context_upgrades`、
`cargo test -p rovai-core --features extended-tests --lib db::message_mentions::`。

## 渠道入站附件

扩展 `channel::tests` 的既有附件准入与队列测试为飞书/钉钉矩阵，保留原有
ready、retry、failed、deleted、folder 和 20＋2/FIFO 输入，并新增跨 Provider 下载候选/完成拒绝断言。
修复前钉钉资源在 observe 被拒绝、tick 不返回附件、complete 只接受飞书 Host；这属于同一个持久队列到
ThreadMessage/Delivery 的 seam，继续使用现有隔离 SQLite/文件 fixture。钉钉多 Bot owner 同时验证文本和图文，
两个接收 Bot 使用不同 downloadCode 时仍冻结首观察 Bot 的 grant，绑定选择和下载完成后仅派发一次。
最小命令为 `cargo test -p rovai-core --features extended-tests --lib channel::tests::`。

Lark 入站资源下载扩展既有 `wrong_provider_hosts_are_rejected_by_every_lark_capable_handler` owner：
同一 provider 世界内验证观察、待下载任务、错误 Host 拒绝、正确 Host 完成与 Thread Source Ref。
Main 的飞书/Lark 参数化 owner 覆盖流式下载、临时文件清理、文件夹失败提示与各自完成请求路由。
这不增加独立 Rust fixture owner；真实 Lark 租户权限仍按版本验收记录单独验证。

Main 的现有 normalizer owner 覆盖官方 picture/richText/file/audio/video 字段；新增钉钉下载适配器测试拥有
Open API grant 兑换、独立 CDN 请求无 token、取消与丢失 grant 的 seam；共同字节限制和临时文件清理由既有
飞书下载测试继续覆盖。Host 既有 fixture 扩展文件成功、folder 明确失败和 receiving Bot 选择，不运行真实模型
或使用日常账号凭据。真实租户收发与权限验收仍须单独记录。

飞书/Lark 连接观测扩展既有 `member_bot_app_binding_is_immutable_across_legacy_disabled_reactivation`
与 `wrong_provider_hosts_are_rejected_by_every_lark_capable_handler`：原 SQLite binding fixture 覆盖填空、no-op、
显示名更新、身份冲突、版本 CAS 与 Owner/发布时间不变；原 Provider owner 覆盖交叉 Host 拒绝、双 Provider 的
Owner 空 digest、快照与观测判定一致、disabled 和绑定不符拒绝。无新增 Rust
测试函数或 fixture。SDK 异步错误由真实 ws 子进程覆盖，Host 状态/停止与 Renderer 由相关 Vitest 覆盖，不能
用纯函数代替 socket 生命周期。命令和证据见[实施记录](../versions/v1.72/feishu-ws-recovery.md)。

## 文件、平台与启动

### Linux Server ABI 与原生 OS

`node --test scripts/lib/linux-server-abi.test.mjs` 拥有 ELF 导入版本的解析和兼容拒绝矩阵；构建必须检查实际包内
所有 ELF。`scripts/smoke-linux-server.py` 拥有同归档、普通用户、无开发工具 PATH 的 Server OS seam，
不调用 Runtime。Ubuntu 两个原生 runner 与 Debian 12 独立 VM 运行同一包，发布草稿依赖这些 gate。
既有 `runtime_platform_admission::tests::registry_projects_the_complete_closed_matrix` 扩展 Linux 显式适配范围的 preview
和 Cursor 阻断行；DeepSeek Harness 的 Linux x64 独立资格也由同一矩阵 owner 绑定自己的 evidence digest，
不新增重复 Rust owner。最小 Rust 验证为 `cargo test -p rovai-core --lib runtime_platform_admission::tests::`。

### Web 文件资源开销与一致性

`rovai-web::resources::content::tests::candidate_analysis_bounds_paging_and_preserves_other_digest_checks` 拥有候选完整
分析、分页/定位的读取量与摘要次数、原始修改时间检查、UTF-8 跨块、长行及缩短/空文件的有效位置。
计数和读取中变化注入只在既有文件夹具中启用。新约定只放宽同候选分页/定位，等大小等修改时间改写
可以继续读取；新候选、完整正文和父 generation 的摘要验证保留。旧的分页摘要拒绝断言随该合同替换，
没有删除测试 owner 或其他负向/边界 case。最小命令为 `cargo test -p rovai-web resources::content::tests::`。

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
[Host Lifecycle v1](../contracts/host-lifecycle-v1.md)。Windows console 停止另做原生验收；该测试不调用模型，
不代替完整 Headless 执行、审批或平台安全验证。

涉及 `run_core()` ready 边界、可选初始化或功能重试时，运行：

```bash
pnpm test:core-startup
```

该入口构建真实 Core，在独立 data-dir/Skill 文件目录/MCP config/Runtime Files Root 中注入可选存储故障，验证
authority ready、业务 RPC 可达和同进程重试；另验证 mandatory recovery 失败为结构化拒绝而不是 crash 或 false ready。
不启动真实 Runtime 或调用模型。它拥有进程 seam，具体 cleanup/identity 规则仍由 Rust 单一 owner 测试；Rust fast CI
同时执行它。Windows bootstrap composition 由 `windows-bootstrap.test.ts` 拥有，native DACL/helper/identity 由
Windows x64 job 验证。改动还涉及完整桌面挂载和恢复时，在遵守[本地工作流](local-workflow.md)后运行隔离
`pnpm accept:bootstrap-shell-ui`，不能用 macOS 打包结果代替 Windows 原生验收。

### Weekly 无时间上限

`automation::tests::owner_time_limit_is_frozen_per_occurrence_and_unbounded_runs_still_recover` 拥有 Owner 配置、
冻结 occurrence、Core 时间到期与重启收口的跨模块持久化边界。修复前显式空时限无法配置且执行会被一小时
截止；既有普通 Automation owner 没有时间策略切换。两个策略共享同一个隔离数据库，以显式未来时间验证，
不启动 Runtime、不等待真实时长。最小命令：`cargo test -p rovai-core --lib owner_time_limit_is_frozen_per_occurrence`。
其余输入矩阵扩展现有 execution_budget、Qualification 和 Host owner；不建立平行数据库 fixture。


`db::tests::automation_time_limit_migration_preserves_definitions_and_rolls_back_with_its_receipt` 使用现有快速 schema
夹具构造真实 schema 104 来源，验证新列与 receipt 同事务回滚、定义版本/Prompt/计划不变以及默认一小时。
该边界需要 SQLite DDL 与准入记录，纯函数或无关历史迁移不能覆盖。最小命令：
`cargo test -p rovai-core --features extended-tests --lib automation_time_limit_migration`；原有来源矩阵继续保留全部旧输入。


既有 `team_tool::tests::public_send_atomically_persists_one_message_and_canonical_deliveries` 扩展为有限/无限
两种时间策略矩阵，保留全部原断言；证明 NULL 截止时间仍可登记、派发 A2A 并幂等重放，而不是只检查计时常量。


### 原路径 Agent 附件

迁移使用 `cargo test -p rovai-core --features extended-tests --lib attachment_path_schema_and_receipt` 验证 schema、业务来源、收据和 DDL 同事务提交或回滚。发送使用 `cargo test -p rovai-core --features extended-tests --lib attachment_send_keeps_source_path` 及 `cargo test -p rovai-core --bin rovai` 验证当前路径、无托管复制和正式命令入口。Host/Web 用 `node --test scripts/lib/host-web-html.test.mjs scripts/lib/host-web.test.mjs`。旧 CLI staging 和重试快照的测试已随生产路径退役；完整旧测试名与依据见[当时的退役记录](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/development/testing.md#L1802-L1827)。

## 会话 Task 开关

默认关闭，使用现有 SQLite task、设置、续做与迁移夹具。验证开关不改变既有 Task 历史，关闭时禁止后续任务操作与任务注入，普通发送继续；开启后保留正确的读写边界。既有输入与已接受事实不随开关改写。CLI 验证禁用命令的错误与 Task 输入范围，并保持其他命令可用。

```bash
cargo test -p rovai-core --lib --features slow-tests,extended-tests task
cargo test -p rovai-core --lib --features slow-tests,extended-tests continuation_checks_original_member_and_uses_ordinary_session
cargo test -p rovai-core --bin rovai
```

`pnpm test:send-input-file` 单独验证正文文件输入、lease 投影缺失/损坏和版本不兼容、关闭时拒绝及帮助零 IPC；开关、历史版本与 UI 验收的范围见[Task 实施记录](../versions/v1.72/task-capability-implementation.md)。

## Run 用量与读取

RunCard Token 总量扩展现有 `usage_core_semantics_preserve_unknown_zero_and_partial_buckets`、
`cumulative_checkpoint_dedupes_resets_resume_and_late_terminal_batches`、分区与 parser/native reader owners，
覆盖外部验收样本、同调用补齐、total 覆盖子集、reset/resume 和失败重试。
复核继续扩展同一 checkpoint owner，验证 OpenCode V2 缺 reasoning、reasoning 单独补齐、稀疏重放及矛盾补充字段不阻断其他 Run；
累计父/子字段分批覆盖 Input/cache、Output/reasoning 和 full total。既有 JSONL cursor 与 SQLite metadata owners
从真实 reader 入口送入 buffer/checkpoint：JSONL 验证自然追加的非空稀疏→补齐→重复；SQLite 验证首次可信数值采集后退出、
历史更新栅栏及 32,768 行历史下的物理后缀查询。
SQLite 同一 owner 使用生产 Statement 的 `SQLITE_STMTSTATUS_RUN` 验证完整、缺字段、失败正消费三组各 1,000 条调用均只查询一次，
保留逐次采样预算与等待首次可采集结果，已采行无信号迟到更新不再查询且保留已知量。原“两次补读”的期望随该策略撤除，
由首次采集即退出和自然事件补齐的对照接替；不以输出去重或 wall-clock 代替查询计数。
MiniMax 原 error/aborted 一刀切拒绝的 case 随该准入退出，原 owner 内以正消费保留和全零占位拒绝的对照接替；
user、未知 stopReason、缺 usage、负数与隐私 canary 仍保留。
Migration 226 的 DDL/回执回滚和旧值/null/zero 保留复用 `async_usage_migration_preserves_checkpoints_and_rolls_back_with_receipt`，
低层纯函数不能证明 SQLite 原子性；原 194 升级断言保留。Renderer owner 直接消费 Core 投影，隔离 Electron owner
验证所有状态、零/未知、迟到刷新和五主题。命令与实际边界见[核查记录](../research/runtime-monitoring/runcard-token-total-audit-2026-11-15.md)。

批量 SQL 新增 `monitoring::tests::execution_usage_batch_keeps_requested_scope_collection_and_sparse_fields`：
该读接口此前没有独立 SQL owner；原有 Context 写入与 Usage 累计测试不拥有请求范围或 collection 过滤。
一次内存 SQLite 最小表验证跨 Thread／旧 collection 拒绝、指定顺序、空范围、缺失与零、参数化查询及
终态 batch 通知资格（活动／missing／空范围不命中）；
不建立完整 Database、迁移或 Runtime fixture。原实现逐 Run 查询的数值结果一致，新增失败语义是批量读取
改变范围或稀疏语义。最小命令为 `cargo test -p rovai-core --lib execution_usage_batch_keeps_requested_scope`。

### 原生用量与上下文

按来源验证原生数值。parser、文件/SQLite cursor、持久 checkpoint、Renderer 和原生模型各自证明所经过的边界。必须区分缺失与零、整轮累计与单调用、Context 占用与窗口；子调用、历史重放和迟到旧绑定不得使当前轮重复计入。

| 来源 | 定向入口与证据 |
|---|---|
| 私有 DTO、JSONL、SQLite | `cargo test -p rovai-core --features extended-tests --lib native_usage::tests::`。原始数值字段的格式、最小文件/数据库夹具分别验证历史排除、偏移、半行与替换、冷热采样和同一调用去重。 |
| 聚合和持久化 | `cargo test -p rovai-core --features extended-tests --lib monitoring::tests::`。检查冻结模型、确认前后的归属、重开、迟到值与比例/数量独立。 |
| Claude、Pi 与模型映射 | 同一命令分别过滤 `root_call_usage_is_numeric_and_context_pairs_latest_call_with_its_model`、`numeric_context_rejects_content_and_stale_run_host_session_or_binding`、`grouped_acp_models`。覆盖根调用、比例分母缺失、原生 ID/epoch 和模型别名，排除私有正文。 |
| 升级 | 同一命令过滤 `thread_upgrade_preserves_existing_tables_and_rolls_back_on_receipt_failure`，在 SQLite 验证已支持来源的收据、回滚、冻结 Context 与重开。 |
| 读取与显示 | `pnpm test:execution-metrics-ui` 验证范围读取、可见性、稳定引用和迟到结果；[原生指标与打包 App 验收](testing-runtime.md#原生执行指标-runtime-验收)区分真实 CLI 与受控 ACP。 |

打包 App 的 `ROVAI_METRICS_VERIFY_WINDOW_REUSE=1` 检查同一 Session 跨两轮；`ROVAI_METRICS_MIN_LIVE_UPDATES=2` 要求至少两个不同的非终态更新。`ROVAI_METRICS_HELD_FINAL=1` 仅是受控 ACP，覆盖 used-only、下降与旧数值返回；`ROVAI_METRICS_VERIFY_VISIBILITY=1` 验证隐藏后重读。`ROVAI_INTERNAL_CONTEXT_ACCEPTANCE_TRACE=1` 只在隔离实例输出数字/身份/时间白名单。区分原生返回、Core 接收、提交、数据库读回及 Renderer 采样时刻。逐字段样本、失败对照与既有测试归属见[数值核验](../research/runtime-monitoring/native-context-ratio-verification-2026-10-01.md)、[原生边界](../research/runtime-monitoring/native-boundaries-verification-2026-10-01.md)及[原始测试记录](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/development/testing.md#L1881-L1955)。

## 迁移与分支来源

用 `cargo test -p rovai-core --features extended-tests --lib migration` 和同一入口的 `db::`、`continuation_` 筛选器核对同号收据的不同数据库结构。验证旧业务数据、冻结输入、FK 恢复、缺失和部分结构拒绝、收据/DDL 回滚，成功后重开。来源包括 catalog、Mission 描述、Mention、Thread anchors 与内部续做请求；进程恢复、权限、文件观察仍由对应 Adapter/ManagedProcess 测试覆盖。历史来源矩阵、独立失败原因和当时的定向用例见[两种 catalog 来源](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/development/testing.md#L776-L785)与[Thread、Mention 和续做合流](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/development/testing.md#L935-L972)。

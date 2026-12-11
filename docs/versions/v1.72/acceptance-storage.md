---
document_type: implementation-record
version: v1.72
authority: implementation-evidence
---

# v1.72 存储、上下文与运行指标验收记录

各节中的协议版本、结果与限制均对应当次构建。本版范围及其他主题见[实施与验收](implementation-plan.md)。

| 专项 | 证据 |
| --- | --- |
| 存储与启动 | [数据库启动](database-startup-simplification.md)、[历史进程恢复](startup-recovery-simplification.md)、[可选历史维护](optional-startup-availability.md)、[移除 heartbeat](heartbeat-removal-verification.md) |
| 用量与评测 | [SQLite 用量增量读取](native-sqlite-usage-incremental.md)、[评测指标](evaluation-metric-coverage.md)、[RunCard Token 实测](../../research/runtime-monitoring/runcard-token-total-audit-2026-11-15.md)、[上下文边界与恢复](../../research/runtime-monitoring/native-boundaries-verification-2026-10-01.md) |
| 模型输入 | [模型领取预算](model-context-change-bootstrap-claim-budget.md)、[成员路由](model-context-change-member-routing.md)、[消息发送者](model-context-change-message-senders.md)、[记忆开关](model-context-change-memory-capability.md)、[输入快照](model-context-change-input-snapshot-simplification.md)、[原生后台限制](model-context-change-native-background-policy.md)、[原生 Skills](model-context-change-native-skills-availability.md) |

## 日报运行范围与当前交接

生产 schema 的既有慢测试覆盖普通批次运行、直接绑定的自动化会话、经历史轮次绑定的自动化运行、消息元数据列的读取权限，以及实际入选数与总体的核对。日报测试向同一日期依次提交有差额、总和不符及计数完整的输入，确认前两次统计不可用，第三次另存可用结果。[Core 导出与测试](../../../crates/rovai-core/src/execution_trace.rs) · [日报回归](../../../packages/evaluation/src/daily.test.ts) · [指标定义](../../contracts/execution-evaluation-v17.md)

## 评测指标采集修复（2026-10-30）

独立 worktree 修复 Regression 静态 Runtime 准入、当前 lifecycle 命令证据关联及全指标采集汇总。
三轮完整真实 LLM 评测后，质量 112/112、协作 17/17 采齐，未知为 0；最终质量 95.8333，
DEMO-105 未交付报告、DEMO-106 声明佐证不足的扣分保留。采集验收完成，Gate 仍如实记录验收失败。
实现、冻结身份、旧失败、Rust 测试归属与验证边界见[实施记录](evaluation-metric-coverage.md)，
当前合同为 [Execution Evaluation v16](../../contracts/execution-evaluation-v16.md)。
本次不修改题目、评分权重、产品模型上下文或生产数据库 schema。

## 数据库启动减重（2026-10-29）

数据库启动改为复用同一读写连接，[旧 macOS 来源标记重准入](#macos-来源标记启动修复2026-10-28)已退役。各项保护的现行归属见[数据库启动实施记录](database-startup-simplification.md#阻断条件与数据保护归属)。
当前合同为 [Desktop Runtime Availability v3](../../contracts/desktop-runtime-availability-v3.md#数据库启动与有界重试)，
不新增 Migration、不改业务格式。日常宿主保护与原有会话保留是交付边界。

## macOS 来源标记启动修复（2026-10-28）

本节保留旧方案的复现与验收。现行启动流程见[数据库启动减重](#数据库启动减重2026-10-29)。

- 分支 `rovai/macos-wal-provenance`，基线 `c4dedf32683179070ee90e72eb1e6a1161c8228f`。
  工作使用独立 worktree；所有复现均为合成 SQLite、独立 Skills/MCP 与 Runtime Files Root，不复制日常会话数据。
- 0.5.1 与 0.5.2 tag 的 admission/migration 校验没有差异。原规则只观察 main 的 provenance，漏掉 WAL/journal；
  current authority 的 READ_WRITE open 也没有迁移路径已有的来源标记重新准入。
- 在已有合成数据库保留 32,992 字节已提交 WAL，安装版 0.5.2 首次打开返回 `identity_changed`。
  WAL 的对象、长度、mtime 未变，`com.apple.provenance` 从无到有、ctime 改变；数据完整性检查通过。
  这属于 macOS 文件元数据兼容问题，不能归因于数据库损坏或本轮 schema migration。
- 修复扩展同一 artifact 判定到 main/WAL/journal，existing open 在写入前消费旧证明、完整重新准入一次并严格
  复核新票据。未知标记、权限/属主/mtime/长度/对象变化、另一 authority 出现及真实写入仍拒绝。
  Windows 的 last-write/size 比较不变；没有把本机 macOS 结果当成 Windows 真机验收。
- 沿用 `read_probe_tolerates_only_a_new_empty_wal_not_authority_changes` 扩展 artifact 与拒绝条件矩阵；
  修复前 WAL case 明确失败。沿用 `confirmed_absence_initializes_and_reopens_a_current_authority`，
  复用原 SQLite fixture 验证只读探测重新准入、读写打开重新准入、真实写入仍拒绝、业务行与生产连接配置保留。
  新增 Rust 测试函数为零。最小命令为 `cargo test -p rovai-core --lib database_admission::tests::`，12 项通过。
- 原生进程复验将安装版 Host 的来源标记复制到临时修复版 Host，使 macOS 在同一合成场景实际添加数据库标记。
  main 与非空 WAL 均出现来源标记，二者对象、长度与 mtime 未变，修复版首次即 `ready`、无需手动 Retry；
  关闭后只读验证业务行仍为 `preserved`、SQLite `quick_check` 为 `ok`。未带来源标记的调试 Host 也能启动，
  但那条未触发系统标记的路径不作为本回归的充分证据。
- 既有迁移来源标记回归通过（`cargo test -p rovai-core --features extended-tests --lib
  authority_migration::tests::macos_provenance_added_after_ticket_is_readmitted_without_losing_business_data -- --exact`）。
  默认 `cargo test --workspace` 的 Core 为 434 passed / 1 failed / 1 ignored；唯一失败为既有
  `successful_leader_with_stdio_holding_descendant_finishes_bounded` 的 500ms stdout cleanup 超时。
  未修改 main 与修复分支的同一 owner 各做三次交替对照，均为一次相同超时、两次通过，证实既有时序不稳定；
  保留失败记录，不改写或跳过该 owner，也不将整套回归记为全绿。随后单独补完 CLI 31、Host 4、Web 11 项，全部通过。
- `cargo check --workspace`、`cargo fmt --all --check`、`git diff --check`、`pnpm docs:test`、
  `pnpm docs:check` 和以本节基线为 `DOCS_BASE_REF` 的 `pnpm docs:check:ci` 通过。
  安装与正式发行是独立交付边界，以上结果不代表已经发布修复版或完成 Windows 真机验收。

## Charter 与 Memory 入口精简（2026-10-12）

User 消息 `ed8ae499-ebbe-44ae-a6ba-e0b588e04912` 已确认
[R2 文案及兼容边界](model-context-change-charter-memory-concision.md)并授权 PR 合入 main。
分支 `rovai/charter-concision-r2` 从 `bab6034df3459269a4a15628dc436d660716f1ac` 创建，
先合入此前尚未进入 main 的 Codex 专属提示删除，再实施共享精简。
本次只替换固定文案、维护 revision 与既有测试；共享兼容摘要不变，无数据库或动态 Context 变化。

实施已完成。生产文案与确认 R2 逐字一致；复用既有 Charter／Bootstrap／Single Chat／Binding／Codex
Adapter owner，定向 29 项通过，未新增、删除或禁用独立 Rust 测试。
`pnpm test:rust:pr` 465 项通过、1 项既有 ignored；文档 10 项测试、普通及基于上述 base 的
diff-aware 文档门禁、Rust 格式和 diff 检查通过。未运行真实模型行为评测，
不把字符缩减或确定性测试表述为模型行为改善。

## 2026-10-02 安装前的双分支迁移收口

合入 main `91b315e9` 时，本机日常库仍是指标预览的 schema 128 / Migration 178。
保留指标分支 178/179 和 Thread 收口 180，User 投影、队员回执顺延为 181/182，当前 schema 132。
main 已部署的 schema 128/129/130 按完整表、约束与连续收据组合识别；补建空指标投影并原子追加缺失收据，
不修改既有收据时间、业务行或冻结输入证据。未知、缺损或混杂布局拒绝升级。

测试继续扩展 `db::thread_names` 的既有双分支收口 owner，增加 main 129/130、收据失败回滚、损坏结构拒绝、
原队员创建回执与偏好保留、重新打开幂等性；没有新增独立 Rust 测试函数。
已安装指标 schema 128 的旧数量与 null 比例仍由 `session_context_migration` owner 验证。
最小命令为 `cargo test -p rovai-core --features extended-tests --lib db::`；
打包验收使用按日常只读 DDL 构造的空 schema 128 fixture，不复制日常业务行或凭据。

## 2026-10-02 指标原生格式兼容与补采

用户明确要求指标采集不以 CLI 精确版本或指标专用最小版本阻断；Grok 等产品最低准入继续生效。
实现改为原生格式、根 Session、workspace、模型和字段语义校验。CodeBuddy、Kiro、TRAE、Antigravity
新增来源，OpenCode 补失败占位记录过滤。两轮同 Session 冷恢复及独立 raw fixture 见
[原生格式兼容验收](../../research/runtime-monitoring/native-format-compatibility-2026-10-02.md)。

当前合同为 [Runtime Usage Monitoring v8](../../contracts/runtime-usage-monitoring-v8.md) 和
[Runtime Execution Metrics v5](../../contracts/runtime-execution-metrics-v5.md)；不新增迁移、输出测速、
模型提示或 Renderer 布局。未验证字段保持未知，CLI 实测版本和版本准入明确分开。
默认 Rust gate 与生产 Renderer 500 Run 回放通过；真实逐 Runtime 同调用打包 App、正缓存写、
未提供窗口和其他来源的 Context 仍按验收记录保留边界。

## 2026-10-03 缺失字段修正

补接 DSH 原生 totalTokens 与 ZCode 原生 Session snapshot 的 contextUsage；不添加版本门槛、
历史上下文、测速或 UI 布局。修正先前 null/null 一致被当作完整采集通过的结论。
真实打包 App 已复跑和核对：DSH 93.6k，ZCode 18.8k / 200k、9.4%；整体仍有缺口，
见[逐字段证据与未决项](../../research/runtime-monitoring/missing-fields-verification-2026-10-03.md)。

## 2026-10-03 五类原生来源补查

补接 Antigravity 原生 SQLite 同调用数值、Qoder 明确配置窗口与原生输入的配对、TRAE 原生校准占用，
以及 Kiro 精确 Session 的模型窗口。CodeBuddy 当前自定义模型窗口、Kiro 精确 used/Run token
在已查来源中仍缺失，不从比例反推或借用其他模型容量。Kiro 卡头与气泡的比例统一为一位小数。
[Usage v8](../../contracts/runtime-usage-monitoring-v8.md) 与
[Execution Metrics v5](../../contracts/runtime-execution-metrics-v5.md)拥有新增来源；schema 不变。

Rust 测试准入、原始字段与实际 App 证据见[本轮来源验收](../../research/runtime-monitoring/native-source-completion-2026-10-03.md)。
新增唯一 extended SQLite owner，TRAE 保留原进程边界 owner 并增补目录读取，其他扩展既有 owner。
本切片为已有指标的局部来源补齐，不新增 Version Decision，不改变模型上下文、运行配置或发布 Skill。

## Usage 分批刷盘一致性收口（2026-10-03）

按 [Usage v8](../../contracts/runtime-usage-monitoring-v8.md) 在入缓冲时逐调用归一化，保留累计帧序、
单调用去重与缓存请求计数。summary 的已有质量字段承接 Input/Output 部分状态；
[Execution Metrics v5](../../contracts/runtime-execution-metrics-v5.md) 把完整性送入现有总量入口守卫。
本次无数据库迁移、正文或历史回填；合成回放证明刷盘分区不影响数值及完整性，不扩大 Runtime 原生支持结论。
证据与测试归属见[分批刷盘验收](../../research/runtime-monitoring/flush-partition-verification-2026-10-03.md)。

## Claude 运行中 Context 修复（2026-10-03）

按 [Execution Metrics v6](../../contracts/runtime-execution-metrics-v6.md) 提前发出最近根模型调用 used，
窗口在匹配原生 result 到达后补齐；不新增迁移、公共字段、轮询、测速或模型上下文文本。
这是既有数值采集路径的可逆修复，无新增 Version Decision 准入事项。
真实故障和逐 Runtime 时机审计见[本轮记录](../../research/runtime-monitoring/live-context-verification-2026-10-03.md)。
既有 Rust stream/持久化 owner 扩展用例，App 验收新增可选的运行中 used-only 数值与气泡一致性门槛。

本地验证：Claude 33 项、monitoring 13 项、ACP 输入确认 owner 与默认 Rust workspace 450 项通过；
隔离打包 App 的 Claude 2.1.280 真实多工具 Run 成功，运行中 used-only 六次更新，终态窗口和四项用量
与 Renderer 一致。脚本当前版本/Thread 命名适配、原生脱敏数字、真实验收范围与尚未解决的 ACP/ZCode
时机限制均写入上述记录；不将代码审计扩大为全部 Runtime 的动态验收。

## 2026-10-08 移除 Core legacy heartbeat

用户授权范围为完整迁移消费者并删除全局 500ms 循环，保持既有事务、执行、恢复和渠道重试语义。
替代入口、保留计时器、测试 owner 和实际结果统一记录在[验收记录](heartbeat-removal-verification.md)。
普通 batch Scheduler 的 claim owner 与 30 秒恢复入口继续保留；没有新增通用 Job 表、事件总线或持久状态机。

## 内部实现减重（2026-10-12）

基线为 `07ca89ec5f9dea8c27bf15602bc076c7cf200f73`。
已合入最新主线 `d41778bfcc71d0223e70cbbdd442c3e500eb3559`，保留同 CLI 类型原生恢复的行为。

该次验证：Migration 196/schema 146；当前 DB 结构准入；Context 使用最终输入并停止重复证明材料写入；
Transport/CLI 38、IPC 3、Envelope 2 删除工具结果与目录摘要；Domain Command 以 ID 和归属返回首次结果。
Usage summary 在现有后台 worker 收尾；原生输入、授权、租约、消息与结果查询保持。

测试 owner：Context 的实际输入/重启/预算、Domain Command 的结果/回滚/归属、DB 的迁移/准入、
工具协议及调用方 Node 测试。摘要自证和生成版本组合专属断言随生产路径退役；对应实际结果和历史恢复
由原 owner 保留。没有使用日常 App 或日常数据库验收。

新增 `db::simplification::tests::upgrade_preserves_legacy_results_and_blob_bytes_and_rolls_back_atomically`
拥有 schema 145→146 的 DDL/事务边界：旧 NOT NULL 与命令 CHECK 在取消摘要后会拒绝新写入；测试保留
真实旧结果和 Blob，注入迁移记录失败，验证整次回滚、再次升级与重开。既有迁移 owner 属于不同来源步骤，
纯函数不能证明 DDL 和业务行原子性，因此建立一个 `extended-tests` owner。

随生产合同退出删除五个独立测试：工具 `receipt_is_stable_and_covers_the_outcome`、
`receipt_v1_keeps_the_existing_canonical_digest_goldens`、`catalog_digest_changes_with_agent_facing_send_teaching`，
命令 `execution_epoch_fences_processing_without_changing_command_semantics` 的请求摘要不变性，以及
Context `dispatch_admission_accepts_current_and_frozen_predecessor_contracts` 的证据版本组合门禁。
工具字段/错误/输出由原 Envelope 与 CLI projection owner 继续覆盖；命令结果、epoch 处理、只读查询和
事务回滚仍由原 Command/Runtime owner 负责；历史输入与原生恢复仍由原 Context owner 验证。
同 ID 内容变化改为返回首次结果，跨 actor/Camp/来源 Run 仍拒绝；私有草稿和上传直接记录已有编辑器 ID，
保持编辑器隔离。旧记录没有单独编辑器 ID，继续按原有 actor/Camp 查询，不重建指纹。
最低定向命令为 `cargo test -p rovai-core --all-features --lib -- <owner filters>`；默认 PR 与进程 IPC 另验。

本机 macOS 验证结果：

- `pnpm test:rust:pr`：460 项通过、1 项既有人工测试忽略。
- `pnpm test`：Vitest 242 文件 / 2645 项通过；Node 339 项通过、2 项平台跳过。
- `cargo check --workspace`、`pnpm typecheck`、`pnpm build:desktop`（含 Web）、`pnpm test:send-input-file` 通过。
- Context、Usage、数据库准入/升级、Web reconcile 的 71 项定向回归通过；旧迁移、私有编辑器、
  同 ID 结果查询、停止/继续和原生恢复等补充失败场景修正后分别复跑通过。
- `cargo test --workspace --all-features` 首轮：1329 通过、25 失败、8 忽略。该轮暴露的 22 项失败
  已修正或独立复跑通过；包括退出的摘要断言、降级迁移夹具，以及主线同 CLI 恢复后的旧期望。
  未重复执行整套慢测，不把定向通过描述为全量通过。
- 剩余 3 项 `read_model::camp_open_slow_tests`（业务状态、分页标题、与历史规模无关）均报
  `event_log.entity_type access denied`。在干净的上述 main 上执行
  `cargo test -p rovai-core --features slow-tests --lib read_model::camp_open_slow_tests::`，
  同样 2 通过 / 3 失败；本次不修改无关的 CampOpen 投影，也不删除或忽略这些测试。
- 相对上述主线的 `pnpm docs:check:ci`、文档测试和格式检查通过。

状态：实现完成，保留当前 worktree 供 PR 评审。验证仅使用隔离数据库和合成 CLI，未调用真实模型、
安装或重启日常 App。

### MCP 同 Run 重复准备与诊断读取

以 PR #720 的 `94b62c6b` 为修复基线，扩展既有 Context MCP owner，使用正式 Manifest writer
生成 NULL 摘要后再次准备同一个 Run，实测复现 `mcp_exposure_digest` 的 NULL/String 类型错误。
MCP 恢复现在只读取保留的 exposure JSON 和私有配置文件，移除冻结摘要比较及无人消费的
exposure digest 计算；保留文件权限、Run/Adapter 归属、原生同名选择和进程复用所需文件标记。

同一夹具继续经过数据库关闭/重开、同 epoch 准备、新 epoch 重派发，检查原配置与文件字节；
没有新增独立 Rust 测试或平行夹具。该 owner 更名为
`context::slow_tests::context_manifest_recovers_redacted_frozen_mcp_exposure_without_digests`，
保留原有凭据不入 SQLite 的断言。顺沿读取方还复现了 Run 诊断对 `rendered_payload_digest` 的
同类错误；退役字段现按已有 Option 类型返回 NULL，同一完整快照夹具覆盖诊断读取。

最小命令：`cargo test -p rovai-core --features slow-tests --lib -- context_manifest_recovers_redacted_frozen_mcp_exposure_without_digests mcp_projection::tests:: agent_run_diagnostic_projects_only_safe_frozen_and_public_facts`。
结果：上述 10 项全部通过；`cargo check --workspace`、格式检查、相对 `d41778bf` 的通用文档门禁通过。
本轮未重复无关的完整慢测，前述 3 项 main 已有 CampOpen 失败的结论不变。

## 执行记录存储精简：组合预览与删除回收（2026-10-14）

基线 main `a72d58840` 已包含 #743；Pi 入站预算保持 64 MiB。
本项对应 [Execution Record Storage v1](../../contracts/execution-record-storage-v1.md)。

- 新操作格式 2 只保留输入／结果，组合预览读取时生成；分页预选 ID 后才组合，薄索引只读取小字段。
  后台 ZCode 身份与完成判断、Trace 和文件授权读取同时衔接。旧格式 1 继续原路径收尾。
- migration 200 / schema 150 只增加标记与触发器、扩展 Blob 元数据 GC owner；不转换历史正文或 Blob。
  删除聚合在原业务事务中登记实际解除的引用；公共 GC 检查补齐无外键 Action 结果，沿用原回收与恢复。
- 扩展既有 lifecycle owner：升级 receipt 失败回滚、旧字节及 Blob 引用保持、重新打开、新旧分页、128 次
  进度归并、UTF-8 预算／短结果替换／状态更新；普通输出后缀在 SQL、event_log、活动 diff 及 Blob 中均不存在。
  扩展同一夹具验证正常删除的回滚、宽限期、最后引用释放、共享与无外键引用保护。
- 工作区 Rust：471 通过，1 项人工 Runtime smoke 跳过。定向 Evidence 17、文件授权 10、回收 3、删除 3、
  Trace 2 均通过；另运行当前 schema／准入矩阵、v168 升级 owner 和 10,000 条操作折叠／组分页 owner。
  准入测试中旧的 196/197 receipt 与 v33 trigger 期望同步到实际当前版本，不减少拒绝条件。
- 合成混合夹具中 6 条新操作：原本需重复保存的组合预览为 10,128 UTF-8 字节，现在固定标记合计 12 字节，
  少写 10,116 字节（此项 99.88%）。独立输入、结果和必要的长内容 Blob 保留；这不是整个数据库降幅。
  10,000 条既有夹具的单次折叠页为 1,621 字节；本次并行测试下读取 468 ms、载体夹具 527 ms，仅作功能
  回归记录，正式同环境性能／物理占用比较由第三项独立验收。未运行日常 App、历史清理或迁移。

交付对齐：main 随后合入 #748／#749（`3d4db22df`）。保留消息发送者投影和 migration 199，
本项改用 migration 200 / schema 150；升级夹具按顺序回退／推进，不重写日常实例。

## 执行记录存储精简：实时会话目录（2026-10-14）

基于组合预览 PR #750，独立于活动存储整合。对应 [Camp History v14](../../contracts/camp-history-v14.md)。

- migration 201 / schema 151 为 ContextManifest 增加创建后固定的目录模式标记，旧行默认冻结模式；
  两条新 Run 物化路径仅捕获原消息正文边界，不复制会话目录。数据库触发器拒绝为实时模式添加快照。
- 实时目录复用公开消息发布／撤回／删除规则，按可见消息发送时间排序；无消息回退创建时间，稳定 ID 破同时间。
  当前名称、改名和新消息即时生效；消息正文读取仍执行原边界，不借目录开放正文。
- 扩展既有冻结目录测试，覆盖旧快照、升级失败回滚／重新打开、旧会话后续 Run 零新增、模式固定、
  改名／消息／撤回／删除、updated_at 无效和同时间排序。另运行现有历史 7 项及 5 项上下文边界 owner。
- 工作区 Rust 471 项通过，1 项人工 Runtime smoke 跳过；文档三项治理通过。
- 合成夹具原快照 2 行／目录正文 143 字节，新 Run 为 0 行／0 字节，只保留一个模式字段；旧 2 行保持。
  此项每个新 Run 省去整份目录，不改变旧数据库的现有占用。

评审定点修正（User 28）：目录当前摘要与后台初始化

- 同一未发布 migration 201 增加 Camp 的消息时间／ID 和初始化标志，公开发布及可见性维护在原事务中完成。
  新 Camp 已确认无消息；旧 Camp 未初始化时走会话内有序索引回退。既有 housekeeping 每秒最多 32 个 Camp，
  会话间检查 10 ms 预算；完成后停止。目录不再全局聚合发布事件，正文边界及旧目录读取不变。
- 扩展原冻结／实时目录 owner（无新增 Rust 测试函数），在完整表结构与生产 WAL/NORMAL 配置、应用 bundled
  SQLite 3.53.2 上构造 601 个会话／120,000 条消息。目录每种状态 7 次、发布与撤回各 12 次，小样本仅报告范围。
  修改前读取 423.20–458.62 ms，全部未初始化回退 2.12–4.07 ms，初始化完成后 0.40–0.78 ms；不据此承诺稳定倍数。
- 升级含建索引 208.49 ms；601 个旧会话共 19 批，批耗时 1.19–2.14 ms，合计 30.31 ms（不含调度间隔）。
  发布语句含现有导航触发器为 1.29–1.84 ms，最新消息撤回语句 0.085–0.160 ms；这是事务内语句成本，
  不包含完整业务请求及提交。初始化不在 App 启动事务内汇总正文。
- 完成后的 SQL 只使用 camp_history_directory_idx；回退／重算只按 camp_message_history_activity_idx 定位本会话，
  用 event_log_entity_sequence_idx 判断发布。目录／摘要不选择 message.body、structured_content_json、event payload
  或 Blob。报告保留 EXPLAIN QUERY PLAN、Column/OpenRead/临时表等 VM 指令及对应 schema root，避免以应用计数代替 SQL 证据。
- 覆盖初始化期间排序一致、空与未知区分、发布／撤回事务回滚、旧消息撤回及 recall 关闭不触发摘要更新、删除最后
  发布事件／消息回退。既有 owner 继续覆盖新模式目录零新增、改名、正文边界及旧格式升级收尾。

原始样本及查询计划：[实时目录定向比较](live-directory-query-comparison.json)。这些数字只描述合成工作负载，
不代表日常实例耗时，也不声称现有存量自动缩小。

该修正的目标基线为 #750 `7c47ab128`：`cargo test --workspace` 471 通过／1 项人工 Runtime smoke 跳过，
`context::slow_tests` 44 项通过，另行运行含大历史测量的目录 owner 1 项通过；三项文档治理通过。

## 执行记录存储精简：操作与活动统一保存（2026-10-14）

第三项基于 #751，单独验收；三份 PR 已对齐 main `9d9f216b5`，保留 #743 的 Pi 64 MiB 入站预算、
#748 的发送者投影及 #752 的头像改动。当前合同为 [Execution Record Storage v2](../../contracts/execution-record-storage-v2.md)。

- migration 202 / schema 152 在 Evidence 上增加活动小字段；新操作固定格式 3，不再写独立活动行或完整 diff 副本。
  格式 1、2 按创建格式收尾，旧正文、Blob 和活动表不迁移。三份分别要求 schema 150、151、152 的 Core；
  正式 App 版本由发布流程分配，旧实现被既有数据库版本准入拒绝写入，不提供逆向迁移。
- 复用既有分类、生命周期归并和输出裁剪。固定只读视图兼容旧活动与新操作；分页／筛选、文件授权、
  Trace 和恢复 smoke 的 SQL 使用兼容来源。后台完成判断读取独立结构字段，不从截断输出推断成功。
  请求页按 Evidence 主键读取活动小字段；展开修改复用该次已授权的原正文，保留 diff 冲突状态。
- 保留 #615 的轻量索引、主线折叠、组内分页、计数及 Renderer 状态，不新增整轮正文或 Blob 扫描。
  没有可靠操作 ID 时保持独立观察，仅精确来源事件重放去重；同命令文本不合并。
- 扩展现有 lifecycle、迁移、Trace 和分页 owner，没有增加独立 Rust test function。最新基线工作区 Rust
  471 项通过、1 项既有人工 Runtime smoke 跳过，包含 doctest 阶段；定向 50 项通过（与工作区有重叠）：
  Evidence 17、文件授权 10、GC 3、删除 3、Trace 3、准入 2、旧领取格式／实时目录 2、历史查询 7、取消／未知结果 3。
  旧 v32／v33／v36／v38 领取输入走正式升级链后仍按冻结格式物化。
- `pnpm typecheck`、Renderer 的 ExecutionToolGroup／execution-window／execution-group-window／agent-run-file-preview
  四个文件 54 项通过；恢复协议 Node 测试 6 项通过。该阶段未运行打包 App smoke，后续补测见下文；日常实例未作验收对象。
- 生命周期夹具覆盖 128 次进度归并、UTF-8 预算、完整结果替换及状态更新；后缀 canary 不存在于 Evidence、
  活动元数据、event_log 或任何测试 Blob。Rovai 的持久化与日志调用链没有新增原始输出备份；不检查模型自己的原生日志。
  正常删除的候选登记沿用现有事务及 GC，覆盖回滚、宽限期、共享／无外键引用、重新引用与中断恢复。

以下空间／耗时来自隔离合成数据，不能推算现有日常数据库上线后自动缩小。PR 不自动合并，不停止或更新日常 App。

### 同负载空间与读取测量

原始样本：[execution-storage-comparison.json](execution-storage-comparison.json)。macOS 26.6／arm64、Rust 1.97.1、
未优化 test build，三个隔离数据库来自同一 seed，按格式 1、2、3 顺序重放同一事件流。基线为本次保留的旧格式写入／读取路径，
不是三款已发布 App 的端到端对比；旧格式测试视图直接读取原活动表，恢复原查询计划。测量时没有并行运行本任务其他构建或测试。

负载为 10,000 次操作（9,900 次普通命令、100 次约 40 KB 文件修改），20,000 次开始／结束事件，10 个叙述分隔；
另一个操作接收 128 次超限进度快照。三种格式均只有 10,001 条操作，进度操作实际 revision 更新均为 128 次。
普通输出截断后缀不落库；完整修改内容留在原 Blob，展开断言仍可获得大于 40 KB 的 patch。

| 指标 | 原格式 1 | 仅组合去重 2 | 统一活动 3 |
|---|---:|---:|---:|
| 操作行数 | 10,001 | 10,001 | 10,001 |
| 独立活动行数 | 10,001 | 10,001 | 0 |
| 选定 JSON 字段最终字节 | 163,421,487 | 83,907,024 | 82,566,788 |
| 相同字段按变更累计值字节 | 169,518,391 | 86,974,510 | 88,297,402 |
| 数据库页字节 | 186,716,160 | 104,497,152 | 94,928,896 |
| 数据库相对 seed 增长字节 | 183,611,392 | 101,392,384 | 91,824,128 |
| 主文件长度字节 | 186,716,160 | 104,497,152 | 94,896,128 |
| WAL 峰值字节 | 4,202,432 | 4,218,912 | 4,194,192 |
| Blob 正文字节／峰值 | 4,041,089 | 4,041,089 | 4,041,089 |

数据库页按 page_count × page_size，含索引、空闲页和固定 seed；主文件长度单列，最后未 checkpoint 的页可能仍在 WAL。
未以 VACUUM 或强制 checkpoint 制造比较结果。WAL 峰值为每次写入后的文件长度采样；该负载 Blob 单调新增，
末值即峰值。上述是 SQLite 页／文件长度口径，不是 APFS 独占 extent 或实际可回收字节。

JSON 口径为 Evidence 的组合／输入／结果预览及活动小字段，再加旧活动表的 diff JSON；不重复计 Blob 引用长度。
累计值只在操作 revision 改变时计同一组字段，不是操作系统累计写盘字节，也不含所有标量、索引及 WAL 重写量。
格式 3 把部分原标量放入小 JSON，因此该累计指标相对格式 2 增加 1.52%；数据库页仍减少 9.16%，独立活动行归零。
相对原格式 1，最终选定 JSON 减少 **49.48%**，数据库页减少 **49.16%**，相对 seed 的页增长减少 **49.99%**；
选定字段累计值减少 **47.91%**。必要 Blob 保持 4,041,089 字节，没有把应保留的修改内容当普通日志删除。

每项读取 5 个样本，下表是中位数（最小–最大），单位 ms，不用 5 个样本推导 P95。

| 读取 | 原格式 1 | 仅组合去重 2 | 统一活动 3 |
|---|---:|---:|---:|
| 首屏折叠页 | 767.380（707.731–1619.307） | 795.303（791.787–812.782） | 601.761（599.314–605.074） |
| 下一页 | 792.033（701.615–821.670） | 794.349（792.569–804.985） | 601.010（598.221–612.525） |
| 展开组（24 条） | 776.038（726.847–810.248） | 795.945（795.405–802.550） | 665.986（663.605–668.427） |
| 组内下一页（24 条） | 723.552（698.014–943.048） | 798.392（794.927–805.887） | 666.657（664.081–667.537） |
| 展开普通结果 | 0.227（0.210–0.236） | 0.212（0.205–0.229） | 0.185（0.167–0.197） |
| 展开文件修改 | 60.974（56.852–72.650） | 55.807（55.523–61.222） | 0.545（0.481–4.820） |

三个格式首屏／下一页均仅组合 2 条预览，组页各 24 条；这些读取完整正文次数与 Blob 读取次数均为 0。
展开普通结果为 1 次完整正文、0 次 Blob；展开文件修改为 1 次完整正文、1 次 Blob。计数位于应用读取入口，
不是 SQLite 的页 I/O 计数，也不把允许的单 Run 轻量元数据扫描算成完整正文读取。

128 个进度更新样本的 P50／P95（nearest rank）：
- 格式 1：1.3795／2.518 ms；每次 0 次显式完整正文读取、0 次 Blob 读取。
- 格式 2：0.9440／1.146 ms；每次 0 次显式完整正文读取、0 次 Blob 读取。
- 格式 3：0.7600／0.876 ms；每次 0 次显式完整正文读取、0 次 Blob 读取。

三种格式主负载总计时分别为 45,670／33,955／13,962 ms，包含事件构造和测量查询，不作纯事务吞吐承诺。
首次测量发现按 Run 查找新活动会拖慢展开；已改为选中 Evidence 主键读取，上表为修正后的最终对比。
最终格式相对原格式的首屏、下一页、组展开及结果展开均无该样本内的明显退化；仍保留既有轻量扫描，
没有声称消除所有长 Run 延迟。既有 10,000 条折叠／载体 owner 同次通过：折叠响应 1,621 字节、读取 289 ms，载体 501 ms。

复现入口：先按仓库说明准备依赖，再运行下列现有 owner（仅临时合成库，不启动真实 Runtime）：

```sh
cargo test -p rovai-core --features slow-tests --lib read_model::slow_tests::execution_evidence_is_counted_in_snapshot_and_paged_by_agent_run -- --exact --nocapture
```

定向失败已修复：旧领取输入夹具曾仅升级到旧 schema，缺少新目录列；现在走正式升级链，旧输入格式断言全部保留。
本阶段未执行真实模型组合；打包 App 升级 smoke 由下方补测覆盖。合并与发布留给 User，现存几 GB 不因上线自动缩小。


### 单文件授权定点修正与升级后旧数据测量

目标基线 #751 `2c8c30d8c`；文件授权按 Evidence 主键与存储格式分流。旧格式只选旧活动小主键后读取那条 diff，
新格式只读选中活动元数据；无 diff 的成功 Read/Write 按需提取本行预览的准入对象。原 Camp／Run／epoch、工作目录、
路径检查保留，不改 Renderer、分页／分组或权限系统。

复用 exact-evidence/worktree owner，生产 SQLite 3.53.2、完整表结构及 WAL/NORMAL，构造同 Run 的 512 条旧操作和
256 条新操作，每次 patch 输入 66,007 字节。先经正式 151→152 migration 测全旧，再添新记录测混合；旧 append-only
无 operation ID 单列。始终保留升级后的真实 UNION ALL 视图，未换为简化旧视图。每类 7 次，未并行运行本任务构建／测试。

| 状态 | 修正前授权 SQL（ms） | 修正后实际 Core 文件来源入口（ms） |
|---|---:|---:|
| 全旧，生命周期记录 | 15.54–26.29 | 0.86–1.33 |
| 全旧，append-only 记录 | 15.34–18.93 | 1.31–1.70 |
| 混合，选旧记录 | 16.86–21.05 | 0.86–1.03 |
| 混合，选新记录 | 16.99–18.83 | 0.079–0.221 |

前列是原 PR 的 SQL，后列包含真实 resolve_file_preview_source 的归属／工作目录校验；实际文件内容验证在计时后执行。
这是同机小样本范围，不作稳定倍数或 P95 声明。原查询计划明确 MATERIALIZE execution_activity 并装入同 Run 旧 diff；
修正后选中 Evidence 走主键，旧活动先筛小键再主键取单条 diff，新格式不访问旧活动表、不读输入／输出预览和 Blob。
仅无 diff 的文件操作会取选中行预览里的小对象；SQLite 为 JSON 提取仍须读取该列，不能声称从未读过预览列。

原始 [文件授权查询证据](file-authority-query-comparison.json) 保留实际计划、VM Column/OpenRead/临时表指令、
schema root 对应及实际入口经 SQLite authorizer 请求的列。authorizer 是列访问证据，不是磁盘页读取次数；旧格式仍读取
选中的完整 diff_projection_json，无操作 ID 时仍可能扫同 Run 的旧 source-ID 元数据，但不临时复制整轮 diff。
该修正不改变先前 10,000 操作同负载的存储减量；常规输出预算与必要修改 Blob 保持。


### 隔离打包升级与最终回归

`pnpm package:mac` 产物通过显式临时 userData、独立 Skill Library／MCP 启动；合成 schema 149 库经
Desktop → Host → Core 正式链升级至 152，未直接打开日常数据库。使用既有测试 downgrade/export helper 构造旧库，
只有合成夹具会执行该构造过程，产品启动和读取没有逆向迁移入口。

- 60 条旧公开消息在真实页面可读；512 条旧操作保持 12+12 翻页、不重叠，折叠组计数 512、展开组 12 条。
- 经真实 preload/Main/Core 文件入口读取旧文件，按需展开大于 60 KB 的旧修改详情；添加新 Run 后再次验证新旧历史。
- 显式指定合成 Codex app-server，并在发送前核对可执行文件。一次命令经历 40 次输出进度后仍为一条操作，正常结束，
  持久输出恰为 7,680 UTF-8 字节且标记截断；另一个文件修改操作可预览。新活动副本 0 行、新目录副本 0 行。
- 检查隔离 data-dir 的 614 个普通文件（包括数据库、WAL 和 Blob），截断后缀 canary 未出现；合成输入脚本位于其外。
  此检查不包含 provider 自有原生日志，不改变智能体实际接收结果。
- 关闭并重启这个验收 App，新旧预览及分页仍通过；旧操作预览列／Blob 引用摘要不变，合成输入仅投递一次。
  两个独立临时夹具均通过，提交第二次完整脚本结果；单次首次就绪约 1.086 s，重启约 0.523 s，包含壳层启动，
  不将两个样本当作稳定启动性能。

原始聚合结果：[storage-app-upgrade-comparison.json](storage-app-upgrade-comparison.json)。复现（两个路径须为新临时目录和隔离候选 App）：

```sh
ROVAI_STORAGE_UPGRADE_FIXTURE=/private/tmp/rovai-storage-upgrade-example \
cargo test -p rovai-core --features extended-tests --lib file_preview_authority::tests::run_activity_file_uses_the_exact_evidence_and_mission_worktree -- --exact
node scripts/smoke-storage-app-upgrade.mjs /private/tmp/rovai-storage-upgrade-example '/absolute/candidate/Rovai AI.app'
```

最终目标基线 #751 `2c8c30d8c`：`cargo test --workspace` 471 通过／1 项既有人工 Runtime smoke 忽略；
文件授权 10、旧领取操作升级 1、执行记录 17、升级后大 diff 查询 owner 1 通过；TypeScript 检查、
6 文件 114 项 Renderer/Main 定向测试、6 项恢复协议 Node 测试及文档三项门禁通过。
首轮并行构建期间一个既有 500 ms Runtime 清理测试超时，未修改超时阈值；该项独立重跑及随后完整 workspace 重跑均通过。
本轮只补具体查询和验收；审批、command.result、投递／结算、分页算法、权限系统及 Pi 入站预算没有变更。

## 执行记录存储精简：新操作正文与进度写入（2026-10-15）

按 User 消息 38，从 main `d6ae891f` 在当前使命 checkout 继续前三项定点优化。合同为
[Execution Record Storage v3](../../contracts/execution-record-storage-v3.md)，理由见 [V1.72-D46](decisions.md#v1-72-d46)。

新操作格式 4：精确匹配的 Codex 修改正文去重；每份输入／结果预览限 16 KiB 序列化 UTF-8；
结果摘要保存于同一行的小字段，只有摘要变化的进行中事件不重写正文／活动元数据、不推进展示版本。
旧格式 1–3、command.result、审批／投递／结算、正常删除 GC、Files Changed 聚合算法不变。
准备失败 Blob 候选登记是第四项，本轮不改。migration 203 / schema 153 不扫描或回填旧正文。

测试扩展既有生命周期、精确文件授权、大 Run 分页及打包升级 owner；新增纯函数 owner 仅覆盖
总字节预算与“必须同时匹配路径、种类、正文才删除原生副本”这两个独立回归，不新建完整数据库测试平台。
最小命令：`cargo test -p rovai-core --lib execution_evidence`；文件与升级入口使用既有 extended-tests owner，
大 Run 比较使用既有 slow-tests owner。实际验证和测量结果见本节后续数据。

定向结果：旧格式 1–3 继续原格式收尾，混合页与展开详情可读；CLI/Core 结果关联在分页和分组索引中均保留。
重启后仅收到完成状态仍保留最新摘要，晚到开始／冲突终态不覆盖已接受的结果证明；合法完整替换、
有序追加、取消围栏和未知结果处理复用原测试。升级注入收据失败时事务回滚，升级及重开后旧正文／引用逐值相同。
轨迹导出覆盖格式 3/4，SQLite authorizer 禁止正文读取和 DML，导出仍成功。

复用的生命周期夹具给出以下定点结果（字节均为 UTF-8 序列化长度）：

| 合成场景 | 原格式 3 | 新格式 4 |
| --- | ---: | ---: |
| 216,657 字节输入的数据库预览 | 216,703 | 16,383 |
| 含单份 36,016 字节 diff 的完整结果 | 72,495 | 36,466 |
| 相同保留前缀、128 次进度的正文 UPDATE 数 | 127 | 0 |
| 上述进度的活动元数据 UPDATE 数 | 128 | 1 |
| 上述进度的全部 UPDATE 数 | 255 | 128 |
| 上述进度的可见版本数 | 128 | 1 |

新格式仍有必要的摘要标量写入；此处不宣称 SQLite 零写入。原输入／完整修改可从所选操作详情读取，
普通输出仍为 7,680 字节，被裁掉的标识未出现在持久预览、Blob 或事件中。

在 bundled SQLite 3.53.2 / debug 完整表结构下，既有大 Run owner 对各格式播放相同的
10,000 个操作、20,000 个开始／结束事件，另加一个操作的 128 次进度。含 100 份宽输入和 100 份重复 diff。
格式 3、4 均使用升级后实际视图，比较保留的旧写入路径与新路径；历史格式 1、2 的数据仅作附录。
原始结果、每次读耗时及读次数见 [storage comparison](compact-operation-storage-comparison.json)。

| 同等负载 | 格式 3 | 格式 4 |
| --- | ---: | ---: |
| 操作记录／独立活动副本 | 10,001 / 0 | 10,001 / 0 |
| 预览、活动小字段及 diff JSON 逻辑字节 | 92,640,889 | 83,668,647 |
| 数据库页占用字节（包含空闲页） | 105,291,776 | 96,677,888 |
| Blob 字节／峰值（含宽限期候选） | 17,723,766 | 13,720,866 |
| WAL 峰值字节 | 4,358,992 | 4,227,152 |
| SQL 写入 JSON 值字节 | 108,021,282 | 90,238,551 |
| SQL 写入摘要值字节（另计） | 0 | 641,792 |

本样本数据库页约少 8.2%，Blob 少 22.6%，JSON 逻辑正文少 9.7%；把摘要值也计入后，
观测到的 SQL 值写入量约少 15.9%。SQL 值字节不是磁盘实际写入量，不能用 WAL 峰值推算累计 I/O。
这些是固定合成负载的新写入对比，不是日常实例占用，也不保证实际业务按同一比例减少。

该轮每条读取路径 5 次，范围为：首屏 693–954 → 625–828 ms、翻页 693–893 → 621–675 ms、
展开组 743–876 → 689–812 ms、组内翻页 740–943 → 689–737 ms；结果详情 0.191–0.330 →
0.158–0.333 ms，修改详情 0.723–4.735 → 0.505–8.920 ms（包含第一次 Blob 读取）。
首屏／翻页各读 2 份预览，组内页各读 24 份；均不读完整正文或 Blob。修改详情只读选中操作的一份正文／Blob。
沿用既有单 Run 轻量元数据扫描；小样本不宣称稳定加速或 P95。

整批写入第一轮为 19,542 → 24,488 ms，因新格式耗时升高而针对性复测，同等负载第二轮为
20,582 → 17,381 ms。不能据此宣布稳定吞吐提升或稳定退化；两轮数据均保留。复测的首屏为
653–1,059 → 605–619 ms，翻页 663–795 → 607–657 ms，展开组 715–1,027 → 667–686 ms，
组内翻页 716–978 → 666–684 ms。128 次进度处理总耗时两轮为 115.914/130.429 →
57.928/51.198 ms，正文写次数及逻辑字节减量一致。测试没有消除系统负载／缓存波动，
不以这组小样本替代长期生产延迟监测。

文件授权使用实际 Core 入口与升级后的实际视图。512 个旧 diff、128 个格式 3、128 个格式 4，
每份 diff 66,007 字节，每条路径 7 次：全旧单项 0.825–1.385 ms，混合中的旧项 0.863–0.970 ms，
格式 3 为 0.080–0.155 ms，格式 4 为 0.082–0.207 ms。查询计划、VM 步数、实际读取列和完整相关表结构见
[file authority](compact-operation-file-authority.json)。旧路径只读选中 diff，新路径仅按主键读所选小字段；
没有进入整轮联合视图或临时复制同 Run 的大正文。该文件保留的旧联合 SQL 对比是此前 #753 的参考，
不作为本次格式 3→4 的加速收益。

隔离打包升级使用基于 `be6ae4868` 的 macOS arm64 ad-hoc 候选，正式启动从合成 schema 149 升级到 153，
未安装到日常 App。512 个旧操作的正文／Blob 引用 hash 不变，旧会话、两页各 12 条、组计数／展开、
所选旧文件和新文件预览、混合历史与重启均通过。新 Run 生成 2 个格式 4 操作，活动副本／目录副本均为 0；
40 次进度仍维护同一命令记录，保存输出 7,680 字节，614 个实例文件均无截断后缀标识。重启后输入投递总数仍为 1。
启动至 Core 可用 1,113 ms、重启 509 ms，仅单次样本。机器可读证据见
[packaged upgrade](compact-operation-app-upgrade.json)。验收脚本使用准确按钮定位，并在自己的测试页忽略物理输入，
避免其他桌面操作点错会话或产生额外输入；业务桥接与“不得重复投递”断言保持。

验证命令与结果：

- `pnpm test:rust:pr`：473 passed，1 项既有人工 Runtime smoke ignored。
- `cargo test -p rovai-core --features slow-tests --lib execution_evidence -- --nocapture`：20 passed，
  包含 19 个执行记录测试及既有大 Run owner；文件授权 owner 10 passed，精确查询／升级 owner 独立复测通过。
- `--features slow-tests --lib` 下的 `current_migration_state_admission_matrix`、
  `database_contract_preflight_admits_current_and_rejects_future_store`、
  `export_queries_current_schema_without_reading_bodies_or_writing_state` 各 1 passed。
- `cargo check --workspace --all-targets`、`cargo fmt --all --check` 通过。
- `pnpm exec vitest run`：243 文件、2,686 项通过；`pnpm typecheck` 通过。
- `CARGO_BUILD_JOBS=2 pnpm package:mac` 与 `node scripts/smoke-storage-app-upgrade.mjs <fresh-fixture> <candidate-app>` 通过。
- `pnpm docs:test` 10 项、`pnpm docs:check`、按 `be6ae4868` base 的 `pnpm docs:check:ci` 及 `git diff --check` 通过。

日常 App、日常数据库、旧 Blob 和旧目录未修改；未清理、VACUUM、安装更新或自动合并。
运行结束汇总的独立详情及准备失败 Blob 登记缺口仍为明确未处理项，不承诺现有 GiB 随上线缩小。

## Rovai 长期记忆实例开关（2026-11-11）

- 基线与提交为 `d7b69cb64b33fbc12f8e8cdb10e9876dae8a0633`、`50f43ef69`。第二个提交保存了独立方案。
- 范围与确认：[Memory capability R3](model-context-change-memory-capability.md)；当前合同：[v1](../../contracts/memory-capability-v1.md)。
- 复用 Memory 存储、Agent Facade、Core 发现刷新、CLI、Web 失效和 Renderer 现有 owners；不改 Session 生命周期。
- 验证归属：Memory 存储 owner 覆盖管理停用、回执和水位；现有 Core Task discovery owner 扩展 Memory 全链路；
  Bootstrap owner 覆盖冻结材料和新分支；目录 owner 覆盖两开关组合；Memory UI 生产组件夹具覆盖停用/重试。
- 实现与自动化验收已完成。
- Core：Migration 224 / schema 174 默认开启，重启保留 false；设置提交后通知和修复发现投影。
  Agent 读写、读缓存与全部人工管理受实时状态约束，已提交写回执保持；Task 与 Memory 独立。
- 新生成 Bootstrap 省略 Memory 入口/技能，旧冻结输入逐字保留；CLI 与 Hermes 使用现有发现通路。
  停用界面不发业务请求，隔离迟到响应，保留草稿但不自动提交；通知水位独立于设置排序序号。
- 验证：Rust workspace 484 passed / 1 existing ignored，Memory 定向 29 passed；Core discovery、
  Hermes 逻辑路由、Bootstrap、迁移回滚及重启 owners 通过。`pnpm test` 为 Vitest 3275 passed /
  2 skipped、默认 Node 377 passed / 2 skipped；typecheck、Desktop/Web 构建、CLI 进程夹具、隔离
  Electron 设置与 Memory UI（10 组交互 / 18 组视口主题）、文档与格式门禁通过。
- 完整命令、后续小范围复测与限制见[变更说明结果](model-context-change-memory-capability.md#实施与验证结果2026-11-11)。
  真实模型 12 Case Gate 为 `not_run / 证据不足`：缺少固定 snapshot Judge 与冻结 campaign，
  不以受控 Hermes/Core/UI 夹具替代真实模型资格。本次没有启动真实 Runtime 或修改日常数据。
- R2：User 审阅完整五处 Skill 文本后授权实施；cli-operations 的 description、选择表、引用和
  界面元数据固定精简，旧 Memory reference 保留通用导航。专用记忆 Skill、Charter、Core 业务与
  所有上下文版本轴保持。新一轮资源、Bootstrap、默认回归与文档结果在 R2 变更说明收口。
- User sequence 17：关闭页按真实 MCP 首次空状态重做，记忆页在开启和停用态均提供与通用设置同步的总开关。
  生产 UI owner 覆盖保存/重试、防重复和停用零业务读取；194 个 Renderer 定向用例、Desktop/Web 构建与
  五套配色/桌面/移动/横屏核对通过。模型 R2、Core 和会话生命周期保持，详见[界面验证](model-context-change-memory-capability.md#界面跟进与验证user-sequence-17)。
- 2026-11-12 收尾：统一读取失败提示为“无法读取长期记忆设置，请重试。”，补清旧 Memory reference
  原位覆盖理由；32 项 Core 定向复核通过，确认默认开启、关闭选择持久化、回执和冻结输入保留。
  具体命令与验证边界见[可用性复核](model-context-change-memory-capability.md#收尾与可用性复核2026-11-12)。
- R3：按 User sequence 25 的五项明确修正实施，设置不可读只停用 Memory 投递/访问；普通输入、
  事件及 Task 投影继续。事件响应以 `memoryCapability:null` 表达局部不可用，快照收为三字段。
  通知按自身事件边界过滤已有提示；审核读取合并到既有 effect，Hermes 实际调用不做能力预查询。
  复用现有 owners 验证缺行、非法值、冻结输入、事件、Task 投影、通知边界和 CLI 请求次数。
  验证通过：默认 Rust 484 passed / 1 existing ignored，Memory 29、Core discovery 和 Bootstrap owners，
  Vitest 3275 passed / 2 skipped、默认 Node 377 passed / 2 skipped，以及 CLI 进程、Memory UI 和真实隔离
  Host/Web。快照查询减为两次 SQL，审核读取合并至单一 effect，真实模型 Gate 仍未执行。

- R4：按 User sequence 27 的局部收口范围实施。get/事件快照与失败统一观察顺序；
  读取失败明确不可用，Core 设置序号优先。恢复连接刷新内容但不补旧提示；页内计数复用页面读取，
  页面外才读审核列表，Web 全量读取限定内容失效/resync。最终 Memory 读取结果在活动证据前选择，
  不在记录后改判；管理 list/export 不逐条重复检查开关。未增加持久结构、后台刷新或会话版本。
  验证通过：Rust workspace 484 passed / 1 existing ignored、Memory 29 与确定性并发结果 owner；
  Vitest 3275 passed / 2 skipped、默认 Node 377 passed / 2 skipped；生产 Memory UI、Desktop 轮询/事件缺口恢复、
  真实隔离 Host/Web 内容路由及断网恢复通过。页面仅补原错误行重试，真实 Runtime/模型 Gate 未执行。

- Desktop 全局刷新补正（User sequence 29）：全局 memory.changed 不再受选中 Thread 限制；
  Thread 轮询只在恢复/缺口时补刷新，普通 Memory 领域事件继续处理行为提示。仅改 Renderer 两处条件，
  原页内/页外读取分工、Core 授权与所有会话边界保持；不新增查询、游标、队列或持久结构。
  生产 App 原 owner 已复现修复前失败；两处条件修正后，跨 Thread/人工变化、页内/页外计数、
  普通事件不重复读取与断线/缺口恢复通过。Typecheck 与 Desktop/Web 构建通过。
  默认测试通过（Vitest 3275 passed / 2 skipped、Node 377 passed / 2 skipped），通用文档门禁通过。
  本次没有 Rust、工具输出或模型输入变化，既有 Core 与真实 Runtime 资格记录保持。

- Memory 页异步生命周期补正（User sequence 31，2026-11-13）：当前分支已包含 1c889a25c 的 Desktop
  全局刷新修正，本轮仅在 MemoryLibrary 拦住过期访问的回执后读取和父计数发布。保留原列表乱序序号，
  不取消已提交写入或阻止离页；setup/cleanup 重放与客户端切换均按当前组件访问处理，不扩展 Core 或会话机制。
  新增场景先复现原代码卸载后的两次读取，修正后 Memory UI 11 组交互 / 18 组视口通过，包含
  菜单及接受/拒绝回执、旧父计数、客户端切换和实际 development StrictMode setup/cleanup 重放。
  既有 Desktop 跨会话刷新、普通事件去重及恢复回归通过；类型检查通过。仅组件内存标记，无新增界面信息。
  Desktop/Web 构建、真实隔离 Host/Web 回归及通用文档门禁通过；默认 Vitest 3275 passed / 2 skipped，
  Node 377 passed / 2 skipped。本轮 Rust/模型代码未变，未重复 Rust 测试或真实模型验收，沿用既有资格边界。

## 2026-10-04 Context 运行中可用性

按用户确认的 [Execution Metrics v7](../../contracts/runtime-execution-metrics-v7.md) 移除输入 accepted
等待与延后 Context 缓冲；有效实际模型/配置下复用窗口，三个字段独立可用，原生 Run 用量结算不变。
ZCode 根调用结束/压缩触发合并读取，Pi/Antigravity 保留独立字段；界面仅时间刷新复用旧对象。
实现与 App 证据由[本轮验收](../../research/runtime-monitoring/live-context-usability-2026-10-04.md)拥有。
继续 PR Review，本轮不自动合并或替换日常 App/数据库。

## 主干与 Preview 数据合流（2026-10-08）

该次合流收敛到 schema 139。Migration 184 / schema 134 在主干用于继续执行，在 Preview 用于 Cline catalog；
Migration 185 / schema 135 在主干用于结构化 Mission 描述，在 Preview 用于 Command Code catalog。
Classifier 按完整结构、收据及旧 classifier 识别来源，拒绝部分结构，不能只凭编号推断已具备能力。
Migration 186 将两边的 catalog 与继续执行结构汇合到 schema 136；Migration 187 保留主干已有的
Mission 描述 Atom，或为 Preview 回填原文字，统一到 schema 137。结构、收据与 marker 在同一事务提交。
随后主干 `c2281636` 的 Migration 186 / schema 136 已交付直接回复索引；该来源不具备 Preview catalog。
Classifier 按结构区分两种 186，先保留主干已有描述，再由 Migration 188 原子收敛 catalog 与索引到 schema 138。
既有 186 收据不改写，已存在的索引和结构化描述不重建；Preview/137 则只补索引。
旧业务行、冻结证据、结构化提及和继续执行授权不重建、不重投；失败一起回滚。既有迁移 owner 覆盖
两种 134、两种 135、136 来源和写入失败。

主干 `81f8b1fc` 的 Migration 187/schema 137 已包含 Mention v33，Preview 的同编号只包含 Mission 描述。
合流保留两种完整格式来源与原 187 收据：先由 188 补齐 catalog/索引，再由 189/schema 139
为旧格式扩展 Mention 约束；已有 v33 只补收敛收据，不重建表或重算冻结记录。部分 v33 结构拒绝升级。

## 模型输入与指标的验证边界

| 变更 | 实际覆盖及缺口 |
| --- | --- |
| 身份指导长度 | 3,000 字符的储存、上下文和界面有定向验证。完整编辑器夹具停在既有 Runtime 菜单检查，未运行真实模型矩阵。[验证明细](evidence/identity-guidance-3000-2026-11-03.json) |
| 消息发送者、头像与文件输入 | 发送者 R2 的真实模型通用 Gate 缺固定 Judge；头像另有 16 轮专项，完整通用 Gate 当时受数据库断言阻塞。Send 文件输入的旧 Session 连续发送及回滚也未实测。[发送者](model-context-change-message-senders.md) · [头像](member-avatar-read-verification.json) · [文件输入](model-context-change-send-input-file.md) |
| User 称呼 | 该 revision 的模型 Gate 由用户明确免除，普通兼容与代码验收有独立结果。豁免只适用于[这份确认稿](model-context-change-principal-user.md)。 |
| Session 容量、缓存与恢复 | Qoder 的正缓存写当时只有受控链路证据，默认 Provider 容量、真实正缓存写及异常恢复分别保留未验证项。字段同时缺失也不计入有效覆盖。[字段与场景](../../research/runtime-monitoring/native-context-ratio-verification-2026-10-01.md) · [原生边界](../../research/runtime-monitoring/native-boundaries-verification-2026-10-01.md) · [五类来源](../../research/runtime-monitoring/native-source-completion-2026-10-03.md) |

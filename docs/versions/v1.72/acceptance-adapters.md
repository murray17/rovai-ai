---
document_type: implementation-record
version: v1.72
authority: implementation-evidence
---

# v1.72 Runtime 接入与原生会话验收记录

各节中的协议版本、结果与限制均对应当次构建。准入状态的含义见[平台合同](../../contracts/runtime-platform-admission-v2.md)，实际平台范围及原生能力证据从[Runtime 实测与准入](../../research/README.md#runtime-实测与准入)读取。本版范围及其他主题见[实施与验收](implementation-plan.md)。

| 专项 | 证据 |
| --- | --- |
| 原生 ACP 与接入 | [Goose 接入](goose-acp-implementation.md)、[Kilo 接入](kilo-acp-implementation.md)、[Kilo 能力与简化](kilo-simplification.md)、[Kilo 模型选项](kilo-bulk-models-probe.md)、[Hermes 首轮输入](hermes-first-input-implementation.md)、[OpenCode V1/V2](opencode-v1-v2-implementation.md)、[Command Code 原生接入](command-code-native-simplification.md) |
| 交互与子代理 | [Pi 原生交互](pi-native-interactions-implementation.md)、[Pi 渠道交互](pi-native-channel-interactions.md)、[原生问卷](native-questionnaire-verification.md)、[Kilo 前台子代理](kilo-subagent-display.md) |
| 早期验证 | [Cline 打包 App](../../research/cline-runtime/app-send-verification-2026-10-04.md)、[Command Code 原生选模](../../research/command-code-runtime/model-selection-2026-10-09.md)、[MiniMax 目标机](../../research/minimax-code-runtime/README.md)、[平台与版本实测](../../runtime-compatibility.md) |

## Goose 官方 ACP（2026-11-13）

- 基线与提交为 `c7295e2b0b4667a5434c855cd2dd456bcf637e4c`、`f3719e667e260d7227ad0111a77ecbb485c901e1`。研究与实施采用不同基线。原生输入按[R1](model-context-change-goose-acp.md)确认。
- 已完成：[原生研究和 14 轴矩阵](../../research/goose-runtime/README.md)、[R1 完整前后说明](model-context-change-goose-acp.md)、
  [可复现脚本](../../../scripts/probe-goose-runtime.mjs)及[白名单结果](../../research/goose-runtime/native-probe-1.59.0-macos-arm64.json)。
- 原生官方 1.59.0 / macOS arm64 / 隔离 loopback Provider：new/warm/exact cold、88,099 字节完整 Bootstrap、
  两次 Steer 提前回执和 wrong-run、普通与前台子代理取消后同 PID 后继、write/read/edit、stdout/stderr/empty/nonzero/large、
  allow/reject、Skill 实读及更新删除、自动阈值与 overflow 压缩、MCP 实调／追加／撤销／冷恢复、原生问卷取消通过。
  55 次合成 Provider 请求含标题、摘要和子调用，不是 55 个正式 Core Run，也不代表真实账号验收。
- 门禁通过：两份研究脚本 `node --check`；上述官方原生 probe；`pnpm docs:test` 10/10、`pnpm docs:check`，
  以及固定基线 `DOCS_BASE_REF=c7295e2b0b4667a5434c855cd2dd456bcf637e4c pnpm docs:check:ci`。
- 明确缺口：完整 write 前像不可得；原生子代理不继承父 B；压缩未见逐消息用量，需共享累计基线；
  MCP load 的空列表不删旧工具，需官方 list/remove。没有为此增加执行框架或私有监控。
- 实施：已记录 seq117 的 R1 确认；产品 identity、共享接线与现有表单已加入。实际 Core、用量与生命周期结果见[实施记录](goose-acp-implementation.md)。
  原生证据不能替代 Core；现已补齐 CLI lease、public send、输出预算与不同 cwd，HTTP MCP 和其他平台仍未验证。
- 九范围：Version lifecycle 保持 v1.72；Documentation routing 增加研究/提案入口；
  Decisions、Contracts、Architecture、Runtime compatibility、UI 与 Runtime Activity 同步当前 Goose 语义；Root README 无需复制具体产品矩阵。
  当前版本已有 model_context_change=true；Goose 的独立说明记录真实 User 确认，不增加 gate 例外。

User sequence 123 后续精简及验收归[同一实施记录](goose-acp-implementation.md#用户复核后的精简2026-11-14)；
当前原生复跑 58 次受控请求，新增模式工具集合和客户端回放边界，不从原生探测推导完整产品资格。

## Kilo 官方 ACP（2026-11-08，Preview 实施）

基线为 `958784f6e17fc32d8b2753d7f14fd6122dceea9d`。
[R1](model-context-change-kilo-acp.md)已获 User sequence 4 确认，生产实现采用共享 ACP/Fleet、
单 Binding Host、原生 instructions、权限/Session/CLI 与逐调用数值 owner；新增目录和 schema 173。
官方 7.8.27 与本地 Provider 的原生探针及真实 Core 路径分别记账；
具体门禁、Golden Flows 和未测范围集中在[实施记录](kilo-acp-implementation.md)。
初始范围见 [D77](decisions.md#v1-72-d77)。当前开放范围见 [平台准入](../../contracts/runtime-platform-admission-v2.md#kilo-macos-preview)，
Linux x64 的真实模型和 ACP 结果见[目标机验收](../../research/kilo-runtime/README.md#linux-x64-目标机验收)。
Windows x64 资格及 Sub2API 复验见[目标机验收](../../research/kilo-runtime/README.md#windows-x64-目标机验收)。

2026-11-09 的原生配置顺序、Host/MCP、模型/目录与认证修正，以及 Steer 接续可行性见[复核记录](kilo-acp-review-fixes.md)。

**TODO：Kilo Steer 提前接收确认。** 等待官方 ACP 提供执行结束前、可关联到具体插话请求的原生接收回执后，
再接入并对齐“已插话”的显示时机。此前保持现有回执判定；不实施仅放宽 `end_turn` 条件的方案，
该方案无法缩短“发送中”的等待时间。

## Windows Fleet 记录存储修复（2026-10-29）

- 基线 `6996d1042`，分支 `codex/fix-windows-fleet-storage-942`。复用当前 checkout 与本地构建缓存；
  Windows 验证只使用临时目录和隔离 Core/Skills/MCP/Runtime Files Root，不访问日常会话数据或真实模型。
- Issue #942 已确认 Fleet 初始化失败导致 Core 退出，但现场缺少底层 cause。此前本地已复现当前用户与
  SYSTEM 均有 FullControl、目录缺少继承标志时的相同退出；不能将本地复现当作用户现场原因已确认。
- Windows Fleet 直接创建目录，记录写入使用普通权限的新建临时文件、flush 和 write-through 原子替换。
  移除仅为 Fleet 使用的旧权限迁移；其他私有存储、凭据、IPC、Job、非 Windows 行为保持。
- 原 `windows_owner_registration_admits_only_private_or_legacy_inherited_storage` 在同一 seam 改为
  `windows_owner_records_use_effective_file_permissions_without_rewriting_acls`，测试函数数量不变。
  旧 ACL 模板拒绝与修权断言随对应合同退出；保留新建、继承和旧 scoped record 的 case，并加入
  FullControl 无继承、多余 ACE、无 WRITE_DAC 但可读写、真实写入/替换失败及原记录保留。
  实际注册、stop receipt、重建 Store 和 cleanup ACK 经过生产方法，避免只测试底层文件 helper。
- 最小命令：`cargo test -p rovai-core --features extended-tests --lib runtime_fleet::tests::windows_owner_records_use_effective_file_permissions_without_rewriting_acls -- --exact`。
  相关 Fleet 生命周期、私有存储/Windows 安全、默认 workspace 与文档门禁继续执行。
- Windows 本机定向验证：上述 owner 修复前以 `private_acl_invalid` 失败，修复后通过全部权限与失败保留 case；
  Fleet 23 项、platform 10 项、ManagedProcess 14 项通过（7 个独立 helper 入口按原规则忽略）。
  `cargo fmt --all --check`、`pnpm docs:test`（10 项）、`pnpm docs:check` 与带基线的 `pnpm docs:check:ci` 通过。
  完整 workspace、隔离 Core 启动对比和远端 CI 的最终回执记录在本次 PR；不将 fixture 结果宣称为真实模型验收。

## macOS 来源标记启动修复（2026-10-28）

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

## MCP Run 快照与 Grok 启动清理（2026-10-26）

- 基线为 `db8cd6e34aa9e0348fa750020105acf8f04869fd`。
- 共用 effective-config 构造入口写入 `mcpSnapshotLayout: "run_v1"` 并参与原摘要；
  缺标记走旧布局，未知值只在该 Run 准备时拒绝。恢复、重绑定和历史记录不回填。
- 新路径为 `runtime/mcp/<run-id>/snapshot/canonical.json`，沿用私有临时目录与目录发布；
  新布局不扫描旧 epoch。竞争失败方读取并校验胜出文件，已有快照不覆盖；格式、摘要和冻结恢复保持。
- 并发回归实际复现 Unix `mkdir` 到 `chmod` 之间的权限窗口；既有目录准备函数改为创建时设置
  `0700` 并复核权限。只在目录提交竞争失败后复用胜出文件，不掩盖本次写入或同步错误。
- Grok 的生成与清理共用新前缀常量，沿既有 Adapter 初始化门禁执行。旧插件目录不动，
  正常 Host 生命周期与复用保留，清理失败仅影响对应可选 Runtime 子系统。
- Contract 与外部 MCP 架构不变量同步；不新增迁移、注册器、后台服务、租约或数据库字段。

验证归属：

- 扩展既有 Context MCP 恢复 owner：真实创建与 Manifest 持久化、旧布局缺标记、新布局、数据库重开、
  跨 epoch、未知布局拒绝、冻结材料丢失和隐藏 staging 回收；SQLite/文件边界不能由纯解析测试代替。
- 扩展既有 Runtime rebind、MCP epoch 复用和 Grok 插件生命周期 owner；保留其原有权限、凭据、
  原生配置与旧布局断言，新增 Grok Adapter 初始化接线与旧前缀保留检查。
- 原 Pi optional-storage owner 扩展为 Pi/Grok 矩阵，并更名为
  `private_storage_failure_is_isolated_from_core_and_peer_runtimes`：保留失败隔离，补齐健康子系统
  不重复初始化、失败后原进程重试和恢复健康；没有新增可选服务或失败全局升级。
- 既有 Node `optional startup failures` 进程矩阵增加 Grok 的 `external-mcp` 非目录故障；
  用真实隔离 Core 验证 authority ready、业务 RPC 与同进程恢复，不调用真实模型。
- 唯一新增 `concurrent_run_snapshot_publishers_reuse_one_complete_winner`，位于 `extended-tests`：
  两个文件发布者必须读到同一完整快照；原先只存在顺序 epoch 复制 owner，不能证明并发原子发布。
  只创建私有临时文件，不使用数据库或真实 Runtime；同时验证损坏胜出文件和错误 Run 身份拒绝。
- 最小命令：`cargo test -p rovai-core --features slow-tests --lib mcp`、
  `cargo test -p rovai-core --features slow-tests --lib rebind`、
  `cargo test -p rovai-core --features slow-tests --lib private_storage_failure_is_isolated`。
  另运行 `pnpm test:core-startup`、默认 workspace、扩展回归与通用文档门禁。
- 上述三个定向 Rust owner 分别通过 39、5、1 项；`pnpm typecheck` 与 `pnpm test` 通过，
  包括 Vitest 3005 passed / 2 skipped、Node 358 passed / 2 skipped。
- `pnpm test:rust:extended` workspace 1075 passed / 8 ignored；`pnpm test:rust:pr` workspace
  477 passed / 1 ignored。ignored 均为既有用例。
- 真实隔离 Core 的新增 Grok 启动故障、业务 RPC 可达及同进程恢复场景通过。完整
  `pnpm test:core-startup` 为 7 passed / 6 failed / 1 skipped；未修改基线的独立源码归档构建
  为 6 passed / 6 failed / 1 skipped，复现相同五个叶子失败与一个父测试失败：原生 sandbox
  Probe 未生成结果、Skill 故障夹具未降级、两个已移除的 `camp.composerDraft` RPC，以及旧 Runtime
  environment settings 接口。没有修改、跳过或移除这些既有测试，不将整套启动验收记为通过。
- `cargo check --workspace`、`cargo fmt --all --check`、`git diff --check`、`pnpm docs:test`、
  `pnpm docs:check` 和以本节基线为 `DOCS_BASE_REF` 的 `pnpm docs:check:ci` 通过。
- 初次交付状态：`ready`。提交并推送功能分支，保留该 worktree 供后续评审；按当时 User 偏好不自动创建 PR。
  未调用真实 Grok 模型、未做 Windows/Linux 实机验收，也未合入或安装日常 App。
- 后续 User 明确授权创建 PR、合入 main 并安装本机 App。整合主线 `71f915be4` 时只需合并新增文档章节，
  保留双方记录；本次生产代码没有冲突。安装遵循 daily 构建、隔离验收及非终止交接流程。

## TRAE ACP 错误详情（2026-10-22）

- 基线为 `bdd13d20fa95178d5a8687392ab17435c2d75daa`。
- 只读核对同一原生 Session 的两次 `task_complete.error.message`，均包含个人配额耗尽详情；
  Rovai 的持久 failure 与 input rejection 只保留 `ACP error -32603: Internal error`，详情在 Core 内已丢失。
  不把这些私有 Session、Run ID、业务输入或原始日志提交到仓库。
- 使用已安装 TRAE 0.209.1，在独立 `TRAE_HOME`、项目与临时目录中运行 ACP 探针；仅使用合成认证，
  OS sandbox 禁止网络与日常目录写入。`session/new` 的原生错误为
  `{code:-32603,message:"Internal error",data:"Trae CheckLogin failed before model fetch: …"}`。
  这证明当前版本返回字符串 detail；没有重新调用真实模型，也未捕获历史配额失败的完整 ACP wire。
- `AcpRpcError::from_response` 兼容字符串 `error.data` 与既有 `error.data.error`；复用统一脱敏、
  去重与长度限制。共享 Prompt/RPC 路径保留详情；原生会话、输入接受判定、retryable 门禁及旧 Run 保持。
- 扩展既有 `acp_rpc_error_keeps_only_allowlisted_bounded_fields` 的类型与清洗矩阵，
  以及 `prompt_error_after_activity_keeps_input_accepted_while_early_rejection_does_not` 的
  两种格式、activity 前后和 input rejection 详情；不新增、删除或停用 Rust 测试函数。

验证：

- 修复前新增字符串 case 失败：实际只有 `ACP error -32603: Internal error`；修复后解析 owner 通过。
- 合成 ACP 进程 owner 的四种格式／activity 组合通过；统一 Runtime failure 的 5 项分类与清洗测试通过。
- `pnpm typecheck`、`pnpm test` 通过：252 个 Vitest 文件、2857 项通过、2 项跳过；后续 Node 套件
  357 项通过、2 项 Windows 专用验证跳过。
- `pnpm docs:test`、`pnpm docs:check` 与使用真实基线的 `pnpm docs:check:ci` 通过。
- `pnpm test:rust:pr` 默认 workspace 回归通过：474 项通过、1 项既有 ignored；
  `cargo fmt --all --check` 与 `cargo check --workspace` 通过。未执行全量 extended/slow-tests。
- 已完成验证，进入 PR 与 main 合入流程；合入后清理独立 worktree。日常 App 未安装此修复。

## Claude 执行结束后的失败收口（2026-10-20）

User 报告 Claude 子进程已退出、Run 长期运行中且后续消息排队。当前源码核查发现：
`execution_lease_expires_at` 只在领取时写入，没有周期续租，因此它和 `agent_run.updated_at`
都不能单独作为执行器失联时间；Claude Adapter 已监听进程退出并限制退出后的输出收集。
但 stdin writer、退出后输出收集和进程等待的部分普通错误返回后，已绑定的 handoff 会使
上层提前返回，跳过 Run 失败结算。现场尚缺可追溯构建身份、Core 错误链与进程退出码，
不能认定该报告命中此分支，也不能仅凭会话没有 error 或系统没有 crash report 排除原生错误。

分支 `rovai/fix-claude-ended-run`，基线 `1da9da7ccafa8fc896ca82958029c0f48770c41f`。
复用现有 Adapter result、Runtime loss 和 cleanup worker：内部 `ClaudeCodeRunEnded` 只标记
已返回结果的 worker，不标记仍可能运行的 caller-abort 或结果通道意外丢失。可信原生终态继续
走原有结算；没有可信终态且 handoff 已绑定时，按 Run/epoch 收口 unknown input。保留精确
取消、计划关闭、旧执行隔离与后继 FIFO，不增加租约轮询、运行时长上限、重放或新的持久状态。
这是实现对齐现有恢复合同的局部修复，不新增 Version Decision、协议、Schema 或模型上下文。

回归 owner：

- 既有 `claude::tests::output_failure_terminates_the_still_running_process_before_cleanup`
  增加内部结束标记断言，验证真实协议进程的错误保留原公开原因且能传递 worker 结束证据。
- 新增 slow owner
  `application::tests::ended_claude_run_fails_unknown_input_before_releasing_queued_delivery`，
  使用既有隔离 Core/SQLite fixture 验证 bound handoff 下的普通错误不夺取 owner、已结束错误
  结算为 `accepted_input_outcome_unknown`、输入不重放、cleanup 前不领取、确认后单次领取与迟到
  结果 fencing。Adapter owner 无法观察持久队列；domain owner 不经过 Core 的错误路由，因此需要此
  跨模块 owner，不增加平行 Runtime/网络夹具。
- 最小命令：
  `cargo test -p rovai-core --lib --features slow-tests ended_claude_run_fails_unknown_input_before_releasing_queued_delivery`。

47 项定向 Rust 回归通过：上述新 owner 1 项、Claude Adapter 34 项、现有 Runtime loss owner
1 项、Planned Shutdown 11 项。`pnpm typecheck`、`pnpm test`（Vitest 2801 项及 Node suites）、
`cargo fmt --all --check`、`cargo check --workspace`、`pnpm docs:test`、`pnpm docs:check`
及使用上述基线的 `docs:check:ci` 均通过。

首次默认 Rust 回归为 427 passed / 1 failed / 1 ignored；失败是兼容性文档摘要常量与当前文件不符。
在未修改的基线以 `platform_evidence_revisions_bind_their_frozen_source_bytes` 单独复现同一失败。
主线 `5c70ee814` 更新 Qwen 问卷证据后遗漏了摘要同步，本分支将该常量同步到实际文件 SHA-256，
不改变准入集合或任何资格测试断言；作为独立修正提交。重跑 `pnpm test:rust:pr` 通过：
workspace 共 474 passed / 0 failed / 1 ignored；保留原有手动验收跳过项。
本次不启动真实模型、不修改故障电脑或日常实例数据。

User 后续授权 PR 到 main 并合入。交付前同步主线
`923f9919b669b5d0c5fba8654f852106806deae0`，采用其最新兼容性证据摘要；最终相对 main
不再修改平台准入常量。仓库规范与需求一致性两路静态审查均为 0 项 findings。
交付与最终检查状态见 [PR #834](https://github.com/murray17/rovai-ai/pull/834)。

后续现场报告（2026-10-20，User 转述；未取得原始数据库和日志独立复核）：

- 故障机报告 Rovai App/Host `0.4.14`、实际运行的 Claude Code `2.1.212`；故障窗口为
  `07:33:30–07:42:07 UTC`。App/Host 版本号尚不能唯一映射构建提交；现场报告 Core/Host
  在此窗口没有退出、重启或计划关闭迹象。
- 数据库副本显示旧 Run 为 `running`，输入为 `accepted`，
  `accepted_at = resolved_at = 07:33:36.916 UTC`，错误字段和取消请求/确认字段均为空。
  `resolved_at` 在输入接受时写入，不证明模型完成或 Run 已结算；取消字段为空也不支持
  “已进入 cleanup、只是确认迟到”的判断。
- 现场未保留 Core stderr，Claude 的实际退出码/信号未知；当前无残留进程不能证明退出时刻
  没有子进程持有输出管道。会话停在工具成功输出、UI XPC 连接活动均不能唯一定位退出原因。
  结论保持为“已接受输入的 Run 未写入终态，症状与本次修复路径一致但未确认命中”，不把
  “跳过失败分支”或“执行器失联”提升为现场已证事实。
- 修复后的复现不能要求旧 `preserving unresolved accepted input` 日志作为成功判据：
  已标记的结束错误会在打印该行之前结算。应保留新 Run/epoch、构建身份、
  `last_error_code`、`last_error_details_ref` 和 `agent_run.failed` 事件的 `errorDetail`；
  对本次路径预期为 `accepted_input_outcome_unknown`，错误链含
  `Claude Code managed run has ended` 及底层原因，再核对清理请求、确认和后继领取。
  这仍不能保证取得每种底层退出的实际退出码。
- 当前基线已有精确 Stop、Core 重启恢复与 cleanup 路径；本次补的是运行期间特定错误返回后的
  失败收口，并非新增全部回收能力。现场恢复需等待旧执行清理确认；后续复现须使用新的明确
  输入，先核对原任务已产生的效果。日志持久化开关未包含在本补丁中。

## 四适配器原生问卷（2026-10-20）

按 User 确认的四适配器范围在独立 worktree 实施。启动参数、接收端问卷分流、Host 兼容、
未承接问卷终态与测试证据统一记录于[原生问卷验证](native-questionnaire-verification.md)。
不改 MiniMax 用户配置，不扩大到 Codex 或其他适配器。

后续按 User 范围仅补 Qwen `--exclude-tools=ask_user_question` 与 Host compatibility，
保留既有问卷取消兜底；Kimi 仅核实 Skip/取消不终止原生执行，未改策略。
增量版本、生产路径与门禁证据见同一验证记录的 [Qwen 增量](native-questionnaire-verification.md#qwen-启动禁用增量2026-10-20)。

本轮按 User 授权禁用 ZCode、OpenCode V2 的问卷工具，生产改动限于原生配置和 Host compatibility。
不增加通用交互取消、Run 终态或重放处理；保持 v1.72，不新增 Version Decision。
基线、worktree 和验收见 [ZCode/OpenCode 增量](native-questionnaire-verification.md#zcodeopencode-v2-禁用增量2026-10-20)。

## Antigravity 长任务与工具收尾（2026-10-19）

验收基线为 `90b4f46b458943170a1f1541cb2928f320db311c`。
真实 agy 1.4.2 复现中，短请求与多工具请求完成；长请求在第六轮工具未收口时结束，Run 总计 311.7 秒、
输入准备后 300.7 秒，后端错误地呈现成功。该五分钟复现没有直接出现空正文，不能与原用户反馈混为同一次证据。
[上游 1.1.28](https://github.com/google-antigravity/antigravity-cli/blob/main/CHANGELOG.md#1128) 明确
超时返回部分结果并成功退出；[1.2.6](https://github.com/google-antigravity/antigravity-cli/blob/main/CHANGELOG.md#126)
已默认不限时，但旧适配器的显式 `5m` 覆盖了该值。

生产改动为 `--print-timeout 0`、精确原生 stderr 超时识别及共享终态工具投影。没有数据库迁移、
模型输入或原生配置更改；没有取消初始化、停止与清理期限。缺失工具结果显示未知，底层 Evidence
和迟到结果保持。保持 v1.72；局部可逆修复不新增 Version Decision，当前合同、架构和 UI 同步；
Runtime Activity 映射、准入资格、根 README 和文档路由保持。

Rust 扩展既有 `structured_runtime_failure_preserves_sanitized_provider_detail` 进程 owner，覆盖零退出
部分文本／空白文本超时及原有配额失败脱敏；现有工具生命周期 owner 同时验证无限时参数与非致命警告。
没有新增或退役独立 Rust 测试。最小回归为 `cargo test -p rovai-core --lib antigravity::tests::`。
原有人工 smoke 新增显式 `ROVAI_ANTIGRAVITY_LONG_TURN_SMOKE=1` 入口，以真实适配器顺序执行八次 40 秒只读命令，
不进入普通测试。UI 在既有分组 owner 和生产 ThreadWorkspace 浏览器 fixture 中验证三种终态与展开状态。

真实适配器长任务使用 agy 1.4.2、原生默认模型，在独立临时 workspace 和日志目录执行，367.81 秒后
返回 `AGY_LONG_TURN_OK`；跨过旧期限并保留正常最终结果。未启动第二个 Core 或修改日常 App 数据。
第一次人工验收沿用了旧 CoreEnforcedV1/read_only 配置，会强制 plan 模式，在 63.94 秒返回空正文；
它不是长任务通过证据，也说明空正文不能一概归因于五分钟时限。本次只对有明确超时证据的结果重新分类，
其他空正文仍诚实失败；长任务 fixture 已使用当前 RuntimeManagedV2 权限语义。

提交前定向 Antigravity 回归 16 passed、1 项人工 smoke 默认 ignored；默认 Rust workspace、
`pnpm typecheck`、`pnpm test`（2798 项 Vitest、后续 Node 357 passed／2 个平台 skip）、
`pnpm build:desktop`、真实 base SHA 的 `docs:check:ci`、Rust 格式与差异空白检查均通过。
生产 ThreadWorkspace 浏览器验收覆盖日夜主题 × 底部／Inspector／Mobile，三种 Run 终态均无悬挂
工具转圈，成功结果与展开状态保持；两轮截图检查确认结果未知图标可见。Impeccable 本次目标静态检查无发现。

## Pi 接收容量与连接失败原因（2026-10-14）

User 确认优先修 Pi 接收容量及错误类型，采用单帧默认 64 MiB。基线
`7a40768ccded50af6e4ec062d355f17e6efc3337`。该次验证采用 [Runtime Launch v63](../../contracts/runtime-launch-and-verification-v63.md)。

- 触发证据：Pi 1.1.0 的图片 read result 在 content 与 structuredContent 重复 base64；
  本次 1,860,849 字节 GIF 返回的 RPC 事件约 4.73 MiB，超过原 4 MiB 接收限制。
- Pi 入站改为 64 MiB，保持读取时的有界检查；出站 4 MiB、stderr 64 KiB 及其他 Adapter 不变。
  错误通过 typed cause 传到 pending command、Host 退出事件与受 Run/epoch 保护的 loss 事务。
  公开 detail 仅含安全原因/字节数，非法记录诊断不复制正文。
- 内部 unknown-outcome 代码、禁止重放、终态 fencing、Fleet 停止/reap 与 Single Chat 取消保持。
  无数据库迁移、头像修改、上下文格式变化或 App 安装。

测试归属：扩展既有 JSONL parser owner，保留 Unicode 分隔符并增加跨块、CRLF、EOF 和 64 MiB
临界输入；扩展既有 Runtime loss owner 检查持久原因、accepted/unknown、不重试及旧代次/已知终态；
扩展 Single Chat 原 policy/restart owner 验证 Snapshot 仍显示当前回复已取消，安全原因保留在 Run 记录。
新增 `pi::host::tests::inbound_image_frames_preserve_host_health_and_typed_loss` 作为管道/Host seam owner：
修复前大于 4 MiB 的合法图片事件杀死 reader，原 parser owner 不能证明 Host 健康、pending RPC 和
退出事件的原因传递，既有 Host fixture 只拥有会话切换与 abort correlation，因此复用 fixture 增加一个
独立扩展层 owner；精确尺寸矩阵仍只由 parser 拥有。

最小验证命令为 `cargo test -p rovai-core --features extended-tests --lib -- pi:: runtime_loss_settles_uncertain_input_and_fences_old_or_terminal_executions built_in_policy_is_closed_and_runtime_loss_cancels_only_the_reply`。
本机验证结果：

- `cargo test --workspace`：471 项通过、1 项既有人工 Runtime smoke 忽略。
- 上述定向扩展层命令：27 项通过、1 项既有 Pi Machine Ready smoke 忽略，包含新增管道 owner、
  64 MiB 精确边界、RPC 原生拒绝/协议错误/EOF、持久原因和 unknown 输入保护。
- `cargo fmt --all --check`、`git diff --check`、`pnpm docs:test`（10 项）、`pnpm docs:check` 与
  相对上述基线的 `pnpm docs:check:ci` 通过。

User 于 2026-10-14 要求合入 PR #743。合入前同步主干 `321cffdc0a21ef0a2c6b1721e0f75bd430477e8e`，
仅版本概览的并列新增段落发生冲突，两项记录均保留；七个 Rust 文件相对新主干的修复与原提交一致。
同步后再次通过默认 Rust 471 项、定向 27 项，以及格式和通用文档门禁，既有人工 smoke 仍忽略。
验证使用隔离临时数据库及合成 Pi 管道，不启动日常 Core、App 或真实模型。

## 2026-10-10 受管原生自动记忆

按 User 最终确认，仅调整 Claude/Codex 启动配置：保留 Claude settings 文件运输、Fast 三态与 Bootstrap，
在私有 settings 和最终子进程环境中关闭自动记忆；Codex App-Server 无条件携带三个关闭参数。
Host 固定策略修订与 Native Binding 兼容性分离，正常替换后继续原 ID Resume。
不改 Windows shim、数据库、配置管理或其他 Adapter；既有 Runtime failure 不静默降级。

复用现有命令、文件生命周期、Thread、Fleet 与失败测试 owner，未新增 Rust 测试函数；Windows Full check
补入已有 Claude 扩展测试。隔离对照和实际 Core 执行证据、基线失败、平台边界见
[原生自动记忆验收](../../research/native-auto-memory/verification-2026-10-10.md)。
这是固定启动策略的局部实现，未新增通用策略体系或改写历史决策。

## 2026-09-30 Claude Code 原生双向审批

PR #592 的审批通道替换为 stream-json 输入/输出和 stdio 原生控制请求。删除审批 command Hook、专用 IPC
与完整输入匹配缓存；按 request_id 回填、按 tool_use_id 结算。Action/Approval 与历史数据复用既有表，
用户配置冻结，Fast settings 和 `rovai send` 业务 lease 保留。stdin 在协议初始化后投递任务，在末轮
结果与 Session idle、无未决请求/任务后关闭；异常有界清理。合同与理由见
[Runtime Launch v45](../../contracts/runtime-launch-and-verification-v45.md)和[V1.72-D06](decisions.md#v1-72-d06)。

原 2026-09-29 的 CLI 2.1.274 Hook Smoke 和组件夹具已不构成本实现验收证据。当前原生协议的确定性、
真实 Core 与实际 Desktop 点击验收如下；完整回执见[Runtime 兼容性清单](../../runtime-compatibility.md#claude-code-原生双向审批2026-09-30)。

| 验证 | 结果与边界 |
| --- | --- |
| 控制协议确定性矩阵 | `cargo test -p rovai-core --features extended-tests --lib claude` 44 项通过、1 项人工目录 Smoke 忽略。初始化失败、模式漂移、缺少可靠工具 ID 拒绝；256 次普通工具后仍审批；相同命令的并发请求按独立 ID 回填；取消/断线撤回已排队允许；长审批/后台任务暂停计时，两个官方任务终态形态解除跟踪；多结果与 idle 联合决定 stdin 关闭 |
| 既有 Action 事务 | 慢速 native-resolution owner 1 项通过；在原 SQLite fixture 内覆盖已交付响应的 ACK，以及 Codex/Claude 未决 Approval 取消、实际 Runtime 来源署名 |
| 真实 Core 审批 | CLI `2.1.280`，冻结 `acceptEdits`；允许一次后真实发送并根据工具结果结算，拒绝后无消息/回执，待审批取消为 `not_executed` |
| 完整 Claude 回归 | `ROVAI_CLAUDE_APPROVAL_SMOKE=1 node scripts/smoke-claude-runtime.mjs` 通过；新 Session 与同 Session resume、Runtime model、文本、工具输出、真实 Edit mutation、取消进程树及允许/拒绝/待审批取消均覆盖。多结果末轮输出与用量保留由上述 reader 确定性测试拥有 |
| 实际 Desktop 点击 | 真实 `pnpm dev`，隔离 userData/Skill Library/MCP；实际点击 Dock 的允许与拒绝，直接核对 Core Native Session binding 事件相同、两次 Shell canonical argv 完全一致、Action digest 相同但 Action/request digest 独立，分别真实发送和无新增消息/回执。保存四张截图与结果 JSON；这次未打包或安装日常 App |
| TypeScript / JavaScript 回归 | `pnpm typecheck`、`pnpm test` 通过；Vitest 222 文件/2376 测试，Node 业务协议 328 通过/2 跳过，文档治理 10 项通过 |
| 默认 Rust 门禁 | `pnpm test:rust:pr` 本机 394 通过、1 失败、1 忽略；失败仍是未改动的 `database_admission::tests::read_probe_tolerates_only_a_new_empty_wal_not_authority_changes` 对已有 `com.apple.provenance` 的假设，后续 workspace target 被该失败阻断。未删除、禁用或修改该测试 |
| Rust 后续目标补充检查 | 显式 `--skip database_admission::tests::read_probe_tolerates_only_a_new_empty_wal_not_authority_changes` 后，workspace 共 438 通过、1 忽略、1 过滤；Core bin、CLI、Host、Web 和 doc-tests 均完成。最终 compatibility source digest 的独立定向测试通过；这不改写默认门禁失败结论 |
| 文档治理 | `pnpm docs:test`、`pnpm docs:check` 和真实 PR base `cb9cd309593cc9403cddd25ce9cf0a114863063a` 的 `docs:check:ci` 通过 |

推送 `7f14abae` 后同步主线 `a39cf861`（#593 执行文案与 #594 Agent 指令英文化）。唯一冲突位于当前版本
概览，保留两项交付与各自生效边界；原生控制生产路径没有冲突。合并后 `pnpm typecheck`、
`cargo check --workspace`、44 项 Claude 定向回归（另 1 项人工 Smoke 忽略）及以
`a39cf861d8f2dd8db4f78603838d57c131958d2e` 为真实基线的文档 CI 门禁通过。上表完整回归与实际
Desktop 点击证据属于 `7f14abae`，未将主线同步冒充新的实际模型验收。

## 2026-09-30 Claude 原生选项与规则记忆

在主线 `df7f7abd1a43b9e1002d6974e693f79e2f0b0f0c` 上补充原生建议的规则记忆。stdio 请求没有按钮标签数组，
使用本机 Claude Code `2.1.280` 可核实的原生 `Yes`、`No` 和 `Yes, and don’t ask again for: …` 模板。
ACP 原生标签和 Codex 的固定英文决定标签原样展示；Claude 同样不随界面语言翻译。旧 Claude Approval 的两个
中文 host 标签只在展示时兼容，不修改历史冻结响应和 ID。Core 自有审批文案继续按界面语言显示。

有效 addRules/allow 建议分别冻结为记忆选项，原生范围保留在按钮标签，destination 保留在冻结元数据；允许一次不携带权限更新。
记忆决定原样回填 selected suggestion，Claude 负责规则保存与未来匹配；suppression 或无效/未支持建议
不会产生记忆选项。控制 writer 与转换层共用建议准入，只保存未决请求有效记忆响应的 digest，完成、取消和
断线时清理；响应的范围、destination 或 input 改动不能通过校验。当前合同见
[Runtime Launch v48](../../contracts/runtime-launch-and-verification-v48.md)。

| 验证 | 结果与边界 |
| --- | --- |
| Claude 确定性回归 | `cargo test -p rovai-core --features extended-tests --lib claude` 44 项通过、1 项人工目录 Smoke 忽略。扩展既有纯转换及 writer/reader seam owners，覆盖建议精确透传、四种 destination、suppression、重复/无效建议、独立响应 digest、规则范围/目的地篡改、跨请求借用和取消/断线后的迟到记忆写入；原有 256 次普通工具、并发、初始化、多结果和收尾测试保留 |
| 生产 ApprovalDock（`69acb895`，布局调整前） | `pnpm test:approval-dock` 通过；中英文界面均保持 Claude 原生英文，语言切换保留 optionId/digest。Core 标签继续本地化，其他 Runtime 标签保持原样。当时记忆 scope 可见且作为无障碍描述，长规则在桌面与手机换行，44px 控件、完整请求和队列焦点边界保留；后续展示收敛见下节 |
| 类型与格式 | `pnpm typecheck`、`cargo fmt --package rovai-core -- --check` 通过 |
| 真实 Desktop 点击 | CLI `2.1.280 (Claude Code)`、冻结 acceptEdits，独立临时 userData/Skill Library/MCP 与 Git 项目；依次实际点击 Yes、No、记忆，Action 分别 succeeded/not_executed/succeeded。三个相同命令的请求与 Action ID 独立，使用同一 Native Session；允许与记忆各有对应 Run 的 Core receipt 和 exact message，拒绝均无发送 |
| 原生保存与后续执行 | Claude 写入隔离项目 `.claude/settings.local.json`，allow 数组仅含本次选中 `Bash(rovai send *)`，无 bypass 模式。第四个 resumed Run 没有新增 Approval，仍产生独立 Core send receipt 与 exact message；结果 JSON、七张真实截图和 native button source 证据保存在任务附件中 |
| UI 检查 | 对三个改动 UI 文件执行 Impeccable detector，文件中 116 项既有报告，本次改动行零命中；结合生产桌面/手机截图人工核验，未新增忽略规则 |

首轮真实记忆点击发现旧 writer 只允许不带 updatedPermissions 的响应，导致批准后的投递失败、Action unknown，
验收在 240 秒上限内失败并清理隔离进程。保留失败证据后补齐精确建议 digest 校验，再以全新隔离环境完成上表
全部真实点击与第四轮发送验收；没有用旧允许/拒绝结果代替记忆证据。本补充只验证开发版，未重新打包或安装日常 App。

## 2026-09-30 审批选项展示收敛

按用户确认去掉左下方配置文件与 destination 说明，移除记忆选项独占整行的包装。Desktop 和 Mobile
共享按内容宽度排列、空间不足自然换行的选项区；Claude 三个选项放得下为一排，放不下为两排。
原生英文标签与其中的规则范围完整保留，Mobile 控件保留至少 44px 触控区域。冻结 optionId、响应 digest、
规则保存和审批投递不变；本次只调整展示及既有验收夹具。

`pnpm test:approval-dock` 通过：无 Core/Runtime 的隔离生产组件在桌面宽屏与 430px 手机视口为一排，
375px 手机视口为两排；长标签、配置文件说明隐藏、原生决定身份、实际按钮点击与长选项列表滚动均通过。
`pnpm typecheck`、`pnpm docs:test`、`pnpm docs:check` 与真实分支基线 `df7f7abd` 的文档 CI 门禁通过。
上节 Claude Code `2.1.280` 真实 Desktop/发送证据属于布局调整前的 `69acb895`，不作为本次新布局的实际 Runtime 验收。

## 2026-10-06 Codex Host 失败恢复

基线为 `4099bc3843eb3b6bdbe51d9bb09c3df2fdc2d347`。
本次不需要主线先行治理提交；状态与验证以本节和分支最终提交为准。

- `application.rs`：原生终态与业务交付分别判定；成功先做安全释放，失败事务建门禁后交既有 worker；未确认回收不解锁。
- `runtime.rs` / `delivery_queue.rs`：复用现有清理意图、ACK 与 claim 事务；新增内部显式需要清理的终态入口，保留原生来源。
  输入未知的 Codex 失败接入既有 abortive settlement，默认轮换原生绑定。
- `codex.rs`：进程先交 Fleet，再 initialize / account / model 验证；显式释放策略；thread/resume 校验 ID，不隐式回退空 Thread。
- `runtime_fleet.rs`：四种释放结果、迟到检查防止误停后继、停止未确认保留租约/容量；现有 owner record 延长到数据库清理 ACK，
  记录 Run/epoch 与停止回执以支持重启对账。没有新增认证、调度、恢复管理器或后台健康轮询。
- `runtime_failure.rs`：仅可信 Codex 失败对象进入结构化优先分类，认证拒绝不等于未登录。

测试 owner 与准入：扩展 Codex 真实 Host 验证 fixture，初始化/认证/模型失败均断言零正文和已回收；新增假 Runtime
进程测试拥有 warm→失败→换 Host→精确冷恢复的跨进程合同，覆盖失败前/后更新假凭据。原生状态和错误分类矩阵由
小型 parser/policy 测试拥有。复用 Fleet 清理超时及 runtime 未知结果测试，补齐回收回执跨重启的唯一 owner。
Core 并发 seam 测试实际执行终态事务、Delivery claim 和带停止屏障的 Fleet worker，验证已排队输入不被领取，
且无关会话能推进；这一竞态不能仅用纯函数或源码字符串测试证明。

Adapter 审计：

| Adapter | 状态 | 本次结论 |
| --- | --- | --- |
| Codex | 已接入，受控验证通过 | 本次闭环范围；不操作日常故障会话 |
| ACP | 已审计，发现缺口，未接入 | prepare_agent_run_terminal_visibility 在持久终态前释放；多数 Adapter 仍申请 Reusable。ZCode 后台任务归属必须单独处理 |
| Pi | 已审计，发现缺口，未接入 | 失败已有 Stop 路径，但仍以业务输出判断完成且忽略清理结果；需独立接入原生终态策略 |

验证命令与证据（macOS arm64；`slow-tests` 包含 `extended-tests`）：

| 命令 / filter | 结果 |
| --- | --- |
| `cargo fmt --all --check`、`cargo check --workspace` | 通过 |
| `pnpm test:rust:pr` | workspace 452 项通过；1 项现有人工验证按声明跳过 |
| `cargo test -p rovai-core --lib --features slow-tests codex::` | 24 项通过；1 项真实 Runtime smoke 按声明跳过 |
| 同上 `runtime_fleet::` / `runtime::tests::` / `runtime_failure::` | 分别 23 / 34 / 5 项通过 |
| 同上 `acp::` / `pi::` | 74 / 21 项通过；Pi 真实安装 smoke 按声明跳过 |
| 同上 `native_failure_gates_already_queued_input_until_managed_reap` | 已排队输入、暂停回收、无关 lane、ACK 后单次 claim 通过 |
| 同上 `codex_native_terminal_controls_host_independently_of_business_delivery` | 实际回调覆盖 completed 缺少回复、失败、取消、中断、中间 error、旧终态及绑定保留 |
| 同上 `runtime_cleanup_dispatch_is_non_blocking_and_deduplicated` / `cancellation_covers_launch_without_a_handle_and_has_one_total_deadline` | 均通过 |
| `pnpm docs:test`、`pnpm docs:check`、`DOCS_BASE_REF=4099bc3843eb3b6bdbe51d9bb09c3df2fdc2d347 pnpm docs:check:ci` | 通过 |

状态：ready，独立 worktree 保留供后续审查，下一步为人工审阅远程分支；本次不自动创建 PR。
所有 Runtime 测试使用临时目录、受控假进程和假凭据，不访问用户账号，不重启日常 Core/Host。
真实 Runtime 与 Windows 运行验证未执行；不能将夹具成功描述为故障会话已经现场恢复。

## 2026-10-06 Windows owner record 与重启回执修复

基线 `088fbfc1d3772653c0599cc7fb25491002670428`，继续提交到 `rovai/codex-host-recovery`。
平台为实体 Windows 10 Pro 22H2 x64（build 19045），Rust/Cargo 1.97.1。

- 修复 fresh Fleet owner 目录由普通 mkdir 创建、继承 DACL 导致原子私有写入拒绝全部 Host 登记的问题。
  `runtime-fleet/owners` 使用原生私有创建；已准入 Core 根下的旧目录/JSON 只迁移精确继承的 user/SYSTEM ACL。
  更宽 ACL、未知 owner、reparse 和错误类型继续阻断，初始化错误向 Core 返回，不再静默停用持久记录。
- Windows Managed Process 创建私有、不可继承、禁止 breakaway 的唯一全局 Job；Codex owner record 保存 Job 身份
  和进程创建时间。该轮曾以“Job 消失且根实例退出”补齐重启证明；下节记录 2026-10-07 审查发现及修正，
  此旧推导不再作为当前回收准入。不补杀无关进程。
  当前代际的 Codex bounded reap 等待整个 Job 为空，再写回已回收凭据；回执保留到精确 Run/epoch 的数据库 ACK。
- 兼容边界：旧 `reaped=true` 回执继续有效；旧匿名 Job 的未确认 scoped 记录缺少树退出证据，继续保留门禁。
  本次不凭裸 PID 缺失为这些旧记录补造 ACK，不处理日常故障会话。
- 默认 workspace 首轮暴露既有 Claude permission 夹具将 `/tmp/project` 当作 Windows 绝对路径的问题；改用本机
  临时目录下的绝对路径，保留其原生 request/input/approval 全部正向、拒绝与防串用断言，完整命令重跑通过。

测试准入：扩展既有 `scoped_cleanup_receipt_survives_restart_until_durable_ack`，覆盖真实原生进程的重启回执、
同一 Run 的 live/dead 多记录、PID 身份差异、非法/缺失 Job 身份及旧 epoch ACK。扩展既有 Job 孙进程与 Core
强杀 owner，证明可重新查询的生命周期。新增 `windows_owner_registration_admits_only_private_or_legacy_inherited_storage`
拥有独立的私有目录/旧 ACL 迁移 seam；纯策略测试不能证明生产 Fleet 准备全部父目录、成功私有写入及保留旧回执。
全部进程/文件 fixture 隔离在临时目录，新增 owner 属于 `extended-tests`，没有新增真实账号 smoke 或重复数据库 fixture。

| 命令 / owner | Windows 结果 |
| --- | --- |
| `cargo test --workspace` | 492 项通过，8 项按声明忽略 |
| `cargo check --workspace --all-targets --features slow-tests` | 全部目标编译通过 |
| `cargo test -p rovai-core --features extended-tests --lib runtime_fleet::tests:: -- --test-threads=1` | 23 项通过，含两处缺陷的回归 |
| 扩展 libtest `managed_process::tests::windows_` / `codex::tests::` / `runtime_failure::tests::` | 分别 12 / 21 / 5 项通过；7 个子进程 helper 和 1 个真实账号 smoke 按声明忽略，helper 由 native owner 显式调用 |
| 扩展 libtest 的 Runtime loss/provenance、startup accepted-unknown、network no-replay 与两个 Delivery cleanup gate owner | 6 项精确用例通过，保留 ACK 前门禁及跨 execution-root 隔离 |
| `cargo fmt --all --check`、`git diff --check` | 通过 |
| `pnpm docs:test`、`pnpm docs:check`、以上述修复基线运行 `pnpm docs:check:ci` | 通过 |

本节补充上一节的 Windows 证据；未运行 Windows 11、真实 CLI 账户/计费或日常 App 验收。
当前修补不扩大 ACP/Pi 的原生终态接入范围，也不把受控进程验证描述为用户已有故障会话已经恢复。

## 2026-10-07 Windows Job 回收证明修正

基线 `396c6a01ba1b5594f83e26827f5163238d76bbfe`；User 授权修复、创建 PR 并合入 main。
先合入主线 `520320a8`，保留原生 API 配置与 Fast 初始化改动；主线已使用 Runtime Launch v48，
因此 Codex Host 恢复增量顺延至 [v49](../../contracts/runtime-launch-and-verification-v49.md)，继承完整 v48。

- 删除“Job 名称不存在时查询根 PID”的捷径。Windows 原生 CI 随后在持有同一孙进程 handle 的条件下
  复现 `ActiveProcesses=0` 先于 handle signaled（run `37495892005`，提交 `cd25153a`），因此也撤销
  “重新打开空 Job 即可证明回收”的推导。跨 Core 只接受已有精确 Run/epoch 的持久回执。
- 当前 Windows Managed Process 在空 Job 上绑定私有 IOCP，按去重成员通知保留进程 handle；全部确认退出后，
  最后核对 Job 生命周期总成员数与活跃数，才允许既有 `tree_is_empty()` 成功。丢通知、重复 PID 少计、
  查询未知均保留门禁；通知读取与成员核验均有单轮预算。只增加本 owner 的退出证据，不新增恢复管理器或后台轮询。
- 扩展既有 Fleet receipt owner：即使真实 Job 可查询为空，未持久回执时仍未确认；owner 确认退出并持久回执后，
  关闭 handle 再重启仍可精确 ACK。缺失 Job、根仍活、PID 不存在与复用均不能补造回执。
  既有 Managed Process 孙进程 owner 保持精确 handle，增加首次观察后创建后代、丢成员通知、重复通知与
  非法通知后再次轮询的负向断言；强杀 owner 的实际退出与跨 Core 可用证明分别由两层 owner 验证。
  没有新增或退役 Rust 测试。
- 手动 Full check 增加 `windows-runtime` scope 复用既有 Windows job；显式运行 extended Fleet/Codex owner，
  不以 default-feature 过滤到 0 项的结果替代跨平台验证。

最小定向命令为 `cargo test -p rovai-core --lib --features extended-tests runtime_fleet::tests::`、
同参数的 `codex::tests::`，以及 `cargo test -p rovai-core --lib managed_process::tests::windows_`。
后者仅 Windows 有有效用例；Unix/macOS 限定的冷恢复、初始化零正文与两条 Core 集成用例在 macOS 独立执行。
本轮 macOS 验证：默认 workspace 455 项通过、1 项真实 Runtime 按声明忽略；slow-tests 下 Fleet 23 项、
Codex 24 项通过（另 1 项真实账号 smoke 忽略），两条 Core 原生终态／已排队输入门禁 owner 各 1 项通过。
`cargo check --workspace`、format、文档单测 10 项与以 `520320a8` 为 base 的全部文档门禁通过。
Fleet/Codex 采用独立 CI step，避免 PowerShell 后续成功覆盖前一失败码。Windows 新增句柄边界修正的
两路静态复核已通过；追加修正后 workspace 编译、Fleet 23 项、format 和全部文档门禁再次通过。
上列默认套件、Codex/Core 的 macOS 数量属于追加 Windows 句柄修正前的验证，不冒充后续原生结果。
Windows 原生运行结果归档于 [PR #652](https://github.com/murray17/rovai-ai/pull/652) 的检查记录；
既有 Windows 10 的 492 项结果只覆盖上一节提交，不能代替本轮修复。本轮不运行真实账号或日常 App。

## 2026-10-08 Cline 原生认证简化（User 89）

- 删除 `cline_hub/auth.rs` 的认证选择/白名单/字段准入/Provider 投影与 `NativeAuthLease`。
- Hub 与显式登录统一直引原生源，保留普通环境；账号与 BYOK 均按 Fleet 复用、回收及并行。
- 当前 Provider 的非挥发配置参与兼容性；缺可读账号标识不阻断，轮换及无关 Provider 更新不重绑。
- 登录 completed 改为原生命令流程完成；零模型检查 authenticationStatus 保持 unknown。
- 原生匹配回复 `ok:true / finishReason:error` 也进入已有脱敏错误分类，输入不重放。
- 代码、真实负例、账号 warm/双成员并行、BYOK 和 App 结果见
  [本轮报告](../../research/cline-runtime/native-auth-warm-parallel-2026-10-08.md)。
- 无 schema 或其他 Runtime 改造，保留 Preview；首次完整授权、真实刷新和外部并发刷新未验证不再封禁普通执行。

## 2026-10-08 Cline 官方 ACP 与 Hub 完整退役（User 95）

- 接回共享 ACP Client/Host/Fleet、诊断、事件、权限、load 重放隔离与工具解码；无版本或认证字段门槛。
- 删除 Hub 模块、类型、WebSocket 依赖、登录 UI/IPC、全部 Hub/shim 实验入口；Pi 结算与共享进程能力保留。
- 原生认证源直引，无凭据副本。冻结 Bootstrap 使用成员 Host 不可变原生文件 Rule，普通 warm 和并行不依赖认证类型。
- 旧 Binding 按共享不兼容替换，公开历史及原生历史保留，旧输入不自动重发。
- 当前安装 3.0.3 广告 loadSession 却返回 -32601；cold 真实验收不通过，不能沿用 Hub 结论。
- 合同/Architecture/Context/当前导航已更新，历史报告固定退役前复现链接；当前验收见
  [ACP 退役报告](../../research/cline-runtime/acp-retirement-2026-10-08.md)。后端切换不改变其他 Runtime 合同；主干分叉数据由 186/187 汇合到 schema 137，current_version 不变。

## 2026-10-08 主干 schema 135 与 Preview 合流

- 保留 main 的 Mission 原子保存、结构化提及、Pending 首发邀请和续做修复。
- Migration 184/185 的双来源由完整 schema 识别，186 汇合 Runtime catalog/续做，187 保留或回填 Mission 描述到 schema 137。
- 扩展已有 `runtime_catalog_migrations_preserve_rows_and_roll_back_with_their_receipts`，覆盖 main/135 结构化 Atom、部分结构拒绝、失败回滚和重开库；保留 Mission 描述及 continuation 的原 owner。未新增平行测试体系。
- 主干 Runtime Launch v53 和 D17/D18 保留原编号；本分支决定顺延 D22–D30，现行后端由 v54/D30 拥有。

## 2026-10-08 官方 ACP 切换交付

- 最终实现 `9b8fa131`：共享 ACP 69 项、Fleet/Pi/进程与迁移 owner、Rust workspace/all-feature 编译、前端类型及 2611 项测试通过。
- Windows runner 对该提交执行 workspace/all-targets 编译通过；macOS arm64 App 签名与真实账号/BYOK 主路径通过。
- 打包账号 6 成功 / 1 预期取消，独立双成员并行、同 Host warm、审批与取消后继续成立；BYOK 打包 first/warm 两轮通过。
- 无凭据诊断返回原生 authentication_required，未自动登录。3.0.3 load 广告与实际不符仍是明确 native cold 缺口，ACP compact 不宣称修复。
- 最终边界、负例、真实/模拟验证区分和公开证据见 [ACP 退役验收](../../research/cline-runtime/acp-retirement-2026-10-08.md)。PR #662 更新后保留未合并。

## 2026-10-09 headless 候选与最新主干合流（User 101）

- headless 显式 A→B→A 同 Session 与 System Mod 已由实际 1.66.0 和官方 1.79.1 对照验证；
  普通写入仍受原生 print permission gate 阻断，生产保持 ACP，不把全权限 Mod 实验冒充普通审批。
  真实 BYOK 四次成功、一次预期取消及无模型覆盖的差异见[专门报告](../../research/command-code-runtime/headless-resume-2026-10-09.md)。
- 合流 main `81f8b1fc`，保留 Mention v33、DSH 原生/Web 模型来源与 Windows Job 当前活跃数清理。
  共享 ACP 同时保留本分支 Session permissions 和 DSH 来源字段，Cline 保持隐藏。
- 保留主干 D19–D21；本分支当前版本决定顺延 D22–D31，仅调整追溯链接，不改变已接受的语义。
- 两种 receipt 187 按真实格式识别，189/schema 139 收敛；原有 184–188 兼容与收据保留，
  既有 Mention 迁移 owner 扩展两种来源、部分结构、失败回滚及冻结证据保留。

本地合流验证：默认 Rust workspace 465 通过／2 人工 Smoke 忽略，共享 ACP 69 通过／2 人工 Smoke 忽略，
Claude 34、DSH 5 与模型目录 owner 通过。前端类型、239 文件／2615 Vitest、339 Node 测试、文档门禁
及桌面构建通过。Mention 两来源／回滚／旧收据保留与修正后的 v104/v105 fixture 定向通过。
这些检查不新增 headless 产品准入，也不代替 Windows runner 或真实打包模型验收。

## 2026-10-09 headless 退役与两个 ACP 暂缓公开（User 105）

- 删除 Command Code headless Rust transport/activity、五个专属 Rust owner、两份 Python 探针及模型对照中的 print 请求；ACP/RPC 探针继续保留。
- Cline 与 Command Code 官方 ACP、System Rule/Mod、权限、工具、恢复、共享 Fleet/进程及历史身份保留；Command 撤回 macOS arm64 Preview，与 Cline 一样全平台 NotQualified。
- 可见目录统一隐藏两者，覆盖设置、新手引导、队员/Skill 选择、安装引导和监控筛选；保留既有 Run/用量标签与配置，无数据库迁移。
- 已知缺口分别记录于兼容性清单与两份研究索引。已删代码链接固定到 `2b9a2dbaf8d4312c2f539c91a1aa500c1e5c279e`，失败证据未删除。
- 本轮不发送真实模型请求，不升级 Runtime、不运行 headless、不恢复 Hub，不触碰用户凭据或原生历史。
- 首轮验证：Rust workspace 462 passed / 1 个人工 Smoke ignored；相关 Renderer 5 文件 213 项、TypeScript、两个 System Hook Node 测试、文档 10 项及版本/治理门禁、格式检查通过。
- 合流 `3a83b2b7`（DSH 目标模型思考选项）时保留两套独立语义：Cline/Command 原生默认哨兵与 DSH 目标选项；没有扩大 headless 范围或恢复公开入口。
- 合流后前端 239 文件 / 2615 项、typecheck、共享 ACP 69 passed / 2 个真实 Smoke ignored、Command 专属 1 项、Cline 专属 3 项、Adapter 25 项通过；桌面/Web 构建和隔离 Electron Runtime Picker（实际菜单隐藏、键盘、IME、双主题/尺寸、DSH 目标选项）通过。
- 扩展平台证据 owner 首次发现兼容清单新增说明后摘要未同步；按原合同更新当前 register digest，不增加任何 Runtime 的资格，随后复验。用户凭据、原生历史与日常安装没有改动。
- `562e1bb4` 的默认 workspace 462/1、平台 5 项、CI 与 Windows all-targets 编译通过。检查期间再次合流 main `2256db53`，保留后续 DSH 能力缓存与图片菜单修复；最新合流的默认 workspace 462 passed / 1 ignored、前端 239 文件 / 2616 项、typecheck、文档门禁、桌面构建及隔离 Electron Runtime Picker 复验通过。最终 CI 与 Windows 编译以 PR 当前提交回执为准。

## 2026-10-10 两个隐藏 ACP 与最新主干合流

合流 main `0a7e183c8`，保留内部续做请求、DSH 目录迟到响应处理、macOS 进程退出修复及 v0.4.7
发布内容。Cline/Command 仍保持不公开，headless 专属实现和探针没有恢复。
主干 188/schema 138 与 Preview 同号收据按实际结构区分，经 190/schema 140 收敛内部请求与保留的
ACP catalog；旧收据、公开历史、待执行请求和冻结证据保持。既有迁移 owner 扩展两种来源、
残缺结构拒绝、失败回滚和重开，未新增独立测试。

macOS 主干的 `EPERM` 后退出确认接到现有身份信号路径，保留活跃后代、捕获失败和其他信号错误的
拒绝语义，不留下被平台条件排除的分支。原进程清理 owner 的正负例全部保留。

本地验证：默认 Rust workspace 463 passed / 1 个人工 Smoke ignored；迁移、续做、Adapter、Cline 与
平台准入定向通过。DSH catalog 既有 owner 首次因漏记主干上下文字段失败，补齐该字段的输入与断言后
通过；最终进程清理与 ACP 复验 76 passed / 2 个真实 Smoke ignored。TypeScript、239 文件 / 2616
Vitest、339 Node 测试、文档通用门禁及 Desktop/Web 构建通过。隔离 Electron 的真实 Runtime 菜单确认
两个隐藏项均未展示，并通过键盘、IME、双主题/尺寸、缩放与 DSH 迟到目录验证；夹具已清理，未启动
Core 或真实 Runtime。CI 与 Windows all-targets 编译以 PR 当前提交回执为准。

## 2026-10-09 Windows Claude 后继任务排队修复

本节按 [V1.72-D20](decisions.md#v1-72-d20) 取代上文 2026-10-07 Windows Job 回收证明的当前执行要求；
旧段落保留当时的实现和验收记录，不再要求累计计数、完成端口通知及逐后代句柄退出。
Windows Managed Process 现在只以本次有效 Job 查询 `ActiveProcesses == 0` 放行。
Claude 的可信原生成功或失败先结算业务，未确认的 Job 清理保留精确 Run/epoch 门禁并唤醒现有 worker；
启动临时文件删除失败仅记录诊断，启动时对本 Core 私有 `claude-inputs` 做限定范围的尽力回收。
用户 Stop 在 Windows 使用五秒单次总预算与既有局部重试；直接排队请求在清理期间保留，
执行台以清理中／清理未确认重试中代替普通排队提示。macOS/Linux 原有预算保持。

验收以隔离 Windows Core、Thread 和工作区中第二条非队长 Claude 消息实际执行为准，另查
Stop 后续做、真实工具停止、Job 活跃成员、暂时查询失败、文件删除错误及持久回执门禁。
定向 owner 为 `managed_process::tests::windows_job_contains_an_immediate_grandchild_after_leader_exit`
和 `claude::tests::cmd_and_native_roots_keep_both_files_until_the_job_descendants_exit`；真实模型复测
及未覆盖环境须在合入前记录，不把测试函数返回当作队列验收结果。

隔离实测使用 Windows 10 22H2（19045）、Core 0.4.6 开发构建、Claude Code 2.1.288、
本机已有的 Claude 默认模型配置；新建独立 Core 数据目录、Thread 和 Git 工作区，没有操作日常 Core。
非队长 Claude 的第一条执行期间提交第二条：正常结束时两条 Run 均 succeeded，第二条无需重启即启动；
Stop 场景中取消命令在两次实测中分别用时 26 和 23 毫秒，第一条 cancelled，第二条自动 succeeded，等待 22 秒后
被取消工具预定的延迟写入没有出现。两组原始报告保存在本次会话附件的
`claude-final-normal-report.json` 与 `claude-final-stop-report.json`（另保留先前构建的对照报告）。
这两次真实模型试验使用环境现有的 `bypassPermissions` 默认值；修复没有改变权限配置。
Windows 11、打包版和其他模型／权限模式尚未在本机验收，Job 查询持续失败需在现场诊断中观察。

## 同类 CLI 优先恢复原生会话（2026-10-12）

后续真实 CLI 审计与修复基于 `d41778bfcc71d0223e70cbbdd442c3e500eb3559`，分支
`codex/runtime-resume-audit`。15 类真实 Runtime 均完成原 ID 冷恢复；缺历史时发现五类明确缺口，
User 授权一并修复：CodeBuddy 精确文件核验，Copilot/Qwen 资源目标匹配，Qoder 结构化目标拒绝，
ZCode 原生 resume 错误跨桥接保留。其余未知错误保持原 ID，不扩大自动降级。
没有新增数据库/迁移、摘要或上下文资格门槛；五款修复后的实际恢复、输入与提示计数见
[独立审计及复测](../../research/runtime-monitoring/native-session-resume-2026-10-12.md#五类-runtime-修复与复测)。
测试 owner 与新增测试理由见[测试指南](../../development/testing.md#原生会话恢复-owner2026-10-12)。

基线 `bab6034df3459269a4a15628dc436d660716f1ac`；分支 `codex/native-session-resume`。
User 明确要求整套已确认方案一并完成。规范见 [Runtime Launch v60](../../contracts/runtime-launch-and-verification-v60.md)，
取舍见 [V1.72-D37](decisions.md#v1-72-d37)。

- 当前 Conversation 的类型由既有安装/历史 Run 解析；同类 CLI 保留 exact-ID Resume 资格，历史摘要、安装代次和受控恢复记录不提前否决。
- Adapter 在恢复调用处提供可靠结论；退役全局文本及 Claude/Antigravity/Pi 的日志猜测。Command Code 后续已按原生尽力恢复删除目录预检（见本页 Command 收口）；Pi 区分精确目标不存在与普通 IO 错误。
- 新建前保留旧目标，当前输入 dispatch/accepted/unknown、取消与 epoch 仍阻止自动降级。成功替换与提示事件在绑定事务一同提交；公开/私聊执行详情显示一句提示。
- 新 Run 正常装配 Bootstrap，不依赖旧 Blob。Migration 195/schema 145 保留所有历史行与引用，仅解除 Binding/generation 唯一约束；同一 Run 已准备输入保持不可变。
- 进程丢失或重启时，未知输入正常失败并保留清理/防重证据，同时保留原生目标。用户显式续做的未知执行隔离机制不变。

验收 owner 扩展现有 `scripts/smoke-member-environment-upgrade.mjs`：从 `7973c7ffd1b0a360dea02c936458fb69f591c11e`
构建 schema 142 Core，正式建立 Claude/Codex 原生绑定与队员 env；在隔离 fixture 中改变旧安装/连接/上下文元数据、
破坏旧 Bootstrap digest，然后用候选 Core 重启。实际 `--resume`/`thread/resume` 携带原 ID，新进程读取当前
Host＋队员环境，第二条输入只提交一次，两个 Run 均成功。TRAE 模拟 ACP 验证能力缺失的一次新建、
新建失败保留旧目标、初始化/恢复/模型误导文本报错、真实取消与恢复超时，输入后进程退出只提交一次并保留原 ID。
Codex 的 MCP / 认证反例分别触发实际 `config/read` / `account/read` RPC 错误，并验证零新建、零业务输入；
成功提示只随已绑定替代会话出现。
所有目录、Home、MCP 和凭据均为临时 fixture，无真实模型调用。

Rust owner 与准入说明见[测试记录](../../development/testing.md#原生会话恢复-owner2026-10-12)。
审查已修复 Claude 重复绑定、Pi 缺目录分类、迁移外键/索引准入与提示原子性；两个审查轴复核无剩余核心发现。

本机 macOS 验证结果：

- `cargo test --workspace`：465 项通过、1 项既有人工测试忽略；`cargo check --workspace` 和格式检查通过。
- `slow-tests` 定向恢复、Bootstrap、替换回滚、Pi 精确目标、主动重置、启动恢复、坏配置调度隔离和 Warm
  环境 owner 通过。曾启动完整扩展/慢速组合，发现未修改的 `acp_runtime_classification_covers_every_acp_backed_adapter`
  中 Command Code/Cline 顺序断言失败后停止该整套运行；本次不宣称完整 slow suite 通过，也未禁用该测试。
- `pnpm typecheck`、Vitest 全部 242 文件 / 2639 项通过；文档测试 10 项及相对上述基线的通用治理门禁通过。
- 上述跨版本 + 合成 CLI 执行验收通过，包括旧 ID 的实际恢复请求、当前启动环境、有界降级、错误来源和输入次数。

验证范围为隔离 Core/合成 CLI，未运行真实 Provider/模型或 Windows 真机，未安装或重启日常 App。
状态：保留 `codex/native-session-resume` worktree 供 PR 评审，未合并。

### Pi 定位范围与 ACP 恢复拒绝接线（PR #714 补充审查）

以 `896b4d55e980901c5f3e5ef74a5fd9ad7b9cc5ac` 二进制运行新增的正式 Core 协议场景，复现两项遗漏：
同 Camp/队员的 Pi 公聊 S1 → 单聊 S2 → 公聊 S1 在第三步报 locator 身份错配；ACP 广告支持 load、
实际返回 `-32601` 后没有调用一次新建。前者是已有定位文件范围过粗，后者是 RPC 传递时丢弃结构化错误。

修复仍在现有 Adapter 内：Pi 按 canonical Session UUID 保存独立定位文件，旧 locator 仅在 ID 匹配时回读，
不把错配改判为缺历史；ACP 用原 `AcpRpcError` 跨请求通道传递脱敏机器字段，只在恢复调用处解释 `-32601`。
resume 方法不可用时，若广告且 Adapter 允许 load，则以原 ID 尝试一次 load；可用恢复方式均明确不可用
才回到既有的一次新建。初始化/模型/目录请求错误不获得该结论，没有新数据库状态、迁移或历史扫描。

回归复用原 Core smoke 和 Rust owner，详见[测试说明](../../development/testing.md#原生会话恢复-owner2026-10-12)。
Spec 与 Standards 静态复核均无剩余核心问题。

修复后的 `--adapter-regressions` 执行验收通过：Pi 在 Warm/重启两轮交替恢复公聊、单聊的原 ID 和文件路径，
8 条输入各提交一次；ACP 覆盖 load 拒绝后新建成功/失败、resume 拒绝后 load 成功及两者都不支持的有界降级，
并验证初始化/模型同码、取消、超时和输入未知不会降级或重复发送。ACP/Pi 定向扩展测试分别 66/14 项通过，
各有 2/1 项既有人工测试忽略；`cargo test --workspace` 重新通过 465 项、1 项既有人工测试忽略。
格式、生产编译及文档治理门禁通过。验收仍使用隔离 Core 与合成 CLI。

## Command Code 原生接入简化（2026-10-24）

官方 1.88.0、用户原生 HOME、官方 Mod、ACP MCP 和共享 Fleet 身份复用作为同一交付；删除配置镜像与
摘要兼容性链。旧 Session/Binding 保留，结构简化本身不恢复公开准入。实现、复杂度对照及定向验证见
[Command Code 简化记录](command-code-native-simplification.md)。

2026-10-25 按 User 收口继续删除冷恢复 `session/list`，Run 发送前通过已有 ACP 控制命令更新 Mod 内存，
首次/warm/cold 同路，删除 Bootstrap binding 文件及专属读写、SHA 与文件名限制；补共享
`.agents/skills` user/project 来源。问卷通过现有 Mod 的官方 active-tools 过滤器移除；原生明确 edit
新建与普通编辑片段进入现有 Diff 展示，write 创建状态不明确时不推测。没有新生产文件、专属状态或锁。
固定 1.88 的确定性原生验证与既有 sub2api 真实模型证据分开，详见上述报告。

2026-10-25 User seq61 另行确认 macOS 两架构开放，沿现有 Preview 准入与共享产品目录实施；
同日 Windows x64 补验后也按 Preview 开放，Linux 保持 NotQualified。最低版本、原生接入和生命周期不变，
不新增资格门禁；Windows 实测和已知限制见[实施记录](command-code-native-simplification.md#windows-preview-开放2026-10-25)。
完整 Intel/Core/App 验收不由此次开放推导，决定见 [V1.72-D60](decisions.md#v1-72-d60)。


2026-10-25 Linux x64 随独立目标机验收开放 Command Code Preview，保持官方稳定版 ≥1.88.0。
真实 Core/浏览器、能力、生命周期和已接受差异分别记录于
[Linux 验收](../../research/command-code-runtime/linux-acceptance-2026-10-25.md)；
公开范围见 [V1.72-D61](decisions.md#v1-72-d61)，不增加 Runtime 管理机制。

## Pi 待回答提醒（2026-11-08）

在 `rovai/pi-native-question-notifications` 从 main `958784f6e` 实施。Pi 待回答通过只读轻量来源接入
既有 heads-up 队列，不新增数据库表、问卷服务或持久 Notification 语义。共用审批提醒开关，支持
中英文、公屏/原单聊精确定位、多个独立请求、已有请求基线、原生期限及已处理来源撤下；小点使用现有主题映射。
规则见[通知架构](../../architecture/notification-episodes.md#原生待回答的临时来源)、
[原生交互合同](../../contracts/native-interactions-v1.md#应用内待回答提醒)及
[提醒 UI](../../ui/components/notification-center.md#应用内提醒)。

验证复用 NotificationAttentionController / NotificationSettings / App、Web 失效解码与现有隔离 Electron
通知夹具。Core 扩展既有 `native_question_carriers_fence_owner_scope_and_reconcile_terminal_delivery`，
覆盖公屏/原单聊来源、原单聊结束、旧 epoch、过期、unknown 与停止；不增加 Rust 测试函数，不引入另一份 SQLite fixture。
最小 Rust 命令为 `cargo test -p rovai-core --features extended-tests --lib native_question_carriers_fence_owner_scope_and_reconcile_terminal_delivery`。
已通过 `pnpm typecheck`、`TZ=UTC pnpm test`（Vitest 3,194 通过、2 跳过）、
`pnpm test:notification-attention`（3 项隔离 Electron 回归）、上述 Core 扩展 owner、
`pnpm test:rust:pr`（workspace 484 通过、1 ignored）、`pnpm build:desktop` 和通用文档门禁。
本机 HST 下两个既有更新日期测试依赖 UTC 日期；以显式 `TZ=UTC` 完成全量测试，未改动它们。
隔离 UI 覆盖混合队列、独立请求、原单聊定位、日夜蓝点、到期/处理撤下及刷新静默。
本次未运行真实模型/Pi 或 Windows 原生验收，不把受控 Runtime 元数据与 Electron 夹具当作此类证据。

## 原生成功与空最终文字（2026-11-04，Issue #1012）

按 User 确认的可用性优先规则，Pi、Codex、共享 ACP 与 Antigravity 的有效原生成功允许没有最终文字，
与 Claude 对齐；空文字不生成消息或 Missing-Send 候选，非空文字继续沿用发送／补发去重。
ACP 删除整轮问卷否决状态，局部取消保留诊断和不代答语义；真实原生失败、整轮取消、缺少终态及
Antigravity legacy 空输出／print 超时继续失败。无新状态、重试、Schema、模型输入或界面。
当前规范为 [Runtime Launch v75](../../contracts/runtime-launch-and-verification-v75.md)与
[Missing-Send v4](../../contracts/missing-send-recovery-publication-v4.md)；测试归属见
[开发验证](../../development/testing.md#全-runtime-空成功结果)。已完成定向 Rust、默认 workspace、
`pnpm typecheck`、`TZ=UTC pnpm test` 与通用文档门禁；本机 Honolulu 时区的两项既有日期断言在 UTC 下通过。
macOS arm64 使用真实 MiniMax 0.6.12 与本地受控 Provider，通过 completion-only 五项与 questionnaires-only
十二项场景，覆盖空成功、消息不重复、原生错误、问卷无答案、后继与普通 allow/deny。
未调用外部模型或进行跨平台真实 Runtime 验收；历史 Run 不回填，不宣称问卷界面已接入。

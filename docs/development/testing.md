---
document_type: development-guide
authority: test-policy-and-command-routing
last_updated: 2026-12-01
---

# 测试与 Smoke Test

按改动选择测试。JavaScript 命令及聚合范围见 [package.json](../../package.json)，Rust target、feature 与可执行用例由 Cargo 和测试代码决定。

| 任务 | 入口 |
|---|---|
| 新增、改写、合并或退役 Rust 测试 | [准入与退役门槛](#rust-测试准入与退役门槛) |
| 提交、集成或运行 CI | [日常验证](#日常-commit-验证)、[兼容 staged 路由](#兼容-staged-rust-路由) |
| 核对业务状态、迁移或读写边界 | [Core 回归](testing-core.md) |
| 修改 Adapter、检查、恢复或协议 | [Runtime 回归](testing-adapters.md)、[专项探针](testing-runtime.md) |
| 修改 Renderer、Electron 或浏览器交互 | [按改动选择夹具](testing-renderer.md#按改动选择夹具)、[打包 App 与截图](ui-acceptance.md) |
| 运行 Smoke 或 Qualification | [非模型 Smoke](#非模型-smoke)、[真实 Runtime Smoke](#真实-runtime-smoke)、[Qualification](#qualification-与本地结果投影)、[隔离与副作用](#隔离与副作用) |

## Rust 测试准入与退役门槛

测试总数不是质量指标，本仓库不设置“每个功能必须新增几项测试”或“每个 PR 最多新增几项测试”的
固定配额。评审门槛是每项测试是否拥有清晰、唯一且值得长期维护的合同；相同覆盖应优先扩展既有
owner，而不是继续增加平行 fixture 和断言。

### 新增独立测试

新增一个 Rust `#[test]` 前必须同时满足以下条件：

1. **拥有独立失败语义**：覆盖新的状态转换、错误分支、安全边界、兼容入口或可复现 regression；
   仅再次证明已有 happy path、同一个 schema 字段或同一个 mapping case 不构成新增理由。
2. **选中最低成本 owner**：纯函数和常量优先由单元测试、类型系统或模块级 `const` assertion 负责；
   只有跨模块事务、持久化、重启或进程边界才建立完整 SQLite / Runtime fixture。Integration 测试只
   证明 seam 能传递结果，输入矩阵仍由较低层的唯一 owner 负责。
3. **先检查等价覆盖**：同一 setup、同一执行路径、仅输入或期望值不同的 case，优先加入表驱动测试；
   同一份稳定 JSON、schema、digest 或教学文案只保留一个 golden/fixture owner，其他层只断言自己
   消费的结构或传递合同。
4. **结果必须确定且隔离**：断言业务 outcome、持久状态或公开合同，不依赖 inode 必须变化、未冻结的
   wall clock、线程调度、目录枚举顺序或真实网络偶然性。文件与数据库只能使用临时 fixture；真实
   Runtime / 模型验证归入明确的 Smoke，不混入普通 `cargo test`。
5. **重复执行必须证明额外性质**：确定性 replay、parser 或 database call 默认执行一次。循环、并发或
   多次重启只在测试明确拥有 race、顺序、幂等窗口或有界统计性质时使用，并在名称或邻近注释中说明
   次数为何影响合同。
6. **名称描述当前合同**：使用行为与结果命名，不使用 `checkpoint_N` 等已结束里程碑。Migration fixture
   可以保留受支持的 source contract / schema 版本，因为版本本身就是兼容入口。

永久禁用的测试代码不予准入：不得用 `#[cfg(any())]`、注释掉的 `#[test]` 或永远为假的 feature 条件
保存未来可能有用的测试。仍有当前合同就修复并启用；合同已退出就删除，由 Git 历史保存。只有需要
人工凭据、真实外部 Runtime 或专用硬件的可执行验证才能使用带原因的 `#[ignore = "..."]`，并应优先
由上文定义的 Smoke 入口拥有。

新增测试的变更说明至少回答四件事：合同 owner 是谁、修复前哪个输入会失败、为何不能扩展现有测试、
以及最小验证命令是什么。使用完整数据库或进程 fixture 时，还必须说明为什么较低层测试不足。无法
回答时，不新增独立测试函数。

### 删除、合并或改写测试

删除 active test 必须给出以下一种可审阅证据：生产路径与合同在同一改动中退出；等价合同已有唯一
owner 并保留全部有意义的 case；或约束已上移到类型系统、编译期 assertion 或更强的边界测试。合并为
表驱动测试时，必须逐项保留原测试的正向、负向和边界输入，不能只保留最常见 case。

以下类别不得仅因测试长、数量多、名称含旧版本或执行较慢而删除：

- 当前支持来源的数据库 Migration 与业务数据保留 / clean-break 验证；
- unknown outcome、崩溃恢复、重启 reconciliation、generation / execution fencing；
- 权限、symlink、path traversal、fail-closed 与 closed schema；
- raw body、token、credential、Authorization 等泄密防护；
- Unicode 边界、immutable manifest、幂等冲突与只读 replay lookup。

Migration 测试只有在最低支持升级版本和 fresh-database baseline 已于同一改动中明确收口后才能退役。
大测试若确实拥有多个独立失败原因，应按 owner 拆分；拆分后测试数增加是可接受结果，不能为了净减少
数量而牺牲故障定位。

测试清理的变更说明应记录删除/合并前后的可执行测试清单变化、保留下来的 successor owner，以及定向
和全量命令。可以用以下命令核对数量，但数量只用于解释 diff，不作为通过门槛：

```bash
cargo test -p rovai-core --lib -- --list
cargo test --workspace -- --list
```

### Rust 执行层级与默认预算

Rust owner 分成四个可执行层级；feature gating 只改变日常路由，不表示合同或测试被删除：

| 层级 | 命令 | 职责 |
| --- | --- | --- |
| 默认快速层 | `pnpm test:rust:pr` | PR/日常反馈；运行默认 feature 的 workspace |
| 扩展层 | `pnpm test:rust:extended` | 大型模块矩阵、SQLite fixture、子进程与并发 owner |
| 慢速层 | `pnpm test:rust:slow` | 显式 `slow_tests` owner；`slow-tests` 会同时启用 `extended-tests` |
| 完整层 | `pnpm test:rust:full` | `--all-features`，包含扩展、慢速和历史 Migration owner |

默认快速层以 400 项为反馈预算，实跑数量以当前测试清单为准。新增纯 parser/serde、确定性 policy、常量和
最小原子 regression 可以进入默认层；需要完整数据库、进程、重启、广泛 Runtime 矩阵或并发时序的 owner
进入 `extended-tests`。历史 Migration 继续由 `legacy-migration-tests` 拥有。

修改 feature-gated owner 时，定向命令必须显式加 `--features extended-tests`；若 owner 同时标为
`slow-tests`，则使用 `--features slow-tests`。过滤命令显示 `0 tests` 不构成验证证据，提交前先用
`-- --list` 确认目标 owner 实际进入清单。

## 日常 commit 验证

`pnpm typecheck` 与 `pnpm test` 覆盖 TypeScript、Vitest、仓库 Node 回归、文档与 Skill 治理。Rust 改动先跑对应模块，例如 `cargo test -p rovai-core --lib runtime_discovery::`。共享基础设施改动须扩大范围；每轮集成由一位执行者承担完整回归。纯文档变更执行[通用文档门禁](../decisions/README.md#自动治理)，CI 检查必须使用实际目标 base SHA。

### PR 快速门禁与手动完整验证

提交前由集成执行者运行 `cargo fmt --all --check` 和 `pnpm test:rust:pr`。涉及桌面构建或跨边界改动时另跑 `pnpm build:desktop`。
[PR 门禁](../../.github/workflows/ci.yml)按变更路径选择检查，Rust 路径执行 `cargo fmt --all --check`、`cargo check --workspace`。测试 target、全特性测试和 Clippy 由[手动 Full check](../../.github/workflows/full-check.yml)覆盖，Linux 完整验证使用：

```bash
cargo fmt --all --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
pnpm test:rust:full
```

`windows-runtime` 可单独运行 Windows 原生 job，`desktop-windows` 可单独检查桌面边界。runner 证据只覆盖实际执行的系统和测试；实体 Windows 10/11 交互及账号认证分别验收。数据库测试各自使用独立可写副本，CI job 之间只共享构建缓存。

### 兼容 Staged Rust 路由

`pnpm test:rust:staged` 读取 `git diff --cached`，只根据 staged 快照选择 Rust 验证范围：

| staged 改动 | 执行命令 |
| --- | --- |
| 无 Rust/Cargo 文件 | 跳过 Rust 验证并明确输出 skip 消息 |
| 仅 `crates/rovai-core/src/bin/rovai.rs` | `pnpm check:rust`、`pnpm test:rust:cli` |
| 仅普通 Library 模块 | `pnpm check:rust`、`pnpm test:rust:lib` |
| 仅 `rovai-core` Main 或其专属模块 | `pnpm check:rust`、`pnpm test:rust:core` |
| Cargo/Rust 配置、`src/lib.rs`、多 target、删除/重命名、未知 Rust 路径或分类失败 | `pnpm test:rust:workspace-default` |

`test:rust:core` 保留为共享 library 回归的兼容入口：应用运行层与 Runtime Adapter 单测已随库化迁入
library，薄 stdio main 不再重复编译这些测试。

Main 专属模块由 staged `src/main.rs` 声明、但未由 staged `src/lib.rs` 导出的模块动态确定。
脚本使用 NUL 分隔读取路径以支持空格等合法文件名；Git 读取、模块解析或分类失败都会 fail closed
到全量测试，不会静默跳过。该入口为既有调用方保留，不再作为日常默认：普通 Library 文件最终仍会
运行整个 Library，无法替代上面的模块级 Cargo 过滤，也不继续扩展源码解析规则。

## 测试层级

Rust feature 分层见[执行层级与默认预算](#rust-执行层级与默认预算)。Smoke 和 Qualification 按下列场景单独运行。

### 非模型 Smoke

| 命令 | 主要范围 | 外部要求 |
| --- | --- | --- |
| `pnpm smoke:core` | 全新数据库、普通目录、空 Git 仓库、导航、重启和删除 | Git；不调用模型 |
| `pnpm smoke:member-config` | 验证脚本覆盖的目录标识、成员配置、可用性与重开 | 不调用模型；平台阻断与预期失败按[夹具](../../scripts/smoke-member-config.mjs)核对。 |
| `pnpm smoke:memory` | Memory Migration、治理、Revision、导出、投影恢复和权限 | 不调用模型 |

### 真实 Runtime Smoke

运行真实模型前确认本轮授权、账户、模型和权限策略。打包壳层等仅用本机状态的入口在表中另行标明；每项结果只证明该行覆盖的 Runtime 和行为。

| 命令 | 默认或支持的 Runtime | 额外说明 |
| --- | --- | --- |
| `pnpm smoke:intake` | Codex | 创建 Git fixture；验证 Thread 消息、连续 Conversation、重启和删除 |
| `pnpm smoke:acp-runtime` | 已完成接入的 ACP Runtime（含 TRAE、Kimi、Grok） | `ROVAI_ACP_SMOKE_ADAPTER` 可选择单一 Runtime；命令矩阵断言公开 command output 进入 `runtime.action.payload.output`。TRAE 覆盖 warm Host/Session 与 exact `session/load` HistoryRestore；Grok `>= 1.0.0` 覆盖 warm Host/Session 与标准 ACP `session/resume`；Kimi/Grok 的普通 ACP agent text（包括 provider `<think>`）原样进入执行台与 final。Grok 正式 Host 使用官方 `$GROK_HOME/config.toml` 和 mode-0600 `.env`；隔离 Probe/Smoke 使用同一官方布局 |
| `pnpm smoke:claude-runtime` | Claude Code | 验证原生权限、连续性和 Resume；两次无工具回复必须投影公开 narration；随后强制 `Bash` 固定 `printf`，断言公开 output、原生 tool-use ID 与同 Session/Conversation 关联。`ROVAI_CLAUDE_APPROVAL_SMOKE=1` 追加 `acceptEdits` 下真实 `rovai send` 允许一次、拒绝及待审批取消，核对 Action、Run 和消息效果 |
| `pnpm smoke:antigravity-runtime` | Antigravity + Codex | 要求 `output.stream_json`，强制原生 `run_command` 固定 `printf` 并断言公开 output/step ID；另覆盖同 Session 续接、私有日志清理和 Antigravity 到 Codex 换绑 |
| `pnpm smoke:pi-runtime` | Pi 0.84.4+ | 复制官方 Pi auth/settings/models 到临时 0700 `PI_CODING_AGENT_DIR`，隔离 Probe/Native Session/data/workspace；验证 exact cold resume、warm LRU、managed receipt、allow/deny、cancel 无副作用、Action output、locator 隐私与结构化 Usage。自动设置只在 debug Core 有效的 Pi qualification override；结果不是正式平台资格 |
| `pnpm smoke:action-approval` | Codex | 验证越界动作的 Approval 与唯一副作用 |
| `pnpm smoke:multi-agent` | Codex | 同一 ThreadTurn 的两个真实并发 AgentRun |
| `pnpm smoke:builtin-cli` | 当前可执行 Runtime；平台和 debug 限制以脚本准入为准 | 先导 Run 通过真实 `rovai` lease 产生普通 Public A2A 与附件，另一 Thread 的 Run 以自己的 lease 执行公开历史 search/read，核对消息 identity、附件和输出 Schema。Operation 集合由脚本 `expectedOperations` 维护；覆盖 Automation、Mission、Member、Task、Memory、Thread 及公开发送。另验证旧 send 输入拒绝、冲突 recovery、release fence、Replay 与后续 Run 新 lease；不存在 Gather capture 或 completion 验收。脚本仍覆盖旧 `camp` 输入别名，输出使用当前 Thread 字段。transport-independent indeterminate 由 CLI response-loss test 覆盖；Pi debug 结果不晋升正式资格 |
| `pnpm smoke:skills` | 历史受管 Skill Library 的 Codex 默认；完整兼容矩阵见[脚本](../../scripts/smoke-skills.mjs) | 保留旧导入、Revision 与原投递路径的兼容验证；不作为 v1.70 原生 Skills／工具箱新路径通过证据。当前 UI 验收见[桌面 UI 验收](ui-acceptance.md)，模型上下文 Gate 见[评测](evaluation.md)；Cursor `.cursor/skills` 仍为 DocumentationOnly，Pi debug 结果不晋升正式资格 |
| `pnpm smoke:mcp` | Codex、Claude Code、OpenCode、Copilot；可选 CodeBuddy、Qwen Code | 默认前四种；保留 Runtime 原生配置并逐 Run 追加 MCP；OpenCode 默认使用 `opencode/mimo-v2.5-free` |
| `pnpm smoke:mcp-projection` | 由[脚本的 `allAdapters`](../../scripts/smoke-mcp-projection.mjs)定义 | 通过真实 Core、Assignment、AgentRun Projection 与 ContextManifest 验证原生配置保留及 Adapter-specific 同名策略。Grok 使用私有进程 Plugin 并 `NativeWinsSkip`；Kimi 覆盖 stdio、Streamable HTTP 和第二个 stdio Server。Pi 的 External MCP 为 `Unsupported`，不属于本 smoke，保存的 Assignment 在 Pi dispatch 时静默忽略 |
| `pnpm smoke:memory-runtime` | Codex + Claude Code | 可只选一种；Claude 有 bounded model/budget 配置 |
| `pnpm smoke:recovery` | OpenCode 默认 | 可选择其他产品 Runtime；创建 Git fixture 并杀死 Core 验证恢复 |
| `pnpm smoke:missing-send-recovery` | [脚本中的 `allSpecifications`](../../scripts/smoke-missing-send-recovery.mjs)；可用 `ROVAI_MISSING_SEND_RECOVERY_ADAPTERS` 选择子集 | 每种 Runtime 使用独立临时 data-dir/Git workspace，真实执行 zero-send 与 accepted-send suppression；ACP 额外执行 tool→final 并生成独立协议 fixture，Pi 额外执行原生 Read Tool→final 并验证 `agent_settled` 专属终点与 Tool Activity。Pi 官方配置与 Session root 同样逐 Runtime 临时复制；debug pass 不晋升正式资格 |
| `pnpm accept:network-recovery` | Claude Code + OpenCode | macOS 普通交互式终端；使用同一隔离 Core generation 与隔离 Git workspace，先验证 Claude Code 的 `runtime_api_retrying` 原生自恢复，再验证 OpenCode ACP `not_accepted` terminal 由 Rovai 在新 epoch 接管并于 Input accepted 后清除恢复标记。脚本只提示操作者断开／恢复 Wi-Fi，不修改系统网络设置；失败时操作者必须手动恢复网络，fixture 与脱敏报告会保留 |
| `pnpm accept:planned-shutdown` | 当前平台正式 Runtime + packaged App | 在隔离 Git workspace/`userData` 中等待真实 input handoff 后退出，验证 5 秒目标、10 秒硬 deadline、400ms 关闭反馈门槛、无伪 terminal、进程 reap、重启 blocker、Run 取消审计与安全退出 modal 截图；运行前在 macOS 执行 `pnpm package:mac`，在 Windows x64 执行 `pnpm package:windows:x64` |
| `pnpm accept:onboarding-ui` | 本机首个可用正式 Runtime + packaged App | 不调用模型；用全新隔离 `userData` 验证三页断点、真实 provisioning、`初次集结`、Draft-only starter、重启与 `1040×700` 双主题截图 |
| `pnpm accept:bootstrap-shell-ui` | 无 Runtime；packaged App + 独立未知 authority / 崩溃恢复 fixture | 不调用模型；证明未知 authority 保留、业务树不挂载、显式重试不消耗 crash budget，并验证已保存英文在 Core 阻断时恢复；另在真实 Core 写事务产生 WAL 后强杀该隔离子进程，验证结构化失败字段、自动恢复已提交数据和工作区重挂载；覆盖双主题、窄窗口、200% 等效布局与 reduced motion 截图 |

仅验证启动与故障壳层时可设 `ROVAI_BOOTSTRAP_ACCEPT_SCOPE=bootstrap`；默认 `all` 仍执行崩溃恢复与可选子系统场景。

`pnpm smoke:runtime-permissions` 是 `smoke:action-approval` 与
`smoke:multi-agent` 的聚合命令。

`smoke:builtin-cli` 不得通过 Agent-facing `tool list`/`tool describe` 发现合同；Core
catalog 只在 host-controlled Qualification/debug 路径使用。Projection 压缩比例只作为观测
指标记录，不是本命令或发布的硬门槛。

### Qualification 与本地结果投影

| 命令 | 用途 | 安全边界 |
| --- | --- | --- |
| `pnpm qualification:case` | 创建、密封或检查 Case | 正式私有 Pack 不进入仓库 |
| `pnpm qualification:run` | 执行单一隔离 Trial | 正式模式要求 packaged Release Core |
| `pnpm qualification:evaluate` | 对保留的同一 Snapshot 恢复评测，或在已有完整性失败证据后显式标记不可恢复 | 不得重新投递团队；`--mark-irrecoverable` 只接受已有失败 attempt 的固定 reason code |
| `pnpm qualification:suite` | 执行校准和确定性重复矩阵 | 校准失败时不得产生正式 Pass Rate；诊断模式必须引用失败校准 |
| `pnpm qualification:project` | 从完成的正式 Suite 或显式诊断 3×4 选取清单生成脱敏报告并投影到本地 Rovai Project | 写日常 Core 前要求 App/Core 已停止；使用 `execution=null`，不得制造 AgentRun |

`qualification:project` 对 `status=completed`、校准通过且 12 个正式 Trial 完整的 Qualification
Suite 直接使用 Suite 中的 3×4 身份；post-gate 诊断仍必须同时传入显式 selection 与失败的前置
校准摘要。脚本验证每个 round/case 只有一个有效结果，保留旧报告到 Project 的 `reports/`
目录，并可用 `--sync-default-team-runtimes` 把已验证的冻结四角色配置写回日常 Core。它不是自动
挑选最好结果或绕过校准的入口。

Team Case 可在密封 manifest 中声明 `collaboration` 合同。Runner 将它与功能 Verifier 分开审计：
指定成员必须真实获得 Run，Member Call 达到下限，持久输入与投递完成机械收敛，Task 完成和
轮询证据满足合同。路由是否必要、消息是否重复以及 Lead 是否正确整合属于 Judge 的语义评审，
不能由协议计数推断。没有该字段的旧 Case 仍只评估交付与编排，不应据此声称测到了 Team 协作。

## 常用选择器

| 环境变量 | 使用者 |
| --- | --- |
| `ROVAI_ACP_SMOKE_ADAPTER` | `smoke:acp-runtime` |
| `ROVAI_ACP_COMMAND_OUTPUT_ONLY=1` | `smoke:acp-runtime` 在固定 `printf` output 断言后停止；不替代默认完整 write/deny 回归 |
| `ROVAI_PI_BIN` | Pi 0.84.4+ executable；Pi 专用与通用 Runtime smoke 都只在 debug Core 对该 Adapter启用本机 qualification override |
| `ROVAI_PI_CONFIG_SOURCE` | Pi smoke 只读复制的官方配置根，默认 `~/.pi/agent`；副本与测试 Session 位于 fixture root，结束时删除 |
| `ROVAI_BUILTIN_CLI_ADAPTERS` | Built-in CLI Runtime 列表；选择 Pi 时自动隔离官方配置副本 |
| `ROVAI_WINDOWS_RUNTIME_QUALIFICATION_ADAPTER` | 仅 Windows debug Core 的逐 Runtime 资格采集；值为一个精确 `AdapterKind`，或仅在跨 Runtime 交接 Smoke / 本机资格 App 中使用逗号分隔的精确 `AdapterKind` 列表。它只允许列出的 Adapter 进入真实检查和执行，并把当前 Windows debug Catalog 中对应行投影为带 `local-debug` evidence 的 `qualified`，使训练营可以继续安装与认证检查；release 构建忽略该变量且仍使用正式平台准入矩阵 |
| `ROVAI_SKILL_SMOKE_ADAPTERS` | Skill Runtime 列表或 `all` |
| `ROVAI_SKILL_SMOKE_MODEL` | Skill Smoke 只选一种 Runtime 时要显式验证的模型 ID |
| `ROVAI_MCP_SMOKE_ADAPTERS` | MCP Runtime 列表 |
| `ROVAI_MCP_OPENCODE_MODEL` | MCP Smoke 的 OpenCode model；默认 `opencode/mimo-v2.5-free` |
| `ROVAI_MCP_PROJECTION_SMOKE_ADAPTERS` | 同名 MCP Projection Runtime 列表或 `all` |
| `ROVAI_MCP_TRAE_MODEL` | TRAE MCP Projection Smoke 的可选显式动态模型 ID；省略时使用 Runtime 当前默认 |
| `ROVAI_CORE_EXECUTABLE` | 让 MCP Projection Smoke 使用指定 Core，例如 packaged App 内的 Release Core |
| `ROVAI_MCP_QODER_MODEL` / `ROVAI_MCP_CODEBUDDY_MODEL` / `ROVAI_MCP_QWEN_MODEL` | 同名 MCP Projection Smoke 的显式模型 |
| `ROVAI_CODEBUDDY_MODEL` | CodeBuddy ACP 资格探测启动时使用的显式模型；自定义模型需使用 CLI 报告的完整 ID（例如 `custom-local:deepseek-v4-flash`） |
| `ROVAI_MEMORY_RUNTIME_ADAPTERS` | Memory Runtime 列表 |
| `ROVAI_RECOVERY_ADAPTER` | Recovery Runtime |
| `ROVAI_MISSING_SEND_RECOVERY_ADAPTERS` | Missing-Send Recovery Runtime 列表或 `all`（默认） |
| `ROVAI_MISSING_SEND_RECOVERY_REPORT_DIR` | Missing-Send Recovery 的持久 report/protocol fixture 输出目录 |
| `ROVAI_MISSING_SEND_RECOVERY_MODEL_<ADAPTER_SLUG>` | 为单个 Missing-Send Runtime 选择真实显式模型；Adapter slug 转为大写并把 `-` 换成 `_`，例如 `ROVAI_MISSING_SEND_RECOVERY_MODEL_COPILOT_CLI=gpt-5.6-sol` |
| `ROVAI_NETWORK_RECOVERY_ACCEPT_FIXTURE_ROOT` | Network Recovery 验收的显式隔离 data/workspace root |
| `ROVAI_NETWORK_RECOVERY_ACCEPT_OUTPUT_DIR` | Network Recovery 验收的脱敏 JSON 报告目录 |
| `ROVAI_KEEP_NETWORK_RECOVERY_FIXTURE=1` | 成功后保留 Network Recovery 隔离 fixture；失败 fixture 总是保留以供诊断 |
| `ROVAI_PLANNED_SHUTDOWN_ACCEPT_FIXTURE_ROOT` | Planned Shutdown 验收的显式隔离 fixture root |
| `ROVAI_PLANNED_SHUTDOWN_ACCEPT_OUTPUT_DIR` | Planned Shutdown JSON report 与四张截图输出目录 |
| `ROVAI_KEEP_PLANNED_SHUTDOWN_FIXTURE=1` | 成功后保留 Planned Shutdown 隔离 fixture |
| `ROVAI_ONBOARDING_ACCEPT_FIXTURE_ROOT` | 首次训练验收的显式隔离 fixture root |
| `ROVAI_ONBOARDING_ACCEPT_OUTPUT_DIR` | 首次训练验收 JSON report 与截图输出目录 |
| `ROVAI_RUNTIME_PICKER_FIXTURE` | 模型选择器 Electron 验收的显式隔离临时目录 |
| `ROVAI_KEEP_RUNTIME_PICKER_FIXTURE=1` | 保留模型选择器验收截图与临时目录 |
| `ROVAI_KEEP_SMOKE_FIXTURE=1` | 保留 intake fixture 供排查 |

脚本支持的精确值、默认值和额外模型变量以脚本源码为准。新增 selector 时应在同一改动
中更新本表。

## UI 验收命令

按[生产组件、独立浏览器与桌面夹具](testing-renderer.md)选命令；打包验收和真实账号测试使用对应的[隔离数据与记录规则](ui-acceptance.md)。

## 隔离与副作用

### 通用隔离规则

- Smoke 应使用临时 Core `data-dir`、临时工作区和独立配置投影；不得读写日常
  Rovai AI SQLite。
- Runtime Smoke 会继承当前进程可见的上游认证环境，但不应改写用户级 Runtime 配置。
- 选择 Pi 的 smoke 必须把官方 auth/settings/models 以 0600 复制到测试专用 0700 `PI_CODING_AGENT_DIR`，并让
  Probe 使用自己的 `--session-dir`；禁止把测试 prompt、Session 或 MCP/Skill exposure 写入用户 Pi Session 历史。
- 任何声明会写文件的测试都必须把目标限制在临时 fixture；失败后先检查脚本是否保留
  了排查路径，再决定清理。
- 模型回复、耗时和费用不是稳定断言。测试应断言协议、状态、证据和限定 marker。
- 某个 Smoke 通过只证明该 suite 的范围，不代表全部 Product Runtime 的完整兼容性复核；TRAE managed Skill
  projection Verified 不会升级用户级 Skill 调用或 Compaction detector，后者继续按独立证据保持
  `Unverified` / `NotObserved`。

## 专项验证定位

| 专题 | 验证入口 |
|---|---|
| [真实 CLI 与原生验收](testing-runtime.md) | <a id="用户-steer-的-runtime-验收"></a>[用户 Steer 的 Runtime 验收](testing-runtime.md#用户-steer-的-runtime-验收)、<a id="hermes-原生-steer-边界探针"></a>[Hermes 原生 Steer 边界探针](testing-runtime.md#hermes-原生-steer-边界探针)、<a id="kilo-官方-acp-验证归属"></a>[Kilo 官方 ACP 验证归属](testing-runtime.md#kilo-官方-acp-验证归属)、<a id="hermes-首次输入与历史证据"></a>[Hermes 首次输入与历史证据](testing-runtime.md#hermes-首次输入与历史证据) |
| [Runtime 适配器与生命周期](testing-adapters.md) | <a id="单项-runtime-检查减重"></a>[单项 Runtime 检查减重](testing-adapters.md#单项-runtime-检查减重)、<a id="主动检查的环境刷新"></a>[主动检查的环境刷新](testing-adapters.md#主动检查的环境刷新)、<a id="dsh-逐模型能力缓存"></a>[DSH 逐模型能力缓存](testing-adapters.md#dsh-逐模型能力缓存)、<a id="原生会话恢复-owner2026-10-12"></a>[原生会话恢复](testing-adapters.md#原生会话恢复)、<a id="队员运行环境-owner2026-10-11"></a>[队员运行环境](testing-adapters.md#队员运行环境)、<a id="command-code-188-简化测试归属2026-10-24"></a>[Command Code 原生 ACP](testing-adapters.md#command-code-原生-acp)、<a id="全-runtime-空成功结果"></a>[全 Runtime 空成功结果](testing-adapters.md#全-runtime-空成功结果) |
| [Core 状态与持久化](testing-core.md) | <a id="消息正文搜索与索引迁移"></a>[消息正文搜索与索引迁移](testing-core.md#消息正文搜索与索引迁移)、<a id="续做可靠性回归"></a>[续做可靠性回归](testing-core.md#续做可靠性回归)、<a id="thread-open-业务读取边界"></a>[Thread Open 业务读取边界](testing-core.md#thread-open-业务读取边界)、<a id="原生-usagecontext-测试准入2026-09-30"></a>[原生用量与上下文](testing-core.md#原生用量与上下文) |
| [Renderer 与桌面系统](testing-renderer.md) | <a id="electron-隔离世界回归"></a>[Electron 隔离世界回归](testing-renderer.md#electron-隔离世界回归) |

退役测试的当时证据：<a id="command-code--cline-数值通道2026-10-04"></a>[Command Code / Cline 数值通道](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/development/testing.md#L889-L934)、<a id="cline-认证简化的测试变更2026-10-08user-89"></a>[Cline Hub 认证与退役](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/development/testing.md#L786-L888)、<a id="可观测输出真实-runtime-验收"></a>[执行指标与测速退役](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/development/testing.md#L1828-L1880)。

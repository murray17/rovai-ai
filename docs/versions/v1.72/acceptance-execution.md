---
document_type: implementation-record
version: v1.72
authority: implementation-evidence
---

# v1.72 执行、插话与状态呈现验收记录

各节中的协议版本、结果与限制均对应当次构建。本版范围及其他主题见[实施与验收](implementation-plan.md)。

| 专项 | 证据 |
| --- | --- |
| 受理与恢复 | [继续执行](run-continuation-implementation.md)、[续做可靠性](continuation-reliability-verification.md)、[异步收尾](async-run-finalization.md)、[Steer 输入合并](model-context-change-steer-merge.md) |
| 执行呈现 | [子代理执行记录](subagent-flat-execution.md)、[执行台可见文案](model-context-change-charter-console-visibility.md) |
| Copilot 模型请求失败 | [Core 回归与真实 CLI 桌面验收](copilot-session-error-proposal.md#实施与验收结果) |

## OpenCode Steer 局部接入（2026-11-10）

- 基线为 `13a4b8f96c71bc7866c749da5321a026d8f876b9`。本次验证沿用模型输入结构和版本轴。
- `steer.rs` 在既有冻结资格中加入 OpenCode 2.2.7／2.x；格式补强只影响 OpenCode Steer，普通启动及其他 Runtime 保持。
- `acp.rs` 沿当前连接发送 `_session/steering`，严格读取 Host initialize 顶层能力；共享 reader 只对精确
  promptRequired/noRunningTurn 保留明确拒绝，迟到 injected、未知回包和运输失败不重发。
  受资格约束的 OpenCode 复用当前 Prompt 模型／工具活动的初始接收证据，避免 ready 永远等到原 Prompt 终态。
- 自然收尾先关闭新准入，仅等待在途 RPC 的原有响应期限；Stop 直接取消并唤醒等待。超时后不保留长期回执追踪。
- Session 连续性沿用既有恢复路径。删除 OpenCode 专属账本风险查询、FIFO 领取清空绑定及恢复入口强制 New 的逻辑；
  正常结束后保留原 Session／Binding，Host 回收不使原生会话失效。原生已接收输入可能在同 Session 后续执行消费，
  不承诺严格原生同轮，不增加隔离、核对、历史搬运或 Migration；Rovai 仍不重发 accepted／unknown。
- 扩展既有冻结准入、故障恢复、ACP 回执及恢复选择 owners，无新 Rust 测试函数或平行 fixture。
  版本矩阵包含 2.2.6、2.2.7、预发布、未知、非法后缀和 3.x；SQL 覆盖各投递状态经成功及重开保留绑定、
  cleanup 后原 Session FIFO、明确拒绝回队列及不重发；ACP 覆盖能力、精确拒绝、reader 顺序、有界收尾／Stop，
  并确认冷 Host 按已有 capability 恢复同一 Session。
- `smoke-steer.mjs` 的忙碌 OpenCode 路线按 Core 资格断言，普通后继验证原 Session 连续性；
  `probe-steer-version.mjs` 增加隔离 OpenCode 入口。停止探针断言旧 Host 回收及 Rovai 不重投，
  单独记录原生 pending input 在恢复后产生的效果。官方 2.2.6／2.2.7 真实模型验收尚未执行。
- 本轮连续性修正验证：相关 extended Rust owners 共 6 项、默认 Rust workspace（484 passed／1 ignored）、
  `cargo check --workspace`、10 项文档单测、通用文档门禁及指定真实基线 `f19b2ddc3` 的 CI 文档门禁通过；
  两个探针的 Node 语法检查、1 项 race outcome 单测、Rust 格式与差异检查通过。
  初版 `5ddc07b53` 的类型检查和桌面构建已通过，本轮未改前端。
  兼容性台账变化同步既有 macOS evidence revision 摘要，不扩大平台资格；共享矩阵两条旧断言按既有策略保持修正，
  未改变 Hermes 或其他 Runtime 的生产资格。
- `pnpm test` 的 Vitest 阶段为 274 files／3262 tests passed、2 skipped；AboutUpdatesSettings 两项发布日期格式断言失败。
  在未修改的 `13a4b8f96` 主 checkout 定向复现相同两项失败。额外尝试的 legacy Steer migration owner
  也在本分支和未修改主线均失败于 `db_steer.rs` 的既有行保留断言；本项不修改这些 UI 或 Migration 实现。
- 历史合同正文保留，新语义归 [Message Delivery v19](../../contracts/message-delivery-v19.md)。

## 会话执行查询取消旧 Turn 回退（2026-11-05）

任务分支 `rovai/thread-open-scoped-queries`，基线 `aca8bf1f1`，集成 main `b3cec851b`。Run count/list 与文件变更列表直接按
`agent_run.camp_id` 和已有会话索引读取；无 schema、Migration、历史回填或日常数据写入。
旧 Turn-only 公开执行卡片退出普通列表，消息正文、当前单聊和按具体 Run 身份的详情／诊断保持。
规则由 [Camp Open Projection v31](../../contracts/camp-open-projection-v31.md) 拥有，取舍见 [D75](decisions.md#v1-72-d75)。

扩展既有完整 Open SQL 规模 owner，覆盖无关 Run/文件变更数量增长、旧卡片排除、新旧运行形态
不串会话、原始状态不变。标题与分页 owner 保留当前 Run 的摘要、模型、正文窗口和边界断言；
其旧 Turn-only Run 显示断言由当前的排除规则替代。没有新增 Rust 测试函数或进程 fixture。
单查询测试不能捕获嵌套 loader 的全库扫描，因此沿用同一个完整 Read Side、SQLite VM 计步 owner。

验证结果：

- `cargo test --workspace` 与 `cargo fmt --all --check` 通过。
- 缺少关联 Run/Delivery 的消息接收者不再显示“待处理”回执；真实 waiting Delivery 保留。
  `pnpm typecheck`、`pnpm build:desktop`、`ThreadWorkspace.delivery-receipts.test.ts` 与 `App.test.ts` 共 204 项通过，
  包括部分接收者缺少事实时的计数及最新主线的重试／停止后继续回执。
- `cargo test -p rovai-core --features slow-tests --lib -- camp_open:: camp_open_slow_tests:: agent_run_file_change:: single_chat:: --nocapture`
  覆盖的 40 项 owner 分批通过，其中单聊 9 项。原只读 owner 保留 SQL/Blob 零写入，并改为检查旧 Run
  的存储状态仍为 waiting、列表已排除；文件投影 owner 改用当前 batch fixture，保留迟到事实、GC 与有界恢复断言。
  业务保留 owner 显式开启 Task，继续验证原有 Task/历史事件内容；不改变产品默认值。
- 无关 Run/文件卡片 100、1,000、10,000 条时，完整 Open 均为 2,887 SQL VM steps；无关事件
  50,000／500,000／5,000,000 条及 Evidence 1,000／10,000／100,000 条时同样为 2,887 steps。
- 对报告的真实 Thread 使用只读 Read Side helper 连续测量各 11 次：原版中位 31.49 ms、最高 198.65 ms，
  本分支中位 4.80 ms、最高 13.00 ms；两组投影均为 160,056 bytes。目标会话仍在使用，先前投影大小变化
  的一组未用于此对照。测量不包含数据库锁等待、IPC 或 Renderer 绘制，未启动 Core/Runtime 或写日常数据。
- `pnpm docs:test` 10 项通过。原 checkout 的 `pnpm docs:check` 被 Git 忽略的本地原型坏链阻断；
  对 Git 受控源码加本任务文档的隔离树执行同一版本／决定 Node 门禁（包含固定 base 的 `--require-base`）通过，
  未修改 checker 或本地原型。

扩大的 `read_model::` 慢测另有两项既有失败：`event_reader_hydrates_mixed_command_result_storage_without_changing_pagination`
的 `first.has_more` 断言，以及 `snapshot_treats_accepted_input_without_shutdown_error_as_settled` 的 Manifest
source fixture 约束。恢复基线 `aca8bf1f1` 的生产文件后分别重跑，失败一致；本次不改写这两个无关 owner。

### thread.runs 同步收敛

User 在本 Thread sequence 8 明确要求删除内置公开查询的旧 Turn 关联。`thread_runs::CANDIDATES_SQL`
删除 `legacy_runs` 与其 UNION，只通过 Run 的直接 `camp_id` 选择实际执行；当前 waiting Delivery 继续
独立聚合。合同更新为 [Thread Runs v2](../../contracts/thread-runs-v2.md)，原始记录不迁移或回填。
输入／输出 schema、CLI 帮助、工具描述、游标 v1、Bootstrap/Dynamic Context、冻结输入和证据版本轴均保持。

扩展既有 `thread_runs::read_tests` 两个 owner：公开 scope 的正反向运行状态、当前失败记录与旧 waiting/failed/succeeded
记录隔离；50,000 个当前 Run 的纳秒排序、队列聚合、分页接缝和深页保持，并验证同 Thread 的 50,000 个旧 Run
加其他 Thread 的 50,000 个 Run 不增加候选 SQL 工作量、禁止读取 camp_turn。

User sequence 10 指出的生产形态约束由同组 fixture 补齐：当前 Run 全部使用 batch，
带非空 camp_id／anchor／public tail、空 camp_turn_id，终态补 ended_at；旧 Run 保持 direct 与空 camp_id。
内存表加入归属 CHECK，当前 batch 的公开投影同步验证冻结输入。规模 owner 仍只测候选 SQL，
不为 50,000 个 Run 构造不参与查询的完整执行链。

新增 `production_schema_reads_batch_inputs_and_excludes_turn_only_runs`，作为生产 schema 与候选／冻结输入读取的
唯一集成 owner。它通过真实建 Thread／投递 claim 路径生成两个合法 batch，验证非法 direct 归属、batch
挂 Turn、缺 camp_id／anchor／tail 均被生产 CHECK 拒绝；合法 batch 可读取、旧 waiting Run 排除且存储不变、
读取零写入。原内存 owner 无法证明生产约束，因此单独使用临时完整数据库；没有 Core/Runtime 进程或模型调用。
本轮 Rust 测试函数从 4 项增为 5 项，保留原排序、分页、队列、状态与 schema 边界。

验证：`cargo test -p rovai-core --features extended-tests --lib thread_runs:: -- --nocapture` 5 项通过。
固定 50,000 个当前 Run，加入 50,000 个同 Thread 的 Turn-only Run 和 50,000 个其他 Thread Run 后，
合法 batch 夹具的候选 SQL 从 1,953,460 steps 变为 1,953,461 steps；测试拒绝读取 camp_turn，当前 Run/队列的排序和分页仍通过。
`cargo fmt --all --check`、文档单测 10 项通过；通用文档门禁按本节前述受控源码隔离树执行。
默认 workspace 首轮两项 Runtime discovery 探测超时，分别串行复核通过后，
`cargo test --workspace -- --test-threads=2` 完整通过；未改动 Runtime discovery 代码或测试。

PR #1023 首轮 CI 的三个既有钉钉 suite 因间接加载真实 Electron、而 `--ignore-scripts` 不安装其二进制而在
收集阶段失败。按相邻 gateway/session 测试的边界补齐本地 Electron mock，保留全部业务断言与 CI 安装策略；
三个 suite 共 103 项及 `pnpm typecheck` 通过，没有改动钉钉生产代码。

## 原生子代理平铺执行记录（2026-11-01）

按 User 确认方案，在独立 worktree 收敛为普通 command：机器人图标、单文本详情、来源隔离、稳定首次记录顺序与既有步骤分组。
当前规范为 [Surface v58](../../contracts/run-process-detail-surface-v58.md)，取舍见 [D72](decisions.md#v1-72-d72)，
改动、迁移、测试归属与真实模型边界见[实施记录](subagent-flat-execution.md)。后续按 User 授权以原生 env 关闭 Qoder 后台 Agent，保留同步子代理；不新增调度或自动续跑。

## 取消执行条统一保留（2026-11-02）

- 基线为 `8b8a486996b5131e672e9460b8b78c3120085a71`。
- 会话执行条保留和继续入口均改为按取消状态判断，沿用最新 Run、续做受理与缓存首屏规则。
  手动停止历史标记保留原因判断，避免将 App 退出误标为“你已中断”。TypeScript 原因类型补齐
  Core 已有的当前与历史退出原因；不改变 wire、Core、调度或模型上下文。
- 类型检查通过；全部 Vitest 为 3052 passed / 2 skipped，相关投影与产物 Renderer 为 55 passed。
  默认 Rust workspace 为 484 passed / 1 ignored。presence 浏览器 owner 通过 38 个状态、6 个视口，
  覆盖手动与 App 退出取消的静态状态、最终耗时、切群／刷新、未知回执与受理后收起；日夜截图已核对。
- 聚合 `test:run-presence-ui` 的 reply-details 在 `regroup-middle` 断言失败，同一未修改基线独立复现。
  根 checkout 的 `pnpm test`／文档门禁被 Git 忽略的旧 `docs/prototypes/` 失效链接阻断；
  原型原样保留。仅含受管文件的验证快照中，完整 `pnpm test` 通过（Vitest 3052 passed / 2 skipped，
  Node 层 365 passed / 2 skipped），通用文档单测、检查与上述 base 的差分门禁均通过。

## 手动停止保留执行条（2026-10-29）

- 基线为 `4d3aba9a550f2798245a18af403d0cbaa7bea7f8`。
- 沿用现有公开 Run 投影、继续命令与样式，手动停止保留静态状态和最终耗时；停止／失败的操作只显示图标。
  每位队员保留最新未受理继续的停止／普通失败，输入过大拒绝仍保留原输入详情且不可重试。
- 停止条跟随最后回复／完整产物组，没有输出则留在启动锚点；保留期间省去重复中断标记。
  `hasAcceptedContinuation`、缓存首屏门禁与新 Run 替换负责跨会话／刷新收起，不新增状态或存储。
- 已通过类型检查、全部 Vitest（3022 passed / 2 skipped）、文档治理单测与上述基线的差分门禁。
  presence 浏览器 owner 独立通过 38 个状态、6 个视口以及停止／继续／刷新链路；
  [日夜截图](../../../.github/assets/run-stop-retained/README.md)使用真实组件与固定演示数据。
- `pnpm test` 的 Node 层为 357 passed / 2 skipped / 1 failed：Product Contract Fingerprint
  固定期望 schema 167，当前源码为 168。聚合 `test:run-presence-ui` 的 reply-details 在
  `regroup-middle` 断言失败。两者均在未改动基线 `4d3aba9a5` 独立复现；不改写无关断言。
- 默认 Rust workspace PR 回归 `pnpm test:rust:pr` 通过。审查补齐了停止条未知回执保持普通入口，
  以及 Applied 回执先于权威投影时同时恢复历史中断标记的边界；对应浏览器回归覆盖同一 commandId 核对。

## Run 启动与停止展示（2026-10-26）

- 基线为 `e5b80b28408fcb73d82058b1d7e45730d088ba57`。
- 只修改前端共享展示及组件。Run 创建与 Runtime 初始化统一“启动中…”，Delivery 默认“准备中…”，
  执行台已有的同队员执行／清理事实沿用“排队中”，具体原因降为悬浮说明。
- Run Card 复用启动与执行布局；停止提交时隐藏停止按钮，只在卡头显示中性文字，保留既有过程。
  单聊移除有色提示，步骤组保留原摘要，终态不被本地停止标记覆盖。图标保留时间线。
- 不增加 Core 读投影或业务字段，不改变调度、取消、恢复与 cleanup；不建立全局阶段引擎。
- 验证沿用现有展示单测、真实组件浏览器测试、类型检查及通用文档门禁；本次没有 Rust 变更。
- 已通过 `pnpm typecheck`、完整 Vitest（3005 passed / 2 skipped）、`pnpm docs:test` 与基于上述 SHA 的
  `pnpm docs:check:ci`。`execution-state-transition` 浏览器回归通过；生产组件的 Desktop/Web 启动、
  当前轮次内容、停止悬浮、取消终态及日夜字体检查通过，状态图标仍在时间线。
- `test:run-presence-ui` 中独立的 reply-details 导航用例在 `scroll-after-opening` 场景等待
  `[data-reply-message-id=reply-a]` 超时；任务分支和未改动的 `e5b80b284` 前端基线均复现，
  作为既有回归问题记录，不修改回复定位逻辑。

## 会话执行条（2026-10-20）

User 确认第七版交互稿的 01 浅灰、C 无底图标和转圈，并授权独立 worktree、PR 到 main 后合并。
分支 `rovai/conversation-execution-bar`，基线 `923f9919b669b5d0c5fba8654f852106806deae0`，
worktree 为同级 `rovai-ai-execution-bar`；没有治理先行要求。

实现限于会话执行条及其设置导航接线：42px 浅灰完整单行、28px 常驻中性停止图标、整行悬浮浅红底，
移除停止区竖线与 RunningText。运行时间由真实 start/end 计算，未知时省略，并与正文共用精确 Run 入口。
连接候选采用 02／03／05，处理候选采用 02／04／05；Run ID 与阶段决定稳定选项，中英文共用选择，
真实正文、命令与合法思考标题优先。独立圆环不受系统／应用减少动态设置影响，forced-colors 保留静态图形。
执行台、设置控件、消息、头像、输入区和其他界面不移植交互稿样式；停止确认、来源定位、重试与执行证据路径保持原有语义。

保持 v1.72；这是局部可逆的 Renderer 变化，没有协议、存储、Runtime 或 Rust 测试变更，不新增 Version Decision。
扩展现有单元测试与生产 ThreadWorkspace 浏览器夹具，覆盖候选稳定性、中英文切换、时间事实、计时导航及动效独立性。
删除旧可选 HTML 分隔区对照入口，以当前生产组件的几何、交互与截图验证取代。

验证：`pnpm typecheck`、`pnpm test`（246 个 Vitest 文件／2,803 项；Node 357 通过、2 项平台跳过）、
`pnpm build:desktop`、`pnpm docs:test` 与基于实际 main 基线的 `docs:check:ci` 通过。
`pnpm test:run-presence-ui` 在独立 Chrome profile 中通过 38 个场景状态、37 项交互记录及日夜主题的 6 组桌面尺寸；
另覆盖 200% 等效缩放、粗指针、系统／应用减少动态效果、forced-colors 组合、中英文即时切换、时间精确 Run 导航和终态收口。
人工浏览器核对了生产组件在 1440×920 下的日夜主题、28px 无底停止、整行悬浮浅红底及既有停止确认；控制台无错误。
夹具只替换 transport，不启动 Core 或真实 Runtime，不修改日常 App 数据。

后续 User 要求完全随机：分支 `rovai/execution-copy-random` 从 `9d3a9ed67767b8351142f3b7ef9bd27758b41a22`
创建同级 worktree `rovai-ai-execution-copy-random`。选句改为每个 Run/阶段独立、等概率随机，允许连续重复，
不再由 Run ID 哈希决定。Renderer 仅临时保留最近 512 个阶段选项，避免计时、快照更新、重挂载和切换语言
触发换句；完整页面重载可重新抽取。不新增持久设置，不修改样式、动效或真实进度优先级。
既有候选测试改用受控随机样本验证三个区间、连续重复、阶段独立性和中英文一致性，避免概率性断言。
后续验证：12 项定向单测、`pnpm typecheck`、`pnpm test`（2,803 项 Vitest，Node 357 通过／2 项平台跳过）、
`pnpm build:desktop`、文档门禁及 `pnpm test:rust:pr`（474 通过／1 项既有忽略）均通过。
独立 Chrome 的 `pnpm test:run-presence-ui` 继续通过 38 个场景状态、37 项交互记录和 6 组桌面尺寸。

## 执行入口与空状态（2026-10-20）

User 确认 HTML 交互稿后授权独立 worktree、PR 到 main 并合并。分支 `rovai/execution-entry-cleanup`，
基线 `1da9da7ccafa8fc896ca82958029c0f48770c41f`，worktree 为同级 `rovai-ai-execution-entry`。

生产变更只涉及 `ThreadDetailPopover.tsx`、`ThreadWorkspace.tsx` 和 `styles.css`：
移除入口 Hover/Focus 名单气泡，保留可访问人数／姓名、头像、双弧与原尺寸；将原位置菜单提取为同文件控件，
放到浮层标题栏，删除空状态中的独立“移到底部”。底部／右侧空记录保留位置控件，以便返回；
未激活草稿在三种已保存位置下都不新增执行控件。有记录时底部／右侧布局及稳定 Drawer host 继续复用。

保持 v1.72，属于局部可逆的 Renderer 调整；同步现有 UI 规范。没有新增协议、存储、Version Decision、
Runtime 或 Rust 测试变更。验收扩展既有执行台原生输入夹具，覆盖无名单气泡、可访问姓名、
空状态三位置往返、保存失败与重试、嵌套 Escape，以及未激活草稿；原有执行详情场景继续完整运行。

验证：`pnpm typecheck`、`pnpm test`（246 个 Vitest 文件／2,801 项、Node 357 通过／2 项平台跳过）
与真实基线的 `docs:check:ci` 通过。生产执行台原生输入夹具和状态切换夹具均通过；覆盖日夜主题、
1040／1440／2560 宽度、200% 缩放、完整过程阅读、Drawer identity、键盘焦点及空状态。
首次全量前端回归出现三项超时；对应 37 项单 worker 复核及完整 `pnpm test` 重跑均通过。

额外检查保留两个基线问题：手机执行夹具在 844×390 横屏断言详情高度应大于 40px，原始基线与本次
均测得 33px；`pnpm test:rust:pr` 的平台证据 owner 因 `docs/runtime-compatibility.md` 哈希不匹配失败
（Core library 427 通过、1 失败、1 项既有忽略）。直接读取基线 Git 对象得到文档 SHA-256
`9d3e34b827046ad071c350638c3317182e7061373eaf1a8fb31e89ea90fda6c2`，
基线常量仍为 `596f26ee3fdf0a6812737967e0e2f97cecb34a70595cf52a58d2309cdd93c3a5`。
本次不修改这两处既有行为或放宽断言；没有将这些检查声明为通过。

## Steer 入队回执与阻塞工具核验（2026-10-15）

User seq90–96 的可用性反馈由 [Delivery v18](../../contracts/message-delivery-v18.md) 收口。
Pi、Kiro、ZCode 在原生入队证据成立后确认接收，不等待消费；不改普通输入、版本门槛、数据库或上下文。
Pi 去掉额外消费等待和正文匹配状态，停止仍先清队列后 abort。ZCode 已接收但未 drained 的 guide
仍参加原执行结束清理；Provider 过载只映射固定安全错误，不自动重试。

- Pi 扩展既有 RPC／取消 owner，改为原生完全不发送消费事件：连续两条仍收到回执，延迟写入、
  延迟 ACK、停止先清队列、晚到 ACK 不污染后继继续覆盖。原消费门禁退出，取消和精确 RPC 关联不变。
- Kiro 扩展既有 ACP 回执 owner：原生 queued 通知合并正文仍按逐 RPC 回执确认，错误目标、
  queued=false 和终态后 ACK 不能接受。退出逐正文／injected 门禁，其他 ACP 的拒绝、迟到、owner 关联矩阵保留。
  回执归属在 reader 接收时判断；配对覆盖 ACK 后终态、终态后 ACK，避免 waiter 调度顺序把已接收改成未知。
- ZCode 扩展既有事件 owner 的精确 queued、重复与错误关联矩阵；新增
  `guide_receipts_precede_consumption_and_terminal_clears_the_queue` 扩展 owner，以内存双向流证明
  两条输入不依赖消费而返回，结束必须先清队列。仅事件 parser 不能覆盖回执 sender 已移除后 transport
  是否仍清理的跨 worker 回归；不使用进程、数据库或模型。
- 最小验证：`cargo test -p rovai-core --features extended-tests --lib active_input_` 与
  `cargo test -p rovai-core --features extended-tests --lib zcode::`。
- 真实模型统一通过 `probe-steer-version.mjs receipts` 的隔离 Core／Builder／Adapter 路径，记录工具释放前
  与最终结果；停止用例在确认入队但工具仍阻塞后取消，再普通续接。结果见
  [九种 Runtime 回执报告](../../research/runtime-monitoring/steer-queued-receipts-2026-10-15.md)。

版本缓存与展示分支按 User seq98 合入同一 PR。复核确认该分支未处理启动摘要错误，本次在补齐版本时刷新现有
config_digest；扩展已有 launch-version slow owner，沿真实 prepare／rebind／claim 路径验证 Pi、Qwen
版本补齐与版本检测失败两种普通启动均可领取。不新增 owner 或全局健康检查。
最小入口：`cargo test -p rovai-core --features slow-tests --lib launch_version_uses_the_frozen_program_without_blocking_ordinary_execution`。
本次属于局部可逆的回执语义对齐，未达到新版本决策的准入门槛；既有 Run／Host 边界保持。

## Claude 受管执行回执与启动期待插话（2026-10-15）

按 User seq86、seq88 实施 [Delivery v17](../../contracts/message-delivery-v17.md)。不调用真实 LLM，
没有修改数据库、正文存储或模型输入。生产变化在 writer／回执、Core 终态与启动路由、版本传递和 UI 投影。

- 既有 Claude writer／idle owner 改为覆盖内部 result 前后回显均接受；错 Session／UUID 拒绝，FIFO、
  可靠 idle 后缺回执不阻塞、退出后输出收集、取消零字节撤销及部分帧不重发保持。原“必须同前台段”
  断言随产品合同退出；进程／Run／Session 隔离继续覆盖。
- 既有 Delivery owner 增补 queued 和初始化阶段意图，不物化正文、不改初始输入；初始接受后才可投递，
  启动失败／停止不续跑。真实 success 命令分别覆盖 prepared 和 unknown 补充输入，不以手改终态替代验证。
- 新增 launch-version Core owner：旧 Pi 发现缓存会造成冻结版本缺失；仅发现探针测试不能验证 Core 缓存到
  冻结配置的传递。隔离 Core＋假程序覆盖精确路径、旧摘要拒绝、有效缓存和版本失败仍普通运行。
  最小入口：`cargo test -p rovai-core --features slow-tests --lib launch_version_uses_the_frozen_program_without_blocking_ordinary_execution`。
- 既有生产 UI 夹具补启动期入口、待插话／发送中及多人互斥摘要；版本表仍由 Core 拥有。
- 定向 Claude、Delivery、冻结版本、迁移／故障恢复、生产 UI、TypeScript、`pnpm test` 和文档门禁已通过。
  主线同步后的完整回归与安装证据见 [PR #772](https://github.com/murray17/rovai-ai/pull/772) 验收记录；
  不把可控协议测试解释为新增真实 LLM 实测。

## 消息回执对齐与 Claude 写入边界（2026-10-15）

以 main `95110b4b` 为基线实施 User seq74 的交互稿与 seq75 的两项补充修复。无数据库迁移、额外正文、
回执存储或提示词变化；CodeBuddy #762 和最低版本政策保持。

- Claude 复用既有 writer／idle 扩展 owner：可控 AsyncWrite 分别提供零字节 Pending 和一字节后 Pending，
  注入取消／原轮 result，检查唤醒、明确未接受与未知的区别、后继阶段无旧零字节输入、部分帧不重发，以及后台任务／idle 完整收尾。
  新零字节用例在修复前失败，修复后通过；只在同步 poll 中持有状态锁，不跨异步等待。
- 生产 UI 夹具扩展既有 Steer owner：12 类 Composer／回执路径、10 组消息回执 × 日夜 × 1440/1040，
  覆盖左右对齐、hover 不位移、键盘／复制／展开、失败／停止／无 Run、已接收但 Run 失败的互斥计数与图标。
  失败／停止汇总为“未完成”，详情区分两者；成功普通目标退出摘要。
- 验证通过：`pnpm typecheck`、`pnpm test`（Vitest 2714、Node 355 通过／2 平台跳过）、
  `pnpm test:rust:pr`（473 通过／1 既有忽略）、显式 extended-tests 的 Claude 3 个 owner（先核对清单），
  `pnpm test:steer-ui`、格式检查与差异文档门禁。
- `pnpm package:mac:daily` 的 arm64 签名检查通过；隔离 packaged Desktop/Core 冷启动、独立数据库／Skill／MCP 路径、
  日夜主题与零 Renderer 错误通过。验收脚本首轮因 `/var` 与 `/private/var` 的路径表示断言失败，改用同一目录的规范路径后通过，产品代码未为此改变。
- 本次不调用真实 LLM，不把可控写入测试解释为真实 Claude 事故复现。PR #769 只交付这些局部修复。

## Steer 局部修正（User seq54–63）

复用 `pi::host` 的消费／取消 owner 验证持锁延迟写入、Steer ACK 等待清队列、abort 到达时队列为空，
以及停止后原生 streaming 事件不能重新开放输入；复用 `claude_control` 的 writer／idle owner 验证
包含／不包含 UUID 的原轮 result、后继回显与尚未写入的旧帧不能跨阶段。沿用扩展层，不新增 Rust owner。
`delivery_queue` 的冻结准入 owner 同时验证新消息关闭撤回、旧标记只读投影与直接 API 拒绝。
生产组件 UI 夹具覆盖空输入／输入／清空时的按钮切换、队长运行时只提及空闲队员、执行结束、多人混合摘要、成功／未知无撤回和普通待发可撤回；
交互稿复用相同组件；合并门槛包括默认／扩展回归、文档门禁和桌面构建，安装前另做隔离打包验收。
实际键入并选中提及、再添加所有队员及删除提及，验证按钮在草稿延迟保存前已使用实时接收者。

## Steer 合入前自检（2026-10-15，User seq47）

以主线 `1681b99e` 为合入基线。主线 203 的操作格式与分支 203 的 Steer 结构分别识别，
204／schema 154 只补缺少的结构；既有填充夹具追加分支 203 的 accepted／unknown／prepared 保全、
回执保存失败回滚及重复打开验证。来源、视图和去重约束不完整时拒绝准入。
历史数据库矩阵沿用既有 owner 并归入 extended-tests，不新增平行测试。

Desktop Main 精确开放 `runtimeInputs.reconcile`；生产 Composer 以 continuation 物化后的正文预览，
提交时依据 flush 后正文和点击时 Run 快照计算目标。Pi Start／Steer 共用图片授权字节准备、
模型能力校验、MIME／大小检查和发送前证据；扩展既有 RPC owner 检查原字节与拒绝零写入。
规范与需求审查分别复核以上修复；既有 CodeBuddy #762 不关闭。
收尾复现了 waiting／approval 状态下准备 Steer 的拒绝；仅补充输入接受 waiting，普通首次输入仍要求 running。
沿用多输入 owner 验证回执不解除原等待，修正前红测、修正后定向绿测分别保留。

User seq49 的存储复核沿用普通输入和执行记录的现有合同：Steer 不复制最终输入的各节正文，
也不持久化 `canSteer` 或原生输入回显。既有多输入恢复 owner 补上退役快照列保持 NULL、最终 Blob
原字节可读和事件无输入正文的断言；删除 Read Model 的未使用重复查询。
隔离打包存储升级脚本使用合并后的 schema 154，继续验证旧正文、格式 4、输出预算、文件展开和重启不重投。
验证结果与审查分别记录于[合入前自检](../../research/runtime-monitoring/steer-release-review-2026-10-15.md)。

## Steer 版本复核（2026-10-15，User seq44）

CodeBuddy 从离散名单改为 `>=2.109.1`；按 User seq46 移除大版本上限及推荐版本。
增加专用 ACP `session/steer` 与原生请求归属，
仅明确方法不存在时复验原执行后使用旧并发 Prompt；识别新版精确 metadata 通知。
普通执行资格、共同上下文、数据库和 UI 保持。ZCode 对 User 使用 App 3.12.2，内部沿用内核核验。
Claude 2.1.81／2.1.83 官方包及 sub2api 实测确认当前接线边界。

真实 LLM 主验证十个尝试共 30 case：26 通过、4 失败全部归档；
结束协议补齐后的构建另做结束／失效目标 1/1 补验，总计 31 case。CodeBuddy 2.167.0 修正后三次连续输入与三项
停止／结束均通过；2.133.1 前后各 3/3；2.109.1 新复测 2/3，不关闭 #762。
TRAE CN 0.207.1 完成连续输入、附件、普通排队、多目标、停止续接与结束边界。
准确范围与二进制身份见[报告](../../research/runtime-monitoring/steer-version-followup-2026-10-15.md)。

Rust 扩展既有 ACP 回执 owner、metadata owner 与 frozen Run 准入 owner，三个定向测试通过；
没有新增测试 owner。完整门禁结果记录于报告末尾。

## 2026-10-02 Run 内容块与 command 组分页

- 基线为 `f229ce3edf24d4054499babf98b0b3d984e46868`。
- Core 读取时薄索引构造完整组摘要，主线块、子窗口与输出分别按需；旧 RPC 和 schema 2 调用仍有效。
- Renderer 主线首屏 4–24 块、历史 12 块，组内 24 项；首次不足视口有界续接，无嵌套滚动框。
- Rust 测试准入：扩展原有 slow-tests 的 SQLite pagination owner，复用完整 schema fixture 覆盖万条组、游标、归属与旧子项变更。
  纯命令语法 proof 使用无 I/O 的独立单测，拥有与读取计数相关的静态语法边界，不复制 SQLite fixture。
- 初步隔离样本：10,000 commands 的首屏（组摘要及后一正文）1,621 bytes，单次本机读取约 325 ms。
  这是单 fixture 观测，不是跨机器基准；薄索引仍需全量元数据扫描，有序载体候选索引为 O(N log N)。
- 自动验收复用生产 Run/Tool 组件和临时 Electron userData，无 Core/真实 Runtime；覆盖底部/侧栏、日夜主题、
  初次补齐、组内与主线失败重试、独立游标、缓存、输出/diff 惰性读取、键盘和位置锚点。
- 最终验证记录见下；不据本机模拟扩大真实 Runtime/移动设备资格。

审核修正：规范轴发现逐 Shell 全 Run SQL 扫描和 generic Shell 可见性分歧；需求轴另发现流式正文遗漏、自动组分页
误关跟随、静止加载边界无法由新滚动意图重启。改为批量候选索引，现代载体只检查相邻 Core；无 digest 历史结果
按候选惰性取证。共享载体与可见性 fixture 覆盖两端规则；扩展既有正文 owner，验证 1,000 个 delta 不写 SQLite
但窗口正文继续增长。组自动续接保留跟随，新 wheel/key 即使不发生 scroll 也重新检查边界。
新增样本：10,000 带 canonical 的载体／Core 行（相同 digest，保留歧义）读取约 458 ms；此数字同样是本机单次观测。

复核补充相邻历史 start/end 的空区间保护，原 SQLite owner 覆盖未关联 Shell 仍独立可见。
规范轴 3 项、需求轴 5 项发现全部关闭（两轴有重叠），两名独立审核者在合并基线 `1111eadc` 确认通过。

最终本地证据：

- `pnpm typecheck`；`pnpm test`：233 个 Vitest 文件／2,490 tests 通过，Node suite 328 通过、2 项 Windows-only 跳过。
- `pnpm test:rust:pr`：workspace 默认 owner 441 通过、1 项既有人工 smoke ignored；并定向执行两个 `slow-tests`
  owner：SQLite pagination 和 streaming text（各 1 项，非零）。新增测试复用既有 fixture，不扩充默认 SQLite 集成 owner。
- `pnpm test:camp-open-projection`：11 项通过；`pnpm test:command-view`：1 项通过。合并最新 main 后再运行
  execution-window、block-pagination、command-interaction 三个受影响 Electron 模式，3 项通过。
- `pnpm build:desktop`、`cargo fmt --all -- --check`、`pnpm docs:check:ci` 通过；文档门禁使用当前 PR base `97aa3fde`。
- 上游 Run 最小初始宽度／Windows 窗口关闭改动已合入；只解决版本文档末尾追加冲突，并保留双方内容。

最初全套并发执行时出现既有 evaluation-host 等待超时及 Electron 资料卡返回焦点失败；停止并发 Electron/构建后，
完整原门禁通过，未降低断言或修改无关产品逻辑。CI、PR 与最终 merge SHA 由 PR 和任务完成记录保留。

## 2026-10-08 取消普通执行默认 24 小时上限

- 基线为 heartbeat 移除提交 `3e6c22fc`，任务分支 `rovai/unbounded-default-execution`。
- 公共 `freeze_camp_turn_execution_budget` 对缺省预算与显式 null 均冻结为 schema 2、无 deadline；
  有限时长保持请求值，正数、时长范围和截止时间溢出仍拒绝。Run/A2A 数量限制继续使用原上限。
- 核对生产创建路径：Single Chat 直接发送与 Pending 发布共用 `admit_single_chat_message`；
  普通 batch 消息及其排队发布不创建 CampTurn 预算。没有其他入口补回普通 24 小时默认值。
- 历史 migration 的 86,400 秒常量改名为 `LEGACY_EXECUTION_ELAPSED_SECONDS`，数值与迁移逻辑不变。
  不新增 migration、不改写历史或已冻结预算。Automation、评测显式策略及操作超时不变。
- `process_execution_budgets` 生产逻辑没有修改：继续等待有效 deadline；没有 deadline 时仅等通知。
- 测试扩展既有 owner，没有新增独立测试：公共预算 owner 验证缺省/null、两天时长、数量上限与溢出；
  Single Chat 发送、私有终态和 FIFO owner 验证新 queued/running Run 推进两天仍无时间取消；
  FIFO fixture 的显式两天预算在一天未到期、两天时结算并隔离 Run 一次；原 driver 空闲 owner 在 active
  schema-2 Turn 下验证两天内任务 poll 与 SQLite VM 操作均无增量。原手动停止、恢复、取消、Automation 超时和
  v47 历史迁移 owner 用作回归。
- 隔离回归通过：`pnpm test:rust:pr` 453 项通过、1 项既有真实 Runtime smoke 按声明忽略；
  `cargo test -p rovai-core --features slow-tests --lib <owner>` 覆盖公共预算 3、Single Chat 9、driver 2、
  Automation 9、Runtime 34、legacy execution budget 2、Camp Open 3，共 62 项；额外使用
  `--features legacy-migration-tests` 运行 v47 冻结 owner 1 项，总计 63 项不同定向用例通过。
  所有定向命令先核对 `-- --list` 非零，重复回归不重复计数。
- `node --test scripts/lib/qualification-evaluation.test.mjs` 22 项通过；`pnpm docs:test` 10 项通过；
  `cargo fmt --all --check`、`git diff --check` 通过。
- 文档门禁使用同基线、包含完整改动的干净验证 worktree，执行 `pnpm docs:check` 与
  `DOCS_BASE_REF=3e6c22fc pnpm docs:check:ci`；日常工作区的本机原型保持原样。
  仅使用隔离测试 fixture，不启动日常 App 或真实模型；48 小时推进使用确定性测试时间，并非实机连续运行两天。

## 会话内队员占位

初版在 User 确认 v5 HTML 后授权独立 worktree 实现。下列保留初版验证记录；后续增量见本节「停止区分隔与重试恢复」及「单行进度读取恢复」。基线 `f9acc2395283d49f0ce247dc0af2207c155f6eb6`；
初版为 Renderer 增量，无需治理文档主线前置，不修改 Core 或模型上下文。
状态 `ready`；验证后提交、推送上述分支，按 User 偏好不自动创建 PR，保留 worktree 供后续验收。

- `ConversationRunPresence` 作为消息时间线末尾独立节点，消费同一 Evidence/live progress；复制／回复、消息分组和产物布局不变。
- 轻量 open/re-entry 复用 `ExecutionWindow` 的 blocks API，单块恢复最新正文/命令，并以既有变化水位更新；缓存窗口与 Drawer 历史阅读隔离，不读全文 Blob、不增加轮询。
- `conversationRunPresence` 只投影实际运行／已开始等待及每位队员最新公开 batch 失败；顺序服从公开消息 sequence，头像是否重复按精确 Run 判断。
- 消息区确认停止使用原回调及 Run version；`ContinueAgentRunButton` 增加内联重试外观，共享原请求身份与未知回执核对。
- CSS 复用 v5 的 30px 行、14px 状态/工具图标、26px 停止按钮和单行省略；粗指针 44px，日夜主题及 reduced-motion 共用语义 token。

验证：

- `pnpm typecheck`、`pnpm test` 通过（240 个 Vitest 文件、2621 项用例；另有 339 项 Node 测试通过、2 项平台跳过）；新增 5 项占位投影、8 项 ExecutionWindow 及原有产物渲染回归通过。
- `pnpm test:run-presence-ui` 覆盖 8 类场景、37 个阶段、真实增量 Evidence 模拟、交错消息、原按钮显隐、停止确认、重试拒绝／未知回执及草稿保留；额外验证轻量 open 无 Evidence 时单块恢复命令、增量正文且不读 Blob。
- 与 User 确认的 v5 原文件逐项比对行高、间距、字体、颜色及停止按钮：日夜主题 × 1040×700、1440×920、2560×1440 共 6 组通过；另通过 200% 等效布局、44px 粗指针目标及 reduced-motion。
- 原有 `pnpm test:run-continuation-ui` 及 `execution-state-transition` 浏览器回归通过；`pnpm test:rust:pr` 为 465 passed、1 ignored；`pnpm package:mac` 成功。
- `pnpm accept:runtime-activity-ui` 完整通过：隔离桌面包/Core 的 13 类结构化 Runtime 夹具、冷启动命令恢复、紧凑消息尾占位、执行台三种位置、工具正文阅读恢复、停止、日夜主题与 200% 等效布局均通过。浏览器和桌面验收使用受控证据与命令回执，不代表真实模型执行。
- 验收同时复现并修复底部执行台高度测量晚于阅读位置恢复的问题：等待高度边界提交后恢复，原 3% 精度断言保留；底部往返前后外层比例均为 `0.3715415`，正文比例均为 `0.5297483`。最终修复再通过类型检查、执行台浏览器回归与完整桌面包验收。

验收维护：主线 Built-in transport 的断言仍为 36，已在未改动的基线重现并与当前 37 同步；
通用桌面夹具的 Manifest 32 更新为 33，按当前 Accepted Input Recovery v8 检查结果不明 Run 的失败终态和主动继续，
并使用当前带数量的标签结构、“智能体默认”文案、执行台统一背景及重入总览契约；Runtime 断言按成员身份定位，已停止步骤计入收口总数。浏览器关闭等待拥有的进程退出，解除 Crashpad 继承日志管道导致的悬挂；
缺少浏览器时保留清晰的未执行提示，额外验证启动失败能够释放资源。未修改 Core 恢复规则或模型上下文。

本地证据保存在 worktree 的 `docs/prototypes/run-presence-implementation/`（忽略的生成物），含浏览器逐项
对照、桌面验收 JSON 与截图。最终隔离 `userData` 为
`/private/var/folders/pm/zmpfxggd0glcm8vx3p3y3mmr0000gq/T/rovai-presence-native-layout-4c6zdmds/user-data`，
Skill Library 为其 `managed-skill-library/`；未安装、重启或改写日常 App。

### 停止区分隔与重试恢复（2026-10-11）

在 `2890a04251774e348f01444f60eb9bc4bf777ccf` 上继续使用原 worktree 和分支，按 User 选定的 v10
「停止区分隔」实现；随后按 User 修正恢复 v8 默认中性色、悬浮红色的停止按钮。
该次合同为 [Run Process Detail Surface v48](../../contracts/run-process-detail-surface-v48.md)。

- 透明行内增加 1px × 16px 操作区分隔，36px 行高、34px 内容入口、26px 停止按钮；粗指针扩大为 44px 目标。
  进行中图标使用执行台颜色与动画，停止图标提取为共用组件。保留单行流式省略、消息顺序和原复制／回复显隐。
- `AgentRunView.hasAcceptedContinuation` 从 `camp_run_continuation` 与真实 Delivery 派生；同一读取覆盖
  完整快照和轻量打开。受理后收起旧失败入口，切群／刷新可恢复，不依赖组件 Set 或有界 Delivery 列表。
  切群先展示缓存时暂不呈现中断行，权威读取完成后再判断，避免缓存短暂复活旧入口。
  旧 Run 状态/version 不变；新 Run 失败只重试新 Run，执行台仍允许对历史 Run 多次主动授权。
- 消息区提交中显示「正在提交…」，回执丢失只保留普通重试，内部继续复用同一 commandId；没有新增结果未知状态。
  数据库结构、调度、授权命令和模型上下文均不变。

验证证据：

- `pnpm typecheck`、`pnpm test` 通过：240 个 Vitest 文件、2621 项用例；339 项 Node 测试通过、2 项平台跳过。
- `pnpm test:run-presence-ui` 通过 37 个场景阶段、19 项交互记录、6 组主题/尺寸，以及 v10 原文件的 6 组几何/排版对照；
  单独验证双主题的默认中性色、悬浮红色、鼠标移开恢复、200% 等效布局、粗指针与 reduced-motion。
  暂缓调度领取后实际点击侧栏切群再返回（含旧缓存预览）、完整刷新，旧失败行均不复活且只有一条等待 Delivery；
  后继失败点击指向新 Run；执行台两次主动继续分别产生独立授权，返回消息区仍收起旧提示。
- 扩展既有 Rust owner `user_continuation_preserves_source_and_claims_independent_fifo_batches`，覆盖事务回滚未受理、
  已受理但尚无新 Run、SQLite 重开与轻量投影恢复、source version 不变、后继 Run 不继承源 Run 的受理标记。
  使用真实 SQLite 验证持久化边界；未新增重复测试 owner。
- `pnpm test:rust:pr` 通过 465 项，1 项忽略；定向扩展 owner 通过。`pnpm test:run-continuation-ui`、
  `pnpm build:desktop` 与文档通用门禁通过；最终定向 App、界面语言与占位测试通过。

截图与浏览器报告保存在 worktree 的 `docs/prototypes/run-presence-divider-implementation/`（忽略的生成物）。
浏览器使用生产 React 组件和模拟服务端记录；Core 测试使用隔离数据库。这次未运行真实 Runtime，未安装或重启日常 App。
完成后提交并推送原分支，按 User 偏好不自动创建 PR，保留 worktree。

### 单行进度读取恢复（2026-10-11）

在固定提交 `63c3f2be1dea1be0b5de729a53f033dbdc2033fc` 上复现：首次 page 失败后，连续三次
refresh 不再请求；首次 page 在途期间收到更新也被丢弃。User 随后授权在原 worktree 修复。
当前边界为 [Run Process Detail Surface v49](../../contracts/run-process-detail-surface-v49.md)。

- `ExecutionWindow` 先记录在途失效，再判断是否已有数据。活动尾窗首次失败可由新更新或连接
  resync 重新读取；多个在途更新合并为一次补拉，持续失败不自行循环。未读取窗口保持冷态，
  执行台历史分页仍保留显式重试及方向／游标，释放窗口清除待刷新并隔离迟到回执。
- 单行预览与 Thread 复用同一 Evidence 合并函数，先按身份／版本／流式增长合并，再投影内容；
  移除旧恢复结果优先于全部实时进度的选择，避免正文回退，并拒绝旧版本流式事件覆盖新恢复记录。
- 没有 CSS、按钮或 Core 改动；排队、完成展示、已受理重试收起及 v8 默认停止色保持。

验证：`pnpm typecheck` 通过；`pnpm test` 为 241 个 Vitest 文件、2627 项用例通过，另有
339 项 Node 测试通过、2 项平台跳过。新增读取类测试覆盖失败后恢复、慢首读补拉、持续失败不循环
和释放后不补拉；Evidence 合并测试覆盖新旧版本两种方向及同版本流式增长。

`pnpm test:run-presence-ui` 使用生产 React 组件和受控服务读取，验证无 Run 字段变化的重连原位恢复、
慢首读后无须新通知即可追上、补拉延迟时新实时正文不回退；原 37 个场景阶段与按钮／重试回归通过。
`execution-state-transition` 浏览器回归、`pnpm build:desktop` 及文档通用门禁通过。
本次没有运行桌面包或真实 Runtime；验证不依赖启动或修改日常 App。

## 执行行固定位置、原文逐行与 RunCard 高亮（2026-10-12）

User 确认 v12 并要求实施；基线为 `1edacb5348ae22f9a34d404b4a0f18adde197de1`，
分支 `rovai/conversation-presence-stability`。Renderer 增量，不改变 Core、数据库或模型上下文；
当前边界见 [Run Process Detail Surface v50](../../contracts/run-process-detail-surface-v50.md)。

- 每 Run 使用既有已领取输入锚点，只有自己的已提交公开消息推进位置；消息／产物顺序保持。
  分页与切群使用现有投影恢复，行组件按 Run ID 保持身份，停止确认和读取窗口不因移动重建。
- 正文只按原文换行在一个物理行内推进，保留空行间的最后非空内容；完整原文仍在执行详情。
- 复用 RunningText 扫光并去掉左侧运行圈，保留工具图标、停止区和失败／等待状态；
  减少动态效果和强制颜色仍显示实时文字。时间线预留滚动条空间，避免停止目标横向移动。
- 更新已有浏览器夹具与 owner 测试，没有引入演示依赖或新的动画库。

已通过类型检查、7 项投影／正文单测及 30 项既有产物测试，生产组件浏览器回归通过 37 个阶段、
原始 LF／CRLF／空行、单行几何、高亮、停止／重试、草稿、重入读取和 6 组主题尺寸、
200% 等效布局及粗指针检查。截图位于本地忽略目录 `docs/prototypes/run-presence-v12-implementation/`。
完整 `pnpm test` 已在提交 `4709bf3b` 的干净检出通过：242 个 Vitest 文件／2641 项用例，
Node 脚本 339 项通过、2 项平台跳过，文档与 Skill 门禁通过。主 checkout 的旧本地原型 Markdown
坏链接保持原样；验证检出只复用同一锁定依赖，关闭 pnpm 自动重装，不跳过任何测试。

`pnpm package:mac` 与 `pnpm accept:runtime-activity-ui` 通过。后者为生产桌面包／Core 的
13 Runtime 受控数据验收，覆盖执行行恢复、三种执行台位置、两主题、2K 居中、紧凑窗口、
200% 布局、滚动、工具详情与停止。App 使用一次性 `userData` 和独立 Skill Library／MCP config；
不代表真实 Provider 请求验收。最终报告在上述目录的 `native/runtime-activity-acceptance.json`，
隔离路径与代码提交记在 `isolation.json`。

浏览器补充验证自己发送后 DOM／焦点保持，以及完整重载确实进入新文档。桌面验收保持原有
点击命中与主题色断言，改为等实际布局／主题传播完成后检查；紧凑窗口按当前 Run 的真实锚点
定位。验收发现的滚动条 6px 中心偏差已通过两侧对称预留消除；首次发送前的中间产物、
未加载输入锚点与时钟倒退均不会把执行行带到新消息后。

## 执行反馈减速与动态效果入口（2026-10-13）

User 确认 4.8 秒、执行行右键入口及连接／处理两阶段文案，并授权独立 worktree 实现与 PR 合入。
基线 `79b156d71f6921245c7e5bcb1d138ccfc7c4967b`，分支 `rovai/conversation-motion-feedback`；
边界见 [Run Process Detail Surface v51](../../contracts/run-process-detail-surface-v51.md)。

- RunningText 全部消费处统一为 4.8 秒，含会话执行行、RunCard 和单聊反馈；
  外观“始终减少”、系统 reduced-motion 与 forced-colors 隐藏高亮层，实际内容仍推进。
- 执行行保留左键详情，右键／长按／键盘菜单可直达外观既有选择器；
  复用设置导航，不改写记住的分类，Esc 在菜单焦点锁释放后回到执行行。
- 初始化使用 Run 的 runtime_initializing，真实受理后转为处理兜底；停止、失败和等待优先，
  不新增计时猜测、思考正文、后端状态或迁移。

类型检查、242 个 Vitest 文件／2656 项用例、文档治理与其 10 项单测通过。
生产组件浏览器夹具通过 37 个阶段、6 组主题尺寸与 26 项交互记录，包含
右键／Shift+F10／长按松手、设置聚焦与保存、减少动态效果、强制颜色和既有锚点／重试回归。
外观保存使用隔离内存适配器，未启动日常 App、Core 或真实 Runtime；BusinessApp 的设置跳转
复用既有离开保护与草稿 owner，浏览器夹具只验证组件路径，不替代完整 App 的导航验收。

## 执行行与回复产物顺序（2026-10-13）

User 确认修正执行行拆开回复与 Files Changed／入队卡片，以及连续输入后新执行回插到上一轮回复之前。
基线 `997856a8317531b6daaeb3c0d27a20644f4aaaaa`，分支 `rovai/run-presence-order`，独立 worktree 实施。

- Snapshot / Open 的 Run View 直接投影已持久化的启动公开消息边界，输入锚点与模型上下文不变，
  没有迁移、新查询或新持久副本。精确读取合同见 [Camp Open Projection v27](../../contracts/camp-open-projection-v27.md)。
- 执行行初始使用冻结边界，自己的公开回复后才推进；插入时越过锚点所属 Run 的整个连续输出组，
  同一队员不同 Run 仍显示各自身份。边界见 [Run Process Detail Surface v53](../../contracts/run-process-detail-surface-v53.md)。
- 单元覆盖排队输入、后来插话、时钟回拨、分页与重入、旧字段兼容、连续回复和跨 Run 卡片组。
  生产组件浏览器夹具新增明确 DOM 顺序断言，不用同一个投影函数充当预期结果。
- Rust 扩展既有分页 owner 为 `camp_open_run_titles_and_start_boundaries_survive_message_paging`，
  保留摘要全部 case，增加冻结序号与旧 null 在 Open / Snapshot 中的投影断言；没有新增独立 Rust fixture。
  该 owner 属于 `slow-tests`，必须显式开启；仅 `extended-tests` 不执行它。

本机验证：`pnpm typecheck`、`pnpm test`、`cargo check --workspace`、Rust 格式检查通过。
定向执行上述分页 owner，以及 `camp_open_preserves_business_state_without_reading_event_history`，
验证有界分页读取、wire 字段与零事件历史访问。生产组件浏览器验收通过 38 个阶段、6 组主题尺寸、
28 项交互记录，包含新初始位置、完整附属卡片、resync 及仅在自身公开回复后移动。
浏览器使用独立临时 Chrome profile 与合成投影，Rust 使用隔离数据库；没有调用真实 Runtime。

## 执行行误回到启动状态（2026-10-13）

User 报告远程执行行在公开回复后再次显示连接／处理文案，随后确认 dsh 与 Trae CLI 也有同样现象。
基线 `50d50d3a46ec409420a9c1382ab5101ba16892bd`，分支 `fix/run-presence-startup`。
截图对应的只读运行记录显示：GitHub Copilot 已产生工具活动，输入受理却到 prompt 结束才确认。
共享预览把 `runtime_initializing` 无条件置于实际活动之前，导致同一 Run 被错误呈现为仍在连接。

- 按 [Run Process Detail Surface v52](../../contracts/run-process-detail-surface-v52.md)，在共享预览内部
  保留原始 Evidence 的 Run / executionEpoch 归属，再投影实际活动；不新增 Adapter 名称分支。
- 初始化期间只允许当前 Run、当前轮次的公开正文和工具替换连接反馈；旧／缺失／未来轮次、
  其他 Run、空白正文与原生阶段元数据仍不能覆盖。失败、停止和等待优先级不变。
- ACP 的 response-only ACK、交付水位及恢复隔离不变；没有 Rust、数据库或模型上下文变更。

测试准入：扩展既有 `conversation-run-presence.test.ts` 的启动反馈 owner 与
`scripts/lib/run-presence.test.mjs` 的生产组件夹具，没有新增独立测试 owner。
修复前失败输入是 `runtime_initializing` 与同轮次正文／工具同时存在；单元覆盖选择与轮次隔离，
浏览器覆盖实际共享组件。完整远程探针补足纯组件无法证明的 HTTP/SSE 读取、公开消息移动与重连。

本机自动验收结果：

- `pnpm exec vitest run apps/desktop/src/renderer/src/conversation-run-presence.test.ts apps/desktop/src/renderer/src/execution-events.test.ts`：2 文件、11 项通过。
- `pnpm typecheck`、`pnpm build:web` 通过；构建保留既有大 chunk 提示。
- `pnpm docs:test`（10 项）、`pnpm docs:check` 及相对上述基线的 `pnpm docs:check:ci` 通过。
- `pnpm test:run-presence-ui`：37 个阶段、6 组主题尺寸、27 项交互记录通过，含回执前后的当前工具、
  锚点与消息顺序、原文增量、停止／重试、慢读取和恢复。
- 同一隔离 Host / Chrome 远程探针分别加载已安装旧 Web 和候选 Web：旧版在正文、公开回复、
  工具和断线恢复后持续显示连接，复现通过；候选版显示当前活动，晚到 ACK 不产生状态回退，
  完成后执行行移除。包含 700 ms 延迟读取、390 px 窄窗口及主动切断 SSE 后恢复；两组无浏览器错误。

远程探针使用独立临时 data-dir、Skill Library、MCP 配置、Runtime 文件根与 Chrome profile，
只在合成数据库中注入执行记录，没有调用真实 Runtime；dsh / Trae 的真实模型运行不是本轮验收项。
未写入日常数据库，未安装或重启日常 App。修改只交付任务分支，待后续发布后生效。

## 执行行队员卡片与模型（2026-10-13）

User 反馈独立执行行缺少头像／姓名卡片入口与模型展示。基线
`a8704823a219334ac73603bc6bfcc5c7dde16373`。

- 将原消息头的队员卡片触发组件提为共享组件，执行行接入同一弹层、键盘与焦点路径；
  离开／删除队员保留静态身份，同 Run 回复后的执行行省去整组重复身份。
- 模型摘要与浮层复用消息组件。Run 的模型投影复用公开消息的冻结选择／默认观察函数，
  补齐适配器与强度；不读取当前队员配置，也不增加查询、数据库字段、事件或配置副本。
  旧 Host 的仅 modelId、null、未观察默认值分别按已有事实呈现。
- 当前合同为 [Camp Open Projection v29](../../contracts/camp-open-projection-v29.md) 与
  [Run Process Detail Surface v54](../../contracts/run-process-detail-surface-v54.md)。
- 扩展既有 Camp Open 零事件历史访问 owner，核对 Snapshot / Open 的显式选择和默认观察。
  选项矩阵仍由 `message_model` 纯函数 owner 负责，没有新增独立 Rust 测试或数据库 fixture。
  最小命令为 `cargo test -p rovai-core --features slow-tests --lib read_model::camp_open_slow_tests`
  和 `cargo test -p rovai-core --features slow-tests --lib model_metadata_uses_frozen_options_and_default_only_observation`。
- 生产浏览器 owner 增补头像／姓名点击、Enter／Space、关闭与焦点归还、当前资料与冻结运行模型的区分，
  以及跨适配器、默认／观察／旧 Host／缺失记录、队员删除／离开和连续回复；原执行行按钮数量断言
  只统计活动行本身，新增资料入口不计入停止／重试区。缩放窗口使用长模型名检查溢出。

类型检查、242 个 Vitest 文件／2658 项用例、5 项 Camp Open owner、1 项模型投影矩阵、
Rust 格式检查及文档治理通过。生产浏览器验收通过 38 个阶段、6 组主题尺寸与 29 项交互记录，
包含新入口及原有顺序、停止、重试、远程记录恢复回归。浏览器使用隔离临时 Chrome profile 与合成投影，Rust 使用隔离数据库；
没有启动日常 App、Core 或真实 Runtime。

交付前同步主干 `ffabe40b3`（PR #739 的停止文字确认），保留其非模态气泡、错误恢复、中英文和长姓名规则。
解决共享组件导入与浏览器夹具的冲突后，再次通过类型检查和完整执行行浏览器验收。

## Steer 合并与资格收口（2026-10-15）

User seq40 授权整个收口。主线 d6ae891f 与 Mission 064 b8349985 合并；新增 Migration 203／schema 153、
public Manifest 39，分支 37／14／10 与主线 37／12／6、38／13／9 保留原字节。
最终同步 main 2d4c61af7 的日期标记及锚点作者读取，补验普通测试、读取 owner 和生产界面。
Core 按活跃 Run 冻结身份提供 canSteer／reason；普通执行资格独立，实际发送前及原生 owner 校验继续收口。
TRAE CN 接入 `_session/steering`；CodeBuddy 异常保留原样并追踪。模型可见变化只继承主线发送者投影，
[逐段对照](model-context-change-steer-merge.md)不增加 Steer 提示词。

新增测试 owner：来源收敛拥有两条 199 的结构识别及幂等；populated legacy upgrade 拥有 accepted／unknown／
未完成来源的精确保全；Steer admission 拥有 UI/Core 共同冻结资格，fault recovery 拥有 ACK 崩溃窗口与后继 fence。
均需 SQLite 事务验证，不能由 Adapter 小文本探针替代。已有 ACP 回执 owner 扩充 TRAE；新 race outcome
断言器的反例证明重复、错轮和全失败会被发现。命令、结果、真实版本及模型见
[收口报告](../../research/runtime-monitoring/steer-hardening-2026-10-15.md)与其逐次证据。
九种 Runtime 均有合并后正例，TRAE 3/3；旧 Pi 0.87／Kiro 2.7 普通执行和提前排队真实通过。
CodeBuddy 2.132 新试验 3/3 通过，原失败保持未知归因，在问题 #762 追踪；不自动关闭。

## 用户 Steer（2026-10-14）

User seq18 确认 [R3](model-context-change-steer-shared-input.md)，实施分支 `rovai/mission/064`。
共用普通动态上下文与 RUN_INPUT，执行身份和环境保持冻结；仅 Runtime 层区分开始执行与注入。
用户一次多队员发送按队员能力处理，支持附件及纯附件；保留原有视觉风格及普通消息回执。
首批接入 Codex turn/steer，其余 Runtime 当时忙碌时排队。未安装日常 App，未创建 PR。
完整 [15 类 Runtime 报告](../../research/runtime-monitoring/steer-2026-10-14.md) 与 [证据索引](steer-verification.json)
区分原生探针、产品验收和尚未验证的边界。

新增的唯一独立 Rust owner 是 `delivery_queue::tests::active_inputs_preserve_initial_context_and_unsubmitted_sources`
（extended-tests）：一个 Run 的第二条输入在原实现中会复用第一份 Manifest／回执，旧单输入 fixture
不能覆盖这个事务边界。因此复用 DeliveryQueue fixture 增加该 owner，检查来源隔离、同水位多输入、
恢复原字节、逆序 ACK、目标 Run／epoch 失效、正常结束回队列、取消后不重启、未知不重发及迟到回执。
这些是持久化与跨模块事务语义，不能仅以纯函数测试替代。没有删除或禁用原测试。
迁移 199 回滚与旧证据逐字保留扩展既有 member_routing / claim_context 迁移 owner；
历史迁移 fixture 先恢复真实旧 schema，再用正式升级链回到当前 schema 后调用新业务 API。
版本断言更新为当前 37/14/10，既有旧数据、错误分支、FK、事务回滚断言保留。
既有 Codex 真实子进程夹具补充指定 turn 的正向接受／读取、目标不匹配、校验拒绝、内部错误与
Host 退出矩阵；只有明确的原生校验拒绝允许回队列，内部错误和传输中断保持未知。未为此增加独立测试。

主要复现入口（Rust 使用本机已配置的 rustup）：

```sh
cargo test --workspace
cargo test -p rovai-core --features slow-tests --lib context::
cargo test -p rovai-core --features extended-tests --lib delivery_queue::tests::
cargo test -p rovai-core --features extended-tests --lib db::member_routing::tests::
pnpm typecheck
pnpm exec vitest run apps/desktop/src/renderer/src/ThreadWorkspace*.test.ts apps/desktop/src/renderer/src/composer-*.test.ts apps/desktop/src/renderer/src/camp-composer-local-store.test.ts
node --test --test-name-pattern='Steer uses' scripts/lib/camp-open-projection.test.mjs
pnpm test:composer-input
pnpm docs:test
pnpm docs:check
DOCS_BASE_REF=41c8ca19238de8465c23ff0c030f5c7620dd2c02 pnpm docs:check:ci
```

真实 Smoke：先构建 Core 和 `rovai` CLI，放在同一产品 bin 目录；创建一个新的空绝对路径目录，运行
`node scripts/smoke-steer.mjs <空目录> <Core绝对路径>`。脚本明示独立 data、Skill Library、MCP、cache、
workspace，记录 Core SHA-256、实际 Runtime 版本、每条输入 Manifest、目标及结果文件。
使用现有登录和 Runtime 默认模型，本次不是固定模型质量 A/B。

最终默认 Rust workspace **471 passed，0 failed，1 个既有 ignored**；上下文 slow owner 53 项、
Delivery 与迁移定向 39 项通过，首次扩展失败项修正后的 19 项定向 owner 也已逐项通过。
Codex 子进程错误分类 owner、前端 12 文件 123 项、两项 Composer 集成、类型检查、双主题 UI
12 组（含 900 px / 200% 缩放）、文档测试及带基线治理均通过。未重跑整个扩展集；首次
992 passed / 16 failed / 8 ignored 的原日志保留，15 项在定向复测中修复，剩余一项为下述基线失败。

验证结果以 [JSON 索引](steer-verification.json) 为准。完整 12 Case 语义 Gate 缺固定 Judge 未运行，
保留证据不足。扩展套件中的 macOS provenance / IdentityChanged 失败在实施前 HEAD 的独立源码归档
中复现，没有修改或跳过该安全检查；不能将整套扩展测试写为全绿。

## 执行行原消息引用（2026-10-18）

按确认的交互稿在生产 `ConversationRunPresence` 接入原消息引用，沿用现有消息引用、批量输入列表、
Footer 与消息动作。来源严格使用 Run 的输入 ID，与时间线定位锚点和流式进展分离；支持首条摘要、
去重后的批量来源、用户／队员消息和纯附件，旧记录与撤回／缺失来源明确回退。

`useRunSourceNavigation` 只在用户定位时读取既有 `thread.messages.around`，保留一个有界消息窗口，
按版本合入时间线。新定位、其他会话导航与发送使旧请求失效，原消息聚焦、高亮和返回均不改草稿。
返回时先取消平滑滚动，再恢复原 Run 位置，避免浏览器已排队的滚动帧覆盖返回结果。
规范见 [Run Process Detail Surface v55](../../contracts/run-process-detail-surface-v55.md)。

扩展现有生产组件浏览器 owner，直接断言来源 ID、作者、数量、精确定位、可见焦点、草稿及迟到响应，
同时继续执行原有 Run 位置、身份／模型、执行详情、停止／重试、日夜主题和窄宽度场景。
本次默认测试发现主线 Product Contract Fingerprint 仍期待 schema 157；主线代码早已为 158，
仅将该旧断言同步到 158，不更改 Core schema 或迁移。

验证结果：类型检查、完整 `pnpm test`（247 个 Vitest 文件／2742 项；Node owner 356 passed、2 个平台 skip）、
默认 Rust workspace（474 passed、1 个既有 ignored）和 Web 构建通过。生产组件浏览器 owner 通过，
覆盖 38 个既有状态、6 组主题／窗口组合及新增来源交互；可见焦点、快速返回和粗指针目标均通过。
`pnpm docs:test`、`pnpm docs:check` 与以 `102b24f12a66af8151cb5b43cc4bb8e5feaafa69` 为基线的
`pnpm docs:check:ci` 通过。

---
document_type: implementation-record
version: v1.72
status: implemented
last_updated: 2026-12-01
---

# Goose 官方 ACP 接入

Goose 通过共享 ACP/Fleet 接入。Windows x64 已凭目标机证据取得资格，macOS arm64/x64 与 Linux x64 开放 Preview。平台资格按[准入合同](../../contracts/runtime-platform-admission-v2.md#goose-macos-arm64-preview)读取。运行边界见[Goose 架构](../../architecture/runtime-catalog-boundaries.md#goose-官方-acp)。

本次研究基线为 `c7295e2b0`，实施基线为 `f3719e667`。初次接入依据 [R1 输入确认](model-context-change-goose-acp.md)、[D86](decisions.md#v1-72-d86) 和 [Runtime Launch v90](../../contracts/runtime-launch-and-verification-v90.md)。

## 基线差异和共享入口

| 范围 | 最终实现 |
| --- | --- |
| 产品身份 | `goose-cli`、官方 `goose acp`、现有入口发现与版本检查；主线整合后 Migration 225 将闭集扩至 schema 175 |
| Bootstrap | 共享冻结全文，经原生 keyed append RPC 每轮更新；成功后才发 Dynamic Context，不生成 instructions 文件 |
| Session/Host | 共享 ACP/Fleet，精确 `session/load`；配置不兼容时通过现有获取入口回收旧 Host，不能停放后复活旧 Host |
| 插话 | 原生活动 Run ID 先确认初始接收，原生 steer 的 runId/messageId 确认补充输入；成功不强制退役 |
| 取消 | 共享 2s interrupt / 2.5s flush / 3s 非 Windows 总期限；确认收尾后走原 Reusable，异常沿原回收 |
| 模型 | 原生 Provider inventory；Provider/Model 不透明路由；`thinking_effort` 按需查询，沿既有表单及历史展示 |
| 权限 | 原生 auto/approve/smart_approve 与原始审批选项；默认 auto，经原生 mode 选项生效，不建第二权限求值器 |
| MCP | 保存不清理；当前分配与稳定名称沿用；精确恢复后短预算内尽力撤回旧项，失败只诊断，不单独阻断任务 |
| cwd | 不同 cwd 的 stdio 使用已有 bundled Rovai launcher；Node 仅为测试 MCP 明确指定的程序 |
| 工具 | 原生稳定 toolName 映射共享文件、命令及子代理展示；write/edit 无完整前像时不生成 Diff |
| 用量 | 累计 input/output、累计估算费用与 Context Gauge 分开；逐消息仅补 cache，不读 Goose SQLite |
| UI | 现有模型、思考强度、执行模式控件与官方图标；安装指南保持普通短文案 |

新增薄层集中于 `goose.rs` 的原生词汇/数值映射和现有 ACP 的接口调用。
没有新增进程池、Steer 队列、取消状态机、认证副本、MCP 管理器、原生数据库 reader、Node wrapper、hash 校验或装载握手。
既有 macOS 资格登记的 revision 随兼容性登记文档更新；没有为 Goose 新增安装校验或资格摘要机制。
Kilo 的权限 Hook、instructions 文件、第二个 prompt 与无条件 Steer 退役均未复制到 Goose。

## R1 模式范围的实施收窄

原方案列出了四个原生模式。固定上游 `ops_toolcalling.rs` 的 Chat 分支跳过所有工具，
`prompt_manager.rs` 也明确生成 no-tool System 提示，因此 `chat` 无法调用必须使用的 Rovai 公共发送 CLI。
本版只开放 auto/approve/smart_approve；不为 chat 绕过公共输出合同，也不把原生 final 自动公开。
这是可执行模式范围的收窄，B/P 构建、字段形状、投递位置与版本轴保持已确认 R1。

## 证据边界

真实官方程序为完整 CLI **1.59.0**，固定源码 `5d03ef6ed07ba59826328f1aff18d9a754ff8ad2`，macOS arm64。
以下原生探针与 Core smoke 的模型响应均来自独立 loopback Provider；`fixture-key` 为假密钥，没有借用其他 Runtime 认证。
Core、内置 CLI、HOME、Skills、MCP、Goose data、cache、workspace 全部位于脚本新建目录。
Core 与内置 CLI 同目录，未触碰日常 App、SQLite 或用户全局配置。
另有用户明确授权的真实 Sub2API 小范围验收，配置变更与隔离边界见下文“真实 Sub2API 验收”。

- 原生入口：[probe-goose-runtime.mjs](../../../scripts/probe-goose-runtime.mjs)，原生白名单结果见[研究记录](../../research/goose-runtime/native-probe-1.59.0-macos-arm64.json)。
- 产品入口：[smoke-goose-runtime.mjs](../../../scripts/smoke-goose-runtime.mjs)，真实 Core IPC、正式成员配置/投递、官方 Goose 和真实内置 CLI。
- 两个入口职责不同，均保留；原始 Provider 请求与事件只留私有夹具，公开文件只导出白名单。
- Renderer 通过生产组件的浏览器内存夹具验收，日/夜主题中名称、官方图标、短安装指引和布局正确；不等同打包 App 验收。

## 14 轴结果

| Checklist 轴 | 已有证据 | 仍未验证或不支持 |
| --- | --- | --- |
| Auth/Provider/Model | 非生成目录、Provider/model 路由；合成 gpt-6.1-sol/high 请求含 reasoning.effort=high；真实 Sub2API/gpt-6 普通回复、write/edit 与 Core CLI 发送 | OAuth、其他真实 Provider/模型；ACP authenticate 不证明登录 |
| Host/Fleet/LRU | 同 Host/PID Warm；取消后同 PID；不兼容配置进入共享退役 | 并发压力和跨平台 LRU |
| Session/Continuation | Core 重启后新 Host 加载原精确 Session | 原生历史损坏、并发多 Binding 全矩阵 |
| Bootstrap/Context | 原生持久 key 与 Provider System 中的完整 B 一致，普通 user 无重复 B | 图片与大附件 Core/App 实测 |
| Compaction | 原生及 Core 自动阈值、真实 overflow 错误后摘要/重试；后继 B 保留 | 不承诺父 B 进入摘要或子代理；未另建压缩插件/观察器 |
| Skills | 原生 load_skill 实读项目 .goose/skills；原生探针覆盖更新/删除 | 完整 Toolbox Assignment 和各平台技能目录资格；仍 DocumentationOnly |
| MCP | A→B→取消分配、正常撤回、保留当前和用户原生项、超时后重分配仍可用；不同 cwd、原始 argv、保存不杀 Host | 远程 HTTP 和多 Binding 并发 Core 验收 |
| Tool/Action/Output | write/edit 实际结果、shell 输出去重、7.5 KiB 永久预算、delegate provenance | 原生 write/edit 无完整前像，完整 Diff Unsupported |
| Narration/Final | 正式内置 send 发布，普通 Run 不产生第二份 final | 所有模型、provider 的叙述形状 |
| Permission/Workspace | Core 原生 approve 审批 allow_once；原生探针 allow/reject | 完整 Core deny/read-only 矩阵 |
| Built-in CLI | 正式 CLI、public send、同进程新 lease、旧 lease 拒绝 | 每个 CLI 操作的 Goose 专属真实模型验证 |
| Usage/Cache/Cost | 累计每轮基线、cache 不双记、独立 Gauge；原生估算费用如实标注 | 真实账单；压缩 cache 缺失保持 partial，不能补零 |
| Retry/Queue/Cancel | 插话提前 ACK，成功 Warm；普通取消同 PID/Session、新 Run/lease，旧租约拒绝 | Goose 专属全部断连/迟到/无回包注入矩阵 |
| Ready/Version/Platform | 静态安装与 Provider 认证分离，现有版本读取；macOS arm64 与 Linux x64 Preview，[Windows x64 有独立资格证据](../../research/goose-runtime/README.md#windows-x64-qualification) | macOS x64 NotQualified；First-Class 矩阵待补齐 |

初次交付时，九项 Golden Flow 尚未全部取得完整真实账号和故障证据，当时只开放 macOS arm64 Preview。
并发、完整 Safety/Output、真实账单和故障回收不能由一次普通成功或其他 Runtime 的测试推导。

## 回归和失败证据

Rust 扩展现有 owner，不新增测试函数：模型路由/选项、权限默认、Skills 组、MCP 稳定名字、
闭集迁移原子性/rollback、平台矩阵、Bootstrap、Steer ABI admission、原生数值 parser 和 Fleet Binding 范围。
前端扩展现有 Runtime 列表和原生 effort 用例，不增加新控件。

实施中保留了真实 Core 失败对照：初始冷恢复遗漏 load 准入、审批运行实例遗漏统一查找、
原生初始接收遗漏导致 Steer 未准备、共享 Steer 退役标记导致成功后冷启，均已通过对应原生 Core 场景修正。
另增加“不兼容旧 Host 已回收、不能在配置撤回后复活”和“首轮与 Warm 相同调用费用一致”断言，
避免只看结果成功而漏掉生命周期/数值边界。
完整命令结果和最终白名单另记于验收结果；先前失败不当成通过，也不扩展为跨平台资格。

## 用户复核后的精简（2026-11-14）

User sequence 123 要求能收窄的请求、存储和文件创建都收窄；基线为 `6902e8e8d5`。
本阶段增量合同为 [Runtime Launch v91](../../contracts/runtime-launch-and-verification-v91.md)，
不改 B/P 正文、选择或投递位置，不截断模型会话历史，R1 和各模型输入版本轴保持不变。

| 原行为 | 收窄后 |
| --- | --- |
| 相同显式配置仍设置 Provider/model/effort | 复用已报告选项，相同值省略；未知仍设置，恢复原生默认仍重新解析 |
| 原生模式单独调用并维护选择状态 | 使用同一原生 mode 选项接口及既有会话快照，无第二份状态 |
| 每轮 extensions/list | 只在精确恢复后撤回旧分配；正常兼容复用不查询，新 Session 不查旧项 |
| 冷恢复向客户端回放全部历史 | 原生 replayTail=1，只减少客户端回放；模型仍拿完整原生会话 |
| 探测创建会话后只停止进程 | 在同一绝对期限内精确 session/delete；选项失败仍清理，删除拒绝如实失败 |

官方 1.59.0 的原生列表与实际 Provider 请求分别观察 auto/approve/smart_approve：每种均为 17 项，
没有 ask_user、AskUserQuestion 或 request_user_input 类工具。MCP 表单仍由原生返回 cancel，后继任务可继续；
不新增问卷 UI、工具猜测过滤器或原生权限覆盖。

Skills 管理实际走 nativeSkills.list/read，Core 已验证用户 `~/.agents/skills` 发现与正文读取；
生产 NativeSkillsSettings 的隔离 Electron 夹具验证选择 Goose 后路径与预览，复用原组件、不新增产品控件。
这不提升完整 Skills Assignment／跨平台矩阵的验证标签。

没有新 instructions、权限插件、MCP 配置副本、数据库 reader 或常驻服务。
共享 CLI context、Run tmp、MCP 冻结快照仍按既有生命周期管理，官方会话库／模型缓存／最近 10 份请求日志仍存在；
不声称零写盘，不新增文件旁路删除器。

扩展原有 live-model owner 的第一版夹具漏掉轮间解绑，被共享归属检查拒绝；
补齐夹具的原解绑步骤后通过，没有放松生产隔离断言。协议、Core 与 UI 原始结果保留在隔离验收目录，
公开证据仅导出固定白名单。

本轮定向结果：官方原生 58 次受控请求、Core 18 成功／1 取消通过，目录与选项探测原生会话均为零残留；
原 live-model／健康探测 owners、`pnpm test:capability-workspace` 与 `pnpm typecheck` 通过。
既有 UI 夹具在 Goose 下显示 `.agents/skills` 路径和正文；没有修改生产 Renderer。
新增 Rust 测试函数为零，没有改变共享恢复隔离、取消期限或 CLI lease 规则。
本轮 workspace 复跑：438 Core lib、31 CLI、4 host、11 web 通过，保留原有 1 ignored；
文档三项通用门禁通过，差异门禁同时使用本轮基线和分支实施基线。

## 最终选定验收

[Core 白名单证据](../../research/goose-runtime/core-smoke-1.59.0-macos-arm64.json)记录 **18 个成功 Run、1 个取消 Run**。
原生探针在本次精简复跑 58 次合成 Provider 请求（新增三模式工具集合观察）；二者不混加为真实付费 Run 数。
同样两个模型调用的首轮/Warm 均为 input 200、output 40、cache-read 20，原生估算费用一致；
缺失 cache-write 保持 null，Context Gauge 独立进入监控。
仅将已知 Session 费用快照保留为下一轮基线，原生费用缺失事件仍保持 unobserved。

- `pnpm typecheck`、`pnpm build:desktop` 通过。
- `pnpm test`：Vitest 276 文件、3282 通过、2 跳过；Node 测试 377 通过、2 跳过，文档/Skills/壳层门禁同时通过。
- `cargo test --workspace` 使用 `RUST_TEST_THREADS=2` 控制本机并发；438 个 Core lib、31 个 CLI、4 个 host、11 个 web 测试通过，保留原有 1 个 ignored。
- extended-tests 的目录、数值、迁移、MCP、默认、Skills、Steer ABI、metadata、Fleet 和原请求/迟到事件插话回执既有 owners 通过；新增 Rust 测试函数为零。
- `pnpm docs:test`、`pnpm docs:check` 与固定实施基线 `DOCS_BASE_REF=f3719e667e260d7227ad0111a77ecbb485c901e1 pnpm docs:check:ci` 通过。

第一次并行默认回归有一个进程探针因 stdout cleanup deadline 失败；保留失败日志，未改超时或删除断言。
控制本机并发后完整 workspace 通过。后续 Goose 独有边界以官方 Core smoke 与相应既有 owners 复测。

## 真实 Sub2API 验收（2026-11-14）

User sequence 128 明确要求配置本机官方 Goose 并测试真实模型。使用 Homebrew `block-goose-cli` 1.59.0，
原生 `custom_providers/custom_sub2api.json` 声明 OpenAI engine 与 `base_path: v1/responses`；
`config.yaml` 选择该 Provider 和 `gpt-6`，凭据进入官方文件存储 `secrets.yaml`。
保留原配置的 telemetry 设置，不修改 Kilo/OpenCode 配置或系统环境，不增加 Rovai Provider 转发器。
本机 Sub2API 目录报告 `gpt-6`，未报告此前合成夹具使用的 `gpt-6.1-sol`。

首轮自定义 Provider 只指定 Responses URL，原生路径推导追加了 Chat Completions 路径并失败；
改为官方 JSON 的显式 `base_path` 后通过。该修正只在用户原生配置中，不修改 ACP 接入。

[白名单证据](../../research/goose-runtime/sub2api-real-1.59.0-macos-arm64.json)覆盖：

- 官方 `goose acp` 从文件读取默认 Provider/model，无 Provider、model 或凭据环境覆盖；真实文本响应 `end_turn`，约 3.8 秒。
- 真实模型依次调用原生 write/edit，Unicode 与空格文件路径的最终内容准确，约 7.8 秒；测试 Session 经精确原生删除。
- 隔离 Core 复制这份已生效的原生配置，目录发现 `custom_sub2api/gpt-6`；真实 Run 成功，write/edit 都进入共享 file-operation 投影，并通过正式 bundled CLI 发布结果。
- 文件行、状态与预览入口复用现有共享组件；没有完整原生前像，仍不生成完整红绿 Diff 或增删计数。未启动打包 App 重做该真实 Run 的 UI 验收。

自动验收 HOME、原生 data/cache、项目、Core data、Skill 与 MCP 根均独立；用户原生配置本身是本次明确授权的修改。
私有验收目录中的临时凭据副本在完成后删除，公开记录不含密钥、完整用户配置或 Provider 请求正文。
这次结果不替代既有合成故障矩阵，不提升平台资格，仍为 macOS arm64 Preview。

## 目录与参数探测收尾（2026-11-14）

User sequence 130 以 21a086f10447fd9d2ea466597e2fb410f7f15e9e 为审查基线。
该轮合同更新为 [Runtime Launch v92](../../contracts/runtime-launch-and-verification-v92.md)，
沿现有 worktree 实施，没有修改 Bootstrap、Dynamic Context、原生会话历史或 R1 输入版本。

| 范围 | 本次结果 |
| --- | --- |
| 完整目录 | initialize 后直接调用原生 providers/list 与 defaults/read，不创建/删除 Session，不切模型 |
| 目标 thinking_effort | 保留必要临时 Session，不读取 inventory；跳过已确认同值，Provider 回显后重新判断 model |
| 参数发布 | 现有目录事务只合并目标选项/观察 metadata，保留其他 Provider、默认标记、目录名称和成功时间 |
| 初始/过期目录 | Renderer 先独立初始化一次目录，再订阅目标；有效目录下不重复读取 inventory |
| 新 Session 默认 | 已由原生选择默认，不再立即重复设置 provider=goose |
| Warm/冷恢复默认 | 保留原生别名重新解析当前默认，包含显式模型切回默认；本轮不改变外部配置生效时机 |
| 迁移重复 | Goose/Kilo 共用闭集检查与 trigger 保护下的改写 helper；各自迁移号、schema、事务、回滚不变 |

目标查询返回局部数据后，若继续按完整目录覆盖 SQLite，会丢失其他 Provider 的条目。
因此在既有 commit 入口增加可选目标语义，事务内只修改该条目的参数；普通目录/其他接入调用保持原义。
这是沿用原目录存储，没有新增参数表、模型缓存、配置镜像或第二份目录来源。

思考强度继续与 MiniMax/DSH 使用相同的共享目标队列、缓存预读、在途合并、过期复核和迟到响应隔离。
字段分别为 Goose thinking_effort、MiniMax thinkingEffort、DSH reasoning_effort，值均来自对应原生响应。
用户保存的未知值不会被刷新静默改写；原生确认无选项可缓存为空，失败不能变成“无档位”。

新增确定性反例保留原 delete_error、session_error 和目标失败清理断言。
UI 夹具首次没有实际设置过期状态，随后模拟的目录时间又早于安装投影，被原有迟到保护正确拒收；
修正夹具过期条件与单调时间后，既有原生选项显示断言通过，没有放松生产时间检查或删除断言。
原生脚本扩展中的局部重名在启动前被语法检查发现并修正，不作为官方程序失败。

官方 1.59.0 的原生探针在任何 session/new 前完成目录/defaults 读取，原生会话行数为零、生成数为零；
全探针仍完成 58 次受控响应。Core smoke 完成 18 成功/1 取消，另一个 Provider 的模型、原生默认和
完整目录时间在目标查询后保持，实际受控请求仍含 high。
真实 Sub2API/gpt-6 的目标查询返回 off/low/medium/high/max；只覆盖 high 的正式 Core Run，
write/edit 与 bundled CLI 发送成功，不据此宣称所有档位、Provider 或平台已验收。
明细见[本轮白名单](../../research/goose-runtime/catalog-options-1.59.0-macos-arm64.json)。

本轮回归：health 边界、live selection、catalog parser 与 catalog migration 既有 extended owners 通过；
持久化 target slow owner 使用 slow-tests/extended-tests 实际执行 1 项并通过。
初次 extended-only 筛选为零匹配，不能作为通过；补开 slow 后，夹具缺少“已确认”状态被生产 guard 拒绝，
补齐真实参数观察应有的状态后通过，保留失败记录和拒绝断言。
默认 workspace 为 438 Core lib、31 CLI、4 host、11 web 通过，保留原 1 ignored；
原生参数组件 41 项、类型检查、共享 Electron picker（含成员/创建入口）及文档三项门禁通过。

## 取消逐轮原生默认刷新（2026-11-14）

User sequence 138 明确没有“重新采用当前原生默认”的产品要求。
以 c92219f94ef325a3d84872b79b5d9aac7130cc31 为基线，删除复用／恢复时的 `provider=goose` 分支，
同时删除通用 setter 中为这个别名保留的强制设置例外。当前边界由 [v93](../../contracts/runtime-launch-and-verification-v93.md) 替代 v92 的默认刷新章节。

`runtime_default` 不再发送 Provider/model/effort 设置：新 Session 由 Goose 初始化，Warm 和冷恢复保留
原生 Session 当前选择。从显式模型改为不覆盖，也不主动重置原生模型；后续显式选其他模型仍正常生效。
没有增加来源标记、状态缓存、配置扫描或文件监听。System、权限 mode、模型目录、MCP 和取消路径保持。

同一 live-model owner 保留首次显式／原生默认、同值跳过、改选、跨 Provider、mode、缺回显及完整 System 场景。
将第 11、12 轮改为无模型 setter 并确认原生状态不变；第 13 轮仍须应用显式选择。
旧代码在第 11 轮多发 provider 设置而失败，删除分支后通过；Rust 测试函数没有新增、删除或停用。
原 Core smoke 的“清除覆盖必须恢复全局默认”断言随用户撤销的产品行为退出，改验 Warm／冷恢复保留原生选择。

MCP 恢复撤回仍仅在精确 load 后列出 Session 扩展，再对已不分配的 `rovai_assigned_` 项调用原生 remove。
这个步骤没有 Rovai 文件创建、额外映射存储或新进程；扩展连接和原生 Session 存储由 Goose 自己更新。
用户原生扩展不处理，兼容 Warm 不扫描；load 可能已短暂启动旧扩展，remove 在本轮任务投递前执行。

官方 Goose 1.59.0 的隔离 Core 验收完成 19 成功／1 取消、55 次受控 Provider 请求。
全局默认仍为 gpt-4o-mini，会话显式选 gpt-6.1-sol/high 后取消覆盖，Warm 保持相同 Host/Session 和该选择；
随后关闭 Core，精确 load 也保持该模型与 high。原 MCP 撤回、审批、文件、自动压缩、Steer、取消后同 PID/新 lease
等断言继续通过；证据见[会话选择精简白名单](../../research/goose-runtime/native-selection-1.59.0-macos-arm64.json)。
本轮没有重复真实账号、打包 App 或跨平台验收，不提升原 Preview 和资格。

定向 live-model owner、默认 workspace（438 Core lib／31 CLI／4 host／11 web 通过，原 1 ignored）、
脚本语法与格式检查通过；文档三项门禁以本轮基线执行通过。原生模型配置保留用受控 loopback Provider 验证，
不把它记为新一轮真实 Sub2API 验收。

## MCP 保留原生行为，移除额外任务前置条件（2026-11-15）

User sequence 142 明确以可用性为先，撤销“恢复后必须先撤回旧 MCP，才能开始任务”的要求。
本轮基线为 e1d39a6c3553b3d1ef4f4e7a7cd859c684217fed，当时的合同由 [v94](../../contracts/runtime-launch-and-verification-v94.md)
替换 v90/v91 继承的主动撤回边界。v93 及更早的撤回验收保留为历史，不再代表当前产品承诺。

删除正式执行中的 extensions list/remove 分支，不保留 45 秒可选接口等待或错误阻断，
不增加容错状态、异步清理、后台重试、文件或原生配置镜像。每轮 MCP 分配与冻结、配置不兼容时的共享 Host 替换、
精确 load 和 cwd launcher 保持。原稳定名称沿用，避免同一原生会话因改名重复注册服务。

取消分配／禁用／删除只影响后续传入的 Rovai 分配，先前在 Goose Session 中的扩展仍可能保留、连接和被调用。
这是明确采用的原生追加／同名更新行为，不删除 Session 或历史，也不再保证旧工具在下一轮消失。

既有 live-model owner 增加“首轮即精确恢复”输入；夹具对 extensions list/remove 返回不支持错误。
改动前该场景实际失败，改动后必须零调用并完成 load 和完整 System；原模型／effort／mode、同值、跨 Provider 和新建／Warm 场景保留。
原 Core smoke 的旧工具消失断言随产品行为退出，改验取消分配后原生旧扩展可用且业务成功，以及 Core 重启后继续保留。
没有新增、删除或停用 Rust 测试函数。官方原生 probe 中的 remove 能力试验保持，其用途是研究原生行为。

定向 owner 通过，覆盖可选接口拒绝的前后对照。官方 Goose 1.59.0 的隔离 Core smoke 中，
取消分配后的任务仍能调用原生保留的 B 扩展并成功，Core 重启后该扩展继续在原 Session 中可用；
配置 A→B、不同 cwd 和原始 argv、保存不杀 Host、模型／effort 保留、Steer、文件和取消后复用断言继续通过。
原始证据按测试私有根保留，公开结果见[白名单](../../research/goose-runtime/mcp-native-retention-1.59.0-macos-arm64.json)。
本轮未重复真实账号、打包 App 或跨平台验收，不提升 Preview 和资格。

首次默认 workspace 在既有平台证据绑定 owner 失败：兼容性登记正文已更新，而现有 revision 常量未同步。
按原登记流程更新该常量，保留原 source-bytes 断言和所有平台资格行，不新增校验逻辑。

修正后该 owner 与完整默认 workspace 通过：438 Core lib／31 CLI／4 host／11 web，保留原 1 ignored。
本轮官方 Core 共 19 成功／1 取消、56 次受控 Provider 请求；格式、脚本语法和文档三项门禁通过。

## 恢复尽力撤回，整批有界（2026-11-15）

按 User sequence 144，以 b68105a40af1e40a74ffb2165d9968101bbe00dd 为基线，该次更新的合同为
[v95](../../contracts/runtime-launch-and-verification-v95.md)。只在精确恢复后处理稳定前缀中不再分配的项，
当前分配及用户原生项保持。list 失败跳过，单项失败诊断后继续；不以可选管理操作的结果阻断任务。

整批使用同一个 500 ms 绝对截止点，独立 remove 使用现有 RPC 并行发出并在方法内收口，不建并发池或后台服务。
官方原生普通 list/remove 观察为亚毫秒级；既有协议 owner 验证 8 项不回包仍只等待一个预算、pending 清空、
writer 尚未写入时超时连接仍可用，以及实际进程退出不能假装成功。原模型／effort／mode、完整 System 和新建／Warm 断言保留。
共享 RPC 新增绝对期限入口，写入与回执共用期限；部分帧未完成等真实通信错误仍沿原故障处理。

普通官方 Core 验正常撤回后旧项消失，当前仍分配的 MCP、用户原生 MCP、同 Session 与普通任务均保持。
仅验收用 relay 用未提交数据库写锁阻塞官方 Goose 的实际 remove：本地超时后先重新分配同一项，
原生随后确实删除；后继沿现有配置变化的 Host 回收／精确恢复路径，重新分配的工具仍可实际调用。
这不是丢弃迟到回包的假取消，也没有为超时增加私有退役条件。relay 和写锁只在夹具中存在。

单独原生验证：MCP 直接退出时 load/prompt 成功；完全不回握手时，即使扩展配置 1 秒超时，
官方 1.59.0 仍超过客户端期限。首次 30 秒失败记录保留，后续短探针明确记录该原生失败，未伪装为软撤回已解决。
[原生局部补丁](../../research/goose-runtime/upstream/README.md)将 stdio 握手与失败 stderr 等待纳入既有扩展期限。
独立本地源码构建已验证 1 秒配置下 load/prompt 成功、无响应子进程退出；用户 Homebrew 和原生配置不修改。
原生默认 300 秒仍可能晚于 Core 的 30 秒恢复期限；此默认场景不宣称通过。

仍使用同一 Rust owner，未新增、删除或停用测试函数。初次时间断言包含了原有 2 秒历史回放 grace，
修正为排除该既有开销后验证批次预算，没有修改公共回放规则。Preview、平台资格及未重跑的真实账号范围不变。

最终受控验收在 macOS arm64 完成。官方 Core 正常组 19 成功／1 取消，55 次 Provider 请求；迟到删除组 21 成功／1 取消，60 次请求。
局部补丁组配置 1 秒扩展期限，无响应扩展约 1.25 秒完成失败隔离，普通任务成功，子进程已回收。
完整默认 workspace 438 Core lib／31 CLI／4 host／11 web 通过，保留原 1 ignored；既有扩展 owner、格式、脚本和文档门禁通过。
可复核结果见[本轮白名单](../../research/goose-runtime/mcp-best-effort-1.59.0-macos-arm64.json)。

## Windows x64 目标机准入（2026-11-15）

官方 Goose 1.59.0 在 Windows 10 Pro 22H2 x64 经 Sub2API `gpt-6` 完成首次执行、热续接并调用分配的 MCP、
Core 计划关停后的精确冷恢复。受控两组验证原生审批、取消与命名管道旧租约拒绝、正常撤回和迟到删除。
原生无响应 stdio 在 1 秒扩展配置下仍超出 4 秒的 probe 期限。
[独立证据](../../research/goose-runtime/README.md#windows-x64-qualification)绑定 [Windows x64 准入](../../contracts/runtime-platform-admission-v2.md#goose-windows-x64-qualification)。

## Linux x64 准入（2026-11-15）

在 Debian 12 x64 用独立的 Rovai、Goose 原生配置与工作区完成 Sub2API 真实执行和受控 ACP 测试。
Core 平台矩阵允许 Linux x64 Preview。发现、文件操作、公开发送、热续接和精确冷恢复见
[Linux x64 验收](../../research/goose-runtime/README.md#linux-x64-目标机验收2026-11-15)。

## 新建与参数可用性收尾（User sequence 146）

基线为 `711e66a8f4bc6ccf9e616476ed9405ff89e4f04b`。正式新建与目标参数探测均在现有
`session/new` 添加显式 `_meta.provider`，随后仍用原有模型／effort setter。
未指定模型、Warm、精确冷恢复、MCP 尽力撤回及 Fleet 不改；未增加 Provider 回退或配置副本。

已知临时 Session 仍精确删除一次，等待最多 500 ms 且不超过原探测期限。删除错误／未确认只输出诊断，
保留成功查询；查询失败仍返回原错误，受管探测进程回收仍走原故障处理。
这是原入口的可逆小改，删除原有“清理失败覆盖有效结果”的分支，没有新增后台清理、存储或运行文件。
当前精确合同见 [v96](../../contracts/runtime-launch-and-verification-v96.md)。

官方 Homebrew 1.59.0 的独立原生对照：没有默认 Provider 时创建失败；带显式 `openai` 后在同一连接
创建成功、取得 `gpt-6.1-sol` 的 effort、完成普通模型响应并删除 Session。另测未知 Provider／缺凭据默认，
原生可能返回缺少模型配置的未就绪 Session，因此没有把所有无效默认都表述为创建失败。

实际 Core 故障组 20 个成功 Run，取消断言通过，58 次受控 Provider 请求。relay 只在验收进程中移除
默认 Provider 环境，原生配置也无默认项；正式 Run 和参数 probe 的创建请求均实际携带 `openai`。
删除报错／不回包的查询均返回 `refreshStatus=completed`，约 244／745 ms，排除了用旧缓存冒充成功。
拒绝删除后留下 1 个原生 probe Session；不回包组原生删除已成功，relay 仅扣住响应。

既有迟到 MCP 删除／重分配组仍为 21 个成功 Run、取消断言通过、60 次受控 Provider 请求，
原生已接收删除、超时前后重分配、同 Session 后继真实工具调用全部保留。
两个既有 Rust extended owners 覆盖查询本身失败、同时清理失败、无 ID、目录零 Session、
同值／缺回显／错误 setter 及未指定模型不覆盖 Provider，未新增或删除 Rust 测试函数。

结果见[本轮白名单](../../research/goose-runtime/session-availability-1.59.0-macos-arm64.json)。
本轮未重新验真实账号、OAuth 或其他平台。同步远端 `9f152ee32` 的 Windows 资格／跨平台 smoke 和 `91cd7a25c` 的 Linux Preview，
保留各自独立证据；本轮不新增平台资格。
无响应 MCP 初始化仍是官方已知限制，未修改原生安装、扩展 timeout 或 Core 恢复期限。

同步 Windows 改动后，组合开启两种故障验收入口再次通过：22 个成功 Run、取消断言通过、
63 次受控 Provider 请求，显式 Provider、两种探测清理故障和迟到 MCP 重新分配同时覆盖。
两个 extended owners 在同步后的代码中分别执行 1 项并通过。

完整默认 workspace 通过：438 Core lib／31 CLI／4 host／11 web，保留原 1 ignored。
该次全量在 Windows 集成后执行；后续 Linux 提交只涉及准入与文档，补测该共享平台 owner 共 5 项通过。
首次平台补测发现兼容性登记内容与既有修订值不一致，按实际登记同步原常量后通过，原断言保留。

## 统一默认展示（User sequence 172）

对照现有 Runtime 后收敛默认选项的共同含义：删除 Rovai 的显式覆盖，由原生处理。
Claude 省略 `--effort`，Codex 的 turn 请求省略 `effort`；DSH 的原生选模会恢复模型默认，
Hermes 支持原生 `default`，这些原生行为差异不要求界面另造名称。
Goose 恢复模型“默认”、摘要“智能体默认”和强度“跟随模型默认值”，删除专属提示、标签 helper、
模型菜单的单用途覆盖参数及其翻译。保存值、原生 setter、Session、Bootstrap 和隐藏状态均不改变。

官方 1.59.0 隔离反例确认同模型重选仍继承 `high`，`thinking_effort=default` 被拒绝；
它只说明不能直接实现 DSH 的重置效果，不阻止共用默认控件。
本轮不增加默认值快照、临时 Session 或查询到正式执行；证据与复跑入口见
[默认恢复反例](../../research/goose-runtime/README.md#默认思考强度的原生限制2026-11-16)。

## 参数探测空扩展与不覆盖文案（User sequence 148）

基线为 `7181fb4d7416f295d4ccebb13f3ff44e88d27cdd`。生产后端仅在目标参数的现有创建请求中
添加 `_meta.enabledExtensions: []`。固定 Goose 1.59.0 的请求解析器实际读取这个字段；
正式 Session、普通健康检查、完整目录、500 ms 尽力删除和 MCP 撤回沿原入口运行。
不创建配置副本、Host 池、监控或重试系统。

Goose 现有模型控件与摘要使用“沿用 Goose 会话选择”，effort 空项使用“不覆盖原生思考强度”；
在现有菜单提示位置解释新／已有 Session 的差异，并补英文翻译。
共享展示文件内的小型标签函数统一这些文字，未改变保存值、执行选项或增加原生重置动作。
具体字段见 [v97](../../contracts/runtime-launch-and-verification-v97.md)，文案归[队员配置页](../../ui/components/member-identity.md#队员配置页)。

官方未修改的 Homebrew 1.59.0 原生对照：启用 1 秒 timeout 的失联 stdio MCP，继承扩展的创建
实际启动该进程并超过 4 秒客户端期限。显式空扩展后约 55 ms 取得 `gpt-6.1-sol` effort，
工具数为零、模型生成数为零、该 MCP 没有再次启动。正常 Session 仍有 write/edit/shell 与原生 MCP。
夹具中的两个原生 MCP 进程在结束后均已退出。

实际 Core 组合组通过 23 个成功 Run、取消断言、65 次受控 Provider 请求。参数查询期间在原生配置
加入失联 MCP，查询明确 `completed` 且没有启动它；夹具配置随后恢复，正式工具路径继续验证。
同 Host 清空 effort 覆盖的后继 Run 仍向 Provider 发送原生 high；没有把清空表述为重置默认值。
原先显式 Provider、两种 Session 删除故障、迟到 MCP 删除和重新分配的断言继续保留。

两个 Rust extended owners、TypeScript、51 项相关 Vitest 和原 Runtime picker Electron 交互通过。
成员／引导入口均验证新文案、清除保存值、零额外目标查询；检查了两处模型选择截图。
现有键盘、IME、主题、尺寸和缩放验收仍通过。结果见[本轮白名单](../../research/goose-runtime/probe-extensions-1.59.0-macos-arm64.json)。
默认 workspace 为 438 Core lib／31 CLI／4 host／11 web 通过，保留原 1 ignored；格式、脚本和文档门禁通过。
本轮未重新验真实账号、OAuth 或其他平台；正式业务 Session 的无响应 MCP 初始化限制保持。

## 主线整合（User sequence 154）

从 `d4162f92c` 合入 `origin/main@855a3c2a7`。主线 Memory 与 Goose 预览均使用过 224/schema 174，
现保留主线 Memory 224，Goose 顺延为 225/schema 175。174 准入只接受已有 Memory 或 Goose 的已知结构；
225 在同一事务内补齐缺失部分，保留主线已有 Memory 选择及预览已有 Goose 配置，不改写历史 Run、事件和冻结输入。
当前来源的初始化与 marker 提交仍沿原迁移入口，不建立兼容数据库或旁路迁移系统。

现有 catalog migration owner 继续验证闭集、行保留和 receipt 回滚；原 schema owner 增加预览来源升级与历史摘要保留。
主线 Memory 的关闭值、缺行和回滚测试保留，未新增 Rust 测试函数。原 224/schema 174 的记录是当时预览事实，
本节解释最终主线编号，不回写原生验收证据。


## 真实会话文件 Diff 开发包（2026-11-17）

User sequence 189。代码提交 `cd11f2acb`，分支 `rovai/goose-file-diff`，worktree
`../rovai-ai-goose-file-diff`；基线 `6e16366d8`，状态 ready，Governance none（没有模型输入变更）。

Goose 继续使用已有 ACP Session/Prompt/ToolCall 配对缓存，成功 edit 的 before/after 进入共享
exact mutation；write 仅同路径显式 Created 回执进入完整新增。修正了 Goose 原先借用 Cline
工具 profile 的分发，未增加状态表、文件前像读取、备份、原生数据库 reader 或 Renderer 专用分支。
Canonical Activity 的分类和 identity 未改变，本次只补既有文件 Diff 内容准入。

macOS arm64 / 官方 Homebrew Goose 1.59.2 / 真实 Sub2API `gpt-6`：隔离打包 App 保留原来
两轮真实记录，以同一精确 native Session 续接，新建 57 行 HTML 的卡片显示 `+57 / −0`，
后继 Run 使用同 Host、四次原生 edit 显示 `+4 / −4`。App 中实际展开四组红绿精确替换片段，
打开当前 HTML 后真实点击计数按钮两次得到 2，原有 CSS/JS 保持。页面视口与窗口尺寸相同。
结果见[白名单验收记录](../../research/goose-runtime/file-diff-1.59.2-macos-arm64.json)。

扩展已有 `paired_tools_accept_permission_only_denial_without_crossing_session_or_prompt` 和
`acp_tool_events_expose_only_the_public_command_and_payload_digests`，保留原例，未增加或删除 Rust
测试函数。定向 owners、共享 Diff 17 项、默认 workspace 484 passed / 1 既有 ignored、
文档测试和通用文档门禁、Desktop 构建及 ad-hoc 签名检查通过。

本轮不提升资格或恢复 Goose 可见入口。其他平台／Provider、完整故障矩阵和覆盖式 write 的旧内容
没有在本轮重新验收；当前隔离实例已有的侧栏未列出会话问题仍单列，搜索可打开。

## 关闭原生自动会话命名（User sequence 193）

正式执行和健康／目录探测复用 Goose 的同一启动函数，在子进程环境设置
`GOOSE_DISABLE_SESSION_NAMING=true`，省去原生会话自动标题的辅助模型调用。
不修改用户配置或全局环境，不增加存储、文件或后台任务；业务模型／effort 和现有隐藏状态保持。

官方 Goose 1.59.2 在隔离原生根与 loopback Provider 中连续完成两条任务，
总计两次 Provider 请求、零标题请求，精确删除探测 Session。
[白名单结果](../../research/goose-runtime/session-naming-1.59.2-macos-arm64.json)只证明原生开关效果；
本轮未重打包或重启当前 App，不作为新增的真实账号、完整 Core 或平台资格证据。

## 可用性深入验证（User sequence 197）

基线 `26667fefa`。官方 1.59.2 与独立原生候选、生产 Core 均使用新建隔离目录和受控 Provider，
零付费模型请求。结果见[研究与范围](../../research/goose-runtime/README.md#availability-1-59-2)
和[白名单证据](../../research/goose-runtime/availability-1.59.2-macos-arm64.json)。

stdio 初始化候选只修改原生一个文件，握手和错误 stderr 收尾使用同一上限，不修改正常工具 timeout。
配置 1 秒时约 1.23 秒返回失败隔离，默认配置约 30.23 秒；合法慢初始化和 35 秒工具执行通过。
候选驱动生产 Core 完成三轮，原 Session 保留，坏 MCP 消失且退出，后继 Run Warm 复用。

旧 Provider 缺必需凭据阻断切换已在官方 Core 复现；失败发生在模型派发前，未另建 Session。
补回旧凭据后，以同 Session 执行新 Provider 成功且保留历史。普通服务端 401 和可选凭据对照没有阻断。
提前传 load metadata 或提前调用 setter 均不能解决缺必需凭据，正式修复仍需原生恢复入口支持。
当前正式 CLI、App、Rovai 执行代码、默认强度行为和平台资格保持；未把本地候选标成已部署修复。

## 显式模型刷新与三端开放（User sequence 207）

复用 `rovai/goose-file-diff`，在保留文件 Diff、关闭自动命名及可用性研究提交后，合入
`origin/main@24efa0737a6f52839f2fba7412998d49b4a0604c`。

- 显式刷新完整模型列表将既有 `forceRefresh` 传给官方 inventory/refresh，
  原生回执后仍沿同一探测期限等待任务结束，再读取完整库存和默认值。
  已在刷新的项一起等待；静态／不支持刷新项沿原生库存读取。单个 Provider 失败不丢弃其他成功结果，
  全部刷新失败、接口错误或超时不覆盖旧可用目录。
- 普通打开目录、健康检查和目标模型思考强度查询不增加全量原生刷新，不创建目录 Session。
- 从共享可见目录解除 Goose 隐藏，覆盖各平台 Desktop/Web 的设置、成员、引导、Skills 和筛选。
  macOS Intel 按维护者要求开放 Preview；macOS arm64、Linux 的 Preview 和 Windows qualified 证据保持。
- 第 2、5 项保留已确认的官方原生限制；不交付本地修改的 Goose，不更改默认强度行为。

官方 Homebrew Goose 1.59.2 与产品 Core 在独立 Core/data/Skills/MCP/Goose 根完成验收：
显式刷新拿到 Provider 新增模型，普通打开不重新取库存，等待约 250 ms 的受控响应后才提交新目录；
实测整次刷新约 3.50 秒，包含其他原生 Provider 的处理，不能将受控延迟描述为整次耗时。
全部刷新失败沿现有错误回执，旧模型与 observedAt 保持；目录阶段零模型生成、零残留探测 Session。
业务主链观察到 20 个成功 Run，Warm、精确冷恢复、文件 Diff、Steer、取消复用和 MCP 撤回断言均通过。
完整白名单见[本轮产品验收](../../research/goose-runtime/catalog-refresh-1.59.2-macos-arm64.json)。

`pnpm test`、`pnpm typecheck`、默认 Rust workspace、原 health extended owner、
`pnpm test:capability-workspace` 与 `pnpm test:runtime-model-picker` 通过。
Rust owner 扩展原函数覆盖部分成功、全部失败、已有任务及总期限，不新增测试函数。
本轮未补做 Windows/Linux/Intel 资格，也未将受控 Provider 当成真实账号验证；App 合并安装回执由交付记录独立确认。

---
document_type: research-record
authority: non-normative-runtime-evidence
status: implemented
last_updated: 2026-12-01
---

# Goose 官方 ACP 研究与原生探测

Goose 使用官方 ACP 和共享 Host/Fleet。Windows x64 已绑定[目标机资格证据](../../../qualification/runtime-platform/windows-x64-goose-v1.json)，macOS arm64、macOS x64 和 Linux x64 为 Preview。当前接线见[Goose 架构](../../architecture/runtime-catalog-boundaries.md#goose-官方-acp)，1.59.0 在 macOS arm64 的真实模型冷恢复见[跨 ACP 验收](../acp-history-restore-real-llm-2026-11-16.md)。下文按固定构建保留原生测试、局部候选与正式产品路径的差异。

<a id="availability-1-59-2"></a>
## 1.59.2 可用性深入验证（2026-11-17）

本轮验证固定 Rovai `26667fefa`、官方 Goose 1.59.2，
使用独立 Core/data/Skills/MCP/原生目录和 loopback Provider，不使用真实凭据。
[白名单证据](availability-1.59.2-macos-arm64.json)分开记录官方结果、局部候选和生产 Core 路径。

- 原生 stdio 握手未使用扩展期限，失败后的 stderr EOF 等待也无截止点。
  [局部候选](upstream/README.md#stdio-startup-1-59-2)将两者收拢到同一初始化期限；
  1 秒配置和默认配置的失联隔离、合法慢启动、35 秒工具调用及三个 Core Run 均有证据。
  候选不修改工具执行时长，也未替换官方安装；HTTP MCP 和其他平台未在本轮验证。
- 已复现旧 Provider 缺必需凭据阻断冷恢复：本次新建的会话先用 A 成功，关闭 Core、移除 A 的假凭据，
  明确选择仍可用的 B，生产 Core 的后继 Run 在模型派发前失败，模型请求为零。
  补回 A 的凭据后，B 使用同一个原生 Session 成功，历史保留，未自动换新会话。
- 范围比“旧认证失效都会阻断”更窄：旧 key 仅收到服务端 401 时，load、切 B 和继续生成成功；
  原生 OpenAI 的可选凭据对照也成功。必需凭据缺失时，即使全局默认已是 B，
  给 load 加 `_meta.provider=B` 或先发标准 Provider setter，仍返回旧 A 的缺键错误。
  当前正式 load 不支持用该字段越过旧 Provider 初始化，不能仅在 Rovai 加一个字段就记为修复。

[原生恢复白名单](availability-1.59.2-macos-arm64.json)保留缺键、401 和可选凭据三个对照。

## macOS arm64 的模型、MCP 与文件证据

| 场景 | 真实观察与范围 |
| --- | --- |
| 模型与参数 | 1.59.0 的[Core 与受控 Provider](core-smoke-1.59.0-macos-arm64.json)和[真实 Sub2API](sub2api-real-1.59.0-macos-arm64.json)覆盖普通回复、write/edit、Core CLI 发送。[目录与参数](catalog-options-1.59.0-macos-arm64.json)覆盖无 Session 目录和目标参数独立读取。[Warm 与精确冷恢复](native-selection-1.59.0-macos-arm64.json)保留 Session 的模型和 effort。 |
| 创建与参数查询失败 | [原生与 Core 对照](session-availability-1.59.0-macos-arm64.json)区分无默认 Provider、返回未就绪 Session 及删除临时 Session 被拒。删除被拒时，成功的参数查询仍有效，留下 1 个原生探测 Session。 |
| 无扩展探测 | 1.59.0 目标查询用空扩展集仍取得正确档位。普通检查和正式任务继承原生扩展。1.59.2 的目录刷新另有本地合成端点验证。[空扩展探测](probe-extensions-1.59.0-macos-arm64.json) · [刷新与业务 Session](catalog-refresh-1.59.2-macos-arm64.json) |
| MCP 恢复与撤回 | [原生保留对照](mcp-native-retention-1.59.0-macos-arm64.json)保留早期撤项仍存在的结果；后续[尽力撤回](mcp-best-effort-1.59.0-macos-arm64.json)区分正常删除、迟到删除后重新分配和局部上游补丁。 |
| 1.59.2 的文件 Diff 与标题 | [隔离打包 App、真实 Sub2API](file-diff-1.59.2-macos-arm64.json)验证文件编辑及续接。[Session 标题开关](session-naming-1.59.2-macos-arm64.json)只使用本地合成端点。 |

## 默认思考强度的原生限制（2026-11-16）

官方 1.59.0 的隔离实测表明，
仅删除 Rovai 的同值 setter 跳过不能实现该行为：原生初始为 `medium`，显式设为 `high` 后，
再次选择相同模型仍返回 `high`；设置 `thinking_effort=default` 则返回 `-32602`。
显式设置 `medium` 正常成功。验证只创建空扩展探测 Session，随后删除，模型生成数为零。
证据见[默认恢复反例](default-reset-1.59.0-macos-arm64.json)。复跑沿既有入口增加
`ROVAI_GOOSE_PROBE_SCOPE=model-default`，不启动 Core，不读取日常配置或真实账号。

原生[选模处理](https://github.com/aaif-goose/goose/blob/5d03ef6ed07ba59826328f1aff18d9a754ff8ad2/crates/goose/src/acp/server.rs#L2386)
继承 Session 参数，[继承键](https://github.com/aaif-goose/goose/blob/5d03ef6ed07ba59826328f1aff18d9a754ff8ad2/crates/goose-provider-types/src/model.rs#L17)
包含 `thinking_effort`；[设置强度](https://github.com/aaif-goose/goose/blob/5d03ef6ed07ba59826328f1aff18d9a754ff8ad2/crates/goose/src/agents/services.rs#L1259)
的普通 Provider 路径只接受具体档位，没有默认重置值。1.59.2 的相关源码相同，未另行运行其二进制。
因此不能把“重新选模”或“换回默认文案”记成已经恢复默认。
统一的默认选项只表达取消 Rovai 覆盖，原生如何处理由各 Runtime 决定；该限制不妨碍复用共用默认文案。

[模型输入 R1 确认](../../versions/v1.72/model-context-change-goose-acp.md)与[正式接入及验收记录](../../versions/v1.72/goose-acp-implementation.md)分别保留授权和产品实测依据。
以下矩阵保留研究阶段的原生与 Rovai 状态；`Verified` 指原生能力，不代表真实账号已登录或目标平台已取得产品资格。

<a id="windows-x64-qualification"></a>
## Windows x64 目标机验收

2026-11-15 在 Windows 10 Pro 22H2 x64（build 19045，NTFS）运行官方完整 CLI 1.59.0。
验证使用 `711e66a8f` 构建的 Core、[官方 MSVC 发布包](https://github.com/aaif-goose/goose/releases/tag/v1.59.0)
和独立的 Core 数据、Skill 文件、MCP、Goose 原生目录及工作区。使用既有 Windows Debug 资格开关采集证据，
正式准入由 [Windows x64 证据](../../../qualification/runtime-platform/windows-x64-goose-v1.json)绑定。

- 真实 Goose 自定义 Provider 使用 Sub2API 的 `v1/responses` 和 `gpt-6`，3 个 Run 全部成功。
  首轮通过原生 write/edit 验证含中文、空格的路径，通过内置 `rovai` CLI 恰好发布一次。
  热续接复用 Host、PID 和原生 Session，实际调用被分配的 stdio MCP。取消分配并计划关停 Core 后，
  新 Host 精确加载原 Session，原生持久化扩展列表已撤回该项。两次计划关停都写入回执并回收观察到的 Goose 进程。
- 官方 Core 加受控 Provider 的普通组为 19 成功／1 用例取消，迟到组为 21 成功／1 用例取消。
  覆盖原生 Bootstrap、项目 Skill、审批、Steer、取消后同 PID 续接、旧命名管道租约拒绝及观察到的 Host/MCP 进程回收。
  普通撤回后已撤项消失，当前仍分配和用户原生 MCP 均可见。迟到组的 relay 把删除交给官方 Goose，
  用原生会话数据库写锁延迟提交。Core 在本地预算到期后继续，随后重分配先于原生删除完成，
  同一 Session 的后继任务成功调用重新分配的工具。
- 原生 MCP 进程直接退出时，`session/load` 约 211 ms 返回并报告扩展失败，后续 prompt 成功。
  MCP 完全不回应握手时，配置 1 秒扩展超时，官方 Windows 二进制仍超出 4 秒探针期限。
  收尾检查时该夹具子进程已退出；[局部原生补丁](upstream/README.md)及原生默认 300 秒的恢复行为未在 Windows 复验。

关闭 Debug 资格开关后，Core 从 PATH 发现同一官方 CLI，返回 `qualified` 和与证据文件匹配的 SHA-256。
正式路径复跑真实模型 3/3 成功，两次计划关停分别回收当时观测到的 7、3 个 Core 后代进程。
同一正式准入构建复跑受控普通组 19 成功／1 取消、迟到组 21 成功／1 取消。

Windows 基线的全量 Rust 测试观测到 Codex 证据去重和 Mission Git 私有索引用例失败。
Goose 的实机验收和准入矩阵测试按独立入口执行。

在独立工作树运行 [Core smoke](../../../scripts/smoke-goose-runtime.mjs) 可复跑两组受控用例。
Windows 使用原生命令、命名管道和独立用户目录。真实运行可在同样的隔离条件下，将 Sub2API
配置为 Goose 原生 custom Provider，指定 `base_path = v1/responses` 并由 `api_key_env` 读取凭据。

```powershell
cargo build --locked -p rovai-core --bins
$env:ROVAI_GOOSE_BIN = 'D:\path\to\official\goose.exe'
node scripts/smoke-goose-runtime.mjs
$env:ROVAI_GOOSE_SOFT_MCP_FAULTS = '1'
node scripts/smoke-goose-runtime.mjs
```

准入范围为 Windows x64 的 Core 正式执行链路。打包 Desktop、完整 First-Class Golden Flow 和其他平台各自需要证据。

## 固定基线与复现

| 项目 | 本轮范围 |
| --- | --- |
| 上游 | `aaif-goose/goose`；原 `block/goose` 已跳转到该仓库 |
| 发布 | [v1.59.0](https://github.com/aaif-goose/goose/releases/tag/v1.59.0)，2026-11-10 发布 |
| 固定源码 | `5d03ef6ed07ba59826328f1aff18d9a754ff8ad2` |
| 本地平台 | macOS arm64；不据此提升 Intel、Linux 或 Windows 的资格 |
| 原生程序 | 发布附件 `goose-aarch64-apple-darwin.tar.gz` 中的完整独立 CLI；未全局安装 |
| 实际入口 | `goose acp`，默认带 developer；没有另启 HTTP 服务 |
| Rovai 研究分支 | `rovai/goose-acp`，基线 `c7295e2b0b4667a5434c855cd2dd456bcf637e4c` |
| 环境 | 自动验收通道；独立 HOME、XDG、`GOOSE_PATH_ROOT`、工作目录、Skill 与本地假 Provider |
| 模型与密钥 | 全部为受控 loopback 响应和 `fixture-key`；未用真实账号、订阅或付费模型 |
| 证据 | [白名单结果](native-probe-1.59.0-macos-arm64.json)、[可执行探测](../../../scripts/probe-goose-runtime.mjs) |

```bash
ROVAI_GOOSE_BIN=/absolute/path/to/goose node scripts/probe-goose-runtime.mjs
```

脚本要求固定的 1.59.0 版本，每次创建新临时根，保留原生帧和合成 Provider 请求供本机检查。
可用绝对 `ROVAI_GOOSE_PROBE_ROOT` 指定这些新临时根的父目录。
脚本里的 Node 是探测驱动和明确声明的 MCP 夹具依赖，不是 Goose 产品启动依赖。
本轮使用 POSIX shell 夹具，不能把在 Windows 拒绝运行此脚本算作 Windows 不支持 Goose。
清理器关闭 stdin，并在期限后回收本次拥有的进程组；这不能代替正式 Core 的取消、租约和关停证据。

官方另发小型 `goose-acp` 程序，其[入口](https://github.com/aaif-goose/goose/blob/5d03ef6ed07ba59826328f1aff18d9a754ff8ad2/crates/goose/src/bin/goose-acp.rs)
调用同一 ACP server，但没有完整 CLI 的 `configure` 操作。本次只选完整 CLI，避免同时维护两种产品安装身份。

## 14 轴 Parity Matrix

此表只记录 1.59.0 首次原生探测。各行按当时的 Provider 和 fixture 列出实测、源码观察及缺口。后续接入共享 ACP Host/Fleet 后的 Core 与真实模型结果，按本页各平台记录核对。

| 核心能力轴 | 上游能力及本轮证据 | 本次原生探测的边界 |
| --- | --- | --- |
| Auth / Provider / Model | 原生配置、keyring、Provider inventory；本地 OpenAI 可发现三个合成模型；当前模型有 `thinking_effort` | 目录／setter `Verified`；真实认证 `NotObserved` |
| Host / Fleet / LRU | 常驻 stdio，多 Run 可用同 PID；普通取消及子代理取消后继均成功 | 原生复用 `Verified`；Core 租约 `NotObserved` |
| Native Session / Continuation | `session/new`、精确 `session/load`；不存在 ID 返回 -32002；冷恢复保留历史 | `Verified` |
| Bootstrap / Context | 原生 keyed append System API；首次／warm／cold／88,099 字节完整读取和 Session 隔离 | `Verified` |
| Compaction continuity | 阈值自动压缩、一次真实 overflow 错误触发摘要和重试；之后普通生成及冷恢复保留更新后的 B | `Verified` |
| Skills | 项目 Skill 被模型实际读取，同 Host 更新后读取新正文，删除后原生拒绝；用户和插件根见源码 | 项目加载 `Verified`；完整 Core 分发 `NotObserved` |
| External MCP | stdio 模型实调；冷恢复 A→B→空仍有 A+B；原生 list/remove 后冷恢复不再出现 | stdio／撤销 `Verified`；HTTP 与跨 cwd `DocumentationOnly` |
| Tool / Action / Command Output | write→shell cat→edit；stdout/stderr、exit 7、空输出、9,000 字节；delegate 原生元数据 | `Verified`；标准完整文件 Diff／覆盖前像 `Unsupported` |
| Narration / Final / Missing-Send | 标准 agent chunks、`end_turn`、`cancelled`；辅助标题生成可单独发生 | 原生流与终态 `Verified`；公开发送 `NotObserved` |
| Permission / Approval / Workspace | 原生四 mode；approve 的 allow_once 有一次文件效果、reject_once 无效果；不支持表单的客户端收到原生取消降级 | 审批／问卷取消 `Verified`；强制 readonly `Unsupported` |
| Built-in `rovai` CLI | developer shell 可以执行本地命令；正式 Run 凭证和公开发送尚无 Goose Core | shell `Verified`；正式 CLI 交付 `NotObserved` |
| Usage / Cache / Cost | 官方累计和逐消息通知；cache-inclusive 输入，估算费用带 provenance；自动压缩未见逐消息用量 | 受控数值 `Verified`；所有 Provider 账单 `NotObserved` |
| Retry / Queue / Cancel / Cleanup | 双 Steer 提前回执，错 Run 拒绝；普通／子代理取消后同进程后继成功 | 原生 `Verified`；Core 隔离及崩溃 `NotObserved` |
| Ready / Version / Platform | 真实初始化 ACP v1、agentInfo 1.59.0；官方多平台附件 | macOS arm64 原生 `Verified`；其他平台 `NotObserved` |

## 比 Kilo 更简单的部分

### 原生 System 追加，无需私有 instructions 文件

官方 API：

```json
{"method":"_goose/unstable/session/system-prompt/set","params":{"sessionId":"native-id","mode":"append","key":"rovai-session-bootstrap","text":"完整冻结 B"}}
```

响应为 `{}`。同一 key 替换旧值，空正文清除。本次探针使用 `append` 保留原生 base；`set` 会覆盖该 base。
其内容保存在原生 Session 中，每次生成由 Goose 组装到 Additional Instructions。
已验证：首次、同 PID warm、精确 cold、自动／overflow 压缩后普通请求、压缩后再次 cold、第二 Session 隔离。
测试检查了实际 Provider 请求中的完整 B，而不是只看 setter 返回。

原生辅助标题与摘要请求有自己的 System，不保证包含 B；原生子代理使用专用 System，
本轮证实它**不继承父 Session 的 B**。接入承诺是父 Session 的普通业务生成；不另造子代理身份或偷偷补一份 B。
Goose 自己会给用户消息追加时间／cwd 的 turn-context，并清理 Unicode tag；这些是原生行为，Rovai 不另改 B/P。
来源：[类型](https://github.com/aaif-goose/goose/blob/5d03ef6ed07ba59826328f1aff18d9a754ff8ad2/crates/goose-sdk-types/src/custom_requests.rs#L192)、
[Session handler](https://github.com/aaif-goose/goose/blob/5d03ef6ed07ba59826328f1aff18d9a754ff8ad2/crates/goose/src/acp/server/manage_sessions.rs#L48)、
[Prompt manager](https://github.com/aaif-goose/goose/blob/5d03ef6ed07ba59826328f1aff18d9a754ff8ad2/crates/goose/src/agents/prompt_manager.rs)。

### 原生 Steer 有独立接收回执

```json
{"method":"_goose/unstable/session/steer","params":{"sessionId":"native-id","expectedRunId":"active-run","prompt":[{"type":"text","text":"冻结的补充输入"}]}}
```

返回 `{"runId":"active-run","messageId":"steer_…"}`，同一 messageId 之后出现在原生消费消息中。
`activeRunId` 来自 `session_info_update._meta.goose.activeRunId`；结束后可为 null。
本轮按住父模型响应，先拿到两条不同 messageId，确认原始 prompt 仍未结束，再放行并看到两条补充输入进入模型。
错误 expectedRunId 在接纳前返回 -32602。局部毫秒耗时只用于记录，不能承诺真实网络／模型响应时间。

因此不用复制 Kilo 的第二个 `session/prompt` 及多 prompt 收口路径，也不用等 `end_turn` 才确认插话。
原始输入仍按共享接收规则确认；仅得到 activeRunId 不代表初始 P 已被处理。
来源：[请求／回执](https://github.com/aaif-goose/goose/blob/5d03ef6ed07ba59826328f1aff18d9a754ff8ad2/crates/goose-sdk-types/src/custom_requests.rs#L220)、
[接纳处理](https://github.com/aaif-goose/goose/blob/5d03ef6ed07ba59826328f1aff18d9a754ff8ad2/crates/goose/src/acp/server.rs#L2328)。

### 前台子代理由原生等待

`delegate` 工具先返回“Delegated to subagent …”及 `subagentSessionId`，这不是子代理结束证据。
1.59.0 的状态机已移除后台子代理，使用 ForegroundSubagentRunner。
本轮按住子代理模型响应，父 prompt 一直未结束；放行后父模型实际收到子代理的 final-output 报告。
另一次在子代理被按住时取消，父 prompt 返回 cancelled、子代理 HTTP 请求断开，随后同 PID/Session 正常执行。
正式 Core 仍需验证自己的旧回调、租约、epoch 和进程管理，不能由这条原生结果替代。
来源：[原生前台等待](https://github.com/aaif-goose/goose/blob/5d03ef6ed07ba59826328f1aff18d9a754ff8ad2/crates/goose/src/agents/state_machine/ops_subagent.rs)。

## 必须保留的薄适配

### 模型目录、档位与原生认证

`_goose/unstable/providers/list` 的 entries 包含 Provider 身份、configured、available、models 等原生信息。
标准 configOptions 的 provider 下拉包括未配置 Provider，不能全当可执行模型；本轮返回 90 个 Provider 选项。
inventory 的模型有 reasoning 标志，**没有每个模型的完整 effort 枚举**。
`providers/supported-models/list` 也只返回模型 ID。
另核对了 catalog/list、catalog/template 和 canonical-model-info：前两者服务于 Provider 安装模板，
后者给上下文、价格和 reasoning 标志，也没有完整档位枚举；不能因为名称含 catalog 就当成全部模型参数。

本轮选择合成 `gpt-6.1-sol` 并设 high 后，官方程序发给本地 Responses 端点的请求含 `reasoning.effort=high`。[原生目录与实际 setter](catalog-options-1.59.0-macos-arm64.json)另记录无 Session 模型发现和选中模型的惰性参数查询。

来源：[Provider DTO/API](https://github.com/aaif-goose/goose/blob/5d03ef6ed07ba59826328f1aff18d9a754ff8ad2/crates/goose-sdk-types/src/custom_requests.rs#L1761)、
[原生 setter](https://github.com/aaif-goose/goose/blob/5d03ef6ed07ba59826328f1aff18d9a754ff8ad2/crates/goose/src/acp/server/dispatch.rs#L153)。

原生 `goose configure`、用户／项目配置、keyring 或原生 secrets 文件继续由 Goose 负责。
probe 关闭 keyring、重定向 HOME 的隔离做法不能进入产品启动环境。
configured/available 和 ACP 握手不证明 API Key、OAuth、订阅刷新或 Sub2API 实际可生成。
标准 ACP authenticate 在此版本直接返回空成功，没有执行 Provider 登录；该 ACK 不能投影成登录成功。
官方 providers/readiness/check 仅面向嵌套 ACP Provider，也不能拿来当普通 API Provider 的统一验密入口。
真实 Sub2API 的配置与生成见[独立验证](sub2api-real-1.59.0-macos-arm64.json)；该轮也只覆盖使用的 Provider。
来源：[官方配置说明](https://github.com/aaif-goose/goose/blob/5d03ef6ed07ba59826328f1aff18d9a754ff8ad2/documentation/docs/guides/config-files.md)、
[authenticate handler](https://github.com/aaif-goose/goose/blob/5d03ef6ed07ba59826328f1aff18d9a754ff8ad2/crates/goose/src/acp/server/dispatch.rs#L38)、
[ACP Provider readiness](https://github.com/aaif-goose/goose/blob/5d03ef6ed07ba59826328f1aff18d9a754ff8ad2/crates/goose/src/acp/server/providers.rs#L532)。

### MCP 不能只换 Host 或传空列表

官方会把 ACP 分配写入 Session extension_data；恢复时新列表按 name 追加／替换，空列表不删旧项。
已经用 A→B→空的精确 cold load 证实 A+B 同时存在；新 Host 不等于删除旧 MCP。
原生 `session/extensions/list` 返回 extensionKey，`session/extensions/remove` 删除后再次 cold 仍不再出现。

即使在 load 后、业务请求前移除了分配，旧 MCP 也可能已在 load 中启动。[原生残留样本](mcp-native-retention-1.59.0-macos-arm64.json)和[撤回、迟到删除与局部候选](mcp-best-effort-1.59.0-macos-arm64.json)分别记录普通路径及其边界。

来源：[恢复追加](https://github.com/aaif-goose/goose/blob/5d03ef6ed07ba59826328f1aff18d9a754ff8ad2/crates/goose/src/acp/server.rs#L1117)、
[原生增删接口](https://github.com/aaif-goose/goose/blob/5d03ef6ed07ba59826328f1aff18d9a754ff8ad2/crates/goose/src/acp/server/extensions.rs)。

标准 ACP stdio 配置没有独立 cwd；复用 [bundled Rovai cwd 入口](../../../crates/rovai-core/src/runtime_mcp.rs)
即可，不解析 python/node 命令里的路径，不假定安装 Node。远程 HTTP MCP 不启动本地进程，不经过这个入口。

### 文件、命令与子代理展示

原生工具启动携带 `_meta.goose.toolCall.toolName/extensionName`，参数保留在 rawInput。
write 使用 path/content，edit 使用 path/before/after，shell 使用 command。
write/edit 完成只返回文本与 locations，没有完整 before/after 或标准 ACP Diff；完整覆盖前像在此传输中不可得。
官方 1.59.2 的 `edit` 在成功终态后可将原始 before/after 作为共享精确替换片段展示和统计，
不补造全局行号或完整文件。`write` 的同路径显式 Created 回执能够确认新增，再用原始 content
生成完整新增 Diff；Wrote 覆盖仍无旧前像，只显示操作。两者沿共享配对和 normalizer，
不读修改后的文件或原生数据库来补造历史。实现与验收归当前版本的 Goose 实施记录。

shell 的完成 rawOutput 有 stdout、stderr、exit_code；exit 7 对应 failed。
原生 9,000 字节输出未被 7.5 KiB 限制；Rovai 仍必须沿共享持久化输出预算截断，不能另做一份 Goose 预算。
streaming toolNotification 与完成快照可能重复，继续由共享输出 owner 去重。
不打开原生 toolCallLabelEnrichment；默认元数据足够映射，不为工具标题另加模型生成。
delegate 映射已有子代理卡片；只展示原生给出的任务、child Session 和状态，不扫原生历史伪造逐步执行。
来源：[工具转换](https://github.com/aaif-goose/goose/blob/5d03ef6ed07ba59826328f1aff18d9a754ff8ad2/crates/goose/src/acp/server/tool_calls/conversion.rs)、
[developer](https://github.com/aaif-goose/goose/tree/5d03ef6ed07ba59826328f1aff18d9a754ff8ad2/crates/goose/src/agents/platform_extensions/developer)。

### 累计用量与逐消息缓存不能混算

开启官方 customNotifications 后可同时收到标准 usage_update 和
`_goose/unstable/session/update`。后者有：

- usage_update：used、contextLimit、accumulatedInputTokens、accumulatedOutputTokens、可选 accumulatedCost。
- message_usage：messageId、input/output/total、可选 cacheRead/cacheWrite、cost、costSource、生成耗时。

输入含缓存，缓存是输入的子集；estimated 成本只能标成既有 `runtime_estimate`，不能冒充 Provider 实际账单。
本轮实际自动压缩有开始／结束通知和摘要 Provider 请求，累计数值也增长，
但未观察到逐消息 `isCompaction=true` 用量。只加普通 message_usage 会漏摘要。

new、warm 与 cold 的累计基线需要区分，使用生成之后的累计值会漏记首个请求。逐消息缓存能补足来源，直接与累计 input/output/cost 相加会重复计数。压缩缺缓存的实测范围见[原生观测记录](native-probe-1.59.0-macos-arm64.json)。

来源：[通知结构](https://github.com/aaif-goose/goose/blob/5d03ef6ed07ba59826328f1aff18d9a754ff8ad2/crates/goose-sdk-types/src/custom_notifications.rs#L76)、
[缓存语义](https://github.com/aaif-goose/goose/blob/5d03ef6ed07ba59826328f1aff18d9a754ff8ad2/crates/goose-provider-types/src/conversation/token_usage.rs#L96)、
[现有数值 owner](../../../crates/rovai-core/src/monitoring.rs)。

### 问卷与 native Skills

默认 17 工具没有问卷工具；MCP 仍可请求 form elicitation。
原生在 ACP client 未广告表单能力时会取消而非代填。本轮真实 MCP 夹具已收到 action=cancel，
没有生成 choice，后继 prompt 成功；接入不广告尚未实现的问卷 UI。
普通 allow_once/reject_once 审批独立转交，不把问卷降级变成自动允许。
来源：[原生问卷取消](https://github.com/aaif-goose/goose/blob/5d03ef6ed07ba59826328f1aff18d9a754ff8ad2/crates/goose/src/acp/server/elicitation.rs)。

原生 Skill 搜索项目 `.agents/skills`、`.goose/skills`、`.claude/skills` 和用户／启用插件目录。
没有核实到通用的额外 Skill 路径环境变量，不应为了接入虚构一个。
现行 Rovai 平台 Skill 及工具箱以共享 B/P 中的真实路径索引交付，可由原生 shell 阅读；
正式接线后必须验证实际读取、更新和移除，不把“原生支持 Skill”当作 Core 分发已验收。
来源：[发现顺序](https://github.com/aaif-goose/goose/blob/5d03ef6ed07ba59826328f1aff18d9a754ff8ad2/crates/goose/src/skills/mod.rs#L298)。

## 失败记录与未验证范围

探测器迭代中保留的失败不是产品缺陷证明：最初把辅助标题请求当普通请求、把 Responses 误当 Chat、
把 `load` 误当文件读取、期待 delegate 完成帧直接附带子报告，均已通过固定源码和真实帧修正。
后续断言分别要求普通请求完整 B、真实 Responses assistant chunk、文件调用零失败、
子代理被按住时父请求未结束，以及报告真正进入父模型输入；没有删除这些场景来凑通过。
自动压缩“没有逐消息用量”则是本轮明确保留的观测限制。

首轮原生探针没有覆盖真实 OAuth/订阅/BYOK/Sub2API、正式 Core 的新 lease/epoch 与 public send、
Goose 在无响应／断连／迟到审批时的 Core 清理、不同 cwd helper、远程 MCP、完整 Skills 选择投递、
Renderer 的 7.5 KiB 和 Diff、Intel/Linux/Windows 资格。不能用本轮原生夹具宣称 First-Class。
实施验收按 [接入清单](../../development/runtime-integration-checklist.md)的 14 轴和 9 Golden Flows 继续。

## Linux x64 目标机验收（2026-11-15）

Debian 12 x64（glibc 2.36）运行 [Goose 官方 1.59.0 GNU 归档](https://github.com/aaif-goose/goose/releases/tag/v1.59.0)。
Rovai 来自 Ubuntu 22.04 上构建的原生 Server 包，核对了归档、manifest、bundled CLI 与 Skills。
原分支在目标机返回 `runtime_platform_not_qualified`，候选构建仅开放 Linux x64 Preview。

独立 Goose 的 `config.yaml`、`custom_providers` 与 `secrets.yaml` 使用其原生配置格式，Sub2API 走本机回环，
模型为 `gpt-6`。官方 CLI 本身收到真实回复。随后在隔离 Rovai Thread 实测三个 Run：新增 Unicode／空格路径文件，
Warm 续接只修改第一行，关闭再启 Core 后，用同一个原生 Session 读回初次消息的记忆标记。三个 Run 各有一条内置 CLI
公开回复，两个文件操作均有共享事件和实际内容核对。完整红绿 Diff 仍受原生前像缺失限制。

同一候选构建用官方 Goose 跑受控 ACP 用例，21 个 Run 成功，1 个按用例取消。该用例覆盖权限审批、取消后复用、
正常与超时的 MCP 撤回、Steer、自动压缩、用量与原生 Session 精确恢复。真实 Provider 的完整故障矩阵、
计划关停的进程回收、HTTP MCP、多 Binding 压力和其他发行版仍待验证。[脱敏验收记录](linux-x64-1.59.0-debian12.json)

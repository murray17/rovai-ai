---
document_type: research-record
authority: non-normative-runtime-evidence
status: implemented
last_updated: 2026-12-17
---

# Kilo 原生 ACP 研究与实际探测

Kilo 采用官方 `kilo acp` 与共享 Host/Fleet。[macOS arm64 和 x64](#macos-平台验收)、[Windows x64](../../../qualification/runtime-platform/windows-x64-kilo-v1.json) 和 [Linux x64](../../../qualification/runtime-platform/linux-x64-kilo-v1.json) 均已通过平台验收。产品接线见[Kilo 架构](../../architecture/runtime-acp-adapters.md#kilo-官方-acp)。

| 复核问题 | 对应证据 |
| --- | --- |
| 模型目录、variant 与压缩 | 官方 `models --verbose` 的[CLI/ACP 对照](../../versions/v1.72/kilo-bulk-models-probe.md)与[生产 Core 结果](bulk-catalog-core-7.8.27-macos-arm64.json)，以及[自动压缩与选项](../../versions/v1.72/kilo-auto-compaction-and-options.md) |
| MCP、原生权限与取消后 Warm | [简化记录](../../versions/v1.72/kilo-simplification.md)、[7.8.27 受控结果](simplification-7.8.27-macos-arm64.json)、[文件与真实模型 Steer](../../versions/v1.72/kilo-files-steer-verification.md) |
| 前台 task、输出预算与缺 Node 的启动 | [task 验收](../../versions/v1.72/kilo-subagent-display.md)、[启动边界](../../versions/v1.72/kilo-boundary-fixes.md) |
| 会话恢复与平台证据 | [11 月 macOS arm64 真实模型冷恢复](../acp-history-restore-real-llm-2026-11-16.md)、[首轮 Core 接入](../../versions/v1.72/kilo-acp-implementation.md)及下列目标机记录 |

7.8.27 的[原生 Steer 对照](steer-7.8.27.md)用本地 Provider 暂停首个请求，确认第二次输入进入同一 Session。Core Run、界面与真实模型另见上表。

## 平台准入合并复核

2026-12-17 合并 macOS（`c6807a2c9`）与 Linux（`eab226b0f`）的验收改动。两份原始记录中的源码摘要分别对应各自的验收构建。
合并后的 Core 在 macOS arm64 上通过 `health.check` 返回完整的 88 条平台记录。Kilo 的 macOS arm64、macOS x64、Windows x64 和 Linux x64 均为 `qualified`，`reasonCode` 均为 `null`。
使用官方 Kilo 7.8.27 和回环模型服务[复跑 Core 验收](../../../scripts/smoke-kilo-runtime.mjs)。首轮的清理检查发现数据目录位于测试进程的 `TMPDIR` 之外。改用该目录下的新隔离环境后，37 次成功、3 次按用例取消，运行文件清理通过，残留进程所有权记录为零。

## macOS 平台验收

2026-12-17 在 macOS 26.6（25G72）arm64 上使用官方 Kilo 7.8.27、Debug Core 和配套 CLI。
Core、工作区、HOME/XDG、Skill 库和 MCP 配置均隔离。模型请求发往回环地址的受控服务，使用测试凭据。
真实账号下的[文件操作和插话](../../versions/v1.72/kilo-files-steer-verification.md)及[冷恢复](../acp-history-restore-real-llm-2026-11-16.md)沿用同版本历史实测，本轮未调用付费模型。

在基线 `d47232be9` 和更新准入后的构建上分别执行以下三组场景。每轮 75 次运行，69 次成功、4 次按设计取消、2 次预期失败。两轮均无意外失败。

| 组别 | 运行结果 | 核对方法 |
| --- | --- | --- |
| [官方 CLI 与生产 Core 路径](../../../scripts/smoke-kilo-runtime.mjs) | 37 次成功，3 次按用例取消 | 验证首轮内置 CLI 唯一公开回复、同进程续接、重启按原 ID 恢复、审批允许与拒绝、取消无延迟写入、MCP 撤销、插话、自动压缩、用量采样和退出清理。 |
| 并发、技能与故障注入 | 9 次成功，1 次计划退出取消，2 次预期失败 | 两个队员在同一项目的不同会话并发，核对不同进程、会话 ID 和各自历史。互换工具箱后检查新索引。调用项目原生技能，更新后按选定路径实读，删除后同名用户技能未替代原引用。 |
| 驻留容量 | 23 次成功 | 同一队员依次打开 20 个会话，复用第一个后再开第 21 个。第二个进程退出，恢复第二个会话时第三个进程退出。原会话 ID 与历史保留，计划退出回收全部 20 个进程。 |

增补场景使用临时驱动，经 Core 的配置和发消息接口执行，按消息投递关联 Run，并从隔离数据库只读复核终态。

- Kilo 接收输入后被强制终止，Run 以 `accepted_input_outcome_unknown` 失败。未重发输入，下一轮恢复原会话。
- 本地服务返回 HTTP 401 时，Run 以通用错误 `runtime_prompt_runtime_error` 失败。恢复服务后新请求成功。
- 强制结束空闲的 Core 后，两个子进程均退出，重启后恢复原会话。运行中请求计划退出后，重启确认该轮取消且没有重发。
- 暂停隔离的版本探测进程，约 10 秒后确认超时并回收，再次检查成功。版本探测及[原生协议验证](../../../scripts/probe-kilo-runtime.mjs)不计入上述 75 次运行。

初次调试时，驱动提前读取版本、用旧触发字段查找批次运行，并在工具返回后重复等待。改为扫描完成后复查版本、按投递 ID 找到实际 Run、只阻塞首次请求，再用新目录执行整组验收。未修改生产超时或执行逻辑。

[arm64 实测记录](../../../qualification/runtime-platform/macos-arm64-kilo-v1.json)保留构建和结果。[Intel 确认记录](../../../qualification/runtime-platform/macos-x64-kilo-v1.json)按 [D135](../../versions/v1.72/decisions.md#v1-72-d135)采用本次 arm64 结论，未在 Intel 真机执行。测试只覆盖所列场景，未单独等待 30 分钟空闲过期，也未验证所有原生 Skill 搜索路径。

## Linux x64 目标机验收

### Debian 12 资格验收

2026-12-17，在 Debian 12 x86_64（glibc 2.36）以 `d47232be9` 为基线，用官方 Kilo 7.8.27、GNU Debug Core、配套 CLI 和回环模型服务分组验收。每组独立使用临时目录与测试凭据。轻量发现阶段的认证状态为 `unknown`，实际调用另验令牌校验、401 和恢复。

两个队员的请求在服务端同时等待，各用独立进程、Host 与原生 Session。切回时核对历史、Skill 来源与 MCP 工具。另验审批、取消、压缩、冷恢复、异常退出及协议错误后的进程退役。容量回收仅引用共享 Fleet 回归，未完成 20 个 Kilo 进程满载压测。分组结果、早期失败和构建摘要见[脱敏记录](../../../qualification/runtime-platform/linux-x64-kilo-v1.json)。

### Ubuntu 24.04.5 历史 Preview 验收

2026-11-10，在 Ubuntu 24.04.5 LTS x86_64（glibc 2.39）运行官方 Kilo 7.8.27 Linux x64 二进制。
测试使用隔离 Core、数据目录和 Kilo 原生配置。基线的产品检查返回 `runtime_platform_not_qualified`，
验收构建在 Core 中临时开放 Linux Preview。[验收基线 b5e2e612d](https://github.com/murray17/rovai-ai/commit/b5e2e612d16b25f96fa5b2bee555cbebea594b17)

真实对话验证了 Kilo 发现、队员配置和模型目录。显式选择 `sub2api/gpt-6.1-sol` 后，Run 成功，
创建了 `kilo-verification.txt` 并发布一条会话回复。文件变更显示新增 1 行、删除 0 行。
首轮触发验收驱动的 15 秒启动时限，等待 Core 就绪后复测通过。

同一二进制与受控 Provider 跑完 40 个 Run，37 个成功、3 个按用例取消。覆盖热续接、冷恢复、权限审批、
文件变更、MCP、运行中补充指令、取消后恢复、前台子代理和自动压缩。[ACP 验收脚本](../../../scripts/smoke-kilo-runtime.mjs)

## Windows x64 目标机验收

2026-11-11，在 Windows 10 Pro 22H2 x64（build 19045，NTFS）运行官方 Kilo 7.8.27。
使用基于 `452349dae` 构建的 Core 和独立的 Core、Skill、MCP、工作目录及 Kilo 原生配置，
由 Windows Debug 验收开关临时准入。实测归档见 [Windows x64 资格证据](../../../qualification/runtime-platform/windows-x64-kilo-v1.json)。

原生 BYOK 配置通过 Sub2API 调用 `gpt-6`，4 个 Run 全部成功。验证了发现与版本、显式模型配置、
原生单次审批、文件写入和回读、文件 Diff、内置 `rovai` CLI 的唯一公开消息、同 Host 热续接、
计划关停后的精确 Session 恢复、项目 Skill 加载及两次所属进程树清理。线上用量按已观测调用记录，短轮仍可保持未知。

同一 Core 和官方 CLI 用受控 Provider 完成 40 个 Run，其中 37 个成功，3 个按用例取消。
复用 [Core smoke](../../../scripts/smoke-kilo-runtime.mjs) 的场景，验收驱动使用 Windows 可执行文件名、
Git Bash、Windows 命名管道和本机 Python 解释器。覆盖逐模型参数、Bootstrap、MCP 保存与撤销、原生审批和拒绝、
工具输出、运行中追加输入、取消后续接以及自动压缩和冷恢复。

修复前，Core 保存的 Windows verbatim 路径与 Kilo 原生 SQLite 中的普通路径在字符串比较时不相等，
用量读库无法建立根 Session 基线。复用已有 Windows 路径比较后，用量回归及其他工作目录和子会话拒绝断言通过。
受控首次 Run 采到 200 个输入 token、40 个输出 token 和 50 个缓存读取 token。

正式准入复跑关闭了 Debug 验收开关。Core 从 PATH 发现同一官方 CLI，读到 `qualified` 和对应证据摘要，
完成成员配置、首次执行、热续接和用量采样。

## 基线与证据

原生调查基线为 `958784f6e17fc32d8b2753d7f14fd6122dceea9d`。macOS arm64 使用官方 7.8.27 发布包、独立 HOME/XDG 与 loopback Provider，实际协商 ACP v1；未使用真实凭据或启动 Core。[原生快照](native-probe-7.8.27-macos-arm64.json) · [被测上游源码](https://github.com/Kilo-Org/kilocode/tree/03a6f07d053cd7e6aa88fa1e258e93510335259f)

macOS arm64 Preview、`kilo-cli` 与 schema 173 在后续[首轮 Core 接入](../../versions/v1.72/kilo-acp-implementation.md)才引入。

## 关键判断与实测

### Host 与 MCP

官方源码将 ACP MCP 注册到按 directory 缓存的 backend。
实测同一 Host 的 Session A 注册 MCP 后，新建同 cwd、`mcpServers: []` 的 B 仍收到 A 工具。
关闭 Host，再以原 A 的精确 ID resume 且 MCP 空列表，旧工具不再出现。

原生观察仅覆盖同 cwd 两个 Session。Rovai 与原生 MCP 同名时的优先级、分配变更后的下一 Run 和取消后继续使用由[Core 简化验收](../../versions/v1.72/kilo-simplification.md)另外验证。

### Bootstrap 与压缩

`KILO_CONFIG_CONTENT.instructions` 可追加绝对路径；官方 `Instruction.system()`
在普通模型请求中重新读取文件，Core 无需私有 hook。
实际模型请求的 system 含 `Instructions from: <absolute path>\n<file bytes>`。
warm 改变文件后下一请求收到新标记，旧标记从 system 消失。
执行 `/compact` 实际生成一条原生 summary，后继普通请求仍收到完整 instructions；
Host 重启、原 ID resume 后同样成立。

探针比对本地 Provider 收到的 system/user 字节。这轮只覆盖手动压缩；后续的[自动压缩与选项验收](../../versions/v1.72/kilo-auto-compaction-and-options.md)另有证据。

### 原生会话

`initialize` 广告 load、resume、close、list、fork。
本轮实际 new → 工具/回复 → compact → Host 关闭 → exact resume → 新输入通过，
恢复请求携带同一个完整 Session ID，Provider 收到恢复的历史。
不存在的 Session ID 返回 `-32603 / service=session`，没有静默生成新 ID；
其错误不够精确，不能把任意该类错误解释成历史不存在并自动重放。

### Usage 和命令输出

同一工具轮有两条原生 assistant 消息，各为 input 75、output 20、cache-read 25。
ACP PromptResult 只报告最后一条的 `75 / 20 / 25`；不能将它当作整轮总量。
独立 title 生成也会调用 Provider，却不属于本次根 Session 的两条消息。
Kilo `data/kilo/kilo.db` 的 session/message 元数据形状可复用现有 OpenCode numeric reader，
通过 Prompt 前 baseline 与新消息 ID 去重；不读取正文补猜 Usage。

工具 `call_kilo_bash_*` 的 pending/in_progress/completed identity 保持。
原生分别出现 `KILO_STDOUT`、`KILO_STDOUTKILO_STDERR` 的运行中快照，
终态输出为 `KILO_STDOUTKILO_STDERR`。共享映射需按快照更新，不能重复 append。
stdout/stderr marker 在 ACP tool output 中出现，不是只出现在 final 文本。

### 问卷与权限

spawn 前显式设置 `KILO_CLIENT=acp`，普通请求 tools 未含 question。
原生 MCP echo 已真实调用；本轮许可模式 allow。
原生 ask/deny、迟到批准、取消副作用和用户原生配置兼容尚未实测，
不得由 allow 成功推导这些轴完成。
接入只复用现有审批/Run/Prompt/epoch 生命周期，不加路径 containment 或另一套审批策略。

## 14 轴实施前 Parity Matrix

此表记录实施前的原生研究，彼时 Rovai implementation 均为 `NotImplemented`。
当前各轴的生产实现与真实 Core 证据见[实施矩阵](../../versions/v1.72/kilo-acp-implementation.md#当前实施矩阵)；共享底座存在不能替代 Kilo 真实验收。
Runtime evidence 的 Verified 只指“已实测”列的具体子能力；轴内其余部分仍为 NotObserved。

| 核心轴 | 实施前的原生验证范围 |
| --- | --- |
| Auth / Provider / Model | Verified：本地 Provider/目录/默认模型；NotObserved：真实认证、订阅/BYOK刷新 |
| Host / Fleet / LRU | Verified：原生 warm/Host restart；NotObserved：Rovai LRU/并发 |
| Native Session / Continuation | Verified：原生冷恢复和缺失 ID 拒绝；NotObserved：Core restart/误绑 |
| Bootstrap / Context | Verified：system/user、warm更新、cold；NotObserved：正式 Evidence 与完整 B/P |
| Compaction continuity | Verified：有真实 summary 的手动压缩；NotObserved：threshold/overflow/cancel |
| Skills | DocumentationOnly：原生 .kilo/.kilocode/.agents/.claude 来源；NotObserved：调用/更新删除 |
| External MCP | Verified：原生调用、同 Host 残留、fresh Host 撤销；NotObserved：原生重名/Core投影 |
| Tool / Action / Command Output | Verified：bash 与混合输出快照；NotObserved：其他工具及 empty/nonzero/large |
| Narration / Final / Missing-Send | Verified：原生 end_turn；NotObserved：Core公共发送/去重/thinking |
| Permission / Approval / Workspace | Verified：allow；NotObserved：ask/deny/cancel/late allow |
| Built-in rovai CLI | NotObserved：尚无真实 Core/CLI 集成 |
| Usage / Cache / Cost | Verified：两 step/最后一步差异/原生字段；NotObserved：Core retry/resume/cost |
| Retry / Queue / Cancel / Cleanup | Verified：探针进程组退出；NotObserved：生产 cancel/crash/timeout/shutdown |
| Ready / Version / Platform | Verified：7.8.27 macOS arm64 ACP；NotObserved：其他平台/完整资格 |

尚无可靠上游 Unsupported 产品差异决定；不以“先不做”将 NotObserved 改成 Unsupported。

## 可复现探针与记录

```bash
ROVAI_KILO_BIN=/absolute/path/to/official/kilo node scripts/probe-kilo-runtime.mjs
```

[探针源码](../../../scripts/probe-kilo-runtime.mjs)只使用 Node 标准库与现有 MCP fixture；
每次创建新的临时根，输出路径与 summary。单 stdout reader 分发 response、notification、
Agent 请求；每个 RPC 有界，finally 结束自有进程组和 Provider。
脚本只用于原生研究，不接入 App，不注册到每次默认回归，不增加 Rust 测试函数。

证据中的 summary/frames/model requests 都只含生成的假 token、owned 路径和测试标记，
没有复制用户凭据或真实模型输入。当前稳定结果使用全新目录，早先夹具调试失败不混入通过证据。
本轮[机器可读结果](native-probe-7.8.27-macos-arm64.json)记录实际原生 Session、数值和进程组清理；
两个自有 Host 的进程组在探针退出后均不存在。
原始记录由执行线程附件保存；仓库记录可复现方式和经过核对的结果，
不依赖本机临时目录长期存在。

本轮验证通过：独立原生探针、Node 语法检查、`pnpm docs:test`（10 项）、
`pnpm docs:check`、指定真实 base 的 `pnpm docs:check:ci`、`git diff --check`。
以上为原生研究阶段门禁；后续生产修改与 Rust/Renderer/Core 门禁单独记录在实施记录，不回写为原生阶段已完成。

## 官方来源

- [7.8.27 正式 release](https://github.com/Kilo-Org/kilocode/releases/tag/v7.8.27)。
- [ACP service](https://github.com/Kilo-Org/kilocode/blob/03a6f07d053cd7e6aa88fa1e258e93510335259f/packages/opencode/src/acp/service.ts)：
  exact Session、MCP 注册、configOptions、PromptResult。
- [Instruction reader](https://github.com/Kilo-Org/kilocode/blob/03a6f07d053cd7e6aa88fa1e258e93510335259f/packages/opencode/src/session/instruction.ts)、
  [普通 Prompt 组装](https://github.com/Kilo-Org/kilocode/blob/03a6f07d053cd7e6aa88fa1e258e93510335259f/packages/opencode/src/session/prompt.ts)。
- [Usage](https://github.com/Kilo-Org/kilocode/blob/03a6f07d053cd7e6aa88fa1e258e93510335259f/packages/opencode/src/acp/usage.ts)、
  [工具输出](https://github.com/Kilo-Org/kilocode/blob/03a6f07d053cd7e6aa88fa1e258e93510335259f/packages/opencode/src/acp/event.ts)。
- [MCP directory state](https://github.com/Kilo-Org/kilocode/blob/03a6f07d053cd7e6aa88fa1e258e93510335259f/packages/opencode/src/mcp/index.ts)、
  [Skills](https://github.com/Kilo-Org/kilocode/blob/03a6f07d053cd7e6aa88fa1e258e93510335259f/packages/opencode/src/skill/index.ts)、
  [XDG roots](https://github.com/Kilo-Org/kilocode/blob/03a6f07d053cd7e6aa88fa1e258e93510335259f/packages/core/src/global.ts)。

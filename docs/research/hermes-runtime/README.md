---
document_type: research-note
authority: non-normative
last_updated: 2026-12-01
---

# Hermes 接入与验证

Hermes 走官方 ACP，macOS arm64、macOS x64、Windows x64、Linux x64 的产品准入均为 `enabled`。这一状态允许选择和执行；各项能力按目标平台与版本取证。[Hermes 架构](../../architecture/runtime-acp-adapters.md#hermes-受管-acp) · [0.23.0 macOS arm64 真实模型冷恢复](../acp-history-restore-real-llm-2026-11-16.md)。历史控制器和专用 Gateway 的观测按被测实现归档。

| 要复核的问题 | 资格或证据 |
| --- | --- |
| 专用 Gateway 与共享 Gateway 的区别 | 旧[官方入口对照](official-entry-validation.md)使用专用 Gateway，原生终端在换 viewer 后仍保留旧环境。后来[共享 Gateway 边界实测](native-acp-boundaries-2026-10-24.md)及[生产接线](../../versions/v1.72/hermes-first-input-implementation.md)分别记录影响。 |
| 模型请求、冷恢复、原生命令与用量 | [真实模型样本](real-model-acceptance-2026-10-25.json)与[受控的 Session 定位矩阵](native-session-acceptance-2026-10-25.json)使用不同端点。冷恢复及文件工具限制见下方固定版本记录。 |
| 压缩是否保留首轮输入 | 0.22.4 的[原生压缩器夹具](first-input-retention-probe-2026-10-23.json)使用合成历史和替身摘要服务，未经过 Gateway、Core 或真实模型。另有[当时专用 Gateway 的生产路径记录](official-production-evidence.json)，适用于该构建。 |

## 通用默认交互（2026-11-09）

清除 `reasoning_effort` 后，0.23.0 的原生 Session 收到 `default`；`none` 仍表示关闭。菜单和摘要使用“跟随模型默认值”。设置路径及旧 ACP 的处理见[模型与权限合同](../../contracts/hermes-managed-runtime-v1.md#模型权限skills-与-mcp)。

本次以未修改的官方 0.23.0 验证：受控 Provider 11 个 Run、真实 gpt-6.1-sol 6 个 Run、
原生延后设置 2 个 Run；另用 0.22.4 验证 2 个兼容 Run，共 21 个 Run，含 2 次预期拒绝。
真实模型的 20 次主请求均捕获到预期强度；同 Session 冷恢复后，清除 `high` 字段确实下发
`default`，Provider 回到测试 Profile 的 `low`，没有残留旧覆盖。配置文件未被修改。
脱敏版本、调用顺序与请求参数见[通用默认验收记录](reasoning-default-2026-11-09.json)。
控件、摘要和历史投影测试通过；本次没有重跑桌面交互，也未更新日常安装版。

## 官方 ACP 思考强度（2026-11-08）

11 月 8 日的初版分别测试省略字段、显式 `none` 和 `default`。0.22.4/0.22.5 ACP 返回空 ACK，有显式覆盖时在 Prompt 前拒绝，缺字段时可执行。次日改为上一节记录的通用默认交互。

验收入口：

```sh
node scripts/smoke-hermes-reasoning-effort.mjs /absolute/official-source /absolute/prepared-python
node scripts/smoke-hermes-reasoning-effort.mjs /absolute/official-source /absolute/prepared-python --real-model
node scripts/smoke-hermes-reasoning-effort.mjs /absolute/legacy-source /absolute/prepared-python --legacy
node scripts/smoke-hermes-reasoning-effort.mjs /absolute/official-source /absolute/prepared-python --deferred
```

`--gateway-source=/absolute/legacy-source` 仅在夹具中预先启动旧 Gateway，验证新 ACP 的混合版本路径。
每次使用独立用户 Home、原生 Profile/Gateway、Core data/Skill Library/MCP 和正常固定 CLI 入口。
官方源码保持干净，安装身份由官方 stamp 生成脚本按实际 tag 创建；没有覆盖日常原生配置。
测试 observer 只记录方法、Session、reasoning 字段及回显；Provider 捕获和真实请求转发只属于测试。
缺回显／旧值回显由既有 ACP 协议进程 owner 覆盖，不把合成回包称作官方原生行为。
0.23.0 与 0.22.6 各 9 个 Run、新 ACP／旧 0.22.4 Gateway 9 个 Run、旧 ACP 2 个 Run、
真实 gpt-6.1-sol 4 个 Run、原生延后应用 2 个 Run 均按预期通过（35 个 Run，含 4 次预期拒绝）。
真实请求字节原样转发，14 次主模型调用均捕获预期强度；恢复默认后的 low 来自测试 Profile 配置。
版本、结果与真实 Provider 参数见[脱敏验收记录](reasoning-effort-2026-11-08.json)。


## 0.22.4 的 Steer 与文件证据

以下执行证据来自 macOS arm64、官方 0.22.4（`4d04303818b61bf3aa09278af48356315515965b`）。各平台的 `enabled` 状态不扩大样本范围。执行合同见 [Hermes Runtime](../../contracts/hermes-managed-runtime-v1.md)，进程与原生 Home 的变更见[实施记录](../../versions/v1.72/hermes-first-input-implementation.md)。

### 2026-10-28 上游 steer / Diff 复核

该日核对的稳定版为 [0.22.5](https://github.com/NousResearch/hermes-agent/releases/tag/v0.22.5)，提交
`bf0203a794a07aac3ff764972ab9087baa4e4f4e`；另核对当日 main
`aad60e1ac670268aa39b364b16b16dbf06de85df`。以下是源码与受控方法探针，不是完整 Core/真实模型验收，
没有升级本机 Hermes 或修改生产接入能力。

- 官方 ACP 可通过 `session/prompt` 中的 `/steer` 调用原生控制，0.22.4 已有该路径。三个版本的
  `gateway_commands.py` 内容相同。`_steer` 用本连接持有的 admission 查询 receipt，只有 started 才向
  对应 generation 投递；空闲、排队或 generation 已变化会回退普通 prompt，不能把任何 `end_turn`
  都当成同轮插话成功。每版本四个受控方法场景共 12 项通过；该次调查尚未接通生产入口；后续接通见下文 Core 验证，升级本身不改变接线。
  见[官方控制逻辑](https://github.com/NousResearch/hermes-agent/blob/bf0203a794a07aac3ff764972ab9087baa4e4f4e/acp_adapter/gateway_commands.py#L158)。
- 0.22.5 与上述 main 的 `tools.py` 相同：普通 `patch` / `write_file` 完成仍投影摘要，并抑制 rawOutput。
  带合法 unified diff 的 patch 结果在两个版本的方法探针中均只生成文本内容；没有完成态 Diff。
  部分审批路径可提供拟议编辑预览，不能宣称每次成功修改均交付完整 Diff。Rovai 的现有结构化映射限制未变。
  见[完成格式化](https://github.com/NousResearch/hermes-agent/blob/bf0203a794a07aac3ff764972ab9087baa4e4f4e/acp_adapter/tools.py#L675)
  与[Gateway 投影](https://github.com/NousResearch/hermes-agent/blob/bf0203a794a07aac3ff764972ab9087baa4e4f4e/acp_adapter/gateway_reply.py#L20)。

### 0.22.4 原生 ACP Steer 实测（2026-10-28）

[原生探针](../../../scripts/probe-hermes-steer.mjs)与[原生请求和结果](steer-acp-2026-10-28.json)检验活跃、刚结束及提交图片时的 `/steer`。三种时机可能触发不同的原生执行，结果按 admission 和 Session 区分。

原生版本固定为官方 tag `v0.22.4` / `4d04303818b61bf3aa09278af48356315515965b`，macOS arm64。
每个夹具使用一个新建测试用户 Home 和一份原生 `.hermes`，Session 共用该夹具 Gateway；
启动普通官方 `hermes --profile default acp`，未启动生产 Core 或桌面。
最终受控 Provider 验证 5 项；最终真实模型 `gpt-6.1-sol` 验证接口拒绝与 2 个同 Session 原生任务，
后者共 6 次主模型调用，分别把文件输出从 RED 改为 GREEN、冷恢复后改为 BLUE。
每轮使用不同指导标记，模型请求从未包含该轮标记变为包含，避免把上一轮历史误认为本轮接受。

| 场景 | 实际证据 | 对接含义 |
| --- | --- | --- |
| 直接 `session/steer` | 返回 `-32601`，没有原生 admission | 该版提供 slash 路径，没有该专用 ACP 方法 |
| 活跃工具期间 `/steer` | 插话响应早于原 prompt 终态；原生仅一条 admission；后续模型请求收到指导 | 正常文字插话可用，真实模型文件结果也通过 |
| 关闭 ACP 后 resume 同 Session，再次插话 | 原 Session 不变；每个原 prompt 各一条 admission，插话没有新增 admission | 冷连接本身不阻止插话 |
| 原任务已结束，但客户端尚未处理终态 | 延迟向测试调用方交付原响应后提交 `/steer`，原生生成 generation 2 的新 admission | 本地提交前检查活跃状态不能消除竞态，原生会自行启动后继任务 |
| 上述后继开始后关闭 ACP | 共享 Gateway 仍执行工具、写出完成文件，第二 admission 正常结束 | 退役 ACP 连接不能阻止或撤回已经发生的后继执行 |
| 活跃期间提交 `/steer` + ACP image block | 第一 admission 为 started 时第二条已 queued，保留一张图片，随后独立执行；没有 steer notice | 图片块绕过 ACP slash 处理；不能把原生图片 prompt 当成同轮插话 |

结束竞态使用测试客户端延迟交付原终态，确定性模拟“调用方仍认为目标活跃，但原生已经结束”的运输窗口；
没有修改 Hermes 代码。原生 `state.db` 只在夹具中只读核对 admission／generation；不是生产查询通道。
图片案例是原生协议边界；当前 Rovai 共享 ACP Steer 提交文字及文件引用，并不直接提交 image block，
因此不能把这项原生媒体限制直接说成现有文件引用路径必然失败。

成功回执只有 `{"stopReason":"end_turn"}`，通知为无 requestId／generation 的普通 agent 文本
`⏩ Steer queued for the active turn: …`。它可作为探针中的已知通知观测，但 generic `end_turn`
不能证明同轮接受；事后识别提示也不能取消原生已自动创建的下一轮。
官方 [ACP prompt](https://github.com/NousResearch/hermes-agent/blob/4d04303818b61bf3aa09278af48356315515965b/acp_adapter/gateway_server.py#L621)
与 [slash 控制](https://github.com/NousResearch/hermes-agent/blob/4d04303818b61bf3aa09278af48356315515965b/acp_adapter/gateway_commands.py#L158)
没有暴露“目标结束就拒绝、禁止转普通 prompt”的 ACP 选项。

早期方案要求目标结束就拒绝，官方 ACP 没有该语义；本地多查一次或关闭 ACP 也不能补齐。
后续按可用性优先接受原生接续，由 Core 延后同一 Run 的收尾；无需等待上游改变，也不新增私有
Gateway 控制通道、插件或映射表。原探针 JSON 的 verdict 记录当时结论，不覆盖现行合同。

复现命令见[测试说明](../../development/testing-runtime.md#hermes-原生-steer-边界探针)。证据保留两次探针自身的
错误断言及修正原因：首次误读持久化媒体字段，第二次误认为 slash 字面量会一直保留到模型输入。
最终原生媒体判定依据实际 queued admission 与缺少 steer notice，不依赖该字面量。
早期真实模型通过记录也保留；最终用逐轮唯一标记与不同文件值补强验证。以上均不是完整 Core/CLI/桌面
Steer 验收，不把原生成功路径扩大为生产能力声明。

### Core Steer 接通（2026-10-28）

在官方 0.22.4 上，Core 经 ACP 提交 `/steer`。Core 已知原任务结束时按普通消息排队；若原生在提交期间结束，Core 等原请求和已发出的补充请求全部返回后结算同一 Run。

[可复现生产 Core 探针](../../../scripts/smoke-hermes-steer.mjs)与[脱敏结果](steer-core-2026-10-28.json)
覆盖如下；macOS arm64，未运行 Desktop UI 或 Intel 硬件验收。

| 场景 | 受控 Provider | 真实 `gpt-6.1-sol` |
| --- | --- | --- |
| 活跃工具期间连续两次插话、显式文件引用 | 两条独立 accepted 回执，文件 BLUE，原 Run 的一次 CLI Send | 同样通过 |
| 冷恢复同 Session、原生先结束但 Core 尚未收到终态 | 延迟真实原响应，补充成为下一项原生任务；期间 Core Run 保持 running，CLI Send 归原 Run | 同样通过 |
| 上述期间再发送普通消息 | 等原 Run 完成后，普通消息才成为新 Run 并 Send | 同样通过 |
| 续接执行中取消 | 原生 cancel 发出，业务 Run cancelled；不重放，普通新消息恢复同 Session 成功；共享 Gateway 保持原生命周期 | 未另跑 |
| 原生已执行 Send 后丢失补充回执 | 原 Run failed，输入 delivery_unknown，无自动重放 | 未另跑 |
| 明确协议拒绝补充 | 输入 not_accepted 回普通队列，新 Run 正常完成 | 未另跑；拒绝由验收传输层注入 |

最终受控验收 5 个场景、8 个 Core Run（6 成功、1 显式取消、1 预期断线失败）；真实验收 2 个组合场景、
3 个成功 Core Run、12 次主模型请求（共 18 次 Provider 请求，含原生辅助请求）。主 Session 的只读
验收核对均是 3 个 Core Run 对应 4 项已完成原生 admission，证明接续没有被误记为新的 Core Run。
Core 的身份定位不读取原生数据库；上述核对仅用于测试证据。

扩展原 ACP 回执 owner 验证原终态前后两种顺序、多个未决请求、原生已接受但执行失败、明确拒绝、
取消与未知；扩展既有 Delivery owner 验证无配置摘要的 Hermes 资格及 Run/epoch/终态检查。无新增
Rust 测试函数，最小命令见[测试入口](../../development/testing-runtime.md#hermes-原生-steer-边界探针)。
首次探针遗漏审批回答，后续探针误用清理方法名；两次测试器问题及两处 Rust fixture 修正在 JSON 中
保留，最终重新验证全部场景。真实 Provider 字节原样转发，凭据只在 relay 内存，不写入公开记录。

插话不等于中断正在运行的工具。只取消/回收自有 ACP，不能以连接退出证明共享 Gateway 的已提交
效果停止。取消输入不重发；普通明确未接受回队列。现有 Diff、压缩观测、逐 Run 用量和 MCP 清空边界不变。

此前 [原生会话定位验收](native-session-acceptance-2026-10-25.json)记录两个真实成员、12 个受控 Run、
两次原生压缩、原 Session 冷恢复、MCP 部分失败/恢复、取消隔离及 Core 强杀不重放。
此前 [真实模型验收](real-model-acceptance-2026-10-25.json)在生产 `37f017b68` 上通过 5 个 Run、
18 次主任务请求：两成员 Send、精确原 Session 冷恢复、目录外真实模型切换、相同模型/模式省略设置，
以及固定 Skills 菜单与显式文件使用。实际使用 `gpt-6.1-sol`、`gpt-5.6-sol`，没有伪造模型工具调用。
初次夹具对 Provider ID 稳定性的错误假设，以及依赖检查误触发日常 bootstrap 准备，均在实施记录中保留。
[custom ID 兼容验收](model-id-compatibility-2026-10-25.json)在 `34dd2e2f9` 上再次完成 5 个真实 Run、
17 次主任务请求：原选择保持完整命名 ID，原 Session 冷恢复与后继轮均零重复设置；真实改选时完整 ID
原样发送，实际请求切到 `gpt-5.6-sol`。不同命名 Provider 的拒绝相等由定向单测覆盖。

## 原生 ACP 观测验证（2026-10-25）

在生产基线 `376f3c22e` 上，`--observations` 通过生产 Core/CLI、官方 0.22.4 ACP/Gateway 及本地受控 Responses 核对压缩与逐 Run 用量。[请求、观测与失败记录](acp-observations-2026-10-25.json)

压缩实际完成，但当前官方 ACP 没有实时完成通知。正常两次自动压缩的 native committed telemetry
与摘要请求可互证；ACP 恢复历史出现 `_meta.hermes.compactionSummary`，属于重放内容，不能按出现
次数计新压缩，也不能归入恢复后的 Run。`sessionProvenance.compressionDepth` 表示物理会话链深度，
这次原地压缩仍为 0，不能代替压缩次数。原生日志只用于隔离验收，生产没有新增日志读取。
补充原生客户端显式发送 `clientCapabilities.session.compaction: {}`，再执行一次 `/compress`；
实际新增一次摘要请求并正常返回，但仍没有生命周期事件。最终矩阵共 15 个 Core Run：
12 succeeded、1 cancelled、2 failed（Core 强杀与工具后模型失败），均符合场景预期。
额外维护命令没有创建 Core Run；两次自动压缩与一次手动压缩分别计数。

官方 [Issue #137752](https://github.com/NousResearch/hermes-agent/issues/137752) 与
[PR #137950](https://github.com/NousResearch/hermes-agent/pull/137950) 在本次查询时仍 Open。
[标准 ACP 压缩通知](https://agentclientprotocol.com/rfds/session-compaction)已经定义，但 v1 的
`clientCapabilities.session.compaction: {}` 同时承诺 ID、状态、摘要 patch/chunk 和 replay 语义。
本轮没有为未发送的事件添加只认 completed 的接收器，也没有宣称 Rovai 已实现完整标准通知能力。
现有“不补发规则”是产品选择；“无法实时展示压缩”是当前协议接线缺口，两者分别记录。

消费计数确实存在，但不能用简单映射得到可靠的本 Run 用量：

| 受控场景 | 本轮 Provider 已报告 input / output | ACP 终态 input / output | 含义 |
| --- | --- | --- | --- |
| A6 → A7：保留原生客户端并切换模型 | A7 为 1100 / 20 | A6 为 500 / 50；A7 为 1100 / 20 | 原生 Agent 重建后计数从零开始，不能一律减上一轮 |
| A8：保留另一客户端，再续一轮 | 200 / 20 | 1300 / 40 | 驻留 Agent 没有重建，结果包含 A7，不能直接当本轮 |
| B4：Core 强杀后恢复 | 200 / 20 | 400 / 40 | 可能包含前一未知执行已经产生的计数 |
| B5：一次模型调用与工具成功，下一调用失败 | 100 / 10 | error -32603，无 usage | 失败前已知计数没有穿过官方 ACP 错误响应 |

`usage_update` 只包含 `used` / `size`，没有消费基线、计数代次或逐调用用量。上述返回由官方
[`turn_usage`](https://github.com/NousResearch/hermes-agent/blob/4d04303818b61bf3aa09278af48356315515965b/acp_adapter/gateway_session_meta.py#L106-L124)
将原生计数投影；[prompt 失败分支](https://github.com/NousResearch/hermes-agent/blob/4d04303818b61bf3aa09278af48356315515965b/acp_adapter/gateway_server.py#L696-L704)
在 usage 返回前抛错。计数是否重置取决于原生 Agent 生命周期，不能从 Core 每轮关闭 ACP 推导。
测试核对 Core 的消费字段保持 null；“未知”不等于没有消耗。没有费用字段就不估算费用。

本轮没有可靠的仅改 Rovai 映射的生产修复；若保持当前边界，需要官方 ACP 提供可归属当前 prompt
的用量（包含失败前已知计数），或具有明确计数代次的完整基线。压缩需要官方实际发送对应事件。
不新增 Gateway 第二通道、隐藏 `/usage` 调用、文本猜测、文件采集或 Hook。

复现命令为 `node scripts/smoke-hermes-native-session.mjs <official-source> <prepared-python> --observations`。
该分支延伸既有矩阵，覆盖两成员、计数保留/重置、失败前 usage 和未知执行，不增加 Rust 测试 owner。
第一轮附加案例的 ModelSelection 测试参数写成字符串，12 个既有 Run 后夹具报错；修正为正式 DTO 后重跑，
不把夹具错误归为 Hermes 缺陷。完整执行次数、补充订阅验证与实际检查记录在上述 JSON。

## 原生问卷识别（2026-10-26）

原生配置启用 `clarify` 时，官方 ACP 会将选择题和开放题都投递成 `session/request_permission`。
本次在既有分类器识别官方 `clarify-*` 卡片，复用共享问卷不支持处理；不再把选择答案或开放题的
唯一 Skip 当作执行审批。已识别但字段损坏的问卷也取消，不回落授权。没有新增表单、修改配置或改变接入方式。

[隔离验收证据](clarify-unsupported-2026-10-26.json)使用生产 `b2d963618`、未修改的官方 0.22.4，
通过既有 smoke 的 `--questionnaires` 分支完成 16 个 Run：11 成功、4 预期失败、1 预期取消。
其中 3 个真实原生问卷均收到精确 `cancelled` 回执，Core 记录 `runtime_questionnaire_unsupported`，
没有问卷 Approval 或自动重试；发送后提问保留已发消息，Core 冷恢复后新任务仍在同一 Session 成功。
发送命令本身的一次正常执行审批照常保留。默认排除 clarify 的行为没有改变。

原生工具在这次验收中报告 `unanswered` / `user_response: null`，其 outcome 是 `timed_out`，
并附带原生超时文案；这不代表实际等待了文案中的 60 分钟，也不是用户选择了 Skip 或提交了答案。
本轮验证的是生产 Core/CLI 与真实官方 ACP/Gateway、本地受控 Responses；没有新增真实付费模型或桌面 UI 验收。

原生 fixture 与官方 `build_clarify_permission` 输出比对一致。既有 Rust owner
`approval_selects_the_exact_native_option_id` 覆盖正常/损坏问卷、普通审批和其他 Adapter 的隔离；
共享终态与免审批 owner 各通过。合流后 workspace 480 项通过、1 项既有忽略，相关 Renderer 199 项通过。
首轮夹具错误拒绝合法命令审批，第二轮四个问卷场景通过但总收尾缺少规则统计字段；修正测试后第三轮全程通过。
两次夹具失败与最终结果均记录在上述证据中，不将失败尝试表述为完整通过。

复现：`node scripts/smoke-hermes-native-session.mjs <official-source> <prepared-python> --questionnaires`。
仅隔离测试配置启用 clarify，用户日常安装、配置和 Gateway 未参与；测试自有进程已退出。

## 交付与执行边界

[接入 PR](https://github.com/murray17/rovai-ai/pull/878) 的隔离 Home 内预先启动原生共享 Gateway。Session 定位矩阵使用本地受控 Provider；只有另列的真实模型分支使用付费端点。

## 官方路径的边界

关闭 ACP 仅关闭连接，不强杀共享 Gateway；原生取消不承诺已经产生的外部效果可撤销。
MCP resume 空列表不是已确认撤销。原生 memory/Skills/system 配置继续生效，共享 Home 不隔离成员记忆。
首次/真实规则更新仍用 user 层；压缩不补发，不保证完整规则永久保留。
逻辑 chat_id 可定位 ACP Session，物理 session_id 可能旋转；跨轮后台 CLI 按调用时 Run 归属。

此前[客户端环境修复](client-env-feasibility-2026-10-24.md)、[中间件研究](middleware-feasibility-2026-10-25.md)
和[原生边界探针](native-acp-boundaries-2026-10-24.md)均为历史探索，不参与当前生产路径。
其旧逐执行身份目标不再是本方案约束；原 [未确认的 R2 候选](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/research/hermes-runtime/first-input-r2-proposal.md) 的迁移/插件探索被
[已确认 R2](../../versions/v1.72/model-context-change-hermes-first-input.md)替代。

## 与 Command 简化原则及 Checklist 的当前对照（2026-10-25）

基线 `34dd2e2f9` 的主要差异是每 Run 重连 ACP、共享原生 Gateway、按原生 Session 关联内置 CLI。取消只处理对应请求；MCP 恢复时传空列表无法证明旧工具已撤回，原生累计 Usage 缺基线时仍不能归入当轮。源码比较和受控请求各有独立记录。[Hermes 与 Command 的接线对照](reduction-acceptance-2026-10-25.json) · [原生 ACP 观测](acp-observations-2026-10-25.json)

本轮覆盖原生默认、显式模型、Session 恢复、工具与权限、CLI 归属。自定义模型简写使用[模型 ID 对照](model-id-compatibility-2026-10-25.json)；缺少终态 Diff、可靠用量、实时压缩信号和工作区只读保证的范围分别见[观测条款](../../contracts/hermes-managed-runtime-v1.md)和[实现时的十四轴对照](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/research/hermes-runtime/README.md#与-command-简化原则及-checklist-的当前对照2026-10-25)。

## 此前实现的能力与证据（历史记录）

10 月 23 日的旧控制器自行管理 Gateway、每轮环境和执行凭据。它的[首次输入](first-input-core-acceptance-2026-10-23.json)、[强制停止与恢复](first-input-core-recovery-2026-10-23.json)、[自动压缩](first-input-automatic-compression-2026-10-23.json)、[未知投递](explicit-unknown-recovery-2026-10-23.json)和[可用性恢复](availability-recovery-2026-10-24.json)可用于解释当时的记录。采用原生共享 Home 后，身份与生命周期按[确认方案](../../versions/v1.72/model-context-change-hermes-first-input.md)执行。

## 此前图片与 Skills 的额外评估（历史记录）

四色 PNG 的原生缓存已目视确认与发送内容一致。默认 auto 模式走 Hermes vision 预解析，错误描述为单色
magenta，主模型据此回答无法分辨四象限。隔离 config 显式设 `agent.image_input_mode: native` 后，主模型
识别出 cyan/magenta/yellow，但将蓝色象限误判为 white。因此图片运输成立，当前 Provider/模型组合的
识图准确性未通过；保留独立严格图像断言，不把失败改成通过。产品配置继续尊重原生模式，不全局强制 native。

原生 `.env` 的 Skills 路径变量可进入运行时 dotenv 环境；Rust 菜单索引目前仅展开启动环境变量，不能从
这次运行时调整推定菜单完全等价。直接路径、`~`、启动环境变量、create/external、信任和禁用规则已有 owner
覆盖；真实 skill_view 证明实际加载。用户 `~/.agents/skills` 需显式 external_dirs，项目 `.agents` 需受信最近 Git 根。


## 复现与验收归属

当前入口为 `node scripts/smoke-hermes-native-session.mjs <official-source> <prepared-python>`。
使用一次性完整用户 Home，实际官方 ACP/Gateway 与同包 Core/CLI，记录原生逻辑标识、模型请求和发送归属。
不连接日常用户 Gateway，不用修改上游或逐 Run wrapper 帮助成功。

显式授权真实模型后可追加 `--real-model <second-model-id>`，使用当前原生配置的 Responses Provider。
真实分支复用 Core 启动与用户命令入口；测试 relay 原样转发模型响应，测试 stdio observer 仅记录
方法与模型/模式等元数据。它们不参与生产运行，不向模型提供 CLI 包装路径。具体隔离、记录与边界见
[测试入口](../../development/testing-runtime.md#hermes-首次输入与历史证据)。

旧 controller Python fixture 和私有 Home 的 wire/native/experience/first-input/core/failed-usage/auto-compression
脚本随对应生产路径退役；Git 与已有 JSON/研究文档保留历史证据。旧官方入口对照脚本仍是历史探针。

## Rust 测试归属

扩展现有 Hermes 入口、Adapter Ready、上下文接受账本、compaction policy、lease registry、CLI 断线与
ManagedProcess 取消 owners：初始/真实更新、旧 pending 停止消费、字段/身份、一次派发、根进程清理。
删除 host.py 的 Python tests 与私有维护 CLI tests，因为对应产品功能本轮删除；不删除数据库迁移或历史读取测试。
不新增等价测试 fixture、表、锁或恢复框架。

最小命令：`cargo test --workspace`；`cargo test -p rovai-core --features slow-tests,extended-tests --lib hermes`。
原生真实身份与两个成员调用的跨模块语义由上面的隔离 smoke 拥有，不能仅靠纯函数证明。

## 来源

- [官方 ACP](https://hermes-agent.nousresearch.com/docs/user-guide/features/acp/)
- [原生终端 Session 环境](https://github.com/NousResearch/hermes-agent/blob/4d04303818b61bf3aa09278af48356315515965b/tools/environments/local.py)
- [原生压缩调用方上下文](https://github.com/NousResearch/hermes-agent/blob/4d04303818b61bf3aa09278af48356315515965b/agent/compression_facade.py)

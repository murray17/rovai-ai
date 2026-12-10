---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: accepted
revision: 1
last_updated: 2026-12-10
---

# OpenCode 后台工作随 Run 结束 R1

OpenCode V2 的后台命令完成后，会在已经结束的 Run 之外自行唤醒原 Session。本提案让 Rovai 识别后台命令，并沿用 V2 子会话已有的 Host 回收路径处理。取舍见 [D120](decisions.md#v1-72-d120)，模型输入见[规则说明](model-context-change-opencode-background-rule.md)。

## 1. 现状

| 原生行为 | Rovai 现状 |
| --- | --- |
| 子 agent 固定在后台运行。调用立即 completed，原生工具回执要求模型告知已启动并结束回复。 | 根轮结束时如果仍有活动子会话，Host 不满足 quiescence 条件，由 Fleet 回收，见 [OpenCode V1/V2 适配](opencode-v1-v2-implementation.md)。子会话随 Host 结束。 |
| `shell` 设 `background: true`，或前台命令超过 `timeout`（默认 120000 ms），都会转入后台。 | Rovai 不跟踪后台命令。Host 判为空闲后可复用。 |
| 后台工作完成后，原生向根 Session 注入 `<background-result>`，在没有 `session/prompt` 的情况下发起一轮。这一轮会执行工具、调用模型，ACP 上没有终态，也没有其他结束信号。 | Run 结束后路由已经摘除，这一轮的输出被静默丢弃。工具照常执行、用量照常产生，用户看不到。后继 Run 如果在这一轮进行中挂上同一 Session，会和它争用。 |

## 2. 做法

| 项 | 做法 |
| --- | --- |
| 识别 | 只对 OpenCode V2 生效。根 Session 的 `tool_call_update` 状态为 `completed`，同时 `rawOutput.metadata.status` 为 `running`，并带非空 `shellID`，即视为命令已转入后台。主动后台和超时转后台的报文相同。 |
| 记录 | Host 记下“存在后台命令”，本 Host 生命周期内不清除。 |
| 回收 | `AcpHost::is_quiescent` 在“无活动子会话”之外再要求“无后台命令”记录。Fleet 收尾时沿现有路径停止该 Host，原生进程树按现有方式回收，不新增回收逻辑。 |
| 模型引导 | OpenCode 普通会话和 Single Chat 加入既有的原生后台完成规则，详见[规则说明](model-context-change-opencode-background-rule.md)。 |

以下不做：等待后台工作完成，展示原生自发轮次，禁用原生工具，写入原生配置，以及按超时推断结束。

## 3. 用户影响

- 模型在后台启动的开发服务、长构建会随 Run 结束而停止。如需跨轮保留，用户应自行启动。
- 子 agent 的行为不变，原本就随根轮结束。
- 只有出现后台命令的 Run 会多一次 Host 冷启动，后继 Run 照常按精确 Session ID 恢复。V2 在恢复时不会自动续跑被中断的后台工作。
- 不涉及数据迁移。已有 Binding 和 Session 照常使用。

## 4. 原生取证

macOS arm64 上的官方 OpenCode 2.4.3，使用独立 XDG 目录、本机受控 OpenAI 兼容 Provider，初始化参数与 Rovai 相同。

| 场景 | 观察 |
| --- | --- |
| 同一 Host，后台 shell（`background: true`） | 根轮 `end_turn` 后约 4 秒，Provider 收到 `<background-result kind="shell" state="completed">`，根 Session 无 prompt 执行工具并输出文本。此后 15 秒没有终态、`usage_update` 或其他通知。 |
| 同一 Host，`timeout: 1000` 的前台命令 | 1 秒后得到相同的 `status: running` 与 `shellID` 报文，完成后同样自发起轮。 |
| 同一 Host，后台子 agent | 子会话完成时有 `opencode/session/child_update`，`type: status`，`status: completed`。随后根 Session 自发起轮，同样没有结束信号。 |
| 根轮结束后立即回收进程组，再用新 Host 执行 `session/resume` | 无残留进程。15 秒内无自发轮次，也无 Provider 调用。后继 prompt 正常完成。 |
| `session/list` | 只返回 `updatedAt`，没有忙闲状态。 |

## 5. 验收

- 扩展 `scripts/smoke-acp-runtime.mjs` 的 V2 用例：受控 Provider 让模型以 `background: true` 启动一个先写启动标记、数秒后写结果文件的命令。断言 Run 成功，该 Host 被回收，后台命令被终止，结果文件不出现，Run 结束后 Provider 不再收到请求。后继 Run 在同一原生 Session 内成功。
- 前台短命令和无后台的普通 Run 仍复用 Host。
- 现有 V2 原生子会话取消用例和 V1 用例保持通过。
- 识别规则按 [Rust 测试准入](../../development/testing.md#rust-测试准入与退役门槛)补充最小单测，覆盖 running 加 shellID、普通 completed，以及子会话报文不被误认。

## 6. 实施与验收

2026-12-10，macOS arm64。Host 收到来自已知 OpenCode V2 根 Session、符合第 2 节的原生回执时，置位后台命令标记，直至进程结束。Fleet 收尾读取 `is_quiescent` 时据此回收 Host。普通会话和 Single Chat 使用已确认的 R1 完成规则。

| 真实 Runtime 用例 | 观测结果 |
| --- | --- |
| OpenCode 2.4.3，连续执行普通回复、前台短命令、后台命令 | 三个 Run 均成功并使用同一个 Host。后台命令先写下自己的 PID，预定 6 秒后写结果文件。Run 结束后观察 7 秒，原 Host 与命令 PID 均已退出，结果文件缺失，受控 Provider 收到 0 个新请求。 |
| 下一条用户输入 | 新 Host 在同一原生 Session 内成功回复。首轮实际模型请求中完整 R1 规则出现 1 次。 |
| OpenCode 2.4.3 原生子会话取消 | 子代理的命令写出启动标记后取消根 Run，状态为 `cancelled`，35 秒后仍无延迟结果文件。 |
| OpenCode 1.18.32 既有用例 | 普通回复、前台短命令与审批写入复用 Host，拒绝写入后无文件，前台命令取消后 35 秒无延迟文件。 |

在工作树执行 `ROVAI_OPENCODE_BACKGROUND_ACCEPTANCE=1 pnpm smoke:acp-runtime` 可复跑 V2 后台命令用例。脚本启动本机受控 Provider，使用临时 Core、Skill 目录和原生 Home。OpenCode 的模型目录通过 `runtime.modelCatalog.open` 显式读取。

识别矩阵由 `opencode_compat` 的纯函数单测负责。此前根 Session 收到带 `shellID` 的后台回执时仍可复用。后台命令与压缩标记有不同的报文和生命周期，因此单独测试识别函数，进程回收由上述 smoke 验证。定向命令为 `cargo test -p rovai-core --lib only_completed_root_tool_updates_identify_a_running_background_shell`。Charter 复用[原有断言矩阵](model-context-change-opencode-background-rule.md#实施与验证记录)。

本次 `pnpm test:rust:pr` 通过 484 项，失败 0 项。`pnpm docs:check` 的版本、链接和决定 ID 检查均通过。

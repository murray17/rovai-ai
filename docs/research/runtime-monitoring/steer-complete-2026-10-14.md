---
document_type: research-report
authority: observed-runtime-evidence
status: completed
last_updated: 2026-10-14
---

# Steer 完整实测清单（2026-10-14）

本次在 macOS arm64 基线 `040980b71642bb34075c3ec2621a8dc97908ca7f` 补测九个 Runtime 的原生通道。此前同日已验证 [Codex](steer-2026-10-14.md) 及[另外五种 Runtime 的 Rovai 通道](steer-five-runtimes-2026-10-14.md)。Cursor、Cline、Command Code 在当日研究范围外。九种 Runtime 共 15 次尝试的版本、入口与判定见[脱敏记录](steer-complete-2026-10-14.evidence.json)。

Kimi REST、Copilot SDK、ZCode 的 `guide` 和 OpenCode HTTP 均观察到运行中消费新输入且采用更正。Kimi、Copilot 和 OpenCode 当时在 Rovai 使用 ACP，各自在 ACP 上得到不同结果。Kiro 的并发普通 Prompt 被拒后，专用 `_session/steer` 在[实际通道复测](steer-current-transport-2026-10-14.md)中通过。查产品支持范围见[监控与 Steer 证据入口](README.md)。

## 四条新增正向证据

所有正向探针先等待真实工具实际进入受控等待，再提交更正，随后释放工具。仅凭请求返回成功、
stdin 写入成功或最后包含更正文字都不算同轮通过；同时检查原生执行身份、消费事件、终态和是否发生中止。

| Runtime / Case | 消费及执行证据 | 实际结果与边界 |
| --- | --- | --- |
| Kimi / kimi-rest-02 | 补充 prompt 先入队，再通过 `prompts:steer` 选中；出现 `prompt.steered`，消息 origin 为 `inTurn:true`；只有一次 turn.started / turn.ended | 输出 `STEER_026_成功`，完成原因 completed；结束后再次 steer 返回 `40402 / no active prompt to steer into` |
| Copilot / copilot-sdk-03 | `session.send(mode=immediate)`；补充 user.message 的 delivery 为 steering，前后 interactionId 一致，无 abort，最后才 session.idle | 输出“已采用补充要求。”；原生 assistant.turn 从 0 到 1 是工具循环步骤，不能把每个 assistant.turn 当作新的用户执行 |
| ZCode / zcode-native-01 | `v4/command sendText requestedDelivery=guide`；steerQueued 和 steerDrained 的 targetTurnId 与原 turn 一致，仅一次 turn.started | 原 turn.completed 输出 `STEER_026_成功`；命令通用回执的 delivery 写成 queue，实际 guide 消费由后续关联事件证明 |
| OpenCode / opencode-http-01 | `POST /api/session/{id}/prompt`，delivery 为 steer；enqueued / delivered 对应同一 input ID；仅一次 session.execution.started / succeeded | 工具结束后输出 `STEER_026_成功`，消息记录只有最终 idle，原生 inbox 为空；没有先输出 ORIGINAL_026 |

Kimi 使用当前安装的 Node 版 2.1.1 原生 REST 服务，不套用旧 Python CLI 的 Wire 协议。
[官方 REST 文档](https://github.com/MoonshotAI/kimi-code/blob/main/docs/en/reference/server-api.md)用于发现入口，
实际请求以安装服务生成的 OpenAPI 为准，模型显式使用原有 `sub2api/gpt-6.1-sol`。

Copilot 按[官方 SDK steering/queueing 说明](https://github.com/github/copilot-sdk/blob/main/docs/features/steering-and-queueing.md)
使用 immediate，真实后端为禁用自动更新后的 1.0.83，协议版本 3，原生模型回报 claude-opus-5。
session journal 的 copilotVersion 却是 0.0.0，故不拿该字段替代实际入口版本。
广播权限和工具调用按[官方 RPC 定义](https://raw.githubusercontent.com/github/copilot-sdk/main/nodejs/src/generated/rpc.ts)回复；
该源码帮助构造探针，不能据此宣称安装版与上游 main 完全等价。

ZCode 使用已安装 App 的官方捆绑脚本，不以 PATH 中的独立 CLI 代替 App 内核。
OpenCode 2.0.25 的实际 OpenAPI 明确列出 delivery 的 steer/queue 枚举，本轮直接按该版本接口执行，
不把旧版 `/prompt_async` 文档当成当前协议。两种原生入口及相关证据的 SHA-256 都在结构化记录中。

## 反例与失败全部保留

本轮九种 Runtime 共 **15 次尝试**：4 次原生同轮插话正向；7 次明确观察到受测入口拒绝、排队或中止替换；
另 4 次失败或证据不足。后者不计作“Runtime 不支持”，后续成功也不覆盖此前失败。

| Case | 观察与判定 |
| --- | --- |
| kimi-rest-01 | 创建会话未使默认模型生效，原生 `model.not_configured / Model not set`，未到工具边界；属于探针配置失败。02 在 prompt 显式传模型后通过 |
| copilot-sdk-01 | 模型已请求 hold，但探针只处理旧式回调，没有回复广播 permission.requested，卡在权限阶段；修正探针后复测 |
| copilot-sdk-02 | 同一 interaction 已消费 steering，但模型最终返回内容过滤结果；只能证明投递，不能算预期输出通过。03 使用自然中文要求后通过 |
| kiro-acp-01 | 首轮拒绝原测试写法，没有执行等待工具，未提交插话；02 允许先检查脚本后到达真实边界，第二条 prompt 被明确拒绝 |
| copilot-acp-01 | 最后虽有更正标记，但原生日志包含 `abort / user_initiated`，随后开始另一个 interaction；不能冒充同轮插话 |
| opencode-acp-01 | 并发 prompt 返回 -32603 / Session already has an active ACP prompt；只约束 ACP，HTTP 正向证据另列 |
| dsh-acp-01、kiro-acp-02、trae-acp-01 | 实际工具边界后分别返回 -32602、-32603、-32602，原请求继续完成并输出原标记 |
| qoder-acp-01 | 原请求先 end_turn 并输出 ORIGINAL_026，之后补充请求 end_turn 并输出更正；是后继消息 |
| antigravity-stream-01 | 运行中写入第二条 NDJSON，之后两个 SUCCESS result 分别输出原标记、更正标记，num_turns 为 1、2；是后继消息 |

## 范围、隔离与后续接入边界

测试平台为 macOS 26.6 arm64，只声明表中实测版本。本轮新增四种正向仅验证了一条文字更正，
尚未完成 Rovai 的附件、多次输入、多队员、取消、结束竞态、断线 unknown 和后继执行隔离验收。
Kiro、TRAE、DeepSeek Harness 的结论限定于当前 ACP，Qoder 和 Antigravity 的结论限定于本次持续输入方式；
未穷举它们的交互 UI 或未公开接口。

全部工作区使用逐次独立临时目录；支持原生路径重定向的 Runtime 使用私有配置副本。
TRAE 仍使用平台拥有的原生认证/Session 存储。Antigravity 虽设置了候选 app-data 环境变量，实测并未隔离其 CLI 存储，
实际复用了系统钥匙串，在 `.gemini/antigravity-cli` 新建了返回的测试会话；报告明确保留这个限制，
不声称这两种实现了完整原生配置隔离。未读取其他会话正文、覆盖用户配置、操作日常 Rovai 数据或安装、重启日常 App。
报告和导出只含白名单证据，不包含复制的认证信息、完整原生日志或配置。

所有探针进程已结束。ZCode owner 清理报告为 pendingGroups=0、signalFailed=true、confirmed=false，
因此其自动清理确认不能写成通过；功能性消费和输出证据单独成立。这也是正式接入前需要复核的一项。

当时的四条原生正例仅覆盖一次文字更正。跨附件、多次投递、取消、断线和后继执行的产品验收另见[实际通道复测](steer-current-transport-2026-10-14.md)。

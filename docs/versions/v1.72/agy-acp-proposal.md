---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: accepted
revision: 2
last_updated: 2026-12-09
---

# AGY 改走共享 ACP 并支持 Steer R2

AGY 从独立 print runner 改为 agy acp，按 Kilo 的方式接入共享 ACP/Fleet。AGY 薄层负责启动参数和权限原生接线。取舍见 [D118](decisions.md#v1-72-d118)，取证与验收见[实施记录](agy-acp-implementation.md)。

## 1. 切换前

旧 AGY 通过 --print 运行，每轮启动进程并从 trajectory SQLite 和 print step 归属用量。生图也依赖 print step。Bootstrap 使用 FirstPayload，Steer 与外部 MCP 未开放。macOS arm64、macOS x64 和 Windows x64 为 Qualified，Linux x64 为 Preview。

## 2. 接入方式

| 能力 | 做法 |
| --- | --- |
| 启动 | 官方 agy acp --process-per-session。共享发现、无生成深度检查、AgentRun、停止与清理一起改走 ACP。 |
| Host | 使用共享 Fleet。原生后台工具仍在，成功和取消均走已有退役路径，后继 Run 用同一原生 ID 冷恢复。 |
| Session | ACP 会话优先用精确 ID 调用 session/resume，按共享规则支持 session/load。已确认的旧 print 会话按第 3 节迁移。 |
| Bootstrap | 继续 FirstPayload。完整前后载体和证据见[模型输入说明](model-context-change-agy-acp.md)。 |
| Compact | 保持 Disabled。P0 未观察到可接入共享 observer 的完成事件。 |
| Steer | 1.5.27 按版本和 ACP 协议门禁开放。追加请求走同一 Session 的 session/prompt，共享代码等待原请求和补充请求终态，随后结算同一 Run。其他版本沿现有排队行为。 |
| 外部 MCP | 沿用 additive projection 和 RovaiWins。HTTP 由原生 worker 负责，stdio cwd 沿用共享适配。 |
| Skills | 原址发现加入共享祖先扫描，沿已有目录和工作区边界。 |
| 权限 | 保留三个保存字段的原值。sandbox 与 dangerously_skip_permissions 随 Host 启动，mode 在业务输入前通过 ACP 配置并核对回执。旧只读 Run 使用 plan/on/off。审批沿共享 UI。 |
| 工具与 Diff | 使用标准 toolCallId、终态 content Diff 和共享命令输出。AGY 的命令输入来自 rawInput.CommandLine。 |
| 用量 | 保存已观察到的 ACP prompt 终态用量。会话 gauge 与 Run 消耗分开。旧 step SQLite reader 随 print runner 退出。 |
| 生图 | 公开生图卡片等待可信工具和图片归属。 |

## 3. 旧会话

旧在用队员保留 AdapterKind、模型及权限配置。排队且尚未投递的旧 Run 使用现行 Runtime 重新绑定门禁。Core 用已有 Binding 事件识别精确的旧 print ID。旧 print 可能保留已回收的首个工作区。首次 ACP Run 在业务输入投递前用原生 session/fork 迁移历史，并在成功后将新原生 ID 绑定到同一 Rovai Binding。fork 不可用、报错或未返回有效新 ID 时，尚未开始投递的 Run 复用共享路径新建一次 ACP Session，使用新 Binding 并记录原生上下文断开。后续 Run 精确恢复已绑定的新 ACP ID。已接收、状态未知或曾开始投递的输入继续遵守现行冻结投递保护。

## 4. P0

macOS arm64 固定 AGY 1.5.27，使用独立原生数据目录和本机受控 Gemini 端点。捕获原请求和补充请求的终态顺序、手动压缩的 wire、write/edit 的结构化 Diff 与生图工具可见性。另核对精确恢复、权限读回、MCP 重名和用量。结果按实际范围保存在[实施记录](agy-acp-implementation.md)。

## 5. 发布边界

本分支只开放 macOS arm64 的 Preview。macOS x64、Windows x64 与 Linux x64 使用 not_qualified，保持现有配置可读并阻止运行。继续开放任何其他平台前，先取得该平台的 ACP 证据。生图卡片按上游证据开放，普通用户附件沿共享入口。

## 6. 删除范围

删除 print runner、专项日志/step/image 路径与依附 print 的 SQLite reader。历史 Evidence 与原生会话恢复继续使用各自现有读取和身份契约。Rust 测试随退出的 print 合同退役，跨 Adapter 的通用保护继续由共享 owner 覆盖。[测试准入与退役](../../development/testing.md#rust-测试准入与退役门槛)

## 7. 验收

[Parity Matrix 与验收结果](agy-acp-implementation.md#实施矩阵)记录已经观察到的子能力和仍需验证的范围。现有 Antigravity smoke 入口使用显式 ROVAI_ANTIGRAVITY_BIN、隔离 Core 数据、Skill 和 MCP 目录，验证标准 Core 路径。

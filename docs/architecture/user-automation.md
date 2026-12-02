---
document_type: architecture
architecture: user-automation
authority: desktop-user-automation-component-boundaries
status: accepted
last_updated: 2026-11-10
---

# User Automation Architecture

本文说明普通用户终端自动化与 Runtime Diagnostic Trial 的长期组件边界。字段、命令、错误和 bundle 以
[User Automation v7](../contracts/user-automation-v7.md)为准；决定理由见
[v1.21 决策](../versions/v1.21/decisions.md)。

## 进程结构

```text
Rovai Desktop
├── Electron Main
│   ├── UserAutomationServer        当前用户私有 socket / credential
│   ├── closed operation dispatcher
│   └── Core client + Renderer navigation
└── rovai-core                      领域写入、Read Model、Delivery claim 与执行权威

rovai app ...                       每次命令一个短进程
    └── User Automation IPC ──────> Electron Main

Agent Runtime
    ├── rovai app ... ──────────> CLI detects Run markers and rejects
    └── rovai send/... ─────────> process-private Agent CLI IPC ──> Core Built-in Router
```

一个 binary 降低安装和命令认知成本；namespace 之后的调用身份和能力完全分离。Electron Main 是 User
Automation 的唯一 owner，因为它同时拥有 Desktop 生命周期、Renderer window/navigation 与 Core client。
Core 不监听第二个用户 socket，也不拥有 Trial 编排；独立 daemon 会制造第二个 App 生命周期和 credential
owner，因此 V1 不采用。

## 组件职责

| 组件 | 拥有 | 不拥有 |
| --- | --- | --- |
| `rovai app` CLI | 参数/文件读取、context discovery、IPC、Trial journal/编排、双 cursor wait、安全 bundle | 领域授权、Core credential、Runtime launch、AgentRun terminal 推断 |
| Electron Main server | endpoint 生命周期、用户 credential、closed dispatch、错误脱敏、Thread window navigation | 任意 Core invoke、Trial/Benchmark entity、Runtime output 替代公共消息 |
| Core | Thread/Message/Delivery/AgentRun mutation、claim、terminal、Evidence、公共消息、诊断安全投影 | CLI journal、Trial 生命周期、自动打开 Desktop |
| Renderer | 复用既有 Thread activation 呈现目标 Thread | endpoint、credential、路径、Core method 选择 |
| Runtime Adapter | 既有 Run 执行和 Evidence 生产 | Trial 资格、导出格式、User Automation transport |

## 调用与故障边界

Main dispatcher 将每个 public operation 映射到固定 Core method，不透传 method name。读写都经过既有 Core
service；Main 不直接访问 SQLite。成员创建与 Runtime 配置只映射到 `members.create`、
`members.runtime.set`、`members.runtime.clear` 三个既有 Domain Command；显式模型配置前可通过
`runtime.product.check` 与 `runtime.modelCatalog.open` 两个固定 Read Model 核对可用性和目录，不能透传 path、
环境或 provider secret。`camp send` 只发出一个带幂等 `commandId` 的
`userAutomation.thread.send`；Core 在一个 Domain Command transaction 中复用正式 Message publication 与目标
Delivery 创建，不提前创建 AgentRun，也不以 Composer 作为中间存储或读取、覆盖、消费 Renderer 当前输入。
可选的成员代发只改变公共消息作者：Core 验证指定发送者的当前成员资格，保留 User 审计 actor，
以 `automation` 来源发布且不绑定 source Run。它不转移受管执行权，不借用原生 Session 或 lease；
后续由既有 Delivery 批处理投递，精确字段与拒绝语义见当前合同。
Main 返回 Core 的消息 ID、sequence 与 Delivery IDs 作为持久受理回执，不把尚未创建的 Run 或预算
deadline 补成即时 launch 结果。预算缺失和 null 共用 Core 缺省路径，其他输入仍按对象校验。
当前合同无法解释的新状态必须失败并要求升级，不能以
convenience path 绕过。

IPC 断开不能证明 mutation 未发生。CLI 的 mutation command ID 在首次 Core 写之前进入 durable journal；失败
时返回已知 identity 并引导用户用 read command 复核。V1 不自动重试无法证明 outcome 的 mutation。read/watch
可从已确认 cursor 重连。

## 诊断而非评测

Hermes 未知执行维护通过两个封闭操作进入 Core，使用原 binding 的受管控制进程及官方精确 RPC。
Main 不启动 Runtime、不读取原生数据库；Core 保留失败任务、记录用户确认和原生回执，不创建业务 Run。
操作合同见 [Hermes 显式恢复](../contracts/user-automation-v6.md#hermes-显式恢复)。

Diagnostic Trial 只回答“这个已配置成员 Runtime 能否在当前产品路径上接受并完成这一个隔离任务，以及 Core
记录了什么”。它不拥有 case catalog、replica、judge、score、comparison、qualification 或 publication。
现有 Trial 尚未迁移到 Delivery-first：Main 在 status 声明回执种类，CLI 在任何 Trial 写入前明确拒绝，
不先发布任务再猜测 Run；已知 Run ID 的诊断、观察与导出保持原路径。
现有 Benchmark/Qualification 架构不能消费 Trial bundle 后将其自动提升为正式结果；需要正式评测时仍使用其
独立 admission、protocol 与 evidence chain。

Core 的安全诊断投影把 frozen facts、公开输出与派生摘要组合成 allowlist view。Main 和 CLI 不读取 raw Runtime
payload 后再做黑名单脱敏；这样新私有字段不会因调用方忘记删除而进入终端或 bundle。公共结果必须来自
ThreadMessage publication seam，Evidence 只说明观察事实，不替代消息、Task outcome 或 terminal authority。

Workspace inspection 只读取目录身份和轻量 Git metadata；Thread 创建重新执行目录准入，但不重复 inspection。
Run 起止 observation 同样不扫描 tracked/untracked 工作树，新 `dirty` 为 unavailable。历史 dirty boolean 只作为
既有诊断事实继续读取；Files Changed Card 仍完全来自 Runtime Evidence。

## Desktop 生命周期

Server 只随已运行 Desktop 存在，启动后写新 instance context，受控关闭先停止接收新 automation，再进入既有
Core drain。异常遗留 context 在下一次连接时按 PID/socket/instance 失败为 `app_not_running`，不会启动 App 或
连接其他用户实例。`camp open` 在 Core existence check 后复用现有 window/activation flow，不创建第二套
Renderer route state。

User Automation 是 Desktop 的可选控制面，不是 Desktop/Core 启动前提。endpoint bind、context publish 或
Server 初始化失败时，Main 清理本次半初始化资源、记录本机诊断并让 Desktop/Core 继续可用；此时 Automation
命令不可连接，但不得触发全局 `app.quit()`。受控关闭只停止已经成功启动的 Server。

Agent CLI 根据 `ROVAI_CLI_CONTEXT` 或 `ROVAI_RUN_TMP` 标记隐藏并拒绝 `app` namespace，在读取用户
connection context 与连接 IPC 前结束误调用。该约定覆盖正常继承环境的后代；同 UID 进程主动清除标记
或伪装普通终端不在保证范围内。用户与 Agent 的 endpoint、凭据和服务端授权仍分离。

Core 不配置 protected tree，启动 Runtime 时也不添加 `sandbox-exec` 包装；Managed Process 只拥有既有进程启动、
stdio 和回收语义，Runtime 原生权限保持由 Runtime 控制。本机私有文件 mode 不被描述成同 UID Agent
隔离。变更理由见 [V1.58-D05](../versions/v1.58/decisions.md#v1-58-d05)。

## 平台与演进

V1 的产品资格仅覆盖 macOS Unix Socket。Windows 必须在受保护 Named Pipe ACL、实例发现、安装 CLI 与真实
host acceptance 完成后独立准入，不能将 Unix 权限语义机械映射。未来添加 operation 时必须同时更新 closed
dispatcher、Contract、CLI help、错误/安全测试与版本影响记录；不得先加入 generic invoke 再依靠文档约束。

## 每日运行分析

`trace.export` 只调用 Core 的有界元数据查询。Host 按用户配置的范围将规则报告准备到既有 Automation 工作区，分析 Agent 不获得用户 IPC；组件与失败边界见[双轨执行评测](execution-evaluation.md)。

## 评测宿主

`eval.*` 调用 Main 的封闭 EvaluationHostService，不透传 Core method 或 shell。服务只管理用户注册的开发者 Runner、活动进程和本地 job 文件；评测 Case、评分与尝试历史仍由既有 Qualification/Gate 模块拥有。定时任务仍由 Core 创建普通 AutomationRun/Thread，Host 观察其权威身份并执行，Agent 读取该 Thread 的报告回执。此能力与 Diagnostic Trial 保持独立，不能把 Trial bundle 直接提升为 Gate 结果。

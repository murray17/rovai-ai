---
document_type: architecture
architecture: runtime-host-execution
authority: runtime-host-configuration-and-interactions
status: accepted
last_updated: 2026-12-12
---

# Runtime 宿主、权限与原生交互

本页说明程序、环境、权限与运行中输入由谁持有。平台准入、安装发现与模型目录见[Runtime 准入与产品目录](runtime-catalog-boundaries.md)。

[启动设置](#本机启动设置) · [默认权限](#队员最高权限默认) · [ACP Terminal](#acp-client-terminal-边界) · [Fast](#thread-队员-fast-边界) · [提问](#原生提问边界) · [命令与 Skill](#runtime-命令目录与原生-skill-发现) · [Probe 环境](#grokkimikiro-普通-probe-环境)

## 本机启动设置

Runtime Startup Settings 按程序保存绝对路径和通用环境变量。Core 加密保存通用及队员变量。授权 Owner 在 Desktop 或 Web 编辑器一次读取完整字符串，保存时校验 revision。成员资料、公开命令回执、工具、事件和诊断不得包含变量值。[Owner 环境读取与保存](../contracts/runtime-launch-and-verification-v69.md#owner-环境读取与保存)

配置缺失采用默认值。配置损坏只使对应 Runtime 失败，保留原记录、错误与 revision，供 Owner 显式替换并刷新。[配置读取与修复](../contracts/runtime-launch-and-verification-v74.md#本机配置的局部故障)

新 CLI 在创建进程时依次合并 Host、该 Runtime 的通用变量和队员覆盖，同名后者优先。队员可关闭通用变量继承，新成员默认开启，升级前已有独立非空配置的成员保留原选择。旧 Agents 环境仅供只读诊断。健康 Warm 进程及子进程保留启动环境，冷建或重建读取新配置。环境不写入 Run 或原生会话历史，旧快照损坏不阻断执行。程序身份由安装发现确定，队员 PATH 不改变选择。

健康检查和目录查询使用 Host 与通用环境。保存操作定向失效缓存和旧检查，运行中的 Host 延续至正常退役。进程复用范围仍受 Thread、队员、当前会话及各 Adapter 的 cwd 和权限约束。[启动、进程与凭据合同](../contracts/runtime-launch-and-verification-v69.md)

## 队员最高权限默认

显式选择 Runtime 时，Core 的 `memberRuntimeDefaults` 给新队员使用已验证的最高权限。descriptor 的 `recommendedValue` 是保守提示，已保存的权限不会因发现、升级或迁移扩权。权限 descriptor 对配置与准入有效，登录、模型、Session 和行为需要各自的证据。

| Runtime | 作用范围与例外 |
| --- | --- |
| Kiro | 新队员默认 Host 级 `trust_all_tools=on`，正式进程使用 `kiro-cli acp --agent rovai --trust-all-tools`。Probe 和旧 `CoreEnforcedV1 + read_only` 省略该参数。permission schema digest 变化使旧 Ready 失效，用户经漂移处理重新保存。 |
| Kimi | Session 级 `permission_mode=default/plan/auto/yolo`，新队员默认 `yolo`，旧 `CoreEnforcedV1 + read_only` 恢复强制 `plan`。复用 Host 时依据当前 Run 的冻结模式设置 Session。 |
| CodeBuddy | 显式模型经进程参数 `--model` 传入，参与 Host 兼容。原生默认不传该参数。Session/Turn 的 `thought_level` 按当前模型广告及旧响应规则解释。 |

历史受管附件 View 使用 contract 4。Scheduler 在同一 read admission 内完成完整验证、冻结 Context、决定 Runtime 访问、取得 Host 和交付输入。失败后先释放读锁，再在有界写准入内重建或降级并重试。未解决的 publication writer intent 让 Run 留队，单个已发布附件的完整性故障只省略该附件。[附件兼容](camp-published-attachment-view.md#历史兼容)、[权限默认矩阵](../contracts/runtime-launch-and-verification-v55.md)、[CodeBuddy 档位](../contracts/runtime-launch-and-verification-v74.md#codebuddy-原生档位)

## ACP Client Terminal 边界

Adapter 的 `disabled / local_bridged` 策略控制 ACP Client Terminal。只有 Kimi 启用后者，向 Runtime 声明 `terminal=true` 并挂载标准 Bridge。每个进程必须匹配活动 Run owner、epoch、Session 和 Prompt，继承已准入 Host 的 workspace、环境与平台进程树所有权。

省略 cwd 使用 execution root，显式 cwd 须为已存在的绝对目录。将 application、结构化 argv、cwd 和 env 一起交给 Managed Process，在最终环境中解析相对或裸命令。Windows 的 `.cmd/.bat` 走 CommandShim。Run 取消、detach、Host EOF/shutdown 与 Fleet reap 都回收相应 Terminal，输出、等待、停止和释放按单一终端身份关联。未清空的 Host 不进入 Warm；stdout/stderr 使用有界私有 buffer，wire、输出及错误不进入 Thread 消息或持久 Evidence。

Client FS 对当前 fenced Run 的 `fs/read_text_file`、`fs/write_text_file` 校验协议与参数，相对路径按 execution root 解析。文件与 Shell 权限归 Runtime sandbox/permission mode 和操作系统。Core 无第二层 cwd/文件路径 allowlist。全自动模式的迟到 permission request 仅回 native allow，交互式 Approval 也不控制 Client FS。[受管进程](../contracts/managed-runtime-process-v2.md)、[ACP 终端](../contracts/acp-client-terminal-v3.md)

## Thread 队员 Fast 边界

Thread Fast service 拥有可空的偏好、绑定代次与 Run 冻结。Claude/Codex 的活跃绑定直接显示开关，首次保存写入原事务。已知原生默认可用作初值，用户选项优先。无实际观察时保持未知，按钮不高亮，Host 不因此收到关闭覆盖。真实 Host 直接传递冻结参数，历史健康、目录、版本或账号资格均不构成保存或传递门槛。运行事实只归当前 Run 的 Evidence/Usage。[Camp Member Fast](../contracts/camp-member-fast-v3.md)

## 原生提问边界

问卷回答与执行审批分别路由。Pi 的 `confirm/select/input/editor` 通过 RPC 连接当前会话待处理区，权限与回答各自提交，请求仅在当前 Runtime 内存存活。[原生交互](../contracts/native-interactions-v1.md)

Codex App-Server 使用原生问卷开关，CLI 0.163.0 起同时覆盖同步与异步问卷。开关只影响 Host 复用，重建后按原 Thread ID 续接。Claude、Copilot、Qwen 在正式启动处关闭已验证的提问工具，Copilot 和 Qwen 的策略同样只影响 Host 兼容。Kimi/Qwen 的意外问卷先按当前 ACP 请求归属匹配并取消，再处理普通权限，已识别的损坏问卷也不会自动允许。Claude 拒绝意外问卷并按请求 ID 去重。

局部取消诊断保留，后继匹配的原生成功可无最终文字，空文字不发布消息，沿用原有补发去重。MiniMax 的 dismiss、Hermes 的 clarify 和 ZCode 的原生禁用由各 Adapter 规则限定。[启动与配置](../contracts/runtime-launch-and-verification-v98.md)、[原生终态](../contracts/runtime-launch-and-verification-v75.md#原生终态与文字发布)

## Runtime 命令目录与原生 Skill 发现

ACP `available_commands_update` 属于 Session 建立后的动态 Runtime catalog；它可以在 Idle Session 合法到达，
不得进入当前 Prompt output，也不能因“没有 Active Prompt”标记协议违规。Host 对已知 config/mode/session-info/
usage metadata 与 lifecycle extension 使用同一 SessionMetadata 路由，未知 Idle shape 继续 fail closed。

TRAE 的 `availableCommands[]` 可以同时包含内建 Slash Commands 和已加载 Skills。广告条目只证明 Runtime 声明了命令；原生文件发现、实际调用和 Rovai 输入中冻结的 Skill 链接各有独立来源。Rovai 读取 Harness 原生位置，平台和工具箱文件由 Core 受管根提供。旧项目投影只用于历史恢复和显式清理，见 [Skills 来源与投递](skills.md)。

## Grok、Kimi、Kiro 普通 Probe 环境

这三种 Runtime 的普通检查使用正式运行的原生 Home 选择，并保留未指定 override 的状态。Probe 不发送业务 Prompt，只隔离临时 cwd 并清理自有进程和资源，原生初始化仍可能联网、写入 Session 或修改原生状态。测试隔离 Home 由调用方提供。Grok BYOK 使用原生配置，Kimi 使用官方 Provider 配置，Kiro 通过临时 `.kiro/agents/rovai.json` 和 `--agent rovai` 追加 MCP。[普通 Probe 合同](../contracts/runtime-launch-and-verification-v49.md)、[Kimi 配置](../contracts/runtime-launch-and-verification-v56.md)

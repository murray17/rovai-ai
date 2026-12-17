---
document_type: architecture
authority: unified-rust-host
last_updated: 2026-12-17
---

# 统一 Rust Host

本文拥有已确认的 Host 目标结构。实施与平台资格见[当前版本](../versions/README.md)及
[Runtime 实测与准入](../research/README.md#runtime-实测与准入)，不能由目标结构推断完成。
现有准入、事务、Runtime 与关闭合同继续有效；新增 wire 合同随对应实现明确发布。
原生 Server 数据根、初始 CLI 兼容、初始化准入和停止适配由[Host Lifecycle v2](../contracts/host-lifecycle-v2.md)拥有；
当前受控网络入口由[Host Web v13](../contracts/host-web-v13.md)拥有；未变更的详细边界继续由其继承的 v2 章节定义。

当前已实现父进程匿名管道与进程内请求共用一个 Host/Core、共享生产 Thread 页面、客户端草稿、source 上传及
逐项准入的 Thread 写入。以下 UDS/Named Pipe 身份握手与完整公共 DTO 生成仍是后续目标，
按对应接口与目标主机证据分别验收。

## 组件和唯一权威

`rovai-host` 在进程内组装 `rovai-core` 应用运行层。Desktop 通过受保护本机 IPC 访问，独立 Server
直接运行相同 Host。`rovai-web` 使用 Axum 0.8、HTTP JSON 与 Fetch SSE，只接受已有应用服务句柄，
不创建数据库、第二份 Core 或调度器。`rovai-protocol` 拥有封闭公共 DTO，Rust Serde 为源生成 TS；
不能把任意内部 Core RPC 转为网络能力。React/TS/Vite WebUI 和 Desktop 共用业务页面、核心交互组件、
客户端接口和状态处理代码，不能仅共享 tokens 而独立演进另一套业务页面。启动、认证与系统集成分别适配；
草稿、缓存、订阅、连接代次和迟到响应仍按客户端隔离。当前实际 Web 已挂载从 Desktop 提取的业务壳层，管理页仍逐项接线；
Desktop 与 Web 共用页面的范围见[宽屏对照稿](../ui/host-web-parity.md)。

Host 独占 data-dir lease、SQLite 准入、执行、恢复与后台驱动。普通业务命令保留串行入口和已有独立通道；
HTTP 并发不改变领域调度，SSE 不占命令队列，取消与审批不等待长 Runtime 执行。
通知事实/偏好事件在既有 invalidate 帧携带 `notificationsChanged: true`；共享 Renderer 只对该标识
或 resync 刷新 Journal。会话标记还响应原生交互、导航刷新与 30 秒恢复轮询。它不是事实副本，细节见
[Notification Episode v14](../contracts/notification-episode-v14.md#读取与事件边界)。
业务事务提交成功后，正文定稿只向既有文本维护任务发出唤醒；命令及回执 replay 不同步读 Run、
保存正文 Blob 或更新正文 revision。运行期首次定稿及失败重试均由该后台任务拥有，沿用有界退避并发布
正文更新。正常退出另由[关闭监督器](planned-shutdown.md#6-deadline-与-runtime-reap)提供有界末次落盘机会。正文暂未完成不改变已提交命令或 Run 的结果；执行结束也不等待 Usage 刷盘，详见
[Usage v12](../contracts/runtime-usage-monitoring-v12.md)与[V1.72-D36](../versions/v1.72/decisions.md#v1-72-d36)。
Core 在当前数据根保存新对话的默认队伍和队长。Desktop 旧值只导入一次，原有的一键创建字段保留用于兼容。
两端通过共享偏好读取通用默认，项目覆盖、窗口、外观与导航展示偏好由各端保存。细节见 [Host Web v2](../contracts/host-web-v2.md#shared-creation-preferences)。
Desktop-only 窗口、原生交互与更新保留 Electron；基础 Server 不要求 Electron 或 Node。
Runtime 自身依赖单独声明。Automation 时钟迁 Host；日报、评测与渠道未迁移驱动初始保留可选 Desktop
适配，并在 Headless capabilities 明确关闭。Desktop 托管 Web 的渠道管理通过受认证的 Axum 渠道操作、封闭父管道回调复用当前 Electron Main
渠道服务；发布流程、登录 Session 与运行期凭据不迁入 Rust。回调先释放 Core 请求队列，再由 Desktop
服务调用同一 Core，避免循环等待。独立 Server 不提供渠道能力，也不加载额外渠道进程。实际 Main 归属见当前实施计划。

macOS/Linux 本机传输为 UDS，Windows 为受保护 Named Pipe，另有可信身份、实例与代次握手。
同一目录不能被两个 Host 抢占；不自动 attach、抢锁或双写。Desktop Web 默认关闭；关闭 Web 仅关闭
网络入口、连接并持久撤销全部 Session，保留长期登录 Token；Core 及任务继续。正常 Host 退出、重启与升级保留未过期 Session，
不等同于显式关闭 Web。Desktop 主动退出和 Server 受控停止复用现行
[Planned Shutdown](planned-shutdown.md)，客户端断开不取消已准入工作。

## 身份与控制面

服务端从验证过的本机身份、Remote Session 或 Agent Built-in 上下文确定能力；不信任客户端自报用户身份。
Web 长期登录 Token 可重复兑换默认 30 天的可撤销 opaque Bearer Session；剩余不超过 7 天且有效时，
客户端申请延期至续期成功起 30 天，不轮换 Bearer 或编辑身份。正常访问、续期和重启不更换长期 Token。
Host 在准入的 Core data-dir 内持久保存私有认证文档，浏览器 IndexedDB 保存普通 Session；
标签页的编辑证明、草稿与原命令另归 sessionStorage，启动先认证再恢复。不使用认证 Cookie、双 Token 或 OAuth。
仅固定控制台 origin 的封闭 API 使用显式 Authorization；登录和认证 Fetch 拒绝重定向，SSE、图片仍走认证 Fetch。
上传固定端点使用带 Bearer 的 XHR 提供进度与取消；独立下载经已认证申请取得短期、精确来源的下载专用凭证，
再交浏览器原生下载。该凭证路由属于明确的认证例外。不把管理令牌、Bearer 或编辑证明写 URL、预览链接或日志；浏览器长期存储只允许普通 Session 认证材料，
不保存长期登录 Token 或编辑证明；
扫码登录的一次性 fragment 票据按下述短期例外处理。

长期登录 Token 使用 256-bit 系统随机数，本机入口初始化、重复查看/复制或显式重置。
Desktop 与 Server 使用同一 `web-auth.json` 持久实现，原独立 `server-token` 仅作首次导入；Token 命令优先读取统一文档。
Windows 以已准入数据目录的操作系统权限为信任基础，凭据文件接受正常继承 ACL，不承诺独立受保护的精确权限模板。
平台适配器只为该文件提供保留路径/身份检查的读取与原子保存，额外 DACL 加固尽力完成；其他私有存储规则不变。
具体读写与失败语义见 [Host Web v4](../contracts/host-web-v4.md#windows-web-凭据可用性)。
Host 保存 Bearer 的带类型摘要、编辑 ID、绝对到期时间和最近认证时间，认证使用恒定时间比较。
Session 上限保持 32；容量满时回收最久未使用且没有在途请求或 SSE 的记录，保护在线标签页与派生请求的父 Session。
回收与新建原子持久化，具体准入与失败边界由 [Host Web v2](../contracts/host-web-v2.md#bounded-session-admission) 拥有。
续期、撤销、重置和显式关闭在同一锁下先原子落盘再发布；损坏或写入失败不会静默重置。凭据不进入状态、日志或公开网络投影。
过期、撤销、轮换和关闭 Web 撤销已有订阅。登录限流，Host/Origin 封闭校验，请求/上传/并发/订阅有界；
实际网络接口自动展示并按同一 authority/origin 校验；外部代理 origin 可以显式补充。默认 loopback；LAN 明文必须显式开启并说明风险，不可信网络用
HTTPS/VPN。普通地址分享不含凭据；显式扫码登录允许 URL fragment 携带 Host 签发的两分钟一次性票据，
禁止长期管理令牌和已有 Session。前端立即清除 fragment，再 POST 兑换普通 Session；票据摘要、期限、
原子消费及重新生成／轮换／关闭失效由现有 Rust 会话管理统一负责，编辑归属继续由 Core 验证。
既有执行台身份仍只读。不自建账号／设备管理、域名、证书、Relay 或预览代理。

Host 使用单 Owner 的可信自托管模型。经认证的远程 Owner 和 Desktop 具有相同的业务能力目标，各页面按其实际接线开放。威胁边界不包括多个互不信任的租户或任意恶意同 UID 进程；旧同 UID 隔离资格仍记录为未通过。Runtime 的原生权限、审批、生命周期与回收仍由各自合同约束。[旧隔离验证的范围](../contracts/host-web-v1.md) · [Managed Runtime Process v2](../contracts/managed-runtime-process-v2.md) · [User Automation 的同 UID 边界](../contracts/user-automation-v5.md)

网络认证、凭据不自动附带到其他端口、跨站与主动内容保护、既有文件校验和基本限额仍由实现负责。
新增限制须说明保护对象与必要性，不扩为用户配置的安全平台。地址发现排除 198.18.0.0/15，
不展示、推荐、复制或生成二维码；网络层不主动封禁该网段。用户选择展示地址不改变权限、令牌、监听或 Host 状态。

## 草稿与用户文件

每个客户端编辑身份有后端验证的归属，作用域含 Host/Owner/client/Thread，私聊再含 Conversation。
Public Composer 内容由 [Draft v16](../contracts/camp-composer-draft-v16.md) 的客户端存储拥有，
不恢复 Core Draft revision 或消费；私聊保留自己的 revision、原子消费与队列规则。
客户端提交 ID 不是授权；命令幂等与 Core FIFO 不变，不做跨端同步、实时合并或多人共编。
可续期认证 Session 与标签页编辑身份分离；同页面同 Owner 重登保留编辑、原命令及 Core 验证的恢复证明。
Web 断线在公共传输层阻止新业务请求，页面级遮罩保留挂载状态；显式恢复复用原提交，
自动重连只查询回执，见 [Host Web v4](../contracts/host-web-v4.md#web-断线恢复)。
Web 公共草稿保存在标签页的 `sessionStorage`，读写、查找、清除和回执恢复都按 Host、Owner、编辑客户端与 Thread 隔离。旧版共享草稿在页面加载时[自动迁入当前标签页](../ui/host-web-connection-recovery.md#标签页草稿)。
普通刷新沿用原编辑身份，浏览器标签页占用记录仅存随机文档标识；复制标签页由已认证 Host 分配独立编辑身份和 Session，不复制草稿或原命令。浏览器重开只有认证材料时同样新建编辑身份，不借用其他标签页草稿；细节见[Draft v13](../contracts/camp-composer-draft-v13.md)。

浏览器先传 `intent`，再传 `file`。Host 按已验证的编辑身份调用内部 `host.upload.prepare`。
Core 校验会话，按需准备 [Thread 文件目录](camp-published-attachment-view.md#默认输出与-runtime)，每次返回新目标的绝对路径。
会话不存在或正在删除时返回 `{"path":null}`，Host 以 409 `draft_changed` 结算本次请求，保留早先未知的绑定状态。
普通文件由 Host 在检查过的 Thread 目录内独占创建 UUID 子目录，流式写入安全文件名，校验后交由 Core 绑定。
Public Composer 以成功上传回执授权恢复、预览与位置查询，adapter 补齐共享附件视图；
恢复重验当前文件，不能用浏览器保存的路径或退役 Core Draft 作为归属，见
[Host Web v4](../contracts/host-web-v4.md#public-composer-上传恢复)。
失败或确认未绑定的副本由 Host 复核父路径后清理，只删除自己创建的文件和空子目录。绑定结果未知时保留文件并按原命令核对回执。
普通上传在发送失败、退出或移除引用后仍保留，永久删除会话时清理。旧临时文件按原路径读取，仍可能被 OS 清理。
消息发布及私聊 Draft/Pending 交接由 Core 原事务管理。详见 [Host Web v13](../contracts/host-web-v13.md#失败与回执)。
Agent Managed 与 legacy 机制不变，不建对象存储、附件目录库或用户 Managed 资产。

Web 公屏长粘贴共用上述准备入口，直接写入 Thread 目录的 UUID `.txt`。
Core 原 SQLite 持久保存生成归属与单向发送保护，附件操作锁协调保护与异步 unlink；浏览器先保存草稿再请求清理。
删除走现有独立请求路径，文件系统等待不占数据库锁或普通请求队列；空附件发送不取附件操作锁。
只有长粘贴具有这项删除资格，见 [Composer Draft v28](../contracts/camp-composer-draft-v28.md)。

资源读取按精确身份、owner locator 与作用域授权；路径规范化、符号链接和读取时变化不能逃逸授权。
远程 Owner 直接选择 Host 有权访问的工作目录，不需要本机预授权名单；Core 继续拥有原有项目和文件校验。
候选建立时完整分析一次并保存 SHA-256、UTF-8 与块行号；同候选的分页和定位只读取所需范围，
读取前后校验大小与原始精度修改时间，不重新计算全文摘要，失败不自动重分析或重试。
这两个接口接受等大小、等修改时间改写可能无法识别的取舍；其他正文与父 generation 读取继续完整摘要校验。
图片使用认证的有界预览响应；上传按块写入和计算摘要，单文件 30 MiB，预览保留独立 20 MiB 预算。
下载以独立票据、并发额度、有界通道和背压在 Host 队外运行，默认不设文件大小上限，可独立配置。
申请时验证来源，GET 校验票据与 Session、无跟随链接地打开当前文件，随后直接流式发送。
不保留活动流授权轮询、业务事件订阅、暂停检查、下载正文摘要或尾块校验；下载不绑定旧预览版本。
Session 撤销阻止新准入，来源失效阻止新申请；已签发能力在短期限内仍可准入，已准入响应不作实时业务撤销。
同编辑身份重登可重新授权保留的预览，下载凭证仍绑定新 Session。
阻塞文件操作保留其并发许可至实际结束，完成票据在缓存压力下优先回收。中断只记录非凭证操作标识和封闭错误字段。
预览失败不阻止来源下载，文件内容沿用 source reference 与 legacy 的既有生命周期。草稿缩略图仅在 Host 确认绑定、可用性及摘要一致后
复用当前客户端的有界 File 缓存；刷新、内容变化或缓存淘汰恢复 Host 读取。空句柄不启动文件更新轮询。
静态服务只挂应用构建产物。长期缓存只准入构建清单中带内容哈希且字节校验相符的文件，入口及私有响应仍不缓存。
具体字段和边界见 [Host Web v13](../contracts/host-web-v13.md) 及其继承的[公屏消息图片预览](../contracts/host-web-v11.md#公屏消息图片预览)规则。
HTML/HTM 附件复用共享交互查看器，由认证 POST 读取后交给同来源静态预览壳。Desktop 托管 Web 和独立
Server Web 共用该 Rust 路径；响应 CSP 与 iframe 均采用
`sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"`，仅预览响应允许 HTTP(S)
表单提交，工作台与 API 的策略保持不变，不增加顶层导航权限。
可信 HTML 与工作台共用来源，可访问同来源主页面及登录材料。附件没有独享的存储。
localStorage/sessionStorage 由访问设备的浏览器原生管理，遵循来源及标签页作用域，不写 Server 数据根、不修改
原 HTML，也不模拟或检测 Storage。消息通道使用实际来源，继续匹配发送窗口、预览 ID、generation、challenge
和 document。Web 沿用既有句柄的来源目录内资源能力及 HTTP(S) 依赖；源码模式保留原稿。
预览壳与资源路径的读取边界见 [File Preview](../contracts/file-preview-v28.md)。
Desktop 原生不同源预览不变，SVG 独立文件仍以文本或下载处理。精确边界见 [Host Web v2](../contracts/host-web-v2.md)。

## 命令、事件与兼容性

领域命令按 commandId 核对持久回执。同类型、Actor、Thread 与来源 Run 的重试复用首次结果；跨归属复用拒绝，私有编辑命令另核对客户端身份。规则由[命令结果合同](../contracts/domain-command-result-v2.md)拥有。断网后按原 ID 核对，
不以新 ID 自动重发，不承诺外部工具 exactly-once。两端审批只产生一个有效结果，验证精确 Run、审批与原生选项。
SSE 只输出授权投影，快照与水位连续，过期/缺口重取快照；有心跳、有界队列与慢客户端限制。
缓存和迟到响应以 Host/连接代次隔离，协议不兼容阻止危险写入，敏感响应不缓存。

Runtime Catalog、平台矩阵与 Adapter 唯一维护。Server 目标为 macOS arm64/x64、Windows x64、Linux x64，
实际原生、Desktop 与系统服务分别验收。Linux Server 的 GNU x86_64 发布包以 glibc 2.35 为兼容基线，
在 Ubuntu 22.04 构建；包内所有 ELF 的导入 GLIBC 符号需求不得高于该版本。Ubuntu 22.04、Debian 12、
Ubuntu 24.04 必须安装和运行同一份归档，记录其 source SHA、manifest 摘要与各自 OS/内核。
Server OS（Gate A）与 Runtime（Gate B）分别保存资格：前者证明安装、Web、持久化、互斥和受控停止；
后者由每个 Adapter 的实际认证、执行、权限、内置工具和恢复证据拥有。OS 通过不得自动开放其他 Runtime。
Linux 上的发现、检查与执行只接受 [Core 平台准入矩阵](../../crates/rovai-core/src/agent_runtime_adapter.rs)中明确开放的 Adapter。Preview、普通开放与携带目标机证据的资格分开记录，新增 Adapter 不自动纳入；实际覆盖范围见 [Runtime 实测与准入](../research/README.md#runtime-实测与准入)。
后续发行版属于兼容目标，实际支持范围随验收证据推进；不承诺 Debian 11、Alpine/musl 或 Linux ARM64。
这里的 Linux 目标限于 x86_64 原生 Server，安装器按当前账号安装程序。
同版 Host/Web 配对发布，数据库升级与回退遵守 authority 准入，不能用旧程序打开新 schema。
Mobile 复用同一 Web。布局断点为宽屏 >=1040px，紧凑 768–1039px，手机 <768px；不引入离线执行队列或原生移动 App。

## 原生 Server 数据与分发

独立入口名为 `rovai-server`，仍运行同一 Rust Host/Core/Axum。统一实现不要求两份安装共用磁盘上的同一
可执行文件，更不允许两个进程同时管理同一数据。Desktop 继续使用 Electron 应用数据及既有 `.rovai`
关联资源布局；开启 Desktop Web 仅开启当前 Host 的网络入口，不选择独立 Server 数据。

独立 Server 默认使用当前账号 `~/.rovai-server`，可选一个 `--data-dir` 覆盖整个自有数据根。共享 Rust
路径层推导 SQLite、MCP、Skills、实例 Runtime 文件与日志的位置，存储和业务实现保持唯一。
历史 Runtime 视图使用根内 `instances/<instance-key>/runtime-files`。粘贴和渠道附件使用 `attachments/<threadId>/`。Desktop 历史视图根沿用原平台规则。
路径校验只增加精确的 Server 布局，不放开任意目录或取消既有身份与唯一 owner 检查。
发现旧预览数据时提示对应兼容入口；Server 初始化不创建替代旧实例的空数据库，也不导入 Desktop 数据。
Runtime root 按使用准备，不能再把旧 root marker 当作唯一的既有实例证据。Server 读取到 Core 准入后才会持久化的
Web 认证文档时，必须要求已有数据库；主库丢失明确拒绝，不用空库替换，也不引入另一套初始化记录。
项目与 source 附件、第三方 Agent CLI 安装/认证/会话不被搬进 Server 根，附件语义不变。

正式原生分发目标为 GitHub Releases 预编译包，包含匹配 Host、协议与共享 WebUI。用户无需 clone、Rust
编译器或前端构建；Host 本体不依赖 Electron、Node、npm 或 Bun，Agent CLI 依赖另行处理。
安装器管理当前账号的程序和外置资源，macOS/Linux 命令入口目标为 `~/.local/bin/rovai-server`，配置
常见 Shell PATH 时保持幂等。不自动接管实例，不建立系统常驻服务。不购买域名或建设下载服务器。
命令、安装地址与平台支持在实际发布和验收前必须标为目标或开发预览。

Desktop 从安装包明确路径启动自己的 Host，随整个 Desktop 安装更新；独立 Server 按自身安装更新。
两份安装可以版本不同，但每份内部 Host/协议/WebUI 匹配。安装器与 Rust 更新入口采用同一资产与
校验规则，校验后替换程序及 UI，不重置数据。WebUI 更新当前连接的 Host；Desktop-managed Host 引导
使用 Desktop 更新。主动检查、下载、确认重启，受控停止遵守现有任务关闭语义。

Server 的发布、安装和更新均以原生归档为单位。Host 的数据目录、独占租约和更新状态分别归当前实例。


独立 Server 的更新状态、下载验证与重启交接由 Rust Host 的 Server updater 拥有，Web 只提供已认证的封闭动作。
Desktop 托管页只读展示版本说明，不提供 Electron updater 代理。Server Web/Mobile 与 Desktop 复用同一更新页面及状态，
下载资产按各自发布通道区分；字段、停机与失败边界见 [Host Web v2](../contracts/host-web-v2.md#login-presentation-and-server-updates)。
Server 成功检查后按版本坐标归属发布信息：等于运行版本的日志进入 `currentRelease`，严格高于运行版本的
候选进入 `availableRelease`，更旧版本不成为候选；失败检查保留已知的新版本。Web 适配器也按版本身份
归一化旧 Server 的快照，日志页签只选择阅读内容，不决定下载或官方发布页链接的目标。

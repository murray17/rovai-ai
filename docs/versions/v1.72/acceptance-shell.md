---
document_type: implementation-record
version: v1.72
authority: implementation-evidence
---

# v1.72 界面、导航与平台验收记录

各节中的协议版本、结果与限制均对应当次构建。本版范围及其他主题见[实施与验收](implementation-plan.md)。

| 专项 | 证据 |
| --- | --- |
| 导航与操作 | [侧栏与文件夹](sidebar-folder-icons-proposal.md)、[提交反馈](busy-buttons-proposal.md)、[读取失败](ui-upgrade-read-failures-proposal.md)、[提示精简](ui-upgrade-hints-proposal.md)、[下拉控件](ui-upgrade-dropdowns-proposal.md) |
| 桌面 | [主题](theme-palettes-implementation.md)、[退出提醒](interruption-attention-validation.md)、[ZIP 增量更新](macos-zip-differential-update-proposal.md)、[下载后继续检查](#下载更新后继续检查新版本)、[macOS 小图标](electron-builder-icon-proposal.md) |

## 下载更新后继续检查新版本

2026-12-27 在 macOS 上基于 `fe0680878` 验证[第 2 版提案](update-recheck-proposal.md)和
[App Update v9](../../contracts/app-update-v9.md)。仅调整桌面端。自动检查期间可以安装已下载版本，
手动检查显示检查进度。检查失败保留安装入口，官方换成别的可用版本时只提供新候选的下载。

| 本地检查 | 结果 |
| --- | --- |
| `pnpm typecheck`、`pnpm build:desktop` | 类型检查和桌面构建通过。 |
| `pnpm exec vitest run` | 294 个文件通过，3658 项通过，2 项 Windows 专用的附件路径测试在 macOS 上跳过。 |
| 更新与设置页定向 Vitest | Main 43 项、设置页 32 项、Web 的 Server 更新测试 3 项通过。新增的 18 个场景并入 `app-updates.test.ts`，覆盖同版、换版、撤回、断网、无效发布、检查合并、重试间隔、检查时间和安装时晚到的结果。 |
| `pnpm test:settings-workspace`、`pnpm test:release-notes-ui` | 隔离 Electron 各 1 项通过，均未跳过。 |
| `pnpm docs:check` | 通过。 |

另在隔离 Electron 中用测试快照挂载真实 `AboutUpdatesSettingsView`，核对日间、夜间与中英文。
同版、断网、换版三种状态各检查 1040×700、1440×920、2560×1440、360×760 和 1040×700 下的 200% 缩放，
共 60 组通过。与日夜对比图核对了按钮位置和检查结果文案。窄屏无横向溢出，断网时仍能点“安装并重启”，
换版后主操作变为“下载更新”。此处只验证界面和回调，未调用真实安装器。

### 发布前待验收

签名包跨版本升级和合盖过夜均未实测。模拟计时器能验证检查到期后的重试，无法证明系统唤醒时的实际调度。
发布前在 macOS arm64、macOS x64 和 Windows x64 上分别验证以下步骤。

1. 运行已包含这次改动的签名版 N，下载 N+1 后不安装，保持应用运行并合盖过夜，跨过下一次自动检查时间。
2. 唤醒前发布 N+2。分别检查联网唤醒和网络延迟恢复时的表现。若首次检查失败，确认 N+1 仍可安装且约 1 分钟后重试。
3. 确认自动检查发现 N+2 后提醒用户，N+1 安装入口消失。手动下载并安装 N+2，重启后核对实际版本。

## 设置、记忆与启动恢复（2026-12-08）

实施基线为 `aaffdc8f5`。macOS 隔离 Electron 夹具在五套配色下核对了新对话默认队员的初始、编辑与保存状态、
未使用智能体的摘要文案，以及启动恢复页的 20px 品牌标记。夜间恢复页另验 200% 缩放。
`pnpm test:memory-workspace-ui` 通过，覆盖五套配色下的 28px 记忆空态描边图标、相同时间时的禁用保存状态和冲突提示。

类型检查、Vitest、Desktop/Web 构建和文档检查通过。完整 `pnpm test:settings-workspace` 在远程访问夹具缺少 `onChanged` 处失败，
完整 `pnpm test:startup-presentation` 在折叠侧栏断言处失败。`pnpm test` 的产品合同指纹断言仍预期 Schema 191，
实际为 192。三处失败均在未修改的基线上复现，本次使用独立夹具完成受影响场景的验收。

## 跨页面一致性第二部分（2026-12-08）

实施基线为 `e6020d649`。macOS arm64 隔离打包版在 Porcelain Day 和 Steel Night 各检查 11 个设置分区与智能体启动设置。普通分区测标题左沿，启动设置测图标所在的标题组左沿，内层表单最宽 800px。[R1 提案](ui-consistency-proposal.md) · [设置和新建入口决定](decisions.md#v1-72-d114)

| 视口 | 统一左沿 | 实际栏宽 | 团队、MCP 首屏标题 y |
| --- | ---: | ---: | ---: |
| 1040×700 | 295px | 709px | 165px |
| 1440×920 | 359.5px | 980px | 191.39px |
| 2560×1440 | 919.5px | 980px | 231px |

72 个设置画面的页面、面板和内容列均无横向溢出。外观页窄窗显示三列主题，宽窗显示六列，1440×920 下与交互稿现状对照一致。智能体、渠道、诊断和运行监控在 980px 栏内实测可用。运行监控切到过去 7 天后仍以单行 13px 常规字重显示「暂无运行数据」。

使命页头、移动端空看板和记忆的创建入口在两套主题下使用浅色调。开始使命、修订记忆以及创建弹窗的提交按钮使用实心主操作色。移动端空看板与「开始使命」用现有使命板夹具截图。

`pnpm typecheck`、15 个相关 Vitest 文件（109 项）、`pnpm package:mac`、`pnpm docs:check` 通过。使命看板和移动端执行入口两个现有夹具用例通过。共享工作区读取失败用例在中文定时任务分段控件处超时，原始基线复现同一结果。

## 会话与细节第三部分（2026-12-08）

实施基线为 `307b2dcae`。[连续消息与作者](../../ui/components/conversation-messages.md#连续消息与作者) · [决定 D116](decisions.md#v1-72-d116)

- 隔离 Chrome 的生产组件夹具覆盖五套配色。短会话与超过 100 行的会话在无回执时组内间距均为 8px。
  深浅主题下检查悬停工具条、排队回执、编辑时的底部操作行及取消后恢复。窄窗口和粗指针保留底部操作行。
- 在同一夹具中改变实际内容高度，317–319px 可从分段重新入组，320px 保留下一条身份。
  带正文的长附件会断组，纯附件按自身高度分组，图片加载中保留下一条身份。
- 队员名册和 @ 菜单显示虚线占位图标。顶栏回归测试覆盖零计数的可见文字和执行入口的可访问名称，以及非零队员计数。
- macOS arm64 打包版使用独立数据。深浅主题下，第 2、3 步在 1040×700 的标题与内容左缘同为 22px，
  在 1440×920 同为 180px。首次引导的选择、重启续办、开始对话和草稿恢复也通过。

`pnpm typecheck`、166 个 Renderer Vitest 文件（2018 项）、`pnpm test:message-quotes`、
`pnpm test:message-anchors`、`pnpm package:mac` 和 `pnpm docs:check` 通过。
`pnpm test:message-export-ui` 中完整会话和移动端导出通过。桌面多选导出的选文引用浮条收起检查超时，
在原始基线上复现同一超时。

附件操作行修复的基线为 `2c29c03d8`。隔离 Chrome 使用组首带文件与带已解码图片的一对一会话。
1440×920 悬停和 1040×700 键盘聚焦时，操作行均在正文下方，高 28px，与正文右缘对齐。
组内后续消息仍省去重复身份。纯正文组首的工具条距气泡左缘 6px，底部操作行折叠。
`pnpm test:attachment-download-ui`、类型检查、2,018 项 Renderer Vitest 和文档检查通过。

## macOS 应用内 ZIP 增量更新（2026-11-23）

Apple Silicon 与 Intel 的正式构建分别提供 ZIP 分块索引。网络试验验证了历史版本间的分段下载、拼合校验与完整 ZIP 回退，源码由 [PR #1151](https://github.com/murray17/rovai-ai/pull/1151) 合入。兼容夹具替代了原生安装交接，签名安装及重启仍须按[发布验收](../../development/packaging.md#主动检查更新发布集合)单独核对。[逐次网络实测](evidence/macos-zip-differential-update-2026-11-23.json) · [验收边界](macos-zip-differential-update-proposal.md)

## 侧栏项目目录排序

普通区和置顶区分别支持拖动、项目菜单和键盘排序。路径键、偏好升级与保存语义见[导航偏好合同](../../contracts/navigation-read-v1.md#client-directory-preferences)，交互见[侧栏规范](../../ui/components/app-shell-navigation.md)。
验收覆盖同名与最长可登记路径、置顶目录的基础位置、旧版目录混排、重启恢复和保存失败回退。桌面验证同帧松手只接受已显示的落点，并验证另一窗口重排目录或标记其他会话时，打开会话仍按本条提醒的最新状态清除未读点。
桌面输入与失败回退分别由 `pnpm test:navigation-shell`、`pnpm test:startup-presentation` 覆盖。手机回归在
`pnpm test:host-web-mobile` 中通过真实 Host 和独立 Chrome 触摸视口验证图标拖动、名称滑动与长按、刷新恢复。

## 侧栏补显当前会话

2026-11-22 的实施基线为 `e2ed0391e`。Desktop 与 Web 共用普通 Thread 行，分组窗口之外的当前行补显在分页按钮之前。
目录顺序、会话和侧栏行就绪后定位一次。完整刷新和当前分组刷新沿用已有按 ID 读取与水位检查。
决定与界面行为见 [V1.72-D92](decisions.md#v1-72-d92)。

- 隔离 macOS 开发版用真实 Core 创建普通会话。在设置页取消归档后点「查看」，原第 9 条在第 6 行选中。
  「查看更多」与「收起」往返第 9、6 行。通过 Core 发布一条无执行请求的消息后，会话升至第 1 行，原节点保留键盘焦点。
- Electron 启动夹具恢复到 16 个登记项目之后的第 9 条。保存的项目顺序到达后整行可见。
  手动滚回顶部后，完整刷新能更新标题并保留滚动位置，按 ID 返回空结果时撤下补显。
- R4 从 #1138 合入点 `79ff16fe7` 实施。Electron 夹具挂起正式读取，验证窗口内、窗口外会话在缓存预览时立即选中。
  预览期间的滚动和折叠在正式数据到达后保留。团队页保留第 6 行并接受改名和撤行，只有团队入口标为当前页。
- Web 夹具覆盖离开与后退、分页恰好显示所有会话、单独置顶后保持原分组折叠、等待按 ID 读取时的手动滚动和异地归档。
  390×844 抽屉首次打开时目标行完整可见，第二次打开恢复手动停留的 240px。
- 类型检查、Desktop/Web 构建、默认测试、桌面导航与启动夹具以及通用文档门禁通过。
- 侧栏选中底色的 Electron 回归覆盖实际会话行、折叠后的所属项目、独立置顶行和高对比度轮廓；另选新对话的目标项目时保留阅读位置。

## 操作反馈

R2 以 PR #1133 合入点为基线实施。界面规则见[操作反馈](../../ui/components/operation-feedback.md)。

- P0 已接入统一失败文案、会话布局和后台读取反馈。停止、打开会话、更换默认队长与审批使用新反馈路径。
  `pnpm test:thread-fork` 验证五套配色下错误条与输入框、停止只补发一次、会话超时后键盘重试、
  语言提示独立保留和队长候选离队。`pnpm test:startup-presentation` 用受控时钟验证 1、3、10 秒退避、
  提示去重和原页恢复。`pnpm test:approval-dock` 覆盖审批终态确认及焦点，`pnpm test:desktop-bridge`
  验证跨 IPC 的结构化失败，`pnpm test:host-web-recovery` 验证原提交恢复。侧栏与设置夹具通过。
- P0 Web 评审修复在首次会话设置连续读取失败时提供正文区重试，复用已经打开的会话。
  在途的快照重试合并更新通知并补读一次。分叉和启动夹具分别用键盘操作和受控时钟复现两处故障。
- P0 复审修正错误条正文与标题的重复，并补全打开会话时启动、退出与连接不可用的目标名称。
  侧栏的重命名、删除及删除重试保留结构化拒绝原因。P1 的重命名输入校验提前交付，超长名称阻止提交，
  Core 拒绝在弹窗内反馈。会话分叉夹具覆盖未知队长拒绝、打开重试、80 个 Unicode scalar 的边界、弹窗拒绝与删除重试。
- P1 剩余范围为撤回、待发送消息、分叉、定时任务、归档与 Web 退出。
- P2 范围为团队、记忆、队员、任务、消息编辑与首次训练。源码检查已覆盖直接传入界面的
  `errorMessage` 与 `readErrorMessage` 调用。允许名单按完整表达式和出现次数精确匹配，随迁移收缩。

## 通用提示按钮与常驻反馈（2026-11-21）

按 2026-11-21 确认的交互在 `rovai/archive-toast-actions` 实施，基线为 `441cd3f14`。通用提示采用实心主操作、
色块次操作和危险色块，按下不位移。新版本卡片保留「查看更新内容」「下载更新」和右上角的关闭按钮。
语言偏好读取失败与 Web 连接反馈复用顶部提示层。提示层在启动、引导和工作区切换时移动同一个 Portal 容器，
在 Web 登录页避开隐藏的工作区。界面规则见[通用操作提示](../../ui/components/app-shell-navigation.md#通用操作提示)。

会话分叉夹具在五套配色与中英文中验证按钮色、尺寸、按下位置、键盘操作、计时和提示栈。
两类常驻提示在 5.5 秒后仍存在，移除提示层、暂时没有可见 App Shell 或替换宿主后仍保留原节点。
绯夜危险操作的文字对比实测为静止 4.56:1，悬停和键盘焦点 4.85:1，按下 4.73:1。
用浏览器实算五套配色中的文字对比。Chromium 明暗强制色模拟验证 1px 系统边框，
命中测试验证 26px 高的按钮外观保有至少 28×28px 的点击区域。

隔离 macOS 开发版使用 `pnpm dev` 对照五套配色的截图。同一条语言偏好提示保持可见，随引导页、
启动页和主界面切换宿主。真实配置读取失败时重读显示加载态，恢复有效配置后提示消失。
会话分叉夹具用生产语言提示重放失败和成功，验证读取期间和再次失败时保留同一个键盘焦点，
忙碌期间按键或点击均不再发起请求。语言提示保留 polite status。
归档、删除失败和新版本卡片以生产组件与受控数据验收，更新卡片的 ✕ 执行原有稍后处理。
真实隔离 Host 与 390px Chrome 覆盖上传未得到确认、刷新后原文件缺失的恢复路径。
生产 Web 入口自动化验证恢复成功提示为中性 polite status，退出失败为独立的 danger alert。
提示距 App 顶部 58px，随模拟移动视口偏移移动，两条提示在 5.5 秒后仍可各自关闭。

`pnpm typecheck`、`pnpm build:web`、定向 Vitest（`AppUpdatePresentation.test.ts` 与
`interface-language-catalog.test.ts`）、`pnpm test:thread-fork`、`pnpm test:mission-board`、
`pnpm test:host-web-recovery`、`pnpm test:host-web-recovery-live`、
`pnpm docs:test`、`pnpm docs:check` 及带本次基线的 `pnpm docs:check:ci` 通过。
`pnpm test:host-web-parity` 在此分支和原始主线 `441cd3f14` 均因等待已移除的
`.camp-execution-tooltip` 超时，该执行入口提示由 `ec29d5e41` 移除。
此前 macOS 桌面集成的七组基线失败记录见[通用提示跨页面对齐](#通用提示跨页面对齐2026-11-21)。

## 通用提示跨页面对齐（2026-11-21）

归档当前会话并回到新对话页时，「已归档」与会话内的提示对齐。统一位置遵循
[通用操作提示](../../ui/components/app-shell-navigation.md#通用操作提示)，会话分叉夹具断言距 App 顶部 58px、堆叠间距 8px。

隔离 macOS arm64 打包版在 Porcelain Day 和 Steel Night 均测得会话、新对话、设置、使命板的提示距 App 顶部 58px。
会话顶栏高 38px，间距 20px，普通顶行高 50px，间距 8px。原生鼠标点击验证了撤销归档、
查看归档列表、打开恢复的会话和关闭提示。

`pnpm typecheck` 和 `pnpm test:thread-fork` 通过。macOS 桌面集成的 28 组命令均已执行，21 组通过。
以下 7 组的失败用例均在同一台 Mac 的原始主线基线 `6e2dff9b0` 复现。

- `pnpm test:composer-input`（长文本附件布局检查的测量目标从 DOM 卸载）
- `pnpm test:navigation-shell`
- `pnpm test:camp-fast-layout`
- `pnpm test:camp-open-projection`
- `pnpm test:message-anchors`
- `pnpm test:message-export-ui`
- `pnpm test:member-runtime-apply`

## 通用提示与分叉反馈（2026-11-12）

- 基线为 `8bc31ecb3c3c10047e7b7bbc00697ac3895593ef`。
- AppToast：独立 Portal 共用 App 顶部浮层并纵向排列；透明文字动作、细线图标与独立 SVG 关闭点击区，
  保留普通／danger 色与 live region。未新建触发、后台通知队列或输入框／消息／附件旁错误行。
- 文件：`preview_error` 仅为 Renderer outcome，首次失败进入既有文件 Tab；保留其他可读内容、来源校验、
  scope／迟到响应保护、候选句柄释放与 Web 下载降级。底层错误码继续更新附件可用性，不重复发全局 Toast。
- 分叉：后续 User 指令移除 ready 阶段的完成／标题／Open／打开失败提示及专属标题查询；普通侧栏仍可访问已知副本。
  loading 延迟 200ms 出现、至少显示 600ms，计时不阻塞命令、busy 或导航；明确拒绝 3.2 秒后关闭，未知结果保持原请求重试。
- 已通过：`pnpm typecheck`；`TZ=UTC pnpm test`（276 文件，3281 Vitest passed／2 skipped；后续 Node 377 passed／2 skipped，
  Docs、Skills 与 Electron admission 随同通过）；`pnpm build:desktop`；`pnpm test:rust:pr`（workspace 484 passed／1 ignored）。
  本项没有新增或调整 Rust 测试。
- 独立 Electron 验收：`pnpm test:thread-fork` 与 `node --test scripts/lib/file-reference-navigation.test.mjs`。
  每个夹具使用独立 userData 与声明的 unused Skill Library，不启动 Core／Runtime，也不访问日常数据。
  覆盖 A→B／A→B→A 静默完成、打开／保存失败无完成提示、普通侧栏打开副本不重建、未知结果重试和刷新回执、
  拒绝自动关闭、快操作零 loading、可见 loading 满 600ms 且跳转已完成、StrictMode 浮层共用／清理、键盘动作、
  中英文 × 五套主题、三个桌面尺寸、200% 放大与长文字、触屏及 reduced motion。
- 文件夹具覆盖中英文失败页、无重复全局错误／内部授权详情、草稿和已有文件保留、阅读锚点、宽代码／表格与调整预览宽度。
  Files Changed 的“打开当前文件”同样消费 `preview_error`，回归验证失败页打开后旧标签隐藏及重新激活时均无第二条错误；
  修复前该隔离窗口回归准确失败，修复后通过，并保留原 Review 组件实例。
  `test:file-preview-layout` 在首次执行自动打开的前置场景超时；未修改的 `main@8c4839494` 同样复现该失败，
  此夹具未作为本次通过项，本次没有修改该场景或延长等待时间。
  顺带修正该夹具落后于当前已准入 SafeMarkdown 的 HTML 字面断言与表格滚动容器选择器；基线 `8bc31ecb3` 可复现旧断言失败，
  没有为此修改生产 Markdown 或渲染规则。原 AppToast 静态 SSR 语义断言迁入真实 Portal 浏览器验收。
- 文档：当前 App Shell、Thread、File Preview UI、File Preview v28 与 Thread Fork v1 同步，合同索引修正 v28 标签。
  最终执行 `pnpm docs:test`、`pnpm docs:check` 与 `DOCS_BASE_REF=8bc31ecb3c3c10047e7b7bbc00697ac3895593ef pnpm docs:check:ci`。

## 应用标识与快速对话空状态（2026-11-10）

- 从 `origin/main` / `96198639004d1531d0f7756024fe7ea02a64e0f6` 建立独立 worktree，
  分支 `rovai/brand-symbol-empty-actions`；无前置主线治理要求，不修改模型上下文、Core、协议或安装图标。
- `RovaiBrandMark` 统一八个组件的标识呈现，复用透明 SVG；星形和弧线均为 `#7897AE`，
  保持 App 图标几何、原组件尺寸及可访问名称。六张外观缩略图中的十二个内嵌图形同步更新。
- 无可用队员的两个操作共用规格，保留“前往队员”的灰底和“查看智能体”的次要文字样式。
  文案、去向、队员可用性判定、新对话与最近对话行为保持。
- 验证：`pnpm typecheck`、`TZ=UTC pnpm exec vitest run --maxWorkers=4`（3,251 通过、2 项既有跳过）、
  `pnpm build:desktop`、`pnpm docs:test`、`pnpm docs:check` 与指定真实基线的 `pnpm docs:check:ci` 通过。
  直接构建生产组件且不叠加原型图形或样式的浏览器验收通过 183 项，覆盖五套主题、四种窗口尺寸、九个界面、
  缩略图十二处图形、登录／公开执行页状态和手机隐藏规则；不以原型样式替代生产实现。
  公开执行页使用打包 SVG 的可信静态内联内容，保持禁止图像加载的原 CSP；未启动 App、Core 或 Runtime。

## 执行台自动打开偏好（2026-11-08）

独立 worktree 从 `origin/main` 的 `cab7f7788eddaad3308a9d5574de649ecb1ae6e5` 建立，
分支为 `rovai/execution-auto-open-preference`。通用偏好 schema 8 增加默认 false 的
`executionConsoleAutoOpen`，Desktop 私有文件和 Web 现有客户端存储分别保存；有效旧偏好升级时
保留语言、位置、默认队伍与地图等字段，损坏记录不覆盖。设置失败保留已保存值。

共享 ThreadWorkspace 只在偏好开启、非 Mobile 且当前 surface 允许时追踪发送后的精确执行导航，
同一准入也覆盖初始 snapshot、延迟 snapshot 和 Thread 重入。关闭偏好会消费待处理导航，后续开启不补跳；
不收起已打开面板，手动导航和现有执行 Tab 恢复继续保留。三项设置顺序和说明遵循
[通用设置 brief](../../ui/surfaces/settings-workspace.md#通用)，复用现有生产问号帮助组件。
通用设置在 Desktop、Web、Mobile 均展示同一开关、问号与保存反馈，不按视口或布局隐藏。
Mobile 允许正常开关和保存；执行入口仍始终手动，不受该值影响。设置 owner 切换生产 MobileLayout
上下文验证三项均展示、开关双向保存和布局切换后保留值；执行选择 owner 继续覆盖 Mobile 开启时不自动打开。
使命标题栏的右侧执行优先也消费同一偏好，避免其进入效果绕过 ThreadWorkspace 的准入。使命 owner 使用
含 running Run 的合成投影复现关闭开关仍打开执行的回归，再覆盖关闭／开启下的抽屉与完整会话、
关闭时手动打开和折叠保留，以及 Mobile 开启开关仍手动，共七个场景，修正后全部通过。
既有使命十三场景、App 185 项、类型与文档门禁通过；底部使命抽屉的既有手动规则保留。

隔离 Electron 执行选择 owner 已通过三种承载位置的关闭／开启、运行中进入、延迟 Run 发布、
关闭时保留选择、显式通知定位、等待期间关闭及 Mobile 强制手动场景；原有队员／总览记忆、文件保护、
关闭和回复详情 owner 仍通过。隔离设置 owner 已通过问号原文、说明不触发开关、保存失败与重挂载恢复，
并保留原有主题与缩放回归。测试只替换 transport，不启动 Core、真实 Runtime 或日常 App。
TypeScript、完整 Desktop 构建（含 Web 与只读执行页）、真实 preload 桥接和通用文档门禁已通过。
`TZ=UTC pnpm test`：Vitest 3,173 通过、2 既有跳过；Node 主套件 377 通过、2 平台跳过。
Honolulu 首轮的两项既有日期断言和一次文件监听超时均在 UTC 完整重跑中通过，未修改相关实现或测试。
`pnpm test:execution-avatar-rail` 三个 owner、`pnpm test:settings-workspace` 全部通过；
消息执行行生产 owner 与回复分栏 owner 也通过。

额外检查有两处未通过，未纳入本次修复：

- `pnpm test:rust:pr` 的 Core 阶段为 437 通过、1 失败、1 ignored；
  `runtime_probe_process::tests::successful_leader_with_stdio_holding_descendant_finishes_bounded`
  报 `runtime_probe_stdout_cleanup_timed_out`。相同 workspace 组合的定向重跑复现，Core 单包定向通过；
  `Cargo.toml`、`Cargo.lock`、`.cargo` 与全部 Rust 输入相对基线无变化。
- `pnpm test:run-presence-ui` 为 2 通过、1 失败；回复原文定位的 `regroup-middle` 场景未满足
  “closing details must actually regroup the same Run messages”。临时使用基线
  `cab7f7788` 的 ThreadWorkspace 重跑同一 owner 仍复现，已逐字节恢复本次组件；执行条 owner 通过。

## 手机会话身份行对齐（2026-11-08）

按已确认交互稿，在 [`mobile.css`](../../../apps/web/src/mobile.css) 中统一队员消息与独立执行行的身份高度：
44px 身份行内居中 32px 头像和姓名，模型摘要保留 44px 点击区；静态身份与换行摘要遵循同一首行对齐规则。
连续消息仍通过既有分组省略重复身份。规则见 [Mobile 会话模型信息](../../ui/host-web-mobile.md#会话模型信息)。

使用既有 `run-presence` 生产组件夹具，在独立 Chrome profile 中检查 360/390/430px 竖屏和 844px 横屏、
五套配色、长姓名、运行中、长模型名、模型未记录、离队身份、连续消息及减少动效，共 45 组通过；
头像与姓名中心偏差为 0px，模型点击区至少 44px，无消息区横向溢出，切换配色保留输入草稿。
另核对三种桌面尺寸的原有身份几何；`pnpm typecheck`、`pnpm build:web` 与既有
`node --test scripts/lib/run-presence.test.mjs` 通过。此处记录的是生产组件浏览器模拟验收。

## 执行 Tab 恢复与空选中回退（2026-11-05）

User 将范围收敛为当前窗口内、按 Thread 记住队员或总览 Tab，并修复执行页已可见却没有选中对象的情况。
不保存具体 Run、历史开合、卡片展开或阅读位置，不改变当前执行／历史呈现和自动开合条件。

- `execution-tab-selection.ts` 只缓存有界的 Thread → Tab ID；`ThreadWorkspace.tsx` 在进入、可见空选中、普通打开和精确导航处统一选择。
- 右侧执行标签直接激活、顶部入口、浮层与底部展开使用有效选择；已失效的队员回退总览，文件预览继续优先保留。
- 复用 `execution-avatar-rail` 的生产组件与隔离 Electron owner，覆盖终态返回、文件保护、选择失效、显式导航与三种承载位置。
- Review 后补充分离显式关闭意图与待恢复的空选择：底部布局从回复详情打开执行，再点底部收起时，
  回复执行承载区仍可见，原补选 effect 会立即选回。现关闭期间禁止补选；显式选择或再次显示承载区后恢复原规则。

任务分支 `rovai/execution-tab-selection`，基线 `940e3c4057fcf885898388d43b65e3710c0f1a1c`；独立 worktree 保留待 Review。

验证结果：

- `pnpm typecheck`、`TZ=UTC pnpm test`、默认 `pnpm test:rust:pr` 通过；前端全量 3,126 项通过、2 项既有跳过。
- `pnpm test:execution-avatar-rail` 三项通过，覆盖原交互矩阵、新增 Tab 恢复场景及执行阶段更新。
  新增 owner 另验证顶部打开、同一窗口按 Thread 隔离、无记录空态保留、浮层／底部关闭不自动重开、底部 Escape 焦点返回。
  回复执行组合在修复前稳定复现关闭后重选；原生鼠标验证入口可达，修复后覆盖关闭、快照刷新、精确导航重新打开与再次显示右侧恢复。
- `camp-open-projection` 的 formal-entry owner 通过：首次总览、缓存期显式选择、显式关闭不重开、恢复 Tab 后选择当前 Run。
  `notification-attention` 的 AgentRun 精确定位 owner 通过，通知仍覆盖上次 Tab。
- 初版 Tab 恢复实现的 `pnpm package:mac` 构建 0.5.9 arm64 开发包通过；独立 userData／Skill 目录的模拟数据实测确认：
  全终态 A→B→A 保留原队员；文件前台 A→B→A（仍有 running Run）保留文件，再点执行恢复原队员。
  历史折叠不恢复，继续走原默认逻辑；未调用真实模型，未安装或重启日常 App。
- 原 `pnpm accept:runtime-activity-ui` 在 UI 运行前被既有夹具对已退役 `.runtime-camp-files-root.json` 的读取阻断。
  未修改该夹具或补造标记，不把上述专项验证记作完整 Runtime 活动矩阵通过。
- 文档单测、普通文档门禁和带真实 base SHA 的 `docs:check:ci` 均通过，最终内容已复检。

## 操作提示精简（2026-10-21）

- 基线为 `9d4f17b6e`。
- 移除 User 列出的操作 Toast：复制会话 ID／项目路径／附件完整路径、项目改名／移除、消息撤回、
  结束单聊、队员邀请／移出（含生效时机与收尾）、定时任务创建／运行／开启／关闭／删除
  （含运行已跳过与未启动），以及 Web 附件下载准备与交接成功。不新增局部提示。
- 移除定时任务与成员面板不再使用的通知回调，清理独占翻译；保留其他错误回调、草稿、
  异步刷新、操作忙碌状态、成员收尾区域与通知分类开关。
- 既有侧栏／成员验收改为检查剪贴板、名册与 Dialog 收起后没有 Toast；定时任务创建验收
  等待持久定义界面，不再依赖成功提示。不新增、删除或停用 Rust 测试。

验证：

- `pnpm typecheck`、验收夹具 TypeScript 检查、`pnpm build:desktop`、文档治理门禁通过。
- `pnpm test` 通过：249 个 Vitest 文件、2832 个用例；后续 Node 套件 357 个通过、
  2 个 Windows 专用用例按平台跳过。首次执行的文件监听用例发生等待超时，单独复查与
  完整重跑均通过，未改动该用例。
- `pnpm test:rust:pr` 默认 workspace 套件通过；`pnpm test:automation-splitter`
  隔离 Electron 集成验收通过。侧栏／成员验收脚本通过语法检查，未运行完整打包验收。
- 浏览器使用生产 Renderer 的内存夹具，验证定时任务创建、运行、关闭、开启、删除后
  状态更新且没有操作 Toast；未启动真实 Runtime 或访问日常实例数据。
- Impeccable 对六个改动的生产组件检查无发现；未改动布局、主题或 CSS。

## 记忆工作区 R4（2026-10-19）

User 批准独立 worktree 实施、PR 合入 main，并从最新 main 构建安装本机 App。
分支 `rovai/memory-r4-ui`，worktree 为同级 `rovai-ai-memory-r4`，基线
`0fc75fda45ad7765c2ee22440464da767e718bd3`。最终 R4 HTML 的 SHA-256 为
`29cb2e955daa7eae9f5c5bbed533ccff134d89875fa3a21866c8bfe55e54a62f`。

实现采用生产 MemoryLibrary 和共享 Dialog/Menu 组件；统一灰阶 token，保留原 App shell，移除容量和
治理筛选，增加 All 范围并兼容旧导航状态。列表只压缩预览，正文和版本仍可完整展开。
编辑保留字节校验、草稿和冲突后显式重试；领域容量、持久化和权限约束不改变。
自动通知按 Memory ID 合并事件，区分创建/修订；scope 缺失时通过已有 `memory.get` 补足，查询失败显示
通用“记忆”而不猜测共同范围。迟到读取不能恢复已关闭通知。

保持 v1.72；这是局部可逆的 Renderer 调整，不新增 Version Decision、协议或数据库迁移。
同步 DESIGN、主题和 Memory surface brief、开发验收命令；Architecture、Contracts、Runtime Activity、
模型输入、Runtime compatibility 与根 README 无变化。退役已移除容量组件的 TypeScript 展示测试，
用通知归属/去重测试及生产组件交互验收覆盖新行为；没有新增、合并或退役 Rust 测试。

验证：`pnpm typecheck`、`pnpm test`（246 个 Vitest 文件 / 2,800 项，Node 357 通过、2 项平台跳过）、
`pnpm test:rust:pr`（474 通过、1 项既有忽略）与真实 base 的 `docs:check:ci` 通过。
`test:memory-workspace-ui` 覆盖 10 组双主题/尺寸，完整正文、折叠版本、全部范围、通知查看/关闭、草稿、
校验、失败与冲突显式重试、操作对齐与黄点居中；`test:memory-web-ui` 通过真实 Host 的手机新增、修订、
返回及重入。`test:navigation-shell` 通过。隔离 `accept:memory-ui` 通过实际 Core IPC、复核设置/并发冲突、
停止/恢复、永久遗忘、SQLite 重开以及日夜/200% 缩放。

补充边界：`test:startup-presentation` 的 `runtime.availability.updated: refresh health once` 断言在本分支和
原始基线 `0fc75fda` 均失败，不由本次 Memory 改动引入。既有 `test:host-web-mobile` 在进入 Memory 前的
导航槽位/旧 CSS 断言失败，另有横屏执行台及缺少 debug Server 产物的问题；本次不修改这些无关行为，
以独立生产 Web/Host Memory 验收证明本次路径。
初次打包在前置构建完成后遇到 GitHub DNS 失败；按 packaging 文档校验 Electron 缓存 SHA-256 后，
继续相同 daily ad-hoc 打包参数并通过 App/Core/CLI/Host 架构与签名门。日常安装使用非终止交接，
最终 main 提交与安装位置记录在 Thread 交付中。
最新 main 安装复验还发现页头几何检查偶尔抢在启动画布退出动画之前；验收入口改为等待画布移除及
Memory 读取就绪，保留原始命中检测和几何断言，不修改生产交互或放宽结果。

## Web 断线统一恢复（2026-10-17）

- 基线 `c69a97fbff1e986bbd1ff12ecfa55797b73e0553`；分支 `rovai/web-offline-recovery`。
  沿用公共 ConsoleClient 的原提交与回执机制，不增加持久队列或业务页面的独立禁用逻辑。
- 传输失败／SSE 断线进入统一可用性状态；显式恢复先验证服务并等待现有核对，未知结果只重试冻结原请求。
  Core 明确失败与成功缺失回执查询可以结算原 Promise；仅本次重试被拒绝不能抹掉此前未知提交。
- 生产 `WebConnectionRecovery` 保持页面与弹窗挂载，拦截底层键盘快捷键，使用中性主操作。
  刷新丢失上传内容时保留意图并允许重选原文件，不无限锁定页面。
- 验证命令：`pnpm exec vitest run apps/web/src`（54 项）、`pnpm typecheck`、`pnpm build:web`、
  `pnpm test:host-web-recovery`、`pnpm test:host-web-recovery-live`，以及通用文档门禁。
  故障注入 HTTP fixture 拥有回执丢失、冻结原提交、明确失败解锁、模态／快捷键、双主题和手机布局；
  Live 用例另用正式 WebEntry／BusinessApp 与真实 Host 验证停服重启、原 Composer DOM／草稿和 Session 保留，
  并检查刷新后的原提交恢复不阻断导航初始化。
  首轮 Rust 未修改、Live 复用已有 Host，仅通过重命名恢复，不能证明公共发送核对与草稿清理闭环。
  复审后补齐 `commands.reconcile.operation` 的 Thread/Camp 归一化、公共草稿按原提交匹配清理与
  已挂载 Composer 同步，并接入界面语言、移除额外 focus-visible 描边。
  本次重新构建当前 worktree 的 Host；Live 增补真实 Core 校验失败的原 Promise 结算、真实提交丢响应
  的零重发核对、刷新后公共草稿清理和后续编辑保留，报告记录二进制 SHA-256。
  `web_commands` 新增低成本 serde 兼容入口 owner：修复前 canonical Thread 名不进入既有核对分支，
  原 task 字段拒绝 owner 不拥有名称兼容；定向命令为 `cargo test -p rovai-core --lib application::web_commands::`。
  `host-web.test.mjs` 扩展既有真实接口 owner 的新旧名称、recorded/unknown 回执覆盖，未新增 Rust 数据库 fixture。
  定向 Web／草稿／语言测试 62 项、默认 Rust workspace 474 项通过（已有 1 项忽略）。没有调用 Runtime，
  不据此宣称实体手机网络切换或跨平台发布验收通过。日常服务和数据未参与测试。

## 项目目录 JSON 保存（2026-10-12）

基线为 `bab6034df3459269a4a15628dc436d660716f1ac`。User 明确撤回未发布的 SQLite 登记方案，不保留实验表迁移或读取兼容。
旧分支的项目建表／迁移、Core 接口、Web 身份、业务事务自动登记、持续观察与补登全部退出；生产数据库代码
与所接入主线一致，保留主线现有 schema 与支持来源。实验 schema 不作为发布过的升级来源，日常数据不作修改。

schema 6 导航偏好保存规范路径集合与 `legacyProjectsSynced`。成功完整启动读取只尝试一次补齐；晚到结果在
统一写入入口重新应用最新移除记录。实际写入后才更新内存并展示新目录，失败不误标记、不覆盖损坏文件。
完成后直接使用登记清单，普通导航刷新不再补缺、重读偏好或写目录。目录增删与别名等共用原安全写入口。
Web 复用现有 IndexedDB 的短事务串行保护原 localStorage JSON，没有新目录库、持久队列、锁轮询或自动重试。

按 User 后续要求，从 `4b1fae539` 收敛保存失败反馈：删除专属横幅、重试闭包与临时路径状态，失败只走已有
短提示／表单错误，不改变当前目录；再次添加即可重新保存。旧补齐失败等下次启动，可选登记失败不阻止会话。

Rust 测试退役：实验生产合同同时退出，删除 `project_registry::tests` 三项（目录生命周期、初始化失败、
登记附加事务故障）及 `db::project_registry::tests` 一项实验迁移 owner；原业务事务、路径权限、Main 项目访问恢复、
主线数据库准入／升级测试保留。目录持久化语义由真实文件 `navigation-preferences.test.ts`、Web 偏好 owner、
真实双窗口导航 fixture 与生产 App 启动 fixture 接替；不以降低测试数量为目标。

初版验证结果（反馈收敛后的定向结果另记）：

- `pnpm test`：242 个 Vitest 文件、2,643 项通过；后续 Node 339 项通过、2 项平台跳过；文档、Skill 与 Electron 能力门禁通过。
- `pnpm test:rust:pr`：465 项通过、1 项既有 ignored。首次运行的 detached child 回收测试超时，定向重跑及第二次完整 workspace 均通过；未修改该测试。
- Main 真实文件、Web 与目录投影定向 32 项通过。生产 App 目录专项 4 组通过：空目录切换／重启、完成后零补齐、主动移除后的空清单、失败降级／显式重试与后续保存失败不重置标记。
- 真实 Electron 双窗口并发登记／别名写入与移除优先通过；普通导航原生操作及 contextBridge 回归通过。
- `pnpm typecheck`、`pnpm build:desktop`（含 Web）、带上述 base 的文档 CI 门禁与 diff 检查通过；前端机械扫描无发现，截图修正并复核失败提示栏。
- 完整启动 fixture 仍在 `Leaving the loaded empty Camp must initiate cleanup before the race is tested` 失败。
  在 `bab6034df` 独立临时 checkout 上复现相同失败；双方仅把 darwin fixture 的 Windows-only `windowClose` 能力按真实 preload 设为 undefined，基线生产代码未改。
  该既有空会话清理断言未删除或跳过；目录专项另外执行并通过，不把完整启动套件记为通过。

反馈收敛验证：类型检查及目录专项 4 组通过，验证失败不显示／选中目录、普通提示自动消失、再次添加成功、
下次启动补齐以及完成标记保持。`pnpm test` 重跑 2,643 项 Vitest 和后续 Node 339 项通过、2 项平台跳过。
首次全量中 CoreClient 的 Supervisor 等待超时，其文件 21 项定向及完整重跑均通过，未改该测试。
前端机械扫描无发现，截图确认使用普通短提示。持久化、并发与 Rust 代码未修改，沿用初版验证。

未安装日常 App、不启动真实 Runtime、不操作用户数据库；临时基线 checkout 已清理，任务 worktree 保留供评审。

## Windows Web 凭据可用性（2026-10-11）

基线 `70510b3fa43a7fe845e339fd5dbbe8391ad20e39`，分支 `rovai/windows-web-auth-availability`。
`rovai-web/auth.rs` 的读取和持久化在 Windows 改用凭据专用平台入口，非 Windows 继续调用原私有文件接口。
平台例外只生成/读取固定 `web-auth.json`，同目录新 sibling 保留原子替换；加固只操作新空文件的既有句柄。
Host 生命周期与 HTTP 保存失败传递安全分类，Desktop 使用已有失败 envelope，Web 登录/注销显示保存原因。
不更改 schema、协议版本、存储格式、位置或正常认证逻辑，不涉及模型上下文。

### 测试归属与复现

- 扩展既有 `authentication_reopen_preserves_renewals_and_never_resurrects_revocation`：
  Windows 有效继承文件在修复前因缺少 protected DACL 失败；修复后读不改内容/ACL，后续登录、续期、
  回收、注销、关闭、轮换、重开和失败时保留 registry 沿用同一 owner。无数据库、网络或 Runtime。
- 新增最低成本平台 owner `web_auth_hardening_failure_preserves_atomic_io_and_path_checks`：
  真实临时 NTFS 文件验证定向注入的额外 DACL 加固失败不阻断创建/替换，而原子替换 I/O 失败仍保留旧字节并清理 sibling。
  同时验证非普通文件拒绝、通用私有接口仍严格；既有通用 private JSON owner 不能注入凭据专用加固边界。
- 扩展既有 Host pipe/HTTP owner，使用隔离 Core 和合成凭据检查内容异常、真实拒读、继承/额外 ACE/
  无 WRITE_DAC 的读取，以及保存失败的 503/具体原因/零 Session；沿用该 owner 的完整 Host 重启验证。
  已准入 Core 目录暂时拒绝创建文件时，Token 查询仍可读取；初版重复父目录 DACL 门禁的红测失败已复现，
  最终实现只在凭据 I/O 重验路径/卷/身份，Core/Server 的初次目录准入不变。
- 扩展真实 Electron contextBridge owner 与 Web client 失败重试 owner，检查错误文案传递及失败不清空有效客户端会话。

### 验证记录

- 修复前 Windows 定向 auth 回归：1 项失败，错误为文件 DACL 未保护；未读取或记录日常 Token。
- Windows `rovai-web` 全部 11 项通过；平台 private-storage 全部 7 项通过；真实 Electron bridge 1 项通过。
- 完整 Host pipe/HTTP owner 通过，包括目录拒绝新建文件时的首次 Token 查询与进程重启；Web client 23 项通过。
  TypeScript、Web 构建、Rust 格式、文档 10 项测试、普通及 diff-aware 文档门禁通过。
- Windows 全量 Vitest：2597 通过、16 跳过、11 失败。失败均为原有六个文件预览/评测/分析测试模块的
  符号链接创建 `EPERM`；在未修改的同基线 main checkout 重跑六个模块，复现相同 11 项失败。
  不将本轮全量结果记为通过，不修改这些独立模块或提升系统权限；PR Linux CI 单独验证跨平台门禁。
- 未测试实际磁盘耗尽、断电、杀毒软件特定拦截或网络共享；目录准入不扩展至这些场景。
  加固失败为专用闭包注入，未伪称本机操作系统出现该故障。macOS/Linux 的运行结果由实际 CI/测试另记。

最小命令：`cargo test -p rovai-web auth::tests::`、
`cargo test -p rovai-core --lib platform::private_storage::tests::`、
`cargo build -p rovai-host` 后 `node --test --test-name-pattern='Desktop and Web share one Core' scripts/lib/host-web.test.mjs`、
`pnpm test:desktop-bridge` 与 `pnpm exec vitest run apps/web/src/client.test.ts`。

## 2026-09-27 侧栏与 Skills 并行切片

侧栏按 [Navigation Read v1](../../contracts/navigation-read-v1.md) 实施单 Camp、单分组与摘要完整快照读取。
从主线 v1.72/schema 126 经 Migration 177 升为 schema 127：camp 增加三项摘要字段，消息首次发布和 Agent
消息撤回在原事务维护，保留 camp_view_state 已读；新增业务表为 0。普通切换只处理目标 Camp，状态与成员变化按已知
范围刷新，缺可信基础时从摘要恢复完整快照。SQL 分组窗口替代先读全体再截断，正常读取不聚合历史事件。
Skills 则在现有 NativeSkillDiscovery 内改为 128 目录、300 秒 TTL 的原始元数据缓存，合并同目录在途扫描和一次
Camp 手动刷新中的重复目录；Settings 与选择器仍按需同步返回，不增加启动预热或后台订阅。

测试准入：`navigation_summary_migration_preserves_tables_backfills_and_rolls_back_with_events` 独立拥有 schema 126→127
的回填、表集合不变、receipt 失败回滚、摘要事务一致性与重启边界；必须用 SQLite，现有迁移 owner 不覆盖这些事实。
`navigation_reads_no_history_and_scoped_work_does_not_grow_with_other_groups` 在 SQLite authorizer 禁止 event_log
读取时验证行、组、完整、分页与已读，并用 2,000 个无关 Camp、50,000 条历史事件验证局部读取工作量。
最小命令分别是 `cargo test -p rovai-core --lib --features extended-tests navigation_summary_migration` 与
`cargo test -p rovai-core --lib --features extended-tests navigation_reads_no_history`；Skills 目录共享/强刷去重由
`native_skills::tests::shared_directory_keeps_runtime_paths_and_refreshes_once_per_request` 拥有。

此前在隔离 Core 中对 342 Camp、18 组、57,000 条人工历史事件的 30 次请求测得：完整侧栏中位数
61.76→9.95ms，排在它后面的打开请求 38.47→13.24ms，单行/单组读取为 0.61/0.87ms。
这是同步当前主线前的顺序阶段测量，不能当作本次合并后的点击到绘制验收；最新主线集成门禁另行记录。

合并主线 `0f7b101a2` 后的集成验证：Rust 默认 workspace 436 项通过、1 项既有 ignore；导航 Migration 177、
无历史读取、回复首次发布／撤回、Lark Migration 176 定向测试通过。Vitest 219 文件／2,317 项、TypeScript
检查、Desktop 构建、Product Contract Fingerprint、Rust 格式及通用文档门禁通过。未运行日常 App 的真实点击到绘制复测。

## 2026-09-28 当前版本发布日期

v0.4.0 的 `build/release-metadata.json` 使用[正式 GitHub Release](https://github.com/murray17/rovai-ai/releases/tag/v0.4.0) 的 `publishedAt`：
`2026-09-25T18:30:52.000Z`。Desktop Main 与 Desktop 托管 Web 将其随包编译，并只在运行版本一致且日期规范时
投影给当前版本；候选版本仍取 updater 返回值。缺失、旧版本或无效值维持日期未知。桌面构建入口增加源文件
前置校验，使后续版本提升必须同时更新日志与日期。

| 验证 | 结果与边界 |
| --- | --- |
| `node --test scripts/lib/release-notes.test.mjs`、定向 App Update Vitest | 6 项源校验与 28 项 Main/Renderer 测试通过；覆盖版本不符、无效日期、离线快照、成功检查后保留日期及页面日期呈现 |
| `pnpm typecheck`、`pnpm build:desktop`、`pnpm test` | 通过；构建输出的 Main、Renderer 与 Web 均包含版本绑定时间戳 |
| `pnpm test:rust:pr` | 通过；共享 Rust workspace 无回归 |
| `pnpm package:mac`、`pnpm accept:app-updates-ui` | 通过；隔离打包 App 在 Day/Night、1440×920、1040×700 及 200% 等效宽度下，快照日期与页面一致；当前时区显示 2026 年 9 月 26 日，无横向溢出 |
| `pnpm docs:test`、`pnpm docs:check`、`DOCS_BASE_REF=<本次 origin/main 基线> pnpm docs:check:ci` | 通用文档治理、版本与 PR 差异门禁通过 |

正式签名发布和跨版本升级不在这次本地验收范围；本次打包只验证版本绑定的离线日期投影。

## 2026-09-29 候选版本发布日期兼容

对[正式 v0.4.1](https://github.com/murray17/rovai-ai/releases/tag/v0.4.1) 清单的复现确认：合并后的
`latest-mac.yml` 将 `releaseDate` 输出为无引号时间戳，`electron-updater` 自身的 YAML 解析器返回
`Date` 对象；Main 原先仅接受字符串，导致候选日期变成 `null`。同版本 Windows 清单仍保留字符串，
不触发该缺陷。此前随包日期修复覆盖的是已安装版本，未覆盖这一生成端与消费端的类型差异。

macOS 清单序列化启用 YAML 1.1 字符串兼容，保留旧客户端所需的字符串类型；Main 接受有限时间戳的
`Date` 对象并转换成 UTC ISO 字符串，无效日期仍为 `null`。App Update v6 的公开字段与版本来源不变。

| 验证 | 结果与边界 |
| --- | --- |
| 生成端与 Main 回归 | 两项新增回归在修改前分别复现日期类型变化及候选日期丢失；修复后 macOS 清单 6 项、Main/Renderer 36 项通过，覆盖实际 Provider 解析、已安装日期独立保留及无效日期 |
| `pnpm typecheck`、`pnpm test`、`pnpm build:desktop` | 通过；Main 与发布清单生成链路可编译，完整 TypeScript/Node 回归通过 |
| `pnpm test:rust:pr` | 本机基线失败：Core lib 391 通过、1 失败、1 忽略，后续 workspace target 未执行。`read_probe_tolerates_only_a_new_empty_wal_not_authority_changes` 假定新文件没有 `com.apple.provenance`，实际已存在；单独重跑同样失败。`Cargo.toml`、`Cargo.lock`、`crates/` 与 `.cargo/` 对主线基线 `ab6f67fb` 无差异 |
| 文档门禁 | `pnpm docs:test` 与带真实基线 SHA 的 `docs:check:ci` 通过 |
| 已发布清单的修补预演 | 对 v0.4.1 清单重新序列化，仅增加日期引号；解析后的字段值、文件地址与安装包哈希一致，配套 checksum 仅更新清单一行。该预演不表示已替换远端 Release 资产 |

此项未重新打包、签名或安装 App；本地生成物与现有公开发布资产分别记录。

## 2026-10-02 Sidecar v3 交互实现

Principal 确认 v3 HTML 后授权实施、创建 PR 并合入 main。本次范围保留既有 Porcelain Day / Steel Night、
270px 默认宽度与 200–420px 调宽、项目 34px / 对话 28px 行高，不替换视觉世界。

- 项目和对话的右键、三点、Shift+F10 / ContextMenu 与触屏长按使用同一菜单；右键不导航或折叠，
  Escape 恢复行焦点，滚动和失焦关闭。项目行的创建图标复用既有 New Chat，增加原生目录定位与复制路径。
- 操作默认隐藏，选中行也不常驻。运行环与未读点独立并列，悬浮/可见焦点/菜单打开时隐藏状态簇，
  最右侧显示三点；标题空间不变。运行环 Day 为 `#7a7d80`，Night 为 `#a2a6aa`。
- 导航偏好 schema 5 保存手动提醒与本机 read-through；合法旧 schema 2/3/4 读取不重写或降级。
  串行原子保存、失败保留旧值、重启恢复和其他窗口/标签页同步均保持。Core schema 与真实查看水位不变。
- 标记已读仅覆盖当前已知回复。聚焦、后台刷新和 Run 结束不清除手动提醒；显式完整打开（含历史导航）
  才清除。取消离开、打开失败与缓存预览保留提醒，再次打开预览可以重试完整投影。

验证：`pnpm typecheck`、`pnpm test`（225 个 Vitest 文件，2428 项；随后 Node owner 328 通过、2 平台跳过）、
`pnpm test:rust:pr`、`pnpm test:desktop-bridge`、`pnpm test:startup-presentation`、`pnpm test:navigation-shell`
与 `pnpm build:desktop` 通过。Electron 验收使用独立临时 userData，不启动 Core、SQLite 或 Runtime。
真实原生输入覆盖双状态、悬浮替换/标题稳定、菜单位置/边界、两种入口、键盘焦点、读状态切换/重启、
目录定位传参、路径复制、远程 Web 缺少原生入口及 200px 布局；Day/Night、默认/悬浮、两类菜单和窄栏截图已人工核对。

默认 Rust 门禁发现既有 namespace comparator 测试假设临时文件没有 `com.apple.provenance`，当前 macOS
自动加标签会打破该假设。在原 owner 内显式构造无标签的旧观察值，继续使用真实带标签文件并保留 authority
变更的拒绝断言；无新增、删除或禁用 Rust 测试，生产数据库 admission 逻辑不变。

本次可逆行操作沿用既有导航权威，无新增 Version Decision 准入事项。当前 Contract、Architecture 与 UI 同步更新，
版本指针与 Runtime/Context 合同确认无需变化。

## 2026-10-02 Windows 关闭选择与托盘

由 Windows Main 持有关闭偏好、当前弹窗与单一 Tray；以现有 GeneralSettings/AppDialog 展示三态选项和“记住我的选择”。
本机 `window-close.json` 独立于 Core/Host，macOS 和 Web 不获得 capability。Main 验证主窗口主 frame 和当前 promptId，
保存失败保留原设置，托盘失败保持窗口可见，显式退出使待完成隐藏失效并等待偏好写入后复用原退出路径。

这是可逆的本机窗口交互扩展，无新增 Version Decision 准入事项；不改变 Core schema、Runtime 生命周期、模型上下文或版本指针。
当前规范已同步 Windows Platform、Windows Interaction Delta、Settings surface brief 与 Windows Window Close v1。

本地验证：`pnpm typecheck`、`pnpm test`、`pnpm build:desktop` 通过；Rust 默认 workspace 回归 440 项通过、
1 项既有人工 smoke 忽略，无 Rust 测试改动。`pnpm test:windows-close` 的隔离 Electron 验收覆盖两种主题、
1040/1440 视口、英文 200% 缩放、真实 preload 请求、原 DOM/草稿/滚动保留、取消/记忆/三态切换、
失败恢复、普通最小化和更新退出；既有 `test:window-close` 与 `test:desktop-bridge` 通过。

`pnpm test:windows-close` 在非 Windows 上只验证控制流和真实 Electron 界面，
在 Windows runner 上额外创建原生托盘。固定 Server CI 不能代替 Windows 10/11 的任务栏、Explorer 重启、多屏 DPI、
NVDA、High Contrast 或安装升级的真人验收，未取得这些证据前不宣称这些项目完成。

## 2026-10-05：更新入口与关于设置 R2

按 User 确认的 R2 HTML 稿落实普通侧栏与「关于与更新」。侧栏使用可读的透明状态入口，设置菜单图标与更新
状态采用独立尺寸规则，修复状态被 22px 图标槽挤压的问题；英文窄栏允许入口另起一行。页面顶部合并当前
版本、状态与操作，日志优先于折叠检查记录，版本号进入日志 Tab，下载只保留一处可见百分比。当前
[设置 brief](../../ui/surfaces/settings-workspace.md#关于与更新)同步实际 880px 阅读轨道。

当前/候选版本分离、语言切换、安全 Markdown、明确下载/安装、提示代次、只读 Desktop Web、Server 重连
和精确发布回退链接继续原合同；无 Main/Core 更新状态机、API、Schema、发布源、模型上下文或 Runtime 变化。

验证：

- `pnpm typecheck`、全量 Vitest 238 文件 / 2600 项通过。原有 About 静态布局断言转由真实 Electron 的
  几何与交互检查覆盖；进度 Token、提示、Mobile 44px 操作区等既有断言保留。
- `pnpm test:rust:pr`：453 passed、1 项原有 ignored；`pnpm test:navigation-shell` 通过。
- `pnpm test:release-notes-ui`：日夜与中英文、8 种侧栏状态、200/270/420px、原生方向键、
  切换语言保留所选版本且零请求、日志/检查记录顺序、下载单一百分比、显式安装和 390px 手机布局通过。
- `pnpm build:desktop`、`pnpm package:mac` 与 `accept-app-updates-ui.mjs`：独立 userData/Skill Library，
  真实 packaged 0.4.4 的内置日志/发布日期、确定性关闭联网自动检查、Day 1440×920、Night 1040×700、
  reduced motion 与 200% 等效布局通过。未操作日常 App、下载真实更新或执行升级安装。
- `pnpm docs:test`、`DOCS_BASE_REF=2d0d5171… pnpm docs:check:ci` 通过。

既有验收限制：`pnpm test:startup-presentation` 在本分支和冻结 `2d0d5171` 的生产模块上均报告
`Pre-ready authority calls: windowClose.get`。macOS 夹具的泛化 Proxy 暴露了 Windows-only 能力；
本次保留原脚本和准入断言，不将其列为通过，也不把 UI 修改扩大到启动与 Camp 清理逻辑。
签名跨版本升级与实体 Windows/手机不属于本次样式实施证据。

## 跟随系统界面语言（2026-10-21）

按 User 确认的 HTML 交互稿实施：复用设置语言行、训练营欢迎页位置和登录表单，统一三个选择。Desktop Main 和 Web 本地偏好各自解析设备语言，不将远端 Host 语言当作访问者语言。持久化 schema 6 只保存偏好，运行时快照携带解析结果、读取状态与顺序版本。

有效 schema 1–4 保留中文，schema 5 保留原语言，缺失配置默认 system。损坏记录保留且阻止无关自动写入；恢复读取后才解除保护。语言读写独立于业务服务，较早读取、事件和保存响应不能覆盖较晚选择；system 保存失败回退时按当前设备重新解析。

训练营 schema 4 固定具体资料语言，旧检查点保留进度与命令 ID；创建和重启恢复使用冻结值。界面切换保持草稿、页面、角色和执行状态。Web 登录前选择在内存中暂存，认证后仅将用户明确选择接续到既有 owner 作用域。

工作分支 `rovai/system-interface-language` 从 `010e762f0` 建立，随后合入 `527582452` 的主干更新；没有主线治理先行要求。通用门禁使用同级干净检出 `rovai-ai-language-validation`，避免工作目录中被忽略的历史 HTML 原型参与文档扫描，未修改检查器或删除原型。

验证结果：

- `pnpm typecheck` 与 `pnpm test` 通过：251 个 Vitest 文件、2,847 项用例；后续 Node 套件 357 项通过、2 项 Windows 专用测试按平台跳过。覆盖旧配置迁移、system 持久化、读取损坏保护、恢复、请求顺序、Web 作用域和创建资料冻结。
- `pnpm test:startup-presentation` 在隔离 Electron 中通过：语言读取前保持中性首帧，训练营三个选择更新页面语言属性；从 English 切回 system 保留选择方式，且原组件树保持不变。`pnpm test:desktop-bridge` 验证生产 preload 的语言读取、保存、事件清理及创建语言参数。
- `pnpm build:desktop`（包含 Web、Execution Web、Main、preload 与 Renderer）和以真实主干为 base 的 `pnpm docs:check:ci` 通过。
- `pnpm test:rust:pr` 在语言实现提交 `7c62e5580` 通过：474 项通过、1 项既有手动 smoke ignored；本功能未修改 Rust。后续主干合并仅处理翻译、文档与验收夹具的并行增量。
- 规范与需求两项独立审查发现的读取异常提示丢失、登录交接期间新选择丢失均已修复，并通过回归与复核。保存失败文案按回退后的当前语言显示。
- 完整复验曾触发未改动的 `cline-observer` 测试误判：它的敏感字段正则匹配到了 `observedAt` 的 `.999` 毫秒值；单项复查与完整重跑通过，未改动该 owner。

本次只启动隔离自动验收进程，未启动真实 Runtime，也未安装或重启日常 App；不将 macOS 验收当作 Windows 原生系统通知验证。

## App 退出提醒收口（2026-10-21）

- User seq73 授权按退出范围简化并清理旧代码；独立分支 `rovai/app-exit-attention`。
- User seq75 确认保留 Run 异常退出提醒，seq77 授权四处复核修复；不收窄既有 `execution_lost`，统一使用执行中断文案。
- Migration 210 / schema 160 只替换终态 producer；退出取消/确认丢失仍沿原通知事务，
  手动停止停止准入。旧 `user_stop` 不再参与侧栏候选，原审计不被删除或伪造为已读。
- 前台正式 Thread 展示按已观察边界确认，无需精确 Run/command/output；显式标记已读保留分步与重试语义。
- 删除短亮计时、本机停止意图、精确准入描述及专属 DOM 可见观察；移除未合入的无输出终态标记补丁。
- 稳定通知 dispatcher，普通快照/进度不触发读取，空增量不读投影；成功批次及后续刷新不被慢批次阻塞。
  Web 沿原 SSE 附加通知失效标识，普通消息失效不触发通知轮询。
- 自动确认执行时再次校验快照代次，与工作区共用正式展示条件；拉取中的通知信号合并补读，
  不跳过失败退避。恢复普通失败气泡可见来源，保持中断提醒的 Thread 范围确认。
- 当前规范与验证边界见[退出提醒验收](interruption-attention-validation.md#当前收口退出提醒2026-10-21)。
  本轮未安装或重启日常 App；没有新增运行中清单、恢复扫描、轮询器或已读存储。

## 全界面分隔线快速松手（2026-10-23）

User 在分隔线交互 Thread sequence 11 授权全界面实施、PR 到 main 并合并；独立 worktree
`rovai-ai-splitter-release-consistency`，分支 `rovai/splitter-release-consistency`，基线 `e9cfbeac4`。

共享 `useCollapsibleSplitter` 取消最小值停留计时。越过最小值 64px 立即进入可收起状态并显示短暂提示，
按住时不自动收起；反向退出阈值取消意图。松手按最终指针坐标提交，未越过阈值保持最小值；
确认收起后保留 160ms 动画，系统或 App 减少动态效果设置只省去动画。取消、失焦、捕获异常、
容器或作用域变化恢复手势前状态，正常松手释放捕获不取消已接受的折叠。

覆盖全局导航、队员／团队共用名册、文件／执行 Sidecar、回复详情、定时任务详情和底部执行详情。
定时任务只在松手后 flush 草稿；失败保留草稿与最小宽度，取消后的迟到响应不得收起面板。
MCP、原生 Skills、工具箱接入同一提交与取消逻辑，保持 240–560px 调宽范围和独立偏好，不新增折叠。
修正 CSS zoom 的逻辑像素换算，并防止仅高度变化的 ResizeObserver 重置实时宽度。
Mission 抽屉和 Diff 文件树已有最终指针提交与缩放换算，保留其全展开／只调宽语义。

同步 DESIGN、当前 UI 页面、队员 surface brief 和中英文文案；属于 Renderer 局部交互收口，
无 Core、模型上下文、数据库 schema、偏好格式或发布版本变更，无需新增 Version Decision。


验证结果：

- `pnpm typecheck`、`pnpm build:desktop` 通过；全量 Vitest 为 253 个文件、2,921 项通过、2 项既有 skip。
  首次与构建并行时既有 `restorable-location` 文件读取测试触发 5s 超时；独立全量复验通过，未修改超时或业务代码。
- 七个隔离 Electron owner 通过：`navigation-shell`、`member-editor`、`file-preview-layout`、
  `automation-splitter`、`execution-avatar-rail`、`capability-workspace` 和 `reply-details`。
  增加无 pointermove 的最终坐标提交、快速松手、按住不收起、反向取消、草稿保留与异步保存取消断言；
  设置页覆盖 MCP／原生 Skills／工具箱独立偏好、CSS zoom、仅高度变化和失焦恢复。
- 文件预览生产组件截图确认短暂“松开收起预览区”提示位置；Skills 阅读页及设置页保持原有视觉结构。
  既有日夜主题、1040／1440／2560 尺寸、200% 缩放、键盘操作和减少动态效果检查随 owner 回归通过。
- 回归同步修正 MCP 原生拖动夹具漏带按住标志的问题，以及文件预览 Night 色值断言：旧值已与
  当前主题 token 不符，本次仅更新测试预期，未修改主题。
- `pnpm docs:test`、`pnpm docs:check` 与以 `e9cfbeac4` 为 base 的 `pnpm docs:check:ci` 通过。
  验收全部使用显式隔离 userData 与内存 bridge，无 Core、真实 Runtime 或日常 App 数据写入；未安装日常 App。

## Desktop 快捷键设置（2026-10-15）

按已确认 v8 交互稿接入本机设置、23 项动作、实际侧键录制、发送组合与动态按钮提示。
普通状态无外框，悬浮/聚焦显示；macOS Control 与 Command 分开，Windows Win 组合继续不支持。
当前合同见 [Desktop Shortcuts v1](../../contracts/desktop-shortcuts-v1.md)与[快捷键 UI](../../ui/components/shortcut-settings.md)。
此变更不改变模型输入、Core 协议或日常数据；当时的发布验收见 [#668](https://github.com/murray17/rovai-ai/issues/668)。


## Host 项目清单

[导航读取合同](../../contracts/navigation-read-v4.md) · [V1.72-D117](decisions.md#v1-72-d117) · [Issue #1244](https://github.com/murray17/rovai-ai/issues/1244)

macOS 隔离 Electron 与 Chrome 393 × 852 手机视口连接同一真实 Desktop Host。浏览器在项目新增前已经登录。使用本地确定性 Runtime 完成定时任务，使用 schema 192 隔离副本验证旧 Desktop 清单导入。

空目录自动显示、手机继续发送、跨端改名、另一端移除时保留当前会话和草稿、手机重新选目录恢复、定时任务完成后自动登记、升级保留移除记录，共七项通过。额外验证普通排序共享，以及后台再次受理定时任务后项目仍保持移除状态。

```sh
pnpm core:build:debug
pnpm build:desktop
ROVAI_REQUIRE_ELECTRON_INTEGRATION=1 node --test scripts/lib/host-project-list-live.test.mjs
```

## 收起侧栏后新建对话（2026-12-14）

实施基线为 `854d0d0a3`。按[侧栏折叠规则](../../ui/components/app-shell-navigation.md#调宽与完全折叠)在
macOS 隔离 Electron 中运行 `pnpm test:navigation-shell` 与 `pnpm test:startup-presentation`。两项均通过。
核对了 30px 按钮、8px 间距、原生点击、创建中禁用、侧栏保持收起，以及再次点击后带文字的草稿保留内容并获得焦点。
1040×700 窗口放大到 200% 时，新对话和各详情入口的中心仍能命中相应按钮。

在 `a1141c493` 上按修订稿收窄显示范围后复验。使命板、队员、团队、定时任务、记忆和设置页均隐藏窗口级新对话入口。
macOS 上实测铅笔与侧栏图标的 SVG 路径高度分别为 11.10px、11.05px，铅笔描边约 1.20px。
收起时文件夹、标题、详情和预览按钮中线均为 y=20，铅笔路径中线为 y=19.70，展开时会话顶栏中线仍为 y=19。

复核 `0d4f55fab` 后移除了快速对话首页（`compose`）的窗口级入口。隔离 Electron 确认首页保留历史导航，
草稿仍能通过同一入口聚焦。展开侧栏和常规宽度下，
执行、队员、单聊和活动按钮不再重复提示名称。200% 缩放和窄分栏下，指针命中 28px 图标时能取得名称提示，
执行入口保留运行双弧，放宽后恢复队员头像。

在 `537ef2dff` 上进一步排除全屏使命会话，窗口级入口仅用于普通会话和待发草稿。
从使命抽屉展开、启动恢复使命会话两条路径均验证了入口隐藏。macOS 顶栏左侧预留从 226px 恢复为 188px，
返回、折叠和活动按钮均可点击。

macOS 隔离 Electron 在 1040×700 窗口下采集的日间顶栏截图见[普通会话](evidence/collapsed-conversation.png)、
[普通会话放大至 200%](evidence/collapsed-conversation-200.png)和[全屏使命会话](evidence/collapsed-mission.png)。

另用隔离的应用夹具在五套配色、1040 / 1440 / 2560px 窗宽检查会话顶栏，核对全屏使命分栏、
快捷键改绑与解绑、Enter 打开当前项目草稿。Windows 菜单行、Linux 和 Web（含手机宽度）使用模拟宿主，
未在 Windows、Linux 真机或独立浏览器上验收。夹具使用内存数据，未连接真实 Runtime。

## macOS 小尺寸图标与更新包（2026-12-16）

基线 `17385867b`，桌面 0.5.25。在 macOS 26.6 上对同一份前端产物和各架构的同一组 Rust 二进制，
分别用 electron-builder 26.15.3 和 26.16.0 打包。Electron 43.1.1 和 electron-updater 6.8.9 未变。
下表为本地 ad-hoc 包的字节数，DMG 按发布流程转为 ULMO。

| 架构 | 文件 | 26.15.3 | 26.16.0 | 变化 |
|---|---|---:|---:|---:|
| arm64 | DMG | 115,365,475 | 115,430,015 | +0.056% |
| arm64 | 更新 ZIP | 155,713,754 | 150,695,077 | −3.223% |
| x64 | DMG | 128,427,762 | 128,409,086 | −0.015% |
| x64 | 更新 ZIP | 162,969,654 | 157,832,873 | −3.152% |

- 逐一比较四个包的 `app.asar` 和按路径排序的文件清单，均为 29,136,127 字节、2,295 个条目，内容完全相同。
  ASAR 的 SHA-256 为 `42c685c3816e07e80fffbe58db0df0101f17005253cdd3c9339fdda8ca0fff72`。
  打包日志未新增警告，原有重复依赖引用、ad-hoc 签名提示和跳过公证的记录仍在。
- 两种架构的原始 App、DMG 内 App 和更新 ZIP 解出的 App 均通过架构与 ad-hoc 签名检查。
  [小图标检查](../../development/packaging.md#macos-小图标校验)在旧包均拦截 `icp4`，新包均通过。
  用 `NSWorkspace` 读取解压后的 App，两个旧包在 16 和 32 点的 1× 下均花屏，新包均显示星形。2× 下新旧包均正常。
- 四个 ZIP 解压后均保留全部 14 个符号链接及目标，blockmap、版本、发布说明、大小、SHA-512 和双架构清单合并均通过。
  `pnpm package:mac:daily` 通过，访达列表显示星形。临时目录安装测试验证了旧源包拒绝、新源包、暂存包、最终包和旧版备份，
  未替换日常安装版。

两架构的 `verify-macos-release.mjs` 通过更新清单和 DMG 图标检查后，在 Developer ID 身份验证处拒绝本地签名。
正式包仍需完整验证签名、公证及通知设置里的图标。与[系统通知验收](system-notification-proposal.md#9-验收)一并在
Windows x64 实测 NSIS 体积和 ASAR 清单、运行中升级的退出提示、干净安装和升级后启动，逐个比对
`Rovai-ai.exe`、`resources/bin/rovai-host.exe`、`resources/bin/rovai.exe` 与新包清单中的 SHA-256。

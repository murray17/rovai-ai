---
document_type: development-guide
authority: renderer-regression-routing
last_updated: 2026-12-01
---

# Renderer 与桌面交互回归

先按改动选择生产组件夹具。打包 App 或 Chrome 的隔离目录与截图操作见[桌面 UI 验收](ui-acceptance.md)，启动 Core/Runtime 前遵守[本地隔离](local-workflow.md)。

## 按改动选择夹具

| 改动 | 命令与必需条件 |
|---|---|
| 关窗、托盘、历史导航 | `pnpm test:window-close`、`pnpm test:windows-close`。Windows 实机覆盖原生 Tray；导航跑 `pnpm test:navigation-shell`、`pnpm test:startup-presentation` 和 desktop-navigation/window-navigation 定向 Vitest。 |
| 对话消息、选文与锚点 | `pnpm test:message-quotes`、`pnpm test:message-anchors`。争用系统焦点的 Electron 夹具顺序执行。 |
| 更新页语言 | `pnpm test:release-notes-ui`，`ROVAI_KEEP_RELEASE_NOTES_FIXTURE=1` 保留截图。 |
| 队员运行配置、可折叠分栏 | `pnpm test:member-runtime-apply`（`ROVAI_KEEP_MEMBER_RUNTIME_APPLY_FIXTURE=1` 保留截图与记录）；队员列表用 `node --test scripts/lib/member-editor.test.mjs`，底部执行台用 `pnpm test:execution-avatar-rail`。 |
| 飞书与钉钉扫码 | `pnpm test:feishu-login`、`pnpm test:dingtalk-login`。飞书可用 `ROVAI_FEISHU_LIVE_PROBE=1` 另测匿名 init/poll；两者的受控夹具均须与真人扫码、Bot 发布分开记账。 |
| 附件下载与保存 | `pnpm test:attachment-download-ui` 验证生产卡片、取消/重试与虚拟列表。原生保存由 `attachment-save.test.ts`、`pnpm test:desktop-bridge` 和 Linux 窗口验收覆盖。 |
| 定时任务详情与列表 | `pnpm test:automation-splitter`（`ROVAI_KEEP_AUTOMATION_SPLITTER_FIXTURE=1` 保留截图）；跨窗口操作、排序筛选和到期状态用 `pnpm test:automation-list`。 |
| 撤回与重新编辑 | `pnpm test:message-reedit-ui` 验证真实浏览器存储、回执恢复、跨窗口与编辑草稿。`ROVAI_REEDIT_OUTPUT` 指定 HTML、截图和报告目录。 |
| 执行占位与长历史 | `pnpm test:run-presence-ui`，用 `ROVAI_PRESENCE_UI_OUTPUT`、`ROVAI_HISTORY_UI_OUTPUT` 分别保留报告。真实系统中文 IME 在隔离可见窗口用 `?pure=1&historyScale=1000` 手工验证输入与 32ms Run 局部刷新。合成字符只验证自动化路径。 |
| Markdown 表格复制 | `node --test scripts/lib/markdown-table-copy.test.mjs`，`ROVAI_TABLE_COPY_OUTPUT` 保留报告；覆盖消息和预览、HTML/TSV、宽表、键盘与失败重试。 |
| 记忆 | `pnpm test:memory-workspace-ui` 使用受控 transport；`pnpm test:memory-web-ui` 使用隔离真实 Host/Web，先构建对应产物，可用 `ROVAI_HOST_BIN`、`ROVAI_WEB_UI` 指定。分别以 `ROVAI_MEMORY_UI_OUTPUT`、`ROVAI_MEMORY_WEB_OUTPUT` 保留截图。持久化、重开与复核设置用打包 App 的 `pnpm accept:memory-ui`。 |

Chrome 夹具可用 `ROVAI_TEST_CHROME` 指定程序。缺少浏览器记为未运行。
Linux 原生保存验收运行 `xvfb-run -a dbus-run-session -- pnpm test:attachment-save-linux`，在独占的 Xvfb display 以 GTK 3 和真实键盘验证确认/取消。须安装 openbox、scrot、xdotool、x11-utils、python3。非 Linux 的跳过结果不构成 Linux 证据。
PR 快速门禁的浏览器、附件与窗口结果按[CI 工作流](../../.github/workflows/ci.yml)保存。

## Electron 隔离世界回归

所有从 `scripts/lib` 启动真实 Electron 的回归，都在 macOS 启动 Chromium 前运行最小
`sandbox-exec` 能力探针。探针可用时继续执行业务断言；只有命中已知的嵌套 macOS sandbox
`sandbox_apply: Operation not permitted` 才在本地标记为 `BLOCKED` / skipped，输出必须明示
业务断言未运行，不得将该结果声称为 Electron 验收通过。任意未知探针错误继续 fail closed，
不得通过 macOS `--no-sandbox` 绕过产品安全边界。Linux 不运行该 macOS 探针。

CI 和正式验收不允许嵌套 sandbox 被记为 skip；`CI=true` 或
`ROVAI_REQUIRE_ELECTRON_INTEGRATION=1` 会将同一环境阻断升级为明确失败。在 macOS 普通 Terminal
中执行强制验收示例：

```bash
ROVAI_REQUIRE_ELECTRON_INTEGRATION=1 pnpm test:desktop-bridge
```

能力分类由 `pnpm test:electron-sandbox-capability` 独立验证；手动 Full check 也显式启用
required 模式，防止未来迁移到 macOS runner 时把环境阻断当成通过。

隔离的生产交互夹具使用临时绝对 `userData` 和受控数据。普通 Linux 无显示器环境运行 `xvfb-run -a pnpm <script>`。实际进入[桌面集成集合](../../package.json)的脚本随该集合执行；单个页面夹具不能证明 Core 持久化、真实模型或原生窗口行为。

| 改动 | 夹具与证据 |
|---|---|
| 执行台与协作头像轨道 | `pnpm test:execution-avatar-rail` 验证真实指针/键盘、溢出身份、滚动与焦点返回；`ROVAI_KEEP_EXECUTION_AVATAR_FIXTURE=1` 保留截图。投递来源 SQL 单独检查。 |
| 启动与恢复 | `pnpm test:startup-presentation` 挂载生产 App，验证首帧品牌、就绪交接、未准入零请求、迟到响应和恢复壳层；`ROVAI_KEEP_STARTUP_PRESENTATION_FIXTURE=1` 保留截图。 |
| Markdown 代码复制 | `pnpm test:markdown-code-copy` 需先执行 `pnpm install --frozen-lockfile` 及 `npm ci --prefix website`。真实 Chrome 验证会话、预览与 VitePress 的剪贴板、键盘、失败恢复和导航竞态。`ROVAI_CODE_COPY_OUTPUT` 选择输出目录。 |
| 分栏、预览与文件来源定位 | `pnpm test:file-preview-layout`、`pnpm test:file-reference-navigation`。验证指针捕获、窄会话断点、按键、草稿/阅读锚点、文件链接与普通选文。原生系统标题栏另做平台验收。`ROVAI_KEEP_FILE_PREVIEW_FIXTURE=1` 留存截图。 |
| Preload 桥与输入法 | `pnpm test:desktop-bridge` 使用正式隔离窗口验证完整错误字段/成功值；`pnpm test:composer-input` 经过 Chromium IME/input 验证受控草稿、光标与焦点。 |
| Thread 草稿与输入历史 | `pnpm test:camp-open-projection` 验证页面重挂后本地草稿；公共/单聊的上下键、零历史请求、原草稿、Undo 与 Pending 使用下面的 input history 筛选。 |
| 当前指标 | `pnpm test:execution-metrics-ui` 检查可见、隐藏恢复、迟到终态用量与 Context 换代；`ROVAI_KEEP_EXECUTION_METRICS_FIXTURE=1` 保留报告。真实数值与 SQL 各有独立验证。 |
| 智能体目录行与启动设置 | `pnpm test:settings-workspace` 验证隔离设置页中的启动配置保存、失败反馈和单次请求回执。凭据及持久化的 Core 测试见[原生配置与凭据](testing-adapters.md#原生配置与凭据)。 |
| Runtime 模型选择器 | `pnpm test:runtime-model-picker` 验证队员页/训练营的默认值、搜索、IME、错误与迟到响应；`ROVAI_KEEP_RUNTIME_PICKER_FIXTURE=1` 保留截图。自选 `ROVAI_RUNTIME_PICKER_FIXTURE` 必须是系统临时根下、已存在且以 `rovai-runtime-picker-` 开头的独立绝对目录。 |
| 通知、单聊与审批 | `pnpm test:notification-attention`、`pnpm test:single-chat-pending`、`pnpm test:approval-dock` 分别覆盖可见确认/静默、回执与导航隔离、原生选项/键盘与焦点。单聊精确定位用 `node --test scripts/lib/single-chat-panel.test.mjs`。截图开关为 `ROVAI_KEEP_NOTIFICATION_FIXTURE=1`、`ROVAI_KEEP_APPROVAL_FIXTURE=1`。 |
| 成员 Fast | `pnpm test:camp-fast-layout` 验证双入口和绑定切换、保存失败保留与打开页面零资格查询；`ROVAI_KEEP_FAST_FIXTURE=1` 保留截图。 |
| Skills 与 MCP | `pnpm test:capability-workspace` 挂载生产页面，覆盖原生文件阅读、失败恢复、逐队员配置和 MCP 凭据编辑。[夹具说明](../../scripts/fixtures/capability-workspace/README.md)。 |

```bash
node --test --test-concurrency=1 --test-name-pattern='input history' scripts/lib/camp-open-projection.test.mjs scripts/lib/single-chat-panel.test.mjs
```

## 打包 App 验收

以下命令使用已打包 App 和隔离 `userData`，不调用模型：

```bash
pnpm package:mac
pnpm accept:memory-ui
pnpm accept:member-avatar-ui
pnpm accept:member-lifecycle-ui
pnpm accept:notification-ui
pnpm accept:sidebar-ui
pnpm accept:structured-mentions-ui
pnpm accept:task-card-ui
```

fixture、截图、窗口尺寸和直接调用 capture 脚本的方法见
[桌面 UI 验收](ui-acceptance.md)。

侧栏可见窗口可独立运行 `ROVAI_SIDEBAR_ACCEPT_SCOPE=navigation-windows pnpm accept:sidebar-ui`。
它复用同一隔离 packaged App/Core fixture，覆盖 5 → 15 条、收起重开、第八条改名/删除补位、快速对话、
项目置顶迁移、重启及双主题小窗口；等待 Core ready 并明确模拟前台。默认 `all` 保留完整菜单/设置/确认
Dialog 验收，专项结果不能替代默认全套结果。

`accept:v0.16`、`accept:v0.17` 等带版本号的聚合命令属于历史版本验收入口，不是常青
日常门禁。其精确断言、Migration 版本和证据应从对应版本实施文档或测试源码读取。

## HTML 预览 HTTP 链路

`pnpm test:html-preview` 使用共享 HTTP 核心、正式 FilePreviewProvider/Pane、桌面文件能力适配和普通 Chrome
分别验证 History 初始化、query 内部画布、依赖加载及错误诊断。服务路径和访问矩阵由 `packages/html-preview`
Vitest owner 负责，窗口/代际释放由 Main 既有 service owner 负责，文件布局与查找继续归 `test:file-preview-layout`。

所有浏览器使用临时绝对 userData/profile，Electron 不启动 Core 或 Runtime，不访问日常 Skill 文件目录。
`ROVAI_TEST_CHROME` 指定普通 Chrome 路径；缺失时该项标记未运行，不能宣称跨端验收已通过。
`ROVAI_HTML_HISTORY_SAMPLE` 和 `ROVAI_HTML_CANVAS_SAMPLE` 可提供两份独立原稿，测试仅复制、核验摘要并验证实际正文与
子画布联动；`ROVAI_KEEP_HTML_PREVIEW_FIXTURE=1` 保留临时资源和截图。详见
[v1.58 记录](../versions/v1.58/html-preview-http.md)。

### Web 标签页恢复

续期的时间边界由 `rovai-web::auth` 既有生命周期 owner 和 `apps/web/src/client.test.ts` 使用可控时钟验证，
不等待 30 天，也不提供生产调时接口。`authentication_reopen_preserves_renewals_and_never_resurrects_revocation`
拥有私有认证文件的写失败、重开和撤销竞争；最小命令为 `cargo test -p rovai-web --lib auth::tests`。
真实 Desktop Host/Server 重启扩展既有 HTTP/entry 测试，浏览器进程重开与双标签页由恢复 smoke 验证。

`apps/web/src/client.test.ts` 拥有 Bearer/proof 恢复、复制材料 fork、过期重登及原命令恢复；`navigation-history.test.ts` 拥有浏览器历史适配的拒绝、刷新与跨 Desktop 上限的浏览器历史。现有 `host-web.test.mjs` 扩展真实 HTTP resume/fork 归属校验，现有 Rust Session 生命周期测试扩展 fork 继承到期时间、独立撤销与撤销后拒绝，不另建 SQLite fixture。

构建 Host 与 Web 后，`node scripts/smoke-web-recovery.mjs` 运行真实 Host/生产 Web/隔离 Chrome 验收；只使用独立数据和默认队员，不调用模型。

入口通过一次性 fragment 票据自动登录，检查立即清理地址、StrictMode 仅兑换一次、票据不进入恢复存储，以及刷新后原身份和草稿、复制标签页隔离；
场景并行利用票据有效窗口后等待真实 120 秒到期并核对拒绝，整个 smoke 至少约两分钟。输出位置可用 `ROVAI_RECOVERY_OUTPUT` 指定。
票据过期、替换、关闭／轮换和消费竞争的确定性输入矩阵扩展 Rust `auth` 的既有 Session 生命周期 owner，不新增 Core fixture。

默认队伍回归由 `apps/web/src/preferences.test.ts` 覆盖浏览器本地旧值不遮蔽 Host、保存合并与迟到失效请求；
既有 `scripts/lib/host-web.test.mjs` owner 覆盖本机/HTTP 双入口、一次性导入、并发字段保留、重启及损坏记录。
`pnpm package:mac:daily` 后，`node scripts/smoke-web-preferences.mjs <输出目录>` 验证实际 Main 的旧偏好导入、
Web 通用设置回显、跨端保存、创建弹窗默认勾选、一键 Pending 创建和刷新。脚本创建独立 userData/Skill/MCP 与 Chrome profile；
仅 Runtime 可用性使用浏览器响应夹具，以免触发真实模型或修改用户 Runtime 配置。持久设置与 Thread 创建仍走实际包内 Host。
截图通过正式主题选择控件切换日夜，并验证新建按钮中性色。该证据不代替真实 Runtime、Windows 或第二实体设备验收。

真实 HTTP owner 验证本机签发与 HTTP 兑换接线、双客户端竞争、旧票据撤销，以及公共操作不能签发票据。
Windows 平台实测独立记录，不能由此 macOS 浏览器结果推断。

---
document_type: development-guide
authority: renderer-regression-routing
last_updated: 2026-12-12
---

# Renderer 与桌面交互回归

先按改动选择生产组件夹具。打包 App 或 Chrome 的隔离目录与截图操作见[桌面 UI 验收](ui-acceptance.md)，启动 Core/Runtime 前遵守[本地隔离](local-workflow.md)。

## 按改动选择夹具

| 改动 | 命令与必需条件 |
|---|---|
| 新对话 | `pnpm test:member-creation` 验证草稿恢复、首发和默认队员保存与撤销。`pnpm test:run-presence-ui` 验证托盘交互与布局。 |
| 关窗、托盘、历史导航 | `pnpm test:window-close`、`pnpm test:windows-close`。Windows 实机覆盖原生 Tray；导航跑 `pnpm test:navigation-shell`、`pnpm test:startup-presentation` 和 desktop-navigation/window-navigation 定向 Vitest。 |
| 对话消息、选文与锚点 | `pnpm test:message-quotes`、`pnpm test:message-anchors`。争用系统焦点的 Electron 夹具顺序执行。 |
| 消息宽度与窗口缩放 | 安装 Chrome 后运行 `node --test scripts/lib/agent-message-width.test.mjs`，核对消息替换和窗口缩放后的宽度。 |
| Desktop 与 Web 共享项目 | macOS、Chrome、Debug Host 和桌面构建就绪后，运行 `ROVAI_REQUIRE_ELECTRON_INTEGRATION=1 node --test scripts/lib/host-project-list-live.test.mjs`。 |
| 远程连接设置 | macOS 上用同一构建运行 `ROVAI_REQUIRE_ELECTRON_INTEGRATION=1 node --test scripts/lib/desktop-remote-access-live.test.mjs`，核对本机端口与自启。 |
| 更新页语言 | `pnpm test:release-notes-ui`，`ROVAI_KEEP_RELEASE_NOTES_FIXTURE=1` 保留截图。 |
| 队员运行配置、可折叠分栏 | `pnpm test:member-runtime-apply`（`ROVAI_KEEP_MEMBER_RUNTIME_APPLY_FIXTURE=1` 保留截图与记录）；队员列表用 `node --test scripts/lib/member-editor.test.mjs`，底部执行台用 `pnpm test:execution-avatar-rail`。 |
| 飞书与钉钉扫码 | `pnpm test:feishu-login`、`pnpm test:dingtalk-login`。飞书可用 `ROVAI_FEISHU_LIVE_PROBE=1` 另测匿名 init/poll；两者的受控夹具均须与真人扫码、Bot 发布分开记账。 |
| 附件下载与保存 | `pnpm test:attachment-download-ui` 验证生产卡片、取消/重试与虚拟列表。原生保存由 `attachment-save.test.ts`、`pnpm test:desktop-bridge` 和 Linux 窗口验收覆盖。 |
| 定时任务详情与列表 | `pnpm test:automation-splitter`（`ROVAI_KEEP_AUTOMATION_SPLITTER_FIXTURE=1` 保留截图）；跨窗口操作、排序筛选和到期状态用 `pnpm test:automation-list`。 |
| 撤回与重新编辑 | `pnpm test:message-reedit-ui` 验证真实浏览器存储、回执恢复、跨窗口与编辑草稿。`ROVAI_REEDIT_OUTPUT` 指定 HTML、截图和报告目录。 |
| 执行占位与长历史 | `pnpm test:run-presence-ui`，用 `ROVAI_PRESENCE_UI_OUTPUT`、`ROVAI_HISTORY_UI_OUTPUT` 分别保留报告。真实系统中文 IME 在隔离可见窗口用 `?pure=1&historyScale=1000` 手工验证输入与 32ms Run 局部刷新。合成字符只验证自动化路径。 |
| 消息图片与灯箱 | `pnpm test:image-gallery` 验证真实解码、首次读取失败、刷新失败保留旧图、成功替换和键盘操作。 |
| Markdown 表格复制 | `node --test scripts/lib/markdown-table-copy.test.mjs`，`ROVAI_TABLE_COPY_OUTPUT` 保留报告；覆盖消息和预览、HTML/TSV、宽表、键盘与失败重试。 |
| 记忆 | `pnpm test:memory-workspace-ui` 使用受控 transport；`pnpm test:memory-web-ui` 使用隔离真实 Host/Web，先构建对应产物，可用 `ROVAI_HOST_BIN`、`ROVAI_WEB_UI` 指定。分别以 `ROVAI_MEMORY_UI_OUTPUT`、`ROVAI_MEMORY_WEB_OUTPUT` 保留截图。持久化、重开与复核设置用打包 App 的 `pnpm accept:memory-ui`。 |

支持 `ROVAI_TEST_CHROME` 的夹具可显式指定 Chrome。缺少所需浏览器时应记录哪些断言未运行。
Linux 原生保存验收运行 `xvfb-run -a dbus-run-session -- pnpm test:attachment-save-linux`，在独占的 Xvfb display 以 GTK 3 和真实键盘验证确认/取消。须安装 openbox、scrot、xdotool、x11-utils、python3。非 Linux 的跳过结果不构成 Linux 证据。
PR 涉及 Node 范围时，CI 运行 Chrome 附件下载、定时任务列表与 Linux 原生保存，上传附件验收目录。其他窗口夹具按改动单独运行。[CI 工作流](../../.github/workflows/ci.yml)

## Electron 隔离世界回归

接入 [Electron 能力探针](../../scripts/lib/electron-sandbox-capability.mjs)的夹具在 macOS 启动 Chromium 前执行 `sandbox-exec`。仅当退出码 71 且错误匹配嵌套 sandbox 的 `sandbox_apply: Operation not permitted` 时，本地允许标记 `BLOCKED` / skipped，业务断言记为未运行。其他错误直接失败。Linux 跳过这项 macOS 探针。

在普通 macOS Terminal 运行 `ROVAI_REQUIRE_ELECTRON_INTEGRATION=1 pnpm test:desktop-bridge` 可强制验收。该环境变量和 `CI=true` 均把上述阻断记为失败。用 `pnpm test:electron-sandbox-capability` 核对能力分类。

隔离的生产交互夹具使用临时绝对 `userData` 和受控数据。普通 Linux 无显示器环境运行 `xvfb-run -a pnpm <script>`。集成命令为 `pnpm test:desktop:integration`，成员见 [package.json](../../package.json)。单个页面夹具不能证明 Core 持久化、真实模型或原生窗口行为。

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
| Runtime 模型选择器 | `pnpm test:runtime-model-picker` 验证队员配置与首次引导中的默认值、搜索、IME、错误与迟到响应；`ROVAI_KEEP_RUNTIME_PICKER_FIXTURE=1` 保留截图。自选 `ROVAI_RUNTIME_PICKER_FIXTURE` 必须是系统临时根下、已存在且以 `rovai-runtime-picker-` 开头的独立绝对目录。 |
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

[v0.16](../versions/v0.16/implementation-plan.md) 和 [v0.17](../versions/v0.17/implementation-plan.md) 的[原始验收命令](https://github.com/murray17/rovai-ai/blob/f8252ad78bffa8bb1c7355ad1d88a55f129334f5/package.json)使用旧测试名，部分过滤条件在当前代码中匹配零项。日常回归按 [Core 测试指南](testing-core.md)选择测试与特性。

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

| 层级 | 入口与断言 |
| --- | --- |
| 认证生命周期 | `cargo test -p rovai-web --lib auth::tests` 用可控时钟验证续期边界、票据过期/替换/轮换和单次消费。认证文件写失败与重开、撤销竞争、fork 继承到期时间及独立撤销须持久化验证。 |
| Web 客户端 | `apps/web/src/client.test.ts` 核对 Bearer/proof 恢复、复制标签页 fork、重登与原命令恢复；`navigation-history.test.ts` 核对浏览器历史拒绝、刷新及超出桌面上限的记录。`apps/web/src/preferences.test.ts` 验证本地旧值不遮蔽 Host、字段合并及失效请求。 |
| 真实 Host HTTP | `scripts/lib/host-web.test.mjs` 验证本机签发与 HTTP 兑换、公共操作不能签发、双客户端竞争、票据撤销、resume/fork 身份，以及默认队伍的双入口写入、并发保留、重启、旧偏好导入和损坏记录。 |

在 macOS 安装标准位置的 Google Chrome，运行 `cargo build -p rovai-host` 与 `pnpm build:web` 后执行 `node scripts/smoke-web-recovery.mjs`。脚本使用隔离 Host、浏览器 profile 与默认队员。核对 fragment 票据立即清理、StrictMode 仅兑换一次、票据不入恢复存储、原身份与草稿恢复、复制标签页隔离及 Host 重开。脚本等待真实票据到期，至少约两分钟；证据目录用 `ROVAI_RECOVERY_OUTPUT` 指定。

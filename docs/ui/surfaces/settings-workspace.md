---
slug: "settings-workspace"
primary_target: "apps/desktop/src/renderer/src/SettingsPageHeader.tsx"
related_targets:
  - "apps/desktop/src/renderer/src/GeneralSettings.tsx"
  - "apps/desktop/src/renderer/src/AppearanceSettings.tsx"
  - "apps/desktop/src/renderer/src/ShortcutSettings.tsx"
  - "apps/desktop/src/renderer/src/shortcut-settings.css"
  - "apps/desktop/src/renderer/src/NotificationSettings.tsx"
  - "apps/desktop/src/renderer/src/RebuiltSkillsSettings.tsx"
  - "apps/desktop/src/renderer/src/McpSettings.tsx"
  - "apps/desktop/src/renderer/src/AboutUpdatesSettings.tsx"
  - "apps/desktop/src/renderer/src/RuntimeStartupSettings.tsx"
---

# Settings workspace surface brief

[通用](#通用) · [快捷键](#快捷键) · [外观与提醒](#外观与提醒) · [Skills and MCP](#skills-and-mcp) · [智能体与诊断](#智能体与诊断) · [Runtime 启动](#runtime-startup-settings) · [关于与更新](#关于与更新)

## User goal

Configure application behavior and capabilities while preserving a clear distinction between saved
preference, detected availability, editable source and current effective state.

## Shared composition

Settings replaces the common 270px App rail with the grouped settings navigation defined by
[`app-shell-navigation.md`](../components/app-shell-navigation.md). Below the brand row, Back to App
is the only fixed control. The category list follows without a divider and scrolls as one column.
Its stable gutter sits in the rail's right padding, keeping rows aligned with Back to App. The thumb
is hidden at rest and shown only while the pointer hovers over the rail or a control in it has keyboard
focus. The content scrollbar track starts below the window drag strip and ends 8px above the lower
window corner. Form and table pages share a centered content track up to 980px wide. Their settings
panels reserve scrollbar space so the left edge stays aligned when switching between pages.

Every category uses the shared borderless header, a direct title/description and page-specific actions. Appearance,
Reminder and Agent Runtime use a solid content plane without a decorative top edge, gradient wash or
header divider. The Agent Runtime catalog uses one quiet surface with individually raised rows.
General, Notifications, Channels,
Diagnostics and About use open content rows and fine separators instead of nested gray containers. Skills and MCP instead use the capability library/detail composition below; other categories do not add a second navigation column or page-sized outer card.

Controls follow [DESIGN.md](../../../DESIGN.md#colors), including checkboxes and Portal menus.
Selection uses a quiet fill and neutral text without a left stripe; status/provider colors keep their meaning.
Off switches retain a white thumb. Member Runtime configuration selects retain their dedicated tokens.
Appearance keeps its reading previews. Its zoom selector and
shortcuts share the Chrome desktop presets defined by the theme contract below.

All categories implement Loading, Empty, Partial, Error, Disabled, Submitting and Recovery while
retaining the header and navigation. A save, import, repair or probe failure keeps inputs, selection,
scroll and focus.

## 归档

普通会话从侧栏会话行的「⋯」菜单归档，使命从看板卡片或列表行的操作菜单归档。
「设置 → 归档」保留页面标题和说明，沿用设置页的 980px 居中栏宽。类型标签、项目多选和搜索共用一条工具栏。
窄屏将筛选与搜索放到标签下方。会话和使命共用搜索词及项目条件，当前类型无匹配时可直接查看另一类型的匹配记录。
列表按项目分组，使用文件夹图标和圆角边框。每行标题下方显示最后可见消息时间，右侧提供描边的「取消归档」按钮和删除图标。
结果查询、计数、恢复和首次删除受理遵循 [Thread Archive v1](../../contracts/thread-archive-v1.md)。

单条归档提示的「查看」选择会话或使命页签，并将本次归档记录和所属项目排在最前。
项目菜单批量归档后的「查看」打开会话页签，只显示该项目。刷新或通过历史再次进入时使用默认项目筛选。
列表后台刷新保留输入、筛选和已显示的完整结果。取消归档后继续留在页面，点提示中的「查看」可打开恢复的记录。
本次操作移除当前焦点所在条目后，焦点移到下一条操作或当前类型标签。删除确认沿用现有使命工作树选项。
可重试的删除失败在原确认框内显示原因并保留用户选择。

归档同时停止该会话或使命的执行。保存当前工作区的草稿后，会话返回新建页，使命返回使命板。
归档记录的标题是普通文本。打开已归档记录的旧链接时，提示可前往「设置 → 归档」取消归档。
列表按 Thread ID 分页读取，取齐后在本机筛选、计数和按项目分组。

## 通用

On fine-pointer desktop layouts wider than 760px, General uses a 22px page title and 14px section headings.
At 1100px and above, use a 140px heading column and a 22px gap to the content. Vertically center the
language heading alongside its segmented control. Pair each new conversation
default and lead label with its control. Save actions, status and project overrides span the full content width.
Below 1100px, stack headings and fields. Keep these rules local to General.

Both “启动后打开” cards keep the page background (`--home-surface`) when selected or hovered.
The selected card uses a filled radio dot and a neutral `--line-strong` border. Hovering over the other
card strengthens only its border to `--line-strong`. Keep both descriptions and the card dimensions unchanged.

General owns stable startup location, world-map availability and window reset. Windows Desktop also owns the local
close-behavior selector (ask every time / system tray / quit); its close dialog and remembered choice share Main authority
under [Windows Window Close v1](../../contracts/windows-window-close-v1.md). macOS and Web expose neither this selector nor a tray. Stable choices commit immediately through the
narrow Desktop bridge. The App does not expose or enable an OS login-start item on either supported
platform. General does not add hidden/background
launch, recovery or update policy. Hiding an already open Windows window is separate from startup policy.

The shared General page receives its preference API explicitly from either entry. The general Team and
Lead come from the existing Core-owned creation preferences. Project-specific defaults are stored on the client.
Web stores client presentation preferences; window reset and Host browser-access administration remain injected Desktop
capabilities. Web does not fall back to a native global. [Remote Connection](../host-remote-connection.md)
owns Host management and the current browser connection.

New-conversation defaults follow [Team workspace](../components/team-workspace.md):
choose Team or Custom; Team shows a compact summary, Custom exposes teammate and Lead pickers.
The teammate menu uses portraits, names and selection marks, with search above eight candidates.
The roughly 320px Lead picker shows portrait, name and role; search appears above eight selected members.
Bound menus to the available viewport. Invalid members remain recognizable and cannot become a new Lead.
Keep the local error/save row with the shared save icon and “保存”. Draft validation feedback appears after an edit.
An untouched invalid configuration has an empty status beside disabled Save. A valid saved configuration shows “已保存”.
The collapsed project list uses the same participant picker as the empty conversation. Removing a row
restores the general default. A project menu can open General at its row.

The 会话 section appears immediately after 新对话 and before 窗口. Its rows are ordered
自动打开执行台, 会话任务, 记忆, 世界地图. The first three rows show only the title, a question-mark help
button and the switch. Reuse the existing hover/focus/click help with Escape and outside dismissal;
help interaction must not toggle the switch. 自动打开执行台 explains
“发送消息后，或进入有队员正在执行的会话时，自动展开执行台。”; 会话任务 retains
“在所有会话中提供任务面板和队员任务工具；关闭不删除已有任务记录。” in its help.
世界地图 keeps “在对话中显示地图视图及切换入口。” beneath its title without an additional help button.

Execution auto-open uses the client-local general preference `executionConsoleAutoOpen`, default false.
The [preference reader](../../../apps/desktop/src/shared/general-preferences-model.ts) preserves the saved
boolean from schema 8 onward. Valid schemas 1–7 default to false and keep other recognized choices.
Invalid records remain recoverable and are not overwritten. Desktop Main serializes private writes; Web stores the choice in its existing scoped
presentation record. Save failure preserves the last saved switch value and reports the error in its row.
Desktop, Web and Mobile show the same enabled switch, help and save feedback without a viewport-based visibility condition.
All three can turn it on or off and save the same client-local preference. The value controls submitted-Run navigation
and running-Run entry on Desktop and wide Web; Mobile always remains manual regardless of the saved value.
Full behavior belongs to [execution auto-open](../components/conversation-execution.md#自动打开与初次定位).

World-map availability remains in this section.
Read the saved availability; a profile without preferences starts disabled. Changes commit immediately.
The row does not repeat the default as a badge, add a
current-effective summary or add a conversation-page preview action. Turning it off forces Thread reading
surfaces back to the timeline and removes the entire 会话 / 地图 switcher and map route controls. Do not
retain a disabled entry, explanatory popover or settings shortcut. Conversation find remains available
independently. Re-enabling the setting restores the switcher without opening the map automatically.
Preserve the established 启动 and 新对话 composition. The 窗口 reset row uses one quiet raised surface,
including in Porcelain Day where it reads as a white support card.

## Rovai 长期记忆

通用 → 会话的 Memory 开关标题为“记忆”，使用 Core 权威 Provider，位于会话任务之后，复用同一标题、问号帮助和开关行。
帮助为“允许队员读取并形成 Rovai 的长期记忆。关闭后暂停记忆访问与管理，已保存数据保留。”，并说明
“已进入当前对话上下文的内容仍可能保留。”读取失败显示“无法读取长期记忆设置，请重试。”，
不以关闭态代替未知；保存状态及重试沿用 Task 交互。关闭其他客户端也会同步；不停止对话或发送会话提示。
领域与快照边界见 [Memory Capability v1](../../contracts/memory-capability-v1.md)。

## 快捷键

Desktop places 快捷键 immediately after 外观 in settings navigation. Use the shared borderless header,
centered 980px content track, theme tokens and neutral dialog. Group side headings organize single-row fields
into 会话工作区, 输入, 应用与导航 and 查找与文件; compact widths move headings above their rows.
Keep this an open settings surface without search, system/edit groups, a separate side-button chooser
or a file-reload action. Follow [快捷键设置](../components/shortcut-settings.md).

Binding fields are transparent at rest and reveal their boundary and input surface on hover or keyboard
focus; inner keycaps remain visible. Clicking the right-hand field starts inline recording of a keyboard
combination or an actual mouse side button. Initially show only “请按下快捷键”; validation and conflict
feedback appear when needed. Keyboard and side-button bindings remain visible together, each with its
own clear action.

Keep failed candidates, local error feedback and scroll position in the same row. After saving or
clearing, restore the current row's binding-entry focus only if the user has not moved elsewhere.
The send-mode row controls whether plain Enter sends or inserts a line break. The platform primary modifier
plus Enter sends in either mode. Desktop public and single-chat send buttons keep the selected
combination in the native title and accessible name, without
permanent composer instructions. Restore-all uses the existing neutral confirmation dialog. Exact
platform validation, binding and persistence semantics belong to
[Desktop Shortcuts v3](../../contracts/desktop-shortcuts-v3.md).

## 外观与提醒

[AppearanceSettings](../../../apps/desktop/src/renderer/src/AppearanceSettings.tsx) uses a centered 980px track.
The header distinguishes the saved preference from the resolved palette. The [theme registry](../themes/README.md#配色)
defines the six choices. [Reading and display preferences](../themes/README.md#外观与阅读偏好) define font sizes,
density, zoom presets, reduced motion and persistence.

- **界面主题** uses whole-card radio labels with a 16:9 thumbnail, localized name, selection outline and check.
  Reuse the same workspace geometry for all previews. Follow-system shows a diagonal day/night split.
  Each fixed thumbnail keeps its own palette. Use six columns, three at container widths up to 900px and
  two up to 420px. Preserve arrow-key navigation and the shared focus treatment.
- **文字与阅读** places controls beside a bounded preview with synthetic conversation, document and code examples.
  Valid edits and stepper changes update the preview without moving focus. Preserve intermediate input until
  blur or Enter. Preview tabs use roving focus with ArrowLeft/Right and Home/End.
- **显示与动效** shows saved zoom values even between desktop presets. Web explains browser zoom in the same row.
  Reduced motion offers 跟随系统 and 始终减少 with a replayable file-tab example.

Apply edits immediately and keep focus during rapid changes. Report degraded preferences, keep unsaved changes
on failure and offer retry. Restore defaults affects appearance only.

Reminder settings control only accepted transient heads-up categories. The production Renderer does
not mount the persistent notification drawer, global bell or unread total; the Core notification read
model stays durable while the visible controller uses only a lightweight high-water baseline.

Notification settings use one master switch and three business-object groups: 会话, 使命, 任务.
Conversation contains 待审批、提到你、本轮完成、单聊回复、执行未完成. Mission contains 使命需要你 and
使命状态变更; Task contains 任务状态变更. Task status is default-off with completed/blocked/cancelled selected;
Mission status is default-on with completed selected. Status choices expand inline and persist with the same CAS save.
Conversation spans the two left rows on wide layouts; Mission and Task stack on the right. Stack all three below 960px.
Master/category disabling retains values and filters. Save errors restore current values, focus and scroll and allow retry.
The attentive foreground Thread stays quiet for its conversation, Mission and Tasks; leaving does not replay suppressed cards.
Mission needs-you question copy comes only from an explicit source message. Never invent a question or infer it from an @mention.

Notification behavior and exact acknowledgements follow the
[notification contract](../components/notification-center.md); this brief owns settings composition only.

## Skills and MCP

Use a compact left list and right content/configuration pane with a shared full-height 1px divider.
Inherit global splitter appearance; keep each page's width, keyboard behavior and draft lifecycle in its contract.

- [Skills and toolbox](../components/skills-settings.md): native read-only Skills by Runtime;
  toolbox configuration assigns individual teammates. Do not add Library import, revision or delivery-group controls.
- [MCP](../components/capability-settings.md): JSON configuration, local import and teammate assignment.
  Empty libraries use the first-connection guide; failures retain an explicit retry state.

Keep destructive confirmation and recoverable errors in the active pane/dialog. Ordinary controls, selected marks
and Portal content use the current theme action family; secret disclosure and conflict checks follow the MCP contract.

## 智能体与诊断

Missing and authentication-required Runtimes expose a quiet, initially collapsed installation or login
guide inside their catalog row. Only one guide is open at a time. On admitted macOS platforms, Claude
Code, Codex CLI and OpenCode show a primary official installation command, collapsed alternatives with
prerequisites, a launch/login step and a recheck action. Other products and other admitted platforms link
to official instructions; Antigravity links to its download site. Commands are copied, never executed by
the Renderer. Admission remains Core-owned; unqualified, unsupported and pending products gain no action.
List and guide checks share one backend operation that captures fresh discovery inputs before checking
the selected product. Do not issue a separate frontend rescan first. Failed and deferred responses remain
failed/incomplete even when historical availability is retained.
Pending checks preserve focus and the open guide; real status, public failures and retry feedback remain
in the same row. Guide content and download clicks never imply successful installation or readiness.

The Agent Runtime catalog displays Pi Coding Agent as “PI” immediately after Antigravity, matching the member Runtime chooser.

Runtime settings show the user-facing Runtime catalog, which may omit a closed internal identity that
has not completed any product qualification. User-facing states are limited to
checking, available, needs handling, needs login, not installed, unsupported, unavailable and temporarily
unknown. An admitted executable that has been found reads “可用” and can be selected and tried.
Do not append execution-verification explanations or a separate success message after a check; the status
badge carries the result. Failed or deferred checks keep actionable feedback. Do not expose internal
“found/not checked”, fingerprint or
attempt stages. Do not show discovery summaries (source, entrypoint kind, candidate extension, native target
resolution or version probe outcome) in Runtime rows on any platform. Executable paths are editable in the dedicated startup settings page; fingerprint, backoff
and audit remain inside advanced diagnostics.

Catalog versions come from Core `runtimeAvailability.reportedVersion`; no Renderer fallback to an installation snapshot.
A retained version does not mean the latest check succeeded. Do not show placeholders when the version is unknown.
Diagnostics summarizes an unused Runtime with “当前未使用” and the shared availability label when its report supplies a status.
Public Runtime entries follow [Runtime Catalog Boundaries](../../architecture/runtime-catalog-boundaries.md)
across settings, onboarding, teammate selection and monitoring; preserve names on historical records.

Before those machine states, every row consumes the Core-owned Runtime Platform Admission. On Windows,
`not_qualified` renders “Windows 尚未验证” and `unsupported` renders “此平台不支持”; neither state has an
availability probe, install, rescan, selection or execution action. They must not be rendered as not
installed, unavailable, a red health failure or synthetic checking. Diagnostics can show the Core-reported status and reason. A denied Adapter has no machine check.

The catalog heading shows the Core-reported host platform once. Qualified rows show only a reported version as
supporting copy; no version means no subtitle element or placeholder. Never fall back to static “稳定 / 测试 / 实验性”
labels. Keep the 68px minimum row and vertically center either the name alone or the name/version block with the
logo, machine-state badge and action. Expanded guides and failure details may grow the row.

`preview` remains an admitted Product Runtime state, distinct from a Renderer-only `待支持` preview. It enters
normal availability checks, selection, diagnostics and execution. Like qualified rows, its subtitle contains only
the reported version and its badge remains the real checking/available/login/install/error result. Check feedback
and onboarding omit qualification notices; all Runtime surfaces retain actionable machine failures without
Preview, testing, trial or experimental labels. Product visibility and platform qualification follow
[Runtime Catalog Boundaries](../../architecture/runtime-catalog-boundaries.md) and
[Runtime Platform Admission](../../contracts/runtime-platform-admission-v3.md).

Settings never
imports or renders the private native provider file, stored token or native base URL. There is no Rovai-owned
switch that forces Kimi/MiniMax thinking off.

If an existing teammate references an unqualified Runtime, preserve the Runtime/model/permission/parameter
subobject byte-for-byte through unrelated profile edits. Show the frozen values read-only and keep identity,
role, portrait and other unrelated fields editable. Only a Runtime-subobject mutation receives a field-level
platform error; do not block the whole settings save or silently select a replacement default.

“检查状态” targets the selected Runtime and reports Core's result in its row. Startup, rescan and an explicit check use the [Runtime catalog's discovery rules](../../architecture/runtime-catalog-boundaries.md). Opening a page or changing a selection does not start a deep check.

Claude Code and Antigravity explicit-check failures keep the existing machine-state badge and add the safe
public Runtime failure in the same row. The title names the Runtime and follows Core's origin: Runtime returned
an error, incompatible with the current Rovai version, local environment unavailable, Rovai internal error, or
unable to complete. Show the safe summary and optional detail with wrapping; never expose raw stderr, private
logs or a digest. Only `origin=rovai` may use the user-facing phrase “Rovai 内部错误”. Startup shallow version
failures without a public failure keep the existing state copy and last-known-good behavior.

Diagnostics full check is read-only. Summary counts partition all checks into normal, needs attention
and temporarily unknown. There is no “repair all”; each issue has one bounded next step and is
rechecked after action. Normal checks are compact rows with evidence disclosure. No actionable issues is
labeled “无需修复”, including when some checks remain unknown; never call that state fully healthy. v5 export remains allowlisted/redacted and uses an explicit Save Dialog.

Runtime monitoring follows its dedicated [`runtime-monitoring.md`](runtime-monitoring.md) surface
brief. It shares this workspace's borderless header and content track while keeping sparse Usage,
Coverage, clean-break and freshness semantics local to that page.

## Runtime startup settings

The catalog retains its white day content surface, including expanded guides. Remove the dot only from
Runtime status badges. Align status, the four-character action “检查状态 / 安装指南 / 登录指南”, its trailing
refresh or chevron icon, and the settings gear as consistent columns. Settings remain available for installed
and missing Runtimes admitted on the current platform. Preserve actual installation/login guide content.

The startup page reuses the centered 980px content track and an at-most-800px form. Show Runtime identity, program
path with native picker and restore-auto action, the inline check result, then the common-environment JSON editor below. Keep errors
actionable and local; no empty-state explanation, top-right unsaved badge or repeated “next launch”/
“does not change system variables” small print.

“放弃更改” and “保存” remain visible from first load. Both are disabled while clean or submitting and enabled
when values change; save validates rather than requiring a prior manual check. Save failure preserves the
editable values. Discard, successful save and reverting to original values restore the clean state. Known
unauthenticated installs read “已识别程序，需要登录” and remain savable. Switching settings categories retains
the draft; returning to the catalog asks before discarding an unsaved draft. The [Runtime catalog](../../architecture/runtime-catalog-boundaries.md) defines startup checks and persistence.

Draft checks and restore-auto previews read fresh private search inputs. Failed previews must not fall back
to the saved program/version as though it had just been checked. Editing or leaving invalidates older
preview responses. Explicitly reloading common configuration also clears the previous check result and does not run a new check.
A fallback search source retains a local warning without exposing environment values.

The global Back to App and other App exits reuse the startup page's discard confirmation. The leave guard and
dialog remain available when another settings category hides the form; cancel keeps the current category and draft.

### Local startup settings only

Claude Code and Codex expose program path, explicit checks, common environment values and save/discard.
Do not add native login/API connection editors, model mappings or replacements for removed fields.
Native login/install guides remain in the Runtime catalog; existing native files stay untouched.

Save ends from its local receipt and shows “已保存” in the shared member-editor footer status slot: muted text
on the left, with save/discard actions on the right. Do not reuse the green Runtime check-result style. It does not call parent reloads, native observation or
runtime checks. Preserve failed drafts and field conflict recovery. The [Runtime catalog](../../architecture/runtime-catalog-boundaries.md) defines the local configuration boundary.

## 通用环境变量

智能体的启动设置在程序路径下提供紧凑 JSON 编辑器“通用环境变量”，沿用原保存和放弃操作。
标题旁的 ? 支持 hover、键盘 focus 和触屏点击，说明为“用于在不同队员之间共享一些配置变量。”；Escape 可收起。
不增加使用人数入口、继承/覆盖数量、模式选择器或密钥管理弹窗。所有值直接显示，不保留显示／隐藏密钥或 `<saved>` 标记。
不添加常驻编辑说明；空配置只显示 JSON placeholder `{ "VARIABLE_NAME": "value" }`，示例不写入草稿或保存值。
输入不改写草稿，保存成功才展示字符串形式。
由队员进入时使用具名返回入口，保留其草稿和位置；直接进入保留原返回。精确数据规则见
[Runtime Launch v69](../../contracts/runtime-launch-and-verification-v69.md)。

## 关于与更新

About & Updates belongs to the Support group and uses the shared centered 980px content track. Product identity
and the installed version share the top row with the primary action. The status below includes any failure reason,
installation detail or downloaded version’s latest check result. Keep the 34px mark, compact 19px product name and shared theme actions.
Release notes follow immediately, with explicit version numbers in the keyboard-accessible tabs (or one
version label without a candidate), publication date and 13px prose. Do not repeat the release title below
the version selector. Check history follows the notes, collapsed initially with fixed-width fact labels.
The first viewport keeps the installed version and the primary action visible. Desktop-hosted Web stays
read-only, and Server retains its reconnect recovery and exact release links.

Packaged Main checks the official stable `murray17/rovai-ai` GitHub Release channel five seconds after the
first window load. Automatic checks continue after download. They wait six hours after success and one minute
after the first failure, doubling on consecutive failures up to six hours. Only explicit user actions start
download, installation and restart. A manual page check alone creates no global reminder or new timer.

On Desktop, a downloaded release offers “安装并重启” and “重新检查”. Under the downloaded version, show the
latest check time and whether this version is current or still installable after a failed check. Background checks
keep installation available. A manual recheck shows the checking state even when joining a background check.
The same candidate stays ready without a reminder. A different available candidate replaces the install action
with “下载更新”. If the running version is current, clear the candidate and show “当前已是最新版本”.

The global reminder borrows the quiet footprint of collaboration-complete attention as a non-modal 340px
surface at the lower right with the target and current versions.
It uses the [shared action hierarchy](../components/app-shell-navigation.md#通用操作提示) for “查看更新内容”
and “下载更新”, with a close button to dismiss the reminder. It has no focus grab or timeout. Do not stack it
with ordinary heads-up, dialogs, onboarding, shutdown or the same release already open in About.
Main owns the prompt generation and exact dismissal in memory, independently of Notification Episodes.
The release badge remains available after dismissal and the next automatic check may create another generation.

The ordinary Settings footer keeps its remembered-section behavior. When an actionable release exists, a
separate focusable badge beside Settings deep-links to About without overwriting `lastSettingsSection`; the
About row inside Settings repeats the badge as non-interactive status. The ordinary badge is a transparent
34px target with 11.5px text; Settings status uses 11px text and an independently sized inline layout, never
the navigation icon's 22px slot. Failure labels state download/install failure; retry belongs to the page.
Narrow English rails may put the update entry on its own row. Available, checking/downloading,
ready/installing and failed states use different icon/copy and accessible names, not color alone.

The page keeps the installed version visible through idle, checking, available, downloading, up-to-date,
ready-to-install, installing and recoverable check/download/install failure states. Its bundled, version-matched
release notes and publication date remain visible offline after an install. A known newer release is a separate fact and remains visible
when a later check fails. When a newer release exists, the page defaults to its notes and offers keyboard-accessible
tabs to switch between new and installed versions; the switch does not start a network request. The update
shortcut focuses the notes heading and scrolls only as far as needed to reveal it, preserving nearby actions. An absent source has
an explicit empty state. A duplicate first version heading is removed only from the display copy; long notes scroll
within a bounded region, and all notes use the shared safe Markdown renderer. Renderer receives no remote HTML, local
installer path or updater credential.

更新日志正文跟随当前界面语言即时切换，中文与英文不并列重复展示。保持当前/新版本 tab 选择，
不增加语言选择器、额外请求或冗长提示。历史无标记说明保留完整原文；缺少当前语言则显示一个
可用语言版本，全空或歧义格式保留全文。[App Update v9](../../contracts/app-update-v9.md) 沿用既有的分段、
隐藏空容器准入、回退与文档级链接和完整脚注规则。组件职责见
[更新架构](../../architecture/desktop-app-updates.md#多语言发布与展示)。最终仍通过共享
`SafeMarkdown`，不改写发布快照；语言变化不重挂载页面或改变更新资格。

Downloading shows one visible percentage beside the progress bar, transferred/total bytes and speed;
the disabled primary action says only “下载中…”. It does not block navigation or
ordinary App use. Repeated download requests visibly remain one operation. Download completion changes the
primary action to “安装并重启”; `ready_to_install` never quits by itself. A synchronous install failure leaves
the App and Core usable and offers retry. Fixed GitHub Releases/support links appear only when the updater is
unavailable or an in-App download failed; network and invalid-release failures do not offer an unverified
installation handoff. Main stages the updater before entering the existing controlled-shutdown boundary.

## Inheritance and hard boundaries

Inherit root [`DESIGN.md`](../../../DESIGN.md), theme and accessibility contracts. This brief does
not change Shell persistence, Runtime probing, Skill/MCP authority, secrets, diagnostics redaction or
Core projection semantics.

---
document_type: implementation-proposal
version: v1.72
authority: proposed-ui-upgrade-read-failures
status: accepted
revision: 4
last_updated: 2026-12-01
---

# UI 升级第二批：读取失败统一卡片与分段控件 R4

起因：设置页、团队页的读取失败有八种画法（粉底红色竖线、米黄底、粉色小框、大块粉色卡片、红字描边按钮……）；
分段切换控件有三种画法，界面语言还用了无障碍基线禁止的焦点外框。本文统一这些控件的外观，并修正团队首读失败的空状态和 MCP 重读后的错误提示。

- 基线：`origin/main@4003de929`，分支 `rovai/ui-upgrade-r2`。下文行号以基线为准，实施前用 `rg` 重新定位。
- 本机交互稿：`docs/prototypes/ui-upgrade-r2-20261130/`（Git 忽略，只作效果参考，不是验收依据）。

## R1 → R2

R1 设想删除六处页面级读取错误、改为一直显示加载状态，并在后台回到 ready 时整页重挂载补读。评审指出：后台在线时单项读取
也会失败（Host 429 `request_capacity` 时团队读取失败而连接保持在线；记忆偏好缺行只影响记忆，现行合同要求显示不可用并提供重试），
删掉提示会让用户失去恢复入口；整页重挂载会丢团队编辑与 MCP JSON 草稿。R2 因此：

- 不删除任何读取失败提示，八处全部保留原因与「重试」，只统一为一张卡片；
- 不做自动重读，卡片上的「重试」就是恢复入口；
- R1 的「执行者彻查」随删除一起取消；
- 补上团队首读失败的空状态问题和已选语言的焦点反馈。

## R2 → R3

评审确认团队首读与界面语言焦点通过，另补两处：

- MCP 已有配置时刷新失败，卡片没有「重试」，且下一次读取成功后旧错误仍在（2.2）；
- 「阅读疏密」漏了键盘焦点样式，§1.3 焦点规则覆盖三组分段控件（2.4）。

## 1. 规则（规范性）

### 1.1 读取失败卡片

页面或区域的读取失败统一呈现为一张卡片，内容仍是各处原有的文案与重试动作：

- 中性白底（`--surface-raised`）、1px `--line` 边框、圆角 8px、内边距 10px 12px，不用粉底、米黄底或左侧竖线；
- 左侧 16px `--danger` 叹号，垂直居中；
- 有标题时标题 13px / 600、原因 12px `--muted`；只有一句时 12.5px 正文色；
- 右侧 28px `--surface-muted` 浅灰「重试」，悬停或键盘聚焦为 `--surface-hover`；
- 各处原有外边距与位置不变。

同一容器里的操作失败（MCP 操作、记忆保存、Skill 正文）沿用同一元素，因而一并变成卡片外观，文案和行为不变。

### 1.2 首读失败不是空列表

列表首读失败时显示卡片与「重试」，不显示「还没有……」类空状态和新建入口；只有成功读到空列表才显示空状态。本次只有团队页存在这一问题。

### 1.3 分段控件

沿用外观「阅读疏密」：

- `--surface-subtle` 轨道、3px 内边距、圆角 6px；
- 选项 28px、12px、圆角 4px，未选 `--muted`；
- 选中项 `--surface-raised` 加 1px `--line` 内描边、正文色。

三组（界面语言、阅读疏密、定时任务筛选）键盘聚焦都不加外框，用底色反馈：未选项聚焦为 `--surface-hover`；已选项聚焦为 `--surface-hover` 加 1px `--line-strong` 内描边，与未聚焦的已选项可区分。

## 2. 改动

### 2.1 标记读取失败元素

给下列元素加 `read-failure` 类，样式只认这一个类：

| 位置 | 元素 |
| --- | --- |
| 设置 · 智能体、队员页「运行」标签 | `BusinessApp.tsx:5403` `ReadIssue` 的 `.inline-error` |
| 设置 · MCP（含删除确认对话框的错误） | `CapabilityWorkspace.tsx:219` `CapabilityError` 的 `.capability-error` |
| 设置 · Skills（执行端、正文）、设置 · 工具箱 | `RebuiltSkillsSettings.tsx:102`、`:114`、`:231` 的 `.rebuilt-skills-error` |
| 设置 · 运行监控 | `RuntimeMonitoring.tsx:317` `.monitoring-state.is-error` |
| 设置 · 诊断与修复 | `DiagnosticsCenter.tsx:255` `.diagnostics-state-error` |
| 设置 · 记忆 | `MemoryLibrary.tsx:760` `.memory-capability-error` |
| 团队 | 2.3 新增的读取失败卡片 |

不改：工具箱详情区保存失败（`RebuiltSkillsSettings.tsx:237`）、通用设置记忆开关下的行内状态（`GeneralSettings.tsx:401`）、
MCP 的 `fileIssue` 与 `permissionIssue` 提示、团队保存栏。

### 2.2 MCP 读取错误单独记录

基线的 `McpSettings.tsx:140-183` 将读取和保存、删除失败记入同一个 `error`。只有首次读取失败时出现重试入口，后续读取成功也会留下旧提示。修订后按以下规则处理。

- `load()` 返回 `Promise<void>`，自行处理读取异常。当前请求失败时只更新 `readError`，成功时更新配置并清除这条提示。过期请求沿用 `generation` 检查。
- 读取失败卡片（`CapabilityError error={readError}`）始终带「重试」。配置文件提示里的「重新读取」也复用同一读取函数。
- 保存或删除发生版本冲突时，补读失败只产生一条可重试的读取提示。保存区或删除确认框继续显示对应的冲突原因。
- 保存、删除等操作失败继续用原 `error`，显示在原位置，不带重读；
- 获得焦点、Core 回到 ready、连接失效时的自动重读沿用现有逻辑，只是改走同一个重读函数。

### 2.3 团队首读失败

`TeamWorkspace.tsx:150-153`：在「正在载入团队…」之后、「创建第一个团队」之前加一个分支——`loadError` 且没有团队、没有草稿时，
在 `.team-first-workspace` 中只显示读取失败卡片（原因 + 「重试」，重试调用现有 `refresh`）；同时删去「创建第一个团队」区块里的
`loadError` 行（`:153`）。已有团队时的刷新失败仍按现状显示在保存栏。

### 2.4 样式

`styles.css` 末尾新增。`.read-failure.read-failure` 与 `button.quiet-button` 用于压过各处原有规则（设置页 `.quiet-button` 规则特异性为 (0,4,0)）；
诊断卡片原有的图标块由叹号替代：

```css
/* Every read failure uses one card: a neutral bordered surface, a danger mark, the reason, and a quiet retry. */
:root .read-failure.read-failure {
  display: flex;
  min-height: 0;
  align-items: center;
  flex-wrap: nowrap;
  justify-content: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  color: var(--ink);
  background: var(--surface-raised);
  box-shadow: none;
  font-size: 12.5px;
  line-height: 1.5;
  text-align: left;
}
:root .read-failure.read-failure::before {
  width: 16px;
  height: 16px;
  flex: 0 0 16px;
  align-self: center;
  background: var(--danger);
  content: "";
  -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round'%3E%3Ccircle cx='8' cy='8' r='6.25'/%3E%3Cpath d='M8 4.75v3.75M8 11.1h.01'/%3E%3C/svg%3E") center / contain no-repeat;
  mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round'%3E%3Ccircle cx='8' cy='8' r='6.25'/%3E%3Cpath d='M8 4.75v3.75M8 11.1h.01'/%3E%3C/svg%3E") center / contain no-repeat;
}
:root .read-failure.read-failure > span:first-child:has(svg) { display: none; }
:root .read-failure.read-failure > div { display: grid; min-width: 0; flex: 1; gap: 2px; }
:root .read-failure.read-failure > span:not(:has(svg)) { min-width: 0; flex: 1; }
:root .read-failure.read-failure h2 { margin: 0; color: var(--ink); font-size: 13px; font-weight: 600; }
:root .read-failure.read-failure p { margin: 0; color: var(--muted); font-size: 12px; line-height: 1.5; }
/* button.quiet-button lifts these rules above the settings panel's own quiet-button styles. */
:root .read-failure.read-failure > :is(button, button.quiet-button) {
  flex: none;
  min-height: 28px;
  margin: 0 0 0 auto;
  padding: 0 12px;
  border: 0;
  border-radius: 6px;
  color: var(--ink);
  background: var(--surface-muted);
  font-size: 12px;
  font-weight: 500;
  text-decoration: none;
  cursor: pointer;
}
:root .read-failure.read-failure > :is(button, button.quiet-button):is(:hover, :focus-visible):not(:disabled) { background: var(--surface-hover); }
.team-first-workspace > .read-failure { width: min(520px, 100%); margin: 48px auto 0; }

/* Segmented choices share the appearance style: a subtle track and a raised selected segment.
   Keyboard focus changes the segment's surface instead of drawing an outline. */
:root :is(.general-language-options, .automation-filter-tabs) { display: inline-flex; flex-wrap: wrap; gap: 0; padding: 3px; border-radius: 6px; background: var(--surface-subtle); }
:root .general-language-options label,
:root .automation-filter-tabs button { min-height: 28px; padding: 3px 10px; border: 0; border-radius: 4px; color: var(--muted); background: transparent; font-size: 12px; }
:root .general-language-options label:hover,
:root .automation-filter-tabs button:hover { color: var(--ink); background: transparent; }
:root .general-language-options label.selected,
:root .automation-filter-tabs button[aria-pressed="true"] { color: var(--ink); background: var(--surface-raised); box-shadow: inset 0 0 0 1px var(--line); }
:root .general-language-options label:has(input:focus-visible),
:root .settings-panel-appearance .appearance-settings-page .segments label:has(input:focus-visible),
:root .automation-filter-tabs button:focus-visible { outline: none; color: var(--ink); background: var(--surface-hover); }
:root .general-language-options label.selected:has(input:focus-visible),
:root .settings-panel-appearance .appearance-settings-page .segments label:has(input:checked:focus-visible),
:root .automation-filter-tabs button[aria-pressed="true"]:focus-visible { background: var(--surface-hover); box-shadow: inset 0 0 0 1px var(--line-strong); }
:root .settings-panel-appearance .appearance-settings-page .segments label { font-size: 12px; }
```

### 2.5 文档

- `docs/ui/components/operation-feedback.md`：读取失败统一使用读取失败卡片（保留原因与重试）；列表首读失败不显示空状态。
- `DESIGN.md` Components：增加 1.1 读取失败卡片与 1.3 分段控件各一条。

## 3. 不改的范围

- 后台不可用的兜底（启动界面、自动重启、恢复界面、`CoreSubsystemNotice`、Web 连接恢复）与任何自动重读机制。
- 关于与更新（更新状态面板，「重试」是该页主操作）、搜索面板行内状态、定时任务操作错误条 `.automation-error`、
  字段校验红字 `.compact-inline-error`、手机端布局、引导页语言选择 `.onboarding-language`。

## 4. 对现有用户的影响

只改界面，数据、偏好和协议都不变。可感知变化：读取失败的提示外观一致、更安静，原因和「重试」都在原处；
团队读取失败时不再误显示「创建第一个团队」；三处分段控件外观一致，界面语言聚焦不再有外框，已选项聚焦也能看出来。

## 5. 测试与验收

- 补断言：
  - 八处读取失败带 `read-failure`，外观符合 1.1（白底、1px 边框、圆角 8px、无左侧竖线、16px 叹号、28px 浅灰重试），重试仍触发原读取；
  - 团队首读失败时显示卡片与「重试」，不出现「创建第一个团队」和「添加团队」；重试成功读到空列表后才出现空状态；
  - MCP 在已有配置时刷新失败，或从配置文件提示点「重新读取」后失败，均只显示一次读取原因并提供「重试」。重试或下一次读取成功后显示新配置并清除读取提示。
  - 保存和删除的版本冲突各自留在原位置。即使冲突后的补读也失败，「配置已更新」仍然可见。补读恢复后只清除读取提示，保存草稿及删除目标均保留。
  - 三组分段控件尺寸一致。中英文页面用 Tab 进入各组时，焦点落在已选项，底色或内描边可见变化且无外框。交互稿导出时保留实际选中的单选框。
- 现有的[记忆工作区回归](../../../scripts/lib/memory-workspace.test.mjs)和 [Skill 正文重试](../../../scripts/fixtures/capability-workspace/file-navigation.cjs)均已通过。
- 记忆编辑冲突的回归断言与现行文案「这条记忆有更新。你的草稿已保留，请核对后再提交。」对齐，同时验证草稿内容和重新提交结果。
- 回归：`pnpm typecheck`、`npx vitest run apps/desktop apps/web`、`pnpm test:settings-workspace`、`pnpm test:capability-workspace`、
  `pnpm test:automation-list`、`node --test scripts/lib/memory-workspace.test.mjs`、`pnpm docs:check`。
- R4 评审通过并已登记在[版本概览](README.md#操作反馈)。[MCP 工作区回归](../../../scripts/fixtures/capability-workspace/main.cjs)覆盖文件重读、保存冲突及删除冲突。中英文交互稿中，三组已选项各自通过 Tab 焦点验收。

## 6. 实施结果

- 桌面与 Web 共用的 Renderer 已接入八处读取失败卡片。每张卡片上的「重试」重新调用对应的读取接口。
  真实组件的[界面验收](../../../scripts/fixtures/mission-board/read-feedback.cjs)逐页触发失败，检查卡片、主题色、按钮尺寸及重试请求。
- 团队首次读取失败后，连续重试仍失败时继续显示原因。成功取得空列表后才出现新建入口。新建后再次刷新时保留编辑中的团队名称。
  [团队回归](../../../scripts/fixtures/member-creation/team-creation-regression.tsx)覆盖这三个阶段。
- MCP 文件重读和配置冲突复用配置读取函数。读取成功后清除读取错误，保存草稿、删除目标和各自的冲突说明由原操作保留。
  [MCP 设置回归](../../../scripts/fixtures/capability-workspace/main.cjs)覆盖缓存配置、文件提示、保存和删除。
- 同一组界面验收在中文、英文下分别按 Tab 进入界面语言、阅读疏密和定时任务筛选，核对实际焦点、底色、内描边和外框。
  可用 `node --test --test-name-pattern='Shared workspace read failures' scripts/lib/mission-board.test.mjs` 单独运行。
- 隔离的 Electron 和 Chrome 均通过上述八处重试和六项键盘检查。Chrome 另在五个主题下以 1040、1440、2560px 三种窗口宽度核对了团队读取失败卡片的颜色与可见边界。

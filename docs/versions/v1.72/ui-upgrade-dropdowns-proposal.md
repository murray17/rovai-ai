---
document_type: implementation-proposal
version: v1.72
authority: proposed-ui-upgrade-dropdowns
status: accepted
revision: 6
last_updated: 2026-11-30
---

# UI 升级第一批：首页空状态按钮、下拉框统一与一对一编辑提示 R6

起因：首次安装时快速对话首页的两个按钮主次不分、像未完成；全应用的下拉框有四种高度、四种字号、四种圆角，
菜单对齐和选中标记也各不相同。本文给出规则、逐处改动、不改的范围、测试更新和验收标准，可以直接按顺序实施。
R2 按首轮评审补齐键盘焦点、手机尺寸、字段取值与菜单选中态、模型固定项的合同同步，见第 7 节。
R3 补一处一对一遗漏：编辑已发消息时仍显示「默认由队长 @… 接收」，见 1.3、2.7。
R4 按复审改用当前成员资格判断（不计主输入框待发邀请），补齐夹具场景、回归入口与通用条款，并补定时任务字段菜单未选项的字重。
R5 收口焦点与尺寸：首页焦点改用表面反馈（不加外框），写明单行头像组例外、头像候选项 48px，并去掉模型菜单的 440px 上限。
R6 把「菜单与触发器同宽」限定为单选字段菜单；队员合集、团队选择等带搜索的多选面板保持原宽度。

- 基线：`origin/main@74d839a3f`，分支 `rovai/ui-upgrade`。下文行号以基线为准，实施前用文中的 `rg` 重新定位。
- 本机交互稿：`docs/prototypes/ui-upgrade-20261130/`（Git 忽略，仅作效果参考，不是验收依据）。
  画面由生产 `BusinessApp` 在 mission-board 夹具中渲染；其中的「使命模型显示名」是夹具改写的模型显示名，不是产品文案。

## 0. 现状（实测）

首页（没有可用队员）：「前往队员」为浅灰块，「查看智能体」为无底色文字，两者均无图标，分量不一致。

| 位置 | 选择器 | 高度 | 取值字号 | 圆角 |
| --- | --- | --- | --- | --- |
| 队员 · 模型、推理强度、文件系统访问、审批策略 | `.runtime-model-picker-trigger`（受 `--runtime-parameter-control-height` 固定） | 44px | 12.5px / 500 | 6–7px |
| 队员 · 智能体类型、名称等输入框 | `.member-runtime-picker`、`.member-editor-field > input` | 36px | 13px | 6px |
| 设置 · 通用 · 默认配置、队员合集 | `.compact-picker` | 44px | 13px | 7px |
| 设置 · 通用 · 默认队长 | `.general-lead-trigger` | 49px | 12px | 8px |
| 定时任务 · 执行队员、运行项目 | `.automation-context .automation-picker` | 49px | 12.5px | 9px |
| 设置 · 外观 · 减少动态效果 | 原生 `select.setting-select` | 33px | 12px | 6px |
| 设置 · 运行监控 · 5 个筛选 | 原生 `.monitoring-filters select` | 30px | **10px**（低于 DESIGN 下限 10.5px） | 7px |

菜单：模型菜单选项为 11.5px / 650 粗体；定时任务字段菜单比触发器窄且右对齐（`align="end"`），选中标记为带圈的勾，
其他菜单为普通勾；模型菜单固定项写「默认」，未说明含义。

## 1. 规则（规范性）

### 1.1 首页空状态（没有可用队员）

- 「前往队员」是唯一的主要下一步：当前主题实底主按钮（`--conversation-action` / `--conversation-action-contrast`，
  hover `--conversation-action-hover`）。「查看智能体」为浅灰次按钮（`--surface-muted`，hover `--surface-hover`，
  按下 `--surface-selected`）。
- 两者分别带 `NavigationIcon` 的 `user`、`cpu`（15px，与侧栏「队员」、设置「智能体」一致），高度 38px、间距 8px、
  标题与说明文字不变。英文「Go to teammate」改为「Go to Teammates」。
- 键盘可见焦点沿用表面反馈，与 hover 相同：主按钮 `--conversation-action-hover`，次按钮 `--surface-hover`。
  按 [无障碍基线](../../ui/qa/accessibility.md) 不加外框、光晕或仅聚焦时的边线；DOM focus 与 Tab 顺序不变。
- 有可用队员时的「新对话」与最近对话列表不变。

### 1.2 下拉框规格（写入 DESIGN.md · Components · Inputs and selection）

适用于 Desktop 与宽屏 Web。手机布局（`html[data-mobile-web="true"]`）保留现有触摸尺寸：设置原生下拉与
`.compact-picker` 至少 44px，默认队长 48px。

- 触发器：单行 36px（与输入框同高），单行带头像组时也是 36px（如 `.compact-picker` 的 25px 头像组）；头像加两行信息 48px
  （默认队长、定时任务字段）；圆角 6px（DESIGN `rounded.control`）；
  取值 13px 常规字重，两行时第二行 10.5px `--muted`；箭头 14px、`--muted`。各区域原有的边框色 token
  （`--dialog-field-line`、`--settings-field-line`、`--line-strong`）不变。
- 单选字段菜单（运行参数与模型、默认队长、定时任务的执行队员与运行项目）：起点在触发器下方、至少与触发器同宽
  （不设低于触发器的宽度上限）。带搜索与勾选的多选面板（新对话 / 团队选择的队员合集、团队选择）保持现有宽度
  （如队员合集 310px），不随宽触发器拉伸。
- 单选字段菜单的选项（自绘 Radix Menu / Popover）：单行 34px，头像加两行信息 48px；常规字重，选中项 `--neutral-selected`
  浅底、文字 500，右侧一个普通勾。多选面板的勾选框与行样式不变；原生 `<select>` 的弹出列表由系统渲染，只统一其触发器。
- 文案：选项照实显示 Runtime 提供的内容，不做翻译映射；模型菜单的固定项写「跟随智能体默认」。

### 1.3 一对一编辑消息的接收提示

一对一会话中唯一队员可用时，输入框和消息编辑都不显示「默认由队长 @… 接收」；队员不可用时两处照常提示。
群聊不变。消息编辑修改的是已发出的消息，只看当前会话成员的资格（`snapshot.members.some(campMemberIsLeadEligible)`），
不计主输入框里尚未发送的邀请；输入框仍沿用其现有条件（`hasAvailableRecipient`，含待发邀请）。现状：输入框已按此处理（`ThreadWorkspace.tsx:6882` 判断 `!oneOnOne || !hasAvailableRecipient`），
消息编辑漏掉——`ThreadWorkspace.tsx:5624` 把 `defaultLead` 原样传给 `ThreadMessageEditor`，后者（`:243`）只看是否有显式 Mention。

## 2. 逐处改动

### 2.1 首页空状态

`ThreadWorkspace.tsx:1631`（`rg -n '前往队员' apps/desktop/src/renderer/src/ThreadWorkspace.tsx`）：

```tsx
: <><button className="quick-chat-create" type="button" onClick={onOpenMembers}><NavigationIcon name="user" /><UiText zh={"前往队员"} /></button><button className="quick-chat-secondary" type="button" onClick={onOpenRuntimeSettings}><NavigationIcon name="cpu" /><UiText zh={"查看智能体"} /></button></>}
```

`styles.css:3026-3029` 替换为：

```css
/* The only next step is the solid theme action; the agents entry is the quiet tonal secondary. */
.quick-chat-empty-unavailable > button { display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-height: 38px; height: 38px; padding: 0 16px 0 14px; border: 0; border-radius: 7px; font-family: inherit; font-size: 12.5px; font-weight: 500; line-height: 20px; cursor: pointer; transition: background-color 150ms ease, color 150ms ease; }
.quick-chat-empty-unavailable > button > .navigation-icon { width: 15px; height: 15px; flex: 0 0 15px; }
.quick-chat-empty-unavailable > .quick-chat-create { color: var(--conversation-action-contrast); background: var(--conversation-action); }
.quick-chat-empty-unavailable > .quick-chat-create:is(:hover, :focus-visible) { background: var(--conversation-action-hover); }
.quick-chat-empty-unavailable > .quick-chat-secondary { color: var(--ink); background: var(--surface-muted); }
.quick-chat-empty-unavailable > .quick-chat-secondary:is(:hover, :focus-visible) { background: var(--surface-hover); }
.quick-chat-empty-unavailable > .quick-chat-secondary:active { background: var(--surface-selected); }
```

`locales/en.json:1153`：`"前往队员": "Go to Teammates"`。

### 2.2 队员页运行参数（模型、推理强度、权限）

`styles.css`：

- `:7205` `.member-runtime-parameters` 的 `--runtime-parameter-control-height: 44px` → `36px`。
- `:7219` `.runtime-model-picker-trigger`：`min-height: 36px; padding: 6px 10px; border-radius: 6px;`。
- `:7237` `.runtime-model-picker-trigger strong`：`font-size: 13px; font-weight: 400;`。
- `:7239` `.runtime-model-picker-trigger > svg`：`width: 14px; height: 14px; stroke: var(--muted);`。
- `:7276` `.runtime-model-picker-item`：`min-height: 34px;`。
- `:7297` `.runtime-model-picker-copy strong`：`font-size: 12.5px; font-weight: 400;`，并在其后新增
  `.runtime-model-picker-item:is([aria-selected="true"], [data-state="checked"]) .runtime-model-picker-copy strong { font-weight: 500; }`。

`styles.css:7260` `.runtime-model-picker-menu` 的 `max-width: min(440px, calc(100vw - 28px))` → `max-width: calc(100vw - 28px)`。
宽度已是 `max(触发器宽, 280px)`（模型搜索菜单为 `.runtime-model-search-menu` 的同一写法），去掉 440px 上限后菜单与触发器同宽
（例如 510px 触发器时为 510px），视口内仍受 28px 边距约束。

`member-editor.css:485` `.runtime-model-picker-copy strong { font-weight: 500 }` → `400`（否则覆盖上面的常规字重）。

`RuntimeModelSearch.tsx:171`：固定项 `<UiText zh="默认" />` → `<UiText zh="跟随智能体默认" />`（该文案已有英文词条
`Follow the Agent default`；触发器上显示的「默认」不变）。

### 2.3 新对话 / 团队选择 · 默认队长

`styles.css:8926` `.compact-picker`：`min-height: 36px; padding: 4px 10px; border-radius: 6px;`
（上下 4px：头像组 25px 时高度仍为 36px）。`:8928` 箭头 `width: 14px; height: 14px;`。

`settings-workspace.css:434` `.general-lead-trigger`：`padding: 5px 10px; border-radius: 6px;`（13px 取值两行时为 48px；
6px 内边距会到 49px）。`:490` `.general-lead-trigger>svg` 增加 `width: 14px; height: 14px; flex-basis: 14px;`。
`:462` `.general-lead-value strong,.general-lead-option strong`：`font-size: 13px!important; font-weight: 400!important;`
（保持原有 `!important` 层级）。`:527` 之后新增：

```css
.general-lead-option[aria-selected="true"] { background: var(--neutral-selected); }
.general-lead-option[aria-selected="true"] strong { font-weight: 500!important; }
```

默认队长候选项（`.general-lead-option`，`min-height: 48px`）为头像加两行信息，符合 1.2 的 48px，不改尺寸。

`apps/web/src/mobile.css` 新增 `html[data-mobile-web="true"] .compact-picker { min-height: 44px; }`，保留手机触摸高度。

### 2.4 定时任务 · 执行队员与运行项目

`AutomationEditor.tsx:17` `Picker` 增加 `field?: boolean`（注释：表单字段，菜单起点在触发器下方并与之同宽）；
`:27` 改为 ``className={`automation-menu automation-picker-menu${field ? ' is-field' : ''}`} align={field ? 'start' : 'end'}``；
选中标记只在字段菜单替换：``{field ? <DropdownMenu.ItemIndicator className="runtime-model-picker-check"><RuntimePickerCheck /></DropdownMenu.ItemIndicator> : <DropdownMenu.ItemIndicator><AutomationGlyph name="check" /></DropdownMenu.ItemIndicator>}``
（`RuntimePickerCheck` 从 `./RuntimeParameterSelect` 引入）；`:152`、`:158` 两处字段传 `field`。
行内取值（重复、星期等）不传，菜单、对齐与勾均保持原样。

`styles.css:8755` `.automation-context .automation-picker`：`padding: 6px 10px; border-radius: 6px;`，其后新增：

```css
.automation-context .automation-picker > .automation-glyph:last-child { width: 14px; height: 14px; }
.automation-context .automation-picker-copy strong { font-size: 13px; font-weight: 400; }
```

`:8819` 之后新增（`min-width: 0` 覆盖 `.automation-picker-menu` 的 260px 下限，窄触发器时菜单仍与之同宽；
未选项文字由 `.automation-picker-copy strong` 继承的 550 降为 400，选中项 500）：

```css
/* Field pickers: the menu starts under the trigger and matches its width. */
.automation-picker-menu.is-field { width: var(--radix-dropdown-menu-trigger-width); min-width: 0; max-width: none; }
.automation-picker-menu.is-field .automation-picker-option { min-height: 48px; }
.automation-picker-menu.is-field .automation-picker-option .automation-picker-copy strong { font-weight: 400; }
.automation-picker-menu.is-field .automation-picker-option[data-state="checked"] { background: var(--neutral-selected); }
.automation-picker-menu.is-field .automation-picker-option[data-state="checked"] .automation-picker-copy strong { font-weight: 500; }
```

### 2.5 设置页原生 `<select>`

`settings-workspace.css:13` 的共用规则不改；在其后新增一条仅限非手机布局的规则：

```css
/* Desktop and wide Web field selects match the text input; the phone keeps its 44px touch height. */
html:not([data-mobile-web="true"]) :is(.settings-panel:not(.settings-panel-mcp,.settings-panel-skills),.app-dialog:is(.channel-qr-dialog,.channel-publish-dialog)) select:not([multiple]) {
  height: 36px;
  min-height: 36px;
  padding-left: 10px;
  border-radius: 6px;
  font-size: 13px;
}
```

其特异性高于外观（`.setting-select`）、运行监控（`.monitoring-filters select`）、窗口关闭、远程连接的局部规则，
一处即统一这些页面及渠道对话框中的原生下拉；手机布局不命中，`mobile-settings.css` 的 44px 继续生效。

### 2.6 文档

- `DESIGN.md:107` Inputs and selection 之后加入 1.2 的规格（触发器、菜单、文案）；同宽规则写明只适用于单选字段菜单，
  多选面板保持自身宽度。
- `docs/ui/components/app-shell-navigation.md:244`「快速对话空状态」按 1.1 改写按钮描述（主按钮、浅灰次按钮、`user` / `cpu` 图标、
  键盘可见焦点沿用表面反馈）。
- `docs/ui/components/member-identity.md:75`：“模型策略的‘默认’”改为“模型菜单底部固定项‘跟随智能体默认’（触发器显示‘默认’）”；
  `:88`：“模型选项和触发器沿用‘默认’”改为“模型菜单固定项为‘跟随智能体默认’，触发器沿用‘默认’”。

### 2.7 一对一编辑消息

`ThreadWorkspace.tsx:5624`（`rg -n 'defaultLead=\{defaultLead\?\.displayName' apps/desktop/src/renderer/src/ThreadWorkspace.tsx`）
按当前成员资格判断：

```tsx
defaultLead={oneOnOne && snapshot.members.some(campMemberIsLeadEligible) ? null : (defaultLead?.displayName ?? null)}
```

`oneOnOne`（`:1853`）、`snapshot` 与 `campMemberIsLeadEligible` 均在同一组件作用域内。不能复用 `hasAvailableRecipient`
（`:2892`）：它包含 `pendingInviteIds`，唯一队员不可用而主输入框有「发送时邀请」时会误隐藏编辑提示。
`ThreadMessageEditor` 不改。

`docs/ui/components/conversation-workspace.md:662`：“唯一队员可用时，输入框上方省去默认接收者提示。”改为
“唯一队员可用时，输入框和消息编辑都省去默认接收者提示；队员不可用时照常提示。消息编辑按当前会话成员判断，不计输入框的待发邀请。”
同文件 `:509` 的通用条款“无结构化提及时，在正文编辑框下方、操作按钮上方显示当前默认队长”之后补：
“一对一会话中唯一队员可用时不显示（见一对一一节）。”

## 3. 不改的范围

- 列表行内的取值（定时任务「重复 / 星期 / 时间」）、工具栏胶囊（使命属性、新对话托盘的队员与项目）保持原有紧凑样式。
- 权限、审批等 Runtime 取值照实显示原生名称：DSH 由
  [runtime-catalog-boundaries · DeepSeek Harness ACP](../../architecture/runtime-catalog-boundaries.md) 约定显示原生名称和值；
  Codex 与其文档保持一致，不建翻译映射。
- 运行监控的「Provider」在表头、对账中一贯使用，不单独改筛选标签。
- 手机端：运行配置不在手机开放；原生下拉与 `compact-picker` 的手机触摸尺寸若另有规则，以手机规则为准。

## 4. 对现有用户的影响

纯视觉与文案，无数据、偏好或协议变化。一对一会话编辑消息时不再出现「默认由队长 @… 接收」，路由与发送不变。可感知变化：首页两个按钮的样式；队员页、设置、定时任务里的下拉变矮、
字号统一；定时任务字段菜单改为左对齐同宽；模型菜单固定项写「跟随智能体默认」；英文「Go to Teammates」。

## 5. 测试更新与回归

- `MemberRuntimeParameters.test.ts:484`：用例「one 44px height contract」改为 36px（断言 `--runtime-parameter-control-height: 36px`）。
- `scripts/fixtures/runtime-model-picker/main.cjs:50`、`:633`：固定项文字断言改为「跟随智能体默认」；`:637` 断言触发器文字，不改。
- 在现有夹具补断言：首页两个按钮 Tab 聚焦后底色分别变为 `--conversation-action-hover`、`--surface-hover`，且 `outline-style` 为 `none`；手机布局下设置原生下拉与 `.compact-picker` 至少 44px；
  定时任务字段菜单在窄触发器（低于 260px）时左缘与宽度等于触发器，行内取值菜单仍右对齐并保留原勾。
- 在现有夹具 `scripts/fixtures/message-reedit`（`model.ts`、`renderer.tsx`）补四个场景，断言写在
  `scripts/lib/message-reedit-ui.test.mjs`，打开旧消息编辑后检查 `.revision-default-recipient`：
  1. 一对一、唯一队员可用：不出现；
  2. 一对一、唯一队员不可用：出现；
  3. 一对一、唯一队员不可用，且主输入框有「发送时邀请」：出现；
  4. 群聊：出现。
- 回归：`pnpm typecheck`、`npx vitest run apps/desktop apps/web`、`pnpm test:runtime-model-picker`、
  `pnpm test:member-runtime-apply`、`pnpm test:settings-workspace`、`pnpm test:automation-list`、
  `pnpm test:message-reedit-ui`、`pnpm docs:check`。

## 6. 验收

- 第 5 节命令全部通过。
- 桌面实测（1440×920 日间与 1040×700 夜间）：上表各触发器为 36px（默认队长、定时任务字段 48px）、圆角 6px、取值 13px；
  默认队长与定时任务字段的取值为 13px / 400，选中菜单项为浅底、文字 500；定时任务字段菜单左缘与宽度等于触发器；
  首页两个按钮均带图标、主按钮为主题主色、Tab 聚焦时底色变化（无外框），五套配色下文字对比度不低于 4.5:1（按主题 token 计算最低 4.67:1）。
- 手机布局（390px）：设置原生下拉与 `.compact-picker` 至少 44px，与基线一致。
- 一对一会话编辑自己的消息：唯一队员可用时编辑框下无「默认由队长 @… 接收」；唯一队员不可用时（无论主输入框是否有待发邀请）
  照常显示；群聊编辑照常显示。
- 评审通过后本文改为 `status: accepted`，并在 [v1.72 版本概览](README.md) 登记。

## 7. R2 评审修订

| 评审项 | 修订 |
| --- | --- |
| 首页两个入口失去可见键盘焦点 | 1.1 与 2.1 补键盘焦点反馈；第 5 节补 Tab 断言（R5 起改为表面反馈，不加外框） |
| 手机设置下拉从 44px 降到 36px | 2.5 改为仅非手机布局的新规则，共用规则不动；2.3 给 `.compact-picker` 保留手机 44px；1.2 写明适用范围 |
| 逐处改动达不到 1.2 的尺寸与选中态 | 2.3 默认队长取值 13px / 400、内边距 5px、选中项浅底与 500；2.4 字段取值 13px / 400、选中项浅底与 500、`min-width: 0` 覆盖 260px 下限，普通勾只用于字段菜单 |
| R6：同宽规则覆盖了队员合集（触发器 880 / 710px，菜单 310px） | 1.2 与 2.6 将同宽与选项样式限定为单选字段菜单；队员合集、团队选择等多选面板保持现有宽度与勾选框样式，不纳入本批 |
| R5：首页焦点使用了局部外框 | 1.1、2.1、2.6、第 5 节改为与 hover 相同的表面反馈，Tab 断言检查底色且无外框 |
| R5：带头像触发器与候选项尺寸 | 1.2 写明单行头像组 36px 例外、头像加两行信息的触发器与候选项 48px；2.3 说明默认队长候选项符合；2.4 字段候选项 44 → 48px |
| R5：模型菜单 440px 上限 | 2.2 去掉上限，菜单与触发器同宽 |
| R4：编辑提示条件误计待发邀请 | 2.7 改用 `snapshot.members.some(campMemberIsLeadEligible)`；第 5 节补四个场景与 `pnpm test:message-reedit-ui`；2.7 同步 `:509` 通用条款 |
| R4：定时任务字段菜单未选项仍为 550 | 2.4 未选项 400、选中项 500 |
| R3：一对一编辑消息仍显示默认接收提示（用户发现） | 新增 1.3、2.7：与输入框同一条件隐藏；同步 `conversation-workspace.md:662`；第 5 节补 `message-reedit-ui` 一对一用例 |
| 模型固定项改名未同步队员配置合同 | 2.6 纳入 `member-identity.md:75`、`:88`；1.2 菜单规则限定自绘菜单，原生 `select` 弹出列表由系统渲染 |

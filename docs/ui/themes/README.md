---
document_type: ui-theme-index
authority: renderer-theme-routing
status: accepted
last_updated: 2026-12-12
---

# Renderer 主题

按语义名查 [Token 对照表](tokens.md)，按组件查[配色与交互边界](#配色与交互边界)。生产值见 [theme.css](../../../packages/ui/src/theme.css)。

## 配色

外观页提供「跟随系统」和下列五套配色。`ThemePreference` 保存 `system` 或稳定的 `ThemeId`，显示名称可以变化。
[THEME_MODES](../../../apps/desktop/src/shared/appearance.ts) 将配色映射到明暗模式。`system` 只解析为 `day` 或 `night`。

| ThemeId | 显示名称 | ResolvedTheme / color-scheme | CSS 选择器 |
|---|---|---|---|
| `day` | [日间 / Porcelain Day](#porcelain-day) | `day` / `light` | `:root` |
| `night` | [夜间 / Steel Night](#steel-night) | `night` / `dark` | `:root[data-theme="night"]` |
| `horizon` | [晨雾 / Morning Mist](#晨雾) | `day` / `light` | `:root[data-theme-id="horizon"]` |
| `classic-red` | [朝霞 / Dawn Glow](#朝霞) | `day` / `light` | `:root[data-theme-id="classic-red"]` |
| `ember` | [绯夜 / Crimson Night](#绯夜) | `night` / `dark` | `:root[data-theme-id="ember"]` |

`data-theme` 表示明暗模式，供系统外观、代码高亮和原生控件使用。`data-theme-id` 每次切换都写入实际配色。
Windows 标题栏控件随该配色的 `--rail` / `--ink` 更新。各配色继承 `:root` 的共享几何和别名。

### Porcelain Day

冷瓷灰画布、近白纸面、低饱和 Steel 品牌色和深色操作。侧栏与主表面在画布上分层，浮层与输入区再上提一级。
会话、Inspector 与 Quick Chat 使用独立的表面 Token，普通列表与消息保持平面。

### Steel Night

冷石墨画布最深，侧栏、主表面、浮层与输入区依次提亮。会话与 Inspector 使用相邻石墨色和强分隔线。
保留低饱和 Steel 品牌色与浅色操作，深阴影只用于浮层。

### 晨雾

会话、侧栏和气泡用轻暖灰白，正文深灰，强调色灰绿。执行台、Inspector、输入和通用浮层保持中性白，代码与证据使用近中性灰。

### 朝霞

侧栏轻红，选中区域灰红，气泡浅灰，滚动块中性灰。会话、输入、执行台和队员浮层用白色。
樱桃红用于实心主操作与选中控件。普通操作文字和勾选使用深灰 `--conversation-action-ink`，实心按钮前景用 `--conversation-action-contrast`。
导航文字保持中性，品牌图形沿用 [DESIGN.md](../../../DESIGN.md#brand-mark)。

### 绯夜

根节点同时匹配 `data-theme="night"` 和 `data-theme-id="ember"`，绯夜未覆盖的值（如 `--shadow-composer`）沿用夜间主题。
石墨黑画布、侧栏、会话与浮层用明度分层。正红用于强调和实心操作，正文、深灰气泡与过程阅读区保留灰阶，避免棕铜色。

## 首次绘制与运行时权威

1. Electron Main 在建窗前按偏好设置 `nativeTheme.themeSource` 和匹配的配色窗口背景；macOS appearance 与 Windows Apps
   theme 都只解析为同一 `ResolvedTheme`。
2. `index.html` 在 React 启动前按 `prefers-color-scheme` 写入初始 `data-theme`，避免先亮后暗。
3. Renderer 收到 Main 的 `AppearanceSnapshot` 后，以其中 `resolvedTheme` 覆盖初始明暗模式，按 `preference` 与模式解析具体配色，
   同时更新 `data-theme-id` 和 `color-scheme`。
4. 主题切换只更新根 Token、窗口背景与 Windows caption controls 配色；不得重新挂载页面、移动焦点，或改变 Thread、Tab、
   Draft、滚动、选择、Dialog、Core/IPC 事实。

切换逻辑见 [theme.ts](../../../apps/desktop/src/renderer/src/theme.ts)。

## 外观与阅读偏好

外观页把主题、字号、阅读疏密、整页缩放与减少动态效果保存在 Desktop Main 的同一份本机偏好中，
不产生 Thread、消息或 Core 领域事件。`AppearanceSnapshot` 同时提供保存的偏好与解析后的主题；
`AppearanceApi.updatePreferences` 只接受封闭字段的增量，主题专用入口继续保留其他阅读偏好。

- 会话字号默认 13px，作用于 Thread／单聊正文与输入框；导航、消息时间、状态和操作按钮保留其原排版。
- 文档字号默认 15px，作用于 Markdown 文件正文，标题、表格与代码块等比例调整。
- 代码字号默认 14px，作用于源码、纯文本和文件差异正文／行号。长行在阅读器内横向滚动。
- 三种字号只接受 12–24px 的整数；标准／宽松调整正文行距与段落间距，不改变代码行距比例。
- 原生 Electron 缩放默认 100%，设置页与快捷键共用 Chrome 桌面档位：25、33、50、67、75、80、90、
  100、110、125、150、175、200、250、300、400、500%。每次按方向进入相邻档位，到达首尾后停止；
  33% 和 67% 分别以精确的 1/3、2/3 倍率渲染，来源为 [Chromium 缩放常量](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/third_party/blink/common/page/page_zoom.cc)。
  已有 10–500% 非预设保存值继续显示和恢复，不重置其他外观偏好；下一次快捷键选择该方向最近的
  档位，没有候选时保持当前值。变化同步到设置页并持久化，重新建窗恢复相同实际倍率。
- 减少动态效果默认跟随系统；始终减少同时覆盖 CSS 动效、程序化平滑滚动和地图运动。
  设置不隐藏状态、进度或动作结果，也不改变 Runtime 执行。

字体偏好不覆盖 HTML 文档自身样式或图片的独立缩放；整页缩放仍作用于应用窗口。
主题切换、字号和疏密调整通过根属性与 CSS 变量应用；不以重新挂载页面实现变化。

Web 使用同一外观页面、主题和阅读偏好模型，由浏览器入口显式注入当前 Host/Owner 作用域的本地偏好适配。
整页缩放由浏览器菜单或快捷键控制；Web 外观页解释这一差异，不显示无法控制浏览器倍率的选择器。
恢复外观默认值不重置浏览器保存的缩放。Desktop 仍使用上述原生 Chrome 档位。

外观保存使用封闭字段校验、串行更新与原子写入；更改主题不重置其他阅读参数。
无效文件保留原字节并使用安全默认值，保存失败不发布成功快照。
页面保留未保存的调整和重试入口，恢复默认只重置外观字段。

## 新增或修改主题

1. 更新上方配色表、专属色彩约束和 [偏好映射](../../../apps/desktop/src/shared/appearance.ts)，沿用同一组件树。
2. 同步 [CSS](../../../packages/ui/src/theme.css) 和 [Token 表](tokens.md)对应列，完整覆盖身份、格式、状态、证据、对话框和浮层等角色。组件只使用语义 Token。
3. 运行 [Token 与对比度测试](../../../apps/desktop/src/renderer/src/theme-tokens.test.ts)，按[无障碍基线](../qa/accessibility.md#contrast-and-non-color-meaning)核对正文、静音文字、状态、气泡、身份与控件边界。
4. 用[主题矩阵](../qa/theme-matrix.md)验证所有配色的首次绘制、切换、原生控件及浮层。实测范围和证据写入对应版本记录。

## 配色与交互边界

消息和执行过程正文、Markdown 文件使用 conversation 行内代码、代码块与边线；更新说明及工具结果使用 SafeMarkdown 默认值。公屏用户、经验证的外部用户、公开队员正文与单聊用户共享 `--conversation-user-message-surface` 和 1px 边框；单聊队员正文保持透明。

颜色职责见 [DESIGN.md](../../../DESIGN.md#colors)，包括 Portal 控件。所有配色共享消息几何、交互、焦点和动效。
使命标签按规范化文本映射八个独立槽位。队员产物的十种颜色仅标识文件格式，用户附件使用中性色。
MCP 导入 JSON 使用 `--conversation-code-block-canvas`，不额外缩进。

`--scrollbar-thumb` 拥有通用滚动块与 Mission 文件树底色，不复用选中区域色；
Memory 与 Automation 的滚动块局部使用 `--neutral-selected`；这不把 Automation 的操作色改为无彩色。
设置侧栏是唯一按交互状态显隐的局部例外。滑块静止时隐藏，侧栏悬停或内部控件获得键盘焦点时显示。
透明轨道、尺寸和拖动反馈沿用全局样式。

`--execution-surface` 拥有执行台在底部、浮层和右侧标签中的统一阅读底色，包括头像状态背板与滚动渐隐。
晨雾的会话使用轻暖白、执行台使用中性白；其他配色的执行台与会话底色一致。
手机继续由 `--mobile-page` 同时覆盖会话与执行台底色。

主题卡片的布局和操作见[外观设置](../surfaces/settings-workspace.md#外观与提醒)。
`--settings-choice-selected-surface` 拥有外观选项的选中底色；朝霞使用淡灰红区域色，
其余配色使用各自 `--home-surface` 色值。选中边线继续由 `--settings-choice-selected-line` 拥有。

文件工作区使用 `--file-canvas / hover / selected / line / ink / muted`，包括目录、文件正文和关联会话顶栏/正文。
三套浅色主题采用白底与浅灰选中，两套深色主题采用同一中性深灰；完整色值在 canonical Token block。
主导航、执行台及语法高亮保留各自 Token；文件区样式不重新定义全局配色或等宽字体。

## 待处理区次要按钮

`--pending-secondary-canvas` 与 `--pending-secondary-ink` 拥有待处理区次要按钮的白底深色文字，
在全部配色中保持一致；边框仍用当前主题的 `--line`，主要操作继续使用 action 家族。

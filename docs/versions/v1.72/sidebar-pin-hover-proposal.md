---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: accepted
revision: 2
last_updated: 2026-12-10
---

# 侧栏图钉钉帽与悬停色提案 R2

两处侧栏小修，一起实施：

1. **图钉钉帽**：「置顶 / 取消置顶」的斜钉顶上是一块 12 × 4 的圆头横帽，宽度是钉身的两倍，两端鼓起、与钉身之间收腰，
   15px 下像杠铃。改为去掉横帽，钉身直接收成圆头。
2. **悬停色**：Porcelain Day、Steel Night 里，侧栏行的悬停色比选中色还重，指针停在别的行上时看上去像选中了两行。
   悬停色按 60% 基准色、40% 侧栏底色混合，并与当前布局实际使用的选中底色比较。五套配色和手机布局里悬停都可见、都比选中淡。

R2 处理首轮评审：设置「返回 App」改随设置分类取色；更正手机布局的说明（见第 6 节）。

- 基线：`main@eee84f86f`。下文行号以基线为准，实施前用文中的 `rg` 重新定位。
- 本机交互稿（Git 忽略，存放在原型制作时的主检出目录，只作效果参考）：画面均由生产 `BusinessApp` 在夹具中渲染。
  - `docs/prototypes/pin-icon-20261210/`：三列对照现状 / 方案 A / 方案 B，本文采用方案 A。
  - `docs/prototypes/sidebar-hover-20261210/`：会话行、一级导航、设置分类 × 五套配色，含逐帧取色数据。

## 0. 现状

### 0.1 图钉

| 项 | 现状 | 位置 |
| --- | --- | --- |
| 图形 | 24 网格、旋转 45° 的斜钉：针 `M12 17v5`；钉身 + 底座 + 12 × 4 横帽一条路径 | `SidebarMenuIcon.tsx:39-40` |
| 尺寸与颜色 | 桌面 15px，手机菜单 18px，描边 1.7，颜色继承 `currentColor` | `styles.css` 的 `.sidebar-action-menu-icon.pin-icon` 和 `apps/web/src/mobile.css` 的菜单图标规则 |
| 取消置顶 | 同一斜钉，用遮罩挖出一道穿过针颈的斜杠，再画斜杠 | `SidebarMenuIcon.tsx` `filled` 分支 |
| 使用处 | 会话行悬停按钮、会话右键 / 长按菜单、项目菜单「置顶项目 / 取消置顶项目」 | `ThreadNavigation.tsx:1475`、`:1425`、`:1255` |

`rg -n 'kind="pin"|icon: .pin.' apps/desktop/src/renderer/src` 只有上述三处；全仓没有第二份斜钉路径，也没有测试断言该路径。

### 0.2 悬停色

侧栏行悬停统一用 `--surface-muted`；选中用 `--surface-selected`，设置分类在 `settings-workspace.css:44` 改用更淡的 `--neutral-selected`。

| 规则 | 位置 |
| --- | --- |
| `.rail-search-button:hover` | `styles.css:284` |
| `.rail-button:hover:not(:disabled)`（选中：`.rail-button.active`） | `styles.css:307-308` |
| `.settings-sidebar-back:hover` | `styles.css:367` |
| `.settings-sidebar-menu button:hover`（选中：`settings-workspace.css:44` `:root .settings-sidebar-menu button.active`） | `styles.css:419` |
| `.camp-nav-row:hover`（选中：`.camp-nav-row.selected`） | `styles.css:690-691` |

与侧栏底色的 RGB 距离（越大越显眼；交互稿逐帧实测，指针真实停在相邻行上）：

| 配色 · 位置 | 现状 悬停 / 选中 | 改后悬停 |
| --- | --- | --- |
| Porcelain Day · 会话行、一级导航 | **17.1 / 14.1** | 8.8 |
| Porcelain Day · 设置分类 | **17.1 / 8.8** | 5.4 |
| Steel Night · 会话行、一级导航 | **38.9 / 37.4** | 22.2 |
| Steel Night · 设置分类 | 38.9 / 41.6 | 24.2 |
| 晨雾 | 12.4 / 15.1 | 9.3 |
| 朝霞 | 16.2 / 25.4 | 15.4 |
| 绯夜 · 会话行、一级导航 | 26 / 32.9 | 19.1 |
| 绯夜 · 设置分类 | **26 / 17.7** | 10.4 |

手机布局（`MobileLayout.tsx` 的宽度判定）里 `--rail` 是页面底色（`mobile.css`：日间 `#fff`、夜间 `#000`），同样倒挂：

| 手机布局 | 现状 悬停 / 选中 | 改后悬停 |
| --- | --- | --- |
| 日间（白底）· 会话行 | **36.6 / 33.7** | 20.2 |
| 日间（白底）· 一级入口（手机选中为 `--neutral-selected`，`mobile.css:583`） | **36.6 / 28.3** | 20.2 |
| 夜间（黑底）· 会话行 | **77.0 / 75.5** | 45.3 |
| 夜间（黑底）· 一级入口 | 77.0 / 79.4 | 45.3 |

粗体为悬停不弱于选中。另：`.rail-button:hover:not(:disabled)` 的优先级高于 `.rail-button.active`，现在悬停当前一级入口时，
选中底色会被悬停色覆盖。会话行和设置分类的选中规则本来就胜出，不受影响。

## 1. 规则（规范性）

### 1.1 图钉

1. 钉帽去掉：钉身两侧向上延伸到 y = 5，顶端用半径 2 的圆角收口，顶部宽度等于钉身（6）。
2. 针、钉身、底座、旋转角度、描边、尺寸、颜色都不变。
3. 「置顶」（空心斜钉）与「取消置顶」（空心斜钉 + 穿过针颈的斜杠）共用这条路径，同步变化；取消置顶不改为实心。
4. 图形为本项目自绘，不引入外部图标资源。

### 1.2 悬停色

1. 侧栏行悬停底色 = `color-mix(in srgb, <基准色> 60%, var(--rail))`。
   - 会话行、一级导航和搜索按钮以 `--surface-selected` 为基准。手机一级入口实际选中时使用 `--neutral-selected`。
   - 设置侧栏的「返回 App」和分类以 `--neutral-selected` 为基准。「返回 App」与设置分类相邻，
     若按 `--surface-selected` 取色，Porcelain Day 下悬停与选中同为 8.8、绯夜悬停 19.1 高于选中 17.7。
2. 悬停不改变已选中行：选中行的底色、文字颜色、字重在悬停时保持不变。
3. 悬停沿用各入口现有的文字色。普通会话标题使用 `--rail-ink`。
4. 不新增配色变量；只用已有语义变量混色。
5. 不区分平台：手机布局下点按留下的悬停样式和窄窗口里的鼠标悬停同样适用本规则（`--rail` 在手机上是页面底色，
   混出的颜色在白底 / 黑底上都可见且弱于选中，见 0.2 的手机表）。

[App Shell 合同](../../ui/components/app-shell-navigation.md)现有表述“置顶与取消置顶使用同一灰色斜钉，取消动作用贯穿针颈的斜杠表示”仍然成立；
合同未规定悬停色的取值。两处都不需要修改合同。

## 2. 改动

### 2.1 `apps/desktop/src/renderer/src/SidebarMenuIcon.tsx` 第 40 行

钉身路径只替换钉帽一段：

```diff
- <path d="M9 10.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.8a2 2 0 0 0-1.1-1.8l-1.8-.9a2 2 0 0 1-1.1-1.8V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1Z" />
+ <path d="M9 10.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.8a2 2 0 0 0-1.1-1.8l-1.8-.9a2 2 0 0 1-1.1-1.8V5a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2Z" />
```

- 被替换的钉帽段：`V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1Z`。
- 新钉帽段：`V5a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2Z`（钉身右侧上到 y = 5，圆角到 (13, 3)，横到 (11, 3)，圆角回到 (9, 5)，闭合）。
- 斜杠遮罩、`filled` 分支和 CSS 都不动。

### 2.2 `apps/desktop/src/renderer/src/styles.css`

```diff
- .rail-search-button:hover { color: var(--ink); background: var(--surface-muted); }
+ .rail-search-button:hover { color: var(--ink); background: color-mix(in srgb, var(--surface-selected) 60%, var(--rail)); }

- .rail-button:hover:not(:disabled) { color: var(--ink); background: var(--surface-muted); }
+ .rail-button:not(.active):hover:not(:disabled) { color: var(--ink); background: color-mix(in srgb, var(--surface-selected) 60%, var(--rail)); }

- .settings-sidebar-back:hover { color: var(--ink); background: var(--surface-muted); }
+ .settings-sidebar-back:hover { color: var(--ink); background: color-mix(in srgb, var(--neutral-selected) 60%, var(--rail)); }

- .settings-sidebar-menu button:hover { color: var(--ink); background: var(--surface-muted); }
+ .settings-sidebar-menu button:hover { color: var(--ink); background: color-mix(in srgb, var(--surface-selected) 60%, var(--rail)); }

- .camp-nav-row:hover { background: var(--surface-muted); }
+ .camp-nav-row:hover { background: color-mix(in srgb, var(--surface-selected) 60%, var(--rail)); }
```

- `.rail-button` 加 `:not(.active)`：选中的一级入口悬停时保持选中底色（规则 1.2.2）。
- `.settings-sidebar-back` 只出现在设置侧栏，直接按 `--neutral-selected` 取色（规则 1.2.1）。
- 其他规则的选择器不变；会话行、设置分类的选中规则本来就在悬停之后胜出。

### 2.3 `apps/desktop/src/renderer/src/settings-workspace.css`（紧接第 44–47 行 `button.active` 规则之后）

```css
:root .settings-sidebar-menu button:not(.active):hover {
  background: color-mix(in srgb, var(--neutral-selected) 60%, var(--rail));
}
```

设置分类的选中在此文件改用 `--neutral-selected`，悬停跟随同一来源。该文件由 `styles.css` 引入，始终生效。

### 2.4 测试

不新增测试：图钉是纯图形替换，悬停色是颜色取值，都没有行为变化；现有测试不断言这些路径和悬停规则
（`rg -n "camp-nav-row:hover|rail-button:hover|settings-sidebar-menu button:hover" apps --glob '*.test.*'` 无结果）。用第 4 节的截图核对。

## 3. 不改的范围

- 图钉按钮位于会话行尾，与归档并排。桌面精细指针下，悬停、键盘焦点可见或菜单打开时显示快捷按钮。提示文字、菜单文案与顺序、置顶分区行首的对话图标沿用现状。
- 悬停色：选中行的底色、文字颜色和字重；项目标题行（已是 `color-mix(… 70%, transparent)`，本来就弱于高亮）。
- 队员页列表（悬停 `--surface-muted`、选中 `--neutral-selected`）有同类问题，不在本次范围。
- 手机布局的结构和尺寸。

## 4. 验收

- 图钉：桌面五套配色（Porcelain Day、Steel Night、晨雾、朝霞、绯夜），指针停在已置顶与未置顶的会话行上，核对行尾第一个按钮；打开已置顶会话的右键菜单和
  项目三点菜单，核对「取消置顶」「取消置顶项目」的图标。原尺寸与 200% 缩放下钉帽清晰、无断线。手机 Web 长按菜单中的图钉同步变化。
- 悬停色：五套配色下，选中「评估…」时指针停在相邻会话行、选中「使命板」时停在「团队」、设置选中「通用」时停在「记忆」，
  设置选中「通用」时停在「返回 App」，悬停行可见且比选中行淡；指针停在选中行（含当前一级入口）上时，选中底色不变。
- 在 390px 日间和夜间打开手机抽屉，鼠标悬停未选中的一级入口和会话行，同屏比较悬停与选中底色。触摸点按时检查浏览器合成的悬停反馈，并核对导航后抽屉关闭。
- `pnpm typecheck`、`pnpm docs:check`。

## 5. 对现有用户的影响

只改图形和悬停颜色，不涉及数据、偏好、协议或迁移。已置顶的会话和项目、选中状态的外观保持不变。

## 6. 评审记录

| 轮次 | 意见 | 处理 |
| --- | --- | --- |
| R1 → R2 | 设置「返回 App」按 `--surface-selected` 取色，日间悬停与选中「通用」同为 8.8，绯夜 19.1 高于选中 17.7 | 采纳：改用 `--neutral-selected`，降到 5.4 / 10.4；补验收场景 |
| R1 → R2 | 手机布局下点按和窄窗口鼠标同样命中 `:hover`，建议把新规则限定在非手机布局且支持悬停的环境 | 更正 R1“手机没有变化”的说法；不加平台限定：手机现状同样是悬停重于选中（日间会话行 36.6 / 33.7、一级入口 36.6 / 28.3，夜间会话行 77.0 / 75.5），新规则在手机上为日间 20.2、夜间 45.3，均弱于选中，同样修复 |
| R1 → R2 | 图钉验收缺晨雾、朝霞 | 采纳：补齐五套配色 |

## 7. 实施与验收

共享图钉采用方案 A 的圆头轮廓。侧栏搜索、一级导航与会话行使用 `--surface-selected` 混色，设置返回与分类使用 `--neutral-selected` 混色。[图钉组件](../../../apps/desktop/src/renderer/src/SidebarMenuIcon.tsx) · [侧栏样式](../../../apps/desktop/src/renderer/src/styles.css) · [设置侧栏样式](../../../apps/desktop/src/renderer/src/settings-workspace.css)

- macOS 隔离 Electron 运行本工作树构建的生产 `BusinessApp`，导航数据来自[组件夹具](../../../scripts/fixtures/mission-board/renderer.tsx)。五套主题分别检查会话行、一级导航、搜索、设置分类和「返回 App」。25 组都满足侧栏底色到悬停色的距离大于零、小于到选中色的距离。指针移到当前项后，选中底色、文字颜色和字重一致。
- 五套主题分别在 Electron 原生页面缩放 100% 和 200% 下检查四处图钉。普通会话行显示置顶图钉，已置顶会话行、该会话的右键菜单和已置顶项目的三点菜单显示带斜杠的图钉。40 张截图用于核对圆头、针尖与斜杠。
- 隔离 Chrome 在 390px 日间和夜间分别验证窄窗鼠标与触摸模拟。按计算样式取 sRGB 距离，悬停分别为 20.2 和 45.3，会话选中为 33.7 和 75.5，一级入口选中为 28.3 和 79.4。触摸合成点击时，会话行命中同一背景色，一级入口的背景过渡以同一颜色为终点。两类导航均关闭抽屉。长按已置顶和普通会话、已置顶项目名称，菜单图钉均为 18px，斜杠与动作对应。
- `pnpm typecheck`、`pnpm docs:check`、`pnpm test` 和 `pnpm test:navigation-shell` 通过。全仓 Vitest 有 3,561 项通过、2 项跳过，最后一组 Node 测试有 415 项通过、2 项跳过。导航原生输入回归已实际运行。

本机截图和取色记录保存在工作树的 `out/acceptance/sidebar-pin-hover-r2/`。

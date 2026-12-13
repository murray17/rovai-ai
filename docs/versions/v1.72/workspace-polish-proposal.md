---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: accepted
revision: 1
confirmation_status: confirmed
last_updated: 2026-12-13
---

# 工作区打磨：会话区、使命板、队员与团队、通用设置 R1

本提案在不改变功能的前提下统一 6 个高频画面的间距、字号和状态样式。
会话区重点收紧历史消息间距，简化执行条，统一输入框上方的两种接收者提示。
其余 4 个画面调整标题层级、标签和表单的排版。

只改 Renderer 样式表、少量展示代码、测试和 UI 文档。不改 Core、数据库、接口、存储格式和交互流程。

实施基线为 `abb183933`，决定见 [D126](decisions.md#v1-72-d126)。表中现状取自原型基线 `5bb9583a` 的日间 1440×920 计算样式。
实现使用现有生产组件与主题令牌，临时交互稿不属于运行或构建依赖。第 6 节记录与原型的取舍。

## 0. 原则

1. 只用主题语义 token，不写色值，不新增 token。
2. 不新增 DOM 结构、状态、设置或文案；能用 CSS 完成的不改 TSX。唯一的代码改动是执行条不再渲染工具图标（§1.2）。
3. 与现行规范只差一档的数值（例如 2px 圆角、相邻灰阶），保留规范值，不为原型的细微差别改合同。
4. 桌面版式仅适用于宽于 760px 的细指针窗口。去除工具图标和接收者竖线适用于共用组件，粗指针、窄窗口和 Mobile Web 沿用原有尺寸。

## 1. 会话区

位置：`apps/desktop/src/renderer/src/styles.css`、`conversation-run-presence.css`、`ConversationRunPresence.tsx`、`conversation-run-presence.ts`。

### 1.1 消息间距与操作行

现状：较早消息的操作行平时透明（`opacity: 0`），却始终占着 3px + 28px，再加 14px 行距，消息之间空出 45px。最新答复的操作行常驻，后面只剩 14px。

在桌面细指针宽窗口中，以下间距调整还要求设备支持悬停。

| 元素 | 现状 | 改为 |
|---|---|---|
| 普通历史消息后接独立行，前一条的隐形操作可完整放进留白 | 14px 加 31px 操作行 | 32px，已含操作行。无相邻行、日期分隔、同作者续段与执行续段均保留原有布局 |
| 相邻的独立执行条 | 14px | 32px，紧接同一回复的执行续段仍留 4px |
| 紧跟在含 `.message-actions.is-persistent` 的行之后的上述行 | 14px | `24px`（常显操作行自身已带留白，视觉间距仍约 32px） |
| 用户消息：`.message-action-line` 只含一个未常显的 `.message-actions`，且消息没有 `.revision-editor`、`.message-attachments`、`.image-gallery` | 占 3px + 28px | 行高为 0：`height: 0; min-height: 0; margin: 0; position: relative` |
| 上一行里的 `.message-actions` | 文档流内 | `position: absolute; top: 0; right: 0; margin: 0; padding-top: 3px; width: max-content; z-index: 5` |
| 队员消息：`.public-message-readout > .agent-message-actions:not(.is-persistent)`，且消息没有 `.message-delivery-footer`、`.message-attachments` | 文档流内，`margin-top: 3px` | `position: absolute; top: 100%; left: -5px; margin: 0; padding-top: 3px; width: max-content; z-index: 5`（`.public-message-readout` 已是 `position: relative`） |

- 悬停或键盘聚焦时，操作行在消息正下方原位出现，外观与常显操作行完全相同：**不加边框、底色或阴影**。
- 用 `padding-top` 而不用 `margin-top`：未显现的操作带 `pointer-events: none`，从气泡移到按钮的路径必须一直落在消息元素内，否则移动途中会失去悬停。
- 操作行高 31px，小于 32px 行距，显现时不遮挡下一条消息的头像和姓名。
- 不变：最新答复的常显操作行、[连续消息组](../../ui/components/conversation-messages.md#连续消息与作者)（D116）的浮动操作、编辑中的消息、图片、附件、转交 footer、发送回执、粗指针。

其他细节：

| 元素 | 现状 | 改为 |
|---|---|---|
| 普通阅读密度下的消息正文行高（用户 `.structured-message-body`、队员 `.safe-markdown`） | 1.65 | 1.7 |
| 队员与执行行的姓名 `.message-author-name-trigger strong` | 11.5px / 700 | 12px / 600 |
| 作者行与正文间距 `.bubble-meta` | 3px（执行行 1px） | 4px |
| 本人头像“你” `.conversation-bubble.user .local-message-avatar` | 白底、蓝灰字 10px | `--surface-subtle` 底、`--muted` 字 11px、`--line` 边 |
| 队员身份卡同时提供“发消息”和“关闭”时的卡头（`member-editor.css`） | 仅留一列按钮位，关闭按钮换行 | 两个按钮各占一列，间距 8px，卡头下内边距 14px。桌面按钮 28px，窄窗口（≤767px）和粗指针 44px。单按钮布局不变 |
| 顶栏「队员」「单聊」入口 `.camp-detail-entry:not([data-detail=execution])` | 400 | 450 |

本人姓名、头像位置、回复引用行（“回复 维护者 …”）和 @ 提及颜色都**不变**。

### 1.2 执行条

现状：转圈之后还有一枚工具图标（编辑、终端、阅读、网页、子代理、通用工具各一种），和后面的文字表达同一件事。
文字为 `--muted`，耗时为蓝灰色。

| 元素 | 现状 | 改为 |
|---|---|---|
| 工具图标 | 渲染 `ToolCallIcon` | 省去会话预览中的工具图标和对应的 `RunPresencePreview.iconKind` 字段，保留执行台工具图标 |
| `.run-presence-line` | `height: 42px`，`--conversation-user-message-surface` 底，8px 圆角，无边框 | `height: 44px`（含边框），1px `--line` 边框，`--execution-running-surface` 底，9px 圆角 |
| 悬停 | 底色 `--neutral-selected` | 仅悬停打开区域时，整条使用 `--neutral-hover` 底和 `--line-strong` 边框。悬停操作按钮时整条保持原样。“继续”“重试”使用 `--surface-raised` 底、1px `--line-strong` 内描边和 `--ink` 文字，“停止”沿用 `--danger-soft` 底 |
| `.run-presence-open` | `gap: 12px; padding-left: 14px` | `gap: 9px; padding-left: 13px`；右侧为停止按钮预留的内边距不变 |
| `.run-presence-preview` 颜色与字重（非错误） | `--muted` | `--ink`，统一 400 |
| 等宽文字 `.run-presence-preview.is-command`（命令行、阅读与编辑摘要、工具名） | 11.5px | 12px，仍为等宽 |
| 正文字体文字（命令说明、叙述、状态） | 12.5px | 不变 |
| `.run-presence-time` | 500 / 11px，蓝灰色 | 400 / 11.5px，`--muted`；保留等宽和等宽数字 |
| `.run-presence-stop` | `--muted`，5px 圆角 | `--ink`，6px 圆角；悬停和键盘聚焦时 `--danger-soft` 底、`--danger` 色 |
| `.run-presence-stop-confirmation` | 现有边框与内边距 | 边框 `--line`，内边距 12px |

- 不加“执行中”之类的状态文字。转圈、耗时和停止按钮已经表明正在执行；状态文字只会在工具调用时出现，执行条切到叙述时又消失。
- 转圈保持中性色和现有尺寸（[执行行规则](../../ui/components/conversation-execution.md#执行行的进展与操作)写明“中性小圆环”）。
- 已停止、失败、等待审批、启动中的文字和图形不变。
- 去掉图标后，各类动作靠文字区分：编辑、阅读、搜索带动词，`Task · …` 带前缀，命令行和工具名是等宽字体。
  带说明的命令和叙述沿用同一正文字体，均描述当前动作。完整命令仍可在执行详情中查看。

### 1.3 输入框上方的接收者一行

接收者行在“默认由队长 @X 接收”（`.mention-target-summary`）和“继续发给 @X ×”（`.composer-continuation`）两种状态间切换。

| 元素 | 现状 | 改为 |
|---|---|---|
| `.composer-route-rail::before` 左侧 2px 竖线 | 两种状态都显示 | 删除 |
| 两种状态的文字 | 10px，`--faint` | 12px，`--muted`；`.composer-continuation` 行高 1.4 |
| 两种状态的图标 | 12px | 14px |
| 图标与文字间距 | 4px | 6px |
| “继续发给”右侧 × `.composer-continuation button` | `--faint` | `--muted`；尺寸与悬停不变 |
| `@名字` 的 `strong` | `--mention-ink` / 680 | 不变 |

路由轨高度 34px 和外层 `.composer-route-slot` 的 39px 占位**不变**，避免出现和消失时输入框跳动。

### 1.4 输入框与发送按钮

| 元素 | 现状 | 改为 |
|---|---|---|
| `.conversation-controls .composer-box` | 8px 圆角，8px 内边距 | 11px 圆角，内边距 `11px 13px 10px`；边框规则不变（空闲 `--line`、聚焦 `--line-strong`） |
| 占位文字 `.structured-mention-placeholder` | `--faint` | `--muted` |
| 发送按钮，不可发送且非忙碌时 `.composer-primary-action.is-send:disabled:not([aria-busy="true"])` | 实色操作底、白色图标、`opacity: .52` | `--neutral-selected` 底、`--muted` 图标、`opacity: 1`，无边框和阴影，8px 圆角 |
| 发送按钮，可发送时 | 实色操作底 | 不变：`--conversation-action` / `--conversation-action-contrast`，悬停 `--conversation-action-hover` |

## 2. 使命板

位置：`apps/desktop/src/renderer/src/mission.css`。看板和列表两种视图都适用，另有说明的除外。

| 元素 | 现状 | 改为 |
|---|---|---|
| 页标题 `.mission-page-header h1` | 25px / 620 | 22px / 600，字距 -0.02em，行高 30px |
| 副标题 `.mission-page-header p` | 10.5px，上距 7px | 12.5px，上距 5px |
| 页头 | 下内边距 17px，下外边距 14px | 16px，4px |
| 工具栏 `.mission-toolbar` | 最小高 48px，下内边距 18px | 42px，16px |
| 搜索 `.mission-search` | 无底色 | 浅底输入：`--neutral-hover` 底、透明边框、7px 圆角、`0 11px` 内边距、高 32px、`flex: 0 1 226px`；聚焦时边框 `--control-line`、底色 `--input` |
| 看板列间距 | 12px | 14px |
| 列 `.mission-column` | 1px 边框，12px 圆角，等高拉伸到底 | 取消边框，10px 圆角。列头与卡片区共用 `--mission-lane`，背景随卡片结束，外层仍等高以接受拖放。长列独立滚动 |
| 列头 `header` | 左右 13px | 左右 14px，高 44px。标题 13px / 600，计数 11.5px 等宽数字 |
| 卡片区 `.mission-column-cards` | 内边距 `1px 7px 16px 9px`，间距 10px | `0 8px 8px`，8px |
| 卡片 `.mission-board-card`（看板） | `--line` 边框，9px 圆角，左右 12px | 底色 `--home-surface`，边框 `color-mix(in srgb, var(--line) 70%, var(--home-surface))`，8px 圆角，`11px 13px 0`；悬停只把边框换成 `--control-line` |
| 卡片标题 `h3`（看板） | 13px / 550，未读 600 | 13.5px / 600，全部一致 |
| 编号 `M-018` | 10px | 11px 等宽，`--muted` |
| 项目名 `.mission-card-project` | 11px | 11.5px，`--muted` |
| 标签 `.mission-tag.is-colored` | 彩色文字加彩色浅底胶囊 | **色点加灰字**：无底色，`--muted` 11px，左右 1px（列表 2px）；`::before` 画 5px 实心圆点，`background: var(--mission-tag-color)`，右距 5px |
| 项目与标签间距 | 6px | 5px |
| 看板卡片底栏 `.mission-column .mission-card-footer` | 上下 11px / 12px，最小高 50px | 6px / 10px，最小高 39px。列表底栏仍为最小高 50px |
| 时间 | 10.5px | 看板 11px，列表 11.5px |
| “执行中”文字 `.mission-running .running-text` | 11.5px，`--ink` | 11px，`--muted`；双弧动画不变 |
| 卡片打开区 `.mission-card-open` | `4px 0 12px` | `5px 0 7px` |
| 列表视图卡片 | 上下 12px | 上下 6px；标题 550 |

窄于 1160px：列间距 10px，卡片区左右 6px，卡片左右 10px，搜索最宽 195px。

## 3. 队员资料

队员资料样式位于 `apps/desktop/src/renderer/src/member-editor.css`。

| 元素 | 现状 | 改为 |
|---|---|---|
| 名册标题文字 `.member-sidebar-title strong`（队员页与团队页共用） | 13px / 600 | 保持 13px / 600 |
| 名册角色 `.member-sidebar-row small` | 11px | 11.5px，`--muted` |
| 个人资料入口 `.personal-roster-entry` | 上内边距 16px | 12px |
| 详情页 `.member-detail-page` | 最宽 880px | 930px，居中 |
| 页头 | 下内边距 24px，下外边距 28px | 20px，0；保留下边线 |
| 姓名 `h1` | 23px | 20px / 600，行高 1.4 |
| 分区 `.member-editor-section`（≥1220px） | 左侧 104px 标题列加字段列 | **单列**：标题在字段上方，间距 14px |
| 身份信息分区 | 上 0、下 24px | 上 17px、下 22px |
| 运行配置分区 | 上下 24px | 上下 22px |
| 分区标题 `h2` | 14px / 550 | 14px / 600 |
| 字段标签 | 12px | 12.5px，`--muted` |
| 身份字段间距 | 18px | 14px |
| 专业职责输入框最小高 | 96px | 76px |
| “更多设定”上距 / 折叠按钮最小高 | 18px / 34px | 6px / 32px |
| 保存行上距 | 18px | 10px |

## 4. 团队与队长

位置：`apps/desktop/src/renderer/src/Teams.css`。

| 元素 | 现状 | 改为 |
|---|---|---|
| 团队列表“添加” `.team-add` | 透明底，`--muted` | 浅色调：`--neutral-hover` 底、`--ink` 字、1px `--line` 边；悬停 `--neutral-selected` |
| 团队列表行 `.team-list-row` | 最小高 68px，上下 12px，6px 圆角 | 60px，上下 8px，7px 圆角 |
| 团队名 / 说明 | 500 / 11px | 550 / 11.5px |
| 详情页 / 表单 | 最宽 880px | 详情 930px；≥1220px 时表单最宽 940px 居中 |
| 页头 | 下内边距 24px | 20px；标题行高 28px |
| “新对话” `.team-start-button` | 12px / 400，6px 圆角，间距 5px | 12.5px / 500，7px 圆角，间距 7px，高 33px；颜色不变 |
| 内容区间距 `.team-editor-content` | 24px | 18px |
| 字段标签 | 12px | 12.5px，`--muted` |
| 团队指引 `.team-guidance-block` | 内边距 18px | `14px 16px`；标题 13px / 600；预览行高 1.7，上距 4px；底色与圆角不变 |
| 队员行 `.team-member-row` | 最小高 68px，`12px 14px` | 56px，`10px 12px` |
| 队员姓名与角色（≥1210px） | 两行堆叠，角色 11px | **同一行两列**：`.team-member-identity` 为 `grid-template-columns: minmax(90px, 135px) minmax(92px, 1fr)`，间距 16px；角色 12.5px `--muted` |
| 队长标记 `.team-lead-badge` | 10px / 400，上下 1px | 11px / 500，上下 2px；仍在姓名旁 |
| 保存行上距 | 0 | 10px |

窗口窄于 1210px 或详情容器窄于 580px 时，姓名与角色分两行，给行操作留出空间。

## 5. 通用设置

通用设置样式位于 `apps/desktop/src/renderer/src/settings-workspace.css`。

| 元素 | 现状 | 改为 |
|---|---|---|
| 通用页标题 `.settings-panel-general .settings-page-heading h1`（其他设置页保持原样） | 24px / 620 | 22px / 600，行高 30px，字距 -0.02em |
| 分区 `.general-settings-section`（≥1100px） | 单列，标题在上 | **左侧 140px 标题列 + 右侧内容**，列间距 22px；上下内边距 20px |
| 分区标题 `h2` | 15px，行高 18px | 14px / 600，行高 22px；“界面语言”标题与分段控件垂直居中，其余标题上距 6px |
| 启动位置选项 `.startup-location-option` | `14px 16px`，最小高 70px | `12px 14px`，最小高 60px。选中和悬停均保持 `--home-surface` 底，描边用 `--line-strong`。选中项另有单选圆点 |
| 选项说明 `small` | 10.5px | 11.5px，行高 1.5 |
| 新对话配置 `.general-configurator`（≥1100px） | 逐行堆叠 | 两列网格 `minmax(0, 1fr) minmax(190px, 42%)`，间距 12px：“默认配置”与队员选择同一行，“默认队长”与其选择同一行；保存行和“单独设置的项目”跨整行 |
| 会话开关行（自动打开执行台、会话任务、记忆、世界地图） | 上 14px、下 0，最小高 50px | 上下 10px，46px |

窄于 1100px 回到单列。

## 6. 不做的部分

| 内容 | 原因 |
|---|---|
| 隐藏本人名字、省略紧邻的回复引用、带边框的浮动操作栏、22px 行距 | 2026-12-10 评审未通过 |
| @ 提及改为黑色加粗 | 与 Markdown 粗体无法区分，提及可点开身份卡，保留 `--mention-ink` |
| 执行条“执行中”文字 | 见 §1.2 |
| 执行条转圈、使命“进行中”图标改用主题操作色 | 规范要求中性；在朝霞、绯夜主题下会变红，像出错 |
| 气泡圆角 12px → 10px | [消息规范](../../ui/components/conversation-messages.md)和 DESIGN.md 保留生产气泡几何 |
| 「新使命」改为实心主按钮 | 与 [D114](decisions.md#v1-72-d114) 的浅色调创建入口冲突 |
| 使命未读改为主题色 | 侧栏「使命板」的未读点仍是蓝色，两处应一致；[使命板规范](../../ui/components/mission-board.md#看板与导航)维持蓝色 |
| 使命卡头像 23px → 22px / 19px | 验收要求 23px 头像、7px 重叠 |
| 队员、团队选中行改用操作色混合底 | DESIGN.md 要求安静的中性选中面，保留现值 |
| 团队指引底色、队员列表圆角的细微差别 | 原则第 3 条 |
| 全局 token 重映射（`--surface-selected`、`--focus`、`accent-color` 等）和全局焦点样式 | 影响全 App，交互稿只验证了 6 个画面；需要时另提 |
| 定时任务、外观页 | 本次不改 |
| 会话顶栏下边线 | R1 合入后用户确认不需要，顶栏保持无下边线 |

## 7. 测试

依照[最小验证矩阵](../../development/local-workflow.md#最小验证矩阵)选择以下检查。

- `pnpm test` 检查预览文本、主题令牌、接收者占位、提示字号、装饰线和不可发送状态。
- `pnpm test:run-presence-ui` 检查真实 DOM 中的预览图标、消息顺序、隐藏操作的高度与命中、键盘聚焦、
  独立执行条的 32px 间距和执行续段的 4px 间距、附件、停止确认、恢复状态、长消息重排、窄窗口和触控。长回复样例按 1.7 行高调整文本长度，
  折叠与展开详情时仍需跨过生产环境的 320px 分组阈值。附件准备完成后，文件名与类型分开呈现，
  通过移除按钮的无障碍名称校验完整文件名。
- `pnpm test:mission-board` 检查短列背景、拖放范围、色点、23px 头像、7px 重叠及看板与列表的底栏高度。
  共用的中英文设置场景检查界面语言标题和控件垂直居中。
- `node --test scripts/lib/member-editor.test.mjs` 检查名册标题文字的实际字号。
  `pnpm test:settings-workspace`、`pnpm test:member-runtime-apply` 和队员创建专项覆盖表单及保存行为。
- `pnpm accept:runtime-activity-ui`、`pnpm accept:structured-mentions-ui` 在隔离数据目录使用打包应用。后者检查身份卡两个按钮同排显示。结果与未覆盖项见[实施与验证](#实施与验证)。

## 8. 验收标准

- 五套配色（日间、夜间、晨雾、朝霞、绯夜）× `1040×700`、`1440×920`、`2560×1440` 截图，与交互稿建议侧逐场景比对：§1–§5 的数值生效，§6 的内容保持现状。
- [全部配色覆盖矩阵](../../ui/qa/theme-matrix.md)中的文字对比度不低于 4.5:1（交互稿实测最低 4.73）。
- 页面无横向溢出，窄窗口中的看板允许列区内部横向滚动。200% 缩放可用。
- 粗指针、≤760px 与 Mobile Web 的消息操作仍为常显并占行。

## 9. 文档落地

下列规范与实现同步更新。

| 文档 | 修改 |
|---|---|
| [conversation-messages.md](../../ui/components/conversation-messages.md#消息操作与时间) | 操作行：细指针下未显现时不占行，显现时在正文下方原位出现、外观同常显行；普通历史消息后留 32px，常显操作行之后 24px |
| [conversation-execution.md](../../ui/components/conversation-execution.md#执行行的进展与操作) | “命令保留既有工具图标”改为不显示工具图标；执行条 44px、1px `--line` 边框、`--execution-running-surface` 底；耗时改为 `--muted` |
| [execution-tools.md](../../ui/components/execution-tools.md) | 会话执行行保留原有字体分工，省去工具图标 |
| [structured-mentions.md](../../ui/components/structured-mentions.md#锚定人物信息卡) | 身份卡的发消息和关闭按钮并排显示，窄窗口和粗指针各保留 44px 点击区 |
| [conversation-composer.md](../../ui/components/conversation-composer.md#recipient-continuation) | 路由轨两种状态共用 12px 文字、14px 图标，不显示左侧竖线；39px 占位不变 |
| [mission-board.md](../../ui/components/mission-board.md#看板与导航) | 标签改为色点加灰字；列底色随卡片，保留整列拖放。看板标题统一 600，保留未读标记 |
| [team-workspace.md](../../ui/components/team-workspace.md) | 宽屏队员行姓名与角色同行两列，队长标记在姓名旁 |
| [member-workspace.md](../../ui/surfaces/member-workspace.md) | 宽屏分区标题在字段上方，不再使用左侧标题列 |
| [settings-workspace.md](../../ui/surfaces/settings-workspace.md#通用) | 通用页宽屏使用 140px 左侧标题列；新对话配置两列 |
| [decisions.md](decisions.md#v1-72-d126) | D126 已接受，记录了间距与拖放范围的取舍 |
| [版本概览](README.md) | 索引指向实施与验证 |

## 10. 不保证的边界

- 带常显操作行的消息之后是“同作者续段”时，沿用该续段自己的 8px 或 20px，不套用 24px。
- 极窄的执行条（约 280px 以下）文字可能省略得更早；不为此加容器查询。
- 悬停显现的操作行与下一条消息之间只剩约 1px。下一条若是图片或卡片，视觉上会更近，但不重叠。

## 实施与验证

2026-12-13 在 `rovai/workspace-polish` 分支实施。执行台、导航、新对话配置页、本人资料表单、气泡几何、未读语义色、全局焦点和其他设置页保持原有规则。

- 生产组件使用隔离数据覆盖 11 个场景，包括会话、队员身份卡、两组工具动作、已完成会话、继续发给、使命看板与列表、队员、团队、通用设置。
  5 套配色分别采集 1040×700、1440×920、2560×1440 和 720×460（2 倍像素比）共 220 个画面。基线用相同数据和尺寸另采 220 个画面对照。
  10 个主场景的页面根节点均无横向溢出。在这些场景中对可见文字和实色背景做了 2140 次抽样，最低对比度 4.58∶1。抽样结果只覆盖所测元素。
- 五套配色下身份卡的两个按钮均在同一行，窄窗口和宽屏粗指针的两个点击区均为 44px。
  日间 1440×920 下，四条并行执行之间均留 32px，使命列表样例行高为 63px，界面语言标题和分段控件的中心线重合，队员和团队名册标题均为 13px。
- 日间 1440×920 下对照基线，抽查执行台 8 个、新对话 8 个、侧栏 4 个和本人资料表单 6 个元素的计算样式与尺寸，抽查项一致。
- `pnpm typecheck`、`pnpm test` 与 `pnpm package:mac` 通过。后者仅用于隔离验收。
- `pnpm test:run-presence-ui` 的 25 项测试全部通过。会话执行检查覆盖 38 个状态及 6 个窗口组合，
  同时验证鼠标与键盘操作、粗指针、200% 等效缩放、停止与恢复、长会话选择和滚动锚点。
- 使命板的 15 项 Electron 测试全部通过，涵盖等高拖放区域、短列底色、标签色点、23px 头像与 7px 重叠。通用设置验收覆盖主题和缩放。
  共用验收中的定时任务筛选按钮在有记录的概览页验证，保留中英文键盘焦点检查。
  队员运行配置、队员创建、新对话草稿恢复、团队保存与切换专项通过。
- 结构化提及与回复通过打包应用验收。200% 缩放下，等虚拟时间线重排稳定后定位引用，检查引用、输入框和操作按钮全部可见。
  另用受控 Runtime 检查输入、发送、执行条和完成后的回复。可发送时按钮用操作色，
  执行条含边框高 44px，停止按钮为 28px。执行完成后收起执行条，最新操作行保留位置，空输入的发送键回到中性色。
- 执行活动全量脚本 `pnpm accept:runtime-activity-ui` 在构造数据时读取已停用的根标记，
  并使用 ContextManifest v33，当前数据库要求 v49。未改动 Core 或数据库约束，未计为通过。

### 合入后的调整

2026-12-13 基于 `b8ae57bd5` 调整 §1.2 的执行条悬停和 §5 的启动位置卡片。沿用现有主题令牌、控件尺寸和交互。

- 在 1040×700 和 1440×920 下分别对照五套配色。启动位置沿用方案 B 的卡片和说明，悬停未选中卡片时也保持页面底色，只加强描边。
- 执行条采用方案一。真实鼠标分别悬停“继续”“重试”“停止”和打开区域，只有打开区域会让整条变色。
  “继续”“重试”的按钮底色与执行条底色之间的最大 RGB 通道差，按日间、夜间、晨雾、朝霞、绯夜顺序为 5、3、13、9、7，与选定交互稿一致。
- `pnpm test:run-presence-ui`、`pnpm test:settings-workspace`、`pnpm test`、`pnpm typecheck` 和 `pnpm docs:check` 均通过。

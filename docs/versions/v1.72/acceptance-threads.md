---
document_type: implementation-record
version: v1.72
authority: implementation-evidence
---

# v1.72 会话、消息与投递验收记录

各节中的协议版本、结果与限制均对应当次构建。本版范围及其他主题见[实施与验收](implementation-plan.md)。

| 专项 | 证据 |
| --- | --- |
| 投递与输入 | [投递领取延迟](delivery-claim-latency-proposal.md)、[排队提示时机](queue-status-timing-proposal.md)、[回执和执行状态](status-convergence-proposal.md)、[长会话输入性能](long-thread-input-performance.md)、[输入历史](input-history-implementation.md)、[消息搜索](model-context-change-message-search.md)、[单聊事实](model-context-change-single-chat-facts.md) |
| 消息与历史 | [消息导出](message-export-implementation.md)、[回复详情](reply-details-implementation.md)、[消息锚点](thread-user-anchors-verification.md)、[Thread 更名](thread-rename-verification.md)、[对话与使命引用](thread-reference-implementation.md)、[HTML 与选文引用](model-context-change-html-quotes-simple.md) |
| 项目级归档 | [批量归档、撤销与回归验证](project-archive-proposal.md#10-实施结果2026-12-05) |
| 团队工作 | [会话 Task 开关](task-capability-implementation.md)、[Team 管理](team-management-implementation.md)、[Mission 与 Team](mission-team-implementation.md)、[使命成员提及](mission-member-mentions-implementation.md)、[使命详情读取](mission-read-simplification.md) |

<a id="invite-recipients"></a>
## 发送时邀请与接收者（2026-12-23）

基于 `250306b2e` 实施[决定 D143](decisions.md#v1-72-d143)。邀请使用原有加入命令，投递仍使用[公开发送 v36](../../contracts/camp-message-send-v36.md)。没有改变数据库或草稿存储格式。

- `pnpm test:composer-input` 的隔离 Electron 与 Web 专项通过。检查加入记录和发送参数，确认取消勾选仍邀请、仅选中的人接收、广播包括新成员。一对一取消全部时原队员接收。点击普通发送后才有人离队时，本次不邀请、不发送，保留输入。回复已离队作者时保留引用，删除原消息后可取消引用并继续编辑。
- 用工作树的生产组件和固定会话数据在独立 Chrome 配置中复测，含改动前对照共 226 项通过。覆盖插话和排队、等待加入和发送时的名单、自动续发失效、首击输入、撤销与重做、中英文、200% 缩放和 320、360、390 CSS 像素宽的触屏模拟。
- 消息重新编辑和 Markdown 图表专项通过。`smoke-thread-reference-layout.mjs` 通过 71 项，`smoke-thread-references.mjs` 通过 34 项。`pnpm typecheck`、`pnpm test` 和 `pnpm docs:check` 通过。

本次用夹具验证 Renderer 和提交参数，未运行连接 Core 的打包应用、真实 Runtime 或手机实机。

<a id="thread-deletion-recovery"></a>
## 会话删除恢复与使命工作区清理（2026-12-23）

在 `49a167ba7` 上实施[删除恢复决定](decisions.md#v1-72-d142)。macOS 自动验收使用独立的数据库、HOME、技能目录、MCP 配置和本地 Git 仓库，未启动模型。

- 在 0.5.26 Host 造出七条试满五次后停下的删除，分别覆盖压缩观测、单聊已发布输入、旧附件发布记录、附件占用标记、文件锁、未提交文件及后两者并存。保留一个相邻会话作对照。
- 升级前先解除单独的文件锁。新 Host 首次查询无旧失败提示，约 76 秒后只有仍锁着附件的组合场景需要重试。相邻会话的消息、附件和关联仍在，外键检查通过。额外锁定的 Git 工作区解锁后自动清完。
- 解除最后一个附件锁后重启，约 61 秒后会话删除全部结束。连续重启两次，失败查询均为空，两个有未提交文件的工作区都可见且文件未变。移走其中一份临时文件并从使命板重试，该工作区和受管分支清理完成，另一份文件保留。
- Rust 删除回归中，分别去掉三条清理语句的任一条都会触发外键错误。隔离 Electron 使命板夹具覆盖中文原因、失败提示与重试。上述结果未覆盖 Windows 实机。
- SQLite 只读备份完成并关闭源连接后，在独立副本上调用本版渠道解绑与聚合删除函数。开启外键约束，逐个会话验证仅目标消失并回滚。全部通过，结束时会话、消息和附件总数与开始时一致。此次仅验证 SQL 路径，未启动指向副本的 Host 或执行文件清理。

<a id="composer-width"></a>
## 会话输入框与消息对齐（2026-12-23）

在 `01557a14a` 上实施[对齐提案](composer-width-proposal.md)，取舍见[决定 D140](decisions.md#v1-72-d140)。
变更限于 Renderer、测试和说明文档。会话引用的分类名称同步更新，引用协议、草稿格式和数据库版本保持不变。

在 macOS 上用独立的 Chrome 配置和生产组件复测。日间与夜间的测量值相同。表中偏移相对输入框对应边缘，正值向右，负值向左，单位为 CSS 像素。样例显示左侧消息导航。

| 窗口宽度 | 输入框宽度 | 执行行及来源左、右偏移 | 队员气泡左偏移 | 用户气泡右偏移 | 批准面板左、右偏移 |
| --- | --- | --- | --- | --- | --- |
| 2560、1920、1440 | 790 | 0、0 | 0 | 0 | 0、0 |
| 1230 | 790 | +29.5、+3.5 | +29.5 | +3.5 | 0、0 |
| 1160 | 790 | +64.5、−31.5 | +64.5 | −31.5 | 0、0 |
| 1040 | 741 | +100、−12 | +100 | −54 | 0、0 |

- 前三档的「已停止」横线对齐输入框。使命完整页和收起右侧面板的抽屉在 1160px 及以上时，简介卡和「开始使命」均对齐。文件预览、多选和编辑已发消息均未发生页面横向溢出。
- 在上述六档和 720px、390px 下，`@`、`/` 菜单与输入框的两边偏差均为 0，间距均为 6px。方向键、回车、Esc、分类切换和一对一排队条隐藏通过。后两档消息与执行行的尺寸和主干相同。
- `smoke-thread-reference-layout.mjs` 通过 71 项，`smoke-thread-references.mjs` 通过 34 项。1040×700 按 200% 缩放模拟为 520×350 CSS 像素。六行草稿时两种菜单均高 139px，同时带回复和附件时均高 96px，距顶栏均为 8px。输入区只有一个滚动条，光标可见。
- 无论草稿是否带回复和附件，按 Esc 或删除触发字符（`@` 或 `/`）关闭菜单后，输入区都恢复原高度，光标仍可见。在同一窗口模拟 175% 缩放（594×400 CSS 像素），用七行草稿单独复测，结果相同。
- `agent-message-width.test.mjs` 验证宽窗口正文上限 764px、表格和代码内容上限 930px。开启消息导航并把会话区缩至 965px 或 420px，长代码仅在气泡内滚动。

`pnpm typecheck`、`pnpm docs:check` 和 `pnpm test` 通过。界面专项在隔离目录复测，`test:composer-input`、`test:run-presence-ui`、`test:message-export-ui`、`test:message-anchors`、`test:approval-dock`、`test:file-preview-layout`、`test:camp-fast-layout` 通过。

两组界面测试各有失败，在 `01557a14a` 上逐条复现。`test:mission-board` 通过 14/15，剩余一条为刷新后重复定位来源。`test:camp-open-projection` 通过 11/15，余下四条涉及阅读位置、执行窗口分页、消息分组和图片菜单复制。首次运行期间系统负载较高，超时项单独复跑，按完整复跑结果记录。

macOS arm64 本地包使用独立的用户数据和 Skill 目录。`accept-structured-mentions-ui.mjs` 和 `capture-camp-inspectors.mjs` 完整通过。以下两项脚本仅核对本次涉及的断言。

- `accept-project-file-references.mjs` 等待搜索结果的目标会话，避免切到上一条结果。桌面与本机 Host Web 均通过文件菜单图标、两侧、间距和快速对话分类检查。Web 端原有目录草稿写入等待超时，未覆盖后续复制和粘贴流程。
- `accept-runtime-activity-ui.mjs` 的旧数据准备步骤读取已停用的 `.runtime-camp-files-root.json` 而中断。改用结构化提及验收数据，在同一打包版单独执行宽度采集和断言。1799px、2560px 下输入框和消息列分别为 790px、874px，中线偏差为 0。

未使用真实模型，未验收 Windows 和真机手机。

## 引用批注发送与移除（2026-12-22）

在 `14a7c200b` 上实现[引用交互](../../ui/components/conversation-composer.md#多段消息选文引用)与[桌面发送快捷键](../../contracts/desktop-shortcuts-v3.md)。沿用原草稿命令和本机偏好格式。

macOS 上使用独立 Electron 用户目录和受控数据，未启动 Core 或真实 Runtime。

- `pnpm test:message-quotes` 覆盖两个批注入口、输入法和重复按键、慢保存时切换会话或焦点、移除中断后重试、多人署名与历史只读展示。
- `pnpm test:shortcut-settings` 验证两种发送偏好、悬停提示和仅批注发送，覆盖 macOS 和模拟的 Windows 键位。Linux 键位由单元测试覆盖。
- `scripts/lib/single-chat-panel.test.mjs` 的输入历史、面板布局与排队撤回用例通过。移除三段引用后正文保留。发送被拒后可用原批注重试，草稿版本不重复递增。
- `pnpm test:message-anchors` 和 `pnpm test:thread-fork` 通过。副本中可定位的引用跳到副本内的来源，范围外引用保留选文与作者。

## 定时任务新会话（2026-12-22）

[决定 D139](decisions.md#v1-72-d139) 仅影响新建会话。对照 `main` 的 `dd0cbbc224b6`，数据库版本仍为 199，建表文件和迁移代码均未改动。

在隔离测试库中，主线逻辑创建的会话为 `group`，运行中普通发送的消息进入群聊投递。修改后，按计划触发和立即运行创建的会话与
`camp.created` 事件均记录 `one_on_one`。测试在队员运行时用普通发送追加两条消息，两条均进入队列，当前执行结束后第一条发布，第二条继续等待。

`cargo test -p rovai-core --features extended-tests --lib -- automation thread_pending_input::tests::` 共 9 项通过，未访问日常库。
`cargo fmt --check`、`cargo check --workspace`、`pnpm typecheck` 和 `pnpm docs:check` 均通过。

## 桌面一对一会话标题栏（2026-12-22）

`node --test --test-name-pattern="one-on-one desktop header" scripts/lib/run-presence.test.mjs` 使用隔离 Chrome 和一项任务。
1280px 下，原样式会遮挡“任务 1”的计数。仅恢复留白、保留原按钮位置时，测试检出“展开预览区”仍被目录按钮遮挡。
完整修复后，计数和按钮的中心均能命中。用例实际展开和收起预览，检查 860px 下的查找按钮、1600px 下的独立目录列，
并核对有无项目目录及升级为群聊后的间距。

另在 860、1040、1110、1111、1280、1440、1600、2560px 和两个模拟 200% 缩放的视口下检查关闭预览、打开预览、
打开目录和升级为群聊后保留预览四种状态，40 组均无重叠或误点。
`pnpm test:run-presence-ui` 26 项全部通过，标题栏、文件预览、目录和主题相关 Vitest 8 个文件共 135 项通过。
`pnpm typecheck` 和 `pnpm docs:check` 通过。

## 续发与回复接收者（2026-12-22）

[R5](mention-only-recipients-proposal.md#r5-本轮改动) 在 [R4](#提及与接收者2026-12-20) 的投递规则上调整桌面与 Web 共用的公开会话输入框。参见[草稿合同 v30](../../contracts/camp-composer-draft-v30.md)、[接收者行](../../ui/components/conversation-composer.md#接收者提示与邀请)与[决定 D137](decisions.md#v1-72-d137)。

- 续发与队长可双向切换，菜单保持展开，焦点停留在点击的行。点已选项没有新增草稿修订。切换会话再回来仍选队长，原候选仍可选。没有候选时菜单只列队长。
- 编辑时在保存间隔内加上又删去成员提及，或单独删除广播，本稿立即选择队长。两人中取消续发对象后删光提及并立即回车，提交正文只含剩余文字，收件人只有队长。预览带提及的历史再按 Esc 保留原选择。
- 回复爱丽丝并提及另一人，分别取消双方后提交。取消爱丽丝时等待本机保存，确认提交仍带原消息 ID、爱丽丝的 `mentionOnly` 和另一人的普通提及。只剩一人时取消被拒绝。补选后两人也都可取消，删到只剩被取消的人时阻断发送。
- 候选人申请离开、已离队或资料不可用时要求补选。已选队长或候选人成为队长时免补选。点击发送后立即让候选人申请离开，确认没有发起发送，原文留在输入框并提示补选。
- Web 发送恢复只匹配允许的草稿与提交组合。选择队长或正文有明确提及时，旧候选不会进入下一稿。

在独立 Electron 用户目录用真实编辑器和模拟发送回执验证。设置 `ROVAI_INVITE_EVIDENCE_DIR` 为绝对路径运行 `pnpm test:composer-input` 可采集场景 2–5 和 9–13 的日夜截图。桌面为 1040 × 700，手机视口为 390 × 844，后者菜单宽 366px。界面测试未连接 Core，未使用实体手机。

两组界面集成测试各通过 3 项，覆盖接收者、插话、历史和重新挂载。隔离 Chrome 核对本地浏览页 `docs/prototypes/mention-recipients-r5-20261222/index.html` 的 36 张截图及两种视口。浏览页与截图按原型目录规则仅存于本地。

```sh
ROVAI_REQUIRE_ELECTRON_INTEGRATION=1 pnpm test:composer-input
ROVAI_REQUIRE_ELECTRON_INTEGRATION=1 node --test --test-name-pattern='Steer uses|public input history|public Camp draft' scripts/lib/camp-open-projection.test.mjs
```

`pnpm typecheck`、`pnpm docs:check`、`pnpm build:desktop` 均通过。首次全量测试有 3 项超时，相关两个文件单独串行通过。保持原有断言和超时，使用 `VITEST_MAX_WORKERS=3 pnpm test` 重跑通过。Vitest 通过 3,632 项、跳过 2 项，末组 Node 回归通过 456 项、跳过 2 项 Windows 用例。

### 补验回复的投递与领取

在 `d38ca7ab3` 的临时源码副本中，给 Core 既有的 `inline_reply_preserves_its_parent_and_never_falls_back_to_another_recipient` 用例临时增加断言，与 `inline_mentions_are_the_only_addressing_authority` 一起运行，两项通过。额外断言只用于本次验收，未写入仓库测试。

临时 SQLite 中两名成员均在队，以队长 A 的消息为父消息，提交带 `mentionOnly: true` 的 @A 和普通 @B。检查 `camp_message` 确认父消息 ID 和 A 的标记保留，寻址名单只有 B。`camp_message_delivery` 仅生成一条给 B 的等待投递。调用 `claim_waiting_delivery_batches` 后仅有一条 `agent_run`，经会话和投递关联确认归属 B。验证止于任务领取，未启动模型 Runtime，未在日常版发送。

## 提及与接收者（2026-12-20）

按 [R4](mention-only-recipients-proposal.md#8-验证) 验收。用户在公开会话输入「@A 请让 @B 跑回归」并取消 B 后，正文和会话快照仍包含两处提及，只有 A 收到投递。删除 @A 后保留 B 的标记，发送和原地编辑保存分别受阻。新增普通提及或手动勾选可以恢复发送。

- 临时 SQLite。发送与原地编辑共享寻址。空显式名单会留下可重放的拒绝回执，不增加消息、投递或运行。编辑只改标记，两份已领取的旧输入保留原正文和地址，原运行取消，剩余接收者重新入队并被领取。消息重读和非队长延续使用新名单。
- 隔离 Electron。覆盖最后一人的锁定、延续切回队长、只改勾选立即发送、广播后恢复、回复和替代接收者、历史预览与 Esc、撤回回填、原地编辑与复制剪切。两个可插话的执行同时存在时，预览和提交都只保留接收者的目标。
- 隔离 Chrome。使用当前 Renderer 和示例会话，分别采集 1430 × 880 桌面及 390 × 844 触控视口的日夜截图。每套 12 张，含选择接收者及其展开状态。桌面按钮高 28px，手机按钮高 44px、菜单宽 366px、选项高 48px。截图浏览页仅保存在本机工作树的 `docs/prototypes/mention-only-20261217/r4-acceptance/index.html`，遵循原型目录的忽略规则。

```sh
cargo test -p rovai-core --lib --features slow-tests -- snapshot_projects_current_names_from_structured_mentions camp_content:: camp_attachment:: collaboration:: delivery_queue:: message_mutations_regroup_ordinary_retries_and_preserve_frozen_inputs
ROVAI_REQUIRE_ELECTRON_INTEGRATION=1 pnpm test:composer-input
ROVAI_REQUIRE_ELECTRON_INTEGRATION=1 node --test --test-name-pattern='Steer uses|public input history|public Camp draft' scripts/lib/camp-open-projection.test.mjs
```

上述 65 项 Core 测试及两组各 3 项界面集成测试通过。另通过 `cargo fmt --all --check`、`pnpm test:rust:pr`、`pnpm typecheck`、`pnpm test` 和 `pnpm build:desktop`。Vitest 通过 3,622 项、跳过 2 项，末组 Node 回归跳过 2 项 Windows 用例。界面使用隔离数据和模拟传输，未连接真实模型 Runtime，未在实体手机上验收。

## 使命卡标签（2026-12-20）

在 macOS 上用隔离的 Electron 和 Chrome 验收[使命板](../../ui/components/mission-board.md)。样本包含长项目名、24 字标签和带 8 个标签的使命。

- `ROVAI_REQUIRE_ELECTRON_INTEGRATION=1 pnpm test:mission-board` 的 15 项用例全部通过。标签行从 150px 到 250px 每次增加 0.25px，401 个宽度下标签和「+N」合计最多两行。另验了放宽后显示全部标签、筛选命中项排前、点击「+N」打开使命，以及列表和会话使命卡保留全部标签。
- 五套内置主题下检查长内容看板。Porcelain Day 和 Steel Night 另对照普通内容、列表、抽屉、窄窗口和标签筛选。样本 M-024 在 1266px 和 1267px 窗口中分别折叠 4 个和 3 个标签，卡高均为 156px。执行中的项目名与双弧至少相隔 10px。
- Chrome 触屏模拟下，390px 宽的手机看板可展示全部 8 个标签，360px 和 320px 下分别折叠 1 个和 3 个。点按「+3」可查看全部标签。未做真机验收。

## 图片阅读与复制（2026-12-15）

在隔离的 Electron 和 Chrome 夹具中验收共享阅读器和导出预览。图片复制测试截获 `ClipboardItem` 并解码 PNG。

macOS 隔离 Electron 在 1440 × 920 窗口下采集了[文件图片右键菜单](evidence/image-reading-menu.png)和[复制成功提示](evidence/image-reading-copy.png)。
黑色区域是放大至 153% 的测试图，图像边缘包含用于校验透明度的像素。复制提示位于图片底部，避开下方缩放工具栏。

- `pnpm test:file-preview-layout` 检查滚轮锚点、拖动、键盘菜单、路径操作和阅读位置。2600 × 1800 的图片放大后复制仍为原尺寸，保留透明像素。
- `pnpm test:image-gallery` 检查消息大图在适应尺寸反向缩放、放大后缩窄窗口和关闭重开，外框随可用空间收窄。
- `pnpm test:markdown-mermaid` 在两端验证右键菜单可点击、Escape 分层关闭、图片按两倍尺寸复制，顶部仍复制源码。
- `pnpm test:message-export-ui` 覆盖选中消息、完整会话和移动端入口。选中消息样例复制与下载的 PNG 均为 1440 × 2320。检查拒绝写入、超长、切换格式和重新打开时的提示与操作状态。

文件预览完整回归在基线 `891b140c8` 的已有会话发消息步骤同样超时。预填草稿只对待激活会话生效，已有会话改用编辑器输入，保留原布局断言。修正后完整回归通过，图片菜单的前景和背景核对了五套主题。

## 跨会话发送与来源跳转（2026-12-13）

将 `264d074eb` 与主线 `cd32268a5` 合并后，在 macOS 复验。投影 schema 为 195，迁移为 245。保留从 schema 61 直接升级的路径。

Core 的 `team_tool::tests` 在扩展测试中覆盖以下三个入口。最小复跑命令为 `cargo test -p rovai-core --lib --features extended-tests cross_thread_`。三项都要在真实 SQLite 事务中建立两个会话，分别观察来源与目标的成员、消息或回执。已有单会话用例无法区分两边的权限和清理时机。

| 用例 | 防止的回归 |
| --- | --- |
| `cross_thread_send_rolls_back_invitations_replays_and_survives_source_deletion` | 邀请未随失败发送回滚、重放重复投递、来源删除影响目标历史。本次扩展同一用例，复现了来源删除已受理、清理尚未执行时仍能预览文件的问题，修复后即刻撤销来源授予的预览权限。 |
| `cross_thread_addressing_and_receipts_follow_the_owning_thread` | 同一队员跨会话收信被误判为本会话自发、删除时清错回执、跨会话投递失败时误发通知。 |
| `cross_thread_access_and_channel_membership_boundaries` | 读取错误会话的成员、绕过渠道限制邀请或插话。 |

`pnpm test:rust:pr` 通过 261 项，定向扩展测试通过 88 项，慢速测试通过 41 项。隔离 Electron 下 `pnpm test:message-anchors` 和 `pnpm test:message-quotes` 均通过。修改前，翻到最近 20 条以外的消息后，来源改名仍显示旧标题。修改后，[来源按钮](evidence/cross-thread-origin.png)会更新，点击区域至少为 28 × 28 CSS 像素。[来源删除后](evidence/cross-thread-deleted-origin.png)显示不可点击的提示，迟到的改名响应也不会恢复按钮。

本次未调用真实模型。模型表现与未覆盖范围沿用 [R8 离线回放记录](model-context-change-cross-thread.md#r7-六轮离线回放2026-12-12)。

## 队员消息转交脚注（2026-12-13）

隔离 Chrome 用生产组件渲染单人和双人转交。在五套配色的 1040×700、1440×920 和 2560×1440 窗口下，
两条[转交脚注](../../ui/components/conversation-messages.md#a2a-会话消息)与基线 `cb156e7fa` 仅隐藏线尾圆点后的截图逐像素一致。
720×460 视口下拐角线、文字位置和收件人顺序也保持不变。1440×920 下逐套配色验证了点击或按 Enter 打开队员资料、按 Esc 关闭。

## 输入框网址与附件菜单（2026-12-08）

以 `22ba39d7b` 为基线，在 `rovai/web-link-interactions` 实施。Composer 的网页图标与链接样式随编辑器显示，
保存、撤销和发送仍以原文字段为准。裸网址尾部连续输入保持样式，Markdown 全文识别在输入停顿后合并执行。
粘贴单个 HTTP/HTTPS 网址补足分隔空格。公屏、单聊和使命描述使用紧凑链接菜单，文件和图片菜单按动作宽度布局。
[消息与附件交互](../../ui/components/conversation-messages.md#文字网页链接与代码)

隔离 macOS Electron 检查中文续写、组合输入、选文、粘贴单次撤销、键盘菜单和使命弹窗焦点。
隔离 Chrome 检查五套主题的链接菜单、单聊目标命中和原生撤销，以及用户文件卡、队员文件行和 Composer 图片的紧凑菜单。
`pnpm typecheck` 通过，Vitest 为 3550 通过、2 跳过。完整 Node 回归的 Product Contract 方法数断言失败，
基线同为实际 193、预期 191。完整图片用例在等待 Composer 缩略图时超时，基线可复现。

审查补测在 macOS Electron 中读取撤销、重做后的首帧。修复前撤销首帧缺少链接节点。修复后两个首帧均显示
正确链接，每次操作产生一个草稿版本。隔离 Chrome 实测附件和图片菜单的复制图标描边约为 1.29 px，
与各自的打开、保存图标一致。

12 月 9 日在基线 `0649b8002` 用隔离 macOS Electron 重放 `http://www.baidu.com` 后的中文输入法事件。
基线采到了链接样式消失的帧。修复后的逐帧回归覆盖紧接网址、隔空格确认候选字，以及取消组合输入。
全部场景保持原网址着色，紧接网址的已确认中文按现有规则进入链接。Composer 的 53 个原生场景及
Chrome 链接回归通过。完整套件的草稿邀请用例在等待仅含 @ 的发送按钮时超时，基线复现同一失败。

## 队员卡片与资料页发消息（2026-12-03）

独立 Electron 验收先建立两份给同一队员的草稿，验证资料页打开最近编辑的一份。将另一份首发后，资料页仍打开未发送的草稿。把草稿收件人换成另一人后，资料页打开新的空白单人草稿，可以直接输入。保留快速对话草稿，再点目录项目中消息作者的头像和「发消息」，会在该项目另开草稿，输入框里没有来源引用。之后从卡片与资料页均可继续同一份项目草稿。未配置智能体的队员仍可先写正文，发送区显示原因和「配置智能体」入口。复验命令为 `pnpm test:member-creation`。[草稿合同](../../contracts/camp-composer-draft-v24.md) · [决定](decisions.md#v1-72-d105)

## 首条消息与草稿（2026-12-02）

首发沿用原输入框和选人托盘。普通文本、点名队员和全员广播分别使用自己的接收者资格。名单与队长随有内容的本机草稿恢复。资料页先复用同项目已激活的一对一，再按本地编辑时间选取名单匹配的草稿。排队预览由同一 Core 读事务提供。[草稿合同](../../contracts/camp-composer-draft-v23.md) · [打开会话合同](../../contracts/camp-open-projection-v34.md)

隔离的 macOS 打包 App 使用三份全新 userData 完成引导。验收脚本记录点击「开始对话」至首次观察到可编辑、可见输入框的时间，分别为 125、106、104 ms，观察间隔 100 ms。四位初始队员均继承所选智能体。本轮保留这一步的配置顺序。

定时任务列表与执行历史使用更新事件、重连和重新可见后的读取。全部跳过的调度批次以及通知领取、送达与失败会刷新界面。执行历史按页取运行后再汇总通知。团队列表只读一次，缺少默认队长时才计算活跃人数。

隔离内存 SQLite 使用生产通知表及索引，在 10 条未来待发通知上重复测量 45 次。检查就绪和读取截止时间两条查询合计中位耗时在 1 万条已发记录时为 0.374 ms，在 10 万条时为 3.977 ms。迁移 241 为待发通知的可用时间增加部分索引，并只取最早的通知截止时间。10 万条已发加 10 条待发时为 0.0013 ms，加 10,010 条待发时为 0.0015 ms。数据来自测试夹具。

独立 Electron 验证了资料页复用顺序、未配置队员草稿的本地提示，以及手选收件人与正文跨窗口重建。随后完全退出 Electron，用同一隔离 userData 启动新进程，原草稿恢复了手选的木瓦和正文，普通发送只提交一次。生产 Renderer 的 Chrome 回归覆盖了广播恢复后的完整名单与全员令牌、单成员团队、输入法回车、拼音选择、整组撤销及队长恢复。目录与快速对话双向切换时，失败会保留已有附件和正文，等待中的发送与附件准备均未落到旧项目。成功后等待中的发送执行一次。版本冲突与目录无法访问分别使用自己的提示。

同一份 SQLite 测试数据分别执行改动前后的生产团队列表 SQL，用 trace 回调计数。1 支团队从 2 次查询变为 1 次，100 支从 101 次变为 1 次。含同一创建时间、逆序插入的团队逐行比较，排序、成员、队长、指导和版本一致。以 1 万条已发送通知和 10 条未来通知重测上面的两条查询，预热 10 次后取 45 次中位数，结果从 0.3593 ms 降至 0.0014 ms。

Core 回归验证了普通正文、点名、广播、缺队长时的寻址，以及一对一的运行中、等待领取、已有排队项和空闲四种状态。定时任务的 Chrome 回归保持执行历史展开，逐次送入正常结束、通知失败、通知送达及整批跳过事件，列表和历史都重新读取。Core 回归验证了成功结果和渠道通知独立结算。

隔离 Debian 桌面使用 Orca 43.1、Chromium 156 和 1040×700 视口，分别切换浅色和深色。实际朗读记录覆盖默认队长、点名队员、全员、「继续发给」和「配置智能体」按钮。纯键盘进入选人面板后，空回车保留面板。输入拼音后先听到「按回车选择奥黛丽」，再按回车选中。输入框在草稿就绪后进入可访问性树，复测时四种收件人的输入框均被读作可编辑文本框。

首发提示条在 1040×700 和 1440×920 的隔离 Chrome 窗口复验。五套配色下，项目切换失败和收件人未配置两种提示的左右边缘均与选人托盘重合，垂直间距为 6px。「重试」和「选择其他项目」之间的实测间距为 10px。

## 导航搜索

项目列表有无滚动条，品牌行搜索按钮的右缘均与一级入口行齐平。在 270px 和 200px 侧栏内，两者的右缘分别位于 x=259px 和 x=189px。
生产组件在提案数据下的项目列表上移 42px，1440×920 可完整显示 16 行，1040×700 可显示 8 行。
键盘焦点与手机抽屉入口分别由导航外壳和移动 Web 验收覆盖。

按 Thread 内确认的 R3 在 `rovai/navigation-search` 实施，基线为 `85d5c5797`。Desktop 与 Web 共用搜索面板，
名称和正文采用独立只读请求，消息命中沿现有打开会话流程进入带锚点的会话内查找。没有数据库迁移。
R3 提案留作本地评审材料。现行协议和界面规则见 [Navigation Search v1](../../contracts/navigation-search-v1.md)
和 [App Shell 导航](../../ui/components/app-shell-navigation.md#会话搜索)，取舍见 [V1.72-D90](decisions.md#v1-72-d90)。
正文摘要和会话内查找按 Unicode 码点转小写，与 Core 一致。希腊词尾大写 `Σ` 因此按 `σ` 匹配。

Renderer 状态测试覆盖查询版本、输入法、窗口级单飞、名称失败保留旧行、待执行回车取消和续扫。
`read_model::navigation_search` 拥有名称优先级、初次集结改名后的别名失效、编号、摘要，以及 SQLite 跨会话顺序、可见性、
正文署名与续扫。纯函数覆盖匹配矩阵，SQLite 验证第 21 项跨页、会话中途耗尽预算以及两类请求的可见范围。
最小命令为 `cargo test -p rovai-core --features extended-tests --lib read_model::navigation_search::tests`。
原会话内查找用例直接走生产路径，验证命中次序、字符偏移以及写入前后重用连接所见的快照。

隔离 Electron 检查名称先出、追加正文、带锚点定位、改删提示、真实按键续扫和空态／状态行尺寸，
并覆盖五套主题下的 1040×700 和 1440×920。隔离 Host 和生产 Web 在 390px 下用 30,001 条较新消息覆盖
首个正文请求、五轮自动续扫、触屏继续，以及缩短视口后的使命整页定位。1440px 的抽屉验收核对了资料缺失的
队员在结果内与时间线的署名。真实手机软键盘与读屏仍需设备验收。

R3 初次验收用 macOS 优化构建，通过 Core stdio 在 1 万个会话、单个长会话内 5 万条公开消息的隔离数据上计时。
端到端计时包含排队、快照准备、扫描和响应开销。
稀有词续扫 11 页定位到第一条消息。保留单页 5,000 条和 20 个会话命中，软时间预算从 R3 的 100ms 调为 45ms。
复用空闲只读连接，每次请求重新开事务，减少并发发消息时建立连接带来的延迟。

| 场景 | p95 |
| --- | ---: |
| 常见词与零命中，正文首轮（各 20 样本） | 中文 11.7ms，英文 5.1ms，零命中 8.4ms |
| 找到最早命中的续扫（11 页） | 25.5ms |
| 两组名称和正文并发，含会话内查找（各 40 个名称和正文请求） | 名称 14.9ms，正文 49.2ms |
| 并发搜索时 Core 打开长会话、Find 命中并取回目标附近消息（20 样本） | 53.3ms |
| 发送公开消息，无执行请求（每组 24 样本） | 基线 4.7ms，并发正文搜索 6.1ms |
| 打开另一会话（每组 24 样本） | 基线 1.6ms，并发正文搜索 2.2ms |

## 继续执行并入普通队列（2026-11-19）

来源输入按普通消息重新投递。迁移 231 / schema 181 转换旧等待清单并退役续做专用结构。
同队员按消息顺序领取预算允许的前缀，队首和锚点沿用实际选入输入。
定向回归覆盖重复点击、部分领取后重投、改投与删除、旧等待清单转换和事务回滚。A′、B、D 可合入同一批，
预算只容纳 A′、B 时锚点取 B，D 留在普通队列。浏览器已验证执行卡与消息回执，隔离 Core 通过停止后重投的完整流程。
默认 Rust workspace 486 项通过、1 项忽略。Vitest 3352 项通过、2 项跳过。
Core 扩展套件首轮 1027 项通过、14 项失败、8 项忽略。修正夹具后，6 项在最终源码上定向通过，
其余 8 项在干净的基线 `1a9fdda25` 上复现相同断言失败。12 个真实模型对照用例待确定 Judge 与运行预算。
[继续执行合同](../../contracts/agent-run-continuation-v5.md) · [模型输入前后对照](model-context-change-ordinary-redelivery.md)

r2 在同一入口将修改标记和配套提示纳入 claim 的字节预算。Migration 232 将 projection schema 升至 182。
公共 Formatter/Manifest 45/45、Facts 14、Profile 15。旧 claim 和已物化输入按原证据恢复。
验收覆盖实际交给 Runtime 的消息顺序、编辑字段及提示，以及旧版 claim 的恢复。

## 会话与使命归档（2026-11-19）

迁移 230 在主线 schema 179 上添加归档字段和部分索引，升级至 schema 180。Core 用 Thread ID 游标分批返回摘要，界面取齐后按项目分组。见 [Thread Archive v1](../../contracts/thread-archive-v1.md)。

`cargo test -p rovai-core --lib thread_archive` 覆盖归档事务回滚、当前 Thread 全部执行的取消、幂等和按 ID 分页。`node scripts/smoke-stop-continue.mjs --archive` 通过真实 Core 与测试运行时验证进程退出和恢复后的执行终态。设置页与使命板的 Electron 验收覆盖跨页归组、错误保留、草稿离开和旧链接跳转。

## 公共消息编辑、删除与撤回（2026-11-19）

本轮在 `rovai/thread-message-mutations` 从 `0461437fdf80a8cd01e5b888ec7c67006dae85d` 实施。
规则归[消息投递](../../contracts/message-delivery-v19.md#公共消息改删)和[会话界面](../../ui/components/conversation-workspace.md)。
Migration 227 将投影 schema 从 176 升至 177，等待中的 Continue 初始化独立输入清单，旧消息修订号从 1 开始。
消息改删与续做重投目前共用普通等待项，验收由 `message_mutations_regroup_ordinary_retries_and_preserve_frozen_inputs` 覆盖。原执行保留冻结输入。「已编辑」由内容修订号派生。

隔离 Host 和 390px Chrome 验证了长正文编辑框滚动、只添加两个附件时正文不变、保存后显示「（已编辑）」、
删除后旧正文从时间线和执行来源消失，以及从子消息继续打开回复详情。此验收使用未配置 Runtime 的队员。

## 长会话输入性能（2026-11-14）

在独立 worktree 按三批实施；基线数据、执行局部订阅、公共历史挂载和条件性大内容优化分别记录状态。
见[长会话输入性能实施与验收](long-thread-input-performance.md)。

## Thread 分叉（2026-11-11）

- 基线为 `3568dc1f8831eafadf937159f4cc61e146fe621d`。[PR #1075](https://github.com/murray17/rovai-ai/pull/1075) 记录 Thread 分叉及隔离验收。
- Core：`camp_fork.rs` 专用 immediate transaction，应用作用域回执、发布事实去重、白名单复制、引用重映射、
  历史附件转 Source Ref、关系初始化与提交后读取失效。普通创建准入未放宽；不产生投递、通知、未读或渠道外发。
- Renderer：BusinessApp 共享前台状态；原请求与目标 ID 按现有 Profile/Host/Owner scope 保存；刷新读取回执。
  页面访问序号隔离 A→B→A，异步离开保护后再次核对；保存／打开失败只重试导航。两处入口与现有导出同菜单。
- Rust 测试准入：三个 `extended-tests` owners 各自拥有复制/后继发送、准入、回滚/并发/删除后重放的独立失败语义；
  原创建/发送/网关 owner 不经过新事务路径，纯函数不能证明跨表回滚和 INSERT producer 无副作用。
- 已通过：`pnpm typecheck`；`TZ=UTC pnpm exec vitest run`（276 文件，3274 passed / 2 skipped）；
  `cargo test -p rovai-core --features extended-tests --lib camp_fork::`（3 项）；`pnpm test:rust:pr`（workspace 484 passed / 1 ignored）；
  `pnpm build:desktop`；`pnpm test:navigation-shell`；`pnpm test:message-export-ui`（3 项，含完整历史/移动端/HTML/PNG/Markdown）；
  `node --test scripts/lib/host-web.test.mjs`（2 项真实独立 Host/Core seam，包含分叉、原请求重放与回执读取）。
- `pnpm test:thread-fork`：生产 BusinessApp／Composer／Radix／AppToast 的独立 Electron userData，受控传输，不启动 Runtime。
  覆盖复制期间编辑、空副本输入框、源草稿保留、A→B／A→B→A、异步附件保存后的新导航、保存/打开失败只重试导航、
  目标被删、丢失响应与刷新回执、重复入口禁用；原读取和导出没有换成 HTML 原型实现。
- 视觉证据对应生产提交 `3a6cdb120a435376f00501471cf57f4f0babcecd`：中英文 × 五套主题 × 三种实际内容尺寸
  `1040×700 / 1440×920 / 2560×1440`，30 组几何/菜单检查、62 张截图；消息菜单中文宽 113.27px、英文 163.36px，
  图标 16px、文字与图标中心差 0px。200%（英文绯夜）额外验证键盘菜单，触屏点击与 reduced motion 另验；
  顶部 loading 在侧栏折叠和窗口变化后继续按 App 居中。公开附件目录为 Thread-Fork-Acceptance（report.json 与五张代表截图）。
- 干净源码副本中的 `TZ=UTC pnpm test` 已通过：3274 Vitest 通过 / 2 跳过，后续 Node 矩阵 377 通过 / 2 跳过；
  `docs:test`、`docs:check`、Skills 与 Electron admission 随同通过；`DOCS_BASE_REF=3568dc1f8831eafadf937159f4cc61e146fe621d pnpm docs:check:ci` 通过。
  该副本只共享既有依赖缓存，显式关闭 pnpm 的自动重新安装检查，不跳过任何项目门禁。
- 本机 `docs:check` 发现被 Git 忽略的既有 `docs/prototypes/` 草稿链接问题；保留这些并行素材，最终文档门禁将在仅含提交文件的隔离源代码副本执行，不改通用检查器或添加例外。
- 未覆盖：真实 LLM/Runtime 调用、Windows 原生客户端与辅助技术。复制后普通 Context/投递由 Core fixture 验证，不引入分叉专用历史注入。

### 合并前复核修正（2026-11-11）

- 复核起点为 `12689bbe0b94ef85512db8256144eb4362c61850`，同步最新
  `origin/main@92ff101a7de0485bb4e74750946eea4b3949f0b7`，保留并行中文斜体改动。
- 复制集合与现有公屏可见性一致：保留定时任务正式发布的 System 指令，过滤内部事件和旧审批记录；
  内部事件不能作为锚点。`effective_recipient_ids_json` 按原值复制，历史 `mentions` 与源一致，仍不创建 Delivery。
- 分叉打开不提前提交缓存预览；已停在目标预览页时重新请求完整投影，确认完整打开后才清除恢复记录。
  同作者连续分组的带分叉操作栏保持消息下方正常文档流。常驻三点菜单及分叉／导出交互保持已确认方案。
- 扩展原有两个 Core owners，未新增 Rust 测试函数或数据库 fixture；修复前分别复现系统指令丢失、内部事件混入和冻结提及丢失。
  隔离生产 Renderer fixture 复现缓存打开误报成功与顶部绝对定位，补充缓存目标失败、当前预览重试和连续消息几何断言。
- 本轮已通过 `pnpm typecheck`、8 个 Vitest 文件共 60 项、Core 分叉 3 项和 `pnpm build:desktop`。
  生产 Electron 自动验收继续使用独立 `userData`／Skill 目录、受控传输，不启动 Core 或模型；
  复用原中英文／五主题／三尺寸矩阵与 200% 检查，30 组连续消息操作栏均位于正文下方，保留 62 张截图。
  本轮 Thread 附件证据目录为 `Thread-Fork-Review-Fixes`；真实模型及 Windows 原生验收边界不变。
- 收尾检查：默认 `pnpm test:rust:pr` 为 workspace 484 passed / 1 ignored；完整 `TZ=UTC pnpm test`
  为 3274 Vitest passed / 2 skipped、377 Node passed / 2 skipped。导出 3 项、导航／启动 2 项、
  `docs:test`、`docs:check`、以 `92ff101a7de0485bb4e74750946eea4b3949f0b7` 为目标 base 的 `docs:check:ci`
  与 `cargo fmt --all --check` 均通过。生产修补提交 `df004718e1b7784da142f646d14232c466c945fe` 已推送原 PR。
- `pnpm test:rust:extended` 未通过：Core lib 为 1026 passed / 12 failed / 8 ignored；
  扩展运行中的 3 个分叉 owner 均通过。Core lib 失败后未继续其余 workspace 扩展 target。
  在独立源码 checkout 的最新 `main@92ff101a7` 使用相同 feature、同名 owner 定向复现相同失败。
  本 PR 相对该 main 未改动 `db.rs`、`db_steer.rs`、`delivery_queue.rs`、`team_tool.rs`、`test_support.rs`
  或 Core Cargo 配置，没有通过放宽断言、跳过测试或修改原模块来消除失败。
  最小复现命令为 `cargo test -p rovai-core --features extended-tests --lib <完整 owner 名称> -- --exact`。

| 基线失败 owner | 实际失败边界 |
| --- | --- |
| `db::tests::current_migration_state_admission_matrix` | 当前版本未满足显式升级来源断言 |
| `db::tests::database_contract_preflight_admits_current_and_rejects_future_store` | 当前迁移状态与旧预期不一致 |
| `db::tests::legacy_feishu_migration_marker_collision_reconciles_without_quarantine` | 删除旧回执后的当前库准入断言 |
| `db::tests::v95_invalidates_native_session_context_and_nonterminal_runs` | 旧 `formatter_version` 范围断言 |
| `db::tests::v98_invalidates_profile_v3_context_and_preserves_public_messages` | 旧 `formatter_version` 范围断言 |
| `db::tests::v103_adds_trae_delivery_without_overriding_custom_skill_assignments` | 旧 Runtime group 闭集与当前 fixture 不兼容 |
| `db::tests::v104_adds_cursor_catalog_and_delivery_without_expanding_custom_skills` | 旧 Runtime group 闭集与当前 fixture 不兼容 |
| `db::tests::v105_adds_kimi_catalog_and_delivery_without_expanding_custom_skills` | 旧 Runtime group 闭集与当前 fixture 不兼容 |
| `db::tests::v107_adds_grok_catalog_and_preserves_runtime_and_skill_rows` | 旧 Runtime group 闭集与当前 fixture 不兼容 |
| `delivery_queue::tests::legacy_steer_upgrade_keeps_accepted_unknown_and_unfinished_sources` | Steer 升级 helper 的快照一致性断言 |
| `team_tool::tests::confirmed_user_input_can_create_one_idempotent_member_but_agent_input_cannot` | 旧资料长度拒绝断言 |
| `team_tool::tests::member_profile_reads_and_patches_preserve_scope_atomicity_and_replay` | 旧资料更新拒绝断言 |


### 复制白名单收窄（2026-11-11）

- 从 `02a0c51a4e819adee5797d0eb8baa1a1c9b7a168` 继续，目标 base 仍为 `origin/main@92ff101a7`。
  修改范围限定为专用复制模块、原测试 owner／生产组件 fixture 和当前合同。
- 引用经现有解析器规范化，剔除退役 digest／locator；同源公开、已复制且未撤回的定位映射到副本。
  其余来源移除可选 source，选文、捕获作者／时间和 quote ID 保留。模型投影仍只有既有的 kind／text。
- 两列 presentation 保留目标默认值；源可见性筛选保留。只出现在引用作者快照中的身份不补成员关系；
  实际作者、提及、addressed／effective 收件人仍按原白名单保留。
- 引用／提及索引仅复制原有记录，撤回占位不生成索引；SQLite／FTS 沿用现有触发器。
  新副本采用收窄规则，不增加历史数据迁移或文件复制。
- 扩展原 `fork_copies_published_snapshot_and_ordinary_sends_continue_its_history`，不新增 Rust 测试函数或数据库 fixture。
  修复前同源引用仍指向旧 Thread 的断言失败；修复后 Core 3 项通过，覆盖集合内外、私聊／其他 Thread、
  删除／未发布／撤回来源、副本再次分叉、仅引用作者、原记录不改写、列默认值、撤回索引和历史 mentions。
- 生产 BusinessApp／ThreadWorkspace 的隔离 Electron 验收通过：实际选文定位聚焦副本消息，无来源选文保留文字与作者。
  复用原主题／尺寸和导航恢复矩阵，增加一张引用气泡截图；传输为受控 fixture，Core 数据边界由上述事务 owner 验证。
  类型检查通过；真实模型和 Windows 原生验收边界保持原记录。
- 本轮收窄提交为 `d41481d25fc006f143fbb382720f85c0d78ada28`，已推送原 PR，远端
  [CI / gate](https://github.com/murray17/rovai-ai/actions/runs/43043673679) 通过。
  `pnpm build:desktop`、完整 `TZ=UTC pnpm test`（3274 Vitest passed / 2 skipped、377 Node passed / 2 skipped）、
  默认 Rust workspace（484 passed / 1 ignored）、导出 3 项、引用交互 1 项、格式检查及按目标 base 的文档门禁通过。
  Thread 附件目录 `Thread-Fork-Cleanup` 只保留新增引用定位图和验证记录；主题矩阵复用原 fixture 的几何断言。
- 本轮完整扩展回归为 Core lib 1026 passed / 12 failed / 8 ignored，分叉 3 项均通过；失败名称集合与前述
  已在 `main@92ff101a7` 隔离复现的 12 项完全一致。Core lib 失败后未继续其余 workspace 扩展 target。

### 复制白名单最终收口（2026-11-11）

- 在 `989882aff7badcde773170961046674c5c9ed8df` 上同步 `origin/main@a8391a5e8`，仅补两处复制精简。
- 撤回占位在历史成员汇总前，把副本的寻址方式设为 `default`、addressed／effective 收件人设为空数组。
  仅因这些已撤回收件人存在的历史成员不再补建；作者、序号、时间和撤回状态保留，源记录不改写。
- 分叉停止填充 `camp_message_mention`，正常消息继续保留两类收件人事实和已有 reference 索引。
  普通发送、表结构、索引维护和历史 mentions 读取不变；不迁移已有副本或继续删减普通消息字段。
- 扩展既有公开快照和准入 owner，不新增 Rust 测试函数或数据库 fixture。真实普通发送→撤回→收件人离队
  复现修复前残留寻址信息与多余历史关系；无 mention 索引时继续验证历史 mentions 一致、reference 搜索命中。
  修复前两条定向断言失败，分别定位残留收件人和 mention 索引复制。
- 本轮 Core 分叉 3 项、`pnpm typecheck`、默认 Rust workspace（484 passed / 1 ignored）、格式检查通过。
  完整 `TZ=UTC pnpm test` 通过：3274 Vitest passed / 2 skipped、377 Node passed / 2 skipped；
  文档／Skills 门禁随同通过。干净源码副本按 `a8391a5e8` 的 `docs:check:ci` 通过，未修改被 Git 忽略的本地原型。
- 在最新 `main@a8391a5e8` 的独立源码和数据库 fixture 上重新定向运行先前 12 个失败 owner，12 项均复现。
  本次没有 Renderer／Main 接线变更，不重复桌面构建或截图矩阵；原生产组件验收的覆盖边界保持前述记录。
- 完整 `pnpm test:rust:extended` 为 Core lib 1026 passed / 12 failed / 8 ignored；分叉 3 项均通过，失败名单
  与本轮 `main@a8391a5e8` 对照完全一致，无新增失败。Core lib 失败后未执行其余 workspace 扩展 target。
  Thread 附件目录 `Thread-Fork-Final-Trim` 保存定向修复前后、默认／扩展回归及最新主线对照的验证记录。

## User Automation 成员代发与回执兼容（2026-11-10）

成员代发由 [PR #1020](https://github.com/murray17/rovai-ai/pull/1020) 引入。公开投递的受理回执覆盖成员代发；Diagnostic Trial 在任何写入前拒绝此路径，已知 Run 仍可诊断、观察与导出。该回执验证不覆盖 Hermes cron。

- 工作分支 `rovai/pr-1020-fix` 从原 PR head `52c3b668` 建立并合入 `origin/main` 基线 `c9522f15`，
  保留原贡献者提交；本轮只补发送兼容、相关诊断的写入前拒绝、回归与版本记录。
- 普通发送和成员代发共用预算输入：对象原样交给 Core，undefined/null 同为缺省；标量、字符串、数组仍拒绝。
  Core 的预算准入、执行和超时逻辑保持，不增加默认值或新的预算系统。
- 成功回执只返回消息 ID、sequence、Delivery IDs 和 replayed，CLI 接受后退出 0；领域拒绝和未知协议仍非零。
  不以消息受理推断 Run 已启动，不伪造旧 Turn/Run/deadline；同命令重放仍只保留第一条消息。
- status 声明 Delivery 回执；现有 Trial 在 journal、导出目录与任何 Core mutation 前拒绝这类回执，
  缺失或未知能力同样拒绝，防止先派出真实任务再因缺少 Run 身份失败。未新增观察接口或恢复 Trial，已知 Run 的诊断命令不变。
- 新增当前 [User Automation v7](../../contracts/user-automation-v7.md)，原 v6 保留为继承历史；
  现有 Main transport owner 覆盖普通／成员 × 对象／null 四组合、字段省略对照、非法预算、重放和坏回执。
  Rust 扩展现有 Trial admission owner，不新增测试函数。
- 验证：Main 11 项、Rust 默认 workspace 483 passed / 1 ignored、User Automation 事务定向 3 项、
  CLI 31 项通过。CLI owner 包含 wait/no-wait × Delivery/缺失能力的四次私有假 IPC 入口验证，只请求 status。
  `pnpm typecheck`、`pnpm build:desktop`、格式、差异检查和通用文档门禁通过；未新增 Rust owner。
  前次隔离 Desktop/Hermes 演示已证实成员署名及接收者运行；普通终端通过不等于 Hermes cron 已验收。

## 简化对话命名恢复（2026-10-27）

[Issue #875](https://github.com/murray17/rovai-ai/issues/875) 的初版命名在 [PR #916](https://github.com/murray17/rovai-ai/pull/916) 暂停后，按简化交互恢复。下文区分恢复后的行为与此前停用结果。

- 基线为 `f73a70cf675142313b23f4f90c63727db24acbb5`。
- 共享编辑器恢复默认折叠入口：日期/时间两个勾选、前后分段单选与完整实时预览，复用已确认的样式。
  保留生产总览、保存与通知行为；交互稿的主题切换工具、模拟运行提示和示例数据不进入产品。
- Core 恢复 admission 标题生成，定时取计划时间、手动取实际时间；格式固定为 `YYYY-MM-DD` / `HH:mm`。
  存取结构沿用 schema 165，格式枚举收敛为 `iso` / `24`；无迁移、回填或旧格式兼容逻辑。
- Rust 不新增、删除或禁用测试函数。既有纯命名 owner 覆盖四种勾选组合、前后位置、零点/正午、Unicode、
  closed schema；旧格式正例随生产枚举退出，改为拒绝输入断言。既有 manual snapshot/replay、once overlap
  与 delayed schedule owners 覆盖时间来源、长标题、关闭两项、历史保留及 schedule 不变。
  最小命令：`cargo test -p rovai-core --features extended-tests --lib automation`。
- 生产 Electron fixture 扩展既有 owner：勾选/键盘单选、自动保存失败与重试、任务切换、五主题 action 色、
  最小详情宽度、1040/1440/2560 窗口与 200% 缩放；独立临时 userData/Skill Library，无真实 Runtime。
- 验证通过：`pnpm typecheck`、`pnpm test`（Vitest 257 文件 / 3007 passed / 2 skipped；Node 358 passed / 2 skipped）、
  `pnpm test:automation-splitter`；Core automation 定向 16 passed；`cargo test --workspace`
  478 passed / 1 ignored；跳过和忽略均为既有平台/人工用例。
- `cargo fmt --all --check`、`git diff --check`、`pnpm docs:test`、`pnpm docs:check` 和基于本节 Base 的
  `pnpm docs:check:ci` 通过。Day/Night、最小详情宽度与 200% 缩放截图已核对。
  本次不安装本机 App、不发布版本。

## 定时任务对话命名（2026-10-26）

本功能初次实现及颜色修正分别经 PR #913、#915 合入。User 随后要求先隐藏功能，并明确
“同时停用日期标题，恢复任务名”；以下保留该次停用与初次交付记录；当前开放状态见上方 2026-10-27 恢复记录。

- 基线为 `17a7fbba9dc55dbff1ad77837033968decef5b63`。
- Desktop/Web 的共享编辑器撤下命名入口；Core 的手动和定时 occurrence 均直接采用任务名。
  已有 schema 165 不回退；本次没有迁移、历史数据回填或新增兼容分支。
- 不新增、删除或禁用 Rust 测试函数：扩展既有 manual snapshot/replay、once overlap 和 delayed schedule
  owners，验证默认配置、保留的非默认配置、80 个 Unicode scalar 名称均不加日期，重放和已有标题不变。
  标题时间来源断言随该生产行为停用而替换；计划推进、去重、CAS 和 overlap 断言保留。
  最小命令：`cargo test -p rovai-core --features extended-tests --lib automation`。
- 生产 Electron fixture 改验入口隐藏，并保留保存失败、手势取消、主题、宽度与缩放验收。
  `pnpm typecheck`、`pnpm test:automation-splitter` 已通过；使用独立临时 userData 和 Skill Library，
  memory-only RPC，无真实 Runtime。Day 与窄屏截图已人工核对。
- Core automation 定向回归 16 项通过，`cargo fmt --all --check`、`git diff --check`、
  `pnpm docs:test`、`pnpm docs:check` 及基于本次基线的 `pnpm docs:check:ci` 通过。

初次交付记录：

- 基线为 `db8cd6e34aa9e0348fa750020105acf8f04869fd`。
- Core 持有命名配置，创建 occurrence 时按定时/手动来源生成并持久化标题；Renderer 只提供格式预览和编辑。
  默认日期+时间后置，支持四种日期、三种时间格式，允许完整长标题；旧对话不变。
- Migration 215 原子新增定义配置并将当前 schema 升为 165。既有定义默认开启；不补写旧 Thread/occurrence。
  Agent automation 输入/输出保留原形状，旧命令 canonical payload/digest 与历史回执保持兼容，
  没有 Bootstrap、Context、Manifest 或工具目录版本变化。
- Rust 扩展既有命名纯函数 owner、manual snapshot/replay owner、once overlap/time-source owner 和 current schema
  admission owners。新增一个 schema-only migration owner，独立验证 DDL/receipt 回滚、旧标题保留与生产重开；
  其他 owner 无法证明升级失败语义，不启动 Runtime。最小命令：`cargo test -p rovai-core --lib automation`，
  `cargo test -p rovai-core --features extended-tests --lib database_contract` 和 `cargo test -p rovai-core --features extended-tests --lib current_schema_contains_required_contract_objects`。
- 前端扩展生产 Automation fixture，覆盖保存失败保留、重试、重新进入、键盘单选、五套主题、最小宽度和缩放。
  格式矩阵使用纯函数单测；共享表单类型检查、语言目录和通用文档门禁同步验证。
- 已通过 Core automation 16 项扩展回归（包含旧版迁移、原子性、重放与新配置），migration admission matrix、
  当前数据库准入/结构、旧 Team schema 升级各 1 项；`cargo check --workspace` 与 Rust 格式检查通过。
- `pnpm typecheck`、11 项定向 Vitest、生产 Electron fixture、文档单测及基于上述基线的通用文档门禁通过。
  fixture 使用新建的临时 userData/Skill Library，memory-only RPC，无 Core/真实 Runtime；五套主题、
  320px 详情、700px 窗口和 125% 缩放截图已人工查看。
- 初次全量 Vitest 与 Rust workspace 编译并行时，既有 `core-client` 启动重试的 6 秒等待超时
  （3006 passed / 1 failed / 2 skipped）；该文件及实现与基线相同，单独复测 21 项全部通过。
  后续完整 `pnpm test` 通过：Vitest 3007 passed / 2 skipped，Node 358 passed / 2 skipped，
  文档、Skills 和 Electron sandbox 检查全部通过。schema fingerprint owner 已同步到 165。
- 定时任务命名的交付见 [PR #913](https://github.com/murray17/rovai-ai/pull/913)。

## 撤回消息两分钟重新编辑（2026-10-23）

- 基线为 `984e82281ee57c5b33ac5ec320d1e4bf52e4cf4a`。
- `MessageReeditStore` 拥有逐条本机副本、pending / ready 固定有效期、容量保护和每前端实例一个清理器。
  读取／回放按 scope 隔离；清理可回收旧 scope 的过期副本，不删除普通草稿或提前淘汰有效副本。
- `MessageWithdrawal` 保存原命令与参数并复用已有回放；请求未知保留 pending，业务拒绝删除，
  正常成功与列表刷新分开处理。存储失败不阻止撤回，不增加通用命令队列或重试平台。
- 正式消息区提供蓝色无下划线入口；已有草稿先确认替换，最终回填再读有效期。只恢复正文和显式成员 @，
  保留当前附件／引用／回复元数据；默认显示 @ 不带回。撤回与到期不主动结束 ↑↓ 历史预览。
- [Message Reedit v1](../../contracts/message-reedit-v1.md) 固定客户端合同；Core、数据库、原撤回命令、
  模型上下文保持原状。交互稿 v4 直接构建正式恢复模块和组件，仅使用合成 transport 与独立存储。
- 容量为最佳努力占用限制，不预留普通草稿配额；多窗口不新增锁、跨窗口事务或全局调度服务。

验证与交付状态：

- `pnpm typecheck`、`pnpm build:desktop` 通过；后者包含 Web 构建。
- `pnpm test` 通过：254 个 Vitest 文件、2934 项通过、2 项既有跳过；后续 Node 套件
  358 项通过、2 项 Windows 专用验证跳过；包含文档与 Skill 通用门禁。
- `pnpm test:message-reedit-ui` 通过夹具类型检查及 11 组真实组件交互：确认取消／替换、
  回填后普通草稿与到期分离、默认／显式 @、重启不续期、弹窗跨期、两阶段存储失败、
  撤回成功但刷新失败、拒绝与未知回执、历史浏览保留／接管、实际同源第二窗口通知和日夜主题。
  已人工核对截图；仅使用隔离 Chrome 和合成 transport，没有启动日常 App、Core 或真实 Runtime。
- `pnpm test:rust:pr` 默认 workspace 475 项通过、1 项既有 ignored；未修改 Rust 或测试 owner。
- `pnpm docs:test`、`pnpm docs:check` 与以本节真实基线执行的 `pnpm docs:check:ci` 通过，无治理例外。
- 工作树状态 `ready`；交付功能分支和由正式组件构建的 HTML v4，保留 worktree 等待后续评审。
  按 User 既有偏好只推送分支，不自动创建 PR 或安装日常 App。

### 评审后恢复边界修正（2026-10-23）

- 继续使用上述 worktree / 分支；评审基线 `e356d2a121ce6a0d4ccdc33d364e9e872b1385b0`。
  新增真实 `ConsoleClient → ThreadAdapter → MessageWithdrawal → MessageReeditStore` 组合复现：
  原 Promise 在第 90 秒由补查完成时，旧实现错误延长到第 210 秒。另两项无副本重试在旧实现均换 ID，
  修复前对应 3 项断言失败；不将原有重试缺口描述为新增重复撤回漏洞。
- 沿现有命令恢复路径携带客户端 `direct / recovery` 来源；补查、Core 错误后补查和显式重放均使用
  原 pending 剩余窗口，正常直接响应仍从确认成功开始两分钟。原请求、Core 回执与持久化格式不变。
- 当前撤回实例仅在内存保留未知请求身份与原参数，不依赖正文副本；成功或拒绝后清理。
  没有跨重启保证，也没有新增自动重试队列。副本过期后的显式重试不能重新创建正文副本。
- 复用 `validateComposerDocument`，去掉嵌套 JSON 转换；按消息 key 通知订阅者，无变化 sweep 不广播。
  点击及最终回填继续实时校验；没有引入缓存框架、持久化索引或新的性能承诺。
- 补齐直接慢响应、三条恢复路径、迟到补查、无副本重试及清理、自动到期与不影响无关历史行的检查。
  真实 Web 组合验证第 90 秒收到补查结果后仍于第 120 秒失效；正常直接响应则于第 210 秒失效，
  第 125 秒迟到补查不能重建已删除副本。显式重放保持原 ID 和完整参数。
- `pnpm test` 通过：255 个 Vitest 文件、2947 项通过、2 项既有跳过；后续 Node 358 项通过、
  2 项 Windows 专用跳过。`pnpm typecheck`、`pnpm build:desktop` 和 11 组正式组件 UI 验证通过。
- `pnpm test:rust:pr` 默认 workspace 475 项通过、1 项既有 ignored；通用文档门禁及以原 worktree
  基线执行的 `pnpm docs:check:ci` 通过。没有修改 Core、Rust 测试或协议。
- 工作树状态 `ready`；追加修正提交并推送原功能分支，保留 worktree 等待评审，尚未合入 main。

## 字面 HTML 间距与遍历收尾（2026-10-22）

- 基线为 `1dde043f6cb3b074682141d328a52e3d3c7e4ad8`。
- 文件引用间距显式接收 `rawHtmlPolicy`，在 `text` 下以 HTML 字面字符作为相邻边界，
  在 `drop` 下跳过隐藏节点。共用忽略列表保留，HTML 块内的 Markdown 形状不进入文件引用解析。
- raw→text 只替换对应子节点并保留原 children 数组；`drop` 直接返回，交由现有 `skipHtml` 删除。
  插件顺序和可信 Mention 机制保持；未增加缓存、解析层或性能框架。
- 扩展既有 SafeMarkdown owner：前后两个 HTML 间距 case 修复前均失败；补充显式 drop 间距、
  HTML 块内伪文件引用和被丢弃块中的 Mention 边界。无 Rust、Core、引用投影或模型上下文变更。
- 属于已有显示合同的局部修正，无需新增 Version Decision、schema 迁移或协议版本。

验证：

- 定向 129 项通过；`pnpm typecheck`、`pnpm build:desktop` 和文档通用门禁通过。
- `pnpm test` 通过：252 个 Vitest 文件、2868 项通过、2 项既有跳过；后续 Node 套件
  357 项通过、2 项 Windows 专用验证跳过。
- `pnpm test:file-reference-navigation` 隔离 Electron 验收通过：两侧 HTML 场景在日间、夜间的
  实际附加边距均为 `0px`，字面标签完整；文件打开、原生选文、键盘、阅读锚点与宽内容约束保持。
  已核对两主题截图；没有启动 Core、真实 Runtime 或日常 App。
- `pnpm test:message-quotes` 通过，复用已有 71 项投影对照和可信 Mention／旧引用边界。
  本次未改 Rust 或引用协议，未重复执行 Rust workspace 套件；不声明整体性能提升幅度。
- 已完成验证，进入 PR 与 main 合入流程；合入后清理独立 worktree。

## 消息字面 HTML 与引用投影（2026-10-22）

- 基线为 `8d236422c8225e14ff649e854acaf868fc1bbb4f`。
- 聊天/单聊/执行台默认 `text`；更新日志、Markdown 文件和 Skill 阅读面显式 `drop`。
  两种策略都不执行原始 HTML。raw 节点在可信 Mention 替换前文本化，避免内部 token 外露。
- 执行说明判空与正文策略一致；引用新捕获使用 projectionVersion=3，Core HTML inline/block 与 Renderer
  DOM 保持 Unicode scalar/空白一致。原 v2 对照集保留，v3 继承旧例并覆盖占位符、HTML 块、注释、
  可执行形状的字面文本、代码/转义、自动链接和结构化 Mention。
- 扩展原 Rust 纯投影和 SQLite capture owners；没有新增、删除或停用 Rust 测试函数。
  修复前占位符为空、原始 HTML 选文无法匹配；最小命令为 `cargo test -p rovai-core --lib message_quote::tests::`。
  SQLite seam 同时验证 v1/v2 冻结快照保留，UI owner 验证原生选文、v3 捕获与旧定位失败边界。
- 此变更只影响显示及新用户主动选文的内部 locator，不改模型输入格式、选择/预算、上下文证据版本或
  既有快照字节；引用仍按已有 plain_text 合同发送用户选中的文本，不触发核心模型上下文变更。
  复用已有投影版本与兼容机制，无需新增 Version Decision、迁移或文档路由。

验证：

- `pnpm typecheck`、`pnpm build:desktop`、`pnpm docs:test`、`pnpm docs:check` 和使用真实基线的
  `pnpm docs:check:ci` 通过；没有新增治理例外。
- `pnpm test` 通过：252 个 Vitest 文件、2864 项通过、2 项既有跳过；后续 Node 套件
  357 项通过、2 项 Windows 专用验证跳过。全量门禁发现主干 benchmark 产品合同仍断言旧 schema 161，
  在未修改的主干复现后，将该测试期望同步为已存在的 162；没有修改生产 schema 或迁移。
- `pnpm test:rust:pr` 默认 workspace 回归通过：474 项通过、1 项既有 ignored；
  `cargo fmt --all --check` 通过。扩展原有 owner，没有新增 Rust 测试函数或运行真实模型。
- `pnpm test:message-quotes` 隔离 Electron 验收通过；Core 与 Renderer 共用的 71 项 v3 对照覆盖
  完整占位符路径、可见字面 HTML、可信 Mention、原生选文与新引用定位；旧 v1/v2 快照保持，
  无法精确匹配当前正文时不伪造高亮。日间和夜间截图人工核对通过。
- 已完成验证，进入 PR 与 main 合入流程；合入后清理独立 worktree。日常 App 未安装此修复。

## 主动停止后的会话蓝点（2026-10-19）

**已撤回。** 原功能通过 [PR #821](https://github.com/murray17/rovai-ai/pull/821) 合入并安装后，
User 反馈问题，要求先撤回，并确认将回退 PR 合入 main 后安装到本机 App。

回退分支 `rovai/revert-manual-stop-unread`，基线 `7dbc9ed24170dac6032582285995da7af36702cd`，
使用现有 checkout。移除 `BusinessApp` 中停止成功写入 `manualUnread` 的逻辑及丢失回执的提醒核对集合；
恢复停止动作与回复未读的原有边界。现有停止、终态核对、回复未读和显式标记未读不变；
不批量清理已有本机提醒，继续由显式打开或标记已读清除。

既有生产 App Electron 夹具改为验证成功停止、切换会话、聚焦／自动刷新、丢失回执和迟到终态均不新增蓝点，
日夜截图覆盖停止后的原会话。保留 #821 中与该功能独立的 Runtime 状态查询、同 tick 合并、schema 9 和 Task 顶栏夹具修正。

保持 v1.72；UI 和 Architecture 已同步撤回后的规则，Navigation Read v1 的本机偏好字段与 Core 水位不变。
没有新增 Rust 测试、存储迁移、模型上下文、Runtime、Contract 或 Version Decision 变更。

回退验证：`pnpm typecheck`、相关 Vitest 188 项、`pnpm test:startup-presentation` 和 `pnpm docs:test` 10 项通过；
日夜截图确认停止后的会话没有新增蓝点。生产 `BusinessApp.tsx` 与 #821 合入前的 `f6f359f2c` 完全一致。
文档在只含受版本管理文件的临时 clone 中直接运行 package scripts 对应的版本检查、决定治理和
`--require-base` 门禁，均通过；base 为上述回退基线，未扫描本机忽略的旧原型或增加门禁例外。

## Composer 链接高亮稳定性（2026-10-19）

按 User 确认在独立 worktree 的 `rovai/composer-link-stability` 分支实施，基线为 `4ccfd8270`。
生产改动集中在 `composer-web-links.ts`：每个已识别链接保存内存中的 TextNode key 和逻辑 offset，
按节点索引接收 DOM 提交后的 mutation，包括节点销毁。仅比较相关节点的前后文本，将链接之外的
编辑映射到既有 Range；不读取布局，不在输入路径遍历整棵编辑树或全部链接，不产生 editor update、草稿字段、
保存或撤销记录。单个变化节点采用一个保守替换区间；改到 URL／尾部、跨节点或无法验证原文的范围
立即撤下，150 ms 合并投影及用户操作前的刷新负责完整语义。卸载和草稿替换释放旧记录。

在生产 Composer 的隔离 Electron fixture 中，先添加回归，再修改生产代码：原版在同 TextNode 尾部
更新后，高亮 Range 的文本立即变为空串；修复后提交同步时和第一帧均保留原 URL 与同一 Range。
新增 5 组回归覆盖前方插入／删除、重复 URL 位移碰撞及释放、日夜主题逐帧连续输入与前后方 IME、
URL 自身／尾部修改及操作前目标刷新、节点拆合、跨行代码围栏与撤销。原有长草稿、原文、Atom、
复制／发送、保存／恢复和无 Highlight 能力回归继续通过，共 46 个原生场景；Chrome Web 链接用例通过。
IME 证据来自 CDP 组合输入事件，不替代每种系统输入法的真人验收。

同机、隔离 Electron、没有并行运行本任务编译的前后采样，单位 ms。每个值包含一次 CDP 输入与两帧，
不是纯范围维护耗时；本组只用于发现明显输入回退，不声称普遍性能提升。

| 草稿 | 修复前六次输入 | 修复后六次输入 |
| --- | --- | --- |
| 112034 字符单行 | 34, 33, 34, 33, 33, 34 | 26, 33, 33, 34, 33, 34 |
| 800 行／26190 字符 | 18, 33, 34, 33, 34, 33 | 18, 33, 34, 34, 33, 33 |

完整识别仍在连续输入结束后合并执行；原有投影次数和保存版本断言继续通过。
提交前 `pnpm typecheck`、`pnpm test`（2798 项 Vitest；后续 Node 回归 357 passed、2 个平台 skip）、
`pnpm build:desktop`、`docs:check:ci`（真实 base SHA）及差异空白检查通过；默认 Rust workspace 为
474 passed、1 ignored。Impeccable 对本次生产目标的静态检测无发现。未运行真实模型或改动日常 App 数据。

## 旧概念残留收口（2026-10-18）

- 基线为 `dfb96a7ecba17490e5c9637944d8872644ab8da7`。
- Benchmark evidence 导入改用 `threads.create`／`thread.messages.send`／`threads.snapshot`，读取
  `payload.threadId` 和 `snapshot.thread`。既有报告的 `reviewCampId` 等字段与 legacy Trial 选项保留，
  避免改写已有报告协议。定向用例使用当前 Core shape，覆盖创建拒绝、发送拒绝和意外执行。
- `thread.list` help 说明新 Run 使用当前目录、旧 Run 保留冻结目录、目录读取不推进消息搜索边界。
  新生成的错误说明使用 Thread，机器错误码与持久数据名保持；运行和上下文行为没有改变。
- 当前操作指南、架构／UI 路由、领域词汇与评测教学对齐 Thread/User、reply-chain、当前历史可见性、
  Automation result 和原生 Skills／工具箱。DEMO-105 导航说明普通多目标协作，sealed manifest 的历史标题保持。
- 删除未挂载的 `SkillSettings`、专属单元测试及旧 preview 组件，共享正文去 frontmatter helper 独立保留。
  现有 Electron fixture 改挂生产 `NativeSkillsSettings`／`ToolboxSettings`，继续覆盖 MCP；
  历史 Library/Revision/恢复的 Core owner 保持。临时 userData 不启动 Core/Runtime、不接触日常数据。
- 评测等待脚本以 `--thread-id` 为当前用法，接受旧 `--camp-id`；daily export 使用当前 trace flags，
  文档配置字段与现有 `DailyScope` 一致。
- 已通过 `pnpm typecheck`；全量 `pnpm exec vitest run` 为 246 个文件、2,728 项通过。
- Benchmark、Qualification 与 Context Evaluation 的定向 Node 回归 76 项通过；等待脚本另用临时回执
  验证 `--thread-id`、旧别名及重复参数拒绝，未连接日常 App。
- `pnpm test:capability-workspace` 通过；复核原生 Skills／工具箱截图。覆盖 day/night、1040px/2560px、
  200% zoom、文件导航、失败恢复、迟到响应、过滤后的成员配置及保留的 MCP 交互。
- `cargo test -p rovai-core --lib`：428 通过、0 失败、1 项既有忽略；完整库回归包含 CLI catalog、
  历史读取、冻结上下文、成员、附件及 Runtime owner。`cargo check -p rovai-core --all-targets`、
  `cargo fmt --all -- --check` 和 `git diff --check` 通过；Rust 只改错误／帮助字符串及必要格式，
  已有 unused/dead-code warning 未作为本次清理范围。
- `pnpm docs:test` 10 项通过，`pnpm docs:check` 与以基线 SHA 运行的 `pnpm docs:check:ci` 通过。
  本次不宣称真实模型调用、历史数据迁移或跨平台发布验收。

跨版本复核：Version lifecycle 保持 v1.72；Decisions 无新取舍；Contracts 沿用 Thread Naming v1、
User Naming v1、History v14 与 Skills Rebuild v2；Architecture 更新当前 teaching 和 result shape；
UI 更新文档路由／测试归属，生产页面行为保持；Runtime Activity 和 Runtime compatibility 无变化；
Documentation routing 已更新；Root README 无需更新（产品定位和支持范围未改变）。

## 会话 Task 能力开关

R4 已按 User 确认在独立 worktree 实施。范围、完整模型输入前后对照、兼容和 worktree 记录见
[独立变更说明](model-context-change-task-capability.md)，界面依据见
[设计稿](../../research/task-capability-ui.md)。默认关闭实例级 Task 能力；Send 与会话执行解耦，
界面入口采用执行／队员／单聊／任务，数字快捷键一次性迁移为 1–4。
功能、隔离 App 验证与回归结果见[实施与验证记录](task-capability-implementation.md)。两侧合同检查通过；真实场景均在 Runtime 预检受阻，且 Judge 不可用，Gate 为证据不足。

## 会话切换读取回归修复（2026-10-13）

基线 `50d50d3a46ec409420a9c1382ab5101ba16892bd`，分支 `codex/remove-session-rebuild-notice`。
User 要求删除原生会话重建提示和对应事件历史判断，并授权 PR 合入及日常 App 安装。
删除公开/单聊 Renderer 提示与翻译、两类 Run View 字段及各自 SQL 子查询。
恢复和 continuity 审计仍由原 Runtime 路径拥有；不新增迁移或模型上下文变更。
字段边界见 [Runtime Launch v62](../../contracts/runtime-launch-and-verification-v62.md)。

复用 `read_model::camp_open_slow_tests` 的完整首屏事件访问禁止及规模 owner；
在既有 `single_chat::tests::successful_final_is_private_and_a_cancelled_run_cannot_append_late_output`
增加公聊/单聊投影的 SQLite authorizer 禁止事件读取断言，不新建独立测试或放宽原性能边界。

- 5 项 CampOpen 慢测与上述单聊 owner 通过。无关事件从 5 万增至 500 万、无关 Evidence 从
  1,000 增至 100,000 时，首屏 SQL VM 步数保持 3,085。
- 同机两个真实会话的生产 ReadModel 只读测量，11 次采样的后 10 次中位数从 985/1,105 ms
  降至 21/22 ms；这是 Debug Read Side 测量，不含 Electron 渲染、IPC 或共享数据库锁等待。
- 类型检查与完整 `pnpm test` 通过：242 个 Vitest 文件、2,656 项用例；后续 Node 340 项通过、
  2 项平台跳过。文档带 base 的 CI 门禁通过。
  主目录的 Git 忽略原型存在既有坏链接，因此完整前端及文档门禁在同基线加本次 patch 的干净
  临时检出运行，共用已锁定的 Node 依赖；未改动本机原型或跳过测试。
- User 后续明确要求只跑专项：正在运行的 Rust workspace 全量已停止，不计为通过；后续只做
  与会话打开相关的定向验收及构建/安装校验。

## CJK Markdown 与引用投影（2026-10-11）

基线 `4522057d5e5af503647a5f883902c6babb98f314`，分支 `rovai/cjk-markdown-quotes`。
SafeMarkdown 与两处正文解析辅助函数使用 remark 的现成 CJK 扩展；Core 改用启用同等扩展的
Comrak 0.48（满足 workspace 的 Rust 1.85 下限）。保留单波浪线字面值、隐藏任务框后的正文空格和既有段落边界。
新引用沿用 locator 的 projectionVersion=2；快照仍为 version 1，不迁移消息或引用。
旧摘要失配只影响高亮，完整引用继续展示与进入模型输入；不新增服务、队列或模糊定位。

复用现有 Rust 纯投影、SQLite capture owner 与隔离 Electron 引用 owner，共读
`packages/contracts/fixtures/message-quote-projection-v2.json`，保留全部旧例并增加原问题片段、中文标点、
嵌套、代码、转义、流式未闭合、GFM 和结构化 Mention。SQLite owner 同时验证旧快照字节不变与捕获摘要。
Electron 继续验证原生选文、复制关闭、v1/v2 回跳、旧定位失败后的完整展示、移除与重排、私聊视口和高亮重排。
共享用例增加后，回跳验收改为在有限时间内等待行进入视口，避免将原固定 400ms 误当滚动完成。
未新增、删除或停用 Rust 测试函数；复用现有最小内存 schema，不启动 Core 或模型。

当前权威同步到 Message Quotes 合同、架构与会话区 UI。此为可逆的解析器适配，现有投影版本和不可变快照
已拥有兼容边界，不满足新 Version Decision 的高变更成本准入，不新增决定或修改版本指针。

验证结果：共享用例 55 组（全部保留原 21 组），Core 投影/capture 的 3 个既有 owner 与真实 Electron
引用交互均通过；包含日夜主题截图、CJK 原生选文、代码字面量、引用复用与失配反馈。
`pnpm test` 通过：Vitest 2,625 项，后续 Node 339 项通过、2 项平台专属跳过；文档 10 项、Skill 3 项与
Electron 能力分类 7 项通过。`pnpm test:rust:pr` 465 项通过、1 项既有 ignored。
最终空代码块边界修正与旧快照用例完善后，Core 定向 3 项再次通过；55 组 Electron 用例通过。
`pnpm typecheck`、包含 Web/执行台构建的 `pnpm build:desktop`、带上述 base 的 `pnpm docs:check:ci`、
Rust 格式与 diff 检查通过；前端机械设计扫描无发现。未安装日常 App，未启动真实 Runtime。

## 消息寻址与执行查询

按已确认[方案 r2](model-context-change-thread-runs.md)实施：正常 thread read collection 增加已有 addressing；新增只读 thread.runs，
统一返回实际 Run 与队员排队集合。复用现有认证、事务、CLI、结果 Schema 和错误合同，保留动态分页限制与 null 等待原因。
不扩展执行诊断、调度管理、权限、存储或 Session 迁移；旧 Bootstrap 和已有绑定保持，Skill 随包同步。
验证覆盖公开范围、来源计数、首条输入、状态、Unicode、分页、Single Chat policy 和冻结 Bootstrap/Skill 更新。
实现与验证结果在[方案验证记录](model-context-change-thread-runs.md#实施验收记录)收口。
User 于 2026-10-03 明确豁免本次真实任务 Gate；其余本地检查、独立复核与 CI 已通过，交付见 [PR #616](https://github.com/murray17/rovai-ai/pull/616)。

## 2026-10-03 普通一键新对话草稿恢复

- 回归来源：`ba545f799903d9de7a88e9b3ee03c745e3655614` 删除 public Core Draft 后，一键 Pending 首条输入只存 mounted Renderer；`ad47663f767d6dd9ab93e2c16f6f934650863dc0` 仅恢复 Active 本机草稿。两者在 PR #429 合入 main。
- 实现：普通 Pending 复用按 Thread 的本机 snapshot；已认证客户端 presence 驱动 Core 导航并保护空壳清理。首次发送事务清理标记，接受响应落盘空快照。同项目无数量限制。AI 创建队员保留既有窗口内草稿合同。
- 数据：Migration 183 / schema 133 从完整 schema 132 来源加性迁移；旧数据保留，DDL/marker/收据失败同事务回滚。不读取日常数据目录，不启动真实 Runtime。
- 自动化：本机存储与保存失败重试单测；Core 两客户端导航、同项目多草稿、清空、删除、激活回滚与重启清理；隔离 Electron 生产组件验收切换/刷新/窗口重建、拒绝/接受首发、清空及日夜最小窗口，既有 AI 创建流程一并回归。

### Rust 测试准入

新增两个 default owner，各拥有不同的失败边界：`pending_thread_draft` 测试生命周期及客户端隔离，
`db_pending_draft` 测试 schema 132 升级中途失败、重试和重开保留。旧 Draft 测试向 Core 写正文，既有空壳清理测试
没有客户端标记，不能证明本次边界；旧迁移测试止于 schema 132。两者都必须用临时 SQLite 验证事务与重开，
复用 seeded fixture，未启动模型或增加真实 Runtime 测试。准入矩阵在原 owner 增补 schema 133 缺收据的拒绝 case。
最小命令：`cargo test -p rovai-core pending_draft`。完整门禁结果在提交前记入本节。

提交前门禁通过：`cargo fmt --all --check`、默认 `cargo test --workspace`（452 passed，1 既有 ignored）、
`pnpm typecheck`、完整 `pnpm test`（236 个 Vitest 文件 / 2527 项，Node 328 passed / 2 平台 skipped）、
`pnpm build:desktop`、`pnpm test:member-creation`（2 个隔离 Electron 场景）及三项通用文档门禁。
全量第二轮曾遇到既有 Lark 附件流用例等待超时；该文件独立 81 项及随后完整套件均通过，未改该用例或渠道代码。
界面夹具使用内存服务替身，Core 持久化/清理由 SQLite 测试独立验证；未安装或重启日常 App，未运行真实模型。

## 一键草稿邀请队外队员

- 基线为 `a77b537d59d7cc8c01d520d9fd1d0174a194e1e7`。
- 前端复用候选/提示，Pending 首发直接提交，Core 复用成员写入并用局部 savepoint 撤销业务拒绝。
- Rust 新增唯一 owner `collaboration::pending_invitation_tests::pending_invitations_commit_with_first_message_and_roll_back_every_failure`：
  修复前当前 inline 入口拒绝队外 Atom；既有 legacy Draft 激活 owner 无法覆盖这一入口。此 owner 拥有成员与首发布
  的跨表原子性，需隔离 SQLite 来证明业务拒绝、SQL 错误、presence trigger、回放和串行首发竞争；归入 `extended-tests`。
  最小命令：`cargo test -p rovai-core --features extended-tests --lib pending_invitation_tests`。没有删除或停用 Rust owner。
- Renderer 验收使用生产 ThreadWorkspace 与隔离 Electron transport，覆盖候选、失败保留、本机恢复、成功清空、Active 邀请顺序；
  不启动 Core 或真实 Runtime。事务事实由上述 SQLite owner 拥有。
- 规格审查发现成功回执早于名册投影时会丢失续发目标，已修复并补回归：延迟 Active 投影时先清空、保留 continuation，
  输入、清空、离开及重挂载不再写 Pending presence/discard；投影前阻止误发，投影后无 @ 续发仍指向新队员。
  激活事实只按成功回执在 transport 生命周期内缓存，不复制成员权威，也不修改本机持久格式。
- Validation：`pnpm typecheck`、`pnpm test`（Node 334 通过、2 项 Windows 跳过）、
  最终 `pnpm exec vitest run`（238 文件、2606 项通过）、
  `cargo test --workspace`（455 通过、1 项既有忽略）、上述定向 Rust owner（1 通过）、
  `cargo test -p rovai-core --features slow-tests --lib collaboration::slow_tests::`（46 通过）、
  `pnpm test:composer-input`（28 项既有编辑用例 + 新增生产 Composer 流程）、`pnpm build:desktop`、
  `DOCS_BASE_REF=a77b537d59d7cc8c01d520d9fd1d0174a194e1e7 pnpm docs:check:ci` 全部通过。
  同步 main `7f1562f3` 后完整 Rust、JavaScript、类型、构建与文档门再次通过；最终文档 diff 基线为该提交。
  隔离 Electron 验收覆盖 1040×700 日夜主题及键盘选择；未调用真实模型，也不宣称 Windows 真机验收。

## 2026-10-09 消息 Mention 元数据

按[确认稿 r1](model-context-change-message-mentions.md)实施公开 batch/read 的公共目标投影，
复用名称与正文、原版本恢复、封闭 Schema、预算与摘要。仅 Agent Output 升至 10；
Transport/CLI、Bootstrap、非 batch 与 Binding 兼容身份保持。验证记录统一追加在确认稿，避免多份验收状态。

## 2026-10-09 续做公屏记录移除

User 按 [r3](model-context-change-quiet-continuation.md) 授权新续做不新增消息记录、PR 合入 main 并本机安装；
已生成的记录保留原样。Migration 188 / schema 138 调整既有 Delivery 来源与独立序号；公共读取、FIFO 和原输入证据由
`delivery_queue::tests::user_continuation_preserves_source_and_claims_independent_fifo_batches` 扩展覆盖。
未新增平行 SQLite fixture 或独立 Rust 测试；既有正负向测试保留。既有 migration owner 验证
188 回滚；填充后的队列 fixture 验证旧续做来源转换、旧消息、公开序号与冻结证据保持。
thread.runs 按实际输入次数统计 queued 数量并取队首原文；Desktop 复用输入 ID 和既有锚点，
消息发送对象页脚排除续做，避免原 A2A 收件人重复。

2026-10-10 本地验证：TypeScript、完整 pnpm test（239 文件／2613 Vitest，337 Node 通过、2 既有跳过）、
Rust workspace（460 通过、1 既有忽略）、continuation 扩展 5 项、thread_runs 扩展 4 项通过。
最终页脚调整的既有 App owner 181 项、生产继续按钮交互与基于 main 的文档治理均通过。
真实 Runtime 与安装产物证据随 PR 交付记录；缺少固定 snapshot Judge 配置，未完成通用 12 Case
基线／候选语义 Gate，专项验证不替代该 Gate。

## 空会话与队员移除（2026-10-13）

User 在当前 Thread 确认交互稿后，明确要求去掉失效接收者的输入/附件保留长提示并开启 worktree 实现。
分支 `rovai/empty-thread-members`，基线 `a8704823a219334ac73603bc6bfcc5c7dde16373`。
共用 membership cutover；无数据库迁移，无模型上下文修改。

测试归属：扩展既有 `collaboration::slow_tests::removal_cutover_releases_work_persists_reconciliation_and_never_revives_the_old_run`
与 `remove_member_atomically_ends_membership_releases_tasks_and_reconciles_lead`，取消原最后成员拒绝断言并以
空会话保留、无接收者拒绝、重新邀请恢复替代；旧 lifetime、防重、任务释放与非终态全局删除保护保留。
不新增 Rust test function。Renderer 扩展原 Composer 与 Member Editor 的生产组件 fixture，数据库事务由上述 SQLite owner 验证。

本机验证结果：

- `pnpm typecheck`、`pnpm test` 通过；Vitest 242 文件、2658 项通过，通用 Node 回归 340 项通过、2 项平台限定跳过。
- `cargo check --workspace`、`cargo fmt --all --check` 通过。
  `cargo test --workspace -j4 -- --test-threads=4` 共 460 项通过、1 项既有 ignored。
  首轮并发执行遇到既有 `runtime_probe_process` 子进程输出清理超时；该 owner 单独重试与完整受限并发回归均通过。
- `collaboration::slow_tests` 的 46 项覆盖通过：首轮 45 项通过；全局移除 owner 修正测试夹具的终态值后定向重跑通过。
  包含最后成员 cutover、历史保留、空默认/广播拒绝、重新邀请、旧 lifetime 不复活和全局运行中阻断。
- `pnpm build:desktop` 通过。生产组件的 Composer Invitations 与 Member Editor 浏览器夹具通过，
  覆盖实际菜单/确认按钮、中文名称、逐会话影响、冲突刷新、失败重试、空会话保留、显式接收者修复及不自动发送。
  已核对空会话与永久移除弹窗的日夜主题截图。
- `pnpm docs:test`、`pnpm docs:check` 及相对上述基线的 `pnpm docs:check:ci` 通过。

浏览器验收使用独立临时 Electron userData、Skill Library 与闭合 transport，Rust 测试使用隔离 SQLite 数据库；没有调用真实 Runtime 或写入日常数据。
工作树路径与生命周期由当前 Thread 交接记录维护；PR 视觉对照见[生产组件截图](../../../.github/assets/empty-thread-members/README.md)。

## Thread read 正向增量读取（2026-10-22）

User 在接口与提示词清单交付后确认实施、PR 与合入 main。范围和完整前后文本见
[已确认 r1](model-context-change-thread-read-after.md)；当前字段由 [History v16](../../contracts/camp-history-v16.md)
与 [Transport v44](../../contracts/builtin-tool-transport-v44.md) 拥有。

- after 与 before 互斥；after=0；正向跨页、空页、序列空洞、实时新增及 reply-chain。
- 延用输出字段、权限、撤回/附件投影及历史 receipt；无 migration 或 Bootstrap/Manifest 升级。
- 复用既有 Rust owner；实际检查结果统一记录在方案的实施验证段，未执行项不得视为通过。

## 一对一会话和内部构建清理

新对话在输入框上方使用项目和队员托盘。项目默认沿用现有队伍或自定义名册结构，保存在当前设备，通用默认继续由 Core 持有。
设置和项目菜单复用同一个选人气泡。


- 工作基线为合入独立聊天的主线，使用 #1160 的反向补丁撤回旧的 Renderer、Core、CLI、Web 及文档。
- 迁移 238 / schema 188 只在内部构建曾执行 233–237 时还原共享结构。先检查公开任务、消息、记忆及事件对
  私有 Run 的引用，包括已清空 Run ID 的任务标记。发现引用时回滚。其余内部库在同一事务删除独立聊天的私有记录、
  还原共享对象并删表。正式版数据库仅登记迁移。238 的范围限于 SQLite，磁盘目录由其所在环境原样保留。
- 内部库副本实测（2026-11-28，移除目录检查前）约 9 秒，只清理 1 段独立聊天，其余数据保留。再次打开、SQLite
  完整性和外键检查均通过，群聊内的「单聊」能正常写入排队记录。实测副本所在实例没有 `chats/` 目录。
- 迁移 239 / schema 189 为 Thread 增加形态，并让 `single_chat_pending_input` 兼容 Thread 归属。群聊内单聊保留
  原 Conversation 归属和发表约束。CLI 写入继续按当前 Thread 的授权处理。
- 按第 8 稿，每轮结束后在最后一条实际发表的答复旁显示执行图标。历史消息携带 Run 摘要和末条答复标识，
  执行详情由现有执行面板按需加载。
- 一对一的忙碌判断使用活动 Run 和待领取投递。领取与创建 Run 同事务提交，待领取查询使用既有部分索引。

## 会话移出队员（2026-11-23）

影响详情暂时不可用时，用户仍可确认从当前会话移出队员。提交核对用户选中时的名册与成员版本。
行为边界见 [Camp Membership v4](../../contracts/camp-membership-v4.md)，取舍见[本版决定](decisions.md#v1-72-d95)。

---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: implemented
revision: 2
review_baseline: 7f81f9ddf
last_updated: 2026-12-20
---

# 使命标签改为描边小标签，项目名并入编号行

使命标签统一改为带色点的描边小标签。看板、列表、手机和会话里的使命卡都使用这一种样式。
看板和手机的卡片把项目名移到编号行，写成「M-031 · rovai-ai」，标题下面一行只放标签，最多两行，放不下的折成「+N」。
只改 Renderer 的 TSX、CSS、UI 文档、文案翻译和验收脚本，不改 Core、数据、接口和交互流程。

## 1. 现象

评审基线上，同一个使命标签在不同位置有两种样式：

| 位置 | 规则 | 样式 |
|---|---|---|
| 桌面看板、列表（宽于 760px 的细指针） | `mission.css` 第 964–979 行 | 5px 色点加 11px 灰字，无底色无边框，左右各 1px（列表 2px，第 984 行） |
| 手机、窄窗口、会话顶部的使命卡 | `mission.css` 第 354 行 `.mission-tag.is-colored` | 标签色文字，加 9% 标签色浅底 |

看板卡片第三行是 `.mission-project-tags`，依次放文件夹图标、项目名和标签（`MissionBoard.tsx` 第 543 行）。
桌面的项目名和标签字号、颜色都相同，色点只有 5px，整行读起来像「rovai-ai · 交互 · 体验优化」这样的路径，认不出哪些是标签。
第一行的 `.mission-card-meta` 只放编号，使用 11px 等宽字体（第 961 行）；执行中的卡片在这一行右侧显示执行组。

内容较长时问题更明显。标签最多 24 个字、每个使命最多 30 个（`MissionDefinitionEditor.tsx` 第 210、213 行），项目名没有上限：

- 看板卡片的 `.mission-project-tags` 是 `grid-template-columns: max-content minmax(0,1fr)`（第 391 行）。长项目名会占满整行，同一行的标签被挤成卡片边缘的一个色点，实际上看不到。
- 列表视图使用同一条规则，长项目名把标签挤成「需要产…」这样两三个字。
- 8 个标签会在项目名右侧的窄列里排成 4 行。即使换成本提案的标签样式，8 个标签全部换行显示时，1440 宽窗口里占 3 行，1040 宽窗口里占 4 行。这张卡片比旁边「需要你」的未读卡更显眼，看起来也像一组小按钮。

## 2. 改动

用户在交互稿中选定 **B（描边标签）**。场景 1–6 中的「建议 B」就是目标样式，「内容」切到「长项目名、长标签」可以看到长内容的效果。场景 6「按标签筛选」只有长内容版本。交互稿位于 Git 忽略的 `docs/prototypes/mission-board-style-20261220/`。

### 2.1 标签

所有 `MissionTags` 渲染出的 `.mission-tag.is-colored` 都使用下面的样式，包括看板、列表、手机和会话顶部的使命卡（`MissionIntro`）。

```css
.mission-tags { gap: 4px; }
.mission-tag.is-colored {
  display: inline-block;
  height: 20px;
  max-width: 80%;
  overflow: hidden;
  padding: 0 7px 0 6px;
  border: 1px solid var(--line);
  border-radius: 5px;
  color: var(--muted);
  background: transparent;
  font-size: 11px;
  line-height: 18px;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.mission-tag.is-colored::before {
  display: inline-block;
  width: 6px;
  height: 6px;
  margin-right: 5px;
  border-radius: 50%;
  vertical-align: middle;
  background: var(--mission-tag-color);
  content: "";
}
```

- 替换第 354 行的 `.mission-tag.is-colored` 规则，把第 195 行 `.mission-tags` 的间距改为 4px。保留第 197 行的 `.mission-tag` 基础规则，队员浮层里的「队长」徽标仍使用它。
- 删除桌面块里第 964–979 行的标签和 `::before` 覆盖，以及第 984 行列表的 `padding-inline: 2px`。
- 手机（`apps/web/src/mobile.css`）：`html[data-mobile-web="true"] .mission-tag.is-colored { height: 24px; padding: 0 9px 0 8px; font-size: 12px; line-height: 22px; }`。
- 标签颜色仍由现有的稳定哈希映射到 `--mission-label-1..8`，只用在色点上，文字和边框不着色。
- 单个标签最宽占所在行的 80%，超出部分显示「…」；悬停时用 `MissionTags` 已有的 `title` 查看全名。限制在 80% 而不是 100%，是为了让长标签右边留出空白：撑满整行的描边长条看起来像输入框。
- 看板和手机卡片里，标签最多两行，见 2.2。列表视图和会话顶部的使命卡全部换行显示。
- 交互稿最初用的是 `inline-flex`，评审时改成 `inline-block`：两者渲染相同，但 `inline-block` 才能让长标签显示省略号。

### 2.2 看板卡片的标签最多两行

看板和手机卡片里的标签最多显示两行，放不下的折成第二行末尾的「+N」。做法和底部头像组的「+N」一样：用一个纯函数计算能显示几个，组件只负责量宽度。

```ts
// MissionControls.tsx，放在 missionCardVisibleAvatarCount 旁边
/** How many tags fit in `rows` wrapped lines; when some are hidden, the 「+N」 chip has to fit as well. */
export function missionTagVisibleCount(widths: number[], moreWidth: number, lineWidth: number, gap: number, rows: number): number {
  const lines = (items: number[]): number => {
    let count = 1, used = 0
    for (const width of items) {
      if (used && used + gap + width > lineWidth) { count += 1; used = width } else used = used ? used + gap + width : width
    }
    return count
  }
  if (lines(widths) <= rows) return widths.length
  let visible = widths.length - 1
  while (visible > 1 && lines([...widths.slice(0, visible), moreWidth]) > rows) visible -= 1
  return visible
}
```

`MissionTags` 增加可选参数 `rows`。不传时行为和现在一样；传了才开始测量：

```tsx
export function MissionTags({ tags, onEdit, rows }: { tags: string[]; onEdit?: AnchorAction; rows?: number }) {
  const rowRef = useRef<HTMLDivElement>(null), measureRef = useRef<HTMLSpanElement>(null)
  const [visibleCount, setVisibleCount] = useState(tags.length)
  const tagKey = tags.join('\u0000')
  useLayoutEffect(() => {
    const row = rowRef.current, measure = measureRef.current
    if (!rows || !row || !measure) return
    const fit = (): void => {
      const widths = Array.from(measure.children, element => element.getBoundingClientRect().width)
      const more = widths.pop() ?? 0
      const next = missionTagVisibleCount(widths, more, row.getBoundingClientRect().width, Number.parseFloat(getComputedStyle(row).columnGap) || 0, rows)
      setVisibleCount(current => current === next ? current : next)
    }
    fit()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit)
    observer?.observe(row)
    return () => observer?.disconnect()
  }, [rows, tagKey])
  const chip = (tag: string) => <span className="mission-tag is-colored" style={tagStyle(tag)} key={tag} title={tag}>{tag}</span>
  const visible = rows ? tags.slice(0, visibleCount) : tags, hidden = tags.slice(visible.length)
  return <div ref={rowRef} className={`mission-tags${rows ? ' is-fit' : ''}`} aria-label={uiAttribute("使命标签")}>{visible.map(chip)}
    {hidden.length > 0 && <span className="mission-tags-more" role="img" aria-label={uiAttribute("另有 {0} 个标签：{1}", hidden.length, hidden.join(uiAttribute('、')))} title={hidden.join('\n')}>+{hidden.length}</span>}
    {onEdit && …原样…}
    {rows && <span ref={measureRef} className="mission-tags mission-tags-measure" aria-hidden="true">{tags.map(chip)}<span className="mission-tags-more">+{tags.length}</span></span>}
  </div>
}
```

- 宽度从隐藏的整行副本 `.mission-tags-measure` 上量，结果不受当前显示了哪几个标签影响。副本末尾的「+{总数}」用来量「+N」的最大宽度。
- 直接和实际行宽比较，不加容差。`getBoundingClientRect` 返回的就是浏览器换行时用的布局宽度，多给半个像素就会出现「算的是两行、实际排成三行」。
  评审时交互稿就用过 `lineWidth + 0.5`：窗口 1265、1266px 宽时，M-024 的「+3」独占第三行，卡片从 156px 跳到 180px。
  去掉容差后，逐像素检查 1024–1600px，Porcelain Day 和 Steel Night 下都没有超过两行的卡片；1266px 时显示 4 个标签和「+4」。
- `card()` 里看板和手机分支传 `rows={2}`。按标签筛选时，命中的标签排在最前面；命中的标签多到两行放不下时，超出的部分仍折进「+N」：

  ```tsx
  <MissionTags tags={tags.length ? [...m.tags].sort((a, b) => Number(tags.includes(b)) - Number(tags.includes(a))) : m.tags} rows={2}/>
  ```

  这里的 `tags` 是 `MissionBoard` 第 378 行的标签筛选状态。`sort` 是稳定排序，没命中的标签保持原来的顺序。
- 「+N」不是按钮，点它和点卡片其他空白处一样打开使命（`openFromContainer`），不在原处展开。悬停时列出被折起的标签，每行一个；打开使命后可以看到全部标签。读屏时读 `aria-label`，即「另有 N 个标签：…」。
- `locales/en.json` 增加 `"另有 {0} 个标签：{1}"`，英文为 `"{0} more: {1}"`。

```css
.mission-tags > .mission-tags-more {
  display: inline-block;
  height: 20px;
  padding: 0 6px;
  border: 1px solid var(--line);
  border-radius: 5px;
  color: var(--muted);
  background: transparent;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  line-height: 18px;
  white-space: nowrap;
}
/* 高度为 0，不会给列增加滚动空间 */
.mission-tags.is-fit { position: relative; }
.mission-tags.is-fit > .mission-tags-measure { position: absolute; top: 0; right: 0; left: 0; height: 0; overflow: hidden; visibility: hidden; pointer-events: none; }
```

手机端 `html[data-mobile-web="true"] .mission-tags > .mission-tags-more { height: 24px; padding: 0 8px; font-size: 12px; line-height: 22px; }`。

交互稿的长内容里，M-024 有 8 个标签：1440 宽时显示 5 个和「+3」，1040 宽时显示 3 个和「+5」，都是两行。卡片高度从 180px（1040 宽时 204px）降到 156px，和旁边的卡片差不多。

### 2.3 编号行（看板和手机）

`MissionBoard.tsx` 第 515 行的 `card()` 按视图分两种结构。看板（`view === 'board'`）和手机（`mobile`）使用新结构，列表视图保持原样：

```tsx
const metaProject = mobile || view === 'board'
// 第 540 行
<div className="mission-card-meta">
  <span className="mission-card-number">{`M-${String(m.number).padStart(3, '0')}`}</span>
  {metaProject && <span className="mission-card-meta-project" title={displayProjectPath(m.projectPath)}>{missionProject(m, projects)}</span>}
  <div className="mission-card-top-actions"><MissionRunning mission={m} pageHidden={pageHidden}/></div>
</div>
// 第 543 行
{metaProject
  ? m.tags.length > 0 && <MissionTags tags={…命中筛选的排前面，见 2.2…} rows={2}/>
  : <div className="mission-project-tags">…原样…</div>}
```

- 编号行不再显示文件夹图标；悬停项目名时仍显示完整路径。
- 没有标签时不渲染标签行。
- 列表视图有单独的项目列，所以继续渲染原来的 `.mission-project-tags`。会话顶部的使命卡（第 733 行）同样不变。

改后的计算样式：

| 元素 | 桌面看板 | 手机 |
|---|---|---|
| `.mission-card-meta` | `justify-content: flex-start`，`min-width: 0`，高 18px | 最小高 22px（`mobile.css` 第 620 行原为 27px） |
| 编号 `.mission-card-number` | 系统字体（DESIGN.md body 字体栈）11.5px / 18px，`font-variant-numeric: tabular-nums`，`--muted`，`flex: none` | 12.5px / 22px，其余同桌面 |
| 项目 `.mission-card-meta-project` | 字体、字号、行高、颜色与编号相同。`min-width: 0`，`overflow: hidden`，`white-space: nowrap`，`text-overflow: ellipsis` | 与编号相同 |
| 分隔点 `.mission-card-meta-project::before` | `content: "·"`，左右各 6px，`--faint` | 同桌面 |
| `.mission-card-top-actions` | `margin-left: auto; padding-left: 8px`；里面有执行组时 `padding-left: 15px` | 同桌面 |
| 标题下的 `.mission-tags` | 下外边距 3px | 下外边距 4px |
| `.mission-card-open`（看板） | `5px 0 8px`（第 959 行原为 `5px 0 7px`） | `4px 0 10px`（第 621 行原为 `5px 0 13px`） |

编号和项目名必须同字体、同字号、同行高。交互稿最初让编号沿用 11px 等宽字体，评审时用户指出两者不齐。实测基线差 0.5px，两种字形的高度也不同。
现有第 41、348、961 行对编号设置的等宽字体和字号，改由 `.mission-card-number` 的规则接管。`.mission-list-cards .mission-card-meta > span { display: none; }` 保持不变。

**窄卡片里的执行组**：编号、项目名和执行组可能放不下，例如 1040 宽窗口里的 200px 列。这时项目名不应被截成孤零零的「· …」，执行中的卡片隐藏项目名：

```css
.mission-column .mission-board-card { container: mission-card / inline-size; }
@container mission-card (max-width: 210px) {
  .mission-card-meta:has(.mission-running) > .mission-card-meta-project { display: none; }
}
```

1440×920 下卡片内容宽约 224px，不会触发这条规则；交互稿场景 4 演示了触发后的样子。

**项目名和执行组的间距**：执行中动画的描线画在执行组外面，左边伸出 5px（`.mission-running > .camp-execution-orbits` 的 `left: -5px`，第 857 行）。
如果按 8px 留白，截断后的项目名离描线只剩 3px，看起来挤在一起。因此有执行组时，左侧留白改为 15px，项目名和描线之间留出 10px：

```css
.mission-board-card .mission-card-meta > .mission-card-top-actions:has(> .mission-running) { padding-left: 15px; }
```

执行组本身和描线动画都不改。会话区的执行入口和会话详情弹层也用这套描线，不在本提案范围内。

### 2.4 列表和会话使命卡里的项目行

列表视图和会话顶部的使命卡仍然把项目和标签放在同一行（`.mission-project-tags`）。项目名最多占这一行的一半，超出显示「…」，剩下的宽度给标签：

```css
.mission-project-tags { display: flex; align-items: flex-start; gap: 6px; min-width: 0; }
.mission-project-tags > .mission-card-project {
  display: block;
  flex: 0 1 auto;
  min-width: 0;
  max-width: 50%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  line-height: 22px;
}
.mission-project-tags > .mission-card-project > svg { display: inline-block; margin-right: 6px; vertical-align: -2px; }
.mission-project-tags > .mission-tags { flex: 1 1 0; min-width: 0; padding-top: 1px; }
```

- 替换第 259–262 行；删除第 391 行看板卡片的 grid 规则和桌面块第 963 行的 `gap: 5px`。改后看板卡片不再渲染 `.mission-project-tags`，这两条只剩列表在用。
- `.mission-card-project` 原本是 flex 容器（第 49 行），文字是匿名 flex 项，第 292 行的 `text-overflow` 实际不生效。这里改为 `display: block`，图标改成行内元素，省略号才能出现。
- 项目名短的时候宽度和现在一样；只有超过一半时才截断，悬停仍可看到完整路径。

### 2.5 文档

`docs/ui/components/mission-board.md`「卡片、菜单与状态」一节：

1. 在「The metadata label uses the stable public number (`M-018`), never an opaque ID suffix.」之后补充：

   > On board and mobile cards the number row reads `M-018 · project`. The number and the project use the same
   > 11.5px system font (12.5px on mobile) with tabular numerals and share one baseline; the project keeps its
   > full-path tooltip. A running card keeps 10px between the project and the running orbit, and a running card whose
   > content is 210px wide or less omits the project instead of truncating it.

2. 把「Project is followed by tags and a plain relative timestamp such as “昨天”.」改为：

   > Board and mobile cards show tags on their own row below the title and omit the row when there are no tags.
   > List rows keep the project followed by tags. The footer ends with a plain relative timestamp such as “昨天”.

3. 把「Board and list tags pair a 5px dot from the existing label palette with an 11px muted label on a transparent background.」改为：

   > Every Mission tag (board, list, mobile and the conversation Mission card) is a 20px outlined chip: 1px `--line`
   > border, 5px radius, transparent background, a 6px dot from the Mission label palette and an 11px muted label
   > (24px high with a 12px label on mobile). A tag is at most 80% as wide as its row and ends with an ellipsis.
   > Board and mobile cards show at most two lines of tags; the rest fold into a `+N` chip whose tooltip lists them,
   > and tags matched by the tag filter come first. List rows and the conversation Mission card show every tag.
   > Where the project shares a row with tags (list rows, the conversation Mission card), the project takes at most
   > half of the row and ends with an ellipsis.

`workspace-polish-proposal.md` 是已实施的历史提案，不修改。

## 3. 不改

- 标题 13.5px / 600、未读的蓝点和「未读」、23px 头像加 7px 重叠、执行组和描线动画、「新使命」浅色调按钮，均保持 [D126](decisions.md#v1-72-d126) 的结论。编号行只调整项目名和执行组的间距（2.3）。
- 列底色、列头、工具栏、页标题、列表视图的列结构。
- 编辑器里已选的标签（`mission.css` 第 567 行）、标签选择浮层、筛选菜单的色点（`.mission-tag-color-dot`、`.mission-tag-mark`）。
- 标签颜色哈希、`--mission-label-*` 色值、Core、数据和接口。

## 4. 测试

修改 `scripts/fixtures/mission-board/acceptance.ts` 的看板卡片断言：

1. 第 58 行「Tags follow the project」改为两条：编号行包含 `.mission-card-meta-project`，文字为夹具项目名；
   卡片里没有 `.mission-project-tags`，`.mission-tags` 紧跟在 `.mission-card-open` 之后。
2. 第 61–65 行的 5px 色点断言改为：`::before` 为 6px × 6px 且有背景色；标签本身背景透明，`border-top-width` 为 `1px`，高 20px。
3. 新增：`.mission-card-number` 与 `.mission-card-meta-project` 的 `fontFamily`、`fontSize`、`lineHeight` 相同，基线差小于 0.1px。
   测基线的方法：在两个元素末尾各插入一个 `display: inline-block; width: 0; height: 0; vertical-align: baseline` 的探针，比较两者的 `top`。
4. 新增：把一个使命的标签清空后，该卡片没有 `.mission-tags`。
5. 列表视图断言：行内仍有 `.mission-project-tags`，标签为描边样式。
6. 长内容：夹具里给一个使命设置 35 个字符的项目名、一个 24 字的标签，再给另一个使命设置 8 个标签。断言如下：
   - 看板卡片编号行的项目名被截断（`scrollWidth > clientWidth`），执行组没有超出编号行。
   - 24 字标签的 `text-overflow` 为 `ellipsis`，且右边缘不超出 `.mission-tags`。
   - 每个标签宽度不小于 30px，不超过 `.mission-tags` 宽度的 80%。
   - 列表行里 `.mission-card-project` 的宽度不超过 `.mission-project-tags` 的一半。
   - 8 个标签的看板卡片：可见标签和「+N」最多占两行（按各自 `top` 去重计数）；可见数加 N 等于 8；「+N」的 `title` 按行列出被折起的标签。
     列表视图里同一个使命的 8 个标签全部显示，没有 `.mission-tags-more`。
   - 宽度扫描：仿照第 83 行收窄头像组 footer 的写法，把这张卡片的 `.mission-tags` 的 `style.width` 从 150px 调到 250px，每次加 0.25px。
     每一步都检查最多两行、可见数加 N 等于 8，最后清掉 `style.width`。步长取 0.25px 是为了覆盖小数宽度，容差问题只在差不到 1px 时出现。
   - 执行中、编号行显示项目名的卡片：`.mission-card-meta-project` 右边缘到 `.mission-running > svg` 左边缘不小于 10px。
7. 按标签筛选：选中 8 个标签里的最后一个后，该卡片第一个可见标签就是它。
8. 点击卡片底部的头像组打开队员浮层，核对「队长」徽标的 `borderTopWidth` 为 `1px`、`paddingLeft` 为 `6px`，按 Escape 关闭浮层。

`MissionControls.test.ts` 在 `missionCardVisibleAvatarCount` 的用例旁增加 `missionTagVisibleCount` 的单元测试：

- 全部放得下时返回总数。
- 边界：总宽正好等于行宽算放得下，例如 `missionTagVisibleCount([50, 50], 20, 104, 4, 1)` 返回 2；
  多出 0.25px 就算放不下，例如 `missionTagVisibleCount([50, 50.25], 20, 104, 4, 1)` 返回 1。
- 第三行才放得下的部分被折起，「+N」能放进第二行。
- 第二行剩余空间放不下「+N」时，再少显示一个。
- 极窄时至少显示 1 个。

不新增浏览器级测试文件。

## 5. 验收

- `pnpm typecheck`
- `pnpm test:mission-board`
- 按[隔离 UI 验收流程](../../development/ui-acceptance.md#独立-ui-验收)，在 Porcelain Day 和 Steel Night 下对照交互稿「建议 B」截图并检查五处：
  1440×920 看板、列表视图、打开使命后会话顶部的使命卡、1040×700 看板、手机 Web（需要你、进行中）。
  每个场景还要用长内容各看一遍：长项目名、24 字标签、8 个标签。再按标签「高优先级」筛选一次，对照场景 6。
- `pnpm docs:check`

## 6. 实施结果（2026-12-20）

基于 `16d5032c5` 实施方案 B。看板和手机将项目名放到编号旁，执行中双弧保留原动画。列表和会话使命卡保留完整标签与原顺序。当前样式见[使命板组件规范](../../ui/components/mission-board.md#卡片菜单与状态)。

- [MissionTags](../../../apps/desktop/src/renderer/src/MissionControls.tsx) 只在标签数超过行数上限时测宽。`missionTagVisibleCount` 一次遍历记录能容纳「+N」的最后位置，全部放得下时显示所有标签。宽度比较保留小数，不加容差。
- [Electron 验收](../../../scripts/fixtures/mission-board/acceptance.ts)覆盖 150–250px 之间的 401 个宽度。放宽到 600px 后 8 个标签全部显示，收窄到 150px 后重新折叠。筛选「高优先级」后它移到首位，同时命中 6 个时多出的仍可从「+N」查看。点击「+N」打开使命并显示全部 8 个标签。
- 在 `d241fb2ed` 上，新增的队员浮层断言测得「队长」徽标的上边框和左内边距均为 `0px`。恢复 [mission.css](../../../apps/desktop/src/renderer/src/mission.css) 中的 `.mission-tag` 基础规则后，两项分别为 `1px` 和 `6px`。彩色使命标签继续使用 `.mission-tag.is-colored` 的透明底和 6px 色点。
- [桌面和手机验收记录](acceptance-threads.md#使命卡标签2026-12-20)包含五套主题和临界宽度的实测值。M-024 在 1266px 和 1267px 窗口中均为 156px 高。手机使用 Chrome 触屏模拟，未做真机验收。

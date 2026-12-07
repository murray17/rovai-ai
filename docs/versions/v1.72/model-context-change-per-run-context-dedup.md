---
document_type: model-context-change
version: v1.72
change_id: per-run-context-dedup
revision: 5
confirmation_status: confirmed
confirmed_revision: 5
confirmed_by: User
confirmed_at: 2026-12-07T08:48:54Z
implementation_status: implemented
review_baseline: 10cb8c445cfdc75247efc6790b45a75eeea32d64
last_updated: 2026-12-07
---

# 每 Run 重复注入的两段动态上下文 R5

**建议：`RUN_FACTS.attachmentOutputRoot` 不再注入；队员配置的工具箱技能并入 Bootstrap 的
`[ROVAI_PLATFORM_SKILLS]`，随各 Runtime 现有的 Bootstrap 投递时机送达；动态上下文删除整段
`[ROVAI_ADDITIONAL_SKILLS]`。**

不升级 Bootstrap 版本，不轮换会话。新 Manifest 版本需要一条只扩展写入准入的 Migration。

本说明的提案过程见 R1–R5 修订记录；R5 已取得二次确认。

| Revision | 变化 |
| --- | --- |
| R2 | 工具箱技能从"动态上下文变了才发"改为并入 Bootstrap |
| R3 | 按 `main@10cb8c44` 评审修正：Bootstrap 按 Run 准备，删除"下个 Binding 生效""压缩重投首份文本"等承诺；补 Manifest 写入准入 Migration；修 Steer 的 `historyHint` 登记；Skills Rebuild 接续 v3 |
| R4 | 按用户决定撤回 R3 新增的 `send --file` 帮助句，保留现有帮助；发送与清理机制沿用现状 |
| R5 | 新版本号取未用过的值，避免与旧公开 45 / schema 14 撞号；Migration 写明包含 Manifest/Profile 配对触发器；补旧 `message_delivery` 队员投递入口；两处措辞修正 |

## 背景

两段内容现在都在每个新 Run 无条件出现，内容在同一会话里基本不变。

| Section | 现在 | 来源决定 |
| --- | --- | --- |
| `RUN_FACTS.attachmentOutputRoot` | 每个 Run 必有，公开 batch 与非 batch 都有 | Run Facts v2（2026-08-20）把附件读取根 `campResources` 定为每 Run 必有；v1.59 原地替换成输出位置时继承了"必有"，没重新讨论频率 |
| `[ROVAI_ADDITIONAL_SKILLS]` | 每个 Run 必有，空集合也输出 | [v1.70 Skills Rebuild R5](../v1.70/model-context-change.md#逐-run-动态工具箱索引) 明确"没有省略分支""每个新 Run 形成完整新列表" |

本机日常实例的事实（2026-12-07 只读扫描）：

- 31 位队员里 30 位只配置了 `member-studio`。几乎每个 Run 都重复注入同一段创建队员指南，约 380 字节。
- 近 30 天 1813 个 Run；同一会话、同一 Binding 最多连续 105 个 Run 各带一份相同索引。
  这说明重复投递的规模；实际节省按各 Adapter 的完整请求计。
- 278 个会话的输出目录里有 Agent 写入，约 9.95 GB；其中约 7.46 GB 未登记为消息附件。
  这部分不全是浪费，正文 Markdown 链接也会引用这里的文件；但可确认其中有大量构建、`Rovai AI.app`、
  隔离 `user-data`、评测 baseline/candidate 等中间产物。

附件按原路径登记。源文件被清理后附件不再展示，这是可接受的语义，不需要为此给 Agent 指定一个长期目录。
Skill 是指南，不增加接收者、工具、权限或协作资格。

## 上下文入口

| 入口 | 本稿变化 |
| --- | --- |
| `crates/rovai-core/src/context.rs` `RunFacts` / `build_run_facts` / `render_run_facts` | 删除 `attachment_output_root` |
| `crates/rovai-core/src/context.rs` Steer 路径的 `historyHint` 写入 | 改为与普通消息共用写入逻辑 |
| `crates/rovai-core/src/context/claim.rs` Bootstrap 平台技能段 | 集合加入队员配置的工具箱项 |
| `crates/rovai-core/src/context.rs` `prepare_additional_skills` 及 Formatter | 新 Run 不再生成该段 |
| `SESSION_CHARTER`、`MEMBER_IDENTITY`、`TEAM_GUIDANCE`、`MEMORY_ENTRYPOINT` | 不变 |
| `RUN_INPUT`/`CURRENT_INPUT`，含 `skills[{name,path}]` | 不变 |

## 变更前

### RUN_FACTS

公开 batch（Run Facts v11，内部 schema 14）：

```ts
type PublicRunFacts = {
  attachmentOutputRoot: string
  historyHint: string
  mission?: MissionFact
  sessionContinuity?: SessionContinuityFact
  externalEffect?: ExternalEffectFact
}
```

非 batch（内部 schema 13）：

```ts
type NonBatchRunFacts = {
  attachmentOutputRoot: string
  mission?: MissionFact
  taskContext?: TaskContextFact
  sessionContinuity?: SessionContinuityFact
  externalEffect?: ExternalEffectFact
  gather?: GatherFact
  delegation?: DelegationFact
}
```

`[RUN_FACTS]` 是否输出取决于 fact 引用列表是否为空。普通公开消息写 `historyHint` 时同时登记
`history_hint` 引用；Steer 路径只改 JSON、不登记引用。`attachmentOutputRoot` 必有，掩盖了这个差异。

### Bootstrap 平台技能段

Bootstrap v6 在 `MEMBER_IDENTITY`、可选 `TEAM_GUIDANCE` 之后输出：

```text
[ROVAI_PLATFORM_SKILLS]
{"root":"<受管根>","skills":[{"name":"cli-operations","desc":"…"},{"name":"memory-stewardship","desc":"…"}]}
[/ROVAI_PLATFORM_SKILLS]
```

集合固定为 `cli-operations`、`memory-stewardship`；Memory 不可发现时去掉 `memory-stewardship`。
Bootstrap 按 Run ID + Binding ID + generation 准备；同一 Run 重试复用原文，下一 Run 重新准备。
投递时机由各 Runtime 合同决定：Codex `thread/resume`、Claude 续聊携带本轮完整 Bootstrap；
通用 FirstPayload Runtime 在新 Session、本代尚无有效受理或合格压缩补发时发送；Hermes 在规则摘要变化时发送更新。

### 动态技能段

每个新 Run 输出，集合为**队员长期配置的工具箱项 ∪ 本批输入显式选用的工具箱项**，空集合也输出：

```text
[ROVAI_ADDITIONAL_SKILLS]
Current for this run; replaces any earlier Rovai Additional Skills.
{"root":"<受管根>","skills":[{"name":"member-studio","desc":"…"}]}
[/ROVAI_ADDITIONAL_SKILLS]
```

## 变更后

### RUN_FACTS 删除 attachmentOutputRoot

```ts
type PublicRunFacts = {
  historyHint: string
  mission?: MissionFact
  sessionContinuity?: SessionContinuityFact
  externalEffect?: ExternalEffectFact
}

type NonBatchRunFacts = {
  mission?: MissionFact
  taskContext?: TaskContextFact
  sessionContinuity?: SessionContinuityFact
  externalEffect?: ExternalEffectFact
  gather?: GatherFact
  delegation?: DelegationFact
}
```

- 其余字段、顺序、省略规则不变。内部 fact ref `attachment_output_root` 不再写入新 Manifest。
- Steer 路径与普通公开消息共用同一个 `historyHint` 写入函数，同时写 JSON 和 `history_hint` 引用。
  公开 batch 与公开 Steer 的 `[RUN_FACTS]` 因 `historyHint` 必有而始终输出。
- 非 batch 没有任何 fact 时，整个 `[RUN_FACTS]` 按现有 `is_empty` 规则省略。
- 目录本身保留，改为纯 Core 存储：粘贴长文本、渠道入站附件照旧落在 `attachments/<threadId>/`；
  各 Adapter 继续授权该目录，供 Agent 读取 `CURRENT_INPUT.attachments` 中的用户附件；删除会话时照旧清理。
- Codex Host 兼容摘要中的 `attachmentOutputRoot` 保留不动，避免全部 Codex 会话轮换一次。

### 工具箱技能并入 Bootstrap 平台技能段

section 名称、位置、JSON 形状不变，`skills` 集合扩大为：

```text
固定平台项（cli-operations；Memory 可发现时加 memory-stewardship）
∪ 接收队员当前长期配置的工具箱项
```

```text
[ROVAI_PLATFORM_SKILLS]
{"root":"<受管根>","skills":[{"name":"cli-operations","desc":"…"},{"name":"member-studio","desc":"…"},{"name":"memory-stewardship","desc":"…"}]}
[/ROVAI_PLATFORM_SKILLS]
```

- `skills` 按 `name` 确定性排序；`root` 恰一次；`desc` 的 YAML 解析规则不变。
- 集合在每次准备 Bootstrap 时读取当前配置，沿用现有冻结粒度；送达时机完全沿用各 Runtime 现有 Bootstrap 投递规则，
  本稿不新增 Binding 快照或推送机制。配置变化使 Bootstrap 摘要变化时，按现有规则重新投递，不轮换会话。
- `managed.sync()` 行为不变（Bootstrap 现在已调用）。索引阶段：固定平台项不可读仍使 Bootstrap 失败；
  工具箱项不可读只跳过该项。
- Single Chat 与公开会话同样适用。

### 动态上下文删除 ROVAI_ADDITIONAL_SKILLS

新 Run 不再生成该段，也不写 `context_additional_skills_evidence`。其他 section 顺序不变：

```text
公开 batch：… → [RUN_FACTS] → [WORKSPACE]? → [RUN_INPUT]
非 batch：  … → [RUN_FACTS]? → [WORKSPACE]? → Guidance? → [CURRENT_INPUT]
```

## 明确不变

- Bootstrap 合同 `native_session_bootstrap_v6`、Formatter 6、Session Charter revision 28、Binding Compatibility 16；
  `SESSION_CHARTER`、`MEMBER_IDENTITY`、`TEAM_GUIDANCE`、`MEMORY_ENTRYPOINT` 字节；各 Runtime 的 Bootstrap 投递时机。
- `historyHint` 的文本、选择与冻结规则；Mission、Task、Session continuity、External effect、Gather、Delegation 的语义与条件。
- `[WORKSPACE]`、`COLLABORATION_STATE`、`RUN_INPUT`/`CURRENT_INPUT` 及 `skills[{name,path}]`。
- 消息选择、FIFO、预算纪律与 `context_payload_too_large` 处理；Delivery Profile 版本与数值。
- 附件存储位置、Adapter 目录授权、删除会话的清理范围；`send --file` 原路径语义与全部帮助文本；run-tmp 规则。
- 同 Run 重试与恢复复用冻结 Manifest bytes。

## 版本轴

| 轴 | 基线 | 本稿 |
| --- | --- | --- |
| Run Facts 合同 | v11 | v12 |
| Run Facts 内部 schema（非 batch / 公开） | 13 / 14 | 15 / 16 |
| 非 batch Formatter / Manifest | 44 / 44 | 46 / 46 |
| 公开 batch Formatter / Manifest | 45 / 45 | 47 / 47 |
| ContextManifest Evidence 合同 | v45 | v46，新 Manifest 无动态 Skill 索引证据 |
| Skills Rebuild 合同 | v2 | v3：平台段集合扩大，动态段退役 |
| Bootstrap 合同 / Formatter / Charter | v6 / 6 / 28 | 不变 |
| Delivery Profile | 现值 | 不变 |

Bootstrap 不升版本号：平台技能段已按准备粒度冻结原文与 digest；升版本号要重建
`native_session_bootstrap_evidence` 的 CHECK 与插入守卫，没有收益。
新版本号沿用仓库惯例取两条轴都未用过的值（公开 43、非 batch 44、公开 45 依次占号），渲染只按版本号分流，不需要再结合调用类型判断。
版本号被其他已合入工作占用时按实际基线顺延。

## 迁移与兼容

- **一条写入准入 Migration**：`context_manifest` 表约束、`context_manifest_v40_only_insert`、
  `context_manifest_quote_profile_insert`、`agent_run_input` 约束与守卫、附件授权触发器，按上次迁移的同一组准入点
  追加非 batch 46 / schema 15 / Profile 16、公开 47 / schema 16 / Profile 15 的组合，保留旧组合。
  Delivery Profile 版本与数值不变，只增加新 Manifest 与现有 Profile 的配对。不回填、不改写历史内容。
- `claim::load` 的版本白名单同时接受旧公开 45 与新公开 47。
- **升级切点**：旧版已领取、尚未生成 Manifest 的公开 claim，按领取时冻结的旧格式（含 `attachmentOutputRoot`
  与动态技能段）首次生成输入；旧格式渲染路径保留给旧版本号。
- **所有新生成输入的入口**（公开 claim、插话、非 batch、旧 `message_delivery` 队员投递）统一使用新版本组合。
  旧 `message_delivery` 已有 `frozenContext` 的按原格式恢复；读端只对旧版本读取 `additionalSkillsOmitted`。
- 同一旧 Run 上，升级前已生成的输入（含插话）按原字节重试，升级后新到的输入按新版本生成。
- 已冻结的旧 Manifest、旧 Run Facts、旧 Bootstrap 证据按原 bytes 恢复，不补写、不改写。
- `context_additional_skills_evidence` 保留给旧 Manifest；现有输出目录里的文件原样保留。
- 对现有用户的影响：
  - Agent 不再被告知长期输出目录，产物更多写到 workspace、`/tmp` 或 run-tmp；临时文件被清理后附件不再展示；
  - 工具箱配置变化随各 Runtime 的 Bootstrap 投递时机生效，不再保证下一 Run 立刻生效；
  - 每个 Run 少一整段动态技能索引；Bootstrap 已有段头和 `root`，只增加技能条目。

## 风险

- 通用 FirstPayload Runtime 在普通续聊中省略 Bootstrap，配置变化要到新 Session 或合格压缩补发才送达；
  Hermes 在规则摘要变化时发送更新。技能只是指南，这个延迟可以接受。
- 公开消息和公开 Steer 可以用显式 `/技能名` 立即带上技能路径；Single Chat 不支持结构化技能选择，没有这条兜底。
- `scripts/qualify-minimax-linux.mjs` 的 `capabilities-update`/`capabilities-disabled` 探针假设"会话中途改配置，
  下一 Run 从动态段生效"，需要改为按该 Runtime 的 Bootstrap 投递时机验证。

## 验证

1. 公开 batch 与非 batch 新 Run 的 `RUN_FACTS` 均无 `attachmentOutputRoot`；非 batch 无 fact 时整段省略。
2. 负向：唯一 fact 是 `historyHint` 的公开 Steer，`[RUN_FACTS]` 仍输出，引用含 `history_hint`。
3. 用户粘贴文本、渠道入站附件仍写入 `attachments/<threadId>/`，Agent 可读；删除会话清理范围不变。
4. 新准备的 Bootstrap 平台段含固定项与当前配置的工具箱项，按 `name` 排序，`root` 一次。
5. 新 Run 的动态上下文不含 `[ROVAI_ADDITIONAL_SKILLS]`，不写 `context_additional_skills_evidence`。
6. 负向：固定平台项来源缺失仍使 Bootstrap 失败；已同步后工具箱项来源缺失只跳过该项。
7. 负向：未被长期配置、只被消息点选的工具箱技能只出现在 `messages[].skills`，不进入 Bootstrap 集合；
   既长期配置又被点选的技能，两处各出现一次。
8. 修改工具箱配置：同一 Run 重试复用原 Bootstrap；下一 Run 重新准备，按 Runtime 规则投递，不轮换会话。
9. 升级：新 Migration 后非 batch 46、公开 47 可写入，旧组合仍可读；旧版已领取未物化的公开 claim 按旧格式首次生成；
    同一旧 Run 升级前已生成的插话按原字节重试、升级后新到的插话按新版本生成；
    旧 `message_delivery` 队员投递有、无 `frozenContext` 各一例；旧 44/45 Manifest 按原 bytes 恢复；Codex 现有会话不轮换。
10. 本稿改变共享 Skill 注入，按[双轨评测](../../development/evaluation.md#上下文改动-gate)跑通用集，
    保留新旧对照；评测只回答"去重后模型是否仍能找到技能、用户是否仍能收到文件"。

## 单独提交（非上下文）

老的"复制进附件存储"路径在生产代码中已无调用方，只剩测试：

- `camp_attachment.rs` `freeze_agent_sources`、`copy_agent_sources_to_managed_staging`
- `managed_attachment.rs` `materialize_agent`

按 [Rust 测试准入与退役门槛](../../development/testing.md#rust-测试准入与退役门槛) 删除对应测试，单独提交，不进本稿评测。
run-tmp 行为不变。

## 二次确认

- R1–R4 未确认。R3–R5 按 `main@10cb8c44` 的源码评审修订。
- 用户审阅 R5 全文后回复"继续"，确认实施 R5（2026-12-07）。记录 `confirmation_status: confirmed`、
  `confirmed_revision: 5`。
- 实现偏离本说明的语义时，递增 revision 并重新确认。

## 实施记录

- 评审基线 `10cb8c44`。评测候选产品构建自 `2d4b53114`。
- Migration **242** 将数据库 projection schema 从 **191** 升至 **192**，保留既有组合与冻结输入。
- 非 batch 使用 Formatter **47**、Manifest **47**、Facts **16**、Profile **16**。公开 batch 与 Steer 使用 Formatter **48**、Manifest **48**、Facts **17**、Profile **15**。独立 Chat 已使用 46 / Facts 15，因此按 R5 的条款顺延。
- 公开合同为 [Run Facts v12](../../contracts/run-facts-v12.md)、[ContextManifest Evidence v46](../../contracts/context-manifest-evidence-v46.md) 与 [Skills Rebuild v3](../../contracts/skills-rebuild-v3.md)。Bootstrap 合同、Formatter、Charter、Binding Compatibility 分别沿用 **v6 / 6 / 28 / 16**。

### 验证 1–9

| 条目 | 验证结果 |
| --- | --- |
| 1、2、5 | 普通公开输入和 Steer 去掉附件输出根和动态工具箱。Steer 唯一 fact 为 `history_hint` 时仍输出 `[RUN_FACTS]`。非 batch 无 fact 时省略该段。新 Manifest 没有动态 Skill 索引证据。 |
| 3 | 渠道入站附件定向测试通过。Host Web 测试覆盖粘贴长文本持久化、跨重启读取和删除 Thread 清理。 |
| 4、6、7 | Bootstrap 固定项和长期工具箱按名称排序，根路径单次输出。固定项丢失使准备失败，读取失败的工具箱项逐项跳过。只点选的技能随消息出现，长期配置且点选的技能在两处各出现一次。 |
| 8 | 同一 Run 重试复用冻结内容。下一 Run 重新准备工具箱，FirstPayload 普通续聊按原规则省略传输。 |
| 9 | 独立 Core 验证 schema 191 升级、迁移后重开、新库初始化，三者通过外键检查。Rust 用例核对旧 v45 claim 首次物化、旧输入字节重试、同一旧 Run 后续 Steer 的新版本。升级前后两次真实 Codex 投递使用同一原生 Binding、generation、Session 和兼容摘要。 |

`cargo fmt --all --check`、`pnpm test:rust:pr`、90 项上下文／投递定向 Rust 测试、额外数据库合同用例、
`pnpm typecheck`、`pnpm build:desktop`、`pnpm docs:check` 和 MiniMax 验收脚本语法检查均通过。

**既有旧投递问题。** 在基线实际生成一份已冻结、尚未物化的 legacy `message_delivery` 快照。它使用
`44 / Facts 12 / Profile 16`。基线与候选使用同一份快照，均触发 SQLite Manifest 准入拒绝（1811）。
候选对没有快照的旧投递生成 `47 / Facts 16 / Profile 16` 并成功物化。历史准入保持原规则。

### 真实模型与收件

真实收件使用隔离 Host Web，模型为 Codex CLI 0.173.0 的 `gpt-6.2-sol`，推理强度 `medium`。仅以用户身份要求
模型生成文本并作为附件发送。Run 结案后，用登录的 Chrome 打开会话附件并逐字节核对。候选版首轮与升级后复用
既有 Session 各通过一次，两份文件均为 28 字节。首轮的冻结模型输入只有 `historyHint`，也没有动态工具箱段。

通用 Gate 预先冻结 Suite **2.15.0**、评分 **2.10.0**、三位同模型队员、两个并行 Case、每侧每 Case 一次和
四小时总预算。两侧各执行 12 项真实模型用例，24 次执行及各自专项规则全部通过，两侧各通过 16 项合同检查。
DEMO-106 的基线和候选各观察到 Lead 与一位审查队员，从对应受管根读取 `review-duo/SKILL.md`，退出码均为 0，
输出均含 `name: review-duo`。

Gate 结果为 **`degraded`**。DEMO-107 从 31.97 秒增至 67.95 秒，触发冻结的单次耗时门槛。
固定快照 Judge 配置与凭据缺失，语义评价为 `not_run`。两次 MiniMax Linux 验收宿主 SSH 握手超时，
Linux 原生投递证据待补。

计划摘要 `a23f408bb0a8bf7926b0ff5c764878b93e08e120b1b081ae658cb5b774384d71`。
Gate 完整报告 SHA-256 `047410ffd7bdd3f82d7c007919f467bb7c0bb4f730faf1a767feeb660d44e2bd`。
基线和候选对照、技能读取记录、收件证明及失败尝试保留在本机私有目录
`~/.rovai/qualification/per-run-context-dedup-20261207/`。

### DEMO-107 定向复测

合并前用原冻结计划的两套产品二进制、Case 密封件、模型、权限与预算做了三对独立复测。
两侧各执行三次，交替安排每对的先跑版本。六次硬性检查与专项规则均通过。计时为派发到终态，单位为秒。

| 对次 | 基线 | 候选 | 候选减基线 |
| --- | ---: | ---: | ---: |
| 1 | 32.88 | 35.96 |   3.08 |
| 2 | 36.69 | 35.15 |  -1.54 |
| 3 | 35.17 | 32.57 |  -2.60 |
| 中位数 | 35.17 | 35.15 | -0.02 |

三对均低于冻结的耗时回归阈值。首轮 31.97 → 67.95 秒的结果在定向复测中未复现，按单次噪声记录。
原通用 Gate 报告保留 `degraded` 结论，固定快照 Judge 仍缺席。复测时 MiniMax Linux 宿主 SSH 握手仍超时，
脚本原生验收待宿主恢复。

复测计划摘要 `78f24dd80790f8948473230551fdca5fae74c07d17f51a00aeb03e8f2f62b193`。六次原始记录与汇总保留在本机私有目录
`~/.rovai/qualification/per-run-context-dedup-20261207/demo-107-rerun.RgvARZ/`，
汇总 `report.json` 的 SHA-256 为 `fbac08d5f9e689b5c048427e94549572fb2ac855fd5e1af84dc7cf1cb9ad74d8`。

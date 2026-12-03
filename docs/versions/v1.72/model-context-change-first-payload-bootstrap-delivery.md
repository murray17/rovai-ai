---
document_type: model-context-change
version: v1.72
change_id: first-payload-bootstrap-delivery
revision: 3
confirmation_status: pending
confirmed_revision: null
confirmed_by: null
confirmed_at: null
authority: proposed-model-input-change-statement
implementation_status: proposed
review_baseline: 054e856fb78b2621c98414537d0ed41e3889306e
last_updated: 2026-12-03
---

# 已有会话普通续聊省略 Bootstrap · R3

同一个原生会话已经正常受理过输入后，软件升级、Charter 改字、平台 Skill 索引或 Memory 入口变化，均不再触发整份引导。新会话、当前 Binding 代次还没有有效受理记录的输入，以及有合格待补发要求的输入，携带**本轮准备的完整 Bootstrap**。日常续聊直接发送本轮动态输入，模型可以继续使用原生会话历史。

本规则用于 Copilot（普通会话与 Single Chat）、OpenCode、Antigravity、ZCode、Kiro、Qoder、CodeBuddy、Qwen Code、TRAE CLI CN、Cursor 和 Kimi Code。代码范围是现有 `FirstPayload` 枚举排除 Hermes，共 11 个。新输入物化和已存 Manifest 的恢复都须显式保留 Hermes 的例外。[适配器枚举与输入组装](../../../crates/rovai-core/src/context.rs) · [Hermes 输入合同](../../contracts/hermes-managed-runtime-v1.md#session-与输入)

## 变更前

基线 `054e856fb` 为每个新 Run 准备本轮引导。在通用 FirstPayload 路径上，需要新建 Session，或会话保存的 `native_charter_digest` 与本轮组合摘要不同，就在消息前带上完整引导。组合摘要覆盖 Charter、团队指引、平台 Skill 索引和 Memory 入口。成员身份随完整引导发送，其单独变化不触发这个比较。普通物化时，前述条件成立或协作名单自身摘要变化，都会附带完整 `COLLABORATION_STATE`。存在合格待补发修订号时，Core 用补发包装发送本轮引导一次。[基线物化与摘要算法](../../../crates/rovai-core/src/context.rs) · [#1216 的存量会话验收](model-context-change-copilot-service-lifecycle.md#版本轴与存量会话)

下面的对照使用实际段名。**完整引导**是一次渲染的 Bootstrap v6，顺序如下。问号表示按既有条件省略整段，箭头、问号和说明文字都不发送给模型。

```text
SESSION_CHARTER → MEMBER_IDENTITY → TEAM_GUIDANCE? → ROVAI_PLATFORM_SKILLS → MEMORY_ENTRYPOINT?
```

**名单**是完整的 `[COLLABORATION_STATE]` 区段。**本轮消息**表示其余动态输入的全部原文，含实际用户消息、适用的事实和附件引用。动态输入按以下顺序渲染，以两种输入段之一收尾。公开批次使用 `RUN_INPUT`，Single Chat 使用 `CURRENT_INPUT` 和现有 `SINGLE_CHAT_GUIDANCE`。Single Chat 的完整引导省略团队指引和 Memory 入口。[动态输入格式](../../../crates/rovai-core/src/context.rs) · [Bootstrap v6](../../contracts/native-session-bootstrap-v6.md)

```text
COLLABORATION_STATE? → SELF_ACTIVE_TASKS? → SHARED_THREAD? → RUN_FACTS? → WORKSPACE?
→ ROVAI_ADDITIONAL_SKILLS? → A2A_GUIDANCE? → SINGLE_CHAT_GUIDANCE? → (CURRENT_INPUT 或 RUN_INPUT)
```

## 变更后

对适用范围内的新输入，普通首次投递的条件改为 `requires_new_native_session || native_charter_digest.is_none()`。待补发修订号单独判断，有修订号时发送补发包装一次。名单依据同一首次投递条件或名单自身摘要变化选择。每个 Run 照常生成自己的 Bootstrap Evidence，普通续聊无需查找以前 Run 的原文。

下表以一条正文为“继续检查。”的消息作对照。每行独立，除明确列出的变化外，Binding、名单和其他输入均相同，输入容量充足。“＋”按原 formatter 拼接完整字节，引导或补发包装与动态输入之间保留两个换行。省略的段没有标签、占位符或提示语。

| 本次输入的条件 | 基线发送给 Runtime | R3 发送给 Runtime |
| --- | --- | --- |
| 新会话、换代后的新 Binding，或本代次尚无有效受理记录。无待补发 | 本轮完整引导＋名单＋本轮消息 | 本轮完整引导＋名单＋本轮消息 |
| 已受理，普通续聊，内容与名单都相同 | 本轮消息 | 本轮消息 |
| 已受理，只有 Charter 改字，例如 Copilot 新增 #1216 的说明 | 新 Charter 所在的完整引导＋名单＋本轮消息 | 本轮消息 |
| 已受理，平台 Skill 索引变化，或接入文件投递渠道使 Charter 变化 | 本轮完整引导＋名单＋本轮消息 | 本轮消息 |
| 已受理，新增 Memory 索引项，或关闭 Memory 使入口及平台索引变化 | 本轮完整引导＋名单＋本轮消息 | 本轮消息 |
| 只改成员身份，组合摘要相同 | 本轮消息 | 本轮消息 |
| 同时改 Memory 入口和成员身份 | 含新入口和本轮身份的完整引导＋名单＋本轮消息 | 本轮消息 |
| 只有协作名单本身变化 | 新名单＋本轮消息 | 新名单＋本轮消息 |
| Charter 与名单同时变化 | 本轮完整引导＋新名单＋本轮消息 | 新名单＋本轮消息 |
| 有合格待补发修订号，组合摘要和名单均相同 | 补发包装（本轮完整引导）＋本轮消息 | 补发包装（本轮完整引导）＋本轮消息 |
| 有合格待补发修订号，组合摘要也变化，名单相同 | 补发包装（本轮完整引导）＋名单＋本轮消息 | 补发包装（本轮完整引导）＋本轮消息 |
| 基线已将“新 Charter 所在的完整引导＋名单＋本轮消息”准备为一次投递，再升级并恢复这条输入 | 原已准备字节 | 同一原已准备字节 |

压缩行使用下面的完整外层。尖括号里的位置放入上文定义的完整原文。公开 Run 使用领取时冻结的引导，包括当时的成员身份。已准备输入继续使用它选中的修订号，更晚到达的修订留给下一条合格输入。Copilot 的 `preCompact` 即可登记要求，首次启用检测策略也可能建立一次基线补发。有些 Runtime 没有合格信号，旧会话可能到换会话时才收到新版。这里沿用当前实现，取代 10 月历史说明中“压缩后重发旧 Binding 原文”的要求。[补发合同与接收边界](../../architecture/native-session-bootstrap-redelivery.md) · [历史说明](model-context-change-thread-runs.md#版本和生效策略)

```text
[ROVAI_BOOTSTRAP_REDELIVERY reason="context_compaction"]
This is Core recovery context for the existing Native Session, not a new task or Session.

<本轮完整 Bootstrap>
[/ROVAI_BOOTSTRAP_REDELIVERY]

<本条完整动态输入，含按规则选中的名单>
```

例外也按最终字节验收。表中的“动态输入”包含该适配器按原规则选择的全部区段。Hermes 比较含成员身份的**完整序列化引导**。[Hermes 首次与更新的逐字包装](model-context-change-hermes-first-input.md#变更后)

| 例外场景 | 基线 | R3 |
| --- | --- | --- |
| Hermes 首次普通输入 | `[Rovai 协作规则]` 完整包装＋动态输入 | 与基线逐字节相同 |
| Hermes 同一会话，完整引导变化，包括单独改身份 | `[Rovai 协作规则更新]` 完整包装＋动态输入 | 与基线逐字节相同 |
| Hermes 完整引导相同、仅发生原生压缩，或同一 Run 的 steer 插话 | 动态输入。steer 沿其动态路径，压缩本身不生成规则更新 | 与基线逐字节相同 |
| NativeAppend / ManagedSystemPrompt 存量会话，摘要变化或仅名单变化 | 各自的原生／系统提示通道和原协作区段选择，适用补发时仍按原规则同包发送 | 原生／系统材料与动态输入分别与基线逐字节相同 |

## 明确不变的边界

- **受理与审计。** 继续由当前有效 Run、执行轮次、Binding 及输入顺序门禁推进 `native_charter_digest`。它保存的是最近一次符合推进条件的受理输入所关联的**准备摘要**。例如会话曾收到 A，本轮准备 B、只发用户消息，受理后可以记为 B。对这 11 个 Runtime，R3 的普通投递只读取该字段是否为空。核对某条规则是否实际随输入发出，应查该次实际请求与受理证据。换代仍清空水位，迟到回执按原门禁处理。[受理事务与请求摘要](../../../crates/rovai-core/src/context.rs)
- **预算、权限与发现。** 公开 Run 在 claim 时仍按完整启动内容、补发包装和可能换会话的实际 UTF-8 字节预留，并按原 FIFO 规则选消息。实际发送仍校验最终大小，各可选段沿原顺序裁减。已领取消息与必需段依旧完整。Memory 开关和读取授权立即生效，延迟到下次合格补发或新会话的是引导里的索引。平台 Skill 的文件照常同步到原路径，团队指引取 Thread 创建时的固定文本。[领取预算](../../contracts/context-delivery-profile-v13.md) · [Memory 能力合同](../../contracts/memory-capability-v1.md)
- **版本与恢复。** Bootstrap v6 / Formatter 6、Charter 28、Binding 兼容修订 16、压缩包装 / Formatter 2 以及 Hermes 包装 1 均沿用既有格式。基线公开批次 Formatter / Manifest 为 45 / 45、Profile 15、Run Facts 14，非批次为 44 / 44、Profile 16、Run Facts 13。R3 调整的是输入选择，区段文本、字段、序列化顺序、Runtime 请求摘要算法与 Native Session 恢复资格均沿现行合同。[版本配对](../../contracts/context-manifest-evidence-v45.md) · [Session 连续性](../../architecture/foundational-invariants.md#context-session-bootstrap)
- **升级边界。** 新规则从新准备的输入开始。对升级前已领取并冻结的输入保留原选择，对已有 Manifest 保留该输入的动态字节和冻结材料。已到 `prepared` 的投递须还原其原决定。有原最终字节时直接复用，有当次 `runtime_request_digest` 时据此核对完整请求。较早的记录沿用原版本提供的恢复证据。不能用正在运行的软件版本或会话最新摘要重判这条请求。升级后首次准备的输入也要在重启后恢复出同样的有引导或无引导结果。两种输入可以位于同一个 Binding。只查本条输入自己的冻结证据，沿用现有持久化结构，不新增数据库表或列，不回填历史受理。已受理或 `delivery_unknown` 的业务输入继续执行防重规则。[冻结合同](../../contracts/native-session-bootstrap-v6.md#来源冻结与恢复)
- **存量生效。** #1216 的 Copilot 服务说明随完整引导分发。尚未收到它的旧会话，在下一次合格补发或新 Session 才取得该说明。此条调整 D103 中“下一轮普通输入重投”的生效条件，继续保留 10 月 12 日 `896b4d55e` 的同 Run 恢复和历史材料缺失不阻塞新 Run 的边界。[D103](decisions.md#v1-72-d103)

## 验证与通过条件

1. **输入对照。** 用同一固定消息、同一组成员、相同预算跑上表。给目标适配器分别改变 Charter、平台索引、Memory 和名单，比较完整 Runtime 请求的区段及字节。对 Copilot 同时覆盖公开会话和 Single Chat。普通续聊应保留消息且省略完整引导，协作成员变化仍带名单。Hermes 和其余两类投递模式逐字节比较旧版与候选输出，包括 Hermes steer 与原生提示通道。
2. **升级与受理。** 用基线程序准备两条历史输入，一条原本有引导，一条只有动态消息，分别保存实际请求字节、请求摘要和 Binding 代次。用候选恢复时三者均相同。另测升级前已领取但尚未完成组包、新程序准备后重启、未获有效受理的首次输入、`accepted` 和 `delivery_unknown` 防重。对“收到 A、准备 B、只发消息”核对数据库允许写入 B，同时实际请求确实不含 B。
3. **补发与预算。** 在同一 Binding 注入两次可区分的合格修订，核对每次只消费该输入准备时选中的修订，普通续轮不重复补发。扩展现有领取预算回归，把“普通下一轮自动带新 Memory 和身份”改为“普通轮省略，下一次合格补发带上彼时冻结的材料”，保留大消息 FIFO 分批、领取后编辑、换代和字节上限断言。[领取测试](../../../crates/rovai-core/src/delivery_queue.rs) · [Rust 测试准入](../../development/testing.md#rust-测试准入与退役门槛)
4. **真实输入。** 基线和候选各使用独立数据目录与真实 Copilot 会话。两组都先受理旧 Charter，再切到同样的新 Charter，在各自原会话发一次“继续检查。”。逐组核对实际 `session/prompt`、受理回执、原生 Session ID 和 Binding 代次，预期基线带引导、候选省略。记录确切 CLI、模型和选项，沿用 #1216 对照条件。另验新会话首轮。只有看到合格信号才把该项记作真实压缩补发。[隔离流程](../../development/local-workflow.md) · [既有 Copilot 验收](model-context-change-copilot-service-lifecycle.md#验证)
5. **上下文回归。** 基线固定为本页所列提交，候选在实施后固定提交与二进制。双轨使用通用集 2.15.0 的 DEMO-101 至 DEMO-112，3 位同配置队员，每个 Case 每版一次，按仓库 Gate 配置预留最多 4 小时、最多 2 个 Case 并行。保留实际通过、失败和未执行项。输入字节与恢复要求以本页表格为通过条件，行为回归以套件冻结的规则和 Judge 标准为准。[双轨评测](../../development/evaluation.md#上下文改动-gate) · [回归目录](../../../qualification/context-regression/README.md)

可从仓库根目录运行以下现有测试。实施时核对命中数量并补齐上表新增场景。完整检查包括 `pnpm docs:check`。

```sh
cargo test -p rovai-core --lib --features extended-tests delivery_queue::tests::changed_bootstrap_splits_before_claim_and_materializes_the_frozen_snapshot -- --exact
cargo test -p rovai-core --lib --features slow-tests context::slow_tests::redelivery_overlay_is_frozen_at_prepare_and_acknowledges_only_its_revision -- --exact
cargo test -p rovai-core --lib --features slow-tests context::slow_tests::hermes_rules_follow_accepted_inputs_and_ignore_retired_compaction_requirements -- --exact
```

## 二次确认

本说明沿用提案编号 **R3**。Thread `rvcamp_01m8x9cdsre6rse9jjz11n56fb` 第 43、48、50 条记录了普通续聊、成员身份和 Hermes 的产品取舍。当前版本等待 User 阅读上面的实际输入对照并确认实施。收到后登记该消息 ID、确认人、时间和 `confirmed_revision: 3`。[模型输入变更治理](../../development/model-context-change-governance.md)

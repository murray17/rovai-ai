---
document_type: model-context-change
version: v1.72
change_id: first-payload-bootstrap-delivery
revision: 3
confirmation_status: confirmed
confirmed_revision: 3
confirmed_by: User
confirmed_at: 2026-12-03T14:02:16.652904+00:00
confirmation_message_id: df7214e2-bab7-4db6-bb3f-ed99c0ebe267
authority: confirmed-model-input-change-statement
implementation_status: implemented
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
- **升级与恢复。** R3 从新准备的输入开始。升级前已经冻结的选择和 Manifest 动态字节按原样保留。恢复这 11 个 Runtime 的已准备投递时，用同一条记录的元数据重算完整请求摘要。普通投递最多核对两种正文，即原动态输入，以及本条引导加原动态输入，只取与 `runtime_request_digest` 匹配的一种。已选中补发修订号的投递用其原包装核对。若均不匹配，报告该请求无法按原字节恢复。旧投递没有请求摘要时，走基线的 Bootstrap 摘要比较规则。仅有 Manifest、尚未创建投递记录时，保留已冻结部分，在首次准备投递时读取待补发修订号。Hermes 继续直接复用已有的最终字节，`accepted` 和 `delivery_unknown` 继续防重。以上使用现有记录，无需增加表或列。[请求摘要与恢复代码](../../../crates/rovai-core/src/context.rs) · [冻结合同](../../contracts/native-session-bootstrap-v6.md#来源冻结与恢复)
- **存量生效。** #1216 的 Copilot 服务说明随完整引导分发。尚未收到它的旧会话，在下一次合格补发或新 Session 才取得该说明。此条调整 D103 中“下一轮普通输入重投”的生效条件，继续保留 10 月 12 日 `896b4d55e` 的同 Run 恢复和历史材料缺失不阻塞新 Run 的边界。[D103](decisions.md#v1-72-d103)

## 验证与通过条件

1. **输入对照。** 用同一固定消息、同一组成员、相同预算跑上表。给目标适配器分别改变 Charter、平台索引、Memory 和名单，比较完整 Runtime 请求的区段及字节。对 Copilot 同时覆盖公开会话和 Single Chat。普通续聊应保留消息且省略完整引导，协作成员变化仍带名单。Hermes 和其余两类投递模式逐字节比较旧版与候选输出，包括 Hermes steer 与原生提示通道。
2. **升级恢复。** 以基线已准备的两条输入为样本，一条带引导，一条只带动态消息。候选恢复后的实际请求字节、请求摘要和 Binding 代次均须与原值一致。同一组恢复检查覆盖候选准备后重启，以及旧输入仍处于领取阶段的情况。首次输入、`accepted` 和 `delivery_unknown` 沿用现有受理与防重检查。
3. **补发与预算。** 压缩修订号的冻结和消费由现有 `redelivery_overlay_is_frozen_at_prepare_and_acknowledges_only_its_revision` 覆盖。领取预算测试只把“普通下一轮自动带新 Memory 和身份”改为“普通续轮省略完整引导”。保留大消息 FIFO 分批、领取后编辑、换代和字节上限的原断言。[领取测试](../../../crates/rovai-core/src/delivery_queue.rs) · [Rust 测试准入](../../development/testing.md#rust-测试准入与退役门槛)
4. **真实 Copilot 输入。** #1216 的工程验收已记录存量会话在 Charter 变化后的首次重投。专项回放只检查候选版的两条实际 `session/prompt`。一条使用已受理旧 Charter 的隔离会话，切换新 Charter 后，在没有待补发修订时发送“继续检查。”，请求应保留消息并省略 `[SESSION_CHARTER]`。另一条是新会话首轮，应包含当前完整引导。记录 CLI、模型、请求与受理回执，并核对续聊前后的 Session ID 和 Binding 代次。[#1216 基线证据](model-context-change-copilot-service-lifecycle.md#工程验收结果) · [隔离流程](../../development/local-workflow.md)
5. **上下文回归。** 保留基线与候选的双轨 Gate。通用集 2.15.0 的 DEMO-101 至 DEMO-112 通常从新任务开始，场景也没有要求中途更换 Charter，结果用于发现通用任务的回归。R3 的投递效果由第 1 项的字节对照和第 4 项的两个真实请求验证。基线固定为本页所列提交，候选固定提交与二进制。3 位同配置队员，每个 Case 每版一次，总预算 4 小时，最多 2 个 Case 并行。按套件规则和 Judge 标准保留实际通过、失败和未执行项。[双轨评测](../../development/evaluation.md#上下文改动-gate) · [回归目录](../../../qualification/context-regression/README.md)

可从仓库根目录运行以下现有测试。实施时核对命中数量并补齐上表新增场景。完整检查包括 `pnpm docs:check`。

```sh
cargo test -p rovai-core --lib --features extended-tests delivery_queue::tests::changed_bootstrap_splits_before_claim_and_materializes_the_frozen_snapshot -- --exact
cargo test -p rovai-core --lib --features slow-tests context::slow_tests::redelivery_overlay_is_frozen_at_prepare_and_acknowledges_only_its_revision -- --exact
cargo test -p rovai-core --lib --features slow-tests context::slow_tests::hermes_rules_follow_accepted_inputs_and_ignore_retired_compaction_requirements -- --exact
```

## 二次确认

本说明沿用提案编号 **R3**。Thread `rvcamp_01m8x9cdsre6rse9jjz11n56fb` 第 43、48、50 条记录了普通续聊、成员身份和 Hermes 的产品取舍。奥黛丽在第 56 条复核了 16 行前后对照。第 57 条交付复核稿 `922a474d4` 后，User 在第 58 条明确确认并要求开始实现，消息 ID 和时间见页首。[模型输入变更治理](../../development/model-context-change-governance.md)

## 工程验收结果

基线为 `054e856fb`，候选为 `277bf7e3a`。两侧用同一条已领取的“继续检查。”、同一成员投影和同一数据库快照物化请求。43 个场景覆盖 22 个适配器。16 组请求只出现对照表约定的引导或名单变化，其余 27 组字节完全一致。候选逐一恢复两版各自准备的 43 条投递，86 次恢复的最终正文、请求摘要和 Binding 代次均与原记录一致。Hermes 的首次、更新、压缩、普通续聊和 steer，以及原生／系统提示材料均按原字节比对。

| Copilot 公开会话示例 | 基线完整请求 | R3 完整请求 |
| --- | ---: | ---: |
| 仅 Charter 变化 | 4,330 字节 | 1,001 字节 |
| Charter 和名单都变化 | 4,390 字节 | 1,176 字节 |
| 仅 Memory 入口变化 | 4,272 字节 | 1,001 字节 |
| 补发修订 1、Charter 变化、名单相同 | 4,508 字节 | 4,393 字节 |

真实 Copilot CLI 1.0.114 使用 `claude-opus-5.5`。改字前的 Core `d19f7dc10` 先建立隔离 Single Chat，旧 Charter 随 3,862 字节的首轮输入得到受理。切换到候选 Core 后，原 Session 和第 1 代 Binding 均保留，“继续检查。”所在的 1,184 字节请求省略了 Charter，模型依前一轮约定回复“检查完成”。另一条新 Single Chat 的首轮为 3,974 字节，包含完整现行 Charter 及 #1216 服务规则。候选的两条原生 `session/prompt` 均返回 `end_turn`，Core 均登记 `accepted`，没有待补发修订。

`pnpm test:rust:pr` 通过 495 项，跳过 1 项既有人工 Smoke。8 个定向用例全部通过，覆盖冻结恢复、压缩修订、未知投递、Hermes 和领取预算。新增的恢复测试覆盖摘要无法匹配时拒绝发送及缺摘要旧记录的回退。13 项文档测试、`pnpm docs:check`、Rust 格式与 Git 差异检查均通过。

User 在本 Thread 第 62 条要求停止双轨回归并合并。停止时，基线与候选的合同检查各通过 16/16。DEMO-101 至 DEMO-104 两版的 8 次任务硬验收均通过，其中 DEMO-102 基线的一项 Judge 输出无效。其余 16 次未完成，完整 Gate 没有结论。

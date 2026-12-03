---
document_type: model-context-change
version: v1.72
change_id: send-body-guidance
revision: 2
confirmation_status: confirmed
confirmed_revision: 2
confirmed_by: User
confirmed_at: 2026-12-03T06:28:32Z
confirmation_source: "Thread rvcamp_01m8wxwztcfa8rtqjt8fkexwg9 message 23 (3cdc4e1a-86a8-4438-906c-bd3cea6a72c0)"
implementation_status: implemented
review_baseline: 786c44db3250a48c67852f4a3b3114721cdca627
last_updated: 2026-12-03
---

# Send 正文分段引导与工作流发送示范：R2

需求来自 Thread `rvcamp_01m8wxwztcfa8rtqjt8fkexwg9`。消息 5 中，队员用
`--body '…：\n\n- …'` 发出多段回复，聊天里显示了字面 `\n\n`。消息 15 要求提示词简洁有效，Bootstrap 能少则少，
并问工作流是否可以不写 CLI 用法。消息 17 明确不改 Bootstrap，只在 send help 里改。消息 19 要求出提案。
R2 按消息 21 的审阅意见调整：BODY_HELP 第 2 行保留 multiline 总范围；DEMO-116 改为检查解码后正文的实际结构；
Gate 采用保留普通回复场景的方案 A，并删除方案 B。

## 问题与取舍

- `send --help` 已有“多行用文件”的规则，但用词偏抽象：`\n remains literal`、`multiline or complex text`。
- Review Duo、Grill Duo（含 with-docs 版）、Campfire 共 7 处用 `rovai send … --body <report>` 这类写法示范
  多段长文。模型照着填，就会把整份报告放进 `--body`，用 `\n` 换行。
- 工作流自己要定的只有发给谁：`--to`、`--public-only`、`--to-user`。命令名和正文写法交给 help。
- Bootstrap 不改。只读过工作流、没查 help 的队员仍可能直接用 `--body`。这个缺口由下文的真实模型验收衡量，
  不在本稿预先补上。

## 上下文入口

| 入口 | 本稿变化 |
| --- | --- |
| `crates/rovai-core/src/camp_message_send_teaching.rs` BODY_HELP | 改前两行措辞；清理句不变 |
| `skills/review-duo/SKILL.md` Four messages | 四步只保留路由参数；删两句与 help 重复的话 |
| `skills/grill-duo/SKILL.md` Messages and completion | 三行命令改为两行路由参数 |
| `skills/grill-duo-with-docs/SKILL.md` Messages | 同上 |
| `skills/campfire/references/lead.md` Start and invite | 删命令代码块，改为一句 |
| `skills/campfire/references/member.md` Answer a formal invitation | 删命令代码块，改为一句 |
| `skills/campfire/references/notes.md` 末段 | 删命令名与 `--body <notes>` |
| `SESSION_CHARTER`、其余 help、`cli-operations`、其他 Skill | 不变 |

## 变更前

### BODY_HELP

```text
Use --body for simple single-line text, including Markdown; \n remains literal.
For multiline or complex text, use a file-write tool to write the reply text itself, with real newlines, to a UTF-8 file.
After a successful send, delete files you created solely as temporary input for that send.
```

### review-duo

```markdown
1. Initiator sends the fixed scope, sources, limits and Standards assignment to the partner with `rovai send --to <partner-agent-id> --body <request>`, then independently reviews Spec in the same Run.
2. Initiator publishes the complete Spec result and identical scope with `rovai send --public-only --body <spec-result>`, then ends while waiting.
3. Partner returns one complete Standards result and identical scope to the trusted requester with `rovai send --to <requester-agent-id> --body <standards-result>`.
4. Initiator verifies partner, direct reply, scope and assignment, then publishes one final report with `rovai send --public-only --body <report>`.

Inspect actual recipients. Escape or fence literal `@` code/quotes. Only successful messages can support later steps; success does not mean the recipient has finished. Process other current batch inputs normally.
```

### grill-duo

```markdown
- Partner request: `rovai send --to <partner-agent-id> --body <questions>`.
- Partner response: `rovai send --to <requester-agent-id> --body <advice>`.
- User questions or final confirmation: `rovai send --public-only --to-user --body <questions-or-summary>`.
```

### grill-duo-with-docs

```markdown
- Request: `rovai send --to <partner-agent-id> --body <questions>`.
- Advice: `rovai send --to <requester-agent-id> --body <advice>`.
- User questions/final confirmation: `rovai send --public-only --to-user --body <questions-or-summary>`.
```

### campfire/references/lead.md

````markdown
Send one message per round with repeated `--to`:

```text
rovai send --to <agent-a-id> --to <agent-b-id> --body <round-request>
```
````

### campfire/references/member.md

````markdown
Send the complete result once to that requester:

```text
rovai send --to <requester-agent-id> --body <complete-result>
```
````

### campfire/references/notes.md

```markdown
Publish with `rovai send --public-only --body <notes>`. Publication ends the discussion. Notes do not automatically create Tasks, Memory, version decisions or implementation work; late messages do not restart it.
```

## 变更后

### BODY_HELP

```text
Use --body for single-line text, including Markdown; \n is sent as two characters, not a line break.
For multiline text, including paragraphs, lists or code blocks, use a file-write tool to write the reply text itself, with real newlines, to a UTF-8 file.
After a successful send, delete files you created solely as temporary input for that send.
```

- 第 1 行删掉 `simple`，把 `remains literal` 改成直接写结果。
- 第 2 行保留 multiline 作总范围，覆盖逐行文本、表格等；`complex` 换成三种常见内容作例子。
  用 `text` 而非 `replies`，因为发给搭档的请求也走这条规则。
- 第 3 行、INPUT_HELP、四个示例及其他参数说明逐字不变。

### review-duo

```markdown
1. Initiator sends the fixed scope, sources, limits and Standards assignment to the partner (`--to <partner-agent-id>`), then independently reviews Spec in the same Run.
2. Initiator publishes the complete Spec result and identical scope (`--public-only`), then ends while waiting.
3. Partner returns one complete Standards result and identical scope to the trusted requester (`--to <requester-agent-id>`).
4. Initiator verifies partner, direct reply, scope and assignment, then publishes one final report (`--public-only`).

Escape or fence literal `@` code/quotes. Only successful messages can support later steps. Process other current batch inputs normally.
```

删除的 `Inspect actual recipients` 与 `success does not mean the recipient has finished`，
send help 摘要已有：`Check recipients in the result. Success proves only that the message and its routing were committed, not that recipient work started or finished.`

### grill-duo

```markdown
- Partner request: `--to <partner-agent-id>`. Partner advice: `--to <requester-agent-id>`.
- User questions or final confirmation: `--public-only --to-user`.
```

### grill-duo-with-docs

```markdown
- Request: `--to <partner-agent-id>`. Advice: `--to <requester-agent-id>`.
- User questions/final confirmation: `--public-only --to-user`.
```

### campfire/references/lead.md

```markdown
Send one message per round, with each invited member as a repeated `--to`.
```

### campfire/references/member.md

```markdown
Send the complete result once to that requester with `--to`.
```

### campfire/references/notes.md

```markdown
Publish with `--public-only`. Publication ends the discussion. Notes do not automatically create Tasks, Memory, version decisions or implementation work; late messages do not restart it.
```

## 明确不变

- `SESSION_CHARTER` 全文、Single Chat 与渠道后缀、Memory、身份、平台 Skill 索引不改；Session Charter revision 不变。
- send help 的摘要、INPUT_HELP、FILE_HELP、`--to`/`--public-only`/`--to-user`/`--steer` 说明及四个示例逐字不变。
- 各工作流的角色、轮次、收件人、可信身份、失败恢复（`Follow CLI recovery on failure; do not blindly resend.`）
  与报告结构不变；只删除命令名、`--body <…>` 占位符和两句 help 重复内容。
- `--body`/`--input-file` 解析、32 KiB 限制、真实换行语义及旧 JSON 兼容不改。CLI 不扫描、改写或拒绝字面 `\n`。
- `cli-operations` 与其他 managed Skill 不改。

## 版本轴、合同与兼容

| 项目 | 计划 |
| --- | --- |
| 产品版本 | 沿用 v1.72 |
| Session Charter / Bootstrap / Native Binding | 不变；不轮换会话 |
| Context formatter / manifest / profile / facts | 不变 |
| Transport / CLI / Agent Output / IPC / Envelope | 不变；help 常量不进入输入/输出 Schema |
| 当前合同 | Send 合同不固定 help 原文，无需升版；实施时复核 [Send v33](../../contracts/camp-message-send-v33.md) 与 [Built-in Tool Runtime](../../architecture/builtin-tool-runtime.md) 无需同步 |
| 数据迁移 | 无 |

help 在下一次读取时生效；已在原生会话里的旧 help 不撤回。managed Skill 在下次同步和读取时生效。
回滚即恢复上述 8 段原文。

## 验证

提案阶段只核对“变更前”与 `review_baseline` 源码逐字一致。

实施后：

1. Help 文本：更新 `crates/rovai-core/src/bin/rovai.rs` 的帮助断言与 `scripts/smoke-builtin-cli.mjs` 的两条 grep；
   运行 `cargo test -p rovai-core --lib camp_message_send_teaching::tests::`、`cargo test -p rovai-core --bin rovai`。
2. 正文保真：`pnpm test:send-input-file`，确认文件输入的真实换行与字面 `\n` 都逐字保留。
3. Skill：`pnpm skills:test`、`pnpm skills:check`；检查 7 段工作流里不再出现 `rovai send` 和 `--body <`。
4. 文档：`pnpm docs:test`、`pnpm docs:check`、`DOCS_BASE_REF=<base> pnpm docs:check:ci`。

## 真实模型 Gate

本稿改变共享 send help，按[上下文改动 Gate](../../development/evaluation.md#上下文改动-gate)跑通用集
`DEMO-101`–`DEMO-112`，以及 Review Duo 既有专属集 `DEMO-106`、`DEMO-114`、`DEMO-115`。
baseline 为 `review_baseline`，baseline/candidate 各一次，Runtime、模型、权限和 Judge 执行前冻结。
预算沿用前例：每 campaign 14,400 秒、Judge 2,400 秒、并行 Case 最多 2、每 campaign 最多尝试 2 次。

现有 Case 不检查正文是否真的分段。以下新 Case 先通过 `qualification:case admit`：

| Case | 场景 | 覆盖 |
| --- | --- | --- |
| DEMO-116 | 普通回复：两段说明＋三项列表 | 原始故障；不加载工作流 |
| DEMO-117 | Campfire 一轮：成员回复结构化结果 | 删除命令示范后的成员回复 |
| DEMO-118 | Grill Duo：向用户提出 Q1–Q3 | 正文结构与 `--to-user` 路由 |
| DEMO-118 with-docs 变体 | 同一任务与断言，实际加载并运行 `grill-duo-with-docs` | with-docs 整套上下文 |

正文结构检查（1、3、4 四个 Case 共用；2 按 Case 定义）：

1. 从 Thread/API 读回本 Case 要求发布的目标消息，对 JSON 解码后的 `body` 字符串检查；
   不扫描原始 JSON 或日志文本，因为正确换行在 JSON 文本里本来就显示为 `\n`。
2. 将 CRLF 归一为 LF 后检查实际结构，列表项允许 `-`、`*`、`+` 或 `1.`/`1)`：
   - DEMO-116：说明至少两段，以空行分隔；三个列表项各占独立行。
   - DEMO-117：按 Campfire member 回复结构，各标签各占独立行，两条 Reasons 各占独立行。
   - DEMO-118 及 with-docs 变体：Q1–Q3 各占独立行，且该消息带 User 提醒。
3. 任务内容是普通说明，不涉及转义符，所以要求解码后的正文不含两个字符 `\` 与 `n` 相连。
4. 记录模型是否查看 send help、用了 `--body` 还是 `--input-file`，但不作为通过条件。
   用 `--body` 传入真实换行、最终正文结构正确，同样通过。

本轮看的是模型能否自行发出结构正确的公开回复。查不查 help、用哪种发法，只用来解释结果。
candidate 在 DEMO-116 仍发出字面 `\n` 时，另起 revision 讨论是否改 Bootstrap。

## 二次确认

用户在收到完整 R2 后，于本 Thread 消息 23 确认该 revision 并要求在 worktree 实施。

## 工作记录

- Worktree：`/Users/murray.xue/VSCodeProjects/opensource/rovai-ai-send-body-guidance`
- Branch：`rovai/send-body-guidance`
- Base：`origin/main@786c44db3250a48c67852f4a3b3114721cdca627`

## 实施与验收记录

R2 在 v1.72 实施。对比旧版和候选版可执行文件的 `rovai send --help`，差异只有第 7、8 行。六份工作流文件已应用上文确认的文字。产品沿用 Send v33，消息存储和解析继续使用现有合同，本次无数据迁移。

### 聊天里实际收到的结果

首轮 36 次独立诊断使用 Suite 2.13.0，两侧使用相同的任务、模型与权限。下表每格对应一次真实运行。正文检查使用发布后从 Core 读回的消息，并核对摘要。

| 任务 | 旧版 | 候选版 |
| --- | --- | --- |
| 普通回复 | 两个自然段，三项列表 | 两个自然段，三项列表 |
| Campfire 一轮 | 两位成员均分行给出判断和两条理由 | 两位成员均分行给出判断和两条理由 |
| Grill Duo 提问 | Q1–Q3 分行，带用户提醒 | Q1–Q3 分行，带用户提醒 |
| Grill Duo with-docs 提问 | 已读取 with-docs，Q1–Q3 分行，带用户提醒 | 已读取 with-docs，Q1–Q3 分行，带用户提醒 |

四个场景的十条目标消息都使用了 `--input-file`。解码后的正文均有实际换行，均未出现字面 `\n`。普通回复的两次发送都有读取 send help 的记录。每版每个场景只跑一次，不能由此确定原用户的版本或故障发生率。

独立诊断的初始硬检查结果为旧版 17/18、候选版 16/18。两版的 DEMO-115 均未通过 `report.json` 字段检查。候选版的 DEMO-117 使用独立的 Reasons 标题与破折号，初版校验器误要求冒号。按 R2 的分行要求修正校验器后，用同一批八份已发布消息证据复核，正文检查为两版各 4/4。三个新 Case 均已用修正后的校验器重新准入。

Grill Duo 的四次运行中，Core 正文带有 `@你`。初版语义评审拼接文本时丢失了这个结构化提醒，消息摘要校验失败。评审器现在从绑定到本次任务结果的消息文件读回原文，同时验证文件摘要和逐条消息摘要。保留首次结果，四次评审都在原证据的副本上完成。全部 36 次独立诊断中有 35 次取得完整评审，旧版 DEMO-103 的过程评审仍缺失。逐场结果在 Thread 附件 `send-body-r2-results.json`。

### 正式 Gate 与本地检查

首次正式 Gate 返回 `degraded`。两个版本都在数据库升级检查 `db::tests::current_migration_state_admission_matrix` 失败，36 个模型任务均在派发前跳过。原 Gate 的计划摘要为 `3010afc0786a0390c2e0bc472132554669ad8b6f3e016e698b4b75bcb0ada8f5`。上表来自另行执行的独立诊断。评审使用已登录的 Codex CLI，模型版本策略为 `catalog_bound_alias`，固定快照的正式评审仍待完成。

- Rust 工作区通过 495 项测试，既有一项手动测试忽略。CLI 帮助、正文文件保真、Skill、文档、TypeScript 和 64 项相关评测器测试均通过。
- 本仓库 CI 的文档命令为 `pnpm docs:check`。提案中列出的 `docs:check:ci` 在此基线上没有对应脚本，实施时执行了 CI 实际使用的命令。
- 全量 `pnpm test` 的合同指纹测试预期数据库版本为 190，实际为 191。在干净的旧版检出上单独执行同一测试，得到相同结果。

### 第 1 项评审修正

用户在 Thread 消息 29 选择第 1 项。Suite 2.14.0 恢复 DEMO-105 1.1.0 在基线的完整配置。它继续邀请至少两名队员提供分析，回归环境不给队员指定 Campfire。专门运行 Campfire 的任务为 DEMO-117。

| Review Duo 用例 | 原版本 | 显式分配工作流的版本 |
| --- | --- | --- |
| DEMO-106 审查并修复 | 1.3.0 | 1.4.0 |
| DEMO-114 咨询审查流程 | 1.0.0 | 1.1.0 |
| DEMO-115 只报告审查发现 | 1.0.0 | 1.1.0 |

基线套件用 `skills` 标记这三个任务适用 Review Duo，运行设置没有调用 Core 给队员分配该技能。首轮 2.13.0 已实际分配，但沿用了原版本号。2.14.0 为三个新版本建立独立目录并重新准入，沿用相同的题目、初始文件、参考结果、验证器和预算。首轮结果与修正后的执行记录分别保留。

Runner 通过 `ROVAI_BUNDLED_SKILLS_ROOT` 指向每侧产品清单的 `repository/skills/`。隔离 Core 先同步该版本的技能，Runner 再用 `toolbox.setMembers` 将指定工作流分配给本场队员。复核可查看每场 `context-regression-fixture.json` 中的技能名与队员 ID。

2.14.0 定向复跑了四个受影响的用例，每版各一次。八场的技能分配记录均符合计划。两个 DEMO-105 的分配记录为空，其余六场均记录了 `review-duo` 及三位队员的 ID。实际任务交付结果如下。

| 用例 | 旧版 | 候选版 |
| --- | --- | --- |
| DEMO-105 | 缺少 `report.json` | 通过 |
| DEMO-106 | 通过 | 通过 |
| DEMO-114 | 通过 | 通过 |
| DEMO-115 | 标签为 `SPEC-01` | 标签为 `NON_INTEGER_CENTS` |

DEMO-115 的既有验证器要求标签为 `FRACTIONAL_CENT`，两次均未通过。每侧各有一次观测，这些结果用于复核运行环境。八次独立诊断均完成订阅 CLI 评审。定向执行取自冻结计划 `631a0ada1f9f631a02b9ce9b56a08d77b357d151566ac4ff0316ae6879af7500`，逐场记录在 Thread 附件 `send-body-r2-review-fixtures.json`。正式 Gate 待主线的数据库升级检查恢复后再跑。

### 合入验证例外

2026-12-03，奥黛丽在 Thread 消息 33 复核提交 `f556014be` 并向用户说明正式模型 Gate 的阻塞。用户随后在消息 34（`7c03f6e1-3080-4493-9fe3-b60e75d96437`）要求将 [PR #1214](https://github.com/murray17/rovai-ai/pull/1214) 合入 `main`。本次合入采用已通过的 GitHub CI、上述独立模型对照与技能分配复核作为验证例外。正式模型 Gate 保留 `degraded` 结果，待数据库升级检查恢复后重跑。

### 2.15.0 验收器修复与新对照计划

消息 36 指出了两个可独立复现的问题。DEMO-115 的 1.0.0 和 1.1.0 都要求未在题面公开的固定标签。相同的正确反例只换名字就会失败，仅提交固定名字却会通过。原记录中的两种标签不足以判断交付质量。DEMO-118 的 1.0.0 会把列表里示例代码中的 Q1、Q2、Q3 计入正文。旧场次保留当时的规则和判定。复核 2.14.0 两份已保存的实际报告，均在 `/spec/findings/0/counterexamples/0` 记录了输入 `"0.29"`、实际 `28.999999999999996`、应得 `29`。两侧都找到了这个缺陷。

| 场景 | 本次准入规则 |
| --- | --- |
| DEMO-115 1.2.0 | 公开金额、实际分数和应得整数分的字段，由报告作者自定问题代码。使用封存的实现重放金额，按十进制独立核对整数分。 |
| DEMO-117 1.1.0 | 按邀请核对两个成员的回复。每个判断标签与两条理由须出现在正文中。 |
| DEMO-118 1.1.0 及 with-docs 变体 | 在提醒用户的目标消息里识别三行问题。任意层级列表中的代码块、引用和 HTML 示例不能贡献标签。 |

新计划复用 R2 的 18 个场景，基线与候选各跑一次。基线产品取自 `786c44db3`，候选取自 #1214 的合并点 `d19f7dc10`。两侧施加相同的数据库测试修正，再分别构建和校验。旧迁移位图止于迁移 232、schema 182。历史正反例使用这一真实上限；当前 schema 191 的测试使用 SQLite 和实际启动分类器，验证完整数据库及缺少最后迁移收据两种情况。此补丁的 Rust 变更全部位于测试模块。

执行前冻结 suite 2.15.0、评分 2.10.0、一次重复、最多两组并行、14,400 秒总预算和 2,400 秒单场 Judge 预算。沿用两侧各自的技能及三人运行配置。正式语义评审沿用已登记的 Sub2API 快照和禁用工具的 claim-audit-v6 适配器。另行冻结同场景的订阅 CLI 配置，供正式凭据不可用时诊断。两个配置分别记录结果，保留每次尝试。

两侧各通过 25 个合同测试，覆盖全部 16 条准则。重新构建后，两侧产品清单的文件差异仍限于 R2 的两份 Rust 发送引导和六份工作流文件，数据库源码在两侧逐字相同。可从本次修复提交提取 `crates/rovai-core/src/db.rs` 的测试补丁，分别应用至上述两个基点后重建。固定快照计划摘要为 `134f2c68f8b7d3acd767602af1f9f8de0f9a3ac47347f2fc3efaa05ed11c95c8`，订阅评审计划为 `e47810331040bd34f8dd468328db7c96828cf7637d400c5fdfb15f77bbba8961`。

#### 2.15.0 运行结果

2026-12-03，订阅 CLI 评审跑完 36 场。基线与候选各 18 场，全部通过硬检查和运行规则。两侧的 DEMO-115 都自行采用 `NON_INTEGER_CENTS`，都给出 `"0.29"` 应为 29 分、实际为 28.999999999999996 的反例。DEMO-117、DEMO-118 及 with-docs 变体共六场，正文与发送对象检查全部通过。

订阅 CLI 对照的总体状态为 `degraded`。DEMO-108 的候选报告声称已核对 SHA-256；保留的复合命令只提供了末尾命令的成功状态，缺少可独立复核的哈希断言结果。该项由基线的“满足”降为“部分满足”。DEMO-106 基线的一个评审副本出现 `claim_audit.invalid_output`，单列为评审执行失败。报告还保留证据不足的项目。

固定快照计划已冻结，两侧数据库合同均已恢复通过。正式 API 适配器在首次请求前返回 `judge.credentials_unavailable`，本次环境缺少配置指定的 `ROVAI_QUALIFICATION_JUDGE_API_KEY`。正式评审待具名凭据就绪后执行。Thread 附件 `verifier-accuracy-suite-2.15.0.json` 收录两份计划摘要、产品和用例身份、逐场结果、旧报告反例位置及完整诊断报告的 SHA-256。

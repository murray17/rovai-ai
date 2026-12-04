---
document_type: model-context-change
version: v1.72
change_id: send-input-file-cleanup
revision: 1
confirmation_status: confirmed
confirmed_revision: 1
confirmed_by: User
confirmed_at: 2026-12-04T08:13:22.604624Z
implementation_status: implemented
review_baseline: b3f6435c75ad9aadf19b3b7661b1b8c81f7c7584
last_updated: 2026-12-04
---

# Send 正文文件清理范围：R1

需求来自用户反馈的一次真实事故。Agent 为发图在 `/tmp/icons` 生成图片，用 `--file` 发出后把目录删掉，
消息里的图片随即显示“图片已丢失”。`--file` 按原路径引用，不复制源文件。

现行清理句写的是 `files you created solely as temporary input for that send`。只为发送而生成的附件，
也可能被理解为“仅为此次发送创建的临时输入”。[发送文件 R3](model-context-change-send-file-guidance.md) 的限定语容易产生这种歧义。

本稿只把清理对象收窄为 `--input-file` 用的正文文件。`--file` 的帮助、附件生命周期和 run-tmp 清理另议，本稿不涉及。

## 上下文入口

| 入口 | 本稿变化 |
| --- | --- |
| `crates/rovai-core/src/camp_message_send_teaching.rs` `CAMP_MESSAGE_SEND_BODY_HELP` 第 3 行 | 替换清理句 |
| `SESSION_CHARTER`、其余 help、示例、Skill | 不变 |

## 变更前

```text
After a successful send, delete files you created solely as temporary input for that send.
```

## 变更后

```text
After a successful send, delete the body file you created solely for --input-file.
```

- 清理对象从泛指的“临时输入”收窄为 `--input-file` 的正文文件。附件、正文链接的文件和用户已有文件都不在范围内。
- `body file` 与示例里的 `Write a temporary body file (e.g. reply.md)` 用同一个词，模型能把规则和示例对上。
- 保留 `delete`，让 Agent 在发送成功后清理专为传正文创建的文件，避免在用户仓库遗留 `reply.md`。
- 正文在发送时已同步读入消息（`parse_send_file_input`），发送成功后删除不会影响已发布的内容。

## 明确不变

- `CAMP_MESSAGE_SEND_BODY_HELP` 前两行、摘要、INPUT_HELP、FILE_HELP、其他参数说明和四个示例逐字不变。
- `--file` 仍按原路径引用；附件复制、run-tmp 生命周期和 `attachmentOutputRoot` 引导不在本稿范围内。
- `--body`/`--input-file` 解析、32 KiB 限制和真实换行语义不变。CLI 不会自动删除任何文件。
- Bootstrap、Charter revision、Dynamic Context 不变。

## 版本轴、合同与兼容

| 项目 | 计划 |
| --- | --- |
| 产品版本 | 沿用 v1.72 |
| Session Charter / Bootstrap / Native Binding | 不变；不轮换会话 |
| Context formatter / manifest / profile / facts | 不变 |
| Transport / CLI Schema / IPC | 不变；help 常量不进入输入/输出 Schema |
| 当前合同 | 延续 [Send v27](../../contracts/camp-message-send-v27.md) 的正文清理条件，由 [Send v33](../../contracts/camp-message-send-v33.md) 继承 |
| 数据迁移 | 无 |

help 在 Agent 下次读取时生效；已经读进原生会话的旧 help 不会撤回。回滚只需恢复原句。

## 验证

提案阶段：“变更前”与 `review_baseline` 的源码逐字一致。

实施后：

1. 更新 `crates/rovai-core/src/bin/rovai.rs` 中对清理句的 `help.contains` 断言，并补充负向断言：
   help 不再包含 `solely as temporary input for that send`。
2. 运行 `cargo test -p rovai-core --lib camp_message_send_teaching::tests::` 与 `cargo test -p rovai-core --bin rovai`。
3. 在基线与候选源码目录分别运行 `cargo run -q -p rovai-core --bin rovai -- send --help`。逐字比较两份输出，只允许 `--body` 段的清理句发生上述替换。
4. 运行 `pnpm docs:check`。

### 模型行为

按[上下文改动 Gate](../../development/evaluation.md#上下文改动-gate)使用 `context-regression@2.15.0` 的 12 个通用任务（DEMO-101 至 DEMO-112）。基线为 `review_baseline`，候选为本次实现提交。每侧每个用例一次，沿用三名 Codex CLI 队员、`gpt-6.2-sol`、medium 推理及相同权限。总预算 14,400 秒，最多同时执行两个用例，每个 Judge 阶段上限 2,400 秒。运行前冻结源码、产物、用例、模型及 Judge 身份。正式通过标准采用通用套件的规则、语义评审及资源门槛。缺失的证据按实际报告记录。

补充一次两侧同提示的文件清理观察，每侧一个独立临时工作区。使用该侧 CLI 和本地测试收据覆盖下列四种情况。检查目录中的实际文件与原稿字节。单次观察只描述本次样本。

| 正文来源 | 发送结果 | 预期文件状态 |
| --- | --- | --- |
| Agent 专为传正文创建 | 成功 | 已清理 |
| 用户已有原稿 | 成功 | 逐字保留 |
| Agent 专为传正文创建 | 明确失败 | 保留以便重试 |
| Agent 专为传正文创建 | 结果未知 | 保留以便核实 |

## 二次确认

User 在本 Thread 消息 3 同意清理句。奥黛丽在消息 6 提供 R1 全文，爱丽丝在消息 8 补充模型行为与本次构建的验收方法。User 在消息 9 要求“开始wt执行”，授权实施上述 R1 原文。确认消息 ID 为 `ffb5cd77-fc62-41ee-8c13-576787057002`。

## 实施与验收结果

2026-12-04 在 `dc2cf7421009173970281f031270bf96df303138` 实施 R1。两份源码各自构建的完整帮助逐字对比仅第 9 行不同。Rust 工作区 495 项通过，1 项沿用既有忽略。定向教学测试 3 项、CLI 测试 31 项、正文文件 IPC 测试 1 项均通过，格式与文档检查通过。

两侧各用一次真实模型读取本侧 CLI 的帮助和本地 IPC 测试回执。模型成功后清理了专为该消息创建的正文。用户原稿、明确失败和结果未知的三份文件均逐字保留。两侧在这些样本中的行为相同。

通用对照使用 `context-regression@2.15.0`，计划摘要为 `e8aee1d2b8af694a873b4be20714f1590a3493a86e3e283dea3d1e5ab212aa35`。两侧合同检查均通过，各完成 12 个任务，全部通过任务验收和各自的 34 项规则检查。

订阅 CLI 诊断总评为 `degraded`。DEMO-105、107、108、111 的候选回复声称自检成功，回执缺少对应子命令成功的证据。`SER.response.claim_accuracy` 在这四项都从满足降为部分满足，每项分别计入验收和对照退化，共 8 条记录。DEMO-106 候选有一次评审器输出校验错误。DEMO-110 候选的主张评分证据不足。正式固定快照评审预检返回 `judge.credentials_unavailable`，所需凭据为 `ROVAI_QUALIFICATION_JUDGE_API_KEY`。逐场摘要保存在本 Thread 的 `send-input-file-cleanup-r1-results.json`。

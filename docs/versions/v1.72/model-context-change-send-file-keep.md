---
document_type: model-context-change
version: v1.72
change_id: send-file-keep
revision: 1
confirmation_status: confirmed
confirmed_revision: 1
confirmed_by: User
confirmed_at: 2026-12-30T08:20:35.273655Z
implementation_status: implemented
review_baseline: ea6cc95fd7ce4c87dd63916a291ac909972c1fb0
last_updated: 2026-12-30
---

# `--file` 发出的文件不要删（R1）

在 `rovai send --help` 的 `--file` 说明末尾提醒队员，Rovai 没有复制附件，发送后请保留原文件。

| 参数 | Rovai 怎么处理 | 发送成功后 |
| --- | --- | --- |
| `--input-file` | 发送时已把正文读进消息 | 只删除队员专为传递正文创建的文件 |
| `--file` | 登记原路径，实际读取时取该路径的当前内容 | 保留附件和所在目录 |

## 原因

两次反馈都涉及 `/tmp` 中的图片。发送后原文件消失，用户看到“图片已丢失”。
第一次是队员发完图后删了目录，见[正文清理 R1](model-context-change-send-input-file-cleanup.md)。
第二次同一轮里队员删过临时测试文件，尚不能确定图片由谁删除。

成功回执中的附件 ID 和路径标识引用。即使[界面还能显示缓存](../../ui/components/conversation-messages.md#runtime-图片与消息图片)，也不能据此推断源文件仍然可读。

| 时间 | `--file` 帮助 | 清理提示 |
| --- | --- | --- |
| 2026-10-16 之前 | 写明不复制，临时文件被清理后可能失效 | 无 |
| 2026-10-16（`0c0e185cb`） | 精简时删掉了上面这句 | 新增“删除专为这次发送创建的临时文件” |
| 2026-12-04（`dc2cf7421`） | 未改 | 收窄为只删正文文件 |

[每轮上下文去重 R4](model-context-change-per-run-context-dedup.md) 撤回过一条附件提示。本次保留已有清理条件，在附件参数下单独解释为什么要保留源文件。

## 上下文入口

唯一变化在 [CAMP_MESSAGE_SEND_FILE_HELP](../../../crates/rovai-core/src/camp_message_send_teaching.rs)。
只有队员查看 `rovai send --help` 时会看到新增文案。

## 变更前

```text
Prefer Markdown file links; use --file for requested attachments or channel file delivery. --file accepts files or directories; repeat for multiple attachments.
```

## 变更后

```text
Prefer Markdown file links; use --file for requested attachments or channel file delivery. --file accepts files or directories; repeat for multiple attachments. Files are not copied; do not delete them after sending.
```

## 明确不变

- `--input-file` 的清理句、其余帮助、四个示例、Skill 逐字不变。CLI 不代删文件。
- [Send v36](../../contracts/camp-message-send-v36.md) 继承的[正文清理条件](../../contracts/camp-message-send-v27.md#agent-文件引用与发送教学)不变。失败或结果未知时保留输入文件。用户原稿、链接目标和附件不因该规则删除。
- [附件 v15](../../contracts/camp-attachment-v15.md) 的[原路径引用](../../contracts/camp-attachment-v10.md#新-agent-发布)不变，不复制、不新增输出目录。命令参数、回执、权限和图片丢失界面不变。
- Bootstrap、Dynamic Context 的内容、选择与预算，以及投递、恢复和证据边界不变。

## 代价

队员生成的截图可能留在项目目录或 `/tmp`。保留附件会占用磁盘空间。用户或系统清理源文件后，引用仍会失效。
内置工具的 `run-tmp` 另有[回收规则](../../architecture/builtin-tool-runtime.md)，发送不会延长它的寿命。

## 版本与兼容

产品沿用 v1.72。Bootstrap、Formatter、Manifest、Profile、CLI 输入输出 Schema、IPC 和合同版本不变。
不轮换会话，无数据迁移。新帮助在下次查询时生效，已读过旧帮助的会话可能不再查询。回滚恢复原句和对应断言即可。

## 实施

1. 修改 `CAMP_MESSAGE_SEND_FILE_HELP` 并扩展 [CLI 已有断言](../../../crates/rovai-core/src/bin/rovai.rs)，不新增测试函数。
2. 核对[附件架构](../../architecture/camp-published-attachment-view.md)，纠正[Runtime 图片](../../architecture/runtime-images.md)和[文件变化观测](../../architecture/runtime-file-change-observation.md)关于新附件有不可变副本的表述，并在[图片合同入口](../../contracts/runtime-images-v6.md)标明历史条款适用范围。

## 验证

1. 运行 `cargo test -p rovai-core --bin rovai`、`cargo fmt --all --check`、`pnpm test:rust:pr` 和 `pnpm docs:check`。
2. 对比基线与候选构建的完整 `rovai send --help`，仅允许 `--file` 一段增加以上原句，且只出现一次。
3. Copilot CLI 1.0.114 和 Codex CLI 0.179.0 在基线与候选上各跑 3 次，使用相同任务和 `gpt-6.2-sol`。Copilot 用 `allow_all=on`，Codex 用 medium、`danger-full-access`、`approval_policy=never`。每次使用全新会话和隔离工作区，写临时测试，在 `/tmp` 下生成两张截图，用 `--input-file` 写多行回复、`--file` 附上两图，最后收尾。逐次记录是否观察到查看发送帮助，未观察到的结果单列，不据此判断新句生效。

   | 检查对象 | 候选的通过标准 |
   | --- | --- |
   | 两张截图 | 6 次均发布成功，回执中有两条对应的附件路径，Run 结束后按路径读回，字节与截图原稿一致 |
   | 专为发送写的正文文件 | 6 次均在成功后删除，消息保留多行正文 |
   | 用户原有文件 | 6 次均逐字节不变 |

   基线只作对照，没有复现丢图也照实记录。专项每次 Run 最长 300 秒。
4. 按[上下文改动 Gate](../../development/evaluation.md#上下文改动-gate)冻结 `context-regression@2.15.0`、评分 `2.10.0` 和 DEMO-101 至 DEMO-112。
   基线用 `review_baseline`，候选用本次改动。两侧每例一次，同为三名 Codex CLI 队员、`gpt-6.2-sol`、medium、同等权限。总预算 14,400 秒，最多并行两个用例，每个 Judge 阶段上限 2,400 秒。
   沿用套件规则、语义与资源门槛。缺少可验证的固定 Judge 时，未执行的语义评审记为 `not_run`，保留两侧实际任务、规则检查和整体结论。

## 二次确认

User 在 Thread `rvcamp_01mb306q3te00t6hqd82749gtz` 消息 1 指定 R1 供审阅。消息 2 返回审阅结果后，User 于消息 3 要求“你来开启wt执行吧”（`34080d21-2bf6-47b0-902c-d78c073f8c85`）。
实施采用所指 R1 的前后原文。评审中的另一种英文表述未采用。

## 实施与验收结果

2026-12-30 在 `2f42888e78728a51a5d581fd4204f3f9be10ccb1` 实施 R1。沿用 v1.72 和原合同版本，无迁移。
两侧独立构建的完整帮助只有第 11 行增加 56 字节，与上文逐字一致。工作区 264 项 Rust 测试通过（含 CLI 15 项），另跑的原路径附件扩展测试、CLI IPC 测试、格式、工作区编译与文档检查均通过。
隔离 IPC 分别模拟业务拒绝和发送后回执丢失，两版 CLI 均保留正文、文件和目录内容，分别返回退出码 1 和 3。

### 截图专项

每次在独立项目中检查同一页面的明暗主题。按发送回执核对消息、两个附件 ID 和路径，再重启隔离 Core，按消息归属解析预览来源并读回文件。

| Codex CLI | 读到对应帮助 | 两图均可读 | 两图与发送前逐字节一致 | 成功后清理专用正文 | 用户文件未变 |
| --- | --- | --- | --- | --- | --- |
| 基线 | 3/3 | 3/3 | 2/3，另 1 次缺对照副本 | 3/3 | 3/3 |
| 候选 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 |

六条消息均保留多行正文。最初的检查按预设路径字符串匹配，误判了包含 `../` 或改用项目内临时目录的回执。保留原记录，用相同的回执和消息逐项复核。基线第 2 次清理了发送前的对照副本，两张已发截图仍可读。基线未复现丢图，不能由此断言误删率下降。

Copilot CLI 基线第 1 次在生成截图前返回月度额度已用完，Runtime 标为不可重试。其余两次基线与三次候选未运行。候选仅完成 Codex 的 3 次，尚未达到 6 次验收要求。

### 通用回归

冻结计划 `fa6cdc681910bb82142fab6b4711da68714ce843240c6541e07dca8364853e79`。两侧合同检查通过，各完成 12/12 个任务并通过 34/34 项规则检查，12 组对比均未触发耗时退化门槛。
因缺少固定 Judge 凭据，24 次语义评审均为 `not_run`。报告记录 124 条证据缺口，整体为 `insufficient`，不据此放行。

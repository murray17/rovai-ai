---
document_type: model-context-change
version: v1.72
change_id: thread-files-root
revision: 3
confirmation_status: confirmed
confirmed_revision: 3
confirmed_by: User (R5 与模型输入对照 r3 复审后明确要求在 wt 中执行)
confirmed_at: 2026-12-14
implementation_status: implemented
review_baseline: 9c3dc7cd2
last_updated: 2026-12-14
---

# Thread 文件目录去掉实例哈希：模型输入对照 r3

对应 [R5 提案](thread-files-root-proposal.md) 和决定 [D130](decisions.md#v1-72-d130)。只记录模型能看到的变化，目录布局和实现见提案。

下文例子：macOS 日常 App，用户 Home 为 `/Users/<user>`，会话 `rvcamp_01m9…`。

## 变更前

**1. 消息附件路径。** 用户在会话里粘贴长文本，队员领取时，`RUN_INPUT` 中这条消息的 `attachments` 元素为：

```json
{"name": "粘贴文本.txt", "mediaType": "text/plain;charset=utf-8", "path": "/Users/<user>/.rovai/instances/v1-ea1b0333b2d3194639a0b5a284275214dc868bf6ebe8bea219653f7c2cd7a4b3/attachments/rvcamp_01m9…/<uuid>.txt"}
```

渠道入站附件的路径形如 `…/attachments/rvcamp_01m9…/<provider>/<sha256>/<序号>/file-<安全文件名>`，前缀相同。

**2. Claude Code 报错脱敏。** Claude Code 的公开失败详情会把 Thread 文件目录替换成 `<attachment-root>`（[claude.rs:1269](../../../crates/rovai-core/src/claude.rs#L1269)）。这条失败如果触发队员投递失败通知，原发送者 `RUN_INPUT` 中的通知正文含：

```text
Permission denied: <attachment-root>/report.txt
```

**3. Runtime 自带的可写目录列表。** Codex 的 `runtimeWorkspaceRoots`、Claude Code 和 ACP 的 `--add-dir` / `additionalDirectories` 中含 Thread 文件目录。这部分由 Runtime 自己决定是否、如何展示给模型，不属于 Rovai 的上下文合同，列在这里只为完整。

## 变更后

**1. 消息附件路径。** 同一场景下：

```json
{"name": "粘贴文本.txt", "mediaType": "text/plain;charset=utf-8", "path": "/Users/<user>/.rovai/attachments/rvcamp_01m9…/<uuid>.txt"}
```

- 每条路径少了 `instances/v1-<64 位 hex>/`，共 78 字节。
- 显式 userData、Server 和 `rovai-host` 的实例为 `<data_dir>/attachments/…`，同样少了实例哈希段。Windows Desktop 不变，Windows Server 遵循 Server 规则。
- 只影响升级后新写入的文件。旧消息的附件路径来自已存的 Source Ref，保持原值。

在现有字节预算下，若候选输入变短，一次领取可能多装入消息或 Task。例：输入预算 262144 字节，两条消息组成的候选输入从 262180 字节变为 262102 字节，本轮领取从 1 条变为 2 条。

**2. Claude Code 报错。** 不再替换为 `<attachment-root>`，改由现有的通用 Home 规则替换（[runtime_failure.rs:463](../../../crates/rovai-core/src/runtime_failure.rs#L463)）：

```text
Permission denied: <home>/.rovai/attachments/rvcamp_01m9…/report.txt
```

旧目录同理，显示为 `<home>/.rovai/instances/<哈希>/attachments/…`。不在 Home 下且未命中其他通用脱敏规则的 data_dir 以原文出现，与消息附件里的路径一致。项目目录、Runtime 私有目录、可执行文件、Run tmp 和通用 Home、临时目录的脱敏都不变。

**3. Runtime 自带的可写目录列表。** 少了 Thread 文件目录一项，Run tmp 和执行目录保留。

## 明确不变

- Bootstrap、Charter、成员身份、工具说明不变。
- `RUN_INPUT` 元素的字段、顺序和省略规则不变，`attachments` 元素仍是 `name`、`mediaType`、`path`。
- 现行 `RUN_FACTS` 不含该目录，不变。
- manifest ≤ 45 的旧冻结输入重放时，`attachmentOutputRoot` 仍按旧推导渲染，字节不变。
- 领取的选择、排序和字节预算算法不变，路径或失败文本长度可能影响装入条数。
- 队员投递失败通知的资格、模板和截断规则不变（见 [Message Delivery v26](../../contracts/message-delivery-v26.md#失败通知)）。

## 版本轴

AgentRun Formatter、ContextManifest、Context Delivery Profile、Run Facts 的版本都不变。路径是消息数据，报错原文是 Run 的公开失败详情，都不是格式变化。

## 迁移与兼容

- 不加迁移，不改写已存消息和 Source Ref 的路径。
- 已排队或已冻结的输入按存下的内容投递。
- 不重建旧的 Native Session，不补发 Bootstrap。

## 验证

- 新粘贴文本进入 `RUN_INPUT` 时，`attachments[].path` 以新目录开头；升级前的旧消息路径保持原值。
- manifest ≤ 45 的冻结输入重放，与升级前逐字节一致。
- Claude Code 失败详情中，Thread 文件目录不再显示为 `<attachment-root>`，Home 部分显示为 `<home>`；项目目录、Runtime 私有目录、Run tmp 仍被替换。
- 真实 Runtime 验收：ContextManifest 中附件路径与新目录一致，Formatter、ContextManifest、Delivery Profile 的版本号与升级前相同。

## 二次确认

2026-12-14，用户转述了 R5 关于真实路径的补充说明，明确提到「对照文档 r3 也不用动」。紧接着用户要求「那你在wt中执行」。实施按该指令指向的 R5 和配套 r3 记录确认。

## 实施与验收

macOS 隔离原地升级前后，真实 Codex 和 Claude Code 的 manifest 均记录了传入的实际文件路径，Formatter 为 50，投递已接受。两者在默认权限下均返回新旧三份文件末尾的随机码。

对照升级前后的代码，公开会话批次的 [Formatter 和 ContextManifest](../../../crates/rovai-core/src/context_contract.rs#L9) 均为 50，[Context Delivery Profile](../../../crates/rovai-core/src/context_delivery.rs#L157) 为 15，[Run Facts](../../../crates/rovai-core/src/context.rs#L84) 的 schema 版本为 17。四项版本均未变化。

旧版单聊冻结输入重放、manifest 45 原路径、渠道附件投影和报错中的 Home 替换通过 Rust 回归。权限、客户端和平台覆盖范围见 [R5 验收记录](thread-files-root-proposal.md#9-实施与验收)。

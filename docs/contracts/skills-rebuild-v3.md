---
document_type: protocol-contract
contract: skills-rebuild-v3
authority: skills-source-configuration-selection-and-model-index
status: accepted
version: 3
source_version: v1.72
last_updated: 2026-12-07
---

# Skills Rebuild v3

继承 [Skills Rebuild v2](skills-rebuild-v2.md) 的 Skill 来源、配置、显式选择和文件同步规则。

公开 Thread 与 Single Chat 的 `ROVAI_PLATFORM_SKILLS` 位于 Bootstrap 原位置，仍为
`{"root":"<受管根>","skills":[{"name":"…","desc":"…"}]}`。集合包含 `cli-operations`、Memory 可发现时的
`memory-stewardship`，以及接收队员当前长期配置的工具箱项。索引按 `name` 排序，`root` 出现一次。

`managed.sync()` 成功后，固定平台项无法索引会使 Bootstrap 准备失败。无法索引的工具箱项逐项跳过。
同一 Run、Binding 和 generation 复用冻结的 Bootstrap。后续 Run 按准备时的配置组装，并遵循
[各 Runtime 的投递规则](native-session-bootstrap-v6.md)。通用 FirstPayload 的普通续聊沿用原引导，
配置变化随新 Session 首轮或合格补发送达。

显式选用的技能在可用时仅以 `skills[{name,path}]` 附在本次消息上。兼有长期配置与显式选择时，
该技能在 Bootstrap 和消息链接中各出现一次。新动态输入省略 `ROVAI_ADDITIONAL_SKILLS`，
已冻结的旧输入按原字节恢复。[版本与恢复](context-manifest-evidence-v46.md) ·
[前后对照](../versions/v1.72/model-context-change-per-run-context-dedup.md)

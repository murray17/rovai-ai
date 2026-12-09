---
document_type: protocol-contract
contract: context-manifest-evidence-v46
status: accepted
version: 46
source_version: v1.72
last_updated: 2026-12-07
---

# ContextManifest Evidence v46

继承 [ContextManifest Evidence v45](context-manifest-evidence-v45.md) 的消息选择、预算、冻结与
接受边界。新输入使用以下版本配对。

| 输入 | Formatter | Manifest | Run Facts schema | Delivery Profile |
| --- | --- | --- | --- | --- |
| 非 batch，包括首次冻结的旧 `message_delivery` | 47 | 47 | 16 | 16 |
| 公开初始输入与 Steer | 48 | 48 | 17 | 15 |

新 Manifest 按 [Run Facts v12](run-facts-v12.md) 保存事实引用。动态工具箱段和
`context_additional_skills_evidence` 属于旧格式。新 `frozenContext` 省略
`additionalSkillsOmitted`，历史读取按冻结 Manifest 版本解析该字段。
显式 Skill 选择继续随消息冻结，队员长期工具箱由 [Skills Rebuild v3](skills-rebuild-v3.md) 定义。

Migration 242 将 projection schema 191 升至 192，扩展 Manifest、Profile 配对、RunInput 与附件
授权的写入准入。已物化输入重试复用原 Blob、Bootstrap 与回执。旧公开 claim 按领取时冻结的版本首次
物化。同一旧 Run 后续新到的 Steer 独立使用新的 Manifest。已有合法 `frozenContext` 的旧投递按原格式恢复。

版本顺延、旧冻结例外与验收证据见[已确认 R5 与实施记录](../versions/v1.72/model-context-change-per-run-context-dedup.md)。

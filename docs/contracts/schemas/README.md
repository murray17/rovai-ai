---
document_type: schema-index
authority: cross-version-contract-schema-catalog
last_updated: 2026-12-02
---

# Cross-version contract schemas

跨版本合同在本目录保存可执行的 JSON Schema。按名称与版本从 [Schema catalog](schema-catalog.json) 查文件、URI 和原始字节的 SHA-256。校验摘要后，评测材料按载荷的 `schemaId@schemaVersion` 匹配。冻结的 Gather 输入按所属合同选用指定文件。[评测合同](../README.md#评测) · [Gather v1](../gather-v1.md) · [Gather v2](../gather-v2.md)

| 用途 | 对应合同 |
| --- | --- |
| Public Benchmark Report、Collaboration Ledger、Resource Measurement 与配对实验 | [Benchmark Protocol](../benchmark-protocol-v3.md)、[Paired Collaboration Experiment](../paired-collaboration-experiment-v1.md)、[Execution Evaluation](../execution-evaluation-v16.md) |
| Judge 配置、Semantic Judge View Suite、独立 Replica 与 Review | [Semantic Judge Views](../semantic-judge-views-v12.md)、[Tool Interaction Measurement](../tool-interaction-measurement-v2.md) |
| Tool-use Opportunity、Measurement 与盲评材料 | [Tool Interaction Measurement](../tool-interaction-measurement-v2.md) |
| 旧 Gather completion 的冻结输入与恢复 | [历史 Gather Barrier](../../architecture/durable-gather-barrier.md) |

旧版本的报告、Ledger、评测包和已冻结输入保留当时的 schema 身份；不要用同名新版本解释历史字节。属于历史 Version 的 catalog 保留在该版本目录。

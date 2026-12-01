---
document_type: schema-index
authority: cross-version-contract-schema-catalog
last_updated: 2026-12-01
---

# Cross-version contract schemas

跨版本合同在本目录保存可执行的 JSON Schema。[Schema catalog](schema-catalog.json)固定文件、URI、版本与原始字节的 SHA-256。消费方先校验摘要，再按唯一的 `schemaId@schemaVersion` 解析。按名称与版本查文件直接读 catalog，协议范围见[合同索引](../README.md#评测)。

| 用途 | 对应合同 |
| --- | --- |
| Public Benchmark Report、Collaboration Ledger、Resource Measurement 与配对实验 | [Benchmark Protocol](../benchmark-protocol-v3.md)、[Paired Collaboration Experiment](../paired-collaboration-experiment-v1.md)、[Execution Evaluation](../execution-evaluation-v16.md) |
| Judge 配置、Semantic Judge View Suite、独立 Replica 与 Review | [Semantic Judge Views](../semantic-judge-views-v12.md)、[Tool Interaction Measurement](../tool-interaction-measurement-v2.md) |
| Tool-use Opportunity、Measurement 与盲评材料 | [Tool Interaction Measurement](../tool-interaction-measurement-v2.md) |
| 旧 Gather completion 的冻结输入与恢复 | [历史 Gather Barrier](../../architecture/durable-gather-barrier.md) |

旧版本的报告、Ledger、评测包和已冻结输入保留当时的 schema 身份；不要用同名新版本解释历史字节。属于历史 Version 的 catalog 保留在该版本目录。

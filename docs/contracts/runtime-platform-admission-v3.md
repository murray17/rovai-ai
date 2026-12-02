---
document_type: contract
name: Runtime Platform Admission
version: v3
status: accepted
source_version: v1.72
last_updated: 2026-12-01
---

# Runtime Platform Admission v3

本合同定义每个 Runtime 在指定 Host 上的产品准入。v3 取代 [v2](runtime-platform-admission-v2.md)，删除返回字段 `evidenceRevision`。Core 投影状态和原因，维护者在仓库保存每个平台的验收记录。

## 1. Closed types

```ts
interface RuntimePlatformAdmission {
  runtimeKind: AdapterKind
  platform: HostPlatformKey
  status: 'enabled' | 'qualified' | 'preview' | 'not_qualified' | 'unsupported'
  reasonCode: RuntimePlatformAdmissionReasonCode | null
}
```

`platform` 取 `macos-arm64`、`macos-x64`、`windows-x64` 或 `linux-x64`。`runtimeKind` 使用 Core 注册的 Adapter 身份。`reasonCode` 使用固定前缀 `runtime_platform.`，后缀取 `qualification_evidence_missing`、`adapter_not_implemented`、`upstream_unsupported`、`authentication_unqualified`、`session_unqualified`、`builtin_transport_unqualified`、`lifecycle_unqualified` 或 `filesystem_semantics_unqualified`。未知身份、平台或状态不能取得执行许可。

| 状态 | 含义 | reasonCode |
| --- | --- | --- |
| `qualified` | 维护者已完成该 Adapter 在目标机的验收，并在仓库记录覆盖范围 | `null` |
| `enabled` | 维护者明确开放普通使用，完整平台资格仍未确认 | `null` |
| `preview` | 维护者在已批准范围内开放使用，保留资格缺口 | 具体缺口 |
| `not_qualified` | 该平台注册了身份，尚未准入 | 拒绝原因 |
| `unsupported` | 产品或上游不支持该组合 | 拒绝原因 |

## 2. Authority and projection

Rust Adapter Registry 为每个已注册 `AdapterKind × HostPlatformKey` 生成唯一一行。Core Snapshot 对外提供完整矩阵，TypeScript、Renderer、Diagnostics、Migration 与 Dispatch 按此矩阵消费。Host 的操作系统、存储及文件权限另行准入。新 Adapter、新平台或另一发行版的资格均需就其实际范围确认。[兼容性与当前平台矩阵](../runtime-compatibility.md)

## 3. Admission effects

本节取代 [Diagnostics Center v1](diagnostics-center-v1.md#1-diagnosticscheck) 及其后续版本继承的 Runtime 平台行字段与检查范围。诊断仍使用既有的只读报告、修复和导出合同。[Diagnostics Center](diagnostics-center-v2.md)

| 消费入口 | `enabled`、`qualified`、`preview` | `not_qualified`、`unsupported` |
| --- | --- | --- |
| 发现、检查、受管 Installation 创建或迁移 | 运行既有安装、版本、认证、模型与能力检查 | 不探测、不创建或迁移 Installation |
| Onboarding、成员配置 | 可按本机状态选择；普通界面显示版本、可用性和可操作的失败 | 禁选，说明平台未验证或不受支持 |
| Diagnostics | 展示准入行与真实机器事实 | 保留准入行，跳过机器健康检查 |
| AgentRun | 继续普通 preflight，执行全部 Runtime blocker | 分别返回 `runtime_platform_not_qualified`、`runtime_platform_unsupported` |
| Migration 与默认配置 | 依 Adapter schema 和本机准入物化 | 禁止创建默认配置或替换 Runtime |

允许执行的三种状态均按 Adapter schema、Installation 和 Dispatch 规则验证 Runtime、模型与权限。验证失败时返回原始阻断，禁止自动改用其他 Runtime 或生成默认配置。

已有成员引用被拒绝的 Runtime 时，可读取配置、修改姓名等无关字段。按版本提交时必须原样保留 Runtime 子对象；修改其中的模型、权限或参数会返回对应的字段级拒绝。普通界面只展示机器状态与可执行动作。平台准入本身不能证明本机已安装、已登录或已 Ready。[Runtime 启动与验证](runtime-launch-and-verification-v100.md)

## 4. 资格验收

晋升 `qualified` 时，维护者按目标 Runtime、版本和平台核对可执行文件身份、发现、认证、首轮执行、Session 续接、Built-in Tool、审批、取消、终态、进程清理和计划退出，并记录已接受的能力差异。跨平台复用进程基础设施只能证明该层的行为。记录与准入改动一并审阅，由 Git 保存对应版本。[逐平台验收记录](../../qualification/runtime-platform/) · [实测与准入入口](../research/README.md#runtime-实测与准入)

Windows 调试构建可通过 `ROVAI_WINDOWS_RUNTIME_QUALIFICATION_ADAPTER` 临时覆盖指定 Adapter 的 Windows 行，以运行目标机验收。覆盖仅作用于当前调试进程，正式矩阵以 Registry 为准。

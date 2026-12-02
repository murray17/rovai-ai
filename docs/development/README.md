---
document_type: development-index
authority: development-routing
last_updated: 2026-12-02
---

# Rovai AI 开发者指南

本目录按任务提供命令、运行条件和隔离边界。具体脚本见 [package.json](../../package.json)。

## 快速开始

先读[本地开发与 App 隔离流程](local-workflow.md)。在仓库根目录安装锁定依赖并启动开发版：

```bash
pnpm install --frozen-lockfile
pnpm dev
```

`pnpm dev` 构建桌面开发所需产物，并通过受控启动器使用独立的用户数据与 Skill 文件目录。仅构建 Debug sidecar 时用 `pnpm core:build:debug`。日常 App 安装在仓库外；打包验收从独立数据目录启动。Core 的显式绝对路径与独占锁要求见[运行通道](local-workflow.md#四个运行通道)。

## 日常验证

普通 TypeScript / Renderer 使用 `pnpm typecheck` 和 `pnpm test`。Rust 改动先跑所属模块；提交或集成前由一位执行者跑 `pnpm test:rust:pr`。根据改动选择最低验证和专项夹具：

| 改动 | 入口 |
|---|---|
| Rust 测试的增删、合并或分层 | [Rust 测试准入与退役门槛](testing.md#rust-测试准入与退役门槛) |
| Core、数据库、命令事务 | [Core 状态与持久化回归](testing-core.md) |
| Runtime 协议、适配、检查、恢复与真实验收 | [确定性回归](testing-adapters.md)、[专项探针](testing-runtime.md)、[Smoke](testing.md#真实-runtime-smoke) |
| Electron、桌面或浏览器交互 | [按改动选择夹具](testing-renderer.md#按改动选择夹具)、[最小验证矩阵](local-workflow.md#最小验证矩阵) |
| 文档与决定 | `pnpm docs:check`，检查范围见[文档治理](../decisions/README.md#自动治理) |
| 提交、集成、代码 Push | [PR 与手动完整验证](testing.md#pr-快速门禁与手动完整验证)、[主线合入流程](local-workflow.md#代码-push-流程) |

## 执行评测

模型上下文或内置 Skill 的 Gate、每周回归与每日 Trace 使用[执行评测流程](evaluation.md)。

## 按任务阅读

| 任务 | 文档 |
| --- | --- |
| 启动开发 App、运行打包产物或区分日常/开发数据 | [本地开发与 App 隔离流程](local-workflow.md) |
| 配置和验收钉钉 Web Session 渠道 | [本地开发与 App 隔离流程：钉钉 Web Session](local-workflow.md#钉钉-web-session-验收前置)、[DingTalk Channel v14](../contracts/dingtalk-channel-v14.md)、[Channel Storage v3](../contracts/channel-storage-v3.md) |
| 运行独立 Host/Web 或验证平台能力 | [Server 开发预览](server-preview.md) |
| 创建、复用、交接、合入或清理 Git worktree | [Git Worktree 生命周期与清理](worktrees.md) |
| 判断主机、Node、pnpm、Rust、Git 或 Runtime 前置条件 | [开发环境与依赖](environment.md) |
| 新增 Product Runtime、建立真实 Probe 或完成逐平台准入 | [Agent Runtime 接入与准入 Checklist](runtime-integration-checklist.md) |
| 新增、合并或退役 Rust 测试，或选择单元测试、集成测试、Smoke 与版本验收命令 | [测试与 Smoke Test](testing.md) |
| 编写或更新仓库 Skill、触发 `description`、正文分层、references 或界面元数据 | [Skill 编写与 description 路由规范](skill-authoring.md) |
| 修改 Native Session Bootstrap、AgentRun Dynamic Context、模型可见 section/字段/语义或其证据与 formatter 版本 | [核心模型上下文变更治理](model-context-change-governance.md) |
| 构建 Release Core、App、DMG，检查签名 | [macOS 构建与打包](packaging.md) |
| 构建或验收 Windows x64 sidecar、NSIS、签名与升级 | [Windows x64 构建、打包与发布](packaging-windows.md) |
| 使用隔离 `userData` 运行真实 App、截图或桌面验收 | [桌面 UI 验收](ui-acceptance.md) |
| 维护设计规则、页面 brief 或 Agent UI 工作流 | [Coding Agent UI 与设计文档工作流](coding-agent-ui-workflow.md) |
| 处理 Core、Runtime、Git、签名、测试卡住或 Rust `target/` 膨胀 | [常见问题排查](troubleshooting.md) |

## 真源与维护边界

- 命令与打包配置由 [package.json](../../package.json) 声明，Rust workspace 与 profile 由 [Cargo.toml](../../Cargo.toml) 声明。调整 `smoke:*`、`accept:*`、`package:*` 时同步对应验证或打包指南。
- Runtime 产品标识见 [AdapterKind](../../crates/rovai-core/src/agent_profile.rs)，最低版本、协议和开放平台见 [Runtime 兼容表](../runtime-compatibility.md)，指定构建的验收结果见 [Runtime 实测与准入](../research/README.md#runtime-实测与准入)。
- 版本范围与验收结果由[当前版本](../versions/README.md)拥有。开发文档记录可复现的操作和前提。

## 生成目录

每个 worktree 独立拥有 `node_modules/`、`target/`、`resources/bin/`、`out/` 与 `dist/`。这些生成物不提交。活跃构建保留增量缓存；磁盘异常时按[缓存排障流程](troubleshooting.md#target-占用异常增长或磁盘不足)处理。工作合入或放弃后按[worktree 收口规则](worktrees.md#工作收口与安全清理)清理。

Thread、运行、事件与审批保存在当前 Host 的 Core 数据目录。Windows Desktop 将 Core 与 Electron profile 放在[独立子目录](local-workflow.md#四个运行通道)，独立 Server 在[启动摘要](server-preview.md#安装和启动)中显示数据根。诊断导出省略绝对路径，复制数据库前先确认实际来源，按[日常数据诊断规则](local-workflow.md#日常数据诊断边界)处理 WAL。

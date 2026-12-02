---
document_type: development-guide
authority: development-environment
last_updated: 2026-12-01
---

# 开发环境与依赖

## 已声明要求

| 工具或目标 | 从哪里确定要求 |
| --- | --- |
| Node.js、pnpm | 使用 [package.json](../../package.json) 的 `engines.node` 与 `packageManager`，按仓库锁文件安装。 |
| Rust、Cargo | [workspace 声明](../../Cargo.toml)给出 edition 和 `rust-version`；实际编译还须满足锁定依赖及目标平台要求。 |
| 桌面打包 | macOS 版本与架构见 [macOS 打包](packaging.md)和 `package.json#build.mac`；Windows 平台、工具链与实机范围见 [Windows x64 打包](packaging-windows.md)。 |
| 独立 Host 与 Web | 运行要求与支持范围见 [Server 开发预览](server-preview.md)。 |

本机检查使用 `node --version`、`pnpm --version`、`rustc --version` 和 `cargo --version`。操作涉及 Git 时再检查 `git --version`。

## Git 是动态工作区能力

Rovai AI 产品工作区可以是：

- 普通非 Git 目录；
- 尚无 Commit 的空 Git 仓库；
- 有 HEAD 的 Git 仓库；
- 在生命周期中获得或失去 Git 能力的目录。

因此，启动应用、创建普通目录 Thread 或打包 App 不要求用户工作区包含 `.git`，更不要求
至少一个 Commit。Git 只在某项能力或测试明确需要它时成为前置条件，例如创建 Git
fixture、采集 Run Git observation 或验证 Git 相关 UI。

开发 Rovai AI 源码通常仍通过 Git 管理；这与产品工作区是否必须是 Git 仓库是两件事。

## Agent Runtime 是按用途选择的能力

基础安装、TypeScript/Rust 测试、App 启动和非模型 Smoke 不要求所有 Product Runtime 全部存在。
实际启动 AgentRun 或执行真实 Runtime Smoke 时，只需要对应测试所声明的 Runtime
已安装、可发现并完成上游认证。

Core 的 [`AdapterKind::ALL` 与 `override_environment_key`](../../crates/rovai-core/src/agent_profile.rs)分别给出 Runtime 标识和进程级发现覆盖变量。当前平台能否展示、选择或执行由[产品目录与平台准入](../architecture/runtime-catalog-boundaries.md)决定。每个 Smoke 的实际范围见[验证入口](testing.md#真实-runtime-smoke)。

优先在设置和诊断页检查程序、版本、认证与能力。排查 PATH 时才使用对应的覆盖变量；保留本机路径和认证材料于本机。

Kimi Code 直接使用所选安装的官方 `config.toml`。已设置 `KIMI_CODE_HOME` 时由 Kimi 从该原生
Home 读取，未设置时由 Kimi 决定默认目录（2.1.1 为 `~/.kimi-code/config.toml`）。BYOK 的
`providers`、`models` 与 `default_model` 按[官方配置文档](https://moonshotai.github.io/kimi-code/en/configuration/config-files.html)配置。
Rovai 不注入自有 Provider 变量。`~/.config/rovai/kimi-code.env` 可原样保留，该文件和 `ROVAI_KIMI_CONFIG` 均不参与配置读取。真实 key 不得写入仓库、测试 fixture、命令行、截图或诊断。
真实 Kimi 指标验收脚本要求显式 `ROVAI_METRICS_NATIVE_HOME` 指向官方配置来源，复制到测试专用 Home
后运行。`ROVAI_METRICS_SUB2API` 和 Claude 配置都不能充当该脚本的 Kimi 配置来源。

Grok Build 直接使用官方 `$GROK_HOME/config.toml`（未设置时为 `~/.grok/config.toml`）。例如：

```toml
[models]
default = "minimax-m3"

[model.minimax-m3]
model = "MiniMax-M3"
base_url = "https://api.minimaxi.com/v1"
env_key = "MINIMAX_API_KEY"
api_backend = "chat_completions"
```

Rovai 可从 `$GROK_HOME/.env` 读取该 TOML 明确引用的密钥名：

```text
MINIMAX_API_KEY=<secret>
```

Unix `.env` 必须为 `0600` 或更严格；未被 `env_key` / `env_http_headers` 引用的变量不会注入 Grok 子进程。
Grok 官方 CLI 本身接受进程环境变量但不自动加载 `.env`；直接在终端运行时应先 export/source 对应变量，
或使用官方 `api_key` 字段。Core 不生成或修改 `config.toml` / `.env`。

## 安装依赖

日常开发使用锁定依赖：

```bash
pnpm install --frozen-lockfile
```

只有在明确更新依赖并准备审查 `pnpm-lock.yaml` 时使用：

```bash
pnpm install
```

安装后若 Core 或原生依赖异常，继续阅读
[常见问题排查](troubleshooting.md)。

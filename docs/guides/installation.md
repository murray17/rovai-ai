---
document_type: user-guide
authority: installation-guide
last_updated: 2026-12-02
---

# 安装指南

Rovai AI 可以通过桌面安装包使用，也可以从源码启动开发版本。

普通用户建议使用桌面安装包；准备参与开发、调试或验证最新代码时，再选择从源码运行。

## 桌面安装包

前往 [GitHub Releases](https://github.com/murray17/rovai-ai/releases)，下载与你的设备匹配的安装包。

| 平台 | 选择的安装包 | 安装方式 |
|---|---|---|
| macOS · Apple Silicon | 文件名标记为 `arm64` 的 `.dmg` | 打开 DMG，将 Rovai AI 拖入 `Applications` |
| macOS · Intel | 文件名标记为 `x64` 的 `.dmg` | 打开 DMG，将 Rovai AI 拖入 `Applications` |
| Windows · x64 — unsigned | Release 中提供的 Windows x64 `.exe` | 运行当前用户安装程序并按照向导完成安装 |

每个 Release 实际提供哪些平台，以该版本页面中的下载文件为准。
Windows x64 安装包当前未签名，SmartScreen 可能显示“未知发布者”；请只从 Rovai AI 官方 GitHub Release
下载安装包。Windows 安装向导会显示安装目录选择页；默认使用当前用户目录，
也可以改为其他当前用户可写目录。该安装器不会请求管理员权限，因此不要选择需要管理员写入权限的系统目录。

## 第一次启动

桌面包已包含供智能体使用的 `rovai` 命令行工具，无需另行下载。macOS 安装版启动时会在
`~/.local/bin/rovai` 建立指向 App 内工具的链接；已有用户文件或其他安装的同名入口会保留，
冲突写入启动诊断。这个动作只提供 Rovai 自带的命令行入口，不修改 Shell 配置，也不在每轮任务中重复执行。

首次打开 Rovai AI 时，按以下步骤完成设置。

1. 在欢迎页点击 **选择队员**。
2. 选好第一位队员，点击 **下一步**。
3. 在 **选择智能体** 页选一个本机可用的智能体。需要时选择模型，点击 **开始对话**。

设置完成后会打开第一条对话 **初次集结**。修改建议提示，或直接写下你想交给队员的事，然后发送。

如果没有可用的智能体，可以先安装并登录，再回到这里重新扫描，也可以点击 **稍后配置**。

## 准备 Agent Runtime

你不需要安装全部 Runtime，只需要准备实际要使用的一个或几个。

先在 [Runtime 兼容表](../runtime-compatibility.md)确认你的系统、处理器和智能体版本是否可用。

按 Runtime 官方文档在运行 Host 的机器上完成安装及所需认证。打开“设置 → 智能体”，选择“重新检测”。找到目标程序后即可给队员选用；需要排查连接或认证时，单独执行“检查状态”。

### 常见状态

| 状态 | 说明 | 建议操作 |
|---|---|---|
| 可用 | 已找到当前平台可选的程序，可以选择并尝试运行 | 分配给队员，开始第一个任务 |
| 认证未通过 | Runtime 检查报告认证问题 | 检查原生登录或配置的凭据，再检查状态 |
| 未检测到 | 没有找到对应可执行程序 | 安装 Runtime，或在启动设置中指定已有程序 |
| 版本不支持 | 当前版本或必要能力不符合要求 | 查兼容表和错误详情，更新后重试 |
| 需要处理／不可用 | 启动或环境检查失败 | 根据详情修复并重新检查 |
| 暂时无法确认 | 缺少可判断的状态 | 重新检测，或对目标智能体执行“检查状态” |
| Windows 尚未验证／当前平台尚未验证 | 目标平台还未开放此智能体 | 查平台准入表，选择已开放的智能体 |

模型目录和完整能力可能要在显式检查或第一次真实任务前确认。只看到 Runtime 已安装，并不等于所有模型和权限能力都已经准备完成。

## 从源码运行

### 环境要求

按[开发环境与依赖](../development/environment.md#已声明要求)准备 Node.js、pnpm、Rust/Cargo 和用于克隆源码的 Git。实际运行队员任务时还需相应的 Runtime 和认证。启动前先阅读[本地开发与 App 隔离流程](../development/local-workflow.md)。

### 启动开发版本

```bash
git clone https://github.com/murray17/rovai-ai.git
cd rovai-ai

pnpm install --frozen-lockfile
pnpm dev
```

`pnpm dev` 会构建 Debug 版 Rovai Core 和 bundled `rovai` CLI，并使用隔离的数据目录启动桌面应用。

## 常见问题

### Runtime 已安装，但 Rovai 没有找到

在安装 Runtime 的那台机器上确认当前用户能够启动它。打开“设置 → 智能体”，找到对应智能体并重新检测。自定义安装位置可在该智能体的“启动设置 → 程序路径”指定；桌面端可选择文件，Web 端输入 Host 上的绝对路径。保存后使用“检查状态”核对。

<a id="runtime-显示需要登录"></a>

### Runtime 显示认证未通过

在运行 Host 的机器上打开该 Runtime，按其原生流程登录。若该 Runtime 通过环境变量读取 API Key，可以在“启动设置”中保存通用变量，或仅在对应队员的运行配置中填写。Rovai 将这些显式填写的变量保存在 Core 的私有加密存储。[本机启动设置](../architecture/runtime-host-execution.md#本机启动设置)

### Runtime 可用，但还没有模型列表

打开该队员的运行配置，选择目标智能体以加载模型目录。需要时重试目录读取，也可以先跟随智能体默认。实际可用的模型和参数以该智能体返回的信息为准。

### `pnpm dev` 启动失败

依次检查：

```bash
node --version
pnpm install --frozen-lockfile
pnpm typecheck
```

涉及 Rust 构建时，再检查：

```bash
cargo check --workspace --all-targets
```

更多问题见：[常见问题排查](../development/troubleshooting.md)。

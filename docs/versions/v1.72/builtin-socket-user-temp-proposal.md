---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: implemented
revision: 2
last_updated: 2026-12-09
---

# macOS 内置工具 socket 移出 /tmp R2

**macOS 上，Core 优先在系统返回的当前用户私有临时目录中监听 `rovai-builtin-<pid>.sock`。目录须属于当前有效用户，权限为 `0700`，拼接后的地址须为不超过 103 字节的 UTF-8 绝对路径。检查未通过时使用旧 `/tmp` 路径。Core 正常退出时删除 socket 文件。**

- 分支 `rovai/builtin-socket-user-temp`，基线 `main@aaf979ef5`。下文行号以此为准，实施前用 `rg` 重新定位。
- 变更范围是 Core 的 macOS socket 选址和监听前的目录准备。
- 用户已确认：不清理已有的 `/tmp/rovai-builtin-*` 目录。

## 1. 现状与问题

每次启动 Core，macOS 都会在全机共享的 `/tmp` 下新建 `rovai-builtin-<pid>/`（权限 0700），再把 `core.sock` 放进去（[builtin_tool_runtime.rs:787](../../../crates/rovai-core/src/builtin_tool_runtime.rs#L787)）。Core 正常退出时只删除 socket，目录会留下（[local_ipc.rs:161](../../../crates/rovai-core/src/platform/local_ipc.rs#L161)）。Core 被强制结束时，socket 也会留下。

2026-12-09 在一台日常使用的机器上查到 476 个这样的目录。其中 278 个是空目录，197 个留有无人监听的 socket，只有 1 个正在使用。

这个路径是 `1155dc298`（2026-08-06）写死的，提交记录和文档都没有说明原因。代码层面的限制只有一条：macOS 规定 socket 路径不能超过 104 字节。Application Support 下的路径在这台机器上有 123 字节，放不下。

子目录只是为了在全机共享的 `/tmp` 里隔出一块只属于当前用户的地方。macOS 本来就给每个用户分配了一个私有临时目录，放在那里就不需要这层子目录。

## 2. 规则

| 平台 | 现在 | 改后 |
| --- | --- | --- |
| macOS | `/tmp/rovai-builtin-<pid>/core.sock` | `<用户私有临时目录>/rovai-builtin-<pid>.sock`；检查不通过时同左 |
| Windows | `\\.\pipe\rovai-ai-<pid>-<uuid>` | 不变 |
| 其他 Unix | `/tmp/rovai-builtin-<pid>/core.sock` | 不变 |

- **用户私有临时目录**取 `confstr(_CS_DARWIN_USER_TEMP_DIR)` 的返回值。系统目录通常形如 `/var/folders/xx/<标识>/T/`，本机实测为 49 字节。
- **不直接读 `TMPDIR` 环境变量。** 启动环境可以改写它，例如 [accept-runtime-activity-ui.mjs:5553](../../../scripts/accept-runtime-activity-ui.mjs#L5553) 会把它指到验收目录。
- **采用前先检查。** 系统取不到用户临时目录时，`confstr` 会退回 `TMPDIR` 或 `/var/tmp`（[Apple Libc confstr.c](https://github.com/apple-oss-distributions/Libc/blob/main/gen/confstr.c#L212-L234)），这两个都可能是共享目录或很长的路径。因此只在以下三条同时满足时才采用：
  - 目录已存在，且属于 Core 的有效用户。
  - 目录权限为 `0700`。
  - 拼接后的完整地址是 UTF-8 绝对路径，最多 103 字节。

  任何一条不满足，或 `confstr` 本身失败，就沿用现在的 `/tmp/rovai-builtin-<pid>/core.sock`。
- 文件名保留 `rovai-builtin-` 前缀和 pid，以便：
  - 日常、开发、验收几个 Core 同时运行时路径不冲突，规则和现在一样；
  - pid 被复用时，[local_ipc.rs:302](../../../crates/rovai-core/src/platform/local_ipc.rs#L302) 会先删同名旧文件再监听，也和现在一样。

## 3. 实现

[`builtin_tool_endpoint()`](../../../crates/rovai-core/src/builtin_tool_runtime.rs#L787) 在 `OnceLock` 初始化时选择地址。macOS 分支按 `confstr` 返回的长度读取 NUL 结尾的目录，再校验实际传给监听器的地址。

首次隔离验收中，Core 对已经属于当前用户且权限为 `0700` 的系统临时目录重复执行 `chmod` 时收到 `EPERM`，`builtin-tools` 进入 `degraded`。macOS 的[目录准备](../../../crates/rovai-core/src/platform/local_ipc.rs#L327)因此先检查归属与权限，符合要求的现有目录直接用于绑定。选址和目录准备复用同一检查。旧路径新建父目录时，监听器仍设置 `0700`。socket 本身设为 `0600`。

退出时删除 socket 的逻辑（`Drop`，第 161 行）不变。因为没有子目录了，正常退出后不会留下任何东西。

命令行不会自己算这个路径。它从 Core 下发的进程配置和 `connection.json` 拿地址（调用点见 [application.rs:17328](../../../crates/rovai-core/src/application.rs#L17328)、[application.rs:29720](../../../crates/rovai-core/src/application.rs#L29720)），所以命令行和 Runtime 适配层都不用改。

## 4. 对现有用户的影响

- 升级后符合条件的 Core 在当前用户的临时目录中绑定 socket。旧 `/tmp` 目录由系统或用户自行处理。
- 现在每次重启 Core，socket 路径本来就会因为 pid 变化而改变，所以换位置不会给常驻 Runtime 进程带来新的情况。
- 没有数据迁移，也不需要兼容旧版本。

## 5. 不保证的边界

- Core 被强制结束或崩溃时，用户私有临时目录里会留下一个无人监听的 socket 文件。不清扫。它不占空间，不影响下次启动；pid 被复用时会被覆盖。
- 检查不通过时仍会在 `/tmp` 建目录，行为和现在一样。
- 用户如果在 Runtime 自己的配置里按路径放行过旧的 socket 位置，需要自己改成新位置。Rovai 不改用户的 Runtime 配置。

## 6. 验证

**单元测试**：在 `builtin_tool_runtime.rs` 的 `mod tests` 里加一项，`#[cfg(target_os = "macos")]`。

- 合同归属：macOS 上内置工具 socket 位置的选择规则。
- 用独立的临时夹具验证 `0700`、`0755`、`0500`、相对目录及 103／104 字节边界，并核对接受地址的文件名。
- 修复前的选址始终使用 `/tmp/rovai-builtin-<pid>/core.sock`。现有序列化和监听测试使用调用方提供的地址，macOS 选址用例负责覆盖权限和字节边界。
- 最小验证命令为 `cargo test -p rovai-core --lib macos_builtin_socket_path_accepts_only_short_private_directories`。

**真实 Runtime 验收**：按 [local-workflow.md](../../development/local-workflow.md) 启动隔离开发实例，不碰日常 `userData`。

1. **默认权限**：Codex 和 Claude Code 队员各发一条消息，确认它们通过 `rovai send` 成功回复。
2. **受限沙箱**：新建一个 Codex 队员，设成 `sandbox_mode=workspace-write`、`approval_policy=never`。审批设成 never，命令失败时就不会被提权重试。用这个配置分别在基线 `main@aaf979ef5` 和本分支上发同一条消息，对比两次 `rovai send` 的回执：
   - 基线成功：本分支也必须成功；
   - 基线就失败：说明这次改动没有造成回归，记录下来，不在本提案处理。
3. 用 `lsof -U | grep rovai-builtin` 确认 socket 在用户私有临时目录里，且 `/tmp` 下没有新建 `rovai-builtin-<新 pid>`。
4. 正常退出 App，确认 socket 文件已删除，用户私有临时目录里没有留下其他东西。
5. 用 `TMPDIR` 被改写的验收脚本启动一次，确认 socket 路径不受影响。

## 7. 评审记录

R1 → R2，Codex 静态评审了两条：

- **`confstr` 可能返回共享目录**。R2 增加目录检查和旧路径回退，并计划沿用父目录的 `chmod`。实施时实测重复设置权限会收到 `EPERM`，已应用第 3 节的修正。
- **沙箱验收要用受限配置**：Codex 部分采纳，即第 6 节第 2 步。Claude Code 部分没有采纳：Rovai 不开启 Claude Code 的沙箱，默认的 `bypassPermissions` 只是审批档位，不限制 socket。用户自己开沙箱的情况归入第 5 节的边界。

## 8. 文档影响

路径取舍和验收由本页记录，并在 [v1.72 版本概览](README.md)登记。[内置工具运行时架构](../../architecture/builtin-tool-runtime.md)描述 Unix Socket 和 Windows Named Pipe 的传输边界。

## 9. 实施与验证

2026-12-09 在 macOS 26.6 arm64 使用独立 Core 数据、Skill、MCP 配置与工作区进行验收。沙箱对照基线为 `main@aaf979ef5`。

| 检查 | 结果 |
| --- | --- |
| `cargo fmt --all --check`、`pnpm docs:check` | 通过。 |
| `pnpm test:rust:pr` | 496 项通过，1 项手动 Runtime 用例忽略。包括 macOS 选址边界和现有 Unix Socket 生命周期用例。 |
| 独立 `pnpm dev` | `lsof` 确认 Core 在系统临时目录监听。地址为 73 字节，socket 权限为 `0600`。对应 PID 无新建的旧路径目录。App 正常退出后，Core 进程结束，socket 文件已删除。 |
| 覆写 `TMPDIR` | 验收 Core 使用超过 103 字节的临时目录环境值，实际 socket 仍绑定到系统临时目录。正常退出后文件已移除。 |
| 默认权限的 Codex CLI 0.173.0 | `rovai send` 成功，回执中的消息 ID 与线程内已发表消息一致。 |
| 默认权限的 Claude Code 2.1.331 | 使用本机原生登录，关闭测试会话持久化并限制为项目设置。`rovai send` 成功，回执与线程消息一致。 |
| 受限 Codex CLI 0.173.0 | 两边都使用 `workspace-write` 与 `approval_policy=never`。基线和候选版的 `rovai send` 均返回 `builtin_tool.cli_error`，均未发表测试消息。本轮结果记录了相同的公开错误回执。 |

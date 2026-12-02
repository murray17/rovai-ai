---
document_type: development-guide
authority: local-worktree-lifecycle
last_updated: 2026-12-01
---

# Git Worktree 生命周期与清理

一个逻辑工作使用一个 worktree，跨会话与 AgentRun 复用。创建操作遵循仓库的 [worktree Skill](../../skills/worktree/SKILL.md)。Task 或 Issue 可用于交接；没有编号的工作也适用。

## 生命周期规则

| 工作状态 | Worktree 处理 |
| --- | --- |
| `active` | 保留并在后续 AgentRun 复用；不得因暂时空闲另建 `-2`、`-3` 目录 |
| `ready` / review 或 CI 中 | 保留；代码写完但尚未合入不算完成 |
| 已合入目标分支 | 在同一次完成交接中验证并删除 worktree，再安全删除已合入本地分支 |
| 明确放弃且 worktree 干净 | 立即删除 worktree 以释放生成物；未合入分支默认保留，除非另有明确删除决定 |
| 有未提交或未跟踪内容 | 不自动删除；报告文件、分支、体积和下一步，由用户明确决定如何保存或丢弃 |

工作目录不是长期成果或证据。需要在 worktree 删除后继续保留的代码，必须进入可达 Commit，
并按项目流程合入或推送；普通 Patch、聊天摘要和“目录还在”都不能替代这一点。

## 创建与复用

创建前先查已有 worktree 和分支：

```bash
git worktree list --porcelain
git branch --list
```

创建后在任务、Issue 或交接回复中记录：

```text
Work item: <task, issue or title>
Worktree: <absolute path>
Branch: <branch>
Base: <base ref and commit>
Governance: <mainline governance commit | none>
Status: active | ready | merged | abandoned
Validation: <commands and results>
Next: <next concrete step>
```

默认让每个 worktree 自己拥有 `target/`。不要静默创建指向其他 worktree 的 `target` symlink，
也不要把全局 `CARGO_TARGET_DIR` 指向另一个活跃 worktree：这会引入 Cargo 锁竞争、跨分支旧指纹和
清理所有权不清。若开发者显式选择共享缓存，交接中必须记录真实目录，并且不能把“删除 worktree”
误报为已经释放共享缓存。

## 主线治理文档先行

仅当仓库规则或用户要求版本决定、合同或实施计划先合入主线时，在编码前完成：

1. 在干净的主 checkout 确认并按仓库规则同步 `main`；不覆盖其它未提交工作；
2. 从 `origin/main` 创建独立治理分支，只更新本次工作需要的治理文档并运行对应文档门禁；
3. 把治理文档作为独立提交推送到治理分支，并按
   [本地开发提交与主线合入流程](local-workflow.md#代码-push-流程)创建 PR；
4. 等待治理 PR 合入，重新获取 `origin/main`，记录合入后的不可变 SHA，并从它创建或更新编码 worktree；
5. 在交接的 `Governance` 字段记录该 SHA 和治理 PR。

编码 worktree 已创建但尚未编码时，先快进或按仓库规则更新到该治理提交。已有代码提交或未提交改动时，
不得自动 reset、rebase 或强制移动分支；应按仓库规则合入治理提交。无权提交主线或主 checkout 无法安全
使用时停止编码并报告，不把要求主线先行的文档只留在功能分支。

## 活跃期间的磁盘管理

构建产物按 worktree 独立占用磁盘。用 `du -sh "$WORKTREE_PATH"` 并分别检查 `target/`、`target/debug/deps/` 和 `target/debug/incremental/`；APFS 克隆和硬链接会影响目录统计，实际剩余空间以 `df` 为准。活跃工作保留增量缓存，定时任务、开发与测试脚本不得自动执行 `cargo clean`。选择性清理见[缓存排障](troubleshooting.md#target-占用异常增长或磁盘不足)。

## 工作收口与安全清理

### 1. 确认精确目标

从主 checkout 记录绝对路径、分支和登记状态：

```bash
git -C "$PRIMARY_ROOT" worktree list --porcelain
git -C "$WORKTREE_PATH" branch --show-current
git -C "$WORKTREE_PATH" status --short
du -sh "$WORKTREE_PATH"
```

禁止用模糊目录名、glob、`~` 或未解析变量确定删除范围。不要把主 checkout 当作待清理 worktree。

### 2. 确认没有活跃进程

停止从目标 worktree 启动的 Cargo、Rust 测试、`pnpm dev`、Electron、打包和验收进程。若状态不明，
先只读检查进程当前目录；存在占用时先完成或正常停止进程，不边构建边删除。

### 3. 确认内容已安全收口

已合入工作需要同时满足：

```bash
git -C "$PRIMARY_ROOT" fetch origin main
git -C "$WORKTREE_PATH" status --porcelain --untracked-files=all
git -C "$PRIMARY_ROOT" merge-base --is-ancestor "$BRANCH" origin/main
```

要求上述 `status` 命令**输出为空**，且 `merge-base --is-ancestor` 返回 `0`。前者即使输出了未保存的文件也可返回成功。目标为其他分支时，获取并核对实际目标分支。
发现未提交、未跟踪、未合入或未推送内容时停止清理并报告，不能仅凭工作标题或“看起来做完了”
推断内容已保存。

明确放弃的工作仍须先检查 `status --porcelain`。普通自动清理只处理干净 worktree；丢弃未提交
内容或强删未合入分支是独立的破坏性决定，不属于默认完成流程。

### 4. 使用 Git 正常移除

已合入且干净时：

```bash
git -C "$PRIMARY_ROOT" worktree remove "$WORKTREE_PATH"
git -C "$PRIMARY_ROOT" branch -d "$BRANCH"
git -C "$PRIMARY_ROOT" worktree prune
```

明确放弃但仍需保留未合入分支时，只执行 `worktree remove` 和 `worktree prune`。分支本身占用很小，
保留它不会继续保留 `target/` 等工作目录生成物。

日常收口禁止用 `rm -rf`、`git worktree remove --force` 或 `git branch -D` 绕过检查。只有用户在
看到精确路径、分支和未保存内容后，另行明确授权永久丢弃时，才能进入破坏性删除流程。

### 5. 验证并报告

```bash
git -C "$PRIMARY_ROOT" worktree list --porcelain
git -C "$PRIMARY_ROOT" branch --list "$BRANCH"
df -h "$PRIMARY_ROOT"
```

完成消息必须说明：

- 删除的 worktree 绝对路径和分支；
- 删除依据是“已合入”还是“明确放弃”；
- 是否仍保留本地或远端分支；
- 是否丢弃了任何未提交内容；
- 清理后的剩余 worktree 和磁盘空间。

巡检其他 worktree 时逐一核对所属工作、Git 状态、合入情况、进程和体积。归属不明时保留；创建日期、体积及分支落后提交数均不足以认定可以删除。

---
document_type: contract
name: Runtime Launch and Verification
version: v104
status: accepted
source_version: v1.72
last_updated: 2026-12-14
---

# Runtime Launch and Verification v104

继承 [v103](runtime-launch-and-verification-v103.md)，替换此前关于 Thread 附件目录的授权和 Host 兼容规则。

## Runtime 目录

[Thread 文件目录](camp-attachment-v14.md#thread-文件目录)不参与 Run 准入、Runtime 启动检查、兼容摘要或 Host 复用判断。

- Codex 的 `runtimeWorkspaceRoots` 只包含执行目录和本次 Run tmp。Host 兼容摘要升至 schema 4，移除 `attachmentOutputRoot`。
- Claude Code 不再为 Thread 文件目录添加 `--add-dir`。公开失败详情沿用通用 Home、临时目录和其他既有脱敏，取消该目录专属的 `<attachment-root>` 替换。
- ACP 适配器按各自现有协议传递 Run tmp，移除 Thread 文件目录对应的 `--add-dir`、`additionalDirectories` 和兼容摘要字段。原本省略字段或要求空数组的协议仍按原约束处理。
- Pi 保持原生工作区行为。各 Runtime 保留原有执行目录、Run tmp 生命周期、执行记录过滤和成员权限。

模型从消息的附件记录获得路径。实际可读性取决于 Runtime 和系统权限。升级本身不会触发新建 Native Session 或重发 Bootstrap。重放 manifest 版本 ≤ 45 的冻结输入时，`attachmentOutputRoot` 仍按旧实例路径渲染。参见[模型输入对照 r3](../versions/v1.72/model-context-change-thread-files-root.md)。

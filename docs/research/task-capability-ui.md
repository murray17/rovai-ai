---
document_type: design-research
authority: historical-prototype-evidence
observed_revision: 3
review_baseline: fc3bebaea819d1e3c7031ce203be13264c3dd9c6
last_updated: 2026-12-01
---

# 会话 Task 开关的原型验证

在 `fc3bebaea` 的桌面组件和主题上，设计稿用合成会话模拟通用设置、会话、提醒、快捷键四页的关闭与开启状态。开关只在页面内存中保存。复核交互与生产验收时可分别查[确认的 R4 方案](../versions/v1.72/model-context-change-task-capability.md)和[版本实施记录](../versions/v1.72/task-capability-implementation.md)。

| 页面 | 原型中可观察的交互 | 对应的生产问题 |
| --- | --- | --- |
| 通用设置 | 在会话组切换 Task 开关，模拟保存失败可在原行重试，其余部分继续操作 | Core 持久化、响应失败和同 Host 的窗口同步 |
| 会话 | 移除 Task 入口、卡片和浮层，保留消息与执行状态，再开启后恢复样例任务 | 关闭时省略 Task 查询与投影，实际运行和已冻结输入继续 |
| 提醒 | Task 组随开关隐藏，示例中重新开启后原有偏好恢复 | 已保存偏好、旧通知和迟到的读取响应 |
| 快捷键 | 停用 Task 动作与录制，切换后使用原来保留的本机绑定 | 本机迁移、键盘、侧键和 Main 进程的输入分发 |

<a id="6-快捷键页与全部输入路径"></a>
## 快捷键与迁移

方案把执行、队员、单聊、任务的默认组合依次定为 Mod+1 至 Mod+4。一次性升级和以后的用户改绑分别处理。例如，关闭 Task 时把 Mod+4 重新分配给队员，重新开启后由队员继续持有该组合。原型只模拟顺序和内存保存。跨重启配置及原生输入的实施证据见[版本验收](../versions/v1.72/task-capability-implementation.md)。

原型的日夜界面和四页交互均使用示例数据。真实 Codex Run 验证了执行中的开关及普通 CLI，正式 Context Gate 记录为 `insufficient`。[逐阶段验收与未通过条件](../versions/v1.72/task-capability-implementation.md) · [原设计稿与对照说明](https://github.com/murray17/rovai-ai/blob/88cf8516b5e2e57efedb70b0623eaf49942db0ee/docs/research/task-capability-ui.md)

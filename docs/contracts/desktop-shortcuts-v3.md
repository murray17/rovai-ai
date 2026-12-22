---
document_type: protocol-contract
contract: desktop-shortcuts-v3
status: accepted
version: 3
source_version: v1.72
last_updated: 2026-12-22
---

# Desktop Shortcuts v3

继承 [v2](desktop-shortcuts-v2.md)，仅替换 [v1](desktop-shortcuts-v1.md#按键校验) 的发送组合规则。
本机偏好仍使用 `schemaVersion: 2`，保留已保存的 `sendMode`，无需迁移。

公屏、一对一和单聊共用平台主修饰键，macOS 使用 Command，Windows 和 Linux 使用 Ctrl。

| 输入位置 | Enter | 主修饰键 + Enter | Shift + Enter |
| --- | --- | --- | --- |
| 主输入框，`enter` | 发送 | 发送 | 换行 |
| 主输入框，`primary-enter` | 换行 | 发送 | 换行 |
| 选文旁及引用气泡内的批注框，两种偏好 | 保存批注 | 保存批注并提交整条消息 | 换行 |

发送按精确组合匹配。主输入框的其他 Enter 组合仍换行。输入法组词、按键自动重复、Mobile 和使命描述编辑均不触发快捷发送。

批注框沿用当前消息的发送条件和提交入口。不可发送时只保存批注。保存失败保留编辑并阻止发送。
保存期间切换会话、离开批注框或继续编辑时，旧操作不能提交新草稿。具体交互见[选文引用](../ui/components/conversation-composer.md#多段消息选文引用)。

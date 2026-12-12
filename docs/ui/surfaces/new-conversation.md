---
slug: "new-conversation"
primary_target: "apps/desktop/src/renderer/src/PendingThreadControls.tsx"
related_targets:
  - "apps/desktop/src/renderer/src/BusinessApp.tsx"
  - "apps/desktop/src/renderer/src/ThreadWorkspace.tsx"
  - "apps/desktop/src/renderer/src/pending-thread-draft.ts"
  - "apps/desktop/src/renderer/src/one-on-one-thread.css"
---

# 新对话托盘

普通「新对话」由 [BusinessApp](../../../apps/desktop/src/renderer/src/BusinessApp.tsx) [查找本机草稿](../../../apps/desktop/src/renderer/src/pending-thread-draft.ts)，
在输入框上方显示 [PendingThreadControls](../../../apps/desktop/src/renderer/src/PendingThreadControls.tsx)。
[新使命](../components/mission-board.md#新建与编辑)使用独立的 [NewConversationDialog](../../../apps/desktop/src/renderer/src/NewConversationDialog.tsx)。

## 打开与布局

- 按[草稿查找顺序](../../contracts/camp-composer-draft-v25.md#草稿查找)恢复或创建 Pending Thread。先使用内存中的偏好与团队列表，再后台刷新。
  团队和队员入口在成功打开后选用指定名单。切换项目或名单保留输入，首发成功后移除托盘。
- [托盘](../../../apps/desktop/src/renderer/src/one-on-one-thread.css)与输入框左右对齐，最小高度 40px，底部间隔 6px。
  初始只显示项目和参与人按钮，两者都带下拉箭头。参与人和保存范围菜单优先在按钮上方 6px 打开。
- 空会话隐藏标题。无人时隐藏欢迎内容。自选一人时在提问上方显示头像并提示用 @ 邀请。
  多人或团队显示团队名或「大家」，用一行说明默认队长与 @ 指定方式。单人团队沿用团队形式。输入框的读屏名称跟随实际接收者。

## 项目与参与人

1. 项目选择器支持快速对话和目录，沿用目录校验与原生选择器取消行为。切换时同步一次项目绑定供文件引用和附件使用，保持页面可操作。
2. 新建时依次尝试项目默认、通用默认、队员顺序中的首位可用队员。保留默认名单中可用的队员，队长不可用时选第一位可用者。完整团队保留身份，缺员时按可用名单打开。打开草稿不改写默认设置。
3. 手选前切换项目跟随新项目默认。参与人菜单先显示团队，默认只展开前三项，随后列出队员。搜索支持姓名、角色、团队名和拼音。
   高亮并播报首个可选结果。搜索为空或输入法组字时，回车保留原名单。
4. 点姓名选单人，勾选组队时首位为队长，多人显示队长标记。勾选热区为 28px，触屏为 44px。改变团队阵容后转为自选并显示人名。
   手选名单随草稿恢复。提及的加入和移除见 [Member Typeahead](../components/structured-mentions.md#member-typeahead)。
5. 无队员时显示「请选择」，仍可编辑。发送需有效名单，按钮保持「发送」。提交前保存变更的名单，按本条提及、全员或默认队长检查智能体。

## 失败与重试

提示条与托盘同宽，在托盘上方留 6px，多个操作靠右相邻排列。项目错误优先于收件人提示。

- 项目切换失败时停止等待中的发送和附件准备，保留正文与已保存的附件。「重试」只重试项目切换，另提供「选择其他项目」。
- 收件人不可用时说明原因，按问题提供「配置智能体」或「加入对话」。保留输入，修复后由用户发送。

## 设为默认

有效名单与当前默认不同时，在参与人按钮后显示空心星和「设为默认」，关闭选择器后仍可操作。
用户选择「只用于 {项目}」或「所有项目」。快速对话只提供「所有项目」。项目覆盖保存在本机，保存通用默认时清除当前项目覆盖。
项目菜单直达[通用设置](settings-workspace.md#通用)对应行。

保存后原位显示实心星和「已设为 {项目} 的默认」或「已设为默认」，换项目或名单后清除。
绿色提示显示保存范围，五秒内可「撤销」，恢复之前的默认及被清除的项目覆盖，再显示「已恢复原来的默认」。
首次为所有项目保存自选名单时只提示保存成功。

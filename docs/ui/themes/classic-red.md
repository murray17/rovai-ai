---
document_type: ui-theme
authority: renderer-theme
status: accepted
theme_id: classic-red
mode: light
last_updated: 2026-12-01
---

# 朝霞

## Identity and mode

- 显示名称：朝霞 / Dawn Glow
- 稳定 `ThemeId` / `ThemePreference`：`classic-red`
- 明暗模式：`day`；`color-scheme: light`

## Design intent

纯白阅读区、浅灰气泡与轻红侧栏。通过区域底色表达红色主题；樱桃红用于实心主操作与选中控件的 action 色。
普通表面上的操作文字和选中勾使用中性深灰的 `--conversation-action-ink`；实心操作内的文字与图标使用
`--conversation-action-contrast`。导航文字保持中性深灰，Logo 使用既有 Steel 与 Ember 色。

## Surface hierarchy and color responsibilities

侧栏使用轻红底，选中区域使用低饱和灰红，避免大面积鲜红选中块。
会话、输入、执行台与队员浮层保持白色；滚动块使用独立中性灰。
控件、消息、品牌、状态、身份和 Memory 的规则继承 [DESIGN.md](../../../DESIGN.md#colors)。

## Complete semantic token assignments

[完整 Token 对照表](tokens.md)中的 `classic-red` 列包含此配色的全部值与继承项。

## Contrast requirements

共享主题测试验证普通正文、静音文字、状态标签、八种身份文字与消息气泡正文至少 4.5:1；
会话控件及选择器强边界至少 3:1。焦点行为遵循[无障碍基线](../qa/accessibility.md)。

## Prohibited substitutions

不自动反色、不分叉组件，不增加主题专属交互或聚焦装饰。

## Implementation and verification

真源：[共享 Token](../../../packages/ui/src/theme.css)、
[主题解析](../../../apps/desktop/src/shared/appearance.ts)、
[对比度测试](../../../apps/desktop/src/renderer/src/theme-tokens.test.ts)。
按[共享矩阵](../qa/theme-matrix.md)验证全部配色、状态、浮层与平台边界。

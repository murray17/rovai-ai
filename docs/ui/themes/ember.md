---
document_type: ui-theme
authority: renderer-theme
status: accepted
theme_id: ember
mode: dark
last_updated: 2026-10-25
---

# 绯夜

## Identity and mode

- 显示名称：绯夜 / Crimson Night
- 稳定 `ThemeId` / `ThemePreference`：`ember`
- 明暗模式：`night`；`color-scheme: dark`

## Design intent

石墨黑、灰阶与正红主调，配中性深灰气泡；不扩展为棕铜色系。

## Surface hierarchy and color responsibilities

Canvas、rail、conversation、raised/input 通过明度建立深色层级。
红色用于主题强调和实心操作；正文、气泡与过程阅读区保持灰阶。
控件、消息、品牌、状态、身份和 Memory 的规则继承 [DESIGN.md](../../../DESIGN.md#colors)。

## Complete semantic token assignments

[完整 Token 对照表](tokens.md)中的 `ember` 列包含此配色的全部值与继承项。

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

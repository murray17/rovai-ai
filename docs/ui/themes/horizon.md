---
document_type: ui-theme
authority: renderer-theme
status: accepted
theme_id: horizon
mode: light
last_updated: 2026-10-25
---

# 晨雾

## Identity and mode

- 显示名称：晨雾 / Morning Mist
- 稳定 `ThemeId` / `ThemePreference`：`horizon`
- 明暗模式：`day`；`color-scheme: light`

## Design intent

轻暖白阅读区、低饱和浅灰表面与灰绿强调色。暖意限定在会话、侧栏和气泡；执行台、队员浮层与表单保持中性白。

## Surface hierarchy and color responsibilities

会话、侧栏与气泡使用轻暖灰白；正文使用深灰，强调色使用灰绿。
`--execution-surface`、`--inspector-surface`、输入与通用浮层使用中性白；代码与 Evidence 使用近中性灰。
控件、消息、品牌、状态、身份和 Memory 的规则继承 [DESIGN.md](../../../DESIGN.md#colors)。

## Complete semantic token assignments

[完整 Token 对照表](tokens.md)中的 `horizon` 列包含此配色的全部值与继承项。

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

---
document_type: ui-theme
authority: renderer-theme
status: accepted
theme_id: steel-night
mode: dark
last_updated: 2026-12-01
---

# Steel Night

## Identity

- `theme_id`: `steel-night`
- Display name: `Steel Night`
- Runtime mapping: `ThemeId = "night"`, `ResolvedTheme = "night"`

## Mode

Dark. `color-scheme: dark`.

## Design intent

冷石墨表面与低饱和 Steel 品牌色；普通操作使用浅色动作 Token。深色层级独立配色，不自动反色。

## Surface hierarchy

最深 Canvas 承载 rail 和主 surface，raised/input 再上提一级。会话与 Inspector 使用相邻但可辨的
石墨表面及强分隔线。普通内容保持平面，只有真正浮层使用更深阴影。

色彩职责、控件边界与共享交互继承 [DESIGN.md](../../../DESIGN.md)。

## Complete semantic token assignments

[完整 Token 对照表](tokens.md)中的 `night` 列包含此配色的全部值与继承项。

<a id="surfaces-text-and-structure"></a>[Surfaces, text and structure](tokens.md#界面文字和状态) · <a id="settings-controls-and-usage-series"></a>[Settings controls and usage series](tokens.md#设置与表单) · <a id="brand-mention-and-supporting-accents"></a>[Brand, mention and supporting accents](tokens.md#界面文字和状态) · <a id="conversation-controls"></a>[Conversation controls](tokens.md#会话队员与执行) · <a id="semantic-state"></a>[Semantic state](tokens.md#界面文字和状态) · <a id="identity-1"></a>[Identity](tokens.md#使命身份与监控) · <a id="mission-labels"></a>[Mission labels](tokens.md#使命身份与监控) · <a id="agent-artifact-families"></a>[Agent artifact families](tokens.md#文件证据与差异) · <a id="evidence-and-diff"></a>[Evidence and diff](tokens.md#文件证据与差异) · <a id="overlay-and-lightbox"></a>[Overlay and lightbox](tokens.md#浮层和布局) · <a id="dialog-fields"></a>[Dialog fields](tokens.md#设置与表单) · <a id="shared-aliases-and-geometry"></a>[Shared aliases and geometry](tokens.md#浮层和布局).

## Message and evidence rendering

See [message and code roles](README.md#配色与交互边界) and the [message contract](../components/conversation-messages.md#mist-gray-code).

## Contrast requirements

Normal text must meet 4.5:1; control boundaries and non-text state indicators must meet 3:1.
Focus behavior follows the [accessibility baseline](../qa/accessibility.md).
Verify semantic labels and all eight identity tokens on their production Night surfaces.

## Implementation source

The `:root[data-theme="night"]` block in
[`theme.css`](../../../packages/ui/src/theme.css) is the production source. Tokens not
overridden there intentionally inherit shared geometry and aliases from `:root`.

## Visual verification

Run the Renderer theme-token tests and the shared [theme matrix](../qa/theme-matrix.md).

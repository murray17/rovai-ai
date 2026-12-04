---
name: Rovai AI
description: A quiet, evidence-first desktop workspace for human and agent collaboration.
typography:
  body:
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif'
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.6
  mono:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace"
rounded:
  control: "6px"
  surface: "10px"
  dialog: "12px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
---

# Design System: Rovai AI

## Overview

Use compact desktop controls, open reading surfaces, aligned rows and restrained decoration.
All registered palettes share one component tree, interaction model and state matrix.
Use [UI routing](docs/ui/README.md) for component contracts, surface briefs and verification.

### Brand mark

- Preserve the separated four-point star and curved horizon; reuse the production assets.
- The App icon uses its fixed charcoal carrier, Steel horizon and Porcelain star, without a rendezvous point.
- In-app marks reuse the App icon's star and horizon on a transparent background, both in fixed Steel blue (`#7897AE`), without the carrier or rendezvous point. Use the shared [RovaiBrandMark](apps/desktop/src/renderer/src/RovaiBrandMark.tsx) and [asset](apps/desktop/src/renderer/src/assets/rovai-mark.svg); theme thumbnails retain the same artwork and color.
- Brand geometry and colors do not express status, selection, identity or approval.

## Colors

Complete palettes and mode mappings belong to the [theme registry](docs/ui/themes/README.md);
production values live in [theme.css](packages/ui/src/theme.css). Use semantic variables; do not
add component-level theme colors, automatic inversion or theme-specific markup.

| UI role | Token / rule |
|---|---|
| Solid primary action | `--conversation-action`, `--conversation-action-hover`, `--conversation-action-contrast` |
| Action text and selected control marks on a surface | `--conversation-action-ink`; ordinary labels use `--ink` |
| Ordinary functional icons | Inherit control text via `currentColor`: `--ink`, `--muted` or `--faint` for ordinary controls; contrast foreground for solid buttons |
| Checked checkbox, radio, switch and range accent | Current theme action family; never the OS default accent, `--brand`, `--workspace-steel` or `--focus` |
| Navigation and row selection | Quiet selection surfaces and neutral text, no colored left stripe; retain selection independently of hover |
| Brand | `--brand` / `--brand-*`, `--rail-logo`, `--ember`; only for an explicitly assigned brand role |
| Semantic state | Dedicated success, attention, danger and info tokens plus text, icon or shape |
| Identity | Eight stable `--identity-*` tokens; never state or selection |
| Evidence and Diff | Dedicated evidence, code and diff tokens; preserve signs and line numbers |
| Scrollbar | `--scrollbar-thumb`; preserve the documented Memory/Automation override |

- Apply the same control rules inside Portal-mounted menus, dialogs and sheets. Do not depend on a page-local alias reaching a Portal.
- Action colors follow the selected palette; do not describe them as always black, white or neutral.
- Blue/Steel is not the default icon color or background. Semantic icons and documented component feedback keep their assigned tokens.
- Memory content, notices and dialogs use the achromatic `--memory-*` family, including local actions. Its shared navigation keeps the selected App theme.
- Preserve dedicated component tokens for reading surfaces, links, search matches and Runtime configuration; do not replace them with a generic accent.

## Typography

- Use the production system sans-serif stack; add no downloaded font.
- Body text is normally 12.5–13px with 1.6–1.7 line height; secondary copy is at least 10.5px.
  Smaller type is limited to short, contrast-safe metadata.
- Use monospace for commands, paths, timestamps, IDs and evidence.
- Establish hierarchy with size, weight, spacing and alignment before color.
- Follow the [conversation reading](docs/ui/components/conversation-reading.md#阅读列与消息排版) and
  [file preview](docs/ui/components/file-preview.md) contracts for prose/artifact widths and reading preferences.

## Layout

- Desktop: default 270px navigation, 50px top row (38px in Thread), flexible content.
  Navigation sizing, collapse and platform-specific settings layout follow
  [App Shell](docs/ui/components/app-shell-navigation.md#调宽与完全折叠).
- Use the `4 / 8 / 12 / 16 / 20 / 24 / 32px` spacing rhythm and stable alignment axes.
- Keep narrative text aligned; wide artifacts may expand independently. Composer and its route rail share one centered track.
- Avoid page-level horizontal scrolling. Desktop checks cover `1040×700`, `1440×920`, `2560×1440` and 200% zoom.
- Mobile reflows the same data and actions; use the [Mobile contract](docs/ui/host-web-mobile.md) for sheets, navigation and touch controls.

## Elevation & Depth

- Establish depth with canvas, surface, raised surface and dividers.
- Ordinary messages, lists, cards and Inspector content have no shadow.
- Use `--shadow-float` and its aliases only for actual overlays, menus, dialogs and floating approval surfaces.
- Prefer open sections and separators; use a card only for a bounded object, decision or independent state.

## Shapes

- Controls: 5–8px radius; work surfaces: 9–11px; dialogs: 12–13px.
- Pills are for short statuses, filters and identity metadata; circles are for portraits, small status dots and bounded icon controls.
- Use `--line` for separators, `--line-strong` for structure and `--control-line` for interactive boundaries.
  The conversation Composer has a quiet idle edge and a restrained shadow. Use `--line-strong` while
  focused. Its text and position identify the idle input.
- Dialog fields use `--dialog-field-line` / `--dialog-field-line-hover`; higher-contrast modes retain a visible control boundary.

## Components

- **Settings headings.** Describe the purpose of each page in one sentence. Use familiar product terms in the current interface language.

- **Read failures.** Keep the reason and its retry action together on a raised surface with a 1px line and an 8px radius.
  Use a 16px danger icon and a quiet 28px button. Let long reasons wrap.
- **Segmented controls.** Interface language, reading density, scheduled-task filters, Memory scope, Skills reading
  and source views, scheduled-task naming position, reading previews and release-note versions share one style.
  Use a subtle track with 3px padding and 6px corners. Desktop options are 28px high with 12px labels, 4px corners
  and a 1px transparent border. Selection uses a raised surface and a solid `--line` border. Keyboard focus uses
  the hover surface and strengthens the selected border to `--line-strong`. In forced colors, use the system
  `Highlight` border for selection and underline the focused label. On phones, Memory scopes share four equal
  widths and allow labels to wrap. Memory scopes, reading-preview tabs and naming positions have 44px touch targets.
- **Buttons:** primary actions use the action family; secondary and workspace creation entries use quiet tonal surfaces.
  Destructive actions use `--danger-soft` and `--danger`. Mission Worktree cleanup keeps its documented ordinary action treatment.
  Preserve existing pressed behavior; fixed-position controls must not shift their hit area. Disabled labels remain legible.
  Busy buttons keep their label, size and tone. After 150ms, the shared BusyLabel spinner replaces the label in place.
  Do not swap the label for in-progress text.
  Loading spinners use a muted 35% track and a quarter arc at approximately 1.5px, turning linearly once every 900ms.
  Keep each control’s existing size and reduced-motion behavior.
- **Inputs and selection:** use the input surface and visible labels.
  Keep DOM focus, caret, IME and keyboard navigation with the established component focus treatment.
  Give the Composer the border treatment specified above.
  - Desktop and wide Web form select triggers use a 6px radius, 13px regular value text and a 14px muted chevron.
    Single-line triggers, including those with a compact avatar stack, are 36px high. Avatar or icon
    triggers with two lines are 48px high and use 10.5px muted secondary text. Use the owning surface's
    field border token. On Mobile, settings native selects and compact picker triggers are at least
    44px high, and the default Lead trigger is 48px high.
  - Anchor the single-select menus for Runtime models and parameters, the default Lead, and scheduled
    task teammate and project fields below their triggers. Size each menu to at least the trigger width
    within the available viewport. Single-line options are 34px high. Options with an avatar or icon
    and two lines are 48px high. Use regular text for unselected options and `--neutral-selected`,
    weight 500 and a plain check for selected options. Team and roster menus follow their component
    layouts. The operating system renders native select option lists.
  - Display Runtime-provided labels as supplied. Use “Follow the Agent default” for the fixed model menu option.
- **Splitters:** use one 1px boundary; hover/drag changes it to `--resize-line` without thickening or a short grip.
  Preserve wide hit areas, keyboard resizing, reset, cancellation and final-pointer coordinates under zoom.
  Collapsible panes stop at minimum width; dragging another 64px folds immediately during the gesture over 160ms.
  Reverse 24px to reopen within the same gesture; reduced motion skips animation.
  Escape restores the prior layout; pointer interruption, blur and container resize settle the last position.
  Scope changes discard stale gestures; a drag-generated click never resets width.
  Keep each surface's dimensions and persistence in its component contract or brief.
- **Preview expansion:** file, execution and activity use the shared 28px header control and 15px two-corner glyph.
  Expansion hides the conversation flush to navigation; restore with the same control or Escape. Preserve mounted content, drafts and reading positions.
- **Dialogs and Popovers:** one raised surface, 1px boundary, single title, muted regular-weight labels and no colored top stripe.
  Keep common fields visible; optional disclosure preserves drafts and validation. Footers contain actions and necessary status only.
  Preserve modal focus trapping and Esc; use the surface's documented focus return, otherwise suppress automatic trigger refocus.
- **Messages and code:** retain production bubble geometry, spacing and same-color bubble borders.
  Use shared SafeMarkdown and the dedicated conversation code tokens; release notes retain shared defaults.
- **Folders:** every folder uses the shared `FOLDER_PATH` / `FOLDER_OPEN_PATH` geometry in
  [NavigationIcon](apps/desktop/src/renderer/src/NavigationIcon.tsx): closed for a Project or directory label,
  open for an expanded or browsable directory. Outline in `currentColor` at the control's size; attachment and drop cards keep their soft fill.
- **Identity:** preserve portraits and stable identity markers; do not spread identity colors into surrounding surfaces.

Page composition belongs in [surface briefs](docs/ui/README.md#页面局部-brief); complex interactions belong in
[component contracts](docs/ui/components/README.md). Do not duplicate their state machines here.

## Do's and Don'ts

- **Do** cover Loading, Empty, Partial, Error, Disabled, Submitting and Recovery with real read-model facts.
- **Do** preserve drafts, selection, scroll and focus on failures and theme changes.
- **Do** keep labels direct; show explanations only when needed to choose, resolve a problem or understand an unavailable action.
- **Do** use the established terms 队员、记忆、智能体、快速对话.
- **Don't** add decorative gradients, glow, particles, role-colored message bubbles, card walls or global `transition: all`.
- **Don't** expose backend messages, error codes or internal method names in user-facing operation feedback.
- **Don't** invent progress, approvals, capabilities or recovery certainty.
- **Don't** introduce a new UI framework, CSS-in-JS layer, font, icon system, animation library or state manager for an incremental change.

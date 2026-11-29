---
slug: "new-conversation-dialog"
primary_target: "apps/desktop/src/renderer/src/NewConversationDialog.tsx"
related_targets:
  - "apps/desktop/src/renderer/src/PendingThreadControls.tsx"
  - "apps/desktop/src/renderer/src/styles.css"
---

# New Conversation dialog surface brief

## User goal

Start in the current project with the intended teammates and Lead. Confirm or adjust the selection
in the empty conversation before the first send. The first send activates the same Pending Thread.

## Empty conversation

The Composer tray contains the project and participant pickers. The project starts with its saved
default roster, falling back to General. A project change follows that project's defaults until the
user picks a roster. The participant popover lists searchable teams and teammates. Clicking a name
chooses a single teammate. Checkboxes assemble a roster, with its first member as Lead. A saved Team
keeps its own Lead and opens as a group.

“设为默认” appears when the current choice differs from the effective default. A directory project
offers “只用于 {project}” and “所有项目”. Project overrides are local, and saving a General default
clears the override for the current project. The project menu opens the matching row under General.
The tray goes away once the first send is accepted.

The dialog below is the fallback when no teammate can be selected for the empty conversation. Mission
creation retains its separate form and rules.

## Geometry and hierarchy

The fallback uses the existing Radix Dialog. Width is
`min(520px, viewport width - 48px)` and maximum height is `viewport height - 48px`.
Header and footer remain fixed while the body scrolls. Use the raised theme surface, a 1px neutral
boundary and no colored top stripe. Semantic errors keep their own color.

Mobile Web presents the same form as a bottom sheet inside the visible viewport. Workspace,
teammate and Lead pickers use a second Radix sheet with a back button. Teammates use single-column
68px rows and a fixed “完成” action. Closing a picker or pressing Escape preserves the parent
form and restores the originating picker focus without reopening the name keyboard. Desktop
retains its existing geometry and menus. Both presentations share one draft and submission path.
Selected teammate checkboxes and the create action use the current theme action family, including Portal menus.
Follow [DESIGN.md](../../../DESIGN.md#colors); disabled candidates keep their muted treatment.

Header: title “新对话” and an accessibly named close button. Keep the description available to
assistive technology without repeating it visually. Use the paired dialog label and field tokens,
regular-weight labels and 44px picker rows.

Workspace, teammate, Lead and optional-configuration controls share one 16px stroke chevron and one
right-edge inset. Lead uses the established accessible custom radio menu rather than a native select,
so the trigger and every selected-member option can show a portrait while preserving keyboard focus,
arrow-key navigation, `Esc` dismissal and focus return.

## Field order

1. **工作目录 · 可选** — default Quick Chat, a known canonical Project or “选择工作目录…”. Preserve
   native folder-picker cancellation, directory safety validation and asynchronous Git capability. A valid
   ordinary directory is usable before Git detection completes; do not run `git init`. Valid Git metadata
   uses the semantic success foreground and surface, while the in-progress inspection state remains neutral.
   Before removed-Project authority is ready, keep Project choices disabled, do not inspect or submit a cached
   directory, and identify the wait with neutral loading copy; Quick Chat creation remains available.
2. **Team / Custom、队员 / 队长** — source selection follows [Team workspace](../components/team-workspace.md).
   Team shows a read-only snapshot; Custom retains its draft and the teammate/Lead controls below.
   Initialize Custom from the saved custom roster filtered to currently available teammates,
   otherwise all available teammates in Member Order. A candidate is available only when its runtime
   configuration is saved and readiness is `ready`, `light_ready` or `installed_unverified`; all display green “可用”.
   Unconfigured candidates display “未配置智能体”; configured but unavailable candidates display
   “智能体不可用”. Both remain visible, gray and unselectable. All-selection and Lead candidates use
   the same rule. No routine explanatory footer or
   runtime warning appears. When no candidates are available, show the empty state.
   These are shared selection rules; they do not change Core structural preflight or dispatch checks.
   Keep the existing teammate dropdown entry. Its menu uses two columns (four teammates occupy two rows),
   with portraits, role labels and checkboxes. Arrow keys follow the visual columns; Escape returns focus
   to the trigger. The heading spans both columns, and larger rosters scroll.
   “全选 / 取消全选” toggles all available teammates; the last selected teammate can also be removed.
   Empty draft selection does not raise an error or disable “新建”. On submission, show
   “请至少选择一位队员。” beneath the teammate field and focus that field without calling Core.
   Selecting again clears the error and supplies a Lead when the draft has none.
3. **添加对话名称 / 对话名称** — collapsed by default. Expansion focuses the input. Normalize and count
   Unicode scalars up to 80; align the expanded name editor with the form without a child rail and keep the exact
   placeholder `输入名称...`. Empty means “未命名对话” and is not delegated to a Runtime/LLM.
Footer contains “取消 / 新建”. The creation action follows the shared theme action rules. Do not repeat directory, teammate count or Lead in a summary.

## Submission and recovery

Submitting locks controls that could mutate the draft and prevents duplicate creation. Close when
Core accepts the Pending Thread, then focus its Composer. An empty Pending Thread has no message or
Run and stays out of normal navigation.

Failure preserves directory, teammate selection, Lead, name, scroll and focus. Candidate refresh must
not silently drop a teammate, replace Lead or fall back to Quick Chat. Esc/close/cancel in non-submitting
state returns focus to the exact opener. If a selected teammate becomes unavailable during refresh,
retain the draft and block submission until the user explicitly chooses a valid team (for example, “全选”).

Submit the existing `peer` semantics without exposing a collaboration-mode selector.

## Inheritance and hard boundaries

Inherit root [`DESIGN.md`](../../../DESIGN.md), the [theme registry](../themes/README.md) and
[accessibility baseline](../qa/accessibility.md). This brief cannot alter directory
safety, Thread creation transactions, Pending/Active semantics, Member Order or
[client-local public Composer ownership](../../architecture/camp-composer-draft.md).

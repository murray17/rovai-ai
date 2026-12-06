---
slug: "new-conversation-dialog"
primary_target: "apps/desktop/src/renderer/src/PendingThreadControls.tsx"
related_targets:
  - "apps/desktop/src/renderer/src/NewConversationDialog.tsx"
  - "apps/desktop/src/renderer/src/styles.css"
---

# New Conversation surface brief

## User goal

Start in the current project with the intended teammates and Lead. Confirm or adjust the selection
in the empty conversation before the first send. The first send activates the same Pending Thread.

## Empty conversation

The draft has a separate 40px-high card 6px above the Composer. Align the card and project error notice to
both Composer edges. The card contains the project and participant pickers, each with a trailing chevron.
Use the project default, then the General default,
then the first available teammate in Member Order. Keep the available teammates in each saved roster and use
the first remaining teammate if its Lead is unavailable. An intact Team keeps its identity and opens as a group.
A partial Team opens with its available teammates. Opening a draft leaves the saved configuration intact.
Changing the project follows that project's default until the user picks a roster. The popover lists searchable teams
and teammates. Clicking a name chooses a single teammate. Checkboxes assemble a roster with its first member as Lead.

When the selected roster is available and differs from the effective default, the tray shows an outlined star
and “设为默认” directly after the participant button. The action stays available when the picker closes.
The participant picker and the save scope menu each open 6px above their own button where space permits.
Saving requires choosing “只用于 {project}” or “所有项目”. Quick Chat offers only “所有项目”.
After a successful save, a filled star and “已设为 {project} 的默认” or “已设为默认” appear in the same spot.
Changing the roster or project clears this feedback. A new conversation starts with just the project and participant buttons.
The green save Toast names the chosen scope and offers “撤销” for five seconds.
Undo restores the previous default and any project override cleared by the save, then shows “已恢复原来的默认”.
When saving a custom roster for all projects for the first time, the Toast shows the confirmation alone.
Project overrides are local, and saving a General default
clears the override for the current project. The project menu opens the matching row under General.
The tray goes away once the first send is accepted.

## Field order

1. **Project.** Use the existing project popover. Quick Chat remains available. Preserve directory
   selection, project authority checks and native picker cancellation.
2. **Participants.** Teams and teammates share the popover. Place teams first and collapse the list
   after its first three teams. Search teammate names and roles. Keep the drawn check small with a
   28px pointer target and a 44px touch target. Mark the Lead on a multi-person selection.
3. **Save as default.** Offer it for a ready roster that differs from the current default. Keep
   project overrides in the existing project preferences.

With no available teammates, the tray shows “请选择” and the Composer stays editable. Send enables once a valid
roster is selected. New Conversation resumes the latest meaningful draft in the chosen scope with its saved roster.
Team and teammate entries select their own recipients after a successful open. Changing the project or participants preserves the input. Mission creation continues to use its dedicated form.

The blank conversation hides its title. Show the selected portrait above the question and the @ invitation
guidance for a single teammate. A multi-person selection uses the team name or “大家”.

## Inheritance and hard boundaries

Inherit root [`DESIGN.md`](../../../DESIGN.md), the [theme registry](../themes/README.md) and
[accessibility baseline](../qa/accessibility.md). This brief cannot alter directory
safety, Thread creation transactions, Pending/Active semantics, Member Order or
[client-local public Composer ownership](../../architecture/camp-composer-draft.md).

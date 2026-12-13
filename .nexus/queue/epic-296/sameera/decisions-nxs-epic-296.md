## 2026-12-12 — Sub-issue row glyphs built with the tabs
- **Choice:** #298 draws the work-item icon on sub-issue rows, read from the type and labels in the sub-issue list.
- **Why:** #298's criteria ask for a glyph on each row, and #297, which delivers the other glyphs, is built after it.
- **Refuted alternative:** Leave the glyph to #297 and ship rows without one.

## 2026-12-12 — Done count and unlisted sub-issues
- **Choice:** `N of M done` counts closed rows of the list and shows only when the list holds everything GitHub counts; otherwise the panel says `N more not shown`.
- **Why:** An unlisted sub-issue's state is unknown, so a done count over the total could understate.
- **Refuted alternative:** GitHub's `sub_issues_summary.completed`, not yet checked against real GitHub (R1).

## 2026-12-12 — Planning tab count rule without data
- **Choice:** `planningTabCount` holds the count and red rule now and the sheet passes it no totals.
- **Why:** The dependency read belongs to #297 and #300, so the tab shows no number until then.
- **Refuted alternative:** none

## 2026-12-12 — Parent stays when the issue read fails
- **Choice:** With a failed issue read the sheet shows the parent link alone, with no state chip and no tabs; it shows nothing when no parent came back.
- **Why:** G9 says a failed issue read never blanks the parent, while Mechanism 6 says a failed read has no strip and no tabs; without the issue read "Top level" and "not visible" cannot be told apart.
- **Refuted alternative:** Show nothing under the failure message, as Mechanism 6 reads on its own.

## 2026-12-12 — How a parent the lead cannot read is told apart
- **Choice:** "Not visible" when GitHub refuses the parent (FORBIDDEN or NOT_FOUND at the parent), or answers no parent while the issue read carries `parent_issue_url`.
- **Why:** GitHub has answered an unreadable parent with null and no error before, so null alone does not mean top level.
- **Refuted alternative:** none

## 2026-12-12 — What Back shows for an issue never read
- **Choice:** The trail entry takes the title and type from the sheet's issue read; with no successful read, Back shows the link's title and no type glyph.
- **Why:** The generic glyph would claim a type that may differ from the backlog row's (G1).
- **Refuted alternative:** Pass the type through every issue link when it opens the sheet.

## 2026-12-12 — The issue named beside Back is not a link
- **Choice:** Only the Back button moves; the reference beside it is plain text, as in the mockup.
- **Why:** D6 lists the related issues that are links, and Back is not among them.
- **Refuted alternative:** An issue link there, which would add to the trail instead of popping it.

## 2026-12-12 — Unlisted blockers with none open
- **Choice:** When GitHub counts a blocker it does not list and no open one is known, Blocked by reads `N more not shown` instead of `None open`.
- **Why:** G13 forbids reading as unblocked while a counted blocker cannot be listed, although D7 allows `None open` from the totals alone.
- **Refuted alternative:** `None open` whenever GitHub's open count is zero.

## 2026-12-12 — Blockers stay when the issue read fails
- **Choice:** With a failed issue read the sheet shows the Blocked by fact alone, beside the parent; no other fact and no tabs.
- **Why:** G9 says a failed issue read never blanks the parent and dependencies, and the parent is already kept this way.
- **Refuted alternative:** Show the Planning tab on a failed read, against Mechanism 6.

## 2026-12-12 — Sub-issues fact without a full list
- **Choice:** The fact shows the total with `done count not known` when the list is partial or unread.
- **Why:** It must agree with the panel head, which counts done only over a full list.
- **Refuted alternative:** GitHub's `sub_issues_summary.completed`, which could disagree with the head.

## 2026-12-12 — No tree until the dependencies are read
- **Choice:** While the dependencies load or after they fail, the section says so in its summary line and inside the list disclosure, and draws no tree.
- **Why:** A trunk with empty sides would read as having no blockers (G13).
- **Refuted alternative:** The trunk with only the shown issue on it.

## 2026-12-12 — Tree stays when the issue read fails
- **Choice:** With a failed issue read the sheet shows the Dependencies section under the Blocked by fact; the shown node has the link's title and no type or state.
- **Why:** G9 says a failed issue read never blanks the dependencies, and the fact alone drops the blocked issues.
- **Refuted alternative:** The Blocked by fact alone, as #300 left it.

## 2026-12-12 — State word sits beside the node's link
- **Choice:** A node's state word is outside its link, placed at the top right by CSS.
- **Why:** A link to another repository is named by the full reference and title (G12), which would hide a state word inside it from screen readers.
- **Refuted alternative:** The state word inside the link, as in the mockup's button.

## 2026-12-12 — The list repeats blocker names
- **Choice:** `Show as a list` also states what blocks each open blocker.
- **Why:** G22 asks for the same relations as the tree.
- **Refuted alternative:** Direct relations only, as the mockup's list.

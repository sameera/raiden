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

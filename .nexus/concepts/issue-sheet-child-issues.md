---
title: Issue View Sheet Child Issues
aliases: [child issues, sub-issues, child-issues list, open a child issue, first opener]
touches: [grooming-issue-sheet, issue-reference-display, issue-sheet-tabs, issue-sheet-back-trail]
last_updated_by: "#477"
status: active
verification: verified
---

# Issue View Sheet Child Issues

The Issue View sheet lists the shown issue's direct sub-issues in its Sub-issues tab, in GitHub's order. A plain click on a child shows that child in the same sheet, and Ctrl+Click opens the child's GitHub page in a new tab. A lead can walk down an epic's stories without leaving Grooming.

## How It Works

GitHub's answer for the shown issue says how many sub-issues it has. When that count is zero, the sheet makes no second read and shows no list. Otherwise the sheet makes a second, separate read of the direct sub-issues. Grandchildren are not listed. The list's heading counts done children only when the list is complete. A closed child is done. Each row shows the child's type glyph, reference, title and open or closed state. A child in another repository shows a short marked number and its repository name after the title, as issue-reference-display describes.

Each row is the same issue reference Raiden uses everywhere else, so modified clicks, middle click and the context menu behave as on any reference. A plain click replaces the shown issue at the same width and layout and adds the previous issue to the sheet's Back trail. Back returns to it. An open from outside the sheet, or closing it, empties the trail.

The sheet remembers the page element that first opened it. Closing the sheet returns focus to that element.

## Key Invariants

1. An issue with a sub-issue count of zero shows no child-issues list and makes no child read.
2. ~~A failed child read leaves the title, state and body shown and adds a line saying the child issues could not be loaded.~~ A failed child read leaves the title, state, body and tabs shown, and the Sub-issues tab says the child issues could not be loaded and why.
3. A child read that returns after the shown issue changed is discarded.
4. After the shown issue changes, keyboard focus is inside the sheet.
5. An open request from inside the sheet keeps the first opener. An open request from outside the sheet sets a new one.
6. Showing a child leaves the layout, the sheet's width limits and the lead's stored width unchanged.
7. The child read and the issue read are made as the signed-in lead, and neither writes to GitHub.

## Integration Points

- [grooming-issue-sheet](grooming-issue-sheet.md) — the child list sits in this sheet's Sub-issues tab, and a child click replaces the shown issue there.
- [issue-reference-display](issue-reference-display.md) — each child row shows its child's reference by that rule.
- [issue-sheet-tabs](issue-sheet-tabs.md) — the Sub-issues tab holds the list, its count and the reason when the list failed.
- [issue-sheet-back-trail](issue-sheet-back-trail.md) — a child click adds the parent to the trail, and Back returns to it.

## Decision Log

### 2026-12-06 — #239 — Split from grooming-issue-sheet: list and open child issues
A lead who opened an epic in the sheet could not see its stories without leaving Raiden. The children come from a second read after the issue read, skipped when the count is zero, so an issue with no children costs no extra request and never shows a child-list error. The two reads fail on their own, so a failed child read never blanks the body. Rows reuse the shared issue reference, so clicks and the repository name match every other reference. A plain click replaces the shown issue, because a back stack adds state and keyboard design no story asked for. Clicks inside the sheet keep the first opener, because the clicked child link leaves the page when the issue swaps. Refuted alternative: one GraphQL query for the body and the children together. It saves a round trip, but one failure would blank both.

### 2026-12-07 — #248 — A child in another repository shows a short reference
A child in another repository now shows "↗" and its number, with its repository name after the title, by the rule on the new issue-reference-display page. Its link keeps the full reference and title as its screen-reader name. The How It Works sentence on repository names is rewritten for this, because the repository name no longer sits in the reference itself. The new page names this page as a neighbour, so this page names it back. Refuted alternative: none.

### 2026-12-12 — #296 — The child list moves to the Sub-issues tab, and Back returns to the parent
The sheet now has tabs, so the child list leaves the place below the body and a lead reads one kind of information at a time. An epic's stories are now one tab away from the first view. Each row gains the type glyph that backlog rows show. A failed child read now says why, because the lead may be able to fix a permission or network cause. A story now asks for a way back, so the sheet keeps a Back trail, which #239 had left out. Invariant 2 is struck and rewritten for the tab. Refuted alternative: none.

### 2027-01-02 — #477 — The done count belongs to the child list alone
The Planning tab no longer has a Sub-issues fact, so only this list's heading shows the done count. The rule for that count moved here from issue-sheet-relations, and the link to that page is removed. Refuted alternative: none.

---
title: Issue View Sheet Tabs
aliases: [sheet tabs, overview tab, sub-issues tab, planning tab, tab count, type glyph, issue strip, state chip, blocked badge]
touches: [grooming-issue-sheet, issue-sheet-child-issues, issue-sheet-relations, issue-sheet-back-trail, live-backlog-rows, grooming-unlisted-children, issue-history-tab]
last_updated_by: "#427"
status: active
verification: verified
---

# Issue View Sheet Tabs

The Issue View sheet shows an issue's type glyph and title, a strip with its state, its Nexus pipeline labels and its parent, and four tabs: Overview, Sub-issues, Planning and History. Each read behind the sheet can load or fail without blanking the others.

## How It Works

The type glyph is the one backlog rows show. It has no closed variant, so the state chip in the strip carries the closed state, with its reason. Clicking "Blocked" opens Planning. The Nexus pipeline labels follow the chip, in pipeline order: needs-refinement, needs-design, then in-progress. Each one the issue carries shows by name, and no other label shows. The parent follows the labels, as issue-sheet-relations describes. An issue with none of the three labels shows no gap where they would be.

Overview holds the description and the GitHub link. Sub-issues holds the child list and the button that adds all sub-issues to the issue's sprint. Planning holds the facts and the dependency tree. History holds the saved daily updates and has no count.

Left and Right on the tabs move the selection and wrap at both ends. The Sub-issues count is GitHub's sub-issue total. The Planning count is the number of issues that block this one plus the number it blocks.

Three reads fill the sheet when it shows an issue: the issue, its sub-issues, and its parent with its dependencies. A fourth, the issue's history, runs when the lead opens the History tab. When the issue read fails, the sheet shows why, with no state chip and no tabs. It still shows a parent and dependencies that were read.

## Key Invariants

1. The strip of a loaded issue starts with its state chip. It reads "Blocked" while the issue is open with a blocker known to be open. Otherwise it starts with "Open" or "Closed".
2. Exactly one tab panel shows at a time, and focus follows the arrow keys.
3. A tab shows a count only when the count is known, and shows 0 for a known zero.
4. The Planning count is red exactly while at least one blocker is known to be open.
5. A failure of one read never blanks what another read returned.
6. An answer for an issue no longer shown is discarded.
7. The button that adds all sub-issues to the sprint is the sheet's only write.

## Integration Points

- [grooming-issue-sheet](grooming-issue-sheet.md) — the tabs fill this sheet, and the selected tab survives a layout change.
- [issue-sheet-child-issues](issue-sheet-child-issues.md) — the Sub-issues tab holds the child list and says why it failed.
- [issue-sheet-relations](issue-sheet-relations.md) — the strip shows the labels and parent, and the "Blocked" chip and the Planning tab's count come from the dependencies.
- [issue-sheet-back-trail](issue-sheet-back-trail.md) — every move and every Back selects Overview.
- [live-backlog-rows](live-backlog-rows.md) — the sheet shows the same type glyph as the issue's backlog row.
- [grooming-unlisted-children](grooming-unlisted-children.md) — a sprint the add-all button gives a child wins over an earlier parent move, and waits for that child's save in flight.
- [issue-history-tab](issue-history-tab.md) — the History tab holds this list, and its read starts when the tab is first opened.

## Decision Log

### 2026-12-12 — #296 — The sheet is split into three tabs under a state and parent strip
A lead had to open GitHub to learn an issue's type, parent or blockers. Tabs let the lead read one kind of information at a time. The glyph is the backlog's, because it covers seven kinds and the sheet would otherwise disagree with the row the lead clicked. A count of zero shows, because a missing count means the number is not known. The child list leaves the first view, so an epic's stories are one tab away. The reads stay separate, so one failure never blanks the rest. Refuted alternative: hide a count of zero. It is quieter, but a hidden count would mean both none and not known yet.

### 2026-12-19 — #334 — Nexus pipeline labels show in the strip after the state chip
A lead had to open GitHub to learn whether an issue still needed refinement or a design. The three pipeline labels now show in the strip, directly after the state chip and before the parent, so the open or closed state and the pipeline stage read together. Only those three labels show, because the type glyph already shows the issue's type. Refuted alternative: none.

### 2026-12-24 — #373 — Reciprocal link from grooming-unlisted-children
The button that adds all sub-issues to a sprint and a parent move can now save the same unlisted child. The button's save waits for the one in flight, so the lead's later choice stays. The new grooming-unlisted-children page names this page as a neighbour, so this page names it back.

### 2026-12-25 — #364 — History is the fourth tab, with a read of its own
A lead could not see how an issue moved without leaving the sheet, so its saved updates get a tab. #296 chose tabs so that a lead reads one kind of information at a time, and a fourth keeps that reasoning. It takes more room at the sheet's narrowest width. The history is read only when the tab is opened, because most openings of the sheet never look at it. Refuted alternative: read it when the sheet opens, which fetches a whole history for every issue opened.

### 2026-12-27 — #427 — The state chip reads "Blocked" while an open issue has an open blocker
An open issue read "Open" in green even when another open issue blocked it, so a lead saw the blocker only from the red Planning count or by opening that tab. The chip now reads "Blocked" in red, and a click, Enter or Space on it opens the Planning tab. Invariant 1 said the text always starts with "Open" or "Closed". The lead accepted the change to it. The chip uses the same open-blocker count as the red Planning count, so an open blocker the sheet cannot list still counts. While the blockers load, or when they could not be read, the chip reads "Open". A closed issue keeps its closed text whatever blocks it. The other chips still do nothing when clicked. The "Blocked" chip sits inside a button, which gives it keyboard use and leaves the chip's own look unchanged. Refuted alternative: make the chip itself the button.

---
title: Issue View Sheet Tabs
aliases: [sheet tabs, overview tab, sub-issues tab, planning tab, tab count, sheet reads, change of person]
touches: [grooming-issue-sheet, issue-sheet-child-issues, issue-sheet-relations, issue-sheet-back-trail, grooming-unlisted-children, issue-history-tab, issue-comments-tab, issue-comments-kept, issue-sheet-strip]
last_updated_by: "#438"
status: active
verification: verified
---

# Issue View Sheet Tabs

The Issue View sheet shows an issue's type glyph and title, a strip with its state, its Nexus pipeline labels and its parent, and five tabs: Overview, Sub-issues, Planning, History and Comments. Each read behind the sheet can load or fail without blanking the others.

## How It Works

Overview holds the description and the GitHub link. Sub-issues holds the child list and the button that adds all sub-issues to the issue's sprint. Planning holds the facts and the dependency tree. History holds the saved daily updates and has no count. Comments holds the issue's comments. When the tabs do not fit on one line, the row wraps.

Left and Right on the tabs move the selection and wrap at both ends. The Sub-issues count is GitHub's sub-issue total. The Planning count is the number of issues that block this one plus the number it blocks. The Comments count is GitHub's number from the issue read. It changes only when a read or refresh of the comments finishes, to the total that read returned.

Three reads fill the sheet when it shows an issue: the issue, its sub-issues, and its parent with its dependencies. A fourth, the issue's history, runs when the lead opens the History tab. A fifth, the issue's comments, runs when the lead opens the Comments tab and no comments are kept for that issue. When the signed-in person changes, the sheet drops the issue's type, description, state, pipeline labels, author, assignees, comment count, sub-issues, parent, dependencies, history and comments, keeps the selected tab and reads the issue again. When the issue read fails, the sheet shows why, with no state chip and no tabs. It still shows a parent and dependencies that were read.

## Key Invariants

1. Moved to issue-sheet-strip.
2. Exactly one tab panel shows at a time, and focus follows the arrow keys.
3. A tab shows a count only when the count is known, and shows 0 for a known zero.
4. The Planning count is red exactly while at least one blocker is known to be open.
5. A failure of one read never blanks what another read returned.
6. An answer for an issue no longer shown is discarded.
7. The button that adds all sub-issues to the sprint is the sheet's only write.

## Integration Points

- [grooming-issue-sheet](grooming-issue-sheet.md) — the tabs fill this sheet, and the selected tab survives a layout change.
- [issue-sheet-child-issues](issue-sheet-child-issues.md) — the Sub-issues tab holds the child list and says why it failed.
- [issue-sheet-relations](issue-sheet-relations.md) — the Planning tab shows the facts, and its count comes from the dependencies.
- [issue-sheet-back-trail](issue-sheet-back-trail.md) — every move and every Back selects Overview.
- [grooming-unlisted-children](grooming-unlisted-children.md) — a sprint the add-all button gives a child wins over an earlier parent move, and waits for that child's save in flight.
- [issue-history-tab](issue-history-tab.md) — the History tab holds this list, and its read starts when the tab is first opened.
- [issue-comments-tab](issue-comments-tab.md) — the Comments tab holds this list, and its read starts when the tab is opened.
- [issue-comments-kept](issue-comments-kept.md) — kept comments show after the issue read, and an answer for a different person starts the issue again.
- [issue-sheet-strip](issue-sheet-strip.md) — the strip sits above the tabs, and its "Blocked" chip opens the Planning tab.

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

### 2027-01-01 — #438 — Comments is the fifth tab, and a change of person starts the issue again
Comments comes last, so the other tabs keep their places. The row wraps, so every name and count stays visible at the narrowest width, and the content loses some height. Refuted alternative: put Comments beside Overview, next to the description. It moves three tabs that leads already know.

- **The count waits for a finished read:** during a refresh, the count keeps describing the list on screen. Refuted alternative: count the comments listed. It always matches the list, but the number must show before the tab is opened.
- **A change of person:** the sheet did not read its issue again, so the new person kept the earlier person's description. The sheet now reads it again exactly once. The title and the Back trail stay. The reads are held above the sheet, because a page that reloads its layout on the change would otherwise read the issue more than once. Refuted alternative: keep the reads in the sheet and save the last answer for the rebuilt sheet.
- **Split:** these changes put the page over its word cap. The type glyph, the state chip, the pipeline labels and invariant 1 moved to issue-sheet-strip, with the live-backlog-rows link. Nothing was dropped.

---
title: Grooming Issue View Sheet
aliases: [issue view, issue sheet, issue view sheet, fourth column, read an issue]
touches: [grooming-side-sheet, grooming-sprint-bands, issue-sheet-child-issues, issue-reference-display, issue-sheet-tabs, issue-sheet-back-trail, all-projects-view, issue-sheet-width, active-sprint-page, all-projects-active-sprint]
last_updated_by: "#458"
status: active
verification: verified
---

# Grooming Issue View Sheet

On Grooming and on the Active Sprint page, a plain click on an issue opens the Issue View sheet, which shows the issue without leaving Raiden. On Grooming, on a wide window the sheet is a fourth column beside the Unplanned side sheet, and otherwise it covers the side sheet; on the Active Sprint page the sheet always opens over the page at the right edge, and shows no control that changes a sprint.

## How It Works

The sheet is a fourth column when the bands would still keep at least 800 pixels after the Unplanned side sheet, its divider and a sheet at its 520-pixel default. With the side sheet at its default width, that point is about 1656 pixels. As a column, the sheet takes width from the bands, and closing it gives the width back. Below that point the sheet covers the Unplanned side sheet. Below 760 pixels it covers the window. The same open sheet changes layout when the window crosses the point.

## Key Invariants

1. ~~The sheet is a column exactly when the Grooming width, minus the side sheet's shown width, its divider and 520 pixels, is at least 800 pixels.~~ On Grooming, the sheet is a column exactly when the Grooming width, minus the side sheet's shown width, its divider and 520 pixels, is at least 800 pixels. On the Active Sprint page it is never a column. The lead's width never decides the layout.
2. As a column, the sheet covers no part of the side sheet, the bands or the backlog.
3. Closing the column returns its width to the bands.
4. ~~Crossing the layout point keeps the sheet open with the same issue, body and scroll.~~ Crossing the layout point keeps the sheet open with the same issue, body, selected tab, Back trail and scroll.
5. Moved to issue-sheet-width.
6. Moved to issue-sheet-width.
7. Moved to issue-sheet-width.

## Integration Points

- [grooming-side-sheet](grooming-side-sheet.md) — the sheet sits right of the side sheet as a column, covers it as an overlay, and its layout point moves with the side sheet's width.
- [grooming-sprint-bands](grooming-sprint-bands.md) — as a column the sheet takes width from the bands, which always keep at least 800 pixels.
- [issue-sheet-child-issues](issue-sheet-child-issues.md) — the sheet shows the child-issues list in its Sub-issues tab, and a child click replaces the shown issue in this sheet.
- [issue-reference-display](issue-reference-display.md) — the sheet header shows its reference by that rule, and its link's screen-reader name keeps the full reference.
- [issue-sheet-tabs](issue-sheet-tabs.md) — the sheet's contents sit in five tabs, and a layout change keeps the selected tab and the history and comments already read.
- [issue-sheet-back-trail](issue-sheet-back-trail.md) — the open sheet holds the Back trail, so a layout change keeps it.
- [all-projects-view](all-projects-view.md) — an All Projects row opens the sheet in its origin's scope with that origin's sprint data, kept for issues reached inside and on Back.
- [issue-sheet-width](issue-sheet-width.md) — the lead resizes this sheet, and the width never decides its layout.
- [active-sprint-page](active-sprint-page.md) — that page opens the sheet over its list, read-only for sprints.
- [all-projects-active-sprint](all-projects-active-sprint.md) — an issue opens the sheet with its section's repository and sprint, kept for related issues and on Back.

## Decision Log

### 2026-12-06 — #229 — Issue View sheet becomes a fourth column and is resizable
On a wide window the sheet covered the Unplanned side sheet even though the window had room for both. The layout point comes from the room the bands keep, not one window width, because the side sheet can be resized and a fixed 2200-pixel point would squeeze the bands when the side sheet is wide. The point uses the default sheet width, so a drag across it cannot flip the layout under the pointer. The column is a real place in the Grooming layout, so the bands give width back by themselves when it closes. The Grooming page holds the sheet in both layouts, so a layout change keeps its issue, body and scroll. One stored width serves both layouts and sits beside the backlog and side sheet widths, so it survives reloads in both hosts. The handle reuses the backlog divider's keys. In column layout the handle sits inside the sheet so it does not cover the side sheet. Refuted alternative: a fixed panel over the page with a matching margin on the bands. It changes less code, but two widths must stay equal and can drift.

### 2026-12-06 — #236 — The bands keep 800 pixels beside the Issue View column
The lead lowered the room the bands keep beside the Issue View column from 1200 to 800 pixels. This replaces the 1200-pixel choice that #229 made. With the side sheet at its default width, the sheet now becomes a column from about 1656 pixels, not about 2056. The same 800 pixels caps the column's width, so a column never leaves the bands less than 800 pixels. 800 is above the 760 pixels below which the bands stack, so opening the column never stacks the bands. Invariants 1 and 5 now say 800 pixels where they said 1200. Refuted alternative: keep 1200 pixels of band room, as #229 chose. The bands stay wider, but the sheet becomes a column only from about 2056 pixels.

### 2026-12-06 — #239 — Child issues split to their own page
The sheet now lists an issue's child issues and opens a child in place. That behaviour lives on the issue-sheet-child-issues page, not here, because this page was at its word cap and the seam is clean. This page keeps the sheet's layout, width and handle. The new page holds the child read, the child list, opening a child and the first-opener focus rule. Tasks about layout load this page alone, and tasks about child issues load the new page. No statement on this page changed.

### 2026-12-07 — #248 — Reciprocal link from issue-reference-display
The new issue-reference-display page names this page as a neighbour, so this page names it back.

### 2026-12-12 — #296 — A layout change also keeps the selected tab and the Back trail
The sheet now has tabs and a Back trail. Both are held where the open sheet is held, because a layout change rebuilds the sheet's contents. Invariant 4 is struck and rewritten to name them. The tabs and the trail have their own pages, so this page keeps the sheet's layout, width and handle. The bullet on the child list now names the Sub-issues tab. The bullet on the header reference now matches the header as it shows today. Refuted alternative: keep the tab and the trail inside the sheet's own view. It is simpler, but a layout change would lose both.

### 2026-12-19 — #337 — Reciprocal link from all-projects-view
The all-projects-view page names this page as a neighbour, so this page names it back.

### 2026-12-25 — #363 — The sheet opens over the Active Sprint page, and width moves out
The sheet already works on any page that can read GitHub, and the new page changes no sprint. This departs from the earlier aim of not covering content when there is room, which still holds on Grooming. Width, its handle and the shell link moved to issue-sheet-width, because this page passed its word cap. Refuted alternative: a column there too, but the column rule is built from Grooming's bands and side sheet.

### 2026-12-25 — #364 — A layout change also keeps the history already read
The sheet has a fourth tab, History, whose answer is read once for the shown issue. The answer is held where the open sheet is held, like the selected tab, because a layout change rebuilds the sheet's contents. Refuted alternative: none.

### 2027-01-01 — #438 — A layout change also keeps the comments already read
The sheet has a fifth tab, Comments. Its comments are held above the sheet, like the history, because a layout change rebuilds the sheet's contents. A change between column and overlay neither stops a read under way nor sends a new request. Refuted alternative: none.

### 2027-01-02 — #458 — Reciprocal link from all-projects-active-sprint
The new all-projects-active-sprint page names this page as a neighbour, so this page names it back.

---
title: Grooming Side Sheet
aliases: [side sheet, unplanned issues, unplanned, no-sprint band, drawer, insertion marker, edge scroll, drop at a chosen point]
touches: [grooming-sprint-bands, live-backlog-rows, grooming-sprint-assignments, grooming-backlog-view, grooming-sprint-moves, grooming-parent-drops, grooming-band-order, grooming-issue-sheet, grooming-issue-lookup]
last_updated_by: "#373"
status: active
verification: verified
---

# Grooming Side Sheet

Grooming lists the issues with no sprint in a side sheet beside the bands, not in a band. The side sheet scrolls on its own and stays in view, so a lead can drag an unplanned issue into a sprint band without scrolling to the end of the backlog.

## How It Works

The side sheet uses the band rows and the text filter, in the order the old no-sprint band used. It says when there are no unplanned issues, and when no unplanned issue matches the filter.

From 760 pixels of window width up, the side sheet is a fixed-width panel on the right, as tall as the Grooming tab. It sticks below the host's header and has its own scroll. Below 760 pixels it is a drawer fixed along the bottom of the window, 40% of the window's height, and the bands take the full width above it. The bands then end with space as tall as the drawer, and a focused row is scrolled above the drawer.

While an editor drags a side-sheet row over a band, a line marks the gap between shown rows nearest the pointer. Over the card, or over a band with no shown rows, the line sits at the top. The line shows the target band only. The drop lands where any drop lands, as grooming-parent-drops describes.

During a drag, the page scrolls near the edges as grooming-sprint-moves describes, with the bottom edge above the drawer.

## Key Invariants

1. Every issue with no sprint, also one whose sprint Raiden does not know, shows in the side sheet and in no band.
2. The side sheet shows no sprint goal.
3. ~~Only a drag that starts in the side sheet shows the line and drops at a chosen point. A drag from a band lands at the top of the target band.~~ Only a drag that starts in the side sheet shows the line. A drop from the side sheet lands where a drop from a band lands.
4. A dropped row's place inside the band resets on reload. Its sprint stays.
5. Scrolling inside the side sheet never moves the bands. Scrolling the bands leaves the side sheet in view with its scroll position unchanged.
6. When the window crosses 760 pixels, the side sheet keeps its rows, its filter result and the lead's order.

## Integration Points

- [grooming-sprint-bands](grooming-sprint-bands.md) — the side sheet sits beside the band area and holds the issues the bands no longer show.
- [live-backlog-rows](live-backlog-rows.md) — the side sheet lists the same rows as a band, with the same crumbs, links, flag and Alt+Up and Alt+Down moves.
- [grooming-sprint-assignments](grooming-sprint-assignments.md) — a drop from the side sheet saves the sprint through the existing move save, and a drop on it saves the no-sprint mark.
- [grooming-backlog-view](grooming-backlog-view.md) — the divider's default, fitted width and limits follow the band area's width beside the side sheet.
- [grooming-sprint-moves](grooming-sprint-moves.md) — a drag from the side sheet is a sprint move, and edge scroll stops above the drawer.
- [grooming-parent-drops](grooming-parent-drops.md) — a side-sheet drop lands at the band's top or under its ancestor, and a parent takes the children that were in step with it.
- [grooming-band-order](grooming-band-order.md) — the side sheet starts from its saved row order.
- [grooming-issue-sheet](grooming-issue-sheet.md) — the Issue View sheet sits right of the side sheet as a column or covers it as an overlay, and its layout point moves with the side sheet's width.
- [grooming-issue-lookup](grooming-issue-lookup.md) — a found issue with no sprint or an unknown sprint shows first in the side sheet, as a read-only row.

## Decision Log

### 2026-11-28 — #136 — Unplanned issues move to a side sheet that stays in view
A lead planning an issue with no sprint had to scroll to the last band, pick the issue up and drag it back to its sprint, so the source and the target were never on screen together. The side sheet reuses the band rows, so its rows cannot drift from band rows. From 760 pixels up it is a sticky panel. Below 760 pixels a fixed-width panel would leave the bands almost no width, so it is a drawer along the bottom. The drawer switches at the same 760-pixel window width as the sidebar, so collapsing the sidebar never flips the layout. The page scroll stays the bands' scroll, so keyboard paging and focus-follow stay unchanged. Raiden scrolls the page during a drag because the browser's own drag scroll sits under GitHub's header and under the drawer. The hold stops a drag from the drawer up into a band from jerking the page. Only a sheet drag drops at a chosen point, because the epic keeps band-to-band drops unchanged. The line anchors on a shown row, so rows the filter hides keep their places. Edge scroll and the drop rules sit on grooming-sprint-moves, which this epic split from grooming-sprint-assignments. A check on github.com and in the web view found both layouts in place, so no second mount in the page body was built. Refuted alternative: stack the side sheet above the bands on narrow windows. It needs no sticky or fixed positioning, but it scrolls away as soon as the lead scrolls down.

### 2026-11-29 — #143 — A side-sheet drop no longer picks its place
Invariant 3 is struck and rewritten, because epic #143 allows only two placements for any drop: the band's top, or directly under the nearest ancestor that shows in the band. The line still shows which band takes the drop. A parent dropped on the side sheet takes its subtree, as on a band. The new grooming-parent-drops page names this page as a neighbour, so this page names it back. Refuted alternative: keep the marked point when no ancestor shows in the band. It lost because it gives a side-sheet drop a third placement rule.

### 2026-12-06 — #229 — Reciprocal link from grooming-issue-sheet
The new grooming-issue-sheet page names this page as a neighbour, so this page names it back.

### 2026-12-19 — #312 — Reciprocal link from grooming-issue-lookup
The new grooming-issue-lookup page names this page as a neighbour, so this page names it back.

### 2026-12-24 — #373 — A side-sheet drop follows the in-step rule
A drop from or on the side sheet is a move to another band, so a parent takes only the children that were in step with it, as grooming-parent-drops records. One rule for every kind of move means the result does not depend on how the lead made it. Refuted alternative: none for this page.

---
title: Live Backlog Rows
aliases: [live backlog rows, open issues hierarchy, backlog row order]
touches: [live-backlog, grooming-sprint-bands, grooming-github-links, grooming-sprint-assignments, grooming-side-sheet, grooming-parent-drops, live-backlog-crumbs, issue-reference-display, issue-sheet-strip, grooming-issue-lookup, live-backlog-row-moves]
last_updated_by: "#438"
status: active
verification: verified
---

# Live Backlog Rows

The live backlog shows each loaded issue once as a row, under a crumb of its parent issues, which live-backlog-crumbs describes. Live rows have no menu or goal label.

## How It Works

Rows start in tree order, sorted by number at each level. The filter works at every level. An epic starts collapsed and hides the rows below it until the lead opens it. A loaded issue whose exact number is in the filter still shows under a collapsed epic, with the rows above it. Each band lists only its own issues, and live-backlog-crumbs shows where their parents go.

## Key Invariants

1. ~~Every issue the query returns appears exactly once as a row, in the band of its sprint, under the chain of parents GitHub records for it.~~ Every issue the query returns appears exactly once as a row, in the band of its sprint or in the side sheet when it has no sprint, under the chain of parents GitHub records for it. A parent in another band or outside the query shows only as a crumb.
2. ~~An issue that is neither returned by the query nor above a returned issue never appears.~~ An issue that is neither returned by the query nor above a returned issue never appears, except a found issue: the issue of the current repository whose exact number is in the search box and that no row or crumb shows. It shows as a read-only row only while that number stays in the box.
3. ~~A live backlog row can be neither dragged, given an item menu, nor labelled with a goal.~~ ~~A live backlog row can be dragged only by a person with the maintain or admin role, and only to move the issue to another sprint's band.~~ ~~A live backlog row can be dragged only by a person with the maintain or admin role, and only to move the issue to another sprint's band or to the side sheet. It is never given an item menu or labelled with a goal.~~ Moved to live-backlog-row-moves.
4. ~~Only an editor gets a keyboard move inside a band or the side sheet. It changes only the moved row's place. Every other row keeps its place, even one the filter hides.~~ Moved to live-backlog-row-moves.

## Integration Points

- [live-backlog](live-backlog.md) — the rows show the issues and parent chains the live backlog load returns, only after that load succeeded.
- [grooming-sprint-bands](grooming-sprint-bands.md) — each band's backlog column lists the rows of that band's issues.
- [grooming-github-links](grooming-github-links.md) — each row's reference links to the issue's page in the issue's own repository.
- [grooming-sprint-assignments](grooming-sprint-assignments.md) — an editor drags a row or moves it with Alt+Shift to change its issue's sprint, and a row shows the flag when its sprints differ.
- [grooming-side-sheet](grooming-side-sheet.md) — the side sheet lists the rows of the issues with no sprint, with the same crumbs, links, flag and keyboard moves.
- [grooming-parent-drops](grooming-parent-drops.md) — a parent drop moves the rows that were in step with their parent, and resets the lead's order of the moved rows to hierarchy order.
- [live-backlog-crumbs](live-backlog-crumbs.md) — each row shows under the crumb of its parents outside the band, and rows sharing a nearest such parent share one crumb.
- [issue-reference-display](issue-reference-display.md) — each row shows its issue's reference by that rule, with a short marked number for an issue in another repository.
- [issue-sheet-strip](issue-sheet-strip.md) — the Issue View sheet shows the same type glyph as the issue's row.
- [grooming-issue-lookup](grooming-issue-lookup.md) — a found row sits beside the rows as a read-only row, and never joins their counts or order.
- [live-backlog-row-moves](live-backlog-row-moves.md) — an editor drags these rows to another band or the side sheet, and moves them inside a band with Alt+Up and Alt+Down.

## Decision Log

### 2026-11-28 — #81 — split from live-backlog
The record's rewrite of live-backlog invariant 1 put that page over the 400-word cap, so how the loaded issues show as rows moved here, and the load stayed on live-backlog. Invariants 1, 2 and 7 of live-backlog are this page's invariants 1, 2 and 3, with invariant 1 in its rewritten form. Band rows keep the list and crumb form, so each issue sits in exactly one band. Live rows lose drag but keep Alt+Up and Alt+Down moves, because the invariant forbids dragging a live row, not moving it. Refuted alternative: remove all reordering of live rows. It is simpler, but it takes away a keyboard move the invariant never forbade.

### 2026-11-28 — #83 — Editors can drag live rows to move an issue's sprint
The no-drag rule kept live rows from changing the sample plan. Epic #82 removed the sample plan, and epic #83 needs live rows to move between sprint bands. So a person with the maintain or admin role can now drag a live row, and only to move the issue to another sprint. Rows still get no item menu and no goal label. Alt alone still reorders inside the band. The record wrote this change against the live-backlog page, and #81 had already moved the rule here. The new grooming-sprint-assignments page names this page as a neighbour, so this page names it back. Refuted alternative: drop the row at the exact position under the pointer. It lost because the order inside a band resets on reload.

### 2026-11-28 — #78 — Live rows form a flat list under shared parent crumbs
Pull request #78 merged before epic #81 and turned the live backlog from a tree into a list under parent crumbs, but no Decision Log entry recorded its reasons. Neighbouring rows with the same parent share one crumb, so the crumb repeats only where the lead's order separates siblings. A top-level row forms its own group, because a group exists to share a crumb and a top-level row has none. Issues the order does not name go after the named ones, so the lead's order stays intact at the top and a new issue never lands in the middle of it. A move made while filtering applies to the full list, so hidden rows keep their places. A muted parent also gets a lighter weight, a tooltip and a screen-reader label, so color is not the only signal. Collapse went, because a flat list has nothing to fold. Drag reordering and the rule that an open parent is never a row are not recorded here, because epics #81 and #83 replaced them. Refuted alternative: keep the tree with collapse. It showed the hierarchy directly, but a lead's order could not move an item away from its siblings.

### 2026-11-28 — #136 — Rows with no sprint sit in the side sheet
The issues with no sprint now show in a side sheet, which uses the same rows as a band, so a side-sheet row cannot drift from a band row. Invariants 1 and 3 are struck and rewritten to name the side sheet. A drop from the side sheet now takes the marked point in the band's order. The #83 entry refuted an exact drop because the order resets on reload, and the epic accepted that reset for a drop from the side sheet. With the rewritten invariants the page passed the 400-word cap, so how parents show inside and outside a band moved unchanged to the new live-backlog-crumbs page. The new grooming-side-sheet page names this page as a neighbour, so this page names it back. Refuted alternative: a compact side-sheet row with title and number only. It fits more rows, but it drops the parent crumb and becomes a second row design.

### 2026-11-29 — #143 — A parent in another band is muted, and a side-sheet drop lands like any drop
Epic #143 mutes a crumb entry for a parent in another band and names that band, which live-backlog-crumbs records. A drop from the side sheet no longer takes the marked point. It lands at the band's top or under its ancestor, as grooming-parent-drops records, because the epic allows only those two placements. The new grooming-parent-drops page names this page as a neighbour, so this page names it back. Refuted alternative: keep the marked point when no ancestor shows in the band. It lost because it gives a side-sheet drop a third placement rule.

### 2026-11-29 — #149 — Only editors reorder, and the order is saved outside project sprints
Epic #149 saves the order of every place that is not a project sprint, so a reorder is now shared team data. The page offers Alt+Up and Alt+Down only to a lead with the maintain or admin role, so nobody else sees an order that vanishes on reload. Order inside a project-sprint band stays in page memory until its own epic ships. The new grooming-band-order page holds the saved order and is a neighbour. Refuted alternative: save the order once after a pause in editing. It makes fewer writes, but closing the page during the pause loses the order.

### 2026-12-07 — #248 — Reciprocal link from issue-reference-display
The new issue-reference-display page names this page as a neighbour, so this page names it back.

### 2026-12-12 — #296 — Reciprocal link from issue-sheet-tabs
The new issue-sheet-tabs page names this page as a neighbour, so this page names it back.

### 2026-12-19 — #312 — A found issue may show although the load did not return it
A lead can now type the number of an issue the load did not return, and Grooming shows it as a found row, which grooming-issue-lookup records. Invariant 2 is struck and rewritten to allow that one exception. This reverses the #81 position that rows show only the loaded issues and their parents. The found row is drawn beside the band's rows and never joins them, so no count, order or move can hold it. The page also said that rows cannot collapse, but an epic starts collapsed in the shipped build, so How It Works now says so. A loaded issue whose number is typed still shows under a collapsed epic, so the lead sees it without opening the epic. Split: the rewrite put this page over its word cap, so how an editor drags a row and moves it with Alt+Up and Alt+Down moved to the new live-backlog-row-moves page, with invariants 3 and 4. This page keeps which issues show as rows and how. The grooming-band-order edge moved with the keyboard moves. Nothing was dropped. The new grooming-issue-lookup page names this page as a neighbour, so this page names it back. Refuted alternative: keep the found issue in the loaded backlog for the rest of the visit, so retyping is instant. It lost because the issue would then join counts and moves.

### 2026-12-24 — #373 — A row can stay when the parent above it moves
A parent drop now moves only the rows that were in step with their parent, which grooming-parent-drops records. A row drawn under the dragged parent can stay behind, because it or an issue between them was in a different sprint. Refuted alternative: none for this page.

### 2027-01-01 — #438 — Reciprocal link from issue-sheet-strip
The type glyph moved from issue-sheet-tabs to its own page, issue-sheet-strip. The link to issue-sheet-tabs is removed on both sides, and this page now names issue-sheet-strip.

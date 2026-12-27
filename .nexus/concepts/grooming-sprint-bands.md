---
title: Grooming Sprint Bands
aliases: [band view, sprint bands, sprint card, goal column, backlog column, hide empty iterations]
touches: [live-backlog, grooming-backlog-view, grooming-sync, live-backlog-rows, sprint-goals, raiden-app-shell, grooming-sprint-assignments, raiden-sprints, grooming-side-sheet, grooming-milestone-headers, grooming-sprint-progress, grooming-parent-drops, grooming-band-order, grooming-issue-sheet, sprint-objectives, grooming-band-stacking, issue-sheet-relations, grooming-carry-over-band, grooming-issue-lookup, all-projects-view]
last_updated_by: "#432"
status: active
verification: verified
---

# Grooming Sprint Bands

For a signed-in lead, Grooming shows the backlog as one band per sprint, under headers for the milestones that contain the sprints. The goal column on the left holds the milestone headers and the sprint cards, the backlog column holds the rows of each sprint's issues, and a side sheet on the right lists the issues with no sprint. Without a live GitHub connection, Grooming shows only a sign-in note.

## How It Works

A Grooming load runs the Grooming sync and the backlog load together, and bands show only after both succeeded. A failure names its cause and offers one Try again for both.

Each issue goes in the band of its sprint, as grooming-sprint-assignments decides. An issue with no sprint goes in the side sheet, and no band holds issues with no sprint. Bands sort by date, under the milestone headers that grooming-milestone-headers places. With "Hide empty iterations" on, an empty sprint hides only once it has ended. An ended sprint that still holds an issue gets no band of its own, whatever the switches say; grooming-carry-over-band shows its rows.

A sprint card shows the sprint's name, dates, optional sprint goal and ranked objectives. Only the current sprint's band carries the glow around its card and issue rows; its card carries the progress bar that grooming-sprint-progress describes. How a band stacks by width is in grooming-band-stacking.

## Key Invariants

1. ~~Every issue the backlog query returns appears as a row in exactly one band.~~ Every issue the backlog query returns appears as a row in exactly one place: the band of its sprint, or the side sheet when it has no sprint.
2. ~~An issue whose iteration on the sync source is sprint S appears only in the band of S.~~ Moved to grooming-sprint-assignments.
3. When GitHub reports that an issue's project values were not all returned, the load fails, so no issue lands in the wrong band.
4. At most one band carries the glow: the current sprint's band.
5. The backlog column holds no sprint name, dates or progress bar.
6. ~~At every width, each band's card comes before its rows in focus and reading order.~~ Moved to grooming-band-stacking.
7. ~~No card shows a goal field, a sample goal, a met or missed pill, or an invitation to drag.~~ Retired: cards carry the goal.

## Integration Points

- [live-backlog](live-backlog.md) — the band view's backlog column shows the live backlog, split into bands by each issue's iteration value.
- [grooming-backlog-view](grooming-backlog-view.md) — the filter, the divider and the preferred backlog width carry over, with the backlog on the right of the divider.
- [live-backlog-rows](live-backlog-rows.md) — each band's backlog column lists the rows of that band's issues, with parents in other bands shown only as crumbs.
- [grooming-sync](grooming-sync.md) — the bands and milestone headers come from the sprint and milestone records the sync returns.
- [sprint-goals](sprint-goals.md) — each sprint card holds its sprint's goal, as a goal field for a goal editor and as text for everyone else.
- [raiden-app-shell](raiden-app-shell.md) — the shell shows Grooming first and gives it the gateway, the signed-in person and the backlog width.
- [grooming-sprint-assignments](grooming-sprint-assignments.md) — an issue's project iteration or saved Raiden sprint decides its band, and every sprint band and the side sheet accept a drop.
- [raiden-sprints](raiden-sprints.md) — a sprint made in Raiden gets a band like any sprint, and its card holds an edit action for an editor.
- [grooming-side-sheet](grooming-side-sheet.md) — the side sheet beside the band area holds the issues with no sprint, which no band shows.
- [grooming-milestone-headers](grooming-milestone-headers.md) — the headers group the sprint bands by milestone in the goal column.
- [grooming-sprint-progress](grooming-sprint-progress.md) — the current sprint's band shows the glow, and its card shows the progress bar.
- [grooming-parent-drops](grooming-parent-drops.md) — every sprint band and the side sheet take a parent drop under the same rules.
- [grooming-band-order](grooming-band-order.md) — each Raiden sprint band and the side sheet start from their saved row order.
- [grooming-issue-sheet](grooming-issue-sheet.md) — as a column the Issue View sheet takes width from the bands, which always keep at least 800 pixels.
- [sprint-objectives](sprint-objectives.md) — each sprint card lists its sprint's ranked objectives under the goal, as fields for a goal editor and as text for everyone else.
- [grooming-band-stacking](grooming-band-stacking.md) — the stacking page says when a band shows its card beside its rows and when above them.
- [issue-sheet-relations](issue-sheet-relations.md) — the sheet's Sprint fact names the sprint whose band holds the issue.
- [grooming-carry-over-band](grooming-carry-over-band.md) — the band sits above the sprint bands and takes the ended sprints that still hold issues out of them.
- [grooming-issue-lookup](grooming-issue-lookup.md) — a band the hide switches hide shows while it holds a found issue's row.
- [all-projects-view](all-projects-view.md) — All Projects reuses the band rows, band filters and stored filter choices, with no sprint, milestone or goal controls.

## Decision Log

### 2026-11-28 — #81 — Sprints become bands in two columns, with the plan on the left
Story #88 requires two columns, and sample goals beside real sprints would read as real data, so the band view replaces both panels for a signed-in lead. The goal column is on the left because the plan is the page's main surface, and with that order the page reads the same side by side and stacked. A sprint's name, dates, glow and progress sit on its card, so the backlog column stays a plain list that later epics can search and drop onto. Progress counts all of the sprint's issues in GitHub, because the backlog lists open issues only and a share over its rows would always read 0%. Bands show only after a complete load, because a sync failure shown as one band would label issues as having no sprint when they have one. Refuted alternative: the mock's order, with the backlog on the left. It matched the reviewed mock and the existing build, but it put the plan second and made the stacked order differ from the side-by-side order.

### 2026-11-28 — #82 — Sprint cards carry the goal, and the sample page gives way to a sign-in note
Each sprint card now shows its sprint's goal, because the goal belongs beside the sprint's issues. Invariant 7 is struck, because a goal editor's card now holds a goal field. The no-sprint band is not a sprint, so its card has no goal. A host with no live GitHub connection now shows a note that Grooming needs a GitHub sign-in instead of the sample page, because both real hosts already show the sign-in screen to a signed-out person. The grooming-plan page is retired, so its edge is dropped. The sprint-goals and raiden-app-shell pages name this page as a neighbour, so this page names them back. Refuted alternative: keep the sample page, without goals, as a demo for hosts with no connection. It keeps a backlog for tests and screenshots, but it keeps the plan code alive for a path no real host uses.

### 2026-11-28 — #83 — Raiden's sprint decides the band
Epic #83 lets the lead move an issue to another sprint in Raiden, and Raiden's sprint wins over GitHub's iteration. So a row goes in the band of its usable Raiden sprint and follows GitHub only when Raiden holds none. Invariant 2 moves to grooming-sprint-assignments, which now holds the placement rule. The no-sprint card no longer says "in GitHub", because an issue can be there by Raiden's choice. The progress bar still counts the sprint's issues in GitHub. The new grooming-sprint-assignments page names this page as a neighbour, so this page names it back. Refuted alternative: the backend returns each issue's band. It lost because the backend would have to read every issue's iteration from GitHub again.

### 2026-11-28 — #127 — The bands no longer wait for the progress read
The bands waited about 9 seconds for the progress read, which paged through every item in the source project. The bands now show once the backlog and the sync answer. The current sprint's card shows that progress is loading, then the bar, or a failure with a Try again that rereads only progress. Progress now asks GitHub for only this repository's items in the current sprint, and falls back to reading every item when the field or sprint name cannot be used in GitHub's filter. Refuted alternative: keep progress inside the complete load. A progress failure would still fail the whole page, but every load would wait on the slowest read.

### 2026-11-28 — #84 — Reciprocal link from raiden-sprints
A sprint a lead makes in Raiden gets a band in date order under its milestone, and a saved one is placed without a new sync, which raiden-sprints records.

### 2026-11-28 — #136 — The issues with no sprint leave the bands for a side sheet
The no-sprint band sat below every sprint band, so on a long backlog a lead could not see an unplanned issue and its target sprint together. Those issues now show only in a side sheet, which grooming-side-sheet records, and invariant 1 is struck and rewritten for it. This reverses the #81 reasoning that the backlog column stays one plain list of every issue. When the side sheet is a panel, the bands stack by the width left beside it, so that neither column falls below its minimum width. "Hide empty iterations" now keeps every empty sprint that has not ended, because the filter is on by default and an empty upcoming sprint would otherwise have no band to drop on. With the side sheet's layout text the page passed the 400-word cap. So the milestone headers moved to the new grooming-milestone-headers page, and the current sprint's progress moved to the new grooming-sprint-progress page. The link to grooming-github-links moved with the headers, because the only link on this page sat on a header. The new grooming-side-sheet page names this page as a neighbour, so this page names it back. Refuted alternative: show hidden empty sprints only during a drag from the side sheet. The band view stays short, but bands would appear under the pointer and shift the layout mid-drag.

### 2026-11-29 — #143 — Reciprocal link from grooming-parent-drops
Every sprint band and the side sheet take a parent drop, which grooming-parent-drops records.

### 2026-11-29 — #149 — Reciprocal link from grooming-band-order
Each Raiden sprint band and the side sheet now start from their saved order, which grooming-band-order records.

### 2026-12-06 — #229 — Reciprocal link from grooming-issue-sheet
The new grooming-issue-sheet page names this page as a neighbour, so this page names it back.

### 2026-12-06 — #236 — The Issue View column leaves the bands 800 pixels
The Issue View column now leaves the bands at least 800 pixels, not 1200, which grooming-issue-sheet records. 800 is above the 760 pixels below which the bands stack, so the column never stacks the bands.

### 2026-12-07 — #132 — Completed and empty sprint bands hide by default
Past sprints cluttered the planning page and were useful only for cross-referencing. Empty sprints, usually future ones, took space without helping the plan. So Grooming hides both by default, behind two toolbar switches: "Hide completed iterations" and "Hide empty iterations". A completed sprint is one that ended before today, and it hides even when it holds rows. An empty sprint holds no rows, whatever the text filter shows. The current sprint never counts as empty, so it stays a drop target. A milestone header hides when every sprint under it hides. Raiden remembers the lead's choice in the browser, and the same choice applies to every repository. The #136 entry above later narrowed the empty switch to sprints that have ended. Refuted alternative: none.

### 2026-12-11 — #263 — Sprint cards show the ranked objectives
A sprint card now shows the sprint's ranked objectives under its optional sprint goal. The card shows every objective, because the team needs all of a sprint's commitments in view. Trade-off: a card with many objectives makes its band taller and pushes later bands down. Refuted alternative: objectives behind a disclosure that shows only a count. It keeps bands short, but it hides the objectives from readers. Split: this page was over its word cap, so the rules for stacking a band by window width, and invariant 6 with them, moved to the new grooming-band-stacking page. Nothing was dropped.

### 2026-12-12 — #296 — Reciprocal link from issue-sheet-relations
The new issue-sheet-relations page names this page as a neighbour, so this page names it back.

### 2026-12-16 — #324 — Ended sprints that hold issues leave the sprint bands
"Hide completed iterations" hid a completed sprint even when it held open issues, so carried-over work dropped out of view. An ended sprint that still holds an issue now has no band of its own, with the switch on or off, and the new carry-over band shows its rows, so each issue shows once. An ended sprint with no issue follows the switch as before. The new grooming-carry-over-band page names this page as a neighbour, so this page names it back. Refuted alternative: keep such a sprint's band with the switch off and copy its issues into the carry-over band. It lost because each issue would show twice.

### 2026-12-19 — #312 — A hidden band shows while it holds a found row
A found issue goes in its sprint's band, so a band the switches hide now shows while it holds the found row, which grooming-issue-lookup records. This reverses the #132 reasoning above that a completed sprint hides even when it holds rows. The override changes only what shows, never the lead's saved switches, and it ends when the number leaves the box. This page's own text names the switches' usual effect and stays as it is, because the page is at its word cap and the override is the lookup's rule. The new grooming-issue-lookup page names this page as a neighbour, so this page names it back. Refuted alternative: show every found issue in the side sheet with its sprint named, so no hidden band comes back. It is simpler, but it lost because the story requires the band.

### 2026-12-19 — #337 — Reciprocal link from all-projects-view
The all-projects-view page names this page as a neighbour, so this page names it back.

### 2026-12-27 — #432 — All Projects rows can now be moved
The edge to all-projects-view said that All Projects has no edit controls. Its rows now take drags and reorders, so the edge names only the controls that are still absent. The bands themselves behave as before.

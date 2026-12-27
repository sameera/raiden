---
title: Grooming Sprint Moves
aliases: [sprint move, drop a row, Alt+Shift move, edge scroll, drag scroll, move rollback]
touches: [grooming-sprint-assignments, grooming-side-sheet, grooming-parent-drops, grooming-carry-over-band, live-backlog-row-moves, grooming-move-saves, all-projects-moves]
last_updated_by: "#432"
status: active
verification: verified
---

# Grooming Sprint Moves

An editor moves an issue to another sprint in Grooming by dragging its row or with Alt+Shift+Down and Alt+Shift+Up. The move shows at once and saves in the background. A failed save puts the row back.

## How It Works

A drop puts the row at the top of the target band, from another band or from the side sheet. Alt+Shift+Down and Alt+Shift+Up go to the next and previous band. The side sheet is the last stop in that order. Ended sprints are not stops, and from the carry-over band Alt+Shift+Down goes to the first shown sprint band. When an ancestor of the row shows in the target band, the row lands under it instead, and a parent takes the children that were in step with it, as grooming-parent-drops describes.

A move shows at once. Each row sends one save at a time. A failed save puts the row back in its last saved band and announces why. There is no undo.

During any row drag, holding the pointer near the top or bottom of the visible band area scrolls the page after a short hold. The top zone sits below the host's header. The scroll stops on drop, on drag end, or when the pointer leaves the zone.

## Key Invariants

1. Each row has at most one save in flight.
2. A failed save puts the row back in its last saved band.
3. A drag that crosses an edge zone without a hold does not scroll the page.
4. Only a drag of a Raiden row moves an issue. A drag from outside Raiden, or one carrying text, files or a link, moves nothing, and a drag that starts on an issue link moves the row.
5. An ended sprint takes a dropped row only from its own rows, as a reorder.

## Integration Points

- [grooming-sprint-assignments](grooming-sprint-assignments.md) — each drop or Alt+Shift move saves through the assignment write.
- [grooming-side-sheet](grooming-side-sheet.md) — a drag from the side sheet is a sprint move, and edge scroll stops above the drawer.
- [grooming-parent-drops](grooming-parent-drops.md) — which rows move with a dropped or Alt+Shift-moved row, and where they land when an ancestor shows in the band.
- [grooming-carry-over-band](grooming-carry-over-band.md) — a carried issue leaves the band by a drag or an Alt+Shift move, and the band takes no drop from outside.
- [live-backlog-row-moves](live-backlog-row-moves.md) — a drag of a live row to another band or the side sheet is the sprint move this page describes.
- [grooming-move-saves](grooming-move-saves.md) — each drop or key press sends its saves under that page's limit, and a failed save's reason shows in its notice.
- [all-projects-moves](all-projects-moves.md) — a drag in All Projects is this sprint move inside one origin, without Alt+Shift moves.

## Decision Log

### 2026-11-28 — #136 — split from grooming-sprint-assignments
Epic #136 added drop rules for the side sheet to grooming-sprint-assignments and put that page over the 400-word cap. How a lead makes a move, where the row lands and how a failed save rolls back is read apart from how an assignment is stored, so it moved here, and edge scroll joined it. Raiden scrolls the page itself because the browser's own drag scroll sits under GitHub's header and under the drawer, and the hold keeps a drag that only crosses a zone from moving the page. The grooming-sprint-assignments Decision Log keeps the earlier reasons. Refuted alternative: rely on the browser's built-in drag scroll. It needs no code, but the lead cannot reach its zones under the header or the drawer.

### 2026-11-29 — #143 — A move places its row by its ancestors
Epic #143 places a dropped or Alt+Shift-moved row directly under its nearest ancestor in the target band, and moves a parent's subtree with it. A drop from the side sheet no longer takes the marked point. Those rules live on the new grooming-parent-drops page, which names this page as a neighbour, so this page names it back. Refuted alternative: none.

### 2026-12-13 — #291 — Drag-source invariant moved from grooming-sprint-assignments
The rule for which drags move an issue describes how a move is made, which this page covers. It moved here word for word from grooming-sprint-assignments, whose own content had passed the 400-word cap. Its meaning is unchanged. Refuted alternative: none.

### 2026-12-16 — #324 — Ended sprints take no moved row
A carried issue is moved out of the carry-over band by a drag or an Alt+Shift move under the existing rules. An ended sprint now refuses every drop except a reorder of its own rows, and Alt+Shift moves skip ended sprints. Moving work back into an ended sprint is never planning, and refusing it keeps the carry count from rising when a move is saved. The new grooming-carry-over-band page names this page as a neighbour, so this page names it back. Trade-off: work can no longer be put into an ended sprint from Grooming, which the view with "Hide completed iterations" off allowed. Refuted alternative: allow drops into ended sprints as before. It lost because it lets work be carried back into the past.

### 2026-12-19 — #312 — Reciprocal link from live-backlog-row-moves
The new live-backlog-row-moves page names this page as a neighbour, so this page names it back.

### 2026-12-24 — #373 — A moved parent takes only the children in step with it
A drop and each Alt+Shift key press are each one move, and each compares a child with its parent just before that move. What the page shows at that moment then explains what follows, which grooming-parent-drops records. Refuted alternative: compare a run of key presses with its start. It lost because the page would need a rule for when a run ends. The new grooming-move-saves page names this page as a neighbour, so this page names it back.

### 2026-12-27 — #432 — Reciprocal link from all-projects-moves
The new all-projects-moves page names this page as a neighbour, so this page names it back.

---
title: Grooming Band Order
aliases: [band order, reorder band, band order record, row order save]
touches: [grooming-sprint-bands, grooming-side-sheet, grooming-sync, grooming-sprint-assignments, live-backlog-row-moves, grooming-saved-order-display, all-projects-moves]
last_updated_by: "#432"
status: active
verification: verified
---

# Grooming Band Order

Raiden saves the order of the rows in Raiden sprint bands and the side sheet. Everyone who opens Grooming for the repository sees that order. Only a lead with the maintain or admin role can reorder.

## How It Works

Raiden keeps one order record per place in the repository's records. Each record holds its rows in order. After each reorder, and after each drop into a Raiden sprint band or the side sheet, the page sends that place's whole order. The backend overwrites the record, so the last save wins.

The page keeps at most one save in flight per place. The newest order waits behind it. A failed save keeps the order on screen and shows a notice. It does not roll back.

The Grooming sync returns every order record with the repository's records. A reorder moves a row only among its siblings. A gap in another parent's rows takes no drop, and a single row that cannot stop there passes the whole group. Order inside a project-sprint band stays in page memory until its own epic ships.

## Key Invariants

1. After a reorder of a Raiden sprint band or the side sheet and a reload, anyone with access to the repository sees the rows in that order.
2. Moved to grooming-saved-order-display.
3. Raiden saves no order for a project-sprint band, and the backend refuses a request to save one.
4. Only a lead with the maintain or admin role can reorder. The page offers reordering to nobody else, and the backend refuses an order save from anyone else.
5. The Grooming sync never changes or deletes a saved order.
6. A saved order never writes to GitHub.
7. Moved to grooming-saved-order-display.

## Integration Points

- [grooming-sprint-bands](grooming-sprint-bands.md) — each Raiden sprint band starts from its saved order.
- [grooming-side-sheet](grooming-side-sheet.md) — the side sheet starts from its saved order.
- [grooming-sync](grooming-sync.md) — the sync's answer carries every saved order, and a sync never changes one.
- [grooming-sprint-assignments](grooming-sprint-assignments.md) — a drop into a Raiden sprint band or the side sheet also saves its order.
- [live-backlog-row-moves](live-backlog-row-moves.md) — an editor's Alt+Up and Alt+Down moves inside a band are the reorders this page saves.
- [grooming-saved-order-display](grooming-saved-order-display.md) — that page says how a saved record orders the rows a page shows.
- [all-projects-moves](all-projects-moves.md) — a reorder or a drop in All Projects saves the target place's order in the origin's lead repository.

## Decision Log

### 2026-11-29 — #149 — One saved order per band, overwritten whole, saved after each reorder
Each band gets one order record that a save overwrites whole, which matches Raiden's goal and assignment records: one set per repository, the same editor check, and records the sync does not own. Project-sprint bands are refused, so the store stays clean for the deferred epic that orders them. The page saves after each reorder, with one save in flight per band, so the stored order is always the newest one. A failed save does not roll back, because a jumping order disturbs the lead more than the failure. Only editors reorder, so nobody sees an order that vanishes on reload. Refuted alternative: a fractional rank on each issue's record, so a reorder writes one record. It lost because the page already holds whole-band lists, and fractional ranks need periodic rebalancing.

### 2026-12-14 — #319 — Rows show under their own parent, and a reorder stays among siblings
A row missing from the saved order went to the end of the band and showed under the last epic. The list now puts every row directly after its nearest parent row and keeps sibling order, so a misplaced saved order shows correctly and needs no data repair. Drag and Alt+Up and Alt+Down share one placement rule. A gap among another parent's rows takes no drop, because a cross-parent move changed only Raiden's saved order and never wrote the parent to GitHub. A single row that cannot stop inside a neighbouring group passes the whole group. Reorder inside a parent now works with a filter on. This removes the epic #159 behaviour that let a block land inside another group and split it, as a deliberate change the pull request flagged. Moves between sprint bands are unchanged. Refuted alternative: none recorded in the pull request.

### 2026-12-16 — #324 — Reciprocal link from grooming-carry-over-band
An ended sprint's saved row order still applies to its rows inside the carry-over band, which grooming-carry-over-band records.

### 2026-12-19 — #312 — The keyboard-move link moves to live-backlog-row-moves
Live-backlog-rows split, and its Alt+Up and Alt+Down moves now live on the new live-backlog-row-moves page. So this page's edge to live-backlog-rows moves to live-backlog-row-moves, with the same interaction.

### 2026-12-25 — #363 — Applying a saved order moves out
This page passed its word cap once Active Sprint used saved orders. It keeps saving and permission, and grooming-saved-order-display holds how a record orders rows. Refuted alternative: split by band and side sheet, which every reorder task would have to load together.

### 2026-12-27 — #432 — Reciprocal link from all-projects-moves
The new all-projects-moves page names this page as a neighbour, so this page names it back.

---
title: Grooming Band Order
aliases: [band order, saved order, reorder band, band order record, row order save]
touches: [live-backlog-rows, grooming-sprint-bands, grooming-side-sheet, grooming-sync, grooming-sprint-assignments]
last_updated_by: "#149"
status: active
verification: verified
---

# Grooming Band Order

Raiden saves the order of the rows in Raiden sprint bands and the side sheet. Everyone who opens Grooming for the repository sees that order. Only a lead with the maintain or admin role can reorder.

## How It Works

Raiden keeps one order record per place in the repository's records. Each record holds its rows in order. After each reorder, and after each drop into a Raiden sprint band or the side sheet, the page sends that place's whole order. The backend overwrites the record, so the last save wins.

The page keeps at most one save in flight per place. The newest order waits behind it. A failed save keeps the order on screen and shows a notice. It does not roll back.

The Grooming sync returns every order record with the repository's records. Each Raiden sprint band and the side sheet start from their record. Rows the record does not name come after the named rows, in their default order. Rows the record names that the place does not show are ignored. Order inside a project-sprint band stays in page memory until its own epic ships.

## Key Invariants

1. After a reorder of a Raiden sprint band or the side sheet and a reload, anyone with access to the repository sees the rows in that order.
2. An issue that joined a band after its order was saved shows after the rows the saved order names.
3. Raiden saves no order for a project-sprint band, and the backend refuses a request to save one.
4. Only a lead with the maintain or admin role can reorder. The page offers reordering to nobody else, and the backend refuses an order save from anyone else.
5. The Grooming sync never changes or deletes a saved order.
6. A saved order never writes to GitHub.

## Integration Points

- [live-backlog-rows](live-backlog-rows.md) — an editor's Alt+Up and Alt+Down moves inside a band are the reorders this page saves.
- [grooming-sprint-bands](grooming-sprint-bands.md) — each Raiden sprint band starts from its saved order.
- [grooming-side-sheet](grooming-side-sheet.md) — the side sheet starts from its saved order.
- [grooming-sync](grooming-sync.md) — the sync's answer carries every saved order, and a sync never changes one.
- [grooming-sprint-assignments](grooming-sprint-assignments.md) — a drop into a Raiden sprint band or the side sheet also saves its order.

## Decision Log

### 2026-11-29 — #149 — One saved order per band, overwritten whole, saved after each reorder
Each band gets one order record that a save overwrites whole, which matches Raiden's goal and assignment records: one set per repository, the same editor check, and records the sync does not own. Project-sprint bands are refused, so the store stays clean for the deferred epic that orders them. The page saves after each reorder, with one save in flight per band, so the stored order is always the newest one. A failed save does not roll back, because a jumping order disturbs the lead more than the failure. Only editors reorder, so nobody sees an order that vanishes on reload. Refuted alternative: a fractional rank on each issue's record, so a reorder writes one record. It lost because the page already holds whole-band lists, and fractional ranks need periodic rebalancing.

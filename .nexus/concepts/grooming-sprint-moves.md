---
title: Grooming Sprint Moves
aliases: [sprint move, drop a row, Alt+Shift move, edge scroll, drag scroll, move rollback]
touches: [grooming-sprint-assignments, grooming-side-sheet]
last_updated_by: "#136"
status: active
verification: verified
---

# Grooming Sprint Moves

An editor moves an issue to another sprint in Grooming by dragging its row or with Alt+Shift+Down and Alt+Shift+Up. The move shows at once and saves in the background. A failed save puts the row back.

## How It Works

A drop from another band puts the row at the top of the target band, and a drop from the side sheet puts it at the marked point. Alt+Shift+Down goes to the top of the next band, and Alt+Shift+Up to the bottom of the previous one. The side sheet is the last stop in that order.

A move shows at once. Each row sends one save at a time. A failed save puts the row back in its last saved band and announces why. There is no undo.

During any row drag, holding the pointer near the top or bottom of the visible band area scrolls the page after a short hold. The top zone sits below the host's header. The scroll stops on drop, on drag end, or when the pointer leaves the zone.

## Key Invariants

1. Each row has at most one save in flight.
2. A failed save puts the row back in its last saved band.
3. A drag that crosses an edge zone without a hold does not scroll the page.

## Integration Points

- [grooming-sprint-assignments](grooming-sprint-assignments.md) — each drop or Alt+Shift move saves through the assignment write.
- [grooming-side-sheet](grooming-side-sheet.md) — a drag from the side sheet is a sprint move, and edge scroll stops above the drawer.

## Decision Log

### 2026-11-28 — #136 — split from grooming-sprint-assignments
Epic #136 added drop rules for the side sheet to grooming-sprint-assignments and put that page over the 400-word cap. How a lead makes a move, where the row lands and how a failed save rolls back is read apart from how an assignment is stored, so it moved here, and edge scroll joined it. Raiden scrolls the page itself because the browser's own drag scroll sits under GitHub's header and under the drawer, and the hold keeps a drag that only crosses a zone from moving the page. The grooming-sprint-assignments Decision Log keeps the earlier reasons. Refuted alternative: rely on the browser's built-in drag scroll. It needs no code, but the lead cannot reach its zones under the header or the drawer.

---
title: Live Backlog Row Moves
aliases: [row moves, keyboard reorder, Alt+Up and Alt+Down, drag a live row, who can move a row]
touches: [live-backlog-rows, grooming-band-order, grooming-sprint-moves]
last_updated_by: "#312"
status: active
verification: verified
---

# Live Backlog Row Moves

A person with the maintain or admin role can drag a live backlog row onto another sprint's band or onto the side sheet. The same person can move a row one place inside its band or the side sheet with Alt+Up and Alt+Down. Nobody else gets either move.

## How It Works

For an editor, Alt+Up and Alt+Down move a row one place inside its band or the side sheet, and focus follows it. Grooming-band-order saves the order in Raiden sprint bands and the side sheet. Project-sprint band order stays in page memory. Issues the order does not name follow the named ones, in tree order.

A drag to another band or to the side sheet changes the issue's sprint, as grooming-sprint-moves describes.

## Key Invariants

1. A live backlog row can be dragged only by a person with the maintain or admin role, and only to move the issue to another sprint's band or to the side sheet. It is never given an item menu or labelled with a goal.
2. Only an editor gets a keyboard move inside a band or the side sheet. It changes only the moved row's place. Every other row keeps its place, even one the filter hides.

## Integration Points

- [live-backlog-rows](live-backlog-rows.md) — an editor drags these rows to another band or the side sheet, and moves them inside a band with Alt+Up and Alt+Down.
- [grooming-band-order](grooming-band-order.md) — an editor's Alt+Up and Alt+Down moves inside a Raiden sprint band or the side sheet save that place's order.
- [grooming-sprint-moves](grooming-sprint-moves.md) — a drag of a live row to another band or the side sheet is a sprint move.

## Decision Log

### 2026-12-19 — #312 — split from live-backlog-rows
Epic #312 rewrote a live-backlog-rows invariant, which put that page over its word cap. So who may drag a live row and move it with Alt+Up and Alt+Down moved here unchanged, with that page's invariants 3 and 4 as this page's invariants 1 and 2. The seam follows retrieval: a task about which issues show as rows loads live-backlog-rows, and a task about moving a row loads this page. The edge to grooming-band-order moved here with the keyboard moves. Refuted alternative: move the epic collapse rule out instead. It lost because the page would still pass the cap, since the rewritten invariant alone adds more words than the collapse rule holds.

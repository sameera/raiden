---
title: Grooming Saved Order Display
aliases: [saved order, rows outside the saved order]
touches: [grooming-band-order, active-sprint-groups, grooming-carry-over-band]
last_updated_by: "#414"
status: active
verification: verified
---

# Grooming Saved Order Display

Each Raiden sprint band and the side sheet start from their saved order record. The Active Sprint page uses each listed sprint's record to order that sprint's issues inside each epic group, and never changes one.

## How It Works

Rows the record does not name come after the named rows, in their default order. Rows the record names that the place does not show are ignored. A row whose parent is a row in the place always shows under that parent.

## Key Invariants

1. An issue that joined a band after its order was saved shows after the rows the saved order names, or under its parent row.
2. A row never shows under a parent that is not its own.

## Integration Points

- [grooming-band-order](grooming-band-order.md) — that page saves the order records this page applies.
- [active-sprint-groups](active-sprint-groups.md) — epic groups order the rows of each sprint by that sprint's saved order.
- [grooming-carry-over-band](grooming-carry-over-band.md) — a saved row order for an ended sprint still applies to its rows inside the band.

## Decision Log

### 2026-12-25 — #363 — Applying a saved order split from saving it
Split from grooming-band-order, which would pass the 400-word cap once it covered the Active Sprint page. A task about how rows appear loads this page, and a task about saving a reorder loads that one. The saved order is the priority the team already set, so Active Sprint follows it. Refuted alternative: sort those rows by status, which would hide that priority.

### 2026-12-26 — #414 — Each ended sprint's own order applies on the Active Sprint page
The page now lists issues carried over from ended sprints. Each sprint's saved order is the priority the team set for it, so its rows keep that order there, as they do in Grooming's carry-over band. Refuted alternative: none.

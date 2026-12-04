---
title: Grooming Parent Drops
aliases: [parent drop, subtree move, leaf drop, drop placement, drop notice, saving moves status, save limit]
touches: [grooming-sprint-assignments, live-backlog-rows, grooming-sprint-bands, live-backlog-crumbs, grooming-side-sheet, grooming-sprint-moves]
last_updated_by: "#143"
status: active
verification: verified
---

# Grooming Parent Drops

When a lead drops a parent row on a sprint band, the parent and every returned issue below it move to that band together. Dropping a leaf moves only that leaf. Alt+Shift+Up and Alt+Shift+Down follow the same rule.

## How It Works

The subtree is every issue the page draws below the dropped issue, at any depth. It follows parents the query did not return, and it ignores the filter box and the band filters. Each issue moves at most once per drop. A subtree issue already in the target band is not saved, but it joins the block. A drop changes nothing only when every subtree issue is already there.

The block lands with the dropped issue first and the rest in hierarchy order, each child under its parent. With no ancestor showing in the target band, the block goes to the band's top. Otherwise it goes directly under that ancestor: first for a drop or Alt+Shift+Down, last for Alt+Shift+Up. This holds for side-sheet drops too.

Each moved issue sends its own save. At most four saves run at once, in block order. Every save is sent, even after the lead switches repository or the backlog reloads. While saves are pending, the status line reads "Saving N moves…". A failed save puts only that issue back. One notice names every unsaved issue of the drop, grouped by cause.

## Key Invariants

1. A drop moves the dropped issue and every returned issue below it, and no other issue.
2. The page never runs more than four saves at once, even across a repository switch.
3. Every save of a drop is sent to the repository and target the drop was made with.
4. A failed save rolls back only its own issue. Every other issue of the drop keeps its move.
5. After a drop, each moved child sits directly under its parent when the parent shows in the band.

## Integration Points

- [grooming-sprint-assignments](grooming-sprint-assignments.md) — each moved issue goes through the one-issue sprint save, with its role, repository and sprint checks.
- [live-backlog-rows](live-backlog-rows.md) — the subtree is the hierarchy the rows draw, and the block's order replaces the lead's order in the target band.
- [grooming-sprint-bands](grooming-sprint-bands.md) — every sprint band and the side sheet take a parent drop under the same rules.
- [live-backlog-crumbs](live-backlog-crumbs.md) — a muted crumb entry tells the lead that a dropped child's parent stayed in another band.
- [grooming-side-sheet](grooming-side-sheet.md) — a drop from the side sheet follows the same placement, and the line only shows the target band.
- [grooming-sprint-moves](grooming-sprint-moves.md) — a drop or Alt+Shift move places its row by this page's rules.

## Decision Log

### 2026-11-29 — #143 — A drop follows the hierarchy, one save per issue
Dropping an initiative left its epics and stories behind, so a drop now moves the dropped issue's whole subtree, following parents the query did not return, because the page already draws those issues under it. Each issue sends the existing one-issue save, because every per-issue check and rollback already exists and a failure stays per issue. Saves run four at a time so a large drop does not hit GitHub's limit on concurrent requests. The limit lives on the page, so a repository switch cannot double it. Every waiting save is sent after a page change, so a parent is never left half moved without a message. A failed save rolls back only its own issue, because undoing the saves that worked takes more saves that can fail. The block lands under its anchor, because a child at the top of a band would sit away from its parent. Issues already in the band join the block, so dropping a parent on its own band pulls in its children. The keyboard band move follows the same rule, so keyboard users get the same result. Refuted alternative: one batched save for the whole subtree. It reads GitHub once, but it needs a new endpoint with its own per-issue failure reports and still is not one transaction.

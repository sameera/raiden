---
title: Grooming Parent Drops
aliases: [parent drop, subtree move, leaf drop, drop placement, in step with parent, child follows parent]
touches: [grooming-sprint-assignments, live-backlog-rows, grooming-sprint-bands, live-backlog-crumbs, grooming-side-sheet, grooming-sprint-moves, grooming-unlisted-children, grooming-move-saves, all-projects-moves]
last_updated_by: "#432"
status: active
verification: verified
---

# Grooming Parent Drops

When a lead drops a parent row on another band, the parent moves with every open issue below it that was in step with it: in the same sprint, or in no sprint. A child in a different sprint stays, and so does everything below it. Dropping a leaf moves only that leaf. Alt+Shift+Up and Alt+Shift+Down follow the same rule.

## How It Works

On another band, the subtree is every open issue below the dropped issue that follows it, at any depth, also one the backlog did not load. On the parent's own band, it is every loaded issue below it, unless that band's sprint has ended. It follows parents the query did not return, and it ignores the filter box and the band filters. Each issue moves at most once per drop. A subtree issue already in the target band is not saved, but it joins the block. A drop changes nothing only when every subtree issue is already there.

The block lands with the dropped issue first and the rest in hierarchy order, each child under its parent. With no ancestor showing in the target band, the block goes to the band's top. Otherwise it goes directly under that ancestor: first for a drop or Alt+Shift+Down, last for Alt+Shift+Up. This holds for side-sheet drops too.

Each moved issue sends its own save, as grooming-move-saves describes.

## Key Invariants

1. ~~A drop moves the dropped issue and every returned issue below it, and no other issue.~~ A drop on another band moves the dropped issue, or every row of a dropped header's group, with the open issues below that follow, loaded or not, and no other issue. ~~A drop on the parent's own band pulls in every loaded issue below it.~~ A drop on the parent's own band pulls in every loaded issue below it, but an ended sprint pulls in none.
2. Moved to grooming-move-saves.
3. Moved to grooming-move-saves.
4. Moved to grooming-move-saves.
5. After a drop, each moved child sits directly under its parent when the parent shows in the band.
6. Each child is compared with its nearest open parent, by the sprints shown just before the move, unsaved moves included. A failed save never holds back the issues below it.
7. A move to another band never changes a closed issue. Open issues below a closed one can still follow.

## Integration Points

- [grooming-sprint-assignments](grooming-sprint-assignments.md) — each moved issue goes through the one-issue sprint save, with its role, repository and sprint checks.
- [live-backlog-rows](live-backlog-rows.md) — the loaded part of the subtree comes from the hierarchy the rows draw, and the block's order replaces the lead's order in the target band.
- [grooming-sprint-bands](grooming-sprint-bands.md) — every sprint band and the side sheet take a parent drop under the same rules.
- [live-backlog-crumbs](live-backlog-crumbs.md) — a muted crumb entry tells the lead that a dropped child's parent stayed in another band.
- [grooming-side-sheet](grooming-side-sheet.md) — a drop from the side sheet follows the same placement, and the line only shows the target band.
- [grooming-sprint-moves](grooming-sprint-moves.md) — a drop or Alt+Shift move places its row by this page's rules.
- [grooming-unlisted-children](grooming-unlisted-children.md) — children the backlog did not load follow a move by this page's rule.
- [grooming-move-saves](grooming-move-saves.md) — the issues this page picks are saved, counted and reported as that page describes.
- [all-projects-moves](all-projects-moves.md) — a drop in All Projects takes the same issues along and lands in the same place.

## Decision Log

### 2026-11-29 — #143 — A drop follows the hierarchy, one save per issue
Dropping an initiative left its epics and stories behind, so a drop now moves the dropped issue's whole subtree, following parents the query did not return, because the page already draws those issues under it. Each issue sends the existing one-issue save, because every per-issue check and rollback already exists and a failure stays per issue. Saves run four at a time so a large drop does not hit GitHub's limit on concurrent requests. The limit lives on the page, so a repository switch cannot double it. Every waiting save is sent after a page change, so a parent is never left half moved without a message. A failed save rolls back only its own issue, because undoing the saves that worked takes more saves that can fail. The block lands under its anchor, because a child at the top of a band would sit away from its parent. Issues already in the band join the block, so dropping a parent on its own band pulls in its children. The keyboard band move follows the same rule, so keyboard users get the same result. Refuted alternative: one batched save for the whole subtree. It reads GitHub once, but it needs a new endpoint with its own per-issue failure reports and still is not one transaction.

### 2026-12-24 — #373 — A child follows only when it was in step with its parent
A parent move took every loaded issue below it, so it undid sprint choices a lead had made story by story. Now a child follows only when it had its nearest open parent's sprint, or no sprint. This reverses the #143 reason that a drop moves the whole subtree because the page draws those issues under it. The comparison uses the sprints the page shows, unsaved moves included, so the result matches what the lead saw and quick repeated moves act like slow ones. An ended sprint counts as a sprint, and a sprint Raiden no longer knows counts as no sprint. A second definition of sprint could move a child the page shows as out of step. Each drop and each Alt+Shift key press is one move, and every row of a dropped header's group moves, because a header drop already promises that. Trade-offs: a parent move no longer gathers a scattered epic, so a lead uses the drop on the parent's own band or the issue sheet for that. A parent stepped by keyboard through a child's sprint picks that child up, and a drag straight to the last sprint does not. Children the backlog did not load follow too, which the new grooming-unlisted-children page records, so this page names it as a neighbour. Split: the new rule put this page over its word cap, so how the saves of a move run and what the status line and notice say moved to the new grooming-move-saves page, with invariants 2, 3 and 4. This page keeps which issues move and where they land. Nothing was dropped. Refuted alternative: compare with the last saved sprints. They are certain to be stored, but a second move made while the first still saves would leave the children behind. Refuted alternative: treat a run of key presses as one move. It protects children in the sprints passed on the way, but the page would need a rule for when a run ends, and the same screen could give two results.

### 2026-12-27 — #432 — A reorder in an ended sprint pulls in no children
A parent dropped inside its own band pulled in its loaded children from other places, even when the band's sprint had ended. That put new issues into an ended sprint. An ended sprint takes only a reorder of its own rows, so such a drop now changes only the order. The rule holds on the single-repository Grooming page and in All Projects, because both views run the same move rules. The new all-projects-moves page names this page as a neighbour, so this page names it back.

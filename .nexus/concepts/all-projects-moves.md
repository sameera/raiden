---
title: All Projects Moves
aliases: [all projects drag, all projects reorder, cross-project planning, move issue in all projects, all projects sprint assignment, collapse project section]
touches: [all-projects-view, all-projects-load, grooming-sprint-moves, grooming-parent-drops, grooming-move-saves, grooming-band-order]
last_updated_by: "#432"
status: active
verification: verified
---

# All Projects Moves

In All Projects, an editor drags an issue to another sprint of the same origin, to the Backlog, or to a new place in its own group. The change shows at once and is saved in the background. The result is the same as on that origin's own Grooming page.

## How It Works

Each origin has its own rights, moves and notices. A lead can drag an origin's issues only with the maintain or admin role on the origin's lead repository.

A drop on another group of the same origin moves the issue and the child issues that follow it. A drop inside the same group reorders it. Alt+Up and Alt+Down also reorder inside a group. No key moves an issue to another sprint here.

A drop anywhere in the Backlog sheet outside the origin groups takes the issue out of its sprint. This also works when the origin has no unplanned issue yet. Clicking a group's header collapses or expands only that group. Every group starts expanded. A collapsed group takes a drop on its header and stays collapsed.

A notice starts with the origin's name. When a retry loads a failed repository, the moves already made stay. If the retry gives the origin a new lead repository, the new lead's sprints and rights apply.

## Key Invariants

1. A drop changes only the origin the drag started in. Another origin's group takes no drop.
2. The issues that move, and the place where they land, are the same as on the origin's own Grooming page.
3. An ended sprint takes no issue from another sprint or from the Backlog. Its own rows can be reordered.
4. No more than four moves are saved at once across all origins in the view.
5. A failed move puts the issue back in its last saved sprint. A failed order save keeps the new order on screen. Each shows a notice with the reason.
6. All Projects never creates or edits a sprint, milestone or sprint goal, and an issue sheet opened there cannot change the issue's sprint.

## Integration Points

- [all-projects-view](all-projects-view.md) — moves happen in the view's origin groups and its Backlog sheet, and a collapsed group takes a drop on its header.
- [all-projects-load](all-projects-load.md) — the load gives each origin its lead repository, sprints, order and edit right, and a retry can change the lead.
- [grooming-sprint-moves](grooming-sprint-moves.md) — a drop between two groups of one origin is the sprint move that page describes.
- [grooming-parent-drops](grooming-parent-drops.md) — that page picks which child issues move with a drop and where the block lands.
- [grooming-move-saves](grooming-move-saves.md) — each move is saved, counted and reported as that page describes, with one notice for each origin.
- [grooming-band-order](grooming-band-order.md) — a reorder and a drop each save the target group's whole order.

## Decision Log

### 2026-12-27 — #432 — All Projects becomes a place to plan, not only to read
A lead who saw a problem in All Projects had to pick the repository, make the change and come back. All Projects now takes drags and reorders, because this epic changes it from a read-only dashboard to one place to plan every project. This reverses the #337 decision that the view has no drag, move or order control. Moves stay inside one origin, because each project has its own sprints. Both Grooming views run the same rules for which child issues follow and where they land, so the two pages cannot give different results. Each origin keeps its own record of moves, even when two origins list the same issue, and that record stays when a filter or a move hides the origin's groups. Keyboard sprint moves and sprint changes from the issue sheet are out of the epic's scope.

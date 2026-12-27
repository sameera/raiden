---
title: Grooming Move Saves
aliases: [save limit, saving moves status, drop notice, move notice, unsaved moves, move failure reasons]
touches: [grooming-parent-drops, grooming-unlisted-children, grooming-sprint-assignments, grooming-sprint-moves, all-projects-moves]
last_updated_by: "#432"
status: active
verification: verified
---

# Grooming Move Saves

Each issue a Grooming move takes along sends its own save in the background, at most four at a time. One status line shows that work is still running, and one notice names every issue that was not saved and why.

## How It Works

Saves run in block order, loaded rows first and then the children the backlog did not load. Every save of a loaded issue is sent, even after the lead switches repository or the backlog reloads, unless the issue sheet has since given the issue another sprint.

The status line says when Raiden is checking for other children. While saves are pending, it reads "Saving N moves…". The saves go on while the lead visits another page, and the status line and notice show again on return. After a repository switch, results are not shown.

A failed save puts only that issue back. One notice names every unsaved issue of the drop, grouped by cause, and says when other children may have been left behind. Moves that overlap share one notice. A failure of a move made after they ended replaces it. The causes include an issue of another repository that is not in the linked project, and GitHub's rate limit.

## Key Invariants

1. The page never runs more than four saves at once, even across a repository switch or a visit to another page.
2. Every save of a drop is sent to the repository and target the drop was made with.
3. A failed save rolls back only its own issue. Every other issue of the drop keeps its move.
4. The notice names each unsaved issue by number and reason, and also by repository when that is not the one open in Grooming.

## Integration Points

- [grooming-parent-drops](grooming-parent-drops.md) — that page picks the issues of a move, and this page says how they are saved and reported.
- [grooming-unlisted-children](grooming-unlisted-children.md) — the children the search finds are saved behind the loaded rows, under this page's limit, status line and notice.
- [grooming-sprint-assignments](grooming-sprint-assignments.md) — each save is that page's one-issue save, with its role, issue and sprint checks.
- [grooming-sprint-moves](grooming-sprint-moves.md) — each drop or key press sends its saves under this page's limit and reports failures in its notice.
- [all-projects-moves](all-projects-moves.md) — All Projects saves its moves by this page's rules, with one limit for all origins and one notice for each origin.

## Decision Log

### 2026-12-24 — #373 — split from grooming-parent-drops
Epic #373 changed which children a parent move takes, and the new rule put grooming-parent-drops over its word cap. How saves run and what the lead is told is read apart from which issues move, so it moved here with that page's invariants 2, 3 and 4. That page's Decision Log keeps the earlier reasons. The epic also changed the reports. The status line covers the search for other children, because the loaded saves could finish first and the lead might close the page too early. Failures of loaded and unloaded children go in one notice with a reason each, because an unloaded issue was reported only as "the issue". Overlapping moves share a notice, so no failure is lost while the status line hides it. The limit is kept for the signed-in connection, not for one opening of the page, because a second limit after a visit to another page would allow eight saves. Each issue has one save in flight with the newest target waiting, so two quick moves land in order. Trade-off: the status line shows briefly after every move. Refuted alternative: a separate save queue for the children the backlog did not load. It lost because two quick moves of one issue could land out of order.

### 2026-12-27 — #432 — Reciprocal link from all-projects-moves
The new all-projects-moves page names this page as a neighbour, so this page names it back.

---
title: Grooming Sprint Assignments
aliases: [sprint assignment, move issue to sprint, unsynced with GitHub flag, sprint move, no-sprint mark]
touches: [grooming-sprint-bands, live-backlog-rows, grooming-sync, sprint-goals, raiden-sprints, project-iteration-write, grooming-band-order]
last_updated_by: "#149"
status: active
verification: verified
---

# Grooming Sprint Assignments

A lead with the maintain or admin role moves an issue to another sprint in Grooming, by drag or with Alt+Shift+Down and Alt+Shift+Up. With a linked project, GitHub's iteration decides a project-sprint band. Otherwise Raiden's saved sprint decides.

## How It Works

Raiden keeps at most one saved assignment per issue, keyed by the issue's permanent GitHub identity: a Raiden sprint or a no-sprint mark. Nothing deletes one.

Without a linked project, every move saves an assignment. With one, a move into a project sprint sets the iteration and saves nothing, and any other move clears the iteration, then saves.

After a confirmed write, the page records the issue's new GitHub sprint, so the row is not flagged.

A drop lands at the top of the band. Alt+Shift+Down goes to the top of the next band, Alt+Shift+Up to the bottom of the previous one. A move shows at once, one save per row at a time, and a failure rolls back and says why.

## Key Invariants

1. ~~Raiden sends no write request to GitHub when an issue is moved or Grooming loads.~~ Retired: a move in a repository with a linked project writes the issue's iteration.
2. The backend saves a move only after GitHub, asked with the caller's own token, confirms the maintain or admin role, the issue is in the repository, and the target is the no-sprint mark or a sprint Raiden holds.
3. A move writes only that issue's assignment or iteration, a move into a project sprint writes no assignment, and a sprint sync never changes one.
4. ~~A row shows in the band of its usable Raiden sprint, or else of its iteration on the sync source, and carries the flag exactly when the two differ.~~ With a linked project, an iteration naming a project sprint decides the band, then a Raiden-sprint assignment, else no sprint. Without one, the assignment decides.
5. Only a drag of a Raiden row moves an issue. A drag from outside Raiden, or carrying text, files or a link, moves nothing. A drag starting on an issue link moves the row.
6. A drag moves only the dragged issue. After moves that all succeed, the saved sprint is the row's last band.
7. A move sends only the repository, the issue's identity and the target, never a title.

## Integration Points

- [grooming-sprint-bands](grooming-sprint-bands.md) — the bands place each row in Raiden's sprint when Raiden holds a usable one, and every band accepts a drop.
- [live-backlog-rows](live-backlog-rows.md) — a live row is the thing an editor drags or moves with Alt+Shift, and it carries the flag.
- [grooming-sync](grooming-sync.md) — assignments arrive with the sync's answer, and a sync never changes one.
- [sprint-goals](sprint-goals.md) — the may-edit flag that gives goal fields also gives row drags and Alt+Shift moves, and both save at once with the same role check.
- [raiden-sprints](raiden-sprints.md) — issues join a sprint made in Raiden through sprint moves, and a new sprint starts with no issues.
- [project-iteration-write](project-iteration-write.md) — with a linked project, a move sets or clears the issue's iteration in GitHub through this write.
- [grooming-band-order](grooming-band-order.md) — a drop into a band that is not a project sprint also saves that band's order.

## Decision Log

### 2026-11-28 — #83 — One saved sprint per issue, and Raiden's sprint always wins
Each issue gets one assignment record keyed by its permanent GitHub identity, because an issue number changes when the issue is transferred. A drop on the no-sprint band saves an explicit no-sprint mark, so the issue stays there after a reload even when GitHub gives it a sprint. A move back to GitHub's sprint is stored too, because deleting the record would hand the issue back to GitHub without telling the lead, and a deleted choice cannot be recovered. Each move has its own backend request that checks the caller's role with GitHub every time, because the backend is reachable by scripts as well as browsers. The page merges the two sprints and computes the flag, so the backend does not read every issue's iteration again. A move shows at once and rolls back on failure, so repeated key presses stay fast. The current sprint's progress bar still counts GitHub's sprint until the write-back epic. The rules that only Raiden's own row marker moves an issue and that a drag from a link moves the row come from the retired grooming-plan-moves page, where they guarded the sample plan. Refuted alternative: delete the record when a move matches GitHub's sprint, so Raiden holds only real disagreements. It lost because the issue would silently follow GitHub again.

### 2026-11-28 — #84 — Reciprocal link from raiden-sprints
A sprint a lead makes in Raiden is a sprint Raiden holds, so a move can target it, and a new sprint starts with no issues, which raiden-sprints records.

### 2026-11-29 — #149 — With a linked project, GitHub's iteration decides the band
Epic #149 writes a move into a project sprint to GitHub, so GitHub's iteration now decides the band and a move into a project sprint saves nothing in Raiden. Keeping the sprint in both places makes two copies, and one can go stale when someone changes the iteration in GitHub. Assignments saved before this epic are ignored for project sprints, not deleted or copied. Raiden sprints stay drop targets after a project is linked, because leads drop into them today. A move into one clears the iteration first, so a leftover iteration cannot pull the row out on reload. The page records the new GitHub sprint after a confirmed write, so the flag does not mark every successful move as out of sync. Invariants 1 and 4 are struck. The new project-iteration-write and grooming-band-order pages are neighbours. Refuted alternative: write both GitHub and Raiden on each move and let Raiden's copy win. It lost because the copies drift whenever someone changes an iteration in GitHub.

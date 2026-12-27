---
title: Grooming Sprint Assignments
aliases: [sprint assignment, move issue to sprint, unsynced with GitHub flag, sprint move, no-sprint mark]
touches: [grooming-sprint-bands, live-backlog-rows, grooming-sync, sprint-goals, raiden-sprints, grooming-side-sheet, grooming-sprint-moves, grooming-parent-drops, project-iteration-write, grooming-band-order, raiden-project, sprint-milestone-choice, grooming-issue-lookup, grooming-unlisted-children, grooming-move-saves, active-sprint-page]
last_updated_by: "#414"
status: active
verification: verified
---

# Grooming Sprint Assignments

A lead with the maintain or admin role moves an issue to another sprint in Grooming, by drag or with Alt+Shift+Down and Alt+Shift+Up. With a linked project, GitHub's iteration decides a project-sprint band. Otherwise Raiden's saved sprint decides.

## How It Works

Raiden keeps at most one saved assignment per issue, keyed by the issue's permanent GitHub identity: a Raiden sprint or a no-sprint mark. Nothing deletes one.

Without a linked project, every move saves an assignment. With one, a move into a project sprint sets the iteration and saves nothing, and any other move clears the iteration, then saves. After a confirmed write, the page records the issue's new GitHub sprint, so the row is not flagged.

A drop on the side sheet saves the explicit no-sprint mark, so the issue stays there after a reload even when GitHub gives it a sprint. How a lead makes a move, by drop or by key, and where the row lands, is in grooming-sprint-moves and grooming-parent-drops.

## Key Invariants

1. ~~Raiden sends no write request to GitHub when an issue is moved or Grooming loads.~~ Retired: a move in a repository with a linked project writes the issue's iteration.
2. The backend saves a move only after GitHub, asked with the caller's own token, confirms the maintain or admin role, the issue is in the repository, and the target is the no-sprint mark or a sprint Raiden holds.
3. A move writes only that issue's assignment or iteration, a move into a project sprint writes no assignment, and a sprint sync never changes one.
4. ~~A row shows in the band of its usable Raiden sprint, or else of its iteration on the sync source, and carries the flag exactly when the two differ.~~ With a linked project, an iteration naming a project sprint decides the band, then a Raiden-sprint assignment, else no sprint. Without one, the assignment decides.
5. Moved to grooming-sprint-moves.
6. ~~A drag moves only the dragged issue. After moves that all succeed, the saved sprint is the row's last band.~~ ~~A drag of a parent also moves its subtree.~~ A drag of a parent to another band also moves the open issues below it that were in step with it, as grooming-parent-drops describes.
7. A move sends only the repository, the issue's identity and the target, never an issue's title.

## Integration Points

- [grooming-sprint-bands](grooming-sprint-bands.md) — the bands place each row by its project iteration or Raiden sprint, and every band and the side sheet accept a drop.
- [live-backlog-rows](live-backlog-rows.md) — a live row is the thing an editor drags or moves with Alt+Shift, and it carries the flag.
- [grooming-sync](grooming-sync.md) — assignments arrive with the sync's answer, and a sync never changes one.
- [sprint-goals](sprint-goals.md) — the may-edit flag that gives goal fields also gives row drags and Alt+Shift moves, and both save at once with the same role check.
- [raiden-sprints](raiden-sprints.md) — issues join a sprint made in Raiden through sprint moves, and a new sprint starts with no issues.
- [grooming-side-sheet](grooming-side-sheet.md) — a drop from the side sheet saves the sprint through the same move save, and a drop on it saves the no-sprint mark.
- [grooming-sprint-moves](grooming-sprint-moves.md) — each drop or Alt+Shift move saves through this page's assignment write.
- [grooming-parent-drops](grooming-parent-drops.md) — a parent drop sends this page's one-issue save once for each moved issue.
- [project-iteration-write](project-iteration-write.md) — with a linked project, a move sets or clears the issue's iteration in GitHub through this write.
- [grooming-band-order](grooming-band-order.md) — a drop into a Raiden sprint band or the side sheet also saves that place's order.
- [raiden-project](raiden-project.md) — on a Raiden Project every move saves an assignment in Raiden, and no row carries the out-of-sync mark.
- [sprint-milestone-choice](sprint-milestone-choice.md) — a sprint drag saves a milestone choice, not an issue assignment, and a milestone still takes no dropped issue.
- [grooming-issue-lookup](grooming-issue-lookup.md) — a found issue is placed by this page's rule, but it is never moved or saved.
- [grooming-unlisted-children](grooming-unlisted-children.md) — each child the backlog did not load is placed by this page's rule and saved through its one-issue save.
- [grooming-move-saves](grooming-move-saves.md) — that page decides when each one-issue save runs and how its failure is reported.
- [active-sprint-page](active-sprint-page.md) — that page places current and carried-over issues by this rule, and reads Raiden sprints from these assignments, except an ended one when a linked project supplies sprints.

## Decision Log

### 2026-11-28 — #83 — One saved sprint per issue, and Raiden's sprint always wins
Each issue gets one assignment record keyed by its permanent GitHub identity, because an issue number changes when the issue is transferred. A drop on the no-sprint band saves an explicit no-sprint mark, so the issue stays there after a reload even when GitHub gives it a sprint. A move back to GitHub's sprint is stored too, because deleting the record would hand the issue back to GitHub without telling the lead, and a deleted choice cannot be recovered. Each move has its own backend request that checks the caller's role with GitHub every time, because the backend is reachable by scripts as well as browsers. The page merges the two sprints and computes the flag, so the backend does not read every issue's iteration again. A move shows at once and rolls back on failure, so repeated key presses stay fast. The current sprint's progress bar still counts GitHub's sprint until the write-back epic. The rules that only Raiden's own row marker moves an issue and that a drag from a link moves the row come from the retired grooming-plan-moves page, where they guarded the sample plan. Refuted alternative: delete the record when a move matches GitHub's sprint, so Raiden holds only real disagreements. It lost because the issue would silently follow GitHub again.

### 2026-11-28 — #84 — Reciprocal link from raiden-sprints
A sprint a lead makes in Raiden is a sprint Raiden holds, so a move can target it, and a new sprint starts with no issues, which raiden-sprints records.

### 2026-11-28 — #136 — The side sheet takes over the no-sprint band's job as a target
The no-sprint band is gone, so the side sheet now accepts a band row and saves the explicit no-sprint mark, and it is the last Alt+Shift stop. Without it, a lead who planned an issue by mistake would have no way back to no sprint. A drop from the side sheet saves through the same move save, so the role check and the invariants hold unchanged. With the new drop rules the page passed the 400-word cap, so how a lead makes a move, where the row lands and how a failed save rolls back moved to the new grooming-sprint-moves page. The new grooming-side-sheet page names this page as a neighbour, so this page names it back. Refuted alternative: only Alt+Shift+Down clears a sprint, and the side sheet takes no drop. It avoids clearing a sprint by accident, but it drops a shipped pointer path.

### 2026-11-29 — #143 — A drag of a parent moves its subtree
Invariant 6 is rewritten, because epic #143 makes a parent drop move every returned issue below it. The backend does not change: each moved issue sends this page's one-issue save, so every role, repository and sprint check still runs per issue. Where a dropped or keyboard-moved row lands, and which rows move with it, now depends on its ancestors in the target band, so that rule moved to the new grooming-parent-drops page, and this page names it as a neighbour. Refuted alternative: one batched backend save for the subtree. It lost because it needs a new endpoint with its own per-issue failure reports.

### 2026-11-29 — #149 — With a linked project, GitHub's iteration decides the band
Epic #149 writes a move into a project sprint to GitHub, so GitHub's iteration now decides the band and a move into a project sprint saves nothing in Raiden. Keeping the sprint in both places makes two copies, and one can go stale when someone changes the iteration in GitHub. Assignments saved before this epic are ignored for project sprints, not deleted or copied. Raiden sprints stay drop targets after a project is linked, because leads drop into them today. A move into one clears the iteration first, so a leftover iteration cannot pull the row out on reload. The page records the new GitHub sprint after a confirmed write, so the flag does not mark every successful move as out of sync. Invariants 1 and 4 are struck. The new project-iteration-write and grooming-band-order pages are neighbours. Refuted alternative: write both GitHub and Raiden on each move and let Raiden's copy win. It lost because the copies drift whenever someone changes an iteration in GitHub.

### 2026-12-13 — #291 — Reciprocal link from raiden-project, and the drag-source invariant moves out
On a Raiden Project no move writes an iteration, and Raiden reads no GitHub sprint, so no row carries the out-of-sync mark, which raiden-project records. Other repositories keep the flag as before. The new edge put this page's own content over the 400-word cap, which it had already passed at 407 words. Invariant 5 said which drags move an issue. It describes how a move is made, so it moved word for word to grooming-sprint-moves as that page's invariant 4. Refuted alternative: none.

### 2026-12-14 — #311 — Reciprocal link from sprint-milestone-choice
sprint-milestone-choice added a touch to this page, so this page now lists it.

### 2026-12-19 — #312 — Reciprocal link from grooming-issue-lookup
The new grooming-issue-lookup page names this page as a neighbour, so this page names it back.

### 2026-12-24 — #373 — A drag of a parent moves only the children in step with it
Invariant 6 is rewritten, because a parent move now leaves a child that was in a different sprint from its parent. The backend does not change: each moved issue, loaded or not, still sends this page's one-issue save, so the role, issue and sprint checks run for each. The new grooming-unlisted-children page names this page as a neighbour, so this page names it back, and names the new grooming-move-saves page for the same reason. Refuted alternative: one backend request that finds and moves the children. The work would survive a closed page, but the page would have to send its unsaved sprints, and a large initiative could outlast one request.

### 2026-12-25 — #363 — Reciprocal link from active-sprint-page
The Active Sprint page applies the same placement rule, so it agrees with Grooming.

### 2026-12-26 — #414 — The Active Sprint page also places carried-over issues by this rule
The page now lists open issues from ended sprints. When a linked project supplies sprints, it finds the ones saved for an ended Raiden sprint among the project's open items. The rule and the saved assignments do not change. Refuted alternative: none.

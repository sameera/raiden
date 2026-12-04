---
title: Grooming Sprint Assignments
aliases: [sprint assignment, move issue to sprint, unsynced with GitHub flag, sprint move, no-sprint mark]
touches: [grooming-sprint-bands, live-backlog-rows, grooming-sync, sprint-goals, raiden-sprints, grooming-side-sheet, grooming-sprint-moves, grooming-parent-drops]
last_updated_by: "#143"
status: active
verification: verified
---

# Grooming Sprint Assignments

A lead with the maintain or admin role moves an issue to another sprint in Grooming, by drag or with Alt+Shift+Down and Alt+Shift+Up. Raiden saves the sprint in its own records, never in GitHub. Raiden's sprint wins, and a row whose two sprints differ shows a flag naming GitHub's sprint.

## How It Works

Raiden keeps at most one sprint assignment per issue for the repository, keyed by GitHub's permanent identity for the issue. It holds a sprint or an explicit no-sprint mark. Every move is stored, also a move back to GitHub's sprint, and nothing deletes an assignment.

Assignments arrive with the Grooming load. A row shows in Raiden's sprint when Raiden holds one, and in its GitHub sprint otherwise. An assignment to a sprint Raiden no longer holds is ignored. The flag is worded text, such as "In GitHub: Sprint 4", and it is not a control.

A drop on the side sheet saves the explicit no-sprint mark, so the issue stays there after a reload even when GitHub gives it a sprint. How a lead makes a move, by drop or by key, and where the row lands, is in grooming-sprint-moves and grooming-parent-drops.

## Key Invariants

1. Raiden sends no write request to GitHub when an issue is moved or Grooming loads.
2. The backend saves a move only after GitHub, asked with the caller's own token, confirms the maintain or admin role, the issue is in the repository, and the target is the no-sprint mark or a sprint Raiden holds.
3. A move writes only that issue's assignment, and a sprint sync never changes an assignment.
4. A row shows in the band of its usable Raiden sprint, or else of its iteration on the sync source, and carries the flag exactly when the two differ.
5. Only a drag of a Raiden row moves an issue. A drag from outside Raiden, or one carrying text, files or a link, moves nothing, and a drag that starts on an issue link moves the row.
6. ~~A drag moves only the dragged issue. After moves that all succeed, the saved sprint is the row's last band.~~ A drag of a parent also moves its subtree.
7. A move sends only the repository, the issue's identity and the target, never an issue's title.

## Integration Points

- [grooming-sprint-bands](grooming-sprint-bands.md) — the bands place each row in Raiden's sprint when Raiden holds a usable one, and every band and the side sheet accept a drop.
- [live-backlog-rows](live-backlog-rows.md) — a live row is the thing an editor drags or moves with Alt+Shift, and it carries the flag.
- [grooming-sync](grooming-sync.md) — assignments arrive with the sync's answer, and a sync never changes one.
- [sprint-goals](sprint-goals.md) — the may-edit flag that gives goal fields also gives row drags and Alt+Shift moves, and both save at once with the same role check.
- [raiden-sprints](raiden-sprints.md) — issues join a sprint made in Raiden through sprint moves, and a new sprint starts with no issues.
- [grooming-side-sheet](grooming-side-sheet.md) — a drop from the side sheet saves the sprint through the same move save, and a drop on it saves the no-sprint mark.
- [grooming-sprint-moves](grooming-sprint-moves.md) — each drop or Alt+Shift move saves through this page's assignment write.
- [grooming-parent-drops](grooming-parent-drops.md) — a parent drop sends this page's one-issue save once for each moved issue.

## Decision Log

### 2026-11-28 — #83 — One saved sprint per issue, and Raiden's sprint always wins
Each issue gets one assignment record keyed by its permanent GitHub identity, because an issue number changes when the issue is transferred. A drop on the no-sprint band saves an explicit no-sprint mark, so the issue stays there after a reload even when GitHub gives it a sprint. A move back to GitHub's sprint is stored too, because deleting the record would hand the issue back to GitHub without telling the lead, and a deleted choice cannot be recovered. Each move has its own backend request that checks the caller's role with GitHub every time, because the backend is reachable by scripts as well as browsers. The page merges the two sprints and computes the flag, so the backend does not read every issue's iteration again. A move shows at once and rolls back on failure, so repeated key presses stay fast. The current sprint's progress bar still counts GitHub's sprint until the write-back epic. The rules that only Raiden's own row marker moves an issue and that a drag from a link moves the row come from the retired grooming-plan-moves page, where they guarded the sample plan. Refuted alternative: delete the record when a move matches GitHub's sprint, so Raiden holds only real disagreements. It lost because the issue would silently follow GitHub again.

### 2026-11-28 — #84 — Reciprocal link from raiden-sprints
A sprint a lead makes in Raiden is a sprint Raiden holds, so a move can target it, and a new sprint starts with no issues, which raiden-sprints records.

### 2026-11-28 — #136 — The side sheet takes over the no-sprint band's job as a target
The no-sprint band is gone, so the side sheet now accepts a band row and saves the explicit no-sprint mark, and it is the last Alt+Shift stop. Without it, a lead who planned an issue by mistake would have no way back to no sprint. A drop from the side sheet saves through the same move save, so the role check and the invariants hold unchanged. With the new drop rules the page passed the 400-word cap, so how a lead makes a move, where the row lands and how a failed save rolls back moved to the new grooming-sprint-moves page. The new grooming-side-sheet page names this page as a neighbour, so this page names it back. Refuted alternative: only Alt+Shift+Down clears a sprint, and the side sheet takes no drop. It avoids clearing a sprint by accident, but it drops a shipped pointer path.

### 2026-11-29 — #143 — A drag of a parent moves its subtree
Invariant 6 is rewritten, because epic #143 makes a parent drop move every returned issue below it. The backend does not change: each moved issue sends this page's one-issue save, so every role, repository and sprint check still runs per issue. Where a dropped or keyboard-moved row lands, and which rows move with it, now depends on its ancestors in the target band, so that rule moved to the new grooming-parent-drops page, and this page names it as a neighbour. Refuted alternative: one batched backend save for the subtree. It lost because it needs a new endpoint with its own per-issue failure reports.

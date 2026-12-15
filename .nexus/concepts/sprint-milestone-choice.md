---
title: Sprint Milestone Choice
aliases: [sprint drag, drag a sprint, assign sprint to milestone, no milestone choice, saved milestone choice, sprint handle, dormant choice]
touches: [milestone-sprint-placement, grooming-sync, grooming-milestone-headers, roadmap-timeline, sprint-goals, grooming-sprint-assignments]
last_updated_by: "#311"
status: active
verification: verified
---

# Sprint Milestone Choice

A lead with the maintain or admin role can drag a sprint in Grooming into an open milestone that has a due date, or onto "No milestone". Raiden saves that choice in its own records and writes nothing to GitHub. The choice wins over the dates while the milestone can take the sprint.

## How It Works

The sprint card has a drag handle beside its name, shown to editors only. The rest of the card starts no sprint drag. A sprint drag carries its own mark, so a place takes a sprint and an issue without mixing them up.

A milestone's header and every sprint band under it take the drop as one target. While a sprint is dragged, every open milestone with a due date shows its header, even when the filters hide its sprints, and an empty "No milestone" place shows. A milestone with no due date takes no drop.

The sprint shows in its new place at once. Each sprint has at most one save running. If the lead moves it again, only the newest place waits and is sent next. When a save fails, the sprint returns to its last saved choice, or to its place by dates, and a notice says why.

The backend asks GitHub for the caller's role. It then refuses a sprint or a milestone Raiden's records do not hold, a closed milestone, and a milestone with no due date. It saves one record for the sprint, naming the milestone by GitHub's permanent identity, or naming none.

## Key Invariants

1. A sprint nobody dragged has no saved choice and keeps its date placement.
2. A saved choice stays saved when its milestone closes, loses its due date or is deleted. It has no effect until the milestone can take the sprint again.
3. A drop on the place where the sprint already shows saves nothing.
4. A person without the role sees no handle, and the backend refuses their save.
5. Dragging a sprint changes no issue and no date. There is no keyboard move.
6. Between two editors the last save wins.

## Integration Points

- [milestone-sprint-placement](milestone-sprint-placement.md) — the shared rule reads each saved choice first, and the page runs it again after each drop.
- [grooming-sync](grooming-sync.md) — the answer returns every saved choice, and a sync never changes one.
- [grooming-milestone-headers](grooming-milestone-headers.md) — a header and its sprint bands are the drop target, with "No milestone" as another.
- [roadmap-timeline](roadmap-timeline.md) — the Timeline groups sprints by the saved choices and never sets one.
- [sprint-goals](sprint-goals.md) — the may-edit flag and the role check that gate goal fields also gate the handle.
- [grooming-sprint-assignments](grooming-sprint-assignments.md) — an issue drag works as before, and a milestone still takes no dropped issue.

## Decision Log

### 2026-12-14 — #311 — Sprints move by a handle, onto a whole milestone group, saved in a record of their own
The choice is one record per sprint, because the sync replaces the sprint records it copied from GitHub and would lose a choice kept on one. A choice that stops applying stays saved, so the Timeline can show a sprint under its delivered milestone and a reopened milestone takes the sprint back. The backend checks the role with GitHub and the rest against Raiden's own records, because it can be reached without the page. A handle keeps text selection and the objective drag working. The whole group takes the drop, because a header can be off screen while its sprints are in view. A drop on the sprint's own place saves nothing, so an abandoned drag does not fix a date-placed sprint in place. The last save wins, as for issue moves and goals. Trade-off: a sprint can return to a reopened milestone months after the drag, and nothing marks a sprint as placed by choice. Refuted alternative: make the whole card draggable. It is easier to grab. It lost because selecting text in the goal or an objective could start a sprint drag. Another refuted alternative: keep the choice on the sprint's own record. It lost because the sync would have to merge Raiden's data into records it replaces whole.

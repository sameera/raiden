---
title: Grooming Unlisted Children
aliases: [unlisted children, children not loaded, child search, checking for other children, missing sub-issues, children past the backlog limit, children not in the project, left behind]
touches: [grooming-parent-drops, grooming-move-saves, grooming-sprint-assignments, raiden-project, project-iteration-write, issue-sheet-relations, issue-sheet-tabs]
last_updated_by: "#373"
status: active
verification: verified
---

# Grooming Unlisted Children

After every move to another band, Grooming asks GitHub for the open children the backlog did not load, and moves those that were in step with their parent. Such a child is missing from the linked project, or is past the backlog's limit of 1,000 issues. The loaded rows move at once, and these children follow when GitHub has answered.

## How It Works

The page reads sub-issues as the signed-in lead, level by level, from the moved issues down. It applies the rule in grooming-parent-drops and does not read below an issue that stays.

A sprint the page already gave the child decides first. Otherwise, with a linked project, the child's iteration decides, then its saved Raiden sprint. Without one, the saved sprint decides.

Each child that follows is saved after the loaded rows, inside the same limit of four. A move into a project sprint adds the child to the project. The backend refuses a child from another repository that is not in the project, and the notice names it with its repository. A moved child shows as a row after the next load that includes it.

Several quick moves settle their children in the order the lead made them. The search goes on while the lead visits another page or switches repository. After a switch its results are not shown. Closing or reloading the page ends it with no message.

## Key Invariants

1. Every move to another band starts the search, also when the moved issue shows no children. A drop on the parent's own band does not.
2. A child moves only when its own sprint and every issue between it and the moved issue were read. If anything was not read, the notice says other children may have been left behind.
3. A sprint the lead gives a child after a move is never replaced by that earlier move.
4. Once the lead signs out or another person signs in, the search starts no further save, also when the same person signs in again.
5. On a Raiden Project the search reads no GitHub project, and its moves write nothing to GitHub.
6. While the lead stays on the repository, the status line stays active until the search and every save have ended.
7. After a confirmed save, the issue sheet shows the child's new sprint without a reload.

## Integration Points

- [grooming-parent-drops](grooming-parent-drops.md) — these children follow a move by that page's rule, compared with their nearest open parent.
- [grooming-move-saves](grooming-move-saves.md) — these children's saves share that page's limit, status line and notice with the loaded rows.
- [grooming-sprint-assignments](grooming-sprint-assignments.md) — each child is saved through the one-issue save, and its sprint is worked out by that page's placement rule.
- [raiden-project](raiden-project.md) — on a Raiden Project only Raiden's saved sprints decide which children follow, and nothing is written to GitHub.
- [project-iteration-write](project-iteration-write.md) — a child that follows into a project sprint is added to the project and given the iteration by that write.
- [issue-sheet-relations](issue-sheet-relations.md) — the Sprint fact shows a child's confirmed move at once, before a reload.
- [issue-sheet-tabs](issue-sheet-tabs.md) — a sprint the add-all button gives a child wins over an earlier move, and waits for the child's save in flight.

## Decision Log

### 2026-12-24 — #373 — The page finds and moves children the backlog did not load
A parent move missed open children that were not in the linked project or were past the backlog limit, and the page did not say so. The page finds them itself, because only it knows the shown sprints and the lead's unsaved moves. It searches after every move, because a row with no loaded children can still have others. The loaded rows do not wait for the search, so a slow or failed read never blocks a move. An open issue between two loaded ones that the backlog did not load counts with the sprint the page knows for it, so the loaded rows are decided once. Moves settle their children in order, because a second quick move would otherwise see the parent in the new sprint and the child in the old one. What was read is safe to act on, because a child's result depends only on its own sprint and the issues above it. The backend keeps refusing an issue of another repository that is not in the project, because it checks the lead's role only on the repository open in Grooming. The search stops when the person changes, because a write must be made as the lead who made the move. The page remembers a confirmed sprint until a later load holds it, so the issue sheet does not show the old one.

Trade-offs: every move costs at least one more GitHub read. A move can change issues the lead does not see in the backlog. Closing the page early leaves children behind with no message. A loaded row below an issue the backlog did not load can move when it should have stayed, if that issue's iteration was not known. A parent with a sub-issue the lead cannot read may show the left-behind message on every move, and the message names no child. A move that adds many children may reach GitHub's write limit, and each child that fails is named with that reason. There is no retry button: moving the parent back and then again repeats the work.

- Refuted alternative: the backend finds and moves the children in one request. It would survive a closed page, but the page would have to send its unsaved sprints, a large initiative could outlast one request, and it needs its own failure report per issue.
- Refuted alternative: read first, then move everything together. It gives one complete result, but every drop would wait for the network.
- Refuted alternative: hold back loaded rows below an issue that was not loaded until its iteration is read. It is exact, but the rows would jump after the drop and be placed twice.
- Refuted alternative: cancel the earlier search when a new move starts. It is simpler, but the later search would find the children out of step.
- Refuted alternative: move no unlisted child unless the whole read succeeded. It is easier to explain, but one failed branch would leave behind children known to follow.
- Refuted alternative: let the backend add children from the moved parent's own repository. It lost because Raiden has not checked the lead's role there.
- Refuted alternative: a button that retries only the missed part. It is quicker, but the page would keep the state of an old move after rows and sprints have changed.
- Refuted alternative: stop the search on a repository switch. It saves reads, but leaves the parent half moved with no message.
- Refuted alternative: run the sync again after each move instead of remembering sprints. It needs no memory, but a full sync is slow and editing waits for it.

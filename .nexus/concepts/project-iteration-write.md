---
title: Project Iteration Write
aliases: [iteration write, move write, project write, project-write-refused]
touches: [grooming-sprint-assignments, grooming-sync-source, github-sign-in, project-iteration-create, raiden-github-writes, raiden-project, grooming-unlisted-children]
last_updated_by: "#373"
status: active
verification: verified
---

# Project Iteration Write

The iteration write is one of Raiden's GitHub writes, which raiden-github-writes lists. When a repository has a linked project, a lead's sprint move sets or clears the moved issue's iteration in that project, as the signed-in lead. Raiden's backend makes the write inside the move request, after the move's own checks.

## How It Works

The page sends only the repository, the issue and the target band. The backend takes the project and the iteration field from the recorded sync source, and the iteration from the target sprint's record. It finds the issue's item in that project. An issue from another repository is accepted only when it already has an item there.

A move into a project sprint adds the issue to the project when it is not an item yet, then sets the iteration. A move to no sprint or to a Raiden sprint clears the iteration when the issue is an item. A clear never adds the issue and never removes its item, so the item's other project fields keep their values.

Any refusal from GitHub becomes one fixed failure cause. Its text says the team may need to grant Raiden permission to change project items, or the lead may need write access to the project.

## Key Invariants

1. ~~Raiden's~~ A move's only GitHub writes are: add the moved issue to the linked project, set its iteration, and clear its iteration.
2. Every write goes to the project and field of the recorded sync source. Nothing the page sends can name another project, field or item.
3. A move to no sprint never adds the issue to the project and never removes it from the project.
4. ~~A move of an issue from another repository, by a lead without the maintain or admin role, or to an unknown sprint is refused before any GitHub write.~~ A move of an issue from another repository that has no item in the sync source's project, by a lead without the maintain or admin role, or to an unknown sprint is refused before any GitHub write.
5. Every write uses the signed-in lead's token, and the backend never stores, logs or returns it.
6. The page never shows GitHub's error text.

## Integration Points

- [grooming-sprint-assignments](grooming-sprint-assignments.md) — a sprint move in a repository with a linked project makes this write before it saves anything in Raiden.
- [grooming-sync-source](grooming-sync-source.md) — the recorded sync source names the only project and iteration field this write may change.
- [github-sign-in](github-sign-in.md) — the write uses the lead's token, and the App's organization Projects permission must be read and write.
- [project-iteration-create](project-iteration-create.md) — a sprint create that adds an iteration reuses this write's fixed refusal cause.
- [raiden-github-writes](raiden-github-writes.md) — this write's three forms are three of Raiden's five GitHub writes, under the App's organization Projects permission.
- [raiden-project](raiden-project.md) — on a Raiden Project a move ignores the recorded sync source and makes no GitHub write.
- [grooming-unlisted-children](grooming-unlisted-children.md) — a child that follows its parent into a project sprint is added to the project and given the iteration by this write.

## Decision Log

### 2026-11-29 — #149 — The backend writes the iteration inside the move request
The move request already checks the editor role and the issue's repository, so the write sits behind those checks and its scope is enforced in one place. The write has three forms: add, set and clear. A move to no sprint clears the iteration and keeps the item, because removing the item would lose its other project fields, which the epic does not let Raiden write. Both kinds of GitHub refusal, a missing App permission and a lead without write access to the project, map to one fixed cause, because GitHub tells them apart only in undocumented message text. The App asks for read and write on Projects and nothing else, because its registration is the real limit on a lead's token. An existing deployment needs the organization owner's approval, and every lead must sign in again. Refuted alternative: write from the page, as the backlog reads already reach GitHub. It saves a round trip, but the write's scope could then be checked only in page code.

### 2026-12-05 — #206 — A move accepts an issue from another repository that has an item in the project
Epic #206 puts issues from other repositories into the backlog, and the old check refused every one as an unknown issue. A move now also accepts an issue from another repository when it has an item in the sync source's project, and the iteration is written on that item. The item lookup runs after Raiden's records are read, because the project lives in those records. Invariant 4 is struck and rewritten in place. Saving a band's order still checks no repository. Refuted alternative: show rows from other repositories but make them not draggable. It keeps the check unchanged, but the lead could not plan half the set the project board shows.

### 2026-12-06 — #214 — The iteration write is no longer Raiden's only GitHub write
Epic #214 adds two GitHub writes: create a milestone and add an iteration to the sync source's field. Raiden's writes are now stated as exactly five, and the product context and the project standards list the same five. Invariant 1 is struck and rewritten in place, so it bounds a move's writes and names the two others. The App also asks for read and write on repository Issues, because GitHub offers no narrower permission that allows a milestone create. The move's own write, its scope and its fixed cause are unchanged. The added text put the page over the 400-word cap, so the list of Raiden's GitHub writes, the second sentence of invariant 1, and the App's write permissions moved to the new raiden-github-writes page. The new project-iteration-create page reuses this write's refusal cause. Both are neighbours. Refuted alternative: none.

### 2026-12-13 — #291 — Reciprocal link from raiden-project
On a Raiden Project a move reads the planning choice first, ignores the recorded sync source, and saves in Raiden only, which raiden-project records. A move in any other repository writes as before.

### 2026-12-24 — #373 — Reciprocal link from grooming-unlisted-children
A parent move now also sends this write for children the backlog did not load. The write itself, its checks and its three forms do not change. The new grooming-unlisted-children page names this page as a neighbour, so this page names it back.

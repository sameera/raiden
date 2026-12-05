---
title: Project Iteration Write
aliases: [iteration write, github write, write to github, project write, project-write-refused, projects read and write]
touches: [grooming-sprint-assignments, grooming-sync-source, github-sign-in]
last_updated_by: "#149"
status: active
verification: verified
---

# Project Iteration Write

The iteration write is Raiden's only write to GitHub. When a repository has a linked project, a lead's sprint move sets or clears the moved issue's iteration in that project, as the signed-in lead. Raiden's backend makes the write inside the move request, after the move's own checks.

## How It Works

The page sends only the repository, the issue and the target band. The backend takes the project and the iteration field from the recorded sync source, and the iteration from the target sprint's record. It finds the issue's item in that project.

A move into a project sprint adds the issue to the project when it is not an item yet, then sets the iteration. A move to no sprint or to a Raiden sprint clears the iteration when the issue is an item. A clear never adds the issue and never removes its item, so the item's other project fields keep their values.

Any refusal from GitHub becomes one fixed failure cause. Its text says the team may need to grant Raiden permission to change project items, or the lead may need write access to the project. The GitHub App asks for read and write on organization Projects, and for no other write.

## Key Invariants

1. Raiden's only GitHub writes are: add the moved issue to the linked project, set its iteration, and clear its iteration.
2. Every write goes to the project and field of the recorded sync source. Nothing the page sends can name another project, field or item.
3. A move to no sprint never adds the issue to the project and never removes it from the project.
4. A move of an issue from another repository, by a lead without the maintain or admin role, or to an unknown sprint is refused before any GitHub write.
5. Every write uses the signed-in lead's token, and the backend never stores, logs or returns it.
6. The page never shows GitHub's error text.

## Integration Points

- [grooming-sprint-assignments](grooming-sprint-assignments.md) — a sprint move in a repository with a linked project makes this write before it saves anything in Raiden.
- [grooming-sync-source](grooming-sync-source.md) — the recorded sync source names the only project and iteration field this write may change.
- [github-sign-in](github-sign-in.md) — the write uses the lead's token, and the App's organization Projects permission must be read and write.

## Decision Log

### 2026-11-29 — #149 — The backend writes the iteration inside the move request
The move request already checks the editor role and the issue's repository, so the write sits behind those checks and its scope is enforced in one place. The write has three forms: add, set and clear. A move to no sprint clears the iteration and keeps the item, because removing the item would lose its other project fields, which the epic does not let Raiden write. Both kinds of GitHub refusal, a missing App permission and a lead without write access to the project, map to one fixed cause, because GitHub tells them apart only in undocumented message text. The App asks for read and write on Projects and nothing else, because its registration is the real limit on a lead's token. An existing deployment needs the organization owner's approval, and every lead must sign in again. Refuted alternative: write from the page, as the backlog reads already reach GitHub. It saves a round trip, but the write's scope could then be checked only in page code.

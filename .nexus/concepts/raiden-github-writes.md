---
title: Raiden GitHub Writes
aliases: [github write, write to github, five github writes, app write permissions, projects read and write, issues read and write]
touches: [project-iteration-write, project-iteration-create, grooming-milestone-create, github-sign-in]
last_updated_by: "#214"
status: active
verification: verified
---

# Raiden GitHub Writes

Raiden writes to GitHub in exactly five ways: add a moved issue to the linked project, set its iteration, clear its iteration, create a milestone, and add an iteration to the linked project. Each write is made by Raiden's backend as the signed-in lead. The GitHub App asks for exactly two write permissions to allow them.

## How It Works

A sprint move makes the first three writes, in the project and field of the recorded sync source. A milestone create makes the fourth. A sprint create in a repository with a recorded sync source makes the fifth.

The App asks for read and write on organization Projects, for the three move writes and for adding an iteration. It asks for read and write on repository Issues, only to create milestones, because GitHub offers no narrower permission that allows a milestone create. It asks for no other write. The setup guide, the product context and the project standards state the same five writes and the same two permissions.

A team whose App was registered earlier must add the Issues write permission. The organization owner must approve it, and every lead must sign out and sign in again so the token carries it.

## Key Invariants

1. Raiden makes no GitHub write beyond the five listed here.
2. The App asks for read and write on organization Projects and on repository Issues, and for no other write permission.
3. Every write uses the lead's token, never the App's own access, and runs in the backend after the role check.

## Integration Points

- [project-iteration-write](project-iteration-write.md) — a sprint move makes the add, set and clear writes under the organization Projects permission.
- [project-iteration-create](project-iteration-create.md) — a sprint create with a recorded sync source makes the add-iteration write.
- [grooming-milestone-create](grooming-milestone-create.md) — the milestone create is the only write that needs the repository Issues permission.
- [github-sign-in](github-sign-in.md) — the App's registration grants the two write permissions, and the sign-in request asks for no scope.

## Decision Log

### 2026-12-06 — #214 — split from project-iteration-write
Epic #214 added a milestone create and an iteration create, and stating Raiden's writes on project-iteration-write put that page over the 400-word cap. The full list of writes and the App's write permissions are read on their own, for setup and for any new write, so they moved here. The list names five writes rather than four, because the move's add-to-project write is a real write, and a list that leaves it out would not grant exactly what Raiden uses. Repository Issues write is the permission for milestones, because GitHub allows a milestone create only under Issues write or Pull requests write, and Issues write grants less. Refuted alternative: none.

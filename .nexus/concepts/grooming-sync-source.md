---
title: Grooming Sync Source
aliases: [sync source, source pick, linked project pick, iteration field pick, unreadable project]
touches: [grooming-sync, raiden-sprints, project-iteration-write, backlog-project, project-iteration-create, raiden-project]
last_updated_by: "#291"
status: active
verification: verified
---

# Grooming Sync Source

The sync source is the one linked project and the one iteration field the Grooming sync takes synced sprints from. The backend picks it once, records it in the repository's partition and keeps it, so every lead gets sprints from the same project. A repository with no recorded sync source has no linked project that supplies sprints.

## How It Works

When no sync source is recorded and the repository is not on a Raiden Project, the backend picks the earliest-created readable linked project that has an iteration field, and its earliest-created iteration field, and records the pick. On a Raiden Project the backend picks nothing and ignores a recorded pick. For a personal repository, GitHub's refusal of the linked-projects list counts as no linked project. A lead who cannot read the recorded project changes nothing and gets a failure that names the project as unreadable. The pick is cleared and made again only when a lead who can read the project finds it unlinked or without the field.

## Key Invariants

1. Two leads who load one after the other, with GitHub unchanged, get sprints from the same project.
2. A lead who cannot read the recorded project deletes no sprint and changes no pick.

## Integration Points

- [grooming-sync](grooming-sync.md) — the sync reads sprints from the recorded source, and keeps its records unchanged when the lead cannot read it.
- [raiden-sprints](raiden-sprints.md) — a create adds an iteration to the recorded sync source when one is recorded, and an edit ignores it.
- [project-iteration-write](project-iteration-write.md) — the recorded source names the only project and iteration field a move or a sprint create may write in GitHub.
- [backlog-project](backlog-project.md) — the recorded sprint project is the backlog project whenever one is recorded.
- [project-iteration-create](project-iteration-create.md) — a sprint create adds its iteration only to the recorded source's project and field.
- [raiden-project](raiden-project.md) — on a Raiden Project the backend picks no source and ignores a recorded one, which stays stored.

## Decision Log

### 2026-11-28 — #84 — split from grooming-sync
The grooming-sync page passed the 400-word cap when epic #84 added sprints made in Raiden, so the sync source pick moved here with its two invariants. The pick is its own concept, because the sprint write reads the recorded source to decide whether a lead may create a sprint, without running a sync. The source is picked once and kept, because goals and assignments key on sprint identity, and a source that changed between loads or between leads would leave them behind.

### 2026-11-29 — #149 — Reciprocal link from project-iteration-write
The iteration write takes its project and iteration field only from the recorded sync source, which project-iteration-write records.

### 2026-12-05 — #206 — Reciprocal link from backlog-project
The backlog lists the recorded sprint project's open issues whenever a sync source is recorded, which backlog-project records. The pick itself is unchanged.

### 2026-12-06 — #214 — A sprint create adds an iteration to the recorded source
Epic #214 turns a sprint create in a repository with a recorded sync source from a refusal into an iteration added to that source's field in GitHub. The recorded source is the only project and field the create may change, as it already is for a move. The pick itself is unchanged. The new project-iteration-create page is a neighbour. Refuted alternative: none.

### 2026-12-13 — #291 — A Raiden Project ignores the sync source
On a Raiden Project no GitHub project may be read, so the backend makes no pick and ignores a recorded one. This reverses, for Raiden Projects only, the reason this page keeps a pick: a goal on one of the recorded source's sprints stays stored but stops showing. The recorded source is not deleted, because the switch deletes nothing. Refuted alternative: delete the sync source and leftover synced sprints at the switch. The records would be cleaner, but the switch would then delete data and could fail part way.

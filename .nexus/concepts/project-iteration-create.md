---
title: Project Iteration Create
aliases: [iteration create, add iteration, new project sprint, project sprint create, iterations-changed, preservation check]
touches: [raiden-sprints, grooming-sync-source, project-iteration-write, grooming-sync, raiden-github-writes, grooming-sprint-form]
last_updated_by: "#214"
status: active
verification: verified
---

# Project Iteration Create

In a repository with a recorded sync source, the New sprint form adds an iteration to that source's iteration field in GitHub, as the signed-in lead. Every earlier iteration keeps its identity, name, dates and issues. The new sprint's band appears in date order without a reload.

## How It Works

The page sends the same sprint request with the same fields whether or not a sync source is recorded. The backend checks the role and reads the recorded source. With a source, it adds an iteration. With none, it makes a Raiden sprint.

GitHub adds an iteration only by replacing the field's whole list. So the backend reads the list fresh from GitHub, current and completed iterations both, in the same request. It sends the list back with every identity, name, start and length unchanged, and one new entry with no identity. The new dates are sent as entered, with no overlap check.

After the replace, the backend compares GitHub's returned list with the list it read. If an earlier iteration is missing or changed, or exactly one new iteration does not appear, the save names a fixed cause, logs an error with no names, and records no sprint. Raiden takes no lock.

When the check passes, the backend writes the new iteration as a synced sprint record, the same record the next sync would write, and returns it. The lead can move an issue into the new band before any reload, and moves already made stay in place.

## Key Invariants

1. A sprint create writes only to the project and iteration field of the recorded sync source. Nothing the page sends can name another project, field or iteration.
2. The replacement list holds every earlier iteration, current or completed, with its identity, name, start and length unchanged.
3. A failed check after the replace records no sprint and names a fixed cause that tells the lead to check GitHub before saving again.
4. Once GitHub has accepted a list that passes the check, the answer is success, even when Raiden's record write fails.
5. The create uses the lead's token, never the App's own access, and the page never shows GitHub's error text.

## Integration Points

- [raiden-sprints](raiden-sprints.md) — the same sprint request makes a Raiden sprint when no sync source is recorded, under the same form and input rules.
- [grooming-sync-source](grooming-sync-source.md) — the recorded source names the only project and iteration field this create may change.
- [project-iteration-write](project-iteration-write.md) — a refusal reuses the move's fixed project write cause, because the permission and the access are the same.
- [grooming-sync](grooming-sync.md) — the create writes the same synced sprint record the next sync would write, so that sync finds nothing to change.
- [raiden-github-writes](raiden-github-writes.md) — adding an iteration is one of Raiden's five GitHub writes.
- [grooming-sprint-form](grooming-sprint-form.md) — the New sprint form sends this create with the same fields it sends for a Raiden sprint.

## Decision Log

### 2026-12-06 — #214 — A sprint create adds an iteration when a sync source is recorded
Epic #214 lets a lead create a sprint in the linked project without leaving Grooming. The existing sprint request branches on the recorded sync source, because the backend already reads it on every create and the page's copy can be one load old. A linked project with no iteration field has no recorded source, so it keeps Raiden sprints. The list is read fresh from GitHub, because Raiden's records are only as fresh as the last sync, and a list built from them would revert or delete iterations changed in GitHub since. Completed iterations are included, or the replace deletes them. The check after the replace is the only way to notice a lost change, because GitHub offers no conditional update on the field. An iteration added in GitHub between the read and the write still goes unreported, and the lead accepted that risk. The trial on a scratch project, meant to show that GitHub keeps identities and issues, was deferred until after merge. Refuted alternative: a separate request for project sprints, chosen by the page. A stale page could send the wrong kind, and the backend would still have to check and refuse.

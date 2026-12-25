---
title: Grooming Sync
aliases: [sprint sync, milestone sync, synced records]
touches: [grooming-sprint-bands, github-client, github-sign-in, sprint-goals, grooming-sprint-assignments, raiden-sprints, grooming-sync-source, grooming-band-order, backlog-project, grooming-milestone-create, project-iteration-create, sprint-objectives, objective-limit, roadmap-timeline, milestone-sprint-placement, raiden-project, sprint-milestone-choice, all-projects-load, raiden-records, active-sprint-page]
last_updated_by: "#363"
status: active
verification: verified
---

# Grooming Sync

When Grooming, the Timeline or the Active Sprint page opens, Raiden's backend reads the repository's milestones and sprints from GitHub as the signed-in lead, updates Raiden's own records of them, and returns every planning record for the repository. Daily updates are not in the answer. Raiden owns these records. The sync writes nothing to GitHub. A milestone or sprint created from Grooming is recorded in the same synced form the sync would write.

## How It Works

The browser sends the lead's token and the repository's owner and name to the backend. The backend refuses an unknown origin or a request with no token before it reads anything. It reads GitHub with the token, so it sees only what the lead can see, and it drops the token when the request ends.

Milestones are every milestone, open and closed. A closed milestone's record keeps the moment GitHub closed it, and an open or reopened milestone's record keeps none. Synced sprints are every active and completed iteration of one iteration field on one linked project. Sprints a lead makes in Raiden are kept beside them, marked Raiden-owned, and a sync never changes them.

That project and field are the sync source, which grooming-sync-source picks and keeps.

On a Raiden Project, the sync reads no linked project, changes no sprint record or sync source, and syncs milestones only.

A sync updates renamed or re-dated items in place and deletes items GitHub no longer has. It answers only after every write succeeded. The answer also carries every sprint goal record, every sprint's ranked objectives, the repository's objective limit, every saved band order, every sprint's saved milestone choice, the caller's may-edit flag, the backlog project, the owner type and the planning choice.

## Key Invariants

1. The backend never stores, logs or returns the token, and sends it only to GitHub's API.
2. When GitHub refuses the caller for the repository, no record of that repository is read or written.
3. A sync creates, changes or deletes only records marked as synced. It never touches a Raiden-owned record or a record keyed to a sprint or an issue.
4. ~~A repository's records stay reachable after a rename or a transfer.~~ Moved to raiden-records.
5. A sync sends no write request to GitHub.

## Integration Points

- [grooming-sprint-bands](grooming-sprint-bands.md) — the band view shows bands only after this sync succeeded, and draws its bands and milestone headers from the returned records.
- [github-client](github-client.md) — the sync request goes through the shared client to the team's configured backend, with the token and the same renewal and failure kinds.
- [github-sign-in](github-sign-in.md) — the backend reads GitHub with the token the sign-in issued, and the App's organization Projects permission lets it read organization projects.
- [sprint-goals](sprint-goals.md) — the answer carries every goal record and the may-edit flag, and a sync never changes a goal.
- [grooming-sprint-assignments](grooming-sprint-assignments.md) — the answer carries every sprint assignment of the repository, and a sync never changes one.
- [raiden-sprints](raiden-sprints.md) — the answer carries Raiden sprints beside synced ones, and the recorded sync source decides whether a create makes one or adds an iteration.
- [grooming-sync-source](grooming-sync-source.md) — the sync reads sprints from the recorded source, and keeps its records unchanged when the lead cannot read it.
- [grooming-band-order](grooming-band-order.md) — the answer carries every saved band order, and a sync never changes or deletes one.
- [backlog-project](backlog-project.md) — the answer names the project the backlog lists, picked in the same pass from the linked projects the sync already reads.
- [grooming-milestone-create](grooming-milestone-create.md) — a created milestone is written in the same synced form, so the next sync finds nothing to change.
- [project-iteration-create](project-iteration-create.md) — a created iteration is written as the same synced sprint record, so the next sync finds nothing to change.
- [sprint-objectives](sprint-objectives.md) — the answer carries every sprint's objective list in rank order, and a sync never changes one.
- [objective-limit](objective-limit.md) — the answer carries the repository's objective limit, or 3 when none is saved, and a sync never changes it.
- [roadmap-timeline](roadmap-timeline.md) — the Timeline runs this same sync each time it opens and shows the milestones, sprints, goals and objectives from its answer.
- [milestone-sprint-placement](milestone-sprint-placement.md) — the answer carries each closed milestone's close moment, which the placement rule reads as the close day.
- [raiden-project](raiden-project.md) — the sync reads the planning choice before any project step, and on a Raiden Project syncs milestones only.
- [sprint-milestone-choice](sprint-milestone-choice.md) — the answer carries every saved milestone choice, and a sync never changes or deletes one.
- [all-projects-load](all-projects-load.md) — All Projects runs the same sync for each discovered repository.
- [raiden-records](raiden-records.md) — the sync works only in the repository's planning partition, and changes only the records marked as synced.
- [active-sprint-page](active-sprint-page.md) — the Active Sprint page runs this same sync before it reads the sprint's issues.

## Decision Log

### 2026-11-28 — #81 — The backend syncs milestones and sprints into Raiden's own records, as the signed-in lead
The records are shared by the whole team, so the backend must read them from GitHub itself, because data a browser posts could be forged. Later epics write goals and assignments, and only a GitHub read with the caller's token confirms who is calling. Records are keyed by the repository's permanent identity so a rename or transfer keeps them. The sync source is picked once and kept, because goals and assignments key on sprint identity and a source that changed between loads or between leads would leave them behind. A removed item is deleted, so Raiden's synced records match GitHub. A failed backend request keeps its failure kind and adds a reason from a fixed list, so an unreadable project is named apart from an unreadable repository. Refuted alternative: the browser reads milestones and iterations itself and posts them to the backend. It keeps the token in the browser, but the backend could not tell real data from forged data, so any browser could overwrite the team's records.

### 2026-11-28 — #82 — The sync answer carries the goals and the may-edit flag
The page reads sprint goals only from the sync's answer, which already returns the whole partition, so there is no separate goal read and no extra failure path. The may-edit flag comes from the caller's role in the repository read the sync already makes, so the page adds no request. Goal records are keyed to sprints, so invariant 3 already keeps a sync from touching them. The sprint-goals page names this page as a neighbour, so this page names it back. Refuted alternative: a separate goal read when Grooming opens. It keeps the sync unchanged, but it adds a request and a failure path with no benefit.

### 2026-11-28 — #83 — Reciprocal link from grooming-sprint-assignments
The sync's answer now also carries every sprint assignment for the repository, which grooming-sprint-assignments records. Invariant 3 already keeps the sync away from records keyed to an issue.

### 2026-11-28 — #127 — The sync answer names the sprint field
The progress read needs the sprint field's name to ask GitHub for only the current sprint's items. The sync already reads that field from GitHub, so its answer now also carries the field's name. The name comes from that live read each time and is never stored, so a renamed field causes no write. Refuted alternative: the browser reads the field name before the progress read. It needs no backend change, but it adds one request before every progress read.

### 2026-11-28 — #84 — Sprints made in Raiden sit beside synced sprints
Epic #84 lets a lead create sprints in Raiden when no linked project supplies them. A Raiden sprint is the same kind of sprint record, kept in the same partition and marked Raiden-owned, so this page no longer says that every sprint is an iteration of the linked project. Invariant 3 already keeps a sync away from Raiden-owned records, so a sync never changes or deletes a Raiden sprint. The summary no longer says GitHub is the source of every record. With the rewritten sentence the page passed the 400-word cap, so the sync source pick, with invariants 5 and 6, moved to the new grooming-sync-source page, and invariant 7 is now invariant 5. The new raiden-sprints and grooming-sync-source pages name this page as a neighbour, so this page names them back. Refuted alternative: a separate kind of record for Raiden sprints, kept apart from the sync by its key. It lost because every reader of sprint records would have to learn a second kind of sprint.

### 2026-11-29 — #149 — The answer carries every saved band order
Epic #149 saves the order of every band that is not a project sprint in the repository's records. The sync returns those order records with the rest, so each band starts from its saved order, and a sync never changes or deletes one, as it treats goals and assignments. The App's organization Projects permission is now read and write, so the github-sign-in bullet no longer calls it read-only. The new grooming-band-order page is a neighbour. Refuted alternative: none.

### 2026-12-05 — #206 — The answer names the backlog project
The sync already reads the linked projects and the recorded sprint project, so the backend picks the backlog project in the same pass and returns it, or "none". One rule in one place keeps the backlog and the bands on the same project. The new backlog-project page is a neighbour. Refuted alternative: the page picks the project from the linked projects itself. It lost because the page cannot see the recorded sprint project.

### 2026-12-06 — #214 — A create writes the same synced record the sync would write
Epic #214 lets a lead create a GitHub milestone and a project iteration from Grooming. After GitHub accepts, the backend writes the new item as a synced record in exactly the form this sync writes. A move into a new sprint needs a sprint record Raiden holds, and an identical record means the next sync finds nothing to change, so Raiden keeps no copy that differs from GitHub. The sync itself still writes nothing to GitHub. The grooming-milestone-create and project-iteration-create pages are neighbours. Refuted alternative: run a full sync inside each create. It keeps the sync as the only writer of synced records, but adds every sync read to each create.

### 2026-12-11 — #263 — The answer carries the objectives and the objective limit
Grooming needs every sprint's objectives and the repository's limit when it opens. They ride on the sync answer, so there is no extra request and no extra failure path, which is the reasoning recorded for goals in #82. A sync never creates, changes or deletes an objective list or the limit. Trade-off: the answer grows with every sprint's objectives, past sprints included.

### 2026-12-11 — #264 — The sync reads each milestone's close moment, and the Timeline runs the same sync
The Timeline shows when a delivered milestone closed, and nothing read that before. The sync already reads every closed milestone, so the close moment adds a field, not a request. It is kept on the synced record and compared on each sync like the title and due date, so the first sync after deployment fills every closed record, and a created milestone is written with none. The record keeps the moment, not a day, because the page shows the close date as a local day and a stored day could not be converted back. The Timeline runs this sync when it opens, so the summary no longer names only Grooming. The new roadmap-timeline and milestone-sprint-placement pages are neighbours. Trade-off: the first sync after deployment rewrites every closed milestone record once. Refuted alternative: the Timeline reads close dates from GitHub itself. It needs no backend change, but it adds a second read and a failure path on load with no benefit.

### 2026-12-13 — #291 — Raiden Project skips every project step
A repository on a Raiden Project must cause no GitHub project traffic, and a page opened before the switch does not know about the choice, so the backend decides. The identity read is now its own request, so the sync knows the choice before it asks for linked projects, and GitHub's refusal of a personal repository's project list no longer hides the identity. Skipping the sprint step removes the only path that could delete a sprint. Refuted alternative: block project requests in the browser's shared GitHub connection. It would not cover the backend's own project reads and writes, and an older page would not have the check.

### 2026-12-14 — #311 — Saved milestone choices ride in the answer, in records the sync never touches
A lead's milestone choice for a sprint is kept in one record per sprint. The sync reconciles only the sprint, milestone and source prefixes, so this record is never rewritten or deleted, and invariant 3 holds. The answer lists the choices as placements. Trade-off: a choice stays stored after its sprint is deleted in GitHub, and the answer grows by one record per dragged sprint. Refuted alternative: keep the choice on the sprint's own record. It needs no new kind of record. It lost because the sync replaces those records whole, so one mistake there would erase the lead's plan.

### 2026-12-19 — #337 — Reciprocal link from all-projects-load
The all-projects-load page names this page as a neighbour, so this page names it back.

### 2026-12-24 — #362 — The sync leaves daily updates alone, and record storage moved to raiden-records
Daily updates are kept in a second partition for each repository, which the sync never reads or writes. The sync answers with the whole planning partition, so updates stored there would slow every Grooming load as they grow. The added rule pushed this page past the word cap. How Raiden's records are partitioned, keyed and marked moved to the new raiden-records page. Refuted alternative: keep updates in the planning partition, which gives one place per repository but makes every planning request read them.

### 2026-12-25 — #363 — The Active Sprint page runs the same sync
The sync must answer first, because it says whether a GitHub project may be read at all. Refuted alternative: reuse the answer Grooming already loaded, which can be old.

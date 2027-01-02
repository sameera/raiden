---
title: All Projects Load
aliases: [all projects discovery, sprint-records check, sprint records check, origin grouping, loaded N of M]
touches: [all-projects-view, web-repository-picker, github-client, grooming-sync, backlog-project, live-backlog, picker-excluded-projects, all-projects-moves, all-projects-active-sprint]
last_updated_by: "#458"
status: active
verification: verified
---

# All Projects Load

All Projects finds the person's repositories that already have sprint records in Raiden, then loads each one with the same reads its own page uses, Grooming or Active Sprint. Repositories that use the same backlog project form one origin. A repository the person cannot read on GitHub never shows, not even by name.

## How It Works

The load waits for a complete list of the repositories the person can reach. The web view sends that list to the backend's sprint-records check. The backend asks GitHub, as the person and up to 100 repositories per request, to confirm each one. It reads Raiden's records only for confirmed repositories. It answers with those that hold a sprint record their own page would show. The check writes nothing. A repository nobody has opened in Grooming has no records, so it is not included.

Each answered repository then runs the existing Grooming sync. The origin is the backlog project the sync names, or else the repository. One origin is read once, through one repository. On Grooming it is the lead repository, the first member in owner/name order. On Active Sprint it is the first member in that order whose updates the person may read. Its backlog, sprint values, sprints and row order come from that repository. A repository whose sync shows no sprint is dropped.

At most four repositories load at once. The view shows "loaded N of M" until every repository has answered, then shows everything together. A repository GitHub refuses is dropped silently. A repository that fails for another reason is named in a note, and its Try again reloads only the failed repositories. Active Sprint has an exception, which all-projects-active-sprint gives. The load saves no copy and reads none.

## Key Invariants

1. Only repositories GitHub confirmed for the signed-in person are looked up in Raiden's records or named in the view.
2. On Grooming, each origin's sprints and issues come from the same sync and reads as its own Grooming page.
3. An issue that a shared backlog project lists appears once in that origin.
4. No more than four repositories load at the same time.
5. When no reachable repository has sprint records, the page says so and tells the lead to open one in Grooming first.

## Integration Points

- [all-projects-view](all-projects-view.md) — the load returns the origins the view draws, its progress count and the failed repositories.
- [web-repository-picker](web-repository-picker.md) — discovery starts only from the picker's complete reachable list, never a kept or failed one.
- [github-client](github-client.md) — every GitHub read in the load goes through the shared client as the signed-in person.
- [grooming-sync](grooming-sync.md) — each discovered repository runs the same sync its own Grooming page runs.
- [backlog-project](backlog-project.md) — the backlog project the sync names decides the origin, and repositories sharing it form one origin.
- [live-backlog](live-backlog.md) — on Grooming, each origin's backlog and sprint values come from the live backlog's reads, once per origin.
- [picker-excluded-projects](picker-excluded-projects.md) — the load receives the full reachable list, so repositories excluded from the picker still take part.
- [all-projects-moves](all-projects-moves.md) — moves use the lead repository, sprints and rights the load gave each origin, and a retry keeps the moves already made.
- [all-projects-active-sprint](all-projects-active-sprint.md) — that page uses this load's rules with its own reads, reading repository and retry, and explains some failed repositories instead of naming them.

## Decision Log

### 2026-12-19 — #337 — Discover through a backend check confirmed with GitHub, and load each origin with Grooming's own reads
The web view sends the reachable list to a backend check that confirms each repository with GitHub as the person, in aliased batches of up to 100, and reads only confirmed partitions. Names then come only from GitHub reads made as the person, and no caller can ask whether an arbitrary repository has records. Each repository runs the same fresh sync and reads as its own page, so each origin matches that page by construction. Repositories naming the same backlog project are read once through a lead repository, which halves the cost and keeps each issue once. Loading is bounded to four at once and shown all together, so bands do not shift while the lead reads, which is the layout shift #155 rejected. Refuted alternatives: scan the whole table for partitions with sprints, which reads every team's records and handles identities the person may not be allowed to know; read stored partitions with no sync, which shows sprints a visit to the repository's own page would correct; load each repository fully and remove duplicates, which reads a shared project once per repository; show each origin as it lands, which moves bands while the lead reads.

### 2026-12-24 — #351 — Reciprocal link from picker-excluded-projects
The picker-excluded-projects page names this page as a neighbour, so this page names it back.

### 2026-12-27 — #432 — Reciprocal link from all-projects-moves
The new all-projects-moves page names this page as a neighbour, so this page names it back.

### 2027-01-02 — #458 — Active Sprint uses the same rules with its own reads
Both All Projects pages must cover the same projects, so finding, dropping, grouping, naming and ordering have one set of rules. Each page adds its own read of a project and its own choice of repository. A fault in the shared rules breaks both pages. Refuted alternative: a separate load for Active Sprint. It could not disturb Grooming, but one copy of the rules could change without the other.

- **Lead repository:** this reverses, for Active Sprint, the #337 reasoning that one lead repository serves each origin. The person may not be allowed to read the lead's updates while another repository of the project allows it.
- **Failed repositories:** Active Sprint does not name a public repository whose sync failed and where the person is not a member. It gets its own section with the explanation. The all-projects-active-sprint page holds that rule, and the rule that a section matches its reading repository's own page, because they would take this page past its word cap.

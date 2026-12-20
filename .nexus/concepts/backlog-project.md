---
title: Backlog Project
aliases: [backlog project, project read, linked project backlog, repository read fallback, backlog source]
touches: [live-backlog, grooming-sync, grooming-sync-source, raiden-project, all-projects-load]
last_updated_by: "#337"
status: active
verification: verified
---

# Backlog Project

The backlog project is the linked GitHub project whose open issues the Grooming backlog lists. The backend names it in the sync answer, and the page never picks a project itself. When the answer names no project, the backlog lists the repository's open issues as before.

## How It Works

In the sync pass, the backend takes the recorded sprint project when one exists. Otherwise it takes the earliest-created linked project the lead can read. Otherwise it names none.

The backlog load waits for the sync answer. A named project leads to the project read. An answer of "none" leads to the repository search. A failed sync never leads to the repository search, and the backlog shows the sync's failure instead.

The project read pages through every item of the project, as the signed-in lead, with no cap. It keeps each item whose content is an open issue, from any repository. Draft items, pull requests and closed issues are dropped. An item whose issue the lead cannot read is left out and counted in the backlog's "not shown" note. A failed page fails the whole load.

GitHub leaves projects the lead cannot read out of the linked list. So the recorded sprint project is the only hidden project Raiden can report, through the sync's existing "cannot read the project" failure.

## Key Invariants

1. Only the sync answer decides the backlog project.
2. With several linked projects, the backlog project is the project that supplies sprints in the same load.
3. With a project named, every open issue among its items appears, and no issue outside its items appears.
4. A failed sync never produces a repository backlog.
5. A project read that fails on any page shows a failure and no partial list.
6. An item the lead cannot read is never listed, and it is counted as not shown.

## Integration Points

- [live-backlog](live-backlog.md) — the backlog load lists the backlog project's open issues, or the repository's when the answer names none.
- [grooming-sync](grooming-sync.md) — the sync answer names the backlog project, and a failed sync fails the backlog.
- [grooming-sync-source](grooming-sync-source.md) — the recorded sprint project is the backlog project whenever one is recorded.
- [raiden-project](raiden-project.md) — a Raiden Project's sync names no backlog project, and the browser starts no early project read from a remembered answer.
- [all-projects-load](all-projects-load.md) — the backlog project the sync names decides an All Projects origin.

## Decision Log

### 2026-12-05 — #206 — The backend names the backlog project, and the backlog lists its open issues
A team that plans in a GitHub project now grooms the same issues its project board shows. The backend picks the project, because only the backend sees the recorded sprint project, and a second rule on the page would disagree whenever that project is not the earliest one. The backlog falls back to the repository search only on "none", because falling back on a failed sync would quietly list issues outside the project. The read keeps every item and filters to open issues in Raiden, because GitHub's own item filter is unproven and a wrong filter drops items silently. Unreadable items are counted so the backlog never looks complete when it is not. Refuted alternative: the page reads the linked projects and applies the same rule itself. It saves one wait, but the page cannot see the recorded sprint project, and the one rule would live in two languages that could drift apart.

### 2026-12-13 — #291 — Reciprocal link from raiden-project
A Raiden Project's sync names no backlog project, so its backlog lists the repository's open issues, which raiden-project records. The browser now starts an early backlog read only from a remembered answer that named no project.

### 2026-12-19 — #337 — Reciprocal link from all-projects-load
The all-projects-load page names this page as a neighbour, so this page names it back.

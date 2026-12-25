---
title: Active Sprint Page
aliases: [active sprint, current sprint page, what moved]
touches: [grooming-sync, grooming-sprint-assignments, grooming-issue-sheet, raiden-sidebar, raiden-project, active-sprint-groups, active-sprint-updates]
last_updated_by: "#363"
status: active
verification: verified
---

# Active Sprint Page

The Active Sprint page lists every open and closed issue in the current sprint, in the extension and the web view. It reads everything again at each opening, keeps the answer only in page memory and writes nothing.

## How It Works

The page runs the Grooming sync first. The current sprint includes today's date, and the earliest start wins. With none, the page names the next sprint and its start, or says none is planned.

A sprint from the linked project is read from that project's items, across all its repositories. Closed archived items are included. Any other sprint is read from Raiden's saved assignments. Both apply Grooming's placement rule.

If a request the list needs fails, the page shows one cause, Try again and no issues. An issue GitHub reports but will not show is left out and counted. Updates and pull requests load after the list, and each can fail and be retried alone.

A plain click opens the issue sheet over the page, without its sprint button. Ctrl+Click opens GitHub. A signed-out person sees a sign-in note.

## Key Invariants

1. An open issue is on the page exactly when Grooming, loaded at the same moment, places it in the current sprint.
2. The page lists each issue GitHub shows the person exactly once, with no limit on their number.
3. A failed list read shows no partial list.
4. The page changes no issue, sprint or update, in GitHub or in Raiden.
5. An answer for an earlier repository, person or attempt never shows.
6. On a Raiden Project the page sends no GitHub project request.

## Integration Points

- [grooming-sync](grooming-sync.md) — each load runs this sync for the sprints, saved assignments, saved orders and sync source.
- [grooming-sprint-assignments](grooming-sprint-assignments.md) — the page places issues by this rule, and reads a Raiden sprint's issues from the saved assignments.
- [grooming-issue-sheet](grooming-issue-sheet.md) — a plain click opens the sheet over the page, with this page's sprint data and no right to edit.
- [raiden-sidebar](raiden-sidebar.md) — the Active Sprint item sits under Grooming and selects this page.
- [raiden-project](raiden-project.md) — on a Raiden Project the sprint is read from saved assignments, with no GitHub project request.
- [active-sprint-groups](active-sprint-groups.md) — the listed issues show under their epics with status badges.
- [active-sprint-updates](active-sprint-updates.md) — each listed issue shows its latest saved update, read after the list.

## Decision Log

### 2026-12-25 — #363 — A separate, read-only load of the whole current sprint
A lead had to ask each person what moved. The page has its own load, because Grooming's holds open issues only, stops at 1,000 without a project and can be served from an old saved copy. Refuted alternative: reuse Grooming's issues and read only the closed ones. An issue closed between the two reads could be missing or appear twice.

- **Reading a sprint:** both ways ask only for the sprint's issues, so GitHub's search limit of 1,000 never applies. Archived closed items are read, because some teams archive finished work automatically. The open and archived items come in one read. Refuted alternative: search the repository for closed issues, which becomes incomplete as they grow.
- **Failures:** a partial list looks complete. A hidden issue is counted, not treated as a failure, or a lead without access to one repository could never open the page. Refuted alternative: fail the load on a hidden issue. A hidden parent above a sprint issue ends the chain and is not counted.
- **Hidden items:** when GitHub's sprint filter cannot be used, only a hidden item whose sprint is the current one counts. A hidden item is skipped as a pull request only when GitHub says it is one, so an unreadable one may still be counted.
- **Issue sheet:** it opens over the list at every width. Refuted alternative: its own column, whose rule depends on Grooming's bands and side sheet. The page hands the sheet its sprint data as Grooming does, without the right to edit.

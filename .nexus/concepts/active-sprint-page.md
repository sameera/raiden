---
title: Active Sprint Page
aliases: [active sprint, current sprint page, what moved]
touches: [grooming-sync, grooming-sprint-assignments, grooming-issue-sheet, raiden-sidebar, raiden-project, active-sprint-groups, active-sprint-updates, daily-update-access]
last_updated_by: "#408"
status: active
verification: verified
---

# Active Sprint Page

The Active Sprint page lists every open and closed issue in the current sprint, in the extension and the web view. It reads everything again at each opening, keeps the answer only in page memory and writes nothing.

## How It Works

The page runs the Grooming sync and, at the same time, asks Raiden whether the person may read updates on the chosen repository. A person who is not a member of a public repository sees an explanation in place of the page's content.

The current sprint includes today's date, and the earliest start wins. With none, the page names the next sprint and its start, or says none is planned.

A sprint from the linked project is read from that project's items, across all its repositories. Closed archived items are included. Any other sprint is read from Raiden's saved assignments. Both apply Grooming's placement rule.

If a request the list needs fails, the page shows one cause, Try again and no issues. An issue GitHub reports but will not show is left out and counted. Updates and pull requests load after the list, and each can fail and be retried alone.

A plain click opens the issue sheet over the page, without its sprint button. Ctrl+Click opens GitHub. A signed-out person sees a sign-in note.

## Key Invariants

1. For a person who may see the page, an open issue is on it exactly when Grooming, loaded at the same moment, places it in the current sprint.
2. For that person, the page lists each issue GitHub shows them exactly once, with no limit on their number.
3. A failed list read shows no partial list.
4. The page changes no issue, sprint or update, in GitHub or in Raiden.
5. An answer for an earlier repository, person or attempt never shows.
6. On a Raiden Project the page sends no GitHub project request.
7. No issue or sprint shows until Raiden has answered that the person may read updates on the chosen repository. The "not a member" answer wins over any other failure.

## Integration Points

- [grooming-sync](grooming-sync.md) — each load runs this sync for the sprints, saved assignments, saved orders and sync source.
- [grooming-sprint-assignments](grooming-sprint-assignments.md) — the page places issues by this rule, and reads a Raiden sprint's issues from the saved assignments.
- [grooming-issue-sheet](grooming-issue-sheet.md) — a plain click opens the sheet over the page, with this page's sprint data and no right to edit.
- [raiden-sidebar](raiden-sidebar.md) — the Active Sprint item sits under Grooming and selects this page.
- [raiden-project](raiden-project.md) — on a Raiden Project the sprint is read from saved assignments, with no GitHub project request.
- [active-sprint-groups](active-sprint-groups.md) — the listed issues show under their epics with status badges.
- [active-sprint-updates](active-sprint-updates.md) — each listed issue and each epic heading shows its latest saved update, read after the list.
- [daily-update-access](daily-update-access.md) — each load asks this rule whether the person may see the page.

## Decision Log

### 2026-12-25 — #363 — A separate, read-only load of the whole current sprint
A lead had to ask each person what moved. The page has its own load, because Grooming's holds open issues only, stops at 1,000 without a project and can be served from an old saved copy. Refuted alternative: reuse Grooming's issues and read only the closed ones. An issue closed between the two reads could be missing or appear twice.

- **Reading a sprint:** both ways ask only for the sprint's issues, so GitHub's search limit of 1,000 never applies. Archived closed items are read, because some teams archive finished work automatically. The open and archived items come in one read. Refuted alternative: search the repository for closed issues, which becomes incomplete as they grow.
- **Failures:** a partial list looks complete. A hidden issue is counted, not treated as a failure, or a lead without access to one repository could never open the page. Refuted alternative: fail the load on a hidden issue. A hidden parent above a sprint issue ends the chain and is not counted.
- **Hidden items:** when GitHub's sprint filter cannot be used, only a hidden item whose sprint is the current one counts. A hidden item is skipped as a pull request only when GitHub says it is one, so an unreadable one may still be counted.
- **Issue sheet:** it opens over the list at every width. Refuted alternative: its own column, whose rule depends on Grooming's bands and side sheet. The page hands the sheet its sprint data as Grooming does, without the right to edit.

### 2026-12-25 — #393 — The page asks whether the person may read updates before it shows anything
On a public repository only members may see the page. It asks on every load, so the explanation also shows when no sprint is current, the sprint is empty or the sprint cannot be loaded. The question uses the updates request that the page already has, so the role rule stays in the backend. Refuted alternative: a mark in the Grooming sync's answer. For a stranger the sync often fails first, on a private linked project, and a failed sync carries no mark.

- **Order:** the question and the sync go out together, which adds little waiting. The sync no longer runs before everything else.
- **Other failures:** if the question fails for another reason, the page shows a failure and Try again, and no list. When the sync failed too, the page names the sync's cause.
- **Accepted costs:** each load sends one more request to Raiden and one more to GitHub. The explanation has no Try again, so a person who has just been given a role opens the page again.

### 2026-12-26 — #408 — The updates read also covers epics outside the sprint
The list already knows the epic above each issue, so GitHub gets no new request. Raiden gets one more request only when an outside epic's repository is new to the read or a batch is full. Refuted alternative: read updates for the sprint's issues only, which hides a report saved on an epic whose stories are in the sprint.

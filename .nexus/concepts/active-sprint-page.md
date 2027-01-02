---
title: Active Sprint Page
aliases: [active sprint, current sprint page, what moved]
touches: [grooming-sync, grooming-sprint-assignments, grooming-issue-sheet, raiden-sidebar, raiden-project, active-sprint-groups, active-sprint-updates, daily-update-access, active-sprint-carry-over, all-projects-active-sprint]
last_updated_by: "#472"
status: active
verification: verified
---

# Active Sprint Page

The Active Sprint page lists every open and closed issue in the current sprint, and every open issue whose sprint ended before today, in the extension and the web view. It reads everything again at each opening, keeps the answer only in page memory and writes nothing.

## How It Works

The page runs the Grooming sync and, at the same time, asks Raiden whether the person may read updates on the chosen repository. A person who is not a member of a public repository sees an explanation in place of the page's content.

The current sprint includes today's date, and the earliest start wins. With none, the page names the next sprint and its start, or says none is planned, and still shows the carry-over section below.

A current sprint from the linked project is read from that project's items, across all its repositories, closed archived items included. Any other current sprint is read from Raiden's saved assignments.

If a request the list needs fails, the page shows one cause, Try again and no issues. An issue GitHub reports but will not show is left out and counted. Updates and pull requests load after the list, and each can fail and be retried alone.

Ctrl+Clicking an issue opens GitHub. A signed-out person sees a sign-in note.

## Key Invariants

1. For a person who may see the page, an open issue is on it exactly when Grooming, loaded at the same moment, places it in the current sprint or in a sprint that ended before today.
2. For that person, the page for one repository, or each section under All Projects, lists each issue GitHub shows them exactly once, with no limit on their number. Only a heading can repeat: an epic's or initiative's, once in the carry-over section and once among the current issues, and an initiative's when other groups stand between its epics.
3. A failed list read shows no partial list.
4. The page changes no issue, sprint or update, in GitHub or in Raiden.
5. An answer for an earlier repository, person or attempt never shows.
6. On a Raiden Project the page sends no GitHub project request.
7. No issue or sprint shows until Raiden has answered that the person may read updates on the chosen repository. The "not a member" answer wins over any other failure for one repository.

## Integration Points

- [grooming-sync](grooming-sync.md) — each load runs this sync for the sprints, saved assignments, saved orders and sync source.
- [grooming-sprint-assignments](grooming-sprint-assignments.md) — the page places issues by this rule, and reads a Raiden sprint's issues from the saved assignments, except an ended one when a linked project supplies sprints.
- [grooming-issue-sheet](grooming-issue-sheet.md) — a plain click opens the sheet over the page, with this page's sprint data, no sprint button and no right to edit.
- [raiden-sidebar](raiden-sidebar.md) — the Active Sprint item sits under Grooming and selects this page.
- [raiden-project](raiden-project.md) — on a Raiden Project the sprint is read from saved assignments, with no GitHub project request.
- [active-sprint-groups](active-sprint-groups.md) — the listed issues show under their epics with status badges.
- [active-sprint-updates](active-sprint-updates.md) — each listed issue, and each epic that heads a group, shows its latest saved update once, read after the list.
- [daily-update-access](daily-update-access.md) — each load asks this rule whether the person may see the page.
- [active-sprint-carry-over](active-sprint-carry-over.md) — open issues from ended sprints show in a section at the top of this page, and that page says how they are read, counted and marked.
- [all-projects-active-sprint](all-projects-active-sprint.md) — under All Projects, each section uses this page's reads, list and messages, and that page gives the access rule across a project's repositories.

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

### 2026-12-26 — #414 — The page also lists open work from ended sprints
An unfinished issue dropped off the page when its sprint ended, although the team could still be working on it. The page now lists every open issue that Grooming shows as carried over. This reverses the #363 reasoning that both reads ask only for the sprint's issues. How carried issues are read, counted and marked is in the new active-sprint-carry-over page, because it would take this page past its word limits. Refuted alternative: show the current sprint first and load carried issues afterwards with their own Try again. The page would open sooner, but a list without the late work looks complete.

- **No current sprint:** the message about the next sprint stays, and the carried issues show below it. Refuted alternative: use the latest ended sprint until the next one starts, which names a sprint that is over and leaves out older work.
- **Empty sprint:** the page says that there is nothing to show only when it lists nothing at all.
- **Repeated initiative heading:** groups sort by badge and number, so an initiative's heading can show again further down. It labels the epics below it, and its updates show once. This was already so for current initiatives, and invariant 2 now says it.

### 2027-01-02 — #458 — The page's parts also serve the sections of All Projects
All Projects now shows a section for each project, built from this page's reads, list and messages. This page's own behaviour for one repository does not change. Refuted alternative: show this whole page once for each repository, which would repeat a shared project.

- **Listing once:** invariant 2 now covers each section alone, because an issue that two projects list shows in both sections. This narrows the #363 reasoning that the page lists an issue once.
- **Not a member:** invariant 7 now limits to one repository the #393 reasoning that this answer wins over any other failure. Under All Projects, a yes from another repository of the project, or a failed question, comes before it. The all-projects-active-sprint page holds that order and the rule for which repository must answer, because they would take this page past its word cap.

### 2027-01-02 — #472 — Carried-over issues show above the current sprint's
The page lists the same issues as before, each once. Only their place changes: the carried-over issues now have a section at the top. An epic with work in both places therefore has two headings, which invariant 2 now allows. This reverses the #414 choice to keep each epic in one place. Given up: an epic's heading shows once on the page. Refuted alternative: leave carried issues inside the epic groups, where a lead must look through every group to see the late work.

- **No current sprint:** the message about the next sprint stays first, and the section shows below it.
- **Moved text:** the sentence about a plain click opening the issue sheet without its sprint button now stands only in the grooming-issue-sheet line under Integration Points. That line already said most of it, and the longer invariant 2 would otherwise take this page past its word cap.

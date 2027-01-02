---
title: Active Sprint Updates
aliases: [latest update, last change, collapsed group update]
touches: [active-sprint-page, active-sprint-groups, daily-update-reading, daily-update-access, active-sprint-update-requests, all-projects-active-sprint]
last_updated_by: "#472"
status: active
verification: verified
---

# Active Sprint Updates

Each issue and epic on the Active Sprint page shows its latest day's saved updates, one for each engineer, in the engineer's own words as plain text. Whether it asks for a missing or late update is a separate rule.

## How It Works

Each entry shows the engineer's saved GitHub name, any Blocked mark and the time Raiden received it, in the lead's time zone. An update with no save time shows its date only. An update dated one or two days ahead counts as today's, and one dated further ahead waits.

When every shown entry is no change, the row also shows the last change, or says none has been reported.

Every epic shows its own updates on one heading, in or out of the sprint: among the current issues, if it shows there. A listed initiative does the same. The page reads updates for the listed issues, current and carried over, and for the epics that head them without being listed, in one read. Both follow the same rules when a repository refuses or a read fails.

A collapsed group shows one update from its rows: the latest day, then a change before a no change, then the lowest issue number, then the engineer's name. With none to show, the group says nothing about its rows, except that a refused row gives "Updates are not shown".

## Key Invariants

1. The words shown match the saved words exactly, and nothing in them runs, formats the page or becomes a link.
2. A save time never decides which updates show or which one a collapsed group picks.
3. ~~A closed issue or epic is never flagged.~~ Moved to active-sprint-update-requests.
4. ~~Nothing is flagged or said to have no updates while updates load, after their read failed, or when the person may not read updates of the issue's repository.~~ Moved to active-sprint-update-requests. An issue or epic whose repository refuses the person says that its updates are not shown.
5. If the updates cannot be read, issues and badges still show, and Try again reads only the updates. If only some repositories refuse the person as not a member, the other updates still show and a note names those repositories.
6. The same saved updates and date give the same collapsed pick on every load.

## Integration Points

- [active-sprint-page](active-sprint-page.md) — updates load after that page's list, and their failure leaves the list in place.
- [active-sprint-groups](active-sprint-groups.md) — one heading of each epic carries the epic's updates, and a collapsed group carries the picked one when there is one.
- [daily-update-reading](daily-update-reading.md) — the words, names, marks and save times come from this read.
- [daily-update-access](daily-update-access.md) — this rule can refuse one repository of the sprint's issues or their epics while the others answer.
- [active-sprint-update-requests](active-sprint-update-requests.md) — those rules decide when a missing or late message shows beside these updates.
- [all-projects-active-sprint](all-projects-active-sprint.md) — each All Projects section shows updates by these rules, and its updates read waits for the section's turn.

## Decision Log

### 2026-12-25 — #363 — The engineer's date picks the updates, and the save time shows freshness
The engineer's date says which day the words are about, so it picks them. Time zones put an engineer at most two dates ahead, and Raiden cannot delete an update, so a mistyped future date waits. Refuted alternative: count every later date as today's, which lets one typing mistake hide real updates.

- **Last change:** it shows only when no shown update is a change, whoever wrote it, including one that the same engineer's later update hid that day. Refuted alternative: a last change for each engineer, which grows with every writer.
- **Collapsed pick:** a late report for an old day cannot replace today's. Updates saved before save times have none, so a fixed order treats all alike. Refuted alternative: newest save time.
- **Shown time:** the save time replaces the engineer's date beside the words. The name is the one stored at the save. Refuted alternative: ask GitHub for current names.
- **Flag:** a daily update is due every 24 hours, and 26 allows two hours' delay. Any engineer's update counts, a no change included. The limit is fixed. Refuted alternative: flag when no update carries today's date, which flags every issue each morning. Ordering reports by receipt time was also refused, because a backfill would replace today's report.

### 2026-12-25 — #393 — A "not a member" refusal hides one repository's updates, not all
A sprint can hold issues from several repositories. This refusal is a lasting fact about one of them, and Try again cannot change it. "No updates yet" would be a false claim about its issues. Any other failure still hides all updates, so a partly loaded page cannot look complete. Refuted alternative: show every request that succeeded, whatever failed elsewhere.

- **Whole repository:** one refused request hides all of that repository's updates, because a role can change between two requests and the note speaks of the whole repository. Refuted alternative: mark only the issues of the refused request.
- **One note:** it gives the repositories and the reason once, and each row says only that its updates are not shown. Refuted alternative: repeat the explanation on each row.
- **Accepted cost:** a collapsed group can miss a newer update that the person may not read.

### 2026-12-26 — #408 — Every epic heading shows its updates, and the messages move to their own page
Engineers now report on the epic, and often only its stories are in the sprint. An update on such an epic did not show at all. The rules for "No updates yet" and "No updates since" moved to active-sprint-update-requests, with invariants 3 and 4, because the new rules would take this page past the word cap.

- **Refusals and failures:** an outside epic's repository follows the rules of #393, and the one note names it even when it holds no sprint issue. One rule for the whole read keeps a partly loaded page from looking complete. Refuted alternative: let a failed read there hide only that heading's updates, which needs a second kind of failure and retry.
- **One list:** the badges, the updates read and the note use the same list of issues and epics, so they cannot drift apart. Refuted alternative: a separate list of outside epics for the updates read.
- **Accepted costs:** a fault in a repository that holds only an epic can hide every update until Try again works. An epic's update may describe stories outside this sprint.

### 2026-12-26 — #414 — Carried issues show updates by the same rules
The page now lists open issues from ended sprints, and their updates come in the same read. One set of listed issues keeps badges, updates and headings from drifting apart. Refuted alternative: none.

### 2027-01-02 — #458 — Reciprocal link from all-projects-active-sprint
The new all-projects-active-sprint page names this page as a neighbour, so this page names it back.

### 2027-01-02 — #472 — An epic with two headings shows its updates once
An epic with current and carried-over issues now has a heading in each place. Its updates show with the heading among the current issues. When the epic shows only in the carry-over section, they show there. Initiatives follow the same rule. Refuted alternative: show the updates on both headings, which repeats the same words on one page and was a reason #414 refused the section.

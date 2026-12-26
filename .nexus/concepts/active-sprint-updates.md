---
title: Active Sprint Updates
aliases: [latest update, last change, no updates since, stale update, collapsed group update]
touches: [active-sprint-page, active-sprint-groups, daily-update-reading, daily-update-access]
last_updated_by: "#393"
status: active
verification: verified
---

# Active Sprint Updates

Each issue on the Active Sprint page shows its latest day's saved updates, one for each engineer, in the engineer's own words as plain text. An open issue with an old update is flagged with "No updates since".

## How It Works

Each entry shows the engineer's saved GitHub name, any Blocked mark and the time Raiden received it, in the lead's time zone. An update with no save time shows its date only. An update dated one or two days ahead counts as today's, and one dated further ahead waits.

When every shown entry is no change, the row also shows the last change, or says none has been reported. An issue with none saved says "No updates yet".

An open issue is flagged when more than 26 weekday hours have passed since the newest save on its latest day. Its updates then sit under "Last update". Weekends in the lead's time zone do not count. An update with no save time counts from the end of its saved date.

A collapsed group shows one update from its rows: the latest day, then a change before a no change, then the lowest issue number, then the engineer's name. With none to show, a refused row gives "Updates are not shown". An epic in the sprint shows its own updates on its heading.

## Key Invariants

1. The words shown match the saved words exactly, and nothing in them runs, formats the page or becomes a link.
2. A save time never decides which updates show or which one a collapsed group picks.
3. A closed issue or epic is never flagged.
4. Nothing is flagged or said to have no updates while updates load, after their read failed, or when the person may not read updates of the issue's repository. Such an issue says that its updates are not shown.
5. If the updates cannot be read, issues and badges still show, and Try again reads only the updates. If only some repositories refuse the person as not a member, the other updates still show and a note names those repositories.
6. The same saved updates and date give the same collapsed pick on every load.

## Integration Points

- [active-sprint-page](active-sprint-page.md) — updates load after that page's list, and their failure leaves the list in place.
- [active-sprint-groups](active-sprint-groups.md) — a group heading carries an in-sprint epic's updates, and a collapsed group carries the picked one.
- [daily-update-reading](daily-update-reading.md) — the words, names, marks and save times come from this read.
- [daily-update-access](daily-update-access.md) — this rule can refuse one repository of the sprint while the others answer.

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

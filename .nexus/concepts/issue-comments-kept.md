---
title: Kept Issue Comments
aliases: [kept comments, kept list, comments refresh, refresh comments, ten issues kept, comments of another person]
touches: [issue-comments-tab, issue-sheet-tabs, web-view-sign-in-record]
last_updated_by: "#438"
status: active
verification: verified
---

# Kept Issue Comments

Raiden keeps the comments of up to 10 issues in page memory, so a lead who returns to an issue sees its comments at once. Refresh reads a complete list again. Kept comments belong to one signed-in person and never show once Raiden finds that the person changed.

## How It Works

An issue is kept when the read of its comments finishes, also when it has none. Opening the Comments tab for a kept issue sends no comments request, even after the sheet was closed or the page or repository changed. The issue itself must first have been read again. Kept comments can be out of date. Reloading the page ends the list.

Refresh shows on every complete list, including "No comments yet". It reads all the comments again. When the last answer arrives, the new list replaces the old one. A failed refresh says why.

Every answer names the person GitHub answered. An answer for a different person is dropped, and Raiden checks the sign-in again. While that check runs, the sheet shows no tabs and reads nothing. Then the sheet reads the issue once as the person now signed in.

## Key Invariants

1. At most 10 issues are kept. An eleventh drops the issue whose first read finished earliest, whatever the lead opened since.
2. A read that failed, was left early or has read only part of the thread is not kept and drops no issue.
3. A refresh drops no issue and leaves the order unchanged.
4. During a refresh, and after one that fails, the earlier list stays complete and unchanged.
5. One list never holds comments read as two people.
6. After a sign-out, or once Raiden finds that the signed-in person changed, no comment the earlier person read shows, also when that person returns.
7. Comments are never written to browser storage, sent to Raiden's backend or logged.

## Integration Points

- [issue-comments-tab](issue-comments-tab.md) — the tab's finished read enters this list, and the tab shows a kept list and Refresh.
- [issue-sheet-tabs](issue-sheet-tabs.md) — kept comments show only after the sheet has read the issue, and a change of person starts that read again.
- [web-view-sign-in-record](web-view-sign-in-record.md) — an answer for a different person makes Raiden check who is signed in.

## Decision Log

### 2027-01-01 — #438 — Ten complete threads are kept in page memory, for one person
A lead moves between issues and should not wait for the same comments twice. A kept list shows with no request and no warning, so it must be a whole thread. This reverses, for comments only, the earlier choice that the sheet keeps nothing so that its text is always current. The list is held above the sheet, so closing the sheet does not lose it. Refuted alternative: drop the issue not opened for the longest time. It keeps the threads a lead returns to, but the epic fixed the order as first read, first dropped.

- **Refresh swaps the whole list:** the lead already has a whole list, so showing part of a new one would take comments away. Refuted alternative: ask only for newer comments. It is faster, but edited, hidden and deleted comments would stay wrong.
- **Every answer names its person:** another browser tab can replace the sign-in between two requests, and Raiden's own check can take up to a minute to notice. Only the answer says whose sign-in was used. Refuted alternative: check the signed-in name before and after each request. One request can renew the sign-in and be sent again as another person, and a renamed account would no longer match. Accepted cost: until Raiden notices a change made in another tab, the earlier person's comments stay on screen.
- **Waiting for a new check:** a check already running may have started before the change, so Raiden runs another one after it. Without the wait, one change could start the sheet twice. Refuted alternative: count changes of the sign-in state, which misses a check that changes nothing.

---
title: Daily Update Reading
aliases: [updates read, read updates, save time, who can read updates]
touches: [active-sprint-updates, daily-updates, raiden-records, issue-history-tab]
last_updated_by: "#364"
status: active
verification: verified
---

# Daily Update Reading

Raiden's backend returns saved daily updates to Raiden's own pages, to anyone who can read the repository on GitHub. One read gives the Active Sprint page the latest words, and another gives the History tab one issue's whole history.

## How It Works

For the Active Sprint page, a request names up to 50 issues of one repository, with the lead's date. For the History tab, it names one issue. Both reads use one access rule. The backend refuses an unconfigured browser origin or a missing sign-in first. It then asks GitHub, as that person, for the repository's identity, which GitHub gives only to someone who can read it.

For the Active Sprint page, it reads each issue from the newest day backwards and stops early. It returns the latest day's entries and, when all are no change, the last change. Each entry carries the words, both marks, the engineer's login and the save time when there is one.

The history read returns every update of its issue in one answer, with next steps and ETAs, except updates dated more than two days ahead. An answer above about 6 MB is refused whole. A number that means nothing outside the answer tells engineers apart.

Raiden takes the save time from its own clock when a save arrives. The terminal tool sends none. The published daily updates page says who can read every saved update, with its next step and ETA, and that they see when each was saved.

## Key Invariants

1. Updates are returned only after GitHub, asked with the person's own sign-in in that request, shows them the repository.
2. ~~An answer holds only the named issues of the named repository, and never a next step, an ETA or an engineer's permanent identity.~~ An answer holds only the named issues of the named repository, and never an engineer's permanent identity. The Active Sprint answer never holds a next step or an ETA, and the history answer never holds a save time.
3. An engineer's words and next steps never appear in a log, a refusal or browser storage.
4. Nothing in a save request can set the save time, and resending a save renews it.
5. No planning request returns an update.

## Integration Points

- [active-sprint-updates](active-sprint-updates.md) — the page shows what this read returns, and hides all updates when any request fails.
- [daily-updates](daily-updates.md) — this read returns the records that saving keeps, with the time each save arrived.
- [raiden-records](raiden-records.md) — the read works only in the repository's updates partition.
- [issue-history-tab](issue-history-tab.md) — the tab shows every update this read returns for one issue, and offers Try again when it fails.

## Decision Log

### 2026-12-25 — #363 — Anyone who can read the repository reads its updates
Raiden's sprints and goals already follow the repository's read line, and reading cannot write in an engineer's name. So the read asks for no write role and does not check which App issued the sign-in. On a public repository any signed-in GitHub user can read the words, and the lead accepted this. Refuted alternative: require the triage role, which would hide updates from people with read access to a private repository.

- **Only what shows:** records are ordered by issue, then day, so the newest is found without reading the rest, and less personal text leaves the backend. Refuted alternative: send all updates and pick in the page, which slows every month.
- **Save time:** Raiden now records when it receives each update, because the lead wants to know when it arrived. Everyone who can read the update also sees that time, which can show working hours. Refuted alternative: the tool sends the time, which needs every tool changed and trusts each machine's clock.

### 2026-12-25 — #364 — A second read returns one issue's whole history
The Active Sprint read promises never to return a next step or an ETA, so the history is a separate read. It returns everything at once, because a step's first day and first ETA can be older than the sprint. Refuted alternative: read recent updates first and load older ones on request, which can show a wrong chart until everything loads.

- **Access:** both reads share one rule, so #393 can narrow both in one change. On a public repository, any signed-in GitHub user who knows the team's Raiden address can now read every past update, next step and ETA. Refuted alternative: require the triage role for the history, which takes the tab from people with read access to a private repository.
- **Engineer number:** the permanent identity stays in the backend, and a number replaces it. Refuted alternative: group by GitHub name in the page, which splits an engineer who changes their name in two.
- **Size limit:** the whole response is measured, because Lambda's limit counts the body after it is escaped again. No partial history is returned, so an issue with several thousand updates cannot show its history. Refuted alternative: cap the number of updates.

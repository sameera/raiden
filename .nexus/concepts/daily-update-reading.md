---
title: Daily Update Reading
aliases: [updates read, read updates, save time, who can read updates]
touches: [active-sprint-updates, daily-updates, raiden-records]
last_updated_by: "#363"
status: active
verification: verified
---

# Daily Update Reading

Raiden's backend returns saved daily updates to Raiden's own pages, to anyone who can read the repository on GitHub. It returns only what the page shows.

## How It Works

The page names the issues it lists, one request per repository and at most 50 issues each, with the lead's date. The backend refuses an unconfigured browser origin or a missing sign-in first. It then asks GitHub, as that person, for the repository's identity, which GitHub gives only to someone who can read it.

For each issue it reads from the newest day backwards and stops early. It returns the latest day's entries and, when all are no change, the last change. Each entry carries the words, both marks, the engineer's login and the save time when there is one.

Raiden takes the save time from its own clock when a save arrives. The terminal tool sends none. The published daily updates page says who can read an engineer's words and that they see when each was saved.

## Key Invariants

1. Updates are returned only after GitHub, asked with the person's own sign-in in that request, shows them the repository.
2. An answer holds only the named issues of the named repository, and never a next step, an ETA or an engineer's permanent identity.
3. An engineer's words never appear in a log, a refusal or browser storage.
4. Nothing in a save request can set the save time, and resending a save renews it.
5. No planning request returns an update.

## Integration Points

- [active-sprint-updates](active-sprint-updates.md) — the page shows what this read returns, and hides all updates when any request fails.
- [daily-updates](daily-updates.md) — this read returns the records that saving keeps, with the time each save arrived.
- [raiden-records](raiden-records.md) — the read works only in the repository's updates partition.

## Decision Log

### 2026-12-25 — #363 — Anyone who can read the repository reads its updates
Raiden's sprints and goals already follow the repository's read line, and reading cannot write in an engineer's name. So the read asks for no write role and does not check which App issued the sign-in. On a public repository any signed-in GitHub user can read the words, and the lead accepted this. Refuted alternative: require the triage role, which would hide updates from people with read access to a private repository.

- **Only what shows:** records are ordered by issue, then day, so the newest is found without reading the rest, and less personal text leaves the backend. Refuted alternative: send all updates and pick in the page, which slows every month.
- **Save time:** Raiden now records when it receives each update, because the lead wants to know when it arrived. Everyone who can read the update also sees that time, which can show working hours. Refuted alternative: the tool sends the time, which needs every tool changed and trusts each machine's clock.

---
title: Objective Limit
aliases: [objectives per sprint, repository objective limit, repository setting, objective cap]
touches: [sprint-objectives, sprint-objective-writes, grooming-sync]
last_updated_by: "#263"
status: active
verification: verified
---

# Objective Limit

Each repository has an objective limit: the most objectives one sprint may hold. The limit is 3 until a goal editor sets it in Settings, to a number from 1 to 50. Raiden's backend saves the limit in its own records and refuses an add that would pass it.

## How It Works

The limit is one saved record per repository. The Grooming sync's answer carries it, so no separate request reads it. A goal editor's card for a sprint at its limit shows no add row. A note says that the sprint holds the most objectives the repository allows and that Settings changes the limit.

Settings shows a section for the current repository with an "Objectives per sprint" field. Settings takes the limit and the may-edit flag from the Grooming load the page already holds, or runs one sync when it holds none. A goal editor sees a number field and Save. Everyone else sees the number as text. A save passes the same origin, token and role checks as an objective change. After a save, Grooming's cards in the open page use the new limit.

Lowering the limit deletes nothing. A sprint with more objectives than the limit keeps and shows them all, and takes no add until its count is below the limit.

## Key Invariants

1. A repository with no saved limit allows 3 objectives per sprint.
2. The backend refuses a limit below 1 or above 50.
3. The backend saves a limit only after GitHub, asked with the caller's own token, reports the maintain or admin role on that repository.
4. A person who is not a goal editor sees the limit in Settings with no way to change it.
5. Lowering the limit keeps every saved objective, and the card shows them all.
6. A sync never creates, changes or deletes the limit.
7. A limit change sends no write request to GitHub.

## Integration Points

- [sprint-objectives](sprint-objectives.md) — a card at the limit shows no add row, and a sprint over a lowered limit still shows every objective.
- [sprint-objective-writes](sprint-objective-writes.md) — the backend reads the limit on every add and refuses the add that would pass it.
- [grooming-sync](grooming-sync.md) — the sync answer carries the limit, Settings reads it from that answer, and a sync never changes it.

## Decision Log

### 2026-12-11 — #263 — A repository limit on objectives per sprint, 3 by default, set in Settings
The epic first assumed any number of objectives. The design needs a limit, because every write and every sync reads the whole list, and a saved record has a size limit that several hundred long objectives would pass with a generic error. The lead chose a default of 3 and a ceiling of 50, which keeps the list well inside that size. The limit belongs to the repository, because all goal editors of one repository share one set of sprints, and the backend enforces it, so it is saved where the backend reads it. Settings reads the limit from the sync answer, so no new read request is needed. Refuted alternatives: no product limit, with only a technical limit of about 400 and its own message. One limit for the whole deployment, set from the terminal, which stops a team changing its own limit from Raiden. A separate read request for the limit.

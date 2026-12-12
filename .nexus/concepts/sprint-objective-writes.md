---
title: Sprint Objective Writes
aliases: [objective change, objective write, guarded save, objective identity, revision counter]
touches: [sprint-objectives, github-client, objective-limit, sprint-objective-rank, objective-owner, objective-owner-menu]
last_updated_by: "#265"
status: active
verification: verified
---

# Sprint Objective Writes

A goal editor's page sends each objective edit to Raiden's backend as one change: add, change text, remove or move. The backend applies the change to the sprint's list as saved at that moment, saves it only if nobody saved in between, and answers with the saved list. So a stale page cannot erase a teammate's objectives.

## How It Works

The page makes a random identity for each new objective, and every later change names the objective by that identity. A move names its new place as the top, or as the objective it now sits directly below.

The backend refuses an unknown origin or a missing token before it reads anything. It then checks the caller's role with GitHub. It reads the sprint's list, its revision counter and the repository's objective limit, and applies the change. An add goes to the lowest rank. An add whose identity is already in the list changes nothing and succeeds, and so does a remove of an objective already gone. A text change or a move aimed at a gone objective is refused.

The save succeeds only when the revision is unchanged since the read. Otherwise the backend reads and applies again, up to five times, then refuses. The page names three refusals: the sprint is at its limit, a teammate removed the objective or sprint, or a teammate saved at the same moment.

## Key Invariants

1. The backend saves an objective change only after GitHub, asked with the caller's own token, reports the maintain or admin role on that repository.
2. An objective change alters only that sprint's objective list. It never changes the sprint goal, a sprint or milestone record or another sprint's objectives, and it never runs a sync.
3. The backend refuses a change for a sprint the repository does not hold, text that is empty, over 200 characters or holds a line break, and an add past the repository's objective limit. It answers none of these as not found.
4. A refused or failed change leaves the saved list exactly as it was.
5. When two goal editors save changes to one sprint at the same moment, both are kept, unless one targets an objective the other removed.
6. An add sent twice leaves one objective.
7. An objective change sends no write request to GitHub.

## Integration Points

- [sprint-objectives](sprint-objectives.md) — the card sends each edit as one change and shows the saved list this write answers with.
- [github-client](github-client.md) — the change goes through the shared client to the team's backend, and a refusal carries a reason from the client's fixed list.
- [objective-limit](objective-limit.md) — the backend reads the repository's limit on every add and refuses an add that would pass it.
- [sprint-objective-rank](sprint-objective-rank.md) — a rank change is the move kind of change, naming the objective it now sits below.
- [objective-owner](objective-owner.md) — the owner travels in the add change and the edit change.
- [objective-owner-menu](objective-owner-menu.md) — the owner a goal editor picks is sent through these changes.

## Decision Log

### 2026-12-11 — #263 — Change-based writes with a guarded save, and identities chosen by the page
The page sends one change and the backend applies it to the current list, so a stale page never erases objectives it did not touch. The save compares a revision counter, because two changes at the same moment must not drop one, and a revision compare works the same in the production store and the test store. The page chooses the identity, so Try again after a lost answer sends the same add and the backend keeps one objective. An unknown sprint or a gone objective is answered as a conflict, because the client reads a not-found as "not allowed". Trade-off: a text change aimed at an objective a teammate removed fails, and the goal editor must add it again. Refuted alternatives: the page sends the whole list and the last save wins, as band order and the goal do, which lets a stale page silently delete a teammate's objectives. The backend makes the identity, which makes a retried add a duplicate. A store transaction over a read and a write, which needs a second request kind in the store for no gain.

### 2026-12-11 — #265 — Reciprocal link from objective-owner and objective-owner-menu
The two new pages name this page as a neighbour: the add change may carry an owner, and a new edit change names text, an owner or both.

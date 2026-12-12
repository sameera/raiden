---
title: People and Teams Copy
aliases: [people copy, people and teams copy, owner list, refresh now, cache section]
touches: [objective-owner-menu, web-view-sign-out, github-client, objective-owner]
last_updated_by: "#265"
status: active
verification: verified
---

# People and Teams Copy

Raiden keeps a copy of a repository's GitHub people and teams in the lead's browser, so the owner menu opens at once. The copy is a copy of GitHub, never a record of Raiden's own. Settings has a Cache section whose Refresh now button replaces the copy.

## How It Works

The page reads the repository's collaborators, with full names, and the organization's teams that have access to the repository. It uses the signed-in person's token and sends nothing to Raiden's backend. A repository owned by a personal account gets people only. When GitHub refuses the teams read, the copy holds people with a teams-missing mark.

The copy sits in its own browser database, apart from the Grooming saved copy. It is kept per signed-in person and repository, with a read time. A copy in an unreadable or older shape is dropped, and a new release keeps a valid one. Only the five most recently used repositories keep a copy.

A copy under one day old answers and GitHub is not asked. An older copy, or one with the teams-missing mark, answers at once while GitHub is asked in the background, and an open menu updates. A copy over 30 days old is dropped and the list waits for GitHub. Refresh now runs the same read, and says so when GitHub gives no answer or refuses.

## Key Invariants

1. A read of people and teams sends no write to GitHub and nothing to Raiden's backend.
2. A failed, refused or partial read never replaces a usable copy.
3. A copy over 30 days old is never shown.
4. Sign out removes every people copy, and a copy is written only while the stored sign-in names its person.
5. Showing an owner reads the stored copy only. It never asks GitHub and never deletes a copy.
6. Refresh now is off when no repository is current, and a refused refresh leaves the old copy in use.

## Integration Points

- [objective-owner-menu](objective-owner-menu.md) — the menu lists the copy's teams and people and shows how old the copy is.
- [objective-owner](objective-owner.md) — a shown owner takes the copy's current handle when the copy holds that owner.
- [web-view-sign-out](web-view-sign-out.md) — sign out removes every people copy together with the Grooming copies.
- [github-client](github-client.md) — every people and teams read goes through the shared client with the signed-in person's token.

## Decision Log

### 2026-12-11 — #265 — The page reads GitHub itself and keeps the copy in its own browser database
The page reads people and teams from GitHub with the person's own token, so Raiden gets no endpoint, no stored list and no view of GitHub shared between leads. People come from the repository's collaborators and teams from the organization's teams, which needs one new read-only organization members permission and no write permission. Collaborators and each team's repositories come in one GraphQL read, because REST collaborators carry no full names. A teams read that fails for a reason other than a refusal falls back to one REST check per team. A separate database avoids the Grooming copy's five-copy cleanup, which would delete people entries first, and its release rule, which would drop every people copy at each deploy. A new table in the Grooming database needs a version upgrade that any tab on the old release would block. An ageing copy, or one with the teams-missing mark, is read again in the background, so teams appear soon after the organization owner approves. A read that ends with teams refused leaves a stored copy that holds teams as it was. Sign out removes the copy, because the next person on that browser could read another person's view of the organization. Refuted alternatives: the backend reads once and keeps the list for all leads, which makes GitHub's people data a Raiden record. GitHub's direct teams read, which needs repository administration read. A second table in the Grooming database. Keeping the copy across sign out.

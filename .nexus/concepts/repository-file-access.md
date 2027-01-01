---
title: Repository File Access
aliases: [contents permission, read-only file access, missing file access, missing pull request access]
touches: [github-sign-in, feature-graph-build, feature-graph-freshness, features-page]
last_updated_by: "#444"
status: active
verification: verified
---

# Repository File Access

Raiden can read a repository's files through the main GitHub App's read-only Contents permission. It uses this only for the feature graph. When the access is missing, Raiden says so, and every other page works as before.

## How It Works

Every request for a feature graph first asks GitHub, as the signed-in person, for the repository. That read needs no file access. Everyone who can read the repository gets the graph, so for a public repository that is anyone who signs in to Raiden.

Raiden reports missing file access when GitHub refuses the newest commit or a comparison of commits, the refusal is not a rate limit, and GitHub names file access as the missing permission. Missing pull request access has its own answer. A build that lacks both names both. A kept graph still shows beside either answer.

GitHub offers no permission for one folder. A main App sign-in can therefore read every file the person can read where the App is installed.

A team with an older App adds the permission. An organization owner approves it, and each person signs out and in again. The same steps say to check that Pull requests is read-only.

## Key Invariants

1. No part of a kept graph or its state is returned until GitHub has confirmed, in that request, that the caller can read the repository.
2. Only that first read can report a rejected sign-in or no access to the repository. A later refusal never renews or ends the sign-in.
3. From a repository's files, Raiden reads only the newest commit, the list of concept pages and those pages. It also compares commits.
4. Only the main App has file access, and it is read-only.

## Integration Points

- [github-sign-in](github-sign-in.md) — the main App's registration grants the permission, and each person signs in again after it is approved.
- [feature-graph-build](feature-graph-build.md) — a build reads the commit and the concept pages with this access.
- [feature-graph-freshness](feature-graph-freshness.md) — the check compares commits with this access and lists pull requests with the other.
- [features-page](features-page.md) — the page says which access is missing and who must approve it.

## Decision Log

### 2027-01-01 — #444 — Read-only file access on the main App, checked with GitHub on every request
The main App signs people in to the pages, so one sign-in covers the graph. Asking GitHub each time makes a lost access count at once. GitHub's documentation says it can answer a missing permission like a rejected sign-in, so only the first read may judge the sign-in. The team's App has not yet been seen giving these answers on a private repository; if they differ, people see a general failure. Refuted alternatives: a separate read-only App for files, which keeps the main sign-in narrower but makes each person sign in twice; showing a public repository's graph to members only, which keeps strangers from causing builds but hides content that is already public.

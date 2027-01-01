---
title: Feature Graph Freshness
aliases: [distill merge check, newer graph, build due, merge marks, graph rebuild]
touches: [feature-graph-build, repository-file-access, features-page]
last_updated_by: "#444"
status: active
verification: verified
---

# Feature Graph Freshness

A merged distill pull request is what makes Raiden replace a kept feature graph. Raiden checks for one each time a person opens the Features page, not in the background. A distill pull request is one merged into the default branch from a branch whose name starts with `distill/`.

## How It Works

An opening reads the 100 closed pull requests updated last. When they do not reach back to 24 hours before the last build, GitHub's search adds the distill pull requests merged since then. Raiden asks GitHub whether the graph's commit contains each new distill merge, latest first. The first one it lacks makes a build due.

A build checks that its commit contains the distill merges of the last 24 hours. If one is missing, it reads the newest commit once more. If the merge is still missing and is under 10 minutes old, the build fails. An older one is marked as missing. For 24 hours after the build, a marked merge makes a build due only if the newest commit now contains it.

While a build runs, an opening makes no check. With no usable graph kept, it makes no check either, and a build is due. When a check fails, the kept graph still shows.

## Key Invariants

1. A pull request from any other branch never makes a build due, even when it changes concept pages.
2. A new or edited issue alone never brings a new graph.
3. A merge that a graph's commit contains never causes another build.
4. A commit that GitHub does not know, or that shares no history, counts as lacking the merge, but only when file access is present.
5. The number of requests in a check does not grow with the pull requests from other branches.

## Integration Points

- [feature-graph-build](feature-graph-build.md) — a due build runs there, and its stored merge marks tell this check what to skip.
- [repository-file-access](repository-file-access.md) — the list needs pull request access, and the comparison of commits needs file access.
- [features-page](features-page.md) — the page says whether the check or the build failed.

## Decision Log

### 2027-01-01 — #444 — Distill merges come from the list of merged pull requests
Distill pull requests are how concept pages normally change, so they decide when to rebuild. The list is one request, and search is needed only after a long gap. GitHub does not say how late search can be, so the list comes first. The 24 hours catch a merge that GitHub shows late. The cost is that a concept page changed from another branch shows only after the next distill merge. Refuted alternative: walk the commits since the graph's commit and look up each one's pull request. It proves containment directly, but it costs more requests on a busy branch and has no answer after history was rewritten.

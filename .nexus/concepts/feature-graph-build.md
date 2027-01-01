---
title: Feature Graph Build
aliases: [kept graph, kept feature graph, graph build, build claim, graph parts]
touches: [feature-graph, feature-graph-freshness, repository-file-access, raiden-records, features-page]
last_updated_by: "#444"
status: active
verification: verified
---

# Feature Graph Build

Raiden's backend builds a repository's feature graph once and keeps it for everyone who can read the repository. One build runs at a time. Readers get the earlier graph or the new one, never a mix.

## How It Works

The page asks for the graph first. That request saves nothing. When a build is due, the page sends a second request, and the backend builds as the person who asked.

A build picks the newest commit of the default branch, then takes a claim. It reads every concept page at that commit, then every feature and epic issue. The build time is when the issue read starts. A build stops itself after 25 seconds, and a claim ends by itself after a minute.

The graph is compressed and stored in parts under the build's own name. One guarded save of the current record then switches readers to it. The previous graph's parts stay until the next build. A graph too big for one answer fails its build. A failed build releases its claim, removes its own parts and answers with the cause.

An empty graph is kept like any other. A repository with no commit has nothing to keep.

The kept text includes text from private repositories. Text removed from GitHub can stay until two newer graphs are built. It stays for good when the repository is deleted or the App is removed. The setup guide says how to delete a graph by hand.

## Key Invariants

1. A graph is kept only when every concept page and every feature and epic issue was read completely.
2. Every concept page in a graph was read at the one commit the graph names.
3. At most one build runs for a repository at a time, and a build that lost its claim keeps nothing.
4. A damaged, incomplete or unknown-format graph is never shown and counts as no kept graph.
5. No stored part of the kept graph or of a running build is ever deleted.
6. Missing file access is found before the claim, so a person without it never blocks a colleague.
7. Building a graph changes no planning record and no daily update.

## Integration Points

- [feature-graph](feature-graph.md) — the build applies that page's rules to what it read.
- [feature-graph-freshness](feature-graph-freshness.md) — that check says when a build is due, and the build stores the merge marks the next check uses.
- [repository-file-access](repository-file-access.md) — the build needs read access to files and pull requests, and names each one that is missing.
- [raiden-records](raiden-records.md) — the kept graph, its parts and the claim are records in the repository's third partition.
- [features-page](features-page.md) — the page asks for the kept graph, then for a build when one is due.

## Decision Log

### 2027-01-01 — #444 — The backend builds one graph for everyone and switches to it in one save
Everyone shares the kept graph, so its content comes from GitHub and not from a browser. Parts and one switch let the graph outgrow a single record and keep a half-finished build out of sight. The claim stops two openings from building twice. An incomplete graph would look complete, so it is not kept. An empty graph is kept, because only a distill merge may bring a new one. Refuted alternatives: the browser builds and posts the graph, which lets any browser replace it with invented content; one compressed record, which is simpler but fails at about 220 epics; no claim, which needs less code but builds twice; keep what was read and name the gaps, which would leave a partial graph until the next distill merge; build again on every opening while the graph is empty, which shows a new team's features at once but builds without a distill merge.

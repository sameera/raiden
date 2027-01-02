---
title: Feature Graph
aliases: [concept graph, feature and concept links, graph rules, epics behind a link]
touches: [feature-graph-build, feature-graph-details]
last_updated_by: "#444"
status: active
verification: verified
---

# Feature Graph

The feature graph shows how one repository's features and concepts connect. Its items are the issues labelled `feature` and the concept pages. Epics are not items: they are the evidence behind the links.

## How It Works

A concept is a page directly in the concept folder. An epic is an issue labelled `epic`, open or closed.

Each epic belongs to one feature: the one its feature field names. When that field is missing, empty or names an issue that is not a feature, Raiden collects the feature numbers in the epic's body. If there is exactly one, the epic belongs to it. Otherwise the epic is left out.

An epic links its feature to each concept in its `concepts` list, and to each concept whose decision log has a heading with the epic's number. The link keeps the numbers of all epics behind it. Two concepts are linked when either page lists the other as a neighbour, and that link has no epics.

A feature carries its title and its description. A concept carries its title, other names, summary, decision history and neighbours. Markdown marks are removed from descriptions, summaries and decision history. Titles and other names stay as written. A concept page without a title shows its file name and has no other names.

## Key Invariants

1. The same commit and the same issues always give the same features, concepts, links and epics.
2. A listed concept or neighbour that has no page is ignored.
3. The feature number is read only from the field's own line, never from the line after it.
4. An epic that fits no single feature is behind no link.

## Integration Points

- [feature-graph-build](feature-graph-build.md) — a build reads the issues and pages, applies these rules and keeps the result.
- [feature-graph-details](feature-graph-details.md) — the panel shows the epics, history and neighbours that this graph carries.

## Decision Log

### 2027-01-01 — #444 — Epics are the evidence behind links, and a wrong feature number counts as none
A lead had to open issues and concept pages one by one to learn which features depend on a concept. The rules are those of the prototype the lead had seen. An epic with a wrong feature number is placed by the numbers in its body, as an epic without the field already is. The cost is that a wrong number can go unnoticed. Refuted alternative: leave such an epic out, which makes the error visible but drops an epic that the prototype places.

---
title: Feature Graph Details
aliases: [details panel, graph search, graph filters, steps around selection, minimum epics, concept links]
touches: [feature-graph, feature-graph-picture, features-page]
last_updated_by: "#444"
status: active
verification: verified
---

# Feature Graph Details

The details panel explains what is selected in the feature graph and lists the epics behind it. With nothing selected, it lists every feature and concept, most linked first. Search and filters narrow what shows.

## How It Works

A selected item shows its summary, its linked items with their numbers of epics, and its epics with open ones first. A feature lists all its epics, also those that link it to no concept. A concept also shows its other names, its linked concepts and its decision history, newest first.

A selected link names both ends and lists its epics. For a link between two concepts, the panel says which page lists the other, or that both do.

Search lists the features and concepts whose name or other name contains the text, in any letter case. Clicking a match selects it. Show all items clears the selection.

Two filters hide links: a switch for concept links, and a minimum number of epics for feature links. A third choice shows only the items within one or two steps of the selection. Steps count over the links that show, and from both ends of a selected link.

## Key Invariants

1. Lists of all items and search matches are ordered by the number of all links, and show that number.
2. Hiding links hides no item by itself.
3. Titles, summaries and decision history show as plain text, never as markup.
4. A concept opens on GitHub at the graph's commit, so it matches what the graph shows. An issue opens as it is now.
5. The minimum number of epics drops when a newer graph has no link that reaches it.

## Integration Points

- [feature-graph](feature-graph.md) — the panel reads the epics, history and neighbours from the graph.
- [feature-graph-picture](feature-graph-picture.md) — both share one selection, and the filters decide what the picture draws.
- [features-page](features-page.md) — the panel sits on that page and works before the picture is ready.

## Decision Log

### 2027-01-01 — #444 — Lists count all links, and filters hide only links
The picture sizes items by all their links, so the list and the picture agree. Steps count over visible links, so the numbers match what the person sees. Repository text comes from many authors and shows beside the person's sign-in, so it stays plain. Items linked by epics keep the prototype's order by number of epics, because that is the number shown there. Linked concepts have no epics, so they are ordered by all their links. Refuted alternative: order concepts by their features only, as the prototype does. It puts the most shared concepts first, but a large circle could then sit low in the list.

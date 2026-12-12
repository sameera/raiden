---
title: Grooming Band Stacking
aliases: [band stacking, stacked bands, narrow Grooming, card above rows]
touches: [grooming-sprint-bands]
last_updated_by: "#263"
status: active
verification: verified
---

# Grooming Band Stacking

Grooming's sprint bands change shape with the window's width. A band shows its card beside its rows when there is room, and stacks the card above the rows when there is not. At every width the card comes before the rows.

## How It Works

From 760 pixels of window width up, each band stacks its card above its rows when the width beside the side sheet is under 760 pixels. Otherwise the card sits in the goal column and the rows sit in the backlog column. Below 760 pixels of window width, the bands stack at full width and the divider hides, and the side sheet becomes a drawer below them.

## Key Invariants

1. At every width, each band's card, with its sprint goal and objectives, comes before its rows in focus and reading order.

## Integration Points

- [grooming-sprint-bands](grooming-sprint-bands.md) — the bands this page stacks are the sprint bands, each with a card and the rows of its issues.

## Decision Log

### 2026-12-11 — #263 — Split from grooming-sprint-bands
The grooming-sprint-bands page was over its word cap when sprint cards gained ranked objectives. The rules for stacking a band by window width can be read without the rest of that page, so they moved here with the invariant that a card comes before its rows. The invariant now names the goal and the objectives, because the card with its objectives must still come before the rows at every width.

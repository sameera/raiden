---
title: Live Backlog Crumbs
aliases: [parent crumb, outside parent, muted parent, shared crumb, crumb group]
touches: [live-backlog-rows]
last_updated_by: "#136"
status: active
verification: verified
---

# Live Backlog Crumbs

In Grooming, a row whose parent sits outside its band shows that parent in a crumb above it. Neighbouring rows with the same such parent share one crumb. A parent the query did not return is muted in the crumb.

## How It Works

In the band view, each band lists only its own issues. A parent in the same band is a row, and its children are indented under it. A parent outside the band shows only in the crumb.

Neighbouring rows with the same nearest parent outside the band share one crumb, so a row moved away gets its own. A row with no such parent has no crumb and is its own group.

A parent the query did not return is muted, in a lighter weight, with a tooltip and a screen-reader label naming it outside the query and giving its state. A parent in another band is not muted. A parent in another repository shows its repository name.

## Key Invariants

1. A parent outside a row's band shows only in a crumb, never as a row of that band.
2. A muted parent is marked by weight, tooltip and screen-reader label, so color is not the only signal.

## Integration Points

- [live-backlog-rows](live-backlog-rows.md) — rows that share their nearest parent outside the band sit under one crumb.

## Decision Log

### 2026-11-28 — #136 — split from live-backlog-rows
Epic #136 rewrote two live-backlog-rows invariants to name the side sheet, which put that page over the 400-word cap. How parents show inside and outside a band is read on its own, so it moved here unchanged. The live-backlog-rows Decision Log, in its #78 entry, keeps the reasons for shared crumbs and muted parents. Refuted alternative: none.

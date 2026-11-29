---
title: Live Backlog Crumbs
aliases: [parent crumb, outside parent, detached parent, crumb entry, parent path]
touches: [live-backlog-rows, grooming-parent-drops]
last_updated_by: "#143"
status: active
verification: verified
---

# Live Backlog Crumbs

Each live backlog row shows under a crumb listing its parents outside the row's band. A parent the query did not return is muted, lighter and labelled outside the query. A parent in another band is muted at its normal weight and names the band it sits in.

## How It Works

Neighbouring rows with the same nearest parent outside the band share one crumb, so a row moved away gets its own. A row with no such parent has no crumb and is its own group.

A parent the query did not return is muted, in a lighter weight, with a tooltip and a screen-reader label naming it outside the query and giving its state. A parent in another band is muted at its normal weight, with no outside label. Its tooltip and screen-reader text name its band, such as "In Sprint 12" or "In Issues with no sprint". A parent in another repository shows its repository name.

## Key Invariants

1. Every crumb entry for an issue the query returned is muted, because every crumb entry sits outside the row's band.
2. A muted crumb entry always carries text naming why it is muted, so color is never the only signal.
3. A parent the query did not return and a parent in another band never look the same.

## Integration Points

- [live-backlog-rows](live-backlog-rows.md) — each row shows under the crumb of its parents outside the band, and rows sharing a nearest such parent share one crumb.
- [grooming-parent-drops](grooming-parent-drops.md) — a muted crumb entry tells the lead that a dropped child's parent stayed in another band.

## Decision Log

### 2026-11-29 — #143 — split from live-backlog-rows; a parent in another band is muted and names its band
Crumb grouping and crumb looks moved here from live-backlog-rows when epic #143 put that page over the word cap. Every ancestor on a crumb sits outside the row's band, so every crumb entry naming a returned issue is now muted, not only the nearest parent. Muting only the nearest parent would make a grandparent in another band look as if it were here. Each such entry names its band in a tooltip and for screen readers, so color is not the only signal, and the lead learns where the parent is. It keeps its normal weight and has no outside label, so it stays distinct from a parent the query did not return. Refuted alternative: mute only the immediate parent's entry. It matches a literal reading of story #146, but it gives higher entries the wrong signal.

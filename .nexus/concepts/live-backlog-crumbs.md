---
title: Live Backlog Crumbs
aliases: [parent crumb, outside parent, muted parent, shared crumb, crumb group, detached parent, crumb entry, parent path]
touches: [live-backlog-rows, grooming-parent-drops, issue-reference-display]
last_updated_by: "#248"
status: active
verification: verified
---

# Live Backlog Crumbs

In Grooming, a row whose parent sits outside its band shows that parent in a crumb above it. Neighbouring rows with the same such parent share one crumb. A parent the query did not return is muted and lighter. A parent in another band is muted at its normal weight and names the band it sits in.

## How It Works

In the band view, each band lists only its own issues. A parent in the same band is a row, and its children are indented under it. A parent outside the band shows only in the crumb.

Neighbouring rows with the same nearest parent outside the band share one crumb, so a row moved away gets its own. A row with no such parent has no crumb and is its own group.

A parent the query did not return is muted, in a lighter weight, with a tooltip and a screen-reader label naming it outside the query and giving its state. A parent in another band is muted at its normal weight, with no outside label. Its tooltip and screen-reader text name its band, such as "In Sprint 12" or "In Issues with no sprint". A parent in another repository shows a short marked number and its repository name, as issue-reference-display describes.

## Key Invariants

1. A parent outside a row's band shows only in a crumb, never as a row of that band.
2. ~~A muted parent is marked by weight, tooltip and screen-reader label, so color is not the only signal.~~ A muted crumb entry always carries text naming why it is muted, so color is never the only signal.
3. Every crumb entry for an issue the query returned is muted, because every crumb entry sits outside the row's band.
4. A parent the query did not return and a parent in another band never look the same.

## Integration Points

- [live-backlog-rows](live-backlog-rows.md) — each row shows under the crumb of its parents outside the band, and rows sharing a nearest such parent share one crumb.
- [grooming-parent-drops](grooming-parent-drops.md) — a muted crumb entry tells the lead that a dropped child's parent stayed in another band.
- [issue-reference-display](issue-reference-display.md) — each crumb entry shows its parent's reference by that rule, and a compact trail hides the repository name on earlier steps.

## Decision Log

### 2026-11-28 — #136 — split from live-backlog-rows
Epic #136 rewrote two live-backlog-rows invariants to name the side sheet, which put that page over the 400-word cap. How parents show inside and outside a band is read on its own, so it moved here unchanged. The live-backlog-rows Decision Log, in its #78 entry, keeps the reasons for shared crumbs and muted parents. Refuted alternative: none.

### 2026-11-29 — #143 — A parent in another band is muted and names its band
Every ancestor on a crumb sits outside the row's band, so every crumb entry naming a returned issue is now muted, not only the nearest parent. Muting only the nearest parent would make a grandparent in another band look as if it were here. Each such entry names its band in a tooltip and for screen readers, so color is not the only signal, and the lead learns where the parent is. It keeps its normal weight and has no outside label, so it stays distinct from a parent the query did not return. Invariant 2 is struck and rewritten to cover both kinds of muted entry, and invariants 3 and 4 are new. Refuted alternative: mute only the immediate parent's entry. It matches a literal reading of story #146, but it gives higher entries the wrong signal.

### 2026-12-07 — #248 — A parent in another repository shows a short reference
A parent in another repository now shows "↗" and its number, with its repository name after its title, by the rule on the new issue-reference-display page. In a compact trail, earlier steps hide the repository name, as they already hide their titles, because the trail has no room for it there. The How It Works sentence on repository names is rewritten for this. The new page names this page as a neighbour, so this page names it back. Refuted alternative: none.

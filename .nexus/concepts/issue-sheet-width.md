---
title: Issue View Sheet Width
aliases: [issue width, sheet resize handle, issue view width]
touches: [grooming-issue-sheet, raiden-app-shell]
last_updated_by: "#363"
status: active
verification: verified
---

# Issue View Sheet Width

The lead can drag or key the Issue View sheet's width, and Raiden keeps that width across reloads.

## How It Works

The sheet's left edge is a handle. Dragging it sets the width, and the arrow keys change it by 16 pixels, or 64 with Shift. The width is never below 360 pixels and never above the room the layout has. The lead's width is stored with the other Grooming widths. The shown width is fitted to the limits, and fitting never changes the stored width.

## Key Invariants

1. The shown width stays between 360 pixels and the room the layout has: the width that leaves the bands 800 pixels as a column, the window's width as an overlay.
2. The handle is a focusable separator. Left widens the sheet and Right narrows it.
3. The sheet reopens at the lead's stored width after closing and after a reload, in the web view and the extension.

## Integration Points

- [grooming-issue-sheet](grooming-issue-sheet.md) — this width sizes that sheet, as a column or an overlay.
- [raiden-app-shell](raiden-app-shell.md) — the shell holds the Issue View sheet's width and stores it with the other Grooming widths.

## Decision Log

### 2026-12-25 — #363 — Sheet width split from the sheet page
Split from grooming-issue-sheet, which would pass the 400-word cap once it covered the Active Sprint page. A task about resizing loads this page, and a task about where the sheet opens loads that one. The handle, limits and stored width moved here unchanged. Refuted alternative: move the column layout out, but the Active Sprint change rewrites those same statements.

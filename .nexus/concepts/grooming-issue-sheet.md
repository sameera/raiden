---
title: Grooming Issue View Sheet
aliases: [issue view, issue sheet, issue view sheet, fourth column, issue width, read an issue]
touches: [grooming-side-sheet, grooming-sprint-bands, raiden-app-shell]
last_updated_by: "#229"
status: active
verification: verified
---

# Grooming Issue View Sheet

On Grooming, a plain click on an issue opens the Issue View sheet, which shows the issue without leaving Raiden. On a wide window the sheet is a fourth column beside the Unplanned side sheet, and otherwise it covers the side sheet. The lead can drag or key the sheet's width, and Raiden keeps that width across reloads.

## How It Works

The sheet is a fourth column when the bands would still keep at least 1200 pixels after the Unplanned side sheet, its divider and a sheet at its 520-pixel default. With the side sheet at its default width, that point is about 2056 pixels. As a column, the sheet takes width from the bands, and closing it gives the width back. Below that point the sheet covers the Unplanned side sheet. Below 760 pixels it covers the window. The same open sheet changes layout when the window crosses the point.

The sheet's left edge is a handle. Dragging it sets the width, and the arrow keys change it by 16 pixels, or 64 with Shift. The width is never below 360 pixels and never above the room the layout has. The lead's width is stored with the other Grooming widths. The shown width is fitted to the limits, and fitting never changes the stored width.

## Key Invariants

1. The sheet is a column exactly when the Grooming width, minus the side sheet's shown width, its divider and 520 pixels, is at least 1200 pixels. The lead's width never decides the layout.
2. As a column, the sheet covers no part of the side sheet, the bands or the backlog.
3. Closing the column returns its width to the bands.
4. Crossing the layout point keeps the sheet open with the same issue, body and scroll.
5. The shown width stays between 360 pixels and the room the layout has: the width that leaves the bands 1200 pixels as a column, the window's width as an overlay.
6. The handle is a focusable separator. Left widens the sheet and Right narrows it.
7. The sheet reopens at the lead's stored width after closing and after a reload, in the web view and the extension.

## Integration Points

- [grooming-side-sheet](grooming-side-sheet.md) — the sheet sits right of the side sheet as a column, covers it as an overlay, and its layout point moves with the side sheet's width.
- [grooming-sprint-bands](grooming-sprint-bands.md) — as a column the sheet takes width from the bands, which always keep at least 1200 pixels.
- [raiden-app-shell](raiden-app-shell.md) — the shell holds the sheet's width and stores it with the other Grooming widths.

## Decision Log

### 2026-12-06 — #229 — Issue View sheet becomes a fourth column and is resizable
On a wide window the sheet covered the Unplanned side sheet even though the window had room for both. The layout point comes from the room the bands keep, not one window width, because the side sheet can be resized and a fixed 2200-pixel point would squeeze the bands when the side sheet is wide. The point uses the default sheet width, so a drag across it cannot flip the layout under the pointer. The column is a real place in the Grooming layout, so the bands give width back by themselves when it closes. The Grooming page holds the sheet in both layouts, so a layout change keeps its issue, body and scroll. One stored width serves both layouts and sits beside the backlog and side sheet widths, so it survives reloads in both hosts. The handle reuses the backlog divider's keys. In column layout the handle sits inside the sheet so it does not cover the side sheet. Refuted alternative: a fixed panel over the page with a matching margin on the bands. It changes less code, but two widths must stay equal and can drift.

## 2026-12-06 — The Grooming page hosts the sheet in its grid in both layouts
- **Choice:** The provider exposes the sheet as a node; BandPage renders it as the last child of the Grooming grid in both layouts. Column layout places it with `grid-column: 4`; overlay layout makes it `position: fixed`. The provider renders it itself only while no page hosts it.
- **Why:** One stable parent means a layout change moves no node, so the issue, body and scroll survive (G4), and the column is a real grid child (D3).
- **Refuted alternative:** A fixed panel measured over an empty grid track; it is not a grid child, and keeps two boxes in step.

## 2026-12-06 — Width state lives in the Shell, passed to the provider
- **Choice:** `IssueSheetProvider` takes `width` and `onWidth`; the Shell holds the state like the other widths, and `mountApp` persists it under `groomIssueWidth`.
- **Why:** Follows the groomBacklogWidth and groomSheetWidth pattern; the web view and the extension frame (which hosts the web view) both persist it.
- **Refuted alternative:** Persist inside the provider through `prefs`; breaks the one-way pattern.

## 2026-12-06 — Overlay aligned to the side sheet's right edge, at the lead's width
- **Choice:** At 760 px and wider the overlay takes the side sheet's top and height and its right edge. Below 760 px it sits at the window's right edge. Both use the fitted width (max = window width).
- **Why:** Keeps today's covering behaviour while the width is resizable at every window size.
- **Refuted alternative:** Fixed 100vw below 760 px; leaves no way to resize there.

## 2026-12-06 — Handle inside the sheet in column layout
- **Choice:** The handle straddles the left edge in overlay layout and sits inside the sheet's left 16 px in column layout.
- **Why:** In a column the neighbour is the Unplanned sheet, which the handle must not overlap.
- **Refuted alternative:** Straddle in both layouts.

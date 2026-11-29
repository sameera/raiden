## 2026-11-28 — Side sheet keeps the no-sprint band's DOM key
- **Choice:** The side sheet is an `<aside class="rd-sheet" data-band="none">` outside `.rd-bands`, so `.rd-bands` stays the band area that the divider measures.
- **Why:** The divider's default, fit and limits then follow the width beside the side sheet with no new measuring code (D3, G30).
- **Refuted alternative:** Measure the whole Grooming body and subtract a side-sheet width constant.

## 2026-11-28 — Side-sheet rows stay draggable in #137
- **Choice:** In #137 an editor can still drag a side-sheet row into a band, landing at the top as the no-sprint band's rows did; #138 adds the marker and the chosen point.
- **Why:** Removing the drag until #138 would drop a shipped path for one commit.
- **Refuted alternative:** Make side-sheet rows undraggable until #138.

## 2026-11-28 — Insertion marker anchors on a shown row, not an index
- **Choice:** The marker records the shown row it sits before, or the last shown row it sits after, and the drop inserts relative to that row in the band's full page-memory order.
- **Why:** Rows hidden by the text filter then keep their places, the same rule Alt+Up and Alt+Down follow (G14).
- **Refuted alternative:** Record a numeric index into the shown rows and map it back to the full order at drop time.

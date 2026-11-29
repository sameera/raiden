## 2026-11-28 — Side sheet keeps the no-sprint band's DOM key
- **Choice:** The side sheet is an `<aside class="rd-sheet" data-band="none">` outside `.rd-bands`, so `.rd-bands` stays the band area that the divider measures.
- **Why:** The divider's default, fit and limits then follow the width beside the side sheet with no new measuring code (D3, G30).
- **Refuted alternative:** Measure the whole Grooming body and subtract a side-sheet width constant.

## 2026-11-28 — Side-sheet rows stay draggable in #137
- **Choice:** In #137 an editor can still drag a side-sheet row into a band, landing at the top as the no-sprint band's rows did; #138 adds the marker and the chosen point.
- **Why:** Removing the drag until #138 would drop a shipped path for one commit.
- **Refuted alternative:** Make side-sheet rows undraggable until #138.

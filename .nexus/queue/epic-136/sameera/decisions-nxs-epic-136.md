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

## 2026-11-28 — Host header found by hit-testing the window's top edge
- **Choice:** The sticky pane's top and the top edge zone come from the bottom of the fixed or sticky host element found by `elementFromPoint` at the window's top centre, or 0 when there is none.
- **Why:** One rule serves github.com and the web view without a per-host constant or a GitHub selector that can drift.
- **Refuted alternative:** Hard-code GitHub's header height in the extension host and pass it down.

## 2026-11-28 — Edge-scroll hold measured on a fixed tick
- **Choice:** A 16 ms interval starts when the pointer enters a zone and scrolls only after 300 ms in that zone; leaving the zone, a drop or drag end clears it.
- **Why:** HTML drag-and-drop fires no event while the pointer rests, so a timer is needed for a held scroll, and the hold keeps a drawer-to-band crossing still (G37).
- **Refuted alternative:** Scroll on each `dragover` event, whose rate the browser decides.

## 2026-11-29 — No body-level second mount after the R1 check
- **Choice:** Keep the side sheet in the main Raiden mount, and pin Raiden's own boxes above it with a CSS test.
- **Why:** The R1 check on github.com and in the web view, at both layouts, found the panel and the drawer in place and no clipping, transform, filter or containment above them.
- **Refuted alternative:** Build the second Raiden mount in the page body anyway, which R1 makes conditional on a failed check.

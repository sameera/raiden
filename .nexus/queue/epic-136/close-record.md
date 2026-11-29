---
title: "Close Record: Unplanned Items side sheet"
epic: "#136"
feature: "Grooming Tab"
date: 2026-11-28
nexus_version: 1.24.0
analyze: ran 2026-11-28 @ b17513ca1cc703a558f7583818b0854ca11adbef
record: "#140"
record_hash: 2d585f96af876d21f3ed01ee65db348a4fac590542eeaefd1a9d44782e6bfa13
range:
  - repo: sameera/raiden
    pr: 141
    base: 1ff3b5020a2b649f6b72f1037def291ca90e542c
    head: 132abad9a0624c98e07f9d0b0c24bac1615c5c6b
story_ranges:
  - story: "#137"
    ranges:
      - { repo: sameera/raiden, pr: 141, base: 1ff3b5020a2b649f6b72f1037def291ca90e542c, head: 132abad9a0624c98e07f9d0b0c24bac1615c5c6b }
  - story: "#138"
    ranges:
      - { repo: sameera/raiden, pr: 141, base: 1ff3b5020a2b649f6b72f1037def291ca90e542c, head: 132abad9a0624c98e07f9d0b0c24bac1615c5c6b }
  - story: "#139"
    ranges:
      - { repo: sameera/raiden, pr: 141, base: 1ff3b5020a2b649f6b72f1037def291ca90e542c, head: 132abad9a0624c98e07f9d0b0c24bac1615c5c6b }
landed_check:
  - story: "#137"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 141, result: unchanged }
  - story: "#138"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 141, result: unchanged }
  - story: "#139"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 141, result: unchanged }
---

# Close Record: Unplanned Items side sheet

## Key Decisions

- **D1 — Unplanned issues show only in the side sheet, through the band row list (#140).** Issues whose shown band is no sprint render only in the side sheet, and the no-sprint band is removed. The side sheet reuses the band row list, with the band's crumbs, flag, links, text filter and Alt+Up and Alt+Down reorder. Its default order is the no-sprint band's order. An unknown sprint already resolves to no sprint, so such an issue lands in the side sheet with no new rule. **Why:** The epic's second metric requires every no-sprint issue in the side sheet and in no band. Reusing the row list meets #137's fourth criterion without a second row design, and reusing the shown-band rule keeps one placement rule. **Refuted alternative:** A compact side-sheet row with title and number only, to fit more rows in the narrow panel. It lost because #137 requires the same parent crumb and link as a band row, and a second row design would drift from band rows.
- **D2 — The side sheet takes over the no-sprint band's job as a target (#140).** A band row an editor drops on the side sheet saves the explicit no-sprint mark. The side sheet is the last stop in the Alt+Shift band order. Alt+Shift+Down on the last shown sprint band moves the row to the top of the side sheet. Alt+Shift+Up on a side-sheet row moves it to the bottom of the last shown sprint band. The lead chose this at the clarification gate. **Why:** Removing the no-sprint band without a replacement would remove a shipped way to clear a sprint. A lead who plans an issue by mistake would have no way back to no sprint, and the keyboard path is the only way to do it without a pointer. **Refuted alternative:** Keyboard only: Alt+Shift+Down clears the sprint, and the side sheet is not a drop target. It avoids clearing a sprint by accident. It lost because it drops a shipped pointer path and makes the side sheet a source that cannot take back what it gave.
- **D3 — The side sheet is a full-height panel on the right from 760 pixels up (#140).** From a window width of 760 pixels up, the side sheet is a fixed-width panel right of the goal and backlog columns, as tall as the Grooming tab. The two columns share the width that is left. The bands use their stacked layout when that width is under 760 pixels. The divider's default, fitted width and limits are computed from that width. Below 760 pixels the side sheet is a drawer instead, as D9 decides. The lead set the panel at the clarification gate. **Why:** The side sheet exists so that a sprint band and the unplanned issues are on screen together. A side sheet stacked above the bands would scroll away with the page and bring back the problem the epic describes. Stacking the bands by the width beside the side sheet keeps the grooming-backlog-view page's invariant 2. **Refuted alternative:** Stack the side sheet above the bands, with a capped height, whenever the window is too narrow for it and both columns. It needs no sticky or fixed positioning, and the bands keep their full width on narrow windows. It lost because the stacked side sheet scrolls off the top as soon as the lead scrolls down, so the source and the target band are not on screen together during a drag.
- **D4 — The page scroll stays the backlog's scroll in both layouts (#140).** The backlog column keeps scrolling with the page, as today, at every width. The panel is sticky below the host's header, its height is bounded to the window, and it has its own scroll. The drawer is fixed to the bottom of the window and has its own scroll, so page scrolling never moves it. Below 760 pixels, the band view adds space after its last band equal to the drawer's height. A row that takes keyboard focus is scrolled so that it shows fully above the drawer. The side sheet keeps its scroll position across page scrolls, re-renders and drops. **Why:** Both hosts already scroll the whole document. Keeping that leaves keyboard paging, focus-follow after a move and the existing layout unchanged. Only the new panel and drawer need their own scroll. A fixed drawer stays at the window's bottom whatever the backlog's length, and without the added space the last rows could never scroll out from under it. **Refuted alternative:** For the drawer, a block that sticks to the bottom as the last part of the Grooming area. It reserves its own space with no added space and uses the same positioning as the panel. It lost because it shares the panel's dependency on GitHub's page, so one part of GitHub's page that clips overflow would break the panel and the drawer together, and on a short backlog the drawer would float up under the content instead of sitting at the window's bottom.
- **D5 — Raiden scrolls the page itself near the edges during a drag, after a short hold (#140).** During any Raiden row drag, from the side sheet or from a band, Raiden scrolls the page while the pointer is held in an edge zone at the top or bottom of the visible band area. The top zone sits below the host's header. In drawer mode the bottom zone sits directly above the drawer's top edge, and the drawer itself is never an edge zone. The scroll starts only after the pointer has stayed in a zone for a short hold. It stops on drop, on drag end, or when the pointer leaves the zone. **Why:** #139 requires reaching an off-screen band during a drag. The browser's own drag scroll starts only at the window's very edge. In the extension that top edge sits under GitHub's sticky header, where the lead cannot reach it, and in drawer mode the bottom edge sits under the drawer. A page-driven scroll behaves the same in both hosts and can be tested. Without the hold, every drag between the drawer and the bands would cross the bottom zone and jerk the page. The story's wording, "when the pointer is held there", already asks for a hold. **Refuted alternative:** Rely on the browser's built-in drag scroll. It needs no code. It lost because the upward scroll cannot be reached under GitHub's header, the downward one sits under the drawer, and its behaviour cannot be checked in tests.
- **D6 — Only a drag from the side sheet drops at a chosen point (#140).** Only a sheet drag shows the insertion marker and drops at a chosen point. The point is the gap between shown rows nearest the pointer, or the top of the band when the pointer is over the card or the band has no shown rows. The drop inserts the issue into the band's page-memory order before the shown row under the marker, or after the last shown row. Rows hidden by the filter keep their places. The sprint is then saved through the existing move save, and a failed save returns the row to the side sheet with the existing failure notice. Band drags keep landing at the top of the band, with no marker. **Why:** #138 asks for a drop at a chosen point. The page-memory order already holds positions inside a band for Alt+Up and Alt+Down, so the position needs no new storage and resets on reload as the epic states. Inserting before a shown row is the rule Alt+Up and Alt+Down already follow under a filter. **Refuted alternative:** Give every drag, band drags too, the marker and a chosen-point drop. It is one drop rule, and the marker is built anyway. It lost because it changes shipped band-to-band behaviour that the epic puts out of scope, and it doubles the drag tests of this epic.
- **D7 — Moves stay gated on the may-edit flag and reuse the existing save (#140).** Side-sheet rows can be dragged only when the may-edit flag is set. Bands and the side sheet accept a drop only from an editor, and only when the drag carries Raiden's row marker from the row the page is dragging. Every move uses the existing sprint-move save, which asks GitHub for the caller's role. No new backend request, record or permission is added. **Why:** The epic assumes the same role gate as moves between bands, and the existing save already enforces it on the server. A new path would be a second place to get the gate wrong. **Refuted alternative:** none
- **D8 — "Hide empty iterations" never hides a sprint that has not ended (#140).** The "Hide empty iterations" filter hides an empty sprint only when that sprint has ended. The current sprint and every later sprint always show a band, so each can receive a drop from the side sheet. The lead chose this at the clarification gate. **Why:** The filter is on by default and today hides every empty sprint except the current one. An empty upcoming sprint then has no band, so the epic's first metric, planning into any sprint band with one drag, would fail for it. **Refuted alternative:** Show hidden empty sprints only while a drag from the side sheet is in progress. The band view stays short outside a drag. It lost because bands would appear under the pointer and shift the layout during the drag.
- **D9 — Below 760 pixels, the side sheet is a drawer along the bottom at 40% of the window's height (#140).** Below a window width of 760 pixels, the side sheet is a drawer fixed to the bottom of the window. It spans from the main area's left edge, right of the sidebar rail, to the window's right edge. Its height is 40% of the window's height. The bands take the main area's full width above it, in their stacked layout. The switch uses the same 760-pixel window breakpoint the bands and the sidebar overlay already use. The switch moves only the side sheet: its rows, filter result, in-page order and drop wiring stay as they are. The lead asked for this after the first approval. **Why:** Below 760 pixels, a fixed-width right panel leaves the bands a few hundred pixels, or none on a 360-pixel window. A bottom drawer keeps the bands at full width and keeps the unplanned issues on screen with them, so the lead sees both. One shared breakpoint means that collapsing the sidebar never flips the side sheet between panel and drawer. **Refuted alternative:** Switch to the drawer at the width where the bands would stack beside the panel, instead of at the 760-pixel window breakpoint. The bands would then never stack beside the panel. It lost because that width moves with the sidebar's state, so collapsing the sidebar would flip panel and drawer, and the drawer would take 40% of the height on laptop-width windows where the panel already fits.
- **Side sheet is an <aside data-band="none"> outside .rd-bands, so .rd-bands stays the measured band area** (a decision stub the verdict on sameera/raiden#141 confirmed). **Why:** The divider's default, fit and limits follow the width beside the side sheet with no new measuring code **Refuted alternative:** Measure the whole Grooming body and subtract a side-sheet width constant
- **Insertion marker anchors on a shown row, not an index** (a decision stub the verdict on sameera/raiden#141 confirmed). **Why:** Rows hidden by the text filter keep their places (G14) **Refuted alternative:** Record a numeric index into the shown rows
- **Host header found by hit-testing the window's top edge** (a decision stub the verdict on sameera/raiden#141 confirmed). **Why:** One rule serves github.com and the web view without a per-host constant **Refuted alternative:** Hard-code GitHub's header height in the extension host
- **Edge-scroll hold measured on a 16 ms tick, scrolling after 300 ms in a zone** (a decision stub the verdict on sameera/raiden#141 confirmed). **Why:** HTML drag-and-drop fires no event while the pointer rests; the hold keeps a drawer-to-band crossing still (G37) **Refuted alternative:** Scroll on each dragover event
- **No body-level second mount after the R1 check** (a decision stub the verdict on sameera/raiden#141 confirmed). **Why:** The R1 check found the panel and the drawer in place on github.com and in the web view at both layouts **Refuted alternative:** Build the second Raiden mount anyway

## Deviation Rationale

none

## Waived Stories

none

## Deferred Scope

none

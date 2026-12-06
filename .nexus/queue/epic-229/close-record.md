---
title: "Close Record: Issue View sheet as a fourth column and resizable"
epic: "#229"
feature: "Issue View"
date: 2026-12-06
nexus_version: 1.27.4
analyze: ran 2026-12-06 @ eab88d6eae1bb8f54544f3c680e9ca930f304d7a
record: "#232"
record_hash: 53fb4fe9050576cdd1f4546339df18c521f70ffd59f11af4b0d3524b42b84cf3
range:
  - repo: sameera/raiden
    pr: 234
    base: 63c44cda74a31e1f618e60d62584dc42497baed0
    head: cb94a5b00d73d618e6f643c9ebc775493f38d325
story_ranges:
  - story: "#230"
    ranges:
      - { repo: sameera/raiden, pr: 234, base: 63c44cda74a31e1f618e60d62584dc42497baed0, head: cb94a5b00d73d618e6f643c9ebc775493f38d325 }
  - story: "#231"
    ranges:
      - { repo: sameera/raiden, pr: 234, base: 63c44cda74a31e1f618e60d62584dc42497baed0, head: cb94a5b00d73d618e6f643c9ebc775493f38d325 }
landed_check:
  - story: "#230"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 234, result: unchanged }
  - story: "#231"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 234, result: unchanged }
---

# Close Record: Issue View sheet as a fourth column and resizable

## Key Decisions

- **D1 — Cut-off from band room, not a fixed window width (#232).** Column layout applies when the band room, with the Issue View sheet at 520 pixels, is at least 1200 pixels. **Why:** The Unplanned side sheet is resizable, so a fixed 2200-pixel cut-off would squeeze the bands into their stacked layout when that sheet is wide, or waste a large screen when it is narrow; 1200 pixels keeps the bands well above their 760-pixel stacking point with a readable goal and backlog. **Refuted alternative:** A fixed 2200-pixel window cut-off, as the epic assumed. It is simpler to state and test, but it ignores the Unplanned side sheet's width and the sidebar, so the bands' room at the cut-off varies by several hundred pixels.
- **D2 — The cut-off uses the default sheet width (#232).** The layout test uses 520 pixels for the Issue View sheet, whatever width the lead set. **Why:** If the lead's width decided the layout, a drag across the boundary would flip the sheet between column and overlay under the pointer. **Refuted alternative:** Use the lead's width in the test. A wide-sheet lead then gets the overlay with full width, but the layout flips during a drag.
- **D3 — The fourth column is part of the layout (#232).** In column layout the Grooming body gains a fourth track for the sheet, instead of a fixed panel placed over the page. **Why:** A track makes the bands give up and take back width by themselves, so closing returns the width with no extra measuring. **Refuted alternative:** Keep the fixed panel and add a matching margin to the bands. It changes less code, but two widths must be kept equal and can drift.
- **D4 — One stored width in the existing preference store (#232).** The lead's width is one value kept in the preference store beside the backlog and Unplanned side sheet widths, used in both layouts and fitted on display. **Why:** The preference store already works in both hosts and is read before the first render; following it keeps the width across reloads. **Refuted alternative:** Keep the width only in memory for the session. It needs no store change, but the width is lost on reload, unlike every other Grooming width.
- **D5 — One sheet across both layouts (#232).** The open sheet stays the same element when its layout changes; only its placement changes. **Why:** Keeping it mounted keeps its issue, its loaded body and its scroll. **Refuted alternative:** none
- **D6 — Width limits (#232).** Minimum 360 pixels, default 520 pixels, and a maximum equal to the room the layout has. **Why:** 360 pixels keeps the title, labels and body readable; 520 pixels is today's width. **Refuted alternative:** none
- **D7 — The handle follows the existing divider (#232).** The handle reuses the backlog divider's separator behaviour, with the same 16 and 64 pixel steps. **Why:** One keyboard pattern for every Grooming width. **Refuted alternative:** none
- **The Grooming page hosts the sheet in its grid in both layouts** (a decision stub the verdict on sameera/raiden#234 confirmed). **Why:** One stable parent keeps issue, body and scroll (G4) and makes the column a real grid child (D3) **Refuted alternative:** A fixed panel measured over an empty grid track
- **Width state lives in the Shell, persisted by mountApp under groomIssueWidth** (a decision stub the verdict on sameera/raiden#234 confirmed). **Why:** Follows the groomBacklogWidth and groomSheetWidth pattern **Refuted alternative:** Persist inside the provider through prefs
- **Overlay aligned to the side sheet's right edge at the fitted width; window edge below 760px** (a decision stub the verdict on sameera/raiden#234 confirmed). **Why:** Keeps today's covering behaviour while resizable at every size **Refuted alternative:** Fixed 100vw below 760px
- **Handle inside the sheet in column layout** (a decision stub the verdict on sameera/raiden#234 confirmed). **Why:** It must not overlap the Unplanned sheet **Refuted alternative:** Straddle the edge in both layouts

## Deviation Rationale

none

## Guarantee Evidence

- G1 — judged
- G2 — judged
- G3 — judged
- G4 — judged
- G5 — judged
- G6 — judged
- G7 — judged
- G8 — judged
- G9 — judged
- G10 — judged
- G11 — judged

## Waived Stories

none

## Deferred Scope

none

## 2026-12-11 — Shared placement rule lives in timelinelogic.ts
- **Choice:** Grooming's `placeSprints` now calls the `placement` function in `timelinelogic.ts`, which the Timeline also uses.
- **Why:** The record's D4 requires one rule, not two copies, so the pages cannot drift apart.
- **Refuted alternative:** Copy the rule into the Timeline and test that both agree.

## 2026-12-11 — Sprint lane is a third grid lane under the column headers
- **Choice:** The goal and objectives sit in a separate `rd-tl__lane--objectives` lane below the sprint name/date lane, as one block per column.
- **Why:** The lane reuses the axis grid, so blocks align with columns and the "No milestone" block aligns with the milestone lane.
- **Refuted alternative:** Put the goal and objectives inside the existing column element; it would make #275's block focus and card target the whole column.

## 2026-12-11 — Milestone block is a plain anchor to the milestone page; blocks are laid out by explicit grid rows
- **Choice:** The milestone block is a native `<a>` to `milestones/<n>` (new tab, `noopener noreferrer`), and all blocks sit in one grid with explicit rows, so DOM order can follow Tab order (each milestone before its sprints).
- **Why:** `ExternalLink` takes no style or data attributes, and the three lanes put every milestone ahead of every sprint in the DOM.
- **Refuted alternative:** Positive `tabindex` values on the existing lanes; they break the page's natural focus order.

## 2026-12-11 — Close date is stored as GitHub's moment, and the page reads it as a local day
- **Choice:** The synced milestone record keeps GitHub's `closedAt` moment in a `closed` attribute ("" when open); the page turns it into a local calendar day for the cutoff and for Delivered.
- **Why:** The record says the page shows the close date as a local day, and a stored day could not be converted back.
- **Refuted alternative:** Store only the UTC day; it can differ from the local day the lead sees.

## 2026-12-11 — Placement takes a `withClosed` flag; the switch is a layout argument only
- **Choice:** `placement(..., withClosed)` adds closed candidates for the Timeline, and `layout(..., showDelivered)` only hides blocks.
- **Why:** Grooming keeps calling `placement` with the default, so its candidates stay open-only, and the switch can never move a sprint.
- **Refuted alternative:** Run placement again when the switch changes; it would move sprints.

## 2026-12-11 — The narrow list reads the axis's own range through `narrowList`
- **Choice:** `narrowList` in `timelinelogic.ts` builds the list from `placement` and `layout().range`, and the page picks list or axis from `window.innerWidth` and a resize listener.
- **Why:** One placement and one range feed both views, so crossing 760 pixels changes the layout and never the data or the load.
- **Refuted alternative:** A CSS media query that hides the axis; it would render both trees and could not drop the separate undated list.

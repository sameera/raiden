## 2026-12-11 — Shared placement rule lives in timelinelogic.ts
- **Choice:** Grooming's `placeSprints` now calls the `placement` function in `timelinelogic.ts`, which the Timeline also uses.
- **Why:** The record's D4 requires one rule, not two copies, so the pages cannot drift apart.
- **Refuted alternative:** Copy the rule into the Timeline and test that both agree.

## 2026-12-11 — Sprint lane is a third grid lane under the column headers
- **Choice:** The goal and objectives sit in a separate `rd-tl__lane--objectives` lane below the sprint name/date lane, as one block per column.
- **Why:** The lane reuses the axis grid, so blocks align with columns and the "No milestone" block aligns with the milestone lane.
- **Refuted alternative:** Put the goal and objectives inside the existing column element; it would make #275's block focus and card target the whole column.

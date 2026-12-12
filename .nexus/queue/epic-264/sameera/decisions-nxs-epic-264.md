## 2026-12-11 — Shared placement rule lives in timelinelogic.ts
- **Choice:** Grooming's `placeSprints` now calls the `placement` function in `timelinelogic.ts`, which the Timeline also uses.
- **Why:** The record's D4 requires one rule, not two copies, so the pages cannot drift apart.
- **Refuted alternative:** Copy the rule into the Timeline and test that both agree.

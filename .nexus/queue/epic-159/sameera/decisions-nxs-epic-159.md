## 2026-12-03 — Block step as pure functions over the full list
- **Choice:** `stepBlock` and `blockOf` in `backloglist.ts` work on the full list and the shown list; the old `moveItem` was removed.
- **Why:** The landing place is set in the full list before a shown item, so a step never lands inside a collapsed block (D2, D3).
- **Refuted alternative:** Keep `moveItem` and gather child rows in `bandrows.tsx`; it would not keep hidden rows with the block.

## 2026-12-03 — Updated a stale web banner test
- **Choice:** `apps/web/src/web.test.ts` now expects the alert slot first and the banner second in the frame.
- **Why:** Commit 8c5be6f added the alert slot before the banner; the test failed at HEAD before this story.
- **Refuted alternative:** Leave the failing test; the full suite must pass.

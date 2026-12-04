## 2026-12-03 — Block step as pure functions over the full list
- **Choice:** `stepBlock` and `blockOf` in `backloglist.ts` work on the full list and the shown list; the old `moveItem` was removed.
- **Why:** The landing place is set in the full list before a shown item, so a step never lands inside a collapsed block (D2, D3).
- **Refuted alternative:** Keep `moveItem` and gather child rows in `bandrows.tsx`; it would not keep hidden rows with the block.

## 2026-12-03 — Updated a stale web banner test
- **Choice:** `apps/web/src/web.test.ts` now expects the alert slot first and the banner second in the frame.
- **Why:** Commit 8c5be6f added the alert slot before the banner; the test failed at HEAD before this story.
- **Refuted alternative:** Leave the failing test; the full suite must pass.

## 2026-12-03 — Header move shares one unit-step with row moves
- **Choice:** `stepHeader` and `headerBlock` in `backloglist.ts` reuse the `stepUnit` core of `stepBlock`; the neighbour unit is now the largest group or block, so a parent row also passes a whole neighbouring group.
- **Why:** D2 defines the neighbour unit as the largest group or block, and one core keeps both moves under the same rules (D3).
- **Refuted alternative:** A separate header step that leaves `stepBlock` passing only parent-row runs; the two moves could then disagree about a neighbouring group.

## 2026-12-03 — Header is a role=group focus stop with an aria-label
- **Choice:** The `.rd-lb-head` div gets `role="group"`, `tabIndex=0` and an `aria-label` "Group under #N title"; only a key press on the header itself moves the group.
- **Why:** D4 needs the header to take focus and name its parent; links inside keep their own focus.
- **Refuted alternative:** Put the move keys on the issue links in the header (the record's refuted option).

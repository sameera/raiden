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

## 2026-12-03 — A drag tracks its own band and whether it carries a header
- **Choice:** The drag ref holds the band it started in and a header flag; a drop on that same band reorders at the marker, a drop on another band moves, and a header drop collects its group from the full list.
- **Why:** One drop path then serves sprint bands and the unplanned list, and a header reuses the parent-row group drop (D5, D8).
- **Refuted alternative:** Make a header drop on its own band a "move" with a top-of-band landing; it would ignore the gap the lead chose.

## 2026-12-03 — The drop marker for a group's first row sits above the header
- **Choice:** When the gap is before the first row of a group with a header, the marker renders above the header.
- **Why:** The header and its first row count as one gap (D5), so the marker should not sit between them.
- **Refuted alternative:** Keep the marker directly above the row, under the header.

## 2026-12-03 — A header's block takes each row's indented rows
- **Choice:** `headerBlock` adds `blockOf` of every group row, so a row indented under a group row that draws as its own group (through a parent outside the band) moves with the header.
- **Why:** Finding the group among the drawn groups (DV1) alone would let a collapsed row's hidden child stay behind when its header moves (G4, G29).
- **Refuted alternative:** Take the drawn group's rows only, as DV1's fix text reads.

## 2026-12-03 — The drop gap knows the shown rows from the page
- **Choice:** The insertion marker carries the band's shown row ids read from the page, and `dropOrder` takes them to treat the gap right below the block as no change (DV3).
- **Why:** The band code that applies a drop has no view of the filter or the collapse state; the page rows are exactly the gaps the marker sits between.
- **Refuted alternative:** Rebuild the shown list in `bands.tsx` from the filter and collapse state.

## 2026-12-03 — A header drag carries its shown group's ids
- **Choice:** `onDragRow` takes the shown row ids of the header's group in place of a `true` flag (DV2).
- **Why:** Only the list knows which rows draw under the header; the keyboard step already passes them all.
- **Refuted alternative:** Keep the first row id and look the group up again in `bands.tsx`.

## 2026-12-04 — A parent row dropped in its own band lands at the marker, with pulled rows under their parents
- **Choice:** `pullInto` in `bands.tsx` moves the child rows that sit in another band into the band, places the parent row's block at the marker gap with `dropOrder`, and then puts each pulled row after its own parent's rows inside the block (DV6).
- **Why:** D5 lands every drop inside a band at the marker gap; G23 still pulls the child rows in, and placing each under its parent keeps the block whole.
- **Refuted alternative:** Order the whole block by the hierarchy tree; it would drop the order the lead set among the rows already in the band.

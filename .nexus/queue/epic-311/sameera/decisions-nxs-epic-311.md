## 2026-12-14 — Timeline callers pass no saved choices yet
- **Choice:** `placement` takes the choices as a required argument. The Timeline's four callers pass an empty `NO_CHOICES` map until #316 wires the sync's choices in.
- **Why:** A wired Timeline would draw a milestone's non-adjacent sprints as one block spanning other milestones' sprints, which D10 (#316) fixes.
- **Refuted alternative:** Pass `sync.placements` to the Timeline now, so both pages agree at once.

## 2026-12-14 — Choice record key and shape
- **Choice:** One record per sprint at `place#sprint#<id>` with one attribute, `milestone` (the milestone's id, or empty for "no milestone"). The sync answer lists them as `placements`.
- **Why:** The sync reconciles only the `sprint#`, `milestone#` and `source` prefixes, so a `place#` record is never touched (G12).
- **Refuted alternative:** An attribute on the sprint record (D1's refuted alternative).

## 2026-12-14 — The save route takes a milestone only
- **Choice:** `POST /grooming/place` refuses an empty milestone with 400. The rule and the sync reader already handle a `null` choice.
- **Why:** The "no milestone" choice is delivered by #314 (D1, D4).
- **Refuted alternative:** Accept an empty milestone now and save "no milestone".

## 2026-12-14 — One test narrowed for the sprint handle
- **Choice:** `removal.test.tsx` now excludes `.rd-band__handle` from its "no draggable in a goal card" check.
- **Why:** The test guards against reordering goals. The handle moves a sprint between milestones (D5).
- **Refuted alternative:** Make the whole card draggable with no handle (D5's refuted alternative).

## 2026-12-14 — Sprint drop uses its own hook
- **Choice:** `useSprintPlaces` in `sprintplace.ts` mirrors the move book (one save per sprint, newest place waits) instead of extending `useMoves`.
- **Why:** `useMoves` is keyed by issue and band, and a sprint drop has a different target, failure text and rollback source.
- **Refuted alternative:** Generalise `useMoves` to take any key.

## 2026-12-14 — "No milestone" is a null milestone on the wire and an empty attribute in the record
- **Choice:** `POST /grooming/place` takes `"milestone": null` as "no milestone"; an absent, empty or non-string value is still a 400. The record keeps one `milestone` attribute, empty for "no milestone".
- **Why:** Keeps one record shape (the sync reader already maps an empty attribute to null) and keeps the existing refusals of #313 unchanged.
- **Refuted alternative:** A separate `none: true` field or a second attribute on the record.

## 2026-12-14 — The "No milestone" place is the existing break, shown during a drag
- **Choice:** The `.rd-bands__loose` break takes the sprint drop and is drawn during a sprint drag even when no sprint is under no milestone (before the first sprint under it, else after the last entry).
- **Why:** Reuses the one place the page already labels "No milestone" (D6, G21).
- **Refuted alternative:** A separate fixed drop zone in the toolbar.

## 2026-11-29 — Sheet drop keeps its insertion mark when the block has no anchor
- **Choice:** A side-sheet drag with an insertion mark places the block at the mark unless an ancestor already shows in the target band; then the anchor rule wins.
- **Why:** Keeps story #138's marked insertion while meeting D6 whenever a parent sits in the band.
- **Refuted alternative:** Always place at the top or under the anchor, ignoring the mark.

## 2026-11-29 — Save limit shared across page changes
- **Choice:** One limiter per page component, outliving the move book, counts pending saves from enqueue.
- **Why:** G8 caps the page at four in flight even when an old drop's saves are still sending after a repo switch (G9).
- **Refuted alternative:** A limiter per book, which could run eight at once across a switch.

## 2026-11-29 — App test timeout raised to 15s
- **Choice:** `libs/app/vitest.config.ts` sets `testTimeout: 15000`.
- **Why:** The pre-existing 1,000-issue test (G15 of the live backlog) takes ~2.5s alone but over 5s when `nx run-many` runs the Go suite in parallel, failing the full suite before any epic #143 change.
- **Refuted alternative:** Running Nx tasks serially, which slows every run.

## 2026-11-29 — Sheet drop placement follows G13 (supersedes the insertion-mark stub)
- **Choice:** A side-sheet drop lands at the top of the band or under its anchor; the insertion mark no longer picks the position.
- **Why:** G13 is binding and allows only those two placements.
- **Refuted alternative:** Keeping story #138's marked insertion when no anchor shows.

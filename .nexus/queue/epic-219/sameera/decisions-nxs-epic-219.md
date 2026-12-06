## 2026-12-06 — Clean the issue body with a hand-written allowlist, not a library
- **Choice:** `cleanBody` parses the rendered HTML in an inert document and copies allowed elements and attributes into a fresh fragment; it never serializes back to text.
- **Why:** The checkout is offline, so a sanitizer package cannot be added to the lockfile, and building nodes avoids a re-parse of cleaned text.
- **Refuted alternative:** A sanitizer library such as DOMPurify (the record's D4 trade-off names a new dependency).

## 2026-12-06 — Image hosts in the web view's CSP
- **Choice:** img-src gains camo, user-images, private-user-images, objects.githubusercontent.com and github.com/user-attachments/.
- **Why:** These are the hosts GitHub's rendered bodies and attachments use; no wildcard is added. Not verified against a private repository from this checkout (R2 follow-up).
- **Refuted alternative:** A `*.githubusercontent.com` wildcard.

## 2026-12-06 — Pin modified-click paths with one exhaustive property test
- **Choice:** One test over every button and Ctrl/Cmd/Shift/Alt combination, plus the existing G2-G4 tests; no code change.
- **Why:** The repo has no property library, and the input space is small enough to enumerate.
- **Refuted alternative:** Add fast-check; the story forbids new dependencies.

## 2026-12-06 — Issue sheet takes the side sheet's slot by measuring it
- **Choice:** The fixed issue sheet copies the unplanned side sheet's box (getBoundingClientRect) at 760px and wider, followed on resize.
- **Why:** The sheet is mounted at the app root, outside Grooming's grid, so it cannot inherit grid column 3 or the inline width var; measuring keeps the Grooming DOM untouched (G17).
- **Refuted alternative:** Render the issue sheet inside `.rd-groom__body` column 3 — changes the bands' subtree and moves the sheet's ownership into Grooming.

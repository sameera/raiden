## 2026-12-06 — Clean the issue body with a hand-written allowlist, not a library
- **Choice:** `cleanBody` parses the rendered HTML in an inert document and copies allowed elements and attributes into a fresh fragment; it never serializes back to text.
- **Why:** The checkout is offline, so a sanitizer package cannot be added to the lockfile, and building nodes avoids a re-parse of cleaned text.
- **Refuted alternative:** A sanitizer library such as DOMPurify (the record's D4 trade-off names a new dependency).

## 2026-12-06 — Image hosts in the web view's CSP
- **Choice:** img-src gains camo, user-images, private-user-images, objects.githubusercontent.com and github.com/user-attachments/.
- **Why:** These are the hosts GitHub's rendered bodies and attachments use; no wildcard is added. Not verified against a private repository from this checkout (R2 follow-up).
- **Refuted alternative:** A `*.githubusercontent.com` wildcard.

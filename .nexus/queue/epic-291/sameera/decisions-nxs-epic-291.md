## 2026-12-13 — Switch route and planning record shape
- **Choice:** New `POST /grooming/switch` saves one `planning` record (outside every sync-owned prefix) after a fresh GitHub read of owner type and role; the sync answers `ownerUser` and `onRaiden`.
- **Why:** The record's D1/D2 need a write the sync can never replace, checked on the server.
- **Refuted alternative:** Reusing `/grooming/goal`-style routing with the role check only on the page.

## 2026-12-13 — Split the sync's identity and projects reads in #292
- **Choice:** The sync now sends `Identity` then `Projects` requests; for a user owner a refused projects list means no linked project.
- **Why:** R1 is delivered by #292 and needs the projects read apart from the identity read.
- **Refuted alternative:** Leave the single `Repo` query and wait for #293 to split it.

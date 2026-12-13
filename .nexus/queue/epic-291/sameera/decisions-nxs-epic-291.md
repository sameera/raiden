## 2026-12-13 — Switch route and planning record shape
- **Choice:** New `POST /grooming/switch` saves one `planning` record (outside every sync-owned prefix) after a fresh GitHub read of owner type and role; the sync answers `ownerUser` and `onRaiden`.
- **Why:** The record's D1/D2 need a write the sync can never replace, checked on the server.
- **Refuted alternative:** Reusing `/grooming/goal`-style routing with the role check only on the page.

## 2026-12-13 — Split the sync's identity and projects reads in #292
- **Choice:** The sync now sends `Identity` then `Projects` requests; for a user owner a refused projects list means no linked project.
- **Why:** R1 is delivered by #292 and needs the projects read apart from the identity read.
- **Refuted alternative:** Leave the single `Repo` query and wait for #293 to split it.

## 2026-12-13 — No early project read from a remembered answer
- **Choice:** The backlog's early read, started from the remembered sync answer, now starts only when that answer names no project; a remembered project starts nothing until the server names it.
- **Why:** G12 forbids a browser project read on a load after the switch, and a tab or browser with an old remembered answer cannot know about the switch.
- **Refuted alternative:** Keep the early project read and drop it when the sync says on-Raiden; the read would already have reached GitHub.

## 2026-12-13 — Progress "Try again" repeats the Grooming sync as its choice read
- **Choice:** Retry calls the existing sync and reads a project only when it answers a successful "not on"; no new backend route.
- **Why:** The sync already answers onRaiden, and a separate choice-read route belongs to #294's indicator.
- **Refuted alternative:** Add a small choice-read route here; it would collide with #294's own route.

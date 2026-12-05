## 2026-12-05 — Backlog read starts after the sync answer
- **Choice:** The page starts the backlog read only after the sync answers: a named project goes to the project read, none to the repository read, a failed sync shows its own failure.
- **Why:** The project read needs the project the sync names, so the two loads cannot run side by side.
- **Refuted alternative:** Keep both loads parallel and choose the project later; it would read the wrong set first.

## 2026-12-05 — Foreign move checked after the records are read
- **Choice:** The move check refuses an unseen issue first, then accepts a foreign issue only after the sprint project is known and the issue has an item in it.
- **Why:** The sprint project lives in Raiden's records, which are read after the first GitHub check.
- **Refuted alternative:** Add the item lookup to the MoveCheck query; it cannot name the project before the records are read.

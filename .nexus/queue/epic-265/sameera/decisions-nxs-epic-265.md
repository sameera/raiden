## 2026-12-11 — People and teams read through GraphQL, with a per-team REST fallback
- **Choice:** Collaborators (with full names) and teams (with their repositories in the same request) are read through GraphQL, in pages of 100. If the combined teams read fails for a reason other than a refusal, each team is checked on its own by REST.
- **Why:** REST collaborators carry no full names, and only GraphQL returns a team's repositories in the team request (R3).
- **Refuted alternative:** REST collaborators and a REST access check for every team, which needs one request per team.

## 2026-12-11 — A refused teams read never replaces a copy that has teams
- **Choice:** When a read ends with the teams refused but the stored, unexpired copy holds teams, the copy stays as it was.
- **Why:** G25 says a refused read never replaces a usable copy, and a people-only copy would drop teams the lead had.
- **Refuted alternative:** Always save the people-only result with the teams-missing mark.

## 2026-12-11 — The objective's owner goes under `objectiveOwner` in the write request
- **Choice:** The change body names the objective's owner as `objectiveOwner` (missing = not named, null = clear), and a saved list entry holds it as `owner`.
- **Why:** The request already uses `owner` for the repository's owner, so the same word cannot carry both.
- **Refuted alternative:** Rename the repository's `owner` field, which would break every older page.

## 2026-12-11 — The people list is read at save time when an @name was typed without opening the menu
- **Choice:** A saved field with an @name waits for the people copy (read if none is held yet) before it decides whether the @name is an exact match.
- **Why:** The exact-match rule needs the list, and a fast typist may leave the field before the menu ever loaded it.
- **Refuted alternative:** Skip the exact-match rule when no copy is loaded, which would turn a typed owner into plain text by timing.

## 2026-12-11 — Showing an owner reads the people copy through a store-only peek
- **Choice:** The display reads the browser's copy with a new `peekPeople` that only reads the store, and matches by kind and GitHub number.
- **Why:** `loadPeople` may ask GitHub and may delete a copy, and showing an owner must do neither (G4).
- **Refuted alternative:** Call `loadPeople` from each card, which would send GitHub reads when the roadmap only shows text.

## 2026-12-11 — A goal editor's row compares owners by kind and number, not handle
- **Choice:** The field shows the copy's current handle, and a row counts as changed only when the owner's kind or number differs.
- **Why:** Leaving an untouched row after a rename must not send a save that rewrites the saved handle.
- **Refuted alternative:** Compare the handle too, which would write on every blur after a rename and race the revision guard.

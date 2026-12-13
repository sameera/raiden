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

## 2026-12-13 — Choice read is its own route that reads identity only
- **Choice:** New `POST /grooming/choice` reuses the identity query, then reads the repository's records and answers only `onRaiden`; a records failure is a 503, never "not on".
- **Why:** The record's "choice read" must confirm read access first and must not run the sync's project steps.
- **Refuted alternative:** Reuse `/grooming/sync` for the indicator; it does far more work on every page opening and starts project reads for other repositories.

## 2026-12-13 — Answers kept in a map keyed by person and repository, "on" sticky
- **Choice:** The shell keeps `{ "login|owner/name": value }` in page memory; an "on" is never replaced, and a failed read never replaces an "on" or "off".
- **Why:** Keying makes a late answer for another repository or person harmless without cancelling requests, and gives D8's "late not-on cannot remove" for free.
- **Refuted alternative:** One current-answer slot cancelled on change; a late answer racing a repository change could still land on the wrong repository.

## 2026-12-13 — Only a fresh Grooming sync feeds the shell's answer
- **Choice:** Grooming reports its sync's `onRaiden` to the shell only when no refresh is pending (fresh, not a remembered copy); the switch reports "on" at once.
- **Why:** G21 forbids showing the indicator from a copy that may predate the person's current state; the switch's own success is a fresh fact.
- **Refuted alternative:** Report the remembered copy too; it would show the indicator before the server has answered.

## 2026-12-13 — The test fake keeps choice reads apart from backend requests
- **Choice:** `fakeGitHub` records `/grooming/choice` in `choiceReads`, not `backend`.
- **Why:** Many existing tests assert the exact backend requests of a page opening; every page now adds one read, and the fake's own comment already keeps such requests apart.
- **Refuted alternative:** Edit each of a dozen existing assertions to skip the path.

## 2026-12-13 — A saved Grooming copy takes the choice from the page-memory read
- **Choice:** The saved copy stores neither `onRaiden` nor `ownerUser`. Grooming takes the choice from the shell's choice read; while it is loading or failed, a `choiceUnknown` flag hides the banner, the GitHub comparison marks and the progress bar until the fresh sync answers.
- **Why:** G23 bars the choice from browser storage, and showing "not on" by default would flash the G9 banner and G18 marks on a Raiden Project.
- **Refuted alternative:** Revise G23 to let the saved copy keep `onRaiden`; it breaks web-repository-picker invariant 4 and needs a record revision.

## 2026-12-13 — The red banner waits for the fresh sync on a saved copy
- **Choice:** A Grooming view shown from the saved copy shows no red banner, whatever the page-memory choice read says; the banner comes with the fresh sync.
- **Why:** The saved copy holds no ownerUser, so a banner from it could show for a personal repository without its switch button (#292 AC1).
- **Refuted alternative:** Keep ownerUser in the saved copy; it is not the choice, but the DV2 finding asked for both fields out of storage.

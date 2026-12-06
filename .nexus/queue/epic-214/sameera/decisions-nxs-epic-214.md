## 2026-12-05 — Replace the iteration-only write tests
- **Choice:** The two doc tests that banned the Issues write permission and any write but the iteration now pin the five writes and exactly two write permissions.
- **Why:** Story #215 and record D1/D2 reverse the old rule, so the tests assert the new rule just as strictly.
- **Refuted alternative:** none

## 2026-12-05 — Send a milestone due date as noon UTC
- **Choice:** The backend sends `YYYY-MM-DDT12:00:00Z`.
- **Why:** Noon UTC is the same calendar day in UTC and in the US Pacific time GitHub uses for due dates; not yet tried on a scratch repository (R3).
- **Refuted alternative:** Midnight in Pacific time, which needs time zone data in the Lambda.

## 2026-12-05 — Unreadable answer to an accepted create
- **Choice:** The backend answers 200 with an empty body, and the page closes the form.
- **Why:** G14 requires success once GitHub accepts, and a failure would invite a duplicate.
- **Refuted alternative:** Return a record built from the input, which has no GitHub identity.

## 2026-12-05 — Cause for a failed preservation check
- **Choice:** A new fixed cause, "iterations-changed", whose message sends the lead to GitHub and warns the sprint may already exist.
- **Why:** The refusal and general causes would not tell the lead to check GitHub before saving again.
- **Refuted alternative:** Reuse the general GitHub failure.

## 2026-12-05 — First start date of the replaced iteration field
- **Choice:** The earliest iteration's start, or the new one's when the field is empty.
- **Why:** GitHub's field configuration reports a weekday (`startDay`) and no first start date; not yet tried on a scratch project (R1).
- **Refuted alternative:** none

## 2026-12-05 — Move book resets on the load, not on the band map
- **Choice:** useMoves takes a `loadKey` (the raw sync answer and the backlog state) to memoize the book; `loaded` still feeds the band overlay.
- **Why:** A created milestone or sprint rebuilds `loaded` without a new load, and keying on `loaded` dropped the moves saved since the load.
- **Refuted alternative:** Keep keying on `loaded` and re-apply saved moves in bands.tsx after each create.

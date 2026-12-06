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

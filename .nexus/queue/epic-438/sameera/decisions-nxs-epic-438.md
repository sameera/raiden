## 2027-01-01 — What #439 does when an answer names a different person
- **Choice:** Drop the comments shown and say the signed-in person changed, with Try again from the first comment; no automatic reread.
- **Why:** Rereading the issue and starting a new visit (D13) belong to #440.
- **Refuted alternative:** Start a new first read at once.

## 2027-01-01 — Where a comments read lives
- **Choice:** The sheet provider holds a "visit" object in a ref (shown issue + person); the read loop stops once that object is replaced or the person changed.
- **Why:** One identity check before each request and on each answer covers move, Back, close, fresh open and a change of person.
- **Refuted alternative:** State with attempt symbols, as the History hook does.

## 2027-01-01 — Viewer identity with an App user token (D13, to confirm)
- **Choice:** Rely on `viewer { id }`; not checked live with a main-App token.
- **Why:** No such token is available in the build session; `backend/internal/handler/update.go` already requires this field from a GitHub App user token, and a page without it fails instead of being shown.
- **Refuted alternative:** none

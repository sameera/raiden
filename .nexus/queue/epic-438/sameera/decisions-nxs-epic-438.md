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

## 2027-01-01 — Issue reads live in the sheet provider
- **Choice:** Move the issue, sub-issue and parent/dependency reads out of the sheet component into the provider, keyed by visit.
- **Why:** Grooming and All Projects reload their layout when the person changes, which remounts the sheet and would read the issue more than once (G47).
- **Refuted alternative:** Keep the reads in the sheet and cache the last answer for a remount.

## 2027-01-01 — How the provider waits for the sign-in check
- **Choice:** `SignInController.recheck()` chains a fresh check after any running one; the visit is paused until it resolves, with a change counter so a new visit follows even when the name is unchanged.
- **Why:** `check()` is ignored while one is running and gives no way to know when its result applied.
- **Refuted alternative:** Subscribe to the controller and count state changes, which misses a check that changes nothing.

## 2027-01-01 — How a refused image is told from an expired one (D10)
- **Choice:** Listen for the browser's `securitypolicyviolation` event and match its blocked address to the comment's images, whether it arrives before or after the image's error.
- **Why:** D10 decides by the page's own rules, and in the extension those are github.com's header, which Raiden cannot read.
- **Refuted alternative:** Keep a copy of the web view's `img-src` list and match addresses against it.

## 2027-01-01 — A refreshed comment is drawn again
- **Choice:** Rebuild a comment's body for each new comment object, not only when its HTML changes.
- **Why:** An unchanged address would otherwise leave the failed-image text after Refresh.
- **Refuted alternative:** Key the list by a refresh number, which also closes hidden comments the lead opened.
